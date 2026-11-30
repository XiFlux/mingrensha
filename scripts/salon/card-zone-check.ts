import assert from 'node:assert/strict';
import {createGame,reducer,DAILI_DEMO_CONFIG,takeView,type Action} from '../../src/salon/game/reducer';
import {playerView} from '../../src/salon/online/engine';
import {transferPresentation} from '../../src/salon/game/cardMoves';
import type {GameState,CardKind,CardMove,TakeArea} from '../../src/salon/game/types';
import {writeFileSync,mkdirSync} from 'node:fs';
const results:string[]=[];
function test(name:string,fn:()=>void){fn();results.push(name);console.log('✓ '+name);}
function fixture(){const s=createGame(DAILI_DEMO_CONFIG);// 牌区检查不涉及无懈：移出牌堆，避免目标随机拿到无懈抵消顺手/拆桥
 s.deck=[...s.deck,...s.players.flatMap(p=>p.hand)].filter(c=>c.kind!=='wuxie');s.players=s.players.map(p=>({...p,hand:[],equips:{}}));return {...s,turn:0,phase:'play',pending:null,effectQueue:[],skillPrompt:null,table:[],discard:[],cardMoves:[],cardMoveSeq:0,takeRequest:null,takeSeq:0,shaUsed:false} as GameState;}
function deal(s:GameState,pid:number,kind?:CardKind){const i=kind?s.deck.findIndex(c=>c.kind===kind):0;assert.ok(i>=0);const c=s.deck.splice(i,1)[0];s.players[pid].hand.push(c);return c;}
function settle(s:GameState){for(let i=0;i<30&&s.phase==='resolving';i++)s=reducer(s,{type:'RESOLVE'});return s;}
function begin(s:GameState,mode:'chai'|'shun',source=0,target=1){const c=deal(s,source,mode);s.turn=source;return settle(reducer(s,{type:'AI_PLAY',playerId:source,cardId:c.id,target}));}
function pick(s:GameState,area:TakeArea='hand',slot=0){return reducer(s,{type:'PICK_CARD',requestId:s.takeRequest!.id,revision:s.takeRequest!.revision,area,slot});}
function physical(s:GameState){return [...s.deck,...s.discard,...s.table.map(x=>x.card),...s.players.flatMap(p=>[...p.hand,...Object.values(p.equips),...(p.jian??[])])].filter(c=>c&&!c.virtual).map(c=>c!.id).sort();}
function viewSafe(s:GameState){const v=takeView(s)!;const json=JSON.stringify(v);for(const c of s.players[1].hand.filter(c=>!c.virtual))assert.ok(!json.includes(c.id));return v;}

test('手牌稳定盲序，视图没有真实ID；确认精准处理对应位置、仅一次且牌堆不变',()=>{
 let s=fixture();for(let i=0;i<5;i++)deal(s,1);s.players[1].hand.push({id:'virtual-private',kind:'sha',rank:1,suit:'spade',virtual:true});
 s=begin(s,'shun');assert.equal(s.phase,'pick');const req=s.takeRequest!,expected=req.handIds[2],deck=s.deck.length,ids=physical(s);assert.equal(req.handIds.length,5);assert.equal(viewSafe(s).slots.length,5);
 const firstView=JSON.stringify(takeView(s));for(let i=0;i<5;i++)assert.equal(JSON.stringify(takeView(s)),firstView);
 const action:Action={type:'PICK_CARD',requestId:req.id,revision:req.revision,area:'hand',slot:2};s=reducer(s,action);
 assert.ok(s.players[0].hand.some(c=>c.id===expected));assert.equal(s.players[1].hand.filter(c=>!c.virtual).length,4);assert.equal(s.deck.length,deck);assert.deepEqual(physical(s),ids);const after=s;s=reducer(s,action);assert.equal(s,after);assert.equal(s.cardMoves.length,1);assert.equal(s.cardMoves[0].from.pid,1);assert.equal(s.cardMoves[0].reason,'gain');
});
test('拒绝缺少请求、错请求、错版本、越界和伪造区域；失效槽不偷换其他牌',()=>{
 let s=fixture();for(let i=0;i<3;i++)deal(s,1);s=begin(s,'chai');const r=s.takeRequest!,ids=physical(s);
 const bad:any[]=[{type:'PICK_CARD',area:'hand'},{type:'PICK_CARD',requestId:r.id+1,revision:0,area:'hand',slot:0},{type:'PICK_CARD',requestId:r.id,revision:1,area:'hand',slot:0},{type:'PICK_CARD',requestId:r.id,revision:0,area:'hand',slot:-1},{type:'PICK_CARD',requestId:r.id,revision:0,area:'hand',slot:NaN},{type:'PICK_CARD',requestId:r.id,revision:0,area:'hand',slot:99},{type:'PICK_CARD',requestId:r.id,revision:0,area:'judgement'},{type:'PICK_CARD',requestId:r.id,revision:0,area:'armor'}];
 for(const a of bad)assert.equal(reducer(s,a),s);const gone=r.handIds[1];const card=s.players[1].hand.find(c=>c.id===gone)!;s.players[1].hand=s.players[1].hand.filter(c=>c.id!==gone);s.deck.push(card);const before=s.players[1].hand.length;s=pick(s,'hand',1);assert.equal(s.players[1].hand.length,before);assert.equal(s.cardMoves.length,0);assert.equal(s.takeRequest!.revision,1);assert.ok(!takeView(s)!.slots.includes(1));assert.deepEqual(physical(s),ids);
});
test('公开装备精准弃置/获得，原花色点数标记和实体身份保留；获得不自动装备',()=>{
 for(const mode of ['chai','shun'] as const){let s=fixture();const eq=deal(s,1,'tommy');s.players[1].hand=[];s.players[1].equips.weapon=eq;const own=deal(s,0,'browning');s.players[0].hand=[];s.players[0].equips.weapon=own;eq.ink=true;s=begin(s,mode);const deck=s.deck.length,ids=physical(s);s=pick(s,'weapon');assert.equal(s.players[1].equips.weapon,undefined);assert.equal(s.players[0].equips.weapon?.id,own.id);const c=mode==='shun'?s.players[0].hand.find(c=>c.id===eq.id):s.discard.find(c=>c.id===eq.id);assert.ok(c);assert.equal(c.suit,eq.suit);assert.equal(c.rank,eq.rank);if(mode==='shun')assert.ok(c.ink);assert.equal(s.deck.length,deck);assert.deepEqual(physical(s),ids);assert.equal(s.cardMoves[0].from.area,'weapon');assert.equal(s.cardMoves[0].to.area,mode==='shun'?'hand':'discard');}
});
test('零牌、虚拟牌不入盲抽、只有一张牌仍需确认，失效全空继续结算队列',()=>{
 let s=fixture();deal(s,1);s=begin(s,'chai');assert.equal(s.phase,'pick');assert.equal(s.takeRequest!.handIds.length,1);s=pick(s);assert.equal(s.phase,'play');
 s=fixture();s.players[1].hand.push({id:'v-only',virtual:true,kind:'sha',rank:1,suit:'spade'});s.phase='resolving';s.pending={type:'take',mode:'shun',source:0,target:1};s.effectQueue=[{type:'wuzhong',source:0}];s=reducer(s,{type:'RESOLVE'});assert.equal(s.phase,'resolving');assert.equal(s.pending?.type,'wuzhong');assert.equal(s.takeRequest,null);
 s=fixture();deal(s,1);s=begin(s,'shun');s.deck.push(...s.players[1].hand);s.players[1].hand=[];s=pick(s);assert.equal(s.phase,'play');assert.equal(s.takeRequest,null);
});
test('四种装备槽各自精准转移，装备被替换时刷新请求而非误取新装备，阵亡目标自动跳过',()=>{
 for(const [area,kind] of [['weapon','tommy'],['armor','vest'],['plus','car'],['minus','moto']] as const){
  for(const mode of ['chai','shun'] as const){let s=fixture();const eq=deal(s,1,kind);s.players[1].hand=[];s.players[1].equips[area]=eq;s=begin(s,mode);s=pick(s,area);assert.equal(s.players[1].equips[area],undefined);assert.equal(s.cardMoves[0].from.area,area);assert.equal(s.cardMoves[0].card.id,eq.id);}
 }
 let s=fixture();const eq=deal(s,1,'tommy');s.players[1].hand=[];s.players[1].equips.weapon=eq;s=begin(s,'shun');const replacement=deal(s,1,'browning');s.players[1].hand=[];s.deck.push(eq);s.players[1].equips.weapon=replacement;s=pick(s,'weapon');assert.equal(s.cardMoves.length,0);assert.equal(s.takeRequest!.revision,1);assert.equal(s.players[1].equips.weapon.id,replacement.id);s=pick(s,'weapon');assert.ok(s.players[0].hand.some(c=>c.id===replacement.id));
 s=fixture();deal(s,1);s=begin(s,'chai');s.players[1].alive=false;s=pick(s);assert.equal(s.phase,'play');assert.equal(s.takeRequest,null);
});
test('每个顺序目标建立独立请求，旧确认不能消费新请求',()=>{
 let s=fixture();deal(s,1);deal(s,2);s=begin(s,'chai');const id=s.takeRequest!.id;s.effectQueue=[{type:'take',mode:'shun',source:0,target:2}];s=pick(s);assert.equal(s.phase,'resolving');s=settle(s);assert.equal(s.phase,'pick');assert.ok(s.takeRequest!.id>id);const before=s;assert.equal(reducer(s,{type:'PICK_CARD',requestId:id,revision:0,area:'hand',slot:0}),before);s=pick(s);assert.equal(s.phase,'play');assert.equal(s.cardMoves.length,2);
});
test('电脑共用稳定请求自动处理，隐藏手牌不给无权观看者牌面',()=>{
 let s=fixture();deal(s,2);s=begin(s,'shun',1,2);assert.equal(s.phase,'play');const move=s.cardMoves[0];assert.equal(move.from.pid,2);assert.equal(move.to.pid,1);assert.equal(transferPresentation(move,0,false),'back');assert.equal(transferPresentation(move,1,false),'back');
});
test('危安二级使用独立技能上下文，弃置后原伤害无效且后续队列继续',()=>{
 let s=fixture();s.players[0].charId='lanping';s.players[0].lp={awakened:true,weian:2,weianLost:false,xigu:false,luanquan:false};deal(s,1);s.turn=1;s.phase='respond';s.pending={type:'sha',source:1,target:0,dmg:1,black:false};s.ask={need:'shan',text:'test',weian:2};s.effectQueue=[{type:'wuzhong',source:1}];const hp=s.players[0].hp;s=reducer(s,{type:'WEIAN'});assert.equal(s.takeRequest!.context,'weian');assert.equal(takeView(s)!.context,'weian');s=pick(s);assert.equal(s.players[0].hp,hp);assert.ok(s.players[0].lp!.weianLost);s=settle(s);assert.equal(s.phase,'play');
});
test('真实摸牌事件从牌堆出发，获得与弃置权限区分墨水、普通手牌和公开装备',()=>{
 let s=fixture();const w=deal(s,0,'wuzhong');s=settle(reducer(s,{type:'AI_PLAY',playerId:0,cardId:w.id}));assert.equal(s.cardMoves.length,2);assert.ok(s.cardMoves.every(e=>e.reason==='draw'&&e.from.area==='deck'));
 const gain:CardMove={id:1,reason:'gain',from:{pid:1,area:'hand'},to:{pid:0,area:'hand'},card:{id:'secret',kind:'tao',suit:'heart',rank:9,ink:true}};
 assert.equal(transferPresentation(gain,.5,false),'back');assert.equal(transferPresentation(gain,1,false),'ink');assert.equal(transferPresentation(gain,1,true),'face');assert.equal(transferPresentation({...gain,reason:'discard',to:{area:'discard'}},1,false),'face');assert.equal(transferPresentation({...gain,from:{pid:1,area:'weapon'}},.2,false),'face');assert.equal(transferPresentation({...gain,to:{pid:2,area:'hand'}},1,true),'back');
});
test('锦囊在确认后发出一次公开拟音，旁观者听得见并继续看不到手牌', () => {
 for (const mode of ['chai', 'shun'] as const) {
  let s = fixture();
  const hidden = deal(s, 1);
  s = begin(s, mode);
  assert.ok(!s.boardCues?.some(c => c.kind === 'trick'));
  const requestId = s.takeRequest!.id;
  const nextCueId = (s.boardCues?.at(-1)?.id ?? 0) + 1;
  const action: Action = { type: 'PICK_CARD', requestId, revision: s.takeRequest!.revision, area: 'hand', slot: 0 };
  s = reducer(s, action);
  assert.equal(reducer(s, action), s);
  const observer = playerView(s, 2);
  const cues = observer.boardCues?.filter(c => c.kind === 'trick');
  assert.deepEqual(cues, [{ kind: 'trick', mode, pid: 1, requestId, id: nextCueId }]);
  if (mode === 'shun') assert.ok(!JSON.stringify(observer).includes(hidden.id));
 }
});
mkdirSync('output/checks',{recursive:true});writeFileSync('output/checks/card-zone-report.json',JSON.stringify({passed:results},null,2));
