import { useLayoutEffect, useRef, useState } from 'react';
import type { Card } from '../game/types';
import type { Usability } from '../game/reducer';
import { CardFace, type CardAppearance } from './CardFace';
import {useGameNotices} from './GameNotices';

interface Props {
  cards: Card[];
  appearances?: Record<string,CardAppearance>;
  arriving?: Set<string>;
  selectedIds: string[];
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
}

/** 弧形手牌：根据可用宽度重算间距，张数增加时收紧重叠而不溢出 */
export function Hand({ cards, appearances, arriving, selectedIds, mode, usable, interactive, onSelect, reduced, onPreview, isInkHidden }: Props) {
  const {notify}=useGameNotices();
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 900, cw: 132, minStep:0 });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      // 读取实际渲染的卡宽（--card-w 随视口高度变化）
      const probe = el.querySelector<HTMLElement>('.hand-card');
      const cw = probe?.offsetWidth || 132;
      const minStep=parseFloat(getComputedStyle(el).getPropertyValue('--hand-min-step'))||0;
      setBox((b) => (b.w === el.clientWidth && b.cw === cw && b.minStep===minStep ? b : { w: el.clientWidth, cw, minStep }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [cards.length]);

  const n = cards.length;
  const { w, cw } = box;
  // P0：牌少时几乎不重叠（间距为牌宽的 0.92），牌多时才按可用宽度压缩
  const maxStep = cw * 0.92;
  const safeWidth = w - Math.min(36, cw * 0.36);
  const step = n > 1 ? Math.max(box.minStep, Math.min(maxStep, (safeWidth - cw) / (n - 1))) : 0;
  const total = cw + step * Math.max(0, n - 1);
  const fanWidth=box.minStep?Math.max(w,total+36):w;
  const start = (fanWidth - total) / 2;
  const spread = Math.min(2.2, 13 / Math.max(1, n));
  const maxOff = (n - 1) / 2;
  const maxLift = Math.min(20, maxOff * maxOff * 1.6);

  return (
    <div className="hand" ref={ref}>
      <div className="hand-fan" style={{width:fanWidth}}>
      {cards.map((c, i) => {
        const mid = (n - 1) / 2;
        const off = i - mid;
        const angle = off * spread;
        // 中间的牌抬高，两端的牌落在底线，整体不越出屏幕
        const lift = maxOff ? (off * off / (maxOff * maxOff)) * maxLift - maxLift : 0;
        const u = usable(c);
        const sel = selectedIds.includes(c.id);
        return (
          <button
            key={c.id}
            data-card={c.id}
            type="button"
            className={`hand-card ${interactive ? '' : 'is-inert'} ${sel ? 'selected' : ''} ${u.ok ? 'usable' : 'unusable'} ${mode === 'discard' ? 'discard-mode' : ''} ${c.virtual ? 'is-virtual' : ''} ${c.ink ? 'is-ink' : ''}`}
            style={{ left: start + i * step, ['--rot' as string]: `${angle}deg`, ['--arc' as string]: `${lift}px`, ['--push-delay' as string]: '0ms', zIndex: sel && mode === 'play' ? 50 : i + 1 }}
            onClick={() => {if(interactive){if(!u.ok)notify(u.reason,{key:'hint'});onSelect(c.id);}}}
            // 不可操作时仍保持可聚焦、可悬停，以便查阅卡牌详情
            aria-disabled={!interactive}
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
                  <small>看不清</small>
                </div>
              ) : (
                <CardFace card={c} appearance={appearances?.[c.kind]} />
              )}
              <div className="card-back2d" aria-hidden />
            </div>
            {c.virtual && <span className="virtual-tag" title="虚拟牌：鲁迅【活笔】生成，无距离与次数限制，回合结束时清除">虚</span>}
            {sel && mode === 'discard' && <span className="discard-tag">弃</span>}
          </button>
        );
      })}
      </div>
    </div>
  );
}
