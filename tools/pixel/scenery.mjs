// Pixel backgrounds, ceilings and the cannon (1 art pixel = 2 game units).
import { Sprite, hex } from './png.mjs';
import { THEMES } from '../../src/render.js';
import { W, H, LANE_L, LANE_R, LEAK_Y } from '../../src/sim.js';

const NAVY = hex('#1D2147');
const BAYER4 = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
const mix = (a, b, t) => [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * t)).concat(255);
const lit = (c, f) => (f >= 0 ? mix(c, [255, 255, 255], f) : mix(c, [0, 0, 0], -f));
const dith = (x, y, t) => t * 16 > BAYER4[y & 3][x & 3] + 0.5;   // ordered dithering: true on a t share of pixels
function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; }

// ---------- arena backgrounds ----------
export function background(T, ti) {
  const w = W / 2, h = H / 2, L = LANE_L / 2, R = LANE_R / 2, s = new Sprite(w, h);
  const outA = hex(T.outA), outB = hex(T.outB), fA = hex(T.floorA), fB = hex(T.floorB), wall = hex(T.wall), wallD = hex(T.wallDark);
  const rnd = rng(ti * 7919 + 13);
  // outside the lane: a dithered two-colour fall-off
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) s.set(x, y, dith(x, y, y / h) ? outB : outA);
  // floor tiles, 20 px, each with a lit top-left edge and a shaded bottom edge
  const TL = 20;
  for (let y = 0; y < h; y++) for (let x = L; x < R; x++) {
    const tx = Math.floor((x - L) / TL), ty = Math.floor(y / TL), ix = (x - L) % TL, iy = y % TL;
    let c = (tx + ty) % 2 ? fB : fA;
    if (iy === 0 || ix === 0) c = lit(c, 0.25);
    else if (iy === TL - 1) c = lit(c, -0.07);
    s.set(x, y, c);
  }
  // wear: scattered darker pixels
  for (let i = 0; i < 260; i++) { const x = L + Math.floor(rnd() * (R - L)), y = Math.floor(rnd() * h); s.set(x, y, lit(s.get(x, y), -0.06)); }
  // darker top and bottom of the lane, darker near the walls (dithered, not blended)
  const shadeC = lit(fB, -0.14);
  for (let y = 0; y < h; y++) for (let x = L; x < R; x++) {
    const edge = Math.max(0, 1 - (x - L) / 22, 1 - (R - 1 - x) / 22) * 0.5;
    const top = Math.max(0, 1 - y / 110) * 0.55, bot = Math.max(0, (y - h + 70) / 70) * 0.35;
    if (dith(x, y, Math.min(0.6, edge + top + bot))) s.set(x, y, mix(s.get(x, y), shadeC, 0.5));
  }
  decorate(s, T, rnd, L, R);
  // the base floor below the leak line glows mint
  const ly = Math.round(LEAK_Y / 2) + 1, mint = hex('#35E0B8');
  for (let y = ly; y < h; y++) for (let x = L; x < R; x++) s.set(x, y, mix(s.get(x, y), mint, 0.2 + 0.25 * (y - ly) / (h - ly)));
  for (let x = L; x < R; x++) s.set(x, ly, mix(s.get(x, ly), mint, 0.6));
  // walls: dark outline, body, a lit column and a light slot every 40 px
  for (const x0 of [L - 7, R]) {
    for (let y = 0; y < h; y++) {
      s.set(x0, y, NAVY); s.set(x0 + 6, y, NAVY);
      for (let x = 1; x < 6; x++) s.set(x0 + x, y, x === 1 ? lit(wall, 0.2) : x === 5 ? wallD : wall);
      if (y % 40 >= 14 && y % 40 < 30) s.set(x0 + 3, y, lit(wall, 0.45));
      if (y % 20 === 0) for (let x = 1; x < 6; x++) s.set(x0 + x, y, wallD);
    }
  }
  return s;
}

function decorate(s, T, rnd, L, R) {
  const C = (h) => hex(h);
  const put = (x, y, rows, cols) => rows.forEach((row, j) => [...row].forEach((ch, i) => { if (cols[ch]) s.set(x + i, y + j, cols[ch]); }));
  for (let i = 0; i < 70; i++) {
    const x = L + 4 + Math.floor(rnd() * (R - L - 16)), y = 95 + Math.floor(rnd() * 340), k = rnd();
    switch (T.key) {
      case 'meadow':
        put(x, y, ['g.g.g', '.g.g.', '..g..'], { g: lit(hex(T.floorB), -0.3) });
        if (k < 0.3) put(x + 6, y - 1, ['.p.', 'pyp', '.p.'], { p: C(k < 0.15 ? '#FF9EC4' : '#FFE070'), y: C('#FFF6C2') });
        break;
      case 'ember':
        if (i % 3 === 0) { let cx = x, cy = y; for (let n = 0; n < 7; n++) { s.set(cx, cy, C('#FF7A2E')); s.set(cx, cy - 1, C('#FFD27A')); cx += 2; cy += rnd() < 0.5 ? 1 : -1; } }
        else put(x, y, ['.dd.', 'dddd', '.dd.'], { d: lit(hex(T.floorB), -0.12) });
        break;
      case 'frost':
        if (i % 2) { const len = 6 + Math.floor(k * 8); for (let j = 0; j < len; j++) { s.set(x + j, y, C('#FFFFFF')); if (j > 1 && j < len - 2) s.set(x + j, y - 1, C('#FFFFFF')); s.set(x + j, y + 1, C('#C8E6F6')); } }
        else put(x, y, ['.b.', 'bwb', '.b.'], { b: C('#8CC4E6'), w: C('#FFFFFF') });
        break;
      case 'storm':
        if (i % 4 === 0) put(x, y, ['.ppp.', 'p.p.p', 'ppppp', 'p.p.p', '.ppp.'], { p: lit(hex(T.wall), -0.1) });
        else for (let j = 0; j < 9; j++) s.set(x + j, y, lit(hex(T.floorB), -0.1));
        break;
      case 'iron':
        s.set(x, y, lit(hex(T.floorB), -0.3)); s.set(x + 1, y + 1, lit(hex(T.floorA), 0.4));   // rivet
        if (i % 9 === 0) { const c = lit(hex(T.floorB), -0.18); for (let j = 0; j < 20; j++) { s.set(x + j, y, c); s.set(x + j, y + 13, c); } for (let j = 0; j < 14; j++) { s.set(x, y + j, c); s.set(x + 19, y + j, c); } }
        break;
      case 'heart': {
        const c = lit(hex(T.floorB), -0.18); let cy = y;
        for (let j = 0; j < 16; j++) { s.set(x + j, cy, c); if (k > 0.5) s.set(x + j, cy + 1, c); if (rnd() < 0.3) cy += rnd() < 0.5 ? 1 : -1; }
        break;
      }
    }
  }
  if (T.key === 'iron') for (const yy of [98, 440]) for (let x = L; x < R; x++) for (let j = 0; j < 4; j++) s.set(x, yy + j, Math.floor((x + j) / 6) % 2 ? C('#3A3A48') : C('#E8B830'));
}

// ---------- ceilings: the brick strip along the top of block rooms (244 x 32) ----------
export function ceiling(T) {
  const w = (LANE_R - LANE_L) / 2, h = 32, s = new Sprite(w, h);
  const base = lit(hex(T.wallDark), -0.35), brick = lit(hex(T.wallDark), -0.15), hi = lit(hex(T.wall), 0.1);
  for (let y = 0; y < 28; y++) for (let x = 0; x < w; x++) {
    const row = Math.floor(y / 9), off = row % 2 ? 11 : 0, bx = (x + off) % 22, by = y % 9;
    let c = bx === 0 || by === 8 ? base : brick;
    if (by === 0 && bx !== 0) c = lit(brick, 0.12);
    s.set(x, y, dith(x, y, y / 40) ? lit(c, -0.08) : c);
  }
  for (let x = 0; x < w; x++) { s.set(x, 28, hi); s.set(x, 29, lit(hi, -0.15)); s.set(x, 30, NAVY); s.set(x, 31, NAVY); }
  return s;
}

// ---------- cannon ----------
const CANNON_PAL = {
  base: ['#C8FFF0', '#35E0B8', '#1FA383'], fire: ['#FFE0B8', '#FF8A3A', '#C24A12'], ice: ['#E6FAFF', '#7FD8FF', '#2E86C8'],
  storm: ['#E8DEFF', '#A88BFF', '#5A3FC2'], poison: ['#E6FFD2', '#8CE85A', '#2E8A3A'], gold: ['#FFF4C2', '#FFC83D', '#C27A00'],
};
export const CANNON_ELEMENTS = Object.keys(CANNON_PAL);

// the stand: 50 x 25, cannon centre at (25, 1)
export function cannonBase() {
  const s = new Sprite(50, 25), top = hex('#7480F0'), bot = hex('#3A4199');
  for (let y = 4; y < 18; y++) {
    const half = 14 + Math.round((y - 4) * 0.4);
    for (let x = 25 - half - 1; x <= 25 + half; x++) {
      const edge = x === 25 - half - 1 || x === 25 + half || y === 4 || y === 17;
      s.set(x, y, edge ? NAVY : y === 5 ? lit(top, 0.3) : dith(x, y, (y - 5) / 12) ? bot : top);
    }
  }
  for (let x = 6; x < 45; x++) s.set(x, 18, hex('#2A2560'));   // ground shadow
  for (let x = 9; x < 42; x++) if (x % 2) s.set(x, 19, hex('#2A2560'));
  for (const bx of [15, 34]) { s.set(bx, 11, NAVY); s.set(bx + 1, 11, NAVY); s.set(bx, 12, NAVY); s.set(bx + 1, 12, hex('#C9D0DC')); }
  return s;
}
// one barrel: 40 x 35, turret centre at (20, 30), pointing up
export function cannonBarrel(el) {
  const [L, M, D] = CANNON_PAL[el].map(hex), s = new Sprite(40, 35);
  const len = 23;
  for (let j = 0; j <= len; j++) {
    const y = 30 - j, half = Math.round(7 - j * 1.8 / len);
    for (let x = 20 - half - 1; x <= 20 + half; x++) {
      const i = x - (20 - half), edge = x === 20 - half - 1 || x === 20 + half;
      s.set(x, y, edge ? NAVY : i <= 1 ? L : i < half ? M : D);
    }
    if (j === Math.round(len / 2)) for (let x = 20 - half; x < 20 + half; x++) s.set(x, y, lit(D, -0.25));
  }
  // muzzle ring
  for (let y = 2; y <= 7; y++) for (let x = 12; x <= 27; x++) {
    const edge = y === 2 || y === 7 || x === 12 || x === 27;
    if ((x === 12 || x === 27) && (y === 2 || y === 7)) continue;
    s.set(x, y, edge ? NAVY : x < 16 ? L : x < 23 ? M : D);
  }
  for (let x = 16; x <= 23; x++) s.set(x, 3, hex('#16204F'));
  return s;
}
// the turret ball: 32 x 32, drawn upright
export function cannonBall(el) {
  const [L, M, D] = CANNON_PAL[el].map(hex), s = new Sprite(32, 32), r = 11;
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
    const dx = x + 0.5 - 16, dy = y + 0.5 - 16, d = Math.hypot(dx, dy);
    if (d <= r) {
      const l = (-dx * 0.45 - dy * 0.55) / r + Math.sqrt(Math.max(0, 1 - (d / r) ** 2)) * 0.6, v = l * 3 + (BAYER4[y & 3][x & 3] / 16 - 0.5) * 0.4;
      s.set(x, y, v > 2.1 ? hex('#FFFFFF') : v > 1.5 ? L : v > 0.6 ? M : D);
    } else if (d <= r + 1.1) s.set(x, y, NAVY);
  }
  for (let a = 0.3; a < Math.PI - 0.3; a += 0.05) s.set(16 + Math.cos(a) * 7, 16 + Math.sin(a) * 7, lit(D, -0.2));
  s.set(11, 10, hex('#FFFFFF')); s.set(12, 10, hex('#FFFFFF'));
  return s;
}

export function scenery(save) {
  THEMES.forEach((T, i) => { save('bg/' + T.key, background(T, i)); save('ceiling/' + T.key, ceiling(T)); });
  save('cannon/base', cannonBase());
  for (const el of CANNON_ELEMENTS) {
    const suf = el === 'base' ? '' : '-' + el;
    save('cannon/barrel' + suf, cannonBarrel(el));
    save('cannon/ball' + suf, cannonBall(el));
  }
}
