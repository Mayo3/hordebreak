// Sound: effects and a small generative soundtrack, synthesised. A file in assets/sound/ replaces
// one of them (sfx/<name>, sfx/<name>-<variant>, music/<track>, music/floor-<n>); see assets/README.md.
// Every effect is rate-limited so big crowds of balls stay pleasant.
import { soundUrl, soundKeys, onAssets } from './assets.js';
let ac = null, master = null, sfxBus = null, fileBus = null, musicBus = null, reverb = null, muted = false;
// player volume (0..1) for music and for sound effects, each on its own gain stage
let musicVol = 1, sfxVol = 1, musicVolNode = null, sfxVolNode = null;
const last = {};
const MASTER = 0.6;

export function initAudio() {
  if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
  try {
    ac = new (window.AudioContext || window.webkitAudioContext)();
    master = ac.createGain(); master.gain.value = muted ? 0 : MASTER;
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.2;
    master.connect(comp); comp.connect(ac.destination);
    // effects go through a gentle low-pass so nothing gets shrill
    sfxVolNode = ac.createGain(); sfxVolNode.gain.value = curve(sfxVol); sfxVolNode.connect(master);
    musicVolNode = ac.createGain(); musicVolNode.gain.value = curve(musicVol); musicVolNode.connect(master);
    sfxBus = ac.createGain(); sfxBus.gain.value = 0.9;
    const soft = ac.createBiquadFilter(); soft.type = 'lowpass'; soft.frequency.value = 2800; soft.Q.value = 0.5;
    sfxBus.connect(soft); soft.connect(sfxVolNode);
    fileBus = ac.createGain(); fileBus.gain.value = 0.8; fileBus.connect(sfxVolNode);   // recorded effects skip the low-pass
    musicBus = ac.createGain(); musicBus.gain.value = 0; musicBus.connect(musicVolNode);
    // a soft room reverb, generated (no impulse file)
    reverb = ac.createConvolver();
    const len = ac.sampleRate * 1.6, ir = ac.createBuffer(2, len, ac.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); }
    reverb.buffer = ir;
    const wet = ac.createGain(); wet.gain.value = 0.22; reverb.connect(wet); wet.connect(sfxVolNode);
    decodeFiles();
    if (music.want) music.play(music.want.name, music.want.opts);
  } catch { ac = null; }
}

// ---------- sound files ----------
const buffers = new Map();   // 'sfx/hit' -> AudioBuffer
let decoding = null;
// Effects are small and all decoded up front. Music is not: a decoded 30 s track is ~11 MB, so only the track
// being played (and the one before, for going back to the map) is kept, decoded when it is first wanted.
function decodeFiles() {
  if (!ac || decoding) return;
  const keys = soundKeys().filter((k) => !k.startsWith('music/'));
  if (!keys.length) return;
  decoding = Promise.all(keys.map((k) => fetch(soundUrl(k)).then((r) => r.arrayBuffer()).then((b) => ac.decodeAudioData(b))
    .then((buf) => { buffers.set(k, buf); }).catch(() => console.warn('sound file failed to load: ' + soundUrl(k)))));
  if (music.want) { const w = music.want; music.cur = null; music.play(w.name, w.opts); }
}
const MUSIC_KEEP = 2, musicLoads = new Map(), musicUsed = [];
function loadMusic(key) {
  if (buffers.has(key)) return Promise.resolve(buffers.get(key));
  if (!musicLoads.has(key)) {
    musicLoads.set(key, fetch(soundUrl(key)).then((r) => r.arrayBuffer()).then((b) => ac.decodeAudioData(b)).then((buf) => {
      buffers.set(key, buf);
      musicUsed.push(key);
      while (musicUsed.length > MUSIC_KEEP) { const old = musicUsed.shift(); if (old !== key) buffers.delete(old); }
      return buf;
    }).catch(() => { console.warn('music file failed to load: ' + soundUrl(key)); return null; }).finally(() => musicLoads.delete(key)));
  }
  return musicLoads.get(key);
}
onAssets(() => { if (ac) decodeFiles(); });
// The floor being played (1-6, 0 outside a run): effects like sfx/hit-f3 give each floor its own sound.
let floorN = 0;
export function setSoundFloor(n) { floorN = n; }
// plays sfx/<name>-<variant>, then sfx/<name>-f<floor> (for plain blocks; special blocks keep their material sound),
// then sfx/<name>, if that file exists; false means use the synthesised one
const FILE_GAP = { hit: 0.04, pop: 0.035, shot: 0.07, pad: 0.06, gate: 0.05, ring: 0.05, coin: 0.05, clash: 0.03 };
let filePopStep = 0, filePopAt = 0;
function playFile(name, variant) {
  let key = `sfx/${name}`;
  if (variant !== undefined && soundUrl(`sfx/${name}-${variant}`)) key = `sfx/${name}-${variant}`;
  else if (floorN && (variant === undefined || variant === 'stone' || !MAT[variant]) && soundUrl(`sfx/${name}-f${floorN}`)) key = `sfx/${name}-f${floorN}`;
  if (!soundUrl(key)) return false;
  const buf = buffers.get(key);
  if (!buf || !ok('file:' + name, FILE_GAP[name] ?? 0.03)) return true;
  const s = ac.createBufferSource(); s.buffer = buf;
  let rate = FILE_GAP[name] ? 0.94 + Math.random() * 0.12 : 1;   // small pitch wobble on frequent sounds
  if (name === 'pop') {                                            // quick successive breaks climb in pitch
    if (ac.currentTime - filePopAt > 0.8) filePopStep = 0;
    filePopAt = ac.currentTime;
    rate *= Math.pow(2, Math.min(7, filePopStep++) * 0.5 / 12);
  }
  s.playbackRate.value = rate;
  s.connect(fileBus); s.start();
  return true;
}

export function setMuted(m) { muted = m; if (master) master.gain.value = m ? 0 : MASTER; }
export function isMuted() { return muted; }
// slider position to gain: a squared curve, so the lower half of the slider is usable
const curve = (v) => v * v;
// volumes 0..1; effects at 0 are skipped entirely (no synth work)
export function setVolumes(music, effects) {
  musicVol = Math.max(0, Math.min(1, music)); sfxVol = Math.max(0, Math.min(1, effects));
  if (!ac) return;
  musicVolNode.gain.setTargetAtTime(curve(musicVol), ac.currentTime, 0.03);
  sfxVolNode.gain.setTargetAtTime(curve(sfxVol), ac.currentTime, 0.03);
}
const quiet = () => muted || sfxVol === 0;

function ok(name, gap) {
  if (!ac || quiet()) return false;
  const t = ac.currentTime;
  if (last[name] && t - last[name] < gap) return false;
  last[name] = t;
  return true;
}

// ---------- building blocks ----------
function tone({ type = 'sine', f0, f1 = f0, dur = 0.1, vol = 0.2, attack = 0.004, delay = 0, at, bus, wet = 0, filter = 0, q = 1, detune = 0 }) {
  const t = (at ?? ac.currentTime) + delay;
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.detune.value = detune;
  o.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  let node = o;
  if (filter) { const fl = ac.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.setValueAtTime(filter, t); fl.frequency.exponentialRampToValueAtTime(Math.max(200, filter * 0.25), t + dur); fl.Q.value = q; o.connect(fl); node = fl; }
  node.connect(g); g.connect(bus || sfxBus);
  if (wet && reverb) { const s = ac.createGain(); s.gain.value = wet; g.connect(s); s.connect(reverb); }
  o.start(t); o.stop(t + dur + 0.03);
}

let noiseBuf = null;
function noise({ dur = 0.2, vol = 0.3, f = 1200, q = 0.8, type = 'lowpass', delay = 0, at, bus, f1, wet = 0 }) {
  if (!noiseBuf) {
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 0.8, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const t = (at ?? ac.currentTime) + delay;
  const s = ac.createBufferSource(), fl = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = noiseBuf; fl.type = type; fl.frequency.setValueAtTime(f, t); fl.Q.value = q;
  if (f1) fl.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(fl); fl.connect(g); g.connect(bus || sfxBus);
  if (wet && reverb) { const sw = ac.createGain(); sw.gain.value = wet; g.connect(sw); sw.connect(reverb); }
  s.start(t, Math.random() * 0.3); s.stop(t + dur + 0.03);
}
const rnd = (a, b) => a + Math.random() * (b - a);

// ---------- effects ----------
let gateStep = 0, gateReset = 0, breakStep = 0, breakReset = 0;
const MAT = {
  stone: { f: 210, type: 'triangle', n: 900 }, ice: { f: 1300, type: 'sine', n: 6000 }, armor: { f: 620, type: 'square', n: 3500 },
  magma: { f: 170, type: 'sawtooth', n: 700 }, coin: { f: 990, type: 'square', n: 4000 }, charged: { f: 520, type: 'sawtooth', n: 5000 },
};
export const sfx = {
  shot() { if (ok('shot', 0.07)) { tone({ type: 'triangle', f0: rnd(330, 380), f1: 140, dur: 0.06, vol: 0.05 }); noise({ dur: 0.03, vol: 0.03, f: 2500, type: 'bandpass' }); } },
  gate() {
    if (!ok('gate', 0.05)) return;
    if (ac.currentTime - gateReset > 0.6) gateStep = 0;
    gateReset = ac.currentTime;
    const f = 520 * Math.pow(2, [0, 2, 4, 7, 9, 12, 14, 16][gateStep++ % 8] / 12);
    tone({ type: 'sine', f0: f, f1: f * 1.02, dur: 0.12, vol: 0.05, wet: 0.4 });
  },
  // springy pad/bar bounce
  pad() { if (ok('pad', 0.06)) { const f = rnd(180, 230); tone({ type: 'sine', f0: f, f1: f * 2.6, dur: 0.12, vol: 0.09 }); tone({ type: 'triangle', f0: f * 2, f1: f * 3.2, dur: 0.08, vol: 0.03, delay: 0.02 }); } },
  ring(k = 0) { if (ok('ring', 0.05)) { const f = 440 * Math.pow(2, [0, 4, 7, 12, 7, 4][k % 6] / 12); tone({ type: 'sine', f0: f, dur: 0.3, vol: 0.055, wet: 0.5 }); } },
  // a ball tapping a block: the sound depends on what the block is made of
  hit(mat = 'stone') {
    if (!ok('hit', 0.04)) return;
    const m = MAT[mat] || MAT.stone, f = m.f * rnd(0.92, 1.1);
    // a low, soft knock (the material only colours it): this plays many times a second
    tone({ type: 'sine', f0: Math.min(420, f) * 1.5, f1: Math.min(420, f) * 0.7, dur: 0.07, vol: 0.06 });
    tone({ type: m.type === 'square' || m.type === 'sawtooth' ? 'triangle' : m.type, f0: Math.min(520, f), dur: 0.04, vol: 0.015, filter: 1000 });
    noise({ dur: 0.025, vol: 0.025, f: Math.min(1000, m.n), type: 'lowpass', q: 0.7 });
  },
  // a block breaking: crunch plus a pop that climbs with quick successive breaks
  pop(mat = 'stone') {
    if (!ok('pop', 0.035)) return;
    // quick successive breaks climb a pentatonic scale over two octaves (like Peggle), then hold at the top
    if (ac.currentTime - breakReset > 1.0) breakStep = 0;
    breakReset = ac.currentTime;
    const m = MAT[mat] || MAT.stone, step = Math.min(10, breakStep++), PENTA = [0, 2, 4, 7, 9];
    const f = 180 * Math.pow(2, (Math.floor(step / 5) * 12 + PENTA[step % 5]) / 12);
    noise({ dur: 0.12, vol: 0.09, f: Math.min(1400, m.n * 0.6), f1: 250, type: 'lowpass' });
    tone({ type: 'triangle', f0: f * 1.6, f1: f, dur: 0.08, vol: 0.05 });
  },
  clash() { if (ok('clash', 0.03)) noise({ dur: 0.05, vol: 0.09, f: 2600, type: 'bandpass', q: 1.2 }); },
  fortHit(big) {
    if (!ok('fort', big ? 0.02 : 0.07)) return;
    tone({ type: 'sine', f0: big ? 120 : 170, f1: 55, dur: big ? 0.3 : 0.12, vol: big ? 0.3 : 0.1 });
    noise({ dur: 0.08, vol: 0.07, f: 900 });
  },
  boom() { if (ok('boom', 0.06)) { noise({ dur: 0.35, vol: 0.2, f: 900, f1: 120 }); tone({ type: 'sine', f0: 130, f1: 40, dur: 0.3, vol: 0.18 }); } },
  turret() { if (ok('turret', 0.15)) { tone({ type: 'square', f0: 520, f1: 160, dur: 0.1, vol: 0.035, filter: 1600 }); noise({ dur: 0.06, vol: 0.03, f: 900, type: 'bandpass' }); } },
  zap() { if (ok('zap', 0.06)) { tone({ type: 'sawtooth', f0: 900, f1: 200, dur: 0.12, vol: 0.04, filter: 2000 }); noise({ dur: 0.1, vol: 0.04, f: 1800, type: 'bandpass' }); } },
  leak() { if (ok('leak', 0.1)) { tone({ type: 'sawtooth', f0: 150, f1: 60, dur: 0.45, vol: 0.18, filter: 1200 }); noise({ dur: 0.35, vol: 0.18, f: 500 }); tone({ type: 'sine', f0: 80, f1: 40, dur: 0.4, vol: 0.25 }); } },
  block() { if (ok('block', 0.08)) tone({ type: 'square', f0: 300, f1: 600, dur: 0.1, vol: 0.06, filter: 2500 }); },
  coin() { if (ok('coin', 0.05)) { tone({ type: 'triangle', f0: 660, dur: 0.06, vol: 0.05 }); tone({ type: 'triangle', f0: 880, dur: 0.14, vol: 0.05, delay: 0.05, wet: 0.3 }); } },
  champ() { if (ok('champ', 0.2)) { [392, 523, 659, 784].forEach((f, i) => tone({ type: 'triangle', f0: f, dur: 0.18, vol: 0.1, delay: i * 0.06, wet: 0.4 })); } },
  // boss getting ready: a low two-note horn
  warn() { if (ok('warn', 0.3)) { tone({ type: 'sawtooth', f0: 147, dur: 0.22, vol: 0.09, filter: 900, attack: 0.03 }); tone({ type: 'sawtooth', f0: 139, dur: 0.3, vol: 0.09, filter: 900, attack: 0.03, delay: 0.22 }); } },
  shock() { if (ok('shock', 0.3)) { noise({ dur: 0.7, vol: 0.25, f: 400, f1: 80 }); tone({ type: 'sine', f0: 90, f1: 35, dur: 0.7, vol: 0.3 }); } },
  // a new row arriving: soft low rumble
  row() { if (ok('row', 1)) { noise({ dur: 0.5, vol: 0.06, f: 260, f1: 120 }); tone({ type: 'sine', f0: 70, f1: 55, dur: 0.45, vol: 0.12, attack: 0.08 }); } },
  fieldClear() {
    if (!ac || quiet()) return;
    [262, 330, 392, 523, 659, 784].forEach((f, i) => tone({ type: 'triangle', f0: f, dur: 0.3, vol: 0.1, delay: i * 0.05, wet: 0.5 }));

  },
  fortDown() {
    if (!ac || quiet()) return;
    noise({ dur: 1.2, vol: 0.35, f: 600, f1: 80 }); tone({ type: 'sine', f0: 110, f1: 30, dur: 1.2, vol: 0.35 });
    [523, 659, 784, 1046].forEach((f, i) => tone({ type: 'triangle', f0: f, dur: 0.4, vol: 0.12, delay: 0.5 + i * 0.09, wet: 0.5 }));
  },
  win() { if (!ac || quiet()) return; [523, 659, 784, 1046].forEach((f, i) => tone({ type: 'triangle', f0: f, dur: 0.28, vol: 0.11, delay: i * 0.08, wet: 0.5 })); },
  lose() { if (!ac || quiet()) return; [392, 330, 262, 196].forEach((f, i) => tone({ type: 'triangle', f0: f, f1: f * 0.97, dur: 0.45, vol: 0.12, delay: i * 0.2, wet: 0.5 })); },
  click() { if (ok('click', 0.03)) tone({ type: 'sine', f0: 520, f1: 700, dur: 0.05, vol: 0.07 }); },
  card(i = 0) { if (!ac || quiet()) return; noise({ dur: 0.18, vol: 0.05, f: 2000 + i * 500, f1: 6000, type: 'bandpass', q: 0.7, delay: i * 0.09 }); },
  pick() { if (!ac || quiet()) return; [659, 880, 1175].forEach((f, i) => tone({ type: 'triangle', f0: f, dur: 0.22, vol: 0.1, delay: i * 0.05, wet: 0.5 })); },
  set() { if (!ac || quiet()) return; [523, 659, 784, 1046, 1318].forEach((f, i) => tone({ type: 'triangle', f0: f, dur: 0.32, vol: 0.11, delay: i * 0.07, wet: 0.5 })); },
  heal() { if (ok('heal', 0.15)) tone({ type: 'sine', f0: 660, f1: 990, dur: 0.2, vol: 0.09, wet: 0.4 }); },
};
// a sound file with the effect's name wins over the synthesised version
for (const name of Object.keys(sfx)) {
  const synth = sfx[name];
  sfx[name] = (...a) => { if (ac && playFile(name, a[0])) return; synth(...a); };
}

// ---------- music ----------
// A small step sequencer: drums, bass, chords, an arpeggio and a lead line generated from a seed.
// Each floor gets its own key, tempo and tune; bosses get a darker, driving track.
const SCALES = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10] };
const PROGS = { major: [[0, 4, 5, 3], [0, 5, 3, 4], [3, 4, 0, 5]], minor: [[0, 5, 2, 6], [0, 3, 4, 4], [0, 6, 5, 4]], dorian: [[0, 3, 0, 4], [0, 6, 3, 4]] };
// techno: four-on-the-floor, off-beat hats, rolling bass, an acid line; each floor gets its own key and tune
const TRACKS = {
  title: { scale: 'minor', root: 45, bpm: 122, drums: 0.8, lead: 0.6 },
  floor: { scale: 'minor', root: 45, bpm: 126, drums: 1, lead: 1 },
  boss: { scale: 'minor', root: 43, bpm: 134, drums: 1.3, lead: 1 },
  menu: { scale: 'dorian', root: 45, bpm: 118, drums: 0.45, lead: 0.4 },
};
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
function mrng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 100000) / 100000; }; }

export const music = {
  want: null, cur: null, timer: 0, step: 0, next: 0, intensity: 0.5,
  src: null,
  play(name, opts = {}) {
    this.want = { name, opts };
    if (!ac) return;
    const key = name + '|' + (opts.seed || 0);
    if (this.cur && this.cur.key === key) return;
    // a music file for this track (music/floor-3, then music/floor) replaces the generated tune
    const fkey = opts.seed && soundUrl(`music/${name}-${opts.seed}`) ? `music/${name}-${opts.seed}` : soundUrl('music/' + name) ? 'music/' + name : null;
    if (fkey) return this.playFile(key, fkey);
    const base = TRACKS[name] || TRACKS.floor, R = mrng((opts.seed || 1) * 7919 + name.length);
    const scaleName = opts.scale || (name === 'floor' ? ['minor', 'dorian', 'minor', 'dorian', 'minor', 'minor'][(opts.seed || 0) % 6] : base.scale);
    const tr = { key, name, ...base, scale: SCALES[scaleName], prog: PROGS[scaleName][Math.floor(R() * PROGS[scaleName].length)],
      root: base.root + (opts.seed ? [0, 2, -3, 5, -2, 3][(opts.seed || 0) % 6] : 0), bpm: base.bpm + (opts.seed || 0) % 4 * 3 };
    // a two-bar lead motif and an arpeggio shape, both from the seed
    tr.motif = Array.from({ length: 32 }, (_, i) => (i % 4 === 0 || R() < 0.35 ? (R() < 0.2 ? -1 : Math.floor(R() * 5)) : null));
    tr.arp = [0, 2, 1, 2, 0, 2, 1, 3].map((v) => (R() < 0.25 ? (v + 1) % 4 : v));
    // a 16-step acid line: which steps play, which slide up an octave
    tr.acid = Array.from({ length: 16 }, (_, i) => ({ on: i % 4 === 2 || R() < 0.45, deg: [0, 0, 2, 4, 6, 7][Math.floor(R() * 6)], up: R() < 0.25, acc: R() < 0.3 }));
    musicBus.gain.cancelScheduledValues(ac.currentTime);
    musicBus.gain.setTargetAtTime(0, ac.currentTime, 0.15);
    const old = this.src; this.src = null;
    setTimeout(() => {
      if (old) old.stop();
      if (this.cur && this.cur.key !== key && this.want && this.want.name !== name) return;   // something newer took over
      this.cur = tr; this.step = 0; this.next = ac.currentTime + 0.08;
      musicBus.gain.cancelScheduledValues(ac.currentTime);
      musicBus.gain.setTargetAtTime(0.32, ac.currentTime, 0.4);
      if (!this.timer) this.timer = setInterval(() => this.tick(), 25);
    }, this.cur ? 350 : 0);
  },
  // loops a music file; the first time it is wanted it is decoded first (the old track fades out meanwhile)
  playFile(key, fkey) {
    const buf = buffers.get(fkey), old = this.src;
    this.cur = { key, file: true };
    this.src = null;
    musicBus.gain.cancelScheduledValues(ac.currentTime);
    musicBus.gain.setTargetAtTime(0, ac.currentTime, 0.15);
    if (!buf) {
      setTimeout(() => { if (old) old.stop(); }, 600);
      loadMusic(fkey).then((b) => { if (b && this.cur && this.cur.key === key && !this.src) { this.cur = null; this.play(this.want.name, this.want.opts); } });
      return;
    }
    const i = musicUsed.indexOf(fkey); if (i >= 0) { musicUsed.splice(i, 1); musicUsed.push(fkey); }   // most recently used
    setTimeout(() => {
      if (old) old.stop();
      if (!this.cur || this.cur.key !== key) return;
      const s = ac.createBufferSource(); s.buffer = buf; s.loop = true; s.connect(musicBus); s.start();
      this.src = s;
      musicBus.gain.cancelScheduledValues(ac.currentTime);
      musicBus.gain.setTargetAtTime(0.35, ac.currentTime, 0.4);   // the rendered tracks are mastered loud; this sits them under the effects
    }, old ? 450 : 0);
  },
  stop() { this.want = null; if (!ac) return; musicBus.gain.setTargetAtTime(0, ac.currentTime, 0.3); setTimeout(() => { if (!this.want) { this.cur = null; if (this.src) { this.src.stop(); this.src = null; } } }, 900); },
  setIntensity(x) { this.intensity = Math.max(0, Math.min(1, x)); },
  tick() {
    const tr = this.cur;
    if (!tr || tr.file || !ac || ac.state !== 'running') return;
    const sp = 60 / tr.bpm / 4;                         // one 16th
    while (this.next < ac.currentTime + 0.12) { this.playStep(tr, this.step, this.next, sp); this.step++; this.next += sp; }
  },
  playStep(tr, n, t, sp) {
    const B = musicBus, I = this.intensity, D = tr.drums;
    const bar = Math.floor(n / 16) % 4, s16 = n % 16, deg = tr.prog[bar];
    const note = (d, oct = 0) => { const sc = tr.scale, o = Math.floor(d / 7); return tr.root + sc[((d % 7) + 7) % 7] + 12 * (o + oct); };
    const chord = [deg, deg + 2, deg + 4];
    const phrase = Math.floor(n / 64), breakdown = phrase % 4 === 3 && n % 64 < 32 && tr.name !== 'boss';
    const fill = n % 64 >= 60;
    // kick: four on the floor (dropped for half a phrase every few phrases, the classic breakdown)
    if (s16 % 4 === 0 && !breakdown) {
      tone({ type: 'sine', f0: 160, f1: 45, dur: 0.22, vol: 0.55 * Math.min(1, D), at: t, bus: B });
      noise({ dur: 0.015, vol: 0.05, f: 3000, type: 'bandpass', at: t, bus: B });
    }
    // clap on 2 and 4, rolls in the fill
    if ((s16 === 4 || s16 === 12 || (fill && s16 % 2 === 1)) && D > 0.4) {
      for (const dl of [0, 0.012, 0.024]) noise({ dur: 0.09, vol: 0.07 * D, f: 1400, type: 'bandpass', q: 1.4, at: t + dl, bus: B, wet: 0.25 });
    }
    // hats: off-beat open hat, 16th closed hats when it gets busy
    if (D >= 0.4) {
      if (s16 % 4 === 2) noise({ dur: 0.09, vol: 0.035 * D, f: 4200, type: 'bandpass', q: 0.8, at: t, bus: B });
      else if (I > 0.35 || tr.name === 'boss') noise({ dur: 0.02, vol: 0.014 * D, f: 5000, type: 'bandpass', q: 0.8, at: t, bus: B });
    }
    // rolling bass: 16ths on the off-beats, under the kick
    if (s16 % 4 !== 0) {
      const m = note(deg, -1) + (s16 % 4 === 3 ? 12 : 0);
      tone({ type: 'sawtooth', f0: mtof(m), dur: sp * 0.8, vol: 0.1, filter: 500 + I * 700, q: 6, at: t, bus: B });
    }
    // pumping pad: a chord each beat that ducks right after the kick
    if (s16 % 4 === 0 && !breakdown) for (const d of chord) { const f = mtof(note(d, 1)); tone({ type: 'sawtooth', f0: f, dur: sp * 3.6, vol: 0.012, attack: sp * 1.2, filter: 1600, at: t, bus: B, wet: 0.5, detune: (d % 2 ? 9 : -9) }); }
    if (breakdown && s16 === 0) for (const d of chord) tone({ type: 'triangle', f0: mtof(note(d, 1)), dur: sp * 15, vol: 0.04, attack: 0.4, at: t, bus: B, wet: 0.7 });
    // acid line: resonant saw whose filter opens as the action heats up
    if (tr.lead > 0.5 && (I > 0.3 || tr.name === 'boss' || phrase % 2 === 1)) {
      const a = tr.acid[s16];
      if (a.on) {
        const m = note(chord[0] + a.deg, 0) + (a.up ? 12 : 0);
        tone({ type: 'sawtooth', f0: mtof(m), dur: sp * (a.acc ? 1.6 : 0.9), vol: a.acc ? 0.045 : 0.03, filter: 900 + 2600 * I + (a.acc ? 1500 : 0), q: 9, at: t, bus: B, wet: 0.3 });
      }
    }
    // a bright stab every other bar on the last off-beat
    if (tr.lead > 0.5 && s16 === 14 && bar % 2 === 1) for (const d of chord) tone({ type: 'square', f0: mtof(note(d, 1)), dur: sp * 1.5, vol: 0.014, filter: 1800, at: t, bus: B, wet: 0.6 });
  },
};

// Silence everything while the app is in the background (phone home button, tab switch), resume on return.
if (typeof document !== 'undefined') {
  const bg = () => { if (!ac) return; if (document.hidden) ac.suspend(); else ac.resume(); };
  document.addEventListener('visibilitychange', bg);
  document.addEventListener('pause', () => ac && ac.suspend());   // Capacitor/Cordova app events
  document.addEventListener('resume', () => ac && ac.resume());
}
