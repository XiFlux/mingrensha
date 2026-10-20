// 鲁迅（活笔、横眉、虚拟牌）与张啸林（帮主、惧强、附敌）规则检查
// 用法：npm run check:luxun
import { createGame, reducer, legalTargets, cardUsability, type Action } from '../src/game/reducer';
import { buildDeck } from '../src/game/cards';
import type { Card, CardKind, GameState } from '../src/game/types';

let failed = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  console.log(`${ok ? '✓' : '✗'} ${name}${ok ? '' : '  → ' + JSON.stringify(detail)}`);
  if (!ok) failed++;
}
function fixture(chars: string[], human = true, mode: 'demo6' | 'identity5' = 'demo6'): GameState {
  const s = createGame(mode === 'demo6' ? { mode, seed: 3, chars, skillDemo: true } : { mode, seed: 3, chars, roles: ['staff', 'commander', 'rebel', 'rebel', 'agent'] });
  // 张啸林体力上限为 5：附敌等需要“体力更高的角色”的检查，按受过伤的 4 点体力起算
  s.players = s.players.map((p) => ({ ...p, hp: p.charId === 'zhangxl' ? 4 : p.maxHp, hand: [], equips: {}, isHuman: p.id === 0 && human }));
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
const LX = ['luxun', 'du', 'huang', 'zhang', 'ruan', 'zhou'];
const ZX = ['zhangxl', 'du', 'huang', 'zhang', 'ruan', 'zhou'];

// 1. 活笔 + 横眉：用实体杀后得到虚拟杀，虚拟杀不受次数限制，使用后不再生成
{
  let s = fixture(LX);
  const sha = deal(s, 0, 'sha');
  s = settle(step(s, { type: 'AI_PLAY', playerId: 0, cardId: sha.id, target: 1 }));
  const v = s.players[0].hand.find((c) => c.virtual);
  check('活笔：使用杀后获得一张虚拟杀', v?.kind === 'sha' && s.shaUsed, s.players[0].hand);
  check('横眉：虚拟杀不受每回合一次限制', !!v && cardUsability(s, 0, v).ok);
  s = settle(step(s, { type: 'AI_PLAY', playerId: 0, cardId: v!.id, target: 2 }));
  check('虚拟牌使用后不再触发活笔', s.players[0].hand.length === 0, s.players[0].hand);
  s = step(s, { type: 'END_TURN' });
  check('虚拟牌不进入弃牌堆，实体牌照常进入', s.discard.some((c) => c.id === sha.id) && !s.discard.some((c) => c.virtual), s.discard.map((c) => c.id));
}
// 1b. 横眉：用酒后得到虚拟酒，再喝一次，下一张杀伤害 +2（共 3 点）
{
  let s = fixture(LX);
  const jiu = deal(s, 0, 'jiu');
  const sha = deal(s, 0, 'sha');
  s = settle(step(s, { type: 'AI_PLAY', playerId: 0, cardId: jiu.id }));
  const vj = s.players[0].hand.find((c) => c.virtual && c.kind === 'jiu')!;
  s = settle(step(s, { type: 'AI_PLAY', playerId: 0, cardId: vj.id }));
  check('两次酒叠加：已饮 2 次', s.players[0].drunk === 2, s.players[0].drunk);
  s = settle(step(s, { type: 'AI_PLAY', playerId: 0, cardId: sha.id, target: 1 }));
  check('两次酒叠加：杀造成 3 点伤害', s.players[1].hp === 1, s.players[1].hp);
}
// 2. 回合结束清除手牌中的虚拟牌
{
  let s = fixture(LX);
  const w = deal(s, 0, 'wuzhong');
  s = settle(step(s, { type: 'AI_PLAY', playerId: 0, cardId: w.id }));
  check('活笔：无中生有后获得虚拟无中生有', s.players[0].hand.some((c) => c.virtual && c.kind === 'wuzhong'));
  s.players[0].hand = s.players[0].hand.filter((c) => c.virtual);
  s = step(s, { type: 'END_TURN' });
  check('回合结束时清除虚拟牌', !s.players[0].hand.some((c) => c.virtual), s.players[0].hand);
}
// 3. 横眉：身份场中虚拟顺手牵羊无距离限制；实体的仍受距离 1 限制
{
  const s = fixture(['luxun', 'du', 'huang', 'zhang', 'ruan'], true, 'identity5');
  s.players[2].hand.push(s.deck.pop()!);
  const real: Card = { id: 'r1', kind: 'shun', suit: 'spade', rank: 3 };
  const virt: Card = { ...real, id: 'r1v', virtual: true };
  check('横眉：虚拟顺手牵羊可指定距离 2 的角色', legalTargets(s, 0, virt).includes(2) && !legalTargets(s, 0, real).includes(2), { real: legalTargets(s, 0, real), virt: legalTargets(s, 0, virt) });
}
// 3b. 虚拟牌不算手牌：顺手牵羊只能拿到实体牌，手牌上限只算实体牌
{
  let s = fixture(LX);
  s.turn = 1;
  const real = deal(s, 0, 'shan');
  s.players[0].hand.push({ id: 'vv1', kind: 'sha', suit: 'spade', rank: 1, virtual: true }, { id: 'vv2', kind: 'tao', suit: 'heart', rank: 1, virtual: true });
  const shun = deal(s, 1, 'shun');
  s = settle(step(s, { type: 'AI_PLAY', playerId: 1, cardId: shun.id, target: 0 }));
  check('虚拟牌不算手牌：顺手牵羊只拿到实体牌', s.players[1].hand.some((c) => c.id === real.id) && s.players[0].hand.length === 2 && s.players[0].hand.every((c) => c.virtual), s.players[0].hand);
}
// 4. 打出闪响应不触发活笔
{
  let s = fixture(LX);
  s.turn = 1;
  deal(s, 0, 'shan');
  const sha = deal(s, 1, 'sha');
  s = settle(step(s, { type: 'AI_PLAY', playerId: 1, cardId: sha.id, target: 0 }));
  s = settle(step(s, { type: 'RESPOND', cardId: s.players[0].hand[0].id }));
  check('打出闪响应不触发活笔', s.players[0].hand.length === 0 && s.players[0].hp === 3, { hand: s.players[0].hand, hp: s.players[0].hp });
}
// 5. 帮主：失去 1 点体力视为帮派火并；限一次；体力 1 时不能发动
{
  let s = fixture(ZX);
  s = step(s, { type: 'BANGZHU', playerId: 0 });
  check('帮主：失去 1 点体力，视为使用帮派火并', s.players[0].hp === 3 && s.pending?.type === 'aoe' && s.pending.queue.length === 5, { hp: s.players[0].hp, pending: s.pending });
  s = settle(s);
  check('帮主：其他角色无杀各受 1 点伤害', s.players.slice(1).every((p) => p.hp === 3), s.players.map((p) => p.hp));
  check('帮主：出牌阶段限一次', step(s, { type: 'BANGZHU', playerId: 0 }) === s || step(s, { type: 'BANGZHU', playerId: 0 }).players[0].hp === 3);
  let t = fixture(['du', 'zhangxl', 'huang', 'zhang', 'ruan', 'zhou'], false);
  t.turn = 1;
  t.players[1].hp = 1;
  t = settle(step(t, { type: 'BANGZHU', playerId: 1 }));
  check('帮主：体力 1 时也能发动，阵亡后帮派火并照常结算', !t.players[1].alive && [0, 2, 3, 4, 5].every((i) => t.players[i].hp === 3), t.players.map((p) => p.hp));
  let d = fixture(['zhangxl', 'du', 'huang', 'zhang', 'ruan'], false, 'identity5');
  d.players[4].isHuman = true;
  d.players[0].hp = 1;
  deal(d, 0, 'tao');
  d = settle(step(d, { type: 'BANGZHU', playerId: 0 }));
  check('帮主：身份场濒死自救后，帮派火并继续结算', d.players[0].alive && d.players[0].hp === 1 && d.players.slice(1, 4).every((p) => p.hp < p.maxHp), d.players.map((p) => p.hp));
}
// 6. 惧强：来源体力与手牌都多于张啸林时伤害 +1
for (const [srcHand, expect] of [[3, 1], [0, 2]] as const) {
  let s = fixture(ZX, false);
  s.players[5].isHuman = true;
  s.players[0].hp = 4;
  s.players[1].hp = 4;
  s.turn = 1;
  const a = deal(s, 1, 'sha');
  for (let i = 0; i < srcHand; i++) deal(s, 1, 'jiu');
  s.players[0].hp = 3;
  s = settle(step(s, { type: 'AI_PLAY', playerId: 1, cardId: a.id, target: 0 }));
  check(`惧强：来源手牌 ${srcHand} 张时张啸林体力 ${expect}`, s.players[0].hp === expect, s.players[0].hp);
}
// 7. 附敌（本人）：受伤后交出基本牌，对方不能再对他出杀，也不能用闪响应他的杀；他的结束阶段到期
{
  let s = fixture(ZX);
  s.turn = 1;
  deal(s, 0, 'jiu');
  const a = deal(s, 1, 'sha');
  s = settle(step(s, { type: 'AI_PLAY', playerId: 1, cardId: a.id, target: 0 }));
  s = step(s, { type: 'GIVE_UP' });
  check('附敌：受到伤害后询问', s.phase === 'skill' && s.skillPrompt?.type === 'fudi', { phase: s.phase });
  s = step(s, { type: 'FUDI_CARD', cardId: s.players[0].hand[0].id });
  s = step(s, { type: 'FUDI_TARGET', playerId: 1 });
  s = step(s, { type: 'FUDI_CONFIRM' });
  check('附敌：牌交给杜月笙，记录限制基本牌', s.players[0].hand.length === 0 && s.players[1].hand.some((c) => c.kind === 'jiu') && s.players[0].fudi?.[0]?.type === '基本牌' && s.phase === 'play', { fudi: s.players[0].fudi, phase: s.phase });
  const sha2: Card = { id: 'x1', kind: 'sha', suit: 'heart', rank: 2 };
  check('附敌：杜月笙不能再对张啸林使用杀', !legalTargets(s, 1, sha2).includes(0), legalTargets(s, 1, sha2));
  const duel: Card = { id: 'x2', kind: 'juedou', suit: 'heart', rank: 2 };
  check('附敌：锦囊牌不受限制', legalTargets(s, 1, duel).includes(0));
  // 张啸林的回合：对杜月笙出杀，杜月笙有闪也不能响应
  s = step(s, { type: 'END_TURN' });
  for (let i = 0; i < 10 && s.turn !== 0; i++) s = step(s, { type: 'END_TURN' });
  s.phase = 'play';
  deal(s, 1, 'shan');
  const z = deal(s, 0, 'sha');
  const hp1 = s.players[1].hp;
  s = settle(step(s, { type: 'AI_PLAY', playerId: 0, cardId: z.id, target: 1 }));
  s = settle(step(s, { type: 'SELECT_CARD', cardId: z.id }));
  check('附敌：杜月笙不能用闪响应张啸林的杀', s.players[1].hp === hp1 - 1 && s.players[1].hand.some((c) => c.kind === 'shan'), { hp: s.players[1].hp, hand: s.players[1].hand.map((c) => c.kind) });
  s = step(s, { type: 'END_TURN' });
  check('附敌：张啸林的结束阶段后限制解除', !s.players[0].fudi?.length, s.players[0].fudi);
}
// 8. 附敌（电脑）：自动交出一张基本牌给体力更高的敌人
{
  let s = fixture(ZX, false);
  s.players[5].isHuman = true;
  s.turn = 1;
  deal(s, 0, 'shan');
  const a = deal(s, 1, 'ansha');
  s = settle(step(s, { type: 'AI_PLAY', playerId: 1, cardId: a.id, target: 0 }));
  check('附敌（电脑）：自动交出一张牌并记录限制', s.players[0].hand.length === 0 && (s.players[0].fudi?.length ?? 0) === 1, { hand: s.players[0].hand, fudi: s.players[0].fudi });
}

console.log(failed ? `\n${failed} 项未通过` : '\n全部通过');
process.exit(failed ? 1 : 0);
