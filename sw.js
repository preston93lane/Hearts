// Keeps a copy of the game on the phone so it opens with no signal.
// Bump VERSION when shipping changes so phones drop the old copy.
const VERSION = 'hearts-v4';
const LOCAL = ['./', './index.html', './rules.js', './manifest.webmanifest', './icon.svg'];
const FIREBASE = ['app', 'auth', 'database'].map(
  (m) => `https://www.gstatic.com/firebasejs/10.12.2/firebase-${m}-compat.js`);

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(VERSION);
    await c.addAll(LOCAL);
    // Firebase scripts are optional offline (offline play doesn't use them), so don't fail on them.
    await Promise.all(FIREBASE.map((u) =>
      fetch(new Request(u, { mode: 'no-cors' })).then((r) => c.put(u, r)).catch(() => {})));
    self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== VERSION) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === location.origin) {
    // The game's own files: use the newest copy when there's signal, the saved copy when not.
    e.respondWith((async () => {
      const c = await caches.open(VERSION);
      try {
        const res = await Promise.race([
          fetch(req),
          new Promise((_, rej) => setTimeout(() => rej(new Error('slow')), 4000)),
        ]);
        if (res.ok) c.put(req.mode === 'navigate' ? './index.html' : req, res.clone());
        return res;
      } catch {
        return (await c.match(req, { ignoreSearch: true })) ||
               (req.mode === 'navigate' ? c.match('./index.html') : Response.error());
      }
    })());
  } else if (FIREBASE.includes(req.url)) {
    e.respondWith(caches.match(req.url).then((hit) => hit || fetch(req)));
  }
  // Everything else (Firebase live data, Google Sheet export) goes straight to the network.
});
