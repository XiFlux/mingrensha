import {useEffect,useState,type ReactNode} from 'react';
import {localEngineReady,prepareLocalEngine} from './client';

export function LocalEngineBoundary({children}:{children:ReactNode}){
 const [ready,setReady]=useState(localEngineReady),[error,setError]=useState(''),[retry,setRetry]=useState(0);
 useEffect(()=>{let active=true;setError('');void prepareLocalEngine().then(()=>{if(active)setReady(true);},e=>{if(active)setError(e instanceof Error?e.message:'本地引擎加载失败。');});return()=>{active=false;};},[retry]);
 if(error)return <div className="screen-loading" role="alert">{error}<button type="button" className="btn btn-secondary" onClick={()=>setRetry(n=>n+1)}>重试</button></div>;
 if(!ready)return <div className="screen-loading" role="status">牌桌布置中…</div>;
 return <>{children}</>;
}
