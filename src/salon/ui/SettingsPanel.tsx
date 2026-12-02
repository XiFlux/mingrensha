import { useEffect, useRef, type ReactNode } from 'react';
import { useSfxPrefs } from '../audio/useGameSfx';
import { playVoice,playCardVoice, playSfx } from '../audio/sfx';
import { currentCatalog } from '../packages/catalog';
import { UiIcon } from './UiIcon';
import '../styles/table-controls.css';

interface Props {
  location: 'hall' | 'table';
  reduced: boolean;
  onReduced: (value: boolean) => void;
  onClose: () => void;
  children?: ReactNode;
}

export function SettingsPanel({ location, reduced, onReduced, onClose, children }: Props) {
  const [audio, setAudio] = useSfxPrefs();
  const panel = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const dismiss = useRef(onClose);
  dismiss.current = onClose;
  const volume = Math.round(audio.vol * 100);
  const musicVolume = Math.round(audio.musicVol * 100);
  const voiceVolume = Math.round(audio.voiceVol * 100);
  const roleVolume=Math.round(audio.skillVol*100);
  const voiceCharacter=currentCatalog().characters.find(c=>c.voices?.length);
  const previewFemale = useRef(false);
  const previewVoice = () => {
    playCardVoice('shun', previewFemale.current);
    previewFemale.current = !previewFemale.current;
  };
  const preview = () => playSfx('slap');
  useEffect(() => {
    const opener = document.activeElement;
    trigger.current = opener instanceof HTMLElement ? opener : null;
    closeButton.current?.focus({ preventScroll: true });
    function outside(e: PointerEvent) {
      if (!panel.current?.contains(e.target as Node) && !opener?.contains(e.target as Node)) dismiss.current();
    }
    function escape(e: KeyboardEvent) {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      dismiss.current();
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
    }
    window.addEventListener('pointerdown', outside);
    window.addEventListener('keydown', escape, true);
    return () => {
      window.removeEventListener('pointerdown', outside);
      window.removeEventListener('keydown', escape, true);
    };
  }, []);
  return <section ref={panel} className={`popover settings-sheet ${location === 'hall' ? 'hall-settings' : 'settings'}`} role="dialog" aria-label="设置">
    <header className="sheet-header"><h3>设置</h3><button ref={closeButton} className="sheet-close" type="button" aria-label="关闭" title="关闭" onClick={() => {
      onClose();
      trigger.current?.focus({ preventScroll: true });
    }}><UiIcon name="close" size={19} /></button></header>
    <div className="sheet-controls">
      <label className="sheet-toggle"><span>游戏声音</span><input type="checkbox" checked={audio.on} onChange={e => { setAudio({ on: e.target.checked }); if (e.target.checked) preview(); }} /></label>
      <div className="sheet-volume sheet-music">
        <label htmlFor="settings-music">配乐</label><output htmlFor="settings-music">{musicVolume}%</output>
        <input id="settings-music" type="range" min="0" max="100" step="5" value={musicVolume} disabled={!audio.on} aria-label="配乐音量" onChange={e => setAudio({ musicVol: Number(e.target.value) / 100 })} />
      </div>
      <div className="sheet-volume">
        <label htmlFor="settings-volume">音效</label><output htmlFor="settings-volume">{volume}%</output>
        <input id="settings-volume" type="range" min="0" max="100" step="5" value={volume} disabled={!audio.on} aria-label="音效音量" onChange={e => setAudio({ vol: Number(e.target.value) / 100 })} onPointerUp={preview} onKeyUp={e => { if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown','Home','End'].includes(e.key)) preview(); }} />
        <button type="button" className="sheet-audition" aria-label="试听音效" title="试听音效" data-sfx="none" disabled={!audio.on || !volume} onClick={preview}><UiIcon name="play" size={16} /></button>
      </div>
      <div className="sheet-volume">
        <label htmlFor="settings-voice">报牌</label><output htmlFor="settings-voice">{voiceVolume}%</output>
        <input id="settings-voice" type="range" min="0" max="100" step="5" value={voiceVolume} disabled={!audio.on} aria-label="报牌音量" onChange={e => setAudio({ voiceVol: Number(e.target.value) / 100 })} />
        <button type="button" className="sheet-audition" aria-label="试听报牌" title="试听报牌" data-sfx="none" disabled={!audio.on || !voiceVolume} onClick={previewVoice}><UiIcon name="play" size={16} /></button>
      </div>
      <div className="sheet-volume">
        <label htmlFor="settings-role-voice">台词</label><output htmlFor="settings-role-voice">{roleVolume}%</output>
        <input id="settings-role-voice" type="range" min="0" max="100" step="5" value={roleVolume} disabled={!audio.on} aria-label="角色台词音量" onChange={e=>setAudio({skillVol:Number(e.target.value)/100})}/>
        {voiceCharacter&&<button type="button" className="sheet-audition" aria-label="试听角色台词" title="试听角色台词" data-sfx="none" disabled={!audio.on||!roleVolume} onClick={()=>playVoice(`${voiceCharacter.id}/${voiceCharacter.voices![0].id}`)}><UiIcon name="play" size={16}/></button>}
      </div>
      <label className="sheet-toggle"><span>减少动态效果</span><input type="checkbox" checked={reduced} onChange={e => onReduced(e.target.checked)} /></label>
      {children}
    </div>
  </section>;
}
