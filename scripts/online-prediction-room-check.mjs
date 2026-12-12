import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';

function readRule(page, method, args) {
  return page.evaluate(({ method, args }) => {
    const request = { protocol: 1, method: 'salon/' + method, args };
    const response = JSON.parse(window.__mrsLocalEngineCall(JSON.stringify(request)));
    if (response.error) throw Error('Rule failed: ' + method);
    return response.value;
  }, { method, args });
}

// Use an isolated frontend connected to the matching Go backend and a test database.
if (!process.env.ONLINE_UI_URL) throw Error('Set ONLINE_UI_URL to an isolated local test server');
const base = new URL(process.env.ONLINE_UI_URL);
assert.ok(['127.0.0.1', 'localhost'].includes(base.hostname), 'ONLINE_UI_URL must identify a loopback test site');
const origin = base.origin;
const output = 'output/playwright/online-prediction-v16';
await mkdir(output, {
  recursive: true
});
const browser = await chromium.launch({
  channel: 'msedge',
  headless: true
});
const report = [];
try {
  for (const [mode, n] of [['landlord3', 3], ['team4', 4], ['identity5', 5]]) {
    const seats = [],
      probes = [],
      errors = [];
    let code, result;
    async function req(i, method, tail, data) {
      const seat = seats[i];
      const r = await seat.ctx.request[method](origin + '/api/v1/' + tail, {
        headers: {
          Origin: origin,
          ...(seat.token ? {
            'X-CSRF-Token': seat.token
          } : {})
        },
        data
      });
      const body = await r.json();
      if (!r.ok()) throw Error(tail.replace(/\d{6}/g, 'code') + ' ' + r.status() + ' ' + JSON.stringify(body.error));
      return body;
    }
    const get = i => req(i, 'get', 'rooms/' + code);
    const post = (i, cmd) => req(i, 'post', 'rooms/' + code + '/commands', cmd);
    const command = async (i, kind, extra = {}) => {
      const v = await get(kind === 'join' ? 0 : i);
      return post(i, {
        commandId: randomUUID(),
        kind,
        expectedVersion: v.version,
        matchId: v.matchId,
        ...extra
      });
    };
    const wait = ms => new Promise(r => setTimeout(r, ms));
    async function releaseSeats() {
      if (!code) return;
      const loggedIn = [...seats.keys()].filter(index => seats[index].token);
      for (const seatIndex of loggedIn) {
        for (let attempt = 0; attempt < 3; attempt++) {
          if ((await req(seatIndex, 'get', 'rooms/current')).code !== code) break;
          try {
            await command(seatIndex, 'leave');
            break;
          } catch (error) {
            if (attempt === 2) console.warn('Seat departure will use the disconnect grace period', mode, seatIndex);
          }
        }
      }
      // Closing the pages ends their SSE streams. Identity games allow 60 s to
      // reconnect, while team games release the seat as soon as leave is accepted.
      await Promise.all(seats.map(seat => seat.page.close()));
      const deadline = Date.now() + 75000;
      do {
        const rooms = await Promise.all(loggedIn.map(index => req(index, 'get', 'rooms/current')));
        if (rooms.every(room => room.code !== code)) return;
        await wait(1000);
      } while (Date.now() < deadline);
      throw Error(mode + ' fixture seats were not released');
    }
    try {
      for (let i = 0; i < n; i++) {
        const ctx = await browser.newContext({
          viewport: {
            width: 1100,
            height: 700
          },
          serviceWorkers: 'block'
        });
        const page = await ctx.newPage();
        seats.push({
          ctx,
          page
        });
        page.on('pageerror', e => errors.push(e.message));
        const credentials = {
          username: 'qa16_' + randomUUID().slice(0, 10).replace('-', 'x'),
          password: randomUUID()
        };
        await req(i, 'post', 'auth/register', {
          ...credentials,
          nickname: '验收' + i
        });
        seats[i].token = (await req(i, 'post', 'auth/login', credentials)).csrfToken;
      }
      const fresh = await req(0, 'post', 'rooms', {
        commandId: randomUUID(),
        mode,
        private: true,
        ruleset: 'salon'
      });
      code = fresh.code;
      for (let i = 1; i < n; i++) await command(i, 'join');
      for (let i = 0; i < n; i++) {
        const page = seats[i].page,
          cdp = await seats[i].ctx.newCDPSession(page);
        await cdp.send('Network.enable');
        const frames = [];
        probes.push(frames);
        cdp.on('Network.eventSourceMessageReceived', e => {
          if (e.eventName === 'view') {
            const v = JSON.parse(e.data);
            frames.push({
              v: v.version,
              r: v.receipt,
              match: v.matchId
            });
          }
        });
        await page.goto(origin + '/?view=online&table=' + mode + '&room=' + code, {
          waitUntil: 'domcontentloaded'
        });
        await page.waitForFunction(() => typeof window.__mrsLocalEngineCall === 'function', {}, {
          timeout: 60000
        });
        for (let j = 0; !frames.length && j < 120; j++) await wait(200);
        assert.ok(frames.length, 'Live browser SSE seat ' + i);
      }
      for (let i = 0; i < n; i++) await command(i, 'ready');
      if (mode === 'identity5') {
        for (const [i, charId] of ['du', 'zhang', 'caiyp', 'shinji', 'junpei'].entries()) {
          await command(i, 'choose', {
            charId
          });
          await command(i, 'confirm');
        }
      } else {
        for (let j = 0; j < n; j++) {
          const who = (await get(0)).draft.seat,
            v = await get(who);
          await command(who, 'choose', {
            charId: v.draft.candidates[0]
          });
        }
      }
      let v = await get(0);
      const match = v.matchId;
      assert.equal(v.mode, mode);
      assert.equal(v.salon.phase, 'mulligan');
      const oldCount = probes[n - 1].length;
      await seats[n - 1].page.reload({
        waitUntil: 'domcontentloaded'
      });
      for (let j = 0; probes[n - 1].length === oldCount && j < 150; j++) await wait(150);
      assert.ok(probes[n - 1].length > oldCount);
      assert.equal((await get(n - 1)).matchId, match);
      let atomic = 0,
        discardCount = 0,
        attackRange = false,
        verifiedReceipt = false,
        actorOnly = false,
        draftClicks = 0;
      for (let turn = 0; turn < 70; turn++) {
        v = await get(0);
        const i = v.salonActor;
        if (!Number.isInteger(i) || v.salon.phase === 'resolving') {
          await wait(160);
          continue;
        }
        const curr = await get(i),
          pg = seats[i].page,
          p = curr.prediction;
        if (curr.salon.phase === 'play') {
          assert.equal(p?.revision, 'salon-prediction-4');
          attackRange ||= Number.isFinite(curr.predictionFacts?.attackRange);
          await command(i, 'action', {
            action: {
              type: 'END_TURN'
            }
          });
          continue;
        }
        if (p?.draft === 'discard') {
          const cards = curr.salon.players[i].hand.filter(c => !c.virtual);
          const need = await readRule(pg, 'discardNeed', [curr.salon, i]);
          assert.ok(need > 0);
          const posts = [];
          pg.on('request', r => {
            if (r.method() === 'POST' && r.url().endsWith('/commands')) posts.push(r.postDataJSON());
          });
          await pg.getByRole('button', {
            name: '确认弃牌',
            exact: true
          }).waitFor();
          for (const card of cards.slice(0, need)) {
            const el = pg.locator('.hand-card[data-card="' + card.id + '"]');
            await el.press('Enter');
            await pg.waitForFunction(id => document.querySelector('.hand-card[data-card="' + CSS.escape(id) + '"]')?.classList.contains('selected'), card.id, {
              timeout: 5000
            });
            draftClicks++;
          }
          assert.equal(posts.length, 0, 'Editing the private draft generated POST');
          const waitAck = pg.waitForResponse(r => r.request().method() === 'POST' && r.url().endsWith('/commands'), {
            timeout: 10000
          });
          await pg.getByRole('button', {
            name: '确认弃牌',
            exact: true
          }).click();
          const ack = await (await waitAck).json();
          assert.equal(posts.length, 1);
          const cmd = posts[0];
          assert.equal(cmd.action.type, 'CONFIRM_DISCARD');
          assert.equal(cmd.decisionSelection.windowId, p.windowId);
          assert.equal(ack.view.version, ack.appliedVersion);
          atomic++;
          discardCount = need;
          const sameReceipt = f => f.r?.commandId === cmd.commandId && f.r?.appliedVersion === ack.appliedVersion && f.match === match;
          for (let j = 0; j < 50 && !probes.every(list => list.some(f => f.v === ack.appliedVersion)); j++) await wait(100);
          verifiedReceipt = probes[i].some(sameReceipt);
          actorOnly = probes.every((frames, k) => k === i || frames.some(f => f.v === ack.appliedVersion) && !frames.some(sameReceipt));
          assert.ok(verifiedReceipt && actorOnly, 'Seat-private authoritative receipt');
          const repeat = await post(i, cmd);
          assert.equal(repeat.duplicate, true);
          assert.equal(repeat.appliedVersion, ack.appliedVersion);
          break;
        }
        const action = await readRule(pg, 'defaultDecision', [curr.salon, i]);
        assert.ok(action?.type);
        await command(i, 'action', {
          action
        });
      }
      assert.equal(atomic, 1);
      assert.ok(attackRange, 'The server must project its independently computed range');
      assert.deepEqual(errors, []);
      result = {
        mode,
        seats: n,
        reconnect: true,
        draftClicks,
        confirmedCards: discardCount,
        actorOnlyReceipt: verifiedReceipt && actorOnly,
        duplicate: true,
        attackRange,
        errors: errors.length
      };
    } finally {
      try {
        await releaseSeats();
      } finally {
        await Promise.all(seats.map(s => s.ctx.close()));
      }
    }
    result.seatsReleased = true;
    report.push(result);
    console.log('PASS real', JSON.stringify(result));
  }
} finally {
  await browser.close();
  await writeFile(output + '/live-loopback.json', JSON.stringify(report, null, 2));
}
