// Boss fight harness: fights each boss many times with a bot (the balance bot's aim) and a mid-run kit,
// and reports how long fights take, how many hearts they cost and how often the bot loses.
// Usage: node tools/bossfight.mjs [fights=20] [boss,boss...]
import { newRun, newStage, step, STEPS, FLOORS, BOSSES, addItem, makeRng, traceRay, draftOptions, refreshLife, takeLevelUp, recalc } from '../src/sim.js';
import { ITEM_BY_ID, tagCounts, itemQuality } from '../src/items.js';

const N = +process.argv[2] || 20;
const only = process.argv[3] ? process.argv[3].split(',') : null;
// the floor each boss lives on (its first floor)
const home = {};
FLOORS.forEach((f, i) => f.bosses.forEach((b) => { if (home[b] === undefined) home[b] = i; }));

function botAim(st, R) {
  let best = 0, bv = -1;
  for (let k = 0; k < 16; k++) {
    const a = -1.2 + (2.4 * k) / 15 + (R() - 0.5) * 0.08;
    const t = traceRay(st, a);
    let v = (t.blockHits || 0) * 2 + (st.def.boss && t.end === 'top' && Math.abs(t.x - st.fort.x) < st.fort.w / 2 ? 5 : 0);
    // machine bosses are hurt only through their parts: shots that pass a part are worth the most
    if (st.machine) for (const e of st.enemies) if (e.part && !e.dead && !e.immune && t.pts.some((p) => p && Math.hypot(p[0] - e.x, p[1] - e.y) < (e.br || e.r) + 10)) v += 3;
    // a heat boss (Warden): shots into the open furnace
    if (st.machine && st.machine.def.heat && st.machine.openK > 0.6 && t.end === 'top' && Math.abs(t.x - st.fort.x) < st.machine.core.w / 2) v += 6;
    // boss projectiles in the path: worth shooting down (a boulder hit back is how Ograth gets hurt)
    for (const b of st.bolts || []) if (!b.back && t.pts.some((p) => p && Math.hypot(p[0] - b.x, p[1] - b.y) < b.r + 14)) v += b.kind === 'boulder' ? 6 : 2;
    if (t.end === 'blocked' && !t.blockHits) v -= 1;
    for (const e of st.enemies) if (e.block && !e.dead && e.y > 480 && t.pts.some((p) => p && Math.hypot(p[0] - e.x, p[1] - e.y) < 40)) v += 2;
    if (v > bv) { bv = v; best = a; }
  }
  return best + (R() - 0.5) * 0.04;
}
// a kit like a run reaching this boss would have: 2 items per floor, picked for synergy
function kit(run, R) {
  const n = 2 + 2 * run.floor;
  for (let k = 0; k < n; k++) {
    const opts = draftOptions(run, 'treasure', 3);
    if (!opts.length) break;
    const c = tagCounts(run.items);
    const sc = (id) => itemQuality(ITEM_BY_ID[id]) + ITEM_BY_ID[id].tags.reduce((s, t) => s + (c[t] || 0) * 2.5, 0) + R() * 2;
    addItem(run, opts.sort((a, b) => sc(b) - sc(a))[0]);
  }
  // and the level-ups a run gets on the way (about 3 per floor; sim.js LEVEL_UPS)
  for (let k = 0; k < 3 * (run.floor + 1); k++) { takeLevelUp(run, ['dmg', 'rate', 'spd'][k % 3]); run.lvl = (run.lvl || 0) + 1; }
  recalc(run);
}

const rows = [];
for (const boss of Object.keys(BOSSES)) {
  if (only && !only.includes(boss)) continue;
  const floor = home[boss] ?? 0;
  let wins = 0, t = 0, hearts = 0, phases = 0;
  for (let i = 0; i < N; i++) {
    const seed = 1000 + i * 17;
    const run = newRun(seed, { floorsMax: FLOORS.length });
    const R = makeRng(seed);
    run.floor = floor; kit(run, R);
    run.room = STEPS - 1; run.cur = null; run.bossOrder[floor] = boss;
    refreshLife(run); run.coreHp = run.coreMax;
    const st = newStage(run);
    const input = { angle: 0, firing: true };
    for (let g = 0; !st.result && g < 60 * 240; g++) {
      if (g % (st.bolts && st.bolts.some((b) => b.kind === 'boulder') ? 30 : 90) === 0) input.angle = botAim(st, R);
      step(st, 1 / 60, input);
      st.events.length = 0;
      if (run.coreHp <= 0) break;
    }
    if (process.env.V) { const src = {}; console.log(`  ${boss} #${i}: ${st.result || (run.coreHp <= 0 ? 'died' : 'timeout')} at ${st.t.toFixed(0)}s, boss ${Math.round(100 * st.fort.hp / st.fort.maxHp)}%, phase ${st.phase}, health ${Math.round(run.coreHp)}, balls ${st.players.length}, blocks ${st.enemies.filter((e) => e.block && !e.dead && !e.part).length}`); }
    if (st.result === 'win') { wins++; t += st.t; }
    hearts += 5 * (1 - Math.max(0, run.coreHp) / run.coreMax); phases += st.phase || 0;   // in old hearts (20% each)
  }
  rows.push({ boss, floor: floor + 1, win: Math.round(100 * wins / N) + '%', time: wins ? Math.round(t / wins) + 's' : '-', hearts: (hearts / N).toFixed(1), phase: (phases / N).toFixed(1), machine: BOSSES[boss].machine ? 'yes' : '' });
}
console.table(rows);
