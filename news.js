// Timeline of history + current issues over the 3D model. Loaded by index.html (<script type="module" src="news.js">), needs window.cc = {camera, controls, THREE}.
// Data: news.json (built by cutout/news/build_news.py). 
const st = document.createElement('style'); st.textContent = "\n:root { --bg: rgba(14,16,20,.78); --line: rgba(255,255,255,.14); --fg: #eef0f2; --mute: #9aa3ad; --hist: #c9d1d9; --issue: #f2a93b; }\n* { box-sizing: border-box; }\n#pick { bottom: calc(90px + env(safe-area-inset-bottom)) !important; z-index: 21; } #attr { bottom: calc(84px + env(safe-area-inset-bottom)) !important; }\n#pins, #bar, #card { font: 14px/1.45 system-ui, -apple-system, Segoe UI, sans-serif; color: var(--fg); z-index: 20; }\n#pins { position: fixed; inset: 0; pointer-events: none; }\n.pin { position: absolute; width: 12px; height: 12px; margin: -6px 0 0 -6px; border-radius: 50%; pointer-events: auto; cursor: pointer;\n  border: 2px solid #0b0d10; box-shadow: 0 0 0 1px rgba(255,255,255,.6); transition: transform .15s; }\n.pin.h { background: var(--hist); }\n.pin.lm { background: #c98b4a; border-radius: 2px; transform: rotate(45deg); }\n.pin.lm.sel { transform: rotate(45deg) scale(1.7); } .pin.i { background: var(--issue); }\n.pin.sel { transform: scale(1.7); box-shadow: 0 0 0 2px #fff, 0 0 14px 4px rgba(242,169,59,.55); z-index: 2; }\n.pin.area { opacity: .75; }\n#bar { position: fixed; left: 12px; right: 12px; bottom: calc(12px + env(safe-area-inset-bottom)); height: 66px; background: var(--bg);\n  backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px); border: 1px solid var(--line); border-radius: 14px; display: flex; align-items: center; gap: 12px; padding: 0 14px; user-select: none; }\n#mode { display: flex; border: 1px solid var(--line); border-radius: 9px; overflow: hidden; flex: none; }\n#mode button { background: none; border: 0; color: var(--mute); padding: 6px 11px; font: inherit; cursor: pointer; }\n#mode button.on { background: rgba(255,255,255,.12); color: var(--fg); }\n#cat { flex: none; position: relative; } #keyb { display: flex; align-items: center; gap: 6px; max-width: 170px; background: rgba(255,255,255,.06); color: var(--fg); border: 1px solid var(--line); border-radius: 9px; padding: 5px 9px; font: inherit; font-size: 12.5px; cursor: pointer; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } #keyb .sw { flex: none; } .sw { width: 10px; height: 10px; border-radius: 50%; display: inline-block; } .sw.all { background: conic-gradient(#c8443a, #ffd23f, #3ddc84, #3d9bff, #b37dff, #ff9ec4, #c8443a); } #keym { display: none; position: absolute; left: 0; bottom: calc(100% + 8px); min-width: 230px; max-height: 60vh; overflow: auto; background: rgba(14,16,20,.94); backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px); border: 1px solid var(--line); border-radius: 11px; padding: 5px; z-index: 30; } #cat.open #keym { display: block; } #keym button { display: flex; align-items: center; gap: 9px; width: 100%; background: none; border: 0; color: var(--fg); font: inherit; font-size: 12.5px; padding: 6px 8px; border-radius: 7px; cursor: pointer; text-align: left; } #keym button:hover { background: rgba(255,255,255,.07); } #keym button.on { background: rgba(255,255,255,.13); } #keym em { margin-left: auto; font-style: normal; color: var(--mute); font-size: 11px; }\n#track { position: relative; flex: 1; min-width: 0; height: 100%; cursor: pointer; touch-action: none; }\n#rail { position: absolute; left: 0; right: 0; top: 30px; height: 2px; background: var(--line); }\n.dot { position: absolute; top: 31px; width: 7px; height: 7px; margin: -3.5px 0 0 -3.5px; border-radius: 50%; }\n.dot { cursor: pointer; z-index: 1; } .dot::after { content: ''; position: absolute; inset: -5px; border-radius: 50%; } .dot:hover, .dot.on { transform: scale(1.6); opacity: 1 !important; z-index: 2; } .dot.on { box-shadow: 0 0 0 1.5px #fff; }\n.dot.h { background: var(--hist); opacity: .55; } .dot.i { background: var(--issue); width: 9px; height: 9px; margin: -4.5px 0 0 -4.5px; }\n.tick { position: absolute; top: 40px; font-size: 11px; color: var(--mute); transform: translateX(-50%); white-space: nowrap; }\n.tick.hide { display: none; }\n.tick::before { content: ''; position: absolute; left: 50%; top: -9px; width: 1px; height: 5px; background: var(--line); }\n#now { position: absolute; top: 4px; width: 2px; height: 46px; margin-left: -1px; background: #9fe7ff; border-radius: 1px; pointer-events: none; z-index: 3; box-shadow: 0 0 6px rgba(159,231,255,.6); }\n#now b { position: absolute; top: -9px; left: 50%; transform: translateX(-50%); font-size: 10px; font-weight: 600; color: #9fe7ff; white-space: nowrap; display: none; } #track.scrub #now b { display: block; }\n#head { position: absolute; top: 12px; width: 2px; height: 38px; margin-left: -1px; background: #fff; border-radius: 1px; pointer-events: none; }\n#yr { position: absolute; top: -2px; transform: translateX(-50%); font-size: 11px; font-weight: 600; white-space: nowrap; pointer-events: none; }\n#card { position: fixed; right: 12px; top: 12px; width: 340px; max-height: calc(100% - 110px); overflow: auto; background: var(--bg); backdrop-filter: blur(10px);\n  -webkit-backdrop-filter: blur(10px); border: 1px solid var(--line); border-radius: 14px; padding: 14px 16px 12px; display: none; }\n#card.show { display: block; }\n#card .k { font-size: 11px; letter-spacing: .04em; text-transform: uppercase; color: var(--mute); display: flex; gap: 8px; align-items: center; }\n#card .k i { width: 8px; height: 8px; border-radius: 50%; display: inline-block; }\n#card h2 { font-size: 17px; line-height: 1.3; margin: 6px 0 6px; font-weight: 650; }\n#card .m { color: var(--mute); font-size: 12.5px; margin-bottom: 8px; }\n#card p { margin: 0 0 8px; } #card blockquote { margin: 0 0 8px; padding-left: 10px; border-left: 2px solid var(--line); color: #cfd5db; font-style: italic; }\n#card a { color: var(--issue); text-decoration: none; font-size: 12.5px; } #card a:hover { text-decoration: underline; }\n#card .nav { display: flex; justify-content: space-between; margin-top: 10px; }\n#card .gp { margin-top: 10px; padding-top: 8px; border-top: 1px solid var(--line); } #card .gk { font-size: 11px; letter-spacing: .04em; text-transform: uppercase; color: #3ddc84; margin-bottom: 4px; } #card .gp p { margin: 0 0 6px; } #card .gp a { color: #8fe3b4; font-size: 11.5px; }\n#card .nav button, #x { background: none; border: 1px solid var(--line); color: var(--fg); border-radius: 8px; padding: 3px 10px; cursor: pointer; font: inherit; }\n#x { position: absolute; right: 10px; top: 10px; padding: 0 8px; border: 0; color: var(--mute); font-size: 18px; }\n@media (max-width: 700px) {\n  #pins, #bar, #card { font-size: 11px; line-height: 1.38; } .pin { width: 9px; height: 9px; margin: -4.5px 0 0 -4.5px; border-width: 1.5px; }\n  #card { left: 6px; right: 6px; width: auto; top: auto; bottom: calc(52px + env(safe-area-inset-bottom)); max-height: 34%; padding: 8px 11px 7px; border-radius: 11px; cursor: pointer; }\n  #card .k { font-size: 8.5px; gap: 5px; } #card h2 { font-size: 12px; margin: 1px 24px 1px 0; } #card .m { font-size: 9.5px; margin-bottom: 4px; }\n  #card p { margin-bottom: 6px; } #card a { font-size: 10px; } #card .gp a { font-size: 9.5px; } #card .gk { font-size: 8.5px; } #x { right: 4px; top: 4px; font-size: 17px; }\n  #card .nav { margin-top: 5px; } #card .nav button { padding: 1px 7px; font-size: 10px; }\n  #card.mini .more { display: none; } #card.mini .m { margin-bottom: 0; } #card.mini h2 { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }\n  #card.mini .nav { position: absolute; right: 30px; top: 4px; margin: 0; gap: 4px; } #card.mini .nav button { font-size: 0; padding: 0 7px; } #card.mini .nav button::before { font-size: 15px; } #card.mini #prev::before { content: '‹'; } #card.mini #next::before { content: '›'; }\n  #card.mini h2 { margin-right: 0; } #card.mini .k { padding-right: 90px; }\n  #bar { left: 6px; right: 6px; bottom: calc(6px + env(safe-area-inset-bottom)); height: 40px; gap: 8px; padding: 0 9px; border-radius: 11px; }\n  #mode button { padding: 2px 6px; font-size: 10px; } #cat { font-family: system-ui, -apple-system, Segoe UI, sans-serif; position: fixed; top: calc(8px + env(safe-area-inset-top)); right: 8px; z-index: 21; } #keyb { max-width: 46vw; padding: 4px 8px; font-size: 10px; border-radius: 7px; background: var(--bg); } #keym { left: auto; right: 0; bottom: auto; top: calc(100% + 6px); min-width: 200px; max-height: 50vh; } #keym button { font-size: 11px; padding: 5px 7px; } .sw { width: 9px; height: 9px; } #rail { top: 18px; } .dot { top: 19px; } .tick { top: 25px; font-size: 8.5px; } .tick::before { top: -7px; height: 4px; }\n  #head { top: 6px; height: 26px; } #now { top: 2px; height: 32px; } #now b { font-size: 8.5px; top: -10px; } .dot::after { inset: -7px; } #yr { top: -8px; font-size: 8.5px; } .tick.minor { display: none; }\n  #pick { top: calc(8px + env(safe-area-inset-top)); bottom: auto !important; left: 8px; font-size: 10px; max-width: 70vw; }\n  #btn, #nb { padding: 4px 9px; min-height: 26px; border-radius: 7px; max-width: 70vw; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }\n  #list { top: 32px; bottom: auto; max-height: 55vh; } #list li { padding: 6px 9px; } #attr { bottom: calc(52px + env(safe-area-inset-bottom)) !important; }\n}\n"; document.head.append(st);
const ui = document.createElement('div'); ui.innerHTML = '<div id="pins"></div>\n<div id="card"><button id="x" aria-label="Close">×</button><div id="cbody"></div>\n  <div class="nav"><button id="prev">‹ Earlier</button><button id="next">Later ›</button></div></div>\n<div id="bar">\n  <div id="mode"><button data-m="now" class="on">News</button><button data-m="hist">History</button></div><div id="cat"><button id="keyb" aria-label="Colour key" aria-expanded="false"></button><div id="keym" role="menu"></div></div>\n  <div id="track"><div id="rail"></div><div id="dots"></div><div id="head"><div id="yr"></div></div><div id="now"><b></b></div></div>\n</div>'; document.body.append(...ui.children);

const $ = s => document.querySelector(s);
const data = await fetch('news.json').then(r => r.json());
const meta = await fetch('lite/meta.json').then(r => r.json());
const ALL = data.items, HIST = ALL.filter(d => d.kind === 'history'), NOWALL = ALL.filter(d => d.kind === 'issue');
let NOW = NOWALL, cat = ''; // interest category filter (Kevin 2026-12-07); categories.json
const CATS = await fetch('categories.json').then(r => r.json()).catch(() => null);
const catsOf = d => !CATS ? [] : CATS.tags[d.id] || d.cats || CATS.topics[d.topic] || [];
const CCOL = Object.fromEntries((CATS ? CATS.categories : []).map(c => [c[0], c[2]]));
// History colours (Kevin 2026-12-08: History dots need colours too): events grouped by their dataset category
const HGROUPS = [['native', 'Native peoples', '#e8a75a', ['indigenous']], ['colonial', 'Spanish and Mexican era', '#d0644a', ['mission', 'rancho', 'exploration']],
  ['towns', 'Towns and settlement', '#f1e3b3', ['town', 'settlement', 'firsts']], ['transport', 'Railroads and transport', '#4ea3ff', ['railroad', 'transport']],
  ['work', 'Farms, mines and industry', '#ffd23f', ['agriculture', 'industry', 'mining', 'land_use']], ['nature', 'Land, water and parks', '#3ddc84', ['landscape', 'water', 'parks', 'mount_diablo']],
  ['disasters', 'Earthquakes, fires, floods and drought', '#ff7a1a', ['disaster_quake', 'disaster_flood', 'disaster_drought', 'disaster_fire']], ['war', 'War', '#9aa9bb', ['war']],
  ['society', 'People, rights and government', '#b98cff', ['civil_rights', 'people', 'culture', 'government']]];
const HG_OF = Object.fromEntries(HGROUPS.flatMap(([g, , , cs]) => cs.map(c => [c, g]))), HG_COL = Object.fromEntries(HGROUPS.map(g => [g[0], g[2]]));
const hgOf = d => HG_OF[d.cat] || 'towns';
let hcat = '', HISTF = HIST;
const colOf = d => { if (d.kind === 'history') return HG_COL[hgOf(d)] || ''; if (d.kind !== 'issue') return ''; const cs = catsOf(d); return CCOL[cat && cs.includes(cat) ? cat : cs[0]] || ''; }; // dot colour by topic (Kevin 2026-12-07)
let mode = 'now', list = NOW, sel = null;

// ---- time scales: News = months, History = piecewise so recent centuries get room
const MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const SC = {
  now: (() => { // News tab: from the first story's month to this month, growing as stories are added
    const t = new Date(), today = t.getFullYear() + t.getMonth() / 12, ys = NOWALL.map(d => d.y);
    const a = Math.floor(Math.min(today, ...ys) * 12 + 1e-6) / 12, b = Math.ceil(Math.max(today + 1 / 12, ...ys) * 12 - 1e-6) / 12, n = Math.round((b - a) * 12), ticks = [];
    for (let i = 0; i < n; i++) { const y = a + i / 12, mo = Math.round((y % 1) * 12) % 12, yr = Math.floor(y + 1e-6);
      ticks.push([y, mo === 0 || i === 0 ? MON[mo] + ' ’' + String(yr).slice(2) : MON[mo], n > 15 ? (mo % 3 ? 'minor hide' : '') : (mo % 3 ? 'minor' : '')]); }
    return { k: [a, b], f: [0, 1], ticks }; })(),
  hist: { k: [-113000, -13000, 1500, 1769, 1850, 1900, 1950, 2000, 2026], f: [0, .05, .15, .26, .43, .59, .76, .92, 1],
    ticks: [[-63000, 'Ice Age'], [-5000, 'Native homelands'], [1769, '1769'], [1850, '1850', 'minor'], [1900, '1900'], [1950, '1950'], [2000, '2000'], [2026, 'Today', 'minor']] } };
// History dial year for the History ground (pre-colonial map thread): window.ccHistYear + a 'histyear' event, fired on scrub, on a History story tap and on entering History (null on leaving)
const yAt = fx => { const { k, f } = SC[mode]; for (let i = 1; i < k.length; i++) if (fx <= f[i]) return k[i - 1] + (k[i] - k[i - 1]) * (fx - f[i - 1]) / ((f[i] - f[i - 1]) || 1); return k[k.length - 1]; };
function histYear(y) { if (window.ccHistYear === y) return; const was = window.ccHistYear < 1769; window.ccHistYear = y; dispatchEvent(new CustomEvent('histyear', { detail: y })); if (mode === 'hist' && was !== (y < 1769)) updatePins(true); }
const pos = y => { const { k, f } = SC[mode]; if (y <= k[0]) return 0; for (let i = 1; i < k.length; i++) if (y <= k[i]) return f[i - 1] + (f[i] - f[i - 1]) * (y - k[i - 1]) / (k[i] - k[i - 1]); return 1; };
// story lifespans (Kevin 2026-12-07): full strength on the day published, fading to nothing when its lifespan ('life', days) ends.
// The "|" on the News timeline (#now) is the moment shown: dots and pins take each story's strength at that moment. Drag the track to move it.
const yOfDate = t => { const y0 = new Date(t.getFullYear(), 0, 1); return t.getFullYear() + Math.floor((t - y0) / 864e5) / 365; };
let TNOW = yOfDate(new Date());
// History (Kevin 2026-12-08): scrubbing moves the "|" freely, never snaps to an event; each event appears at its date and fades over 6% of the track
const hlife = d => { const H = window.ccHistYear; if (H == null || d.kind !== 'history') return 1; const p = pos(H), a = pos(d.y), b = pos(d.y2 && d.y2 > d.y ? d.y2 : d.y);
  return p < a - .001 ? 0 : p <= b ? 1 : Math.max(0, 1 - (p - b) / .06); };
const life = d => { if (d.kind === 'history') return hlife(d); if (d.kind !== 'issue' || !d.life) return 1; const age = (TNOW - d.y) * 365; return age < -.5 ? 0 : Math.max(0, 1 - age / d.life); };
const fmtY = y => y < 0 ? Math.round(-y).toLocaleString() + ' years ago' : String(Math.floor(y));
const fmtDate = d => { if (d.kind === 'landmark') return d.reg + (d.when ? ' · ' + d.when : ''); if (d.kind === 'history') return d.y < 0 ? fmtY(d.y) : d.date + (d.y2 && d.y2 !== d.y ? '–' + d.y2 : '');
  const [y, m, dd] = d.date.split('-'); return MON[+m - 1] + ' ' + +dd + ', ' + y; };

const track = $('#track'), dotsEl = $('#dots');
function drawTrack() {
  dotsEl.innerHTML = '';
  for (const [y, t, c] of SC[mode].ticks) { const e = document.createElement('div'); e.className = 'tick ' + (c || ''); e.style.left = pos(y) * 100 + '%'; e.textContent = t; dotsEl.append(e); }
  // every dot is its own tap target (Kevin 2026-12-06); dots that would overlap fan out upward into lanes
  const tw = track.clientWidth || 800, small = innerWidth < 700, gap = small ? 8 : 10, step = small ? 5 : 7, top0 = small ? 19 : 31, ends = [-99, -99, -99, -99];
  dotEls = new Map();
  for (const d of list) { const x = pos(d.y) * tw; let lane = ends.findIndex(v => x - v >= gap); if (lane < 0) lane = ends.indexOf(Math.min(...ends)); ends[lane] = x;
    const e = document.createElement('div'); e.className = 'dot ' + (d.kind === 'issue' ? 'i' : 'h') + (d === sel ? ' on' : ''); e.style.left = x + 'px'; e.style.top = top0 - lane * step + 'px'; if (colOf(d)) e.style.background = colOf(d);
    e.title = d.title; e._d = d; dotsEl.append(e); dotEls.set(d, e); }
  setNow(mode === 'hist' ? window.ccHistYear ?? SC.hist.k[0] : TNOW);
}
function setNow(y) { const nw = $('#now'); nw.style.display = mode === 'now' || mode === 'hist' ? '' : 'none'; nw.style.left = pos(y) * 100 + '%';
  if (mode === 'hist') { histYear(y); nw.firstChild.textContent = y < 0 ? fmtY(y) : String(Math.round(y)); }
  else { TNOW = y; const t = new Date(Math.floor(y), 0, 1 + Math.round((y % 1) * 365)); nw.firstChild.textContent = MON[t.getMonth()] + ' ' + t.getDate() + ', ' + t.getFullYear(); }
  for (const [d, e] of dotEls) e.style.opacity = d === sel ? 1 : Math.max(.15, life(d)); lastKey = ''; if (mode === 'hist') updatePins(true); }
let dotEls = new Map();
function clearSel() { sel = null; $('#card').classList.remove('show'); regionTerrain(false); $('#head').style.display = 'none'; for (const e of dotEls.values()) e.classList.remove('on'); }
function setHead(d) { $('#head').style.display = ''; for (const [k, e] of dotEls) e.classList.toggle('on', k === d); const x = pos(d.y) * 100; $('#head').style.left = x + '%'; $('#yr').textContent = d.kind === 'issue' ? MON[+d.date.slice(5, 7) - 1] + ' ' + +d.date.slice(8, 10) + ', ' + d.date.slice(0, 4) : fmtY(d.y);
  const tw = track.clientWidth, px = pos(d.y) * tw, hw = $('#yr').offsetWidth / 2; $('#yr').style.transform = `translateX(calc(-50% + ${Math.min(0, tw - px - hw) + Math.max(0, hw - px)}px))`; } // date label kept on the track
const nearest = fx => list.reduce((b, d) => Math.abs(pos(d.y) - fx) < Math.abs(pos(b.y) - fx) ? d : b, list[0]);
let dragging = false;
let picked = null; // scrubbing only selects a story when the pointer is on or next to its dot (an empty stretch of the track selects nothing)
const pick = e => { const r = track.getBoundingClientRect(), fx = (e.clientX - r.left) / r.width;
  if (mode === 'now') { const { k } = SC.now; setNow(k[0] + (k[1] - k[0]) * Math.max(0, Math.min(1, fx))); return; } // News: dragging the track moves the "|"
  setNow(yAt(Math.max(0, Math.min(1, fx)))); }; // History: the "|" moves freely; tap a dot or pin to open an event
track.addEventListener('pointerdown', e => { const dot = e.target.closest('.dot'); if (dot) { e.stopPropagation(); select(dot._d); fly(dot._d); return; } dragging = true; track.classList.add('scrub'); track.setPointerCapture(e.pointerId); pick(e); });
track.addEventListener('pointermove', e => dragging && pick(e));
track.addEventListener('pointerup', () => { dragging = false; track.classList.remove('scrub'); if (picked) fly(picked); picked = null; });
for (const b of document.querySelectorAll('#mode button')) b.onclick = () => {
  if (extTab) leaveExt();
  mode = b.dataset.m; list = mode === 'now' ? NOW : HISTF; document.querySelectorAll('#mode button').forEach(x => x.classList.toggle('on', x === b));
  clearSel(); drawTrack(); lastKey = ''; histPicture(mode === 'hist'); if (mode !== 'hist') histYear(null); updatePins(true); catVis(); }; // no story opens until its dot or pin is tapped (Kevin 2026-12-06)
// ---- tab API for other modules (e.g. calendar.js): window.ccTabs.add({ id, label, enter(slot), leave() })
// A module tab gets the bar's middle area (slot) while active; News/History hide their pins, card, outlines and track.
let extTab = null; const tabs = new Map(), slot = document.createElement('div'); slot.id = 'tabslot'; slot.style.cssText = 'flex:1;height:100%;position:relative;display:none'; $('#mode').parentNode.append(slot);
function leaveExt() { const t = extTab; extTab = null; try { t.leave && t.leave(); } catch (e) { console.error(e); }
  slot.style.display = 'none'; slot.innerHTML = ''; track.style.display = ''; catVis(); $('#pins').style.display = ''; cv.style.display = ''; lastKey = ''; }
window.ccTabs = { add(t) { if (tabs.has(t.id)) return; tabs.set(t.id, t); const b = document.createElement('button'); b.dataset.tab = t.id; b.textContent = t.label; $('#mode').append(b);
  b.onclick = () => { if (extTab === t) return; if (extTab) leaveExt();
    document.querySelectorAll('#mode button').forEach(x => x.classList.toggle('on', x === b));
    $('#card').classList.remove('show'); regionTerrain(false); histPicture(false); histYear(null); track.style.display = 'none'; $('#pins').style.display = 'none'; cv.style.display = 'none';
    slot.style.display = ''; extTab = t; catVis(); try { t.enter && t.enter(slot); } catch (e) { console.error(e); } }; },
  get active() { return extTab ? extTab.id : mode === 'now' ? 'news' : 'history'; } };
// interest categories (Kevin 2026-12-07): one picker; only categories with stories are listed, with counts
const catSel = $('#cat');
{ const mq = matchMedia('(max-width: 700px)'), place = () => mq.matches ? document.body.append(catSel) : $('#mode').after(catSel); place(); mq.addEventListener('change', place); } // phones: top-right corner, out of the narrow bar
function catVis() { catSel.style.display = (mode === 'hist' || CATS) && !extTab ? '' : 'none'; if (window.ccKeyPaint) window.ccKeyPaint(); }
// colour key (Kevin 2026-12-09): a Key button opens the list of topic colours; pick one to show only that topic, or All
{ const kb = $('#keyb'), km = $('#keym'), esc2 = t => String(t).replace(/[&<>"]/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[m]);
  const rowsNow = () => { const n = c => NOWALL.filter(d => catsOf(d).includes(c)).length; return [['', 'All topics', null, NOWALL.length]].concat((CATS ? CATS.categories : []).filter(([c]) => n(c)).map(([c, l, col]) => [c, l, col, n(c)])); };
  const rowsHist = () => { const n = g => HIST.filter(d => hgOf(d) === g).length; return [['', 'All history', null, HIST.length]].concat(HGROUPS.filter(([g]) => n(g)).map(([g, l, col]) => [g, l, col, n(g)])); };
  const cur = () => mode === 'hist' ? hcat : cat;
  const paint = () => { const rows = mode === 'hist' ? rowsHist() : rowsNow(), c0 = cur(), r = rows.find(r => r[0] === c0) || rows[0]; kb.innerHTML = `<i class="sw${r[2] ? '' : ' all'}"${r[2] ? ` style="background:${r[2]}"` : ''}></i>${c0 ? esc2(r[1]) : 'Key'}`;
    km.innerHTML = rows.map(([c, l, col, k]) => `<button role="menuitemradio" aria-checked="${c === c0}" data-c="${c}" class="${c === c0 ? 'on' : ''}"><i class="sw${col ? '' : ' all'}"${col ? ` style="background:${col}"` : ''}></i>${esc2(l)}<em>${k}</em></button>`).join(''); };
  const shut = () => { catSel.classList.remove('open'); kb.setAttribute('aria-expanded', 'false'); };
  kb.onclick = e => { e.stopPropagation(); const o = catSel.classList.toggle('open'); kb.setAttribute('aria-expanded', o); };
  km.onclick = e => { const b = e.target.closest('button'); if (!b) return; e.stopPropagation(); const c = b.dataset.c;
    if (mode === 'hist') { hcat = c; HISTF = c ? HIST.filter(d => hgOf(d) === c) : HIST; list = HISTF; }
    else { cat = c; NOW = c ? NOWALL.filter(d => catsOf(d).includes(c)) : NOWALL; list = NOW; }
    clearSel(); drawTrack(); lastKey = ''; updatePins(true); paint(); shut(); };
  addEventListener('pointerdown', e => { if (!e.target.closest('#cat')) shut(); }, true); addEventListener('keydown', e => { if (e.key === 'Escape') shut(); });
  window.ccKeyPaint = paint; paint(); }
catVis();
window.dispatchEvent(new Event('cctabs-ready'));
// History (Kevin 2026-12-06): show the picture with the buildings removed (Sentinel-2 Mar 2025, built-up areas GENERATED from nearby open land and terrain)
// so the valleys and drainages read without the city; 2026 goes back to the picture that was on before. Drives the page's own picture picker.
let prevPic = null;
const idle = async () => { await new Promise(r => setTimeout(r, 60)); for (let k = 0; k < 150 && document.getElementById('btn').classList.contains('busy'); k++) await new Promise(r => setTimeout(r, 200)); };
async function setPic(li, wantNb) {
  if (!li) return; if (li.getAttribute('aria-selected') !== 'true') { li.click(); await idle(); }
  const nb = document.getElementById('nb'); if (nb && !nb.hidden && (nb.getAttribute('aria-pressed') === 'true') !== wantNb) { nb.click(); await idle(); } }
async function histPicture(on) {} // the map-style picker is gone (Kevin 2026-12-08): History never switches pictures

// ---- card
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const WHERE = { site: 'Location: the site', town: 'Location: town (approximate)', area: 'Location: general area', county: 'Countywide', venue: 'Location: where it was decided' };
function select(d) {
  if (!d) return; sel = d; if (d.kind === 'landmark') { $('#head').style.display = 'none'; for (const e of dotEls.values()) e.classList.remove('on'); } else setHead(d); if (mode === 'hist' && d.kind === 'history') setNow(d.y);
  const isI = d.kind === 'issue', body = d.text ? `<p>${esc(d.text)}</p>` : '', q = !isI && d.quote ? `<blockquote>“${esc(d.quote)}”</blockquote>` : '';
  $('#cbody').innerHTML = `<div class="k"><i style="background:${isI ? colOf(d) || 'var(--issue)' : colOf(d) || 'var(--hist)'}"></i>${esc(isI ? d.cat : d.era)}</div>
    <h2>${esc(d.title)}</h2><div class="m">${esc(fmtDate(d))} · ${d.kind === 'landmark' ? esc(d.addr || '') : WHERE[d.where] || ''}</div><div class="more">${body}${q}
    <a href="${esc(d.src.url)}" target="_blank" rel="noopener">Source: ${esc(d.src.name)}${d.src.title && d.src.name !== d.src.title ? ' · ' + esc(d.src.title) : ''} ↗</a>${(d.more || []).map(m => `<br><a href="${esc(m.url)}" target="_blank" rel="noopener">Also: ${esc(m.name)} · ${esc(m.title)} ↗</a>`).join('')}</div>`;
  if (routesFor(d).length || ovHas(d, 'creeks')) { const ags = [...new Set(routesFor(d).map(r => r.agency))];
    $('#cbody .more').insertAdjacentHTML('beforeend', '<div class="m" style="margin-top:8px">' + (ags.length ? 'Routes shown: ' : '') + ags.map(a => `<span style="white-space:nowrap"><i style="display:inline-block;width:9px;height:3px;margin:0 4px 2px 0;background:${esc(AG_COL[a] || '#7fd1ff')}"></i>${esc(AG_NAME[a] || a)}</span>`).join(' · ') + (ovHas(d, 'creeks') ? (ags.length ? ' · ' : '') + '<span style="white-space:nowrap"><i style="display:inline-block;width:9px;height:3px;margin:0 4px 2px 0;background:#5ec8ff"></i>Creeks</span>' : '') + '</div>'); }
  $('#card').classList.add('show'); $('#card').classList.add('mini'); $('#card').scrollTop = 0; lastKey = ''; updatePins(true); regionTerrain((d.shapes || []).some(s => s.kind === 'region'));
}
$('#x').onclick = e => { e.stopPropagation(); clearSel(); lastKey = ''; updatePins(true); }; // closing the card also clears that article's visuals (Kevin 2026-12-05)
// phones (Kevin 2026-12-05, portrait): the card opens as a short strip (topic, title, date); tap it for the summary and source
let swiped = false;
$('#card').addEventListener('click', e => { if (swiped) { swiped = false; return; } if (innerWidth < 700 && !e.target.closest('a,button')) $('#card').classList.toggle('mini'); });
// next/previous story with a slide (Kevin 2026-12-07): buttons, arrow keys and a left/right swipe or drag on the card
const card = $('#card'), EASE = 'transform .2s ease, opacity .2s ease';
let sliding = false;
function step(k, dx0 = 0) {
  if (sel && sel.kind === 'landmark') { card.style.transition = EASE; card.style.transform = ''; card.style.opacity = ''; return; }
  const i = list.indexOf(sel), j = Math.max(0, Math.min(list.length - 1, i + k)), d = list[j];
  if (!d || j === i || sliding) { card.style.transition = EASE; card.style.transform = ''; card.style.opacity = ''; return; } // at the ends it springs back
  sliding = true; const W2 = card.offsetWidth + 40;
  card.style.transition = EASE; card.style.transform = `translateX(${-k * W2}px)`; card.style.opacity = '0';
  setTimeout(() => { const mini = card.classList.contains('mini'); select(d); fly(d); if (!mini) card.classList.remove('mini');
    card.style.transition = 'none'; card.style.transform = `translateX(${k * W2}px)`; card.offsetWidth;
    card.style.transition = EASE; card.style.transform = ''; card.style.opacity = ''; setTimeout(() => { sliding = false; }, 210); }, 200); }
$('#prev').onclick = e => { e.stopPropagation(); step(-1); }; $('#next').onclick = e => { e.stopPropagation(); step(1); };
// keys (Kevin 2026-12-08): left/right = previous/next event (from the "|" when none is open, or from a site card), Escape closes the open card
addEventListener('keydown', e => { if (extTab || e.metaKey || e.ctrlKey || e.altKey || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName) || (e.target.closest && e.target.closest('#list'))) return;
  if (e.key === 'Escape') { if ($('#card').classList.contains('show')) { e.preventDefault(); clearSel(); lastKey = ''; updatePins(true); } return; }
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return; const k = e.key === 'ArrowLeft' ? -1 : 1; e.preventDefault();
  if (sel && list.includes(sel) && $('#card').classList.contains('show')) return step(k);
  const ref = sel && sel.y != null && list.includes(sel) ? sel.y : mode === 'hist' ? window.ccHistYear : TNOW, L = list.filter(d => d.y != null).sort((a, b) => a.y - b.y); if (!L.length) return;
  const d = k < 0 ? [...L].reverse().find(d => d.y <= ref) || L[0] : L.find(d => d.y > ref) || L[L.length - 1]; select(d); fly(d); });
{ let sx = null, sy = 0, dx = 0, horiz = null; // touch events on phones (iOS cancels pointer streams inside the app's frame), pointer events for a mouse
  card.style.touchAction = 'pan-y';
  const down = (x, y, t) => { if (t.closest('a,button,select') || sliding) return false; sx = x; sy = y; dx = 0; horiz = null; return true; };
  const move = (x, y) => { if (sx === null) return false; dx = x - sx; const dy = y - sy;
    if (horiz === null && Math.hypot(dx, dy) > 8) horiz = Math.abs(dx) > Math.abs(dy);
    if (horiz) { card.style.transition = 'none'; card.style.transform = `translateX(${dx}px)`; card.style.opacity = String(1 - Math.min(.6, Math.abs(dx) / 400)); }
    return !!horiz; };
  const end = () => { if (sx === null) return; sx = null; if (!horiz) return; swiped = true; setTimeout(() => { swiped = false; }, 300);
    if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1); else { card.style.transition = EASE; card.style.transform = ''; card.style.opacity = ''; } };
  card.addEventListener('touchstart', e => { if (e.touches.length === 1) down(e.touches[0].clientX, e.touches[0].clientY, e.target); else sx = null; }, { passive: true });
  card.addEventListener('touchmove', e => { if (sx !== null && move(e.touches[0].clientX, e.touches[0].clientY)) e.preventDefault(); }, { passive: false }); // a sideways swipe is ours, not a scroll or back gesture
  card.addEventListener('touchend', end); card.addEventListener('touchcancel', end);
  card.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse' || e.button) return; if (down(e.clientX, e.clientY, e.target)) e.preventDefault(); }); // preventDefault: no text selection while dragging
  addEventListener('pointermove', e => { if (e.pointerType === 'mouse') move(e.clientX, e.clientY); });
  addEventListener('pointerup', e => { if (e.pointerType === 'mouse') end(); }); }

// ---- link to the 3D view (same-origin frame; index.html exposes window.cc with ?capture)
let cc = null;
const hImg = new Image(); let hgt = null;
hImg.onload = () => { const c = document.createElement('canvas'); c.width = hImg.width; c.height = hImg.height; const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(hImg, 0, 0); hgt = g.getImageData(0, 0, c.width, c.height).data; };
hImg.src = 'lite/height.png';
const W = meta.x1 - meta.x0, H = meta.y1 - meta.y0;
const ground = (x, z) => { if (!hgt) return 0; const c = Math.round((x + W / 2) / meta.grid), r = Math.round((z + H / 2) / meta.grid);
  if (c < 0 || r < 0 || c >= meta.cols || r >= meta.rows) return 0; const i = (r * meta.cols + c) * 4; return Math.max(0, (hgt[i] * 256 + hgt[i + 1]) / 50 - 60); };
let anim = null;
const DIABLO = [6485, 1173, 3266]; // Mount Diablo summit, scene coords (UTM 595485 E, 4193223 N)
// frame the story's own site/fire/road/area when it has one (the town outline stays drawn around it), with at least ~1 km around it
const ptsOf = d => { const sh = d.shapes || [], core = sh.filter(s => ['site', 'fire', 'road', 'water', 'area', 'venue', 'toll'].includes(s.kind));
  if (!core.length || sh.some(s => s.kind === 'county')) return sh.flatMap(s => s.rings.flat()); // countywide stories frame the county
  const p = core.flatMap(s => s.rings.flat()), xs = p.map(q => q[0]), zs = p.map(q => q[1]), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2, r = Math.max(450, (Math.max(...xs) - Math.min(...xs)) * .6, (Math.max(...zs) - Math.min(...zs)) * .6);
  return [...p, [cx - r, cz - r], [cx + r, cz - r], [cx - r, cz + r], [cx + r, cz + r]]; };
// Composition (Kevin 2026-12-05): issue at screen centre, Mount Diablo at top centre, zoom to fit the affected area.
function framing(d) {
  const { camera, THREE } = cc, rtm = d.view === 'transit' && (d.shapes || []).some(s => s.kind === 'region');
  // Measure RTM (Kevin 2026-12-05): frame the funded routes so they fill the screen, with Mount Diablo somewhere in view; not the whole counties
  const pts = rtm ? [...(LAY.routes || []).flatMap(r => r.parts.flat()), ...(LAY.routes_out || []).flatMap(r => r.parts.flat().map(p => [p[0], p[2]])), [DIABLO[0], DIABLO[2]]] : ptsOf(d);
  let fx, fz;
  let prim = (d.shapes || []).filter(s => s.kind === 'site' || s.kind === 'fire' || s.kind === 'road').flatMap(s => s.rings.flat());
  if (!prim.length) prim = (d.shapes || []).filter(s => s.kind === 'venue').flatMap(s => s.rings.flat()); // decision stories: the meeting place
  if (prim.length) { fx = prim.reduce((a, p) => a + p[0], 0) / prim.length; fz = prim.reduce((a, p) => a + p[1], 0) / prim.length; } else if (d.xz) [fx, fz] = d.xz; else if (pts.length) { fx = pts.reduce((a, p) => a + p[0], 0) / pts.length; fz = pts.reduce((a, p) => a + p[1], 0) / pts.length; } else [fx, fz] = [3000, 2000];
  if (rtm || (d.shapes || []).some(s => s.kind === 'county')) { const xs = pts.map(p => p[0]), zs = pts.map(p => p[1]); fx = (Math.min(...xs) + Math.max(...xs)) / 2; fz = (Math.min(...zs) + Math.max(...zs)) / 2; var halfW = (Math.max(...xs) - Math.min(...xs)) / 2, halfH = (Math.max(...zs) - Math.min(...zs)) / 2; } // whole county: centre of its box
  const F = new THREE.Vector3(fx, ground(fx, fz), fz);
  const dist = a => a.map(p => Math.hypot(p[0] - fx, p[1] - fz)), q = a => a.sort((x, y) => x - y)[Math.floor(a.length * .8)];
  const fire = (d.shapes || []).filter(s => s.kind === 'fire').flatMap(s => s.rings.flat());
  // zoom: fires frame the burn; sites frame the facility with the affected town as context; otherwise the whole affected area
  let R = fire.length ? 3 * Math.max(...dist(fire)) : prim.length ? Math.max(2.5 * Math.max(...dist(prim)), .55 * q(dist(pts))) : pts.length ? q(dist(pts)) : ({ site: 1500, town: 3000, area: 6000 }[d.where] || 4000);
  R = Math.max(R, 1200);
  const D = new THREE.Vector3(...DIABLO);
  let u = new THREE.Vector3(D.x - fx, 0, D.z - fz); const whole = (d.shapes || []).some(s => s.kind === 'county'); if (u.length() < 4000 || whole) u.set(0, 0, -1); // near the summit or whole county: look north from the south (Kevin's view)
  u.normalize();
  const vf = camera.fov * Math.PI / 360, hf = Math.atan(Math.tan(vf) * camera.aspect), L0 = whole ? Math.max(halfW * 1.1 / Math.tan(hf), halfH * .95 / Math.tan(vf)) : R * .9 / Math.tan(Math.min(vf, hf)); // the county is wide: fit it across the screen
  if (pts.length) { // Kevin 2026-12-05/06, every story: angled view, the story's own areas fill the free part of the screen, Mount Diablo in view
    const probe = camera.clone(); probe.far = 1e7; probe.updateProjectionMatrix();
    const step = Math.max(1, Math.floor(pts.length / 250)), samp = pts.filter((_, i) => i % step === 0);
    const phone = innerWidth < 700, cardX = !phone ? ($('#card').offsetWidth + 24) / innerWidth * 2 : 0;
    const x0 = -.95, x1 = .95 - cardX, y0 = -1 + 2 * ((phone ? 118 : 96) / innerHeight), y1 = .93; // free area: left of the card on desktop, above the strip and bar on phones
    const u0 = rtm ? new THREE.Vector3(.12, 0, 1).normalize() : u.clone().normalize(), dirs = [u0];
    if (phone && (rtm || whole)) for (const a of [Math.PI / 2, -Math.PI / 2]) dirs.push(u0.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), a)); // portrait: a wide area can be turned to run up the screen
    const Q = new THREE.Vector3(), minUp = (cc.controls.minDistance || 1800) + 100; let pick = null;
    const box = (P, T) => { probe.position.copy(P); probe.lookAt(T); probe.updateMatrixWorld(); let lx = 9, hx = -9, ly = 9, hy = -9;
      for (const [x, z] of samp) { Q.set(x, ground(x, z) + 15, z).project(probe); if (Q.z > 1) return null; lx = Math.min(lx, Q.x); hx = Math.max(hx, Q.x); ly = Math.min(ly, Q.y); hy = Math.max(hy, Q.y); }
      return { lx, hx, ly, hy }; };
    for (const uN of dirs) for (const th of (rtm ? [40, 45, 35, 50, 55] : [44, 38, 32, 28, 24, 20, 16])) { const t = th * Math.PI / 180;
      for (let L = 1500; L < 6e5; L *= 1.05) {
        let P = F.clone().addScaledVector(uN, -L * Math.cos(t)); P.y += L * Math.sin(t);
        if (P.y < ground(P.x, P.z) + minUp) continue;
        let T = F.clone(), bx = box(P, T); if (!bx || bx.hx - bx.lx > x1 - x0 || bx.hy - bx.ly > y1 - y0) continue;
        for (let k = 0; k < 3 && bx; k++) { // slide camera and target until the box sits in the middle of the free area (perspective makes one step inexact)
          const sx = (x0 + x1) / 2 - (bx.lx + bx.hx) / 2, sy = (y0 + y1) / 2 - (bx.ly + bx.hy) / 2, hpp = P.distanceTo(T) * Math.tan(vf);
          const right = new THREE.Vector3().setFromMatrixColumn(probe.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(probe.matrixWorld, 1);
          const mv = right.multiplyScalar(-sx * hpp * camera.aspect).add(up.multiplyScalar(-sy * hpp)); P = P.clone().add(mv); T = T.clone().add(mv); bx = box(P, T); }
        if (!bx || bx.lx < x0 - .02 || bx.hx > x1 + .02 || bx.ly < y0 - .02 || bx.hy > y1 + .02) continue;
        Q.copy(D).project(probe);
        if (Q.z < 1 && Q.x > x0 && Q.x < x1 && Q.y > y0 && Q.y < .97) { const sc = L * (1 + Math.abs(th - 36) / 50); if (!pick || sc < pick.sc) pick = { P, T, sc }; break; } // Diablo must be on screen too
      }
    } // keep the view that gets closest (lower tilts bring a far-off Diablo down to the horizon), mildly preferring ~36 degrees
    if (pick) return { P: pick.P, T: pick.T, fitted: true };
  }
  const probe = camera.clone(); let best = null; const L0r = rtm ? 1.2 : 1; // the other RTM counties run far south: the tilted view needs more room
  const L00 = L0 * L0r;
  for (let L = Math.max(L00, 2500); L < L00 * 4 + 1; L *= 1.15) {
    for (let th = 75; th >= (d.view === 'transit' ? 50 : 8); th -= 2) { // route maps read best from higher up
      const t = th * Math.PI / 180, P = F.clone().addScaledVector(u, -L * Math.cos(t)); P.y += L * Math.sin(t);
      if (P.y < ground(P.x, P.z) + (cc.controls.minDistance || 1800) + 100) continue; // the page keeps the camera this far above ground (~1.8 km online, ~450 m on the Mac)
      probe.position.copy(P); probe.lookAt(F); probe.updateMatrixWorld(); const v = D.clone().project(probe);
      const ok = v.z < 1 && v.y > (rtm ? -.9 : d.view === 'transit' ? -.2 : .3) && v.y < .9 && (!rtm || Math.abs(v.x) < .9), score = Math.abs(v.y - .65) + (L / L00 - 1) * 2;
      if (ok && (!best || score < best.score)) best = { P, score };
    }
    if (best) break;
  }
  if (!best) { const t = 30 * Math.PI / 180, P = F.clone().addScaledVector(u, -L0 * Math.cos(t)); P.y += L0 * Math.sin(t); best = { P }; }
  return { P: best.P, T: F };
}
function fly(d) {
  if (!cc) return; const { camera, controls, THREE } = cc;
  const { P, T: F, fitted } = framing(d), t1 = F.clone(), p1 = P.clone();
  if (!fitted && innerWidth < 700 && $('#card').classList.contains('show')) { const off = p1.clone().sub(t1).setY(0).multiplyScalar(-.0), dist = p1.distanceTo(t1); // phones: keep the spot above the card
    const hz = p1.clone().sub(t1).setY(0).normalize(); t1.addScaledVector(hz, dist * .05); p1.addScaledVector(hz, dist * .05); }
  if (!fitted && innerWidth >= 700 && $('#card').classList.contains('show')) { // desktop: centre the spot in the space left of the card
    const dist = p1.distanceTo(t1), mpp = 2 * dist * Math.tan(camera.fov * Math.PI / 360) / innerHeight, shift = ($('#card').offsetWidth + 12) / 2 * mpp;
    const fwd = t1.clone().sub(p1).normalize(), right = new THREE.Vector3().crossVectors(fwd, camera.up).normalize();
    t1.addScaledVector(right, shift); p1.addScaledVector(right, shift); }
  const p0 = camera.position.clone(), t0 = controls.target.clone(), T = performance.now();
  anim = () => { let u = Math.min(1, (performance.now() - T) / 1600); u = u < .5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2;
    camera.position.lerpVectors(p0, p1, u); controls.target.lerpVectors(t0, t1, u); controls.update(); if (u >= 1) anim = null; };
}
// ---- outlines of the affected areas, drawn on a 2D canvas over the model
// phones (Kevin 2026-12-05): use the screen's real pixels for the outline canvas and thinner lines, since iPhones draw 1 CSS px as 3 pixels
const PHONE = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 900, LW = PHONE ? .6 : 1;
let pc = null; // projection camera with a far plane that never clips the outlines (the page fits its own far plane to the block)
const cv = document.createElement('canvas'); cv.id = 'shapes'; Object.assign(cv.style, { position: 'fixed', inset: '0', width: '100%', height: '100%', pointerEvents: 'none', zIndex: 19 });
document.body.append(cv); const g2 = cv.getContext('2d');
// Kevin 2026-12-07: development sites in SimCity zone colours: residential green, commercial blue, industrial yellow (other sites stay orange)
const ZONE = { res: { s: '#4cd964', f: 'rgba(76,217,100,.24)' }, com: { s: '#4f8dff', f: 'rgba(79,141,255,.24)' }, ind: { s: '#ffd23f', f: 'rgba(255,210,63,.24)' } };
const zoneOf = d => { const c = catsOf(d); return c.includes('housing') && (c.includes('growth') || c.length === 1) ? 'res' : c.includes('industry') || c.includes('power') ? 'ind' : c.includes('commerce') ? 'com' : ''; };
const STY = { fire: { s: '#ff5a1f', f: 'rgba(255,80,20,.38)', w: 2.5 }, site: { s: '#f2a93b', f: 'rgba(242,169,59,.22)', w: 2.5 },
  city: { s: 'rgba(255,255,255,.9)', f: 'rgba(255,255,255,.07)', w: 1.6, dash: [7, 5] }, county: { s: 'rgba(255,255,255,.75)', f: 'rgba(242,169,59,.06)', w: 1.6, dash: [3, 5] },
  road: { s: '#4fc3f7', w: 5, line: true }, hwy: { s: 'rgba(255,255,255,.7)', w: 2.2, line: true }, toll: { s: '#ffffff', f: 'rgba(255,210,63,.8)', w: 2 }, region: { s: '#3ddc84', w: 1.8 }, area: { s: 'rgba(255,255,255,.9)', f: 'rgba(255,255,255,.07)', w: 1.6, dash: [7, 5] }, water: { s: '#5ec8ff', w: 3.5, line: true }, venue: { s: '#ffffff', f: 'rgba(255,255,255,.22)', w: 2 } }; // venue = where the decision was made (council chambers etc.)
const hatch = (() => { const c = document.createElement('canvas'); c.width = c.height = 10; const x = c.getContext('2d'); x.strokeStyle = 'rgba(61,220,132,.35)'; x.lineWidth = 1;
  x.beginPath(); x.moveTo(0, 10); x.lineTo(10, 0); x.stroke(); return g2.createPattern(c, 'repeat'); })(); // green wireframe fill for other counties

// ---- green terrain of the other counties (Kevin 2026-12-05): USGS 3DEP heights at 1:1 as a triangle mesh (TIN) that follows ridges and valleys,
// flat-shaded faces (sun from the south-west, as on the model) + triangle edges, shown with 'region' items. Built by cutout/news/build_region_tin.py.
let regionMesh = null, regionLoading = false;
const regionWant = () => sel && $('#card').classList.contains('show') ? (sel.shapes || []).filter(s => s.kind === 'region').map(s => s.label.replace(/ County.*$/, '')) : [];
function regionShow() { if (!regionMesh) return; const want = regionWant(); regionMesh.visible = want.length > 0; regionMesh.children.forEach(g => g.visible = want.some(w => w.startsWith(g.name))); }
// 3D wireframe models for a story (Kevin 2026-12-07: the Bay Bridge for the bridge-tolls story), green like the other counties. Built by cutout/news/build_bridge.py.
const models = {};
async function model3d() {
  if (!cc) return; const want = sel && $('#card').classList.contains('show') ? sel.model3d : null;
  for (const [k, m] of Object.entries(models)) if (m.obj) m.obj.visible = k === want;
  if (!want || models[want]) return; models[want] = {};
  const M = await (await fetch(want)).json(), { THREE } = cc, seg = [];
  for (const l of M.lines) for (let i = 1; i < l.length; i++) seg.push(...l[i - 1], ...l[i]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(seg, 3));
  const obj = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x6dffb0, transparent: true, opacity: .9 })); obj.frustumCulled = false; obj.name = 'model:' + want;
  models[want].obj = obj; cc.scene.add(obj); window.ccExtra = [...(window.ccExtra || []), obj];
  obj.visible = !!(sel && $('#card').classList.contains('show') && sel.model3d === want); cc.controls.dispatchEvent({ type: 'change' });
}
async function regionTerrain(show) {
  model3d();
  if (!cc) return;
  if (!show) { if (regionMesh) regionMesh.visible = false; return; }
  if (regionMesh) { regionShow(); return; }
  if (regionLoading) return; regionLoading = true;
  const RT = await (await fetch('region_tin.json')).json(), { THREE } = cc, V = RT.v, T = RT.t;
  const P = i => [RT.x0 + V[i * 3] * RT.step, V[i * 3 + 2] / 10, RT.z0 + V[i * 3 + 1] * RT.step];
  const sun = new THREE.Vector3(-Math.sin(240 * Math.PI / 180), Math.tan(28 * Math.PI / 180), -Math.cos(240 * Math.PI / 180)).normalize(); // az 240 = from the south-west (+z is south)
  const NM = RT.names || ['Alameda'], CI = [], CN = RT.cn || [T.length / 3]; CN.forEach((n, k) => { for (let i = 0; i < n; i++) CI.push(k); }); const _u = 0, per = NM.map(() => ({ pos: [], col: [], edges: [] })), seen = new Set(); // one group per county, so a story shows only its counties
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (let t = 0; t < T.length; t += 3) {
    const p = [P(T[t]), P(T[t + 1]), P(T[t + 2])]; a.set(...p[0]); b.set(...p[1]); c.set(...p[2]);
    n.subVectors(c, a).cross(b.clone().sub(a)).normalize(); if (n.y < 0) n.negate();
    const l = .12 + 1.15 * Math.max(0, n.dot(sun));
    const G = per[CI[t / 3] || 0];
    for (let k = 0; k < 3; k++) { G.pos.push(...p[k]); G.col.push(.24 * l, .86 * l, .52 * l);
      const i = T[t + k], j = T[t + (k + 1) % 3], key = i < j ? i * 1e6 + j : j * 1e6 + i; if (!seen.has(key)) { seen.add(key); G.edges.push(...P(i), ...P(j)); } }
  }
  regionMesh = new THREE.Group();
  per.forEach((G, k) => { const grp = new THREE.Group(); grp.name = NM[k];
    const gf = new THREE.BufferGeometry(); gf.setAttribute('position', new THREE.Float32BufferAttribute(G.pos, 3)); gf.setAttribute('color', new THREE.Float32BufferAttribute(G.col, 3));
    const ge = new THREE.BufferGeometry(); ge.setAttribute('position', new THREE.Float32BufferAttribute(G.edges, 3));
    grp.add(new THREE.Mesh(gf, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: .7, depthWrite: false, side: THREE.DoubleSide })));
    grp.add(new THREE.LineSegments(ge, new THREE.LineBasicMaterial({ color: 0x6dffb0, transparent: true, opacity: .28, depthWrite: false }))); regionMesh.add(grp); });
  regionMesh.name = 'regionTerrain'; window.ccExtra = [...(window.ccExtra || []), regionMesh]; regionMesh.traverse(o => o.frustumCulled = false); cc.scene.add(regionMesh); regionLoading = false;
  regionShow();
  cc.controls.dispatchEvent({ type: 'change' }); // ask the page to redraw
}
const shapeCache = new WeakMap(); let lastKey = '';
// ---- transit view (Kevin 2026-12-05): darken the photo, show freeways and every transit route that runs in the county
// historic landmarks on the History map (Kevin 2026-12-07): state landmarks + National Register sites, always shown in History, tap for a card
const LMS = ((data.layers || {}).landmarks || []).map(o => ({ ...o, kind: 'landmark', where: 'town', era: 'Historic site',
  src: o.wurl ? { name: 'Wikipedia', title: o.wtitle, url: o.wurl } : o.src, more: o.wurl ? [{ name: 'Wikipedia', title: o.src.title, url: o.src.url }] : [] }));
const LAY = data.layers || {}, lines3 = parts => parts.map(p => p.map(([x, z]) => [x, ground(x, z) + 12, z]));
for (const r of [...(LAY.roads || []), ...(LAY.routes || [])]) r.p3 = null;
function strokeParts(parts, camera, v, w, h) {
  g2.beginPath();
  for (const part of parts) { let pen = false;
    for (const [x, y, z] of part) { v.set(x, y, z).project(camera); if (v.z > 1 || v.z < -1) { pen = false; continue; }
      const sx = (v.x + 1) / 2 * w, sy = (1 - v.y) / 2 * h; pen ? g2.lineTo(sx, sy) : g2.moveTo(sx, sy); pen = true; } }
}
const AG_NAME = { bart: 'BART', actransit: 'AC Transit', cccta: 'County Connection', tridelta: 'Tri Delta Transit', westcat: 'WestCAT', sfbayferry: 'SF Bay Ferry', capcorridor: 'Capitol Corridor', sanjoaquins: 'Gold Runner', amtrak: 'Amtrak', muni: 'Muni', caltrain: 'Caltrain', samtrans: 'SamTrans', vta: 'VTA' };
const AG_COL = { bart: '#33a1d6', capcorridor: '#c7d8e8', muni: '#d9363e', caltrain: '#e31837', samtrans: '#e0502a', vta: '#2a9fd8' }; for (const r of [...(LAY.routes || []), ...(LAY.routes_out || [])]) if (!AG_COL[r.agency] && r.color && r.color !== '000000') AG_COL[r.agency] = '#' + r.color;
for (const r of [...(LAY.routes || []), ...(LAY.routes_out || [])]) if (!r.color || r.color === '000000' || r.color === 'FFFFFF') r.color = (AG_COL[r.agency] || '#7fd1ff').slice(1);
const RAIL_AG = new Set(['bart', 'capcorridor', 'sanjoaquins', 'amtrak']);
const ovHas = (d, k) => (d.overlays || []).includes(k);
const agKind = a => RAIL_AG.has(a) ? 'rail' : a === 'sfbayferry' ? 'ferry' : 'bus';
function routesFor(d) { return [...(LAY.routes || []).filter(r => ovHas(d, agKind(r.agency))), ...(ovHas(d, 'out') ? LAY.routes_out || [] : [])]; }
// story overlays (Kevin 2026-12-06): picked per story by the builder from its topic and words: freeways, rail, bus, ferry, creeks, shore, out
function drawTransit(camera, v, w, h) {
  const d = sel; g2.fillStyle = 'rgba(8,10,14,.45)'; g2.fillRect(0, 0, w, h);
  g2.lineJoin = g2.lineCap = 'round';
  if (ovHas(d, 'shore')) { LAY.shore3 = LAY.shore3 || lines3(LAY.shore || []); strokeParts(LAY.shore3, camera, v, w, h); g2.strokeStyle = 'rgba(160,215,255,.75)'; g2.lineWidth = LW * 1.4; g2.stroke(); }
  if (ovHas(d, 'creeks')) for (const c of LAY.creeks || []) { c.p3 = c.p3 || lines3(c.parts); strokeParts(c.p3, camera, v, w, h); g2.setLineDash(c.canal ? [5, 4] : []); g2.strokeStyle = 'rgba(94,200,255,.85)'; g2.lineWidth = LW * (c.name ? 1.8 : 1.1); g2.stroke(); }
  g2.setLineDash([]);
  if (ovHas(d, 'freeways')) for (const r of LAY.roads || []) { r.p3 = r.p3 || lines3(r.parts); strokeParts(r.p3, camera, v, w, h); g2.strokeStyle = 'rgba(210,215,222,.55)'; g2.lineWidth = LW * (2.2); g2.stroke(); }
  const rail = t => t === 0 || t === 1 || t === 2 || t === 12;
  // Measure RTM: also the routes it funds in the other four counties (Kevin 2026-12-05), draped on their terrain; points already carry heights
  if (ovHas(d, 'out')) { const ro = LAY.routes_out || [];
    for (const r of ro.filter(r => !rail(+r.type))) { strokeParts(r.parts, camera, v, w, h); g2.setLineDash(+r.type === 4 ? [6, 5] : []); g2.strokeStyle = '#' + r.color + 'b0'; g2.lineWidth = LW * (+r.type === 4 ? 2 : 1.3); g2.stroke(); }
    g2.setLineDash([]);
    for (const r of ro.filter(r => rail(+r.type))) { strokeParts(r.parts, camera, v, w, h); g2.strokeStyle = 'rgba(0,0,0,.7)'; g2.lineWidth = LW * (6); g2.stroke(); g2.strokeStyle = '#' + r.color; g2.lineWidth = LW * (3.6); g2.stroke(); } }
  const rt = (LAY.routes || []).filter(r => ovHas(d, agKind(r.agency)));
  for (const r of rt.filter(r => !rail(+r.type))) { r.p3 = r.p3 || lines3(r.parts); strokeParts(r.p3, camera, v, w, h);
    g2.setLineDash(+r.type === 4 ? [6, 5] : []); g2.strokeStyle = (r.color ? '#' + r.color : '#7fd1ff') + 'cc'; g2.lineWidth = LW * (+r.type === 4 ? 2 : 1.6); g2.stroke(); }
  g2.setLineDash([]);
  for (const r of rt.filter(r => rail(+r.type))) { r.p3 = r.p3 || lines3(r.parts); strokeParts(r.p3, camera, v, w, h);
    g2.strokeStyle = 'rgba(0,0,0,.7)'; g2.lineWidth = LW * (6.5); g2.stroke(); g2.strokeStyle = r.color ? '#' + r.color : '#fff'; g2.lineWidth = LW * (4); g2.stroke(); }
}
// History tab (Kevin 2026-12-06): creeks, sloughs and marshes as mapped before the cities, from SFEI historical ecology + Oakland Museum historical creeks
let HW = null, hwLoading = false;
const HW_FILL = { 'Tidal / Salt Marsh': 'rgba(70,170,120,.5)', 'Marsh': 'rgba(70,170,120,.5)', 'Shallow Water': 'rgba(45,120,210,.55)', 'Deep Water': 'rgba(35,95,190,.6)',
  'Lagoon': 'rgba(45,120,210,.55)', 'Perennial Pond/Lake': 'rgba(45,120,210,.55)', 'Seasonal Pond/Lake': 'rgba(90,150,215,.45)', 'Tidal Flat': 'rgba(185,165,120,.45)',
  'Marsh Panne / Salt Flat': 'rgba(215,205,175,.45)', 'Wet / Alkali Meadow': 'rgba(130,195,165,.35)', 'Vernal Pool Complex': 'rgba(120,165,225,.35)',
  'Broad Riparian Complex (densely wooded)': 'rgba(35,115,60,.55)', 'Beach': 'rgba(235,220,165,.45)', 'Dune': 'rgba(235,220,165,.45)' };
function drawHistWater(camera, v, w, h) {
  if (!HW) { if (!hwLoading) { hwLoading = true; fetch('hist_water.json').then(r => r.json()).then(d => { HW = d; lastKey = ''; }); } return; }
  g2.fillStyle = 'rgba(8,10,14,.22)'; g2.fillRect(0, 0, w, h); g2.lineJoin = g2.lineCap = 'round';
  for (const hb of HW.habitat) { hb.p3 = hb.p3 || hb.rings.map(poly => poly.map(r => r.map(([x, z]) => [x, ground(x, z) + 6, z])));
    g2.beginPath(); let any = false;
    for (const poly of hb.p3) for (const ring of poly) { let pen = false, cut = false;
      for (const [x, y, z] of ring) { v.set(x, y, z).project(camera); if (v.z > 1 || v.z < -1) { pen = false; cut = true; continue; } const sx = (v.x + 1) / 2 * w, sy = (1 - v.y) / 2 * h; pen ? g2.lineTo(sx, sy) : g2.moveTo(sx, sy); pen = any = true; }
      if (!cut) g2.closePath(); }
    if (any) { g2.fillStyle = HW_FILL[hb.t] || 'rgba(90,150,215,.4)'; g2.fill('evenodd'); } }
  for (const c of HW.channels) { c.p3 = c.p3 || lines3(c.parts); strokeParts(c.p3, camera, v, w, h);
    const tidal = c.t === 'Tidal Channel', paleo = /Paleo/.test(c.t);
    g2.setLineDash(paleo ? [4, 4] : []); g2.strokeStyle = tidal ? 'rgba(140,220,255,.85)' : 'rgba(90,200,255,.95)'; g2.lineWidth = LW * (tidal ? 1 : c.t === 'Slough / Distributary' ? 1.6 : 1.8); g2.stroke(); }
  g2.setLineDash([]);
}
// tapping the map outside the open story's area closes it (Kevin 2026-12-06); hitAreas = the open story's outlines in screen pixels, refreshed each draw
let hitAreas = [], dimHits = []; // dimHits = faint areas of interest (no card open), each tagged with its story so a tap opens it (Kevin 2026-12-07)
function inArea(x, y, list = hitAreas) {
  for (const a of list) { const p = a.pts; if (p.length < 2) continue;
    if (a.line) { for (let i = 1; i < p.length; i++) { const [ax, ay] = p[i - 1], [bx, by] = p[i], dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
        if (Math.hypot(ax + t * dx - x, ay + t * dy - y) < 16) return a; } continue; }
    let inside = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [xi, yi] = p[i], [xj, yj] = p[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside; }
    if (inside) return a; }
  return false;
}
let downAt = null;
addEventListener('pointerdown', e => { downAt = e.target.tagName === 'CANVAS' && !e.target.closest('#bar,#card') ? [e.clientX, e.clientY, performance.now()] : null; }, true);
addEventListener('pointerup', e => { const d = downAt; downAt = null;
  if (d && !$('#card').classList.contains('show') && Math.hypot(e.clientX - d[0], e.clientY - d[1]) <= 6 && performance.now() - d[2] <= 500) { // tap on a faint area opens its story
    const hit = inArea(e.clientX, e.clientY, dimHits.filter(a => a.line).concat([...dimHits].reverse().filter(a => !a.line))); if (hit && hit.d) { select(hit.d); fly(hit.d); } return; }
  if (!d || !sel || !$('#card').classList.contains('show') || Math.hypot(e.clientX - d[0], e.clientY - d[1]) > 6 || performance.now() - d[2] > 500) return; // a drag or long press moves the camera
  if (!inArea(e.clientX, e.clientY)) { clearSel(); lastKey = ''; updatePins(true); } }, true);
// Regions before and during early Contra Costa (Kevin 2026-12-08): rancho land grants from their grant year to 1896, and the county line in force at the dial year from 1850
const RG = LAY.regions || { ranchos: [], counties: [] };
const RAN = RG.ranchos.map(r => ({ ...r, title: r.name, kind: 'landmark', where: 'town', era: 'Land grant', reg: 'Rancho', when: 'Granted ' + r.granted, addr: '',
  text: 'Grant boundary as mapped in Shumway, California Ranchos (2007), and the 1866 GLO Map of Public Surveys. About ' + r.km2 + ' km² of it lies in today\'s county.', src: RG.src[0], more: [] }));
function drawRegions(cam, v, w, h) {
  const Y = window.ccHistYear, F = 'system-ui, -apple-system, Segoe UI, sans-serif';
  const cty = Y >= 1850 ? RG.counties.find(c => Y >= c.start && Y < c.end + 1 / 12) : null;
  if (cty) { cty.p3 = cty.p3 || lines3(cty.rings); strokeParts(cty.p3, cam, v, w, h); g2.setLineDash([]); g2.strokeStyle = 'rgba(0,0,0,.45)'; g2.lineWidth = LW * 6; g2.stroke(); g2.setLineDash([10, 6]); g2.strokeStyle = 'rgba(255,255,255,.9)'; g2.lineWidth = LW * 2.6; g2.stroke(); g2.setLineDash([]); }
  if (!(Y < 1896)) return;
  const labs = [];
  for (const r of RAN) { if (!(Y >= r.granted)) continue; r.p3 = r.p3 || lines3(r.rings); strokeParts(r.p3, cam, v, w, h); const on = sel === r;
    g2.strokeStyle = 'rgba(0,0,0,.35)'; g2.lineWidth = LW * 3.5; g2.stroke(); g2.strokeStyle = on ? 'rgba(255,214,150,1)' : 'rgba(232,188,120,.8)'; g2.lineWidth = LW * (on ? 2.4 : 1.3); g2.stroke();
    for (const p of r.p3) { const pts = []; for (const [x, y, z] of p) { v.set(x, y, z).project(cam); if (v.z > 1 || v.z < -1) continue; pts.push([(v.x + 1) / 2 * w, (1 - v.y) / 2 * h]); } if (pts.length > 2) dimHits.push({ pts, d: r }); }
    v.set(r.xz[0], ground(r.xz[0], r.xz[1]) + 20, r.xz[1]).project(cam); if (v.z > 1 || v.z < -1) continue; labs.push([r, (v.x + 1) / 2 * w, (1 - v.y) / 2 * h]); }
  g2.font = '500 ' + (PHONE ? 9 : 11.5) + 'px ' + F; g2.textAlign = 'center'; g2.lineWidth = LW * 3; g2.strokeStyle = 'rgba(0,0,0,.7)'; g2.fillStyle = '#ecc98f';
  for (const [r, x, y] of labs) { if (x < 0 || x > w || y < 0 || y > h) continue; const t = r.name.replace(/^Rancho /, ''); g2.strokeText(t, x, y); g2.fillText(t, x, y); }
}
// Native local tribes and language areas at the time of Spanish entry (Kevin 2026-12-07), shown on the History map from 5000 BCE to 1811
let tribe3 = null;
function drawTribes(cam, v, w, h) {
  const T = LAY.tribes; tribe3 = tribe3 || lines3(T.lines);
  strokeParts(tribe3, cam, v, w, h); g2.lineJoin = g2.lineCap = 'round'; g2.setLineDash([]); g2.strokeStyle = 'rgba(245,232,200,.10)'; g2.lineWidth = LW * 14; g2.stroke(); g2.strokeStyle = 'rgba(245,232,200,.16)'; g2.lineWidth = LW * 7; g2.stroke(); g2.strokeStyle = 'rgba(0,0,0,.45)'; g2.lineWidth = LW * 3; g2.stroke(); g2.setLineDash([LW * 9, LW * 6]); g2.strokeStyle = 'rgba(250,240,215,.9)'; g2.lineWidth = LW * 1.6; g2.stroke(); g2.setLineDash([]); // soft band + dashed centre line: the borders were approximate (Kevin 2026-12-08: make them look better)
  g2.font = 'italic 600 ' + (PHONE ? 11 : 14) + 'px system-ui, -apple-system, Segoe UI, sans-serif'; g2.textAlign = 'center'; g2.lineWidth = LW * 3; g2.strokeStyle = 'rgba(0,0,0,.7)'; g2.fillStyle = '#f3ead6';
  const GC = { miwok: '#f3d98a', ohlone: '#9fd6ff', karkin: '#b8f0c0', yokuts: '#f5b3a0' }; // one colour per language group, so each tribe's side of the line is clear
  for (const n of T.names) { g2.fillStyle = GC[n.group] || '#f3ead6'; v.set(n.xz[0], ground(n.xz[0], n.xz[1]) + 30, n.xz[1]).project(cam); if (v.z > 1 || v.z < -1) continue;
    const x = (v.x + 1) / 2 * w, y = (1 - v.y) / 2 * h; if (x < 0 || x > w || y < 0 || y > h) continue;
    if (n.lang) { g2.save(); g2.font = '700 ' + (PHONE ? 12 : 17) + 'px system-ui, -apple-system, Segoe UI, sans-serif'; g2.letterSpacing = '4px'; g2.globalAlpha = .75; g2.strokeText(n.name, x, y); g2.fillText(n.name, x, y); g2.restore(); continue; } // language area (Bay Miwok, Karkin)
    g2.strokeText(n.name, x, y); g2.fillText(n.name, x, y); }
}
function drawShapes() {
  const dpr = Math.min(devicePixelRatio, PHONE ? 3 : 2), w = innerWidth, h = innerHeight;
  const cw = Math.round(w * dpr), ch = Math.round(h * dpr); if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; lastKey = ''; } // resizing clears the canvas, so force a redraw (fractional zoom made this fire every frame)
  if (!cc) return; const { camera, THREE } = cc, v = new THREE.Vector3();
  const key = (sel ? sel.id : '-') + mode + cat + TNOW + window.ccHistYear + camera.matrixWorld.elements.join() + camera.projectionMatrix.elements[0] + w + h; if (key === lastKey) return; lastKey = key; // redraw only when the view changes
  g2.setTransform(dpr, 0, 0, dpr, 0, 0); g2.clearRect(0, 0, w, h); hitAreas = []; dimHits = [];
  pc = pc || camera.clone(); pc.copy(camera); pc.near = 1; pc.far = 1e7; pc.updateProjectionMatrix(); const cam = pc;
  if (below(camera)) return; // looking from under the block
  if (mode === 'hist' && LAY.regions && window.ccHistYear >= 1769) drawRegions(cam, v, w, h); // ranchos and county lines
  if (mode === 'hist' && LAY.tribes && window.ccHistYear >= -5000 && window.ccHistYear <= 1811) drawTribes(cam, v, w, h); // local tribes at Spanish entry (Milliken et al. 2009, fig. 12): the top (and everything drawn on it) is hidden
  const open = !!sel && $('#card').classList.contains('show');
  if (open && (sel.overlays || []).length) drawTransit(cam, v, w, h);
  // areas of interest stay on screen (Kevin 2026-12-05): every 2026 item's site/fire/road area, drawn dimmer when not selected
  const own = new Set(open ? sel.shapes || [] : []);
  const aoi = (mode === 'now' && !$('#card').classList.contains('show') ? NOW : []).filter(d => life(d) > .02).flatMap(d => (d.shapes || []).filter(s => ['site', 'fire', 'road', 'water'].includes(s.kind) && !own.has(s)).map(s => ({ s, a: life(d), d })));
  const order = ['region', 'county', 'area', 'city', 'water', 'hwy', 'road', 'site', 'fire', 'venue', 'toll'], shapes = [...aoi.map(({ s, a, d }) => ({ s, dim: true, a, d })), ...[...own].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind)).map(s => ({ s, d: sel }))];
  const seen = new Set(), placed = [], labels = [];
  for (const { s: sh, dim, a, d: sd } of shapes) {
    if (dim) { const k = sh.label + sh.rings[0][0]; if (seen.has(k)) continue; seen.add(k); } // the same refinery can belong to two items
    g2.globalAlpha = dim ? .55 * (a ?? 1) : 1;
    let pts3 = shapeCache.get(sh); if (!pts3) { pts3 = sh.rings.map(r => r.map(([x, z]) => [x, ground(x, z) + 15, z])); shapeCache.set(sh, pts3); }
    let st = dim && sh.kind === 'road' ? { ...STY.road, s: STY.site.s, w: 3.5 } : STY[sh.kind] || STY.site;
    if (sh.kind === 'site' && sd) { const z = zoneOf(sd); if (z) st = { ...st, ...ZONE[z] }; } // SimCity-style zone colours for development sites (Kevin 2026-12-07)
    g2.beginPath(); let top = null; // faint road sites in the same orange as other sites, not creek blue (Kevin 2026-12-06)
    for (const ring of pts3) { let pen = false;
      let cut = false; const scr = []; (dim ? dimHits : hitAreas).push({ line: !!st.line, pts: scr, d: sd });
      for (const [x, y, z] of ring) { v.set(x, y, z).project(cam); if (v.z > 1 || v.z < -1) { pen = false; cut = true; continue; }
        const sx = (v.x + 1) / 2 * w, sy = (1 - v.y) / 2 * h; pen ? g2.lineTo(sx, sy) : g2.moveTo(sx, sy); pen = true; scr.push([sx, sy]);
        if (sx >= 0 && sx <= w && sy >= 0 && sy <= h && (!top || sy < top[1])) top = [sx, sy]; } // label anchor: topmost on-screen point
      if (!st.line && !cut) g2.closePath(); }
    if (st.f) { g2.fillStyle = st.f === 'hatch' ? hatch : st.f; g2.fill('evenodd'); }
    g2.setLineDash(st.dash || []); g2.lineWidth = LW * (st.w); g2.strokeStyle = 'rgba(0,0,0,.45)'; g2.lineWidth = LW * (st.w + 2); g2.stroke(); g2.lineWidth = LW * (st.w); g2.strokeStyle = st.s; g2.stroke(); g2.setLineDash([]);
    if (!dim && top && (sh.kind !== 'county' || (sh.label && sh.label !== 'Contra Costa County'))) labels.push(() => { // labels go on after every outline, so no line crosses them (Kevin 2026-12-07)
      g2.font = (PHONE ? '600 10px' : '600 12px') + ' system-ui, -apple-system, Segoe UI, sans-serif'; g2.textAlign = 'center'; g2.lineWidth = LW * (3); g2.strokeStyle = 'rgba(0,0,0,.65)';
      const maxW = Math.min(w - 16, PHONE ? 260 : 380), lines = [];
      for (const part of sh.label.replace(/: /, ':\n').replace(/, /g, ',\n').split('\n')) { let cur = ''; // long labels wrap at the colon, then at the width
        for (const wd of part.split(' ')) { const t = cur ? cur + ' ' + wd : wd; if (cur && g2.measureText(t).width > maxW) { lines.push(cur); cur = wd; } else cur = t; } lines.push(cur); }
      const tw2 = Math.max(...lines.map(l => g2.measureText(l).width)) / 2 + 6, lx = Math.min(Math.max(top[0], tw2), w - tw2), lh = PHONE ? 12 : 14, bh = lines.length * lh;
      let ly = Math.max(top[1] - 8 - (lines.length - 1) * lh, 16); // first line's baseline; kept inside the canvas
      for (let k = 0; k < 14 && placed.some(b => ly < b[1] + b[3] && b[1] < ly + bh && Math.abs(b[0] - lx) < b[2] + tw2); k++) ly += lh; placed.push([lx, ly, tw2, bh]); // no overlapping labels
      g2.fillStyle = sh.kind === 'city' ? '#fff' : st.s; lines.forEach((l, i) => { g2.strokeText(l, lx, ly + i * lh); g2.fillText(l, lx, ly + i * lh); }); });
  }
  if (open && sel.counts) drawCounts(sel.counts, cam, v, w, h, labels, placed);
  if (open && sel.alpr && LAY.alpr) drawAlpr(cam, v, w, h);
  g2.globalAlpha = 1; labels.forEach(f => f());
}
// license plate reader cameras on the plate reader stories (Kevin 2026-12-08): OpenStreetMap's ALPR points, Flock pink, other makers grey
let alpr3 = null;
function drawAlpr(cam, v, w, h) {
  alpr3 = alpr3 || LAY.alpr.pts.map(([x, z, f]) => [x, ground(x, z) + 10, z, f]); const r = PHONE ? 2.2 : 2.8;
  for (const f of [0, 1]) { g2.beginPath();
    for (const [x, y, z, ff] of alpr3) { if (ff !== f) continue; v.set(x, y, z).project(cam); if (v.z > 1 || v.z < -1) continue; const sx = (v.x + 1) / 2 * w, sy = (1 - v.y) / 2 * h; if (sx < -5 || sx > w + 5 || sy < -5 || sy > h + 5) continue; g2.moveTo(sx + r, sy); g2.arc(sx, sy, r, 0, Math.PI * 2); }
    g2.fillStyle = f ? '#ff9ec4' : '#c9ced4'; g2.fill(); g2.lineWidth = 1; g2.strokeStyle = 'rgba(0,0,0,.6)'; g2.stroke(); }
}
// people counted per community (Kevin 2026-12-08): a circle on the ground, area proportional to the count, at the middle of each community
function drawCounts(C, cam, v, w, h, labels, placed) {
  for (const c of C) { const R = 95 * Math.sqrt(c.n), [cx, cz] = c.xz; c.ring = c.ring || Array.from({ length: 33 }, (_, i) => { const a = i / 32 * Math.PI * 2, x = cx + R * Math.cos(a), z = cz + R * Math.sin(a); return [x, ground(x, z) + 20, z]; });
    g2.beginPath(); let ok = true, top = null;
    for (const [x, y, z] of c.ring) { v.set(x, y, z).project(cam); if (v.z > 1 || v.z < -1) { ok = false; break; } const sx = (v.x + 1) / 2 * w, sy = (1 - v.y) / 2 * h; g2.lineTo(sx, sy); if (!top || sy < top[1]) top = [sx, sy]; }
    if (!ok) continue; g2.closePath(); g2.fillStyle = 'rgba(200,68,58,.5)'; g2.fill(); g2.lineWidth = LW * 3.5; g2.strokeStyle = 'rgba(0,0,0,.45)'; g2.stroke(); g2.lineWidth = LW * 1.6; g2.strokeStyle = '#ff8a7a'; g2.stroke();
    labels.push(() => { g2.font = (PHONE ? '600 10px' : '600 12px') + ' system-ui, -apple-system, Segoe UI, sans-serif'; g2.textAlign = 'center'; g2.lineWidth = LW * 3; g2.strokeStyle = 'rgba(0,0,0,.7)';
      const t = c.label + ' ' + c.txt, tw = g2.measureText(t).width / 2 + 4, lx = Math.min(Math.max(top[0], tw), w - tw); let ly = Math.max(top[1] - 6, 14);
      for (let k = 0; k < 8 && placed.some(b => ly - 12 < b[1] + b[3] && b[1] < ly + 2 && Math.abs(b[0] - lx) < b[2] + tw); k++) ly -= 13; placed.push([lx, ly - 12, tw, 14]);
      if (lx < 0 || lx > w || ly < 0 || ly > h) return; g2.fillStyle = '#ffd0c8'; g2.strokeText(t, lx, ly); g2.fillText(t, lx, ly); }); }
}
const pinsEl = $('#pins'); let pinEls = new Map();
function below(c) { const p = c.position; return p.y < Math.max(ground(p.x, p.z), 0) + 5; }
function updatePins(rebuild) {
  if (!cc) return;
  const show = (mode === 'now' ? NOW : HISTF.filter(d => hlife(d) > .02).concat(LMS.filter(d => /Mount Diablo$|CA-CCO/.test(d.title) || (d.y0 != null && window.ccHistYear >= d.y0)))).filter(d => d.xz); // sites built after contact are hidden on the pre-colonial map
  if (sel && sel.xz && !show.includes(sel)) show.push(sel);
  if (rebuild) { pinsEl.innerHTML = ''; pinEls = new Map();
    for (const d of show) { const e = document.createElement('div'); e.className = 'pin ' + (d.kind === 'issue' ? 'i' : d.kind === 'landmark' ? 'lm' : 'h') + (d.where === 'area' ? ' area' : '') + (d === sel && $('#card').classList.contains('show') ? ' sel' : '');
      if (colOf(d)) e.style.background = colOf(d); e.title = d.title; e.onclick = () => { select(d); fly(d); }; pinsEl.append(e); pinEls.set(d, e); } }
  const { camera, THREE } = cc, v = new THREE.Vector3(), w = innerWidth, h = innerHeight;
  const hide = below(camera);
  for (const [d, e] of pinEls) { v.set(d.xz[0], ground(d.xz[0], d.xz[1]) + 30, d.xz[1]).project(camera);
    const own = d === sel && $('#card').classList.contains('show') && (d.shapes || []).some(s => s.kind === 'site' || s.kind === 'venue'); // the outline marks it
    const lf = d === sel ? 1 : life(d), on = !hide && !own && lf > .02 && v.z < 1 && v.z > -1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05; e.style.display = on ? '' : 'none'; e.style.opacity = lf;
    if (on) { e.style.left = (v.x + 1) / 2 * w + 'px'; e.style.top = (1 - v.y) / 2 * h + 'px'; } }
}
(function loop() { requestAnimationFrame(loop);
  if (!cc) { try { cc = window.cc || null; if (cc) { updatePins(true); setTimeout(() => { if (sel && $('#card').classList.contains('show')) { fly(sel); regionTerrain((sel.shapes || []).some(s => s.kind === 'region')); } }, 1500); } } catch (e) { } return; }
  if (anim) anim(); cc.camera.updateMatrixWorld(); updatePins(false); drawShapes(); })();

drawTrack(); $('#head').style.display = 'none'; addEventListener('resize', drawTrack);
// redraw the dots whenever the track's width changes (a tab button or the topic picker joining the bar), so none run off the bar (Kevin 2026-12-07)
{ let tw0 = track.clientWidth; new ResizeObserver(() => { const tw = track.clientWidth; if (tw && tw !== tw0) { tw0 = tw; drawTrack(); if (sel && $('#head').style.display !== 'none') setHead(sel); } }).observe(track); }
import('./hist_ground.js'); // History tab (Kevin 2026-12-06): historic creeks and marshes painted into the terrain, not an overlay (historic creeks thread)
