import {SheetClock} from '../online/DecisionClock';
import '../styles/card-choice-panel.css';
import {CARD_DEFS} from '../game/cards';
import {humanId,equipList,handLimitBreakdown,inkHidden,nameOf,type Action} from '../game/reducer';
import type {GameState,Card} from '../game/types';
import {Blueprint,SkillPlate} from './SkillStudio';
import {buildingThreshold} from '../game/reducer';
import {CardFace} from './CardFace';
import {useEffect,useRef} from 'react';
import {HandLimitInfo} from './HandLimitInfo';

/** 供楼、强制支付与领奖各自保留规则窗口；浏览楼不发起这些动作。 */
export function XuSkillPanel({state,dispatch}:{state:GameState;dispatch:(action:Action)=>void}){
 const HUMAN = humanId(state);
 const pr=state.skillPrompt,human=state.players[HUMAN];
 const panel=useRef<HTMLElement>(null);
 const supply=state.phase==='skill'&&pr?.type==='choujian'&&pr.queue[0]===HUMAN;
 const pay=state.phase==='skill'&&pr?.type==='buildingpay'&&pr.source===HUMAN;
 const reward=state.phase==='skill'&&pr?.type==='buildingreward'&&pr.queue[0]===HUMAN;
 const active=supply||pay||reward;
 useEffect(()=>{if(active)panel.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();},[active,pr?.type]);
 if(!active||!pr)return null;
 const limits=handLimitBreakdown(state,HUMAN);
 const rewarded=handLimitBreakdown({...state,players:state.players.map(p=>p.id===HUMAN?{...p,permanentHandLimitBonus:(p.permanentHandLimitBonus??0)+2}:p)},HUMAN);
 const cardButton=(c:Card,index:number,selected:boolean,onClick:()=>void,source:string)=>{
  const concealed=source!=='装备'&&inkHidden(state,HUMAN,c);
  return <button key={c.id} type="button" className="xu-choice-card" aria-pressed={selected} aria-label={`${source} ${index+1}：${concealed?'墨水牌，看不清':CARD_DEFS[c.kind].name}`} onClick={onClick}>
   {concealed?<div className="card-face card-ink-hidden"><b>墨</b></div>:<CardFace card={c}/>}
  </button>;
 };
 return <div className="revision-skill-scrim xu-skill-scrim"><section ref={panel} className={`revision-skill-panel xu-skill-panel skill-workbench${supply||pay?' card-choice-panel':''}`} role="dialog" aria-modal="true" aria-label={supply?'筹建 · 出牌阶段开始供楼':pay?'筹建 · 结束阶段支付':'筹建 · 选择一项奖励'} onKeyDown={e=>{
  if(e.key!=='Tab')return;const buttons=[...panel.current!.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')],i=buttons.indexOf(document.activeElement as HTMLButtonElement);
  if(e.shiftKey&&i<=0){e.preventDefault();buttons[buttons.length-1]?.focus();}else if(!e.shiftKey&&i===buttons.length-1){e.preventDefault();buttons[0]?.focus();}
 }}>
  <SheetClock/>
  <SkillPlate character="xujiayin" title={pay&&pr.type==='buildingpay'?`筹建 · 弃置 ${pr.x} 张楼`:reward?'筹建 · 分红':'筹建'}
    note={supply?'可供任意张手牌或装备，空选即跳过。':pay?'点选要支付的楼层。':`${nameOf(state,HUMAN)} · 选一项奖励`}>
    <Blueprint count={state.players[pr.source].buildings?.length??0} goal={buildingThreshold(state)} delta={pr.type==='choujian'?pr.selectedIds.length:pr.type==='buildingpay'?-pr.selectedIds.length:0}/>
  </SkillPlate>
  {supply&&pr.type==='choujian'?<>
   <div className="xu-supply-zones">{(['hand','equip'] as const).map(zone=>{const cards=zone==='hand'?human.hand.filter(c=>!c.virtual):equipList(human);return cards.length ? <section key={zone}><h3>{zone==='hand'?'手牌区':'装备区'}</h3><div className="xu-choice-cards">{cards.map((c,i)=>cardButton(c,i,pr.selectedIds.includes(c.id),()=>dispatch({type:'CHOUJIAN_SELECT',cardId:c.id}),zone==='hand'?'手牌':'装备'))}</div></section> : null;})}</div>
   <footer>{!!pr.selectedIds.length&&<button type="button" className="btn btn-secondary" onClick={()=>pr.selectedIds.forEach(cardId=>dispatch({type:'CHOUJIAN_SELECT',cardId}))}>清空选择</button>}<button type="button" className="btn btn-primary" onClick={()=>dispatch({type:'CHOUJIAN_CONFIRM'})}>确认</button></footer>
  </>:pay&&pr.type==='buildingpay'?<>
   <div className="xu-choice-cards">{(human.buildings??[]).map((c,i)=>cardButton(c,i,pr.selectedIds.includes(c.id),()=>dispatch({type:'BUILDING_PAY_SELECT',cardId:c.id}),'楼'))}</div>
   <footer><button className="btn btn-primary" type="button" disabled={pr.selectedIds.length!==pr.x} onClick={()=>dispatch({type:'BUILDING_PAY_CONFIRM'})}>确认弃置 {pr.x} 张楼</button></footer>
  </>:reward&&pr.type==='buildingreward'?<>
   <HandLimitInfo info={limits}/>
   <div className="xu-reward-options">{([
    {id:1,title:'摸两张牌',text:'从牌堆摸2张牌。'},
    {id:2,title:'回复1点体力',text:`实际回复 ${Math.max(0,Math.min(1,human.maxHp-human.hp))} 点：${human.hp}/${human.maxHp} → ${Math.min(human.maxHp,human.hp+1)}/${human.maxHp}${human.hp>=human.maxHp?'（体力已满）':''}`},
    {id:3,title:'本局手牌上限 +2',text:`永久奖励累计 ${limits.permanentBonus} → ${limits.permanentBonus+2}。${limits.fixed?`雪海固定优先，当前实际手牌上限仍为 ${limits.limit}。`:`实际手牌上限 ${limits.limit} → ${rewarded.limit}；筹建减益 −${limits.choujianDebt} 保留。`}`},
   ] as const).map(o=><button key={o.id} type="button" className="xu-reward-option" aria-pressed={pr.selected.includes(o.id)} onClick={()=>dispatch({type:'BUILDING_REWARD_SELECT',option:o.id})}><span>{o.id}</span><b>{o.title}</b><small>{o.text}</small></button>)}</div>
   <footer><button className="btn btn-primary" type="button" disabled={pr.selected.length!==1} onClick={()=>dispatch({type:'BUILDING_REWARD_CONFIRM'})}>确认领取一项奖励</button></footer>
  </>:null}
 </section></div>;
}
