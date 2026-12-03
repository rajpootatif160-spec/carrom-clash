let ctx, muted = localStorage.getItem('carrom.mute') === '1', lastClack = 0;
export const isMuted = () => muted;
export const setMuted = (m) => { muted = m; localStorage.setItem('carrom.mute', m ? '1' : '0'); };
function C() { if (!ctx) { try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { } } if (ctx && ctx.state === 'suspended') ctx.resume(); return ctx; }
export const unlock = () => { C(); };
function tone(f, d, type = 'sine', v = 0.2, at = 0, to) {
  const c = C(); if (!c) return; const t = c.currentTime + at;
  const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + d);
  g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(g).connect(c.destination); o.start(t); o.stop(t + d + 0.02);
}
function noise(d, v = 0.3, at = 0, cut = 1800) {
  const c = C(); if (!c) return; const n = Math.floor(c.sampleRate * d), b = c.createBuffer(1, n, c.sampleRate), a = b.getChannelData(0);
  for (let i = 0; i < n; i++) a[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2;
  const s = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cut;
  s.buffer = b; g.gain.value = v; s.connect(f).connect(g).connect(c.destination); s.start(c.currentTime + at);
}
export function play(kind, v = 1) {
  if (muted) return; const k = Math.min(1, Math.max(0.15, v));
  if (kind === 'strike') { tone(150, 0.14, 'triangle', 0.55 * k + 0.2, 0, 60); noise(0.06, 0.3, 0, 2600); }
  else if (kind === 'clack') { const n = performance.now(); if (n - lastClack < 22) return; lastClack = n; tone(1500 + Math.random() * 700, 0.05, 'square', 0.07 * k + 0.02); tone(420, 0.05, 'triangle', 0.18 * k); noise(0.03, 0.12 * k, 0, 4000); }
  else if (kind === 'wall') { tone(110, 0.1, 'sine', 0.3 * k, 0, 70); noise(0.05, 0.1 * k, 0, 900); }
  else if (kind === 'pocket') { tone(700, 0.18, 'sine', 0.25, 0, 180); noise(0.25, 0.25, 0.05, 900); tone(130, 0.2, 'triangle', 0.35, 0.12, 70); }
  else if (kind === 'foul') { tone(220, 0.22, 'sawtooth', 0.16, 0, 90); tone(196, 0.3, 'sawtooth', 0.16, 0.22, 70); }
  else if (kind === 'queen') { [660, 880, 1100].forEach((f, i) => tone(f, 0.2, 'sine', 0.16, i * 0.08)); }
  else if (kind === 'win') { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.4, 'triangle', 0.2, i * 0.12)); }
  else if (kind === 'lose') { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.4, 'sine', 0.2, i * 0.15)); }
  else if (kind === 'turn') { tone(880, 0.07, 'sine', 0.08); }
  else if (kind === 'chat') { tone(660, 0.1, 'sine', 0.1); tone(990, 0.12, 'sine', 0.08, 0.07); }
}
