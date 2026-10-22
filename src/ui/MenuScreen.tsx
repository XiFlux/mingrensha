import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { charOf } from '../game/characters';
import { MODES, type FormalMode, type PracticeRole } from '../game/modes';
import { useSfxPrefs } from '../audio/useGameSfx';
import { ModeRules } from './ModeRules';
import { playSfx } from '../audio/sfx';
import { AccountEntry } from './AccountEntry';
import {FullscreenButton} from './GameDisplay';
export type MenuChoice = FormalMode | 'demo6' | 'tutorial';
interface Props { onOnline:()=>void;onPick:(m:MenuChoice)=>void;onCodex:()=>void;onCards:()=>void;onFriends:()=>void;onProfile:()=>void;reduced:boolean;setReducedPref:(v:boolean)=>void;mode:FormalMode;onMode:(m:FormalMode)=>void;practice:PracticeRole;onPractice:(v:PracticeRole)=>void; }
const ORDER:FormalMode[]=['identity5','team4','landlord3'];
export function MenuScreen({onOnline,onPick,onCodex,onCards,onFriends,onProfile,reduced,setReducedPref,mode,onMode,practice,onPractice}:Props) {
 const [connection,setConnection]=useState<'local'|'online'>('local');
 const [prefs,setPrefs]=useSfxPrefs(),[settings,setSettings]=useState(false),[rules,setRules]=useState(false);
 const rulesRef=useRef<HTMLElement>(null),m=MODES[mode];
 const chooseMode=(id:FormalMode)=>{if(id!==mode)playSfx('flip');onMode(id);};
 useEffect(()=>{if(!rules)return;const old=document.activeElement;rulesRef.current?.focus();return()=>{if(old instanceof HTMLElement)old.focus();};},[rules]);
 useEffect(()=>{const fn=(e:KeyboardEvent)=>{if(e.key==='Escape'){setSettings(false);setRules(false);}};window.addEventListener('keydown',fn);return()=>window.removeEventListener('keydown',fn);},[]);
 return <main className="screen mode-hall">
   <header className="hall-header"><div className="hall-brand"><strong>名人杀</strong><span>海上暗局</span></div><div className="hall-tools"><FullscreenButton/><button onClick={()=>setPrefs({on:!prefs.on})} aria-pressed={prefs.on}>声音 · {prefs.on?'开':'关'}</button><AccountEntry onOpen={()=>{setSettings(false);setRules(false);}} onProfile={onProfile}/><button onClick={()=>setSettings(!settings)} aria-expanded={settings}>设置</button></div></header>
   {settings&&<section className="hall-settings popover" aria-label="设置"><h3>设置</h3><label className="toggle"><input type="checkbox" checked={prefs.on} onChange={e=>setPrefs({on:e.target.checked})}/>音效</label><label className="hall-volume">音量 {Math.round(prefs.vol*100)}%<input aria-label="音量" type="range" min="0" max="100" value={Math.round(prefs.vol*100)} onChange={e=>setPrefs({vol:Number(e.target.value)/100})}/></label><label className="toggle"><input type="checkbox" checked={reduced} onChange={e=>setReducedPref(e.target.checked)}/>减少动态效果</label><button className="btn btn-ghost" onClick={()=>setSettings(false)}>关闭</button></section>}
   <div className="hall-content"><section className="hall-intro"><span>一九三〇年代 · 上海 · 夜</span><h1>今夜，如何入局</h1><p>隐藏身份，公开组队，或一强对二。各有取胜之道。</p></section>
   <div className="hall-modes" role="radiogroup" aria-label="选择游戏模式" onKeyDown={e=>{if(!['ArrowLeft','ArrowRight','ArrowDown','ArrowUp','Home','End'].includes(e.key))return;e.preventDefault();const index=ORDER.indexOf(mode);const next=e.key==='Home'?0:e.key==='End'?2:(index+(['ArrowLeft','ArrowUp'].includes(e.key)?2:1))%3;chooseMode(ORDER[next]);e.currentTarget.querySelectorAll<HTMLButtonElement>('[role=radio]')[next]?.focus();}}>
     {ORDER.map((id,i)=>{const d=MODES[id];return <button type="button" key={id} role="radio" aria-checked={mode===id} tabIndex={mode===id?0:-1} data-sfx="none" className={`mode-invite invite-${id}${mode===id?' selected':''}`} onClick={()=>chooseMode(id)}>
       <span className="invite-number">{['壹','贰','叁'][i]}</span><span className="invite-art" aria-hidden>{d.cast.map((char,j)=><img key={char} src={charOf(char).portrait} style={{'--cast-index':j} as CSSProperties} alt="" draggable={false}/>)}<span className="invite-shade"/></span>
       <span className="invite-formation" aria-hidden>{id==='identity5'?<><i>明</i><i>暗</i><i>暗</i><i>暗</i><i>暗</i></>:id==='team4'?<><i>甲</i><i>甲</i><b>对</b><i>乙</i><i>乙</i></>:<><i>庄</i><b>对</b><i>农</i><i>农</i></>}</span><span className="invite-caption">{d.caption}</span><span className="invite-title">{d.name}<small>{id==='team4'?'2v2':id==='landlord3'?'1v2':'五人'}</small></span><span className="invite-hook">{d.hook}</span><span className="invite-state">{mode===id?'已选 · 入席请柬':'选择此局'}</span>
     </button>;})}
   </div>
   <section className="hall-summary" aria-live="polite" aria-label="当前模式摘要"><div><span className="hall-label">{mode==='identity5'?'身份场':'本地练习'} · {m.count}人</span><h2>{m.name}</h2><p>{m.goal}</p><p>{m.order}</p><p className="hall-key-rule">{m.keyRule}</p>{mode==='landlord3'&&<fieldset className="practice-roles"><legend>练习身份</legend>{(['random','landlord','farmer'] as PracticeRole[]).map((v,i)=><label key={v}><input type="radio" name="practice" value={v} checked={practice===v} onChange={()=>onPractice(v)}/>{['随机','练习地主','练习农民'][i]}</label>)}</fieldset>}</div>{mode==='identity5'&&<fieldset className="hall-connection"><legend>选择游玩方式</legend>{(['local','online'] as const).map(v=><label key={v} className={connection===v?'selected':''}><input type="radio" name="connection" checked={connection===v} onChange={()=>setConnection(v)}/><span><strong>{v==='local'?'本地对电脑':'在线联机'}</strong><small>{v==='local'?'随时练习，与电脑对局':'创建或加入房间，与玩家同桌'}</small></span></label>)}</fieldset>}<div className="hall-enter"><button className="hall-rules-link" onClick={()=>setRules(true)}>完整规则 ↗</button><button className="btn btn-primary" onClick={()=>mode==='identity5'&&connection==='online'?onOnline():onPick(mode)}>{mode==='identity5'&&connection==='online'?'进入联机大厅':'进入选角'} <span aria-hidden>→</span></button></div></section>
   <nav className="hall-links" aria-label="资料与练习"><button onClick={onFriends}>好友</button><button onClick={()=>onPick('tutorial')}>学习玩法</button><button onClick={onCodex}>名人图鉴</button><button onClick={onCards}>卡牌图鉴</button><button onClick={()=>setRules(true)}>规则</button><button onClick={()=>onPick('demo6')}>自由练习</button></nav></div>
   {rules&&<div className="hall-modal-scrim" onClick={()=>setRules(false)}><section className="hall-modal" role="dialog" aria-modal="true" aria-label="模式完整规则" tabIndex={-1} ref={rulesRef} onClick={e=>e.stopPropagation()} onKeyDown={e=>{if(e.key==='Tab'){e.preventDefault();rulesRef.current?.querySelector('button')?.focus();}}}><ModeRules mode={mode}/><button className="btn btn-secondary" onClick={()=>setRules(false)}>返回大厅</button></section></div>}
 </main>;
}
