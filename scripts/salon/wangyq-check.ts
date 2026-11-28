// 王亚樵规则检查：除奸（置奸、移去两张视为暗杀、暗杀移去奸加伤）、受袭
// 用法：npm run check:wangyq
import { createGame, reducer, type Action } from '../../src/salon/game/reducer';
import { buildDeck, isRed } from '../../src/salon/game/cards';
import type { Card, CardKind, GameState } from '../../src/salon/game/types';

let failed = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  console.log(`${ok ? '✓' : '✗'} ${name}${ok ? '' : '  → ' + JSON.stringify(detail)}`);
  if (!ok) failed++;
}

/** 0 号位为王亚樵（本人或电脑），六人演示局，清空手牌 */
function fixture(human = true): GameState {
  // 伤害专项使用4血白板，避免黄金荣新版6血与妄为改变基准。
  const s = createGame({ mode: 'demo6', seed: 9, chars: ['wangyq', 'du', 'mengxd', 'zhang', 'ruan', 'zhou'], skillDemo: true });
  s.players = s.players.map((p) => ({ ...p, hp: p.maxHp, hand: [], equips: {}, jian: [], isHuman: p.id === 0 && human }));
  Object.assign(s, { deck: buildDeck('junzheng'), discard: [], table: [], phase: 'play', turn: 0, pending: null, effectQueue: [], skillPrompt: null, dying: null, ask: null, log: [] });
  return s;
}
function take(s: GameState, kind: CardKind, red?: boolean): Card {
  const c = s.deck.find((x) => x.kind === kind && (red === undefined || isRed(x.suit) === red))!;
  s.deck = s.deck.filter((x) => x.id !== c.id);
  return c;
}
function deal(s: GameState, pid: number, kind: CardKind): Card {
  const c = take(s, kind);
  s.players[pid].hand.push(c);
  return c;
}
const step = (s: GameState, a: Action) => reducer(s, a);
function settle(s: GameState) {
  for (let i = 0; i < 100 && s.phase === 'resolving'; i++) s = step(s, { type: 'RESOLVE' });
  return s;
}
const jianOf = (s: GameState, pid: number) => s.players[pid].jian?.length ?? 0;

// 1. 置奸：每名角色限一次、至多 2 张
{
  let s = fixture();
  const a = deal(s, 0, 'sha');
  const b = deal(s, 0, 'shan');
  const c3 = deal(s, 0, 'tao');
  s = step(s, { type: 'WYQ_MODE', mode: 'zhijian' });
  s = step(s, { type: 'SELECT_CARD', cardId: a.id });
  s = step(s, { type: 'SELECT_CARD', cardId: b.id });
  s = step(s, { type: 'SELECT_CARD', cardId: c3.id });
  check('置奸：至多选 2 张', s.wyq?.cards.length === 2, s.wyq);
  s = step(s, { type: 'TOGGLE_TARGET', playerId: 1 });
  s = step(s, { type: 'WYQ_CONFIRM' });
  check('置奸：两张手牌成为 1 号的“奸”', jianOf(s, 1) === 2 && s.players[0].hand.length === 1 && !s.wyq, { jian: jianOf(s, 1), hand: s.players[0].hand.length });
  s = step(s, { type: 'WYQ_MODE', mode: 'zhijian' });
  s = step(s, { type: 'SELECT_CARD', cardId: c3.id });
  s = step(s, { type: 'TOGGLE_TARGET', playerId: 1 });
  check('置奸：同一名角色本回合不能再置', s.wyq?.target === null, s.wyq);
  s = step(s, { type: 'TOGGLE_TARGET', playerId: 2 });
  s = step(s, { type: 'WYQ_CONFIRM' });
  check('置奸：可以对另一名角色再置', jianOf(s, 2) === 1, jianOf(s, 2));
}
// 2. 除奸：1 号有 3 张奸，移去两张对其使用暗杀；移去的两张进入弃牌堆；暗杀再移去剩余一张，伤害 2
{
  let s = fixture();
  s.players[1].jian = [take(s, 'sha'), take(s, 'shan'), take(s, 'jiu')];
  s = step(s, { type: 'WYQ_MODE', mode: 'chujian' });
  s = step(s, { type: 'TOGGLE_TARGET', playerId: 1 });
  s = step(s, { type: 'TOGGLE_TARGET', playerId: 1 });
  s = step(s, { type: 'WYQ_CONFIRM' });
  check('除奸：移去两张奸，视为使用暗杀', s.phase === 'resolving' && s.pending?.type === 'ansha' && jianOf(s, 1) === 1, { phase: s.phase, pending: s.pending, jian: jianOf(s, 1) });
  check('移去的两张奸进入弃牌堆（志同已删除）', s.players[0].hand.length === 0 && s.discard.length === 2, { hand: s.players[0].hand.length, discard: s.discard.length });
  s = settle(s);
  check('暗杀指定时询问是否移去目标的奸', s.phase === 'skill' && s.skillPrompt?.type === 'jianbonus', { phase: s.phase, prompt: s.skillPrompt });
  s = step(s, { type: 'JIANBONUS', use: true });
  check('移去 1 张奸，暗杀伤害 2', s.players[1].hp === 2 && jianOf(s, 1) === 0, { hp: s.players[1].hp, jian: jianOf(s, 1), hand: s.players[0].hand.length });
  s = step(s, { type: 'WYQ_MODE', mode: 'chujian' });
  check('除奸的暗杀出牌阶段限一次', !s.wyq);
}
// 3. 除奸的暗杀无体力与距离限制；移去的来源与目标可以不同
{
  let s = fixture();
  s.players[5].hp = 1;
  s.players[2].jian = [take(s, 'sha'), take(s, 'shan')];
  s.players[5].jian = [take(s, 'jiu')];
  s.players[3].jian = [take(s, 'tao')];
  s = step(s, { type: 'WYQ_MODE', mode: 'chujian' });
  s = step(s, { type: 'TOGGLE_TARGET', playerId: 2 });
  s = step(s, { type: 'TOGGLE_TARGET', playerId: 3 });
  check('除奸：距离 2 的角色也能作为目标', s.wyq?.target === 3, s.wyq);
  s = step(s, { type: 'TOGGLE_TARGET', playerId: 3 });
  s = step(s, { type: 'TOGGLE_TARGET', playerId: 5 });
  s = step(s, { type: 'WYQ_CONFIRM' });
  s = settle(s);
  s = step(s, { type: 'JIANBONUS', use: false });
  check('除奸：对体力低于自己的角色也能暗杀', !s.players[5].alive, { hp: s.players[5].hp });
  check('阵亡角色的奸进入弃牌堆', s.players[0].hand.length === 0, s.players[0].hand.length);
}
// 3b. 其他角色使用暗杀指定有奸的目标，也可以移去 1 张奸令伤害 +1
{
  let s = fixture(false);
  s.players[5].isHuman = true;
  s.turn = 1;
  s.players[2].jian = [take(s, 'sha'), take(s, 'shan')];
  const a = deal(s, 1, 'ansha');
  s = settle(step(s, { type: 'AI_PLAY', playerId: 1, cardId: a.id, target: 2 }));
  check('他人的暗杀移去 1 张奸，伤害 2', s.players[2].hp === 2 && jianOf(s, 2) === 1, { hp: s.players[2].hp, jian: jianOf(s, 2) });
}
// 3c. 受袭判定可被有奸的角色替换：判定红，敌对的 1 号用奸换成黑，伤害 +1
{
  let s = fixture();
  s.turn = 2;
  s.players[1].jian = [take(s, 'sha', false)];
  const sha = deal(s, 2, 'sha');
  s.deck = [take(s, 'tao', true), ...s.deck];
  s = settle(step(s, { type: 'AI_PLAY', playerId: 2, cardId: sha.id, target: 0 }));
  s = step(s, { type: 'GIVE_UP' });
  s = step(s, { type: 'SHOUXI', judge: true });
  check('受袭：敌对角色用奸替换红色判定为黑色，伤害 +1', s.players[0].hp === 2 && jianOf(s, 1) === 0, { hp: s.players[0].hp, jian: jianOf(s, 1) });
}
// 4. 受袭（本人）：判定红色伤害 −1，黑色伤害 +1，也可以不判定
for (const [red, expect] of [[true, 4], [false, 2]] as const) {
  let s = fixture();
  s.turn = 1;
  const sha = deal(s, 1, 'sha');
  s.deck = [take(s, red ? 'tao' : 'sha', red), ...s.deck];
  s = settle(step(s, { type: 'AI_PLAY', playerId: 1, cardId: sha.id, target: 0 }));
  s = step(s, { type: 'GIVE_UP' });
  check(`受袭：受到伤害前询问（${red ? '红' : '黑'}）`, s.phase === 'skill' && s.skillPrompt?.type === 'shouxi', { phase: s.phase });
  s = step(s, { type: 'SHOUXI', judge: true });
  check(`受袭：判定${red ? '红色伤害 −1' : '黑色伤害 +1'}`, s.players[0].hp === expect, s.players[0].hp);
}
{
  let s = fixture();
  s.turn = 1;
  const sha = deal(s, 1, 'sha');
  s = settle(step(s, { type: 'AI_PLAY', playerId: 1, cardId: sha.id, target: 0 }));
  s = step(step(s, { type: 'GIVE_UP' }), { type: 'SHOUXI', judge: false });
  check('受袭：可以不判定，正常受到伤害', s.players[0].hp === 3 && s.phase === 'play', { hp: s.players[0].hp, phase: s.phase });
}
// 5. 受袭（电脑）：致命伤害时自动判定
{
  let s = fixture(false);
  s.players[5].isHuman = true;
  s.players[0].hp = 1;
  s.turn = 1;
  const sha = deal(s, 1, 'sha');
  s.deck = [take(s, 'tao', true), ...s.deck];
  s = settle(step(s, { type: 'AI_PLAY', playerId: 1, cardId: sha.id, target: 0 }));
  check('受袭（电脑）：致命时判定，红色免死', s.players[0].alive && s.players[0].hp === 1, { hp: s.players[0].hp, alive: s.players[0].alive });
}
// 8. 电脑王亚樵：置奸后除奸
{
  let s = fixture(false);
  s.players[5].isHuman = true;
  for (const k of ['sha', 'shan', 'jiu', 'wuzhong', 'chai'] as CardKind[]) deal(s, 0, k);
  s.players[0].isHuman = false;
  const { aiDecide } = await import('../../src/salon/game/reducer');
  let used = false;
  for (let i = 0; i < 30 && s.turn === 0; i++) {
    if (s.phase === 'resolving') { s = settle(s); continue; }
    const a = aiDecide(s);
    if (!a) break;
    if (a.type === 'AI_CHUJIAN') used = true;
    s = step(s, a);
  }
  check('电脑王亚樵会先置奸再除奸', used, s.log.slice(-6).map((l) => l.text));
}

console.log(failed ? `\n${failed} 项未通过` : '\n全部通过');
process.exit(failed ? 1 : 0);
