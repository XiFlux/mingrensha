import { SkinPicker } from '../salon/packages/PackageManager';
import { packageCharacter, preferredSkin, portraitFor } from '../salon/packages/catalog';
import { SkillVoiceButton } from '../salon/ui/SkillVoiceButton';
import { recordingFor } from '../salon/audio/skillLines';

import type { RoomCommand, RoomView } from '../../contracts/room';
import {onlineRoleName} from './onlineText';
const GOALS:Record<string,string>={commander:'与参谋一同消灭叛徒和特务。',staff:'保护司令，协助消灭叛徒和特务。',agent:'先消灭其他人，最后单独击败司令。',rebel:'击败司令，叛徒阵营获胜。'};
type Props={view:RoomView;connected:boolean;busy:boolean;seconds:(deadline:number)=>number;
  onCommand:(kind:RoomCommand['kind'],extra?:Partial<RoomCommand>)=>void;onInvite:()=>void};

function Heading({view,busy,onCommand,onInvite}:Props){
 return <div className="online-room-heading"><h1>房间 {view.code}</h1><button className="btn btn-secondary" onClick={onInvite}>复制邀请链接</button><button className="btn btn-ghost" disabled={busy} onClick={()=>onCommand('leave')}>离开房间</button></div>;
}
function Steps({choosing=false}:{choosing?:boolean}){
 return <ol className="online-steps" aria-label="准备流程"><li className={!choosing?'current':''}>一 · 入席并准备</li><li className={choosing?'current':''}>二 · 分配身份与选角</li><li>三 · 全员确认后开局</li></ol>;
}
function Seats({view,seconds,choosing=false}:{view:RoomView;seconds:Props['seconds'];choosing?:boolean}){
 return <div className={`online-lobby-seats${choosing?' selection-roster':''}`}>{Array.from({length:5},(_,i)=>{
   const p=view.members.find(m=>m.seat===i),ch=choosing?view.characters.find(c=>c.id===p?.charId):undefined;
   const def=ch&&view.salonCharacters&&packageCharacter(ch.id),face=def?portraitFor(def):ch;
   return <article key={i} className={`online-lobby-seat${i===view.self?' is-self':''}`}>
    {face?<img src={face.portrait} alt={face.name} style={{objectPosition:face.focus}}/>:<div className="online-seat-placeholder" aria-hidden><span>{!p?'虚席':choosing?'待选':p.ready?'已备':'入席'}</span></div>}
    {p?<><h2>{p.nickname}{i===view.self?' · 你':''}</h2><p>{i===view.host?'房主 · ':''}UID {p.uid}</p>
      {choosing&&<><p className="online-identity">{p.role?onlineRoleName(p.role):'身份隐藏'}</p><strong>{ch?.name??'等待选角'}</strong></>}
      <p className={p.ready?'online-is-ready':''}>{!p.online?`等待重连 ${seconds(p.reconnectUntil)}秒`:choosing?(p.confirmed?'已确认角色':'选择角色中'):(p.ready?'已准备':'未准备')}</p></>:<><h2>虚席以待</h2><p>等待玩家入座</p></>}
   </article>;
 })}</div>;
}

/** Waiting contains readiness only; no identity or character controls exist here. */
export function OnlineLobby(props:Props){
 const {view,connected,busy,seconds,onCommand}=props,me=view.members.find(p=>p.seat===view.self);
 return <section className="online-lobby"><Heading {...props}/><Steps/>
  <p>已入席 {view.members.length} / 5。请先准备，五名玩家在线且全部准备后进入身份分配与选角。</p>
  <p className="online-rules">断线座位保留60秒；等待阶段无需选择角色。</p>
  <Seats view={view} seconds={seconds}/>
  <div className="online-lobby-controls"><button className="btn btn-primary" disabled={!connected||busy} onClick={()=>onCommand('ready')}>{me?.ready?'取消准备':'准备'}</button><span>{view.members.filter(p=>p.ready).length} / 5 已准备</span></div>
  <p className="online-rules">{view.engine!=='identity5-basic-v1'?'人物技能规则 · 锦囊与装备已开放':'基础规则 · 无人物技能 / 装备'} · 响应20秒 · 回合90秒</p>
 </section>;
}

/** A separate stage starts only after the server accepts readiness from all five. */
export function OnlineCharacterSelection(props:Props){
 const {view,connected,busy,seconds,onCommand}=props,me=view.members.find(p=>p.seat===view.self);
 const character=view.characters.find(ch=>ch.id===me?.charId);
 const voiced=view.engine==='salon-v4' ? character?.skills?.filter(skill=>recordingFor(character.id,skill.id)) : undefined;
 return <section className="online-lobby online-selection"><Heading {...props}/><Steps choosing/>
  <h2 className="online-selection-title">身份已定 · 选择名人</h2><p>选择一位名人并确认，五人在线且全部确认角色后自动进入游戏。</p>
  {me?.role&&<section className="online-my-identity" aria-label="我的身份"><span>你的身份</span><strong>{onlineRoleName(me.role)}</strong><p>{GOALS[me.role]}</p><small>{me.role==='commander'?'司令身份公开；体力与上限各加一。':'只有你能看到自己的身份；司令公开，其余玩家身份隐藏。'}</small></section>}
  <Seats view={view} seconds={seconds} choosing/>
  <section className="online-character-pool" aria-label="选择角色"><h2>名人请柬</h2><div className="online-character-grid">{view.characters.map(ch=>{
    const taken=view.members.find(p=>p.seat!==view.self&&p.charId===ch.id),selected=me?.charId===ch.id;
    const profile=view.salonCharacters && packageCharacter(ch.id);
    const skin=profile && (selected || taken?undefined:profile.skins?.find(s=>s.id===preferredSkin(profile)));
    const face=profile?portraitFor(profile,'default',skin||undefined):ch;
    return <button key={ch.id} type="button" className={`online-character-option${selected?' selected':''}`} aria-label={`选择角色 ${ch.name}`} aria-pressed={selected} disabled={!connected||busy||!!taken} onClick={()=>{const c=packageCharacter(ch.id);onCommand('choose',{charId:ch.id,...(view.salonCharacters&&c?{skinId:preferredSkin(c)}:{})});}}>
      <img src={face.portrait} alt="" style={{objectPosition:face.focus}} draggable={false}/><strong>{ch.name}</strong><small>{view.engine!=='identity5-basic-v1'?(ch.skills?.filter(s=>!s.derived).map(s=>s.name).join(' · ')||'无已定义技能'):'基础规则'}</small><small>{taken?'已被选择':selected?'当前选择':`体力 ${ch.hp} / ${ch.maxHp}`}</small>
    </button>;
  })}</div></section>
  <div className="online-selection-footer">
    {view.salonCharacters&&character&&<SkinPicker id={character.id} value={me?.skinId} disabled={busy||!connected||me?.confirmed} onChange={skinId=>onCommand('skin',{skinId})}/>}
    {voiced && voiced.length>0 && <div className="draft-voice-list" aria-label="角色台词">{voiced.map(skill=><span key={skill.id}>{skill.name}<SkillVoiceButton characterId={character!.id} skill={skill.id}/></span>)}</div>}
    <p>{me?.charId?`已选 · ${character?.name}`:'请先选择一位名人'}<small>{view.engine!=='identity5-basic-v1'?'技能、锦囊与装备已启用':'此旧房间继续使用基础规则'}</small></p><button className="btn btn-primary" disabled={!connected||busy||!me?.charId||me.confirmed} onClick={()=>onCommand('confirm')}>{me?.confirmed?'已确认，等待同桌':'确认选角'}</button><span>{view.members.filter(p=>p.confirmed).length} / 5 已确认</span></div>
  <p className="online-rules">断线60秒内可恢复选角。选角阶段有人离开或重连超时，将退回等待室重新准备。</p>
 </section>;
}
