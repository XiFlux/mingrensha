import { useLayoutEffect, useRef } from 'react';
import { TEAM_NAMES } from '../game/modes';
import { ROLES } from '../game/roles';
import type { Team } from '../game/types';
import { RoleBadge, type BadgeRole } from './RoleBadge';
import '../styles/seat-insignia.css';

const emblems: Record<Team, string> = {
  // A gabled manor and ears of grain distinguish the two sides of a landlord table.
  landlord: 'M3 10.2 12 5l9 5.2M5.4 10.8h13.2M6.7 11.5v6.2m3.5-6.2v6.2m3.6-6.2v6.2m3.5-6.2v6.2M4.3 18.8h15.4',
  farmers: 'M6.5 20.2 17.8 5.9M10 16.1c-3.6-.1-4.6-2.1-4.6-4.7 2.9.1 4.5 1.8 4.6 4.7Zm2.6-3.3c-2.8-.8-3.7-2.7-3.3-5.3 2.7.9 3.9 2.8 3.3 5.3Zm-2.4 3.8c2.9-1.9 4.9-1.8 6.5-.8-1.1 2.4-3.5 3.1-6.5.8Zm3-4c2.4-2 4.3-2.3 6.4-1.6-1 2.5-3.3 3.5-6.4 1.6Zm2.1-3.7c-.4-2.7 1-4.5 3.8-5.3.2 2.9-1.1 4.6-3.8 5.3Z',
  alpha: 'm3.6 13.2 8.4-7.4 8.4 7.4M5.9 16.7 12 11.2l6.1 5.5M10.5 18.8l1.5-1.5 1.5 1.5',
  beta: 'm3.6 10.8 8.4 7.4 8.4-7.4M5.9 7.3l6.1 5.5 6.1-5.5M10.5 5.2 12 6.7l1.5-1.5',
};

function isTeam(role: BadgeRole): role is Team {
  return Object.prototype.hasOwnProperty.call(TEAM_NAMES, role);
}

interface Props {
  role: BadgeRole;
  guessed?: boolean;
  seat: number;
  characterName: string;
  onGuess?: (anchor: HTMLButtonElement) => void;
  open: boolean;
  connected: boolean;
  reduced: boolean;
}

/** Uses the role already visible to this viewer, including a private guess. */
export function SeatInsignia({ role, guessed = false, seat, characterName, onGuess, open, connected, reduced }: Props) {
  const team = isTeam(role);
  const name = team ? TEAM_NAMES[role] : role === 'hidden' ? '身份未知' : ROLES[role].name;
  const description = `${seat}号位 · ${guessed ? '猜测：' : ''}${name}`;
  const device = useRef<HTMLSpanElement>(null);
  const privateRole = Boolean(onGuess);
  const previous = useRef({ privateRole, connected, seat });
  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = { privateRole, connected, seat };
    if (reduced || !connected || !before.connected || !before.privateRole || privateRole || !open || before.seat !== seat) return;
    const animation = device.current?.animate([
      { transform: 'perspective(160px) rotateY(72deg) scale(.92)', filter: 'brightness(.75)' },
      { transform: 'perspective(160px) rotateY(-7deg) scale(1.05)', filter: 'brightness(1.28)', offset: .62 },
      { transform: 'none', filter: 'none' },
    ], { duration: 460, easing: 'ease-out' });
    return () => animation?.cancel();
  }, [privateRole, open, connected, seat, reduced]);

  const insignia = <span role="img" aria-label={description} title={description}
    className={`seat-insignia insignia-${role}${team ? ' team-badge' : ''}${guessed ? ' insignia-guess' : ''}`}>
    <span className="insignia-wing" aria-hidden="true">
      <span className="insignia-enamel">
        {team && <b className="insignia-name">{name}</b>}
        <span className="insignia-number">{String(seat).padStart(2, '0')}</span>
      </span>
    </span>
    <span ref={device} className="insignia-device" aria-hidden="true">
      {team ? <span className="insignia-coin">
        <svg viewBox="0 0 24 24" focusable="false" aria-hidden="true">
          <path d={emblems[role]} fill="none" stroke="currentColor" strokeWidth={role === 'farmers' ? 1.55 : 1.8} strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span> : <RoleBadge role={role} guessed={guessed} />}
    </span>
  </span>;
  if (!onGuess) return <span className="seat-role-static">{insignia}</span>;
  return <button type="button" className="seat-role-button"
    onClick={event => { event.stopPropagation(); onGuess(event.currentTarget); }}
    onKeyDown={event => { if (event.key === ' ') event.stopPropagation(); }}
    aria-label={`标注${characterName}身份，${guessed ? `当前猜测${name}` : '尚未猜测'}`}
    aria-haspopup="dialog" title={guessed ? `你的猜测：${name}，点击修改` : '身份未公开，点击添加你的猜测'}>
    {insignia}
  </button>;
}
