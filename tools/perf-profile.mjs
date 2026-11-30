// CPU profile of something the game does, on the device (see tools/perf-device.mjs for the adb forward).
// Usage: node tools/perf-profile.mjs start|bench [port=9333]
// Prints the functions that took the most time (self time), with file:line.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const puppeteer = require(process.env.PUPPETEER || 'puppeteer-core');

const what = process.argv[2] || 'start', PORT = process.argv[3] || 9333;
const browser = await puppeteer.connect({ browserURL: `http://127.0.0.1:${PORT}`, defaultViewport: null });
const [page] = await browser.pages();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
await page.reload({ waitUntil: 'load' });
for (let i = 0; i < 50 && (await page.evaluate(() => window.__hb && window.__hb.mode)) !== 'title'; i++) await wait(200);
await wait(1500);
if (what === 'start') { await wait(6000); await page.evaluate(() => window.__hb.benchStart(2, 0)); await wait(1500); }   // warm run first: measure what a player gets
const cdp = await page.createCDPSession();
await cdp.send('Profiler.enable');
await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
await cdp.send('Profiler.start');
if (what === 'start') await page.evaluate(() => window.__hb.benchStart(2, 0));
else await page.evaluate(() => window.__hb.bench(6));
const { profile } = await cdp.send('Profiler.stop');
// self time per function
const byId = new Map(profile.nodes.map((n) => [n.id, n]));
const self = new Map();
const dt = profile.timeDeltas;
for (let i = 0; i < profile.samples.length; i++) {
  const n = byId.get(profile.samples[i]), cf = n.callFrame;
  const key = `${cf.functionName || '(anon)'} ${cf.url.split('/').pop()}:${cf.lineNumber + 1}`;
  self.set(key, (self.get(key) || 0) + (dt[i] || 0) / 1000);
}
const total = [...self.values()].reduce((a, b) => a + b, 0);
console.log(`total ${total.toFixed(0)} ms sampled`);
for (const [k, v] of [...self].sort((a, b) => b[1] - a[1]).slice(0, 25)) console.log(v.toFixed(1).padStart(8), 'ms ', k);
await browser.disconnect();
