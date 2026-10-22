import {ROLES} from '../game/roles';
import type {Role} from '../game/types';
import {CARD_DEFS} from '../game/cards';
import type {RoomView} from '../../contracts/room';

export function onlinePhaseText(view:RoomView,seat:number):string|null{
 if(view.status!=='playing'||!view.members.find(p=>p.seat===seat)?.alive)return null;
 const d=view.decision;
 if(d?.kind==='save'&&d.target===seat)return '濒死';
 const responder=d?.responder??view.prompt?.responder;
 if(responder===seat)return !d||d.kind==='response'||d.kind==='save'?'响应中':'技能中';
 if(view.turn!==seat)return null;
 return d||view.prompt?'结算中':view.discarding?'弃牌中':'出牌中';
}

export const onlineRole=(role?:string):Role|'hidden'=>role&&Object.prototype.hasOwnProperty.call(ROLES,role)?role as Role:'hidden';
export const onlineRoleName=(role?:string)=>{const key=onlineRole(role);return key==='hidden'?'身份隐藏':ROLES[key].name;};
export const onlineResultName=(result:string)=>result==='commander'?'司令与参谋获胜':result==='rebel'?'叛徒获胜':result==='agent'?'特务获胜':result==='draw'?'平局':'对局结束';

/** Older saved rooms contain behavior IDs in these fixed system phrases.
 * Match only the phrase's value, so nicknames such as "rebel" remain intact. */
export function onlineLogText(line:string){
 return line.replace(/(阵亡，身份[：:]\s*)(commander|staff|agent|rebel)(?=$|[；;。])/g,(_,prefix:string,role:string)=>prefix+onlineRoleName(role))
  .replace(/(对局结束[：:]\s*)(commander|agent|rebel|draw)(?=$|[；;。])/g,(_,prefix:string,result:string)=>prefix+onlineResultName(result))
  .replace(/((?:使用了|打出了)\s*)([a-z]+)(?=$|[；;。])/g,(text,prefix:string,kind:string)=>Object.prototype.hasOwnProperty.call(CARD_DEFS,kind)?prefix+CARD_DEFS[kind as keyof typeof CARD_DEFS].name:text);
}
