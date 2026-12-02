import type { Catalog } from './catalog';

const cacheName = 'mrs-published-releases-v1';
const active = '/_mrs-releases/active';
const objects = '/_mrs-releases/objects/';
const assetPath = /^\/api\/v1\/(?:package-assets\/[a-f0-9]{64}\/|assets\/)([a-f0-9]{64})$/;
const bundledPath = /^\/?assets\/packages\/media\/([a-f0-9]{64})\.[a-z0-9]+$/;
const archivePath = /^\/api\/v1\/catalog\/releases\/[^/]+\/packages\/([a-f0-9]{64})$/;

type Resource = { hash:string; local?:string; sources:Set<string>; limit:number };

function paths(value:unknown, visit:(value:string)=>void) {
  if(typeof value==='string') visit(value);
  else if(value && typeof value==='object') Object.values(value).forEach(child=>paths(child,visit));
}
function bundledMedia(catalog:Catalog) {
  const media=new Map<string,string>();
  paths(catalog,path=>{const match=bundledPath.exec(path);if(match)media.set(match[1],'/'+path.replace(/^\//,''))});
  return media;
}
function visitLegacyMedia(catalog:Catalog,visit:(path:string,hash:string,source:string)=>void){
  const ownerPaths=(data:unknown,owner?:string)=>paths(data,path=>{
    const match=bundledPath.exec(path);if(!match)return;
    const hash=match[1];
    visit(path,hash,owner?'/api/v1/package-assets/'+owner+'/'+hash:'/api/v1/assets/'+hash);
  });
  for(const c of catalog.characters){
    const {skins,...character}=c;
    const owner=c.packageRef?.checksum??catalog.packages.find(p=>p.characterId===c.id && p.kind!=='skin')?.sha256;
    ownerPaths(character,owner);
    for(const skin of skins??[])ownerPaths(skin,skin.packageRef?.checksum??owner);
  }
  ownerPaths(catalog.baseRules);
}
function releaseResources(catalog:Catalog,bundled:Catalog) {
  const media=bundledMedia(bundled), archives=new Map(bundled.packages.map(p=>[p.sha256,'/assets/packages/'+p.filename]));
  const needed=new Map<string,Resource>();
  paths(catalog,path=>{
    const match=assetPath.exec(path)??archivePath.exec(path);
    if(!match)return;
    const hash=match[1],zip=archivePath.test(path);
    const resource=needed.get(hash)??{hash,local:(zip?archives:media).get(hash),sources:new Set<string>(),limit:(zip?64:8)*1024*1024};
    resource.sources.add(path);needed.set(hash,resource);
  });
  visitLegacyMedia(catalog,(_path,hash,source)=>{
    const r=needed.get(hash)??{hash,local:media.get(hash),sources:new Set<string>(),limit:8*1024*1024};
    r.sources.add(source);needed.set(hash,r);
  });
  for(const p of catalog.packages){
    if(needed.has(p.sha256)||!/^[a-f0-9]{64}$/.test(p.sha256))continue;
    const source='/api/v1/catalog/releases/'+encodeURIComponent(catalog.id)+'/packages/'+p.sha256;
    needed.set(p.sha256,{hash:p.sha256,local:archives.get(p.sha256),sources:new Set([source]),limit:64*1024*1024});
  }
  return [...needed.values()];
}

async function copyObject(cache:Cache,key:string,resource:Resource,url:string) {
  const r=await fetch(url,{credentials:'omit',signal:AbortSignal.timeout(60000)});
  if(!r.ok || Number(r.headers.get('Content-Length'))>resource.limit)throw Error('版本资源下载失败。');
  const bytes=await r.arrayBuffer();
  if(bytes.byteLength>resource.limit)throw Error('版本资源过大。');
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');
  if(digest!==resource.hash)throw Error('版本资源校验失败。');
  await cache.put(key,new Response(bytes,{headers:{'Content-Type':r.headers.get('Content-Type')??'application/octet-stream','Content-Length':String(bytes.byteLength)}}));
}
async function stage(cache:Cache,all:Resource[],known:Set<string>,localOnly=false) {
  const queue=all.filter(r=>!known.has(r.hash));let cursor=0;
  const worker=async()=>{
    while(cursor<queue.length){
      const resource=queue[cursor++];
      const urls=new Set<string>();
      if(resource.local)urls.add(resource.local);
      if(!localOnly)resource.sources.forEach(url=>urls.add(url));
      let failure:unknown=Error('历史版本有资源尚未下载。');
      for(const url of urls){
        try{
          await copyObject(cache,objects+resource.hash,resource,url);
          known.add(resource.hash);failure=undefined;break;
        }catch(e){failure=e}
      }
      if(failure)throw failure;
    }
  };
  const completed=await Promise.allSettled(Array.from({length:Math.min(queue.length,3)},worker));
  for(const task of completed)if(task.status==='rejected')throw task.reason;
}
async function cachedHashes(cache:Cache) {
  return new Set((await cache.keys()).map(k=>new URL(k.url).pathname).filter(p=>p.startsWith(objects)).map(p=>p.slice(objects.length)));
}
const openCache=()=>typeof caches==='undefined'?undefined:caches.open(cacheName).catch(()=>undefined);

export function downloadPublished(bundled:Catalog,validate:(c:Catalog)=>Catalog):Promise<Catalog> {
  const sync=()=>syncPublished(bundled,validate);
  return navigator.locks ? navigator.locks.request('mrs-release-update',sync) : sync();
}
async function syncPublished(bundled:Catalog,validate:(c:Catalog)=>Catalog):Promise<Catalog> {
  const cache=await openCache(), known=cache?await cachedHashes(cache):new Set<string>();
  const prior=await cache?.match(active);
  let previous:Catalog|undefined;
  if(prior){
    try{previous=validate(await prior.json())}catch{await cache?.delete(active)}
  }
  const fallback=async()=>{
    if(previous && cache){
      try{await stage(cache,releaseResources(previous,bundled),known,true);return previous}
      catch{/* An incomplete, older cache cannot supply this release offline. */}
    }
    return bundled;
  };
  let response:Response;
  try{response=await fetch('/api/v1/catalog/releases/current/manifest',{
    headers:previous?{'If-None-Match':JSON.stringify(previous.id)}:{},signal:AbortSignal.timeout(6000)
  });}catch{return fallback()}
  if(response.status!==304 && (!response.ok || !response.headers.get('Content-Type')?.includes('json')))return fallback();
  try{
    const next=response.status===304 && previous ? previous : validate(await response.json());
    if(!cache)return next;
    await stage(cache,releaseResources(next,bundled),known);
    if(response.status!==304)await cache.put(active,Response.json(next));
    return next;
  }catch(error){
    console.warn('服务器版本资源尚未备齐，将在下次进入时重试。',error);
    return fallback();
  }
}

// Old clients rewrote a frozen match's public URLs into the then-installed frontend art paths.
// Keep the same digest; use the pinned owner (including independent skins) for historical media.
export async function restoreSnapshotMedia(catalog:Catalog,bundled:Catalog):Promise<Map<string,string>> {
  const replacements=new Map<string,string>(),media=bundledMedia(bundled),needed=new Map<string,Resource>();
  visitLegacyMedia(catalog,(path,hash,url)=>{
      const r=needed.get(hash)??{hash,local:media.get(hash),sources:new Set<string>(),limit:8*1024*1024};
      r.sources.add(url);needed.set(hash,r);
      if(!r.local && !replacements.has(path))replacements.set(path,url);
  });
  const cache=await openCache();
  if(cache && needed.size){
    const known=await cachedHashes(cache);
    // Cosmetic fetch failure must never discard a saved match. Retain its pinned source for a later retry.
    try{await stage(cache,[...needed.values()],known)}catch(e){console.warn('部分历史素材等待重试。',e)}
  }
  return replacements;
}
