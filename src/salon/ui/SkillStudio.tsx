import { chosenSkin, packageCharacter } from '../packages/catalog';
import type { ReactNode } from 'react';
import { buildingThreshold, nameOf } from '../game/reducer';
import type { GameState, Player } from '../game/types';
import '../styles/skill-studio.css';

export function plateArt(id:string) {
  const c = packageCharacter(id);
  return c ? chosenSkin(c)?.effects?.plate ?? c.presentation?.effects?.plate?.asset ?? c.portrait
    : import.meta.env.BASE_URL+'assets/skill-fx/plates/'+id+'.webp';
}

export function WorkbenchHeading({title,note,children}: {title:string; note:string; children?:ReactNode}) {
  return <header className="workbench-heading"><h2>{title}</h2><p>{note}</p>{children}</header>;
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

function currentPackValue(s:GameState, p:Player, id:string, key:string) {
  const entry = p.packState?.[id]?.[key];
  if (!entry) return undefined;
  const stamp = entry.scope === 'turn' ? s.turnSerial ?? 0 : entry.scope === 'round' ? s.round : true;
  return stamp === entry.stamp ? entry.value : undefined;
}

// Seat projections omit private package memory, including on reconnect.
export function SkillStatus({id,p,s}: {id:string; p:Player; s:GameState}) {
  if (p.skillsDisabled) return null;
  const scripted = !!p.packSheet?.skills?.find(skill => skill.id === id)?.program?.triggers?.length;
  const projected = s.online || s.packageActionsForViewer !== undefined;
  const prompt = s.skillPrompt;
  const choosing = prompt?.type === 'package' && prompt.source === p.id && prompt.skill === id;
  let label: ReactNode;
  switch (id) {
    case 'qianru':
      label = scripted ? choosing ? '赠牌中' : projected ? '获牌时' : currentPackValue(s,p,id,'given') ? '已赠牌' : '待赠牌'
        : p.qianruTurn === (s.turnSerial ?? 0) ? '已赠牌' : '待赠牌';
      break;
    case 'yince':
      label = scripted ? choosing ? '选花色' : projected ? '每轮 1 次' : currentPackValue(s,p,id,'used') ? '本轮已用' : '可用'
        : p.yinceRound === s.round ? '本轮已用' : '可用';
      break;
    case 'wanzun': label = p.wanzunUsed ? '本回合已用' : '待发'; break;
    case 'choujian': {
      const built = p.buildings?.length ?? 0, goal = buildingThreshold(s);
      label = <><span className="floor-pips" aria-hidden>{Array.from({length:goal}, (_,i) =>
        <i key={i} data-built={i<built}/>)}</span>楼 {built}/{goal} · 供楼 {p.choujianParticipants?.length ?? 0} 人</>;
      break;
    }
    case 'huidi': label = s.huidi ? `冲淹 ${s.huidi.floodRound} 轮 · 余祸 ${s.huidi.aftermathRound} 轮` : p.huidiUsed ? '已发动' : '限定 · 待发'; break;
    case 'lianmou': label = `盟 ${s.players.filter(x => x.alive && x.meng).length} 人`; break;
    case 'juntong': label = p.juntongUsed ? '已调取' : '待调取'; break;
    case 'fenggong': label = p.packForm === true || p.lp?.awakened ? '已觉醒' : `觉醒 ${Math.min(p.turns ?? 0,3)}/3`; break;
    case 'weian': label = p.packEnabled?.weian === false || p.lp?.weianLost ? '已失效' : `${p.packLevels?.weian ?? p.lp?.weian ?? 1} 级`; break;
    case 'chujian': label = `奸 ${s.players.reduce((n,x) => n+(x.jian?.length ?? 0),0)} 张 · ${p.chujianUsed ? '已用' : '待发'}`; break;
    case 'huobi': case 'hengmei': {
      if (id === 'huobi' && scripted && projected) { label = '每类 1 次'; break; }
      const used = id === 'huobi' ? currentPackValue(s,p,id,'copied') :
        p.packFreeTypes?.turn === (s.turnSerial ?? 0) ? p.packFreeTypes.types : [];
      const types = scripted ? (Array.isArray(used) ? used : []) :
        id === 'huobi' ? p.huobiTriggeredTypes : p.hengmeiUnlimitedTypes;
      label = ['基本牌','锦囊牌','装备牌'].map(t => <i key={t} title={t+(types?.includes(t) ? (id === 'huobi' ? '已复制' : '已解锁') : '未触发')} data-off={!types?.includes(t)}>{t.slice(0,2)}</i>);
      break;
    }
    case 'fudi': label = p.fudi?.length ? p.fudi.map(f => `${nameOf(s,f.pid)}·${f.type.slice(0,2)}`).join('、') : '无人受限'; break;
    case 'bangzhu': label = p.bangzhuUsed ? '本阶段已用' : '待发'; break;
    case 'huang_bangzhu': label = p.huangBangzhuUsed ? '本阶段已用' : '待发'; break;
    case 'wangwei': label = p.alive && s.players.every(x => !x.alive || x.hp <= p.hp) ? '体力居首' : '可响应'; break;
    case 'xuehai': label = `护甲 ${p.armorPoints ?? 0}`; break;
    case 'xiongbo': label = p.xiongboUsed ? '扩散中' : '限定 · 待发'; break;
    case 'xuewang': label = `已转化 ${p.xuewang?.length ?? 0}`; break;
    case 'qibi': label = p.huomoPrep ? '已发动' : `牌顶 ${Math.max(0,p.hp)} 张`; break;
    case 'huomo': label = p.huomoPlay ? '已发动' : '待发'; break;
    case 'chaocuo': {
      const w = p.wjw, n = w?.hitStreak ?? 0;
      label = w?.mission === 'success' ? '任务成功' : w?.mission === 'fail' ? '任务失败' :
        <span title={`连续无伤 ${w?.missStreak ?? 0}/2`}>{n > 0 ? '◆' : '◇'} {n > 1 ? '◆' : '◇'} ({n}/2)</span>;
      break;
    }
    case 'lianji': label = ([1,2,3] as const).map((n,i) =>
      <i key={n} title={['造成伤害','摸牌','弃置牌'][i]+(p.katsuragi?.disabled.includes(n) ? ' · 已失效' : ' · 可用')} data-off={!!p.katsuragi?.disabled.includes(n)}>{['伤','摸','弃'][i]}</i>); break;
    default: return null;
  }
  return <span className="skill-status">{label}</span>;
}
