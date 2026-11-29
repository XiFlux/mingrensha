import { memo, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Card } from '../game/types';
import type { Usability } from '../game/reducer';
import { CardFace } from './CardFace';

interface Props {
  cards: Card[];
  arriving?: Set<string>;
  selectedIds: string[];
  committingCardId?: string;
  /** play：单选出牌；discard：多选弃牌 */
  mode: 'play' | 'discard';
  usable: (c: Card) => Usability;
  interactive: boolean;
  onSelect: (id: string) => void;
  /** 动态效果偏好；新增牌飞行统一由 CardTransferLayer 处理 */
  reduced: boolean;
  /** 悬停或键盘聚焦某张牌时通知外层显示卡牌详情（离开时为 null） */
  onPreview?: (id: string | null) => void;
  /** 本人看不清的墨水牌：只画墨团，不露牌面 */
  isInkHidden?: (c: Card) => boolean;
  zone?: 'hand'|'building';
}

/** 弧形手牌：根据可用宽度重算间距，张数增加时收紧重叠而不溢出 */
export const Hand = memo(function Hand({ cards, arriving, selectedIds, committingCardId, mode, usable, interactive, onSelect, reduced, onPreview, isInkHidden, zone='hand' }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 900, cw: 132 });

  const firstCardId = cards[0]?.id;
  const availability = useMemo(() => cards.map(usable), [cards, usable]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const probe = el.querySelector<HTMLElement>('.hand-card');
    const measure = () => {
      const w = el.clientWidth;
      const cw = probe?.offsetWidth || 132;
      setBox((b) => (b.w === w && b.cw === cw ? b : { w, cw }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    if (probe) ro.observe(probe);
    return () => ro.disconnect();
  }, [firstCardId]);

  const n = cards.length;
  const { w, cw } = box;
  // P0：牌少时几乎不重叠（间距为牌宽的 0.92），牌多时才按可用宽度压缩
  const maxStep = cw * 0.92;
  const safeWidth = w - Math.min(36, cw * 0.36);
  const step = n > 1 ? Math.max(0, Math.min(maxStep, (safeWidth - cw) / (n - 1))) : 0;
  const total = cw + step * Math.max(0, n - 1);
  const start = (w - total) / 2;
  const spread = Math.min(2.2, 13 / Math.max(1, n));
  const maxOff = (n - 1) / 2;
  const maxLift = Math.min(20, maxOff * maxOff * 1.6);

  return (
    <div className="hand" data-card-zone={zone} data-reduced-motion={reduced || undefined} ref={ref}>
      {!n&&zone==='building'&&<p className="building-empty">楼区暂无牌<br/><small>许家印出牌阶段开始时，所有存活角色自行选择是否供楼</small></p>}
      {cards.map((c, i) => {
        const mid = (n - 1) / 2;
        const off = i - mid;
        const angle = off * spread;
        // 中间的牌抬高，两端的牌落在底线，整体不越出屏幕
        const lift = maxOff ? (off * off / (maxOff * maxOff)) * maxLift - maxLift : 0;
        const u = availability[i];
        const sel = selectedIds.includes(c.id);
        const committing = c.id === committingCardId;
        return (
          <button
            key={c.id}
            data-card={c.id}
            type="button"
            className={`hand-card ${interactive ? '' : 'is-inert'} ${sel ? 'selected' : ''} ${committing ? 'is-committing' : ''} ${u.ok ? 'usable' : 'unusable'} ${mode === 'discard' ? 'discard-mode' : ''} ${c.virtual ? 'is-virtual' : ''} ${c.ink ? 'is-ink' : ''}`}
            style={{ ['--hand-x' as string]: `${start + i * step}px`, ['--rot' as string]: `${angle}deg`, ['--arc' as string]: `${lift}px`, zIndex: sel && mode === 'play' ? 50 : i + 1 }}
            onClick={() => interactive && onSelect(c.id)}
            // 不可操作时仍保持可聚焦、可悬停，以便查阅卡牌详情
            aria-disabled={!interactive}
            aria-busy={committing || undefined}
            data-arriving={arriving?.has(c.id) || undefined}
            onMouseEnter={() => onPreview?.(c.id)}
            onMouseLeave={() => onPreview?.(null)}
            onFocus={() => onPreview?.(c.id)}
            onBlur={() => onPreview?.(null)}
            title={u.ok ? undefined : u.reason}
            aria-pressed={sel}
          >
            <div className="card-flip">
              {isInkHidden?.(c) ? (
                <div className="card-face card-ink-hidden" aria-label="墨水牌：看不清">
                  <span className="ink-blot" aria-hidden />
                  <b>墨</b>
                </div>
              ) : (
                <CardFace card={c} />
              )}
              <div className="card-back2d" aria-hidden />
            </div>
            {!u.ok && interactive && <span className="card-reason">{u.reason}</span>}
            {c.virtual && <span className="virtual-tag" title="虚拟牌：无距离限制；成功使用后，该类型本回合免次数。未解锁时仍须满足次数限制，回合结束时清除">虚</span>}
            {sel && mode === 'discard' && <span className="discard-tag">弃</span>}
          </button>
        );
      })}
    </div>
  );
});
