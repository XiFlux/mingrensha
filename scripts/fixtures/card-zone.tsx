// 仅供独立浏览器验收，不进入游戏入口或生产构建。
import React, {useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import '@fontsource/noto-serif-sc/600.css';
import '@fontsource/noto-sans-sc/400.css';
import '@fontsource/ma-shan-zheng/400.css';
import {TargetCardPicker} from '../../src/ui/TargetCardPicker';
import type {TakeView} from '../../src/game/reducer';
import type {Card,CardMove,GameState} from '../../src/game/types';
import {CardTransferLayer,captureTransferAnchors,useCardTransfers} from '../../src/ui/CardTransferLayer';
import {screenAnchors} from '../../src/scene/TableScene';
import '../../src/styles/tokens.css';
import '../../src/styles/app.css';
import '../../src/styles/card.css';
import '../../src/styles/combat-polish.css';
import '../../src/styles/seat-v2.css';
import '../../src/styles/target-card-picker.css';
const params=new URLSearchParams(location.search);
const cards=Number(params.get('cards')??4), equip=params.get('equip')==='1';
const view:TakeView={id:1,revision:0,source:0,target:1,mode:params.get('weian')?'chai':'shun',context:params.get('weian')?'weian':undefined,name:'杜月笙',charId:'du',slots:Array.from({length:cards},(_,i)=>i),equipment:[
  {area:'weapon',card:equip?{id:'public-weapon',kind:'mauser',suit:'spade',rank:3}:null},
  {area:'armor',card:params.get('long')?{id:'public-armor',kind:'shinjibag',suit:'club',rank:11}:null},{area:'plus',card:null},{area:'minus',card:null},
]};
let confirmed=0;
function FlightFixture(){
  const [reduced,setReduced]=useState(matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(()=>{const media=matchMedia('(prefers-reduced-motion: reduce)');const cb=()=>setReduced(media.matches);media.addEventListener('change',cb);return()=>media.removeEventListener('change',cb);},[]);
  const [s,setS]=useState(()=>({players:[0,1,2].map(id=>({id,hand:[]})),cardMoves:[],cardMoveSeq:0}) as unknown as GameState);
  const {flights,done}=useCardTransfers(s,reduced);
  screenAnchors.deck={x:innerWidth-100,y:130};screenAnchors.discard={x:innerWidth-100,y:300};
  const go=(amount=1)=>{captureTransferAnchors();setS(old=>{
    const events:CardMove[]=Array.from({length:amount},(_,i)=>({id:old.cardMoveSeq+i+1,reason:'gain',from:{pid:1,area:params.get('public')==='1'?'weapon':'hand'},to:{pid:params.get('ai')==='1'?2:0,area:'hand'},card:{id:`secret-${old.cardMoveSeq+i+1}`,kind:'tao',suit:'heart',rank:9,ink:params.get('ink')==='1'}}));
    return {...old,cardMoveSeq:old.cardMoveSeq+amount,cardMoves:[...old.cardMoves,...events],players:old.players.map(p=>p.id===events[0].to.pid?{...p,hand:[...p.hand,...events.map(e=>e.card)]}:p)};
  });};
  const arriving=new Set(flights.map(f=>f.event.card.id));
  return <><div style={{padding:20,display:'flex',gap:16}}><button onClick={()=>go()}>开始转移</button><button onClick={()=>go(2)}>连续获得</button><button onClick={()=>setS(old=>({...old,players:old.players.map(p=>({...p,hand:[]}))}))}>移除到达牌</button></div>
    {[0,1,2].map(id=><div key={id} data-pid={id} style={{position:'absolute',width:140,height:110,left:id===1?120:id===0?180:innerWidth-220,top:id===0?innerHeight-160:160}}><div className="seat-frame" style={{padding:16,border:'1px solid #b59860',background:'#153d33'}}>玩家{id}<span className="hand-chip" style={{position:'static',display:'block',padding:8}}>手牌{s.players[id].hand.length}</span><span className="eq-weapon">公开武器区</span></div></div>)}
    {s.players[0].hand.map((c:Card,i)=><div key={c.id} className="hand-card" data-card={c.id} data-arriving={arriving.has(c.id)||undefined} style={{position:'absolute',left:400+i*100,top:innerHeight-160,width:80,height:112}}>到达位置</div>)}
    <CardTransferLayer flights={flights} onDone={done} viewerIsShinji={params.get('shinji')==='1'}/></>;
}
createRoot(document.getElementById('fixture-root')!).render(params.get('flight')==='1'?<FlightFixture/>:<><TargetCardPicker view={view} dispatch={()=>{document.getElementById('fixture-result')!.textContent=String(++confirmed);}}/><output id="fixture-result" hidden>0</output></>);
