// Renders pwa/icon.svg to the PNG icons the web app needs (home screen, Android, iPhone).
// Usage: node tools/pwa-icons.mjs   (needs Chrome or Edge; set CHROME=path to override)
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const puppeteer = require(process.env.PUPPETEER || 'puppeteer-core');

const dir = new URL('../pwa/', import.meta.url);
const svg = readFileSync(new URL('icon.svg', dir), 'utf8');
const chrome = process.env.CHROME || ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find((p) => existsSync(p));
const browser = await puppeteer.launch({ executablePath: chrome, headless: 'new' });
const page = await browser.newPage();
const out = (name) => new URL(name, dir).pathname.replace(/^\/(\w:)/, '$1');
// [file, size, padding]: the maskable icon gets a little extra room around it
for (const [file, size] of [['icon-192.png', 192], ['icon-512.png', 512], ['icon-maskable-512.png', 512], ['apple-touch-icon.png', 180]]) {
  await page.setViewport({ width: size, height: size, deviceScaleFactor: 1 });
  await page.setContent(`<html><body style="margin:0;background:#15173D">${svg.replace('width="512" height="512"', `width="${size}" height="${size}"`)}</body></html>`);
  await page.screenshot({ path: out(file), omitBackground: false });
  console.log('wrote pwa/' + file);
}
await browser.close();
