// Browser smoke test: walks title -> map -> battle -> treasure -> shop -> boss -> death -> continue -> seed.
// Usage: node tools/smoke.mjs [url=http://127.0.0.1:8090/]   (needs Chrome; set CHROME=path to override)
import { existsSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const puppeteer = require(process.env.PUPPETEER || 'C:/work/CodeVibe/BeeColony/node_modules/puppeteer-core');

const URL = process.argv[2] || 'http://127.0.0.1:8090/';
const OUT = new globalThis.URL('../shots/', import.meta.url).pathname.replace(/^\/(\w:)/, '$1');
mkdirSync(OUT, { recursive: true });
const chrome = process.env.CHROME || ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find((p) => existsSync(p));

const browser = await puppeteer.launch({ executablePath: chrome, headless: 'new', args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const mode = () => page.evaluate(() => window.__hb && window.__hb.mode);
const shot = async (name) => { await page.screenshot({ path: OUT + name + '.png' }); console.log('shot', name, '| mode', await mode()); };
const click = (sel) => page.evaluate((s) => document.querySelector(s).click(), sel);
async function waitMode(m, ms = 8000) { const t = Date.now(); while (Date.now() - t < ms) { if ((await mode()) === m) return true; await wait(100); } throw new Error(`timeout waiting for mode ${m}, got ${await mode()}`); }
// play for real for a bit: hold fire and sweep the cannon
async function play(ms) {
  await page.evaluate(() => { window.__hb.input.firing = true; });
  const t = Date.now();
  while (Date.now() - t < ms) { await page.evaluate((x) => { window.__hb.input.aimX = x; }, 270 + Math.sin(Date.now() / 400) * 150); await wait(100); }
}
let boardShot = false;
async function pickCard() {
  if (!boardShot) await page.evaluate(() => { window.__hb.give('mitosis'); });
  await click('#cards .card'); await wait(900);
  if ((await mode()) === 'board') { if (!boardShot) { boardShot = true; await wait(500); await shot('06b-board'); } await click('#boardDone'); }
  await waitMode('map');
}
async function winRoom() { await waitMode('play'); await play(1500); await page.evaluate(() => window.__hb.win()); }

try {
  await page.goto(URL, { waitUntil: 'networkidle0' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle0' });
  await wait(1500); await shot('01-title');

  await click('#playBtn'); await waitMode('map'); await wait(700); await shot('02-map');
  await click('#goBtn'); await waitMode('play'); await wait(300); await shot('03-banner');
  await play(4000);
  { const box = await page.evaluate(() => { const r = document.getElementById('stage').getBoundingClientRect(); return { x: r.left, y: r.top, s: r.width / 540 }; });
    await page.mouse.move(box.x + 470 * box.s, box.y + 420 * box.s); await page.mouse.down(); await wait(1500); await shot('04-battle-aim'); await page.mouse.up(); }
  await page.evaluate(() => window.__hb.win()); await wait(700); await shot('05-fort-down');
  await waitMode('map');
  await click('#goBtn'); await winRoom(); await waitMode('map');                 // room 2
  await click('#goBtn'); await waitMode('draft'); await wait(1200); await shot('06-treasure');
  await pickCard();
  await click('#goBtn'); await winRoom(); await waitMode('map');                 // elite
  await page.evaluate(() => { window.__hb.run.coins = 200; });
  await click('#goBtn'); await waitMode('shop'); await wait(900); await shot('07-shop');
  await click('#shopList > .card'); await wait(300);
  await click('#leaveShopBtn'); await waitMode('map'); await shot('08-map-boss');
  await click('#goBtn'); await waitMode('play'); await play(3000);
  await page.evaluate(() => { const st = window.__hb.st; st.fort.hp = st.fort.maxHp * 0.6; st.pickupTimes = [st.t]; }); await wait(700); await shot('09-boss-phase2');
  await play(2500); await shot('09b-boss-pickup');
  await page.evaluate(() => { const st = window.__hb.st; st.fort.hp = st.fort.maxHp * 0.3; }); await play(2500); await shot('09c-boss-phase3');
  await page.evaluate(() => window.__hb.win()); await waitMode('draft', 6000); await wait(1200); await shot('10-boss-reward');
  await pickCard(); await wait(600); await shot('11-floor2-map');
  await click('#boardBtn'); await wait(700); await shot('11b-board'); await click('#boardDone'); await waitMode('map');
  await click('#goBtn'); await waitMode('play'); await play(2500);
  await page.evaluate(() => { window.__hb.input.firing = false; }); await wait(200);
  await page.evaluate(() => document.getElementById('pauseBtn').click()); await wait(600); await shot('12-pause');
  await click('#resumeBtn'); await wait(200);
  await page.evaluate(() => window.__hb.lose()); await waitMode('over', 6000); await wait(1200); await shot('13-over');

  // continue: start a run, reach the map, reload, continue
  await click('#againBtn'); await waitMode('map');
  await page.reload({ waitUntil: 'networkidle0' }); await wait(800);
  const cont = await page.evaluate(() => getComputedStyle(document.getElementById('continueBtn')).display !== 'none');
  console.log('continue button visible after reload:', cont);
  await click('#continueBtn'); await waitMode('map'); console.log('continue OK');
  await click('#mapMenuBtn'); await waitMode('title');

  // seeded run: same seed gives same first treasure offers
  const offers = [];
  for (let k = 0; k < 2; k++) {
    await click('#seedBtn'); await waitMode('seed');
    await page.evaluate(() => { document.getElementById('seedInput').value = 'TEST-123'; });
    await click('#seedGo'); await waitMode('map');
    await page.evaluate(() => { window.__hb.run.room = 2; });
    await click('#goBtn'); await waitMode('draft'); await wait(300);
    offers.push(await page.evaluate(() => [...document.querySelectorAll('#cards .nm')].map((e) => e.textContent).join(', ')));
    await page.evaluate(() => { window.__hb.run && (window.__hb.save.current = null); });
    await page.reload({ waitUntil: 'networkidle0' }); await wait(500);
  }
  console.log('seed offers:', offers[0], '|', offers[1], '| same:', offers[0] === offers[1]);
  await click('#codexBtn'); await wait(700); await shot('14-codex');
  await click('#tabSets'); await wait(300); await shot('15-codex-sets');
  await page.evaluate(() => { window.__hb.save.synergies.push('phoenix', 'thundergod'); });
  await click('#tabSyn'); await wait(300); await shot('16-codex-syn');
} catch (e) {
  errors.push('script: ' + e.message);
  await shot('zz-failure').catch(() => {});
}
console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'no errors');
await browser.close();
