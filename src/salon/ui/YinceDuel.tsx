import { useEffect, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { CARD_DEFS, RANK_TEXT, SUIT_NAME, SUIT_SYMBOL } from '../game/cards';
import { charOf, displayOf, formOf } from '../game/characters';
import type { BoardCue, Card, Player, Suit } from '../game/types';
import { cardScene } from './CardFace';
import '../styles/yince-duel.css';

type DuelCue = Extract<BoardCue, {kind:'yince'}>;
const revealAt = 1000, verdictAt = 2000;
const duelEnd = (reduced:boolean) => reduced ? 1800 : 3100;
export const yinceDuration = (won:boolean, reduced:boolean) => duelEnd(reduced) + (won ? 760 : 0);

function Contestant({player, cards, suit, revealed, won}: {
  player:Player; cards:Pick<Card,'kind'|'rank'>[]; suit:Suit; revealed:boolean; won:boolean;
}) {
  const actor = displayOf(player.charId, formOf(player));
  return <div className="yince-contestant" data-winner={won || undefined}>
    <h3>{actor.name}</h3>
    <div className="yince-portrait">
      <img src={actor.portrait} alt="" style={{objectPosition:charOf(player.charId).focus}} />
      {won && <strong className="yince-seal" aria-label={actor.name+'胜'}>胜</strong>}
    </div>
    {revealed && <div className="yince-hand" aria-label={actor.name+'弃置'+cards.length+'张'}>
      <div className="yince-faces" data-dense={cards.length>6 || undefined} style={{'--columns':Math.max(1,Math.min(cards.length,7))} as CSSProperties}>
        {cards.map((c,i)=><span className="yince-card" key={i} data-red={suit==='heart'||suit==='diamond'||undefined}
          style={{'--order':Math.min(i,6)} as CSSProperties} aria-label={RANK_TEXT[c.rank]+SUIT_SYMBOL[suit]+CARD_DEFS[c.kind].name}>
          <img src={cardScene(c.kind)} alt="" />
          <b>{RANK_TEXT[c.rank]}{SUIT_SYMBOL[suit]}</b><small>{CARD_DEFS[c.kind].name}</small>
        </span>)}
      </div>
      <span className="yince-count">{cards.length}<small> 张</small></span>
    </div>}
  </div>;
}

export function YinceDuel({cue,started,reduced,players}: {
  cue:DuelCue; started:number; reduced:boolean; players:Player[];
}) {
  const [,setStep] = useState(0);
  useEffect(() => {
    const milestones = reduced ? [duelEnd(true)] : [revealAt, verdictAt, duelEnd(false)];
    const timers = milestones.map((t,i)=>window.setTimeout(()=>setStep(i+1),Math.max(0,started+t-performance.now())+2));
    return () => timers.forEach(window.clearTimeout);
  },[started,reduced]);
  const contest=cue.contest;
  const elapsed=performance.now()-started;
  const revealed=reduced || elapsed>=revealAt, verdict=reduced || elapsed>=verdictAt;
  if (elapsed>=duelEnd(reduced)) {
    const victim=document.querySelector(`[data-pid="${cue.pid}"] .seat-frame`);
    return victim && cue.own>cue.opposing ? createPortal(
      <span className="yince-heal" data-still={reduced||undefined} role="status" aria-label="回复一点体力">+1</span>, victim
    ) : null;
  }
  const left=contest && players[contest.cai], right=contest && players[contest.opponent];
  if (!contest || !left || !right) {
    const result = cue.own > cue.opposing ? '蔡元培胜 · 体力 +1' : cue.own === cue.opposing ? '平局 · 未回复体力' : '伤害来源胜 · 未回复体力';
    return <section className="yince-duel yince-summary" data-cue="yince" role="status" aria-label="隐恻较量">
      <header><span>{SUIT_SYMBOL[cue.suit]}</span>{SUIT_NAME[cue.suit]} · 隐恻</header>
      <p>蔡元培弃 {cue.own} 张 · 伤害来源弃 {cue.opposing} 张</p><strong>{result}</strong>
    </section>;
  }
  return <section className="yince-duel" data-cue="yince" data-still={reduced||undefined} aria-label="隐恻较量" role="status">
    <header><span>{SUIT_SYMBOL[cue.suit]}</span>隐恻</header>
    <div className="yince-match">
      <Contestant player={left} cards={contest.ownCards} suit={cue.suit} revealed={revealed} won={verdict&&cue.own>cue.opposing}/>
      <i className="yince-vs">{verdict && cue.own===cue.opposing ? '平局' : 'VS'}</i>
      <Contestant player={right} cards={contest.opponentCards} suit={cue.suit} revealed={revealed} won={verdict&&cue.opposing>cue.own}/>
    </div>
  </section>;
}
