// Composes the soundtrack (upbeat synth-pop) and renders it with LMMS into assets/sound/music/.
//   node tools/lmms/music.mjs                 every track
//   node tools/lmms/music.mjs floor-2 boss-2  just these
// Each song is described below (key, tempo, chords, instruments, drum style); parts are generated from that,
// every track is rendered on its own by LMMS, then mixed here: levels, kick sidechain pumping, a seamless
// loop (the song is rendered twice and the second pass is kept, so reverb tails wrap around), loudness.
// The editable LMMS project of each song is saved to assets-src/music/<name>.mmp.
// KEEP_STEMS=1 keeps the per-track renders so REUSE=1 can re-mix without rendering again.
import { mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as L from './lmms.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = join(ROOT, 'assets', 'sound', 'music'), SRC = join(ROOT, 'assets-src', 'music');

// ---------- theory ----------
const PC = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };
const QUAL = { '': [0, 4, 7], m: [0, 3, 7], dim: [0, 3, 6], sus2: [0, 2, 7], sus4: [0, 5, 7], 7: [0, 4, 7, 10], maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10], add9: [0, 4, 7, 14], madd9: [0, 3, 7, 14] };
const MODES = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10] };
function chord(name) { const m = name.match(/^([A-G][b#]?)(.*)$/); return { root: PC[m[1]], iv: QUAL[m[2]], pcs: QUAL[m[2]].map((i) => (PC[m[1]] + i) % 12) }; }
// the key's scale, bent so the bar's chord fits (an E major chord in A minor brings its G#)
function barScale(key, ch) {
  const sc = MODES[key.mode].map((i) => (key.root + i) % 12);
  for (const p of ch.pcs) if (!sc.includes(p)) { const j = sc.findIndex((s) => (s + 1) % 12 === p || (s + 11) % 12 === p); if (j >= 0) sc[j] = p; }
  return sc;
}
const notesIn = (pcs, lo, hi) => { const o = []; for (let m = lo; m <= hi; m++) if (pcs.includes(m % 12)) o.push(m); return o; };
const nearest = (arr, m) => arr.reduce((a, b) => (Math.abs(b - m) < Math.abs(a - m) ? b : a));
function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; }
const pick = (R, a) => a[Math.floor(R() * a.length)];

// ---------- instruments ----------
const I = {
  kick: () => L.kicker({ start: 165, end: 46, decay: 340, dist: 0.25, click: 0.35, slope: 0.07, gain: 1 }),
  kickHard: () => L.kicker({ start: 190, end: 44, decay: 300, dist: 0.6, distEnd: 0.3, click: 0.55, slope: 0.09, gain: 1 }),
  snare: () => L.kicker({ start: 260, end: 180, decay: 160, noise: 0.75, click: 0.3, dist: 0.15, slope: 0.2, gain: 0.8 }),
  clap: () => L.osc({ osc: [{ wave: 'noise', vol: 100 }], env: { dec: 0.11, sus: 0, rel: 0.06 }, filter: { type: 'bp', cut: 1300, res: 1.2 } }),
  hat: () => L.osc({ osc: [{ wave: 'noise', vol: 100 }], env: { dec: 0.035, sus: 0, rel: 0.02 }, filter: { type: 'hp', cut: 8000, res: 0.4 } }),
  ohat: () => L.osc({ osc: [{ wave: 'noise', vol: 100 }], env: { dec: 0.22, sus: 0, rel: 0.08 }, filter: { type: 'hp', cut: 7000, res: 0.4 } }),
  shaker: () => L.osc({ osc: [{ wave: 'noise', vol: 100 }], env: { att: 0.012, dec: 0.045, sus: 0, rel: 0.02 }, filter: { type: 'bp', cut: 6500, res: 0.8 } }),
  crash: () => L.osc({ osc: [{ wave: 'noise', vol: 100 }, { wave: 'square', vol: 12, coarse: 31 }, { wave: 'square', vol: 10, coarse: 37, detune: 30 }], env: { dec: 1.5, sus: 0, rel: 0.8 }, filter: { type: 'hp', cut: 4500, res: 0.3 } }),
  metal: () => L.osc({ osc: [{ wave: 'square', vol: 50 }, { wave: 'square', vol: 40, coarse: 6, detune: 12 }, { wave: 'square', vol: 30, coarse: 17, detune: 25 }], env: { dec: 0.07, sus: 0, rel: 0.05 }, filter: { type: 'bp', cut: 3200, res: 1.5 } }),
  tom: () => L.kicker({ start: 220, end: 95, decay: 220, dist: 0.1, click: 0.2, slope: 0.12, gain: 0.8 }),
  riser: () => L.osc({ osc: [{ wave: 'noise', vol: 100 }], env: { att: 1.6, dec: 0.1, sus: 1, rel: 0.05 }, filter: { type: 'bp', cut: 3500, res: 1, env: { amt: 0.6, att: 1.6, sus: 1 } } }),
  // pitched
  bassSynth: () => L.osc({ osc: [{ wave: 'saw', vol: 60 }, { wave: 'square', vol: 45, coarse: -12 }, { wave: 'sine', vol: 50, coarse: -12 }], env: { dec: 0.3, sus: 0.6, rel: 0.05 }, filter: { type: 'moog', cut: 650, res: 0.35, env: { amt: 0.45, dec: 0.16, sus: 0 } } }),
  bassGrit: () => L.osc({ osc: [{ wave: 'saw', vol: 55, detune: 9 }, { wave: 'saw', vol: 55, detune: -9 }, { wave: 'sine', vol: 60, coarse: -12 }], env: { dec: 0.25, sus: 0.7, rel: 0.05 }, filter: { type: 'lp2x', cut: 900, res: 0.6, env: { amt: 0.4, dec: 0.12, sus: 0 } } }),
  bassSub: () => L.osc({ osc: [{ wave: 'sine', vol: 80 }, { wave: 'tri', vol: 35, coarse: 12 }], env: { att: 0.01, dec: 0.4, sus: 0.8, rel: 0.12 } }),
  bassSquare: () => L.osc({ osc: [{ wave: 'square', vol: 55 }, { wave: 'sine', vol: 60, coarse: -12 }], env: { dec: 0.12, sus: 0.5, rel: 0.03 }, filter: { type: 'lp', cut: 1100, res: 0.5, env: { amt: 0.3, dec: 0.08, sus: 0 } } }),
  pad: () => L.osc({ osc: [{ wave: 'saw', vol: 40, detune: 11 }, { wave: 'saw', vol: 40, detune: -13 }, { wave: 'tri', vol: 35, coarse: -12 }], env: { att: 0.06, dec: 0.5, sus: 0.85, rel: 0.25 }, filter: { type: 'lp', cut: 2200, res: 0.3 } }),
  padAir: () => L.osc({ osc: [{ wave: 'saw', vol: 30, detune: 14 }, { wave: 'sine', vol: 50, coarse: 12 }, { wave: 'tri', vol: 40, detune: -8 }], env: { att: 0.5, dec: 0.5, sus: 0.9, rel: 0.9 }, filter: { type: 'lp', cut: 2600, res: 0.2 } }),
  padDark: () => L.osc({ osc: [{ wave: 'saw', vol: 40, detune: 9 }, { wave: 'square', vol: 30, detune: -9 }, { wave: 'saw', vol: 30, coarse: -12 }], env: { att: 0.1, dec: 0.5, sus: 0.85, rel: 0.3 }, filter: { type: 'moog', cut: 1300, res: 0.4 } }),
  stab: () => L.osc({ osc: [{ wave: 'saw', vol: 45, detune: 12 }, { wave: 'square', vol: 40, detune: -10 }, { wave: 'saw', vol: 30, coarse: 12 }], env: { dec: 0.14, sus: 0.1, rel: 0.08 }, filter: { type: 'lp', cut: 2400, res: 0.4, env: { amt: 0.4, dec: 0.1, sus: 0 } } }),
  pluck: () => L.osc({ osc: [{ wave: 'square', vol: 50 }, { wave: 'saw', vol: 40, detune: 7 }, { wave: 'sine', vol: 40, coarse: 12 }], env: { dec: 0.22, sus: 0.15, rel: 0.12 }, filter: { type: 'lp', cut: 1500, res: 0.45, env: { amt: 0.55, dec: 0.12, sus: 0 } } }),
  sawLead: () => L.osc({ osc: [{ wave: 'saw', vol: 45, detune: 10 }, { wave: 'saw', vol: 45, detune: -10 }, { wave: 'square', vol: 30, coarse: -12 }], env: { att: 0.008, dec: 0.3, sus: 0.7, rel: 0.12 }, filter: { type: 'lp', cut: 3400, res: 0.3 } }),
  bell: () => L.osc({ osc: [{ wave: 'sine', vol: 70 }, { wave: 'sine', vol: 30, coarse: 12 }, { wave: 'sine', vol: 18, coarse: 19, detune: 4 }], env: { dec: 0.9, sus: 0.05, rel: 0.7 } }),
  squareLead: () => L.osc({ osc: [{ wave: 'square', vol: 55 }, { wave: 'square', vol: 25, coarse: 12, detune: 6 }], env: { att: 0.005, dec: 0.2, sus: 0.6, rel: 0.08 }, filter: { type: 'lp', cut: 2800, res: 0.4 } }),
  brass: () => L.osc({ osc: [{ wave: 'saw', vol: 50, detune: 8 }, { wave: 'saw', vol: 45, detune: -8 }, { wave: 'saw', vol: 30, coarse: 12 }], env: { att: 0.03, dec: 0.3, sus: 0.75, rel: 0.12 }, filter: { type: 'lp', cut: 1400, res: 0.3, env: { amt: 0.5, att: 0.06, dec: 0.25, sus: 0.3 } } }),
  arp: () => L.osc({ osc: [{ wave: 'saw', vol: 50 }, { wave: 'square', vol: 40, detune: 6 }], env: { dec: 0.13, sus: 0.15, rel: 0.08 }, filter: { type: 'lp', cut: 2200, res: 0.5, env: { amt: 0.35, dec: 0.08, sus: 0 } } }),
  glass: () => L.osc({ osc: [{ wave: 'tri', vol: 60 }, { wave: 'sine', vol: 40, coarse: 12 }, { wave: 'sine', vol: 20, coarse: 24 }], env: { dec: 0.3, sus: 0.05, rel: 0.35 } }),
};

// ---------- parts ----------
// rhythm templates for a two-bar lead phrase: [start 16th, length in 16ths]
const RHY = {
  pop: [[0, 2], [2, 2], [4, 3], [7, 1], [8, 4], [12, 2], [14, 2], [16, 2], [18, 2], [20, 3], [23, 1], [24, 6]],
  anthem: [[0, 3], [3, 3], [6, 2], [8, 6], [14, 2], [16, 3], [19, 3], [22, 2], [24, 8]],
  slow: [[0, 4], [4, 2], [6, 2], [8, 8], [16, 4], [20, 4], [24, 8]],
  drive: [[0, 2], [2, 1], [3, 1], [4, 2], [6, 2], [8, 3], [11, 1], [12, 4], [16, 2], [18, 1], [19, 1], [20, 2], [22, 2], [24, 8]],
  boss: [[0, 3], [3, 3], [6, 2], [8, 2], [10, 2], [12, 4], [16, 3], [19, 3], [22, 2], [24, 4], [28, 2], [30, 2]],
  sparse: [[0, 6], [6, 2], [8, 8], [20, 2], [22, 2], [24, 8]],
};
// a lead melody for one 8-bar section: a two-bar motif stated over the changing chords, the last two bars cadence
function lead(R, key, chords, rhythm, lo, hi, startBar) {
  const out = [], moves = rhythm.map((_, i) => (i === 0 ? 0 : pick(R, [-2, -1, -1, -1, 1, 1, 1, 2, 0, 3, -3])));
  let anchor = (lo + hi) >> 1;
  for (let seg = 0; seg < 4; seg++) {
    const b0 = seg * 2, c0 = chord(chords[b0]);
    anchor = nearest(notesIn(c0.pcs, lo + 3, hi - 5), anchor + (seg === 2 ? 2 : 0));
    const cad = seg === 3;
    let idxNotes = notesIn(barScale(key, c0), lo, hi), idx = idxNotes.indexOf(anchor);
    for (let i = 0; i < rhythm.length; i++) {
      let [t, l] = rhythm[i];
      if (cad && t >= 16) { if (t > 16) break; l = 14; }       // cadence: hold the first note of the last bar
      const bar = b0 + Math.floor(t / 16), ch = chord(chords[bar]), sc = notesIn(barScale(key, ch), lo, hi);
      idx = Math.max(0, Math.min(sc.length - 1, idx + moves[i]));
      let m = sc[idx];
      if (t % 8 === 0 || l >= 4) m = nearest(notesIn(cad && t >= 16 ? [ch.root] : ch.pcs, lo, hi), m);   // strong beats land on the chord
      idx = sc.indexOf(m);
      out.push({ t: (startBar + b0) * 16 + t, k: m, l: Math.max(1, l - 0.25), v: 90 + (t % 8 === 0 ? 20 : 0) });
    }
  }
  return out;
}
const bassRoot = (pc) => 33 + ((pc - 9 + 12) % 12);
const BASS = {
  octave8: [...Array(8)].map((_, i) => [i * 2, 1.6, i % 2 ? 12 : 0]),
  pulse8: [...Array(8)].map((_, i) => [i * 2, 1.5, 0]),
  pulse16: [...Array(16)].map((_, i) => [i, 0.8, i % 4 === 2 ? 12 : 0]),
  sync: [[0, 3, 0], [3, 3, 0], [6, 2, 12], [8, 3, 0], [11, 3, 0], [14, 2, 7]],
  long: [[0, 7, 0], [8, 5, 0], [14, 2, 7]],
  heart: [[0, 1.5, 0], [2, 4, 0], [8, 1.5, 0], [10, 4, 0], [14, 2, 12]],
  gallop: [...Array(4)].flatMap((_, b) => [[b * 4, 1, 0], [b * 4 + 1, 1, 0], [b * 4 + 2, 2, 12]]),
};
function bass(chords, pattern, bar0) {
  return chords.flatMap((c, b) => { const r = bassRoot(chord(c).root); return BASS[pattern].map(([t, l, o]) => ({ t: (bar0 + b) * 16 + t, k: r + o, l, v: t % 4 === 0 ? 110 : 90 })); });
}
function voicing(c, lo) { const ch = chord(c); return ch.iv.slice(0, 4).map((i) => { let m = ch.root + i; while (m < lo) m += 12; return m; }).sort((a, b) => a - b); }
function pad(chords, style, bar0, lo = 55) {
  return chords.flatMap((c, b) => {
    const v = voicing(c, lo), t0 = (bar0 + b) * 16;
    if (style === 'hold') return v.map((k) => ({ t: t0, k, l: 15.5, v: 80 }));
    if (style === 'stab') return [2, 6, 10, 14].flatMap((s) => v.map((k) => ({ t: t0 + s, k, l: 1, v: 95 })));
    if (style === 'stab2') return [0, 3, 6, 10, 12].flatMap((s) => v.map((k) => ({ t: t0 + s, k, l: 1.2, v: 95 })));
    return [0, 4, 8, 12].flatMap((s) => v.map((k) => ({ t: t0 + s, k, l: 3.6, v: 85 })));   // 'pump'
  });
}
function arp(chords, style, bar0, lo = 62) {
  const SEQ = { up: [0, 1, 2, 3], updown: [0, 1, 2, 3, 4, 3, 2, 1], wide: [0, 2, 1, 3, 2, 4, 3, 5] };
  return chords.flatMap((c, b) => {
    const v0 = voicing(c, lo).slice(0, 3), v = [...v0, ...v0.map((k) => k + 12)], seq = SEQ[style.seq || 'updown'];
    const step = style.rate === 8 ? 2 : 1;
    return [...Array(16 / step)].map((_, i) => ({ t: (bar0 + b) * 16 + i * step, k: v[seq[i % seq.length] % v.length], l: step * 0.7, v: i % 4 === 0 ? 100 : 75 }));
  });
}
// drums for one bar: returns { part: [[16th, vel]] } ; sec 'A' is lighter than 'B'; last = last bar of the section (fill)
const D = {
  pop(sec, b, last) { return { kick: [[0, 110], [8, 105], ...(sec === 'B' ? [[6, 80], [10, 80]] : [])], snare: [[4, 100], [12, 100]], clap: [[12, 70]],
    hat: [...Array(8)].map((_, i) => [i * 2, i % 2 ? 70 : 95]).concat(sec === 'B' ? [[3, 50], [11, 50]] : []), ohat: [[14, 70]] }; },
  four(sec) { return { kick: [0, 4, 8, 12].map((t) => [t, 110]), clap: [[4, 100], [12, 100]], ohat: [2, 6, 10, 14].map((t) => [t, 75]),
    hat: sec === 'B' ? [...Array(16)].map((_, i) => [i, i % 2 ? 55 : 80]) : [] }; },
  half(sec) { return { kick: [[0, 110], [10, 90]], snare: [[8, 95]], shaker: [...Array(16)].map((_, i) => [i, i % 4 === 2 ? 85 : 55]),
    hat: sec === 'B' ? [...Array(8)].map((_, i) => [i * 2, 70]) : [] }; },
  machine(sec) { return { kick: [[0, 110], [6, 95], [8, 105]], snare: [[4, 100], [12, 100]], metal: [...Array(16)].map((_, i) => [i, [100, 40, 60, 40][i % 4]]),
    hat: sec === 'B' ? [2, 6, 10, 14].map((t) => [t, 80]) : [] }; },
  heart(sec) { return { kick: [[0, 115], [2, 85], [8, 115], [10, 85]], clap: [[4, 100], [12, 100]], hat: [...Array(16)].map((_, i) => [i, i % 4 === 2 ? 85 : 50]),
    ohat: sec === 'B' ? [[14, 70]] : [] }; },
  drive(sec) { return { kick: [0, 4, 8, 12].map((t) => [t, 115]).concat(sec === 'B' ? [[15, 70]] : []), snare: [[4, 105], [12, 105]], clap: [[12, 80]],
    hat: [...Array(16)].map((_, i) => [i, i % 2 ? 60 : 90]), ohat: [2, 6, 10, 14].map((t) => [t, 70]) }; },
  chill(sec) { return { kick: [[0, 95], [10, 80]], snare: [[4, 70], [12, 70]], shaker: [...Array(8)].map((_, i) => [i * 2 + (i % 2 ? 0.33 : 0), i % 2 ? 50 : 75]),
    hat: sec === 'B' ? [[6, 50], [14, 50]] : [] }; },
};
function drums(style, sections, kickInst) {
  const parts = {};
  const add = (p, t, v, k = 57, l = 1) => (parts[p] ||= []).push({ t, k, l, v });
  let bar = 0;
  for (const sec of sections) for (let b = 0; b < 8; b++, bar++) {
    const last = b === 7, bar16 = bar * 16, d = D[style](sec, b, last);
    for (const [p, hits] of Object.entries(d)) for (const [t, v] of hits) {
      if (last && t >= 12 && (p === 'kick' || p === 'hat' || p === 'ohat')) continue;   // room for the fill
      if (p === 'clap') { for (const f of [0, 1 / 12, 2 / 12]) add('clap', bar16 + t + f, v * (f ? 0.7 : 1)); continue; }
      add(p, bar16 + t, v);
    }
    if (b === 0) add('crash', bar16, 90, 57, 8);
    if (last) { for (let s = 12; s < 16; s++) add(sec === 'B' ? 'snare' : 'tom', bar16 + s, 60 + (s - 12) * 15, sec === 'B' ? 57 : 50 + s); }
    if (last && sec === 'A') add('riser', bar16, 70, 57, 16);
  }
  const inst = { kick: kickInst, snare: I.snare(), clap: I.clap(), hat: I.hat(), ohat: I.ohat(), shaker: I.shaker(), crash: I.crash(), metal: I.metal(), tom: I.tom(), riser: I.riser() };
  return Object.entries(parts).map(([p, notes]) => ({ name: p, inst: inst[p], notes, fx: p === 'clap' || p === 'snare' ? [L.reverb(0.2, 0.7)] : p === 'crash' ? [L.reverb(0.3, 0.8)] : [] }));
}

// ---------- songs ----------
// chords: A section (8 bars) then B section (8 bars); 16 bars loop. Tempos: 96, 100, 120, 125 or 150, where 16 bars
// fits a whole number of bars at a tempo LMMS can encode exactly (see encodeOgg); 128 or 160 would not loop seamlessly.
const SONGS = {
  title: { key: 'G major', bpm: 120, seed: 11, A: ['Em', 'C', 'G', 'D', 'Em', 'C', 'G', 'D'], B: ['C', 'D', 'Em', 'Em', 'C', 'D', 'G', 'D'],
    drums: 'pop', bass: ['octave8', 'bassSynth'], pad: ['pump', 'pad'], lead: ['sawLead', 'anthem', 'anthem', 67, 86], arp: { inst: 'arp', seq: 'updown', in: 'B' } },
  menu: { key: 'C major', bpm: 100, seed: 5, A: ['Cmaj7', 'Am7', 'Fmaj7', 'G', 'Cmaj7', 'Am7', 'Fmaj7', 'G'], B: ['Dm7', 'Em7', 'Fmaj7', 'G', 'Dm7', 'Em7', 'Fmaj7', 'Gsus4'],
    drums: 'chill', bass: ['long', 'bassSub'], pad: ['hold', 'padAir'], lead: ['bell', 'sparse', 'slow', 67, 84], arp: { inst: 'glass', seq: 'wide', rate: 8, in: 'B' }, kick: 'kick', calm: true },
  // Meadow Outpost: bright and bouncy
  'floor-1': { key: 'F major', bpm: 120, seed: 21, A: ['F', 'C', 'Dm', 'Bb', 'F', 'C', 'Dm', 'Bb'], B: ['Bb', 'C', 'Am', 'Dm', 'Bb', 'C', 'F', 'F'],
    drums: 'pop', bass: ['octave8', 'bassSynth'], pad: ['pump', 'pad'], lead: ['pluck', 'pop', 'pop', 65, 84], arp: { inst: 'glass', seq: 'up', rate: 8, in: 'B' } },
  // Ember Canyon: hot, gritty, four on the floor
  'floor-2': { key: 'A minor', bpm: 125, seed: 32, A: ['Am', 'F', 'C', 'G', 'Am', 'F', 'C', 'G'], B: ['F', 'G', 'Am', 'Am', 'F', 'G', 'E', 'E'],
    drums: 'four', bass: ['sync', 'bassGrit'], pad: ['pump', 'padDark'], lead: ['sawLead', 'pop', 'drive', 64, 83], arp: { inst: 'arp', seq: 'updown', in: 'B' } },
  // Frost Keep: slow, glassy, half-time
  'floor-3': { key: 'E minor', bpm: 100, seed: 43, A: ['Em', 'Cmaj7', 'G', 'D', 'Em', 'Cmaj7', 'G', 'D'], B: ['Am7', 'C', 'Em', 'D', 'Am7', 'C', 'B', 'B'],
    drums: 'half', bass: ['long', 'bassSub'], pad: ['hold', 'padAir'], lead: ['bell', 'slow', 'sparse', 67, 88], arp: { inst: 'glass', seq: 'wide', in: 'AB' } },
  // Storm Spire: fast arpeggios, rolling bass
  'floor-4': { key: 'D minor', bpm: 125, seed: 54, A: ['Dm', 'Bb', 'F', 'C', 'Dm', 'Bb', 'F', 'C'], B: ['Gm', 'Bb', 'F', 'A', 'Gm', 'Bb', 'C', 'A'],
    drums: 'four', bass: ['pulse16', 'bassSynth'], pad: ['stab', 'stab'], lead: ['sawLead', 'drive', 'anthem', 64, 84], arp: { inst: 'arp', seq: 'wide', in: 'AB' } },
  // Iron Citadel: mechanical, square waves, metal percussion
  'floor-5': { key: 'G minor', bpm: 120, seed: 65, A: ['Gm', 'Gm', 'Eb', 'F', 'Gm', 'Gm', 'Eb', 'F'], B: ['Cm', 'D', 'Gm', 'Eb', 'Cm', 'D', 'Eb', 'D'],
    drums: 'machine', bass: ['pulse8', 'bassSquare'], pad: ['stab2', 'stab'], lead: ['squareLead', 'drive', 'pop', 62, 81], arp: { inst: 'arp', seq: 'up', rate: 8, in: 'B' } },
  // The Heart: dark, a heartbeat kick
  'floor-6': { key: 'B minor', bpm: 125, seed: 76, A: ['Bm', 'G', 'Em', 'F#', 'Bm', 'G', 'Em', 'F#'], B: ['G', 'A', 'Bm', 'Bm', 'G', 'A', 'F#', 'F#'],
    drums: 'heart', bass: ['heart', 'bassGrit'], pad: ['pump', 'padDark'], lead: ['brass', 'pop', 'anthem', 62, 81], arp: { inst: 'arp', seq: 'updown', in: 'B' } },
  // bosses: the floor's colour, faster and heavier
  'boss-1': { key: 'D minor', bpm: 150, seed: 121, A: ['Dm', 'Bb', 'C', 'A', 'Dm', 'Bb', 'C', 'A'], B: ['Gm', 'A', 'Dm', 'Bb', 'Gm', 'A', 'Bb', 'A'],
    drums: 'drive', bass: ['gallop', 'bassSynth'], pad: ['stab', 'stab'], lead: ['pluck', 'boss', 'drive', 62, 84], arp: { inst: 'arp', seq: 'up', in: 'B' }, kick: 'kickHard' },
  'boss-2': { key: 'A minor', bpm: 150, seed: 132, A: ['Am', 'Am', 'F', 'E', 'Am', 'Am', 'F', 'E'], B: ['Dm', 'E', 'Am', 'F', 'Dm', 'E', 'F', 'E'],
    drums: 'drive', bass: ['gallop', 'bassGrit'], pad: ['pump', 'padDark'], lead: ['sawLead', 'boss', 'boss', 64, 84], arp: { inst: 'arp', seq: 'updown', in: 'AB' }, kick: 'kickHard' },
  'boss-3': { key: 'E minor', bpm: 125, seed: 143, A: ['Em', 'C', 'Am', 'B', 'Em', 'C', 'Am', 'B'], B: ['C', 'B', 'Em', 'Em', 'C', 'D', 'B', 'B'],
    drums: 'half', bass: ['sync', 'bassGrit'], pad: ['hold', 'padDark'], lead: ['bell', 'boss', 'drive', 64, 88], arp: { inst: 'glass', seq: 'wide', in: 'AB' }, kick: 'kickHard', hats16: true },
  'boss-4': { key: 'D minor', bpm: 150, seed: 154, A: ['Dm', 'Dm', 'Bb', 'C', 'Dm', 'Dm', 'Bb', 'C'], B: ['Gm', 'A', 'Bb', 'C', 'Gm', 'A', 'Bb', 'A'],
    drums: 'drive', bass: ['pulse16', 'bassSynth'], pad: ['stab2', 'stab'], lead: ['sawLead', 'drive', 'boss', 64, 84], arp: { inst: 'arp', seq: 'wide', in: 'AB' }, kick: 'kickHard' },
  'boss-5': { key: 'G minor', bpm: 150, seed: 165, A: ['Gm', 'Ab', 'Gm', 'D', 'Gm', 'Ab', 'Gm', 'D'], B: ['Cm', 'Ab', 'D', 'D', 'Cm', 'Ab', 'Eb', 'D'],
    drums: 'machine', bass: ['gallop', 'bassSquare'], pad: ['stab2', 'stab'], lead: ['squareLead', 'boss', 'drive', 62, 81], arp: { inst: 'arp', seq: 'up', in: 'B' }, kick: 'kickHard' },
  'boss-6': { key: 'B minor', bpm: 150, seed: 176, A: ['Bm', 'G', 'C', 'F#', 'Bm', 'G', 'C', 'F#'], B: ['Em', 'F#', 'Bm', 'G', 'Em', 'F#', 'G', 'F#'],
    drums: 'drive', bass: ['gallop', 'bassGrit'], pad: ['pump', 'padDark'], lead: ['brass', 'boss', 'anthem', 62, 83], arp: { inst: 'arp', seq: 'updown', in: 'AB' }, kick: 'kickHard' },
};

// mix levels (dB of each part's loudness relative to the kick) and which parts duck under the kick
const LEVEL = { kick: 0, snare: -3, clap: -5, hat: -14, ohat: -15, shaker: -15, crash: -15, metal: -15, tom: -6, riser: -17, bass: -3, pad: -10, arp: -12, lead: -5 };
const PUMP = { pad: 0.55, bass: 0.35, arp: 0.3 };

function build(name, S) {
  const [kroot, kmode] = S.key.split(' '), key = { root: PC[kroot], mode: kmode }, R = rng(S.seed);
  const spb = 60 / S.bpm / 4;  // seconds per 16th
  const both = (fn) => [...fn(S.A, 0, 'A'), ...fn(S.B, 8, 'B')];
  const leadNotes = [...lead(R, key, S.A, RHY[S.lead[1]], S.lead[3], S.lead[4] - 3, 0), ...lead(R, key, S.B, RHY[S.lead[2]], S.lead[3] + 3, S.lead[4], 8)];
  const tracks = [
    ...drums(S.drums, ['A', 'B'], I[S.kick || 'kick']()),
    { name: 'bass', inst: I[S.bass[1]](), notes: both((c, b) => bass(c, S.bass[0], b)) },
    { name: 'pad', inst: I[S.pad[1]](), notes: both((c, b) => pad(c, S.pad[0], b)), fx: [L.reverb(0.35, 0.85)] },
    { name: 'lead', inst: I[S.lead[0]](), notes: leadNotes, fx: [L.delay(spb * 3, 0.3, 0.22), L.reverb(0.25, 0.8)] },
  ];
  if (S.arp) tracks.push({ name: 'arp', inst: I[S.arp.inst](), notes: both((c, b, sec) => (S.arp.in.includes(sec) ? arp(c, S.arp, b) : [])), fx: [L.delay(spb * 3, 0.35, 0.25), L.reverb(0.3, 0.85)] });
  if (S.hats16) { const h = tracks.find((t) => t.name === 'hat'); if (h) for (let i = 0; i < 256; i += 1) if (!h.notes.some((n) => n.t === i)) h.notes.push({ t: i, k: 57, l: 1, v: i % 2 ? 45 : 65 }); }
  return { bpm: S.bpm, tracks, notes: `${name}: ${S.key}, ${S.bpm} bpm. Generated by tools/lmms/music.mjs` };
}
const twice = (song, len16) => ({ ...song, tracks: song.tracks.map((t) => ({ ...t, notes: [...t.notes, ...t.notes.map((n) => ({ ...n, t: n.t + len16 }))] })) });

function activeRms(a) {          // loudness of the parts that play (sparse parts like the crash aren't judged by their silence)
  const W = 2205; let sum = 0, n = 0;
  for (let i = 0; i + W <= a.length; i += W) { let s = 0; for (let j = i; j < i + W; j++) s += a[j] * a[j]; s /= W; if (s > 1e-6) { sum += s; n++; } }
  return n ? Math.sqrt(sum / n) : 0;
}

function make(name) {
  const S = SONGS[name], song = build(name, S);
  const len16 = 256, L16 = 60 / S.bpm / 4 * L.SR, len = Math.round(len16 * L16);
  const stems = L.renderStems(twice(song, len16), name, !!process.env.REUSE);
  const kept = (st) => st[0].subarray(len, 2 * len);     // loudness is judged on the pass that's kept
  const kickRms = activeRms(kept(stems.kick));
  const kicks = song.tracks.find((t) => t.name === 'kick').notes.map((n) => Math.round(n.t * L16));
  const mix = [new Float32Array(len), new Float32Array(len)];
  for (const tr of song.tracks) {
    const st = stems[tr.name]; if (!st) { console.warn('  no stem for', tr.name); continue; }
    const g = kickRms / Math.max(1e-6, activeRms(kept(st))) * Math.pow(10, ((LEVEL[tr.name] ?? -10) + (S.calm && tr.name === 'kick' ? -4 : 0)) / 20);
    tr.vol = Math.min(200, Math.round(100 * g));    // saved into the editable project too
    const duck = PUMP[tr.name] ? new Float32Array(len).fill(1) : null;
    if (duck) for (const k of kicks) for (let i = 0; i < 0.25 * L.SR; i++) { const d = 1 - PUMP[tr.name] * Math.exp(-i / (0.07 * L.SR)) * Math.min(1, i / 60 + 0.4); const j = (k + i) % len; duck[j] = Math.min(duck[j], d); }
    for (let c = 0; c < 2; c++) for (let i = 0; i < len; i++) mix[c][i] += (st[c][len + i] || 0) * g * (duck ? duck[i] : 1);
  }
  // loudness to about -15 dBFS RMS, then a soft clip for the peaks
  let s = 0; for (const c of mix) for (const x of c) s += x * x;
  const gain = Math.pow(10, -15 / 20) / Math.sqrt(s / (2 * len));
  let peak = 0, clipped = 0;
  for (const c of mix) for (let i = 0; i < len; i++) { let x = c[i] * gain; const a = Math.abs(x); if (a > 0.75) clipped++, x = Math.sign(x) * (0.75 + 0.24 * Math.tanh((a - 0.75) / 0.24)); c[i] = x; peak = Math.max(peak, Math.abs(x)); }
  mkdirSync(OUT, { recursive: true });
  L.encodeOgg(mix, join(OUT, name + '.ogg'), 112);
  L.saveProject(song, join(SRC, name + '.mmp'));
  if (!process.env.KEEP_STEMS) L.dropStems(name);   // KEEP_STEMS=1 keeps them for REUSE=1 re-mixes
  console.log(`${name}: ${(len / L.SR).toFixed(1)} s loop, peak ${peak.toFixed(2)} (${(100 * clipped / (2 * len)).toFixed(2)}% limited), ${song.tracks.length} tracks`);
}

const want = process.argv.slice(2);
for (const name of want.length ? want : Object.keys(SONGS)) {
  if (!SONGS[name]) { console.error('unknown song', name, '- known:', Object.keys(SONGS).join(' ')); continue; }
  make(name);
}
