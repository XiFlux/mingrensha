import { useEffect, useRef, useState } from 'react';
import { CARD_DEFS } from '../game/cards';
import { charOf, displayOf, formOf, SEAT_LABEL, type Form } from '../game/characters';
import type { FxHurt, Player } from '../game/types';
import { currentSkills, JIANG_SKILLS } from '../game/skills';
import { HealthRail } from './HealthRail';
import { CUTIN_MS } from './skillTimeline';
import { RoleBadge, type BadgeRole } from './RoleBadge';

/** 立绘：加载失败时明确标注缺失，不用占位图冒充 */
export function Portrait({ charId, dead = false, awakened = false }: { charId: string; dead?: boolean; awakened?: Form }) {
  const ch = { ...charOf(charId), ...displayOf(charId, awakened) };
  const [missing, setMissing] = useState(false);
  useEffect(() => setMissing(false), [charId, awakened]);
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
    <div className="portrait">
      <img src={ch.portrait} alt={`${ch.name}立绘`} style={{ objectPosition: ch.focus }} onError={() => setMissing(true)} draggable={false} />
    </div>
  );
}

interface SeatProps {
  player: Player;
  isTurn: boolean;
  phaseText: string | null;
  targetable: boolean;
  targeted: boolean;
  aimedAt: boolean;
  hurt: FxHurt | null;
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
  /** 受张啸林【附敌】限制：如“张啸林·基本” */
  fudiBy?: string[];
}

export function Seat({ player, isTurn, phaseText, targetable, targeted, aimedAt, hurt, onClick, big, dying, badge, note, onGuessRole, reduced = false, fudiBy = [] }: SeatProps) {
  // 立绘形态：觉醒（蓝萍）或任务结局（汪精卫）
  const awakened = formOf(player);
  // 立绘的变化已在三秒全屏演出中完成；回桌后不再重复翻牌。
  const [shownAwake, setShownAwake] = useState(awakened);
  useEffect(() => {
    if (awakened === shownAwake) return;
    if (reduced) {
      setShownAwake(awakened);
      return;
    }
    // 本人选定觉醒选项后直接落位；电脑等待全屏演出结束后接上新立绘。
    const wait = player.isHuman ? 0 : CUTIN_MS;
    const timer = window.setTimeout(() => setShownAwake(awakened), wait);
    return () => window.clearTimeout(timer);
  }, [awakened, shownAwake, reduced, player.isHuman]);
  const ch = { ...charOf(player.charId), ...displayOf(player.charId, shownAwake) };
  const [hurtKey, setHurtKey] = useState<number | null>(null);
  useEffect(() => {
    if (!hurt || hurt.playerId !== player.id) {
      setHurtKey(null);
      return;
    }
    if (hurt && hurt.playerId === player.id) {
      setHurtKey(hurt.key);
      const t = window.setTimeout(() => setHurtKey(null), 650);
      return () => window.clearTimeout(t);
    }
  }, [hurt, player.id]);

  const cls = [
    'seat',
    // 用 seat-pos- 前缀，避免与旧的 .seat-top 规则撞名（曾导致正上方座位无法点选）
    `seat-pos-${player.seat}`,
    big ? 'seat-big' : '',
    isTurn ? 'is-turn' : '',
    targetable ? 'is-targetable' : '',
    targeted ? 'is-targeted' : '',
    aimedAt ? 'is-aimed' : '',
    player.alive ? '' : 'is-dead',
    hurtKey !== null ? 'is-hurt' : '',
    dying ? 'is-dying' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const hp = Math.max(0, player.hp);
  // 虚拟牌不算手牌：手牌数只显示实体牌
  const realN = player.hand.filter((c) => !c.virtual).length;
  const jianN = player.alive ? player.jian?.length ?? 0 : 0;
  const marks = [...(player.meng ? ['盟'] : []), ...(jianN ? [`奸 ${jianN} 张`] : []), ...fudiBy.map((f) => `附敌 ${f}`)];
  const ownSkills = [...currentSkills(player), ...(player.team==='landlord' ? [{id:'bahu',name:'跋扈',tag:'模式技能',text:'准备阶段先摸一张；本回合普通杀的次数上限 +1。先结算此模式摸牌，再处理人物准备技能。'}] : [])];
  const derived = JIANG_SKILLS.filter((s) => (s.id === 'chongyan' && player.chongyan) || (s.id === 'yuhuo' && player.yuhuo));
  // 只有本人在场上常驻显示技能签；其他角色点击头像展开技能卡
  const activeSkills = big ? [...ownSkills, ...derived] : [];
  const [infoOpen, setInfoOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!infoOpen) return;
    const close = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setInfoOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setInfoOpen(false);
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', esc);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', esc);
    };
  }, [infoOpen]);
  useEffect(() => {
    if (targetable) setInfoOpen(false);
  }, [targetable]);
  const label = `${badge && badge.text !== '？' ? `${badge.guessed ? '猜测' : ''}${badge.text} ` : ''}${ch.name}，体力 ${hp}/${player.maxHp}，手牌 ${realN} 张${marks.length ? '，' + marks.join('、') : ''}${targetable ? '，可选为目标' : ''}`;

  return (
    <div className={cls} aria-label={label} ref={rootRef}>
      <div className="seat-frame">
        <Portrait charId={player.charId} dead={!player.alive} awakened={shownAwake} />
        <span className="deco-corner tl" />
        <span className="deco-corner tr" />
        {!badge && <span className="seat-no">{SEAT_LABEL[player.id]}</span>}
        {(!!marks.length || (!big && !!derived.length)) && (
          <div className="seat-marks">
            {player.meng && (
              <span className="mark-meng-icon" title="盟：可调整蒋介石所用牌的目标；持续至其下次摸牌阶段开始">
                <img src="assets/ui/mark-meng.png" alt="盟" draggable={false} />
                <b>盟</b>
              </span>
            )}
            {player.alive && fudiBy.map((f) => (
              <span key={f} className="mark-disaster mark-fudi" title={`附敌：不能对${f.split('·')[0]}使用、也不能响应其${f.split('·')[1]}牌`}>
                附敌·{f.split('·')[1]}
              </span>
            ))}
            {jianN > 0 && (
              <span className="mark-jian" title={`奸：${jianN} 张背面朝上的牌（王亚樵【除奸】）`}>
                <i aria-hidden />
                <b>奸</b>
                <em>{jianN}</em>
              </span>
            )}
            {!big &&
              derived.map((s) => (
                <span key={s.id} className="mark-disaster" title={`${s.name}：${s.text}`}>
                  {s.name}
                </span>
              ))}
          </div>
        )}
        {!player.alive && <div className="seat-dead">阵亡</div>}
        {hurtKey !== null && (
          <div className="hurt-num" key={hurtKey}>
            −{hurt?.amount ?? 1}
          </div>
        )}
        <EquipIcons player={player} />
        <span className="seat-name">{ch.name}</span>
      </div>
      {player.alive && (
        <span className="hand-chip" title={`手牌 ${realN} 张`} aria-label={`手牌 ${realN} 张`}>
          <b>{realN}</b>
        </span>
      )}
      <div className={`seat-side ${activeSkills.length ? 'has-skills' : ''}`}>
        <HealthRail hp={player.hp} maxHp={player.maxHp} />
        {!!activeSkills.length && <span className="seat-skills" aria-label="当前技能">{activeSkills.map(s => <span key={s.id} className={`seat-skill ${s.derived ? 'derived' : ''} ${s.id === 'huidi' && player.huidiUsed ? 'spent' : ''}`} title={`${s.name} · ${s.tag}${s.id === 'huidi' && player.huidiUsed ? '（本局已使用）' : ''}\n${s.text}`}>{s.name}</span>)}</span>}
      </div>
      {targetable && <button className="seat-target" type="button" onClick={onClick} aria-label={label} aria-pressed={targeted} />}
      {!targetable && (
        <button className="seat-info-btn" type="button" aria-expanded={infoOpen} aria-label={`查看${ch.name}的技能与装备`} title="点击查看技能与装备" onClick={() => setInfoOpen((v) => !v)} />
      )}
      {infoOpen && <SkillCard player={player} skills={[...ownSkills, ...derived]} pos={player.seat} />}
      {badge && (onGuessRole ? <button type="button" className="seat-role-button" onClick={e => { e.stopPropagation(); onGuessRole(e.currentTarget); }} aria-label={`标注${ch.name}身份，${badge.guessed ? `当前猜测${badge.text}` : '尚未猜测'}`} title={badge.guessed ? `你的猜测：${badge.text}，点击修改` : '身份未公开，点击添加你的猜测'}><RoleBadge role={badge.role} guessed={badge.guessed} /></button> : <span className="seat-role-static"><RoleBadge role={badge.role} label={player.team ? `${player.logicalSeat}号 · ${badge.text}` : undefined} /></span>)}
      {phaseText && <div className="seat-phase">{phaseText}</div>}

      {targeted && <div className="target-tag">目标</div>}
      {note && <div className="seat-note">{note}</div>}
    </div>
  );
}

/** 装备：2×2 文字格，左上武器、右上防具、左下 +1、右下 −1；武器与防具用至多三字的简称，空槽留白。详情见悬停说明。 */
function EquipIcons({ player }: { player: Player }) {
  if (!player.alive) return null;
  const e = player.equips;
  if (!e.weapon && !e.armor && !e.plus && !e.minus) return null;
  const cell = (slot: 'weapon' | 'armor' | 'plus' | 'minus') => {
    const c = e[slot];
    if (!c) return <span key={slot} className={`eq-cell eq-${slot} eq-empty`} aria-hidden />;
    const def = CARD_DEFS[c.kind];
    const text = slot === 'plus' ? '+1' : slot === 'minus' ? '−1' : def.name.slice(0, 3);
    return (
      <span key={slot} className={`eq-cell eq-${slot}`} title={`${def.name}：${def.text}`} aria-label={def.name}>
        {text}
      </span>
    );
  };
  return (
    <div className="equip-grid" aria-label="装备">
      {(e.weapon || e.armor) && [cell('weapon'), cell('armor')]}
      {(e.plus || e.minus) && [cell('plus'), cell('minus')]}
    </div>
  );
}

/** 点击头像展开的技能卡：名人简介、势力与技能说明 */
function SkillCard({ player, skills, pos }: { player: Player; skills: { id: string; name: string; tag: string; text: string; derived?: boolean }[]; pos: string }) {
  const ch = { ...charOf(player.charId), ...displayOf(player.charId, formOf(player)) };
  const huidiUsed = player.huidiUsed;
  const equips = (['weapon', 'armor', 'plus', 'minus'] as const).flatMap((slot) => (player.equips[slot] ? [player.equips[slot]!] : []));
  return (
    <div className={`skill-card skill-card-${pos}`} role="dialog" aria-label={`${ch.name}的技能`}>
      <header>
        <strong>{ch.name}</strong>
        <span className="skill-card-faction">{ch.faction}</span>
      </header>
      <p className="skill-card-brief">{ch.brief}</p>
      {skills.length ? (
        <ul>
          {skills.map((s) => (
            <li key={s.id} className={s.derived ? 'derived' : ''}>
              <div className="skill-card-name">
                <b>{s.name}</b>
                <em>{s.tag}</em>
                {s.id === 'huidi' && huidiUsed && <em className="spent">已使用</em>}
              </div>
              <p>{s.text}</p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="skill-card-empty">暂无技能（白板角色）</p>
      )}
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
    </div>
  );
}
