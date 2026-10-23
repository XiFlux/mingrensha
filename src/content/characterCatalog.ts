import type {SeatPos} from '../game/types';
import type {CharacterDefinition} from '../../contracts/content';
import {builtinCharacters,catalogCharacters,catalogGeneration,localCharacter} from './catalog';
import {callLocalEngine,localEngineReady} from '../local-engine/client';

export type Faction=string;
export type CharacterDef=Omit<CharacterDefinition,'tone'|'forms'>&{tone:[string,string];forms?:Record<string,{name?:string;portrait:string}>};
export const CHARACTERS=catalogCharacters as CharacterDef[];
export const DEMO_CHARS=['du','huang','zhang','hudie','ruan','zhou'];
export const SEAT_ORDER:SeatPos[]=['self','right','topRight','top','topLeft','left'];
export const SEAT_LABEL=['一号位','二号位','三号位','四号位','五号位','六号位'];
export function charOf(id:string):CharacterDef{
 const c=CHARACTERS.find(c=>c.id===id)??builtinCharacters.find(c=>c.id===id);
 if(!c)throw new Error(`角色不存在：${id}`);return c as CharacterDef;
}
export type Form=boolean|'success'|'fail';
export function displayOf(charId:string,form:Form=false):{name:string;portrait:string}{
 const c=charOf(charId),condition=form===true?'awakened':form==='success'?'mission_success':form==='fail'?'mission_fail':'';
 const configured=Object.values(c.presentation?.forms??{}).find(f=>f.condition===condition);
 if(configured)return {name:configured.name||c.name,portrait:configured.portrait};
 if(form===true&&c.awakenedName)return {name:c.awakenedName,portrait:c.awakenedPortrait??c.portrait};
 if((form==='success'||form==='fail')&&c.forms?.[form])return {name:c.forms[form].name??c.name,portrait:c.forms[form].portrait};
 return {name:c.name,portrait:c.portrait};
}
export function formOf(p:{lp?:{awakened:boolean};wjw?:{mission:'pending'|'success'|'fail'}}):Form{
 if(p.lp?.awakened)return true;if(p.wjw&&p.wjw.mission!=='pending')return p.wjw.mission;return false;
}
export function startingHealth(id:string,commander=false,mode='identity5'):{hp:number;maxHp:number}{
 if(localEngineReady())return callLocalEngine<{hp:number;maxHp:number}>('startingHealth',[id,commander,mode],catalogCharacters,catalogGeneration());
 const ch=localCharacter(id,mode)??charOf(id),bonus=commander?1:0;
 return {hp:(ch.initialHp??ch.hp??ch.maxHp??4)+bonus,maxHp:(ch.maxHp??4)+bonus};
}
