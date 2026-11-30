// Copies the game into www/: used by the Android (Capacitor) build and by the website (GitHub Pages).
// The website version is an installable web app: manifest + icons + a service worker that caches the game for
// offline play. Its file list (precache.json) and version stamp are written here.
import { cpSync, rmSync, mkdirSync, readdirSync, statSync, readFileSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
const out = new URL('../www/', import.meta.url);
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const f of ['index.html', 'style.css', 'src', 'fonts', 'assets', 'pwa', 'manifest.webmanifest']) cpSync(new URL('../' + f, import.meta.url), new URL(f, out), { recursive: true });

// every file the game uses, relative to www/ (docs and the icon source are left out)
const files = [];
(function walk(dir, rel) {
  for (const name of readdirSync(dir)) {
    const p = new URL(name, dir), r = rel + name;
    if (statSync(p).isDirectory()) walk(new URL(name + '/', dir), r + '/');
    else if (!/\.(md|svg)$/.test(name)) files.push(r);
  }
})(out, '');
writeFileSync(new URL('precache.json', out), JSON.stringify(files));

// the service worker, stamped with a version so a new build replaces the old cache
let version = String(Date.now());
try { version = execSync('git rev-parse --short HEAD').toString().trim() + '-' + version; } catch { /* not a git checkout */ }
writeFileSync(new URL('sw.js', out), readFileSync(new URL('../sw.js', import.meta.url), 'utf8').replace('__VERSION__', version));
console.log(`web build ready in www/ (${files.length} files, version ${version})`);
