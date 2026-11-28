import { defaultDecision,decisionOwner } from '../../src/salon/online/engine';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { buildDeck } from '../../src/salon/game/cards';
import { startingHealth } from '../../src/salon/game/characters';
import { aiDecide, createGame, discardNeed, equipList, handLimit, putCardsIntoDeck, reducer, SONG_DEMO_CONFIG, wanzunUsability, type Action } from '../../src/salon/game/reducer';
import type { Card, CardKind, GameState, SkillPrompt } from '../../src/salon/game/types';

const passed: string[] = [];
function test(name: string, fn: () => void) { fn(); passed.push(name); }
function reserved(pr: SkillPrompt | null): Card[] { return pr?.type === 'ciyou' ? [...pr.cards, ...reserved(pr.resume.skillPrompt)] : []; }
// 合成效果/活笔虚拟牌不属于牌堆实体；黄金荣的两个实体素材已在弃牌堆，不能再计合成效果。
function cards(s: GameState) { return [...s.deck, ...s.discard, ...s.table.map(t => t.card), ...s.players.flatMap(p => [...p.hand, ...equipList(p)]), ...reserved(s.skillPrompt)].filter(c=>!c.virtual); }
function step(s: GameState, action: Action): GameState {
  const before = cards(s).map(c => c.id).sort();
  const next = reducer(s, action);
  const after = cards(next).map(c => c.id).sort();
  assert.deepEqual(after, before, `牌守恒：${action.type}`);
  assert.equal(new Set(after).size, after.length, `牌无重复：${action.type}`);
  return next;
}
function fixture(source = 0): GameState {
  const chars = ['du','huang','zhang','daili','ruan','zhou']; chars[source] = 'songml';
  const initial = createGame({ ...SONG_DEMO_CONFIG, chars });
  return { ...initial, players: initial.players.map((p, i) => ({ ...p, hand: [], equips: {}, hp: i === source ? 2 : 4, maxHp: i === source ? 3 : 4, wanzunUsed: false })), deck: buildDeck('junzheng'), discard: [], table: [], effectQueue: [], pending: null, skillPrompt: null, rescueReturn: null, selectedCardId: null, selectedTargets: [], turn: source, phase: 'play', log: [], logSeq: 0, round: 1 };
}
function deal(s: GameState, pid: number, kind: CardKind = 'sha'): Card {
  const c = s.deck.find(c => c.kind === kind)!; assert.ok(c);
  s.deck = s.deck.filter(x => x.id !== c.id); s.players[pid].hand.push(c); return c;
}
function choose(s: GameState, end: 'top' | 'bottom' | null) { return step(s, { type: 'CIYOU_CHOOSE', end }); }
function settle(s: GameState): GameState { while (s.phase === 'resolving') s = step(s, { type: 'RESOLVE' }); return s; }

test('普通身份2/3、司令3/4；丽质初始四张后额外摸两张', () => {
  assert.deepEqual(startingHealth('songml'), { hp: 2, maxHp: 3, armor: 0 });
  assert.deepEqual(startingHealth('songml', true), { hp: 3, maxHp: 4, armor: 0 });
  const s = createGame({ mode: 'identity5', seed: 10, chars: ['du','songml','huang','zhang','ruan'], roles: ['commander','staff','rebel','rebel','agent'] });
  assert.equal(s.players[1].hand.length, 6); assert.equal(s.players[1].hp, 2); assert.equal(s.players[1].maxHp, 3);
  const lord = createGame({ mode: 'identity5', seed: 10, chars: ['du','songml','huang','zhang','ruan'], roles: ['staff','commander','rebel','rebel','agent'] });
  assert.equal(lord.players[1].hp, 3); assert.equal(lord.players[1].maxHp, 4); assert.equal(lord.players[1].hand.length, 8);
});
test('丽质上限随当前体力+2变化，弃牌与再次开局不重复加成', () => {
  let s = fixture(); for (let i = 0; i < 6; i++) deal(s,0);
  assert.equal(handLimit(s), 4); assert.equal(discardNeed(s), 2);
  s.players[0].hp = 3; assert.equal(handLimit(s), 5); assert.equal(discardNeed(s), 1);
  s.players[0].hp = 1; assert.equal(handLimit(s), 3);
  s = step(s, { type: 'END_TURN' }); assert.equal(s.phase, 'discard');
  for (const c of s.players[0].hand.slice(0,3)) s = step(s, { type: 'TOGGLE_DISCARD', cardId: c.id });
  s = step(s, { type: 'CONFIRM_DISCARD' }); assert.equal(s.players[0].hand.length, 3);
  assert.equal(createGame(SONG_DEMO_CONFIG).players[0].hand.length, 8);
});
test('挽尊：仅更高体力者按座次置底，无牌和阵亡跳过，整批仅触发一次慈幼', () => {
  let s = fixture(); s.players[2].hp = 2; s.players[3].hp = 1; s.players[4].alive = false;
  const c1 = deal(s,1,'shan'); deal(s,2); deal(s,3); deal(s,4);
  const n = s.deck.length;
  s = step(s, { type: 'USE_WANZUN', playerId: 0 });
  assert.equal(s.deck.length, n+1); assert.equal(s.deck.at(-1)?.id, c1.id);
  assert.equal(s.skillPrompt?.type, 'ciyou');
  assert.ok(s.skillPrompt?.type === 'ciyou' && s.skillPrompt.count === 1);
  assert.equal(s.log.filter(l => l.text.includes('可发动【慈幼】')).length, 1);
  assert.deepEqual(s.players[2].hand.length, 1); assert.equal(s.players[4].hand.length,1);
  assert.ok(!s.log.some(l => l.text.includes('【闪】'))); // 背面置底不公开牌面。
  s = choose(s,null); assert.equal(s.phase,'play'); assert.equal(wanzunUsability(s,0).ok,false);
  assert.equal(step(s,{type:'USE_WANZUN',playerId:0}),s);
});
test('挽尊：手牌或装备由本人自选，允许换选取消，非法选择和提前确认无效', () => {
  let s = fixture(2); s.players[1].hp=2; s.players[3].hp=2; s.players[4].hp=2; s.players[5].hp=2;
  const a=deal(s,0,'tao'), b=deal(s,0,'car');
  s.players[0].hand=s.players[0].hand.filter(c=>c.id!==b.id); s.players[0].equips.plus=b;
  s=step(s,{type:'USE_WANZUN',playerId:2}); assert.equal(s.skillPrompt?.type,'wanzun');
  assert.equal(step(s,{type:'WANZUN_CONFIRM'}),s);
  assert.equal(step(s,{type:'WANZUN_SELECT',cardId:'fake'}),s);
  s=step(s,{type:'WANZUN_SELECT',cardId:a.id}); s=step(s,{type:'WANZUN_SELECT',cardId:b.id});
  s=step(s,{type:'WANZUN_SELECT',cardId:b.id}); assert.ok(s.skillPrompt?.type==='wanzun' && s.skillPrompt.selectedId===null);
  s=step(s,{type:'WANZUN_SELECT',cardId:b.id}); s=step(s,{type:'WANZUN_CONFIRM'});
  assert.equal(s.players[0].equips.plus,undefined); assert.ok(s.players[0].hand.some(c=>c.id===a.id));
  assert.equal(s.phase,'play'); assert.ok(s.players[2].hand.some(c=>c.id===b.id));
});
test('挽尊：至多两名，按座次置入后，牌底先展示最后置入的牌', () => {
  let s=fixture(); const bySeat=[1,2,3,4,5].map(pid=>deal(s,pid));
  // 可选角色多于两名：本人先选人，第三名选不上
  s=step(s,{type:'USE_WANZUN',playerId:0}); assert.equal(s.skillPrompt?.type,'wanzunpick');
  s=step(s,{type:'WANZUN_PICK',playerId:3}); s=step(s,{type:'WANZUN_PICK',playerId:1}); s=step(s,{type:'WANZUN_PICK',playerId:5});
  assert.ok(s.skillPrompt?.type==='wanzunpick' && s.skillPrompt.picks.length===2);
  s=step(s,{type:'WANZUN_GO'});
  const chosen=[bySeat[0],bySeat[2]];
  assert.deepEqual(s.deck.slice(-2).map(c=>c.id),chosen.map(c=>c.id));
  assert.ok(s.players[5].hand.some(c=>c.id===bySeat[4].id));
  s=choose(s,'bottom'); assert.ok(s.skillPrompt?.type==='ciyou');
  if(s.skillPrompt?.type==='ciyou') assert.deepEqual(s.skillPrompt.cards.map(c=>c.id),chosen.toReversed().map(c=>c.id));
});
test('慈幼：选顶、任意重排、按宋美龄起循环发放，X超过人数也发完', () => {
  let s=fixture(); s.players[2].hp=2; s.players[4].hp=1;
  const additions=[1,3,5,1,3].map(pid=>({playerId:pid,cardId:deal(s,pid).id}));
  const top=s.deck.slice(0,5).map(c=>c.id);
  s=putCardsIntoDeck(s,additions); assert.ok(s.skillPrompt?.type==='ciyou' && s.skillPrompt.stage==='choose');
  s=choose(s,'top'); assert.ok(s.skillPrompt?.type==='ciyou');
  if(s.skillPrompt?.type!=='ciyou') throw Error('prompt');
  assert.deepEqual(s.skillPrompt.recipients,[0,2,4]); assert.deepEqual(s.skillPrompt.cards.map(c=>c.id),top);
  s=step(s,{type:'CIYOU_MOVE',index:0,direction:1}); [top[0],top[1]]=[top[1],top[0]];
  const before=s; assert.equal(step(s,{type:'CIYOU_MOVE',index:0,direction:-1}),before);
  assert.equal(step(s,{type:'CIYOU_REORDER',cardId:'missing',targetId:top[0]}),s);
  assert.equal(step(s,{type:'CIYOU_REORDER',cardId:top[0],targetId:top[0]}),s);
  s=step(s,{type:'CIYOU_REORDER',cardId:top[0],targetId:top[4]});top.push(top.shift()!);
  assert.ok(s.skillPrompt?.type==='ciyou');
  if(s.skillPrompt?.type==='ciyou') assert.deepEqual(s.skillPrompt.cards.map(c=>c.id),top);
  s=step(s,{type:'CIYOU_REORDER',cardId:top[4],targetId:top[0]});top.unshift(top.pop()!);
  s=step(s,{type:'CIYOU_CONFIRM'});
  assert.deepEqual(s.players[0].hand.map(c=>c.id),[top[0],top[3]]);
  assert.deepEqual(s.players[2].hand.map(c=>c.id),[top[1],top[4]]);
  assert.deepEqual(s.players[4].hand.map(c=>c.id),[top[2]]); assert.equal(s.phase,'play');
});
test('慈幼：X为1仅宋美龄获得，可放弃；非法阶段与伪造操作不能改变状态', () => {
  let s=fixture(); s.players[1].hp=2;
  const c=deal(s,3); s=putCardsIntoDeck(s,[{playerId:3,cardId:c.id}]);
  const before=s; assert.equal(step(s,{type:'CIYOU_CONFIRM'}),before); assert.equal(step(s,{type:'END_TURN'}),before);
  s=choose(s,'bottom'); s=step(s,{type:'CIYOU_CONFIRM'}); assert.equal(s.players[0].hand[0].id,c.id); assert.equal(s.players[1].hand.length,0);
  assert.equal(choose(s,'top'),s); assert.equal(putCardsIntoDeck(s,[{playerId:3,cardId:c.id}]),s);
  const d=deal(s,3); s=putCardsIntoDeck(s,[{playerId:3,cardId:d.id}]); const n=s.deck.length;
  s=choose(s,null); assert.equal(s.deck.length,n); assert.equal(s.deck.at(-1)?.id,d.id); assert.equal(s.phase,'play');
});
test('洗回弃牌堆不会触发慈幼；受影响牌仍只出现一次', () => {
  let s=fixture(); const c=deal(s,0,'wuzhong'); s.discard=[...s.deck]; s.deck=[];
  s=step(s,{type:'SELECT_CARD',cardId:c.id}); s=step(s,{type:'PLAY'}); s=settle(s);
  assert.equal(s.skillPrompt,null); assert.equal(s.players[0].hand.length,2); assert.equal(s.phase,'play');
});
test('慈幼在其他角色回合触发，完成后恢复原结算阶段及待结算牌', () => {
  let s=fixture(); s.turn=3;
  const c=deal(s,4); s.phase='resolving'; s.pending={type:'wuzhong',source:3};
  s=putCardsIntoDeck(s,[{playerId:4,cardId:c.id}]); s=choose(s,'bottom'); s=step(s,{type:'CIYOU_CONFIRM'});
  assert.equal(s.turn,3); assert.equal(s.phase,'resolving'); assert.deepEqual(s.pending,{type:'wuzhong',source:3});
  s=settle(s); assert.equal(s.players[3].hand.length,2);
});
test('丽质与余祸叠加计算手牌上限；挽尊下一回合可再次发动', () => {
  let s=fixture(); s.players[0].yuhuo=true; s.players[0].wanzunUsed=true;
  assert.equal(handLimit(s,0), Math.max(0, s.players[0].hp + 2 - 1));
  deal(s,0); deal(s,0); s=step(s,{type:'END_TURN'});
  assert.ok(s.players[0].hand.length>=2); assert.equal(s.players[0].wanzunUsed,false); assert.equal(s.players[0].yuhuo,true);
});

// 混合自动对局：正式身份，覆盖宋美龄、蒋介石、戴笠，不直接改运行时状态。
let complete=0;
for(let seed=1;seed<=30;seed++) {
  let s=createGame({mode:'identity5',seed,chars:['du','songml','jiang','daili','huang'],roles:['staff','commander','rebel','agent','rebel']});
  const initial=cards(s).map(c=>c.id).sort();
  for(let guard=0;guard<1500 && s.phase!=='over';guard++) {
    let action:Action;
    const pr=s.skillPrompt;
    if(s.phase==='skill' && pr?.type==='wanzun') action=pr.selectedId?{type:'WANZUN_CONFIRM'}:{type:'WANZUN_SELECT',cardId:[...s.players[0].hand,...equipList(s.players[0])][0].id};
    else if(s.phase==='skill' && pr?.type==='ciyou') action=pr.stage==='choose'?{type:'CIYOU_CHOOSE',end:'top'}:{type:'CIYOU_CONFIRM'};
    else if(s.phase==='skill' && pr?.type==='wuxie') action={type:'WUXIE',use:false};
    else if(s.phase==='skill' && pr?.type==='lianmou') action={type:'LIANMOU_OFFER',accept:true};
    else if(s.phase==='skill' && pr?.type==='target') action={type:'SKILL_PASS'};
    else if(s.phase==='skill') {const choice=defaultDecision(s,decisionOwner(s)??s.turn);assert.ok(choice,pr?.type);action=choice;}
    else if(s.phase==='resolving') action={type:'RESOLVE'};
    else if(s.phase==='respond') action={type:'GIVE_UP'};
    else if(s.phase==='dying') action={type:'DYING_PASS'};
    else if(s.phase==='discard') action=s.discardSel.length===discardNeed(s)?{type:'CONFIRM_DISCARD'}:{type:'TOGGLE_DISCARD',cardId:s.players[0].hand.find(c=>!s.discardSel.includes(c.id))!.id};
    else if(s.phase==='pick') action={type:'PICK_CARD',area:'hand',requestId:s.takeRequest!.id,revision:s.takeRequest!.revision,slot:0};
    else action=s.turn===0?{type:'END_TURN'}:aiDecide(s)??{type:'END_TURN'};
    s=step(s,action);
  }
  assert.equal(s.phase,'over',`seed ${seed} did not finish`); assert.deepEqual(cards(s).map(c=>c.id).sort(),initial); complete++;
}
const result={passed,simulations:{games:30,completed:complete}};
writeFileSync('output/checks/song-report.json',JSON.stringify(result,null,2)); console.log(JSON.stringify(result,null,2));
