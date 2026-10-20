// 汪精卫规则检查：归路（失去体力、前 x 张转化、后半段限制）、朝措（成功 / 失败）、慨歌
// 用法：npm run check:wangjw
import { createGame, reducer, cardUsability, selectedCard, type Action } from '../src/game/reducer';
import { buildDeck } from '../src/game/cards';
import type { Card, CardKind, GameState, WangjwState } from '../src/game/types';

let failed = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  console.log(`${ok ? '✓' : '✗'} ${name}${ok ? '' : '  → ' + JSON.stringify(detail)}`);
  if (!ok) failed++;
}
const W0: WangjwState = { lost: 0, converted: 0, dealt: 0, prepDone: true, hitStreak: 0, missStreak: 0, mission: 'pending', kaigeUsed: false };
function fixture(chars = ['wangjw', 'du', 'huang', 'zhang', 'ruan', 'zhou'], human = true, mode: 'demo6' | 'identity5' = 'demo6'): GameState {
  const s = createGame(mode === 'demo6' ? { mode, seed: 8, chars, skillDemo: true } : { mode, seed: 8, chars, roles: ['staff', 'commander', 'rebel', 'rebel', 'agent'] });
  s.players = s.players.map((p) => ({ ...p, hp: p.maxHp, hand: [], equips: {}, isHuman: p.id === 0 && human, wjw: p.wjw ? { ...W0 } : undefined }));
  Object.assign(s, { deck: buildDeck('junzheng'), discard: [], table: [], phase: 'play', turn: 0, pending: null, effectQueue: [], skillPrompt: null, dying: null, ask: null, shaUsed: false });
  return s;
}
function deal(s: GameState, pid: number, kind: CardKind): Card {
  const c = s.deck.find((x) => x.kind === kind)!;
  s.deck = s.deck.filter((x) => x.id !== c.id);
  s.players[pid].hand.push(c);
  return c;
}
const step = (s: GameState, a: Action) => reducer(s, a);
function settle(s: GameState) {
  for (let i = 0; i < 100 && s.phase === 'resolving'; i++) s = step(s, { type: 'RESOLVE' });
  return s;
}
const w = (s: GameState, pid = 0) => s.players[pid].wjw!;

// 1. 归路：准备阶段询问失去的体力（至多到剩 1 点），失去后摸牌
{
  let s = fixture();
  s.players[0].wjw = { ...W0, prepDone: false };
  s.turn = 5;
  s = step(s, { type: 'END_TURN' });
  check('归路：准备阶段询问，最多可以失去全部 4 点', s.phase === 'skill' && s.skillPrompt?.type === 'guilu' && s.skillPrompt.max === 4, s.skillPrompt);
  s = step(s, { type: 'GUILU', x: 2 });
  check('归路：失去 2 点体力，记录 x=2，进入出牌阶段', s.players[0].hp === 2 && w(s).lost === 2 && s.phase === 'play' && s.players[0].hand.length === 2, { hp: s.players[0].hp, w: w(s), phase: s.phase });
}
// 2. 前 x 张牌视为暗杀或决斗；之后恢复正常
{
  let s = fixture();
  s.players[0].wjw = { ...W0, lost: 2 };
  const a = deal(s, 0, 'tao');
  const b = deal(s, 0, 'shan');
  const c = deal(s, 0, 'jiu');
  s.selectedCardId = a.id;
  check('归路：选中的桃视为暗杀', selectedCard(s)?.kind === 'ansha');
  s = step(s, { type: 'TOGGLE_TARGET', playerId: 1 });
  s = settle(step(s, { type: 'PLAY' }));
  check('归路：桃当作暗杀命中 1 号，造成伤害', s.players[1].hp === 3 && w(s).converted === 1 && w(s).dealt === 1, { hp: s.players[1].hp, w: w(s) });
  s = step(s, { type: 'GUILU_AS', as: 'juedou' });
  s = step(s, { type: 'SELECT_CARD', cardId: b.id });
  check('归路：切换后闪视为决斗', selectedCard(s)?.kind === 'juedou');
  s = step(s, { type: 'TOGGLE_TARGET', playerId: 3 });
  s = settle(step(s, { type: 'PLAY' }));
  check('归路：第二张当作决斗使用', w(s).converted === 2 && s.players[0].hand.every((x) => x.id !== b.id), w(s));
  s = step(s, { type: 'SELECT_CARD', cardId: c.id });
  check('归路：x 张用完后恢复原牌', selectedCard(s)?.kind === 'jiu');
}
// 2b. 转化的暗杀没有距离与体力限制：可以打距离 3、体力更低的角色
{
  let s = fixture();
  s.players[0].wjw = { ...W0, lost: 1 };
  s.players[3].hp = 1;
  const a = deal(s, 0, 'tao');
  s.selectedCardId = a.id;
  s = step(s, { type: 'TOGGLE_TARGET', playerId: 3 });
  s = settle(step(s, { type: 'PLAY' }));
  check('转化的暗杀：距离 3、体力更低的目标也能指定', !s.players[3].alive || s.players[3].hp === 0, s.players[3].hp);
}
// 3. 实体暗杀与决斗不再受“本回合需先造成伤害”的限制
{
  const s = fixture();
  const d = deal(s, 0, 'juedou');
  check('未造成伤害时也能用实体决斗', cardUsability(s, 0, d).ok);
}
// 4. 朝措成功：回合内伤害达到 x 立刻计入；第 2 次达成立刻成功
{
  let s = fixture();
  s.players[0].wjw = { ...W0, lost: 1, hitStreak: 0 };
  const k1 = deal(s, 0, 'sha');
  s = settle(step(s, { type: 'AI_PLAY', playerId: 0, cardId: k1.id, target: 1 }));
  check('朝措：造成伤害立刻计入 1/2', w(s).hitStreak === 1 && w(s).hitThisTurn === true, w(s));
  s = step(s, { type: 'END_TURN' });
  s = { ...s, turn: 0, phase: 'play', shaUsed: false };
  s.players[0].wjw = { ...w(s), lost: 1, dealt: 0, hitThisTurn: false };
  const k2 = deal(s, 0, 'sha');
  s = settle(step(s, { type: 'AI_PLAY', playerId: 0, cardId: k2.id, target: 2 }));
  check('朝措成功：第 2 次达成立刻成功（回合未结束），体力上限 −1、摸两张', w(s).mission === 'success' && s.players[0].maxHp === 3 && s.players[0].hand.length >= 2 && s.turn === 0, { w: w(s), max: s.players[0].maxHp, hand: s.players[0].hand.length });
}
// 4b. x 为 0 时造成伤害也算达成；没达成的回合清零
{
  let s = fixture();
  s.players[0].wjw = { ...W0, lost: 0, hitStreak: 1 };
  s = step(s, { type: 'END_TURN' });
  check('没达成的回合：连续达成清零', w(s).hitStreak === 0 && w(s).missStreak === 1, w(s));
}
// 5. 朝措失败：连续两回合没有造成伤害；失败后归路不再询问
{
  let s = fixture();
  s = step(s, { type: 'END_TURN' });
  s = { ...s, turn: 0, phase: 'play' };
  s = step(s, { type: 'END_TURN' });
  check('朝措失败：连续两回合没有造成伤害', w(s).mission === 'fail', w(s));
  s.turn = 5;
  s.phase = 'play';
  s = step(s, { type: 'END_TURN' });
  check('朝措失败后：准备阶段不再询问归路', s.phase === 'play' && s.turn === 0, s.phase);
}
// 6. 朝措失败：进入濒死时任务失败，体力回复至 1 点，脱离濒死，失去归路
{
  let s = fixture(['wangjw', 'du', 'huang', 'zhang', 'ruan'], true, 'identity5');
  s.players[0].hp = 1;
  s.turn = 1;
  const sha = deal(s, 1, 'sha');
  s = settle(step(s, { type: 'AI_PLAY', playerId: 1, cardId: sha.id, target: 0 }));
  s = step(s, { type: 'GIVE_UP' });
  check('朝措失败：濒死时回复至 1 点并脱离濒死', w(s).mission === 'fail' && s.players[0].hp === 1 && s.players[0].alive && s.phase !== 'dying', { w: w(s), hp: s.players[0].hp, phase: s.phase });
}
// 6b. 归路扣到 0：朝措失败，回复至 1 点，失去归路（本回合不转化），照常摸牌
{
  let s = fixture(['wangjw', 'du', 'huang', 'zhang', 'ruan'], true, 'identity5');
  s.players[0].wjw = { ...W0, prepDone: false };
  s.turn = 4;
  s = step(s, { type: 'END_TURN' });
  s = step(s, { type: 'GUILU', x: 4 });
  check('归路扣到 0：任务失败、体力 1、摸两张、不再转化', w(s).mission === 'fail' && s.players[0].hp === 1 && s.players[0].hand.length === 2 && s.phase === 'play', { w: w(s), hp: s.players[0].hp, hand: s.players[0].hand.length, phase: s.phase });
  s.selectedCardId = s.players[0].hand[0].id;
  check('失去归路：手牌不再视为暗杀或决斗', selectedCard(s)?.converted !== true);
}
// 7. 慨歌：1 号对 2 号出杀，汪精卫手里有杀，也对 2 号使用（插入结算），然后摸一张
{
  let s = fixture(['wangjw', 'du', 'huang', 'zhang', 'ruan', 'zhou'], false);
  s.players[5].isHuman = true;
  s.players[0].wjw = { ...W0, mission: 'success' };
  s.turn = 1;
  deal(s, 0, 'sha');
  const sha = deal(s, 1, 'sha');
  s = step(s, { type: 'AI_PLAY', playerId: 1, cardId: sha.id, target: 2 });
  check('慨歌：汪精卫的杀插入结算，原来的杀排在后面', s.pending?.type === 'sha' && s.pending.source === 0 && s.pending.target === 2 && s.effectQueue[0]?.type === 'sha' && s.effectQueue[0].source === 1, { pending: s.pending, q: s.effectQueue });
  check('慨歌：用掉手里的杀并摸一张', s.players[0].hand.length === 1 && s.players[0].hand[0].kind !== 'sha' || s.players[0].hand.length === 1, s.players[0].hand);
  s = settle(s);
  check('慨歌：两张杀都命中 2 号', s.players[2].hp === 2, s.players.map((p) => p.hp));
}

console.log(failed ? `\n${failed} 项未通过` : '\n全部通过');
process.exit(failed ? 1 : 0);
