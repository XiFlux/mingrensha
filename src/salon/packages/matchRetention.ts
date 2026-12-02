import type { GameConfig } from '../game/types';

// sessionStorage owns the game state; IndexedDB holds the larger frozen catalogue and media.
export const metaKey = 'mrs.local.match.v2';
interface ResumeMeta {id: string; config: GameConfig; url: string; catalog: string}
export function readMeta(): ResumeMeta | undefined {
  try { return JSON.parse(sessionStorage.getItem(metaKey) ?? 'null') ?? undefined; } catch { return; }
}
export function resumesHere(meta: ResumeMeta) {
  const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
  return meta.url === location.pathname + location.search && navigation?.type !== 'navigate';
}
const prefix = 'mrs.local.match.lease.';
const refreshGrace = 2 * 60_000;
const legacyGrace = 7 * 24 * 60 * 60_000;
let active = '';
let unlock: (() => void) | undefined;
let started = false;

function renew() {
  if (!active) return;
  try {
    localStorage.setItem(prefix + active, String(Date.now() + (navigator.locks ? refreshGrace : legacyGrace)));
  } catch { /* Storage may be unavailable in a private window. */ }
}

export function releaseMatch() {
  unlock?.();
  active = '';
  unlock = undefined;
}

export function retainMatch(id: string) {
  if (active === id) return;
  releaseMatch();
  active = id;
  renew();
  if (navigator.locks) {
    const held = new Promise<void>(resolve => { unlock = resolve; });
    void navigator.locks.request(prefix + id, {mode: 'shared'}, () => held).catch(() => {});
  }
}

export function forgetLease(id: string) {
  try { localStorage.removeItem(prefix + id); } catch { /* Best effort. */ }
}

export async function whenUnclaimed(id: string, action: () => Promise<void>) {
  if (navigator.locks) {
    await navigator.locks.request(prefix + id, {ifAvailable: true}, async lock => { if (lock) await action(); });
  } else {
    await action();
  }
}

export function startMatchCleanup(list: () => Promise<IDBValidKey[]>, remove: (id: string) => Promise<unknown>) {
  if (started) return;
  started = true;
  let sweeping = false;
  function expired(id: string, adoptLegacy = false) {
    const key = prefix + id;
    const until = Number(localStorage.getItem(key));
    // Give a previously released client time to reopen its timestamp-less save.
    if (!until && adoptLegacy) localStorage.setItem(key, String(Date.now() + legacyGrace));
    return until > 0 && until <= Date.now() && id !== active;
  }
  async function prune() {
    if (sweeping) return;
    sweeping = true;
    try {
      for (const id of await list()) {
        if (typeof id !== 'string' || !expired(id, true)) continue;
        await whenUnclaimed(id, async () => {
          if (expired(id)) await remove(id);
        });
      }
    } catch { /* A storage error must not prevent opening the table. */ }
    finally { sweeping = false; }
  }
  window.addEventListener('pagehide', renew);
  window.addEventListener('pageshow', renew);
  window.setInterval(() => { renew(); void prune(); }, 60_000);
  void prune();
}
