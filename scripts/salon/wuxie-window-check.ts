import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {createGame,reducer as raw,type Action} from '../../src/salon/game/reducer';
import {buildDeck} from '../../src/salon/game/cards';
import {physicalZones} from './mixed-sim-policy';
import type {Card,CardKind,GameState} from '../../src/salon/game/types';

const dir='output/checks/wuxie-window-2026-10-31';mkdirSync(dir,{recursive:true});
const passed:string[]=[],failed:any[]=[],events:any[]=[];
function snap(s:GameState){return {phase:s.phase,turn:s.turn,pending:s.pending,prompt:s.skillPrompt,wuxie:s.wuxie,hp:s.players.map(p=>p.hp),hands:s.players.map(p=>p.hand.map(c=>({id:c.id,kind:c.kind}))),table:s.table.map(t=>({id:t.card.id,kind:t.card.kind,from:t.from,cancelled:t.cancelled,note:t.note})),used:s.stats?.cards,logs:s.log.slice(-5)};}
function verify(s:GameState){const zones=physicalZones(s),ids=zones.map(x=>x.card.id);assert.equal(ids.length,new Set(ids).size,'duplicate physical card');assert.deepEqual(ids.sort(),buildDeck('junzheng').map(c=>c.id).sort(),'all 105 physical cards conserved');}
function step(s:GameState,a:Action){const n=raw(s,a);verify(n);events.push({action:a,before:snap(s),after:snap(n)});return n;}
function test(name:string,fn:()=>void){try{fn();passed.push(name);console.log('✓ '+name);}catch(e){failed.push({name,error:String(e),stack:(e as Error).stack});console.log('✗ '+name+' '+e);}}
function fixture(source=0):GameState {
 const s=createGame({mode:'identity5',seed:1031,chars:['du','hudie','ruan','zhou','zhang'],roles:['commander','staff','rebel','rebel','agent']});
 s.players=s.players.map((p,i)=>({...p,hand:[],buildings:[],equips:{},hp:6,maxHp:6,armorPoints:0,isHuman:i===0,meng:false,skillsDisabled:false}));
 return {...s,deck:buildDeck('junzheng'),discard:[],table:[],turn:source,phase:'play',pending:null,effectQueue:[],skillPrompt:null,dying:null,ask:null,wuxie:null,damageContext:null,xuPrepareReturn:null,selectedCardId:null,selectedTargets:[],inkDeclare:null,inkCommit:null,cardMoves:[],cardMoveSeq:0,stats:undefined,log:[],logSeq:0,seq:0};
}
function give(s:GameState,pid:number,kind:CardKind):Card{const c=s.deck.find(c=>c.kind===kind);assert.ok(c,'fixture needs '+kind);s.deck=s.deck.filter(x=>x.id!==c.id);s.players[pid].hand.push(c);return c;}
/** 所有待测pending必须由正式出牌生成，禁止在fixture内拼造无懈窗口。 */
function useTrick(s:GameState,source:number,c:Card,target?:number){
 assert.equal(s.pending,null);s={...s,turn:source};
 if(source===0){s=step(s,{type:'SELECT_CARD',cardId:c.id});if(target!==undefined)s=step(s,{type:'TOGGLE_TARGET',playerId:target});s=step(s,{type:'PLAY'});}
 else s=step(s,{type:'AI_PLAY',playerId:source,cardId:c.id,target});
 assert.equal(s.phase,'resolving','real card must reach resolve phase');assert.ok(s.pending,'real card generated pending');assert.ok(s.table.some(t=>t.card.id===c.id));return s;
}
function settle(s:GameState){for(let i=0;i<80&&s.phase==='resolving';i++)s=step(s,{type:'RESOLVE'});return s;}
function pass(s:GameState){assert.equal(s.phase,'skill');assert.equal(s.skillPrompt?.type,'wuxie');return step(s,{type:'WUXIE',use:false});}
function negate(s:GameState,c:Card){assert.equal(s.phase,'skill');assert.equal(s.skillPrompt?.type,'wuxie');return step(s,{type:'WUXIE',use:true,cardId:c.id,method:'normal'});}
function finish(s:GameState){for(let i=0;i<100;i++){if(s.phase==='resolving'){s=step(s,{type:'RESOLVE'});continue;}if(s.phase==='skill'&&s.skillPrompt?.type==='wuxie'){s=pass(s);continue;}if(s.phase==='respond'){s=step(s,{type:'GIVE_UP'});continue;}return s;}throw Error('window did not complete');}

test('W1 本人决斗使用者可以首轮无懈自己的决斗，目标不扣血',()=>{
 let s=fixture();const c=give(s,0,'juedou'),wx=give(s,0,'wuxie');s=settle(useTrick(s,0,c,2));assert.equal(s.skillPrompt?.type,'wuxie');assert.equal(s.skillPrompt?.source,0);assert.equal(s.wuxie?.target,2);s=finish(negate(s,wx));assert.deepEqual(s.players.map(p=>p.hp),[6,6,6,6,6]);assert.equal(s.table.find(t=>t.card.id===c.id)?.cancelled,true);assert.equal(s.pending,null);
});
test('W2 本人作为决斗目标可无懈，真实NPC出牌生成窗口',()=>{
 let s=fixture(2);const c=give(s,2,'juedou'),wx=give(s,0,'wuxie');s=settle(useTrick(s,2,c,0));assert.equal(s.skillPrompt?.type,'wuxie');assert.equal(s.wuxie?.target,0);s=finish(negate(s,wx));assert.equal(s.players[0].hp,6);assert.equal(s.pending,null);
});
test('W3 本人第三方可无懈对座之间决斗，两种座次方向都询问本人',()=>{
 for(const [source,target]of [[1,3],[3,1]]as const){let s=fixture(source);const c=give(s,source,'juedou'),wx=give(s,0,'wuxie');s=settle(useTrick(s,source,c,target));assert.equal(s.skillPrompt?.type,'wuxie');assert.equal(s.skillPrompt?.source,0);assert.equal(s.wuxie?.source,source);assert.equal(s.wuxie?.target,target);s=finish(negate(s,wx));assert.equal(s.players[target].hp,6);assert.equal(s.table.find(t=>t.card.id===c.id)?.cancelled,true);}
});
test('W4 决斗首轮放弃无懈后正常决斗，旧确认不再消费已结束窗口',()=>{
 let s=fixture(2);const c=give(s,2,'juedou'),wx=give(s,0,'wuxie');s=settle(useTrick(s,2,c,0));s=finish(pass(s));assert.equal(s.players[0].hp,5);assert.ok(s.players[0].hand.some(x=>x.id===wx.id));const before=snap(s);s=step(s,{type:'WUXIE',use:true,cardId:wx.id,method:'normal'});assert.deepEqual(snap(s),before);
});
test('W5 本人自己放两类群攻，先放弃第一目标，再无懈第二目标，其他人各结算一次',()=>{
 for(const kind of ['nanman','wanjian']as const){let s=fixture();const c=give(s,0,kind),wx=give(s,0,'wuxie');s=settle(useTrick(s,0,c));assert.equal(s.skillPrompt?.type,'wuxie');assert.equal(s.wuxie?.target,1);s=settle(pass(s));assert.equal(s.players[1].hp,5);assert.equal(s.skillPrompt?.type,'wuxie');assert.equal(s.wuxie?.target,2);s=finish(negate(s,wx));assert.deepEqual(s.players.map(p=>p.hp),[6,5,6,5,5]);assert.equal(s.pending,null);assert.equal(s.wuxie,null);assert.ok(!s.table.find(t=>t.card.id===c.id)?.cancelled);assert.equal(s.stats?.dmg[0],3);}
});
test('W6 第三方本人保护群攻后续他人，跳过前目标后仍能无懈指定的那一份效果',()=>{
 for(const kind of ['nanman','wanjian']as const){let s=fixture(1);const c=give(s,1,kind),wx=give(s,0,'wuxie');s=settle(useTrick(s,1,c));assert.equal(s.wuxie?.target,2);s=settle(pass(s));assert.equal(s.players[2].hp,5);assert.equal(s.wuxie?.target,3);s=finish(negate(s,wx));assert.deepEqual(s.players.map(p=>p.hp),[5,6,5,6,5]);assert.equal(s.pending,null);assert.ok(!s.table.find(t=>t.card.id===c.id)?.cancelled);}
});
test('W7 群攻同一个无懈持有者可依次放弃，最后保护自己而不重算已伤目标',()=>{
 let s=fixture(1);const c=give(s,1,'nanman'),wx=give(s,0,'wuxie');s=settle(useTrick(s,1,c));for(const target of [2,3,4]){assert.equal(s.wuxie?.target,target);s=settle(pass(s));}assert.equal(s.wuxie?.target,0);s=finish(negate(s,wx));assert.deepEqual(s.players.map(p=>p.hp),[6,6,5,5,5]);assert.equal(s.pending,null);
});
test('W8 无懈及反无懈两层：第三方先抵消决斗，原使用者反无懈后只结算原伤害一次',()=>{
 let s=fixture();const c=give(s,0,'juedou'),own=give(s,0,'wuxie'),third=give(s,3,'wuxie');s.players[3].isHuman=true;s=settle(useTrick(s,0,c,2));
 // 首轮包括使用者本人；其保留无懈，等第三方先发动后再反无懈。
 assert.equal(s.wuxie?.chain,0);assert.equal(s.skillPrompt?.source,0);s=settle(pass(s));assert.equal(s.skillPrompt?.source,3);s=settle(negate(s,third));assert.equal(s.wuxie?.chain,1);assert.equal(s.skillPrompt?.source,0);s=finish(negate(s,own));assert.equal(s.players[2].hp,5);assert.equal(s.stats?.dmg[0],1);assert.equal(s.table.find(t=>t.card.id===c.id)?.cancelled,undefined);assert.equal(s.table.filter(t=>t.card.kind==='wuxie').length,2);
});
test('W9 三层反无懈奇数层仍抵消，并且每张实体无懈只消费一次',()=>{
 let s=fixture();const c=give(s,0,'juedou'),own=give(s,0,'wuxie'),a=give(s,3,'wuxie'),b=give(s,3,'wuxie');s.players[3].isHuman=true;s=settle(useTrick(s,0,c,2));assert.equal(s.skillPrompt?.source,0);s=settle(pass(s));s=settle(negate(s,a));s=settle(negate(s,own));assert.equal(s.wuxie?.chain,2);assert.equal(s.skillPrompt?.source,3);s=finish(negate(s,b));assert.equal(s.players[2].hp,6);assert.equal(s.table.filter(t=>t.card.kind==='wuxie').length,3);assert.equal(s.table.find(t=>t.card.id===c.id)?.cancelled,true);const n=s.table.length;s=step(s,{type:'WUXIE',use:true,cardId:b.id,method:'normal'});assert.equal(s.table.length,n);
});
test('W10 没有无懈资源时直接结算，无额外询问；对座决斗合法不受距离限制',()=>{
 let s=fixture();const c=give(s,0,'juedou');s=finish(useTrick(s,0,c,2));assert.equal(s.players[2].hp,5);assert.equal(s.wuxie,null);assert.equal(s.phase,'play');
});
test('W11 本人无中生有也有使用者首轮无懈入口，抵消后不摸基础两张',()=>{
 let s=fixture();const c=give(s,0,'wuzhong'),wx=give(s,0,'wuxie');const deck=s.deck.length;s=settle(useTrick(s,0,c));assert.equal(s.skillPrompt?.type,'wuxie');assert.equal(s.skillPrompt?.source,0);assert.equal(s.wuxie?.target,0);s=finish(negate(s,wx));assert.equal(s.deck.length,deck);assert.equal(s.players[0].hand.length,0);assert.equal(s.table.find(t=>t.card.id===c.id)?.cancelled,true);
});
test('W12 本人拆桥/顺手也可无懈自己的锦囊，抵消后不进入选牌区、不移动目标牌',()=>{
 for(const kind of ['chai','shun']as const){let s=fixture();const c=give(s,0,kind),wx=give(s,0,'wuxie'),victim=give(s,1,'shan');s=settle(useTrick(s,0,c,1));assert.equal(s.skillPrompt?.type,'wuxie');assert.equal(s.wuxie?.target,1);s=finish(negate(s,wx));assert.equal(s.takeRequest,null);assert.ok(s.players[1].hand.some(x=>x.id===victim.id));assert.ok(!s.players[0].hand.some(x=>x.id===victim.id));assert.equal(s.table.find(t=>t.card.id===c.id)?.cancelled,true);}
});
test('W13 非本人受控目标持有无懈时使用正确asker，不能误消费HUMAN手牌',()=>{
 let s=fixture();const c=give(s,0,'juedou'),wx=give(s,1,'wuxie');s.players[1].isHuman=true;s=settle(useTrick(s,0,c,1));assert.equal(s.skillPrompt?.source,1);s=finish(negate(s,wx));assert.equal(s.players[1].hp,6);assert.equal(s.players[1].hand.length,0);assert.equal(s.stats?.cards[1],1);assert.equal(s.stats?.cards[0],1);
});
test('W14 群攻单目标反无懈恢复该目标效果，其他目标各承受一次，群攻不整张作废',()=>{
 let s=fixture();const c=give(s,0,'nanman'),own=give(s,0,'wuxie'),third=give(s,3,'wuxie');s.players[3].isHuman=true;s=settle(useTrick(s,0,c));assert.equal(s.wuxie?.target,1);assert.equal(s.skillPrompt?.source,0);s=settle(pass(s));assert.equal(s.skillPrompt?.source,3);s=negate(s,third);s.players[3].isHuman=false;s=settle(s);assert.equal(s.wuxie?.chain,1);assert.equal(s.skillPrompt?.source,0);s=finish(negate(s,own));assert.deepEqual(s.players.map(p=>p.hp),[6,5,5,5,5]);assert.equal(s.stats?.dmg[0],4);assert.ok(!s.table.find(t=>t.card.id===c.id)?.cancelled);assert.equal(s.pending,null);
});

writeFileSync(`${dir}/wuxie-window-report.json`,JSON.stringify({passed,failed,events},null,2));console.log(JSON.stringify({passed:passed.length,failed:failed.length,failures:failed.map(x=>({name:x.name,error:x.error}))},null,2));if(failed.length)process.exitCode=1;
