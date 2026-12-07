import { useEffect, useId, useRef, useState } from 'react';
import { decisionDraft,rememberDecision } from './catalog';
import type { PackagePrompt,GameState,Card } from '../game/types';
import type { Action,Usability } from '../game/reducer';
import { CardBack } from '../ui/CardBack';
import { CardFace } from '../ui/CardFace';
import '../styles/card-choice-panel.css';

export function PackageDecision({prompt,dispatch,busy,scope}:{scope:string;prompt:PackagePrompt;dispatch:(a:Action)=>void;busy:boolean}) {
  const [ids,setIds]=useState<string[]>(()=>decisionDraft(scope,prompt.windowId,(prompt.options??[]).map(o=>o.id)));
  const title=useId(),heading=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{heading.current?.focus({preventScroll:true});},[]);
  const options=prompt.options??[];
  const cards=options.some(opt=>opt.card||opt.hidden);
  const categories=new Set<string>();
  const allowed=[...new Set(ids)].filter(id=>{
    const opt=options.find(o=>o.id===id);
    if(!opt)return false;
    if(prompt.distinctCategory&&opt.category){
      if(categories.has(opt.category))return false;
      categories.add(opt.category);
    }
    return true;
  });
  const toggle=(id:string)=>{
    const next=allowed.includes(id)?allowed.filter(x=>x!==id):prompt.max===1?[id]:[...allowed,id];
    setIds(next);rememberDecision(scope,prompt.windowId,next);
  };
  const send=(choices:string[])=>dispatch({type:'PACKAGE_CHOOSE',windowId:prompt.windowId,choices});
  const count=prompt.max>1&&<span className="pkg-count" aria-live="polite">已选 {allowed.length} / {prompt.max}</span>;
  return <section className={`pkg-decision${cards?' pkg-decision-cards card-choice-panel':''}`} role="dialog" aria-labelledby={title}>
    <header>
      <h3 id={title} ref={heading} tabIndex={-1}>{prompt.title}</h3>
      {prompt.distinctCategory&&prompt.max>1&&<p className="pkg-choice-hint">每种类别限选一张，按点选顺序结算</p>}
    </header>
    <div className={cards?'pkg-decision-card-options':'pkg-decision-options'} role="group" aria-label="可选项">
      {options.map(opt=>{
        const order=allowed.indexOf(opt.id)+1;
        const chosen=order>0;
        const groupTaken=prompt.distinctCategory&&opt.category&&categories.has(opt.category);
        const disabled=busy||(!chosen&&(groupTaken||(prompt.max!==1&&allowed.length>=prompt.max)));
        const caption=[opt.zone??opt.category,opt.hidden?'墨水牌':null].filter(Boolean).join(' · ');
        const hasFace=opt.card||opt.hidden;
        const label=[opt.label,opt.zone??opt.category,chosen&&prompt.max>1?`第 ${order} 张`:null].filter(Boolean).join(' · ');
        return <button key={opt.id} type="button" className={hasFace?'pkg-choice-card':undefined}
          aria-pressed={chosen} aria-label={hasFace?label:undefined} disabled={disabled} onClick={()=>toggle(opt.id)}>
          {hasFace?<>
            <div className="pkg-choice-face" aria-hidden="true">
              {opt.hidden?<CardBack/>:opt.card&&<CardFace card={opt.card}/>}
              {chosen&&<span className="pkg-choice-order">{prompt.max>1?order:'✓'}</span>}
            </div>
            {caption&&<span className="pkg-choice-caption">{caption}</span>}
          </>:opt.label}
        </button>;
      })}
    </div>
    {!cards&&count}
    <footer>{cards&&count}{prompt.optional&&<button type="button" className="btn btn-secondary" disabled={busy} onClick={()=>send([])}>放弃</button>}
      <button type="button" className="btn btn-primary" disabled={busy||allowed.length<prompt.min||allowed.length>prompt.max} onClick={()=>send(allowed)}>确定</button></footer>
  </section>;
}

export function usePackageBoardChoice(state:GameState,viewer:number,enabled:boolean,scope:string,dispatch:(a:Action)=>void){
  const candidate=state.phase==='skill'&&state.skillPrompt?.type==='package'?state.skillPrompt:null;
  const p=enabled && candidate?.source===viewer && (candidate.kind==='target'||candidate.kind==='cards')?candidate:null;
  const [draft,setDraft]=useState<{key:string;ids:string[]}|null>(null);
  if(!p)return null;
  const ids=(p.options??[]).map(o=>o.id);
  const selected=(draft?.key===p.windowId?draft.ids:decisionDraft(scope,p.windowId,ids)).filter(v=>ids.includes(v));
  function toggle(id:string){
    if(!p||!ids.includes(id))return;
    const next=selected.includes(id)?selected.filter(x=>x!==id):p.max===1?[id]:selected.length<p.max?[...selected,id]:selected;
    setDraft({key:p.windowId,ids:next});rememberDecision(scope,p.windowId,next);
  }
  const chooseHand=p.kind==='cards';
  const send=(choices:string[])=>dispatch({type:'PACKAGE_CHOOSE',windowId:p.windowId,choices});
  const skip=()=>{if(p.optional)send([]);};
  const actions=<div className="board-choice-actions" role="group" aria-label={p.title}>
    {p.max>1&&<small>{selected.length} / {p.max}</small>}
    <button type="button" className="btn btn-primary" disabled={selected.length<p.min||selected.length>p.max} onClick={()=>send(selected)}>确定</button>
    {p.optional&&<button type="button" className="btn btn-secondary" onClick={skip}>放弃</button>}
  </div>;
  return {hint:p.title,actions,chooseHand,targets:chooseHand?[]:ids.map(Number),target:null,
    selectedTargets:chooseHand?[]:selected.map(Number),cards:chooseHand?selected:[],
    selectTarget:(pid:number)=>toggle(String(pid)),selectCard:toggle,
    cardUsable:(card:Card):Usability=>({ok:ids.includes(card.id),reason:ids.includes(card.id)?'':'不可选择'}),skip};
}
