import {useEffect, useRef, useState} from 'react';
import {SheetClock} from '../online/DecisionClock';
import {CARD_DEFS, RANK_TEXT, SUIT_NAME} from '../game/cards';
import {huomoTakeable, nameOf, type Action} from '../game/reducer';
import type {GameState, SkillPrompt} from '../game/types';
import {CardFace} from './CardFace';

export function InkStudyPanel({state, huomoAsk, dispatch}: {state: GameState; huomoAsk: Extract<SkillPrompt, {type: 'huomo'}>; dispatch: (action: Action) => void}) {
  const HUMAN = huomoAsk.source;
  const panel = useRef<HTMLElement>(null);
  const [hmDrag, setHmDrag] = useState<string | null>(null);
  const [hmDrop, setHmDrop] = useState<string | null>(null);
  useEffect(() => {panel.current?.focus();}, []);
  const x = Math.max(0, state.players[HUMAN].hp);
  const prep = huomoAsk.when === 'prepare';
  const tgt = huomoAsk.target!;
  const hand = state.players[tgt].hand.filter((c) => !c.virtual);
  const top = prep && huomoAsk.order ? huomoAsk.order.map((id) => state.deck.find((c) => c.id === id)!).filter(Boolean) : [];
  const takeable = new Set(prep ? [] : huomoTakeable(state, HUMAN, tgt).map((c) => c.id));
  const pick = (id: string) => dispatch({ type: 'HUOMO_PICK', cardId: id });
  const cardBtn = (c: (typeof hand)[number], enabled: boolean, why?: string) => (
    <button key={c.id} type="button" className={`huomo-card ${c.ink ? 'is-ink' : ''} ${prep ? '' : 'take-mode'}`} aria-label={`${SUIT_NAME[c.suit]}${RANK_TEXT[c.rank]} ${CARD_DEFS[c.kind].name}`} aria-pressed={huomoAsk.picks.includes(c.id)} disabled={!enabled} title={enabled ? undefined : why} onClick={() => pick(c.id)}>
      <span className="huomo-face"><CardFace card={c} /></span>
      {c.ink && <i className="huomo-inkmark">墨</i>}
    </button>
  );
  return (
    <div className="ink-study-scrim"><section ref={panel} tabIndex={-1} className="huomo-panel card-choice-panel compact-ink" role="dialog" aria-modal="true" aria-label={prep ? '起笔' : '活墨'} onKeyDown={e => {
      if (e.key === 'Escape') {e.stopPropagation();dispatch({type:'HUOMO_SKIP'});return;}
      if (e.key !== 'Tab') return;
      const buttons = e.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)');
      if (!buttons.length) return;
      const first=buttons[0], last=buttons[buttons.length-1];
      if(e.shiftKey && (document.activeElement===first || document.activeElement===panel.current)){e.preventDefault();last.focus();}
      else if(!e.shiftKey && document.activeElement===last){e.preventDefault();first.focus();}
    }}>
      <SheetClock/>

        <div className="huomo-rows">
          <div className="huomo-row">
            <h3>{nameOf(state,tgt)}的手牌</h3>
            <div className="huomo-cards">
              {hand.map((c) => (prep ? cardBtn(c, !c.ink, '已经是墨水牌') : cardBtn(c, takeable.has(c.id), c.ink ? '此刻不能使用这张牌' : '不是墨水牌')))}
              {!hand.length && <span className="huomo-empty">没有手牌</span>}
            </div>
          </div>
          {prep && !!top.length && (
            <div className="huomo-row">
              <h3>牌堆顶 <small>拖动调序</small></h3>
              <div className="huomo-cards">
                {top.map((c, i) => (
                  <div
                    key={c.id}
                    className={`huomo-slot${hmDrag === c.id ? ' is-drag-source' : ''}${hmDrop === c.id && hmDrag !== c.id ? ' is-drop-target' : ''}`}
                    draggable={top.length > 1}
                    onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', c.id); setHmDrag(c.id); setHmDrop(null); }}
                    onDragOver={(e) => { if (!hmDrag) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setHmDrop(c.id); }}
                    onDrop={(e) => { e.preventDefault(); if (hmDrag && e.dataTransfer.getData('text/plain') === hmDrag) dispatch({ type: 'HUOMO_REORDER', cardId: hmDrag, targetId: c.id }); setHmDrag(null); setHmDrop(null); }}
                    onDragEnd={() => { setHmDrag(null); setHmDrop(null); }}
                    onKeyDown={(e) => { if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return; e.preventDefault(); e.stopPropagation(); dispatch({ type: 'HUOMO_MOVE', cardId: c.id, dir: e.key === 'ArrowLeft' ? -1 : 1 }); }}
                  >
                    <span className="huomo-pos">{i + 1}</span>
                    {cardBtn(c, !c.ink, '已经是墨水牌')}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      <div className="huomo-actions">
        {prep ? (
          <button type="button" className="btn btn-primary" onClick={() => dispatch({ type: 'HUOMO_CONFIRM' })}>
            确定（污染 {huomoAsk.picks.length}/{x}）
          </button>
        ) : (
          <button type="button" className="btn btn-primary" disabled={!huomoAsk.picks.length} title={!huomoAsk.picks.length ? '选择一张可用的墨水牌' : undefined} onClick={() => dispatch({ type: 'HUOMO_CONFIRM' })}>
            使用这张墨水牌
          </button>
        )}
        <button type="button" className="btn btn-secondary" onClick={() => dispatch({ type: 'HUOMO_SKIP' })}>{prep ? '不污染' : '看完了'}</button>
      </div>
    </section></div>
  );
}
