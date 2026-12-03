// Local Elo-style rankings, stored on this device only.
const KEY = 'carromclash.profiles.v1';
export const AI_RATING = { Easy: 800, Medium: 1150, Hard: 1500 };
const NAME_MAX = 24;
const blank = (name) => ({ name, rating: 1200, peak: 1200, games: 0, wins: 0, losses: 0, draws: 0, history: [] });

export function cleanName(name) {
  return String(name || '').trim().replace(/\s+/g, ' ').slice(0, NAME_MAX);
}
function load() {
  try { const d = JSON.parse(localStorage.getItem(KEY)); if (d?.profiles && d.current) return d; } catch { }
  const n = 'Player' + Math.floor(100 + Math.random() * 900);
  const d = { current: n, profiles: { [n]: blank(n) } }; save(d); return d;
}
const save = (d) => localStorage.setItem(KEY, JSON.stringify(d));
export const knownNames = () => Object.keys(load().profiles);
export const getProfile = () => { const d = load(); return d.profiles[d.current]; };
export function switchProfile(name) {
  name = cleanName(name); if (!name) return getProfile();
  const d = load(); if (!d.profiles[name]) d.profiles[name] = blank(name); d.current = name; save(d); return d.profiles[name];
}
export const expected = (a, b) => 1 / (1 + 10 ** ((b - a) / 400));
export function record({ vs, oppRating, score, mode }) {
  const d = load(), p = d.profiles[d.current], before = p.rating;
  const k = p.games < 20 ? 40 : 24, delta = Math.round(k * (score - expected(before, oppRating)));
  p.rating = Math.max(100, before + delta); p.peak = Math.max(p.peak, p.rating); p.games++;
  if (score === 1) p.wins++; else if (score === 0) p.losses++; else p.draws++;
  p.history.unshift({ vs, mode, score, delta, rating: p.rating, at: Date.now() }); p.history = p.history.slice(0, 50);
  save(d);
  return { before, after: p.rating, delta: p.rating - before, name: p.name };
}
export const leaderboard = () => Object.values(load().profiles).sort((a, b) => b.rating - a.rating);
