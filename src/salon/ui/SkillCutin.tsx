import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { charOf, displayOf } from '../game/characters';
import type { GameState } from '../game/types';
import { CUTIN_MS, sweepFront, wipeMask } from './skillTimeline';
import '../styles/skill-cutin.css';
import { playSfx } from '../audio/sfx';

type CutinKind = 'chaocuo-success' | 'chaocuo-fail';
interface Cutin {
  key: number;
  kind: CutinKind;
  charId: string;
}

/** A resolved mission already present on connection is part of the snapshot. */
export function useSkillCutin(state: GameState, reduced: boolean): Cutin | null {
  const seen = useRef(new Map<number, string>());
  const serial = useRef(0);
  const [queue, setQueue] = useState<Cutin[]>([]);
  useEffect(() => {
    const changes: Cutin[] = [];
    for (const player of state.players) {
      if (!player.wjw) continue;
      const mission = player.wjw.mission;
      const previous = seen.current.get(player.id);
      seen.current.set(player.id, mission);
      if (previous === 'pending' && mission !== 'pending') {
        changes.push({ key: ++serial.current, charId: player.charId, kind: mission === 'success' ? 'chaocuo-success' : 'chaocuo-fail' });
      }
    }
    if (changes.length && !reduced) setQueue(pending => [...pending, ...changes]);
    if (changes.length && reduced) playSfx('skill');
  }, [state.players, reduced]);
  const current = queue[0];
  useEffect(() => {
    if (!current) return;
    if (reduced) { setQueue([]); return; }
    playSfx(current.kind === 'chaocuo-fail' ? 'tear' : 'land');
    const timer = window.setTimeout(() => setQueue(pending => pending.filter(item => item.key !== current.key)), CUTIN_MS);
    return () => clearTimeout(timer);
  }, [current, reduced]);
  return reduced ? null : current ?? null;
}

export function SkillCutinLayer({ cutin }: { cutin: Cutin | null }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!cutin || !root.current) return;
    let raf = 0;
    const started = performance.now();
    const frame = (now: number) => {
      const el = root.current;
      if (!el) return;
      const ms = now - started;
      const front = sweepFront(ms, innerWidth);
      el.querySelectorAll<HTMLElement>('[data-wipe]').forEach(node => {
        const rect = node.getBoundingClientRect();
        const mask = wipeMask(front, rect.left, rect.width, node.dataset.wipe === 'before');
        node.style.maskImage = mask;
        node.style.webkitMaskImage = mask;
      });
      if (ms < CUTIN_MS) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [cutin?.key]);
  if (!cutin) return null;
  const ch = charOf(cutin.charId);
  const before = displayOf(cutin.charId, false);
  const success = cutin.kind === 'chaocuo-success';
  const after = displayOf(cutin.charId, success ? 'success' : 'fail');
  const tag = success ? '任务成功' : '任务失败';
  return (
    <div ref={root} className={`skill-cutin cutin-${cutin.kind} cutin-transform`} key={cutin.key} role="status" aria-label={`${before.name}朝措${tag}`}>
      <div className="cutin-dim" />
      <div className="cutin-shade top" />
      <div className="cutin-shade bottom" />
      <div className="cutin-band">
        <div className="cutin-scene-art" aria-hidden style={{backgroundImage:`url(${import.meta.env.BASE_URL}assets/skill-fx/plates/${cutin.charId}.webp)`}}/>
        <span className="cutin-band-line top" />
        <span className="cutin-band-line bottom" />
        <span className="cutin-band-deco" />
      </div>

      <div aria-hidden className="cutin-verdict"><span>{success ? '慨歌' : '归路'}</span></div>

      <div className="cutin-card">
        <div className="cutin-card-art">
          <img className="art-before" src={before.portrait} alt="" style={{ objectPosition: ch.focus }} draggable={false} />
          <img data-wipe="after" className="art-after" src={after.portrait} alt="" style={{ objectPosition: ch.focus }} draggable={false} />
        </div>
        <span className="cutin-card-corner tl" />
        <span className="cutin-card-corner br" />
        <div className="cutin-card-name">
          <span data-wipe={after.name !== before.name ? 'before' : undefined} className="name-before">{before.name}</span>
          {after.name !== before.name && <span data-wipe="after" className="name-after">{after.name}</span>}
        </div>
      </div>

      <div className="cutin-title">
        <span className="cutin-tag">{tag}</span>
        <strong className="cutin-name">
          {['朝', '措'].map((c, i) => (
            <span key={i} style={{ '--i': i } as CSSProperties}>{c}</span>
          ))}
        </strong>
        <span className="cutin-sub">{success ? '体力上限 −1 · 摸两张 · 获得慨歌' : '回复 1 体力 · 失去归路'}</span>
      </div>

    </div>
  );
}
