// Converts sprite PNGs to WebP (with transparency) using the browser's encoder - much smaller downloads/APK.
// Usage: node tools/to-webp.mjs <folder under assets/art> [quality=0.9]   (needs the server running)
// The game loads .png or .webp under the same name; the PNG is removed once its WebP is written.
import { readdirSync, writeFileSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
const require = createRequire(import.meta.url);
const puppeteer = require(process.env.PUPPETEER || 'puppeteer-core');
const dir = process.argv[2], q = +(process.argv[3] || 0.9);
if (!dir) { console.error('usage: node tools/to-webp.mjs <folder under assets/art> [quality]'); process.exit(1); }
const ROOT = new URL('../', import.meta.url).pathname.replace(/^\/(\w:)/, '$1');
const abs = join(ROOT, 'assets', 'art', dir);
const chrome = process.env.CHROME || ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find((p) => existsSync(p));
const browser = await puppeteer.launch({ executablePath: chrome, headless: 'new' });
const page = await browser.newPage();
await page.goto('http://127.0.0.1:8090/', { waitUntil: 'domcontentloaded' });
let before = 0, after = 0;
for (const f of readdirSync(abs).filter((n) => n.endsWith('.png'))) {
  const url = `/assets/art/${dir}/${f}`;
  const data = await page.evaluate(async (u, quality) => {
    const img = new Image(); img.src = u; await img.decode();
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
    c.getContext('2d').drawImage(img, 0, 0);
    return c.toDataURL('image/webp', quality);
  }, url, q);
  if (!data.startsWith('data:image/webp')) { console.warn('no webp encoder for', f); continue; }
  const out = join(abs, f.replace(/\.png$/, '.webp'));
  writeFileSync(out, Buffer.from(data.split(',')[1], 'base64'));
  before += statSync(join(abs, f)).size; after += statSync(out).size;
  rmSync(join(abs, f));
}
console.log(`${dir}: ${(before / 1048576).toFixed(1)} MB png -> ${(after / 1048576).toFixed(1)} MB webp`);
await browser.close();
