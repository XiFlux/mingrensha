import {useEffect,useState} from 'react';
import type {OnlineCard,RoomCommand,RoomView} from '../../contracts/room';
import {CARD_DEFS} from '../game/cards';
import {Hand} from './Hand';
import {OnlineDecision,onlineCardLabel} from './OnlineDecision';
import {useGameHint} from './GameNotices';
import {CardDetail} from './CardDetail';

type Props={view:RoomView;connected:boolean;busy:boolean;reduced:boolean;targets:number[];onTargets:(targets:number[])=>void;onTargetingChange:(active:boolean)=>void;onLegalTargetsChange:(targets:number[])=>void;onTargetLimitChange:(limit:number)=>void;onCommand:(kind:RoomCommand['kind'],extra?:Partial<RoomCommand>)=>void};
export function OnlineControls({view,connected,busy,reduced,targets,onTargets,onTargetingChange,onLegalTargetsChange,onTargetLimitChange,onCommand}:Props){
 const [selected,setSelected]=useState<string[]>([]),[mode,setMode]=useState('play'),[declaration,setDeclaration]=useState<OnlineCard['kind']>('sha'),[cost,setCost]=useState('');
 const [preview,setPreview]=useState<string|null>(null);
 const me=view.members.find(p=>p.seat===view.self)!,ch=view.characters.find(c=>c.id===me.charId),d=view.decision;
 const skills=me.activeSkills??ch?.skills?.filter(s=>!s.derived)??[];
 const skillFor=(id:string)=>skills.find(s=>(s.implementation?.handler??`builtin/${s.id}@1`)===`builtin/${id}@1`);
 const has=(id:string)=>!!skillFor(id);
 const skillID=(id:string)=>skillFor(id)?.id??id;
 const cards=view.hand.filter(c=>selected.includes(c.id)),card=cards[0],myTurn=view.status==='playing'&&view.turn===view.self&&!d,canAct=connected&&!busy&&me.alive&&myTurn;
 const guilu=has('guilu')&&me.skills.mission!=='fail'&&me.skills.converted<me.skills.lost;
 useEffect(()=>{if(guilu)setDeclaration('ansha');},[guilu]);
 useEffect(()=>{setSelected(xs=>xs.filter(id=>view.hand.some(c=>c.id===id)));},[view.version]);
 useEffect(()=>{if(!selected.length&&mode!=='assassinate')onTargets([]);},[selected.join(','),mode,onTargets]);
 useEffect(()=>{setSelected([]);setPreview(null);setMode('play');onTargets([]);},[view.turn,view.matchId,view.status,view.decision?.id,onTargets]);
 const kind=mode==='anliu'?'ansha':guilu?declaration:card?.hidden?declaration:card?.kind;
 const targeted=kind&&['sha','ansha','juedou','chai','shun'].includes(kind);
 const optionFor=(c:OnlineCard)=>view.playOptions?.[c.id]?.[mode==='anliu'?'anliu':guilu||c.hidden?declaration:'play'];
 const usability=(c:OnlineCard)=>{const x=optionFor(c);return x?.ok?{ok:true as const}:{ok:false as const,reason:x?.reason??'等待当前选择或其他玩家行动'};};
 const option=card?optionFor(card):undefined;
 const maxTargets=mode==='place'||mode==='assassinate'?1:option?.maxTargets??1;
 useEffect(()=>{onTargetLimitChange(maxTargets);},[maxTargets,onTargetLimitChange]);
 const legalTargets=mode==='place'||mode==='assassinate'?view.members.filter(p=>p.alive&&p.seat!==view.self).map(p=>p.seat):option?.targets??[];
 const legalKey=legalTargets.join(',');
 const targetKey=targets.join(',');
 useEffect(()=>{onLegalTargetsChange(legalTargets);},[legalKey,onLegalTargetsChange]);
 useEffect(()=>{const valid=targets.filter(t=>legalTargets.includes(t)).slice(-maxTargets);if(valid.join(',')!==targetKey)onTargets(valid);},[legalKey,targetKey,maxTargets,onTargets]);
 const choosingTarget=!!canAct&&!view.discarding&&(mode==='assassinate'||(!!card&&(!!targeted||mode==='place')));
 useEffect(()=>{onTargetingChange(choosingTarget);return()=>onTargetingChange(false);},[choosingTarget,onTargetingChange]);
 const equipping=mode==='play'&&!!kind&&!!CARD_DEFS[kind].equip;
 const command=(kind:RoomCommand['kind'],extra:Partial<RoomCommand>={})=>{onCommand(kind,{...extra,...(extra.skill?{skill:skillID(extra.skill)}:{})});};
 const activeActions=view.skillActions??(['huidi','bangzhu','wanzun','huomo'] as const).filter(has).map(kind=>({id:skillID(kind),handler:`builtin/${kind}@1`,name:skillFor(kind)?.name??kind,kind}));
 const counted=view.hand.filter(c=>!c.virtual&&!(c.ink&&has('dafen'))).length;
 const limit=view.combat?.handLimit??Math.max(0,me.hp+(has('lizhi')?2:0)+(me.equips?.armor?.kind==='shinjibag'?2:0)-(me.skills.flags?.yuhuo?1:0));
 const playable=canAct&&!view.discarding&&!!card&&(option?.ok??!view.playOptions)&&(!targeted||(targets.length>0&&targets.length<=(option?.maxTargets??1)&&targets.every(t=>legalTargets.includes(t))));
 const hint=view.status==='finished'?'本局已结束':d?`${view.members.find(p=>p.seat===d.responder)?.nickname} 正在选择或响应`:myTurn?(view.discarding?`弃牌至上限 ${limit}`:card?option&&!option.ok?option.reason:`已选 ${onlineCardLabel(card)}${targeted?'，点击角色选择目标':equipping?'，点击装备放入自己的装备区':''}`:'选择手牌或发动技能；点击角色卡查看技能与装备'):'等待其他玩家';
 useGameHint(`${hint} · 手牌上限 ${limit}`);
 const toggle=(id:string)=>{setSelected(xs=>mode==='place'?(xs.includes(id)?xs.filter(x=>x!==id):xs.length<2?[...xs,id]:xs):xs[0]===id?[]:[id]);onTargets([]);};
 const detail=view.hand.find(c=>c.id===(preview??selected[0]));
 const detailCard=d||detail?.hidden?null:detail??null;
 const detailAs=detailCard&&(mode==='anliu'||guilu)?mode==='anliu'?'ansha':declaration:undefined;
 const detailNotes:string[]=[];
 if(detailCard){
  const k=detailAs??detailCard.kind,u=optionFor(detailCard);
  if(k==='sha'&&view.combat){
   const weapon=me.equips?.weapon;
   detailNotes.push(`当前攻击范围 ${view.combat.attackRange}${weapon?`（${view.cardFaces[weapon.kind]?.name??CARD_DEFS[weapon.kind].name}）`:'（无武器）'}`);
   if(view.combat.drunk)detailNotes.push(`已饮【酒】：这张【杀】伤害为 ${1+view.combat.drunk}`);
   if(detailCard.virtual&&has('hengmei'))detailNotes.push('虚拟牌：无距离与次数限制');
  }
  if(k==='ansha'&&has('anliu'))detailNotes.push('暗流：无距离与体力限制，可额外选择一个目标');
  if(myTurn&&u&&!u.ok)detailNotes.push(`现在不能使用：${u.reason}`);
 }
 return <>
  {d?.responder===view.self&&<OnlineDecision key={d.id} view={view} connected={connected} busy={busy} onCommand={onCommand}/>}
  <div className="dock online-game-dock"><div className="actions">
   {myTurn&&<div className="online-control-fields">
    {(has('anliu')||has('chujian'))&&<label>操作<select aria-label="出牌操作" value={mode} disabled={!canAct||view.discarding} onChange={e=>{setMode(e.target.value);setSelected([]);onTargets([]);}}><option value="play">使用手牌</option>{has('anliu')&&<option value="anliu" disabled={!!me.skills.used?.anliu}>暗流 · 当作暗杀</option>}{has('chujian')&&<><option value="place">除奸 · 置奸（1—2张）</option><option value="assassinate" disabled={!!me.skills.used?.chujian}>除奸 · 移奸暗杀</option></>}</select></label>}
    {(guilu||card?.hidden)&&mode==='play'&&<label>{guilu?`归路转换 ${me.skills.converted}/${me.skills.lost}`:'墨水牌声明'}<select aria-label="牌名声明" value={declaration} onChange={e=>{setDeclaration(e.target.value as OnlineCard['kind']);onTargets([]);}}>{Object.entries(CARD_DEFS).filter(([id])=>id!=='shan'&&(!guilu||id==='ansha'||id==='juedou')).map(([id,c])=><option key={id} value={id}>{c.name}</option>)}</select></label>}
    {mode==='assassinate'&&<label>移去两张奸<select aria-label="除奸支付角色" value={cost} onChange={e=>setCost(e.target.value)}><option value="">请选择</option>{view.members.filter(p=>p.alive&&p.skills.jianCount>=2).map(p=><option key={p.seat} value={p.seat}>{p.nickname}（{p.skills.jianCount}张）</option>)}</select></label>}
   </div>}
   <div className="btn-row online-buttons">{myTurn&&<>
    {mode==='place'?<button className="btn btn-primary" disabled={!canAct||view.discarding||!cards.length||cards.some(c=>c.virtual)||targets.length!==1} onClick={()=>command('skill',{skill:'chujian',choice:'place',cardIds:cards.map(c=>c.id),target:targets[0]})}>置奸</button>:mode==='assassinate'?<button className="btn btn-primary" disabled={!canAct||view.discarding||cost===''||targets.length!==1} onClick={()=>command('skill',{skill:'chujian',choice:'assassinate',target:Number(cost),targets})}>移奸暗杀</button>:<button className="btn btn-primary" disabled={!playable} onClick={()=>command('play',{cardId:card!.id,targets,choice:guilu||card?.hidden?declaration:undefined,skill:mode==='anliu'?'anliu':undefined})}>{equipping?'装备':'出牌'}</button>}
    <button className="btn btn-secondary" disabled={!selected.length&&!targets.length} onClick={()=>{if(targets.length)onTargets([]);else setSelected([]);setPreview(null);}}>{targets.length?'取消目标':'取消选牌'}</button>
    <button className="btn btn-secondary" disabled={!canAct} onClick={()=>command('end')}>结束回合</button>
    {(view.discarding||counted>limit)&&<button className="btn btn-secondary" disabled={!canAct||!card||card.virtual||card.ink&&has('dafen')||counted<=limit||!!me.skills.flags?.luanquan} onClick={()=>command('discard',{cardId:card!.id})}>弃置选中牌</button>}
    {activeActions.filter(action=>['huidi','bangzhu','wanzun','huomo'].includes(action.kind)).map(action=><button key={action.id} className="btn btn-secondary" disabled={!canAct||view.discarding||!!me.skills.used?.[action.kind]||(action.kind==='huidi'&&!!me.skills.flags?.huidiUsed)} onClick={()=>command('skill',{skill:action.id})}>{action.name}</button>)}
   </>}</div>
  </div><Hand cards={view.hand} appearances={view.cardFaces} selectedIds={selected} mode={view.discarding?'discard':'play'} usable={c=>view.discarding?(c.virtual||c.ink&&has('dafen')?{ok:false,reason:'此牌不计入手牌上限，无需弃置'}:{ok:true}):mode==='place'||mode==='assassinate'?{ok:true}:usability(c)} interactive={canAct} reduced={reduced} isInkHidden={c=>!!(c as OnlineCard).hidden} onSelect={toggle} onPreview={setPreview}/></div>
  <CardDetail card={detailCard} notes={detailNotes} asKind={detailAs} appearances={view.cardFaces}/>
 </>;
}
