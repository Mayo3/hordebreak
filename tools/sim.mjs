// Headless balance bot: plays runs in the turn-based mode and prints where they die,
// how many volleys rooms take, and how often a god synergy turns on.
// Usage: node tools/sim.mjs [runs=30] [floors=6]   env: SKILL=0.6 POLICIES=none,synergy FULL=1 WHERE=1 ARENA=hall|diamond|...
import { newRun, newStage, step, STEPS, draftOptions, addItem, roomReward, gainCoins, advanceRoom, shopPrice, chooseDoor, makeRng, traceRay, forceArena } from '../src/sim.js';
import { ITEMS, ITEM_BY_ID, tagCounts, LOCKED_AT_START, activeSynergies, SYN_BY_ID, itemQuality } from '../src/items.js';

const RUNS = +process.argv[2] || 30;
const FLOORS_MAX = +process.argv[3] || 6;
const SKILL = +(process.env.SKILL || 0.6);
if (process.env.ARENA) forceArena(process.env.ARENA);   // every room in one arena shape   // how often the bot finds the pad-maze angle

function score(run, id) {
  const it = ITEM_BY_ID[id];
  const c = tagCounts(run.items);
  let v = itemQuality(it);
  for (const t of it.tags) v += (c[t] || 0) * 2.5;
  return v;
}
function choose(run, opts, policy) {
  if (policy === 'none' || !opts.length) return null;
  if (policy === 'random') return opts[Math.floor(Math.random() * opts.length)];
  return opts.slice().sort((a, b) => score(run, b) - score(run, a))[0];
}
// aim like a decent player: the maze when it can see it, otherwise the lowest (most dangerous) block, or the boss
function botAim(st, R) {
  if (st.mazePath && R() < SKILL) { const [C, P] = st.mazePath; return Math.atan2(P[0] - C[0], C[1] - P[1]) + (R() - 0.5) * 0.02; }
  // try a fan of angles with the aim-guide physics; prefer many block hits, low blocks and boss hits
  let best = 0, bv = -1;
  for (let k = 0; k < 16; k++) {
    const a = -1.2 + (2.4 * k) / 15 + (R() - 0.5) * 0.08;
    const t = traceRay(st, a);
    let v = (t.blockHits || 0) * 2 + (st.def.boss && t.end === 'top' && Math.abs(t.x - st.fort.x) < st.fort.w / 2 ? 5 : 0);
    if (st.machine) for (const e of st.enemies) if (e.part && !e.dead && t.pts.some((p) => p && Math.hypot(p[0] - e.x, p[1] - e.y) < (e.br || e.r) + 10)) v += 3;   // machine bosses: only parts hurt
    if (t.end === 'blocked' && !t.blockHits) v -= 1;
    for (const e of st.enemies) if (e.block && !e.dead && e.y > 480 && t.pts.some((p) => p && Math.hypot(p[0] - e.x, p[1] - e.y) < 40)) v += 2;
    if (v > bv) { bv = v; best = a; }
  }
  return best + (R() - 0.5) * 0.04;
}

const stats = { byFloor: {} };
function playRun(policy, seed, pool) {
  const run = newRun(seed, { floorsMax: FLOORS_MAX, pool });
  const R = makeRng(seed * 7 + 1);
  let godAt = null;
  const done = (o) => ({ ...o, god: godAt, keys: run.keysSeen || 0, coins: run.coinsSeen || 0 });
  for (;;) {
    const pref = (d) => ({ locked: run.keys > 0 ? 6 : -1, treasure: 5, shop: run.coins > 60 ? 4 : 1, battle: 3, elite: 2, puzzle: 0, boss: 9 })[d.type];
    const best = run.doors.reduce((b, d, i) => (pref(d) > pref(run.doors[b]) ? i : b), 0);
    const type = chooseDoor(run, best).type;
    if (type === 'shop') {
      if (policy !== 'none') {
        run.healBought = 0;
        if (run.coreHp < run.coreMax - 1 && run.coins >= shopPrice(run, 'heal')) { run.coins -= shopPrice(run, 'heal'); run.coreHp++; }
        for (const id of draftOptions(run, 'shop', 3).sort((a, b) => score(run, b) - score(run, a))) {
          const p = shopPrice(run, id);
          if (run.coins >= p) { run.coins -= p; addItem(run, id); }
        }
      }
    } else if (type === 'treasure' || type === 'locked') {
      const pick = choose(run, draftOptions(run, type === 'locked' ? 'locked' : 'treasure'), policy);
      if (pick) addItem(run, pick);
    } else if (type === 'puzzle') {
      // skipped by the bot
    } else {
      const keys0 = run.keys, coins0 = run.coins;
      const st = newStage(run);
      // continuous fire: the bot re-picks its aim every 1.5 s
      const input = { angle: 0, firing: true };
      let guard = 0;
      while (!st.result && guard++ < 60 * 240) {
        if (guard % 90 === 1) input.angle = botAim(st, R);
        step(st, 1 / 60, input);
        st.events.length = 0;
      }

      if (st.result === 'win') {
        const k = `${run.floor + 1}${st.def.boss ? 'B' : ''}`;
        (stats.byFloor[k] = stats.byFloor[k] || []).push(Math.round(st.t));
      }
      if (st.result !== 'win') return done({ at: run.floor * STEPS + run.room, items: run.items.length, where: `${run.floor + 1}-${type}${st.def.boss ? ':' + st.def.boss : ''}${st.result ? '' : '(stuck)'}` });
      gainCoins(run, roomReward(run));
      const rw = run.cur && run.cur.reward;
      if (rw === 'key') run.keys++;
      if (rw === 'coins') gainCoins(run, 4 + 2 * run.floor);
      if (rw === 'item') { const pick = choose(run, draftOptions(run, type === 'elite' ? 'elite' : 'chest'), policy); if (pick) addItem(run, pick); }
      run.keysSeen = (run.keysSeen || 0) + Math.max(0, run.keys - keys0);
      run.coinsSeen = (run.coinsSeen || 0) + Math.max(0, run.coins - coins0);
      if (type === 'boss') {
        run.coreHp = Math.min(run.coreMax, run.coreHp + 1);
        const pick = choose(run, draftOptions(run, 'boss'), policy);
        if (pick) addItem(run, pick);
      }
    }
    if (godAt === null && activeSynergies(run.items, run.active).some((id) => SYN_BY_ID[id].god)) godAt = run.floor + 1;
    if (advanceRoom(run)) return done({ at: FLOORS_MAX * STEPS, won: true, items: run.items.length });
  }
}

const startPool = ITEMS.map((i) => i.id).filter((id) => !LOCKED_AT_START.includes(id));
const fullPool = ITEMS.map((i) => i.id);
for (const [label, pool] of [['start pool', startPool], ['full pool', fullPool]]) {
  if (label === 'full pool' && !process.env.FULL) continue;
  console.log(`--- ${label} (${pool.length} items), ${FLOORS_MAX} floors, ${RUNS} runs, maze skill ${SKILL} ---`);
  for (const policy of (process.env.POLICIES || 'none,synergy').split(',')) {
    stats.byFloor = {};
    const floorDeaths = new Array(FLOORS_MAX).fill(0);
    let wins = 0, bossDeaths = 0, items = 0, gods = 0, keys = 0, coins = 0; const where = {};
    const t0 = Date.now();
    for (let i = 0; i < RUNS; i++) {
      const r = playRun(policy, 5000 + i, pool);
      items += r.items; keys += r.keys; coins += r.coins;
      if (r.god) gods++;
      if (r.won) { wins++; continue; }
      floorDeaths[Math.floor(r.at / STEPS)]++;
      where[r.where] = (where[r.where] || 0) + 1;
      if (r.at % STEPS === STEPS - 1) bossDeaths++;
    }
    console.log(`${policy.padEnd(8)} wins ${(wins / RUNS * 100).toFixed(0).padStart(3)}%  deaths by floor [${floorDeaths.join(' ')}]  at bosses ${bossDeaths}  items ${(items / RUNS).toFixed(1)}  god runs ${(gods / RUNS * 100).toFixed(0)}%  keys/run ${(keys / RUNS).toFixed(1)}  coins/run ${(coins / RUNS).toFixed(0)}  ${((Date.now() - t0) / RUNS / 1000).toFixed(1)}s/run`);
    console.log('   seconds per cleared room by floor:', Object.entries(stats.byFloor).sort().map(([k, v]) => `${k}:${(v.reduce((a, b) => a + b, 0) / v.length).toFixed(1)}`).join(' '));
    if (process.env.WHERE) console.log('   ', Object.entries(where).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(' · '));
  }
}
