export function RoomEmblem({ family }: { family: 'identity' | 'team' | 'event' }) {
  return <svg className="room-emblem" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
    <path className="room-emblem-rim" d="M16 2h16l14 14v16L32 46H16L2 32V16Z"/>
    <g fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinejoin="round" strokeLinecap="round">
      {family === 'identity' && <><path d="M8 26q16-8 32 0-16 5-32 0Z" fill="currentColor"/><path d="m14 21 3-10 6 3 7-3 4 10q-10-3-20 0Z" fill="currentColor"/><path d="m16 31 7 2m2 0 7-2"/></>}
      {family === 'team' && <><path d="m13 17 8-4 9 9-7 7-10-10Z"/><path d="m35 31-8 4-9-9 7-7 10 10Z"/><path d="m9 15 4-4m22 26 4-4"/></>}
      {family === 'event' && <><path d="m13 32-5-17 10-3 2 5m10-5 8 2-4 17"/><path d="M18 13h13v23H18z"/><path fill="currentColor" strokeWidth="1" d="m24.5 19 3.4 5.5-3.4 5.5-3.4-5.5Z"/></>}
    </g>
  </svg>;
}
