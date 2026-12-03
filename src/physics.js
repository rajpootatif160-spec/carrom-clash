// Deterministic top-down carrom physics: circles, damping, elastic collisions, cushions, pockets.
export const S = 800;            // playing surface (board units)
export const RC = 16.5;          // coin radius
export const RS = 21.5;          // striker radius
export const MC = 1, MS = 2.4;   // masses
export const PCAP = 24;          // a piece whose centre gets this close to a pocket centre drops in
export const PRAD = 28;          // drawn pocket radius
export const POCKETS = [[13, 13], [S - 13, 13], [13, S - 13], [S - 13, S - 13]];
export const BASE_MIN = 150, BASE_MAX = S - 150;
export const MAXPULL = 190;
export const DT = 1 / 240;
const K = 1.25, C = 60, MINV = 7, E_WALL = 0.74, E_COIN = 0.9, E_STRK = 0.86;

export const baselineY = (p) => (p === 0 ? S - 118 : 118);
export const powerToSpeed = (pw) => 200 + pw * 2700;

export function mkPiece(id, type, x, y) {
  return { id, type, x, y, vx: 0, vy: 0, r: type === 's' ? RS : RC, m: type === 's' ? MS : MC, alive: true };
}

export function step(ps, ev) {
  for (let i = 0; i < ps.length; i++) {
    const p = ps[i]; if (!p.alive) continue;
    p.x += p.vx * DT; p.y += p.vy * DT;
    const sp = Math.hypot(p.vx, p.vy);
    if (sp > 0) {
      const ns = sp * Math.exp(-K * DT) - C * DT;
      if (ns < MINV) { p.vx = 0; p.vy = 0; } else { const f = ns / sp; p.vx *= f; p.vy *= f; }
    }
    let dropped = false;
    for (let k = 0; k < 4; k++) {
      if (Math.hypot(p.x - POCKETS[k][0], p.y - POCKETS[k][1]) < PCAP) {
        p.alive = false; p.vx = p.vy = 0; if (ev) ev.push({ k: 'pocket', id: p.id, type: p.type, pk: k, x: p.x, y: p.y }); dropped = true; break;
      }
    }
    if (dropped) continue;
    const r = p.r;
    if (p.x < r) { p.x = r; if (p.vx < 0) { if (ev) ev.push({ k: 'wall', v: -p.vx }); p.vx = -p.vx * E_WALL; } }
    else if (p.x > S - r) { p.x = S - r; if (p.vx > 0) { if (ev) ev.push({ k: 'wall', v: p.vx }); p.vx = -p.vx * E_WALL; } }
    if (p.y < r) { p.y = r; if (p.vy < 0) { if (ev) ev.push({ k: 'wall', v: -p.vy }); p.vy = -p.vy * E_WALL; } }
    else if (p.y > S - r) { p.y = S - r; if (p.vy > 0) { if (ev) ev.push({ k: 'wall', v: p.vy }); p.vy = -p.vy * E_WALL; } }
  }
  for (let i = 0; i < ps.length; i++) {
    const a = ps[i]; if (!a.alive) continue;
    for (let j = i + 1; j < ps.length; j++) {
      const b = ps[j]; if (!b.alive) continue;
      const dx = b.x - a.x, dy = b.y - a.y, rr = a.r + b.r;
      if (dx > rr || dx < -rr || dy > rr || dy < -rr) continue;
      const d2 = dx * dx + dy * dy; if (d2 >= rr * rr || d2 === 0) continue;
      const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, ov = rr - d;
      const ima = 1 / a.m, imb = 1 / b.m, w = ima + imb;
      a.x -= nx * ov * ima / w; a.y -= ny * ov * ima / w; b.x += nx * ov * imb / w; b.y += ny * ov * imb / w;
      const vn = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
      if (vn > 0) {
        const e = (a.type === 's' || b.type === 's') ? E_STRK : E_COIN;
        const jn = (1 + e) * vn / w;
        a.vx -= jn * ima * nx; a.vy -= jn * ima * ny; b.vx += jn * imb * nx; b.vy += jn * imb * ny;
        if (ev) ev.push({ k: 'hit', v: vn, striker: a.type === 's' || b.type === 's' });
      }
    }
  }
}
export const moving = (ps) => { for (const p of ps) if (p.alive && (p.vx || p.vy)) return true; return false; };

// Run to rest (used by the AI and the headless tests). Returns simulated seconds.
export function simulate(ps, ev, maxT = 22) {
  let n = 0; const max = Math.round(maxT / DT);
  while (n < max) { step(ps, ev); n++; if ((n & 15) === 0 && !moving(ps)) break; }
  return n * DT;
}

/* ---------- aim guide: ray cast for the striker's first contact, plus the first bounce ---------- */
function rayCircle(ox, oy, dx, dy, cx, cy, R) {
  const fx = ox - cx, fy = oy - cy, b = fx * dx + fy * dy, c = fx * fx + fy * fy - R * R;
  if (c < 0) return Infinity; const disc = b * b - c; if (disc < 0) return Infinity;
  const t = -b - Math.sqrt(disc); return t > 0 ? t : Infinity;
}
function rayWall(ox, oy, dx, dy, r) {
  let t = Infinity, nx = 0, ny = 0;
  if (dx > 1e-9) { const tt = (S - r - ox) / dx; if (tt < t) { t = tt; nx = -1; ny = 0; } }
  if (dx < -1e-9) { const tt = (r - ox) / dx; if (tt < t) { t = tt; nx = 1; ny = 0; } }
  if (dy > 1e-9) { const tt = (S - r - oy) / dy; if (tt < t) { t = tt; nx = 0; ny = -1; } }
  if (dy < -1e-9) { const tt = (r - oy) / dy; if (tt < t) { t = tt; nx = 0; ny = 1; } }
  return { t: Math.max(0, t), nx, ny };
}
export function aimPath(coins, x, y, ang) {
  const segs = []; let ox = x, oy = y, dx = Math.cos(ang), dy = Math.sin(ang), hit = null;
  for (let b = 0; b < 2; b++) {
    const w = rayWall(ox, oy, dx, dy, RS); let tb = Infinity, tc = null;
    for (const c of coins) {
      if (!c.alive) continue;
      const t = rayCircle(ox, oy, dx, dy, c.x, c.y, RS + RC); if (t < tb) { tb = t; tc = c; }
    }
    if (tc && tb <= w.t) {
      const gx = ox + dx * tb, gy = oy + dy * tb; segs.push([ox, oy, gx, gy]);
      let nx = tc.x - gx, ny = tc.y - gy; const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
      const dot = dx * nx + dy * ny; // striker deflection (tangent), coin goes along the normal
      let tx = dx - dot * nx, ty = dy - dot * ny; const tl = Math.hypot(tx, ty);
      hit = { coin: tc, gx, gy, nx, ny, tx: tl > 0.05 ? tx / tl : 0, ty: tl > 0.05 ? ty / tl : 0, tl };
      break;
    }
    const ex = ox + dx * w.t, ey = oy + dy * w.t; segs.push([ox, oy, ex, ey]);
    if (b === 1) break;
    ox = ex; oy = ey; if (w.nx) dx = -dx; if (w.ny) dy = -dy;
  }
  return { segs, hit };
}
