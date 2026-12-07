import { useLayoutEffect, useRef, useState } from 'react';
import { hitFeedback } from '../audio/useGameSfx';
import { playSfx } from '../audio/sfx';
import type { GameState } from '../game/types';
import { triggerCameraShake } from '../scene/vfx/cameraShake';
import { getSeatLayoutRect } from '../scene/vfx/domAnchors';
import { AIM_IMPACT_MS, AIM_STAGGER, VOLLEY_IMPACT_MS, VOLLEY_STAGGER_MS } from './boardTiming';

export type HitTier = 'light' | 'heavy' | 'armor' | 'lethal';
export interface HitImpact {
  key:number; sourcePid:number | null; targetPid:number; amount:number; armor:number;
  tier:HitTier; dx:number; dy:number; started:number; volleyId?:number;
}

function volleyShots(before:GameState, state:GameState) {
  const lastCue = before.boardCues?.[before.boardCues.length-1]?.id ?? 0;
  return (state.boardCues ?? []).flatMap(c => c.kind === 'volley-projectile' && c.id > lastCue ? [c] : [])
    .map((shot,i) => ({...shot,delay:VOLLEY_IMPACT_MS + i*VOLLEY_STAGGER_MS}));
}

function newHits(before:GameState,state:GameState,shots:ReturnType<typeof volleyShots>) {
  const aim = state.aim && state.aim.key !== before.aim?.key ? state.aim : null;
  const losses = hitFeedback(before,state);
  const hits = [];
  for (const player of state.players) {
    const pid = player.id, previous = before.players[pid];
    if (!previous) continue;
    let armor = Math.max(0,(previous.armorPoints ?? 0) - (player.armorPoints ?? 0));
    const damage = losses.filter(hit => hit.pid === pid && hit.sound === 'hurt');
    const costs = losses.filter(hit => hit.pid === pid && hit.sound === 'hp-loss');
    const lastHit = state.stats?.lastHit[pid];
    const pending = before.pending;
    const pendingSource = pending?.type === 'duel' && pending.cur === pid ? (pending.target === pid ? pending.source : pending.target)
      : pending?.type === 'aoe' && pending.queue.includes(pid) ? pending.source
      : pending && 'target' in pending && pending.target === pid ? pending.source : null;
    const context = state.damageContext ?? before.damageContext;
    const source = lastHit && (state.stats?.dmg[lastHit.source] !== before.stats?.dmg[lastHit.source]) ? lastHit.source
      : context?.target === pid ? context.source : pendingSource;
    const aimIndex = aim ? (aim.targets ?? [aim.target]).indexOf(pid) : -1;
    const targetShots = shots.filter(shot => shot.target === pid);
    const records = [];
    for (const shot of targetShots) {
      const absorbed = Math.min(armor,shot.amount);
      armor -= absorbed;
      const loss = absorbed < shot.amount ? damage.shift() : undefined;
      if (absorbed || loss) records.push({sourcePid:shot.pid,amount:loss?.amount ?? 0,armor:absorbed,delay:shot.delay,fire:true,cost:false,volleyId:shot.id});
    }
    if (armor || damage.length) {
      const delay = aimIndex >= 0 ? AIM_IMPACT_MS + aimIndex*AIM_STAGGER : 0;
      for (const hit of damage.length ? damage : [{amount:0}]) {
        records.push({sourcePid:aimIndex >= 0 && aim ? aim.source : source,amount:hit.amount,armor,delay,fire:false,cost:false});
        armor = 0;
      }
    }
    for (const hit of costs) records.push({sourcePid:null,amount:hit.amount,armor:0,delay:0,fire:false,cost:true});
    let hp = player.hp + records.reduce((sum,r) => sum+r.amount,0);
    for (const r of records) {
      hp -= r.amount;
      const tier:HitTier = r.amount && hp <= 0 ? 'lethal' : r.armor ? 'armor' : r.amount >= 2 || r.fire ? 'heavy' : 'light';
      hits.push({...r,targetPid:pid,tier});
    }
  }
  return hits;
}

const shake = {light:[.28,130], heavy:[.72,240], armor:[.36,145], lethal:[.72,240]} as const;
interface TimedHit extends HitImpact {cost:boolean; delay:number}

export function useHitImpacts(state:GameState, reduced:boolean, connected:boolean, clock:{current:number}) {
  const previous = useRef(state);
  const wasConnected = useRef(connected);
  const key = useRef(0);
  const [events,setEvents] = useState<TimedHit[]>([]);
  const reducedMotion = useRef(reduced);
  const timers = useRef(new Set<number>());
  const waiting = useRef(new Map<number,() => void>());
  useLayoutEffect(() => {
    const clear = () => {
      timers.current.forEach(clearTimeout);
      timers.current.clear();
      waiting.current.clear();
    };
    return clear;
  }, []);
  useLayoutEffect(() => {
    const before = previous.current, resumed = !wasConnected.current;
    previous.current = state;
    reducedMotion.current = reduced;
    wasConnected.current = connected;

    if (!connected || resumed) {
      timers.current.forEach(clearTimeout);
      timers.current.clear();
      waiting.current.clear();
      setEvents(list => list.length ? [] : list);
      return;
    }
    if (reduced) waiting.current.forEach(land => land());
    if (state === before) return;
    function later(run:() => void, delay:number) {
      const id = window.setTimeout(() => { timers.current.delete(id); run(); }, delay);
      timers.current.add(id);
    }
    const shots=volleyShots(before,state);
    const nextHits=newHits(before,state,shots);
    // A prevented shot still lands and sounds, even without an HP/armor record.
    shots.forEach(shot=>{
      if (nextHits.some(hit=>'volleyId' in hit && hit.volleyId===shot.id)) return;
      const impact=()=>playSfx('fireball-impact',{seat:state.players[shot.target].seat});
      if (reduced) impact();
      else later(impact,Math.max(0,clock.current+shot.delay-performance.now()));
    });
    for (const data of nextHits) {
      const hit:TimedHit = {...data,key:++key.current,dx:0,dy:-1,started:0};
      const land = () => {
        if (!waiting.current.delete(hit.key)) return;
        const a = hit.sourcePid === null ? null : getSeatLayoutRect(hit.sourcePid);
        const b = getSeatLayoutRect(hit.targetPid);
        const x = a && b ? b.x+b.width/2-a.x-a.width/2 : 0;
        const y = a && b ? b.y+b.height/2-a.y-a.height/2 : 0;
        const length = Math.hypot(x,y);
        const landed = {...hit,dx:length ? x/length : 0,dy:length ? y/length : -1,started:performance.now()};
        setEvents(list => [...list.filter(e => e.key !== hit.key),landed]);
        if (!reducedMotion.current) {
          const [intensity,durationMs] = shake[hit.tier];
          triggerCameraShake({intensity,durationMs,dirX:landed.dx,dirY:landed.dy});
        }
        const seat = state.players[hit.targetPid].seat;
        if (hit.volleyId!==undefined) {
          // Dedicated blazing combustion detonation replaces the generic felt hit sound.
          playSfx('fireball-impact',{seat,n:Math.max(1,hit.amount+hit.armor)});
          if (hit.armor) playSfx('armor',{seat});
        } else {
          if (hit.armor) playSfx('armor',{seat});
          if (hit.amount) playSfx(hit.cost ? 'hp-loss' : 'hurt',{seat,n:hit.amount});
        }
        later(() => setEvents(list => list.filter(e => e.key !== hit.key)),650);
      };
      waiting.current.set(hit.key,land);
      if (!reduced && hit.delay) {
        setEvents(list => [...list,hit]);
        later(land,Math.max(0,clock.current+hit.delay-performance.now()));
      } else land();
    }
  }, [state,reduced,connected]);
  return events;
}
