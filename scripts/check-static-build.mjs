import { readFileSync, existsSync } from 'node:fs';
import { resolve, join } from 'node:path';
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
console.log('Game/admin static resources are isolated and the landscape display manifest is present.');
