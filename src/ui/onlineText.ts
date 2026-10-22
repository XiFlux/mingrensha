import {ROLES} from '../game/roles';
import type {Role} from '../game/types';
import {CARD_DEFS} from '../game/cards';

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
