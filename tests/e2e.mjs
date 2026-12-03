// Headless end-to-end test. URL=<site> node tests/e2e.mjs   (screenshots -> SHOTS)
import { chromium } from 'playwright';
import fs from 'fs';
const URL = process.env.URL || 'http://localhost:4173/';
const SHOTS = process.env.SHOTS || '/workspace/carrom-shots/';
fs.mkdirSync(SHOTS, { recursive: true });
const log = (...a) => console.log('[e2e]', ...a);
const errs = []; const results = {};
const ok = (name, cond, extra = '') => { results[name] = !!cond; log(cond ? 'PASS' : 'FAIL', name, extra); };
const b = await chromium.launch();
const watch = (p, tag) => { p.on('pageerror', (e) => errs.push(tag + ': ' + e)); p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|404|ERR_/.test(m.text())) errs.push(tag + ' console: ' + m.text()); }); };
const waitPlace = (p, ms = 40000) => p.waitForFunction(() => __carrom.phase() === 'place', null, { timeout: ms });

// helper injected into pages: find a shot that satisfies pred by aiming ghost-ball shots at `targets`
const FIND = `window.__find = (pred, targetIds, xsN = 11) => {
  const C = window.__carrom, G = C.game(), st = G.st, P = C.physics, p = st.turn, by = P.baselineY(p);
  for (let k = 0; k < 4; k++) for (const id of targetIds) { const t = st.coins[id]; if (!t.alive) continue;
    const pk = P.POCKETS[k], dx = pk[0]-t.x, dy = pk[1]-t.y, l = Math.hypot(dx,dy);
    const gx = t.x - dx/l*(P.RS+P.RC), gy = t.y - dy/l*(P.RS+P.RC);
    for (let i = 0; i < xsN; i++) { const x = C.rules.clampBase(st, p, P.BASE_MIN + (P.BASE_MAX-P.BASE_MIN)*i/(xsN-1)); const ang = Math.atan2(gy-by, gx-x);
      for (const power of [0.35,0.5,0.65,0.8,1]) { const o = C.playShot(st, {x, ang, power}); if (pred(o)) return {x, ang, power}; } } }
  return null; };`;

/* ---------- 1. desktop vs AI ---------- */
{
  const ctx = await b.newContext({ viewport: { width: 1280, height: 860 } }); const p = await ctx.newPage(); watch(p, 'desk');
  await p.goto(URL, { waitUntil: 'domcontentloaded' }); await p.waitForSelector('.logo');
  await p.screenshot({ path: SHOTS + '01-home-rules.png' });
  const rulesText = await p.textContent('.rules');
  ok('rules popup shown on first visit', /Queen/.test(rulesText) && /Foul/.test(rulesText), rulesText.slice(0, 60));
  await p.click('#ok'); await p.screenshot({ path: SHOTS + '02-home.png' });
  await p.click('.chip[data-v="Hard"]'); await p.click('#go'); await p.waitForSelector('#cv'); await p.waitForTimeout(400);
  await p.evaluate(FIND);
  const bb = await p.locator('#cv').boundingBox(), kx = bb.width / 916, S = (x, y) => [bb.x + (x + 58) * kx, bb.y + (y + 58) * kx];
  // real mouse drag: aim at the pack, take screenshot with the guide + power meter
  const [sx, sy] = S(400, 682); await p.mouse.move(sx, sy); await p.mouse.down(); await p.mouse.move(sx + 14, sy + 110, { steps: 8 });
  await p.waitForTimeout(150); await p.screenshot({ path: SHOTS + '03-opening-aim-guide.png' });
  const meter = await p.textContent('#mtxt'); log('power meter while dragging:', meter); ok('power meter shows %', /Power \d+%/.test(meter));
  await p.mouse.up(); await p.waitForTimeout(100);
  ok('shot launched by real mouse drag (phase sim)', (await p.evaluate(() => __carrom.phase())) === 'sim');
  await p.evaluate(() => __carrom.speed(5));
  // play on: human random-ish shots vs Hard AI until the AI has pocketed a piece
  let aiPocket = null, turns = 0, humanPocket = 0; const seen = [];
  await waitPlace(p);
  for (let i = 0; i < 14 && !aiPocket; i++) {
    const snap = await p.evaluate(() => __carrom.snap());
    if (snap.turn === 0) { // human passes the turn with a feeble shot so the AI gets to play
      await p.evaluate(() => __carrom.shoot({ x: 400, ang: -Math.PI / 2 + 1.3, power: 0.1 }));
    }
    await p.waitForTimeout(150); await waitPlace(p, 60000);
    // wait for AI to finish its turns if it's the AI's turn
    for (let w = 0; w < 200; w++) {
      const s = await p.evaluate(() => ({ turn: __carrom.snap().turn, ph: __carrom.phase(), can: __carrom.canAct() }));
      if (s.can || s.ph === 'over') break; await p.waitForTimeout(250);
    }
    const s2 = await p.evaluate(() => __carrom.snap()); const hist = await p.evaluate(() => __carrom.game().hist);
    const aiShots = hist.filter((x) => x.ai); turns++;
    seen.push({ aiShots: aiShots.length, aiPocketed: aiShots.map((x) => x.ids.length) });
    const hit = aiShots.find((x) => x.ids.length > 0 && !x.strikerIn);
    if (hit) aiPocket = { aiShotsSoFar: aiShots.length, aiPocketedIds: hit.ids, blackOut: s2.out.b.length, whiteOut: s2.out.w.length };
    if (turns === 2) await p.screenshot({ path: SHOTS + '04-midgame-vs-ai.png' });
  }
  log('turn summaries:', JSON.stringify(seen.slice(0, 6)));
  ok('AI (Hard) took shots and pocketed a piece', !!aiPocket, JSON.stringify(aiPocket));
  await p.screenshot({ path: SHOTS + '05-midgame-ai-pocketed.png' });
  // make sure the AI actually moved on its own (log has AI-phase text)
  const names = await p.evaluate(() => __carrom.game().names); ok('AI opponent present', /Nova AI \(Hard\)/.test(names[1]), names.join(' vs '));

  /* ---------- scripted rule tests (local 2-player, same page) ---------- */
  await p.evaluate(() => { __carrom.game().aiTok = -1; });
  await p.click('#quit'); await p.waitForSelector('#go'); await p.click('.tab[data-m="local"]'); await p.click('#go'); await p.waitForSelector('#cv'); await p.evaluate(FIND); await p.evaluate(() => __carrom.speed(6));
  const clear = (keepW = [], keepB = []) => {
    const coins = {}, out = { w: [], b: [] };
    for (let i = 1; i <= 9; i++) if (!keepW.includes(i)) { coins[i] = null; out.w.push(i); }
    for (let i = 10; i <= 18; i++) if (!keepB.includes(i)) { coins[i] = null; out.b.push(i); }
    return { coins, out };
  };
  // --- foul: striker into the pocket; one earlier piece returns as penalty
  {
    const c = clear([1, 2], [10, 11]); c.coins[1] = [300, 300]; c.coins[2] = [500, 300]; c.coins[10] = [300, 500]; c.coins[11] = [500, 500]; c.coins[0] = [400, 400];
    await p.evaluate((c) => __carrom.scenario({ turn: 0, coins: c.coins, out: { w: c.out.w, b: c.out.b }, queen: { s: 'board', by: null }, sx: 150 }), c);
    const before = await p.evaluate(() => __carrom.snap());
    await p.evaluate(() => { const P = __carrom.physics; __carrom.shoot({ x: 150, ang: Math.atan2(787 - 682, 13 - 150), power: 0.8 }); });
    await waitPlace(p); const after = await p.evaluate(() => __carrom.snap()); const lg = await p.evaluate(() => __carrom.game().log.slice(0, 3));
    log('FOUL test before out.w=', before.out.w.length, 'after out.w=', after.out.w.length, 'turn', before.turn, '->', after.turn, 'log:', JSON.stringify(lg));
    ok('foul: turn passes', after.turn === 1);
    ok('foul: a piece returned (penalty) and pocketed-count dropped by 1', after.out.w.length === before.out.w.length - 1, `${before.out.w.length}->${after.out.w.length}`);
    ok('foul: message shown', lg.some((x) => /Foul/.test(x)));
    await p.screenshot({ path: SHOTS + '06-foul.png' });
  }
  // --- queen: pocket the queen, then cover with own piece on the next shot
  {
    const c = clear([1, 2, 3], [10, 11, 12]); c.coins[0] = [190, 190]; c.coins[1] = [610, 190]; c.coins[2] = [600, 520]; c.coins[3] = [220, 520]; c.coins[10] = [400, 300]; c.coins[11] = [330, 330]; c.coins[12] = [470, 330];
    await p.evaluate((c) => __carrom.scenario({ turn: 0, coins: c.coins, out: c.out, queen: { s: 'board', by: null }, sx: 400 }), c);
    const s1 = await p.evaluate(() => __find((o) => !o.strikerIn && o.ids.includes(0) && !o.ids.some((i) => i >= 1) && o.st.queen.s === 'pending', [0], 17));
    log('queen shot found:', JSON.stringify(s1)); ok('queen shot found by physics search', !!s1);
    await p.evaluate((s) => __carrom.shoot(s), s1); await waitPlace(p);
    let st = await p.evaluate(() => __carrom.snap());
    log('after queen pocketed: queen=', JSON.stringify(st.queen), 'turn=', st.turn);
    ok('queen pocketed -> pending, same player keeps turn', st.queen.s === 'pending' && st.queen.by === 0 && st.turn === 0);
    const s2 = await p.evaluate(() => __find((o) => !o.strikerIn && o.ids.some((i) => i >= 1 && i <= 9) && o.st.queen.s === 'covered', [1, 2, 3], 17));
    log('cover shot found:', JSON.stringify(s2)); ok('cover shot found', !!s2);
    await p.evaluate((s) => __carrom.shoot(s), s2); await waitPlace(p);
    st = await p.evaluate(() => __carrom.snap()); const pts = await p.evaluate(() => __carrom.rules.points(__carrom.game().st, 0));
    log('after cover: queen=', JSON.stringify(st.queen), 'turn=', st.turn, 'points p0=', pts);
    ok('queen covered by own piece on next shot (+3, keeps turn)', st.queen.s === 'covered' && st.queen.by === 0 && st.turn === 0 && pts >= 4, `points=${pts}`);
    await p.screenshot({ path: SHOTS + '07-queen-covered.png' });
  }
  // --- queen NOT covered: returns to centre and turn passes
  {
    const c = clear([1, 2, 3], [10, 11, 12]); c.coins[0] = [190, 190]; c.coins[1] = [610, 190]; c.coins[2] = [600, 520]; c.coins[3] = [220, 520]; c.coins[10] = [400, 300]; c.coins[11] = [330, 330]; c.coins[12] = [470, 330];
    await p.evaluate((c) => __carrom.scenario({ turn: 0, coins: c.coins, out: c.out, queen: { s: 'board', by: null }, sx: 400 }), c);
    const s1 = await p.evaluate(() => __find((o) => !o.strikerIn && o.ids.includes(0) && !o.ids.some((i) => i >= 1) && o.st.queen.s === 'pending', [0], 17));
    await p.evaluate((s) => __carrom.shoot(s), s1); await waitPlace(p);
    // second shot: a feeble shot that pockets nothing
    await p.evaluate(() => __carrom.shoot({ x: 400, ang: -Math.PI / 2 + 0.9, power: 0.12 })); await waitPlace(p);
    const st = await p.evaluate(() => __carrom.snap()); const q = st.c[0];
    log('uncovered: queen=', JSON.stringify(st.queen), 'queen xy=', q, 'turn=', st.turn);
    ok('queen not covered -> returns to centre, turn passes', st.queen.s === 'board' && q[2] === 1 && Math.hypot(q[0] - 400, q[1] - 400) < 5 && st.turn === 1, `queen at ${q[0]},${q[1]}`);
  }
  // --- win via ranked AI game: last piece after queen covered
  await p.click('#quit'); await p.waitForSelector('#go'); await p.click('.tab[data-m="ai"]'); await p.click('.chip[data-v="Easy"]'); await p.click('#go'); await p.waitForSelector('#cv'); await p.evaluate(FIND); await p.evaluate(() => __carrom.speed(6));
  {
    const c = clear([1], [10, 11]); c.coins[1] = [250, 200]; c.coins[10] = [600, 300]; c.coins[11] = [560, 330];
    await p.evaluate((c) => __carrom.scenario({ turn: 0, coins: c.coins, out: c.out, queen: { s: 'covered', by: 0 }, sx: 400 }), c);
    const s1 = await p.evaluate(() => __find((o) => !o.strikerIn && o.st.winner === 0, [1], 17)); log('winning shot:', JSON.stringify(s1)); ok('winning shot found', !!s1);
    await p.evaluate((s) => __carrom.shoot(s), s1); await p.waitForSelector('#rchg', { timeout: 30000 });
    const t = await p.textContent('#modal h2'), rc = await p.textContent('#rchg'); log('win modal:', t, '|', rc.trim());
    ok('win modal with rating change and rematch', /win/i.test(t) && /Rating/.test(rc) && (await p.locator('#rem').count()) === 1);
    await p.waitForTimeout(300); await p.screenshot({ path: SHOTS + '08-win-modal.png' });
    await p.click('#rem'); await p.waitForSelector('#cv'); const s = await p.evaluate(() => __carrom.snap());
    ok('rematch starts a fresh board', s.c.filter((x) => x[2]).length === 19 && s.first === 1, `alive=${s.c.filter((x) => x[2]).length} first=${s.first}`);
  }
  // local rankings
  await p.click('#rk'); await p.waitForSelector('#lbtbl'); const note = await p.textContent('#rknote'); const rows = await p.locator('#lbtbl tr').count();
  const hasGlobalTab = await p.locator('.rktabs, [data-tab="global"]').count();
  log('rankings note:', note.trim(), '| rows', rows, '| global tabs', hasGlobalTab);
  await p.screenshot({ path: SHOTS + '09-rankings.png' });
  ok('local rankings modal (no global tab)', rows >= 2 && /this device/i.test(note) && hasGlobalTab === 0);
  await ctx.close();
}

/* ---------- 2. friend mode (two contexts) ---------- */
{
  const c1 = await b.newContext({ viewport: { width: 1280, height: 860 } }), c2 = await b.newContext({ viewport: { width: 1100, height: 860 } });
  const host = await c1.newPage(), guest = await c2.newPage(); watch(host, 'host'); watch(guest, 'guest');
  for (const [pg] of [[host], [guest]]) await pg.addInitScript(() => localStorage.setItem('carrom.rules', '1'));
  await host.goto(URL, { waitUntil: 'domcontentloaded' }); await host.click('.tab[data-m="friend"]'); await host.click('#go');
  await host.waitForFunction(() => document.querySelector('#lnk')?.value.includes('#room='), null, { timeout: 30000 });
  const L = await host.inputValue('#lnk'); log('invite link:', L.replace(/^.*#/, '#'));
  await host.screenshot({ path: SHOTS + '10-friend-lobby.png' });
  await guest.goto(L, { waitUntil: 'domcontentloaded' });
  await host.waitForSelector('#cv', { timeout: 45000 }); await guest.waitForSelector('#cv', { timeout: 45000 });
  await host.evaluate(() => __carrom.speed(4)); await guest.evaluate(() => __carrom.speed(4));
  const hv = await host.evaluate(() => ({ side: __carrom.game().side, names: __carrom.game().names, can: __carrom.canAct() })), gv = await guest.evaluate(() => ({ side: __carrom.game().side, can: __carrom.canAct() }));
  log('host', JSON.stringify(hv), 'guest', JSON.stringify(gv)); ok('friend: host plays White, guest Black, host moves first', hv.side === 0 && gv.side === 1 && hv.can && !gv.can);
  const cmp = async () => { const a = await host.evaluate(() => __carrom.snap()), g = await guest.evaluate(() => __carrom.snap()); let md = 0; a.c.forEach((v, i) => { md = Math.max(md, Math.abs(v[0] - g.c[i][0]), Math.abs(v[1] - g.c[i][1]), v[2] === g.c[i][2] ? 0 : 999); }); return { md, same: a.turn === g.turn && JSON.stringify(a.out) === JSON.stringify(g.out) && JSON.stringify(a.queen) === JSON.stringify(g.queen), a, g }; };
  // host shot (a hard break), then wait both settle
  await host.evaluate(() => __carrom.shoot({ x: 400, ang: -Math.PI / 2 + 0.05, power: 0.85 }));
  await guest.waitForFunction(() => __carrom.phase() === 'sim' || __carrom.game().st.shots > 0, null, { timeout: 15000 });
  const guestSawSim = true; await waitPlace(host); await waitPlace(guest);
  let r = await cmp(); log('after host shot: max position diff', r.md.toFixed(3), 'turn', r.a.turn, r.g.turn, 'same state', r.same);
  ok('friend: host shot animated + synced to guest (identical positions/state)', r.md < 0.05 && r.same && r.a.c.some((v, i) => Math.abs(v[0] - 400) > 5) && guestSawSim);
  await guest.screenshot({ path: SHOTS + '11-friend-guest-board-flipped.png' });
  // guest's turn? if host kept turn, make a no-pocket shot to pass it
  for (let n = 0; n < 4; n++) { const s = await host.evaluate(() => __carrom.snap().turn); if (s === 1) break; await host.evaluate(() => __carrom.shoot({ x: 400, ang: -Math.PI / 2 + 1.2, power: 0.1 })); await waitPlace(host); await waitPlace(guest); }
  const gt = await guest.evaluate(() => ({ can: __carrom.canAct(), turn: __carrom.snap().turn })); log('guest turn?', JSON.stringify(gt));
  ok('friend: turn passed to guest', gt.can && gt.turn === 1);
  // guest shoots with a real mouse drag on the flipped board
  const bb = await guest.locator('#cv').boundingBox(), kx = bb.width / 916;
  const gx = await guest.evaluate(() => __carrom.game().sx); // guest striker on top baseline y=118, view rotated
  const spx = bb.x + (916 - (gx + 58)) * kx, spy = bb.y + (916 - (118 + 58)) * kx;
  await guest.mouse.move(spx, spy); await guest.mouse.down(); await guest.mouse.move(spx + 8, spy - 120, { steps: 8 }); await guest.screenshot({ path: SHOTS + '12-friend-guest-aiming.png' });
  await guest.mouse.up();
  await host.waitForFunction(() => __carrom.phase() === 'sim' || __carrom.game().st.shots > 1, null, { timeout: 15000 }).catch(() => { });
  await waitPlace(host); await waitPlace(guest); r = await cmp();
  log('after guest shot: shots host/guest', r.a.shots, r.g.shots, 'max diff', r.md.toFixed(3));
  ok('friend: guest shot (sent to host, authoritative physics) synced to both', r.a.shots >= 2 && r.md < 0.05 && r.same, `shots=${r.a.shots}`);
  // chat both ways
  await host.click('#chead').catch(() => { }); await host.evaluate(() => { });
  const chatVisible = async (pg) => { if (await pg.locator('#chat.closed').count()) await pg.click('#chead'); };
  await chatVisible(host); await chatVisible(guest);
  await guest.fill('#cin', 'good shot!'); await guest.press('#cin', 'Enter'); await host.click('.emo button[data-e="🔥"]');
  await host.waitForFunction(() => document.querySelector('#clist')?.textContent.includes('good shot!'), null, { timeout: 10000 });
  await guest.waitForFunction(() => document.querySelector('#clist')?.textContent.includes('🔥'), null, { timeout: 10000 });
  ok('friend: chat + emoji delivered both ways', true, 'host got "good shot!", guest got 🔥');
  await host.screenshot({ path: SHOTS + '13-friend-chat.png' });
  await c1.close(); await c2.close();
}

/* ---------- 3. mobile ---------- */
{
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }); const p = await ctx.newPage(); watch(p, 'mobile');
  await p.addInitScript(() => localStorage.setItem('carrom.rules', '1'));
  await p.goto(URL, { waitUntil: 'domcontentloaded' }); await p.waitForSelector('#go');
  let ov = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth })); log('mobile home overflow', JSON.stringify(ov));
  await p.screenshot({ path: SHOTS + '14-mobile-home.png' });
  const homeOk = ov.sw <= ov.cw;
  await p.click('#go'); await p.waitForSelector('#cv'); await p.waitForTimeout(400);
  ov = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, bw: document.querySelector('#cv').getBoundingClientRect().width }));
  log('mobile game overflow', JSON.stringify(ov)); ok('mobile: no horizontal overflow (home + game)', homeOk && ov.sw <= ov.cw, JSON.stringify(ov));
  // touch drag via CDP
  const cdp = await ctx.newCDPSession(p), bb = await p.locator('#cv').boundingBox(), kx = bb.width / 916;
  const tx = bb.x + (400 + 58) * kx, ty = bb.y + (682 + 58) * kx; const T = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  await T('touchStart', tx, ty); for (let i = 1; i <= 8; i++) await T('touchMove', tx + i, ty + i * 9); await p.waitForTimeout(150);
  await p.screenshot({ path: SHOTS + '15-mobile-aiming.png' }); await T('touchEnd');
  await p.waitForTimeout(150); ok('mobile: touch drag fires a shot', (await p.evaluate(() => __carrom.phase())) === 'sim');
  await p.evaluate(() => __carrom.speed(5)); await waitPlace(p, 60000); await p.screenshot({ path: SHOTS + '16-mobile-after-shot.png', fullPage: true });
  ov = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth })); ok('mobile: still no overflow after play', ov.sw <= ov.cw, JSON.stringify(ov));
  await ctx.close();
}
await b.close();
log('page errors:', errs.length, JSON.stringify(errs.slice(0, 5)));
ok('0 page errors', errs.length === 0);
const failed = Object.entries(results).filter(([, v]) => !v).map(([k]) => k);
log(`SUMMARY: ${Object.keys(results).length - failed.length}/${Object.keys(results).length} passed`, failed.length ? 'FAILED: ' + failed.join('; ') : '');
process.exit(failed.length ? 1 : 0);
