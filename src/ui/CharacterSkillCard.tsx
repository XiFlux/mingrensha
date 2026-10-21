import type {ReactNode} from 'react';
import type {Card} from '../game/types';
import type {SkillDef} from '../game/skills';
import {CARD_DEFS} from '../game/cards';

/** Shared with local and online seats so character inspection keeps the same appearance. */
export function CharacterSkillCard({name,faction,brief,skills,pos,equips,spent={},status,onDismiss}:{
 name:string;faction?:string;brief?:string;skills:SkillDef[];pos:string;equips:Card[];spent?:Record<string,string>;status?:ReactNode;onDismiss?:()=>void;
}){
 return <div className={`skill-card skill-card-${pos}`} role="dialog" aria-label={`${name}的技能`}>
  <header><strong>{name}</strong>{faction&&<span className="skill-card-faction">{faction}</span>}{onDismiss&&<button className="skill-card-close" aria-label="关闭角色技能" onClick={onDismiss}>×</button>}</header>
  {brief&&<p className="skill-card-brief">{brief}</p>}
  {skills.length?<ul>{skills.map(s=><li key={s.id} className={s.derived?'derived':''}><div className="skill-card-name"><b>{s.name}</b><em>{s.tag}</em>{spent[s.id]&&<em className="spent">{spent[s.id]}</em>}</div><p>{s.text}</p></li>)}</ul>:<p className="skill-card-empty">暂无技能（白板角色）</p>}
  {status}
  {equips.length>0&&<><h4 className="skill-card-sub">装备</h4><ul>{equips.map(c=><li key={c.id}><div className="skill-card-name"><b>{CARD_DEFS[c.kind].name}</b></div><p>{CARD_DEFS[c.kind].text}</p></li>)}</ul></>}
 </div>;
}
