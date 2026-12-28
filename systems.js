import { ground } from './terrain.js';
import { make3d } from './sys3d.js';
// Systems tab: how the county runs, one system at a time (water, power, fire, police). Nothing is fetched until a system is
// picked in the menu, and its data is let go when another one is picked or the tab is left.
// Each system is one file, sys/<id>.json:
// { label, kinds: [{ id, label, one: singular, color, draw: 'dot'|'line'|'area', dash, w, off: 1 = starts turned off, alt: 'x' = only one kind of 'x' shows at a time }], shares: [share], feats: [feat] }
// share = { title, rows: [[label, percent, colour]], src, srcn }
// feat = { k: kind id, n: name, m: facts line, s: sentence, src, srcn, links: [[label, url]], shares: [share],
//   p: [x, z] | l: [line, ...] | a: [ring, ...] (even-odd, so inner rings are holes),
//   c: own colour, r: dot radius, g: short text in the dot, shape: 'flame'|'shield'|'sun'|'wind'|'bolt'|'battery'|'drop',
//   lab: 1 = named from any distance, lp: [x, z] label place, flow: 1 = dashes move from first point to last,
//   t: label on the map when it is not the name, exit: 'in'|'out'|'both' (xp: [x, z], xt: text) = arrow where it crosses the county edge,
//   id / on: a facility lights up with the area whose id is its `on`; grp: 'x' or ['x', 'y'] = lights up together }
// Scene: x = UTM10 E - centre, z = centre - N, metres at 1:1.
const SYS = [['water', 'Water'], ['power', 'Power'], ['fire', 'Fire'], ['police', 'Police'], ['schools', 'Schools'], ['traffic', 'Traffic'], ['income', 'Income'], ['waterquality', 'Water quality'], ['cost', 'Cost of living']];
// Systems built in 3D: open(id, g) puts them on the map and returns { labels, pick, select, key } (see safety.js). Their stations become feats with no dot.
const IN3D = { power: () => import('./power3d.js'), water: () => import('./water.js'), fire: () => import('./safety.js'), police: () => import('./safety.js') };
// Systems that change by year: load() returns what sys/<id>.json would hold, plus years: [label, ...] and setYear(i), which rewrites its feats
// for that year (hide: 1 = not there that year; series: [{ title, pts: [[label, value or null], ...], at: i }] = a small chart on the card).
const BYYEAR = { schools: () => import('./schools.js'), traffic: () => import('./traffic.js'), income: () => import('./income.js'), waterquality: () => import('./water_quality.js'), cost: () => import('./cost.js') };
const css = document.createElement('style'); css.textContent = `
#syscard { position: fixed; right: 12px; top: 12px; width: 310px; box-sizing: border-box; max-height: calc(100% - 24px); overflow: auto; z-index: 20; display: none;
  font: 13px/1.45 system-ui, -apple-system, Segoe UI, sans-serif; color: #eef0f2; background: rgba(14,16,20,.78); backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px); border: 1px solid rgba(255,255,255,.14); border-radius: 14px; padding: 12px 15px 11px; }
#syscard.show { display: block; }
#syscard .k { font-size: 10.5px; letter-spacing: .05em; text-transform: uppercase; color: #9aa3ad; display: flex; gap: 7px; align-items: center; padding-right: 20px; }
#syscard .k i { width: 8px; height: 8px; border-radius: 50%; flex: none; }
#syscard h2 { font-size: 16px; line-height: 1.3; margin: 4px 22px 5px 0; font-weight: 650; }
#syscard .m { color: #c3c9cf; font-size: 12px; margin: 0 0 6px; } #syscard p { margin: 0 0 7px; }
#syscard a { color: #7fc8ff; text-decoration: none; font-size: 11.5px; margin-right: 12px; } #syscard a:hover { text-decoration: underline; }
#syscard .x { position: absolute; right: 8px; top: 6px; background: none; border: 0; color: #9aa3ad; font-size: 18px; padding: 0 6px; cursor: pointer; }
#syscard .sh { margin: 0 0 12px; } #syscard .sh:last-child { margin-bottom: 2px; } #syscard .sh b { display: block; font-weight: 600; margin: 0 22px 5px 0; }
#syscard .bar { display: flex; gap: 2px; height: 10px; border-radius: 4px; overflow: hidden; margin-bottom: 5px; } #syscard .bar i { flex: none; min-width: 1px; }
#syscard .rw { display: flex; gap: 7px; align-items: center; font-size: 12px; line-height: 1.55; } #syscard .rw i { width: 8px; height: 8px; border-radius: 2px; flex: none; } #syscard .rw em { margin-left: auto; font-style: normal; font-variant-numeric: tabular-nums; }
body.ccsys #bar { display: none; } @media (min-width: 701px) { #syscard.all { left: 12px; top: auto; bottom: 12px; width: auto; padding-right: 40px; } #syscard.all.show { display: flex; gap: 34px; } #syscard.all .sh { flex: 1; max-width: 400px; margin: 0; } }
#syskey { position: fixed; left: 14px; top: calc(40px + env(safe-area-inset-top)); z-index: 19; box-sizing: border-box; max-height: calc(100% - 52px); overflow: auto; padding: 18px 8px 6px; font: 12.5px 'Public Sans', system-ui, -apple-system, Segoe UI, sans-serif; background: rgba(16,14,11,.86); border: 1.5px solid #b8924e; border-radius: 11px; box-shadow: 0 0 0 1px rgba(60,40,14,.8); } /* tucked behind the seal's lower rim, in the menu's frame */
#syskey .kr[hidden] { display: none; } #syskey .kr { color: #eef0f2; display: flex; align-items: center; gap: 9px; padding: 2.5px 5px; white-space: nowrap; } #syskey button { display: flex; align-items: center; gap: 9px; width: 100%; background: none; border: 0; color: #eef0f2; font: inherit; padding: 6px 8px; border-radius: 7px; cursor: pointer; text-align: left; }
#syskey button:hover { background: rgba(255,255,255,.07); } #syskey button[aria-checked=false] { opacity: .4; } #syskey em { margin-left: auto; font-style: normal; color: #9aa3ad; font-size: 11px; }
#syskey i { flex: none; width: 14px; height: 10px; border-radius: 50%; } #syskey i.kdot { width: 10px; margin: 0 2px; } #syskey i.kline { width: 20px; height: 4px; border-radius: 2px; } #syskey i.karea { border-radius: 3px; opacity: .75; }
#syscard svg { display: block; width: 100%; height: 54px; margin: 2px 0 1px; } #syscard .ax { display: flex; justify-content: space-between; font-size: 10.5px; color: #9aa3ad; margin-bottom: 6px; }
#sysyear { position: fixed; left: 50%; bottom: calc(14px + env(safe-area-inset-bottom)); transform: translateX(-50%); z-index: 19; display: flex; align-items: center; gap: 10px; width: min(520px, calc(100% - 40px)); box-sizing: border-box; padding: 7px 14px; color: #eef0f2; font: 600 13px 'Public Sans', system-ui, -apple-system, Segoe UI, sans-serif; background: rgba(16,14,11,.86); border: 1.5px solid #b8924e; border-radius: 11px; }
#sysyear input { flex: 1; min-width: 0; accent-color: #f2b65a; } #sysyear output { min-width: 58px; text-align: right; font-variant-numeric: tabular-nums; }
@media (max-width: 700px) {
  #sysyear { bottom: calc(6px + env(safe-area-inset-bottom)); width: calc(100% - 12px); } body.sysyears #syscard { bottom: calc(54px + env(safe-area-inset-bottom)); }
  #syscard { left: 6px; right: 6px; width: auto; top: auto; bottom: calc(6px + env(safe-area-inset-bottom)); max-height: 34%; padding: 8px 11px 7px; border-radius: 11px; font-size: 12.5px; line-height: 1.38; }
  #syscard h2 { font-size: 15px; margin: 1px 24px 2px 0; }
  #syskey { left: 9px; top: calc(30px + env(safe-area-inset-top)); font-size: 11px; padding: 13px 5px 4px; } #syskey .kr { padding: 2.5px 4px; gap: 7px; }
}`; document.head.append(css);

const $ = s => document.querySelector(s), F = 'system-ui, -apple-system, Segoe UI, sans-serif';
const esc = t => String(t).replace(/[&<>"]/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[m]);
const url = u => /^https?:\/\//.test(u || '') ? esc(u) : '#';
const PHONE = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 900, LW = PHONE ? .7 : 1;
const STILL = matchMedia('(prefers-reduced-motion: reduce)').matches;
let cc = null, active = false, cur = null, D = null, sel = null, off = new Set(), wants = 0;

// ---- data: heights are added once, with points at most 250 m apart so long spans follow the ground
const flat = l => typeof l[0] === 'number' ? l : l.flat();
function drape(l0) { const l = flat(l0), o = []; for (let i = 0; i < l.length; i += 2) { const x = l[i], z = l[i + 1];
    if (i) { const px = l[i - 2], pz = l[i - 1], n = Math.ceil(Math.hypot(x - px, z - pz) / 250); for (let k = 1; k < n; k++) { const a = px + (x - px) * k / n, b = pz + (z - pz) * k / n; o.push(a, ground(a, b) + 8, b); } }
    o.push(x, ground(x, z) + 8, z); } return new Float32Array(o); }
const grps = f => f.grp == null ? [] : [].concat(f.grp);
function prep(d) { d.K = {}; for (const k of d.kinds) d.K[k.id] = k;
  for (const f of d.feats) { const k = d.K[f.k]; f.col = f.c || k.color; if (f.l) f.l = f.l.map(drape); if (f.a) f.a = f.a.map(drape);
    if (f.p) f.y = ground(f.p[0], f.p[1]) + 8; }
  const o = { area: 0, line: 1, dot: 2 }; d.feats.sort((a, b) => o[d.K[a.k].draw] - o[d.K[b.k].draw]); d.flow = !STILL && d.feats.some(f => f.flow); return d; }
let G = null, L3 = null; // the 3D system on show
const drop3 = () => { if (G) G.dispose(); G = L3 = null; };
async function open3(id) { const g = G = make3d(cc), l = await (await IN3D[id]()).open(id, g); if (G !== g) return null; L3 = l;
  const Q = l.kinds, K = { id: 'st', label: SYS.find(s => s[0] === id)[1], one: id === 'fire' ? 'Fire station' : 'Police station', color: id === 'fire' ? '#d8402f' : '#2f6fd8', draw: 'dot', ...l.kind };
  return { kinds: [], rows: l.key, K: Q || { st: K }, feats: l.labels.map(({ at, t, f }) => ({ ...f, k: Q ? f.k : 'st', grp: null, id: null, sid: f.id, t, p: [at[0], at[2]], y: at[1], col: Q ? Q[f.k].color : K.color, bare: 1, lab: 1, f3: f })) }; }
// ---- the year bar, for systems that have years
let yb = null; const dropYear = () => { if (yb) yb.remove(); yb = null; document.body.classList.remove('sysyears'); };
function yearBar(i) { yb = document.createElement('div'); yb.id = 'sysyear'; yb.innerHTML = `<input type="range" min="0" max="${D.years.length - 1}" value="${i}" aria-label="Year"><output></output>`; document.body.append(yb); document.body.classList.add('sysyears');
  const inp = yb.firstChild, set = () => { D.setYear(+inp.value); yb.lastChild.textContent = D.years[inp.value]; inp.setAttribute('aria-valuetext', D.years[inp.value]); if (sel && sel.hide) sel = null; paintKey(); show(); lastKey = ''; }; inp.oninput = set; set(); }
async function choose(id) { if (cur === id) return; drop3(); dropYear(); cur = id; D = null; sel = null; off.clear(); const w = ++wants; paintKey(); show(); lastKey = ''; clear();
  try { if (IN3D[id]) { const d = await open3(id); if (!d || w !== wants || !active) return; D = d; paintKey(); show(); lastKey = ''; return; }
    const get = async () => { const r = await fetch('sys/' + id + '.json'); if (!r.ok) throw Error('sys/' + id + '.json returned ' + r.status); return r.json(); };
    const d = prep(BYYEAR[id] ? await (await BYYEAR[id]()).load() : await get()); if (w !== wants || !active) return; D = d; for (const k of d.kinds) if (k.off) off.add(k.id); if (d.years) yearBar(d.years.length - 1); } catch (e) { console.error(e); if (w === wants) { cur = null; drop3(); } }
  paintKey(); show(); lastKey = ''; }

// ---- which features light up with the chosen one
const lit = f => { if (!sel || f === sel) return true; if (sel.id && f.on === sel.id) return true; if (sel.on && f.id === sel.on) return true; const g = grps(sel); return g.length > 0 && grps(f).some(x => g.includes(x)); };
const alone = () => !sel || !(sel.id || sel.on || sel.grp); // nothing goes with it: the rest dims only a little

// ---- card
const card = document.createElement('div'); card.id = 'syscard'; document.body.append(card);
const shareH = s => `<div class="sh"><b>${esc(s.title)}</b><div class="bar">${s.rows.map(r => `<i style="width:${+r[1]}%;background:${esc(r[2])}"></i>`).join('')}</div>${s.rows.map(r => `<div class="rw"><i style="background:${esc(r[2])}"></i>${esc(r[0])}<em>${esc(r[1])}%</em></div>`).join('')}${s.src ? `<a href="${url(s.src)}" target="_blank" rel="noopener">${esc(s.srcn || 'Source')}</a>` : ''}</div>`;
// one bar per year; a year with no figure is left empty, and the year shown is lit
const chartH = s => { const n = s.pts.length, top = Math.max(...s.pts.map(p => p[1] || 0)) || 1; return `<div class="sh"><b>${esc(s.title)}</b><svg viewBox="0 0 ${n * 6} 54" preserveAspectRatio="none" role="img" aria-label="${esc(s.title)}">${s.pts.map(([l, v], i) => v == null ? '' : `<rect x="${i * 6}" y="${54 - v / top * 54}" width="5" height="${v / top * 54}" fill="${i === s.at ? '#fff' : '#7fa8c4'}"><title>${esc(l)}: ${v.toLocaleString('en-US')}</title></rect>`).join('')}</svg><div class="ax"><span>${esc(s.pts[0][0])}</span><span>Most: ${top.toLocaleString('en-US')}</span><span>${esc(s.pts[n - 1][0])}</span></div></div>`; };
let shut = false; // the system's own card (its shares) was closed
function show() {
  const f = sel; if (!D || (!f && (shut || !(D.shares || []).length))) { card.classList.remove('show'); return; }
  card.innerHTML = '<button class="x" aria-label="Close">×</button>' + (f ? `<div class="k"><i style="background:${esc(f.col)}"></i>${esc(D.K[f.k].one || D.K[f.k].label)}</div><h2>${esc(f.n)}</h2>${f.m ? `<div class="m">${esc(f.m)}</div>` : ''}${f.s ? `<p>${esc(f.s)}</p>` : ''}${(f.series || []).map(chartH).join('')}${(f.shares || []).map(shareH).join('')}` +
    (f.src ? `<a href="${url(f.src)}" target="_blank" rel="noopener">${esc(f.srcn || 'Source')}</a>` : '') + (f.links || []).map(([l, u]) => `<a href="${url(u)}" target="_blank" rel="noopener">${esc(l)}</a>`).join('') : D.shares.map(shareH).join(''));
  card.scrollTop = 0; card.classList.toggle('all', !f); card.classList.add('show'); card.firstChild.onclick = () => { if (sel) pick(null); else { shut = true; show(); } };
}
const pick = f => { sel = f; if (L3) { L3.select(f ? f.f3 : null); cc.kick(3); } show(); lastKey = ''; };

// ---- the colour key under the seal, always open; a kind that can be turned off is a button
let key = null;
function paintKey() {
  if (key) key.remove(); key = null; if (!D) return;
  key = document.createElement('div'); key.id = 'syskey';
  key.innerHTML = D.kinds.map(k => `<button role="menuitemcheckbox" aria-checked="${!off.has(k.id)}" data-k="${esc(k.id)}"><i class="k${k.draw}" style="background:${esc(k.color)}"></i>${esc(k.label)}<em>${k.draw === 'line' ? '' : D.feats.filter(f => f.k === k.id && !f.hide).length}</em></button>`).join('') + (D.rows || []).map(([l, c, when]) => `<div class="kr"${when ? ' hidden' : ''}><i class="kline" style="background:${esc(c)}"></i>${esc(l)}</div>`).join('');
  key.onclick = e => { const b = e.target.closest('button'); if (!b) return; const k = b.dataset.k; const on = off.has(k), alt = D.K[k].alt; if (on) { if (alt) for (const j of D.kinds) if (j.alt === alt) off.add(j.id); off.delete(k); } else off.add(k); for (const c of key.querySelectorAll('[data-k]')) c.setAttribute('aria-checked', !off.has(c.dataset.k)); if (sel && off.has(sel.k)) { sel = null; show(); } lastKey = ''; };
  document.body.append(key); seeKey();
}
// a row that names something only counts while that is on screen: rows give a test, asked with what the view holds
let keyT = 0;
function seeKey() {
  if (!key || !D?.rows?.some(r => r[2])) return; const { camera, THREE } = cc, v = new THREE.Vector3(), tints = G ? G.tints() : new Set();
  const seen = (x, z, far) => { v.set(x, ground(x, z) || 0, z); if (v.distanceTo(camera.position) > far) return false; v.project(camera); return v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1; };
  const s = { tints, near: (k, far = 1e9) => D.feats.some(f => f.k === k && seen(f.p[0], f.p[1], far)), sees: at => at.some(p => seen(p[0], p[1], 1e9)) };
  key.querySelectorAll('.kr').forEach((e, i) => { const w = D.rows[i][2]; if (w) e.hidden = !w(s); });
}

// ---- drawing. Paths are worked out when the view changes; moving dashes only stroke the kept paths again, 15 times a second
const newCanvas = () => { const c = document.createElement('canvas'); Object.assign(c.style, { position: 'fixed', inset: '0', width: '100%', height: '100%', pointerEvents: 'none', zIndex: 17, display: 'none' }); document.body.append(c); return c; };
let cv = null, g2 = null, lastKey = '', lastT = 0, items = [], dots = [], labs = [], pc = null;
const clear = () => { items = []; dots = []; labs = []; if (g2) { g2.setTransform(1, 0, 0, 1, 0, 0); g2.clearRect(0, 0, cv.width, cv.height); } };
const q = [0, 0];
function layout(w, h) {
  const { camera, THREE } = cc; pc = pc || camera.clone(); pc.copy(camera); pc.far = 1e7; pc.updateProjectionMatrix(); pc.updateMatrixWorld();
  const m = new THREE.Matrix4().multiplyMatrices(pc.projectionMatrix, pc.matrixWorldInverse).elements;
  const proj = (x, y, z) => { const c = m[3] * x + m[7] * y + m[11] * z + m[15]; if (c <= 0) return false; q[0] = ((m[0] * x + m[4] * y + m[8] * z + m[12]) / c + 1) / 2 * w; q[1] = (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / c) / 2 * h; return true; };
  items = []; dots = []; labs = []; if (camera.position.y < ground(cc.controls.target.x, cc.controls.target.z)) return; // looking up from under the ground
  const trace = (a, path, close, B) => { let pen = false, cut = false, lx = 0, ly = 0; const n = a.length;
    for (let i = 0; i < n; i += 3) { if (!proj(a[i], a[i + 1], a[i + 2])) { pen = false; cut = true; continue; } const [x, y] = q;
      if (x < B[0]) B[0] = x; if (y < B[1]) B[1] = y; if (x > B[2]) B[2] = x; if (y > B[3]) B[3] = y;
      if (pen && i < n - 3 && Math.abs(x - lx) + Math.abs(y - ly) < 1.5) continue; pen ? path.lineTo(x, y) : path.moveTo(x, y); pen = true; lx = x; ly = y; } if (close && !cut) path.closePath(); };
  for (const f of D.feats) { if (off.has(f.k) || f.hide) continue;
    if (f.p) { if (!proj(f.p[0], f.y, f.p[1]) || q[0] < -20 || q[0] > w + 20 || q[1] < -20 || q[1] > h + 20) continue; dots.push([q[0], q[1], f]); }
    else { const path = new Path2D(), B = [1e9, 1e9, -1e9, -1e9]; for (const a of f.a || f.l) trace(a, path, !!f.a, B); if (B[2] < 0 || B[3] < 0 || B[0] > w || B[1] > h) continue; items.push([path, f, B]);
      if (f.a && f.lp && proj(f.lp[0], ground(f.lp[0], f.lp[1]) + 8, f.lp[1])) labs.push([q[0], q[1], f.t || f.n, f, B[2] - B[0] > 90 ? 1 : 0]); }
    if (f.exit) { const e = f.xp || f.p || (() => { const L = f.l[f.l.length - 1]; return [L[L.length - 3], L[L.length - 1]]; })();
      if (proj(e[0], ground(e[0], e[1]) + 8, e[1])) { const x = q[0], y = q[1]; if (x > -10 && x < w + 10 && y > -10 && y < h + 10 && proj(0, 0, 0)) { let dx = x - q[0], dy = y - q[1]; const L = Math.hypot(dx, dy) || 1; labs.push([x, y, f.xt || f.n, f, 3, dx / L, dy / L]); } } } }
}
const R0 = PHONE ? 4 : 4.5, rOf = f => (f.r || (f.g ? 8 : R0)) * (PHONE ? .85 : 1);
const SHAPES = { flame: 'M0-5C1-2 4-1 4 2A4 4 0 0 1-4 2C-4 0-2-1-2-3-1-2 0-3 0-5Z', shield: 'M0-5L4-3.5V0C4 3 2 4.5 0 5.5-2 4.5-4 3-4 0V-3.5Z', drop: 'M0-5C2-2 4 0 4 2A4 4 0 0 1-4 2C-4 0-2-2 0-5Z', bolt: 'M1-6L-4 1H-.5L-1 6 4-1H.5Z', battery: 'M-5-3H4V-1H5.5V1H4V3H-5Z',
  wind: 'M-.6 0L-.6 6H.6L.6 0ZM0-1L-1-6.5 1-6.5ZM.8.2L5.6 2.2 4.6 4ZM-.8.2L-5.6 2.2-4.6 4Z', sun: 'M-2.8 0A2.8 2.8 0 1 1 2.8 0 2.8 2.8 0 1 1-2.8 0ZM-.6-6H.6V-4H-.6ZM-.6 4H.6V6H-.6ZM-6-.6H-4V.6H-6ZM4-.6H6V.6H4ZM-4.7-3.9L-3.9-4.7-2.5-3.3-3.3-2.5ZM4.7 3.9L3.9 4.7 2.5 3.3 3.3 2.5ZM-4.7 3.9L-3.9 4.7-2.5 3.3-3.3 2.5ZM4.7-3.9L3.9-4.7 2.5-3.3 3.3-2.5Z' }, SP = {};
function paint(w, h, dpr, t) {
  g2.setTransform(dpr, 0, 0, dpr, 0, 0); g2.clearRect(0, 0, w, h); g2.lineJoin = g2.lineCap = 'round'; const dim = alone() ? .55 : .16;
  for (const [path, f] of items) { const k = D.K[f.k], on = lit(f), a = on ? 1 : dim;
    if (f.a) { g2.globalAlpha = a * (f === sel ? .42 : f.o || .24); g2.fillStyle = f.col; g2.fill(path, 'evenodd'); g2.globalAlpha = a; g2.lineWidth = LW * (f === sel ? 2.6 : 1.1); g2.strokeStyle = f === sel ? '#fff' : f.col; g2.stroke(path); continue; }
    const W = LW * (f.w || k.w || 2) * (f === sel ? 1.6 : 1); g2.globalAlpha = a * .6; g2.strokeStyle = '#05070a'; g2.lineWidth = W + 2 * LW; if (!(f.dash ?? k.dash)) g2.stroke(path);
    g2.globalAlpha = a; g2.strokeStyle = f === sel ? '#fff' : f.col; g2.lineWidth = W; g2.setLineDash((f.dash ?? k.dash) ? [W * 3, W * 2.6] : []); if (f.flow && (f.dash ?? k.dash)) g2.lineDashOffset = -t * 14 % (W * 5.6); g2.stroke(path);
    if (f.flow && !(f.dash ?? k.dash) && !STILL) { g2.globalAlpha = a * .85; g2.strokeStyle = '#fff'; g2.lineWidth = Math.max(1, W * .45); g2.setLineDash([3, 19]); g2.lineDashOffset = -t * 22 % 22; g2.stroke(path); }
    g2.setLineDash([]); g2.lineDashOffset = 0; }
  for (const [x, y, f] of dots) { if (f.bare) continue; const on = lit(f), r = rOf(f) * (f === sel ? 1.35 : 1); g2.globalAlpha = on ? 1 : dim;
    g2.beginPath(); g2.arc(x, y, r + 1.3, 0, 7); g2.fillStyle = 'rgba(6,8,12,.9)'; g2.fill(); g2.beginPath(); g2.arc(x, y, r, 0, 7); g2.fillStyle = f.col; g2.fill(); if (f === sel) { g2.lineWidth = 2; g2.strokeStyle = '#fff'; g2.stroke(); }
    if (f.g) { g2.font = `700 ${Math.round(r * (String(f.g).length > 2 ? .85 : 1.1))}px ${F}`; g2.textAlign = 'center'; g2.textBaseline = 'middle'; g2.fillStyle = '#0b0d11'; g2.fillText(f.g, x, y + .5); g2.textBaseline = 'alphabetic'; }
    else if (SHAPES[f.shape] && r >= 6) { const s = r / 8; g2.translate(x, y); g2.scale(s, s); g2.fillStyle = '#0b0d11'; g2.fill(SP[f.shape] || (SP[f.shape] = new Path2D(SHAPES[f.shape]))); g2.setTransform(dpr, 0, 0, dpr, 0, 0); } }
  g2.globalAlpha = 1; for (const p of placed) { const a = lit(p.f) ? 1 : dim; g2.globalAlpha = a;
    if (p.d) { const [dx, dy] = p.d, arrow = (at, s) => { const X = p.x + dx * at, Y = p.y + dy * at; g2.beginPath(); g2.moveTo(X + dx * s * 8, Y + dy * s * 8); g2.lineTo(X - dx * s * 5 - dy * 6, Y - dy * s * 5 + dx * 6); g2.lineTo(X - dx * s * 5 + dy * 6, Y - dy * s * 5 - dx * 6); g2.closePath(); g2.fillStyle = p.f.col; g2.fill(); g2.lineWidth = 1.2; g2.strokeStyle = '#05070a'; g2.stroke(); };
      if (p.f.exit === 'both') { arrow(9, -1); arrow(22, 1); } else arrow(11, p.f.exit === 'in' ? -1 : 1); }
    if (p.t) { g2.font = p.font; g2.textAlign = 'center'; g2.lineWidth = 3; g2.strokeStyle = 'rgba(0,0,0,.75)'; g2.strokeText(p.t, p.tx, p.ty); g2.fillStyle = '#fff'; g2.fillText(p.t, p.tx, p.ty); } }
  g2.globalAlpha = 1;
}
// names: the chosen one, then edge arrows, then big things, then whatever still fits
let placed = [], mine = [];
const towns = () => window.ccTownBoxes || []; // where bounds.js put the town names: these keep clear of them
function names(w, h) {
  placed = []; const B = dots.map(([x, y, f]) => { const r = rOf(f) * .8; return [x - r, y - r, x + r, y + r, f]; }), near = cc.camera.position.distanceTo(cc.controls.target) < 16000;
  const L = [...labs.map(l => l.slice()), ...dots.filter(([, , f]) => f === sel || near || f.lab && !f.close).map(([x, y, f]) => [x, y, f.t || f.n, f, f.lab ? 2 : 0])];
  for (const l of L) if (l[3] === sel) l[4] = 9; L.sort((a, b) => b[4] - a[4] || rOf(b[3]) - rOf(a[3]));
  mine = B.map(b => b.slice(0, 4)); const T = towns().slice(); for (const [x, y, t, f, pr, dx, dy] of L) { const e = dx !== undefined, fs = PHONE ? 10 : 11.5, font = `600 ${fs}px ${F}`; g2.font = font; const tw = g2.measureText(t).width, r = f.p ? rOf(f) : 0;
    const at = e ? [[x + dx * (32 + tw / 2 * Math.abs(dx)), y + dy * 32 + 4]] : f.p ? [[x, y - r - 5], [x, y + r + fs + 3], [x + r + 5 + tw / 2, y + 4], [x - r - 5 - tw / 2, y + 4]] : [[x, y + 4], [x, y + 20], [x, y - 12]];
    let ok = null; for (let [tx, ty] of at) { if (e) { tx = Math.max(tw / 2 + 6, Math.min(w - tw / 2 - 6, tx)); ty = Math.max(16, Math.min(h - 16, ty)); } const b = [tx - tw / 2 - 2, ty - fs, tx + tw / 2 + 2, ty + 3]; if (pr < 9 && (T.some(o => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]) || (!e && B.some(o => o[4] !== f && b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1])))) continue; ok = [tx, ty, b]; break; }
    if (ok) T.push(ok[2]); if (ok || e) placed.push({ x, y, d: e ? [dx, dy] : null, t: ok ? t : '', tx: ok && ok[0], ty: ok && ok[1], font, f }); }
}
function frame(t) {
  const dpr = Math.min(devicePixelRatio, 2), w = innerWidth, h = innerHeight, cw = Math.round(w * dpr), ch = Math.round(h * dpr);
  if (!cv) { cv = newCanvas(); g2 = cv.getContext('2d'); cv.style.display = ''; } if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; lastKey = ''; }
  if (!D) return; const { camera } = cc, k = cur + (yb ? yb.firstChild.value : '') + '/' + D.feats.indexOf(sel) + [...off] + camera.matrixWorld.elements.join() + camera.projectionMatrix.elements[0] + w + h + towns().map(b => (b[0] | 0) + ',' + (b[1] | 0));
  if (window.ccPinBoxes !== mine) { window.ccPinBoxes = mine; window.ccPinSig = 'sys' + mine.map(b => (b[0] | 0) + ',' + (b[1] | 0)).join(); } // town names step aside for the dots (bounds.js)
  if (k !== lastKey) { lastKey = k; layout(w, h); names(w, h); } else if (!D.flow || t - lastT < 66) return; lastT = t; paint(w, h, dpr, t / 1000);
}

// ---- taps: dots, then lines, then the smallest area
let down = null;
addEventListener('pointerdown', e => { down = active && D && e.target.tagName === 'CANVAS' ? [e.clientX, e.clientY, performance.now()] : null; }, true);
addEventListener('pointerup', e => { if (!down || !active || !D) return; const [x, y, t] = down; down = null; if (Math.hypot(e.clientX - x, e.clientY - y) > 7 || performance.now() - t > 500) return;
  let best = null, bd = PHONE ? 18 : 12; if (L3) { const h = L3.pick(x, y); if (h) best = D.feats.find(f => f.sid === h.id) || null; for (const p of placed) if (!best && p.t && Math.abs(p.tx - x) < g2.measureText(p.t).width / 2 + 8 && Math.abs(p.ty - 4 - y) < 14) best = p.f; } if (!best) for (const [dx, dy, f] of dots) { const d = Math.hypot(dx - x, dy - y); if (d < Math.max(bd, best ? 0 : rOf(f) + 3)) { bd = d; best = f; } }
  if (!best) { g2.setTransform(1, 0, 0, 1, 0, 0); g2.lineWidth = PHONE ? 18 : 11; g2.setLineDash([]); let A = Infinity;
    for (let i = items.length; i-- && !best;) if (items[i][1].l && g2.isPointInStroke(items[i][0], x, y)) best = items[i][1];
    if (!best) for (const [p, f, B] of items) { const a = (B[2] - B[0]) * (B[3] - B[1]); if (f.a && a < A && g2.isPointInPath(p, x, y, 'evenodd')) { A = a; best = f; } } }
  if (best) pick(best); else if (sel) pick(null); }, true);

// ---- the map's own light goes down while a system is on, so its lines read; the page behind stays as it is
// (set again if the Weather tab's preparation, which borrows the lights, is still running; `day` is their usual strength)
const DIM = [.5, .42, .5], light = on => { const L = cc.lights, V = L.day.map((v, i) => on ? v * DIM[i] : v), A = [L.hemi, L.sun, L.fill]; if (A.every((l, i) => l.intensity === V[i])) return; A.forEach((l, i) => { l.intensity = V[i]; }); cc.kick(3); };

const loop = t => { if (!active) return; requestAnimationFrame(loop); light(true); cc.camera.updateMatrixWorld(); if (G) G.frame(t / 1000); frame(t); if (t - keyT > 250) { keyT = t; seeKey(); } };
const pickSystem = id => { shut = false; if (active) choose(id); else cur = id; }; // the tab opens on `cur`
const tab = { id: 'systems', label: 'Systems', needs: true, choose: pickSystem, menu: () => SYS.map(([id, l]) => [id, l, null, '', active && id === cur]),
  enter() { cc = window.cc; active = true; shut = false; document.body.classList.add('ccsys');
    const last = cur; cur = null; if (cv) cv.style.display = ''; choose(last || SYS[0][0]); requestAnimationFrame(loop); },
  leave() { active = false; drop3(); dropYear(); document.body.classList.remove('ccsys'); window.ccPinBoxes = []; window.ccPinSig = ''; wants++; light(false); D = null; sel = null; clear(); lastKey = ''; card.classList.remove('show'); if (key) key.remove(); key = null;
    if (cv) { cv.width = cv.height = 1; cv.style.display = 'none'; } /* a full-screen canvas holds tens of MB */ } };
if (window.ccTabs) window.ccTabs.add(tab); else addEventListener('cctabs-ready', () => window.ccTabs.add(tab), { once: true });
// deep links: /#y=power opens a system
const fromHash = () => { const m = location.hash.match(/^#y=(\w+)/); if (!m || !SYS.some(s => s[0] === m[1])) return; pickSystem(m[1]); if (!active) $('#mode [data-tab=systems]')?.click(); };
addEventListener('hashchange', fromHash); setTimeout(fromHash, 0);
