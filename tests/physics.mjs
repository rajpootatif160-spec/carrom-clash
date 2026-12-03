import * as P from '../src/physics.js';
import * as R from '../src/rules.js';
const st = R.newState(0);
// layout sanity
let min = 1e9; for (let i = 0; i < st.coins.length; i++) for (let j = i + 1; j < st.coins.length; j++) min = Math.min(min, Math.hypot(st.coins[i].x - st.coins[j].x, st.coins[i].y - st.coins[j].y));
console.log('coins', st.coins.length, 'w', st.coins.filter(c => c.type === 'w').length, 'b', st.coins.filter(c => c.type === 'b').length, 'min gap', min.toFixed(2), '(2*RC=', 2 * P.RC, ')');
for (const pw of [0.1, 0.3, 0.6, 1]) {
  const s = P.mkPiece(99, 's', 20, 400); s.vx = P.powerToSpeed(pw); const t0 = performance.now();
  const sec = P.simulate([s], [], 30); console.log('power', pw, 'rest after', sec.toFixed(2), 's x=', s.x.toFixed(0), 'wall-bounces ok');
}
// break shot timing
const c2 = R.cloneState(st); const sk = P.mkPiece(99, 's', 400, P.baselineY(0)); sk.vy = -P.powerToSpeed(0.9);
const ev = []; const t0 = performance.now(); const sec = P.simulate([...c2.coins, sk], ev, 25);
console.log('break: sim', sec.toFixed(2), 's in', (performance.now() - t0).toFixed(1), 'ms; pockets', ev.filter(e => e.k === 'pocket').length, 'hits', ev.filter(e => e.k === 'hit').length);
