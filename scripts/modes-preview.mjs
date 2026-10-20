import {chromium} from 'playwright';
import {mkdirSync} from 'node:fs';
const dir='output/playwright/modes';mkdirSync(dir,{recursive:true});
const b=await chromium.launch({channel:'msedge'});const p=await b.newPage({viewport:{width:1366,height:768}});p.on('pageerror',e=>console.log('ERROR',e.message));
await p.goto('http://localhost:5180/');await p.evaluate(()=>document.fonts.ready);await p.screenshot({path:dir+'/hall-1366.png'});
await p.getByRole('radio',{name:/双人协作/}).click();await p.screenshot({path:dir+'/hall-team.png'});await p.getByRole('button',{name:/进入选角/}).click();await p.waitForTimeout(1100);await p.screenshot({path:dir+'/draft-team.png'});
for(let i=0;i<8;i++){const ready=p.getByRole('button',{name:'进入牌局',exact:true});if(await ready.count()){await ready.click();break;}const opts=p.locator('.draft-pool [role=radio]:not(:disabled)');if(await opts.count()){await opts.first().click();await p.getByRole('button',{name:'确认选将',exact:true}).click();}await p.waitForTimeout(950);}
await p.locator('.stage').waitFor();await p.waitForTimeout(200);await p.screenshot({path:dir+'/battle-team.png'});await b.close();
