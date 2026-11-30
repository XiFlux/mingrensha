import assert from 'node:assert/strict';
import { createDecipheriv, createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { setTimeout as pause } from 'node:timers/promises';
import { checkPublishedPackages } from './official-packages.mjs';

const html = await readFile(new URL('../dist/index.html',import.meta.url),'utf8');
const digest = html.match(/\/_art\/manifests\/([a-f0-9]{64})\.json/)?.[1];
assert.ok(digest,'Build the production web client first');
const tag = 'art-' + digest;
const root = 'https://raw.githubusercontent.com/XiFlux/mingrensha/' + tag + '/';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

async function get(path) {
  let last;
  for (let attempt=0;attempt<4;attempt++) {
    try {
      const r = await fetch(root+path,{signal:AbortSignal.timeout(30000),credentials:'omit'});
      if (!r.ok) throw new Error(path+' returned HTTP '+r.status);
      return Buffer.from(await r.arrayBuffer());
    } catch (e) { last=e; if (attempt<3) await pause(1200*(attempt+1)); }
  }
  throw last;
}
const bytes = await get('manifest.json');
assert.equal(hash(bytes),digest);
const manifest = JSON.parse(bytes);
const key = Buffer.from(manifest.key,'base64');
async function open(entry) {
  const data = await get('blobs/'+entry.hash+'.bin');
  assert.equal(data.length,entry.bytes+28,entry.path);
  const dec = createDecipheriv('aes-256-gcm',key,data.subarray(0,12));
  dec.setAuthTag(data.subarray(-16));
  const plain = Buffer.concat([dec.update(data.subarray(12,-16)),dec.final()]);
  assert.equal(hash(plain),entry.hash,entry.path);
  return plain;
}
const index = await open(manifest.files.find(f=>f.path==='/assets/packages/index.json'));
const archives = checkPublishedPackages(index,manifest.files);
const files = manifest.files.filter(f=>f.path.startsWith('/assets/packages/') && f.mime==='application/zip');
for (let i=0;i<files.length;i+=4) {
  await Promise.all(files.slice(i,i+4).map(async file=>{
    const zip = await open(file);
    assert.equal(zip.readUInt32LE(0),0x04034b50,file.path);
  }));
}
const catalog = JSON.parse(index);
console.log(JSON.stringify({tag,source:'GitHub Raw',catalog:catalog.id,characters:catalog.characters.length,
  verifiedArchives:archives,verifiedBytes:files.reduce((n,f)=>n+f.bytes,0),rulesDigest:catalog.rulesDigest}));
