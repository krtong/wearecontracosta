// Keeps the map's picture pieces on the device between visits (Kevin 2026-12-11: "if possible use local storage"), so a repeat
// visit reads them from disk instead of the network. Only the tile pieces of today's photo map (tpk_naip/) and of the History maps
// (hist/, whose links carry the catalog's ?v= version, so a rebuild is fetched afresh) are kept: they never change under the same link. Everything else
// (pages, code, the daily news data) goes to the network as usual, so updates show at once.
const C = 'cc-tiles-v1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET') return;
  const u = new URL(r.url); if (u.origin !== self.location.origin) return;
  const p = u.pathname; if (!/\/(tpk_naip|hist)\/[^/]+\.(webp|json)$/.test(p) || p.endsWith('catalog.json') || p.endsWith('manifest.json')) return;
  e.respondWith(caches.open(C).then(async c => { const hit = await c.match(r); if (hit) return hit;
    const res = await fetch(r); if (res.ok) { c.put(r, res.clone()).catch(() => { });
      if (u.search) c.keys(r, { ignoreSearch: true }).then(ks => ks.forEach(k => { if (new URL(k.url).search !== u.search) c.delete(k); })).catch(() => { }); } // a History map rebuilt under a new ?v= replaces the old copy
    return res; }));
});
