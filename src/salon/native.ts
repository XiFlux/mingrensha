import type {GameState, Player} from './game/types';
import {callLocalEngine, callLocalJSON} from '../local-engine/client';

export const nativeValue = <T,>(name: string) => callLocalEngine<T>('salon/' + name);

// React relies on immutable snapshots to start a one-shot animation exactly once.
function share(previous: unknown, next: unknown): unknown {
  if (previous === next || !previous || !next || typeof previous !== 'object' || typeof next !== 'object' || Array.isArray(previous) !== Array.isArray(next)) return next;
  const before = previous as Record<string, unknown>, after = next as Record<string, unknown>;
  let equal = Object.keys(before).filter(key => before[key] !== undefined).length === Object.keys(after).length;
  for (const key of Object.keys(after)) {
    if (!Object.prototype.hasOwnProperty.call(before, key)) { equal = false; continue; }
    after[key] = share(before[key], after[key]);
    if (before[key] !== after[key]) equal = false;
  }
  return equal ? previous : after;
}

let queryNames: Set<string> | undefined;
let snapshotJSON = '';
let snapshotVersion = 0;
const results = new Map<string,string>();

const renderSnapshots = new WeakMap<object, { json?: string }>();

// GameScreen hands over its own immutable projection. Keep serialization lazy so
// marking a view never reads a private field on behalf of an AI decision.
export function forTableRender(view: GameState): GameState {
  renderSnapshots.set(view, {});
  return view;
}

function query(name: string, state: object, rest: unknown[]) {
  const rendered = renderSnapshots.get(state);
  // Fixtures and other non-render callers may modify inputs in place.
  const json = rendered ? (rendered.json ??= JSON.stringify(state)) : JSON.stringify(state);
  const changed = json !== snapshotJSON;
  const version = changed ? snapshotVersion + 1 : snapshotVersion;
  const args = JSON.stringify(rest);
  const key = name + ':' + args;
  if (!changed) {
    const hit = results.get(key);
    if (hit !== undefined) return JSON.parse(hit);
  }
  const snapshot = changed ? ',"snapshot":' + json : '';
  const envelope = '{"protocol":1,"method":"salon-query/' + name + '","version":' + version +
    ',"args":' + args + snapshot + '}';
  try {
    const value = callLocalJSON<unknown>(envelope);
    if (changed) {
      snapshotJSON = json;
      snapshotVersion = version;
      results.clear();
    }
    if (results.size < 256) results.set(key, JSON.stringify(value));
    return value;
  } catch (error) {
    // A failed query may already have installed a new Go snapshot.
    snapshotJSON = '';
    results.clear();
    throw error;
  }
}
export function nativeRule<T>(name: string): T {
  return ((...args: unknown[]) => {
    if (name === 'createGame' && typeof location !== 'undefined') {
      const debug: Record<string,string> = {};
      new URLSearchParams(location.search).forEach((v,k) => { if (['inkdemo','wuxiedemo','lpturns','handdemo','markdemo','equipdemo'].includes(k)) debug[k]=v; });
      if (Object.keys(debug).length && args[0]) args[0] = {...(args[0] as object), debug};
    }
    // Serialize only public role information for the acting AI, including when a
    // client supplies lazy properties. The seat may always read its own role.
    if (['aiDecide','aiAttitude','aiWantsSave','aiEnemies','aiKnownRole','aiCompareTargets','aiAllied'].includes(name)) {
      const state = args[0] as GameState;
      const observer = name === 'aiDecide' ? state.turn : name === 'aiEnemies' ? (args[1] as Player).id : args[1];
      const publicPlayer = (p: Player) => {
        if (p.id === observer || p.roleOpen) return p;
        const masked = Object.create(p) as Player;
        for (const key of Object.keys(p) as (keyof Player)[]) Object.defineProperty(masked,key,{value:key==='role'?null:p[key],enumerable:true});
        return masked;
      };
      args[0] = {...state, players:state.players.map(publicPlayer)};
      for (let i=1;i<args.length;i++) if (args[i] && typeof args[i]==='object' && 'charId' in (args[i] as Player)) args[i]=publicPlayer(args[i] as Player);
    }
    queryNames ??= new Set(nativeValue<string[]>('stateQueryNames'));
    const state = args[0];
    const value = queryNames.has(name) && state && typeof state === 'object' && 'players' in state
      ? query(name, state, args.slice(1))
      : callLocalEngine<unknown>('salon/' + name, args);
    if (value && typeof value === 'object' && '__salonMissing' in value) return undefined;
    return ['reducer','observeEight','putCardsIntoDeck','gainArmor','receiveCards','enforceSnow','clearCurrentChoujianDebt','observeAiCard','observeAiIntent'].includes(name) ? share(args[0], value) : value;
  }) as T;
}
