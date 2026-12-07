import { useEffect, useState } from 'react';
import type { Session } from '../contracts/account';
import type { CatalogDraft, CatalogRelease } from '../contracts/content';
import { api } from './api';
import './releaseWorkbench.css';

type ChangeSet = {rules: string[]; presentation: string[]; resources: string[]; modes: string[]};
type Entry = {key: string; label: string; status: 'mapped' | 'conflict' | 'missing' | 'unsupported'; detail: string; selectable: boolean};
type Props = {draft: CatalogDraft; session: Session; releases: CatalogRelease[]; onSaved: (d: CatalogDraft) => void};
const statusLabels = {mapped:'可迁移', conflict:'同标识冲突', missing:'缺少原件', unsupported:'需手动转换'};
const titles = {rules:'结算变化', presentation:'仅表现变化', resources:'下载资源变化', modes:'涉及模式'};
const modeNames: Record<string,string> = {identity5:'五人暗局',identity8:'八人暗局',team4:'双人协作',landlord3:'斗地主'};

export function ReleaseWorkbench({draft,session,releases,onSaved}: Props) {
  const [base,setBase] = useState(''), [source,setSource] = useState(''), [show,setShow] = useState(false);
  const [diff,setDiff] = useState<ChangeSet>(), [preview,setPreview] = useState<{revision:number;items:Entry[]}>();
  const [selected,setSelected] = useState<string[]>([]), [reason,setReason] = useState('');
  const [error,setError] = useState(''), [busy,setBusy] = useState(false), [message,setMessage] = useState('');
  useEffect(()=>{
    let active=true;setDiff(undefined);setError('');
    api<{changes:ChangeSet}>(`/admin/catalog/release-diff?base=${encodeURIComponent(base)}`).then(r=>{if(active)setDiff(r.changes)}).catch(e=>{if(active)setError(e.message)});
    return ()=>{active=false};
  },[base,draft.revision]);
  useEffect(()=>{
    let active=true;setPreview(undefined);setSelected([]);setReason('');
    if (show) api<{revision:number;items:Entry[]}>(`/admin/catalog/migration?source=${encodeURIComponent(source)}`).then(r=>{if(active)setPreview(r)}).catch(e=>{if(active)setError(e.message)});
    return ()=>{active=false};
  },[source,show,draft.revision]);
  const apply=async()=>{
    if (!preview || preview.revision!==draft.revision || !selected.length || !reason.trim()) return;
    setBusy(true);setError('');setMessage('');
    try{
      const saved=await api<CatalogDraft>('/admin/catalog/migration','POST',{revision:preview.revision,source,reason,keys:selected},session.csrfToken);
      onSaved(saved);setMessage(`已将 ${selected.length} 项迁入正式草稿。`);
    }catch(e){setError((e as Error).message)}finally{setBusy(false)}
  };
  const options=releases.map(r=><option key={r.id} value={r.id}>{r.id}</option>);
  return <section className="admin-release-workbench" aria-label="发布差异与迁移">
    <label>草稿比较基准<select value={base} onChange={e=>setBase(e.target.value)}><option value="">当前发布版本</option>{options}</select></label>
    {diff && <div>{(Object.keys(titles) as (keyof ChangeSet)[]).map(key=><details key={key}>
      <summary>{titles[key]} · {diff[key].length}</summary>
      <ul>{diff[key].map(value=><li key={value}>{key==='modes' ? modeNames[value]??value : value}</li>)}</ul>
    </details>)}</div>}
    <details onToggle={e=>setShow(e.currentTarget.open)}>
      <summary>迁移历史兼容配置</summary>
      <label>读取来源<select value={source} disabled={busy} onChange={e=>setSource(e.target.value)}><option value="">当前兼容草稿</option>{options}</select></label>
      {preview?.items.length===0 && <p>没有需要迁移的自定义配置。</p>}
      {preview && preview.items.length>0 && <><div className="admin-table-wrap"><table><thead><tr><th>采用</th><th>对象</th><th>状态</th><th>变更</th></tr></thead><tbody>
        {preview.items.map(item=><tr key={item.key}><td><input type="checkbox" aria-label={`采用 ${item.label} ${item.key}`} disabled={busy||!item.selectable} checked={selected.includes(item.key)}
          onChange={e=>setSelected(e.target.checked?[...selected,item.key]:selected.filter(k=>k!==item.key))}/></td><td>{item.label}</td><td>{statusLabels[item.status]}</td><td>{item.detail}</td></tr>)}
      </tbody></table></div><label>迁移原因<input value={reason} maxLength={500} onChange={e=>setReason(e.target.value)}/></label>
      <button disabled={busy||!reason.trim()||!selected.length||preview.revision!==draft.revision} onClick={()=>void apply()}>将所选 {selected.length} 项迁入草稿</button></>}
    </details>
    {error&&<p role="alert">{error}</p>}{message&&<p role="status">{message}</p>}
  </section>;
}
