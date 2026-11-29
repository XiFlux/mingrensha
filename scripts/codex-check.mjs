// 图鉴交互、真实素材和五档布局验收。先启动本地开发服务。
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync, statSync } from 'node:fs';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const out = 'output/playwright';
mkdirSync(out, { recursive: true });
const redesign = `${out}/codex-redesign/after`;
mkdirSync(redesign, { recursive: true });
mkdirSync('output/checks', { recursive: true });
await build({stdin:{contents:"export { CHARACTERS } from './src/game/characters.ts'; export { skillsOf } from './src/game/skills.ts';",resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'esm',outfile:'output/checks/codex-data.mjs'});
const {CHARACTERS,skillsOf}=await import(pathToFileURL(resolve('output/checks/codex-data.mjs')).href);
const blankCharacter=CHARACTERS.find(c=>!skillsOf(c.id).length&&c.biography);
assert.ok(blankCharacter, '需保留无技能角色的界面验收');
const browser = await chromium.launch({ channel: 'msedge', headless: false, args: ['--headless=new'] });
const report = [];
try {
  for (const [width, height] of [[1920, 1080], [1366, 768], [1280, 720], [1068, 871], [375, 812]]) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto('http://localhost:5180/scripts/fixtures/legacy.html?mode=codex');
    await page.getByRole('heading', { name: '名人图鉴', exact: true }).waitFor();
    await page.evaluate(() => document.fonts.ready);
    await page.locator('.codex-card img').last().waitFor();
    await page.waitForFunction(() => [...document.querySelectorAll('.codex-screen img')].every(i => i.complete && i.naturalWidth));
    assert.equal(await page.locator('.codex-card').count(), CHARACTERS.length);
    await page.screenshot({ path: `${out}/codex-${width}x${height}.png` });
    const layout = await page.evaluate(() => {
      const elements = ['.codex-header', '.codex-collection', '.codex-dossier', '.codex-hero', '.codex-reading', '.codex-dossier-foot'];
      const outside = elements.filter(selector => {
        const r = document.querySelector(selector).getBoundingClientRect();
        return r.left < -1 || r.right > innerWidth + 1 || (innerWidth > 700 && (r.top < 0 || r.bottom > innerHeight + 1));
      });
      const images = [...document.querySelectorAll('.codex-screen img')];
      const missing = images.filter(i => !i.complete || !i.naturalWidth).map(i => i.src);
      const smallButtons = [...document.querySelectorAll('.codex-screen button')].filter(b => b.getBoundingClientRect().height < 44).length;
      const screen = document.querySelector('.codex-screen');
      return { outside, missing, smallButtons, columns: getComputedStyle(document.querySelector('.codex-grid')).gridTemplateColumns,
        horizontalOverflow: screen.scrollWidth > screen.clientWidth + 1,
        bodyFont: parseFloat(getComputedStyle(document.querySelector('.codex-skill p')).fontSize),
        heroHeight: document.querySelector('.codex-hero').getBoundingClientRect().height,
        heroPortraitWidth: document.querySelector('.codex-hero-portrait').getBoundingClientRect().width,
        oldHealthRails: document.querySelectorAll('.codex-screen .health-rail').length,
        oldPaper: getComputedStyle(document.querySelector('.codex-dossier')).backgroundImage.includes('codex-paper.jpg'),
        buttonFrame: getComputedStyle(document.querySelector('.codex-screen .btn'), '::before').display };
    });
    assert.deepEqual(layout.outside, []);
    assert.deepEqual(layout.missing, []);
    assert.equal(layout.smallButtons, 0);
    assert.equal(layout.horizontalOverflow, false);
    assert.ok(layout.bodyFont >= 15);
    assert.equal(layout.oldHealthRails, 0); assert.equal(layout.oldPaper, false); assert.equal(layout.buttonFrame, 'none');
    if(width>700)assert.equal(layout.columns.split(' ').length,width>1500?4:width>1150?3:2);
    if(width===1920)assert.ok(layout.heroHeight < 275);
    assert.equal(await page.locator('.codex-derived').getAttribute('open'),null);
    await page.screenshot({ path: `${redesign}/${width}x${height}-蒋介石.png` });
    await page.getByRole('button', { name: '国民党', exact: true }).click();
    assert.equal(await page.locator('.codex-card').count(), CHARACTERS.filter(c=>c.faction==='国民党').length);
    await page.getByRole('button', { name: '查看宋美龄', exact: true }).click();
    assert.equal(await page.locator('.codex-skill').count(), 3);
    assert.equal(await page.locator('.codex-health-row').getAttribute('aria-label'), '起始体力2，体力上限3');
    assert.equal(await page.locator('.codex-health-stamp.full').count(),2);assert.equal(await page.locator('.codex-health-stamp.empty').count(),1);
    assert.equal(await page.locator('.codex-health-row b').innerText(),'2/3');
    assert.equal(await page.locator('.codex-identity .codex-trials').count(),1);
    assert.ok((await page.locator('.codex-biography p').innerText()).length >= 60);
    assert.equal(await page.getByLabel('人物简介为空', { exact: true }).count(), 0);
    if(width<=700)await page.locator('.codex-hero').scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${redesign}/${width}x${height}-宋美龄.png` });
    await page.getByRole('button', { name: '全部', exact: true }).click();
    await page.getByRole('searchbox', { name: '查找名人' }).fill(blankCharacter.name);
    assert.equal(await page.locator('.codex-card').count(), 1);
    await page.getByRole('button', { name: `查看${blankCharacter.name}`, exact: true }).click();
    assert.equal(await page.getByRole('heading', { name: blankCharacter.name, exact: true }).count(), 1);
    assert.equal(await page.getByLabel('技能列表为空', { exact: true }).count(), 1);
    assert.equal(await page.locator('.codex-empty-skills').innerText(),'本版本暂无技能');
    assert.ok(await page.locator('.codex-empty-skills').evaluate(el => el.getBoundingClientRect().height < 40));
    assert.equal(await page.locator('.codex-biography p').innerText(),blankCharacter.biography);
    if(width<=700)await page.locator('.codex-hero').scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${redesign}/${width}x${height}-${blankCharacter.name}.png` });
    await page.getByRole('searchbox', { name: '查找名人' }).fill('不存在');
    assert.equal(await page.locator('.codex-no-match').count(), 1);
    await page.getByRole('button',{name:'清空搜索',exact:true}).click();
    assert.equal(await page.locator('.codex-card').count(),CHARACTERS.length);
    await page.getByRole('button', { name: '查看蒋介石', exact: true }).click();
    const heroBefore=await page.locator('.codex-hero').boundingBox();
    await page.locator('.codex-derived summary').focus();await page.keyboard.press('Enter');
    assert.equal(await page.locator('.codex-derived').getAttribute('open'),'');
    assert.ok(await page.getByRole('heading',{name:'余祸',exact:true}).isVisible());
    await page.locator('.codex-reading').evaluate(el => el.scrollTop = el.scrollHeight);
    if(width>700)assert.deepEqual(await page.locator('.codex-hero').boundingBox(),heroBefore);
    await page.locator('.codex-biography p').scrollIntoViewIfNeeded();
    assert.ok(await page.locator('.codex-biography p').isVisible());
    await page.screenshot({ path: `${out}/codex-${width}x${height}-details.png` });
    await page.screenshot({ path: `${redesign}/${width}x${height}-衍生技能与简介.png` });
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: '名人图鉴', exact: false }).click();
    await page.getByRole('heading', { name: '名人图鉴', exact: true }).waitFor();
    report.push({ width, height, ...layout, errors, characterCount:CHARACTERS.length,blankCharacter:blankCharacter.name,checks: 'all actual portraits; filters; search and clear; compact empty skills; biographies; derived default closed and keyboard expand; complete scroll; horizontal initial health; menu navigation' });
    assert.deepEqual(errors, []);
    await page.close();
  }
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.goto('http://localhost:5180/scripts/fixtures/legacy.html?mode=demo6');
  await page.locator('.hand-card').first().waitFor();
  await page.locator('.hand-card').first().click();
  const selectedId = await page.locator('.hand-card.selected').getAttribute('data-card');
  const healthBefore=await page.locator('.slot-self .health-rail').evaluate(el=>({html:el.outerHTML,width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height}));
  await page.getByRole('button', { name: '名人图鉴', exact: true }).click();
  await page.getByRole('heading', { name: '名人图鉴', exact: true }).waitFor();
  assert.equal(await page.locator('.codex-screen').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(21, 33, 27)');
  assert.equal(await page.locator('.codex-trials').count(),0);
  await page.screenshot({path:`${redesign}/1280x720-对局中打开.png`});
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.hand-card.selected').getAttribute('data-card'), selectedId);
  assert.equal(await page.locator('.codex-overlay').count(), 0);
  assert.deepEqual(await page.locator('.slot-self .health-rail').evaluate(el=>({html:el.outerHTML,width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height})),healthBefore);
  const trialChecks=[];
  for(const name of ['蒋介石','宋美龄','戴笠']){
    await page.goto('http://localhost:5180/scripts/fixtures/legacy.html?mode=codex');
    await page.getByRole('button',{name:`查看${name}`,exact:true}).click();
    await page.getByRole('button',{name:`${name}技能试演`,exact:true}).click();
    await page.locator('.hand-card').first().waitFor();
    assert.ok((await page.locator('.slot-self').innerText()).includes(name));trialChecks.push(name);
  }
  for(const name of ['study-backdrop-v1','leather-grain-v1','ivory-paper-v1']){
    const response=await page.request.get(`http://localhost:5180/assets/ui/codex/${name}.webp`);assert.ok(response.ok());
  }
  // 新材质请求失败时仍保持不透明承托，文字与控件不依赖图片加载。
  await page.route('**/assets/ui/codex/*.webp',route=>route.abort());
  await page.goto('http://localhost:5180/scripts/fixtures/legacy.html?mode=codex');
  await page.getByRole('heading',{name:'名人图鉴',exact:true}).waitFor();
  const fallback=await page.evaluate(()=>({paper:getComputedStyle(document.querySelector('.codex-dossier-inner')).backgroundColor,leather:getComputedStyle(document.querySelector('.codex-collection')).backgroundColor,screen:getComputedStyle(document.querySelector('.codex-screen')).backgroundColor}));
  assert.deepEqual(fallback,{paper:'rgb(232, 220, 197)',leather:'rgb(21, 56, 46)',screen:'rgb(21, 33, 27)'});
  await page.screenshot({path:`${redesign}/1280x720-材质加载失败回退.png`});
  await page.unroute('**/assets/ui/codex/*.webp');
  await page.goto('http://localhost:5180/?mode=codex');
  await page.getByRole('button',{name:'查看宋美龄',exact:true}).click();
  await page.getByRole('article',{name:'宋美龄人物档案'}).waitFor();
  assert.equal(await page.getByRole('button',{name:'查看宋美龄',exact:true}).getAttribute('aria-pressed'),'true');
  await page.close();
  const assetBytes=['study-backdrop-v1','leather-grain-v1','ivory-paper-v1'].map(name=>({name,bytes:statSync(`public/assets/ui/codex/${name}.webp`).size}));
  const result={report,gameReturnPreservesSelection:true,battleHealthUnchanged:true,materialFailureFallback:fallback,trialChecks,assetBytes};
  writeFileSync(`${out}/codex-report.json`, JSON.stringify(result, null, 2));
  writeFileSync(`${redesign}/report.json`, JSON.stringify(result,null,2));
  console.log(JSON.stringify(result,null,2));
} finally { await browser.close(); }
