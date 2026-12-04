// Living scenery: the animated bands above and below the room on tall screens (flowing magma, an icy
// river, a stream, storm clouds, a conveyor, a pulsing vein) and the life on the room's floor (glow
// running through the grout, drifting cloud shadows). Everything is drawn from a few cached textures
// and glow sprites, so it costs a handful of drawImage calls a frame; low quality turns most of it off.
import { art } from './assets.js';

const W = 540, LANE_L = 26, LANE_R = 514, FLOOR_END = 902;
const TILE = (LANE_R - LANE_L) / 12;   // matches the tiles in the Blender arena pictures

// ---------- tileable noise textures ----------
// a table of random values instead of a sin() hash per sample: several times faster on phones
const RND = new Float32Array(4096);
{ let q = 12345; for (let i = 0; i < RND.length; i++) { q = (q * 1103515245 + 12345) >>> 0; RND[i] = (q >>> 8) / 16777216; } }
function lattice(seed) {
  const h = (x, y) => RND[((x * 73856093) ^ (y * 19349663) ^ (seed * 83492791)) & 4095];
  return (x, y, px, py) => {   // value noise, periodic in px x py cells
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const w = (a, p) => ((a % p) + p) % p;
    const a = h(w(ix, px), w(iy, py)), b = h(w(ix + 1, px), w(iy, py)), c = h(w(ix, px), w(iy + 1, py)), d = h(w(ix + 1, px), w(iy + 1, py));
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
}
// w x h pixels, cx x cy noise cells for the first octave; paint(v, v2, u, t) -> [r, g, b, a] (0..255).
// Returns a job that fills the texture a few rows at a time (run(until) works until that time), so
// building one never stalls a frame; see prepareScenery.
function noiseTex(w, h, cx, cy, seed, paint, oct = 4) {
  const n1 = lattice(seed), n2 = lattice(seed + 17);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'), img = g.createImageData(w, h), d = img.data;
  let y = 0;
  return {
    c, done: false,
    run(until) {
      for (; y < h && performance.now() < until; y++) for (let x = 0; x < w; x++) {
        let v = 0, v2 = 0, amp = 0.5, f = 1;
        for (let o = 0; o < oct; o++) {
          const u = (x / w) * cx * f, t = (y / h) * cy * f;
          v += n1(u, t, cx * f, cy * f) * amp; v2 += n2(u, t, cx * f, cy * f) * amp; amp /= 2; f *= 2;
        }
        const [r, gg, b, a] = paint(v / 0.9375, v2 / 0.9375, x / w, y / h);
        const i = (y * w + x) * 4; d[i] = r; d[i + 1] = gg; d[i + 2] = b; d[i + 3] = a;
      }
      if (y >= h && !this.done) { g.putImageData(img, 0, 0); this.done = true; }
      return this.done;
    },
  };
}
const hex = (s) => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
function ramp(stops, v) {   // stops: [[pos, '#rrggbb'], ...]
  v = Math.max(0, Math.min(1, v));
  for (let i = 1; i < stops.length; i++) if (v <= stops[i][0]) {
    const [p0, c0] = stops[i - 1], [p1, c1] = stops[i], k = (v - p0) / (p1 - p0 || 1), A = hex(c0), B = hex(c1);
    return [A[0] + (B[0] - A[0]) * k, A[1] + (B[1] - A[1]) * k, A[2] + (B[2] - A[2]) * k];
  }
  return hex(stops[stops.length - 1][1]);
}
const smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const ridge = (v) => 1 - Math.abs(2 * v - 1);

// ---------- one look per theme ----------
// base: the flowing surface; over: what floats on it (crust, floes, leaves ...), moving at its own speed.
// Textures are 448 x 128 pixels for 640 x 183 game units, so they tile across the 540-wide stage.
const TW = 448, TH = 128, TS = 640 / 448;
const LOOKS = {
  ember: {
    base: () => noiseTex(TW, TH, 8, 3, 3, (v, v2) => { const r = ridge(v) ** 5; const c = ramp([[0, '#6A0E06'], [0.35, '#D43A08'], [0.7, '#FF8A1E'], [1, '#FFE27A']], r * 0.85 + v2 * 0.25); return [...c, 255]; }),
    over: () => noiseTex(TW, TH, 9, 3, 9, (v) => { const a = smooth(0.6, 0.66, v), rim = smooth(0.55, 0.61, v) - a; const k = Math.min(1, rim * 3); return [34 + 110 * k, 20 + 20 * k, 24, 255 * Math.max(a, rim * 0.6)]; }),
    speed: [14, 9], edge: ['#2A161C', '#4A2830', '#FF7A2A'], glow: '#FF6A1A', bubble: '#FFC060',
  },
  frost: {
    base: () => noiseTex(TW, TH, 6, 2, 5, (v, v2) => { const r = ridge(v2) ** 6; const c = ramp([[0, '#1E4F86'], [0.6, '#3C86C2'], [1, '#B8ECFF']], v * 0.6 + r * 0.5); return [...c, 255]; }),
    over: () => noiseTex(TW, TH, 7, 2, 21, (v) => { const a = smooth(0.6, 0.66, v); const c = v > 0.7 ? [255, 255, 255] : [214, 240, 255]; return [...c, 245 * a]; }),
    speed: [22, 12], edge: ['#6FA8CE', '#D8F2FF', '#FFFFFF'], glow: '#C8F0FF', bubble: '#FFFFFF',
  },
  meadow: {
    base: () => noiseTex(TW, TH, 7, 2, 2, (v, v2) => { const r = ridge(v2) ** 8; const c = ramp([[0, '#1F6F86'], [0.55, '#2F9AAE'], [1, '#C8FFF4']], v * 0.55 + r * 0.6); return [...c, 255]; }),
    over: () => noiseTex(TW, TH, 11, 3, 33, (v, v2) => { const a = smooth(0.67, 0.71, v); const c = v2 > 0.55 ? [110, 190, 80] : [70, 150, 70]; return [...c, 255 * a]; }),
    speed: [26, 18], edge: ['#3E8A44', '#6CC85E', '#EFFF9A'], glow: '#EFFF9A', bubble: '#E8FFFF',
  },
  storm: {
    base: () => noiseTex(TW, TH, 5, 2, 7, (v) => { const c = ramp([[0, '#14163E'], [0.5, '#2A2D6E'], [1, '#5A5EB0']], v); return [...c, 255]; }),
    over: () => noiseTex(TW, TH, 4, 2, 41, (v, v2) => { const a = smooth(0.45, 0.7, v); const c = ramp([[0, '#3A3E86'], [1, '#8C90D8']], v2); return [...c, 230 * a]; }),
    speed: [10, 30], edge: ['#22255A', '#474A99', '#B48CFF'], glow: '#B48CFF', bubble: '#E0D0FF',
  },
  iron: {
    base: () => noiseTex(TW, TH, 10, 3, 11, (v, v2, u) => { const seam = (u * 640) % 32 < 2.5 ? 0.55 : 1; const c = ramp([[0, '#2A303C'], [1, '#4A5262']], v * 0.5 + 0.3); return [c[0] * seam, c[1] * seam, c[2] * seam, 255]; }, 2),
    over: () => noiseTex(TW, TH, 4, 2, 51, (v) => [255, 255, 255, 40 * smooth(0.55, 0.8, v)], 3),
    speed: [40, 6], edge: ['#3A4152', '#7A8494', '#FFC040'], glow: '#FFB020', bubble: '#FFFFFF',
  },
  heart: {
    base: () => noiseTex(TW, TH, 6, 2, 13, (v, v2) => { const r = ridge(v2) ** 4; const c = ramp([[0, '#3E0820'], [0.5, '#7A1240'], [1, '#E0487E']], v * 0.55 + r * 0.45); return [...c, 255]; }),
    over: () => noiseTex(TW, TH, 14, 4, 61, (v) => { const a = smooth(0.7, 0.72, v); const core = smooth(0.74, 0.78, v); return [255 - 70 * core, 70 + 20 * core, 110, 230 * a]; }),
    speed: [16, 24], edge: ['#661638', '#A8305E', '#FF6E98'], glow: '#FF3F78', bubble: '#FF9AB8',
  },
};
// Textures are built in the background, ~6 ms at a time, the theme asked for first. A band whose
// texture is not ready yet shows a plain fill for those few frames instead of freezing the game.
const jobs = new Map(), queue = [];
let pumping = false;
function job(key, which) {
  const id = key + '/' + which;
  if (!jobs.has(id)) jobs.set(id, LOOKS[key][which]());
  return jobs.get(id);
}
function pump() {
  if (pumping) return;
  pumping = true;
  const tick = () => {
    const until = performance.now() + 6;
    while (queue.length && performance.now() < until) if (queue[0].run(until)) queue.shift();
    if (queue.length) setTimeout(tick, 16); else pumping = false;
  };
  setTimeout(tick, 0);
}
export function prepareScenery(key, urgent = false) {
  if (!LOOKS[key] || art(`scenery/${key}-base`)) return;   // nothing to build when the strip is rendered
  for (const which of ['over', 'base']) {
    const j = job(key, which);
    if (j.done) continue;
    const at = queue.indexOf(j);
    if (at >= 0) { if (!urgent) continue; queue.splice(at, 1); }
    if (urgent) queue.unshift(j); else queue.push(j);
  }
  pump();
}
export function prepareAllScenery() { for (const key of Object.keys(LOOKS)) prepareScenery(key); }
function tex(key, which) {
  // rendered strips (tools/blender/scenery.py) when there are some; else the code-made noise
  const pic = art(`scenery/${key}-${which}`);
  if (pic) return pic;
  const j = job(key, which);
  if (j.done) return j.c;
  if (!queue.includes(j)) prepareScenery(key, true);
  return null;
}
// a texture scrolled sideways across a band (x offset wraps), stretched to the band's height
function scroll(ctx, img, x0, y, h, off) {
  if (!img) return;
  const w = img.tagName === 'IMG' ? 640 : img.width * TS;   // a rendered strip covers 640 game units
  let x = -(((off % w) + w) % w);
  for (; x < W; x += w) ctx.drawImage(img, x0 + x, y, w, h);
}

// ---------- bands ----------
const bubbles = [];
let bubbleKey = '';
function glow(ctx, x, y, r, col, a) {   // a cached soft sprite, no new gradient per frame
  ctx.globalAlpha = a; ctx.drawImage(soft(col), x - r * 1.4, y - r * 1.4, r * 2.8, r * 2.8); ctx.globalAlpha = 1;
}
function band(ctx, key, L, y, h, now, dir, low, side) {
  if (h <= 0) return;
  ctx.save();
  ctx.beginPath(); ctx.rect(0, y, W, h); ctx.clip();
  ctx.fillStyle = L.edge[0]; ctx.fillRect(0, y, W, h);   // shows only until the textures are built
  scroll(ctx, tex(key, 'base'), 0, y, h, now * L.speed[0] * dir);
  scroll(ctx, tex(key, 'over'), 0, y, h, now * L.speed[1] * dir + (side ? 200 : 0));
  // theme touches
  if (key === 'ember') {   // the magma breathes and throws up the odd bubble
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.1 + 0.08 * Math.sin(now * 1.3 + side);
    ctx.fillStyle = L.glow; ctx.fillRect(0, y, W, h); ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  } else if (key === 'storm') {   // lightning in the clouds
    const f = Math.sin(now * 0.9 + side * 2.1) * Math.sin(now * 2.3 + side);
    if (f > 0.93) {
      ctx.globalAlpha = (f - 0.93) * 9; ctx.fillStyle = '#D8D0FF'; ctx.fillRect(0, y, W, h); ctx.globalAlpha = 1;
      const bx = 60 + ((Math.floor(now * 3) * 97 + side * 211) % 420);
      ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(bx, y);
      let yy = y, xx = bx; while (yy < y + h) { yy += 10 + ((xx * 7) % 9); xx += ((yy * 13) % 21) - 10; ctx.lineTo(xx, yy); }
      ctx.stroke();
    }
  } else if (key === 'heart') {   // the vein pulses with the heartbeat
    const t = (now * 1.15) % 1, beat = Math.max(Math.exp(-(((t - 0.1) / 0.05) ** 2)), 0.75 * Math.exp(-(((t - 0.3) / 0.06) ** 2)));
    ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.22 * beat; ctx.fillStyle = L.glow; ctx.fillRect(0, y, W, h);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  } else if (key === 'iron') {   // hazard stripes along the belt edges
    for (const yy of [y + 3, y + h - 9]) for (let x = (((now * L.speed[0] * dir) % 24) + 24) % 24 - 24; x < W; x += 24) {
      ctx.fillStyle = 'rgba(255,192,40,.55)'; ctx.beginPath(); ctx.moveTo(x, yy); ctx.lineTo(x + 12, yy); ctx.lineTo(x + 18, yy + 6); ctx.lineTo(x + 6, yy + 6); ctx.fill();
    }
  }
  // bubbles / sparkles / cells rising out of the surface
  if (!low) {
    for (const b of bubbles) {
      if (b.side !== side) continue;
      const k = (now - b.t0) / b.life;
      if (k < 0 || k > 1) continue;
      const bx = b.x + dir * L.speed[0] * (now - b.t0), by = y + b.y * h;
      if (key === 'ember' || key === 'heart') {
        ctx.strokeStyle = L.bubble; ctx.globalAlpha = (1 - k) * 0.8; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(bx, by, 2 + k * 9, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1;
        if (k < 0.3) glow(ctx, bx, by, 14, L.glow, 0.6 * (1 - k / 0.3));
      } else {
        ctx.globalCompositeOperation = 'lighter'; glow(ctx, bx, by, 8 + 6 * Math.sin(k * Math.PI), L.bubble, 0.7 * Math.sin(k * Math.PI)); ctx.globalCompositeOperation = 'source-over';
      }
    }
  }
  // shade towards the room so the band reads as lower than the floor
  const sh = ctx.createLinearGradient(0, side ? y : y + h, 0, side ? y + 22 : y + h - 22);
  sh.addColorStop(0, 'rgba(10,6,24,.55)'); sh.addColorStop(1, 'rgba(10,6,24,0)');
  ctx.fillStyle = sh; ctx.fillRect(0, y, W, h);
  ctx.restore();
}
// the ledge between the room and a band: a stone lip with a highlight and a little glow from below
function lip(ctx, L, y, up) {
  const t = 7;
  ctx.fillStyle = L.edge[0]; ctx.fillRect(0, up ? y - t : y, W, t);
  ctx.fillStyle = L.edge[1]; ctx.fillRect(0, up ? y - t : y + t - 2.5, W, 2.5);
  ctx.globalAlpha = 0.35; ctx.fillStyle = L.edge[2]; ctx.fillRect(0, up ? y - 1.5 : y, W, 1.5); ctx.globalAlpha = 1;
}
// Bands in room coordinates: the top one from y0 down to y1 (it meets the ceiling in block rooms),
// the bottom one from b0 to b1. Cheap enough to stay on in low quality: two scrolled images each.
export function drawBands(ctx, key, now, y0, y1, b0, b1, low) {
  const L = LOOKS[key] || LOOKS.meadow;
  if (bubbleKey !== key) { bubbleKey = key; bubbles.length = 0; }
  // spawn a few bubbles / sparkles
  if (!low && bubbles.length < 10 && Math.random() < 0.06) bubbles.push({ x: Math.random() * W, y: 0.25 + Math.random() * 0.6, t0: now, life: 0.8 + Math.random() * 0.8, side: Math.random() < 0.4 ? 0 : 1 });
  for (let i = bubbles.length - 1; i >= 0; i--) if (now - bubbles[i].t0 > bubbles[i].life) bubbles.splice(i, 1);
  if (y1 > y0) { band(ctx, key, L, y0, y1 - y0, now, -1, low, 0); lip(ctx, L, y1, true); }
  if (b1 > b0) { band(ctx, key, L, b0, b1 - b0, now, 1, low, 1); lip(ctx, L, b0, false); }
}

// ---------- the room's floor ----------
// Grout lines (where the tiles meet) as one clip path; light runs along them inside the clip.
let grout = null;
function groutPath() {
  if (grout) return grout;
  grout = new Path2D();
  for (let i = 1; i < 12; i++) grout.rect(LANE_L + i * TILE - 1.6, 0, 3.2, FLOOR_END);
  for (let y = TILE; y < FLOOR_END; y += TILE) grout.rect(LANE_L, y - 1.6, LANE_R - LANE_L, 3.2);
  return grout;
}
const sprites = new Map();
function soft(col) {   // a soft round light, cached per colour
  let c = sprites.get(col);
  if (c) return c;
  c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, col); gr.addColorStop(0.45, col + '88'); gr.addColorStop(1, col + '00');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  sprites.set(col, c);
  return c;
}
// slow wandering spots: positions are smooth functions of time, so nothing needs to be stored
function wander(i, now, sp) {
  const a = i * 2.39996;
  return [LANE_L + (0.5 + 0.45 * Math.sin(now * sp * 0.37 + a * 3)) * (LANE_R - LANE_L), (0.5 + 0.47 * Math.sin(now * sp * 0.23 + a * 5.1)) * FLOOR_END];
}
const FLOOR = {
  ember: { col: '#FF7A1E', n: 4, r: 130, sp: 0.6, a: 0.5 },
  storm: { col: '#B48CFF', n: 4, r: 90, sp: 2.2, a: 0.7 },
  heart: { col: '#FF3F78', n: 4, r: 150, sp: 0.4, a: 0.5 },
  frost: { col: '#FFFFFF', n: 3, r: 110, sp: 0.5, a: 0.4 },
  iron: { col: '#FFC040', n: 2, r: 110, sp: 0.8, a: 0.4 },
  meadow: { col: '#EFFF9A', n: 3, r: 110, sp: 0.5, a: 0.35 },
};
export function drawFloorLife(ctx, key, now, low) {
  const F = FLOOR[key] || FLOOR.meadow;
  ctx.save();
  // cloud shadows drifting over the whole floor (meadow, frost, storm): very soft, they only move the light around
  if (key === 'meadow' || key === 'frost' || key === 'storm') {
    const sh = soft(key === 'storm' ? '#0A0A30' : '#103020');
    ctx.globalAlpha = key === 'storm' ? 0.22 : 0.13;
    for (let i = 0; i < 3; i++) {
      const x = ((now * 9 + i * 260) % 900) - 180, y = 120 + i * 270 + Math.sin(now * 0.1 + i) * 40;
      ctx.drawImage(sh, x - 170, y - 110, 340, 220);
    }
  }
  // light running through the grout
  ctx.clip(groutPath());
  ctx.globalCompositeOperation = 'lighter';
  const pulse = key === 'heart' ? (() => { const t = (now * 1.15) % 1; return 0.35 + 0.65 * Math.max(Math.exp(-(((t - 0.1) / 0.05) ** 2)), 0.75 * Math.exp(-(((t - 0.3) / 0.06) ** 2))); })()
    : key === 'storm' ? (Math.sin(now * 13) * Math.sin(now * 7.3) > 0.2 ? 1 : 0.45) : 0.75 + 0.25 * Math.sin(now * 1.4);
  const img = soft(F.col);
  for (let i = 0; i < (low ? Math.min(3, F.n) : F.n); i++) {
    const [x, y] = wander(i, now, F.sp);
    ctx.globalAlpha = F.a * pulse;
    ctx.drawImage(img, x - F.r, y - F.r, F.r * 2, F.r * 2);
  }
  if (key === 'frost' || key === 'iron') {   // a slow shine sweeping down the floor
    const y = ((now * (key === 'iron' ? 160 : 70)) % 1600) - 300;
    const gr = ctx.createLinearGradient(0, y - 60, 0, y + 60);
    gr.addColorStop(0, F.col + '00'); gr.addColorStop(0.5, F.col + 'AA'); gr.addColorStop(1, F.col + '00');
    ctx.globalAlpha = 0.3; ctx.fillStyle = gr; ctx.fillRect(LANE_L, y - 60, LANE_R - LANE_L, 120);
  }
  ctx.restore();
}
