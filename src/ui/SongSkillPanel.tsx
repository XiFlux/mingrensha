import { useEffect, useRef, useState } from 'react';
import { CARD_DEFS, RANK_TEXT, SUIT_SYMBOL } from '../game/cards';
import { equipList, HUMAN, nameOf, type Action } from '../game/reducer';
import type { GameState } from '../game/types';
import { CardFace } from './CardFace';

export function SongSkillPanel({ state, dispatch }: { state: GameState; dispatch: (a: Action) => void }) {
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
  return <div className="song-skill-overlay"><section className="song-skill-panel" role="dialog" aria-modal="true" aria-label={pr.type === 'wanzun' ? '挽尊置底选择' : pr.stage === 'choose' ? '慈幼选择牌堆位置' : '慈幼排列与发放'} ref={ref} onKeyDown={e => {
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
    {pr.type === 'wanzun' ? <>
      <header><span className="song-kicker">{nameOf(state, pr.source)} · 挽尊</span><h2>选择一张牌置于牌堆底</h2><p>从你的手牌或装备中选择，背面朝上置底。</p></header>
      <div className="song-contributions">{(['hand', 'equip'] as const).map(area => <div className="song-area" key={area}><h3>{area === 'hand' ? '手牌区' : '装备区'}</h3><div className="song-card-list">{(area === 'hand' ? human.hand : equipList(human)).map(c => <button type="button" key={c.id} className="song-donate-card" aria-label={`选择置底：${SUIT_SYMBOL[c.suit]}${RANK_TEXT[c.rank]}${CARD_DEFS[c.kind].name}`} aria-pressed={pr.selectedId === c.id} onClick={() => dispatch({ type: 'WANZUN_SELECT', cardId: c.id })}><CardFace card={c} /></button>)}{!(area === 'hand' ? human.hand : equipList(human)).length && <span className="song-empty-area">无牌</span>}</div></div>)}</div>
      <footer><p>选定后可换选；Esc 清除当前选择。</p><button className="btn btn-primary" type="button" disabled={!pr.selectedId} title={pr.selectedId ? undefined : '请先选择一张牌'} onClick={() => dispatch({ type: 'WANZUN_CONFIRM' })}>确认置底</button></footer>
    </> : pr.stage === 'choose' ? <>
      <header><span className="song-kicker">宋美龄 · 慈幼</span><h2>选择展示牌顶或牌底</h2><p>此次有 <strong>{pr.count}</strong> 张牌置入牌堆。可展示同等张数的牌，再排列发放。</p></header>
      <p className="song-recipient-summary">{new Set(pr.recipients).size === 1 ? `只有${nameOf(state, pr.recipients[0])}符合收牌条件：展示的牌将全部交给${nameOf(state, pr.recipients[0])}。` : `发放座次：${pr.recipients.map(id => nameOf(state, id)).join(' → ')}，循环至发完。`}</p>
      <footer className="song-choice-buttons"><button className="btn btn-primary" type="button" onClick={() => dispatch({ type: 'CIYOU_CHOOSE', end: 'top' })}>展示牌顶</button><button className="btn btn-primary" type="button" onClick={() => dispatch({ type: 'CIYOU_CHOOSE', end: 'bottom' })}>展示牌底</button><button className="btn btn-secondary" type="button" onClick={() => dispatch({ type: 'CIYOU_CHOOSE', end: null })}>不发动慈幼</button></footer>
    </> : new Set(pr.recipients).size === 1 ? <>
      {/* 只有一名收牌人：排序不改变归属，不再要求拖动 */}
      <header><span className="song-kicker">宋美龄 · 慈幼 · 牌堆{pr.end === 'top' ? '顶' : '底'}</span><h2>这 {pr.cards.length} 张牌全部交给{nameOf(state, pr.recipients[0])}</h2><p>只有{nameOf(state, pr.recipients[0])}符合收牌条件，顺序不影响归属。</p></header>
      <ol className="song-order-list">{pr.cards.map((c, i) => <li className="song-order-item" key={c.id}><span className="song-recipient">{i + 1}</span><span className="song-revealed-card" aria-label={`${SUIT_SYMBOL[c.suit]}${RANK_TEXT[c.rank]}${CARD_DEFS[c.kind].name}`}><CardFace card={c} /></span></li>)}</ol>
      <footer><p>共 {pr.cards.length} 张。</p><button type="button" className="btn btn-primary" onClick={() => dispatch({ type: 'CIYOU_CONFIRM' })}>全部收取</button></footer>
    </> : <>
      <header><span className="song-kicker">宋美龄 · 慈幼 · 牌堆{pr.end === 'top' ? '顶' : '底'}</span><h2>拖动卡牌，调整发放顺序</h2><p id="song-drag-instructions">按住牌面拖到目标位置，松开即可排序。左至右依次发放，上方显示收牌角色。</p></header>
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
        <button type="button" className="song-revealed-card" draggable={pr.cards.length > 1} aria-label={`第${i + 1}张：${SUIT_SYMBOL[c.suit]}${RANK_TEXT[c.rank]}${CARD_DEFS[c.kind].name}，可拖动排序`} aria-describedby="song-drag-instructions" onDragStart={e => {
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
        <span className="song-drag-hint" aria-hidden="true">{dropId === c.id && draggedId !== c.id ? '松开放在这里' : draggedId === c.id ? '正在拖动' : '拖动排序'}</span>
      </li>)}</ol>
      <p className="song-order-announcement" role="status" aria-live="polite">{announcement}</p>
      <footer><p>共 {pr.cards.length} 张 · 也可聚焦牌面，用 ← → 调序。</p><button type="button" className="btn btn-primary" disabled={!!draggedId} onClick={() => dispatch({ type: 'CIYOU_CONFIRM' })}>确认发放</button></footer>
    </>}
  </section></div>;
}
