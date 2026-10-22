import {FullscreenButton} from './GameDisplay';
import { useEffect, useMemo, useState } from 'react';
import { createDraft, draftCandidates, draftConfig, MODES, teamAt, modePool, type DraftPlan, type PracticeRole } from '../game/modes';
import { charOf, startingHealth } from '../game/characters';
import { skillsOf } from '../game/skills';
import type { GameConfig } from '../game/types';
import { PickHealth } from './PickHealth';
import { RoleBadge } from './RoleBadge';
import { CandDetail } from './PickScreen';
import { ModeRules } from './ModeRules';
import { playSfx } from '../audio/sfx';

export function ModePickScreen({mode,seed,practice,onStart,onBack}:{mode:DraftPlan['mode'];seed:number;practice:PracticeRole;onStart:(cfg:GameConfig)=>void;onBack:()=>void}) {
 const pool=modePool(mode);
 const init=useMemo(()=>{try{return {plan:createDraft(mode,seed,practice,pool),error:''};}catch(e){return {plan:null,error:String(e)};}},[mode,seed,practice,pool.join('|')]);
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
 const myTeam=teamAt(mode,plan.humanSeat)!;
 return <main className="screen pick-screen mode-pick"><div className="pick-panel">
   <header className="pick-head"><FullscreenButton/><div><span className="pick-mode">{MODES[mode].name} · {MODES[mode].caption}</span><h2>{done?'名人就席，准备入局':mine?'选择你的名人':`${seat}号正在选将`}</h2></div><button className="btn btn-ghost" onClick={()=>setRules(!rules)} aria-expanded={rules}>模式规则</button></header>
   {rules&&<ModeRules mode={mode}/>}
   <div className="draft-seats" aria-label="逻辑座次与选将进度">{Array.from({length:MODES[mode].count},(_,i)=>i+1).map(n=><div key={n} className={`draft-seat${n===seat?' current':''}${n===plan.humanSeat?' mine':''}`} aria-current={n===seat?'step':undefined}>
     <span>{n}号{n===plan.humanSeat?' · 你':''}</span><RoleBadge role={teamAt(mode,n)!}/>{picks[n]?<><img src={charOf(picks[n]).portrait} alt=""/><strong>{charOf(picks[n]).name}</strong></>:<strong>{n===seat?'正在选择':'等待选将'}</strong>}
   </div>)}</div>
   <div className="mode-pick-note"><RoleBadge role={myTeam}/><span>你为{plan.humanSeat}号 · {mode==='team4'?'选将顺序：二 → 一 → 四 → 三':'地主先选，农民候选不重叠'}<small>{mode==='team4'?'一四甲队，二三乙队；按逻辑座次行动。':'地主：体力与上限各 +1，准备摸一张，普通杀次数 +1。农民队友阵亡摸一张。'}</small></span></div>
   {!done?<div className="pick-workspace draft-workspace"><div className="draft-pool" role="radiogroup" aria-label="模式候选名人">{options.map(id=>{const c=charOf(id);return <div key={id} className="draft-candidate"><button type="button" role="radio" aria-label={`选择${c.name}`} aria-checked={pick===id} disabled={!mine} className={`cand${pick===id?' selected':''}`} onClick={()=>setPick(id)}>
     <img className="pick-portrait-image" src={c.portrait} alt="" style={{objectPosition:c.focus}}/><span className="cand-plate"><span className="cand-name">{c.name}</span><PickHealth {...startingHealth(id,mode==='landlord3'&&seat===1,mode)}/><span className="cand-skills">{skillsOf(id).filter(s=>!s.derived).map(s=><b key={s.id}>{s.name}</b>)}</span></span><img className="pick-portrait-frame" src="assets/ui/deco-portrait-frame.png" alt=""/>
     </button>{mode==='team4'&&<button type="button" className="draft-suggest" aria-pressed={suggest===id} onClick={()=>setSuggest(suggest===id?null:id)}>{suggest===id?'已建议队友':'建议队友'}</button>}</div>;})}</div><CandDetail id={pick} confirmLabel="确认选将"/></div>:<section className="draft-ready"><h3>阵容已确定</h3><p>{MODES[mode].goal}</p><p>{MODES[mode].keyRule}</p><p>人物势力、临时“盟”标记与胜负阵营分别计算。</p></section>}
   <footer className="pick-footer"><div className="pick-selection" aria-live="polite"><span>{done?'选将完成':mine?pick?`已选：${charOf(pick).name}`:'点击人物查看技能，再确认':'电脑正在选择人物…'}</span>{suggest&&<small>队友建议：{charOf(suggest).name}（电脑参考）</small>}</div><div className="pick-actions"><button className="btn btn-ghost" onClick={onBack}>返回主页</button><button className="btn btn-primary" disabled={!done&&(!mine||!pick)} data-sfx="none" onClick={()=>{playSfx(done?'land':'select');if(done)onStart(draftConfig(plan,picks));else if(pick)confirm(pick);}}>{done?'进入牌局':'确认选将'}</button></div></footer>
 </div></main>;
}
