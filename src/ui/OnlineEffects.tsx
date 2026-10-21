import {useEffect,useRef,useState} from 'react';
import type {RoomEvent,RoomView} from '../../contracts/room';
import {screenAnchors} from '../scene/TableScene';
import {CardFace} from './CardFace';
import {AimBeam,type AimGeom} from './AimBeam';
import {skillsOf} from '../game/skills';
import {SkillCutinLayer,type Cutin,CUTIN_MS} from './SkillCutin';
type Point={x:number;y:number};
type Effect={event:RoomEvent;from:Point;to:Point;key:string;beam?:AimGeom;label?:string};
const center=(seat:number):Point=>{const rect=document.querySelector(`[data-online-seat="${seat}"] .online-seat`)?.getBoundingClientRect();return rect?{x:rect.x+rect.width/2,y:rect.y+rect.height/2}:{x:innerWidth/2,y:innerHeight/2};};
/** Uses absolute server seats and the viewer's DOM anchors; no local-player-only origin. */
export function OnlineEffects({view,reduced,initialSeq}:{view:RoomView;reduced:boolean;initialSeq:number}){
 const seen=useRef(initialSeq),timers=useRef<ReturnType<typeof setTimeout>[]>([]),[effects,setEffects]=useState<Effect[]>([]);
 const [cutin,setCutin]=useState<Cutin|null>(null);
 useEffect(()=>{if(!cutin)return;const t=setTimeout(()=>setCutin(null),CUTIN_MS);return()=>clearTimeout(t);},[cutin]);
 useEffect(()=>()=>{timers.current.forEach(clearTimeout);timers.current=[];seen.current=initialSeq;},[]);
 useEffect(()=>{
  seen.current=Math.max(seen.current,initialSeq);
  const fresh=(view.events??[]).filter(e=>e.seq>seen.current);seen.current=Math.max(seen.current,view.eventSeq);
  if(reduced||!fresh.length)return;
  const started=performance.now();
  const render=()=>{
   if(screenAnchors.deck.x===0&&performance.now()-started<2500){const t=setTimeout(()=>{timers.current=timers.current.filter(x=>x!==t);render();},40);timers.current.push(t);return;}
   const additions:Effect[]=[];
   for(const event of fresh){
    if(event.kind==='skill'&&['huidi','fenggong','chaocuo-success','chaocuo-fail'].includes(event.skill??'')){
     const member=view.members.find(p=>p.seat===event.actor);
     if(member&&['jiang','lanping','wangjw'].includes(member.charId))setCutin({key:event.seq,kind:event.skill as Cutin['kind'],charId:member.charId});
    }
    const origin=center(event.actor),destinations=event.targets?.length?event.targets:[event.actor];
    if(event.kind==='aim')destinations.filter(t=>t!==event.actor).forEach((t,i)=>{const to=center(t);additions.push({event:{...event,targets:[t]},from:origin,to,key:`${event.seq}-${t}`,beam:{x1:origin.x,y1:origin.y,x2:to.x,y2:to.y,key:event.seq*5+t,delay:i*100}});});
    else if(['draw','discard','put-deck','transfer','public-transfer','reveal'].includes(event.kind)){
     const from=event.kind==='draw'||event.kind==='reveal'?screenAnchors.deck:origin;
     const to=event.kind==='discard'?screenAnchors.discard:event.kind==='put-deck'?screenAnchors.deck:event.kind==='reveal'?{x:innerWidth*.48,y:innerHeight*.45}:center(destinations[0]);
     for(let i=0;i<Math.min(event.count??1,6);i++)additions.push({event,from:{...from},to:{...to},key:`${event.seq}-${i}`});
    }else if(['hurt','heal','death','skill'].includes(event.kind)){
     const at=center(['hurt','heal'].includes(event.kind)?destinations[0]:event.actor),skill=view.characters.flatMap(c=>c.skills??[]).find(s=>s.id===event.skill)??view.members.flatMap(p=>skillsOf(p.charId)).find(s=>s.id===event.skill);
     const label=event.kind==='hurt'?`−${event.count}`:event.kind==='heal'?`+${event.count}`:event.kind==='death'?'阵亡':event.skill?.startsWith('chaocuo-')?`朝措 · ${event.skill.endsWith('success')?'任务成功':'任务失败'}`:skill?.name??({'vest':'防弹衣','shinjibag':'墨水书包','huobi':'活笔'}[event.skill??'']??event.skill);
     additions.push({event,from:at,to:at,key:`${event.seq}`,label});
    }
   }
   setEffects(xs=>[...xs,...additions].slice(-70));
   const cleanup=setTimeout(()=>{const ids=new Set(additions.map(e=>e.key));setEffects(xs=>xs.filter(e=>!ids.has(e.key)));timers.current=timers.current.filter(t=>t!==cleanup);},2600);timers.current.push(cleanup);
  };render();
 },[view.eventSeq,reduced,initialSeq]);
 return <><div className="online-fx-layer" aria-hidden>{effects.map(f=><div key={f.key} data-online-fx={f.event.kind} data-source-seat={f.event.actor} data-target-seat={f.event.targets?.[0]??f.event.actor} data-from-x={f.from.x} data-from-y={f.from.y} data-to-x={f.to.x} data-to-y={f.to.y}>{f.beam?<AimBeam g={f.beam}/>:f.label?<span className={`online-fx-label fx-${f.event.kind}`} style={{left:f.to.x,top:f.to.y}}>{f.label}</span>:<span className="online-flying-card" style={{left:f.from.x,top:f.from.y,['--move-x' as string]:`${f.to.x-f.from.x}px`,['--move-y' as string]:`${f.to.y-f.from.y}px`}}>{f.event.card?<CardFace card={f.event.card} appearance={view.cardFaces[f.event.card.kind]}/>:<span className="card-back2d"/>}</span>}</div>)}</div><SkillCutinLayer cutin={reduced?null:cutin}/></>;
}
