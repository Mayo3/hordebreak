// Desktop performance bench: plays heavy scenes in Chrome with the CPU slowed down (like a mid-range phone),
// records frame times and a CPU profile, and prints the slowest functions (self time).
// Usage: node tools/perf-bench.mjs [cpuSlowdown=4] [url=http://127.0.0.1:8090/]   (needs the server running)
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const puppeteer = require(process.env.PUPPETEER || 'puppeteer-core');

const SLOW = +process.argv[2] || 4, URL = process.argv[3] || 'http://127.0.0.1:8090/';
const chrome = process.env.CHROME || ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find((p) => existsSync(p));
const browser = await puppeteer.launch({ executablePath: chrome, headless: 'new', args: ['--disable-gpu-vsync', '--disable-frame-rate-limit'] });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
await page.goto(URL, { waitUntil: 'networkidle0' });
await wait(800);
const cdp = await page.createCDPSession();
await cdp.send('Emulation.setCPUThrottlingRate', { rate: SLOW });

// scenes: [label, floor, room, seed, boss, items]
const SCENES = [
  ['floor 1 room', 0, 2, 11, null, []],
  ['floor 5 dense', 4, 3, 12, null, ['hotglass', 'ricochet', 'multiball', 'ember', 'staticrounds']],
  ['floor 6 many balls', 5, 3, 13, null, ['hotglass', 'prism', 'multiball', 'springs', 'scatter', 'pool', 'mitosis', 'queen', 'echo']],
  ['floor 5 boss', 4, 5, 14, 'siege', ['hotglass', 'ricochet', 'ember', 'earthquake', 'brushfire']],
];
const lowArg = process.env.LOW ? true : false;
const results = [];
await cdp.send('Profiler.enable');
await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
await cdp.send('Profiler.start');
for (const [label, floor, room, seed, boss, items] of SCENES) {
  await page.evaluate((f, r, s, b, its, low) => {
    window.__hb.quality.low = low; window.__hb.quality.lockRes = true; window.__hb.quality.res = 1; dispatchEvent(new Event('resize'));
    window.__hb.preview(f, r, s, b);
    for (const id of its) window.__hb.give(id);
    window.__hb.run.coreHp = window.__hb.run.coreMax = 1e9;   // never lose during the bench
  }, floor, room, seed, boss, items, lowArg);
  await wait(1200);
  const r = await page.evaluate(() => new Promise((res) => {
    const input = window.__hb.input; input.firing = true;
    const ft = []; let last = performance.now(), k = 0, maxBalls = 0;
    const f = (t) => {
      ft.push(t - last); last = t; k++;
      input.angle = Math.sin(k / 50) * 0.9;
      const st = window.__hb.st; if (st) maxBalls = Math.max(maxBalls, st.players.length);
      if (ft.length < 420) requestAnimationFrame(f);
      else {
        ft.shift(); const s = [...ft].sort((a, b) => a - b);
        res({ mode: window.__hb.mode, avg: ft.reduce((a, b) => a + b, 0) / ft.length, p95: s[Math.floor(s.length * 0.95)], worst: s[s.length - 1], over33: ft.filter((x) => x > 33.4).length, maxBalls, blocks: st ? st.enemies.filter((e) => e.block && !e.dead).length : 0 });
      }
    };
    requestAnimationFrame(f);
  }));
  results.push({ scene: label, mode: r.mode, 'avg ms': r.avg.toFixed(1), 'p95 ms': r.p95.toFixed(1), 'worst ms': r.worst.toFixed(0), '>33ms frames': r.over33, balls: r.maxBalls, blocks: r.blocks });
}
const { profile } = await cdp.send('Profiler.stop');
console.log(`CPU slowed ${SLOW}x, ${process.env.LOW ? 'LOW' : 'HIGH'} effects`);
console.table(results);
// self time per function
const self = new Map(), byId = new Map(profile.nodes.map((n) => [n.id, n]));
const dt = profile.timeDeltas; let total = 0;
profile.samples.forEach((id, i) => {
  const n = byId.get(id), cf = n.callFrame, key = `${cf.functionName || '(anon)'} ${cf.url.split('/').pop()}:${cf.lineNumber + 1}`;
  const d = (dt[i] || 0) / 1000; total += d; self.set(key, (self.get(key) || 0) + d);
});
const top = [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 22);
console.log('top self time (ms, % of profile):');
for (const [k, v] of top) console.log(String(v.toFixed(0)).padStart(7), (100 * v / total).toFixed(1).padStart(5) + '%', k);
// who calls the expensive canvas calls (parents of these nodes, by self time)
const parentOf = new Map(); for (const n of profile.nodes) for (const c of n.children || []) parentOf.set(c, n);
const watch = new Set((process.env.WATCH || 'getImageData,getContext,labelSprite,strokeText,createLinearGradient,createRadialGradient,putImageData,scale').split(','));
const callers = new Map();
profile.samples.forEach((id, i) => {
  const n = byId.get(id); if (!watch.has(n.callFrame.functionName)) return;
  const p = parentOf.get(n.id), cf = p ? p.callFrame : null, key = `${n.callFrame.functionName} <- ${cf ? (cf.functionName || '(anon)') + ' ' + cf.url.split('/').pop() + ':' + (cf.lineNumber + 1) : '?'}`;
  callers.set(key, (callers.get(key) || 0) + (dt[i] || 0) / 1000);
});
console.log('callers of expensive canvas calls (ms):');
for (const [k, v] of [...callers.entries()].sort((a, b) => b[1] - a[1]).slice(0, 14)) console.log(String(v.toFixed(0)).padStart(7), k);
await browser.close();
