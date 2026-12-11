// History tab: the ground at the History dial year, drawn as tiles that load by view and zoom like today's photo (tiles.js),
// so only the tiles on screen are held in memory. Each History layer is a tile pyramid (cutout/history_tiles/tile_layers.py,
// hist/catalog.json + packs): the pre-colonial ground (cutout/history_creeks), the land use read off the 1896-1918 USGS sheets
// (cutout/history_era/snap), and one layer per aerial flight year (cutout/history_era/aerial/), each with its coverage.
// A tile shows, pixel by pixel, the newest layer dated at or before the dial year that covers it; snapshots switch whole, never
// blending toward today. From 2024 it is the NAIP 2024 tile itself. Before 1896 (and until 1940 where the 1900 sheets show
// nothing) the ground sits on the pre-colonial terrain (hist_dz.png: landfill and levees back down to bay and marsh level).
// Today's bay water is hidden while History shows: the History pictures carry their own water (alpha = water code).
let hs = null, loading = null, want = false;
async function build() {
  const cc = window.cc; if (!cc || !cc.model || !cc.topSet) return null;
  const { THREE, model, scene } = cc;
  const phone = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 900;
  const bmp = async u => createImageBitmap(await (await fetch(u)).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const px = im => { const cv = document.createElement('canvas'); cv.width = im.width; cv.height = im.height;
    const x = cv.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0); return x.getImageData(0, 0, cv.width, cv.height).data; };
  const [cat, meta, dzIm, cdIm] = await Promise.all([fetch('hist/catalog.json', { cache: 'no-cache' }).then(r => r.json()), fetch('lite/meta.json').then(r => r.json()), bmp('hist_dz.png'), bmp('map1900_2k.png')]);
  // height change to the pre-colonial ground (60 m cells, whole metres + 100) and where the 1900 sheets map anything (2048-wide codes)
  const dzW = dzIm.width, dzH = dzIm.height, dzP = px(dzIm), DZ = new Int8Array(dzW * dzH); for (let i = 0; i < DZ.length; i++) DZ[i] = dzP[i * 4] - 100;
  const cdW = cdIm.width, cdH = cdIm.height, cdP = px(cdIm), CD = new Uint8Array(cdW * cdH); for (let i = 0; i < CD.length; i++) { const v = cdP[i * 4]; CD[i] = v > 0 && v < 255 ? 1 : 0; }
  const W = meta.x1 - meta.x0, H = meta.y1 - meta.y0;
  const man = await (await fetch(cc.topSet.base + 'manifest.json')).json(), S0 = man.s0, X0 = man.x0, Y1 = man.y1, NV = man.nv;
  // photos first (newest first), then the dated town footprints, then maps (Coast Survey sheets, the 1900 land use), then the
  // pre-colonial ground: at a dial year any photo taken by then wins over a map
  // A Sanborn sheet goes among the photos as if dated 10.5 years before its year: above photos more than 10 years older, below
  // photos of its year or later (it still shows only from its own year)
  const rank = l => l.kind === 'grey' || l.kind === 'colour' || l.kind === 'sanborn' ? 0 : l.kind === 'town' ? 1 : l.id === 'map1900' ? 2.5 : l.kind === 'map' ? 2 : 3; // the 1900 land-use read-off sits under the real sheets
  const ey = l => l.kind === 'sanborn' ? l.y - 10.5 : l.y;
  const L = cat.layers.map((m, i) => ({ ...m, i, rk: rank(m) })).sort((a, b) => a.rk - b.rk || ey(b) - ey(a));
  // below level 5 only Sanborn sheets have their own tiles: other layers are read from their level-5 tile, cropped and enlarged
  const L5 = cat.levels, DEEP = cat.deep || L5, D5 = new Set(cat.d5 || []), D6 = new Set(cat.d6 || []), PK = new Set(cat.packs || []);
  const allow = k => { const [z, x, y] = k.split('/').map(Number); return z <= L5 || (z === 6 && D5.has(`5/${x >> 1}/${y >> 1}`)) || (z === 7 && D6.has(`6/${x >> 1}/${y >> 1}`)); };
  let Y = -1e5;
  // packs of layer tiles, a few kept (phones: 3)
  const packs = new Map(), KEEPP = phone ? 3 : 12;
  const pack = id => { let p = packs.get(id); if (p) packs.delete(id); else p = PK.size && !PK.has(id) ? Promise.resolve({}) : fetch('hist/p_' + id + '.json' + (cat.v ? '?v=' + cat.v : '')).then(r => r.ok ? r.json() : {}).catch(() => ({}));
    packs.set(id, p); while (packs.size > KEEPP) packs.delete(packs.keys().next().value); return p; };
  const pid = (z, x, y) => z <= 3 ? 'top' : z <= 5 ? `${z}_${x >> 2}_${y >> 2}` : `${z}_${x >> (z - 3)}_${y >> (z - 3)}`;
  const cv = document.createElement('canvas'); cv.width = cv.height = 256; const g2 = cv.getContext('2d', { willReadFrequently: true });
  const bitmap = b64 => { const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return createImageBitmap(new Blob([u], { type: 'image/webp' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); };
  const decode = async (b64, sub = null) => { const im = await bitmap(b64); g2.clearRect(0, 0, 256, 256);
    if (sub) { g2.imageSmoothingEnabled = true; g2.drawImage(im, sub[0], sub[1], sub[2], sub[2], 0, 0, 256, 256); } else g2.drawImage(im, 0, 0);
    im.close(); return g2.getImageData(0, 0, 256, 256).data; };
  // tribe borders (Milliken et al. 2009, from news.js) painted into the ground picture itself, so they lie on the terrain
  // like a line drawn on the map (Kevin 2026-12-10: no glow, no dashes, not floating); on with the Towns layer switch
  const mc = document.createElement('canvas'); mc.width = mc.height = 256; const mg = mc.getContext('2d', { willReadFrequently: true });
  const tribeMask = (z, x, y, y0) => { const T = window.ccTribeLines; if (!T || !(y0 >= -5000 && y0 <= 1811) || (window.ccLayers && window.ccLayers.towns === false)) return null;
    const S = S0 / 2 ** z, e0 = X0 + x * S - meta.x0 - W / 2, n0 = meta.y1 - (Y1 - y * S) - H / 2, k = 256 / S, pad = 4 / k; // tile corner in scene x/z
    mg.setTransform(1, 0, 0, 1, 0, 0); mg.clearRect(0, 0, 256, 256); mg.beginPath(); let any = false;
    for (const ln of T) { let mnx = 1e9, mxx = -1e9, mnz = 1e9, mxz = -1e9; for (const [a, b] of ln) { if (a < mnx) mnx = a; if (a > mxx) mxx = a; if (b < mnz) mnz = b; if (b > mxz) mxz = b; }
      if (mxx < e0 - pad || mnx > e0 + S + pad || mxz < n0 - pad || mnz > n0 + S + pad) continue; any = true;
      ln.forEach(([a, b], i) => { const px = (a - e0) * k, py = (b - n0) * k; i ? mg.lineTo(px, py) : mg.moveTo(px, py); }); }
    if (!any) return null; mg.lineJoin = mg.lineCap = 'round'; mg.lineWidth = 1.5; mg.strokeStyle = '#fff'; mg.stroke(); return mg.getImageData(0, 0, 256, 256).data; };
  // one tile's picture for year y0 (rows bottom-up), or null where the packs hold nothing for it
  const compose = async (key, z, x, y, y0) => {
    const ent = (await pack(pid(z, x, y)))[key] || [], by = new Map(ent.map(([i, b]) => [i, b]));
    let sub = null, up = null; // deeper than level 5: the other layers come from the level-5 tile above, cropped and enlarged
    if (z > L5) { const s = z - L5, x5 = x >> s, y5 = y >> s, n = 256 >> s; sub = [(x - (x5 << s)) * n, (y - (y5 << s)) * n, n];
      up = new Map(((await pack(pid(L5, x5, y5)))[`${L5}/${x5}/${y5}`] || []).map(([i, b]) => [i, b])); for (const [i, b] of up) if (!by.has(i)) by.set(i, b); }
    if (!by.size) { // a tile the packs leave out (the coarse levels stop about 2 km short of the county's south tip, where only level
      // 5 was built): made from its four finer tiles, halved. Left empty it showed as a glossy grey strip ('water') along the
      // top of the wall (Kevin 2026-12-11)
      if (z >= L5) return null; const out = new Uint8Array(256 * 256 * 4); let any = false;
      for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const cz = z + 1, cx2 = 2 * x + i, cy2 = 2 * y + j, ch = await compose(`${cz}/${cx2}/${cy2}`, cz, cx2, cy2, y0); if (!ch) continue; any = true;
        for (let r = 0; r < 128; r++) for (let c = 0; c < 128; c++) { const R = 255 - (j * 128 + r), C = i * 128 + c, q = (R * 256 + C) * 4; let n = 0, s0 = 0, s1 = 0, s2 = 0, s3 = 0;
          for (const [dr, dc] of [[0, 0], [0, 1], [1, 0], [1, 1]]) { const k = ((255 - (2 * r + dr)) * 256 + 2 * c + dc) * 4; if (ch[k + 3] > 100) { n++; s0 += ch[k]; s1 += ch[k + 1]; s2 += ch[k + 2]; s3 += ch[k + 3]; } }
          if (n) { out[q] = s0 / n; out[q + 1] = s1 / n; out[q + 2] = s2 / n; out[q + 3] = s3 / n; } } }
      return any ? out : null; }
    // newest first; a flight's alpha is its weight (it fades over ~200 m inside its cover edge onto the older photo below);
    // the 1900 map and the pre-colonial ground take what weight is left, their alpha being the water code
    const acc = new Float32Array(256 * 256 * 4), w = new Float32Array(256 * 256).fill(1); let left = 256 * 256;
    // from 1896, ground no sheet had surveyed by the dial year shows the earliest USGS sheet that covers it (east county: the
    // 1911-1913 surveys), not pre-colonial ground; under every dated layer and over the 1900 land-use read-off
    const BF = y0 >= 1896 ? L.filter(l => l.id.startsWith('usgs_') && l.y > y0).sort((a, b) => a.y - b.y) : [];
    const ord = BF.length ? [...L.filter(l => l.rk < 2.5), ...BF, ...L.filter(l => l.rk >= 2.5)] : L;
    // printed sheets (Coast Survey, USGS) show the bay as blank paper: where the pre-colonial ground is open bay, they give way
    // to its water (Kevin 2026-12-10: a pale tan band where the bay should be along Pinole and San Pablo)
    const PRE = L.find(l => l.id === 'pre'); let bayW = null;
    if (PRE && by.has(PRE.i) && ord.some(l => l.kind === 'map' && l.id !== 'map1900' && by.has(l.i) && (l.y <= y0 || BF.includes(l)))) {
      const d = await decode(by.get(PRE.i), up && up.get(PRE.i) === by.get(PRE.i) ? sub : null); bayW = new Float32Array(65536);
      for (let k = 0; k < 65536; k++) bayW[k] = Math.min(1, Math.max(0, (d[k * 4 + 3] - 150) / 41)); }
    for (const l of ord) { if ((l.y > y0 && l.id !== 'pre' && !BF.includes(l)) || !by.has(l.i)) continue; // pre-colonial ground is the bottom at any year, Ice Age included
      const d = await decode(by.get(l.i), up && up.get(l.i) === by.get(l.i) ? sub : null), base = l.id === 'pre' || l.id === 'map1900', sheet = bayW && l.kind === 'map' && !base;
      for (let k = 0; k < 65536; k++) { const wk = w[k]; if (wk <= 0) continue; const a = d[k * 4 + 3]; if (!a && l.id !== 'pre') continue;
        const f = base ? wk : wk * a / 255 * (sheet ? bayW[k] : 1), q = k * 4; if (f <= 0) continue;
        acc[q] += d[q] * f; acc[q + 1] += d[q + 1] * f; acc[q + 2] += d[q + 2] * f; acc[q + 3] += (base ? a : 255) * f;
        w[k] = wk - f; if (w[k] <= 0.002) { w[k] = 0; left--; } }
      if (!left) break; }
    const out = new Uint8Array(256 * 256 * 4), lm = tribeMask(z, x, y, y0);
    for (let r = 0; r < 256; r++) { const o = (255 - r) * 256; // rows bottom-up (texture flipY off)
      for (let c = 0; c < 256; c++) { const k = (r * 256 + c) * 4, q = (o + c) * 4, n = 1 - w[r * 256 + c] || 1, m = lm ? lm[k + 3] / 255 * .9 : 0;
        out[q] = acc[k] / n * (1 - m) + 245 * m; out[q + 1] = acc[k + 1] / n * (1 - m) + 236 * m; out[q + 2] = acc[k + 2] / n * (1 - m) + 214 * m; out[q + 3] = acc[k + 3] / n; } }
    return out; };
  const paint = async (key, z, x, y) => {
    const y0 = Y; if (y0 >= 2024) return null; // NAIP 2024: today's tile as it is
    const out = await compose(key, z, x, y, y0) || new Uint8Array(256 * 256 * 4);
    // pixels no layer covers (alpha under 100: outside the county line; water codes start at 128) take the nearest covered pixel in their row, then column. They are drawn
    // only on the strip where a tile slopes from the county edge down to its outside vertices, and with alpha 0 (= bay water)
    // that strip showed as a glossy grey 'lake' along the top of the wall (Kevin 2026-12-11)
    const fill = (i0, st, n) => { let last = -1; for (let i = 0; i < n; i++) { const q = (i0 + i * st) * 4; if (out[q + 3] > 100) last = q; else if (last >= 0) { out[q] = out[last]; out[q + 1] = out[last + 1]; out[q + 2] = out[last + 2]; out[q + 3] = out[last + 3]; } }
      last = -1; for (let i = n - 1; i >= 0; i--) { const q = (i0 + i * st) * 4; if (out[q + 3] > 100) last = q; else if (last >= 0) { out[q] = out[last]; out[q + 1] = out[last + 1]; out[q + 2] = out[last + 2]; out[q + 3] = out[last + 3]; } } };
    for (let r = 0; r < 256; r++) fill(r * 256, 1, 256); for (let c = 0; c < 256; c++) fill(c, 256, 256);
    const tex = new THREE.DataTexture(out, 256, 256, THREE.RGBAFormat); tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.anisotropy = 8; tex.needsUpdate = true;
    // pre-colonial heights where the ground is pre-colonial at this year
    const S = S0 / 2 ** z, dz = new Float32Array(NV * NV);
    if (y0 < 1940) for (let j = 0; j < NV; j++) for (let i = 0; i < NV; i++) {
      const e = X0 + x * S + i * S / (NV - 1) - meta.x0, n = meta.y1 - (Y1 - y * S - j * S / (NV - 1));
      if (y0 >= 1896) { const cc2 = Math.min(cdW - 1, Math.max(0, Math.floor(e / W * cdW))), rr = Math.min(cdH - 1, Math.max(0, Math.floor(n / H * cdH))); if (CD[rr * cdW + cc2]) continue; }
      const c = Math.min(dzW - 1, Math.max(0, Math.round(e / meta.grid))), r = Math.min(dzH - 1, Math.max(0, Math.round(n / meta.grid))); dz[j * NV + i] = DZ[r * dzW + c]; }
    return { tex, dz };
  };
  const set = await cc.makeTiles({ base: cc.topSet.base, maxLevel: DEEP, allow, paint, water: true, pic: null });
  if (!set) return null;
  let rt = 0, rq = false; const kick = () => { rt = performance.now(); rq = false; set.refresh(); }; // at most one repaint round per 120 ms while the dial is dragged, and always one for where it stops
  // leaving History (null) keeps the last year's tiles, so coming back needs no repaint; before History is first opened the
  // tiles are drawn for the year it opens at (news.js: 1700)
  const setYear = y => { if (y === null || y === undefined) { if (Y !== -1e5) return; y = 1700; } const v = +y; if (v === Y) return; Y = v; const w = 120 - (performance.now() - rt); if (w <= 0) kick(); else if (!rq) { rq = true; setTimeout(kick, w); } };
  addEventListener('cclayers', () => kick()); // the Towns switch turns the painted tribe borders on and off
  setYear(window.ccHistYear); addEventListener('histyear', e => setYear(e.detail));
  // today's bay water hidden for each History frame (the History pictures carry their own water), put back after
  const today = o => o.isMesh && o.material && o.material.transparent && o.material.opacity < 0.5;
  let hidden = [];
  const b0 = scene.onBeforeRender, a0 = scene.onAfterRender;
  scene.onBeforeRender = function (...a) { if (b0) b0.apply(this, a);
    if (live) { hidden = model.children.filter(o => today(o) && o.visible); for (const o of hidden) o.visible = false; } };
  scene.onAfterRender = function (...a) { for (const o of hidden) o.visible = true; hidden = []; if (a0) a0.apply(this, a); };
  return set;
}
// Kevin 2026-12-10/11: no blank hole when History opens. Today's map stays on screen while the History tiles for this view are
// built hidden (up to 4 s), then the ground switches over in one step
let pre = null, live = false;
const preload = async () => { const z = hs; z.setActive(true); z.group.visible = false; const t0 = performance.now();
  while (want && performance.now() - t0 < 4000) { window.cc.camera.updateMatrixWorld(); z.update(); if (z.ready()) break; /* shows once the whole view has History pieces (sharper ones follow); before, it also waited for the look-ahead pieces */ await new Promise(r => setTimeout(r, 4)); }
  if (want) z.group.visible = true; else z.setActive(false); };
async function set(on) { want = on; if (on && !hs) { loading = loading || build(); hs = await loading; }
  if (!window.cc || !window.cc.override) return;
  if (want && hs) { pre = pre || preload(); await pre; if (want) { live = true; window.cc.override(hs); } }
  else { pre = null; live = false; window.cc.override(null); } }
window.ccHistGround = set;
// the loading screen (index.html) calls this behind the coin, with the camera at the view the intro lands on: the History tile
// set is built and its tiles for that view drawn and sent to the graphics chip before the county is shown, so the first History
// click finds them ready (Kevin 2026-12-11: "the whole point is to prepare everything during the intro")
window.ccHistReady = async ms => { const t0 = performance.now();
  if (!hs && !loading && window.cc && window.cc.topSet) loading = build().then(r => (hs = r));
  if (loading) await Promise.race([loading, new Promise(r => setTimeout(r, ms))]);
  const z = hs; if (!z || want) return !!z; z.setActive(true); z.group.visible = false;
  while (performance.now() - t0 < ms) { window.cc.camera.updateMatrixWorld(); z.update(); if (window.ccLoadPrep) window.ccLoadPrep('h', z.prog()); if (!z.busy()) break; await new Promise(r => setTimeout(r, 4)); } // hidden behind the coin, so it may run flat out
  // its drawing program (the History ground's own shader, with the water) is compiled now too, behind the coin: done on the
  // first History frame instead, it held that frame up for a long moment after the click (Kevin 2026-12-11)
  { const r = window.cc.renderer, g = z.group, v = g.visible, mv = g.children.map(m => m.visible); g.visible = true; for (const m of g.children) m.visible = true;
    try { r.compile(window.cc.scene, window.cc.camera); } catch (e) { } g.visible = v; g.children.forEach((m, i) => { m.visible = mv[i]; }); }
  const done = !z.busy(); if (window.ccLoadPrep) window.ccLoadPrep('h', 1); if (!want) z.setActive(false); return done; };
const sync = () => setTimeout(() => set(!!(window.ccTabs && window.ccTabs.active === 'history')), 0);
document.addEventListener('click', e => { if (e.target.closest && e.target.closest('#mode button')) sync(); }, true);
sync();
