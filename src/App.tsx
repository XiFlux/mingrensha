import { lazy, Suspense, useEffect, useState } from 'react';
import { WANGJW_DEMO_CONFIG, TUTORIAL_CONFIG, SHINJI_DEMO_CONFIG, LUXUN_DEMO_CONFIG, ZHANGXL_DEMO_CONFIG, WANGYQ_DEMO_CONFIG, LANPING_DEMO_CONFIG, DAILI_DEMO_CONFIG, DEMO6_CONFIG, JIANG_DEMO_CONFIG, JIANG_ALLY_CONFIG, SONG_DEMO_CONFIG, SONG_OTHER_CONFIG } from './game/reducer';
import type { GameConfig } from './game/types';
import { Backdrop } from './ui/Backdrop';
import { MenuScreen } from './ui/MenuScreen';
import { InitialSetup } from './ui/InitialSetup';
import { PlayerScreen } from './ui/PlayerScreen';
import { PickScreen } from './ui/PickScreen';
import { CodexScreen } from './ui/CodexScreen';
import { CardGallery } from './ui/CardGallery';
import { ModePickScreen } from './ui/ModePickScreen';
import type { FormalMode, PracticeRole } from './game/modes';
import {GameDisplay} from './ui/GameDisplay';
import {lockLocalCatalog,refreshCatalog} from './content/catalog';
import {LocalEngineBoundary} from './local-engine/LocalEngineBoundary';

// 对局界面含 three.js 场景，体积最大：按需加载，主菜单与图鉴不必等它下载
const GameScreen = lazy(() => import('./ui/GameScreen').then((m) => ({ default: m.GameScreen })));
const OnlineScreen = lazy(() => import('./ui/OnlineScreen').then(m => ({ default: m.OnlineScreen })));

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

type Screen = { name: 'menu' } | { name:'online';code?:string } | { name: 'profile'; uid?: string } | { name: 'friends' } | { name: 'codex' } | { name: 'cards' } | { name: 'pick'; seed: number } | { name:'modePick';mode:'team4'|'landlord3';seed:number;practice:PracticeRole } | { name: 'game'; config: GameConfig; key: number };

const newSeed = () => Math.floor(Math.random() * 1e6);

/** 地址栏 ?mode=demo6 / ?mode=identity5&seed=… 可直接进入对局（截图与测试用） */
function initialScreen(): Screen {
  const q = new URLSearchParams(location.search);
  if(q.get('view')==='online'||/^[1-9][0-9]{5}$/.test(q.get('room')??''))return {name:'online',code:q.get('room')??undefined};
  const player = q.get('player');
  if (player && /^[1-9][0-9]{7}$/.test(player)) return { name: 'profile', uid: player };
  if (q.get('view') === 'profile') return { name: 'profile' };
  if (q.get('view') === 'friends') return { name: 'friends' };
  const mode = q.get('mode');
  if (mode === 'codex') return { name: 'codex' };
  if (mode === 'cards') return { name: 'cards' };
  if (mode === 'wangjw') return { name: 'game', config: WANGJW_DEMO_CONFIG, key: 0 };
  if (mode === 'tutorial') return { name: 'game', config: TUTORIAL_CONFIG, key: 0 };
  if (mode === 'shinji') return { name: 'game', config: SHINJI_DEMO_CONFIG, key: 0 };
  if (mode === 'luxun') return { name: 'game', config: LUXUN_DEMO_CONFIG, key: 0 };
  if (mode === 'zhangxl') return { name: 'game', config: ZHANGXL_DEMO_CONFIG, key: 0 };
  if (mode === 'wangyq') return { name: 'game', config: WANGYQ_DEMO_CONFIG, key: 0 };
  if (mode === 'lanping') return { name: 'game', config: LANPING_DEMO_CONFIG, key: 0 };
  if (mode === 'daili') return { name: 'game', config: DAILI_DEMO_CONFIG, key: 0 };
  if (mode === 'song') return { name: 'game', config: q.get('seat') === 'other' ? SONG_OTHER_CONFIG : SONG_DEMO_CONFIG, key: 0 };
  if (mode === 'jiang') return { name: 'game', config: q.get('seat') === 'ally' ? JIANG_ALLY_CONFIG : JIANG_DEMO_CONFIG, key: 0 };
  const seed = Number(q.get('seed')) || newSeed();
  if (mode === 'demo6') return { name: 'game', config: DEMO6_CONFIG, key: 0 };
  if (mode === 'identity5') return { name: 'pick', seed };
  if (mode === 'team4' || mode === 'landlord3') return {name:'modePick',mode,seed,practice:q.get('role')==='landlord'?'landlord':q.get('role')==='farmer'?'farmer':'random'};
  return { name: 'menu' };
}

export default function App() {
  const systemReduced = usePrefersReduced();
  const [reducedPref, setReducedPref] = useState<boolean | null>(null);
  const reduced = reducedPref ?? systemReduced;
  const [screen, setScreenState] = useState<Screen>(()=>{const initial=initialScreen();lockLocalCatalog(initial.name==='game',initial.name==='game'?initial.config.mode:undefined);return initial;});
  const [,setCatalogRevision]=useState(0);
  const setScreen=(next:Screen)=>{if(next.name==='game')lockLocalCatalog(false);lockLocalCatalog(next.name==='game',next.name==='game'?next.config.mode:undefined);setScreenState(next);};
  useEffect(()=>{if(screen.name==='game')return;let active=true;void refreshCatalog().then(changed=>{if(changed&&active)setCatalogRevision(n=>n+1);});return()=>{active=false;};},[screen.name]);
  const [hallMode,setHallMode] = useState<FormalMode>(()=>{try{const value=localStorage.getItem('mrs.mode');return value==='team4'||value==='landlord3'?value:'identity5';}catch{return 'identity5';}});
  const [practice,setPractice] = useState<PracticeRole>(()=>{const role=new URLSearchParams(location.search).get('role');return role==='farmer'||role==='landlord'?role:'random';});
  const selectMode=(mode:FormalMode)=>{setHallMode(mode);try{localStorage.setItem('mrs.mode',mode);}catch{/* 隐私模式沿用本次选择 */}};

  useEffect(() => { const onPop = () => setScreen(initialScreen()); window.addEventListener('popstate', onPop); return () => window.removeEventListener('popstate', onPop); }, []);
  const toMenu = () => { history.pushState(null, '', location.pathname); setScreen({ name: 'menu' }); };
  const toOnline = () => {history.pushState(null,'','?view=online');setScreen({name:'online'});};
  const toProfile = (uid?: string) => { history.pushState(null, '', uid ? `?player=${encodeURIComponent(uid)}` : '?view=profile'); setScreen({ name: 'profile', uid }); };
  const toFriends = () => { history.pushState(null, '', '?view=friends'); setScreen({ name: 'friends' }); };
  const restart = (cfg: GameConfig) => {
    if (cfg.tutorial) setScreen({ name: 'game', config: cfg, key: Date.now() });
    else if (cfg.mode === 'identity5' && !cfg.skillDemo) setScreen({ name: 'pick', seed: newSeed() });
    else if (cfg.mode === 'team4' || cfg.mode === 'landlord3') setScreen({name:'modePick',mode:cfg.mode,seed:newSeed(),practice});
    else setScreen({ name: 'game', config: { ...cfg, seed: newSeed() }, key: Date.now() });
  };

  return (
    <GameDisplay game={screen.name==='game'||screen.name==='online'}><div className={`app ${reduced ? 'reduced' : ''}`} data-screen={screen.name}>
      <Backdrop />
      <InitialSetup />
      {screen.name === 'menu' && <MenuScreen onOnline={toOnline} mode={hallMode} onMode={selectMode} practice={practice} onPractice={setPractice} reduced={reduced} setReducedPref={setReducedPref} onCodex={() => setScreen({ name: 'codex' })} onCards={() => setScreen({ name: 'cards' })} onFriends={toFriends} onProfile={() => toProfile()} onPick={(m) => (m === 'demo6' ? setScreen({ name: 'game', config: DEMO6_CONFIG, key: Date.now() }) : m === 'tutorial' ? setScreen({ name: 'game', config: TUTORIAL_CONFIG, key: Date.now() }) : m==='identity5'?setScreen({name:'pick',seed:newSeed()}):setScreen({name:'modePick',mode:m,seed:newSeed(),practice}))} />}
      {screen.name === 'online' && <Suspense fallback={<div className="screen-loading">连接牌局中…</div>}><OnlineScreen initialCode={screen.code} reduced={reduced} onBack={toMenu}/></Suspense>}
      {(screen.name === 'profile' || screen.name === 'friends') && <PlayerScreen view={screen.name} uid={screen.name === 'profile' ? screen.uid : undefined} onBack={toMenu} onProfile={toProfile} onFriends={toFriends} />}
      {screen.name === 'codex' && <CodexScreen onBack={toMenu} onTry={(ally, charId) => setScreen({ name: 'game', config: charId === 'wangjw' ? WANGJW_DEMO_CONFIG : charId === 'shinji' ? SHINJI_DEMO_CONFIG : charId === 'luxun' ? LUXUN_DEMO_CONFIG : charId === 'zhangxl' ? ZHANGXL_DEMO_CONFIG : charId === 'wangyq' ? WANGYQ_DEMO_CONFIG : charId === 'lanping' ? LANPING_DEMO_CONFIG : charId === 'daili' ? DAILI_DEMO_CONFIG : charId === 'songml' ? ally ? SONG_OTHER_CONFIG : SONG_DEMO_CONFIG : ally ? JIANG_ALLY_CONFIG : JIANG_DEMO_CONFIG, key: Date.now() })} />}
      {screen.name === 'cards' && <CardGallery onBack={toMenu} />}
      {screen.name === 'pick' && <LocalEngineBoundary><PickScreen seed={screen.seed} onBack={toMenu} onStart={(config) => setScreen({ name: 'game', config, key: Date.now() })} /></LocalEngineBoundary>}
      {screen.name === 'modePick' && <LocalEngineBoundary><ModePickScreen key={`${screen.mode}-${screen.seed}`} mode={screen.mode} seed={screen.seed} practice={screen.practice} onBack={()=>{selectMode(screen.mode);toMenu();}} onStart={config=>{selectMode(screen.mode);setPractice(screen.practice);setScreen({name:'game',config,key:Date.now()});}}/></LocalEngineBoundary>}
      {screen.name === 'game' && (
        <Suspense fallback={<div className="screen-loading">牌桌布置中…</div>}>
        <LocalEngineBoundary><GameScreen key={screen.key} config={screen.config} reduced={reduced} setReducedPref={setReducedPref} onRestart={() => restart(screen.config)} onMenu={toMenu} /></LocalEngineBoundary>
        </Suspense>
      )}
    </div></GameDisplay>
  );
}
