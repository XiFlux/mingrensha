// 鲁迅（活笔、横眉、虚拟牌）与张啸林（帮主、惧强、附敌）规则检查
// 用法：npm run check:luxun
import { createGame, reducer, legalTargets, cardUsability, bangzhuUsability, aiDecide, maxTargets, juntongUsability, equipList, cardCount, takeView, attackRange, type Action } from '../../src/salon/game/reducer';
import { buildDeck, buildAnshaCards } from '../../src/salon/game/cards';
import type { Card, CardKind, GameState } from '../../src/salon/game/types';
import { mkdirSync, writeFileSync } from 'node:fs';

let failed = 0;
const results: {name:string;passed:boolean;detail?:unknown}[]=[];
const events: unknown[]=[];
function check(name: string, ok: boolean, detail?: unknown) {
  results.push({name,passed:!!ok,detail});
  console.log(`${ok ? '✓' : '✗'} ${name}${ok ? '' : '  → ' + JSON.stringify(detail)}`);
  if (!ok) failed++;
}
function fixture(chars: string[], human = true, mode: 'demo6' | 'identity5' = 'demo6'): GameState {
  const s = createGame(mode === 'demo6' ? { mode, seed: 3, chars, skillDemo: true } : { mode, seed: 3, chars, roles: ['staff', 'commander', 'rebel', 'rebel', 'agent'] });
  // 张啸林体力上限为 5：附敌等需要“体力更高的角色”的检查，按受过伤的 4 点体力起算
  s.players = s.players.map((p) => ({ ...p, hp: p.charId === 'luxun' ? 3 : 4, maxHp: p.charId === 'luxun' ? 3 : p.charId === 'zhangxl' ? 5 : 4, hand: [], equips: {}, isHuman: p.id === 0 && human }));
  Object.assign(s, { deck: [...buildDeck('junzheng'), ...buildAnshaCards(0)], discard: [], table: [], phase: 'play', turn: 0, pending: null, effectQueue: [], skillPrompt: null, dying: null, ask: null, shaUsed: false });
  return s;
}
function deal(s: GameState, pid: number, kind: CardKind): Card {
  const c = s.deck.find((x) => x.kind === kind)!;
  s.deck = s.deck.filter((x) => x.id !== c.id);
  s.players[pid].hand.push(c);
  return c;
}
const snapshot=(s:GameState)=>({turn:s.turn,turnSerial:s.turnSerial,phase:s.phase,pending:s.pending,skillPrompt:s.skillPrompt,players:s.players.map(p=>({id:p.id,hp:p.hp,alive:p.alive,hand:p.hand.map(c=>({id:c.id,kind:c.kind,virtual:!!c.virtual})),equips:p.equips,huobi:p.huobiTriggeredTypes,unlimited:p.hengmeiUnlimitedTypes,juntongUsed:p.juntongUsed})),shaUsed:s.shaUsed,shaTimes:s.shaTimes});
const step = (s: GameState, a: Action) => {const before=snapshot(s);const next=reducer(s,a);events.push({action:a,before,after:snapshot(next)});return next;};
function settle(s: GameState) {
  for (let i = 0; i < 100 && s.phase === 'resolving'; i++) s = step(s, { type: 'RESOLVE' });
  return s;
}
const LX = ['luxun', 'du', 'huang', 'zhang', 'ruan', 'zhou'];
const ZX = ['zhangxl', 'du', 'huang', 'zhang', 'ruan', 'zhou'];

// 1. 首张虚拟牌只免距离，不能预支该类型的次数解锁。
{
  let s = fixture(LX);
  const sha = deal(s, 0, 'sha');
  s = settle(step(s, { type: 'AI_PLAY', playerId: 0, cardId: sha.id, target: 1 }));
  const v = s.players[0].hand.find((c) => c.virtual)!;
  check('活笔：实体杀离手后获得同名、同花色点数的虚拟杀', v?.kind === 'sha' && v.suit === sha.suit && v.rank === sha.rank && s.shaUsed);
  check('横眉：首张虚拟杀未解锁基本类，仍受次数限制', !cardUsability(s, 0, v).ok);
  const before = s;
  s = step(s, { type: 'AI_PLAY', playerId: 0, cardId: v.id, target: 2 });
  check('非法虚拟杀提交不消耗牌、不解锁类型', s === before && !(s.players[0].hengmeiUnlimitedTypes ?? []).length);
  s.players[0].hand = s.players[0].hand.filter(c=>c.virtual);
  s = step(s, { type: 'END_TURN' });
  check('回合末清理虚拟牌和复制/解锁集合，实体牌进入弃牌堆', !s.players[0].hand.some(c=>c.virtual) && !(s.players[0].huobiTriggeredTypes ?? []).length && !(s.players[0].hengmeiUnlimitedTypes ?? []).length && s.discard.some(c=>c.id===sha.id) && !s.discard.some(c=>c.virtual));
}
// 1b. 基本、锦囊各首次复制；装备仍属于自己，不复制、不消耗类型记录。
{
  let s = fixture(LX);
  s.players[0].hp = 1;
  for (const kind of ['tao','jiu','wuzhong','juedou','tommy'] as const) {
    const c = deal(s,0,kind);
    s = settle(step(s,{type:'AI_PLAY',playerId:0,cardId:c.id,target:kind==='juedou'?1:undefined}));
  }
  const virtuals = s.players[0].hand.filter(c=>c.virtual);
  check('活笔按基本/锦囊各首次复制，自装装备不复制', virtuals.length===2 && virtuals.map(c=>c.kind).sort().join(',')==='tao,wuzhong', virtuals.map(c=>c.kind));
  check('自装装备不消耗装备类记录，未用虚拟牌不提前解锁横眉', [...(s.players[0].huobiTriggeredTypes ?? [])].sort().join(',')===['基本牌','锦囊牌'].sort().join(',') && !(s.players[0].hengmeiUnlimitedTypes ?? []).length);
  // 兼容旧快照/测试中已有的虚拟装备：其“使用”仍独立触发横眉，不触发复制。
  const armor:Card = {...s.players[0].equips.weapon!,id:'snapshot-virtual-tommy',virtual:true};
  s.players[0].hand.push(armor);
  s = step(s,{type:'AI_PLAY',playerId:0,cardId:armor.id});
  check('已有虚拟装备使用只解锁装备类，不递归复制', s.players[0].equips.weapon?.id===armor.id && s.players[0].hand.filter(c=>c.virtual).length===2 && s.players[0].hengmeiUnlimitedTypes?.includes('装备牌'));
  s.players[0].hand=s.players[0].hand.filter(c=>c.virtual);
  s=step(s,{type:'END_TURN'});
  check('回合末虚拟装备也消散，不残留跨回合或进入弃牌堆', !s.players[0].equips.weapon?.virtual && !s.discard.some(c=>c.virtual));
}
// 1c. 基本类通过仍合法的虚拟桃解锁，之后实体杀与酒也不受次数限制。
{
  let s=fixture(LX);s.players[0].hp=1;
  const tao=deal(s,0,'tao');
  s=settle(step(s,{type:'AI_PLAY',playerId:0,cardId:tao.id}));
  const v=s.players[0].hand.find(c=>c.virtual)!;
  s=settle(step(s,{type:'AI_PLAY',playerId:0,cardId:v.id}));
  check('成功使用虚拟桃才解锁基本类，不递归生成', s.players[0].hp===3 && s.players[0].hengmeiUnlimitedTypes?.includes('基本牌') && !s.players[0].hand.some(c=>c.virtual));
  for(let i=0;i<2;i++) {
    const sha=deal(s,0,'sha');s=settle(step(s,{type:'AI_PLAY',playerId:0,cardId:sha.id,target:1}));
    const jiu=deal(s,0,'jiu');check('基本类解锁后实体酒合法 '+i,cardUsability(s,0,jiu).ok);s=settle(step(s,{type:'AI_PLAY',playerId:0,cardId:jiu.id}));
  }
  check('基本类解锁同时豁免实体杀和酒次数，不额外复制同类型', s.players[1].hp===1 && s.players[0].huobiTriggeredTypes?.length===1 && !s.players[0].hand.some(c=>c.virtual), {hp:s.players[1].hp,hand:s.players[0].hand});
}
// 1d. 首张虚拟酒同样没有预先豁免；AI不能强行连续使用。
{
  let s=fixture(LX,false);const jiu=deal(s,0,'jiu');s=settle(step(s,{type:'AI_PLAY',playerId:0,cardId:jiu.id}));
  const v=s.players[0].hand.find(c=>c.virtual)!;
  check('未解锁基本类的虚拟酒在已饮酒后不可用',!cardUsability(s,0,v).ok);
  const a=aiDecide(s);check('电脑不把被次数门槛锁住的虚拟酒强行使用',!(a?.type==='AI_PLAY' && a.cardId===v.id),a);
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
// 5. 帮主：失去1点体力使用全体群攻，不支付手牌。
{
 let s=fixture(ZX);check('帮主：没有手牌也能发动',bangzhuUsability(s,0).ok);
 const fee=deal(s,0,'tao');s=step(s,{type:'BANGZHU',playerId:0});
 check('帮主：支付体力、保留手牌，先结算成本',s.players[0].hp===3&&s.players[0].hand.some(c=>c.id===fee.id)&&s.pending?.type==='bangzhu');
 s=settle(s);check('帮主：全体其他角色无杀各受1点伤害',s.players.map(p=>p.hp).join(',')==='3,3,3,3,3,3',s.players.map(p=>p.hp));
 check('帮主：出牌阶段限一次',!bangzhuUsability(s,0).ok);
}
// 5b. 本人点击直接发动，不进入旧的选牌与两目标流程。
{
 let s=fixture(ZX);const fee=deal(s,0,'shan');s=step(s,{type:'BANGZHU',playerId:0});
 check('帮主（本人）：直接扣体力，不弹旧选牌面板',s.phase==='resolving'&&!s.skillPrompt&&s.players[0].hand.some(c=>c.id===fee.id));
 s=step(s,{type:'RESOLVE'});check('帮主（本人）：覆盖全部五名其他角色',s.pending?.type==='aoe'&&s.pending.queue.length===5);
 s=settle(s);check('帮主（本人）：其他角色分别结算伤害',s.players.map(p=>p.hp).join(',')==='3,3,3,3,3,3',s.players.map(p=>p.hp));
}
// 5c. 电脑考虑体力成本。
{
 const s=fixture(['du','zhangxl','huang','zhang','ruan','zhou'],false);s.turn=1;s.players[1].hp=1;deal(s,1,'shan');
 const a=aiDecide(s);check('帮主（电脑）：体力1时避免主动濒死',a?.type!=='BANGZHU',a);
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

// 9. 类型解锁不改变实体牌距离，虚拟牌距离豁免仍保留暗杀HP条件。
{
  const s=fixture(['luxun','du','huang','zhang','ruan'],true,'identity5');
  s.shaUsed=true;s.shaTimes=1;s.players[0].hengmeiUnlimitedTypes=['基本牌'];
  const real=deal(s,0,'sha'),virt={...real,id:'far-virtual',virtual:true};
  check('基本类解锁后实体杀次数合法但距离2目标仍不合法',cardUsability(s,0,real).ok&&!legalTargets(s,0,real).includes(2));
  check('虚拟杀可选择距离2目标',legalTargets(s,0,virt).includes(2));
  s.players[2].hp=1;
  check('虚拟暗杀免距离但仍保留目标HP条件',!legalTargets(s,0,{...virt,kind:'ansha'}).includes(2))
}
// 10. 无懈按使用而非打出处理，别人回合也复制，虚拟无懈只解锁不递归。
{
  let s=fixture(['luxun','du','huang','zhang','ruan'],true,'identity5');s.turn=1;
  const wx=deal(s,0,'wuxie'),duel=deal(s,1,'juedou');
  s=settle(step(s,{type:'AI_PLAY',playerId:1,cardId:duel.id,target:0}));
  s=step(s,{type:'WUXIE',use:true});
  check('别人回合使用无懈触发锦囊活笔，按实际牌名复制',s.players[0].hand.some(c=>c.virtual&&c.kind==='wuxie')&&s.players[0].huobiTriggeredTypes?.includes('锦囊牌'));
  s=settle(s);
  if(s.skillPrompt?.type==='wuxie')s=step(s,{type:'WUXIE',use:true});
  check('成功使用虚拟无懈解锁锦囊类，不再次复制',s.players[0].hengmeiUnlimitedTypes?.includes('锦囊牌')&&!s.players[0].hand.some(c=>c.virtual));
  s=settle(s);
  while(s.phase==='skill'&&s.skillPrompt?.type==='wuxie')s=settle(step(s,{type:'WUXIE',use:false}));
  if(s.phase==='respond')s=settle(step(s,{type:'GIVE_UP'}));
  s.players[1].hand=[];s=step(s,{type:'END_TURN'});
  check('每个全局回合结束后重置类型记录，不等待鲁迅自己回合',!(s.players[0].huobiTriggeredTypes??[]).length&&!(s.players[0].hengmeiUnlimitedTypes??[]).length);
  check('使用无懈实体素材只离手一次',!s.players[0].hand.some(c=>c.id===wx.id));
}
// 11. 救援桃属于使用，可以触发活笔；响应闪及决斗杀仍不触发。
{
  let s=fixture(['luxun','du','huang','zhang','ruan'],true,'identity5');s.turn=1;s.players[0].hp=1;s.players[1].hp=1;
  const tao=deal(s,0,'tao'),ansha=deal(s,1,'ansha');
  s=settle(step(s,{type:'AI_PLAY',playerId:1,cardId:ansha.id,target:0}));
  check('救援桃测试先进入濒死询问',s.phase==='dying',s.phase);
  s=step(s,{type:'DYING_SAVE'});
  check('救援使用桃复制基本类桃、恢复濒死，不重复消费',s.players[0].hp===1&&s.players[0].alive&&s.players[0].hand.some(c=>c.virtual&&c.kind==='tao')&&!s.players[0].hand.some(c=>c.id===tao.id));
  s=fixture(LX);s.turn=1;const sha=deal(s,0,'sha'),duel=deal(s,1,'juedou');
  s=settle(step(s,{type:'AI_PLAY',playerId:1,cardId:duel.id,target:0}));
  s=settle(step(s,{type:'RESPOND',cardId:sha.id}));
  check('决斗打出杀不触发活笔或横眉',!(s.players[0].huobiTriggeredTypes??[]).length&&!(s.players[0].hengmeiUnlimitedTypes??[]).length&&!s.players[0].hand.some(c=>c.virtual));
}
// 12. 戴笠原生和转化暗杀：距离校验、两个低HP目标、原子成本与取消。
{
  let s=fixture(['daili','du','huang','zhang','ruan','zhou']);
  s.players.forEach((p,i)=>{if(i)p.hp=2;});
  const fee=deal(s,0,'shan');
  check('戴笠暗杀最多2个目标、忽略HP但保留距离1',maxTargets(s,0,{...fee,kind:'ansha'})===2&&legalTargets(s,0,{...fee,kind:'ansha'}).join(',')==='1,5');
  s=step(s,{type:'TOGGLE_JUNTONG'});s=step(s,{type:'CANCEL'});
  check('军统取消不占次数、不扣素材',!s.players[0].juntongUsed&&s.players[0].hand.some(c=>c.id===fee.id));
  const before=s;
  for(const targets of [[1,2],[1,1],[1,5,2],[]]){
    const out=step(s,{type:'AI_PLAY',playerId:0,cardId:fee.id,targets,juntong:true});
    check('军统非法目标整次拒绝 '+targets.join(','),out===before&&!out.players[0].juntongUsed);
  }
  s=step(s,{type:'AI_PLAY',playerId:0,cardId:fee.id,targets:[5,1],juntong:true});
  s=step(s,{type:'RESOLVE'});
  check('双目标暗杀按座次排列，成本弃置而非当作暗杀',s.pending?.type==='ansha'&&s.pending.target===1&&s.effectQueue[0]?.type==='ansha'&&s.effectQueue[0].target===5&&s.discard.filter(t=>t.id===fee.id).length===1&&!s.table.some(t=>t.card.id===fee.id)&&!s.players[0].hand.some(c=>c.id===fee.id));
  s=settle(s);
  check('两名低HP目标各受1伤，其他座位不受伤',s.players.map(p=>p.hp).join(',')==='4,1,2,2,2,1',s.players.map(p=>p.hp));
  check('转化暗杀本阶段仅一次',!juntongUsability(s,0).ok);
  const native=deal(s,0,'ansha');
  s=settle(step(s,{type:'AI_PLAY',playerId:0,cardId:native.id,targets:[1,5]}));
  check('原生暗杀也可两目标、不受军统用量影响，原牌只消费一次',!s.players[1].alive&&!s.players[5].alive&&s.table.filter(t=>t.card.id===native.id).length===1);
}
// 13. 戴笠距离使用当前座驾修正；不为第二目标攻击队友。
{
  const s=fixture(['daili','du','huang','zhang','ruan'],false,'identity5');
  s.players[0].role='commander';s.players[1].role='staff';s.players[2].role='rebel';s.players[3].role='agent';s.players[4].role='rebel';
  const c=deal(s,0,'ansha'),car=deal(s,1,'car');s.players[1].hand=s.players[1].hand.filter(x=>x.id!==car.id);s.players[1].equips.plus=car;
  check('暗杀目标的防御座驾使相邻目标越距',!legalTargets(s,0,c).includes(1));
  const moto=deal(s,0,'moto');s.players[0].hand=s.players[0].hand.filter(x=>x.id!==moto.id);s.players[0].equips.minus=moto;
  check('自身进攻座驾重新修正距离，使原越距目标恢复合法',legalTargets(s,0,c).includes(1));
  const a=aiDecide(s);
  check('戴笠AI第二目标仅从敌人里选择，不强迫凑队友',a?.type==='AI_PLAY'&&a.cardId===c.id&&!!a.targets?.length&&a.targets.every(id=>id!==1),a);
}

// 14. 虚拟装备保留当回合装备能力，但不可当实体牌被拆取。
{
  let s=fixture(['du','luxun','huang','zhang','ruan','zhou']);
  const v:Card={id:'virtual-sniper',kind:'sniper',suit:'spade',rank:7,virtual:true};s.players[1].equips.weapon=v;
  const probe:Card={id:'chai-probe',kind:'chai',suit:'club',rank:8};
  check('虚拟装备仍生效，但不计实体区域牌数或被拆目标',attackRange(s,1)===5&&equipList(s.players[1]).length===0&&cardCount(s.players[1])===0&&!legalTargets(s,0,probe).includes(1));
  const real=deal(s,1,'shan'),shun=deal(s,0,'shun');
  s=settle(step(s,{type:'AI_PLAY',playerId:0,cardId:shun.id,target:1}));
  check('拆取请求和公开视图均排除虚拟装备',s.phase==='pick'&&!s.takeRequest?.equipment.weapon&&takeView(s)?.equipment.find(e=>e.area==='weapon')?.card===null);
  const before=s;s=step(s,{type:'PICK_CARD',requestId:s.takeRequest!.id,revision:s.takeRequest!.revision,area:'weapon'});
  check('伪造选择虚拟装备的提交无效',s===before&&s.players[1].equips.weapon?.id===v.id);
  s=step(s,{type:'PICK_CARD',requestId:s.takeRequest!.id,revision:s.takeRequest!.revision,area:'hand',slot:0});
  check('顺手只拿实体手牌，虚拟装备留在原玩家装备区',s.players[0].hand.some(c=>c.id===real.id)&&s.players[1].equips.weapon?.id===v.id&&!s.players[0].hand.some(c=>c.virtual));
}
{
  let s=fixture(['du','luxun','huang','zhang','ruan','zhou'],false);
  s.players[1].equips.armor={id:'virtual-mirror',kind:'mirror',suit:'heart',rank:6,virtual:true};
  const target=deal(s,1,'shan'),shun=deal(s,0,'shun');
  s=settle(step(s,{type:'AI_PLAY',playerId:0,cardId:shun.id,target:1}));
  check('电脑不会卡在不可取的虚拟装备槽，自动取得实体手牌',s.phase==='play'&&s.players[0].hand.some(c=>c.id===target.id)&&s.players[1].equips.armor?.virtual);
}
// 15. 不能用单机全量状态绕过墨水声明；合法转化和正确声明保留。
{
  let s=fixture(LX);s.players[0].hp=1;const ink=deal(s,0,'tao');ink.ink=true;
  const before=s;s=step(s,{type:'AI_PLAY',playerId:0,cardId:ink.id});
  check('原始AI_PLAY不能直接使用看不清的墨水原牌',s===before&&s.players[0].hp===1&&!s.players[0].huobiTriggeredTypes?.length);
  s=step(s,{type:'INK_TYPE_REVEAL',playerId:0,cardId:ink.id,declaredType:'基本牌'});
  s=settle(step(s,{type:'AI_PLAY',playerId:0,cardId:ink.id}));
  check('正确声明明示仍能使用并触发活笔',s.players[0].hp===2&&s.players[0].hand.some(c=>c.virtual&&c.kind==='tao'));
}
{
  let s=fixture(['daili','du','huang','zhang','ruan','zhou']);const ink=deal(s,0,'tao');ink.ink=true;
  s=settle(step(s,{type:'AI_PLAY',playerId:0,cardId:ink.id,targets:[1,5],juntong:true}));
  check('军统可弃未知墨水，使用独立的实体暗杀',s.players[0].juntongUsed&&!s.players[0].hand.some(c=>c.id===ink.id)&&s.discard.some(t=>t.id===ink.id)&&!s.table.some(t=>t.card.id===ink.id)&&s.table.some(t=>t.card.kind==='ansha'));
}
{
  let s=fixture(['junpei','du','huang','zhang','ruan','zhou']);const ink=deal(s,0,'shan');ink.ink=true;
  s=settle(step(s,{type:'INK_REVEAL',playerId:0,cardId:ink.id,as:'sha',targets:[1]}));
  check('雪王指定牌名的明示转化仍合法',s.players[0].xuewang?.includes('sha')&&!s.players[0].hand.some(c=>c.id===ink.id));
}
{
  let s=fixture(['wangjw','du','huang','zhang','ruan','zhou']);s.players[0].wjw={...s.players[0].wjw!,lost:1,converted:0};
  const ink=deal(s,0,'shan');ink.ink=true;
  s=settle(step(s,{type:'AI_PLAY',playerId:0,cardId:ink.id,target:1,as:'ansha'}));
  check('归路在原始牌名守卫外明确转化，保留未知素材使用',s.players[0].wjw?.converted===1&&!s.players[0].hand.some(c=>c.id===ink.id));
}
{
  const s=fixture(['luxun','shinji','huang','zhang','ruan','zhou'],false),ink=deal(s,0,'tommy');ink.ink=true;
  const other=structuredClone(s);other.players[0].hand[0].kind='tao';
  const a=aiDecide(s),b=aiDecide(other);
  check('墨水禁止盲猜时，AI不依实际装备/桃牌名行动',a?.type==='END_TURN'&&JSON.stringify(a)===JSON.stringify(b),{a,b});
}

// 16. 自装与替换装备均未失去本次使用牌；弃置、被拆不是一次使用。
{
  let s=fixture(LX),first=deal(s,0,'tommy');
  s=step(s,{type:'AI_PLAY',playerId:0,cardId:first.id});
  const second=deal(s,0,'browning');s=step(s,{type:'AI_PLAY',playerId:0,cardId:second.id});
  check('自装及替换装备不触发活笔，也不标记装备类已触发',s.players[0].equips.weapon?.id===second.id&&s.discard.some(c=>c.id===first.id)&&!s.players[0].hand.some(c=>c.virtual)&&!(s.players[0].huobiTriggeredTypes??[]).length);
  s.turn=1;const chai=deal(s,1,'chai');
  s=settle(step(s,{type:'AI_PLAY',playerId:1,cardId:chai.id,target:0}));
  check('被拆掉装备不会追溯触发活笔',!s.players[0].equips.weapon&&s.discard.some(c=>c.id===second.id)&&!(s.players[0].huobiTriggeredTypes??[]).length&&!s.players[0].hand.some(c=>c.virtual));
}
{
  let s=fixture(LX);const eq=deal(s,0,'tommy');for(let i=0;i<3;i++)deal(s,0,'shan');
  s=step(s,{type:'END_TURN'});s=step(s,{type:'TOGGLE_DISCARD',cardId:eq.id});s=step(s,{type:'CONFIRM_DISCARD'});
  check('纯弃置装备不触发活笔，不把失去误当使用',s.discard.some(c=>c.id===eq.id)&&!s.log.some(l=>l.text.includes('【活笔】')));
}
// 17. 组合技能快照：归路将装备素材当锦囊使用时按实际锦囊复制，实体牌仍保留原牌名。
{
  let s=fixture(LX);
  s.players[0].wjw={lost:1,converted:0,dealt:0,prepDone:true,hitStreak:0,missStreak:0,mission:'pending',kaigeUsed:false};
  const eq=deal(s,0,'tommy');s=settle(step(s,{type:'AI_PLAY',playerId:0,cardId:eq.id,target:1,as:'juedou'}));
  check('装备素材转作锦囊使用并失去时，活笔按本次实际牌名类型复制',s.players[0].hand.some(c=>c.virtual&&c.kind==='juedou')&&s.players[0].huobiTriggeredTypes?.join(',')==='锦囊牌'&&s.table.some(t=>t.card.id===eq.id&&t.card.kind==='tommy'));
}

console.log(failed ? `\n${failed} 项未通过` : '\n全部通过');
mkdirSync('output/checks',{recursive:true});
writeFileSync('output/checks/luxun-daili-20261030.json',JSON.stringify({results,events},null,2));
process.exit(failed ? 1 : 0);
