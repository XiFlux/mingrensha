import type { CardMove } from './types';

/** 楼与手牌都是私有区；成为公开使用/装备后才展示实际牌面。 */
export function transferPresentation(e: CardMove, progress: number, viewerCanReadInk: boolean, viewer=0): 'back' | 'face' | 'ink' {
  if(e.reason==='equip'||e.reason==='use'||e.to.area==='table')return 'face';
  if (e.reason === 'flood' && e.from.pid === viewer && progress < .78) return e.card.ink && !viewerCanReadInk && e.from.area === 'hand' ? 'ink' : 'face';
  const publicSource = e.from.area !== 'hand' && e.from.area !== 'deck' && e.from.area !== 'building';
  if (progress < .78) return publicSource ? 'face' : 'back';
  if (e.to.area === 'discard') return 'face';
  // 楼的接收者只能看自己的普通牌；读墨也不赋予观看别人的楼的权限。
  if (e.to.pid !== viewer) return 'back';
  return e.card.ink && !viewerCanReadInk ? 'ink' : 'face';
}
