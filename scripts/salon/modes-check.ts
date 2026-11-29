import assert from 'node:assert/strict';
import {simulationActions,simulationReducer,physicalZones} from './mixed-sim-policy';
import {writeFileSync} from 'node:fs';
import {createDraft,draftCandidates,draftConfig,allied,modePool,MODE_ROSTER_VERSION} from '../../src/salon/game/modes';
import {createGame,reducer,cardUsability,legalTargets,distance,shaLimit,aiDecide} from '../../src/salon/game/reducer';
import { buildDeck, buildAnshaCards } from '../../src/salon/game/cards';
import type {Card,CardKind,GameState,Mode} from '../../src/salon/game/types';
const passed:string[]=[];
function test(name:string,fn:()=>void){fn();passed.push(name);console.log('✓ '+name);}
const blank=(mode:'team4'|'landlord3',humanSeat=1)=>{
 const s=createGame({mode,seed:172,chars:(mode==='team4'?['du','huang','zhang','hudie']:['du','huang','zhang']),humanSeat});
 s.players=s.players.map(p=>({...p,hand:[],equips:{},isHuman:false,hp:4,maxHp:4}));
 Object.assign(s,{deck:[...buildDeck('junzheng'),...buildAnshaCards(0)],discard:[],table:[],turn:s.firstTurn,phase:'play',pending:null,effectQueue:[],dying:null,skillPrompt:null,shaUsed:false,shaTimes:0});return s;
};
function give(s:GameState,pid:number,kind:CardKind):Card{const c=s.deck.find(c=>c.kind===kind)!;assert.ok(c);s.deck=s.deck.filter(x=>x.id!==c.id);s.players[pid].hand.push(c);return c;}
function settle(s:GameState){for(let i=0;i<100&&s.phase==='resolving';i++)s=reducer(s,{type:'RESOLVE'});return s;}
function strike(s:GameState,target:number,source=s.turn){s.players[source].charId='daili';s.turn=source;const c=give(s,source,'ansha');return settle(reducer(s,{type:'AI_PLAY',playerId:source,cardId:c.id,target}));}
function clear(s:GameState){s.players=s.players.map(p=>({...p,hand:[]}));return s;}
test('刷牌只更换基础起手，五次封顶，保留后各开局技能只结算一次',()=>{
 const config={mode:'team4' as const,seed:97,chars:['caiyp','du','songml','daili'],humanSeat:4};
 const opening=createGame({...config,openingMulligan:true});
 const unchanged=reducer(opening,{type:'MULLIGAN_KEEP'}), original=createGame(config);
 assert.deepEqual(unchanged.players,original.players);
 assert.deepEqual(unchanged.deck,original.deck);
 let s=opening;
 for(let i=0;i<5;i++){
  const old=s.players[0].hand.map(c=>c.id);
  s=reducer(s,{type:'MULLIGAN_REDRAW'});
  const cards=[...s.deck,...s.players.flatMap(p=>p.hand)];
  assert.equal(s.mulligan?.used,i+1);
  assert.equal(s.players[0].hand.length,5);
  assert(s.players[0].hand.every(c=>!old.includes(c.id)));
  assert.equal(new Set(cards.map(c=>c.id)).size,104);
  assert(!cards.some(c=>c.id.startsWith('anliu-')));
  assert(!s.skillPrompt&&!s.caiGains?.length);
  assert.equal(s.players[2].hand.length,4);
 }
 assert.equal(reducer(s,{type:'MULLIGAN_REDRAW'}),s);
 s=reducer(s,{type:'MULLIGAN_KEEP'});
 assert.equal(s.players[2].hand.length,6);
 assert.equal(s.log.filter(l=>l.text.includes('发动【暗流】')).length,1);
 assert.equal([...s.deck,...s.players.flatMap(p=>p.hand)].filter(c=>c.id.startsWith('anliu-')).length,3);
 assert.equal(reducer(s,{type:'MULLIGAN_KEEP'}),s);
});
test('轮换屏幕位置保持逻辑座次、一四/二三同队',()=>{for(let seat=1;seat<=4;seat++){const s=blank('team4',seat);assert.equal(s.players[0].logicalSeat,seat);assert.equal(s.players[s.turn].logicalSeat,1);assert.equal(s.players.filter(p=>p.team==='alpha').map(p=>p.logicalSeat).sort().join(','),'1,4');assert.ok(s.players.every(p=>!p.role));assert.equal(distance(s,0,2),2);}});
test('起手补偿叠加丽质；一号首次少一张且后续正常',()=>{let s=createGame({mode:'team4',seed:97,chars:['songml','du','huang','zhang'],humanSeat:1});assert.equal(s.players[0].hand.length,7);assert.equal(s.players[3].hand.length,5);assert.equal(s.players[1].hand.length,4);s.players.forEach(p=>p.isHuman=false);s=clear(s);for(let i=0;i<4;i++)s=reducer(clear(s),{type:'END_TURN'});assert.equal(s.players[0].hand.length,2);assert.equal(s.players[0].normalDraws,2);assert.equal(s.round,2);});
test('一号阵亡后轮次继续，毁堤在下一轮和再下一轮触发',()=>{let s=blank('team4',2);const first=s.firstTurn;s.players[first].alive=false;s.players[first].hp=0;s.turn=0;s.roundQueue=s.players.filter(p=>p.alive).sort((a,b)=>a.logicalSeat!-b.logicalSeat!).map(p=>p.id);s.huidi={source:0,floodRound:2,aftermathRound:3};for(let i=0;i<3;i++)s=reducer(clear(s),{type:'END_TURN'});assert.equal(s.round,2);assert.ok(s.players.filter(p=>p.alive&&p.id!==0).every(p=>p.chongyan));for(let i=0;i<3;i++)s=reducer(clear(s),{type:'END_TURN'});assert.equal(s.round,3);assert.ok(s.players.filter(p=>p.alive).every(p=>p.yuhuo&&!p.chongyan));});
test('队友阵亡补偿一次；无身份击杀奖励；阵亡本人继续观战',()=>{let s=blank('team4');s.players[0].hp=1;s=strike(s,0,1);assert.equal(s.phase,'play');assert.equal(s.players[0].alive,false);assert.equal(s.players[3].hand.length,1);assert.equal(s.players[1].hand.length,0);const n=s.players[3].hand.length;s=reducer(s,{type:'RESOLVE'});assert.equal(s.players[3].hand.length,n);assert.equal(s.log.filter(l=>l.text.includes('模式补偿')).length,1);});
test('濒死求桃救回不触发阵亡补偿；电脑优先救队友',()=>{let s=blank('team4');s.players[0].hp=1;give(s,3,'tao');s=strike(s,0,1);assert.equal(s.players[0].alive,true);assert.equal(s.players[0].hp,1);assert.equal(s.log.filter(l=>l.text.includes('模式补偿')).length,0);});
test('甲队全灭后乙队获胜，包含乙队阵亡成员；末击停止结算',()=>{let s=blank('team4');s.players[1].alive=false;s.players[1].hp=0;s.players[0].alive=false;s.players[0].hp=0;s.players[3].hp=1;s=strike(s,3,2);assert.equal(s.phase,'over');assert.equal(s.result?.title,'乙队获胜');assert.deepEqual(s.result?.winners,[1,2]);assert.equal(s.log.filter(l=>l.text.includes('模式补偿')).length,0);assert.deepEqual(s.effectQueue,[]);});
test('地主低初始体力 +1/+1，丽质与起手、跋扈分别结算',()=>{const s=createGame({mode:'landlord3',seed:1,chars:['songml','daili','luxun'],humanSeat:1});assert.equal(s.players[0].hp,3);assert.equal(s.players[0].maxHp,4);assert.equal(s.players[0].hand.length,9);assert.equal(s.log.filter(l=>l.text.includes('【跋扈】')).length,1);assert.equal(s.log.filter(l=>l.text.includes('摸牌阶段摸 2')).length,1);assert.equal(s.players[0].role,null);});
test('跋扈准备摸牌不被余祸减半，正常摸牌减半且不重复',()=>{let s=blank('landlord3');s.players[0].yuhuo=true;for(let i=0;i<3;i++)s=reducer(clear(s),{type:'END_TURN'});assert.equal(s.players[0].hand.length,2);assert.ok(s.log.some(l=>l.text.includes('摸牌阶段摸 1')));});
test('地主普通杀两次；乱权相加；汤普森及解锁后的基本类免次数',()=>{const s=blank('landlord3'),c=give(s,0,'sha');assert.equal(shaLimit(s),2);s.shaUsed=true;s.shaTimes=1;assert.equal(cardUsability(s,0,c).ok,true);s.shaTimes=2;assert.equal(cardUsability(s,0,c).ok,false);s.players[0].lp={awakened:true,luanquan:true,xigu:false,weian:1,weianLost:false};assert.equal(shaLimit(s),3);assert.equal(cardUsability(s,0,c).ok,true);s.shaTimes=3;assert.equal(cardUsability(s,0,c).ok,false);s.players[0].equips.weapon={id:'fixture-tommy',kind:'tommy',rank:1,suit:'club'};assert.equal(cardUsability(s,0,c).ok,true);s.players[0].equips={};s.players[0].charId='luxun';assert.equal(cardUsability(s,0,{...c,virtual:true}).ok,false);s.players[0].hengmeiUnlimitedTypes=['基本牌'];assert.equal(cardUsability(s,0,{...c,virtual:true}).ok,true);});
test('地主击杀首名农民后继续，仅另一农民摸一张',()=>{let s=blank('landlord3');s.players[1].hp=1;s=strike(s,1);assert.equal(s.result,null);assert.equal(s.players[2].hand.length,1);assert.equal(s.players[0].hand.length,0);});
test('地主击杀两农民后获胜，末击无补偿',()=>{let s=blank('landlord3');s.players[1].alive=false;s.players[1].hp=0;s.players[2].hp=1;s=strike(s,2);assert.equal(s.result?.title,'地主获胜');assert.deepEqual(s.result?.winners,[0]);assert.equal(s.log.filter(l=>l.text.includes('模式补偿')).length,0);});
test('农民击败地主后整队胜利，包含阵亡农民',()=>{let s=blank('landlord3');s.players[1].alive=false;s.players[0].hp=1;s=strike(s,0,2);assert.equal(s.result?.title,'农民获胜');assert.deepEqual(s.result?.winners,[1,2]);});
test('群攻波及队友；合法目标、距离不按队伍筛除；盟不改变队伍',()=>{let s=blank('team4');s.players.forEach(p=>p.meng=true);assert.equal(allied(s,0,1),false);assert.equal(allied(s,0,3),true);assert.ok(legalTargets(s,0,{id:'a',kind:'sha',rank:1,suit:'heart'}).includes(3));const c=give(s,0,'nanman');s=settle(reducer(s,{type:'AI_PLAY',playerId:0,cardId:c.id}));assert.deepEqual(s.players.map(p=>p.hp),[4,3,3,3]);});
test('电脑只主动攻击敌队；农民不默认看见队友手牌',()=>{const s=blank('team4');s.players[0].skillsDisabled=true;give(s,0,'sha');const a=aiDecide(s);assert.equal(a?.type,'AI_PLAY');if(a?.type==='AI_PLAY')assert.equal(allied(s,0,a.target!),false);});
test('两模式选将 100 种种子；候选与出战不重复，轮换身份有效',()=>{for(const mode of ['team4','landlord3'] as const)for(let seed=1;seed<=100;seed++){const plan=createDraft(mode,seed,'farmer'),picks:Record<number,string>={};if(mode==='landlord3')assert.ok(plan.humanSeat>1);for(const seat of plan.order){const opts=draftCandidates(plan,picks,seat);assert.ok(opts.length);if(mode==='landlord3'&&seat===3)assert.ok(!opts.some(id=>draftCandidates(plan,picks,2).includes(id)));picks[seat]=opts[0];}const cfg=draftConfig(plan,picks);assert.equal(new Set(cfg.chars).size,cfg.chars.length);assert.equal(cfg.chars[0],picks[plan.humanSeat]);}});
test('小将池公平降级，三位可开地主，少于最低人数报错',()=>{const plan=createDraft('landlord3',3,'random',modePool().slice(0,3)),picks={1:plan.pool[0]};assert.equal(draftCandidates(plan,picks,2).length,1);assert.equal(draftCandidates(plan,picks,3).length,1);assert.throws(()=>createDraft('team4',1,'random',modePool().slice(0,3)));});
const games:{mode:Mode;seed:number;chars:string[];steps:number;result:string}[]=[];
for(const mode of ['team4','landlord3'] as const)for(let seed=1;seed<=100;seed++){
 const plan=createDraft(mode,seed),picks:Record<number,string>={};for(const seat of plan.order){const options=draftCandidates(plan,picks,seat);picks[seat]=options[(seed+seat)%options.length];}
 const config=draftConfig(plan,picks);let s=createGame(config);s.players.forEach(p=>p.isHuman=false);let steps=0;
 const baseline=physicalZones(s).map(z=>z.card.id).sort();
 const verify=(action:string)=>{const ids=physicalZones(s).map(z=>z.card.id);assert.equal(ids.length,new Set(ids).size,mode+' '+seed+' duplicate '+action);assert.deepEqual([...ids].sort(),baseline,mode+' '+seed+' conservation '+action);};
 assert.deepEqual(baseline,[...buildDeck('junzheng'),...config.chars.flatMap((id,pid)=>id==='daili'?buildAnshaCards(pid):[])].map(c=>c.id).sort(),mode+' '+seed+' initial deck completeness');verify('initial');
 for(;steps<7000&&s.phase!=='over';steps++){
  const actions=simulationActions(s);assert.ok(actions.length,mode+' '+seed+' stalled '+s.phase+' '+s.skillPrompt?.type);
  for(const a of actions){const next=simulationReducer(s,a);assert.notEqual(next,s,mode+' '+seed+' no progress '+a.type+' '+s.phase);s=next;verify(a.type);if(s.phase==='over')break;}
 }
 assert.equal(s.phase,'over',mode+' '+seed+' timeout');games.push({mode,seed,chars:config.chars,steps,result:s.result!.title});
}
writeFileSync('output/checks/modes-rule-report.json',JSON.stringify({passed,games,rosterVersion:MODE_ROSTER_VERSION,roster:modePool()},null,2));console.log(JSON.stringify({passed:passed.length,games:games.length,xujiayinGames:games.filter(g=>g.chars.includes('xujiayin')).length,rosterVersion:MODE_ROSTER_VERSION}));
