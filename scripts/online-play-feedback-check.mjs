// Run after npm run build. All browser traffic is fulfilled locally by Playwright.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const project = fileURLToPath(new URL('../', import.meta.url));
const origin = 'http://127.0.0.1:44123';
const index = (await readFile(path.join(project, 'dist/index.html'), 'utf8'))
  .replace(/<meta name="mrs-art-manifest"[^>]*>/, '');
const mime = { '.js':'application/javascript', '.css':'text/css', '.wasm':'application/wasm',
  '.json':'application/json', '.webmanifest':'application/manifest+json', '.webp':'image/webp',
  '.png':'image/png', '.woff2':'font/woff2', '.ogg':'audio/ogg', '.mp3':'audio/mpeg' };

function installRoom(mode) {
  const legacy=mode==='legacy';
  const native = (method, ...args) => {
    const reply = JSON.parse(window.__mrsLocalEngineCall(JSON.stringify({protocol:1, method:'salon/'+method, args})));
    if (reply.error) throw Error(JSON.stringify(reply.error));
    return reply.value;
  };
  const response = (data, status=200) => new Response(JSON.stringify(data), {status, headers:{'Content-Type':'application/json'}});
  let full, room, stream;
  const held=[], applied=new Map();
  const code = '123456';
  const test = window.roomTest = {commands:[], card:null, timings:[]};
  localStorage.setItem('mrs.sfx', JSON.stringify({on:false,vol:0,musicVol:0,voiceVol:0}));
  function view() {
    if (room) return room;
    full = native('createGame', {mode:'landlord3',seed:55,chars:['du','huang','daili'],humanSeat:1});
    Object.assign(full, {phase:'play',turn:0,ask:null,skillPrompt:null,mulligan:null});
    const hand = full.players[0].hand;
    if (!hand.some(c => c.kind === 'sha')) {
      const i = full.deck.findIndex(c => c.kind === 'sha');
      if (i === -1) throw Error('Fixture needs an attack');
      hand.push(...full.deck.splice(i,1));
    }
    if (mode==='sse') {
      const zones=[hand,full.deck,...full.players.slice(1).map(p=>p.hand)];
      test.equips=[['tommy','browning','sniper','mauser'],['vest','mirror','moto','car']].map(kinds=>{
        const zone=zones.find(cards=>cards.some(c=>kinds.includes(c.kind)));
        if (!zone) throw Error('Fixture needs independent equipment slots');
        const card=zone.find(c=>kinds.includes(c.kind));
        if (zone!==hand) hand.push(...zone.splice(zone.indexOf(card),1));
        return card.id;
      });
    }
    const salon = native('playerView',full,0);
    test.card = salon.players[0].hand.find(c => c.kind==='sha' &&
      native('cardUsability',salon,0,c).ok && native('legalTargets',salon,0,c).length)?.id;
    if (!test.card) throw Error('Fixture needs a usable attack and a legal target');
    room = {code,status:'playing',mode:'landlord3',ruleset:'salon',engine:'salon-v4',matchId:'feedback-test',
      self:0,host:0,version:1,turn:0,round:1,phase:salon.phase,salonActor:0,salon,
      members:salon.players.map((p,i)=>({uid:'test'+i,seat:i,nickname:'测试'+i,online:true,alive:true,
        charId:p.charId,ready:true,confirmed:true,hp:p.hp,maxHp:p.maxHp,skills:{},equips:{}})),
      capacity:3,catalogRevision:1,characters:[],hand:[],cardFaces:{},events:[],table:[],log:[],eventSeq:0,
      serverTime:Date.now(),deadline:Date.now()+3600000,...(legacy ? {} : {localSelection:true})};
    return room;
  }
  window.EventSource = class extends EventTarget {
    static CLOSED = 2;
    readyState = 1;
    constructor() {
      super();
      stream=this;
      setTimeout(()=>{if (stream===this && this.readyState===1) test.connection(true);},0);
    }
    close() { this.readyState=2; }
  };
  test.connection = online => {
    if (!online) return stream.onerror?.({});
    stream.onopen?.({});
    test.push(); // The Go room subscription sends the latest snapshot on (re)connect.
  };
  const originalFetch = window.fetch.bind(window);
  window.fetch = async (url, opts) => {
    const u = new URL(typeof url === 'string' ? url : url.url,location.href);
    if (!u.pathname.startsWith('/api/')) return originalFetch(url,opts);
    switch (u.pathname.slice('/api/v1'.length)) {
      case '/setup': return response({required:false});
      case '/me': return response({user:{id:'test0',uid:'test0',role:'player',nickname:'反馈测试'},csrfToken:'fixture'});
      case '/rooms/current': return response({code:room?.self===-1 ? '' : code});
      case '/rooms': return response({rooms:[]});
      case '/rooms/'+code: return response(view());
      case '/rooms/'+code+'/commands': {
        const cmd = JSON.parse(opts.body);
        test.commands.push(cmd);
        const expected={select:'SELECT_CARD',target:'TOGGLE_TARGET',play:'PLAY'};
        if (test.current && test.current.sendMs==null && expected[test.current.action]===cmd.action.type) {
          test.current.sendMs=performance.now()-test.current.started;
        }
        return new Promise((resolve,reject)=>{held.push({cmd,resolve,reject});});
      }
      default: return response({friends:[],incoming:[],outgoing:[],items:[]});
    }
  };
  // Keep the unprojected game private to the synthetic server and reduce each ID once.
  test.apply = (i=held.length-1) => {
    const {cmd} = held[i];
    if (applied.has(cmd.commandId)) return;
    if (cmd.kind==='escape') {
      room={...room,version:room.version+1,serverTime:Date.now(),self:-1,salon:undefined,localSelection:undefined};
      applied.set(cmd.commandId,structuredClone(room));
      return;
    }
    const reduce = action => {full=native('reducer',full,action);};
    if (cmd.selection) {
      reduce({type:'SELECT_CARD',cardId:cmd.selection.cardId});
      for (const playerId of cmd.selection.targets) reduce({type:'TOGGLE_TARGET',playerId});
    }
    reduce(cmd.action);
    const salon=native('playerView',full,0);
    room={...room,version:room.version+1,serverTime:Date.now(),salon,phase:salon.phase,
      localSelection:!legacy && salon.phase==='play' && !salon.ask && !salon.skillPrompt};
    if (legacy) delete room.localSelection;
    applied.set(cmd.commandId,structuredClone(room));
  };
  test.push = () => stream.dispatchEvent(new MessageEvent('view',{data:JSON.stringify(room)}));
  test.finish = (outcome,i=held.length-1) => {
    const {cmd,resolve,reject}=held[i];
    if (outcome==='reject') return resolve(response({error:{code:'ROOM_STALE',message:'牌局状态已变化'}},409));
    if (outcome==='lost') return reject(new TypeError('Fixture dropped ACK'));
    const view=applied.get(cmd.commandId);
    if (!view) throw Error('Missing fixture application');
    resolve(response({view,appliedVersion:view.version,duplicate:outcome==='duplicate'}));
  };
}

const browser = await chromium.launch({channel:'msedge',headless:true});
async function check(mode) {
  const legacy=mode==='legacy', reduced=mode==='reduced';
  const context=await browser.newContext({viewport:{width:1280,height:800},
    serviceWorkers:'block',reducedMotion:reduced?'reduce':'no-preference'});
  const errors=[];
  try {
    await context.route('**/*',async route=>{
      const url=new URL(route.request().url());
      if (url.origin!==origin || route.request().method()!=='GET' || url.pathname.startsWith('/api/')) return route.abort();
      if (url.pathname==='/') return route.fulfill({contentType:'text/html',body:index});
      const base=path.resolve(project,url.pathname.startsWith('/assets/')?'public':'dist');
      const file=path.resolve(base,'.'+decodeURIComponent(url.pathname));
      if (!file.startsWith(base+path.sep)) return route.abort();
      try { await route.fulfill({body:await readFile(file),contentType:mime[path.extname(file)]||'application/octet-stream'}); }
      catch { await route.fulfill({status:404,body:''}); }
    });
    await context.addInitScript(installRoom,mode);
    const page=await context.newPage();
    page.setDefaultTimeout(8000);
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto(origin+'/?view=online&table=landlord3&room=123456',{waitUntil:'domcontentloaded'});
    await page.locator('.hand-card').first().waitFor({timeout:45000});
    const cardId=await page.evaluate(()=>roomTest.card);
    const hand=page.locator('.hand-card[data-card="'+cardId+'"]');
    const play=page.getByRole('button',{name:'出牌',exact:true});
    const commands=()=>page.evaluate(()=>roomTest.commands);
    const waitCommands=n=>page.waitForFunction(n=>roomTest.commands.length>=n,n,{timeout:5000});
    const ack=()=>page.evaluate(()=>{roomTest.apply();roomTest.finish('ack');});
    const snapshot=()=>page.evaluate(()=>({
      hand:[...document.querySelectorAll('.hand-card')].map(c=>c.dataset.card),
      hp:[...document.querySelectorAll('.health-rail')].map(h=>h.getAttribute('aria-label')),
      discard:document.querySelector('[data-pile="discard"],[data-zone="discard"] figcaption')?.textContent,
      log:document.querySelector('.log-count')?.textContent,
    }));
    await page.locator('[data-pile="discard"],[data-zone="discard"] figcaption').first().waitFor({state:'attached'});
    const before=await snapshot();
    assert.ok(before.hand.includes(cardId) && before.hp.length===3 && before.log!=null && before.discard!=null,'Expected visible table');
    assert.equal((await commands()).length,0);
    if (mode==='escape') {
      await page.getByRole('button',{name:'设置',exact:true}).first().click();
      await page.getByRole('button',{name:'逃跑',exact:true}).click();
      await page.getByRole('button',{name:'确认',exact:true}).click();
      await waitCommands(1);
      assert.deepEqual((await commands()).map(c=>c.kind),['escape']);
      await page.evaluate(()=>{roomTest.apply();roomTest.push();});
      const hall=page.getByRole('heading',{name:'在线联机'});
      async function checkHall() {
        await hall.waitFor();
        const params=new URL(page.url()).searchParams;
        assert.equal(params.get('table'),'landlord3');
        assert.equal(params.has('room'),false,'A released seat must leave the room URL');
        assert.equal(await page.getByRole('button',{name:/返回房间/}).count(),0,'A released seat cannot be resumed');
        assert.equal(await page.locator('.online-retry').count(),0);
      }
      await checkHall();
      await page.evaluate(()=>roomTest.finish('ack'));
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      await checkHall();
      assert.deepEqual(errors,[]);
      console.log('PASS escape (seat released by SSE, room and resume cleared before late ACK)');
      return;
    }
    if (mode==='sse') {
      const equips=await page.evaluate(()=>roomTest.equips);
      const equipButton=page.getByRole('button',{name:/^装备【/});
      const item=id=>page.locator('.hand-card[data-card="'+id+'"]');
      for (let i=0;i<equips.length;i++) {
        await item(equips[i]).press('Enter');
        await equipButton.waitFor().catch(error=>{
          throw Error('Equipment '+(i+1)+' did not become selectable: '+equips[i],{cause:error});
        });
        await equipButton.click();
        await waitCommands(i+1);
        assert.deepEqual((await commands())[i].selection,{cardId:equips[i],targets:[]});
        const marker=page.locator('.hand-card.is-committing[data-card="'+equips[i]+'"]');
        await marker.waitFor();
        if (i===1) {
          // ACK of the first play arrives during the second. It must not remove the new prelude or lock.
          await page.evaluate(()=>roomTest.finish('ack',0));
          await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
          assert.ok(await marker.isVisible(),'Old ACK removed a newer prelude');
          await hand.evaluate(el=>el.click());
          assert.notEqual(await hand.getAttribute('aria-pressed'),'true','Old ACK unlocked the pending play');
          assert.equal((await commands()).length,2);
        }
        await page.evaluate(i=>{roomTest.apply(i);roomTest.push();},i);
        await item(equips[i]).waitFor({state:'detached'});
      }
      // Second SSE also unblocks the next draft. Its late HTTP must preserve that draft.
      await hand.press('Enter');
      const selected=page.locator('.hand-card.selected[data-card="'+cardId+'"]');
      await selected.waitFor();
      await page.evaluate(()=>roomTest.finish('ack',1));
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      assert.ok(await selected.isVisible(),'Late ACK erased the next local draft');
      assert.equal((await commands()).length,2);
      assert.deepEqual(errors,[]);
      console.log('PASS sse (two independent plays while HTTP is held; stale ACK during a play and a draft)');
      return;
    }
    async function markClick(locator, action, selector) {
      await locator.evaluate((el,{action,selector})=>{
        // Start timing at actual delivery of the input, independently of Playwright.
        el.addEventListener('click',()=>{
          const row={action,started:performance.now()};
          roomTest.timings.push(row);
          roomTest.current=row;
          const observer=new MutationObserver(()=>{
            if (!document.querySelector(selector)) return;
            observer.disconnect();
            row.domMs=performance.now()-row.started;
            requestAnimationFrame(()=>{row.frameMs=performance.now()-row.started;});
          });
          observer.observe(document.body,{subtree:true,childList:true,attributes:true});
        },{capture:true,once:true});
      },{action,selector});
    }
    async function select() {
      // Actual clicks. The fake server never acknowledges a selection unless explicitly told to.
      if (await hand.getAttribute('aria-pressed')!=='true') {
        await markClick(hand,'select','.hand-card.selected');
        // The hand is laid out in a fan. Activate this exact card through its native button.
        await hand.press('Enter');
        if (legacy) { await waitCommands(1); assert.equal((await commands())[0].action.type,'SELECT_CARD'); await ack(); }
        await page.locator('.hand-card.selected[data-card="'+cardId+'"]').waitFor();
      }
      const target=page.locator('.seat-target').first();
      const pid=await target.evaluate(e=>Number(e.closest('[data-pid]').dataset.pid));
      if (!await page.locator('.seat.is-targeted').count()) {
        await markClick(target,'target','.seat.is-targeted');
        await target.press('Enter');
        if (legacy) { await waitCommands(2); assert.equal((await commands())[1].action.type,'TOGGLE_TARGET'); await ack(); }
        await page.locator('[data-pid="'+pid+'"] .seat.is-targeted').waitFor();
      }
      return pid;
    }
    const pid=await select();
    if (legacy) {
      await play.click();
      await waitCommands(3);
      const seq=await commands();
      assert.deepEqual(seq.map(c=>c.action.type),['SELECT_CARD','TOGGLE_TARGET','PLAY']);
      assert.ok(seq.every(c=>!c.selection),'Legacy requests must preserve gradual server selection');
      await ack();
      await hand.waitFor({state:'detached'});
    } else {
      assert.equal((await commands()).length,0,'Selecting the card and target must be entirely local');
      const selectedRaise=await hand.evaluate(el=>getComputedStyle(el).getPropertyValue('--raise'));
      await markClick(play,'play','.hand-card.is-committing');
      await play.evaluate(button=>{button.click();button.click();});
      await waitCommands(1);
      const [cmd]=await commands();
      assert.equal(cmd.action.type,'PLAY');
      assert.deepEqual(cmd.selection,{cardId,targets:[pid]});
      const committing=page.locator('.hand-card.is-committing[data-card="'+cardId+'"]');
      await committing.waitFor();
      await page.getByText('正在出牌…',{exact:true}).first().waitFor();
      // Deliberately withhold both ACK and SSE for at least 350 ms after the visual appears.
      await page.evaluate(()=>new Promise(resolve=>setTimeout(resolve,350)));
      const style=await committing.evaluate(el=>{
        const card=getComputedStyle(el);
        return {raise:card.getPropertyValue('--raise'),transition:card.transitionProperty,duration:parseFloat(card.transitionDuration),
          outline:getComputedStyle(el.querySelector('.card-face')).outlineStyle};
      });
      assert.equal(style.outline,'solid','A held play must have a visible marker');
      if (reduced) assert.notEqual(style.raise,'50px','Reduced motion should skip the committing lift');
      else {
        assert.notEqual(style.raise,selectedRaise,'The prelude must raise the card before the held reply');
        assert.ok(style.transition.includes('transform') && style.duration>0,'The card lift must be animated');
      }
      assert.deepEqual(await snapshot(),before,'Before authority arrives, hand, HP, discard and log must stay put');
      assert.equal((await commands()).length,1,'Double click must issue exactly one POST');
      await page.evaluate(()=>{roomTest.current.heldMs=performance.now()-roomTest.current.started;});

      if (reduced) {
        // The connection fails while the server is still processing. Its resumed stream initially
        // reports the old state. The command succeeds after that snapshot but its ACK/SSE is lost.
        await page.evaluate(()=>{roomTest.connection(false);roomTest.finish('lost');});
        await page.evaluate(()=>{roomTest.connection(true);roomTest.apply(0);});
        await page.getByRole('button',{name:'重试原操作'}).click();
        await waitCommands(2);
        assert.deepEqual((await commands())[1],cmd,'Retry must reuse the original ID, selection and version');
        await page.evaluate(()=>{roomTest.apply();roomTest.finish('duplicate');});
        await hand.waitFor({state:'detached'});
      } else {
        await page.evaluate(()=>roomTest.finish('reject'));
        await committing.waitFor({state:'detached'});
        await page.getByText('正在出牌…',{exact:true}).first().waitFor({state:'hidden'});
        assert.deepEqual(await snapshot(),before,'Rejected play must leave the authoritative table intact');
        await select();
        await play.click();
        await waitCommands(2);
        assert.notEqual((await commands())[1].commandId,cmd.commandId,'A new play gets a fresh ID after rejection');
        await page.evaluate(()=>{roomTest.apply();roomTest.push();});
        await hand.waitFor({state:'detached'});
        const settled=await snapshot();
        assert.ok(Number(settled.log)>Number(before.log),'Authoritative play should appear in the battle log');
        await page.evaluate(()=>{roomTest.finish('ack');roomTest.push();});
        await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
        const after=await snapshot();
        assert.deepEqual(after.hand,settled.hand);
        assert.deepEqual(after.hp,settled.hp);
        assert.equal(after.log,settled.log,'Late ACK and repeated SSE must not settle twice');
        assert.equal((await commands()).length,2);
      }
    }
    assert.deepEqual(errors,[]);
    const timings=await page.evaluate(()=>roomTest.timings.map(({action,domMs,frameMs,sendMs,heldMs})=>({
      action,domMs:Math.round(domMs),...(frameMs==null?{}:{frameMs:Math.round(frameMs)}),...(sendMs==null?{}:{sendMs:Math.round(sendMs)}),
      ...(heldMs==null?{}:{heldMs:Math.round(heldMs)})
    })));
    console.log('PASS',mode,JSON.stringify(timings));
  } finally { await context.close(); }
}
const modes=process.argv.slice(2);
try {
  for (const mode of modes.length ? modes : ['normal','reduced','sse','legacy','escape']) {
    assert.ok(['normal','reduced','sse','legacy','escape'].includes(mode),'Unknown scenario '+mode);
    await check(mode);
  }
}
finally { await browser.close(); }
