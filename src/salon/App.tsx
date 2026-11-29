import { PlayerScreen } from '../ui/PlayerScreen';
import { InitialSetup } from '../ui/InitialSetup';
import { GameDisplay } from '../ui/GameDisplay';
import { refreshCatalog } from '../content/catalog';
import { IdentityEightPick } from './ui/IdentityEightPick';
import { lazy, Suspense, useEffect, useState } from 'react';
import { setMusicScene } from './audio/music';
import { WANGJW_DEMO_CONFIG, TUTORIAL_CONFIG, SHINJI_DEMO_CONFIG, JUNPEI_DEMO_CONFIG, LUXUN_DEMO_CONFIG, ZHANGXL_DEMO_CONFIG, WANGYQ_DEMO_CONFIG, LANPING_DEMO_CONFIG, DAILI_DEMO_CONFIG, DEMO6_CONFIG, JIANG_DEMO_CONFIG, JIANG_ALLY_CONFIG, SONG_DEMO_CONFIG, SONG_OTHER_CONFIG } from './game/reducer';
import type { GameConfig } from './game/types';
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

type Screen = { name:'profile'; uid?:string } | {name:'friends'} | {name:'classicRoom';mode:RoomMode;code?:string} | { name: 'menu' } | { name: 'codex' } | { name: 'cards' } | { name: 'pick8'; seed:number } | { name: 'pick'; seed: number } | { name:'modePick';mode:'team4'|'landlord3';seed:number;practice:PracticeRole } | { name: 'game'; config: GameConfig; key: number };

const newSeed = () => Math.floor(Math.random() * 1e6);
const practiceConfig = {...DEMO6_CONFIG, openingMulligan: true};

/** 地址栏 ?mode=demo6 / ?mode=identity5&seed=… 可直接进入对局（截图与测试用） */
function initialScreen(): Screen {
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

export default function App() {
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
    if (cfg.tutorial) setScreen({ name: 'game', config: cfg, key: Date.now() });
    else if (cfg.mode === 'identity8') setScreen({name:'pick8',seed:newSeed()});
    else if (cfg.mode === 'identity5' && !cfg.skillDemo) setScreen({ name: 'pick', seed: newSeed() });
    else if (cfg.mode === 'team4' || cfg.mode === 'landlord3') setScreen({name:'modePick',mode:cfg.mode,seed:newSeed(),practice});
    else setScreen({ name: 'game', config: { ...cfg, seed: newSeed() }, key: Date.now() });
  };

  return (
    <GameDisplay game={screen.name==='game'||screen.name==='classicRoom'}><div data-screen={screen.name} className={`app ${reduced ? 'reduced' : ''}`}>
      {import.meta.env.MODE !== 'portable' && <InitialSetup/>}
      {screen.name==='classicRoom' && offlineDesktop && <ServerEntry mode={screen.mode} code={screen.code} reduced={reduced} onBack={toMenu}/>}
      {screen.name==='classicRoom' && !offlineDesktop && <Suspense fallback={<div className="screen-loading">连接牌局中…</div>}><ClassicRoom key={screen.mode+'-'+(screen.code??'')} initialCode={screen.code} initialMode={screen.mode} reduced={reduced} onBack={toMenu}/></Suspense>}
      {(screen.name==='profile'||screen.name==='friends') && <PlayerScreen view={screen.name} uid={screen.name==='profile'?screen.uid:undefined} onBack={toMenu} onFriends={friends} onProfile={profile}/>}
      {screen.name === 'menu' && <MenuScreen onProfile={()=>profile()} onFriends={friends} onClassicRoom={openOnline} entered={enteredHall} onEnter={()=>setEnteredHall(true)} onOnline={openOnline} mode={hallMode} onMode={selectMode} practice={practice} onPractice={setPractice} reduced={reduced} setReducedPref={setReducedPref} onCodex={() => setScreen({ name: 'codex' })} onCards={() => setScreen({ name: 'cards' })} onPick={(m) => (m === 'demo6' ? startMatch(practiceConfig) : m === 'tutorial' ? setScreen({ name: 'game', config: TUTORIAL_CONFIG, key: Date.now() }) : m==='identity8'?setScreen({name:'pick8',seed:newSeed()}):m==='identity5'?setScreen({ name: 'pick', seed: newSeed() }):setScreen({name:'modePick',mode:m,seed:newSeed(),practice}))} />}
      {screen.name === 'codex' && <CodexScreen onBack={toMenu} onTry={(ally, charId) => setScreen({ name: 'game', config: charId === 'du' ? DU_DEMO_CONFIG : charId === 'zhang' ? ZHANG_DEMO_CONFIG : charId === 'caiyp' ? CAI_DEMO_CONFIG : charId === 'katsuragi_ren' ? KATSURAGI_DEMO_CONFIG : charId === 'xujiayin' ? XUJIAYIN_DEMO_CONFIG : charId === 'tokugawa_gashuin' ? TOKUGAWA_DEMO_CONFIG : charId === 'huang' ? ally ? SHULU_DEMO_CONFIG : HUANG_DEMO_CONFIG : charId === 'wangjw' ? WANGJW_DEMO_CONFIG : charId === 'shinji' ? SHINJI_DEMO_CONFIG : charId === 'junpei' ? JUNPEI_DEMO_CONFIG : charId === 'luxun' ? LUXUN_DEMO_CONFIG : charId === 'zhangxl' ? ZHANGXL_DEMO_CONFIG : charId === 'wangyq' ? WANGYQ_DEMO_CONFIG : charId === 'lanping' ? LANPING_DEMO_CONFIG : charId === 'daili' ? DAILI_DEMO_CONFIG : charId === 'songml' ? ally ? SONG_OTHER_CONFIG : SONG_DEMO_CONFIG : ally ? JIANG_ALLY_CONFIG : JIANG_DEMO_CONFIG, key: Date.now() })} />}
      {screen.name === 'cards' && <CardGallery onBack={toMenu} />}
      {screen.name === 'pick8' && <IdentityEightPick key={screen.seed} seed={screen.seed} onBack={toMenu} onStart={startMatch}/>}
      {screen.name === 'pick' && <PickScreen seed={screen.seed} onBack={toMenu} onStart={startMatch} />}
      {screen.name === 'modePick' && <ModePickScreen key={`${screen.mode}-${screen.seed}`} mode={screen.mode} seed={screen.seed} practice={screen.practice} onBack={()=>{selectMode(screen.mode);toMenu();}} onStart={config=>{selectMode(screen.mode);setPractice(screen.practice);startMatch(config);}}/>}
      {screen.name === 'game' && (
        <Suspense fallback={<div className="screen-loading">牌桌布置中…</div>}>
        <GameScreen key={screen.key} config={screen.config} reduced={reduced} setReducedPref={setReducedPref} onRestart={() => restart(screen.config)} onMenu={toMenu} />
        </Suspense>
      )}
    </div></GameDisplay>
  );
}
