import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { MODES, type FormalMode, type PracticeRole } from '../game/modes';
import { useSfxPrefs } from '../audio/useGameSfx';
import { playSfx } from '../audio/sfx';
import { ModeRules } from './ModeRules';
import { SettingsPanel } from './SettingsPanel';
import { UiIcon } from './UiIcon';
import { AccountEntry } from '../../ui/AccountEntry';
import { FullscreenButton } from '../../ui/GameDisplay';
import { WindowRain } from './WindowRain';

export type MenuChoice = FormalMode | 'demo6' | 'tutorial';

interface Props {
  onFriends: () => void;
  onProfile: () => void;
  onClassicRoom: () => void;
  entered: boolean;
  onEnter: () => void;
  onOnline?: () => void;
  onPick: (mode: MenuChoice) => void;
  onCodex: () => void;
  onCards: () => void;
  reduced: boolean;
  setReducedPref: (value: boolean) => void;
  mode: FormalMode;
  onMode: (mode: FormalMode) => void;
  practice: PracticeRole;
  onPractice: (role: PracticeRole) => void;
}

const ORDER: FormalMode[] = ['identity5', 'identity8', 'team4', 'landlord3'];
const PRACTICE_ROLES: { id: PracticeRole; label: string }[] = [
  { id: 'random', label: '随机' }, { id: 'landlord', label: '地主' }, { id: 'farmer', label: '农民' },
];

function RoomEmblem({ family }: { family: 'identity' | 'team' | 'event' }) {
  return <svg className="room-emblem" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
    <path className="room-emblem-rim" d="M16 2h16l14 14v16L32 46H16L2 32V16Z"/>
    <g fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinejoin="round" strokeLinecap="round">
      {family === 'identity' && <><path d="M8 26q16-8 32 0-16 5-32 0Z" fill="currentColor"/><path d="m14 21 3-10 6 3 7-3 4 10q-10-3-20 0Z" fill="currentColor"/><path d="m16 31 7 2m2 0 7-2"/></>}
      {family === 'team' && <><path d="m13 17 8-4 9 9-7 7-10-10Z"/><path d="m35 31-8 4-9-9 7-7 10 10Z"/><path d="m9 15 4-4m22 26 4-4"/></>}
      {family === 'event' && <><path d="m13 32-5-17 10-3 2 5m10-5 8 2-4 17"/><path d="M18 13h13v23H18z"/><path fill="currentColor" strokeWidth="1" d="m24.5 19 3.4 5.5-3.4 5.5-3.4-5.5Z"/></>}
    </g>
  </svg>;
}

function TitleOrnament() {
  return <svg className="title-ornament" viewBox="0 0 288 27" fill="none" stroke="currentColor" aria-hidden="true">
    <path d="M0 23h103l7-4h17l7 4m20 0 7-4h17l7 4h103M21 26h89m68 0h89"/>
    <path d="m130 16 4-5 10 12 10-12 4 5-14 10Z" fill="currentColor" stroke="none"/>
    <path d="m136 9 3-5 5 16 5-16 3 5m-8-8v15"/>
  </svg>;
}

export function MenuScreen({ onFriends, onProfile, onClassicRoom, entered, onEnter, onOnline, onPick, onCodex, onCards, reduced, setReducedPref, mode, onMode, practice, onPractice }: Props) {
  const [prefs, setPrefs] = useSfxPrefs();
  const [settings, setSettings] = useState(false);
  const [rules, setRules] = useState(false);
  const rulesRef = useRef<HTMLElement>(null);
  const choicesRef = useRef<HTMLDivElement>(null);
  const focusChoice = useRef(false);
  const identityChoice = useRef(mode === 'identity8' ? 'identity8' : 'identity5');
  useEffect(() => {
    if (entered && focusChoice.current) {
      choicesRef.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus({preventScroll:true});
      focusChoice.current = false;
    }
  }, [entered]);

  function chooseMode(id: FormalMode) {
    if (id === 'identity5' || id === 'identity8') identityChoice.current = id;
    if (id !== mode) playSfx('flip');
    onMode(id);
  }

  function moveMode(event: KeyboardEvent<HTMLDivElement>) {
    const index = ORDER.indexOf(mode);
    const keys: Record<string, number> = {
      ArrowLeft: (index + ORDER.length - 1) % ORDER.length,
      ArrowUp: (index + ORDER.length - 1) % ORDER.length,
      ArrowRight: (index + 1) % ORDER.length,
      ArrowDown: (index + 1) % ORDER.length,
      Home: 0, End: ORDER.length - 1,
    };
    const next = keys[event.key];
    if (next === undefined) return;
    event.preventDefault();
    chooseMode(ORDER[next]);
    event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]')[next]?.focus();
  }

  useEffect(() => {
    if (!rules) return;
    const opener = document.activeElement;
    rulesRef.current?.focus();
    return () => { if (opener instanceof HTMLElement) opener.focus(); };
  }, [rules]);

  useEffect(() => {
    function closeOnEscape(event: globalThis.KeyboardEvent) {
      if (event.key === 'Escape') { setSettings(false); setRules(false); }
    }
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, []);

  const linkedMode=!!onOnline&&(mode==='team4'||mode==='landlord3');
  const links = [
    { icon: 'tutorial', label: '学习玩法', caption: '教学', action: () => onPick('tutorial') },
    { icon: 'people', label: '名人图鉴', caption: '名人', action: onCodex },
    { icon: 'cards', label: '卡牌图鉴', caption: '卡牌', action: onCards },
    { icon: 'practice', label: '自由练习', caption: '练习', action: () => onPick('demo6') },
    { icon: 'online', label: '联机对战', caption: '联机', action: linkedMode?undefined:onOnline },
  ] as const;

  function rowChoice(id: FormalMode, label: string, content: React.ReactNode, className: string) {
    const active = mode === id;
    return <button type="button" key={id} id={`hall-mode-${id}`} role="radio" aria-checked={active} aria-label={label} aria-description={MODES[id].caption}
      tabIndex={active ? 0 : -1} data-sfx="none" className={className + (active ? ' selected' : '')} onClick={() => chooseMode(id)}>{content}</button>;
  }

  return <main className={`screen mode-hall v2 ${entered ? 'hall-open' : 'hall-intro-stage'}`}>
    <div className="hall-keyart" aria-hidden="true"><WindowRain scene="hall" reduced={reduced}/></div>
    {entered && <header className="hall-header">
      <div className="hall-tools" role="group" aria-label="大厅工具">
        {import.meta.env.MODE !== 'portable' && <>
        <AccountEntry onOpen={()=>setSettings(false)} onProfile={onProfile}/>
        <button aria-label="好友" title="好友" onClick={onFriends}><UiIcon name="people"/></button>
        <button aria-label="账号房间" title="账号房间" onClick={onClassicRoom}><UiIcon name="online"/></button>
        </>}
        <FullscreenButton/>
        <button type="button" aria-label="游戏声音" data-tip={prefs.on ? '关闭游戏声音' : '开启游戏声音'} aria-pressed={prefs.on} onClick={() => setPrefs({ on: !prefs.on })}>
          <UiIcon name={prefs.on ? 'sound' : 'muted'} />
        </button>
        <button type="button" aria-label="设置" data-tip="设置" aria-expanded={settings} onClick={() => setSettings(!settings)}>
          <UiIcon name="settings" />
        </button>
      </div>
    </header>}
    {settings && <SettingsPanel location="hall" reduced={reduced} onReduced={setReducedPref} onClose={() => setSettings(false)} />}

    <div className="hall-content">
      <section className="hall-hero" aria-labelledby="hall-title">
        <TitleOrnament/>
        <h1 id="hall-title" className="hall-headline">名人杀</h1>
        {!entered ? <button type="button" className="hall-begin" onClick={event => {focusChoice.current = event.detail === 0; onEnter();}}>点击开始游戏</button> : <>
        <div className="hall-modes" role="radiogroup" aria-label="选择游戏模式" ref={choicesRef} onKeyDown={moveMode}>
          <div className={`room-row room-identity${mode.startsWith('identity') ? ' selected' : ''}`}>
            <label className="room-family" htmlFor={`hall-mode-${identityChoice.current}`}>
              <RoomEmblem family="identity"/><span className="room-title">暗局</span>
            </label>
            <span className="room-seats">
              {rowChoice('identity5', MODES.identity5.name, '五人', 'room-seat')}
              {rowChoice('identity8', MODES.identity8.name, '八人', 'room-seat')}
            </span>
          </div>
          {rowChoice('team4', '多人协作 2v2', <><RoomEmblem family="team"/><span className="room-title">多人协作</span><span className="room-game">2v2</span></>, 'room-row room-team')}
          {rowChoice('landlord3', '活动场 斗地主', <><RoomEmblem family="event"/><span className="room-title">活动场</span><span className="room-game">斗地主</span></>, 'room-row room-event')}
        </div>
        {mode === 'landlord3' && <fieldset className="practice-roles">
          <legend>练习身份</legend>
          {PRACTICE_ROLES.map(role => <label key={role.id}><input type="radio" name="practice" value={role.id} checked={practice === role.id} onChange={() => onPractice(role.id)} />{role.label}</label>)}
        </fieldset>}

        <div className={'hall-enter'+(linkedMode?' has-network':'')}>
          {linkedMode&&<button type="button" className="btn btn-primary hall-cta" aria-label="联机对战" onClick={onOnline}><UiIcon name="online"/>联机入席</button>}
          <button type="button" aria-label="进入选角" className={'btn hall-cta '+(linkedMode?'btn-secondary':'btn-primary')} onClick={() => onPick(mode)}>{linkedMode?'单机选将':'进入选角'}<UiIcon name="arrow-right" /></button>
          <button type="button" className="hall-rules-link" aria-label="完整规则" data-tip="完整规则" aria-haspopup="dialog" onClick={() => setRules(true)}><UiIcon name="info" /></button>
        </div></>}

      </section>
      {entered && <nav className="hall-links" aria-label="资料与练习">
        {links.map(({ icon, label, caption, action }) => action && <button type="button" key={icon} aria-label={label} title={label} onClick={action}><UiIcon name={icon} /><span>{caption}</span></button>)}
      </nav>}
    </div>

    {rules && <div className="hall-modal-scrim" onClick={() => setRules(false)}>
      <section className="hall-modal" role="dialog" aria-modal="true" aria-label="模式完整规则" tabIndex={-1} ref={rulesRef} onClick={e => e.stopPropagation()} onKeyDown={e => { if (e.key === 'Tab') { e.preventDefault(); rulesRef.current?.querySelector('button')?.focus(); } }}>
        <ModeRules mode={mode} /><button className="btn btn-secondary" onClick={() => setRules(false)}>返回大厅</button>
      </section>
    </div>}
  </main>;
}
