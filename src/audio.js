// Synthesised sound effects (no audio files). Every sound is rate-limited so big crowds stay pleasant.
let ac = null, master = null, muted = false;
const last = {};

export function initAudio() {
  if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
  try {
    ac = new (window.AudioContext || window.webkitAudioContext)();
    master = ac.createGain();
    master.gain.value = 0.55;
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -18; comp.ratio.value = 6;
    master.connect(comp); comp.connect(ac.destination);
  } catch { ac = null; }
}

export function setMuted(m) { muted = m; if (master) master.gain.value = m ? 0 : 0.55; }
export function isMuted() { return muted; }

function ok(name, gap) {
  if (!ac || muted) return false;
  const t = ac.currentTime;
  if (last[name] && t - last[name] < gap) return false;
  last[name] = t;
  return true;
}

function tone({ type = 'sine', f0, f1 = f0, dur = 0.1, vol = 0.2, attack = 0.004, delay = 0 }) {
  const t = ac.currentTime + delay;
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(master);
  o.start(t); o.stop(t + dur + 0.02);
}

let noiseBuf = null;
function noise({ dur = 0.2, vol = 0.3, f = 1200, q = 0.8, type = 'lowpass', delay = 0 }) {
  if (!noiseBuf) {
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 0.6, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const t = ac.currentTime + delay;
  const s = ac.createBufferSource(), fl = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = noiseBuf; fl.type = type; fl.frequency.value = f; fl.Q.value = q;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(fl); fl.connect(g); g.connect(master);
  s.start(t); s.stop(t + dur + 0.02);
}

let gateStep = 0, gateReset = 0;
export const sfx = {
  shot() { if (ok('shot', 0.05)) tone({ type: 'triangle', f0: 520 + Math.random() * 60, f1: 260, dur: 0.07, vol: 0.07 }); },
  gate() {
    if (!ok('gate', 0.045)) return;
    if (ac.currentTime - gateReset > 0.6) gateStep = 0;
    gateReset = ac.currentTime;
    const f = 600 * Math.pow(2, (gateStep++ % 12) / 12);
    tone({ type: 'sine', f0: f, f1: f * 1.5, dur: 0.08, vol: 0.06 });
  },
  ring(k = 0) { if (ok('ring', 0.045)) tone({ type: 'triangle', f0: 660 * Math.pow(1.122, k % 8), f1: 900 * Math.pow(1.122, k % 8), dur: 0.09, vol: 0.06 }); },
  pop() { if (ok('pop', 0.035)) tone({ type: 'square', f0: 900 + Math.random() * 300, f1: 300, dur: 0.05, vol: 0.035 }); },
  clash() { if (ok('clash', 0.03)) noise({ dur: 0.05, vol: 0.09, f: 2600, type: 'bandpass', q: 1.2 }); },
  fortHit(big) {
    if (!ok('fort', big ? 0.02 : 0.07)) return;
    tone({ type: 'sine', f0: big ? 120 : 180, f1: 60, dur: big ? 0.3 : 0.12, vol: big ? 0.35 : 0.12 });
    noise({ dur: 0.08, vol: 0.08, f: 800 });
  },
  boom() { if (ok('boom', 0.06)) { noise({ dur: 0.25, vol: 0.18, f: 600 }); tone({ type: 'sine', f0: 140, f1: 50, dur: 0.22, vol: 0.15 }); } },
  zap() { if (ok('zap', 0.06)) { tone({ type: 'sawtooth', f0: 1800, f1: 400, dur: 0.12, vol: 0.05 }); noise({ dur: 0.1, vol: 0.06, f: 5000, type: 'highpass' }); } },
  leak() { if (ok('leak', 0.1)) { tone({ type: 'sawtooth', f0: 160, f1: 70, dur: 0.35, vol: 0.2 }); noise({ dur: 0.3, vol: 0.2, f: 400 }); } },
  block() { if (ok('block', 0.08)) tone({ type: 'square', f0: 300, f1: 600, dur: 0.1, vol: 0.08 }); },
  coin() { if (ok('coin', 0.05)) { tone({ type: 'square', f0: 1320, dur: 0.06, vol: 0.05 }); tone({ type: 'square', f0: 1760, dur: 0.1, vol: 0.05, delay: 0.05 }); } },
  champ() { if (ok('champ', 0.2)) { [392, 523, 659, 784].forEach((f, i) => tone({ type: 'triangle', f0: f, dur: 0.18, vol: 0.12, delay: i * 0.06 })); } },
  warn() { if (ok('warn', 0.3)) { tone({ type: 'square', f0: 440, dur: 0.12, vol: 0.08 }); tone({ type: 'square', f0: 440, dur: 0.12, vol: 0.08, delay: 0.2 }); } },
  shock() { if (ok('shock', 0.3)) { noise({ dur: 0.6, vol: 0.25, f: 300 }); tone({ type: 'sine', f0: 90, f1: 40, dur: 0.6, vol: 0.3 }); } },
  fortDown() {
    if (!ac || muted) return;
    noise({ dur: 1.2, vol: 0.4, f: 500 }); tone({ type: 'sine', f0: 110, f1: 30, dur: 1.2, vol: 0.4 });
    [523, 659, 784, 1046].forEach((f, i) => tone({ type: 'triangle', f0: f, dur: 0.35, vol: 0.14, delay: 0.5 + i * 0.09 }));
  },
  lose() { if (!ac || muted) return; [392, 330, 262, 196].forEach((f, i) => tone({ type: 'triangle', f0: f, f1: f * 0.97, dur: 0.4, vol: 0.14, delay: i * 0.18 })); },
  click() { if (ok('click', 0.03)) tone({ type: 'triangle', f0: 700, f1: 900, dur: 0.06, vol: 0.1 }); },
  card(i = 0) { if (!ac || muted) return; noise({ dur: 0.18, vol: 0.06, f: 2000 + i * 500, type: 'bandpass', q: 0.7, delay: i * 0.09 }); },
  pick() { if (!ac || muted) return; [659, 880, 1175].forEach((f, i) => tone({ type: 'triangle', f0: f, dur: 0.2, vol: 0.12, delay: i * 0.05 })); },
  set() { if (!ac || muted) return; [523, 659, 784, 1046, 1318].forEach((f, i) => tone({ type: 'triangle', f0: f, dur: 0.3, vol: 0.13, delay: i * 0.07 })); },
  heal() { if (ok('heal', 0.15)) tone({ type: 'sine', f0: 660, f1: 990, dur: 0.18, vol: 0.1 }); },
};
