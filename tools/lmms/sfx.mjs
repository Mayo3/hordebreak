// Renders the per-floor effects with LMMS into assets/sound/sfx/:
//   shot-f<n> (firing), hit-f<n> (a ball tapping a plain block), pop-f<n> (a block breaking)
// so each floor sounds like what it's made of: wood, burning rock, ice, lightning, iron, flesh.
//   node tools/lmms/sfx.mjs            all of them
//   node tools/lmms/sfx.mjs pop-f3     just one
import { mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as L from './lmms.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = join(ROOT, 'assets', 'sound', 'sfx'), SRC = join(ROOT, 'assets-src', 'sfx');
const BPM = 125, S16 = 60 / BPM / 4, LEAD = 0.48;   // effects start after a short lead-in (LMMS's first buffer can hold junk)

const kick = (o) => L.kicker({ click: 0.3, dist: 0, slope: 0.08, ...o });
const noise = (filter, dec, att = 0) => L.osc({ osc: [{ wave: 'noise', vol: 100 }], env: { att, dec, sus: 0, rel: 0.03 }, filter });
const tone = (osc, dec, filter) => L.osc({ osc, env: { dec, sus: 0, rel: Math.min(0.2, dec) }, filter });
const bell = (dec) => tone([{ wave: 'sine', vol: 60 }, { wave: 'sine', vol: 30, coarse: 12, detune: 5 }, { wave: 'sine', vol: 18, coarse: 19, detune: 9 }], dec);
const metal = (dec) => tone([{ wave: 'square', vol: 50 }, { wave: 'square', vol: 40, coarse: 6, detune: 14 }, { wave: 'square', vol: 30, coarse: 17, detune: 27 }], dec, { type: 'bp', cut: 2600, res: 1.6 });
// a layer: instrument, start (s), key, length (s), velocity
const at = (inst, t = 0, k = 57, l = 0.1, v = 100, fx) => ({ inst, t, k, l, v, fx });

// peak: how loud the file is (frequent sounds are quieter)
const SFX = {
  // Meadow Outpost: wood and grass
  'shot-f1': { peak: 0.2, layers: [at(kick({ start: 520, end: 180, decay: 90, noise: 0.05 })), at(tone([{ wave: 'tri', vol: 80 }], 0.06), 0, 79, 0.06, 60)] },
  'hit-f1': { peak: 0.2, layers: [at(kick({ start: 300, end: 150, decay: 70, click: 0.12, dist: 0.05, noise: 0.05 })), at(noise({ type: 'lp', cut: 1100, res: 0.3 }, 0.03), 0, 57, 0.03, 45), at(tone([{ wave: 'sine', vol: 80 }], 0.06), 0, 55, 0.05, 35)] },   // wood
  'pop-f1': { peak: 0.3, layers: [at(kick({ start: 300, end: 120, decay: 140, noise: 0.4, click: 0.4 })), at(noise({ type: 'lp', cut: 2500, res: 0.4 }, 0.12)),
    at(bell(0.2), 0.02, 72, 0.15, 40, [L.reverb(0.2, 0.6)])] },
  // Ember Canyon: rock and fire
  'shot-f2': { peak: 0.2, layers: [at(noise({ type: 'bp', cut: 1400, res: 1.2, env: { amt: 0.5, dec: 0.1, sus: 0 } }, 0.12, 0.01)), at(kick({ start: 200, end: 60, decay: 110, dist: 0.5 }))] },
  'hit-f2': { peak: 0.2, layers: [at(kick({ start: 240, end: 110, decay: 80, click: 0.12, dist: 0.25, noise: 0.15 })), at(noise({ type: 'lp', cut: 900, res: 0.3 }, 0.04), 0, 57, 0.04, 50)] },   // rock
  'pop-f2': { peak: 0.32, layers: [at(kick({ start: 180, end: 50, decay: 220, dist: 0.7, noise: 0.5 })), at(noise({ type: 'lp', cut: 1500, res: 0.5 }, 0.28), 0, 57, 0.25),
    at(noise({ type: 'lp', cut: 2500, res: 0.3 }, 0.3, 0.02), 0.03, 57, 0.3, 30)] },
  // Frost Keep: ice and glass
  'shot-f3': { peak: 0.17, layers: [at(bell(0.08), 0, 96, 0.08, 80), at(noise({ type: 'hp', cut: 9000, res: 0.3 }, 0.03), 0, 57, 0.03, 60)] },
  'hit-f3': { peak: 0.18, layers: [at(kick({ start: 340, end: 180, decay: 60, click: 0.12, dist: 0, noise: 0.05 })), at(tone([{ wave: 'sine', vol: 80 }, { wave: 'sine', vol: 20, coarse: 12 }], 0.12), 0, 62, 0.1, 40), at(noise({ type: 'lp', cut: 1200, res: 0.3 }, 0.02), 0, 57, 0.02, 35)] },   // ice: a soft glassy undertone
  'pop-f3': { peak: 0.28, layers: [at(noise({ type: 'lp', cut: 2200, res: 0.4 }, 0.2), 0, 57, 0.2, 70), at(kick({ start: 400, end: 200, decay: 60 }), 0, 57, 0.05, 70),
    ...[72, 76, 79].map((k, i) => at(bell(0.25), 0.03 * i, k, 0.2, 45 - i * 8, [L.reverb(0.25, 0.7)]))] },
  // Storm Spire: lightning
  'shot-f4': { peak: 0.18, layers: [at(kick({ start: 1200, end: 200, decay: 80, dist: 0.3 })),
    at(tone([{ wave: 'saw', vol: 60 }, { wave: 'square', vol: 40, detune: 20 }], 0.08, { type: 'lp', cut: 600, res: 0.6, env: { amt: 0.8, dec: 0.07, sus: 0 } }), 0, 72, 0.08, 70)] },
  'hit-f4': { peak: 0.18, layers: [at(kick({ start: 300, end: 140, decay: 65, click: 0.12, dist: 0.15, noise: 0.1 })), at(noise({ type: 'bp', cut: 1000, res: 0.8 }, 0.035), 0, 57, 0.03, 45)] },   // a dull electric snap
  'pop-f4': { peak: 0.3, layers: [at(kick({ start: 700, end: 80, decay: 200, dist: 0.5, noise: 0.3 })), at(noise({ type: 'bp', cut: 1500, res: 1, env: { amt: 0.3, dec: 0.15, sus: 0 } }, 0.2)),
    at(tone([{ wave: 'saw', vol: 70 }], 0.15, { type: 'lp', cut: 400, res: 0.7, env: { amt: 0.7, dec: 0.12, sus: 0 } }), 0, 60, 0.15, 70)] },
  // Iron Citadel: metal
  'shot-f5': { peak: 0.2, layers: [at(kick({ start: 300, end: 90, decay: 100, dist: 0.3, click: 0.6 })), at(metal(0.06), 0, 72, 0.06, 60)] },
  'hit-f5': { peak: 0.18, layers: [at(kick({ start: 280, end: 130, decay: 70, click: 0.12, dist: 0.2, noise: 0.05 })), at(tone([{ wave: 'square', vol: 40 }, { wave: 'square', vol: 30, coarse: 6, detune: 14 }], 0.07, { type: 'lp', cut: 900, res: 0.5 }), 0, 50, 0.06, 45)] },   // a muffled clank
  'pop-f5': { peak: 0.3, layers: [at(metal(0.3), 0, 62, 0.25, 90, [L.reverb(0.2, 0.6)]), at(metal(0.2), 0.02, 67, 0.15, 60), at(noise({ type: 'lp', cut: 3000, res: 0.4 }, 0.15)),
    at(kick({ start: 220, end: 70, decay: 150, dist: 0.4 }))] },
  // The Heart: wet and organic
  'shot-f6': { peak: 0.2, layers: [at(kick({ start: 160, end: 55, decay: 140, dist: 0.1, click: 0.1 })), at(noise({ type: 'lp', cut: 600, res: 0.5 }, 0.08), 0, 57, 0.08, 60)] },
  'hit-f6': { peak: 0.2, layers: [at(kick({ start: 200, end: 90, decay: 90, click: 0.12, dist: 0, noise: 0.05 })), at(noise({ type: 'lp', cut: 700, res: 0.3 }, 0.05), 0, 57, 0.05, 60)] },   // soft and wet
  'pop-f6': { peak: 0.32, layers: [at(noise({ type: 'lp', cut: 300, res: 2, env: { amt: 0.7, dec: 0.15, sus: 0 } }, 0.25)), at(kick({ start: 120, end: 40, decay: 250, dist: 0.3 })),
    at(tone([{ wave: 'sine', vol: 90 }], 0.2), 0, 40, 0.2, 80)] },
};

function make(name) {
  const def = SFX[name];
  const song = { bpm: BPM, notes: `${name}: generated by tools/lmms/sfx.mjs`, tracks: def.layers.map((l, i) => ({
    name: 'layer' + (i + 1), inst: l.inst, fx: l.fx, notes: [{ t: (LEAD + l.t) / S16, k: l.k, l: l.l / S16, v: l.v }] })) };
  const ch = L.renderMix(song, name);
  const s0 = Math.round(LEAD * L.SR);
  // cut the lead-in and the silent tail, fade the last 8 ms, set the peak
  let end = ch[0].length;
  while (end > s0 + 100 && Math.abs(ch[0][end - 1]) < 0.0015 && Math.abs(ch[1][end - 1]) < 0.0015) end--;
  const out = ch.map((c) => c.slice(s0, end));
  const n = out[0].length, fade = Math.min(n, Math.round(0.008 * L.SR));
  let pk = 0; for (const c of out) for (const x of c) pk = Math.max(pk, Math.abs(x));
  for (const c of out) for (let i = 0; i < n; i++) c[i] *= (def.peak / Math.max(1e-6, pk)) * (i >= n - fade ? (n - i) / fade : 1);
  mkdirSync(OUT, { recursive: true });
  L.encodeOgg(out, join(OUT, name + '.ogg'), 96);
  L.saveProject(song, join(SRC, name + '.mmp'));
  console.log(`${name}: ${(n / L.SR * 1000).toFixed(0)} ms`);
}

const want = process.argv.slice(2);
for (const name of want.length ? want : Object.keys(SFX)) {
  if (!SFX[name]) { console.error('unknown effect', name, '- known:', Object.keys(SFX).join(' ')); continue; }
  make(name);
}
