import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
const out='output/playwright/skill-fx', render=process.argv.includes('--render');mkdirSync(out,{recursive:true});
const browser=await chromium.launch({channel:'msedge'}),errors=[],report=[];
try{
 const p=await browser.newPage({viewport:{width:1920,height:1080},reducedMotion:'no-preference'});
 p.on('pageerror',e=>errors.push(e.message));
 for(const kind of (process.argv.includes('--fenggong-only')?['fenggong']:['fenggong','huidi'])){
  await p.goto(`http://127.0.0.1:5180/scripts/fixtures/skill-cutin.html?kind=${kind}`,{waitUntil:"domcontentloaded"});
  await p.evaluate(()=>document.fonts.ready);
  const start=new Date('2026-10-19T00:00:00Z');await p.clock.install({time:start});await p.clock.pauseAt(new Date(start.getTime()+1000));
  await p.getByRole('button',{name:'播放三秒演出'}).click();
  await p.locator('.skill-cutin video').evaluate(v=>new Promise((resolve,reject)=>{
   if(v.readyState>=2)return resolve(true);v.addEventListener('loadeddata',()=>resolve(true),{once:true});v.addEventListener('error',()=>reject(new Error('技能视频加载失败')),{once:true});
  }));
  assert.equal(await p.locator('.skill-cutin svg').count(),0);
  const frames=render?Array.from({length:90},(_,i)=>Math.round(i*1000/30)):[0,350,800,1050,1250,1600,2200,2600,2950];
  if(render)mkdirSync(`${out}/${kind}-frames`,{recursive:true});
  let last=0;
  const samples=[];
  for(let i=0;i<frames.length;i++){
   const ms=frames[i];if(ms>last)await p.clock.runFor(ms-last);last=ms;
   await p.evaluate(async t=>{
    document.getAnimations().forEach(a=>{a.pause();a.currentTime=t;});
    const v=document.querySelector('.skill-cutin video');v.pause();
    if(Math.abs(v.currentTime-t/1000)>.001)await new Promise(resolve=>{v.addEventListener('seeked',resolve,{once:true});v.currentTime=Math.min(t/1000,v.duration-.001);});
   },ms);
   const sample=await p.locator('.skill-cutin').evaluate(el=>({elapsed:Number(el.dataset.elapsed??0),front:parseFloat(el.style.getPropertyValue('--sweep-front')),cover:el.style.getPropertyValue('--water-cover'),mask:el.querySelector('.art-after')?.style.maskImage,shake:el.querySelector('.cutin-card').style.translate,media:el.querySelector('video').readyState}));
   samples.push({ms,...sample});
   if(render)await p.screenshot({path:`${out}/${kind}-frames/${String(i).padStart(3,'0')}.png`});
   else await p.screenshot({path:`${out}/${kind}-${ms}ms.png`});
  }
  assert.ok(samples.every(s=>s.media>=2));
  assert.ok(samples[samples.length-1].front>1920);
  if(kind==='fenggong')assert.ok(samples.some(s=>s.mask?.includes('linear-gradient')));
  else assert.equal(samples[samples.length-1].cover,'125%');
  await p.clock.runFor(3001-last);assert.equal(await p.locator('.skill-cutin').count(),0);
  report.push({kind,seconds:3,samples});await p.clock.resume();
 }
 // 游戏真实入口：毁堤锁定使用次数；逢共选择后直接落位，不再翻牌。
 await p.setViewportSize({width:1366,height:768});await p.goto('http://127.0.0.1:5180/scripts/fixtures/legacy.html?mode=jiang',{waitUntil:'domcontentloaded'});
 const huidi=p.getByRole('button',{name:'毁堤 · 限定',exact:true});await huidi.waitFor();await p.waitForTimeout(1500);await huidi.click();
 await p.locator('.cutin-huidi').waitFor();assert.ok(await p.locator('.stage').evaluate(el=>el.inert));
 await p.waitForTimeout(1050);await p.screenshot({path:`${out}/game-huidi.png`});
 await p.locator('.skill-cutin').waitFor({state:'detached'});assert.ok(await p.getByRole('button',{name:'毁堤 · 已用',exact:true}).isDisabled());assert.equal(await p.locator('.stage').evaluate(el=>el.inert),false);
 await p.goto('http://127.0.0.1:5180/scripts/fixtures/legacy.html?mode=lanping&lpturns=2',{waitUntil:'domcontentloaded'});await p.locator('.cutin-fenggong').waitFor();
 await p.waitForTimeout(1050);await p.screenshot({path:`${out}/game-fenggong.png`});
 await p.locator('.skill-cutin').waitFor({state:'detached'});await p.locator('.fenggong-option').nth(1).click();await p.locator('.fenggong-option').nth(2).click();await p.getByRole('button',{name:/确认觉醒/}).click();
 await p.waitForTimeout(120);assert.equal(await p.locator('.slot-self .seat-name').innerText(),'江青');assert.equal(await p.locator('.is-awakening').count(),0);
 await p.emulateMedia({reducedMotion:'reduce'});await p.goto('http://127.0.0.1:5180/scripts/fixtures/legacy.html?mode=lanping&lpturns=2',{waitUntil:'domcontentloaded'});await p.locator('.fenggong-panel').waitFor();assert.equal(await p.locator('.skill-cutin').count(),0);
 // 四种桌面尺寸，两段演出主体均在画面内。
 await p.emulateMedia({reducedMotion:'no-preference'});
 for(const [width,height] of [[1920,1080],[1366,768],[1280,720],[1068,871]]){
  for(const kind of ['fenggong','huidi']){
   await p.setViewportSize({width,height});await p.goto(`http://127.0.0.1:5180/scripts/fixtures/skill-cutin.html?kind=${kind}`,{waitUntil:"domcontentloaded"});await p.getByRole('button',{name:'播放三秒演出'}).click();await p.waitForTimeout(650);
   const boxes=await p.locator('.cutin-card,.cutin-title').evaluateAll(els=>els.map(el=>{const r=el.getBoundingClientRect();return{left:r.left,top:r.top,right:r.right,bottom:r.bottom};}));
   assert.ok(boxes.every(r=>r.left>=0&&r.top>=0&&r.right<=width&&r.bottom<=height),JSON.stringify({width,height,kind,boxes}));
   await p.screenshot({path:`${out}/${kind}-${width}x${height}.png`});report.push({case:'viewport',width,height,kind});
  }
 }
 await p.setViewportSize({width:1366,height:768});
 await p.goto('http://127.0.0.1:5180/?mode=jiang');
 const salonHuidi=p.getByRole('button',{name:'毁堤',exact:true});
 await salonHuidi.click();await p.locator('.cutin-huidi').waitFor();
 await p.locator('.cutin-huidi').waitFor({state:'detached'});
 assert.ok(await salonHuidi.isDisabled());
 report.push({case:'salon-huidi-once-per-match'});
 assert.deepEqual(errors,[]);writeFileSync('output/checks/skill-fx-ui-report.json',JSON.stringify({report,errors},null,2));console.log(JSON.stringify({passed:true,errors,render,checks:report.length}));
}finally{await browser.close();}
