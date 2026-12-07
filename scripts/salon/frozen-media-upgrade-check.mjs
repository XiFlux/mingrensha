// Exercise a pre-upgrade IndexedDB match (relative portrait paths) through the real table restore.
import assert from 'node:assert/strict';
import {createServer,request} from 'node:http';
import {chromium} from 'playwright';

const upstream=new URL(process.env.SALON_URL??'http://127.0.0.1:5180/');
const bundled=await (await fetch(new URL('/assets/packages/index.json',upstream))).json();
let retired='',historicalURL='',portrait,upgrade=false,offline=false,readbacks=0;
const server=createServer((req,res)=>{
  const send=(status,mime,data)=>{res.writeHead(status,{'Content-Type':mime,'Cache-Control':'no-store'});res.end(data)};
  if(req.url==='/api/v1/catalog/releases/current/manifest')return send(offline?503:404,'application/json','{}');
  if(upgrade && req.url==='/assets/packages/index.json'){
    return send(200,'application/json',JSON.stringify(bundled).replaceAll(retired,'assets/portraits/du.jpg'));
  }
  if(upgrade && req.url==='/'+retired)return send(404,'text/plain','removed from new bundle');
  if(historicalURL && req.url===historicalURL){
    if(offline)return send(503,'text/plain','offline');
    readbacks++;return send(200,'image/webp',portrait);
  }
  const proxy=request(new URL(req.url,upstream),{headers:{...req.headers,host:upstream.host}},r=>{res.writeHead(r.statusCode,r.headers);r.pipe(res)});
  proxy.on('error',()=>send(502,'text/plain','development server unavailable'));req.pipe(proxy);
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
let browser;
try {
  browser=await chromium.launch(process.env.PW_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PW_CHROMIUM_EXECUTABLE_PATH}:{channel:process.platform==='win32'?'msedge':'chromium'});
  const page=await browser.newPage({reducedMotion:'reduce'});
  await page.goto('http://127.0.0.1:'+server.address().port+'/?mode=identity5&seed=1229');
  await page.evaluate(async()=>{await navigator.serviceWorker.register('/art-worker.js');await navigator.serviceWorker.ready;if(!navigator.serviceWorker.controller)await new Promise(r=>navigator.serviceWorker.addEventListener('controllerchange',r,{once:true}))});
  await page.getByRole('radio',{name:/^选择/u}).first().click();
  await page.getByRole('button',{name:'确认出战'}).click();
  const own=page.locator('[data-pid="0"] [data-character]').first();
  await own.waitFor();
  await page.waitForFunction(()=>!!sessionStorage.getItem('mrs.local.match.v2.state'));
  const record=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('mrs.local.match.v2.state')));
  const owner=await own.getAttribute('data-character');
  const img=own.locator('img');retired=(await img.getAttribute('src')).replace(/^\//,'');
  const hash=/([a-f0-9]{64})\.[a-z0-9]+$/.exec(retired)?.[1];assert.ok(hash,retired);
  const ownerSHA=bundled.characters.find(c=>c.id===owner).packageRef.checksum;
  historicalURL='/api/v1/package-assets/'+ownerSHA+'/'+hash;
  portrait=Buffer.from(await(await fetch(new URL(retired,upstream))).arrayBuffer());
  // One previously installed digest survives the frontend update. The immutable match itself is untouched.
  await page.evaluate(async({hash,retired})=>{const file=await fetch(retired);const bytes=await file.arrayBuffer();
    const cache=await caches.open('mrs-published-releases-v1');
    await cache.put('/_mrs-releases/objects/'+hash,new Response(bytes,{headers:{'Content-Type':'image/webp','Content-Length':String(bytes.byteLength)}}));
  },{hash,retired});
  upgrade=true;offline=true;
  const reload=async()=>{
    await page.reload();await own.waitFor();
    await page.waitForFunction(expected=>{const img=document.querySelector('[data-pid="0"] [data-character] img');return img?.getAttribute('src')===expected && img.complete && img.naturalWidth>0},historicalURL);
    const resumed=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('mrs.local.match.v2.state')));
    assert.equal(resumed.id,record.id);assert.equal(resumed.state.players[0].charId,record.state.players[0].charId);
  };
  await reload();assert.equal(readbacks,0);
  await page.evaluate(async hash=>(await caches.open('mrs-published-releases-v1')).delete('/_mrs-releases/objects/'+hash),hash);
  offline=false;await reload();assert.equal(readbacks,1);
  offline=true;await reload();assert.equal(readbacks,1);
  console.log('PASS · Pre-upgrade IndexedDB table resumed with the same match ID. Retired portrait decoded offline, recovered from the pinned package on eviction, and resumed offline again.');
}finally{await browser?.close();server.closeAllConnections();await new Promise(r=>server.close(r))}
