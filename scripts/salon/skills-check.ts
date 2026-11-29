import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { buildDeck } from '../../src/salon/game/cards';
import { aiDecide, createGame, equipList, handLimit, JIANG_DEMO_CONFIG, legalTargets, reducer, skillTargetOptions, type Action } from '../../src/salon/game/reducer';
import type { Card, CardKind, GameState } from '../../src/salon/game/types';

const passed: string[] = [];
function test(name: string, fn: () => void) { fn(); passed.push(name); }
function fixture(): GameState {
  const s = createGame({ ...JIANG_DEMO_CONFIG, chars: ['du', 'jiang', 'huang', 'zhang', 'ruan', 'zhou'] });
  // 技能规则用例显式公开身份；隐藏身份的电脑策略由 ai-fairness-check 独立验证。
  return { ...s, mode: 'identity5', players: s.players.map((p, i) => ({ ...p, role: (['commander', 'staff', 'rebel', 'rebel', 'agent', 'staff'] as const)[i], roleOpen: true, hp: 4, maxHp: 4, hand: [], equips: {}, meng: false, chongyan: false, yuhuo: false, huidiUsed: false })), deck: buildDeck('junzheng'), discard: [], table: [], effectQueue: [], pending: null, skillPrompt: null, rescueReturn: null, turn: 1, firstTurn: 0, round: 1, phase: 'play', dying: null, selectedCardId: null, selectedTargets: [], shaUsed: false, huidi: null };
}
function deal(s: GameState, pid: number, kind: CardKind): Card {
  const c = s.deck.find(c => c.kind === kind)!;
  assert.ok(c, kind);
  s.deck = s.deck.filter(x => x.id !== c.id);
  s.players[pid].hand = [...s.players[pid].hand, c];
  return c;
}
function equip(s: GameState, pid: number, kind: CardKind, slot: 'weapon' | 'armor') {
  const c = deal(s, pid, kind);
  s.players[pid].hand = s.players[pid].hand.filter(x => x.id !== c.id);
  s.players[pid].equips = { ...s.players[pid].equips, [slot]: c };
  return c;
}
const allCards = (s: GameState) => [...s.deck, ...s.discard, ...s.table.map(t => t.card), ...s.players.flatMap(p => [...p.hand, ...equipList(p)])].filter(c=>!c.virtual);
function step(s: GameState, action: Action): GameState {
  const before = allCards(s).map(c => c.id).sort();
  const next = reducer(s, action);
  const after = allCards(next).map(c => c.id).sort();
  assert.deepEqual(after, before, `card conservation: ${action.type}`);
  assert.equal(new Set(after).size, after.length, `no duplicates: ${action.type}`);
  return next;
}
function settle(s: GameState): GameState {
  for (let i = 0; i < 40 && s.phase === 'resolving'; i++) s = step(s, { type: 'RESOLVE' });
  return s;
}
function use(s: GameState, kind: CardKind, target?: number): GameState {
  const c = deal(s, 1, kind);
  return step(s, { type: 'AI_PLAY', playerId: 1, cardId: c.id, target });
}
function choose(s: GameState, operation: 'add' | 'remove', target: number): GameState {
  s = step(s, { type: 'SKILL_MODE', operation });
  s = step(s, { type: 'SKILL_SELECT', playerId: target });
  return step(s, { type: 'SKILL_CONFIRM' });
}

test('开局联谋：逐人至多额外一张，三个盟标记', () => {
  const s = createGame(JIANG_DEMO_CONFIG);
  assert.equal(s.players[0].hand.length, 9);
  assert.deepEqual(s.players.filter(p => p.meng).map(p => p.id), [1, 3, 5]);
  assert.equal(s.phase, 'play');
});
test('联谋询问、拒绝、旧盟到期与重复提交', () => {
  let s = fixture(); s.turn = 0; s.players[0].meng = true;
  s = step(s, { type: 'END_TURN' });
  assert.equal(s.skillPrompt?.type, 'lianmou');
  assert.equal(s.players[0].meng, false);
  const before = s.players[1].hand.length;
  s = step(s, { type: 'LIANMOU_OFFER', accept: true });
  assert.equal(s.players[0].meng, true);
  assert.equal(s.players[1].hand.length - before, 4); // 本人及五号位参谋各支持一次
  const stable = s;
  assert.deepEqual(step(s, { type: 'LIANMOU_OFFER', accept: true }), stable);
  s.turn = 5;
  s = step(s, { type: 'END_TURN' });
  assert.equal(s.players[0].meng, true); // 一轮边界不移除
  s.players[0].hand = []; // 本用例仅考察新摸牌阶段，避免进入弃牌阶段
  s = reducer(s, { type: 'END_TURN' });
  assert.equal(s.players[0].meng, false);
  s = step(s, { type: 'LIANMOU_OFFER', accept: false });
  assert.equal(s.players[0].meng, false);
});
test('毁堤限定一次，下一轮冲淹，再下一轮全员余祸', () => {
  let s = step(fixture(), { type: 'USE_HUIDI', playerId: 1 });
  assert.deepEqual(s.huidi, { source: 1, floodRound: 2, aftermathRound: 3 });
  assert.equal(s.players.some(p => p.chongyan), false);
  assert.deepEqual(step(s, { type: 'USE_HUIDI', playerId: 1 }), s);
  deal(s, 0, 'shan'); equip(s, 0, 'vest', 'armor'); s.turn = 5;
  s = step(s, { type: 'END_TURN' });
  assert.equal(s.round, 2); assert.equal(s.players[1].chongyan, false);
  assert.ok(s.players.filter(p => p.id !== 1).every(p => p.chongyan));
  assert.equal(equipList(s.players[0]).length, 0); assert.equal(s.players[0].hand.length, 2);
  s.turn = 5;
  s = step(s, { type: 'END_TURN' });
  assert.equal(s.round, 3); assert.ok(s.players.every(p => p.yuhuo && !p.chongyan));
});
test('冲淹（有盟）：保留全部装备，手牌弃一半（向下取整），本人挑保留的牌，可改选', () => {
  let s = fixture(); s.turn = 5; s.round = 2; s.players[0].chongyan = true; s.players[0].meng = true;
  const a = deal(s, 0, 'tao'); const b = deal(s, 0, 'shan'); const c3 = deal(s, 0, 'sha');
  const w = equip(s, 0, 'mauser', 'weapon'); const armor = equip(s, 0, 'vest', 'armor');
  s = step(s, { type: 'END_TURN' }); assert.equal(s.skillPrompt?.type, 'chongyan');
  // 3 张手牌：弃 1 张，保留 2 张；第三张选不上，取消一张后可改选
  s = step(s, { type: 'FLOOD_KEEP', area: 'hand', cardId: a.id });
  s = step(s, { type: 'FLOOD_KEEP', area: 'hand', cardId: b.id });
  s = step(s, { type: 'FLOOD_KEEP', area: 'hand', cardId: c3.id });
  assert.ok(s.skillPrompt?.type === 'chongyan' && s.skillPrompt.keep.length === 2);
  s = step(s, { type: 'FLOOD_KEEP', area: 'hand', cardId: a.id });
  s = step(s, { type: 'FLOOD_KEEP', area: 'hand', cardId: c3.id });
  s = step(s, { type: 'FLOOD_CONFIRM' });
  assert.equal(s.players[0].hand.length, 4); assert.ok(s.players[0].hand.some(c => c.id === b.id) && s.players[0].hand.some(c => c.id === c3.id));
  assert.deepEqual(equipList(s.players[0]).map(c => c.id).sort(), [w.id, armor.id].sort());
  assert.ok(s.discard.some(c => c.id === a.id));
});
test('冲淹（无盟）：弃置全部装备与一半手牌（向上取整）', () => {
  let s = fixture(); s.turn = 5; s.round = 2; s.players[0].chongyan = true; s.players[0].meng = false;
  for (let i = 0; i < 3; i++) deal(s, 0, 'sha');
  equip(s, 0, 'mauser', 'weapon');
  s = step(s, { type: 'END_TURN' });
  assert.equal(s.skillPrompt, null);
  assert.equal(equipList(s.players[0]).length, 0);
  assert.equal(s.players[0].hand.length, 1 + 2);
});
test('余祸：包含联谋额外摸牌、总数减半向上取整', () => {
  let s = fixture(); s.turn = 0; s.players[1].yuhuo = true;
  s = step(s, { type: 'END_TURN' }); s = step(s, { type: 'LIANMOU_OFFER', accept: false });
  assert.equal(s.players[1].hand.length, 2); // 2 + 一名电脑参谋支持 = 3，向上取整为 2
});
test('余祸：手牌上限 −1，不再弃光手牌；有盟才移除技能，装备保留', () => {
  for (const meng of [false, true]) {
    let s = fixture(); s.turn = 0; s.players[0].yuhuo = true; s.players[0].meng = meng;
    deal(s, 0, 'shan'); deal(s, 0, 'tao'); equip(s, 0, 'vest', 'armor');
    assert.equal(handLimit(s, 0), Math.max(0, s.players[0].hp - 1));
    s = step(s, { type: 'END_TURN' });
    assert.ok(s.players[0].hand.length >= 1); assert.equal(s.players[0].yuhuo, !meng); assert.equal(equipList(s.players[0]).length, 1);
  }
});
test('多目标杀：无视距离与人数，依次扣血，牌只消耗一次', () => {
  let s = fixture(); s.players[0].meng = true;
  const c = deal(s, 1, 'sha'); assert.ok(!legalTargets(s, 1, c).includes(4));
  s = step(s, { type: 'AI_PLAY', playerId: 1, cardId: c.id, target: 2 });
  assert.ok(skillTargetOptions(s).includes(4)); assert.ok(!skillTargetOptions(s).includes(1));
  s = choose(s, 'add', 4); s = settle(s);
  assert.equal(s.players[2].hp, 3); assert.equal(s.players[4].hp, 3);
  assert.equal(s.players[1].hand.length, 0); assert.equal(s.table.filter(t => t.card.id === c.id).length, 1);
});
test('允许移空目标；无目标仍消耗该牌与杀次数', () => {
  let s = fixture(); s.players[0].meng = true;
  s = use(s, 'sha', 2); s = choose(s, 'remove', 2);
  assert.equal(s.phase, 'play'); assert.equal(s.pending, null); assert.equal(s.players[2].hp, 4); assert.equal(s.shaUsed, true);
});
test('多个盟友按座次各修改一次，后手可以移除先手增加的目标', () => {
  let s = fixture(); s.players[0].meng = true; s.players[3].meng = true; s.players[5].meng = true;
  // 明确提交技能选择，避免将旧 AI 固定按低编号选人的行为写成规则。
  s.players[3].isHuman = true; s.players[5].isHuman = true;
  s = use(s, 'wuzhong');
  assert.ok(s.skillPrompt?.type === 'target' && s.skillPrompt.queue[0] === 3);
  s = choose({ ...s, viewerId: 3 }, 'add', 2);
  s = choose({ ...s, viewerId: 5 }, 'add', 0);
  s = { ...s, viewerId: 0 };
  assert.equal(s.skillPrompt?.type, 'target');
  if (s.skillPrompt?.type !== 'target') assert.fail('target prompt');
  assert.deepEqual(s.skillPrompt.queue, [0]); assert.deepEqual(s.skillPrompt.targets, [1, 2, 0]);
  const edits = s.log.filter(e => e.text.includes('“盟”令【无中生有】增加目标'));
  assert.ok(edits[0].text.includes('张学良')); assert.ok(edits[1].text.includes('周璇'));
  s = choose(s, 'remove', 2); s = settle(s);
  assert.equal(s.players[1].hand.length, 2); assert.equal(s.players[2].hand.length, 0); assert.equal(s.players[0].hand.length, 2);
});
test('顺手牵羊：不可选来源、空区域；可无视距离增加有牌目标', () => {
  let s = fixture(); s.players[0].meng = true;
  deal(s, 2, 'shan'); deal(s, 4, 'tao'); s = use(s, 'shun', 2);
  assert.deepEqual(skillTargetOptions(s), [4]);
  s = choose(s, 'add', 4); s = settle(s);
  assert.equal(s.players[1].hand.length, 2); assert.equal(s.players[2].hand.length, 0); assert.equal(s.players[4].hand.length, 0);
});
test('无中生有：可以增加盟友，逐人各摸两张', () => {
  let s = fixture(); s.players[0].meng = true; s = use(s, 'wuzhong');
  s = choose(s, 'add', 0); s = settle(s);
  assert.equal(s.players[0].hand.length, 2); assert.equal(s.players[1].hand.length, 2);
});
test('桃和酒：可增加合法的其他角色', () => {
  let s = fixture(); s.players[0].meng = true; s.players[0].hp = 2; s.players[1].hp = 3;
  s = use(s, 'tao'); assert.ok(!skillTargetOptions(s).includes(2)); s = choose(s, 'add', 0); s = settle(s);
  assert.equal(s.players[0].hp, 3); assert.equal(s.players[1].hp, 4);
  // 联谋：改过一次目标后移去盟；重新给盟再测酒
  assert.equal(s.players[0].meng, false); s.players[0].meng = true;
  s = use(s, 'jiu'); s = choose(s, 'add', 0); s = settle(s);
  assert.equal(s.players[0].drunk, 1); assert.equal(s.players[1].drunk, 1);
});
test('多目标杀暂停于本人响应，放弃后继续剩余目标', () => {
  let s = fixture(); s.players[0].meng = true; s = use(s, 'sha', 0);
  s = choose(s, 'add', 4); s = step(s, { type: 'RESOLVE' }); assert.equal(s.phase, 'respond');
  s = step(s, { type: 'GIVE_UP' }); s = settle(s);
  assert.equal(s.players[0].hp, 3); assert.equal(s.players[4].hp, 3);
});
test('群体锦囊移除本人，其他目标仍各结算一次', () => {
  let s = fixture(); s.players[0].meng = true; s = use(s, 'nanman'); s = choose(s, 'remove', 0); s = settle(s);
  assert.equal(s.players[0].hp, 4); assert.ok(s.players.filter(p => ![0, 1].includes(p.id)).every(p => p.hp === 3));
});
test('濒死救援桃可加目标，完成后恢复原求援流程', () => {
  let s = fixture(); s.turn = 2; s.players[0].hp = 1; s.players[0].meng = true; s.players[3].hp = 2;
  const sha = deal(s, 2, 'sha'); deal(s, 1, 'tao');
  s = step(s, { type: 'AI_PLAY', playerId: 2, cardId: sha.id, target: 0 });
  // 无视距离仅用于本用例的普通出牌起点。
  if (s.phase !== 'resolving') { s.players[2].equips.weapon = undefined; const w = equip(s, 2, 'sniper', 'weapon'); assert.ok(w); s = step(s, { type: 'AI_PLAY', playerId: 2, cardId: sha.id, target: 0 }); }
  s = step(s, { type: 'RESOLVE' }); s = step(s, { type: 'GIVE_UP' });
  assert.equal(s.skillPrompt?.type, 'target'); assert.equal(s.players[0].hp, 0);
  s = choose(s, 'add', 3); s = settle(s);
  assert.equal(s.players[0].hp, 1); assert.equal(s.players[3].hp, 3); assert.equal(s.dying, null); assert.equal(s.rescueReturn, null); assert.equal(s.phase, 'play');
});
test('群体伤害中的联谋救援保留剩余队列，不重复伤害', () => {
  let s = fixture(); s.turn = 2; s.players[0].hp = 1; s.players[0].meng = true;
  const aoe = deal(s, 2, 'nanman'); deal(s, 1, 'tao');
  s = step(s, { type: 'AI_PLAY', playerId: 2, cardId: aoe.id }); s = step(s, { type: 'RESOLVE' }); s = step(s, { type: 'GIVE_UP' });
  assert.equal(s.skillPrompt?.type, 'target'); s = step(s, { type: 'SKILL_PASS' }); s = settle(s);
  assert.equal(s.players[0].hp, 1); assert.equal(s.players[1].hp, 3);
  for (const id of [3, 4, 5]) assert.equal(s.players[id].hp, 3);
  assert.equal(s.phase, 'play'); assert.equal(s.pending, null);
});
test('多目标杀中的联谋救援：先完成全部救援，再恢复后续杀目标', () => {
  let s = fixture(); s.players[0].meng = true; s.players[0].hp = 1; s.players[3].hp = 2;
  deal(s, 1, 'tao'); s = use(s, 'sha', 0); s = choose(s, 'add', 4); s.players[0].meng = true; // 联谋改目标后移去盟：本例重新给盟，测救援时的再次调整
  s = step(s, { type: 'RESOLVE' }); s = step(s, { type: 'GIVE_UP' });
  assert.equal(s.skillPrompt?.type, 'target'); assert.equal(s.players[4].hp, 4);
  s = choose(s, 'add', 3); s = step(s, { type: 'RESOLVE' });
  assert.equal(s.players[0].hp, 1); assert.equal(s.players[4].hp, 4);
  s = step(s, { type: 'RESOLVE' });
  assert.equal(s.players[3].hp, 3); assert.equal(s.dying, null); assert.equal(s.players[4].hp, 4);
  assert.equal(s.pending?.type, 'sha'); s = settle(s); assert.equal(s.players[4].hp, 3);
});
test('本人打出闪后，多目标杀继续结算下一目标', () => {
  let s = fixture(); s.players[0].meng = true; const shan = deal(s, 0, 'shan');
  s = use(s, 'sha', 0); s = choose(s, 'add', 4); s = step(s, { type: 'RESOLVE' });
  s = step(s, { type: 'RESPOND', cardId: shan.id }); s = settle(s);
  assert.equal(s.players[0].hp, 4); assert.equal(s.players[4].hp, 3);
});
test('越阶段或非法目标的技能操作被拒绝', () => {
  const s = fixture();
  for (const a of [{ type: 'SKILL_PASS' }, { type: 'FLOOD_CONFIRM' }, { type: 'LIANMOU_OFFER', accept: true }, { type: 'SKILL_CONFIRM' }] as Action[]) assert.deepEqual(step(s, a), s);
  const pr = use({ ...s, players: s.players.map(p => p.id === 0 ? { ...p, meng: true } : p) }, 'sha', 2);
  assert.deepEqual(step(pr, { type: 'SKILL_SELECT', playerId: 1 }), pr);
});

// 30 场完整身份局：每场包含蒋介石，逐步检查全副牌守恒和阶段可推进。
const simulations: { games: number; completed: number; maxSteps: number } = { games: 30, completed: 0, maxSteps: 0 };
for (let i = 0; i < simulations.games; i++) {
  let s = createGame({ mode: 'identity5', seed: 1930 + i * 7117, chars: ['jiang', 'du', 'huang', 'ruan', 'zhou'], roles: ['commander', 'staff', 'rebel', 'rebel', 'agent'] });
  s = { ...s, players: s.players.map(p => ({ ...p, isHuman: false })) };
  let turns = 0;
  while (s.phase !== 'over' && turns++ < 20000) {
    if (s.phase === 'resolving') s = step(s, { type: 'RESOLVE' });
    else if (s.phase === 'play') { const a = aiDecide(s); assert.ok(a); s = step(s, a); }
    else if (s.phase === 'skill') {
      if (s.skillPrompt?.type === 'lianmou') s = step(s, { type: 'LIANMOU_OFFER', accept: i % 2 === 0 });
      else if (s.skillPrompt?.type === 'target') s = step(s, { type: 'SKILL_PASS' });
      else s = step(s, { type: 'FLOOD_CONFIRM' });
    } else {
      writeFileSync('output/checks/ai-fairness-2026-11-04/skills-stall.json', JSON.stringify({game:i,turns,state:s},null,2));
      assert.fail(`simulation ${i} stuck at ${s.phase}`);
    }
  }
  assert.equal(s.phase, 'over', `game ${i} must finish`);
  simulations.completed++; simulations.maxSteps = Math.max(simulations.maxSteps, turns);
}
const report = JSON.stringify({ passed, simulations }, null, 2);
writeFileSync('output/checks/skills-report.json', report);
console.log(report);
