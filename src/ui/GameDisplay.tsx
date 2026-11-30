import {createContext,useContext,useEffect,useState,type ReactNode} from 'react';

type LegacyDocument=Document&{webkitFullscreenElement?:Element;webkitExitFullscreen?:()=>Promise<void>|void};
type LegacyElement=HTMLElement&{webkitRequestFullscreen?:()=>Promise<void>|void};
const current=()=>document.fullscreenElement??(document as LegacyDocument).webkitFullscreenElement;
const DisplayContext=createContext({active:false,busy:false,toggle:()=>{}});

/** Fullscreen always starts in a click handler; the entire document includes portal dialogs. */
export function GameDisplay({children,game}:{children:ReactNode;game:boolean}){
 const [active,setActive]=useState(()=>!!current()),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[dismissed,setDismissed]=useState(false);
 useEffect(()=>{
  const sync=()=>{const on=!!current();setActive(on);if(!on){try{screen.orientation?.unlock?.();}catch{/* Platform owns rotation. */}}};
  document.addEventListener('fullscreenchange',sync);document.addEventListener('webkitfullscreenchange',sync);
  const landscape=matchMedia('(orientation: landscape)'),rotate=()=>{if(landscape.matches)setDismissed(false);};
  landscape.addEventListener('change',rotate);
  return()=>{document.removeEventListener('fullscreenchange',sync);document.removeEventListener('webkitfullscreenchange',sync);landscape.removeEventListener('change',rotate);};
 },[]);
 useEffect(()=>{if(!message)return;const timer=window.setTimeout(()=>setMessage(''),6500);return()=>clearTimeout(timer);},[message]);
 useEffect(()=>{
  const viewport=window.visualViewport,measure=()=>document.documentElement.style.setProperty('--visible-height',`${viewport?.height??innerHeight}px`);
  measure();viewport?.addEventListener('resize',measure);window.addEventListener('resize',measure);
  return()=>{viewport?.removeEventListener('resize',measure);window.removeEventListener('resize',measure);document.documentElement.style.removeProperty('--visible-height');};
 },[]);
 const toggle=async()=>{
  if(busy)return;setBusy(true);setMessage('');
  try{
   if(current()){
    if(document.exitFullscreen)await document.exitFullscreen();else await (document as LegacyDocument).webkitExitFullscreen?.();
    return;
   }
   const root=document.documentElement as LegacyElement;
   if(!root.requestFullscreen&&!root.webkitRequestFullscreen){setMessage('此浏览器不支持网页全屏。请手动横转手机；也可通过浏览器菜单“添加到主屏幕”，再从桌面打开。');return;}
   if(root.requestFullscreen)await root.requestFullscreen();else await root.webkitRequestFullscreen!();
   if(matchMedia('(pointer: coarse)').matches){
    const orientation=screen.orientation as ScreenOrientation&{lock?:(mode:string)=>Promise<void>};
    try{if(!orientation?.lock)throw new Error('unsupported');await orientation.lock('landscape');}
    catch{setMessage('已进入全屏；如未自动横屏，请手动横转手机。');}
   }
  }catch{setMessage('浏览器未允许全屏，仍可继续游玩。请再次点击“全屏”，或通过浏览器菜单添加到主屏幕。');}
  finally{setActive(!!current());setBusy(false);}
 };
 return <DisplayContext.Provider value={{active,busy,toggle:()=>void toggle()}}>{children}
  {game&&!dismissed&&<aside className="rotate-hint" aria-label="横屏提示"><span>横转手机，牌桌显示更完整</span><FullscreenButton/><button type="button" aria-label="关闭横屏提示" onClick={()=>setDismissed(true)}>×</button></aside>}
  {message&&<div className="display-notice" role="status"><span>{message}</span><button type="button" aria-label="关闭显示提示" onClick={()=>setMessage('')}>×</button></div>}
 </DisplayContext.Provider>;
}

export function FullscreenButton({ children }: { children?: ReactNode }){
 const {active,busy,toggle}=useContext(DisplayContext);
 return <button type="button" className="fullscreen-button" aria-label={active?'退出全屏':'进入全屏'} aria-pressed={active} disabled={busy} onClick={toggle}>{children ?? (active?'退出全屏':'全屏')}</button>;
}
