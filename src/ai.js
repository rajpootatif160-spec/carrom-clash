// The AI "thinks" by simulating candidate shots with the real physics engine and rules, then picking the best.
import * as P from './physics.js';
import * as R from './rules.js';

export const LEVELS = {
  Easy: { n: 10, sig: 0.05, sp: 0.12, top: 5, think: [900, 1500] },
  Medium: { n: 50, sig: 0.013, sp: 0.05, top: 2, think: [800, 1400] },
  Hard: { n: 180, sig: 0.0035, sp: 0.02, top: 1, think: [900, 1600] },
};
const gauss = (r) => Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r());

export function playShot(st, input, maxT = 14) {
  const s2 = R.cloneState(st), p = s2.turn;
  const sk = P.mkPiece(99, 's', input.x, P.baselineY(p)), v = P.powerToSpeed(input.power);
  sk.vx = Math.cos(input.ang) * v; sk.vy = Math.sin(input.ang) * v;
  const ev = [], ps = [...s2.coins.filter((c) => c.alive), sk];
  P.simulate(ps, ev, maxT);
  const ids = ev.filter((e) => e.k === 'pocket' && e.type !== 's').map((e) => e.id);
  const strikerIn = ev.some((e) => e.k === 'pocket' && e.type === 's');
  const res = R.resolve(s2, ids, strikerIn);
  return { st: s2, res, ids, strikerIn };
}

function scoreOutcome(st0, o) {
  const p = st0.turn, own = R.colorOf(p), oth = R.colorOf(1 - p);
  let s = 0;
  const ownIn = o.ids.filter((i) => st0.coins[i].type === own).length, othIn = o.ids.filter((i) => st0.coins[i].type === oth).length;
  if (o.strikerIn) s -= 25;
  else {
    s += ownIn * 10 - othIn * 7;
    if (o.ids.includes(0)) s += o.st.queen.s === 'covered' ? 18 : 6;
    if (o.res.keep) s += 3;
    if (o.st.winner === p) s += 200; else if (o.st.winner !== null) s -= 200;
    if (st0.queen.s === 'pending' && !ownIn) s -= 6;
  }
  // gently prefer leaving own pieces near pockets and opponents' far away
  let near = 0;
  for (const c of o.st.coins) {
    if (!c.alive) continue; let d = 1e9; for (const pk of P.POCKETS) d = Math.min(d, Math.hypot(c.x - pk[0], c.y - pk[1]));
    if (c.type === own) near += (1 - Math.min(d, 500) / 500) * 0.6; else if (c.type === oth) near -= (1 - Math.min(d, 500) / 500) * 0.5;
  }
  return s + near;
}

export async function chooseShot(st, level, rng = Math.random, shouldAbort = () => false) {
  const cfg = LEVELS[level] || LEVELS.Medium, p = st.turn, own = R.colorOf(p), by = P.baselineY(p);
  const targets = st.coins.filter((c) => c.alive && (c.type === own || (c.type === 'q' && st.queen.s === 'board')));
  if (st.queen.s === 'pending') { /* must pocket an own piece: queen is out */ }
  const xs = []; for (let i = 0; i < 9; i++) xs.push(R.clampBase(st, p, P.BASE_MIN + ((P.BASE_MAX - P.BASE_MIN) * (i + rng() * 0.6)) / 9));
  const powers = [0.4, 0.6, 0.8, 1];
  const cands = [];
  for (const t of targets) for (const pk of P.POCKETS) {
    const dx = pk[0] - t.x, dy = pk[1] - t.y, l = Math.hypot(dx, dy) || 1;
    const gx = t.x - (dx / l) * (P.RS + P.RC), gy = t.y - (dy / l) * (P.RS + P.RC);
    for (const x of xs) {
      const ang = Math.atan2(gy - by, gx - x);
      if (Math.sin(ang) * (p === 0 ? -1 : 1) < 0.05) continue; // must shoot toward the board
      cands.push({ x, ang, power: powers[Math.floor(rng() * powers.length)] });
    }
  }
  for (let i = 0; i < 12; i++) { // a few direct / exploratory shots
    const t = targets[Math.floor(rng() * targets.length)]; if (!t) break;
    const x = xs[Math.floor(rng() * xs.length)]; cands.push({ x, ang: Math.atan2(t.y - by, t.x - x), power: powers[Math.floor(rng() * 4)] });
  }
  if (!cands.length) cands.push({ x: R.clampBase(st, p, P.S / 2), ang: p === 0 ? -Math.PI / 2 : Math.PI / 2, power: 0.6 });
  for (let i = cands.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [cands[i], cands[j]] = [cands[j], cands[i]]; }
  const pool = cands.slice(0, cfg.n), scored = [];
  for (let i = 0; i < pool.length; i++) {
    const c = pool[i], o = playShot(st, c, 12); scored.push({ ...c, score: scoreOutcome(st, o) });
    if (i % 12 === 11) { await new Promise((r) => setTimeout(r, 0)); if (shouldAbort()) break; }
  }
  scored.sort((a, b) => b.score - a.score);
  const pick = scored[Math.floor(rng() * Math.min(cfg.top, scored.length))] || scored[0];
  // human-like imperfection when executing the shot
  const ang = pick.ang + gauss(rng) * cfg.sig, power = Math.max(0.12, Math.min(1, pick.power + gauss(rng) * cfg.sp));
  return { x: pick.x, ang, power, score: pick.score, evaluated: scored.length };
}
