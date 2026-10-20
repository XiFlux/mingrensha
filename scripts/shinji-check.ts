// 伊格伸治规则检查：活墨、达奋、墨水牌、伸治背包
// 用法：npm run check:shinji
import { createGame, reducer, handLimit, cardUsability, discardNeed, type Action } from '../src/game/reducer';
import { buildDeck } from '../src/game/cards';
import type { Card, CardKind, GameState } from '../src/game/types';

let failed = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  console.log(`${ok ? '✓' : '✗'} ${name}${ok ? '' : '  → ' + JSON.stringify(detail)}`);
  if (!ok) failed++;
}
function fixture(chars = ['shinji', 'du', 'huang', 'zhang', 'ruan', 'zhou'], human = true): GameState {
  const s = createGame({ mode: 'demo6', seed: 5, chars, skillDemo: true });
  s.players = s.players.map((p) => ({ ...p, hp: p.maxHp, hand: [], equips: {}, isHuman: p.id === 0 && human, huomoPrep: false, huomoPlay: false }));
  Object.assign(s, { deck: buildDeck('junzheng'), discard: [], table: [], phase: 'play', turn: 0, pending: null, effectQueue: [], skillPrompt: null, dying: null, ask: null, shaUsed: false });
  return s;
}
function take(s: GameState, kind: CardKind): Card {
  const c = s.deck.find((x) => x.kind === kind)!;
  s.deck = s.deck.filter((x) => x.id !== c.id);
  return c;
}
function deal(s: GameState, pid: number, kind: CardKind, ink = false): Card {
  const c = { ...take(s, kind), ink: ink || undefined };
  s.players[pid].hand.push(c);
  return c;
}
const step = (s: GameState, a: Action) => reducer(s, a);
function settle(s: GameState) {
  for (let i = 0; i < 100 && s.phase === 'resolving'; i++) s = step(s, { type: 'RESOLVE' });
  return s;
}
const inkOf = (s: GameState, pid: number) => s.players[pid].hand.filter((c) => c.ink).length;

// 1. 伸治背包常驻军争牌堆；达奋：墨水牌不占伸治的手牌上限
{
  const s = createGame({ mode: 'demo6', seed: 5, chars: ['shinji', 'du', 'huang', 'zhang', 'ruan', 'zhou'], skillDemo: true });
  const all = [...s.deck, ...s.players.flatMap((p) => p.hand)];
  check('军争牌堆常驻 2 张伸治背包', all.filter((c) => c.kind === 'shinjibag').length === 2 && buildDeck('junzheng').filter((c) => c.kind === 'shinjibag').length === 2);
  const t2 = fixture();
  t2.players[0].hp = 1;
  for (const k of ['sha', 'shan', 'tao'] as CardKind[]) deal(t2, 0, k, true);
  deal(t2, 0, 'jiu');
  check('达奋：3 张墨水牌不占手牌上限，体力 1 时无需弃牌', discardNeed(t2, 0) === 0, discardNeed(t2, 0));
}
// 2. 起笔（准备阶段）：观看目标手牌与牌堆顶 3 张，调换牌堆顶顺序，污染至多 3 张
{
  let s = fixture();
  s.turn = 5;
  const a1 = deal(s, 1, 'tao');
  const b1 = deal(s, 1, 'shan');
  deal(s, 1, 'sha');
  s = step(s, { type: 'END_TURN' });
  check('起笔：准备阶段询问', s.phase === 'skill' && s.skillPrompt?.type === 'huomo' && s.skillPrompt.when === 'prepare', { phase: s.phase });
  s = step(s, { type: 'HUOMO_TARGET', playerId: 1 });
  const order = (s.skillPrompt as { order: string[] }).order;
  const [t0, t1, t2] = order;
  s = step(s, { type: 'HUOMO_MOVE', cardId: t2, dir: -1 });
  s = step(s, { type: 'HUOMO_MOVE', cardId: t2, dir: -1 });
  for (const id of [a1.id, b1.id, t0, t1]) s = step(s, { type: 'HUOMO_PICK', cardId: id });
  check('起笔：最多选 x 张（x 为体力 3）', s.skillPrompt?.type === 'huomo' && s.skillPrompt.picks.length === 3, s.skillPrompt);
  const before = s.players[0].hand.length;
  s = step(s, { type: 'HUOMO_CONFIRM' });
  const drawn = s.players[0].hand.slice(before).map((c) => c.id);
  check('起笔：调换后伸治先摸到原第 3、第 1 张', drawn[0] === t2 && drawn[1] === t0, { drawn, order });
  check('起笔：目标两张手牌被污染，伸治摸到的墨水牌他看得清', inkOf(s, 1) === 2 && s.players[0].hand.some((c) => c.id === t0 && c.ink), { ink: inkOf(s, 1) });
}
// 3. 起笔可以不发动
{
  let s = fixture();
  s.turn = 5;
  s = step(s, { type: 'END_TURN' });
  const before = s.players[0].hand.length;
  s = step(s, { type: 'HUOMO_SKIP' });
  check('起笔：不发动后继续摸牌', s.phase === 'play' && s.players[0].hand.length === before + 2, s.players[0].hand.length);
}
// 3b. 活墨：查看手牌，使用其中一张墨水杀，不受距离与次数限制
{
  let s = fixture(['shinji', 'du', 'huang', 'zhang', 'ruan', 'zhou']);
  s.shaUsed = true;
  const ink = deal(s, 3, 'sha', true);
  const tao = deal(s, 3, 'tao', true);
  s = step(s, { type: 'HUOMO_START', playerId: 0 });
  s = step(s, { type: 'HUOMO_TARGET', playerId: 3 });
  s = step(s, { type: 'HUOMO_PICK', cardId: tao.id });
  s = step(s, { type: 'HUOMO_PICK', cardId: ink.id });
  check('活墨：只能选此刻能用的墨水牌（满体力时墨水桃不行）', s.skillPrompt?.type === 'huomo' && s.skillPrompt.picks.length === 1);
  s = step(s, { type: 'HUOMO_CONFIRM' });
  check('活墨：取来的杀必须使用', s.inkCommit === ink.id && s.selectedCardId === ink.id && s.players[3].hand.length === 1, { commit: s.inkCommit });
  s = step(s, { type: 'TOGGLE_TARGET', playerId: 3 });
  s = settle(step(s, { type: 'PLAY' }));
  check('活墨：本回合已出过杀仍可使用，命中', s.players[3].hp === 3 && !s.huomoFree, { hp: s.players[3].hp });
  check('活墨：出牌阶段限一次', step(s, { type: 'HUOMO_START', playerId: 0 }).skillPrompt === null);
}
// 4. 墨水牌响应：选了墨水牌明示不是闪，就不能再改用正确的牌，此次响应失败
{
  let s = fixture(['du', 'shinji', 'huang', 'zhang', 'ruan', 'zhou']);
  s.turn = 2;
  const wrong = deal(s, 0, 'sha', true);
  deal(s, 0, 'shan');
  const sha = deal(s, 2, 'sha');
  s = settle(step(s, { type: 'AI_PLAY', playerId: 2, cardId: sha.id, target: 0 }));
  check('看不清的墨水牌可以被选作响应', cardUsability(s, 0, wrong).ok);
  s = settle(step(s, { type: 'RESPOND', cardId: wrong.id }));
  check('墨水牌明示为杀：响应失败，受到伤害，手里的闪也不能再用', s.players[0].hp === 3 && s.phase !== 'respond' && s.players[0].hand.some((c) => c.kind === 'shan'), { phase: s.phase, hp: s.players[0].hp });
}
{
  let s = fixture(['du', 'shinji', 'huang', 'zhang', 'ruan', 'zhou']);
  s.turn = 2;
  const right = deal(s, 0, 'shan', true);
  const sha = deal(s, 2, 'sha');
  s = settle(step(s, { type: 'AI_PLAY', playerId: 2, cardId: sha.id, target: 0 }));
  s = settle(step(s, { type: 'RESPOND', cardId: right.id }));
  check('墨水牌明示为闪：抵消杀', s.players[0].hp === 4 && s.players[0].hand.length === 0, { hp: s.players[0].hp });
}
// 5. 达奋：非因使用或打出弃置墨水牌（被拆）失去 1 点体力
{
  let s = fixture();
  const c = deal(s, 1, 'tao', true);
  const chai = deal(s, 0, 'chai');
  s = settle(step(s, { type: 'AI_PLAY', playerId: 0, cardId: chai.id, target: 1 }));
  s = step(s, { type: 'PICK_CARD', area: 'hand', requestId: s.takeRequest!.id, revision: s.takeRequest!.revision, slot: 0 });
  check('达奋：墨水牌被过河拆桥弃置，失去 1 点体力', s.players[1].hp === 3 && s.discard.some((x) => x.id === c.id && !x.ink), { hp: s.players[1].hp });
}
// 6. 受到伤害时揭示墨水牌
{
  let s = fixture();
  deal(s, 1, 'tao', true);
  const sha = deal(s, 0, 'sha');
  s = settle(step(s, { type: 'AI_PLAY', playerId: 0, cardId: sha.id, target: 1 }));
  check('受到伤害时揭示手牌中的墨水牌', s.players[1].hp === 3 && inkOf(s, 1) === 0, { hp: s.players[1].hp, ink: inkOf(s, 1) });
}
// 7. 伸治背包：手牌上限 +2；受伤时污染来源一张手牌
{
  let s = fixture(['du', 'huang', 'zhang', 'ruan', 'zhou', 'shinji']);
  s.players[0].equips = { armor: { id: 'bag1', kind: 'shinjibag', suit: 'club', rank: 11 } };
  check('伸治背包：手牌上限 +2', handLimit(s, 0) === 6, handLimit(s, 0));
  s.turn = 1;
  deal(s, 1, 'jiu');
  deal(s, 1, 'tao');
  const sha = deal(s, 1, 'sha');
  s = settle(step(s, { type: 'AI_PLAY', playerId: 1, cardId: sha.id, target: 0 }));
  s = step(s, { type: 'GIVE_UP' });
  check('伸治背包：受伤时伤害来源的一张手牌被污染', s.players[0].hp === 3 && inkOf(s, 1) === 1, { hp: s.players[0].hp, ink: inkOf(s, 1) });
}
// 8. 出牌阶段揭示使用：桃能用就用；闪不能用则作废
{
  let s = fixture(['du', 'shinji', 'huang', 'zhang', 'ruan', 'zhou']);
  s.players[0].hp = 2;
  const t = deal(s, 0, 'tao', true);
  const sh = deal(s, 0, 'shan', true);
  s = settle(step(s, { type: 'INK_REVEAL', playerId: 0, cardId: t.id }));
  check('揭示使用：墨水桃回复体力', s.players[0].hp === 3, s.players[0].hp);
  s = step(s, { type: 'INK_REVEAL', playerId: 0, cardId: sh.id });
  check('揭示使用：墨水闪此时不能用，作废且不掉体力', s.players[0].hand.length === 0 && s.players[0].hp === 3 && s.discard.some((c) => c.id === sh.id), { hand: s.players[0].hand, hp: s.players[0].hp });
  const k = deal(s, 0, 'sha', true);
  s = step(s, { type: 'INK_REVEAL', playerId: 0, cardId: k.id });
  check('揭示为杀：必须使用，不能取消或结束回合', s.inkCommit === k.id && step(s, { type: 'END_TURN' }) === s && step(s, { type: 'CANCEL' }).selectedCardId === k.id, { commit: s.inkCommit });
  s = step(s, { type: 'TOGGLE_TARGET', playerId: 2 });
  s = settle(step(s, { type: 'PLAY' }));
  check('揭示的杀选好目标后正常使用', s.players[2].hp === 3 && !s.inkCommit, { hp: s.players[2].hp });
}
// 9. 电脑缺闪时拿墨水牌去赌
{
  let s = fixture(['du', 'shinji', 'huang', 'zhang', 'ruan', 'zhou']);
  s.turn = 0;
  deal(s, 2, 'shan', true);
  const sha = deal(s, 0, 'sha');
  s = settle(step(s, { type: 'AI_PLAY', playerId: 0, cardId: sha.id, target: 2 }));
  check('电脑用墨水牌赌中闪', s.players[2].hp === 4, s.players[2].hp);
}

console.log(failed ? `\n${failed} 项未通过` : '\n全部通过');
process.exit(failed ? 1 : 0);
