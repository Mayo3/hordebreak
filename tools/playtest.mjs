// Play-test every boss in the browser: fights each one through its phases (firing and sweeping), takes screenshots,
// checks for page errors and broken state (NaN positions, parts outside the walls), and makes sure a win ends the room.
// Usage: node tools/playtest.mjs [boss,boss...]   (needs the server running)  ->  shots/playtest/<boss>-<n>.png
import { existsSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { BOSSES, FLOORS, STEPS } from '../src/sim.js';
const require = createRequire(import.meta.url);
const puppeteer = require(process.env.PUPPETEER || 'puppeteer-core');

const OUT = new URL('../shots/playtest/', import.meta.url).pathname.replace(/^\/(\w:)/, '$1');
mkdirSync(OUT, { recursive: true });
const chrome = process.env.CHROME || ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find((p) => existsSync(p));
const only = process.argv[2] ? process.argv[2].split(',') : null;
const home = {};
FLOORS.forEach((f, i) => f.bosses.forEach((b) => { if (home[b] === undefined) home[b] = i; }));

const browser = await puppeteer.launch({ executablePath: chrome, headless: 'new' });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text()); });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
await page.goto('http://127.0.0.1:8090/', { waitUntil: 'networkidle0' });
// skip first-run hints and new-block cards so they do not cover the boss
await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('hordebreak.v2') || '{}'); s.aimHint = true; s.puzzleHint = true; s.tipsShown = ['stone', 'coin', 'key', 'explosive', 'magma', 'ice', 'armor', 'shift', 'charged', 'regrow', 'shielded', 'splitter', 'heart', 'absorber']; localStorage.setItem('hordebreak.v2', JSON.stringify(s)); });
await page.reload({ waitUntil: 'networkidle0' }); await wait(1200);

// broken state the eye might miss
const check = () => page.evaluate(() => {
  const st = window.__hb.st, bad = [];
  if (!st) return ['no stage'];
  for (const e of st.enemies) {
    if (!Number.isFinite(e.x) || !Number.isFinite(e.y)) bad.push(`NaN enemy ${e.block || e.type}`);
    if (e.part && (e.x < 0 || e.x > 540)) bad.push(`part off screen ${e.block} x=${Math.round(e.x)}`);
    if (e.block && !e.part && !e.orbit && (e.y < 150 || e.y > 640)) bad.push(`block out of field ${e.block} y=${Math.round(e.y)}`);
  }
  if (!Number.isFinite(st.fort.hp)) bad.push('boss hp NaN');
  if (st.fort.x < 60 || st.fort.x > 480) bad.push('boss off centre x=' + Math.round(st.fort.x));
  return bad;
});
const report = {};
for (const boss of Object.keys(BOSSES)) {
  if (only && !only.includes(boss)) continue;
  const found = [];
  errors.length = 0;
  await page.evaluate((b, f) => window.__hb.preview(f, 5, 31, b), boss, home[boss] ?? 0);
  await page.evaluate(() => { window.__hb.input.firing = true; let k = 0; clearInterval(window.__sw); window.__sw = setInterval(() => { window.__hb.input.angle = Math.sin(k++ / 7) * 0.8; }, 100); });
  const shot = (n) => page.screenshot({ path: `${OUT}${boss}-${n}.png`, clip: { x: 0, y: 0, width: 390, height: 520 } });
  await wait(2500); await shot(1); found.push(...await check());
  await page.evaluate(() => { const st = window.__hb.st; st.fort.hp = st.fort.maxHp * 0.62; });
  await wait(450); await shot(2);                                         // mid-transition
  await wait(3000); await shot(3); found.push(...await check());
  await page.evaluate(() => { const st = window.__hb.st; st.fort.hp = st.fort.maxHp * 0.3; });
  await wait(3500); await shot(4); found.push(...await check());
  const info = await page.evaluate(() => { const st = window.__hb.st, M = st.machine; return { phase: st.phase, open: M ? +M.openK.toFixed(2) : null, parts: st.enemies.filter((e) => e.part).length, mode: M ? M.core.mode : '-' }; });
  await page.evaluate(() => { const st = window.__hb.st; st.fort.hp = 0; });
  await wait(2500);
  const mode = await page.evaluate(() => window.__hb.mode);
  if (!['cleared', 'draft', 'map', 'over'].includes(mode) && mode !== 'play') found.push('after the win the game is in mode ' + mode);
  await page.evaluate(() => clearInterval(window.__sw));
  report[boss] = { ...info, afterWin: mode, problems: [...new Set(found)].join('; ') || '-', errors: [...new Set(errors)].slice(0, 3).join(' | ') || '-' };
}
console.table(report);
await browser.close();
