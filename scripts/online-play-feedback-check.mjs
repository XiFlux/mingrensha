// Run after npm run build. All browser traffic is fulfilled locally by Playwright.
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { createDecipheriv } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { checkDecisionPrediction } from './online-prediction-scenarios.mjs';
import { checkPortraitEffects } from './salon/portrait-effects-check.mjs';

const project = fileURLToPath(new URL('../', import.meta.url));
const dist = path.join(project,'dist');
const builtHTML = await readFile(path.join(dist,'index.html'),'utf8');
const manifestURL = builtHTML.match(/\/_art\/manifests\/[a-f0-9]{64}\.json/)?.[0];
if (!manifestURL) throw new Error('Expected a production build with a pinned character catalog');
const art = JSON.parse(await readFile(path.join(dist,manifestURL),'utf8'));
const media = new Map(art.files.map(entry => [entry.path,entry]));
async function installedAsset(entry) {
  const bytes = await readFile(path.join(dist,'_art/blobs',entry.hash+'.bin'));
  const decipher = createDecipheriv('aes-256-gcm',Buffer.from(art.key,'base64'),bytes.subarray(0,12));
  decipher.setAuthTag(bytes.subarray(-16));
  return Buffer.concat([decipher.update(bytes.subarray(12,-16)),decipher.final()]);
}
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
    const rangeTest=mode==='range-targets';
    const gameMode=rangeTest?'identity5':'landlord3';
    const chars=mode==='volley-target'?['majin','huang','daili']:mode==='portrait-effects'?['yuge','gaoyu_haosi','lanping']:rangeTest?['daili','huang','du','zhang','caiyp']:['du','huang','daili'];
    full = native('createGame', {mode:gameMode,seed:55,chars,humanSeat:1});
    Object.assign(full, {phase:'play',turn:0,ask:null,skillPrompt:null,mulligan:null});
    const hand = full.players[0].hand;
    if (!hand.some(c => c.kind === 'sha')) {
      const i = full.deck.findIndex(c => c.kind === 'sha');
      if (i === -1) throw Error('Fixture needs an attack');
      hand.push(...full.deck.splice(i,1));
    }
    if (mode==='sse'||mode==='equipment-calibration') {
      const zones=[hand,full.deck,...full.players.slice(1).map(p=>p.hand)];
      test.equips=[['tommy','browning','sniper','mauser'],['vest','mirror','moto','car']].map(kinds=>{
        const zone=zones.find(cards=>cards.some(c=>kinds.includes(c.kind)));
        if (!zone) throw Error('Fixture needs independent equipment slots');
        const card=zone.find(c=>kinds.includes(c.kind));
        if (zone!==hand) hand.push(...zone.splice(zone.indexOf(card),1));
        return card.id;
      });
    }
    if (rangeTest) {
      const zones=[hand,full.deck,...full.players.slice(1).map(p=>p.hand)];
      const take=kinds=>{
        const zone=zones.find(cards=>cards.some(c=>kinds.includes(c.kind)));
        if(!zone)throw Error('Missing range fixture equipment');
        return zone.splice(zone.findIndex(c=>kinds.includes(c.kind)),1)[0];
      };
      full.players.forEach(p=>{p.skillsDisabled=true;});
      full.players[0].equips.weapon=take(['sniper','mauser','browning']);
      const armor=take(['vest','mirror']);
      hand.push(armor);
      test.armor=armor.id;
    }
    if (mode==='portrait-effects') full.players[2].packMarks={'yuge/0/chengjie/penalty1':1};
    const salon = native('playerView',full,0);
    test.card = salon.players[0].hand.find(c => c.kind==='sha' &&
      native('cardUsability',salon,0,c).ok && native('legalTargets',salon,0,c).length)?.id;
    if (!test.card) throw Error('Fixture needs a usable attack and a legal target');
    if(rangeTest){
      const attack=salon.players[0].hand.find(c=>c.id===test.card);
      const ranged=native('legalTargets',salon,0,attack);
      const unequipped=structuredClone(salon);
      delete unequipped.players[0].equips.weapon;
      const close=native('legalTargets',unequipped,0,attack);
      test.near=close.find(id=>ranged.includes(id));
      test.far=ranged.find(id=>!close.includes(id));
      if(test.near==null||test.far==null) throw Error('Range fixture needs near and distant legal targets');
    }
    room = {code,status:'playing',mode:gameMode,ruleset:'salon',engine:'salon-v4',matchId:'feedback-test',salonCharacters:native('CHARACTERS'),
      self:0,host:0,version:1,turn:0,round:1,phase:salon.phase,salonActor:0,salon,
      members:salon.players.map((p,i)=>({uid:'test'+i,seat:i,nickname:'测试'+i,online:true,alive:true,
        charId:p.charId,ready:true,confirmed:true,hp:p.hp,maxHp:p.maxHp,skills:{},equips:{}})),
      capacity:salon.players.length,catalogRevision:1,characters:[],hand:[],cardFaces:{},events:[],table:[],log:[],eventSeq:0,
      serverTime:Date.now(),deadline:Date.now()+3600000,...(legacy ? {} : {localSelection:true})};
    if(mode==='equipment-calibration'||rangeTest){
      room.catalogId='prediction-fixture';
      room.salonRulesDigest=room.salon?.packRulesDigest;
      room.prediction={schema:1,revision:'salon-prediction-3',catalogId:room.catalogId,rulesDigest:room.salonRulesDigest,equipment:true};
      room.salonClock={id:room.deadline,actor:0,kind:'play',shared:false,startedAt:room.serverTime,durationMs:3600000};
      room.predictionFacts={attackRange:native('attackRange',full,0)};
    }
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
    if(mode==='equipment-calibration'||mode==='range-targets'){
      room.predictionFacts={attackRange:mode==='range-targets'?1:i===0?native('attackRange',full,0):99};
      room.receipt={matchId:room.matchId,commandId:cmd.commandId,appliedVersion:room.version};
    }
    applied.set(cmd.commandId,structuredClone(room));
  };
  if (mode==='volley-target') {
    test.volleyOutcome = () => ({
      phase:full.phase,
      hp:full.players.map(p=>p.hp),
      hits:full.boardCues.filter(c=>c.kind==='volley-projectile').map(c=>[c.target,c.amount]),
    });
    test.offerVolley = () => {
      Object.assign(full.players[0],{isHuman:true,hp:4,maxHp:5,armorPoints:0});
      full=native('reducer',{...full,phase:'resolving',pending:{type:'sha',source:1,target:0,dmg:1,black:false}},{type:'RESOLVE'});
      full=native('reducer',full,{type:'GIVE_UP'});
      const salon=native('playerView',full,0);
      if (salon.publicVolleyCharge?.count!==2 || salon.combatStack) throw Error('Expected projected two-shot offer');
      room={...room,version:room.version+1,salon,phase:salon.phase,localSelection:false,salonActor:0};
      test.push();
      return salon.skillPrompt.windowId;
    };
  }
  if (mode==='skill-cues') test.activate = () => {
    const id=(room.salon.boardCues?.at(-1)?.id ?? 0)+1;
    room={...room,version:room.version+1,salon:{...room.salon,skillCues:[
      {id,kind:'skill-voice',pid:1,key:'jiang/huidi-1'},
      {id:id+1,kind:'skill-activation',pid:1,skill:'huidi'},
    ]}};
    test.push();
  };
  test.push = () => stream.dispatchEvent(new MessageEvent('view',{data:JSON.stringify(room)}));
  if (mode==='portrait-effects') test.portraitState = ({guard, levels, extra, cast, guardBroken=false, alive=true}) => {
    const keys = ['penalty1','penalty2','penalty3'];
    const records = (source, values) => Object.fromEntries(keys.flatMap((key, i) =>
      values?.[i] ? [['yuge/'+source+'/chengjie/'+key,values[i]]] : []));
    full.players[1].packMarks = {...(guard ? {'gaoyu_haosi/ruojing/guard':1} : {}), ...records(0,extra?.[0]), ...records(2,extra?.[1])};
    full.players[2].packMarks = records(0,levels);
    full.players[2].alive = alive;
    const salon = native('playerView',full,0);
    const id = (room.salon.skillCues?.at(-1)?.id ?? 500) + 1;
    salon.skillCues = cast ? [{id,kind:'skill-activation',pid:cast[0],skill:cast[1],guardBroken}] : room.salon.skillCues;
    room = {...room,version:room.version+1,salon};
    test.push();
  };
  if (mode.startsWith('prediction-') || mode==='unknown-revision' || mode==='mismatched-digest') {
    const draft=mode.startsWith('prediction-')?mode.slice('prediction-'.length):'discard';
    const windowId=4816, catalogId='prediction-fixture';
    const publishDecision=()=>{
      const salon=native('playerView',full,0);
      const startedAt=Date.now()-1000, durationMs=90000;
      const digest=mode==='mismatched-digest'?'different-release':salon.packRulesDigest;
      room={...room,version:room.version+1,phase:salon.phase,salon,salonActor:0,catalogId,localSelection:false,salonRulesDigest:digest,
        prediction:{revision:mode==='unknown-revision'?'other-engine':'salon-prediction-3',schema:1,catalogId,rulesDigest:digest,equipment:true,draft,windowId},
        salonClock:{id:windowId,actor:0,kind:draft,shared:false,startedAt,durationMs},
        serverTime:Date.now(),deadline:startedAt+durationMs};
      test.push();
    };
    test.openDecision=()=>{
      const me=full.players[0];
      full.viewerId=0;
      me.skillsDisabled=true;
      me.isHuman=true;
      full.phase=draft;
      full.selectedCardId=null;
      full.discardSel=[];
      if (draft==='respond') {
        full.turn=2;
        full.ask={playerId:0,need:'shan',text:'请打出一张闪'};
        full.pending={type:'sha',source:2,target:0,dmg:1,black:false};
        while (me.hand.filter(c=>c.kind==='shan').length<2) {
          const ix=full.deck.findIndex(c=>c.kind==='shan');
          if(ix<0) throw Error('Missing response fixture');
          me.hand.push(...full.deck.splice(ix,1));
        }
      } else {
        while (native('discardNeed',full,0)<2) me.hand.push(full.deck.shift());
        while (native('discardNeed',full,0)>2) full.deck.push(me.hand.pop());
      }
      publishDecision();
      return {cards:me.hand.filter(c=>draft==='discard'||c.kind==='shan').map(c=>c.id),windowId};
    };
    test.replaceCard=id=>{
      const hand=full.players[0].hand, index=hand.findIndex(c=>c.id===id);
      if (index<0) throw Error('Unknown fixture card');
      const [old]=hand.splice(index,1,full.deck.shift());
      full.deck.push(old);
      publishDecision();
    };
    test.acceptDecision=()=>{
      const cmd=held.at(-1).cmd;
      const cards=cmd.decisionSelection.cardIds;
      if(draft==='discard') full.discardSel=[...cards];
      else full.selectedCardId=cards[0];
      full=native('reducer',full,cmd.action);
      const salon=native('playerView',full,0), version=room.version+1;
      room={...room,salon,salonActor:native('decisionOwner',full),version,phase:salon.phase,
        prediction:undefined,salonClock:undefined,receipt:{commandId:cmd.commandId,matchId:room.matchId,appliedVersion:version}};
      applied.set(cmd.commandId,structuredClone(room));
      test.push();
      return {action:cmd.action,viewer:salon.viewerId,phase:salon.phase,
        remaining:cards.filter(id=>salon.players[0].hand.some(card=>card.id===id))};
    };
    test.laterView=()=>{
      room={...room,version:room.version+2,receipt:undefined};
      test.push();
    };
  }
  if (mode.startsWith('clock')) {
    let clockKey, starts, deadline;
    test.clockStep = step => {
      const give = (pid,kind) => {
        const index=full.deck.findIndex(c=>c.kind===kind);
        if (index<0) throw Error('Missing fixture card '+kind);
        const [card]=full.deck.splice(index,1);
        full.players[pid].hand.push(card);
        return card;
      };
      const reduce = action => {full=native('reducer',full,action);};
      if (step === 'open') {
        full.deck.push(...full.players.flatMap(p=>p.hand));
        // Give both human seats a legal response regardless of character-specific counters.
        for (const p of full.players) { p.hand=[]; p.isHuman=true; p.skillsDisabled=true; }
        const duel=give(0,'juedou');
        test.myCounter=give(0,'wuxie').id;
        test.followCard=give(0,'sha').id;
        give(1,'wuxie');
        give(1,'sha');
        reduce({type:'SELECT_CARD',cardId:duel.id});
        reduce({type:'TOGGLE_TARGET',playerId:1});
        reduce({type:'PLAY'});
      } else if (step === 'push-command') {
        const cmd=held.at(-1).cmd, action=cmd.action;
        if(cmd.decisionSelection){
          if(cmd.decisionSelection.windowId!==room.salonClock.id) throw Error('Stale response fixture');
          full.viewerId=room.self;
          reduce({type:'SELECT_CARD',cardId:cmd.decisionSelection.cardIds[0]});
        }
        if (!native('allowedAction',full,room.self,action)) throw Error('Illegal client action '+action.type);
        full.viewerId=room.self;
        reduce(action);
      } else if (step === 'counter') {
        const pid=native('decisionOwner',full);
        full.viewerId=pid;
        const card=full.players[pid].hand.find(c=>c.kind==='wuxie');
        if (!card) throw Error('Expected a real counter card');
        reduce({type:'WUXIE',use:true,cardId:card.id,method:'normal'});
      } else if (step === 'pass') {
        full.viewerId=native('decisionOwner',full);
        reduce({type:'WUXIE',use:false});
      } else if (step === 'give-up') {
        full.viewerId=native('decisionOwner',full);
        reduce({type:'GIVE_UP'});
      } else if (step !== 'refresh') throw Error('Unknown clock step');
      for (let i=0;full.phase==='resolving' && i<40;i++) reduce({type:'RESOLVE'});
      const decision=native('timedDecision',full);
      if (!decision) throw Error('No clock at '+full.phase+' / '+step);
      const durationMs=decision.kind==='play'?90000:20000;
      if (clockKey!==decision.key) {
        starts=Date.now()-2500;
        deadline=starts+durationMs;
        clockKey=decision.key;
      }
      const salon=native('playerView',full,room.self);
      room={...room,version:room.version+1,salon,salonActor:decision.actor,phase:salon.phase,
        localSelection:decision.kind==='play',serverTime:Date.now(),deadline,
        salonClock:{id:deadline,actor:decision.actor,kind:decision.kind,shared:decision.shared,startedAt:starts,durationMs}};
      if(mode==='clock-prediction'){
        room.catalogId='prediction-fixture';
        room.salonRulesDigest=room.salon?.packRulesDigest;
      room.prediction={schema:1,revision:'salon-prediction-3',catalogId:room.catalogId,rulesDigest:room.salonRulesDigest,equipment:true,
          ...(decision.actor===0&&salon.skillPrompt?.type==='wuxie'?{draft:'wuxie',windowId:deadline}:{})};
        room.receipt=step==='push-command'?{matchId:room.matchId,commandId:held.at(-1).cmd.commandId,appliedVersion:room.version}:undefined;
      }
      test.push();
      if (step==='push-command') {
        applied.set(held.at(-1).cmd.commandId,structuredClone(room));
      }
      return {actor:decision.actor,shared:decision.shared,id:deadline,kind:decision.kind,chain:full.wuxie?.chain,
        hp:full.players[1].hp,hasCounter:full.players[room.self].hand.some(c=>c.id===test.myCounter)};
    };
  }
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
  const legacy=mode==='legacy', reduced=mode==='reduced'||mode==='clock-mobile';
  const context=await browser.newContext({viewport:mode==='clock-mobile'?{width:844,height:390}:{width:1280,height:800},
    serviceWorkers:'block',reducedMotion:reduced?'reduce':'no-preference'});
  const errors=[];
  try {
    await context.route('**/*',async route=>{
      const url=new URL(route.request().url());
      if (url.origin!==origin || route.request().method()!=='GET' || url.pathname.startsWith('/api/')) return route.abort();
      if (url.pathname==='/') return route.fulfill({contentType:'text/html',body:index});
      const entry = media.get(url.pathname);
      if (entry) return route.fulfill({body:await installedAsset(entry),contentType:entry.mime});
      const base=dist;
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
    try { await page.locator('.hand-card').first().waitFor({timeout:45000}); }
    catch (cause) { throw new Error(mode+' failed to enter the table: '+(await page.locator('body').innerText()).slice(0,500)+' '+errors.join(', '),{cause}); }
    if(mode==='volley-target'){
      const offer=await page.evaluate(()=>roomTest.offerVolley());
      const before=await page.evaluate(()=>roomTest.volleyOutcome());
      const launch=page.getByRole('button',{name:'发动',exact:true});
      await launch.waitFor();
      assert.match(await page.locator('.inline-decision').innerText(),/逐枚选目标/);
      assert.equal(await page.locator('.seat-target').count(),0);
      await launch.click();
      await page.waitForFunction(()=>roomTest.commands.length===1);
      assert.deepEqual(await page.evaluate(()=>roomTest.commands[0].action),{type:'PACKAGE_CHOOSE',windowId:offer,choices:['launch']});
      // Deliver the target window over SSE first. A seat may be picked once the
      // launch is acknowledged and the target window can submit commands.
      await page.evaluate(()=>{roomTest.apply(0);roomTest.push();});
      await page.locator('.inline-decision').waitFor({state:'detached'});
      assert.equal(await page.locator('.seat-target').count(),0);
      await page.evaluate(()=>roomTest.finish('ok',0));
      await page.locator('[data-pid="1"] .seat-target').click();
      await page.waitForFunction(()=>roomTest.commands.length===2);
      const second=await page.evaluate(()=>roomTest.commands[1].action);
      assert.notEqual(second.windowId,offer);
      assert.deepEqual(second.choices,['1']);
      await page.evaluate(()=>{roomTest.apply(1);roomTest.finish('ok',1);});
      await page.locator('[data-pid="2"] .seat-target').click();
      await page.waitForFunction(()=>roomTest.commands.length===3);
      assert.deepEqual(await page.evaluate(()=>roomTest.commands[2].action.choices),['2']);
      await page.evaluate(()=>{roomTest.apply(2);roomTest.finish('ok',2);});
      await page.locator('.inline-decision,.skill-action-strip .hint').filter({hasText:'炎爆'}).waitFor({state:'detached'});
      const after=await page.evaluate(()=>roomTest.volleyOutcome());
      assert.equal(after.phase,'play');
      assert.deepEqual(after.hits,[[1,2],[2,2]]);
      assert.deepEqual(after.hp.slice(1),before.hp.slice(1).map(hp=>hp-2));
      assert.deepEqual(errors,[]);
      console.log('PASS volley-target (confirm launch before aiming, two separate 2-damage hits, then return to play)');
      return;
    }
    if(mode==='portrait-effects'){
      await checkPortraitEffects(page);
      assert.deepEqual(errors,[]);
      console.log('PASS portrait-effects (projected marks, intensity, multiple recorders, target selection, release and reduced motion)');
      return;
    }
    if(mode==='skill-cues'){
      await page.evaluate(()=>roomTest.activate());
      await page.locator('[data-pid="1"] .skill-flash strong').filter({hasText:'毁堤'}).waitFor();
      assert.equal(await page.getByText(/undefined/).count(),0);
      assert.deepEqual(errors,[]);
      console.log('PASS skill-cues (new wire events render on the activating seat)');
      return;
    }
    if(mode==='range-targets'){
      const {armor,attack,near,far}=await page.evaluate(()=>({armor:roomTest.armor,attack:roomTest.card,near:roomTest.near,far:roomTest.far}));
      const handCard=id=>page.locator('.hand-card[data-card="'+id+'"]');
      const target=id=>page.locator('[data-pid="'+id+'"] .seat-target');
      await handCard(armor).press('Enter');
      await page.getByRole('button',{name:/^装备【/}).click();
      await page.getByText(/预计攻击范围/).waitFor();
      await handCard(attack).press('Enter');
      await target(far).click();
      assert.equal(await target(far).getAttribute('aria-pressed'),'true');
      await page.evaluate(()=>{roomTest.apply();roomTest.push();});
      await target(far).waitFor({state:'detached'});
      assert.equal(await handCard(attack).getAttribute('aria-pressed'),'true','Keep the selected attack');
      await target(near).click();
      assert.equal(await target(near).getAttribute('aria-pressed'),'true','In-range targets remain selectable');
      await page.evaluate(()=>roomTest.finish('ack'));
      await page.getByRole('button',{name:'出牌',exact:true}).click();
      await page.waitForFunction(()=>roomTest.commands.length===2);
      assert.deepEqual(await page.evaluate(()=>roomTest.commands[1].selection),{cardId:attack,targets:[near]});
      assert.deepEqual(errors,[]);
      console.log('PASS range-targets (corrected range removes only the distant target; card and nearby choices remain usable)');
      return;
    }
    if(mode==='unknown-revision'||mode==='mismatched-digest'){
      const {cards}=await page.evaluate(()=>roomTest.openDecision());
      await page.getByRole('button',{name:'确认弃牌',exact:true}).waitFor();
      await page.locator('.hand-card[data-card="'+cards[0]+'"]').press('Enter');
      await page.waitForFunction(()=>roomTest.commands.length===1);
      const cmd=await page.evaluate(()=>roomTest.commands[0]);
      assert.deepEqual(cmd.action,{type:'TOGGLE_DISCARD',cardId:cards[0]});
      assert.equal(cmd.decisionSelection,undefined);
      const output='output/playwright/online-prediction-v16';
      await mkdir(output,{recursive:true});
      await page.locator('.dock').screenshot({path:output+'/discard-authoritative-wait.png'});
      assert.deepEqual(errors,[]);
      console.log('PASS '+mode+' (incompatible rules use authoritative card selection)');
      return;
    }
    if (mode.startsWith('prediction-')) {
      await checkDecisionPrediction(page,mode.slice('prediction-'.length));
      assert.deepEqual(errors,[]);
      return;
    }
    if (mode.startsWith('clock')) {
      const step=name=>page.evaluate(name=>roomTest.clockStep(name),name);
      const visible=async state=>{
        const wire=page.locator('.dock [role="timer"][data-clock="'+state.id+'"]');
        await wire.waitFor({state:'visible'});
        const fill=wire.locator('.wire-length');
        assert.ok(await fill.evaluate(el=>{
          const rect=el.getBoundingClientRect();
          return rect.width>0 && rect.height>0 && rect.left>=0 && rect.right<=innerWidth && rect.top>=0 && rect.bottom<=innerHeight;
        }),'The countdown fill must be inside the viewport');
        const remaining=()=>fill.evaluate(el=>el.getBoundingClientRect().width/el.parentElement.getBoundingClientRect().width);
        const ratio=await remaining();
        assert.ok(ratio>0 && ratio<1,'The bar must reflect elapsed server time');
        await page.waitForFunction(({ratio,id})=>{
          const el=document.querySelector('.dock [data-clock="'+id+'"] .wire-length');
          return el && el.getBoundingClientRect().width/el.parentElement.getBoundingClientRect().width<ratio-.002;
        },{ratio,id:state.id});
      };
      const first=await step('open');
      assert.equal(first.shared,true);assert.equal(first.actor,0);
      const pass=page.getByRole('button',{name:'不响应',exact:true});
      await pass.waitFor();
      const checkNextPlay=async play=>{
        assert.equal(play.kind,'play');assert.equal(play.shared,false);
        await visible(play);
        const followCard=await page.evaluate(()=>roomTest.followCard);
        const follow=page.locator('.hand-card[data-card="'+followCard+'"]');
        await follow.press('Enter');
        await page.locator('.hand-card.selected[data-card="'+followCard+'"]').waitFor({timeout:3000});
        // A late Wuxie ACK must preserve the selection from the next play window.
        await page.evaluate(i=>roomTest.finish('ack',i),mode==='clock-prediction'?0:1);
        await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
        assert.equal(await follow.getAttribute('aria-pressed'),'true');
        assert.equal(await page.evaluate(()=>roomTest.commands.length),mode==='clock-prediction'?1:2);
        assert.deepEqual(errors,[]);
      };
      if (mode==='clock-pass') {
        await pass.click();
        await page.waitForFunction(()=>roomTest.commands.length===1);
        assert.deepEqual(await page.evaluate(()=>roomTest.commands[0].action),{type:'WUXIE',use:false});
        // An unrelated room update leaves the same player and same decision in place.
        const unchanged=await step('refresh');
        assert.equal(unchanged.id,first.id);assert.equal(unchanged.actor,first.actor);
        await visible(unchanged);
        await pass.click();
        assert.equal(await page.evaluate(()=>roomTest.commands.length),1,'An unchanged decision must remain locked');
        await page.evaluate(()=>roomTest.finish('reject',0));
        await page.getByText('牌局状态已变化',{exact:true}).waitFor();
        await pass.click();
        await page.waitForFunction(()=>roomTest.commands.length===2);
        const waiting=await step('push-command');
        assert.equal(waiting.actor,1);
        assert.equal(waiting.hasCounter,true,'Passing must preserve the card');
        await pass.waitFor({state:'detached'});
        await visible(waiting);
        const duel=await step('pass');
        assert.equal(duel.kind,'respond');assert.equal(duel.shared,false);
        const play=await step('give-up');
        assert.equal(play.hp,first.hp-1);
        await checkNextPlay(play);
        console.log('PASS clock-pass (unchanged decision stays locked; confirmed pass releases input before HTTP reply)');
        return;
      }
      const cardId=await page.evaluate(()=>roomTest.myCounter);
      await page.locator('.hand-card[data-card="'+cardId+'"]').press('Enter');
      if(mode==='clock-prediction') {
        assert.equal(await page.evaluate(()=>roomTest.commands.length),0);
      } else {
        await page.waitForFunction(()=>roomTest.commands.at(-1)?.action.type==='SELECT_CARD');
        const selected=await step('push-command');
        assert.equal(selected.id,first.id,'Selecting a response card preserves its deadline');
      }
      const respond=page.getByRole('button',{name:'响应',exact:true});
      await respond.waitFor();
      await visible(first);
      await respond.click();
      await page.waitForFunction(()=>roomTest.commands.at(-1)?.action.type==='WUXIE',null,{timeout:3000});
      assert.deepEqual(await page.evaluate(()=>roomTest.commands.at(-1).action),{type:'WUXIE',use:true,cardId,method:'normal'});
      // The selection HTTP reply arrives after submitting Wuxie.
      if(mode==='clock-prediction'){
        assert.deepEqual(await page.evaluate(()=>roomTest.commands[0].decisionSelection),{cardIds:[cardId],windowId:first.id});
      } else await page.evaluate(()=>roomTest.finish('ack',0));
      const next=await step('push-command');
      assert.equal(next.shared,true);assert.equal(next.actor,1);assert.equal(next.chain,1);
      assert.equal(next.hasCounter,false,'The server must consume the exact selected card');
      await page.getByRole('button',{name:'响应',exact:true}).waitFor({state:'detached'});
      await visible(next);
      await page.getByRole('button',{name:'不响应',exact:true}).waitFor({state:'detached'});
      let play;
      if (mode==='clock-mobile') {
        play=await step('pass');
        assert.equal(play.hp,first.hp,'An uncountered Wuxie cancels the duel');
      } else {
        const duel=await step('counter');
        assert.equal(duel.kind,'respond');assert.equal(duel.shared,false);
        play=await step('give-up');
        assert.equal(play.hp,first.hp-1,'Countering Wuxie restores the original duel');
      }
      await checkNextPlay(play);
      console.log('PASS',mode,'(private response, public wait, resumed play)');
      return;
    }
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
    if (mode==='sse'||mode==='equipment-calibration') {
      const equips=await page.evaluate(()=>roomTest.equips);
      if(mode==='equipment-calibration') await page.evaluate(()=>{
        roomTest.messages=[];
        new MutationObserver(()=>{for(const el of document.querySelectorAll('.game-notice span')){
          if(!roomTest.messages.includes(el.textContent)) roomTest.messages.push(el.textContent);
        }}).observe(document.body,{childList:true,subtree:true,characterData:true});
      });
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
        if(mode==='equipment-calibration') await page.getByText(/预计攻击范围/).waitFor();
        if (i===1) {
          // ACK of the first play arrives during the second. It must not remove the new prelude or lock.
          await page.evaluate(()=>roomTest.finish('ack',0));
          await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
          assert.ok(await marker.isVisible(),'Old ACK removed a newer prelude');
          await hand.evaluate(el=>el.click());
          if(mode==='equipment-calibration'){
            // The negotiated client may edit the next draft while the command is pending.
            await play.evaluate(el=>el.click());
          } else assert.notEqual(await hand.getAttribute('aria-pressed'),'true','Old ACK unlocked the pending play');
          assert.equal((await commands()).length,2);
        }
        await page.evaluate(i=>{roomTest.apply(i);roomTest.push();},i);
        await item(equips[i]).waitFor({state:'detached'});
        if(mode==='equipment-calibration'){
          if(i===0)assert.equal(await page.getByText(/攻击范围已更新为/).count(),0);
          else await page.getByText('攻击范围已更新为 99。',{exact:true}).waitFor().catch(async error=>{
            throw Error('Mismatch notices: '+JSON.stringify(await page.evaluate(()=>roomTest.messages)),{cause:error});
          });
        }
      }
      // Second SSE also unblocks the next draft. Its late HTTP must preserve that draft.
      if(await hand.getAttribute('aria-pressed')!=='true') await hand.press('Enter');
      const selected=page.locator('.hand-card.selected[data-card="'+cardId+'"]');
      await selected.waitFor();
      await page.evaluate(()=>roomTest.finish('ack',1));
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      assert.ok(await selected.isVisible(),'Late ACK erased the next local draft');
      assert.equal((await commands()).length,2);
      assert.deepEqual(errors,[]);
      console.log('PASS',mode,'(two independent plays while HTTP is held; stale ACK during a play and a draft)');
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
const scenarios=['normal','reduced','sse','legacy','escape','clock','clock-mobile','clock-pass','clock-prediction','prediction-respond','prediction-discard','equipment-calibration','range-targets','unknown-revision','mismatched-digest','skill-cues','portrait-effects','volley-target'];
  for (const mode of modes.length ? modes : scenarios) {
    assert.ok(scenarios.includes(mode),'Unknown scenario '+mode);
    await check(mode);
  }
}
finally { await browser.close(); }
