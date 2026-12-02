import { usePackageRevision } from '../packages/catalog';
import { UiIcon } from './UiIcon';
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { createDraft, modePool, draftCandidates, draftConfig, MODES, teamAt, type DraftPlan, type PracticeRole } from '../game/modes';
import { charOf, startingHealth } from '../game/characters';
import { skillsOf } from '../game/skills';
import type { GameConfig } from '../game/types';
import { PickHealth } from './PickHealth';
import { RoleBadge } from './RoleBadge';
import { CandDetail } from './PickScreen';
import { ModeRules } from './ModeRules';
import { playSfx } from '../audio/sfx';

export function ModePickScreen({mode,seed,practice,onStart,onBack}:{mode:DraftPlan['mode'];seed:number;practice:PracticeRole;onStart:(cfg:GameConfig)=>void;onBack:()=>void}) {
 usePackageRevision();
 const init=useMemo(()=>{try{return {plan:createDraft(mode,seed,practice,modePool(mode)),error:''};}catch(e){return {plan:null,error:String(e)};}},[mode,seed,practice]);
 const [picks,setPicks]=useState<Record<number,string>>({}),[step,setStep]=useState(0),[pick,setPick]=useState<string|null>(null),[suggest,setSuggest]=useState<string|null>(null),[rules,setRules]=useState(false);
 const plan=init.plan,seat=plan?.order[step],mine=seat===plan?.humanSeat,done=!!plan&&step===plan.order.length;
 const options=plan&&!done?draftCandidates(plan,picks,seat!):[];
 const confirm=(id:string)=>{if(!plan||!options.includes(id))return;setPicks(old=>({...old,[seat!]:id}));setStep(x=>x+1);setPick(null);};
 useEffect(()=>{
   if(!plan||done||mine)return;
   const timer=setTimeout(()=>{
     const opts=draftCandidates(plan,picks,seat!);
     const preferred=teamAt(mode,seat!)===teamAt(mode,plan.humanSeat)&&suggest&&opts.includes(suggest)?suggest:opts[0];
     if(preferred){setPicks(old=>({...old,[seat!]:preferred}));setStep(x=>x+1);setPick(null);}
   },850);
   return()=>clearTimeout(timer);
 },[plan,step,mine,done,picks,seat,suggest,mode]);
 if(!plan)return <main className="screen mode-pick"><div className="pick-panel"><h2>无法组局</h2><p>{init.error}</p><button className="btn btn-secondary" onClick={onBack}>返回主页</button></div></main>;
 return <main className="screen pick-screen mode-pick"><div className="pick-panel">
   <header className="pick-head"><div><span className="pick-mode">{MODES[mode].name}</span><h2>{done?'阵容就绪':mine?'选择你的名人':`${seat}号正在选将`}</h2></div><button className="pick-nav-icon" onClick={()=>setRules(!rules)} aria-label="模式规则" title="模式规则" aria-expanded={rules}><UiIcon name="rules" /></button></header>
   {rules&&<ModeRules mode={mode}/>}
   <div className="draft-seats" aria-label="逻辑座次与选将进度">{Array.from({length:MODES[mode].count},(_,i)=>i+1).map(n=><div key={n} className={`draft-seat${n===seat?' current':''}${n===plan.humanSeat?' mine':''}`} aria-current={n===seat?'step':undefined}>
     <span>{n}号{n===plan.humanSeat?' · 你':''}</span><RoleBadge role={teamAt(mode,n)!}/>{picks[n]?<><img src={charOf(picks[n]).portrait} alt=""/><strong>{charOf(picks[n]).name}</strong></>:<strong>{n===seat?'选将中':'—'}</strong>}
   </div>)}</div>
   {!done?<div className="pick-workspace draft-workspace"><div className="draft-pool" role="radiogroup" aria-label="模式候选名人">{options.map(id=>{const c=charOf(id);return <div key={id} className="draft-candidate"><button type="button" role="radio" aria-label={`选择${c.name}`} aria-checked={pick===id} disabled={!mine} className={`cand${pick===id?' selected':''}`} onClick={()=>setPick(id)}>
     <img className="pick-portrait-image" src={c.portrait} alt="" style={{objectPosition:c.focus}}/><span className="cand-plate"><span className="cand-name">{c.name}</span><PickHealth {...startingHealth(id,mode==='landlord3'&&seat===1)}/><span className="cand-skills">{skillsOf(id).filter(s=>!s.derived).map(s=><b key={s.id}>{s.name}</b>)}</span></span><img className="pick-portrait-frame" src="assets/ui/deco-portrait-frame.png" alt=""/>{pick===id&&<span className="cand-selected-mark" aria-hidden><UiIcon name="check" size={16}/></span>}
     </button>{mode==='team4'&&<button type="button" className="draft-suggest" aria-label={`向队友推荐${c.name}`} title={suggest===id?'撤回推荐':'推荐给队友'} aria-pressed={suggest===id} onClick={()=>setSuggest(suggest===id?null:id)}><UiIcon name="thumbs-up" size={17} /></button>}</div>;})}</div>{mine ? <CandDetail id={pick}/> : <aside className="draft-wait" role="status"><UiIcon name="cards" size={28} /><p>{picks[plan.humanSeat] ? `你已选定${charOf(picks[plan.humanSeat]).name}` : `距你还有 ${plan.order.indexOf(plan.humanSeat)-step} 席`}</p></aside>}</div>:<section className="draft-ready" aria-label="已确定阵容"><div className="draft-lineup" style={{'--lineup-n':MODES[mode].count} as CSSProperties}>{Array.from({length:MODES[mode].count},(_,i)=>i+1).map(n=>{const id=picks[n],c=charOf(id);return <figure key={n} className={`lineup-card team-${teamAt(mode,n)}${n===plan.humanSeat?' mine':''}`}><img className="pick-portrait-image" src={c.portrait} alt={`${c.name}立绘`} style={{objectPosition:c.focus}} draggable={false}/><img className="pick-portrait-frame" src="assets/ui/deco-portrait-frame.png" alt="" draggable={false}/><figcaption><span className="lineup-seat">{n}号{n===plan.humanSeat?' · 你':''}</span><RoleBadge role={teamAt(mode,n)!}/><strong>{c.name}</strong><PickHealth {...startingHealth(id,mode==='landlord3'&&n===1)}/></figcaption></figure>;})}</div><p className="draft-ready-rule">{MODES[mode].goal} {MODES[mode].keyRule}</p></section>}
   <footer className="pick-footer"><div className="pick-selection" aria-live="polite">{pick && <><UiIcon name="check" size={18} /><strong>{charOf(pick).name}</strong></>}{suggest&&<small>建议队友使用{charOf(suggest).name}</small>}</div><div className="pick-actions"><button className="pick-nav-icon" aria-label="返回主页" title="返回主页" onClick={onBack}><UiIcon name="back" /></button><button className="btn btn-primary" disabled={!done&&(!mine||!pick)} data-sfx="none" onClick={()=>{playSfx(done?'land':'select');if(done)onStart(draftConfig(plan,picks));else if(pick)confirm(pick);}}>{done?'进入牌局':'确认选将'}</button></div></footer>
 </div></main>;
}
