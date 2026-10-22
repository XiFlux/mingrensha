import {useEffect,useRef,useState} from 'react';
import {onlineLogText} from './onlineText';

export function OnlineBattleLog({lines}:{lines:string[]}){
 const [open,setOpen]=useState(false),list=useRef<HTMLOListElement>(null),toggle=useRef<HTMLButtonElement>(null);
 const content=lines.join('\n');
 const close=()=>{setOpen(false);toggle.current?.focus();};
 useEffect(()=>{if(open)list.current?.scrollTo({top:list.current.scrollHeight});},[open,content]);
 useEffect(()=>{if(!open)return;const esc=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.preventDefault();setOpen(false);toggle.current?.focus();}};window.addEventListener('keydown',esc);return()=>window.removeEventListener('keydown',esc);},[open]);
 return <aside className="log online-battle-log" aria-label="牌局记录">
  <button ref={toggle} type="button" className="log-tab" aria-expanded={open} aria-controls="online-battle-history" onClick={()=>setOpen(v=>!v)}>战报 <span className="log-count">{lines.length}</span></button>
  {open&&<section id="online-battle-history" className="log-panel" role="region" aria-label="战报内容"><div className="log-head"><span>战报 · 最近40条</span><button type="button" className="log-close" onClick={close}>收起战报</button></div><ol ref={list} className="log-list" tabIndex={0} aria-label="战报记录">{lines.length?lines.map((line,i)=><li key={i}>{onlineLogText(line)}</li>):<li>暂无战报，开始行动后将在这里记录。</li>}</ol></section>}
 </aside>;
}
