/** 视觉时钟独立于规则结算；任务结局演出持续 3 秒。 */
export const CUTIN_MS = 3000;
export const SWEEP_START_MS = 620;
export const SWEEP_END_MS = 2170;
export const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
export function sweepFront(ms: number, width: number) {
  return (-.2 + 1.45 * clamp01((ms - SWEEP_START_MS) / (SWEEP_END_MS - SWEEP_START_MS))) * width;
}
export function wipeMask(front: number, left: number, width: number, inverse = false) {
  const edge = (front - left) / Math.max(1, width) * 100;
  return `linear-gradient(90deg, ${inverse ? 'transparent' : '#000'} ${edge - 7}%, ${inverse ? '#000' : 'transparent'} ${edge + 7}%)`;
}
