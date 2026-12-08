// Run directly against the production cache module and service worker in Chromium.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {transform} from 'esbuild';
import {chromium} from 'playwright';

const digest = data => createHash('sha256').update(data).digest('hex');
const a=Buffer.from('first immutable object'), b=Buffer.from('new bytes'), archive=Buffer.from('verified archive object');
const official=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jFF0AAAAASUVORK5CYII=','base64');
const hashA=digest(a), hashB=digest(b), zip=digest(archive), bundledHash=digest(official);
const resources=new Map([[hashA,a],[hashB,b],[zip,archive],[bundledHash,official]]);
const code=(await transform(await readFile(new URL('../../src/salon/packages/releaseCache.ts',import.meta.url),'utf8'),{loader:'ts',format:'esm'})).code;
const version=v=>({id:v,formatVersion:2,rulesDigest:'rules',baseRules:{cards:{sha:{name:v}}},
  characters:[{id:'sample',portrait:'/api/v1/package-assets/'+zip+'/'+hashA, skin:'/api/v1/package-assets/'+zip+'/'+bundledHash,...(v==='new'?{extra:'/api/v1/assets/'+hashB}:{})}],
  packages:[{id:'sample',sha256:zip,filename:'/api/v1/catalog/releases/'+v+'/packages/'+zip}]});
const oldPath='assets/packages/media/'+bundledHash+'.png';
const bundled={...version('bundled'),characters:[{id:'official',portrait:oldPath}],packages:[]};
const upgraded={...bundled,id:'upgraded-bundle',characters:[]};
let release='old',corrupt=false, offline=false, validated=0, removed=false;
const counts=new Map();
const server=createServer(async(req,res)=>{
  const answer=(status,mime,body)=>{res.writeHead(status,{'Content-Type':mime});res.end(body)};
  if(req.url==='/')return answer(200,'text/html','<title>版本缓存验证</title>');
  if(req.url==='/release.js')return answer(200,'application/javascript',code);
  if(req.url==='/'+oldPath)return answer(removed?404:200,'image/png',removed?'removed':official);
  if(['/art-worker.js','/art-sources-v1.js'].includes(req.url))return answer(200,'application/javascript',await readFile(new URL('../../public'+req.url,import.meta.url)));
  if(req.url==='/api/v1/catalog/releases/current/manifest'){
    if(offline)return answer(503,'text/plain','unavailable');
    if(req.headers['if-none-match']===JSON.stringify(release)){validated++;return answer(304,'application/json','')}
    return answer(200,'application/json',JSON.stringify(version(release)));
  }
  const hash=req.url.split('/').pop();
  if(resources.has(hash)){counts.set(hash,(counts.get(hash)??0)+1);return answer(offline?503:200,'application/octet-stream',corrupt&&hash===hashB?'corrupt':resources.get(hash))}
  return answer(404,'text/plain','unknown');
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;
try{
  browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE});
  const page=await browser.newPage();await page.goto('http://127.0.0.1:'+server.address().port);
  await page.evaluate(async()=>{await navigator.serviceWorker.register('/art-worker.js');await navigator.serviceWorker.ready;if(!navigator.serviceWorker.controller)await new Promise(r=>navigator.serviceWorker.addEventListener('controllerchange',r,{once:true}))});
  const load=(bundle=bundled)=>page.evaluate(async bundled=>(await import('/release.js')).downloadPublished(bundled,c=>c),bundle);
  let loaded=await load();assert.equal(loaded.baseRules.cards.sha.name,'old');assert.equal(loaded.characters[0].skin,version('old').characters[0].skin);
  assert.equal((await load()).id,'old');assert.equal(validated,1);
  assert.equal(counts.get(hashA),1);assert.equal(counts.get(zip),1);
  release='new';corrupt=true;loaded=await load();assert.equal(loaded.id,'old');assert.equal(counts.get(hashB),1);
  corrupt=false;loaded=await load();assert.equal(loaded.baseRules.cards.sha.name,'new');assert.equal(counts.get(hashB),2);
  assert.equal(counts.get(hashA),1);assert.equal(counts.get(zip),1);assert.equal(counts.has(bundledHash),false);
  offline=true;const warmed=await load();assert.equal(warmed.id,'new');
  const got=await page.evaluate(async url=>{const r=await fetch(url,{headers:{Range:'bytes=0-2'}});return [r.status,await r.text()]},warmed.characters[0].extra);
  assert.deepEqual(got,[206,'new']);
  offline=false;release='old';assert.equal((await load()).id,'old');assert.equal(counts.get(hashA),1);assert.equal(counts.get(zip),1);
  release='new';corrupt=true;
  const first=await browser.newPage();
  await first.goto('http://127.0.0.1:'+server.address().port);
  const install=()=>first.evaluate(async bundled=>(await import('/release.js')).downloadPublished(bundled,c=>c),bundled);
  assert.equal((await install()).id,'bundled');
  corrupt=false;assert.equal((await install()).id,'new');
  removed=true;offline=true;
  assert.equal((await load(upgraded)).id,'old');
  const snapshot={...version('old'),characters:[{id:'sample',portrait:oldPath,packageRef:{checksum:zip}}]};
  const restore=()=>page.evaluate(async ({snapshot,upgraded,oldPath})=>{
    const saved=JSON.parse(sessionStorage.getItem('frozen')??JSON.stringify(snapshot));
    sessionStorage.setItem('frozen',JSON.stringify(saved));
    const paths=await (await import('/release.js')).restoreSnapshotMedia(saved,upgraded);
    const src=paths.get(oldPath);
    const image=new Image();image.src=src;await image.decode();
    return [image.naturalWidth,(await fetch(oldPath)).status,src];
  },{snapshot,upgraded,oldPath});
  assert.deepEqual(await restore(),[1,200,version('old').characters[0].skin]);
  await page.evaluate(async hash=>(await caches.open('mrs-published-releases-v1')).delete('/_mrs-releases/objects/'+hash),bundledHash);
  assert.equal((await load(upgraded)).id,'upgraded-bundle','a prior release missing retired art must not be selected offline');
  offline=false;assert.deepEqual(await restore(),[1,200,version('old').characters[0].skin]);assert.equal(counts.get(bundledHash),1);
  offline=true;assert.deepEqual(await restore(),[1,200,version('old').characters[0].skin]);assert.equal(counts.get(bundledHash),1);
  console.log('PASS · 官方与本服资源按摘要复用，损坏更新保留旧目录，重试只取缺失字节，离线读与回滚通过。');
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve))}
