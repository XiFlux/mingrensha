import baseline from './generated-characters.json';
import type {CharacterDefinition, CharacterMode, SkillDefinition} from '../../contracts/content';

export const builtinCharacters=baseline.characters as CharacterDefinition[];
export const catalogCharacters:CharacterDefinition[]=structuredClone(builtinCharacters);
const skillLists=new Map(catalogCharacters.map(c=>[c.id,c.skills]));
let etag='',loadedAt=0;
let inFlight:Promise<boolean>|undefined;
let locked=false,pending:CharacterDefinition[]|undefined,activeBase:CharacterDefinition[]|undefined;
export function lockLocalCatalog(value:boolean,mode?:string):void{
 if(value&&!locked){
  activeBase=structuredClone(catalogCharacters);
  if(mode&&mode!=='demo6')installCatalog(activeBase.map(c=>{
   const p=c.modeProfiles?.[`local.${mode}` as CharacterMode];
   return {...c,skills:p?.skills??c.skills,hp:p?.initialHp??c.hp,initialHp:p?.initialHp??c.initialHp,maxHp:p?.maxHp??c.maxHp};
  }));
 }
 locked=value;
 if(!value&&(pending||activeBase)){const next=pending??activeBase!;pending=undefined;activeBase=undefined;installCatalog(next);}
}
export function characterSkills(id:string):SkillDefinition[]{return skillLists.get(id)??[];}
export function installCatalog(characters:CharacterDefinition[]):void{
 if(locked){pending=structuredClone(characters);return;}
 for(const c of characters){const list=skillLists.get(c.id)??[];list.splice(0,list.length,...structuredClone(c.skills??[]));skillLists.set(c.id,list);}
 catalogCharacters.splice(0,catalogCharacters.length,...structuredClone(characters).map(c=>({...c,skills:characterSkills(c.id)})));
}
/** Refresh only at screen boundaries. An active local match retains its definitions. */
export function refreshCatalog(force=false):Promise<boolean>{
 if(inFlight)return inFlight;
 if(!force&&Date.now()-loadedAt<15_000)return Promise.resolve(false);
 inFlight=(async()=>{
  try{
   const response=await fetch('/api/v1/catalog/current',{headers:etag?{'If-None-Match':etag}:{},signal:AbortSignal.timeout(6000)});
   if(response.status===304){loadedAt=Date.now();return false;}
   if(!response.ok)return false;
   const doc=await response.json();
   if(doc.schemaVersion!==1||!Array.isArray(doc.characters)||!doc.characters.length||doc.characters.length>500)return false;
   if(doc.characters.some((c:CharacterDefinition)=>!c.id||!Array.isArray(c.skills)))return false;
   installCatalog(doc.characters);etag=response.headers.get('ETag')??'';loadedAt=Date.now();return true;
  }catch{return false;}finally{inFlight=undefined;}
 })();
 return inFlight;
}
const nativeKey=(s:SkillDefinition)=>s.implementation?.handler??`builtin/${s.id}@1`;
const signature=(skills:SkillDefinition[])=>skills.map(s=>`${s.id}:${nativeKey(s)}:${!!s.derived}`).sort().join('|');
export function localCharacter(id:string,mode='identity5'):CharacterDefinition|undefined{
 const ch=catalogCharacters.find(c=>c.id===id);if(!ch||ch.enabled===false)return undefined;
 const builtin=builtinCharacters.find(c=>c.id===id);
 const profile=ch.modeProfiles?.[`local.${mode}` as CharacterMode]??builtin?.modeProfiles?.[`local.${mode}` as CharacterMode];if(profile?.enabled===false)return undefined;
 const skills=profile?.skills??ch.skills;
 // Existing TS native continuations require the tested character/skill binding.
 if(signature(skills)!==signature(builtin?.skills??[])||skills.some(s=>s.implementation?.type==='template'||nativeKey(s)!==`builtin/${s.id}@1`||Object.keys(s.params??{}).length))return undefined;
 return {...ch,skills,hp:profile?.initialHp??ch.hp,initialHp:profile?.initialHp??ch.initialHp??ch.hp,maxHp:profile?.maxHp??ch.maxHp};
}
