/**
 * 水墨化开遮罩：中心实、边缘不规则地晕开。
 * 二维牌面用作 CSS mask-image，三维桌面卡牌贴图用作 destination-in 遮罩，两处共用。
 */
function rand(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

let cached: HTMLCanvasElement | null = null;

export function inkMaskCanvas(): HTMLCanvasElement {
  if (cached) return cached;
  const W = 512;
  const H = 512;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const r = rand(1931);

  // 主体：略小于画幅的圆角块，先模糊得到柔和衰减
  g.filter = 'blur(26px)';
  g.fillStyle = '#fff';
  g.beginPath();
  g.ellipse(W / 2, H / 2, W * 0.42, H * 0.42, 0, 0, Math.PI * 2);
  g.fill();
  g.fillRect(W * 0.14, H * 0.14, W * 0.72, H * 0.72);

  // 边缘的墨团：大小不一，向外渗开
  g.filter = 'blur(10px)';
  for (let i = 0; i < 70; i++) {
    const a = r() * Math.PI * 2;
    const rad = 0.36 + r() * 0.12;
    const x = W / 2 + Math.cos(a) * W * rad;
    const y = H / 2 + Math.sin(a) * H * rad;
    const s = 14 + r() * 46;
    g.globalAlpha = 0.45 + r() * 0.5;
    g.beginPath();
    g.ellipse(x, y, s, s * (0.5 + r() * 0.8), r() * Math.PI, 0, Math.PI * 2);
    g.fill();
  }
  // 细碎的飞白
  g.filter = 'blur(2px)';
  for (let i = 0; i < 260; i++) {
    const a = r() * Math.PI * 2;
    const rad = 0.4 + r() * 0.12;
    const x = W / 2 + Math.cos(a) * W * rad;
    const y = H / 2 + Math.sin(a) * H * rad;
    g.globalAlpha = 0.2 + r() * 0.5;
    g.beginPath();
    g.arc(x, y, 1 + r() * 4, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;
  g.filter = 'none';
  cached = c;
  return c;
}

let url: string | null = null;
export function inkMaskUrl() {
  if (!url) url = inkMaskCanvas().toDataURL('image/png');
  return url;
}

/** 在根元素上挂载 --ink-mask 变量，供牌面 CSS 使用 */
export function installInkMask() {
  document.documentElement.style.setProperty('--ink-mask', `url(${inkMaskUrl()})`);
}
