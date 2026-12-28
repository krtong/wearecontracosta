// Cache versioned map tiles by URL and other assets by verified content hash.
// Navigations always use the network. Missing hashes disable only the fingerprint cache.
const C = 'cc-tiles-v1', F = 'cc-files-v1';
const BASE = new URL('./', self.location.href).href;
let man = null; // this visit's fingerprint list (a promise), fetched afresh at each page load
const getMan = () => man || (man = fetch(BASE + 'hashes.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).catch(() => null));
const hex = b => [...new Uint8Array(b)].slice(0, 8).map(x => x.toString(16).padStart(2, '0')).join('');
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET') return;
  const u = new URL(r.url);
  const away = u.origin !== self.location.origin; // map files kept outside the site ("elsewhere" in hist/catalog.json) are saved the same way
  if (away && !(u.search.startsWith('?v=') && /\/hist\/[a-z]+_[\d_]+\.(webp|avif|bin)$/.test(u.pathname))) return;
  if (r.mode === 'navigate') { man = null; getMan(); return; } // a page load: the page itself from the network, and a fresh list
  const p = u.pathname;
  if (away || /\/(tpk_naip|hist)\/[^/]+\.(webp|avif|json)$/.test(p) && !p.endsWith('catalog.json') && !p.endsWith('manifest.json')) { // away files have passed their own test above
    e.respondWith(caches.open(C).then(async c => { const hit = await c.match(r); if (hit) return hit;
      const res = await fetch(r); if (res.ok) { c.put(r, res.clone()).catch(() => { });
        if (u.search) c.keys(r, { ignoreSearch: true }).then(ks => ks.forEach(k => { if (new URL(k.url).search !== u.search) c.delete(k); })).catch(() => { }); } // a History map rebuilt under a new ?v= replaces the old copy
      return res; }));
    return; }
  if (!u.href.startsWith(BASE) || r.headers.has('range')) return;
  const k = decodeURIComponent(u.href.slice(BASE.length).split(/[?#]/)[0]);
  e.respondWith((async () => {
    const m = await getMan(), h = m && m[k]; if (!h) return fetch(r);
    const key = BASE + k + '?h=' + h; let c = null;
    try { c = await caches.open(F); if (r.cache !== 'reload' && r.cache !== 'no-store') { const hit = await c.match(key); if (hit) return hit; } } catch (er) { }
    const res = await fetch(r); if (!c || res.status !== 200 || res.type !== 'basic') return res;
    const keep = res.clone();
    e.waitUntil((async () => { const b = await keep.arrayBuffer(); if (hex(await crypto.subtle.digest('SHA-256', b)) !== h) return;
      await c.put(key, new Response(b, { status: 200, headers: { 'content-type': keep.headers.get('content-type') || '' } }));
      for (const o of await c.keys(BASE + k, { ignoreSearch: true })) if (o.url !== key) await c.delete(o); })().catch(() => { })); // the old version of this file goes
    return res; })());
});
