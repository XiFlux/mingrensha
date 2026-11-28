import { Component, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { CardFace } from '../ui/CardFace';
import type { TableSceneProps } from './TableScene';
import { screenAnchors } from './transferAnchors';

export class TableSceneBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

/** The same public zones remain visible when a graphics context is unavailable. */
export function TableSurface({ table, names, deckCount, discard, hiddenDiscardIds = [], inkStarted, reduced }: TableSceneProps) {
  const piles = useRef<HTMLDivElement>(null);
  const visible = discard.filter(card => !hiddenDiscardIds.includes(card.id));
  const top = visible[visible.length - 1];
  useLayoutEffect(() => {
    const measure = () => {
      for (const zone of ['deck','discard'] as const) {
        const rect = piles.current?.querySelector(`[data-zone="${zone}"]`)?.getBoundingClientRect();
        if (rect) screenAnchors[zone] = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
      }
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);
  return <section className="flat-table" aria-label="平面牌桌">
    <div className="flat-plays">{table.slice(-4).map(play => <figure key={play.seq}>
      <CardFace card={play.card}/>
      {play.cancelled && <b className="flat-cancelled">已抵消</b>}
      <figcaption>{names[play.from]} {play.note}{play.card.virtual ? ' · 虚' : ''}</figcaption>
    </figure>)}</div>
    <div className="flat-piles" ref={piles}>
      <figure data-zone="deck" className={deckCount ? 'has-deck' : ''}><figcaption>牌堆 {deckCount}</figcaption>
        {inkStarted !== undefined && !reduced && <span className="flat-ink-boil" key={inkStarted} aria-hidden>{Array.from({length:12},(_,i)=><i key={i} style={{'--x':(i*37%83+6)+'%','--y':(i*21%69+8)+'%','--delay':(i*41%410)+'ms','--d':(8+i*7%14)+'px'} as CSSProperties}/>)}</span>}</figure>
      <figure data-zone="discard">{top && <CardFace card={top}/>}<figcaption>弃牌 {visible.length}</figcaption></figure>
    </div>
  </section>;
}
