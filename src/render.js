// Canvas renderer: arena, units, runes, fort, cannon and all the effects.
import { EVO_COLOR } from './items.js';
import { W, H, BLOCK_R, LANE_L, LANE_R, FORT_Y, CEIL_Y, topY, CANNON_X, CANNON_Y, LEAK_Y, ICE_Y, RAY_ANGLE, DANGER_Y, gateMult, traceRay, INTENTS, shapeVerts, SHAPE_PERIOD, BOSSES, mazePower, laneL, laneR, lvlNeed } from './sim.js';
import { ITEM_BY_ID, glyphSvg, itemColor } from './items.js';
import { drawBands, drawFloorLife, prepareScenery, prepareAllScenery } from './scenery.js';
import { art as artFile, drawArt, onAssets, ASSET_OPTS, hasArt, loadArt, keepOnly, artLights, loadTheme } from './assets.js';

// hand-made art (assets/art/...) replaces a drawn sprite when its file exists; templates turn it off
let ignoreArt = false;
const art = (key) => (ignoreArt ? null : artFile(key));

export const PAL = {
  mint: '#35E0B8', mintDark: '#0F8F7A', mintLight: '#B8FFEC',
  coral: '#FF6A4D', coralDark: '#B8322A', coralLight: '#FFC2AE',
  navy: '#1D2147', floorA: '#C9D2FF', floorB: '#BCC6FA', wall: '#8E9BEF', wallDark: '#6A77D4',
  gold: '#FFC83D', fire: '#FF8A2E', storm: '#B57CFF',
};

// ---------- sprite cache ----------
const sprites = new Map();
function sprite(key, size, draw, artKey) {
  let c = sprites.get(key);
  if (!c) {
    c = document.createElement('canvas');
    c.width = c.height = size * 2;
    const g = c.getContext('2d');
    g.scale(2, 2);
    const a = artKey && art(artKey);
    if (a) drawArt(g, a, 0, 0, size, size); else draw(g, size);
    sprites.set(key, c);
  }
  return c;
}

// numbers with an outline, rendered once and reused (strokeText every frame is slow on tablets)
const labels = new Map();
// the font can arrive after the first labels were drawn: redraw them once it has loaded
if (typeof document !== 'undefined' && document.fonts) document.fonts.addEventListener('loadingdone', () => { labels.clear(); glyphSheets.clear(); blockBodies && blockBodies.clear(); });
function labelSprite(text, fs) {
  const key = fs + '|' + text;
  let c = labels.get(key);
  if (!c) {
    if (labels.size > 900) labels.clear();
    c = document.createElement('canvas');
    const k = 2, w = Math.ceil((text.length * fs * 0.62 + 10)), h = Math.ceil(fs * 1.5);
    c.width = w * k; c.height = h * k; c.w = w; c.h = h;
    const g = c.getContext('2d'); g.scale(k, k);
    g.font = `${fs}px Lilita, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 3.5; g.lineJoin = 'round'; g.strokeStyle = PAL.navy; g.fillStyle = '#fff';
    g.strokeText(text, w / 2, h / 2); g.fillText(text, w / 2, h / 2);
    labels.set(key, c);
  }
  return c;
}
// Block numbers change on almost every hit (hundreds of HP on later floors), so caching whole labels made a new
// canvas, a text render and a GPU upload per hit. Instead each font size has one sheet of pre-drawn characters
// (an outline row and a fill row) and a number is put together from it: no canvas is created while playing.
const GLYPHS = '0123456789$K!♥●×';
const glyphSheets = new Map();
function glyphSheet(fs) {
  let s = glyphSheets.get(fs);
  if (s) return s;
  const k = 2, pad = 3, h = Math.ceil(fs * 1.5), font = `${fs}px Lilita, sans-serif`;
  const m = document.createElement('canvas').getContext('2d'); m.font = font;
  const cells = {}; let x = 0;
  for (const ch of GLYPHS) { const adv = m.measureText(ch).width, w = Math.ceil(adv) + pad * 2; cells[ch] = { sx: x, w, adv }; x += w; }
  const c = document.createElement('canvas'); c.width = Math.ceil(x * k); c.height = h * 2 * k;
  const g = c.getContext('2d'); g.scale(k, k);
  g.font = font; g.textAlign = 'left'; g.textBaseline = 'middle';
  g.lineWidth = 3.5; g.lineJoin = 'round'; g.strokeStyle = PAL.navy; g.fillStyle = '#fff';
  for (const ch of GLYPHS) { const cl = cells[ch]; g.strokeText(ch, cl.sx + pad, h / 2); g.fillText(ch, cl.sx + pad, h * 1.5); }
  s = { c, cells, h, k, pad };
  glyphSheets.set(fs, s);
  return s;
}
function drawLabel(ctx, text, fs, x, y) {
  const s = glyphSheet(fs);
  let total = 0;
  for (const ch of text) { const cl = s.cells[ch]; if (!cl) { const c = labelSprite(text, fs); ctx.drawImage(c, x - c.w / 2, y - c.h / 2, c.w, c.h); return; } total += cl.adv; }
  const y0 = y - s.h / 2, k = s.k;
  for (let row = 0; row < 2; row++) {   // all outlines first, then all fills, so digits never cover each other's fill
    let cx = x - total / 2;
    for (const ch of text) { const cl = s.cells[ch]; ctx.drawImage(s.c, cl.sx * k, row * s.h * k, cl.w * k, s.h * k, cx - s.pad, y0, cl.w, s.h); cx += cl.adv; }
  }
}

// soldier body: a chunky bean with a visor
function drawBall(g, S, body, dark, light) {
  const cx = S / 2, cy = S / 2, r = S * 0.36;
  g.fillStyle = PAL.navy; g.beginPath(); g.arc(cx, cy + 1, r + 2.4, 0, Math.PI * 2); g.fill();
  const grd = g.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r);
  grd.addColorStop(0, light); grd.addColorStop(0.45, body); grd.addColorStop(1, dark);
  g.fillStyle = grd; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgba(255,255,255,.75)'; g.beginPath(); g.ellipse(cx - r * 0.38, cy - r * 0.42, r * 0.26, r * 0.16, -0.7, 0, Math.PI * 2); g.fill();
}

function drawBean(g, S, body, dark, light, enemy, variant) {
  const cx = S / 2, cy = S / 2 + 2, r = S * 0.36;
  g.fillStyle = dark;
  g.beginPath(); g.ellipse(cx, cy + 2, r + 2.2, r * 1.12 + 2.2, 0, 0, Math.PI * 2); g.fill();
  const grd = g.createLinearGradient(0, cy - r, 0, cy + r);
  grd.addColorStop(0, light); grd.addColorStop(0.35, body); grd.addColorStop(1, dark);
  g.fillStyle = grd;
  g.beginPath(); g.ellipse(cx, cy, r, r * 1.1, 0, 0, Math.PI * 2); g.fill();
  // visor
  g.fillStyle = PAL.navy;
  const vy = enemy ? cy - r * 0.05 : cy - r * 0.2;
  roundRect(g, cx - r * 0.72, vy - r * 0.26, r * 1.44, r * 0.52, r * 0.26); g.fill();
  g.fillStyle = enemy ? '#FFE16B' : '#FFFFFF';
  if (enemy) {
    // angry eyes
    g.beginPath(); g.moveTo(cx - r * 0.5, vy - r * 0.12); g.lineTo(cx - r * 0.12, vy + r * 0.02); g.lineTo(cx - r * 0.5, vy + r * 0.14); g.fill();
    g.beginPath(); g.moveTo(cx + r * 0.5, vy - r * 0.12); g.lineTo(cx + r * 0.12, vy + r * 0.02); g.lineTo(cx + r * 0.5, vy + r * 0.14); g.fill();
  } else {
    g.beginPath(); g.arc(cx - r * 0.28, vy, r * 0.12, 0, Math.PI * 2); g.arc(cx + r * 0.28, vy, r * 0.12, 0, Math.PI * 2); g.fill();
  }
  // shine
  g.fillStyle = 'rgba(255,255,255,.55)';
  g.beginPath(); g.ellipse(cx - r * 0.42, cy - r * 0.62, r * 0.22, r * 0.13, -0.6, 0, Math.PI * 2); g.fill();
  if (enemy && variant === 'brute') {
    g.fillStyle = dark;
    g.beginPath(); g.moveTo(cx - r * 0.7, cy - r * 0.8); g.lineTo(cx - r * 0.95, cy - r * 1.35); g.lineTo(cx - r * 0.35, cy - r * 0.98); g.fill();
    g.beginPath(); g.moveTo(cx + r * 0.7, cy - r * 0.8); g.lineTo(cx + r * 0.95, cy - r * 1.35); g.lineTo(cx + r * 0.35, cy - r * 0.98); g.fill();
  }
  if (enemy && variant === 'bomber') {
    g.strokeStyle = PAL.navy; g.lineWidth = 2;
    g.beginPath(); g.moveTo(cx, cy - r * 1.05); g.quadraticCurveTo(cx + r * 0.4, cy - r * 1.5, cx + r * 0.2, cy - r * 1.7); g.stroke();
    g.fillStyle = '#FFE16B'; g.beginPath(); g.arc(cx + r * 0.2, cy - r * 1.72, 2.4, 0, Math.PI * 2); g.fill();
  }
  if (enemy && variant === 'warded') {
    g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 2.2;
    g.beginPath(); g.arc(cx, cy, r + 3.5, Math.PI * 1.1, Math.PI * 1.9); g.stroke();
    g.beginPath(); g.arc(cx, cy, r + 3.5, Math.PI * 0.1, Math.PI * 0.9); g.stroke();
  }
  if (enemy && variant === 'shield') {
    g.fillStyle = '#C9D0DC'; g.strokeStyle = PAL.navy; g.lineWidth = 2;
    g.beginPath(); g.moveTo(cx - r * 0.95, cy + r * 0.55); g.quadraticCurveTo(cx, cy + r * 1.5, cx + r * 0.95, cy + r * 0.55); g.lineTo(cx + r * 0.95, cy + r * 0.25); g.lineTo(cx - r * 0.95, cy + r * 0.25); g.closePath(); g.fill(); g.stroke();
  }
  if (enemy && variant === 'shaman') {
    g.fillStyle = '#fff'; g.fillRect(cx - 2, cy - r * 1.45, 4, r * 0.6); g.fillRect(cx - r * 0.3, cy - r * 1.25, r * 0.6, 4);
  }
  if (enemy && variant === 'summoner') {
    g.fillStyle = '#3A2390'; g.beginPath(); g.moveTo(cx - r * 0.8, cy - r * 0.7); g.lineTo(cx, cy - r * 1.9); g.lineTo(cx + r * 0.8, cy - r * 0.7); g.closePath(); g.fill();
    g.fillStyle = '#FFE16B'; g.beginPath(); g.arc(cx, cy - r * 1.2, 2.5, 0, Math.PI * 2); g.fill();
  }
  if (enemy && variant === 'mortar') {
    g.fillStyle = PAL.navy; g.fillRect(cx - r * 0.25, cy - r * 1.6, r * 0.5, r * 0.8);
    g.fillStyle = '#FF7A3D'; g.beginPath(); g.arc(cx, cy - r * 1.6, r * 0.22, 0, Math.PI * 2); g.fill();
  }
  if (enemy && variant === 'splitter') {
    g.strokeStyle = 'rgba(29,33,71,.55)'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(cx, cy - r * 1.05); g.lineTo(cx - 3, cy + r * 0.2); g.lineTo(cx + 2, cy + r * 1.05); g.stroke();
  }
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

const BALL_KINDS = ['p', 'burn', 'frost', 'gold', 'molten', 'steam', 'spectral', 'poison', 'plasma', 'cryo', 'champ', 'titan'];
const ENEMY_TYPES = ['grunt', 'runner', 'brute', 'bomber', 'splitter', 'warded', 'shield', 'shaman', 'charger', 'summoner', 'ghost', 'mortar'];
function unitSprite(u) {
  if (u.team === 0) return ballSprite(u.champ ? 'champ' : u.titan && !u.golden ? 'titan' : ballKind(u));
  return enemySprite(u.type);
}
function ballSprite(kind) {
  {
    return sprite('b' + kind, kind === 'champ' || kind === 'titan' ? 64 : 34, (g, S) => {
      const C = { champ: ['#FFD24D', '#C27A00', '#FFF4C2'], titan: ['#7FE3FF', '#2C7FBF', '#E2F9FF'], burn: ['#FFB35C', '#C8571E', '#FFE7C2'],
        frost: ['#A8E6FF', '#3D8FC7', '#F0FBFF'], gold: ['#FFD84D', '#C27A00', '#FFF6C2'], molten: ['#FFB21F', '#C2410C', '#FFF0B0'],
        steam: ['#E8F6FF', '#8FA9C8', '#FFFFFF'], spectral: ['#D9C8FF', '#7A5CC8', '#FFFFFF'], poison: ['#9CF27A', '#2E8A3A', '#E8FFD9'], plasma: ['#FF5CD6', '#9B1F86', '#FFD3F4'], cryo: ['#7FD8FF', '#3B4FD9', '#E6FAFF'], p: [PAL.mint, PAL.mintDark, PAL.mintLight] }[kind] || (BALL_FILL[kind] ? [BALL_FILL[kind][0], BALL_FILL[kind][1], '#FFFFFF'] : [PAL.mint, PAL.mintDark, PAL.mintLight]);
      drawBall(g, S, C[0], C[1], C[2]);
      if (kind === 'champ') { g.fillStyle = '#FFE16B'; g.strokeStyle = '#8A5200'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(22, 12); g.lineTo(25, 4); g.lineTo(29, 9); g.lineTo(32, 2); g.lineTo(35, 9); g.lineTo(39, 4); g.lineTo(42, 12); g.closePath(); g.fill(); g.stroke(); }
    }, 'ball/' + kind);
  }
}
function enemySprite(v) {
  return sprite('e' + v, 64, (g, S) => {
    if (v === 'runner') drawBean(g, S, '#FF8A5C', '#B8432A', '#FFD2BD', true, v);
    else if (v === 'bomber') drawBean(g, S, '#8F6BFF', '#4B2FB0', '#D9CCFF', true, v);
    else if (v === 'splitter') drawBean(g, S, '#FF5C8A', '#A82657', '#FFC4D6', true, v);
    else if (v === 'warded') drawBean(g, S, '#C9A0FF', '#6A3FB5', '#F0E6FF', true, v);
    else if (v === 'shield') drawBean(g, S, '#8E97AA', '#454D5E', '#E6E9EF', true, v);
    else if (v === 'shaman') drawBean(g, S, '#5CD68A', '#1F7A44', '#D2FFE0', true, v);
    else if (v === 'charger') drawBean(g, S, '#FF9A3D', '#B0501A', '#FFE0BD', true, 'brute');
    else if (v === 'summoner') drawBean(g, S, '#7A5CE0', '#3A2390', '#E0D6FF', true, v);
    else if (v === 'ghost') drawBean(g, S, '#E8F0FF', '#8E9BEF', '#FFFFFF', true, v);
    else if (v === 'mortar') drawBean(g, S, '#6E5560', '#2E2028', '#B8A0AA', true, v);
    else drawBean(g, S, PAL.coral, PAL.coralDark, PAL.coralLight, true, v);
  }, 'enemy/' + v);
}

// ---------- background ----------
const bgs = new Map();
export function blockColors(kind) { return BLOCK_COL[kind] || BLOCK_COL.stone; }
export function warmTheme(theme) { prepareScenery(THEMES[theme % THEMES.length].key, true); background(theme % THEMES.length); }
// the arena picture for a theme is loaded on demand; the previous floor's is freed
function wantBg(T) {
  const key = 'bg/' + T.key;
  if (ignoreArt || !hasArt(key) || artFile(key)) return;
  keepOnly('bg/', key);
  loadArt(key).then((img) => { if (img) for (const k of [...bgs.keys()]) if (k.startsWith(THEMES.indexOf(T) + '|')) bgs.delete(k); });
}
// Builds the cached pieces a room needs before the first room starts, a little at a time,
// so the first room after launch does not freeze while they are made.
export function prewarm(theme) {
  prepareScenery(THEMES[theme % THEMES.length].key, true);
  setTimeout(prepareAllScenery, 2500);   // the other floors' scenery, a little at a time
  const jobs = [() => background(theme % THEMES.length), () => { cannonPart('base'); cannonPart('barrel'); cannonPart('ball'); for (const id of ['gatekeeper', 'broodmother']) bossArt(id); },
    () => textImage('FLOOR 1', 62, { stroke: 6, drop: 6, shadow: true }), () => { glyphSheet(20); glyphSheet(16); glyphSheet(15); glyphSheet(12); glyphSheet(34); comboLab = comboLab || textImage('COMBO', 15, { stroke: 4 }); }];
  for (const kind of Object.keys(BLOCK_COL)) jobs.push(() => { for (const c of [1, 0.5, 0.2]) for (const hit of [false, true]) blockBody({ block: kind, r: BLOCK_R, hp: c, maxHp: 1, shape: 'square', rot: 0 }, hit); });
  for (let n = 1; n <= 60; n += 6) jobs.push(() => { for (let k = n; k < n + 6; k++) { labelSprite(String(k), 14); labelSprite(String(k), 11); } });
  const next = () => { const j = jobs.shift(); if (!j) return; try { j(); } catch { /* ignore */ } setTimeout(next, 30); };
  setTimeout(next, 400);
}
function background(theme) {
  const kk = Math.max(1, Math.min(2, Math.round((QUALITY.k || 2) * 4) / 4));
  const key = theme + '|' + kk;
  const hit = bgs.get(key);
  if (hit) return hit;
  if (bgs.size >= 2) bgs.delete(bgs.keys().next().value);   // each one is a full-screen canvas (~8 MB)
  const c = document.createElement('canvas');
  c.width = Math.round(W * kk); c.height = Math.round(H * kk);
  const g = c.getContext('2d');
  g.scale(kk, kk);
  const T = THEMES[theme] || THEMES[0];
  wantBg(T);
  const bgFile = art('bg/' + T.key);
  if (bgFile) { drawArt(g, bgFile, 0, 0, W, H, 'fill'); calmFloor(g, T); bgs.set(key, c); return c; }
  // outside lane
  const og = g.createLinearGradient(0, 0, 0, H);
  og.addColorStop(0, T.outA); og.addColorStop(1, T.outB);
  g.fillStyle = og; g.fillRect(0, 0, W, H);
  // lane floor tiles
  const tile = 41;
  for (let y = 0; y < H; y += tile) for (let x = LANE_L; x < LANE_R; x += tile) {
    g.fillStyle = ((x - LANE_L) / tile + y / tile) % 2 < 1 ? T.floorA : T.floorB;
    g.fillRect(x, y, tile, tile);
  }
  // tile bevels: a light top-left edge and a soft bottom edge on every tile
  g.fillStyle = 'rgba(255,255,255,.22)';
  for (let y = 0; y < H; y += tile) for (let x = LANE_L; x < LANE_R; x += tile) { g.fillRect(x, y, tile, 1.5); g.fillRect(x, y, 1.5, tile); }
  g.fillStyle = 'rgba(40,30,110,.06)';
  for (let y = 0; y < H; y += tile) for (let x = LANE_L; x < LANE_R; x += tile) g.fillRect(x, y + tile - 2, tile, 2);
  const shadeG = g.createLinearGradient(0, 0, 0, H);
  shadeG.addColorStop(0, 'rgba(40,30,110,.22)'); shadeG.addColorStop(0.35, 'rgba(255,255,255,0)'); shadeG.addColorStop(1, 'rgba(40,30,110,.16)');
  g.fillStyle = shadeG; g.fillRect(LANE_L, 0, LANE_R - LANE_L, H);
  // a soft pool of light over the block field, and darker side edges
  const pool = g.createRadialGradient(W / 2, 380, 40, W / 2, 380, 380);
  pool.addColorStop(0, 'rgba(255,255,240,.20)'); pool.addColorStop(1, 'rgba(255,255,240,0)');
  g.fillStyle = pool; g.fillRect(LANE_L, 0, LANE_R - LANE_L, H);
  for (const [x0, dir] of [[LANE_L, 1], [LANE_R, -1]]) {
    const e = g.createLinearGradient(x0, 0, x0 + dir * 46, 0);
    e.addColorStop(0, 'rgba(30,20,80,.16)'); e.addColorStop(1, 'rgba(30,20,80,0)');
    g.fillStyle = e; g.fillRect(Math.min(x0, x0 + dir * 46), 0, 46, H);
  }
  decorate(g, T);
  // walls
  for (const x of [LANE_L - 14, LANE_R]) {
    g.fillStyle = T.wallDark; roundRect(g, x, -10, 14, H + 20, 7); g.fill();
    g.fillStyle = T.wall; roundRect(g, x + 2, -10, 10, H + 20, 5); g.fill();
    for (let y = 30; y < H; y += 80) { g.fillStyle = 'rgba(255,255,255,.35)'; roundRect(g, x + 4, y, 6, 30, 3); g.fill(); }
  }
  // leak line
  g.strokeStyle = 'rgba(255,90,90,.55)'; g.setLineDash([14, 10]); g.lineWidth = 3;
  g.setLineDash([]);
  // our base floor
  const bg = g.createLinearGradient(0, LEAK_Y, 0, H);
  bg.addColorStop(0, 'rgba(53,224,184,.20)'); bg.addColorStop(1, 'rgba(53,224,184,.45)');
  g.fillStyle = bg; g.fillRect(LANE_L, LEAK_Y + 2, LANE_R - LANE_L, H - LEAK_Y);
  bgs.set(key, c);
  return c;
}

// The arena pictures' floors are bright and busy; the blocks have to win. Flatten the checker and the
// grout towards one colour, then darken and cool it a little towards the theme's deep tone.
const FLOOR_CALM = {
  meadow: ['#76C9AA', '#1E5A48'], ember: ['#E6A17D', '#5A1A14'], frost: ['#C9EBFC', '#2E5D8A'],
  storm: ['#A6AAE6', '#22255A'], iron: ['#B7BFCB', '#2A303C'], heart: ['#F2A6C4', '#4E0A26'],
};
function calmFloor(g, T) {
  const [flat, deep] = FLOOR_CALM[T.key] || FLOOR_CALM.meadow;
  g.save(); g.beginPath(); g.rect(LANE_L, 0, LANE_R - LANE_L, LEAK_Y + 1); g.clip();
  g.globalAlpha = 0.42; g.fillStyle = flat; g.fillRect(LANE_L, 0, LANE_R - LANE_L, LEAK_Y + 1);
  g.globalCompositeOperation = 'multiply'; g.globalAlpha = 0.3; g.fillStyle = deep; g.fillRect(LANE_L, 0, LANE_R - LANE_L, LEAK_Y + 1);
  g.restore();
}

// One look per floor, so going deeper feels like travelling somewhere new.
export const THEMES = [
  { key: 'meadow', outA: '#7DD87F', outB: '#3E9A5A', floorA: '#E2F6CF', floorB: '#D3EEBC', wall: '#A8D98A', wallDark: '#5E9E4A',
    fort: ['#E8A15A', '#9C5A2A', '#FFD29A'], boss: ['#B5652E', '#6A3414', '#F0A766'], ambient: 'leaves', tint: '#3E9A5A' },
  { key: 'ember', outA: '#E86A3E', outB: '#6E1F1C', floorA: '#F6D2C0', floorB: '#ECC2AE', wall: '#F0956E', wallDark: '#9C3A2B',
    fort: ['#6E5560', '#3A2A35', '#9A7F8A'], boss: ['#4A2E38', '#1E1018', '#8A5A6A'], ambient: 'embers', tint: '#8A2A22' },
  { key: 'frost', outA: '#9EE0F4', outB: '#4A8EC4', floorA: '#F4FCFF', floorB: '#E3F2FA', wall: '#C6EDF9', wallDark: '#6FB2D6',
    fort: ['#9CC9E8', '#4F86B5', '#E2F4FF'], boss: ['#6E9FCC', '#2E5D8A', '#C9E6FF'], ambient: 'snow', tint: '#3F7FB5' },
  { key: 'storm', outA: '#5E5EB0', outB: '#22255A', floorA: '#D6D7F0', floorB: '#C6C7E8', wall: '#9C9EE0', wallDark: '#474A99',
    fort: ['#7B6FD6', '#3D3590', '#B7AEFF'], boss: ['#5B4FC0', '#241D6E', '#A59BFF'], ambient: 'rain', tint: '#2A2D6E' },
  { key: 'iron', outA: '#8E97AA', outB: '#3A4152', floorA: '#E6E9EF', floorB: '#D6DAE2', wall: '#B5BDCB', wallDark: '#5E687D',
    fort: ['#7D8799', '#454D5E', '#B8C0CF'], boss: ['#5A6274', '#262C38', '#9AA3B5'], ambient: 'steam', tint: '#3A4152' },
  { key: 'heart', outA: '#C84A7E', outB: '#4E0F36', floorA: '#FFD9E6', floorB: '#F6C2D5', wall: '#F08DB4', wallDark: '#9A3168',
    fort: ['#C93A68', '#7A1840', '#FF8FB0'], boss: ['#A8204E', '#4E0A26', '#FF6E98'], ambient: 'spores', tint: '#6E1240' },
];

// deterministic pseudo-random for background decoration
function hash(n) { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); }

function decorate(g, T) {
  const L = LANE_L, R = LANE_R;
  for (let i = 0; i < 70; i++) {
    const x = L + 10 + hash(i) * (R - L - 20), y = 190 + hash(i + 99) * 680, k = hash(i + 7);
    if (T.key === 'meadow') {
      g.strokeStyle = 'rgba(70,150,60,.35)'; g.lineWidth = 2; g.lineCap = 'round';
      g.beginPath(); g.moveTo(x, y); g.lineTo(x - 3, y - 7); g.moveTo(x + 3, y); g.lineTo(x + 4, y - 8); g.moveTo(x + 6, y); g.lineTo(x + 10, y - 6); g.stroke();
      if (k < 0.3) { g.fillStyle = k < 0.15 ? 'rgba(255,170,200,.8)' : 'rgba(255,230,120,.8)'; g.beginPath(); g.arc(x + 14, y - 3, 3, 0, Math.PI * 2); g.fill(); }
    } else if (T.key === 'ember') {
      if (i % 3 === 0) {
        g.strokeStyle = 'rgba(255,120,40,.45)'; g.lineWidth = 2.5;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + 12, y + 6); g.lineTo(x + 18, y + 2); g.lineTo(x + 30, y + 10); g.stroke();
        g.strokeStyle = 'rgba(255,220,120,.35)'; g.lineWidth = 1; g.stroke();
      } else { g.fillStyle = 'rgba(90,40,40,.12)'; g.beginPath(); g.arc(x, y, 3 + k * 5, 0, Math.PI * 2); g.fill(); }
    } else if (T.key === 'frost') {
      if (i % 2) { g.fillStyle = 'rgba(255,255,255,.85)'; g.beginPath(); g.ellipse(x, y, 14 + k * 16, 5 + k * 4, 0, 0, Math.PI * 2); g.fill(); }
      else { g.strokeStyle = 'rgba(120,190,230,.55)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x - 4, y); g.lineTo(x + 4, y); g.moveTo(x, y - 4); g.lineTo(x, y + 4); g.stroke(); }
    } else if (T.key === 'storm') {
      if (i % 4 === 0) { g.strokeStyle = 'rgba(140,120,255,.35)'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 9, 0, Math.PI * 2); g.moveTo(x - 5, y); g.lineTo(x + 5, y); g.moveTo(x, y - 5); g.lineTo(x, y + 5); g.stroke(); }
      else { g.fillStyle = 'rgba(60,60,130,.08)'; g.fillRect(x, y, 22, 3); }
    } else if (T.key === 'iron') {
      g.fillStyle = 'rgba(80,90,110,.28)'; g.beginPath(); g.arc(x, y, 2.4, 0, Math.PI * 2); g.fill();
      if (i % 9 === 0) { g.strokeStyle = 'rgba(80,90,110,.18)'; g.lineWidth = 2; g.strokeRect(x - 20, y - 14, 40, 28); }
    } else if (T.key === 'heart') {
      g.strokeStyle = 'rgba(190,40,90,.22)'; g.lineWidth = 2 + k * 2; g.lineCap = 'round';
      g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 18, y - 10 + k * 20, x + 34, y + 4); g.stroke();
    }
  }
  if (T.key === 'iron') {
    for (const yy of [196, 880]) for (let x = L; x < R; x += 24) { g.fillStyle = (x / 24) % 2 < 1 ? 'rgba(255,200,40,.45)' : 'rgba(40,40,50,.35)'; g.beginPath(); g.moveTo(x, yy); g.lineTo(x + 12, yy); g.lineTo(x + 24, yy + 8); g.lineTo(x + 12, yy + 8); g.fill(); }
  }
}

// ---------- arena lights ----------
// The arena pictures are still images; their glowing props (lava seams, crystals, lamps, heart buds ...)
// are listed in <picture>.lights.json and come alive here, each theme in its own rhythm. Soft additive
// glows from one cached sprite per colour: a few dozen drawImage calls, skipped on low quality.
const glowSprites = new Map();
function glowSprite(col) {
  let c = glowSprites.get(col);
  if (c) return c;
  c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,.95)'); gr.addColorStop(0.18, col); gr.addColorStop(0.5, col + '55'); gr.addColorStop(1, col + '00');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  glowSprites.set(col, c);
  return c;
}
const LIGHT_GAIN = { iron: 0.55, frost: 0.9, meadow: 0.8 };   // how strong each theme's lights are
const bump = (t, at, w) => Math.exp(-(((t - at) / w) ** 2));
function lightLevel(theme, i, now) {
  const ph = hash(i + 1) * 6.283;
  switch (theme) {
    case 'ember': return 0.45 + 0.35 * Math.sin(now * 1.3 + ph) + 0.12 * Math.sin(now * 7.1 + ph * 3);   // slow lava breathing
    case 'storm': return Math.sin(now * 11 + ph) * Math.sin(now * 6.7 + ph * 2) > 0.55 ? 1 : 0.4;           // crystals crackle
    case 'iron': { const t = (now * 0.8 + ph) % 2; return t < 1 ? 0.15 + 0.85 * bump(t, 0.5, 0.3) : 0.12; } // lamps blink in turn
    case 'heart': { const t = (now * 1.15 + ph * 0.05) % 1; return 0.3 + 0.7 * Math.max(bump(t, 0.1, 0.05), 0.75 * bump(t, 0.3, 0.06)); } // heartbeat
    case 'frost': return Math.max(0, Math.sin(now * 1.7 + ph * 5)) ** 10;                                   // the odd twinkle
    default: return 0.5 + 0.5 * Math.sin(now * 2.6 + ph);                                                  // fireflies
  }
}
function arenaLights(ctx, theme, list, now) {
  if (!list || QUALITY.low) return;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < list.length; i++) {
    const p = list[i], a = lightLevel(theme, i, now);
    if (a < 0.03) continue;
    let x = p.x, y = p.y, r = p.r * (0.85 + 0.3 * a);
    if (theme === 'meadow') { const ph = hash(i + 7) * 6.283; x += Math.sin(now * 0.6 + ph) * 12; y += Math.cos(now * 0.45 + ph * 2) * 10; }
    ctx.globalAlpha = Math.min(1, a) * (LIGHT_GAIN[theme] || 1);
    ctx.drawImage(glowSprite(p.c), x - r * 1.5, y - r * 1.5, r * 3, r * 3);
    if (theme === 'frost' && a > 0.3) {   // a four-point sparkle
      ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 1.2; ctx.beginPath();
      ctx.moveTo(x - r * 1.4 * a, y); ctx.lineTo(x + r * 1.4 * a, y); ctx.moveTo(x, y - r * 1.4 * a); ctx.lineTo(x, y + r * 1.4 * a); ctx.stroke();
    }
  }
  ctx.restore();
}

// ambient particles, one style per floor
const amb = { key: '', parts: [], last: 0 };
function ambient(ctx, T, now) {
  if (amb.key !== T.key) { amb.key = T.key; amb.parts = []; amb.last = now; }
  const dt = Math.min(0.05, now - amb.last); amb.last = now;
  const max = QUALITY.low ? 0 : T.ambient === 'rain' ? 46 : 30;
  while (amb.parts.length < max) {
    const p = { x: Math.random() * W, y: Math.random() * H, s: 0.5 + Math.random(), ph: Math.random() * 6.28 };
    if (T.ambient === 'embers' || T.ambient === 'spores' || T.ambient === 'steam') p.y = H + Math.random() * 200; else p.y = -Math.random() * H;
    if (amb.parts.length < max / 2) p.y = Math.random() * H;
    amb.parts.push(p);
  }
  for (const p of amb.parts) {
    switch (T.ambient) {
      case 'leaves': p.y += 40 * p.s * dt; p.x += Math.sin(now * 1.5 + p.ph) * 30 * dt; break;
      case 'embers': p.y -= 55 * p.s * dt; p.x += Math.sin(now * 2 + p.ph) * 20 * dt; break;
      case 'snow': p.y += 35 * p.s * dt; p.x += Math.sin(now + p.ph) * 18 * dt; break;
      case 'rain': p.y += 620 * p.s * dt; p.x -= 120 * dt; break;
      case 'steam': p.y -= 25 * p.s * dt; p.x += Math.sin(now * 0.7 + p.ph) * 10 * dt; break;
      case 'spores': p.y -= 18 * p.s * dt; p.x += Math.sin(now * 0.9 + p.ph) * 14 * dt; break;
    }
    if (p.y > H + 20 || p.y < -220 || p.x < -30 || p.x > W + 30) { p.x = Math.random() * W; p.y = (T.ambient === 'embers' || T.ambient === 'spores' || T.ambient === 'steam') ? H + 10 : -10; }
    switch (T.ambient) {
      case 'leaves':
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(now * p.s + p.ph);
        ctx.fillStyle = p.s > 1.1 ? 'rgba(255,170,200,.75)' : 'rgba(120,200,90,.7)';
        ctx.beginPath(); ctx.ellipse(0, 0, 5 * p.s, 2.6 * p.s, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore(); break;
      case 'embers':
        ctx.fillStyle = `rgba(255,${140 + (p.ph * 15) | 0},60,${0.5 + 0.4 * Math.sin(now * 6 + p.ph)})`;
        ctx.beginPath(); ctx.arc(p.x, p.y, 1.6 * p.s + 0.6, 0, Math.PI * 2); ctx.fill(); break;
      case 'snow':
        ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.beginPath(); ctx.arc(p.x, p.y, 1.6 + p.s * 1.6, 0, Math.PI * 2); ctx.fill(); break;
      case 'rain':
        ctx.strokeStyle = 'rgba(200,210,255,.35)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - 4, p.y + 16); ctx.stroke(); break;
      case 'steam':
        ctx.fillStyle = 'rgba(255,255,255,.10)'; ctx.beginPath(); ctx.arc(p.x, p.y, 10 + p.s * 14, 0, Math.PI * 2); ctx.fill(); break;
      case 'spores':
        ctx.fillStyle = `rgba(255,170,200,${0.35 + 0.25 * Math.sin(now * 3 + p.ph)})`; ctx.beginPath(); ctx.arc(p.x, p.y, 2.4 * p.s, 0, Math.PI * 2); ctx.fill(); break;
    }
  }
  if (T.ambient === 'rain' && Math.sin(now * 0.7) > 0.995) { ctx.fillStyle = 'rgba(230,230,255,.25)'; ctx.fillRect(0, 0, W, H); }
  if (T.ambient === 'spores') {
    const beat = Math.max(0, Math.sin(now * 2.4)) ** 8;
    const v = ctx.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.75);
    v.addColorStop(0, 'rgba(120,0,40,0)'); v.addColorStop(1, `rgba(120,0,40,${0.12 + 0.18 * beat})`);
    ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  }
}

// ---------- obstacles ----------
const RING_COL = { x2: '#FFC83D', x3: '#FF5FA8', fire: '#FF7A2E', ice: '#7FE0FF', storm: '#A866FF', gold: '#9BE85A' };

// a rendered bar (pad/rail, pad/flipper) drawn at any length: the ends keep their shape, only the middle stretches.
// The file's box is boxW game units wide; cap = game units at each end that must not stretch.
function drawBar(g, img, boxW, cap, w, h) {
  const k = img.naturalWidth / boxW, sc = Math.min(cap, w / 2), srcCap = sc * k, iw = img.naturalWidth, ih = img.naturalHeight;
  g.drawImage(img, 0, 0, srcCap, ih, 0, 0, sc, h);
  g.drawImage(img, srcCap, 0, iw - srcCap * 2, ih, sc, 0, w - sc * 2, h);
  g.drawImage(img, iw - srcCap, 0, srcCap, ih, w - sc, 0, sc, h);
}
function flashWhite(g, w, h, a) { g.globalCompositeOperation = 'source-atop'; g.fillStyle = `rgba(255,255,255,${a})`; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'source-over'; }

// pads wear the floor's look (end caps, bolts): pad/rail@ember, falling back to pad/rail
let padTheme = '';
const padArt = (name) => art(`${name}@${padTheme}`) || art(name);

// ---------- bumper art (drawn once per size, then reused) ----------
// A rubber bumper rail: glow, outline, glossy mint body, steel end caps, chevrons showing where it sends balls.
const rails = new Map();
function railArt(len, dir, hit, gold) {
  const key = `${Math.round(len)}|${dir}|${hit ? 1 : 0}|${gold ? 1 : 0}|${padTheme}`;
  let c = rails.get(key);
  if (c) return c;
  if (rails.size > 80) rails.clear();
  const th = 14, pad = 8, k = 2.5, w = len + pad * 2, h = th + pad * 2;
  c = document.createElement('canvas'); c.width = Math.ceil(w * k); c.height = Math.ceil(h * k); c.w = w; c.h = h; c.pad = pad;
  const g = c.getContext('2d'); g.scale(k, k);
  const x = pad, y = pad;
  const file = padArt(gold ? 'pad/rail-gold' : 'pad/rail');
  g.shadowColor = gold ? 'rgba(255,200,61,.8)' : 'rgba(124,255,208,.55)';
  if (file) {   // rendered rail (136 x 30 box, the same 8-unit margin), stretched to this length, with the glow around it
    const tmp = document.createElement('canvas'); tmp.width = c.width; tmp.height = c.height;
    const tg = tmp.getContext('2d'); tg.scale(k, k); drawBar(tg, file, 136, pad + th, w, h); if (hit) flashWhite(tg, w, h, 0.75);
    g.shadowBlur = (gold ? 12 : 8) * k;
    g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(tmp, 0, 0); g.setTransform(k, 0, 0, k, 0, 0); g.shadowBlur = 0;
  } else {
  g.shadowBlur = gold ? 12 : 8;
  g.fillStyle = PAL.navy; roundRect(g, x - 2, y - 2, len + 4, th + 4, (th + 4) / 2); g.fill();
  g.shadowBlur = 0;
  const body = g.createLinearGradient(0, y, 0, y + th);
  body.addColorStop(0, hit ? '#FFFFFF' : gold ? '#FFF4C2' : '#B8FFEC'); body.addColorStop(0.45, hit ? '#FFFFFF' : gold ? '#FFC83D' : '#5CF0C4'); body.addColorStop(1, hit ? '#DFFFF5' : gold ? '#C27A00' : '#18A883');
  g.fillStyle = body; roundRect(g, x, y, len, th, th / 2); g.fill();
  g.fillStyle = 'rgba(255,255,255,.55)'; roundRect(g, x + 7, y + 2, len - 14, 3, 1.5); g.fill();
  for (const ex of [x + th / 2, x + len - th / 2]) {
    g.fillStyle = '#3A4152'; g.beginPath(); g.arc(ex, y + th / 2, th / 2 - 1, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#C9D0DC'; g.beginPath(); g.arc(ex, y + th / 2, th / 2 - 3, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#7D8799'; g.fillRect(ex - 2.5, y + th / 2 - 0.8, 5, 1.6);
  }
  }
  g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 2; g.lineCap = 'round'; g.lineJoin = 'round';
  const d = dir === 'down' ? 1 : -1;
  if (dir !== 'none') for (let cx = x + th + 6; cx < x + len - th - 2; cx += 16) { g.beginPath(); g.moveTo(cx - 4, y + th / 2 - d * 2); g.lineTo(cx, y + th / 2 + d * 2); g.lineTo(cx + 4, y + th / 2 - d * 2); g.stroke(); }
  rails.set(key, c);
  return c;
}
// draws a rail with its centre at (cx, cy), rotated by ang
function drawRail(ctx, cx, cy, len, ang, dir, hit, gold) {
  const img = railArt(len, dir, hit, gold);
  if (!ang) { ctx.drawImage(img, cx - img.w / 2, cy - img.h / 2, img.w, img.h); return; }
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(ang); ctx.drawImage(img, -img.w / 2, -img.h / 2, img.w, img.h); ctx.restore();
}
// maze pad: a gold flipper with bolts
const flippers = new Map();
function flipperArt(len, lit) {
  const key = `${Math.round(len)}|${lit ? 1 : 0}|${padTheme}`;
  let c = flippers.get(key);
  if (c) return c;
  const th = 13, pad = 10, k = 2.5, w = len + pad * 2, h = th + pad * 2;
  c = document.createElement('canvas'); c.width = Math.ceil(w * k); c.height = Math.ceil(h * k); c.w = w; c.h = h;
  const g = c.getContext('2d'); g.scale(k, k);
  const x = pad, y = pad;
  const file = padArt('pad/flipper');
  if (file) {   // rendered flipper (140 x 33 box, 10-unit margin) stretched to this length
    const tmp = document.createElement('canvas'); tmp.width = c.width; tmp.height = c.height;
    const tg = tmp.getContext('2d'); tg.scale(k, k); drawBar(tg, file, 140, pad + 13, w, h); if (lit) flashWhite(tg, w, h, 0.3);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.shadowColor = lit ? 'rgba(255,220,110,.9)' : 'rgba(20,16,50,.35)'; g.shadowBlur = (lit ? 12 : 4) * k; g.shadowOffsetY = lit ? 0 : 3 * k;
    g.drawImage(tmp, 0, 0);
    flippers.set(key, c);
    return c;
  }
  g.shadowColor = lit ? 'rgba(255,220,110,.9)' : 'rgba(20,16,50,.35)'; g.shadowBlur = lit ? 12 : 4; g.shadowOffsetY = lit ? 0 : 3;
  g.fillStyle = PAL.navy; roundRect(g, x - 2, y - 2, len + 4, th + 4, 7); g.fill();
  g.shadowBlur = 0; g.shadowOffsetY = 0;
  const body = g.createLinearGradient(0, y, 0, y + th);
  body.addColorStop(0, '#FFF1B8'); body.addColorStop(0.5, '#FFC83D'); body.addColorStop(1, '#C27A00');
  g.fillStyle = body; roundRect(g, x, y, len, th, 6); g.fill();
  g.fillStyle = 'rgba(255,255,255,.6)'; roundRect(g, x + 5, y + 2, len - 10, 2.5, 1.2); g.fill();
  for (const ex of [x + 6, x + len - 6]) { g.fillStyle = '#8A5200'; g.beginPath(); g.arc(ex, y + th / 2 + 1, 2.4, 0, Math.PI * 2); g.fill(); }
  flippers.set(key, c);
  return c;
}
// copy ring: gold hoop with a dark centre and its multiplier
const ringArts = new Map();
function ringArt(type, label) {
  const key = type + '|' + label;
  let c = ringArts.get(key);
  if (c) return c;
  const col = RING_COL[type] || RING_COL.x2, r = 15, pad = 8, k = 2.5, w = (r + pad) * 2;
  c = document.createElement('canvas'); c.width = c.height = Math.ceil(w * k); c.w = c.h = w;
  const g = c.getContext('2d'); g.scale(k, k);
  const cx = w / 2, cy = w / 2;
  g.shadowColor = col; g.shadowBlur = 8;
  g.strokeStyle = PAL.navy; g.lineWidth = 9; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke();
  g.shadowBlur = 0;
  g.fillStyle = 'rgba(20,22,70,.75)'; g.beginPath(); g.arc(cx, cy, r - 3, 0, Math.PI * 2); g.fill();
  const file = art('ring/' + type) || art('ring/x2');
  if (file) drawArt(g, file, 0, 0, w, w);   // rendered hoop, same 46 x 46 box
  else {
    const ring = g.createLinearGradient(0, cy - r, 0, cy + r);
    ring.addColorStop(0, shade(col.startsWith('#') ? col : '#FFC83D', 0.45)); ring.addColorStop(1, col);
    g.strokeStyle = ring; g.lineWidth = 5; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 1.6; g.beginPath(); g.arc(cx, cy, r + 1, Math.PI * 1.1, Math.PI * 1.6); g.stroke();
  }
  g.font = '14px Lilita, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#FFFFFF';
  g.fillText(label, cx, cy + 1);
  ringArts.set(key, c);
  return c;
}

// pad maze: angled deflector pads and the copy rings between them
function mazeLocked(st) {
  return st.mazeAng !== undefined && st.creep && Math.abs((st.cannon.ang || 0) - st.mazeAng) < 0.11;
}
function drawDeflector(ctx, o, st, now) {
  const lit = mazeLocked(st);
  ctx.globalAlpha = lit || o.flash > 0.1 ? 1 : 0.55;
  if (lit) { ctx.strokeStyle = `rgba(255,220,110,${0.25 + 0.2 * Math.sin(now * 8)})`; ctx.lineWidth = 24; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(o.x - o.tx * o.half, o.y - o.ty * o.half); ctx.lineTo(o.x + o.tx * o.half, o.y + o.ty * o.half); ctx.stroke(); }
  const img = flipperArt(o.half * 2, lit || o.flash > 0.2);
  ctx.save(); ctx.translate(o.x, o.y); ctx.rotate(Math.atan2(o.ty, o.tx)); ctx.drawImage(img, -img.w / 2, -img.h / 2, img.w, img.h); ctx.restore();
  if (o.flash > 0) o.flash = Math.max(0, o.flash - 0.08);
  ctx.globalAlpha = 1;
}
function drawRing(ctx, g, now, st) {
  const ms = (st.run && st.run.stats) || {};
  // a tiring maze: the rings fade and show the odds that they still copy a ball
  const power = mazePower(st);
  ctx.globalAlpha = (mazeLocked(st) || g.flash > 0.1 ? 1 : 0.75) * (0.35 + 0.65 * power);
  const mul = 2 + (ms.mazeAll || 0) + (g.first ? ms.mazeFirst || 0 : 0) + (g.type === 'x3' ? 1 : 0);
  const img = ringArt(g.type, g.type === 'gold' ? '$' : '×' + mul), sc = 1 + (g.flash || 0) * 0.3 + 0.04 * Math.sin(now * 5 + g.rid);
  ctx.drawImage(img, g.x - img.w * sc / 2, g.y - img.h * sc / 2, img.w * sc, img.h * sc);
  ctx.globalAlpha = 1;
  ctx.textBaseline = 'alphabetic';
  if (g.flash > 0) g.flash = Math.max(0, g.flash - 0.07);
}

function drawObstacles(ctx, st, now) {
  const T = THEMES[st.def.theme] || THEMES[0];
  for (const o of st.obstacles || []) {
    // something a boss phase brings rises out of the floor
    const rise = o.riseT !== undefined ? Math.min(1, (st.t - o.riseT) / 0.5) : 1;
    if (rise < 1) { const k = 1 - Math.pow(1 - rise, 3); ctx.save(); ctx.globalAlpha = k; ctx.translate(o.x, o.y); ctx.scale(0.3 + 0.7 * k, 0.3 + 0.7 * k); ctx.translate(-o.x, -o.y); }
    drawObstacle(ctx, st, now, T, o);
    if (rise < 1) ctx.restore();
  }
}
// soft navy drop shadow under a rounded shape, offset down-right like the blocks'
// Art rendered in Blender is lit the same way on every floor, so on its own it looks stuck on. gradeArt() lights a
// copy for the room's theme: a little of the floor's colour over all of it and shade toward its base (where it meets
// the floor), made once per picture and theme. ao = how dark the base gets, tint = how much floor colour.
const gradedArt = new WeakMap();
function gradeArt(img, T, ao = 0.38, tint = 0.16) {
  if (!img || !T) return img;
  const key = T.key + ao + tint, hit = gradedArt.get(img);
  if (hit && hit.key === key) return hit.c;
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
  if (!w || !h) return img;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0, w, h);
  g.globalCompositeOperation = 'source-atop';
  g.globalAlpha = tint; g.fillStyle = T.tint; g.fillRect(0, 0, w, h); g.globalAlpha = 1;
  const gr = g.createLinearGradient(0, 0, 0, h);
  gr.addColorStop(0, 'rgba(255,250,235,.07)'); gr.addColorStop(0.5, 'rgba(12,10,36,0)'); gr.addColorStop(1, `rgba(12,10,36,${ao})`);
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  gradedArt.set(img, { key, c });
  return c;
}
// a soft shadow on the floor under something that stands on it (bosses, bumpers, pylons...)
function contactShadow(ctx, x, y, rx, ry, a = 0.4) {
  ctx.save(); ctx.translate(x, y); ctx.scale(1, ry / rx);
  const g = ctx.createRadialGradient(0, 0, rx * 0.2, 0, 0, rx);
  g.addColorStop(0, `rgba(14,10,40,${a})`); g.addColorStop(0.6, `rgba(14,10,40,${a * 0.45})`); g.addColorStop(1, 'rgba(14,10,40,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, rx, 0, Math.PI * 2); ctx.fill(); ctx.restore();
}
function dropShadow(ctx, x, y, w, h, r) { ctx.fillStyle = 'rgba(30,25,90,.22)'; roundRect(ctx, x + 3, y + 7, w, h, r); ctx.fill(); }
// a small pulsing warning sign above deadly ground
function warnStripe(ctx, o, now) {
  const x = o.x, y = o.y - o.h / 2 - 18;
  ctx.globalAlpha = 0.55 + 0.25 * Math.sin(now * 4);
  ctx.fillStyle = PAL.navy; ctx.beginPath(); ctx.moveTo(x, y - 9); ctx.lineTo(x + 10, y + 7); ctx.lineTo(x - 10, y + 7); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#FFC83D'; ctx.beginPath(); ctx.moveTo(x, y - 5.5); ctx.lineTo(x + 6.5, y + 5); ctx.lineTo(x - 6.5, y + 5); ctx.closePath(); ctx.fill();
  ctx.fillStyle = PAL.navy; ctx.fillRect(x - 1, y - 2, 2, 4); ctx.fillRect(x - 1, y + 3, 2, 1.5);
  ctx.globalAlpha = 1;
}
// Rendered trap sprites (tools/blender/extras.py, TRAP_BOX there): picture size in game units, where the trap's own
// point sits in it (fraction of width, height), and the size the render was made for (it is stretched to the trap).
const TRAP_ART = { spikes: [110, 70, 0.5, 0.6, 84], tar: [124, 72, 0.5, 0.5, 110, 56], lava: [108, 70, 0.5, 0.5, 92, 52], bumper: [56, 60, 0.5, 0.52, 20],
  pylon: [60, 84, 0.5, 0.62], saw: [56, 56, 0.5, 0.5, 19], spinner: [140, 28, 0.5, 0.5, 130], barrier: [136, 40, 0.5, 0.5, 120] };
// a shallow pit in the floor for a trap to sit in: darker inside, shaded under its top edge, lit along its bottom lip
function floorSocket(ctx, x, y, w, h, round) {
  const x0 = x - w / 2 - 5, y0 = y - h / 2 - 4, ww = w + 10, hh = h + 8, r = Math.min(hh / 2, 6 + round * 20);
  ctx.save();
  ctx.fillStyle = 'rgba(12,10,36,.3)'; roundRect(ctx, x0, y0, ww, hh, r); ctx.fill();
  ctx.clip();
  const g = ctx.createLinearGradient(0, y0, 0, y0 + hh * 0.55);
  g.addColorStop(0, 'rgba(8,6,26,.45)'); g.addColorStop(1, 'rgba(8,6,26,0)');
  ctx.fillStyle = g; ctx.fillRect(x0, y0, ww, hh);
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,255,255,.22)'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(x0 + r, y0 + hh + 0.5); ctx.lineTo(x0 + ww - r, y0 + hh + 0.5); ctx.stroke();
}
function drawTrapArt(ctx, st, now, o) {
  const kind = o.kind === 'wall' && o.style === 'barrier' ? 'barrier' : o.kind, A = TRAP_ART[kind], img = A && art('trap/' + kind);
  if (!img) return false;
  let [w, h, fx, fy, base, baseH] = A, sx = 1, sy = 1, rot = 0;
  if (kind === 'spikes' || kind === 'barrier') sx = o.w / base;
  if (kind === 'tar' || kind === 'lava') { sx = o.w / base; sy = o.h / baseH; }
  if (kind === 'bumper') sx = sy = (o.r / base) * (1 + (o.flash || 0) * 0.18);
  if (kind === 'saw') { sx = sy = o.r / base; rot = o.spin || 0; }
  if (kind === 'spinner') { sx = o.len / base; rot = o.ang; }
  // set into the arena: floor traps sit in a socket cut into the tiles, standing ones cast a shadow on the floor
  if (kind === 'spikes' || kind === 'tar' || kind === 'lava') floorSocket(ctx, o.x, o.y, o.w, o.h || 26, kind === 'tar' ? 0.5 : 0.3);
  else if (kind === 'bumper') contactShadow(ctx, o.x + 3, o.y + o.r * 0.55, o.r * 1.15, o.r * 0.5, 0.38);
  else if (kind === 'pylon') contactShadow(ctx, o.x + 3, o.y + 12, 26, 11, 0.42);
  else if (kind === 'saw') contactShadow(ctx, o.x + 4, o.y + o.r * 0.6, o.r * 1.05, o.r * 0.45, 0.3);
  else if (kind === 'spinner') contactShadow(ctx, o.x + 3, o.y + 8, o.len * 0.5, 14, 0.3);
  const T = THEMES[st.def.theme % THEMES.length];
  ctx.save(); ctx.translate(o.x, o.y); if (rot) ctx.rotate(rot); ctx.scale(sx, sy);
  ctx.drawImage(gradeArt(img, T, kind === 'lava' ? 0.15 : 0.32, kind === 'lava' ? 0.06 : 0.16), -w * fx, -h * fy, w, h);
  ctx.restore();
  // what stays animated on top of the picture
  if (kind === 'lava') for (let k = 0; k < 3; k++) {
    const bx = o.x + Math.sin(now * 1.3 + k * 2.1) * o.w * 0.3, by = o.y + Math.cos(now * 1.7 + k) * o.h * 0.22;
    ctx.fillStyle = 'rgba(255,240,170,.75)'; ctx.beginPath(); ctx.arc(bx, by, 2.5 + ((now * 2 + k) % 1) * 3.5, 0, Math.PI * 2); ctx.fill();
  }
  if (o.honey) {   // the Hive's honey: tar glazed gold
    ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = '#FFC040';
    ctx.beginPath(); ctx.ellipse(o.x, o.y, o.w * 0.48, o.h * 0.42, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    ctx.fillStyle = 'rgba(255,230,140,.35)'; ctx.beginPath(); ctx.ellipse(o.x - o.w * 0.15, o.y - o.h * 0.12, o.w * 0.18, o.h * 0.1, -0.3, 0, Math.PI * 2); ctx.fill();
  }
  if (kind === 'tar') for (let k = 0; k < 3; k++) {
    const ph = (now * 0.6 + k * 0.37) % 1, r = 3 + ph * 6;
    ctx.strokeStyle = 'rgba(190,170,230,' + (0.6 * (1 - ph)).toFixed(2) + ')'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(o.x - o.w / 2 + 22 + k * (o.w - 44) / 2, o.y + 4, r * 1.4, r * 0.7, 0, 0, Math.PI * 2); ctx.stroke();
  }
  if (kind === 'pylon') {
    const glow = o.warn ? 0.6 + 0.4 * Math.sin(now * 40) : 0.25 + 0.1 * Math.sin(now * 3);
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = `rgba(150,170,255,${glow.toFixed(2)})`; ctx.beginPath(); ctx.arc(o.x, o.y - 26, 16, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    if (o.warn) { ctx.strokeStyle = 'rgba(160,180,255,.55)'; ctx.lineWidth = 2; ctx.setLineDash([5, 6]); ctx.beginPath(); ctx.arc(o.x, o.y, 100, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]); }
  }
  if ((kind === 'spikes' || kind === 'saw') && o.flash > 0.2) { ctx.fillStyle = 'rgba(255,90,90,.35)'; ctx.beginPath(); ctx.arc(o.x, o.y, (o.r || o.w / 2) + 4, 0, Math.PI * 2); ctx.fill(); }
  return true;
}
function drawObstacle(ctx, st, now, T, o) {
    if (!(o.flash >= 0)) o.flash = 0;
    if (o.kind === 'lava') {
      const x0 = o.x - o.w / 2, y0 = o.y - o.h / 2;
      dropShadow(ctx, x0 - 6, y0 - 6, o.w + 12, o.h + 12, 30);
      ctx.fillStyle = PAL.navy; roundRect(ctx, x0 - 9, y0 - 9, o.w + 18, o.h + 18, 32); ctx.fill();
      ctx.fillStyle = '#6E5A70'; roundRect(ctx, x0 - 6, y0 - 6, o.w + 12, o.h + 12, 29); ctx.fill();   // stone rim
      ctx.fillStyle = '#9A86A0'; roundRect(ctx, x0 - 6, y0 - 6, o.w + 12, 9, 6); ctx.fill();
      const g = ctx.createRadialGradient(o.x, o.y, 4, o.x, o.y, o.w * 0.6);
      g.addColorStop(0, '#FFF2A8'); g.addColorStop(0.4, '#FF9A2E'); g.addColorStop(1, '#D23A1E');
      ctx.fillStyle = g; roundRect(ctx, x0, y0, o.w, o.h, 22); ctx.fill();
      ctx.strokeStyle = 'rgba(120,20,10,.45)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
      for (let k = 0; k < 2; k++) { const yy = o.y - 8 + k * 16, off = Math.sin(now * 1.5 + k) * 10; ctx.beginPath(); ctx.moveTo(x0 + 16, yy); ctx.quadraticCurveTo(o.x + off, yy - 7, x0 + o.w - 16, yy + 2); ctx.stroke(); }
      for (let k = 0; k < 3; k++) {
        const bx = o.x + Math.sin(now * 1.3 + k * 2.1) * o.w * 0.32, by = o.y + Math.cos(now * 1.7 + k) * o.h * 0.25, br = 3 + ((now * 2 + k) % 1) * 4;
        ctx.fillStyle = 'rgba(255,250,200,.9)'; ctx.beginPath(); ctx.arc(bx, by, br, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(160,40,10,.6)'; ctx.lineWidth = 1.5; ctx.stroke();
      }
      warnStripe(ctx, o, now);
      return;
    }
    if (o.dead) {
      if (o.style === 'flesh') { ctx.fillStyle = 'rgba(160,30,80,.25)'; roundRect(ctx, o.x - o.w / 2, o.y - o.h / 2, o.w, o.h, 12); ctx.fill(); }
      return;
    }
    const hit = o.flash > 0;
    const sh = (Math.random() - 0.5) * o.flash * 4;
    if (o.kind === 'portal') {
      const col = o.hue ? ['#FFB347', '#E06A00'] : ['#7FD0FF', '#1F6FE0'];
      const r = o.r * (1 + o.flash * 0.2);
      const g2 = ctx.createRadialGradient(o.x, o.y, 2, o.x, o.y, r * 1.8);
      g2.addColorStop(0, col[0] + 'aa'); g2.addColorStop(1, col[0] + '00');
      ctx.fillStyle = g2; ctx.beginPath(); ctx.arc(o.x, o.y, r * 1.8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = PAL.navy; ctx.beginPath(); ctx.arc(o.x, o.y, r + 4, 0, Math.PI * 2); ctx.fill();
      const g3 = ctx.createRadialGradient(o.x, o.y, 1, o.x, o.y, r);
      g3.addColorStop(0, '#FFFFFF'); g3.addColorStop(0.35, col[0]); g3.addColorStop(1, col[1]);
      ctx.fillStyle = g3; ctx.beginPath(); ctx.arc(o.x, o.y, r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = 2.5;
      for (let k = 0; k < 3; k++) { const a0 = now * (o.hue ? -4 : 4) + k * 2.09; ctx.beginPath(); ctx.arc(o.x, o.y, r * (0.35 + k * 0.2), a0, a0 + 2.2); ctx.stroke(); }
      return;
    }
    if (o.kind === 'switch') {
      ctx.fillStyle = PAL.navy; ctx.beginPath(); ctx.arc(o.x, o.y, o.r + 4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = o.on ? '#35E0B8' : o.flash ? '#fff' : '#FF5A6A'; ctx.beginPath(); ctx.arc(o.x, o.y, o.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.beginPath(); ctx.arc(o.x - 4, o.y - 5, o.r * 0.35, 0, Math.PI * 2); ctx.fill();
      if (!o.on) { ctx.strokeStyle = `rgba(255,90,106,${0.4 + 0.3 * Math.sin(now * 6)})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(o.x, o.y, o.r + 9, 0, Math.PI * 2); ctx.stroke(); }
      // dotted link to the doors it opens
      ctx.strokeStyle = o.on ? 'rgba(53,224,184,.35)' : 'rgba(255,90,106,.35)'; ctx.lineWidth = 2; ctx.setLineDash([3, 7]);
      for (const d of o.doors) { ctx.beginPath(); ctx.moveTo(o.x, o.y); ctx.lineTo(d.x, d.y); ctx.stroke(); }
      ctx.setLineDash([]);
      return;
    }
    if (o.kind === 'door') {
      const x0 = o.x - o.w / 2, y0 = o.y - o.h / 2;
      if (o.open) { ctx.strokeStyle = 'rgba(53,224,184,.5)'; ctx.setLineDash([4, 5]); ctx.lineWidth = 2; ctx.strokeRect(x0, y0, o.w, o.h); ctx.setLineDash([]); return; }
      ctx.fillStyle = PAL.navy; roundRect(ctx, x0 - 3, y0 - 3, o.w + 6, o.h + 6, 5); ctx.fill();
      ctx.fillStyle = '#FF5A6A'; roundRect(ctx, x0, y0, o.w, o.h, 4); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.35)'; for (let x = x0 + 6; x < x0 + o.w - 4; x += 12) ctx.fillRect(x, y0 + 2, 4, o.h - 4);
      return;
    }
    if (o.kind === 'boost') {
      const r = o.r * (1 + o.flash * 0.15);
      const g2 = ctx.createRadialGradient(o.x, o.y, 2, o.x, o.y, r * 1.6);
      g2.addColorStop(0, 'rgba(120,255,200,.55)'); g2.addColorStop(1, 'rgba(120,255,200,0)');
      ctx.fillStyle = g2; ctx.beginPath(); ctx.arc(o.x, o.y, r * 1.6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = PAL.navy; ctx.beginPath(); ctx.arc(o.x, o.y, r + 3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#1FC49A'; ctx.beginPath(); ctx.arc(o.x, o.y, r, 0, Math.PI * 2); ctx.fill();
      const off = (now * 30) % 12;
      ctx.strokeStyle = '#E8FFF8'; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      for (const dy of [8 - off, -4 - off + 12]) { ctx.beginPath(); ctx.moveTo(o.x - 10, o.y + dy + 4); ctx.lineTo(o.x, o.y + dy - 6); ctx.lineTo(o.x + 10, o.y + dy + 4); ctx.stroke(); }
      return;
    }
    if (o.kind === 'tar' || o.kind === 'lava' || o.kind === 'spikes' || o.kind === 'bumper' || o.kind === 'pylon' || (o.kind === 'wall' && o.style === 'barrier')) { if (drawTrapArt(ctx, st, now, o)) return; }
    if (o.kind === 'tar') {
      const x0 = o.x - o.w / 2, y0 = o.y - o.h / 2;
      dropShadow(ctx, x0, y0, o.w, o.h, 26);
      ctx.fillStyle = PAL.navy; roundRect(ctx, x0 - 4, y0 - 4, o.w + 8, o.h + 8, 28); ctx.fill();
      const tg = ctx.createLinearGradient(0, y0, 0, y0 + o.h);
      tg.addColorStop(0, '#5B4A6E'); tg.addColorStop(1, '#2A2238');
      ctx.fillStyle = tg; roundRect(ctx, x0, y0, o.w, o.h, 24); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.22)'; roundRect(ctx, x0 + 14, y0 + 6, o.w * 0.45, 7, 4); ctx.fill();   // gloss
      for (let k = 0; k < 3; k++) {
        const ph = (now * 0.6 + k * 0.37) % 1, r = 3 + ph * 6;
        ctx.strokeStyle = 'rgba(190,170,230,' + (0.6 * (1 - ph)).toFixed(2) + ')'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.ellipse(x0 + 22 + k * (o.w - 44) / 2, o.y + 6, r * 1.4, r * 0.7, 0, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.fillStyle = '#C9B8F0'; ctx.font = '900 11px Lilita One, sans-serif'; ctx.textAlign = 'center'; ctx.fillText('SLOW', o.x, o.y + o.h / 2 - 6);
      return;
    }
    if (o.kind === 'spikes') {
      const x0 = o.x - o.w / 2, y0 = o.y - o.h / 2;
      dropShadow(ctx, x0, y0, o.w, o.h, 8);
      ctx.fillStyle = PAL.navy; roundRect(ctx, x0 - 4, y0 - 4, o.w + 8, o.h + 8, 9); ctx.fill();
      ctx.save(); roundRect(ctx, x0, y0, o.w, o.h, 6); ctx.clip();
      ctx.fillStyle = '#FFC83D'; ctx.fillRect(x0, y0, o.w, o.h);
      ctx.fillStyle = '#2A2E4A'; for (let x = x0 - o.h; x < x0 + o.w; x += 16) { ctx.beginPath(); ctx.moveTo(x, y0 + o.h); ctx.lineTo(x + 8, y0 + o.h); ctx.lineTo(x + 8 + o.h, y0); ctx.lineTo(x + o.h, y0); ctx.fill(); }
      ctx.restore();
      const n = Math.max(3, Math.floor(o.w / 15)), step = o.w / n;
      for (let i = 0; i < n; i++) {
        const cx = x0 + step * (i + 0.5), base = y0 + o.h * 0.55, tip = y0 - 12;
        ctx.fillStyle = PAL.navy; ctx.beginPath(); ctx.moveTo(cx - step * 0.5, base + 2); ctx.lineTo(cx, tip - 3); ctx.lineTo(cx + step * 0.5, base + 2); ctx.fill();
        ctx.fillStyle = o.flash ? '#FFB0B0' : '#E6E9F2'; ctx.beginPath(); ctx.moveTo(cx - step * 0.36, base); ctx.lineTo(cx, tip); ctx.lineTo(cx, base); ctx.fill();
        ctx.fillStyle = o.flash ? '#E06A6A' : '#8E97AA'; ctx.beginPath(); ctx.moveTo(cx, tip); ctx.lineTo(cx + step * 0.36, base); ctx.lineTo(cx, base); ctx.fill();
      }
      return;
    }
    if (o.kind === 'chest') {
      const x = o.x - o.w / 2, y = o.y - o.h / 2;
      if (o.opened) {
        const gl = ctx.createRadialGradient(o.x, o.y - 10, 2, o.x, o.y - 10, 50);
        gl.addColorStop(0, 'rgba(255,230,120,.8)'); gl.addColorStop(1, 'rgba(255,230,120,0)');
        ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(o.x, o.y - 10, 50, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = '#5A3412'; roundRect(ctx, x - 3, y - 3, o.w + 6, o.h + 6, 8); ctx.fill();
      ctx.fillStyle = '#B8742E'; roundRect(ctx, x, y + (o.opened ? 8 : 0), o.w, o.h - (o.opened ? 8 : 0), 6); ctx.fill();
      ctx.fillStyle = o.opened ? '#8A5422' : '#D58A3C'; roundRect(ctx, x, o.opened ? y - 10 : y, o.w, 14, 6); ctx.fill();
      ctx.fillStyle = '#FFC83D'; ctx.fillRect(x + 4, y + 13, o.w - 8, 3); ctx.fillRect(o.x - 2, y, 4, o.h);
      if (!o.opened) {
        ctx.fillStyle = o.flash ? '#FF7A8C' : '#FFD84D'; roundRect(ctx, o.x - 7, o.y - 2, 14, 12, 3); ctx.fill();
        ctx.strokeStyle = o.flash ? '#FF7A8C' : '#FFD84D'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(o.x, o.y - 3, 5, Math.PI, 0); ctx.stroke();
      }
      return;
    }
    if (o.kind === 'spinner') {
      ctx.strokeStyle = 'rgba(255,184,77,.22)'; ctx.lineWidth = 6;
      for (const d of [0, Math.PI]) { ctx.beginPath(); ctx.arc(o.x, o.y, o.len / 2 - 4, o.ang + d - Math.sign(o.spd) * 0.9, o.ang + d, o.spd < 0); ctx.stroke(); }
      if (drawTrapArt(ctx, st, now, o)) { ctx.fillStyle = PAL.navy; ctx.beginPath(); ctx.arc(o.x, o.y, 9, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#FFE16B'; ctx.beginPath(); ctx.arc(o.x, o.y, 5, 0, Math.PI * 2); ctx.fill(); return; }
      ctx.save(); ctx.translate(o.x + 3, o.y + 6); ctx.rotate(o.ang);
      ctx.fillStyle = 'rgba(30,25,90,.2)'; roundRect(ctx, -o.len / 2, -8, o.len, 16, 8); ctx.fill();
      ctx.restore();
      ctx.save(); ctx.translate(o.x, o.y); ctx.rotate(o.ang);
      ctx.fillStyle = PAL.navy; roundRect(ctx, -o.len / 2 - 4, -10, o.len + 8, 20, 10); ctx.fill();
      const fl = (o.flash || 0) > 0.2;
      ctx.fillStyle = fl ? '#FFFFFF' : '#FFB84D'; roundRect(ctx, -o.len / 2, -7, o.len, 14, 7); ctx.fill();
      ctx.fillStyle = fl ? '#FFE0B0' : '#D98A12'; roundRect(ctx, -o.len / 2, 1, o.len, 6, 3); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.45)'; roundRect(ctx, -o.len / 2 + 6, -5, o.len - 12, 3, 2); ctx.fill();
      ctx.fillStyle = PAL.navy; for (const rx of [-o.len / 2 + 9, o.len / 2 - 9]) { ctx.beginPath(); ctx.arc(rx, 0, 2.6, 0, Math.PI * 2); ctx.fill(); }
      ctx.restore();
      ctx.fillStyle = PAL.navy; ctx.beginPath(); ctx.arc(o.x, o.y, 11, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#C9D0DC'; ctx.beginPath(); ctx.arc(o.x, o.y, 7.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#FFE16B'; ctx.beginPath(); ctx.arc(o.x, o.y, 3.5, 0, Math.PI * 2); ctx.fill();
      if (o.flash) o.flash = Math.max(0, o.flash - 0.08);
      return;
    }
    if (o.kind === 'hole') {
      const g = ctx.createRadialGradient(o.x, o.y, 2, o.x, o.y, 120);
      g.addColorStop(0, 'rgba(10,0,30,.6)'); g.addColorStop(0.25, 'rgba(90,40,170,.28)'); g.addColorStop(1, 'rgba(90,40,170,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(o.x, o.y, 120, 0, Math.PI * 2); ctx.fill();
      ctx.lineCap = 'round';
      for (let k = 0; k < 4; k++) {
        const a0 = -now * 2.2 + k * Math.PI / 2;
        ctx.strokeStyle = k % 2 ? 'rgba(200,160,255,.55)' : 'rgba(140,90,240,.55)'; ctx.lineWidth = 4;
        ctx.beginPath();
        for (let t = 0; t <= 1.001; t += 0.1) { const r = o.r * 0.7 + t * 62, a = a0 + t * 2.4; const px = o.x + Math.cos(a) * r, py = o.y + Math.sin(a) * r * 0.9; if (t) ctx.lineTo(px, py); else ctx.moveTo(px, py); }
        ctx.stroke();
      }
      const pit = art('trap/hole');   // rendered well (tools/blender/extras.py): 84 x 84 for r 24
      if (pit) {
        const k = o.r / 24 * (1 + (o.flash || 0) * 0.08);
        ctx.drawImage(pit, o.x - 42 * k, o.y - 42 * k, 84 * k, 84 * k);
        ctx.strokeStyle = 'rgba(230,210,255,.8)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(o.x, o.y, o.r * 0.6, now * 4, now * 4 + 1.6); ctx.stroke();
        ctx.beginPath(); ctx.arc(o.x, o.y, o.r * 0.35, -now * 6, -now * 6 + 1.2); ctx.stroke();
        return;
      }
      ctx.fillStyle = PAL.navy; ctx.beginPath(); ctx.arc(o.x, o.y, o.r + 4, 0, Math.PI * 2); ctx.fill();
      const cg = ctx.createRadialGradient(o.x, o.y, 1, o.x, o.y, o.r);
      cg.addColorStop(0, '#000'); cg.addColorStop(0.6, '#1A0838'); cg.addColorStop(1, '#7A4AE0');
      ctx.fillStyle = cg; ctx.beginPath(); ctx.arc(o.x, o.y, o.r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(230,210,255,.8)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(o.x, o.y, o.r - 3, now * 4, now * 4 + 1.6); ctx.stroke();
      return;
    }
    if (o.kind === 'deflector') { drawDeflector(ctx, o, st, now); return; }
    if (o.kind === 'ring') { drawRing(ctx, o, now, st); return; }
    if (o.kind === 'bouncer') {
      const fl = o.flash || 0;
      drawRail(ctx, o.x, o.y, o.w, 0, 'up', fl > 0.2);
      if (fl > 0) o.flash = Math.max(0, fl - 0.08);
      return;
    }
    if (o.kind === 'bumper') {
      const r = o.r * (1 + o.flash * 0.18);
      ctx.fillStyle = 'rgba(30,25,90,.22)'; ctx.beginPath(); ctx.ellipse(o.x + 3, o.y + r * 0.75, r * 1.05, r * 0.45, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = PAL.navy; ctx.beginPath(); ctx.arc(o.x, o.y + 3, r + 4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#8A1460'; ctx.beginPath(); ctx.arc(o.x, o.y + 3, r + 1, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = PAL.navy; ctx.beginPath(); ctx.arc(o.x, o.y - 1, r + 2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = hit ? '#FFFFFF' : '#FF5AB4'; ctx.beginPath(); ctx.arc(o.x, o.y - 1, r, 0, Math.PI * 2); ctx.fill();
      const g = ctx.createRadialGradient(o.x - 4, o.y - 6, 1, o.x, o.y - 1, r * 0.68);
      g.addColorStop(0, '#FFFFFF'); g.addColorStop(1, hit ? '#FFE0F0' : '#FFB8E0');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(o.x, o.y - 1, r * 0.66, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#C2248A'; ctx.beginPath();
      for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, rr = k % 2 ? r * 0.18 : r * 0.42; ctx.lineTo(o.x + Math.cos(a) * rr, o.y - 1 + Math.sin(a) * rr); }
      ctx.fill();
      return;
    }
    if (o.kind === 'pylon') {
      ctx.fillStyle = 'rgba(30,25,90,.22)'; ctx.beginPath(); ctx.ellipse(o.x + 3, o.y + 22, 20, 7, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = PAL.navy; roundRect(ctx, o.x - 19, o.y + 8, 38, 16, 6); ctx.fill();
      ctx.fillStyle = '#7D8799'; roundRect(ctx, o.x - 16, o.y + 10, 32, 11, 4); ctx.fill();
      ctx.fillStyle = PAL.navy; roundRect(ctx, o.x - 10, o.y - 14, 20, 26, 5); ctx.fill();
      ctx.fillStyle = '#5A5FC0'; roundRect(ctx, o.x - 7, o.y - 12, 14, 22, 4); ctx.fill();
      ctx.strokeStyle = '#FFC83D'; ctx.lineWidth = 2.5;
      for (let k = 0; k < 3; k++) { const yy = o.y - 8 + k * 7; ctx.beginPath(); ctx.moveTo(o.x - 8, yy); ctx.lineTo(o.x + 8, yy + 3); ctx.stroke(); }
      const glow = o.warn ? 0.6 + 0.4 * Math.sin(now * 40) : 0.3 + 0.1 * Math.sin(now * 3);
      ctx.fillStyle = 'rgba(150,170,255,' + glow.toFixed(2) + ')'; ctx.beginPath(); ctx.arc(o.x, o.y - 20, 15, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = PAL.navy; ctx.beginPath(); ctx.arc(o.x, o.y - 20, 9, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = o.warn ? '#FFFFFF' : '#C9D8FF'; ctx.beginPath(); ctx.arc(o.x, o.y - 20, 6.5, 0, Math.PI * 2); ctx.fill();
      if (o.warn) {
        ctx.strokeStyle = 'rgba(160,180,255,.9)'; ctx.lineWidth = 2;
        for (let k = 0; k < 3; k++) { const a = now * 9 + k * 2.1; ctx.beginPath(); ctx.moveTo(o.x, o.y - 20); ctx.lineTo(o.x + Math.cos(a) * 12, o.y - 20 + Math.sin(a) * 12); ctx.lineTo(o.x + Math.cos(a + 0.4) * 22, o.y - 20 + Math.sin(a + 0.4) * 22); ctx.stroke(); }
        ctx.strokeStyle = 'rgba(160,180,255,.55)'; ctx.setLineDash([5, 6]); ctx.beginPath(); ctx.arc(o.x, o.y, 100, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
      }
      return;
    }
    if (o.kind === 'saw') {
      const L0 = Math.max(40, o.bx - o.range), L1 = Math.min(500, o.bx + o.range);
      ctx.fillStyle = PAL.navy; roundRect(ctx, L0 - 6, o.y - 5, L1 - L0 + 12, 10, 5); ctx.fill();
      ctx.fillStyle = '#7D8799'; roundRect(ctx, L0 - 3, o.y - 2.5, L1 - L0 + 6, 5, 3); ctx.fill();
      for (const ex of [L0 - 4, L1 + 4]) { ctx.fillStyle = PAL.navy; ctx.beginPath(); ctx.arc(ex, o.y, 6, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#FFC83D'; ctx.beginPath(); ctx.arc(ex, o.y, 3, 0, Math.PI * 2); ctx.fill(); }
      ctx.fillStyle = 'rgba(30,25,90,.22)'; ctx.beginPath(); ctx.arc(o.x + 3, o.y + 6, o.r + 2, 0, Math.PI * 2); ctx.fill();
      if (drawTrapArt(ctx, st, now, o)) return;
      ctx.save(); ctx.translate(o.x, o.y); ctx.rotate(o.spin || 0);
      const teeth = 12, R0 = o.r + 4, R1 = o.r - 1;
      ctx.fillStyle = PAL.navy; ctx.beginPath();
      for (let k = 0; k < teeth; k++) { const a = k * 2 * Math.PI / teeth; ctx.lineTo(Math.cos(a) * (R0 + 3), Math.sin(a) * (R0 + 3)); ctx.lineTo(Math.cos(a + 0.26) * (R1 + 2), Math.sin(a + 0.26) * (R1 + 2)); }
      ctx.fill();
      ctx.fillStyle = o.flash > 0.2 ? '#FFB0B0' : '#E6E9F2'; ctx.beginPath();
      for (let k = 0; k < teeth; k++) { const a = k * 2 * Math.PI / teeth; ctx.lineTo(Math.cos(a) * R0, Math.sin(a) * R0); ctx.lineTo(Math.cos(a + 0.26) * R1, Math.sin(a + 0.26) * R1); }
      ctx.fill();
      ctx.fillStyle = '#AEB6C6'; ctx.beginPath(); ctx.arc(0, 0, o.r * 0.62, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, o.r * 0.5, -2.4, -1.2); ctx.stroke();
      ctx.restore();
      ctx.fillStyle = PAL.navy; ctx.beginPath(); ctx.arc(o.x, o.y, 6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#FF5A6A'; ctx.beginPath(); ctx.arc(o.x, o.y, 3.5, 0, Math.PI * 2); ctx.fill();
      return;
    }
    const x = o.x - o.w / 2 + sh, y = o.y - o.h / 2;
    ctx.fillStyle = 'rgba(30,25,90,.2)'; roundRect(ctx, x + 3, y + 6, o.w, o.h, 8); ctx.fill();
    // a plain crate: the rendered supply crate (tools/blender/cannon2.py render_crates), stretched to its box;
    // thin ones use the plank. Hits flash it, damage shows as a bar.
    const cimg = o.kind === 'crate' && !o.style && (o.h < 24 ? art('trap/crateslab') : art('trap/crate'));
    if (cimg) {
      const slab = o.h < 24, [pw, ph, bw, bh, fy] = slab ? [90, 30, 80, 16, 0.55] : [76, 48, 64, 32, 0.54];
      const sx = o.w / bw, sy = o.h / bh;
      ctx.save(); ctx.translate(o.x + sh, o.y); ctx.scale(sx, sy);
      ctx.drawImage(cimg, -pw / 2, -ph * fy, pw, ph);
      if (hit) { ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.45; ctx.drawImage(cimg, -pw / 2, -ph * fy, pw, ph); }
      ctx.restore();
      if (o.hp < o.maxHp) {
        ctx.fillStyle = 'rgba(0,0,0,.45)'; roundRect(ctx, x + 4, y + o.h + 2, o.w - 8, 4, 2); ctx.fill();
        ctx.fillStyle = '#FFE16B'; roundRect(ctx, x + 4, y + o.h + 2, (o.w - 8) * Math.max(0, o.hp / o.maxHp), 4, 2); ctx.fill();
      }
      return;
    }
    let c1, c2, edge;
    if (o.kind === 'wall') {
      if (o.style === 'metal') { c1 = '#C9D0DC'; c2 = '#7D8799'; edge = PAL.navy; }
      else if (o.style === 'barrier') { c1 = '#FF8A7A'; c2 = '#C2322A'; edge = PAL.navy; }
      else if (o.style === 'vault') { c1 = '#B8C0CF'; c2 = '#5E687D'; edge = PAL.navy; }
      else { c1 = T.wall; c2 = T.wallDark; edge = PAL.navy; }
    } else if (o.style === 'hedge') { c1 = '#7CD86A'; c2 = '#3E9A3A'; edge = PAL.navy; }
    else if (o.style === 'ice') { c1 = '#F2FCFF'; c2 = '#8CCBEF'; edge = PAL.navy; }
    else if (o.style === 'flesh') { c1 = '#FF8FB0'; c2 = '#C2305A'; edge = PAL.navy; }
    else { c1 = '#F7C98A'; c2 = '#C98A3E'; edge = '#6B4214'; }
    ctx.fillStyle = edge; roundRect(ctx, x - 3, y - 3, o.w + 6, o.h + 6, 10); ctx.fill();
    const g = ctx.createLinearGradient(0, y, 0, y + o.h);
    g.addColorStop(0, hit ? '#FFFFFF' : c1); g.addColorStop(1, c2);
    ctx.fillStyle = g; roundRect(ctx, x, y, o.w, o.h, 8); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.3)'; roundRect(ctx, x + 4, y + 3, o.w - 8, 5, 3); ctx.fill();
    if (o.kind === 'crate' && !o.style) {
      ctx.strokeStyle = edge; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(x + 4, y + 4); ctx.lineTo(x + o.w - 4, y + o.h - 4); ctx.moveTo(x + o.w - 4, y + 4); ctx.lineTo(x + 4, y + o.h - 4); ctx.stroke();
    }
    if (o.style === 'hedge') for (let k = 0; k < 4; k++) { ctx.fillStyle = '#9BE87F'; ctx.beginPath(); ctx.arc(x + 10 + k * (o.w - 20) / 3, y + 2, 8, Math.PI, 0); ctx.fill(); }
    if (o.style === 'metal' || o.style === 'barrier') for (const rx of [x + 7, x + o.w - 7]) { ctx.fillStyle = PAL.navy; ctx.beginPath(); ctx.arc(rx, o.y, 3, 0, Math.PI * 2); ctx.fill(); }
    if (o.style === 'barrier') {
      ctx.save(); roundRect(ctx, x + 14, y + 4, o.w - 28, o.h - 8, 4); ctx.clip();
      ctx.fillStyle = 'rgba(29,33,71,.55)'; for (let sx = x - o.h + ((now * 30) % 16); sx < x + o.w; sx += 16) { ctx.beginPath(); ctx.moveTo(sx, y + o.h); ctx.lineTo(sx + 8, y + o.h); ctx.lineTo(sx + 8 + o.h, y); ctx.lineTo(sx + o.h, y); ctx.fill(); }
      ctx.restore();
    }
    if (o.style === 'ice') { ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x + 8, y + o.h - 10); ctx.lineTo(x + 16, y + 10); ctx.moveTo(x + o.w - 12, y + o.h - 8); ctx.lineTo(x + o.w - 18, y + 14); ctx.stroke(); }
    if (o.style === 'flesh') { ctx.strokeStyle = 'rgba(120,0,40,.5)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x + 6, o.y); ctx.quadraticCurveTo(o.x, o.y - 10 + Math.sin(now * 3) * 4, x + o.w - 6, o.y + 4); ctx.stroke(); }
    if (o.kind === 'crate' && o.hp < o.maxHp) {
      ctx.fillStyle = 'rgba(0,0,0,.35)'; roundRect(ctx, x + 4, y + o.h - 7, o.w - 8, 4, 2); ctx.fill();
      ctx.fillStyle = '#FFE16B'; roundRect(ctx, x + 4, y + o.h - 7, (o.w - 8) * Math.max(0, o.hp / o.maxHp), 4, 2); ctx.fill();
    }
  }


// ---------- quality ----------
// LOW: fewer particles, no ambient weather, cheaper shadows. Set from main.js.
export const QUALITY = { low: false, res: 1, batch: 120 };
let frameRT = 0;

// ---------- effects ----------
// ---------- room banner, drawn in the canvas ----------
// The text (with outline and shadow) is rendered once into three small images; the entrance animation
// only scales and fades them. The old HTML banner re-rendered big blurred text every frame on tablets.
let bannerState = null;
const KICK_COL = { '': '#1D2147', battle: '#1D2147', elite: '#B8322A', boss: '#6C4FD6', puzzle: '#1D2147' };
function textImage(text, fs, opts = {}) {
  const k = Math.max(1, Math.min(2, QUALITY.k || 2)), padX = 24, padY = 18;
  const c = document.createElement('canvas'), g = c.getContext('2d');
  g.font = `${fs}px Lilita, sans-serif`;
  const w = Math.ceil(g.measureText(text).width + padX * 2 + (opts.pill ? 36 : 0)), h = Math.ceil(fs * 1.3 + padY * 2);
  c.width = Math.ceil(w * k); c.height = Math.ceil(h * k); c.w = w; c.h = h;
  g.scale(k, k); g.font = `${fs}px Lilita, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  const cx = w / 2, cy = h / 2;
  if (opts.pill) { g.fillStyle = opts.pill; roundRect(g, padX - 4, cy - fs * 0.85, w - padX * 2 + 8, fs * 1.7, 14); g.fill(); g.fillStyle = '#fff'; g.fillText(text, cx, cy + 1); return c; }
  if (opts.shadow) { g.fillStyle = 'rgba(0,0,0,.3)'; g.filter = 'blur(8px)'; g.fillText(text, cx, cy + 12); g.filter = 'none'; }
  g.strokeStyle = PAL.navy; g.lineWidth = opts.stroke || 6;
  if (opts.drop) { g.fillStyle = PAL.navy; g.strokeText(text, cx, cy + opts.drop); g.fillText(text, cx, cy + opts.drop); }
  g.strokeText(text, cx, cy); g.fillStyle = opts.color || '#fff'; g.fillText(text, cx, cy);
  return c;
}
export function showBanner(kicker, title, sub, type, ms, win) {
  bannerState = {
    t0: performance.now() / 1000, ms: ms / 1000,
    kick: kicker ? textImage(kicker, 18, { pill: KICK_COL[type || ''] || KICK_COL[''] }) : null,
    title: title ? textImage(title, title.length > 14 ? 46 : 62, { color: win ? '#FFC83D' : '#fff', stroke: 6, drop: 6, shadow: true }) : null,
    sub: sub ? textImage(sub, 20, { stroke: 4, drop: 2 }) : null,
  };
}
// drop the banner at once (a menu screen opening over the field)
export function clearBanner() { bannerState = null; }
// The combo meter: a big ×N that kicks on every hit and heats up as the chain grows (st.combo in sim.js:
// hits less than 1.2 s apart). Built from the digit sheet, so it costs no text rendering during play.
let comboLab = null;
function drawCombo(ctx, st) {
  drawFever(ctx, st);
  const win = 1.2 + (st.run.stats.comboKeep || 0);
  if (!st || !st.combo || st.combo < 5 || st.t - (st.comboT || -9) > win) return;
  const age = st.t - st.comboT, kick = 1 + 0.28 * Math.max(0, 1 - age * 9), fade = Math.min(1, (win - age) * 4);
  const n = st.combo, heat = n >= 100 ? 3 : n >= 50 ? 2 : n >= 20 ? 1 : 0;
  const x = W - 74, y = FORT_Y + 64;
  ctx.save(); ctx.globalAlpha = fade;
  const glowC = ['rgba(255,225,107,', 'rgba(255,154,61,', 'rgba(255,122,217,', 'rgba(255,70,90,'][heat];
  ctx.fillStyle = glowC + (0.25 + 0.1 * heat) + ')'; ctx.beginPath(); ctx.arc(x, y, 34 + 6 * heat * (kick - 1) * 4, 0, Math.PI * 2); ctx.fill();
  ctx.translate(x, y); ctx.scale(kick * (1 + 0.06 * heat), kick * (1 + 0.06 * heat)); ctx.rotate(Math.sin(st.t * 30) * 0.03 * heat);
  drawLabel(ctx, '×' + n, 34, 0, 0);
  const lab = comboLab || (comboLab = textImage('COMBO', 15, { stroke: 4 })); ctx.drawImage(lab, -lab.w / 2, 18, lab.w, lab.h);
  ctx.restore();
}
// The Fever meter (sim.js comboHit): a slim bar under the combo counter that fills while a chain runs; in Fever,
// a hot pulsing frame round the field and the bar counting down.
let feverLab = null, feverTag = null;
function drawFever(ctx, st) {
  const on = st.t < (st.feverUntil || 0), f = on ? (st.feverUntil - st.t) / (5 * (1 + (st.run.stats.feverLen || 0))) : st.fever || 0;
  if (on) {
    const p = 0.5 + 0.5 * Math.sin(st.t * 14), x0 = LANE_L, x1 = LANE_R, y0 = topY(st), y1 = DANGER_Y + 30;
    ctx.save();
    for (const [a, w] of [[0.18 + 0.12 * p, 18], [0.5 + 0.3 * p, 5]]) {
      ctx.strokeStyle = `rgba(255,${Math.round(90 + 60 * p)},170,${a.toFixed(2)})`; ctx.lineWidth = w;
      ctx.strokeRect(x0 + w / 2, y0 + w / 2, x1 - x0 - w, y1 - y0 - w);
    }
    const lab = feverLab || (feverLab = textImage('FEVER!', 30, { stroke: 6, drop: 4 }));
    const k = 1 + 0.08 * p;
    ctx.translate(W / 2, FORT_Y + 40); ctx.scale(k, k); ctx.rotate(Math.sin(st.t * 9) * 0.04);
    ctx.drawImage(lab, -lab.w / 2, -lab.h / 2, lab.w, lab.h);
    ctx.restore();
  }
  if (f <= 0.01) return;
  const w = 120, h = 9, x = W - 74 - w / 2, y = FORT_Y + 118;
  ctx.save();
  ctx.fillStyle = 'rgba(20,16,50,.55)'; roundRect(ctx, x - 2, y - 2, w + 4, h + 4, 6); ctx.fill();
  const fl = feverTag || (feverTag = textImage('FEVER', 12, { stroke: 3 }));
  ctx.drawImage(fl, x + w / 2 - fl.w / 2, y + h + 3, fl.w, fl.h);
  const g = ctx.createLinearGradient(x, 0, x + w, 0); g.addColorStop(0, '#FFC83D'); g.addColorStop(1, on ? '#FF4FA8' : '#FF7A2E');
  ctx.fillStyle = g; roundRect(ctx, x, y, Math.max(h, w * Math.min(1, f)), h, 4.5); ctx.fill();
  if (!on && f > 0.8) { ctx.globalAlpha = 0.5 + 0.5 * Math.sin(st.t * 20); ctx.strokeStyle = '#FFF'; ctx.lineWidth = 2; roundRect(ctx, x - 2, y - 2, w + 4, h + 4, 6); ctx.stroke(); }
  ctx.restore();
}
export function drawBanner(ctx) {
  const b = bannerState;
  if (!b) return;
  const t = performance.now() / 1000 - b.t0;
  const out = t > b.ms ? Math.min(1, (t - b.ms) / 0.35) : 0;
  if (out >= 1) { bannerState = null; return; }
  const fade = 1 - out, top = 330 + VIEW.top;
  const draw = (img, y, a, sc) => { if (!img || a <= 0) return; ctx.globalAlpha = a * fade; const w = img.w * sc, h = img.h * sc; ctx.drawImage(img, W / 2 - w / 2, y - h / 2, w, h); };
  const ka = Math.min(1, t / 0.4);
  draw(b.kick, top + 22 + (1 - easeOut(ka)) * 16, ka, 1);
  const ta = Math.min(1, t / 0.6);
  draw(b.title, top + 86, Math.min(1, ta * 2), 2.2 - 1.2 * easeOutBack(ta));
  const sa = Math.max(0, Math.min(1, (t - 0.15) / 0.5));
  draw(b.sub, top + 150 + (1 - easeOut(sa)) * 16, sa, 1);
  ctx.globalAlpha = 1;
}

export class FX {
  constructor() { this.parts = []; this.rings = []; this.zaps = []; this.texts = []; this.shake = 0; this.flash = 0; this.vignette = 0; this.slow = 1; this.slowT = 0; this.confetti = []; }
  burst(x, y, color, n, speed = 140, size = 4, life = 0.5, grav = 0) {
    if (QUALITY.low) { n = Math.ceil(n / 3); if (this.parts.length > 220) return; }
    else if (this.parts.length > 900) n = Math.min(n, 2);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = speed * (0.3 + Math.random() * 0.7);
      this.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life, max: life, size: size * (0.6 + Math.random() * 0.6), color, grav });
    }
  }
  ring(x, y, r, color, life = 0.35, width = 5) { if (QUALITY.low && this.rings.length > 24) return; this.rings.push({ x, y, r, color, life, max: life, width }); }
  // no floating text during play (field clears, damage numbers, earthquakes...): the game keeps it simple
  text() {}
  zap(pts, red = false) { this.zaps.push({ pts: jag(pts), life: red ? 0.35 : 0.22, max: red ? 0.35 : 0.22, red }); }
  addShake(v) { this.shake = Math.min(18, this.shake + v); }
  // block debris: little tumbling chunks in the block's own colours
  chunks(x, y, c1, c2, n) {
    if (QUALITY.low) n = Math.ceil(n / 2);
    if (this.confetti.length > 260) n = Math.min(n, 2);
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.6, sp = 120 + Math.random() * 220;
      this.confetti.push({ x: x + (Math.random() - 0.5) * 20, y: y + (Math.random() - 0.5) * 20, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 16, c: i % 3 ? c1 : c2, life: 0.55 + Math.random() * 0.3, w: 5 + Math.random() * 5, h: 4 + Math.random() * 4 });
    }
  }
  confettiBurst() {}   // no confetti (the user asked to drop it); the old burst is kept below, unused
  confettiBurstOld() {
    const cols = ['#35E0B8', '#FFC83D', '#FF6A4D', '#7FA8FF', '#FF7ACF', '#FFFFFF'];
    for (let i = 0; i < 140; i++) this.confetti.push({ x: W / 2 + (Math.random() - 0.5) * 120, y: 260, vx: (Math.random() - 0.5) * 700, vy: -300 - Math.random() * 500, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 14, c: cols[i % cols.length], life: 2.6 + Math.random() });
  }
  update(dt) {
    for (const p of this.parts) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 1 - 3 * dt; p.vy = p.vy * (1 - 3 * dt) + p.grav * dt; }
    this.parts = this.parts.filter((p) => p.life > 0);
    for (const r of this.rings) r.life -= dt;
    this.rings = this.rings.filter((r) => r.life > 0);
    for (const z of this.zaps) z.life -= dt;
    this.zaps = this.zaps.filter((z) => z.life > 0);
    for (const t of this.texts) { t.life -= dt; t.y -= 40 * dt; }
    this.texts = this.texts.filter((t) => t.life > 0);
    for (const c of this.confetti) { c.life -= dt; c.vy += 900 * dt; c.vx *= 1 - 1.5 * dt; c.vy *= 1 - 1.2 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.rot += c.vr * dt; }
    this.confetti = this.confetti.filter((c) => c.life > 0 && c.y < H + 20);
    this.shake = Math.max(0, this.shake - dt * 40);
    this.flash = Math.max(0, this.flash - dt * 3);
    this.vignette = Math.max(0, this.vignette - dt * 1.6);
  }
}

function jag(pts) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [x1, y1] = pts[i], [x2, y2] = pts[i + 1];
    const seg = 5;
    for (let k = 0; k < seg; k++) {
      const t = k / seg;
      const off = k === 0 ? 0 : (Math.random() - 0.5) * 18;
      out.push([x1 + (x2 - x1) * t + off, y1 + (y2 - y1) * t + off * 0.6]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

function drawDanger(ctx, st, now) {
  let low = 0;
  for (const e of st.enemies) if (e.block && !e.dead && !e.orbit) low = Math.max(low, e.y + e.r);
  const gap = DANGER_Y - low, near = gap < 50 ? 1 - Math.max(0, gap) / 50 : 0;
  const a = 0.35 + near * (0.4 + 0.25 * Math.sin(now * 8));
  ctx.strokeStyle = `rgba(255,70,90,${a})`; ctx.lineWidth = 3; ctx.setLineDash([12, 9]);
  ctx.beginPath(); ctx.moveTo(LANE_L, DANGER_Y); ctx.lineTo(LANE_R, DANGER_Y); ctx.stroke(); ctx.setLineDash([]);
  if (near > 0) { ctx.fillStyle = `rgba(255,70,90,${near * 0.12})`; ctx.fillRect(LANE_L, DANGER_Y - 40, LANE_R - LANE_L, 40); }
}

// ---------- main draw ----------
// Bands above and below the room on screens taller than 9:16 (set by main.js layout()).
export const VIEW = { top: 0, bot: 0 };
const CEIL_TOP = CEIL_Y - 60;   // top edge of the ceiling art in block rooms
const NO_VIEW = { top: 0, bot: 0 };
let view = NO_VIEW;
export function draw(ctx, st, fx, now, v) {
  view = v || NO_VIEW;
  if (view.top || view.bot) {
    ctx.save(); ctx.translate(0, view.top);
    drawRoom(ctx, st, fx, now);
    ctx.restore();
  } else drawRoom(ctx, st, fx, now);
}
function drawRoom(ctx, st, fx, now) {
  const s = st.run.stats;
  ctx.save();
  if (fx.shake > 0) ctx.translate((Math.random() - 0.5) * fx.shake, (Math.random() - 0.5) * fx.shake);
  const T = THEMES[st.def.theme % THEMES.length];
  ctx.drawImage(background(st.def.theme % THEMES.length), 0, 0, W, H);
  padTheme = (THEMES[st.def.theme % THEMES.length] || THEMES[0]).key;
  loadTheme(padTheme);   // this floor's boss versions and scenery strips (assets.js)
  if (now && art('bg/' + padTheme)) arenaLights(ctx, padTheme, artLights('bg/' + padTheme), now);
  if (now) drawFloorLife(ctx, padTheme, now, QUALITY.low);
  // the scenery bands: above the ceiling in block rooms (and above the stage on tall screens), below the stage
  const ceilinged = st.noFort;
  if (now && (view.top || view.bot || ceilinged)) drawBands(ctx, padTheme, now, -view.top, ceilinged ? CEIL_TOP : 0, H, H + view.bot, QUALITY.low);
  // a boss stands inside the arena: a back wall in the floor's colours fills the space behind it
  if (isMachine(st)) drawBossBackdrop(ctx, st);
  drawObstacles(ctx, st, now);
  if (st.zones && st.zones.length) drawZones(ctx, st, now);
  if (st.creep) drawDanger(ctx, st, now);
  if (s.iceLine) drawIceLine(ctx, now);
  drawColumns(ctx, st, now);

  drawWaves(ctx, st);
  drawGates(ctx, st, s, now);
  if (isMachine(st)) drawCeiling(ctx, st, now);
  if (!st.noFort) drawFort(ctx, st, now); else drawCeiling(ctx, st, now);
  drawYard(ctx);   // under the arena walls: a funnel or bowl covers its outer end
  drawArena(ctx, st);
  drawShield(ctx, st, now);
  drawPickups(ctx, st, now);

  // shadows
  ctx.fillStyle = 'rgba(30,25,90,.18)';
  if (!QUALITY.low) {
    ctx.beginPath();
    for (const u of st.enemies) { if (u.block) continue; ctx.moveTo(u.x + u.r * 0.9, u.y + u.r * 0.95); ctx.ellipse(u.x, u.y + u.r * 0.95, u.r * 0.9, u.r * 0.35, 0, 0, Math.PI * 2); }
    for (const u of st.players) { ctx.moveTo(u.x + u.r * 0.9, u.y + u.r * 0.95); ctx.ellipse(u.x, u.y + u.r * 0.95, u.r * 0.9, u.r * 0.35, 0, 0, Math.PI * 2); }
    ctx.fill();
  }

  frameRT = performance.now() / 1000;
  for (const u of st.enemies) drawUnit(ctx, u, st.t);
  if (trail) drawTrails(ctx, st.players, now);
  drawEvoRings(ctx, st.players, now);
  if (st.players.length >= QUALITY.batch) drawBallsBatched(ctx, st.players, st.t);
  else for (const u of st.players) drawUnit(ctx, u, st.t);

  drawActives(ctx, st, now);
  if (st.bolts && st.bolts.length) drawBolts(ctx, st, now);
  if (st.machine && (st.machine.def.heat || st.machine.def.overfill)) drawHeat(ctx, st);
  drawCannon(ctx, st, now);
  if (isMachine(st) && !st.result) drawMachineCard(ctx, st, now);
  if (st.t < st.twinUntil) { ctx.save(); ctx.globalAlpha = 0.6; const cx = st.cannon.x; st.cannon.x = st.turnMode ? cx + Math.cos(st.cannon.ang || 0) * 44 : W - cx; drawCannon(ctx, st, now); st.cannon.x = cx; ctx.restore(); }
  drawFx(ctx, fx);
  if (!st.puzzle && !st.result && !st.demo) { drawCombo(ctx, st); drawXpBar(ctx, st); }
  drawCallouts(ctx);
  drawCrits(ctx);
  runWarm(2);
  if (now) ambient(ctx, T, now);
  if (((st.def.curses && st.def.curses.includes('darkness')) || st.t < (st.darkUntil || 0)) && !st.puzzle) drawDarkness(ctx, st);
  // (no hit-combo counter: no text during play)
  ctx.restore();

  // full-screen overlays
  if (fx.vignette > 0) {
    const v = ctx.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.75);
    v.addColorStop(0, 'rgba(255,40,60,0)'); v.addColorStop(1, `rgba(255,40,60,${0.55 * fx.vignette})`);
    ctx.fillStyle = v; ctx.fillRect(0, -view.top, W, H + view.top + view.bot);
  }
  if (fx.flash > 0) { ctx.fillStyle = `rgba(255,255,255,${fx.flash * 0.7})`; ctx.fillRect(0, -view.top, W, H + view.top + view.bot); }
  if (st.t < (st.transformUntil || 0)) {
    const k = Math.min(1, (st.transformUntil - st.t) / 2.4);
    ctx.fillStyle = `rgba(40,10,80,${0.35 * k})`; ctx.fillRect(0, -view.top, W, H + view.top + view.bot);
    ctx.font = '30px Lilita, sans-serif'; ctx.textAlign = 'center'; ctx.lineWidth = 6; ctx.strokeStyle = PAL.navy;
    const y = CANNON_Y - 120;
    ctx.strokeText('THE BOSS TRANSFORMS…', W / 2, y); ctx.fillStyle = '#C9A8FF'; ctx.fillText('THE BOSS TRANSFORMS…', W / 2, y);
  }
  if (st.warn) {
    const a = 0.25 + 0.25 * Math.sin(now * 22);
    ctx.fillStyle = `rgba(255,60,60,${a})`; ctx.fillRect(LANE_L, FORT_Y, LANE_R - LANE_L, 14);
    if (st.nextGap !== undefined) {
      // show where the safe gap will be, all the way down the lane
      const gw = st.def.floor <= 2 ? 140 : 110;
      ctx.fillStyle = 'rgba(124,255,208,.16)'; ctx.fillRect(st.nextGap - gw / 2, FORT_Y, gw, CANNON_Y - FORT_Y);
      ctx.font = '18px Lilita, sans-serif'; ctx.textAlign = 'center'; ctx.lineWidth = 4; ctx.strokeStyle = PAL.navy;
      ctx.strokeText('SAFE', st.nextGap, FORT_Y + 40); ctx.fillStyle = '#7CFFD0'; ctx.fillText('SAFE', st.nextGap, FORT_Y + 40);
    }
  }
}

// Blocks: a rounded square per kind, tinted by the floor theme, with the HP number.
const BLOCK_COL = {
  stone: ['#8E97C8', '#5E6698'], coin: ['#FFD84D', '#C28A00'], key: ['#FFB84D', '#B86E00'],
  explosive: ['#FF6B4A', '#B8321C'], magma: ['#FF8A3A', '#8E2A12'], ice: ['#BFF0FF', '#5FB6DD'],
  armor: ['#B8C0D0', '#5B6478'], shift: ['#F06AE6', '#A0209A'], charged: ['#9AA8FF', '#3A46C8'], turret: ['#E07A5A', '#6A2E3A'],
  regrow: ['#7FE39A', '#2E9A50'], shielded: ['#7FD0FF', '#2C6FB0'], splitter: ['#FF9AD5', '#B8458A'],
  heart: ['#FF4F7A', '#A01840'], absorber: ['#3A2A5A', '#120A24'],
  gk_plate: ['#B07A44', '#6A4024'], gk_launcher: ['#A3ACBE', '#5E6888'], gk_ram: ['#A3ACBE', '#5E6888'],   // boss parts
  bm_jaw_l: ['#3E9A6E', '#1E4F3C'], bm_jaw_r: ['#3E9A6E', '#1E4F3C'], bm_egg: ['#FFE6B0', '#C8843A'], tw_kessa: ['#E2483D', '#8A2018'], tw_vex: ['#3D7BE2', '#183A8A'], wd_blade: ['#D8DEE8', '#5E5568'], py_valve: ['#C8423A', '#5A3428'], fk_ice: ['#CFF4FF', '#6FB2D6'], fk_claw: ['#5E8EC2', '#2E3E64'], si_rod: ['#FFD24D', '#3E407A'], ny_wisp: ['#E6D6FF', '#5A3F8A'], co_fist: ['#8A8478', '#4A463E'], sg_piston: ['#D8A44A', '#4A5262'], hv_sac: ['#FFD0E0', '#8A2A58'], ht_pump: ['#D8A44A', '#8A1028'],
};
const BLOCK_GLYPH = { coin: '$', key: 'K', explosive: '!', heart: '♥', absorber: '●' };
// the static part of a block (shadow, body, cracks, armour) is drawn once per look and reused
const blockBodies = new Map();
// Looks a block will need soon (other damage stages, the hit flash), drawn a few at a time in spare frame time
// instead of in the frame where the block first gets hit.
const warmQ = [];
function queueWarm(u) {
  for (const hp of [1, 0.5, 0.2]) for (const hit of [false, true]) warmQ.push([{ block: u.block, r: u.r, hp, maxHp: 1, regen: u.regen, shape: u.shape, rot: u.rot }, hit]);
}
function runWarm(budgetMs) {
  const t0 = performance.now();
  while (warmQ.length && performance.now() - t0 < budgetMs) { const [v, hit] = warmQ.shift(); blockBody(v, hit); }
  if (warmQ.length > 600) warmQ.length = 0;   // something went wrong: don't let it grow forever
}
function blockBody(u, hit) {
  const ratio = u.hp / u.maxHp, crack = ratio < 0.33 ? 2 : ratio < 0.66 ? 1 : 0;
  const key = `${u.block}|${u.r}|${hit ? 1 : 0}|${crack}|${u.regen ? 1 : 0}|${u.shape || 'square'}|${u.rot || 0}`;
  let c = blockBodies.get(key);
  if (c) return c;
  // full: drop the oldest looks only (a Map keeps insertion order), never the whole cache at once
  if (blockBodies.size > 320) { let n = 60; for (const k of blockBodies.keys()) { blockBodies.delete(k); if (--n <= 0) break; } }
  const tile = ASSET_OPTS.pixel && art('block/' + u.block);
  if (tile) { c = pixelBlock(u, tile, hit, crack); blockBodies.set(key, c); return c; }
  const rendered = art(renderedBlockKey(u));
  if (rendered) { c = renderedBlock(u, rendered, hit, crack); blockBodies.set(key, c); return c; }
  const [c1, c2] = BLOCK_COL[u.block] || BLOCK_COL.stone;
  const pad = u.shape === 'circle' || (u.shape === 'square' && !u.rot) ? 7 : 12, s = u.r * 2, k = 2.2;
  c = document.createElement('canvas');
  c.width = Math.ceil((s + pad * 2 + 4) * k); c.height = Math.ceil((s + pad * 2 + 8) * k); c.pad = pad; c.w = c.width / k; c.h = c.height / k;
  const g = c.getContext('2d'); g.scale(k, k);
  drawBlockArt(g, u.block, pad, pad, s, c1, c2, hit, crack, u.regen, u.shape || 'square', u.rot || 0);
  blockBodies.set(key, c);
  return c;
}
// One block, drawn once per look: soft shadow, outline, a darker base for depth, a lit top face,
// then the material (stone grain, ice facets, magma veins, steel rivets ...) and damage cracks.
// the outline of a block shape, centred in the box (x, y, s); grow > 0 makes it larger
function shapePath(g, shape, x, y, s, grow = 0, dy = 0, rot = 0) {
  const cx = x + s / 2, cy = y + s / 2 + dy, r = s / 2 + grow;
  g.beginPath();
  if (shape === 'circle') { g.arc(cx, cy, r, 0, Math.PI * 2); return; }
  if (shape === 'square' && !rot) { roundRect(g, cx - r, cy - r, r * 2, r * 2, Math.max(5, r * 0.44)); return; }
  // rounded corners: move to each corner a little way along its edges; grow pushes each corner outward
  const pts = shapeVerts(shape, rot, s / 2).map(([px, py]) => { const d = Math.hypot(px, py) || 1; return [cx + px * (1 + grow * 1.3 / d), cy + py * (1 + grow * 1.3 / d)]; });
  const k = 0.18;
  for (let i = 0; i < pts.length; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length], [px, py] = pts[(i + pts.length - 1) % pts.length];
    const sx = ax + (px - ax) * k, sy = ay + (py - ay) * k, ex = ax + (bx - ax) * k, ey = ay + (by - ay) * k;
    if (i === 0) g.moveTo(sx, sy); else g.lineTo(sx, sy);
    g.quadraticCurveTo(ax, ay, ex, ey);
  }
  g.closePath();
}
// ---------- rendered (3D) blocks ----------
// A pre-rendered block per material, shape and turn: block/stone@square-0, block/stone@tri-30, block/stone@circle.
// The image covers a square box RENDER_BOX times the block's width, centred on the block, shadow included.
// A shape repeats every SHAPE_PERIOD degrees (squares 90, triangles 120, hexagons 60 ...), so only those turns are needed.
export const RENDER_BOX = 2.0;
function renderedBlockKey(u) {
  const shape = u.shape || 'square';
  // a boss part has a version for each floor it fights on: block/<kind>.<theme>@...
  const kind = u.part && padTheme && art(`block/${u.block}.${padTheme}@${shape === 'circle' ? 'circle' : shape + '-0'}`) ? `${u.block}.${padTheme}` : u.block;
  if (shape === 'circle') return `block/${kind}@circle`;
  const per = SHAPE_PERIOD[shape] || 90, rot = (((u.rot || 0) % per) + per) % per;
  return `block/${kind}@${shape}-${+rot.toFixed(1)}`;
}
function renderedBlock(u, img, hit, crack) {
  const box = u.r * 2 * RENDER_BOX, k = 2.2, c = document.createElement('canvas');
  c.width = c.height = Math.ceil(box * k); c.w = c.h = box; c.pad = box / 2 - u.r;
  const g = c.getContext('2d'); g.scale(k, k);
  g.drawImage(blockOutline(img, box, k), 0, 0, box, box);
  g.drawImage(img, 0, 0, box, box);
  const shape = u.shape || 'square', rot = u.rot || 0, x = c.pad, y = c.pad, s = u.r * 2;
  // the kind's marks (coin stars, key, hazard stripes, lava cracks ...) on the top face, so kinds stay readable
  if (!hit && u.block !== 'stone') {
    const [c1, c2] = BLOCK_COL[u.block] || BLOCK_COL.stone;
    g.save(); shapePath(g, shape, x, y, s, -1, 0, rot); g.clip(); blockMaterial(g, u.block, x, y + 2, s, c1, c2, true); g.restore();
  }
  if (crack) {
    g.save(); shapePath(g, shape, x, y, s, -1, -2, rot); g.clip();
    g.strokeStyle = 'rgba(20,16,50,.55)'; g.lineWidth = 2; g.lineJoin = 'round'; g.beginPath();
    g.moveTo(x + s * 0.3, y); g.lineTo(x + s * 0.45, y + s * 0.38); g.lineTo(x + s * 0.33, y + s * 0.66);
    if (crack >= 2) { g.moveTo(x + s, y + s * 0.42); g.lineTo(x + s * 0.64, y + s * 0.52); g.lineTo(x + s * 0.72, y + s * 0.9); }
    g.stroke(); g.restore();
  }
  if (hit) { g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(255,255,255,.75)'; g.fillRect(0, 0, box, box); g.globalCompositeOperation = 'source-over'; }
  if (u.regen || u.block === 'regrow') { g.fillStyle = '#7CF29A'; g.strokeStyle = PAL.navy; g.lineWidth = 2; g.beginPath(); g.arc(x + s - 5, y + 6, 5, 0, Math.PI * 2); g.fill(); g.stroke(); g.fillStyle = PAL.navy; g.fillRect(x + s - 7.5, y + 5.2, 5, 1.6); g.fillRect(x + s - 5.8, y + 3.5, 1.6, 5); }
  return c;
}

// A dark rim around a rendered block's solid part (not its soft shadow), so blocks stand off any floor.
const outlines = new Map();
function blockOutline(img, box, k) {
  const id = img.src + '|' + box.toFixed(1) + '|' + k;
  let o = outlines.get(id);
  if (o) return o;
  const n = Math.ceil(box * k), sil = document.createElement('canvas'); sil.width = sil.height = n;
  // a CPU-backed canvas: on a GPU canvas every getImageData waits for a read-back (tens of ms on a tablet)
  const sg = sil.getContext('2d', { willReadFrequently: true }); sg.drawImage(img, 0, 0, n, n);
  const d = sg.getImageData(0, 0, n, n), px = d.data;
  for (let i = 0; i < px.length; i += 4) { const on = px[i + 3] > 170; px[i] = 22; px[i + 1] = 18; px[i + 2] = 56; px[i + 3] = on ? 255 : 0; }
  sg.putImageData(d, 0, 0);
  o = document.createElement('canvas'); o.width = o.height = n;
  const og = o.getContext('2d'), r = 1.4 * k;
  og.globalAlpha = 0.8;
  for (let a = 0; a < 8; a++) og.drawImage(sil, Math.cos(a * Math.PI / 4) * r, Math.sin(a * Math.PI / 4) * r);
  outlines.set(id, o);
  return o;
}

// ---------- pixel blocks ----------
// In pixel mode a block is built at art resolution (1 pixel = PX game units): the material tile is cut to
// the exact shape pixel by pixel, then gets a 1-pixel outline, a bevel (light top, dark bottom), a drop
// shadow and pixel cracks. One tile per material covers every shape and rotation.
const PX = 2, UP = 5;   // game units per art pixel; cache pixels per art pixel
const tilePixels = new Map();
function imagePixels(img) {
  let d = tilePixels.get(img);
  if (!d) {
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
    d = g.getImageData(0, 0, c.width, c.height); tilePixels.set(img, d);
  }
  return d;
}
function pixelBlock(u, tileImg, hit, crack) {
  const dmg = crack ? art(`block/${u.block}-${crack}`) : null;
  const tile = imagePixels(dmg || tileImg);
  const n = Math.max(6, Math.round(u.r * 2 / PX)), R = n / 2;
  const shape = u.shape || 'square', rot = u.rot || 0;
  const E = Math.ceil(R * (shape === 'circle' ? 1 : 1.45)) + 2;          // half-size of the canvas, in art pixels
  const cw = E * 2, ch = E * 2 + 2, ox = E - R, oy = E - R;                // block box starts at (ox, oy)
  const verts = shape === 'circle' ? null : shapeVerts(shape, rot, R);
  const inside = (x, y) => {
    const px = x + 0.5 - E, py = y + 0.5 - E;
    if (!verts) return px * px + py * py <= R * R + 0.3;
    let c = false;
    for (let i = 0, j = verts.length - 1; i < verts.length; j = i++) {
      const [xi, yi] = verts[i], [xj, yj] = verts[j];
      if ((yi > py) !== (yj > py) && px < (xj - xi) * (py - yi) / (yj - yi) + xi) c = !c;
    }
    return c;
  };
  const mask = new Uint8Array(cw * ch);
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) mask[y * cw + x] = inside(x, y) ? 1 : 0;
  // square blocks lose their corner pixels, a classic pixel-art rounding
  if (shape === 'square' && !rot) for (const [x, y] of [[ox, oy], [ox + n - 1, oy], [ox, oy + n - 1], [ox + n - 1, oy + n - 1]]) mask[y * cw + x] = 0;
  const m = (x, y) => x >= 0 && y >= 0 && x < cw && y < ch && mask[y * cw + x] === 1;
  const img = new ImageData(cw, ch), d = img.data;
  const put = (x, y, r, g, b, a = 255) => { const i = (y * cw + x) * 4; d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = a; };
  const NAVY = [29, 33, 71];
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    if (m(x, y)) {
      if (hit) { put(x, y, 255, 255, 255); continue; }
      const tx = ((Math.floor((x - ox) * tile.width / n) % tile.width) + tile.width) % tile.width;
      const ty = ((Math.floor((y - oy) * tile.height / n) % tile.height) + tile.height) % tile.height;
      const ti = (ty * tile.width + tx) * 4;
      let r = tile.data[ti], g = tile.data[ti + 1], b = tile.data[ti + 2];
      const f = !m(x, y - 1) ? 0.3 : !m(x - 1, y) ? 0.12 : !m(x, y + 1) ? -0.28 : !m(x + 1, y) ? -0.12 : 0;
      if (f > 0) { r += (255 - r) * f; g += (255 - g) * f; b += (255 - b) * f; } else if (f < 0) { r *= 1 + f; g *= 1 + f; b *= 1 + f; }
      put(x, y, r, g, b);
    } else if (m(x - 1, y) || m(x + 1, y) || m(x, y - 1) || m(x, y + 1)) put(x, y, ...NAVY);
    else if (m(x, y - 2) || m(x - 1, y - 2) || m(x + 1, y - 2)) put(x, y, 20, 16, 50, 70);   // drop shadow
  }
  // cracks: dark pixel lines across the block, only where it is solid
  if (crack && !dmg && !hit) {
    const line = (x0, y0, x1, y1) => {
      const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
      for (let s = 0; s <= steps; s++) { const x = Math.round(x0 + (x1 - x0) * s / steps), y = Math.round(y0 + (y1 - y0) * s / steps); if (m(x, y) && m(x, y - 1)) put(x, y, ...NAVY); }
    };
    const P = (fx, fy) => [Math.round(ox + fx * n), Math.round(oy + fy * n)];
    line(...P(0.3, 0.05), ...P(0.45, 0.42)); line(...P(0.45, 0.42), ...P(0.33, 0.72));
    if (crack >= 2) { line(...P(0.95, 0.5), ...P(0.62, 0.58)); line(...P(0.62, 0.58), ...P(0.72, 0.95)); }
  }
  // regrow badge: a green pixel plus in the top-right corner
  if (u.regen || u.block === 'regrow') {
    const bx = Math.round(ox + n - 4), by = Math.round(oy + 1);
    for (const [x, y] of [[1, 0], [0, 1], [1, 1], [2, 1], [1, 2]]) put(bx + x, by + y, 124, 242, 154);
  }
  const small = document.createElement('canvas'); small.width = cw; small.height = ch;
  small.getContext('2d').putImageData(img, 0, 0);
  const c = document.createElement('canvas'); c.width = cw * UP; c.height = ch * UP;
  const g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(small, 0, 0, c.width, c.height);
  c.w = cw * PX; c.h = ch * PX; c.pad = E * PX - u.r;
  return c;
}

// a hand-made block face: the file is cut to the block's shape; shadow, outline, hit flash, cracks
// and the regrow badge are still drawn on top. 'block/stone-1' and 'block/stone-2' (optional) are the damaged looks.
function drawBlockFile(g, img, crackImg, x, y, s, hit, crack, regen, shape, rot) {
  shapePath(g, shape, x + 1, y, s, 1, 5, rot); g.fillStyle = 'rgba(20,16,50,.28)'; g.fill();
  shapePath(g, shape, x, y, s, 2.5, 1, rot); g.fillStyle = PAL.navy; g.fill();
  g.save(); shapePath(g, shape, x, y, s, 0, 1, rot); g.clip();
  const over = shape === 'square' && !rot ? 0 : s * 0.22;   // tilted shapes poke out past the square
  drawArt(g, crackImg || img, x - over, y + 1 - over, s + over * 2, s + over * 2, 'fill');
  if (hit) { g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(x - s, y - s, s * 3, s * 3); }
  if (crack >= 1 && !crackImg) {
    g.strokeStyle = 'rgba(20,16,50,.6)'; g.lineWidth = 2; g.lineJoin = 'round'; g.beginPath();
    g.moveTo(x + s * 0.3, y + s * 0.1); g.lineTo(x + s * 0.45, y + s * 0.45); g.lineTo(x + s * 0.35, y + s * 0.7);
    if (crack >= 2) { g.moveTo(x + s * 0.9, y + s * 0.5); g.lineTo(x + s * 0.62, y + s * 0.58); g.lineTo(x + s * 0.7, y + s * 0.9); }
    g.stroke();
  }
  g.restore();
  if (regen) { g.fillStyle = '#7CF29A'; g.strokeStyle = PAL.navy; g.lineWidth = 2; g.beginPath(); g.arc(x + s - 5, y + 6, 5, 0, Math.PI * 2); g.fill(); g.stroke(); g.fillStyle = PAL.navy; g.fillRect(x + s - 7.5, y + 5.2, 5, 1.6); g.fillRect(x + s - 5.8, y + 3.5, 1.6, 5); }
}
function drawBlockArt(g, kind, x, y, s, c1, c2, hit, crack, regen, shape = 'square', rot = 0) {
  const file = art('block/' + kind);
  if (file) return drawBlockFile(g, file, crack ? art(`block/${kind}-${crack}`) : null, x, y, s, hit, crack, regen, shape, rot);
  shapePath(g, shape, x + 1, y, s, 1, 5, rot); g.fillStyle = 'rgba(20,16,50,.28)'; g.fill();
  shapePath(g, shape, x, y, s, 2.5, 1, rot); g.fillStyle = PAL.navy; g.fill();
  shapePath(g, shape, x, y, s, 0, 1, rot); g.fillStyle = hit ? '#FFFFFF' : c2; g.fill();
  const top = g.createLinearGradient(0, y - s * 0.2, 0, y + s);
  top.addColorStop(0, hit ? '#FFFFFF' : shade(c1, 0.18)); top.addColorStop(1, hit ? '#FFFFFF' : c1);
  g.save(); shapePath(g, shape, x, y, s, 0, 1, rot); g.clip();
  shapePath(g, shape, x, y, s, 0, -2.5, rot); g.fillStyle = top; g.fill();
  if (!hit) blockMaterial(g, kind, x, y, s, c1, c2);
  g.restore();
  if (shape !== 'square' || rot) {
    // rim light along the top edge of the shape
    g.save(); shapePath(g, shape, x, y, s, 0, -2.5, rot); g.clip();
    g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 3; shapePath(g, shape, x, y, s, -1.5, -1, rot); g.stroke();
    g.restore();
    if (crack >= 1) { g.save(); shapePath(g, shape, x, y, s, 0, 1, rot); g.clip(); g.strokeStyle = 'rgba(20,16,50,.6)'; g.lineWidth = 2; g.beginPath(); g.moveTo(x + s * 0.3, y + s * 0.1); g.lineTo(x + s * 0.45, y + s * 0.45); g.lineTo(x + s * 0.35, y + s * 0.7); if (crack >= 2) { g.moveTo(x + s * 0.9, y + s * 0.5); g.lineTo(x + s * 0.62, y + s * 0.58); g.lineTo(x + s * 0.7, y + s * 0.9); } g.stroke(); g.restore(); }
    return;
  }
  const R = Math.max(6, s * 0.22);
  void R;
  // rim light
  g.fillStyle = 'rgba(255,255,255,.38)'; roundRect(g, x + 4, y + 2.5, s - 8, Math.max(3, s * 0.12), 3); g.fill();
  g.fillStyle = 'rgba(255,255,255,.18)'; roundRect(g, x + 2.5, y + 4, Math.max(3, s * 0.09), s - 14, 2); g.fill();
  if (crack >= 1) { g.strokeStyle = 'rgba(20,16,50,.6)'; g.lineWidth = 2; g.lineJoin = 'round'; g.beginPath(); g.moveTo(x + s * 0.28, y + 1); g.lineTo(x + s * 0.42, y + s * 0.34); g.lineTo(x + s * 0.3, y + s * 0.52); g.lineTo(x + s * 0.38, y + s * 0.7); g.stroke(); }
  if (crack >= 2) { g.beginPath(); g.moveTo(x + s - 1, y + s * 0.46); g.lineTo(x + s * 0.66, y + s * 0.56); g.lineTo(x + s * 0.74, y + s - 4); g.moveTo(x + s * 0.66, y + s * 0.56); g.lineTo(x + s * 0.55, y + s * 0.5); g.stroke(); }
  if (regen || kind === 'regrow') { g.fillStyle = '#7CF29A'; g.strokeStyle = PAL.navy; g.lineWidth = 2; g.beginPath(); g.arc(x + s - 5, y + 6, 5, 0, Math.PI * 2); g.fill(); g.stroke(); g.fillStyle = PAL.navy; g.fillRect(x + s - 7.5, y + 5.2, 5, 1.6); g.fillRect(x + s - 5.8, y + 3.5, 1.6, 5); }
}
function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16), r = n >> 16, gg = (n >> 8) & 255, b = n & 255;
  const m = (v) => Math.round(f > 0 ? v + (255 - v) * f : v * (1 + f));
  return `rgb(${m(r)},${m(gg)},${m(b)})`;
}
function blockMaterial(g, kind, x, y, s, c1, c2, overlay = false) {
  const cx = x + s / 2, cy = y + s / 2 - 2;
  const dots = (col, n, seed) => { g.fillStyle = col; let q = seed; for (let i = 0; i < n; i++) { q = (q * 9301 + 49297) % 233280; const px = x + 4 + (q / 233280) * (s - 8); q = (q * 9301 + 49297) % 233280; const py = y + 4 + (q / 233280) * (s - 12); g.beginPath(); g.arc(px, py, 0.9 + (i % 3) * 0.5, 0, Math.PI * 2); g.fill(); } };
  if (kind === 'stone') { dots(shade(c2, -0.1), 9, 7); dots('rgba(255,255,255,.35)', 5, 3); g.fillStyle = shade(c2, 0.05); g.beginPath(); g.moveTo(x + s, y + s * 0.62); g.lineTo(x + s * 0.8, y + s); g.lineTo(x + s, y + s); g.fill(); }
  else if (kind === 'coin') { g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 1.6; roundRect(g, x + 3.5, y + 3.5, s - 7, s - 12, 5); g.stroke(); g.fillStyle = 'rgba(255,255,255,.8)'; star(g, x + 7, y + 8, 3); star(g, x + s - 8, y + s - 13, 2.2); }
  else if (kind === 'key') { g.strokeStyle = 'rgba(110,60,0,.45)'; g.lineWidth = 2; g.beginPath(); g.arc(x + 8, y + 9, 3.5, 0, Math.PI * 2); g.moveTo(x + 11.5, y + 9); g.lineTo(x + 18, y + 9); g.lineTo(x + 18, y + 12); g.stroke(); }
  else if (kind === 'explosive') { g.fillStyle = 'rgba(40,20,20,.35)'; for (let i = -2; i < 6; i++) { g.beginPath(); g.moveTo(x + i * 9, y + s); g.lineTo(x + i * 9 + 5, y + s); g.lineTo(x + i * 9 + 13, y + s - 9); g.lineTo(x + i * 9 + 8, y + s - 9); g.fill(); } g.fillStyle = '#FFE16B'; g.beginPath(); g.arc(x + s - 7, y + 6, 2.4, 0, Math.PI * 2); g.fill(); }
  else if (kind === 'magma') { if (!overlay) { g.fillStyle = shade(c2, -0.25); g.fillRect(x, y, s, s); } g.strokeStyle = '#FFB13A'; g.lineWidth = 2.2; g.lineCap = 'round'; g.beginPath(); g.moveTo(x + 4, y + s * 0.35); g.lineTo(x + s * 0.35, y + s * 0.45); g.lineTo(x + s * 0.5, y + s * 0.2); g.moveTo(x + s * 0.35, y + s * 0.45); g.lineTo(x + s * 0.45, y + s * 0.75); g.lineTo(x + s * 0.8, y + s * 0.62); g.lineTo(x + s - 3, y + s * 0.8); g.stroke(); g.strokeStyle = 'rgba(255,240,170,.8)'; g.lineWidth = 0.9; g.stroke(); }
  else if (kind === 'ice') { g.fillStyle = 'rgba(255,255,255,.35)'; g.beginPath(); g.moveTo(x, y + s * 0.55); g.lineTo(x + s * 0.55, y); g.lineTo(x + s * 0.8, y); g.lineTo(x, y + s * 0.8); g.fill(); g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x + s * 0.6, y + s * 0.55); g.lineTo(x + s * 0.85, y + s * 0.3); g.moveTo(x + s * 0.7, y + s * 0.65); g.lineTo(x + s * 0.9, y + s * 0.45); g.stroke(); }
  else if (kind === 'armor') { g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 1.5; roundRect(g, x + 3, y + 3, s - 6, s - 11, 5); g.stroke(); g.fillStyle = shade(c2, -0.15); for (const [px, py] of [[x + 6, y + 6], [x + s - 6, y + 6], [x + 6, y + s - 11], [x + s - 6, y + s - 11]]) { g.beginPath(); g.arc(px, py, 1.9, 0, Math.PI * 2); g.fill(); } }
  else if (kind === 'shift') { g.strokeStyle = 'rgba(255,255,255,.4)'; g.lineWidth = 1.6; g.setLineDash([3, 3]); g.beginPath(); g.arc(cx, cy, s * 0.36, 0.3, 5.6); g.stroke(); g.setLineDash([]); }
  else if (kind === 'charged') { g.fillStyle = 'rgba(230,240,255,.3)'; g.beginPath(); g.moveTo(cx + 3, y + 2); g.lineTo(cx - 6, cy + 2); g.lineTo(cx, cy + 2); g.lineTo(cx - 3, y + s - 6); g.lineTo(cx + 7, cy - 3); g.lineTo(cx + 1, cy - 3); g.closePath(); g.fill(); }
  else if (kind === 'turret') { g.fillStyle = 'rgba(30,14,30,.35)'; g.beginPath(); g.arc(cx, cy, s * 0.3, 0, Math.PI * 2); g.fill(); g.strokeStyle = 'rgba(255,220,200,.6)'; g.lineWidth = 1.6; g.beginPath(); g.arc(cx, cy, s * 0.3, 0, Math.PI * 2); g.stroke(); for (const [px, py] of [[x + 5, y + 5], [x + s - 5, y + 5], [x + 5, y + s - 10], [x + s - 5, y + s - 10]]) { g.fillStyle = 'rgba(40,16,24,.5)'; g.beginPath(); g.arc(px, py, 1.8, 0, Math.PI * 2); g.fill(); } }
  else if (kind === 'regrow') { g.fillStyle = shade(c2, -0.1); for (const [px, py, a] of [[x + 5, y + s - 10, -0.6], [x + s - 6, y + 9, 2.4]]) { g.save(); g.translate(px, py); g.rotate(a); g.beginPath(); g.ellipse(0, 0, 6, 3, 0, 0, Math.PI * 2); g.fill(); g.restore(); } }
  else if (kind === 'shielded') { g.fillStyle = '#E8F6FF'; g.fillRect(x, y + s - 11, s, 6); g.fillStyle = 'rgba(44,111,176,.5)'; for (let i = 0; i < 4; i++) g.fillRect(x + 3 + i * (s - 6) / 4, y + s - 10, 2, 4); }
  else if (kind === 'splitter') { g.strokeStyle = 'rgba(90,20,60,.45)'; g.lineWidth = 2; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(cx, y); g.lineTo(cx, y + s); g.stroke(); g.setLineDash([]); }
  else if (kind === 'heart') { g.fillStyle = 'rgba(255,255,255,.25)'; g.beginPath(); g.moveTo(cx, cy + s * 0.3); g.bezierCurveTo(cx - s * 0.5, cy, cx - s * 0.2, cy - s * 0.4, cx, cy - s * 0.15); g.bezierCurveTo(cx + s * 0.2, cy - s * 0.4, cx + s * 0.5, cy, cx, cy + s * 0.3); g.fill(); }
  else if (kind === 'absorber') { g.strokeStyle = 'rgba(190,150,255,.35)'; g.lineWidth = 1.5; for (let i = 1; i <= 3; i++) { g.beginPath(); g.arc(cx, cy, i * s * 0.12, i, i + 4.2); g.stroke(); } }
}
function star(g, x, y, r) { g.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, rr = i % 2 ? r * 0.35 : r; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } g.closePath(); g.fill(); }
function drawBlock(ctx, u, t, theme) {
  void theme;
  // a block a boss phase brings falls in from above and lands with a little bounce
  if (u.dropT !== undefined && t - u.dropT < 0.55) {
    const k = (t - u.dropT) / 0.55, b = k < 0.75 ? Math.pow(k / 0.75, 2) : 1 - 0.12 * Math.sin((k - 0.75) / 0.25 * Math.PI);
    ctx.save(); ctx.translate(0, -(1 - b) * 220); ctx.globalAlpha = Math.min(1, k * 3);
    drawBlockNow(ctx, u, t); ctx.restore(); return;
  }
  drawBlockNow(ctx, u, t);
}
function drawBlockNow(ctx, u, t) {
  const s = u.r * 2, x = u.x - u.r, y = u.y - u.r;
  const hit = u.hit && t - u.hit < 0.07;
  // pop-in on real time: game time stands still while you aim
  const rt = frameRT;
  if (u.popT === undefined) u.popT = rt;
  const age = rt - u.popT, sc = age < 0.25 ? 0.4 + 0.6 * (age / 0.25) : 1;
  if (!u.warmed) { u.warmed = true; queueWarm(u); }
  const body = blockBody(u, hit);
  // a shifting block about to jump: it shakes, and a dashed outline marks where it will land
  let shake = 0;
  if (u.block === 'shift' && u.shiftTo) {
    const left = Math.max(0, u.shiftT || 0), k = 1 - left / 0.8;
    shake = Math.sin(t * 60) * 2 * k;
    const [gx, gy] = u.shiftTo, gr = (u.br || u.r) + 3;
    ctx.save();
    ctx.strokeStyle = `rgba(240,90,230,${0.45 + 0.45 * k})`; ctx.lineWidth = 3; ctx.setLineDash([5, 5]); ctx.lineDashOffset = -t * 30;
    ctx.beginPath(); ctx.arc(gx, gy, gr * (1.25 - 0.25 * k), 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]); ctx.fillStyle = `rgba(240,90,230,${0.12 + 0.18 * k})`; ctx.beginPath(); ctx.arc(gx, gy, gr * (1.25 - 0.25 * k), 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  const alpha = 1;
  if (shake) ctx.translate(shake, 0);
  const bw = body.w * sc, bh = body.h * sc;
  // a stacked block: the one underneath peeks out below, the top one sits a little higher
  const lift = u.stack ? 4 : 0;
  if (u.stack) {
    const under = blockBody({ block: u.stack.kind, r: u.r, hp: 1, maxHp: 1, shape: u.shape, rot: u.rot }, false);
    ctx.drawImage(under, u.x - (u.r + under.pad) * sc, u.y + 7 - (u.r + under.pad) * sc, under.w * sc, under.h * sc);
  }
  ctx.drawImage(body, u.x - (u.r + body.pad) * sc, u.y - lift - (u.r + body.pad) * sc, bw, bh);
  if (alpha !== 1) ctx.globalAlpha = 1;
  if (shake) ctx.translate(-shake, 0);
  // about to reach the red line (within a row): a pulsing red glow, stronger the closer it is
  if (!u.fixed && !u.orbit && u.y + u.r > DANGER_Y - 44) {
    const k = Math.min(1, (u.y + u.r - (DANGER_Y - 44)) / 44), a = (0.35 + 0.45 * k) * (0.7 + 0.3 * Math.sin(t * 10));
    ctx.save(); ctx.strokeStyle = `rgba(255,70,90,${a.toFixed(2)})`; ctx.lineWidth = 3 + 2 * k;
    ctx.beginPath(); ctx.arc(u.x, u.y - lift, (u.br || u.r) + 4, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
  }
  // a boss part that can't be hurt right now: dimmed, with a turning dashed shield ring
  if (u.immune) {
    const rr = (u.br || u.r) + 6;
    ctx.save();
    ctx.fillStyle = 'rgba(20,24,70,.45)'; ctx.beginPath(); ctx.arc(u.x, u.y - lift, rr - 4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(190,225,255,.85)'; ctx.lineWidth = 3; ctx.setLineDash([7, 5]); ctx.lineDashOffset = -t * 20;
    ctx.beginPath(); ctx.arc(u.x, u.y - lift, rr, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
  if (u.block === 'turret') {
    // a barrel that tracks the cannon; it glows red just before it fires
    const ang = Math.atan2(CANNON_Y - u.y, CANNON_X - u.x), len = 16 - 5 * (u.recoil || 0);
    ctx.save(); ctx.translate(u.x, u.y - 2); ctx.rotate(ang);
    ctx.fillStyle = '#1D2147'; roundRect(ctx, 0, -6, len + 4, 12, 4); ctx.fill();
    ctx.fillStyle = u.aim ? `rgb(255,${Math.round(90 + 80 * Math.sin(t * 30))},70)` : '#8A90A8'; roundRect(ctx, 2, -3.5, len, 7, 3); ctx.fill();
    ctx.fillStyle = '#1D2147'; ctx.beginPath(); ctx.arc(0, 0, 8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = u.aim ? '#FF6A4A' : '#C8CCD8'; ctx.beginPath(); ctx.arc(0, 0, 5.5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  if (u.block === 'charged' && Math.sin(t * 9 + u.phase) > 0.6) { ctx.strokeStyle = '#E6EAFF'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, y + s / 2); ctx.lineTo(x - 6, y + s / 2 - 5); ctx.moveTo(x + s, y + s / 2); ctx.lineTo(x + s + 6, y + s / 2 + 5); ctx.stroke(); }
  if (u.block === 'magma') { ctx.fillStyle = `rgba(255,220,90,${0.4 + 0.3 * Math.sin(t * 5 + u.phase)})`; ctx.beginPath(); ctx.arc(u.x - 5, u.y + 3, 4, 0, Math.PI * 2); ctx.arc(u.x + 6, u.y - 4, 3, 0, Math.PI * 2); ctx.fill(); }
  if (t < u.slowUntil || t < (u.freezeUntil || 0)) { ctx.fillStyle = 'rgba(190,235,255,.45)'; roundRect(ctx, x, y, s, s, 8); ctx.fill(); }
  if (u.poison) { ctx.fillStyle = `rgba(80,220,90,${0.15 + 0.03 * u.poison})`; roundRect(ctx, x, y, s, s, 8); ctx.fill(); }
  if (u.burnT > 0) { ctx.fillStyle = `rgba(255,150,50,${0.5 + 0.3 * Math.sin(t * 14)})`; ctx.beginPath(); ctx.arc(u.x + Math.sin(t * 11 + u.phase) * 6, y + 2, 5, 0, Math.PI * 2); ctx.fill(); }
  const label = BLOCK_GLYPH[u.block] && u.r >= 15 ? `${BLOCK_GLYPH[u.block]}${Math.ceil(u.hp)}` : String(Math.ceil(u.hp));
  const fs = u.r >= 20 ? (label.length > 3 ? 16 : 20) : u.r >= 15 ? 15 : 12;
  let lx = 0, ly = 0; if (u.shape === 'tri' && u.poly) { for (const [px, py] of u.poly) { lx += px / 3; ly += py / 3; } }
  drawLabel(ctx, label, fs, u.x + lx * 0.8, u.y - 2 - lift + ly * 0.8);
}

// Many balls: each colour is drawn as three shapes (outline, body, shine) instead of one image per ball.
// Special balls (champions, titans, pods, hit flashes, labels) still go through drawUnit.
const BALL_FILL = { p: ['#35E0B8', '#1FA383'], burn: ['#FFB35C', '#C8571E'], frost: ['#A8E6FF', '#3D8FC7'], gold: ['#FFD84D', '#C27A00'],
  molten: ['#FFB21F', '#C2410C'], steam: ['#E8F6FF', '#8FA9C8'], spectral: ['#D9C8FF', '#7A5CC8'], poison: ['#9CF27A', '#2E8A3A'], plasma: ['#FF5CD6', '#9B1F86'], cryo: ['#7FD8FF', '#3B4FD9'] };
// an evolution's colour (light body, darker rim) and plain storm balls get their own fill
for (const [k, col] of Object.entries(EVO_COLOR)) BALL_FILL['evo_' + k] = [col, shade(col, -0.45)];
BALL_FILL.storm = ['#E6D2FF', '#7A4FD9'];
function ballKind(u) {
  if (u.evo) return 'evo_' + u.evo;
  if (u.charged && !u.burn && !u.frost && !u.golden && !(u.pierce > 0) && !u.poison) return 'storm';
  return u.golden ? (u.burn ? 'molten' : 'gold') : u.pierce > 0 ? 'spectral' : u.poison && !u.burn && !u.frost ? 'poison' : u.burn && u.frost ? 'steam' : u.burn && u.charged ? 'plasma' : u.frost && u.charged ? 'cryo' : u.burn ? 'burn' : u.frost ? 'frost' : 'p';
}
const batchGroups = new Map();
function drawBallsBatched(ctx, list, t) {
  for (const g of batchGroups.values()) g.length = 0;
  for (const u of list) {
    if (u.dead) continue;
    if (u.champ || u.titan || u.pod || (u.hit && t - u.hit < 0.08) || t - u.born < 0.18) { drawUnit(ctx, u, t); continue; }
    const k = ballKind(u);
    if (art('ball/' + k)) { drawUnit(ctx, u, t); continue; }   // hand-made balls are drawn as images
    let g = batchGroups.get(k); if (!g) { g = []; batchGroups.set(k, g); }
    g.push(u);
  }
  const TAU = Math.PI * 2;
  ctx.fillStyle = PAL.navy; ctx.beginPath();
  for (const g of batchGroups.values()) for (const u of g) { const r = u.r * 0.94 + 2.4 * u.r / 12; ctx.moveTo(u.x + r, u.y + 1); ctx.arc(u.x, u.y + 1, r, 0, TAU); }
  ctx.fill();
  for (const [k, g] of batchGroups) {
    if (!g.length) continue;
    const [body, dark] = BALL_FILL[k] || BALL_FILL.p;
    ctx.fillStyle = dark; ctx.beginPath();
    for (const u of g) { const r = u.r * 0.94; ctx.moveTo(u.x + r, u.y); ctx.arc(u.x, u.y, r, 0, TAU); }
    ctx.fill();
    ctx.fillStyle = body; ctx.beginPath();
    for (const u of g) { const r = u.r * 0.78; ctx.moveTo(u.x - r * 0.12 + r, u.y - r * 0.16); ctx.arc(u.x - r * 0.12, u.y - r * 0.16, r, 0, TAU); }
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.beginPath();
  for (const g of batchGroups.values()) for (const u of g) { const r = u.r * 0.24; ctx.moveTo(u.x - u.r * 0.34 + r, u.y - u.r * 0.38); ctx.arc(u.x - u.r * 0.34, u.y - u.r * 0.38, r, 0, TAU); }
  ctx.fill();
}

function drawUnit(ctx, u, t) {
  if (u.block) return drawBlock(ctx, u, t, null);
  if (u.team === 0) {
    const age = t - u.born, sc = age < 0.18 ? easeOutBack(age / 0.18) : 1;
    const size = u.r * 2.6 * sc, img = unitSprite(u);
    const ga = u.pierce > 0;
    if (ga) ctx.globalAlpha = 0.7;
    ctx.drawImage(img, u.x - size / 2, u.y - size / 2, size, size);
    if (u.hit && t - u.hit < 0.08) { ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.6; ctx.drawImage(img, u.x - size / 2, u.y - size / 2, size, size); ctx.globalCompositeOperation = 'source-over'; }
    if (ga || u.hit) ctx.globalAlpha = 1;
    if (u.burn && !QUALITY.low && Math.random() < 0.25) {
      ctx.fillStyle = 'rgba(255,160,60,.8)';
      ctx.beginPath(); ctx.arc(u.x + (Math.random() - 0.5) * u.r, u.y + u.r * 0.6, 1.8 + Math.random() * 2, 0, Math.PI * 2); ctx.fill();
    }
    if (u.pod) { ctx.strokeStyle = 'rgba(34,201,126,.9)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(u.x, u.y, u.r + 6 + Math.sin(t * 20) * 2, 0, Math.PI * 2); ctx.stroke(); }
    return;
  }
  const age = t - u.born;
  let sc = age < 0.18 ? easeOutBack(age / 0.18) : 1;
  const bob = u.team ? Math.sin(t * 11 + u.phase) : 0;
  const sx = 1 + bob * 0.07, sy = 1 - bob * 0.07;
  const size = u.r * (u.team ? 2.75 : 2.6) * sc;
  const img = unitSprite(u);
  const hitA = u.hit && t - u.hit < 0.08;
  ctx.save();
  if (u.team === 0 && u.pierce > 0) ctx.globalAlpha = 0.7;
  if (u.type === 'ghost') ctx.globalAlpha = u.phased ? 0.28 : 0.95;
  ctx.translate(u.x + (u.cstate === 'wind' ? (Math.random() - 0.5) * 5 : 0), u.y);

  ctx.scale(sx, sy);
  ctx.drawImage(img, -size / 2, -size / 2 - Math.abs(bob) * 2, size, size);
  if (hitA) { ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.6; ctx.drawImage(img, -size / 2, -size / 2, size, size); }
  ctx.restore();
  if (u.team === 1 && (t < u.slowUntil || t < (u.freezeUntil || 0))) {
    ctx.fillStyle = t < (u.freezeUntil || 0) ? 'rgba(200,240,255,.7)' : 'rgba(120,210,255,.45)';
    ctx.beginPath(); ctx.arc(u.x, u.y, u.r * 1.05, 0, Math.PI * 2); ctx.fill();
  }
  if (u.team === 1 && u.burnT > 0) {
    for (let k = 0; k < 2; k++) {
      ctx.fillStyle = k ? 'rgba(255,220,90,.85)' : 'rgba(255,120,40,.8)';
      ctx.beginPath(); ctx.arc(u.x + Math.sin(t * 13 + k * 2 + u.phase) * u.r * 0.5, u.y - u.r * (0.6 + 0.3 * Math.sin(t * 9 + k)), u.r * (0.35 - k * 0.12), 0, Math.PI * 2); ctx.fill();
    }
  }
  if (u.team === 1 && u.warded && t - u.warded < 0.15) {
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(u.x, u.y, u.r + 6, 0, Math.PI * 2); ctx.stroke();
  }
  if (u.burn && u.team === 0 && Math.random() < 0.25) {
    ctx.fillStyle = 'rgba(255,160,60,.8)';
    ctx.beginPath(); ctx.arc(u.x + (Math.random() - 0.5) * u.r, u.y + u.r * 0.6, 1.8 + Math.random() * 2, 0, Math.PI * 2); ctx.fill();
  }
  if (u.team !== 0 && (u.hp >= 5 || u.mega)) {   // (balls carry no number: no text during play)
    ctx.font = `${Math.round(10 + u.r * 0.35)}px Lilita, sans-serif`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 3.5; ctx.strokeStyle = PAL.navy; ctx.fillStyle = '#fff';
    const ty = u.y - u.r * 1.35;
    ctx.strokeText(Math.ceil(u.hp), u.x, ty); ctx.fillText(Math.ceil(u.hp), u.x, ty);
  }
  if (u.pod) {
    ctx.strokeStyle = 'rgba(34,201,126,.9)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(u.x, u.y, u.r + 6 + Math.sin(t * 20) * 2, 0, Math.PI * 2); ctx.stroke();
  }
}

// rune icons: the item SVG rendered once into an Image
const runeImgs = new Map();
function runeImg(id) {
  let img = runeImgs.get(id);
  if (!img) {
    img = new Image();
    const it = ITEM_BY_ID[id] || { id, tags: [] };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(glyphSvg(it, 96));
    runeImgs.set(id, img);
  }
  return img;
}

// ---------- wall pads built into the walls (wallpad/L@iron, wallpad/R-gold@iron, wallpad/T@iron) ----------
// Rendered 200 units long with 30 units of picture above and below (left/right of a ceiling pad); only the
// middle stretches, the brackets at the ends keep their shape. The bounce chevrons sit on the cushion's top.
const WP_M = 30, WP_CAP = 44, WP_TOP = 9.75;   // margin, unstretched end, how far the cushion top shows above its base
function drawSliced(ctx, img, vertical, x, y, w, h) {
  const len = vertical ? h : w, boxLen = 260, k = (vertical ? img.naturalHeight : img.naturalWidth) / boxLen;
  const cap = Math.min(WP_CAP, len / 2), sc = cap * k, src = boxLen * k, iw = img.naturalWidth, ih = img.naturalHeight;
  if (vertical) {
    ctx.drawImage(img, 0, 0, iw, sc, x, y, w, cap);
    ctx.drawImage(img, 0, sc, iw, src - sc * 2, x, y + cap - 0.5, w, h - cap * 2 + 1);
    ctx.drawImage(img, 0, src - sc, iw, sc, x, y + h - cap, w, cap);
  } else {
    ctx.drawImage(img, 0, 0, sc, ih, x, y, cap, h);
    ctx.drawImage(img, sc, 0, src - sc * 2, ih, x + cap - 0.5, y, w - cap * 2 + 1, h);
    ctx.drawImage(img, src - sc, 0, sc, ih, x + w - cap, y, cap, h);
  }
}
function chevrons(ctx, x0, y0, x1, y1, dx, dy, a) {
  ctx.strokeStyle = `rgba(255,255,255,${a})`; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const len = Math.hypot(x1 - x0, y1 - y0), ux = (x1 - x0) / len, uy = (y1 - y0) / len;
  ctx.beginPath();
  for (let t = 18; t < len - 18; t += 16) {
    const cx = x0 + ux * t, cy = y0 + uy * t;
    ctx.moveTo(cx - dx * 2 - ux * 4, cy - dy * 2 - uy * 4); ctx.lineTo(cx + dx * 2, cy + dy * 2); ctx.lineTo(cx - dx * 2 + ux * 4, cy - dy * 2 + uy * 4);
  }
  ctx.stroke();
}
function cushionFlash(ctx, x, y, w, h) {
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = 'rgba(200,255,235,.55)'; roundRect(ctx, x, y, w, h, Math.min(w, h) / 2); ctx.fill(); ctx.restore();
}
function drawWallPad(ctx, p, now, hit) {
  const img = art(`wallpad/${p.left ? 'L' : 'R'}${p.gold ? '-gold' : ''}@${padTheme}`);
  if (!img) return false;
  const h = p.y1 - p.y0, x = p.left ? -2 : W - 38;
  drawSliced(ctx, img, true, x, p.y0 - WP_M, 40, h + WP_M * 2);
  const cx = p.left ? 22 : W - 22, top = p.y0 - WP_TOP, bot = p.y1 - WP_TOP;
  if (hit) cushionFlash(ctx, cx - 7, top + 2, 14, h - 4);
  chevrons(ctx, cx, top, cx, bot, p.left ? 1 : -1, 0, 0.55 + 0.25 * Math.sin(now * 4));
  return true;
}
function drawCeilingPad(ctx, p, now, hit, top) {
  const img = art(`wallpad/T@${padTheme}`);
  if (!img) return false;
  const w = p.x1 - p.x0;
  drawSliced(ctx, img, false, p.x0 - WP_M, top - 60, w + WP_M * 2, 64);
  const cy = top - 6 - 8;
  if (hit) cushionFlash(ctx, p.x0 + 2, cy - 7, w - 4, 14);
  chevrons(ctx, p.x0, cy, p.x1, cy, 0, 1, 0.55 + 0.25 * Math.sin(now * 4));
  return true;
}

function drawPads(ctx, st, now) {
  if (!st.pads) return;
  if (art('wallpad/L@' + padTheme)) {   // pads are part of the wall: no dark wash, just the built-in sections
    for (const p of st.pads) drawWallPad(ctx, p, now, st.padFlash && st.padFlash[p.left ? 'L' : 'R'] > now);
    return;
  }
  // plain walls are dark (they absorb soldiers); pads glow
  ctx.fillStyle = 'rgba(20,16,50,.45)';
  const top = topY(st);
  ctx.fillRect(LANE_L - 14, top, 14, CANNON_Y - top); ctx.fillRect(LANE_R, top, 14, CANNON_Y - top);
  for (const p of st.pads) {
    const h = p.y1 - p.y0, hit = st.padFlash && st.padFlash[p.left ? 'L' : 'R'] > now;
    ctx.fillStyle = `rgba(124,255,208,${0.12 + 0.07 * Math.sin(now * 4)})`;
    ctx.fillRect(p.left ? LANE_L : LANE_R - 22, p.y0, 22, h);
    // the rail lies along the wall; its chevrons point into the field
    drawRail(ctx, p.left ? LANE_L - 5 : LANE_R + 5, (p.y0 + p.y1) / 2, h, p.left ? -Math.PI / 2 : Math.PI / 2, 'down', hit, p.gold);
  }
}
// a small handle on a pad you can move before the volley
function drawGrip(ctx, x, y, vertical, active) {
  ctx.fillStyle = active ? '#FFE16B' : 'rgba(20,22,70,.85)'; ctx.beginPath(); ctx.arc(x, y, 13, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = active ? PAL.navy : '#7CFFD0'; ctx.lineWidth = 2.5; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath();
  if (vertical) { ctx.moveTo(x - 4, y - 3); ctx.lineTo(x, y - 7); ctx.lineTo(x + 4, y - 3); ctx.moveTo(x - 4, y + 3); ctx.lineTo(x, y + 7); ctx.lineTo(x + 4, y + 3); }
  else { ctx.moveTo(x - 3, y - 4); ctx.lineTo(x - 7, y); ctx.lineTo(x - 3, y + 4); ctx.moveTo(x + 3, y - 4); ctx.lineTo(x + 7, y); ctx.lineTo(x + 3, y + 4); }
  ctx.stroke();
}

// Wall tunnels (sim.js makeTunnels): an opening in each side wall, blue for the low end and orange for the high one,
// like the field portals. Balls are drawn being sucked in; a ball that goes in comes out of the other.
const TUN_COL = [['#7FD0FF', '#1F6FE0'], ['#FFB347', '#E06A00']];
function drawTunnels(ctx, st, now) {
  for (const t of st.tunnels || []) {
    const col = TUN_COL[t.id], wx = t.left ? laneL(st, t.y) : laneR(st, t.y), d = t.left ? 1 : -1, h = t.h;
    const flash = st.tunFlash && st.tunFlash[t.id] > now ? 1 : 0;
    ctx.save();
    // glow on the floor in front of the mouth
    const gl = ctx.createLinearGradient(wx, 0, wx + d * 90, 0), pulse = 0.5 + 0.5 * Math.sin(now * 3);
    gl.addColorStop(0, col[0] + (flash ? 'cc' : pulse > 0.5 ? '88' : '70')); gl.addColorStop(1, col[0] + '00');
    ctx.fillStyle = gl; ctx.fillRect(Math.min(wx, wx + d * 90), t.y - h / 2 - 8, 90, h + 16);
    // the opening: an arch cut into the wall, dark inside
    const x0 = wx - d * 24, x1 = wx + d * 8;
    const mouth = () => { ctx.beginPath(); ctx.moveTo(x0, t.y - h / 2); ctx.lineTo(x1 - d * 10, t.y - h / 2); ctx.quadraticCurveTo(x1, t.y - h / 2, x1, t.y - h / 2 + 10); ctx.lineTo(x1, t.y + h / 2 - 10); ctx.quadraticCurveTo(x1, t.y + h / 2, x1 - d * 10, t.y + h / 2); ctx.lineTo(x0, t.y + h / 2); ctx.closePath(); };
    mouth(); ctx.fillStyle = PAL.navy; ctx.fill();
    const inner = ctx.createLinearGradient(x0, 0, x1, 0);
    inner.addColorStop(0, '#05041A'); inner.addColorStop(0.55, '#140F3A'); inner.addColorStop(1, col[1]);
    ctx.save(); mouth(); ctx.clip(); ctx.fillStyle = inner; ctx.fillRect(Math.min(x0, x1), t.y - h / 2, 32, h);
    // swirl lines being pulled into the dark
    ctx.strokeStyle = col[0]; ctx.lineWidth = 2; ctx.lineCap = 'round';
    for (let k = 0; k < 4; k++) {
      const ph = (now * 1.4 + k / 4) % 1, xx = x1 - d * ph * 24, yy = t.y + Math.sin(k * 2.3 + now) * h * 0.3;
      ctx.globalAlpha = (1 - ph) * 0.9; ctx.beginPath(); ctx.moveTo(xx, yy - 6 * (1 - ph)); ctx.lineTo(xx, yy + 6 * (1 - ph)); ctx.stroke();
    }
    ctx.restore();
    // rim: navy, then the pair's colour, pulsing
    mouth(); ctx.lineJoin = 'round'; ctx.strokeStyle = PAL.navy; ctx.lineWidth = 6; ctx.stroke();
    mouth(); ctx.strokeStyle = col[0]; ctx.globalAlpha = Math.min(1, 0.8 + 0.2 * Math.sin(now * 4) + flash); ctx.lineWidth = 4; ctx.stroke();
    ctx.globalAlpha = 1;
    // chevrons pointing into the wall
    ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 2.5;
    for (const dy of [-h / 4, h / 4]) { const cx = wx + d * 10; ctx.beginPath(); ctx.moveTo(cx, t.y + dy - 5); ctx.lineTo(cx - d * 5, t.y + dy); ctx.lineTo(cx, t.y + dy + 5); ctx.stroke(); }
    ctx.restore();
  }
}
// Wall spikes (sim.js makeWallSpikes): a steel carriage with spikes that rides up and down a groove cut into the wall.
// The groove shows the whole stretch it travels; the carriage sits in it, half in the wall, and throws a shadow.
function drawWallSpikes(ctx, st, now) {
  for (const k of st.wallSpikes || []) {
    const d = k.left ? 1 : -1, wxAt = (y) => (k.left ? laneL(st, y) : laneR(st, y));
    const g0 = k.base - k.amp - k.len / 2 - 6, g1 = k.base + k.amp + k.len / 2 + 6;
    ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    // the groove: a dark slot along the wall face
    const slot = (inset, out) => { ctx.beginPath(); for (let y = g0, i = 0; y <= g1 + 0.1; y += 6, i++) { const x = wxAt(y) - d * inset; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); } for (let y = g1; y >= g0 - 0.1; y -= 6) ctx.lineTo(wxAt(y) + d * out, y); ctx.closePath(); };
    slot(9, 2); ctx.fillStyle = PAL.navy; ctx.fill();
    slot(6, -1); ctx.fillStyle = '#14122E'; ctx.fill();
    // carriage shadow on the floor, then the carriage (a steel plate with bolts, half sunk in the groove)
    const plate = (dx, dy) => { ctx.beginPath(); for (let y = k.y0 - 5, i = 0; y <= k.y1 + 5.1; y += 5, i++) { const x = wxAt(y) - d * 7 + dx; if (i) ctx.lineTo(x, y + dy); else ctx.moveTo(x, y + dy); } for (let y = k.y1 + 5; y >= k.y0 - 5.1; y -= 5) ctx.lineTo(wxAt(y) + d * 9 + dx, y + dy); ctx.closePath(); };
    plate(d * 3, 5); ctx.fillStyle = 'rgba(20,16,50,.35)'; ctx.fill();
    plate(0, 0); ctx.fillStyle = PAL.navy; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = PAL.navy; ctx.stroke();
    const pg = ctx.createLinearGradient(wxAt(k.y0) - d * 7, 0, wxAt(k.y0) + d * 9, 0); pg.addColorStop(0, '#5A6078'); pg.addColorStop(1, '#AEB6C6');
    ctx.save(); plate(0, 0); ctx.clip(); ctx.fillStyle = pg; ctx.fillRect(Math.min(wxAt(k.y0) - d * 12, wxAt(k.y0) + d * 14), k.y0 - 8, 30, k.len + 16);
    ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.fillRect(wxAt(k.y0) + (d > 0 ? 4 : -6), k.y0 - 6, 2, k.len + 12); ctx.restore();
    for (const y of [k.y0 - 1, k.y1 + 1]) { ctx.fillStyle = PAL.navy; ctx.beginPath(); ctx.arc(wxAt(y) + d * 2, y, 3.2, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#E6E9F2'; ctx.beginPath(); ctx.arc(wxAt(y) + d * 2, y, 1.6, 0, Math.PI * 2); ctx.fill(); }
    // spikes along the plate, each along the wall's normal; their shadows first
    const n = Math.max(3, Math.round((k.y1 - k.y0) / 13)), sp = [];
    for (let i = 0; i < n; i++) {
      const y = k.y0 + (i + 0.5) * (k.y1 - k.y0) / n, x = wxAt(y) + d * 8;
      const slope = (wxAt(y + 2) - wxAt(y - 2)) / 4, len = Math.hypot(1, slope), nx = d / len, ny = -d * slope / len;
      sp.push([x, y, nx, ny, -ny, nx]);
    }
    ctx.fillStyle = 'rgba(20,16,50,.3)';
    for (const [x, y, nx, ny, tx, ty] of sp) { ctx.beginPath(); ctx.moveTo(x + tx * 5.5 + 3 * d, y + ty * 5.5 + 5); ctx.lineTo(x + nx * 15 + 3 * d, y + ny * 15 + 6); ctx.lineTo(x - tx * 5.5 + 3 * d, y - ty * 5.5 + 5); ctx.fill(); }
    for (const [x, y, nx, ny, tx, ty] of sp) {
      ctx.beginPath(); ctx.moveTo(x + tx * 6, y + ty * 6); ctx.lineTo(x + nx * 15, y + ny * 15); ctx.lineTo(x - tx * 6, y - ty * 6); ctx.closePath();
      ctx.fillStyle = PAL.navy; ctx.lineWidth = 4; ctx.strokeStyle = PAL.navy; ctx.stroke();
      const sg = ctx.createLinearGradient(x + tx * 6, y + ty * 6, x - tx * 6, y - ty * 6); sg.addColorStop(0, '#FFFFFF'); sg.addColorStop(0.5, '#C9D0DC'); sg.addColorStop(1, '#7D8799');
      ctx.fillStyle = sg; ctx.fill();
      ctx.fillStyle = '#E8364F'; ctx.beginPath(); ctx.moveTo(x + nx * 10 + tx * 2, y + ny * 10 + ty * 2); ctx.lineTo(x + nx * 15, y + ny * 15); ctx.lineTo(x + nx * 10 - tx * 2, y + ny * 10 - ty * 2); ctx.fill();
    }
    // a soft red warning glow in front, pulsing
    ctx.fillStyle = `rgba(255,70,80,${0.08 + 0.06 * Math.sin(now * 6)})`;
    ctx.beginPath(); ctx.moveTo(wxAt(k.y0), k.y0); for (let y = k.y0; y <= k.y1 + 0.1; y += 8) ctx.lineTo(wxAt(y) + d * 30, y); ctx.lineTo(wxAt(k.y1), k.y1); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
}

function drawGates(ctx, st, s, now) {
  drawPads(ctx, st, now);
  drawTunnels(ctx, st, now);
  drawWallSpikes(ctx, st, now);
  for (const g of st.gates) {
    const hex = g.type === 'hex' || g.cursed;
    const it = ITEM_BY_ID[g.type];
    const col = hex ? '#7A2BD0' : it ? itemColor(it) : '#7C86AE';
    const r = g.r * (1 + g.pulse * 0.08);
    ctx.save();
    ctx.translate(g.x, g.y);
    // glow on the floor
    const glow = ctx.createRadialGradient(0, 0, r * 0.4, 0, 0, r * 1.5);
    glow.addColorStop(0, col + '66'); glow.addColorStop(1, col + '00');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(0, 0, r * 1.5, 0, Math.PI * 2); ctx.fill();
    // sigil plate (drawn as a squashed disc so it reads as lying on the ground)
    ctx.scale(1, 0.82);
    ctx.fillStyle = PAL.navy; ctx.beginPath(); ctx.arc(0, 4, r + 4, 0, Math.PI * 2); ctx.fill();
    const disc = ctx.createRadialGradient(-r * 0.3, -r * 0.4, 2, 0, 0, r);
    disc.addColorStop(0, '#FFFFFF'); disc.addColorStop(0.25, col); disc.addColorStop(1, hex ? '#2E0A5C' : PAL.navy);
    ctx.globalAlpha = 0.92; ctx.fillStyle = disc; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1;
    // rotating rune ring
    ctx.save(); ctx.rotate(now * (g.id % 2 ? 0.7 : -0.7));
    ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 2.5; ctx.setLineDash([8, 6]);
    ctx.beginPath(); ctx.arc(0, 0, r - 6, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(Math.cos(a) * (r - 6), Math.sin(a) * (r - 6), 2.4, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
    if (g.super) { ctx.strokeStyle = `rgba(255,210,60,${0.7 + 0.3 * Math.sin(now * 8)})`; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(0, 0, r + 8, 0, Math.PI * 2); ctx.stroke(); }
    if (g.flash) { ctx.fillStyle = `rgba(255,255,255,${g.flash * 0.45})`; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill(); }
    if (g.curseWarn) { ctx.fillStyle = `rgba(170,70,255,${0.4 + 0.4 * Math.sin(now * 30)})`; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
    // icon (upright)
    const img = runeImg(hex ? 'hex' : g.type);
    const is = r * 1.15;
    if (img.complete && img.naturalWidth) ctx.drawImage(img, g.x - is / 2, g.y - is / 2 - 4, is, is);
    // badge: what the rune does to the count
    const m = gateMult(g, s);
    const label = hex ? '÷2' : m >= 2 ? '×' + (g.super ? m * m : m) : g.super ? '×2' : '';
    if (label) {
      ctx.font = '19px Lilita, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const bw = ctx.measureText(label).width + 14, bx = g.x + r * 0.62, by = g.y - r * 0.62;
      ctx.fillStyle = PAL.navy; roundRect(ctx, bx - bw / 2 - 2, by - 13, bw + 4, 26, 13); ctx.fill();
      ctx.fillStyle = hex ? '#B44BFF' : g.super ? '#FFC83D' : '#3D7BFF'; roundRect(ctx, bx - bw / 2, by - 11, bw, 22, 11); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.fillText(label, bx, by + 1); ctx.textBaseline = 'alphabetic';
    }
    if (g.type === 'r_forge') {
      for (let k = 0; k < 4; k++) { ctx.fillStyle = k < (g.forgeN || 0) ? '#FFC83D' : 'rgba(255,255,255,.3)'; ctx.beginPath(); ctx.arc(g.x - 15 + k * 10, g.y + r * 0.82 + 6, 3.5, 0, Math.PI * 2); ctx.fill(); }
    }
    if (g.temp && !hex) {
      ctx.font = '12px Lilita, sans-serif'; ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = PAL.navy;
      ctx.strokeText('FREE', g.x, g.y + r * 0.82 + 14); ctx.fillStyle = '#9FE8FF'; ctx.fillText('FREE', g.x, g.y + r * 0.82 + 14);
    }
  }
}

function drawPuzzle(ctx, st, now) {
  const P = st.puzzle;
  for (const t of P.targets) {
    if (t.dead) {
      ctx.strokeStyle = 'rgba(255,255,255,.25)'; ctx.setLineDash([4, 6]); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
      continue;
    }
    const k = 1 + (t.flash || 0) * 0.15 + Math.sin(now * 3 + t.order) * 0.04;
    ctx.save(); ctx.translate(t.x, t.y); ctx.scale(k, k);
    const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, t.r * 2);
    glow.addColorStop(0, P.kind === 'sequence' ? 'rgba(255,200,61,.6)' : 'rgba(160,120,255,.6)'); glow.addColorStop(1, 'rgba(160,120,255,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(0, 0, t.r * 2, 0, Math.PI * 2); ctx.fill();
    if (P.kind === 'sequence') {
      const nextOne = t.order === P.next;
      ctx.fillStyle = PAL.navy; ctx.beginPath(); ctx.arc(0, 0, t.r + 4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = t.flash ? '#fff' : nextOne ? '#FFC83D' : '#8E97AA'; ctx.beginPath(); ctx.arc(0, 0, t.r, 0, Math.PI * 2); ctx.fill();
      ctx.font = '24px Lilita, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = PAL.navy;
      ctx.fillText(t.order, 0, 1); ctx.textBaseline = 'alphabetic';
    } else {
      ctx.fillStyle = PAL.navy; ctx.beginPath(); ctx.moveTo(0, -t.r - 6); ctx.lineTo(t.r + 4, -4); ctx.lineTo(0, t.r + 8); ctx.lineTo(-t.r - 4, -4); ctx.closePath(); ctx.fill();
      const g = ctx.createLinearGradient(-t.r, -t.r, t.r, t.r);
      g.addColorStop(0, t.flash ? '#FFFFFF' : '#E9DBFF'); g.addColorStop(0.5, '#A866FF'); g.addColorStop(1, '#5B2BC2');
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(0, -t.r - 2); ctx.lineTo(t.r, -4); ctx.lineTo(0, t.r + 4); ctx.lineTo(-t.r, -4); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.beginPath(); ctx.moveTo(0, -t.r + 2); ctx.lineTo(t.r * 0.5, -4); ctx.lineTo(0, 2); ctx.lineTo(-t.r * 0.5, -4); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    if (t.hp < t.maxHp) {
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(t.x, t.y, t.r + 9, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (t.hp / t.maxHp)); ctx.stroke();
    }
  }
  // top bar: shots left and targets left
  const left = P.targets.filter((t) => !t.dead).length;
  const bw = 300, bx = W / 2 - bw / 2, by = 56;
  ctx.fillStyle = 'rgba(20,20,60,.75)'; roundRect(ctx, bx, by, bw, 34, 17); ctx.fill();
  ctx.font = '17px Lilita, sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#fff';
  ctx.fillText(`${P.name.toUpperCase()} · SHOTS ${P.ammo}/${P.maxAmmo} · CRYSTALS ${left}`, W / 2, by + 23);
}

// the ceiling: a stone lintel in the floor's colours, drawn once per theme
const ceilings = new Map();
function ceilingArt(T) {
  let c = ceilings.get(T.key);
  if (c) return c;
  const w = LANE_R - LANE_L, h = 64, k = 2;
  c = document.createElement('canvas'); c.width = w * k; c.height = h * k;
  const g = c.getContext('2d'); g.scale(k, k);
  const file = art('ceiling/' + T.key);
  if (file) { drawArt(g, file, 0, 0, w, h, 'fill'); ceilings.set(T.key, c); return c; }
  const gr = g.createLinearGradient(0, 0, 0, 60);
  gr.addColorStop(0, shade(T.wallDark, -0.45)); gr.addColorStop(1, shade(T.wallDark, -0.15));
  g.fillStyle = gr; g.fillRect(0, 0, w, 60);
  g.fillStyle = 'rgba(255,255,255,.07)';
  for (let x = 0; x < w; x += 44) for (let row = 0; row < 3; row++) g.fillRect(x + (row % 2) * 22 + 2, 4 + row * 19, 40, 15);
  g.fillStyle = shade(T.wall, 0.1); g.fillRect(0, 56, w, 4);
  g.fillStyle = PAL.navy; g.fillRect(0, 60, w, 3);
  const sh = g.createLinearGradient(0, 63, 0, 64); sh.addColorStop(0, 'rgba(20,16,50,.25)'); sh.addColorStop(1, 'rgba(20,16,50,0)');
  ceilings.set(T.key, c);
  return c;
}
// ---------- arena shapes: the wall mass a shaped room adds inside the usual side walls, and its stones ----------
// Filled with the floor's own brick (the top of its ceiling art), outlined chunky like the blocks,
// with a soft shadow on the floor. Cached per theme and arena.
const arenaCache = new Map();
function arenaArt(T, A) {
  const kk = Math.max(1, Math.min(2, Math.round((QUALITY.k || 2) * 4) / 4)), key = T.key + '|' + A.key + '|' + kk;
  let c = arenaCache.get(key);
  if (c) return c;
  arenaCache.clear();   // a full-screen canvas (~8 MB on a tablet): keep only the room being played
  c = document.createElement('canvas'); c.width = Math.round(W * kk); c.height = Math.round(H * kk);
  const g = c.getContext('2d'); g.scale(kk, kk);
  // brick tile: the ceiling art without its bottom trim
  const ceil = ceilingArt(T), tile = document.createElement('canvas');
  tile.width = ceil.width; tile.height = Math.round(ceil.height * 54 / 64);
  tile.getContext('2d').drawImage(ceil, 0, 0);
  const pat = g.createPattern(tile, 'repeat'); pat.setTransform(new DOMMatrix().scale(0.5));
  // a shape to fill (path) and the part of its edge to outline (rim)
  const pieces = [];
  for (const [pts, right] of [[A.L, false], [A.R, true]]) {
    const X = (x) => (right ? W - x : x);
    pieces.push({
      fade: right ? -1 : 1, x0: right ? W : 0,
      path() { g.beginPath(); g.moveTo(X(LANE_L - 1), -20); for (const [y, x] of pts) g.lineTo(X(x), y); g.lineTo(X(LANE_L - 1), H + 20); g.closePath(); },
      // only along the new parts: straight stretches of the usual wall keep their own look (and pads)
      rim() {
        g.beginPath();
        for (let i = 1; i < pts.length; i++) {
          const [y0, x0] = pts[i - 1], [y1, x1] = pts[i];
          if (x0 <= LANE_L && x1 <= LANE_L) continue;
          g.moveTo(X(x0), y0); g.lineTo(X(x1), y1);
        }
      },
    });
  }
  for (const P of A.stones) {
    const poly = () => { g.beginPath(); P.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); };
    pieces.push({ stone: true, path: poly, rim: poly });
  }
  for (const p of pieces) {
    // shadow the mass throws onto the floor
    g.save(); p.path(); g.shadowColor = 'rgba(20,16,50,.45)'; g.shadowBlur = p.stone ? 10 : 18; g.shadowOffsetY = p.stone ? 8 : 6; g.fillStyle = T.wallDark; g.fill(); g.restore();
    g.save(); p.path(); g.clip();
    g.fillStyle = pat; g.fillRect(0, 0, W, H);
    if (p.stone) { g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(0, 0, W, H); }
    else {
      const dk = g.createLinearGradient(p.x0, 0, p.x0 + p.fade * 150, 0);
      dk.addColorStop(0, 'rgba(20,16,50,.45)'); dk.addColorStop(1, 'rgba(20,16,50,.05)');
      g.fillStyle = dk; g.fillRect(0, 0, W, H);
    }
    g.restore();
    // chunky rim: navy outline, the wall colour, a light top bevel
    g.lineJoin = 'round'; g.lineCap = 'round';
    p.rim(); g.strokeStyle = PAL.navy; g.lineWidth = p.stone ? 7 : 11; g.stroke();
    p.rim(); g.strokeStyle = T.wallDark; g.lineWidth = p.stone ? 4.5 : 7; g.stroke();
    p.rim(); g.strokeStyle = T.wall; g.lineWidth = p.stone ? 2 : 3.5; g.stroke();
    g.save(); g.translate(p.stone ? 0 : 1.5 * (p.fade || 1), -1.5); p.rim(); g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 1.5; g.stroke(); g.restore();
  }
  // Stones are one-way (sim.js wallContact): shots fly up through them and bounce only off the top. Each gets a
  // tunnel through its middle, dark inside with an arrow pointing up, and its top edges in the bounce-pad green.
  for (const P of A.stones) {
    const cx = P.reduce((a, q) => a + q[0], 0) / P.length, cy = P.reduce((a, q) => a + q[1], 0) / P.length;
    const xs = P.map((q) => q[0]), ys = P.map((q) => q[1]), w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
    const thin = Math.min(w, h) < 20;   // a fin: too thin for an opening, the arrow alone says it
    if (!thin) {
      const sc = 0.55, hole = () => { g.beginPath(); P.forEach(([x, y], i) => { const X = cx + (x - cx) * sc, Y = cy + (y - cy) * sc + 2; if (i) g.lineTo(X, Y); else g.moveTo(X, Y); }); g.closePath(); };
      const dk = g.createLinearGradient(0, cy - h * 0.3, 0, cy + h * 0.3);
      dk.addColorStop(0, '#07061C'); dk.addColorStop(1, '#2A2260');
      hole(); g.fillStyle = dk; g.fill();
      hole(); g.strokeStyle = PAL.navy; g.lineWidth = 2.5; g.stroke();
    }
    // the up arrow
    const ah = Math.min(14, Math.max(9, h * 0.32));
    g.strokeStyle = thin ? 'rgba(255,255,255,.8)' : 'rgba(124,255,208,.85)'; g.lineWidth = 2.5; g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(cx - ah * 0.55, cy + ah * 0.2); g.lineTo(cx, cy - ah * 0.45); g.lineTo(cx + ah * 0.55, cy + ah * 0.2); g.stroke();
    // top edges (outward normal pointing up): the side that bounces
    g.beginPath();
    for (let i = 0; i < P.length; i++) {
      const [ax, ay] = P[i], [bx, by] = P[(i + 1) % P.length], el = Math.hypot(bx - ax, by - ay);
      if ((ax - bx) / el < -0.35) { g.moveTo(ax, ay); g.lineTo(bx, by); }   // outward normal (ey, -ex)/el has ny < -0.35
    }
    g.strokeStyle = '#7CFFD0'; g.lineWidth = 3; g.stroke();
  }
  arenaCache.set(key, c);
  return c;
}
function drawArena(ctx, st) {
  if (!st.walls) return;
  ctx.drawImage(arenaArt(THEMES[st.def.theme % THEMES.length], st.walls), 0, 0, W, H);
}

// the wall behind a boss: the ceiling stone repeated up to the top of the stage, darker toward the top,
// so the machine reads as standing in the arena instead of in front of the scenery
const backdrops = new Map();
function drawBossBackdrop(ctx, st) {
  const T = THEMES[st.def.theme % THEMES.length], top = FORT_Y - 60;
  let c = backdrops.get(T.key);
  if (!c) {
    c = document.createElement('canvas'); c.width = LANE_R - LANE_L; c.height = top + 8;
    const g = c.getContext('2d'), ceil = ceilingArt(T);
    for (let y = top - 56; y > -64; y -= 56) g.drawImage(ceil, 0, y, c.width, 64);
    const sh = g.createLinearGradient(0, 0, 0, c.height);
    sh.addColorStop(0, 'rgba(14,16,48,.72)'); sh.addColorStop(1, 'rgba(14,16,48,.35)');
    g.fillStyle = sh; g.fillRect(0, 0, c.width, c.height);
    backdrops.set(T.key, c);
  }
  ctx.drawImage(c, LANE_L, 0);
}
function drawCeiling(ctx, st, now) {
  // block rooms have no fort: a bouncy ceiling along the top
  const T = THEMES[st.def.theme % THEMES.length], top = topY(st);
  ctx.drawImage(ceilingArt(T), LANE_L, top - 60, LANE_R - LANE_L, 64);
  if (!st.noFort) {
    // a boss room: this strip is the foot of the wall behind the boss, in its shadow; the floor darkens toward it
    const g = ctx.createLinearGradient(0, top - 60, 0, top + 4);
    g.addColorStop(0, 'rgba(14,16,48,.6)'); g.addColorStop(1, 'rgba(14,16,48,.32)');
    ctx.fillStyle = g; ctx.fillRect(LANE_L, top - 60, LANE_R - LANE_L, 64);
    const fl = ctx.createLinearGradient(0, top + 4, 0, top + 70);
    fl.addColorStop(0, 'rgba(14,16,48,.38)'); fl.addColorStop(1, 'rgba(14,16,48,0)');
    ctx.fillStyle = fl; ctx.fillRect(LANE_L, top + 4, LANE_R - LANE_L, 66);
  }
  if (now && art('ceiling/' + T.key)) arenaLights(ctx, T.key, artLights('ceiling/' + T.key), now);
  const p = st.topPad;
  if (p) {
    // the only bouncy part of the ceiling
    const hit = st.padFlash && st.padFlash.T > now;
    if (drawCeilingPad(ctx, p, now, hit, top)) return;
    ctx.fillStyle = `rgba(124,255,208,${0.12 + 0.07 * Math.sin(now * 4)})`; ctx.fillRect(p.x0, top, p.x1 - p.x0, 24);
    drawRail(ctx, (p.x0 + p.x1) / 2, top - 6, p.x1 - p.x0, 0, 'down', hit);
  }
}


// ---------- bosses: every one has its own look, drawn once and reused ----------
const bossArts = new Map();
export function bossArt(id) {
  if (bossArts.has(id)) return bossArts.get(id);
  const w = 330, h = 150, k = 2;
  const c = document.createElement('canvas'); c.width = w * k; c.height = h * k; c.w = w; c.h = h;
  const g = c.getContext('2d'); g.scale(k, k); g.lineJoin = 'round'; g.lineCap = 'round';
  const file = art('boss/' + id);
  if (file) { drawArt(g, file, 0, 0, w, h); bossArts.set(id, c); return c; }
  const cx = w / 2, by = h - 6;                      // bottom centre of the boss
  const N = PAL.navy;
  const grad = (y0, y1, a, b2) => { const gr = g.createLinearGradient(0, y0, 0, y1); gr.addColorStop(0, a); gr.addColorStop(1, b2); return gr; };
  const blob = (path, fill, lw = 5) => { g.beginPath(); path(); g.fillStyle = fill; g.fill(); g.strokeStyle = N; g.lineWidth = lw; g.stroke(); };
  const eye = (x, y, r, iris = '#1D2147', white = '#FFFFFF', glow) => {
    if (glow) { g.shadowColor = glow; g.shadowBlur = 10; }
    g.fillStyle = white; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); g.shadowBlur = 0;
    g.strokeStyle = N; g.lineWidth = 2.5; g.stroke();
    if (iris) { g.fillStyle = iris; g.beginPath(); g.arc(x + r * 0.15, y + r * 0.1, r * 0.5, 0, Math.PI * 2); g.fill(); g.fillStyle = 'rgba(255,255,255,.85)'; g.beginPath(); g.arc(x - r * 0.15, y - r * 0.25, r * 0.18, 0, Math.PI * 2); g.fill(); }
  };
  const brow = (x, y, len, ang) => { g.strokeStyle = N; g.lineWidth = 5; g.beginPath(); g.moveTo(x - Math.cos(ang) * len / 2, y - Math.sin(ang) * len / 2); g.lineTo(x + Math.cos(ang) * len / 2, y + Math.sin(ang) * len / 2); g.stroke(); };
  const shine = (x, y, rw, rh) => { g.fillStyle = 'rgba(255,255,255,.35)'; g.beginPath(); g.ellipse(x, y, rw, rh, -0.4, 0, Math.PI * 2); g.fill(); };
  if (id === 'gatekeeper') {
    for (const sx of [-1, 1]) blob(() => { g.moveTo(cx + sx * 70, 60); g.quadraticCurveTo(cx + sx * 140, 40, cx + sx * 130, 4); g.quadraticCurveTo(cx + sx * 115, 40, cx + sx * 55, 70); g.closePath(); }, '#F3E6C8', 4);
    blob(() => roundRect(g, cx - 110, 30, 220, by - 30, 26), grad(30, by, '#B9BFCF', '#6E7690'));
    g.strokeStyle = 'rgba(30,30,60,.25)'; g.lineWidth = 2; for (let y = 50; y < by - 10; y += 22) { g.beginPath(); g.moveTo(cx - 104, y); g.lineTo(cx + 104, y); g.stroke(); }
    eye(cx - 42, 66, 14, '#C0392B'); eye(cx + 42, 66, 14, '#C0392B'); brow(cx - 42, 46, 34, 0.35); brow(cx + 42, 46, 34, -0.35);
    g.fillStyle = '#1D2147'; roundRect(g, cx - 50, 92, 100, 44, 10); g.fill();
    g.strokeStyle = '#9AA3B5'; g.lineWidth = 4; for (let x = cx - 38; x <= cx + 38; x += 19) { g.beginPath(); g.moveTo(x, 94); g.lineTo(x, 134); g.stroke(); }
  } else if (id === 'broodmother') {
    g.strokeStyle = N; g.lineWidth = 6;
    for (const sx of [-1, 1]) for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(cx + sx * 50, 80 + i * 12); g.quadraticCurveTo(cx + sx * (110 + i * 10), 30 + i * 18, cx + sx * (130 + i * 6), by - 6 + i * 2); g.stroke(); }
    g.strokeStyle = '#B07CE8'; g.lineWidth = 3;
    for (const sx of [-1, 1]) for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(cx + sx * 50, 80 + i * 12); g.quadraticCurveTo(cx + sx * (110 + i * 10), 30 + i * 18, cx + sx * (130 + i * 6), by - 6 + i * 2); g.stroke(); }
    blob(() => g.ellipse(cx, 88, 82, 58, 0, 0, Math.PI * 2), grad(30, 146, '#C79BFF', '#6A2FB8'));
    g.fillStyle = 'rgba(255,255,255,.18)'; for (let i = 0; i < 3; i++) { g.beginPath(); g.ellipse(cx, 70 + i * 22, 60 - i * 8, 6, 0, 0, Math.PI * 2); g.fill(); }
    for (const [x, y, r] of [[-30, 70, 9], [0, 62, 12], [30, 70, 9], [-18, 92, 7], [18, 92, 7], [0, 108, 6]]) eye(cx + x, y, r, null, '#FF4F6E', '#FF4F6E');
  } else if (id === 'twins') {
    g.strokeStyle = '#8E97AA'; g.lineWidth = 5; g.setLineDash([8, 6]); g.beginPath(); g.moveTo(cx - 40, 90); g.lineTo(cx + 40, 90); g.stroke(); g.setLineDash([]);
    for (const [sx, a, b2] of [[-1, '#FF8A8A', '#C0392B'], [1, '#8AC4FF', '#2E6FC0']]) {
      const x = cx + sx * 72;
      blob(() => g.arc(x, 88, 54, 0, Math.PI * 2), grad(34, 142, a, b2));
      g.fillStyle = '#FFC83D'; g.strokeStyle = N; g.lineWidth = 3; g.beginPath(); g.moveTo(x - 26, 40); g.lineTo(x - 22, 20); g.lineTo(x - 10, 32); g.lineTo(x, 14); g.lineTo(x + 10, 32); g.lineTo(x + 22, 20); g.lineTo(x + 26, 40); g.closePath(); g.fill(); g.stroke();
      eye(x - 18, 84, 11); eye(x + 18, 84, 11); brow(x - 18, 68, 20, sx * 0.3); brow(x + 18, 68, 20, -sx * 0.3);
      shine(x - 28, 60, 12, 7);
    }
  } else if (id === 'warden') {
    for (const sx of [-1, 1]) blob(() => g.ellipse(cx + sx * 92, by - 30, 50, 32, 0, 0, Math.PI * 2), grad(90, 146, '#D5DBE6', '#6E7690'));
    blob(() => { g.moveTo(cx - 80, by); g.lineTo(cx - 80, 60); g.quadraticCurveTo(cx, -10, cx + 80, 60); g.lineTo(cx + 80, by); g.closePath(); }, grad(20, 146, '#E6EAF2', '#7D8799'));
    blob(() => { g.moveTo(cx, 18); g.quadraticCurveTo(cx + 30, -6, cx + 50, 14); g.quadraticCurveTo(cx + 26, 8, cx + 8, 30); g.closePath(); }, '#E0402E', 3);
    g.fillStyle = '#16204F'; roundRect(g, cx - 62, 64, 124, 22, 10); g.fill();
    g.shadowColor = '#7FE0FF'; g.shadowBlur = 12; g.fillStyle = '#7FE0FF'; roundRect(g, cx - 54, 70, 108, 9, 4); g.fill(); g.shadowBlur = 0;
    g.strokeStyle = 'rgba(30,30,60,.3)'; g.lineWidth = 3; for (let x = cx - 40; x <= cx + 40; x += 20) { g.beginPath(); g.moveTo(x, 96); g.lineTo(x, by - 8); g.stroke(); }
    shine(cx - 40, 40, 18, 8);
  } else if (id === 'pyre') {
    for (const [x, hh, col] of [[-36, 52, '#FF7A2E'], [0, 70, '#FFB13A'], [36, 52, '#FF7A2E']]) blob(() => { g.moveTo(cx + x - 22, 52); g.quadraticCurveTo(cx + x - 26, 52 - hh * 0.6, cx + x, 52 - hh); g.quadraticCurveTo(cx + x + 26, 52 - hh * 0.6, cx + x + 22, 52); g.closePath(); }, col, 4);
    blob(() => { g.moveTo(cx - 120, by); g.quadraticCurveTo(cx - 110, 40, cx, 36); g.quadraticCurveTo(cx + 110, 40, cx + 120, by); g.closePath(); }, grad(36, 146, '#5A2A24', '#24100E'));
    g.strokeStyle = '#FF9A3A'; g.lineWidth = 3; g.beginPath(); g.moveTo(cx - 90, 120); g.lineTo(cx - 60, 100); g.lineTo(cx - 70, 80); g.moveTo(cx + 90, 118); g.lineTo(cx + 64, 104); g.lineTo(cx + 76, 84); g.stroke();
    eye(cx - 34, 78, 13, '#FF5A1F', '#FFE16B', '#FFB13A'); eye(cx + 34, 78, 13, '#FF5A1F', '#FFE16B', '#FFB13A');
    g.fillStyle = '#FF7A2E'; g.beginPath(); g.moveTo(cx - 34, 108); g.quadraticCurveTo(cx, 128, cx + 34, 108); g.quadraticCurveTo(cx, 118, cx - 34, 108); g.fill();
  } else if (id === 'frostking') {
    blob(() => roundRect(g, cx - 92, 44, 184, by - 44, 40), grad(44, 146, '#D9F4FF', '#5FA8D6'));
    g.fillStyle = '#BFE9FF'; g.strokeStyle = N; g.lineWidth = 4;
    g.beginPath(); g.moveTo(cx - 70, 52); for (const [x, y] of [[-58, 8], [-40, 40], [-20, 0], [0, 36], [20, 0], [40, 40], [58, 8], [70, 52]]) g.lineTo(cx + x, y); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#FFFFFF'; g.beginPath(); g.moveTo(cx - 60, 106); for (let i = 0; i <= 6; i++) { g.lineTo(cx - 60 + i * 20, 106 + (i % 2 ? 34 : 4)); } g.lineTo(cx + 60, 106); g.closePath(); g.fill(); g.stroke();
    eye(cx - 32, 80, 12, '#2E6FC0'); eye(cx + 32, 80, 12, '#2E6FC0'); brow(cx - 32, 64, 26, 0.25); brow(cx + 32, 64, 26, -0.25);
    shine(cx - 56, 62, 14, 8);
  } else if (id === 'stormidol') {
    for (const sx of [-1, 1]) blob(() => roundRect(g, cx + sx * 96 - 18, 60, 36, by - 60, 10), grad(60, 146, '#8E86D8', '#3D3590'));
    blob(() => roundRect(g, cx - 72, 10, 144, by - 10, 14), grad(10, 146, '#A79FF0', '#3D3590'));
    g.strokeStyle = 'rgba(20,16,50,.3)'; g.lineWidth = 3; for (const y of [44, 100]) { g.beginPath(); g.moveTo(cx - 66, y); g.lineTo(cx + 66, y); g.stroke(); }
    eye(cx - 30, 28, 10, null, '#FFE16B', '#FFE16B'); eye(cx + 30, 28, 10, null, '#FFE16B', '#FFE16B');
    g.shadowColor = '#FFE16B'; g.shadowBlur = 12; g.fillStyle = '#FFE16B'; g.strokeStyle = N; g.lineWidth = 3;
    g.beginPath(); g.moveTo(cx + 8, 50); g.lineTo(cx - 18, 82); g.lineTo(cx - 2, 82); g.lineTo(cx - 12, 116); g.lineTo(cx + 20, 76); g.lineTo(cx + 4, 76); g.closePath(); g.fill(); g.shadowBlur = 0; g.stroke();
  } else if (id === 'shade') {
    g.globalAlpha = 0.92;
    blob(() => { g.moveTo(cx - 100, by); g.quadraticCurveTo(cx - 110, 20, cx, 14); g.quadraticCurveTo(cx + 110, 20, cx + 100, by); for (let i = 0; i <= 8; i++) g.quadraticCurveTo(cx + 100 - i * 25 + 12, by - 18, cx + 100 - (i + 1) * 25 + 25 - 25, by); g.closePath(); }, grad(14, 146, '#5A3A8E', '#140A28'));
    g.globalAlpha = 1;
    eye(cx - 34, 72, 13, null, '#F2F0FF', '#C9B8FF'); eye(cx + 34, 72, 13, null, '#F2F0FF', '#C9B8FF');
    g.strokeStyle = '#C9B8FF'; g.lineWidth = 3; g.beginPath(); g.arc(cx, 104, 18, 0.2, Math.PI - 0.2); g.stroke();
  } else if (id === 'colossus') {
    blob(() => roundRect(g, cx - 130, 70, 260, by - 70, 24), grad(70, 146, '#A9825A', '#5E4024'));
    blob(() => roundRect(g, cx - 76, 12, 152, by - 22, 22), grad(12, 140, '#C39A6E', '#6E4C2A'));
    g.fillStyle = '#5FB34A'; g.strokeStyle = N; g.lineWidth = 4; g.beginPath(); g.moveTo(cx - 76, 34); g.quadraticCurveTo(cx - 40, 2, cx, 18); g.quadraticCurveTo(cx + 40, 2, cx + 76, 34); g.lineTo(cx + 76, 24); g.quadraticCurveTo(cx, -4, cx - 76, 24); g.closePath(); g.fill(); g.stroke();
    eye(cx - 26, 62, 8, null, '#FF5A3A', '#FF5A3A'); eye(cx + 26, 62, 8, null, '#FF5A3A', '#FF5A3A'); brow(cx, 48, 90, 0);
    g.fillStyle = '#1D2147'; roundRect(g, cx - 40, 92, 80, 24, 6); g.fill(); g.fillStyle = '#E8DCC0'; for (let x = cx - 34; x < cx + 34; x += 14) { g.fillRect(x, 92, 8, 9); }
  } else if (id === 'siege') {
    const R = 64, teeth = 12;
    blob(() => { for (let i = 0; i < teeth * 2; i++) { const a = (i / (teeth * 2)) * Math.PI * 2, rr = i % 2 ? R : R + 14; g.lineTo(cx + Math.cos(a) * rr, 80 + Math.sin(a) * rr); } g.closePath(); }, grad(2, 158, '#D9A066', '#7A4A1E'));
    blob(() => g.arc(cx, 80, 40, 0, Math.PI * 2), grad(40, 120, '#B8C0D0', '#5E687D'));
    eye(cx, 80, 18, '#1D2147', '#FF4F4F', '#FF4F4F');
    g.fillStyle = N; for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; g.beginPath(); g.arc(cx + Math.cos(a) * 32, 80 + Math.sin(a) * 32, 3, 0, Math.PI * 2); g.fill(); }
  } else if (id === 'hive') {
    blob(() => { g.moveTo(cx - 120, by); g.quadraticCurveTo(cx - 120, 10, cx, 8); g.quadraticCurveTo(cx + 120, 10, cx + 120, by); g.closePath(); }, grad(8, 146, '#FFD86B', '#C28A00'));
    g.save(); g.beginPath(); g.moveTo(cx - 118, by - 2); g.quadraticCurveTo(cx - 118, 12, cx, 10); g.quadraticCurveTo(cx + 118, 12, cx + 118, by - 2); g.closePath(); g.clip();
    g.strokeStyle = 'rgba(110,60,0,.35)'; g.lineWidth = 2;
    for (let y = 30; y < by; y += 18) for (let x = cx - 110 + ((y / 18) % 2) * 10; x < cx + 110; x += 20) { g.beginPath(); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; g.lineTo(x + Math.cos(a) * 8, y + Math.sin(a) * 8); } g.closePath(); g.stroke(); }
    for (const y of [70, 104]) { g.fillStyle = 'rgba(70,40,10,.45)'; g.fillRect(cx - 118, y, 236, 10); }
    g.restore();
    eye(cx - 34, 56, 18, '#000', '#1D2147'); eye(cx + 34, 56, 18, '#000', '#1D2147');
    g.strokeStyle = N; g.lineWidth = 4; for (const sx of [-1, 1]) { g.beginPath(); g.moveTo(cx + sx * 20, 22); g.quadraticCurveTo(cx + sx * 30, 0, cx + sx * 44, 4); g.stroke(); }
  } else {
    // the heart of the horde
    blob(() => { g.moveTo(cx, by - 4); g.bezierCurveTo(cx - 150, 70, cx - 90, -10, cx, 36); g.bezierCurveTo(cx + 90, -10, cx + 150, 70, cx, by - 4); g.closePath(); }, grad(10, 146, '#FF6E8E', '#A01840'), 6);
    g.strokeStyle = 'rgba(80,0,30,.45)'; g.lineWidth = 3;
    for (const [x0, y0, x1, y1] of [[-40, 50, -70, 90], [-40, 50, -20, 100], [40, 50, 70, 86], [40, 50, 16, 110]]) { g.beginPath(); g.moveTo(cx + x0, y0); g.quadraticCurveTo(cx + (x0 + x1) / 2 + 10, (y0 + y1) / 2, cx + x1, y1); g.stroke(); }
    eye(cx - 28, 72, 12, '#A01840'); eye(cx + 28, 72, 12, '#A01840'); shine(cx - 60, 40, 18, 10);
  }
  bossArts.set(id, c);
  return c;
}

// ---------- machine bosses (rendered in Blender as layers that line up: core, cover, hull) ----------
// The pictures cover BOSS_BOX game units at full size, the hull's front edge on the ground BOSS_ORIGIN of the way
// down (tools/blender/render.py); the game draws them at BOSS_DRAW scale so the whole machine fits above the field.
// Layers: boss/<id>-core (behind), -cover (gate, doors, lid: moved by how open the core is), -hull (-hull-1, -hull-2:
// more broken in later phases). On top: cracks that spread as it loses health, smoke and sparks late in the fight.
const BOSS_BOX = [420, 310], BOSS_ORIGIN = 0.86, BOSS_DRAW = 0.66;
const tints = new Map();
function tinted(img, col) {   // the picture's solid part in one colour (outline, hit flash)
  const id = img.src + '|' + col;
  let c = tints.get(id);
  if (c) return c;
  c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height), px = d.data, [r, gg, b] = [1, 3, 5].map((i) => parseInt(col.slice(i, i + 2), 16));
  for (let i = 0; i < px.length; i += 4) { const on = px[i + 3] > 170; px[i] = r; px[i + 1] = gg; px[i + 2] = b; px[i + 3] = on ? 255 : 0; }
  g.putImageData(d, 0, 0);
  tints.set(id, c);
  return c;
}
// the hull with its navy outline baked in (one drawImage a frame instead of nine)
const outlined = new Map();
function outlinedHull(img) {
  let c = outlined.get(img.src);
  if (c) return c;
  const k = img.naturalWidth / BOSS_BOX[0], pad = Math.ceil(5.5 * k);
  c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
  const g = c.getContext('2d'), ol = tinted(img, '#1D2147');
  // soft drop shadow down and to the right, like the blocks'
  g.globalAlpha = 0.28; g.drawImage(ol, 5 * k, 10 * k); g.globalAlpha = 1;
  for (let a = 0; a < 12; a++) g.drawImage(ol, Math.cos(a * Math.PI / 6) * pad, Math.sin(a * Math.PI / 6) * pad);
  // a flatter, brighter, more saturated finish so the render sits with the game's cartoon look
  g.filter = 'saturate(1.35) contrast(1.12) brightness(1.06)';
  g.drawImage(img, 0, 0);
  g.filter = 'none';
  // a light rim along the top edges
  g.globalCompositeOperation = 'source-atop';
  const rim = g.createLinearGradient(0, 0, 0, c.height); rim.addColorStop(0, 'rgba(255,255,255,.16)'); rim.addColorStop(0.45, 'rgba(255,255,255,0)');
  g.fillStyle = rim; g.fillRect(0, 0, c.width, c.height);
  g.globalCompositeOperation = 'source-over';
  if (outlined.size > 8) outlined.delete(outlined.keys().next().value);
  outlined.set(img.src, c);
  return c;
}
// cracks over the hull, more of them the less health it has (level 1-3), kept inside its outline
const crackCache = new Map();
function hullCracks(img, level, seed) {
  const id = img.src + '|' + level;
  let c = crackCache.get(id);
  if (c) return c;
  c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
  const g = c.getContext('2d'), k = img.naturalWidth / BOSS_BOX[0];
  let q = seed;
  const rnd = () => { q = (q * 16807) % 2147483647; return q / 2147483647; };
  g.lineCap = 'round'; g.lineJoin = 'round';
  for (let i = 0; i < level * 5; i++) {
    let x = (110 + rnd() * 200) * k, y = (90 + rnd() * 150) * k, a = rnd() * Math.PI * 2;
    const pts = [[x, y]];
    for (let s = 0; s < 4 + level; s++) { a += (rnd() - 0.5) * 1.6; const l = (8 + rnd() * 16) * k; x += Math.cos(a) * l; y += Math.sin(a) * l; pts.push([x, y]); }
    for (const [w, col] of [[3.2 * k, 'rgba(20,16,50,.75)'], [1.2 * k, 'rgba(255,255,255,.25)']]) {
      g.strokeStyle = col; g.lineWidth = w; g.beginPath(); pts.forEach(([px, py], j) => (j ? g.lineTo(px, py) : g.moveTo(px, py))); g.stroke();
    }
  }
  g.globalCompositeOperation = 'destination-in'; g.drawImage(img, 0, 0);
  crackCache.set(id, c);
  return c;
}
const isMachine = (st) => !!(st.machine && st.def.boss && art(`boss/${st.def.boss}-hull`));
// a boss's layers come in a version for each floor it fights on (boss/<id>-hull@frost ...); else the plain one
function bossLayer(boss, name, phase) {
  for (const t of padTheme ? ['@' + padTheme, ''] : ['']) {
    for (let p = phase; p >= 1; p--) { const a = art(`boss/${boss}-${name}-${p}${t}`); if (a) return a; }
    const a = art(`boss/${boss}-${name}${t}`) || (name === 'cover' ? art(`boss/${boss}-gate${t}`) : null);
    if (a) return a;
  }
  return null;
}
function drawMachineAt(ctx, st, now, cx, ghost) {
  const f = st.fort, M = st.machine, boss = st.def.boss, D = M.def.art || {}, c = M.core;
  const scale = D.scale || BOSS_DRAW, w = BOSS_BOX[0] * scale, h = BOSS_BOX[1] * scale;
  const shake = M.trans > 0 ? Math.sin(now * 70) * 3 * Math.min(1, M.trans) : 0;
  const x = cx - w / 2 + shake, y = FORT_Y + 10 - BOSS_ORIGIN * h + Math.sin(now * 1.6) * 1.5;
  const T = THEMES[st.def.theme % THEMES.length];
  const hull = bossLayer(boss, 'hull', st.phase), cover = gradeArt(bossLayer(boss, 'cover', st.phase), T, 0.3, 0.14), core = bossLayer(boss, 'core', st.phase);
  if (ghost) { ctx.save(); ctx.globalAlpha = 0.32 + 0.12 * Math.sin(now * 9 + cx); }
  // the core glows brighter while it is open (a charging core builds up its glow)
  if (core) {
    ctx.drawImage(core, x, y, w, h);
    const glow = c.mode === 'charge' ? Math.max(M.openK, M.charge * 0.6) : M.openK;
    if (!ghost && (glow > 0.05 || M.coreFlash > 0)) {
      const cores = c.mode === 'alternate' ? [[-c.dx, M.alt === 0], [c.dx, M.alt === 1]] : [[c.mode === 'gap' ? M.gapX : c.dx || 0, true]];
      for (const [dx, on] of cores) {
        if (!on) continue;
        const gx = cx + dx, gy = y + (D.coreY || 0.6) * h, g = ctx.createRadialGradient(gx, gy, 2, gx, gy, 46);
        const a = 0.25 * glow + 0.5 * M.coreFlash + 0.12 * glow * Math.sin(now * 8);
        g.addColorStop(0, `rgba(${D.glow || '255,230,120'},${a})`); g.addColorStop(1, `rgba(${D.glow || '255,230,120'},0)`);
        ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = g; ctx.fillRect(gx - 50, gy - 50, 100, 100); ctx.restore();
      }
    }
  }
  // the cover: how it moves depends on the machine (a gate lifts, doors part, a lid fades, an iris shrinks).
  // Most covers sit inside the hull's opening; one that stands in front of it (art.coverFront) is drawn after it.
  const drawCover = () => {
  if (cover) {
    const k = c.mode === 'alternate' ? 0 : M.openK, rattle = c.mode === 'timer' && !M.exposed && M.t > 0 && M.t < 0.8 ? Math.sin(now * 60) * 1.5 : 0;
    const kind = c.cover || 'lift';
    if (kind === 'lift') ctx.drawImage(cover, x + rattle, y - k * (D.lift || 88) * scale, w, h);
    else if (kind === 'split' || c.mode === 'alternate') {
      // two doors: in 'alternate' each half belongs to one core and opens on its own
      for (const side of [0, 1]) {
        const open = c.mode === 'alternate' ? (M.alt === side ? M.openK : 0) : k, dir = side ? 1 : -1;
        ctx.save(); ctx.beginPath(); ctx.rect(side ? cx : x - 40, y - 10, w / 2 + 40, h + 20); ctx.clip();
        ctx.drawImage(cover, x + rattle + dir * open * (D.slide || 34) * scale, y, w, h); ctx.restore();
      }
    } else if (kind === 'fade') { ctx.save(); ctx.globalAlpha *= 1 - 0.9 * k; ctx.drawImage(cover, x + rattle, y, w, h); ctx.restore(); }
    else if (kind === 'iris') {
      const s = 1 - 0.85 * k, ox = cx, oy = y + (D.coreY || 0.6) * h;
      ctx.save(); ctx.translate(ox, oy); ctx.scale(s, s); ctx.translate(-ox, -oy); ctx.drawImage(cover, x, y, w, h); ctx.restore();
    } else if (kind === 'spin') {   // a gear shield in front of the core turns so its gap follows M.gapX
      const ox = cx, oy = y + (D.coreY || 0.6) * h, ang = -Math.asin(Math.max(-1, Math.min(1, M.gapX / (c.range || 1))));
      ctx.save(); ctx.translate(ox, oy); ctx.rotate(ang); ctx.translate(-ox, -oy); ctx.drawImage(cover, x, y, w, h); ctx.restore();
    }
  }
  };
  if (!D.coverFront) drawCover();
  // the hull with its outline, cracks as it weakens, a white flash when hit
  const ratio = Math.max(0, f.hp / f.maxHp), crack = ratio < 0.25 ? 3 : ratio < 0.5 ? 2 : ratio < 0.8 ? 1 : 0;
  ctx.drawImage(gradeArt(outlinedHull(hull), T, 0.42, 0.16), x, y, w, h);
  if (crack) ctx.drawImage(hullCracks(hull, crack, boss.length * 7919 + 13), x, y, w, h);
  if (!ghost && (f.flash > 0.05 || M.trans > 0)) {
    ctx.globalAlpha = Math.max(f.flash * 0.35, M.trans > 0 ? 0.25 + 0.25 * Math.sin(now * 30) : 0);
    ctx.drawImage(tinted(hull, '#FFFFFF'), x, y, w, h); ctx.globalAlpha = 1;
  }
  if (D.coverFront) drawCover();
  if (ghost) { ctx.restore(); return; }
  // smoke from the top late in the fight, sparks now and then once it is damaged
  if (st.phase >= 1 && !QUALITY.low) {
    for (const sx of (D.smoke || [-60, 40]).slice(0, st.phase)) {
      for (let k = 0; k < 4; k++) {
        const t = (now * 0.5 + k / 4 + sx * 0.01) % 1;
        ctx.fillStyle = `rgba(50,46,70,${0.35 * (1 - t)})`;
        ctx.beginPath(); ctx.arc(cx + sx * scale + Math.sin(k * 2.3 + now) * 8 * t, y + h * 0.18 - t * 60, 7 + t * 14, 0, Math.PI * 2); ctx.fill();
      }
    }
    const sp = (now * 1.7) % 1;
    if (sp < 0.25) {
      const sx = cx + Math.sin(Math.floor(now * 1.7) * 12.9) * w * 0.3, sy = y + h * (0.35 + 0.3 * Math.abs(Math.sin(Math.floor(now * 1.7) * 7.1)));
      ctx.strokeStyle = `rgba(255,220,120,${1 - sp * 4})`; ctx.lineWidth = 2;
      ctx.beginPath(); for (let k = 0; k < 5; k++) { const a = k * 1.3 + now; ctx.moveTo(sx, sy); ctx.lineTo(sx + Math.cos(a) * 10 * (1 + sp * 4), sy + Math.sin(a) * 10 * (1 + sp * 4)); } ctx.stroke();
    }
  }
}
// a machine fills the top of the arena: its health and next move are a card on the ceiling, on the side it is not on
// The boss's health: a plain bar (no move card, no numbers), with marks where its next forms begin.
function drawMachineCard(ctx, st) {
  const f = st.fort, left = f.x >= W / 2, cx = left ? 84 : W - 84, cy = FORT_Y - 48, bw = 120, bh = 12;
  const shown = Math.max(0, f.shownHp / f.maxHp), lag = Math.max(0, f.lagHp / f.maxHp), bx = cx - bw / 2, by = cy - bh / 2;
  ctx.fillStyle = PAL.navy; roundRect(ctx, bx - 4, by - 4, bw + 8, bh + 8, 10); ctx.fill();
  ctx.fillStyle = '#2A2F66'; roundRect(ctx, bx, by, bw, bh, 6); ctx.fill();
  if (lag > 0) { ctx.fillStyle = '#FFFFFF'; roundRect(ctx, bx, by, Math.max(12, bw * lag), bh, 6); ctx.fill(); }
  if (shown > 0) { const g = ctx.createLinearGradient(0, by, 0, by + bh); g.addColorStop(0, '#C9A8FF'); g.addColorStop(1, '#7B4FFF'); ctx.fillStyle = g; roundRect(ctx, bx, by, Math.max(12, bw * shown), bh, 6); ctx.fill(); }
  for (const p of BOSSES[st.def.boss].phases.slice(1)) { ctx.fillStyle = PAL.navy; ctx.fillRect(bx + bw * p.at - 1, by - 2, 2, bh + 4); }
  // under the bar: FLAWLESS while nothing has hurt you this fight, CHAMPION for the red variant
  let ly = by + bh + 14;
  for (const [on, word] of [[st.flawless, 'FLAWLESS'], [st.champion, 'CHAMPION']]) {
    if (!on) continue;
    const img = cardTags[word] || (cardTags[word] = textImage(word, 12, { stroke: 3 }));
    ctx.drawImage(img, cx - img.w / 2, ly - img.h / 2, img.w, img.h); ly += 15;
  }
}
const cardTags = {};
function drawMachine(ctx, st, now) {
  const f = st.fort, M = st.machine;
  if (st.champion) {   // a Champion glows red
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(f.x, FORT_Y - 60, 30, f.x, FORT_Y - 60, f.w * 0.75);
    g.addColorStop(0, `rgba(255,40,40,${(0.28 + 0.12 * Math.sin(now * 4)).toFixed(2)})`); g.addColorStop(1, 'rgba(255,40,40,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(f.x, FORT_Y - 60, f.w * 0.75, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  }
  // it stands on the floor: a soft shadow where it meets it (decoys too, fainter)
  const sw = BOSS_BOX[0] * ((M.def.art && M.def.art.scale) || BOSS_DRAW) * 0.42;
  for (const dx of M.decoys) contactShadow(ctx, dx, FORT_Y + 14, sw, 18, 0.2);
  contactShadow(ctx, f.x, FORT_Y + 14, sw, 20, 0.5);
  for (const dx of M.decoys) withBossAnim(ctx, st, now, dx, () => drawMachineAt(ctx, st, now, dx, true));
  withBossAnim(ctx, st, now, f.x, () => drawMachineAt(ctx, st, now, f.x, false));
  // a charging core shows how full it is
  if (M.core.mode === 'charge' && M.openK < 0.5) {
    const bw = 70, bx = f.x - bw / 2, by = FORT_Y - 8;
    ctx.fillStyle = 'rgba(20,22,70,.75)'; roundRect(ctx, bx - 2, by - 2, bw + 4, 9, 4); ctx.fill();
    ctx.fillStyle = '#9FB4FF'; roundRect(ctx, bx, by, bw * Math.min(1, M.charge), 5, 3); ctx.fill();
  }
  // a broken part leaves a smoking stump (until it grows back)
  for (const p of M.def.parts || []) {
    if (!M.regrow[p.kind + p.dx] && !(p.intent && M.lost.includes(p.intent))) continue;
    const px = f.x + p.dx, py = p.y;
    ctx.fillStyle = '#2A2440'; ctx.beginPath(); ctx.ellipse(px, py + 6, (p.r || 24) * 0.85, 9, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#4A4060'; ctx.beginPath(); ctx.ellipse(px, py + 3, (p.r || 24) * 0.7, 7, 0, 0, Math.PI * 2); ctx.fill();
    for (let k = 0; k < 3; k++) {
      const t = (now * 0.6 + k / 3) % 1;
      ctx.fillStyle = `rgba(60,55,80,${0.45 * (1 - t)})`;
      ctx.beginPath(); ctx.arc(px + Math.sin(k * 2 + now) * 6, py - t * 46, 6 + t * 10, 0, Math.PI * 2); ctx.fill();
    }
    const rg = M.regrow[p.kind + p.dx];
    if (rg) { ctx.strokeStyle = '#7CF29A'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(px, py, (p.r || 24) * 0.7, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - rg.t / p.regrow)); ctx.stroke(); }
  }
}

function drawFort(ctx, st, now) {
  const f = st.fort;
  if (st.puzzle) {
    const cg = ctx.createLinearGradient(0, 0, 0, FORT_Y + 10);
    cg.addColorStop(0, '#0B0C26'); cg.addColorStop(1, '#262A66');
    ctx.fillStyle = cg; ctx.fillRect(LANE_L - 14, 0, LANE_R - LANE_L + 28, FORT_Y + 6);
    drawPuzzle(ctx, st, now);
    return;
  }
  const boss = st.def.boss;
  const shake = f.shake * 5;
  const ox = (Math.random() - 0.5) * shake, oy = (Math.random() - 0.5) * shake;
  const ratio = Math.max(0, f.hp / f.maxHp);
  ctx.save();
  ctx.translate(ox, oy);
  const top = 46, bot = FORT_Y;
  const FX = f.x, FL = f.x - f.w / 2, FR = f.x + f.w / 2;
  // the chasm on both sides of the fort: soldiers that miss fall in here (a machine boss has the brick ceiling instead)
  if (!isMachine(st)) for (const [x0, x1] of [[LANE_L - 14, FL - 8], [FR + 8, LANE_R + 14]]) {
    if (x1 - x0 < 4) continue;
    const cg = ctx.createLinearGradient(0, 0, 0, bot + 10);
    cg.addColorStop(0, '#0B0C26'); cg.addColorStop(1, '#262A66');
    ctx.fillStyle = cg; ctx.fillRect(x0, 0, x1 - x0, bot + 6);
    ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.fillRect(x0, bot + 2, x1 - x0, 4);
    for (let x = x0 + 6; x < x1 - 6; x += 22) { ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.moveTo(x, bot + 6); ctx.lineTo(x + 11, bot + 16); ctx.lineTo(x + 22, bot + 6); ctx.fill(); }
  }
  const TT = THEMES[st.def.theme % THEMES.length];
  const [main, dark, light] = boss ? TT.boss : TT.fort;
  if (isMachine(st)) drawMachine(ctx, st, now);
  else if (boss) {
    const art = bossArt(boss), bob = Math.sin(now * 2) * 3, pulse = boss === 'heart' ? 1 + 0.035 * Math.sin(now * 6) : 1;
    const aw = art.w * pulse, ah = art.h * pulse;
    ctx.drawImage(art, FX - aw / 2, bot - ah + 4 + bob, aw, ah);
  } else {
  // wall
  ctx.fillStyle = dark; roundRect(ctx, FL - 6, top + 30, FR - FL + 12, bot - top - 26, 12); ctx.fill();
  const wg = ctx.createLinearGradient(0, top + 30, 0, bot);
  wg.addColorStop(0, light); wg.addColorStop(0.3, main); wg.addColorStop(1, dark);
  ctx.fillStyle = wg; roundRect(ctx, FL - 2, top + 30, FR - FL + 4, bot - top - 34, 10); ctx.fill();
  // bricks
  ctx.strokeStyle = 'rgba(0,0,0,.12)'; ctx.lineWidth = 2;
  for (let y = top + 48; y < bot - 8; y += 18) {
    ctx.beginPath(); ctx.moveTo(FL, y); ctx.lineTo(FR, y); ctx.stroke();
    for (let x = FL + ((y / 18) % 2) * 24; x < FR; x += 48) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 18); ctx.stroke(); }
  }
  // towers
  for (const tx of [FL + 26, FR - 26, FX]) {
    const tw = tx === FX ? Math.min(110, f.w * 0.42) : 54, th = tx === FX ? 110 : 84;
    const ty = bot - th - 6;
    ctx.fillStyle = dark; roundRect(ctx, tx - tw / 2 - 3, ty - 3, tw + 6, th + 6, 10); ctx.fill();
    const tg = ctx.createLinearGradient(tx - tw / 2, 0, tx + tw / 2, 0);
    tg.addColorStop(0, light); tg.addColorStop(0.5, main); tg.addColorStop(1, dark);
    ctx.fillStyle = tg; roundRect(ctx, tx - tw / 2, ty, tw, th, 9); ctx.fill();
    for (let k = 0; k < 4; k++) { ctx.fillStyle = k % 2 ? main : light; roundRect(ctx, tx - tw / 2 + k * (tw / 4) + 2, ty - 12, tw / 4 - 4, 16, 4); ctx.fill(); }
    if (boss && tx !== FX) {
      ctx.fillStyle = '#FFE9C2';
      ctx.beginPath(); ctx.moveTo(tx - 18, ty - 8); ctx.quadraticCurveTo(tx - 30, ty - 34, tx - 14, ty - 44); ctx.quadraticCurveTo(tx - 18, ty - 28, tx - 6, ty - 10); ctx.fill();
      ctx.beginPath(); ctx.moveTo(tx + 18, ty - 8); ctx.quadraticCurveTo(tx + 30, ty - 34, tx + 14, ty - 44); ctx.quadraticCurveTo(tx + 18, ty - 28, tx + 6, ty - 10); ctx.fill();
    }
    if (tx === FX) {
      // gate door
      ctx.fillStyle = PAL.navy; roundRect(ctx, tx - 26, bot - 50, 52, 46, 20); ctx.fill();
      ctx.fillStyle = boss ? '#FFE16B' : '#FFD2C4';
      ctx.beginPath(); ctx.arc(tx - 9, bot - 32, 4, 0, Math.PI * 2); ctx.arc(tx + 9, bot - 32, 4, 0, Math.PI * 2); ctx.fill();
      // flag
      const wave = Math.sin(now * 6) * 4;
      ctx.strokeStyle = PAL.navy; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(tx, ty - 12); ctx.lineTo(tx, ty - 44); ctx.stroke();
      ctx.fillStyle = boss ? '#FFC83D' : '#FF4D4D';
      ctx.beginPath(); ctx.moveTo(tx, ty - 44); ctx.quadraticCurveTo(tx + 14, ty - 44 + wave, tx + 28, ty - 38); ctx.quadraticCurveTo(tx + 14, ty - 32 - wave, tx, ty - 30); ctx.fill();
    }
  }
  }
  // fire on the fort: one flame per burn stack
  const burns = (f.burns || []).filter((b) => b > st.t).length;
  for (let k = 0; k < burns; k++) {
    const bx = FL + 20 + ((k * 61) % Math.max(40, (FR - FL - 40))), by = bot - 30 - (k % 3) * 22;
    const fl = 8 + Math.sin(now * 12 + k) * 3;
    ctx.fillStyle = 'rgba(255,120,40,.85)'; ctx.beginPath(); ctx.ellipse(bx, by, fl * 0.7, fl * 1.3, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,230,120,.9)'; ctx.beginPath(); ctx.ellipse(bx, by + 3, fl * 0.35, fl * 0.7, 0, 0, Math.PI * 2); ctx.fill();
  }
  // enemy turrets: each fires its own kind of enemy; they glow up just before they fire
  const ROLE_COL = { swarm: '#8E97AA', heavy: '#E0402E', special: '#9A5CFF' };
  for (const tu of st.turrets || []) {
    const tx = tu.x, ty = bot - 2, col = ROLE_COL[tu.role];
    const ready = Math.max(0, Math.min(1, 1 + tu.acc / 3));          // closer to firing = brighter
    const kick = (tu.flash || 0) * 5;
    ctx.fillStyle = PAL.navy; roundRect(ctx, tx - 19, ty - 18, 38, 24, 9); ctx.fill();
    ctx.fillStyle = col; roundRect(ctx, tx - 16, ty - 16, 32, 20, 8); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.3)'; roundRect(ctx, tx - 13, ty - 14, 26, 5, 3); ctx.fill();
    ctx.fillStyle = PAL.navy; roundRect(ctx, tx - 10, ty - 4 + kick, 20, 24, 6); ctx.fill();
    ctx.fillStyle = `rgba(255,${120 + ready * 100},90,${0.35 + 0.65 * ready})`;
    ctx.beginPath(); ctx.arc(tx, ty + 17 + kick, 4 + ready * 3, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = col; ctx.globalAlpha = 0.25 + 0.45 * ready; ctx.lineWidth = 3; ctx.setLineDash([6, 8]);
    ctx.beginPath(); ctx.moveTo(tx, ty + 26); ctx.lineTo(tx, ty + 90); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
  }
  // cracks
  if (ratio < 0.66) crack(ctx, FX - 70, bot - 60, 3);
  if (ratio < 0.4) { crack(ctx, FX + 70, bot - 40, 4); crack(ctx, FX + 25, bot - 90, 3); }
  if (ratio < 0.18) { crack(ctx, FL + 20, bot - 30, 4); crack(ctx, FR - 30, bot - 80, 3); }
  if (f.flash > 0) {
    ctx.globalAlpha = f.flash * 0.55; ctx.fillStyle = '#fff';
    roundRect(ctx, FL - 6, top - 10, FR - FL + 12, bot - top + 12, 12); ctx.fill(); ctx.globalAlpha = 1;
  }
  if (f.shieldT > 0) {
    const a = Math.min(1, f.shieldT * 2);
    ctx.strokeStyle = `rgba(200,180,255,${0.8 * a})`; ctx.lineWidth = 6;
    ctx.fillStyle = `rgba(160,120,255,${0.22 * a})`;
    ctx.beginPath(); ctx.ellipse(FX, bot - 40, f.w / 2 + 24, 95 + Math.sin(now * 20) * 3, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
  ctx.restore();
  // hp bar (a machine boss shows its health on its card on the ceiling instead, clear of the top of the screen)
  if (isMachine(st)) return;
  const bw = 270, bx = W / 2 - bw / 2, by = 60;
  ctx.fillStyle = 'rgba(20,20,60,.55)'; roundRect(ctx, bx - 4, by - 4, bw + 8, 26, 13); ctx.fill();
  ctx.fillStyle = '#2A2F66'; roundRect(ctx, bx, by, bw, 18, 9); ctx.fill();
  const lag = Math.max(0, f.lagHp / f.maxHp), shown = Math.max(0, f.shownHp / f.maxHp);
  if (lag > 0) { ctx.fillStyle = '#FFFFFF'; roundRect(ctx, bx, by, Math.max(18, bw * lag), 18, 9); ctx.fill(); }
  if (shown > 0) {
    const hg = ctx.createLinearGradient(0, by, 0, by + 18);
    hg.addColorStop(0, boss ? '#C9A8FF' : '#FF9E7A'); hg.addColorStop(1, boss ? '#7B4FFF' : '#F0453A');
    ctx.fillStyle = hg; roundRect(ctx, bx, by, Math.max(18, bw * shown), 18, 9); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.35)'; roundRect(ctx, bx + 4, by + 2, Math.max(10, bw * shown - 8), 5, 3); ctx.fill();
  }
  if (boss) {
    for (const at of [0.66, 0.33]) {
      const mx = bx + bw * at;
      ctx.fillStyle = PAL.navy; ctx.fillRect(mx - 1.5, by - 3, 3, 24);
      ctx.fillStyle = '#FFE16B'; ctx.beginPath(); ctx.moveTo(mx - 5, by - 6); ctx.lineTo(mx + 5, by - 6); ctx.lineTo(mx, by); ctx.fill();
    }
  }
  ctx.font = '15px Lilita, sans-serif'; ctx.textAlign = 'center';
  ctx.lineWidth = 3; ctx.strokeStyle = PAL.navy; ctx.fillStyle = '#fff';
  const label = `${st.def.name.toUpperCase()}  ${Math.max(0, Math.ceil(f.hp))}`;
  ctx.strokeText(label, W / 2, by + 15); ctx.fillText(label, W / 2, by + 15);
}

function crack(ctx, x, y, n) {
  ctx.strokeStyle = 'rgba(30,10,30,.55)'; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x, y);
  let cx = x, cy = y;
  for (let i = 0; i < n; i++) { cx += ((i * 37) % 11) - 5 + (i % 2 ? 9 : -9); cy += 9 + (i * 13) % 7; ctx.lineTo(cx, cy); }
  ctx.stroke();
}

const PICK_COL = { key: ['#FFE9A0', '#D69A00'], clover: ['#7CF29A', '#1FA85A'], coins: ['#FFE07A', '#E0A000'], dmg: ['#FF9A7A', '#E0402E'], rate: ['#FFE36B', '#E09A00'], spd: ['#8FE8FF', '#1F9FD6'] };
function drawPickups(ctx, st, now) {
  for (const p of st.pickups) {
    const age = st.t - p.born;
    const sc = age < 0.4 ? easeOutBack(age / 0.4) : 1;
    const fade = p.life < 2 ? (Math.sin(now * 20) > 0 ? 1 : 0.35) : 1;
    const bob = Math.sin(now * 3 + p.phase) * 4;
    const hitK = st.t - p.hit < 0.08 ? 1.12 : 1;
    const [c1, c2] = PICK_COL[p.type === 'shard' ? p.stat : p.type];
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.translate(p.x, p.y + bob);
    ctx.scale(sc * hitK, sc * hitK);
    // glow
    const gl = ctx.createRadialGradient(0, 0, 4, 0, 0, 40);
    gl.addColorStop(0, c1 + 'aa'); gl.addColorStop(1, c1 + '00');
    ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(0, 0, 40, 0, Math.PI * 2); ctx.fill();
    // bubble
    const bg = ctx.createRadialGradient(-7, -8, 2, 0, 0, p.r);
    bg.addColorStop(0, '#FFFFFF'); bg.addColorStop(0.35, c1); bg.addColorStop(1, c2);
    ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(0, 0, p.r, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = PAL.navy; ctx.stroke();
    // hp ring
    ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(0, 0, p.r + 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0, p.hp / p.maxHp)); ctx.stroke();
    // icon
    ctx.fillStyle = '#FFFFFF'; ctx.strokeStyle = PAL.navy; ctx.lineWidth = 2;
    if (p.type === 'key') {
      ctx.beginPath(); ctx.arc(-5, -3, 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillRect(0, -5, 12, 4); ctx.strokeRect(0, -5, 12, 4); ctx.fillRect(8, -1, 3, 5);
    } else if (p.type === 'shard') {
      ctx.beginPath(); ctx.moveTo(0, -12); ctx.lineTo(9, 0); ctx.lineTo(0, 12); ctx.lineTo(-9, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.font = '11px Lilita, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = PAL.navy;
      ctx.fillText(p.stat === 'dmg' ? 'D' : p.stat === 'rate' ? 'R' : 'S', 0, 1); ctx.textBaseline = 'alphabetic';
    } else if (p.type === 'clover') {
      for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + Math.PI / 4; ctx.beginPath(); ctx.arc(Math.cos(a) * 6, Math.sin(a) * 6 - 1, 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
    } else {
      ctx.font = '22px Lilita, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.strokeText('$', 0, 1); ctx.fillText('$', 0, 1); ctx.textBaseline = 'alphabetic';
    }
    ctx.restore();
  }
}

function drawShield(ctx, st, now) {
  const sh = st.shield;
  if (!sh) return;
  const y = FORT_Y + 30, x = sh.x - sh.w / 2;
  if (sh.down) {
    ctx.strokeStyle = 'rgba(200,180,255,.35)'; ctx.setLineDash([6, 8]); ctx.lineWidth = 3;
    roundRect(ctx, x, y, sh.w, 22, 11); ctx.stroke(); ctx.setLineDash([]);
    return;
  }
  const hit = st.t - (sh.hit || 0) < 0.06;
  const g = ctx.createLinearGradient(0, y, 0, y + 22);
  g.addColorStop(0, hit ? '#FFFFFF' : '#D9CCFF'); g.addColorStop(1, '#7B4FFF');
  ctx.fillStyle = PAL.navy; roundRect(ctx, x - 3, y - 3, sh.w + 6, 28, 13); ctx.fill();
  ctx.fillStyle = g; roundRect(ctx, x, y, sh.w, 22, 11); ctx.fill();
  for (let k = 1; k < 6; k++) { ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.fillRect(x + (sh.w / 6) * k - 1, y + 4, 2, 14); }
  ctx.fillStyle = '#FFE16B'; roundRect(ctx, x + 6, y + 16, (sh.w - 12) * Math.max(0, sh.hp / sh.maxHp), 3, 2); ctx.fill();
  const sweep = (now * 1.2) % 1;
  ctx.fillStyle = 'rgba(255,255,255,.4)'; ctx.fillRect(x + sweep * (sh.w - 16), y + 2, 16, 18);
}

function drawShells(ctx, st, now) {
  for (const sh of st.shells || []) {
    const k = Math.max(0, sh.t / 1.1);
    ctx.strokeStyle = `rgba(255,70,60,${0.5 + 0.4 * Math.sin(now * 20)})`; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(sh.x, sh.y, 55, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(sh.x, sh.y, 55 * (1 - k), 0, Math.PI * 2); ctx.stroke();
    const px = sh.from[0] + (sh.x - sh.from[0]) * (1 - k), py = sh.from[1] + (sh.y - sh.from[1]) * (1 - k) - Math.sin((1 - k) * Math.PI) * 120;
    ctx.fillStyle = PAL.navy; ctx.beginPath(); ctx.arc(px, py, 7, 0, Math.PI * 2); ctx.fill();
  }
}

// Curse of Darkness: black everywhere except light around soldiers, the cannon and a glimmer of the fort
let darkCanvas = null;
function drawDarkness(ctx, st) {
  if (!darkCanvas) { darkCanvas = document.createElement('canvas'); darkCanvas.width = W; darkCanvas.height = H; }
  const g = darkCanvas.getContext('2d');
  g.globalCompositeOperation = 'source-over';
  g.clearRect(0, 0, W, H);
  g.fillStyle = 'rgba(8,6,24,.93)'; g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = 'destination-out';
  const hole = (x, y, r) => { const rg = g.createRadialGradient(x, y, r * 0.35, x, y, r); rg.addColorStop(0, 'rgba(0,0,0,1)'); rg.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = rg; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };
  hole(st.cannon.x, CANNON_Y - 20, 190);
  if (isMachine(st)) {   // a machine boss stays in sight: its gates, gaps and decoys must be readable in the dark
    const lg = g.createLinearGradient(0, FORT_Y + 50, 0, FORT_Y + 110);
    lg.addColorStop(0, 'rgba(0,0,0,1)'); lg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = lg; g.fillRect(0, 0, W, FORT_Y + 110);
  } else hole(st.fort.x, FORT_Y - 50, 110);
  const step = Math.max(1, Math.floor(st.players.length / 120));
  for (let i = 0; i < st.players.length; i += step) { const u = st.players[i]; hole(u.x, u.y, u.champ ? 130 : 75); }
  ctx.drawImage(darkCanvas, 0, 0);
}

function drawActives(ctx, st, now) {
  drawShells(ctx, st, now);
  for (const h of st.holes || []) {
    const a = Math.min(1, h.t);
    for (let k = 0; k < 4; k++) {
      ctx.strokeStyle = `rgba(150,90,255,${0.5 * a})`; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(h.x, h.y, 30 + k * 26 + ((now * 60) % 26), now * 3 + k, now * 3 + k + 4); ctx.stroke();
    }
    const g = ctx.createRadialGradient(h.x, h.y, 4, h.x, h.y, 46);
    g.addColorStop(0, `rgba(10,0,30,${a})`); g.addColorStop(1, 'rgba(60,20,140,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(h.x, h.y, 46, 0, Math.PI * 2); ctx.fill();
  }
  for (const b of st.bombs || []) {
    const k = Math.max(0, b.t);
    ctx.strokeStyle = 'rgba(255,80,60,.8)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(b.x, b.y, 70 * (0.3 + k), 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = PAL.navy; ctx.beginPath(); ctx.arc(b.x, b.y - k * 300, 9, 0, Math.PI * 2); ctx.fill();
  }
  if (st.t < st.overdriveUntil) {
    ctx.fillStyle = `rgba(255,200,60,${0.25 + 0.15 * Math.sin(now * 30)})`;
    ctx.beginPath(); ctx.arc(st.cannon.x, CANNON_Y - 10, 60, 0, Math.PI * 2); ctx.fill();
  }
}

function drawIceLine(ctx, now) {
  ctx.strokeStyle = `rgba(120,210,255,${0.55 + Math.sin(now * 3) * 0.15})`; ctx.lineWidth = 4; ctx.setLineDash([6, 8]);
  ctx.beginPath(); ctx.moveTo(LANE_L, ICE_Y); ctx.lineTo(LANE_R, ICE_Y); ctx.stroke(); ctx.setLineDash([]);
}

function drawColumns(ctx, st, now) {
  for (const c of st.columns) {
    const x = c.x - c.w / 2;
    if (!c.done) {
      const k = 1 - c.t; // 0 -> 1 as the strike nears
      ctx.fillStyle = `rgba(255,70,90,${0.12 + 0.22 * k + Math.sin(now * 30) * 0.05})`;
      ctx.fillRect(x, FORT_Y, c.w, LEAK_Y - FORT_Y);
      ctx.strokeStyle = 'rgba(255,90,110,.85)'; ctx.lineWidth = 3; ctx.setLineDash([10, 8]);
      ctx.strokeRect(x, FORT_Y, c.w, LEAK_Y - FORT_Y); ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(255,255,255,.9)';
      ctx.fillRect(c.x - (c.w / 2) * k, FORT_Y, c.w * k, 4);
    } else if (c.flash > 0) {
      const a = c.flash;
      const g = ctx.createLinearGradient(x, 0, x + c.w, 0);
      g.addColorStop(0, 'rgba(181,124,255,0)'); g.addColorStop(0.5, `rgba(255,255,255,${a})`); g.addColorStop(1, 'rgba(181,124,255,0)');
      ctx.fillStyle = g; ctx.fillRect(x - 20, 0, c.w + 40, LEAK_Y);
    }
  }
}

function drawWaves(ctx, st) {
  for (const w of st.waves) {
    const g = ctx.createLinearGradient(0, w.y - 26, 0, w.y + 6);
    g.addColorStop(0, 'rgba(160,110,255,0)'); g.addColorStop(1, 'rgba(160,110,255,.75)');
    const [g0, g1] = w.gap || [0, 0];
    ctx.fillStyle = g;
    ctx.fillRect(LANE_L, w.y - 26, Math.max(0, g0 - LANE_L), 32);
    ctx.fillRect(g1, w.y - 26, Math.max(0, LANE_R - g1), 32);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
    for (const [a, b] of [[LANE_L, g0], [g1, LANE_R]]) {
      if (b <= a) continue;
      ctx.beginPath();
      for (let x = a; x <= b; x += 12) ctx.lineTo(x, w.y + Math.sin(x * 0.08 + st.t * 18) * 3);
      ctx.stroke();
    }
    // the safe gap
    ctx.strokeStyle = 'rgba(124,255,208,.9)'; ctx.lineWidth = 3; ctx.setLineDash([6, 6]);
    ctx.beginPath(); ctx.moveTo(g0, w.y - 20); ctx.lineTo(g0, w.y + 8); ctx.moveTo(g1, w.y - 20); ctx.lineTo(g1, w.y + 8); ctx.stroke(); ctx.setLineDash([]);
  }
}

const cannonParts = {};
// the cannon's look follows your build: element colour, barrels per shot, heavier barrel for big damage
const CANNON_PAL = {
  base: ['#C8FFF0', '#35E0B8', '#1FA383'], fire: ['#FFE0B8', '#FF8A3A', '#C24A12'], ice: ['#E6FAFF', '#7FD8FF', '#2E86C8'],
  storm: ['#E8DEFF', '#A88BFF', '#5A3FC2'], poison: ['#E6FFD2', '#8CE85A', '#2E8A3A'], gold: ['#FFF4C2', '#FFC83D', '#C27A00'],
};
export function cannonLook(s, type = 'standard') {
  const el = s.fireBall || s.burnChance >= 0.35 ? 'fire' : s.iceBall || s.frostChance >= 0.35 ? 'ice' : s.stormBall || s.chargedChance >= 0.35 ? 'storm'
    : s.poisonBall ? 'poison' : s.jackpot || s.goldenEvery ? 'gold' : 'base';
  return { el, type, barrels: Math.max(1, Math.min(3, s.shots || 1)), heavy: (s.unitHp || 1) >= 3 || (s.blockDmg || 0) >= 2 };
}
// The cannon: a low stand, a round turret ball, and a tapered barrel that turns with your aim.
// The ball is drawn upright on top of the barrel's root, so its shine never spins.
// Cannon skin (skins.js): the finished part pictures are tinted once, never per frame.
let cannonSkin = null;
export function setCannonSkin(sk) {
  const key = sk && sk.tint ? sk.id : null;
  if (key === (cannonSkin && cannonSkin.id)) return;
  cannonSkin = key ? sk : null;
  for (const k of Object.keys(cannonParts)) delete cannonParts[k];
}
function tintCanvas(c, sk) {
  if (!sk || !c.width) return;
  const g = c.getContext('2d'), im = g.getImageData(0, 0, c.width, c.height), d = im.data;
  const tr = parseInt(sk.tint.slice(1, 3), 16) / 255, tg = parseInt(sk.tint.slice(3, 5), 16) / 255, tb = parseInt(sk.tint.slice(5, 7), 16) / 255;
  // CSS hue-rotate matrix for the coloured trim
  const a = (sk.hue || 0) * Math.PI / 180, co = Math.cos(a), si = Math.sin(a);
  const m = [0.213 + co * 0.787 - si * 0.213, 0.715 - co * 0.715 - si * 0.715, 0.072 - co * 0.072 + si * 0.928,
    0.213 - co * 0.213 + si * 0.143, 0.715 + co * 0.285 + si * 0.140, 0.072 - co * 0.072 - si * 0.283,
    0.213 - co * 0.213 - si * 0.787, 0.715 - co * 0.715 + si * 0.715, 0.072 + co * 0.928 + si * 0.072];
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue;
    let r = d[i] / 255, gg = d[i + 1] / 255, b = d[i + 2] / 255;
    const mx = Math.max(r, gg, b), mn = Math.min(r, gg, b), sat = mx ? (mx - mn) / mx : 0;
    const r2 = m[0] * r + m[1] * gg + m[2] * b, g2 = m[3] * r + m[4] * gg + m[5] * b, b2 = m[6] * r + m[7] * gg + m[8] * b;
    // grey steel takes the tint (keeping its shading); coloured parts only turn
    const L = 0.3 * r + 0.59 * gg + 0.11 * b, k = sk.amt * (1 - sat) * 1.0, lift = 1.5;
    r = r2 + (Math.min(1, L * tr * lift) - r2) * k; gg = g2 + (Math.min(1, L * tg * lift) - g2) * k; b = b2 + (Math.min(1, L * tb * lift) - b2) * k;
    d[i] = r * 255; d[i + 1] = gg * 255; d[i + 2] = b * 255;
  }
  g.putImageData(im, 0, 0);
}
export function cannonPart(which, look = { el: 'base', barrels: 1, heavy: false }) {
  const ckey = which === 'base' ? 'base' : `${which}|${look.el}|${look.barrels}|${look.heavy ? 1 : 0}|${look.type || ''}`;
  if (cannonParts[ckey]) return cannonParts[ckey];
  const made = cannonPartRaw(which, look, ckey);
  if (made && cannonSkin) tintCanvas(made, cannonSkin);   // (its shadow is a flat silhouette: unchanged)
  return made;
}
function cannonPartRaw(which, look, ckey) {
  const [cL, cM, cD] = CANNON_PAL[look.el] || CANNON_PAL.base;
  const k = 3, c = document.createElement('canvas');
  const g = c.getContext('2d');
  // hand-made parts: cannon/base, cannon/barrel(-fire...), cannon/ball(-fire...); boxes match the drawn ones
  const typed = which === 'barrel' && look.type && art(`cannon/barrel-${look.type}-${look.el}`);
  const file = which === 'base' || which === 'carriage' ? art('cannon/' + which) : typed || art(`cannon/${which}-${look.el}`) || art('cannon/' + which);
  if (which === 'carriage' && !file) return null;
  if (file) {
    // with a carriage file the base is the round gun platform: 120 x 84, pivot at (60, 40)
    if (which === 'base') { const [bw, bh] = art('cannon/carriage') ? [120, 84] : [100, 50]; c.width = bw * k; c.height = bh * k; g.scale(k, k); drawArt(g, file, 0, 0, bw, bh); }
    else if (which === 'carriage') {
      c.width = 96 * k; c.height = 96 * k; g.scale(k, k); drawArt(g, file, 0, 0, 96, 96);
      // its soft shadow on the platform, made once (a canvas filter every frame is slow on Android)
      const sh = c.shadow = document.createElement('canvas'); sh.width = c.width; sh.height = c.height;
      const sg = sh.getContext('2d'); sg.drawImage(c, 0, 0); sg.globalCompositeOperation = 'source-in'; sg.fillStyle = 'rgb(20,16,50)'; sg.fillRect(0, 0, sh.width, sh.height);
    }
    else if (which === 'ball') { c.width = 64 * k; c.height = 64 * k; g.scale(k, k); drawArt(g, file, 0, 0, 64, 64); }
    else {
      // one barrel image (80x70 box, turret centre at 40,60), repeated side by side for multi-shot builds
      c.width = 80 * k; c.height = 70 * k; g.scale(k, k); g.translate(40, 60);
      // a cannon type's own barrel already has its barrels; extra shots only add copies of the standard one
      const n = typed && look.type !== 'standard' ? 1 : look.barrels, gap = n === 1 ? 0 : n === 2 ? 15 : 19, sc = (n === 1 ? 1 : n === 2 ? 0.72 : 0.6) * (look.heavy ? 1.15 : 1);
      for (let i = 0; i < n; i++) { g.save(); g.translate((i - (n - 1) / 2) * gap, 0); g.scale(sc, n === 1 ? 1 : 0.96); drawArt(g, file, -40, -60, 80, 70); g.restore(); }
    }
    cannonParts[ckey] = c;
    return c;
  }
  if (which === 'base') {
    c.width = 100 * k; c.height = 50 * k; g.scale(k, k); g.translate(50, 2);   // origin = cannon centre, y = CANNON_Y
    g.fillStyle = 'rgba(30,25,90,.25)'; g.beginPath(); g.ellipse(0, 33, 46, 10, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = PAL.navy; g.beginPath(); g.moveTo(-40, 34); g.lineTo(-30, 8); g.lineTo(30, 8); g.lineTo(40, 34); g.closePath(); g.fill();
    g.beginPath(); g.ellipse(0, 34, 40, 4, 0, 0, Math.PI * 2); g.fill();
    const bg = g.createLinearGradient(0, 10, 0, 33); bg.addColorStop(0, '#7480F0'); bg.addColorStop(1, '#3A4199');
    g.fillStyle = bg; g.beginPath(); g.moveTo(-35.5, 31.5); g.lineTo(-27.5, 11); g.lineTo(27.5, 11); g.lineTo(35.5, 31.5); g.closePath(); g.fill();
    g.fillStyle = 'rgba(255,255,255,.3)'; g.fillRect(-25, 13, 50, 3);
    for (const bx of [-20, 20]) { g.fillStyle = PAL.navy; g.beginPath(); g.arc(bx, 24, 3, 0, Math.PI * 2); g.fill(); g.fillStyle = '#C9D0DC'; g.beginPath(); g.arc(bx, 24, 1.8, 0, Math.PI * 2); g.fill(); }
  } else if (which === 'barrel') {
    c.width = 80 * k; c.height = 70 * k; g.scale(k, k); g.translate(40, 60);   // origin = turret centre
    const n = look.barrels, tw = look.heavy ? 1.25 : 1, gap = n === 1 ? 0 : n === 2 ? 15 : 19, sc = n === 1 ? 1 : n === 2 ? 0.72 : 0.6;
    for (let i = 0; i < n; i++) {
      const ox = (i - (n - 1) / 2) * gap, bw = 14 * tw * sc, mw = 10.5 * tw * sc, len = n === 1 ? 46 : 44 - Math.abs(i - (n - 1) / 2) * 6;
      g.save(); g.translate(ox, 0);
      g.fillStyle = PAL.navy; g.beginPath(); g.moveTo(-bw - 3, 0); g.lineTo(-mw - 2.5, -len); g.lineTo(mw + 2.5, -len); g.lineTo(bw + 3, 0); g.closePath(); g.fill();
      const tube = g.createLinearGradient(-bw, 0, bw, 0); tube.addColorStop(0, cL); tube.addColorStop(0.35, cM); tube.addColorStop(1, cD);
      g.fillStyle = tube; g.beginPath(); g.moveTo(-bw, 0); g.lineTo(-mw, -len + 2); g.lineTo(mw, -len + 2); g.lineTo(bw, 0); g.closePath(); g.fill();
      g.fillStyle = 'rgba(20,16,50,.3)'; g.fillRect(-bw + 1.5, -len / 2, bw * 2 - 3, 3.5);
      g.fillStyle = 'rgba(255,255,255,.45)'; g.fillRect(-bw * 0.6, -len + 6, 2.5, len - 10);
      const rw = (mw + 5) * 2;
      g.fillStyle = PAL.navy; roundRect(g, -rw / 2, -len - 10, rw, 13, 6); g.fill();
      const mz = g.createLinearGradient(-rw / 2, 0, rw / 2, 0); mz.addColorStop(0, cL); mz.addColorStop(0.4, cM); mz.addColorStop(1, cD);
      g.fillStyle = mz; roundRect(g, -rw / 2 + 2.5, -len - 8, rw - 5, 8.5, 4); g.fill();
      g.fillStyle = '#16204F'; roundRect(g, -mw * 0.75, -len - 9.5, mw * 1.5, 3, 1.5); g.fill();
      g.restore();
    }
  } else {
    c.width = 64 * k; c.height = 64 * k; g.scale(k, k); g.translate(32, 32);   // the turret ball
    g.fillStyle = PAL.navy; g.beginPath(); g.arc(0, 0, 25, 0, Math.PI * 2); g.fill();
    const ball = g.createRadialGradient(-8, -9, 2, 0, 0, 23);
    ball.addColorStop(0, '#FFFFFF'); ball.addColorStop(0.3, cL); ball.addColorStop(0.6, cM); ball.addColorStop(1, cD);
    g.fillStyle = ball; g.beginPath(); g.arc(0, 0, 22, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(20,16,50,.22)'; g.lineWidth = 2.5; g.beginPath(); g.arc(0, 0, 15, 0.2, Math.PI - 0.2); g.stroke();
    g.fillStyle = 'rgba(255,255,255,.75)'; g.beginPath(); g.ellipse(-8, -10, 6, 3.5, -0.6, 0, Math.PI * 2); g.fill();
  }
  cannonParts[ckey] = c;
  return c;
}
// The gun yard either side of the cannon platform: crates, kegs, a pyramid of shot, sandbags
// (tools/blender/extras.py, YARD_BOX 190 x 110; the object origin sits 95 in from either side and 24 down from the top).
// ---------- boss projectiles and warning zones (sim.js fireBolt / lobBolt / st.zones) ----------
const BOLT_COL = { spear: ['#E6E9F2', '#8E97AA'], acid: ['#B8FF7A', '#3E9A2A'], shot: ['#FFC08A', '#E0502A'], crate: ['#C8913A', '#6A4024'], icicle: ['#E6FAFF', '#4AA8E0'], boulder: ['#C9B8A0', '#6A5A48'], shell: ['#5A6078', '#2A2E4A'], bee: ['#FFD84D', '#2A2010'] };
function drawBolts(ctx, st, now) {
  for (const b of st.bolts) {
    if (b.delay > 0) continue;
    const [cL, cD] = BOLT_COL[b.kind] || BOLT_COL.shot, hit = st.t - (b.hit || -9) < 0.08;
    ctx.save();
    if (b.lob) {
      // where it will land
      const k = b.k || 0;
      ctx.strokeStyle = `rgba(255,90,90,${0.35 + 0.4 * k})`; ctx.lineWidth = 2.5; ctx.setLineDash([5, 5]);
      ctx.beginPath(); ctx.ellipse(b.x1, b.y1, 22, 16, 0, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(20,16,50,.25)'; ctx.beginPath(); ctx.ellipse(b.x0 + (b.x1 - b.x0) * k, b.y0 + (b.y1 - b.y0) * k + 8, 10 + 6 * k, 5 + 3 * k, 0, 0, Math.PI * 2); ctx.fill();
      ctx.translate(b.x, b.y); ctx.rotate(now * 5 + b.born);
      const r = b.r * (1 + 0.25 * Math.sin(k * Math.PI));
      ctx.fillStyle = PAL.navy; ctx.fillRect(-r - 2.5, -r - 2.5, 2 * r + 5, 2 * r + 5);
      ctx.fillStyle = hit ? '#fff' : cL; ctx.fillRect(-r, -r, 2 * r, 2 * r);
      ctx.strokeStyle = cD; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(-r, -r); ctx.lineTo(r, r); ctx.moveTo(r, -r); ctx.lineTo(-r, r); ctx.stroke();
    } else if (b.kind === 'boulder') {
      ctx.translate(b.x, b.y); ctx.rotate((st.t - b.born) * (b.back ? 9 : 2.5) * Math.sign(b.vx || 1));
      const r = b.r, pts = 9;
      const rock = () => { ctx.beginPath(); for (let i = 0; i < pts; i++) { const a = i / pts * Math.PI * 2, rr = r * (0.86 + 0.14 * Math.sin(i * 2.7 + b.born)); if (i) ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); else ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); } ctx.closePath(); };
      rock(); ctx.fillStyle = PAL.navy; ctx.lineWidth = 6; ctx.strokeStyle = PAL.navy; ctx.stroke();
      const g = ctx.createRadialGradient(-r * 0.3, -r * 0.35, 2, 0, 0, r); g.addColorStop(0, hit ? '#fff' : '#E8DCC8'); g.addColorStop(0.5, cL); g.addColorStop(1, cD);
      rock(); ctx.fillStyle = g; ctx.fill();
      ctx.strokeStyle = 'rgba(60,45,30,.5)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-r * 0.4, -r * 0.1); ctx.lineTo(r * 0.1, r * 0.2); ctx.lineTo(r * 0.35, -r * 0.3); ctx.stroke();
      if (!b.back) { ctx.rotate(-((st.t - b.born) * 2.5 * Math.sign(b.vx || 1))); const k = 1 - b.hp / b.maxHp; ctx.strokeStyle = '#FFE16B'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0, 0, r + 7, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2); ctx.stroke(); }
    } else if (b.kind === 'bee') {
      ctx.translate(b.x, b.y); ctx.rotate(Math.atan2(b.vy, b.vx) - Math.PI / 2);
      const fl = Math.sin(now * 60 + b.born) * 0.5 + 0.5;
      ctx.fillStyle = `rgba(230,245,255,${0.55 + 0.3 * fl})`; ctx.beginPath(); ctx.ellipse(-7, -3, 6, 3.5 + fl * 2, -0.5, 0, Math.PI * 2); ctx.ellipse(7, -3, 6, 3.5 + fl * 2, 0.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = PAL.navy; ctx.beginPath(); ctx.ellipse(0, 0, 7.5, 10.5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = hit ? '#fff' : cL; ctx.beginPath(); ctx.ellipse(0, 0, 5.5, 8.5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = cD; ctx.fillRect(-5.5, -1.5, 11, 2.5); ctx.fillRect(-5, 3, 10, 2.2);
    } else if (b.kind === 'shell') {
      ctx.translate(b.x, b.y); ctx.rotate(Math.atan2(b.vy, b.vx));
      ctx.fillStyle = PAL.navy; roundRect(ctx, -b.r - 6, -b.r * 0.75 - 2.5, b.r * 2 + 10, b.r * 1.5 + 5, b.r * 0.75); ctx.fill();
      const g = ctx.createLinearGradient(0, -b.r, 0, b.r); g.addColorStop(0, hit ? '#fff' : '#8A90A8'); g.addColorStop(1, cD);
      ctx.fillStyle = g; roundRect(ctx, -b.r - 3, -b.r * 0.75, b.r * 2 + 4, b.r * 1.5, b.r * 0.7); ctx.fill();
      ctx.fillStyle = '#FFC83D'; ctx.fillRect(-b.r * 0.3, -b.r * 0.75, 5, b.r * 1.5);
      ctx.fillStyle = `rgba(255,120,60,${0.6 + 0.4 * Math.sin(now * 20)})`; ctx.beginPath(); ctx.arc(-b.r - 6, 0, 5, 0, Math.PI * 2); ctx.fill();
      const k = 1 - b.hp / b.maxHp; ctx.rotate(-Math.atan2(b.vy, b.vx)); ctx.strokeStyle = '#FFE16B'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0, 0, b.r + 9, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2); ctx.stroke();
    } else if (b.kind === 'icicle') {
      ctx.translate(b.x, b.y);
      ctx.fillStyle = PAL.navy; ctx.beginPath(); ctx.moveTo(-8, -16); ctx.lineTo(8, -16); ctx.lineTo(0, 14); ctx.closePath(); ctx.fill();
      ctx.fillStyle = hit ? '#fff' : cL; ctx.beginPath(); ctx.moveTo(-5.5, -14); ctx.lineTo(5.5, -14); ctx.lineTo(0, 10); ctx.closePath(); ctx.fill();
      ctx.fillStyle = cD; ctx.beginPath(); ctx.moveTo(0, -14); ctx.lineTo(5.5, -14); ctx.lineTo(0, 10); ctx.closePath(); ctx.fill();
    } else if (b.kind === 'spear') {
      ctx.translate(b.x, b.y); ctx.rotate(Math.atan2(b.vy, b.vx));
      ctx.strokeStyle = PAL.navy; ctx.lineWidth = 7; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(-22, 0); ctx.lineTo(6, 0); ctx.stroke();
      ctx.strokeStyle = '#8A5A33'; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.moveTo(-22, 0); ctx.lineTo(6, 0); ctx.stroke();
      ctx.fillStyle = PAL.navy; ctx.beginPath(); ctx.moveTo(16, 0); ctx.lineTo(2, -8); ctx.lineTo(2, 8); ctx.closePath(); ctx.fill();
      ctx.fillStyle = hit ? '#fff' : cL; ctx.beginPath(); ctx.moveTo(13, 0); ctx.lineTo(4, -5); ctx.lineTo(4, 5); ctx.closePath(); ctx.fill();
    } else {
      ctx.translate(b.x, b.y);
      const r = b.r * (1 + 0.08 * Math.sin(now * 14 + b.born * 7));
      const tail = Math.atan2(b.vy, b.vx);
      ctx.fillStyle = cL + '55'; ctx.beginPath(); ctx.moveTo(Math.cos(tail + 1.6) * r, Math.sin(tail + 1.6) * r); ctx.lineTo(-Math.cos(tail) * r * 2.6, -Math.sin(tail) * r * 2.6); ctx.lineTo(Math.cos(tail - 1.6) * r, Math.sin(tail - 1.6) * r); ctx.fill();
      ctx.fillStyle = PAL.navy; ctx.beginPath(); ctx.arc(0, 0, r + 2.5, 0, Math.PI * 2); ctx.fill();
      const g = ctx.createRadialGradient(-r * 0.3, -r * 0.35, 1, 0, 0, r);
      g.addColorStop(0, '#fff'); g.addColorStop(0.35, hit ? '#fff' : cL); g.addColorStop(1, cD);
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }
}
// the Warden's heat gauge: a bar under the furnace that fills as shots go in
function drawSacFill(ctx, st) {
  const M = st.machine, cap = M.def.overfill + 2 * st.phase;
  for (const e of st.enemies) {
    if (e.dead || e.part !== 'pod' || !e.fill) continue;
    const k = Math.min(1, e.fill / cap);
    ctx.strokeStyle = PAL.navy; ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(e.x, e.y, (e.br || e.r) + 8, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = k > 0.75 ? '#FF7A3A' : '#FFD84D'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(e.x, e.y, (e.br || e.r) + 8, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2); ctx.stroke();
  }
}
function drawHeat(ctx, st) {
  const M = st.machine;
  if (M && M.def.overfill) return drawSacFill(ctx, st);
  if (!M || !M.def.heat) return;
  const x = st.fort.x, y = FORT_Y + 64, w = 92, h = 10, k = Math.min(1, M.heat || 0);
  ctx.fillStyle = PAL.navy; roundRect(ctx, x - w / 2 - 3, y - 3, w + 6, h + 6, 7); ctx.fill();
  ctx.fillStyle = '#3A2030'; roundRect(ctx, x - w / 2, y, w, h, 5); ctx.fill();
  if (k > 0) { const g = ctx.createLinearGradient(x - w / 2, 0, x + w / 2, 0); g.addColorStop(0, '#FFC83D'); g.addColorStop(1, '#FF3A1A'); ctx.fillStyle = g; roundRect(ctx, x - w / 2, y, w * k, h, 5); ctx.fill(); }
}
function drawZones(ctx, st, now) {
  for (const z of st.zones) {
    const warn = z.t > 0, k = warn ? 1 - z.t / (z.warn || 1) : 1, blink = 0.5 + 0.5 * Math.sin(now * (10 + 14 * k));
    ctx.save();
    if (z.kind === 'ram' && warn) {
      ctx.fillStyle = `rgba(255,70,80,${0.1 + 0.18 * blink})`; ctx.fillRect(z.x - z.w / 2, FORT_Y, z.w, DANGER_Y - FORT_Y);
      ctx.fillStyle = 'rgba(255,70,80,.35)'; ctx.fillRect(z.x - z.w / 2, FORT_Y, z.w, (DANGER_Y - FORT_Y) * k);
      ctx.strokeStyle = `rgba(255,220,220,${0.5 + 0.4 * blink})`; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      for (let y = FORT_Y + 60; y < DANGER_Y - 20; y += 70) { ctx.beginPath(); ctx.moveTo(z.x - 12, y - 6); ctx.lineTo(z.x, y + 6); ctx.lineTo(z.x + 12, y - 6); ctx.stroke(); }
    } else if (z.kind === 'grab') {
      for (const [x, y] of z.spots) {
        if (warn) { ctx.fillStyle = `rgba(90,60,170,${0.15 + 0.25 * blink})`; ctx.beginPath(); ctx.ellipse(x, y, 30, 22, 0, 0, Math.PI * 2); ctx.fill(); continue; }
        // a shadow hand reaching up out of a dark pool
        ctx.fillStyle = 'rgba(30,16,60,.75)'; ctx.beginPath(); ctx.ellipse(x, y + 10, 32, 14, 0, 0, Math.PI * 2); ctx.fill();
        const w = Math.sin(now * 5 + x) * 0.15;
        ctx.save(); ctx.translate(x, y + 8); ctx.rotate(w);
        ctx.fillStyle = PAL.navy; roundRect(ctx, -12, -28, 24, 30, 8); ctx.fill();
        ctx.fillStyle = '#4A3A8A'; roundRect(ctx, -9, -26, 18, 26, 6); ctx.fill();
        for (let f = 0; f < 4; f++) { ctx.fillStyle = PAL.navy; roundRect(ctx, -11 + f * 6, -42 + Math.abs(f - 1.5) * 4, 6, 18, 3); ctx.fill(); ctx.fillStyle = '#5A4A9A'; roundRect(ctx, -10 + f * 6, -40 + Math.abs(f - 1.5) * 4, 4, 15, 2); ctx.fill(); }
        ctx.restore();
      }
    } else if (z.kind === 'pulse') {
      if (warn) { ctx.strokeStyle = `rgba(255,90,120,${0.3 + 0.5 * blink})`; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(z.x, z.y, 60 + 20 * k, 0, Math.PI); ctx.stroke(); }
      else if (z.r) {
        ctx.strokeStyle = 'rgba(255,90,120,.85)'; ctx.lineWidth = 14; ctx.beginPath(); ctx.arc(z.x, z.y, z.r, 0, Math.PI); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,220,230,.8)'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(z.x, z.y, z.r, 0, Math.PI); ctx.stroke();
      }
    } else if (z.kind === 'lockdown' && warn) {
      ctx.strokeStyle = `rgba(255,154,61,${0.5 + 0.4 * blink})`; ctx.lineWidth = 3; ctx.setLineDash([8, 6]);
      roundRect(ctx, z.x - z.w / 2, z.y - z.h / 2, z.w, z.h, 8); ctx.stroke(); ctx.setLineDash([]);
    } else if (z.kind === 'eruption' && warn) {
      for (const [x, y] of z.spots) {
        ctx.fillStyle = `rgba(255,90,30,${0.15 + 0.25 * k})`; ctx.beginPath(); ctx.ellipse(x, y, 30, 22, 0, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = `rgba(255,200,120,${0.5 + 0.5 * blink})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(x, y, 30 - 12 * k, 22 - 9 * k, 0, 0, Math.PI * 2); ctx.stroke();
      }
    } else if (z.kind === 'lavaflow') {
      const x0 = LANE_L, x1 = LANE_R, [g0, g1] = z.gap;
      if (warn) { ctx.fillStyle = `rgba(255,74,26,${0.12 + 0.2 * blink})`; ctx.fillRect(x0, z.y - z.h / 2, g0 - x0, z.h); ctx.fillRect(g1, z.y - z.h / 2, x1 - g1, z.h); }
      else {
        for (const [a, b] of [[x0, g0], [g1, x1]]) {
          const lg = ctx.createLinearGradient(0, z.y - z.h / 2, 0, z.y + z.h / 2);
          lg.addColorStop(0, '#FFB347'); lg.addColorStop(0.5, '#FF4A1A'); lg.addColorStop(1, '#8A1A0A');
          ctx.fillStyle = PAL.navy; ctx.fillRect(a, z.y - z.h / 2 - 3, b - a, z.h + 6);
          ctx.fillStyle = lg; ctx.fillRect(a, z.y - z.h / 2, b - a, z.h);
          ctx.fillStyle = 'rgba(255,240,170,.8)';
          for (let x = a + ((now * 40) % 30); x < b; x += 30) { ctx.beginPath(); ctx.arc(x, z.y + Math.sin(x * 0.2 + now * 3) * 4, 2.5, 0, Math.PI * 2); ctx.fill(); }
        }
      }
    } else if (z.kind === 'icewall' && warn) {
      ctx.fillStyle = `rgba(190,240,255,${0.15 + 0.25 * blink})`; ctx.fillRect(LANE_L, z.y - 22, LANE_R - LANE_L, 44);
    } else if (z.kind === 'blizzard' && !warn) {
      ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 2; ctx.lineCap = 'round';
      const d = Math.sign(z.wind);
      for (let i = 0; i < 26; i++) {
        const y = FORT_Y + ((i * 97) % (DANGER_Y + 200 - FORT_Y)), x = LANE_L + (((i * 53 + now * 380 * d) % (LANE_R - LANE_L)) + (LANE_R - LANE_L)) % (LANE_R - LANE_L);
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - d * 26, y - 3); ctx.stroke();
      }
    } else if (z.kind === 'icicles' && warn) {
      ctx.strokeStyle = `rgba(127,216,255,${0.4 + 0.4 * blink})`; ctx.lineWidth = 2; ctx.setLineDash([4, 8]);
      for (const x of z.xs) { ctx.beginPath(); ctx.moveTo(x, FORT_Y + 30); ctx.lineTo(x, CANNON_Y); ctx.stroke(); }
      ctx.setLineDash([]);
    } else if (z.kind === 'lightning' && warn) {
      for (const x of z.xs) {
        ctx.fillStyle = `rgba(255,225,107,${0.08 + 0.2 * blink})`; ctx.fillRect(x - z.w / 2, FORT_Y, z.w, CANNON_Y - FORT_Y);
        ctx.fillStyle = 'rgba(255,225,107,.35)'; ctx.fillRect(x - z.w / 2, FORT_Y, z.w, (CANNON_Y - FORT_Y) * k);
      }
    } else if (z.kind === 'shieldwall' && warn) {
      ctx.strokeStyle = `rgba(127,178,255,${0.5 + 0.4 * blink})`; ctx.lineWidth = 3; ctx.setLineDash([8, 6]);
      roundRect(ctx, z.x - z.w / 2, z.y - z.h / 2, z.w, z.h, 8); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = `rgba(127,178,255,${0.15 * k})`; roundRect(ctx, z.x - z.w / 2, z.y - z.h / 2, z.w, z.h, 8); ctx.fill();
    }
    ctx.restore();
  }
}
const CANNON_K = 1.05;   // how big the cannon is drawn (its art is made for 1)
function drawYard(ctx) {
  for (const side of ['left', 'right']) {
    const img = art('cannon/yard-' + side);
    if (!img) continue;
    // fills the space between the wall and the gun platform (60 * CANNON_K either side of the cannon)
    const half = 60 * CANNON_K, w = Math.min(190, CANNON_X - half - LANE_L), h = w * 110 / 190;
    const x0 = side === 'left' ? CANNON_X - half - w : CANNON_X + half;
    ctx.drawImage(img, x0, CANNON_Y - 24 * h / 110, w, h);
  }
}
function drawCannon(ctx, st, now) {
  const c = st.cannon;
  const x = c.x, y = CANNON_Y;
  const rec = easeOut(c.recoil) * 7;
  // base and barrel come from pre-drawn sprites
  const look = cannonLook(st.run.stats, st.run.cannon || 'standard');
  const base = cannonPart('base'), barrel = cannonPart('barrel', look), ball = cannonPart('ball', look), carriage = cannonPart('carriage'), k = CANNON_K;
  // classic field gun (art files): a round platform, and a wheeled carriage that turns with the barrel
  if (carriage) ctx.drawImage(base, x - 60 * k, y + 4 - 40 * k, 120 * k, 84 * k);
  else ctx.drawImage(base, x - 50 * k, y + 6 - 8 * k, 100 * k, 50 * k);
  // the cannon glows in the colour of its strongest effect: an evolution, else its element
  const aura = cannonAura(st.run);
  if (aura) {
    const p = 0.55 + 0.25 * Math.sin(now * 3);
    const g = ctx.createRadialGradient(x, y + 4, 20 * k, x, y + 4, 62 * k);
    g.addColorStop(0, aura + '00'); g.addColorStop(0.55, aura + Math.round(p * 150).toString(16).padStart(2, '0')); g.addColorStop(1, aura + '00');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y + 4, 62 * k, 0, Math.PI * 2); ctx.fill();
  }
  ctx.save(); ctx.translate(x, y + 4); ctx.rotate(c.ang || 0); ctx.translate(0, rec);
  if (carriage) {
    ctx.globalAlpha = 0.3; ctx.drawImage(carriage.shadow, -48 * k + 3, -48 * k + 4, 96 * k, 96 * k); ctx.globalAlpha = 1;
    ctx.drawImage(carriage, -48 * k, -48 * k - rec * 0.6, 96 * k, 96 * k);
  }
  ctx.drawImage(barrel, -40 * k, -60 * k, 80 * k, 70 * k);
  if (st.run.stats.sight) { ctx.fillStyle = `rgba(255,60,80,${0.7 + 0.3 * Math.sin(now * 8)})`; ctx.beginPath(); ctx.arc(0, -58 * k, 3, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
  if (!carriage) ctx.drawImage(ball, x - 32 * k, y + 4 - 32 * k, 64 * k, 64 * k);
  if (st.stunWarn > 0) {
    ctx.strokeStyle = `rgba(255,80,90,${0.5 + 0.5 * Math.sin(now * 30)})`; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(x, y + 6, 58 - st.stunWarn * 20, 0, Math.PI * 2); ctx.stroke();
  }
  if (st.t < st.stunUntil) {
    ctx.strokeStyle = '#FFE16B'; ctx.lineWidth = 3;
    for (let k = 0; k < 4; k++) {
      const a0 = now * 7 + k * 1.57;
      ctx.beginPath(); ctx.moveTo(x + Math.cos(a0) * 30, y - 10 + Math.sin(a0) * 14);
      ctx.lineTo(x + Math.cos(a0 + 0.4) * 44, y - 18 + Math.sin(a0 + 0.4) * 20); ctx.lineTo(x + Math.cos(a0 + 0.7) * 36, y - 6 + Math.sin(a0 + 0.7) * 16); ctx.stroke();
    }
    ctx.font = '18px Lilita, sans-serif'; ctx.textAlign = 'center'; ctx.lineWidth = 4; ctx.strokeStyle = PAL.navy;
    ctx.strokeText('STUNNED', x, y - 76); ctx.fillStyle = '#FFE16B'; ctx.fillText('STUNNED', x, y - 76);
  }
  // muzzle flash
  const mx = x + Math.sin(c.ang || 0) * 63 * k, my = y + 4 - Math.cos(c.ang || 0) * 63 * k;
  if (c.recoil > 0.55) {
    const a = (c.recoil - 0.55) / 0.45;
    ctx.fillStyle = `rgba(255,255,220,${a})`;
    ctx.beginPath(); ctx.arc(mx, my, 10 + a * 8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = `rgba(53,224,184,${a * 0.6})`;
    ctx.beginPath(); ctx.arc(mx, my, 18 + a * 10, 0, Math.PI * 2); ctx.fill();
  }
  if (st.aimCancel) {
    ctx.font = '18px Lilita, sans-serif'; ctx.textAlign = 'center'; ctx.lineWidth = 5; ctx.strokeStyle = PAL.navy;
    ctx.strokeText('RELEASE TO CANCEL', W / 2, CANNON_Y - 70); ctx.fillStyle = '#FF9AA6'; ctx.fillText('RELEASE TO CANCEL', W / 2, CANNON_Y - 70);
  }
  // aiming guide: follows the real rules (bounces, portals, boost pads) and stops where the shot is stopped
  if (st.aiming && !st.aimCancel) {
    const tr = traceRay(st, c.ang || 0);
    if (st.creep && !st.puzzle && !st.run.stats.sight) {
      // a short line only: reading the bounces is the skill (the Laser Sight shows the whole path)
      let left = 210; const out = [tr.pts[0]];
      for (let i = 1; i < tr.pts.length && left > 0; i++) {
        const a = tr.pts[i - 1], b = tr.pts[i];
        if (!a || !b) break;
        const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        if (L <= left) { out.push(b); left -= L; } else { const f = left / L; out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]); left = 0; tr.end = 'open'; }
      }
      tr.pts = out; tr.firstBounce = null;
    }
    ctx.fillStyle = 'rgba(255,255,255,.8)';
    let d = 0;
    for (let i = 1; i < tr.pts.length; i++) {
      const p0 = tr.pts[i - 1], p1 = tr.pts[i];
      if (!p0 || !p1) continue;
      const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
      for (let k = 0; k < len; k += 14) {
        if (d + k < 14) continue;   // the first stretch is inside the barrel
        const f = k / len, px = p0[0] + (p1[0] - p0[0]) * f, py = p0[1] + (p1[1] - p0[1]) * f;
        ctx.globalAlpha = Math.max(0.2, 1 - (d + k) / 1100);
        ctx.beginPath(); ctx.arc(px, py, 3.5, 0, Math.PI * 2); ctx.fill();
      }
      d += len;
    }
    ctx.globalAlpha = 1;
    if (tr.end === 'hit') {
      ctx.strokeStyle = '#5CFF9D'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(tr.target.x, tr.target.y, tr.target.r + 8, 0, Math.PI * 2); ctx.stroke();
    } else if (tr.end === 'bumper' || tr.end === 'blocked') {
      ctx.strokeStyle = '#FF5A6A'; ctx.lineWidth = 4; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(tr.x - 7, tr.y - 7); ctx.lineTo(tr.x + 7, tr.y + 7); ctx.moveTo(tr.x + 7, tr.y - 7); ctx.lineTo(tr.x - 7, tr.y + 7); ctx.stroke();
    }
  }
}

function drawFx(ctx, fx) {
  for (const r of fx.rings) {
    const t = 1 - r.life / r.max;
    ctx.strokeStyle = r.color; ctx.globalAlpha = 1 - t; ctx.lineWidth = r.width * (1 - t) + 1;
    ctx.beginPath(); ctx.arc(r.x, r.y, r.r * easeOut(t), 0, Math.PI * 2); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  for (const p of fx.parts) {
    const a = p.life / p.max;
    ctx.globalAlpha = Math.min(1, a * 1.6);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (0.4 + a * 0.6), 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const z of fx.zaps) {
    const a = z.life / z.max;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = z.red ? `rgba(255,70,90,${a * 0.7})` : `rgba(181,124,255,${a * 0.6})`; ctx.lineWidth = 9;
    ctx.beginPath(); z.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
    ctx.strokeStyle = `rgba(255,255,255,${a})`; ctx.lineWidth = 3;
    ctx.stroke();
  }
  for (const c of fx.confetti) {
    ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.rot);
    if (c.w) { ctx.globalAlpha = Math.min(1, c.life * 3); ctx.fillStyle = PAL.navy; ctx.fillRect(-c.w / 2 - 1, -c.h / 2 - 1, c.w + 2, c.h + 2); ctx.fillStyle = c.c; ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h); ctx.globalAlpha = 1; }
    else { ctx.fillStyle = c.c; ctx.fillRect(-5, -3, 10, 6); }
    ctx.restore();
  }
  ctx.textAlign = 'center';
  for (const t of fx.texts) {
    const a = t.life / t.max;
    const sc = a > 0.8 ? easeOutBack((1 - a) / 0.2) : 1;
    ctx.globalAlpha = Math.min(1, a * 2);
    ctx.font = `${Math.round(t.size * sc)}px Lilita, sans-serif`;
    ctx.lineWidth = 5; ctx.strokeStyle = PAL.navy; ctx.strokeText(t.str, t.x, t.y);
    ctx.fillStyle = t.color; ctx.fillText(t.str, t.x, t.y);
  }
  ctx.globalAlpha = 1;
}

// A still picture of a room (used for the next-room preview). Draws into any canvas size.
export function drawPreview(canvas, st) {
  const c = canvas.getContext('2d');
  const k = canvas.width / W;
  c.setTransform(k, 0, 0, k, 0, 0);
  c.clearRect(0, 0, W, H);
  if (!st) return;
  draw(c, st, new FX(), 0);
  c.setTransform(1, 0, 0, 1, 0, 0);
}

// ---------- hand-made art ----------
function clearArtCaches() {
  sprites.clear(); blockBodies.clear(); bossArts.clear(); bgs.clear(); ceilings.clear(); rails.clear(); flippers.clear(); ringArts.clear();
  for (const k of Object.keys(cannonParts)) delete cannonParts[k];
}
onAssets(clearArtCaches);

// Every replaceable sprite, drawn the built-in way: tools/art.mjs saves these as PNG templates to paint over.
// w/h is the sprite's size in game units; the art file can be any resolution with the same shape.
export function artTemplates() {
  ignoreArt = true; clearArtCaches();
  const out = [];
  const add = (key, c, w, h, note = '') => out.push({ key, canvas: c, w, h, note });
  try {
    for (const k of BALL_KINDS) { const S = k === 'champ' || k === 'titan' ? 64 : 34; add('ball/' + k, ballSprite(k), S, S, 'ball fills about 72% of the box'); }
    for (const v of ENEMY_TYPES) add('enemy/' + v, enemySprite(v), 64, 64);
    for (const kind of Object.keys(BLOCK_COL)) {
      const s = 34, k = 4, c = document.createElement('canvas'); c.width = c.height = s * k;
      const g = c.getContext('2d'); g.scale(k, k);
      const [c1, c2] = BLOCK_COL[kind];
      drawBlockArt(g, kind, 0, 0, s, c1, c2, false, 0, false, 'square', 0);
      add('block/' + kind, c, s, s, 'face only: the game adds outline, shadow, cracks and cuts it to circles and triangles');
    }
    for (const id of Object.keys(BOSSES)) add('boss/' + id, bossArt(id), 330, 150, 'stands on the bottom edge');
    for (const [id, b] of Object.entries(BOSSES)) if (b.machine) for (const l of ['hull', 'gate', 'core']) add(`boss/${id}-${l}`, bossArt(id), BOSS_BOX[0], BOSS_BOX[1], 'machine boss layer (tools/blender/render.py): all three line up; hull front edge on the ground at ' + BOSS_ORIGIN + ' of the height');
    add('cannon/base', cannonPart('base'), 100, 50, 'cannon centre is at (50, 2); with a cannon/carriage file: 120 x 84, centre at (60, 40)');
    if (cannonPart('carriage')) add('cannon/carriage', cannonPart('carriage'), 96, 96, 'optional wheeled carriage, turns with the aim; pivot at the centre, pointing up');
    for (const el of Object.keys(CANNON_PAL)) {
      const look = { el, barrels: 1, heavy: false }, suf = el === 'base' ? '' : '-' + el;
      add('cannon/barrel' + suf, cannonPart('barrel', look), 80, 70, 'points up; turret centre at (40, 60)');
      add('cannon/ball' + suf, cannonPart('ball', look), 64, 64, 'turret ball, drawn upright');
    }
    add('pad/rail', railArt(120, 'none', false, false), 136, 30, 'bar 120 x 14 with 8 units around it; only the middle is stretched, the 22 units at each end keep their shape');
    add('pad/rail-gold', railArt(120, 'none', false, true), 136, 30, 'same as pad/rail');
    add('pad/flipper', flipperArt(120, false), 140, 33, 'bar 120 x 13 with 10 units around it; the 23 units at each end keep their shape');
    const blank = (w, h) => { const c = document.createElement('canvas'); c.width = w * 2; c.height = h * 2; return c; };
    const wp = 'built into the wall, seen like the arena; a 200-unit pad with 30 units of picture past each end; the ' + WP_CAP + ' units at each end keep their shape. Add @<theme> (wallpad/L@ember) per floor look';
    for (const k of ['L', 'L-gold', 'R', 'R-gold']) add('wallpad/' + k, blank(40, 260), 40, 260, wp + (k[0] === 'L' ? '; covers x -2..38' : '; covers x 502..542'));
    add('wallpad/T', blank(260, 64), 260, 64, wp + '; ceiling pad, cushion facing down, covers y 108..172');
    for (const type of Object.keys(RING_COL)) add('ring/' + type, ringArt(type, ''), 46, 46, 'hoop of radius 15, centred; the game adds the dark centre and the number');
    THEMES.forEach((T, i) => {
      add('bg/' + T.key, background(i), W, H, 'whole arena incl. walls; play lane is x ' + LANE_L + '-' + LANE_R);
      add('ceiling/' + T.key, ceilingArt(T), LANE_R - LANE_L, 64, 'top strip of block rooms');
    });
  } finally { ignoreArt = false; }
  clearArtCaches();   // the caches start fresh with art files on
  return out;
}

export function easeOut(t) { return 1 - Math.pow(1 - t, 3); }
export function easeOutBack(t) { const c1 = 1.70158, c3 = c1 + 1; t = Math.min(1, Math.max(0, t)); return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); }

// ---- ball trails (skins.js) ----
// Each ball remembers its last few spots (a render-only list on the ball); one stroke per segment age for all
// balls together, so a hundred balls still cost only a few draw calls.
let trail = null;
export function setTrail(t) { trail = t && t.cols ? t : null; }
const TRAIL_N = 6;
function drawTrails(ctx, players, now) {
  for (const u of players) {
    const tr = u._tr || (u._tr = []);
    tr.unshift(u.x, u.y); if (tr.length > TRAIL_N * 2) tr.length = TRAIL_N * 2;
  }
  ctx.save(); ctx.lineCap = 'round';
  const rainbow = trail.cols === 'rainbow';
  for (let k = 0; k < TRAIL_N - 1; k++) {
    const f = 1 - k / (TRAIL_N - 1);
    ctx.globalAlpha = 0.55 * f;
    ctx.strokeStyle = rainbow ? `hsl(${((now * 120 + k * 40) % 360).toFixed(0)},100%,65%)` : (k < 2 ? trail.cols[0] : trail.cols[1]);
    let w = 0, n = 0;
    ctx.beginPath();
    for (const u of players) {
      const tr = u._tr; if (!tr || tr.length < (k + 2) * 2 || u.dead) continue;
      const x0 = tr[k * 2], y0 = tr[k * 2 + 1], x1 = tr[k * 2 + 2], y1 = tr[k * 2 + 3];
      if (Math.abs(x1 - x0) + Math.abs(y1 - y0) > 80) continue;   // teleported: no streak across the field
      ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); w += u.r; n++;
    }
    if (!n) continue;
    ctx.lineWidth = (w / n) * 1.5 * f; ctx.stroke();
  }
  ctx.restore();
}

// ---- callouts: big words that pop up during play ("SMASHING!", "TRICK SHOT!") ----
// Each word is rendered once into a cached picture (no text drawing during play).
const calloutImg = new Map(), callouts = [];
export function addCallout(word, x, y, size = 30) {
  const key = word + '|' + size;
  if (!calloutImg.has(key)) calloutImg.set(key, textImage(word, size, { stroke: 6, drop: 4 }));
  callouts.push({ img: calloutImg.get(key), x: Math.max(110, Math.min(W - 110, x)), y, t0: performance.now() / 1000 });
  if (callouts.length > 4) callouts.shift();
}
function drawCallouts(ctx) {
  const now = performance.now() / 1000;
  for (let i = callouts.length - 1; i >= 0; i--) {
    const c = callouts[i], a = now - c.t0;
    if (a > 1.1) { callouts.splice(i, 1); continue; }
    const pop = a < 0.12 ? 0.4 + (a / 0.12) * 0.8 : a < 0.22 ? 1.2 - ((a - 0.12) / 0.1) * 0.2 : 1;
    ctx.save(); ctx.globalAlpha = Math.min(1, (1.1 - a) * 4);
    ctx.translate(c.x, c.y - a * 40); ctx.scale(pop, pop);
    ctx.drawImage(c.img, -c.img.w / 2, -c.img.h / 2, c.img.w, c.img.h);
    ctx.restore();
  }
}

// evolved balls (items.js evolutions) wear a glowing ring in their evolution's colour; one path per colour
function drawEvoRings(ctx, players, now) {
  let any = false; for (const u of players) if (u.evo) { any = true; break; }
  if (!any) return;
  ctx.save(); ctx.lineWidth = 3; ctx.globalAlpha = 0.75 + 0.25 * Math.sin(now * 8);
  for (const [k, col] of Object.entries(EVO_COLOR)) {
    ctx.beginPath(); let n = 0;
    for (const u of players) if (u.evo === k && !u.dead) { ctx.moveTo(u.x + u.r + 3, u.y); ctx.arc(u.x, u.y, u.r + 3, 0, Math.PI * 2); n++; }
    if (n) { ctx.strokeStyle = col; ctx.stroke(); }
  }
  ctx.restore();
}

// the level-up bar (sim.js gainXp): a thin bar along the bottom of the field, pulsing when nearly full
function drawXpBar(ctx, st) {
  const run = st.run; if (run.lvlXp === undefined && !run.lvl) return;
  const f = Math.min(1, (run.lvlXp || 0) / lvlNeed(run.lvl || 0)), x = LANE_L + 8, w = LANE_R - LANE_L - 16, y = H - 16, h = 7;
  ctx.save();
  ctx.fillStyle = 'rgba(12,12,40,.6)'; roundRect(ctx, x - 2, y - 2, w + 4, h + 4, 5); ctx.fill();
  const g = ctx.createLinearGradient(x, 0, x + w, 0); g.addColorStop(0, '#35E0B8'); g.addColorStop(1, '#7FD8FF');
  ctx.fillStyle = g; if (f > 0.01) { roundRect(ctx, x, y, Math.max(h, w * f), h, 3.5); ctx.fill(); }
  if (f > 0.85) { ctx.globalAlpha = 0.4 + 0.4 * Math.sin(st.t * 14); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; roundRect(ctx, x - 2, y - 2, w + 4, h + 4, 5); ctx.stroke(); }
  ctx.restore();
}

// crit numbers (sim.js blockHit 'crit'): a big gold number that pops off the block and floats up
const crits = [];
export function addCrit(x, y, n) { crits.push({ x, y, s: String(n), t0: performance.now() / 1000 }); if (crits.length > 12) crits.shift(); }
function drawCrits(ctx) {
  const now = performance.now() / 1000;
  for (let i = crits.length - 1; i >= 0; i--) {
    const c = crits[i], a = now - c.t0;
    if (a > 0.9) { crits.splice(i, 1); continue; }
    const pop = a < 0.1 ? 0.5 + a * 9 : a < 0.2 ? 1.4 - (a - 0.1) * 4 : 1;
    ctx.save(); ctx.globalAlpha = Math.min(1, (0.9 - a) * 5);
    ctx.translate(c.x, c.y - a * 50); ctx.scale(pop, pop);
    ctx.fillStyle = 'rgba(255,190,40,.45)'; ctx.beginPath(); ctx.arc(0, 0, 10 + c.s.length * 6, 0, Math.PI * 2); ctx.fill();
    drawLabel(ctx, c.s, 34, 0, 0);
    ctx.restore();
  }
}

// the cannon's aura colour: the newest evolution's, else the element its balls carry
const EL_AURA = { fire: '#FF8A2E', ice: '#7FD8FF', storm: '#B88BFF', poison: '#7CFF5A', gold: '#FFD84D' };
function cannonAura(run) {
  const evos = (run.synergies || []).filter((id) => id.startsWith('evo_'));
  if (evos.length) return EVO_COLOR[evos[evos.length - 1].slice(4)];
  return EL_AURA[cannonLook(run.stats).el] || null;
}

// ---- boss animation: the rendered layers move as one, anchored at the boss's feet ----
// Everyone breathes, lunges when it acts (M.act), flinches when hit and sinks away when beaten; each boss adds its
// own motion. Small amounts only: the shootable parts are drawn separately and must still line up.
const BOSS_MOTION = {
  twins: { bob: 6, rate: 1.3 }, stormidol: { bob: 8, rate: 1.0 }, shade: { bob: 5, rate: 1.7, sway: 0.02 },
  broodmother: { rock: 0.015, rate: 1.2 }, frostking: { rock: 0.012, rate: 0.9 }, colossus: { breathe: 0.025, rate: 0.8 },
  hive: { breathe: 0.03, rate: 0.9 }, siege: { tick: true }, heart: { beat: true }, warden: { rumble: true }, gatekeeper: {}, pyre: { breathe: 0.02, rate: 2.2 },
};
function withBossAnim(ctx, st, now, cx, draw) {
  const M = st.machine, f = st.fort, m = BOSS_MOTION[st.def.boss] || {}, base = FORT_Y + 10;
  const act = Math.max(0, ...Object.values(M.act || {}));
  let sx = 1, sy = 1 + Math.sin(now * (m.rate || 1.6)) * (m.breathe || 0.012), dy = 0, rot = 0, jx = 0;
  if (m.bob) dy -= (Math.sin(now * m.rate) * 0.5 + 0.5) * m.bob;
  if (m.sway) rot += Math.sin(now * m.rate * 0.7) * m.sway;
  if (m.rock) rot += Math.sin(now * m.rate) * m.rock;
  if (m.tick) { sy = 1 + (Math.floor(now * 2) % 2 ? 0.012 : -0.006); }
  if (m.beat) { const c = M.core, per = c.period || 2.4, ph = (st.t % per) / per; const b = ph < 0.12 ? Math.sin(ph / 0.12 * Math.PI) : 0; sx += b * 0.05; sy += b * 0.06; }
  if (m.rumble && (M.heat || 0) > 0.4) jx += Math.sin(now * 55) * 2.5 * (M.heat - 0.4);
  // an attack: squash then lunge toward the player
  sy *= 1 + 0.05 * act; sx *= 1 - 0.025 * act; dy += 6 * act;
  // a hit: a small flinch
  if (f.flash > 0) { sx *= 1 - 0.015 * f.flash; jx += Math.sin(now * 90) * 1.5 * f.flash; }
  // beaten: it shudders, sinks and fades
  let alpha = 1;
  if (f.hp <= 0) {
    f.deadAt = f.deadAt || now; const k = Math.min(1, (now - f.deadAt) / 1.4);
    jx += Math.sin(now * 70) * 4 * (1 - k); dy += k * 40; sy *= 1 - 0.15 * k; alpha = 1 - k;
  }
  ctx.save(); ctx.globalAlpha *= alpha;
  ctx.translate(cx + jx, base + dy); ctx.rotate(rot); ctx.scale(sx, sy); ctx.translate(-cx, -base);
  draw();
  ctx.restore();
}
