// 蓝萍 / 江青 规则检查：戏骨、危安 1/2 级、逢共觉醒、乱权
// 用法：npm run check:lanping
import { createGame, reducer, discardNeed, nameOf, type Action } from '../../src/salon/game/reducer';
import { buildDeck } from '../../src/salon/game/cards';
import type { Card, CardKind, GameState } from '../../src/salon/game/types';

let failed = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  console.log(`${ok ? '✓' : '✗'} ${name}${ok ? '' : '  → ' + JSON.stringify(detail)}`);
  if (!ok) failed++;
}

/** 0 号位为蓝萍（本人或电脑），其余白板；身份为参谋避免本人阵亡即结束 */
function fixture(human = true): GameState {
  const s = createGame({ mode: 'identity5', seed: 7, chars: ['lanping', 'du', 'huang', 'zhang', 'ruan'], roles: ['staff', 'commander', 'rebel', 'rebel', 'agent'] });
  s.players = s.players.map((p) => ({ ...p, hp: p.maxHp, hand: [], equips: {}, isHuman: p.id === 0 && human }));
  Object.assign(s, { deck: buildDeck('junzheng'), discard: [], table: [], phase: 'play', turn: 1, pending: null, effectQueue: [], skillPrompt: null, dying: null, ask: null });
  return s;
}
function deal(s: GameState, pid: number, kind: CardKind): Card {
  const c = s.deck.find((x) => x.kind === kind)!;
  s.deck = s.deck.filter((x) => x.id !== c.id);
  s.players[pid].hand.push(c);
  return c;
}
const step = (s: GameState, a: Action) => reducer(s, a);
const voiceCount = (s: GameState, prefix: string) =>
  (s.boardCues ?? []).filter(c => c.kind === 'skill-voice' && c.pid === 0 && c.key.startsWith('lanping/' + prefix)).length;
function settle(s: GameState) {
  for (let i = 0; i < 100 && s.phase === 'resolving'; i++) s = step(s, { type: 'RESOLVE' });
  return s;
}
/** 1 号位对蓝萍出杀；demo 下无距离限制，身份场需在攻击范围内：1 号与 0 号相邻 */
function shaAtLanping(s: GameState) {
  const c = deal(s, 1, 'sha');
  return settle(step(s, { type: 'AI_PLAY', playerId: 1, cardId: c.id, target: 0 }));
}

// 1. 戏骨：帮派火并不以蓝萍为目标
{
  let s = fixture(false);
  const c = deal(s, 1, 'nanman');
  s = step(s, { type: 'AI_PLAY', playerId: 1, cardId: c.id });
  const q = s.pending?.type === 'aoe' ? s.pending.queue : null;
  check('戏骨：帮派火并的目标不含蓝萍', !!q && !q.includes(0) && q.length === 3, q);
  check('戏骨：实际使用群攻时播一句', voiceCount(s, 'xigu-') === 1);
}
// 2. 危安 1 级（本人）：询问 → 弃置所有手牌（装备保留），此杀无效
{
  let s = fixture();
  deal(s, 0, 'tao');
  deal(s, 0, 'jiu');
  const armor = s.deck.find((x) => x.kind === 'mirror')!;
  s.deck = s.deck.filter((x) => x.id !== armor.id);
  s.players[0].equips = { armor };
  s = shaAtLanping(s);
  check('危安 1 级：被杀指定时提供危安选项', s.phase === 'respond' && s.ask?.weian === 1, s.ask);
  check('危安：询问时不预播', voiceCount(s, 'weian-') === 0);
  s = step(s, { type: 'WEIAN' });
  s = settle(s);
  check('危安 1 级：弃置所有手牌、保留装备，不掉体力', s.players[0].hand.length === 0 && !!s.players[0].equips.armor && s.players[0].hp === 3, { hand: s.players[0].hand.length, equips: s.players[0].equips, hp: s.players[0].hp });
  check('危安：一级用年轻蓝萍的台词', voiceCount(s, 'weian-1') === 1 && voiceCount(s, 'weian-2') === 0);
}
// 3. 没有手牌时不能发动 1 级危安（只有装备也不行）
{
  let s = fixture();
  const w = s.deck.find((x) => x.kind === 'mirror')!;
  s.deck = s.deck.filter((x) => x.id !== w.id);
  s.players[0].equips = { armor: w };
  s = shaAtLanping(s);
  check('危安 1 级：没有手牌时不能发动', s.phase === 'respond' && !s.ask?.weian, s.ask);
}
// 4. 逢共：第 3 个回合出牌阶段开始觉醒，三选二
{
  let s = fixture();
  s.players[0].turns = 2;
  s.turn = 4;
  s = step(s, { type: 'END_TURN' });
  check('逢共：第 3 个回合摸牌后、出牌前触发觉醒', s.phase === 'skill' && s.skillPrompt?.type === 'fenggong' && s.skillPrompt.when === 'play' && s.players[0].hand.length === 2, { phase: s.phase, prompt: s.skillPrompt?.type, hand: s.players[0].hand.length });
  check('逢共：觉醒时播一句', voiceCount(s, 'fenggong-') === 1);
  const draft = step(s, { type: 'FENGGONG_TOGGLE', pick: 1 });
  const cancelled = step(draft, { type: 'FENGGONG_TOGGLE', pick: 1 });
  const unconfirmed = step(cancelled, { type: 'FENGGONG_CONFIRM' });
  check('逢共：撤选和无效确认保留戏骨与原危安', unconfirmed.players[0].lp!.xigu && unconfirmed.players[0].lp!.weian === 1 && !unconfirmed.players[0].lp!.awakened);
  const both = step(step(draft, { type: 'FENGGONG_TOGGLE', pick: 2 }), { type: 'FENGGONG_CONFIRM' });
  check('逢共：强化危安与乱权可同时选择', !both.players[0].lp!.xigu && both.players[0].lp!.weian === 2 && both.players[0].lp!.luanquan && both.players[0].maxHp === 3 && both.players[0].hand.length === 2);
  s = unconfirmed;
  s = step(s, { type: 'FENGGONG_TOGGLE', pick: 2 });
  s = step(s, { type: 'FENGGONG_TOGGLE', pick: 3 });
  const blocked = step(s, { type: 'FENGGONG_TOGGLE', pick: 1 });
  check('逢共：最多只能选两项', blocked.skillPrompt?.type === 'fenggong' && blocked.skillPrompt.picks.length === 2);
  const hpBefore = s.players[0].hp;
  s = step(s, { type: 'FENGGONG_CONFIRM' });
  const p = s.players[0];
  check('逢共：确认后直接出牌，本回合仍为两张', s.phase === 'play' && s.players[0].hand.length === 2, { phase: s.phase, hand: s.players[0].hand.length });
  check('乱权：尚未开始下个摸牌阶段，不提前播报', voiceCount(s, 'luanquan-') === 0 && voiceCount(s, 'fenggong-') === 1);
  check('逢共：更名江青，乱权替代戏骨，体力上限 +1', nameOf(s, 0) === '江青' && p.lp!.awakened && p.lp!.luanquan && !p.lp!.xigu && p.maxHp === 4 && p.hp === Math.min(4, hpBefore + 1), { name: nameOf(s, 0), lp: p.lp, hp: p.hp, maxHp: p.maxHp });
  check('乱权：跳过弃牌阶段', (() => { s.players[0].hand = s.deck.slice(0, 9); return discardNeed(s, 0) === 0; })());
}
// 5. 第 2 个回合不触发
{
  let s = fixture();
  s.players[0].turns = 1;
  s.turn = 4;
  s = step(s, { type: 'END_TURN' });
  check('逢共：第 2 个回合不触发', s.phase === 'play' && !s.players[0].lp!.awakened, s.phase);
}
// 6. 乱权：摸牌双倍
{
  let s = fixture();
  s.players[0].lp = { awakened: true, weian: 1, weianLost: false, xigu: false, luanquan: true };
  s.players[0].turns = 5;
  s.turn = 4;
  s = step(s, { type: 'END_TURN' });
  check('乱权：摸牌阶段额外摸 2 张（共 4 张）', s.players[0].hand.length === 4, s.players[0].hand.length);
  // 杀的次数 +1：可以出两张杀，第三张不行
  const k = s.deck.filter((c) => c.kind === 'sha').slice(0, 3);
  s.deck = s.deck.filter((c) => !k.includes(c));
  s.players[0].hand.push(...k);
  s = settle(step(s, { type: 'AI_PLAY', playerId: 0, cardId: k[0].id, target: 1 }));
  s = settle(step(s, { type: 'AI_PLAY', playerId: 0, cardId: k[1].id, target: 4 }));
  const third = step(s, { type: 'AI_PLAY', playerId: 0, cardId: k[2].id, target: 1 });
  check('乱权：每回合可以使用两张杀', s.players[0].hand.every((c) => c.id !== k[1].id) && third.players[0].hand.some((c) => c.id === k[2].id), s.players[0].hand.map((c) => c.kind));
}
// 7. 危安 2 级：弃置来源一张牌，此杀无效，失去危安；乱权下没有危安时伤害 +1；下个回合恢复
{
  let s = fixture();
  s.players[0].lp = { awakened: true, weian: 2, weianLost: false, xigu: false, luanquan: true };
  deal(s, 1, 'shan');
  deal(s, 1, 'tao');
  s = shaAtLanping(s);
  check('危安 2 级：提供二级选项', s.ask?.weian === 2, s.ask);
  const srcBefore = s.players[1].hand.length;
  s = step(s, { type: 'WEIAN' });
  check('危安 2 级：进入选牌', s.phase === 'pick', s.phase);
  check('危安：二级用江青的台词', voiceCount(s, 'weian-2') === 1 && voiceCount(s, 'weian-1') === 0);
  s = step(s, { type: 'PICK_CARD', area: 'hand', requestId: s.takeRequest!.id, revision: s.takeRequest!.revision, slot: 0 });
  s = settle(s);
  check('危安 2 级：来源少一张牌，本人不掉血，失去危安', s.players[1].hand.length === srcBefore - 1 && s.players[0].hp === 3 && s.players[0].lp!.weianLost, { src: s.players[1].hand.length, hp: s.players[0].hp, lp: s.players[0].lp });
  // 再次被杀：没有危安，伤害 +1
  s = { ...s, shaUsed: false };
  s = shaAtLanping(s);
  check('失去危安期间无法再发动', !s.ask?.weian, s.ask);
  s = settle(step(s, { type: 'GIVE_UP' }));
  check('乱权：没有危安时受到的伤害 +1', s.players[0].hp === 1, s.players[0].hp);
  s.turn = 4;
  s.phase = 'play';
  s = step(s, { type: 'END_TURN' });
  check('危安：自己的下个回合开始时恢复', !s.players[0].lp!.weianLost, s.players[0].lp);
}
// 8. 电脑蓝萍：觉醒自动选择强化危安与体力
{
  let s = fixture(false);
  s.players[0].turns = 2;
  s.turn = 4;
  s = step(s, { type: 'END_TURN' });
  const lp = s.players[0].lp!;
  check('电脑：自动觉醒，强化危安 + 体力上限', lp.awakened && !lp.xigu && !lp.luanquan && lp.weian === 2 && s.players[0].maxHp === 4 && s.players[0].hand.length === 2, lp);
}

{
  let s = fixture();
  s.players[0].hp = 1;
  s = shaAtLanping(s);
  if (s.phase === 'respond') s = settle(step(s, {type: 'GIVE_UP'}));
  if (s.phase === 'dying') s = settle(step(s, {type: 'DYING_PASS'}));
  check('蓝萍：确认阵亡只播一次遗言', !s.players[0].alive && voiceCount(s, 'death') === 1, s.phase);
}

console.log(failed ? `\n${failed} 项未通过` : '\n全部通过');
process.exit(failed ? 1 : 0);
