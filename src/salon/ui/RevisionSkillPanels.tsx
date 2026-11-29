import {SheetClock} from '../online/DecisionClock';
import '../styles/card-choice-panel.css';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CARD_DEFS } from '../game/cards';
import type { CardKind, GameState, Player } from '../game/types';
import { inkHidden, type Action } from '../game/reducer';
import { SkillPlate } from './SkillStudio';
import { CardFace } from './CardFace';

function SkillModal({title,children,onEscape,cards=false}:{title:string;children:ReactNode;onEscape:()=>void;cards?:boolean}) {
  const ref=useRef<HTMLElement>(null);
  useEffect(()=>{const old=document.activeElement;ref.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();return()=>{if(old instanceof HTMLElement)old.focus();};},[]);
  return <div className="revision-skill-scrim"><section className={`revision-skill-panel skill-workbench${cards ? ' card-choice-panel' : ''}`} role="dialog" aria-modal="true" aria-label={title} ref={ref} onKeyDown={e=>{
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();onEscape();}
    if(e.key==='Tab'){
      const fields=[...ref.current!.querySelectorAll<HTMLElement>('button:not(:disabled),select:not(:disabled)')];
      const i=fields.indexOf(document.activeElement as HTMLElement);
      if(e.shiftKey&&i<=0){e.preventDefault();fields[fields.length-1]?.focus();}
      else if(!e.shiftKey&&i===fields.length-1){e.preventDefault();fields[0]?.focus();}
    }
  }}><SheetClock/>{children}</section></div>;
}

export function HuangBangzhuPanel({state,dispatch,onClose}:{state:GameState;dispatch:(a:Action)=>void;onClose:()=>void}) {
 const me=state.players[state.viewerId ?? 0],cards=me.hand.filter(c=>!c.virtual);
 const [selected,setSelected]=useState<string[]>([]),[declared,setDeclared]=useState<CardKind|' ' >(' ');
 const picked=selected.map(id=>cards.find(c=>c.id===id)).filter(c=>!!c);
 const unknown=picked.some(c=>inkHidden(state,state.viewerId ?? 0,c));
 const known=picked.filter(c=>!inkHidden(state,state.viewerId ?? 0,c));
 // 可用性只取已知信息；不可读素材实际同名与否由明示后的规则校验决定。
 const mismatch=known.length===2&&known[0].kind!==known[1].kind;
 const declarationConflict=unknown&&declared!==' '&&known.some(c=>c.kind!==declared);
 const ready=selected.length===2&&!mismatch&&(!unknown||declared!==' ')&&!declarationConflict;
 const toggle=(id:string)=>setSelected(ids=>ids.includes(id)?ids.filter(x=>x!==id):ids.length<2?[...ids,id]:[ids[0],id]);
 return <SkillModal cards title="黄金荣帮主 · 双手牌组成" onEscape={onClose}>
   <SkillPlate character="huang" title="帮主" note="选择两张同名牌，合成帮派火并。">
     <span className="ticket-pair">{[0,1].map(i=><i key={i}>{picked[i]?(inkHidden(state,me.id,picked[i])?'墨':CARD_DEFS[picked[i].kind].name):'待选'}</i>)}<b>{mismatch?'牌名不符':ready?'已配对':`${picked.length}/2`}</b></span>
   </SkillPlate>
   <div className="huang-materials" role="group" aria-label="帮主手牌素材">{cards.map(c=><button type="button" key={c.id} data-material={c.id} className="huang-material" aria-label={inkHidden(state,state.viewerId ?? 0,c)?`墨水手牌 ${cards.indexOf(c)+1}`:`${CARD_DEFS[c.kind].name}手牌 ${cards.indexOf(c)+1}`} aria-pressed={selected.includes(c.id)} onClick={()=>toggle(c.id)}>{inkHidden(state,state.viewerId ?? 0,c)?<span className="revision-ink-card"><b>墨</b></span>:<CardFace card={c}/>}</button>)}</div>
   {unknown&&<div className="huang-declaration"><label>声明两张素材的共同牌名<select aria-label="帮主墨水素材声明" value={declared} onChange={e=>setDeclared(e.target.value as CardKind)}><option value=" ">选择共同牌名</option>{(Object.keys(CARD_DEFS) as CardKind[]).map(kind=><option key={kind} value={kind}>{CARD_DEFS[kind].name}</option>)}</select></label>{declarationConflict&&<p>声明与已知的素材牌名不符。</p>}</div>}
   <footer><button className="btn btn-secondary" onClick={onClose}>取消</button><button className="btn btn-primary" disabled={!ready} title={ready?undefined:'选择两张同名手牌；含不可读墨水时先声明共同牌名'} onClick={()=>{dispatch({type:'HUANG_BANGZHU',playerId:state.viewerId ?? 0,cardIds:selected,declared:unknown&&declared!==' '?declared:undefined});onClose();}}>确认组成使用</button></footer>
 </SkillModal>;
}

export function LuxunTypeStatus({player}:{player:Player}) {
 return <div className="luxun-types" aria-label="鲁迅三类状态"><p><b>类型</b><span>活笔复制</span><span>横眉免次</span></p>{['基本牌','锦囊牌','装备牌'].map(type=><p key={type}><b>{type.replace('牌','')}</b><span className={(player.huobiTriggeredTypes??[]).includes(type)?'done':''}>{(player.huobiTriggeredTypes??[]).includes(type)?'已触发':'未触发'}</span><span className={(player.hengmeiUnlimitedTypes??[]).includes(type)?'done':''}>{(player.hengmeiUnlimitedTypes??[]).includes(type)?'已解锁':'未解锁'}</span></p>)}</div>;
}
