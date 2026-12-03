# Carrom Clash

A polished, realistic browser carrom board. Play **Nova AI** (Easy / Medium / Hard), two players on one device, or **send a friend a link** to play online. No sign-up.

**Play now:** https://rajpootatif160-spec.github.io/carrom-clash/

## Features

- Top-down board with wood grain, pockets, baselines, corner arrows and a centre circle. 9 white, 9 black, the red queen and a striker in the standard opening arrangement.
- Custom deterministic physics (240 Hz fixed step): friction, elastic coin/striker collisions, cushion rebounds, pocketing.
- Slingshot aiming: drag back from the striker, with a live power meter, a dashed aim guide showing the first contact (ghost striker, coin direction, deflection) and the first cushion bounce. Slide the striker along your baseline with the slider or by dragging the baseline. Mouse and touch.
- Rules for two players: pocketing your own piece (or the queen) keeps your turn; striker pocketed = foul (pieces from that shot return, plus one of your earlier pieces as a penalty); the queen must be covered on the same or the next shot or she returns; clear all of yours after the queen is covered to win. A rules pop-up is shown on first visit and under the ❓ button.
- **vs AI**: the AI generates candidate shots (ghost-ball aims at each of its pieces and each pocket), simulates each one with the same physics and rules engine, and plays the best with human-like thinking delay, striker slide and aim animation. Difficulty changes how many candidates it tries and how accurately it executes.
- **Local 2-player** (optionally flip the board each turn).
- **Play a friend**: PeerJS peer-to-peer. The host runs the authoritative physics; the guest sends its shot input, the host broadcasts the input to both sides, then sends the final positions and rule state so both boards end up identical. The board rotates so each player shoots from the bottom. Chat with emoji reactions.
- Sounds (strike, clack, cushion, pocket, foul, queen, win) are synthesized with WebAudio. Win modal with rematch, responsive layout, touch friendly.
- Rankings: local Elo by default, optional global leaderboard with Supabase.

## Global rankings (optional)

Rankings are stored on the device by default. To enable a shared top-50 board, create the table below in the Supabase SQL editor (it is a **new** table, `carrom_players`, separate from the `players` table used by Nova Chess), then build with:

```bash
VITE_SUPABASE_URL=https://YOUR-PROJECT.supabase.co VITE_SUPABASE_ANON_KEY=<your-publishable-key> npm run build
```

Use the **publishable** (or legacy anon JWT) key only; never put the secret / service_role key in a client build and never commit keys. If the table does not exist yet (HTTP 404) the game quietly falls back to local rankings.

```sql
create table if not exists public.carrom_players (
  name text primary key,
  rating int not null default 1200,
  games int not null default 0,
  wins int not null default 0,
  losses int not null default 0,
  draws int not null default 0,
  updated_at timestamptz default now()
);
alter table public.carrom_players enable row level security;
grant select, insert, update on public.carrom_players to anon;
create policy "read all" on public.carrom_players for select to anon using (true);
create policy "add player" on public.carrom_players for insert to anon with check (char_length(name) between 1 and 24);
create policy "update player" on public.carrom_players for update to anon using (true) with check (char_length(name) between 1 and 24);
```

## Run locally

Needs Node 20+ (built with Node 24 and Vite 8).

```bash
npm install
npm run dev          # http://localhost:5173
npm run build && npm run preview
npm run test:physics # quick physics sanity check
URL=http://localhost:4173/ node tests/e2e.mjs   # headless Playwright end-to-end test
```

## Layout

- `src/physics.js`: simulation, aim ray-cast
- `src/rules.js`: board setup, shot resolution (fouls, queen cover, win)
- `src/ai.js`: candidate generation + simulation-based choice
- `src/draw.js`: procedural wood board and pieces
- `src/main.js`: UI, input, game flow, PeerJS friend mode, chat
- `src/rank.js`: local Elo + Supabase adapter
