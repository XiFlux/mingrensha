import type { CSSProperties, ReactNode } from 'react';
import { CARD_DEFS, isRed } from '../game/cards';
import { charOf, displayOf, formOf } from '../game/characters';
import { buildingThreshold, guiluActive, humanId, nameOf, wanzunCandidates, type Action } from '../game/reducer';
import {cardScene} from './CardFace';
import { KATSURAGI_OPTIONS, skillsOf } from '../game/skills';
import type { GameState, Player } from '../game/types';
import '../styles/skill-studio.css';

export const plateArt = (id:string) => `${import.meta.env.BASE_URL}assets/skill-fx/plates/${id}.webp`;

export function SkillPlate({character,title,note,children,compact=false,art=character,instruction=false}: {
  character:string;title:string;note?:string;children?:ReactNode;compact?:boolean;art?:string;instruction?:boolean
}) {
  return <header className={'skill-plate'+(compact?' compact-plate':'')} data-character={character}>
    <img className="plate-art" src={plateArt(art)} alt="" draggable={false}/>
    <div className="plate-copy">{!compact&&<span className="plate-owner">{charOf(character).name}</span>}<h2>{title}</h2>{note&&<span className={instruction?"plate-note hint":"plate-note"} aria-live={instruction?"polite":undefined}>{note}</span>}{children}</div>
  </header>;
}

export function Blueprint({count,goal,delta=0}: {count:number;goal:number;delta?:number}) {
  // One storey per required card. Built, proposed and marked-for-payment have distinct hatching.
  const floors=Array.from({length:Math.max(1,goal)},(_,i)=>i);
  return <div className="blueprint" aria-label={`楼 ${count} 张，结算需 ${goal} 张${delta ? '，选择后 '+(count+delta)+' 张':''}`}>
    <div className="blueprint-structure" aria-hidden>{floors.map(i=><i key={i}
      className={delta<0&&i<Math.min(count,goal)&&i>=Math.min(count,goal)+delta?'demolish':i<count?'built':i<count+delta?'planned':''}/>)}</div>
    <div><b>{count}{delta!==0&&<em> → {count+delta}</em>}</b><small> 张楼</small><span>结算需 {goal} 张</span></div>
  </div>;
}

function Stamps({items}:{items:{text:string;on:boolean}[]}) {
  return <span className="skill-stamps">{items.map(x=><span className={x.on?'stamped':''} key={x.text}>{x.text}</span>)}</span>;
}

// Only use public counts and resolved skill marks in an inspected opponent's dossier.
export function RoleInstrument({p,s}:{p:Player;s:GameState}) {
  if(p.skillsDisabled)return null;
  const desk=(title:string,note:string,control?:ReactNode)=><SkillPlate character={p.charId} title={title} note={note} compact>{control}</SkillPlate>;
  switch(p.charId){
    case 'caiyp': return desk('谦儒 · 隐恻',p.qianruTurn!==undefined&&p.qianruTurn===s.turnSerial?'本回合已赠牌，结束时补至体力上限':'本回合尚未赠牌',
      <Stamps items={[{text:p.yinceRound===s.round?'隐恻已用':'隐恻可用',on:p.yinceRound!==s.round}]}/>);
    case 'songml': return desk('挽尊',p.wanzunUsed?'本回合已用':'可请至多两位体力较高的角色置底',
      <span className="paper-signature">丽质 · 手牌上限 +2</span>);
    case 'xujiayin': return desk('筹建',`本回合供楼 ${p.choujianParticipants?.length??0} 人`,<Blueprint count={p.buildings?.length??0} goal={buildingThreshold(s)}/>);
    case 'jiang': return desk('毁堤',!s.huidi?'本局尚未决堤':`第 ${s.huidi.floodRound} 轮冲淹 · 第 ${s.huidi.aftermathRound} 轮余祸`,
      <span className="paper-signature">联谋 · 现有 {s.players.filter(x=>x.alive&&x.meng).length} 盟</span>);
    case 'daili': return desk('军统',p.juntongUsed?'本阶段已调取':'弃一张手牌，调取暗杀',
      <span className="intel-route"><i/>手牌<span>→</span>暗杀<i/></span>);
    case 'lanping': return desk('逢共',p.lp?.awakened?'已更名 · 江青':`自己的第 ${p.turns??0} 回合 · 第三回合准备阶段觉醒`,
      <Stamps items={[{text:p.lp?.weian===2?'危安·二':'危安',on:!!p.lp&&!p.lp.weianLost},{text:'戏骨',on:!!p.lp?.xigu},{text:'乱权',on:!!p.lp?.luanquan}]}/>);
    case 'wangyq': return desk('除奸',`全场扣置 ${s.players.reduce((n,x)=>n+(x.jian?.length??0),0)} 张“奸”`,
      <span className="paper-signature">{p.chujianUsed?'本回合已移奸':'移去两张可发动暗杀'}</span>);
    case 'luxun': return desk('活笔',`本回合已复制 ${p.huobiTriggeredTypes?.length??0}/3 类`,
      <Stamps items={['基本牌','锦囊牌','装备牌'].map(t=>({text:t.slice(0,2),on:!!p.huobiTriggeredTypes?.includes(t)}))}/>);
    case 'zhangxl':return desk('附敌',(p.fudi??[]).length ? p.fudi!.map(f=>`${nameOf(s,f.pid)} · ${f.type.slice(0,2)}`).join('、'):'当前无人受限',
      <span className="paper-signature">{p.bangzhuUsed?'帮主 · 本阶段已用':'帮主 · 失去 1 体力'}</span>);
    case 'huang': {const highest=p.alive&&s.players.every(x=>!x.alive||x.hp<=p.hp);return desk('妄为',highest?'体力居首 · 双方无法响应':'当前可正常响应',
      <span className="ticket-pair"><i>同名</i><i>同名</i><b>{p.huangBangzhuUsed?'已使用':'合成火拼'}</b></span>);}
    case 'tokugawa_gashuin': return desk('雪海',(p.armorPoints??0)>0?'有甲 · 墨水牌可读':'无甲 · 浴雪可在受伤后触发',
      <span className="armor-readout"><img alt="" src="assets/ui/armor-shield-v1.png"/>{p.armorPoints??0} 护甲</span>);
    case 'junpei': return desk('雄㚖',p.xiongboUsed?'墨水正在每回合结束时扩散':'限定技尚未发动',
      <span className="paper-signature">雪王 · 已转化 {p.xuewang?.length??0} 种牌名</span>);
    case 'shinji': return desk('起笔',`可观看牌顶 ${Math.max(0,p.hp)} 张`,
      <Stamps items={[{text:'准备 · 起笔',on:!!p.huomoPrep},{text:'出牌 · 活墨',on:!!p.huomoPlay}]}/>);
    case 'wangjw': {const w=p.wjw;return desk('朝措',w?.mission==='success'?'任务成功 · 获得慨歌':w?.mission==='fail'?'任务失败 · 已失去归路':`连续达成 ${w?.hitStreak??0}/2 回合`,
      w?.mission==='pending'?<span className="mission-marks"><i className={(w.hitStreak>0?'inked':'')}/><i className={(w.hitStreak>1?'inked':'')}/>连续无伤 {w.missStreak}/2</span>:undefined);}
    case 'katsuragi_ren': return desk('连击',`当前可用 ${3-(p.katsuragi?.disabled.length??0)}/3 项`,
      <Stamps items={KATSURAGI_OPTIONS.map(o=>({text:o.label,on:!p.katsuragi?.disabled.includes(o.id)}))}/>);
    default: return null;
  }
}

// These decisions stay on the table so its seats and hand remain direct input targets.
export function tableSkillDesk(s:GameState,buildingView:boolean,dispatch:(a:Action)=>void,hint:string): ReactNode {
  const me=humanId(s), p=s.players[me], pr=s.skillPrompt;
  const desk=(id:string,title:string,note:string,control?:ReactNode)=><SkillPlate compact instruction character={id} title={title} note={note}>{control}</SkillPlate>;
  const name=(id:number|null)=>id===null?'待选目标':nameOf(s,id);
  if(s.phase==='skill'&&pr){
    const owner='queue' in pr?pr.queue[0]:pr.type==='shouxi'?pr.target:pr.type==='chongyan'?pr.playerId:pr.source;
    if(owner!==me)return null;
    switch(pr.type){
      case 'wuxie': {
        const w=s.wuxie;
        return w && <div className="trick-response">
          <img src={import.meta.env.BASE_URL+cardScene(w.kind)} alt="" draggable={false}/>
          <p className="hint" aria-live="polite">{hint}</p>
        </div>;
      }
      case 'wanzunpick':return <section className="invitation-book" aria-label="挽尊请柬">
        <SkillPlate compact instruction character="songml" title="挽尊" note="请至多两人，各将一张牌背面置底。">
          <span className="invitation-count">已署名 {pr.picks.length} / 2</span>
        </SkillPlate>
        <div className="invitees">{wanzunCandidates(s,me).map(id=>{
          const guest=s.players[id], portrait=displayOf(guest.charId,formOf(guest));
          const chosen=pr.picks.includes(id);
          return <button key={id} type="button" className="invitee" aria-label={`邀请${portrait.name}`} aria-pressed={chosen}
            disabled={!chosen&&pr.picks.length>=2} onClick={()=>dispatch({type:'WANZUN_PICK',playerId:id})}>
            <img src={portrait.portrait} alt="" style={{objectPosition:charOf(guest.charId).focus}}/>
            <span>{portrait.name}<small>体力 {guest.hp}</small></span>{chosen&&<i aria-hidden>✓</i>}
          </button>;
        })}</div>
      </section>;
      case 'jinfu':return desk('junpei','紧缚','选一至两张手牌染墨洗入牌堆。',<span className="ink-phials">{[0,1].map(i=><i key={i} className={pr.picks.length>i?'full':''}/>)} 已选 {pr.picks.length}/2</span>);
      case 'lianmou':return desk('jiang','联谋',`助 ${name(pr.source)} 多摸一张，获得“盟”。`);
      case 'target':return desk('jiang','联谋',`${CARD_DEFS[pr.card.kind].name} · ${pr.operation==='add'?'增加':'移除'}${pr.candidate===null?'一名目标':name(pr.candidate)}`,<span className="paper-signature">当前目标 · {pr.targets.map(name).join('、')||'无'}</span>);
      case 'shouxi':return desk('wangyq','受袭',`将受 ${pr.amount} 点伤害`,<span className="judgment-pair"><i>红 −1</i><i>黑 +1</i></span>);
      case 'jianswap':return desk('wangyq','受袭',`${name(pr.target)} · ${CARD_DEFS[pr.card.kind].name}（${isRed(pr.card.suit)?'红，伤害 −1':'黑，伤害 +1'}）`,<span className="paper-signature">可用一张“奸”替判</span>);
      case 'jianbonus':return desk('wangyq','除奸',`${name(pr.target)} 有 ${s.players[pr.target].jian?.length??0} 张“奸”，移去一张令伤害 +1。`);
      case 'fudi':return desk('zhangxl','附敌',`交一张牌给体力更高的角色，封住同类牌。`,<span className="intel-route">{pr.cardId?'已选一张':'选手牌或装备'}<span>→</span>{name(pr.target)}</span>);
      case 'katsuragi':return desk('katsuragi_ren',pr.skill==='baoxi'?'暴袭':'连击',pr.mode==='restore'?'选择一项失效招式复原':pr.option===1||pr.option===3?`选择目标 · ${name(pr.target)}`:'选择一项可用招式',
        <Stamps items={KATSURAGI_OPTIONS.map(o=>({text:o.label,on:!p.katsuragi?.disabled.includes(o.id)}))}/>);
      case 'kaige':return desk('wangjw','慨歌',`${name(pr.user)} 已使用${CARD_DEFS[pr.kind].name}，可用同名牌回敬。`);
    }
  }
  if(s.phase!=='play'||s.turn!==me||!p.alive)return null;
  if(s.juntongMode)return desk('daili','军统',s.selectedCardId?'确认弃置，调取暗杀。':'选择一张手牌作代价。',<span className="intel-route">弃手牌<span>→</span>取暗杀<span>→</span>使用</span>);
  if(s.wyq){const w=s.wyq;return desk('wangyq','除奸',w.mode==='zhijian'?`扣置 ${w.cards.length}/2 张 · ${name(w.target)}`:
    w.from===null?'选择一名至少有两张“奸”的角色':`从 ${name(w.from)} 移去两张“奸” → ${name(w.target)}`);}
  const selected=p.hand.find(c=>c.id===s.selectedCardId);
  if(p.charId==='luxun'&&selected?.virtual)return desk('luxun','横眉',hint,
    <span className="paper-signature">{CARD_DEFS[selected.kind].type} · 虚拟牌无距离限制</span>);
  if(buildingView&&!s.selectedCardId)return desk('xujiayin','黑手','从楼中选牌使用。',<Blueprint count={p.buildings?.length??0} goal={buildingThreshold(s)}/>);
  if(!s.selectedCardId&&guiluActive(s,me))return desk('wangjw','归路',`本回合还有 ${Math.max(0,(p.wjw?.lost??0)-(p.wjw?.converted??0))} 张牌必须当作【决斗】。选一张手牌。`);
  return null;
}

export function roleFlashStyle(id:string):CSSProperties {
  const art = id === 'du' || id === 'zhang' || !skillsOf(id).length
    ? import.meta.env.BASE_URL + charOf(id).portrait
    : plateArt(id);
  // A URL in a custom property is resolved relative to the consuming stylesheet.
  return {'--skill-illustration':`url("${new URL(art, document.baseURI).href}")`} as CSSProperties;
}
