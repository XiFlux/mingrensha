import { useCallback, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { auditionVoice, type AuditionState } from '../audio/cardVoice';
import { getSfxPrefs, subscribeSfx, unlockAudio } from '../audio/sfx';
import { recordingFor,type Recording } from '../audio/skillLines';
import { charOf, displayOf } from '../game/characters';
import { UiIcon } from './UiIcon';
import '../styles/skill-voice.css';

export function SkillVoiceButton({ skill,characterId }: { skill: string; characterId:string }) {
  const [open, setOpen] = useState(false);
  const recording = recordingFor(characterId,skill);
  if (!recording) return null;
  const label = `试听${recording.name}台词`;
  return <>
    <button type="button" className="skill-speaker" aria-label={label} title={label}
      aria-haspopup="dialog" data-sfx="none" onClick={e => { e.stopPropagation(); unlockAudio(); setOpen(true); }}>
      <UiIcon name="sound" size={16} />
    </button>
    {open && createPortal(<VoiceSheet recording={recording} onClose={() => setOpen(false)} />, document.body)}
  </>;
}

function VoiceSheet({recording,onClose}:{recording:Recording;onClose:()=>void}) {
  const character = charOf(recording.character);
  const dialog = useRef<HTMLDialogElement>(null);
  const stop = useRef<(() => void) | undefined>();
  const [selected, setSelected] = useState(0);
  const [state, setState] = useState<AuditionState>('loading');
  const prefs = useSyncExternalStore(subscribeSfx, getSfxPrefs);
  const muted = !prefs.on || !prefs.skillVol;
  const titleId = useId();
  const form=recording.lines[selected]?.form;
  const portrait=displayOf(character.id,form??false);

  const play = useCallback((index: number) => {
    stop.current?.();
    setSelected(index);
    stop.current = auditionVoice(recording.lines[index].key, setState);
  }, [recording]);

  useLayoutEffect(() => {
    const sheet = dialog.current!;
    sheet.showModal();
    play(0);
    return () => { stop.current?.(); sheet.close(); };
  }, [play]);

  return <dialog ref={dialog} className="voice-sheet" aria-labelledby={titleId}
    onPointerDown={e => e.stopPropagation()} onKeyDown={e => e.stopPropagation()}
    onCancel={e => { e.preventDefault(); onClose(); }}
    onClick={e => { e.stopPropagation(); if (e.target === dialog.current) onClose(); }}>
    <div className="voice-sleeve">
      <header className="voice-header">
        <div className="voice-record" aria-hidden="true"><img src={portrait.portrait} alt="" style={{ objectPosition: character.focus }} /></div>
        <div><p>{portrait.name}</p><h2 id={titleId}>{recording.name}<small>台词</small></h2></div>
        <button className="voice-close" type="button" aria-label="关闭台词" onClick={onClose}><UiIcon name="close" size={17} /></button>
      </header>
      <div className="voice-lines">
        {recording.lines.map((line, index) => {
          const playing = index === selected && state === 'playing' && !muted;
          return <button key={line.key} type="button" className="voice-line" data-playing={playing || undefined}
            data-sfx="none" aria-label={`播放：${line.text}`} disabled={muted} onClick={() => play(index)}>
            <span className="voice-play" aria-hidden="true">{playing
              ? <span className="voice-meter"><i/><i/><i/></span> : <UiIcon name="play" size={16} />}</span>
            <span>{line.level!=null && <small className="voice-level">{['','一级','二级','三级'][line.level]??('等级 '+line.level)}</small>}{line.text}</span>
          </button>;
        })}
      </div>
      {muted ? <p className="voice-status" role="status">语音已静音</p>
        : state === 'unavailable' && <p className="voice-status" role="status">播放失败，点击台词重试</p>}
    </div>
  </dialog>;
}
