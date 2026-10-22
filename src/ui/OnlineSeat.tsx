import {useEffect,useRef,useState} from 'react';
import type {OnlineCharacter,OnlineSkill,RoomMember} from '../../contracts/room';
import type {SeatPos} from '../game/types';
import {JIANG_SKILLS,LANPING_SKILLS,WANGJW_SKILLS} from '../game/skills';
import {SEAT_LABEL} from '../game/characters';
import type {CardAppearance} from './CardFace';
import {HealthRail} from './HealthRail';
import {CharacterSkillCard} from './CharacterSkillCard';
import {RoleBadge} from './RoleBadge';
import {onlineRole,onlineRoleName} from './onlineText';
import {SeatEquipment,SeatFrame,SeatIndicators} from './SeatChrome';

function currentSkills(character:OnlineCharacter|undefined,member:RoomMember):OnlineSkill[]{
 if(member.activeSkills!==undefined)return member.activeSkills;
 const flags=member.skills?.flags??{},mission=member.skills?.mission;
 const skills=(character?.skills??[]).filter(s=>!s.derived&&!(s.id==='weian'&&flags.weianLost)&&!(s.id==='xigu'&&flags.xiguLost)&&!(s.id==='fenggong'&&flags.awakened)&&!(s.id==='guilu'&&mission==='fail')&&!(s.id==='chaocuo'&&mission&&mission!=='pending')).map(s=>s.id==='weian'&&flags.weianUp?{...s,name:'危安·二'}:s);
 const add=(id:string,fallback:OnlineSkill[])=>{const skill=character?.skills?.find(s=>s.id===id)??fallback.find(s=>s.id===id);if(skill&&!skills.some(s=>s.id===id))skills.push(skill);};
 if(flags.luanquan)add('luanquan',LANPING_SKILLS);
 if(mission==='success')add('kaige',WANGJW_SKILLS);
 if(flags.chongyan)add('chongyan',JIANG_SKILLS);
 if(flags.yuhuo)add('yuhuo',JIANG_SKILLS);
 return skills;
}
export function OnlineSeat({member:p,character:ch,pos,self,isTurn,phaseText,targeted,targetable,onTarget,seconds,basic=false,appearances}:{
 member:RoomMember;character?:OnlineCharacter;pos:SeatPos;self:boolean;isTurn:boolean;phaseText?:string|null;targeted:boolean;targetable:boolean;onTarget:()=>void;seconds:(deadline:number)=>number;basic?:boolean;appearances?:Record<string,CardAppearance>;
}){
 const [open,setOpen]=useState(false),root=useRef<HTMLDivElement>(null);
 useEffect(()=>{if(!open)return;const outside=(e:PointerEvent)=>{if(!root.current?.contains(e.target as Node))setOpen(false);};const escape=(e:KeyboardEvent)=>{if(e.key==='Escape')setOpen(false);};window.addEventListener('pointerdown',outside);window.addEventListener('keydown',escape);return()=>{window.removeEventListener('pointerdown',outside);window.removeEventListener('keydown',escape);};},[open]);
 useEffect(()=>{if(targetable)setOpen(false);},[targetable]);
 const flags=p.skills?.flags??{},form=p.skills?.mission==='success'?ch?.forms?.success:p.skills?.mission==='fail'?ch?.forms?.fail:undefined;
 const name=p.currentForm?.name??(flags.awakened?ch?.awakenedName||ch?.name||p.charId:form?.name||ch?.name||p.charId),portrait=p.currentForm?.portrait??(flags.awakened?ch?.awakenedPortrait||ch?.portrait:form?.portrait||ch?.portrait);
 const skills=basic?[]:currentSkills(ch,p),spent:Record<string,string>={};
 for(const skill of skills){const key=(skill.implementation?.handler??`builtin/${skill.id}@1`).replace(/^builtin\//,'').replace(/@1$/,'');if(p.skills?.used?.[key])spent[skill.id]='本回合已用';if(key==='huidi'&&flags.huidiUsed)spent[skill.id]='本局已用';}
 return <div className={`seat-slot slot-${pos}`} data-online-seat={p.seat} ref={root}>
  <div className={`seat online-seat seat-pos-${pos} ${self?'seat-big':''} ${isTurn?'is-turn':''} ${targeted?'is-targeted':''} ${targetable?'is-targetable':''} ${!p.alive?'is-dead':''} ${phaseText==='濒死'?'is-dying':''}`}>
   <SeatFrame name={name} number={SEAT_LABEL[p.seat]} portrait={<span className="portrait"><img src={portrait} alt={`${name}立绘`} style={{objectPosition:ch?.focus}} draggable={false}/></span>}>
    {p.alive&&(flags.meng||!!p.skills.jianCount)&&<div className="seat-marks">{flags.meng&&<span className="mark-meng-icon" title="盟"><img src="assets/ui/mark-meng.png" alt="盟" draggable={false}/><b>盟</b></span>}{!!p.skills.jianCount&&<span className="mark-jian" title={`奸：${p.skills.jianCount} 张`}><i aria-hidden/><b>奸</b><em>{p.skills.jianCount}</em></span>}</div>}
    {!p.alive&&<span className="seat-dead">阵亡</span>}
    <SeatEquipment equips={p.equips??{}} alive={p.alive} appearances={appearances}/>
   </SeatFrame>
   {p.alive&&<span className="hand-chip" title={`手牌 ${p.handCount} 张`} aria-label={`手牌 ${p.handCount} 张`}><b>{p.handCount}</b></span>}
   <div className={`seat-side ${self&&skills.length?'has-skills':''}`}><HealthRail hp={p.hp} maxHp={p.maxHp}/>{self&&p.alive&&!!skills.length&&<span className="seat-skills" aria-label="当前技能">{skills.map(s=><span key={s.id} className={`seat-skill ${s.derived?'derived':''} ${spent[s.id]?'spent':''}`} title={`${s.name} · ${s.tag}\n${s.text}`}>{s.name}</span>)}</span>}</div>
   {targetable?<button className="seat-target" type="button" aria-label={`选择目标 ${p.nickname}`} aria-pressed={targeted} onClick={onTarget}/>:<button className="seat-info-btn" type="button" aria-label={`查看${name}的技能与装备`} title="点击查看技能与装备" aria-expanded={open} onClick={()=>setOpen(v=>!v)}/>}
   <span className="online-role-badge"><RoleBadge role={onlineRole(p.role)}/></span>
   <SeatIndicators phase={phaseText} targeted={targeted}/>
  </div>
  <div className="online-player-label"><strong title={p.nickname}>{p.nickname}{self?'（你）':''}</strong><span>{onlineRoleName(p.role)} · {p.alive?'在场':'阵亡'}</span>{!p.online&&p.alive&&<span>离线 · 等待 {seconds(p.reconnectUntil)} 秒</span>}</div>
  {open&&<CharacterSkillCard name={name} faction={ch?.faction} brief={ch?.brief} skills={skills} pos={pos} equips={p.alive?Object.values(p.equips??{}):[]} spent={spent} onDismiss={()=>setOpen(false)} status={<>{basic&&<p className="skill-card-brief">旧基础规则房间，人物技能未启用。</p>}{p.skills?.mission&&<p className="skill-card-brief">朝措：{p.skills.mission==='pending'?`连续达成 ${p.skills.hitStreak}/2`:p.skills.mission==='success'?'任务成功':'任务失败'}</p>}{flags.meng&&<p className="skill-card-brief">当前标记：盟</p>}{!!p.skills?.jianCount&&<p className="skill-card-brief">暗置的奸：{p.skills.jianCount} 张</p>}</>}/>}
 </div>;
}
