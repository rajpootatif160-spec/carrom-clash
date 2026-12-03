// Local rankings (Elo-style) plus an optional Supabase REST adapter for a global board.
// Build with VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (the publishable / legacy anon key).
// Do not use the secret / service_role key in the client bundle.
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
  const result = { before, after: p.rating, delta: p.rating - before, name: p.name };
  result.synced = remote ? remote.submit(p).then((ok) => { result.ok = ok; return ok; }).catch(() => false) : Promise.resolve(false);
  return result;
}
export const leaderboard = () => Object.values(load().profiles).sort((a, b) => b.rating - a.rating);

const U = import.meta.env?.VITE_SUPABASE_URL, K = import.meta.env?.VITE_SUPABASE_ANON_KEY;
// New publishable keys (the publishable key shown in the API settings) and secret keys are not JWTs. Sending them as
// `Authorization: Bearer` returns 401 ("No API key found"). Legacy anon keys are JWTs
// (three base64 segments) and still need the Bearer header as well as `apikey`.
function authHeaders(extra = {}) {
  const h = { apikey: K, Accept: 'application/json', ...extra };
  if (typeof K === 'string' && K.split('.').length === 3) h.Authorization = `Bearer ${K}`;
  return h;
}

let missing = false; // set when the carrom_players table does not exist yet (HTTP 404): fall back to local only
export const globalMissing = () => missing;
const chk = (r) => { if (r.status === 404) missing = true; };
export const remote = U && K ? {
  async get(name) {
    const r = await fetch(`${U}/rest/v1/carrom_players?name=eq.${encodeURIComponent(name)}&select=name,rating,games,wins,losses,draws&limit=1`, { headers: authHeaders() });
    chk(r); if (!r.ok) throw new Error('get ' + r.status);
    const rows = await r.json();
    return Array.isArray(rows) && rows[0] ? rows[0] : null;
  },
  async top(n = 50) {
    const r = await fetch(`${U}/rest/v1/carrom_players?select=name,rating,games,wins,losses,draws,updated_at&order=rating.desc&limit=${n}`, { headers: authHeaders() });
    chk(r); if (!r.ok) throw new Error('top ' + r.status);
    const rows = await r.json();
    if (!Array.isArray(rows)) throw new Error('bad top');
    return rows;
  },
  async submit(p) {
    if (missing) return false;
    const body = JSON.stringify({
      name: p.name, rating: p.rating, games: p.games, wins: p.wins, losses: p.losses, draws: p.draws,
      updated_at: new Date().toISOString(),
    });
    const r = await fetch(`${U}/rest/v1/carrom_players?on_conflict=name`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' }),
      body,
    });
    chk(r); return r.ok;
  },
  async takeName(name) {
    if (missing) { switchProfile(cleanName(name)); return { ok: true, offline: true, profile: getProfile() }; }
    name = cleanName(name);
    if (!name) return { ok: false, reason: 'empty' };
    const local = knownNames().includes(name);
    try {
      const existing = await this.get(name);
      if (existing && !local) return { ok: false, reason: 'taken', existing };
    } catch {
      // Network down: still allow a local profile; sync will retry after a game.
      switchProfile(name);
      return { ok: true, offline: true, profile: getProfile() };
    }
    switchProfile(name);
    return { ok: true, profile: getProfile() };
  },
} : null;
