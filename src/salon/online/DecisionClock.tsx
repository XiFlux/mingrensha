import { createContext, useContext, useLayoutEffect, useRef } from 'react';

const names = {draft:'选将',mulligan:'起手牌',play:'出牌',respond:'响应',dying:'救援',discard:'弃牌',pick:'选牌',skill:'技能'};
export interface DecisionClockData {
  id: number;
  actor: number;
  kind: keyof typeof names;
  shared: boolean;
  startedAt: number;
  durationMs: number;
}
export interface ClockView { clock: DecisionClockData; deadline: number }

export const ClockContext=createContext<ClockView|null>(null);
export function SheetClock(){
  const view=useContext(ClockContext);
  return view?<DecisionClock {...view} placement="sheet"/>:null;
}

/** All copies sample the same monotonic deadline, even after a tab was hidden. */
export function DecisionClock({clock,deadline,placement='dock'}: ClockView & {placement?:'dock'|'seat'|'sheet'}) {
  const track = useRef<HTMLSpanElement>(null);
  const ember = useRef<HTMLElement>(null);
  useLayoutEffect(()=>{
    const node=track.current;
    if(!node)return;
    const timing:KeyframeAnimationOptions={duration:clock.durationMs,easing:'linear',fill:'both'};
    const glow=ember.current;
    if(!glow)return;
    const animations=[
      node.animate([{transform:'scaleX(1)'},{transform:'scaleX(0)'}],timing),
      glow.animate([{left:'100%'},{left:'0%'}],timing),
      glow.animate([{color:'#ffe7a4',offset:0},{color:'#ffe7a4',offset:1-5000/clock.durationMs},{color:'#ff8659',offset:1}],timing)
    ];
    function synchronize(){const elapsed=Math.max(0,clock.durationMs-(deadline-performance.now()));for(const a of animations)a.currentTime=elapsed;}
    synchronize();
    document.addEventListener('visibilitychange',synchronize);
    return ()=>{animations.forEach(a=>a.cancel());document.removeEventListener('visibilitychange',synchronize);};
  },[clock.id,clock.durationMs,deadline]);
  return <span className={'decision-wire wire-'+placement} role="timer" aria-live="off"
    aria-label={(clock.shared?'共同':'')+names[clock.kind]+'剩余时间'} data-clock={clock.id} data-owner={clock.actor}>
    <span className="wire-track" aria-hidden="true"><span className="wire-length" ref={track}/><i className="wire-ember" ref={ember}/></span>
  </span>;
}
