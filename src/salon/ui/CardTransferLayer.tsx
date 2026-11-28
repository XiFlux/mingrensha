import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { CardMove, GameState } from '../game/types';
import { screenAnchors } from '../scene/transferAnchors';
import { transferAnchorSnapshots as snapshots } from '../scene/transferAnchors';
import { currentProgress, floodSource, WAVE_LIFT_MS, WAVE_TRAVEL_MS } from './boardTiming';
import { FX_SLOW } from '../theme';
import { CardBack } from './CardBack';
import { CardFace } from './CardFace';
import { transferPresentation } from '../game/cardMoves';

type Point = { x: number; y: number };
type PickerOrigin = Point & { scale: number };
type Flight = { viewer: number; event: CardMove; from: Point; panel?: PickerOrigin; mouth?:Point|null; delay: number };
const pickerOrigins = new Map<number, PickerOrigin>();
const center = (r: DOMRect): Point => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });

/** 在派发规则动作前捕获装备等即将消失的节点。 */
export function captureTransferAnchors() {
  snapshots.clear();
  document.querySelectorAll<HTMLElement>('[data-pid]').forEach(el => {
    const pid = el.dataset.pid!;
    for (const area of ['hand', 'building', 'weapon', 'armor', 'plus', 'minus']) {
      const node = el.querySelector(area === 'hand' ? '.hand-chip' : area === 'building' ? '.building-chip' : `.eq-${area}`) ?? el.querySelector('.seat-frame');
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
  const el = seat?.querySelector(area === 'hand' ? '.hand-chip' : area === 'building' ? '.building-chip' : `.eq-${area}`) ?? seat?.querySelector('.seat-frame');
  return el ? center(el.getBoundingClientRect()) : null;
}
function destination(e: CardMove, viewer=0): Point | null {
  // 公共出牌由三维 FlyingCard 负责，不能额外叠一张二维飞牌。
  if(e.to.area==='table')return null;
  if (e.to.area === 'discard') return screenAnchors.discard.x ? { ...screenAnchors.discard } : null;
  if(e.to.area!=='hand'&&e.to.area!=='building')return e.to.pid===undefined?null:playerAnchor(e.to.pid,e.to.area);
  if (e.to.pid === viewer) {
    const el = document.querySelector(`.hand[data-card-zone="${e.to.area}"] .hand-card[data-card="${CSS.escape(e.card.id)}"]`) ?? (e.to.area==='hand'?document.querySelector(`.hand:not([data-card-zone]) .hand-card[data-card="${CSS.escape(e.card.id)}"]`):null);
    if (el) return center(el.getBoundingClientRect());
  }
  return e.to.pid === undefined ? null : playerAnchor(e.to.pid, e.to.area);
}

export function useCardTransfers(state: GameState, reduced: boolean) {
  const seen = useRef(state.cardMoveSeq ?? 0);
  const [flights, setFlights] = useState<Flight[]>([]);
  useLayoutEffect(() => {
    const fresh = (state.cardMoves ?? []).filter(e => e.id > seen.current);
    seen.current = state.cardMoveSeq ?? 0;
    if (reduced) { setFlights(old => old.length ? [] : old); pickerOrigins.clear(); return; }
    const added: Flight[] = [];
    const stillAtDestination=(event:CardMove)=>{
      if(event.to.area==='table')return false;
      if(event.to.area==='hand')return !!state.players[event.to.pid!]?.hand.some(c=>c.id===event.card.id);
      if(event.to.area==='building')return !!state.players[event.to.pid!]?.buildings?.some(c=>c.id===event.card.id);
      return event.to.area==='discard'||(event.to.pid!==undefined&&state.players[event.to.pid]?.equips[event.to.area]?.id===event.card.id);
    };
    const floodMoves = fresh.filter(e => e.reason === 'flood');
    const floodPids = new Set(floodMoves.map(e => e.from.pid));
    const mouths = new Map([...floodPids].map(pid=>[pid,floodSource(pid!,state.viewerId??0,floodMoves.filter(e=>e.from.pid===pid).map(e=>e.card.id))]));
    let drawIndex = 0, floodIndex = 0;
    fresh.forEach(event => {
      if (!stillAtDestination(event)) return;
      const from = event.from.area === 'deck' ? (screenAnchors.deck.x ? { ...screenAnchors.deck } : null) :
        (event.from.pid === (state.viewerId ?? 0) && (event.from.area === 'hand'||event.from.area==='building') ? snapshots.get(`card:${event.card.id}`) : null) ?? snapshots.get(`${event.from.pid}:${event.from.area}`) ?? (event.from.pid === undefined ? null : playerAnchor(event.from.pid, event.from.area));
      const panel = event.requestId === undefined ? undefined : pickerOrigins.get(event.requestId);
      if (event.requestId !== undefined) pickerOrigins.delete(event.requestId);
      if (!from || !destination(event, state.viewerId ?? 0)) return;
      let delay = 0;
      if (event.reason === 'draw') delay = (floodPids.has(event.to.pid) ? WAVE_LIFT_MS+WAVE_TRAVEL_MS : 0) + drawIndex++ * 70 * FX_SLOW;
      if (event.reason === 'flood') delay = Math.min(floodIndex++ * 32, 155);
      added.push({viewer:state.viewerId ?? 0, event, from, panel, delay, mouth:mouths.get(event.from.pid)});
    });
    setFlights(old => {
      const retained = old.filter(f => stillAtDestination(f.event));
      return !added.length && retained.length === old.length ? old : [...retained, ...added];
    });
  }, [state.cardMoves, state.cardMoveSeq, state.players, reduced]);
  const done = useCallback((id: number) => setFlights(old => old.filter(f => f.event.id !== id)), []);
  return { flights, done };
}

function FlyingTransfer({ flight, onDone, viewerCanReadInk }: { flight: Flight; onDone: (id: number) => void; viewerCanReadInk: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const startedAt=useRef(performance.now()+flight.delay);
  const [face, setFace] = useState(() => transferPresentation(flight.event, 0, viewerCanReadInk, flight.viewer));
  useLayoutEffect(() => {
    const node = ref.current!;
    let raf = 0, display = transferPresentation(flight.event, 0, viewerCanReadInk, flight.viewer);
    setFace(display);
    const started = startedAt.current;
    const washed = flight.event.reason === 'flood';
    const mouth = washed ? flight.mouth : null;
    const gather = washed ? WAVE_LIFT_MS : flight.panel ? 100 * FX_SLOW : 0, travel = washed ? WAVE_TRAVEL_MS : 400 * FX_SLOW;
    const frame = (now: number) => {
      const elapsed = Math.max(0, now - started), end = destination(flight.event, flight.viewer);
      if (!end) { onDone(flight.event.id); return; }
      node.style.visibility = now < started ? 'hidden' : 'visible';
      let a = flight.from, b = end, p = Math.min(1, Math.max(0, (elapsed - gather) / travel));
      if (flight.panel && elapsed < gather) { a = flight.panel; b = flight.from; p = elapsed / gather; }
      const t = washed ? currentProgress(elapsed-gather) : 1 - Math.pow(1 - p, 2), arc = washed ? -Math.sin(Math.PI*p)*12 : flight.panel && elapsed < gather ? 0 : -Math.sin(Math.PI * p) * 55;
      // The viewer's committed cards stay at their former hand positions until the crest reaches them.
      // Then the fan is drawn into the same channel as the foam and settles on the pile.
      const gatherT = washed ? Math.sin(t*Math.PI)*.8 : 0;
      const x = a.x + (b.x-a.x)*t + (mouth ? (mouth.x-a.x)*gatherT : 0);
      const y = a.y + (b.y-a.y)*t + (mouth ? (mouth.y-a.y)*gatherT : 0) + arc;
      const progress = Math.max(0, (elapsed - gather) / travel);
      const changesFace = transferPresentation(flight.event, 0, viewerCanReadInk, flight.viewer) !== transferPresentation(flight.event, 1, viewerCanReadInk, flight.viewer);
      const flip = changesFace && progress > .7 && progress < .86 ? Math.abs(Math.cos((progress - .7) / .16 * Math.PI)) : 1;
      const scale = washed ? 1-.30*t : flight.panel && elapsed < gather ? flight.panel.scale + (1 - flight.panel.scale) * t : 1;
      node.style.transform = `translate(${x - 40}px, ${y - 56}px) rotate(${Math.sin(Math.PI * p) * (washed ? (flight.event.id%2?23:-18) : 9)}deg) scale(${scale * flip}, ${scale})`;
      const next = transferPresentation(flight.event, progress, viewerCanReadInk, flight.viewer);
      if (next !== display) { display = next; setFace(next); }
      if (elapsed >= gather + travel) { onDone(flight.event.id); return; }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [flight, onDone, viewerCanReadInk]);
  return <div ref={ref} className="card-transfer-flight" data-event-id={flight.event.id} data-from-pid={flight.event.from.pid} data-from-area={flight.event.from.area} data-to-pid={flight.event.to.pid} data-to-area={flight.event.to.area} data-reason={flight.event.reason} data-origin-x={flight.from.x} data-origin-y={flight.from.y}>
    {face === 'back' ? <CardBack /> : face === 'ink' ? <div className="card-face card-ink-hidden"><span className="ink-blot" /><b>墨</b></div> : <CardFace card={flight.event.card} />}
  </div>;
}

export function CardTransferLayer({ flights, onDone, viewerCanReadInk }: { flights: Flight[]; onDone: (id: number) => void; viewerCanReadInk: boolean }) {
  return <div className="card-transfer-layer" aria-hidden="true">{flights.map(flight => <FlyingTransfer key={flight.event.id} flight={flight} onDone={onDone} viewerCanReadInk={viewerCanReadInk} />)}</div>;
}
