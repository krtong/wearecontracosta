import { historyURL } from './hist_water.js?v=3';
import { meldEdges } from './seams.js';
import { createCreeks } from './hist_creeks.js';
import { createClose, readCloseSheet, shapeSteps, standing } from './hist_close.js';
import { sheetStore } from './sheets.js';
import { franksStage, intersectsFranks, paintFranks, tractYears } from './hist_franks.js';
// The catalog supplies dated county maps. Earlier years use the reconstructed
// ground with land grants and language areas selected by the History dial.
let hs = null, loading = null, want = false, live = false; // live: the History ground is the one on screen
async function build() {
  const cc = window.cc; if (!cc || !cc.model || !cc.topSet) return null;
  const { THREE, model, scene } = cc;
  const phone = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 900;
  const bmp = async u => createImageBitmap(await (await fetch(u)).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const px = im => { const cv = document.createElement('canvas'); cv.width = im.width; cv.height = im.height;
    const x = cv.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0); const d = x.getImageData(0, 0, cv.width, cv.height).data; cv.width = cv.height = 1; return d; };
  const [cat, meta, dzIm, cdIm] = await Promise.all([cc.historyCatalog(), cc.meta, bmp('hist_dz.png'), bmp('map1900_2k.png')]);
  // height change to the pre-colonial ground (60 m cells, whole metres + 100) and where the 1900 sheets map anything (2048-wide codes)
  const dzW = dzIm.width, dzH = dzIm.height, dzP = px(dzIm), DZ = new Int8Array(dzW * dzH); for (let i = 0; i < DZ.length; i++) DZ[i] = dzP[i * 4] - 100;
  const cdW = cdIm.width, cdH = cdIm.height, cdP = px(cdIm), CD = new Uint8Array(cdW * cdH); for (let i = 0; i < CD.length; i++) { const v = cdP[i * 4]; CD[i] = v > 0 && v < 255 ? 1 : 0; }
  const W = meta.x1 - meta.x0, H = meta.y1 - meta.y0;
  const man = await cc.topSet.manifest, S0 = man.s0, X0 = man.x0, Y1 = man.y1, NV = man.nv;
  const L = cat.layers.map((m, i) => ({ ...m, i })), PRE = L.find(l => l.id === 'pre');
  // the reconstructed grounds, newest first: each is shown from its year y until the next one's. A ground may bring heights of its own (relief)
  const GROUNDS = L.filter(l => l.kind === 'ground').sort((a, b) => b.y - a.y), groundAt = y0 => GROUNDS.find(l => l.y <= y0) || GROUNDS[GROUNDS.length - 1], reliefOf = l => l.relief || cat.relief;
  // the base maps in date order: era maps and the NAIP photos (each covers the whole county)
  const BASE = L.filter(l => l.kind === 'era' || l.kind === 'colour').sort((a, b) => a.y - b.y), FIRSTMAP = BASE.length ? BASE[0].y : 1e9;
  const grant0 = () => { const R = window.ccRanchoAreas; return R && R.length ? Math.min(...R.map(r => r.granted)) : 1823; };
  const publish = () => { window.ccHistEras = [{ y: grant0(), label: 'Ranchos' }, ...tractYears, ...BASE.map(l => ({ y: l.y, label: l.kind === 'era' ? 'USGS map' : 'Aerial photo' })), { y: 2024, label: 'Aerial photo' }].sort((a,b) => a.y-b.y);
    dispatchEvent(new Event('histeras')); };
  publish();
  const L5 = cat.levels, DEEP = phone ? Math.min(8, cat.deep || L5) : cat.close ? Math.max(cat.deep, 11) : cat.deep || L5, D5 = new Set(cat.d5 || []), D6 = new Set(cat.d6 || []), AT = new Set(cat.atl || []);
  const allow = k => { const [z, x, y] = k.split('/').map(Number); return z > 8 ? allow(`8/${x >> z - 8}/${y >> z - 8}`) && FINEH.has(`${reliefOf(groundAt(Y)).finePrefix || 'h_'}8_${x >> z - 5}_${y >> z - 5}`) : z > 7 ? Y < FIRSTMAP && sharp(x, y) && allow(`7/${x >> 1}/${y >> 1}`) : z <= L5 || (z === 7 && Y < FIRSTMAP && D6.has(`6/${x >> 1}/${y >> 1}`)) || (z === 6 && D5.has(`5/${x >> 1}/${y >> 1}`)); };
  // sheets of close-up heights (cat.relief.fine), and how many vertices a side the 1500s tiles get: four times the triangles of today's close by, the same farther off, where the picture's own light carries the relief
  // The 1500s pictures hold their own light, as the 2026 photo does, and the 3D ground's slopes are lit over them as they are over the photo: ownLight stays off, or the old map looks flat beside today's
  const FINEH = new Set(GROUNDS.flatMap(l => reliefOf(l)?.fine || [])), vertices = z => z < 8 || z > 9 ? NV : z === 8 ? 129 : 97; // up to a point every 1.25 m for the ground, and every .3 m close by, where trees and rocks stand up from it
  // the level past the photo map's own (1.25 m per dot) has the ground before the first map only, 8x8 tiles to a file
  const sharp = (x, y) => AT.has(`a_8_${x >> 3}_${y >> 3}_${groundAt(Y).i}`);
  let Y = -1e5, paintYear = Y;
  // tiles come in atlases, one webp per layer per block of tiles (levels 0-3: the whole level; deeper: 8x8 tiles), empty slots
  // transparent; a few stay unpacked (sheets.js)
  const N = z => z <= 3 ? 2 ** z : 8;
  const resolveAtlas = key => cat.aliases?.[key] || key, AV = new Set(L.filter(l => l.avif).map(l => String(l.i))), fileOf = id => 'hist/' + id + (/^a_[89]/.test(id) || AV.has(id.slice(id.lastIndexOf('_') + 1)) ? '.avif' : '.webp');
  const crags = (z, x, y, i) => z === 9 && AT.has(`a_9_${x >> 3}_${y >> 3}_${i}`); // rocky ground has pictures of its own at 0.6 m per dot
  const atlases = sheetStore({ max: phone ? 4 : 16, idle: phone ? 3000 : 6000, load: id => fetch(historyURL(fileOf(id), cat)).then(r => r.ok ? r.blob() : null)
    .then(b => b && createImageBitmap(b, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })).catch(() => null)
    .then(im => { if (!im) fails++; return im; }) }); // a failed download is counted, so no tile drawn without it is saved for later visits
  // the sheet that holds one layer's tile z/x/y, or null where there is none; and that tile's place in it
  const sheetOf = (z, x, y, li) => { const n = N(z), id = resolveAtlas(`a_${z}_${Math.floor(x / n)}_${Math.floor(y / n)}_${li}`); return AT.has(id) ? id : null; };
  const spot = (z, x, y) => [(x % N(z)) * 256, (y % N(z)) * 256];
  const cv = document.createElement('canvas'); cv.width = cv.height = 256; const g2 = cv.getContext('2d', { willReadFrequently: true });
  // one layer's 256x256 pixels for tile z/x/y; deeper than level 5 a layer with no tile there is read from its level-5 tile, cropped and enlarged
  const tile = async (l, z, x, y) => { if (!l) return null;
    // draws from the sheets named, once they are all open, and reads the 256 x 256 dots; null if the main one is missing
    const read = async (main, more, draw) => { const got = await atlases.take([main, ...more]);
      try { const im = got.get(main); if (!im) return null; g2.clearRect(0, 0, 256, 256); g2.imageSmoothingEnabled = true; draw(im, got); return g2.getImageData(0, 0, 256, 256).data; } finally { got.done(); } };
    const some = d => { if (d) for (let k = 3; k < d.length; k += 4) if (d[k]) return d; return null; };
    if (crags(z, x, y, l.i)) { const d = await read(sheetOf(9, x, y, l.i), [], im => g2.drawImage(im, ...spot(9, x, y), 256, 256, 0, 0, 256, 256)); if (d) return d; }
    if (z > 8) { const s = z - 8, n = 256 >> s, X = x >> s, Y = y >> s, id = sheetOf(8, X, Y, l.i), [sx, sy] = spot(8, X, Y); // nearer than the closest pictures: a finer surface under the same picture
      return id && read(id, [], im => { g2.imageSmoothingQuality = 'high'; g2.drawImage(im, sx + (x - (X << s)) * n, sy + (y - (Y << s)) * n, n, n, 0, 0, 256, 256); }); }
    if (z < 3 && !sheetOf(z, 0, 0, l.i)) { const n = 256 << (3 - z), far = sheetOf(3, 0, 0, l.i); // far views: read from the level-3 sheet
      return far && read(far, [], im => g2.drawImage(im, x * n, y * n, n, n, 0, 0, 256, 256)); }
    const own = z <= L5 || D5.has(`5/${x >> (z - L5)}/${y >> (z - L5)}`) ? sheetOf(z, x, y, l.i) : null;
    if (own) {
      // the tiles around it, so the edges meet: from the same sheet, and at the closest level from the next sheet too
      const next = z < 8 ? [] : [-1, 0, 1].flatMap(dy => [-1, 0, 1].map(dx => x + dx < 0 || y + dy < 0 ? null : sheetOf(z, x + dx, y + dy, l.i))).filter(id => id && id !== own);
      const d = some(await read(own, next, (im, got) => { g2.drawImage(im, ...spot(z, x, y), 256, 256, 0, 0, 256, 256);
        if (z >= L5) meldEdges(g2, 256, (dx, dy) => { const i = x + dx, j = y + dy; if (i < 0 || j < 0 || i >= 2 ** z || j >= 2 ** z) return null;
          const t = got.get(sheetOf(z, i, j, l.i)); if (!t) return null; const [sx, sy] = spot(z, i, j); return { im: t, sx, sy }; }); }));
      if (d || z <= L5) return d; }
    // past level 5, a tile this layer has no picture for (or leaves empty in a sheet other layers fill): its level-5 tile, enlarged
    if (z <= L5) return null; const s = z - L5, x5 = x >> s, y5 = y >> s, n = 256 >> s, up = sheetOf(L5, x5, y5, l.i); if (!up) return null;
    const [sx, sy] = spot(L5, x5, y5); return some(await read(up, [], im => g2.drawImage(im, sx + (x - (x5 << s)) * n, sy + (y - (y5 << s)) * n, n, n, 0, 0, 256, 256))); };
  // lines and areas in a picture of their own that lies over the ground (tiles.js ink), so the ground picture keeps its colors
  const mc = document.createElement('canvas'); mc.width = mc.height = 256; const mg = mc.getContext('2d', { willReadFrequently: true });
  const frame = (z, x, y) => { const S = S0 / 2 ** z; return { e0: X0 + x * S - meta.x0 - W / 2, n0: meta.y1 - (Y1 - y * S) - H / 2, S, k: 256 / S }; }; // tile corner in scene x/z
  const near = (pts, f, pad) => { let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (const [p, q] of pts) { if (p < a) a = p; if (p > b) b = p; if (q < c) c = q; if (q > d) d = q; }
    return !(b < f.e0 - pad || a > f.e0 + f.S + pad || d < f.n0 - pad || c > f.n0 + f.S + pad); };
  const tribesOn = y0 => !!window.ccTribeLines && !window.ccRwNoTribes && y0 >= -5000 && y0 <= 1811 && !(window.ccLayers && window.ccLayers.towns === false);
  // tribe borders (Milliken et al. 2009, from news.js), on with the Towns layer switch
  const tribeMask = (z, x, y, y0) => { if (!tribesOn(y0)) return null; const f = frame(z, x, y), pad = 4 / f.k;
    mg.setTransform(1, 0, 0, 1, 0, 0); mg.clearRect(0, 0, 256, 256); mg.beginPath(); let any = false;
    for (const ln of window.ccTribeLines) { if (!near(ln, f, pad)) continue; any = true;
      ln.forEach(([a, b], i) => { const px = (a - f.e0) * f.k, py = (b - f.n0) * f.k; i ? mg.lineTo(px, py) : mg.moveTo(px, py); }); }
    if (!any) return null; mg.lineJoin = mg.lineCap = 'round'; mg.lineWidth = 1.5; mg.strokeStyle = '#fff'; mg.stroke(); return mg.getImageData(0, 0, 256, 256).data; };
  // Use grant order for colors until the first map sheet supplies the names.
  const HUE = [28, 95, 200, 330, 55, 160, 255, 10, 125, 290, 75, 185, 345, 40, 220, 140];
  const WASH = 900; // meters the color reaches in from a rancho's border
  const ranchosAt = y0 => { const R = window.ccRanchoAreas; if (!R || y0 >= FIRSTMAP || !(window.ccLayers ? window.ccLayers.ranchos !== false : true)) return [];
    return R.map((r, i) => ({ ...r, i })).filter(r => y0 >= r.granted); };
  const ranchoTint = (z, x, y, y0) => { const R = ranchosAt(y0); if (!R.length) return null; const f = frame(z, x, y); let any = false;
    mg.setTransform(1, 0, 0, 1, 0, 0); mg.clearRect(0, 0, 256, 256);
    for (const r of R) { if (!r.rings.some(g => near(g, f, 0))) continue; any = true; mg.save(); mg.beginPath();
      for (const g of r.rings) g.forEach(([a, b], i) => { const px = (a - f.e0) * f.k, py = (b - f.n0) * f.k; i ? mg.lineTo(px, py) : mg.moveTo(px, py); });
      mg.closePath(); mg.strokeStyle = mg.fillStyle = `hsl(${HUE[r.i % HUE.length]} 62% 60%)`; mg.lineJoin = 'round';
      // color washed in from the border and fading out inside, as the 1894 county map colors its ranchos
      mg.clip('evenodd'); mg.globalAlpha = .1; mg.fill('evenodd'); mg.globalAlpha = .13; for (let w = 1; w <= 9; w++) { mg.lineWidth = 2 * WASH * w / 9 * f.k; mg.stroke(); } mg.restore(); }
    return any ? mg.getImageData(0, 0, 256, 256).data : null; };
  // the tribe borders or the rancho colors over one tile, or null where there are none. Colors are multiplied by their alpha (in
  // linear light, as the shader mixes them). The soft rancho color needs half the dots, which keeps its memory small
  const LIN = Float32Array.from({ length: 256 }, (_, i) => { const v = i / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; });
  const srgb = v => Math.round(255 * (v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055));
  const inkOf = (z, x, y, y0) => { const lines = tribeMask(z, x, y, y0), wash = lines || eraAt(y0) ? null : ranchoTint(z, x, y, y0), d = lines || wash; if (!d) return null;
    const n = lines ? 256 : 128, s = 256 / n, out = new Uint8Array(n * n * 4); let any = false;
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) { const q = ((n - 1 - r) * n + c) * 4; let R = 0, G = 0, B = 0, A = 0;
      for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) { const k = ((r * s + j) * 256 + c * s + i) * 4; if (!d[k + 3]) continue;
        const a = d[k + 3] / 255 * (lines ? .9 : .62) / (s * s); A += a; R += a * LIN[lines ? 245 : d[k]]; G += a * LIN[lines ? 236 : d[k + 1]]; B += a * LIN[lines ? 214 : d[k + 2]]; }
      if (A) { any = true; out[q] = srgb(R); out[q + 1] = srgb(G); out[q + 2] = srgb(B); out[q + 3] = Math.round(A * 255); } }
    return any ? tex0(out) : null; };
  const eraAt = y0 => { let e = null; for (const l of BASE) if (l.y <= y0) e = l; return e; };
  // painted tiles are kept per era (computers: up to ~150 MB), so moving the dial back to an era already drawn only re-sends the
  // picture; the loading screen draws every era for the opening view this way
  const memo = new Map(), MEMO = phone ? 0 : 80;
  // Painted tiles are also kept on the device between visits (Kevin 2026-12-22: "if i hit refresh i shouldnt reload everything
  // over again"): drawing every era for the opening view took ~12 s of the intro on each visit, most of it reading the era
  // atlases and mixing their layers pixel by pixel. A tile is stored compressed in Cache Storage under a fingerprint of
  // everything its picture comes from (the catalog, height and 1900-sheet data, the code of this file and its
  // helper), so any change to those paints afresh and old copies go.
  const fnv = (h, a) => { for (let i = 0; i < a.length; i++) { h ^= a[i]; h = Math.imul(h, 16777619); } return h >>> 0; };
  const fnvS = (h, t) => { for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
  const PSV = (async () => { let h = 2166136261; h = fnvS(h, JSON.stringify(cat)); h = fnv(h, DZ); h = fnv(h, CD);
    for (const f of ['./hist_ground.js', './hist_franks.js', './seams.js', './sheets.js']) h = fnvS(h, await fetch(new URL(f, import.meta.url)).then(r => r.text()));
    return h.toString(36); })().catch(() => null);
  const PCAP = phone ? 400 : 2000, PBYTES = 256 * 256 * 4;
  let pstore = null; const popen = () => pstore || (pstore = (async () => { const v = await PSV; if (!v || !window.caches) return null;
    const c = await caches.open('cc-histpaint-v1'), ks = await c.keys(); let n = 0; for (const k of ks) { if (k.url.includes('/__histpaint/' + v + '/')) n++; else c.delete(k); } // copies from older data or code are let go
    return { c, v, n }; })().catch(() => null));
  const purl = (ps, k) => new URL('__histpaint/' + ps.v + '/' + encodeURIComponent(k), location.href).href;
  const Z = typeof CompressionStream === 'function'; let pq = Promise.resolve(), saving = 0, fails = 0;
  const SAVEQ = phone ? 6 : 24; // tiles waiting to be stored, each holding 280 KB: when the map moves faster than they can be stored, the rest are not kept (before, thousands waited, over 1 GB)
  const pget = async k => { const ps = await popen(); if (!ps) return null; const r = await ps.c.match(purl(ps, k)); if (!r) return null;
    const buf = await (r.headers.get('x-z') ? new Response(r.body.pipeThrough(new DecompressionStream('deflate-raw'))) : r).arrayBuffer();
    return buf.byteLength === PBYTES + NV * NV * 4 ? { out: new Uint8Array(buf, 0, PBYTES), dz: new Float32Array(buf, PBYTES, NV * NV) } : null; };
  const pput = async (k, r) => { const ps = await popen(); if (!ps || ps.n >= PCAP) return; ps.n++;
    const b = new Uint8Array(PBYTES + NV * NV * 4); b.set(r.out); b.set(new Uint8Array(r.dz.buffer, r.dz.byteOffset, NV * NV * 4), PBYTES);
    const body = Z ? await new Response(new Blob([b]).stream().pipeThrough(new CompressionStream('deflate-raw'))).blob() : b;
    await ps.c.put(purl(ps, k), new Response(body, { headers: Z ? { 'x-z': '1' } : {} })); };
  const tex0 = (out) => { const side=Math.sqrt(out.length/4); const tex = new THREE.DataTexture(out, side, side, THREE.RGBAFormat); tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.anisotropy = 8; tex.needsUpdate = true; return tex; };
  // Early terrain is an absolute elevation lattice. Every zoom level samples
  // the same vertices. A one-sample border allows identical normals on both
  // sides of a sheet boundary. No modern orthophoto is needed for these tiles.
  const reliefSheets = new Map();
  function readSheet(id, rel) {
    let job = reliefSheets.get(id);
    if (job) reliefSheets.delete(id);
    else job = bmp(historyURL('hist/' + id + '.webp', cat)).then(im => {
      try {
        const { width, height } = im;
        const size = rel.samples + 3;
        if (width !== size || height !== (id.endsWith('overview') ? rel.overviewRows + 3 : size)) return null;
        const raw = px(im);
        const grid = new Uint16Array(width * height);
        for (let i = 0; i < grid.length; i++) grid[i] = raw[4*i] * 256 + raw[4*i + 1];
        return { width, height, grid };
      } finally { im.close(); }
    }).catch(() => {
      // Keep the null result in the bounded cache so neighboring tiles do not retry in a loop.
      return null; // fall back to the original heights and their corrections
    });
    reliefSheets.set(id, job);
    while (reliefSheets.size > (phone ? 3 : 7)) reliefSheets.delete(reliefSheets.keys().next().value);
    return job;
  }

  // Close views add the survey's own ridges, gullies, rocks and plants to that lattice: hist/h_8_* every 1.25 m, hist/h_7_* every
  // 5 m, as the difference from the 10 m heights (a gray picture, finest near zero: v = 127.5 + 127.5 * sign(d) * sqrt(|d| / 40)).
  const fineSheets = new Map(), GAP = Float32Array.from({ length: 256 }, (_, v) => { const t = (v - 127.5) / 127.5; return Math.abs(t) < .005 ? 0 : Math.sign(t) * t * t; });
  // meters at the ends of a sheet's height scale: 40, or relief.range where trees stand in the heights too (relief.wide lists those sheets; no list: all)
  const heightRange = id => { const r = cat.relief?.range; return (typeof r === 'object' ? r[id.match(/(\d+)_\d+_\d+$/)[1]] : r) || 40; }; // one number, or one for each level of sheets
  const TALLH = cat.relief?.wide && new Set(cat.relief.wide), rangeOf = id => !TALLH || TALLH.has(id) ? heightRange(id) : 40;
  function readFine(id) {
    let job = fineSheets.get(id);
    if (job) fineSheets.delete(id);
    else job = bmp(historyURL('hist/' + id + '.avif', cat)).then(im => {
      const width = im.width, raw = px(im), grid = new Uint8Array(raw.length / 4);
      for (let i = 0; i < grid.length; i++) grid[i] = raw[4 * i];
      im.close();
      return { width, grid };
    }).catch(() => null);
    fineSheets.set(id, job);
    while (fineSheets.size > (phone ? 3 : 8)) fineSheets.delete(fineSheets.keys().next().value);
    return job;
  }
  const fineId = (z, x, y, l) => { if (z < 7) return null; const s = Math.min(z, 8), k = z - s + 3, id = `${reliefOf(l).finePrefix || 'h_'}${s}_${x >> k}_${y >> k}`; return FINEH.has(id) ? id : null; };

  const nineId = (z, x, y, l) => { if (z < 9) return null; const k = z - 6, id = `${reliefOf(l).finePrefix || 'h_'}9_${x >> k}_${y >> k}`; return FINEH.has(id) ? id : null; };
  async function earlyRelief(z, x, y, l, things = null) { // things: what stands on the ground here (treesOf)
    const rel = reliefOf(l), { step, overviewStep, samples, unitsPerMeter, prefix = 'relief_', base = 0 } = rel; // base: the height stored as 0
    const side = S0 / 2 ** z;
    const overview = side >= overviewStep * (NV - 1);
    const space = overview ? overviewStep : step;
    const VN = z === 10 && nineId(z, x, y, l) ? 97 : vertices(z), span = side / space, stride = span / (VN - 1);
    const left = x * span, top = y * span;
    const id = prefix + (overview ? 'overview' : Math.floor(left / samples) + '_' + Math.floor(top / samples)), fid = fineId(z, x, y, l);
    const nid = nineId(z, x, y, l), reach = fid && rangeOf(fid), [sheet, fine, nine] = await Promise.all([readSheet(id, rel), fid && readFine(fid), nid && readFine(nid)]);
    if (!sheet) return null;
    const { width, height, grid } = sheet;
    const col = 1 + (overview ? left : left % samples);
    const row0 = 1 + (overview ? top : top % samples);
    // Coarse tiles can extend beyond the county's southern edge. Tiles finer than the grid read between its points.
    const at = (c, r) => { r = Math.min(height - (overview ? 2 : 1), r); const i = Math.floor(c), j = Math.floor(r), u = c - i, v = r - j, p = j * width + i;
      if (!u && !v) return grid[p]; return (grid[p] * (1 - u) + grid[p + (u ? 1 : 0)] * u) * (1 - v) + (grid[p + (v ? width : 0)] * (1 - u) + grid[p + (v ? width : 0) + (u ? 1 : 0)] * u) * v; };
    const between = (c, r) => { const i = Math.floor(c), j = Math.floor(r), u = c - i, v = r - j, p = j * fine.width + i, g = q => GAP[fine.grid[q]]; if (!u && !v) return g(p);
      return (g(p) * (1 - u) + g(p + (u ? 1 : 0)) * u) * (1 - v) + (g(p + (v ? fine.width : 0)) * (1 - u) + g(p + (v ? fine.width : 0) + (u ? 1 : 0)) * u) * v; };
    // rocky squares: what the ground at 0.625 m a dot has beyond that, 128 for nothing and 4 cm a step
    const extra = (c, r) => { const i = Math.floor(c), j = Math.floor(r), u = c - i, v = r - j, w = nine.width, g = nine.grid, p = j * w + i, a = u ? 1 : 0, b = v ? w : 0; return .04 * ((g[p] * (1 - u) + g[p + a] * u) * (1 - v) + (g[p + b] * (1 - u) + g[p + a + b] * u) * v - 128); }, nn = z < 9 ? 1 : 8 << (z - 9), nx = 1 + (x % nn) * side / .625, ny = 1 + (y % nn) * side / .625;
    const gap = side / (VN - 1), fz = fid ? +fid.match(/(\d+)_\d+_\d+$/)[1] : Math.min(z, 8), fs = fz === 8 ? (fine ? 2560 / (fine.width - 3) : 1.25) : 5, k = gap / fs, n = 8 << Math.max(0, z - fz), fx = 1 + (x % n) * side / fs, fy = 1 + (y % n) * side / fs;
    // height in meters at a vertex, or part of a step from one
    const ground = (i, j) => at(col + i * stride, row0 + j * stride) / unitsPerMeter + base + (fine ? reach * between(fx + i * k, fy + j * k) : 0) + (nine ? extra(nx + i * gap / .625, ny + j * gap / .625) : 0);
    const h = new Float32Array(VN * VN), normal = new Float32Array(3 * VN * VN);
    for (let j = 0; j < VN; j++) for (let i = 0; i < VN; i++) h[j * VN + i] = ground(i, j);
    // Slopes come from the vertices around each one. On the tile's edges, and between the points of the 10 m grid, they come from the
    // sheet's own points on both sides, which the neighboring tile reads too, so the light meets.
    const own = fine ? 1 / k : 1 / stride, end = VN - 1;
    for (let j = 0; j < VN; j++) for (let i = 0; i < VN; i++) {
      const p = j * VN + i, rough = !fine && stride < 1;
      const dx = rough || !i || i === end ? (ground(i - own, j) - ground(i + own, j)) / (2 * own * gap) : (h[p - 1] - h[p + 1]) / (2 * gap);
      const dz = rough || !j || j === end ? (ground(i, j - own) - ground(i, j + own)) / (2 * own * gap) : (h[p - VN] - h[p + VN]) / (2 * gap);
      const scale = 1 / Math.sqrt(1 + dx * dx + dz * dz);
      normal[3 * p] = dx * scale; normal[3 * p + 1] = scale; normal[3 * p + 2] = dz * scale;
    }
    if (!things?.length) return { height: h, normal, nv: VN };
    // As in Google Earth, one surface: the ground, and over it whatever stands there. bare: the ground alone
    const up = standing(things, await shapes(), X0 + x * side, Y1 - y * side, gap, VN, await creeksNear(l, X0 + x * side, Y1 - y * side, side)), w = VN + 2, height2 = new Float32Array(h), slopes = new Float32Array(normal);
    for (let j = 0; j < VN; j++) for (let i = 0; i < VN; i++) { const p = j * VN + i, q = (j + 1) * w + i + 1; height2[p] += up[q];
      const dx = normal[3 * p] / normal[3 * p + 1] + (up[q - 1] - up[q + 1]) / (2 * gap), dz = normal[3 * p + 2] / normal[3 * p + 1] + (up[q - w] - up[q + w]) / (2 * gap), scale = 1 / Math.sqrt(1 + dx * dx + dz * dz);
      slopes[3 * p] = dx * scale; slopes[3 * p + 1] = scale; slopes[3 * p + 2] = dz * scale; }
    return { height: height2, normal: slopes, nv: VN, tall: true, bare: { height: h, normal } };
  }

  // meters the ground stood higher in this year than today at point (i, j) of a tile's heights; also just past its edges (-1, NV)
  const oldGround = (z, x, y, y0) => { if (y0 >= 1940) return null; const S = S0 / 2 ** z;
    return (i, j) => {
      const e = X0 + x * S + i * S / (NV - 1) - meta.x0, n = meta.y1 - (Y1 - y * S - j * S / (NV - 1));
      if (y0 >= FIRSTMAP) { const cc2 = Math.min(cdW - 1, Math.max(0, Math.floor(e / W * cdW))), rr = Math.min(cdH - 1, Math.max(0, Math.floor(n / H * cdH))); if (CD[rr * cdW + cc2]) return 0; }
      const c = Math.min(dzW - 1, Math.max(0, Math.round(e / meta.grid))), r = Math.min(dzH - 1, Math.max(0, Math.round(n / meta.grid))); return DZ[r * dzW + c]; }; };
  // the same for the neighbours' first points past the left, right, top and bottom edge (tiles.js lights both sides of an edge alike)
  const oldPast = (z, x, y, y0) => { const at = oldGround(z, x, y, y0); return at && [k => at(-1, k), k => at(NV, k), k => at(k, -1), k => at(k, NV)].map(f => Float32Array.from({ length: NV }, (_, k) => f(k))); };
  // Tiles nearer than the finest picture are drawn on the graphics chip (hist_close.js) from that picture and the sheet's trees.
  const treeSheets = new Map(), TREES = new Set(cat.close?.trees || []);
  const treesOf = (X, Y, l) => { const id = `t_8_${X}_${Y}${l === PRE ? '' : '_' + l.i}`; if (!TREES.has(id)) return null; let job = treeSheets.get(id); if (job) treeSheets.delete(id);
    else job = fetch(historyURL(`hist/${id}.bin`, cat)).then(r => { if (!r.ok) throw Error(id + ' returned ' + r.status); return new Response(r.body.pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer(); })
      .then(b => readCloseSheet(b, X0 + X * 2560, Y1 - Y * 2560)).catch(e => { console.warn(e); treeSheets.delete(id); return null; });
    treeSheets.set(id, job); while (treeSheets.size > (phone ? 2 : 4)) /* about 5 MB each once unpacked */ treeSheets.delete(treeSheets.keys().next().value); return job; };
  let shapeJob = null; const shapes = () => shapeJob ||= bmp(historyURL('hist/crowns.webp', cat)).then(im => shapeSteps({ data: px(im), width: im.width, height: im.height }).slice(phone ? 2 : 0)) /* phones raise crowns at one point every 2.5 m, so the large shapes (15 MB) aren't kept */;
  const thingsAt = async (z, x, y, l) => { if (!l.stands || z < 8) return null; const s = S0 / 2 ** z, a = Math.floor((x * s - 20) / 2560), b = Math.floor(((x + 1) * s + 20) / 2560), c = Math.floor((y * s - 20) / 2560), d = Math.floor(((y + 1) * s + 20) / 2560), jobs = []; for (let Y = c; Y <= d; Y++) for (let X = a; X <= b; X++) jobs.push(treesOf(X, Y, l)); return (await Promise.all(jobs)).filter(Boolean); };
  const creeksNear = async (l, west, north, side) => { const mx = meta.x0 + W / 2, my = meta.y1 - H / 2, x = west - mx, z = my - north; return (await streams.get(l).near(x - 20, z - 20, x + side + 20, z + side + 20)).map(([a, b, c, d, w]) => [a + mx, my - b, c + mx, my - d, w]); };
  let closeUp = null; const closer = () => closeUp ||= bmp(historyURL('hist/crowns.webp', cat)).then(im => { const t = new THREE.Texture(im); t.flipY = false; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.format = THREE.RedFormat; t.needsUpdate = true; return createClose({ THREE, renderer: cc.renderer, crowns: t, colors: cat.close.colors }); });
  const pc = document.createElement('canvas'), pg = pc.getContext('2d', { willReadFrequently: true });
  const closeTile = async (z, x, y, y0) => {
    const c = await closer().catch(e => { console.warn(e); return null; }); if (!c) return null;
    const side = S0 / 2 ** z, west = X0 + x * side, north = Y1 - y * side, size = (side + 2 * c.reach) / 1.25, px = x * side / 1.25 - c.reach / 1.25, py = y * side / 1.25 - c.reach / 1.25, jobs = [];
    for (let Y = Math.floor(py / 2048); Y * 2048 < py + size; Y++) for (let X = Math.floor(px / 2048); X * 2048 < px + size; X++) jobs.push([X, Y]);
    const l = groundAt(y0), lists = await Promise.all(jobs.map(([X, Y]) => treesOf(X, Y, l))), land = earlyRelief(z, x, y, l, l.stands ? lists.filter(Boolean) : null), surface = await land, ids = jobs.map(([X, Y]) => sheetOf(8, X * 8, Y * 8, l.i)), nines = [];
    if (!surface || !ids.some(Boolean)) return null;
    for (let Y = Math.floor(py / 1024); Y * 1024 < py + size; Y++) for (let X = Math.floor(px / 1024); X * 1024 < px + size; X++) { const id = sheetOf(9, X * 8, Y * 8, l.i); if (id) nines.push([id, X, Y]); }
    const per = nines.length ? 2 : 1, wide = size * per; // 0.625 m a dot where the ground has sheets of its own at that size, else 1.25 m
    const got = await atlases.take([...ids.filter(Boolean), ...nines.map(n => n[0])]); let patch;
    try { if (!ids.some(id => id && got.get(id))) return null;
      pc.width = pc.height = wide; pg.imageSmoothingQuality = 'high'; ids.forEach((id, i) => { const im = id && got.get(id); if (im) pg.drawImage(im, (jobs[i][0] * 2048 - px) * per, (jobs[i][1] * 2048 - py) * per, 2048 * per, 2048 * per); });
      for (const [id, X, Y] of nines) { const im = got.get(id); if (im) { pg.clearRect((X * 1024 - px) * 2, (Y * 1024 - py) * 2, 2048, 2048); pg.drawImage(im, (X * 1024 - px) * 2, (Y * 1024 - py) * 2); } } patch = new Uint8Array(pg.getImageData(0, 0, wide, wide).data.buffer); } finally { got.done(); }
    const V = surface.nv, h = (surface.bare || surface).height, row = (j, i0) => { let s = 0; for (let i = 0; i < V; i++) s += h[i0 ? j * V + i : i * V + j]; return s / V; }, slope = [(row(V - 1, false) - row(0, false)) / side, (row(0, true) - row(V - 1, true)) / side];
    const rise = new Float32Array(2 * V * V), M = (surface.bare || surface).normal; for (let j = 0, p = 0; j < V; j++) for (let i = 0; i < V; i++) { const q = 3 * ((V - 1 - j) * V + i); rise[p++] = -M[q] / M[q + 1]; rise[p++] = M[q + 2] / M[q + 1]; }
    return { tex: c.tile({ west, north, side, patch, size: wide, slope, rise, lists: lists.filter(Boolean) }), look: true, ownShade: !!l.ownShade, ownLight: false, level: cat.level || 1, ink: inkOf(z, x, y, y0), ...surface }; };
  const paint = async (key, z, x, y) => {
    const y0 = paintYear; if (y0 >= 2024) return null; // NAIP 2024: today's tile as it is
    if (z > 8 && cat.close && y0 < FIRSTMAP) { const t = await closeTile(z, x, y, y0); if (t) return t; }
    // Only the affected tiles need separate copies for the levee changes.
    const stage = franksStage(y0);
    const mk = key + '|' + groundState(y0, stage && intersectsFranks(frame(z, x, y)) ? stage : null);
    const hit = memo.get(mk);
    const terrain = y0 < FIRSTMAP && cat.relief ? thingsAt(z, x, y, groundAt(y0)).then(t => earlyRelief(z, x, y, groundAt(y0), t)) : null;
    // Keep the large relief arrays out of the era cache. A cached colour tile
    // can resample its vertices and normals from the shared elevation sheet.
    let r = hit;
    if (hit) {
      memo.delete(mk);
      memo.set(mk, hit);
    } else {
      r = await pget(mk).catch(() => null);
      if (!r) { const f0 = fails; r = await paint1(key, z, x, y, y0);
        if (r && r.dz && r.out.length === PBYTES && fails === f0 && saving < SAVEQ) { const keep = { out: r.out, dz: r.dz }; /* nothing changes these afterwards, so no copies */ saving++; pq = pq.then(() => pput(mk, keep)).catch(() => { }).then(() => { saving--; }); } } // stored for the next visit, one at a time, while this one goes on
      if (r && MEMO && r.out.length === 256 * 256 * 4) {
        memo.set(mk, { out: r.out.slice(), dz: r.dz });
        while (memo.size > MEMO) memo.delete(memo.keys().next().value);
      }
    }
    const surface = await terrain;
    // The first ground also shows where a later map has no sheet. Its picture holds its own light there too.
    const alone = !!groundAt(y0).ownShade && (y0 < FIRSTMAP || (y0 < 2024 && !(await tile(eraAt(y0), z, x, y))));
    return r && { tex: tex0(hit ? r.out.slice() : r.out), dz: r.dz, dzPast: surface ? null : oldPast(z, x, y, y0), look: y0 < FIRSTMAP, ownShade: alone, ownLight: false, level: y0 < FIRSTMAP && cat.level || 1, paper: eraAt(y0)?.kind === 'era', ink: inkOf(z, x, y, y0), ...surface };
  };
  const paint1 = async (key, z, x, y, y0) => {
    const era = eraAt(y0), E = await tile(era, z, x, y), P = await tile(era ? PRE : groundAt(y0), z, x, y);
    // a photo year's few uncovered spots (2010 covers 99.1%) show the photo before it, not the pre-colonial ground
    const bi = era ? BASE.indexOf(era) : -1, U = era && era.kind === 'colour' && bi > 0 && BASE[bi - 1].kind === 'colour' ? await tile(BASE[bi - 1], z, x, y) : null;
    // the era map over the pre-colonial ground (its alpha = water code); the old printed sheets leave the bay as blank paper:
    // there the pre-colonial bay water shows
    const side = 256;
    // before the first map there is nothing to mix: the picture just read is turned over where it lies, with no second 256 KB beside it
    const plain = P && !E && !U, out = plain ? new Uint8Array(P.buffer) : new Uint8Array(side * side * 4), sheet = era && era.kind === 'era' && era.y < 1950;
    if (plain) for (let r = 0, n = side * 4, row = new Uint8Array(n); r < side / 2; r++) { const a = r * n, b = (side - 1 - r) * n; row.set(out.subarray(a, a + n)); out.copyWithin(a, b, b + n); out.set(row, b); }
    else for (let r=0; r<side; r++) {
      const o=(side-1-r)*side;
      for (let c=0; c<side; c++) {
        const k=(r*side+c)*4, q=(o+c)*4;
        let R=0,G=0,B=0,A=0;
        if(P){R=P[k]; G=P[k+1]; B=P[k+2]; A=P[k+3];}
        if (U) { const a = U[k + 3] / 255; R = R * (1 - a) + U[k] * a; G = G * (1 - a) + U[k + 1] * a; B = B * (1 - a) + U[k + 2] * a; A = A * (1 - a) + 255 * a; }
        if (E) { let a = E[k + 3] / 255; if (sheet && P) a *= Math.min(1, Math.max(0, (P[k + 3] - 150) / 41));
          R = R * (1 - a) + E[k] * a; G = G * (1 - a) + E[k + 1] * a; B = B * (1 - a) + E[k + 2] * a; A = A * (1 - a) + 255 * a; }
        out[q] = R; out[q + 1] = G; out[q + 2] = B; out[q + 3] = A; } }
    // Only the Franks Tract levees change between the period surveys.
    const stage = franksStage(y0);
    if (stage && E) paintFranks(stage, frame(z, x, y), E, out);
    // pixels no layer covers (alpha under 100: outside the county line; water codes start at 128) take the nearest covered pixel in their row, then column. They are drawn
    // only on the strip where a tile slopes from the county edge down to its outside vertices, and with alpha 0 (= bay water)
    // that strip showed as a glossy grey 'lake' along the top of the wall
    const fill = (i0, st, n) => { let last = -1; for (let i = 0; i < n; i++) { const q = (i0 + i * st) * 4; if (out[q + 3] > 100) last = q; else if (last >= 0) { out[q] = out[last]; out[q + 1] = out[last + 1]; out[q + 2] = out[last + 2]; out[q + 3] = out[last + 3]; } }
      last = -1; for (let i = n - 1; i >= 0; i--) { const q = (i0 + i * st) * 4; if (out[q + 3] > 100) last = q; else if (last >= 0) { out[q] = out[last]; out[q + 1] = out[last + 1]; out[q + 2] = out[last + 2]; out[q + 3] = out[last + 3]; } } };
    for (let r = 0; r < side; r++) fill(r * side, 1, side); for (let c = 0; c < side; c++) fill(c, side, side);
    // pre-colonial heights where the ground is pre-colonial at this year
    const dz = new Float32Array(NV * NV), at = oldGround(z, x, y, y0);
    if (at) for (let j = 0; j < NV; j++) for (let i = 0; i < NV; i++) dz[j * NV + i] = at(i, j);
    return { out, dz };
  };
  // the files a tile of the year on the dial is drawn from (stream.js fetches them ahead of the view)
  const sideOf = z => S0 / 2 ** z;
  const filesOf = (z, x, y) => { const out = [], n = N(z), add = (l, z, x, y) => { if (z > 8 && !crags(z, x, y, l.i)) { x >>= z - 8; y >>= z - 8; z = 8; } const id = resolveAtlas(`a_${z}_${Math.floor(x / n)}_${Math.floor(y / n)}_${l.i}`); if (AT.has(id)) out.push(historyURL(fileOf(id), cat)); };
    if (Y >= 2024) return out; for (const l of [eraAt(Y), eraAt(Y) ? PRE : groundAt(Y)]) if (l) { if (z <= L5 || D5.has(`5/${x >> (z - L5)}/${y >> (z - L5)}`)) add(l, z, x, y); if (z > L5) add(l, L5, x >> (z - L5), y >> (z - L5)); }
    if (Y < FIRSTMAP && cat.relief && sideOf(z) < cat.relief.overviewStep * (NV - 1)) { const k = sideOf(z) / cat.relief.step / cat.relief.samples; out.push(historyURL(`hist/${reliefOf(groundAt(Y)).prefix || 'relief_'}${Math.floor(x * k)}_${Math.floor(y * k)}.webp`, cat)); }
    if (Y < FIRSTMAP) { const id = fineId(z, x, y, groundAt(Y)); if (id) out.push(historyURL('hist/' + id + '.avif', cat)); }
    return out; };
  // the maps' light on 20 m ground (make_hist_light.py), for the far views; without it the coarse 3D ground alone is lit
  const lightT = await fetch('hist_light.jpg').then(r => { if (!r.ok) throw Error('hist_light.jpg returned ' + r.status); return r.blob(); })
    .then(b => createImageBitmap(b, { imageOrientation: 'flipY', colorSpaceConversion: 'none', ...(phone && { resizeWidth: 2000, resizeHeight: 1075, resizeQuality: 'high' }) }))
    .then(im => { const t = new THREE.Texture(im); t.format = THREE.RedFormat; t.flipY = false; t.anisotropy = 4; t.onUpdate = () => { im.close(); t.onUpdate = null; }; t.needsUpdate = true; return t; }).catch(e => { console.warn(e); return null; });
  const set = await cc.makeTiles({ lightT, filesOf, base: cc.topSet.base, manP: Promise.resolve(man.fine ? { ...man, fine: { ...man.fine, levels: Math.max(man.fine.levels, DEEP) } } : man), fine: true, maxLevel: DEEP, bounds: cat.relief?.bounds, allow, paint, water: true });
  if (!set) return null;
  set.closest = () => Y < FIRSTMAP ? 50 : 0; // meters: about as near as the photo map lets you go
  // Repaint when an era or a visible overlay changes.
  // At most one repaint round per 120 ms while the dial is dragged, and always one for where it stops
  const groundState = (y0, stage) => [(eraAt(y0) || {}).id, y0 < 1940, stage, eraAt(y0) ? '' : groundAt(y0).id].join('|'); // the ground picture alone
  const state = (y0, stage = franksStage(y0)) => [y0 >= 2024 ? 'now' : groundState(y0, stage), ranchosAt(y0).length, tribesOn(y0)].join('|');
  let rt = 0, rq = false, shown = null;
  const kick = ms => {
    rt = performance.now();
    rq = false;
    // Keep queued tiles on a single year while the next dial change is throttled.
    paintYear = Y;
    shown = state(Y);
    set.refresh(ms);
  };
  // leaving History (null) keeps the last year's tiles, so coming back needs no repaint; before History is first opened the
  // tiles are drawn for the year it opens at (news.js: 1700)
  const setYear = y => { if (y === null || y === undefined) { if (Y !== -1e5) return; y = 1700; } const v = +y; if (v === Y) return; Y = v; if (state(Y) === shown) return;
    const w = 120 - (performance.now() - rt); if (w <= 0) kick(); else if (!rq) { rq = true; setTimeout(() => {
      rq = false;
      if (state(Y) !== shown) kick();
    }, w); } };
  addEventListener('cclayers', () => { if (state(Y) !== shown) kick(); }); // the Towns switch turns the tribe borders on and off, the Ranchos switch the grants; other layer switches (and news.js announcing its layers) leave the ground as it is
  // the History rewind (weather.js) has no tribe borders while it runs; at its end they fade in with the tribe names
  addEventListener('ccrwtribes', e => { if (state(Y) !== shown) kick(e.detail || 0); });
  addEventListener('ccranchos', () => { publish(); kick(); });
  shown = state(Y); setYear(window.ccHistYear); addEventListener('histyear', e => setYear(e.detail));
  // for the loading screen: one year at a time, at once (no dial throttle), and the years at which the ground changes
  set.yearNow = y => { Y = y; kick(); };
  set.stops = () => { const out = [], seen = new Set(); for (const y of [1700, grant0(), ...tractYears.map(t => t.y), ...BASE.map(l => l.y), 1940, ...BASE.map(l => Math.max(l.y, 1940))]) { const k = state(y); if (!seen.has(k)) { seen.add(k); out.push(y); } } return out; };
  // today's see-through bay water: hidden for each History frame that draws an old map (those pictures carry their own water), kept
  // over today's photo, as on every other tab, and faded with the ground between the two. Put back after the frame
  const today = o => o.isMesh && o.material && o.material.transparent && o.material.opacity < 0.5;
  const photoShare = () => { // how much of the ground on screen is today's photo, 0 to 1 (painted years are DataTextures)
    let under = 0, over = 0, gone = 0; // the fading tiles all share one opacity
    for (const { visible, material: m } of set.group.children) { if (!visible || !m.map) continue; const photo = m.map.isDataTexture || m.map.isRenderTargetTexture ? 0 : 1; if (m.transparent) { gone = m.opacity; over = photo; } else under = photo; }
    return under * (1 - gone) + over * gone; };
  // water in the creeks of the 1500s, on the ground of the years before the first map
  // each ground has its own creeks, loaded when its years are first shown
  const streams = new Map(GROUNDS.map(l => [l, createCreeks({ THREE, parent: model, camera: cc.camera, renderer: cc.renderer, url: historyURL(`hist/${l.creeks || 'creeks.bin'}`, cat), base: l.creekBase ?? -50, mask: cc.maskT, span: [W, H], curve: cc.curveK, keep: !!l.stands, changed: () => cc.kick(3) })]));
  // the cut sides of the county end at the ground of the year shown: a ground may bring its own heights along the county line (edge, in 0.1 m, one per point of the line)
  const wall = model.children.find(o => o.geometry && o.geometry.attributes.gtop), EDGE = new Map(), wall0 = wall && { y: wall.geometry.attributes.gtop.array.slice(), v: wall.geometry.attributes.uv.array.slice() };
  let sides = null; // the ground whose heights the sides have now
  const sidesOf = l => { if (!wall) return; const own = l && l.edge ? l : null;
    if (own && !EDGE.has(own)) { EDGE.set(own, null); fetch(historyURL('hist/' + own.edge, cat)).then(r => { if (!r.ok) throw Error(own.edge + ' returned ' + r.status); return r.json(); }).then(h => { EDGE.set(own, h); cc.kick(2); }).catch(e => console.warn(e)); }
    const h = own && EDGE.get(own), to = h ? own : null; if (to === sides) return; sides = to;
    const { position: P, uv, gtop } = wall.geometry.attributes, n = gtop.count / 2, perMeter = (wall0.v[1] - wall0.v[3]) / (wall0.y[0] - P.getY(1)); // how far the rock picture moves for a meter up
    for (let k = 0; k < n; k++) { const y = h ? h[k % (n - 1)] / 10 : wall0.y[2 * k]; P.setY(2 * k, y); gtop.setX(2 * k, y); gtop.setX(2 * k + 1, y); uv.setY(2 * k, wall0.v[4 * k + 1] + (y - wall0.y[2 * k]) * perMeter); }
    P.needsUpdate = uv.needsUpdate = gtop.needsUpdate = true; };
  let water = [];
  const b0 = scene.onBeforeRender, a0 = scene.onAfterRender;
  scene.onBeforeRender = function (...a) { if (b0) b0.apply(this, a);
    sidesOf(live && set.group.visible && paintYear < FIRSTMAP && photoShare() < .5 ? groundAt(paintYear) : null);
    for (const [l, creeks] of streams) { creeks.show(live && set.group.visible && paintYear < FIRSTMAP && groundAt(paintYear) === l && photoShare() < .5); if (creeks.tick()) cc.kick(2); }
    if (live) { const k = photoShare(); water = model.children.filter(o => today(o) && o.visible).map(o => [o, o.material.opacity]); for (const [o, full] of water) { o.visible = k > 0; o.material.opacity = full * k; } } };
  scene.onAfterRender = function (...a) { for (const [o, full] of water) { o.visible = true; o.material.opacity = full; } water = []; if (a0) a0.apply(this, a); };
  return set;
}
// no blank hole when History opens. Today's map stays on screen while the History tiles for this view are
// built hidden (up to 4 s, longer only while part of the view has none at all), then the ground switches over in one step
let pre = null;
const preload = async () => { const z = hs; z.setActive(true); z.group.visible = false; const t0 = performance.now();
  while (want && performance.now() - t0 < (z.whole() ? 4000 : 20000)) { window.cc.camera.updateMatrixWorld(); z.update(); if (z.ready()) break; /* shows once the whole view has History pieces (sharper ones follow); before, it also waited for the look-ahead pieces */ await new Promise(r => setTimeout(r, 4)); }
  if (want) z.group.visible = true; else z.setActive(false); };
async function set(on) { want = on; if (on && !hs) { loading = loading || build(); hs = await loading; }
  if (!window.cc || !window.cc.override) return;
  if (want && hs) { if (!pre && hs.prune) hs.prune(); pre = pre || preload(); await pre; if (want) { live = true; window.cc.override(hs); } }
  else { pre = null; live = false; window.cc.override(null); } }
// the loading screen (index.html) calls this behind the coin, with the camera at the view the intro lands on: the History tile
// set is built and its tiles for that view drawn and sent to the graphics chip before the county is shown, so the first History
// click finds them ready
window.ccHistReady = async ms => {
  if (!hs && !loading && window.cc && window.cc.topSet) loading = build().then(r => (hs = r));
  if (loading) await Promise.race([loading, new Promise(r => setTimeout(r, ms))]);
  const z = hs; if (!z || want) return !!z; z.setActive(true); z.group.visible = false;
  // Wait for tribal boundaries before painting the opening view.
  { const t2 = performance.now(); while (!window.ccTribeLines && performance.now() - t2 < 8000) await new Promise(r => setTimeout(r, 50)); }
  const ys = z.stops ? z.stops() : [1700], all = [ys[0]]; // the other years are drawn when the dial reaches them, the year before staying up until they are ready
  const t1 = performance.now(); /* one time budget for all the eras together */
  let last = null; for (let i = 0; i < all.length && performance.now() - t1 < ms; i++) { if (z.yearNow) z.yearNow(last = all[i]);
    while (performance.now() - t1 < ms) { window.cc.camera.updateMatrixWorld(); z.update(); if (window.ccLoadPrep) window.ccLoadPrep('h', (i + z.prog()) / all.length); if (!z.busy()) break; await new Promise(r => setTimeout(r, 4)); } } // hidden behind the coin, so it may run flat out
  if (z.yearNow && last !== ys[0]) z.yearNow(ys[0]); /* back to the year History opens at when the budget ran out mid-way (setting it again would repaint every tile) */
  // the opening year always finishes for this view, outside the eras' budget, and tiles still holding another era are dropped
  { const t3 = performance.now(); while (performance.now() - t3 < 10000) { window.cc.camera.updateMatrixWorld(); z.update(); if (!z.busy()) break; await new Promise(r => setTimeout(r, 4)); } }
  if (z.prune) z.prune();
  // its drawing program (the History ground's own shader, with the water) is compiled now too, behind the coin: done on the
  // first History frame instead, it held that frame up for a long moment after the click
  { const r = window.cc.renderer, g = z.group, v = g.visible, mv = g.children.map(m => m.visible); g.visible = true; for (const m of g.children) m.visible = true;
    try { r.compile(window.cc.scene, window.cc.camera); } catch (e) { } g.visible = v; g.children.forEach((m, i) => { m.visible = mv[i]; }); }
  const done = !z.busy(); if (window.ccLoadPrep) window.ccLoadPrep('h', 1); if (!want) z.setActive(false); return done; };
const sync = () => setTimeout(() => set(!!(window.ccTabs && window.ccTabs.active === 'history')), 0);
document.addEventListener('click', e => { if (e.target.closest && e.target.closest('#mode button')) sync(); }, true);
sync();
