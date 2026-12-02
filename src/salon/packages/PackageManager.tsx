import { useEffect, useRef, useState } from 'react';
import { currentCatalog, installArchive, removeArchive, packageList, packageCharacter, chosenSkin, chooseLocalSkin, usePackageRevision } from './catalog';
import { UiIcon } from '../ui/UiIcon';
import '../styles/package-manager.css';

export function SkinPicker({id,value,onChange,disabled=false}:{id:string;value?:string;onChange?:(v:string)=>void;disabled?:boolean}) {
  usePackageRevision();
  const c=packageCharacter(id);
  if(!c || (c.skins?.length??0)<2)return null;
  return <label className="package-skin"><UiIcon name="cards" size={15}/>外观<select aria-label={c.name+'外观'} disabled={disabled}
    value={value??chosenSkin(c)?.id??c.defaultSkin} onChange={e=>onChange?onChange(e.target.value):chooseLocalSkin(c,e.target.value)}>
    {c.skins!.map(s=><option value={s.id} key={s.id}>{s.name}</option>)}</select></label>;
}

export function PackageManager({onClose}:{onClose:()=>void}) {
  usePackageRevision();
  const dialog=useRef<HTMLDialogElement>(null),input=useRef<HTMLInputElement>(null);
  const [busy,setBusy]=useState(false),[status,setStatus]=useState(''),[error,setError]=useState('');
  const run=async(task:()=>Promise<string>)=>{
    setBusy(true);setError('');setStatus('');
    try{setStatus(await task());}catch(e){setError(e instanceof Error?e.message:'操作失败。');}finally{setBusy(false);}
  };
  useEffect(()=>{const el=dialog.current!;el.showModal();return ()=>el.close();},[]);
  const packages=packageList();
  return <dialog ref={dialog} className="package-manager" aria-label="角色包管理" onCancel={e=>{e.preventDefault();if(!busy)onClose();}} onKeyDown={e=>e.stopPropagation()}>
    <header><h2>角色包</h2><button type="button" className="collection-icon-button" title="关闭" aria-label="关闭角色包" disabled={busy} onClick={onClose}><UiIcon name="close" size={18}/></button></header>
    <p className="pkg-total">当前目录 · {currentCatalog().characters.length} 位名人</p>
    {!!packages.length && <ul>{packages.map(p=><li key={p.id}><div><strong>{p.name}</strong><small>{p.kind==='skin'?'外观':'角色'} · {p.version}{p.missingCharacter && ' · 已停用（缺少所属角色）'}</small></div>
      <button type="button" className="pkg-remove" disabled={busy} aria-label={'移除'+p.name} onClick={()=>void run(async()=>{await removeArchive(p.id);return '已移除'+p.name;})}>移除</button></li>)}</ul>}
    <div className="pkg-import"><p>安装本地角色或外观，供单机使用。</p><input ref={input} type="file" accept=".zip,application/zip" aria-label="角色或外观 ZIP" disabled={busy} onChange={e=>{
      const file=e.target.files?.[0];e.target.value='';if(file)void run(async()=>'已安装'+await installArchive(file));
    }}/><button type="button" className="btn btn-primary" disabled={busy} onClick={()=>input.current?.click()}>{busy?'正在处理…':'导入 ZIP'}</button></div>
    <p className="pkg-status" role={error?'alert':'status'}>{error||status}</p>
  </dialog>;
}
