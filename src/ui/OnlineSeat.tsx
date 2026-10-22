import {useEffect,useRef,useState} from 'react';
import type {OnlineCharacter,OnlineSkill,RoomMember} from '../../contracts/room';
import type {SeatPos} from '../game/types';
import {JIANG_SKILLS,LANPING_SKILLS,WANGJW_SKILLS} from '../game/skills';
import {CARD_DEFS} from '../game/cards';
import {HealthRail} from './HealthRail';
import {CharacterSkillCard} from './CharacterSkillCard';
import {RoleBadge} from './RoleBadge';
import {onlineRole,onlineRoleName} from './onlineText';

function currentSkills(character:OnlineCharacter|undefined,member:RoomMember):OnlineSkill[]{
 const flags=member.skills?.flags??{},mission=member.skills?.mission;
 const skills=(character?.skills??[]).filter(s=>!s.derived&&!(s.id==='weian'&&flags.weianLost)&&!(s.id==='xigu'&&flags.xiguLost)&&!(s.id==='fenggong'&&flags.awakened)&&!(s.id==='guilu'&&mission==='fail')&&!(s.id==='chaocuo'&&mission&&mission!=='pending')).map(s=>s.id==='weian'&&flags.weianUp?{...s,name:'危安·二'}:s);
 const add=(id:string,fallback:OnlineSkill[])=>{const skill=character?.skills?.find(s=>s.id===id)??fallback.find(s=>s.id===id);if(skill&&!skills.some(s=>s.id===id))skills.push(skill);};
 if(flags.luanquan)add('luanquan',LANPING_SKILLS);
 if(mission==='success')add('kaige',WANGJW_SKILLS);
 if(flags.chongyan)add('chongyan',JIANG_SKILLS);
 if(flags.yuhuo)add('yuhuo',JIANG_SKILLS);
 return skills;
}
export function OnlineSeat({member:p,character:ch,pos,self,isTurn,targeted,targetable,onTarget,seconds,basic=false}:{
 member:RoomMember;character?:OnlineCharacter;pos:SeatPos;self:boolean;isTurn:boolean;targeted:boolean;targetable:boolean;onTarget:()=>void;seconds:(deadline:number)=>number;basic?:boolean;
}){
 const [open,setOpen]=useState(false),root=useRef<HTMLDivElement>(null);
 useEffect(()=>{if(!open)return;const outside=(e:PointerEvent)=>{if(!root.current?.contains(e.target as Node))setOpen(false);};const escape=(e:KeyboardEvent)=>{if(e.key==='Escape')setOpen(false);};window.addEventListener('pointerdown',outside);window.addEventListener('keydown',escape);return()=>{window.removeEventListener('pointerdown',outside);window.removeEventListener('keydown',escape);};},[open]);
 useEffect(()=>{if(targetable)setOpen(false);},[targetable]);
 const flags=p.skills?.flags??{},form=p.skills?.mission==='success'?ch?.forms?.success:p.skills?.mission==='fail'?ch?.forms?.fail:undefined;
 const name=flags.awakened?ch?.awakenedName||'江青':form?.name||ch?.name||p.charId,portrait=flags.awakened?ch?.awakenedPortrait||ch?.portrait:form?.portrait||ch?.portrait;
 const skills=basic?[]:currentSkills(ch,p),spent:Record<string,string>={};
 for(const [id,used] of Object.entries(p.skills?.used??{}))if(used)spent[id]='本回合已用';if(flags.huidiUsed)spent.huidi='本局已用';
 return <div className={`seat-slot slot-${pos}`} data-online-seat={p.seat} ref={root}>
  <button type="button" className={`seat online-seat ${isTurn?'is-turn':''} ${targeted?'is-target':''} ${targetable?'is-targetable':''} ${!p.alive?'is-dead':''}`} aria-label={targetable?`选择目标 ${p.nickname}`:`查看${name}的技能与装备`} aria-expanded={targetable?undefined:open} title={targetable?'选择为目标':'点击查看技能与装备'} onClick={()=>targetable?onTarget():setOpen(v=>!v)}>
   <span className="portrait"><img src={portrait} alt={name} style={{objectPosition:ch?.focus}} draggable={false}/></span><span className="seat-name">{name}</span><HealthRail hp={p.hp} maxHp={p.maxHp}/>{p.alive?<span className="hand-chip" aria-label={`手牌 ${p.handCount} 张`}><b>{p.handCount}</b></span>:<span className="seat-dead">阵亡</span>}
  </button>
  <span className="online-role-badge"><RoleBadge role={onlineRole(p.role)}/></span>
  <div className="online-player-label"><strong title={p.nickname}>{p.nickname}{self?'（你）':''}</strong><span>{onlineRoleName(p.role)} · {p.alive?'在场':'阵亡'}</span>{p.alive&&<div className="online-equip-list">{Object.values(p.equips??{}).map(c=><span key={c.id} title={CARD_DEFS[c.kind].text}>{CARD_DEFS[c.kind].name}{c.virtual?'·虚':''}</span>)}{!!p.skills?.jianCount&&<span>奸 {p.skills.jianCount}</span>}</div>}{!p.online&&p.alive&&<span>离线 · 等待 {seconds(p.reconnectUntil)} 秒</span>}</div>
  {open&&<CharacterSkillCard name={name} faction={ch?.faction} brief={ch?.brief} skills={skills} pos={pos} equips={p.alive?Object.values(p.equips??{}):[]} spent={spent} onDismiss={()=>setOpen(false)} status={<>{basic&&<p className="skill-card-brief">旧基础规则房间，人物技能未启用。</p>}{p.skills?.mission&&<p className="skill-card-brief">朝措：{p.skills.mission==='pending'?`连续达成 ${p.skills.hitStreak}/2`:p.skills.mission==='success'?'任务成功':'任务失败'}</p>}{flags.meng&&<p className="skill-card-brief">当前标记：盟</p>}{!!p.skills?.jianCount&&<p className="skill-card-brief">暗置的奸：{p.skills.jianCount} 张</p>}</>}/>}
 </div>;
}
