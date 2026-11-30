import { useEffect, useState, type ReactNode } from 'react';
import { preparePackageCatalog } from './catalog';

export function PackageBoundary({children}:{children:ReactNode}){
  const [ready,setReady]=useState(false),[error,setError]=useState(''),[retry,setRetry]=useState(0);
  useEffect(()=>{
    let mounted=true;
    setError('');
    void preparePackageCatalog().then(()=>{if(mounted)setReady(true);},e=>{if(mounted)setError(e instanceof Error?e.message:'无法打开角色目录。');});
    return ()=>{mounted=false;};
  },[retry]);
  if(error)return <div className="screen-loading" role="alert">{error}<button type="button" className="btn" onClick={()=>setRetry(n=>n+1)}>重试</button></div>;
  return ready?<>{children}</>:<div className="screen-loading" role="status">正在整理名人图鉴…</div>;
}
