// Calendar tab (Kevin 2026-12-06): dated events on the 3D model: election days with polling places and precinct lines, and (2026-12-10)
// city/town council and Board of Supervisors meetings, one event per date, pinned at each body's hall, each linked to its own agenda.
// Data: calendar.json, built by cutout/vote/build_calendar.py from Contra Costa County Elections data. Registers with news.js's tab API (window.ccTabs).
// Needs window.cc = {camera, controls, THREE, scene} from index.html. Scene: x = UTM10 E - 589000, z = 4196500 - N, metres at 1:1.
const css = document.createElement('style'); css.textContent = `
#calcard { position: fixed; right: 12px; top: 12px; width: 300px; max-height: calc(100% - 110px); overflow: auto; z-index: 20; display: none;
  font: 13px/1.45 system-ui, -apple-system, Segoe UI, sans-serif; color: #eef0f2; background: rgba(14,16,20,.78); backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px); border: 1px solid rgba(255,255,255,.14); border-radius: 14px; padding: 12px 15px 11px; }
#calcard.show { display: block; }
#calcard .k { font-size: 10.5px; letter-spacing: .05em; text-transform: uppercase; color: #9aa3ad; }
#calcard h2 { font-size: 16px; line-height: 1.3; margin: 4px 22px 4px 0; font-weight: 650; }
#calcard .m { color: #c3c9cf; font-size: 12px; margin: 0 0 6px; }
#calcard a { color: #7fc8ff; text-decoration: none; font-size: 11.5px; margin-right: 10px; } #calcard a:hover { text-decoration: underline; }
#calcard button { background: none; border: 1px solid rgba(255,255,255,.14); color: #eef0f2; border-radius: 8px; padding: 2px 9px; cursor: pointer; font: inherit; font-size: 11.5px; margin-top: 4px; }
#calcard #cx { position: absolute; right: 8px; top: 6px; border: 0; color: #9aa3ad; font-size: 18px; padding: 0 6px; margin: 0; }
#caltrack { position: absolute; inset: 0; cursor: pointer; touch-action: none; user-select: none; font: 11px system-ui, -apple-system, Segoe UI, sans-serif; color: #9aa3ad; }
#caltrack .rail { position: absolute; left: 0; right: 0; top: 30px; height: 2px; background: rgba(255,255,255,.14); }
#caltrack .t { position: absolute; top: 40px; transform: translateX(-50%); white-space: nowrap; }
#caltrack .ev { position: absolute; top: 31px; width: 10px; height: 10px; margin: -5px 0 0 -5px; border-radius: 50%; background: #7fc8ff; border: 2px solid #0b0d10; box-shadow: 0 0 0 1px rgba(255,255,255,.55); }
#caltrack .ev.on { transform: scale(1.4); box-shadow: 0 0 0 2px #fff; z-index: 2; }
#caltrack .ev.mt { width: 7px; height: 7px; margin: -3.5px 0 0 -3.5px; border-width: 1.5px; background: #f2a93b; }
#calcard .mt { margin: 7px 0 0; padding-top: 6px; border-top: 1px solid rgba(255,255,255,.1); } #calcard .mt b { font-weight: 600; } #calcard .mt b.pl { cursor: pointer; }
#calcard .mt div { color: #c3c9cf; font-size: 12px; margin: 1px 0 0; } #calcard .nav { display: flex; justify-content: space-between; margin-top: 9px; } #calcard .nav button { margin: 0; }
#caltrack .hd { position: absolute; top: 12px; width: 2px; height: 38px; margin-left: -1px; background: #fff; pointer-events: none; }
#caltrack .lb { position: absolute; top: -2px; transform: translateX(-50%); font-weight: 600; color: #eef0f2; white-space: nowrap; }
@media (max-width: 700px) {
  #calcard { left: 6px; right: 6px; width: auto; top: auto; bottom: calc(52px + env(safe-area-inset-bottom)); max-height: 30%; padding: 7px 10px 6px; border-radius: 11px; font-size: 11px; line-height: 1.38; }
  #calcard .k { font-size: 8.5px; } #calcard h2 { font-size: 12px; margin: 1px 22px 1px 0; } #calcard .m { font-size: 10px; margin-bottom: 3px; }
  #calcard a, #calcard button { font-size: 9.5px; } #calcard .mt div { font-size: 10px; } #calcard .mt { margin-top: 4px; padding-top: 4px; } #calcard #cx { font-size: 16px; right: 3px; top: 2px; }
  #caltrack { font-size: 8.5px; } #caltrack .rail { top: 18px; } #caltrack .t { top: 25px; }
  #caltrack .ev { top: 19px; width: 8px; height: 8px; margin: -4px 0 0 -4px; border-width: 1.5px; } #caltrack .hd { top: 6px; height: 26px; } #caltrack .lb { top: -4px; }
}`; document.head.append(css);

const $ = s => document.querySelector(s);
const meta = await fetch('lite/meta.json').then(r => r.json());
// calendar.json (0.8 MB) and the height picture load only when the tab is first opened
let EV = [], loading = null;
const load = () => loading || (loading = fetch('calendar.json').then(r => r.json()).then(d => { EV = d.events.sort((a, b) => a.date < b.date ? -1 : 1); hImg.src = 'lite/height.png'; }));
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const fmtD = s => { const d = new Date(s + 'T12:00:00'); return DOW[d.getDay()] + ', ' + MON[d.getMonth()] + ' ' + d.getDate() + ', ' + d.getFullYear(); };
const fmtS = s => { const d = new Date(s + 'T12:00:00'); return MON[d.getMonth()] + ' ' + d.getDate(); };
const PHONE = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 900, LW = PHONE ? .6 : 1;
const PAL = ['#4fc3f7', '#ffb74d', '#81c784', '#f06292', '#ba68c8', '#fff176', '#4db6ac', '#e57373'];

// ground height from the page's 60 m height picture (same as news.js)
let hgt = null; const hImg = new Image();
hImg.onload = () => { const c = document.createElement('canvas'); c.width = hImg.width; c.height = hImg.height; const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(hImg, 0, 0); hgt = g.getImageData(0, 0, c.width, c.height).data; for (const e of EV) e.p3 = null; lastKey = ''; };
const W = meta.x1 - meta.x0, H = meta.y1 - meta.y0;
const ground = (x, z) => { if (!hgt) return 0; const c = Math.round((x + W / 2) / meta.grid), r = Math.round((z + H / 2) / meta.grid);
  if (c < 0 || r < 0 || c >= meta.cols || r >= meta.rows) return 0; const i = (r * meta.cols + c) * 4; return Math.max(0, (hgt[i] * 256 + hgt[i + 1]) / 50 - 60); };
const drape = f => { const o = new Float32Array(f.length / 2 * 3); for (let i = 0, j = 0; i < f.length; i += 2, j += 3) { o[j] = f[i]; o[j + 1] = ground(f[i], f[i + 1]) + 8; o[j + 2] = f[i + 1]; } return o; };
function prep(e) { if (e.p3) return; e.p3 = { lines: e.lines.map(drape), areas: e.places.map(p => (p.area || []).map(poly => poly.map(drape))) };
  for (const p of e.places) p.y = ground(p.xz[0], p.xz[1]) + 8; }

// ---- UI: card + overlay canvas
const card = document.createElement('div'); card.id = 'calcard'; document.body.append(card);
const cv = document.createElement('canvas'); Object.assign(cv.style, { position: 'fixed', inset: '0', width: '100%', height: '100%', pointerEvents: 'none', zIndex: 19, display: 'none' });
document.body.append(cv); const g2 = cv.getContext('2d');
let active = false, ev = null, place = null, lastKey = '', cc = null, pc = null, paths = [], dots = [], anim = null;

const E = s => String(s).replace(/[&<>"]/g, c => '&#' + c.charCodeAt(0) + ';');
const navH = () => `<div class="nav"><button id="cp" aria-label="Previous date">‹ Prev</button><button id="cn" aria-label="Next date">Next ›</button></div>`;
const meetH = p => `<div class="mt"><b class="pl" data-n="${E(p.n)}">${E(p.n)}</b>` + p.m.map(m => `<div>${E(m.o)}${m.t ? ' · ' + m.t : ''} <a href="${E(m.u)}" target="_blank" rel="noopener">${m.l}</a></div>`).join('') + '</div>';
function wire() { const c = $('#cp'), n = $('#cn'); if (c) c.onclick = () => step(-1); if (n) n.onclick = () => step(1);
  for (const b of card.querySelectorAll('b.pl')) b.onclick = () => { place = ev.places.find(p => p.n === b.dataset.n); show(); lastKey = ''; flyPlace(place); }; }
function show() {
  if (!ev) return; const d = ev; card.classList.add('show');
  if (d.kind === 'meetings') {
    if (place) { card.innerHTML = `<button id="cx" aria-label="Close">×</button><div class="k">Public meeting · ${fmtD(d.date)}</div><h2>${E(place.n)}</h2><div class="m">${E(place.h)} · ${E(place.a)}</div>` + meetH(place).replace(/<b[^>]*>.*?<\/b>/, '') + `<button id="cb">‹ All meetings ${fmtS(d.date)}</button>` + navH();
      $('#cb').onclick = () => { place = null; show(); lastKey = ''; flyHome(); }; }
    else card.innerHTML = `<button id="cx" aria-label="Close">×</button><div class="k">Public meetings</div><h2>${fmtD(d.date)}</h2>` + d.places.map(meetH).join('') + navH();
    wire(); $('#cx').onclick = () => { card.classList.remove('show'); place = null; lastKey = ''; }; return;
  }
  if (place) { const p = place;
    card.innerHTML = `<button id="cx" aria-label="Close">×</button><div class="k">Polling place · ${fmtS(d.date)}</div><h2>${p.n}</h2><div class="m">${p.a}</div>` +
      (p.pc ? `<div class="m">${p.pc} precinct${p.pc > 1 ? 's' : ''} · ${p.reg.toLocaleString()} active registered voters</div>` : '') +
      `<div class="m">Polls ${d.hours}</div><button id="cb">‹ ${d.title}</button>`;
    $('#cb').onclick = () => { place = null; show(); lastKey = ''; flyHome(); };
  } else {
    card.innerHTML = `<button id="cx" aria-label="Close">×</button><div class="k">Election day</div><h2>${d.title}</h2><div class="m">${fmtD(d.date)} · polls ${d.hours}</div>` +
      `<div class="m">${d.places.length} polling places · ${d.np} precincts</div><a href="${d.src}" target="_blank" rel="noopener">Contra Costa County Elections</a><a href="${d.src2}" target="_blank" rel="noopener">Precinct map</a>` + navH();
  }
  wire();
  $('#cx').onclick = () => { card.classList.remove('show'); place = null; lastKey = ''; };
}
function selectEvent(d) { ev = d; place = null; prep(d); show(); lastKey = ''; drawTrack(); }
// previous/next date: card buttons and the arrow keys (crosses into the next or previous year)
function step(k) { const i = EV.indexOf(ev), d = EV[i + k]; if (!d) return; selectEvent(d); flyHome(); }
addEventListener('keydown', e => { if (!active || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return; e.preventDefault(); step(e.key === 'ArrowLeft' ? -1 : 1); });
const today = () => { const t = new Date(); return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0'); };
const upcoming = () => EV.find(d => d.date >= today()) || EV[EV.length - 1];

// ---- the bar: one year of months with the events on it
let slotEl = null; const year = () => +(ev || EV[EV.length - 1] || { date: String(new Date().getFullYear()) }).date.slice(0, 4);
const fx = s => { const d = new Date(s + 'T12:00:00'), y = year(); return (d - new Date(y, 0, 1)) / (new Date(y + 1, 0, 1) - new Date(y, 0, 1)); };
function drawTrack() {
  if (!slotEl) return; const y = year(), narrow = slotEl.clientWidth < 330;
  let h = '<div class="rail"></div>';
  for (let m = 0; m < 12; m++) if (!narrow || m % 2 === 0) h += `<div class="t" style="left:${(new Date(y, m, 16) - new Date(y, 0, 1)) / (new Date(y + 1, 0, 1) - new Date(y, 0, 1)) * 100}%">${m === 0 ? MON[m] + ' ’' + String(y).slice(2) : MON[m]}</div>`;
  for (const d of EV.filter(d => +d.date.slice(0, 4) === y)) h += `<div class="ev${d.kind === 'meetings' ? ' mt' : ''}${d === ev ? ' on' : ''}" style="left:${fx(d.date) * 100}%"></div>`;
  if (ev) h += `<div class="hd" style="left:${fx(ev.date) * 100}%"><div class="lb">${fmtS(ev.date)}</div></div>`;
  slotEl.innerHTML = h;
}
function mountTrack(slot) {
  slotEl = document.createElement('div'); slotEl.id = 'caltrack'; slot.append(slotEl);
  const pick = e => { const r = slotEl.getBoundingClientRect(), f = (e.clientX - r.left) / r.width, list = EV.filter(d => +d.date.slice(0, 4) === year());
    const d = list.reduce((b, d) => Math.abs(fx(d.date) - f) < Math.abs(fx(b.date) - f) ? d : b, list[0]); if (d !== ev) { selectEvent(d); flyHome(); } else if (!card.classList.contains('show')) show(); };
  slotEl.addEventListener('pointerdown', pick); drawTrack();
}

// ---- camera
const FOVr = () => cc.camera.fov * Math.PI / 360;
function flyTo(P, T) { const { camera, controls } = cc, p0 = camera.position.clone(), t0 = controls.target.clone(), t = performance.now();
  anim = () => { let u = Math.min(1, (performance.now() - t) / 1500); u = u < .5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2;
    camera.position.lerpVectors(p0, P, u); controls.target.lerpVectors(t0, T, u); controls.update(); if (u >= 1) anim = null; }; }
// a view from the south (Kevin's favourite direction) at a 40 degree tilt that fits a circle of radius R around (x,z) into the free part of the screen
function frame(x, z, R) {
  const { THREE, camera } = cc, vf = FOVr(), hf = Math.atan(Math.tan(vf) * camera.aspect), phone = innerWidth < 700;
  const L = Math.max(R * 1.15 / Math.tan(Math.min(vf, hf)) * (phone ? 1.25 : 1), (cc.controls.minDistance || 1800) * 1.6), t = 40 * Math.PI / 180;
  const T = new THREE.Vector3(x, ground(x, z), z);
  if (phone) T.z += L * Math.tan(vf) * .45; // the bottom sheet covers the lower part: put the spot higher on screen
  else if (card.classList.contains('show')) T.x += (card.offsetWidth + 12) / 2 * (2 * L * Math.tan(vf) / innerHeight); // desktop: centre it left of the card
  return [new THREE.Vector3(T.x, T.y + L * Math.sin(t), T.z + L * Math.cos(t)), T];
}
// whole set of polling places: fit their box; on a portrait phone look from the west so the long east-west county runs up the screen
function flyHome() { if (!cc || !ev) return; const { THREE, camera } = cc, xs = ev.places.map(p => p.xz[0]), zs = ev.places.map(p => p.xz[1]);
  const x = (Math.min(...xs) + Math.max(...xs)) / 2, z = (Math.min(...zs) + Math.max(...zs)) / 2, ew = Math.max(9000, Math.max(...xs) - Math.min(...xs)), ns = Math.max(6000, Math.max(...zs) - Math.min(...zs));
  const tall = camera.aspect < .8, t = (tall ? 50 : 40) * Math.PI / 180, vf = FOVr(), hf = Math.atan(Math.tan(vf) * camera.aspect), phone = innerWidth < 700;
  const across = tall ? ns : ew, deep = tall ? ew : ns, freeW = phone ? 1 : 1 - (card.offsetWidth + 24) / innerWidth, freeH = phone ? 1 - (card.offsetHeight + 60) / innerHeight : 1 - 100 / innerHeight;
  const L = Math.max(across / 2 / Math.tan(hf) / freeW, deep / 2 * Math.sin(t) / Math.tan(vf) / freeH) * 1.08 + deep / 2 * Math.cos(t);
  const u = tall ? new THREE.Vector3(-1, 0, 0) : new THREE.Vector3(0, 0, 1), T = new THREE.Vector3(x, 0, z);
  const right = new THREE.Vector3(-u.z, 0, u.x), toward = u.clone(), mpp = 2 * L * Math.tan(vf) / innerHeight;
  if (phone) T.addScaledVector(toward, (card.offsetHeight + 50) / 2 * mpp / Math.sin(t)); else T.addScaledVector(right, (card.offsetWidth + 12) / 2 * mpp);
  flyTo(new THREE.Vector3(T.x + u.x * L * Math.cos(t), T.y + L * Math.sin(t), T.z + u.z * L * Math.cos(t)), T); }
function flyPlace(p) { let R = 1500; const ar = ev.p3.areas[ev.places.indexOf(p)];
  if (ar && ar.length) { let m = 0; for (const poly of ar) for (const r of poly) for (let i = 0; i < r.length; i += 3) m = Math.max(m, Math.hypot(r[i] - p.xz[0], r[i + 2] - p.xz[1])); R = Math.max(R, m * 1.05); }
  flyTo(...frame(p.xz[0], p.xz[1], R)); }

// ---- drawing: precinct lines, polling place areas (where the county assigns precincts to places), polling places
function draw() {
  const dpr = Math.min(devicePixelRatio, PHONE ? 3 : 2), w = innerWidth, h = innerHeight, cw = Math.round(w * dpr), ch = Math.round(h * dpr);
  if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; lastKey = ''; }
  const { camera } = cc, key = (ev && ev.id) + (place && place.n) + camera.matrixWorld.elements.join() + camera.projectionMatrix.elements[0] + w + h + !!hgt;
  if (key === lastKey) return; lastKey = key;
  g2.setTransform(dpr, 0, 0, dpr, 0, 0); g2.clearRect(0, 0, w, h); paths = []; dots = [];
  if (!ev) return; prep(ev);
  pc = pc || camera.clone(); pc.copy(camera); pc.far = 1e7; pc.updateProjectionMatrix(); pc.updateMatrixWorld();
  const m = new cc.THREE.Matrix4().multiplyMatrices(pc.projectionMatrix, pc.matrixWorldInverse).elements;
  const proj = (x, y, z, out) => { const cw_ = m[3] * x + m[7] * y + m[11] * z + m[15]; if (cw_ <= 0) return false;
    out[0] = ((m[0] * x + m[4] * y + m[8] * z + m[12]) / cw_ + 1) / 2 * w; out[1] = (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / cw_) / 2 * h; return true; };
  const q = [0, 0];
  const trace = (a, path, close) => { let pen = false, cut = false; for (let i = 0; i < a.length; i += 3) { if (!proj(a[i], a[i + 1], a[i + 2], q)) { pen = false; cut = true; continue; }
    pen ? path.lineTo(q[0], q[1]) : path.moveTo(q[0], q[1]); pen = true; } if (close && !cut) path.closePath(); };
  // polling place areas (June 2 2026: the county's precinct-to-polling-place assignments)
  ev.places.forEach((p, i) => { const ar = ev.p3.areas[i]; if (!ar.length) return; const path = new Path2D(); for (const poly of ar) for (const r of poly) trace(r, path, true);
    paths.push([path, p]); g2.fillStyle = PAL[p.c % PAL.length] + (place === p ? '55' : place ? '14' : '2c'); g2.fill(path, 'evenodd'); });
  // precinct lines
  const pl = new Path2D(); for (const l of ev.p3.lines) trace(l, pl, false);
  g2.lineJoin = g2.lineCap = 'round'; g2.strokeStyle = ev.places.some(p => p.area) ? 'rgba(255,255,255,.28)' : 'rgba(255,255,255,.5)'; g2.lineWidth = LW * .8; g2.stroke(pl);
  // area outlines
  for (const [path, p] of paths) { if (p === place) continue; g2.strokeStyle = 'rgba(0,0,0,.35)'; g2.lineWidth = LW * 3; g2.stroke(path); g2.strokeStyle = PAL[p.c % PAL.length] + 'e0'; g2.lineWidth = LW * 1.5; g2.stroke(path); }
  const sp = paths.find(x => x[1] === place); if (sp) { g2.strokeStyle = 'rgba(0,0,0,.5)'; g2.lineWidth = LW * 5; g2.stroke(sp[0]); g2.strokeStyle = '#fff'; g2.lineWidth = LW * 2.6; g2.stroke(sp[0]); }
  // polling places
  const r0 = ev.kind === 'meetings' ? (PHONE ? 3.5 : 5) : PHONE ? 2 : 3.6;
  for (const p of ev.places) { if (!proj(p.xz[0], p.y, p.xz[1], q) || q[0] < -20 || q[0] > w + 20 || q[1] < -20 || q[1] > h + 20) continue; dots.push([q[0], q[1], p]);
    const r = p === place ? r0 * 1.8 : r0; g2.beginPath(); g2.arc(q[0], q[1], r + (PHONE ? 1 : 1.4), 0, 7); g2.fillStyle = 'rgba(8,10,14,.85)'; g2.fill();
    g2.beginPath(); g2.arc(q[0], q[1], r, 0, 7); g2.fillStyle = p.area ? PAL[p.c % PAL.length] : p.m ? '#f2a93b' : '#fff'; g2.fill(); if (p.area || p.m) { g2.lineWidth = 1; g2.strokeStyle = '#fff'; g2.stroke(); }
    if (p.m && p !== place && p.n === 'Board of Supervisors') { /* cities already carry their name from bounds.js */ g2.font = (PHONE ? '600 9px' : '600 11px') + ' system-ui, -apple-system, Segoe UI, sans-serif'; g2.textAlign = 'center'; g2.lineWidth = 3; g2.strokeStyle = 'rgba(0,0,0,.7)'; g2.strokeText(p.n, q[0], q[1] - r - 6); g2.fillStyle = '#fff'; g2.fillText(p.n, q[0], q[1] - r - 6); } }
  if (place) { const d = dots.find(x => x[2] === place); if (d) { g2.font = (PHONE ? '600 10px' : '600 12px') + ' system-ui, -apple-system, Segoe UI, sans-serif'; g2.textAlign = 'center';
    g2.lineWidth = 3; g2.strokeStyle = 'rgba(0,0,0,.7)'; g2.strokeText(place.n, d[0], d[1] - r0 * 2 - 6); g2.fillStyle = '#fff'; g2.fillText(place.n, d[0], d[1] - r0 * 2 - 6); } }
}
// taps on the map: a polling place dot, or (June) anywhere in its area
let down = null;
addEventListener('pointerdown', e => { down = active && e.target.tagName === 'CANVAS' && e.target !== cv ? [e.clientX, e.clientY, performance.now()] : null; }, true);
addEventListener('pointerup', e => { if (!down || !active || !ev) return; const [x, y, t] = down; down = null;
  if (Math.hypot(e.clientX - x, e.clientY - y) > 7 || performance.now() - t > 500) return;
  let best = null, bd = PHONE ? 16 : 12; for (const [dx, dy, p] of dots) { const d = Math.hypot(dx - e.clientX, dy - e.clientY); if (d < bd) { bd = d; best = p; } }
  if (!best) { const dpr = cv.width / innerWidth; g2.setTransform(dpr, 0, 0, dpr, 0, 0); for (const [path, p] of paths) if (g2.isPointInPath(path, e.clientX, e.clientY, 'evenodd')) { best = p; break; } }
  if (best) { place = best; show(); lastKey = ''; flyPlace(best); } }, true);

(function loop() { requestAnimationFrame(loop); if (!cc) { cc = window.cc || null; return; } if (!active) return;
  if (anim) anim(); cc.camera.updateMatrixWorld(); draw(); })();

const tab = { id: 'calendar', label: 'Calendar',
  async enter(slot) { active = true; cv.style.display = ''; lastKey = ''; await load(); if (!active) return; mountTrack(slot); selectEvent(ev || upcoming()); flyHome(); },
  leave() { active = false; cv.style.display = 'none'; card.classList.remove('show'); slotEl = null; anim = null; } };
if (window.ccTabs) window.ccTabs.add(tab); else addEventListener('cctabs-ready', () => window.ccTabs.add(tab), { once: true });
addEventListener('resize', () => { drawTrack(); lastKey = ''; });
import('./bounds.js');
