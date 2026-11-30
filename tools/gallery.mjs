// Gallery of every floor (a battle room and the boss room) and every block kind, for looking the game over.
// Usage: node tools/gallery.mjs [url=http://127.0.0.1:8090/]   (needs the server running and Chrome or Edge)
// Writes shots/gallery/*.png and shots/gallery.html; open http://127.0.0.1:8090/shots/gallery.html
import { existsSync, mkdirSync, writeFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { FLOORS, BLOCKS, BOSSES, STEPS } from '../src/sim.js';
const require = createRequire(import.meta.url);
const puppeteer = require(process.env.PUPPETEER || 'puppeteer-core');

const URL = process.argv[2] || 'http://127.0.0.1:8090/';
const ROOT = new globalThis.URL('../', import.meta.url).pathname.replace(/^\/(\w:)/, '$1');
const OUT = ROOT + 'shots/gallery/';
mkdirSync(OUT, { recursive: true });
const chrome = process.env.CHROME || ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find((p) => existsSync(p));

const browser = await puppeteer.launch({ executablePath: chrome, headless: 'new' });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
await page.goto(URL, { waitUntil: 'networkidle0' });
await wait(1200);

const rooms = [];
for (let f = 0; f < FLOORS.length; f++) {
  for (const [kind, room] of [['battle', 2], ['boss', STEPS - 1]]) {
    await page.evaluate((fl, rm) => window.__hb.preview(fl, rm), f, room);
    await wait(500);
    // let the formation slide in and the cannon fire a little
    await page.evaluate(() => { window.__hb.input.firing = true; window.__hb.input.angle = 0.2; });
    await wait(kind === 'boss' ? 3500 : 4500);
    const boss = await page.evaluate(() => window.__hb.st && window.__hb.st.def.boss);
    const file = `floor${f + 1}-${kind}.png`;
    await page.screenshot({ path: OUT + file });
    rooms.push({ f, kind, file, boss: boss && BOSSES[boss] ? BOSSES[boss].name : '' });
    console.log('shot', file, boss || '');
  }
}
// arena shapes: rooms are built from wall parts, so show a dozen different ones from a run of seeds
const arenas = [], seen = new Set();
for (let seed = 1; arenas.length < 12 && seed < 200; seed++) {
  const fl = seed % FLOORS.length;
  await page.evaluate((sd, f) => window.__hb.preview(f, 1 + (sd % 4), sd), seed, fl);
  const name = await page.evaluate(() => window.__hb.st.arena);
  if (name === 'Hall' || seen.has(name)) continue;
  seen.add(name);
  await page.evaluate(() => { window.__hb.input.firing = true; window.__hb.input.angle = -0.45; });
  await wait(4000);
  const file = `arena-${arenas.length + 1}.png`;
  await page.screenshot({ path: OUT + file });
  arenas.push({ name, file, floor: fl });
  console.log('shot', file, name);
}
await page.evaluate(() => window.__hb.arena(null));
await browser.close();

const art = readdirSync(ROOT + 'assets/art/block');
const shapes = ['square-0', 'square-45', 'tri-0', 'hex-0', 'pent-0', 'rhombus-0', 'circle'];
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const html = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Blockfall Depths: floors and blocks</title>
<style>
body{margin:0;background:#14123a;color:#eef;font:15px/1.4 system-ui,sans-serif}
h1{margin:24px 24px 4px;font-size:26px} h2{margin:32px 24px 12px;font-size:20px;color:#ffd35c} p.sub{margin:0 24px;color:#aab}
.floors{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:20px;padding:0 24px}
.floor{background:#1f1c52;border-radius:14px;padding:12px}
.floor h3{margin:0 0 8px;font-size:17px} .floor .pair{display:flex;gap:10px}
.floor figure{margin:0;flex:1} .floor img{width:100%;border-radius:8px;display:block} figcaption{font-size:12px;color:#aab;margin-top:4px}
.blocks{display:grid;grid-template-columns:repeat(auto-fill,minmax(340px,1fr));gap:14px;padding:0 24px 40px}
.block{background:#1f1c52;border-radius:14px;padding:12px}
.block .imgs{display:flex;gap:6px;background:#0d0b28;border-radius:8px;padding:8px;justify-content:space-around}
.block img{width:40px;height:40px;object-fit:contain} .block b{font-size:16px} .block .f{color:#7fe3c4;font-size:12px} .block p{margin:4px 0 0;color:#ccd;font-size:13px}
</style>
<h1>Blockfall Depths: floors and blocks</h1>
<p class="sub">Made by <code>node tools/gallery.mjs</code> from the running game. Each floor: a battle room and the boss room (this seed's boss).</p>
<h2>Floors</h2>
<div class="floors">${FLOORS.map((fl, f) => `<div class="floor"><h3>${f + 1}. ${esc(fl.name)}</h3><div class="pair">${rooms.filter((r) => r.f === f).map((r) =>
  `<figure><img src="gallery/${r.file}" loading="lazy"><figcaption>${r.kind === 'boss' ? 'Boss: ' + esc(r.boss) : 'Battle room'}</figcaption></figure>`).join('')}</div></div>`).join('')}</div>
<h2>Arena shapes</h2>
<p class="sub">Each wall is a top part plus a bottom part (6 x 9), sometimes different on each side, sometimes with stones in the low field.
Straight walls swallow balls except at the bounce pads; slopes, ledges and stones always bounce.</p>
<div class="floors">${arenas.map((a) => `<div class="floor"><h3>${esc(a.name)}</h3><figure><img src="gallery/${a.file}" loading="lazy"><figcaption>on ${esc(FLOORS[a.floor].name)}</figcaption></figure></div>`).join('')}</div>
<h2>Blocks (${Object.values(BLOCKS).filter((b) => b.floor < FLOORS.length).length})</h2>
<div class="blocks">${Object.entries(BLOCKS).filter(([, b]) => b.floor < FLOORS.length).map(([id, b]) => `<div class="block"><div class="imgs">${shapes.filter((s) => art.includes(`${id}@${s}.png`)).map((s) =>
  `<img src="../assets/art/block/${id}@${s}.png" title="${s}">`).join('')}</div><b>${esc(b.name)}</b> <span class="f">from floor ${b.floor + 1}: ${esc(FLOORS[b.floor].name)}</span><p>${esc(b.tip || 'The plain block.')}</p></div>`).join('')}</div>`;
writeFileSync(ROOT + 'shots/gallery.html', html);
console.log(errors.length ? 'page errors: ' + errors.join(' | ') : 'no page errors', '\nopen ' + URL + 'shots/gallery.html');
