// Civil boundary lines that stay on the map in every tab and change with time (Kevin 2026-12-08).
// City and town limits and Census-designated places as the Census mapped them (1990, 2000, then every year 2010-2025),
// each city's name from its incorporation date, and the precinct map of the latest election (2002-2026).
// In History the lines follow the dial (window.ccHistYear, 'histyear' event from news.js); in other tabs they show today.
// Data: bounds/places.json, bounds/precincts.json + bounds/prec_<date>.json, built by cutout/bounds/build_bounds.py. Needs window.cc.
// Map names appearing (Kevin 2026-12-14): the name's own dark outline (the darker area around the letters) shows first. It starts as a
// thin full-width horizontal line through the middle of the name that fades in, then opens up and down into the outline, fading in (Kevin 16:17Z); once it is all there the word fades in.
// Used for the town names here and the tribe names in news.js (drawTribes). Only a clip and one thin line per name, so light on phones.
window.ccLabelIn = window.ccLabelIn || (() => {
  const G = {}, grp = n => G[n] || (G[n] = { m: new Map(), seen: new Set(), busy: false, hold: 0, now: 0 });
  const ease = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t), LINE = 300, RISE = 420, GAP = 60, FADE = 380;
  return {
    begin(n) { const g = grp(n); g.seen.clear(); g.busy = false; g.now = performance.now(); },
    // one name: centre cx, baseline y, width bw, font size fs; outline() draws the dark outline, word() the letters; a = the name's own opacity
    show(n, c, key, cx, y, bw, fs, outline, word, a = 1) { const g = grp(n); g.seen.add(key); let t0 = g.m.get(key); if (t0 === undefined) { t0 = Math.max(g.now, g.hold); g.m.set(key, t0); }
      const t = g.now - t0; if (t < LINE + RISE + GAP + FADE) g.busy = true; if (t < 0) return;
      const u = ease(t / LINE), k = ease((t - LINE) / RISE), f = ease((t - LINE - RISE - GAP) / FADE), x0 = cx - bw / 2 - 3, ym = y - fs * .36, hh = (fs * 1.32 + 4) / 2 * k;
      c.save(); c.globalAlpha = a;
      if (k >= 1) outline(); else { if (k > 0) { c.save(); c.globalAlpha = a * k; c.beginPath(); c.rect(x0 - 4, ym - hh, bw + 14, 2 * hh); c.clip(); outline(); c.restore(); } // opens up and down from the middle, fading in
        c.globalAlpha = a * u * (1 - k) * .65; c.fillStyle = '#000'; c.fillRect(x0, ym - .7, bw + 6, 1.4); } // the line through the middle of the name, fading in, then giving way to the outline
      if (f > 0) { c.globalAlpha = a * f; word(); }
      c.restore(); },
    end(n) { const g = grp(n); for (const k of g.m.keys()) if (!g.seen.has(k)) g.m.delete(k); return g.busy; },
    reset(n, delay = 0) { const g = grp(n); g.m.clear(); g.hold = performance.now() + delay; } // every name appears afresh, not before the delay
  };
})();
const meta = await fetch('lite/meta.json').then(r => r.json());
const PHONE = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 900, LW = PHONE ? .6 : 1;
const F = 'system-ui, -apple-system, Segoe UI, sans-serif';
let PL = null, SETS = [], cc = null, pc = null, lastKey = '', hgt = null;
const prec = new Map(); // date -> {l: [[x,z,...]], p3} once loaded
const [pd, sd] = await Promise.all([fetch('bounds/places.json').then(r => r.json()), fetch('bounds/precincts.json').then(r => r.json())]);
PL = pd.places; SETS = sd.sets.sort((a, b) => a.d < b.d ? -1 : 1);
const hImg = new Image();
hImg.onload = () => { const c = document.createElement('canvas'); c.width = hImg.width; c.height = hImg.height; const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(hImg, 0, 0); hgt = g.getImageData(0, 0, c.width, c.height).data; for (const p of PL) for (const v of p.v) v.p3 = null; for (const s of prec.values()) if (s) s.p3 = null; lastKey = ''; };
hImg.src = 'lite/height.png';
const W = meta.x1 - meta.x0, H = meta.y1 - meta.y0;
const ground0 = (x, z) => { if (!hgt) return 0; const c = Math.round((x + W / 2) / meta.grid), r = Math.round((z + H / 2) / meta.grid);
  if (c < 0 || r < 0 || c >= meta.cols || r >= meta.rows) return 0; const i = (r * meta.cols + c) * 4; return Math.max(0, (hgt[i] * 256 + hgt[i + 1]) / 50 - 60); };
const ground = (x, z) => ground0(x, z) - (window.ccDrop ? window.ccDrop(x, z) : 0); // less Earth's curve, as the map draws it
const drape = f => { const o = new Float32Array(f.length / 2 * 3); for (let i = 0, j = 0; i < f.length; i += 2, j += 3) { o[j] = f[i]; o[j + 1] = ground(f[i], f[i + 1]) + 6; o[j + 2] = f[i + 1]; } return o; };

const cv = document.createElement('canvas'); cv.id = 'bounds'; Object.assign(cv.style, { position: 'fixed', inset: '0', width: '100%', height: '100%', pointerEvents: 'none', zIndex: 18 });
document.body.append(cv); const g2 = cv.getContext('2d');

// the year shown: the History dial, else today
const NOW = (() => { const t = new Date(); return t.getFullYear() + (t.getMonth() + t.getDate() / 31) / 12; })();
const rwY = () => typeof window.ccRwYear === 'number'; // History rewind (weather.js): no town lines or names while it runs
const year = () => { const y = window.ccHistYear; return typeof y === 'number' && isFinite(y) ? y : NOW; };
const dy = s => { const [y, m, d] = s.split('-').map(Number); return y + (m - 1 + (d - 1) / 31) / 12; };
const version = (p, Y) => { if (p.end && Y >= p.end) return null; let v = null; for (const k of p.v) if (k.y <= Y) v = k; return v; };
function precSet(Y) { let s = null; for (const x of SETS) if (dy(x.d) <= Y) s = x; if (!s) return null;
  if (!prec.has(s.d)) { prec.set(s.d, null); fetch('bounds/' + s.f).then(r => r.json()).then(j => { prec.set(s.d, { l: j.l, p3: null }); lastKey = ''; }); }
  return prec.get(s.d); }

function draw() {
  const dpr = Math.min(devicePixelRatio, PHONE ? 3 : 2), w = innerWidth, h = innerHeight, cw = Math.round(w * dpr), ch = Math.round(h * dpr);
  if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; lastKey = ''; }
  const { camera, THREE } = cc, Y = year(), tab = window.ccTabs ? window.ccTabs.active : '';
  const ps = PL.map(p => [p, version(p, Y)]), pr = null; // precinct lines only in the Calendar tab (Kevin: the map was too busy)
  const state = ps.map(([p, v]) => v ? v.y : (p.inc && dy(p.inc) <= Y ? 'i' : '-')).join() + '|' + (pr ? pr.l.length : 0);
  const key = state + camera.matrixWorld.elements.join() + camera.projectionMatrix.elements[0] + w + h + !!hgt + tab + window.ccLabels + !!window.ccWxBare + JSON.stringify(window.ccLayers || 0) + window.ccPinSig + window.ccTempSig + rwY();
  if (key === lastKey) return; lastKey = key;
  g2.setTransform(dpr, 0, 0, dpr, 0, 0); g2.clearRect(0, 0, w, h);
  pc = pc || camera.clone(); pc.copy(camera); pc.far = 1e7; pc.updateProjectionMatrix(); pc.updateMatrixWorld();
  const m = new THREE.Matrix4().multiplyMatrices(pc.projectionMatrix, pc.matrixWorldInverse).elements, q = [0, 0];
  const proj = (x, y, z) => { const cw_ = m[3] * x + m[7] * y + m[11] * z + m[15]; if (cw_ <= 0) return false;
    q[0] = ((m[0] * x + m[4] * y + m[8] * z + m[12]) / cw_ + 1) / 2 * w; q[1] = (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / cw_) / 2 * h; return true; };
  const trace = (arr, path, close) => { let pen = false, cut = false; for (let i = 0; i < arr.length; i += 3) { if (!proj(arr[i], arr[i + 1], arr[i + 2])) { pen = false; cut = true; continue; }
    pen ? path.lineTo(q[0], q[1]) : path.moveTo(q[0], q[1]); pen = true; } if (close && !cut) path.closePath(); };
  g2.lineJoin = g2.lineCap = 'round';
  // town lines by camera tilt (Kevin 2026-12-10): full straight down, fading out by 30 degrees from vertical; names stay
  const e = camera.matrixWorld.elements, tilt = Math.acos(Math.min(1, Math.max(-1, e[9] / Math.hypot(e[8], e[9], e[10])))) * 180 / Math.PI, la = Math.max(0, 1 - tilt / 30);
  { // lines switch at once when the dial reaches the next dated version (no animation)
    if (pr && pr.l) { pr.p3 = pr.p3 || pr.l.map(drape); const path = new Path2D(); for (const l of pr.p3) trace(l, path, false);
      g2.strokeStyle = 'rgba(255,255,255,.2)'; g2.lineWidth = LW * .7; g2.stroke(path); }
    const labels = [];
    for (const [p, v] of ps) {
      if (!v) { if (p.inc && dy(p.inc) <= Y && p.p && proj(p.p[0], ground(p.p[0], p.p[1]) + 6, p.p[1])) labels.push([q[0], q[1], p, true]); continue; } // incorporated, limits not yet mapped: name only
      const path = new Path2D(); if (v.l) { v.p3 = v.p3 || v.l.map(drape); for (const l of v.p3) trace(l, path, false); } else { v.p3 = v.p3 || v.r.map(poly => poly.map(drape)); for (const poly of v.p3) for (const r of poly) trace(r, path, true); } // v.l = open lines as printed on a dated map
      const city = p.k === 'city';
      if (rwY()) continue; // History rewind: no town lines or names (Kevin 2026-12-13: only the map picture dissolves)
      if ((!window.ccLayers || window.ccLayers.towns !== false) && !window.ccWxBare && la > 0) { /* ccWxBare: Weather's Labels button is off */ // town boundaries on/off (Layers menu in news.js)
      g2.globalAlpha = la; g2.setLineDash(city ? [] : [4, 4]); g2.strokeStyle = 'rgba(0,0,0,.4)'; g2.lineWidth = LW * (city ? 3.2 : 2.2); g2.stroke(path);
      g2.strokeStyle = city ? 'rgba(255,236,190,.9)' : 'rgba(255,255,255,.55)'; g2.lineWidth = LW * (city ? 1.4 : .9); g2.stroke(path); g2.setLineDash([]); g2.globalAlpha = 1; }
      if (proj(p.c[0], ground(p.c[0], p.c[1]) + 6, p.c[1])) labels.push([q[0], q[1], p, false]);
    }
    // names: cities first, skip any that would overlap one already placed
    const boxes = [...(window.ccPinBoxes || [])], nb = boxes.length; labels.sort((a, b) => (a[2].k === 'city' ? 0 : 1) - (b[2].k === 'city' ? 0 : 1));
    const LI = window.ccLabelIn; LI.begin('towns');
    if (window.ccLabels !== false && !rwY()) for (let [x, y, p, early] of labels) { // map labels on/off (Key menu in news.js)
      if (x < 0 || x > w || y < 0 || y > h) continue; const city = p.k === 'city', fs = (city ? 11 : 9.5) * (PHONE ? .78 : 1);
      g2.font = (city ? '600 ' : 'italic 500 ') + fs + 'px ' + F; const tp = window.ccTownTemp && window.ccTownTemp(p.n), R = tp ? Math.round(fs * .95 + 2) : 0, tw = g2.measureText(p.n).width, b = [x - tw / 2 - 2, Math.min(y - fs, y - fs * .35 - R), x + tw / 2 + 2 + (tp ? 2 * R + 4 : 0), Math.max(y + 3, y - fs * .35 + R)]; // Weather tab: a °F circle right of the name
      const hit = d => boxes.some(o => b[0] < o[2] && b[2] > o[0] && b[1] + d < o[3] && b[3] + d > o[1]), lab = d => boxes.slice(nb).some(o => b[0] < o[2] && b[2] > o[0] && b[1] + d < o[3] && b[3] + d > o[1]), dy = [0, -(fs + 10), fs + 10].find(d => !hit(d) && !(d && lab(d))); // a pin on the town's spot: the name moves just above or below it (Kevin 2026-12-10)
      if (dy === undefined || lab(0)) continue; b[1] += dy; b[3] += dy; boxes.push(b); y += dy;
      g2.textAlign = 'center'; const fx = x, fy = y, fd = dy;
      LI.show('towns', g2, p.n, x + (tp ? R + 2 : 0), y, tw + (tp ? 2 * R + 4 : 0), fs, () => { g2.lineWidth = 3; g2.strokeStyle = 'rgba(0,0,0,.65)'; g2.strokeText(p.n, fx, fy); }, () => {
        g2.fillStyle = city ? (early ? 'rgba(255,236,190,.85)' : '#ffecbe') : 'rgba(255,255,255,.75)'; g2.fillText(p.n, fx, fy);
        if (tp) { const cx2 = fx + tw / 2 + 4 + R, cy2 = fy - fs * .35; g2.beginPath(); g2.arc(cx2, cy2, R, 0, 7); g2.fillStyle = tp.col; g2.fill(); g2.lineWidth = 1.2; g2.strokeStyle = 'rgba(0,0,0,.55)'; g2.stroke();
          g2.font = '700 ' + Math.round(R * .95) + 'px ' + F; g2.textBaseline = 'middle'; g2.fillStyle = '#111'; g2.fillText(tp.f + '°', cx2 + R * .06, cy2 + .5); g2.textBaseline = 'alphabetic'; }
        if (early && !fd) { g2.beginPath(); g2.arc(fx, fy + 5, 2.2 * LW + .6, 0, 7); g2.fillStyle = '#ffecbe'; g2.fill(); } });
    }
    if (LI.end('towns')) lastKey = ''; // a name still appearing: draw again next frame
    window.ccTownBoxes = boxes.slice(nb); // drawRegions keeps rancho names off the town names
  }
}
addEventListener('histyear', () => { lastKey = ''; });
addEventListener('ccrwtribes', e => { if (e.detail) { window.ccLabelIn.reset('towns', 500); lastKey = ''; } }); // after the History rewind the names appear once the map has faded back in
(function loop() { requestAnimationFrame(loop); if (!cc) { cc = window.cc || null; return; } if (document.body.classList.contains('intro')) return; /* hidden during the intro fly-in */ cc.camera.updateMatrixWorld(); draw(); })();
