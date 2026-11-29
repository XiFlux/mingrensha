import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
const site=process.env.MOBILE_TEST_URL??'http://localhost:5180',root=new URL('/scripts/fixtures/legacy.html',site).href,out='output/playwright/mobile-display';
if(!['127.0.0.1','localhost'].includes(new URL(root).hostname))throw Error('Use a loopback test server');
mkdirSync(out,{recursive:true});const browser=await chromium.launch({channel:'msedge',headless:true}),checks=[],errors=[];
async function tapVisibleCard(page,card){
 const point=await card.evaluate(el=>{
  const rect=el.getBoundingClientRect();
  for(const y of [.25,.5,.75])for(const x of [.08,.2,.4,.65,.85]){
   const px=rect.left+rect.width*x,py=rect.top+rect.height*y;
   if(el.contains(document.elementFromPoint(px,py)))return {x:px,y:py};
  }
 });
 assert.ok(point,'a fanned hand card must have an exposed touch target');
 await page.touchscreen.tap(point.x,point.y);
}
try{
 for(const [width,height] of [[844,390],[812,375],[740,360],[667,375],[568,320],[916,412]]){
  const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:2}),page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto(new URL('/?mode=jiang',site).href);
  const currentSha=page.locator('.hand-card:has(.kind-sha)').first();
  await currentSha.waitFor();
  await page.evaluate(()=>document.fonts.ready);
  const spentId=await currentSha.getAttribute('data-card');
  await page.screenshot({path:`${out}/salon-${width}.png`,animations:'disabled'});
  await tapVisibleCard(page,currentSha);
  await page.getByRole('complementary',{name:'杀详情'}).waitFor();
  await page.locator('.seat-target').first().tap();
  assert.equal(await page.locator('.seat.is-targeted').count(),1);
  await page.getByRole('button',{name:'出牌',exact:true}).tap();
  await page.locator('.hand-card[data-card="'+spentId+'"]').waitFor({state:'detached'});
  checks.push(width+'×'+height+': current salon touch select, inspect, target and play');
  await page.goto(root+'?mode=jiang',{waitUntil:'domcontentloaded'});await page.locator('.stage .seat').first().waitFor();await page.evaluate(()=>document.fonts.ready);
  await page.screenshot({path:`${out}/local-${width}.png`,animations:'disabled'});
  const layout=await page.locator('.seat-frame,.seat .health-rail,.hand-chip,.dock .btn-row button,.topbar button').evaluateAll(els=>els.map(el=>{const r=el.getBoundingClientRect();return{text:el.textContent.trim(),x:r.x,y:r.y,w:r.width,h:r.height,inside:r.x>=-1&&r.y>=-1&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1}}));
  assert.ok(layout.every(x=>x.inside),JSON.stringify({width,height,layout:layout.filter(x=>!x.inside)}));assert.equal(await page.locator('button button').count(),0);
  const sha=page.locator('.hand-card:has(.kind-sha)').first();await tapVisibleCard(page,sha);await page.locator('.seat-target').first().tap();assert.equal(await page.locator('.is-targeted').count(),1);await page.getByRole('button',{name:'卡牌详情',exact:true}).tap();await page.locator('.card-detail-body:visible').waitFor();await page.getByRole('button',{name:'收起详情',exact:true}).tap();
  await page.getByRole('button',{name:'出牌',exact:true}).tap();await page.waitForTimeout(500);
  await page.getByRole('button',{name:/^战报/}).tap();await page.locator('.log-panel:visible').waitFor();await page.getByRole('button',{name:'收起战报',exact:true}).tap();
  await page.getByRole('button',{name:'设置',exact:true}).tap();const settings=page.getByRole('dialog',{name:'设置',exact:true});await settings.getByRole('button',{name:'重新开局',exact:true}).tap();await page.locator('.stage .seat').first().waitFor();
  checks.push(`${width}×${height}: local seats/health/actions fit; touch selection, detail toggle, play, history and restart work`);await context.close();
 }
 const context=await browser.newContext({viewport:{width:844,height:390},isMobile:true,hasTouch:true}),page=await context.newPage();
 await page.addInitScript(()=>{const original=Element.prototype.requestFullscreen;window.fullscreenCalls=0;Element.prototype.requestFullscreen=function(...args){window.fullscreenCalls++;window.fullscreenClicked=navigator.userActivation.isActive;return original.apply(this,args)}});
 await page.goto(root,{waitUntil:'domcontentloaded'});assert.equal(await page.evaluate(()=>window.fullscreenCalls),0);
 await page.getByRole('button',{name:'进入全屏',exact:true}).tap();await page.waitForFunction(()=>!!document.fullscreenElement);assert.equal(await page.evaluate(()=>window.fullscreenClicked),true);
 await page.getByRole('button',{name:'退出全屏',exact:true}).tap();await page.waitForFunction(()=>!document.fullscreenElement);
 checks.push('actual Fullscreen API enters only after a trusted click and exits with state restored');
 await page.getByRole('button',{name:'登录 / 注册',exact:true}).tap();const account=page.getByRole('dialog',{name:'登录牌局'});await account.waitFor();await page.getByRole('button',{name:'还没有账号？注册',exact:true}).tap();await page.evaluate(()=>document.documentElement.style.setProperty('--visible-height','220px'));const box=await page.getByRole('dialog',{name:'注册玩家账号'}).boundingBox();assert.ok(box.height<=205);await page.getByRole('button',{name:'关闭账号窗口'}).tap();
 await page.goto(root+'?mode=identity5&seed=57',{waitUntil:'networkidle'});const candidate=page.getByRole('radiogroup',{name:'候选名人'}).getByRole('radio').first();await candidate.tap();await page.getByRole('radio',{checked:true}).waitFor();await page.getByRole('button',{name:'确认出战',exact:true}).tap();await page.locator('.stage .seat').first().waitFor();checks.push('landscape registration dialog scrolls in a reduced visual viewport; local character selection starts a match');await context.close();
 for(const kind of ['unsupported','rejected']){
  const c=await browser.newContext({viewport:{width:844,height:390},isMobile:true,hasTouch:true});await c.addInitScript(kind=>{Element.prototype.requestFullscreen=kind==='unsupported'?undefined:()=>Promise.reject(new Error('denied'));Element.prototype.webkitRequestFullscreen=undefined;},kind);
  const p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));await p.goto(root+'?mode=jiang',{waitUntil:'domcontentloaded'});await p.locator('.stage .seat').first().waitFor();await p.getByRole('button',{name:'进入全屏',exact:true}).tap();await p.locator('.display-notice').waitFor();assert.equal(await p.getByRole('button',{name:'退出全屏',exact:true}).count(),0);await p.locator('.display-notice').waitFor({state:'hidden',timeout:9000});checks.push(`${kind} fullscreen leaves the game usable and displays an expiring explanation`);await c.close();
 }
 const portrait=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true}),p=await portrait.newPage();await p.goto(root+'?view=online',{waitUntil:'domcontentloaded'});await p.getByRole('complementary',{name:'横屏提示'}).waitFor();await p.getByRole('button',{name:'关闭横屏提示'}).tap();await p.setViewportSize({width:844,height:390});await p.setViewportSize({width:390,height:844});await p.getByRole('complementary',{name:'横屏提示'}).waitFor();await portrait.close();checks.push('portrait hint can be dismissed and resets after rotation without reloading');
 assert.deepEqual(errors,[]);
}finally{writeFileSync(out+'/report.json',JSON.stringify({checks,errors},null,2));await browser.close()}
console.log(checks.join('\n'));
