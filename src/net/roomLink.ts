import type { RoomMode } from '../../contracts/room';

export const roomModes: Record<RoomMode, string> = {
  identity5: '五人暗局', team4: '多人协作 · 2v2', landlord3: '活动场 · 斗地主',
};
export const isRoomMode = (value: string | null): value is RoomMode =>
  value === 'identity5' || value === 'team4' || value === 'landlord3';

export function roomPath(mode: RoomMode, code?: string) {
  const query = new URLSearchParams({view: 'online', table: mode});
  if (code) query.set('room', code);
  return '/?' + query;
}
