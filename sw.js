// Service worker for the installed web app: the game keeps working offline.
// The build (tools/build-web.mjs) stamps VERSION and writes precache.json (every file of the game).
// - On install: the core files (page, code, styles, fonts, asset list) are cached, so the game starts offline.
// - Then everything else (art, music) is cached in the background.
// - Page and code: network first (a new version shows up on the next start), cache when offline.
// - Art and sound: cache first (they are big and rarely change); a new version re-downloads them.
const VERSION = '__VERSION__';
const CACHE = 'blockfall-' + VERSION;
const CORE = /\.(html|js|css|json|webmanifest|woff2?|ttf)$|\/$/;

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const list = await (await fetch('precache.json', { cache: 'no-cache' })).json();
    await cache.addAll(['./', ...list.filter((f) => CORE.test(f))]);
    self.skipWaiting();
    // the rest in the background, a few at a time, without failing the install
    (async () => {
      const rest = list.filter((f) => !CORE.test(f));
      for (let i = 0; i < rest.length; i += 6) await Promise.all(rest.slice(i, i + 6).map((f) => cache.add(f).catch(() => {})));
    })();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('blockfall-') && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  const core = req.mode === 'navigate' || CORE.test(new URL(req.url).pathname);
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (core) {
      try {
        const res = await fetch(req, { cache: 'no-cache' });
        if (res.ok) cache.put(req, res.clone());
        return res;
      } catch {
        return (await cache.match(req, { ignoreSearch: true })) || (await cache.match('./')) || Response.error();
      }
    }
    const hit = await cache.match(req);
    if (hit) return hit;
    const res = await fetch(req);
    if (res.ok) cache.put(req, res.clone());
    return res;
  })());
});
