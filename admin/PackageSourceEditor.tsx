import { useEffect, useRef, useState } from 'react';
import type { CatalogDraft } from '../contracts/content';
import type { PackageEditorView, PackageSaveResult } from '../contracts/packageEditor';
import { api } from './api';
import { skillCardReferences } from './skillCardReferences';
import './packageEditor.css';

type Row = Record<string, unknown>;
type Target = { id: string; skin?: string };
type Props = Target & { preferredMode: string; cards:Record<string,{name:string}>; onCard?:(id:string)=>void; csrf: string; revision: number; onSaved: (draft: CatalogDraft) => void; onClose: () => void };
const row = (value: unknown): Row => (value && typeof value === 'object' && !Array.isArray(value)) ? value as Row : {};
const str = (value: unknown) => typeof value === 'string' ? value : '';
const sourceURL = ({id, skin}: Target, media = false) => '/admin/character-packages/' + encodeURIComponent(id) + (media ? '/source-media' : '/source') + '?' + new URLSearchParams(skin ? {skin} : {});
const modeName = (id: string) => {
  const [channel, mode] = id.split('.');
  return (channel === 'local' ? '单机' : '联机') + ' · ' + ({ identity5: '五人', identity8: '八人', team4: '双人协作', landlord3: '斗地主' }[mode] ?? mode);
};

function ProgramEditor({ value, onChange, onValid }: {value: unknown; onChange: (value: unknown) => void; onValid: (valid: boolean) => void}) {
  const [source, setSource] = useState(() => JSON.stringify(value ?? {}, null, 2));
  const [error, setError] = useState('');
  const [readOnly]=useState(()=>{const understood=['procedures','usableZones','targetRules','deckAdditions','immuneTo','responses','adjustments','modifiers','capabilities','triggers'];return Object.keys(row(value)).some(key=>!understood.includes(key))});
  if(readOnly) return <details><summary>扩展规则 · 只读</summary><pre>{JSON.stringify(value,null,2)}</pre></details>;
  return <label>声明式规则<textarea spellCheck={false} rows={9} value={source} onChange={e => {
    const text = e.target.value;
    setSource(text);
    try {
      const parsed: unknown = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw Error();
      onChange(parsed); setError(''); onValid(true);
    } catch { setError('规则须为完整的 JSON 对象。'); onValid(false); }
  }}/>{error && <span role="alert">{error}</span>}</label>;
}

export function PackageSourceEditor(props: Props) {
  const [view,setView] = useState<PackageEditorView>();
  const [error,setError] = useState('');
  const [attempt,setAttempt] = useState(0);
  const url=sourceURL(props);
  useEffect(() => {
    let active=true; setView(undefined); setError('');
    void api<PackageEditorView>(url).then(v=>{if(active)setView(v)}).catch(e=>{if(active)setError(e.message)});
    return ()=>{active=false};
  },[url,attempt]);
  if (!view) return <section className="package-editor" aria-label="角色包编辑"><h3>读取包原件</h3>{error ? <p role="alert">{error} <button onClick={()=>setAttempt(a=>a+1)}>重试</button></p> : <p role="status">正在加载…</p>}<button onClick={props.onClose}>关闭</button></section>;
  return <SourceForm key={view.ref.checksum} {...props} view={view}/>;
}

function SourceForm({view,...props}:Props & {view: PackageEditorView}){
  const editorRef=useRef<HTMLElement>(null);
  useEffect(()=>{editorRef.current?.focus({preventScroll:true});editorRef.current?.scrollIntoView({block:'start'})},[]);
  const {manifest,documents,assets}=view.source;
  const [docs,setDocs]=useState(documents);
  const [files,setFiles]=useState<Record<string,File>>({});
  const [newVoice,setNewVoice]=useState({id:'',skill:'death',text:'',file:null as File|null});
  const [voiceInputKey,setVoiceInputKey]=useState(0);
  const [version,setVersion]=useState(()=>manifest.version.replace(/^(\d+\.\d+\.)(\d+).*$/,(_,prefix,patch)=>prefix+(Number(patch)+1)));
  const [reason,setReason]=useState('');
  const [mode,setMode]=useState(view.modes.includes(props.preferredMode)?props.preferredMode:view.modes[0]??'');
  useEffect(()=>{if(view.modes.includes(props.preferredMode))setMode(props.preferredMode)},[view,props.preferredMode]);
  const [error,setError]=useState('');
  const [invalidRules,setInvalidRules]=useState<Record<string,boolean>>({});
  const [latest,setLatest]=useState<PackageEditorView>();
  const [busy,setBusy]=useState(false);
  const root=row(docs[manifest.entry]);
  const modes=row(docs['modes.json']);
  const profile=row(modes[mode]);
  const baseSkills=(manifest.skillOrder??[]).map(id=>row(docs['skills/'+id+'.json']));
  const overrides=Array.isArray(profile.skills)?profile.skills.map(row):undefined;
  const setDoc=(name:string,v:unknown)=>setDocs(prev=>({...prev,[name]:v}));
  const setField=(file:string,field:string,v:unknown)=>setDoc(file,{...row(docs[file]),[field]:v});
  const mediaLink=(path:string)=>'/api/v1'+sourceURL(props,true)+'&'+new URLSearchParams({asset:assets[path],digest:view.ref.checksum});
  const voices=Array.isArray(docs['voices.json']) ? docs['voices.json'] as Row[] : [];
  const changes=Object.fromEntries(Object.entries(docs).filter(([k,v])=>JSON.stringify(v)!==JSON.stringify(documents[k])));
  const dirty=Object.keys(changes).length+Object.keys(files).length>0;
  const editsPending=dirty || Object.values(invalidRules).some(Boolean);
  const leave=(action:()=>void)=>{if(!editsPending||window.confirm('离开后将放弃当前尚未保存的包修改。继续？'))action()};
  const editSkill=(skill:Row,scope:string,change:(next:Row)=>void)=>{
    const id=str(skill.id), key=scope+'/'+id;
    return <details key={key}><summary>{str(skill.name)} · {id}</summary>
      <label>技能说明<textarea value={str(skill.text)} onChange={e=>change({...skill,text:e.target.value})}/></label>
      <ProgramEditor value={skill.program} onChange={program=>change({...skill,program})} onValid={ok=>setInvalidRules(v=>({...v,[key]:!ok}))}/>
      <div className="package-links">{Array.from(skillCardReferences(skill.program),([card,relation])=>{
        const name=props.cards[card]?.name;
        return name && props.onCard ? <button type="button" key={card} onClick={()=>leave(()=>props.onCard?.(card))}>{relation} · {name}</button> : null;
      })}</div>
    </details>;
  };
  const canSave=dirty && !busy && version!==manifest.version && !!reason.trim() && props.revision===view.revision && !Object.values(invalidRules).some(Boolean);
  const editMedia=(path:string)=>{
    if(!assets[path]&&!files[path])return null;
    return <MediaInput key={path} path={path} url={mediaLink(path)} file={files[path]} onFile={f=>setFiles(prev=>({...prev,[path]:f}))} onError={setError}/>;
  };
  const addVoice=()=>{
    const {id,skill,text,file}=newVoice, asset='assets/voices/'+id+'.ogg';
    if(!file||file.size>5*1024*1024||!id.match(/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/)||voices.some(v=>v.id===id)||assets[asset]){
      setError('请填写独立的语音 ID，并选择不超过 5 MiB 的 Ogg 文件。');return;
    }
    setDoc('voices.json',[...voices,{id,skill,text,asset}]);
    setFiles(prev=>({...prev,[asset]:file}));
    setNewVoice({id:'',skill:'death',text:'',file:null});
    setVoiceInputKey(k=>k+1);setError('');
  };
  const save=async()=>{
    if(!canSave)return;
    setBusy(true); setError('');
    try{
      const uploads:Record<string,string>={};
      for(const [path,f] of Object.entries(files)){
        uploads[path]=await new Promise<string>((resolve,reject)=>{
          const reader=new FileReader();
          reader.onload=()=>resolve(String(reader.result).split(',')[1]);
          reader.onerror=()=>reject(Error('无法读取 '+f.name));
          reader.readAsDataURL(f);
        });
      }
      const result=await api<PackageSaveResult>(sourceURL(props),'PUT',{revision:view.revision,digest:view.ref.checksum,reason,version,documents:changes,assets:uploads},props.csrf);
      props.onSaved(result.draft);
    }catch(e){
      setError((e as Error).message);
      if((e as {status?:number}).status===409){
        try{setLatest(await api<PackageEditorView>(sourceURL(props)))}catch{/* The unsaved form stays available if the source was removed. */}
      }
    }finally{setBusy(false)}
  };
  return <section ref={editorRef} data-workbench-dirty={editsPending?'true':undefined} tabIndex={-1} className="package-editor" aria-label="角色包编辑"><header><h3>{str(root.name)} · {manifest.kind==='skin'?'独立皮肤':'角色包'}</h3><button type="button" onClick={()=>leave(props.onClose)}>关闭编辑</button></header>
    <small>{manifest.packageId} · {manifest.version} · {view.ref.checksum.slice(0,12)}</small>
    {manifest.origin&&<p className="admin-muted">派生自 {manifest.origin.id} {manifest.origin.version} · {manifest.origin.checksum.slice(0,12)}</p>}
    {error&&<p role="alert" className="content-alert">{error}</p>}
    {latest&&<details open><summary>对照服务器草稿 #{latest.revision}</summary>
      <p>本地编辑基于 {manifest.version}，服务器当前使用 {latest.ref.version}。</p>
      {Object.keys(changes).map(path=><details key={path}><summary>{path}</summary>
        <div className="admin-content-columns"><div>当前输入<pre className="package-json">{JSON.stringify(docs[path],null,2)}</pre></div><div>服务器<pre className="package-json">{JSON.stringify(latest.source.documents[path]??null,null,2)}</pre></div></div>
      </details>)}
      {Object.keys(files).map(path=><p key={path}>{files[path].name} → {path} · 服务器 {(latest.source.assets[path]??'缺失').slice(0,12)}</p>)}
    </details>}
    {view.revision!==props.revision&&<p role="alert">其他修改已更新草稿。请保留自己的修改，重新打开编辑器对照。</p>}
    <fieldset disabled={busy}>
    <div className="package-fields"><label>名称<input value={str(root.name)} onChange={e=>setField(manifest.entry,'name',e.target.value)}/></label>
    {manifest.kind==='character'&&(['hp','maxHp'] as const).map((key,i)=><label key={key}>{['初始体力','体力上限'][i]}<input type="number" min={1} max={20} value={Number(root[key]??1)} onChange={e=>{
      const v=Number(e.target.value);
      setDoc(manifest.entry,{...root,[key]:v,...(key==='hp'&&'initialHp' in root?{initialHp:v}:{})});
    }}/></label>)}</div>
    {manifest.kind==='character'&&<>
      <h4>模式覆盖</h4><div className="package-fields"><label>模式<select value={mode} onChange={e=>setMode(e.target.value)}>{view.modes.map(m=><option key={m} value={m}>{modeName(m)}</option>)}</select></label>
      <label>启用状态<select value={modes[mode]===undefined?'inherit':profile.enabled?'enabled':'disabled'} onChange={e=>{
        const next={...modes};
        if(e.target.value==='inherit')delete next[mode];else next[mode]={...profile,enabled:e.target.value==='enabled'};
        setDoc('modes.json',next);
      }}><option value="inherit">沿用角色包</option><option value="enabled">启用</option><option value="disabled">停用</option></select></label>
      {['initialHp','maxHp'].map((field,i)=><label key={field}>{['初始体力','体力上限'][i]}<input type="number" min={1} max={20} disabled={profile.enabled===false} placeholder={String(root[i?'maxHp':'hp'])} value={typeof profile[field]==='number'?profile[field] as number:''} onChange={e=>{
        const next:Row={enabled:true,...profile}; if(e.target.value)next[field]=Number(e.target.value);else delete next[field]; setDoc('modes.json',{...modes,[mode]:next});
      }}/></label>)}</div>
      <small>当前模式 · {profile.enabled===false?'停用':String(profile.initialHp??root.hp)+' / '+String(profile.maxHp??root.maxHp)+' 体力'}</small>
      <details><summary>当前模式技能 · {overrides?'独立配置':'沿用包默认'}</summary>
        <label><input type="checkbox" checked={!!overrides} onChange={e=>{
          const next:Row={enabled:true,...profile};
          if(e.target.checked)next.skills=structuredClone(baseSkills);else delete next.skills;
          setInvalidRules(v=>Object.fromEntries(Object.entries(v).filter(([key])=>!key.startsWith(mode+'/'))));
          setDoc('modes.json',{...modes,[mode]:next});
        }}/>单独配置此模式</label>
        {overrides?.map((skill,i)=>editSkill(skill,mode,next=>setDoc('modes.json',{...modes,[mode]:{...profile,skills:overrides.map((s,j)=>i===j?next:s)}})))}
      </details>
      <h4>包默认技能</h4>{baseSkills.map(skill=>editSkill(skill,'base',next=>setDoc('skills/'+str(skill.id)+'.json',next)))}
      <details><summary>角色语音 · {voices.length}</summary>{voices.map((v,i)=><div key={str(v.id)} className="package-voice"><label>{str(v.id)} · {str(v.skill)}<input aria-label={'台词 '+str(v.id)} maxLength={500} value={str(v.text)} onChange={e=>setDoc('voices.json',voices.map((a,j)=>i===j?{...a,text:e.target.value}:a))}/></label>{editMedia(str(v.asset))}</div>)}
        <details><summary>添加语音</summary><div className="package-fields">
          <label>语音 ID<input maxLength={64} value={newVoice.id} onChange={e=>setNewVoice({...newVoice,id:e.target.value})}/></label>
          <label>触发技能<select value={newVoice.skill} onChange={e=>setNewVoice({...newVoice,skill:e.target.value})}><option value="death">阵亡</option>{baseSkills.map(s=><option key={str(s.id)} value={str(s.id)}>{str(s.name)}</option>)}</select></label>
          <label>新台词<input maxLength={500} value={newVoice.text} onChange={e=>setNewVoice({...newVoice,text:e.target.value})}/></label>
          <label>新录音<input key={voiceInputKey} type="file" accept=".ogg,audio/ogg" onChange={e=>setNewVoice({...newVoice,file:e.target.files?.[0]??null})}/></label>
          <button type="button" disabled={!newVoice.id||!newVoice.file} onClick={addVoice}>加入语音列表</button>
        </div></details>
      </details>
    </>}
    <details><summary>立绘、皮肤与特效素材</summary>
    {Object.entries(docs).filter(([key])=>key.startsWith('skins/')||key==='skin.json').map(([key,skin])=><p key={key}>{str(row(skin).name)} · {str(row(skin).id)}</p>)}
    {Object.entries(row(row(docs['presentation.json']).effects)).map(([key,effect])=><small key={key}>{key} · {str(row(effect).preset)}　</small>)}
    {Object.keys(assets).filter(k=>!voices.some(v=>v.asset===k)).map(editMedia)}</details>
    <div className="package-fields"><label>新包版本<input value={version} required onChange={e=>setVersion(e.target.value)}/></label><label>修改原因<input maxLength={500} value={reason} required onChange={e=>setReason(e.target.value)}/></label></div>
    <button className="admin-primary" type="button" disabled={!canSave} onClick={()=>void save()}>保存为新包版本</button>
    </fieldset></section>;
}

function MediaInput({path,url,file,onFile,onError}:{path:string;url:string;file?:File;onFile:(f:File)=>void;onError:(s:string)=>void}){
  const [preview,setPreview]=useState('');
  useEffect(()=>{
    if(!file){setPreview('');return}
    const u=URL.createObjectURL(file);setPreview(u);return()=>URL.revokeObjectURL(u);
  },[file]);
  const audio=path.endsWith('.ogg');
  return <div className="package-media">{audio?<audio preload="none" controls src={preview||url}/>:<img loading="lazy" src={preview||url} alt={path.split('/').pop()}/>}
    <label>{path}<input type="file" aria-label={'替换 '+path} accept={'.'+path.split('.').pop()} onChange={e=>{
      const f=e.target.files?.[0];if(!f)return;
      if(f.size>5*1024*1024){onError('单份素材上限为 5 MiB。');e.target.value='';return}
      onFile(f);
    }}/></label></div>;
}
