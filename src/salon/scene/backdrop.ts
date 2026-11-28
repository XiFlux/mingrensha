function rand(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/**
 * 远景：胡桃木护墙板、磨砂玻璃窗透出的城市灯影、黄铜壁灯。
 * 整体降低对比并模糊，避免抢夺牌桌视线。
 */
export function backdropCanvas() {
  const W = 2048;
  const H = 640;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const r = rand(23);

  g.fillStyle = '#1e140f';
  g.fillRect(0, 0, W, H);

  // 护墙板
  const panelW = 256;
  for (let i = 0; i < W / panelW; i++) {
    const x = i * panelW;
    const grd = g.createLinearGradient(x, 0, x + panelW, 0);
    grd.addColorStop(0, '#2a1c15');
    grd.addColorStop(0.5, '#33231b');
    grd.addColorStop(1, '#22170f');
    g.fillStyle = grd;
    g.fillRect(x + 6, 0, panelW - 12, H);
    g.strokeStyle = 'rgba(181,152,96,0.18)';
    g.lineWidth = 2;
    g.strokeRect(x + 22, 380, panelW - 44, 220);
  }

  // 磨砂玻璃窗（隔一块护墙板一扇）
  for (let i = 0; i < W / panelW; i += 2) {
    const x = i * panelW + 30;
    const w = panelW - 60;
    const y = 50;
    const h = 300;
    const glass = g.createLinearGradient(0, y, 0, y + h);
    glass.addColorStop(0, '#2e3a3a');
    glass.addColorStop(1, '#1f2827');
    g.fillStyle = glass;
    g.fillRect(x, y, w, h);
    // 城市灯影
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    g.filter = 'blur(9px)';
    for (let k = 0; k < 16; k++) {
      const lx = x + r() * w;
      const ly = y + 120 + r() * (h - 120);
      const rad = 6 + r() * 16;
      const warm = r() > 0.35;
      g.fillStyle = warm ? `rgba(232,170,90,${0.25 + r() * 0.3})` : `rgba(150,190,180,${0.15 + r() * 0.2})`;
      g.beginPath();
      g.arc(lx, ly, rad, 0, Math.PI * 2);
      g.fill();
    }
    g.filter = 'none';
    g.restore();
    // Art Deco 窗格
    g.strokeStyle = 'rgba(181,152,96,0.35)';
    g.lineWidth = 3;
    g.strokeRect(x, y, w, h);
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(x + w / 2, y);
    g.lineTo(x + w / 2, y + h);
    for (let k = 1; k < 4; k++) {
      g.moveTo(x + w / 2, y + 40);
      g.lineTo(x + (k * w) / 4, y);
    }
    g.moveTo(x, y + 100);
    g.lineTo(x + w, y + 100);
    g.stroke();
  }

  // 黄铜壁灯光晕
  for (let i = 1; i < W / panelW; i += 2) {
    const cx = i * panelW + panelW / 2;
    const cy = 200;
    const glow = g.createRadialGradient(cx, cy, 4, cx, cy, 150);
    glow.addColorStop(0, 'rgba(255,214,150,0.75)');
    glow.addColorStop(0.15, 'rgba(230,170,96,0.35)');
    glow.addColorStop(1, 'rgba(230,170,96,0)');
    g.fillStyle = glow;
    g.fillRect(cx - 160, cy - 160, 320, 320);
    g.fillStyle = '#b08a4e';
    g.beginPath();
    g.moveTo(cx - 22, cy - 10);
    g.lineTo(cx + 22, cy - 10);
    g.lineTo(cx + 12, cy + 26);
    g.lineTo(cx - 12, cy + 26);
    g.closePath();
    g.fill();
  }

  // 整体柔化
  const soft = document.createElement('canvas');
  soft.width = W;
  soft.height = H;
  const sg = soft.getContext('2d')!;
  sg.filter = 'blur(3px)';
  sg.drawImage(c, 0, 0);
  sg.filter = 'none';
  sg.fillStyle = 'rgba(10,6,4,0.35)';
  sg.fillRect(0, 0, W, H);

  return soft;
}
