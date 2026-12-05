// Game simulation. No DOM: the browser and the Node balance bot both run it.
import { ITEMS, ITEM_BY_ID, RARITY, computeStats, tagCounts, activeSets, activeSynergies , itemQuality, itemAllowed, wardUseful } from './items.js';

const activeCharge = (run) => (ITEM_BY_ID[run.active] ? ITEM_BY_ID[run.active].charge : 48);

export const W = 540, H = 960;
export const LANE_L = 26, LANE_R = 514;
export const FORT_Y = 168;      // bottom edge of the fort: soldiers that reach it hit it
// Block rooms have no fort: their bouncy ceiling sits higher, right under the top bar, so the field is taller
// (the strip of scenery that used to show above it was dead space). Boss rooms keep FORT_Y: the machine fills it.
export const CEIL_Y = 68;
export const topY = (st) => (st.noFort ? CEIL_Y : FORT_Y);
export const CANNON_Y = 856;
// rooms: the cannon fires all the time and the block field creeps down; a block at the line hurts you by its number
export const DANGER_Y = 612;     // a block that reaches this line hurts you by the number on it
export const PIVOT_Y = CANNON_Y + 4;  // the barrel turns around this point (shots, aim line and the sprite all use it)
export const TURN_STEP = 22;     // how far blocks move down after each volley
export const ROW_H = 50;         // vertical spacing of block rows
export const CREEP = 4.55;   /* (4.2 with 46-px rows: rows still come at the same pace) */        // how fast the block field creeps down (px per second)
const INTENT_EVERY = 7;          // seconds between boss moves
export const LEAK_Y = 902;      // enemies past this line hurt the Core
export const ICE_Y = 700;       // Ice Wall line

// ---------------- seeds ----------------
export function makeRng(seed, state) {
  let a = state !== undefined ? state : seed >>> 0;
  const f = () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.state = () => a;
  return f;
}
export function hashStr(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}
const ALPH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function seedToStr(n) {
  let s = '';
  n = n >>> 0;
  for (let i = 0; i < 7; i++) { s = ALPH[n % 32] + s; n = Math.floor(n / 32); }
  return s.slice(0, 4) + '-' + s.slice(4);
}
export function strToSeed(str) {
  const clean = String(str).toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (clean.length === 7 && [...clean].every((c) => ALPH.includes(c))) {
    let n = 0;
    for (const c of clean) n = n * 32 + ALPH.indexOf(c);
    return n >>> 0;
  }
  return hashStr(clean || 'empty');
}
export function dailySeed(date = new Date()) {
  const d = date.toISOString().slice(0, 10);
  return hashStr('hordebreak-daily-' + d); // old name kept so daily seeds don't change
}
export const randomSeed = () => (Math.random() * 2 ** 32) >>> 0;

// ---------------- world ----------------
export const FLOORS = [
  { name: 'Meadow Outpost', theme: 0, bosses: ['gatekeeper', 'broodmother', 'twins'] },
  { name: 'Ember Canyon', theme: 1, bosses: ['warden', 'pyre', 'broodmother'] },
  { name: 'Frost Keep', theme: 2, bosses: ['frostking', 'stormidol', 'warden'] },
  { name: 'Storm Spire', theme: 3, bosses: ['shade', 'colossus', 'stormidol'] },
  { name: 'Iron Citadel', theme: 4, bosses: ['siege', 'hive', 'colossus'] },
  { name: 'The Heart', theme: 5, bosses: ['heart'] },
];
// Each floor comes in three versions (the first is the FLOORS entry): another theme and name, so runs do not all
// look alike. Difficulty, blocks and bosses stay with the floor's number. A run picks one per floor from its seed,
// never the same theme on two floors in a row (run.floorPick; old saves without it play the first version).
export const FLOOR_VARIANTS = [
  [{ name: 'Snowy Pass', theme: 2 }, { name: 'Thunder Hills', theme: 3 }],
  [{ name: 'Overgrown Ruins', theme: 0 }, { name: 'Rusted Yard', theme: 4 }],
  [{ name: 'Ash Fields', theme: 1 }, { name: 'Cloud Bridge', theme: 3 }],
  [{ name: 'Glacier Halls', theme: 2 }, { name: 'The Foundry', theme: 4 }],
  [{ name: 'Magma Forge', theme: 1 }, { name: 'Flesh Pits', theme: 5 }],
  [{ name: 'Eye of the Storm', theme: 3 }, { name: 'Engine Core', theme: 4 }],
];
export function floorOf(run, i = run.floor) {
  const k = run && run.floorPick ? run.floorPick[i] || 0 : 0;
  return k ? { ...FLOORS[i], ...FLOOR_VARIANTS[i][k - 1] } : FLOORS[i];
}
function pickFloors(seed) {
  // every combination without the same theme on two floors in a row, then one at random (uniform)
  if (!pickFloors.all) {
    pickFloors.all = [];
    for (let n = 0; n < 3 ** FLOORS.length; n++) {
      const pick = FLOORS.map((_, i) => Math.floor(n / 3 ** i) % 3), used = pick.map((k, i) => (k ? FLOOR_VARIANTS[i][k - 1].theme : FLOORS[i].theme));
      if (used.every((t, i) => i === 0 || t !== used[i - 1])) pickFloors.all.push(pick);
    }
  }
  const R = makeRng(seed ^ 0x51f7a3c1);
  return pickFloors.all[Math.floor(R() * pickFloors.all.length)].slice();
}
// A floor is 6 steps. Step 1 is a battle, step 6 the boss; in between you choose a door.
export const STEPS = 6;
export const COMBAT = ['battle', 'elite', 'boss'];
export const REWARDS = {
  coins: 'Coins', key: 'Key', shard: 'Stat Shard', clover: 'Clover', item: 'Item', rune: 'Rune',
};

// Every elite room carries one twist, shown on its door.
export const ELITE_MODS = {
  armoured:  { name: 'Armoured', desc: 'Half the blocks are armoured', kind: 'armor', p: 0.5 },
  shielded:  { name: 'Shielded', desc: 'Many blocks shrug off hits from below', kind: 'shielded', p: 0.4 },
  splitting: { name: 'Splitting', desc: 'Many blocks split in two', kind: 'splitter', p: 0.35 },
  swift:     { name: 'Swift', desc: 'Blocks creep 30% faster', creep: 1.3 },
  mending:   { name: 'Mending', desc: 'Blocks heal when left alone', regen: true },
};
const ELITE_KEYS = Object.keys(ELITE_MODS);

// The doors on offer for the current step (seeded, so a seed always shows the same doors).
// Shops, treasure rooms, puzzles and locked vaults are side rooms: visiting one doesn't use up a step.
export const SIDE_ROOMS = ['shop', 'treasure', 'puzzle', 'locked'];

// Curses make later floors harder (seeded per run).
export const CURSES = {
  darkness: { name: 'Curse of Darkness', desc: 'You only see near your balls and the cannon.' },
  maze: { name: 'Curse of the Maze', desc: 'Every room has extra obstacles.' },
  haste: { name: 'Curse of Haste', desc: 'Blocks creep down 25% faster.' },
  blind: { name: 'Curse of the Blind', desc: "You can't see what is behind the doors." },
};
function rollCurses(seed) {
  const R = makeRng(seed ^ 0x5bd1e995), keys = Object.keys(CURSES);
  return FLOORS.map((_, f) => {
    const n = f === 0 ? 0 : f === 1 ? (R() < 0.4 ? 1 : 0) : f === 2 ? (R() < 0.7 ? 1 : 0) : f === 3 ? 1 : (R() < 0.5 ? 2 : 1);
    const pool = keys.slice().sort(() => R() - 0.5);
    return pool.slice(0, n);
  });
}
// the floor's curses minus the ones your items ward off
export const rawFloorCurses = () => [];   // curses were removed (runs saved with some ignore them)
export const floorCurses = (run) => rawFloorCurses(run).filter((c) => !(run.stats && (run.stats.wardAll || (run.stats.wardCurses || []).includes(c))));

export const CROSS_STEP = 3;   // room index (0-based) where the crossroads appears

// The floor's map: when a floor starts, every step's doors are rolled at once (so the whole floor can be shown and
// planned, Slay the Spire style). Each step has two or three fights (battle / elite) and now and then extra side
// doors: a shop, a treasure room or a key vault. Side rooms don't use up a step; visiting one takes it off that step.
// A kind already placed earlier on the floor turns up much less often.
export const SIDE_CHANCE = { shop: [0.3, 0.1], treasure: [0.25, 0.08] };   // [first on this floor, again]
export function makeFloorMap(run) {
  const R = makeRng(hashStr(`${run.seed}:${run.floor}:floormap`));
  const battleReward = () => (R() < 0.8 ? 'coins' : 'key');
  const placed = { shop: 0, treasure: 0, locked: 0, elite: 0 }, steps = [];
  for (let room = 0; room < STEPS; room++) {
    const side = [];
    const roll = (type) => { const [a, b] = SIDE_CHANCE[type]; if (R() < (placed[type] ? b : a) * (ascOn(run, 9) ? 0.6 : 1)) { side.push({ type, reward: type === 'treasure' ? 'item' : null }); placed[type]++; } };
    if (room >= STEPS - 1) { if (R() < 0.4) side.push({ type: 'shop', reward: null }); steps.push([{ type: 'boss', reward: 'item' }, ...side]); continue; }
    if (room === 0) { steps.push([{ type: 'battle', reward: battleReward() }]); continue; }
    const w = { battle: 40, elite: room >= 2 && placed.elite < 2 ? (ascOn(run, 5) ? 40 : 20) : 0 };
    const n = 2 + (R() < 0.35 ? 1 : 0), doors = [];
    for (let guard = 0; doors.length < n && guard < 40; guard++) {
      let tot = 0; for (const k in w) tot += w[k];
      let r = R() * tot, type = 'battle';
      for (const k in w) { r -= w[k]; if (r <= 0) { type = k; break; } }
      let reward = type === 'battle' ? battleReward() : null, mod = null;
      if (type === 'elite') { reward = 'item'; mod = ELITE_KEYS[Math.floor(R() * ELITE_KEYS.length)]; }
      if (doors.some((d) => d.type === type && (type !== 'battle' || d.reward === reward))) continue;
      if (type === 'elite') placed.elite++;
      doors.push(mod ? { type, reward, mod } : { type, reward });
    }
    if (!doors.some((d) => d.type === 'battle' || d.type === 'elite')) doors[doors.length - 1] = { type: 'battle', reward: battleReward() };
    roll('shop'); roll('treasure');
    if (!placed.locked && R() < 0.16) { side.push({ type: 'locked', reward: 'item' }); placed.locked++; }
    const extra = side.slice(0, 2);
    steps.push([...doors.slice(0, Math.max(2, 4 - extra.length)), ...extra]);   // at most 4 doors (a 2 x 2 grid)
  }
  return steps;
}
export function floorMap(run) {
  if (!run.floorMap || run.floorMap.floor !== run.floor || run.floorMap.seed !== run.seed) run.floorMap = { floor: run.floor, seed: run.seed, steps: makeFloorMap(run) };
  return run.floorMap.steps;
}
export function makeDoors(run) {
  const here = run.stepUsed || [], used = run.floorUsed || {};
  const doors = floorMap(run)[Math.min(run.room, STEPS - 1)].filter((d) => !here.includes(d.type) && !(d.type === 'locked' && used.locked));
  return doors.map((d) => ({ ...d }));
}

export function chooseDoor(run, i) {
  run.cur = run.doors[i] || run.doors[0];
  run.floorUsed = run.floorUsed || {};
  if (run.cur.type === 'shop' || run.cur.type === 'treasure' || run.cur.type === 'locked' || run.cur.type === 'elite') run.floorUsed[run.cur.type] = true;
  if (run.cur.type === 'locked') run.keys = Math.max(0, (run.keys || 0) - 1);
  if (run.cur.type === 'puzzle') run.floorUsed.puzzle = (run.floorUsed.puzzle || 0) + 1;
  if (SIDE_ROOMS.includes(run.cur.type)) run.stepUsed = [...(run.stepUsed || []), run.cur.type];
  return run.cur;
}

// Bosses change behaviour at 66% and 33% HP. Each phase replaces the attack list;
// `enter` effects fire once when the phase starts.
export const BOSSES = {
  // A siege gatehouse on wheels. Its hull shrugs off half of every hit; the core behind the portcullis takes double,
  // but the gate only lifts now and then (or for good once its plank plates are smashed). Its two towers each run
  // one move: break the Launcher and it stops summoning rows, break the Ram and it stops slamming.
  gatekeeper: { name: 'Brakk the Gatekeeper', tip: 'Smash the plank plates first: the towers can only be hurt while the plates are down', phases: [
    { enter: ['mplates'] },
    { at: 0.66, tip: 'Brakk bolts on fresh planks!', enter: ['mplates', 'row'], core: { closed: 5 } },
    { at: 0.33, tip: 'The gate jams half open... Brakk rams harder!', enter: ['mplates', 'row'], core: { open: 3, closed: 4 } },
  ], machine: {
    w: 240, hull: 0.4, hp: 1.35, sway: [0, 0, 0], guard: 'plates',
    core: { mode: 'timer', w: 56, mult: 2.2, open: 2.4, closed: 5.5, cover: 'lift' },
    plates: { n: 3, gap: 34, y: FORT_Y + 22, kind: 'gk_plate', hp: 1.6 },
    parts: [{ kind: 'gk_launcher', dx: -92, y: FORT_Y + 30, r: 26, role: 'pod', intent: 'crates', name: 'Launcher', hp: 4.5 },
      { kind: 'gk_ram', dx: 92, y: FORT_Y + 30, r: 26, role: 'pod', intent: 'ram', name: 'Ram', hp: 4.5 }],
  } },
  // An armoured beetle. Its wing shells part now and then to show the egg sac (the core); eggs circle it and
  // hatch into blocks if left alone. Its jaws run its slam and its heal.
  broodmother: { name: 'Mother Skrell', tip: 'Only her eggs hurt her: break them before they hatch. Breaking a jaw (shells open) stops its move', phases: [
    { enter: ['eggs', 'row'] },
    { at: 0.66, tip: 'The brood stirs: more eggs!', enter: ['eggs', 'row'], core: { closed: 4.5 } },
    { at: 0.33, tip: 'Mother Skrell shrieks!', enter: ['eggs', 'row'], core: { open: 3, closed: 4 } },
  ], machine: {
    w: 250, hull: 0.4, hp: 1.5, sway: [0, 0, 0], guard: 'open', hatch: 8, eggKind: 'bm_egg', every: 5.5, eggWorth: 1 / 13, partWorth: 0,
    core: { mode: 'timer', w: 64, mult: 2.2, open: 2.4, closed: 5.5, cover: 'split' }, art: { slide: 40, coreY: 0.5, glow: '255,160,80', smoke: [-70, 60] },
    parts: [{ kind: 'bm_jaw_l', dx: -70, y: FORT_Y + 30, r: 24, role: 'pod', intent: 'lay', name: 'Left Jaw', hp: 3.5, regrow: 12 },
      { kind: 'bm_jaw_r', dx: 70, y: FORT_Y + 30, r: 24, role: 'pod', intent: 'spit', name: 'Right Jaw', hp: 3.5, regrow: 12 }],
  } },
  // Twin windmill towers on one wagon. Only one door is open at a time and they swap; each twin's banner runs a move.
  twins: { name: 'Kessa & Vex, the Twin Wardens', tip: 'Break both banners within 9 seconds of each other: a lone fallen banner gets back up', phases: [
    { enter: ['row'] },
    { at: 0.66, tip: 'The twins swap faster!', enter: ['row'], core: { swap: 3.2 } },
    { at: 0.33, tip: 'Vex goes wild!', enter: ['row'], core: { swap: 2.4 } },
  ], machine: {
    w: 245, hull: 0.3, hp: 1.7, sway: [0, 0, 0], guard: 'pair', every: 5.5,
    core: { mode: 'alternate', dx: 68, w: 42, mult: 1.9, swap: 4, cover: 'split' }, art: { slide: 30, coreY: 0.73, smoke: [-95, 95] },
    parts: [{ kind: 'tw_kessa', dx: -36, y: FORT_Y + 32, r: 22, role: 'pod', intent: 'shieldwall', name: "Kessa's Banner", hp: 3.2 },
      { kind: 'tw_vex', dx: 36, y: FORT_Y + 32, r: 22, role: 'pod', intent: 'volley', name: "Vex's Banner", hp: 3.2 }],
  } },
  // A furnace tank. The furnace doors part when it vents; its spinning blades fight for it and are rebuilt.
  warden: { name: 'Varrok the Warden', tip: 'Shoot into the furnace while it vents: fill its heat gauge and it overheats. Breaking a blade stops its move', phases: [
    { enter: [] },
    { at: 0.66, tip: 'The blades start spinning!', enter: ['spinner', 'row'], core: { closed: 4.8 } },
    { at: 0.33, tip: 'Varrok overheats!', enter: ['spinner', 'row'], core: { open: 3, closed: 4 } },
  ], machine: {
    w: 250, hull: 0.4, hp: 1.4, sway: [0, 0, 0], guard: 'open', heat: 0.22, partWorth: 0,
    core: { mode: 'timer', w: 70, mult: 2.2, open: 3.5, closed: 5, cover: 'split' }, art: { slide: 32, coreY: 0.64, glow: '255,140,60', smoke: [-80, 80] },
    parts: [{ kind: 'wd_blade', dx: -105, y: FORT_Y + 30, r: 26, role: 'pod', intent: 'blade', name: 'Left Blade', hp: 3.2, regrow: 14 },
      { kind: 'wd_blade', dx: 105, y: FORT_Y + 30, r: 26, role: 'pod', intent: 'lockdown', name: 'Right Blade', hp: 3.2, regrow: 14 }],
  } },
  // A volcano forge. A basalt crust seals its magma heart while any of its three valves holds; they reseal in time.
  pyre: { name: 'Ignar the Pyre Lord', tip: 'Break all three valves at once: only then does the crust crack and it gets hurt. Mind the marked spots', phases: [
    { enter: ['magmaWall', 'row'] },
    { at: 0.66, tip: 'The pyre roars!', enter: ['magmaWall', 'row'] },
    { at: 0.33, tip: 'Firestorm!', enter: ['magmaWall', 'row'], core: { regrow: 11 } },
  ], machine: {
    w: 245, hull: 0.35, hp: 1.6, sway: [0, 0, 0], guard: 'set', every: 5.5,
    core: { mode: 'parts', group: 'valve', w: 64, mult: 2.0, cover: 'fade' }, art: { coreY: 0.2, glow: '255,140,60', smoke: [-50, 50] },
    parts: [-110, 0, 110].map((dx, i) => ({ kind: 'py_valve', dx, y: FORT_Y + (i === 1 ? 40 : 30), r: 22, role: 'valve', name: 'Valve', hp: 3.4, regrow: 10, worth: 0.02 })),
  } },
  // An ice crab. Its ice plates bend shots away; break them all and the frost dome over its heart thaws, until they refreeze.
  frostking: { name: 'Rimeclaw the Frost King', tip: 'Its frost turns straight shots: only shots that bounced first (off a wall, pad or tunnel) can hurt it', phases: [
    { enter: ['iceWall'] },
    { at: 0.66, tip: 'A blizzard howls!', enter: ['iceWall', 'row'] },
    { at: 0.33, tip: 'Rimeclaw freezes solid!', enter: ['row'] },
  ], machine: {
    w: 256, hull: 0.35, hp: 1.35, sway: [0, 0, 0], guard: 'bank',
    core: { mode: 'parts', group: 'ice', w: 66, mult: 2.3, cover: 'fade' }, art: { coreY: 0.62, glow: '160,230,255', smoke: [-90, 90] },
    parts: [...[-54, -18, 18, 54].map((dx) => ({ kind: 'fk_ice', dx, y: FORT_Y + 22, r: 17, shape: 'square', role: 'ice', name: '', hp: 1.8, regrow: 12, worth: 0 })),
      { kind: 'fk_claw', dx: -118, y: FORT_Y + 30, r: 26, role: 'pod', intent: 'icicles', name: 'Left Claw', hp: 4.5 },
      { kind: 'fk_claw', dx: 118, y: FORT_Y + 30, r: 26, role: 'pod', intent: 'blizzard', name: 'Right Claw', hp: 4.5 }],
  } },
  // A floating totem. Its eye opens only while it discharges; its lightning rods charge it faster while they stand.
  stormidol: { name: 'The Storm Idol of Zul', tip: 'Shoot its eye while it is open, and break charged blocks then for big hits. Rods make it open more often', phases: [
    { enter: ['charged'] },
    { at: 0.66, tip: 'The idol opens a black hole!', enter: ['charged', 'hole', 'row'], core: { charge: 7 } },
    { at: 0.33, tip: 'The storm breaks!', enter: ['charged', 'row'], core: { charge: 6, open: 4 } },
  ], machine: {
    w: 150, hull: 0.35, hp: 1.35, sway: [0, 20, 35], guard: 'open', conduct: 1 / 12, partWorth: 0,
    core: { mode: 'charge', w: 70, mult: 2.4, charge: 8, open: 4, cover: 'iris' }, art: { coreY: 0.33, glow: '160,180,255', smoke: [-40, 40] },
    parts: [{ kind: 'si_rod', dx: -110, y: FORT_Y + 28, r: 22, role: 'rod', name: 'Rod', hp: 3, regrow: 15, worth: 0.03 },
      { kind: 'si_rod', dx: 110, y: FORT_Y + 28, r: 22, role: 'rod', name: 'Rod', hp: 3, regrow: 15, worth: 0.03 }],
  } },
  // A haunted lantern tower. It jumps between three spots and leaves ghost copies; only the real one can be hurt.
  shade: { name: 'Nyx the Shade', tip: 'Its wisps flicker in and out: hit them while they are solid, and watch where it jumps', phases: [
    { enter: ['shifters'] },
    { at: 0.66, tip: 'The shadows multiply!', enter: ['shifters', 'row'], core: { jump: 4.5 } },
    { at: 0.33, tip: 'Nyx curses the field!', enter: ['row'], core: { jump: 3.6 } },
  ], machine: {
    w: 110, hull: 0.55, hp: 1.05, guard: 'flicker',
    core: { mode: 'decoy', w: 60, mult: 2, spots: [-140, 0, 140], jump: 6, cover: 'fade' }, art: { coreY: 0.45, glow: '200,160,255', smoke: [-20, 20] },
    parts: [{ kind: 'ny_wisp', dx: -52, y: FORT_Y + 30, r: 18, role: 'pod', intent: 'grab', name: 'Wisp', hp: 3.5 },
      { kind: 'ny_wisp', dx: 52, y: FORT_Y + 30, r: 18, role: 'pod', intent: 'darkness', name: 'Wisp', hp: 3.5 }],
  } },
  // A stone golem torso. Its chest opens only while both fists are broken - and they grow back.
  colossus: { name: 'Ograth the Colossus', tip: 'Only its own boulders hurt it: hit one enough and it flies back. Breaking a fist (right after a move) stops that move', phases: [
    { enter: ['plates'] },
    { at: 0.66, tip: 'Ograth pounds the ground!', enter: ['row'], core: { regrow: 14 } },
    { at: 0.33, tip: 'Ograth goes berserk!', enter: ['row'] },
  ], machine: {
    w: 245, hull: 0.35, hp: 1.35, sway: [0, 0, 0], guard: 'react', partWorth: 0, boulderWorth: 1 / 5,
    core: { mode: 'parts', group: 'arm', w: 70, mult: 2.4, cover: 'split' }, art: { slide: 36, coreY: 0.55, glow: '120,255,200', smoke: [-90, 90] },
    parts: [{ kind: 'co_fist', dx: -128, y: FORT_Y + 34, r: 30, role: 'arm', intent: 'fistslam', name: 'Left Fist', hp: 4, regrow: 16, worth: 0.04 },
      { kind: 'co_fist', dx: 128, y: FORT_Y + 34, r: 30, role: 'arm', intent: 'stomp', name: 'Right Fist', hp: 4, regrow: 16, worth: 0.04 }],
  } },
  // Clockwork. A gear shield spins in front of its mainspring: only the gap lets hits through.
  siege: { name: 'Gearheart the Siege Engine', tip: 'Only the piston on the side of the gear gap can be hurt', phases: [
    { enter: ['row'] },
    { at: 0.66, tip: 'Armour plates deployed!', enter: ['row'], core: { speed: 1.1 } },
    { at: 0.33, tip: 'Overdrive!', enter: ['row'], core: { speed: 1.4 } },
  ], machine: {
    w: 245, hull: 0.3, hp: 1.35, sway: [0, 0, 0], guard: 'gap',
    core: { mode: 'gap', w: 40, mult: 2.4, range: 60, speed: 0.85, cover: 'spin' }, art: { coreY: 0.53, glow: '255,190,90', smoke: [-130, 130], coverFront: true },
    parts: [{ kind: 'sg_piston', dx: -118, y: FORT_Y + 30, r: 26, role: 'pod', intent: 'piston', name: 'Left Piston', hp: 4.5 },
      { kind: 'sg_piston', dx: 118, y: FORT_Y + 30, r: 26, role: 'pod', intent: 'shell', name: 'Right Piston', hp: 4.5 }],
  } },
  // A living hive mound. Its great eye blinks open now and then; brood sacs feed it rows and healing, and grow back.
  hive: { name: 'Queen Murkla of the Hive', tip: 'Its brood sacs swallow balls: overfill one and it bursts, hurting the Queen', phases: [
    { enter: ['wall', 'regen'] },
    { at: 0.66, tip: 'The hive hardens its shell!', enter: ['row', 'regen'], core: { closed: 4.2 } },
    { at: 0.33, tip: 'The Queen rages!', enter: ['wall', 'row', 'regen'], core: { open: 2.6, closed: 3.6 } },
  ], machine: {
    w: 260, hull: 0.4, hp: 0.95, sway: [0, 0, 0], guard: 'swallow', partWorth: 0, overfill: 9, burstWorth: 1 / 8,
    core: { mode: 'timer', w: 64, mult: 2.4, open: 2.4, closed: 4.5, cover: 'iris' }, art: { coreY: 0.6, glow: '255,200,80', smoke: [-80, 80] },
    parts: [{ kind: 'hv_sac', dx: -112, y: FORT_Y + 30, r: 24, role: 'pod', intent: 'swarm', name: 'Brood Sac', hp: 4, regrow: 14 },
      { kind: 'hv_sac', dx: 112, y: FORT_Y + 30, r: 24, role: 'pod', intent: 'honey', name: 'Brood Sac', hp: 4, regrow: 14 }],
  } },
  // The last machine: a vast heart in an iron cage. It can be hurt only on the beat, which quickens as it weakens.
  heart: { name: 'The Heart of the Horde', tip: 'The pumps can only be hurt on the beat', phases: [
    { enter: ['orbit', 'plates'] },
    { at: 0.66, tip: 'The Heart beats faster!', enter: ['orbit2', 'row'], core: { period: 2.0, window: 0.65 } },
    { at: 0.33, tip: 'The Heart bleeds!', enter: ['orbit2', 'row', 'regen'], core: { period: 1.6, window: 0.6 } },
  ], machine: {
    w: 230, hull: 0.4, hp: 1.0, sway: [0, 0, 0], guard: 'open',
    core: { mode: 'pulse', w: 100, mult: 2.4, period: 2.4, window: 0.8, cover: 'fade' }, art: { coreY: 0.55, glow: '255,90,110', smoke: [-110, 110] },
    parts: [{ kind: 'ht_pump', dx: -125, y: FORT_Y + 30, r: 26, role: 'pod', intent: 'heal', name: 'Pump', hp: 5, regrow: 20 },
      { kind: 'ht_pump', dx: 125, y: FORT_Y + 30, r: 26, role: 'pod', intent: 'summon', name: 'Pump', hp: 5, regrow: 20 }],
  } },
};

// Pickups never heal. Their stats last for the whole run. Luck makes them appear more often and better.
export const PICKUPS = {
  coins:  { w: 45, name: 'Coins', desc: 'Coins' },
  key:    { w: 12, name: 'Key', desc: 'Opens a chest' },
  clover: { w: 20, name: 'Clover', desc: '+1 Luck for the run' },
  shard:  { w: 35, name: 'Stat Shard', desc: 'A permanent stat boost' },
};
export const SHARDS = {
  dmg:  { name: 'Damage', add: 0.1, label: '+10% DAMAGE' },
  rate: { name: 'Volley', add: 0.45, label: '+1 BALL PER VOLLEY' },
};

// Level-ups during a room (Vampire Survivors style): broken blocks give XP; a full bar pauses the room for a pick of
// 1 of 3 of these, kept for the rest of the run (run.bonus, applied in recalc).
export const LEVEL_UPS = {
  dmg:   { name: 'Sharpened', desc: '+8% damage', color: '#FF6A4D', give: (run) => { run.bonus.dmg = (run.bonus.dmg || 0) + 0.08; } },
  rate:  { name: 'Rapid Fire', desc: '+8% fire rate', color: '#FFC83D', give: (run) => { run.bonus.rateMul = (run.bonus.rateMul || 0) + 0.08; } },
  spd:   { name: 'Velocity', desc: '+6% ball speed', color: '#7FD8FF', give: (run) => { run.bonus.spd = (run.bonus.spd || 0) + 0.06; } },
  split: { name: 'Fission', desc: '+5% chance for balls to split', color: '#4D8BFF', give: (run) => { run.bonus.split = (run.bonus.split || 0) + 0.05; } },
  fever: { name: 'Hot Blood', desc: 'Fever fills 15% faster', color: '#FF4FA8', give: (run) => { run.bonus.fever = (run.bonus.fever || 0) + 0.15; } },
  heal:  { name: 'Patch Up', desc: 'Heal 15 health', color: '#5CFF9D', give: (run) => { run.coreHp = Math.min(run.coreMax, run.coreHp + 15); } },
  coins: { name: 'Windfall', desc: '+8 coins', color: '#FFD84D', give: (run) => { run.coins += 8; } },
};
export const lvlNeed = (lvl) => Math.round(40 * Math.pow(1.28, lvl));   // 40, 51, 66, 84 ... (early levels were too quick)
export function levelUpOptions(run, R = Math.random) {
  const keys = Object.keys(LEVEL_UPS).filter((k) => k !== 'heal' || run.coreHp < run.coreMax);
  return keys.sort(() => R() - 0.5).slice(0, 3);
}
export function takeLevelUp(run, k) { run.bonus = run.bonus || { dmg: 0, rate: 0, spd: 0 }; LEVEL_UPS[k].give(run); recalc(run); }
function gainXp(st, e) {
  if (st.puzzle || st.demo || e.part || e.egg) return;
  const run = st.run;
  run.lvl = run.lvl || 0;
  run.lvlXp = (run.lvlXp || 0) + (e.maxHp >= blockBaseHp(st.def) * 1.5 ? 3 : 1) * (1 + (run.stats.xpBoost || 0));
  if (run.lvlXp >= lvlNeed(run.lvl)) { run.lvlXp -= lvlNeed(run.lvl); run.lvl++; ev(st, { t: 'levelUp', lvl: run.lvl }); }
}

// item stats + permanent run bonuses (shards)
export function recalc(run) {
  const b = run.bonus || {};
  const s = computeStats(run.items, run.active, run.cannon, b);   // (damage / fire-rate bonuses and their caps are in there)
  s.speed *= 1 + (b.spd || 0);
  s.splitChance += b.split || 0;
  s.feverGain = (s.feverGain || 0) + (b.fever || 0);
  s.timeBonus += 2 * (run.timeCrystals || 0);
  run.stats = s;
  return s;
}

export const ENEMY = {
  grunt:    { hp: 1, sp: 62, r: 9, cost: 1 },
  runner:   { hp: 1, sp: 128, r: 7.5, cost: 1.3 },
  brute:    { hp: 6, sp: 36, r: 16, cost: 6 },
  bomber:   { hp: 2, sp: 54, r: 11, cost: 3 },
  splitter: { hp: 3, sp: 46, r: 12.5, cost: 5.5 },
  warded:   { hp: 3, sp: 50, r: 11.5, cost: 3.5 }, // immune to explosions, zaps and ice
  shield:   { hp: 5, sp: 40, r: 14, cost: 5 },     // takes only 1 damage per hit from the front
  shaman:   { hp: 3, sp: 44, r: 11, cost: 4 },     // heals nearby enemies
  charger:  { hp: 4, sp: 50, r: 13, cost: 4.5 },   // stops, then dashes at the cannon
  summoner: { hp: 5, sp: 38, r: 13, cost: 7 },     // hovers and spawns grunts
  ghost:    { hp: 2, sp: 58, r: 10, cost: 3 },     // flickers: shots pass through while faded
  mortar:   { hp: 4, sp: 40, r: 13, cost: 6 },     // parks and lobs bombs at your soldiers
  block:    { hp: 1, sp: 0, r: 20, cost: 0 },      // a block: never moves, soldiers bounce off it
};

// ---------------- blocks ----------------
// Each floor adds new block types; older ones get tougher. hpMul scales the room's base block HP.
export const BLOCKS = {
  stone:    { name: 'Stone', floor: 0, hpMul: 1, w: 10, tip: '' },
  coin:     { name: 'Coin Block', floor: 0, hpMul: 0.8, w: 1.2, tip: 'Drops coins when destroyed.' },
  key:      { name: 'Key Block', floor: 2, hpMul: 1.5, w: 0.035, tip: 'Drops a key when destroyed.' },
  explosive:{ name: 'Explosive', floor: 1, hpMul: 0.7, w: 1.6, tip: 'Blows up and damages the blocks around it.' },
  magma:    { name: 'Magma', floor: 1, hpMul: 1, w: 1.6, tip: 'Sets balls that touch it on fire. Ice does double damage to it.' },
  ice:      { name: 'Ice', floor: 2, hpMul: 1, w: 1.8, tip: 'Slippery: balls glance off at odd angles. Fire does double damage to it.' },
  armor:    { name: 'Armoured', floor: 2, hpMul: 1.2, w: 1.5, tip: 'Weak hits barely scratch it: hits of 2+ damage, fire and lightning hurt it fully.' },
  shift:    { name: 'Shifting', floor: 3, hpMul: 1, w: 1.4, tip: 'Teleports every few seconds: a pink ring shows where it will land.' },
  charged:  { name: 'Charged', floor: 3, hpMul: 1, w: 1.4, tip: 'Zaps balls that come close.' },
  regrow:   { name: 'Regrowing', floor: 4, hpMul: 1, w: 1.5, tip: 'Heals itself unless you finish it fast.' },
  shielded: { name: 'Shielded', floor: 4, hpMul: 1.1, w: 1.3, tip: 'Hits from below do nothing: hit it from the side or above.' },
  splitter: { name: 'Splitter', floor: 4, hpMul: 1.2, w: 1.3, tip: 'Breaks into two small blocks.' },
  heart:    { name: 'Heart', floor: 5, hpMul: 2, w: 0, tip: 'While it lives, every block slowly heals.' },
  absorber: { name: 'Absorber', floor: 5, hpMul: 1.2, w: 1.2, tip: 'Swallows balls until it is cracked (half damage).' },
  turret:   { name: 'Turret', floor: 0, hpMul: 1.3, w: 0.9, tip: 'Shoots at your cannon: hit the shots with a ball to pop them, or break the turret.' },
  // parts of a boss machine (see BOSSES[..].machine): never in normal rooms
  gk_plate: { name: 'Plank Plate', floor: 99, hpMul: 1, w: 0, tip: '' },
  gk_launcher: { name: 'Launcher', floor: 99, hpMul: 1, w: 0, tip: '' },
  gk_ram:   { name: 'Ram', floor: 99, hpMul: 1, w: 0, tip: '' },
  bm_jaw_l: { name: 'Left Jaw', floor: 99, hpMul: 1, w: 0, tip: '' },
  bm_jaw_r: { name: 'Right Jaw', floor: 99, hpMul: 1, w: 0, tip: '' },
  bm_egg: { name: 'Egg', floor: 99, hpMul: 1, w: 0, tip: '' },
  tw_kessa: { name: 'Banner', floor: 99, hpMul: 1, w: 0, tip: '' },
  tw_vex: { name: 'Banner', floor: 99, hpMul: 1, w: 0, tip: '' },
  wd_blade: { name: 'Blade', floor: 99, hpMul: 1, w: 0, tip: '' },
  py_valve: { name: 'Valve', floor: 99, hpMul: 1, w: 0, tip: '' },
  fk_ice: { name: 'Ice Plate', floor: 99, hpMul: 1, w: 0, tip: '' },
  fk_claw: { name: 'Claw', floor: 99, hpMul: 1, w: 0, tip: '' },
  si_rod: { name: 'Lightning Rod', floor: 99, hpMul: 1, w: 0, tip: '' },
  ny_wisp: { name: 'Wisp', floor: 99, hpMul: 1, w: 0, tip: '' },
  co_fist: { name: 'Fist', floor: 99, hpMul: 1, w: 0, tip: '' },
  sg_piston: { name: 'Piston', floor: 99, hpMul: 1, w: 0, tip: '' },
  hv_sac: { name: 'Brood Sac', floor: 99, hpMul: 1, w: 0, tip: '' },
  ht_pump: { name: 'Pump', floor: 99, hpMul: 1, w: 0, tip: '' },
};
// picture formations, 9 columns x 8 rows (X = block)
export const SHAPES = {
  heart: ['.XX...XX.', 'XXXX.XXXX', 'XXXXXXXXX', 'XXXXXXXXX', '.XXXXXXX.', '..XXXXX..', '...XXX...', '....X....'],
  arrow: ['....X....', '...XXX...', '..XXXXX..', '.XXXXXXX.', 'XXXXXXXXX', '...XXX...', '...XXX...', '...XXX...'],
  star: ['....X....', '...XXX...', 'XXXXXXXXX', '.XXXXXXX.', '..XXXXX..', '..XX.XX..', '.XX...XX.', 'XX.....XX'],
  smiley: ['..XXXXX..', '.X.....X.', 'X.XX.XX.X', 'X.......X', 'X.X...X.X', 'X..XXX..X', '.X.....X.', '..XXXXX..'],
  invader: ['.X.....X.', '..X...X..', '.XXXXXXX.', 'XX.XXX.XX', 'XXXXXXXXX', 'X.XXXXX.X', 'X.X...X.X', '..XX.XX..'],
  skull: ['.XXXXXXX.', 'XXXXXXXXX', 'XX..X..XX', 'XX..X..XX', 'XXXXXXXXX', '.XXX.XXX.', '.X.X.X.X.', '.X.X.X.X.'],
  hourglass: ['XXXXXXXXX', '.XXXXXXX.', '..XXXXX..', '...XXX...', '...XXX...', '..XXXXX..', '.XXXXXXX.', 'XXXXXXXXX'],
  cross: ['...XXX...', '...XXX...', 'XXXXXXXXX', 'XXXXXXXXX', '...XXX...', '...XXX...', '...XXX...', '...XXX...'],
  castle: ['X.X.X.X.X', 'XXXXXXXXX', '.XXXXXXX.', '.X.XXX.X.', '.X.XXX.X.', '.XXXXXXX.', '.XXX.XXX.', '.XX...XX.'],
  waves: ['XX...XX..', '.XX.XXXX.', '..XXX..XX', '.........', 'XX...XX..', '.XX.XXXX.', '..XXX..XX', '.........'],
};
export const BLOCK_PATTERNS = ['rows', 'pyramid', 'checker', 'fortress', 'ring', 'columns', 'diamond', 'zigzag', ...Object.keys(SHAPES), ...Object.keys(SHAPES)];
// the block grid: 9 columns, up to 8 rows (big enough to read on a phone)
const BCOLS = 9, BCELL = 52, BX0 = W / 2 - (BCOLS - 1) * BCELL / 2, BY0 = 230, BROWS = 8;
// the first block row: one row higher in block rooms (taller field), where it always was in boss rooms
const FIELD_Y0 = BY0 - ROW_H;
const by0 = (st) => (st.noFort ? FIELD_Y0 : BY0);
export const BLOCK_R = 23;

function blockCells(name, L) {
  const cells = [], M = (BCOLS - 1) / 2, last = BCOLS - 1;
  const add = (c, r) => { if (c >= 0 && c < BCOLS && r >= 0 && r < BROWS) cells.push([c, r]); };
  if (SHAPES[name]) { SHAPES[name].forEach((row, r) => [...row].forEach((ch, c) => { if (ch === 'X') add(c, r); })); return cells; }
  if (name === 'rows') { for (const r of [0, 1, 3, 4, 6, 7]) for (let c = 0; c < BCOLS; c++) if (L() > 0.18) add(c, r); }
  else if (name === 'pyramid') { for (let r = 0; r < 7; r++) for (let c = M - (6 - r); c <= M + (6 - r); c++) add(c, r); }
  else if (name === 'checker') { for (let r = 0; r < 8; r++) for (let c = 0; c < BCOLS; c++) if ((r + c) % 2 === 0) add(c, r); }
  else if (name === 'fortress') { for (let r = 0; r < 7; r++) for (let c = 1; c < last; c++) if (r === 0 || r === 6 || c === 1 || c === last - 1 || (r >= 2 && r <= 4 && c >= M - 1 && c <= M + 1)) add(c, r); }
  else if (name === 'ring') { for (let r = 0; r < 8; r++) for (let c = 0; c < BCOLS; c++) { const d = Math.hypot(c - M, (r - 3.5) * 1.1); if (d > 1.9 && d < 3.9) add(c, r); } add(M, 3); add(M, 4); }
  else if (name === 'columns') { for (const c of [0, 1, M - 1, M, M + 1, last - 1, last]) for (let r = 0; r < 8; r++) if (L() > 0.15) add(c, r); }
  else if (name === 'diamond') { for (let r = 0; r < 8; r++) for (let c = 0; c < BCOLS; c++) if (Math.abs(c - M) + Math.abs(r - 3.5) <= 4.5) add(c, r); }
  else { for (let r = 0; r < 8; r++) { const off = r % 2 ? 0 : BCOLS - 6; for (let c = off; c < off + 6; c++) add(c, r); } }
  return cells;
}

// tuned to volley damage: about x1.6 per floor, a little more each room, elites tougher
export const HP_GROWTH = 2.25;   // was 2: mid floors (2-5) were trivial for a good build
// Ascension (unlocked by winning; picked before a run): each level adds one rule on top of the ones before.
export const ASCENSION = [
  'Blocks +15% health', 'Blocks creep 10% faster', 'Bosses fight in their Extreme form', 'Shop prices +25%', 'Twice as many elite doors',
  'Start with 20 less max health', 'Blocks +15% more health', 'Bosses act 15% more often', 'Fewer shops and treasure rooms', 'The Fever bar needs 25% more hits',
];
export const ascOn = (x, n) => ((x && x.asc) || 0) >= n;   // x: a run or a room def
export function blockBaseHp(def) {
  return (1 + (ascOn(def, 1) ? 0.15 : 0) + (ascOn(def, 7) ? 0.15 : 0)) * 8.4 * (1.1 + 0.18 * def.floor) * Math.pow(HP_GROWTH, def.floor) * (def.floor >= 4 ? Math.pow(1.2, def.floor - 3) : 1) * (1 + 0.07 * def.room) * (def.type === 'elite' ? (def.floor === 0 ? 1.25 : 1.45) : 1);
}
// every floor has a signature: its own kind of block shows up much more often (even before its usual floor)
export const SIGNATURE = [
  { kinds: [], name: 'Warm-up', desc: 'Plain stone and coin blocks.' },
  { kinds: ['magma', 'explosive'], name: 'Fire floor', desc: 'Magma blocks set your balls alight; explosive blocks blow up their neighbours.' },
  { kinds: ['ice'], name: 'Ice floor', desc: 'Ice blocks everywhere: balls glance off them at odd angles.' },
  { kinds: ['charged', 'shift'], name: 'Storm floor', desc: 'Charged blocks zap nearby balls; shifting blocks teleport.' },
  { kinds: ['armor', 'shielded'], name: 'Iron floor', desc: 'Armoured blocks shrug off weak hits; shielded ones ignore hits from below.' },
  { kinds: ['regrow', 'splitter', 'absorber'], name: 'Living floor', desc: 'Blocks regrow, split in two, or swallow balls.' },
];
// ---- health ----
// You have health instead of hearts: 100 on floor 1, and max health grows floor by floor at the same rate as block HP
// (run.lifeMax0 is max health in floor-1 terms; items change that). A block that reaches the line hurts you by the
// number on it. Anything that used to be "1 heart" is now 20% of your max health.
export const LIFE_BASE = 100;
export function lifeScale(floor) { const hp = (f) => blockBaseHp({ floor: f, room: 2, type: 'battle' }); return hp(floor) / hp(0); }
export function refreshLife(run, fill = true) {
  if (run.lifeMax0 === undefined) {   // a run saved with hearts: 1 heart = 20 health
    const sc = lifeScale(run.floor);
    run.lifeMax0 = (run.coreMax || 5) * 20; run.coreMax = Math.round(run.lifeMax0 * sc); run.coreHp = Math.round((run.coreHp || 0) * 20 * sc); run.lifeScale = sc;
    return;
  }
  // max health no longer grows by floor (only items change it); what hurts you is scaled down instead (dmgOf)
  const sc = lifeScale(run.floor), max = Math.round(run.lifeMax0);
  if (fill) run.coreHp += Math.max(0, max - run.coreMax);
  run.coreMax = max; run.coreHp = Math.min(run.coreHp, max); run.lifeScale = sc;
}
// damage to your health from something with block-sized numbers (n): in floor-1 terms, so 100 health lasts as long on every floor
export const dmgOf = (run, n) => Math.max(1, Math.round((n / (run.lifeScale || 1)) * ((run.stats && run.stats.hurtMul) || 1)));
export const heartOf = (run) => Math.max(1, Math.round(run.coreMax * 0.2));   // what one old heart is worth now
export const lowLife = (run) => run.coreHp <= run.coreMax * 0.2;
export function healLife(run, frac = 0.2) { run.coreHp = Math.min(run.coreMax, run.coreHp + Math.max(1, Math.round(run.coreMax * frac))); }

function pickBlockKind(st, L) {
  const f = st.def.floor, sig = (SIGNATURE[f] || SIGNATURE[0]).kinds;
  const early = f === 0 && st.def.room < 2;   // the first two rooms: nothing that shoots back yet
  const kinds = Object.entries(BLOCKS).filter(([k, b]) => (b.floor <= f || sig.includes(k)) && (b.w > 0) && !(early && k === 'turret'));
  const wOf = (k, b) => b.w * (b.floor === f && f > 0 ? 1.6 : 1) * (k === 'stone' ? Math.max(0.3, 1 - 0.14 * f) : 1) * (sig.includes(k) ? 3.5 : 1);
  let tot = 0; for (const [k, b] of kinds) tot += wOf(k, b);
  let roll = L() * tot;
  for (const [k, b] of kinds) { roll -= wOf(k, b); if (roll <= 0) return k; }
  return 'stone';
}
// Block outlines. Balls bounce off the real outline, so shapes play differently:
// squares bounce straight, circles deflect smoothly, diamonds and triangles throw balls sideways.
// base outlines (clockwise on screen); blocks can be turned to any of a few angles
const regular = (n, r) => [...Array(n)].map((_, i) => [r * Math.cos(-Math.PI / 2 + i * 2 * Math.PI / n), r * Math.sin(-Math.PI / 2 + i * 2 * Math.PI / n)]);
export const SHAPE_POLY = {
  square: [[-1, -1], [1, -1], [1, 1], [-1, 1]],
  tri: [[0, -1.25], [1.18, 0.82], [-1.18, 0.82]],
  hex: regular(6, 1.15),
  pent: regular(5, 1.2),
  rhombus: [[0, -1.35], [0.85, 0], [0, 1.35], [-0.85, 0]],   // tall and thin: throws balls sideways
};
// a shape looks the same again after this many degrees (the art has one picture per turn below it)
export const SHAPE_PERIOD = { square: 90, tri: 120, hex: 60, pent: 72, rhombus: 180 };
export const BLOCK_SHAPES = ['square', 'tri', 'hex', 'pent', 'rhombus', 'circle'];
export function shapeVerts(shape, rot, r) {
  const a = (rot || 0) * Math.PI / 180, c = Math.cos(a), sn = Math.sin(a);
  return SHAPE_POLY[shape].map(([x, y]) => [(x * c - y * sn) * r, (x * sn + y * c) * r]);
}
function pickShape(R) {
  const q = R();
  if (q < 0.32) return { shape: 'square', rot: R() < 0.5 ? 0 : 22.5 * Math.floor(R() * 4) };   // 45 = a diamond
  if (q < 0.46) return { shape: 'circle', rot: 0 };
  if (q < 0.66) return { shape: 'tri', rot: 30 * Math.floor(R() * 4) };                         // 60 = pointing down
  if (q < 0.8) return { shape: 'hex', rot: 30 * Math.floor(R() * 2) };
  if (q < 0.9) return { shape: 'pent', rot: 36 * Math.floor(R() * 2) };                         // 36 = pointing down
  return { shape: 'rhombus', rot: 45 * Math.floor(R() * 4) };
}
// closest point of a block's outline to (px, py): { nx, ny, cx, cy, d } with the normal pointing out to the point
export function blockContact(e, px, py) {
  const sh = e.shape || 'circle', r = e.r;
  if (sh === 'circle') {
    const dx = px - e.x, dy = py - e.y, d = Math.hypot(dx, dy) || 1;
    return { nx: dx / d, ny: dy / d, cx: e.x + dx / d * r, cy: e.y + dy / d * r, d: d - r };
  }
  const P = e.poly || (e.poly = shapeVerts(sh, e.rot, r));
  const lx = px - e.x, ly = py - e.y;
  let best = null, inside = true;
  for (let i = 0; i < P.length; i++) {
    const ax = P[i][0], ay = P[i][1], bx = P[(i + 1) % P.length][0], by = P[(i + 1) % P.length][1];
    const ex = bx - ax, ey = by - ay, len2 = ex * ex + ey * ey;
    const t = Math.max(0, Math.min(1, ((lx - ax) * ex + (ly - ay) * ey) / len2));
    const qx = ax + ex * t, qy = ay + ey * t, d = Math.hypot(lx - qx, ly - qy);
    // outward normal of this edge (vertices go clockwise on screen)
    const el = Math.sqrt(len2), onx = ey / el, ony = -ex / el;
    if ((lx - ax) * onx + (ly - ay) * ony > 0) inside = false;
    if (!best || d < best.d) best = { d, qx, qy, onx, ony };
  }
  if (inside) return { nx: best.onx, ny: best.ony, cx: e.x + best.qx, cy: e.y + best.qy, d: -best.d };
  const d = best.d || 1;
  return { nx: (lx - best.qx) / d, ny: (ly - best.qy) / d, cx: e.x + best.qx, cy: e.y + best.qy, d: best.d };
}
export function mkBlock(st, kind, x, y, hp, extra = {}) {
  const e = mkEnemy(st, 'block', x, y);
  // an elite's twist turns some plain blocks into its kind
  const em = st.def.mod && ELITE_MODS[st.def.mod];
  if (em && em.kind && !['coin', 'key', 'heart', em.kind].includes(kind) && !extra.fixed && st.R() < em.p) { hp *= BLOCKS[em.kind].hpMul / BLOCKS[kind].hpMul; kind = em.kind; }
  e.block = kind; e.hp = e.maxHp = Math.max(1, Math.round(hp)); e.r = extra.r || BLOCK_R; e.bx = x; e.by = y;
  if (st.dropIn) e.dropT = st.t;
  Object.assign(e, extra);
  if (!e.shape) { const p = e.orbit || e.small || e.block === 'heart' ? { shape: 'circle', rot: 0 } : pickShape(st.L || st.R); e.shape = p.shape; e.rot = p.rot; }
  if (e.shape === 'diamond') { e.shape = 'square'; e.rot = 45; } else if (e.shape === 'triUp') { e.shape = 'tri'; e.rot = 0; } else if (e.shape === 'triDown') { e.shape = 'tri'; e.rot = 60; }
  e.poly = e.shape === 'circle' ? null : shapeVerts(e.shape, e.rot, e.r);
  e.br = e.shape === 'circle' ? e.r : Math.max(...e.poly.map(([px, py]) => Math.hypot(px, py)));
  return e;
}
function makeBlockField(st) {
  const L = st.L, def = st.def, s = st.run.stats;
  const pat = BLOCK_PATTERNS[Math.floor(L() * BLOCK_PATTERNS.length)];
  let cells = blockCells(pat, L);
  const tutorial = def.floor === 0 && def.room === 0;
  const want = tutorial ? 18 : Math.min(60, 26 + 4 * def.floor + def.room + (def.type === 'elite' ? 5 : 0) + (def.curses.includes('maze') ? 4 : 0));
  // picture shapes stay whole: a big shape gets a little less HP per block instead
  const shapeHp = SHAPES[pat] ? Math.max(0.55, Math.min(1, want / cells.length)) : 1;
  if (!SHAPES[pat]) while (cells.length > want) cells.splice(Math.floor(L() * cells.length), 1);
  const base = blockBaseHp(def) * (s.crack || 1) * (tutorial ? 0.6 : def.floor === 0 ? 0.85 : 1) * shapeHp;
  st.blockPattern = pat;
  let heart = def.floor >= 5 && L() < 0.6;
  cells = cells.filter(([, r]) => r <= 7);
  // The room starts with only the formation's bottom START_ROWS rows, in the top rows of the field, so
  // nothing starts close to the red line; the rest of the picture slides in from the top, a row each
  // time the field creeps down one (before any random rows). See spawnRow.
  const rMax = Math.max(0, ...cells.map(([, r]) => r)), first = Math.max(0, rMax - START_ROWS + 1);
  const queued = new Map();
  // every room past the first two holds a few turrets, so there is always something shooting back
  let turrets = tutorial || (def.floor === 0 && def.room < 2) ? 0 : Math.min(3, 1 + Math.floor(def.floor / 2)) + (def.type === 'elite' ? 1 : 0);
  let placeable = cells.filter(([, r]) => r >= first).length;
  for (const [c, r] of cells) {
    let kind = pickBlockKind(st, L);
    if (heart) { kind = 'heart'; heart = false; }
    if (r >= first) { if (turrets > 0 && kind !== 'heart' && kind !== 'turret' && L() < turrets / placeable) kind = 'turret'; if (kind === 'turret') turrets--; placeable--; }
    const depth = rMax - r, hp = base * BLOCKS[kind].hpMul * (0.85 + L() * 0.3) * Math.min(1.6, 1 + 0.12 * depth), jx = (L() - 0.5) * 4, jy = (L() - 0.5) * 4;
    if (r < first) { if (!queued.has(r)) queued.set(r, []); queued.get(r).push({ c, kind, hp, jx, extra: maybeStack(st, L, base) }); continue; }
    const x = BX0 + c * BCELL, y = by0(st) + (r - first) * ROW_H;
    if (blockedByObstacle(st, x, y) || !fitsLane(st, x, y, BLOCK_R * 1.42)) continue;
    mkBlock(st, kind, x + jx, y + jy, hp, maybeStack(st, L, base));
  }
  st.queuedRows = [...queued.keys()].sort((a, b) => b - a).map((r) => queued.get(r));   // nearest row first
  st.rowsLeft = (st.rowsLeft || 0) + st.queuedRows.length;
  st.blocksTotal = st.enemies.length;
}
const START_ROWS = 4;
// Stacked blocks: some blocks sit on top of another one, which is left behind when the top one breaks.
// None in the very first room; more on deeper floors.
function maybeStack(st, rnd, hp) {
  const f = st.def.floor;
  if (f === 0 && st.def.room === 0) return {};
  if (rnd() >= Math.min(0.25, 0.08 + 0.035 * f)) return {};
  const kind = pickBlockKind(st, rnd);
  return { stack: { kind: kind === 'key' ? 'stone' : kind, hp: hp * 0.7 * BLOCKS[kind].hpMul } };
}
const blockedByObstacle = (st, x, y) => st.obstacles.some((o) => Math.hypot(o.x - x, o.y - y) < (o.w ? Math.max(o.w, o.h) / 2 : o.r || 20) + 26);
export function roomTime(def, s) {
  let t = def.type === 'boss' ? 85 + 6 * def.floor : def.type === 'elite' ? 46 + 4 * def.floor : 36 + 3 * def.floor;
  if (def.floor === 0 && def.room <= 1) t += 6;
  t += (s.timeBonus || 0);
  t *= (s.timeMult || 1);
  if (def.curses.includes('haste')) t *= 0.85;
  return Math.round(t);
}

// ---------------- run ----------------
export function newRun(seed = randomSeed(), opts = {}) {
  return startRunDoors(createRun(seed, opts));
}
function createRun(seed, opts) {
  const pool = opts.pool || ITEMS.map((i) => i.id);
  const bossR = makeRng(seed ^ 0x9e3779b9);
  const floorsMax = Math.min(FLOORS.length, opts.floorsMax || 3);
  return {
    seed, rand: makeRng(seed), floor: 0, room: 0, floorsMax, pool, floorPick: pickFloors(seed),
    bossOrder: FLOORS.map((f) => {
      const seen = opts.bossSeen || {}, least = Math.min(...f.bosses.map((b) => seen[b] || 0));
      const pool = f.bosses.filter((b) => (seen[b] || 0) === least);
      return pool[Math.floor(bossR() * pool.length)];
    }),
    curses: [], side: 0,
    coreHp: LIFE_BASE, coreMax: LIFE_BASE, lifeMax0: LIFE_BASE, lifeScale: 1, coins: 0, coinFrac: 0,
    items: [], board: [null, null, null, null, null, null, null, null, null],
    stats: computeStats([]), totalKills: 0, vampAcc: 0, shopRerolls: 0,
    luck: 0, keys: 0, bonus: { dmg: 0, rate: 0, spd: 0 }, active: null, activeCharge: 0, secondWindUsed: false, floorLeaks: 0, setsDone: [], synergies: [], shopBuys: 0, bossesBeaten: [], flawlessFloors: 0,
    custom: !!opts.custom, daily: !!opts.daily, floorUsed: {}, cur: null, doors: null,
  };
}

export function startRunDoors(run) { run.doors = makeDoors(run); return run; }

export function serializeRun(run) {
  const o = { ...run, rngState: run.rand.state() };
  delete o.rand; delete o.stats;
  return o;
}
export function deserializeRun(o) {
  const run = { ...o, rand: makeRng(o.seed, o.rngState) };
  delete run.rngState;
  recalc(run);
  return run;
}

function refreshSynergies(run) {
  recalc(run);
  const now = activeSynergies(run.items, run.active);
  run.lastSyns = now.filter((id) => !(run.synergies || []).includes(id));
  run.synergies = now;
}

// Board slots filled first: centre column bottom-up, then the sides.
const PLACE_ORDER = [1, 4, 7, 0, 2, 3, 5, 6, 8];
export function placeRune(run, id) {
  const k = PLACE_ORDER.find((i) => !run.board[i]);
  if (k !== undefined) run.board[k] = id;
}
export function unplacedRunes(run) {
  const left = {};
  for (const id of run.items) if (ITEM_BY_ID[id].rune) left[id] = (left[id] || 0) + 1;
  for (const id of run.board) if (id) left[id]--;
  return Object.entries(left).flatMap(([id, n]) => Array(Math.max(0, n)).fill(id));
}

export function addItem(run, id) {
  run.lastSyns = [];
  if (ITEM_BY_ID[id].active) { run.active = id; run.activeCharge = Math.max(run.activeCharge || 0, 0.5); refreshSynergies(run); return []; }
  if (run.items.includes(id) && !ITEM_BY_ID[id].rune) return [];
  if (ITEM_BY_ID[id].rune) placeRune(run, id);
  const before = activeSets(run.items);
  run.items.push(id);
  const it = ITEM_BY_ID[id];
  if (it.pick) it.pick(run);
  refreshSynergies(run);
  const fresh = activeSets(run.items).filter((t) => !before.includes(t));
  for (const t of fresh) if (!run.setsDone.includes(t)) run.setsDone.push(t);
  return fresh;
}

export function roomDef(run) {
  const type = run.room >= STEPS - 1 ? 'boss' : run.cur ? run.cur.type : 'battle';
  const f = floorOf(run);
  const mod = type === 'elite' && run.cur && run.cur.mod ? run.cur.mod : null;
  const d = 1 + 0.6 * run.floor + 0.24 * run.floor * run.floor + 0.13 * run.room + (type === 'elite' ? 0.4 : 0);
  const boss = type === 'boss' ? run.bossOrder[run.floor] : null;
  return { type, d, floor: run.floor, room: run.room, floorName: f.name, theme: f.theme, boss, name: boss ? BOSSES[boss].name : f.name, curses: floorCurses(run), mod, asc: run.asc || 0 };
}

export function advanceRoom(run) {
  if (run.cur && SIDE_ROOMS.includes(run.cur.type)) {
    // side room done: same step, fresh doors
    run.side = (run.side || 0) + 1;
    run.cur = null;
    run.doors = makeDoors(run);
    return false;
  }
  run.room++;
  run.side = 0; run.stepUsed = [];
  run.cur = null;
  if (run.room >= STEPS) {
    run.room = 0; run.floor++;
    refreshLife(run);   // a new floor: max health grows with the blocks, and the extra is filled in
    if (run.floorLeaks === 0) run.flawlessFloors++;
    run.floorLeaks = 0;
    run.floorUsed = {};
    run.floorTime = 0; run.healBought = 0;
  }
  const won = run.floor >= run.floorsMax; // true = run is won
  if (!won) run.doors = makeDoors(run);
  return won;
}

// weights per hidden quality tier 0..4
const QUALITY_WEIGHTS = {
  treasure: [12, 40, 32, 14, 2],
  boss:     [0, 5, 40, 42, 13],
  locked:   [0, 0, 40, 45, 15],
  shop:     [12, 40, 32, 14, 2],
  chest:    [6, 30, 40, 20, 4],
  elite:    [0, 8, 40, 40, 12],
  rune:     [12, 40, 32, 14, 2],
  ability:  [12, 40, 35, 13, 0],
};

export function draftOptions(run, kind, n = 3) {
  const R = run.rand;
  const base = QUALITY_WEIGHTS[kind] || QUALITY_WEIGHTS.treasure;
  const luck = run.luck || 0; // each Luck point shifts offers toward better tiers
  const w = [Math.max(0, base[0] - 2 * luck), Math.max(0, base[1] - 3 * luck), base[2] + 2 * luck, base[3] + 2 * luck, base[4] + luck];
  const owned = tagCounts(run.items);
  const picks = [];
  for (let k = 0; k < n; k++) {
    let cands = ITEMS.filter((i) => !i.relic && run.pool.includes(i.id) && (i.rune || !run.items.includes(i.id)) && i.id !== run.active && !picks.includes(i) && (kind !== 'rune' || i.rune)
      // at most one ability per choice; the start choice is 1 ability + 2 items
      && !i.active && itemAllowed(i, run.stats) && wardUseful(i, run));
    if (!cands.length) break;
    // synergy nudge: one option usually shares a tag you already own
    if (k === 0 && Object.keys(owned).length && R() < 0.2) {
      // (never a top-tier item: those come only from a top-tier roll)
      const syn = cands.filter((i) => itemQuality(i) < 4 && i.tags.some((t) => owned[t]));
      if (syn.length) cands = syn;
    }
    // roll a tier; if nothing is left in it, step down (then up) to the nearest tier that has items
    let roll = R() * w.reduce((a, b) => a + b, 0), q = 0;
    while (q < 4 && roll >= w[q]) { roll -= w[q]; q++; }
    let byR = [];
    for (const d of [0, -1, -2, 1, -3, 2, -4, 3, 4]) { const t = q + d; if (t < 0 || t > 4) continue; byR = cands.filter((i) => itemQuality(i) === t); if (byR.length) break; }
    if (!byR.length) byR = cands;
    picks.push(byR[Math.floor(R() * byR.length)]);
  }
  for (let i = picks.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [picks[i], picks[j]] = [picks[j], picks[i]]; }
  // a boss always offers its own relic as one of the choices
  if (kind === 'boss' && run.relicFor) { const r = ITEMS.find((it) => it.relic === run.relicFor && !run.items.includes(it.id)); if (r) picks[0] = r; }
  return picks.map((i) => i.id);
}

// Coins for clearing a room, and the extra coins a "Coins" door reward pays.
// Shop stock: 3 items, and before a cursed floor one of them is always the charm that wards that curse.
export function shopStock(run, n = 3) {
  const ids = draftOptions(run, 'shop', n);
  const s = run.stats || {};
  const next = [];
  const c = s.wardAll ? null : next.find((k) => !(s.wardCurses || []).includes(k));
  const ward = c && ITEMS.find((it) => it.curse === c);
  if (ward && run.pool.includes(ward.id) && !run.items.includes(ward.id) && !ids.includes(ward.id) && run.floor + 1 < run.floorsMax) ids[Math.max(0, ids.length - 1)] = ward.id;
  return ids;
}
export function roomCoins(floor, type) {
  if (type === 'puzzle') return 4 + floor;
  return type === 'boss' ? 10 + 2 * floor : type === 'elite' ? 12 + 3 * floor : 1 + Math.floor(floor / 2);
}
export const rewardCoins = (floor) => 3 + floor;
export function roomReward(run) { return roomCoins(run.floor, roomDef(run).type); }
// How dangerous a door's room is, 1-4 (shown as pips on the map): later rooms, elites, their twists and curses add up.
export function doorDanger(run, d) {
  if (SIDE_ROOMS.includes(d.type)) return 0;
  if (d.type === 'boss') return 4;
  let k = d.type === 'elite' ? 3 : 1 + (run.room >= 3 ? 1 : 0);
  if (d.mod === 'swift' || d.mod === 'mending') k++;
  if (floorCurses(run).includes('haste') || floorCurses(run).includes('darkness')) k++;
  return Math.min(4, k);
}
// What a door pays when its room is cleared (not counting coins from blocks): shown on the map.
export function doorPayout(run, d) {
  if (SIDE_ROOMS.includes(d.type) && d.type !== 'puzzle') return null;
  let coins = roomCoins(run.floor, d.type);
  const parts = [];
  if (d.reward === 'coins') coins += rewardCoins(run.floor);
  parts.push(`${coins} coins`);
  if (d.type === 'boss') parts.push('Rare item', '+20% health');
  else if (d.type === 'elite') parts.push('Rare item');
  else if (d.reward === 'item') parts.push('Item');
  else if (d.reward && d.reward !== 'coins') parts.push(REWARDS[d.reward]);
  return parts.join(' + ');
}

// Shop prices rise with each floor; Coupon discounts everything.
export function shopPrice(run, what) {
  const base = what === 'heal' ? 25 + 10 * (run.healBought || 0) : what === 'reroll' ? 10 + 5 * run.shopRerolls
    : what === 'container' ? 40 : what === 'vital' ? 55 : what === 'key' ? 30 : 80;
  return Math.round(base * (1 + 0.22 * run.floor) * run.stats.discount * (ascOn(run, 4) ? 1.25 : 1));
}

export function gainCoins(run, amount) {
  run.coinFrac += amount;
  const whole = Math.floor(run.coinFrac);
  run.coins += whole;
  run.coinFrac -= whole;
  return whole;
}

// ---------------- stage ----------------
function enemyMix(def) {
  const { floor, room, type } = def;
  const m = { grunt: 10 };
  if (floor > 0 || room >= 1) m.runner = 3;
  if (floor > 0 || room >= 3) m.brute = 1.1;
  if (floor >= 1) m.bomber = 1.3;
  if (floor >= 2) { m.splitter = 1.6; m.warded = 1.3; }
  if (floor >= 4) { m.brute += 0.6; m.warded += 0.6; }
  if (floor > 0 || room >= 2) m.charger = 0.9;
  if (floor >= 1) { m.shield = 1.1; m.shaman = 0.7; }
  if (floor >= 2) m.ghost = 1.2;
  if (floor >= 3) { m.summoner = 0.6; m.mortar = 0.7; }
  if (type === 'elite') { m.brute = (m.brute || 0) + 1.4; m.runner = (m.runner || 0) + 2.5; }
  return m;
}

// ---------------- rune board ----------------
// 9 slots: 3 columns x 3 rows. Row 0 is nearest the cannon, so soldiers meet it first.
// The cannon is fixed in the middle, so the board is 3 rays fanning out from it (left, centre, right).
// Aim along a ray and your shots pass all three of its runes, bottom row first.
export const CANNON_X = W / 2;
export const RAY_ANGLE = 0.32;               // ~18 degrees between rays
export const SLOT_Y = [600, 450, 300];
export const RUNE_R = 36;
export function slotPos(k) {
  const row = Math.floor(k / 3), col = k % 3, y = SLOT_Y[row];
  return [CANNON_X + (col - 1) * Math.tan(RAY_ANGLE) * (CANNON_Y - y), y];
}
export const SLOT_X = [0, 1, 2].map((c) => slotPos(6 + c)[0]);   // top-row x of each ray
const SLOTS = [0, 1, 2, 3, 4, 5, 6, 7, 8].map(slotPos);
export const MULT_RUNES = { r_split: 2, r_trident: 3 };

function makeGates(st) {
  const R = st.R, s = st.run.stats, def = st.def, run = st.run;
  const board = st.boardOverride || run.board;
  const gates = [];
  let id = 0;
  const add = (slot, type, extra = {}) => {
    const [x, y] = slotPos(slot);
    const g = { id: id++, slot, type, bx: x, x, y, r: RUNE_R * s.gateWidth, w: RUNE_R * 2 * s.gateWidth, flash: 0, count: 0, pulse: 0, forge: 0, gold: 0, ...extra };
    gates.push(g);
    return g;
  };
  if (st.boardOverride) { board.forEach((type, slot) => { if (type) add(slot, type); }); return gates; }
  const empty = () => [0, 1, 2, 3, 4, 5, 6, 7, 8].filter((k) => !gates.some((g) => g.slot === k));
  if (!s.anchor) for (const k of st.hexSlots || []) if (!gates.some((g) => g.slot === k)) add(k, 'hex', { temp: true });
  for (let k = 0; k < (s.extraHex || 0); k++) { const e = empty(); if (e.length) add(e[Math.floor(R() * e.length)], 'hex', { temp: true }); }

  return gates;
}

// ---------------- arena shapes ----------------
// A room's walls are built from parts, so rooms keep looking different:
//   each side wall = a top part (how the arena opens out below the ceiling) + a bottom part (what the low field
//   does near the cannon); the right wall is usually the left one mirrored, sometimes its own (a lopsided room);
//   plus, now and then, stone features standing in the low field (pillars, an island, fins).
// A wall part is a list of [y, x] points, x measured in from that side's screen edge.
// Vertical stretches keep the usual rule (they swallow balls, except at bounce pads); slopes, ledges and stones
// always bounce - one that faces down sends balls back towards the cannon.
// Rules the parts keep: through the block field (above DANGER_Y) a wall only moves outwards going down, so sliding
// blocks never meet one; nothing reaches into a rune slot; the cannon keeps room to turn; and every wall keeps a
// straight stretch between y 360 and 600 for its bounce pads.
const curve = (y0, y1, f, n = 8) => [...Array(n + 1)].map((_, i) => { const t = i / n; return [Math.round(y0 + (y1 - y0) * t), Math.round(f(t))]; });
export const WALL_TOPS = {
  flat: [],
  chamfer: [[CEIL_Y, 70], [210, LANE_L]],
  slant: [[CEIL_Y, 96], [310, LANE_L]],
  tower: [[150, 112], [250, LANE_L]],
  dome: curve(CEIL_Y, 288, (t) => LANE_L + 92 * (1 - t) * (1 - t)),
  step: [[180, 92], [190, LANE_L]],
};
export const WALL_BOTTOMS = {
  flat: [],
  funnel: [[600, LANE_L], [CANNON_Y + 40, 150]],
  pinch: [[630, LANE_L], [720, 120], [770, 120], [CANNON_Y + 20, 70]],
  ledge: [[640, LANE_L], [652, 84], [790, 84], [802, LANE_L]],
  chamfer: [[720, LANE_L], [CANNON_Y + 40, 104]],
  teeth: [[640, LANE_L], [665, 62], [690, LANE_L], [715, 62], [740, LANE_L], [765, 62], [790, LANE_L]],
  bowl: curve(640, H, (t) => LANE_L + 120 * t * t),
  spur: [[650, LANE_L], [700, 98], [716, LANE_L]],
  shelf: [[680, LANE_L], [690, 128], [704, 128], [714, LANE_L]],
};
const TOP_NAME = { flat: '', chamfer: 'Cut', slant: 'Slanted', tower: 'Tower', dome: 'Domed', step: 'Stepped' };
const BOTTOM_NAME = { flat: 'Hall', funnel: 'Funnel', pinch: 'Hourglass', ledge: 'Bastion', chamfer: 'Octagon', teeth: 'Sawtooth', bowl: 'Bowl', spur: 'Spurs', shelf: 'Shelves' };
// stone features: convex outlines, clockwise on screen, all in the low field (below the danger line)
const octagon = (cx, cy, r) => [...Array(8)].map((_, i) => [cx + r * Math.cos(-Math.PI / 2 + (i + 0.5) * Math.PI / 4), cy + r * Math.sin(-Math.PI / 2 + (i + 0.5) * Math.PI / 4)]);
const bar = (cx, cy, len, th, deg) => {
  const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  return [[-len / 2, -th / 2], [len / 2, -th / 2], [len / 2, th / 2], [-len / 2, th / 2]].map(([x, y]) => [cx + x * c - y * s, cy + x * s + y * c]);
};
export const STONE_SETS = {
  pillars: [octagon(140, 690, 19), octagon(W - 140, 690, 19)],
  trio: [octagon(115, 705, 17), octagon(W / 2, 660, 17), octagon(W - 115, 705, 17)],
  island: [[[W / 2, 636], [W / 2 + 56, 665], [W / 2, 694], [W / 2 - 56, 665]]],
  fins: [bar(150, 705, 84, 12, -30), bar(W - 150, 705, 84, 12, 30)],
};
const STONE_NAME = { pillars: 'Pillars', trio: 'Three Pillars', island: 'Island', fins: 'Fins' };
// a full wall from its parts: from the top of the screen down to the bottom
function wallFrom(top, bottom) {
  const t = WALL_TOPS[top] || [], b = WALL_BOTTOMS[bottom] || [], p = [];
  p.push([0, t.length ? t[0][1] : LANE_L], ...t);
  if (!t.length || t[t.length - 1][1] !== LANE_L) p.push([t.length ? t[t.length - 1][0] + 1 : 1, LANE_L]);
  p.push(...b);
  const last = p[p.length - 1];
  if (last[0] < H) p.push([H, b.length ? b[b.length - 1][1] : LANE_L]);
  // drop repeated heights (keep the first), so every segment has some height
  return p.filter((q, i) => i === 0 || q[0] > p[i - 1][0]);
}
// spec: { L: [top, bottom], R: [top, bottom], stones } -> what the room uses (null for a plain hall)
export function buildArena(spec) {
  const L = wallFrom(...spec.L), R = wallFrom(...spec.R), stones = STONE_SETS[spec.stones] || [];
  const plain = spec.L.every((x) => x === 'flat') && spec.R.every((x) => x === 'flat') && !stones.length;
  if (plain) return null;
  const same = spec.L[0] === spec.R[0] && spec.L[1] === spec.R[1];
  const part = (s) => [TOP_NAME[s[0]], BOTTOM_NAME[s[1]]].filter(Boolean).join(' ');
  const name = (same ? '' : 'Lopsided ') + part(spec.L) + (stones.length ? ' with ' + STONE_NAME[spec.stones] : '');
  return { L, R, stones, key: `${spec.L.join('.')}|${spec.R.join('.')}|${spec.stones || ''}`, name, spec,
    maze: !stones.length && [spec.L[1], spec.R[1]].every((b) => ['flat', 'chamfer', 'funnel', 'bowl'].includes(b)) };
}
// for tests and the gallery: every room (except puzzles) gets this arena spec; null = normal
let arenaForce = null;
export function forceArena(spec) { arenaForce = spec || null; }
// its own seed stream, so a room's blocks and obstacles are the same as before shapes existed
function pickArena(st) {
  const def = st.def, run = st.run;
  if (arenaForce && def.type !== 'puzzle') return buildArena(arenaForce);
  if (def.type === 'boss' || def.type === 'puzzle' || (def.floor === 0 && def.room <= 1)) return null;
  const A = makeRng(hashStr(`${run.seed}:${run.floor}:${run.room}:${def.type}:${run.cur ? run.cur.reward : ''}:arena`));
  if (A() < 0.25) return null;
  const pick = (o) => { const k = Object.keys(o); return k[Math.floor(A() * k.length)]; };
  for (let tries = 0; tries < 20; tries++) {
    const L = [pick(WALL_TOPS), pick(WALL_BOTTOMS)];
    const R = A() < 0.4 ? [A() < 0.5 ? L[0] : pick(WALL_TOPS), pick(WALL_BOTTOMS)] : L.slice();
    const stones = A() < 0.35 ? pick(STONE_SETS) : null;
    const a = buildArena({ L, R, stones });
    if (a && arenaOk(a)) return a;
  }
  return null;
}
// stones must keep clear of the walls (the wall parts themselves are made to fit together)
function arenaOk(a) {
  const st = { walls: a };
  return a.stones.every((poly) => poly.every(([x, y]) => x > laneL(st, y) + 22 && x < laneR(st, y) - 22));
}
function segAt(p, y) {
  for (let i = 1; i < p.length; i++) if (y <= p[i][0]) return [p[i - 1], p[i]];
  return [p[p.length - 2], p[p.length - 1]];
}
function wallX(p, y) {
  const [[y0, x0], [y1, x1]] = segAt(p, clamp(y, 0, H));
  return x0 + (x1 - x0) * (clamp(y, y0, y1) - y0) / (y1 - y0);
}
// x of the left / right wall at height y
export function laneL(st, y) { return st && st.walls ? wallX(st.walls.L, y) : LANE_L; }
export function laneR(st, y) { return st && st.walls ? W - wallX(st.walls.R, y) : LANE_R; }
// does a round thing of radius r at (x, y) fit between the walls over its whole height?
export function fitsLane(st, x, y, r, margin = 2) {
  for (const yy of [y - r, y, y + r]) if (x - r < laneL(st, yy) + margin || x + r > laneR(st, yy) - margin) return false;
  return true;
}
// A ball of radius r at (x, y) against the walls and stones: null when clear, else which wall, its inward normal,
// how deep the ball is in it, and whether that part is a vertical wall (pad rule) or a slope / stone (bounces).
// Stones are one-way, like bounce bars: a rising ball flies through (so no block is ever hidden behind one),
// a falling ball bounces off them. Pass rising = true for a ball on its way up.
export function wallContact(st, x, y, r, rising = false) {
  if (!st || !st.walls) {
    if (x < LANE_L + r) return { left: true, nx: 1, ny: 0, depth: LANE_L + r - x, vertical: true, wx: LANE_L };
    if (x > LANE_R - r) return { left: false, nx: -1, ny: 0, depth: x - LANE_R + r, vertical: true, wx: LANE_R };
    return null;
  }
  for (const left of [true, false]) {
    const [[y0, x0], [y1, x1]] = segAt(left ? st.walls.L : st.walls.R, y);
    const k = (x1 - x0) / (y1 - y0), xin = x0 + k * (clamp(y, y0, y1) - y0), len = Math.hypot(1, k);
    const d = (left ? x - xin : W - xin - x) / len;
    if (d < r) return { left, nx: (left ? 1 : -1) / len, ny: -k / len, depth: r - d, vertical: Math.abs(k) < 0.02, wx: left ? xin : W - xin };
  }
  if (!rising) for (const P of st.walls.stones) {
    let best = null, inside = true;
    for (let i = 0; i < P.length; i++) {
      const [ax, ay] = P[i], [bx, by] = P[(i + 1) % P.length], ex = bx - ax, ey = by - ay, l2 = ex * ex + ey * ey;
      const t = clamp(((x - ax) * ex + (y - ay) * ey) / l2, 0, 1), qx = ax + ex * t, qy = ay + ey * t, d = Math.hypot(x - qx, y - qy);
      const el = Math.sqrt(l2), onx = ey / el, ony = -ex / el;
      if ((x - ax) * onx + (y - ay) * ony > 0) inside = false;
      if (!best || d < best.d) best = { d, qx, qy, onx, ony };
    }
    if (inside) return { stone: true, nx: best.onx, ny: best.ony, depth: r + best.d, vertical: false };
    if (best.d < r) { const d = best.d || 1; return { stone: true, nx: (x - best.qx) / d, ny: (y - best.qy) / d, depth: r - best.d, vertical: false }; }
  }
  return null;
}
// the straight stretches of a side wall where bounce pads can sit
function padStretches(st, left) { return wallStretches(st, left, 300, 760, 140); }
function wallStretches(st, left, lo, hi, minLen) {
  const p = st.walls ? (left ? st.walls.L : st.walls.R) : [[0, LANE_L], [H, LANE_L]], out = [];
  for (let i = 1; i < p.length; i++) {
    if (p[i - 1][1] !== LANE_L || p[i][1] !== LANE_L) continue;
    const a = Math.max(p[i - 1][0], lo), b = Math.min(p[i][0], hi);
    if (b - a >= minLen) out.push([a, b]);
  }
  return out;
}

// Wall tunnels: a pair of openings in the side walls, one low on one wall and one high on the other. A ball that
// flies into either comes out of the other at the same speed, heading into the room: a way round a layout that
// leaves no straight line to a block. Shaped arenas get them most often. The bounce pads keep clear of both ends.
export const TUN_H = 58;
function makeTunnels(st) {
  const def = st.def;
  if ((def.type !== 'battle' && def.type !== 'elite') || (def.floor === 0 && def.room <= 1)) return [];
  const T = makeRng(hashStr(`${st.run.seed}:${st.run.floor}:${st.run.room}:${def.type}:tunnels`));
  if (T() >= (st.walls ? 0.7 : def.floor === 0 ? 0.2 : 0.35)) return [];
  const clearOfPads = (left, y) => (st.pads || []).every((p) => p.left !== left || Math.abs(y - p.base) >= (p.y1 - p.y0) / 2 + TUN_H / 2 + 12);
  const spot = (left, lo, hi, anyPads) => {
    const ys = [];
    for (const [a, b] of wallStretches(st, left, lo, hi, TUN_H + 12)) for (let y = a + TUN_H / 2 + 6; y <= b - TUN_H / 2 - 6; y += 6) if (anyPads || clearOfPads(left, y)) ys.push(y);
    return ys.length ? ys[Math.floor(T() * ys.length)] : null;
  };
  // the lowest point on each wall a straight shot can reach: the cannon fires no flatter than asin(0.86) from upright
  const reach = (left) => {
    const k = 0.86 / Math.sqrt(1 - 0.86 * 0.86);
    let y = PIVOT_Y - 40;
    for (let i = 0; i < 6; i++) { const wx = left ? laneL(st, y) : laneR(st, y); y = PIVOT_Y - 40 - Math.abs(CANNON_X - wx) / k; }
    return y - TUN_H / 2 - 14;
  };
  let lowLeft = T() < 0.5, yLow = null, yHigh = null;
  // first where the pads leave room; failing that (shaped rooms often have one short straight stretch) the
  // tunnel takes the spot and the pad moves along its wall, or gives way
  for (const anyPads of [false, true]) for (const flip of [false, true]) {
    if (yLow !== null && yHigh !== null && yLow - yHigh >= 120) break;
    const lf = flip ? !lowLeft : lowLeft;
    const lo = spot(lf, 430, reach(lf), anyPads), hi = spot(!lf, 220, 500, anyPads);
    if (lo !== null && hi !== null && lo - hi >= 120) { lowLeft = lf; yLow = lo; yHigh = hi; }
  }
  if (yLow === null || yHigh === null) return [];
  for (const [left, y] of [[lowLeft, yLow], [!lowLeft, yHigh]]) for (const p of (st.pads || []).slice()) {
    const len = p.y1 - p.y0;
    if (p.left !== left || Math.abs(y - p.base) >= len / 2 + TUN_H / 2 + 12) continue;
    const free = [];
    for (const [a, b] of padStretches(st, left)) for (let c = a + len / 2; c <= b - len / 2; c += 6) if (Math.abs(c - y) >= len / 2 + TUN_H / 2 + 12) free.push(c);
    if (free.length) { p.base = free[Math.floor(T() * free.length)]; p.amp = 0; p.y0 = p.base - len / 2; p.y1 = p.base + len / 2; }
    else st.pads.splice(st.pads.indexOf(p), 1);
  }
  const a = { left: lowLeft, y: yLow, h: TUN_H }, b = { left: !lowLeft, y: yHigh, h: TUN_H };
  a.to = b; b.to = a; a.id = 0; b.id = 1;
  // a pad on the same wall patrols only as far as it can without running over a tunnel mouth
  for (const t of [a, b]) for (const p of st.pads || []) if (p.left === t.left) p.amp = Math.min(p.amp || 0, Math.max(0, Math.abs(t.y - p.base) - (p.y1 - p.y0) / 2 - TUN_H / 2 - 8));
  return [a, b];
}
export function onTunnel(st, left, y) {
  if (!st.tunnels) return null;
  for (const t of st.tunnels) if (t.left === left && Math.abs(y - t.y) <= t.h / 2) return t;
  return null;
}
// where a ball comes out: the same height in the other mouth, just off the wall, heading into the room
function tunnelExit(st, t, y, r) {
  const o = t.to, off = clamp(y - t.y, -o.h / 2 + r, o.h / 2 - r), wx = o.left ? laneL(st, o.y) : laneR(st, o.y);
  return { o, x: o.left ? wx + r + 2 : wx - r - 2, y: o.y + off, dir: o.left ? 1 : -1 };
}

// Wall spikes: short spiked stretches of the side walls that patrol up and down like the pads. A ball that touches
// them is destroyed, even where the wall would bounce it (a pad, a slope or a ledge): a pad goes dead while they
// pass over it. From the first floor on, outside the trap budget.
function makeWallSpikes(st) {
  const def = st.def;
  if ((def.type !== 'battle' && def.type !== 'elite') || (def.floor === 0 && def.room <= 1)) return [];
  const S = makeRng(hashStr(`${st.run.seed}:${st.run.floor}:${st.run.room}:${def.type}:wallspikes`));
  const n = def.floor === 0 ? (S() < 0.55 ? 1 : 0) : def.floor < 3 ? 1 : S() < 0.5 ? 2 : 1, out = [];
  for (let k = 0, tries = 0; out.length < n && tries < 12; tries++, k++) {
    const left = out.length ? !out[0].left : S() < 0.5, len = 60 + S() * 20, amp = 40 + S() * 60;
    const base = clamp(420 + S() * 300, 300 + amp + len / 2, 800 - amp - len / 2);
    if ((st.tunnels || []).some((t) => t.left === left && Math.abs(t.y - base) < amp + len / 2 + t.h / 2 + 8)) continue;
    // spikes and pads never share wall: a pad whose patrol would meet the spikes' patrol is removed
    if (st.pads) st.pads = st.pads.filter((p) => p.left !== left || Math.abs((p.y0 + p.y1) / 2 - base) >= amp + len / 2 + (p.amp || 0) + (p.y1 - p.y0) / 2 + 6);
    out.push({ left, len, base, amp, spd: 0.4 + S() * 0.4, ph: S() * 6.28, y0: base - len / 2, y1: base + len / 2 });
  }
  return out;
}
export function onSpikes(st, left, y, r = 0) {
  if (!st.wallSpikes) return null;
  for (const k of st.wallSpikes) if (k.left === left && y + r * 0.5 >= k.y0 && y - r * 0.5 <= k.y1) return k;
  return null;
}
function obstacleFits(st, o) {
  const hw = o.len ? o.len / 2 : o.w ? o.w / 2 : o.r || 20, hh = o.len ? o.len / 2 : o.h ? o.h / 2 : o.r || 20;
  for (const yy of [o.y - hh, o.y + hh]) if (o.x - hw < laneL(st, yy) + 4 || o.x + hw > laneR(st, yy) - 4) return false;
  // and clear of the stones
  return st.walls.stones.every((P) => P.every(([x, y]) => Math.abs(x - o.x) > hw + 14 || Math.abs(y - o.y) > hh + 14));
}

// ---------------- obstacles ----------------
// Room layouts (seeded) plus one hazard that belongs to each floor.
export const LAYOUTS = ['open', 'pillars', 'crates', 'bumpers', 'mover', 'funnel', 'bars', 'pinball', 'bars', 'pinball'];
export const FLOOR_HAZARD = ['hedge', 'lava', 'icepillar', 'pylon', 'piston', 'flesh'];
const ROW_A = 640, ROW_B = 375;

function layoutObstacles(st, name, y) {
  const R = st.L, f = st.def.floor, out = [];
  const wall = (x, w, h, extra = {}) => out.push({ kind: 'wall', x, y, w, h, ...extra });
  if (name === 'pillars') {
    const xs = f >= 2 ? [108, 222, 318, 432] : [222, 318];
    for (const x of xs) wall(x + (R() - 0.5) * 30, 44, 58);
  } else if (name === 'crates') {
    const n = 7, w = 62, gap = 1 + Math.floor(R() * (n - 2));
    for (let k = 0; k < n; k++) if (k !== gap && k !== gap + 1) out.push({ kind: 'crate', x: LANE_L + 36 + k * 69, y, w, h: 36, hp: 6 + 3 * f });
  } else if (name === 'bumpers') {
    const gapLeft = R() < 0.5;   // two bumpers, always leaving a clear lane on one side
    for (const x of gapLeft ? [270, 430] : [110, 270]) out.push({ kind: 'bumper', x: x + (R() - 0.5) * 30, y: y + (R() - 0.5) * 24, r: 20 });
  } else if (name === 'mover') {
    wall(W / 2, 150, 26, { bx: W / 2, range: 160, speed: 0.8 + R() * 0.4, phase: R() * 6.28 });
  } else if (name === 'funnel') {
    wall(LANE_L + 75, 150, 24); wall(LANE_R - 75, 150, 24);
  } else if (name === 'bars') {
    // two bounce bars on one row
    const off = (R() - 0.5) * 60;
    out.push({ kind: 'bouncer', x: 150 + off, y, w: 120, h: 16 }, { kind: 'bouncer', x: 390 + off, y: y - 40, w: 120, h: 16 });
  } else if (name === 'maze') {
    // a zigzag of bounce bars and walls: shots ping around inside it
    const flip = R() < 0.5;
    const rows = [[flip ? 130 : 410, y + 70], [flip ? 410 : 130, y - 10], [270, y - 95], [flip ? 130 : 410, y - 175]];
    rows.forEach(([x, yy], i) => out.push(i % 2 ? { kind: 'wall', style: 'metal', x, y: yy, w: 110, h: 18 } : { kind: 'bouncer', x, y: yy, w: 130, h: 16 }));
  } else if (name === 'pinball') {
    // bars on both sides plus a centre bar: a little pinball table
    out.push({ kind: 'bouncer', x: 105, y: y + 40, w: 100, h: 16 }, { kind: 'bouncer', x: 435, y: y + 40, w: 100, h: 16 }, { kind: 'bouncer', x: 270, y: y - 60, w: 140, h: 16 });
  } else if (name === 'spinner') {
    out.push({ kind: 'spinner', x: 150 + R() * 240, y: y + 60, len: 120, ang: R() * 3, spd: 1.4 * (R() < 0.5 ? 1 : -1) });
  } else if (name === 'hole') {
    out.push({ kind: 'hole', x: R() < 0.5 ? 120 : 420, y: y + 70, r: 24 });
  } else if (name === 'saw') {
    // a saw blade running along a rail across the middle: it cuts balls that touch it
    const sy = 560 + R() * 30;
    out.push({ kind: 'saw', x: W / 2, y: sy, r: 19, w: 38, h: 38, bx: W / 2, range: 150 + R() * 40, speed: 0.7 + R() * 0.4 + 0.08 * f, phase: R() * 6.28, spin: 0 });
  } else if (name === 'spikes') {
    out.push({ kind: 'spikes', x: R() < 0.5 ? 130 : 410, y: y + 90, w: 90, h: 22 });
  } else if (name === 'portals') {
    const left = R() < 0.5;
    out.push(...portalPair(left ? 90 : 450, y + 20, W / 2 + (left ? 1 : -1) * (60 + R() * 90), 250));
  }
  return out;
}

// Pad maze: a chain of angled deflector pads low on the field. A shot at the right angle bounces
// pad to pad and passes copy rings on the way; every copy keeps the same heading, so the whole
// train follows the route. Built backwards from a path, so a working angle always exists.
const LEG_FLAT = 0.8;
export const MAZE_KEY = Math.cos(0.13);   // how close to the maze line a shot must be   // legs stay steeper than this (balls never fly flatter than ~0.86)
function legOk(a, b) { const dx = b[0] - a[0], dy = b[1] - a[1]; return Math.abs(dx) / Math.hypot(dx, dy) <= LEG_FLAT; }
function mkDeflector(prev, at, next) {
  let ix = at[0] - prev[0], iy = at[1] - prev[1]; const il = Math.hypot(ix, iy); ix /= il; iy /= il;
  let ox = next[0] - at[0], oy = next[1] - at[1]; const ol = Math.hypot(ox, oy); ox /= ol; oy /= ol;
  let nx = ix - ox, ny = iy - oy; const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
  return { kind: 'deflector', x: at[0], y: at[1], nx, ny, tx: -ny, ty: nx, half: 34, w: 68, h: 22, flash: 0 };
}
export function makePadMaze(st, pads, rings, flip) {
  const L = st.L, sx = flip ? -1 : 1, C = [CANNON_X, PIVOT_Y];
  for (let tries = 0; tries < 80; tries++) {
    const p1 = [CANNON_X - sx * (150 + L() * 35), 630 + L() * 22];
    const p2 = [CANNON_X + sx * (10 + L() * 70), 764 + L() * 22];
    const p3 = [CANNON_X + sx * (150 + L() * 35), 630 + L() * 22];
    const pts = pads >= 3 ? [C, p1, p2, p3] : [C, p1, p2];
    const last = pts[pts.length - 1];
    const exit = [pads >= 3 ? CANNON_X - sx * (20 + L() * 110) : CANNON_X + sx * (-90 + L() * 180), 330];
    const path = pts.concat([exit]);
    let good = true;
    for (let k = 1; k < path.length; k++) if (!legOk(path[k - 1], path[k])) good = false;
    // no leg may pass near a pad it does not belong to
    for (let j = 1; j < path.length - 1 && good; j++) for (let k = 1; k < path.length; k++) if (k !== j && k !== j + 1 && segDist(path[j][0], path[j][1], path[k - 1], path[k]) < 50) good = false;
    if (!good) continue;
    const out = [];
    for (let k = 1; k < path.length - 1; k++) { const d = mkDeflector(path[k - 1], path[k], path[k + 1]); d.idx = k; d.last = k === path.length - 2; out.push(d); }
    const el0 = Math.hypot(path[1][0] - C[0], path[1][1] - C[1]);
    out[0].keyX = (path[1][0] - C[0]) / el0; out[0].keyY = (path[1][1] - C[1]) / el0;
    // copy rings: on the legs after the first pad, then just past the last pad
    const spots = [];
    for (let k = 1; k < path.length - 2; k++) spots.push([path[k][0] + (path[k + 1][0] - path[k][0]) * 0.5, path[k][1] + (path[k + 1][1] - path[k][1]) * 0.5]);
    const ex = exit[0] - last[0], ey = exit[1] - last[1], el = Math.hypot(ex, ey);
    spots.push([last[0] + ex / el * 62, last[1] + ey / el * 62]);
    for (let k = 1; k < path.length - 2; k++) spots.push([path[k][0] + (path[k + 1][0] - path[k][0]) * 0.78, path[k][1] + (path[k + 1][1] - path[k][1]) * 0.78]);
    const f = st.def.floor;
    spots.slice(0, rings).forEach(([x, y], i) => {
      let type = 'x2';
      const q = L();
      if (f >= 1 && q < 0.12 + 0.04 * f) type = ['fire', 'ice', 'storm', 'gold'][Math.floor(L() * 4)];
      else if (f >= 2 && q > 0.93) type = 'x3';
      out.push({ kind: 'ring', x, y, r: 15, rid: i, first: i === 0, last: i === Math.min(rings, spots.length) - 1, type, flash: 0 });
    });
    out.path = path;
    out.ang = Math.atan2(path[1][0] - C[0], C[1] - path[1][1]);
    return out;
  }
  return null;
}
function segDist(px, py, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], t = clamp(((px - a[0]) * dx + (py - a[1]) * dy) / (dx * dx + dy * dy), 0, 1);
  return Math.hypot(px - a[0] - dx * t, py - a[1] - dy * t);
}
// coins from splits, pads and gold rings: at most a few per room, however many balls there are
function bonusCoin(st, n) {
  const cap = 4 + st.def.floor, got = st.bonusCoins || 0;
  const give = Math.max(0, Math.min(n, cap - got));
  st.bonusCoins = got + give;
  return give;
}
// Maze rings give less the more they have given in this room: the first ~SOFT copies come freely,
// after that each copy is less likely (half as likely at SOFT, a third at 2 x SOFT...).
export function mazeSoft(st) { return Math.round((90 + 30 * st.def.floor) * (st.run.stats.mazeAll ? 2 : 1)); }
// how likely a ring still is to copy a ball in this room (1 = fresh, falls as the maze is used)
// tell the player once when the maze is getting tired (half the copies) and once when it is nearly spent
function mazeTired(st, o) {
  const p = mazePower(st), lvl = p < 0.25 ? 2 : p < 0.5 ? 1 : 0;
  if (lvl > (st.mazeTiredLvl || 0)) { st.mazeTiredLvl = lvl; ev(st, { t: 'mazeTired', lvl, pct: Math.round(p * 100), x: o.x, y: o.y }); }
}
export function mazePower(st) { const k = mazeSoft(st); return k / (k + (st.mazeMade || 0)); }
function mazeRoll(st) { return st.R() < mazePower(st); }
function ringPass(st, u, o) {
  const s = st.run.stats;
  const seen = (u.rc && u.rc[o.rid]) || 0;
  if (seen >= s.mazeRuns) return;
  u.rc = { ...(u.rc || {}), [o.rid]: seen + 1 };
  o.flash = 1;
  if (o.type === 'fire') u.burn = true;
  else if (o.type === 'ice') u.frost = true;
  else if (o.type === 'storm') u.charged = true;
  else if (o.type === 'gold') { st.mazeGold = (st.mazeGold || 0) + 1; if (st.mazeGold % 25 === 0 && bonusCoin(st, 1)) { st.coins += gainCoins(st.run, 1); ev(st, { t: 'coin', x: o.x, y: o.y, n: 1 }); } }
  if (o.last && s.mazeBoost && !u.mzBoosted) { u.mzBoosted = true; u.sp *= 1 + 0.25 * s.mazeBoost; u.vx *= 1 + 0.25 * s.mazeBoost; u.vx0 = u.vx; if (!u.champ) { u.hp += s.mazeBoost; u.maxHp = u.hp; if (!u.mini) u.r = radiusFor(u.hp); } }
  // past the room's soft limit each copy is a dice roll (see mazeSoft)
  const copies = 1 + s.mazeAll + (o.first ? s.mazeFirst : 0) + (o.type === 'x3' ? 1 : 0);
  let made = 0;
  const group = [u];
  for (let c = 0; c < copies; c++) {
    if (!mazeRoll(st)) continue;
    const k = (c + 1) * 0.035;
    const b = copySoldier(st, u, u.x - u.vx * k, u.y - u.vy * k);
    if (!b) break;
    made++; group.push(b); b.maze = true;
    b.vx = b.vx0 = u.vx; b.rev = u.rev; b.sp = u.sp; b.py = b.y; b.rc = u.rc; b.mzBoosted = u.mzBoosted; b.mz = u.mz;
    b.splits = u.splits; b.forked = u.forked; b.golden = u.golden; b.poison = u.poison; b.pierce = u.pierce;
  }
  // the last ring bursts the bunch out in random directions across the field
  if (o.last) for (const b of group) {
    const a = (st.R() - 0.5) * 2.1;
    b.vx = b.vx0 = Math.sin(a) * b.sp; b.vy = -Math.cos(a) * b.sp; b.rev = false; b.slide = undefined; b.mz = 99;
  }
  st.mazeMade = (st.mazeMade || 0) + made;
  if (made) ev(st, { t: 'mazeRing', x: o.x, y: o.y, n: made + 1 });
  mazeTired(st, o);
}

// A linked pair of portals: what enters one leaves the other, same direction and speed.
let portalSeq = 0;
export function portalPair(x1, y1, x2, y2) {
  const a = { kind: 'portal', x: x1, y: y1, r: 22, hue: 0, pid: ++portalSeq };
  const b = { kind: 'portal', x: x2, y: y2, r: 22, hue: 1, pid: portalSeq };
  a.to = b; b.to = a;
  return [a, b];
}
// A door linked to a switch: hit the switch and the door opens.
export function switchDoor(sx, sy, door) {
  const d = { kind: 'door', ...door, open: false };
  const sw = { kind: 'switch', x: sx, y: sy, r: 15, doors: [d], on: false };
  return [sw, d];
}

function hazardAt(st, type, x, y) {
  const f = st.def.floor;
  if (type === 'hedge') return { kind: 'crate', style: 'hedge', x, y, w: 74, h: 34, hp: 5 + 2 * f };
  if (type === 'lava') return { kind: 'lava', x, y, w: 92, h: 52 };
  if (type === 'icepillar') return { kind: 'crate', style: 'ice', x, y, w: 50, h: 56, hp: 16 + 4 * f };
  if (type === 'pylon') return { kind: 'pylon', x, y, r: 18, zapT: 2 + st.L() * 2 };
  if (type === 'piston') return { kind: 'wall', style: 'metal', x, y, w: 110, h: 24, bx: x, range: 170, speed: 1.3, phase: st.L() * 6.28 };
  return { kind: 'crate', style: 'flesh', x, y, w: 66, h: 40, hp: 10 + 3 * f, regrowT: 6 };
}

// Bouncy things (walls, bars, bumpers) never sit on the straight line from the cannon to the fort:
// a direct shot always works, bounce shots are the bonus.
function keepLaneOpen(st, obs) {
  if (st.puzzle) return obs;
  const fx = st.fort.x;
  const laneX = (y) => CANNON_X + (fx - CANNON_X) * (CANNON_Y - y) / (CANNON_Y - FORT_Y);
  return obs.filter((o) => {
    if ((o.kind === 'spikes' || o.kind === 'lava' || o.kind === 'hole') && o.y > 690 && Math.abs(o.x - CANNON_X) < 150) return false;   // nothing deadly right at the muzzle
    if (!(o.kind === 'wall' || o.kind === 'bouncer' || o.kind === 'bumper' || o.kind === 'pylon') || o.style === 'vault' || o.range) return true;
    const half = (o.w ? o.w / 2 : o.r) + 34;
    return Math.abs(o.x - laneX(o.y)) > half;
  });
}

const isHelpful = (o) => ['bouncer', 'deflector', 'ring', 'chest', 'switch', 'door', 'portal', 'boost'].includes(o.kind) || o.style === 'vault' || (o.kind === 'crate' && !o.style) || o.phasePiece;
// keep at most the room's trap budget, the floor's own hazard first
function capTraps(st) {
  const traps = st.obstacles.filter((o) => !isHelpful(o)).sort((a, b) => (b.trap ? 1 : 0) - (a.trap ? 1 : 0));
  const drop = new Set(traps.slice(st.trapCap || 0));
  // a pair of bumpers counts as one trap
  if (drop.size) st.obstacles = st.obstacles.filter((o) => !drop.has(o));
}
// Walls and mazes throw out traps that don't fit, which left many rooms empty. Fill back up to the room's
// trap budget: the floor's hazard, spikes or tar, each in a free spot (never on top of a bouncer or another trap).
function topUpTraps(st) {
  const def = st.def, R = st.L;
  const count = () => st.obstacles.filter((o) => !isHelpful(o)).length;
  for (let tries = 0; tries < 150 && count() < (st.trapCap || 0); tries++) {
    const high = R() < 0.35;
    const x = 70 + R() * 400, y = high ? 555 + R() * 40 : 620 + R() * 80;
    const roll = R();
    const o = def.floor === 0 ? { kind: 'crate', style: 'hedge', x, y, w: 74, h: 34, hp: 5 }
      : roll < 0.45 ? Object.assign(hazardAt(st, FLOOR_HAZARD[def.floor], x, y), { trap: true })
      : { kind: roll < 0.75 ? 'spikes' : 'tar', x, y, w: roll < 0.75 ? 76 : 90, h: roll < 0.75 ? 26 : 48, trap: true };   // trap: kept by the block-field filter
    const hw = (o.w || 2 * o.r) / 2, hh = (o.h || 2 * o.r) / 2;
    if (o.range && (x < 200 || x > 340)) continue;   // a sliding piston needs room to slide
    if (st.mazePath && y > 600) continue;
    if (y >= 600 && Math.hypot(x - CANNON_X, y - CANNON_Y) - Math.max(hw, hh) < 190) continue;
    if (st.walls && !obstacleFits(st, o)) continue;
    if (x - hw < laneL(st, y) + 6 || x + hw > laneR(st, y) - 6) continue;
    if (!st.obstacles.every((q) => Math.abs(q.y - y) > (q.h || 2 * (q.r || 10)) / 2 + hh + 18 || Math.abs(q.x - x) > (q.w || q.len || 2 * (q.r || 10)) / 2 + hw + 18 + (q.range || 0))) continue;
    if (!SLOTS.every(([gx, gy]) => Math.abs(gy - y) > RUNE_R + 26 || Math.abs(gx - x) > RUNE_R + 70)) continue;
    o.maxHp = o.hp; o.flash = 0; o.hit = -1;
    st.obstacles.push(o);
  }
}
function makeObstacles(st) {
  const R = st.L, def = st.def, out = [];
  const tutorial = def.floor === 0 && def.room === 0;
  if (tutorial) out.push(...layoutObstacles(st, 'bars', ROW_A));
  if (!tutorial && def.type !== 'boss') {
    // field obstacles arrive with the floors, like the block types
    const pool = ['bars', 'pinball', 'bumpers', 'spinner', 'mover', ...(def.floor >= 1 ? ['spikes', 'hole', 'saw'] : []), ...(def.floor >= 2 ? ['spinner', 'hole', 'saw'] : [])];
    const pick = pool[Math.floor(R() * pool.length)];
    out.push(...layoutObstacles(st, pick, ROW_A));
    // a second trap lower down, from the second room on
    if (def.room >= 1 || def.floor >= 1) {
      const low = R() < 0.5 ? 'bars' : 'open';
      for (const o of layoutObstacles(st, low, 680)) if (out.every((q) => Math.hypot(q.x - o.x, q.y - o.y) > 90)) out.push(o);
    }
    // pad mazes: retired (they felt out of place); the code stays for old saves and the maze items' data
    const s = st.run.stats;
    if (false && (def.floor > 0 || def.room >= 1) && (s.extraMaze || R() < 0.38 + 0.05 * def.floor) && (!st.walls || st.walls.maze)) {
      const pads = def.floor >= 2 || R() < 0.35 ? 3 : 2;
      const rings = Math.min(pads + 1, 2 + (def.floor >= 2 ? 1 : 0) + s.mazeRings);
      const m = makePadMaze(st, pads, rings, R() < 0.5);
      if (m) {
        // the maze owns the lower field: drop the layout's obstacles there
        for (let i = out.length - 1; i >= 0; i--) if (out[i].y > 560) out.splice(i, 1);
        out.push(...m);
        st.mazePath = m.path; st.mazeAng = m.ang;
      }
    }
    // Curse of the Maze: a second row of obstacles
    if (def.curses.includes('maze')) out.push(...layoutObstacles(st, ['bumpers', 'spinner', 'spikes', 'bars'][Math.floor(R() * 4)], 640));
    // a locked chest in a small vault: break the crate door, then bring a key
    if (R() < (def.type === 'elite' ? 0.35 : 0.18)) {
      // never in the fort's own column: the chest is a side trip, not a wall between you and the fort
      const xs = [197, 343].filter((cx) => Math.abs(cx - st.fort.x) > 70).sort(() => R() - 0.5);
      const x = xs.find((cx) => out.every((o) => (Math.abs(o.y - 380) > 70 || Math.abs(o.x - cx) > 110)
        && !(Math.abs(o.y - ROW_A) < 40 && o.kind !== 'crate' && Math.abs(o.x - cx) < (o.w || 2 * o.r) / 2 + 50)));
      if (x !== undefined) {
        out.push({ kind: 'chest', x, y: 358, w: 40, h: 30 });
        out.push({ kind: 'wall', style: 'vault', x: x - 44, y: 362, w: 12, h: 64 });
        out.push({ kind: 'wall', style: 'vault', x: x + 44, y: 362, w: 12, h: 64 });
        if (R() < 0.5) out.push({ kind: 'crate', x, y: 400, w: 80, h: 16, hp: 6 + 3 * def.floor });
        else out.push(...switchDoor(x < W / 2 ? 450 : 90, 300 + R() * 60, { x, y: 400, w: 80, h: 16 }));
      }
    }
  }
  // (no more portal pairs in the field: the wall tunnels do that job, see makeTunnels)
  // nothing low on the field may sit close to the cannon: every angle must stay shootable
  const near = (o) => {
    if (o.kind === 'deflector' || o.kind === 'ring' || o.kind === 'chest' || o.style === 'vault' || o.kind === 'switch' || o.kind === 'door' || o.y < 600) return false;
    if ((o.kind === 'bouncer' || o.kind === 'wall') && !o.range) return false;   // one-way: shots pass up through them
    if (o.range) return true;                                   // sliding walls cross the middle
    const half = o.len ? o.len / 2 : o.w ? Math.max(o.w, o.h || 0) / 2 : o.r || 20;
    return Math.hypot(o.x - CANNON_X, o.y - CANNON_Y) - half < 190;
  };
  // trap spots: the low band beside the walls (below the danger line, clear of the cannon),
  // or the gap just above the danger line for things that move or sit flat
  const trapSpot = (high) => high ? [90 + R() * 360, 560 + R() * 30] : [(R() < 0.5 ? 70 + R() * 70 : 470 - R() * 70), 625 + R() * 70];
  // pads: boosters help, tar and spikes hurt
  if (!tutorial) {
    const pads = [];
    if (R() < 0.55) pads.push('boost');
    if (def.floor >= 1 && R() < 0.35 + 0.08 * def.floor) pads.push(R() < 0.5 ? 'tar' : 'spikes');
    if (def.floor >= 2 && R() < 0.2 + 0.08 * def.floor) pads.push(R() < 0.6 ? 'spikes' : 'tar');   // deeper floors: a second hazard pad
    if (def.type === 'elite' && R() < 0.5) pads.push('spikes');
    for (const kind of st.mazePath ? [] : pads) {
      for (let tries = 0; tries < 14; tries++) {
        const [x, y] = kind === 'boost' ? [90 + R() * 360, [ROW_A, ROW_B, 740][tries % 3] + (R() - 0.5) * 10] : trapSpot(false);
        const clear = out.every((o) => Math.abs(o.y - y) > 55 || Math.abs(o.x - x) > (o.w || 2 * o.r) / 2 + 60);
        const gateClear = SLOTS.every(([gx, gy]) => Math.hypot(gx - x, gy - y) > RUNE_R + 40);
        const o = kind === 'boost' ? { kind, x, y, r: 26 } : { kind, x, y, w: kind === 'tar' ? 90 : 76, h: kind === 'tar' ? 48 : 26 };
        if (clear && gateClear && !near(o)) { out.push(o); break; }
      }
    }
  }
  // the floor's own hazard
  const n = tutorial ? 0 : def.type === 'elite' ? 2 : def.type === 'boss' ? (def.floor === 0 ? 0 : 1) : def.floor >= 3 ? 2 : 1;
  for (let k = 0; k < n; k++) {
    for (let tries = 0; tries < 16; tries++) {
      const type = FLOOR_HAZARD[def.floor];
      const [x, y] = trapSpot(type === 'piston' || (type === 'lava' && tries % 3 === 2));
      const o = hazardAt(st, type, x, y);
      o.trap = true;
      const clear = out.every((q) => Math.abs(q.y - y) > 50 || Math.abs(q.x - x) > (q.w || 2 * q.r) / 2 + (o.w || 2 * o.r) / 2 + 20);
      const gateClear = o.range || SLOTS.every(([gx, gy]) => Math.abs(gy - y) > RUNE_R + 26 || Math.abs(gx - x) > RUNE_R + 70);
      if (clear && gateClear && !near(o) && !(st.mazePath && y > 600)) { out.push(o); break; }
    }
  }
  for (let k = out.length - 1; k >= 0; k--) if (near(out[k])) out.splice(k, 1);
  // traps: none in the first rooms, then a few more with every floor (elites get one extra)
  // floor 1: one from room 3 on; then 2, 2, 3, 3, 4 (elites +1)
  st.trapCap = tutorial ? 0 : Math.min(5, (def.floor === 0 ? (def.room >= 2 ? 1 : 0) : 2 + Math.floor((def.floor - 1) / 2)) + (def.type === 'elite' ? 1 : 0));
  if (!st.trapCap) for (let k = out.length - 1; k >= 0; k--) if (!isHelpful(out[k])) out.splice(k, 1);
  for (const o of out) { o.maxHp = o.hp; o.flash = 0; o.hit = -1; }
  return out;
}

// Which way is the nearest gap below this unit? Looks left and right along the row of obstacles.
function solidAt(st, x, y, r) {
  return st.obstacles.some((o) => !o.dead && (o.kind === 'wall' || o.kind === 'crate' || o.kind === 'chest' || (o.kind === 'door' && !o.open))
    && Math.abs(o.x - x) < o.w / 2 + r && Math.abs(o.y - y) < o.h / 2 + r);
}
function gapSide(st, e) {
  const y = e.y + e.r + 4;
  let left = Infinity, right = Infinity;
  for (let d = 10; d < 500; d += 10) {
    if (right === Infinity && e.x + d <= LANE_R - e.r && !solidAt(st, e.x + d, y, e.r * 0.8)) right = d;
    if (left === Infinity && e.x - d >= LANE_L + e.r && !solidAt(st, e.x - d, y, e.r * 0.8)) left = d;
    if (left !== Infinity && right !== Infinity) break;
  }
  return left < right ? -1 : 1;
}

// which way to slide around an obstacle: the nearer edge, unless that edge is against the lane wall
function openSide(o, u) {
  const half = (o.w || 2 * o.r) / 2;
  if (o.x - half <= LANE_L + 2 * u.r) return 1;
  if (o.x + half >= LANE_R - 2 * u.r) return -1;
  return u.x < o.x ? -1 : 1;
}

function rectHit(o, u) {
  const hw = o.w / 2, hh = o.h / 2, dx = u.x - o.x, dy = u.y - o.y;
  const px = clamp(dx, -hw, hw), py = clamp(dy, -hh, hh);
  const ex = dx - px, ey = dy - py, d2 = ex * ex + ey * ey;
  if (d2 >= u.r * u.r) return null;
  if (d2 > 1e-4) { const d = Math.sqrt(d2); return [ex / d, ey / d, u.r - d]; }
  const ox = hw - Math.abs(dx), oy = hh - Math.abs(dy);
  return ox < oy ? [Math.sign(dx) || 1, 0, ox + u.r] : [0, Math.sign(dy) || 1, oy + u.r];
}
function circleHit(o, u) {
  const dx = u.x - o.x, dy = u.y - o.y, rr = o.r + u.r, d2 = dx * dx + dy * dy;
  if (d2 >= rr * rr) return null;
  const d = Math.sqrt(d2) || 1;
  return [dx / d, dy / d, rr - d];
}

function breakCrate(st, o) {
  const run = st.run, R = st.R;
  st.coins += gainCoins(run, 2 + st.def.floor);
  ev(st, { t: 'crate', x: o.x, y: o.y, style: o.style || 'crate' });
  if (o.style === 'flesh') { o.dead = true; o.regrow = o.regrowT; return; }
  o.dead = true;
  if (R() < 0.15 + 0.04 * (run.luck || 0)) { const q = R(); st.pickups.push(makePickup(st, q < 0.9 ? 'coins' : 'key', o.x, o.y, 1, 9)); }
}

// traps run on their own clock, which keeps going while you aim: timing a shot past them is part of the skill
function updateObstacles(st, dt) {
  st.trapT = (st.trapT || 0) + dt;
  // wall pads patrol up and down their wall
  const tp = st.topPad;
  if (tp && tp.amp > 0) { const len = tp.x1 - tp.x0, c = tp.base + Math.sin(st.trapT * tp.spd + tp.ph) * tp.amp; tp.x0 = c - len / 2; tp.x1 = c + len / 2; }
  for (const p of st.pads || []) if (p.amp) { const len = p.y1 - p.y0, c = p.base + Math.sin(st.trapT * p.spd + p.ph) * p.amp; p.y0 = c - len / 2; p.y1 = c + len / 2; }
  for (const k of st.wallSpikes || []) { const c = k.base + Math.sin(st.trapT * k.spd + k.ph) * k.amp; k.y0 = c - k.len / 2; k.y1 = c + k.len / 2; }
  if (st.obstacles.some((o) => o.until && st.t >= o.until)) st.obstacles = st.obstacles.filter((o) => !o.until || st.t < o.until);
  for (const o of st.obstacles) {
    if (o.kind === 'spinner') o.ang += o.spd * dt;
    if (o.kind === 'saw') o.spin += dt * 9;
    if (o.roll) { o.x += o.roll * dt; if (o.x < laneL(st, o.y) + o.r) { o.x = laneL(st, o.y) + o.r; o.roll = Math.abs(o.roll); } if (o.x > laneR(st, o.y) - o.r) { o.x = laneR(st, o.y) - o.r; o.roll = -Math.abs(o.roll); } }
    if (o.slideBx !== undefined) o.x = clamp(o.slideBx + Math.sin(st.trapT * 0.9 + o.slidePh) * 80, LANE_L + o.w / 2, LANE_R - o.w / 2);
  }
  const R = st.R;
  for (const o of st.obstacles) {
    o.flash = Math.max(0, o.flash - dt * 4);
    if (o.range) o.x = clamp(o.bx + Math.sin(st.trapT * o.speed + o.phase) * o.range, LANE_L + o.w / 2, LANE_R - o.w / 2);
    if (o.regrow) { o.regrow -= dt; if (o.regrow <= 0) { o.regrow = 0; o.dead = false; o.hp = o.maxHp; ev(st, { t: 'regrow', x: o.x, y: o.y }); } }
    if (o.kind === 'pylon') {
      o.zapT -= dt;
      o.warn = o.zapT < 0.7;
      if (o.zapT <= 0) {
        o.zapT = 2.6;
        const pts = [[o.x, o.y]];
        const near = st.players.filter((u) => !u.dead && !u.champ && Math.hypot(u.x - o.x, u.y - o.y) < 100);
        for (let k = 0; k < 5 && near.length; k++) {
          const u = near.splice(Math.floor(R() * near.length), 1)[0];
          pts.push([u.x, u.y]);
          hurtPlayer(st, u, 1, 'pylon');
        }
        ev(st, { t: 'bzap', pts: pts.length > 1 ? pts : [[o.x, o.y], [o.x, o.y - 30]] });
      }
    }
  }
}

// soldiers vs obstacles; returns true if the soldier is used up
function playerObstacles(st, u, dt) {
  const run = st.run;
  for (const o of st.obstacles) {
    if (o.dead) continue;
    if (o.kind === 'portal') {
      if (Math.hypot(u.x - o.x, u.y - o.y) < o.r && st.t - (u.tpT || -9) > 0.35) {
        const v = Math.hypot(u.vx, u.vy) || 1;
        u.x = o.to.x + (u.vx / v) * (o.to.r + 12); u.y = o.to.y + (u.vy / v) * (o.to.r + 12); u.py = u.y;
        u.tpT = st.t; o.flash = 1; o.to.flash = 1;
        ev(st, { t: 'portal', x: o.x, y: o.y, x2: o.to.x, y2: o.to.y });
        return false;
      }
      continue;
    }
    if (o.kind === 'deflector') {
      if (u.pure) continue;
      if (o.idx === 1) { if (u.mz || u.mzSent) continue; const sp = Math.hypot(u.vx, u.vy) || 1; if ((u.vx * o.keyX + u.vy * o.keyY) / sp < MAZE_KEY) continue; }
      else if (u.mz !== o.idx - 1) continue;
      const pxx = u.x - u.vx * dt, pyy = u.py;
      if (o.idx === 1) {
        // the maze never steals a shot: a copy takes the route and the original flies on
        const along1 = (u.x - o.x) * o.tx + (u.y - o.y) * o.ty;
        if (Math.abs(along1) > o.half + u.r * 0.4) continue;
        const e1 = (pxx - o.x) * o.nx + (pyy - o.y) * o.ny, e2 = (u.x - o.x) * o.nx + (u.y - o.y) * o.ny;
        if ((e1 > 0) === (e2 > 0) && Math.abs(e2) > u.r) continue;
        u.mzSent = true;
        if (!mazeRoll(st)) continue;
        const b = copySoldier(st, u, u.x, u.y);
        if (!b) continue;
        st.mazeMade = (st.mazeMade || 0) + 1; b.maze = true; mazeTired(st, o);
        b.vx = b.vx0 = u.vx; b.vy = u.vy; b.rev = u.rev; b.sp = u.sp; b.mzSent = true; b.splits = u.splits; b.golden = u.golden; b.poison = u.poison; b.pierce = u.pierce;
        const side1 = e1 >= 0 ? 1 : -1, vn1 = b.vx * o.nx + b.vy * o.ny;
        const rvx = b.vx - 2 * vn1 * o.nx, rvy = b.vy - 2 * vn1 * o.ny;
        b.x = o.x + o.tx * along1 + o.nx * side1 * (b.r + 1.5); b.y = o.y + o.ty * along1 + o.ny * side1 * (b.r + 1.5); b.py = b.y;
        b.vx = b.vx0 = rvx; b.vy = rvy; b.rev = rvy > 0; b.mz = 1; o.flash = 1;
        continue;
      }
      const along = (u.x - o.x) * o.tx + (u.y - o.y) * o.ty;
      if (Math.abs(along) > o.half + u.r * 0.4) continue;
      const d1 = (pxx - o.x) * o.nx + (pyy - o.y) * o.ny, d2 = (u.x - o.x) * o.nx + (u.y - o.y) * o.ny;
      if ((d1 > 0) === (d2 > 0) && Math.abs(d2) > u.r) continue;
      const side = d1 >= 0 ? 1 : -1, vn = u.vx * o.nx + u.vy * o.ny;
      if (vn * side >= 0) continue;                       // already moving away
      const vx = u.vx - 2 * vn * o.nx, vy = u.vy - 2 * vn * o.ny;
      u.x = o.x + o.tx * along + o.nx * side * (u.r + 1.5); u.y = o.y + o.ty * along + o.ny * side * (u.r + 1.5); u.py = u.y;
      u.vx = u.vx0 = vx; u.vy = vy; u.rev = vy > 0; u.slide = undefined; o.flash = 1; u.mz = o.idx;
      if (st.R() < 0.3) ev(st, { t: 'barHit', x: u.x, y: u.y });
      continue;
    }
    if (o.kind === 'ring') {
      if (u.mz && !u.pure && !u.champ && !u.pod && (u.x - o.x) * (u.x - o.x) + (u.y - o.y) * (u.y - o.y) < (o.r + u.r * 0.5) * (o.r + u.r * 0.5)) ringPass(st, u, o);
      continue;
    }
    if (o.kind === 'switch') {
      if (!o.on && Math.hypot(u.x - o.x, u.y - o.y) < o.r + u.r) {
        o.on = true; o.flash = 1;
        for (const d of o.doors) d.open = true;
        ev(st, { t: 'switch', x: o.x, y: o.y });
        u.dead = true; st.pDeaths.push([u, 'silent']);
        return true;
      }
      continue;
    }
    if (o.kind === 'door' && o.open) continue;
    if (o.kind === 'boost') {
      if (!u.boosted && Math.hypot(u.x - o.x, u.y - o.y) < o.r + u.r * 0.5) {
        u.boosted = true; u.sp *= 1.5; o.flash = 1;
        if (st.noFort) { u.vx *= 1.5; u.hp += 1; u.maxHp = u.hp; }          // block rooms: same direction, faster and harder
        else u.vx = clamp((st.fort.x - u.x) * 1.4, -u.sp * 0.7, u.sp * 0.7);   // launches the ball at the boss
        ev(st, { t: 'boost', x: o.x, y: o.y });
      }
      continue;
    }
    if (o.kind === 'spinner') {
      // rotating bar: reflect off it and get swatted along its spin
      const ca = Math.cos(o.ang), sa = Math.sin(o.ang), rx = u.x - o.x, ry = u.y - o.y;
      const along = clamp(rx * ca + ry * sa, -o.len / 2, o.len / 2);
      const px = o.x + ca * along, py = o.y + sa * along, ddx = u.x - px, ddy = u.y - py, dd = Math.hypot(ddx, ddy);
      if (dd < u.r + 7 && !u.pure) {
        const nx = ddx / (dd || 1), ny = ddy / (dd || 1);
        u.x = px + nx * (u.r + 7.5); u.y = py + ny * (u.r + 7.5);
        let vx = u.vx, vy = (u.rev ? 1 : -1) * Math.sqrt(Math.max(0, u.sp * u.sp - u.vx * u.vx));
        const dot = vx * nx + vy * ny; if (dot < 0) { vx -= 2 * dot * nx; vy -= 2 * dot * ny; }
        vx += -sa * o.spd * along * 0.6;
        u.vx = clamp(vx, -u.sp * 0.97, u.sp * 0.97); u.vx0 = u.vx; u.rev = vy > 0; o.flash = 1;
        ev(st, { t: 'bump', x: px, y: py });
      }
      continue;
    }
    if (o.kind === 'hole') {
      // black hole: pulls soldiers in, swallows the ones that reach the middle
      const ddx = o.x - u.x, ddy = o.y - u.y, dd = Math.hypot(ddx, ddy);
      if (dd < o.r * 0.55) { u.dead = true; st.pDeaths.push([u, 'silent']); o.flash = 1; if (st.R() < 0.3) ev(st, { t: 'swallow', x: o.x, y: o.y }); return true; }
      if (dd < 120 && !u.champ) { u.vx += (ddx / dd) * 380 * dt; if (ddy > 0 !== !!u.rev && dd < 60) u.rev = ddy > 0; }
      continue;
    }
    if (o.kind === 'saw') {
      if (!u.champ && !u.pure && Math.hypot(u.x - o.x, u.y - o.y) < o.r + u.r * 0.6) { o.flash = 1; u.dead = true; st.pDeaths.push([u, 'silent']); ev(st, { t: 'pop', x: u.x, y: u.y }); return true; }
      continue;
    }
    if (o.kind === 'tar' || o.kind === 'spikes') {
      if (Math.abs(u.x - o.x) < o.w / 2 && Math.abs(u.y - o.y) < o.h / 2) {
        if (o.kind === 'tar') { u.x -= u.vx * dt * 0.6; u.y -= u.vy * dt * 0.6; }
        else { o.flash = 1; u.dead = true; st.pDeaths.push([u, 'silent']); ev(st, { t: 'pop', x: u.x, y: u.y }); return true; }
      }
      continue;
    }
    if (o.kind === 'chest') {
      if (o.opened || !rectHit(o, u)) { if (!o.opened) continue; else continue; }
      if (run.keys > 0) {
        run.keys--; o.opened = true; o.flash = 1;
        st.chests = (st.chests || 0) + 1;
        st.coins += gainCoins(run, 5 + 2 * st.def.floor);
        ev(st, { t: 'chestOpen', x: o.x, y: o.y });
      } else {
        const h = rectHit(o, u);
        u.x += h[0] * h[2]; u.y += h[1] * h[2]; u.vx = (u.x < o.x ? -1 : 1) * u.sp * 0.7;
        o.flash = 1;
        if (st.t - (o.lockT || -9) > 2) { o.lockT = st.t; ev(st, { t: 'locked', x: o.x, y: o.y }); }
      }
      continue;
    }
    if (o.kind === 'lava') {
      if (Math.abs(u.x - o.x) < o.w / 2 && Math.abs(u.y - o.y) < o.h / 2) {
        u.lavaT = (u.lavaT || 0) + dt;
        if (u.lavaT >= 0.4) { u.lavaT = 0; hurtPlayer(st, u, 1, 'lava'); if (u.dead) return true; }
      }
      continue;
    }
    if (o.kind === 'bumper') {
      const h = circleHit(o, u);
      if (h && !u.champ) { u.x += h[0] * (h[2] + 1); u.y += h[1] * (h[2] + 1); u.vx = clamp(u.vx * 0.5 + h[0] * u.sp * 0.8, -u.sp * 0.97, u.sp * 0.97); u.vx0 = u.vx; u.rev = h[1] > 0; u.boosted = false; o.flash = 1; ev(st, { t: 'bump', x: o.x, y: o.y }); }
      continue;
    }
    const h = o.kind === 'pylon' ? circleHit(o, u) : rectHit(o, u);
    if (!h) continue;
    if (o.kind === 'crate') {
      const d = Math.min(u.hp, o.hp);
      o.hp -= d; o.hit = st.t; o.flash = 1;
      if (o.hp <= 0) breakCrate(st, o);
      hurtPlayer(st, u, d, 'crate');
      if (u.dead) return true;
      continue;
    }
    if (!u.pure && (o.kind === 'bouncer' || (o.kind === 'wall' && o.style !== 'vault' && o.style !== 'barrier'))) {
      // one-way platform: balls fly up through it, and bounce only when they land on its top
      if (!u.rev || h[1] > -0.3) continue;
      u.y = o.y - o.h / 2 - u.r - 0.5; u.rev = false; u.vx0 = u.vx; u.slide = undefined;
      if (o.kind === 'bouncer') { o.flash = 1; const s = st.run.stats; if (s.springs && (u.splits || 0) < s.wallSplits + 2 && !u.champ && !u.pod) { padMods(st, u, o); u.bounces = (u.bounces || 0) + 1; splitSoldier(st, u, null); } else wallBounce(st, u, null, o); ev(st, { t: 'barHit', x: u.x, y: u.y }); }
      continue;
    }
    u.x += h[0] * h[2]; u.y += h[1] * h[2];
    if (u.pure) {
      if (h[1] > 0.5) { const dir = u.slide > 0 && u.vx ? Math.sign(u.vx) : openSide(o, u); u.vx = dir * u.sp * 0.8; u.slide = 0.3; }  // hit the underside: slide toward the open edge
      else if (Math.abs(h[0]) > 0.5) u.vx = h[0] * Math.max(Math.abs(u.vx), u.sp * 0.3);
      continue;
    }
    // everyone else bounces like a ball
    if (Math.abs(h[1]) >= Math.abs(h[0])) {
      u.rev = h[1] > 0;                                   // hit from below: back down; from above: up again
      if (Math.abs(u.vx) < u.sp * 0.15) u.vx = (u.x < o.x ? -1 : 1) * u.sp * 0.25;
    } else { u.vx = h[0] * Math.max(Math.abs(u.vx), u.sp * 0.35); }
    u.vx0 = u.vx; u.slide = undefined;
    if (o.kind === 'bouncer') {
      o.flash = 1;
      const s = st.run.stats;
      if (s.springs && (u.splits || 0) < s.wallSplits + 2 && !u.champ && !u.pod) { u.bounces = (u.bounces || 0) + 1; splitSoldier(st, u, null); }
      else wallBounce(st, u, null);
      ev(st, { t: 'barHit', x: u.x, y: u.y });
    }
  }
  return false;
}

function enemyObstacles(st, e) {
  for (const o of st.obstacles) {
    if (o.dead || o.kind === 'deflector' || o.kind === 'ring' || o.kind === 'bouncer' || o.kind === 'spinner' || o.kind === 'hole' || o.kind === 'lava' || o.kind === 'bumper' || o.kind === 'boost' || o.kind === 'tar' || o.kind === 'spikes' || o.kind === 'saw' || o.kind === 'portal' || o.kind === 'switch' || (o.kind === 'door' && o.open)) continue;
    const h = o.kind === 'pylon' ? circleHit(o, e) : rectHit(o, e);
    if (!h) continue;
    e.x += h[0] * h[2]; e.y += h[1] * h[2];
    if (h[1] < -0.5) { if (!(e.slideT > 0)) e.slideDir = gapSide(st, e); e.slideT = 0.35; }
  }
}

// How many soldiers a rune turns one soldier into (0 = Hex: kills every second one).
export function gateMult(g, s) {
  if (g.cursed || g.type === 'hex') return 0;
  if (MULT_RUNES[g.type]) return MULT_RUNES[g.type] + s.mulBonus;
  if (g.type === 'r_mirror') return 2 + s.mulBonus;
  if (g.type === 'r_prism') return 3;
  return 1;
}

// The next room you will fight in (skips treasure rooms and shops), for planning your board.
export function previewStage(run) {
  return previewDoor(run, (run.doors || [])[0]);
}
// Preview of the room behind a door (null for shops and treasure rooms).
export function previewDoor(run, door) {
  if (!door || !(COMBAT.includes(door.type) || door.type === 'puzzle')) return null;
  return newStage({ ...run, cur: door });
}

// ---------------- puzzle rooms: no enemies, limited shots, break the targets ----------------
export const PUZZLES = {
  crystals: { name: 'Crystal Cave', tip: 'Break every crystal. You have 5 shots to spare' },
  gallery: { name: 'Shooting Gallery', tip: 'The crystals move. You have 5 shots to spare' },
  sequence: { name: 'Rune Lock', tip: 'Hit the switches in order. A wrong hit resets them' },
  perfect: { name: 'Perfect Shot', tip: 'One shot per crystal, with none to spare' },
};
function makePuzzleStage(st) {
  const L = st.L = makeRng(hashStr(`${st.run.seed}:${st.run.floor}:${st.run.room}:puzzle`));
  const f = st.def.floor;
  const perfect = st.run.cur && (st.run.cur.reward === 'item' || L() < 0.25);
  const kind = perfect ? 'perfect' : ['crystals', 'gallery', 'sequence'][Math.floor(L() * 3)];
  st.fort.w = 0; st.fort.x = W / 2; st.fort.hp = st.fort.maxHp = 1e9;
  st.rate = 0; st.hexSlots = []; st.turrets = [];
  const n = kind === 'perfect' ? 3 : kind === 'gallery' ? 3 + (f >= 2 ? 1 : 0) : 4 + (f >= 2 ? 1 : 0);
  const targets = [];
  const ys = [215, 300, 386, 470, 560].sort(() => L() - 0.5);
  for (let k = 0; k < n; k++) {
    // spread across the lane; some sit near the walls so they need a bank shot
    const x = k % 2 ? 50 + L() * 120 : 370 + L() * 120;
    const t = { x: k === 2 ? 200 + L() * 140 : x, y: ys[k], r: kind === 'sequence' ? 18 : 17, hp: 1, maxHp: 1, order: k + 1, range: kind === 'gallery' ? 110 + L() * 60 : 0, speed: 0.9 + L() * 0.9, phase: L() * 6.28 };
    t.bx = t.x;
    if (kind === 'gallery') t.y = [220, 300, 386, 470][k];
    targets.push(t);
  }
  const ammo = kind === 'perfect' ? n : n + 5;
  st.puzzle = { kind, name: PUZZLES[kind].name, tip: PUZZLES[kind].tip, targets, next: 1, ammo, maxAmmo: ammo, single: true };
  st.gates = makeGates(st);
  // cover in front of some targets, plus obstacles around the field
  const out = [];
  for (const t of targets) if (kind !== 'gallery' && L() < 0.35) {
    out.push(L() < 0.5 ? { kind: 'wall', x: t.x, y: t.y + 52, w: 70, h: 18 } : { kind: 'bumper', x: t.x + (L() - 0.5) * 30, y: t.y + 60, r: 18 });
  }
  const free = (x, y, pad) => targets.every((t) => Math.hypot(t.x - x, t.y - y) > pad) && out.every((o) => Math.hypot(o.x - x, o.y - y) > pad);
  const extras = 2 + (f >= 1 ? 1 : 0);
  for (let k = 0, tries = 0; k < extras && tries < 40; tries++) {
    const x = 70 + L() * 400, y = 250 + L() * 420;
    if (!free(x, y, 70)) continue;
    const q = L();
    if (q < 0.3) out.push({ kind: 'wall', x, y, w: 30 + L() * 40, h: 30 + L() * 40 });                 // pillar
    else if (q < 0.55 && kind !== 'perfect') out.push({ kind: 'crate', x, y, w: 60, h: 30, hp: 2 + f });   // breakable (not in Perfect Shot)
    else if (q < 0.55) out.push({ kind: 'wall', x, y, w: 36, h: 36 });
    else if (q < 0.75 && kind !== 'perfect') out.push({ kind: 'boost', x, y, r: 24 });                // launches shots
    else if (q < 0.9 || f < 1) out.push({ kind: 'bumper', x, y, r: 18 });
    else if (kind !== 'perfect') out.push({ kind: 'wall', x: W / 2, y, w: 110, h: 18, bx: W / 2, range: 150, speed: 0.7 + L() * 0.5, phase: L() * 6.28 });   // sliding wall
    else out.push({ kind: 'bumper', x, y, r: 18 });
    k++;
  }
  // sometimes a crystal sits in a closed box: hit the switch to open its door
  if (kind !== 'gallery' && L() < 0.45) {
    const t = targets[Math.floor(L() * targets.length)];
    out.push({ kind: 'wall', style: 'vault', x: t.x - 32, y: t.y, w: 10, h: 54 }, { kind: 'wall', style: 'vault', x: t.x + 32, y: t.y, w: 10, h: 54 }, { kind: 'wall', style: 'vault', x: t.x, y: t.y - 30, w: 74, h: 10 });
    for (let tries = 0; tries < 30; tries++) {
      const sx = 60 + L() * 420, sy = 230 + L() * 440;
      if (!free(sx, sy, 60)) continue;
      out.push(...switchDoor(sx, sy, { x: t.x, y: t.y + 30, w: 74, h: 10 }));
      st.puzzle.ammo++; st.puzzle.maxAmmo++;
      break;
    }
  }
  // (portal pairs for trick shots were removed: the wall tunnels do that job)
  if (false) {
    for (let tries = 0; tries < 30; tries++) {
      const x1 = 60 + L() * 420, y1 = 560 + L() * 120, x2 = 60 + L() * 420, y2 = 230 + L() * 200;
      if (!free(x1, y1, 60) || !free(x2, y2, 60) || Math.abs(x1 - x2) < 120) continue;
      out.push(...portalPair(x1, y1, x2, y2));
      break;
    }
  }
  for (const o of out) { o.maxHp = o.hp; o.flash = 0; o.hit = -1; }
  st.obstacles = out;
  // every crystal (and switch) must be reachable: remove the obstacle that blocks a crystal until all can be hit
  if (kind !== 'gallery') for (let guard = 0; guard < 10; guard++) {
    const doors = st.obstacles.filter((o) => o.kind === 'door');
    const sw = st.obstacles.filter((o) => o.kind === 'switch');
    doors.forEach((d) => { d.open = true; });
    let stuck = targets.find((t) => !canReach(st, t));
    doors.forEach((d) => { d.open = false; });
    if (!stuck) stuck = sw.find((t) => !canReach(st, t));
    if (!stuck) break;
    let near = null, bd = Infinity;
    for (const o of st.obstacles) { if (o.range || o.kind === 'portal' || o.kind === 'switch' || o.kind === 'door' || o.style === 'vault') continue; const d = Math.hypot(o.x - stuck.x, o.y - stuck.y); if (d < bd) { bd = d; near = o; } }
    if (!near) break;
    st.obstacles = st.obstacles.filter((o) => o !== near);
  }
  if (kind !== 'gallery') {
    const allReachable = () => {
      const doors = st.obstacles.filter((o) => o.kind === 'door');
      doors.forEach((d) => { d.open = true; });
      const ok = targets.every((t) => canReach(st, t));
      doors.forEach((d) => { d.open = false; });
      return ok && st.obstacles.filter((o) => o.kind === 'switch').every((t) => canReach(st, t));
    };
    if (!allReachable()) {
      const hadSwitch = st.obstacles.some((o) => o.kind === 'switch');
      st.obstacles = st.obstacles.filter((o) => !(o.kind === 'switch' || o.kind === 'door' || o.style === 'vault'));
      if (hadSwitch) { st.puzzle.ammo--; st.puzzle.maxAmmo--; }
    }
    if (!allReachable()) st.obstacles = st.obstacles.filter((o) => o.kind !== 'portal');
    if (!allReachable()) st.obstacles = [];
  }
  return st;
}

// Follow one soldier's path for a given angle, with the same rules the game uses: side walls bounce,
// portals teleport, boost pads redirect toward the fort, bumpers turn it back, walls/crates/closed doors stop it,
// and the first crystal or switch it touches is hit. Used by the aim guide and the puzzle solvability check.
export function traceRay(st, angle, sp) {
  const s = st.run.stats;
  const speed = sp || s.speed * (st.puzzle ? 2 : 1);
  let x = CANNON_X + Math.sin(angle) * 40, y = PIVOT_Y - Math.cos(angle) * 40, vx = Math.sin(angle), vy = -Math.cos(angle);
  const pts = [[x, y]];
  const targets = [...(st.puzzle ? st.puzzle.targets.filter((t) => !t.dead && !t.range) : []), ...st.obstacles.filter((o) => o.kind === 'switch' && !o.on)];
  let tp = 0, boosted = false, firstBounce = null, spd = speed, refl = 0, floorB = 0, blockHits = 0, mzs = 0;
  const reflect = !st.puzzle;
  for (let f = 0; f < 600; f++) {
    const stepLen = spd / 60;
    x += vx * stepLen; y += vy * stepLen; tp--;
    const wc = wallContact(st, x, y, 9, vy < 0);
    if (wc && !wc.stone && onSpikes(st, wc.left, y, 9)) { pts.push([x, y]); return { pts, end: 'blocked', x, y, firstBounce, blockHits }; }
    const tun = wc && wc.vertical && onTunnel(st, wc.left, y);
    if (tun) {
      if (refl++ > 10) return { pts, end: 'blocked', x, y, firstBounce, blockHits };
      const ex = tunnelExit(st, tun, y, 9);
      pts.push([x, y], null); x = ex.x; y = ex.y; vx = ex.dir * Math.abs(vx); pts.push([x, y]);
      if (!firstBounce) firstBounce = [x, y];
    } else if (wc && !wc.vertical) {
      // slopes bounce; like a real ball, the new heading is kept from going flatter than the ball can fly
      x += wc.nx * wc.depth; y += wc.ny * wc.depth;
      const dot = vx * wc.nx + vy * wc.ny;
      if (dot < 0) {
        vx -= 2 * dot * wc.nx; vy -= 2 * dot * wc.ny;
        const vm = st.timeLimit ? 0.86 : 0.97; vx = clamp(vx, -vm, vm); vy = (vy > 0 ? 1 : -1) * Math.sqrt(1 - vx * vx);
        pts.push([x, y]); if (!firstBounce) firstBounce = [x, y];
        if (refl++ > 10) return { pts, end: 'blocked', x, y, firstBounce, blockHits };
      }
    } else if (wc) {
      const left = wc.left, wx = left ? wc.wx + 9 : wc.wx - 9;
      if (!onPad(st, left, y)) { pts.push([wx, y]); return { pts, end: 'blocked', x: wx, y, firstBounce, blockHits }; }
      x = wx; vx = (left ? 1 : -1) * Math.abs(vx);
      pts.push([x, y]); if (!firstBounce) firstBounce = [x, y];
    }
    if (reflect && st.timeLimit && vy < 0 && y < topY(st) + 4) {
      if (!st.noFort && Math.abs(x - st.fort.x) < st.fort.w / 2) { pts.push([x, y]); return { pts, end: 'top', x, y, firstBounce, blockHits }; }
      if (refl++ > 8 || !onTopPad(st, x)) { pts.push([x, y]); return { pts, end: 'blocked', x, y, firstBounce, blockHits }; }
      vy = -vy; pts.push([x, y]); if (!firstBounce) firstBounce = [x, y];
    }
    if (reflect && st.timeLimit) {
      let hitB = null;
      for (const e of st.enemies) if (e.block && !e.dead && (e.x - x) * (e.x - x) + (e.y - y) * (e.y - y) < (e.r + 9) * (e.r + 9)) { hitB = e; break; }
      if (hitB) {
        blockHits++;
        if (refl++ > 8) { pts.push([x, y]); return { pts, end: 'block', x, y, firstBounce, blockHits }; }
        const d = Math.hypot(x - hitB.x, y - hitB.y) || 1, nx = (x - hitB.x) / d, ny = (y - hitB.y) / d;
        const dot = vx * nx + vy * ny; if (dot < 0) { vx -= 2 * dot * nx; vy -= 2 * dot * ny; }
        x = hitB.x + nx * (hitB.r + 9.5); y = hitB.y + ny * (hitB.r + 9.5);
        pts.push([x, y]);
        continue;
      }
    }
    if (y < topY(st) - 30) { pts.push([x, y]); return { pts, end: 'top', x, y, firstBounce, blockHits }; }
    if (reflect && vy > 0 && y > CANNON_Y - 60) {
      if (floorB++ >= s.floorBounces) { pts.push([x, y]); return { pts, end: 'blocked', x, y, firstBounce, blockHits }; }
      vy = -vy; pts.push([x, y]);
    }
    for (const o of st.obstacles) {
      if (o.dead || o.kind === 'ring') continue;
      if (o.kind === 'deflector') {
        if (o.idx === 1 || mzs !== o.idx - 1) continue;
        const along = (x - o.x) * o.tx + (y - o.y) * o.ty, dn = (x - o.x) * o.nx + (y - o.y) * o.ny;
        if (Math.abs(along) <= o.half && Math.abs(dn) < 9 && refl < 8) {
          const vn = vx * o.nx + vy * o.ny;
          if (vn * (dn >= 0 ? 1 : -1) < 0 || Math.abs(dn) < 2) {
            refl++; vx -= 2 * vn * o.nx; vy -= 2 * vn * o.ny; mzs = o.idx;
            const sd = dn >= 0 ? 1 : -1; x = o.x + o.tx * along + o.nx * sd * 9.5; y = o.y + o.ty * along + o.ny * sd * 9.5;
            pts.push([x, y]); if (!firstBounce) firstBounce = [x, y];
            break;
          }
        }
        continue;
      }
      if (o.kind === 'portal') {
        if (tp <= 0 && Math.hypot(o.x - x, o.y - y) < o.r) { pts.push([x, y], null); x = o.to.x + vx * (o.to.r + 12); y = o.to.y + vy * (o.to.r + 12); pts.push([x, y]); tp = 21; break; }
        continue;
      }
      if (o.kind === 'boost') {
        if (!boosted && Math.hypot(o.x - x, o.y - y) < o.r + 4) {
          boosted = true;
          spd *= 1.5; const spA = spd;
          if (!st.noFort) { vx = clamp((st.fort.x - x) * 1.4, -spA * 0.7, spA * 0.7) / spA; vy = -Math.sqrt(1 - vx * vx); }
          pts.push([x, y]);
        }
        continue;
      }
      if (o.range) continue;                                   // sliding walls: depends on timing
      if (o.kind === 'bumper' && Math.hypot(o.x - x, o.y - y) < o.r + 9) { pts.push([x, y]); return { pts, end: 'bumper', x, y, firstBounce, blockHits }; }
      const solid = o.kind === 'wall' || o.kind === 'bouncer' || o.kind === 'crate' || o.kind === 'chest' || (o.kind === 'door' && !o.open) || o.kind === 'spikes' || o.kind === 'lava';
      if (solid && Math.abs(o.x - x) < o.w / 2 + 9 && Math.abs(o.y - y) < o.h / 2 + 9) {
        if (reflect && (o.kind === 'bouncer' || (o.kind === 'wall' && o.style !== 'vault'))) {
          if (vy < 0 || y > o.y) continue;                       // one-way: passes up through
          if (refl++ >= 8) { pts.push([x, y]); return { pts, end: 'blocked', x, y, firstBounce, blockHits }; }
          vy = -Math.abs(vy); y = o.y - o.h / 2 - 9.5; pts.push([x, y]); if (!firstBounce && o.kind === 'bouncer') firstBounce = [x, y];
          break;
        }
        if (reflect && o.kind === 'door' && refl < 8) {
          refl++;
          const dx = (x - o.x) / (o.w / 2 + 9), dy = (y - o.y) / (o.h / 2 + 9);
          if (Math.abs(dy) >= Math.abs(dx)) { vy = (dy > 0 ? 1 : -1) * Math.abs(vy); y = o.y + (dy > 0 ? 1 : -1) * (o.h / 2 + 9.5); }
          else { vx = (dx > 0 ? 1 : -1) * Math.abs(vx); x = o.x + (dx > 0 ? 1 : -1) * (o.w / 2 + 9.5); }
          pts.push([x, y]); if (!firstBounce && o.kind === 'bouncer') firstBounce = [x, y];
          break;
        }
        pts.push([x, y]); return { pts, end: 'blocked', x, y, firstBounce, blockHits };
      }
    }
    for (const t of targets) if (Math.hypot(x - t.x, y - t.y) < t.r + 8.5) { pts.push([x, y]); return { pts, end: 'hit', target: t, x, y, firstBounce, blockHits }; }
  }
  return { pts, end: 'top', x, y, firstBounce, blockHits };
}

// Best angle to hit a target in a puzzle (centre of the widest window of angles that work),
// or null if no window is at least ~2 degrees wide: a solution must be comfortable, not pixel-perfect.
export function findShot(st, t) {
  let best = null, cur = [];
  const flush = () => { if (cur.length && (!best || cur.length > best.length)) best = cur; cur = []; };
  for (let a = -1.48; a <= 1.48; a += 0.004) {
    const r = traceRay(st, a);
    if (r.end === 'hit' && r.target === t) cur.push(a); else flush();
  }
  flush();
  return best && best.length * 0.004 >= 0.035 ? best[Math.floor(best.length / 2)] : null;
}
function canReach(st, t) { return findShot(st, t) !== null; }

function updatePuzzle(st, dt) {
  const P = st.puzzle;
  for (const t of P.targets) { t.flash = Math.max(0, (t.flash || 0) - dt * 4); if (t.range && !t.dead) t.x = clamp(t.bx + Math.sin(st.t * t.speed + t.phase) * t.range, LANE_L + 26, LANE_R - 26); }
}

// a soldier touching a target; returns true if the soldier is used up
function puzzleHit(st, u) {
  const P = st.puzzle;
  for (const t of P.targets) {
    if (t.dead) continue;
    const dx = u.x - t.x, dy = u.y - t.y, rr = t.r + u.r;
    if (dx * dx + dy * dy > rr * rr) continue;
    t.flash = 1;
    if (P.kind === 'sequence' && t.order !== P.next) {
      for (const o of P.targets) { o.dead = false; o.hp = o.maxHp; }   // wrong order: everything resets
      P.next = 1;
      ev(st, { t: 'wrong', x: t.x, y: t.y });
      return true;
    }
    t.hp -= u.hp;
    if (t.hp <= 0) {
      t.dead = true; P.next++;
      ev(st, { t: 'crystal', x: t.x, y: t.y });
      if (P.targets.every((o) => o.dead)) { st.result = 'win'; ev(st, { t: 'puzzleDone' }); }
    } else ev(st, { t: 'crystalHit', x: t.x, y: t.y });
    return true;
  }
  return false;
}

export function newStage(run) {
  const def = roomDef(run);
  const d = def.d;
  const mult = def.type === 'boss' ? (def.floor === 0 ? 0.9 : def.floor === 1 ? 0.75 : 0.85) : def.type === 'elite' ? 0.75 : 1;
  const fortHp = Math.round(def.type === 'boss' ? 1.3 * 42 * (def.floor ? 1.3 : 1.12) * Math.pow(1.85, def.floor) : 68 * Math.pow(d, 2.05) * mult);
  const st = {
    run, def, R: makeRng(hashStr(`${run.seed}:${run.floor}:${run.room}:${def.type}:${run.cur ? run.cur.reward : ''}`)), t: 0, players: [], enemies: [], gates: null,
    fort: { hp: fortHp, maxHp: fortHp, flash: 0, shake: 0, shownHp: fortHp, lagHp: fortHp },
    cannon: { x: W / 2, recoil: 0, ang: 0 },
    shotTimer: 0, shotIdx: 0, spawnAcc: 0, surge: run.activeCharge || 0, events: [], result: null, endT: 0,
    overdriveUntil: 0, twinUntil: 0, goldUntil: 0, superUntil: 0, holes: [], bombs: [],
    blocked: 0, waves: [], columns: [], warn: 0, teslaT: 0, tempestT: 0, snapT: 6, pulseT: 3, kills: 0, coins: 0, midasAcc: 0,
    enraged: false, rate: 1.45 * Math.pow(d, 1.38) * (def.type === 'elite' ? 0.8 : def.type === 'boss' ? 0.7 : 1), mix: enemyMix(def),
    grid: Array.from({ length: GC * GR }, () => []), dmgTaken: 0, waveId: 0,
    bossAtk: [],
    phase: 0, shield: null, enemyHaste: 1, stunUntil: 0, stunWarn: 0, pickups: [], pickupTimes: [], shells: [], bolts: [], zones: [], formT: 3, formRows: 0, formStepT: 0,
  };
  if (def.type === 'puzzle') return makePuzzleStage(st);
  if (def.mod && ELITE_MODS[def.mod].regen) st.regenAll = true;   // Mending elite
  st.formOn = def.type === 'elite' || (def.type === 'battle' && def.floor >= 1 && st.R() < 0.45) || (def.boss === 'warden' && false);
  // the fort covers only part of the top: soldiers that miss it fall into the chasm
  // Everything about the room's layout comes from its own seed stream, independent of your board,
  // so the preview you plan with is exactly the room you get.
  const L = st.L = makeRng(hashStr(`${run.seed}:${run.floor}:${run.room}:${def.type}:${run.cur ? run.cur.reward : ''}:layout`));
  st.walls = pickArena(st); st.arena = st.walls ? st.walls.name : 'Hall';
  st.fort.w = def.type === 'boss' ? 280 : def.type === 'elite' ? 215 : 240;
  st.fort.x = st.fort.bx = def.type === 'boss' || (def.floor === 0 && def.room <= 1) ? W / 2 : [185, 270, 355][Math.floor(L() * 3)];
  // enemy Hex sigils: every second soldier that passes dies (a rune on that slot blocks it)
  st.hexSlots = [];
  if (def.type !== 'boss') {
    let hex = def.floor >= 1 && L() < 0.3 + 0.12 * def.floor ? 1 : 0;
    if (def.floor >= 3 && L() < 0.4) hex++;
    const slots = [0, 1, 2, 3, 4, 5, 6, 7, 8].sort(() => L() - 0.5);
    st.hexSlots = slots.slice(0, hex);
  }
  st.pads = makePads(st);
  st.tunnels = makeTunnels(st);
  st.wallSpikes = makeWallSpikes(st);
  // no marching enemies any more: rooms are blocks against a timer, bosses defend with shields and blocks
  st.turrets = []; st.rate = 0; st.formOn = false; st.hexSlots = []; st.bossAtk = [];
  st.gates = makeGates(st);
  st.obstacles = keepLaneOpen(st, makeObstacles(st));
  for (let k = 0; k < (run.stats.extraBars || 0); k++) {
    // extra bars stay off a pad maze's route
    for (let t = 0; t < 12; t++) {
      const x = 110 + ((k * 0.37 + st.L()) % 1) * 320, y = 735 - ((k + t) % 3) * 55;
      if (st.mazePath && st.mazePath.some((p, i) => i > 0 && [x - 55, x, x + 55].some((bx) => segDist(bx, y, st.mazePath[i - 1], p) < 30))) continue;
      st.obstacles.push({ kind: 'bouncer', x, y, w: 110, h: 16 }); break;
    }
  }
  for (const o of st.obstacles) if (o.kind === 'bouncer') { if (run.stats.slideBars) { o.slideBx = o.x; o.slidePh = st.L() * 6.28; } o.w = barFit(st, o, Math.min(260, o.w * (run.stats.barWidth || 1))); }
  if (st.walls) {
    const before = st.obstacles.length, mazeN = st.obstacles.filter((o) => o.kind === 'deflector').length;
    st.obstacles = st.obstacles.filter((o) => o.range || o.slideBx !== undefined || obstacleFits(st, o));
    if (st.obstacles.length < before && st.obstacles.filter((o) => o.kind === 'deflector').length < mazeN) {
      st.obstacles = st.obstacles.filter((o) => o.kind !== 'deflector' && o.kind !== 'ring'); st.mazePath = null; st.mazeAng = undefined;
    }
  }
  if (def.type !== 'boss') topUpTraps(st);
  st.timeLimit = st.timeLeft = roomTime(def, run.stats) + (run.floorTime || 0);
  st.maxBalls = 0; st.blocksBroken = 0;
  st.rowsLeft = def.type === 'boss' || (def.floor === 0 && def.room === 0) ? 0 : 1 + Math.round(def.floor * 1.6) + (def.floor >= 4 ? 1 : 0) + Math.floor(def.room / 3) + (def.type === 'elite' ? (def.floor === 0 ? 1 : 3) : 0);
  st.creep = true; st.turnMode = false; st.turn = 0; st.advanced = 0; st.hurtTurns = 0; st.creepT = 0; st.intentT = INTENT_EVERY;
  if (def.type === 'boss') { capTraps(st); setupMachine(st); applyDefenses(st, BOSSES[def.boss].phases[0].enter || []); st.blocksTotal = 0; pickIntent(st); }
  else {
    st.noFort = true; st.fort.w = 0; st.fort.hp = st.fort.maxHp = 1e9; st.topPad = makeTopPad(st);
    // the block field (top part) stays clear of old-style obstacles so every block can be reached
    st.obstacles = st.obstacles.filter((o) => o.trap || o.kind === 'portal' || o.kind === 'hole' || o.kind === 'spinner' || o.kind === 'saw' || o.kind === 'ring' || o.kind === 'deflector' || o.y >= 600);
    for (const o of st.obstacles) if (o.kind === 'portal' && o.y < 600 && o.to) { o.x = Math.min(Math.max(o.x, 60), 480); }
    capTraps(st);
    makeBlockField(st);
  }
  // floating pickups: shoot them to collect (costs the soldiers that hit them)
  const R = st.R;
  const luck = run.luck || 0;
  let n = def.type === 'boss' ? 1 : def.type === 'elite' ? 2 : R() < 0.55 + 0.06 * luck ? 1 : 0;
  if (R() < 0.15 + 0.05 * luck) n++;
  void n; void R;
  return st;
}

// ---------------- helpers ----------------
const CELL = 36, GC = Math.ceil(W / CELL), GR = Math.ceil(H / CELL);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export function radiusFor(hp) { return Math.min(28, 9.4 + 3.3 * Math.log2(Math.max(1, hp))); }

function mkPlayer(st, x, y, hp, o = {}) {
  const s = st.run.stats, R = st.R;
  if (!o.force && st.players.length >= s.cap) return null;
  const sp = o.sp || s.speed;
  const ang = o.ang || 0;
  const u = {
    team: 0, x, y, py: y, vx: Math.sin(ang) * sp, vx0: Math.sin(ang) * sp, vy: -Math.cos(ang) * sp, sp, hp, maxHp: hp,
    r: o.mini ? 7.2 : o.champ ? 26 : radiusFor(hp), mask: o.mask || 0, depth: o.depth || 0,
    mini: !!o.mini, titan: !!o.titan, champ: !!o.champ, pod: !!o.pod, mom: !!o.mom, charged: o.charged !== undefined ? !!o.charged : R() < s.chargedChance,
    ward: o.ward !== undefined ? !!o.ward : R() < s.wardChance, echo: o.echo !== undefined ? !!o.echo : s.echoAll, bounces: o.bounces || 0,
    burn: o.burn !== undefined ? o.burn : R() < s.burnChance, frost: o.frost !== undefined ? o.frost : R() < s.frostChance,
    golden: !!o.golden, pure: !!o.pure,
    born: st.t, phase: R() * 6.28, dead: false, wave: -1,
  };
  if (!o.pure) {
    if (s.fireBall) u.burn = true;
    if (s.iceBall) u.frost = true;
    if (s.stormBall) u.charged = true;
    if (s.poisonBall) u.poison = true;
    if (s.spectral) u.pierce = s.spectral;
    if (s.bigBall && !o.mini && !o.champ) u.r *= 1 + 0.35 * s.bigBall;
    // ball evolutions (items.js): which balls are the evolved kind
    if (s.evoMeteor && o.mini) u.evo = 'meteor';
    if (s.evoThunder && o.titan) u.evo = 'thunder';
    if (s.evoMidas && o.golden) u.evo = 'midas';
    if (s.evoPlague && u.poison && !u.evo) u.evo = 'plague';
    if (s.evoGlacier && !u.evo) { u.evo = 'glacier'; u.pierce = (u.pierce || 0) + 2; }
    if (s.evoHive && o.mini && !u.evo) { u.evo = 'hive'; u.hp += 2; u.maxHp = u.hp; u.pierce = (u.pierce || 0) + 1; }
    if (s.evoSupernova && !o.mini && !u.evo && R() < 1 / 12) u.evo = 'supernova';
    if (s.evoRailgun && !o.mini && !u.evo) { u.evo = 'railgun'; u.pierce = (u.pierce || 0) + 4; }
    if (s.evoCerberus && !o.mini && !u.evo) u.evo = 'cerberus';
    if (s.evoQuick && !u.evo) { u.evo = 'quick'; u.sp *= 1.3; u.vx *= 1.3; u.vy *= 1.3; u.vx0 = u.vx; }
    if (s.evoSolar && u.burn && !u.evo) u.evo = 'solar';
    if (s.evoBlizzard && u.frost && !u.evo) u.evo = 'blizzard';
    if (s.evoOverload && u.charged && !u.evo) u.evo = 'overload';
    if (s.evoRicochet && !u.evo) u.evo = 'ricochet';
    if (s.evoDiamond && !u.evo) u.evo = 'diamond';
    if (s.evoPrismatic) { const k = Math.floor(R() * 4); if (k === 0) u.burn = true; else if (k === 1) u.frost = true; else if (k === 2) u.charged = true; else u.poison = true; if (!u.evo) u.evo = 'prismatic'; }
  }
  if (!o.pure && s.combos && s.combos.length) {
    // bullet combos: a soldier with one element of a combo has a 50% chance to carry the other too
    for (const c of s.combos) {
      if (c === 'steam' && (u.burn !== u.frost) && R() < 0.5) { u.burn = true; u.frost = true; }
      else if (c === 'plasma' && (u.burn !== u.charged) && R() < 0.5) { u.burn = true; u.charged = true; }
      else if (c === 'cryobolt' && (u.frost !== u.charged) && R() < 0.5) { u.frost = true; u.charged = true; }
      else if (c === 'goldfire' && u.golden) u.burn = true;
    }
  }
  st.players.push(u);
  return u;
}

function mkEnemy(st, type, x, y, extraHp = 0) {
  const e = ENEMY[type], R = st.R;
  const hp = e.hp + extraHp;
  const u = { team: 1, type, x, y, py: y, vx: 0, sp: e.sp * (0.92 + R() * 0.16), hp, maxHp: hp, r: e.r + (extraHp ? Math.min(8, extraHp) : 0), born: st.t, phase: R() * 6.28, dead: false, slowUntil: 0, slowF: 1 };
  st.enemies.push(u);
  return u;
}

function ev(st, e) { st.events.push(e); }

// ---------------- active items ----------------
function densest(st) {
  let best = null, bn = -1;
  for (let k = 0; k < 16 && st.enemies.length; k++) {
    const e = st.enemies[Math.floor(st.R() * st.enemies.length)];
    if (e.dead) continue;
    let n = 0; for (const o of st.enemies) if (!o.dead && Math.abs(o.x - e.x) < 70 && Math.abs(o.y - e.y) < 70) n += o.hp;
    if (n > bn) { bn = n; best = e; }
  }
  return best;
}

// where the aim line first meets a block (or the top of the field): powers land there
export function aimPoint(st, ang = st.cannon.ang) {
  const dx = Math.sin(ang), dy = -Math.cos(ang);
  let x = CANNON_X + dx * 44, y = PIVOT_Y + dy * 44;
  for (let k = 0; k < 240; k++) {
    x += dx * 5; y += dy * 5;
    if (x < laneL(st, y) + 10 || x > laneR(st, y) - 10 || y < topY(st) + 30) break;
    for (const e of st.enemies) if (!e.dead && (e.x - x) * (e.x - x) + (e.y - y) * (e.y - y) < (e.r + 4) * (e.r + 4)) return [x, y];
  }
  y = Math.max(topY(st) + 40, y);
  return [clamp(x, laneL(st, y) + 20, laneR(st, y) - 20), y];
}
// power damage grows with the floor, like block HP
function powerDmg(st, f) { return Math.max(4, Math.round(blockBaseHp(st.def) * f)); }
function useActive(st) {
  const s = st.run.stats, run = st.run, id = run.active;
  ev(st, { t: 'active', id });
  const a = st.cannon.ang;
  if (id === 'a_banner') {
    for (let k = 0; k < s.champCount; k++) {
      const off = (k - (s.champCount - 1) / 2) * 34;
      mkPlayer(st, st.cannon.x + Math.sin(a) * 40 + Math.cos(a) * off, PIVOT_Y - Math.cos(a) * 40 + Math.sin(a) * off, Math.round((22 + st.def.d * 6) * s.champMult), { champ: true, sp: 150, force: true, ang: a });
    }
    ev(st, { t: 'champ', x: st.cannon.x });
  } else if (id === 'a_meteor') {
    const [x, y] = aimPoint(st), dmg = powerDmg(st, 1.6);
    for (const o of st.enemies) if (!o.dead && Math.hypot(o.x - x, o.y - y) < 110 + o.r) { o.hp -= dmg; o.hit = st.t; if (o.hp <= 0) { o.dead = true; st.eDeaths.push([o, 'meteor']); } }
    if (st.def.boss && !st.machine && y < FORT_Y + 80) { st.fort.hp -= dmg * 2; st.fort.flash = 1; }
    hurtCrates(st, x, y, 110, dmg);
    ev(st, { t: 'meteor', x, y });
  } else if (id === 'a_timestop') {
    for (const o of st.enemies) o.freezeUntil = st.t + 5;
    st.timeFreezeUntil = st.t + 5; st.skipAdvance = true;
    ev(st, { t: 'freeze' });
  } else if (id === 'a_overdrive') { if (st.turnMode) st.bigVolley = 3; else st.overdriveUntil = st.t + 4; }
  else if (id === 'a_blackhole') { const [x, y] = aimPoint(st); st.holes.push({ x, y, t: 3, tick: 0, dmg: powerDmg(st, 0.25) }); }
  else if (id === 'a_runesurge') st.superUntil = st.t + 5;
  else if (id === 'a_barrage') {
    const [tx, ty] = aimPoint(st), sx = CANNON_X, sy = CANNON_Y - 60, dmg = powerDmg(st, 0.8);
    for (let k = 0; k < 7; k++) { const f = 0.4 + 0.1 * k; st.bombs.push({ x: sx + (tx - sx) * f, y: sy + (ty - sy) * f, t: 0.5 + k * 0.08, dmg }); }
  }
  else if (id === 'a_twin') { if (st.turnMode) st.twinNext = true; else st.twinUntil = st.t + 6; }
  else if (id === 'a_repair') { healLife(st.run); ev(st, { t: 'heal' }); }
  else if (id === 'a_goldrush') { if (st.turnMode) st.goldNext = true; else st.goldUntil = st.t + 6; }
}

function updateActives(st, dt) {
  for (const h of st.holes) {
    h.t -= dt; h.tick -= dt;
    for (const e of st.enemies) {
      if (e.dead) continue;
      const dx = h.x - e.x, dy = h.y - e.y, d = Math.hypot(dx, dy);
      if (d < 220 && !e.block) { e.x += (dx / (d || 1)) * 160 * dt; e.y += (dy / (d || 1)) * 160 * dt; }
    }
    if (h.tick <= 0) { h.tick = 0.4; for (const e of st.enemies) if (!e.dead && Math.hypot(h.x - e.x, h.y - e.y) < (e.block ? 110 : 60)) { e.hp -= e.block ? (h.dmg || 3) : 1; e.hit = st.t; if (e.hp <= 0) { e.dead = true; st.eDeaths.push([e, 'hole']); } } }
  }
  st.holes = st.holes.filter((h) => h.t > 0);
  for (const b of st.bombs) {
    b.t -= dt;
    if (b.t <= 0) {
      for (const e of st.enemies) if (!e.dead && Math.hypot(e.x - b.x, e.y - b.y) < 70 + e.r) { e.hp -= b.dmg || 4; e.hit = st.t; if (e.hp <= 0) { e.dead = true; st.eDeaths.push([e, 'bomb']); } }
      hurtCrates(st, b.x, b.y, 70, 4);
      ev(st, { t: 'boom', x: b.x, y: b.y, r: 70, cause: 'bomb' });
    }
  }
  st.bombs = st.bombs.filter((b) => b.t > 0);
  st.run.activeCharge = st.surge;
}

function fireRate(st) {
  const s = st.run.stats, run = st.run;
  let r = s.fireRate;
  if (s.bloodlust) r *= 1 + Math.min(s.bloodCap, 0.02 * st.kills * s.bloodlust);
  const late = lowLife(run);
  if (s.glassGod && late) r *= 3;
  if (s.lastStand && late) r *= 1.5;
  if (s.overclock && late) r *= 2;
  if (s.spinUp) r *= 1 + Math.min(0.5, 0.01 * (st.shotIdx || 0));
  if (st.t < st.overdriveUntil) r *= 3;
  if (s.frenzy) r *= 1 + Math.min(0.6, 0.12 * s.frenzy * Math.max(0, (run.coreMax - run.coreHp) / heartOf(run)));
  return r;
}

function volley(st, cx, y, golden = false) {
  const s = st.run.stats, R = st.R;
  for (let k = 0; k < s.shots; k++) {
    const ang = st.cannon.ang + (k - (s.shots - 1) / 2) * s.spread * 2 + (R() - 0.5) * (0.05 + 2 * s.wobble);
    const hp = s.unitHp + (s.vetChance && R() < s.vetChance ? 2 : 0) + (s.glassGod && lowLife(st.run) ? 2 : 0);
    mkPlayer(st, cx + (k - (s.shots - 1) / 2) * 10, y, hp, { ang, force: true, golden });
  }
}

function fire(st) {
  const s = st.run.stats, R = st.R;
  const a = st.cannon.ang;
  const cx = st.cannon.x + Math.sin(a) * 40, y = PIVOT_Y - Math.cos(a) * 40;   // inside the muzzle, on the barrel's axis
  if (st.puzzle) {
    if (st.puzzle.ammo <= 0) return;
    st.puzzle.ammo--;
    // one shot = one soldier on an exact path
    mkPlayer(st, cx, y, Math.max(1, s.unitHp), { ang: a, force: true, sp: s.speed * 2, pure: true, burn: false, frost: false, charged: false, ward: false });
    st.cannon.recoil = 1; ev(st, { t: 'shot', x: cx, y });
    return;
  }
  const i = ++st.shotIdx;
  const before = st.players.length;
  if (s.magazineEvery && i % s.magazineEvery === 0) for (let k = 0; k < 4; k++) mkPlayer(st, cx, y, s.unitHp, { ang: a + (k - 1.5) * 0.12, force: true });
  if (s.scatterEvery && i % s.scatterEvery === 0) for (let k = 0; k < 5; k++) mkPlayer(st, cx, y, 1, { mini: true, sp: s.speed * 1.1, ang: a + (k - 2) * 0.18, depth: 9 });
  if (s.titanEvery && i % s.titanEvery === 0) {
    mkPlayer(st, cx, y, s.titanHp + s.unitHp - 1, { titan: true, sp: s.speed * 0.62, force: true, ang: a });
  } else if (s.broodEvery && i % s.broodEvery === 0) {
    mkPlayer(st, cx, y, 1, { pod: true, sp: s.speed * 1.05, force: true, ang: a });
  } else {
    const golden = (s.jackpot && i % 10 === 0) || (s.goldenEvery && i % s.goldenEvery === 0);
    volley(st, cx, y, golden);
    if (s.mirrorShot) { st.cannon.ang = -a; volley(st, st.cannon.x - Math.sin(a) * 40, y, golden); st.cannon.ang = a; }
    if (s.echo && R() < s.echo) volley(st, cx, y + 16);
    if (st.t < st.twinUntil) volley(st, st.turnMode ? cx + Math.cos(a) * 44 : W - cx, st.turnMode ? y + Math.sin(a) * 44 : y);
  }
  for (let m = 0; m < s.miniPerShot; m++) mkPlayer(st, cx, y, 1, { mini: true, sp: s.speed * s.miniSpeed, ang: a + (R() - 0.5) * 0.5, depth: 99 });
  if ((s.hotBarrel || s.cryoBarrel) && i % 3 === 0) for (let k = before; k < st.players.length; k++) { if (s.hotBarrel) st.players[k].burn = true; if (s.cryoBarrel) st.players[k].frost = true; }
  st.cannon.recoil = 1;
  ev(st, { t: 'shot', x: cx, y });
}

// ---------------- formations: walls of enemies that step down together ----------------
function updateFormations(st, dt) {
  const R = st.R, f = st.def.floor;
  st.formT -= dt;
  if (st.formT <= 0) { st.formT = st.def.type === 'elite' ? 12 : 15; st.formRows = st.def.type === 'elite' ? 2 : 1; st.formStepT = 0; }
  st.formStepT -= dt;
  if (st.formStepT > 0) return;
  st.formStepT = 2;
  let stepped = 0;
  for (const e of st.enemies) if (e.form && !e.dead) { e.fy += 40; stepped++; if (e.fy > 600) e.form = false; }
  if (st.formRows > 0) {
    st.formRows--;
    const n = 5, x0 = st.fort.x - (st.fort.w / 2) - 40;
    for (let k = 0; k < n; k++) {
      const x = clamp(x0 + k * ((st.fort.w + 80) / (n - 1)), LANE_L + 16, LANE_R - 16);
      const type = f >= 1 && st.formRows === 0 && k % 2 === 0 ? 'shield' : st.def.type === 'elite' && k === 2 && f >= 1 ? 'brute' : 'grunt';
      const e = mkEnemy(st, type, x, FORT_Y + 16, type === 'brute' ? f * 2 : (f >= 3 ? 1 : 0));
      e.form = true; e.fy = FORT_Y + 16;
    }
  }
  if (stepped) ev(st, { t: 'formStep' });
}

// An earthquake: every block on the field (boss parts too) takes a share of a normal block's HP.
export function quake(st, k = 1) {
  const s = st.run.stats, dmg = Math.max(1, blockBaseHp(st.def) * s.quakeDmg * k);
  for (const e of st.enemies) {
    if (e.dead || !e.block) continue;
    hurtEnemy(st, e, dmg, 'quake');
    if (s.quakeFire && !e.dead) { e.burnT = 3; e.burnTick = e.burnTick || 0.6; }
  }
  ev(st, { t: 'quake', fire: !!s.quakeFire });
}

// ---------------- special enemy behaviour ----------------
function updateBurns(st, dt) {
  const s = st.run.stats;
  for (const e of st.enemies) {
    if (e.dead || !(e.burnT > 0)) continue;
    e.burnT -= dt; e.burnTick -= dt;
    if (e.burnTick <= 0) {
      e.burnTick = 0.6; hurtEnemy(st, e, s.burnDmg, 'burn');
      // Brushfire: each burn tick may catch a neighbour (more copies, more likely)
      if (s.brushfire && e.block) for (const o of st.enemies) {
        if (o === e || o.dead || !o.block || o.burnT > 0 || Math.hypot(o.x - e.x, o.y - e.y) > 54) continue;
        if (st.R() < 0.35 * s.brushfire) { o.burnT = 3; o.burnTick = 0.6; ev(st, { t: 'spread', x: o.x, y: o.y }); }
      }
    }
  }
  const f = st.fort;
  if (f.burns && f.burns.length) {
    f.burns = f.burns.filter((b) => b > st.t);
    f.burnTick = (f.burnTick || 0.5) - dt;
    if (f.burnTick <= 0 && f.burns.length && f.shieldT <= 0) {
      f.burnTick = 0.5;
      const dmg = f.burns.length * 0.6 * s.burnDmg;
      f.hp -= dmg; f.lastHit = st.t;
      ev(st, { t: 'fortBurn', n: f.burns.length });
    }
  }
}

function updateEnemyTricks(st, dt) {
  const R = st.R;
  updateBurns(st, dt);
  for (const e of st.enemies) {
    if (e.dead) continue;
    if (e.type === 'shaman') {
      e.healT = (e.healT === undefined ? 2 : e.healT) - dt;
      if (e.healT <= 0) {
        e.healT = 2.2;
        let healed = 0;
        for (const o of st.enemies) if (!o.dead && o !== e && o.hp < o.maxHp && Math.hypot(o.x - e.x, o.y - e.y) < 80) { o.hp = Math.min(o.maxHp, o.hp + 1); healed++; }
        if (healed) ev(st, { t: 'enemyHeal', x: e.x, y: e.y });
      }
    } else if (e.type === 'ghost') {
      e.phased = Math.sin(st.t * 2.2 + e.phase) > 0.25;
    } else if (e.type === 'summoner' && e.parked) {
      e.sumT = (e.sumT === undefined ? 2 : e.sumT) - dt;
      if (e.sumT <= 0) { e.sumT = 3.5; for (let k = 0; k < 2; k++) mkEnemy(st, 'grunt', e.x + (k ? 16 : -16), e.y + 12); ev(st, { t: 'summon', x: e.x, y: e.y }); }
    } else if (e.type === 'mortar' && e.parked) {
      e.fireT = (e.fireT === undefined ? 1.5 : e.fireT) - dt;
      if (e.fireT <= 0 && st.players.length) {
        e.fireT = 3.2;
        const tgt = st.players[Math.floor(R() * st.players.length)];
        st.shells.push({ x: tgt.x, y: Math.max(tgt.y - 40, 300), t: 1.1, from: [e.x, e.y] });
        ev(st, { t: 'mortar', x: e.x, y: e.y });
      }
    }
  }
  for (const sh of st.shells) {
    sh.t -= dt;
    if (sh.t <= 0) {
      for (const u of st.players) if (!u.dead && Math.hypot(u.x - sh.x, u.y - sh.y) < 55) hurtPlayer(st, u, 2, 'mortar');
      ev(st, { t: 'boom', x: sh.x, y: sh.y, r: 55, cause: 'enemy' });
    }
  }
  st.shells = st.shells.filter((sh) => sh.t > 0);
}

// Each fort has 1-3 turrets; each one fires its own kind of enemy on its own timer.
export const TURRET_ROLES = {
  swarm: { name: 'Swarm', types: ['grunt', 'runner'], color: '#8E97AA' },
  heavy: { name: 'Heavy', types: ['brute', 'shield', 'splitter', 'warded'], color: '#E0402E' },
  special: { name: 'Special', types: ['bomber', 'shaman', 'charger', 'summoner', 'ghost', 'mortar'], color: '#9A5CFF' },
};
function makeTurrets(st) {
  const def = st.def, mix = st.mix;
  const has = (role) => TURRET_ROLES[role].types.some((t) => mix[t]);
  const roles = ['swarm'];
  if (!(def.floor === 0 && def.room === 0) && has('heavy')) roles.push('heavy');
  if (has('special')) roles.push('special');
  const n = roles.length;
  return roles.map((role, i) => {
    const sub = {};
    for (const t of TURRET_ROLES[role].types) if (mix[t]) sub[t] = mix[t];
    const share = role === 'swarm' ? 0.5 : role === 'heavy' ? 0.3 : 0.2;
    return { role, off: n === 1 ? 0 : (i / (n - 1) - 0.5) * (st.fort.w - 70), mix: sub, share: n === 1 ? 1 : share / (roles.reduce((a, r) => a + (r === 'swarm' ? 0.5 : r === 'heavy' ? 0.3 : 0.2), 0)), acc: -st.R() * 2, x: st.fort.x };
  });
}

function spawnGroup(st, forced, turret) {
  const R = st.R;
  let type = forced;
  if (!type) {
    const entries = Object.entries(turret ? turret.mix : st.mix);
    let tot = 0; for (const [, w] of entries) tot += w;
    let roll = R() * tot; type = 'grunt';
    for (const [k, w] of entries) { roll -= w; if (roll <= 0) { type = k; break; } }
  }
  const n = type === 'grunt' ? 3 + Math.floor(R() * 3) : type === 'runner' ? 2 + Math.floor(R() * 2) : 1;
  const cx = turret ? turret.x : st.fort.x;
  if (turret) turret.flash = 1;
  ev(st, { t: 'spawn', x: cx, role: turret && turret.role });
  // deeper floors: tougher basic enemies, so a 1-HP swarm alone stops being enough
  const extra = type === 'brute' ? Math.floor(st.def.floor * 1.5 + st.def.room / 3) : (type === 'grunt' || type === 'runner') ? (st.def.floor >= 5 ? 2 : st.def.floor >= 3 ? 1 : 0) : 0;
  for (let k = 0; k < n; k++) mkEnemy(st, type, clamp(cx + (R() - 0.5) * 70, LANE_L + 12, LANE_R - 12), FORT_Y + 4 + R() * 16, extra);
  return ENEMY[type].cost * n;
}

// ---------------- damage ----------------
// a block hit by the element it is weak to (shown now and then, not on every hit)
function weakHit(st, e, kind) { if (st.t - (e.weakT || -9) > 0.6) { e.weakT = st.t; ev(st, { t: 'weak', kind, x: e.x, y: e.y }); } }
// damage causes grouped for the end-of-run breakdown
export const DMG_SOURCE = { quake: 'quake', burn: 'fire', fire: 'fire', fire2: 'fire', blast: 'explosions', zap: 'lightning', ice: 'ice', poison: 'poison', thorn: 'thorns', meteor: 'other' };
export const DMG_LABEL = { balls: ['Ball hits', '#35E0B8'], maze: ['Maze copies', '#FFC83D'], fire: ['Fire', '#FF8A2E'], lightning: ['Lightning', '#B57CFF'],
  explosions: ['Explosive blocks', '#FF6B4A'], quake: ['Earthquakes', '#C8A26A'], ice: ['Ice', '#7FD8FF'], poison: ['Poison', '#7FE07A'], thorns: ['Thorns', '#C9D0DC'], other: ['Other', '#8E97C8'] };
function hurtEnemy(st, e, dmg, cause) {
  if (e.dead || e.phased) return;
  if (e.part && st.bossGuard) dmg *= st.bossGuard;   // a guarding boss's parts take less
  if (e.block === 'ice' && (cause === 'burn' || cause === 'fire' || cause === 'fire2')) { dmg *= 2; weakHit(st, e, 'melt'); }
  else if (e.block === 'magma' && cause === 'ice') { dmg *= 2; weakHit(st, e, 'quench'); }
  if (e.part && st.machine && !partOpen(st, e)) { if (st.t - (e.pingT || -9) > 0.35) { e.pingT = st.t; ev(st, { t: 'ping', x: e.x, y: e.y }); } return; }
  // the run's damage breakdown (only what the block actually loses, no overkill)
  if (e.block && dmg > 0) {
    const k = cause === 'fight' ? (st.hitMaze ? 'maze' : 'balls') : DMG_SOURCE[cause] || 'other';
    const by = st.run.dmgBy || (st.run.dmgBy = {});
    by[k] = (by[k] || 0) + Math.min(dmg, Math.max(0, e.hp));
  }
  if (e.type === 'warded' && cause !== 'fight') { e.warded = st.t; return; }
  if (st.run.stats.frozenDouble && st.t < (e.freezeUntil || 0)) dmg *= 2;
  e.hp -= dmg;
  e.hit = st.t;
  if (e.hp <= 0) { e.dead = true; st.eDeaths.push([e, cause]); }
}

function hurtCrates(st, x, y, r, dmg) {
  for (const o of st.obstacles) {
    if (o.dead || o.kind !== 'crate') continue;
    if (Math.abs(o.x - x) < r + o.w / 2 && Math.abs(o.y - y) < r + o.h / 2) { o.hp -= dmg; o.flash = 1; if (o.hp <= 0) breakCrate(st, o); }
  }
}

function explode(st, x, y, r, dmg, cause) {
  hurtCrates(st, x, y, r, dmg);
  for (const e of st.enemies) {
    if (e.dead) continue;
    const dx = e.x - x, dy = e.y - y, rr = r + e.r;
    if (dx * dx + dy * dy < rr * rr) hurtEnemy(st, e, dmg, cause);
  }
  ev(st, { t: 'boom', x, y, r, cause });
}

function chill(st, x, y, r, dur, f) {
  const s = st.run.stats;
  for (const e of st.enemies) {
    if (e.dead || e.type === 'warded') continue;
    const dx = e.x - x, dy = e.y - y, rr = r + e.r;
    if (dx * dx + dy * dy < rr * rr) {
      if (f === 0) e.freezeUntil = st.t + dur;
      else { e.slowUntil = Math.max(e.slowUntil, st.t + dur); e.slowF = s.chill; }
    }
  }
  ev(st, { t: 'chill', x, y, r });
}

function nearestEnemy(st, x, y, range, skip) {
  let best = null, bd = range * range;
  for (const e of st.enemies) {
    if (e.dead || (skip && skip.has(e))) continue;
    const dx = e.x - x, dy = e.y - y, d = dx * dx + dy * dy;
    if (d < bd) { bd = d; best = e; }
  }
  return best;
}

function zap(st, x, y, dmg, jumps, range = 120, mode = null) {
  const pts = [[x, y]];
  const hit = new Set();
  let cx = x, cy = y;
  for (let j = 0; j < jumps; j++) {
    const e = nearestEnemy(st, cx, cy, j === 0 ? range : 95, hit);
    if (!e) break;
    hit.add(e);
    pts.push([e.x, e.y]);
    cx = e.x; cy = e.y;
    if (mode === 'plasma') { e.burnT = 3; e.burnTick = e.burnTick || 0.6; }
    if (mode === 'cryobolt' && e.type !== 'warded') e.freezeUntil = st.t + 1.2;
    hurtEnemy(st, e, dmg, 'zap');
  }
  if (pts.length > 1) ev(st, { t: 'zap', pts, mode });
}

function hurtPlayer(st, u, dmg, cause) {
  if (u.dead) return;
  const s = st.run.stats;
  if (u.ward && cause !== 'silent' && cause !== 'crate') { u.ward = false; u.hit = st.t; ev(st, { t: 'wardPop', x: u.x, y: u.y }); return; }
  if (s.titanHalf && (u.titan || u.champ)) dmg = Math.ceil(dmg / 2);
  u.hp -= dmg;
  u.hit = st.t;
  if (u.hp <= 0) { u.dead = true; st.pDeaths.push([u, cause]); }
  else if (!u.mini && !u.champ) u.r = radiusFor(u.hp);
}

function processDeaths(st) {
  const s = st.run.stats, R = st.R, run = st.run;
  let guard = 0;
  while ((st.pDeaths.length || st.eDeaths.length) && guard++ < 50) {
    const pd = st.pDeaths; st.pDeaths = [];
    for (const [u, cause] of pd) {
      ev(st, { t: 'pdie', x: u.x, y: u.y, r: u.r, burn: u.burn, frost: u.frost });
      if (cause === 'silent') {
        // most balls die on a wall or the ceiling: their death effects go off where they last hit a block
        if (u.pure || u.lht === undefined || st.t - u.lht > 2.5) continue;
        u.x = u.lhx; u.y = u.lhy;
      }
      if (u.burn && u.frost) {
        // Steam Shot
        explode(st, u.x, u.y, s.burnRadius * 1.5, s.burnDmg, 'fire');
        chill(st, u.x, u.y, s.burnRadius * 1.5, 1.2, 0);
        for (const e of st.enemies) if (!e.dead && Math.hypot(e.x - u.x, e.y - u.y) < s.burnRadius * 1.5 + e.r) { e.burnT = 3; e.burnTick = e.burnTick || 0.6; }
        ev(st, { t: 'combo', id: 'steam', x: u.x, y: u.y, r: s.burnRadius * 1.5 });
      } else if (u.burn && u.golden) {
        // Molten Gold
        explode(st, u.x, u.y, s.burnRadius * 2, s.burnDmg + 1, 'fire');
        st.coins += 3; ev(st, { t: 'combo', id: 'goldfire', x: u.x, y: u.y, r: s.burnRadius * 2 });
      } else {
        if (u.burn) explode(st, u.x, u.y, s.burnRadius, s.burnDmg, 'fire');
        if (u.frost) chill(st, u.x, u.y, 55, 2.5);
      }
      if (s.bigBang && (u.titan || u.champ)) explode(st, u.x, u.y, 110, 4, 'fire');
      if (s.zapOnDeath && R() < s.zapOnDeath) zap(st, u.x, u.y, s.zapDmg, 1 + s.zapChain);
      if (s.splitChance && u.depth < s.splitDepth && !u.champ && !u.pod && R() < s.splitChance) {
        for (let k = 0; k < 2; k++) {
          const m = mkPlayer(st, u.x + (k ? 7 : -7), u.y + 4, 1, { mini: true, depth: u.depth + 1, mask: u.mask, sp: s.speed * s.miniSpeed, ang: (k ? 0.35 : -0.35), burn: s.phoenix ? true : undefined });
          if (m) ev(st, { t: 'split', x: m.x, y: m.y });
        }
      }
    }
    const ed = st.eDeaths; st.eDeaths = [];
    for (const [e, cause] of ed) {
      st.kills++; run.totalKills++;
      if (e.block) { blockDied(st, e, cause); st.lastBreak = [e.x, e.y]; ev(st, { t: 'edie', x: e.x, y: e.y, r: e.r, type: 'block', block: e.block, cause, big: !!e.part || e.maxHp >= blockBaseHp(st.def) * 1.5 }); if (s.shatter && (st.t < e.slowUntil || st.t < (e.freezeUntil || 0))) explode(st, e.x, e.y, s.zero ? 80 : 60, s.zero ? 6 : 3, 'ice'); continue; }
      st.coins += gainCoins(run, 0.07 * s.coinMult);
      st.surge = Math.min(1, st.surge + (1 / activeCharge(run)) * s.surgeRate);
      if (st.t < st.goldUntil) { st.coins += gainCoins(run, 1); ev(st, { t: 'coin', x: e.x, y: e.y, n: 1 }); }
      ev(st, { t: 'edie', x: e.x, y: e.y, r: e.r, type: e.type, cause });
      if (s.vampire) {
        run.vampAcc += s.vampire;
        if (run.vampAcc >= 30) { run.vampAcc -= 30; if (run.coreHp < run.coreMax) { healLife(run); ev(st, { t: 'heal' }); } }
      }
      if (e.type === 'bomber') {
        for (const u of st.players) {
          if (u.dead) continue;
          const dx = u.x - e.x, dy = u.y - e.y;
          if (dx * dx + dy * dy < 62 * 62) hurtPlayer(st, u, 3, 'bomb');
        }
        ev(st, { t: 'boom', x: e.x, y: e.y, r: 62, cause: 'enemy' });
      }
      if (e.type === 'splitter') for (let k = 0; k < 3; k++) mkEnemy(st, 'grunt', e.x + (k - 1) * 12, e.y + 6);
      if (s.wildfire && (cause === 'fire' || cause === 'burn')) explode(st, e.x, e.y, s.burnRadius * 0.8, s.burnDmg, 'fire2');
      if (s.shatter && (st.t < e.slowUntil || st.t < (e.freezeUntil || 0))) {
        if (s.zero) { explode(st, e.x, e.y, 72, 2, 'ice'); chill(st, e.x, e.y, 72, 2); } else explode(st, e.x, e.y, 36, 1, 'ice');
      }
    }
  }
}

function padMods(st, u, o) {
  const s = st.run.stats;
  if (s.frostPads) u.frost = true;
  if (s.chargePads) u.charged = true;
  if (s.boostPads && (u.boostN || 0) < 3) { u.boostN = (u.boostN || 0) + 1; u.sp *= 1.12; }
  if (s.freshBounce) u.born = Math.min(st.t, u.born + s.freshBounce);
  if (s.perpetual) u.born = st.t;
  if (s.goldPads) { st.padCoins = (st.padCoins || 0) + 1; if (st.padCoins >= 12 && bonusCoin(st, 1)) { st.padCoins = 0; st.coins += gainCoins(st.run, 1); ev(st, { t: 'coin', x: u.x, y: u.y, n: 1 }); } }
  if (o && s.growBars) o.w = barFit(st, o, Math.min(300, o.w * 1.04));
}
// How wide a bounce bar may be: it never reaches into the side walls (shaped walls included) or into another
// obstacle at the same height. A sliding bar counts its whole slide (80 each way).
function barFit(st, o, want) {
  const pad = 6, cx = o.slideBx !== undefined ? o.slideBx : o.x, slide = o.slideBx !== undefined ? 80 : 0;
  let hw = want / 2;
  for (const yy of [o.y - o.h / 2, o.y + o.h / 2]) {
    const l = st.walls ? laneL(st, yy) : LANE_L, r = st.walls ? laneR(st, yy) : LANE_R;
    hw = Math.min(hw, cx - slide - l - pad, r - (cx + slide) - pad);
  }
  for (const p of st.obstacles) {
    if (p === o || p.dead || Math.abs(p.y - o.y) > (o.h + (p.h || 2 * (p.r || 10))) / 2 + 4) continue;
    const pw = p.w ? p.w / 2 : p.len ? p.len / 2 : p.r || 10, px = p.slideBx !== undefined ? p.slideBx : p.x, ps = p.slideBx !== undefined ? 80 : 0;
    const gap = Math.abs(px - cx) - pw - ps - slide - pad;
    if (gap >= 0) hw = Math.min(hw, Math.max(o.w / 2, gap));   // only limits what lies beside it, never shrinks below its size
  }
  return Math.max(Math.min(want, o.w), 2 * hw);
}

function wallBounce(st, u, left, o) {
  const s = st.run.stats;
  if (u.evo === 'quick') u.qd = Math.min(5, (u.qd || 0) + 1);   // Quicksilver: every wall bounce +1 damage
  padMods(st, u, o);
  u.bounces = (u.bounces || 0) + 1;
  ev(st, { t: 'wall', x: u.x, y: u.y });
  if (s.wallFire) u.burn = true;
  if (s.wallHp && u.bounces <= 3 && !u.champ) { u.hp += 1; u.maxHp = u.hp; if (!u.mini) u.r = radiusFor(u.hp); }
  if (s.wallZap && st.R() < 0.5) zap(st, u.x, u.y, s.zapDmg, 1 + s.zapChain, 260);
  const limit = u.pure ? 0 : u.golden || st.t < st.superUntil ? 99 : s.wallSplits;
  if ((u.splits || 0) < limit && !u.champ && !u.pod) splitSoldier(st, u, left);
}

// One soldier becomes two (or more). Copies inherit everything, including how many splits are used up.
function splitSoldier(st, u, fromLeftWall) {
  const s = st.run.stats, R = st.R, run = st.run;
  u.splits = (u.splits || 0) + 1;
  if (s.momentum && !u.mom) { u.mom = true; u.sp *= 1.35; }
  if (s.gateHp && !u.champ) { u.hp += s.gateHp; u.maxHp = u.hp; if (!u.mini) u.r = radiusFor(u.hp); }
  let copies = 1 + s.mulBonus + (u.goldPad ? 1 : 0);
  if (s.prismChance && R() < s.prismChance) copies += 2;
  if (s.luckyGate && R() < s.luckyGate + 0.03 * (run.luck || 0)) { copies = copies * 2 + 1; ev(st, { t: 'lucky', x: u.x, y: u.y }); }
  const base = Math.asin(clamp(u.vx / u.sp, -0.97, 0.97));
  let made = 0;
  for (let k = 0; k < copies; k++) {
    const fan = (k + 1) * 0.22 * (k % 2 ? -1 : 1);
    const c = copySoldier(st, u, u.x + (fromLeftWall === true ? 6 : fromLeftWall === false ? -6 : 0), u.y + 4, { ang: base + fan });
    if (c) { made++; c.splits = u.splits; c.forked = u.forked; c.golden = u.golden; c.rev = u.rev; c.poison = u.poison; c.pierce = u.pierce; if (u.evo && !c.evo) c.evo = u.evo; if (c.evo === 'cerberus' || c.evo === 'supernova') { c.split3 = true; c.boomed = true; } }
    else if (s.mergeHp) { u.hp += s.mergeHp; u.maxHp = u.hp; if (!u.mini) u.r = radiusFor(u.hp); }
  }
  if (s.midas && made) {
    st.midasAcc += made * s.midas;
    if (st.midasAcc >= 8) { let n = Math.floor(st.midasAcc / 8); st.midasAcc -= n * 8; n = bonusCoin(st, n); st.coins += gainCoins(run, n); ev(st, { t: 'coin', x: u.x, y: u.y, n }); }
  }
  if (s.gateZap && R() < s.gateZap) zap(st, u.x, u.y, s.zapDmg, 1 + s.zapChain, 160);
  if (s.cluster) { const m = mkPlayer(st, u.x, u.y, 1, { mini: true, depth: 9, sp: s.speed * 1.15, ang: (R() - 0.5) * 1.2 }); if (m) m.rev = u.rev; }
  ev(st, { t: 'gate', x: u.x, y: u.y });
}

function copySoldier(st, u, x, y, extra = {}) {
  return mkPlayer(st, clamp(x, laneL(st, y) + 8, laneR(st, y) - 8), y, u.hp, { mask: u.mask, depth: u.depth, mini: u.mini, titan: u.titan, sp: u.sp, mom: u.mom,
    burn: u.burn, frost: u.frost, ang: Math.asin(clamp(u.vx / u.sp, -0.97, 0.97)) + (st.R() - 0.5) * 0.3, ...extra, charged: u.charged, ward: u.ward, echo: u.echo, bounces: u.bounces });
}

function runeEffect(st, u, g) {
  const s = st.run.stats, R = st.R, run = st.run;
  const t = g.cursed ? 'hex' : g.type;
  if (t === 'hex') {
    if (g.count % 2 === 0 && !u.champ) { u.dead = true; st.pDeaths.push([u, 'silent']); }
    ev(st, { t: 'gate', g: g.id, x: u.x, y: g.y, div: true });
    return 0;
  }
  if (u.champ && t !== 'r_fire' && t !== 'r_storm' && t !== 'r_ward') return 0;
  let made = 0;
  if (MULT_RUNES[t] || t === 'r_mirror' || t === 'r_prism') {
    if (u.pod) return 0;
    const m = gateMult(g, s);
    for (let k = 0; k < m - 1; k++) {
      let c;
      if (t === 'r_mirror') c = copySoldier(st, u, W - u.x + (Math.abs(W - 2 * u.x) < 24 ? 30 * (k + 1) : (R() - 0.5) * 16), g.y - 4, { ang: -Math.asin(clamp(u.vx / u.sp, -0.8, 0.8)) });
      else if (t === 'r_prism') c = copySoldier(st, u, u.x, g.y - 4, { ang: k ? 0.5 : -0.5 });
      else c = copySoldier(st, u, u.x + (R() - 0.5) * 26, g.y - 2 - R() * 10);
      if (c) made++;
      else if (s.mergeHp) { u.hp += s.mergeHp; u.maxHp = u.hp; if (!u.mini) u.r = radiusFor(u.hp); }
    }
    if (t === 'r_prism') {
      const half = Math.max(1, Math.ceil(u.hp / 2));
      for (const p of st.players.slice(-made)) { p.hp = half; p.r = radiusFor(half); }
      u.hp = half; u.r = radiusFor(half);
    }
  } else if (t === 'r_brood') { if (mkPlayer(st, u.x, g.y + 6, 1, { mini: true, depth: 99, mask: u.mask, sp: s.speed * s.miniSpeed, ang: (R() - 0.5) * 0.6 })) made++; }
  else if (t === 'r_fire') u.burn = true;
  else if (t === 'r_frost') u.frost = true;
  else if (t === 'r_storm') u.charged = true;
  else if (t === 'r_growth') { u.hp += 1; u.maxHp = u.hp; if (!u.mini) u.r = radiusFor(u.hp); }
  else if (t === 'r_ward') u.ward = true;
  else if (t === 'r_haste') u.sp *= 1.4;
  else if (t === 'r_echo') u.echo = true;
  else if (t === 'r_gold') { g.gold++; if (g.gold % 6 === 0) { st.coins += gainCoins(run, 1); ev(st, { t: 'coin', x: g.x, y: g.y, n: 1 }); } }
  else if (t === 'r_forge') {
    u.dead = true; st.pDeaths.push([u, 'silent']);
    g.forge = (g.forge || 0) + u.hp; g.forgeN = (g.forgeN || 0) + 1;
    if (g.forgeN >= 4) {
      const hp = Math.round(g.forge * 1.5);
      mkPlayer(st, g.x, g.y - g.r - 6, hp, { titan: true, sp: s.speed * 0.7, mask: u.mask | (1 << g.id), force: true });
      g.forge = 0; g.forgeN = 0;
      ev(st, { t: 'forge', x: g.x, y: g.y });
    }
  }
  return made;
}

function passGate(st, u, g) {
  const s = st.run.stats, R = st.R, run = st.run;
  g.flash = 1; g.count++; g.pulse = 1;
  if (s.gateHp && !u.champ && !g.cursed && g.type !== 'hex') { u.hp += s.gateHp; u.maxHp = u.hp; if (!u.mini) u.r = radiusFor(u.hp); }
  if (s.momentum && !u.mom) { u.mom = true; u.sp *= 1.35; }
  let made = runeEffect(st, u, g);
  if (u.dead) return;
  const lucky = s.luckyGate + 0.03 * (run.luck || 0);
  if (g.super || st.t < st.superUntil || (lucky && R() < lucky)) {
    if (!g.super) ev(st, { t: 'lucky', x: u.x, y: g.y });
    const before = st.players.length - made;
    const kids = st.players.slice(before);
    made += runeEffect(st, u, g);
    for (const c of kids) if (!c.dead) made += runeEffect(st, c, g);
  }
  if (s.midas && made) {
    st.midasAcc += made * s.midas;
    if (st.midasAcc >= 8) { let n = Math.floor(st.midasAcc / 8); st.midasAcc -= n * 8; n = bonusCoin(st, n); st.coins += gainCoins(run, n); ev(st, { t: 'coin', x: u.x, y: g.y, n }); }
  }
  if (s.gateZap && R() < s.gateZap) zap(st, u.x, g.y, s.zapDmg, 1 + s.zapChain, 160);
  ev(st, { t: 'gate', g: g.id, x: u.x, y: g.y });
}

function bossAttack(st, a) {
  const R = st.R;
  if (a.k === 'shock') {
    const dmg = st.def.floor === 0 ? 1 : a.dmg;
    const gapW = st.def.floor <= 2 ? 140 : 110;
    const gx = st.nextGap !== undefined ? st.nextGap : W / 2;
    st.nextGap = undefined;
    st.waves.push({ id: st.waveId++, y: FORT_Y + 6, py: FORT_Y + 6, sp: dmg >= 3 ? 260 : 230, dmg, gap: [gx - gapW / 2, gx + gapW / 2] });
    ev(st, { t: 'shock' });
  } else if (a.k === 'escort') {
    const tu = (st.turrets || []).find((q) => q.role === 'heavy') || { x: st.fort.x };
    for (let k = 0; k < (a.n || 1); k++) mkEnemy(st, 'brute', tu.x + (k - ((a.n || 1) - 1) / 2) * 40, FORT_Y + 10, 2 + st.def.floor * 2);
  } else if (a.k === 'burst') {
    const n = st.def.floor === 0 ? 5 : 8;
    for (let k = 0; k < n; k++) mkEnemy(st, 'runner', 60 + k * (420 / (n - 1)) + (R() - 0.5) * 20, FORT_Y + 6 + R() * 12);
    if (st.def.floor > 0 || a.split) mkEnemy(st, 'splitter', 270, FORT_Y + 10, st.def.floor);
    if (a.split) mkEnemy(st, 'splitter', 140 + R() * 260, FORT_Y + 10, st.def.floor);
    ev(st, { t: 'burst' });
  } else if (a.k === 'column') {
    // aim at the thickest part of your army
    let xs = 0, n = 0;
    for (const u of st.players) if (u.y > 300) { xs += u.x; n++; }
    const x = clamp(n ? xs / n + (R() - 0.5) * 60 : st.cannon.x, LANE_L + 48, LANE_R - 48);
    st.columns.push({ x, w: 96, t: 1.0, dmg: a.dmg, flash: 0 });
    if (a.n === 2) {
      const x2 = clamp(x + (R() < 0.5 ? -1 : 1) * (150 + R() * 60), LANE_L + 48, LANE_R - 48);
      st.columns.push({ x: x2, w: 96, t: 1.25, dmg: a.dmg, flash: 0 });
    }
    ev(st, { t: 'warnCol', x });
  } else if (a.k === 'corrupt') {
    const cands = st.run.stats.anchor ? [] : st.gates.filter((g) => g.type !== 'hex' && !g.cursed && !g.curseWarn);
    const g = cands[Math.floor(R() * cands.length)];
    if (g) { g.curseWarn = 1.1; ev(st, { t: 'warnCurse', x: g.x, y: g.y }); }
  } else if (a.k === 'stun') {
    st.stunWarn = 1.1;
    ev(st, { t: 'warnStun' });
  } else if (a.k === 'chainZap') {
    const pool = st.players.filter((u) => !u.dead && !u.champ);
    const pts = [[st.fort.x, FORT_Y - 20]];
    for (let k = 0; k < 7 && pool.length; k++) {
      const u = pool.splice(Math.floor(R() * pool.length), 1)[0];
      pts.push([u.x, u.y]);
      hurtPlayer(st, u, 2, 'bzap');
    }
    if (pts.length > 1) ev(st, { t: 'bzap', pts });
  }
}

// Boss defences: blocks, shields and obstacles that stand between you and the boss.
function applyDefenses(st, list) {
  const R = st.R, f = st.def.floor, fx = st.fort.x;
  const hp = blockBaseHp(st.def) * 0.9;
  st.regenAll = false; st.bossSpeed = 1;
  for (const k of list) {
    if (k === 'wall' || k === 'magmaWall' || k === 'iceWall') {
      const kind = k === 'magmaWall' ? 'magma' : k === 'iceWall' ? (f >= 2 ? 'armor' : 'ice') : 'stone';
      const y = 300 + Math.floor(R() * 2) * 50;
      for (let c = -3; c <= 3; c++) if (R() > 0.15) mkBlock(st, k === 'iceWall' && c % 2 ? 'ice' : kind, W / 2 + c * 50, y, hp);
    }
    if (k === 'plates') for (let c = -2; c <= 2; c++) mkBlock(st, f >= 3 ? 'armor' : 'stone', fx + c * 48, 238, hp * (f >= 3 ? 1.1 : 0.9), { regen: true });
    if (k === 'orbit' || k === 'orbit2') {
      const n = k === 'orbit2' ? 8 : 6, spd = (k === 'orbit2' ? 1.1 : 0.7) * (R() < 0.5 ? 1 : -1);
      for (let i = 0; i < n; i++) mkBlock(st, 'stone', fx, 300, hp * 0.8, { orbit: { ang: (i / n) * Math.PI * 2, spd, rx: 150, ry: 70, cy: 300 } });
    }
    if (k === 'charged') for (let c = -2; c <= 2; c++) mkBlock(st, c % 2 ? 'charged' : 'stone', W / 2 + c * 70, 330, hp);
    if (k === 'shifters') for (let i = 0; i < 6; i++) mkBlock(st, 'shift', BX0 + Math.floor(R() * BCOLS) * BCELL, 300 + Math.floor(R() * 3) * ROW_H, hp);
    if (k === 'shield') { const shp = Math.round(hp * 3); st.shield = { x: fx, w: 170, hp: shp, maxHp: shp, down: 0 }; }
    if (k === 'spinner') st.obstacles.push({ kind: 'spinner', x: 120 + R() * 300, y: 420 + R() * 120, len: 130, ang: R() * 3, spd: (1.2 + 0.3 * f) * (R() < 0.5 ? 1 : -1), phasePiece: true });
    if (k === 'hole') st.obstacles.push({ kind: 'hole', x: R() < 0.5 ? 140 : 400, y: 430 + R() * 100, r: 24, phasePiece: true });
    if (k === 'bars') st.obstacles.push({ kind: 'bouncer', x: 140, y: 560, w: 110, h: 16, phasePiece: true }, { kind: 'bouncer', x: 400, y: 560, w: 110, h: 16, phasePiece: true });
    if (k === 'bumpers') st.obstacles.push({ kind: 'bumper', x: 170, y: 470, r: 20, phasePiece: true }, { kind: 'bumper', x: 370, y: 470, r: 20, phasePiece: true });
    if (k === 'mplates') buildPlates(st);
    if (k === 'row') { const cols = [...Array(BCOLS).keys()].sort(() => R() - 0.5).slice(0, 5 + f); for (const c of cols) { const x = BX0 + c * BCELL; if (!st.enemies.some((e) => !e.dead && Math.hypot(e.x - x, e.y - by0(st)) < 50)) mkBlock(st, pickBlockKind(st, R), x, by0(st), hp * 0.9); } }
    if (k === 'eggs') { const n = 6, spd = 0.6 * (R() < 0.5 ? 1 : -1); for (let i = 0; i < n; i++) mkBlock(st, BOSSES[st.def.boss].machine.eggKind || 'stone', fx, 300, hp * 0.7, { egg: true, shape: 'circle', r: 15, orbit: { ang: (i / n) * Math.PI * 2, spd, rx: 165, ry: 60, cy: 290 } }); }
    if (k === 'sweeper') st.obstacles.push({ kind: 'wall', style: 'barrier', x: W / 2, y: 455, w: 120, h: 22, bx: W / 2, range: 150, speed: 0.9 + 0.1 * f, phase: R() * 6.28, phasePiece: true, maxHp: 0, flash: 0, hit: -1, riseT: st.t });
    if (k === 'regen') st.regenAll = true;
    if (k === 'frenzy') st.bossSpeed = 1.6;
  }
}

// The arena changes at each boss phase: new obstacles, moved bounce pads.
function rebuildArena(st, idx) {
  const R = st.R, f = st.def.floor;
  // drop old phase pieces, keep floor hazards
  st.obstacles = st.obstacles.filter((o) => !o.phasePiece);
  const add = (o) => { o.phasePiece = true; o.maxHp = o.hp; o.flash = 1; o.hit = -1; if (st.machine) o.riseT = st.t; st.obstacles.push(o); };
  const free = (x, y, pad) => st.obstacles.every((o) => Math.hypot(o.x - x, o.y - y) > pad);
  const pieces = idx === 1 ? 3 : 4;
  for (let k = 0, tries = 0; k < pieces && tries < 40; tries++) {
    const x = 80 + R() * 380, y = 330 + R() * 330;
    if (!free(x, y, 80)) continue;
    const q = R();
    if (q < 0.55) add({ kind: 'bouncer', x, y, w: 110, h: 16 });
    else add({ kind: 'crate', x, y, w: 62, h: 30, hp: 6 + 3 * f });
    k++;
  }
  st.obstacles = keepLaneOpen(st, st.obstacles);
  if (false && idx === 2 && !st.run.stats.anchor) {
    // a Hex sigil appears on the field
    const slot = Math.floor(R() * 9);
    if (!st.gates.some((g) => g.slot === slot)) {
      const [x, y] = slotPos(slot);
      st.gates.push({ id: st.gates.length, slot, type: 'hex', bx: x, x, y, r: RUNE_R, w: RUNE_R * 2, flash: 1, count: 0, pulse: 0, temp: true });
    }
  }
  // (the wall pads keep their patrol through boss forms)
  if (false && st.pads) {
    const len = st.pads[0] ? st.pads[0].y1 - st.pads[0].y0 : 90;
    const c = () => [640, 560, 480, 420][Math.floor(R() * 4)];
    st.pads = [true, false].map((left) => { const m = c(); return { left, y0: m - len / 2, y1: m + len / 2 }; });
    if (idx === 2) st.pads.splice(Math.floor(R() * 2), 1);
  }
  ev(st, { t: 'arena', n: idx + 1 });
}

function enterPhase(st, idx) {
  const s = st.run.stats, R = st.R;
  const ph = BOSSES[st.def.boss].phases[idx];
  st.phase = idx;
  st.bossAtk = [];
  if (st.machine) machinePhase(st, idx, ph);
  st.dropIn = !!st.machine;   // what this phase brings drops or rises into place
  // the boss changes form without stopping play: new defences simply appear
  st.shield = null;
  rebuildArena(st, idx);
  applyDefenses(st, ph.enter || []);
  st.dropIn = false;
  for (const e of []) {
    if (e === 'shuffle' && !s.anchor) {
      const pos = st.gates.map((g) => [g.bx, g.y]);
      for (let i = pos.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [pos[i], pos[j]] = [pos[j], pos[i]]; }
      st.gates.forEach((g, i) => { g.bx = pos[i][0]; g.ty = pos[i][1]; });
    }
    if (e === 'shield') { const hp = Math.round(st.fort.maxHp * 0.1); st.shield = { x: W / 2, w: 170, hp, maxHp: hp, down: 0 }; }
    if (e === 'frenzy') st.enemyHaste = 1.3;
    if (e === 'mega') { const m = mkEnemy(st, 'brute', W / 2, FORT_Y + 14, 26 + st.def.floor * 10); m.r = 27; m.mega = true; m.sp *= 0.8; }
  }
  ev(st, { t: 'phase', n: idx + 1, tip: ph.tip });
}

function makePickup(st, type, x, y, hp, life = 13) {
  const R = st.R;
  const stat = type === 'shard' ? ['dmg', 'rate', 'spd'][Math.floor(R() * 3)] : null;
  return { type, stat, bx: x, x, y, hp, maxHp: hp, r: 22, life, phase: R() * 6.28, born: st.t, hit: 0, still: hp === 1 };
}

function collectPickup(st, p) {
  const run = st.run;
  let amount = 0;
  if (p.type === 'clover') { run.luck = (run.luck || 0) + 1; amount = 1; }
  else if (p.type === 'key') { run.keys = (run.keys || 0) + 1; amount = 1; }
  else if (p.type === 'shard' && SHARDS[p.stat]) {
    run.bonus = run.bonus || { dmg: 0, rate: 0, spd: 0 };
    run.bonus[p.stat] += SHARDS[p.stat].add;
    recalc(run);
  } else { amount = 8 + 3 * st.def.floor; st.coins += gainCoins(run, amount); }
  ev(st, { t: 'pickup', type: p.type, stat: p.stat, x: p.x, y: p.y, amount });
}

// ---------------- step ----------------
// ---------------- the creeping field ----------------
// a fresh random row slides in at the top whenever the field has moved down a row's height
function spawnRow(st) {
  const R = st.R, def = st.def, s = st.run.stats;
  st.rowsLeft--;
  if (st.queuedRows && st.queuedRows.length) {   // the next row of the room's formation
    let n = 0;
    for (const b of st.queuedRows.shift()) {
      const x = BX0 + b.c * BCELL, y = by0(st);
      if (blockedByObstacle(st, x, y) || !fitsLane(st, x, y, BLOCK_R * 1.42) || st.enemies.some((e) => !e.dead && Math.abs(e.x - x) < 32 && Math.abs(e.y - y) < 37)) continue;
      mkBlock(st, b.kind, x + b.jx, y, b.hp, b.extra); n++;
    }
    st.blocksTotal = (st.blocksTotal || 0) + n;
    ev(st, { t: 'newRow' });
    return;
  }
  // rows come in with holes: 3 to 7 of the 11 columns on floor 1, fuller on later floors (up to 10)
  // (a boss sends lighter rows, but all the time)
  const n = def.boss ? 2 + Math.floor(R() * 4) : Math.min(10, 3 + Math.floor(def.floor * 0.8) + Math.floor(R() * 5));
  const cols = [...Array(BCOLS).keys()].sort(() => R() - 0.5).slice(0, n);
  st.rowsMade = (st.rowsMade || 0) + 1;
  const base = blockBaseHp(def) * (s.crack || 1) * (def.boss ? 1.0 : 1.2 + 0.08 * st.rowsMade);   // boss rows don't snowball; other new rows come in at the back, tougher than the front
  for (const c of cols) {
    const x = BX0 + c * BCELL, y = by0(st);
    if (!fitsLane(st, x, y, BLOCK_R * 1.42) || st.enemies.some((e) => !e.dead && Math.abs(e.x - x) < 32 && Math.abs(e.y - y) < 37)) continue;
    const kind = pickBlockKind(st, R);
    mkBlock(st, kind, x + (R() - 0.5) * 4, y, base * BLOCKS[kind].hpMul * (0.85 + R() * 0.3), maybeStack(st, R, base));
  }
  st.blocksTotal = (st.blocksTotal || 0) + n;
  ev(st, { t: 'newRow' });
}
function creep(st, dt) {
  const s = st.run.stats;
  // cleared the field early: the next row comes straight away
  if (st.rowsLeft > 0 && st.noFort && !st.enemies.some((e) => e.block && !e.dead)) {
    // cleared the whole field before the next row: a bonus, and the next row comes in straight away
    st.fieldClears = (st.fieldClears || 0) + 1; st.run.fieldClears = (st.run.fieldClears || 0) + 1;
    if (s.aftershock && s.quakeEvery) st.pendingQuake = true;   // the next row gets shaken as it lands
    const n = gainCoins(st.run, (3 + st.def.floor) * s.coinMult);
    st.coins += n;
    ev(st, { t: 'fieldClear', n, k: st.fieldClears });
    st.rowAcc = 0; spawnRow(st);
  }
  st.creepT = (st.creepT || 0) + dt;
  const grace = Math.max(1, 3 - 0.4 * st.def.floor) + 4 * (s.graceTurns || 0) + (st.def.floor === 0 && st.def.room === 0 ? 4 : 0);
  if (st.creepT < grace || st.t < (st.timeFreezeUntil || 0)) return;
  // later floors keep the field full: while it is thin, the next rows slide in faster
  const live = (st.rowsLeft > 0 || st.def.boss) && (st.def.floor >= 1 || st.def.boss) ? st.enemies.reduce((n, e) => n + (e.block && !e.dead && !e.fixed ? 1 : 0), 0) : 99;
  const fill = live < 8 + 4 * st.def.floor ? 1 + 0.3 * st.def.floor : 1;
  const dy = (ascOn(st.def, 2) ? 1.1 : 1) * fill * CREEP * (1.06 + 0.11 * st.def.floor) * s.stepMul * (st.def.boss ? 0.75 : st.def.type === 'elite' ? ((st.def.mod && ELITE_MODS[st.def.mod].creep) || 1.15) : 1) * (st.def.curses.includes('haste') ? 1.25 : 1) * dt;
  advanceBlocks(st, dy);
  // a boss keeps sending rows for the whole fight; other rooms run out
  const crowded = st.def.boss && live >= 22 + 3 * st.def.floor;   // a boss stops sending rows while the field is full
  if ((st.rowsLeft > 0 || st.def.boss) && !crowded) { st.rowAcc = (st.rowAcc || 0) + dy; if (st.rowAcc >= ROW_H) { st.rowAcc -= ROW_H; spawnRow(st); } }
}
function advanceBlocks(st, dy) {
  const run = st.run, s = run.stats;
  st.advanced += dy;
  let breached = 0, lost = 0;
  for (const e of st.enemies) {
    if (e.dead || !e.block || e.orbit || e.fixed) continue;
    e.y += dy; if (e.by !== undefined) e.by += dy;
    // a block that reaches the line hurts you by the number on it
    if (e.y + e.r >= DANGER_Y) { e.dead = true; breached++; const n = dmgOf(run, e.hp); lost += n; ev(st, { t: 'breach', x: e.x, y: e.y, n }); }
  }
  if (!breached) return;
  st.enemies = st.enemies.filter((e) => !e.dead);
  run.coreHp -= lost; run.floorLeaks++; st.hurtTurns++; st.dmgTaken += lost;
  st.flawless = false; ev(st, { t: 'heartLost', n: lost });
  if (run.coreHp <= 0 && s.secondWind && !run.secondWindUsed) { run.secondWindUsed = true; run.coreHp = heartOf(run); ev(st, { t: 'secondwind' }); }
}

// ---------------- boss intents ----------------
// The boss shows its next move and a countdown above the field, so you can plan around it.
export const INTENTS = {
  summon:  { label: 'SUMMON', desc: 'A new row of blocks', color: '#FF9E3D' },
  slam:    { label: 'SLAM', desc: 'All blocks drop 2 steps', color: '#FF5A6A' },
  guard:   { label: 'GUARD', desc: 'Its parts take 40% less damage', color: '#7FB2FF' },
  heal:    { label: 'HEAL', desc: 'Heals 6%', color: '#5CFF9D' },
  fortify: { label: 'FORTIFY', desc: 'Blocks +40% HP', color: '#C9D0DC' },
  shuffle: { label: 'SHUFFLE', desc: 'Blocks teleport', color: '#C38BFF' },
  barrage: { label: 'BARRAGE', desc: 'Drops blocks mid-field', color: '#FF7A2E' },
  // signature moves: each boss has its own (see BOSS_INTENTS and doSignature)
  crates:     { label: 'CRATE VOLLEY', desc: 'Lobs crates that land as armoured blocks', color: '#D8A44A' },
  ram:        { label: 'RAM', desc: 'Rams one column: its blocks drop 2 rows', color: '#FF5A6A' },
  spears:     { label: 'SPEARS', desc: 'Spears at your cannon: shoot them down', color: '#E6E9F2' },
  lay:        { label: 'LAY EGGS', desc: 'Three more eggs circle her', color: '#FFD08A' },
  spit:       { label: 'ACID SPIT', desc: 'A fan of acid at your cannon: shoot it down', color: '#8CE85A' },
  shieldwall: { label: 'SHIELD WALL', desc: 'Kessa walls off half the field', color: '#7FB2FF' },
  volley:     { label: 'VOLLEY', desc: 'Vex fires at your cannon: shoot the shots down', color: '#FF8A5A' },
  crossfire:  { label: 'CROSSFIRE', desc: 'Shots from both walls', color: '#FF5AB4' },
  blade:      { label: 'SAW BLADE', desc: 'A saw rolls wall to wall, eating balls', color: '#E6E9F2' },
  lockdown:   { label: 'LOCKDOWN', desc: 'Bars close across the field', color: '#FF9A3D' },
  eruption:   { label: 'ERUPTION', desc: 'Lava rocks rain on the marked spots', color: '#FF6A1A' },
  lavaflow:   { label: 'LAVA RIVER', desc: 'A river of lava burns balls that cross it', color: '#FF4A1A' },
  icewall:    { label: 'ICE WALL', desc: 'Freezes a whole row', color: '#BFF0FF' },
  blizzard:   { label: 'BLIZZARD', desc: 'Wind pushes your balls sideways', color: '#E6FAFF' },
  icicles:    { label: 'ICICLES', desc: 'Icicles drop on the marked lines', color: '#7FD8FF' },
  lightning:  { label: 'LIGHTNING', desc: 'Strikes the marked columns', color: '#FFE16B' },
  conductors: { label: 'CONDUCTORS', desc: 'Charged blocks appear: break them while its eye is open', color: '#A88BFF' },
  grab:       { label: 'SHADOW HANDS', desc: 'Hands rise and grab balls that pass', color: '#9A7CFF' },
  darkness:   { label: 'DARKNESS', desc: 'The lights go out', color: '#5A4A9A' },
  boulder:    { label: 'BOULDER', desc: 'Hit one enough and it flies back at Ograth', color: '#B8A890' },
  fistslam:   { label: 'FIST SLAM', desc: 'Pounds one column: its blocks drop 2 rows', color: '#FF5A6A' },
  stomp:      { label: 'STOMP', desc: 'Every block is shaken sideways', color: '#C9A070' },
  shell:      { label: 'BIG SHELL', desc: 'A heavy shell at your cannon: shoot it down', color: '#FFC83D' },
  piston:     { label: 'PISTON', desc: 'Shoves a row of blocks sideways', color: '#FF9A3D' },
  swarm:      { label: 'SWARM', desc: 'Bees dive at your cannon: shoot them down', color: '#FFD84D' },
  honey:      { label: 'HONEY', desc: 'Sticky honey slows your balls', color: '#FFB020' },
  pulse:      { label: 'HEARTBEAT', desc: 'A pulse wave throws your balls back', color: '#FF5A78' },
  mimic:      { label: 'ECHO', desc: 'Uses another boss\'s move', color: '#FF8AA0' },
};
const BOSS_INTENTS = {
  gatekeeper: ['crates', 'spears', 'ram', 'summon'],
  broodmother: ['spit', 'lay', 'summon', 'spit'],
  twins: ['volley', 'shieldwall', 'summon'],
  warden: ['blade', 'lockdown', 'summon'],
  pyre: ['eruption', 'lavaflow', 'summon', 'eruption'],
  frostking: ['icicles', 'icewall', 'blizzard', 'summon'],
  stormidol: ['lightning', 'conductors', 'lightning', 'summon'],
  shade: ['grab', 'darkness', 'shuffle', 'summon'],
  colossus: ['boulder', 'fistslam', 'boulder', 'stomp', 'boulder'],
  siege: ['shell', 'piston', 'summon', 'shell'],
  hive: ['swarm', 'honey', 'summon', 'swarm'],
  heart: ['pulse', 'mimic', 'summon', 'mimic'],
};
// each boss sends its own rows: its block kind, in its own formation
const SUMMON_FORM = { gatekeeper: 'wall', broodmother: 'v', twins: 'split', warden: 'line', pyre: 'scatter', frostking: 'line', stormidol: 'cols', shade: 'scatter', colossus: 'heavy', siege: 'wall', hive: 'comb', heart: 'ring' };
function formationCols(st, form, n) {
  const R = st.R, all = [...Array(BCOLS).keys()];
  if (form === 'wall') { const a = Math.floor(R() * (BCOLS - n + 1)); return all.slice(a, a + n); }
  if (form === 'split') { const h = Math.ceil(n / 2); return [...all.slice(0, h), ...all.slice(BCOLS - (n - h))]; }
  if (form === 'v') { const c = 4, out = [c]; for (let k = 1; out.length < n; k++) { out.push(c - k, c + k); } return out.filter((x) => x >= 0 && x < BCOLS).slice(0, n); }
  if (form === 'cols') return all.filter((c) => c % 2 === 0).slice(0, n);
  if (form === 'comb') return all.filter((c) => c % 2 === (st.combFlip = !st.combFlip) % 2 || c % 2 === 1).slice(0, n);
  if (form === 'ring') return [0, 1, 7, 8, 2, 6, 3, 5].slice(0, n);
  return all.sort(() => R() - 0.5).slice(0, n);
}
const SUMMON_KIND = { gatekeeper: 'stone', twins: 'stone', pyre: 'magma', frostking: 'ice', stormidol: 'charged', shade: 'shift', broodmother: 'splitter', colossus: 'armor', warden: 'armor', siege: 'armor', hive: 'regrow', heart: 'absorber' };
// moves a boss only starts using in later phases
const PHASE_INTENTS = { twins: [[], ['crossfire'], ['crossfire', 'crossfire']], gatekeeper: [[], [], ['spears']] };
export function pickIntent(st) {
  let pool = [...(BOSS_INTENTS[st.def.boss] || ['summon', 'slam', 'guard']), ...((PHASE_INTENTS[st.def.boss] || [])[st.phase] || [])];
  if (st.machine) { pool = pool.filter((k) => !st.machine.lost.includes(k)); if (!pool.length) pool = ['guard']; }
  st.intentIdx = ((st.intentIdx ?? -1) + 1 + (st.R() < 0.3 ? 1 : 0)) % pool.length;
  // a boss never slams twice in a row
  if (pool[st.intentIdx] === 'slam' && st.intent === 'slam') st.intentIdx = (st.intentIdx + 1) % pool.length;
  st.intent = pool[st.intentIdx];
}
function doIntent(st, k) {
  const R = st.R, f = st.def.floor, fort = st.fort;
  if (st.machine) { st.machine.act[k] = 1; st.machine.vulnUntil = st.t + 4.5; }   // the pod that runs this move kicks (and a reacting boss opens up)
  const hp = blockBaseHp(st.def) * (0.75 + 0.15 * st.phase);
  if (k === 'summon') {
    const form = SUMMON_FORM[st.def.boss], heavy = form === 'heavy';
    const n = Math.max(3, 4 + st.phase + Math.min(2, Math.floor(f / 2)) - (heavy ? 2 : 0));
    const want = SUMMON_KIND[st.def.boss], kind = want && BLOCKS[want] && BLOCKS[want].floor <= f + 1 ? want : 'stone';   // (its own kind once that kind is unlocked)
    for (const c of formationCols(st, form, n)) {
      const x = BX0 + c * BCELL, y = by0(st);
      if (st.enemies.some((e) => !e.dead && Math.hypot(e.x - x, e.y - y) < 42)) continue;
      mkBlock(st, kind, x, y, hp * BLOCKS[kind].hpMul * (heavy ? 1.7 : 1));
    }
  } else if (k === 'barrage') {
    // lobs a few blocks deep into the field, well below the top rows
    const n = 3 + st.phase + (f >= 3 ? 1 : 0);
    for (let k2 = 0, tries = 0; k2 < n && tries < 30; tries++) {
      const x = BX0 + Math.floor(R() * BCOLS) * BCELL, y = by0(st) + (2 + Math.floor(R() * 4)) * ROW_H;
      if (y > DANGER_Y - 120 || !fitsLane(st, x, y, BLOCK_R * 1.42) || st.enemies.some((e) => !e.dead && Math.hypot(e.x - x, e.y - y) < 50)) continue;
      const b = mkBlock(st, R() < 0.3 ? 'explosive' : 'stone', x, y, hp); b.dropT = st.t; k2++;
    }
    ev(st, { t: 'slam' });
  } else if (k === 'slam') { ev(st, { t: 'slam' }); advanceBlocks(st, TURN_STEP * 2); }
  else if (k === 'guard') st.bossGuard = st.run.stats.anchor ? 1 : 0.6;
  else if (k === 'heal' && !st.run.stats.anchor && (st.heals = (st.heals || 0) + 1) <= 2) { const h = Math.round(fort.maxHp * 0.06); fort.hp = Math.min(fort.maxHp, fort.hp + h); ev(st, { t: 'bossHeal', n: h }); }
  else if (k === 'fortify') { for (const e of st.enemies) if (!e.dead && e.block) { e.maxHp = Math.round(e.maxHp * 1.4); e.hp = Math.round(e.hp * 1.4); } }
  else if (SIGNATURE_MOVES[k]) SIGNATURE_MOVES[k](st);
  else if (k === 'shuffle') {
    for (const e of st.enemies) {
      if (e.dead || !e.block || e.orbit || e.fixed) continue;
      for (let t = 0; t < 8; t++) {
        const nx = BX0 + Math.floor(R() * BCOLS) * BCELL, ny = by0(st) + Math.floor(R() * 6) * ROW_H;
        if (fitsLane(st, nx, ny, e.br || BLOCK_R * 1.42) && !st.enemies.some((o) => o !== e && !o.dead && Math.hypot(o.x - nx, o.y - ny) < 50)) { ev(st, { t: 'blink', x: e.x, y: e.y, x2: nx, y2: ny }); e.x = nx; e.y = ny; break; }
      }
    }
  }
  ev(st, { t: 'intent', k });
}
// ---------------- boss projectiles and warnings ----------------
// Bolts fly at your cannon (or lob onto the field). A ball that touches one is spent on it; a bolt whose health
// runs out pops. An aimed bolt that reaches the cannon costs health and jams it for a moment; a lobbed one turns
// into a block where it lands. Zones are marked on the field first and act when their countdown ends.
const boltHp = (st, k = 1) => Math.max(1, blockBaseHp(st.def) * 0.05 * k);
const boltDmg = (st, k = 1) => Math.max(1, Math.round(blockBaseHp(st.def) * 0.325 * k));
const aimAtCannon = (x, y) => Math.atan2(CANNON_X - x, PIVOT_Y - y);
// Block rooms: now and then the ceiling sheds shards that fall at the cannon (a flash marks where first).
// Pop them with a ball or take the hit. None in the first two rooms; more often and more of them deeper down.
function caveIn(st, dt) {
  const def = st.def, R = st.R;
  if (def.floor === 0 && def.room < 2) return;
  st.caveT = (st.caveT === undefined ? 5 + R() * 4 : st.caveT) - dt;
  if (st.caveT > 0 || st.t < 2) return;
  st.caveT = Math.max(5, 11 - 0.9 * def.floor) + R() * 3;
  const n = 1 + (def.floor >= 2 ? 1 : 0) + (def.floor >= 4 ? 1 : 0) + (def.type === 'elite' ? 1 : 0);
  for (let i = 0; i < n; i++) {
    const x = clamp(laneL(st, CEIL_Y + 12) + 40 + R() * (laneR(st, CEIL_Y + 12) - laneL(st, CEIL_Y + 12) - 80), LANE_L + 30, LANE_R - 30);
    fireBolt(st, x, CEIL_Y + 12, aimAtCannon(x, CEIL_Y + 12), 125 + 12 * def.floor, { delay: 0.9 + i * 0.35, kind: 'icicle', r: 9, hpK: 0.5, dmgK: 0.4 });
  }
  ev(st, { t: 'caveIn' });
}
function fireBolt(st, x, y, ang, sp, o = {}) {
  const hp = boltHp(st, o.hpK || 1);
  st.bolts.push({ x, y, vx: Math.sin(ang) * sp, vy: Math.cos(ang) * sp, r: o.r || 9, hp, maxHp: hp, dmg: boltDmg(st, o.dmgK || 1), kind: o.kind || 'spear', born: st.t, delay: o.delay || 0 });
}
function lobBolt(st, x0, y0, x1, y1, dur, land, o = {}) {
  const hp = boltHp(st, o.hpK || 1.5);
  st.bolts.push({ lob: true, x0, y0, x1, y1, t: 0, dur, x: x0, y: y0, r: o.r || 12, hp, maxHp: hp, kind: o.kind || 'crate', land, born: st.t });
}
// a free field cell for something to land in: rows 2..5 of the block grid, not on a block
function freeCell(st, R, rows = [2, 5]) {
  for (let t = 0; t < 30; t++) {
    const x = BX0 + Math.floor(R() * BCOLS) * BCELL, y = by0(st) + (rows[0] + Math.floor(R() * (rows[1] - rows[0] + 1))) * ROW_H;
    if (y > DANGER_Y - 110 || !fitsLane(st, x, y, BLOCK_R * 1.42) || st.enemies.some((e) => !e.dead && Math.hypot(e.x - x, e.y - y) < 50)) continue;
    if (st.bolts.some((b) => b.lob && Math.hypot(b.x1 - x, b.y1 - y) < 50)) continue;
    return [x, y];
  }
  return null;
}
function hurtByBolt(st, n, x, y) {
  const run = st.run;
  n = dmgOf(run, n); st.flawless = false;
  run.coreHp -= n; st.dmgTaken += n; st.hurtTurns++;
  st.stunUntil = Math.max(st.stunUntil, st.t + 0.45);
  ev(st, { t: 'boltHit', x, y, n }); st.flawless = false; ev(st, { t: 'heartLost', n });
  if (run.coreHp <= 0 && run.stats.secondWind && !run.secondWindUsed) { run.secondWindUsed = true; run.coreHp = heartOf(run); ev(st, { t: 'secondwind' }); }
}
function updateBolts(st, dt) {
  for (const b of st.bolts) {
    if (b.delay > 0) { b.delay -= dt; continue; }
    if (b.lob) {
      b.t += dt; const k = Math.min(1, b.t / b.dur);
      b.x = b.x0 + (b.x1 - b.x0) * k; b.y = b.y0 + (b.y1 - b.y0) * k - Math.sin(k * Math.PI) * 110; b.k = k;
      if (k >= 1) {
        b.dead = true;
        const [kind, hp, extra] = b.land || [];
        if (kind && !st.enemies.some((e) => !e.dead && Math.hypot(e.x - b.x1, e.y - b.y1) < 40)) { const e = mkBlock(st, kind, b.x1, b.y1, hp, extra || {}); e.dropT = st.t; st.blocksTotal = (st.blocksTotal || 0) + 1; }
        ev(st, { t: 'boltLand', x: b.x1, y: b.y1, kind: b.kind });
      }
      continue;
    }
    if (b.back) {
      b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.y <= FORT_Y + 20) {
        b.dead = true; const M = st.machine, lost = st.fort.maxHp * ((M && M.def.boulderWorth) || 0.1);
        if (!M || M.trans <= 0) { st.fort.hp -= capLoss(st, lost, true); st.fort.flash = 1; st.fort.shake = 1; st.bossDmg = (st.bossDmg || 0) + lost; }
        ev(st, { t: 'boulderHit', x: b.x, y: FORT_Y, n: Math.round(lost) });
      }
      continue;
    }
    if (b.wobble) b.vx = Math.sin((st.t - b.born) * b.wobble) * 120 + (b.home ? (CANNON_X - b.x) * 0.9 : 0);
    b.x += b.vx * dt; b.y += b.vy * dt;
    if (b.x < laneL(st, b.y) + b.r) { b.x = laneL(st, b.y) + b.r; b.vx = Math.abs(b.vx); }
    if (b.x > laneR(st, b.y) - b.r) { b.x = laneR(st, b.y) - b.r; b.vx = -Math.abs(b.vx); }
    if (b.y >= CANNON_Y - 26) {
      b.dead = true;
      if (Math.abs(b.x - CANNON_X) < 50) hurtByBolt(st, b.dmg, b.x, b.y); else ev(st, { t: 'boltMiss', x: b.x, y: b.y, kind: b.kind });
      if (b.kind === 'boulder') {   // a boulder you did not send back stays on the field as an armoured block
        st.secretFail = true;
        const x = clamp(Math.round((b.x - BX0) / BCELL) * BCELL + BX0, BX0, BX0 + (BCOLS - 1) * BCELL);
        if (!st.enemies.some((e) => !e.dead && Math.hypot(e.x - x, e.y - 520) < 44)) { const a = mkBlock(st, 'armor', x, 520, blockBaseHp(st.def) * 1.5); a.dropT = st.t; st.blocksTotal = (st.blocksTotal || 0) + 1; }
      }
    }
  }
  if (st.bolts.some((b) => b.dead)) st.bolts = st.bolts.filter((b) => !b.dead);
  for (const z of st.zones) {
    z.t -= dt;
    if (z.t <= 0 && !z.fired) { z.fired = true; ZONE_FIRE[z.kind] && ZONE_FIRE[z.kind](st, z); }
    if (z.t <= -(z.dur || 0)) z.dead = true;
    else if (z.fired && ZONE_HOLD[z.kind]) ZONE_HOLD[z.kind](st, z, dt);
  }
  if (st.zones.some((z) => z.dead)) st.zones = st.zones.filter((z) => !z.dead);
}
// a ball touching a bolt: the ball is spent, the bolt loses health
function ballHitsBolt(st, u) {
  for (const b of st.bolts) {
    if (b.dead || b.delay > 0 || b.back || (b.lob && b.k > 0.92)) continue;
    if (b.kind === 'boulder' && u.boltT && st.t - u.boltT < 0.25) continue;
    const dx = b.x - u.x, dy = b.y - u.y, rr = b.r + u.r;
    if (dx * dx + dy * dy >= rr * rr) continue;
    b.hp -= blockDamage(st, u, b); b.hit = st.t;
    if (b.hp <= 0 && b.kind === 'boulder' && !b.back) {   // hit back at the boss
      b.back = true; b.hp = 1e9; const a = Math.atan2(st.fort.x - b.x, b.y - FORT_Y); b.vx = Math.sin(a) * 420; b.vy = -Math.cos(a) * 420;
      ev(st, { t: 'boulderBack', x: b.x, y: b.y });
    } else if (b.hp <= 0) { b.dead = true; ev(st, { t: 'boltPop', x: b.x, y: b.y, kind: b.kind }); st.coins += gainCoins(st.run, 0.05); }
    if (b.kind === 'boulder') { u.boltT = st.t; return 2; }   // balls bounce off a boulder like off a block
    return 1;
  }
  return false;
}
// what a fired zone does
const ZONE_FIRE = {
  // the ram: every block in the column is driven down two rows; balls in it are crushed
  ram(st, z) {
    const run = st.run; let lost = 0;
    for (const e of st.enemies) {
      if (e.dead || !e.block || e.fixed || e.orbit || Math.abs(e.x - z.x) > z.w / 2) continue;
      e.y += ROW_H * 2; if (e.by !== undefined) e.by = e.y;
      if (e.y + e.r >= DANGER_Y) { e.dead = true; const n = dmgOf(run, e.hp); lost += n; ev(st, { t: 'breach', x: e.x, y: e.y, n }); }
    }
    for (const u of st.players) if (!u.dead && !u.champ && Math.abs(u.x - z.x) < z.w / 2 && u.y < DANGER_Y) { u.dead = true; st.pDeaths.push([u, 'silent']); }
    if (lost) { st.enemies = st.enemies.filter((e) => !e.dead); run.coreHp -= lost; st.dmgTaken += lost; st.hurtTurns++; st.flawless = false; ev(st, { t: 'heartLost', n: lost }); }
    ev(st, { t: 'ramHit', x: z.x });
  },
  // Kessa's shield wall: a barrier across one half of the field for a while
  shieldwall(st, z) {
    st.obstacles.push({ kind: 'wall', style: 'barrier', x: z.x, y: z.y, w: z.w, h: 22, until: st.t + z.dur, phasePiece: true, maxHp: 0, flash: 0, hit: 0 });
    ev(st, { t: 'wallUp', x: z.x, y: z.y });
  },
};
ZONE_FIRE.lockdown = (st, z) => {
  for (const x of z.xs) st.obstacles.push({ kind: 'wall', style: 'barrier', x, y: z.y, w: z.bw, h: 22, until: st.t + z.dur, phasePiece: true, maxHp: 0, flash: 0, hit: 0 });
  ev(st, { t: 'wallUp', x: W / 2, y: z.y });
};
ZONE_FIRE.eruption = (st, z) => {
  const hp = blockBaseHp(st.def) * (0.7 + 0.15 * st.phase);
  for (const [x, y] of z.spots) {
    for (const u of st.players) if (!u.dead && !u.champ && Math.hypot(u.x - x, u.y - y) < 34) { u.dead = true; st.pDeaths.push([u, 'silent']); }
    if (!st.enemies.some((e) => !e.dead && Math.hypot(e.x - x, e.y - y) < 40)) { const e = mkBlock(st, 'magma', x, y, hp * BLOCKS.magma.hpMul); e.dropT = st.t; st.blocksTotal = (st.blocksTotal || 0) + 1; }
    ev(st, { t: 'boltLand', x, y, kind: 'rock' });
  }
  ev(st, { t: 'ramHit', x: W / 2 });
};
ZONE_FIRE.lightning = (st, z) => {
  for (const x of z.xs) {
    for (const u of st.players) if (!u.dead && !u.champ && Math.abs(u.x - x) < z.w / 2) { u.dead = true; st.pDeaths.push([u, 'silent']); }
    if (Math.abs(x - CANNON_X) < z.w / 2 + 30) { st.stunUntil = Math.max(st.stunUntil, st.t + 1.2); ev(st, { t: 'stun' }); }
    ev(st, { t: 'bolt', x, y0: FORT_Y, y1: CANNON_Y });
  }
};
ZONE_FIRE.icewall = (st, z) => {
  const hp = blockBaseHp(st.def) * (0.35 + 0.1 * st.phase);
  for (let c = 0; c < BCOLS; c++) {
    const x = BX0 + c * BCELL;
    if (!fitsLane(st, x, z.y, BLOCK_R * 1.42) || st.enemies.some((e) => !e.dead && Math.abs(e.x - x) < 40 && Math.abs(e.y - z.y) < 40)) continue;
    const e = mkBlock(st, 'ice', x, z.y, hp); e.dropT = st.t; st.blocksTotal = (st.blocksTotal || 0) + 1;
  }
  ev(st, { t: 'freeze', y: z.y });
};
ZONE_FIRE.grab = (st, z) => ev(st, { t: 'hands', spots: z.spots });
ZONE_FIRE.pulse = (st, z) => ev(st, { t: 'pulse', x: z.x, y: z.y });
const ZONE_HOLD = {
  // shadow hands: any ball inside one is taken
  grab(st, z) { for (const u of st.players) if (!u.dead && !u.champ) for (const [x, y] of z.spots) if (Math.hypot(u.x - x, u.y - y) < 30) { u.dead = true; st.pDeaths.push([u, 'silent']); break; } },
  // the heartbeat: a ring that sweeps out from the heart and throws balls back down
  pulse(st, z) {
    const r = (-z.t) * 330, w = 18;
    for (const u of st.players) if (!u.dead && !u.champ && !u.rev) { const d = Math.hypot(u.x - z.x, u.y - z.y); if (Math.abs(d - r) < w) { u.rev = true; u.vx0 = u.vx; } }
    z.r = r;
  },
  // the lava river: balls that cross it burn up (a ball already burning gets through)
  lavaflow(st, z) { for (const u of st.players) if (!u.dead && !u.champ && !u.burn && Math.abs(u.y - z.y) < z.h / 2 && (u.x < z.gap[0] || u.x > z.gap[1])) { u.dead = true; st.pDeaths.push([u, 'silent']); if (st.R() < 0.3) ev(st, { t: 'spiked', x: u.x, y: u.y }); } },
  blizzard(st, z, dt) { for (const u of st.players) if (!u.dead && !u.champ) { u.vx += z.wind * dt; u.vx0 = u.vx; } },
};
const MOVES_3 = {
  grab(st) {
    const n = 2 + st.phase, spots = [];
    for (let i = 0; i < n * 3 && spots.length < n; i++) { const x = 90 + st.R() * (W - 180), y = 420 + st.R() * 140; if (!spots.some((q) => Math.hypot(q[0] - x, q[1] - y) < 90)) spots.push([x, y]); }
    st.zones.push({ kind: 'grab', spots, t: 1.3, warn: 1.3, dur: 4 + st.phase });
  },
  darkness(st) { st.darkUntil = st.t + 5 + st.phase; ev(st, { t: 'darkness' }); },
  boulder(st) {
    if (st.phase >= 2) {   // one huge boulder that needs many balls
      const f = st.fort, left = st.R() < 0.5, x = f.x + (left ? -110 : 110), hp = boltHp(st, 2.2 + 0.6 * st.phase) * 2.5;
      st.bolts.push({ x, y: FORT_Y + 50, vx: (left ? 1 : -1) * 45, vy: 44, r: 40, hp, maxHp: hp, dmg: boltDmg(st, 2.4), kind: 'boulder', huge: true, born: st.t, delay: 0 });
      return;
    }
    if (st.phase >= 1 && !st.twoBoulders) { st.twoBoulders = true; SIGNATURE_MOVES.boulder(st); st.twoBoulders = false; }
    const f = st.fort, left = st.twoBoulders ? false : st.R() < 0.5, x = f.x + (left ? -128 : 128), hp = boltHp(st, 2.2 + 0.6 * st.phase);
    st.bolts.push({ x, y: FORT_Y + 50, vx: (left ? 1 : -1) * 60, vy: 52 + 8 * st.phase, r: 27, hp, maxHp: hp, dmg: boltDmg(st, 1.6), kind: 'boulder', born: st.t, delay: 0 });
  },
  fistslam(st) { SIGNATURE_MOVES.ram(st); },
  stomp(st) {
    for (const e of st.enemies) {
      if (e.dead || !e.block || e.fixed || e.orbit) continue;
      const d = st.R() < 0.5 ? -BCELL : BCELL;
      for (const dx of [d, -d]) { const nx = e.x + dx; if (fitsLane(st, nx, e.y, e.br || BLOCK_R * 1.42) && !st.enemies.some((o) => o !== e && !o.dead && Math.hypot(o.x - nx, o.y - e.y) < 40)) { e.x = nx; if (e.bx !== undefined) e.bx = nx; break; } }
    }
    ev(st, { t: 'ramHit', x: W / 2 });
  },
  shell(st) {
    const x = st.fort.x + 118, hp = boltHp(st, 4 + st.phase);
    st.bolts.push({ x, y: FORT_Y + 50, vx: 0, vy: 0, r: 16, hp, maxHp: hp, dmg: boltDmg(st, 2.2), kind: 'shell', born: st.t, delay: 0.4 });
    const b = st.bolts[st.bolts.length - 1], a = aimAtCannon(x, FORT_Y + 50); b.vx = Math.sin(a) * 120; b.vy = Math.cos(a) * 120;
  },
  piston(st) {
    // the most crowded row slides two cells sideways
    const rows = new Map();
    for (const e of st.enemies) if (!e.dead && e.block && !e.fixed && !e.orbit) { const k = Math.round(e.y / ROW_H); rows.set(k, (rows.get(k) || 0) + 1); }
    let best = null, bv = 0; for (const [k, v] of rows) if (v > bv) { bv = v; best = k; }
    if (best === null) return;
    const dir = st.R() < 0.5 ? -1 : 1;
    const row = st.enemies.filter((e) => !e.dead && e.block && !e.fixed && !e.orbit && Math.round(e.y / ROW_H) === best).sort((a, b) => dir * (b.x - a.x));
    for (const e of row) for (const steps of [2, 1]) { const nx = e.x + dir * steps * BCELL; if (fitsLane(st, nx, e.y, e.br || BLOCK_R * 1.42) && !st.enemies.some((o) => o !== e && !o.dead && Math.hypot(o.x - nx, o.y - e.y) < 40)) { e.x = nx; if (e.bx !== undefined) e.bx = nx; break; } }
    ev(st, { t: 'ramHit', x: W / 2 });
  },
  swarm(st) {
    const f = st.fort, n = 4 + st.phase;
    for (let i = 0; i < n; i++) { const x = f.x + (i % 2 ? 112 : -112); st.bolts.push({ x, y: FORT_Y + 40, vx: 0, vy: 150 + 15 * st.phase, r: 9, hp: boltHp(st, 0.6), maxHp: boltHp(st, 0.6), dmg: boltDmg(st, 0.4), kind: 'bee', born: st.t + i, delay: i * 0.35, wobble: 4 + st.R() * 2, home: true }); }
  },
  honey(st) {
    const n = 2 + st.phase;
    for (let i = 0; i < n; i++) { const c = freeCell(st, st.R, [3, 7]); if (c) st.obstacles.push({ kind: 'tar', x: c[0], y: Math.min(c[1], DANGER_Y + 60), w: 96, h: 44, until: st.t + 8 + 2 * st.phase, phasePiece: true, honey: true, flash: 0 }); }
    ev(st, { t: 'lay', x: st.fort.x });
  },
  pulse(st) { st.zones.push({ kind: 'pulse', x: st.fort.x, y: FORT_Y, t: 0.9, warn: 0.9, dur: 2.2 }); },
  mimic(st) {
    const pool = ['spears', 'spit', 'eruption', 'lightning', 'swarm', 'crossfire', 'icicles', 'boulder'];
    const k = pool[Math.floor(st.R() * pool.length)];
    ev(st, { t: 'echo', k });
    SIGNATURE_MOVES[k](st);
  },
};
const MOVES_2 = {
  blade(st) {
    const f = st.fort, left = st.R() < 0.5;
    st.obstacles.push({ kind: 'saw', x: f.x + (left ? -105 : 105), y: 380 + st.R() * 120, r: 22, spin: 0, roll: (left ? 1 : -1) * (120 + 30 * st.phase), until: st.t + 7 + st.phase, phasePiece: true, flash: 0 });
    ev(st, { t: 'wallUp', x: f.x, y: FORT_Y + 40 });
  },
  lockdown(st) {
    const y = 430 + st.R() * 90, gap = BX0 + (1 + Math.floor(st.R() * (BCOLS - 2))) * BCELL, w = 70;
    // two bars with a gap one cell wide somewhere along them
    const l0 = LANE_L + 6, r1 = LANE_R - 6, a = gap - w / 2, b = gap + w / 2;
    const xs = [], bw = [];
    if (a - l0 > 30) { xs.push((l0 + a) / 2); bw.push(a - l0); }
    if (r1 - b > 30) { xs.push((b + r1) / 2); bw.push(r1 - b); }
    xs.forEach((x, i) => st.zones.push({ kind: 'lockdown', xs: [x], bw: bw[i], x, y, w: bw[i], h: 22, t: 1.2, warn: 1.2, dur: 5 + st.phase }));
  },
  eruption(st) {
    const n = 3 + st.phase, spots = [];
    for (let i = 0; i < n; i++) { const c = freeCell(st, st.R, [1, 6]); if (c && !spots.some((q) => Math.hypot(q[0] - c[0], q[1] - c[1]) < 60)) spots.push(c); }
    st.zones.push({ kind: 'eruption', spots, t: 1.6, warn: 1.6 });
  },
  lavaflow(st) {
    const y = 470 + st.R() * 80, gc = 1 + Math.floor(st.R() * (BCOLS - 2)), gx = BX0 + gc * BCELL;
    st.zones.push({ kind: 'lavaflow', y, h: 24, gap: [gx - BCELL * 0.75, gx + BCELL * 0.75], t: 1.5, warn: 1.5, dur: 5 + st.phase });
  },
  icewall(st) { st.zones.push({ kind: 'icewall', y: by0(st) + ROW_H * (1 + Math.floor(st.R() * 2)), t: 1.2, warn: 1.2 }); },
  blizzard(st) { st.zones.push({ kind: 'blizzard', wind: (st.R() < 0.5 ? -1 : 1) * (90 + 25 * st.phase), t: 0.8, warn: 0.8, dur: 4 + st.phase }); },
  icicles(st) {
    // a line of icicles from the ceiling; the middle ones fall on the cannon
    const n = 4 + st.phase;
    for (let i = 0; i < n; i++) { const x = CANNON_X + (i - (n - 1) / 2) * 46; fireBolt(st, x, FORT_Y + 30, 0, 170 + 20 * st.phase, { delay: 0.9 + i * 0.12, kind: 'icicle', r: 9, dmgK: 0.6 }); }
    st.zones.push({ kind: 'icicles', xs: [...Array(n)].map((_, i) => CANNON_X + (i - (n - 1) / 2) * 46), t: 0.9, warn: 0.9 });
  },
  lightning(st) {
    const rods = st.enemies.filter((e) => e.part === 'rod' && !e.dead).length;
    const n = Math.min(4, 2 + st.phase + rods), xs = [];   // (at most 4: columns must be 60 apart, only ~5 fit)
    // one column always over the cannon on later phases
    if (st.phase >= 1) xs.push(CANNON_X);
    for (let guard = 0; xs.length < n && guard < 60; guard++) { const x = BX0 + Math.floor(st.R() * BCOLS) * BCELL; if (!xs.some((q) => Math.abs(q - x) < 60)) xs.push(x); }
    st.zones.push({ kind: 'lightning', xs, w: 46, t: 1.3, warn: 1.3 });
  },
  conductors(st) {
    const hp = blockBaseHp(st.def) * (0.6 + 0.1 * st.phase), n = 3 + st.phase;
    for (let i = 0; i < n; i++) { const c = freeCell(st, st.R, [1, 4]); if (c) { const e = mkBlock(st, 'charged', c[0], c[1], hp * BLOCKS.charged.hpMul); e.dropT = st.t; st.blocksTotal = (st.blocksTotal || 0) + 1; } }
    ev(st, { t: 'lay', x: st.fort.x });
  },
};
const SIGNATURE_MOVES = {
  crates(st) {
    const f = st.fort, n = 3 + (st.phase >= 1 ? 1 : 0), hp = blockBaseHp(st.def) * (0.75 + 0.15 * st.phase);
    const kind = st.def.floor >= 1 ? 'armor' : 'stone';
    for (let i = 0; i < n; i++) { const c = freeCell(st, st.R); if (c) lobBolt(st, f.x - 92, FORT_Y + 20, c[0], c[1], 1.3 + i * 0.15, [kind, hp * BLOCKS[kind].hpMul]); }
  },
  spears(st) {
    const f = st.fort, n = 3 + st.phase;
    for (let i = 0; i < n; i++) { const x = f.x + (i - (n - 1) / 2) * 40, a = aimAtCannon(x, FORT_Y + 40) + (i - (n - 1) / 2) * 0.05; fireBolt(st, x, FORT_Y + 40, a, 230 + 20 * st.phase, { delay: i * 0.18, kind: 'spear' }); }
  },
  ram(st) {
    // the most crowded column
    let best = 0, bv = -1;
    for (let c = 0; c < BCOLS; c++) { const x = BX0 + c * BCELL, v = st.enemies.filter((e) => !e.dead && e.block && !e.fixed && Math.abs(e.x - x) < BCELL / 2).length + st.R() * 0.5; if (v > bv) { bv = v; best = x; } }
    st.zones.push({ kind: 'ram', x: best, y: (FORT_Y + DANGER_Y) / 2, w: BCELL, h: DANGER_Y - FORT_Y, t: 1.4, warn: 1.4 });
  },
  lay(st) {
    const hp = blockBaseHp(st.def) * (0.75 + 0.15 * st.phase) * 0.7, spd = 0.6 * (st.phase >= 1 ? -1 : 1) * (st.phase >= 1 ? 1.4 : 1);   // later: a second orbit, the other way and faster
    for (let i = 0; i < 3; i++) mkBlock(st, BOSSES[st.def.boss].machine.eggKind || 'stone', st.fort.x, 300, hp, { egg: true, shape: 'circle', r: 15, orbit: { ang: st.R() * 6.28, spd, rx: st.phase >= 1 ? 120 : 165, ry: st.phase >= 1 ? 45 : 60, cy: 290 } });
    ev(st, { t: 'lay', x: st.fort.x });
  },
  spit(st) {
    const f = st.fort, n = 5 + st.phase, base = aimAtCannon(f.x, FORT_Y + 40);
    for (let i = 0; i < n; i++) fireBolt(st, f.x + 70 * (i % 2 ? 1 : -1), FORT_Y + 40, base + (i - (n - 1) / 2) * 0.16, 190 + 15 * st.phase, { kind: 'acid', r: 10, hpK: 0.8 });
  },
  shieldwall(st) {
    const left = st.R() < 0.5, x = left ? (LANE_L + W / 2) / 2 : (W / 2 + LANE_R) / 2;
    st.zones.push({ kind: 'shieldwall', x, y: 470 + st.R() * 60, w: (LANE_R - LANE_L) / 2 - 10, h: 22, t: 1.1, warn: 1.1, dur: 6 + st.phase });
  },
  volley(st) {
    const f = st.fort, n = 3 + st.phase;
    for (let i = 0; i < n; i++) { const x = f.x + 36; fireBolt(st, x, FORT_Y + 40, aimAtCannon(x, FORT_Y + 40) + (st.R() - 0.5) * 0.12, 240, { delay: i * 0.3, kind: 'shot', dmgK: 0.55 }); }
  },
  crossfire(st) {
    const n = 3 + st.phase;
    for (let i = 0; i < n; i++) for (const left of [true, false]) {
      const x = left ? LANE_L + 20 : LANE_R - 20, y = 260 + i * 34;
      fireBolt(st, x, y, aimAtCannon(x, y), 200, { delay: i * 0.25, kind: 'shot', dmgK: 0.45 });
    }
  },
};

Object.assign(SIGNATURE_MOVES, MOVES_2, MOVES_3);

// each boss's enrage is a move that adds pressure, never one that shuts your shots down (no lava river, lockdown, darkness)
const BOSS_ENRAGE = { gatekeeper: 'ram', broodmother: 'lay', twins: 'volley', warden: 'blade', pyre: 'eruption', frostking: 'icicles',
  stormidol: 'lightning', shade: 'summon', colossus: 'boulder', siege: 'shell', hive: 'swarm', heart: 'pulse' };
function bossTurn(st) {
  st.bossGuard = 1;
  if (st.intent) doIntent(st, st.intent);
  pickIntent(st);
  // a long fight turns into a race: from 100 s every other move is the boss's own enrage move (warned at 85 s)
  if (st.t > 85 && !st.enrageWarned) { st.enrageWarned = true; ev(st, { t: 'enrageWarn', name: BOSSES[st.def.boss].name }); }
  if (st.t > 100) { st.enrageN = (st.enrageN || 0) + 1; if (st.enrageN % 2) st.intent = BOSS_ENRAGE[st.def.boss] || 'slam'; if (!st.enraged) { st.enraged = true; ev(st, { t: 'enrage', name: BOSSES[st.def.boss].name }); } }   // every other move
  st.intentT = (st.t < (st.twinRage || 0) ? 0.7 : 1) * (st.champion ? 0.8 : 1) * (st.enraged ? 0.85 : 1) * Math.max(3, (ascOn(st.def, 8) ? 0.85 : 1) * 0.85 * ((st.machine && st.machine.def.every) || INTENT_EVERY) - (st.def.floor ? 1.3 : 1) * st.phase);   // (0.85: bosses act more often)
}

// Boss damage cap (Enter the Gungeon / Dead Cells): a machine loses at most 10% of its health per 3 s, so strong builds
// still see every move; hitting the cap shows STAGGERED. (Replaces the old hidden part-health scaling.)
// Big designed hits (a Warden overheat, a returned boulder, a burst sac) always land in full; they still fill the cap.
function capLoss(st, lost, big = false) {
  if (!st.machine || lost <= 0) return lost;
  const M = st.machine, f = st.fort, cap = f.maxHp * 0.1;
  if (!(st.t < (M.capEnd || 0))) { M.capEnd = st.t + 3; M.capLost = 0; }
  if (big || lost >= f.maxHp * 0.08) { M.capLost += lost; return lost; }   // a kill-rule hit (set, pair, overheat...) is never cut
  const take = Math.max(0, Math.min(lost, cap - M.capLost));
  M.capLost += take;
  if (take < lost && !M.capShown) { M.capShown = M.capEnd; ev(st, { t: 'staggered', x: f.x }); }
  if (st.t >= (M.capShown || 0)) M.capShown = 0;
  return take;
}

// ---------------- boss machines ----------------
// A machine boss is the fort (its hull) plus parts that are blocks fixed to it. Its def (BOSSES[id].machine):
//   w        hull width (balls that reach the top inside it hit the machine; outside, the ceiling takes them)
//   hull     damage multiplier on the hull; the core takes core.mult instead while it is open
//   hp       boss health multiplier
//   sway     how far the machine rocks sideways in each phase
//   core     { mode, w, dx, mult, cover, ... } - mode decides when the core is open:
//              timer      open `open` s every `closed` s (a warning rattle first)
//              charge     charges over `charge` s (faster per live 'rod' part), then stays open `open` s
//              pulse      open for `window` s at the start of every `period` s (a heartbeat)
//              parts      open while every part of role `group` is broken (they regrow after `regrow` s)
//              gap        a shield with a gap `w` wide that sweeps `range` across at `speed`: only the gap lets hits in
//              alternate  two cores at +-dx; one open at a time, swapping every `swap` s
//              decoy      the machine jumps between `spots` every `jump` s; ghost copies stand at the others
//   plates   { n, gap, y, kind, hp }  armour blocks in front of the core; all broken = core open for good (this phase)
//   parts    [{ kind, dx, y, r, shape, role, intent, name, hp, regrow }]  role 'pod' owns a boss move (break it, the move is gone)
//   hatch    seconds: every so often each live egg (from the 'eggs' defence) hatches into a block on the field
// A phase can change any of it: phases[i].core (merged into core), .hull, .sway via phases[i].machine.
function setupMachine(st) {
  const m = BOSSES[st.def.boss].machine;
  if (!m) return;
  st.fort.w = m.w;
  st.fort.hp = st.fort.maxHp = st.fort.shownHp = st.fort.lagHp = Math.round(st.fort.maxHp * (m.hp || 1));
  st.machine = { def: m, core: { ...m.core }, hull: m.hull, openK: 0, t: m.core.closed || 0, warn: 0, exposed: false, lost: [], coreFlash: 0,
    act: {}, charge: 0, alt: 0, altT: m.core.swap || 0, gapX: 0, jumpT: m.core.jump || 0, spot: 0, decoys: [], hatchT: m.hatch || 0, regrow: {}, trans: 0 };
  if (m.core.mode === 'decoy') { st.machine.spot = Math.max(0, m.core.spots.indexOf(0)); st.machine.decoys = m.core.spots.filter((x) => x !== 0).map((x) => W / 2 + x); }
  for (const p of m.parts || []) addPart(st, p);
  // the boss's health goes down only when its numbered parts break: clearing every part about 1.7 times kills it
  const units = (m.parts || []).reduce((a, p) => a + (p.hp || 3), 0) + (m.plates ? m.plates.n * (m.plates.hp || 1.4) : 0);
  st.machine.share = 1 / (1.7 * Math.max(1, units));
  // Champion (after your first win, 1 boss in 5): tougher parts, faster moves, a bigger reward
  st.champion = !!st.run.champOk && st.R() < 0.2;
  if (st.champion) for (const e of st.enemies) if (e.part) { e.hp *= 1.3; e.maxHp *= 1.3; }
  // Ascension 3: the Extreme form starts in its second phase
  st.extremeStart = ascOn(st.def, 3);
  st.flawless = true; st.secretFail = false;
}
// boss parts are the only way to hurt a machine, so they are softer than their size suggests
const PART_HP = 0.5;
// boss parts: a little softer on later floors (more ways to miss), and tougher the more level-ups you have (up to +60%)
const partHp = (st) => (PART_HP / (1 + 0.06 * st.def.floor)) * (st.champion ? 1.3 : 1);   // (Champion bosses: tougher parts)
function addPart(st, p) {
  const hp = blockBaseHp(st.def) * (p.hp || 3) * partHp(st);
  const e = mkBlock(st, p.kind, st.fort.x + p.dx, p.y, hp, { shape: p.shape || 'circle', rot: p.rot || 0, r: p.r || 24, fixed: true, part: p.role || 'pod', dx: p.dx, y0: p.y, intent: p.intent, podName: p.name, spec: p });
  if ((p.shape || 'circle') === 'circle') e.br = p.r || 24;
  return e;
}
function buildPlates(st) {
  const M = st.machine;
  if (!M || !M.def.plates) return;
  const P = M.def.plates, n = P.n, hp = blockBaseHp(st.def) * (P.hp || 1.4) * (1 + 0.25 * st.phase) * partHp(st);
  for (const e of st.enemies) if (e.part === 'plate') e.dead = true;
  st.enemies = st.enemies.filter((e) => !e.dead);
  for (let i = 0; i < n; i++) {
    const dx = (P.dx || 0) + (i - (n - 1) / 2) * (P.gap || 36);
    mkBlock(st, P.kind, st.fort.x + dx, P.y, hp, { shape: P.shape || 'square', rot: P.rot || 0, r: P.r || 17, fixed: true, part: 'plate', dx, y0: P.y });
  }
  M.exposed = false;
  ev(st, { t: 'plates', x: st.fort.x, y: P.y });
}
// Each boss has its own rule for when its parts can be hurt (machine.guard):
//   plates  pods only while the plank plates are down        open  only while the core is open (timer / charge / pulse)
//   side    only the part on the side of the open door       gap   only the part on the side of the gear's gap
//   shell   others only while every 'ice' part is broken     flicker  parts phase in and out
//   react   only for a few seconds after a boss move         set   always, but breaks count only when the whole set is down
export function partOpen(st, e) {
  const M = st.machine;
  if (!M || !e.part) return true;
  if (M.trans > 0) return false;
  const rule = M.def.guard, alive = (role) => st.enemies.some((o) => o.part === role && !o.dead);
  if (M.borrow === 'bank' && st.hitBall && !((st.hitBall.bounces || 0) > 0)) return false;   // the Heart borrowed the Frost King's rule
  if (rule === 'plates') return e.part === 'plate' || !alive('plate');
  if (rule === 'open') return M.openK > 0.6 || M.exposed;
  if (rule === 'side') return (e.dx < 0 ? 0 : 1) === M.alt && M.openK > 0.6;
  if (rule === 'pair' || rule === 'swallow') return true;
  if (rule === 'bank') {   // P1 any bounce or tunnel, P2 a real bounce (no tunnels), P3 two bounces
    const u = st.hitBall; if (!u) return true;
    const b = u.bounces || 0;
    return st.phase >= 2 ? b >= 2 : st.phase >= 1 ? b >= 1 : b > 0 || !!u.tunneled;
  }
  if (rule === 'gap') return Math.abs(M.gapX) > 12 && (st.phase >= 2 || Math.sign(M.gapX) === Math.sign(e.dx));
  if (rule === 'shell') return e.part === 'ice' || !alive('ice');
  if (rule === 'flicker') return Math.sin(st.t * 2.2 + e.dx * 0.05) > -0.15;
  if (rule === 'react') return st.t < (M.vulnUntil || 0);
  return true;
}
// what a hit at x on the machine is worth (0 while it changes form)
function machineHit(st, x) {
  const M = st.machine, f = st.fort, c = M.core;
  if (M.trans > 0) return 0;
  let cx = f.x + (c.dx || 0), open = M.exposed || M.openK > 0.6;
  if (c.mode === 'gap') { cx = f.x + M.gapX; open = true; if (st.phase >= 2 && Math.abs(x - (f.x - M.gapX)) < c.w / 2) cx = f.x - M.gapX; }   // phase 3: a second gap, mirrored
  if (c.mode === 'alternate') {
    const near = Math.abs(x - (f.x - c.dx)) < Math.abs(x - (f.x + c.dx)) ? 0 : 1;
    cx = f.x + (near ? c.dx : -c.dx); open = near === M.alt && M.openK > 0.6;
  }
  if (Math.abs(x - cx) < c.w / 2 && open) {
    M.coreFlash = 1;
    if (st.R() < 0.4) ev(st, { t: 'coreHit', x, y: FORT_Y });
    return c.mult;
  }
  return M.hull;
}
// boss-specific behaviour that is not a move: Pyre's rotating valves, Hive's leaking sacs and the Queen moving fill,
// Siege's second gap (see machineHit / partOpen)
const BOSS_LIVE = {
  pyre(st, dt) {
    if (st.phase < 2) return;
    st.rotT = (st.rotT || 0) + dt;
    if (st.rotT < 3.2) return;
    st.rotT = 0;
    const slots = [-110, 0, 110];
    for (const e of st.enemies) if (e.part === 'valve' && !e.dead) { e.dx = slots[(slots.indexOf(e.dx) + 1) % 3]; e.flash = 1; }
    for (const k in st.machine.regrow) { const r = st.machine.regrow[k]; if (r.spec) r.spec = { ...r.spec }; }
    ev(st, { t: 'rotate', x: st.fort.x });
  },
  hive(st, dt) {
    const sacs = st.enemies.filter((e) => e.part === 'pod' && !e.dead);
    for (const e of sacs) e.fill = Math.max(0, (e.fill || 0) - dt * 0.35);   // sacs leak: focus beats spreading
    if (st.phase >= 2 && sacs.length === 2) {
      st.moveT = (st.moveT || 0) + dt;
      if (st.moveT > 4) { st.moveT = 0; const [a, b] = sacs[0].fill >= sacs[1].fill ? sacs : [sacs[1], sacs[0]]; const m = Math.min(3, b.fill); b.fill -= m; a.fill += m; ev(st, { t: 'absorbed', x: a.x, y: a.y }); }
    }
  },
};
const BOSS_PHASE = {
  gatekeeper(st, idx) {   // the towers swap jobs
    if (idx < 2) return;
    for (const e of st.enemies) if (e.part === 'pod' && !e.dead) e.intent = e.intent === 'ram' ? 'crates' : e.intent === 'crates' ? 'ram' : e.intent;
  },
  heart(st, idx) {   // the final boss borrows the rules of bosses beaten this run
    const beaten = st.run.bossIds || [];
    if (idx === 1 && beaten.includes('frostking')) st.machine.borrow = 'bank';
    if (idx === 2 && beaten.includes('twins')) st.machine.def = { ...st.machine.def, guard: 'pair' };
    ev(st, { t: 'borrow', x: st.fort.x });
  },
};
function updateMachine(st, dt) {
  const M = st.machine, f = st.fort, c = M.core, d = M.def;
  if (BOSS_LIVE[st.def.boss]) BOSS_LIVE[st.def.boss](st, dt);
  M.trans = Math.max(0, M.trans - dt);
  if (M.heat) M.heat = Math.max(0, M.heat - dt * 0.008);
  // the machine rocks sideways (more in later phases); a decoy machine jumps between spots instead
  if (c.mode === 'decoy') {
    M.jumpT -= dt;
    if (M.jumpT <= 0 && !M.trans) {
      M.jumpT = c.jump;
      const old = M.spot; M.spot = (M.spot + 1 + Math.floor(st.R() * (c.spots.length - 1))) % c.spots.length;
      f.bx = W / 2 + c.spots[M.spot];
      ev(st, { t: 'blink', x: W / 2 + c.spots[old], y: FORT_Y - 40, x2: f.bx, y2: FORT_Y - 40 });
    }
    M.decoys = c.spots.filter((_, i) => i !== M.spot).map((s) => W / 2 + s);
    f.x += (f.bx - f.x) * Math.min(1, dt * 12);
  } else f.x = f.bx + Math.sin(st.t * 0.5 * (st.bossSpeed || 1)) * ((d.sway || [0, 40, 60])[st.phase] || 0);
  for (const e of st.enemies) if (e.part) e.immune = !partOpen(st, e);
  for (const e of st.enemies) if (e.part && !e.dead) { e.x = e.bx = f.x + e.dx; e.y = e.y0 + (e.part === 'pod' ? 10 * (M.act[e.intent] || 0) : 0); }
  M.coreFlash = Math.max(0, M.coreFlash - dt * 4);
  for (const k in M.act) M.act[k] = Math.max(0, M.act[k] - dt * 2);
  // broken parts that grow back
  for (const k in M.regrow) {
    M.regrow[k].t -= dt;
    if (M.regrow[k].t <= 0) { const p = M.regrow[k].spec; delete M.regrow[k]; const e = addPart(st, p); e.dropT = st.t; ev(st, { t: 'partBack', x: e.x, y: e.y, name: p.name }); if (p.intent) M.lost = M.lost.filter((q) => q !== p.intent); }
  }
  // armour plates bolt back on a while after the last one broke
  if (M.plateT > 0) { M.plateT -= dt; if (M.plateT <= 0 && d.plates) buildPlates(st); }
  // eggs hatch into blocks
  if (d.hatch) {
    M.hatchT -= dt;
    if (M.hatchT <= 0) {
      M.hatchT = d.hatch;
      const eggs = st.enemies.filter((e) => e.egg && !e.dead);
      for (const e of eggs.slice(0, 3)) { const b = mkBlock(st, st.phase >= 2 ? 'splitter' : 'stone', clamp(e.x, 60, W - 60), by0(st), blockBaseHp(st.def) * 0.8); b.dropT = st.t; if (d.eggWorth) e.dead = true; st.secretFail = true; }
      if (d.eggWorth) st.enemies = st.enemies.filter((e) => !e.dead);
      // she never runs out of eggs for long
      if (d.eggWorth && st.enemies.filter((e) => e.egg && !e.dead).length < 2) SIGNATURE_MOVES.lay(st);
      if (eggs.length) ev(st, { t: 'hatch', x: f.x, n: Math.min(3, eggs.length) });
    }
  }
  // when is the core open?
  let want = M.exposed;
  if (c.mode === 'timer') {
    M.t -= dt;
    if (M.t > 0 && M.t < 0.8 && !M.warn) { M.warn = 1; ev(st, { t: 'coreWarn', x: f.x }); }
    if (M.t <= -c.open) { M.t = c.closed; M.warn = 0; }
    want = want || M.t < 0;
  } else if (c.mode === 'charge') {
    if (M.t < 0) { M.t += dt; want = true; if (M.t >= 0) { M.t = 0; M.charge = 0; } }
    else {
      const rods = st.enemies.filter((e) => e.part === 'rod' && !e.dead).length;
      M.charge += dt / c.charge * (1 + 0.6 * rods);
      if (M.charge >= 1) { M.t = -c.open; M.eyeDmg = 0; ev(st, { t: 'discharge', x: f.x }); }
    }
  } else if (c.mode === 'pulse') want = want || (st.t % c.period) < c.window;
  else if (c.mode === 'parts') want = want || !st.enemies.some((e) => e.part === c.group && !e.dead);
  else if (c.mode === 'gap') { M.gapX = Math.sin(st.t * c.speed) * c.range; want = true; }
  else if (c.mode === 'alternate') { M.altT -= dt; if (M.altT <= 0) { M.altT = c.swap; M.alt = 1 - M.alt; ev(st, { t: 'swap', x: f.x }); } want = true; }
  else if (c.mode === 'decoy') want = true;
  if (M.trans > 0) want = false;
  M.openK = clamp(M.openK + (want ? 3 : -2.5) * dt, 0, 1);
}
function machinePartDown(st, e) {
  const M = st.machine;
  if (!M) return;
  const p = e.spec;
  let units = e.part === 'plate' ? (M.def.plates.hp || 1.4) : (p && p.hp) || 3;
  if (M.def.partWorth !== undefined && e.part !== 'plate') units *= M.def.partWorth;   // parts that run moves but do not hurt it
  let pairRevive = false;
  if (M.def.guard === 'pair') {   // the twins: only when both fall close together; a lone fallen twin gets back up
    const other = st.enemies.find((o) => o !== e && !o.dead && o.part === e.part);
    if (other) { units = 0; pairRevive = true; st.twinRage = st.t + 9; ev(st, { t: 'twinWait', x: e.x, y: e.y, t: 9 }); }   // the survivor rages until both are down
    else {
      units = (M.def.parts || []).reduce((a, q) => a + (q.hp || 3), 0) * 1.25;
      for (const k in M.regrow) M.regrow[k].t = Math.max(M.regrow[k].t, 10);
    }
  }
  if (M.def.guard === 'set') {   // nothing until the whole set is down, then all of it at once (and a bit more)
    const rest = st.enemies.filter((o) => o !== e && !o.dead && o.part === e.part);
    units = rest.length ? 0 : (M.def.parts || []).filter((q) => (q.role || 'pod') === e.part).reduce((a, q) => a + (q.hp || 3), 0) * 1.3;
  }
  const lost = st.fort.maxHp * M.share * units;
  if (lost > 0) { st.fort.hp -= capLoss(st, lost); st.fort.flash = 1; st.fort.shake = 1; st.bossDmg = (st.bossDmg || 0) + lost; ev(st, { t: 'partHit', x: e.x, y: e.y, n: Math.round(lost) }); }
  if (st.run.stats.aftershock && st.run.stats.quakeEvery) st.pendingQuake = true;
  if (e.part === 'plate') {
    if (!st.enemies.some((o) => o !== e && !o.dead && o.part === 'plate')) { M.exposed = true; M.plateT = 12; ev(st, { t: 'coreExposed', x: st.fort.x }); }
    return;
  }
  // every part grows back (so there is always something to break)
  if (p) M.regrow[p.kind + p.dx] = { t: pairRevive ? 9 : M.core.regrow || p.regrow || 14, spec: p };
  if (e.intent) { M.lost.push(e.intent); if (st.intent === e.intent) pickIntent(st); }
  ev(st, { t: 'podDown', x: e.x, y: e.y, name: e.podName || (p && p.name) || '', intent: e.intent, regrow: !!(p && p.regrow) });
  if (M.core.mode === 'parts' && e.part === M.core.group && !st.enemies.some((o) => o !== e && !o.dead && o.part === M.core.group)) ev(st, { t: 'coreExposed', x: st.fort.x });
}
// a new phase: the machine shrugs off hits for a moment while it changes; what it gains drops or rises in
function machinePhase(st, idx, ph) {
  const M = st.machine;
  if (BOSS_PHASE[st.def.boss]) BOSS_PHASE[st.def.boss](st, idx);
  if (ph.core) Object.assign(M.core, ph.core);
  if (ph.hull !== undefined) M.hull = ph.hull;
  M.trans = 1.6; M.warn = 0;
  if (M.core.mode === 'timer') M.t = Math.min(M.t, M.core.closed);
  st.intentT += 1.6;
  ev(st, { t: 'bossTrans', x: st.fort.x, n: idx });
}

// pushes every block back up (Vampire Fang, Time Thief)
function pushBack(st, dy) {
  for (const e of st.enemies) if (!e.dead && e.block && !e.orbit && !e.fixed) {
    let y = Math.max(by0(st) - 10, e.y - dy);
    while (y < e.y && !fitsLane(st, e.x, y, e.br || e.r)) y += 4;
    e.y = Math.min(e.y, y); if (e.by !== undefined) e.by = e.y;
  }
  st.advanced = Math.max(0, st.advanced - dy);
}

export function step(st, dt, input) {
  st.t += dt;
  const run = st.run, s = run.stats, R = st.R;
  for (const g of st.gates) { g.flash = Math.max(0, g.flash - dt * 4); g.pulse = Math.max(0, g.pulse - dt * 6); }
  st.fort.flash = Math.max(0, st.fort.flash - dt * 6);
  st.fort.shake = Math.max(0, st.fort.shake - dt * 5);
  st.fort.shownHp += (Math.max(0, st.fort.hp) - st.fort.shownHp) * Math.min(1, dt * 14);
  if (st.t - (st.fort.lastHit || 0) > 0.35) st.fort.lagHp += (st.fort.shownHp - st.fort.lagHp) * Math.min(1, dt * 5);
  st.cannon.recoil = Math.max(0, st.cannon.recoil - dt * 9);
  for (const c of st.columns) if (c.done) c.flash -= dt * 4;
  st.columns = st.columns.filter((c) => !c.done || c.flash > 0);
  if (st.result) { st.endT += dt; return; }

  st.pDeaths = []; st.eDeaths = [];

  // cannon
  st.cannon.x = CANNON_X;
  const want = typeof input.angle === 'number' ? input.angle : Math.atan2((input.aimX ?? CANNON_X) - CANNON_X, CANNON_Y - (st.aimY || 300));
  const ta = clamp(want, -1.48, 1.48);
  st.cannon.ang += clamp(ta - st.cannon.ang, -6 * dt, 6 * dt);
  if (st.puzzle) { if (input.shoot && !st.result) { st.cannon.ang = ta; fire(st); } }
  else if (input.firing && st.t >= st.stunUntil && !(st.t < (st.transformUntil || 0))) {
    st.shotTimer -= dt;
    let guard = 0;
    while (st.shotTimer <= 0 && guard++ < 4) { fire(st); st.shotTimer += 1 / fireRate(st); }
  } else st.shotTimer = Math.max(0, st.shotTimer - dt);
  updateActives(st, dt);

  // gates
  for (const g of st.gates) { g.x += (g.bx - g.x) * Math.min(1, dt * 3); if (g.ty) g.y += (g.ty - g.y) * Math.min(1, dt * 3); }

  // enemy spawns
  if (st.t > 1.2) {
    let rate = st.rate;
    if (st.t > 30 && rate > 0) { rate *= 1 + 0.04 * (st.t - 30); if (!st.enraged) { st.enraged = true; ev(st, { t: 'enrage' }); } }
    const total = rate * (st.formOn ? 0.5 : 1) * dt;
    for (const tu of st.turrets) {
      tu.acc += total * tu.share;
      let guard = 0;
      while (tu.acc > 0 && guard++ < 4) tu.acc -= spawnGroup(st, null, tu);
    }
    if (st.formOn) updateFormations(st, dt);
  }
  updateEnemyTricks(st, dt);

  // bosses
  st.warn = 0;
  for (const a of st.bossAtk) {
    a.t -= dt;
    if (a.k === 'shock' && a.t <= 1.2) {
      if (!a.warned) { a.warned = true; st.nextGap = LANE_L + 70 + st.R() * (LANE_R - LANE_L - 140); ev(st, { t: 'warn' }); }
      st.warn = 1;
    }
    if (a.t <= 0) { a.t = a.every; a.warned = false; bossAttack(st, a); }
  }
  if (st.def.boss) {
    const phases = BOSSES[st.def.boss].phases, next = phases[st.phase + 1];
    if (st.extremeStart && st.phase === 0 && st.t > 0.8) { st.extremeStart = false; enterPhase(st, 1); }
    else if (next && st.fort.hp > 0 && st.fort.hp / st.fort.maxHp <= next.at) enterPhase(st, st.phase + 1);
  }
  st.fort.shieldT = Math.max(0, (st.fort.shieldT || 0) - dt);
  if (st.def.boss && st.phase >= 1 && !st.machine) st.fort.x = st.fort.bx + Math.sin(st.t * (0.35 + 0.15 * st.phase) * (st.bossSpeed || 1)) * 110;
  if (st.machine) updateMachine(st, dt);
  if (st.bolts.length || st.zones.length) updateBolts(st, dt);
  for (const tu of st.turrets || []) { tu.x = st.fort.x + tu.off; tu.flash = Math.max(0, (tu.flash || 0) - dt * 3); }
  if (st.stunWarn > 0) { st.stunWarn -= dt; if (st.stunWarn <= 0) { st.stunUntil = st.t + 1.6; ev(st, { t: 'stun' }); } }
  for (const g of st.gates) {
    if (g.curseWarn) { g.curseWarn -= dt; if (g.curseWarn <= 0) { g.curseWarn = 0; g.cursed = true; g.curseT = 4.5; ev(st, { t: 'curse', x: g.x, y: g.y }); } }
    else if (g.cursed) { g.curseT -= dt; if (g.curseT <= 0) g.cursed = false; }
  }
  const sh = st.shield;
  if (sh) {
    sh.x = st.fort.x + Math.sin(st.t * 0.9) * Math.max(20, st.fort.w / 2 - sh.w / 2 + 30);
    if (sh.down) { sh.down -= dt; if (sh.down <= 0) { sh.down = 0; sh.hp = sh.maxHp; ev(st, { t: 'shieldUp' }); } }
  }
  // pickups
  while (st.pickupTimes.length && st.t >= st.pickupTimes[0]) {
    st.pickupTimes.shift();
    const luck = run.luck || 0;
    const wc = PICKUPS.coins.w, wl = PICKUPS.clover.w, ws = PICKUPS.shard.w + 4 * luck, wk = PICKUPS.key.w + 2 * luck;   // luck favours shards and keys
    const roll = R() * (wc + wl + ws + wk);
    const type = roll < wc ? 'coins' : roll < wc + wl ? 'clover' : roll < wc + wl + ws ? 'coins' : 'key';
    const hp = 10 + 5 * st.def.floor + (type === 'coins' ? 0 : 6);
    const bx = 90 + R() * (W - 180);
    st.pickups.push(makePickup(st, type, bx, R() < 0.5 ? 222 : 760, hp));
    ev(st, { t: 'pickupSpawn' });
  }
  for (const p of st.pickups) { if (!p.still) p.x = clamp(p.bx + Math.sin(st.t * 0.9 + p.phase) * 110, laneL(st, p.y) + 30, laneR(st, p.y) - 30); p.life -= dt; }
  st.pickups = st.pickups.filter((p) => p.life > 0 && !p.taken);
  for (const w of st.waves) { w.py = w.y; w.y += w.sp * dt; }
  for (const c of st.columns) {
    if (c.done) continue;
    c.t -= dt;
    if (c.t <= 0) {
      c.done = true; c.flash = 1;
      for (const u of st.players) if (!u.dead && Math.abs(u.x - c.x) < c.w / 2 + u.r * 0.5) hurtPlayer(st, u, c.dmg, 'column');
      ev(st, { t: 'column', x: c.x });
    }
  }

  // item timers
  if (st.pendingQuake) { st.pendingQuake = false; quake(st, 0.6); }
  if (s.quakeEvery && !st.result) { st.quakeT = (st.quakeT ?? s.quakeEvery * s.quakeFast) - dt; if (st.quakeT <= 0) { st.quakeT = s.quakeEvery * s.quakeFast; quake(st); } }
  if (s.teslaEvery) { st.teslaT -= dt; if (st.teslaT <= 0) { st.teslaT = s.teslaEvery; zap(st, st.cannon.x, CANNON_Y - 50, s.zapDmg, 2 + s.zapChain, 420); } }
  if (s.tempest) {
    st.tempestT -= dt;
    if (st.tempestT <= 0 && st.enemies.length) {
      st.tempestT = 4;
      let best = null, bn = -1;
      for (let k = 0; k < 12; k++) {
        const e = st.enemies[Math.floor(R() * st.enemies.length)];
        if (e.dead) continue;
        let n = 0; for (const o of st.enemies) if (!o.dead && Math.abs(o.x - e.x) < 50 && Math.abs(o.y - e.y) < 50) n++;
        if (n > bn) { bn = n; best = e; }
      }
      if (best) { ev(st, { t: 'strike', x: best.x, y: best.y }); zap(st, best.x, best.y - 1, s.zapDmg + 1, 5 + s.zapChain, 10); }
    }
  }
  if (s.coldSnap) { st.snapT -= dt; if (st.snapT <= 0) { st.snapT = 7; chill(st, W / 2, H / 2, 2000, 1.2, 0); ev(st, { t: 'freeze' }); } }
  if (s.frostPulse) { st.pulseT -= dt; if (st.pulseT <= 0) { st.pulseT = 3; let low = 0; for (const e of st.enemies) if (e.block && !e.dead) low = Math.max(low, e.y); if (low) chill(st, W / 2, low, 300, 2); } }

  updateObstacles(st, dt);
  if (st.creep && !st.result) {
    creep(st, dt);
    if (st.def.boss && st.fort.hp > 0) { st.intentT -= dt; if (st.intentT <= 0) bossTurn(st); }
    if (run.coreHp <= 0) { run.coreHp = 0; st.result = 'lose'; ev(st, { t: 'coreDown' }); return; }
  }
  if (!st.puzzle && st.timeLimit) {
    updateBlocks(st, dt);
    if (st.noFort && !st.result) caveIn(st, dt);
    const frozen = st.t < (st.transformUntil || 0) || st.t < (st.timeFreezeUntil || 0) || st.t < 1;
    if (!frozen && !st.turnMode && !st.creep) st.timeLeft -= dt;
    st.maxBalls = Math.max(st.maxBalls, st.players.length);
    if (st.timeLeft <= 0 && !st.result) {
      if (s.secondWind && !run.secondWindUsed) { run.secondWindUsed = true; st.timeLeft += 10; ev(st, { t: 'secondwind' }); }
      else { st.timeLeft = 0; st.result = 'lose'; ev(st, { t: 'timeUp' }); return; }
    }
  }
  if (st.puzzle) {
    updatePuzzle(st, dt);
    if (st.puzzle.ammo <= 0 && !st.players.length && !st.result) { st.result = 'fail'; ev(st, { t: 'puzzleFail' }); return; }
  }

  // move enemies
  const cx = st.cannon.x;
  for (const e of st.enemies) {
    if (e.dead || e.block) continue;
    const slow = (st.t < (e.freezeUntil || 0) ? 0 : st.t < e.slowUntil ? e.slowF : 1) * s.enemySlow * st.enemyHaste;
    let spMul = 1;
    if (e.form) { spMul = 0; e.vx = 0; if (e.y < e.fy) e.y = Math.min(e.fy, e.y + 150 * dt * slow); }
    else if ((e.type === 'summoner' || e.type === 'mortar') && e.y > (e.type === 'mortar' ? 330 : 300)) { e.parked = true; spMul = 0; e.vx = Math.sin(st.t + e.phase) * 12; }
    else if (e.type === 'charger') {
      if (!e.cstate && e.y > 380) { e.cstate = 'wind'; e.windT = 0.8; ev(st, { t: 'chargeWarn', x: e.x, y: e.y }); }
      if (e.cstate === 'wind') { spMul = 0; e.vx = 0; e.windT -= dt; if (e.windT <= 0) { e.cstate = 'dash'; e.vx = clamp((cx - e.x) * 0.9, -160, 160); } }
      else if (e.cstate === 'dash') spMul = 4.2;
    }
    if (!e.form && !e.parked && e.cstate !== 'wind' && e.cstate !== 'dash') {
      if (e.slideT > 0) {
      e.slideT -= dt;
      if ((e.slideDir < 0 && e.x <= LANE_L + e.r + 1) || (e.slideDir > 0 && e.x >= LANE_R - e.r - 1)) e.slideDir = -e.slideDir;
      e.vx = e.slideDir * e.sp * 0.9;
    }
      else if (e.y > 500) e.vx += (Math.sign(cx - e.x) * e.sp * 0.4 - e.vx) * Math.min(1, dt * 1.5);
      else e.vx = Math.sin(st.t * 1.7 + e.phase) * 14;
    }
    e.x = clamp(e.x + e.vx * dt * slow, LANE_L + e.r, LANE_R - e.r);
    e.py = e.y;
    e.y += e.sp * dt * slow * spMul;
    if (st.obstacles.length) enemyObstacles(st, e);
    if (s.iceLine && e.py < ICE_Y && e.y >= ICE_Y && e.type !== 'warded') { e.slowUntil = st.t + 3; e.slowF = s.chill; }
    if (e.y >= LEAK_Y) {
      e.dead = true;
      if (st.blocked < s.bulwark) { st.blocked++; ev(st, { t: 'block', x: e.x }); }
      else {
        const dmg = dmgOf(run, e.hp); run.coreHp -= dmg; st.dmgTaken += dmg; run.floorLeaks++;
        ev(st, { t: 'leak', x: e.x, dmg });
        if (run.coreHp <= 0 && s.secondWind && !run.secondWindUsed) { run.secondWindUsed = true; run.coreHp = heartOf(run); ev(st, { t: 'secondwind' }); }
      }
      if (s.thorns) explode(st, e.x, LEAK_Y - 10, 70, s.thornDmg, 'thorn');
    }
  }

  // grid of enemies
  for (const c of st.grid) c.length = 0;
  for (const e of st.enemies) {
    if (e.dead) continue;
    const gx = clamp((e.x / CELL) | 0, 0, GC - 1), gy = clamp((e.y / CELL) | 0, 0, GR - 1);
    st.grid[gy * GC + gx].push(e);
  }

  // move players + fights
  const fort = st.fort;
  for (const u of st.players) {
    if (u.dead) continue;
    if (!u.pure && st.timeLimit && st.t - u.born > s.life) { u.dead = true; st.pDeaths.push([u, 'expire']); continue; }
    if (false && s.gatePull && !u.champ && !u.bounces && !u.pure) {
      const dir = u.vx === 0 ? (u.x < W / 2 ? -1 : 1) : Math.sign(u.vx);
      u.vx += (dir * u.sp * 0.75 - u.vx) * Math.min(1, dt * 1.2 * s.gatePull);
    }
    if (s.forkDist && !u.forked && !u.champ && !u.pod && !u.pure) {
      u.flown = (u.flown || 0) + u.sp * dt;
      if (u.flown > s.forkDist) { u.forked = true; splitSoldier(st, u, null); }
    }
    if (s.homing && !u.champ && !u.titan && !u.pure) {
      const t = nearestAhead(st, u, 150);
      if (t) {
        const want = clamp((t.x - u.x) / 60, -1, 1) * u.sp * 0.75;
        u.vx += (want - u.vx) * Math.min(1, dt * 3 * s.homing);
      }
    }
    if (u.slide !== undefined) { u.slide -= dt; if (u.slide < 0) { u.vx += ((u.vx0 || 0) - u.vx) * Math.min(1, dt * 4); if (Math.abs(u.vx - (u.vx0 || 0)) < 2) u.slide = undefined; } }
    const vmax = st.timeLimit ? 0.86 : 0.97;
    u.vx = clamp(u.vx, -u.sp * vmax, u.sp * vmax);
    u.vy = (u.rev ? 1 : -1) * Math.sqrt(u.sp * u.sp - u.vx * u.vx);
    u.py = u.y;
    u.x += u.vx * dt; u.y += u.vy * dt;
    const wc = wallContact(st, u.x, u.y, u.r, !u.rev);
    let tun = null;
    if (wc && !wc.stone && onSpikes(st, wc.left, u.y, u.r) && !u.champ && !u.titan) {
      if (u.ward) { u.ward = false; ev(st, { t: 'wardPop', x: u.x, y: u.y }); }
      else { u.dead = true; st.pDeaths.push([u, 'silent']); if (st.R() < 0.5) ev(st, { t: 'spiked', x: wc.wx || u.x, y: u.y, left: wc.left }); continue; }
    }
    if (wc && wc.vertical && (tun = onTunnel(st, wc.left, u.y))) {
      const ex = tunnelExit(st, tun, u.y, u.r);
      ev(st, { t: 'tunnel', x: u.x, y: u.y, x2: ex.x, y2: ex.y, id: tun.id });
      u.x = ex.x; u.y = u.py = ex.y;
      u.vx = ex.dir * Math.abs(u.vx); u.vx0 = ex.dir * Math.abs(u.vx0 || u.vx); u.tunneled = true;
    } else if (wc && !wc.vertical) {
      // a stone slope or ledge: always bounces (a downward-facing one turns the ball back)
      u.x += wc.nx * wc.depth; u.y += wc.ny * wc.depth;
      const dot = u.vx * wc.nx + u.vy * wc.ny;
      if (dot < 0) {
        u.vx -= 2 * dot * wc.nx; const vy = u.vy - 2 * dot * wc.ny;
        u.rev = vy > 0; u.vx0 = u.vx; u.bounces = (u.bounces || 0) + 1;
        if (st.R() < 0.3) ev(st, { t: 'wall', x: u.x, y: u.y });
      }
    } else if (wc) {
      const left = wc.left;
      const pad = onPad(st, left, u.y);
      if (!pad && !u.champ && !u.titan && Math.abs(u.vx) > 20 && u.ward) { u.ward = false; ev(st, { t: 'wardPop', x: u.x, y: u.y }); }
      else if (!pad && !u.champ && !u.titan && Math.abs(u.vx) > 20) {
        u.dead = true; st.pDeaths.push([u, 'silent']);
        st.absorbed = (st.absorbed || 0) + 1;
        if (st.absorbed % 2 === 1) ev(st, { t: 'absorb', x: wc.wx, y: u.y });
        continue;
      }
      u.x = left ? wc.wx + u.r : wc.wx - u.r;
      u.vx = (left ? 1 : -1) * Math.abs(u.vx); u.vx0 = (left ? 1 : -1) * Math.abs(u.vx0 || 0);
      if (Math.abs(u.vx) > 20 && pad) { if (pad.gold) u.goldPad = true; wallBounce(st, u, left); u.goldPad = false; if (st.pads) ev(st, { t: 'padHit', left, y: u.y, gold: !!pad.gold }); }
    }
    if (st.obstacles.length && playerObstacles(st, u, dt)) continue;
    if (u.rev) {
      // turned around by a bumper: marches back and still fights on the way
      if (u.y > CANNON_Y - 60) {
        if (!u.pure && (u.floorB || 0) < s.floorBounces) { u.floorB = (u.floorB || 0) + 1; u.rev = false; u.y = CANNON_Y - 60; ev(st, { t: 'floorBounce', x: u.x, y: u.y }); }
        else if (u.y > CANNON_Y - 30) { u.dead = true; st.pDeaths.push([u, 'silent']); ev(st, { t: 'returned', x: u.x }); continue; }
      }
    } else for (const g of st.gates) {
      const bit = 1 << g.id;
      if (u.mask & bit) continue;
      if (u.py > g.y && u.y <= g.y && Math.abs(u.x - g.x) < g.r) { u.mask |= bit; passGate(st, u, g); if (u.dead) break; }
    }
    if (u.dead) continue;
    if (u.pod && u.y < CANNON_Y - 170) {
      u.dead = true;
      for (let k = 0; k < 6; k++) mkPlayer(st, u.x, u.y, 1, { mini: true, depth: 0, mask: u.mask, sp: s.speed * s.miniSpeed, ang: (k - 2.5) * 0.22 });
      ev(st, { t: 'pod', x: u.x, y: u.y });
      continue;
    }
    for (const w of st.waves) {
      if (u.wave !== w.id && u.y >= w.py - 10 && u.y <= w.y + 10) { u.wave = w.id; if (!(w.gap && u.x > w.gap[0] && u.x < w.gap[1])) hurtPlayer(st, u, w.dmg, 'wave'); }
    }
    if (u.dead) continue;
    if (sh && !sh.down && !u.rev && u.y <= FORT_Y + 46 && Math.abs(u.x - sh.x) < sh.w / 2) {
      u.rev = true; u.y = FORT_Y + 48;
      sh.hp -= u.hp * s.siege; sh.hit = st.t;
      if (sh.hp <= 0) { sh.down = 6; ev(st, { t: 'shieldBreak', x: sh.x }); }
      continue;
    }
    if (st.puzzle && puzzleHit(st, u)) { u.dead = true; st.pDeaths.push([u, 'silent']); continue; }
    const bh = st.bolts.length ? ballHitsBolt(st, u) : 0;
    if (bh === 1) { u.dead = true; st.pDeaths.push([u, 'silent']); continue; }
    if (bh === 2) { u.rev = !u.rev; u.vx = -u.vx; u.vx0 = u.vx; }
    let spent = false;
    for (const p of st.pickups) {
      if (p.taken) continue;
      const dx = p.x - u.x, dy = p.y - u.y, rr = p.r + u.r;
      if (dx * dx + dy * dy < rr * rr) {
        p.hp -= u.hp; p.hit = st.t; spent = true;
        if (p.hp <= 0) { p.taken = true; collectPickup(st, p); }
        break;
      }
    }
    if (spent) { u.dead = true; st.pDeaths.push([u, 'silent']); continue; }
    if (st.timeLimit && !u.rev && u.y <= topY(st) + 4 && (st.noFort || Math.abs(u.x - fort.x) > fort.w / 2 + 4)) {
      if (onTopPad(st, u.x)) {
        u.rev = true; u.y = topY(st) + 5;
        if (!u.champ && !u.titan) wallBounce(st, u, null);
        ev(st, { t: 'padHit', top: true, x: u.x, y: topY(st) });
      } else {
        u.dead = true; st.pDeaths.push([u, 'silent']);   // the ceiling outside the pad swallows soldiers
        st.absorbed = (st.absorbed || 0) + 1;
        if (st.absorbed % 2 === 1) ev(st, { t: 'absorb', x: u.x, y: FORT_Y });
        continue;
      }
    }
    if (u.y <= FORT_Y + 4 && Math.abs(u.x - fort.x) > fort.w / 2 + 4) {
      if (u.y <= FORT_Y - 26) { u.dead = true; st.pDeaths.push([u, 'silent']); st.misses = (st.misses || 0) + 1; if (st.misses % 3 === 1) ev(st, { t: 'miss', x: u.x }); }
      continue;
    }
    if (u.y <= FORT_Y && !u.rev) {
      if (st.timeLimit) { u.rev = true; u.y = FORT_Y + 2; } else u.dead = true;   // soldiers bounce off the boss and keep going
      if (st.machine) {
        // a machine boss takes no damage from hits on its body: only breaking its numbered parts hurts it
        u.rev = true; u.y = FORT_Y + 2; u.vx0 = u.vx;
        const M = st.machine;
        if (M.def.heat && M.openK > 0.6 && !M.trans && Math.abs(u.x - (fort.x + (M.core.dx || 0))) < M.core.w / 2) {
          M.heat = (M.heat || 0) + M.def.heat * Math.min(3, u.hp); M.coreFlash = 1;
          if (M.heat >= 1) {   // overheat: a big hit, and its blades are blown off
            M.heat = 0; const lost = fort.maxHp * 0.2; st.meltUntil = st.t + 4; ev(st, { t: 'meltdown', x: fort.x });   // 4 s of double damage
            fort.hp -= capLoss(st, lost, true); fort.flash = 1; fort.shake = 1; st.bossDmg = (st.bossDmg || 0) + lost;
            ev(st, { t: 'overheat', x: fort.x, n: Math.round(lost) });
            for (const e of st.enemies) if (e.part === 'pod' && !e.dead) { e.dead = true; machinePartDown(st, e); }
            st.enemies = st.enemies.filter((e) => !e.dead);
          }
          continue;
        }
        // the Storm Idol's open eye can be shot directly (up to 12% of its health per opening)
        if (M.def.conduct && M.openK > 0.6 && !M.trans && Math.abs(u.x - (fort.x + (M.core.dx || 0))) < M.core.w / 2 && (M.eyeDmg || 0) < 0.12) {
          const lost = Math.min(0.12 - (M.eyeDmg || 0), 0.006 * Math.min(3, u.hp)) * fort.maxHp;
          M.eyeDmg = (M.eyeDmg || 0) + lost / fort.maxHp; M.coreFlash = 1;
          fort.hp -= capLoss(st, lost); fort.flash = 1; st.bossDmg = (st.bossDmg || 0) + lost;
          ev(st, { t: 'partHit', x: u.x, y: FORT_Y - 20, n: Math.round(lost) });
          continue;
        }
        if (st.R() < 0.15) ev(st, { t: 'ping', x: u.x, y: FORT_Y });
        continue;
      }
      const part = 1;
      const dmg = fort.shieldT > 0 ? 0 : part * (st.bossGuard || 1) * u.hp * s.siege * (u.champ ? 1.5 : 1) * (u.echo ? 2 : 1) * (s.midasTouch ? 1 + 0.08 * Math.floor(run.coins / 50) : 1);
      if (u.burn && dmg > 0) { fort.burns = (fort.burns || []).filter((b) => b > st.t); if (fort.burns.length < 12) fort.burns.push(st.t + 3.5); }
      fort.hp -= dmg; fort.flash = 1; fort.shake = Math.min(1, fort.shake + 0.15); fort.lastHit = st.t; st.bossDmg = (st.bossDmg || 0) + dmg;
      ev(st, { t: 'fortHit', x: u.x, dmg, big: u.titan || u.champ });
      if (s.recycle && !u.champ && R() < s.recycle) mkPlayer(st, st.cannon.x, CANNON_Y - 40, s.unitHp, { ang: (st.volleyAng ?? st.cannon.ang) + (R() - 0.5) * 0.15 });
      continue;
    }
    // fights
    const gx = clamp((u.x / CELL) | 0, 0, GC - 1), gy = clamp((u.y / CELL) | 0, 0, GR - 1);
    outer: for (let oy = -1; oy <= 1; oy++) {
      const ry = gy + oy; if (ry < 0 || ry >= GR) continue;
      for (let ox = -1; ox <= 1; ox++) {
        const rx = gx + ox; if (rx < 0 || rx >= GC) continue;
        for (const e of st.grid[ry * GC + rx]) {
          if (e.dead || e.phased) continue;
          const dx = e.x - u.x, dy = e.y - u.y, rr = (e.block ? e.br || e.r : e.r) + u.r;
          if (dx * dx + dy * dy < rr * rr) {
            if (e.block) { const c = blockContact(e, u.x, u.y); if (c.d < u.r && blockHit(st, u, e, c)) break outer; continue; }
            if (u.charged) {
              u.charged = false;
              const mode = u.burn ? 'plasma' : u.frost ? 'cryobolt' : null;
              zap(st, u.x, u.y, s.zapDmg + 1 + (mode === 'plasma' ? 1 : 0), 3 + s.zapChain, 60, mode);
              if (mode) ev(st, { t: 'combo', id: mode, x: u.x, y: u.y, r: 40 });
              if (e.dead) continue;
            }
            const d = Math.min(u.hp, e.hp);
            const front = e.type === 'shield' && u.y > e.y + 2;              // shields block hits from below
            if (u.burn) { e.burnT = 3; e.burnTick = e.burnTick || 0.6; }
            hurtEnemy(st, e, front ? 1 : d, 'fight');
            if (s.bountySplit && e.dead && !u.bountied && u.hp > d) { u.bountied = true; splitSoldier(st, u, null); }
            if (front) ev(st, { t: 'shieldBlock', x: e.x, y: e.y + e.r });
            if (u.glance === undefined) u.glance = s.glance || 0;
            if (u.glance > 0 && !u.champ) {
              // glance off: pay 1 HP, ricochet sideways and keep going
              u.glance--;
              if (u.hp > 1) hurtPlayer(st, u, 1, 'fight');
              const d2 = Math.sqrt(dx * dx + dy * dy) || 1;
              u.x -= (dx / d2) * (rr - d2 + 1); u.y -= (dy / d2) * (rr - d2 + 1);
              u.vx = (u.x < e.x ? -1 : 1) * u.sp * 0.75;
              ev(st, { t: 'glance', x: u.x, y: u.y });
              break outer;
            }
            hurtPlayer(st, u, front ? Math.min(u.hp, e.hp + 1) : d, 'fight');
            ev(st, { t: 'clash', x: (u.x + e.x) / 2, y: (u.y + e.y) / 2 });
            if (u.dead) break outer;
          }
        }
      }
    }
  }
  processDeaths(st);

  st.waves = st.waves.filter((w) => w.y < LEAK_Y);
  if (st.players.some((u) => u.dead)) st.players = st.players.filter((u) => !u.dead);
  if (st.enemies.some((e) => e.dead)) st.enemies = st.enemies.filter((e) => !e.dead);

  if (st.noFort && st.blocksTotal && !st.result && !(st.rowsLeft > 0) && !st.enemies.some((e) => e.block && !e.dead)) fort.hp = 0;
  if (fort.hp <= 0) {
    st.result = 'win';
    if (st.noFort && st.lastBreak) ev(st, { t: 'roomClear', x: st.lastBreak[0], y: st.lastBreak[1] });
    for (const e of st.enemies) ev(st, { t: 'edie', x: e.x, y: e.y, r: e.r, type: e.type, cause: 'end' });
    st.enemies = [];
    st.waves = [];
    st.columns = [];
    ev(st, { t: 'fortDown' });
  } else if (run.coreHp <= 0) {
    run.coreHp = 0;
    st.result = 'lose';
    ev(st, { t: 'coreDown' });
  }
}

// A soldier hits a block: deals damage, bounces off like a ball. Returns true if the soldier is gone.
function blockHit(st, u, e, c) {
  if (st.run.stats.recycle && !u.recycled && !u.mini && st.R() < st.run.stats.recycle * 0.4) { const b = mkPlayer(st, st.cannon.x, CANNON_Y - 40, st.run.stats.unitHp, { ang: st.cannon.ang + (st.R() - 0.5) * 0.15 }); if (b) b.recycled = true; u.recycled = true; }
  u.lhx = e.x; u.lhy = e.y + e.r + 4; u.lht = st.t;
  const s = st.run.stats;
  if (u.charged) {
    u.charged = false;
    const mode = u.burn ? 'plasma' : u.frost ? 'cryobolt' : null;
    zap(st, u.x, u.y, s.zapDmg + 1 + (mode === 'plasma' ? 1 : 0), 3 + s.zapChain, 60, mode);
    if (mode) ev(st, { t: 'combo', id: mode, x: u.x, y: u.y, r: 40 });
  }
  if (u.lastB === e && st.t - u.lastBT < 0.25) return false;   // still inside the block it just passed
  let dmg = blockDamage(st, u, e);
  if (u.frost && e.block !== 'warded') { e.slowUntil = Math.max(e.slowUntil || 0, st.t + 2); e.slowF = s.chill; }
  if (u.poison) e.poison = Math.min(10, (e.poison || 0) + 1);
  if (s.comet && u.burn) explode(st, u.x, u.y, 38, s.burnDmg, 'fire');
  if (e.block === 'shielded' && u.y > e.y + 6 && Math.abs(u.x - e.x) < e.r * 0.8) { dmg = 0; ev(st, { t: 'ping', x: e.x, y: e.y + e.r }); }
  if (e.block === 'armor' && dmg < 2) { dmg *= 0.3; if (st.R() < 0.2) ev(st, { t: 'ping', x: e.x, y: e.y }); }
  if (u.burn) { e.burnT = 3; e.burnTick = e.burnTick || 0.6; }
  if (e.block === 'magma') u.burn = true;
  if (e.part && st.machine && st.machine.def.overfill) {   // a brood sac swallows the ball; full, it bursts
    const M = st.machine;
    u.dead = true; st.pDeaths.push([u, 'silent']);
    if (M.trans > 0) return true;
    e.fill = (e.fill || 0) + Math.min(3, u.hp); e.hitT = st.t;
    const cap = M.def.overfill + 2 * st.phase;
    if (e.fill >= cap) {
      const lost = st.fort.maxHp * M.def.burstWorth;
      st.fort.hp -= capLoss(st, lost, true); st.fort.flash = 1; st.fort.shake = 1; st.bossDmg = (st.bossDmg || 0) + lost;
      ev(st, { t: 'burst', x: e.x, y: e.y, n: Math.round(lost) });
      st.bursts = (st.bursts || 0) + 1;
      for (let k = 0; k < Math.min(10, Math.round(e.fill)); k++) { const b = mkPlayer(st, e.x, e.y + 20, s.unitHp, { ang: Math.PI + (st.R() - 0.5) * 1.4, force: true }); if (b) b.rev = true; }
      e.dead = true; blockDied(st, e, 'burst'); st.enemies = st.enemies.filter((o) => !o.dead);
    } else if (st.R() < 0.5) ev(st, { t: 'absorbed', x: e.x, y: e.y });
    return true;
  }
  if (e.block === 'absorber' && e.hp > e.maxHp * 0.5) {
    if (dmg > 0) hurtEnemy(st, e, dmg, 'fight');
    u.dead = true; st.pDeaths.push([u, 'silent']); ev(st, { t: 'absorbed', x: e.x, y: e.y });
    return true;
  }
  // elements: a burning ball melts ice blocks, a frosty ball quenches magma blocks (double damage)
  if (dmg > 0 && ((u.burn && e.block === 'ice') || (u.frost && e.block === 'magma'))) { dmg *= 2; weakHit(st, e, u.burn ? 'melt' : 'quench'); }
  // crits: a lucky hit for big damage (a big number pops out); Lucky Seven makes every 7th hit of a ball one
  if (dmg > 0 && !e.part) {
    u.hits7 = (u.hits7 || 0) + 1;
    const sure = s.critSeven && u.hits7 % 7 === 0;
    if (sure || st.R() < s.critChance) {
      dmg *= s.critMul; ev(st, { t: 'crit', x: e.x, y: e.y - e.r, n: Math.round(dmg) });
      if (sure && !u.champ) splitSoldier(st, u, null);
    }
  }
  st.hitMaze = !!u.maze; st.hitBall = u;
  if (dmg > 0) hurtEnemy(st, e, dmg, 'fight');
  st.hitMaze = false; st.hitBall = null;
  // evolved balls
  if (u.evo === 'meteor' && !u.boomed) { u.boomed = true; explode(st, u.x, u.y, 46, Math.max(2, dmg), 'fire'); }
  else if (u.evo === 'glacier' && !e.dead) e.freezeUntil = Math.max(e.freezeUntil || 0, st.t + 1.5);
  else if (u.evo === 'thunder') zap(st, e.x, e.y, Math.max(2, dmg * 0.5), 5, 150);
  else if (u.evo === 'midas' && e.dead && !e.part) { const n = gainCoins(st.run, 1); st.coins += n; ev(st, { t: 'coin', x: e.x, y: e.y, n }); }
  else if (u.evo === 'supernova' && !u.boomed) { u.boomed = true; explode(st, u.x, u.y, 105, Math.max(4, dmg * 4), 'fire'); ev(st, { t: 'boom', x: u.x, y: u.y, r: 105, cause: 'fire' }); }
  else if (u.evo === 'cerberus' && !u.split3) { u.split3 = true; splitSoldier(st, u, null); splitSoldier(st, u, null); }
  else if (u.evo === 'solar') { for (const b of st.enemies) if (b.block && !b.dead && Math.hypot(b.x - e.x, b.y - e.y) < 70) { b.burnT = 3; b.burnTick = b.burnTick || 0.6; } }
  else if (u.evo === 'blizzard') { for (const b of st.enemies) if (b.block && !b.dead && Math.hypot(b.x - e.x, b.y - e.y) < 75) { b.slowUntil = Math.max(b.slowUntil || 0, st.t + 2); b.slowF = s.chill || 0.5; } }
  else if (u.evo === 'overload') zap(st, e.x, e.y, Math.max(1, dmg * 0.4), 3, 120);
  if (u.evo === 'ricochet') u.bk = Math.min(5, (u.bk || 0) + 1);
  if (u.evo === 'diamond') u.cut = true;
  if (s.firstBlood) u.fb = true;
  if (s.executioner && !e.dead && !e.part && e.hp < e.maxHp * 0.2) hurtEnemy(st, e, e.hp + 1, 'exec');
  if (e.dead && !e.part) {   // one ball breaking 4 (and 8) blocks in one flight: a trick shot
    u.kills = (u.kills || 0) + 1;
    if (u.kills === 4 || u.kills === 8) { const n = gainCoins(st.run, u.kills === 8 ? 2 : 1); st.coins += n; ev(st, { t: 'trick', x: e.x, y: e.y, k: u.kills, n }); }
  }
  if (dmg >= 3 && st.R() < 0.5) ev(st, { t: 'dmgNum', x: e.x, y: e.y - e.r, n: Math.round(dmg) });
  e.hitT = st.t;
  if (s.shatterPoint && !e.dead && e.hp < e.maxHp * 0.25 && st.t < (e.slowUntil || 0)) { hurtEnemy(st, e, e.hp + 1, 'ice'); ev(st, { t: 'boom', x: e.x, y: e.y, r: 30, cause: 'ice' }); }
  if (u.pierce > 0 && !e.dead) {
    // spectral: glide through, damage done
    u.pierce--; u.lastB = e; u.lastBT = st.t;
    if (s.phantom) zap(st, e.x, e.y, s.zapDmg, 2 + s.zapChain, 90);
    return false;
  }
  if (e.dead && s.bountySplit && !u.bountied) { u.bountied = true; splitSoldier(st, u, null); }
  if (u.glance === undefined) u.glance = s.glance || 0;
  if (e.dead && u.glance > 0) { u.glance--; return false; }   // smash straight through
  if (e.dead && feverOn(st)) { comboHit(st, e); return false; }   // in Fever, balls smash through what they break
  // bounce off the block's real outline
  const nx = c.nx, ny = c.ny;
  u.x = c.cx + nx * (u.r + 0.5); u.y = c.cy + ny * (u.r + 0.5);
  let vx = u.vx, vy = (u.rev ? 1 : -1) * Math.sqrt(Math.max(0, u.sp * u.sp - u.vx * u.vx));
  const dot = vx * nx + vy * ny;
  if (dot < 0) { vx -= 2 * dot * nx; vy -= 2 * dot * ny; }
  if (e.block === 'ice') { const a = (st.R() - 0.5) * 0.7, c = Math.cos(a), sn = Math.sin(a); [vx, vy] = [vx * c - vy * sn, vx * sn + vy * c]; }
  if (Math.abs(vy) < u.sp * 0.2) vy = (vy < 0 ? -1 : 1) * u.sp * 0.2;
  u.vx = clamp(vx, -u.sp * 0.97, u.sp * 0.97); u.vx0 = u.vx; u.rev = vy > 0; u.slide = undefined;
  st.blockHits = (st.blockHits || 0) + 1;
  comboHit(st, e);
  if (st.blockHits % 3 === 0) ev(st, { t: 'blockHit', x: e.x, y: e.y, mat: e.block });
  return false;
}
export function blockDamage(st, u, e) {
  const s = st.run.stats;
  let dmg = u.hp * (s.siege / 1.5) * (u.echo ? 2 : 1) + (s.blockDmg || 0);
  if (s.wreck) dmg += Math.floor(st.players.length / 50);
  if (st.t < (e.slowUntil || 0) || st.t < (e.freezeUntil || 0)) dmg += s.brittle;
  if (s.iceLine && e.y > 450) dmg += 1;
  if (s.midasTouch) dmg *= 1 + 0.08 * Math.floor(st.run.coins / 50);
  if (s.bigBall > 0 && !u.mini) dmg += s.bigBall;   // smaller balls (Pea Shooter) shrink, but lose no extra damage
  if (s.lastBreath && lowLife(st.run)) dmg *= 2;
  if (feverOn(st)) dmg *= 2;
  if (st.t < (st.meltUntil || 0)) dmg *= 2;   // Warden meltdown
  if (s.bankShot && (u.bounces || 0) > 0) dmg *= 1.4;
  if (s.firstBlood && !u.fb) dmg += s.firstBlood;
  if (s.partDmg && e.part) dmg *= s.partDmg;
  if (s.topShelf && e.y < 420) dmg *= 1.5;
  if (s.frontLine && e.y > 470) dmg *= 1.4;
  if (u.evo === 'midas') dmg *= 3;
  if (u.evo === 'railgun') dmg *= 1.5;
  if (u.evo === 'quick') dmg += u.qd || 0;
  if (u.evo === 'ricochet') dmg *= 1 + 0.2 * (u.bk || 0);
  if (u.evo === 'diamond' && !u.cut) dmg *= 3;
  return Math.max(0.2, dmg);
}
// ---- combo and Fever ----
// Hits less than 1.2 s apart (more with Momentum) chain into a combo. Hits in a chain of 8+ fill the Fever meter; full, it
// starts Fever: about 5 s of double damage and double coin blocks, with balls smashing through what they break.
// Milestones (25, 50, 100, 200 in one chain) pay coins.
export const feverOn = (st) => st.t < (st.feverUntil || 0);
const comboWindow = (st) => 1.2 + (st.run.stats.comboKeep || 0);
function comboHit(st, e) {
  const s = st.run.stats;
  st.combo = st.t - (st.comboT || -9) < comboWindow(st) ? (st.combo || 0) + 1 : 1; st.comboT = st.t;
  if (st.combo > (st.bestCombo || 0)) st.bestCombo = st.combo;
  if ([25, 50, 100, 200].includes(st.combo)) {
    const n = st.combo >= 50 ? gainCoins(st.run, st.combo >= 200 ? 3 : st.combo >= 100 ? 2 : 1) : 0; st.coins += n;
    ev(st, { t: 'comboMile', n: st.combo, coins: n, x: e.x, y: e.y });
  }
  if (st.puzzle || feverOn(st) || st.combo < 8) return;
  st.fever = (st.fever || 0) + (1 + (s.feverGain || 0)) / ((120 + 15 * st.def.floor) * (ascOn(st.def, 10) ? 1.25 : 1));
  if (st.fever >= 1) startFever(st);
}
function startFever(st) {
  const s = st.run.stats;
  st.fever = 0; st.feverUntil = st.t + 5 * (1 + (s.feverLen || 0)); st.fevers = (st.fevers || 0) + 1;
  ev(st, { t: 'fever', until: st.feverUntil });
  // Fever Dream: a shockwave on the way in
  if (s.feverBlast) for (const b of st.enemies) if (b.block && !b.dead && !b.fixed) hurtEnemy(st, b, Math.max(1, b.maxHp * 0.15 * s.feverBlast), 'fever');
}
function updateFever(st, dt) {
  // the meter drains while no chain is running
  if (st.fever > 0 && st.t - (st.comboT || -9) > comboWindow(st)) st.fever = Math.max(0, st.fever - 0.2 * dt);
}
function updateBlocks(st, dt) {
  updateFever(st, dt);
  const s = st.run.stats, R = st.R;
  const heart = st.enemies.some((e) => e.block === 'heart' && !e.dead);
  st.thornT = (st.thornT || 0) - dt;
  const thorn = s.thorns && st.thornT <= 0;
  if (thorn) st.thornT = 1;
  for (const e of st.enemies) {
    if (e.dead || !e.block) continue;
    e.hitFlash = Math.max(0, (e.hitFlash || 0) - dt);
    if ((e.block === 'regrow' || heart || e.regen || st.regenAll) && st.t - (e.hit || 0) > 2.5 && e.hp < e.maxHp) e.hp = Math.min(e.maxHp, e.hp + e.maxHp * (e.block === 'regrow' || e.regen ? 0.12 : 0.04) * dt);
    if (e.block === 'shift') {
      e.shiftT = (e.shiftT === undefined ? 3 + R() * 2 : e.shiftT) - dt;
      // 0.8 s before it jumps it picks (and shows) where it will land
      if (e.shiftT <= 0.8 && !e.shiftTo) {
        for (let k = 0; k < 6 && !e.shiftTo; k++) {
          const nx = BX0 + Math.floor(R() * BCOLS) * BCELL, ny = by0(st) + Math.floor(R() * 7) * ROW_H;
          if (fitsLane(st, nx, ny, e.br || BLOCK_R * 1.42) && !st.enemies.some((o) => o !== e && !o.dead && Math.hypot(o.x - nx, o.y - ny) < 50)) e.shiftTo = [nx, ny];
        }
        if (!e.shiftTo) e.shiftT = 4;   // nowhere to go: try again later
      }
      if (e.shiftT <= 0) {
        e.shiftT = 4;
        const to = e.shiftTo; e.shiftTo = null;
        if (to && !st.enemies.some((o) => o !== e && !o.dead && Math.hypot(o.x - to[0], o.y - to[1]) < 50)) { ev(st, { t: 'blink', x: e.x, y: e.y, x2: to[0], y2: to[1] }); e.x = to[0]; e.y = to[1]; if (e.by !== undefined) { e.bx = to[0]; e.by = to[1]; } }
      }
    }
    if (e.block === 'turret' && !st.puzzle) {
      // glows for a moment, then fires a shot at the cannon (at most 2 turret shots in the air at once)
      e.fireT = (e.fireT === undefined ? 2.5 + R() * 2.5 : e.fireT) - dt;
      e.aim = e.fireT < 0.7 && e.y > by0(st) - 10 && e.y < DANGER_Y - 20;
      if (e.fireT <= 0) {
        e.fireT = Math.max(4.5, 7 - 0.4 * st.def.floor) + 1.5 * R();
        if (e.aim && st.bolts.filter((b) => b.turret).length < 2) {
          fireBolt(st, e.x, e.y + 18, aimAtCannon(e.x, e.y), 150 + 10 * st.def.floor, { kind: 'shot', r: 8, hpK: 0.4, dmgK: 1 });
          st.bolts[st.bolts.length - 1].turret = true; e.recoil = 1;
          ev(st, { t: 'turretShot', x: e.x, y: e.y });
        }
      }
      if (e.recoil) e.recoil = Math.max(0, e.recoil - dt * 4);
    }
    if (e.block === 'charged') {
      e.zapT = (e.zapT === undefined ? 1 + R() * 2 : e.zapT) - dt;
      if (e.zapT <= 0) {
        e.zapT = 3;
        const pts = [[e.x, e.y]];
        for (const u of st.players) if (!u.dead && Math.hypot(u.x - e.x, u.y - e.y) < 80 && pts.length < 5) { pts.push([u.x, u.y]); hurtPlayer(st, u, 1, 'zap'); }
        if (pts.length > 1) ev(st, { t: 'zap', pts, enemy: true });
      }
    }
    if (e.orbit) {
      const o = e.orbit; o.ang += o.spd * dt;
      e.x = st.fort.x + Math.cos(o.ang) * o.rx; e.y = o.cy + Math.sin(o.ang) * o.ry;
    }
    if (thorn && e.y > 420) hurtEnemy(st, e, s.thornDmg / 2, 'thorn');
    if (s.toxic && e.burnT > 0) e.poison = Math.max(e.poison || 0, 2);
    if (e.poison) { e.poisonT = (e.poisonT || 0) - dt * (s.toxic ? 2 : 1); if (e.poisonT <= 0) { e.poisonT = 1; hurtEnemy(st, e, e.poison, 'poison'); } }
  }
}
function blockDied(st, e, cause) {
  const s = st.run.stats, run = st.run, f = st.def.floor;
  gainXp(st, e);
  if (s.evoCluster && cause !== 'shrapnel' && !e.part) {   // Cluster Bomb: shrapnel (never chains from shrapnel)
    for (const b of st.enemies) if (b !== e && b.block && !b.dead && !b.part && Math.hypot(b.x - e.x, b.y - e.y) < 75) hurtEnemy(st, b, Math.max(1, blockBaseHp(st.def) * 0.25), 'shrapnel');
  }
  if (s.evoGoldRush && !e.part && e.block !== 'coin' && st.R() < 0.1) { const n = gainCoins(run, 1); st.coins += n; ev(st, { t: 'coin', x: e.x, y: e.y, n }); }
  if (s.evoBloodMoon && !e.part) { st.bloodN = (st.bloodN || 0) + 1; if (st.bloodN % 40 === 0 && run.coreHp < run.coreMax) { run.coreHp = Math.min(run.coreMax, run.coreHp + 3); ev(st, { t: 'heal', x: e.x, y: e.y }); } }
  if (s.evoPlague && e.poison > 0) {   // Plague evolution: the poison jumps to the blocks around
    for (const b of st.enemies) if (b !== e && b.block && !b.dead && Math.hypot(b.x - e.x, b.y - e.y) < 95) b.poison = Math.min(10, (b.poison || 0) + Math.max(2, Math.ceil(e.poison / 2)));
    ev(st, { t: 'plague', x: e.x, y: e.y });
  }
  if (e.part) machinePartDown(st, e);
  if (e.block === 'charged' && st.machine && st.machine.def.conduct && !e.part) {
    const M = st.machine;
    if (M.openK > 0.6 && M.trans <= 0) {
      const lost = st.fort.maxHp * M.def.conduct;
      st.fort.hp -= capLoss(st, lost); st.fort.flash = 1; st.bossDmg = (st.bossDmg || 0) + lost;
      ev(st, { t: 'conduct', x: e.x, y: e.y, x2: st.fort.x, y2: FORT_Y - 20, n: Math.round(lost) });
    } else { M.charge = Math.min(0.98, (M.charge || 0) + 0.22); ev(st, { t: 'conduct', x: e.x, y: e.y, x2: st.fort.x, y2: FORT_Y - 20, n: 0 }); }   // closed: it only charges the idol
  }
  if (e.egg && st.machine && st.machine.def.eggWorth && st.machine.trans <= 0) {
    const lost = st.fort.maxHp * st.machine.def.eggWorth;
    st.fort.hp -= capLoss(st, lost); st.fort.flash = 1; st.bossDmg = (st.bossDmg || 0) + lost;
    ev(st, { t: 'partHit', x: e.x, y: e.y, n: Math.round(lost) });
  }
  st.blocksBroken++;
  if (e.stack) {   // the block underneath is left in its place
    const u = mkBlock(st, e.stack.kind, e.x, e.y, e.stack.hp, { shape: e.shape, rot: e.rot });
    u.bx = e.bx; u.by = e.by;
    st.blocksTotal = (st.blocksTotal || 0) + 1;
    ev(st, { t: 'unstack', x: e.x, y: e.y });
  }
  st.coins += gainCoins(run, 0.03 * s.coinMult);
  st.surge = Math.min(1, st.surge + (6 / activeCharge(run)) * s.surgeRate);
  if (e.block === 'coin') { const n = (1 + Math.floor(f / 3)) * (feverOn(st) ? 2 : 1) * (s.evoGoldRush ? 3 : 1); st.coins += gainCoins(run, n); ev(st, { t: 'coin', x: e.x, y: e.y, n }); }
  if (e.block === 'key') { run.keys = (run.keys || 0) + 1; ev(st, { t: 'pickup', type: 'key', x: e.x, y: e.y }); }
  if (e.block === 'explosive') explode(st, e.x, e.y, 75, Math.max(4, e.maxHp * 0.6), 'blast');
  if (e.block === 'splitter' && !e.small) for (const k of [-1, 1]) mkBlock(st, 'stone', e.x + k * 13, e.y, e.maxHp * 0.35, { r: 13, small: true });
  if (s.shrapnel) for (let k = 0; k < 3; k++) mkPlayer(st, e.x, e.y, 1, { mini: true, depth: 9, sp: s.speed * 1.2, ang: Math.PI + (k - 1) * 0.6 });
  if (s.timeThief) { st.thiefAcc = (st.thiefAcc || 0) + 1; if (st.thiefAcc >= 15) { st.thiefAcc = 0; pushBack(st, 8); ev(st, { t: 'pushBack', x: e.x, y: e.y }); } }
  if (s.vampire) { run.vampAcc = (run.vampAcc || 0) + s.vampire; if (run.vampAcc >= 30) { run.vampAcc -= 30; pushBack(st, TURN_STEP); ev(st, { t: 'pushBack', x: e.x, y: e.y }); } }
  if (s.wildfire && (cause === 'fire' || cause === 'burn')) explode(st, e.x, e.y, s.burnRadius * 0.8, s.burnDmg * 2, 'fire2');
  void cause;
}

function nearestAhead(st, u, range) {
  let best = null, bd = range * range;
  const gx = clamp((u.x / CELL) | 0, 0, GC - 1), gy = clamp((u.y / CELL) | 0, 0, GR - 1);
  for (let oy = -4; oy <= 0; oy++) {
    const ry = gy + oy; if (ry < 0 || ry >= GR) continue;
    for (let ox = -4; ox <= 4; ox++) {
      const rx = gx + ox; if (rx < 0 || rx >= GC) continue;
      for (const e of st.grid[ry * GC + rx]) {
        if (e.dead || e.y > u.y) continue;
        const dx = e.x - u.x, dy = e.y - u.y, d = dx * dx + dy * dy;
        if (d < bd) { bd = d; best = e; }
      }
    }
  }
  return best;
}

// Simple auto-aim used by the title-screen demo and the balance bot.
// Where a straight shot at this angle ends up at the fort line, and how many wall bounces it makes.
// Side walls absorb soldiers; only the bounce pads on them bounce (and split) soldiers.
// Puzzles keep fully bouncy walls.
export function onTopPad(st, x) {
  return !!st.topPad && x >= st.topPad.x0 && x <= st.topPad.x1;
}
function makeTopPad(st) {
  const len = 130 * (1 + 0.6 * (st.run.stats.gatePull || 0)) * (st.run.stats.skyPad || 1);
  const c = 120 + st.L() * 300, l = laneL(st, CEIL_Y), r = laneR(st, CEIL_Y);
  // it patrols along the ceiling
  return { x0: Math.max(l, c - len / 2), x1: Math.min(r, c + len / 2), base: W / 2, amp: Math.max(0, (r - l - len) / 2 - 4), spd: 0.35 + st.L() * 0.25, ph: st.L() * 6.28 };
}
export function onPad(st, left, y) {
  if (!st.pads) return true;
  return st.pads.find((p) => p.left === left && y >= p.y0 && y <= p.y1) || null;
}
function makePads(st) {
  const L = st.L, s = st.run.stats, f = st.def.floor;
  const len = 90 * (1 + 0.6 * (s.gatePull || 0));
  const pick = () => [600, 530, 670, 460][Math.floor(L() * 4)];
  const pads = [];
  const oneSide = f >= 2 && L() < 0.25;
  const skip = oneSide ? (L() < 0.5 ? 'L' : 'R') : null;
  const patrol = (c) => ({ base: clamp(c, 300, 720), amp: 50 + L() * 70, spd: 0.5 + L() * 0.5, ph: L() * 6.28 });
  // in shaped arenas a pad stays on a straight stretch of the side wall, patrol included
  const place = (left) => {
    const c = pick(), p = { left, ...patrol(c) }, str = padStretches(st, left);
    if (st.walls) {
      if (!str.length) return;
      const [a, b] = str.reduce((m, q) => (q[1] - q[0] > m[1] - m[0] ? q : m));
      p.base = clamp(c, a + len / 2, b - len / 2); p.amp = Math.max(0, Math.min(p.amp, p.base - a - len / 2, b - len / 2 - p.base));
    }
    pads.push({ ...p, y0: p.base - len / 2, y1: p.base + len / 2 });
  };
  if (skip !== 'L') place(true);
  if (skip !== 'R') place(false);
  if (f >= 1 && pads.length && L() < 0.3 + 0.05 * f) pads[Math.floor(L() * pads.length)].gold = true;
  if (s.twinPads) for (const p of pads.slice()) { const c = (p.y0 + p.y1) / 2 > 560 ? 400 : 720; if (!st.walls || padStretches(st, p.left).some(([a, b]) => c - len / 2 >= a && c + len / 2 <= b)) pads.push({ left: p.left, y0: c - len / 2, y1: c + len / 2 }); }
  return pads;
}

export function traceShot(angle, fromX = W / 2, obstacles = null, st = null) {
  let x = fromX, y = CANNON_Y - 40, vx = Math.sin(angle), vy = -Math.cos(angle), bounces = 0, blocked = false;
  for (let k = 0; k < 400 && y > FORT_Y; k++) {
    x += vx * 6; y += vy * 6;
    if (obstacles && !blocked) for (const o of obstacles) {
      if (o.dead) continue;
      if (o.kind === 'bumper' || o.kind === 'pylon') { if (Math.hypot(o.x - x, o.y - y) < o.r + 12) blocked = true; }
      else if (o.kind === 'wall' || o.kind === 'chest') { if (Math.abs(o.x - x) < o.w / 2 + 8 && Math.abs(o.y - y) < o.h / 2 + 8) blocked = true; }
    }
    if (x < LANE_L + 9 || x > LANE_R - 9) {
      const left = x < LANE_L + 9;
      if (st && !onPad(st, left, y)) { blocked = true; break; }
      x = left ? LANE_L + 9 : LANE_R - 9; vx = (left ? 1 : -1) * Math.abs(vx); bounces++;
    }
  }
  return { x, bounces, blocked };
}

// Simple auto-aim used by the title-screen demo and the balance bot (returns an angle).
export function autoAim(st) {
  let ws = 0, xs = 0;
  for (const e of st.enemies) { if (e.y < 520) continue; const w = e.hp * (e.y - 520); ws += w; xs += w * e.x; }
  const gapX = st.waves.length ? (st.waves[0].gap[0] + st.waves[0].gap[1]) / 2 : st.nextGap;
  if (gapX !== undefined) return Math.atan2(gapX - W / 2, CANNON_Y - 300);
  if (ws > 900) { const ex = xs / ws; return Math.atan2(ex - W / 2, CANNON_Y - 560); }
  const s = st.run.stats;
  if (st.aimCache && st.t - st.aimCache[0] < 0.5) return st.aimCache[1];
  let best = 0, bv = -1;
  const score = (a) => {
    const t = traceRay(st, a);
    const bounces = t.pts.filter(Boolean).length - 2;
    const hitsBoss = !st.noFort && t.end === 'top' && Math.abs(t.x - st.fort.x) < st.fort.w / 2 - 10;
    let v = (t.blockHits || 0) * 2 + (hitsBoss ? 6 : 0) + 0.3 * Math.min(Math.max(0, bounces), s.wallSplits + 1);
    if (t.end === 'blocked' && !t.blockHits) v *= 0.3;
    return v;
  };
  for (let a = -1.0; a <= 1.0; a += 0.05) {
    // robust shots only: the worst of the angle and its neighbours (the cannon spreads its shots)
    const c = score(a), l = score(a - 0.05), r = score(a + 0.05);
    const v = (st.noFort ? c * 0.6 + (l + r) * 0.2 : Math.min(c, l, r)) + st.R() * 0.4;
    if (v > bv) { bv = v; best = a; }
  }
  st.aimCache = [st.t, best];
  return best;
}
