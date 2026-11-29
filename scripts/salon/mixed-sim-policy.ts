import type { GameState, Card, SkillPrompt } from '../../src/salon/game/types';
import {aiDecide,aiWuxieChoice,discardNeed,realHand,equipList,wanzunCandidates,reducer,type Action} from '../../src/salon/game/reducer';

/** createGame可能已经等待原本人供楼；模拟接管该既有面板时临时授权actor，提交后归还AI。 */
export function simulationReducer(s:GameState,a:Action):GameState {
 const pr=s.skillPrompt;
 const actor=pr?.type==='choujian'&&a.type.startsWith('CHOUJIAN_')?pr.queue[0]:pr?.type==='buildingpay'&&a.type.startsWith('BUILDING_PAY_')?pr.source:pr?.type==='buildingreward'&&a.type.startsWith('BUILDING_REWARD_')?pr.queue[0]:undefined;
 if(actor===undefined||s.players[actor].isHuman)return reducer(s,a);
 const base={...s,players:s.players.map(p=>p.id===actor?{...p,isHuman:true}:p)},next=reducer(base,a);
 return next===base?s:{...next,players:next.players.map(p=>p.id===actor?{...p,isHuman:false}:p)};
}

/** 测试专用调度：接管 createGame 已经弹给原本人座位的初始面板，后续使用真实 AI。 */
export function simulationActions(s:GameState):Action[]{
 if(s.phase==='over')return [];
 if(s.phase==='resolving')return [{type:'RESOLVE'}];
 if(s.phase==='respond')return [{type:'GIVE_UP'}];
 if(s.phase==='dying')return [{type:'DYING_PASS'}];
 if(s.phase==='discard'){
  const p=s.players[0],need=discardNeed(s,0),cards=realHand(p).filter(c=>p.charId!=='shinji'||!c.ink).slice(0,need);
  return [...s.discardSel.map(cardId=>({type:'TOGGLE_DISCARD',cardId} as Action)),...cards.map(c=>({type:'TOGGLE_DISCARD',cardId:c.id} as Action)),{type:'CONFIRM_DISCARD'}];
 }
 if(s.phase==='pick'&&s.takeRequest){
  const req=s.takeRequest;
  const area=req.handIds.length?'hand':(Object.keys(req.equipment) as (keyof typeof req.equipment)[])[0];
  return area?[{type:'PICK_CARD',requestId:req.id,revision:req.revision,area,slot:0}]:[];
 }
 if(s.phase==='play'){const a=aiDecide(s);return a?[a]:[];}
 const p=s.skillPrompt;if(!p)return [];
 switch(p.type){
  case 'yuxue':return [{type:'YUXUE_TARGET',playerId:p.source},{type:'YUXUE_CONFIRM'}];
  case 'wuxie':return [{type:'WUXIE',use:aiWuxieChoice(s)}];
  case 'lianmou':return [{type:'LIANMOU_OFFER',accept:true}];
  case 'target':return [{type:'SKILL_PASS'}];
  case 'guilu':return [{type:'GUILU',x:0}];
  case 'bingjian':return [p.confirm ? {type:'BINGJIAN_CONFIRM',use:false} : {type:'BINGJIAN_GIVE',cardId:null}];
  case 'huomo':return [{type:'HUOMO_SKIP'}];
  case 'fenggong':return [{type:'FENGGONG_TOGGLE',pick:2},{type:'FENGGONG_TOGGLE',pick:3},{type:'FENGGONG_CONFIRM'}];
  case 'shouxi':return [{type:'SHOUXI',judge:true}];
  case 'jianbonus':return [{type:'JIANBONUS',use:true}];
  case 'jianswap':return [{type:'JIANSWAP',use:false}];
  case 'ciyou':return [p.stage==='choose'?{type:'CIYOU_CHOOSE',end:'top'}:{type:'CIYOU_CONFIRM'}];
  case 'kaige':return [{type:'KAIGE',use:false}];
  case 'chongyan':return [{type:'FLOOD_CONFIRM'}];
  case 'fudi':return [{type:'FUDI_PASS'}];
  case 'duZetu':return [{type:'DU_ZETU',choice:'yanli'}];
  case 'duJiuhu':case 'duYanli':return [{type:'DU_PASS'}];
  case 'qianru':case 'yince':return [{type:'CAI_PASS'}];
  case 'katsuragi':return [{type:'KATSURAGI_PASS'}];
  case 'wanzun':{
   const card=[...realHand(s.players[p.queue[0]]),...equipList(s.players[p.queue[0]])][0];
   return card?[{type:'WANZUN_SELECT',cardId:card.id},{type:'WANZUN_CONFIRM'}]:[{type:'WANZUN_CONFIRM'}];
  }
  case 'wanzunpick':return [...wanzunCandidates(s,p.source).slice(0,2).map(playerId=>({type:'WANZUN_PICK',playerId}as Action)),{type:'WANZUN_GO'}];
  case 'jinfu':return [{type:'JINFU_CANCEL'}];
  case 'choujian':return [{type:'CHOUJIAN_CONFIRM'}];
  case 'buildingpay':return [...(s.players[p.source].buildings??[]).slice(0,p.x).map(c=>({type:'BUILDING_PAY_SELECT',cardId:c.id}as Action)),{type:'BUILDING_PAY_CONFIRM'}];
  case 'buildingreward':return [{type:'BUILDING_REWARD_SELECT',option:1},{type:'BUILDING_REWARD_CONFIRM'}];
 }
}

/** 真实所有权区域；历史飞牌、预览、materials追溯和判定快照不是第二份实体。 */
export function physicalZones(s:GameState):{zone:string;card:Card}[]{
 const out:{zone:string;card:Card}[]=[];
 const add=(zone:string,cards:Card[])=>cards.filter(c=>!c.virtual).forEach(card=>out.push({zone,card}));
 add('deck',s.deck);add('discard',s.discard);add('table',s.table.map(t=>t.card));
 for(const p of s.players){add(`hand:${p.id}`,p.hand);add(`equips:${p.id}`,equipList(p));add(`jian:${p.id}`,p.jian??[]);add(`buildings:${p.id}`,p.buildings??[]);}
 const prompt=(p:SkillPrompt|null|undefined,depth=0)=>{if(!p||depth>10)return;if(p.type==='ciyou'){add(`ciyou:${depth}`,p.cards);prompt(p.resume.skillPrompt,depth+1);}};prompt(s.skillPrompt);
 return out;
}
