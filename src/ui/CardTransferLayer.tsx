import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { CardMove, GameState } from '../game/types';
import { screenAnchors } from '../scene/TableScene';
import { FX_SLOW } from '../theme';
import { CardBack } from './CardBack';
import { CardFace } from './CardFace';
import { transferPresentation } from '../game/cardMoves';

type Point = { x: number; y: number };
type PickerOrigin = Point & { scale: number };
type Flight = { event: CardMove; from: Point; panel?: PickerOrigin; delay: number };
const snapshots = new Map<string, Point>();
const pickerOrigins = new Map<number, PickerOrigin>();
const center = (r: DOMRect): Point => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });

/** 在派发规则动作前捕获装备等即将消失的节点。 */
export function captureTransferAnchors() {
  snapshots.clear();
  document.querySelectorAll<HTMLElement>('[data-pid]').forEach(el => {
    const pid = el.dataset.pid!;
    for (const area of ['hand', 'weapon', 'armor', 'plus', 'minus']) {
      const node = el.querySelector(area === 'hand' ? '.hand-chip' : `.eq-${area}`) ?? el.querySelector('.seat-frame');
      if (node) snapshots.set(`${pid}:${area}`, center(node.getBoundingClientRect()));
    }
  });
  document.querySelectorAll<HTMLElement>('.hand-card[data-card]').forEach(el => snapshots.set(`card:${el.dataset.card}`, center(el.getBoundingClientRect())));
}
export function rememberPickerOrigin(id: number, r: DOMRect) {
  // 无效请求可能未产生活动事件；只保留最近的少量起点。
  if (pickerOrigins.size > 8) pickerOrigins.clear();
  pickerOrigins.set(id, { ...center(r), scale: r.width / 80 });
}

function playerAnchor(pid: number, area: string): Point | null {
  const seat = document.querySelector(`[data-pid="${pid}"]`);
  const el = seat?.querySelector(area === 'hand' ? '.hand-chip' : `.eq-${area}`) ?? seat?.querySelector('.seat-frame');
  return el ? center(el.getBoundingClientRect()) : null;
}
function destination(e: CardMove): Point | null {
  if (e.to.area === 'discard') return screenAnchors.discard.x ? { ...screenAnchors.discard } : null;
  if (e.to.pid === 0) {
    const el = document.querySelector(`.hand-card[data-card="${CSS.escape(e.card.id)}"]`);
    if (el) return center(el.getBoundingClientRect());
  }
  return e.to.pid === undefined ? null : playerAnchor(e.to.pid, 'hand');
}

export function useCardTransfers(state: GameState, reduced: boolean) {
  const seen = useRef(state.cardMoveSeq ?? 0);
  const [flights, setFlights] = useState<Flight[]>([]);
  useLayoutEffect(() => {
    const fresh = (state.cardMoves ?? []).filter(e => e.id > seen.current);
    seen.current = state.cardMoveSeq ?? 0;
    if (reduced) { setFlights(old => old.length ? [] : old); pickerOrigins.clear(); return; }
    const added: Flight[] = [];
    fresh.forEach((event, i) => {
      if (event.to.area === 'hand' && !state.players[event.to.pid!]?.hand.some(c => c.id === event.card.id)) return;
      const from = event.from.area === 'deck' ? (screenAnchors.deck.x ? { ...screenAnchors.deck } : null) :
        (event.from.pid === 0 && event.from.area === 'hand' ? snapshots.get(`card:${event.card.id}`) : null) ?? snapshots.get(`${event.from.pid}:${event.from.area}`) ?? (event.from.pid === undefined ? null : playerAnchor(event.from.pid, event.from.area));
      const panel = event.requestId === undefined ? undefined : pickerOrigins.get(event.requestId);
      if (event.requestId !== undefined) pickerOrigins.delete(event.requestId);
      if (from && destination(event)) added.push({ event, from, panel, delay: event.reason === 'draw' ? i * 70 * FX_SLOW : 0 });
    });
    setFlights(old => {
      const retained = old.filter(f => f.event.to.area !== 'hand' || state.players[f.event.to.pid!]?.hand.some(c => c.id === f.event.card.id));
      return !added.length && retained.length === old.length ? old : [...retained, ...added];
    });
  }, [state.cardMoves, state.cardMoveSeq, state.players, reduced]);
  const done = useCallback((id: number) => setFlights(old => old.filter(f => f.event.id !== id)), []);
  return { flights, done };
}

function FlyingTransfer({ flight, onDone, viewerIsShinji }: { flight: Flight; onDone: (id: number) => void; viewerIsShinji: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [face, setFace] = useState(() => transferPresentation(flight.event, 0, viewerIsShinji));
  useLayoutEffect(() => {
    const node = ref.current!;
    let raf = 0, display = transferPresentation(flight.event, 0, viewerIsShinji);
    const started = performance.now() + flight.delay;
    const gather = flight.panel ? 100 * FX_SLOW : 0, travel = 400 * FX_SLOW;
    const frame = (now: number) => {
      const elapsed = Math.max(0, now - started), end = destination(flight.event);
      if (!end) { onDone(flight.event.id); return; }
      node.style.visibility = now < started ? 'hidden' : 'visible';
      let a = flight.from, b = end, p = Math.min(1, Math.max(0, (elapsed - gather) / travel));
      if (flight.panel && elapsed < gather) { a = flight.panel; b = flight.from; p = elapsed / gather; }
      const t = 1 - Math.pow(1 - p, 2), arc = flight.panel && elapsed < gather ? 0 : -Math.sin(Math.PI * p) * 55;
      const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t + arc;
      const progress = Math.max(0, (elapsed - gather) / travel);
      const changesFace = transferPresentation(flight.event, 0, viewerIsShinji) !== transferPresentation(flight.event, 1, viewerIsShinji);
      const flip = changesFace && progress > .7 && progress < .86 ? Math.abs(Math.cos((progress - .7) / .16 * Math.PI)) : 1;
      const scale = flight.panel && elapsed < gather ? flight.panel.scale + (1 - flight.panel.scale) * t : 1;
      node.style.transform = `translate(${x - 40}px, ${y - 56}px) rotate(${Math.sin(Math.PI * p) * 9}deg) scale(${scale * flip}, ${scale})`;
      const next = transferPresentation(flight.event, progress, viewerIsShinji);
      if (next !== display) { display = next; setFace(next); }
      if (elapsed >= gather + travel) { onDone(flight.event.id); return; }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [flight, onDone, viewerIsShinji]);
  return <div ref={ref} className="card-transfer-flight" data-event-id={flight.event.id} data-from-pid={flight.event.from.pid} data-from-area={flight.event.from.area} data-to-pid={flight.event.to.pid} data-to-area={flight.event.to.area} data-reason={flight.event.reason} data-origin-x={flight.from.x} data-origin-y={flight.from.y}>
    {face === 'back' ? <CardBack /> : face === 'ink' ? <div className="card-face card-ink-hidden"><span className="ink-blot" /><b>墨</b><small>看不清</small></div> : <CardFace card={flight.event.card} />}
  </div>;
}

export function CardTransferLayer({ flights, onDone, viewerIsShinji }: { flights: Flight[]; onDone: (id: number) => void; viewerIsShinji: boolean }) {
  return <div className="card-transfer-layer" aria-hidden="true">{flights.map(flight => <FlyingTransfer key={flight.event.id} flight={flight} onDone={onDone} viewerIsShinji={viewerIsShinji} />)}</div>;
}
