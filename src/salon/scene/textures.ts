import * as THREE from 'three';
import { CARD_DEFS, isRed, RANK_TEXT, SUIT_SYMBOL } from '../game/cards';
import type { Card } from '../game/types';
import { COLORS, FONT_BRUSH, FONT_DECO, FONT_SANS, FONT_SERIF } from '../theme';
import { SEAL_TEXT } from '../ui/CardFace';
import { inkMaskCanvas } from '../ui/inkMask';

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return { c, g: c.getContext('2d')! };
}

/** 简单可重复伪随机 */
function rand(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/** 绿呢：细纤维噪点 + 中央公共区的褪色黄铜装饰线 */
export function feltTexture() {
  const S = 1024;
  const { c, g } = canvas(S, S);
  g.fillStyle = COLORS.felt;
  g.fillRect(0, 0, S, S);
  const r = rand(7);
  const img = g.getImageData(0, 0, S, S);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (r() - 0.5) * 18;
    img.data[i] += n;
    img.data[i + 1] += n * 1.1;
    img.data[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
  // 纤维
  g.globalAlpha = 0.09;
  for (let i = 0; i < 9000; i++) {
    const x = r() * S;
    const y = r() * S;
    const a = r() * Math.PI;
    const l = 2 + r() * 7;
    g.strokeStyle = r() > 0.5 ? '#1e4036' : '#071510';
    g.lineWidth = 0.7;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    g.stroke();
  }
  g.globalAlpha = 1;
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** 桌面中央印花：公共出牌区的 Art Deco 外框（单独一张透明贴图） */
export function playAreaTexture() {
  const W = 1024;
  const H = 560;
  const { c, g } = canvas(W, H);
  g.strokeStyle = 'rgba(181,152,96,0.42)';
  g.lineWidth = 3;
  const rr = (x: number, y: number, w: number, h: number, cut: number) => {
    g.beginPath();
    g.moveTo(x + cut, y);
    g.lineTo(x + w - cut, y);
    g.lineTo(x + w, y + cut);
    g.lineTo(x + w, y + h - cut);
    g.lineTo(x + w - cut, y + h);
    g.lineTo(x + cut, y + h);
    g.lineTo(x, y + h - cut);
    g.lineTo(x, y + cut);
    g.closePath();
    g.stroke();
  };
  rr(14, 14, W - 28, H - 28, 46);
  g.lineWidth = 1.4;
  g.strokeStyle = 'rgba(181,152,96,0.3)';
  rr(32, 32, W - 64, H - 64, 36);
  // 两侧扇形纹
  for (const side of [-1, 1]) {
    const cx = side < 0 ? 32 : W - 32;
    for (let i = 0; i < 5; i++) {
      g.beginPath();
      g.arc(cx, H / 2, 26 + i * 12, side < 0 ? -Math.PI / 2 : Math.PI / 2, side < 0 ? Math.PI / 2 : (Math.PI * 3) / 2);
      g.stroke();
    }
  }
  // P0：桌心不再放“海上暗局”水印，留给之后的赌场徽记
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** 胡桃木：方向明确的长纹理 */
export function woodTexture() {
  const W = 1024;
  const H = 256;
  const { c, g } = canvas(W, H);
  const grd = g.createLinearGradient(0, 0, 0, H);
  grd.addColorStop(0, '#3d291f');
  grd.addColorStop(0.5, COLORS.walnut);
  grd.addColorStop(1, '#2b1c16');
  g.fillStyle = grd;
  g.fillRect(0, 0, W, H);
  const r = rand(11);
  for (let i = 0; i < 160; i++) {
    const y0 = r() * H;
    g.strokeStyle = r() > 0.5 ? 'rgba(18,10,6,0.35)' : 'rgba(110,72,46,0.22)';
    g.lineWidth = 0.6 + r() * 1.8;
    g.beginPath();
    for (let x = 0; x <= W; x += 16) {
      const y = y0 + Math.sin(x / (60 + r() * 4) + i) * 2.2 + Math.sin(x / 230 + i * 0.3) * 4;
      if (x === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.stroke();
  }
  // 节疤
  for (let k = 0; k < 4; k++) {
    const x = r() * W;
    const y = r() * H;
    for (let j = 0; j < 6; j++) {
      g.strokeStyle = 'rgba(20,10,6,0.3)';
      g.beginPath();
      g.ellipse(x, y, 30 - j * 4, 6 - j * 0.8, 0, 0, Math.PI * 2);
      g.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

let backArt: Promise<HTMLImageElement | null> | null = null;
/** 牌背主图：图像模型生成的漆红/旧金 Art Deco；加载完成前先显示代码兜底。 */
function loadBackArt() {
  if (!backArt) {
    backArt = loadImage('/assets/cards/back-v2.webp').catch(() => null);
  }
  return backArt;
}

/** 牌背：图像模型生成的漆红底、旧金 Art Deco 扇纹 */
export function cardBackTexture(onImageReady: () => void) {
  const W = 512;
  const H = 716;
  const { c, g } = canvas(W, H);
  // 兜底：图像未就绪时仍是完整的牌背，不会闪白
  g.fillStyle = '#E8DCC5';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#4a1715';
  g.fillRect(12, 12, W - 24, H - 24);
  g.strokeStyle = COLORS.brass;
  g.lineWidth = 3;
  g.strokeRect(26, 26, W - 52, H - 52);
  g.fillStyle = COLORS.brass;
  g.font = `700 64px ${FONT_SERIF}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('名', W / 2, H / 2);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  void loadBackArt().then((img) => {
    if (!img) return;
    const s = Math.max(W / img.width, H / img.height);
    g.drawImage(img, (W - img.width * s) / 2, (H - img.height * s) / 2, img.width * s, img.height * s);
    t.needsUpdate = true;
    onImageReady();
  });
  return t;
}

/** 筹码边缘条纹 */
export function chipTexture(base: string) {
  const { c, g } = canvas(256, 32);
  g.fillStyle = base;
  g.fillRect(0, 0, 256, 32);
  g.fillStyle = '#E8DCC5';
  for (let i = 0; i < 8; i++) g.fillRect(i * 32 + 10, 0, 12, 32);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = rej;
    img.src = src;
  });
}

const cardCache = new Map<string, Promise<THREE.CanvasTexture>>();

/** 桌面卡牌贴图：与手牌同一套版式（水墨剪影 + 毛笔牌名 + 朱印） */
export function cardTexture(card: Card): Promise<THREE.CanvasTexture> {
  const def = CARD_DEFS[card.kind];
  const key = JSON.stringify([card.kind,card.suit,card.rank,def.name,def.type,def.artwork]);
  const hit = cardCache.get(key);
  if (hit) return hit;
  const p = (async () => {
    const W = 512;
    const H = 716;
    const { c, g } = canvas(W, H);
    try {
      await Promise.all([
        document.fonts.load(`80px ${FONT_BRUSH}`, def.name),
        document.fonts.load(`900 60px ${FONT_SERIF}`, RANK_TEXT[card.rank]??''),
        document.fonts.load(`30px ${FONT_DECO}`, SEAL_TEXT[def.type]),
      ]);
    } catch {
      /* 字体不可用时使用系统字体 */
    }
    // 宣纸
    g.fillStyle = '#E8DCC5';
    g.fillRect(0, 0, W, H);
    const r = rand(card.rank * 13 + 5);
    g.globalAlpha = 0.05;
    for (let i = 0; i < 2500; i++) {
      g.fillStyle = r() > 0.5 ? '#6b5636' : '#fff8e8';
      g.fillRect(r() * W, r() * H, 2, 2);
    }
    g.globalAlpha = 1;
    // 插画：先在离屏画布上用水墨遮罩裁切，再贴到牌面
    try {
      if(!def.artwork?.path)throw Error('no illustration');
      const img = await loadImage(def.artwork.path);
      const aw = W - 10;
      const ah = Math.round(W * 1.04);
      const art = canvas(aw, ah);
      const s = Math.max(aw / img.width, ah / img.height) * (def.artwork.zoom??1);
      const [x,y]=(def.artwork.focus??'50% 50%').split(/\s+/).map(value=>parseFloat(value)/100);
      art.g.drawImage(img, (aw-img.width*s)*(Number.isFinite(x)?x:0.5),(ah-img.height*s)*(Number.isFinite(y)?y:0.5),img.width*s,img.height*s);
      art.g.globalCompositeOperation = 'destination-in';
      art.g.drawImage(inkMaskCanvas(), 0, 0, aw, ah);
      g.globalCompositeOperation = 'multiply';
      g.drawImage(art.c, 10, 10);
      g.globalCompositeOperation = 'source-over';
    } catch {
      /* 插画缺失时只保留文字 */
    }
    // 黄铜细框
    g.strokeStyle = 'rgba(181,152,96,0.85)';
    g.lineWidth = 4;
    g.strokeRect(18, 18, W - 36, H - 36);
    g.lineWidth = 1.5;
    g.strokeStyle = 'rgba(156,127,72,0.45)';
    g.strokeRect(28, 28, W - 56, H - 56);
    // 点数花色（宣纸色衬底保证可读）
    const back = g.createLinearGradient(0, 30, 0, 230);
    back.addColorStop(0, 'rgba(236,225,204,0.96)');
    back.addColorStop(0.75, 'rgba(236,225,204,0.9)');
    back.addColorStop(1, 'rgba(236,225,204,0)');
    g.fillStyle = back;
    g.fillRect(30, 30, 88, 200);
    const red = isRed(card.suit);
    g.textAlign = 'center';
    g.textBaseline = 'top';
    g.shadowColor = '#E8DCC5';
    g.shadowBlur = 12;
    g.fillStyle = red ? COLORS.vermilion : '#1d1916';
    g.font = `900 72px ${FONT_SERIF}`;
    g.fillText((RANK_TEXT[card.rank]??''), 74, 40);
    g.font = `60px ${FONT_SANS}`;
    g.fillText((card.rank>0 ? SUIT_SYMBOL[card.suit]??'' : ''), 74, 120);
    // 毛笔牌名
    const long = def.name.length > 2;
    g.fillStyle = card.kind === 'sha' ? '#7a2620' : '#16120f';
    g.shadowBlur = 26;
    g.font = `${long ? 96 : 180}px ${FONT_BRUSH}`;
    g.textBaseline = 'alphabetic';
    g.fillText(def.name, W / 2, long ? H - 70 : H - 50);
    g.shadowBlur = 0;
    // 朱印
    g.save();
    g.translate(W - 72, long ? H - 190 : H - 100);
    g.rotate(-0.07);
    g.fillStyle = COLORS.vermilion;
    g.globalAlpha = 0.9;
    g.fillRect(-34, -34, 68, 68);
    g.strokeStyle = 'rgba(243,230,214,0.65)';
    g.lineWidth = 2;
    g.strokeRect(-28, -28, 56, 56);
    g.fillStyle = '#f3e6d6';
    g.font = `28px ${FONT_DECO}`;
    g.textBaseline = 'middle';
    const seal = SEAL_TEXT[def.type];
    g.fillText(seal[0], 0, -13);
    g.fillText(seal[1], 0, 15);
    g.restore();
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  })();
  cardCache.set(key, p);
  return p;
}
