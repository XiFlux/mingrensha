import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { effectArt, packageCharacter } from '../packages/catalog';
import { JIANG_SKILLS } from '../game/skills';
import type { BoardCue, Player } from '../game/types';
import { DraggableFamiliarPet, FamiliarSprite, familiarSpriteFor, type FamiliarStatus } from './FamiliarPet';
import './seat-marks.css';

type MarkKind = 'meng' | 'jian' | 'fudi' | 'debt' | 'chongyan' | 'yuhuo' | 'sha-ban' | 'sha-quota' | 'package';
export interface SeatMark {
  id: string;
  kind: MarkKind;
  label: string;
  description: string;
  asset?:string;
  glyph?:string;
  status?: FamiliarStatus;
  count?: number;
  mist?: string;
  verdict?: { slot: number; source: number; owner: string; frame: string };
}

const penaltyText: Record<string, string> = {
  penalty1: '对其他角色造成伤害', penalty2: '在自己的摸牌阶段外获得牌', penalty3: '本回合使用牌的数量超过自己的当前体力值',
};

export function publicSeatMarks(p: Player, fudiBy: string[], fixedLimit: boolean, players?: Player[]): SeatMark[] {
  if (!p.alive) return [];
  const marks: SeatMark[] = [];
  if (p.meng) marks.push({ id: 'meng', kind: 'meng', label: '盟', description: '可消耗此盟，增减蒋介石用牌的目标。其下次摸牌阶段开始时清除。' });
  const jian = p.jian?.length ?? 0;
  if (jian) marks.push({ id: 'jian', kind: 'jian', label: '奸', count: jian, description: `角色牌上扣置了 ${jian} 张“奸”。王亚樵可移去两张发动暗杀。暗杀指定此角色时，使用者可移去一张使伤害 +1。` });
  for (const skill of JIANG_SKILLS) {
    if ((skill.id === 'chongyan' || skill.id === 'yuhuo') && p[skill.id]) {
      marks.push({ id: skill.id, kind: skill.id, label: skill.name, description: skill.text });
    }
  }
  if (fudiBy.length) {
    const restrictions = [...new Set(fudiBy)].map(f => {
      const [source, type] = f.split('·');
      return `不能对${source}使用、也不能响应其${type}牌。`;
    });
    marks.push({ id: 'fudi', kind: 'fudi', label: '附敌', count: restrictions.length, description: restrictions.join('') });
  }
  const debt = p.choujianDebt ?? 0;
  if (debt) marks.push({ id: 'choujian-debt', kind: 'debt', label: '筹建', count: debt, description: `手牌上限累计 −${debt}。本轮实际供楼可恢复本轮扣减。${fixedLimit ? '雪海固定上限优先。' : ''}` });
  if (p.bingjianBan) marks.push({ id: 'bingjian-ban', kind: 'sha-ban', label: '兵谏 · 禁杀', description: p.bingjianBan === 'active' ? '本出牌阶段不能使用【杀】。' : '下一个出牌阶段不能使用【杀】。' });
  if (p.bingjianBonus) marks.push({ id: 'bingjian-quota', kind: 'sha-quota', label: '兵谏 · 增杀', count: p.bingjianBonus, description: `本回合使用【杀】的次数上限增加 ${p.bingjianBonus}。` });
  for(const [id,count] of Object.entries(p.packMarks??{})){
    if(!Number.isSafeInteger(count)||count<1)continue;
    const parts=id.split('/'),[skill,key]=parts.slice(-2);
    const owner=packageCharacter(parts.length>2?parts[0]:p.charId);
    const def=owner?.skills?.find(s=>s.id===skill);
    const binding='mark.'+key,effect=owner?.presentation?.effects?.[binding];
    const penalty = parts.length===4 && /^\d+$/.test(parts[1]) && Object.prototype.hasOwnProperty.call(penaltyText,key);
    const sourceId=Number(parts[1]), seat=players?.find(source=>source.id===sourceId)?.logicalSeat??sourceId+1;
    const fallback = effect?.fallback && effect.fallback!=='icon'?effect.fallback:undefined;
    const status = effect?.preset === 'familiar-status' ? {sleeping:key === 'familiarDormant',level:count,ownerCharId:owner?.id ?? p.charId} : undefined;
    const label=status?`${fallback??def?.name??'灵猫'} · ${count}级`:penalty?`${fallback??'罚'+key.slice(-1)} · ${seat}号位`:fallback??def?.name??'标记';
    const description=penalty?`${seat}号位${owner?.name??''}记录：${penaltyText[key]}。当前 ${count} 层。`:def?.text??label;
    const frame = penalty ? effectArt(owner, 'field.punishment') : undefined;
    marks.push({id:'package/'+id, kind:'package', count, label, description, status,
      glyph:penalty?'罚'+key.slice(-1):undefined, asset:effectArt(owner,binding),
      mist:key==='guard' && owner?.id===p.charId ? effectArt(owner,'field.guard') : undefined,
      verdict:frame && owner ? {slot:Number(key.slice(-1)), source:sourceId, owner:owner.id, frame} : undefined});
  }
  return marks;
}

function Token({ mark }: { mark: SeatMark }) {
  if(mark.kind==='package'){
    if (mark.status) {
      const sprite = familiarSpriteFor(mark.status.ownerCharId, mark.status, mark.asset);
      return sprite ? <FamiliarSprite key={sprite} src={sprite} /> : null;
    }
    if (mark.asset) return <img className="seat-medal-art" src={mark.asset} alt="" draggable={false} />;
    return <svg className="seat-medal-art" viewBox="0 0 36 36" aria-hidden="true">
      <path d="M12 2h12l10 9v14l-10 9H12L2 25V11Z" fill="#29473c" stroke="#d7b36f" strokeWidth="2"/>
      {mark.glyph ? <text x="18" y="23" textAnchor="middle" fontSize="13" fontWeight="bold" fill="#f3ddaa">{mark.glyph}</text>
        : <path d="m18 6 3.5 8.5L29 18l-7.5 3.5L18 30l-3.5-8.5L7 18l7.5-3.5Z" fill="#e2c68b" stroke="#8a6739"/>}
    </svg>;
  }
  if (mark.kind === 'sha-ban' || mark.kind === 'sha-quota') {
    const banned = mark.kind === 'sha-ban';
    return <svg className="seat-medal-art" viewBox="0 0 36 36" aria-hidden="true">
      <path d="M11 2H25L34 11V25L25 34H11L2 25V11Z" fill={banned ? '#702e32' : '#254e46'} stroke="#e1be76" strokeWidth="2"/>
      <path d="m15 6 12 3-5 19-12-3z" fill="#f1dfad" stroke="#694829"/>
      {banned ? <path d="m7 27 22-19" stroke="#8b3228" strokeWidth="4"/> : <path d="M14 18h10m-5-5v10" stroke="#22604c" strokeWidth="3"/>}
    </svg>;
  }
  return <img className="seat-medal-art" src={`assets/ui/marks/${mark.kind}.webp`} alt="" draggable={false} />;
}

export function seatMarkName(m: SeatMark) {
  if (m.status) return m.label;
  return m.count ? `${m.label} ${m.kind === 'debt' ? '−' : ''}${m.count}` : m.label;
}

const ROMAN_VALUES = [
  [1000,'M'], [900,'CM'], [500,'D'], [400,'CD'], [100,'C'], [90,'XC'], [50,'L'],
  [40,'XL'], [10,'X'], [9,'IX'], [5,'V'], [4,'IV'], [1,'I'],
] as const;

export function romanCount(count: number): string {
  if(!Number.isSafeInteger(count)||count<=0)return '';
  if(count>3999)return romanCount(Math.floor(count/1000)).replace(/[MDCLXVI]/g,letter=>letter+'\u0305')+romanCount(count%1000);
  let result = '';
  for (const [value, numeral] of ROMAN_VALUES) {
    result += numeral.repeat(Math.floor(count / value));
    count %= value;
  }
  return result;
}

export function MarkButton({ mark, face }: { mark: SeatMark; face?: ReactNode }) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const detail = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const numeral = !mark.status && mark.count && mark.count > 1 ? romanCount(mark.count) : '';
  useLayoutEffect(() => {
    const el = detail.current, anchor = button.current;
    if (!open || !el || !anchor) return;
    const position = () => {
      const rect = anchor.getBoundingClientRect();
      const right = rect.right + 10;
      const x = right + el.offsetWidth <= innerWidth - 8 ? right : rect.left - el.offsetWidth - 10;
      el.style.left = Math.max(8, Math.min(x, innerWidth - el.offsetWidth - 8)) + 'px';
      el.style.top = Math.max(8, Math.min(rect.top + (rect.height - el.offsetHeight) / 2, innerHeight - el.offsetHeight - 8)) + 'px';
    };
    position();
    const observer = new ResizeObserver(position);
    observer.observe(el); observer.observe(anchor);
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    return () => { observer.disconnect(); window.removeEventListener('resize', position); window.removeEventListener('scroll', position, true); };
  }, [open]);
  useLayoutEffect(() => {
    const el = detail.current;
    if (!el) return;
    el.popover = 'auto';
    const sync = () => setOpen(!!el?.matches(':popover-open'));
    el?.addEventListener('toggle', sync);
    return () => el?.removeEventListener('toggle', sync);
  }, []);
  return <>
    <button type="button" className={`seat-token chip-${mark.kind}`} data-seat-mark={mark.kind==='package'?mark.id:mark.kind}
      aria-label={seatMarkName(mark)} aria-haspopup="dialog" aria-expanded={open} aria-controls={id}
      title={`查看${mark.label}效果`} ref={button}
      onClick={() => { const el = detail.current; if (!el) return; el.togglePopover(); setOpen(el.matches(':popover-open')); }}>
      {face ?? <Token mark={mark} />}
      {!face && numeral && <b className={`medal-count${numeral.length > 3 ? ' compact' : ''}`} aria-hidden="true">{numeral}</b>}
    </button>
    <div id={id} ref={detail} className="medal-detail" role="dialog" aria-label={`${mark.label}效果`}>
      <header><Token mark={mark} /><strong>{mark.label}{numeral && ` · ${numeral}`}</strong><button type="button" aria-label="关闭标记详情" onClick={() => { detail.current?.hidePopover(); button.current?.focus(); }}>×</button></header>
      <p>{mark.description}</p>
    </div>
  </>;
}

type Cue = { mark: SeatMark; slot: number; rows: number; change: 'gain' | 'spend'; arrival?: boolean };
interface Props { marks: SeatMark[]; actor: Player; history?: BoardCue[]; connected: boolean; reduced: boolean; big?: boolean }

export function SeatMarks({ marks, actor, history, connected, reduced, big = false }: Props) {
  const previous = useRef<{ id: number; charId: string; lastCue: number; marks: SeatMark[] } | null>(null);
  const [burst, setBurst] = useState<{ seq: number; cues: Cue[] } | null>(null);
  const serial = useRef(0);
  const timer = useRef<number>();
  useEffect(() => () => window.clearTimeout(timer.current), []);

  // Compare resolved public counts. Selection, snapshot clones and first paint are silent.
  useLayoutEffect(() => {
    const before = previous.current;
    const lastCue = history?.[history.length - 1]?.id ?? 0;
    previous.current = connected && actor.alive ? { id: actor.id, charId: actor.charId, lastCue, marks } : null;
    if (!before || !connected || !actor.alive || before.id !== actor.id || before.charId !== actor.charId || reduced || document.hidden) {
      if (burst) setBurst(null);
      window.clearTimeout(timer.current);
      return;
    }
    const cues: Cue[] = [];
    const prior = new Map(before.marks.map(m => [m.id, m]));
    const next = new Map(marks.map(m => [m.id, m]));
    marks.forEach((mark, slot) => {
      const a = prior.get(mark.id)?.count ?? (prior.has(mark.id) ? 1 : 0);
      const b = mark.count ?? 1;
      if (a === b) return;
      const arrival = mark.kind === 'jian' && b > a && history?.some(event =>
        event.id > before.lastCue && event.kind === 'place-jian' && event.pid === actor.id);
      cues.push({ mark, slot, rows: marks.length, change: b > a ? 'gain' : 'spend', arrival });
    });
    before.marks.forEach((mark, slot) => {
      if (!next.has(mark.id)) cues.push({ mark, slot, rows: before.marks.length, change: 'spend' });
    });
    if (!cues.length) return;
    window.clearTimeout(timer.current);
    setBurst({ seq: ++serial.current, cues });
    timer.current = window.setTimeout(() => setBurst(null), cues.some(cue => cue.arrival) ? 1100 : 640);
  });
  return <div className="status-band seat-tokens" style={{ '--mark-rows': Math.max(1, marks.length) } as CSSProperties} role="group" aria-label={marks.length ? `状态：${marks.map(seatMarkName).join('、')}` : undefined} aria-hidden={!marks.length || undefined}>
    {marks.map(mark => {
      if (!mark.status) return <MarkButton key={mark.id} mark={mark} />;
      // The engine switches marks on awakening, but the same pet keeps its perch.
      const key = mark.id.replace(/\/familiar(?:Dormant|Level)$/, '/familiar');
      return <DraggableFamiliarPet key={key} status={mark.status} fallbackAsset={mark.asset} label={seatMarkName(mark)} seat={actor.seat} big={big} reduced={reduced} />;
    })}
    {burst?.cues.map(({ mark, slot, rows, change, arrival }) => <span key={`${burst.seq}-${mark.id}`} aria-hidden="true" className={`mark-cue mark-${change}`}
      data-mark-kind={mark.kind} data-mark-effect={`${mark.kind}-${change}`} style={{ '--mark-slot': slot, '--mark-rows': rows, '--mark-wait': arrival ? '460ms' : '0ms' } as CSSProperties}>
      {change === 'spend' && <span className="spent-fragment"><Token mark={mark} /></span>}
      <i className="mark-ripple" /><i className="file-glint" /><i className="file-glint" /><i className="file-glint" />
    </span>)}
  </div>;
}
