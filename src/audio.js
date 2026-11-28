// Synthesised sound: effects and a small generative soundtrack (no audio files).
// Every effect is rate-limited so big crowds of balls stay pleasant.
let ac = null, master = null, sfxBus = null, musicBus = null, reverb = null, muted = false;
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
    sfxBus = ac.createGain(); sfxBus.gain.value = 0.9; sfxBus.connect(master);
    musicBus = ac.createGain(); musicBus.gain.value = 0; musicBus.connect(master);
    // a soft room reverb, generated (no impulse file)
    reverb = ac.createConvolver();
    const len = ac.sampleRate * 1.6, ir = ac.createBuffer(2, len, ac.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); }
    reverb.buffer = ir;
    const wet = ac.createGain(); wet.gain.value = 0.22; reverb.connect(wet); wet.connect(master);
    if (music.want) music.play(music.want.name, music.want.opts);
  } catch { ac = null; }
}

export function setMuted(m) { muted = m; if (master) master.gain.value = m ? 0 : MASTER; }
export function isMuted() { return muted; }

function ok(name, gap) {
  if (!ac || muted) return false;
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
  ring(k = 0) { if (ok('ring', 0.05)) { const f = 880 * Math.pow(2, [0, 4, 7, 12, 16, 19, 24][k % 7] / 12); tone({ type: 'sine', f0: f, dur: 0.35, vol: 0.06, wet: 0.6 }); tone({ type: 'sine', f0: f * 2.01, dur: 0.2, vol: 0.02, wet: 0.6 }); } },
  // a ball tapping a block: the sound depends on what the block is made of
  hit(mat = 'stone') {
    if (!ok('hit', 0.04)) return;
    const m = MAT[mat] || MAT.stone, f = m.f * rnd(0.92, 1.1);
    tone({ type: m.type, f0: f * 1.6, f1: f, dur: 0.05, vol: 0.045, filter: m.n });
    noise({ dur: 0.03, vol: 0.035, f: m.n, type: 'bandpass', q: 1.5 });
  },
  // a block breaking: crunch plus a pop that climbs with quick successive breaks
  pop(mat = 'stone') {
    if (!ok('pop', 0.035)) return;
    if (ac.currentTime - breakReset > 0.8) breakStep = 0;
    breakReset = ac.currentTime;
    const m = MAT[mat] || MAT.stone, step = Math.min(14, breakStep++);
    const f = 300 * Math.pow(2, step / 12);
    noise({ dur: 0.12, vol: 0.09, f: m.n * 0.6, f1: 300, type: 'lowpass' });
    tone({ type: 'square', f0: f * 2, f1: f, dur: 0.07, vol: 0.035, filter: 3000 });
    if (mat === 'ice') tone({ type: 'sine', f0: 2400, f1: 1800, dur: 0.15, vol: 0.025, wet: 0.5 });
  },
  clash() { if (ok('clash', 0.03)) noise({ dur: 0.05, vol: 0.09, f: 2600, type: 'bandpass', q: 1.2 }); },
  fortHit(big) {
    if (!ok('fort', big ? 0.02 : 0.07)) return;
    tone({ type: 'sine', f0: big ? 120 : 170, f1: 55, dur: big ? 0.3 : 0.12, vol: big ? 0.3 : 0.1 });
    noise({ dur: 0.08, vol: 0.07, f: 900 });
  },
  boom() { if (ok('boom', 0.06)) { noise({ dur: 0.35, vol: 0.2, f: 900, f1: 120 }); tone({ type: 'sine', f0: 130, f1: 40, dur: 0.3, vol: 0.18 }); } },
  zap() { if (ok('zap', 0.06)) { tone({ type: 'sawtooth', f0: 1600, f1: 300, dur: 0.12, vol: 0.04, filter: 4000 }); noise({ dur: 0.1, vol: 0.05, f: 6000, type: 'highpass' }); } },
  leak() { if (ok('leak', 0.1)) { tone({ type: 'sawtooth', f0: 150, f1: 60, dur: 0.45, vol: 0.18, filter: 1200 }); noise({ dur: 0.35, vol: 0.18, f: 500 }); tone({ type: 'sine', f0: 80, f1: 40, dur: 0.4, vol: 0.25 }); } },
  block() { if (ok('block', 0.08)) tone({ type: 'square', f0: 300, f1: 600, dur: 0.1, vol: 0.06, filter: 2500 }); },
  coin() { if (ok('coin', 0.05)) { tone({ type: 'square', f0: 1320, dur: 0.06, vol: 0.04, filter: 6000 }); tone({ type: 'square', f0: 1760, dur: 0.14, vol: 0.04, delay: 0.05, filter: 6000, wet: 0.3 }); } },
  champ() { if (ok('champ', 0.2)) { [392, 523, 659, 784].forEach((f, i) => tone({ type: 'triangle', f0: f, dur: 0.18, vol: 0.1, delay: i * 0.06, wet: 0.4 })); } },
  // boss getting ready: a low two-note horn
  warn() { if (ok('warn', 0.3)) { tone({ type: 'sawtooth', f0: 147, dur: 0.22, vol: 0.09, filter: 900, attack: 0.03 }); tone({ type: 'sawtooth', f0: 139, dur: 0.3, vol: 0.09, filter: 900, attack: 0.03, delay: 0.22 }); } },
  shock() { if (ok('shock', 0.3)) { noise({ dur: 0.7, vol: 0.25, f: 400, f1: 80 }); tone({ type: 'sine', f0: 90, f1: 35, dur: 0.7, vol: 0.3 }); } },
  // a new row arriving: soft low rumble
  row() { if (ok('row', 1)) { noise({ dur: 0.5, vol: 0.06, f: 260, f1: 120 }); tone({ type: 'sine', f0: 70, f1: 55, dur: 0.45, vol: 0.12, attack: 0.08 }); } },
  fieldClear() {
    if (!ac || muted) return;
    [523, 659, 784, 1046, 1318, 1568].forEach((f, i) => tone({ type: 'triangle', f0: f, dur: 0.3, vol: 0.1, delay: i * 0.05, wet: 0.5 }));
    noise({ dur: 0.6, vol: 0.05, f: 8000, type: 'highpass', delay: 0.1, wet: 0.5 });
  },
  fortDown() {
    if (!ac || muted) return;
    noise({ dur: 1.2, vol: 0.35, f: 600, f1: 80 }); tone({ type: 'sine', f0: 110, f1: 30, dur: 1.2, vol: 0.35 });
    [523, 659, 784, 1046].forEach((f, i) => tone({ type: 'triangle', f0: f, dur: 0.4, vol: 0.12, delay: 0.5 + i * 0.09, wet: 0.5 }));
  },
  win() { if (!ac || muted) return; [523, 659, 784, 1046].forEach((f, i) => tone({ type: 'triangle', f0: f, dur: 0.28, vol: 0.11, delay: i * 0.08, wet: 0.5 })); },
  lose() { if (!ac || muted) return; [392, 330, 262, 196].forEach((f, i) => tone({ type: 'triangle', f0: f, f1: f * 0.97, dur: 0.45, vol: 0.12, delay: i * 0.2, wet: 0.5 })); },
  click() { if (ok('click', 0.03)) { tone({ type: 'sine', f0: 900, f1: 1300, dur: 0.05, vol: 0.07 }); noise({ dur: 0.02, vol: 0.03, f: 5000, type: 'highpass' }); } },
  card(i = 0) { if (!ac || muted) return; noise({ dur: 0.18, vol: 0.05, f: 2000 + i * 500, f1: 6000, type: 'bandpass', q: 0.7, delay: i * 0.09 }); },
  pick() { if (!ac || muted) return; [659, 880, 1175].forEach((f, i) => tone({ type: 'triangle', f0: f, dur: 0.22, vol: 0.1, delay: i * 0.05, wet: 0.5 })); },
  set() { if (!ac || muted) return; [523, 659, 784, 1046, 1318].forEach((f, i) => tone({ type: 'triangle', f0: f, dur: 0.32, vol: 0.11, delay: i * 0.07, wet: 0.5 })); },
  heal() { if (ok('heal', 0.15)) tone({ type: 'sine', f0: 660, f1: 990, dur: 0.2, vol: 0.09, wet: 0.4 }); },
};

// ---------- music ----------
// A small step sequencer: drums, bass, chords, an arpeggio and a lead line generated from a seed.
// Each floor gets its own key, tempo and tune; bosses get a darker, driving track.
const SCALES = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10] };
const PROGS = { major: [[0, 4, 5, 3], [0, 5, 3, 4], [3, 4, 0, 5]], minor: [[0, 5, 2, 6], [0, 3, 4, 4], [0, 6, 5, 4]], dorian: [[0, 3, 0, 4], [0, 6, 3, 4]] };
const TRACKS = {
  title: { scale: 'major', root: 53, bpm: 104, drums: 0.6, lead: 0.7 },
  floor: { scale: 'major', root: 55, bpm: 116, drums: 1, lead: 1 },
  boss: { scale: 'minor', root: 50, bpm: 132, drums: 1.3, lead: 1 },
  menu: { scale: 'dorian', root: 57, bpm: 92, drums: 0.3, lead: 0.4 },
};
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
function mrng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 100000) / 100000; }; }

export const music = {
  want: null, cur: null, timer: 0, step: 0, next: 0, intensity: 0.5,
  play(name, opts = {}) {
    this.want = { name, opts };
    if (!ac) return;
    const key = name + '|' + (opts.seed || 0);
    if (this.cur && this.cur.key === key) return;
    const base = TRACKS[name] || TRACKS.floor, R = mrng((opts.seed || 1) * 7919 + name.length);
    const scaleName = opts.scale || (name === 'floor' ? ['major', 'dorian', 'minor', 'major', 'dorian', 'minor'][(opts.seed || 0) % 6] : base.scale);
    const tr = { key, name, ...base, scale: SCALES[scaleName], prog: PROGS[scaleName][Math.floor(R() * PROGS[scaleName].length)],
      root: base.root + (opts.seed ? [0, 2, -3, 5, -2, 3][(opts.seed || 0) % 6] : 0), bpm: base.bpm + (opts.seed || 0) % 4 * 3 };
    // a two-bar lead motif and an arpeggio shape, both from the seed
    tr.motif = Array.from({ length: 32 }, (_, i) => (i % 4 === 0 || R() < 0.35 ? (R() < 0.2 ? -1 : Math.floor(R() * 5)) : null));
    tr.arp = [0, 2, 1, 2, 0, 2, 1, 3].map((v) => (R() < 0.25 ? (v + 1) % 4 : v));
    musicBus.gain.cancelScheduledValues(ac.currentTime);
    musicBus.gain.setTargetAtTime(0, ac.currentTime, 0.15);
    setTimeout(() => {
      this.cur = tr; this.step = 0; this.next = ac.currentTime + 0.08;
      musicBus.gain.cancelScheduledValues(ac.currentTime);
      musicBus.gain.setTargetAtTime(0.32, ac.currentTime, 0.4);
      if (!this.timer) this.timer = setInterval(() => this.tick(), 25);
    }, this.cur ? 350 : 0);
  },
  stop() { this.want = null; if (!ac) return; musicBus.gain.setTargetAtTime(0, ac.currentTime, 0.3); setTimeout(() => { if (!this.want) this.cur = null; }, 900); },
  setIntensity(x) { this.intensity = Math.max(0, Math.min(1, x)); },
  tick() {
    const tr = this.cur;
    if (!tr || !ac || ac.state !== 'running') return;
    const sp = 60 / tr.bpm / 4;                         // one 16th
    while (this.next < ac.currentTime + 0.12) { this.playStep(tr, this.step, this.next, sp); this.step++; this.next += sp; }
  },
  playStep(tr, n, t, sp) {
    const B = musicBus, I = this.intensity;
    const bar = Math.floor(n / 16) % 4, s16 = n % 16, deg = tr.prog[bar];
    const note = (d, oct = 0) => { const sc = tr.scale, o = Math.floor(d / 7); return tr.root + sc[((d % 7) + 7) % 7] + 12 * (o + oct); };
    const chord = [deg, deg + 2, deg + 4];
    const fill = n % 64 >= 60;
    // drums
    if (tr.drums > 0) {
      const four = tr.name === 'boss' || tr.drums > 1;
      if (s16 % (four ? 4 : 8) === 0 || (s16 === 10 && !four)) { tone({ type: 'sine', f0: 150, f1: 42, dur: 0.18, vol: 0.5 * Math.min(1, tr.drums), at: t, bus: B }); }
      if (s16 === 4 || s16 === 12 || (fill && s16 % 2 === 0)) { noise({ dur: 0.12, vol: 0.16 * tr.drums, f: 1800, type: 'bandpass', q: 0.9, at: t, bus: B }); tone({ type: 'triangle', f0: 220, f1: 160, dur: 0.06, vol: 0.06, at: t, bus: B }); }
      const hatEvery = I > 0.55 || tr.drums > 1 ? 1 : 2;
      if (s16 % hatEvery === 0 && tr.drums >= 0.5) noise({ dur: s16 % 4 === 2 ? 0.07 : 0.03, vol: (s16 % 4 === 2 ? 0.05 : 0.03) * tr.drums, f: 8000, type: 'highpass', at: t, bus: B });
    }
    // bass: root on the beat, an octave hop on the off-beats
    if (s16 % 2 === 0) {
      const m = note(deg, -2) + (s16 % 8 === 6 ? 12 : 0);
      tone({ type: 'sawtooth', f0: mtof(m), dur: sp * 1.8, vol: 0.12, filter: 700 + I * 900, q: 4, at: t, bus: B });
    }
    // chords: soft pad at the start of each bar
    if (s16 === 0) for (const d of chord) { const f = mtof(note(d, -1)); tone({ type: 'triangle', f0: f, dur: sp * 15, vol: 0.035, attack: 0.25, at: t, bus: B, wet: 0.6, detune: -6 }); tone({ type: 'triangle', f0: f, dur: sp * 15, vol: 0.03, attack: 0.3, at: t, bus: B, wet: 0.6, detune: 7 }); }
    // arpeggio
    if (I > 0.25 || tr.lead > 0.6) {
      const d = chord[tr.arp[s16 % 8] % 3] + (tr.arp[s16 % 8] === 3 ? 7 : 0);
      tone({ type: 'square', f0: mtof(note(d, 1)), dur: sp * 0.9, vol: 0.025 + 0.015 * I, filter: 2200 + 2000 * I, at: t, bus: B, wet: 0.35 });
    }
    // lead: the seeded motif, played every other phrase
    if (tr.lead > 0.5 && Math.floor(n / 32) % 2 === 1) {
      const v = tr.motif[n % 32];
      if (v !== null && v >= 0) {
        const d = chord[v % 3] + (v >= 3 ? 7 : 0);
        tone({ type: 'triangle', f0: mtof(note(d, 1)), dur: sp * 2.6, vol: 0.06 * tr.lead, attack: 0.01, at: t, bus: B, wet: 0.45 });
        tone({ type: 'sine', f0: mtof(note(d, 2)), dur: sp * 1.4, vol: 0.015, at: t, bus: B, wet: 0.45 });
      }
    }
  },
};
