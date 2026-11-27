// Screenshot a battle room and the map screen on every floor (visual check of floor themes and obstacles).
// Usage: node tools/floors.mjs [url=http://127.0.0.1:8090/]
import { existsSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const puppeteer = require(process.env.PUPPETEER || 'C:/work/CodeVibe/BeeColony/node_modules/puppeteer-core');

const URL = process.argv[2] || 'http://127.0.0.1:8090/';
const OUT = new globalThis.URL('../shots/', import.meta.url).pathname.replace(/^\/(\w:)/, '$1');
mkdirSync(OUT, { recursive: true });
const chrome = process.env.CHROME || ['C:/Program Files/Google/Chrome/Application/chrome.exe'].find((p) => existsSync(p));
const browser = await puppeteer.launch({ executablePath: chrome, headless: 'new' });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
await page.goto(URL, { waitUntil: 'networkidle0' });
await page.evaluate(() => document.getElementById('playBtn').click());
await wait(600);
for (let f = 0; f < 6; f++) {
  await page.evaluate((f) => { const hb = window.__hb; hb.run.floorsMax = 6; hb.run.coreHp = hb.run.coreMax = 999; hb.goto(f, f === 0 ? 1 : 3, f % 2 ? 'elite' : 'battle'); hb.input.firing = true; }, f);
  const t = Date.now();
  while (Date.now() - t < 7000) { await page.evaluate((x) => { window.__hb.input.aimX = x; }, 270 + Math.sin(Date.now() / 500) * 160); await wait(100); }
  await page.screenshot({ path: `${OUT}floor${f + 1}.png` });
  console.log('floor', f + 1, await page.evaluate(() => window.__hb.st.obstacles.map((o) => o.style || o.kind).join(',')));
}
console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'no errors');
await browser.close();
