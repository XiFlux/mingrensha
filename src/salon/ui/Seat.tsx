import { usesMechanic } from '../packages/mechanics';
import { effectArt, packageCharacter, usePackageRevision } from '../packages/catalog';
import type { Member } from '../online/types';
import { TEAM_NAMES } from '../game/modes';
import { UiIcon } from './UiIcon';
import { SeatMarks, publicSeatMarks, romanCount, seatMarkName, type SeatMark } from './SeatMarks';
import { SkillStatus } from './SkillStudio';
import { SeatTurnFrame } from './SeatTurnFrame';
import { CloudVeil, GuardImpact, InvocationArt, SkillSeal, VerdictFrame } from './PortraitEffects';
import { SkillText } from './SkillText';
import { createPortal } from 'react-dom';
import { memo, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { refreshSeatLayout, setSeatFrame } from '../scene/vfx/domAnchors';
import { CARD_DEFS } from '../game/cards';
import { handLimitBreakdown } from '../game/reducer';
import { charOf, displayOf, formOf, SEAT_LABEL, type Form } from '../game/characters';
import type { HitImpact } from './useHitImpacts';
import type { Player, GameState } from '../game/types';
import { currentSkills, JIANG_SKILLS } from '../game/skills';
import { HealthRail } from './HealthRail';
import type { BadgeRole } from './RoleBadge';
import { SeatInsignia } from './SeatInsignia';
import {HandLimitInfo,type LimitBreakdown} from './HandLimitInfo';

/** 立绘：加载失败时明确标注缺失，不用占位图冒充 */
export const Portrait = memo(function Portrait({ charId, dead = false, awakened = false, gallery = false }: { charId: string; dead?: boolean; awakened?: Form; gallery?: boolean }) {
  const revision=usePackageRevision();
  const ch = useMemo(() => ({ ...charOf(charId), ...displayOf(charId, awakened) }), [charId, awakened,revision]);
  const [failed,setFailed]=useState<string[]>([]);
  const portrait=[ch.portrait,...ch.fallbacks].find(url=>url&&!failed.includes(url));
  const missing=!portrait;
  useEffect(()=>setFailed(list=>list.length?[]:list),[ch.portrait]);
  if (missing && dead) {
    return <div className="portrait missing" style={{ background: `linear-gradient(160deg, ${ch.tone[0]}, ${ch.tone[1]})` }} />;
  }
  if (missing) {
    return (
      <div className="portrait missing" style={{ background: `linear-gradient(160deg, ${ch.tone[0]}, ${ch.tone[1]})` }}>
        <div className="missing-note">
          <strong>立绘缺失</strong>
          <span>{ch.portrait.split('/').pop()}</span>
        </div>
      </div>
    );
  }
  return (
    <div className="portrait" data-character={charId} style={{ background: `linear-gradient(160deg, ${ch.tone[0]}, ${ch.tone[1]})` }}>
      <img key={portrait} src={portrait} alt={`${ch.name}立绘`} style={gallery ? ch.galleryStyle : ch.frameStyle} onError={() => {if(portrait)setFailed(v=>[...v,portrait]);}} draggable={false} />
    </div>
  );
});

interface SeatProps {
  member?: Member;
  host?: boolean;
  tableState?: GameState;
  connected?: boolean;
  incomingArmor?: number;
  player: Player;
  isTurn: boolean;
  phaseText: string | null;
  targetable: boolean;
  allowInspect?: boolean;
  targeted: boolean;
  aimedAt: boolean;
  hits: HitImpact[];
  displayHp:number;
  displayArmor:number;
  dodgeKey?: number;
  onClick?: () => void;
  big?: boolean;
  /** 濒死中 */
  dying?: boolean;
  /** 身份标识（身份场） */
  badge?: { text: string; role: BadgeRole; guessed?: boolean } | null;
  onGuessRole?: (anchor: HTMLButtonElement) => void;
  /** 角色框下方的小字说明，如距离 */
  note?: string | null;
  /** 减少动态效果时跳过觉醒动画 */
  reduced?: boolean;
  /** 正在选目标时不可选：压暗 */
  dimmed?: boolean;
  /** 压暗时点击：说明原因 */
  onBlockedClick?: () => void;
  /** 刚发动的技能名 */
  flash?: { name: string; key: number; skill: string; guardBroken?: boolean };
  judgmentSource?: number;
  /** 受张啸林【附敌】限制：如“张啸林·基本” */
  fudiBy?: string[];
  /** 真实装备槽保留布局，飞牌落位前暂不重复显示牌名。 */
  arrivingEquipIds?: Set<string>;
  buildingCount?: number;
  buildingThreshold?: number;
  buildingParticipants?: string[];
}

export function Seat({ player, tableState, member, host, connected = true, incomingArmor=0, isTurn, phaseText, targetable, allowInspect = true, targeted, aimedAt, hits, displayHp, displayArmor, dodgeKey, onClick, big, dying, badge, note, onGuessRole, reduced = false, fudiBy = [], dimmed = false, onBlockedClick, flash, judgmentSource, arrivingEquipIds, buildingCount=0,buildingThreshold=0,buildingParticipants=[] }: SeatProps) {
  // 立绘形态：觉醒（蓝萍）或任务结局（汪精卫）
  const awakened = player.packForm??(player.lp || player.wjw ? formOf(player) : false);
  const ch = useMemo(() => displayOf(player.charId, awakened), [player.charId, awakened]);
  // GameScreen 统一控制事件寿命；角色框只展示本次有效的受伤反馈。
  const activeHurt = hits[hits.length-1];
  const visiblyAlive = player.alive || (displayHp > 0 && displayHp > player.hp);
  const recoil = activeHurt?.tier === 'heavy' || activeHurt?.tier === 'lethal' ? 19 : 11;
  const hitStyle = activeHurt && {
    '--hit-dx':activeHurt.dx*recoil+'px', '--hit-dy':activeHurt.dy*recoil+'px',
    '--hit-rx':-activeHurt.dy*12+'deg', '--hit-ry':activeHurt.dx*14+'deg',
  } as CSSProperties;
  const turnDescription = useId();
  const activePhase = isTurn && player.alive ? phaseText : null;

  const cls = [
    'seat',
    // 用 seat-pos- 前缀，避免与旧的 .seat-top 规则撞名（曾导致正上方座位无法点选）
    `seat-pos-${player.seat}`,
    big ? 'seat-big' : '',
    isTurn ? 'is-turn' : '',
    dimmed ? 'is-dimmed' : '',
    targetable ? 'is-targetable' : '',
    targeted ? 'is-targeted' : '',
    aimedAt ? 'is-aimed' : '',
    visiblyAlive ? '' : 'is-dead',
    activeHurt ? 'is-hurt' : '',
    flash ? 'is-invoking' : '',
    dying ? 'is-dying' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const hp = Math.max(0, displayHp);
  // 虚拟牌不算手牌：手牌数只显示实体牌
  const realN = player.hand.filter((c) => !c.virtual).length;
  const [infoOpen, setInfoOpen] = useState(false);
  const needsLimit = infoOpen || !!player.choujianDebt;
  const handLimitInfo = useMemo(() => needsLimit && tableState ? handLimitBreakdown(tableState, player.id) : undefined, [tableState, player.id, needsLimit]);
  const marks = publicSeatMarks(player, fudiBy, Boolean(handLimitInfo?.fixed), tableState?.players);
  const mist = marks.find(mark => mark.mist)?.mist;
  const guardBreakId = tableState?.boardCues?.reduce((last, cue) =>
    cue.kind === 'skill-activation' && cue.pid === player.id && cue.guardBroken ? cue.id : last, 0) ?? 0;
  const artwork = packageCharacter(player.charId);
  const mistBank = effectArt(artwork, 'field.cloudbank');
  const skillBinding = flash && 'skill.' + flash.skill;
  const skillPreset = skillBinding && artwork?.presentation?.effects?.[skillBinding]?.preset;
  const skillSeal = skillBinding && effectArt(artwork, skillBinding);
  const still = reduced || !connected;
  const ownSkills = infoOpen ? [...currentSkills(player), ...(player.team==='landlord' ? [{id:'bahu',name:'跋扈',tag:'模式技能',text:'准备阶段先摸一张；本回合普通杀的次数上限 +1。先结算此模式摸牌，再处理人物准备技能。'}] : [])] : [];
  const derived = JIANG_SKILLS.filter((s) => (s.id === 'chongyan' && player.chongyan) || (s.id === 'yuhuo' && player.yuhuo));
  const rootRef = useRef<HTMLDivElement>(null);
  const frameRef = useCallback((frame: HTMLDivElement | null) => setSeatFrame(player.id, frame), [player.id]);
  useLayoutEffect(() => refreshSeatLayout(player.id), [player.id, player.seat, big, still]);
  useLayoutEffect(() => {
    if (!activeHurt || still) return;
    const frame = rootRef.current?.querySelector('.seat-frame');
    for (const animation of frame?.getAnimations() ?? []) {
      if (animation instanceof CSSAnimation && animation.animationName === 'seat-recoil') animation.currentTime = 0;
    }
  }, [activeHurt?.key, still]);
  const infoRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!infoOpen) return;
    const close = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node) && !infoRef.current?.contains(e.target as Node)) setInfoOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      setInfoOpen(false);
      rootRef.current?.querySelector<HTMLButtonElement>('.seat-info-btn')?.focus();
    };
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', esc, true);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', esc, true);
    };
  }, [infoOpen]);
  useEffect(() => {
    if (targetable || !allowInspect) setInfoOpen(false);
  }, [targetable, allowInspect]);
  const markSummary = marks.map(seatMarkName).join('、');
  const label = `${badge && badge.text !== '？' ? `${badge.guessed ? '猜测' : ''}${badge.text} ` : ''}${ch.name}，体力 ${hp}/${player.maxHp}，手牌 ${realN} 张${markSummary ? '，' + markSummary : ''}${targetable ? '，可选为目标' : ''}`;

  return (
    <div className={cls} style={hitStyle} data-hit-tier={activeHurt?.tier} aria-label={label} ref={rootRef} data-still={still || undefined}>
      <div className="seat-frame" ref={frameRef}>
        <Portrait charId={player.charId} dead={!visiblyAlive} awakened={awakened} />
        {player.alive && <CloudVeil key={player.charId} mist={mist} bank={mistBank}
          leaf={effectArt(artwork,'field.leaf')} still={still} />}
        {flash && player.alive && !still && <InvocationArt key={flash.key} preset={skillPreset} />}
        <span className="deco-corner tl" />
        <span className="deco-corner tr" />
        {!badge && <span className="seat-index" role="img" aria-label={SEAT_LABEL[player.id]} title={SEAT_LABEL[player.id]}>
          <span aria-hidden="true">{String(player.id + 1).padStart(2, '0')}</span>
        </span>}
        {!visiblyAlive && <div className="seat-dead">阵亡</div>}
        {dodgeKey !== undefined && !activeHurt && <div role="status" className="dodge-mark" key={dodgeKey}>闪避</div>}
        {hits.map((hit,i) => <div className="hurt-num" key={hit.key} data-tier={hit.tier} data-severe={hit.amount>=2 || undefined}
          style={{'--hit-offset':-i*20+'px'} as CSSProperties} role="status">
          {hit.amount > 0 && <span><small>体力</small>−{hit.amount}</span>}
          {hit.armor > 0 && <span className="blocked-armor">−{hit.armor} 甲</span>}
        </div>)}
        <EquipIcons player={player} arriving={arrivingEquipIds} />

        <span className="name-shade" aria-hidden="true" />
        <span className="seat-name">{ch.name}</span>
      </div>
      {player.alive && <GuardImpact key={player.charId + "-impact"} impactId={guardBreakId} bank={mistBank ?? effectArt(artwork, 'field.guard')} still={still} />}
      {player.alive && <VerdictFrame key={player.charId} marks={marks} recorder={judgmentSource}
        inspectable={allowInspect && !targetable && !dimmed} still={still} />}
      <SeatMarks marks={marks.filter(mark => !mark.verdict && !mark.mist)} actor={player} history={tableState?.boardCues} connected={connected} reduced={reduced} big={big} />
      <span className="seat-state-glow" aria-hidden="true" />
      {activePhase && <SeatTurnFrame id={turnDescription} name={ch.name} phase={activePhase} reduced={reduced} />}
      <div className="seat-side">
        <HealthRail hp={displayHp} maxHp={player.maxHp} lost={activeHurt?.amount} />
        {(displayArmor>0||incomingArmor>0||!!activeHurt?.armor) && <span className={`armor-points has-armor${incomingArmor>0?' receiving-armor':''}${activeHurt?.armor?' armor-hit':''}`} role="img" aria-label={`护甲 ${displayArmor}`} title={`独立护甲 ${displayArmor} 点；每点抵挡1点伤害，失去体力不扣甲`}><img className="armor-art" src="assets/ui/armor-shield-v1.png" alt="" draggable={false}/><b>{Math.max(0,displayArmor-incomingArmor)||(activeHurt?.armor ? '0' : '')}</b></span>}
        {usesMechanic(player,'place-building')&&<span className={`building-chip${buildingCount>=buildingThreshold&&buildingThreshold>0?' is-ready':''}`} aria-label={`楼 ${buildingCount} 张，结束阶段条件：楼数不小于 ${buildingThreshold}`} title={`楼 ${buildingCount} 张；结束阶段楼数≥${buildingThreshold}时弃置${buildingThreshold}张楼，仅本回合实际供楼且存活的参与者各选1项奖励。参与者：${buildingParticipants.join('、')||'无'}。楼不是手牌，牌面仅许家印可查看。`}><img src="assets/ui/building-house-v1.png" alt="" draggable={false}/><b>{buildingCount}/{buildingThreshold}</b></span>}
        {player.alive && <span className="hand-chip" data-empty={realN === 0 || undefined} data-digits={String(realN).length}
          role="img" title={`手牌 ${realN} 张`} aria-label={`手牌 ${realN} 张`}>
          <svg viewBox="0 0 28 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
            <path d="m3 6 5-3 5 9-4 2zM9 3l5-2 3 10-5 2z" fill="#393029" />
            <path d="m16 2 8 1-1.5 11-8-1z" fill="#b99a67" /><path d="m19.5 6 1.3 2-1.7 1.7-1.3-2z" fill="#35281d" stroke="none"/>
          </svg>
          <b aria-hidden="true">{realN}</b>
        </span>}
      </div>
      {targetable && <span className="seat-aim-glyph" data-selected={targeted} aria-hidden="true">
        <svg viewBox="0 0 36 42"><path className="aim-metal" d="M18 1 31 12v12L18 40 5 24V12Z"/><path className="aim-inlay" d="m18 5 10 9v9L18 35 8 23v-9z"/>
          {targeted ? <path className="aim-stroke" d="m11 20 5 5 10-12"/> : <path className="aim-stroke" d="m11 15 7 6 7-6m-14 7 7 6 7-6"/>}
        </svg>
      </span>}
      {targetable && <button className="seat-target" type="button" onClick={onClick} aria-label={label} aria-pressed={targeted} title={markSummary || undefined} aria-describedby={activePhase ? turnDescription : undefined} />}
      {!targetable && allowInspect && (
        <button className="seat-info-btn" type="button" aria-expanded={infoOpen} aria-label={`查看${ch.name}的技能与装备`} aria-describedby={activePhase ? turnDescription : undefined} title={[ activePhase && `${ch.name}的回合 · ${activePhase}`, markSummary, '点击查看技能与装备' ].filter(Boolean).join(' · ')} onClick={() => (dimmed && onBlockedClick ? onBlockedClick() : setInfoOpen((v) => !v))} />
      )}
      {allowInspect&&targetable&&member&&<button className="net-seat-inspect" aria-label={'查看'+member.name+'的玩家资料'} onClick={()=>setInfoOpen(true)}><UiIcon name="info" size={16}/></button>}
      {infoOpen && <SkillCard member={member} host={host} marks={marks} tableState={tableState} player={player} skills={[...ownSkills, ...derived]} anchor={rootRef} panel={infoRef} onClose={() => { setInfoOpen(false); rootRef.current?.querySelector<HTMLButtonElement>('.seat-info-btn')?.focus(); }} handLimitInfo={handLimitInfo} />}
      {badge && <SeatInsignia role={badge.role} guessed={badge.guessed} seat={player.logicalSeat ?? player.id + 1}
        characterName={ch.name} onGuess={onGuessRole} open={Boolean(player.roleOpen)} connected={connected} reduced={reduced} />}

      {targeted && !targetable && <div className="target-tag">目标</div>}
      {note && <div className="seat-under"><div className="seat-note">{note}</div></div>}
      {flash && (
        <div className="skill-flash" key={flash.key} aria-hidden="true" data-reduced={reduced || undefined} data-preset={skillPreset} data-guard-break={flash.guardBroken || undefined}>
          <svg className="skill-flash-frame" viewBox="0 0 132 48" preserveAspectRatio="none" aria-hidden="true">
            <path className="skill-frame-metal" d="M1 24 13 14l5-8h34l5-3h18l5 3h34l5 8 12 10-12 10-5 8H80l-5 3H57l-5-3H18l-5-8Z"/>
            <path className="skill-frame-enamel" d="m5 24 10-8 5-8h33l5-3h16l5 3h33l5 8 10 8-10 8-5 8H79l-5 3H58l-5-3H20l-5-8Z"/>
            <path className="skill-frame-wire" d="M20 11h30l5-2m22 0 5 2h30M20 37h30l5 2m22 0 5-2h30"/>
            <path className="skill-flash-wing wing-left" d="m6 24 10-7-4 7 4 7Zm11 0 4-3 3 3-3 3Z"/>
            <path className="skill-flash-wing wing-right" d="m126 24-10-7 4 7-4 7Zm-11 0-4-3-3 3 3 3Z"/>
          </svg>
          {skillSeal && <img className="invocation-seal" src={skillSeal} alt="" draggable={false} />}
          <strong>{flash.name}</strong>
        </div>
      )}
    </div>
  );
}

/** 装备简称：超过三字的装备名 */
const EQUIP_SHORT: Partial<Record<string, string>> = { shinjibag: '背包' };

/** 装备：单行贴在立绘最底部（姓名牌上沿），依次为武器、防具、+1、−1；只显示已装备的格。详情见悬停说明。 */
function EquipIcons({ player, arriving }: { player: Player; arriving?: Set<string> }) {
  if (!player.alive) return null;
  const e = player.equips;
  if (!e.weapon && !e.armor && !e.plus && !e.minus) return null;
  const cell = (slot: 'weapon' | 'armor' | 'plus' | 'minus') => {
    const c = e[slot];
    if (!c) return null;
    const def = CARD_DEFS[c.kind];
    const text = slot === 'plus' ? '+1' : slot === 'minus' ? '−1' : EQUIP_SHORT[c.kind] ?? def.name.slice(0, 3);
    return (
      <span key={slot} className={`eq-cell eq-${slot}${arriving?.has(c.id)?' is-arriving':''}`} title={`${def.name}：${def.text}`} aria-label={def.name}>
        {text}
      </span>
    );
  };
  return (
    <div className="equip-grid" aria-label="装备">
      {(['weapon', 'armor', 'plus', 'minus'] as const).map(cell)}
    </div>
  );
}

/** 点击头像展开的技能卡：名人简介、势力与技能说明 */
function SkillCard({ player, tableState, member, host, marks, skills, anchor, panel, onClose, handLimitInfo }: { tableState?:GameState; member?:Member; host?:boolean; player: Player; marks: SeatMark[]; skills: { id: string; name: string; tag: string; text: string; derived?: boolean }[]; anchor: RefObject<HTMLDivElement>; panel: RefObject<HTMLDivElement>; onClose: () => void; handLimitInfo?:LimitBreakdown }) {
  const ch = { ...charOf(player.charId), ...displayOf(player.charId, formOf(player)) };
  const equips = (['weapon', 'armor', 'plus', 'minus'] as const).flatMap((slot) => (player.equips[slot] ? [player.equips[slot]!] : []));
  useLayoutEffect(() => {
    const pop = panel.current;
    const seat = anchor.current;
    if (!pop || !seat) return;
    function position() {
      if (!pop || !seat) return;
      const box = seat.getBoundingClientRect();
      const width = pop.offsetWidth, height = pop.offsetHeight;
      const roomRight = window.innerWidth - box.right;
      const x = roomRight >= width + 28 || roomRight > box.left ? box.right + 16 : box.left - width - 16;
      pop.style.left = Math.max(12, Math.min(x, window.innerWidth - width - 12)) + 'px';
      pop.style.top = Math.max(12, Math.min(box.top + (box.height - height) / 2, window.innerHeight - height - 12)) + 'px';
    }
    position();
    const observer = new ResizeObserver(position);
    observer.observe(pop);
    observer.observe(seat);
    window.addEventListener('resize', position);
    pop.focus({ preventScroll: true });
    return () => { observer.disconnect(); window.removeEventListener('resize', position); };
  }, [panel, anchor]);
  return createPortal(
    <div className="skill-card skill-dossier" ref={panel} role="dialog" tabIndex={-1} aria-label={`${ch.name}的技能`}>
      <header className="dossier-head">
        <img src={ch.portrait} alt="" style={ch.frameStyle} />
        {member?<div className="net-player-head"><strong>{member.name}</strong><span>{[player.logicalSeat+'号位',player.team&&TEAM_NAMES[player.team],host?'房主':'',member.left?'电脑接管':member.bot?'电脑':!member.connected?'暂时离线':player.isHuman?'我':'在线'].filter(Boolean).join(' · ')}</span></div>:<div><span className="skill-card-faction">{ch.faction}</span><strong>{ch.name}</strong></div>}
        <button className="sheet-close" type="button" onClick={onClose} aria-label="关闭技能详情">×</button>
      </header>
      <div className="dossier-body">
      {member&&<div className="net-dossier-character"><strong>{ch.name}</strong><span>{ch.faction} · 角色技能</span></div>}
      {skills.length ? (
        <ul>
          {skills.map((s) => (
            <li key={s.id} className={s.derived ? 'derived' : ''}>
              <div className="skill-card-name">
                <SkillSeal character={player.charId} skill={s.id} />
                <b>{s.name}</b>
                {!(tableState && (s.id === 'xiongbo' || s.id === 'huidi') && s.tag === '限定技') && <em>{s.tag}</em>}
                {tableState && <SkillStatus id={s.id} p={player} s={tableState}/>}
                {(s.id === 'bingjian' && player.bingjianUsed) && <em className="spent">已使用</em>}
              </div>
              <SkillText skill={s} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="skill-card-empty">本局无角色技能</p>
      )}
      {marks.some(m => m.kind !== 'chongyan' && m.kind !== 'yuhuo') && <>
        <h4 className="skill-card-sub">身上标记</h4>
        <ul>{marks.filter(m => m.kind !== 'chongyan' && m.kind !== 'yuhuo').map(m => <li key={m.id}>
          <div className="skill-card-name"><b>{m.label}{m.count && m.count > 1 ? ' · ' + romanCount(m.count) : ''}</b></div>
          <p>{m.description}</p>
        </li>)}</ul>
      </>}
      {player.alive && equips.length > 0 && (
        <>
          <h4 className="skill-card-sub">装备</h4>
          <ul>
            {equips.map((c) => (
              <li key={c.id}>
                <div className="skill-card-name">
                  <b>{CARD_DEFS[c.kind].name}</b>
                </div>
                <p>{CARD_DEFS[c.kind].text}</p>
              </li>
            ))}
          </ul>
        </>
      )}
      {handLimitInfo && <HandLimitInfo info={handLimitInfo} compact />}
      </div>
    </div>, document.body
  );
}
