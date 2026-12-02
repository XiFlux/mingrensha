import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Session } from '../contracts/account';
import type { CatalogDraft, CharacterDefinition } from '../contracts/content';
import { api } from './api';
import { PackageSourceEditor } from './PackageSourceEditor';
import standard from '../content/base/standard.json';
import { packageExportURL, type PackageCapabilities, type PackageMetadata } from './packageApi';

export function CharacterPackages({ session, draft, capabilities, onImported, mode='identity5',onCard }: { session: Session; draft: CatalogDraft; capabilities: PackageCapabilities | null; onImported: (draft: CatalogDraft) => void;mode?:string;onCard?:(id:string)=>void }) {
  const [items, setItems] = useState<PackageMetadata[]>([]), [file, setFile] = useState<File | null>(null), [reason, setReason] = useState(''), [replaceId, setReplaceId] = useState('');
  const [error, setError] = useState(''), [busy, setBusy] = useState(false), [result, setResult] = useState<{ before?: CharacterDefinition; after?: CharacterDefinition; metadata: PackageMetadata; duplicate: boolean } | null>(null);
  const [editReason,setEditReason]=useState('');
  const [editing,setEditing]=useState<{id:string;skin?:string}|null>(null);
  const [notice,setNotice]=useState('');
  const [keepFiles,setKeepFiles]=useState<string[]>([]);
  const [mergeVersion,setMergeVersion]=useState('');
  const [preview,setPreview]=useState<{revision:number;file:File;target:string;changes:Record<string,string>|null;manifest:{packageId:string;version:string}}|null>(null);
  const reviewed=preview && preview.revision===draft.revision && preview.file===file && preview.target===replaceId;
  const formal=draft.document.salonCharacters??[];
  const [query,setQuery]=useState('');
  const visible=formal.filter(c=>[c.name,c.id,c.packageRef?.id].some(s=>s?.toLowerCase().includes(query.trim().toLowerCase())));
  const scopeMode=(mode==='identity8'?'local.':'online.')+mode;
  const effective=(c:CharacterDefinition)=>{
    const profile=c.modeProfiles?.[scopeMode as keyof NonNullable<typeof c.modeProfiles>];
    return c.enabled===false||profile?.enabled===false?'停用':(profile?.initialHp??c.initialHp??c.hp)+' / '+(profile?.maxHp??c.maxHp);
  };
  const either=[...new Map([...draft.document.characters,...formal].map(c=>[c.id,c])).values()];
  const updateFormal=async(c:CharacterDefinition,item:{enabled:boolean}|{removeSkin:string})=>{
    setBusy(true);setError('');
    try{
      const next=await api<CatalogDraft>('/admin/catalog/salon-characters/'+encodeURIComponent(c.id),'PUT',
        {revision:draft.revision,reason:editReason.trim(),item},session.csrfToken);
      onImported(next);setEditReason('');
    }catch(e){setError((e as Error).message);}finally{setBusy(false);}
  };
  const [review,setReview]=useState<{revision:number;valid:boolean;error?:string;dependencies:{package:{id:string};requires:Record<string,string>}[];changes:{characterId:string;change:string;rulesChanged:boolean}[]}|null>(null);
  const reviewPackages=async()=>{
    setBusy(true);setError('');
    try{
      const [deps,diff]=await Promise.all([
        api<{revision:number;valid:boolean;error:string;packages:{package:{id:string};requires:Record<string,string>}[]}>('/admin/character-packages/dependencies'),
        api<{revision:number;changes:{characterId:string;change:string;rulesChanged:boolean}[]}>('/admin/character-packages/diff?base='+encodeURIComponent(draft.baseReleaseId)),
      ]);
      if(deps.revision!==diff.revision||diff.revision!==draft.revision)throw Error('草稿已更新，请刷新后复核。');
      setReview({revision:diff.revision,valid:deps.valid,error:deps.error,dependencies:deps.packages.filter(p=>Object.keys(p.requires??{}).length),changes:diff.changes});
    }catch(e){setError((e as Error).message);}finally{setBusy(false);}
  };
  const fileInput = useRef<HTMLInputElement>(null);
  const reload = () => api<{ items: PackageMetadata[] }>('/admin/character-packages').then(value => setItems(value.items));
  useEffect(() => { void reload().catch(e => setError(e.message)); }, []);
  const submit = async (event: FormEvent) => {
    event.preventDefault(); if (!file || !capabilities) return;
    setError(''); setBusy(true); setResult(null);
    try {
      if (file.size > capabilities.limits.compressedBytes) throw new Error('角色包超过服务器允许的压缩文件大小。');
      const body = new FormData(); body.append('file', file); body.append('revision', String(draft.revision)); body.append('reason', reason.trim());
      if (replaceId) body.append('replaceId', replaceId);
      if(replaceId&&!reviewed){
        const checked=await api<{revision:number;changes:Record<string,string>|null;manifest:{packageId:string;version:string;characterId:string}}>('/admin/character-packages/import?preview=1','POST',body,session.csrfToken);
        if(checked.manifest.characterId!==replaceId)throw Error('请选择与 ZIP 相同的角色。');
        setPreview({...checked,file,target:replaceId});setKeepFiles([]);setMergeVersion('');return;
      }
      if(reviewed && keepFiles.length){body.append('retain',JSON.stringify(keepFiles));body.append('newVersion',mergeVersion);}
      const value = await api<{ draft: CatalogDraft; package: PackageMetadata; duplicate: boolean }>('/admin/character-packages/import', 'POST', body, session.csrfToken);
      const id = value.package.characterId;
      const matches=(c:CharacterDefinition)=>c.packageRef?.checksum===value.package.digest || c.skins?.some(s=>s.packageRef?.checksum===value.package.digest);
      const nextFormal=value.draft.document.salonCharacters?.find(c=>c.id===id && matches(c));
      const after=nextFormal??value.draft.document.characters.find(c=>c.id===id);
      const before=(nextFormal?formal:draft.document.characters).find(c=>c.id===id);
      setResult({metadata:value.package,duplicate:value.duplicate,before,after});
      onImported(value.draft); setFile(null); if (fileInput.current) fileInput.current.value = ''; setReason(''); setReplaceId(''); await reload();
    } catch (e) {
      const issue=e as Error&{issues?:{code:string;file:string;field?:string;message:string}[]};
      setError(issue.issues?.map(i=>[i.file,i.field,i.code,i.message].filter(Boolean).join(' · ')).join('\n')||issue.message);
    } finally { setBusy(false); }
  };
  const changes = result ? [...new Set([...Object.keys(result.before ?? {}), ...Object.keys(result.after ?? {})])].filter(key => JSON.stringify((result.before as unknown as Record<string, unknown>)?.[key]) !== JSON.stringify((result.after as unknown as Record<string, unknown>)?.[key])) : [];
  return <div aria-label="角色包管理">
    {error && <p className="content-alert" role="alert">{error}</p>}
    {notice && <p className="content-notice" role="status">{notice}</p>}
    {editing&&<PackageSourceEditor key={editing.id+'/'+(editing.skin??'')} {...editing} cards={draft.document.baseRules?.cards??standard.cards} onCard={onCard} preferredMode={scopeMode} csrf={session.csrfToken} revision={draft.revision}
      onClose={()=>setEditing(null)} onSaved={next=>{onImported(next);setEditing(null);setNotice('新包版本已保存至草稿。');void reload().catch(e=>setError(e.message));}}/>}
    <details><summary>导入角色或独立皮肤 ZIP</summary>
    {!capabilities && <p role="status">正在读取服务器能力；读取成功后可以导入。</p>}
    <form onSubmit={submit}><fieldset disabled={busy || !capabilities}>
      <label>角色或外观 ZIP<input ref={fileInput} aria-label="标准角色包 ZIP" type="file" accept=".zip,application/zip" required onChange={e => { setFile(e.target.files?.[0] ?? null); setResult(null); }} /></label>
      {capabilities && <p className="admin-muted">压缩包上限 {Math.floor(capabilities.limits.compressedBytes / 1024 / 1024)} MB · 解压上限 {Math.floor(capabilities.limits.expandedBytes / 1024 / 1024)} MB · 至多 {capabilities.limits.files} 个文件</p>}
      <label>替换已有角色<select aria-label="替换已有角色" value={replaceId} onChange={e => setReplaceId(e.target.value)}><option value="">作为新角色导入</option>{either.map(c => <option key={c.id} value={c.id}>{c.name}（{c.id}）</option>)}</select></label>
      <p className="admin-muted">更新同一角色时，请选择要替换的角色。</p>
      <label>导入原因<textarea required maxLength={500} value={reason} onChange={e => setReason(e.target.value)} /></label>
      {reviewed&&<section className="content-notice"><strong>{preview.manifest.packageId} · {preview.manifest.version}</strong><p>勾选要保留的本服文件，其余采用导入版本。</p>
        <ul>{Object.entries(preview.changes??{}).map(([path,change])=><li key={path}>{path==='manifest.json'?('包清单 · '+change):<label><input type="checkbox" checked={keepFiles.includes(path)} onChange={e=>setKeepFiles(v=>e.target.checked?[...v,path]:v.filter(p=>p!==path))}/>保留本服 · {path}（上游{change}）</label>}</li>)}</ul>
        {keepFiles.length>0&&<label>合并后的新版本号<input required value={mergeVersion} onChange={e=>setMergeVersion(e.target.value)}/></label>}
        <button type="button" onClick={()=>{setPreview(null);setFile(null);if(fileInput.current)fileInput.current.value='';}}>取消替换</button></section>}
      <button className="admin-primary" disabled={!file || !reason.trim()}>{replaceId?(reviewed?'确认替换草稿版本':'预览替换差异'):'校验并导入草稿'}</button>
    </fieldset></form></details>
    {result && <section className="content-notice" role="status"><h3>{result.duplicate ? '角色包已存在，已核对草稿' : '角色包已导入草稿'}</h3><p>{result.metadata.packageId} · {result.metadata.version} · {result.before ? '替换已有角色' : '新增角色'}</p><p>变更字段：{changes.join('、') || '无差异'}。请检查角色和模式设置，再前往「发布记录」发布。</p><details><summary>查看导入前后配置</summary><div className="admin-content-columns"><pre className="package-json">{JSON.stringify(result.before ?? null, null, 2)}</pre><pre className="package-json">{JSON.stringify(result.after ?? null, null, 2)}</pre></div></details></section>}
    {draft.document.salonCharacters && <section><h3>正式角色目录</h3>
      <label>查找角色或包<input type="search" value={query} onChange={e=>setQuery(e.target.value)} /></label>
      <label>变更原因<input maxLength={500} value={editReason} onChange={e=>setEditReason(e.target.value)}/></label>
      <div className="admin-table-wrap"><table><thead><tr><th>角色</th><th>模式体力</th><th>操作</th><th>导出</th></tr></thead><tbody>{visible.map(c=><tr key={c.id}>
        <td>{c.name}<small>{c.packageRef?.version}</small></td><td>{effective(c)}<small>包默认 {c.initialHp??c.hp} / {c.maxHp}</small></td>
        <td><button type="button" disabled={busy||!c.packageRef} onClick={()=>{setEditing({id:c.id});setNotice('')}}>编辑角色包</button>
          <button type="button" disabled={busy||!editReason.trim()} onClick={()=>void updateFormal(c,{enabled:c.enabled===false})}>{c.enabled===false?'启用':'停用'}</button>
          {c.skins?.filter(s=>s.packageRef).map(s=><div key={s.id}><button type="button" onClick={()=>{setEditing({id:c.id,skin:s.id});setNotice('')}}>编辑「{s.name}」</button><button type="button" disabled={busy||!editReason.trim()} onClick={()=>void updateFormal(c,{removeSkin:s.id})}>移除外观「{s.name}」</button></div>)}</td>
        <td>{c.packageRef&&<a href={packageExportURL(c.id,'version',c.packageRef.version,c.packageRef.id)}>当前包原件</a>} <a href={packageExportURL(c.id,'draft',undefined,undefined,'salon')}>连同外观导出</a></td>
      </tr>)}</tbody></table></div>
      <a className="package-download" href="/api/v1/admin/character-packages/export-all?source=draft&amp;ruleset=salon">下载正式角色集合包</a>
    </section>}
    {draft.document.salonCharacters && <section><button type="button" disabled={busy} onClick={()=>void reviewPackages()}>核对依赖与草稿差异</button>
      {review?.revision===draft.revision&&<div role="status"><p>{review.valid?'依赖完整':review.error} · {review.changes.length} 位角色有变更</p>
        {review.changes.map(c=><p key={c.characterId}>{c.characterId} · {c.change==='added'?'新增':c.change==='removed'?'移除':'更新'} · {c.rulesChanged?'结算有变动':'外观或资料变动'}</p>)}
        {review.dependencies.map(d=><p key={d.package.id}>{d.package.id} → {Object.entries(d.requires).map(([id,v])=>id+' '+v).join('、')}</p>)}
      </div>}
    </section>}
    {capabilities?.ruleLanguage&&<details><summary>规则接口</summary>{Object.entries(capabilities.ruleLanguage).map(([group,items])=><p key={group}><strong>{{events:'时机',operations:'操作',modifiers:'修正',capabilities:'能力'}[group]??group}</strong> {items.join(' · ')}</p>)}</details>}
    <details><summary>兼容角色目录</summary>
    <a className="package-download" href="/api/v1/admin/character-packages/export-all?source=draft">下载全部角色集合包</a>
    <div className="admin-table-wrap"><table><thead><tr><th>角色</th><th>包版本</th><th>下载</th></tr></thead><tbody>{draft.document.characters.map(c => <tr key={c.id}><td>{c.name}<small>{c.id}</small></td><td>{c.packageRef ? `${c.packageRef.id} · ${c.packageRef.version}` : '内置角色 / 未绑定包'}</td><td><a href={packageExportURL(c.id)}>下载当前草稿角色包</a></td></tr>)}</tbody></table></div>
    </details><details><summary>历史包原件</summary>
    {items.length === 0 ? <p>尚无上传记录；内置角色可直接导出。</p> : <div className="admin-table-wrap"><table><thead><tr><th>角色 / 包</th><th>版本</th><th>导入时间</th><th>下载</th></tr></thead><tbody>{items.map(item => <tr key={`${item.characterId}-${item.version}-${item.digest}`}><td>{item.characterId}<small>{item.packageId}</small></td><td>{item.version}<small title={item.digest}>{item.digest.slice(0, 12)}</small></td><td>{new Date(item.createdAt).toLocaleString('zh-CN')}</td><td><a href={packageExportURL(item.characterId, 'version', item.version, item.packageId)}>下载原始包</a></td></tr>)}</tbody></table></div>}
    </details></div>;
}
