import { usePackageRevision } from '../packages/catalog';
import { UiIcon } from './UiIcon';
import { useEffect, useMemo, useState } from 'react';
import { candidates, rollIdentity } from '../game/reducer';
import { modePool } from '../game/modes';
import { charOf, startingHealth } from '../game/characters';
import { skillsOf } from '../game/skills';
import { ROLES } from '../game/roles';
import type { GameConfig } from '../game/types';
import { CandDetail } from './PickScreen';
import { PickHealth } from './PickHealth';
import { RoleBadge } from './RoleBadge';
import '../styles/identity-eight.css';

export function IdentityEightPick({ seed, onStart, onBack }: { seed:number; onStart:(c:GameConfig)=>void; onBack:()=>void }) {
  usePackageRevision();
  const plan=useMemo(()=>{
    const roles=rollIdentity(seed,'identity8').roles, commander=roles.indexOf('commander');
    return {roles,commander,order:Array.from({length:8},(_,i)=>(commander+i)%8)};
  },[seed]);
  const [picks,setPicks]=useState<Record<number,string>>({}),[step,setStep]=useState(0),[pick,setPick]=useState<string|null>(null);
  const seat=plan.order[step],done=step===8,mine=seat===0;
  const options=done?[]:candidates(modePool('identity8'),Object.values(picks),3,seed+seat*31+13);
  useEffect(()=>{
    if(done||mine)return;
    const timer=setTimeout(()=>{const next=candidates(modePool('identity8'),Object.values(picks),3,seed+seat*31+13)[0];setPicks(p=>({...p,[seat]:next}));setStep(v=>v+1);},280);
    return()=>clearTimeout(timer);
  },[done,mine,picks,seat,seed]);
  return <main className="screen pick-screen eight-pick"><div className="pick-panel">
    <header className="pick-head"><div><span className="pick-mode">八人纷争 · 实验</span><h2>{done?'八席已定':mine?'选择你的名人':'等待名人入席'}</h2></div></header>
    <div className="eight-pick-layout">
      <aside className="eight-draft-seats" aria-label="八座位选将进度">{Array.from({length:8},(_,id)=><div key={id} className={`eight-draft-seat${seat===id?' current':''}`} aria-current={seat===id?'step':undefined}>
        <span title={id===0?'1号 · 你':undefined}>{id===0?'1·你':`${id+1}号`}</span><RoleBadge role={id===0?plan.roles[id]:id===plan.commander?'commander':'hidden'}/>
        <strong>{picks[id]?charOf(picks[id]).name:seat===id?'选将中':'—'}</strong>
      </div>)}</aside>
      <section className="eight-pick-main">
        <div className="mode-pick-note"><RoleBadge role={plan.roles[0]}/><span>{ROLES[plan.roles[0]].goal}</span></div>
        <div className="pick-workspace"><div className="cand-row" role="radiogroup" aria-label="候选名人">
          {(mine?options:picks[0]?[picks[0]]:[]).map(id=>{const c=charOf(id);return <button key={id} className={`cand${pick===id?' selected':''}`} role="radio" aria-label={`选择${c.name}`} aria-checked={pick===id} disabled={!mine} onClick={()=>setPick(id)}>
            <img className="pick-portrait-image" src={c.portrait} alt={`${c.name}立绘`} style={{objectPosition:c.focus}}/>
            <span className="cand-plate"><span className="cand-name">{c.name}</span><PickHealth {...startingHealth(id,plan.commander===0)}/><span className="cand-skills">{skillsOf(id).filter(s=>!s.derived).map(s=><b key={s.id}>{s.name}</b>)}</span></span>
            <img className="pick-portrait-frame" src="assets/ui/deco-portrait-frame.png" alt=""/>{pick===id&&<span className="cand-selected-mark" aria-hidden><UiIcon name="check" size={16}/></span>}
          </button>;})}
          {!mine&&!picks[0]&&<p className="eight-draft-wait">{seat+1}号正在选将，距你还有 {plan.order.indexOf(0)-step} 席。</p>}
        </div>{(mine||picks[0])&&<CandDetail id={pick??picks[0]??null}/>}</div>
      </section>
    </div>
    <footer className="pick-footer"><small>{Math.min(step,8)} / 8 席已定</small><div className="pick-actions"><button className="pick-nav-icon" aria-label="返回" title="返回" onClick={onBack}><UiIcon name="back" /></button><button className="btn btn-primary" disabled={!done&&(!mine||!pick)} onClick={()=>{
      if(done)onStart({mode:'identity8',seed,roles:plan.roles,chars:Array.from({length:8},(_,i)=>picks[i])});
      else if(pick&&options.includes(pick)){setPicks(p=>({...p,[seat]:pick}));setStep(v=>v+1);}
    }}>{done?'进入牌局':'确认选将'}</button></div></footer>
  </div></main>;
}
