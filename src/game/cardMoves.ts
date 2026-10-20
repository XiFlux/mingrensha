import type { CardMove } from './types';

/** 飞牌的当前观看权限；隐藏手牌前段永不公开，墨水限制延续至入手。 */
export function transferPresentation(e: CardMove, progress: number, viewerIsShinji: boolean): 'back' | 'face' | 'ink' {
  const publicSource = e.from.area !== 'hand' && e.from.area !== 'deck';
  if (progress < .78) return publicSource ? 'face' : 'back';
  if (e.to.area === 'discard') return 'face';
  if (e.to.pid !== 0) return 'back';
  return e.card.ink && !viewerIsShinji ? 'ink' : 'face';
}
