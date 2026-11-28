/** 派发动作前捕获真实可见起点；只保存屏幕坐标，不保存牌面或牌区状态。 */
export const transferAnchorSnapshots = new Map<string, { x: number; y: number }>();

/** Screen-space centers shared by both table renderers and the transfer layer. */
export const screenAnchors = { deck: { x: 0, y: 0 }, discard: { x: 0, y: 0 } };
