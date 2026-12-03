import Peer from 'peerjs';
import * as P from './physics.js';
import * as R from './rules.js';
import { chooseShot, playShot, LEVELS } from './ai.js';
import { buildBoard, drawPiece, F, V } from './draw.js';
import * as rank from './rank.js';
import { play, isMuted, setMuted, unlock } from './sound.js';

const h = (html) => { const d = document.createElement('div'); d.innerHTML = html.trim(); return d.firstChild; };
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const toast = (m, ms = 2500) => { const t = h(`<div class="toast">${esc(m)}</div>`); document.body.append(t); setTimeout(() => t.remove(), ms); };
const rid = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const myName = () => rank.getProfile().name;
const app = $('#app');
let G = null, net = null, raf = 0, cache = null, cv = null, cx = null, K = 1, DPR = 1, BS = 600, chatOpen = false;
const setup = { mode: 'ai', level: 'Medium', flip: false };
const SEATS = ['White', 'Black'];

/* ---------- chrome ---------- */
function topbar() {
  const t = h(`<div class="top"><div class="logo" id="logo"><img src="./icon.svg" alt=""><b>Carrom Clash</b></div><div class="sp"></div>
  <button class="ib" id="rk" title="Rankings" aria-label="Rankings">🏆</button><button class="ib" id="rl" title="Rules" aria-label="Rules">❓</button>
  <button class="ib" id="mute" title="Sound" aria-label="Sound">${isMuted() ? '🔇' : '🔊'}</button></div>`);
  $('#logo', t).onclick = goHome; $('#rk', t).onclick = showRankings; $('#rl', t).onclick = showRules;
  $('#mute', t).onclick = (e) => { setMuted(!isMuted()); e.currentTarget.textContent = isMuted() ? '🔇' : '🔊'; };
  return t;
}
function modal(html) { closeModal(); const m = h(`<div class="modal" id="modal"><div class="mbox">${html}</div></div>`); document.body.append(m); return m; }
function closeModal() { $('#modal')?.remove(); }
function chips(name, opts, cur) { return `<div class="chips" data-k="${name}">${opts.map((o) => `<button class="chip ${o === cur ? 'on' : ''}" data-v="${o}">${o}</button>`).join('')}</div>`; }
function bindChips(root) {
  root.querySelectorAll('.chips').forEach((c) => c.onclick = (e) => {
    const b = e.target.closest('.chip'); if (!b) return; setup[c.dataset.k] = b.dataset.v;
    c.querySelectorAll('.chip').forEach((x) => x.classList.toggle('on', x === b));
  });
}
function showRules(first) {
  const m = modal(`<div class="big">📜</div><h2>How to play</h2><div class="rules">
  <p><b>Aim:</b> drag <i>back</i> from the striker like a slingshot and let go. The farther you pull, the harder the shot. The dashed guide shows the first contact and bounce. Slide the striker along your baseline first.</p>
  <p><b>Score:</b> pocket all <b>9 of your pieces</b> (White or Black). The red <b>queen</b> is worth 3 points.</p>
  <p><b>Turns:</b> pocket one of your own pieces (or the queen) and you shoot again. Otherwise the turn passes. Opponent pieces you pocket count for them.</p>
  <p><b>Queen:</b> after pocketing the queen you must <b>cover</b> her by pocketing one of your own pieces on the same shot or your very next one. If you don't, she returns to the centre.</p>
  <p><b>Foul:</b> pocketing the striker is a foul. Pieces from that shot return to the centre, plus one of your earlier pieces as a penalty, and the turn passes.</p>
  <p><b>Win:</b> clear all your pieces after the queen is covered.</p></div>
  <button class="btn" id="ok">Let's play</button>`);
  $('#ok', m).onclick = () => { localStorage.setItem('carrom.rules', '1'); closeModal(); }; void first;
}

/* ---------- rankings ---------- */
async function showRankings() {
  let tab = rank.remote ? 'global' : 'local', globalRows = null, globalErr = '';
  const loadGlobal = async () => {
    try { globalRows = await rank.remote.top(50); globalErr = ''; } catch (e) { globalRows = null; globalErr = rank.globalMissing() ? 'missing' : 'offline'; }
  };
  const render = () => {
    const p = rank.getProfile(), showGlobal = tab === 'global' && globalRows;
    const rows = showGlobal ? globalRows : rank.leaderboard();
    const empty = rows.length ? '' : '<tr><td colspan="4" class="net">No players yet.</td></tr>';
    const note = !rank.remote ? 'Ratings are stored on this device.' : globalErr === 'missing' ? 'The global board is not set up yet, so ratings are saved on this device only.'
      : globalErr === 'offline' ? 'Could not reach the global board. Showing this device.' : 'Global board: top 50 by rating. Rated games: vs AI and friend games.';
    const m = modal(`<div class="big">🏆</div><h2>Rankings</h2>
    <div class="persona" style="text-align:left"><div class="avatar">😎</div><div style="flex:1"><div class="nm" id="pname">${esc(p.name)}</div><div class="net">Rating <b id="prating">${p.rating}</b> · peak ${p.peak} · ${p.wins}W ${p.losses}L (${p.games} games)</div></div></div>
    <div class="link" style="margin:0 0 8px"><input id="nm" maxlength="24" placeholder="Player name (1–24 chars)" value="${esc(p.name)}"><button class="btn sm" id="sw">Use name</button></div>
    <div class="net" id="nameerr" style="min-height:18px;margin:0 0 8px;color:var(--bad)"></div>
    <div class="tabs rktabs"><button class="tab ${showGlobal ? 'on' : ''}" data-tab="global" ${rank.remote && globalErr !== 'missing' ? '' : 'disabled'}>🌍 Global</button><button class="tab ${showGlobal ? '' : 'on'}" data-tab="local">💻 This device</button></div>
    <table class="lb" id="lbtbl"><tr><th>#</th><th>Player</th><th>Rating</th><th>W-L</th></tr>${rows.map((r, i) => `<tr class="${r.name === p.name ? 'me' : ''}"><td>${i + 1}</td><td>${esc(r.name)}</td><td>${r.rating}</td><td>${r.wins}-${r.losses}</td></tr>`).join('')}${empty}</table>
    <p class="net" style="margin:10px 0" id="rknote">${note}</p><button class="btn" id="done">Close</button>`);
    m.querySelectorAll('.rktabs .tab').forEach((b) => b.onclick = () => { if (b.disabled) return; tab = b.dataset.tab; render(); });
    $('#sw', m).onclick = async () => {
      const wanted = rank.cleanName($('#nm', m).value), err = $('#nameerr', m);
      if (!wanted) { err.textContent = 'Enter a name between 1 and 24 characters.'; return; }
      if (rank.remote) {
        const res = await rank.remote.takeName(wanted);
        if (!res.ok && res.reason === 'taken') { err.textContent = `"${res.existing.name}" is already on the global board. Pick a unique name.`; return; }
      } else rank.switchProfile(wanted);
      if (tab === 'global' && rank.remote && !rank.globalMissing()) await loadGlobal();
      render();
    };
    m.onclick = (e) => { if (e.target.id === 'done' || e.target === m) closeModal(); };
  };
  if (rank.remote) await loadGlobal();
  if (globalErr) tab = 'local';
  render();
}

/* ---------- home ---------- */
function teardown() {
  cancelAnimationFrame(raf); raf = 0; if (G) G.aiTok = -1; G = null; closeModal();
  window.removeEventListener('resize', layout);
  if (net) { try { net.peer?.destroy(); } catch { } net = null; }
}
function goHome() { teardown(); history.replaceState(null, '', location.pathname + location.search); renderHome(); }
function renderHome() {
  app.replaceChildren(topbar());
  const p = rank.getProfile();
  const home = h(`<div class="home"><div class="hero"><div class="heroboard"><span class="cp w"></span><span class="cp b"></span><span class="cp q"></span><span class="cp s"></span></div><h1>Carrom Clash</h1><p>Flick, bank and pocket. Play the AI, a friend nearby, or send a link.</p></div>
  <div class="tabs"><button class="tab ${setup.mode === 'ai' ? 'on' : ''}" data-m="ai">🤖 vs AI</button><button class="tab ${setup.mode === 'local' ? 'on' : ''}" data-m="local">👥 2 players</button><button class="tab ${setup.mode === 'friend' ? 'on' : ''}" data-m="friend">🔗 Friend link</button></div>
  <div class="card" id="panel"></div>
  <p class="net" style="text-align:center;margin-top:14px">Playing as <b>${esc(p.name)}</b> · rating <b>${p.rating}</b></p></div>`);
  app.append(home);
  const panel = $('#panel', home);
  const draw = () => {
    home.querySelectorAll('.tab').forEach((t) => t.classList.toggle('on', t.dataset.m === setup.mode));
    const m = setup.mode;
    panel.innerHTML = (m === 'ai' ? `<h3>Difficulty</h3>${chips('level', Object.keys(LEVELS), setup.level)}<div class="persona"><div class="avatar">🤖</div><div><b>Nova AI</b><div class="net">It simulates dozens of shots with the real physics and plays the best one. You play White and break.</div></div></div>`
      : m === 'local' ? `<div class="persona"><div class="avatar">👥</div><div><b>Pass and play</b><div class="net">White shoots from the bottom, Black from the top. Players sit on opposite sides, or flip the board each turn.</div></div></div>
         <label class="chk"><input type="checkbox" id="flip" ${setup.flip ? 'checked' : ''}> Flip the board every turn</label>`
        : `<div class="persona"><div class="avatar">🔗</div><div><b>Live game with a friend</b><div class="net">Create a link and send it. Peer-to-peer, no sign-up. Chat included. You play White; the board turns so each of you shoots from the bottom.</div></div></div>`)
      + `<button class="btn" id="go">${m === 'friend' ? 'Create invite link' : 'Start game'}</button>`;
    bindChips(panel); const f = $('#flip', panel); if (f) f.onchange = () => { setup.flip = f.checked; };
    $('#go', panel).onclick = () => { unlock(); if (setup.mode === 'friend') hostRoom(); else startGame({ mode: setup.mode, level: setup.level, first: 0 }); };
  };
  home.querySelectorAll('.tab').forEach((t) => t.onclick = () => { setup.mode = t.dataset.m; draw(); });
  draw();
  if (!localStorage.getItem('carrom.rules')) showRules(true);
}

/* ---------- game ---------- */
const viewer = () => (!G ? 0 : G.mode === 'friend' ? G.side : G.mode === 'local' && setup.flip ? G.st.turn : 0);
const baseY = () => P.baselineY(G.st.turn);
function canAct() {
  if (!G || G.phase !== 'place' || G.st.winner !== null) return false;
  if (G.mode === 'ai') return G.st.turn === 0;
  if (G.mode === 'friend') return G.st.turn === G.side;
  return true;
}
function startGame(o) {
  closeModal(); cancelAnimationFrame(raf);
  const first = o.first ?? 0, st = R.newState(first);
  if (o.state) R.applySerialized(st, o.state);
  const names = o.mode === 'ai' ? [myName(), `Nova AI (${o.level})`] : o.mode === 'local' ? ['Player 1', 'Player 2'] : o.names;
  const ratings = o.mode === 'ai' ? [rank.getProfile().rating, rank.AI_RATING[o.level]] : o.mode === 'friend' ? o.ratings : [0, 0];
  if (G) G.aiTok = -1;
  G = { mode: o.mode, level: o.level, side: o.side || 0, st, gid: o.gid || rid(), phase: 'place', sx: P.S / 2, aim: null, sim: null, falls: [], flashes: [], log: [], names, ratings, aiTok: 0, hist: [], speed: 1, pend: null, rem: { me: false, opp: false }, drag: null, banner: null, t0: performance.now() };
  G.sx = R.clampBase(st, st.turn, P.S / 2);
  const bar = (id) => `<div class="bar" id="${id}"></div>`;
  app.replaceChildren(topbar());
  app.append(h(`<div class="game"><div class="col"><div class="barwrap">${bar('barTop')}</div><div class="boardwrap" id="bw"><canvas id="cv" aria-label="Carrom board"></canvas><div class="banner" id="banner"></div></div>${bar('barBot')}
   <div class="ctl2"><label class="slidew">Striker<input type="range" id="slide" min="0" max="1000" value="500" aria-label="Slide striker"></label><div class="meter" aria-label="Power"><i id="mfill"></i><span id="mtxt">Power</span></div></div></div>
   <div class="side"><div class="status" id="turn"></div><div class="card hintc" id="hint"></div><div class="logbox" id="log"></div>
   <div class="ctl"><button class="btn sec" id="rules">Rules</button><button class="btn sec" id="quit">${o.mode === 'friend' ? 'Resign' : 'Quit'}</button></div>
   ${o.mode === 'friend' ? chatHtml() : ''}</div></div>`));
  cv = $('#cv'); cx = cv.getContext('2d');
  $('#rules').onclick = showRules;
  $('#quit').onclick = () => {
    if (G.mode === 'friend' && G.st.winner === null) { if (!confirm('Resign this game?')) return; send({ t: 'resign' }); finish(1 - G.side, 'Resigned'); }
    else goHome();
  };
  bindInput(); if (o.mode === 'friend') bindChat();
  window.addEventListener('resize', layout); layout();
  G.last = performance.now(); raf = requestAnimationFrame(frame);
  refresh(); beginTurn();
  if (!localStorage.getItem('carrom.rules')) showRules(true);
}
function layout() {
  if (!G) return;
  const wide = window.innerWidth > 900, availW = window.innerWidth - (wide ? 420 : 16), availH = window.innerHeight - (wide ? 232 : 310);
  BS = Math.max(260, Math.floor(Math.min(availW, availH, 780)));
  DPR = Math.min(2, window.devicePixelRatio || 1);
  K = BS / V; cv.style.width = cv.style.height = BS + 'px'; cv.width = cv.height = Math.round(BS * DPR);
  document.documentElement.style.setProperty('--bs', BS + 'px');
  cache = buildBoard(BS, DPR);
}
const toBoard = (e) => {
  const r = cv.getBoundingClientRect(); let px = (e.clientX - r.left) / K, py = (e.clientY - r.top) / K;
  if (viewer() === 1) { px = V - px; py = V - py; } return { x: px - F, y: py - F };
};
function bindInput() {
  const sl = $('#slide');
  sl.oninput = () => { if (!canAct()) return; setStrikerX(P.BASE_MIN + (sl.value / 1000) * (P.BASE_MAX - P.BASE_MIN)); };
  cv.addEventListener('pointerdown', (e) => {
    unlock(); if (!canAct() || G.drag) return; const pt = toBoard(e), by = baseY();
    const hr = Math.max(P.RS * 2.3, 44 / K);
    if (Math.hypot(pt.x - G.sx, pt.y - by) < hr) G.drag = { kind: 'aim', id: e.pointerId };
    else if (Math.abs(pt.y - by) < 56) { G.drag = { kind: 'slide', id: e.pointerId }; setStrikerX(pt.x); }
    else return;
    cv.setPointerCapture(e.pointerId); e.preventDefault();
  });
  cv.addEventListener('pointermove', (e) => {
    if (!G?.drag || G.drag.id !== e.pointerId) return; const pt = toBoard(e);
    if (G.drag.kind === 'slide') setStrikerX(pt.x);
    else {
      const vx = G.sx - pt.x, vy = baseY() - pt.y, len = Math.hypot(vx, vy);
      G.aim = { ang: Math.atan2(vy, vx), power: Math.max(0, Math.min(1, (len - 18) / (P.MAXPULL - 18))), len, human: true, valid: len > 24 };
    }
  });
  const up = (e) => {
    if (!G?.drag || G.drag.id !== e.pointerId) return; const d = G.drag; G.drag = null;
    if (d.kind === 'aim') { const a = G.aim; G.aim = null; if (a && a.valid && canAct()) shoot({ x: G.sx, ang: a.ang, power: Math.max(0.08, a.power) }); }
  };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', (e) => { if (G?.drag?.id === e.pointerId) { G.drag = null; G.aim = null; } });
}
let lastPlace = 0;
function setStrikerX(x) {
  G.sx = R.clampBase(G.st, G.st.turn, x); const sl = $('#slide'); if (sl) sl.value = Math.round(((G.sx - P.BASE_MIN) / (P.BASE_MAX - P.BASE_MIN)) * 1000);
  if (G.mode === 'friend' && performance.now() - lastPlace > 60) { lastPlace = performance.now(); send({ t: 'place', x: G.sx, turn: G.st.turn }); }
}

/* ----- shots ----- */
function shoot(input) {
  if (G.mode === 'friend') {
    if (G.side === 0) { const m = { t: 'shot', input, n: G.st.shots }; send(m); launch(input); }
    else { send({ t: 'req', input, n: G.st.shots }); G.phase = 'wait'; refresh(); }
  } else launch(input);
}
function launch(input) {
  if (!G || G.phase === 'sim') return;
  G.sx = input.x; const turn = G.st.turn, by = P.baselineY(turn), v = P.powerToSpeed(input.power);
  const sk = P.mkPiece(99, 's', input.x, by); sk.vx = Math.cos(input.ang) * v; sk.vy = Math.sin(input.ang) * v;
  for (const c of G.st.coins) { c.vx = c.vy = 0; }
  G.sim = { ps: [...G.st.coins.filter((c) => c.alive), sk], ids: [], strikerIn: false, acc: 0, t: 0, striker: sk };
  G.phase = 'sim'; G.aim = null; G.drag = null; play('strike', input.power); refresh();
}
function onEvents(evs) {
  for (const e of evs) {
    if (e.k === 'hit') play('clack', e.v / 900);
    else if (e.k === 'wall') play('wall', e.v / 900);
    else if (e.k === 'pocket') {
      const pk = P.POCKETS[e.pk]; G.falls.push({ x: e.x, y: e.y, tx: pk[0], ty: pk[1], type: e.type, t: 0 }); G.flashes.push({ x: pk[0], y: pk[1], t: 0 });
      if (e.type === 's') G.sim.strikerIn = true; else G.sim.ids.push(e.id); play('pocket');
    }
  }
}
function simDone() {
  const { ids, strikerIn } = G.sim; G.sim = null;
  G.hist.push({ seat: G.st.turn, ids: [...ids], strikerIn, ai: G.mode === 'ai' && G.st.turn === 1 });
  if (G.mode === 'friend' && G.side === 1) { G.phase = 'waitres'; if (G.pend) applyResult(G.pend); refresh(); return; }
  const res = R.resolve(G.st, ids, strikerIn);
  if (G.mode === 'friend') send({ t: 'result', state: R.serialize(G.st), notes: res.notes, foul: res.foul, keep: res.keep, q: G.st.queen.s });
  afterShot(res.notes, res.foul);
}
function applyResult(m) {
  G.pend = null; R.applySerialized(G.st, m.state); afterShot(m.notes || [], m.foul);
}
function afterShot(notes, foul) {
  for (const n of notes) addLog(n);
  if (foul) { play('foul'); banner('FOUL', 'bad'); }
  else if (notes.some((n) => /Queen/.test(n))) { play('queen'); banner(notes.some((n) => /not covered/.test(n)) ? 'QUEEN RETURNS' : /covered/.test(notes.join(' ')) ? 'QUEEN COVERED' : 'QUEEN!', 'q'); }
  G.phase = 'place';
  G.sx = R.clampBase(G.st, G.st.turn, G.sx); const sl = $('#slide'); if (sl) sl.value = Math.round(((G.sx - P.BASE_MIN) / (P.BASE_MAX - P.BASE_MIN)) * 1000);
  refresh();
  if (G.st.winner !== null) { finish(G.st.winner, 'Cleared the board'); return; }
  beginTurn();
}
function beginTurn() {
  if (G.mode === 'ai' && G.st.turn === 1) runAI();
  else if (canAct()) play('turn');
}
function banner(text, kind) {
  const b = $('#banner'); if (!b) return; b.textContent = text; b.className = 'banner ' + kind; void b.offsetWidth; b.classList.add('show');
}
function addLog(t) { G.log.unshift(t); G.log = G.log.slice(0, 6); const l = $('#log'); if (l) l.innerHTML = G.log.map((x, i) => `<div class="${i ? '' : 'new'}">${esc(x)}</div>`).join(''); }

/* ----- AI ----- */
async function runAI() {
  const tok = ++G.aiTok, gid = G.gid, alive = () => G && G.aiTok === tok && G.gid === gid && G.phase === 'place';
  refresh();
  const cfg = LEVELS[G.level], t0 = performance.now();
  const shotP = chooseShot(R.cloneState(G.st), G.level, Math.random, () => !alive());
  const shot = await shotP; if (!alive()) return;
  const wait = cfg.think[0] + Math.random() * (cfg.think[1] - cfg.think[0]) - (performance.now() - t0); if (wait > 0) await sleep(wait); if (!alive()) return;
  const x0 = G.sx, tx = R.clampBase(G.st, 1, shot.x), dur = 450 + Math.abs(tx - x0) * 0.8;
  for (let s = performance.now(); ;) { const k = Math.min(1, (performance.now() - s) / dur), e = k * k * (3 - 2 * k); G.sx = x0 + (tx - x0) * e; if (k >= 1) break; await sleep(16); if (!alive()) return; }
  G.sx = tx;
  const a0 = shot.ang + (Math.random() < 0.5 ? -1 : 1) * (0.25 + Math.random() * 0.35), dur2 = 750 + Math.random() * 350;
  for (let s = performance.now(); ;) {
    const k = Math.min(1, (performance.now() - s) / dur2), e = 1 - (1 - k) ** 3, pw = Math.min(1, k * 1.3) * shot.power;
    G.aim = { ang: a0 + (shot.ang - a0) * e, power: pw, len: 18 + pw * (P.MAXPULL - 18), human: false, valid: true };
    if (k >= 1) break; await sleep(16); if (!alive()) return;
  }
  await sleep(220); if (!alive()) return;
  G.aim = null; launch({ x: G.sx, ang: shot.ang, power: shot.power });
}

/* ----- finish ----- */
function finish(winner, why) {
  if (G.phase === 'over') return; G.phase = 'over'; G.st.winner = winner; G.aiTok = -1; refresh();
  const me = G.mode === 'friend' ? G.side : 0, ranked = G.mode !== 'local';
  const youWon = G.mode === 'local' ? null : winner === me;
  let rr = null; if (ranked) rr = rank.record({ vs: G.names[1 - me], oppRating: G.ratings[1 - me] || 1200, score: youWon ? 1 : 0, mode: G.mode });
  play(G.mode === 'local' || youWon ? 'win' : 'lose');
  const title = G.mode === 'local' ? `${esc(G.names[winner])} wins!` : youWon ? 'You win! 🎉' : (G.mode === 'ai' ? 'Nova wins' : `${esc(G.names[winner])} wins`);
  const sc = [R.points(G.st, 0), R.points(G.st, 1)];
  const m = modal(`<div class="big">${youWon === false ? '😮' : '🏆'}</div><h2>${title}</h2><p>${esc(why)} · Final score ${esc(G.names[0])} ${sc[0]} – ${sc[1]} ${esc(G.names[1])}</p>
    ${rr ? `<div class="rchg" id="rchg">Rating ${rr.before} → <b>${rr.after}</b> <span style="color:${rr.delta >= 0 ? 'var(--good)' : 'var(--bad)'}">(${rr.delta >= 0 ? '+' : ''}${rr.delta})</span></div>` : ''}
    <div class="row"><button class="btn" id="rem">Rematch</button><button class="btn sec" id="lbb">Rankings</button><button class="btn sec" id="hm">Home</button></div>`);
  $('#hm', m).onclick = goHome; $('#lbb', m).onclick = () => { showRankings(); };
  $('#rem', m).onclick = () => {
    if (G.mode !== 'friend') { startGame({ mode: G.mode, level: G.level, first: 1 - G.st.first }); return; }
    G.rem.me = true; $('#rem').disabled = true; $('#rem').textContent = 'Waiting for friend…'; send({ t: 'rematch' }); maybeRematch();
  };
}
function maybeRematch() {
  if (net?.role !== 'host' || !G.rem.me || !G.rem.opp) return;
  const gid = rid(), first = 1 - G.st.first; send({ t: 'newgame', gid, first });
  startGame({ mode: 'friend', side: 0, first, gid, names: G.names, ratings: G.ratings });
}

/* ----- UI refresh ----- */
function tray(seat) {
  const col = R.colorOf(seat), out = G.st.out[col];
  let s = out.map(() => `<span class="mini ${col}"></span>`).join('');
  if (G.st.queen.s === 'covered' && G.st.queen.by === seat) s += '<span class="mini q"></span>';
  else if (G.st.queen.s === 'pending' && G.st.queen.by === seat) s += '<span class="mini q pend" title="Queen: cover her!"></span>';
  return s || '<span class="net">no pieces yet</span>';
}
function barHtml(seat) {
  const st = G.st, active = st.turn === seat && G.phase !== 'over', col = R.colorOf(seat);
  const rating = G.mode === 'local' ? '' : ` <span class="rt2">${G.ratings[seat] || ''}</span>`;
  return `<div class="pl ${active ? 'act' : ''}"><span class="dot ${col}"></span><div class="pn"><b>${esc(G.names[seat])}</b>${rating}<div class="net">${SEATS[seat]} · ${R.remaining(st, col)} left</div></div>
   <div class="trayc">${tray(seat)}</div><div class="pts"><b>${R.points(st, seat)}</b><span>pts</span></div></div>`;
}
function refresh() {
  if (!G) return; const v = viewer();
  $('#barTop').innerHTML = barHtml(1 - v); $('#barBot').innerHTML = barHtml(v);
  const st = G.st, t = st.turn, mine = canAct();
  let msg, hint;
  if (G.phase === 'over') { msg = 'Game over'; hint = 'Start a rematch from the pop-up.'; }
  else if (G.phase === 'sim') { msg = `${esc(G.names[t])} shoots…`; hint = 'Watch the pieces settle.'; }
  else if (G.phase === 'wait' || G.phase === 'waitres') { msg = 'Waiting for the shot to finish…'; hint = 'The host keeps both boards in sync.'; }
  else if (G.mode === 'ai' && t === 1) { msg = 'Nova is thinking…'; hint = 'The AI simulates shots before choosing one.'; }
  else if (G.mode === 'friend' && !mine) { msg = `${esc(G.names[t])}'s turn`; hint = 'Chat while you wait. You can watch their striker move.'; }
  else {
    msg = G.mode === 'local' ? `${esc(G.names[t])}'s turn (${SEATS[t]})` : 'Your turn';
    hint = st.queen.s === 'pending' && st.queen.by === t ? '⚠️ Cover the queen: pocket one of your own pieces now.' : 'Slide the striker, then drag back from it and release to shoot.';
  }
  $('#turn').innerHTML = `<span class="dot ${R.colorOf(t)}"></span> ${msg}`; $('#hint').innerHTML = hint;
  const sl = $('#slide'); if (sl) sl.disabled = !mine;
}

/* ----- main loop ----- */
function frame(now) {
  raf = requestAnimationFrame(frame); if (!G) return;
  const dt = Math.min(0.05, (now - G.last) / 1000); G.last = now;
  if (G.phase === 'sim' && G.sim) {
    G.sim.acc += dt * G.speed; const ev = []; let n = 0;
    while (G.sim.acc >= P.DT && n < 80) { P.step(G.sim.ps, ev); G.sim.acc -= P.DT; G.sim.t += P.DT; n++; if (!P.moving(G.sim.ps) || G.sim.t > 30) { G.sim.acc = 0; break; } }
    if (ev.length) onEvents(ev);
    if (!P.moving(G.sim.ps) || G.sim.t > 30) simDone();
  }
  for (const f of G.falls) f.t += dt / 0.4; G.falls = G.falls.filter((f) => f.t < 1);
  for (const f of G.flashes) f.t += dt / 0.5; G.flashes = G.flashes.filter((f) => f.t < 1);
  if (G.phase === 'place' && !G.drag && G.mode === 'friend' && G.st.turn !== G.side) { /* opponent striker position arrives via 'place' */ }
  draw(now); meter();
}
function meter() {
  const a = G.aim, f = $('#mfill'), t = $('#mtxt'); if (!f) return;
  const pw = a && G.phase === 'place' ? a.power : 0; f.style.width = Math.round(pw * 100) + '%'; f.style.filter = `hue-rotate(${-pw * 100}deg)`;
  t.textContent = a && a.valid ? `Power ${Math.round(pw * 100)}%` : 'Power';
}
function draw(now) {
  const g = cx, s = K * DPR; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height);
  if (viewer() === 1) g.setTransform(-s, 0, 0, -s, V * s, V * s); else g.setTransform(s, 0, 0, s, 0, 0);
  g.drawImage(cache, 0, 0, V, V); g.translate(F, F);
  const st = G.st, by = baseY(), turn = st.turn, mine = canAct();
  // aim guide
  const a = G.aim;
  if (a && G.phase === 'place' && a.valid !== false) {
    const sx = G.sx, ps = st.coins, ap = P.aimPath(ps, sx, by, a.ang); g.save();
    g.lineCap = 'round'; g.setLineDash([10, 9]); g.lineDashOffset = -now / 40; g.lineWidth = 3; g.strokeStyle = 'rgba(255,255,255,.9)'; g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 4;
    ap.segs.forEach((sg, i) => { g.globalAlpha = i ? 0.55 : 1; g.beginPath(); g.moveTo(sg[0], sg[1]); g.lineTo(sg[2], sg[3]); g.stroke(); });
    g.setLineDash([]); g.globalAlpha = 1;
    const last = ap.segs[ap.segs.length - 1];
    if (ap.hit) {
      const hh = ap.hit; g.beginPath(); g.arc(hh.gx, hh.gy, P.RS, 0, 7); g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 2; g.stroke();
      g.strokeStyle = '#5eead4'; g.lineWidth = 3.5; g.beginPath(); g.moveTo(hh.coin.x, hh.coin.y); g.lineTo(hh.coin.x + hh.nx * 70, hh.coin.y + hh.ny * 70); g.stroke();
      g.fillStyle = '#5eead4'; g.beginPath(); const ex = hh.coin.x + hh.nx * 70, ey = hh.coin.y + hh.ny * 70; g.moveTo(ex + hh.nx * 9, ey + hh.ny * 9); g.lineTo(ex - hh.ny * 6, ey + hh.nx * 6); g.lineTo(ex + hh.ny * 6, ey - hh.nx * 6); g.fill();
      if (hh.tl > 0.1) { g.strokeStyle = 'rgba(255,220,120,.9)'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(hh.gx, hh.gy); g.lineTo(hh.gx + hh.tx * 40, hh.gy + hh.ty * 40); g.stroke(); }
    } else { g.beginPath(); g.arc(last[2], last[3], P.RS, 0, 7); g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 2; g.stroke(); }
    // slingshot band
    const pull = 18 + a.power * (P.MAXPULL - 18), px = sx - Math.cos(a.ang) * pull, py = by - Math.sin(a.ang) * pull;
    g.shadowBlur = 0; g.strokeStyle = `hsl(${120 - a.power * 120},90%,60%)`; g.lineWidth = 5; g.beginPath(); g.moveTo(sx - Math.sin(a.ang) * 12, by + Math.cos(a.ang) * 12); g.lineTo(px, py); g.lineTo(sx + Math.sin(a.ang) * 12, by - Math.cos(a.ang) * 12); g.stroke();
    g.fillStyle = 'rgba(255,255,255,.85)'; g.beginPath(); g.arc(px, py, 7, 0, 7); g.fill(); g.restore();
  }
  // coins
  const sim = G.sim ? G.sim.ps : st.coins.filter((c) => c.alive);
  for (const c of sim) if (c.alive && c.type !== 's') drawPiece(g, c.x, c.y, c.r, c.type);
  // striker
  if (G.sim) { const sk = G.sim.striker; if (sk.alive) drawPiece(g, sk.x, sk.y, sk.r, 's'); }
  else if (G.phase === 'place' || G.phase === 'wait') {
    if (mine && !G.drag && !G.aim) { g.save(); const k = (Math.sin(now / 280) + 1) / 2; g.strokeStyle = `rgba(255,255,255,${0.35 + k * 0.4})`; g.lineWidth = 3; g.beginPath(); g.arc(G.sx, by, P.RS + 6 + k * 7, 0, 7); g.stroke(); g.restore(); }
    drawPiece(g, G.sx, by, P.RS, 's', { alpha: mine || G.phase === 'wait' ? 1 : 0.75 });
  }
  for (const f of G.falls) { const e = f.t * f.t; drawPiece(g, f.x + (f.tx - f.x) * e, f.y + (f.ty - f.y) * e, (f.type === 's' ? P.RS : P.RC) * (1 - f.t * 0.85), f.type, { alpha: 1 - f.t * 0.6, noShadow: true }); }
  for (const f of G.flashes) { g.strokeStyle = `rgba(255,230,160,${1 - f.t})`; g.lineWidth = 3; g.beginPath(); g.arc(f.x, f.y, 20 + f.t * 40, 0, 7); g.stroke(); }
  void turn;
}

/* ---------- friend mode (PeerJS) ---------- */
const send = (o) => { if (net?.conn?.open) net.conn.send(o); };
const link = (id) => location.href.split('#')[0] + '#room=' + id;
function setNet(state, msg) {
  const l = $('#lobbyState'); if (l) l.textContent = msg; const d = $('#ld'); if (d) d.className = 'pulse ' + (state === 'ok' ? '' : state === 'off' ? 'off' : 'wait');
  const n = $('#netmsg'); if (n) n.textContent = msg;
}
const me = () => { const p = rank.getProfile(); return { name: p.name, rating: p.rating }; };
function hostRoom() {
  teardown(); const id = 'carromclash-' + rid(); net = { role: 'host', id, chat: [], unread: 0 };
  app.replaceChildren(topbar());
  app.append(h(`<div class="home"><div class="card" style="text-align:center"><div class="big" style="font-size:44px">🔗</div><h2 style="margin:6px 0">Invite a friend</h2>
   <p class="net">Send this link. When they open it, the game starts. You play White and shoot first.</p>
   <div class="link"><input id="lnk" readonly value="Creating link…"><button class="btn sm" id="copy" disabled>Copy</button></div>
   <button class="btn sec" id="share" style="margin-bottom:12px">Share…</button>
   <div class="net"><span class="pulse wait" id="ld"></span><span id="lobbyState">Contacting server…</span></div>
   <button class="btn sec" id="cancel" style="margin-top:14px">Cancel</button></div></div>`));
  $('#cancel').onclick = goHome;
  const peer = new Peer(id, { debug: 0 }); net.peer = peer;
  peer.on('open', () => {
    const L = link(id); $('#lnk').value = L; $('#copy').disabled = false; $('#lobbyState').textContent = 'Waiting for your friend to join…';
    $('#copy').onclick = async () => { try { await navigator.clipboard.writeText(L); } catch { $('#lnk').select(); document.execCommand('copy'); } toast('Link copied!'); };
    $('#share').onclick = () => navigator.share ? navigator.share({ title: 'Play carrom with me', url: L }).catch(() => { }) : $('#copy').click();
  });
  peer.on('connection', (c) => { if (net.conn?.open) { try { net.conn.close(); } catch { } } net.conn = c; wire(c); });
  peer.on('disconnected', () => { try { peer.reconnect(); } catch { } });
  peer.on('error', (e) => { if (e.type === 'unavailable-id') { toast('Room id clash, retrying…'); hostRoom(); } else if (e.type !== 'peer-unavailable') setNet('off', 'Connection problem: ' + e.type); });
}
function joinRoom(id) {
  teardown(); net = { role: 'guest', id, tries: 0, chat: [], unread: 0 };
  app.replaceChildren(topbar());
  app.append(h(`<div class="home"><div class="card" style="text-align:center"><div style="font-size:44px">🎯</div><h2>Joining game…</h2><div class="net"><span class="pulse wait" id="ld"></span><span id="lobbyState">Connecting to your friend…</span></div><button class="btn sec" id="cancel" style="margin-top:14px">Cancel</button></div></div>`));
  $('#cancel').onclick = goHome;
  const peer = new Peer({ debug: 0 }); net.peer = peer;
  peer.on('open', () => connectGuest());
  peer.on('disconnected', () => { try { peer.reconnect(); } catch { } });
  peer.on('error', (e) => {
    if (e.type === 'peer-unavailable') { net.tries++; if (net.tries > 12) setNet('off', 'Could not find this game. The host may have closed it.'); else { setNet('wait', G ? 'Friend disconnected, reconnecting…' : 'Looking for the game…'); setTimeout(connectGuest, 2500); } }
    else setNet('off', 'Connection problem: ' + e.type);
  });
}
function connectGuest() { if (!net || net.role !== 'guest' || net.conn?.open) return; const c = net.peer.connect(net.id, { reliable: true }); net.conn = c; wire(c); }
function wire(c) {
  c.on('open', () => { net.tries = 0; if (net.role === 'guest') { c.send({ t: 'hello', ...me() }); setNet('ok', 'Connected'); } else setNet('ok', 'Friend connected'); });
  c.on('data', onMsg);
  const lost = () => {
    if (net?.conn !== c) return; setNet('off', net.role === 'guest' ? 'Disconnected, reconnecting…' : 'Friend disconnected, waiting for them to return…');
    if (G) toast('Opponent disconnected'); if (net.role === 'guest') setTimeout(connectGuest, 1500);
  };
  c.on('close', lost); c.on('error', lost);
}
function onMsg(m) {
  if (m.t === 'hello' && net.role === 'host') {
    net.opp = { name: String(m.name).slice(0, 20), rating: +m.rating || 1200 };
    const names = [myName(), net.opp.name], ratings = [rank.getProfile().rating, net.opp.rating];
    if (!G) startGame({ mode: 'friend', side: 0, first: 0, names, ratings });
    else { G.names = names; G.ratings = ratings; refresh(); }
    send({ t: 'sync', gid: G.gid, names, ratings, first: G.st.first, state: R.serialize(G.st), phase: G.phase }); toast('Friend joined!'); setNet('ok', 'Friend connected');
  } else if (m.t === 'sync' && net.role === 'guest') {
    if (G && G.gid === m.gid) { setNet('ok', 'Reconnected'); toast('Reconnected'); return; }
    startGame({ mode: 'friend', side: 1, first: m.first, gid: m.gid, names: m.names, ratings: m.ratings, state: m.state }); toast('Connected, game on!');
  } else if (m.t === 'chat') addChat({ name: String(m.name || 'Friend').slice(0, 24), text: String(m.text).slice(0, 300), emoji: !!m.emoji, mine: false });
  else if (!G) return;
  else if (m.t === 'place') { if (G.phase === 'place' && G.st.turn === m.turn && G.st.turn !== G.side) G.sx = R.clampBase(G.st, m.turn, +m.x || P.S / 2); }
  else if (m.t === 'req' && net.role === 'host') {
    if (G.phase === 'place' && G.st.turn === 1 && m.n === G.st.shots && validInput(m.input)) { send({ t: 'shot', input: m.input, n: m.n }); launch(m.input); }
  } else if (m.t === 'shot' && net.role === 'guest') { if (validInput(m.input) && G.phase !== 'sim') { G.pend = null; launch(m.input); } }
  else if (m.t === 'result' && net.role === 'guest') { if (G.phase === 'waitres') applyResult(m); else G.pend = m; }
  else if (m.t === 'resign') finish(G.side, 'Opponent resigned');
  else if (m.t === 'rematch') { G.rem.opp = true; const b = $('#rem'); if (b && !b.disabled) b.textContent = 'Friend wants a rematch!'; maybeRematch(); }
  else if (m.t === 'newgame') startGame({ mode: 'friend', side: 1, first: m.first, gid: m.gid, names: G.names, ratings: G.ratings });
}
const validInput = (i) => i && Number.isFinite(i.x) && Number.isFinite(i.ang) && Number.isFinite(i.power) && i.power >= 0 && i.power <= 1;

/* chat */
const EMOJI = ['👍', '😂', '😮', '🔥', '👏', '😎', '🙈', '🎯'];
function chatHtml() {
  return `<div class="chat ${chatOpen ? '' : 'closed'}" id="chat"><div class="chead" id="chead"><span>💬 Chat <span class="badge hide" id="badge">0</span></span><span class="net" id="netmsg">Connected</span></div>
  <div class="cbody"><div class="clist" id="clist"></div><div class="emo">${EMOJI.map((e) => `<button data-e="${e}" aria-label="Send ${e}">${e}</button>`).join('')}</div>
  <form class="cform" id="cform"><input id="cin" maxlength="200" placeholder="Say something…" autocomplete="off"><button class="btn sm" type="submit">Send</button></form></div></div>`;
}
function bindChat() {
  chatOpen = window.innerWidth > 900; $('#chat').classList.toggle('closed', !chatOpen);
  $('#chead').onclick = () => { chatOpen = !chatOpen; $('#chat').classList.toggle('closed', !chatOpen); if (chatOpen) { net.unread = 0; updBadge(); } };
  $('#cform').onsubmit = (e) => { e.preventDefault(); const v = $('#cin').value.trim(); if (!v) return; sendChat(v, false); $('#cin').value = ''; };
  $('#chat').querySelectorAll('.emo button').forEach((b) => b.onclick = () => sendChat(b.dataset.e, true));
  renderChat();
}
function sendChat(text, emoji) { const name = myName(); send({ t: 'chat', name, text, emoji }); addChat({ name, text, emoji, mine: true }); }
function addChat(msg) { net.chat.push(msg); if (!msg.mine && (!chatOpen || document.hidden)) { net.unread++; updBadge(); } renderChat(); if (!msg.mine) play('chat'); }
function updBadge() { const b = $('#badge'); if (!b || !net) return; b.textContent = net.unread; b.classList.toggle('hide', !net.unread); }
function renderChat() {
  const l = $('#clist'); if (!l || !net) return;
  l.innerHTML = net.chat.map((m) => `<div class="cm ${m.mine ? 'mine' : ''}"><span class="cn">${esc(m.name)}</span><span class="${m.emoji ? 'ce2' : 'ct'}">${esc(m.text)}</span></div>`).join('') || '<div class="net">Say hi to your friend 👋</div>';
  l.scrollTop = l.scrollHeight; updBadge();
}

/* ---------- boot ---------- */
const mm = location.hash.match(/room=([\w-]+)/);
if (mm) joinRoom(mm[1]); else renderHome();
window.addEventListener('hashchange', () => { const x = location.hash.match(/room=([\w-]+)/); if (x) joinRoom(x[1]); });

// test / debug hooks (no secrets)
window.__carrom = {
  game: () => G, snap: () => (G ? R.serialize(G.st) : null), phase: () => G?.phase, shoot: (i) => { if (canAct()) { shoot(i); return true; } return false; },
  canAct, playShot, speed: (n) => { if (G) G.speed = n; }, rules: R, physics: P, rank,
  scenario(spec) { // spec: {turn, coins:{id:[x,y]|null}, queen:{s,by}, out:{w:[],b:[]}}
    const st = G.st; if (spec.coins) for (const c of st.coins) { const v = spec.coins[c.id]; if (v === undefined) continue; if (v === null) c.alive = false; else { c.x = v[0]; c.y = v[1]; c.alive = true; c.vx = c.vy = 0; } }
    if (spec.turn !== undefined) st.turn = spec.turn; if (spec.queen) st.queen = spec.queen; if (spec.out) st.out = spec.out;
    G.sx = R.clampBase(st, st.turn, spec.sx ?? G.sx); refresh();
  },
};
