import {useEffect,useState} from 'react';
import type {OnlineCard,RoomCommand,RoomView} from '../../contracts/room';
import {CARD_DEFS} from '../game/cards';
import {Hand} from './Hand';
import {OnlineDecision,onlineCardLabel} from './OnlineDecision';

type Props={view:RoomView;connected:boolean;busy:boolean;reduced:boolean;targets:number[];onTargets:(targets:number[])=>void;onCommand:(kind:RoomCommand['kind'],extra?:Partial<RoomCommand>)=>void};
export function OnlineControls({view,connected,busy,reduced,targets,onTargets,onCommand}:Props){
 const [selected,setSelected]=useState<string[]>([]),[mode,setMode]=useState('play'),[declaration,setDeclaration]=useState<OnlineCard['kind']>('sha'),[cost,setCost]=useState('');
 const me=view.members.find(p=>p.seat===view.self)!,ch=view.characters.find(c=>c.id===me.charId),d=view.decision;
 const has=(id:string)=>!!ch?.skills?.some(s=>s.id===id&&!s.derived);
 const cards=view.hand.filter(c=>selected.includes(c.id)),card=cards[0],myTurn=view.status==='playing'&&view.turn===view.self&&!d,canAct=connected&&!busy&&me.alive&&myTurn;
 const guilu=has('guilu')&&me.skills.mission!=='fail'&&me.skills.converted<me.skills.lost;
 useEffect(()=>{if(guilu)setDeclaration('ansha');},[guilu]);
 useEffect(()=>{setSelected(xs=>xs.filter(id=>view.hand.some(c=>c.id===id)));},[view.version]);
 const kind=mode==='anliu'?'ansha':guilu?declaration:card?.hidden?declaration:card?.kind;
 const targeted=kind&&['sha','ansha','juedou','chai','shun'].includes(kind);
 const command=(kind:RoomCommand['kind'],extra:Partial<RoomCommand>={})=>{onCommand(kind,extra);};
 const counted=view.hand.filter(c=>!c.virtual&&!(c.ink&&has('dafen'))).length;
 const limit=Math.max(0,me.hp+(has('lizhi')?2:0)+(me.equips?.armor?.kind==='shinjibag'?2:0)-(me.skills.flags?.yuhuo?1:0));
 const playable=canAct&&!view.discarding&&!!card&&(!targeted||targets.length>0);
 const toggle=(id:string)=>{setSelected(xs=>mode==='place'?(xs.includes(id)?xs.filter(x=>x!==id):xs.length<2?[...xs,id]:xs):xs[0]===id?[]:[id]);};
 return <>
  {d?.responder===view.self&&<OnlineDecision key={d.id} view={view} connected={connected} busy={busy} onCommand={onCommand}/>}
  <div className="dock online-game-dock"><div className="actions">
   <p className="hint">{view.status==='finished'?'本局已结束':d?`${view.members.find(p=>p.seat===d.responder)?.nickname} 正在选择或响应`:myTurn?(view.discarding?`弃牌至上限 ${limit}`:card?`已选 ${onlineCardLabel(card)}${targeted?'，点击角色或下方目标':''}`:'选择手牌或发动技能'):'等待其他玩家'} · 手牌上限 {limit}</p>
   {myTurn&&<div className="online-control-fields">
    {(has('anliu')||has('chujian'))&&<label>操作<select aria-label="出牌操作" value={mode} disabled={!canAct||view.discarding} onChange={e=>{setMode(e.target.value);setSelected([]);onTargets([]);}}><option value="play">使用手牌</option>{has('anliu')&&<option value="anliu" disabled={!!me.skills.used?.anliu}>暗流 · 当作暗杀</option>}{has('chujian')&&<><option value="place">除奸 · 置奸（1—2张）</option><option value="assassinate" disabled={!!me.skills.used?.chujian}>除奸 · 移奸暗杀</option></>}</select></label>}
    {(guilu||card?.hidden)&&mode==='play'&&<label>{guilu?`归路转换 ${me.skills.converted}/${me.skills.lost}`:'墨水牌声明'}<select aria-label="牌名声明" value={declaration} onChange={e=>setDeclaration(e.target.value as OnlineCard['kind'])}>{Object.entries(CARD_DEFS).filter(([id])=>id!=='shan'&&(!guilu||id==='ansha'||id==='juedou')).map(([id,c])=><option key={id} value={id}>{c.name}</option>)}</select></label>}
    {mode==='assassinate'&&<label>移去两张奸<select aria-label="除奸支付角色" value={cost} onChange={e=>setCost(e.target.value)}><option value="">请选择</option>{view.members.filter(p=>p.alive&&p.skills.jianCount>=2).map(p=><option key={p.seat} value={p.seat}>{p.nickname}（{p.skills.jianCount}张）</option>)}</select></label>}
    {(targeted||mode==='place'||mode==='assassinate')&&<fieldset className="online-targets"><legend>选择目标</legend>{view.members.filter(p=>p.alive&&p.seat!==view.self).map(p=><label key={p.seat}><input type="checkbox" aria-label={`目标 ${p.nickname}`} checked={targets.includes(p.seat)} onChange={()=>onTargets(targets.includes(p.seat)?targets.filter(t=>t!==p.seat):kind==='ansha'&&has('anliu')?[...targets,p.seat].slice(-2):[p.seat])}/>{p.nickname}</label>)}</fieldset>}
   </div>}
   <div className="online-buttons">{myTurn&&<>
    {mode==='place'?<button className="btn btn-primary" disabled={!canAct||view.discarding||!cards.length||cards.some(c=>c.virtual)||targets.length!==1} onClick={()=>command('skill',{skill:'chujian',choice:'place',cardIds:cards.map(c=>c.id),target:targets[0]})}>置奸</button>:mode==='assassinate'?<button className="btn btn-primary" disabled={!canAct||view.discarding||cost===''||targets.length!==1} onClick={()=>command('skill',{skill:'chujian',choice:'assassinate',target:Number(cost),targets})}>移奸暗杀</button>:<button className="btn btn-primary" disabled={!playable} onClick={()=>command('play',{cardId:card!.id,targets,choice:guilu||card?.hidden?declaration:undefined,skill:mode==='anliu'?'anliu':undefined})}>出牌</button>}
    <button className="btn btn-secondary" disabled={!canAct||!card||card.virtual||counted<=limit||!!me.skills.flags?.luanquan} onClick={()=>command('discard',{cardId:card!.id})}>弃置选中牌</button>
    <button className="btn btn-secondary" disabled={!canAct} onClick={()=>command('end')}>结束回合</button>
    {(['huidi','bangzhu','wanzun','huomo'] as const).filter(has).map(id=><button key={id} className="btn btn-secondary" disabled={!canAct||view.discarding||!!me.skills.used?.[id]||(id==='huidi'&&!!me.skills.flags?.huidiUsed)} onClick={()=>command('skill',{skill:id})}>{ch?.skills?.find(s=>s.id===id)?.name}</button>)}
   </>}</div>
  </div><Hand cards={view.hand} appearances={view.cardFaces} selectedIds={selected} mode={view.discarding?'discard':'play'} usable={()=>({ok:true})} interactive={canAct} reduced={reduced} isInkHidden={c=>!!(c as OnlineCard).hidden} onSelect={toggle}/></div>
  <details className="online-skill-reference"><summary>人物技能 · {ch?.name}</summary>{ch?.skills?.map(s=><p key={s.id}><b>{s.name} · {s.tag}</b><span>{s.text}</span></p>)}{!ch?.skills?.length&&<p>此角色尚无已定义技能。</p>}<p>任务：{me.skills.mission==='pending'?`进行中 · 连续达成 ${me.skills.hitStreak}/2`:me.skills.mission==='success'?'已成功，获得慨歌':me.skills.mission==='fail'?'已失败，失去归路':'无'}{me.skills.flags?.meng?' · 盟':''}{me.skills.flags?.chongyan?' · 冲淹':''}{me.skills.flags?.yuhuo?' · 余祸':''}</p></details>
 </>;
}
