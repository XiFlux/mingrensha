import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { charOf, displayOf, type Form } from '../game/characters';
import { CUTIN_MS, clamp01, sweepFront, wipeMask } from './skillTimeline';
import '../styles/skill-cutin.css';

/** 任务结局和内容包指定的普通技能演出。 */
export { CUTIN_MS } from './skillTimeline';

export type CutinKind = string;
const SWAP = (cutin: Cutin) => cutin.presentation ? ['petals', 'transform', 'form-change'].includes(cutin.presentation.preset) : cutin.kind.startsWith('chaocuo');
export type CutinPresentation = {
  preset: string; asset?: string; durationMs?: number; title: string; tag: string; subtitle?: string;
  before: { name: string; portrait: string }; after?: { name: string; portrait: string }; focus?: string;
};
export interface Cutin {
  key: number;
  kind: CutinKind;
  charId: string;
  presentation?: CutinPresentation;
}
export const cutinDuration = (cutin: Cutin) => Math.min(5000, Math.max(100, cutin.presentation?.durationMs ?? CUTIN_MS));

const TEXT: Record<CutinKind, { name: string; tag: string; sub: (from: string, to: string) => string }> = {
  'chaocuo-success': { name: '朝措', tag: '任务成功', sub: () => '体力上限 −1 · 获得【慨歌】' },
  'chaocuo-fail': { name: '朝措', tag: '任务失败', sub: () => '体力回复至1 · 失去【归路】' },
};

/** 使用 LibTV 原始素材制作的透明视频；未解码时接同源透明关键帧。 */
const EFFECT_PRESETS: Record<string, 'petals' | 'wave' | null> = { petals: 'petals', wave: 'wave', transform: null, 'form-change': null };
function EffectMedia({ preset, asset }: { preset: string; asset?: string }) {
  const [decoded, setDecoded] = useState(false);
  const name = EFFECT_PRESETS[preset];
  if (asset) return <div className={`cutin-fx-actor fx-${name ?? 'petals'}`} aria-hidden="true"><img src={asset} alt="" /></div>;
  if (!name) return null;
  return <div className={`cutin-fx-actor fx-${name}`} aria-hidden="true" data-media-source="libtv">
    {!decoded && <img src={`/assets/skill-fx/${name}-poster.png`} alt="" />}
    <video src={`/assets/skill-fx/${name}.webm`} muted autoPlay playsInline preload="auto" onLoadedData={() => setDecoded(true)} onError={() => setDecoded(false)} style={{ opacity: decoded ? 1 : 0 }} />
  </div>;
}

export function SkillCutinLayer({ cutin }: { cutin: Cutin | null }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!cutin || !root.current) return;
    root.current.querySelectorAll<HTMLElement>('*').forEach(node => {
      if (getComputedStyle(node).animationName !== 'none') node.style.animationDuration = `${cutinDuration(cutin)}ms`;
    });
    let raf = 0, impact = -1;
    const started = performance.now();
    const frame = (now: number) => {
      const el = root.current;
      if (!el) return;
      const elapsed = now - started, ms = elapsed * CUTIN_MS / cutinDuration(cutin);
      const front = sweepFront(ms, innerWidth);
      el.style.setProperty('--sweep-front', `${front}px`);
      el.style.setProperty('--exit-push', `${clamp01((ms - 2000) / 350) * innerWidth * .9}px`);
      el.dataset.elapsed = String(Math.round(ms));
      if (SWAP(cutin)) {
        el.querySelectorAll<HTMLElement>('[data-wipe]').forEach(node => {
          const r = node.getBoundingClientRect();
          const mask = wipeMask(front, r.left, r.width, node.dataset.wipe === 'before');
          node.style.maskImage = mask;
          node.style.webkitMaskImage = mask;
        });
      } else {
        const card = el.querySelector<HTMLElement>('.cutin-card')!;
        const r = card.getBoundingClientRect();
        if (impact < 0 && front >= r.left + r.width * .5) impact = ms;
        const hit = impact < 0 ? 0 : ms - impact;
        const strength = impact >= 0 && hit < 300 ? Math.exp(-hit / 90) : 0;
        card.style.translate = `${Math.sin(hit * .08) * strength * 14}px ${Math.cos(hit * .1) * strength * -6}px`;
        el.style.setProperty('--water-cover', `${Math.max(0, front / innerWidth * 100)}%`);
      }
      if (elapsed < cutinDuration(cutin)) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [cutin?.key]);
  if (!cutin) return null;
  const ch = cutin.presentation ? undefined : charOf(cutin.charId);
  const before = cutin.presentation?.before ?? displayOf(cutin.charId, false);
  const afterForm: Form = cutin.kind === 'chaocuo-success' ? 'success' : cutin.kind === 'chaocuo-fail' ? 'fail' : true;
  const after = cutin.presentation?.after ?? (cutin.presentation ? before : displayOf(cutin.charId, afterForm));
  const text = cutin.presentation ? { name: cutin.presentation.title, tag: cutin.presentation.tag, sub: () => cutin.presentation!.subtitle ?? '' } : TEXT[cutin.kind] ?? { name: cutin.kind, tag: '角色技能', sub: () => '' };
  const preset = cutin.presentation?.preset ?? 'transform';
  const focus = cutin.presentation?.focus ?? ch?.focus;
  const swap = SWAP(cutin);
  return (
    <div ref={root} className={`skill-cutin cutin-${preset === 'wave' ? 'wave' : cutin.kind}${swap ? ' cutin-transform' : ''}`} style={{ animationDuration: `${cutinDuration(cutin)}ms` }} key={cutin.key} role="status" aria-label={`${before.name}发动${text.tag}【${text.name}】`}>
      <div className="cutin-dim" />
      <div className="cutin-shade top" />
      <div className="cutin-shade bottom" />
      <div className="cutin-band">
        <span className="cutin-band-line top" />
        <span className="cutin-band-line bottom" />
        <span className="cutin-band-deco" />
      </div>

      {preset === 'wave' && <div className="cutin-water-wake" aria-hidden="true" />}

      <div className="cutin-card">
        <div className="cutin-card-art">
          <img className="art-before" src={before.portrait} alt="" style={{ objectPosition: focus }} draggable={false} />
          {swap && <img data-wipe="after" className="art-after" src={after.portrait} alt="" style={{ objectPosition: focus }} draggable={false} />}
        </div>
        <span className="cutin-card-corner tl" />
        <span className="cutin-card-corner br" />
        <div className="cutin-card-name">
          <span data-wipe={swap ? 'before' : undefined} className="name-before">{before.name}</span>
          {swap && after.name !== before.name && <span data-wipe="after" className="name-after">{after.name}</span>}
        </div>
      </div>

      <div className="cutin-title">
        <span className="cutin-tag">{text.tag}</span>
        <strong className="cutin-name">
          {[...text.name].map((c, i) => (
            <span key={i} style={{ '--i': i } as CSSProperties}>{c}</span>
          ))}
        </strong>
        <span className="cutin-sub">{text.sub(before.name, after.name)}</span>
      </div>

      <EffectMedia key={`${cutin.key}-${cutin.kind}`} preset={preset} asset={cutin.presentation?.asset} />
    </div>
  );
}

