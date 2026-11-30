// Performance check on a real device: attaches to the debug build's WebView over adb and runs the game's own
// benchmarks, then plays a few rooms and records frame times.
// Usage: adb forward tcp:9333 localabstract:webview_devtools_remote_<pid>   (pid: adb shell pidof com.kobygames.blockfalldepths)
//        node tools/perf-device.mjs [port=9333]
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
const require = createRequire(import.meta.url);
const puppeteer = require(process.env.PUPPETEER || 'puppeteer-core');

const PORT = process.argv[2] || 9333;
const ADB = process.env.ADB || 'D:/tools/android-sdk/platform-tools/adb.exe';
const browser = await puppeteer.connect({ browserURL: `http://127.0.0.1:${PORT}`, defaultViewport: null });
const [page] = await browser.pages();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const meminfo = () => {
  try {
    const out = execFileSync(ADB, ['shell', 'dumpsys', 'meminfo', 'com.kobygames.blockfalldepths'], { encoding: 'utf8' });
    const m = out.match(/TOTAL PSS:\s+(\d+)/) || out.match(/TOTAL\s+(\d+)/);
    return m ? Math.round(+m[1] / 1024) + ' MB' : '?';
  } catch { return '?'; }
};
// frame times while something plays: median, 90th / 99th percentile, worst, frames over 20 ms
const frames = (sec) => page.evaluate((s) => new Promise((res) => {
  const ft = []; let last = performance.now(); const t0 = last;
  const f = (t) => { ft.push(t - last); last = t; if (t - t0 < s * 1000) requestAnimationFrame(f); else {
    ft.sort((a, b) => a - b); const q = (p) => +ft[Math.floor(ft.length * p)].toFixed(1);
    res({ fps: +(ft.length / s).toFixed(1), med: q(0.5), p90: q(0.9), p99: q(0.99), worst: +ft[ft.length - 1].toFixed(0), over20: ft.filter((x) => x > 20).length, balls: window.__hb.st ? window.__hb.st.players.length : 0 });
  } };
  requestAnimationFrame(f);
}), sec);
const toTitle = async () => {
  await page.reload({ waitUntil: 'load' });
  for (let i = 0; i < 50 && (await page.evaluate(() => window.__hb && window.__hb.mode)) !== 'title'; i++) await wait(200);
  await wait(1500);
};

const out = {};
await toTitle();
out.memTitle = meminfo();
out.heapTitle = await page.evaluate(() => performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) + ' MB' : '?');
out.idleTitle = await frames(3);
out.bench = await page.evaluate(() => window.__hb.bench(8));
await toTitle();
out.benchStart = await page.evaluate(() => window.__hb.benchStart(3, 1));
// a few real rooms, firing and sweeping
const play = async (label, setup, sec = 8) => {
  await toTitle();
  await page.keyboard.press('Shift');   // a real key press unlocks sound (music is decoded when a room wants it)
  await page.evaluate(setup);
  await page.evaluate(() => { window.__hb.input.firing = true; let k = 0; window.__sweep = setInterval(() => { window.__hb.input.angle = Math.sin(k++ / 8) * 0.9; }, 100); });
  await wait(1500);
  out[label] = await frames(sec);
  out[label].mem = meminfo();
  await page.evaluate(() => clearInterval(window.__sweep));
};
await play('roomHall', () => { window.__hb.arena({ L: ['flat', 'flat'], R: ['flat', 'flat'] }); window.__hb.preview(2, 3, 101); });
await play('roomShaped', () => { window.__hb.arena({ L: ['dome', 'teeth'], R: ['slant', 'bowl'], stones: 'trio' }); window.__hb.preview(3, 3, 102); });
await play('bossMachine', () => { window.__hb.arena(null); window.__hb.preview(0, 5, 11, 'gatekeeper'); });
await page.evaluate(() => window.__hb.arena(null));
await toTitle();
console.log(JSON.stringify(out, null, 1));
await browser.disconnect();
