import { chromium } from 'playwright';
import './load-check-engine.mjs';
import { build } from 'esbuild';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const out='output/playwright/pick-redesign/after';
mkdirSync(out,{recursive:true}); mkdirSync('output/checks',{recursive:true});
mkdirSync('output/playwright/pick-art',{recursive:true});
await build({stdin:{contents:"export {localCall} from './src/local-engine/adapter.ts'; export {CHARACTERS,startingHealth} from './src/game/characters.ts'; export {PickHealth} from './src/ui/PickHealth.tsx'; export {CandDetail} from './src/ui/PickScreen.tsx'; export {createElement} from 'react'; export {renderToStaticMarkup} from 'react-dom/server';",resolveDir:process.cwd(),loader:'tsx'},bundle:true,platform:'node',format:'cjs',jsx:'automatic',outfile:'output/checks/pick-art-data.cjs'});
const mod=(await import(pathToFileURL(resolve('output/checks/pick-art-data.cjs')).href)).default;
const {localCall,CHARACTERS,startingHealth,PickHealth,CandDetail,createElement,renderToStaticMarkup}=mod;
const seeds={}; let mainSeed,thirdName; const songSeeds={}; let songCommanderSeed;
for(let seed=1;seed<10000;seed++){
  const {roles,commanderChar:commander,mine}=localCall('identityPickPlan',seed),role=roles[0];seeds[role]??=seed;
  if(!mainSeed&&mine.includes('jiang')&&mine.includes('songml')){
    mainSeed=seed;
    thirdName=CHARACTERS.find(c=>c.id===mine.find(id=>id!=='jiang'&&id!=='songml')).name;
  }
  if(mine.includes('songml'))songSeeds[role==='commander'?'commander':'normal']??=seed;
  if(commander==='songml')songCommanderSeed??=seed;
  if(mainSeed&&songSeeds.normal&&songSeeds.commander&&songCommanderSeed&&Object.keys(seeds).length===4)break;
}
assert.ok(mainSeed); assert.equal(Object.keys(seeds).length,4);
const browser=await chromium.launch({channel:'msedge'}), errors=[],report=[];
const context=await browser.newContext({reducedMotion:'reduce'}),page=await context.newPage();
page.on('pageerror',e=>errors.push(e.message));
const ready=async(seed=mainSeed)=>{
  await page.goto(`http://localhost:5180/scripts/fixtures/legacy.html?mode=identity5&seed=${seed}`);
  await page.locator('.cand').first().waitFor();await page.evaluate(()=>document.fonts.ready);
  await page.waitForFunction(()=>[...document.querySelectorAll('.pick-panel img')].every(i=>i.complete&&i.naturalWidth));
};
const select=name=>page.getByRole('radio',{name:`选择${name}`,exact:true});
const detail=name=>page.getByRole('region',{name:`${name}技能详情`,exact:true});
const shoot=name=>page.screenshot({path:`${out}/${name}.png`});
const layout=()=>page.evaluate(()=>{
  const strict=innerWidth>700&&innerHeight>620;
  const selectors=['.cand','.pick-role','.pick-commander','.pick-footer','.pick-actions','.cand-detail'];
  const outside=[...document.querySelectorAll(selectors.join(','))].filter(el=>{const r=el.getBoundingClientRect();return strict&&(r.left<0||r.right>innerWidth+1||r.top<0||r.bottom>innerHeight+1);}).map(e=>e.className);
  const footer=document.querySelector('.pick-footer').getBoundingClientRect();
  const frames=[...document.querySelectorAll('.pick-portrait-frame')];
  const wrongFrames=frames.filter(i=>!i.src.endsWith('/assets/ui/deco-portrait-frame.png')||!i.naturalWidth||getComputedStyle(i).pointerEvents!=='none').length;
  const pairs=[...document.querySelectorAll('.cand')].map(el=>{const r=el.getBoundingClientRect(),p=el.querySelector('.pick-health').getBoundingClientRect();return {left:r.left,right:r.right,aspect:r.width/r.height,healthInside:p.left>=r.left&&p.right<=r.right&&p.top>=r.top&&p.bottom<=r.bottom};});
  const medal=document.querySelector('.pick-role .role-medallion-art'),m=medal.getBoundingClientRect();
  return {outside,footerVisible:footer.top>=0&&footer.bottom<=innerHeight,wrongFrames,frameCount:frames.length,oldRails:document.querySelectorAll('.pick-screen .health-rail').length,
    smallButtons:[...document.querySelectorAll('.pick-actions button')].some(e=>e.getBoundingClientRect().height<44),
    overlap:pairs.some((r,i)=>pairs[i+1]&&r.right+3>pairs[i+1].left),pairs,
    squareMedal:Math.abs(m.width-m.height)<1,medal:medal.src.split('/').pop(),
    horizontalOverflow:document.querySelector('.pick-panel').scrollWidth>document.querySelector('.pick-panel').clientWidth+1,
    bodyFont:parseFloat(getComputedStyle(document.querySelector('.cand-detail-scroll')).fontSize)};
});
const check=r=>{assert.deepEqual(r.outside,[]);assert.ok(r.footerVisible);assert.equal(r.wrongFrames,0);assert.equal(r.oldRails,0);assert.equal(r.smallButtons,false);assert.equal(r.overlap,false);assert.ok(r.squareMedal);assert.equal(r.horizontalOverflow,false);assert.ok(r.pairs.every(c=>Math.abs(c.aspect-.75)<.01&&c.healthInside));};
const selected=async name=>{assert.equal(await page.locator('.cand[aria-checked=true]').count(),1);assert.equal(await select(name).getAttribute('aria-checked'),'true');assert.equal(await page.locator('.pick-selection strong').innerText(),name);assert.ok(await detail(name).isVisible());assert.equal(await page.locator('.cand-selected-mark').count(),1);assert.ok(await page.getByRole('button',{name:'确认出战',exact:true}).isEnabled());};
try{
  for(const [width,height] of [[1920,1080],[1366,768],[1280,720],[1068,871]]){
    await page.setViewportSize({width,height});await ready();
    assert.equal(await page.locator('.cand.selected').count(),0);assert.ok(await page.getByRole('button',{name:'确认出战',exact:true}).isDisabled());
    assert.equal(await page.locator('.cand-detail li').count(),0);assert.ok((await page.locator('.cand-detail').innerText()).includes('点击角色牌，查看技能并选择出战'));
    const initial=await layout();check(initial);await shoot(`${width}x${height}-1-initial`);
    await select('宋美龄').hover();await select('宋美龄').focus();assert.equal(await page.locator('.cand.selected').count(),0);assert.equal(await page.locator('.cand-detail li').count(),0);
    const footer=await page.locator('.pick-footer').boundingBox();
    await select(thirdName).click();await selected(thirdName);
    await select('宋美龄').hover();await select('宋美龄').focus();await selected(thirdName);
    assert.ok((await detail(thirdName).innerText()).includes(thirdName));
    await shoot(`${width}x${height}-2-selected-third`);
    await select('宋美龄').press('Enter');await selected('宋美龄');
    assert.equal(await page.locator('.cand-detail li').count(),3);
    assert.equal(await select('宋美龄').locator('.pick-health').getAttribute('aria-label'),'起始体力2，体力上限3');
    assert.equal(await select('宋美龄').locator('.pick-health-stamp.full').count(),2);assert.equal(await select('宋美龄').locator('.pick-health-stamp.empty').count(),1);
    await select('宋美龄').click();await selected('宋美龄');
    assert.deepEqual(await page.locator('.pick-footer').boundingBox(),footer);check(await layout());await shoot(`${width}x${height}-3-selected-song`);
    await select('蒋介石').press('Space');await selected('蒋介石');await page.locator('.cand-derived summary').click();
    const scroller=page.locator('.cand-detail-scroll');
    await page.waitForTimeout(80);
    assert.ok(await scroller.evaluate(el=>el.scrollHeight>el.clientHeight));
    assert.equal(await page.locator('.cand-detail-shell').getAttribute('data-bottom-fade'),'true');
    await shoot(`${width}x${height}-4-long-skills`);
    await scroller.evaluate(el=>el.scrollTop=el.scrollHeight);await page.waitForTimeout(80);
    assert.equal(await page.locator('.cand-detail-shell').getAttribute('data-bottom-fade'),null);
    assert.equal(await page.locator('.cand-detail-shell').getAttribute('data-top-fade'),'true');
    const atBottom=await scroller.evaluate(el=>el.scrollTop);await select('宋美龄').hover();assert.equal(await scroller.evaluate(el=>el.scrollTop),atBottom);await selected('蒋介石');
    await shoot(`${width}x${height}-5-scrolled-bottom`);
    await select('宋美龄').click();assert.equal(await scroller.evaluate(el=>el.scrollTop),0);
    await select(thirdName).focus();await selected('宋美龄');await select(thirdName).press('Space');await selected(thirdName);
    await select('宋美龄').click();await selected('宋美龄');
    await page.getByRole('button',{name:'确认出战',exact:true}).click();await page.locator('.slot-self .seat-name').waitFor();
    assert.equal(await page.locator('.slot-self .seat-name').innerText(),'宋美龄');assert.equal(await page.locator('.slot-self .health-rail').getAttribute('aria-label'),'体力 2/3');
    await page.getByRole('button',{name:'名人图鉴',exact:true}).click();
    assert.equal(await page.locator('.codex-health-row').getAttribute('aria-label'),'起始体力2，体力上限3');await page.keyboard.press('Escape');
    await page.locator('.seat-role-button').first().click();await page.getByRole('button',{name:'猜测为特务',exact:true}).click();
    assert.equal(await page.locator('.role-guess-mark').count(),1);assert.equal(await page.locator('.is-guessed .role-medallion-art').getAttribute('src'),'assets/ui/role-medallion-agent.png');
    report.push({width,height,initial,selectionMatchesDetails:true,hoverAndFocusPreserveSelection:true,scrollReset:true,footerStable:true,scrollFades:true,correctCharacterInBattle:true,codexHealthCorrect:true,identityGuess:true});
  }
  await page.setViewportSize({width:1280,height:720});
  for(const [role,seed] of Object.entries(seeds)){
    await ready(seed);const r=await layout();check(r);assert.equal(r.medal,`role-medallion-${role}.png`);assert.equal(r.frameCount,role==='commander'?3:4);
    const {mine}=localCall('identityPickPlan',seed);
    for(const id of mine){const ch=CHARACTERS.find(c=>c.id===id),health=startingHealth(id,role==='commander'),el=select(ch.name);
      assert.equal(await el.locator('.pick-health-stamp').count(),health.maxHp);assert.equal(await el.locator('.pick-health-stamp.full').count(),health.hp);
      assert.equal(await el.locator('.pick-health b').innerText(),`${health.hp}/${health.maxHp}`);
    }
    await page.locator('.cand').first().click();const chosen=await page.locator('.pick-selection strong').innerText();await shoot(`role-${role}`);
    await page.getByRole('button',{name:'确认出战',exact:true}).click();await page.locator('.slot-self .seat-name').waitFor();assert.equal(await page.locator('.slot-self .seat-name').innerText(),chosen);
  }
  for(const [identity,seed] of Object.entries(songSeeds)){
    await ready(seed);const expected=identity==='commander'?'3/4':'2/3';assert.equal(await select('宋美龄').locator('.pick-health b').innerText(),expected);
    await select('宋美龄').click();await shoot(`song-${identity}`);await page.getByRole('button',{name:'确认出战',exact:true}).click();await page.locator('.slot-self .seat-name').waitFor();assert.equal(await page.locator('.slot-self .health-rail').getAttribute('aria-label'),`体力 ${expected}`);
  }
  await ready(songCommanderSeed);assert.equal(await page.locator('.pick-commander strong').innerText(),'宋美龄');assert.equal(await page.locator('.pick-commander .pick-health b').innerText(),'3/4');
  await page.getByRole('button',{name:'返回',exact:true}).click();assert.equal(await page.locator('.slot-self').count(),0);assert.ok(await page.getByRole('button',{name:'名人图鉴',exact:false}).isVisible());
  for(const [width,height] of [[1280,520],[375,812]]){
    await page.setViewportSize({width,height});await ready();assert.ok((await layout()).footerVisible);
    await select('宋美龄').click();await selected('宋美龄');await shoot(`${width}x${height}-small-window`);
    await page.locator('.pick-workspace').evaluate(el=>el.scrollTop=el.scrollHeight);assert.ok((await layout()).footerVisible);
    await shoot(`${width}x${height}-small-window-bottom`);
    await page.getByRole('button',{name:'确认出战',exact:true}).click();await page.locator('.slot-self .seat-name').waitFor();assert.equal(await page.locator('.slot-self .seat-name').innerText(),'宋美龄');
  }
  const blankDetail=renderToStaticMarkup(createElement(CandDetail,{id:'mengxd'}));
  assert.match(blankDetail,/本版本暂无技能/);assert.doesNotMatch(blankDetail,/4 点体力/);
  const healthFixtures=[];
  // At desktop page zoom the CSS viewport shrinks and devicePixelRatio increases.
  // CSS zoom on <html> leaves the layout viewport unchanged and then scales 100dvh twice.
  const emulation=await context.newCDPSession(page);
  await emulation.send('Emulation.setDeviceMetricsOverride',{width:1024,height:576,deviceScaleFactor:1.25,mobile:false,screenWidth:1280,screenHeight:720});
  await ready();
  assert.deepEqual(await page.evaluate(()=>[innerWidth,innerHeight,devicePixelRatio]),[1024,576,1.25]);
  await select('宋美龄').click();await selected('宋美龄');assert.ok((await layout()).footerVisible);
  await shoot('1280x720-125-percent-zoom');
  await emulation.send('Emulation.clearDeviceMetricsOverride');await emulation.detach();
  await page.setViewportSize({width:1280,height:720});
  await page.goto('http://localhost:5180/?mode=identity5&seed=17');
  await page.locator('.cand').first().click();
  const currentCharacter=await page.locator('.pick-selection strong').innerText();
  await page.getByRole('button',{name:'确认出战',exact:true}).click();
  await page.locator('.slot-self .seat-name').waitFor();
  assert.equal(await page.locator('.slot-self .seat-name').innerText(),currentCharacter);
  for(const [hp,maxHp] of [[2,3],[3,3],[4,4],[3,4],[5,5]]){
    const html=renderToStaticMarkup(createElement(PickHealth,{hp,maxHp}));assert.equal((html.match(/pick-health-stamp full/g)||[]).length,hp);assert.equal((html.match(/pick-health-stamp empty/g)||[]).length,maxHp-hp);assert.ok(html.includes(`${hp}/${maxHp}`));healthFixtures.push(`${hp}/${maxHp}`);
  }
  assert.deepEqual(errors,[]);const result={mainSeed,seeds,songSeeds,songCommanderSeed,report,healthFixtures,zoom125PercentFooterVisible:true,smallWindows:['1280x520','375x812'],errors};
  writeFileSync(`${out}/report.json`,JSON.stringify(result,null,2));writeFileSync('output/playwright/pick-art/report.json',JSON.stringify(result,null,2));
  console.log(JSON.stringify({mainSeed,seeds,songSeeds,songCommanderSeed,sizes:report.map(x=>`${x.width}x${x.height}`),healthFixtures,smallWindows:result.smallWindows,errors},null,2));
}finally{await browser.close();}
