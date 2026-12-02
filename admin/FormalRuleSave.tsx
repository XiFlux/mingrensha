import { useState } from 'react';
import type { CatalogDraft } from '../contracts/content';
import { api } from './api';

export type SaveFormal = (section:'cards'|'modes',id:string,item:unknown,revision:number,reason:string)=>Promise<void>;
export function mediaURL(path:string) {
  if (/^\/?assets\//.test(path)) return '/admin/media/'+path.replace(/^\/?assets\//,'');
  if (/^\/api\/v1\/(?:package-assets\/[0-9a-f]{64}\/|assets\/)[0-9a-f]{64}$/.test(path)) return path;
  return undefined;
}
export function useDraftRevision(initial:number) {
  const [revision,setRevision]=useState(initial);
  const [server,setServer]=useState<CatalogDraft>();
  const [error,setError]=useState('');
  const fail=async(e:unknown)=>{
    setError((e as Error).message);
    if((e as {code?:string}).code==='REVISION_CONFLICT'){
      try{
        const fresh=await api<CatalogDraft>('/admin/catalog/draft');
        if(fresh.revision!==revision)setServer(fresh);
      }catch(failure){setError('无法读取最新草稿。当前编辑已保留，可再次保存重试。'+(failure as Error).message)}
    }
  };
  return {revision,server,error,fail,setError,retain:()=>{if(server)setRevision(server.revision);setServer(undefined);setError('')}};
}
export function SaveFields({busy,state,reason,onReason,local,stored,reload}:{
  busy:boolean;state:ReturnType<typeof useDraftRevision>;reason:string;onReason:(s:string)=>void;
  local:unknown;stored:(d:CatalogDraft)=>unknown;reload:(d:CatalogDraft)=>void;
}) {
  const remote=state.server;
  return <div className="formal-save">
    {state.error && <p role="alert" className="content-alert">{state.error}</p>}
    {remote && <fieldset><legend>草稿已更新 · #{remote.revision}</legend>
      <div className="formal-grid">{[['我正在编辑',local],['服务器当前条目',stored(remote)]].map(([name,data])=><details key={String(name)}>
        <summary>{String(name)}</summary><pre>{JSON.stringify(data,null,2)}</pre>
      </details>)}</div>
      <div className="content-actions"><button type="button" onClick={()=>reload(remote)}>采用服务器条目</button>
        <button type="button" onClick={state.retain}>保留我的条目，继续编辑</button></div>
    </fieldset>}
    <label>改动说明<input required maxLength={500} value={reason} onChange={e=>onReason(e.target.value)} placeholder="用于发布记录"/></label>
    <button className="admin-primary" disabled={busy||Boolean(remote)} type="submit">{busy?'保存中…':'保存草稿'}</button>
  </div>;
}
