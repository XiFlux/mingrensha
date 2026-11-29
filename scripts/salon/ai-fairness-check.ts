import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { aiDecide, aiWuxieChoice, createGame, reducer, type Action } from '../../src/salon/game/reducer';
import { aiAllied, aiAttitude, aiEnemies, aiKnownRole, aiWantsSave, observeAiCard, observeAiIntent } from '../../src/salon/game/aiRelations';
import { modePool } from '../../src/salon/game/modes';
import { IDENTITY5_ROLES, IDENTITY8_ROLES } from '../../src/salon/game/roles';
import { playerView } from '../../src/salon/online/engine';
import { physicalZones } from './mixed-sim-policy';
import type { Card, CardKind, GameState, Mode, Role } from '../../src/salon/game/types';

const dir = 'output/checks/ai-fairness-2026-11-04';
mkdirSync(dir, { recursive: true });
const passed: string[] = [], pool = modePool();
let serial = 0;
const test = (name: string, run: () => void) => { run(); passed.push(name); console.log('PASS', name); };
function fixture(mode: Mode = 'identity5', actor = 2, ownRole: Role = 'commander'): GameState {
  const count = mode === 'identity8' ? 8 : mode === 'identity5' ? 5 : mode === 'team4' ? 4 : 3;
  const roles = [...(mode === 'identity8' ? IDENTITY8_ROLES : IDENTITY5_ROLES)];
  const ownIndex = roles.indexOf(ownRole);
  [roles[actor], roles[ownIndex]] = [roles[ownIndex], roles[actor]];
  const s = createGame({ mode, seed: 9271, chars: pool.slice(0, count), roles: mode.startsWith('identity') ? roles : undefined, humanIds: Array.from({ length: count }, (_, i) => i), humanSeat: 1 });
  Object.assign(s, { turn: actor, phase: 'play', pending: null, effectQueue: [], skillPrompt: null, dying: null, ask: null, wuxie: null, aiPublic: undefined, shaUsed: false, shaTimes: 0, table: [], cardUse: null });
  s.players = s.players.map(p => ({ ...p, charId: 'du', hp: 4, maxHp: 4, hand: [], equips: {}, armorPoints: 0, isHuman: false, skillsDisabled: true, meng: false, chongyan: false, yuhuo: false, lp: undefined, wjw: undefined, roleOpen: p.role === 'commander' }));
  return s;
}
function give(s: GameState, pid: number, kind: CardKind): Card {
  const card = { id: `fair-${++serial}`, kind, suit: 'heart' as const, rank: 7 };
  s.players[pid].hand.push(card);
  return card;
}
function permutations<T>(xs: T[]): T[][] {
  return xs.length < 2 ? [xs] : xs.flatMap((x, i) => permutations(xs.filter((_, j) => j !== i)).map(rest => [x, ...rest]));
}

test('Hidden-role permutations cannot affect any hero decision in 5/8-seat games', () => {
  for (const mode of ['identity5', 'identity8'] as const) for (const own of ['commander', 'staff', 'rebel', 'agent'] as const) for (const char of pool) {
    let s = fixture(mode, 2, own);
    s.players[2] = { ...s.players[2], charId: char, skillsDisabled: false, wjw: char === 'wangjw' ? { lost: 1, converted: 0, dealt: 0, prepDone: true, hitStreak: 0, missStreak: 0, mission: 'pending', kaigeUsed: false } : undefined };
    for (const p of s.players) { give(s, p.id, 'sha'); give(s, p.id, 'shan'); }
    for (const kind of ['sha', 'juedou', 'chai', 'ansha', 'wuxie', 'tao'] as const) give(s, 2, kind);
    s.players[2].equips.weapon = { id: 'range', kind: 'sniper', suit: 'heart', rank: 4 };
    s = observeAiIntent(s, 1, [s.players.find(p => p.roleOpen)!.id], 1);
    const hidden = s.players.filter(p => p.id !== 2 && !p.roleOpen).map(p => p.id);
    const baseline = aiDecide(s);
    const orders = mode === 'identity5' ? permutations(hidden.map(id => s.players[id].role)) : Array.from({ length: hidden.length }, (_, shift) => hidden.map((_, i) => s.players[hidden[(i + shift) % hidden.length]].role));
    for (const order of orders) {
      const changed = structuredClone(s);
      hidden.forEach((id, i) => changed.players[id].role = order[i]);
      assert.deepEqual(aiDecide(changed), baseline, `${mode}/${own}/${char}`);
    }
    // A throwing getter catches even an attempted read that happens not to change the result.
    const poisoned = structuredClone(s);
    hidden.forEach(id => Object.defineProperty(poisoned.players[id], 'role', { get() { throw Error(`AI read hidden role ${id}`); } }));
    assert.deepEqual(aiDecide(poisoned), baseline);
    for (const id of hidden) { aiAttitude(poisoned, 2, id); aiWantsSave(poisoned, 2, id); }
  }
});

test('Human flags and online viewer seat never affect offensive decisions', () => {
  for (const mode of ['identity5', 'identity8', 'team4', 'landlord3'] as const) for (const char of pool) {
    const actor = 2, s = fixture(mode, actor);
    s.players[actor].charId = char; s.players[actor].skillsDisabled = false;
    for (const p of s.players) give(s, p.id, 'shan');
    give(s, actor, 'sha'); give(s, actor, 'juedou'); give(s, actor, 'chai');
    const baseline = aiDecide(s);
    for (let viewer = 0; viewer < s.players.length; viewer++) {
      if (viewer === actor) continue;
      const changed = structuredClone(s);
      changed.viewerId = viewer; changed.online = true;
      changed.players.forEach(p => p.isHuman = p.id === viewer);
      assert.deepEqual(aiDecide(changed), baseline, `${mode}/${char}/viewer${viewer}`);
    }
  }
});

const targetCounts: Record<string, number[]> = {};
test('Equal targets are distributed across all seats, including 0, for attacks and removal', () => {
  for (const mode of ['identity5', 'identity8'] as const) for (const kind of ['sha', 'chai', 'juedou'] as const) {
    const s = fixture(mode), counts = Array(s.players.length).fill(0);
    give(s, 2, kind);
    s.players[2].equips.weapon = { id: 'range', kind: 'sniper', suit: 'heart', rank: 4 };
    for (const p of s.players) if (p.id !== 2) give(s, p.id, 'shan');
    // Chai has unlimited range; Duel chooses a 1-card hand even without a Sha.
    for (let seed = 1; seed <= 2048; seed++) {
      s.rng = Math.imul(seed, 7919) >>> 0;
      const action = aiDecide(s);
      assert(action?.type === 'AI_PLAY' && action.target !== undefined, JSON.stringify(action));
      counts[action.target]++;
    }
    const expected = 2048 / (s.players.length - 1);
    counts.forEach((count, id) => { if (id !== 2) assert(Math.abs(count - expected) < expected * 0.22, `${mode}/${kind}/${id}: ${counts}`); });
    targetCounts[`${mode}/${kind}`] = counts;
  }
});

test('Public hostility/help changes beliefs; unknown does not mean trusted ally', () => {
  let s = fixture();
  assert.equal(aiAttitude(s, 2, 0), 0);
  assert(!aiAllied(s, 2, 0)); assert(!aiWantsSave(s, 2, 0));
  s = observeAiCard(s, 0, 'sha', [2]);
  assert(aiAttitude(s, 2, 0) < -0.45);
  assert.equal(aiEnemies(s, s.players[2])[0].id, 0);
  s = observeAiCard(s, 1, 'tao', [2]);
  assert(aiAllied(s, 2, 1)); assert(aiWantsSave(s, 2, 1));
  const group = observeAiCard(fixture(), 0, 'nanman', [1, 2, 3, 4]);
  assert(Math.abs(aiAttitude(group, 2, 0)) < Math.abs(aiAttitude(s, 2, 0)));
  assert(!s.aiPublic?.pressure.flat().some(n => !Number.isFinite(n)));
});

test('Wang Yaqiao and Shinji skill ties also avoid permanent seat-0 targeting', () => {
  for (const char of ['wangyq', 'shinji']) {
    const base = fixture(), counts = Array(5).fill(0);
    base.players[2].charId = char; base.players[2].skillsDisabled = false;
    for (const p of base.players.filter(p => p.id !== 2)) {
      if (char === 'wangyq') p.jian = Array.from({ length: 3 }, () => ({ id: `mark-${++serial}`, kind: 'shan', suit: 'heart', rank: 7 }));
      else { give(base, p.id, 'wuzhong').ink = true; give(base, p.id, 'shan'); }
    }
    for (let seed = 1; seed <= 512; seed++) {
      const s = structuredClone(base); s.rng = Math.imul(seed, 7919) >>> 0;
      const action = aiDecide(s)!;
      if (char === 'wangyq') {
        assert(action.type === 'AI_CHUJIAN'); counts[action.target]++;
      } else {
        assert.equal(action.type, 'HUOMO_START');
        const next = reducer(s, action);
        const source = next.players.find(p => p.id !== 2 && p.hand.length < s.players[p.id].hand.length);
        assert(source); counts[source.id]++;
      }
      for (const viewer of [0, 4]) {
        const changed = structuredClone(s); changed.players[viewer].isHuman = true; changed.viewerId = viewer;
        assert.deepEqual(aiDecide(changed), action);
      }
    }
    counts.forEach((count, id) => { if (id !== 2) assert(count > 90 && count < 170, `${char}: ${counts}`); });
    targetCounts[`identity5/${char}`] = counts;
  }
});

test('Public roles, endgame role-count deductions and agent commander protection are legitimate', () => {
  const s = fixture();
  const staff = s.players.find(p => p.role === 'staff')!;
  staff.roleOpen = true;
  assert.equal(aiKnownRole(s, 2, staff.id), 'staff');
  assert(aiAllied(s, 2, staff.id));
  s.players.forEach(p => { if (p.role !== 'rebel') p.roleOpen = true; });
  for (const p of s.players.filter(p => !p.roleOpen)) assert.equal(aiKnownRole(s, 2, p.id), 'rebel');
  const agent = fixture('identity5', 2, 'agent');
  const commander = agent.players.find(p => p.roleOpen)!;
  assert(aiWantsSave(agent, 2, commander.id));
  agent.players.forEach(p => { if (p.id !== 2 && p.id !== commander.id) p.alive = false; });
  assert(!aiWantsSave(agent, 2, commander.id));
  assert.equal(aiEnemies(agent, agent.players[2])[0].id, commander.id);
});

test('Saves and counters do not peek at hidden roles or favor human victims', () => {
  let s = fixture();
  const victim = 0;
  const w = { pd: { type: 'duel' as const, source: 3, target: victim, cur: victim }, kind: 'juedou' as const, source: 3, target: victim, chain: 0, queue: [2], tableSeq: null };
  s.phase = 'skill'; s.skillPrompt = { type: 'wuxie', source: 2 }; s.wuxie = w;
  assert(!aiWuxieChoice(s));
  s = observeAiCard(s, victim, 'tao', [2]);
  assert(aiWuxieChoice(s));
  for (const role of ['staff', 'rebel', 'agent'] as const) for (const human of [false, true]) {
    const changed = structuredClone(s);
    changed.players[victim].role = role; changed.players[victim].isHuman = human;
    assert(aiWantsSave(changed, 2, victim)); assert(aiWuxieChoice(changed));
  }
});

test('Reducer records declarations before dodge, every assassination target and rescue; online omits AI memory', () => {
  let s = fixture();
  const card = give(s, 2, 'sha');
  s = reducer(s, { type: 'AI_PLAY', playerId: 2, cardId: card.id, target: 1 });
  assert.equal(s.aiPublic?.pressure[2][1], 1);
  const view = playerView(s, 1); assert.equal(view.aiPublic, undefined);
  const a = fixture(); a.players[2].charId = 'daili'; a.players[2].skillsDisabled = false;
  const ansha = give(a, 2, 'ansha');
  const n = reducer(a, { type: 'AI_PLAY', playerId: 2, cardId: ansha.id, targets: [1, 3] });
  assert.equal(n.aiPublic?.pressure[2][1], 1); assert.equal(n.aiPublic?.pressure[2][3], 1);
  let dying = fixture(); const tao = give(dying, 2, 'tao');
  dying = observeAiCard(dying, 0, 'tao', [2]);
  dying.players[0].hp = 0; dying.players[2].isHuman = true;
  dying.phase = 'dying'; dying.dying = { victim: 0, source: 3, queue: [2] }; dying.viewerId = 2;
  dying = reducer(dying, { type: 'DYING_SAVE', cardId: tao.id });
  assert.equal(dying.aiPublic?.pressure[2][0], -1); assert.equal(dying.players[0].hp, 1);
});

const games: unknown[] = [], unfinished: unknown[] = [];
test('AI Lianmou can remove every rescue target without leaving a phantom dying phase', () => {
  let s = fixture();
  s.players[2].charId = 'jiang'; s.players[2].skillsDisabled = false;
  s.players[0].hp = 1; s.players[3].meng = true; s.turn = 3;
  s = observeAiCard(s, 0, 'tao', [2]);
  give(s, 2, 'tao');
  s.players[3].equips.weapon = { id: 'range', kind: 'sniper', suit: 'heart', rank: 4 };
  const sha = give(s, 3, 'sha');
  s = reducer(s, { type: 'AI_PLAY', playerId: 3, cardId: sha.id, target: 0 });
  for (let i = 0; i < 30 && s.phase === 'resolving'; i++) s = reducer(s, { type: 'RESOLVE' });
  assert.equal(s.players[0].alive, false);
  assert.equal(s.phase, 'play'); assert.equal(s.dying, null); assert.equal(s.rescueReturn, null);
  assert.equal(s.damageContext, null); assert.equal(s.stats?.dmg[3], 1);
});

test('Built-in bots progress with card conservation in 5/8-seat, team and landlord games', () => {
  for (const mode of ['identity5', 'identity8', 'team4', 'landlord3'] as const) for (let seed = 1; seed <= 24; seed++) {
    const count = mode === 'identity8' ? 8 : mode === 'identity5' ? 5 : mode === 'team4' ? 4 : 3;
    let s = createGame({ mode, seed: seed * 811, chars: Array.from({ length: count }, (_, i) => pool[(seed + i) % pool.length]), roles: mode === 'identity5' ? [...IDENTITY5_ROLES] : mode === 'identity8' ? [...IDENTITY8_ROLES] : undefined, humanIds: [], humanSeat: seed % count + 1 });
    const baseline = physicalZones(s).map(x => x.card.id).sort();
    let step = 0;
    for (; step < 10000 && s.phase !== 'over' && s.round <= 150; step++) {
      const action: Action | null = s.phase === 'resolving' ? { type: 'RESOLVE' } : s.phase === 'play' ? aiDecide(s) : null;
      assert(action, `${mode}/${seed}: unexpected ${s.phase}/${s.skillPrompt?.type}`);
      const next = reducer(s, action);
      assert.notEqual(next, s, `${mode}/${seed}: no progress ${action.type}`);
      s = next;
      const ids = physicalZones(s).map(x => x.card.id).sort();
      assert.deepEqual(ids, baseline, `${mode}/${seed}: card conservation at ${step}`);
      s.players.forEach(p => assert(Number.isInteger(p.armorPoints) && p.armorPoints! >= 0));
    }
    const row = { mode, seed, steps: step, round: s.round, winners: s.result?.winners };
    (s.phase === 'over' ? games : unfinished).push(row);
  }
  assert(games.length >= 90, `Only ${games.length}/96 games completed`);
});

writeFileSync(`${dir}/report.json`, JSON.stringify({ passed, targetCounts, completed: games.length, unfinished, games }, null, 2));
console.log(JSON.stringify({ passed: passed.length, targetCounts, completed: games.length, unfinished }, null, 2));
