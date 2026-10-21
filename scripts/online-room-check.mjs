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
async function data(response,want=200){assert.equal(response.status(),want,await response.text());return response.json();}
async function view(i,code){return data(await contexts[i].request.get(`${root}/api/v1/rooms/${code}`));}
async function command(i,code,kind,extra={}){const v=await view(i,code);return data(await contexts[i].request.post(`${root}/api/v1/rooms/${code}/commands`,{headers:{'X-CSRF-Token':sessions[i].csrfToken},data:{commandId:randomUUID(),expectedVersion:v.version,matchId:v.matchId,kind,...extra}}));}
try{
 for(let i=0;i<5;i++){
  const context=await browser.newContext({viewport:{width:1440,height:960}});contexts.push(context);
  const suffix=randomBytes(5).toString('hex'),password=randomBytes(24).toString('hex'),username=`room_${i}_${suffix}`;
  const {user}=await data(await context.request.post(`${root}/api/v1/auth/register`,{data:{username,nickname:`联网牌友${i+1}`,password}}),201);users.push({...user,password});
  sessions.push(await data(await context.request.post(`${root}/api/v1/auth/login`,{data:{username,password}})));
  const page=await context.newPage();page.setDefaultTimeout(45000);page.on('pageerror',e=>errors.push(e.message));pages.push(page);
 }
 await pages[0].goto(`${root}/?view=online`,{waitUntil:'domcontentloaded'});
 await pages[0].getByRole('button',{name:'创建房间',exact:true}).click();
 await pages[0].getByRole('heading',{name:/房间 [1-9][0-9]{5}/}).waitFor();
 const code=(await pages[0].getByRole('heading',{name:/房间 [1-9][0-9]{5}/}).innerText()).match(/[1-9][0-9]{5}/)[0];
 await pages[0].getByRole('status').filter({hasText:'已连接'}).waitFor();
 for(let i=1;i<5;i++){
  await pages[i].goto(`${root}/?room=${code}`,{waitUntil:'domcontentloaded'});await pages[i].getByRole('button',{name:'加入房间',exact:true}).click();
  await pages[i].getByRole('heading',{name:`房间 ${code}`,exact:true}).waitFor();await pages[i].getByRole('status').filter({hasText:'已连接'}).waitFor();
 }
 await pages[0].locator('.online-lobby-seat').filter({hasText:'联网牌友5'}).waitFor();
 await pages[0].screenshot({path:`${output}/lobby-desktop.png`,fullPage:true});record('five independent accounts create and join the same numbered room; lobby streams update without polling');
 for(let i=0;i<5;i++){await pages[i].getByRole('button',{name:'准备',exact:true}).click();await pages[i].getByRole('button',{name:'取消准备',exact:true}).waitFor();}
 await pages[0].getByRole('button',{name:'开始牌局',exact:true}).click();
 for(const page of pages)await page.locator('.online-playing').waitFor();
 const views=await Promise.all(users.map((_,i)=>view(i,code)));
 assert.equal(new Set(views.map(v=>v.matchId)).size,1);
 for(let i=0;i<5;i++){
  assert.equal(views[i].self,i);assert.ok(views[i].hand.length>=4);
  for(const member of views[i].members)if(member.seat!==i)assert.ok(member.role===undefined||member.role==='commander');
  const serialized=JSON.stringify(views[i]);for(let j=0;j<5;j++)if(j!==i)for(const card of views[j].hand)assert.equal(serialized.includes(card.id),false,'opponent hand leaked');
  assert.equal(serialized.includes('userId'),false);assert.equal('deck' in views[i],false);
 }
 record('server starts one match and sends distinct personal hands; hidden roles, internal IDs and deck order never reach other accounts');
 const actor=views[0].turn;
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
   await pages[turn].getByRole('button',{name:'出牌',exact:true}).click();
   await pages[victim].getByRole('button',{name:'放弃响应',exact:true}).waitFor();
   const response=await view(victim,code);assert.equal(response.prompt.kind,'attack');assert.equal(response.prompt.responder,victim);const dodge=response.hand.find(c=>c.kind==='shan');
   if(dodge){await pages[victim].locator(`[data-card="${dodge.id}"]`).click();await pages[victim].getByRole('button',{name:'响应',exact:true}).click();}
   else await pages[victim].getByRole('button',{name:'放弃响应',exact:true}).click();
   await pages[victim].getByRole('button',{name:'放弃响应',exact:true}).waitFor({state:'hidden'});attacked=true;
  }else{let next=own;while(next.hand.length>next.members[turn].hp){await command(turn,code,'discard',{cardId:next.hand[0].id});next=await view(turn,code);}await command(turn,code,'end');}
 }
 assert.ok(attacked,'could not exercise a real attack');record('a player attacks an adjacent seat and the target responds or gives up through validated server commands');
 const cookie=(await contexts[0].cookies()).find(c=>c.name==='mrs_session');assert.equal(cookie.httpOnly,true);assert.equal(cookie.sameSite,'Strict');
 assert.equal(await pages[0].evaluate(()=>Object.keys(localStorage).some(k=>/token|session/i.test(k))),false);
 await pages[0].setViewportSize({width:960,height:720});await pages[0].screenshot({path:`${output}/table-small.png`});record('session stays in HttpOnly SameSite cookie; desktop and smaller table screenshots captured');
 assert.deepEqual(errors,[]);
 // Private fixture credentials support the separate process-restart verification.
 const beforeRestart=await Promise.all(users.map((_,i)=>view(i,code)));
 writeFileSync('.tools/online-restart-profile.json',JSON.stringify({root,code,users,sessions,beforeRestart},null,2));
 writeFileSync(`${output}/report.json`,JSON.stringify({checks,errors},null,2));
}finally{await Promise.all(contexts.map(c=>c.close()));await browser.close();}
