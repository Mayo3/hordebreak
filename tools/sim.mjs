// Headless balance bot: plays many runs with simple policies and prints where they die.
// Usage: node tools/sim.mjs [runs=100] [floors=6]
import { newRun, newStage, step, STEPS, FLOORS, draftOptions, addItem, roomReward, gainCoins, advanceRoom, autoAim, shopPrice, chooseDoor } from '../src/sim.js';
import { ITEMS, ITEM_BY_ID, RARITY, tagCounts, LOCKED_AT_START } from '../src/items.js';

const RUNS = +process.argv[2] || 100;
const FLOORS_MAX = +process.argv[3] || 6;

function score(run, id) {
  const it = ITEM_BY_ID[id];
  const c = tagCounts(run.items);
  let v = { common: 1, uncommon: 2, rare: 3 }[it.rarity];
  for (const t of it.tags) v += (c[t] || 0) * 2.5;
  if (id === 'glass' && run.coreHp < 8) v -= 4;
  return v;
}
function choose(run, opts, policy) {
  if (policy === 'none' || !opts.length) return null;
  if (policy === 'random') return opts[Math.floor(Math.random() * opts.length)];
  return opts.slice().sort((a, b) => score(run, b) - score(run, a))[0];
}

function playRun(policy, seed, pool) {
  const run = newRun(seed, { floorsMax: FLOORS_MAX, pool });
  for (;;) {
    // bot door choice: treasure > shop (with coins) > battle > elite > puzzle
    const pref = (d) => ({ treasure: 5, shop: run.coins > 50 ? 4 : 1, battle: 3, elite: 2, puzzle: 0, boss: 9 })[d.type];
    const best = run.doors.reduce((b, d, i) => (pref(d) > pref(run.doors[b]) ? i : b), 0);
    const type = chooseDoor(run, best).type;
    if (type === 'shop') {
      if (policy !== 'none') {
        run.healBought = 0;
        if (run.coreHp < run.coreMax * 0.6 && run.coins >= shopPrice(run, 'heal')) { run.coins -= shopPrice(run, 'heal'); run.healBought++; run.coreHp = Math.min(run.coreMax, run.coreHp + 5); }
        for (const id of draftOptions(run, 'shop', 3).sort((a, b) => score(run, b) - score(run, a))) {
          const p = shopPrice(run, id);
          if (run.coins >= p) { run.coins -= p; addItem(run, id); }
        }
      }
    } else if (type === 'treasure') {
      const pick = choose(run, draftOptions(run, 'treasure'), policy);
      if (pick) addItem(run, pick);
    } else if (type === 'puzzle') {
      // the bot skips puzzle logic: count it as solved half the time
    } else {
      let st = newStage(run);
      // like a player using the preview: move the strongest column under the fort
      if (policy !== 'none') {
        const col = [140, 270, 400].reduce((b, x, i) => (Math.abs(x - st.fort.x) < Math.abs([140, 270, 400][b] - st.fort.x) ? i : b), 1);
        if (col !== 1) { for (const row of [0, 1, 2]) { const a = row * 3 + 1, b = row * 3 + col; [run.board[a], run.board[b]] = [run.board[b], run.board[a]]; } st = newStage(run); }
      }
      const input = { aimX: 270, firing: true, surge: false };
      while (!st.result && st.t < 150) {
        input.aimX = autoAim(st);
        input.surge = st.enemies.length > 12 || !!st.def.boss;
        step(st, 1 / 60, input);
        st.events.length = 0;
      }
      if (st.result !== 'win') return { at: run.floor * STEPS + run.room, items: run.items.length, where: `${run.floor + 1}-${type}${st.def.boss ? ':' + st.def.boss : ''}${st.result ? '' : '(timeout)'}` };
      gainCoins(run, roomReward(run));
      if (type === 'boss') {
        run.coreHp = Math.min(run.coreMax, run.coreHp + 3);
        const pick = choose(run, draftOptions(run, 'boss'), policy);
        if (pick) addItem(run, pick);
      }
    }
    if (advanceRoom(run)) return { at: FLOORS_MAX * STEPS, won: true, items: run.items.length };
  }
}

const startPool = ITEMS.map((i) => i.id).filter((id) => !LOCKED_AT_START.includes(id));
const fullPool = ITEMS.map((i) => i.id);
for (const [label, pool] of [['start pool', startPool], ['full pool', fullPool]]) {
  console.log(`--- ${label} (${pool.length} items), ${FLOORS_MAX} floors, ${RUNS} runs ---`);
  for (const policy of ['none', 'random', 'synergy']) {
    const floorDeaths = new Array(FLOORS_MAX).fill(0);
    let wins = 0, bossDeaths = 0, items = 0; const where = {};
    const t0 = Date.now();
    for (let i = 0; i < RUNS; i++) {
      const r = playRun(policy, 5000 + i, pool);
      items += r.items;
      if (r.won) { wins++; continue; }
      floorDeaths[Math.floor(r.at / STEPS)]++;
      where[r.where] = (where[r.where] || 0) + 1;
      if (r.at % STEPS === STEPS - 1) bossDeaths++;
    }
    console.log(`${policy.padEnd(8)} wins ${(wins / RUNS * 100).toFixed(0).padStart(3)}%  deaths by floor [${floorDeaths.join(' ')}]  at bosses ${bossDeaths}  avg items ${(items / RUNS).toFixed(1)}  ${((Date.now() - t0) / RUNS).toFixed(0)}ms/run`);
    if (process.env.WHERE) console.log('   ', Object.entries(where).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(' · '));
  }
}
