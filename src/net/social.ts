import { request } from './account';
import type { FriendAction, FriendEntry, FriendKind, Listing, PlayerCard, PlayerMatch, Relationship } from '../../contracts/social';
export const readPlayer = (uid: string) => request<{ player: PlayerCard }>(`/players/${encodeURIComponent(uid)}`);
export const searchPlayers = (kind: 'uid' | 'nickname', query: string, offset = 0) => request<Listing<PlayerMatch>>(`/players?kind=${kind}&q=${encodeURIComponent(query)}&offset=${offset}`);
export const readFriends = (kind: FriendKind, offset = 0) => request<Listing<FriendEntry>>(`/friends?kind=${kind}&offset=${offset}`);
export const changeFriend = (uid: string, action: FriendAction, csrf: string) => request<{ relationship: Relationship }>(`/friends/${encodeURIComponent(uid)}`, { action }, csrf);

export const playerInviteURL = (uid: string) => `${location.origin}/?player=${encodeURIComponent(uid)}`;
export async function copyText(text: string) {
  try { await navigator.clipboard.writeText(text); return; } catch { /* Older browsers may require the selection fallback. */ }
  const active = document.activeElement;
  const input = document.createElement('textarea'); input.value = text; input.readOnly = true;
  input.style.cssText = 'position:fixed;left:-9999px;top:0'; document.body.append(input); input.select();
  try { if (!document.execCommand('copy')) throw new Error('复制失败，请手动选择并复制。'); }
  finally { input.remove(); if (active instanceof HTMLElement) active.focus(); }
}
