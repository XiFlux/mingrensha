import { SkinPicker } from '../packages/PackageManager';
import { packageCharacter, preferredSkin, portraitFor } from '../packages/catalog';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { UiIcon } from '../ui/UiIcon';
import { SkillVoiceButton } from '../ui/SkillVoiceButton';
import { WindowRain } from '../ui/WindowRain';
import { charOf, startingHealth } from '../game/characters';
import { TEAM_NAMES, teamAt } from '../game/modes';
import { skillsOf } from '../game/skills';
import { DecisionClock } from './DecisionClock';
import { memberStatus, tableMember, type Member } from './types';
import type { RoomView, RoomCommand } from '../../../contracts/room';
import { roomModes } from '../../net/roomLink';
type TeamMode='team4'|'landlord3';
type TeamRoom = {
  code:string; mode:TeamMode; host:number; you:number; capacity:number; members:Member[]; draft:RoomView['draft']; clock:RoomView['salonClock'];
};
type Command = (kind:RoomCommand['kind'],extra?:Partial<RoomCommand>)=>void;

export function TableShell({children,reduced,title,onBack,tools,className=''}:{children:ReactNode;reduced:boolean;title:string;onBack:()=>void;tools?:ReactNode;className?:string}){
  return <main className={'net-table '+className}>
    <div className="salon-board" aria-hidden="true"/><WindowRain scene="table" reduced={reduced}/>
    <div className="net-shade" aria-hidden="true"/>
    <header className="net-mast"><button className="net-icon" onClick={onBack} aria-label="返回" title="返回"><UiIcon name="back"/></button><h1>{title}</h1><div className="net-tools">{tools}</div></header>
    {children}
  </main>;
}
export function TableDialog({title,children,onClose}:{title:string;children:ReactNode;onClose:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const d=dialog.current;d?.showModal();return ()=>d?.close();},[]);
  return <dialog ref={dialog} className="net-dialog" aria-label={title} onCancel={e=>{e.preventDefault();onClose();}} onClick={e=>{if(e.target===dialog.current){const b=dialog.current.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)onClose();}}}>
    <header><h2>{title}</h2><button className="net-icon" aria-label="关闭" onClick={onClose}><UiIcon name="close" size={18}/></button></header>{children}
  </dialog>;
}
export function CardFan(){
  return <div className="net-fan" aria-hidden="true"><i/><i/><i/></div>;
}
const suit={alpha:'♠',beta:'♦',landlord:'♛',farmers:'♣'};
const face=['一','二','三','四'];
interface LobbyProps {room:TeamRoom;busy:boolean;connected:boolean;onInvite:()=>void;onMember:(id:number)=>void;command:Command}
export function WaitingTable({room,busy,connected,onInvite,onMember,command}:LobbyProps){
  const me=room.members.find(m=>m.id===room.you)!,host=room.host===room.you,full=room.members.length===room.capacity;
  const ready=room.members.filter(m=>m.ready&&m.connected).length;
  return <>
    <div className={'net-seats net-seats-'+room.capacity} aria-label="牌桌座位">{Array.from({length:room.capacity},(_,id)=>{
      const m=room.members.find(m=>m.id===id),team=teamAt(room.mode,id+1)!,pos=(id-room.you+room.capacity)%room.capacity;
      return <button key={id} className={'net-seat net-pos-'+pos+' side-'+team+(!m?' is-empty':'')+(id===room.you?' is-mine':'')+(m?.ready?' is-ready':'')}
        style={{'--seat-i':pos} as CSSProperties} aria-label={m?'查看'+m.name+'的座位':'邀请好友入座 · '+face[id]+'号位'} onClick={()=>m?onMember(id):onInvite()}>
        <span className="net-seat-card"><span className="net-corner">{face[id]}</span><span className="net-emblem" aria-hidden="true">{m?suit[team]:'+'}</span>
          <span className="net-seat-team">{TEAM_NAMES[team]}</span>{m?.ready&&<i className="net-ready-seal"><UiIcon name="check" size={13}/></i>}</span>
        <strong>{m?.name||'空席'}{m&&id===room.you&&<small>我</small>}</strong>
        {m&&<span className="net-seat-status">{m.id===room.host?'房主 · ':''}{memberStatus(m)}</span>}
      </button>;
    })}</div>
    <div className="net-centre"><span className="net-room-title">房间号</span><button className="net-code" onClick={onInvite} aria-label={'邀请好友 · 房间 '+room.code}>{room.code}</button>
      <div className="net-pips" aria-label={ready+' / '+room.capacity+' 席已准备'}>{Array.from({length:room.capacity},(_,i)=><i key={i} className={i<ready?'lit':''}/>)}</div></div>
    <footer className="net-lobby-actions">
      {host&&!full&&<button className="net-link" disabled={busy||!connected} onClick={()=>command('bots')}><UiIcon name="people" size={17}/>电脑补位</button>}
      {host&&room.members.some(m=>m.bot)&&<button className="net-link" disabled={busy||!connected} onClick={()=>command('removeBot')}>移除末位电脑</button>}
      <button className={me.ready?'net-secondary':'net-primary'} disabled={busy||!connected} onClick={()=>command('ready')}>{me.ready?'取消准备':'准备'}</button>
    </footer>
  </>;
}
export function MemberDetail({member,room,onClose}:{member:Member;room:TeamRoom;onClose:()=>void}){
  const team=teamAt(room.mode,member.id+1)!;
  return <TableDialog title={member.name} onClose={onClose}><p className="net-modal-info">{[face[member.id]+'号位',TEAM_NAMES[team],member.id===room.host?'房主':'',memberStatus(member)].filter(Boolean).join(' · ')}</p>
    {member.charId?<><h3>{charOf(member.charId).name}</h3><SkillList id={member.charId}/></>:<p className="net-muted">尚未选将</p>}</TableDialog>;
}
function SkillList({id}:{id:string}){
  return <div className="net-skill-list">{skillsOf(id).map(s=><div key={s.id}><b>{s.name}</b><SkillVoiceButton characterId={id} skill={s.id}/><p>{s.text}</p></div>)}</div>;
}
export function DraftTable({room,busy,connected,pick,setPick,confirm,deadline}:{room:TeamRoom;busy:boolean;connected:boolean;pick:string|null;setPick:(v:string)=>void;confirm:(skinId?:string)=>void;deadline:number}){
  const [skins,setSkins]=useState<Record<string,string>>({});
  const d=room.draft!,mine=d.seat===room.you,c=pick&&d.candidates?.includes(pick)?charOf(pick):null;
  const character=c&&packageCharacter(c.id);
  const skinId=character?(skins[character.id]??preferredSkin(character)):undefined;
  return <section className={'net-draft'+(mine?'':' is-waiting')}>
    <header><span className="net-overline">{TEAM_NAMES[teamAt(room.mode,room.you+1)!]} · {face[room.you]}号位</span><h2>{mine?'选择名人':(room.members.find(m=>m.id===d.seat)?.name??'同桌')+' 正在选将'}</h2>{room.clock&&<DecisionClock clock={room.clock} deadline={deadline} placement="sheet"/>}</header>
    {mine?<><div className="net-candidates" aria-label="候选名人">{d.candidates?.map((id,i)=>{const ch=charOf(id),hp=startingHealth(id,room.mode==='landlord3'&&room.you===0),data=packageCharacter(id),skin=data?.skins?.find(s=>s.id===(skins[id]??preferredSkin(data!))),p=data?portraitFor(data,"default",skin):ch;return <button key={id} style={{'--seat-i':i} as CSSProperties} aria-label={'选择'+ch.name} aria-pressed={pick===id} onClick={()=>setPick(id)}>
      <img src={p.portrait} alt="" style={p.frameStyle}/><strong>{ch.name}</strong><small>{hp.hp}/{hp.maxHp}</small></button>;})}</div>
      <div className="net-draft-foot">{c&&<details key={c.id} className="net-draft-skills"><summary>{skillsOf(c.id).map(s=>s.name).join(' · ')||'角色技能'} <UiIcon name="info" size={15}/></summary><SkillList id={c.id}/></details>}
      {character&&<SkinPicker id={character.id} value={skinId} disabled={busy||!connected} onChange={v=>setSkins(old=>({...old,[character.id]:v}))}/>}
      <button className="net-primary" disabled={!c||busy||!connected} onClick={()=>confirm(skinId)}>确认选将</button></div></>:
      <div className="net-picked">{room.members.map(m=><div key={m.id}>{m.charId?<img src={charOf(m.charId).portrait} alt={charOf(m.charId).name} style={charOf(m.charId).frameStyle}/>:<i/>}<strong>{m.name}</strong></div>)}</div>}
  </section>;
}
export function TeamPreparation({view,mode,reduced,connected,busy,command,invite,onBack,deadline}:{
  view:RoomView;mode:TeamMode;reduced:boolean;connected:boolean;busy:boolean;command:Command;invite:()=>void;onBack:()=>void;deadline:number;
}) {
  const [pick,setPick]=useState<string|null>(null),[detail,setDetail]=useState<number|null>(null);
  const [leaving,setLeaving]=useState(false);
  const room:TeamRoom={code:view.code, mode, host:view.host, you:view.self, capacity:view.capacity??(mode==='team4'?4:3),
    members:view.members.map(tableMember), draft:view.draft, clock:view.salonClock};
  const member=room.members.find(m=>m.id===detail);
  const tools=<><span className={'net-connection'+(connected?' live':'')} role="status">{connected?room.members.length+' / '+room.capacity+' 席':'正在重连'}</span>
    <button className="net-icon" title="邀请好友" aria-label="复制邀请链接" onClick={invite}><UiIcon name="invite"/></button>
    <button className="net-link" onClick={()=>setLeaving(true)}>离开房间</button></>;
  return <TableShell title={roomModes[mode]} onBack={onBack} tools={tools} reduced={reduced} className="has-seats">
    {room.draft?<DraftTable room={room} busy={busy} connected={connected} pick={pick} setPick={setPick}
      confirm={skinId=>{if(pick)command('choose',{charId:pick,skinId});}} deadline={deadline}/>:
      <WaitingTable room={room} busy={busy} connected={connected} onInvite={invite} onMember={setDetail} command={command}/>}
    {member&&!room.draft&&<MemberDetail member={member} room={room} onClose={()=>setDetail(null)}/>}
    {leaving&&<TableDialog title="离开房间" onClose={()=>setLeaving(false)}><p>{room.draft?'离开后，同桌将返回等候入席。':'确认离开这桌？'}</p>
      <div className="net-dialog-actions"><button className="net-secondary" onClick={()=>setLeaving(false)}>取消</button>
      <button className="net-primary" disabled={busy||!connected} onClick={()=>{setLeaving(false);command('leave');}}>确认离开</button></div></TableDialog>}
  </TableShell>;
}
