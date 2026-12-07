import { checkPublishedPackages } from './official-packages.mjs';
import { createCipheriv, createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const publicDir = fileURLToPath(new URL('../public/', import.meta.url));
const sha256 = data => createHash('sha256').update(data).digest('hex');
// A distribution key shared with browsers. This is a file format, not an access credential.
const key = createHash('sha256').update('mingrensha/public-art/aes-256-gcm/v1').digest();
const contentTypes = {
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp',
  '.ico': 'image/x-icon', '.svg': 'image/svg+xml', '.avif': 'image/avif', '.gif': 'image/gif',
  '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.webm': 'video/webm',
  '.mp4': 'video/mp4', '.glb': 'model/gltf-binary',
};

function* filesIn(dir, prefix = '') {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const name = prefix + entry.name;
    if (entry.isDirectory()) yield* filesIn(join(dir, entry.name), name + '/');
    else if (entry.isFile()) yield name;
    else throw new Error(`Expected a regular file in public assets: ${name}`);
  }
}

function compileArt(artDir) {
  const files = [];
  const objects = new Map();
  const usedIVs = new Set();
  // A fixed code-unit order also makes the manifest reproducible across OS locales.
  for (const relative of [...filesIn(artDir)].sort()) {
    const data = readFileSync(join(artDir, relative));
    const hash = sha256(data);
    const ext = extname(relative).toLowerCase();
    const contentPath = relative.startsWith('packages/') || relative.startsWith('rules/');
    const packageTypes = { '.json': 'application/json', '.zip': 'application/zip' };
    const mime = contentTypes[ext] ?? (contentPath ? packageTypes[ext] : undefined);
    if (!mime) throw new Error(`Unknown media type in public/assets: ${relative}`);
    const path = '/assets/' + relative.split('/').map(encodeURIComponent).join('/');
    files.push({ path, hash, bytes: data.length, mime });
    if (objects.has(hash)) continue;
    // Each distinct content digest selects its own nonce. Equal files reuse the same envelope.
    const iv = Buffer.from(hash.slice(0, 24), 'hex');
    if (usedIVs.has(iv.toString('hex'))) throw new Error(`Art nonce collision for ${relative}`);
    usedIVs.add(iv.toString('hex'));
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    const encrypted = Buffer.concat([iv, cipher.update(data), cipher.final(), cipher.getAuthTag()]);
    objects.set(hash, encrypted);
  }
  checkPublishedPackages(readFileSync(join(artDir, 'packages/index.json')), files);
  const manifest = Buffer.from(JSON.stringify({ schema: 1, key: key.toString('base64'), files }));
  return { manifest, version: sha256(manifest), objects };
}

/** Both HTML entry points pin their own build's manifest. The offline desktop keeps disk URLs. */
export function artPack({ admin = false } = {}) {
  let pack, workerRevision, standaloneCore = false;
  return {
    name: 'mingrensha-art-pack',
    apply: (_, env) => env.command === 'build' && env.mode !== 'portable',
    config(_, env) {
      standaloneCore = env.mode === 'core';
      return {build: {copyPublicDir: false}};
    },
    buildStart() {
      if (standaloneCore) return;
      pack = compileArt(join(publicDir, 'assets'));
      workerRevision = sha256(Buffer.concat(['art-worker.js', 'art-sources-v1.js']
        .map(file => readFileSync(join(publicDir, file)))));
    },
    transformIndexHtml() {
      if (standaloneCore) return;
      const content = `/_art/manifests/${pack.version}.json`;
      return [
        {tag: 'meta', attrs: {name: 'mrs-art-manifest', content}, injectTo: 'head'},
        {tag: 'meta', attrs: {name: 'mrs-art-worker', content: workerRevision}, injectTo: 'head'},
      ];
    },
    writeBundle(output) {
      // dist/admin and dist share this on-disk pack, even for a standalone admin build.
      const root = admin ? dirname(resolve(output.dir)) : resolve(output.dir);
      if (standaloneCore) {
        for (const file of filesIn(publicDir)) {
          if (file.startsWith('assets/packages/') || file.startsWith('assets/portraits/')) continue;
          if (file.startsWith('assets/audio/voices/') && !/^assets\/audio\/voices\/(male|female)\//.test(file)) continue;
          const dest = join(root, file);
          mkdirSync(dirname(dest), {recursive:true});
          copyFileSync(join(publicDir,file),dest);
        }
        const dir = join(root,'assets/packages');
        mkdirSync(dir,{recursive:true});
        writeFileSync(join(dir,'index.json'),JSON.stringify({formatVersion:2,id:'empty',rulesDigest:sha256('[]'),packages:[],characters:[]}));
        return;
      }
      mkdirSync(join(root, '_art', 'blobs'), { recursive: true });
      mkdirSync(join(root, '_art', 'manifests'), { recursive: true });
      for (const [hash, encrypted] of pack.objects)
        writeFileSync(join(root, '_art', 'blobs', hash + '.bin'), encrypted);
      writeFileSync(join(root, '_art', 'manifests', pack.version + '.json'), pack.manifest);
      if (admin) {
        copyFileSync(join(publicDir, 'art-worker.js'), join(root, 'art-worker.js'));
        copyFileSync(join(publicDir, 'art-sources-v1.js'), join(root, 'art-sources-v1.js'));
        return;
      }
      // Keep Vite's public URL recognition for CSS while distributing only sealed media.
      for (const file of filesIn(publicDir)) {
        if (file.startsWith('assets/')) continue;
        const dest = join(root, file);
        mkdirSync(dirname(dest), { recursive: true });
        copyFileSync(join(publicDir, file), dest);
      }
    },
  };
}
