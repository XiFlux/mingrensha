import type {ReactNode} from 'react';
import type {Card, Equips} from '../game/types';
import {CARD_DEFS} from '../game/cards';
import type {CardAppearance} from './CardFace';

/** Shared presentation only: callers retain their own local or server state. */
export function SeatFrame({portrait,name,number,children}:{portrait:ReactNode;name:string;number?:string;children?:ReactNode}){
 return <div className="seat-frame">{portrait}<span className="deco-corner tl"/><span className="deco-corner tr"/>{number&&<span className="seat-no">{number}</span>}{children}<span className="seat-name">{name}</span></div>;
}

/** Same two-by-two equipment slots in both modes; absent slots remain empty. */
export function SeatEquipment({equips,alive,appearances}:{equips:Partial<Equips>;alive:boolean;appearances?:Record<string,CardAppearance>}){
 if(!alive||!Object.values(equips).some(Boolean))return null;
 const cell=(slot:keyof Equips)=>{
  const card=equips[slot] as Card|undefined;
  if(!card)return <span key={slot} className={`eq-cell eq-${slot} eq-empty`} aria-hidden/>;
  const def=CARD_DEFS[card.kind],name=appearances?.[card.kind]?.name??def.name;
  return <span key={slot} className={`eq-cell eq-${slot}`} title={`${name}：${def.text}${card.virtual?'（虚拟装备）':''}`} aria-label={name}>{slot==='plus'?'+1':slot==='minus'?'−1':name.slice(0,3)}</span>;
 };
 return <div className="equip-grid" aria-label="装备">{(equips.weapon||equips.armor)&&[cell('weapon'),cell('armor')]}{(equips.plus||equips.minus)&&[cell('plus'),cell('minus')]}</div>;
}

export function SeatIndicators({phase,targeted}:{phase?:string|null;targeted:boolean}){
 return <>{phase&&<div className="seat-phase">{phase}</div>}{targeted&&<div className="target-tag">目标</div>}</>;
}
