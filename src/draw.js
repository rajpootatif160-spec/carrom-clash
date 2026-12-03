import { S, RC, RS, PRAD, POCKETS, BASE_MIN, BASE_MAX, baselineY } from './physics.js';
export const F = 58, V = S + 2 * F;

function prng(seed) { let a = seed; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function grain(g, x, y, w, h, n, seed, dark, light, horizontal) {
  const r = prng(seed); g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const a = r(), b = r(), len = 80 + r() * 380, wob = (r() - 0.5) * 14, c = r() < 0.7;
    g.strokeStyle = c ? `rgba(${dark},${0.03 + r() * 0.08})` : `rgba(${light},${0.03 + r() * 0.07})`; g.lineWidth = 0.4 + r() * 1.8; g.beginPath();
    if (horizontal) { const px = x + a * w, py = y + b * h; g.moveTo(px, py); g.bezierCurveTo(px + len * 0.3, py + wob, px + len * 0.7, py - wob, px + len, py + wob * 0.3); }
    else { const px = x + a * w, py = y + b * h; g.moveTo(px, py); g.bezierCurveTo(px + wob, py + len * 0.3, px - wob, py + len * 0.7, px + wob * 0.3, py + len); }
    g.stroke();
  }
  g.restore();
}

function art(g) {
  // outer frame (walnut)
  let gr = g.createLinearGradient(0, 0, V, V); gr.addColorStop(0, '#7a4524'); gr.addColorStop(0.5, '#5a3016'); gr.addColorStop(1, '#6e3d1d');
  rr(g, 0, 0, V, V, 30); g.fillStyle = gr; g.fill();
  g.save(); rr(g, 0, 0, V, V, 30); g.clip(); grain(g, 0, 0, V, F, 160, 7, '30,12,2', '190,120,70', true); grain(g, 0, V - F, V, F, 160, 8, '30,12,2', '190,120,70', true);
  grain(g, 0, 0, F, V, 160, 9, '30,12,2', '190,120,70', false); grain(g, V - F, 0, F, V, 160, 10, '30,12,2', '190,120,70', false); g.restore();
  g.strokeStyle = 'rgba(255,220,170,.25)'; g.lineWidth = 2.5; rr(g, 2, 2, V - 4, V - 4, 28); g.stroke();
  g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 3; rr(g, F - 8, F - 8, S + 16, S + 16, 10); g.stroke();
  // playing surface
  g.save(); g.translate(F, F); g.beginPath(); g.rect(0, 0, S, S); g.clip();
  gr = g.createRadialGradient(S / 2, S / 2, 40, S / 2, S / 2, S * 0.75); gr.addColorStop(0, '#f3d49c'); gr.addColorStop(1, '#dfb577');
  g.fillStyle = gr; g.fillRect(0, 0, S, S);
  grain(g, 0, 0, S, S, 520, 21, '120,70,25', '255,240,210', true);
  // cushions: inner shading on the edges
  for (const [x0, y0, x1, y1] of [[0, 0, 0, 22], [0, S, 0, S - 22], [0, 0, 22, 0], [S, 0, S - 22, 0]]) {
    const cg = g.createLinearGradient(x0, y0, x1, y1); cg.addColorStop(0, 'rgba(60,25,5,.55)'); cg.addColorStop(1, 'rgba(60,25,5,0)');
    g.fillStyle = cg; g.fillRect(0, 0, S, S);
  }
  // markings
  const ink = 'rgba(58,28,10,.88)', red = 'rgba(160,32,28,.88)';
  g.lineWidth = 1.8; g.strokeStyle = ink;
  for (let p = 0; p < 2; p++) {
    const y = baselineY(p), o = RS + 3; g.beginPath(); g.moveTo(BASE_MIN, y - o); g.lineTo(BASE_MAX, y - o); g.moveTo(BASE_MIN, y + o); g.lineTo(BASE_MAX, y + o); g.stroke();
    for (const x of [BASE_MIN, BASE_MAX]) {
      g.beginPath(); g.arc(x, y, o, 0, 7); g.fillStyle = '#e9c68d'; g.fill(); g.stroke();
      g.beginPath(); g.arc(x, y, o - 6, 0, 7); g.fillStyle = red; g.fill();
    }
  }
  // side baselines (decorative)
  for (const [x, y] of [[baselineY(1), 0], [S - baselineY(1), 0]]) {
    g.beginPath(); g.moveTo(x - 3, BASE_MIN); g.lineTo(x - 3, BASE_MAX); g.moveTo(x + 3 + 2 * RS - 6, BASE_MIN); g.lineTo(x + 3 + 2 * RS - 6, BASE_MAX); g.globalAlpha = 0.45; g.stroke(); g.globalAlpha = 1; void y;
  }
  // corner arrows
  for (const [cx, cy, sx, sy] of [[0, 0, 1, 1], [S, 0, -1, 1], [0, S, 1, -1], [S, S, -1, -1]]) {
    g.save(); g.translate(cx, cy); g.scale(sx, sy); g.strokeStyle = ink; g.lineWidth = 2;
    g.beginPath(); g.moveTo(52, 52); g.lineTo(150, 150); g.stroke();
    g.fillStyle = red; g.beginPath(); g.moveTo(160, 160); g.lineTo(138, 146); g.lineTo(146, 138); g.closePath(); g.fill();
    g.beginPath(); g.arc(0, 0, 200, 0.12, Math.PI / 2 - 0.12); g.stroke();
    g.beginPath(); g.arc(0, 0, 212, 0.18, Math.PI / 2 - 0.18); g.globalAlpha = 0.5; g.stroke(); g.globalAlpha = 1;
    g.restore();
  }
  // centre
  const c = S / 2; g.strokeStyle = ink; g.lineWidth = 2;
  g.beginPath(); g.arc(c, c, 82, 0, 7); g.stroke(); g.beginPath(); g.arc(c, c, 64, 0, 7); g.globalAlpha = 0.6; g.stroke(); g.globalAlpha = 1;
  g.fillStyle = red; g.beginPath(); g.arc(c, c, 28, 0, 7); g.fill(); g.fillStyle = '#e9c68d';
  for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; g.beginPath(); g.ellipse(c + Math.cos(a) * 46, c + Math.sin(a) * 46, 9, 4, a, 0, 7); g.fillStyle = red; g.fill(); }
  g.fillStyle = '#e9c68d'; g.beginPath(); g.arc(c, c, 20, 0, 7); g.fill(); g.strokeStyle = ink; g.stroke();
  g.restore();
  // pockets (drawn over the frame so they read as holes)
  g.save(); g.translate(F, F);
  for (const [px, py] of POCKETS) {
    const pg = g.createRadialGradient(px, py, 2, px, py, PRAD); pg.addColorStop(0, '#000'); pg.addColorStop(0.75, '#0b0604'); pg.addColorStop(1, '#2a1708');
    g.fillStyle = pg; g.beginPath(); g.arc(px, py, PRAD, 0, 7); g.fill();
    g.strokeStyle = '#b08a4a'; g.lineWidth = 3; g.beginPath(); g.arc(px, py, PRAD, 0, 7); g.stroke();
    g.strokeStyle = 'rgba(255,240,200,.35)'; g.lineWidth = 1; g.beginPath(); g.arc(px, py, PRAD - 2.5, Math.PI * 0.15, Math.PI * 0.85); g.stroke();
  }
  g.restore();
}
export function buildBoard(px, dpr) {
  const c = document.createElement('canvas'); c.width = c.height = Math.max(2, Math.round(px * dpr));
  const g = c.getContext('2d'); g.scale(c.width / V, c.width / V); art(g); return c;
}

export function drawPiece(g, x, y, r, type, opt = {}) {
  const a = opt.alpha ?? 1; g.save(); g.globalAlpha = a;
  if (!opt.noShadow) { g.fillStyle = 'rgba(40,15,0,.35)'; g.beginPath(); g.ellipse(x + r * 0.16, y + r * 0.26, r * 1.02, r * 0.95, 0, 0, 7); g.fill(); }
  let c1, c2, ring;
  if (type === 'w') { c1 = '#fffaf0'; c2 = '#d8cdb6'; ring = '#b9ab90'; }
  else if (type === 'b') { c1 = '#4a4a52'; c2 = '#0e0e12'; ring = '#000'; }
  else if (type === 'q') { c1 = '#ff6b6b'; c2 = '#a31212'; ring = '#6a0808'; }
  else { c1 = 'rgba(190,225,255,.96)'; c2 = 'rgba(90,150,225,.96)'; ring = '#2f5f9e'; }
  const gr = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
  gr.addColorStop(0, c1); gr.addColorStop(1, c2); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
  g.strokeStyle = ring; g.lineWidth = r * 0.1; g.beginPath(); g.arc(x, y, r - r * 0.05, 0, 7); g.stroke();
  g.strokeStyle = type === 'b' ? 'rgba(255,255,255,.18)' : 'rgba(0,0,0,.18)'; g.lineWidth = r * 0.07;
  g.beginPath(); g.arc(x, y, r * 0.66, 0, 7); g.stroke(); g.beginPath(); g.arc(x, y, r * 0.34, 0, 7); g.stroke();
  if (type === 's') { g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.arc(x, y, r * 0.1, 0, 7); g.fill(); }
  g.fillStyle = 'rgba(255,255,255,.35)'; g.beginPath(); g.ellipse(x - r * 0.32, y - r * 0.4, r * 0.28, r * 0.15, -0.7, 0, 7); g.fill();
  g.restore();
}
