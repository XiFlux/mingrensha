import { PackageManager } from './packages/PackageManager';
import { currentCatalog,packageCharacter,usePackageRevision,recoveredMatch,discardLocalMatch } from './packages/catalog';
import { modePool } from './game/modes';
import { PlayerScreen } from '../ui/PlayerScreen';
import { InitialSetup } from '../ui/InitialSetup';
import { GameDisplay } from '../ui/GameDisplay';
import { refreshCatalog } from '../content/catalog';
import { IdentityEightPick } from './ui/IdentityEightPick';
import { lazy, Suspense, useEffect, useState } from 'react';
import { setMusicScene } from './audio/music';
import { WANGJW_DEMO_CONFIG, TUTORIAL_CONFIG, SHINJI_DEMO_CONFIG, JUNPEI_DEMO_CONFIG, LUXUN_DEMO_CONFIG, ZHANGXL_DEMO_CONFIG, WANGYQ_DEMO_CONFIG, LANPING_DEMO_CONFIG, DAILI_DEMO_CONFIG, DEMO6_CONFIG, JIANG_DEMO_CONFIG, JIANG_ALLY_CONFIG, SONG_DEMO_CONFIG, SONG_OTHER_CONFIG } from './game/reducer';
import type { GameConfig,GameState } from './game/types';
import type { RoomMode } from '../../contracts/room';
import { isRoomMode, roomPath } from '../net/roomLink';
import { bridge, offlineDesktop } from './online/transport';
import { ServerEntry } from './online/ServerEntry';
import { MenuScreen } from './ui/MenuScreen';
import { PickScreen } from './ui/PickScreen';
import { CodexScreen } from './ui/CodexScreen';
import { CardGallery } from './ui/CardGallery';
import { ModePickScreen } from './ui/ModePickScreen';
import type { FormalMode, PracticeRole } from './game/modes';
import { DU_DEMO_CONFIG, ZHANG_DEMO_CONFIG, HUANG_DEMO_CONFIG, SHULU_DEMO_CONFIG, TOKUGAWA_DEMO_CONFIG, XUJIAYIN_DEMO_CONFIG, CAI_DEMO_CONFIG, KATSURAGI_DEMO_CONFIG } from './game/revisionDemos';

// 对局界面含 three.js 场景，体积最大：按需加载，主菜单与图鉴不必等它下载
const ClassicRoom = lazy(()=>import('../ui/OnlineScreen').then(m=>({default:m.OnlineScreen})));
const GameScreen = lazy(() => import('./ui/GameScreen').then((m) => ({ default: m.GameScreen })));

function usePrefersReduced() {
  const [v, setV] = useState(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
  useEffect(() => {
    const m = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!m) return;
    const f = () => setV(m.matches);
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, []);
  return v;
}

type Screen = { name:'profile'; uid?:string } | {name:'friends'} | {name:'classicRoom';mode:RoomMode;code?:string} | { name: 'menu' } | { name: 'codex' } | { name: 'cards' } | { name: 'pick8'; seed:number } | { name: 'pick'; seed: number } | { name:'modePick';mode:'team4'|'landlord3';seed:number;practice:PracticeRole } | { name: 'game'; config: GameConfig; key: number;matchId?:string;state?:GameState };

const newSeed = () => Math.floor(Math.random() * 1e6);
const documentId = Array.from(crypto.getRandomValues(new Uint32Array(4)), part => part.toString(16).padStart(8, '0')).join('');
const practiceConfig = {...DEMO6_CONFIG, openingMulligan: true};

/** 地址栏 ?mode=demo6 / ?mode=identity5&seed=… 可直接进入对局（截图与测试用） */
function initialScreen(): Screen {
  const resumed=recoveredMatch();if(resumed)return {name:'game',config:resumed.config,key:0,matchId:resumed.id,state:resumed.state};
  const q = new URLSearchParams(location.search);
  if(q.get('player') || q.get('view')==='profile') return {name:'profile',uid:q.get('player')??undefined};
  if(q.get('view')==='friends')return {name:'friends'};
  if (q.get('view')==='online' || q.get('mode')==='online' || (!q.has('mode') && q.has('room'))) {
    const table=q.get('table');
    return {name:'classicRoom',mode:isRoomMode(table)?table:q.get('mode')==='online'?'team4':'identity5',code:q.get('room')??undefined};
  }
  const mode = q.get('mode');
  if (mode === 'du' || mode === 'zhang') return {name:'game', config: mode === 'du' ? DU_DEMO_CONFIG : ZHANG_DEMO_CONFIG, key:0};
  if (mode === 'codex') return { name: 'codex' };
  if (mode === 'cards') return { name: 'cards' };
  if (mode === 'huang' || mode === 'shulu') return {name:'game',config:mode==='shulu'?SHULU_DEMO_CONFIG:HUANG_DEMO_CONFIG,key:0};
  if (mode === 'tokugawa') return {name:'game',config:TOKUGAWA_DEMO_CONFIG,key:0};
  if (mode === 'xujiayin') return {name:'game',config:XUJIAYIN_DEMO_CONFIG,key:0};
  if (mode === 'caiyp') return { name: 'game', config: CAI_DEMO_CONFIG, key: 0 };
  if (mode === 'katsuragi_ren') return { name: 'game', config: KATSURAGI_DEMO_CONFIG, key: 0 };
  if (mode === 'wangjw') return { name: 'game', config: WANGJW_DEMO_CONFIG, key: 0 };
  if (mode === 'tutorial') return { name: 'game', config: TUTORIAL_CONFIG, key: 0 };
  if (mode === 'shinji') return { name: 'game', config: SHINJI_DEMO_CONFIG, key: 0 };
  if (mode === 'junpei') return { name: 'game', config: JUNPEI_DEMO_CONFIG, key: 0 };
  if (mode === 'luxun') return { name: 'game', config: LUXUN_DEMO_CONFIG, key: 0 };
  if (mode === 'zhangxl') return { name: 'game', config: ZHANGXL_DEMO_CONFIG, key: 0 };
  if (mode === 'wangyq') return { name: 'game', config: WANGYQ_DEMO_CONFIG, key: 0 };
  if (mode === 'lanping') return { name: 'game', config: LANPING_DEMO_CONFIG, key: 0 };
  if (mode === 'daili') return { name: 'game', config: DAILI_DEMO_CONFIG, key: 0 };
  if (mode === 'song') return { name: 'game', config: q.get('seat') === 'other' ? SONG_OTHER_CONFIG : SONG_DEMO_CONFIG, key: 0 };
  if (mode === 'jiang') return { name: 'game', config: q.get('seat') === 'ally' ? JIANG_ALLY_CONFIG : JIANG_DEMO_CONFIG, key: 0 };
  const seed = Number(q.get('seed')) || newSeed();
  if (mode === 'demo6') return { name: 'game', config: practiceConfig, key: 0 };
  if (mode === 'identity8') return { name:'pick8', seed };
  if (mode === 'identity5') return { name: 'pick', seed };
  if (mode === 'team4' || mode === 'landlord3') return {name:'modePick',mode,seed,practice:q.get('role')==='landlord'?'landlord':q.get('role')==='farmer'?'farmer':'random'};
  return { name: 'menu' };
}

const trials:Record<string,GameConfig>={du:DU_DEMO_CONFIG,zhang:ZHANG_DEMO_CONFIG,caiyp:CAI_DEMO_CONFIG,katsuragi_ren:KATSURAGI_DEMO_CONFIG,xujiayin:XUJIAYIN_DEMO_CONFIG,tokugawa_gashuin:TOKUGAWA_DEMO_CONFIG,huang:HUANG_DEMO_CONFIG,wangjw:WANGJW_DEMO_CONFIG,shinji:SHINJI_DEMO_CONFIG,junpei:JUNPEI_DEMO_CONFIG,luxun:LUXUN_DEMO_CONFIG,zhangxl:ZHANGXL_DEMO_CONFIG,wangyq:WANGYQ_DEMO_CONFIG,lanping:LANPING_DEMO_CONFIG,daili:DAILI_DEMO_CONFIG,songml:SONG_DEMO_CONFIG,jiang:JIANG_DEMO_CONFIG};
const allyTrials:Record<string,GameConfig>={jiang:JIANG_ALLY_CONFIG,songml:SONG_OTHER_CONFIG,huang:SHULU_DEMO_CONFIG};
function trialFor(id:string,ally=false):GameConfig|undefined{
  const known=(ally?allyTrials[id]:undefined)??trials[id];
  if(known && hasTrialRoster(known))return known;
  for(const [mode,needed] of [['identity5',5],['team4',4],['landlord3',3]] as const){
    const pool=modePool(mode);if(pool.length<needed||!pool.includes(id))continue;
    return {mode,seed:newSeed(),humanSeat:1,chars:[id,...pool.filter(other=>other!==id).slice(0,needed-1)],
      ...(mode==='identity5'?{roles:['commander','rebel','staff','agent','rebel'] as const as GameConfig['roles']}:{}),skillDemo:true};
  }
}
function hasTrialRoster(config:GameConfig) {
  if(config.mode==='demo6')return config.chars.every(id=>packageCharacter(id));
  const pool=modePool(config.mode);
  return config.chars.every(id=>pool.includes(id));
}
function missingRoster(screen:Screen){
  if(screen.name==='game')return screen.state||hasTrialRoster(screen.config)?'':'此演示需要其他角色包。';
  const mode=screen.name==='pick'?'identity5':screen.name==='pick8'?'identity8':screen.name==='modePick'?screen.mode:undefined;
  if(!mode)return '';
  const needed={identity5:5,identity8:8,team4:4,landlord3:3}[mode];
  return modePool(mode).length<needed?`此模式需要 ${needed} 位可选名人。`:'';
}

export default function App() {
  usePackageRevision();
  const [manager,setManager]=useState(false);
  const systemReduced = usePrefersReduced();
  const [reducedPref, setReducedPref] = useState<boolean | null>(() => {
    try {
      const value = localStorage.getItem('mrs.reduced');
      return value === null ? null : value === 'true';
    } catch { return null; }
  });
  const reduced = reducedPref ?? systemReduced;
  useEffect(() => {
    if (reducedPref === null) return;
    try { localStorage.setItem('mrs.reduced', String(reducedPref)); } catch { /* Session preference still applies. */ }
  }, [reducedPref]);
  const [screen, setScreen] = useState<Screen>(initialScreen);
  const [enteredHall, setEnteredHall] = useState(screen.name !== 'menu'||new URLSearchParams(location.search).get('hall')==='1');
  useEffect(() => {
    if (screen.name !== 'game' && screen.name !== 'classicRoom') setMusicScene('salon');
  }, [screen.name]);
  const [hallMode,setHallMode] = useState<FormalMode>(()=>{try{const value=localStorage.getItem('mrs.mode');return value==='identity8'||value==='team4'||value==='landlord3'?value:'identity5';}catch{return 'identity5';}});
  const [practice,setPractice] = useState<PracticeRole>(()=>{const role=new URLSearchParams(location.search).get('role');return role==='farmer'||role==='landlord'?role:'random';});
  const selectMode=(mode:FormalMode)=>{setHallMode(mode);try{localStorage.setItem('mrs.mode',mode);}catch{/* 隐私模式沿用本次选择 */}};

  const navigate = (url:string, next:Screen) => { history.pushState(null,'',url);setScreen(next); };
  const profile = (uid?:string) => navigate(uid?'?player='+encodeURIComponent(uid):'?view=profile',{name:'profile',uid});
  const friends = () => navigate('?view=friends',{name:'friends'});
  useEffect(()=>{const go=()=>setScreen(initialScreen());window.addEventListener('popstate',go);return()=>window.removeEventListener('popstate',go);},[]);
  useEffect(()=>{if(screen.name==='classicRoom' && !offlineDesktop)void refreshCatalog();},[screen.name]);
  const openOnline = () => {
    const mode = hallMode==='team4'||hallMode==='landlord3'?hallMode:'identity5';
    navigate(roomPath(mode),{name:'classicRoom',mode});
  };
  const toMenu = () => {
    if(screen.name==='game')void discardLocalMatch();
    if (screen.name==='classicRoom' && bridge) { bridge.postMessage('home'); return; }
    if (screen.name==='profile' || screen.name==='friends') {
      setEnteredHall(true);
      navigate(location.pathname, {name:'menu'});
      return;
    }
    history.replaceState(null,'',location.pathname);setEnteredHall(true); setScreen({ name: 'menu' });
  };
  const startMatch = (config: GameConfig) => setScreen({name:'game', config:{...config, openingMulligan:true}, key:Date.now()});
  const restart = (cfg: GameConfig) => {
    void discardLocalMatch();
    if (cfg.tutorial) setScreen({ name: 'game', config: cfg, key: Date.now() });
    else if (cfg.mode === 'identity8') setScreen({name:'pick8',seed:newSeed()});
    else if (cfg.mode === 'identity5' && !cfg.skillDemo) setScreen({ name: 'pick', seed: newSeed() });
    else if (cfg.mode === 'team4' || cfg.mode === 'landlord3') setScreen({name:'modePick',mode:cfg.mode,seed:newSeed(),practice});
    else setScreen({ name: 'game', config: { ...cfg, seed: newSeed() }, key: Date.now() });
  };

  const missing=missingRoster(screen);
  if(missing)return <div className="screen-loading" role="status"><p>{missing}</p><button className="btn" onClick={()=>setManager(true)}>角色包</button><button className="btn" onClick={toMenu}>返回大厅</button>{manager&&<PackageManager onClose={()=>setManager(false)}/>}</div>;
  return (
    <GameDisplay game={screen.name==='game'||screen.name==='classicRoom'}><div data-screen={screen.name} className={`app ${reduced ? 'reduced' : ''}`}>
      {import.meta.env.MODE !== 'portable' && <InitialSetup/>}
      {screen.name==='classicRoom' && offlineDesktop && <ServerEntry mode={screen.mode} code={screen.code} reduced={reduced} onBack={toMenu}/>}
      {screen.name==='classicRoom' && !offlineDesktop && <Suspense fallback={<div className="screen-loading">连接牌局中…</div>}><ClassicRoom key={screen.mode+'-'+(screen.code??'')} initialCode={screen.code} initialMode={screen.mode} reduced={reduced} setReducedPref={setReducedPref} onBack={toMenu}/></Suspense>}
      {(screen.name==='profile'||screen.name==='friends') && <PlayerScreen view={screen.name} uid={screen.name==='profile'?screen.uid:undefined} onBack={toMenu} onFriends={friends} onProfile={profile}/>}
      {screen.name === 'menu' && <MenuScreen onProfile={()=>profile()} onFriends={friends} onClassicRoom={openOnline} entered={enteredHall} onEnter={()=>setEnteredHall(true)} onOnline={openOnline} mode={hallMode} onMode={selectMode} practice={practice} onPractice={setPractice} reduced={reduced} setReducedPref={setReducedPref} onCodex={() => setScreen({ name: 'codex' })} onCards={() => setScreen({ name: 'cards' })} onPick={(m) => (m === 'demo6' ? startMatch(practiceConfig.chars.every(id=>packageCharacter(id))?practiceConfig:{...practiceConfig,chars:currentCatalog().characters.length>=6?currentCatalog().characters.slice(0,6).map(c=>c.id):practiceConfig.chars}) : m === 'tutorial' ? setScreen({ name: 'game', config: TUTORIAL_CONFIG, key: Date.now() }) : m==='identity8'?setScreen({name:'pick8',seed:newSeed()}):m==='identity5'?setScreen({ name: 'pick', seed: newSeed() }):setScreen({name:'modePick',mode:m,seed:newSeed(),practice}))} />}
      {screen.name === 'codex' && <CodexScreen onBack={toMenu} canTry={(id,ally)=>Boolean(trialFor(id,ally))} onTry={(ally,id)=>{const cfg=id&&trialFor(id,ally);if(cfg)setScreen({name:'game',config:cfg,key:Date.now()});}} />}
      {screen.name === 'cards' && <CardGallery onBack={toMenu} />}
      {screen.name === 'pick8' && <IdentityEightPick key={screen.seed} seed={screen.seed} onBack={toMenu} onStart={startMatch}/>}
      {screen.name === 'pick' && <PickScreen seed={screen.seed} onBack={toMenu} onStart={startMatch} />}
      {screen.name === 'modePick' && <ModePickScreen key={`${screen.mode}-${screen.seed}`} mode={screen.mode} seed={screen.seed} practice={screen.practice} onBack={()=>{selectMode(screen.mode);toMenu();}} onStart={config=>{selectMode(screen.mode);setPractice(screen.practice);startMatch(config);}}/>}
      {screen.name === 'game' && (
        <Suspense fallback={<div className="screen-loading">牌桌布置中…</div>}>
        <GameScreen key={screen.key} config={screen.config} initialState={screen.state} localSession={screen.matchId??('offline-'+documentId+'-'+screen.key)} reduced={reduced} setReducedPref={setReducedPref} onRestart={() => restart(screen.config)} onMenu={toMenu} />
        </Suspense>
      )}
    </div></GameDisplay>
  );
}
