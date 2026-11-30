import {useState} from 'react';
import type{OnlineCard,RoomCommand,RoomView}from'../../contracts/room';
import{CARD_DEFS,SUIT_SYMBOL,RANK_TEXT}from'../game/cards';
import{CardFace}from'./CardFace';
import{useGameHint}from'./GameNotices';
const TITLES:Record<string,string>={response:'响应来牌',save:'濒死救援',offers:'联谋 · 是否结盟',targets:'联谋 · 调整目标',guilu:'归路 · 失去体力',fenggong:'逢共 · 选择两项强化',chongyan:'冲淹 · 保留各区域一张牌',qibi:'起笔 · 选择观看目标','qibi-pool':'起笔 · 调整牌堆与污染',huomo:'活墨 · 选择观看目标','huomo-pool':'活墨 · 使用一张墨水牌',wanzun:'挽尊 · 将一张牌置于牌堆底',ciyou:'慈幼 · 选择牌堆一端','ciyou-order':'慈幼 · 排列并分配',take:'选择目标区域中的牌','weian-take':'危安 · 弃置来源一张牌',shouxi:'受袭 · 是否判定',jianswap:'受袭 · 是否用一张奸替换判定',jianbonus:'暗杀 · 是否移去目标一张奸',fudi:'附敌 · 交牌与限制','kaige-check':'慨歌 · 跟随出牌'};
export const onlineCardLabel=(c:OnlineCard)=>c.hidden?'未知牌':`${SUIT_SYMBOL[c.suit]}${RANK_TEXT[c.rank]??''} ${CARD_DEFS[c.kind].name}${c.virtual?'（虚）':''}${c.ink?'（墨）':''}`;
export function OnlineDecision({view,busy,connected,onCommand}:{view:RoomView;busy:boolean;connected:boolean;onCommand:(kind:RoomCommand['kind'],extra?:Partial<RoomCommand>)=>void}){
 const d=view.decision!;
 const title=d.title??TITLES[d.kind]??d.kind;
 const [picked,setPicked]=useState<string[]>([]),[target,setTarget]=useState(''),[number,setNumber]=useState(0),[choice,setChoice]=useState('add'),[picks,setPicks]=useState<string[]>([]);
 const orderCards=d.kind==='qibi-pool'?d.top??[]:d.kind==='ciyou-order'?d.cards??[]:[];
 const [order,setOrder]=useState(orderCards.map(c=>c.id));
 const own=view.hand.filter(c=>!c.virtual),equips=Object.values(view.members.find(p=>p.seat===view.self)?.equips??{});
 const pool=['take','weian-take','huomo-pool','qibi-pool'].includes(d.kind)?d.cards??[]:['wanzun','fudi','chongyan'].includes(d.kind)?[...own,...equips]:view.hand;
 const selectable=['response','save','wanzun','fudi','chongyan','qibi-pool','huomo-pool','take','weian-take'].includes(d.kind);
 const responding=d.kind==='response'||d.kind==='save';
 const canPick=(c:OnlineCard)=>!responding||(d.selectableCardIds?d.selectableCardIds.includes(c.id):!!c.hidden||c.kind===d.required||(d.kind==='save'&&d.target===view.self&&c.kind==='jiu'));
 const selectedAllowed=!!picked[0]&&pool.some(c=>c.id===picked[0]&&canPick(c));
 const requiredName=CARD_DEFS[(d.required??'tao') as OnlineCard['kind']]?.name;
 useGameHint(responding?(!pool.some(canPick)?`没有可用的【${requiredName}】响应牌；可发动可用技能，或放弃响应。`:'选择符合要求的响应牌；墨水牌可以尝试响应。'):'请完成【'+title+'】选择','decision');
 const multiple=d.kind==='qibi-pool'||d.kind==='chongyan';
 const targets=d.kind==='targets'||d.kind==='huomo-pool'?view.members.filter(p=>p.alive).map(p=>p.seat):d.targets??[];
 const needsTarget=['qibi','huomo','fudi','targets','huomo-pool'].includes(d.kind);
 const act=(extra:Partial<RoomCommand>={})=>{if(responding&&!['weian','mirror'].includes(extra.choice??'')&&!selectedAllowed)return;onCommand('decide',{promptId:d.id,...extra});};
 const payload:Partial<RoomCommand>={choice:choice,cardId:picked[0],cardIds:picked,targets:target===''?[]:[Number(target)],order,number};
 if(d.kind==='fenggong')payload.order=picks;
 const passLabel=['wanzun','chongyan','fenggong','ciyou-order','take','weian-take'].includes(d.kind)?'使用默认选择':d.kind==='response'||d.kind==='save'?'放弃响应':'跳过';
 const move=(i:number,delta:number)=>{const next=[...order],j=i+delta;if(j<0||j>=next.length)return;[next[i],next[j]]=[next[j],next[i]];setOrder(next);};
 return <section className="online-decision" aria-label={title}>
  <h3>{title}</h3>
  {d.card&&<p>当前牌：{onlineCardLabel(d.card)}{d.kind==='targets'?` · 原目标：${d.targets?.map(t=>view.members.find(p=>p.seat===t)?.nickname).join('、')||'无'}`:''}</p>}
  {(d.kind==='response'||d.kind==='save')&&<p>需要【{CARD_DEFS[(d.required??'tao') as OnlineCard['kind']]?.name}】{d.kind==='save'?'，濒死角色体力必须恢复至1以上。':'，或放弃并承受结算。'}</p>}

  {d.kind==='guilu'&&<label>失去体力（0—{d.count}）<input aria-label="归路体力" type="number" min={0} max={d.count} value={number} onChange={e=>setNumber(Number(e.target.value))}/></label>}
  {d.kind==='fenggong'&&<fieldset><legend>选择两项</legend>{[['1',d.required==='play'?'失去戏骨，强化危安':'强化危安'],['2','失去戏骨，获得乱权'],['3','体力上限+1并回复1']].map(([id,label])=><label key={id}><input type="checkbox" checked={picks.includes(id)} onChange={()=>setPicks(p=>p.includes(id)?p.filter(x=>x!==id):p.length<2?[...p,id]:p)}/>{label}</label>)}</fieldset>}
  {d.kind==='targets'&&<label>调整方式<select aria-label="联谋调整方式" value={choice} onChange={e=>setChoice(e.target.value)}><option value="add">增加一个合法目标</option><option value="remove">移除一个原目标</option></select></label>}
  {needsTarget&&<label>选择目标<select aria-label="技能目标" value={target} onChange={e=>setTarget(e.target.value)}><option value="">请选择</option>{targets.map(t=><option key={t} value={t}>{view.members.find(p=>p.seat===t)?.nickname}</option>)}</select></label>}
  {d.kind==='huomo-pool'&&<small>先选择一张墨水牌；攻击或拆取牌还需指定合法目标。选择目标只影响本次使用。</small>}
  {selectable&&<div className="online-decision-cards">{pool.map(c=><button key={c.id} type="button" className={picked.includes(c.id)?'selected':''} aria-label={`技能选牌 ${onlineCardLabel(c)}`} aria-pressed={picked.includes(c.id)} title={!canPick(c)?`当前需要【${requiredName}】，此牌不能响应${CARD_DEFS[c.kind].equip?'；请在自己的出牌阶段装备':''}`:undefined} disabled={busy||!connected||!canPick(c)||(d.kind==='huomo-pool'&&!c.ink)} onClick={()=>setPicked(p=>multiple?(p.includes(c.id)?p.filter(x=>x!==c.id):[...p,c.id]):[c.id])}>{c.hidden?<span className="online-card-back">背面牌</span>:<CardFace card={c} appearance={view.cardFaces[c.kind]}/>}<small>{onlineCardLabel(c)}</small></button>)}</div>}
  {d.kind==='qibi-pool'&&<><p>可污染观看范围内至多 {d.count} 张牌。下方为牌堆顶，首行最先摸到；勾选以污染，上下移动调整顺序。</p><div className="online-order">{order.map((id,i)=>{const c=orderCards.find(c=>c.id===id)!;return <div key={id}><label><input type="checkbox" checked={picked.includes(id)} onChange={()=>setPicked(p=>p.includes(id)?p.filter(x=>x!==id):[...p,id])}/>{onlineCardLabel(c)}</label><button disabled={i===0} onClick={()=>move(i,-1)}>上移</button><button disabled={i===order.length-1} onClick={()=>move(i,1)}>下移</button></div>;})}</div></>}
  {d.kind==='ciyou-order'&&<div className="online-order">{order.map((id,i)=><div key={id}><span>{onlineCardLabel(orderCards.find(c=>c.id===id)!)}</span><button disabled={i===0} onClick={()=>move(i,-1)}>上移</button><button disabled={i===order.length-1} onClick={()=>move(i,1)}>下移</button></div>)}</div>}
  {d.kind==='offers'?<button className="btn btn-primary" disabled={busy||!connected} onClick={()=>act({choice:'yes'})}>同意结盟</button>:d.kind==='ciyou'?<div className="online-buttons"><button className="btn btn-primary" disabled={busy||!connected} onClick={()=>act({choice:'top'})}>展示牌堆顶</button><button className="btn btn-secondary" disabled={busy||!connected} onClick={()=>act({choice:'bottom'})}>展示牌堆底</button></div>:<button className="btn btn-primary" disabled={busy||!connected||(responding&&!selectedAllowed)||(selectable&&!picked.length&&d.kind!=='qibi-pool'&&d.kind!=='chongyan')||(needsTarget&&target===''&&d.kind!=='huomo-pool')||(d.kind==='fenggong'&&picks.length!==2)} onClick={()=>act(payload)}>{d.kind==='response'||d.kind==='save'?'响应':'确认技能选择'}</button>}
  {d.kind==='response'&&<div className="online-buttons">{d.options?.includes('weian')&&<button className="btn btn-secondary" disabled={busy||!connected} onClick={()=>act({choice:'weian'})}>发动危安</button>}{d.options?.includes('mirror')&&<button className="btn btn-secondary" disabled={busy||!connected} onClick={()=>act({choice:'mirror'})}>护心镜判定</button>}</div>}
  <button className="btn btn-ghost" disabled={busy||!connected} onClick={()=>onCommand('pass',{promptId:d.id})}>{passLabel}</button>
 </section>;
}
