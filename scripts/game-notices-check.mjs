// Use a seeded, isolated loopback server; never registers test players in production.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {mkdirSync,writeFileSync} from 'node:fs';
const root=process.env.GAME_NOTICES_URL;
if(!root||!['localhost','127.0.0.1'].includes(new URL(root).hostname))throw Error('GAME_NOTICES_URL must identify an isolated loopback fixture');
const out='output/playwright/game-notices';mkdirSync(out,{recursive:true});
const browser=await chromium.launch({channel:'msedge',headless:true}),context=await browser.newContext({viewport:{width:1440,height:960}}),page=await context.newPage(),checks=[],errors=[];
page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(15000);
const record=text=>{checks.push(text);console.log(text);};
try{
 const username='notice_'+randomBytes(6).toString('hex'),password=randomBytes(24).toString('hex');
 const reg=await context.request.post(root+'/api/v1/auth/register',{data:{username,password,nickname:'浮窗验收玩家'}});assert.equal(reg.status(),201);
 const login=await context.request.post(root+'/api/v1/auth/login',{data:{username,password}});assert.equal(login.status(),200);
 await page.goto(root+'/?view=online',{waitUntil:'domcontentloaded'});
 await page.getByRole('heading',{name:'在线联机',exact:true}).waitFor();
 await page.getByLabel('房间号',{exact:true}).fill('999999');await page.getByRole('button',{name:'加入房间',exact:true}).click();
 const error=page.locator('.game-notice.is-error');await error.waitFor();assert.match(await error.innerText(),/房间|不存在|找到/);
 await page.screenshot({path:out+'/hall-error.png'});
 await page.waitForTimeout(3600);await page.getByRole('button',{name:'加入房间',exact:true}).click();await page.waitForTimeout(3400);assert.equal(await error.count(),1,'old expiry timer removed a repeated notice');
 await error.waitFor({state:'hidden',timeout:6000});assert.equal(await page.locator('.online-message').count(),0);
 record('room errors use auto-expiring text; repeating the same error renews its timer without duplicate windows');
 await page.goto(root+'/?mode=song',{waitUntil:'domcontentloaded'});
 await page.locator('.stage').waitFor();const hint=page.locator('[data-notice-key="hint"]');await hint.waitFor();
 assert.equal(await page.locator('.actions>.hint,.log-last,.card-reason').count(),0);
 await hint.waitFor({state:'hidden',timeout:9000});await page.getByRole('button',{name:'操作提示',exact:true}).click();await hint.waitFor();
 await hint.getByRole('button',{name:'关闭提示',exact:true}).click();await hint.waitFor({state:'hidden'});
 await page.getByRole('button',{name:'操作提示',exact:true}).click();await hint.waitFor();
 await page.screenshot({path:out+'/local-hint.png',animations:'disabled'});
 record('local game instructions expire, can be replayed or dismissed, and leave no persistent hint strip or last-log strip');
 await page.getByRole('button',{name:/^战报/}).click();await page.locator('.log-list>li').first().waitFor();await page.getByRole('button',{name:'收起战报',exact:true}).click();
 record('complete battle history remains available after toast expiry');
 await page.setViewportSize({width:390,height:844});await page.getByRole('button',{name:'操作提示',exact:true}).click();
 const box=await hint.boundingBox();assert.ok(box&&box.x>=0&&box.x+box.width<=391);await page.screenshot({path:out+'/mobile-hint.png',animations:'disabled'});
 await page.emulateMedia({reducedMotion:'reduce'});assert.equal(await hint.evaluate(el=>getComputedStyle(el).animationName),'none');
 record('toast fits a narrow viewport and respects reduced motion');
 assert.deepEqual(errors,[]);
}finally{writeFileSync(out+'/report.json',JSON.stringify({checks,errors},null,2));await context.close();await browser.close();}
