import { useId } from 'react';
import '../styles/seat-turn-frame.css';

// One closed cut-corner rail. pathLength keeps the moving highlights in step at every seat size.
const RAIL = 'M50 1.4H94L99 6.4V133.6L94 138.6H6L1 133.6V6.4L6 1.4Z';

export function SeatTurnFrame({ id, name, phase, reduced }: {
  id: string;
  name: string;
  phase: string;
  reduced: boolean;
}) {
  const gilding = useId();
  return <span className="turn-engraving" id={id} role="img" aria-label={`${name}的回合，${phase}`}>
    <svg viewBox="0 0 100 140" preserveAspectRatio="none" fill="none" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={gilding} x1="0%" y1="0%" x2="88%" y2="100%">
          <stop stopColor="#fff0bc" />
          <stop offset=".32" stopColor="#e8b65c" />
          <stop offset=".56" stopColor="#a77837" />
          <stop offset=".8" stopColor="#fae9ab" />
          <stop offset="1" stopColor="#d29a43" />
        </linearGradient>
      </defs>
      <path className="turn-channel" d={RAIL} />
      <path className="turn-gilt" d={RAIL} stroke={`url(#${gilding})`} />
      <path className="turn-inlay" d="M4 21V8L8 4H23 M77 4H92L96 8V21 M96 119V132L92 136H77 M23 136H8L4 132V119" />
      {!reduced && <g className="turn-glints">
        <path className="turn-glint-tail" d={RAIL} pathLength="100" />
        <path className="turn-glint-head" d={RAIL} pathLength="100" />
      </g>}
      <path className="turn-finial" d="M40 1.4L45 2.3 50 6.3 55 2.3 60 1.4 54 0 50-2.4 46 0Z" />
      <path fill="#ffecb9" d="m50-.8 2.4 2.4L50 4l-2.4-2.4Z" />
    </svg>
    {phase !== '出牌阶段' && <span className="turn-phase-inlay" aria-hidden="true">{phase.replace(/阶段$/, '')}</span>}
  </span>;
}
