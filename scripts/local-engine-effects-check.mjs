import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
const base=process.env.LOCAL_BROWSER_URL??'http://127.0.0.1:5180';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw new Error('Use a loopback test server');
const out='output/playwright/local-engine-effects';mkdirSync(out,{recursive:true});
const browser=await chromium.launch({channel:'msedge',headless:true}),checks=[],errors=[];
let observed;
try{
 const context=await browser.newContext({viewport:{width:1440,height:900}}),page=await context.newPage();
 await context.route('**/api/**',route=>route.abort());page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base+'/scripts/fixtures/local-effects.html',{waitUntil:'domcontentloaded'});
 await page.locator('.stage .seat').first().waitFor();
 const snapshot=()=>page.evaluate(()=>globalThis.localEffectsFixture.snapshot());
 const before=await snapshot();assert.equal(before.players[2].hp,3);
 await page.waitForTimeout(1600);
 await page.locator('.hand-card:has(.kind-chai)').click();
 await page.waitForTimeout(1600);
 assert.equal(await page.locator('.hurt-num,.aim').count(),0);
 // Dismiss the previous activity so a repeated log notification is observable.
 await page.locator('[data-notice-key="activity"] .game-notice-close').evaluateAll(buttons=>buttons.forEach(button=>button.click()));
 await page.locator('[data-pid="1"] .seat-target').click();
 await page.waitForTimeout(100);
 const after=await snapshot();
 observed={beforeHp:before.players.map(p=>p.hp),afterHp:after.players.map(p=>p.hp),hurtBefore:before.hurt,hurtAfter:after.hurt,selectedTargets:after.selectedTargets,hurtAnimations:await page.locator('.hurt-num').count(),aimAnimations:await page.locator('.aim').count(),repeatedActivity:await page.locator('[data-notice-key="activity"]').count()};
 await page.screenshot({path:out+'/target-selection.png'});
 assert.deepEqual(observed.afterHp,observed.beforeHp,'Choosing a target must not change HP');
 assert.deepEqual(after.log,before.log,'Choosing a target must not create a combat log');
 assert.deepEqual(after.hurt,before.hurt,'Choosing a target must not create a new damage event');
 assert.deepEqual(after.selectedTargets,[1]);
 assert.equal(observed.hurtAnimations,0,'Choosing Dai Li replayed Wang Jingwei\'s old damage animation');
 assert.equal(observed.aimAnimations,0,'Choosing a target replayed an old aiming beam');
 assert.equal(observed.repeatedActivity,0,'Choosing a target replayed an old combat notification');
 checks.push('Selecting and cancelling cards/targets changes neither HP nor previous damage, aiming or log effects');
 for(let i=0;i<3;i++)await page.locator('[data-pid="1"] .seat-target').click();
 await page.waitForTimeout(100);assert.equal(await page.locator('.hurt-num,.aim').count(),0);
 const references=await page.evaluate(()=>globalThis.localEffectsFixture.references());
 assert.ok(Object.values(references).every(Boolean),JSON.stringify(references));
 checks.push('Unchanged Go snapshot branches retain their React object references');
 // A subsequent real hit must still play once and update HP and the battle log.
 await page.locator('.hand-card:has(.kind-sha)').click();
 await page.locator('[data-pid="2"] .seat-target').click();
 await page.getByRole('button',{name:'出牌',exact:true}).click();
 await page.waitForFunction(key=>globalThis.localEffectsFixture.snapshot().hurt?.key!==key,before.hurt.key);
 const hit=await snapshot();assert.equal(hit.players[2].hp,1);assert.equal(hit.hurt.amount,2); // Mauser adds one damage against the empty hand.
 await page.locator('[data-pid="2"] .hurt-num').waitFor({state:'visible'});
 await page.screenshot({path:out+'/new-real-hit.png'});
 await page.waitForTimeout(800);assert.equal(await page.locator('.hurt-num').count(),0);
 assert.ok(hit.log.length>before.log.length);checks.push('A new actual hit reduces HP and plays its damage animation normally, then expires');
 assert.deepEqual(errors,[]);
}finally{writeFileSync(out+'/report.json',JSON.stringify({checks,observed,errors},null,2));await browser.close();}
console.log(JSON.stringify({checks,observed,errors},null,2));
