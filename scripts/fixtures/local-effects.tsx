import {createRoot} from 'react-dom/client';
import {GameScreen} from '../../src/ui/GameScreen';
import {prepareLocalEngine} from '../../src/local-engine/client';
import {createGame,reducer} from '../../src/local-engine/adapter';
import type {CardKind,GameConfig,GameState} from '../../src/game/types';
import '../../src/styles/tokens.css';
import '../../src/styles/app.css';
import '../../src/styles/card.css';
import '../../src/styles/screens.css';
import '../../src/styles/skills.css';
import '../../src/styles/combat-polish.css';
import '../../src/styles/seat-v2.css';
import '../../src/styles/song-skills.css';
import '../../src/styles/target-card-picker.css';
import '../../src/styles/mobile.css';

// This development-only fixture exercises the real Go reducer and GameScreen.
// Seed one previous hit, then let actual UI clicks pass through the normal bridge.
const config:GameConfig={mode:'team4',seed:123,chars:['lanping','daili','wangjw','songml'],skillDemo:true};
await prepareLocalEngine();
let initial=createGame(config);
initial.players=initial.players.map(p=>({...p,hp:4,maxHp:4,hand:[],equips:{}}));
Object.assign(initial,{turn:1,phase:'play',pending:null,effectQueue:[],skillPrompt:null,dying:null,ask:null});
function deal(state:GameState,pid:number,kind:CardKind){
 const card=state.deck.find(c=>c.kind===kind);if(!card)throw new Error(`Missing fixture card ${kind}`);
 state.deck=state.deck.filter(c=>c.id!==card.id);state.players[pid].hand.push(card);return card;
}
const attack=deal(initial,1,'ansha');
initial=reducer(initial,{type:'AI_PLAY',playerId:1,cardId:attack.id,targets:[2]});
for(let i=0;i<20&&initial.phase==='resolving';i++)initial=reducer(initial,{type:'RESOLVE'});
if(initial.hurt?.playerId!==2||initial.players[2].hp!==3)throw new Error('Fixture must contain one committed hit on Wang Jingwei');
Object.assign(initial,{turn:0,phase:'play',pending:null,effectQueue:[],skillPrompt:null,dying:null,ask:null});
deal(initial,0,'chai');deal(initial,0,'sha');deal(initial,1,'tao');
const weapon=deal(initial,0,'mauser');initial.players[0].hand=initial.players[0].hand.filter(c=>c!==weapon);initial.players[0].equips.weapon=weapon;

const host=globalThis as typeof globalThis&{__mrsLocalEngineCall:(request:string)=>string;localEffectsFixture:{snapshot:()=>GameState;references:()=>Record<string,boolean>}};
const forward=host.__mrsLocalEngineCall;
let current=initial;
host.__mrsLocalEngineCall=request=>{
 const method=(JSON.parse(request) as {method:string}).method;
 const response=method==='createGame'?JSON.stringify({value:initial}):forward(request);
 if(method==='createGame'||method==='reducer')current=(JSON.parse(response) as {value:GameState}).value;
 return response;
};
host.localEffectsFixture={snapshot:()=>structuredClone(current),references:()=>{
 const selected=reducer(initial,{type:'SELECT_CARD',cardId:initial.players[0].hand.find(c=>c.kind==='chai')!.id});
 const targeted=reducer(selected,{type:'TOGGLE_TARGET',playerId:1});
 return {changedRoot:targeted!==selected,hurt:targeted.hurt===selected.hurt,aim:targeted.aim===selected.aim,log:targeted.log===selected.log,players:targeted.players===selected.players};
}};
createRoot(document.getElementById('fixture-root')!).render(<GameScreen config={config} reduced={false} setReducedPref={()=>{}} onRestart={()=>{}} onMenu={()=>{}}/>);
