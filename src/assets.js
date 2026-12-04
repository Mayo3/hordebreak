// Hand-made art and sound. Files listed in assets/manifest.json replace the drawn sprites and the
// synthesised sounds; anything without a file keeps its built-in version, so art and audio can be
// swapped in one piece at a time. Run `npm run assets` after adding or removing files.
const ART = new Map();     // 'ball/p' -> loaded Image
// Big full-screen pictures (arena backgrounds) are not loaded up front: only the one in use is kept in
// memory, so a phone holds one ~8 MB background instead of all six. See loadArt / keepOnly.
// Also lazy: a floor's own versions of things (boss layers 'boss/x-hull@frost', boss parts 'block/x.frost@circle')
// and the scenery strips 'scenery/frost-base': only the floor being played keeps them (see loadTheme).
const THEME_RE = /@(meadow|ember|frost|storm|iron|heart)$|\.(meadow|ember|frost|storm|iron|heart)@|^scenery\/(meadow|ember|frost|storm|iron|heart)-/;
const LAZY = new RegExp('^bg/|' + THEME_RE.source);
const LAZY_URL = new Map();  // 'bg/ember' -> url
const pending = new Map();   // key -> Promise
const SOUND = new Map();   // 'sfx/hit' -> url (decoded by audio.js once sound is unlocked)
export let ASSET_OPTS = { pixel: false };
let LIGHTS = {};           // 'bg/ember' -> [{ x, y, r, c }]: glowing spots the game animates
const listeners = [];

const keyOf = (file) => file.replace(/\.[a-z0-9]+$/i, '');

export function art(key) { return ART.get(key) || null; }
export const hasArt = (key) => ART.has(key) || LAZY_URL.has(key);
function loadImage(key, url) {
  return new Promise((done) => {
    const img = new Image();
    img.onload = () => { ART.set(key, img); done(img); };
    img.onerror = () => { console.warn('art file failed to load: ' + url); done(null); };
    img.src = url;
  });
}
// loads one of the big pictures (no-op for anything already loaded or without a file)
export function loadArt(key) {
  if (ART.has(key)) return Promise.resolve(ART.get(key));
  const url = LAZY_URL.get(key);
  if (!url) return Promise.resolve(null);
  if (!pending.has(key)) pending.set(key, loadImage(key, url).finally(() => pending.delete(key)));
  return pending.get(key);
}
// frees the big pictures matching prefix except the one still in use
export function keepOnly(prefix, key) {
  for (const k of [...ART.keys()]) if (k.startsWith(prefix) && k !== key && LAZY_URL.has(k)) ART.delete(k);
}
// loads every file made for one floor theme and frees the other floors' ones
let curTheme = null;
export function loadTheme(theme) {
  if (theme === curTheme || !LAZY_URL.size) return;   // (before the manifest is in, try again next frame)
  curTheme = theme;
  for (const k of [...ART.keys()]) { const m = k.match(THEME_RE); if (m && (m[1] || m[2] || m[3]) !== theme) ART.delete(k); }
  for (const k of LAZY_URL.keys()) { const m = k.match(THEME_RE); if (m && (m[1] || m[2] || m[3]) === theme) loadArt(k); }
}
export function artLights(key) { return LIGHTS[key] || null; }
export function soundUrl(key) { return SOUND.get(key) || null; }
export function soundKeys() { return [...SOUND.keys()]; }
export function onAssets(fn) { listeners.push(fn); }

let loading = null;
export function loadAssets() {
  if (loading) return loading;
  loading = fetch('assets/manifest.json', { cache: 'no-cache' })
    .then((r) => (r.ok ? r.json() : {}))
    .catch(() => ({}))
    .then((m) => {
      ASSET_OPTS = { pixel: false, ...(m.options || {}) };
      LIGHTS = m.lights || {};
      for (const f of m.sound || []) SOUND.set(keyOf(f), 'assets/sound/' + f);
      const now = [];
      for (const f of m.art || []) {
        const key = keyOf(f), url = 'assets/art/' + f;
        if (LAZY.test(key)) LAZY_URL.set(key, url); else now.push(loadImage(key, url));
      }
      return Promise.all(now);
    })
    .then(() => { for (const fn of listeners) fn(); });
  return loading;
}

// Draws an art file into a box: 'contain' keeps its shape (centred), 'fill' stretches it to the box.
export function drawArt(g, img, x, y, w, h, fit = 'contain') {
  let dw = w, dh = h;
  if (fit === 'contain') { const s = Math.min(w / img.naturalWidth, h / img.naturalHeight); dw = img.naturalWidth * s; dh = img.naturalHeight * s; }
  const prev = g.imageSmoothingEnabled;
  if (ASSET_OPTS.pixel) g.imageSmoothingEnabled = false;
  g.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  g.imageSmoothingEnabled = prev;
}
