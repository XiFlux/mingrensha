// 三种分辨率 × 三个状态（初始、选牌选目标、出牌结算）的验收截图
// 用法：先 npm run dev，再 npm run shots
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const URL = process.env.URL ?? 'http://localhost:5180/?mode=demo6';
const OUT = process.env.OUT ?? 'docs/screenshots';
const SIZES = (process.env.SIZES ?? '1920x1080,1366x768,1280x720').split(',').map((s) => s.split('x').map(Number));
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ channel: process.env.CHANNEL ?? 'msedge', args: ['--use-angle=d3d11', '--enable-gpu'] });
const report = [];
for (const [w, h] of SIZES) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(URL);
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${OUT}/${w}x${h}-1-initial.png` });

  // 选第一张杀并选择目标（正上方的胡蝶）
  const sha = page.locator('.hand-card', { has: page.locator('.kind-sha') }).first();
  await sha.click();
  await page.waitForTimeout(300);
  await page.locator('.slot-top .seat-target').click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/${w}x${h}-2-target.png` });

  await page.getByRole('button', { name: '出牌' }).click();
  await page.waitForTimeout(1400);
  await page.screenshot({ path: `${OUT}/${w}x${h}-3-resolved.png` });

  // 布局检查：座位互不重叠、全部在视口内、按钮高度
  const check = await page.evaluate(() => {
    const rects = [...document.querySelectorAll('.seat-slot')].map((el) => {
      const r = el.getBoundingClientRect();
      return { pid: el.getAttribute('data-pid'), x: r.x, y: r.y, r: r.right, b: r.bottom };
    });
    const overlaps = [];
    for (let i = 0; i < rects.length; i++)
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i];
        const c = rects[j];
        if (a.x < c.r && c.x < a.r && a.y < c.b && c.y < a.b) overlaps.push([a.pid, c.pid]);
      }
    const out = rects.filter((r) => r.x < 0 || r.y < 0 || r.r > innerWidth || r.b > innerHeight).map((r) => r.pid);
    const btns = [...document.querySelectorAll('.btn')].map((b) => Math.round(b.getBoundingClientRect().height));
    const hand = [...document.querySelectorAll('.hand-card')].map((c) => c.getBoundingClientRect());
    const handOut = hand.filter((r) => r.left < 0 || r.right > innerWidth || r.bottom > innerHeight + 1).length;
    return { overlaps, out, btns, handOut };
  });
  report.push({ size: `${w}x${h}`, ...check, errors });
  await page.close();
}
await browser.close();
console.log(JSON.stringify(report, null, 2));
