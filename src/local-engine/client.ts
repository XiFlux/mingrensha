import {localEngineAssets} from './generated-assets';

type GoHost={importObject:WebAssembly.Imports;run(instance:WebAssembly.Instance):Promise<void>};
type EngineGlobal=typeof globalThis & {Go?:new()=>GoHost;__mrsLocalEngineCall?:(request:string)=>string};
const host=globalThis as EngineGlobal;
let preparing:Promise<void>|undefined;
let failed:Error|undefined;
let installedCatalog='';
export const localEngineReady=()=>typeof host.__mrsLocalEngineCall==='function';

/** Initialization is asynchronous; each action afterwards remains one synchronous
 * step so React commits the same intermediate frames as the original engine. */
export function prepareLocalEngine():Promise<void>{
 if(localEngineReady())return Promise.resolve();
 if(preparing)return preparing;
 failed=undefined;
 preparing=(async()=>{
  if(!host.Go)await new Promise<void>((resolve,reject)=>{
   const script=document.createElement('script');script.src=localEngineAssets.runtime;
   script.onload=()=>resolve();script.onerror=()=>{script.remove();reject(new Error('本地引擎运行库加载失败，请刷新重试。'));};
   document.head.appendChild(script);
  });
  if(!host.Go)throw new Error('浏览器未能初始化本地引擎。');
  const response=await fetch(localEngineAssets.wasm);
  if(!response.ok)throw new Error('本地引擎加载失败，请刷新重试。');
  const go=new host.Go();
  const bytes=await response.arrayBuffer();
  const {instance}=await WebAssembly.instantiate(bytes,go.importObject);
  void go.run(instance).catch(error=>{failed=error instanceof Error?error:new Error(String(error));});
  if(!localEngineReady())throw failed??new Error('本地引擎未完成初始化。');
 })().catch(error=>{preparing=undefined;throw error;});
 return preparing;
}

export function callLocalEngine<T>(method:string,args:unknown[]=[],catalog?:unknown,catalogKey?:number):T{
 const catalogJSON=catalog===undefined?'':catalogKey===undefined?JSON.stringify(catalog):String(catalogKey);
 const changed=catalogJSON!==installedCatalog;
 const envelope=JSON.stringify({protocol:1,method,args,...(changed&&catalog!==undefined?{catalog}:{})});
 const result=callLocalJSON<T>(envelope);
 if(changed)installedCatalog=catalogJSON;
 return result;
}

export function callLocalJSON<T>(envelope:string):T{
 if(failed)throw failed;
 if(!host.__mrsLocalEngineCall)throw new Error('本地引擎尚未加载。');
 const response=JSON.parse(host.__mrsLocalEngineCall(envelope)) as {value:T;error?:string};
 if(response.error)throw new Error(response.error);
 return response.value;
}
