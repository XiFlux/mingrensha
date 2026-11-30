import {useEffect,useRef,useState} from 'react';
import type {OnlineSkill,RoomEvent,RoomView} from '../../contracts/room';
import {screenAnchors} from '../scene/TableScene';
import {CardFace} from './CardFace';
import {AimBeam,type AimGeom} from './AimBeam';
import {skillsOf} from '../game/skills';
import {SkillCutinLayer,type Cutin,cutinDuration} from './SkillCutin';
type Point={x:number;y:number};
type Effect={event:RoomEvent;from:Point;to:Point;key:string;beam?:AimGeom;label?:string};
const center=(seat:number):Point=>{const rect=document.querySelector(`[data-online-seat="${seat}"] .online-seat`)?.getBoundingClientRect();return rect?{x:rect.x+rect.width/2,y:rect.y+rect.height/2}:{x:innerWidth/2,y:innerHeight/2};};
const builtinName=(id:string)=>/^builtin\/([^@]+)@\d+$/.exec(id)?.[1] ?? id;
function boundAbility(skills: OnlineSkill[], key: string) {
 return skills.find(skill=>skill.id===key) ?? skills.find(skill=>builtinName(skill.implementation?.handler??skill.id)===key);
}
/** Uses absolute server seats and the viewer's DOM anchors; no local-player-only origin. */
export function OnlineEffects({view,reduced,initialSeq}:{view:RoomView;reduced:boolean;initialSeq:number}){
 const seen=useRef(initialSeq),timers=useRef<ReturnType<typeof setTimeout>[]>([]),[effects,setEffects]=useState<Effect[]>([]);
 const [cutin,setCutin]=useState<Cutin|null>(null);
 useEffect(()=>{if(!cutin)return;const t=setTimeout(()=>setCutin(null),cutinDuration(cutin));return()=>clearTimeout(t);},[cutin]);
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
    if(event.kind==='skill'){
     const member=view.members.find(p=>p.seat===event.actor),character=view.characters.find(c=>c.id===member?.charId),key=event.skill??'';
     const eventName=builtinName(key);
     const abilityKey=eventName.startsWith('chaocuo-')?'chaocuo':eventName;
     const boundSkill=boundAbility(member?.activeSkills??[],abilityKey) ?? boundAbility(character?.skills??[],abilityKey) ?? (member?boundAbility(skillsOf(member.charId),abilityKey):undefined);
     const effectKey=boundSkill?boundSkill.id+eventName.slice(abilityKey.length):key;
     const effect=character?.presentation?.effects?.[effectKey]??character?.presentation?.effects?.[key]??({'chaocuo-success':{preset:'transform'},'chaocuo-fail':{preset:'transform'}} as Record<string,{preset:string;asset?:string;durationMs?:number}>)[eventName];
     const handler=builtinName(boundSkill?.implementation?.handler??abilityKey);
     const portraitOnly=/觉醒|限定/.test(boundSkill?.tag??'') || ['huidi','fenggong','xiongbo'].includes(handler);
     if(!portraitOnly&&member&&character&&effect&&['wave','petals','transform','form-change'].includes(effect.preset)){
      const skill=boundSkill;
      const condition=key==='chaocuo-success'?'mission_success':key==='chaocuo-fail'?'mission_fail':null;
      const configured=Object.values(character.presentation?.forms??{}).find(f=>f.condition===condition);
      const legacy=character.forms?.[key==='chaocuo-success'?'success':key==='chaocuo-fail'?'fail':''];
      const after=configured??(legacy?.portrait?legacy:member.currentForm);
      setCutin({key:event.seq,kind:key,charId:member.charId,presentation:{...effect,title:skill?.name??key,tag:key==='chaocuo-success'?'任务成功':key==='chaocuo-fail'?'任务失败':skill?.tag??'角色技能',before:{name:character.name,portrait:character.portrait},after:after?.portrait?{name:after.name??character.name,portrait:after.portrait}:undefined,focus:character.focus}});
     }
     const at=center(event.actor);
     const label=eventName.startsWith('chaocuo-')?`${boundSkill?.name??'朝措'} · ${eventName.endsWith('success')?'任务成功':'任务失败'}`:boundSkill?.name??({'vest':'防弹衣','shinjibag':'墨水书包','huobi':'活笔','huidi':'毁堤','fenggong':'逢共','xiongbo':'雄㚖'}[handler]??eventName);
     additions.push({event,from:at,to:at,key:String(event.seq),label});
     continue;
    }
    const origin=center(event.actor),destinations=event.targets?.length?event.targets:[event.actor];
    if(event.kind==='aim')destinations.filter(t=>t!==event.actor).forEach((t,i)=>{const to=center(t);additions.push({event:{...event,targets:[t]},from:origin,to,key:`${event.seq}-${t}`,beam:{x1:origin.x,y1:origin.y,x2:to.x,y2:to.y,key:event.seq*5+t,delay:i*100}});});
    else if(['draw','discard','put-deck','transfer','public-transfer','reveal'].includes(event.kind)){
     const from=event.kind==='draw'||event.kind==='reveal'?screenAnchors.deck:origin;
     const to=event.kind==='discard'?screenAnchors.discard:event.kind==='put-deck'?screenAnchors.deck:event.kind==='reveal'?{x:innerWidth*.48,y:innerHeight*.45}:center(destinations[0]);
     for(let i=0;i<Math.min(event.count??1,6);i++)additions.push({event,from:{...from},to:{...to},key:`${event.seq}-${i}`});
    }else if(['hurt','heal','death'].includes(event.kind)){
     const at=center(event.kind==='death'?event.actor:destinations[0]);
     const label=event.kind==='hurt'?`−${event.count}`:event.kind==='heal'?`+${event.count}`:'阵亡';
     additions.push({event,from:at,to:at,key:`${event.seq}`,label});
    }
   }
   setEffects(xs=>[...xs,...additions].slice(-70));
   const cleanup=setTimeout(()=>{const ids=new Set(additions.map(e=>e.key));setEffects(xs=>xs.filter(e=>!ids.has(e.key)));timers.current=timers.current.filter(t=>t!==cleanup);},2600);timers.current.push(cleanup);
  };render();
 },[view.eventSeq,reduced,initialSeq]);
 return <><div className="online-fx-layer" aria-hidden>{effects.map(f=><div key={f.key} data-online-fx={f.event.kind} data-source-seat={f.event.actor} data-target-seat={f.event.targets?.[0]??f.event.actor} data-from-x={f.from.x} data-from-y={f.from.y} data-to-x={f.to.x} data-to-y={f.to.y}>{f.beam?<AimBeam g={f.beam}/>:f.label?<span className={`online-fx-label fx-${f.event.kind}`} style={{left:f.to.x,top:f.to.y}}>{f.label}</span>:<span className="online-flying-card" style={{left:f.from.x,top:f.from.y,['--move-x' as string]:`${f.to.x-f.from.x}px`,['--move-y' as string]:`${f.to.y-f.from.y}px`}}>{f.event.card?<CardFace card={f.event.card} appearance={view.cardFaces[f.event.card.kind]}/>:<span className="card-back2d"/>}</span>}</div>)}</div><SkillCutinLayer cutin={reduced?null:cutin}/></>;
}
