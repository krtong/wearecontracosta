// Culture tab: festivals, parades, theater, art exhibits, Native and Indigenous displays and music on the 3D county map, each with its source.
// Data: culture.json, built by cutout/culture/build_culture.py from items.json (sourced items).
// The bar is a day dial: the past year to about eight months out. Dated events sit on it as dots; the map shows what is on around the chosen day,
// and the places that are always there (museums, theatres, venues, the Summit Museum's Native history panels).
// Registers with news.js's tab API (window.ccTabs). Scene: x = UTM10 E - centre, z = centre - N, metres at 1:1.
const css = document.createElement('style'); css.textContent = `
#culcard { position: fixed; right: 12px; top: 12px; width: 310px; max-height: calc(100% - 110px); overflow: auto; z-index: 20; display: none;
  font: 13px/1.45 system-ui, -apple-system, Segoe UI, sans-serif; color: #eef0f2; background: rgba(14,16,20,.78); backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px); border: 1px solid rgba(255,255,255,.14); border-radius: 14px; padding: 12px 15px 11px; }
#culcard.show { display: block; }
#culcard .k { font-size: 10.5px; letter-spacing: .05em; text-transform: uppercase; color: #9aa3ad; display: flex; gap: 7px; align-items: center; padding-right: 20px; }
#culcard .k i { width: 8px; height: 8px; border-radius: 50%; display: inline-block; flex: none; }
#culcard h2 { font-size: 16px; line-height: 1.3; margin: 4px 22px 5px 0; font-weight: 650; }
#culcard .m { color: #c3c9cf; font-size: 12px; margin: 0 0 6px; }
#culcard p { margin: 0 0 7px; }
#culcard a { color: #7fc8ff; text-decoration: none; font-size: 11.5px; } #culcard a:hover { text-decoration: underline; }
#culcard #cux { position: absolute; right: 8px; top: 6px; background: none; border: 0; color: #9aa3ad; font-size: 18px; padding: 0 6px; cursor: pointer; }
#cultrack { position: absolute; inset: 0; cursor: pointer; touch-action: none; user-select: none; font: 11px system-ui, -apple-system, Segoe UI, sans-serif; color: #9aa3ad; }
#cultrack .rail { position: absolute; left: 0; right: 0; top: 30px; height: 2px; background: rgba(255,255,255,.14); }
#cultrack .mt { position: absolute; top: 24px; width: 1px; height: 12px; background: rgba(255,255,255,.16); pointer-events: none; }
#cultrack .ev.past { opacity: .5; } #cultrack .ev.past.on { opacity: 1; }
#cultrack .t { position: absolute; top: 40px; transform: translateX(-50%); white-space: nowrap; pointer-events: none; }
#cultrack .ev { position: absolute; width: 7px; height: 7px; margin: -3.5px 0 0 -3.5px; border-radius: 50%; z-index: 1; }
#cultrack .ev::after { content: ''; position: absolute; inset: -5px; border-radius: 50%; }
#cultrack .ev:hover, #cultrack .ev.on { transform: scale(1.6); z-index: 2; } #cultrack .ev.on { box-shadow: 0 0 0 1.5px #fff; }
#cultrack .hd { position: absolute; top: 12px; width: 2px; height: 38px; margin-left: -1px; background: #fff; border-radius: 1px; pointer-events: none; }
#cultrack .lb { position: absolute; top: -14px; transform: translateX(-50%); font-weight: 600; color: #eef0f2; white-space: nowrap; }
#culkey { position: absolute; right: 0; top: 50%; transform: translateY(-50%); z-index: 3; }
#culkey > button { display: flex; align-items: center; gap: 6px; background: rgba(255,255,255,.06); color: #eef0f2; border: 1px solid rgba(255,255,255,.14); border-radius: 9px; padding: 5px 9px; font: 12.5px system-ui, -apple-system, Segoe UI, sans-serif; cursor: pointer; white-space: nowrap; }
#culkey .sw { width: 10px; height: 10px; border-radius: 50%; display: inline-block; flex: none; }
#culkey .sw.all { background: conic-gradient(#ff8a65, #f06292, #c792ea, #80cbc4, #e6b86a, #4fc3f7, #ffd166, #7bd88f, #ff8a65); }
#culkm { display: none; position: absolute; right: 0; bottom: calc(100% + 10px); min-width: 210px; background: rgba(14,16,20,.94); backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px); border: 1px solid rgba(255,255,255,.14); border-radius: 11px; padding: 5px; }
#culkey.open #culkm { display: block; }
#culkm button { display: flex; align-items: center; gap: 9px; width: 100%; background: none; border: 0; color: #eef0f2; font: 12.5px system-ui, -apple-system, Segoe UI, sans-serif; padding: 6px 8px; border-radius: 7px; cursor: pointer; text-align: left; }
#culkm button:hover { background: rgba(255,255,255,.07); } #culkm button.on { background: rgba(255,255,255,.13); } #culkm em { margin-left: auto; font-style: normal; color: #9aa3ad; font-size: 11px; }
@media (max-width: 700px) {
  #culcard { left: 6px; right: 6px; width: auto; top: auto; bottom: calc(52px + env(safe-area-inset-bottom)); max-height: 34%; padding: 7px 10px 6px; border-radius: 11px; font-size: 11px; line-height: 1.38; }
  #culcard .k { font-size: 8.5px; } #culcard h2 { font-size: 12px; margin: 1px 22px 1px 0; } #culcard .m { font-size: 10px; margin-bottom: 3px; } #culcard p { margin-bottom: 4px; }
  #culcard a { font-size: 9.5px; } #culcard #cux { font-size: 16px; right: 3px; top: 2px; }
  #cultrack { font-size: 8.5px; } #cultrack .rail { top: 18px; } #cultrack .t { top: 25px; } #cultrack .mt { top: 13px; height: 10px; }
  #cultrack .ev { width: 6px; height: 6px; margin: -3px 0 0 -3px; } #cultrack .ev::after { inset: -7px; } #cultrack .hd { top: 6px; height: 26px; } #cultrack .lb { top: -12px; }
  #culkey { position: fixed; right: 8px; top: calc(8px + env(safe-area-inset-top)); transform: none; } #culkey > button { font-size: 10px; padding: 4px 8px; border-radius: 7px; background: rgba(14,16,20,.78); }
  #culkm { bottom: auto; top: calc(100% + 6px); } #culkm button { font-size: 11px; padding: 5px 7px; }
}`; document.head.append(css);

const $ = s => document.querySelector(s);
const esc = t => String(t).replace(/[&<>"]/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[m]);
const meta = await fetch('lite/meta.json').then(r => r.json());
let IT = [], KINDS = [], KC = {}, KL = {}, loading = null;
const load = () => loading || (loading = fetch('culture.json').then(r => r.json()).then(d => {
  KINDS = d.kinds; for (const [k, l, c] of KINDS) { KC[k] = c; KL[k] = l; } IT = d.items; hImg.src = 'lite/height.png'; }));
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const PHONE = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 900, LW = PHONE ? .6 : 1;
const D0 = -365, D1 = 240, DAYS = D1 - D0, WIN = 30, DAYMS = 864e5;
const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const day0 = (() => { const d = new Date(); d.setHours(12, 0, 0, 0); return d; })();
const dayAt = i => new Date(day0.getTime() + i * DAYMS);
const idxOf = s => Math.round((new Date(s + 'T12:00:00') - day0) / DAYMS);
const fmtLong = s => { const d = new Date(s + 'T12:00:00'); return DOW[d.getDay()] + ', ' + MON[d.getMonth()] + ' ' + d.getDate() + (d.getFullYear() !== day0.getFullYear() ? ', ' + d.getFullYear() : ''); };

// ground height from the page's 60 m height picture (same as news.js / calendar.js)
let hgt = null; const hImg = new Image();
hImg.onload = () => { const c = document.createElement('canvas'); c.width = hImg.width; c.height = hImg.height; const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(hImg, 0, 0); hgt = g.getImageData(0, 0, c.width, c.height).data; for (const e of IT) e.p3 = null; lastKey = ''; };
const W = meta.x1 - meta.x0, H = meta.y1 - meta.y0;
const ground0 = (x, z) => { if (!hgt) return 0; const c = Math.round((x + W / 2) / meta.grid), r = Math.round((z + H / 2) / meta.grid);
  if (c < 0 || r < 0 || c >= meta.cols || r >= meta.rows) return 0; const i = (r * meta.cols + c) * 4; return Math.max(0, (hgt[i] * 256 + hgt[i + 1]) / 50 - 60); };
const ground = (x, z) => ground0(x, z) - (window.ccDrop ? window.ccDrop(x, z) : 0); // less Earth's curve, as the map draws it
const drape = f => { const o = new Float32Array(f.length * 3); f.forEach(([x, z], i) => { o[i * 3] = x; o[i * 3 + 1] = ground(x, z) + 8; o[i * 3 + 2] = z; }); return o; };
function prep(e) { if (e.p3) return; e.p3 = { rings: (e.rings || []).map(drape), lines: (e.lines || []).map(drape), y: ground(e.xz[0], e.xz[1]) + 8 }; }

// what is on: dated items on their days; weekly markets on their weekday and season; everything else always
let selDay = 0, kind = '', sel = null;
const dateIdx = e => e._di || (e._di = (e.dates || []).map(idxOf));
const onDay = (e, i) => { if (e.dates) return dateIdx(e).includes(i);
  if (e.dow) { const d = dayAt(i), m = d.getMonth() + 1; return e.dow.includes(d.getDay()) && (!e.months || (m >= e.months[0] && m <= e.months[1])); } return true; };
const shown = e => (!kind || e.kind === kind) && (!e.dates || dateIdx(e).some(i => i >= selDay && i < selDay + WIN) || e === sel);
const bright = e => !e.dates && !e.dow ? true : e.dates ? dateIdx(e).some(i => i >= selDay && i < selDay + 7) : onDay(e, selDay);

// ---- card
const card = document.createElement('div'); card.id = 'culcard'; document.body.append(card);
function whenText(e) {
  if (e.dates) { const t = e.datesText || e.dates.map(fmtLong).join(' · '); return e.when ? t + ' · ' + e.when : t; }
  return e.when || '';
}
function show() {
  const e = sel; if (!e) { card.classList.remove('show'); return; }
  const w = whenText(e), place = [e.where, e.addr && !e.addr.startsWith('ll:') && !/&/.test(e.addr) ? e.addr.replace(/, [^,]+$/, '') : null].filter(Boolean).join(', ');
  card.innerHTML = `<button id="cux" aria-label="Close">×</button><div class="k"><i style="background:${KC[e.kind]}"></i>${esc(KL[e.kind])} · ${esc(e.city)}</div><h2>${esc(e.name)}</h2>` +
    (w ? `<div class="m">${esc(w)}</div>` : '') + (place ? `<div class="m">${esc(place)}</div>` : '') +
    `<p>${esc(e.sum)}</p><a href="${esc(e.src)}" target="_blank" rel="noopener">${esc(e.srcn)}</a>`;
  card.classList.add('show'); $('#cux').onclick = () => { sel = null; show(); lastKey = ''; drawTrack(); };
}
function select(e, fly = true) { sel = e; if (e.dates && !onDay(e, selDay)) { const di = dateIdx(e), n = di.find(i => i >= 0) ?? di[0]; if (n != null) selDay = Math.max(D0, Math.min(D1 - 1, n)); } show(); lastKey = ''; drawTrack(); if (fly) flyItem(e); }

// ---- the bar: a dial of days, the past year to about eight months out
let slotEl = null, keyEl = null;
const fx = i => (i - D0 + .5) / DAYS;
function drawTrack() {
  if (!slotEl) return; let h = '<div class="rail"></div>';
  const small = PHONE || innerWidth <= 700, top = small ? 19 : 31, room = small ? 15 : 22, wpx = slotEl.clientWidth || 600, every = wpx < 330 ? 3 : wpx < 640 ? 2 : 1;
  for (let i = D0; i < D1; i++) { const d = dayAt(i); if (d.getDate() !== 1) continue; h += `<div class="mt" style="left:${fx(i) * 100}%"></div>`;
    if (d.getMonth() % every === 0) h += `<div class="t" style="left:${fx(i) * 100}%">${d.getMonth() === 0 ? d.getFullYear() : MON[d.getMonth()]}</div>`; }
  // one dot per run of dates (a show's run of nights is one dot at its opening); dots that would touch stack into lanes
  const bin = i => Math.round(fx(i) * wpx / 8), runs = [], cnt = {}, lanes = {};
  for (const e of IT) { if (!e.dates || (kind && e.kind !== kind)) continue; let prev = -1e9;
    for (const i of dateIdx(e)) { if (i < D0 || i >= D1) continue; if (i - prev > 3) { runs.push([e, i]); const b = bin(i); cnt[b] = (cnt[b] || 0) + 1; } prev = i; } }
  slotEl.innerHTML = h; const dots = [];
  // a crowded day (the Fourth of July) packs into a few columns of up to `rows` dots instead of one tall stack
  const gap = small ? 6 : 8, rows = 2 * Math.floor(room / gap) + 1;
  for (const [e, i] of runs) { const b = bin(i), n = (lanes[b] = (lanes[b] || 0) + 1) - 1, cols = Math.ceil(cnt[b] / rows), per = Math.ceil(cnt[b] / cols);
    const c = Math.floor(n / per), k = n % per, lane = k === 0 ? 0 : (k % 2 ? 1 : -1) * Math.ceil(k / 2), dx = (c - (cols - 1) / 2) * gap;
    const el = document.createElement('div'); el.className = 'ev' + (i < 0 ? ' past' : '') + (e === sel ? ' on' : ''); el.style.cssText = `left:calc(${fx(i) * 100}% + ${dx}px);top:${top + lane * gap}px;background:${KC[e.kind]}`; el.title = e.name; el._e = e; el._i = i; dots.push(el); }
  slotEl.append(...dots);
  const hd = document.createElement('div'); hd.className = 'hd'; hd.style.left = fx(selDay) * 100 + '%'; hd.innerHTML = `<div class="lb">${selDay === 0 ? 'Today' : fmtLong(iso(dayAt(selDay)))}</div>`; slotEl.append(hd);
  if (keyEl && innerWidth > 700) slotEl.append(keyEl); else if (keyEl && keyEl.parentNode !== document.body) document.body.append(keyEl);
}
function mountTrack(slot) {
  slotEl = document.createElement('div'); slotEl.id = 'cultrack'; slot.append(slotEl); mountKey();
  let drag = false; const at = e => { const r = slotEl.getBoundingClientRect(); return Math.max(D0, Math.min(D1 - 1, D0 + Math.floor((e.clientX - r.left) / r.width * DAYS))); };
  slotEl.addEventListener('pointerdown', e => { if (e.target.closest('#culkey')) return; const dot = e.target.closest('.ev');
    if (dot) { e.stopPropagation(); selDay = dot._i; select(dot._e); return; }
    drag = true; slotEl.setPointerCapture(e.pointerId); const i = at(e); if (i !== selDay) { selDay = i; if (sel && sel.dates && !onDay(sel, i)) { sel = null; show(); } lastKey = ''; drawTrack(); } });
  slotEl.addEventListener('pointermove', e => { if (!drag) return; const i = at(e); if (i !== selDay) { selDay = i; if (sel && sel.dates && !onDay(sel, i)) { sel = null; show(); } lastKey = ''; drawTrack(); } });
  slotEl.addEventListener('pointerup', () => { drag = false; });
  drawTrack();
}
// kind key: All or one kind
function mountKey() {
  keyEl = document.createElement('div'); keyEl.id = 'culkey';
  const paint = () => { const n = k => IT.filter(e => !k || e.kind === k).length, cur = KINDS.find(r => r[0] === kind);
    keyEl.innerHTML = `<button aria-haspopup="menu">${cur ? `<i class="sw" style="background:${cur[2]}"></i>${esc(cur[1])}` : '<i class="sw all"></i>Key'}</button><div id="culkm" role="menu">` +
      [['', 'All culture', null]].concat(KINDS).map(([k, l, c]) => `<button data-k="${k}" class="${k === kind ? 'on' : ''}"><i class="sw${c ? '' : ' all'}"${c ? ` style="background:${c}"` : ''}></i>${esc(l)}<em>${n(k)}</em></button>`).join('') + '</div>';
    keyEl.firstChild.onclick = e => { e.stopPropagation(); keyEl.classList.toggle('open'); };
    keyEl.querySelector('#culkm').onclick = e => { const b = e.target.closest('button'); if (!b) return; e.stopPropagation(); kind = b.dataset.k; if (sel && kind && sel.kind !== kind) { sel = null; show(); }
      keyEl.classList.remove('open'); paint(); lastKey = ''; drawTrack(); }; };
  paint(); if (innerWidth <= 700) document.body.append(keyEl);
}
addEventListener('pointerdown', e => { if (keyEl && !e.target.closest('#culkey')) keyEl.classList.remove('open'); }, true);

// ---- camera
let cc = null, anim = null;
const FOVr = () => cc.camera.fov * Math.PI / 360;
function flyTo(P, T) { const { camera, controls } = cc, p0 = camera.position.clone(), t0 = controls.target.clone(), t = performance.now();
  anim = () => { let u = Math.min(1, (performance.now() - t) / 1500); u = u < .5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2;
    camera.position.lerpVectors(p0, P, u); controls.target.lerpVectors(t0, T, u); controls.update(); if (u >= 1) anim = null; }; }
// a view from the south at a 40 degree tilt that fits the item's outline (or 1.5 km around a point) into the free part of the screen
function flyItem(e) {
  prep(e); const { THREE, camera } = cc; let x = e.xz[0], z = e.xz[1], R = 1500;
  const pts = [...e.p3.rings, ...e.p3.lines]; if (pts.length) { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const a of pts) for (let i = 0; i < a.length; i += 3) { x0 = Math.min(x0, a[i]); x1 = Math.max(x1, a[i]); z0 = Math.min(z0, a[i + 2]); z1 = Math.max(z1, a[i + 2]); }
    x = (x0 + x1) / 2; z = (z0 + z1) / 2; R = Math.max(R, Math.hypot(x1 - x0, z1 - z0) / 2); }
  const vf = FOVr(), hf = Math.atan(Math.tan(vf) * camera.aspect), phone = innerWidth < 700;
  const L = Math.max(R * 1.15 / Math.tan(Math.min(vf, hf)) * (phone ? 1.25 : 1), (cc.controls.minDistance || 1800) * 1.6), t = 40 * Math.PI / 180;
  const T = new THREE.Vector3(x, ground(x, z), z);
  if (phone) T.z += L * Math.tan(vf) * .45; else if (card.classList.contains('show')) T.x += (card.offsetWidth + 12) / 2 * (2 * L * Math.tan(vf) / innerHeight);
  flyTo(new THREE.Vector3(T.x, T.y + L * Math.sin(t), T.z + L * Math.cos(t)), T);
}

// ---- drawing: park outlines, trail lines, place dots, the chosen item's name
const cv = document.createElement('canvas'); Object.assign(cv.style, { position: 'fixed', inset: '0', width: '100%', height: '100%', pointerEvents: 'none', zIndex: 19, display: 'none' });
document.body.append(cv); const g2 = cv.getContext('2d');
let active = false, lastKey = '', pc = null, hits = [], dots = [];
function draw() {
  const dpr = Math.min(devicePixelRatio, PHONE ? 3 : 2), w = innerWidth, h = innerHeight, cw = Math.round(w * dpr), ch = Math.round(h * dpr);
  if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; lastKey = ''; }
  const { camera } = cc, key = (sel && sel.id) + kind + selDay + camera.matrixWorld.elements.join() + camera.projectionMatrix.elements[0] + w + h + !!hgt;
  if (key === lastKey) return; lastKey = key;
  g2.setTransform(dpr, 0, 0, dpr, 0, 0); g2.clearRect(0, 0, w, h); hits = []; dots = [];
  if (camera.position.y < ground(controlsTarget().x, controlsTarget().z)) return;
  pc = pc || camera.clone(); pc.copy(camera); pc.far = 1e7; pc.updateProjectionMatrix(); pc.updateMatrixWorld();
  const m = new cc.THREE.Matrix4().multiplyMatrices(pc.projectionMatrix, pc.matrixWorldInverse).elements;
  const proj = (x, y, z, out) => { const cw_ = m[3] * x + m[7] * y + m[11] * z + m[15]; if (cw_ <= 0) return false;
    out[0] = ((m[0] * x + m[4] * y + m[8] * z + m[12]) / cw_ + 1) / 2 * w; out[1] = (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / cw_) / 2 * h; return true; };
  const q = [0, 0];
  const trace = (a, path, close) => { let pen = false, cut = false; for (let i = 0; i < a.length; i += 3) { if (!proj(a[i], a[i + 1], a[i + 2], q)) { pen = false; cut = true; continue; }
    pen ? path.lineTo(q[0], q[1]) : path.moveTo(q[0], q[1]); pen = true; } if (close && !cut) path.closePath(); };
  const list = IT.filter(shown); g2.lineJoin = g2.lineCap = 'round';
  // outlines and trails first, the chosen one last
  for (const e of [...list.filter(e => e !== sel), ...(sel && list.includes(sel) ? [sel] : [])]) { if (!e.rings && !e.lines) continue; prep(e); const on = e === sel, col = KC[e.kind];
    if (e.rings) { const path = new Path2D(); for (const r of e.p3.rings) trace(r, path, true); hits.push([path, e, 'a']);
      g2.fillStyle = col + (on ? '40' : sel ? '10' : '1c'); g2.fill(path, 'evenodd'); g2.strokeStyle = on ? '#fff' : col + (sel ? '70' : 'c0'); g2.lineWidth = LW * (on ? 2.4 : 1.2); g2.stroke(path); }
    if (e.lines) { const path = new Path2D(); for (const l of e.p3.lines) trace(l, path, false); hits.push([path, e, 'l']);
      if (on) { g2.strokeStyle = 'rgba(0,0,0,.55)'; g2.lineWidth = LW * 6; g2.stroke(path); }
      g2.strokeStyle = on ? '#fff' : col + (sel ? '80' : 'e0'); g2.lineWidth = LW * (on ? 3 : 2); g2.setLineDash(on ? [] : [LW * 5, LW * 3]); g2.stroke(path); g2.setLineDash([]); } }
  // place dots (outlined places have their dot too, so every item can be tapped)
  const r0 = PHONE ? 2.4 : 4;
  for (const e of list) { prep(e); if (!proj(e.xz[0], e.p3.y, e.xz[1], q) || q[0] < -20 || q[0] > w + 20 || q[1] < -20 || q[1] > h + 20) continue; dots.push([q[0], q[1], e]);
    const on = e === sel, r = on ? r0 * 1.7 : r0, a = bright(e) ? 1 : .38;
    g2.globalAlpha = sel && !on ? a * .55 : a; g2.beginPath(); g2.arc(q[0], q[1], r + (PHONE ? 1 : 1.4), 0, 7); g2.fillStyle = 'rgba(8,10,14,.85)'; g2.fill();
    g2.beginPath(); g2.arc(q[0], q[1], r, 0, 7); g2.fillStyle = KC[e.kind]; g2.fill(); if (on) { g2.lineWidth = 1.5; g2.strokeStyle = '#fff'; g2.stroke(); } g2.globalAlpha = 1; }
  if (sel) { const d = dots.find(x => x[2] === sel); if (d) { g2.font = (PHONE ? '600 10px' : '600 12px') + ' system-ui, -apple-system, Segoe UI, sans-serif'; g2.textAlign = 'center';
    let tx = Math.max(60, Math.min(w - 60, d[0])), ty = Math.max(16, d[1] - r0 * 2 - 6);
    g2.lineWidth = 3; g2.strokeStyle = 'rgba(0,0,0,.7)'; g2.strokeText(sel.name, tx, ty); g2.fillStyle = '#fff'; g2.fillText(sel.name, tx, ty); } }
}
const controlsTarget = () => cc.controls.target;

// taps on the map: nearest dot, else inside a park outline, else near a trail line
let down = null;
addEventListener('pointerdown', e => { down = active && e.target.tagName === 'CANVAS' && e.target !== cv ? [e.clientX, e.clientY, performance.now()] : null; }, true);
addEventListener('pointerup', e => { if (!down || !active) return; const [x, y, t] = down; down = null;
  if (Math.hypot(e.clientX - x, e.clientY - y) > 7 || performance.now() - t > 500) return;
  let best = null, bd = PHONE ? 16 : 12; for (const [dx, dy, it] of dots) { const d = Math.hypot(dx - e.clientX, dy - e.clientY); if (d < bd) { bd = d; best = it; } }
  if (!best) { const dpr = cv.width / innerWidth; g2.setTransform(dpr, 0, 0, dpr, 0, 0); g2.lineWidth = PHONE ? 18 : 12;
    for (const [path, it, k] of hits) if (k === 'l' && g2.isPointInStroke(path, e.clientX, e.clientY)) { best = it; break; }
    if (!best) { let bestA = null; for (const [path, it, k] of hits) if (k === 'a' && g2.isPointInPath(path, e.clientX, e.clientY, 'evenodd')) bestA = it; best = bestA; } } // last drawn = smallest on top is usually the inner one
  if (best) select(best); else if (sel) { sel = null; show(); lastKey = ''; drawTrack(); } }, true);

(function loop() { requestAnimationFrame(loop); if (!cc) { cc = window.cc || null; return; } if (!active) return;
  if (anim) anim(); cc.camera.updateMatrixWorld(); draw(); })();

const tab = { id: 'culture', label: 'Culture',
  async enter(slot) { active = true; cv.style.display = ''; lastKey = ''; await load(); if (!active) return; mountTrack(slot); show(); },
  leave() { active = false; cv.style.display = 'none'; card.classList.remove('show'); if (keyEl) keyEl.remove(); keyEl = null; slotEl = null; anim = null; } };
if (window.ccTabs) window.ccTabs.add(tab); else addEventListener('cctabs-ready', () => window.ccTabs.add(tab), { once: true });
addEventListener('resize', () => { drawTrack(); lastKey = ''; });
// deep links: /#c=<id> opens a Culture item
async function fromHash() { const m = location.hash.match(/^#c=([\w-]+)/); if (!m) return; const b = document.querySelector('#mode button[data-tab="culture"]'); if (!b) return;
  if (!active) b.click(); await load(); const e = IT.find(e => e.id === m[1]); if (e) { kind = ''; select(e); } }
addEventListener('hashchange', fromHash); setTimeout(fromHash, 0);
