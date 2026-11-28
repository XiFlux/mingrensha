import {SheetClock} from '../online/DecisionClock';
import '../styles/card-choice-panel.css';
import { useEffect, useRef, useState } from 'react';
import { CARD_DEFS, RANK_TEXT, SUIT_SYMBOL } from '../game/cards';
import { equipList, humanId, inkHidden, nameOf, type Action } from '../game/reducer';
import type { GameState } from '../game/types';
import { SkillPlate } from './SkillStudio';
import { CardFace } from './CardFace';

export function SongSkillPanel({ state, dispatch }: { state: GameState; dispatch: (a: Action) => void }) {
 const HUMAN = humanId(state);
  const pr = state.skillPrompt;
  const contributing = pr?.type === 'wanzun' && pr.queue[0] === HUMAN;
  const ciyou = pr?.type === 'ciyou' && pr.source === HUMAN;
  const ref = useRef<HTMLElement>(null);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dropId, setDropId] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const clearDrag = () => { setDraggedId(null); setDropId(null); };
  const stage = contributing ? 'wanzun' : ciyou ? pr.stage : null;
  useEffect(() => { ref.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus(); }, [stage]);
  if (!contributing && !ciyou) return null;
  const human = state.players[HUMAN];
  return <div className="song-skill-overlay"><section className="song-skill-panel card-choice-panel skill-workbench" role="dialog" aria-modal="true" aria-label={pr.type === 'wanzun' ? '挽尊置底选择' : pr.stage === 'choose' ? '慈幼选择牌堆位置' : '慈幼排列与发放'} ref={ref} onKeyDown={e => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      if (ciyou && pr.stage === 'choose') dispatch({ type: 'CIYOU_CHOOSE', end: null });
      else if (contributing && pr.selectedId) dispatch({ type: 'WANZUN_SELECT', cardId: pr.selectedId });
    }
    if (e.key === 'Tab') {
      const buttons = [...ref.current!.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
      const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); buttons[buttons.length - 1]?.focus(); }
      else if (!e.shiftKey && i === buttons.length - 1) { e.preventDefault(); buttons[0]?.focus(); }
    }
  }}>
    <SheetClock/>
    {pr.type === 'wanzun' ? <>
      <SkillPlate character="songml" title="挽尊" note={pr.selectedId?'已封好一张，确认后置于牌底。':'选一张手牌或装备，背面朝上置底。'}>
        <span className="invitation-slots"><span className={pr.selectedId?'addressed':''}>{nameOf(state,HUMAN)} · {pr.selectedId?'已封缄':'待封缄'}</span></span>
      </SkillPlate>
      <div className="song-contributions">{(['hand', 'equip'] as const).filter(area => (area === 'hand' ? human.hand : equipList(human)).length > 0).map(area => <div className="song-area" key={area}><h3>{area === 'hand' ? '手牌区' : '装备区'}</h3><div className="song-card-list">{(area === 'hand' ? human.hand : equipList(human)).map((c,i) => {
        const concealed=area==='hand'&&inkHidden(state,HUMAN,c);
        return <button type="button" key={c.id} className="song-donate-card" aria-label={concealed?`选择置底：墨水手牌 ${i+1}，看不清`:`选择置底：${SUIT_SYMBOL[c.suit]}${RANK_TEXT[c.rank]}${CARD_DEFS[c.kind].name}`} aria-pressed={pr.selectedId === c.id} onClick={() => dispatch({ type: 'WANZUN_SELECT', cardId: c.id })}>{concealed?<div className="card-face card-ink-hidden"><span className="ink-blot" aria-hidden/><b>墨</b></div>:<CardFace card={c} />}</button>;
      })}</div></div>)}</div>
      <footer><button className="btn btn-primary" type="button" disabled={!pr.selectedId} title={pr.selectedId ? undefined : '请先选择一张牌'} onClick={() => dispatch({ type: 'WANZUN_CONFIRM' })}>确认置底</button></footer>
    </> : pr.stage === 'choose' ? <>
      <SkillPlate character="songml" title="慈幼" note={`从牌堆一端展示 ${Math.min(pr.count,state.deck.length)} 张牌。`}/>
      <footer className="song-choice-buttons"><button className="btn btn-primary" type="button" onClick={() => dispatch({ type: 'CIYOU_CHOOSE', end: 'top' })}>展示牌顶</button><button className="btn btn-primary" type="button" onClick={() => dispatch({ type: 'CIYOU_CHOOSE', end: 'bottom' })}>展示牌底</button><button className="btn btn-secondary" type="button" onClick={() => dispatch({ type: 'CIYOU_CHOOSE', end: null })}>不发动慈幼</button></footer>
    </> : new Set(pr.recipients).size === 1 ? <>
      {/* 只有一名收牌人：排序不改变归属，不再要求拖动 */}
      <SkillPlate character="songml" title="慈幼" note={`${nameOf(state,pr.recipients[0])} 收取这 ${pr.cards.length} 张牌。`}/>
      <ol className="song-order-list">{pr.cards.map(c => <li className="song-order-item" key={c.id}><span className="song-recipient">{nameOf(state, pr.recipients[0])}</span><span className="song-revealed-card" aria-label={`${SUIT_SYMBOL[c.suit]}${RANK_TEXT[c.rank]}${CARD_DEFS[c.kind].name}`}><CardFace card={c} /></span></li>)}</ol>
      <footer><button type="button" className="btn btn-primary" onClick={() => dispatch({ type: 'CIYOU_CONFIRM' })}>全部收取</button></footer>
    </> : <>
      <SkillPlate character="songml" title="慈幼" note="拖动或用左右键排序，依座次发放。"/>
      <ol className={`song-order-list${draggedId ? ' is-dragging' : ''}`}>{pr.cards.map((c, i) => <li className={`song-order-item${draggedId === c.id ? ' is-drag-source' : ''}${dropId === c.id && draggedId !== c.id ? ' is-drop-target' : ''}`} key={c.id} onDragOver={e => {
        if (!draggedId) return;
        e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setDropId(c.id);
      }} onDrop={e => {
        e.preventDefault();
        if (draggedId && e.dataTransfer.getData('text/plain') === draggedId) {
          dispatch({ type: 'CIYOU_REORDER', cardId: draggedId, targetId: c.id });
          setAnnouncement(`已将卡牌移到第${i + 1}位。`);
        }
        clearDrag();
      }}>
        <span className="song-recipient">{i + 1} · {nameOf(state, pr.recipients[i % pr.recipients.length])}</span>
        <button type="button" className="song-revealed-card" draggable={pr.cards.length > 1} aria-label={`第${i + 1}张：${SUIT_SYMBOL[c.suit]}${RANK_TEXT[c.rank]}${CARD_DEFS[c.kind].name}，可拖动排序`} title="拖动排序，或用左右方向键调整" onDragStart={e => {
          e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', c.id);
          setDraggedId(c.id); setDropId(null);
        }} onDragEnd={clearDrag} onKeyDown={e => {
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
          e.preventDefault(); e.stopPropagation();
          const direction = e.key === 'ArrowLeft' ? -1 : 1;
          if (i + direction < 0 || i + direction >= pr.cards.length) return;
          dispatch({ type: 'CIYOU_MOVE', index: i, direction });
          setAnnouncement(`已将卡牌移到第${i + direction + 1}位。`);
        }}><CardFace card={c} /></button>
      </li>)}</ol>
      <p className="song-order-announcement" role="status" aria-live="polite">{announcement}</p>
      <footer><button type="button" className="btn btn-primary" disabled={!!draggedId} onClick={() => dispatch({ type: 'CIYOU_CONFIRM' })}>确认发放</button></footer>
    </>}
  </section></div>;
}
