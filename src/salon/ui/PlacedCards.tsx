import { useLayoutEffect, useRef } from 'react';
import type { BoardCue } from '../game/types';
import { elementCenter } from './boardTiming';
import { CardBack } from './CardBack';

type Placement = Extract<BoardCue, { kind: 'place-jian' }>;

/** 置奸时只展示公开的扣牌张数，无需读取任何手牌信息。 */
export function PlacedCards({ cue }: { cue: Placement }) {
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = root.current;
    if (!node) return;
    const locate = () => {
      const source = document.querySelector(`.seat-slot[data-pid="${cue.source}"]`);
      const target = document.querySelector(`.seat-slot[data-pid="${cue.pid}"]`);
      const from = elementCenter(source?.querySelector('.hand-chip') ?? source?.querySelector('.seat-frame'));
      const to = elementCenter(target?.querySelector('[data-seat-mark="jian"]') ?? target?.querySelector('.seat-tokens') ?? target?.querySelector('.seat-frame'));
      if (!from || !to) { node.style.visibility = 'hidden'; return; }
      node.style.left = from.x + 'px';
      node.style.top = from.y + 'px';
      node.style.setProperty('--dx', (to.x - from.x) + 'px');
      node.style.setProperty('--dy', (to.y - from.y) + 'px');
      node.style.setProperty('--arc', -Math.min(48, Math.hypot(to.x - from.x, to.y - from.y) * 0.1) + 'px');
      node.style.visibility = 'visible';
    };
    locate();
    window.addEventListener('resize', locate);
    return () => window.removeEventListener('resize', locate);
  }, [cue.source, cue.pid]);
  return <div ref={root} className="jian-placement" data-cue="place-jian" aria-hidden="true">
    {Array.from({ length: Math.min(2, cue.amount) }, (_, i) =>
      <span className="jian-flight" key={i}><CardBack /></span>
    )}
  </div>;
}
