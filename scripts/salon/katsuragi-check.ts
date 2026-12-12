import assert from 'node:assert/strict';
import { buildDeck, CARD_DEFS } from '../../src/salon/game/cards';
import { charOf } from '../../src/salon/game/characters';
import { modePool } from '../../src/salon/game/modes';
import { createGame, katsuragiChoices, katsuragiTargets, reducer, takeView, type Action } from '../../src/salon/game/reducer';
import { skillsOf } from '../../src/salon/game/skills';
import type { CardKind, GameState, KatsuragiOption, Mode, Pending } from '../../src/salon/game/types';
import { allowedAction, decisionOwner, playerView } from '../../src/salon/online/engine';
import { physicalZones } from './mixed-sim-policy';

const id = 'katsuragi_ren';

function fixture(mode: Mode = 'identity5'): GameState {
  const eight = mode === 'identity8';
  const chars = [id, 'du', 'zhang', 'hudie', 'ruan', 'zhou', 'mengxd', 'zhangxl'].slice(0, eight ? 8 : 5);
  const roles = eight
    ? ['staff', 'commander', 'rebel', 'rebel', 'rebel', 'rebel', 'agent', 'staff'] as const
    : ['staff', 'commander', 'rebel', 'rebel', 'agent'] as const;
  const s = createGame({ mode, seed: 20261111, chars, roles: [...roles] });
  return {
    ...s,
    turn: 0, phase: 'play', pending: null, effectQueue: [], ask: null, skillPrompt: null,
    players: s.players.map(p => ({ ...p, hand: [], equips: {}, armorPoints: 0 })),
    deck: buildDeck('junzheng'), table: [], discard: [], log: [],
  };
}

function deal(s: GameState, pid: number, kind: CardKind) {
  const index = s.deck.findIndex(c => c.kind === kind);
  assert(index >= 0);
  const [card] = s.deck.splice(index, 1);
  s.players[pid].hand.push(card);
  return card;
}

function act(s: GameState, a: Action, pid = decisionOwner(s) ?? s.turn) {
  return reducer({ ...s, viewerId: pid }, a);
}

function settle(s: GameState): GameState {
  for (let i = 0; i < 80 && s.phase === 'resolving'; i++) s = act(s, { type: 'RESOLVE' });
  assert.notEqual(s.phase, 'resolving', '结算队列必须结束或到达操作窗口');
  return s;
}

function effect(s: GameState, pending: Pending) {
  return settle({ ...s, turn: pending.source, phase: 'resolving', pending });
}

function hit(s: GameState, source: number, target: number, dmg = 1) {
  const next = effect(s, { type: 'sha', source, target, dmg, black: false });
  return next.phase === 'respond' ? settle(act(next, { type: 'GIVE_UP' })) : next;
}

function prompt(s: GameState, skill: 'lianji' | 'baoxi', trigger?: 1 | 2 | 3) {
  assert.equal(s.phase, 'skill');
  assert.equal(s.skillPrompt?.type, 'katsuragi');
  assert.equal(s.skillPrompt.skill, skill);
  assert.equal(s.skillPrompt.trigger, trigger);
  return s.skillPrompt;
}

function use(s: GameState, option: 1 | 2 | 3, playerId?: number) {
  s = act(s, { type: 'KATSURAGI_SELECT', option });
  assert.equal(s.skillPrompt?.type === 'katsuragi' && s.skillPrompt.option, option);
  if (playerId !== undefined) s = act(s, { type: 'KATSURAGI_TARGET', playerId });
  return settle(act(s, { type: 'KATSURAGI_CONFIRM' }));
}

function pass(s: GameState) {
  return settle(act(s, { type: 'KATSURAGI_PASS' }));
}

function pick(s: GameState, area: 'hand' | 'plus' = 'hand', slot = 0) {
  assert(s.takeRequest);
  return settle(act(s, { type: 'PICK_CARD', requestId: s.takeRequest.id, revision: s.takeRequest.revision, area, slot }));
}

const physicalIds = (s: GameState) => physicalZones(s).map(z => z.card.id).sort();
const disabled = (s: GameState) => s.players[0].katsuragi?.disabled ?? [];

function choices(s: GameState) {
  const p = s.skillPrompt;
  assert(p?.type === 'katsuragi');
  return katsuragiChoices(s, p.source, p.skill, p.trigger, p.mode);
}

function switchMode(s: GameState, mode: 'execute' | 'restore') {
  const next = act(s, { type: 'KATSURAGI_MODE', mode });
  assert.equal(next.skillPrompt?.type === 'katsuragi' && next.skillPrompt.mode, mode);
  return next;
}

function lock(s: GameState, ...options: KatsuragiOption[]) {
  s.players[0].katsuragi = { disabled: options };
}

{
  const s = fixture();
  assert.equal(charOf(id).faction, '下北泽');
  assert.deepEqual([s.players[0].hp, s.players[0].maxHp], [3, 3]);
  assert.deepEqual(skillsOf(id).map(skill => skill.name), ['连击', '暴袭']);
  assert(modePool().includes(id));
  const command = createGame({ mode: 'identity5', seed: 13, chars: s.players.map(p => p.charId), roles: ['commander', 'staff', 'rebel', 'rebel', 'agent'] });
  assert.deepEqual([command.players[0].hp, command.players[0].maxHp], [4, 4]);
  console.log('✓ 人物属性、技能列表、选将池及司令加成');
}

{
  let s = fixture();
  const victim = deal(s, 2, 'shan');
  const ids = physicalIds(s);
  s = hit(s, 0, 1, 2);
  prompt(s, 'lianji', 1);
  assert.deepEqual(choices(s), [2, 3]);
  assert.deepEqual(disabled(s), []);
  assert.equal(act(s, { type: 'KATSURAGI_SELECT', option: 1 }).skillPrompt, s.skillPrompt);
  assert.equal(act(s, { type: 'KATSURAGI_MODE', mode: 'restore' }).skillPrompt, s.skillPrompt);
  s = use(s, 3, 2);
  assert.equal(s.takeRequest?.context, 'lianji');
  assert.deepEqual(disabled(s), []);
  assert.equal(takeView(playerView(s, 0))?.ownHand, null);
  assert(!JSON.stringify(playerView(s, 0).takeRequest).includes(victim.id));
  s = pick(s);
  assert.equal(s.phase, 'play');
  assert.deepEqual(disabled(s), [3]);
  assert(s.discard.some(c => c.id === victim.id));
  assert.deepEqual(physicalIds(s), ids);
  s = hit(s, 0, 2);
  prompt(s, 'lianji', 1);
  assert.deepEqual(choices(s), [2]);
  assert.equal(act(s, { type: 'KATSURAGI_SELECT', option: 3 }).skillPrompt, s.skillPrompt);
  s = pass(s);
  assert.equal(s.phase, 'play');
  assert.deepEqual(disabled(settle(act(s, { type: 'END_TURN' }))), [3]);
  console.log('✓ 多点伤害按一次触发，连击只锁实际执行的选项，技能弃牌不递归触发');
}

{
  let s = fixture();
  s = use(hit(s, 0, 1), 2);
  assert.equal(s.phase, 'play');
  assert.equal(s.players[0].hand.length, 1);
  assert.deepEqual(disabled(s), [2]);
  s = effect(s, { type: 'wuzhong', source: 0, wx: true });
  prompt(s, 'lianji', 2);
  assert.equal(s.players[0].hand.length, 3);
  assert.deepEqual(choices(s), [1, 3]);
  assert.equal(pass(s).phase, 'play');
  s = fixture();
  s.deck = [];
  s = effect(s, { type: 'wuzhong', source: 0, wx: true });
  assert.equal(s.phase, 'play');
  assert.equal(s.players[0].hand.length, 0);
  console.log('✓ 连击摸牌不递归触发，其他来源实摸一批只触发一次，选项失效也能作为触发来源');
}

{
  let s = fixture();
  s.players[1].isHuman = true;
  lock(s, 3);
  s = hit(s, 1, 0);
  prompt(s, 'baoxi');
  const restore = { type: 'KATSURAGI_MODE', mode: 'restore' } as const;
  assert.equal(decisionOwner(s), 0);
  assert(allowedAction(s, 0, restore));
  assert(!allowedAction(s, 1, restore));
  assert.equal(act(s, restore, 1).skillPrompt, s.skillPrompt);
  assert.equal(playerView(s, 1).skillPrompt, null);
  assert.deepEqual(choices(s), [1, 2]);
  s = act(s, { type: 'KATSURAGI_SELECT', option: 1 });
  s = act(s, { type: 'KATSURAGI_TARGET', playerId: 2 });
  s = switchMode(s, 'restore');
  assert.equal(prompt(s, 'baoxi').option, null);
  assert.equal(prompt(s, 'baoxi').target, null);
  assert.deepEqual(choices(s), [3]);
  const before = s.players[0].hand.length;
  s = use(s, 3);
  assert.equal(s.phase, 'play');
  assert.deepEqual(disabled(s), []);
  assert.equal(s.players[0].hand.length, before);
  console.log('✓ 暴袭即刻复原且不执行效果，联机分支选择和询问仅授权给当事者');
}

{
  let s = hit(fixture(), 1, 0);
  prompt(s, 'baoxi');
  s = use(s, 2);
  prompt(s, 'lianji', 2);
  assert.deepEqual(disabled(s), [2]);
  s = use(s, 1, 2);
  assert.equal(s.phase, 'play');
  assert.equal(s.players[2].hp, 3);
  assert.deepEqual(disabled(s), [2, 1]);
  s = settle(act(s, { type: 'END_TURN' }));
  assert.equal(s.turn, 2);
  assert.deepEqual(disabled(s), [2, 1]);
  console.log('✓ 暴袭执行可引出连击，先锁已执行项，跨回合保持失效');
}

{
  let s = fixture();
  const tao = deal(s, 0, 'tao');
  s.players[0].hp = 1;
  s = effect(s, { type: 'wuzhong', source: 0, wx: true });
  prompt(s, 'lianji', 2);
  assert(katsuragiTargets(s, 1).includes(0));
  s = use(s, 1, 0);
  assert.equal(s.phase, 'dying');
  assert.equal(s.dying?.source, 0);
  s = settle(act(s, { type: 'DYING_SAVE', cardId: tao.id }));
  assert.equal(s.players[0].hp, 1);
  assert.equal(s.stats?.dmg[0], 1);
  prompt(s, 'baoxi');
  assert.deepEqual(disabled(s), [1]);
  s = use(switchMode(s, 'restore'), 1);
  assert.equal(s.phase, 'play');
  assert.deepEqual(disabled(s), []);
  console.log('✓ 连击可对自己造成伤害，濒死救回后仍可暴袭复原');
}

{
  let s = fixture();
  const own = deal(s, 0, 'shan');
  deal(s, 0, 'tao').ink = true;
  s = use(hit(s, 0, 1), 3, 0);
  assert.equal(takeView(playerView(s, 0))?.ownHand?.[0]?.id, own.id);
  assert.equal(takeView(playerView(s, 0))?.ownHand?.[1], null);
  assert.equal(playerView(s, 1).takeRequest, null);
  s = pick(s);
  assert.equal(s.phase, 'play');
  assert.deepEqual(disabled(s), [3]);
  assert(s.discard.some(c => c.id === own.id));
  console.log('✓ 连击可弃置自己的牌，遵循墨水可见性，连击自弃不递归触发');
}

{
  let s = fixture();
  deal(s, 0, 'shan');
  deal(s, 0, 'tao');
  s = effect(s, { type: 'take', mode: 'shun', source: 1, target: 0 });
  assert.equal(s.phase, 'play');
  s = effect(s, { type: 'take', mode: 'chai', source: 1, target: 0 });
  assert.equal(s.phase, 'play');
  assert.deepEqual(disabled(s), []);
  deal(s, 2, 'shan');
  s = pick(effect(s, { type: 'take', mode: 'chai', source: 0, target: 2 }));
  prompt(s, 'lianji', 3);
  s = fixture();
  s.players[0].armorPoints = 1;
  s = hit(s, 1, 0);
  prompt(s, 'baoxi');
  assert.equal(s.players[0].armorPoints, 0);
  assert.equal(s.players[0].hp, 3);
  assert.equal(s.stats?.dmg[1], 1);
  assert.deepEqual(disabled(s), []);
  console.log('✓ 顺手牵羊和被别人弃牌不触发，主动弃牌触发连击，伤害全扣护甲触发暴袭');
}

{
  let s = fixture('identity8');
  const mount = s.deck.find(c => CARD_DEFS[c.kind].equip?.slot === 'plus')!;
  s.deck = s.deck.filter(c => c.id !== mount.id);
  s.players[2].equips.plus = mount;
  s.players[0].equips.weapon = deal(s, 0, 'sniper');
  s.players[0].hand = [];
  s = hit(s, 0, 2);
  prompt(s, 'lianji', 1);
  s = pass(s);
  prompt(s, 'lianji', 3);
  assert(s.discard.some(c => c.id === mount.id));
  console.log('✓ 狙击枪弃置装备也触发选项三');
}

{
  let s = fixture('identity8');
  const queue = [0, 2, 3, 4, 5, 6, 7];
  s = effect(s, { type: 'aoe', source: 1, kind: 'nanman', queue });
  s = settle(act(s, { type: 'GIVE_UP' }));
  prompt(s, 'baoxi');
  s = use(s, 1, 2);
  prompt(s, 'lianji', 1);
  assert.deepEqual(disabled(s), [1]);
  s = pass(s);
  assert.equal(s.phase, 'play');
  assert.deepEqual(s.players.map(p => p.hp), [2, 5, 2, 3, 3, 3, 3, 4]);
  assert.equal(s.stats?.dmg[1], 7);
  assert.equal(s.stats?.dmg[0], 1);
  assert.equal(s.aim, null);
  console.log('✓ 八人群攻在插入两项技能后恢复，七个目标各结算一次');
}

{
  let s = fixture();
  s.players[2].hp = 1;
  s.players[4].charId = 'shinji';
  deal(s, 2, 'tao').ink = true;
  s.effectQueue = [{ type: 'sha', source: 1, target: 3, dmg: 1, black: false }];
  s = hit(s, 1, 0);
  s = use(s, 3, 2);
  s = pick(s);
  assert.equal(s.players[2].alive, false);
  prompt(s, 'lianji', 3);
  assert.deepEqual(disabled(s), [3]);
  s = pass(s);
  assert.equal(s.players[3].hp, 3);
  console.log('✓ 暴袭弃墨触发达奋与阵亡后，原牌的另一目标继续结算');
}

{
  let s = fixture();
  const cards = Array.from({ length: 5 }, () => deal(s, 0, 'sha'));
  s = act(s, { type: 'END_TURN' });
  assert.equal(s.phase, 'discard');
  for (const card of cards.slice(0, 2)) s = act(s, { type: 'TOGGLE_DISCARD', cardId: card.id });
  s = settle(act(s, { type: 'CONFIRM_DISCARD' }));
  prompt(s, 'lianji', 3);
  assert.equal(s.turn, 0);
  assert.equal(s.players[0].hand.length, 3);
  s = use(s, 2);
  assert.equal(s.phase, 'play');
  assert.equal(s.turn, 1);
  assert.equal(s.players[0].hand.length, 4);
  assert.deepEqual(disabled(s), [2]);
  console.log('✓ 正常弃牌批次只询问一次，在回合跳转前完成，额外摸牌不再次要求弃牌');
}

{
  let s = fixture();
  s.turn = 4;
  s = settle(act(s, { type: 'END_TURN' }));
  prompt(s, 'lianji', 2);
  assert.equal(s.turn, 0);
  assert.equal(s.players[0].hand.length, 2);
  s = pass(s);
  assert.equal(s.phase, 'play');
  assert.equal(s.players[0].normalDraws, 1);

  s = settle(createGame({ mode: 'landlord3', seed: 8, chars: [id, 'du', 'zhang'], humanSeat: 1 }));
  prompt(s, 'lianji', 2);
  assert.equal(s.players[0].hand.length, 5);
  s = pass(s);
  prompt(s, 'lianji', 2);
  assert.equal(s.players[0].hand.length, 7);
  assert.equal(pass(s).phase, 'play');
  console.log('✓ 常规摸牌、地主准备阶段摸牌分别按批触发，初始发牌不触发');
}

{
  let s = fixture();
  s.turn = 1;
  s.phase = 'skill';
  s.turnEnd = { source: 1, stage: 'afterDiscard' };
  s.skillPrompt = { type: 'buildingreward', source: 1, queue: [0, 2], selected: [] };
  s.players[1].charId = 'xujiayin';
  s.players[1].buildingEndDone = true;
  s.players[2].isHuman = true;
  s.players[0].hp = 1;
  const tao = deal(s, 0, 'tao');
  s = act(s, { type: 'BUILDING_REWARD_SELECT', option: 1 });
  s = settle(act(s, { type: 'BUILDING_REWARD_CONFIRM' }));
  prompt(s, 'lianji', 2);
  assert.equal(s.turn, 1);
  assert.equal(s.players[0].hand.length, 3);
  s = use(s, 1, 0);
  assert.equal(s.phase, 'dying');
  s = settle(act(s, { type: 'DYING_SAVE', cardId: tao.id }));
  prompt(s, 'baoxi');
  assert.equal(s.players[0].hp, 1);
  assert.deepEqual(disabled(s), [1]);
  s = pass(s);
  assert.equal(s.skillPrompt?.type, 'buildingreward');
  assert.deepEqual(s.skillPrompt.queue, [2]);
  s = act(s, { type: 'BUILDING_REWARD_SELECT', option: 2 });
  s = settle(act(s, { type: 'BUILDING_REWARD_CONFIRM' }));
  assert.equal(s.turn, 2);
  assert.equal(s.phase, 'play');
  console.log('✓ 筹建奖励摸牌先结算连击，连击致濒死救回后暴袭与后续奖励正常继续');
}
