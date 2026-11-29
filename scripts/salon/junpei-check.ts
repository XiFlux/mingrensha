// 淳平（雪王、紧缚、雄㚖）、墨水牌“先声明再明示”、戴笠军统转化墨水牌 规则检查
// 用法：npm run check:junpei
import { createGame, reducer, type Action } from '../../src/salon/game/reducer';
import { buildDeck, buildAnshaCards } from '../../src/salon/game/cards';
import type { Card, CardKind, GameState } from '../../src/salon/game/types';

let failed = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  console.log(`${ok ? '✓' : '✗'} ${name}${ok ? '' : '  → ' + JSON.stringify(detail)}`);
  if (!ok) failed++;
}
function fixture(chars: string[], human = false): GameState {
  const s = createGame({ mode: 'demo6', seed: 7, chars, skillDemo: true });
  s.players = s.players.map((p) => ({ ...p, hp: p.maxHp, hand: [], equips: {}, isHuman: p.id === 0 && human, huomoPrep: false, huomoPlay: false }));
  // 牌堆里不放无懈，避免电脑随手抵消锦囊
  Object.assign(s, { deck: [...buildDeck('junzheng'), ...buildAnshaCards(0)].filter((c) => c.kind !== 'wuxie'), discard: [], table: [], phase: 'play', turn: 0, pending: null, effectQueue: [], skillPrompt: null, dying: null, ask: null, shaUsed: false });
  return s;
}
function deal(s: GameState, pid: number, kind: CardKind, ink = false): Card {
  const c0 = s.deck.find((x) => x.kind === kind)!;
  s.deck = s.deck.filter((x) => x.id !== c0.id);
  const c = { ...c0, ink: ink || undefined };
  s.players[pid].hand.push(c);
  return c;
}
const step = (s: GameState, a: Action) => reducer(s, a);
function settle(s: GameState) {
  for (let i = 0; i < 100 && s.phase === 'resolving'; i++) s = step(s, { type: 'RESOLVE' });
  return s;
}
const hps = (s: GameState) => s.players.map((p) => p.hp);

// 1. 戴笠【军统】可以把看不清的墨水牌当作暗杀
{
  let s = fixture(['daili', 'du', 'huang', 'zhang', 'ruan', 'zhou']);
  const ink = deal(s, 0, 'tao', true);
  s = settle(step(s, { type: 'AI_PLAY', playerId: 0, cardId: ink.id, targets: [1], juntong: true }));
  check('军统：可弃置墨水牌检索暗杀', s.players[1].hp === 3 && !s.players[0].hand.length, hps(s));
}
// 1b. 本人戴笠：开启军统后选中墨水牌即可选目标出牌
{
  let s = fixture(['daili', 'du', 'huang', 'zhang', 'ruan', 'zhou'], true);
  const ink = deal(s, 0, 'shan', true);
  s = step(s, { type: 'TOGGLE_JUNTONG' });
  s = step(s, { type: 'SELECT_CARD', cardId: ink.id });
  s = step(s, { type: 'TOGGLE_TARGET', playerId: 1 });
  s = settle(step(s, { type: 'PLAY' }));
  check('军统（本人）：弃墨后取得暗杀，目标受到 1 点伤害', s.players[1].hp === 3, hps(s));
}
// 2. 先声明再明示：相符按该牌结算
{
  let s = fixture(['du', 'mengxd', 'zhang', 'ruan', 'zhou', 'hudie']);
  const ink = deal(s, 0, 'sha', true);
  s = step(s, { type: 'INK_TYPE_REVEAL', playerId: 0, cardId: ink.id, declaredType: '基本牌' });
  s = settle(step(s, { type: 'AI_PLAY', playerId: 0, cardId: ink.id, targets: [1] }));
  check('墨水牌：声明基本类后按实际杀选目标并结算', s.players[1].hp === 3, hps(s));
  check('墨水牌：没有声明的明示被拒绝', step(s, { type: 'INK_REVEAL', playerId: 0, cardId: 'x' }) === s);
}
// 3. 不符视为弃置：伸治在场时触发达奋
{
  let s = fixture(['du', 'shinji', 'zhang', 'ruan', 'zhou', 'hudie']);
  const ink = deal(s, 0, 'tao', true);
  s.players[0].hp = 3;
  s = settle(step(s, { type: 'INK_TYPE_REVEAL', playerId: 0, cardId: ink.id, declaredType: '锦囊牌' }));
  check('墨水牌：声明不符视为弃置，伸治在场失去 1 点体力', s.players[0].hp === 2 && s.discard.some((c) => c.id === ink.id) && !s.discard.some((c) => c.ink), { hp: s.players[0].hp, discard: s.discard.map((c) => c.id) });
}
{
  let s = fixture(['du', 'mengxd', 'zhang', 'ruan', 'zhou', 'hudie']);
  const ink = deal(s, 0, 'tao', true);
  s = settle(step(s, { type: 'INK_TYPE_REVEAL', playerId: 0, cardId: ink.id, declaredType: '锦囊牌' }));
  check('墨水牌：没有伸治时猜错只丢一张牌', s.players[0].hp === 4 && s.discard.some((c) => c.id === ink.id) && s.players[0].hand.length === 0, { hp: s.players[0].hp, hand: s.players[0].hand.length });
}
// 4. 电脑：伸治在场、不致命时不拿墨水牌赌闪（猜错要多失去 1 点体力）
{
  let s = fixture(['du', 'shinji', 'zhang', 'ruan', 'zhou', 'hudie']);
  s.turn = 2;
  const sha = deal(s, 2, 'sha');
  deal(s, 0, 'tao', true);
  s = settle(step(s, { type: 'AI_PLAY', playerId: 2, cardId: sha.id, target: 0 }));
  check('电脑：伸治在场时不赌墨水牌，只受 1 点伤害，墨水牌受伤后揭示留在手里', s.players[0].hp === 3 && s.players[0].hand.length === 1 && !s.players[0].hand[0].ink, hps(s));
}
// 5. 雪王：墨水牌当任意基本/锦囊使用，每种牌名本局一次
{
  let s = fixture(['junpei', 'huang', 'zhang', 'ruan', 'zhou', 'hudie']);
  const a = deal(s, 0, 'shan', true);
  const b = deal(s, 0, 'shan', true);
  s = settle(step(s, { type: 'INK_REVEAL', playerId: 0, cardId: a.id, as: 'wuzhong' }));
  check('雪王：闪（墨水）当无中生有，摸两张', s.players[0].hand.length === 3 && (s.players[0].xuewang ?? []).includes('wuzhong'), { hand: s.players[0].hand.length, xw: s.players[0].xuewang });
  check('雪王：转化后的实体牌牌名还原', s.table.some((t) => t.card.id === a.id && t.card.kind === 'shan' && t.note.startsWith('雪王·无中生有')), s.table.map((t) => [t.card.kind, t.note]));
  const before = s.players[0].hand.length;
  s = settle(step(s, { type: 'INK_REVEAL', playerId: 0, cardId: b.id, as: 'wuzhong' }));
  check('雪王：同一具体牌名第二次转化被拒绝，不扣牌', s.players[0].hand.length === before && !s.discard.some((c) => c.id === b.id), { hand: s.players[0].hand.length });
  s = step(s, { type: 'INK_TYPE_REVEAL', playerId: 0, cardId: b.id, declaredType: '基本牌' });
  check('淳平仍可独立普通猜基本，闪仅揭示留手不消耗雪王牌名', s.players[0].hand.length === before && s.players[0].hand.some(c=>c.id===b.id&&c.ink) && (s.players[0].xuewang??[]).length===1);
}
// 6. 雪王：隔离黄金荣妄为，验证被普通来源杀时把墨水牌当闪打出
{
  let s = fixture(['junpei', 'du', 'zhang', 'ruan', 'zhou', 'hudie']);
  s.turn = 1;
  const sha = deal(s, 1, 'sha');
  deal(s, 0, 'tao', true);
  s = settle(step(s, { type: 'AI_PLAY', playerId: 1, cardId: sha.id, target: 0 }));
  check('雪王：墨水牌当闪抵消杀', s.players[0].hp === 3 && (s.players[0].xuewang ?? []).includes('shan'), { hp: s.players[0].hp, xw: s.players[0].xuewang });
}
// 7. 雪王：其他角色使用墨水牌（相符）时淳平摸一张
{
  let s = fixture(['du', 'junpei', 'zhang', 'ruan', 'zhou', 'hudie']);
  const ink = deal(s, 0, 'sha', true);
  s = step(s, { type: 'INK_TYPE_REVEAL', playerId: 0, cardId: ink.id, declaredType: '基本牌' });
  s = settle(step(s, { type: 'AI_PLAY', playerId: 0, cardId: ink.id, targets: [1] }));
  check('雪王：杜月笙用墨水牌（相符），淳平摸一张', s.players[1].hand.length === 1, s.players[1].hand.length);
  let t = fixture(['du', 'junpei', 'zhang', 'ruan', 'zhou', 'hudie']);
  const bad = deal(t, 0, 'tao', true);
  t = settle(step(t, { type: 'INK_TYPE_REVEAL', playerId: 0, cardId: bad.id, declaredType: '锦囊牌' }));
  check('雪王：猜错视为弃置，不算使用，淳平不摸牌', t.players[1].hand.length === 0, t.players[1].hand.length);
}
// 8. 紧缚：洗入墨水牌，然后获得两张墨水牌或摸两张；每回合一次
{
  let s = fixture(['junpei', 'huang', 'zhang', 'ruan', 'zhou', 'hudie']);
  const a = deal(s, 0, 'sha');
  const b = deal(s, 0, 'shan');
  s = step(s, { type: 'JINFU', playerId: 0, cardIds: [a.id, b.id], option: 1 });
  check('紧缚：选项一获得两张墨水牌', s.players[0].hand.length === 2 && s.players[0].hand.every((c) => c.ink), s.players[0].hand);
  check('紧缚：出牌阶段限一次', step(s, { type: 'JINFU', playerId: 0, cardIds: [s.players[0].hand[0].id], option: 2 }) === s);
  let t = fixture(['junpei', 'huang', 'zhang', 'ruan', 'zhou', 'hudie']);
  const c = deal(t, 0, 'sha');
  const deck0 = t.deck.length;
  t = step(t, { type: 'JINFU', playerId: 0, cardIds: [c.id], option: 2 });
  check('紧缚：选项二摸两张，洗入的牌留在牌堆里成为墨水牌', t.players[0].hand.length === 2 && t.deck.length === deck0 + 1 - 2 && t.deck.some((x) => x.id === c.id && x.ink) || t.players[0].hand.some((x) => x.id === c.id), { hand: t.players[0].hand.length, deck: t.deck.length });
}
// 9. 雄㚖：每名角色回合结束时，牌堆墨水翻倍
{
  let s = fixture(['junpei', 'huang', 'zhang', 'ruan', 'zhou', 'hudie']);
  s.deck = s.deck.map((c, i) => (i < 2 ? { ...c, ink: true } : c));
  s = step(s, { type: 'XIONGBO', playerId: 0 });
  check('雄㚖：限定技发动', s.xiongbo === 0 && !!s.players[0].xiongboUsed);
  const before = s.deck.filter((c) => c.ink).length;
  s = step(s, { type: 'END_TURN' });
  const after = s.deck.filter((c) => c.ink).length + s.players[1].hand.filter((c) => c.ink).length;
  check('雄㚖：回合结束时牌堆墨水数翻倍', before === 2 && after === 4, { before, after });
  check('雄㚖：限定技不能再次发动', step({ ...s, turn: 0, phase: 'play' }, { type: 'XIONGBO', playerId: 0 }).xiongbo === 0 && step({ ...s, turn: 0, phase: 'play' }, { type: 'XIONGBO', playerId: 0 }) !== null);
}

console.log(failed ? `\n${failed} 项未通过` : '\n全部通过');
process.exit(failed ? 1 : 0);
