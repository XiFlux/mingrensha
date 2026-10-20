// 规则回归检查：覆盖 2026-10-19 评审中实际复现的问题，逐项断言，任何一项失败即退出码 1
// 用法：npx esbuild scripts/rules-check.ts --bundle --platform=node --outfile=scripts/.rules.cjs && node scripts/.rules.cjs
import { createGame, reducer, legalTargets, skillTargetOptions, type Action } from '../src/game/reducer';
import { buildDeck } from '../src/game/cards';
import type { Card, CardKind, GameState } from '../src/game/types';

let failed = 0;
function check(name: string, ok: boolean, detail: unknown) {
  console.log(`${ok ? '✓' : '✗'} ${name}${ok ? '' : '  → ' + JSON.stringify(detail)}`);
  if (!ok) failed++;
}

function fixture(): GameState {
  const s = createGame({ mode: 'identity5', seed: 123, chars: ['du', 'huang', 'zhang', 'hudie', 'ruan'], roles: ['commander', 'staff', 'rebel', 'rebel', 'agent'] });
  s.players = s.players.map((p) => ({ ...p, hp: 4, maxHp: 4, hand: [], equips: {}, isHuman: false }));
  Object.assign(s, { deck: buildDeck('junzheng'), discard: [], table: [], phase: 'play', turn: 0, pending: null, effectQueue: [], skillPrompt: null, dying: null });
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

// 1. 群体锦囊：首个目标濒死阵亡后，后续目标各只受 1 点伤害
{
  let s = fixture();
  s.players[1].hp = 1;
  const c = deal(s, 0, 'nanman');
  s = settle(step(s, { type: 'AI_PLAY', playerId: 0, cardId: c.id }));
  check('帮派火并：首个目标阵亡后，其余目标各掉 1 点', JSON.stringify(s.players.map((p) => p.hp)) === '[4,0,3,3,3]', s.players.map((p) => p.hp));
}
// 2. 群体锦囊：首个目标用桃自救后，后续目标各只受 1 点伤害
{
  let s = fixture();
  s.players[1].hp = 1;
  deal(s, 1, 'tao');
  const c = deal(s, 0, 'nanman');
  s = settle(step(s, { type: 'AI_PLAY', playerId: 0, cardId: c.id }));
  check('帮派火并：首个目标自救后，其余目标各掉 1 点', JSON.stringify(s.players.map((p) => p.hp)) === '[4,1,3,3,3]', s.players.map((p) => p.hp));
}
// 3. 本人放弃响应群体锦囊而濒死：之后的目标同样只结算一次
{
  let s = fixture();
  // 本人固定为 0 号位：由 4 号位出牌，本人是第一个目标，其后还有三名目标
  s.players[0].isHuman = true;
  s.players[0].hp = 1;
  // 本人改为参谋，避免本人（司令）阵亡直接结束对局
  s.players[0].role = 'staff';
  s.players[1].role = 'commander';
  s.turn = 4;
  const c = deal(s, 4, 'wanjian');
  s = settle(step(s, { type: 'AI_PLAY', playerId: 4, cardId: c.id }));
  s = step(s, { type: 'GIVE_UP' });
  s = settle(s);
  check('枪林弹雨：本人放弃后阵亡，其余目标各掉 1 点', JSON.stringify(s.players.map((p) => p.hp)) === '[0,3,3,3,4]', s.players.map((p) => p.hp));
}
// 4. 暗杀：距离 1 以内且体力不小于使用者；联谋加目标豁免距离，仍受体力条件
{
  let s = fixture();
  s.players[1].charId = 'jiang';
  s.turn = 1;
  s.players[0].meng = true;
  s.players[0].isHuman = true;
  s.players[3].hp = 2;
  const c = deal(s, 1, 'ansha');
  const normal = legalTargets(s, 1, c);
  s = step(s, { type: 'AI_PLAY', playerId: 1, cardId: c.id, target: 2 });
  const opts = skillTargetOptions(s);
  check('暗杀：距离 1 以内；联谋加目标无视距离但仍受体力条件', normal.every((t) => t === 0 || t === 2) && !opts.includes(3) && opts.includes(4), { normal, opts });
}
// 5. 经联谋分给他人的酒在当前回合结束时失效
{
  let s = fixture();
  s.players[1].charId = 'jiang';
  s.turn = 1;
  s.players[0].meng = true;
  s.players[0].isHuman = true;
  const c = deal(s, 1, 'jiu');
  s = step(s, { type: 'AI_PLAY', playerId: 1, cardId: c.id });
  s = step(s, { type: 'SKILL_SELECT', playerId: 0 });
  s = settle(step(s, { type: 'SKILL_CONFIRM' }));
  const before = s.players[0].drunk;
  s = step(s, { type: 'END_TURN' });
  check('酒：他人获得的加伤在当前回合结束失效', before && !s.players[0].drunk, { before, after: s.players[0].drunk });
}
// 6. 护心镜对本人为可选发动：先询问，不自动翻牌
{
  let s = fixture();
  s.players[0].isHuman = true;
  s.players[0].equips.armor = deal(s, 0, 'mirror');
  s.players[0].hand = [];
  deal(s, 0, 'shan');
  s.turn = 1;
  const c = deal(s, 1, 'sha');
  const deckBefore = s.deck.length;
  s = settle(step(s, { type: 'AI_PLAY', playerId: 1, cardId: c.id, target: 0 }));
  check('护心镜：本人可选择是否判定（未自动翻牌）', s.phase === 'respond' && !!s.ask?.mirror && s.deck.length === deckBefore, { phase: s.phase, ask: s.ask, deckBefore, deck: s.deck.length });
  const after = step(s, { type: 'MIRROR_JUDGE' });
  check('护心镜：发动后翻开一张判定牌', after.deck.length === deckBefore - 1, { deck: after.deck.length });
}
// 7. 牌堆与弃牌堆都空时判定不崩溃
{
  let s = fixture();
  s.players[0].equips.armor = deal(s, 0, 'mirror');
  s.deck = [];
  s.discard = [];
  s.turn = 1;
  const c: Card = { id: 'lastsha', kind: 'sha', suit: 'spade', rank: 7 };
  s.players[1].hand = [c];
  let err: unknown = null;
  try {
    s = settle(step(s, { type: 'AI_PLAY', playerId: 1, cardId: c.id, target: 0 }));
  } catch (e) {
    err = String(e);
  }
  check('判定：牌堆耗尽时不报错', err === null, err);
}

console.log(failed ? `\n${failed} 项未通过` : '\n全部通过');
process.exit(failed ? 1 : 0);
