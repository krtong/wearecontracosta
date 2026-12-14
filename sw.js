// Keeps the site's files on the device between visits (Kevin 2026-12-11: "if possible use local storage"; 2026-12-13: "does it
// ever check to see what it's already downloaded from last session"), so a repeat visit reads them from disk instead of the network.
// 1. The map's picture pieces: today's photo map (tpk_naip/) and the History maps (hist/, whose links carry the catalog's ?v=
//    version, so a rebuild is fetched afresh) are kept by link: they never change under the same link.
// 2. Every other file (model pictures, data, code) is kept by its contents: hashes.json, written at each deploy
//    (make_sizes.py), lists a fingerprint of each file's contents. A file is read from the device when the fingerprint of the kept
//    copy matches the current one, and downloaded only when its contents changed. GitHub Pages gives every file a new version
//    tag at each update of the site, so the browser's own cache downloaded all of them again after every update.
//    A downloaded file is kept only if its own fingerprint matches the list, so a copy served late by GitHub's servers is never kept.
// Pages (.html) always come from the network, so updates show at once. Without hashes.json (a local copy, or a deploy without
// the workflow) only part 1 applies and everything else goes to the network as before.
const C = 'cc-tiles-v1', F = 'cc-files-v1';
const BASE = new URL('./', self.location.href).href;
let man = null; // this visit's fingerprint list (a promise), fetched afresh at each page load
const getMan = () => man || (man = fetch(BASE + 'hashes.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).catch(() => null));
const hex = b => [...new Uint8Array(b)].slice(0, 8).map(x => x.toString(16).padStart(2, '0')).join('');
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET') return;
  const u = new URL(r.url); if (u.origin !== self.location.origin) return;
  if (r.mode === 'navigate') { man = null; getMan(); return; } // a page load: the page itself from the network, and a fresh list
  const p = u.pathname;
  if (/\/(tpk_naip|hist)\/[^/]+\.(webp|json)$/.test(p) && !p.endsWith('catalog.json') && !p.endsWith('manifest.json')) {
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
