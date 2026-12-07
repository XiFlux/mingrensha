import { useEffect, useId, useRef, useState } from 'react';
import { decisionDraft,rememberDecision } from './catalog';
import type { PackagePrompt,GameState,Card,VolleyCharge } from '../game/types';
import type { Action,Usability } from '../game/reducer';
import { CardBack } from '../ui/CardBack';
import { CardFace } from '../ui/CardFace';
import '../styles/card-choice-panel.css';

export function isInlinePackagePrompt(prompt:PackagePrompt) {
  const options = prompt.options ?? [];
  return (prompt.kind === 'option' || prompt.kind === 'suit') && options.length <= 2 &&
    !options.some(o => o.card || o.hidden);
}

export function isVolleyOfferPrompt(prompt:PackagePrompt) {
  return prompt.skill === 'yanbao' && prompt.kind === 'option' && !!prompt.options?.some(o => o.id === 'launch');
}

// Older room servers still describe the offer in the launch option. Parse only
// its published display values; the authority checks the next window's targets.
export function legacyVolleyCharge(prompt:GameState['skillPrompt']):VolleyCharge|null {
  if (prompt?.type !== 'package' || !isVolleyOfferPrompt(prompt)) return null;
  const label = prompt.options?.find(o => o.id === 'launch')?.label ?? '';
  const match = /发射 (\d+) 枚火球 · 每枚 (\d+) 点伤害 · (自选|随机)/.exec(label);
  return match ? {pid:prompt.source,count:Number(match[1]),damage:Number(match[2]),random:match[3]==='随机',stage:'offer'} : null;
}

export function InlinePackageDecision({prompt,busy,dispatch,charge,onDecline}: {
  prompt:PackagePrompt; busy:boolean; dispatch:(a:Action)=>void; charge?:VolleyCharge|null; onDecline?:()=>void;
}) {
  const options = prompt.options ?? [];
  const volley = isVolleyOfferPrompt(prompt);
  const cost = prompt.skill === 'lingji' && options.some(o => o.id === 'hp');
  const title = volley ? '炎爆' : cost ? '灵猫索酬' : prompt.title;
  const send = (choices:string[]) => dispatch({type:'PACKAGE_CHOOSE',windowId:prompt.windowId,choices});
  if (volley && charge) return <div className="inline-decision" role="group" aria-label={prompt.title}>
    <strong>{charge.random
      ? `你可以发动【炎爆】，对随机 ${charge.count} 名角色各造成 ${charge.damage} 点伤害`
      : `你可以发动【炎爆】，自选 ${charge.count} 名角色各造成 ${charge.damage} 点伤害`}</strong>
    <button type="button" className="btn btn-primary" disabled={busy} onClick={()=>send(['launch'])}>发动</button>
    <button type="button" className="btn btn-secondary" disabled={busy} onClick={onDecline??(()=>send([]))}>放弃</button>
  </div>;
  // Project single-click commands even for a two-option pack requiring a pair.
  const choices = options.map(o => [o]);
  if (options.length === 2 && prompt.max >= 2 &&
      !(prompt.distinctCategory && options[0].category && options[0].category === options[1].category)) {
    choices.push(options, [...options].reverse());
  }
  return <div className="inline-decision" role="group" aria-label={prompt.title}>
    <strong>{title}</strong>
    {choices.filter(group => group.length >= prompt.min && group.length <= prompt.max).map(group => {
      const ids = group.map(o => o.id), full = group.map(o => o.label).join(' → ');
      const label = volley ? full.replace(/发射 (\d+) 枚火球 · 每枚 (\d+) 点伤害 · (自选|随机).*/, '发射 $1 枚 × $2 伤 · $3')
        : cost && ids[0] === 'card' ? '贡献 1 张牌' : full;
      return <button type="button" key={JSON.stringify(ids)} className="btn btn-primary" title={full}
        disabled={busy} onClick={() => send(ids)}>{label}</button>;
    })}
    {(prompt.optional || prompt.min === 0) && <button type="button" className="btn btn-secondary" disabled={busy}
      onClick={() => send([])}>{prompt.optional ? '放弃' : '不选'}</button>}
  </div>;
}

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
      {prompt.distinctCategory&&prompt.max>1&&<p className="pkg-choice-hint">{prompt.skill==='lingji'?'不同类型各限选一张，按点选顺序结算':'每种类别限选一张，按点选顺序结算'}</p>}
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

export function usePackageBoardChoice(state:GameState,viewer:number,enabled:boolean,scope:string,dispatch:(a:Action)=>void,
  charge:VolleyCharge|null, _connected:boolean){
  const candidate=state.phase==='skill'&&state.skillPrompt?.type==='package'?state.skillPrompt:null;
  const aim = candidate?.kind === 'target' && candidate.skill === 'yanbao';
  const p=enabled && candidate?.source===viewer && (candidate.kind==='target'||candidate.kind==='cards')?candidate:null;
  const [draft,setDraft]=useState<{key:string;ids:string[]}|null>(null);
  if(!p)return null;
  if (aim) {
    const targets = (p.options??[]).map(o=>Number(o.id));
    const choose = (pid:number) => {
      if (!targets.includes(pid)) return;
      dispatch({type:'PACKAGE_CHOOSE',windowId:p.windowId,choices:[String(pid)]});
    };
    return {hint:charge ? `【炎爆】点选目标（剩余 ${charge.count} 枚火球，每枚 ${charge.damage} 点伤害）` : '【炎爆】点选火球目标',
      actions:null,chooseHand:false,targets,target:null,selectedTargets:[] as number[],cards:[] as string[],selectTarget:choose,selectCard:()=>{},
      cardUsable:():Usability=>({ok:false,reason:'请选择角色'}),skip:()=>{}};
  }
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
