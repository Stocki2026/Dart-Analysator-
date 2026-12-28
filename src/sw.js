/* Browser-Version: Erkennungsmodelle nur einmal laden, danach läuft die Seite auch ohne Internet. */
const NAME = 'dartwurf-v1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('dartwurf-') && n !== NAME).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const keep = async r => { if (r.ok) (await caches.open(NAME)).put(e.request, r.clone()).catch(() => {}); return r; };
  // Große, unveränderliche Dateien aus dem Speicher, alles andere möglichst frisch
  e.respondWith(u.pathname.includes('/vendor/') ? caches.match(e.request).then(c => c || fetch(e.request).then(keep)) : fetch(e.request).then(keep).catch(async () => (await caches.match(e.request)) || Response.error()));
});
