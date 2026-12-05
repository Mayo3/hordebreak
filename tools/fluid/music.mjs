// Composes the soundtrack (cyberpunk: dark synthwave) and renders it with FluidSynth and the GeneralUser GS
// SoundFont into assets/sound/music/.
//   node tools/fluid/music.mjs                 every track
//   node tools/fluid/music.mjs floor-2 boss-2  just these
// Each song below is a short description (tempo, key, chords, sounds, drum style); the parts are generated from it.
// The song is written to MIDI twice in a row and the second pass is kept, so reverb tails wrap around the loop.
// Drums and music are rendered separately, so the music can duck under the kick (the synthwave "pump").
// Tools (paths can be overridden with FLUIDSYNTH, FFMPEG, SOUNDFONT): FluidSynth 2.6, ffmpeg 8 with libvorbis,
// GeneralUser GS 2.0 (free for commercial use; see D:/tools/soundfonts/LICENSE.txt).
// KEEP=1 keeps the .mid and .wav files in assets-src/music/ for listening or editing in a DAW.
import { writeFileSync, readFileSync, mkdirSync, rmSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = join(ROOT, 'assets', 'sound', 'music'), SRC = join(ROOT, 'assets-src', 'music');
const FS = process.env.FLUIDSYNTH || 'D:/tools/fluidsynth/bin/fluidsynth.exe';
const FF = process.env.FFMPEG || 'D:/tools/ffmpeg/bin/ffmpeg.exe';
const SF = process.env.SOUNDFONT || 'D:/tools/soundfonts/GeneralUser-GS.sf2';
const RATE = 44100, PPQ = 480, SIX = PPQ / 4;   // ticks per 16th note
const TARGET_LUFS = -13;                       // same loudness as the old soundtrack

// ---------- theory ----------
const PC = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };
const QUAL = { '': [0, 4, 7], m: [0, 3, 7], dim: [0, 3, 6], sus2: [0, 2, 7], sus4: [0, 5, 7], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], 7: [0, 4, 7, 10], madd9: [0, 3, 7, 14], add9: [0, 4, 7, 14] };
const MODES = { minor: [0, 2, 3, 5, 7, 8, 10], phrygian: [0, 1, 3, 5, 7, 8, 10], harmonic: [0, 2, 3, 5, 7, 8, 11], dorian: [0, 2, 3, 5, 7, 9, 10] };
function chord(name) { const m = name.match(/^([A-G][b#]?)(.*)$/); const iv = QUAL[m[2]]; return { root: PC[m[1]], iv, pcs: iv.map((i) => (PC[m[1]] + i) % 12) }; }
const notesIn = (pcs, lo, hi) => { const o = []; for (let m = lo; m <= hi; m++) if (pcs.includes(m % 12)) o.push(m); return o; };
const nearest = (arr, m) => arr.reduce((a, b) => (Math.abs(b - m) < Math.abs(a - m) ? b : a));
function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; }
const pick = (R, a) => a[Math.floor(R() * a.length)];

// ---------- GM sounds in GeneralUser GS ----------
const P = { synthBass1: 38, synthBass2: 39, fingerBass: 33, square: 80, saw: 81, charang: 84, bassLead: 87, warmPad: 89, polyPad: 90, haloPad: 94, sweepPad: 95,
  crystal: 98, atmos: 99, echoes: 102, synthStr: 50, synthStr2: 51, brass: 62, brass2: 63, choir: 52, revCymbal: 119, bells: 14 };
const KIT = { power: 16, electronic: 24, tr808: 25 };
const D = { kick: 36, kick2: 35, snare: 38, clap: 39, snare2: 40, hat: 42, pedal: 44, ohat: 46, tomLo: 45, tomMid: 47, tomHi: 50, crash: 49, ride: 51, splash: 55, china: 52 };

// ---------- the songs ----------
// bpm, key (root + mode), prog (one chord per bar, or per `chordBars`), sounds, drum style, bass style, arp style
const SONGS = {
  title:   { seed: 11, bpm: 100, root: 'A', mode: 'minor', prog: ['Am', 'F', 'C', 'G'], chordBars: 2, bass: 'pulse8', drums: 'half', kit: 'tr808', pad: P.sweepPad, arp: P.crystal, lead: P.brass, arpRate: 8, calm: true },
  menu:    { seed: 12, bpm: 92, root: 'D', mode: 'dorian', prog: ['Dm7', 'Bbmaj7', 'Fmaj7', 'C'], chordBars: 2, bass: 'long', drums: 'soft', kit: 'electronic', pad: P.warmPad, arp: P.echoes, lead: P.square, arpRate: 8, calm: true },
  'floor-1': { seed: 21, bpm: 112, root: 'E', mode: 'minor', prog: ['Em', 'C', 'G', 'D'], bass: 'pulse8', drums: 'four', kit: 'tr808', pad: P.polyPad, arp: P.saw, lead: P.saw },
  'floor-2': { seed: 22, bpm: 116, root: 'C', mode: 'minor', prog: ['Cm', 'Ab', 'Eb', 'Bb'], bass: 'gallop', drums: 'four', kit: 'electronic', pad: P.sweepPad, arp: P.square, lead: P.charang },
  'floor-3': { seed: 23, bpm: 108, root: 'F#', mode: 'minor', prog: ['F#m', 'D', 'A', 'E'], bass: 'offbeat', drums: 'half', kit: 'tr808', pad: P.haloPad, arp: P.crystal, lead: P.square },
  'floor-4': { seed: 24, bpm: 120, root: 'B', mode: 'phrygian', prog: ['Bm', 'C', 'Bm', 'A'], bass: 'octave16', drums: 'four', kit: 'electronic', pad: P.polyPad, arp: P.saw, lead: P.bassLead },
  'floor-5': { seed: 25, bpm: 118, root: 'G', mode: 'harmonic', prog: ['Gm', 'Eb', 'Cm', 'D'], bass: 'gallop', drums: 'four', kit: 'power', pad: P.synthStr, arp: P.square, lead: P.brass },
  'floor-6': { seed: 26, bpm: 124, root: 'C#', mode: 'minor', prog: ['C#m', 'A', 'E', 'B'], bass: 'octave16', drums: 'four', kit: 'tr808', pad: P.sweepPad, arp: P.saw, lead: P.saw },
  'boss-1':  { seed: 31, bpm: 128, root: 'E', mode: 'phrygian', prog: ['Em', 'F', 'Em', 'D'], bass: 'octave16', drums: 'boss', kit: 'power', pad: P.synthStr2, arp: P.saw, lead: P.brass, boss: true },
  'boss-2':  { seed: 32, bpm: 132, root: 'C', mode: 'harmonic', prog: ['Cm', 'Ab', 'Fm', 'G'], bass: 'gallop', drums: 'boss', kit: 'electronic', pad: P.polyPad, arp: P.square, lead: P.charang, boss: true },
  'boss-3':  { seed: 33, bpm: 126, root: 'F#', mode: 'phrygian', prog: ['F#m', 'G', 'F#m', 'E'], bass: 'octave16', drums: 'boss', kit: 'tr808', pad: P.choir, arp: P.crystal, lead: P.saw, boss: true },
  'boss-4':  { seed: 34, bpm: 136, root: 'D', mode: 'harmonic', prog: ['Dm', 'Bb', 'Gm', 'A'], bass: 'octave16', drums: 'boss', kit: 'power', pad: P.synthStr, arp: P.saw, lead: P.bassLead, boss: true },
  'boss-5':  { seed: 35, bpm: 130, root: 'G', mode: 'phrygian', prog: ['Gm', 'Ab', 'Gm', 'F'], bass: 'gallop', drums: 'boss', kit: 'electronic', pad: P.sweepPad, arp: P.square, lead: P.brass2, boss: true },
  'boss-6':  { seed: 36, bpm: 140, root: 'C#', mode: 'harmonic', prog: ['C#m', 'A', 'F#m', 'G#'], bass: 'octave16', drums: 'boss', kit: 'power', pad: P.choir, arp: P.saw, lead: P.saw, boss: true },
};
const BARS = 16;   // 8 bars build-up, 8 bars full (with the lead); the loop goes straight back to the build-up

// ---------- composing ----------
// a part is a list of notes { t (ticks), d (ticks), n (MIDI note), v (velocity) } on one channel
function compose(name, S) {
  const R = rng(S.seed * 7919);
  const key = { root: PC[S.root], scale: MODES[S.mode].map((i) => (PC[S.root] + i) % 12) };
  const cb = S.chordBars || 1, bar = 16 * SIX;
  const chordAt = (b) => chord(S.prog[Math.floor(b / cb) % S.prog.length]);
  const full = (b) => b >= 8;
  const parts = { bass: [], pad: [], arp: [], echo: [], lead: [], drums: [], fx: [] };
  const add = (p, t, d, n, v) => parts[p].push({ t: Math.round(t), d: Math.max(10, Math.round(d)), n, v: Math.max(1, Math.min(127, Math.round(v))) });
  const kicks = [];

  for (let b = 0; b < BARS; b++) {
    const ch = chordAt(b), t0 = b * bar, broot = 33 + ((ch.root - 33 % 12 + 12) % 12);   // bass root in A1..G#2
    // ---- pad: the chord near middle C, held (gated in 8ths on the calm tracks' build-up for movement)
    const voice = ch.pcs.map((pc) => nearest(notesIn([pc], 52, 72), 62)).sort((a, c) => a - c);
    if (S.calm && !full(b)) for (let k = 0; k < 8; k++) for (const n of voice) add('pad', t0 + k * 2 * SIX, SIX * 1.6, n, 48 + (k % 2 ? 0 : 10));
    else for (const n of voice) add('pad', t0, bar - 20, n, full(b) ? 62 : 52);
    // ---- bass
    const st = S.bass;
    for (let s = 0; s < 16; s++) {
      let on = false, n = broot, d = SIX * 0.9, v = 96;
      if (st === 'pulse8') { on = s % 2 === 0; d = SIX * 1.7; v = s % 4 === 0 ? 104 : 88; }
      else if (st === 'octave16') { on = true; n = broot + (s % 2 ? 12 : 0); v = s % 4 === 0 ? 108 : 86; }
      else if (st === 'gallop') { on = [0, 2, 3, 4, 6, 7, 8, 10, 11, 12, 14, 15].includes(s); v = s % 4 === 0 ? 106 : 84; }
      else if (st === 'offbeat') { on = s % 4 === 2 || (s === 0); d = SIX * 1.5; n = s === 0 ? broot : broot + 12; v = 96; }
      else if (st === 'long') { on = s === 0 || s === 10; d = s === 0 ? SIX * 9.5 : SIX * 5.5; v = 92; }
      if (s === 14 && b % 2 === 1 && st !== 'long' && R() < 0.6) n = broot + (ch.iv[1] > 3 ? 7 : 7);   // a fifth leading into the next bar
      if (on) add('bass', t0 + s * SIX, d, n, v);
    }
    // ---- arp: chord tones over two octaves, with a dotted-8th echo panned the other way
    const tones = notesIn(ch.pcs, 60, 84);
    const rate = S.arpRate || 16, stepT = 16 / rate * SIX, up = [...tones, ...tones.slice(1, -1).reverse()];
    for (let k = 0; k < rate; k++) {
      if (S.calm && !full(b) && b < 2) break;   // the calm tracks open on the pad alone
      const n = up[(k + b * 3) % up.length], t = t0 + k * stepT;
      add('arp', t, stepT * 0.7, n, (k % 4 === 0 ? 78 : 62) * (full(b) ? 1 : 0.85));
      add('echo', t + 3 * SIX, stepT * 0.6, n, (k % 4 === 0 ? 44 : 34));
    }
    // ---- drums
    const dr = S.drums, fill = b % 8 === 7;
    const kick = (s, v = 118) => { add('drums', t0 + s * SIX, SIX, D.kick, v); kicks.push(t0 + s * SIX); };
    if (b % 8 === 0) add('drums', t0, SIX * 4, D.crash, full(b) ? 100 : 80);
    const light = !full(b) && b < 4;   // the first bars of the build-up: hats and kick only
    for (let s = 0; s < 16; s++) {
      if (fill && s >= 12) { add('drums', t0 + s * SIX, SIX, [D.tomHi, D.tomMid, D.tomLo, D.snare][s - 12], 100 + (s - 12) * 6); if (s === 12) kick(s); continue; }
      if (dr === 'four' || dr === 'boss') { if (s % 4 === 0) kick(s); if (dr === 'boss' && (s === 14 || (s === 7 && b % 2))) kick(s, 100); }
      else if (dr === 'half') { if (s === 0 || s === 10 || (s === 6 && b % 2)) kick(s); }
      else if (dr === 'soft') { if (s === 0 || s === 10) kick(s, 96); }
      if (!light && (s === 4 || s === 12)) { add('drums', t0 + s * SIX, SIX, dr === 'half' || dr === 'soft' ? D.snare2 : D.snare, dr === 'soft' ? 84 : 112); if (dr !== 'soft') add('drums', t0 + s * SIX, SIX, D.clap, 88); }
      const hats = dr === 'boss' || (full(b) && dr === 'four') ? 1 : 2;
      if (s % hats === 0) add('drums', t0 + s * SIX, SIX * 0.5, D.hat, s % 4 === 2 ? 84 : 58 + (R() * 12 | 0));
      if ((dr === 'four' || dr === 'boss') && full(b) && s % 4 === 2) add('drums', t0 + s * SIX, SIX, D.ohat, 70);
    }
    // a reversed cymbal swells into the full section
    if (b === 7) add('fx', t0 + 8 * SIX, SIX * 8, 60, 90);
  }

  // ---- lead: a 2-bar motif, played over the full section and moved to fit each chord
  const rhythms = S.boss
    ? [[0, 2, 3, 6, 8, 10, 11, 14], [0, 3, 6, 8, 9, 10, 12, 14], [0, 2, 4, 6, 7, 10, 12, 13]]
    : S.calm ? [[0, 6, 8, 12], [0, 4, 10, 14], [2, 6, 8, 14]] : [[0, 3, 6, 10, 12], [0, 2, 6, 8, 11, 14], [0, 4, 6, 10, 14]];
  const motif = [];   // [16th step within 2 bars, scale step offset, length in 16ths]
  for (let half = 0; half < 2; half++) {
    const r = pick(R, rhythms);
    let deg = half === 0 ? 0 : pick(R, [2, 4, -1]);
    r.forEach((s, i) => { const len = (r[i + 1] ?? 16) - s; motif.push([half * 16 + s, deg, Math.min(len, S.calm ? 6 : 4)]); deg += pick(R, [-1, -1, 1, 1, 2, -2, 0]); });
  }
  const scaleNotes = notesIn(key.scale, 64, 88);
  for (let b = 8; b < BARS; b += 2) {
    const ch = chordAt(b), anchor = nearest(notesIn(ch.pcs, 67, 79), 72), ai = scaleNotes.indexOf(nearest(scaleNotes, anchor));
    const varied = b >= 12;
    for (const [s, deg, len] of motif) {
      const bb = b + (s >= 16 ? 1 : 0);
      let n = scaleNotes[Math.max(0, Math.min(scaleNotes.length - 1, ai + deg + (varied && s >= 16 ? 1 : 0)))];
      if (s % 4 === 0) n = nearest(notesIn(chordAt(bb).pcs, n - 4, n + 4).concat(n), n);   // strong beats land on the chord
      add('lead', b * 16 * SIX + s * SIX, len * SIX * 0.92, n, s % 4 === 0 ? 100 : 86);
    }
  }
  return { parts, kicks, ticks: BARS * bar };
}

// ---------- MIDI ----------
function vlq(n) { const out = [n & 0x7f]; while ((n >>= 7)) out.unshift((n & 0x7f) | 0x80); return out; }
function trackBytes(events) {   // events: [tick, bytes[]] sorted by tick
  events.sort((a, b) => a[0] - b[0] || a[2] - b[2]);
  const data = []; let last = 0;
  for (const [t, bytes] of events) { data.push(...vlq(t - last), ...bytes); last = t; }
  data.push(0, 0xff, 0x2f, 0);
  return [...Buffer.from('MTrk'), ...u32(data.length), ...data];
}
const u32 = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
// channel layout and mix: program, volume (CC7), pan (CC10), reverb (CC91), chorus (CC93)
function channels(S) {
  return {
    bass: { ch: 0, prog: S.boss ? P.synthBass2 : P.synthBass1, vol: 100, pan: 64, rev: 10, cho: 0 },
    pad: { ch: 1, prog: S.pad, vol: S.calm ? 82 : 70, pan: 64, rev: 70, cho: 60 },
    arp: { ch: 2, prog: S.arp, vol: 72, pan: 44, rev: 50, cho: 20 },
    echo: { ch: 3, prog: S.arp, vol: 62, pan: 88, rev: 80, cho: 20 },
    lead: { ch: 4, prog: S.lead, vol: 88, pan: 64, rev: 60, cho: 30 },
    fx: { ch: 5, prog: P.revCymbal, vol: 70, pan: 64, rev: 40, cho: 0 },
    drums: { ch: 9, prog: KIT[S.kit], vol: 108, pan: 64, rev: 30, cho: 0 },
  };
}
function writeMidi(file, S, song, which) {
  const C = channels(S), len = song.ticks;
  const tempo = Math.round(60e6 / S.bpm);
  const tracks = [trackBytes([[0, [0xff, 0x51, 3, (tempo >> 16) & 255, (tempo >> 8) & 255, tempo & 255], 0], [len * 2 + 2 * 16 * SIX, [0xff, 0x01, 1, 32], 9]])];
  for (const [p, notes] of Object.entries(song.parts)) {
    if (which === 'drums' ? p !== 'drums' : p === 'drums') continue;
    const c = C[p], ch = c.ch, ev = [];
    ev.push([0, [0xb0 | ch, 0, ch === 9 ? 0 : 0], 0], [0, [0xc0 | ch, c.prog], 1], [0, [0xb0 | ch, 7, c.vol], 2], [0, [0xb0 | ch, 10, c.pan], 2], [0, [0xb0 | ch, 91, c.rev], 2], [0, [0xb0 | ch, 93, c.cho], 2]);
    for (let pass = 0; pass < 2; pass++) for (const n of notes) {
      const t = n.t + pass * len;
      ev.push([t, [0x90 | ch, n.n, n.v], 4], [t + n.d, [0x80 | ch, n.n, 0], 3]);
    }
    tracks.push(trackBytes(ev));
  }
  const head = [...Buffer.from('MThd'), ...u32(6), 0, 1, 0, tracks.length, (PPQ >> 8) & 255, PPQ & 255];
  writeFileSync(file, Buffer.from([...head, ...tracks.flat()]));
}

// ---------- audio ----------
function render(mid, wav) {
  execFileSync(FS, ['-ni', '-q', '-g', '0.45', '-r', String(RATE), '-O', 's16', '-T', 'wav', '-F', wav,
    '-o', 'synth.reverb.active=1', '-o', 'synth.reverb.room-size=0.75', '-o', 'synth.reverb.damp=0.35', '-o', 'synth.reverb.width=0.9', '-o', 'synth.reverb.level=0.7',
    '-o', 'synth.chorus.active=1', '-o', 'synth.chorus.depth=6', '-o', 'synth.chorus.level=1.2', SF, mid], { stdio: ['ignore', 'ignore', 'inherit'] });
}
function readWav(file) {
  const b = readFileSync(file); let o = 12, fmt = null, data = null;
  while (o < b.length - 8) { const id = b.toString('ascii', o, o + 4), n = b.readUInt32LE(o + 4); if (id === 'fmt ') fmt = { ch: b.readUInt16LE(o + 10), bits: b.readUInt16LE(o + 22) }; if (id === 'data') { data = b.subarray(o + 8, o + 8 + n); break; } o += 8 + n + (n & 1); }
  if (!fmt || fmt.bits !== 16 || fmt.ch !== 2) throw new Error('unexpected wav format in ' + file);
  const frames = data.length / 4, L = new Float32Array(frames), Rr = new Float32Array(frames);
  for (let i = 0; i < frames; i++) { L[i] = data.readInt16LE(i * 4) / 32768; Rr[i] = data.readInt16LE(i * 4 + 2) / 32768; }
  return [L, Rr];
}
function writeWav(file, [L, Rr]) {
  const n = L.length, b = Buffer.alloc(44 + n * 4);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22);
  b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) { b.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(L[i] * 32767))), 44 + i * 4); b.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(Rr[i] * 32767))), 46 + i * 4); }
  writeFileSync(file, b);
}
// integrated loudness (EBU R128) as ffmpeg measures it
function measure(wav) {
  const r = spawnSync(FF, ['-hide_banner', '-nostats', '-i', wav, '-af', 'ebur128=framelog=quiet', '-f', 'null', '-'], { encoding: 'utf8' });
  const m = ((r.stderr || '') + (r.stdout || '')).match(/I:\s+(-?[\d.]+) LUFS/g);
  return m ? parseFloat(m[m.length - 1].match(/-?[\d.]+/)[0]) : -20;
}

function build(name) {
  const S = SONGS[name]; if (!S) throw new Error('no song ' + name);
  const t0 = Date.now();
  const song = compose(name, S);
  const tmp = join(SRC, name);
  writeMidi(tmp + '.music.mid', S, song, 'music');
  writeMidi(tmp + '.drums.mid', S, song, 'drums');
  render(tmp + '.music.mid', tmp + '.music.wav');
  render(tmp + '.drums.mid', tmp + '.drums.wav');
  const mus = readWav(tmp + '.music.wav'), drm = readWav(tmp + '.drums.wav');
  // keep the second pass: exactly one loop, with the first pass's reverb tails already in it
  const secPerTick = 60 / S.bpm / PPQ, len = Math.round(song.ticks * secPerTick * RATE);
  const cut = (st) => st.map((c) => { const o = new Float32Array(len); o.set(c.subarray(len, Math.min(c.length, 2 * len))); return o; });
  const M = cut(mus), Dr = cut(drm);
  // sidechain: the music dips under every kick and comes back over ~a quarter of a beat
  const duck = new Float32Array(len).fill(1), depth = S.calm ? 0.25 : 0.42, back = 60 / S.bpm * 0.45 * RATE;
  for (const k of song.kicks) { const s = Math.round(k * secPerTick * RATE); for (let i = 0; i < back && s + i < len; i++) duck[s + i] = Math.min(duck[s + i], 1 - depth * Math.pow(1 - i / back, 1.6)); }
  const mix = [new Float32Array(len), new Float32Array(len)];
  for (let c = 0; c < 2; c++) for (let i = 0; i < len; i++) mix[c][i] = M[c][i] * duck[i] * 1.0 + Dr[c][i] * 0.9;
  // loudness to the target, then a soft clip for the peaks
  writeWav(tmp + '.mix.wav', mix);
  const gain = Math.pow(10, (TARGET_LUFS - measure(tmp + '.mix.wav')) / 20);
  for (let c = 0; c < 2; c++) for (let i = 0; i < len; i++) { const x = mix[c][i] * gain; mix[c][i] = Math.abs(x) < 0.7 ? x : Math.sign(x) * (0.7 + 0.29 * Math.tanh((Math.abs(x) - 0.7) / 0.29)); }
  writeWav(tmp + '.final.wav', mix);
  execFileSync(FF, ['-hide_banner', '-loglevel', 'error', '-y', '-i', tmp + '.final.wav', '-c:a', 'libvorbis', '-q:a', '3', join(OUT, name + '.ogg')]);
  const got = measure(tmp + '.final.wav');
  if (!process.env.KEEP) for (const f of ['.music.wav', '.drums.wav', '.mix.wav', '.final.wav', '.music.mid', '.drums.mid']) rmSync(tmp + f, { force: true });
  console.log(`${name}: ${(len / RATE).toFixed(1)} s, ${got.toFixed(1)} LUFS, ${((Date.now() - t0) / 1000).toFixed(1)} s to make`);
}

mkdirSync(OUT, { recursive: true }); mkdirSync(SRC, { recursive: true });
const want = process.argv.slice(2);
for (const name of want.length ? want : Object.keys(SONGS)) build(name);
