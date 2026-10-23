import {useEffect,useRef,useState} from 'react';
import type {GameState} from '../game/types';
import type {Cutin,CutinPresentation} from '../ui/SkillCutin';
import {CUTIN_MS} from '../ui/skillTimeline';
import {playSfx} from '../audio/sfx';
import {localCall} from './adapter';

/** Observe Go's committed flags while retaining the original animation and
 * browser pause boundaries. Package aliases resolve their own effect keys. */
export function useLocalSkillCutin(state:GameState,reduced:boolean):Cutin|null{
 const seen=useRef(new Map<number,{awakened:boolean;huidi:boolean;mission:string}>());
 const [cutin,setCutin]=useState<Cutin|null>(null);
 useEffect(()=>{
  let found:Cutin|null=null,source=-1;
  const ask=state.phase==='skill'&&state.skillPrompt?.type==='fenggong'?state.skillPrompt.source:null;
  for(const p of state.players){
   const prev=seen.current.get(p.id)??{awakened:false,huidi:false,mission:'pending'};
   const now={awakened:prev.awakened||!!p.lp?.awakened||ask===p.id,huidi:!!p.huidiUsed,mission:p.wjw?.mission??'pending'};
   let kind='';if(!found&&prev.mission==='pending'&&now.mission!=='pending')kind=now.mission==='success'?'chaocuo-success':'chaocuo-fail';
   if(!found&&!kind&&!prev.awakened&&now.awakened)kind='fenggong';
   if(!found&&!kind&&!prev.huidi&&now.huidi)kind='huidi';
   if(kind){found={key:Date.now(),kind,charId:p.charId};source=p.id;}seen.current.set(p.id,now);
  }
  if(found&&!reduced){
   const presentation=localCall<CutinPresentation|null>('effectPresentation',state,source,found.kind);
   if(presentation)found={...found,presentation};setCutin(found);playSfx(found.kind==='huidi'?'huidi':'fenggong');
  }else if(found)playSfx('skill');
 },[state.players,state.phase,state.skillPrompt,reduced]);
 useEffect(()=>{if(!cutin)return;if(reduced){setCutin(null);return;}const t=window.setTimeout(()=>setCutin(null),CUTIN_MS);return()=>window.clearTimeout(t);},[cutin,reduced]);
 return cutin;
}
