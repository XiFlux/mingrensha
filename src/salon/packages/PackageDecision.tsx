import { decisionDraft,rememberDecision } from './catalog';
import { useEffect, useId, useRef, useState } from 'react';
import type { PackagePrompt,GameState,Card } from '../game/types';
import type { Action,Usability } from '../game/reducer';

export function PackageDecision({prompt,dispatch,busy,scope}:{scope:string;prompt:PackagePrompt;dispatch:(a:Action)=>void;busy:boolean}) {
  const [ids,setIds]=useState<string[]>(()=>decisionDraft(scope,prompt.windowId,(prompt.options??[]).map(o=>o.id)));
  const title=useId(),heading=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{heading.current?.focus({preventScroll:true});},[]);
  const options=prompt.options??[];
  const allowed=ids.filter(id=>options.some(o=>o.id===id));
  const toggle=(id:string)=>{
    const next=allowed.includes(id)?allowed.filter(x=>x!==id):prompt.max===1?[id]:[...allowed,id];
    setIds(next);rememberDecision(scope,prompt.windowId,next);
  };
  const send=(choices:string[])=>dispatch({type:'PACKAGE_CHOOSE',windowId:prompt.windowId,choices});
  return <section className="pkg-decision" role="dialog" aria-labelledby={title}>
    <h3 id={title} ref={heading} tabIndex={-1}>{prompt.title}</h3>
    <div className="pkg-decision-options" role="group" aria-label="可选项">
      {options.map(opt=><button key={opt.id} type="button" aria-pressed={allowed.includes(opt.id)} disabled={busy||(!allowed.includes(opt.id)&&prompt.max!==1&&allowed.length>=prompt.max)}
        onClick={()=>toggle(opt.id)}>{opt.label}</button>)}
    </div>
    {prompt.max>1&&<p className="pkg-count">已选 {allowed.length} / {prompt.max}</p>}
    <footer>{prompt.optional&&<button type="button" className="btn btn-secondary" disabled={busy} onClick={()=>send([])}>放弃</button>}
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
