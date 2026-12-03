import { S, RC, RS, mkPiece, baselineY, BASE_MIN, BASE_MAX } from './physics.js';

// ids: 0 = queen, 1..9 = white, 10..18 = black
export function newCoins() {
  const cx = S / 2, cy = S / 2, cs = [mkPiece(0, 'q', cx, cy)];
  const w = [], b = [];
  const put = (col, a, rad) => { (col === 'w' ? w : b).push([cx + Math.cos(a) * rad, cy + Math.sin(a) * rad]); };
  for (let k = 0; k < 6; k++) {
    const a = k * Math.PI / 3 + Math.PI / 2;
    put(k % 2 ? 'w' : 'b', a, RC * 2 + 0.2);                    // inner ring
    put(k % 2 ? 'b' : 'w', a, RC * 4 + 0.4);                    // outer tips
    put(k % 2 ? 'w' : 'b', a + Math.PI / 6, RC * 2 * Math.sqrt(3) + 0.3); // outer between
  }
  w.forEach((p, i) => cs.push(mkPiece(1 + i, 'w', p[0], p[1])));
  b.forEach((p, i) => cs.push(mkPiece(10 + i, 'b', p[0], p[1])));
  return cs;
}
export const newState = (first = 0) => ({ coins: newCoins(), turn: first, queen: { s: 'board', by: null }, out: { w: [], b: [] }, winner: null, shots: 0, first });
export const colorOf = (p) => (p === 0 ? 'w' : 'b');
export const remaining = (st, c) => st.coins.filter((x) => x.type === c && x.alive).length;
export const points = (st, p) => st.out[colorOf(p)].length + (st.queen.s === 'covered' && st.queen.by === p ? 3 : 0);
export function cloneState(st) {
  return { ...st, coins: st.coins.map((c) => ({ ...c })), queen: { ...st.queen }, out: { w: [...st.out.w], b: [...st.out.b] } };
}
export function serialize(st) {
  return { c: st.coins.map((c) => [+c.x.toFixed(2), +c.y.toFixed(2), c.alive ? 1 : 0]), turn: st.turn, queen: st.queen, out: st.out, winner: st.winner, shots: st.shots, first: st.first };
}
export function applySerialized(st, d) {
  d.c.forEach((v, i) => { const c = st.coins[i]; c.x = v[0]; c.y = v[1]; c.alive = !!v[2]; c.vx = c.vy = 0; });
  st.turn = d.turn; st.queen = { ...d.queen }; st.out = { w: [...d.out.w], b: [...d.out.b] }; st.winner = d.winner; st.shots = d.shots; st.first = d.first;
}

function free(st, x, y, skip) {
  for (const c of st.coins) { if (!c.alive || c === skip) continue; if (Math.hypot(c.x - x, c.y - y) < RC * 2 + 0.6) return false; }
  return true;
}
export function putBack(st, c) {
  const cx = S / 2, cy = S / 2;
  for (let rad = 0; rad < 260; rad += 5) {
    const n = rad === 0 ? 1 : Math.ceil(rad * 0.4);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + 0.3, x = cx + Math.cos(a) * rad, y = cy + Math.sin(a) * rad;
      if (free(st, x, y, c)) { c.x = x; c.y = y; c.vx = c.vy = 0; c.alive = true; return; }
    }
  }
  c.x = cx; c.y = cy; c.alive = true;
}
// Nearest legal striker x on the player's baseline (clear of coins).
export function clampBase(st, p, x) {
  x = Math.max(BASE_MIN, Math.min(BASE_MAX, x)); const y = baselineY(p), R = RS + RC + 0.5, blocked = [];
  for (const c of st.coins) {
    if (!c.alive) continue; const dy = Math.abs(c.y - y); if (dy >= R) continue;
    const w = Math.sqrt(R * R - dy * dy); blocked.push([c.x - w, c.x + w]);
  }
  const ok = (v) => v >= BASE_MIN && v <= BASE_MAX && !blocked.some((b) => v > b[0] && v < b[1]);
  if (ok(x)) return x;
  let best = null;
  for (const b of blocked) for (const v of [b[0] - 0.01, b[1] + 0.01]) if (ok(v) && (best === null || Math.abs(v - x) < Math.abs(best - x))) best = v;
  return best === null ? x : best;
}

// Resolve a finished shot. `ids` = coin ids pocketed (in order), `strikerIn` = striker pocketed.
export function resolve(st, ids, strikerIn) {
  const p = st.turn, own = colorOf(p), oth = colorOf(1 - p), notes = [], by = (i) => st.coins[i];
  const pk = ids.map(by), ownP = pk.filter((c) => c.type === own), q = pk.find((c) => c.type === 'q');
  const queen = st.coins[0];
  let keep = false, foul = false;
  if (strikerIn) {
    foul = true; notes.push('Foul! The striker was pocketed.');
    for (const c of pk) putBack(st, c);
    if (st.queen.s === 'pending') { putBack(st, queen); notes.push('The queen goes back to the centre.'); }
    if (q) notes.push('The queen goes back to the centre.');
    if (st.queen.s !== 'covered') st.queen = { s: 'board', by: null };
    const o = st.out[own];
    if (o.length) { const id = o.pop(); putBack(st, by(id)); notes.push('One of your pieces returns to the centre as a penalty.'); }
  } else {
    for (const c of pk) if (c.type !== 'q') st.out[c.type].push(c.id);
    if (st.queen.s === 'pending') {
      if (ownP.length) { st.queen = { s: 'covered', by: p }; keep = true; notes.push('Queen covered! +3 points.'); }
      else { putBack(st, queen); st.queen = { s: 'board', by: null }; notes.push('Queen not covered, so she returns to the centre.'); }
    } else if (q) {
      if (ownP.length) { st.queen = { s: 'covered', by: p }; keep = true; notes.push('Queen pocketed and covered! +3 points.'); }
      else { st.queen = { s: 'pending', by: p }; keep = true; notes.push('Queen pocketed! Pocket one of your own pieces now to cover her.'); }
    } else if (ownP.length) keep = true;
    if (!q && !ownP.length && pk.length) notes.push(`You pocketed ${pk.length} of your opponent's piece${pk.length > 1 ? 's' : ''}, which count for them.`);
    if (ownP.length && !q && st.queen.s !== 'covered') notes.push(`${ownP.length} pocketed! Shoot again.`);
  }
  // A colour can only be finished once the queen is covered.
  for (const col of ['w', 'b']) {
    if (remaining(st, col) === 0 && st.queen.s !== 'covered' && st.out[col].length) {
      const id = st.out[col].pop(); putBack(st, by(id)); notes.push('The last piece comes back: cover the queen first.');
    }
  }
  if (st.queen.s === 'covered') {
    if (remaining(st, own) === 0) st.winner = p; else if (remaining(st, oth) === 0) st.winner = 1 - p;
  }
  if (!keep || st.winner !== null) { if (st.winner === null) st.turn = 1 - p; }
  st.shots++;
  return { keep: keep && st.winner === null, foul, notes, pocketed: ids.length };
}
