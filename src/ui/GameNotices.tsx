import {createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode} from 'react';
import '../styles/game-notices.css';

type Notice = {id:number;text:string;key?:string;error?:boolean;action?:{label:string;run:()=>void};duration?:number};
type Options = Omit<Notice,'id'|'text'>;
const Context = createContext({notify:(_text:string,_options?:Options)=>{},dismiss:(_key:string)=>{}});

export function GameNotices({children}:{children:ReactNode}) {
 const [notices,setNotices]=useState<Notice[]>([]), next=useRef(0),hint=useRef('');
 const notify=useCallback((text:string,options:Options={})=>{
  if(!text.trim())return;
  if(options.key==='hint')hint.current=text;
  const notice={...options,text,id:++next.current};
  setNotices(xs=>[...xs.filter(x=>!options.key||x.key!==options.key),notice].slice(-3));
 },[]);
 const dismiss=useCallback((key:string)=>{if(key==='hint')hint.current='';setNotices(xs=>xs.filter(x=>x.key!==key));},[]);
 return <Context.Provider value={{notify,dismiss}}>{children}{hint.current&&<button className="game-hint-replay" type="button" onClick={()=>notify(hint.current,{key:'hint'})}>操作提示</button>}<div className="game-notices" aria-label="游戏浮窗提示" aria-live="polite" aria-relevant="additions text">{notices.map(n=><NoticeText key={n.id} notice={n} onDone={()=>setNotices(xs=>xs.filter(x=>x.id!==n.id))}/>)}</div></Context.Provider>;
}

function NoticeText({notice,onDone}:{notice:Notice;onDone:()=>void}) {
 const done=useRef(onDone);done.current=onDone;
 useEffect(()=>{const timer=window.setTimeout(()=>done.current(),notice.duration??(notice.error||notice.text.length>60?6500:4500));return()=>window.clearTimeout(timer);},[notice.id,notice.duration]);
 return <div className={`game-notice${notice.error?' is-error':''}`} data-notice-key={notice.key} role={notice.error?'alert':'status'}><span>{notice.text}</span>{notice.action&&<button type="button" onClick={()=>{notice.action!.run();done.current();}}>{notice.action.label}</button>}<button type="button" className="game-notice-close" aria-label="关闭提示" onClick={()=>done.current()}>×</button></div>;
}

export const useGameNotices=()=>useContext(Context);
/** Replaces an instruction on change; a ticking countdown does not renew it. */
export function useGameHint(text:string,key='hint') {
 const {notify,dismiss}=useGameNotices();
 useEffect(()=>{notify(text,{key});return()=>dismiss(key);},[text,key,notify,dismiss]);
}
