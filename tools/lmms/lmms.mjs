// A small LMMS toolkit: writes .mmp projects from plain JS, renders them with the LMMS command line,
// and reads/writes WAV so tools/lmms/*.mjs can mix, loop and normalise in Node.
// LMMS 1.2.2: set LMMS=path/to/lmms.exe if it isn't in D:/tools/LMMS.
import { writeFileSync, readFileSync, mkdirSync, readdirSync, rmSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const LMMS = process.env.LMMS || 'D:/tools/LMMS/lmms.exe';
export const SR = 44100;
const TICKS16 = 12;                       // LMMS: 48 ticks per beat, so 12 per 16th

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const attrs = (o) => Object.entries(o).map(([k, v]) => `${k}="${esc(v)}"`).join(' ');
const r4 = (x) => Math.round(x * 10000) / 10000;

// ---------- instruments ----------
// envelope: att/hold/dec/rel in seconds (LMMS range 0-2), sus = level 0-1, amt = depth (0 turns it off)
function envXml(tag, o = {}) {
  return `<${tag} ${attrs({ lspd_denominator: 4, sustain: o.sus ?? 0.5, pdel: 0, userwavefile: '', dec: o.dec ?? 0.5, lamt: o.lamt ?? 0, latt: 0,
    rel: o.rel ?? 0.1, amt: o.amt ?? 0, x100: 0, att: o.att ?? 0, lpdel: 0, hold: o.hold ?? 0, lspd_syncmode: 0, lshp: o.lshp ?? 0, lspd: o.lspd ?? 0.1,
    ctlenvamt: 0, lspd_numerator: 4 })}/>`;
}
// filter types: lp 0, hp 1, bp 2, notch 4, moog 6, lp2x 7
const FT = { lp: 0, hp: 1, bp: 2, notch: 4, moog: 6, lp2x: 7 };
function eldata(o) {
  const f = o.filter;
  return `<eldata ${attrs({ fres: f ? f.res ?? 0.5 : 0.5, ftype: f ? FT[f.type || 'lp'] : 0, fcut: f ? f.cut : 14000, fwet: f ? 1 : 0 })}>`
    + envXml('elvol', o.env ? { amt: 1, ...o.env } : {})
    + envXml('elcut', f && f.env ? f.env : {})
    + envXml('elres', {}) + '</eldata>';
}
// waves: sine 0, tri 1, saw 2, square 3, moogsaw 4, exp 5, noise 6
const WAVE = { sine: 0, tri: 1, saw: 2, square: 3, moogsaw: 4, exp: 5, noise: 6 };
// osc: up to three oscillators {wave, vol 0-100, coarse semitones, detune cents (spread L/R), pan}, mixed together
export function osc(o) {
  const a = {};
  for (let i = 0; i < 3; i++) {
    const x = o.osc[i] || { wave: 'sine', vol: 0 };
    Object.assign(a, { [`wavetype${i}`]: WAVE[x.wave], [`vol${i}`]: x.vol ?? 33, [`coarse${i}`]: x.coarse ?? 0, [`finel${i}`]: -(x.detune ?? 0), [`finer${i}`]: x.detune ?? 0,
      [`pan${i}`]: x.pan ?? 0, [`phoffset${i}`]: x.phase ?? 0, [`stphdetun${i}`]: 0, [`userwavefile${i}`]: '' });
  }
  Object.assign(a, { modalgo1: 2, modalgo2: 2, modalgo3: 2 });
  return { kind: 'tripleoscillator', xml: `<instrument name="tripleoscillator"><tripleoscillator ${attrs(a)}/></instrument>`, ...o };
}
// kicker: a pitch-swept sine with click, distortion and noise (also good for toms and snares)
export function kicker(o = {}) {
  const a = { decay_numerator: 4, decay_denominator: 4, distend: o.distEnd ?? o.dist ?? 0.4, click: o.click ?? 0.4, endnote: 0, version: 1, decay_syncmode: 0,
    decay: o.decay ?? 300, noise: o.noise ?? 0, slope: o.slope ?? 0.06, dist: o.dist ?? 0.4, env: o.env ?? 0.163, startnote: 0,
    startfreq: o.start ?? 150, endfreq: o.end ?? 45, gain: o.gain ?? 1 };
  return { kind: 'kicker', xml: `<instrument name="kicker"><kicker ${attrs(a)}/></instrument>`, ...o, env: undefined, filter: o.filter };
}

// ---------- effects ----------
export const reverb = (wet = 0.3, size = 0.85, color = 9000) =>
  `<effect ${attrs({ name: 'reverbsc', on: 1, wet, gate: 0, autoquit: 1, autoquit_numerator: 4, autoquit_denominator: 4, syncmode: 0 })}><ReverbSCControls ${attrs({ input: 0, size, color, output: 0 })}/><key/></effect>`;
export const delay = (seconds, feedback = 0.35, wet = 0.25) =>
  `<effect ${attrs({ name: 'delay', on: 1, wet, gate: 0, autoquit: 1, autoquit_numerator: 4, autoquit_denominator: 4, syncmode: 0 })}><Delay ${attrs({ DelayTimeSamples: r4(seconds), FeebackAmount: feedback, LfoFrequency: 2, LfoAmount: 0, OutGain: 0 })}/><key/></effect>`;

// ---------- project ----------
// track: { name, inst, vol 0-200, pan -100..100, fx: [effect xml], notes: [{ t: 16th step, k: midi key, l: 16ths, v: 0-200 }] }
function trackXml(tr) {
  const it = tr.inst;
  const notes = tr.notes.map((n) => `<note ${attrs({ pan: n.pan ?? 0, key: n.k, vol: Math.round(n.v ?? 100), pos: Math.round(n.t * TICKS16), len: Math.max(1, Math.round(n.l * TICKS16)) })}/>`).join('');
  const fx = tr.fx && tr.fx.length ? `<fxchain numofeffects="${tr.fx.length}" enabled="1">${tr.fx.join('')}</fxchain>` : '<fxchain numofeffects="0" enabled="0"/>';
  return `<track ${attrs({ muted: 0, type: 0, name: tr.name, solo: 0 })}>`
    + `<instrumenttrack ${attrs({ pan: tr.pan ?? 0, fxch: 0, usemasterpitch: 1, pitchrange: 1, pitch: 0, basenote: 57, vol: Math.round(tr.vol ?? 100) })}>`
    + it.xml + eldata(it)
    + '<chordcreator chord="0" chordrange="1" chord-enabled="0"/>'
    + '<arpeggiator arptime="100" arprange="1" arpskip="0" arptime_denominator="4" arptime_syncmode="0" arpmode="0" arpcycle="0" arp-enabled="0" arp="0" arptime_numerator="4" arpdir="0" arpmiss="0" arpgate="100"/>'
    + '<midiport inputcontroller="0" fixedoutputvelocity="-1" inputchannel="0" outputcontroller="0" writable="0" outputchannel="1" fixedinputvelocity="-1" fixedoutputnote="-1" outputprogram="1" basevelocity="127" readable="0"/>'
    + fx + '</instrumenttrack>'
    + `<pattern ${attrs({ pos: 0, steps: 16, muted: 0, type: 1, name: tr.name })}>${notes}</pattern></track>`;
}
export function projectXml(song) {
  return '<?xml version="1.0"?>\n<!DOCTYPE lmms-project>\n'
    + `<lmms-project version="1.0" creator="LMMS" creatorversion="1.2.2" type="song"><head ${attrs({ timesig_numerator: 4, mastervol: 100, timesig_denominator: 4, bpm: song.bpm, masterpitch: 0 })}/>`
    + '<song><trackcontainer type="song">' + song.tracks.map(trackXml).join('\n') + '</trackcontainer>'
    + '<fxmixer><fxchannel num="0" muted="0" name="Master" volume="1" soloed="0"><fxchain numofeffects="0" enabled="0"/></fxchannel></fxmixer>'
    + `<controllers/><projectnotes>${esc(song.notes || '')}</projectnotes></song></lmms-project>\n`;
}

// ---------- rendering ----------
function lmms(args) { execFileSync(LMMS, args, { stdio: 'pipe', windowsHide: true, timeout: 600000 }); }
// scratch files (float WAVs, a few hundred MB per song) live next to the project, not on the system drive
const TMP = process.env.LMMS_TMP || resolve(fileURLToPath(new URL('../../assets-src/.lmms-tmp', import.meta.url)));
export const tmp = (name) => { mkdirSync(TMP, { recursive: true }); return join(TMP, name); };
export const dropStems = (name) => rmSync(tmp(name + '-stems'), { recursive: true, force: true });
// renders every track of a project to its own float WAV; returns { trackName: [L, R] }
// reuse = true reads the stems of the last render (for re-mixing without rendering again)
export function renderStems(song, name, reuse = false) {
  const dir = tmp(name + '-stems'), mmp = tmp(name + '.mmp');
  if (!(reuse && existsSync(dir))) {
    rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
    writeFileSync(mmp, projectXml(song));
    lmms(['rendertracks', mmp, '-f', 'wav', '-a', '-o', dir + '/']);
  }
  const out = {};
  for (const f of readdirSync(dir, { recursive: true })) {
    if (!String(f).endsWith('.wav')) continue;
    const tr = song.tracks.find((t) => String(f).replace(/\\/g, '/').split('/').pop().replace(/^\d+_/, '').replace(/\.wav$/, '') === t.name);
    if (tr) out[tr.name] = readWav(join(dir, String(f))).ch;
  }
  return out;
}
export function renderMix(song, name) {
  const mmp = tmp(name + '.mmp'), wav = tmp(name + '.wav');
  writeFileSync(mmp, projectXml(song));
  lmms(['render', mmp, '-f', 'wav', '-a', '-o', wav]);
  return readWav(wav).ch;
}
// encodes [L, R] to .ogg through LMMS itself, as a sample track. LMMS renders a loop as whole bars, so the tempo is
// one where a tick is a whole number of samples (55125 / bpm) and the clip is a whole number of bars; a clip that fits
// no such tempo (a short effect) is padded with silence to the next bar at 875 bpm (0.27 s).
const ENC_BPM = [21, 25, 35, 45, 49, 63, 75, 105, 125, 147, 175, 225, 245, 315, 375, 441, 525, 735, 875];
export function encodeOgg(ch, out, kbps = 112, fmt = 'ogg') {
  let bpm = ENC_BPM.find((b) => ch[0].length % (192 * 55125 / b) === 0) || 875;
  const fpt = 55125 / bpm, n = Math.ceil(ch[0].length / (192 * fpt)) * 192 * fpt;
  const pad = ch.map((c) => { const p = new Float32Array(n); p.set(c); return p; });
  const wav = resolve(tmp('enc-' + Math.random().toString(36).slice(2) + '.wav')), mmp = wav.replace(/\.wav$/, '.mmp');
  writeWav16(wav, pad);
  writeFileSync(mmp, '<?xml version="1.0"?>\n<!DOCTYPE lmms-project>\n<lmms-project version="1.0" creator="LMMS" creatorversion="1.2.2" type="song">'
    + `<head timesig_numerator="4" mastervol="100" timesig_denominator="4" bpm="${bpm}" masterpitch="0"/><song><trackcontainer type="song">`
    + `<track muted="0" type="2" name="s" solo="0"><sampletrack pan="0" vol="100"><fxchain numofeffects="0" enabled="0"/></sampletrack><sampletco ${attrs({ muted: 0, pos: 0, len: n / fpt, src: wav.replace(/\\/g, '/') })}/></track>`
    + '</trackcontainer><fxmixer><fxchannel num="0" muted="0" name="Master" volume="1" soloed="0"><fxchain numofeffects="0" enabled="0"/></fxchannel></fxmixer></song></lmms-project>\n');
  lmms(['render', mmp, '-f', fmt, '-l', ...(fmt === 'ogg' ? ['-b', String(kbps)] : []), '-o', out]);
  rmSync(wav, { force: true }); rmSync(mmp, { force: true });
}

// ---------- WAV ----------
export function readWav(path) {
  const b = readFileSync(path);
  let p = 12, fmt = null, data = null;
  while (p + 8 <= b.length) {
    const id = b.toString('ascii', p, p + 4), size = b.readUInt32LE(p + 4);
    if (id === 'fmt ') fmt = { format: b.readUInt16LE(p + 8), channels: b.readUInt16LE(p + 10), sr: b.readUInt32LE(p + 12), bits: b.readUInt16LE(p + 22) };
    if (id === 'data') data = b.subarray(p + 8, p + 8 + size);
    p += 8 + size + (size & 1);
  }
  const fmtCode = fmt.format === 0xFFFE ? (fmt.bits === 32 ? 3 : 1) : fmt.format;
  const bps = fmt.bits / 8, n = Math.floor(data.length / bps / fmt.channels);
  const ch = Array.from({ length: 2 }, () => new Float32Array(n));
  for (let i = 0; i < n; i++) for (let c = 0; c < 2; c++) {
    const o = (i * fmt.channels + Math.min(c, fmt.channels - 1)) * bps;
    const x = fmtCode === 3 ? data.readFloatLE(o) : data.readInt16LE(o) / 32768;
    ch[c][i] = Number.isFinite(x) && Math.abs(x) < 8 ? x : 0;   // LMMS 1.2 leaves a few garbage samples in the first buffer of a track render
  }
  return { sr: fmt.sr, ch };
}
export function writeWav16(path, ch) {
  const n = ch[0].length, b = Buffer.alloc(44 + n * 4);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22);
  b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) for (let c = 0; c < 2; c++) b.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(ch[c][i] * 32767))), 44 + i * 4 + c * 2);
  writeFileSync(path, b);
}
export const saveProject = (song, path) => { mkdirSync(resolve(path, '..'), { recursive: true }); writeFileSync(path, projectXml(song)); };
export const exists = existsSync;
