// Copies the game into www/ for the Android (Capacitor) build.
import { cpSync, rmSync, mkdirSync } from 'node:fs';
const out = new URL('../www/', import.meta.url);
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const f of ['index.html', 'style.css', 'src', 'fonts', 'assets']) cpSync(new URL('../' + f, import.meta.url), new URL(f, out), { recursive: true });
console.log('web build ready in www/');
