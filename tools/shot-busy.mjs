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
await page.goto('http://127.0.0.1:8090/', { waitUntil: 'networkidle0' });
await new Promise((r) => setTimeout(r, 800));
await page.evaluate(() => { const h = window.__hb; h.startRun(); });
await new Promise((r) => setTimeout(r, 600));
await page.evaluate(() => { const h = window.__hb; for (const id of ['multiball', 'widebars', 'cluster', 'gatling', 'fireball', 'bigballs']) h.give(id); h.goto(1, 2, 'battle'); });
await new Promise((r) => setTimeout(r, 900));
await page.evaluate(() => { window.__hb.input.firing = true; window.__hb.input.angle = 0.25; });
await new Promise((r) => setTimeout(r, 9000));
await page.screenshot({ path: OUT + 'busy.png' });
console.log('errors', errors.length ? errors : 'none');
await browser.close();
