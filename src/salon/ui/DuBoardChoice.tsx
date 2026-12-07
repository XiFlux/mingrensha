import { duJiuhuCard, nameOf, type Action, type Usability } from '../game/reducer';
import type { Card, GameState } from '../game/types';

export function duBoardChoice(state:GameState, viewer:number, canAct:boolean, dispatch:(a:Action)=>void) {
  const pr=state.skillPrompt;
  if (!canAct || state.phase !== 'skill' || !pr || !('source' in pr) || pr.source !== viewer ||
      (pr.type !== 'duJiuhu' && pr.type !== 'duYanli' && pr.type !== 'duZetu')) return null;
  const zetu=pr.type==='duZetu';
  const chooseHand=pr.type==='duJiuhu' && pr.choosing;
  const target=zetu ? null : pr.target ?? null;
  const cards=(!zetu && pr.cardId) ? [pr.cardId] : [];
  const targets=!zetu && pr.choosing && (!chooseHand || cards.length) ? pr.targets : [];
  const skip=()=>{ if (!zetu) dispatch({type:'DU_PASS'}); };
  const selectTarget=(id:number)=>{ if(targets.includes(id))dispatch({type:'DU_TARGET',playerId:id}); };
  const selectCard=(id:string)=>{ if(chooseHand)dispatch({type:'DU_CARD',cardId:id}); };
  const cardUsable=(c:Card):Usability=>chooseHand && duJiuhuCard(state,viewer,c) ? {ok:true} : {ok:false,reason:chooseHand?'请选择红色手牌':''};
  let hint:string, actions;
  if(zetu){
    hint='【择途】减1点体力上限重获两技，或保留一技，每次可发动两次。';
    actions=<div className="board-choice-actions" role="group" aria-label="择途">
      <button type="button" className="btn btn-primary" onClick={()=>dispatch({type:'DU_ZETU',choice:'restore'})}>重获两技 · 上限 −1</button>
      <button type="button" className="btn btn-secondary" onClick={()=>dispatch({type:'DU_ZETU',choice:'jiuhu'})}>专精救护</button>
      <button type="button" className="btn btn-secondary" onClick={()=>dispatch({type:'DU_ZETU',choice:'yanli'})}>专精烟利</button>
    </div>;
  } else {
    const jiuhu=pr.type==='duJiuhu', title=jiuhu?'救护':'烟利';
    const twice=state.players[viewer].duDouble===(jiuhu?'jiuhu':'yanli');
    const count=twice?`（第 ${3-pr.remaining} 次）`:'';
    hint=!pr.choosing ? `你可以发动【${title}】${count}，${jiuhu?'弃置一张红色手牌，为一名角色回复 1 点体力':'获得一名未因此次火并受伤的目标的一张牌'}` :
      chooseHand && !cards.length ? '选择一张红色手牌' : target!==null ? `【${title}】${nameOf(state,target)}` :
      jiuhu?'点选要救护的角色':'点选要取牌的角色';
    actions=<div className="board-choice-actions" role="group" aria-label={title}>
      {pr.choosing ? <button type="button" className="btn btn-primary" disabled={target===null} onClick={()=>dispatch({type:'DU_CONFIRM'})}>{jiuhu?'确认救护':'选择牌'}</button> :
        <button type="button" className="btn btn-primary" onClick={()=>dispatch({type:'DU_ACTIVATE'})}>发动</button>}
      <button type="button" className="btn btn-secondary" onClick={skip}>{pr.choosing?'取消':'不发动'}</button>
    </div>;
  }
  return {hint,actions,targets,target,chooseHand,cards,selectTarget,selectCard,cardUsable,skip};
}
