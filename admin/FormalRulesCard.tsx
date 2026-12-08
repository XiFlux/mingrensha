import { useState, type FormEvent } from 'react';
import type { Session } from '../contracts/account';
import type { CatalogDraft, SkillDefinition } from '../contracts/content';
import type { FormalBaseRules, FormalCard, FormalEffect } from '../contracts/formalRules';
import { PrintedCard } from '../src/salon/ui/PrintedCard';
import standard from '../content/base/standard.json';
import '../src/salon/styles/card.css';
import { api } from './api';
import { canLeaveEditor } from './leaveEditor';
import { skillCardReferences } from './skillCardReferences';
import { mediaURL, SaveFields, useDraftRevision, type SaveFormal } from './FormalRuleSave';

const labels:Record<string,string> = {
  attack:'攻击', dodge:'闪避', heal:'回复体力', drink:'饮酒', draw:'摸牌', duel:'决斗',
  assassination:'暗杀', areaResponse:'群体响应', counter:'无懈响应',discardTarget:'弃置目标牌',steal:'获得目标牌',equip:'装备',
};
const slots:Record<string,string> = {weapon:'武器',armor:'防具',minus:'−1 座驾',plus:'+1 座驾'};
const fixedEffects = new Set(['assassination', 'dodge', 'counter']);
type SkillProgram = {capabilities?:string[]};

export function FormalCardEditor({ id, rules, draft, mode, session, save, reload, copying, setCopying }:{
  id:string;rules:FormalBaseRules;draft:CatalogDraft;mode:string;session:Session;save:SaveFormal;reload:(d:CatalogDraft)=>void;
  copying:boolean;setCopying:(value:boolean)=>void;
}) {
  const [card,setCard] = useState<FormalCard>(()=>{
    const base=structuredClone(rules.cards[id]);
    return copying?{...base,name:base.name+'副本'}:base;
  });
  const [newID,setNewID]=useState('');
  const isCustom = !Object.prototype.hasOwnProperty.call(standard.cards,id);
  const canCopy = (id==='wuzhong' || isCustom) && rules.effects[id].use==='draw' && rules.cards[id].type==='锦囊牌';
  const [effect,setEffect] = useState<FormalEffect>(()=>structuredClone(rules.effects[id]));
  const state = useDraftRevision(draft.revision);
  const [reason,setReason] = useState(''), [busy,setBusy] = useState(false);
  const change = (v:Partial<FormalCard>)=>setCard(c=>({...c,...v}));
  const art = card.artwork ?? {path:''};
  const guide = card.rules ?? {timing:'',target:'',effect:''};
  const previewPath = mediaURL(art.path);
  const edited:FormalCard = {...card,kind:copying?newID:id,needsTarget:Boolean(effect.needsTarget)};
  if (effect.use==='equip') {
    edited.equip={slot:effect.slot!,...(effect.slot==='weapon'?{range:effect.range??1}:{})};
    edited.type='装备牌';
  } else {
    delete edited.equip;
    if (edited.type==='装备牌') edited.type='锦囊牌';
  }
  if (!edited.artwork?.path) delete edited.artwork;
  const preview:FormalCard = {...edited,artwork:previewPath?{...art,path:previewPath}:undefined};
  const templates = Object.values(standard.effects) as FormalEffect[];
  const uses = [...new Set(templates.map(e=>e.use))];
  const builtinUse = (standard.effects as Record<string, FormalEffect>)[id]?.use;
  const fixedEffect = builtinUse !== undefined && fixedEffects.has(builtinUse);
  const related = (draft.document.salonCharacters ?? []).flatMap(c=>{
    const descriptions = new Set<string>();
    const scopes = [['通用',c.skills], ...Object.entries(c.modeProfiles??{})
      .filter(([key, profile])=>key.endsWith('.'+mode) && profile?.skills)
      .map(([key, profile])=>[key,profile!.skills!])] as [string,SkillDefinition[]][];
    for(const [scope, skills] of scopes) for(const sk of skills){
      const label=skillCardReferences((sk as SkillDefinition & {program?:unknown}).program).get(id);
      if(label)descriptions.add(`${c.name} · ${sk.name}（${label} · ${scope}）`);
    }
    return [...descriptions];
  });
  const hostSkills = (draft.document.salonCharacters??[]).flatMap(c=>c.skills.flatMap(sk=>{
    const caps=(sk as SkillDefinition & {program?:SkillProgram}).program?.capabilities;
    return caps?.length?[`${c.name} · ${sk.name}（${caps.join('、')}）`]:[];
  }));
  const upload = async (file:File) => {
    setBusy(true); state.setError('');
    try {
      const data = new FormData();data.append('file',file);
      const {path} = await api<{path:string}>('/admin/assets','POST',data,session.csrfToken);
      setCard(c=>({...c, artwork:{...c.artwork,path}}));
    } catch(e) { state.setError((e as Error).message); } finally { setBusy(false); }
  };
  const submit = async (event:FormEvent) => {
    event.preventDefault(); setBusy(true); state.setError('');
    try {
      await save('cards',edited.kind,{card:edited,effect,...(copying?{copyFrom:id}:{})},state.revision,reason);
    } catch(e) {await state.fail(e);} finally {setBusy(false);}
  };
  const dirty = copying || !!reason || JSON.stringify(card)!==JSON.stringify(rules.cards[id]) || JSON.stringify(effect)!==JSON.stringify(rules.effects[id]);
  return <form onSubmit={submit} className="formal-card-form" data-workbench-dirty={dirty?'true':undefined}>
    <div className="formal-card-top"><div className="formal-face"><PrintedCard def={preview} rank="A" symbol="♠" red={false} label={card.name+'牌面预览'}/></div>
    <div><small>{edited.type} · {id}</small><h3>{card.name}</h3>
      <label>牌名<input value={card.name} required maxLength={40} onChange={e=>change({name:e.target.value})}/></label>
      <label>牌面说明<textarea value={card.text} onChange={e=>change({text:e.target.value})}/></label></div></div>
    {copying ? <fieldset><legend>复制为新牌</legend>
      <label>新牌标识<input autoFocus value={newID} required pattern="[a-z][a-z0-9_]{0,63}" maxLength={64} placeholder="例如 shanghaixunbao" onChange={e=>setNewID(e.target.value)}/></label>
      <button type="button" onClick={()=>setCopying(false)}>取消复制</button></fieldset>
      : canCopy ? <button type="button" onClick={()=>{if(canLeaveEditor())setCopying(true)}}>从此牌复制为新牌</button>
      : <p className="admin-muted">新牌目前支持摸牌锦囊模板，可从【无中生有】复制。</p>}
    <fieldset><legend>结算</legend><div className="formal-grid">
      <label>效果<select value={effect.use} disabled={copying || (isCustom && rules.effects[id].use==='draw') || fixedEffect} onChange={e=>setEffect(structuredClone(templates.find(x=>x.use===e.target.value)!))}>
        {uses.filter(use=>use===effect.use||!fixedEffects.has(use)).map(use=><option key={use} value={use}>{labels[use]??use}</option>)}
      </select></label>
      {effect.amount!==undefined && <label>数量<input type="number" min={1} max={32} required value={effect.amount} onChange={e=>setEffect({...effect,amount:Number(e.target.value)})}/></label>}
      {effect.use==='areaResponse' && <label>响应牌<select value={effect.response} onChange={e=>setEffect({...effect,response:e.target.value})}>
        {Object.entries(rules.cards).map(([key,x])=><option key={key} value={key}>{x.name}</option>)}</select></label>}
      {effect.use==='equip' && <label>槽位<select value={effect.slot} onChange={e=>setEffect({...effect,slot:e.target.value,range:e.target.value==='weapon'?effect.range??1:undefined})}>
        {Object.entries(slots).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>}
      {effect.slot==='weapon' && <label>射程<input type="number" min={1} max={32} required value={effect.range??1} onChange={e=>setEffect({...effect,range:Number(e.target.value)})}/></label>}
    </div>
    {JSON.stringify(effect)!==JSON.stringify(rules.effects[id]) && <p className="admin-muted">结算已修改，请核对下方图鉴说明。</p>}
    {(['timing','target','effect'] as const).map((key,i)=><label key={key}>{['使用时机','目标说明','效果说明'][i]}
      <input value={guide[key]} onChange={e=>change({rules:{...guide,[key]:e.target.value}})}/></label>)}
    </fieldset>
    <details><summary>牌面与读音</summary>
      <label>插画路径<input value={art.path} onChange={e=>change({artwork:{...art,path:e.target.value}})}/></label>
      <label>上传牌面<input type="file" accept="image/png,image/jpeg" disabled={busy} onChange={e=>{const file=e.target.files?.[0];if(file)void upload(file)}}/></label>
      <div className="formal-grid"><label>缩放<input type="number" min={0.1} max={10} step={0.01} value={art.zoom??1} onChange={e=>change({artwork:{...art,zoom:Number(e.target.value)}})}/></label>
      <label>焦点<input value={art.focus??'50% 50%'} onChange={e=>change({artwork:{...art,focus:e.target.value}})}/></label></div>
      <label>桌面场景图<input value={art.scene??''} onChange={e=>change({artwork:{...art,scene:e.target.value||undefined}})}/></label>
      {(['male','female'] as const).map((voice,i)=>{
        const path=card.voices?.[voice]??'', url=mediaURL(path);
        return <div key={voice}><label>{i?'女声':'男声'}<input list={'card-voice-'+voice} value={path} placeholder="assets/audio/…" onChange={e=>change({voices:{...card.voices,[voice]:e.target.value||undefined}})}/></label>
        <datalist id={'card-voice-'+voice}>{Object.values(rules.cards).filter(c=>c.voices?.[voice]).map(c=><option key={c.kind} value={c.voices?.[voice]}>{c.name}</option>)}</datalist>
        {url && <audio controls preload="none" src={url} aria-label={'试听'+(i?'女声':'男声')}/>}</div>;
      })}
    </details>
    <details><summary>角色技能引用 · {related.length}</summary>{related.length?<ul>{related.map(v=><li key={v}>{v}</li>)}</ul>:<p>未发现直接声明引用。</p>}
      {hostSkills.length>0 && <details><summary>宿主能力 · 可在试打中验证</summary><ul>{hostSkills.map(x=><li key={x}>{x}</li>)}</ul></details>}
    </details>
    <SaveFields busy={busy} state={state} local={{card,effect}} stored={d=>({card:d.document.baseRules?.cards[id],effect:d.document.baseRules?.effects[id]})} reload={reload} reason={reason} onReason={setReason}/>
  </form>;
}
