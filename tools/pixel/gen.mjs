// Generates the first pass of pixel art: block material tiles and balls, into assets/art/.
// Files that already exist are kept (they may have been edited by hand); pass --force to redo them.
// Usage: node tools/pixel/gen.mjs [--force]      then: npm run assets
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Sprite, hex, writePng } from './png.mjs';
import { scenery } from './scenery.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const ART = join(ROOT, 'assets', 'art');
const FORCE = process.argv.includes('--force');
const NAVY = hex('#1D2147');

function save(key, sprite) {
  const file = join(ART, key + '.png');
  if (existsSync(file) && !FORCE) return console.log('  kept   ' + key);
  mkdirSync(dirname(file), { recursive: true });
  writePng(file, sprite);
  console.log('  wrote  ' + key);
}
function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; }

// ---------- block materials (17x17 = one block at 1 pixel per 2 game units) ----------
// Each ramp runs dark -> light; the game adds the outline, bevel, shadow and cracks.
const T = 17;
const RAMP = {
  stone: ['#3D4466', '#5E6698', '#7680B4', '#9AA3D6', '#C3CAF0'],
  coin: ['#8A5A00', '#C28A00', '#F0B020', '#FFD84D', '#FFF3B0'],
  key: ['#7A4A00', '#B86E00', '#E8902A', '#FFB84D', '#FFE0A8'],
  explosive: ['#5E140C', '#9A2A18', '#D8442C', '#FF6B4A', '#FFE16B'],
  magma: ['#1E0A08', '#3E140C', '#6A2210', '#FF8A2E', '#FFE27A'],
  ice: ['#3F86BA', '#62B2DC', '#94D8F2', '#C4F0FF', '#FFFFFF'],
  armor: ['#2E3444', '#4B5468', '#7A8498', '#A9B2C4', '#E2E6EE'],
  shift: ['#3A1870', '#5E2EA8', '#8A50D8', '#B987FF', '#EBD8FF'],
  charged: ['#161E78', '#2A38B0', '#4A5CE0', '#9AA8FF', '#EEF1FF'],
  regrow: ['#16582C', '#24803F', '#3FAE5C', '#7FE39A', '#D2FFE0'],
  shielded: ['#18426E', '#2466A0', '#3E8ACC', '#7FD0FF', '#EAF7FF'],
  splitter: ['#6A2250', '#9C3A78', '#D068A8', '#FF9AD5', '#FFE0F2'],
  heart: ['#5A0822', '#8E1438', '#C82A56', '#FF5A82', '#FFC6D4'],
  absorber: ['#08040F', '#140B26', '#26183E', '#4A3478', '#9A7AD8'],
};
function tile(kind, paint) {
  const s = new Sprite(T, T), P = RAMP[kind].map(hex);
  s.fill(P[2]);
  paint(s, P, rng(kind.length * 977 + kind.charCodeAt(0)));
  return s;
}
const speckle = (s, P, R, dark = 0.1, light = 0.07) => { for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const q = R(); if (q < dark) s.set(x, y, P[1]); else if (q < dark + light) s.set(x, y, P[3]); } };
const inset = (s, P, i, lit = 3, shade = 1) => { s.rect(i, i, T - i * 2, 1, P[lit]); s.rect(i, i, 1, T - i * 2, P[lit]); s.rect(i, T - i - 1, T - i * 2, 1, P[shade]); s.rect(T - i - 1, i, 1, T - i * 2, P[shade]); };
// a small pixel picture: '#' pixels in col, with an optional 1-pixel drop shadow down-right
function glyph(s, rows, x0, y0, col, shadow) {
  const each = (fn) => rows.forEach((row, y) => [...row].forEach((ch, x) => { if (ch === '#') fn(x0 + x, y0 + y); }));
  if (shadow) each((x, y) => s.set(x + 1, y + 1, shadow));
  each((x, y) => s.set(x, y, col));
}

const TILES = {
  // cobbles: two rows of stones with dark seams, a lit corner on each stone, grit
  stone: (s, P, R) => {
    speckle(s, P, R, 0.08, 0.05);
    s.rect(0, 8, T, 1, P[0]);
    for (const [x, y0, y1] of [[6, 0, 8], [12, 0, 8], [3, 9, 17], [10, 9, 17]]) s.rect(x, y0, 1, y1 - y0, P[0]);
    for (const [x, y] of [[0, 0], [7, 0], [13, 0], [0, 9], [4, 9], [11, 9]]) { s.set(x, y, P[4]); s.set(x + 1, y, P[3]); s.set(x, y + 1, P[3]); }
  },
  // gold bar: inset frame and two sparkles
  coin: (s, P) => {
    s.fill(P[3]); inset(s, P, 2, 4, 1);
    for (const [x, y] of [[4, 4], [12, 11]]) { s.set(x, y, P[4]); s.set(x - 1, y, P[4]); s.set(x + 1, y, P[4]); s.set(x, y - 1, P[4]); s.set(x, y + 1, P[4]); }
  },
  // brass with a keyhole
  key: (s, P) => {
    inset(s, P, 2, 4, 1);
    glyph(s, ['.###.', '##.##', '.###.', '..#..', '..##.', '..#..', '..##.'], 6, 4, P[0], P[3]);
  },
  // hazard stripes and a warning lamp
  explosive: (s, P) => {
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) if (y >= 10) s.set(x, y, ((x + y) >> 1) % 2 ? P[0] : P[4]);
    s.rect(0, 9, T, 1, P[0]);
    for (const [x, y] of [[12, 2], [13, 2], [12, 3], [13, 3]]) s.set(x, y, P[4]);
    s.set(11, 3, P[3]); s.set(14, 3, P[3]);
  },
  // dark crust with glowing veins
  magma: (s, P, R) => {
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) s.set(x, y, R() < 0.35 ? P[1] : R() < 0.15 ? P[2] : P[0]);
    const veins = [[[1, 5], [5, 7], [8, 4], [12, 3], [16, 6]], [[8, 4], [7, 9], [11, 12], [15, 11]], [[7, 9], [3, 13], [2, 16]]];
    for (const v of veins) for (let i = 0; i < v.length - 1; i++) s.line(...v[i], ...v[i + 1], P[3]);
    for (const [x, y] of [[5, 7], [8, 4], [7, 9], [11, 12], [12, 3]]) s.set(x, y, P[4]);
  },
  // pale ice with a diagonal shine and facet lines
  ice: (s, P) => {
    s.fill(P[3]);
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const d = x + y; if (d >= 9 && d <= 11) s.set(x, y, P[4]); else if (d > 20) s.set(x, y, P[2]); }
    s.line(10, 16, 16, 10, P[1]); s.line(13, 16, 16, 13, P[1]);
    s.set(4, 3, P[4]); s.set(3, 4, P[4]);
  },
  // steel plate: frame, four rivets, brushed lines
  armor: (s, P) => {
    s.fill(P[2]);
    for (let y = 4; y < 13; y += 2) s.rect(4, y, 9, 1, P[3]);
    inset(s, P, 1, 4, 0);
    for (const [x, y] of [[3, 3], [13, 3], [3, 13], [13, 13]]) { s.set(x, y, P[0]); s.set(x - 1, y - 1, P[4]); }
  },
  // shifting: a dithered spiral
  shift: (s, P) => {
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const dx = x - 8, dy = y - 8, a = Math.atan2(dy, dx), r = Math.hypot(dx, dy), v = Math.sin(r * 0.9 - a * 2);
      s.set(x, y, v > 0.55 ? P[4] : v > 0 ? ((x + y) % 2 ? P[3] : P[2]) : v > -0.5 ? P[2] : P[1]);
    }
  },
  // charged: a bolt down the middle
  charged: (s, P) => {
    s.fill(P[1]);
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) if ((x * 3 + y * 5) % 11 === 0) s.set(x, y, P[2]);
    const bolt = ['....###', '...###.', '..###..', '.######', '...###.', '..###..', '.###...', '.##....', '##.....'];
    glyph(s, bolt, 5, 4, P[4], P[0]);
  },
  // regrow: leaves on green
  regrow: (s, P, R) => {
    speckle(s, P, R, 0.06, 0.04);
    for (const [cx, cy, flip] of [[5, 11, 1], [11, 5, -1]]) {
      for (let i = -3; i <= 3; i++) for (let j = -1; j <= 1; j++) { if (Math.abs(i) === 3 && j) continue; s.set(cx + i, cy + j * flip - Math.round(i * 0.5) * flip, P[3]); }
      s.line(cx - 3, cy + flip, cx + 3, cy - 2 * flip, P[1]);
    }
  },
  // shielded: a white guard band at the bottom
  shielded: (s, P) => {
    inset(s, P, 2, 3, 1);
    s.rect(0, 11, T, 4, P[4]); s.rect(0, 15, T, 1, P[1]);
    for (let x = 2; x < T; x += 4) s.rect(x, 12, 1, 2, P[2]);
  },
  // splitter: dashed seam down the middle
  splitter: (s, P) => {
    inset(s, P, 1, 4, 1);
    for (let y = 1; y < T - 1; y++) if (y % 4 !== 3) { s.set(8, y, P[0]); s.set(9, y, P[1]); }
  },
  // heart: a lighter heart in the middle
  heart: (s, P) => {
    glyph(s, ['.##.##.', '#######', '#######', '.#####.', '..###..', '...#...'], 5, 5, P[3], P[1]);
    s.set(6, 6, P[4]);
  },
  // absorber: dark with faint dithered rings
  absorber: (s, P) => {
    s.fill(P[1]);
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const r = Math.hypot(x - 8, y - 8); const ring = Math.abs(r - Math.round(r / 3.5) * 3.5); if (ring < 0.5 && r > 1) s.set(x, y, (x + y) % 2 ? P[3] : P[2]); }
    s.set(8, 8, P[4]);
  },
};

// ---------- balls ----------
// Shaded pixel spheres lit from the top left, with a navy outline and a 2-pixel shine.
const BALL = {
  p: ['#0E6E5A', '#1FA383', '#35E0B8', '#B8FFEC'], burn: ['#8E3A12', '#C8571E', '#FFB35C', '#FFE7C2'],
  frost: ['#245E8E', '#3D8FC7', '#A8E6FF', '#F0FBFF'], gold: ['#8A5200', '#C27A00', '#FFD84D', '#FFF6C2'],
  molten: ['#8A2A08', '#C2410C', '#FFB21F', '#FFF0B0'], steam: ['#5E7896', '#8FA9C8', '#E8F6FF', '#FFFFFF'],
  spectral: ['#4E3A90', '#7A5CC8', '#D9C8FF', '#FFFFFF'], poison: ['#1E5E28', '#2E8A3A', '#9CF27A', '#E8FFD9'],
  plasma: ['#6A125C', '#9B1F86', '#FF5CD6', '#FFD3F4'], cryo: ['#262E9A', '#3B4FD9', '#7FD8FF', '#E6FAFF'],
  champ: ['#8A5200', '#C27A00', '#FFD24D', '#FFF4C2'], titan: ['#1E5A8E', '#2C7FBF', '#7FE3FF', '#E2F9FF'],
};
const BAYER = [[0, 2], [3, 1]];
function ball(kind) {
  const big = kind === 'champ' || kind === 'titan';
  const S = big ? 32 : 17, D = big ? (kind === 'titan' ? 24 : 20) : 13;   // box and ball diameter, in pixels
  const s = new Sprite(S, S), P = BALL[kind].map(hex);
  const c = S / 2, r = D / 2, cy = big && kind === 'champ' ? c + 3 : c;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = x + 0.5 - c, dy = y + 0.5 - cy, dd = Math.hypot(dx, dy);
    if (dd <= r) {
      const nz = Math.sqrt(Math.max(0, 1 - (dd / r) ** 2)), l = (-dx / r) * 0.45 + (-dy / r) * 0.55 + nz * 0.6;   // light from top left
      const v = l * 3 + (BAYER[y % 2][x % 2] - 1.5) * 0.25;
      s.set(x, y, P[v > 2.1 ? 3 : v > 1.2 ? 2 : v > 0.4 ? 1 : 0]);
    } else if (dd <= r + 1.05) s.set(x, y, NAVY);
  }
  // shine
  const hx = Math.round(c - r * 0.45), hy = Math.round(cy - r * 0.5);
  s.set(hx, hy, hex('#FFFFFF')); s.set(hx + 1, hy, hex('#FFFFFF')); s.set(hx, hy + 1, P[3]);
  if (kind === 'champ') {
    const Y = hex('#FFE16B'), B = hex('#8A5200'), x0 = c - 6, y0 = cy - r - 6;
    glyph(s, ['#..#..#', '#.###.#', '#######', '#######'], x0 + 3, y0 + 1, Y, null);
    for (let x = x0 + 2; x <= x0 + 10; x++) s.set(x, y0 + 5, B);
  }
  return s;
}

console.log('pixel art -> assets/art/');
for (const kind of Object.keys(TILES)) save('block/' + kind, tile(kind, TILES[kind]));
for (const kind of Object.keys(BALL)) save('ball/' + kind, ball(kind));
scenery(save);

// pixel mode on: art files are scaled without blurring and blocks are built pixel by pixel
const mf = join(ROOT, 'assets', 'manifest.json');
const m = existsSync(mf) ? JSON.parse(readFileSync(mf, 'utf8')) : {};
m.options = { ...(m.options || {}), pixel: true };
writeFileSync(mf, JSON.stringify(m, null, 2) + '\n');
console.log('pixel mode on in assets/manifest.json; now run: npm run assets');
