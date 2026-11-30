import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {createGame,reducer,selectedCard,guiluActive,handLimit,shuluTargets,wangweiBlocked,wuxieCard,type Action} from '../../src/salon/game/reducer';
import {receiveCards,canReadInk} from '../../src/salon/game/ink';
import { buildDeck, buildAnshaCards } from '../../src/salon/game/cards';
import {startingHealth} from '../../src/salon/game/characters';
import {decisionOwner,playerView,allowedAction} from '../../src/salon/online/engine';
import type {GameState,CardKind} from '../../src/salon/game/types';

const passed:string[]=[];
let filter:RegExp|undefined;
function test(name:string,fn:()=>void){if(filter&&!filter.test(name))return;fn();passed.push(name);console.log('✓ '+name);}
function fx(char='wangjw'):GameState {
  const s=createGame({mode:'identity5',seed:143,chars:[char,'du','zhang','hudie','ruan'],roles:['agent','commander','staff','rebel','rebel']});
  s.players=s.players.map((p,i)=>({...p,hp:4,maxHp:4,hand:[],equips:{},armorPoints:0,isHuman:i===0,wjw:p.wjw?{lost:0,converted:0,dealt:0,prepDone:true,mission:'pending',hitStreak:0,missStreak:0,kaigeUsed:false}:undefined}));
  return {...s,deck:[...buildDeck('junzheng'),...buildAnshaCards(0)],discard:[],table:[],turn:0,phase:'play',pending:null,effectQueue:[],skillPrompt:null,dying:null,ask:null,damageContext:null,cardUse:null,shaUsed:false,shaTimes:0};
}
function give(s:GameState,id:number,kind:CardKind,ink=false){const c={...s.deck.find(c=>c.kind===kind)!,ink};assert.ok(c.id);s.deck=s.deck.filter(x=>x.id!==c.id);s.players[id].hand.push(c);return c;}
function step(s:GameState,a:Action){return reducer(s,a);}
function settle(s:GameState){for(let i=0;i<100&&s.phase==='resolving';i++)s=step(s,{type:'RESOLVE'});assert.notEqual(s.phase,'resolving','结算必须收敛');return s;}
function play(s:GameState,id:number,kind:CardKind,target?:number){const c=give(s,id,kind);return step(s,{type:'AI_PLAY',playerId:id,cardId:c.id,target});}
function hit(s:GameState,n:number){s=step({...s,turn:1,phase:'resolving',pending:{type:'sha',source:1,target:0,dmg:n,black:false}},{type:'RESOLVE'});return s.phase==='respond'?step(s,{type:'GIVE_UP'}):s;}
function grant(s:GameState,target:number){return step(step(s,{type:'YUXUE_TARGET',playerId:target}),{type:'YUXUE_CONFIRM'});}
function success(s:GameState){s.players[0].wjw!.mission='success';s.turn=3;return s;}

export function runBalanceChecks(character?:'wangjw'|'tokugawa'){
passed.length=0;filter=character==='wangjw'?/基础属性|归路|朝措|慨歌/:character==='tokugawa'?/基础属性|浴雪|雪海|德川/:undefined;

test('基础属性：德川3/3与1甲，汪精卫3/4；司令仅加体力与上限',()=>{
  assert.deepEqual(startingHealth('tokugawa_gashuin'),{hp:3,maxHp:3,armor:1});
  assert.deepEqual(startingHealth('wangjw'),{hp:3,maxHp:4,armor:0});
  const s=createGame({mode:'identity5',seed:1,chars:['tokugawa_gashuin','wangjw','huang','du','zhang'],roles:['commander','staff','rebel','rebel','agent']});
  assert.deepEqual([s.players[0].hp,s.players[0].maxHp,s.players[0].armorPoints],[4,4,1]);
  assert.ok(s.players[0].hand.every(c=>!c.ink));assert.equal(s.players[1].hp,3);
});
test('浴雪：整次2点伤害先扣完，只有一次询问，护甲不能倒挡本次伤害',()=>{
  let s=fx('tokugawa_gashuin');s.players[0].hp=s.players[0].maxHp=3;s=hit(s,2);
  assert.equal(s.players[0].hp,1);assert.equal(s.skillPrompt?.type,'yuxue');
  if(s.skillPrompt?.type==='yuxue'){assert.equal(s.skillPrompt.amount,2);assert.equal(s.skillPrompt.remaining,0);}
  s=grant(s,0);assert.equal(s.players[0].armorPoints,2);assert.equal(s.players[0].hp,1);assert.equal(s.damageContext,null);assert.equal(s.stats?.dmg[1],2);
});
test('浴雪：可给别人或放弃，同次伤害不会重复授甲',()=>{
  let s=fx('tokugawa_gashuin');s.players[0].hp=s.players[0].maxHp=3;s=grant(hit(s,2),2);
  assert.equal(s.players[2].armorPoints,2);assert.notEqual(s.skillPrompt?.type,'yuxue');assert.equal(step(s,{type:'YUXUE_CONFIRM'}),s);
  s=step(hit(fx('tokugawa_gashuin'),1),{type:'YUXUE_PASS'});assert.equal(s.players[0].armorPoints,0);assert.equal(s.damageContext,null);
});
test('雪海：最后1甲只墨化当时手牌，零甲新获得牌不墨化',()=>{
  for (const ink of [true,false]) {
    const s=fx('tokugawa_gashuin');s.players[0].armorPoints=2;give(s,0,'sha',ink);
    const activations=(s:GameState)=>(s.boardCues??[]).flatMap(c=>c.kind==='skill-activation'&&c.skill==='xuehai'?[c.pid]:[]);
    const remaining=hit(s,1);assert.deepEqual(activations(remaining),[]);
    assert.deepEqual(activations(hit(remaining,1)),[0]);
  }
  let s=fx('tokugawa_gashuin');s.players[0].armorPoints=1;const c=give(s,0,'tao');s=hit(s,1);
  assert.equal(s.players[0].hp,4);assert.equal(s.players[0].hand.find(x=>x.id===c.id)?.ink,true);assert.notEqual(s.skillPrompt?.type,'yuxue');
  const incoming=s.deck.shift()!;s=receiveCards(s,0,[incoming]);assert.equal(!!s.players[0].hand.at(-1)!.ink,false);
  s=step(s,{type:'CANCEL'});assert.equal(!!s.players[0].hand.at(-1)!.ink,false);
  s.players[0].armorPoints=1;assert.equal(canReadInk(s.players[0]),true);assert.equal(s.players[0].hand[0].ink,true);
});
test('德川手牌上限回归体力，背包、余祸、筹建奖励正常叠加',()=>{
  const s=fx('tokugawa_gashuin');s.players[0].hp=1;s.players[0].equips.armor={id:'bag',kind:'shinjibag',suit:'club',rank:1};s.players[0].yuhuo=true;
  assert.equal(handLimit(s,0),2);s.players[0].choujianDebt=1;s.players[0].permanentHandLimitBonus=2;assert.equal(handLimit(s,0),3);
});
test('浴雪：多点伤害中途濒死先救援，整段结束才一次授甲',()=>{
  let s=fx('tokugawa_gashuin');s.players[0].hp=1;s.players[0].maxHp=3;give(s,0,'tao');give(s,0,'tao');s=hit(s,2);
  assert.equal(s.phase,'dying');s=step(s,{type:'DYING_SAVE'});assert.equal(s.phase,'dying');assert.equal(s.players[0].hp,0);
  s=step(s,{type:'DYING_SAVE'});assert.equal(s.skillPrompt?.type,'yuxue');assert.equal(s.players[0].hp,1);
  if(s.skillPrompt?.type==='yuxue')assert.equal(s.skillPrompt.amount,3);
  s=grant(s,0);assert.equal(s.players[0].armorPoints,3);assert.equal(s.stats?.dmg[1],2);
});
test('浴雪：没有救回即死亡，不产生授甲',()=>{
  let s=fx('tokugawa_gashuin');s.players[0].hp=1;s.players[0].isHuman=false;s=hit(s,2);assert.equal(s.players[0].alive,false);assert.notEqual(s.skillPrompt?.type,'yuxue');assert.equal(s.players[0].armorPoints,0);
});
test('归路：回合开始固定X，取消旧扣血入口，体力中途变化不改变X',()=>{
  let s=fx();s.players[0].hp=2;s.turn=4;s=step(s,{type:'END_TURN'});assert.equal(s.phase,'play');assert.equal(s.turn,0);assert.equal(s.players[0].hp,2);assert.equal(s.players[0].wjw!.lost,2);
  assert.equal(step(s,{type:'GUILU',x:4}),s);assert.equal(step(s,{type:'GUILU_AS',as:'ansha'}),s);
  s.players[0].hp=4;const c=give(s,0,'tao');s.selectedCardId=c.id;assert.equal(selectedCard(s)?.kind,'juedou');assert.equal(guiluActive(s,0),true);
});
test('归路：前X张强制决斗（含墨水），X后恢复原牌，不允许旧AI参数暗杀',()=>{
  let s=fx();s.players[0].wjw!.lost=2;const a=give(s,0,'shan',true),b=give(s,0,'tao'),c=give(s,0,'jiu');
  s=step(s,{type:'AI_PLAY',playerId:0,cardId:a.id,target:1,as:'ansha'});assert.equal(s.pending?.type,'duel');s=settle(s);
  s=settle(step(s,{type:'AI_PLAY',playerId:0,cardId:b.id,target:1}));assert.equal(s.players[0].wjw!.converted,2);s.selectedCardId=c.id;assert.equal(selectedCard(s)?.kind,'jiu');
});
test('朝措：第二个自己回合达标立即减上限、摸2，回合中X仍保持',()=>{
  let s=fx();s.players[0].hp=3;s.players[0].wjw={...s.players[0].wjw!,lost:1,hitStreak:1};s=settle(play(s,0,'shan',1));
  assert.equal(s.players[0].wjw!.mission,'success');assert.equal(s.players[0].maxHp,3);assert.equal(s.players[0].hp,3);assert.equal(s.players[0].hand.length,2);assert.equal(s.players[0].wjw!.lost,1);
});
test('朝措：X=0必须造成伤害；达标回合不能重复计数',()=>{
  let s=fx();s=settle(play(s,0,'juedou',1));assert.equal(s.players[0].wjw!.hitStreak,1);s=settle(play(s,0,'juedou',1));assert.equal(s.players[0].wjw!.hitStreak,1);
  s=fx();s=step(s,{type:'END_TURN'});assert.equal(s.players[0].wjw!.hitStreak,0);assert.equal(s.players[0].wjw!.missStreak,1);
});
test('朝措：连续两回合无伤害失败，回复1而不是回复至1',()=>{
  let s=fx();s.players[0].hp=2;s.players[0].wjw!.missStreak=1;s=step(s,{type:'END_TURN'});assert.equal(s.players[0].hp,3);assert.equal(s.players[0].wjw!.mission,'fail');s.turn=0;assert.equal(guiluActive(s,0),false);
});
test('朝措：有伤害未达X则中断连续达标，也中断连续无伤害',()=>{
  let s=fx();s.players[0].wjw={...s.players[0].wjw!,lost:2,hitStreak:1,missStreak:1};s=settle(play(s,0,'shan',1));s=step(s,{type:'END_TURN'});assert.equal(s.players[0].wjw!.hitStreak,0);assert.equal(s.players[0].wjw!.missStreak,0);assert.equal(s.players[0].wjw!.mission,'pending');
});
test('朝措：回合外伤害不计入自己的任务；进入濒死触发失败回复1',()=>{
  let s=fx();s.turn=1;s.phase='resolving';s.pending={type:'ansha',source:0,target:2};s=settle(s);assert.equal(s.players[0].wjw!.hitStreak,0);
  s=fx();s.players[0].hp=1;s=hit(s,1);assert.equal(s.players[0].wjw!.mission,'fail');assert.equal(s.players[0].hp,1);assert.notEqual(s.phase,'dying');
});
test('慨歌：缺牌在指定目标时取得实体同名牌，牌数守恒且本回合不再追打',()=>{
  let s=success(fx());const deck=s.deck.length;s=play(s,3,'sha',4);assert.equal(s.players[0].hand[0].kind,'sha');assert.equal(s.deck.length,deck-2);assert.equal(s.players[0].wjw!.kaigeUsed,true);assert.equal(s.effectQueue.length,0);s=settle(s);assert.equal(s.players[4].hp,3);
});
test('慨歌：自己使用伤害牌同样触发，取得牌后不能在同次触发追加使用',()=>{
  let s=success(fx());s.turn=0;s=play(s,0,'sha',1);assert.equal(s.players[0].hand.length,1);assert.equal(s.players[0].hand[0].kind,'sha');assert.equal(s.effectQueue.length,0);assert.equal(s.players[0].wjw!.kaigeUsed,true);
});
test('慨歌：牌堆无同名牌不从弃牌/桌面拿，不凭空造牌',()=>{
  let s=success(fx());const c=give(s,3,'sha');s.deck=s.deck.filter(x=>x.kind!=='sha');s=step(s,{type:'AI_PLAY',playerId:3,cardId:c.id,target:4});assert.equal(s.players[0].hand.length,0);assert.equal(s.players[0].wjw!.kaigeUsed,true);
});
test('慨歌：有牌必须等原牌全部结算，使用消耗自己的牌，不额外摸牌',()=>{
  let s=success(fx());const c=give(s,0,'sha');s=play(s,3,'sha',4);assert.equal(s.pending?.source,3);assert.equal(s.skillPrompt,null);assert.equal(s.players[0].hand[0].id,c.id);
  s=settle(s);assert.equal(s.players[4].hp,3);assert.equal(s.skillPrompt?.type,'kaige');assert.equal(decisionOwner(s),0);
  const deck=s.deck.length;s=step(s,{type:'KAIGE',use:true});assert.equal(s.pending?.source,0);assert.equal(s.turn,3);s=settle(s);assert.equal(s.players[4].hp,2);assert.equal(s.players[0].hand.length,0);assert.equal(s.deck.length,deck);
});
test('慨歌：原牌被闪避或无懈抵消仍有结算后机会',()=>{
  let s=success(fx());give(s,0,'sha');give(s,4,'shan');s=settle(play(s,3,'sha',4));assert.equal(s.players[4].hp,4);assert.equal(s.skillPrompt?.type,'kaige');
  s=success(fx());give(s,0,'juedou');give(s,0,'wuxie');s=settle(play(s,3,'juedou',4));assert.equal(s.skillPrompt?.type,'wuxie');s=settle(step(s,{type:'WUXIE',use:true}));assert.equal(s.players[4].hp,4);assert.equal(s.skillPrompt?.type,'kaige');
});
test('慨歌：距离不合法或杀次数耗尽则不询问，不能突破普通限制',()=>{
  let s=success(fx());give(s,0,'sha');s=settle(play(s,3,'sha',2));assert.notEqual(s.skillPrompt?.type,'kaige');assert.equal(s.players[0].hand.length,1);
  s=success(fx());s.turn=0;give(s,0,'sha');s=settle(play(s,0,'sha',1));assert.notEqual(s.skillPrompt?.type,'kaige');assert.equal(s.players[0].hand.length,1);
});
test('慨歌：原目标死亡不再追打；玩家可放弃且不消耗次数',()=>{
  let s=success(fx());give(s,0,'sha');s.players[4].hp=1;s=settle(play(s,3,'sha',4));assert.equal(s.players[4].alive,false);assert.notEqual(s.skillPrompt?.type,'kaige');
  s=success(fx());give(s,0,'sha');s=settle(play(s,3,'sha',4));s=step(s,{type:'KAIGE',use:false});assert.equal(s.phase,'play');assert.equal(s.players[0].wjw!.kaigeUsed,false);assert.equal(s.players[0].hand.length,1);
});
test('慨歌：非伤害牌不触发；群攻原牌全部结算后才追加完整群攻',()=>{
  let s=success(fx());s=play(s,3,'wuzhong');assert.equal(s.players[0].wjw!.kaigeUsed,false);assert.equal(s.players[0].hand.length,0);
  s=success(fx());give(s,0,'nanman');s=settle(play(s,3,'nanman'));assert.equal(s.phase,'respond');s=settle(step(s,{type:'GIVE_UP'}));assert.equal(s.skillPrompt?.type,'kaige');assert.deepEqual(s.players.map(p=>p.hp),[3,3,3,4,3]);
  s=settle(step(s,{type:'KAIGE',use:true}));assert.deepEqual(s.players.map(p=>p.hp),[3,2,2,3,2]);assert.equal(s.players[0].wjw!.kaigeUsed,true);
});
test('慨歌：每名角色回合重置，联机视图不暴露后续队列，合法操作能路由',()=>{
  let s=success(fx());give(s,0,'sha');s=settle(play(s,3,'sha',4));assert.equal(allowedAction(s,0,{type:'KAIGE',use:true}),true);const v=playerView(s,0);assert.equal(v.effectQueue.length,0);assert.equal(v.cardUse,null);assert.equal(v.skillPrompt?.type,'kaige');
  s=settle(step(s,{type:'KAIGE',use:true}));s=step(s,{type:'END_TURN'});assert.equal(s.players[0].wjw!.kaigeUsed,false);assert.equal(s.players[0].wjw!.kaigeShaUsed,0);
});
test('慨歌：联谋调整后的全部原目标先结算，再允许选择合法原目标追加',()=>{
  let s=success(fx());s.players[3].charId='jiang';s.players[0].meng=true;give(s,0,'juedou');
  s=play(s,3,'juedou',4);assert.equal(s.skillPrompt?.type,'target');assert.equal(s.effectQueue.length,0);
  s=step(s,{type:'SKILL_SELECT',playerId:1});s=step(s,{type:'SKILL_CONFIRM'});s=settle(s);
  assert.equal(s.players[4].hp,3);assert.equal(s.players[1].hp,3);assert.equal(s.skillPrompt?.type,'kaige');
  if(s.skillPrompt?.type==='kaige')assert.deepEqual([...s.skillPrompt.targets].sort(),[1,4]);
  s=step(s,{type:'KAIGE_TARGET',target:1});s=settle(step(s,{type:'KAIGE',use:true}));assert.equal(s.players[1].hp,2);assert.equal(s.players[4].hp,3);
});
test('慨歌：自己出牌阶段追加决斗计入归路前X张，回合外不占归路次数',()=>{
  let s=success(fx());s.turn=0;s.players[0].wjw!.lost=2;give(s,0,'juedou');const remaining=give(s,0,'tao');
  s=settle(play(s,0,'shan',1));assert.equal(s.skillPrompt?.type,'kaige');s=settle(step(s,{type:'KAIGE',use:true}));
  assert.equal(s.players[0].wjw!.converted,2);s.selectedCardId=remaining.id;assert.equal(selectedCard(s)?.kind,'tao');
  s=success(fx());s.players[0].wjw!.lost=2;give(s,0,'sha');s=settle(play(s,3,'sha',4));s=settle(step(s,{type:'KAIGE',use:true}));assert.equal(s.players[0].wjw!.converted,0);
});
test('慨歌：多目标暗杀全部结算后触发，追加暗杀仍校验距离和体力',()=>{
  let s=success(fx());s.players[3].charId='daili';s.players[0].hp=3;give(s,0,'ansha');const c=give(s,3,'ansha');
  s=step(s,{type:'AI_PLAY',playerId:3,cardId:c.id,targets:[2,4]});s=settle(s);
  assert.deepEqual([s.players[2].hp,s.players[4].hp],[3,3]);assert.equal(s.skillPrompt?.type,'kaige');
  if(s.skillPrompt?.type==='kaige')assert.deepEqual(s.skillPrompt.targets,[4]);
  s=settle(step(s,{type:'KAIGE',use:true}));assert.equal(s.players[4].hp,2);
});
test('妄为：双向、并列生效，失去最高地位立即恢复响应',()=>{
  const s=fx('huang');s.players[0].hp=6;assert.equal(wangweiBlocked(s,1,0,1),true);assert.equal(wangweiBlocked(s,0,1,0),true);assert.equal(wangweiBlocked(s,0,1,2),false);
  s.players[1].hp=6;assert.equal(wangweiBlocked(s,1,0,1),true);s.players[1].hp=7;assert.equal(wangweiBlocked(s,1,0,1),false);assert.equal(wangweiBlocked(s,0,1,0),false);
});
test('妄为：黄金荣用杀，目标有闪/护心镜也不能响应；被动防弹衣保留',()=>{
  let s=fx('huang');s.players[0].hp=6;const c=give(s,1,'shan');s.players[1].equips.armor={id:'mirror',kind:'mirror',suit:'heart',rank:1};s=settle(play(s,0,'sha',1));assert.equal(s.players[1].hp,3);assert.ok(s.players[1].hand.some(x=>x.id===c.id));
  s=fx('huang');s.players[0].hp=6;s.players[1].equips.armor={id:'vest',kind:'vest',suit:'heart',rank:1};s=settle({...s,phase:'resolving',pending:{type:'sha',source:0,target:1,dmg:1,black:true}});assert.equal(s.players[1].hp,4);
});
test('妄为：群攻无人可响应、决斗对方不能出杀、第三方不能无懈黄金荣',()=>{
  let s=fx('huang');s.players[0].hp=6;for(let i=1;i<5;i++)give(s,i,'sha');s=settle(play(s,0,'nanman'));assert.deepEqual(s.players.slice(1).map(p=>p.hp),[3,3,3,3]);assert.ok(s.players.slice(1).every(p=>p.hand.length===1));
  s=fx('huang');s.players[0].hp=6;give(s,1,'sha');s=settle(play(s,0,'juedou',1));assert.equal(s.players[1].hp,3);assert.equal(s.players[1].hand.length,1);
  give(s,2,'wuxie');assert.equal(wuxieCard(s,2,{pd:{type:'duel',source:0,target:1,cur:1},kind:'juedou',source:0,target:1,chain:0,queue:[2],tableSeq:null}),undefined);
});
test('赎路：严格小于才可发动；等于/更高/非司令不合法',()=>{
  let s=fx('huang');s.players[0].role='commander';s.players[1].role='staff';s.turn=1;s.players[0].hp=6;
  assert.deepEqual(shuluTargets(s,1),[0]);s=step(s,{type:'SHULU',playerId:1,target:0});assert.deepEqual([s.players[0].hp,s.players[0].armorPoints,s.players[0].hand.length],[5,1,1]);assert.deepEqual(shuluTargets(s,1),[]);
  s.players[1].shuluUsed=false;for(const hp of [5,6]){s.players[1].hp=hp;assert.deepEqual(shuluTargets(s,1),[]);assert.equal(step(s,{type:'SHULU',playerId:1,target:0}),s);}
  s.players[0].hp=1;s.players[1].hp=1;assert.deepEqual(shuluTargets(s,1),[]);
});

mkdirSync('output/checks/balance-2026-11-03',{recursive:true});writeFileSync(`output/checks/balance-2026-11-03/${character??'report'}.json`,JSON.stringify({passed},null,2));console.log(`${passed.length} 项通过`);

}
