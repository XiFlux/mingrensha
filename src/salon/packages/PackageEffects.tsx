import { useLayoutEffect, useEffect, useRef, useState, type CSSProperties } from 'react';
import { chosenSkin, packageCharacter, type PackageEffect } from './catalog';
import type { GameState, Player } from '../game/types';
import { UiIcon } from '../ui/UiIcon';
import { formOf } from '../game/characters';
import { screenAnchors } from '../scene/transferAnchors';
import { elementCenter,seatCenter } from '../ui/boardTiming';

export function boundEffect(player:Player|undefined,event:string) {
  if(!player)return;
  const c=packageCharacter(player.charId);
  const binding=c?.presentation?.effects?.[event]??c?.presentation?.effects?.['skill.'+event];
  if(!c||!binding)return;
  const skin=chosenSkin(c);
  return {...binding,asset:skin?.effects?.[event]??binding.asset};
}
type Occurrence={key:string;pid:number;effect:PackageEffect;text:string;until:number};
const point=(pid:number,anchor?:string)=>{
  if(anchor==='deck'||anchor==='discard')return screenAnchors[anchor];
  const selector=anchor==='armor'?'.armor-points':anchor==='mark'?'.seat-token':null;
  return (selector&&elementCenter(document.querySelector(`[data-pid="${pid}"] ${selector}`))) || seatCenter(pid);
};
function Badge({item,reduce}:{item:Occurrence;reduce:boolean}){
  const {effect,pid,text}=item, [broken,setBroken]=useState(false);
  const a=point(pid,effect.anchor);if(!a)return null;
  const b=point(pid,effect.toAnchor??effect.anchor)??a;
  const preset=['wave','petals','transform','form-change','image'].includes(effect.preset)?effect.preset:'icon';
  const animate=!reduce&&preset!=='icon';
  const style={left:a.x,top:a.y,'--fx-dx':(b.x-a.x)+'px','--fx-dy':(b.y-a.y)+'px','--fx-time':(effect.durationMs??650)+'ms'} as CSSProperties;
  return <div aria-hidden="true" className={'pkg-effect '+(animate?'fx-'+preset:'fx-icon')} style={style} data-package-cue={effect.preset}>
    {effect.asset&&!broken?<img alt="" src={effect.asset} onError={()=>setBroken(true)}/>:<b>{effect.fallback==='icon'?<UiIcon name="flag" size={22}/>:effect.fallback||text}</b>}
  </div>;
}
export function PackageEffects({state,reduce,connected}:{state:GameState;reduce:boolean;connected:boolean}) {
  const before=useRef<GameState|null>(null);
  const [live,setLive]=useState<Occurrence[]>([]);
  useLayoutEffect(()=>{
    const old=before.current;
    before.current=connected?state:null;
    if(!old || !connected){if(!connected)setLive([]);return;}
    const last=old.boardCues?.[old.boardCues.length-1]?.id??0;
    const now=performance.now(),next:Occurrence[]=[];
    const add=(pid:number,event:string,key:string,native?:string)=>{
      const actor=state.players[pid],effect=boundEffect(actor,event);
      if(!effect || (native && effect.preset===native) || (!reduce && event==='yanbao' && effect.preset==='ember-seal'))return;
      const name=packageCharacter(actor.charId)?.skills?.find(s=>s.id===event)?.name??actor.charId;
      next.push({key,pid,effect,text:name,until:now+(reduce?500:Math.min(10000,Math.max(180,effect.durationMs??650)))});
    };
    for(const cue of state.boardCues??[]){
      if(cue.id<=last || cue.kind==='skill-voice'||cue.kind==='trick')continue;
      const event=cue.kind==='skill-activation'?cue.skill:cue.kind;
      add(cue.pid,event,'cue-'+cue.id,cue.kind==='skill-activation'?undefined:cue.kind);
    }
    for(const player of state.players){
      const was=old.players[player.id];if(!was)continue;
      const key=state.turnSerial+'-'+player.id;
      if(was.alive&&!player.alive&&!state.boardCues?.some(c=>c.id>last && c.kind==='death'&&c.pid===player.id))add(player.id,'death','death-'+key);
      if(was!==player&&boundEffect(player,'form-change')&&formOf(was)!==formOf(player))add(player.id,'form-change','form-'+key+'-'+String(formOf(player)));
    }
    if(next.length)setLive(v=>[...v.filter(x=>x.until>now),...next]);
  },[state,connected,reduce]);
  useEffect(()=>{
    if(!live.length)return;
    const delay=Math.min(...live.map(i=>i.until))-performance.now();
    const timer=window.setTimeout(()=>setLive(items=>items.filter(i=>i.until>performance.now())),Math.max(1,delay+2));
    return ()=>clearTimeout(timer);
  },[live]);
  return <>{live.map(item=><Badge key={item.key} item={item} reduce={reduce}/>)}</>;
}
