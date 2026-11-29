import type {CardKind,InkDeclaredType} from '../game/types';
import {CARD_DEFS} from '../game/cards';
import {useState} from 'react';
import {SkillAction} from './SkillDock';

/** 只依据公开窗口展示类型；正式提交前不展示未知牌名或目标。 */
export function InkTypeControls({types,onReveal,label='声明类别',snowKing=[],onSnowKing,skillTarget}:{types:InkDeclaredType[];onReveal:(type:InkDeclaredType)=>void;label?:string;snowKing?:CardKind[];onSnowKing?:(kind:CardKind)=>void;skillTarget?:HTMLElement|null}){
 const [snowOpen,setSnowOpen]=useState(false);
 return <div className="ink-type-controls" role="group" aria-label={label}>
   <div className="ink-type-heading">声明类别</div>
   <div className="ink-type-options">{types.map(type=><button type="button" key={type} className="btn btn-secondary" onClick={()=>onReveal(type)}>{type}</button>)}</div>
   {!!snowKing.length&&onSnowKing&&<>
     <SkillAction target={skillTarget??null} skill="xuewang"><button type="button" className={`btn btn-skill${snowOpen?' is-on':''}`} aria-expanded={snowOpen} onClick={()=>setSnowOpen(v=>!v)}>雪王</button></SkillAction>
     {snowOpen&&<div className="snowking-separate" role="group" aria-label="雪王转化牌名"><div>{snowKing.map(kind=><button type="button" className="btn btn-secondary" key={kind} onClick={()=>onSnowKing(kind)}>{CARD_DEFS[kind].name}</button>)}</div></div>}
   </>}
 </div>;
}
