import { createDecipheriv, createHash } from 'node:crypto';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { resolve, join, relative, sep } from 'node:path';
const root = resolve(process.argv[2] ?? 'dist');
const engineAssets=JSON.parse(readFileSync(resolve('output/local-engine/assets.json'),'utf8'));
for(const key of ['wasm','runtime'])if(!engineAssets[key]?.startsWith('/_engine/')||!existsSync(join(root,engineAssets[key].slice(1))))throw new Error(`Missing local Go engine asset: ${key}`);
if(readFileSync(join(root,engineAssets.wasm.slice(1))).subarray(0,4).toString('hex')!=='0061736d')throw new Error('Invalid local Go WebAssembly');
for (const [entry, prefix] of [['index.html', '/_app/'], ['admin/index.html', '/admin/assets/']]) {
  const html = readFileSync(join(root, entry), 'utf8');
  const refs = [...html.matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g)].map(m => m[1]);
  if (!refs.length || refs.some(p => !p.startsWith(prefix) || !existsSync(join(root, p.slice(1))))) throw new Error(`Invalid ${entry} resource isolation: ${refs.join(', ')}`);
  if (entry.startsWith('admin/') && /(?:src|href)="\/assets\//.test(html)) throw new Error('Admin refers to root /assets/');
}
const manifest=JSON.parse(readFileSync(join(root,'manifest.webmanifest'),'utf8'));
if(manifest.start_url!=='/'||manifest.scope!=='/'||manifest.display!=='standalone'||manifest.orientation!=='landscape')throw Error('Invalid mobile display manifest');
const entryArt = entry => readFileSync(join(root, entry), 'utf8')
  .match(/<meta name="mrs-art-manifest" content="(\/_art\/manifests\/[0-9a-f]{64}\.json)"/)?.[1];
const artURL = entryArt('index.html');
if (!artURL || entryArt('admin/index.html') !== artURL) throw new Error('Game/admin art manifests must match');
if (!existsSync(join(root, 'art-worker.js')) || !existsSync(join(root, 'art-sources-v1.js')) || existsSync(join(root, 'assets')))
  throw new Error('Expected an art worker and sealed web assets');
const manifestBytes = readFileSync(join(root, artURL.slice(1)));
const sha256 = data => createHash('sha256').update(data).digest('hex');
if (artURL !== `/_art/manifests/${sha256(manifestBytes)}.json`) throw new Error('Invalid art manifest digest');
const art = JSON.parse(manifestBytes);
const key = Buffer.from(art.key, 'base64');
const artDir = resolve('public/assets');
const sources = new Map(readdirSync(artDir, { recursive: true, withFileTypes: true })
  .filter(entry => entry.isFile()).map(entry => {
    const path = join(entry.parentPath, entry.name);
    const url = '/assets/' + relative(artDir, path).split(sep).map(encodeURIComponent).join('/');
    return [url, path];
  }));
for (const file of art.files) {
  const source = sources.get(file.path);
  if (!source || !/^[0-9a-f]{64}$/.test(file.hash)) throw new Error(`Invalid art entry: ${file.path}`);
  const blob = readFileSync(join(root, '_art/blobs', file.hash + '.bin'));
  const decipher = createDecipheriv('aes-256-gcm', key, blob.subarray(0, 12));
  decipher.setAuthTag(blob.subarray(-16));
  const plain = Buffer.concat([decipher.update(blob.subarray(12, -16)), decipher.final()]);
  if (plain.length !== file.bytes || sha256(plain) !== file.hash || !plain.equals(readFileSync(source)))
    throw new Error(`Invalid encrypted art: ${file.path}`);
  sources.delete(file.path);
}
if (sources.size) throw new Error(`Missing art: ${sources.keys().next().value}`);
console.log(`Game/admin static resources, display manifest and ${art.files.length} encrypted art entries verified.`);
