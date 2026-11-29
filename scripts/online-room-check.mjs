// Explicit isolated loopback fixture only: registers five players and plays real HTTP commands.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
if (!process.env.ONLINE_UI_URL) throw new Error('Set ONLINE_UI_URL to an isolated local fixture');
const root = process.env.ONLINE_UI_URL.replace(/\/$/, '');
if (!['localhost','127.0.0.1'].includes(new URL(root).hostname)) throw new Error('Loopback test site required');
const output='output/playwright/online-room';mkdirSync(output,{recursive:true});
const browser=await chromium.launch({channel:'msedge',headless:true});
const contexts=[],pages=[],users=[],sessions=[],checks=[],errors=[];
const record=s=>{checks.push(s);console.log(s);};
const roomPassword=randomBytes(12).toString('hex');
async function data(response,want=200){assert.equal(response.status(),want,await response.text());return response.json();}
async function view(i,code){return data(await contexts[i].request.get(`${root}/api/v1/rooms/${code}`));}
async function command(i,code,kind,extra={}){const v=await view(i,code);return data(await contexts[i].request.post(`${root}/api/v1/rooms/${code}/commands`,{headers:{'X-CSRF-Token':sessions[i].csrfToken},data:{commandId:randomUUID(),expectedVersion:v.version,matchId:v.matchId,kind,...extra}}));}
try{
 for(let i=0;i<5;i++){
  const context=await browser.newContext({viewport:{width:1440,height:960}});contexts.push(context);
  const suffix=randomBytes(5).toString('hex'),password=randomBytes(24).toString('hex'),username=`room_${i}_${suffix}`;
  const {user}=await data(await context.request.post(`${root}/api/v1/auth/register`,{data:{username,nickname:i===0?'联网牌友一二三四五六七八九十一二三四五六七八九十一二三四五六七八':`联网牌友${i+1}`,password}}),201);users.push({...user,password});
  sessions.push(await data(await context.request.post(`${root}/api/v1/auth/login`,{data:{username,password}})));
  const page=await context.newPage();page.setDefaultTimeout(45000);page.on('pageerror',e=>errors.push(e.message));pages.push(page);
 }
 await pages[0].goto(root,{waitUntil:'domcontentloaded'});
 await pages[0].getByRole('button',{name:'点击开始游戏',exact:true}).click();
 await pages[0].locator('#hall-mode-identity5').click();
 await pages[0].screenshot({path:`${output}/home-modes.png`,fullPage:true});
 await pages[0].getByRole('button',{name:/进入选角/}).click();await pages[0].locator('.pick-screen').waitFor();
 await pages[0].goto(root,{waitUntil:'domcontentloaded'});
 await pages[0].getByRole('button',{name:'点击开始游戏',exact:true}).click();
 await pages[0].getByRole('button',{name:'账号房间',exact:true}).click();
 await pages[0].getByRole('heading',{name:'在线联机',exact:true}).waitFor();
 await pages[0].getByLabel('对局规则',{exact:true}).selectOption('packages');
 await pages[0].getByLabel('创建房间密码',{exact:true}).fill(roomPassword);
 await pages[0].getByRole('button',{name:'创建房间',exact:true}).click();
 await pages[0].getByRole('heading',{name:/房间 [1-9][0-9]{5}/}).waitFor();
 const code=(await pages[0].getByRole('heading',{name:/房间 [1-9][0-9]{5}/}).innerText()).match(/[1-9][0-9]{5}/)[0];
 await pages[0].getByRole('status').filter({hasText:'已连接'}).waitFor();
 assert.equal(await pages[0].getByRole('region',{name:'选择角色',exact:true}).count(),0);
 assert.equal(await pages[0].locator('.online-character-option,select').count(),0);
 await pages[0].getByRole('button',{name:'准备',exact:true}).click();await pages[0].getByRole('button',{name:'取消准备',exact:true}).waitFor();
 await pages[0].getByRole('button',{name:'取消准备',exact:true}).click();await pages[0].getByRole('button',{name:'准备',exact:true}).waitFor();
 for(const width of [1440,960,390]){
  await pages[0].setViewportSize({width,height:960});
  const nickname=pages[0].locator('.online-account-name'),status=pages[0].locator('.online-connection'),back=pages[0].locator('.online-back');
  assert.equal(await nickname.innerText(),users[0].nickname);
  const boxes=await Promise.all([nickname,status,back].map(el=>el.boundingBox()));
  assert.ok(boxes.every(Boolean));
  assert.ok(Math.abs(boxes[0].y+boxes[0].height/2-boxes[1].y-boxes[1].height/2)<2,'nickname and status misaligned');
  assert.ok(Math.abs(boxes[1].y+boxes[1].height/2-boxes[2].y-boxes[2].height/2)<2,'status and back misaligned');
  assert.ok(boxes[0].x+boxes[0].width<=boxes[1].x&&boxes[1].x+boxes[1].width<=boxes[2].x,'header overlaps');
  assert.ok(await pages[0].evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'horizontal overflow');
  await pages[0].screenshot({path:`${output}/waiting-header-${width}.png`,fullPage:true});
 }
 await pages[0].setViewportSize({width:1440,height:960});
 await contexts[0].setOffline(true);await pages[0].locator('.online-connection').filter({hasText:'正在重连'}).waitFor();
 assert.equal(await pages[0].locator('.online-account-name').innerText(),users[0].nickname);
 await contexts[0].setOffline(false);await pages[0].locator('.online-connection').filter({hasText:'已连接'}).waitFor();
 record('nickname, connection status and return action stay aligned at desktop and mobile widths; reconnect does not replace nickname');
 for(let i=1;i<5;i++){
  await pages[i].goto(`${root}/?room=${code}`,{waitUntil:'domcontentloaded'});
  if(i===1){await pages[i].getByRole('button',{name:`加入房间 ${code} 需要密码`,exact:true}).click();}
  else await pages[i].getByRole('button',{name:'加入房间',exact:true}).click();
  const dialog=pages[i].getByRole('dialog',{name:'输入房间密码'});await dialog.waitFor();
  if(i===1){
   await dialog.getByLabel('加入房间密码',{exact:true}).fill('wrong-secret');await dialog.getByRole('button',{name:'确认加入',exact:true}).click();
   await pages[i].getByRole('alert').filter({hasText:'正确的房间密码'}).waitFor();assert.equal((await data(await contexts[i].request.get(`${root}/api/v1/rooms/current`))).code,'');
   await pages[i].screenshot({path:`${output}/password-prompt.png`,fullPage:true});
  }
  await dialog.getByLabel('加入房间密码',{exact:true}).fill(roomPassword);await dialog.getByRole('button',{name:'确认加入',exact:true}).click();
  await pages[i].locator('.online-lobby').waitFor();await pages[i].getByRole('status').filter({hasText:'已连接'}).waitFor();
 }
 await pages[0].locator('.online-lobby-seat').filter({hasText:'联网牌友5'}).waitFor();
 const waiting=await Promise.all(users.map((_,i)=>view(i,code)));
 for(const v of waiting){assert.equal(v.preparation,'gathering');assert.equal(v.matchId,'');assert.ok(v.members.every(p=>!p.role&&!p.charId&&!p.confirmed));}
 assert.equal(await pages[0].locator('.online-character-option,select').count(),0);
 await pages[0].screenshot({path:`${output}/waiting-ready-desktop.png`,fullPage:true});
 for(let i=0;i<5;i++){
  await pages[i].getByRole('button',{name:'准备',exact:true}).click();
  if(i<4)await pages[i].getByRole('button',{name:'取消准备',exact:true}).waitFor();
 }
 for(const page of pages)await page.locator('.online-selection').waitFor();
 const prepared=await Promise.all(users.map((_,i)=>view(i,code)));
 for(let i=0;i<5;i++){assert.equal(prepared[i].preparation,'choosing');assert.equal(prepared[i].status,'waiting');assert.equal(prepared[i].hand.length,0);assert.ok(prepared[i].members[i].role);for(const p of prepared[i].members)if(p.seat!==i)assert.ok(!p.role||p.role==='commander');}
 await pages[0].screenshot({path:`${output}/lobby-desktop.png`,fullPage:true});record('waiting room contains only readiness; five online ready players enter a separate identity and character selection stage; password and privacy checks pass');
 for(let i=0;i<5;i++){
  await pages[i].getByRole('button',{name:`选择角色 ${prepared[i].characters[i].name}`,exact:true}).click();
  await pages[i].getByRole('button',{name:`选择角色 ${prepared[i].characters[i].name}`,exact:true,pressed:true}).waitFor();
  if(i===0){
   await pages[i].reload({waitUntil:'domcontentloaded'});await pages[i].locator('.online-selection').waitFor();await pages[i].locator('.online-connection').filter({hasText:'已连接'}).waitFor();
   const restored=await view(i,code);assert.equal(restored.members[i].charId,prepared[i].characters[i].id);assert.equal(restored.matchId,prepared[i].matchId);assert.equal(restored.members[i].role,prepared[i].members[i].role);
  }
  await pages[i].getByRole('button',{name:'确认选角',exact:true}).click();
  if(i<4)await pages[i].getByRole('button',{name:'已确认，等待同桌',exact:true}).waitFor();
 }
 for(const page of pages)await page.locator('.online-playing').waitFor();
 const views=await Promise.all(users.map((_,i)=>view(i,code)));
 assert.equal(new Set(views.map(v=>v.matchId)).size,1);
 for(let i=0;i<5;i++){
  assert.equal(views[i].self,i);assert.ok(views[i].hand.length>=4);
  assert.equal(views[i].members[i].role,prepared[i].members[i].role);assert.equal(views[i].matchId,prepared[i].matchId);
  for(const member of views[i].members)if(member.seat!==i)assert.ok(member.role===undefined||member.role==='commander');
  const serialized=JSON.stringify(views[i]);for(let j=0;j<5;j++)if(j!==i)for(const card of views[j].hand)assert.equal(serialized.includes(card.id),false,'opponent hand leaked');
  assert.equal(serialized.includes('userId'),false);assert.equal('deck' in views[i],false);
 }
 record('fifth character confirmation starts automatically, preserving assigned identities and character choices; hidden information stays private');
 if(views[0].engine!=='identity5-basic-v1'){
  for(let seat=0;seat<5;seat++)await pages[0].locator(`[data-online-fx="draw"][data-source-seat="${seat}"]`).first().waitFor({state:'attached'});
  assert.ok(await pages[0].locator('[data-online-fx="draw"]').evaluateAll(els=>els.every(e=>Number(e.dataset.fromX)>0&&Number(e.dataset.fromY)>0)),'draw animation started before the deck anchor was ready');
 }
 const actor=views[0].turn;
 for(const page of pages){const bounds=await page.getByRole('region',{name:'回合倒计时'}).boundingBox();assert.ok(bounds.x>800&&bounds.y<150,'countdown must be top-right');}
 await pages[actor].screenshot({path:`${output}/table-desktop.png`});
 const before=await view(actor,code);await pages[actor].reload({waitUntil:'domcontentloaded'});await pages[actor].locator('.online-playing').waitFor();await pages[actor].getByRole('status').filter({hasText:'已连接'}).waitFor();
 const after=await view(actor,code);assert.equal(after.matchId,before.matchId);assert.equal(after.self,before.self);assert.deepEqual(after.hand,before.hand);record('refresh reconnects to the same seat and restores the authoritative hand');
 // Use a real available legal card, checking simultaneous retries at the transport boundary.
 let v=await view(actor,code),kind='end',extra={};const draw=v.hand.find(c=>c.kind==='wuzhong');
 if(draw){kind='play';extra={cardId:draw.id};}else if(v.hand.length>v.members[actor].hp){kind='discard';extra={cardId:v.hand[0].id};}
 const cmd={commandId:randomUUID(),expectedVersion:v.version,matchId:v.matchId,kind,...extra};
 const post=()=>contexts[actor].request.post(`${root}/api/v1/rooms/${code}/commands`,{headers:{'X-CSRF-Token':sessions[actor].csrfToken},data:cmd});
 const retries=await Promise.all([post(),post()]);const acks=await Promise.all(retries.map(r=>data(r)));assert.equal(acks.filter(a=>a.duplicate).length,1);assert.equal(acks[0].appliedVersion,acks[1].appliedVersion);
 record('concurrent retransmission acknowledges the same command once without drawing, discarding or advancing twice');
 // Drive legal server decisions until at least one attack response is exercised.
 let attacked=false;
 for(let step=0;step<12&&!attacked;step++){
  const master=await view(0,code);const turn=master.turn;const own=await view(turn,code);
  if(own.prompt)break;
  const sha=own.hand.find(c=>c.kind==='sha');const victim=(turn+1)%5;
  if(sha&&!own.discarding){
   await pages[turn].locator(`[data-card="${sha.id}"]`).click();
   await pages[turn].getByRole('button',{name:`选择目标 ${own.members[victim].nickname}`,exact:true}).click();
   if(own.engine!=='identity5-basic-v1') await Promise.all(pages.map(page=>page.evaluate(({turn,victim})=>{
    window.aimSample=null;
    const selector=`[data-online-fx="aim"][data-source-seat="${turn}"][data-target-seat="${victim}"]`;
    const capture=()=>{
     const fx=document.querySelector(selector);
     if(!fx)return;
     window.aimSample={x1:Number(fx.dataset.fromX),y1:Number(fx.dataset.fromY),x2:Number(fx.dataset.toX),y2:Number(fx.dataset.toY)};
     observer.disconnect();
    };
    const observer=new MutationObserver(capture);
    observer.observe(document.body,{subtree:true,childList:true,attributes:true});
   },{turn,victim})));
   await pages[turn].getByRole('button',{name:'出牌',exact:true}).click();
   if(own.engine!=='identity5-basic-v1')await Promise.all(pages.map(async page=>{
    await page.waitForFunction(()=>!!window.aimSample);
    const endpoints=await page.evaluate(()=>window.aimSample);
    const from=await page.locator(`[data-online-seat="${turn}"] .online-seat`).boundingBox(),to=await page.locator(`[data-online-seat="${victim}"] .online-seat`).boundingBox();
    assert.ok(Math.abs(endpoints.x1-from.x-from.width/2)<2&&Math.abs(endpoints.y1-from.y-from.height/2)<2,'wrong animation source');assert.ok(Math.abs(endpoints.x2-to.x-to.width/2)<2&&Math.abs(endpoints.y2-to.y-to.height/2)<2,'wrong animation destination');
   }));
   await pages[victim].getByRole('button',{name:'放弃响应',exact:true}).waitFor();
   const response=await view(victim,code);assert.equal(response.decision?.kind??response.prompt?.kind,response.engine!=='identity5-basic-v1'?'response':'attack');assert.equal((response.decision??response.prompt).responder,victim);const dodge=response.hand.find(c=>c.kind==='shan');
   if(dodge){if(response.decision)await pages[victim].locator('.online-decision-cards>button').filter({hasText:'闪'}).first().click();else await pages[victim].locator(`[data-card="${dodge.id}"]`).click();await pages[victim].getByRole('button',{name:'响应',exact:true}).click();}
   else await pages[victim].getByRole('button',{name:'放弃响应',exact:true}).click();
   await pages[victim].getByRole('button',{name:'放弃响应',exact:true}).waitFor({state:'hidden'});attacked=true;
  }else{let next=own;while(next.hand.length>next.members[turn].hp){await command(turn,code,'discard',{cardId:next.hand[0].id});next=await view(turn,code);}await command(turn,code,'end');}
 }
 assert.ok(attacked,'could not exercise a real attack');record('a player attacks an adjacent seat and the target responds or gives up through validated server commands');
 if(views[0].engine!=='identity5-basic-v1'){
  const master=await view(0,code),actor=master.turn,viewer=(actor+2)%5;
  await contexts[viewer].setOffline(true);await pages[viewer].locator('.online-connection.is-reconnecting').waitFor();
  let own=await view(actor,code);while(own.hand.length>own.members[actor].hp){await command(actor,code,'discard',{cardId:own.hand[0].id});own=await view(actor,code);}await command(actor,code,'end');
  const advanced=await view(actor,code);await contexts[viewer].setOffline(false);await pages[viewer].locator('.online-connection.is-connected').waitFor();
  await pages[viewer].waitForFunction(seq=>Number(document.querySelector('.online-screen')?.dataset.eventSeq)>=seq,advanced.eventSeq);
  await pages[viewer].waitForTimeout(2800);assert.equal(await pages[viewer].locator('[data-online-fx]').count(),0,'reconnect replayed old animations');
  record('all five seats show initial draw animations from the deck; reconnect receives current state without replaying missed actions');
 }
 const cookie=(await contexts[0].cookies()).find(c=>c.name==='mrs_session');assert.equal(cookie.httpOnly,true);assert.equal(cookie.sameSite,'Strict');
 assert.equal(await pages[0].evaluate(()=>Object.keys(localStorage).some(k=>/token|session/i.test(k))),false);
 await pages[0].setViewportSize({width:960,height:720});await pages[0].screenshot({path:`${output}/table-small.png`});record('session stays in HttpOnly SameSite cookie; desktop and smaller table screenshots captured');
 assert.deepEqual(errors,[]);
 // Private fixture credentials support the separate process-restart verification.
 const beforeRestart=await Promise.all(users.map((_,i)=>view(i,code)));
 mkdirSync('.tools',{recursive:true});
 writeFileSync('.tools/online-restart-profile.json',JSON.stringify({root,code,users,sessions,beforeRestart},null,2));
 writeFileSync(`${output}/report.json`,JSON.stringify({checks,errors},null,2));
}finally{await Promise.all(contexts.map(c=>c.close()));await browser.close();}
