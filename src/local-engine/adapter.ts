import {catalogCharacters,catalogGeneration} from '../content/catalog';
import type {CharacterDefinition,SkillDefinition} from '../../contracts/content';
import type {Card,GameConfig,GameState,Player,Role} from '../game/types';
import type {Action,TakeView,Usability} from '../../contracts/local-game';
import {callLocalEngine} from './client';

export type {Action,TakeView,Usability};
export const HUMAN=0;
const snapshots=new WeakSet<object>();
const queries=new WeakMap<object,{generation:number;values:Map<string,unknown>}>();
/** Only React-owned immutable match snapshots are memoized. Test fixtures and
 * draft inputs may be mutated and deliberately never enter this cache. */
export function markLocalSnapshot(state:GameState):void{snapshots.add(state);}
const call=<T,>(method:string,...args:unknown[]):T=>{
 const first=args[0],generation=catalogGeneration();
 if(first&&typeof first==='object'&&snapshots.has(first)&&method!=='reducer'&&method!=='putCardsIntoDeck'){
  let cache=queries.get(first);if(!cache||cache.generation!==generation){cache={generation,values:new Map()};queries.set(first,cache);}
  const key=method+JSON.stringify(args.slice(1));if(cache.values.has(key))return cache.values.get(key) as T;
  const value=callLocalEngine<T>(method,args,catalogCharacters,generation);cache.values.set(key,value);return value;
 }
 return callLocalEngine<T>(method,args,catalogCharacters,generation);
};

export function createGame(config?:GameConfig):GameState{
 const debug=typeof location==='undefined'?new URLSearchParams():new URLSearchParams(location.search);
 const actual=config?{...config,lpTurns:Number(debug.get('lpturns'))||0,handDemo:Number(debug.get('handdemo'))||0,inkDemo:!!debug.get('inkdemo'),equipDemo:!!debug.get('equipdemo')}:undefined;
 return call<GameState>('createGame',...(actual?[actual]:[]));
}
export function reducer(state:GameState,action:Action):GameState{
 return reuseUnchanged(state,call<GameState>('reducer',state,action));
}
/** Go's JSON bridge recreates every object. Preserve unchanged snapshot branches
 * so React does not replay old hurt/aim/log effects when only selection changes.
 * Only the freshly decoded next snapshot is modified; previous states stay intact. */
function reuseUnchanged<T>(previous:T,next:T):T{
 if(previous===next)return previous;
 if(!previous||!next||typeof previous!=='object'||typeof next!=='object'||Array.isArray(previous)!==Array.isArray(next))return next;
 const before=previous as Record<string,unknown>,after=next as Record<string,unknown>;
 const keys=Object.keys(after);let same=keys.length===Object.keys(before).length;
 for(const key of keys){
  if(!Object.prototype.hasOwnProperty.call(before,key)){same=false;continue;}
  after[key]=reuseUnchanged(before[key],after[key]);
  if(after[key]!==before[key])same=false;
 }
 return same?previous:next;
}
export const aiDecide=(s:GameState)=>call<Action|null>('aiDecide',s);
export const nameOf=(s:GameState,pid:number)=>call<string>('nameOf',s,pid);
export const distance=(s:GameState,a:number,b:number)=>call<number>('distance',s,a,b);
export const attackRange=(s:GameState,pid:number)=>call<number>('attackRange',s,pid);
export const shaLimit=(s:GameState,pid=s.turn)=>call<number>('shaLimit',s,pid);
export const handLimit=(s:GameState,pid=s.turn)=>call<number>('handLimit',s,pid);
export const discardNeed=(s:GameState,pid=s.turn)=>call<number>('discardNeed',s,pid);
export const cardCount=(p:Player)=>call<number>('cardCount',p);
export const realHand=(p:Player)=>call<Card[]>('realHand',p);
export const equipList=(p:Player)=>call<Card[]>('equipList',p);
export const legalTargets=(s:GameState,pid:number,c:Card|null)=>call<number[]>('legalTargets',s,pid,c);
export const maxTargets=(s:GameState,pid:number,c:Card)=>call<number>('maxTargets',s,pid,c);
export const aoeTargets=(s:GameState,pid:number,kind:'nanman'|'wanjian')=>call<number[]>('aoeTargets',s,pid,kind);
export const cardUsability=(s:GameState,pid:number,c:Card)=>call<Usability>('cardUsability',s,pid,c);
export const anliuUsability=(s:GameState,pid:number)=>call<Usability>('anliuUsability',s,pid);
export const selectedCard=(s:GameState)=>call<Card|null>('selectedCard',s);
export const playButtonState=(s:GameState)=>call<Usability>('playButtonState',s);
export const taoNeeded=(s:GameState)=>call<number>('taoNeeded',s);
export const dyingAsker=(s:GameState)=>call<number|null>('dyingAsker',s);
export const predictDamage=(s:GameState,target:number,source:number,base:number,bySha:boolean)=>call<{amount:number;uncertain:boolean}>('predictDamage',s,target,source,base,bySha);
export const takeView=(s:GameState)=>call<TakeView|null>('takeView',s);
export function putCardsIntoDeck(s:GameState,entries:{playerId:number;cardId:string}[],end:'top'|'bottom'='bottom'):GameState{
 return reuseUnchanged(s,call<GameState>('putCardsIntoDeck',s,entries,end));
}
export const ciyouRecipients=(s:GameState,source:number)=>call<number[]>('ciyouRecipients',s,source);
export const wanzunUsability=(s:GameState,pid:number)=>call<Usability>('wanzunUsability',s,pid);
export const weianLevel=(s:GameState,pid:number,source:number)=>call<0|1|2>('weianLevel',s,pid,source);
export const huidiUsability=(s:GameState,pid:number)=>call<Usability>('huidiUsability',s,pid);
export const skillTargetOptions=(s:GameState)=>call<number[]>('skillTargetOptions',s);
export const guiluActive=(s:GameState,pid:number)=>call<boolean>('guiluActive',s,pid);
export const inkHidden=(s:GameState,pid:number,c:Card)=>call<boolean>('inkHidden',s,pid,c);
export const huomoUsability=(s:GameState,pid:number)=>call<Usability>('huomoUsability',s,pid);
export const huomoTakeable=(s:GameState,source:number,target:number)=>call<Card[]>('huomoTakeable',s,source,target);
export const huomoPool=(s:GameState,source:number,target:number)=>call<Card[]>('huomoPool',s,source,target);
export const bangzhuUsability=(s:GameState,pid:number)=>call<Usability>('bangzhuUsability',s,pid);
export const fudiTargets=(s:GameState,pid:number)=>call<number[]>('fudiTargets',s,pid);
export const zhijianUsability=(s:GameState,pid:number)=>call<Usability>('zhijianUsability',s,pid);
export const zhijianTargets=(s:GameState,pid:number)=>call<number[]>('zhijianTargets',s,pid);
export const chujianFroms=(s:GameState)=>call<number[]>('chujianFroms',s);
export const chujianTargets=(s:GameState,pid:number,from:number)=>call<number[]>('chujianTargets',s,pid,from);
export const chujianUsability=(s:GameState,pid:number)=>call<Usability>('chujianUsability',s,pid);
export const rollIdentity=(seed:number)=>call<{roles:Role[];rng:number}>('rollIdentity',seed);
export const candidates=(pool:string[],exclude:string[],k:number,seed:number)=>call<string[]>('candidates',pool,exclude,k,seed);
export const localCurrentSkills=(s:GameState,pid:number)=>call<SkillDefinition[]>('currentSkills',s,pid);
export const localCurrentForm=(s:GameState,pid:number)=>call<string>('currentForm',s,pid);
export const localSeatPresentation=(s:GameState,pid:number)=>call<{own:SkillDefinition[];derived:SkillDefinition[];form:boolean|'success'|'fail'}>('seatPresentation',s,pid);
export const hasLocalSkill=(s:GameState,pid:number,key:string)=>call<boolean>('hasSkill',s,pid,key);
export const localCharacterDefinition=(id:string,mode:string)=>call<CharacterDefinition>('resolveCharacter',id,mode);
export const localModePool=(mode:string)=>call<string[]>('modePool',mode);
export const localCall=call;
