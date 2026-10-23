import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
const phase=process.argv[2];if(!['before','after'].includes(phase))throw new Error('Choose before or after');
if(phase==='before'&&!readFileSync('src/game/reducer.ts','utf8').includes('export function reducer'))throw new Error('Capture the before baseline from the original TS checkout; refusing to overwrite it with the Go version.');
const root=process.env.LOCAL_VISUAL_URL??'http://127.0.0.1:5180';
if(!['localhost','127.0.0.1'].includes(new URL(root).hostname))throw new Error('Use a loopback test server');
const out='output/playwright/local-engine-parity';mkdirSync(out,{recursive:true});
const routes=['demo6','tutorial','jiang','jiang&seat=ally','song','song&seat=other','lanping','daili','wangyq','luxun','zhangxl','shinji','wangjw','identity5&seed=123','team4&seed=123','landlord3&seed=123'];
const browser=await chromium.launch({channel:'msedge',headless:true});const errors=[],results=[];
try{
 for(const [width,height] of [[1440,900],[844,390]]){
  const context=await browser.newContext({viewport:{width,height},reducedMotion:'reduce',hasTouch:width<1000,isMobile:width<1000});
  for(const route of routes){
   const page=await context.newPage();page.on('pageerror',e=>errors.push(`${route}: ${e.message}`));
   const now=new Date('2026-10-22T16:00:00Z');await page.clock.install({time:now});await page.clock.pauseAt(new Date(now.getTime()+1));
   await page.goto(`${root}/?mode=${route}`,{waitUntil:'domcontentloaded'});
   await page.locator('.stage .seat,.pick-panel').first().waitFor({timeout:30000});await page.evaluate(()=>document.fonts.ready);
   const layout=await page.locator('.seat-frame,.seat .health-rail,.hand-card,.dock .btn-row button,.topbar,.pick-panel,.draft-seat,.cand').evaluateAll(nodes=>nodes.map(el=>{
    const r=el.getBoundingClientRect();return {classes:el.className,text:el.textContent?.trim().replace(/\s+/g,' '),x:Math.round(r.x),y:Math.round(r.y),width:Math.round(r.width),height:Math.round(r.height)};
   }));
   const item={route,width,height,layout};results.push(item);
   await page.screenshot({path:`${out}/${phase}-${width}-${route.replaceAll('&','-').replaceAll('=','-')}.png`,animations:'disabled'});
   await page.close();
  }
  await context.close();
 }
 assert.deepEqual(errors,[]);
 writeFileSync(`${out}/${phase}.json`,JSON.stringify({results,errors},null,2));
 if(phase==='after'){
  const before=JSON.parse(readFileSync(`${out}/before.json`,'utf8'));
  assert.deepEqual(results,before.results,'Local UI text or geometry differs from the frozen TS browser baseline');
 }
 console.log(`${phase}: ${results.length} local entry/layout samples; no browser errors`);
}finally{await browser.close();}
