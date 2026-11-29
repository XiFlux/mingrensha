import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { DecisionClock, type ClockView } from '../online/DecisionClock';
import { playSfx } from '../audio/sfx';
import { CARD_DEFS, RANK_TEXT, SUIT_NAME } from '../game/cards';
import { MAX_MULLIGANS } from '../game/reducer';
import type { Card } from '../game/types';
import { CardFace } from './CardFace';
import { UiIcon } from './UiIcon';
import './opening-hand.css';

type Choose = () => void | Promise<void>;
interface Props {
  cards: Card[];
  clock?: ClockView;
  isInkHidden: (card: Card) => boolean;
  used: number;
  mine: boolean;
  waitingFor: string;
  reduced: boolean;
  online: boolean;
  canAct: boolean;
  onRedraw: Choose;
  onKeep: Choose;
}

export function OpeningHand({cards, clock, isInkHidden, used, mine, waitingFor, reduced, online, canAct, onRedraw, onKeep}: Props) {
  const remaining = MAX_MULLIGANS - used;
  const [sending, setSending] = useState(false);
  const inFlight = useRef(false);
  const title = useRef<HTMLHeadingElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  const lastUsed = useRef(used);
  const names = cards.map(c => isInkHidden(c) ? '墨水牌' : `${SUIT_NAME[c.suit]}${RANK_TEXT[c.rank]} ${CARD_DEFS[c.kind].name}`);

  useEffect(() => { title.current?.focus({preventScroll:true}); }, [mine]);
  useEffect(() => {
    if (mine && used > lastUsed.current) {
      playSfx('draw');
      if (remaining === 0) keep.current?.focus({preventScroll:true});
    }
    lastUsed.current = used;
  }, [mine, used, remaining]);

  async function choose(action: Choose) {
    if (!mine || !canAct || inFlight.current) return;
    inFlight.current = true;
    try {
      const result = action();
      if (result) {
        setSending(true);
        await result;
      }
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  }

  return <div className={`opening-hand-scrim${reduced ? ' reduced' : ''}`}>
    <section className="opening-hand-panel" role="dialog" aria-modal={!online} aria-labelledby="opening-hand-title">
      <h2 tabIndex={-1} ref={title} id="opening-hand-title">起手牌</h2>
      {clock&&<DecisionClock {...clock} placement="sheet"/>}
      <div className="opening-hand-scroll">
        <ul className="opening-hand-cards" aria-label="你的起手牌">
          {cards.map((card, index) => <li key={card.id} aria-label={names[index]}
            style={{'--deal-delay':`${Math.min(index,6)*32}ms`} as CSSProperties}>
            <div aria-hidden="true">{isInkHidden(card) ? <div className="card-face card-ink-hidden"><span className="ink-blot"/><b>墨</b></div> : <CardFace card={card}/>}</div>
          </li>)}
        </ul>
      </div>
      {mine ? <div className="opening-hand-actions">
        <button type="button" className="btn btn-secondary opening-hand-redraw" aria-label="刷牌" aria-describedby="opening-hand-count"
          title={`重抽整手，剩余 ${remaining} 次`} data-sfx="none" disabled={!canAct || !remaining}
          aria-disabled={sending || !canAct || !remaining}
          onClick={event => { if (event.detail < 2 && remaining) void choose(onRedraw); }}>
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 7h3c4 0 7 10 12 10h3m-4-3 4 3-4 3M3 17h3c2 0 4-3 5-5m2-3c2-2 3-2 5-2h3m-4-3 4 3-4 3"/></svg>
          刷牌 <span className="opening-hand-count" aria-hidden="true">{remaining}/{MAX_MULLIGANS}</span>
        </button>
        <button type="button" className="btn btn-primary" ref={keep} disabled={!canAct} aria-disabled={sending || !canAct}
          onClick={event => { if (event.detail < 2) void choose(onKeep); }}><UiIcon name="check" size={18}/>保留手牌</button>
        <span id="opening-hand-count" className="opening-hand-sr" role="status">{used ? `已换牌，${names.join('、')}。` : ''}可整手重抽，剩余 {remaining} 次</span>
      </div> : <p className="opening-hand-wait" role="status">等待{waitingFor}确认手牌</p>}
    </section>
  </div>;
}
