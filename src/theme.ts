/** 统一色板与字体（CSS 侧同名变量见 styles/tokens.css） */
export const COLORS = {
  felt: '#153D33',
  walnut: '#34231C',
  brass: '#B59860',
  ivory: '#E8DCC5',
  vermilion: '#963D36',
};

export const FONT_SERIF = '"Noto Serif SC", "Source Han Serif SC", "SimSun", "Songti SC", serif';
export const FONT_BRUSH = '"Ma Shan Zheng", "STXingkai", "KaiTi", serif';
export const FONT_DECO = '"ZCOOL XiaoWei", "Noto Serif SC", serif';
export const FONT_SANS ='"Noto Sans SC", "Microsoft YaHei", "PingFang SC", sans-serif';

/** 动画时长（毫秒）。减少动态效果时统一压缩 */
export const MOTION = {
  feedback: 180,
  fly: 380,
  aiStep: 650,
};

/** 调试用：地址栏加 ?fxslow=5 可把特效放慢 5 倍以便逐帧检查 */
export const FX_SLOW = Math.max(1, Number(new URLSearchParams(location.search).get('fxslow')) || 1);
