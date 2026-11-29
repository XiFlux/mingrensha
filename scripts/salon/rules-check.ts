// 规则回归检查：覆盖 2026-10-19 评审中实际复现的问题，逐项断言，任何一项失败即退出码 1
// 用法：npx esbuild scripts/rules-check.ts --bundle --platform=node --outfile=scripts/.rules.cjs && node scripts/.rules.cjs
import { createGame, reducer, legalTargets, skillTargetOptions, takeView, type Action } from '../../src/salon/game/reducer';
import { buildDeck, CARD_DEFS } from '../../src/salon/game/cards';
import { decisionOwner, playerView } from '../../src/salon/online/engine';
import type { Card, CardKind, GameState } from '../../src/salon/game/types';

let failed = 0;
function check(name: string, ok: boolean, detail: unknown) {
  console.log(`${ok ? '✓' : '✗'} ${name}${ok ? '' : '  → ' + JSON.stringify(detail)}`);
  if (!ok) failed++;
}

function fixture(): GameState {
  const s = createGame({ mode: 'identity5', seed: 123, chars: ['du', 'zhou', 'zhang', 'hudie', 'ruan'], roles: ['commander', 'staff', 'rebel', 'rebel', 'agent'] });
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
function equip(s: GameState, pid: number, kind: CardKind): Card {
  const card = deal(s, pid, kind);
  const p = s.players[pid];
  p.hand = p.hand.filter(c => c.id !== card.id);
  p.equips[CARD_DEFS[kind].equip!.slot] = card;
  return card;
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

// 8. 军争牌堆 104 张，含 4 张无懈和 2 张暗杀
{
  const deck = buildDeck('junzheng');
  check('军争牌堆 104 张，含 4 张无懈和 2 张暗杀', deck.length === 104 && deck.filter(c => c.kind === 'wuxie').length === 4 && deck.filter(c => c.kind === 'ansha').length === 2, { n: deck.length });
}
// 9. 无懈：单目标抵消（参谋抵消叛徒对自己的暗杀）
{
  let s = fixture();
  s.turn = 2;
  deal(s, 1, 'wuxie');
  const armor = equip(s, 1, 'vest');
  const c = deal(s, 2, 'ansha');
  s = settle(step(s, { type: 'AI_PLAY', playerId: 2, cardId: c.id, target: 1 }));
  const t = s.table.find((x) => x.card.id === c.id);
  check('无懈：抵消暗杀，目标保留防具，暗杀标记已抵消', s.players[1].hp === 4 && s.players[1].equips.armor?.id === armor.id && !s.players[1].hand.length && !!t?.cancelled && s.phase === 'play', { hp: s.players[1].hp, t, phase: s.phase });
}
// 10. 无懈对无懈：本人用无懈反制对方的无懈，暗杀照常生效
{
  let s = fixture();
  s.turn = 2;
  s.players[2].isHuman = true;
  deal(s, 1, 'wuxie');
  deal(s, 2, 'wuxie');
  const weapon = equip(s, 1, 'browning');
  const c = deal(s, 2, 'ansha');
  s = settle(step(s, { type: 'AI_PLAY', playerId: 2, cardId: c.id, target: 1 }));
  // 使用者也先获询问；先放弃抵消原锦囊，再反制参谋打出的无懈。
  const initialAsked = s.phase === 'skill' && s.skillPrompt?.type === 'wuxie' && s.skillPrompt.source === 2 && s.wuxie?.chain === 0;
  s = settle(step(s, { type: 'WUXIE', use: false }));
  const asked = s.phase === 'skill' && s.skillPrompt?.type === 'wuxie' && s.skillPrompt.source === 2 && s.wuxie?.chain === 1;
  s = settle(step(s, { type: 'WUXIE', use: true }));
  check('无懈对无懈：反制后暗杀造成 1 点伤害，目标保留武器', initialAsked && asked && s.players[1].hp === 3 && s.players[1].equips.weapon?.id === weapon.id && s.phase === 'play', { initialAsked, asked, hp: s.players[1].hp, phase: s.phase });
}
// 11. 群体锦囊逐个目标询问：只抵消对自己的那一份
{
  let s = fixture();
  s.turn = 2;
  s.players[0].hp = 2;
  deal(s, 0, 'wuxie');
  const c = deal(s, 2, 'nanman');
  s = settle(step(s, { type: 'AI_PLAY', playerId: 2, cardId: c.id }));
  check('无懈：帮派火并只对使用者自己抵消，其余目标照常受伤', JSON.stringify(s.players.map((p) => p.hp)) === '[2,3,4,3,3]', s.players.map((p) => p.hp));
}
// 12. 转化 / 视为使用的锦囊可被抵消：张啸林【帮主】的帮派火并
{
  let s = fixture();
  s.turn = 2;
  s.players[2].charId = 'zhangxl';
  s.players[1].hp = 2;
  deal(s, 1, 'wuxie');
  const fee = deal(s, 2, 'tao');
  s = settle(step(s, { type: 'BANGZHU', playerId: 2 }));
  check('无懈：帮主全体群攻可逐目标抵消，并支付体力', JSON.stringify(s.players.map((p) => p.hp)) === '[3,2,3,3,3]', s.players.map((p) => p.hp));
}

// 13. 单件装备直接弃置，两类座驾与防具均适用
for (const kind of ['moto', 'car', 'vest'] as const) {
  let s = fixture();
  s.players[0].isHuman = true;
  if (kind === 'car') equip(s, 0, 'moto');
  const armorOrRide = equip(s, 1, kind);
  s.players[1].armorPoints = 1;
  s.players[1].jian = [deal(s, 2, 'shan')];
  s.players[2].hand = [];
  const c = deal(s, 0, 'ansha');
  s = settle(step(s, { type: 'AI_PLAY', playerId: 0, cardId: c.id, target: 1 }));
  check(`暗杀：直接弃置唯一装备【${CARD_DEFS[kind].name}】，体力、护甲和“奸”保持原值`,
    s.phase === 'play' && s.players[1].hp === 4 && s.players[1].armorPoints === 1 && s.players[1].jian?.length === 1 &&
    !s.players[1].equips[CARD_DEFS[kind].equip!.slot] && s.discard.some(card => card.id === armorOrRide.id), { phase: s.phase, target: s.players[1] });
}

// 14. 多件装备由使用者选一件，逐目标结算与联机视图共用同一请求
{
  let s = fixture();
  s.players[0].isHuman = true;
  s.players[0].charId = 'daili';
  const armor = equip(s, 1, 'vest');
  const ride = equip(s, 1, 'moto');
  const weapon = equip(s, 1, 'browning');
  const hand = deal(s, 1, 'shan');
  const c = deal(s, 0, 'ansha');
  s = step(s, { type: 'SELECT_CARD', cardId: c.id });
  s = step(s, { type: 'TOGGLE_TARGET', playerId: 1 });
  s = step(s, { type: 'TOGGLE_TARGET', playerId: 4 });
  s = settle(step(s, { type: 'PLAY' }));
  const request = s.takeRequest;
  const view = takeView(playerView(s, 0));
  check('暗杀：出牌者在联机视图里只能选防具与座驾', !!request && decisionOwner(s) === 0 && !!view && view.slots.length === 0 &&
    view.equipment.filter(e => e.card).map(e => e.card?.id).join(',') === [armor.id, ride.id].join(',') &&
    !playerView(s, 1).takeRequest, view);
  if (request) {
    const pick = { type: 'PICK_CARD', requestId: request.id, revision: request.revision } as const;
    const rejected = step(s, { ...pick, area: 'hand', slot: 0 }) === s && step(s, { ...pick, area: 'weapon' }) === s;
    s = settle(step(s, { ...pick, area: 'minus' }));
    check('暗杀：拒绝手牌和武器，只弃所选座驾，第二目标照常受伤', rejected &&
      s.phase === 'play' && s.players[1].hp === 4 && s.players[4].hp === 3 &&
      s.players[1].equips.armor?.id === armor.id && s.players[1].equips.weapon?.id === weapon.id &&
      s.players[1].hand[0]?.id === hand.id && !s.players[1].equips.minus &&
      s.discard.filter(card => card.id === ride.id).length === 1 && step(s, { ...pick, area: 'armor' }) === s,
      { phase: s.phase, target: s.players[1], secondHp: s.players[4].hp });
  }
}

console.log(failed ? `\n${failed} 项未通过` : '\n全部通过');
process.exit(failed ? 1 : 0);
