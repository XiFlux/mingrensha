import { memo, useCallback, useLayoutEffect, useRef, useState } from 'react';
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
const seatAnchors = { hand: '.hand-chip', building: '.building-chip', weapon: '.eq-weapon', armor: '.eq-armor', plus: '.eq-plus', minus: '.eq-minus' };
const pickerOrigins = new Map<number, PickerOrigin>();
const center = (r: DOMRect): Point => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });

/** 在派发规则动作前捕获装备等即将消失的节点。 */
export function captureTransferAnchors() {
  snapshots.clear();
  document.querySelectorAll<HTMLElement>('[data-pid]').forEach(el => {
    const pid = el.dataset.pid!;
    const frame = el.querySelector('.seat-frame');
    const fallback = frame && center(frame.getBoundingClientRect());
    for (const [area, selector] of Object.entries(seatAnchors)) {
      const node = el.querySelector(selector);
      const point = node ? center(node.getBoundingClientRect()) : fallback;
      if (point) snapshots.set(`${pid}:${area}`, point);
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
      if (!from) return;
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

// Sample the same arc and mid-flight flip once. The compositor then plays the
// transforms independently of the next rules decision on the main thread.
function flightFrames(flight: Flight, end: Point, gather: number, travel: number, flipFace: boolean): Keyframe[] {
  const washed = flight.event.reason === 'flood';
  const total = gather + travel;
  const times = new Set<number>([0, total]);
  const samples = 24;
  if (gather) for (let i = 1; i <= 8; i++) times.add(gather * i / 8);
  for (let i = 0; i <= samples; i++) times.add(gather + travel * i / samples);
  if (flipFace) for (const p of [.70, .74, .78, .82, .86]) times.add(gather + p * travel);
  return [...times].sort((a,b) => a-b).map(elapsed => {
    const panel = elapsed < gather ? flight.panel : undefined;
    const p = panel ? elapsed / gather : Math.max(0, (elapsed - gather) / travel);
    const t = washed ? currentProgress(elapsed - gather) : 1 - (1 - p) ** 2;
    const from = panel ?? flight.from, to = panel ? flight.from : end;
    const arc = -Math.sin(Math.PI * p) * (washed ? 12 : panel ? 0 : 55);
    const mouth = washed ? flight.mouth : null;
    const gatherT = mouth ? Math.sin(Math.PI * t) * .8 : 0;
    const x = from.x + (to.x-from.x)*t + (mouth ? (mouth.x-from.x)*gatherT : 0);
    const y = from.y + (to.y-from.y)*t + (mouth ? (mouth.y-from.y)*gatherT : 0) + arc;
    const scale = washed ? 1 - .30*t : panel ? panel.scale + (1-panel.scale)*t : 1;
    const flip = !panel && flipFace && p > .70 && p < .86 ? Math.abs(Math.cos((p-.70)*Math.PI/.16)) : 1;
    const rotation = Math.sin(Math.PI*p) * (washed ? flight.event.id%2 ? 23 : -18 : 9);
    return {offset: elapsed/total, opacity: 1, transform: `translate3d(${x-40}px, ${y-56}px, 0) rotate(${rotation}deg) scale(${scale*flip}, ${scale})`};
  });
}

const FlyingTransfer = memo(function FlyingTransfer({ flight, onDone, viewerCanReadInk }: { flight: Flight; onDone: (id: number) => void; viewerCanReadInk: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const startedAt = useRef(performance.now() + flight.delay);
  const firstFace = transferPresentation(flight.event, 0, viewerCanReadInk, flight.viewer);
  const lastFace = transferPresentation(flight.event, 1, viewerCanReadInk, flight.viewer);
  const [face, setFace] = useState(firstFace);
  useLayoutEffect(() => {
    let end = destination(flight.event, flight.viewer);
    if (!end) { onDone(flight.event.id); return; }
    const washed = flight.event.reason === 'flood';
    const gather = washed ? WAVE_LIFT_MS : flight.panel ? 100 * FX_SLOW : 0;
    const travel = washed ? WAVE_TRAVEL_MS : 400 * FX_SLOW;
    const flips = firstFace !== lastFace;
    const frames = (point: Point) => flightFrames(flight, point, gather, travel, flips);
    const animation = ref.current!.animate(frames(end), {
      duration: gather + travel, delay: flight.delay, fill: 'forwards',
    });
    const elapsed = performance.now() - startedAt.current;
    animation.currentTime = Math.max(0, elapsed + flight.delay);
    animation.onfinish = () => onDone(flight.event.id);
    const untilReveal = gather + .78 * travel - elapsed;
    setFace(untilReveal > 0 ? firstFace : lastFace);
    const revealTimer = flips && untilReveal > 0 ? window.setTimeout(() => setFace(lastFace), untilReveal) : undefined;

    // Measurements are needed only when the hand rearranges or the table resizes.
    // Keep the animation clock running if its destination moves.
    const retarget = () => {
      const next = destination(flight.event, flight.viewer);
      if (next && end && (Math.abs(end.x - next.x) > .5 || Math.abs(end.y - next.y) > .5)) {
        (animation.effect as KeyframeEffect).setKeyframes(frames(next));
        end = next;
      }
    };
    const hand = flight.event.to.pid === flight.viewer && (flight.event.to.area === 'hand' || flight.event.to.area === 'building')
      ? document.querySelector('.dock .hand') : null;
    const onMoveEnd = (e: Event) => {
      if (e.target instanceof HTMLElement && e.target.dataset.card === flight.event.card.id) retarget();
    };
    hand?.addEventListener('transitionend', onMoveEnd);
    const observer = hand ? new ResizeObserver(retarget) : null;
    if (hand) observer?.observe(hand);
    window.addEventListener('resize', retarget);
    return () => {
      animation.onfinish = null;
      animation.cancel();
      clearTimeout(revealTimer);
      observer?.disconnect();
      hand?.removeEventListener('transitionend', onMoveEnd);
      window.removeEventListener('resize', retarget);
    };
  }, [flight, onDone, firstFace, lastFace]);
  return <div ref={ref} className="card-transfer-flight" data-event-id={flight.event.id} data-from-pid={flight.event.from.pid} data-from-area={flight.event.from.area} data-to-pid={flight.event.to.pid} data-to-area={flight.event.to.area} data-reason={flight.event.reason} data-origin-x={flight.from.x} data-origin-y={flight.from.y}>
    {face === 'back' ? <CardBack /> : face === 'ink' ? <div className="card-face card-ink-hidden"><span className="ink-blot" /><b>墨</b></div> : <CardFace card={flight.event.card} />}
  </div>;
});

export function CardTransferLayer({ flights, onDone, viewerCanReadInk }: { flights: Flight[]; onDone: (id: number) => void; viewerCanReadInk: boolean }) {
  return <div className="card-transfer-layer" aria-hidden="true">{flights.map(flight => <FlyingTransfer key={flight.event.id} flight={flight} onDone={onDone} viewerCanReadInk={viewerCanReadInk} />)}</div>;
}
