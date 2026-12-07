import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';

const url = process.env.SALON_URL ?? 'http://127.0.0.1:5180/';
const screenshots = process.env.SALON_SCREENSHOTS ?? 'output/playwright/academy-packages';
const matchKey = 'mrs.local.match.v2.state';
await mkdir(screenshots, {recursive:true});
const browser = await chromium.launch(process.env.PW_CHROMIUM_EXECUTABLE_PATH ? {executablePath:process.env.PW_CHROMIUM_EXECUTABLE_PATH} :
  {channel:process.platform === 'win32' ? 'msedge' : 'chromium'});
try {
  for (const [id, name, faction, hp, max, armor, reduced] of [
    ['xixi','汐汐','9-313',3,6,0,true],
    ['majin','玛金','9-314',3,3,1,true],
    ['majin','玛金','9-314',3,3,1,false],
  ]) {
    const context = await browser.newContext({reducedMotion:reduced?'reduce':'no-preference', viewport:{width:1366,height:800}});
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror',error=>errors.push(error.message));
    await page.route('**/api/v1/catalog/current',route=>route.fulfill({status:404}));
    // Apply a generated Wasm state at reload, after the normal pagehide save.
    await page.addInitScript(key=>{
      const state = sessionStorage.getItem('academy.test.next');
      if (state) sessionStorage.setItem(key,state);
      sessionStorage.removeItem('academy.test.next');
    },matchKey);
    await page.goto(new URL('?mode=codex',url).href);
    await page.getByRole('button',{name:faction,exact:true}).click();
    await page.getByRole('button',{name:'查看'+name,exact:true}).click();
    const dossier = page.getByRole('article',{name:name+'人物档案'});
    await dossier.getByRole('img',{name:`起始体力${hp}，体力上限${max}，初始护甲${armor}`}).waitFor();
    const portrait = dossier.locator('.portrait img');
    assert.ok(await portrait.evaluate(async img=>{
      await img.decode();
      return img.naturalWidth >= 500 && img.naturalHeight >= 500;
    }));
    await dossier.locator('.skill-seal').first().evaluate(img=>img.decode());
    await page.getByRole('button',{name:name+'技能试演'}).click();
    const own = page.locator('[data-pid="0"]');
    await own.locator('[data-character="'+id+'"] img').waitFor();
    if (id === 'xixi') await page.getByRole('button',{name:'灵猫休眠 · 1级'}).waitFor();
    await page.waitForFunction(key=>!!sessionStorage.getItem(key),matchKey);
    await page.evaluate(({key,id})=>{
      const native = (method, ...args) => {
        const reply = JSON.parse(window.__mrsLocalEngineCall(JSON.stringify({protocol:1,method:'salon/'+method,args})));
        if(reply.error) throw Error(reply.error);
        return reply.value;
      };
      const saved = JSON.parse(sessionStorage.getItem(key));
      let s = structuredClone(saved.state);
      for (const p of s.players) {
        p.hand = [];
        p.equips = {};
        p.armorPoints = 0;
      }
      if (id === 'xixi') {
        const card = (id,kind,suit,rank) => ({id,kind,suit,rank});
        const owner = s.players[0];
        owner.hp = 5;
        owner.maxHp = 6;
        owner.packMarks = {'xixi/huanling/familiarLevel':3};
        owner.hand = [card('offering-dodge','shan','diamond',6),card('offering-counter','wuxie','spade',12),
          {...card('offering-ink','ansha','club',1),ink:true},card('offering-wine','jiu','heart',9)];
        owner.equips = {weapon:card('offering-gun','mauser','spade',10),armor:card('offering-coat','vest','club',8)};
        s.discard = [card('reclaim-peach','tao','heart',3),card('reclaim-duel','juedou','club',1),
          card('reclaim-dodge','shan','diamond',7),card('reclaim-shun','shun','spade',9),
          card('reclaim-mirror','mirror','diamond',12),card('reclaim-slash','sha','heart',5)];
        s.table = [];
        s.reclaimLosses = {0:s.discard.map(c=>c.id)};
        s = native('reducer',s,{type:'END_TURN'});
      } else {
        s.players[0].hp = 3;
        s.players[0].maxHp = 3;
        s = native('reducer',{...s,phase:'resolving',pending:{type:'sha',source:1,target:0,dmg:1,black:false}}, {type:'RESOLVE'});
        s = native('reducer',s,{type:'GIVE_UP'});
      }
      if(s.skillPrompt?.type !== 'package') throw Error('Expected an authentic Wasm choice');
      sessionStorage.setItem('academy.test.next',JSON.stringify({...saved,state:s}));
    },{key:matchKey,id});
    await page.reload();
    const dialog = page.locator('.pkg-decision');
    const inline = page.locator('.dock .actions .inline-decision');
    async function checkInline(name) {
      await inline.waitFor();
      assert.equal(await dialog.count(),0);
      for (const [width,height] of [[1366,800],[844,390],[430,285],[390,844]]) {
        await page.setViewportSize({width,height});
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        const layout = await inline.evaluate(el => {
          const rect = el.getBoundingClientRect();
          const cards = [...document.querySelectorAll('.dock .hand-card')].map(c => c.getBoundingClientRect());
          const handTop = cards.length ? Math.min(...cards.map(c => c.top)) : document.querySelector('.dock .hand').getBoundingClientRect().top;
          return {left:rect.left,right:rect.right,bottom:rect.bottom,handTop};
        });
        assert.ok(layout.left >= -1 && layout.right <= width+1 && layout.bottom <= layout.handTop+1,
          name+' '+width+' '+JSON.stringify(layout));
        if(width !== 430) await page.screenshot({path:screenshots+'/'+name+'-'+width+'.png'});
      }
      await page.setViewportSize({width:1366,height:800});
    }
    const confirmButton = dialog.getByRole('button',{name:'确定',exact:true});
    const confirm = () => confirmButton.click();
    if (id === 'xixi') {
      await page.getByRole('button',{name:'灵猫苏醒 · 3级'}).waitFor();
      await dialog.getByRole('heading',{name:'灵猫展示了本回合失去的牌',exact:true}).waitFor();
      const choice = kind => dialog.locator('.pkg-choice-card').filter({has:page.locator(`.card-face.kind-${kind}`)});
      const order = kind => choice(kind).locator('.pkg-choice-order').textContent();
      const readyToCapture = async () => {
        await dialog.locator('.card-face img').evaluateAll(images=>Promise.all(images.map(img=>img.decode())));
        await page.evaluate(()=>document.fonts.ready);
      };
      assert.equal(await dialog.getByRole('button',{name:'放弃'}).count(),0);
      assert.equal(await confirmButton.isDisabled(),true);
      assert.equal(await dialog.locator('.card-face').count(),6);
      await choice('shun').click();
      assert.equal(await order('shun'),'1');
      assert.equal(await choice('juedou').isDisabled(),true);
      assert.equal(await choice('tao').isEnabled(),true);
      await choice('mirror').click();
      await choice('shun').click();
      assert.equal(await choice('juedou').isEnabled(),true);
      assert.equal(await order('mirror'),'1');
      await choice('shun').click();
      await choice('tao').click();
      assert.equal(await choice('shan').isDisabled(),true);
      await page.reload();
      await dialog.getByRole('heading',{name:'灵猫展示了本回合失去的牌',exact:true}).waitFor();
      assert.deepEqual(await Promise.all(['mirror','shun','tao'].map(order)),['1','2','3']);
      assert.equal(await choice('sha').isDisabled(),true);
      assert.equal(await choice('juedou').isDisabled(),true);
      await readyToCapture();
      await page.screenshot({path:screenshots+'/reclaim-multiselect.png'});
      await page.setViewportSize({width:430,height:285});
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const compact = await dialog.evaluate(el=>{
        const box = el.getBoundingClientRect();
        const options = el.querySelector('.pkg-decision-card-options');
        const footer = el.querySelector('footer').getBoundingClientRect();
        return box.left>=0 && box.right<=innerWidth && box.top>=0 && footer.bottom<=innerHeight && options.scrollHeight>options.clientHeight;
      });
      assert.equal(compact,true,'The card area scrolls while confirmation stays on screen');
      await page.setViewportSize({width:1366,height:800});
      await confirm();
      await checkInline('lingji-cost');
      await inline.getByRole('button',{name:'贡献 1 张牌'}).click();
      await dialog.getByRole('heading',{name:'挑选一张牌献给灵猫',exact:true}).waitFor();
      assert.equal(await dialog.locator('.card-face').count(),5);
      assert.equal(await choice('shan').locator('.pkg-choice-caption').textContent(),'手牌');
      assert.equal(await choice('vest').locator('.pkg-choice-caption').textContent(),'装备区');
      const ink = dialog.getByRole('button',{name:/墨水牌/});
      assert.equal(await ink.locator('.neutral-card-back').count(),1);
      assert.equal(await ink.locator('.card-face').count(),0);
      assert.ok(!(await ink.getAttribute('aria-label')).includes('暗杀'));
      assert.equal(await ink.locator('.pkg-choice-caption').textContent(),'手牌 · 墨水牌');
      await choice('vest').click();
      await readyToCapture();
      await page.screenshot({path:screenshots+'/reclaim-contribution.png'});
      await page.reload();
      assert.equal(await choice('vest').getAttribute('aria-pressed'),'true');
      await confirm();
      await page.waitForFunction(key=>{
        const s=JSON.parse(sessionStorage.getItem(key))?.state;
        const owner=s?.players[0];
        return owner?.hp===5 && owner.hand.slice(-3).map(c=>c.id).join('/')==='reclaim-mirror/reclaim-shun/reclaim-peach'
          && !owner.equips.armor && s.removedCards?.length===1 && s.removedCards[0].id==='offering-coat';
      },matchKey);
    } else {
      if (reduced) await checkInline('yanbao-offer');
      assert.match(await inline.innerText(),/你可以发动【炎爆】，自选 1 名角色各造成 1 点伤害/);
      assert.deepEqual(await inline.getByRole('button').allTextContents(),['发动','放弃']);
      await inline.getByRole('button',{name:'发动',exact:true}).click();
      // Observe paints from the real reducer command. The rail must keep its old value in flight.
      await own.evaluate(el => {
        const read = () => el.querySelector('.health-rail').getAttribute('aria-label');
        const before = read();
        window.volleyTrace = {before};
        const observer = new MutationObserver(() => {
          const t = window.volleyTrace;
          if (document.querySelector('.inline-decision')?.textContent.includes('对随机') && t.launch === undefined) {
            t.launch = performance.now(); t.launchHp = read();
          }
          if (t.launch !== undefined && read() !== before && el.querySelector('.hurt-num')) {
            t.impact = performance.now(); observer.disconnect();
          }
        });
        observer.observe(document.body,{childList:true,subtree:true,attributes:true});
      });
      await own.locator('.seat-target').click();
      const shot = page.locator('[data-cue="volley-projectile"]');
      if (reduced) {
        await shot.waitFor();
        assert.equal(await shot.evaluate(el=>getComputedStyle(el).animationName),'none');
      } else assert.equal(await shot.count(),0);
      if (reduced) await page.getByRole('status',{name:'火球',exact:true}).waitFor();
      await page.screenshot({path:screenshots+'/volley-'+(reduced?'static':'motion')+'.png'});
      await page.waitForFunction(() => window.volleyTrace.impact !== undefined);
      const trace = await page.evaluate(() => window.volleyTrace);
      if (reduced) assert.ok(trace.impact - trace.launch < 120,JSON.stringify(trace));
      else {
        assert.equal(trace.launchHp,trace.before);
        assert.ok(trace.impact - trace.launch >= 355 && trace.impact - trace.launch < 550,JSON.stringify(trace));
      }
      console.log('Volley '+(reduced?'reduced':'motion')+' '+JSON.stringify(trace));
      assert.match(await inline.innerText(),/你可以发动【炎爆】，对随机 2 名角色各造成 2 点伤害/);
      await inline.getByRole('button',{name:'放弃',exact:true}).click();
    }
    assert.deepEqual(errors,[]);
    await context.close();
  }
  console.log('Both factions and transparent portraits, ordered card-face selection, narrow-screen scrolling, masked contributions, reload, and moving/static volley cues passed.');
} finally {
  await browser.close();
}
