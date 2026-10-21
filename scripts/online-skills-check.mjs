// Destructive test accounts only. Never point this fixture at the production site.
import {chromium} from 'playwright';
import {randomBytes,randomUUID} from 'node:crypto';
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
if(!process.env.ONLINE_SKILLS_PROFILE)throw new Error('Set ONLINE_SKILLS_PROFILE from the isolated five-player check');
const profile=JSON.parse(readFileSync(process.env.ONLINE_SKILLS_PROFILE,'utf8').replace(/^\uFEFF/,'')),root=profile.root;
if(!['localhost','127.0.0.1'].includes(new URL(root).hostname))throw new Error('Isolated loopback only');
const browser=await chromium.launch({channel:'msedge',headless:true}),out='output/playwright/online-skills',checks=[],errors=[];mkdirSync(out,{recursive:true});
async function json(r,want=200){assert.equal(r.status(),want,await r.text());await new Promise(resolve=>setTimeout(resolve,350));return r.json();}
try{
 for(let game=0;game<2;game++){
  const contexts=[],pages=[],sessions=[],chars=game===0?['jiang','daili','songml','lanping','wangyq']:['luxun','shinji','zhangxl','wangjw','duyuesheng'];
  try{
   for(let i=0;i<5;i++){
    const c=await browser.newContext({viewport:{width:1440,height:960}});contexts.push(c);
    let user=profile.users[i];
    if(game===1){const suffix=randomBytes(5).toString('hex');user={username:`skill_${i}_${suffix}`,password:randomBytes(20).toString('hex')};await json(await c.request.post(root+'/api/v1/auth/register',{data:{...user,nickname:`技能牌友${i+1}`}}),201);}
    sessions.push(await json(await c.request.post(root+'/api/v1/auth/login',{data:{username:user.username,password:user.password}})));
    const page=await c.newPage();page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));pages.push(page);
   }
   const current=await json(await contexts[0].request.get(root+'/api/v1/rooms/current'));
   let room=current.code?await json(await contexts[0].request.get(`${root}/api/v1/rooms/${current.code}`)):await json(await contexts[0].request.post(root+'/api/v1/rooms',{headers:{'X-CSRF-Token':sessions[0].csrfToken},data:{commandId:randomUUID(),private:true,password:''}}));
   assert.equal(room.status,'waiting');assert.equal(room.members.length,1);
   // The API returns the personal view directly for creation.
   const code=room.code;
   const view=async i=>json(await contexts[i].request.get(`${root}/api/v1/rooms/${code}`));
   const command=async(i,kind,extra={})=>{const v=kind==='join'?await view(0):await view(i);return json(await contexts[i].request.post(`${root}/api/v1/rooms/${code}/commands`,{headers:{'X-CSRF-Token':sessions[i].csrfToken},data:{commandId:randomUUID(),expectedVersion:v.version,matchId:v.matchId,kind,...extra}}));};
   for(let i=1;i<5;i++)await command(i,'join');
   for(let i=0;i<5;i++){await pages[i].goto(`${root}/?room=${code}`,{waitUntil:'domcontentloaded'});await pages[i].locator('.online-connection.is-connected').waitFor();}
   for(let i=0;i<5;i++)await command(i,'ready');
   room=await view(0);
   if(game===1)chars[4]=room.characters.find(c=>!chars.includes(c.id)&&!c.skills?.length).id;
   for(let i=0;i<5;i++){await command(i,'choose',{charId:chars[i]});await command(i,'confirm');}
   for(const page of pages)await page.locator('.online-playing').waitFor();
   const used=new Set(),prompts=new Set();let turns=0,polluted=false;
   async function resolve(){
    for(let guard=0;guard<70;guard++){
     const v=await view(0),d=v.decision;if(!d)return;
     const actor=d.responder,page=pages[actor],own=await view(actor),kind=d.kind;prompts.add(kind);
     if(own.decision?.id!==d.id)continue;
     try{await page.locator('.online-decision').waitFor();}catch(e){await page.screenshot({path:`${out}/decision-error.png`});console.error(JSON.stringify({kind,actor,errors,connection:await page.locator('.online-connection').innerText(),message:await page.locator('.online-message').allTextContents(),latest:(await view(actor)).decision}));throw e;}
     if(kind==='offers'){await page.getByRole('button',{name:'同意结盟',exact:true}).click();}
     else if(kind==='guilu'){await page.getByLabel('归路体力',{exact:true}).fill('0');await page.getByRole('button',{name:'确认技能选择',exact:true}).click();}
     else if(kind==='fenggong'){await page.getByLabel('强化危安',{exact:true}).check();await page.getByLabel('失去戏骨，获得乱权',{exact:true}).check();await page.getByRole('button',{name:'确认技能选择',exact:true}).click();}
     else if(kind==='qibi'||kind==='huomo'){await page.getByLabel('技能目标',{exact:true}).selectOption(String((actor+1)%5));await page.getByRole('button',{name:'确认技能选择',exact:true}).click();}
     else if(kind==='qibi-pool'){
      const cards=page.locator('.online-decision-cards>button');if(!polluted&&await cards.count()){await cards.first().click();polluted=true;}await page.screenshot({path:`${out}/qibi-private.png`});await page.getByRole('button',{name:'确认技能选择',exact:true}).click();
      for(let i=0;i<5;i++)if(i!==actor){const other=await view(i);assert.ok(!other.decision?.cards&&!other.decision?.top);}
     }else if(kind==='ciyou'){await page.getByRole('button',{name:'展示牌堆底',exact:true}).click();}
     else if(kind==='ciyou-order'){await page.getByRole('button',{name:'确认技能选择',exact:true}).click();}
     else {await command(actor,'pass',{promptId:own.decision.id});}
    }
    throw new Error('skill queue did not settle');
   }
   while(turns<18){
    await resolve();let v=await view(0);if(v.status!=='playing')break;const actor=v.turn,page=pages[actor];v=await view(actor);
    const ch=v.members[actor].charId;
    if(!used.has(ch)){
     if(ch==='jiang'){await page.getByRole('button',{name:'毁堤',exact:true}).click();await page.screenshot({path:`${out}/huidi.png`});}
     if(ch==='songml'){await page.getByRole('button',{name:'挽尊',exact:true}).click();}
     if(ch==='zhangxl'){await page.getByRole('button',{name:'帮主',exact:true}).click();}
     if(ch==='shinji'){await page.getByRole('button',{name:'活墨',exact:true}).click();}
     if(ch==='wangyq'&&v.hand.length){await page.getByLabel('出牌操作',{exact:true}).selectOption('place');await page.locator(`[data-card="${v.hand[0].id}"]`).click();await page.getByLabel(`目标 ${v.members[(actor+1)%5].nickname}`,{exact:true}).check();await page.getByRole('button',{name:'置奸',exact:true}).click();}
     if(ch==='daili'&&v.hand.length){await page.getByLabel('出牌操作',{exact:true}).selectOption('anliu');await page.locator(`[data-card="${v.hand[0].id}"]`).click();await page.getByLabel(`目标 ${v.members[(actor+1)%5].nickname}`,{exact:true}).check();await page.getByRole('button',{name:'出牌',exact:true}).click();}
     used.add(ch);await resolve();
    }
    v=await view(actor);if(v.status!=='playing')break;
    // Use server-validated discards; virtual and Shinji ink are excluded from the limit.
    const has=id=>v.characters.find(c=>c.id===v.members[actor].charId).skills?.some(s=>s.id===id&&!s.derived),limit=()=>Math.max(0,v.members[actor].hp+(has('lizhi')?2:0)+(v.members[actor].equips?.armor?.kind==='shinjibag'?2:0)-(v.members[actor].skills.flags?.yuhuo?1:0));
    while(v.members[actor].alive&&!v.members[actor].skills.flags?.luanquan&&v.hand.filter(c=>!c.virtual&&!(c.ink&&has('dafen'))).length>limit()){const card=v.hand.find(c=>!c.virtual&&!(c.ink&&has('dafen')));await command(actor,'discard',{cardId:card.id});await resolve();v=await view(actor);if(v.status!=='playing')break;}
    if(v.status!=='playing')break;if(v.turn===actor&&v.members[actor].alive)await command(actor,'end');turns++;
   }
   checks.push({game:game+1,characters:[...used],prompts:[...prompts],turns});
   for(const width of [1440,960,390]){await pages[0].setViewportSize({width,height:width===390?844:960});await pages[0].screenshot({path:`${out}/skills-game-${game+1}-${width}.png`});}
   console.log(JSON.stringify(checks.at(-1)));
  }finally{await Promise.all(contexts.map(c=>c.close()));}
 }
 assert.deepEqual(errors,[]);assert.ok(checks.every(c=>c.turns>=10));
 writeFileSync(`${out}/report.json`,JSON.stringify({checks,errors},null,2));
}finally{await browser.close();}
