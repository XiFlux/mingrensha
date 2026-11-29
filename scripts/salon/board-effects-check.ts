import assert from 'node:assert/strict';
import {buildDeck} from '../../src/salon/game/cards';
import {createGame,gainArmor,reducer} from '../../src/salon/game/reducer';
import {playerView} from '../../src/salon/online/engine';
import type {GameState} from '../../src/salon/game/types';

function game(chars:string[]) {
  const s=createGame({mode:'identity5',chars,roles:['commander','rebel','staff','rebel','agent'],seed:72,skillDemo:true});
  s.players=s.players.map(p=>({...p,hp:3,maxHp:4,armorPoints:0,meng:false,hand:[],equips:{},isHuman:p.id===0}));
  Object.assign(s,{turn:0,firstTurn:0,round:1,phase:'play',table:[],discard:[],deck:buildDeck('junzheng'),
    ask:null,pending:null,skillPrompt:null,effectQueue:[],cardMoves:[],cardMoveSeq:0,boardCues:[],log:[],logSeq:0});
  return s;
}
const newest=(s:GameState)=>s.boardCues?.slice(-1)[0];
let s=game(['junpei','du','ruan','zhou','hudie']);
s.deck[55].ink=true;s=reducer(s,{type:'XIONGBO',playerId:0});
assert.equal(s.boardCues?.length,0);
for(let i=1;i<=3;i++){
  s=reducer(s,{type:'END_TURN'});
  assert.deepEqual(newest(s),{id:i,kind:'ink',pid:0});
  assert.equal(s.boardCues?.length,i);
}
s.deck=s.deck.map(c=>({...c,ink:false}));
s=reducer(s,{type:'END_TURN'});assert.equal(newest(s)?.id,4);
assert.deepEqual(playerView(s,3).boardCues,s.boardCues);
s=gainArmor(gainArmor(s,3,0,2),3,2,1);
assert.deepEqual(s.boardCues!.slice(-2).map(e=>[e.id,e.kind,e.pid]),[[5,'armor',0],[6,'armor',2]]);
for(let i=0;i<35;i++) s=gainArmor(s,0,2,1);
assert.equal(s.boardCues!.length,32);assert.equal(newest(s)?.id,41);

s=game(['jiang','du','ruan','zhou','hudie']);s.players[1].chongyan=true;
s.players[1].hand=s.deck.splice(0,5);s.players[1].equips.weapon=s.deck.splice(s.deck.findIndex(c=>c.kind==='tommy'),1)[0];
s=reducer(s,{type:'END_TURN'});
assert.deepEqual(newest(s),{id:1,kind:'flood',pid:1,amount:4});
const moves=s.cardMoves.filter(m=>m.reason==='flood');
assert.equal(moves.filter(m=>m.from.area==='hand').length,3);assert.equal(moves.filter(m=>m.from.area==='weapon').length,1);
assert.ok(moves.every(m=>s.discard.some(c=>c.id===m.card.id)));
assert.deepEqual(playerView(s,3).cardMoves.filter(m=>m.reason==='flood'),moves);
s.players[2].yuhuo=true;s=reducer(s,{type:'END_TURN'});
while(s.phase==='resolving') s=reducer(s,{type:'RESOLVE'});
assert.deepEqual(newest(s),{id:2,kind:'aftermath',pid:2,normal:2,actual:1});

s=game(['songml','du','ruan','zhou','hudie']);s.players[0].hp=2;
const sealed=s.deck.splice(15,1)[0];s.players[1].hand=[sealed];
s=reducer(s,{type:'USE_WANZUN',playerId:0});
assert.deepEqual(newest(s),{id:1,kind:'seal',pid:1});
assert.ok(!JSON.stringify(playerView(s,2)).includes('"'+sealed.id+'"'));
s=game(['wangyq','du','ruan','zhou','hudie']);
const placed=s.deck.splice(0,2);
s.players[0].hand=placed;
const place={type:'AI_ZHIJIAN' as const,playerId:0,target:1,cardIds:placed.map(c=>c.id)};
assert.equal(reducer(s,{...place,target:0}),s);
s=reducer(s,place);
const cue={id:1,kind:'place-jian',source:0,pid:1,amount:2};
assert.deepEqual(newest(s),cue);
assert.equal(reducer(s,place),s);
for(const viewer of [0,1,2]){
  const view=playerView(s,viewer);
  assert.deepEqual(newest(view),cue);
  for(const card of placed) assert.ok(!JSON.stringify(view).includes('"'+card.id+'"'));
}
console.log('PASS · ink, bounded cue history, flood, aftermath, private seals and committed face-down placements');
