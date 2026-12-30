import { upperGround as ground } from './terrain.js';
// Timeline of history + current issues over the 3D model. Loaded by index.html (<script type="module" src="news.js">), needs window.cc = {camera, controls, THREE}.
// Data: news.json (built by cutout/news/build_news.py). 

const ui = document.createElement('div'); ui.innerHTML = '<div id="pins"></div>\n<div id="card"><button id="x" aria-label="Close">×</button><button id="cpy" aria-label="Copy link" title="Copy link to this story">⧉</button><div id="cbody"></div>\n  <div class="nav"><button id="prev">‹ Earlier</button><button id="next">Later ›</button></div></div>\n<div id="bar">\n  <div id="mode"><button data-m="now" class="on">News</button><button data-m="hist">History</button></div><div id="cat"><button id="keyb" aria-label="Colour key" aria-expanded="false"></button><div id="keym" role="menu"></div><button id="layb" aria-label="Map layers" aria-expanded="false">Layers</button><div id="laym" role="menu"></div></div>\n  <div id="track"><div id="rail"></div><div id="dots"></div><div id="head"><div id="yr"></div></div><div id="now"><b></b></div></div>\n</div>'; document.body.append(...ui.children);

const $ = s => document.querySelector(s);
const data = await window.cc.loadJSON('news.json');
for (const item of data.items) {
  if (item.shapes) item.shapes = item.shapes.map(shape => typeof shape === 'number' ? structuredClone(data.sharedShapes[shape]) : shape);
}
delete data.sharedShapes;
// Layers menu: labels, town boundaries and the story overlays can each be turned off; saved in this browser
window.ccLayers = Object.assign({ towns: true, rail: false, creeks: false, freeways: false, dots: true, areas: true, sites: true, tribes: true, ranchos: true, oldmaps: true }, (() => { try { const o = JSON.parse(localStorage.getItem('cc-layers2') || '{}'); return o; } catch (e) { return {}; } })());
window.ccLabels = window.ccLayers.towns; // town names go with town boundaries
const ALL = data.items, HIST = ALL.filter(d => d.kind === 'history'), NOWALL = ALL.filter(d => d.kind === 'issue');
let NOW = NOWALL, cat = ''; // interest category filter; categories.json
const CATS = await window.cc.loadJSON('categories.json').catch(() => null);
const catsOf = d => !CATS ? [] : CATS.tags[d.id] || d.cats || CATS.topics[d.topic] || [];
const inCat = (d, c) => !c || catsOf(d).includes(c);
const CCOL = Object.fromEntries((CATS ? CATS.categories : []).map(c => [c[0], c[2]]));
// History colours: events grouped by their dataset category
const HGROUPS = [['native', 'Native peoples', '#e8a75a', ['indigenous']], ['colonial', 'Spanish and Mexican era', '#d0644a', ['mission', 'rancho', 'exploration']],
  ['towns', 'Towns and settlement', '#f1e3b3', ['town', 'settlement', 'firsts']], ['transport', 'Railroads and transport', '#4ea3ff', ['railroad', 'transport']],
  ['work', 'Farms, mines and industry', '#ffd23f', ['agriculture', 'industry', 'mining', 'land_use']], ['nature', 'Land, water and parks', '#3ddc84', ['landscape', 'water', 'parks', 'mount_diablo']],
  ['disasters', 'Earthquakes, fires, floods and drought', '#ff7a1a', ['disaster_quake', 'disaster_flood', 'disaster_drought', 'disaster_fire']], ['war', 'War', '#9aa9bb', ['war']],
  ['society', 'People, rights and government', '#b98cff', ['civil_rights', 'people', 'culture', 'government']]];
const HG_OF = Object.fromEntries(HGROUPS.flatMap(([g, , , cs]) => cs.map(c => [c, g]))), HG_COL = Object.fromEntries(HGROUPS.map(g => [g[0], g[2]]));
const hgOf = d => HG_OF[d.cat] || 'towns';
let hcat = '', HISTF = HIST;
const colOf = d => { if (d.kind === 'history') return HG_COL[hgOf(d)] || ''; if (d.kind !== 'issue') return ''; const cs = catsOf(d); return CCOL[cat && cs.includes(cat) ? cat : cs[0]] || ''; }; // dot colour by topic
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
  hist: { k: [-10000000, -113000, -13000, 1500, 1769, 1850, 1900, 1950, 2000, 2026], f: [0, .02, .07, .21, .26, .43, .59, .76, .92, 1],
    ticks: [[-10000000, '10 Ma', 'minor'], [-63000, 'Ice Age'], [-5000, 'Native homelands'], [1769, '1769'], [1850, '1850', 'minor'], [1900, '1900'], [1950, '1950'], [2000, '2000'], [2026, 'Today', 'minor']] } };
// History dial year for the History ground: window.ccHistYear + a 'histyear' event, fired on scrub, on a History story tap and on entering History (null on leaving)
const yAt = fx => { const { k, f } = SC[mode]; for (let i = 1; i < k.length; i++) if (fx <= f[i]) return k[i - 1] + (k[i] - k[i - 1]) * (fx - f[i - 1]) / ((f[i] - f[i - 1]) || 1); return k[k.length - 1]; };
function histYear(y) { if (window.ccHistYear === y) return; const was = window.ccHistYear < 1769; window.ccHistYear = y; dispatchEvent(new CustomEvent('histyear', { detail: y })); if (mode === 'hist' && was !== (y < 1769)) updatePins(true); }
const pos = y => { const { k, f } = SC[mode]; if (y <= k[0]) return 0; for (let i = 1; i < k.length; i++) if (y <= k[i]) return f[i - 1] + (f[i] - f[i - 1]) * (y - k[i - 1]) / (k[i] - k[i - 1]); return 1; };
// story lifespans: full strength on the day published, fading to nothing when its lifespan ('life', days) ends.
// The "|" on the News timeline (#now) is the moment shown: dots and pins take each story's strength at that moment. Drag the track to move it.
const yOfDate = t => { const y0 = new Date(t.getFullYear(), 0, 1); return t.getFullYear() + Math.floor((t - y0) / 864e5) / 365; };
let TNOW = yOfDate(new Date());
// History: scrubbing moves the "|" freely, never snaps to an event; each event appears at its date and fades over 6% of the track
const RANY = 1823, RANEND = 1899; // first grant, and the first map sheet that prints the ranchos itself
// the History years in which each overlay is drawn; the Layers list shows a row only in those years
const HAS = { tribes: Y => Y >= -5000 && Y <= 1811, towns: Y => Y >= window.ccTownsFrom, ranchos: Y => Y >= RANY && Y < 1947, sheets: Y => Y >= 1895 && Y < 1947, oldmaps: Y => Y >= 1868 && Y < 1947 }; // ccTownsFrom: bounds.js
const hlife = d => { const H = window.ccHistYear; if (H == null || d.kind !== 'history') return 1; const p = pos(H), a = pos(d.y), b = pos(d.y2 && d.y2 > d.y ? d.y2 : d.y);
  if (H >= RANY && (d.y2 || d.y) < RANY) return 0; // the rancho years show their own events, not the missions' (tapping one of those would turn the ranchos off)
  return p < a - .001 ? 0 : p <= b ? 1 : Math.max(0, 1 - (p - b) / .06); };
const life = d => { if (d.kind === 'history') return hlife(d); if (d.kind !== 'issue' || !d.life) return 1; const age = (TNOW - d.y) * 365; return age < -.5 ? 0 : Math.max(0, 1 - age / d.life); };
// y is a calendar year; negative = BCE
const agoTxt = y => { const a = 2026 - y, r = a >= 1e6 ? Math.round(a / 1e5) / 10 + ' million' : (a >= 2e4 ? Math.round(a / 1000) * 1000 : Math.round(a / 100) * 100).toLocaleString(); return 'about ' + r + ' years ago'; };
const fmtY = y => y < 0 ? (y <= -20000 ? agoTxt(y) : Math.round(-y).toLocaleString().replace(/,/g, '') + ' BCE · ' + agoTxt(y)) : String(Math.floor(y));
const spanY = d => { if (!(d.y2 > d.y)) return fmtY(d.y); if (d.y <= -20000) return agoTxt(d.y).replace(' years ago', '') + '–' + agoTxt(d.y2).replace('about ', ''); const f = y => y < 0 ? Math.round(-y) + ' BCE' : (d.y < 0 ? Math.floor(y) + ' CE' : String(Math.floor(y))); return f(d.y) + '–' + f(d.y2) + (d.y < 0 ? ' · ' + agoTxt(d.y) : ''); };
const fmtDate = d => { if (d.kind === 'landmark') return d.reg + (d.when ? ' · ' + d.when : ''); if (d.kind === 'history') return d.undated ? 'Not dated' : d.span ? spanY(d) : d.y < 0 ? fmtY(d.y) : d.date + (d.y2 && d.y2 !== d.y ? '–' + d.y2 : '');
  const [y, m, dd] = d.date.split('-'); return MON[+m - 1] + ' ' + +dd + ', ' + y; };

const track = $('#track'), dotsEl = $('#dots');
function drawTrack() {
  dotsEl.innerHTML = '';
  for (const [y, t, c] of SC[mode].ticks) { const e = document.createElement('div'); e.className = 'tick ' + (c || ''); e.style.left = pos(y) * 100 + '%'; e.textContent = t; dotsEl.append(e); }
  { let end = -1e9; for (const e of dotsEl.querySelectorAll('.tick')) { if (getComputedStyle(e).display === 'none') continue; const r = e.getBoundingClientRect(); if (r.left < end + 6) e.classList.add('hide'); else end = r.right; } } // a label that would run into the one before it is left out
  // History: every dot is its own tap target; dots that would overlap fan out upward into lanes.
  // News: a thin vertical line per date standing on the rail, on whole screen pixels so it stays sharp; stories of the same date share its height
  const tw = track.clientWidth || 800, small = innerWidth < 700, gap = small ? 8 : 10, step = small ? 5 : 7, top0 = small ? 19 : 31, ends = [-99, -99, -99, -99];
  dotEls = new Map();
  const H = small ? 14 : 20, same = new Map(), px = v => Math.round(v * devicePixelRatio) / devicePixelRatio; if (mode === 'now') for (const d of list) same.set(d.date, [...(same.get(d.date) || []), d]);
  for (const g of same.values()) g.forEach((d, i) => { const e = document.createElement('div'), h = H / g.length; e.className = 'dot i' + (d === sel ? ' on' : ''); e.style.left = px(pos(d.y) * tw - .5) + 'px'; e.style.top = top0 - H + i * h + 'px'; e.style.height = h + 'px'; if (colOf(d)) e.style.background = colOf(d);
    e._d = d; dotsEl.append(e); dotEls.set(d, e); });
  if (mode !== 'now') for (const d of list) { const x = pos(d.y) * tw; let lane = ends.findIndex(v => x - v >= gap); if (lane < 0) lane = ends.indexOf(Math.min(...ends)); ends[lane] = x;
    const e = document.createElement('div'); e.className = 'dot ' + (d.kind === 'issue' ? 'i' : 'h') + (d.who ? ' who' : '') + (d === sel ? ' on' : ''); e.style.left = x + 'px'; e.style.top = top0 - lane * step + 'px'; if (colOf(d)) e.style.background = colOf(d);
    e._d = d; dotsEl.append(e); dotEls.set(d, e); }
  if (mode === 'hist') for (const q of window.ccHistEras || []) { const e = document.createElement('div'); e.className = 'mapt'; e.style.left = pos(q.y) * 100 + '%'; e.title = q.label + ' (' + (q.y < 0 ? fmtY(q.y) : q.y) + ')'; dotsEl.append(e); } // base map changes
  setNow(mode === 'hist' ? window.ccHistYear ?? 1700 : TNOW); // History opens at 1700, before Spanish contact
}
addEventListener('histeras', () => drawTrack());
// quiet era title top left in History: the era of the latest event at or before the dial, from the events' own era names
const ERAS = (() => { const m = new Map(); for (const d of data.items) if (d.kind === 'history' && d.era && !m.has(d.era)) m.set(d.era, +d.y); for (const d of data.items) if (d.kind === 'history' && d.era && +d.y < m.get(d.era)) m.set(d.era, +d.y); return [...m].sort((a, b) => a[1] - b[1]); })();
function eraTitle(y) { const el = document.getElementById('era'); if (!el) return; if (mode !== 'hist' || y == null) { el.style.display = 'none'; return; }
  let e = ERAS[0]; for (const q of ERAS) if (q[1] <= y) e = q;
  const [t, sub] = e[0].split(/\s*[(:]\s*/); const E = s => String(s).replace(/[&<>"]/g, c => '&#' + c.charCodeAt(0) + ';'); el.innerHTML = `<b>${E(t)}</b><span>${y < 1769 ? (y < -200000 ? agoTxt(y) : y < -9700 ? 'before 9700 BCE' : 'before 1769') : Math.round(y)}${sub ? ' · ' + E(sub.replace(/\)$/, '')) : ''}</span>`; el.style.display = ''; }
function setNow(y) { const nw = $('#now'); nw.style.display = mode === 'now' || mode === 'hist' ? '' : 'none'; nw.style.left = pos(y) * 100 + '%';
  if (mode === 'hist') { histYear(y); nw.firstChild.textContent = y < -200000 ? 'Deep time' : y < -9700 ? 'Ice Age' : y < 1769 ? 'Native homelands' : String(Math.round(y)); eraTitle(y); }
  else { eraTitle(null); TNOW = y; const t = new Date(Math.floor(y), 0, 1 + Math.round((y % 1) * 365)); nw.firstChild.textContent = MON[t.getMonth()] + ' ' + t.getDate() + ', ' + t.getFullYear(); }
  for (const [d, e] of dotEls) e.style.opacity = d === sel ? 1 : Math.max(mode === 'hist' ? .42 : .35, life(d)); lastKey = ''; if (mode === 'hist') updatePins(true); }
let dotEls = new Map();
// the mark under the pointer: the News lines stand closer together than a fingertip, so the nearest one counts, not the topmost
function dotAt(e) { const t = e.target.closest?.('.dot'); if (!t || !t._d || mode !== 'now') return t; let best = t, bd = Infinity;
  for (const o of dotEls.values()) { const r = o.getBoundingClientRect(), dy = Math.max(r.top - e.clientY, e.clientY - r.bottom, 0), d = Math.abs(r.left + r.width / 2 - e.clientX) + dy * .1; if (d < bd) { bd = d; best = o; } } return best; }
function clearSel() { sel = null; $('#card').classList.remove('show'); regionTerrain(false); $('#head').style.display = 'none'; for (const e of dotEls.values()) e.classList.remove('on'); }
function setHead(d) { $('#head').style.display = ''; for (const [k, e] of dotEls) e.classList.toggle('on', k === d); const x = pos(d.y) * 100; $('#head').style.left = x + '%'; $('#yr').textContent = d.kind === 'issue' ? MON[+d.date.slice(5, 7) - 1] + ' ' + +d.date.slice(8, 10) + ', ' + d.date.slice(0, 4) : fmtY(d.y);
  const tw = track.clientWidth, px = pos(d.y) * tw, hw = $('#yr').offsetWidth / 2; $('#yr').style.transform = `translateX(calc(-50% + ${Math.min(0, tw - px - hw) + Math.max(0, hw - px)}px))`; } // date label kept on the track
let dragging = false;
let picked = null; // scrubbing only selects a story when the pointer is on or next to its dot (an empty stretch of the track selects nothing)
const pick = e => { const r = track.getBoundingClientRect(), fx = (e.clientX - r.left) / r.width;
  if (mode === 'now') { const { k } = SC.now; setNow(k[0] + (k[1] - k[0]) * Math.max(0, Math.min(1, fx))); return; } // News: dragging the track moves the "|"
  if (sel) clearSel(); setNow(yAt(Math.max(0, Math.min(1, fx)))); }; // moving the dial closes the open event, so the card, the white marker and the map never show different years; History: the "|" moves freely; tap a dot or pin to open an event
track.addEventListener('pointerdown', e => {
  // On a narrow History dial the expanded touch targets of story dots
  // overlap the year labels. Keep the bottom of the scale for scrubbing.
  const scale = mode === 'hist' && e.pointerType === 'touch' &&
    e.clientY >= track.getBoundingClientRect().bottom - 10;
  const dot = !scale && dotAt(e);
  if (dot) { e.stopPropagation(); select(dot._d); fly(dot._d); return; } dragging = true; track.classList.add('scrub'); track.setPointerCapture(e.pointerId); pick(e); });
track.addEventListener('pointermove', e => dragging && pick(e));
track.addEventListener('pointerup', () => { if (dragging && mode === 'hist' && window.ccHistEras && window.ccHistYear != null) { const tw = track.clientWidth, px = pos(window.ccHistYear) * tw; let b = null; for (const q of window.ccHistEras) { const d = Math.abs(pos(q.y) * tw - px); if (d <= (PHONE ? 10 : 7) && (!b || d < b[0])) b = [d, q.y]; } if (b) setNow(b[1]); } /* released next to a map tick: the dial lands on it */ dragging = false; track.classList.remove('scrub'); if (picked) fly(picked); picked = null; });
for (const b of document.querySelectorAll('#mode button')) b.onclick = () => {
  if (extTab) leaveExt();
  mode = b.dataset.m; list = mode === 'now' ? NOW : HISTF; document.querySelectorAll('#mode button').forEach(x => x.classList.toggle('on', x === b));
  clearSel(); drawTrack(); lastKey = ''; if (mode !== 'hist') histYear(null); updatePins(true); catVis(); window.ccWhole?.(); }; // a new tab starts from the whole county, not where the last story left the camera // no story opens until its dot or pin is tapped
// ---- tab API for other modules (e.g. calendar.js): window.ccTabs.add({ id, label, enter(slot), leave() })
// Optional: menu() returns the rows of its drop-down, [[id, label, colour, count, chosen]], or a promise of them, and choose(id) shows one of them
// ('' = all of them), also before the tab is open. needs: true = a press on the tab only opens the drop-down.
// A module tab gets the bar's middle area (slot) while active; News/History hide their pins, card, outlines and track.
let extTab = null; const tabs = new Map(), slot = document.createElement('div'); slot.id = 'tabslot'; slot.style.cssText = 'flex:1;height:100%;position:relative;display:none'; $('#mode').parentNode.append(slot);
function leaveExt() { const t = extTab; extTab = null; try { t.leave && t.leave(); } catch (e) { console.error(e); }
  slot.style.display = 'none'; slot.innerHTML = ''; track.style.display = ''; catVis(); $('#pins').style.display = ''; lastKey = ''; }
window.ccTabs = { add(t) { if (tabs.has(t.id)) return; tabs.set(t.id, t); const b = document.createElement('button'); b.dataset.tab = t.id; b.textContent = t.label; $('#mode').append(b);
  b.onclick = () => { if (extTab === t) return; if (extTab) leaveExt();
    document.querySelectorAll('#mode button').forEach(x => x.classList.toggle('on', x === b));
    $('#card').classList.remove('show'); regionTerrain(false); histYear(null); eraTitle(null); track.style.display = 'none'; $('#pins').style.display = 'none'; if (U.reset) U.reset();
    slot.style.display = ''; extTab = t; catVis(); try { t.enter && t.enter(slot); } catch (e) { console.error(e); } }; },
  get active() { return extTab ? extTab.id : mode === 'now' ? 'news' : 'history'; } };
// interest categories: one picker; only categories with stories are listed, with counts
const catSel = $('#cat');
{ const mq = matchMedia('(max-width: 700px)'), place = () => mq.matches ? document.body.append(catSel) : $('#bar').prepend(catSel); place(); mq.addEventListener('change', place); } // phones: top-right corner, out of the narrow bar
function catVis() { catSel.style.display = (mode === 'hist' || CATS) && !extTab ? '' : 'none'; if (window.ccKeyPaint) window.ccKeyPaint(); }
let topicRows, setTopic; // the same list, for the drop-down under News
// colour key: a Key button opens the list of topic colours; pick one to show only that topic, or All
{ const kb = $('#keyb'), km = $('#keym'), esc2 = t => String(t).replace(/[&<>"]/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[m]);
  const rowsNow = () => { const on = NOWALL.filter(d => life(d) > .02), n = c => on.filter(d => inCat(d, c)).length, R = (CATS ? CATS.categories : []).filter(([c]) => n(c)).map(([c, l, col]) => [c, l, col, n(c)]);
    return [['', 'All topics', null, on.length], ...R]; };
  const rowsHist = () => { const n = g => HIST.filter(d => hgOf(d) === g).length; return [['', 'All history', null, HIST.length]].concat(HGROUPS.filter(([g]) => n(g)).map(([g, l, col]) => [g, l, col, n(g)])); };
  topicRows = rowsNow; const cur = () => mode === 'hist' ? hcat : cat;
  const paint = () => { const rows = mode === 'hist' ? rowsHist() : rowsNow(), c0 = cur(), r = rows.find(r => r[0] === c0) || rows[0]; kb.innerHTML = `<i class="sw${r[2] ? '' : ' all'}"${r[2] ? ` style="background:${r[2]}"` : ''}></i>${c0 ? esc2(r[1]) : 'Key'}`;
    km.innerHTML = rows.map(([c, l, col, k]) => `<button role="menuitemradio" aria-checked="${c === c0}" data-c="${c}" class="${c === c0 ? 'on' : ''}"><i class="sw${col ? '' : ' all'}"${col ? ` style="background:${col}"` : ''}></i>${esc2(l)}<em>${k}</em></button>`).join(''); };
  const shut = () => { catSel.classList.remove('open'); kb.setAttribute('aria-expanded', 'false'); };
  kb.onclick = e => { e.stopPropagation(); paint(); const o = catSel.classList.toggle('open'); kb.setAttribute('aria-expanded', o); };
  km.onclick = e => { const b = e.target.closest('button'); if (!b) return; e.stopPropagation(); setTopic(b.dataset.c); };
  setTopic = c => {
    if (mode === 'hist') { hcat = c; HISTF = HIST.filter(d => (!c || hgOf(d) === c)); list = HISTF; }
    else { cat = c; NOW = NOWALL.filter(d => inCat(d, c)); list = NOW; }
    clearSel(); drawTrack(); lastKey = ''; updatePins(true); paint(); shut(); };
  addEventListener('pointerdown', e => { if (!e.target.closest('#cat')) shut(); }, true); addEventListener('keydown', e => { if (e.key === 'Escape') shut(); });
  window.ccKeyPaint = paint; paint(); }
catVis();
// Layers button beside Key: turns dots and overlays on and off. News and History each have their own list, and History lists only what the dial's year can show
{

  const lb = $('#layb'), lm = $('#laym');
  const NEWS_ROWS = [['dots', 'Story dots'], ['areas', 'Story outlines'], ['towns', 'Town names and boundaries'], ['rail', 'BART, train and bus lines'], ['creeks', 'Creeks and shoreline'], ['freeways', 'Freeways']];
  const histRows = Y => [HIST.some(d => d.xz && hlife(d) > .02) && ['dots', 'Event dots'], HAS.tribes(Y) && ['towns', 'Tribe names and boundaries'], HAS.towns(Y) && ['towns', 'Town names and boundaries'],
    ['sites', 'Historic sites'], HAS.ranchos(Y) && ['ranchos', 'Ranchos'], HAS.oldmaps(Y) && ['oldmaps', 'Old map lines']].filter(Boolean);
  let shown = '';
  const paint = () => { const rows = mode === 'hist' ? histRows(window.ccHistYear ?? 1700) : NEWS_ROWS;
    const html = rows.map(([k, l]) => `<button role="menuitemcheckbox" aria-checked="${window.ccLayers[k]}" data-k="${k}" class="${window.ccLayers[k] ? 'on' : ''}">${l}<em>${window.ccLayers[k] ? 'on' : 'off'}</em></button>`).join('');
    if (html !== shown) lm.innerHTML = shown = html; };
  lb.onclick = e => { e.stopPropagation(); paint(); catSel.classList.remove('open'); const o = catSel.classList.toggle('lopen'); lb.setAttribute('aria-expanded', o); };
  lm.onclick = e => { const b = e.target.closest('button'); if (!b) return; e.stopPropagation(); const k = b.dataset.k; window.ccLayers[k] = !window.ccLayers[k]; window.ccLabels = window.ccLayers.towns; dispatchEvent(new Event('cclayers'));
    try { localStorage.setItem('cc-layers2', JSON.stringify(window.ccLayers)); } catch (e) { } paint(); lastKey = ''; try { updatePins(true); } catch (e) { } if (cc) cc.controls.dispatchEvent({ type: 'change' }); };
  addEventListener('pointerdown', e => { if (!e.target.closest('#cat')) { catSel.classList.remove('lopen'); lb.setAttribute('aria-expanded', 'false'); } }, true);
  addEventListener('histyear', () => { if (catSel.classList.contains('lopen')) paint(); }); // the dial moved, or the tab changed, with the list open
  $('#keyb').addEventListener('click', () => catSel.classList.remove('lopen')); paint(); }
{
  const md = $('#mode'); if (md) document.body.append(md);
  const tip = document.createElement('div'); tip.id = 'tip'; document.body.append(tip);

  const era = document.createElement('div'); era.id = 'era'; era.style.display = 'none'; document.body.append(era);
  for (const [id, k, t] of [['stl', 'ArrowLeft', '‹'], ['str', 'ArrowRight', '›']]) { const b = document.createElement('button'); b.id = id; b.className = 'stp'; b.textContent = t; b.setAttribute('aria-label', k === 'ArrowLeft' ? 'Previous event' : 'Next event');
    b.onclick = e => { e.stopPropagation(); dispatchEvent(new KeyboardEvent('keydown', { key: k })); }; k === 'ArrowLeft' ? track.before(b) : track.after(b); }
  for (const e of document.querySelectorAll('#dots .dot')) e.removeAttribute('title');
  const over = e => { const dt = dotAt(e); if (!dt || !dt._d || e.pointerType === 'touch') { tip.style.display = 'none'; return; }
    const r = dt.getBoundingClientRect(), d = dt._d; tip.textContent = (d.kind === 'issue' ? fmtDate(d) + ' · ' : '') + d.title; tip.style.left = Math.min(innerWidth - 150, Math.max(150, r.left + r.width / 2)) + 'px'; tip.style.top = (r.top - 40) + 'px'; tip.style.display = 'block'; }; addEventListener('pointerover', over); dotsEl.addEventListener('pointermove', over); }
window.dispatchEvent(new Event('cctabs-ready'));

// ---- card
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// the place a story is about, for the card's chip: its own site/venue label, else its town, else the county
function placeOf(d) {
  if (d.kind === 'landmark') return d.addr || d.title;
  const sh = d.shapes || []; if (sh.filter(s => s.kind === 'road').length > 2 || sh.some(s => s.kind === 'region')) return sh.some(s => /Bridge/.test(s.label || '')) ? 'Bay Area bridges' : 'Bay Area';
  const pick = k => (sh.find(s => k.includes(s.kind) && s.label) || {}).label;
  return pick(['site', 'fire', 'road', 'water', 'toll']) || pick(['area', 'city']) || pick(['venue']) || (d.where === 'county' || sh.some(s => s.kind === 'county') ? 'Contra Costa County' : d.kind === 'history' ? 'Approximate area' : 'On the map');
}
function select(d) { dispatchEvent(new Event('ccselect'));
  if (!d) return; sel = d; if (d.kind === 'landmark') { $('#head').style.display = 'none'; for (const e of dotEls.values()) e.classList.remove('on'); } else setHead(d); if (mode === 'hist' && d.kind === 'history') setNow(d.y);
  const isI = d.kind === 'issue', S = d.src || {}, sents = ((d.text || '').match(/(?:[^.!?]|[.!?](?=[^\s.!?]))+(?:[.!?]+(?=\s|$)|$)/g) || []).reduce((o, t) => { if (o.length && (/\b(Mt|Mr|Mrs|Ms|Lt|Sgt|Gov|Sen|Rep|Ft|Supv|Props?|No|Nos|St|Ave|Blvd|Rd|Dr|Inc|Co|Corp|Jr|Sr|U\.S|a\.m|p\.m)\.$/i.test(o[o.length - 1].trim()) || /^\s*[0-9a-z]/.test(t))) o[o.length - 1] += t; else o.push(t); return o; }, []), lead = sents.slice(0, 2).join(' ').trim(), rest = sents.slice(2).join(' ').trim();
  const q = !isI && d.quote ? `<blockquote>“${esc(d.quote)}”</blockquote>` : '', facts = (d.facts || []).length ? `<div class="facts">${d.facts.map(f => `<span>${esc(f)}</span>`).join('')}</div>` : '';
  const srcName = S.name === 'Wikipedia' ? 'Wikipedia' : S.name || 'source';
  // card layout: eyebrow = topic · source, headline links to the article, date + a place chip that re-centres the map,
  // a 2-sentence summary (rest under More), facts only when the story lists them, the source as a clear button, other coverage under Related
  $('#cbody').innerHTML = `<div class="k"><i style="background:${isI ? colOf(d) || 'var(--issue)' : colOf(d) || 'var(--hist)'}"></i><span>${d.who ? '<b class="who">' + esc(d.who) + '</b> · ' : ''}${esc(isI ? d.cat : d.era)}${S.name ? ' · ' + esc(srcName) : ''}</span></div>
    <h2>${S.url ? `<a class="hl" href="${esc(S.url)}" target="_blank" rel="noopener">${esc(d.title)}</a>` : esc(d.title)}</h2>
    <div class="m"><span class="dt">${esc(fmtDate(d))}</span><button class="chip" title="Show on the map">◎ ${esc(placeOf(d))}</button></div>
    <div class="more">${lead ? `<p>${esc(lead)}</p>` : ''}${rest ? `<p class="rest">${esc(rest)}</p><button class="mo">More</button>` : ''}${q}${(d.shapes || []).some(s => s.desc) ? '<ul class="zn">' + (d.shapes || []).filter(s => s.desc).map(s => `<li><b>${esc(s.label)}</b> ${esc(s.desc)}</li>`).join('') + '</ul>' : ''}${facts}
    ${S.url ? `<a class="srcb" href="${esc(S.url)}" target="_blank" rel="noopener">Read in ${esc(srcName)} <b>↗</b></a>` : ''}
    ${(d.more || []).length ? `<div class="rel"><div class="rk">Related</div>${d.more.map(m => `<a href="${esc(m.url)}" target="_blank" rel="noopener">${esc(m.name)} · ${esc(m.title)} ↗</a>`).join('')}</div>` : ''}</div>`;
  $('#cbody .chip').onclick = e => { e.stopPropagation(); fly(d); };
  if (window.ccComments) window.ccComments($('#cbody'), d); // comments under the story (guestbook.js)
  const mo = $('#cbody .mo'); if (mo) mo.onclick = e => { e.stopPropagation(); const r = $('#cbody .rest'), o = r.classList.toggle('open'); mo.textContent = o ? 'Less' : 'More'; };
  $('#card').classList.add('show'); $('#card').classList.add('mini'); $('#card').scrollTop = 0; lastKey = ''; updatePins(true); regionTerrain((d.shapes || []).some(s => s.kind === 'region'));
}
$('#cpy').onclick = e => { e.stopPropagation(); if (!sel || !sel.id) return; const u = location.href.split('#')[0] + '#s=' + encodeURIComponent(sel.id);
  (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(() => { $('#cpy').textContent = '✓'; setTimeout(() => $('#cpy').textContent = '⧉', 1200); }, () => { try { history.replaceState(null, '', u); } catch (e) { } }); };
$('#x').onclick = e => { e.stopPropagation(); clearSel(); lastKey = ''; updatePins(true); }; // closing the card also clears that article's visuals
// phones: the card opens as a short strip (topic, title, date); tap it for the summary and source
let swiped = false;
$('#card').addEventListener('click', e => { if (swiped) { swiped = false; return; } if (innerWidth < 700 && !e.target.closest('a,button')) $('#card').classList.toggle('mini'); });
// next/previous story with a slide: buttons, arrow keys and a left/right swipe or drag on the card
const card = $('#card'), EASE = 'transform .2s ease, opacity .2s ease';
let sliding = false;
function step(k) {
  if (sel && sel.kind === 'landmark') { card.style.transition = EASE; card.style.transform = ''; card.style.opacity = ''; return; }
  const i = list.indexOf(sel), j = Math.max(0, Math.min(list.length - 1, i + k)), d = list[j];
  if (!d || j === i || sliding) { card.style.transition = EASE; card.style.transform = ''; card.style.opacity = ''; return; } // at the ends it springs back
  sliding = true; const W2 = card.offsetWidth + 40;
  card.style.transition = EASE; card.style.transform = `translateX(${-k * W2}px)`; card.style.opacity = '0';
  setTimeout(() => { const mini = card.classList.contains('mini'); select(d); fly(d); if (!mini) card.classList.remove('mini');
    card.style.transition = 'none'; card.style.transform = `translateX(${k * W2}px)`; card.offsetWidth;
    card.style.transition = EASE; card.style.transform = ''; card.style.opacity = ''; setTimeout(() => { sliding = false; }, 210); }, 200); }
$('#prev').onclick = e => { e.stopPropagation(); step(-1); }; $('#next').onclick = e => { e.stopPropagation(); step(1); };
// keys: left/right = previous/next event (from the "|" when none is open, or from a site card), Escape closes the open card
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
let anim = null;
const DIABLO = [6485, 1173, 3266]; // Mount Diablo summit, scene coords (UTM 595485 E, 4193223 N)
// frame the story's own site/fire/road/area when it has one (the town outline stays drawn around it), with at least ~1 km around it
const ptsOf = d => { const sh = d.shapes || [], core = sh.filter(s => ['site', 'fire', 'road', 'water', 'area', 'venue', 'toll'].includes(s.kind));
  if (!core.length || sh.some(s => s.kind === 'county')) return sh.flatMap(s => s.rings.flat()); // countywide stories frame the county
  const p = core.flatMap(s => s.rings.flat()), xs = p.map(q => q[0]), zs = p.map(q => q[1]), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2, r = Math.max(450, (Math.max(...xs) - Math.min(...xs)) * .6, (Math.max(...zs) - Math.min(...zs)) * .6);
  return [...p, [cx - r, cz - r], [cx + r, cz - r], [cx - r, cz + r], [cx + r, cz + r]]; };
// Composition: issue at screen centre, Mount Diablo at top centre, zoom to fit the affected area.
function framing(d) {
  const { camera, THREE } = cc, rtm = d.view === 'transit' && (d.shapes || []).some(s => s.kind === 'region');
  // Measure RTM: frame the funded routes so they fill the screen, with Mount Diablo somewhere in view; not the whole counties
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
  let u = new THREE.Vector3(D.x - fx, 0, D.z - fz); const whole = (d.shapes || []).some(s => s.kind === 'county'); if (u.length() < 4000 || whole) u.set(0, 0, -1); // near the summit or whole county: look north from the south
  u.normalize();
  const vf = camera.fov * Math.PI / 360, hf = Math.atan(Math.tan(vf) * camera.aspect), L0 = whole ? Math.max(halfW * 1.1 / Math.tan(hf), halfH * .95 / Math.tan(vf)) : R * .9 / Math.tan(Math.min(vf, hf)); // the county is wide: fit it across the screen
  if (pts.length) { // angled view, the story's own areas fill the free part of the screen, Mount Diablo in view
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
  // the rancho years: an event slides the map over without turning it, and keeps a wide view, so the ranchos round it stay on screen
  if (mode === 'hist' && d.y >= RANY && d.y < RANEND) { p1.copy(t1).add(camera.position.clone().sub(controls.target).setLength((window.ccHome?.r || 60000) * .5)); }
  if (!fitted && innerWidth < 700 && $('#card').classList.contains('show')) { const dist = p1.distanceTo(t1); // phones: keep the spot above the card
    const hz = p1.clone().sub(t1).setY(0).normalize(); t1.addScaledVector(hz, dist * .05); p1.addScaledVector(hz, dist * .05); }
  if (!fitted && innerWidth >= 700 && $('#card').classList.contains('show')) { // desktop: centre the spot in the space left of the card
    const dist = p1.distanceTo(t1), mpp = 2 * dist * Math.tan(camera.fov * Math.PI / 360) / innerHeight, shift = ($('#card').offsetWidth + 12) / 2 * mpp;
    const fwd = t1.clone().sub(p1).normalize(), right = new THREE.Vector3().crossVectors(fwd, camera.up).normalize();
    t1.addScaledVector(right, shift); p1.addScaledVector(right, shift); }
  const p0 = camera.position.clone(), t0 = controls.target.clone(), T = performance.now(); window.ccAhead?.(p1, t1);
  anim = () => { let u = Math.min(1, (performance.now() - T) / 1600); u = u < .5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2;
    camera.position.lerpVectors(p0, p1, u); controls.target.lerpVectors(t0, t1, u); controls.update(); if (u >= 1) anim = null; };
}
// ---- outlines of the affected areas, drawn on a 2D canvas over the model
// phones: use the screen's real pixels for the outline canvas and thinner lines, since iPhones draw 1 CSS px as 3 pixels
const PHONE = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 900, LW = PHONE ? .4 : 1, HALO = PHONE ? 1.8 : 3; // LW: every map line, thinner on a phone, whose screen draws finer lines; HALO: the dark edge round names
let pc = null; // projection camera with a far plane that never clips the outlines (the page fits its own far plane to the block)
const U = window.ccOver || (window.ccOver = (() => { const cv = document.createElement('canvas'); cv.id = 'bounds'; Object.assign(cv.style, { position: 'fixed', inset: '0', width: '100%', height: '100%', pointerEvents: 'none', zIndex: 18 });
  document.body.append(cv); return { cv, g2: cv.getContext('2d') }; })());
const { cv, g2 } = U; // shared with bounds.js, which draws the town lines and names on it first
// development sites in SimCity zone colours: residential green, commercial blue, industrial yellow (other sites stay orange)
const ZONE = { res: { s: '#4cd964', f: 'rgba(76,217,100,.24)' }, com: { s: '#4f8dff', f: 'rgba(79,141,255,.24)' }, ind: { s: '#ffd23f', f: 'rgba(255,210,63,.24)' } };
const zoneOf = d => { const c = catsOf(d); return c.includes('housing') && (c.includes('growth') || c.length === 1) ? 'res' : c.includes('industry') || c.includes('power') ? 'ind' : c.includes('commerce') ? 'com' : ''; };
const STY = { fire: { s: '#ff5a1f', f: 'rgba(255,80,20,.38)', w: 2.5 }, site: { s: '#f2a93b', f: 'rgba(242,169,59,.22)', w: 2.5 },
  city: { s: 'rgba(255,255,255,.9)', f: 'rgba(255,255,255,.07)', w: 1.6, dash: [7, 5] }, county: { s: 'rgba(255,255,255,.75)', f: 'rgba(242,169,59,.06)', w: 1.6, dash: [3, 5] },
  road: { s: '#4fc3f7', w: 5, line: true }, hwy: { s: 'rgba(255,255,255,.7)', w: 2.2, line: true }, toll: { s: '#ffffff', f: 'rgba(255,210,63,.8)', w: 2 }, region: { s: 'rgba(61,220,132,.55)', w: 1.2 }, area: { s: 'rgba(255,255,255,.9)', f: 'rgba(255,255,255,.07)', w: 1.6, dash: [7, 5] }, water: { s: '#5ec8ff', w: 3.5, line: true }, venue: { s: '#ffffff', f: 'rgba(255,255,255,.22)', w: 2 } }; // venue = where the decision was made (council chambers etc.)
const hatch = (() => { const c = document.createElement('canvas'); c.width = c.height = 10; const x = c.getContext('2d'); x.strokeStyle = 'rgba(61,220,132,.35)'; x.lineWidth = 1;
  x.beginPath(); x.moveTo(0, 10); x.lineTo(10, 0); x.stroke(); return g2.createPattern(c, 'repeat'); })(); // green wireframe fill for other counties

// ---- green terrain of the other counties: USGS 3DEP heights at 1:1 as a triangle mesh (TIN) that follows ridges and valleys,
// flat-shaded faces (sun from the south-west, as on the model) + triangle edges, shown with 'region' items. Built by cutout/news/build_region_tin.py.
let regionMesh = null, regionLoading = false;
const regionWant = () => sel && $('#card').classList.contains('show') ? (sel.shapes || []).filter(s => s.kind === 'region').map(s => s.label.replace(/ County.*$/, '')) : [];
function regionShow() { if (!regionMesh) return; const want = regionWant(); regionMesh.visible = want.length > 0; regionMesh.children.forEach(g => g.visible = want.some(w => w.startsWith(g.name))); }
// 3D wireframe models for a story, green like the other counties. Built by cutout/news/build_bridge.py.
const models = {};
// every issue that involves a bridge shows that bridge: the Bay Bridge model plus the four county bridges
// (bridges3d.json, built by cutout/news/mac_bridges/build_bridges.py from OSM centrelines + published clearances; today's bridges, so issues only)
const BRIDGES = [[/Bay Bridge/i, 'bridge3d.json'], [/Antioch Bridge/i, 'bridges3d.json#Antioch Bridge'], [/Benicia.{0,3}Martinez Bridge|Benicia Bridge/i, 'bridges3d.json#Benicia–Martinez Bridge'],
  [/Carquinez|Zampa/i, 'bridges3d.json#Carquinez Bridge'], [/Richmond.San Rafael/i, 'bridges3d.json#Richmond–San Rafael Bridge']];
function modelsFor(d) {
  if (!d) return [];
  const out = new Set(d.model3d ? [].concat(d.model3d) : []);
  if (d.kind === 'issue') { const txt = [d.title, d.text, ...(d.shapes || []).map(s => s.label)].join(' '); for (const [rx, k] of BRIDGES) if (rx.test(txt)) out.add(k); }
  return [...out];
}
async function model3d() {
  if (!cc) return; const want = new Set(sel && $('#card').classList.contains('show') ? modelsFor(sel) : []);
  for (const [k, m] of Object.entries(models)) if (m.obj) m.obj.visible = want.has(k);
  for (const k of want) { if (models[k]) continue; models[k] = {};
    const [file, part] = k.split('#');
    const F = await window.cc.loadJSON(file), M = part ? F.bridges[part] : F, { THREE } = cc, seg = []; if (!M) continue;
    for (const l of M.lines) for (let i = 1; i < l.length; i++) seg.push(...l[i - 1], ...l[i]);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(seg, 3));
    const obj = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xf2f5f8, transparent: false, depthTest: true })); obj.frustumCulled = false; obj.name = 'model:' + k; obj.renderOrder = 5;
    models[k].obj = obj; cc.scene.add(obj); window.ccExtra = [...(window.ccExtra || []), obj];
    obj.visible = !!(sel && $('#card').classList.contains('show') && modelsFor(sel).includes(k)); cc.controls.dispatchEvent({ type: 'change' }); }
}
async function regionTerrain(show) {
  model3d();
  if (!cc) return;
  if (!show) { if (regionMesh) regionMesh.visible = false; return; }
  if (regionMesh) { regionShow(); return; }
  if (regionLoading) return; regionLoading = true;
  const response = await fetch('region_tin.json.gz');
  if (!response.ok) { regionLoading = false; throw Error('Regional terrain returned ' + response.status); }
  const RT = await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).json(), { THREE } = cc, V = RT.v, T = RT.t;
  const P = i => [RT.x0 + V[i * 3] * RT.step, V[i * 3 + 2] / 10, RT.z0 + V[i * 3 + 1] * RT.step];
  const sun = new THREE.Vector3(-Math.sin(240 * Math.PI / 180), Math.tan(28 * Math.PI / 180), -Math.cos(240 * Math.PI / 180)).normalize(); // az 240 = from the south-west (+z is south)
  const NM = RT.names || ['Alameda'], CI = [], CN = RT.cn || [T.length / 3]; CN.forEach((n, k) => { for (let i = 0; i < n; i++) CI.push(k); }); const per = NM.map(() => ({ pos: [], col: [], edges: [] })), seen = new Set(); // one group per county, so a story shows only its counties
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
    grp.add(new THREE.Mesh(gf, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: .28, depthWrite: false, side: THREE.DoubleSide })));
    grp.add(new THREE.LineSegments(ge, new THREE.LineBasicMaterial({ color: 0x6dffb0, transparent: true, opacity: .1, depthWrite: false }))); regionMesh.add(grp); });
  regionMesh.name = 'regionTerrain'; window.ccExtra = [...(window.ccExtra || []), regionMesh]; regionMesh.traverse(o => o.frustumCulled = false); cc.scene.add(regionMesh); regionLoading = false;
  regionShow();
  cc.controls.dispatchEvent({ type: 'change' }); // ask the page to redraw
}
const shapeCache = new WeakMap(); let lastKey = '';
// ---- transit view: darken the photo, show freeways and every transit route that runs in the county
// historic landmarks on the History map: state landmarks + National Register sites, always shown in History, tap for a card
const LMS = ((data.layers || {}).landmarks || []).map(o => ({ ...o, kind: 'landmark', where: 'town', era: 'Historic site',
  src: o.wurl ? { name: 'Wikipedia', title: o.wtitle, url: o.wurl } : o.src, more: o.wurl ? [{ name: 'Wikipedia', title: o.src.title, url: o.src.url }] : [] }));
const LAY = data.layers || {}, lines3 = parts => parts.map(p => { const o = []; /* split long edges every 30 m so outlines follow the hills instead of cutting under them */
  p.forEach(([x, z], i) => { if (i) { const [x0, z0] = p[i - 1], n = Math.ceil(Math.hypot(x - x0, z - z0) / 30); for (let k = 1; k < n; k++) { const t = k / n, xx = x0 + (x - x0) * t, zz = z0 + (z - z0) * t; o.push([xx, ground(xx, zz) + 6, zz]); } }
    o.push([x, ground(x, z) + 6, z]); }); return o; });
for (const r of [...(LAY.roads || []), ...(LAY.routes || [])]) r.p3 = null;
function strokeParts(parts, camera, v, w, h) {
  g2.beginPath();
  for (const part of parts) { let pen = false;
    for (const [x, y, z] of part) { v.set(x, y, z).project(camera); if (v.z > 1 || v.z < -1) { pen = false; continue; }
      const sx = (v.x + 1) / 2 * w, sy = (1 - v.y) / 2 * h; pen ? g2.lineTo(sx, sy) : g2.moveTo(sx, sy); pen = true; } }
}
const AG_COL = { bart: '#33a1d6', capcorridor: '#c7d8e8', muni: '#d9363e', caltrain: '#e31837', samtrans: '#e0502a', vta: '#2a9fd8' }; for (const r of [...(LAY.routes || []), ...(LAY.routes_out || [])]) if (!AG_COL[r.agency] && r.color && r.color !== '000000') AG_COL[r.agency] = '#' + r.color;
for (const r of [...(LAY.routes || []), ...(LAY.routes_out || [])]) if (!r.color || r.color === '000000' || r.color === 'FFFFFF') r.color = (AG_COL[r.agency] || '#7fd1ff').slice(1);
const RAIL_AG = new Set(['bart', 'capcorridor', 'sanjoaquins', 'amtrak']);
const OV_LAYER = { rail: 'rail', bus: 'rail', ferry: 'rail', out: 'rail', creeks: 'creeks', shore: 'creeks', freeways: 'freeways' };
// a story's own overlays, plus whatever the Layers menu has switched on (shown all the time, story or not)
const ovHas = (d, k) => (!!d && (d.overlays || []).includes(k)) || (k !== 'out' && k !== 'ferry' && !!window.ccLayers[OV_LAYER[k]]);
const agKind = a => RAIL_AG.has(a) ? 'rail' : a === 'sfbayferry' ? 'ferry' : 'bus';
// story overlays: picked per story by the builder from its topic and words: freeways, rail, bus, ferry, creeks, shore, out
function drawTransit(camera, v, w, h) {
  const d = $('#card').classList.contains('show') ? sel : null; if (d && (d.overlays || []).length) { g2.fillStyle = 'rgba(8,10,14,.45)'; g2.fillRect(0, 0, w, h); } // dim only for a story's own overlays
  g2.lineJoin = g2.lineCap = 'round';
  if (ovHas(d, 'shore')) { LAY.shore3 = LAY.shore3 || lines3(LAY.shore || []); strokeParts(LAY.shore3, camera, v, w, h); g2.strokeStyle = 'rgba(160,215,255,.75)'; g2.lineWidth = LW * 1.4; g2.stroke(); }
  if (ovHas(d, 'creeks')) for (const c of LAY.creeks || []) { c.p3 = c.p3 || lines3(c.parts); strokeParts(c.p3, camera, v, w, h); g2.setLineDash(c.canal ? [5, 4] : []); g2.strokeStyle = 'rgba(94,200,255,.85)'; g2.lineWidth = LW * (c.name ? 1.8 : 1.1); g2.stroke(); }
  g2.setLineDash([]);
  if (ovHas(d, 'freeways')) for (const r of LAY.roads || []) { r.p3 = r.p3 || lines3(r.parts); strokeParts(r.p3, camera, v, w, h); g2.strokeStyle = 'rgba(210,215,222,.55)'; g2.lineWidth = LW * (2.2); g2.stroke(); }
  const rail = t => t === 0 || t === 1 || t === 2 || t === 12;
  // Measure RTM: also the routes it funds in the other four counties, draped on their terrain; points already carry heights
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
// tapping the map outside the open story's area closes it; hitAreas = the open story's outlines in screen pixels, refreshed each draw
let hitAreas = [], dimHits = []; // dimHits = faint areas of interest (no card open), each tagged with its story so a tap opens it
function inArea(x, y, list = hitAreas) {
  for (const a of list) { const p = a.pts; if (p.length < 2) continue;
    if (a.line) { for (let i = 1; i < p.length; i++) { const [ax, ay] = p[i - 1], [bx, by] = p[i], dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
        if (Math.hypot(ax + t * dx - x, ay + t * dy - y) < 16) return a; } continue; }
    let inside = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [xi, yi] = p[i], [xj, yj] = p[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside; }
    if (inside) return a; }
  return false;
}
let downAt = null;
addEventListener('pointerdown', e => { downAt = !extTab && e.target.tagName === 'CANVAS' && !e.target.closest('#bar,#card') ? [e.clientX, e.clientY, performance.now()] : null; }, true); // in the other tabs a tap is theirs
addEventListener('pointerup', e => { const d = downAt; downAt = null;
  if (d && !$('#card').classList.contains('show') && Math.hypot(e.clientX - d[0], e.clientY - d[1]) <= 6 && performance.now() - d[2] <= 500) { // tap on a faint area opens its story
    const hit = inArea(e.clientX, e.clientY, dimHits.filter(a => a.line).concat([...dimHits].reverse().filter(a => !a.line))); if (hit && hit.d) { select(hit.d); fly(hit.d); } return; }
  if (!d || !sel || !$('#card').classList.contains('show') || Math.hypot(e.clientX - d[0], e.clientY - d[1]) > 6 || performance.now() - d[2] > 500) return; // a drag or long press moves the camera
  if (!inArea(e.clientX, e.clientY)) { clearSel(); lastKey = ''; updatePins(true); } }, true);
// Regions before and during early Contra Costa: rancho land grants from their grant year until their US patent, and the county line in force at the dial year from 1850
const RG = LAY.regions || { ranchos: [] };
const RAN = RG.ranchos.map(r => ({ ...r, title: r.name, kind: 'landmark', where: 'town', era: 'Land grant', reg: 'Rancho', when: 'Granted ' + r.granted + ' · patented ' + r.patented, addr: '',
  text: r.text + ' About ' + r.km2 + ' km² of it lies in today\'s county.', src: r.src && r.src.url ? r.src : RG.src[0], more: r.src && r.src.url ? [RG.src[0]] : [] }));
window.ccRanchoAreas = RAN.map(r => ({ name: r.name, granted: r.granted, rings: r.rings })); dispatchEvent(new Event('ccranchos')); // the History ground paints the grants (hist_ground.js)
// USGS sheets 1895-1916: built-up areas and tract/partition lines as each sheet drew them; an area's edition shows until its next edition
const SHEETS = {}; for (const q of (RG.sheets || [])) { (SHEETS[q.grp] = SHEETS[q.grp] || []).push(q);
  q.tw = q.towns.map(t => ({ rings: [t], title: 'Built-up area in ' + q.year, kind: 'landmark', where: 'town', era: 'Towns and tracts', reg: 'USGS map', when: String(q.year), addr: '',
    text: 'The area drawn as built up (streets and buildings) on the ' + q.src.title + '.', src: q.src, more: [] })); }
for (const k in SHEETS) SHEETS[k].sort((a, b) => a.year - b.year);
function drawSheets(cam, v, w, h, Y) {
  const gz = ground(cam.position.x, cam.position.z), near = cam.position.y - (gz === null ? 0 : gz) < 7000; // tract lines only when zoomed in
  for (const k in SHEETS) { let s = null; for (const q of SHEETS[k]) if (Y >= q.year) s = q; if (!s) continue;
    if (near && s.lines.length) { if (!s.lg) { s.lg = {}; s.lines.forEach((l, i) => { const u = (s.lu || [])[i] || 0; (s.lg[u] = s.lg[u] || []).push(l); }); }
    for (const u in s.lg) { if (+u && Y >= +u) continue; /* a town map of this ground takes over */ s.lg[u].l3 = s.lg[u].l3 || lines3(s.lg[u]); strokeParts(s.lg[u].l3, cam, v, w, h); g2.setLineDash([LW * 4, LW * 3]); g2.strokeStyle = 'rgba(0,0,0,.3)'; g2.lineWidth = LW * 2.4; g2.stroke(); g2.strokeStyle = 'rgba(240,225,190,.75)'; g2.lineWidth = LW * .9; g2.stroke(); g2.setLineDash([]); } }
    for (const t of s.tw) { t.p3 = t.p3 || lines3(t.rings); strokeParts(t.p3, cam, v, w, h); const on = sel === t; g2.fillStyle = on ? 'rgba(255,236,200,.35)' : 'rgba(255,236,200,.18)'; g2.fill(); g2.strokeStyle = 'rgba(255,236,200,.85)'; g2.lineWidth = LW * (on ? 2 : 1.1); g2.stroke();
      for (const q of t.p3) { const pts = []; for (const [x, y, z] of q) { v.set(x, y, z).project(cam); if (v.z > 1 || v.z < -1) continue; pts.push([(v.x + 1) / 2 * w, (1 - v.y) / 2 * h]); } if (pts.length > 2) dimHits.push({ pts, d: t }); } } }
}
// Town maps: Sanborn key sheets (1884-1920), recorded town plats (1868-1891) and 1938 Thomas Bros. tract maps. An edition shows until the
// same series' next edition; printed limits and Sanborn's mapped area stop at 1947, where the dated city limits (bounds.js) begin.
// Each closed ring stores the first (x,z) in meters followed by offsets.
// Restore the closing vertex before draping the lines on the terrain.
function decodeRing(offsets) {
  const points = [];
  let x = 0, z = 0;
  for (let i = 0; i < offsets.length; i += 2) {
    x += offsets[i];
    z += offsets[i + 1];
    points.push([x, z]);
  }
  points.push(points[0]);
  return points;
}

const TOWNS = {};
let townsLoaded = false;
function addTowns(editions) {
  for (const q of editions) {
    (TOWNS[q.grp] ??= []).push(q);
    for (const f of q.feats) {
      if (f.ringDeltas) {
        f.ring = decodeRing(f.ringDeltas);
        delete f.ringDeltas;
      }
      if (!f.ring || !['own', 'area', 'tract'].includes(f.c)) continue;
      const area = f.c === 'area';
      Object.assign(f, {
        rings: [f.ring], kind: 'landmark', where: 'town', era: 'Towns and tracts',
        reg: q.src.title.split(',')[0], when: String(q.year), addr: '',
        title: area ? q.place + ' as mapped in ' + q.year : f.lab || (f.c === 'own' ? 'Unnamed holding' : q.place + ' tract'),
        text: area ? 'The part of ' + q.place + ' drawn on the ' + q.src.title + '.'
          : (f.lab ? f.lab + ' on the ' : 'As drawn on the ') + q.src.title + '.' + (f.ac ? ' The map gives ' + f.ac + ' acres.' : ''),
        src: q.src, more: []
      });
    }
  }
  for (const editions of Object.values(TOWNS)) editions.sort((a, b) => a.year - b.year);
}
const TSTY = { limit: ['rgba(255,255,255,.95)', 1.6, [8, 3, 2, 3]], area: ['rgba(255,236,200,.8)', 1, null], block: ['rgba(240,225,190,.7)', .7, null], bldg: ['rgba(255,240,215,.8)', .5, null], tract: ['rgba(232,188,120,.9)', 1.3, null], own: ['rgba(232,188,120,.85)', 1.1, null] };
function drawTowns(cam, v, w, h, Y) {
  if (!townsLoaded) {
    townsLoaded = true;
    window.cc.loadJSON('bounds/towns.json').then(editions => {
      addTowns(editions);
      lastKey = '';
    }).catch(error => console.warn('Town outlines unavailable', error));
  }
  // street blocks, buildings and tract/owner lines only when zoomed in on a town
  const gz = ground(cam.position.x, cam.position.z), near = cam.position.y - (gz === null ? 0 : gz) < 7000;
  for (const k in TOWNS) { let s = null; for (const q of TOWNS[k]) if (Y >= q.year) s = q; if (!s) continue;
    for (const f of s.feats) { if ((f.c === 'limit' || f.c === 'area') && Y >= 1947 || f.u && Y >= f.u) continue; /* a newer map of this ground takes over */ if (!near && f.c !== 'limit' && f.c !== 'area') continue; const st = TSTY[f.c] || TSTY.block;
      f.p3 = f.p3 || lines3([f.ring || f.line]); strokeParts(f.p3, cam, v, w, h); const on = sel === f;
      if (f.c === 'area') { g2.fillStyle = on ? 'rgba(255,236,200,.3)' : 'rgba(255,236,200,.14)'; g2.fill(); }
      if (f.c === 'bldg') { g2.fillStyle = 'rgba(255,240,215,.55)'; g2.fill(); continue; }
      if (st[2]) g2.setLineDash(st[2].map(x => x * LW)); g2.strokeStyle = 'rgba(0,0,0,.3)'; g2.lineWidth = LW * (st[1] + 1.4); g2.stroke(); g2.strokeStyle = on ? 'rgba(255,214,150,1)' : st[0]; g2.lineWidth = LW * (on ? 2.2 : st[1]); g2.stroke(); g2.setLineDash([]);
      if (f.kind) for (const q of f.p3) { const pts = []; for (const [x, y, z] of q) { v.set(x, y, z).project(cam); if (v.z > 1 || v.z < -1) continue; pts.push([(v.x + 1) / 2 * w, (1 - v.y) / 2 * h]); } if (pts.length > 2) dimHits.push({ pts, d: f }); } } }
}
function drawRegions(cam, v, w, h) {
  const Y = window.ccHistYear, F = 'system-ui, -apple-system, Segoe UI, sans-serif';
  if (HAS.sheets(Y) && window.ccLayers.oldmaps) drawSheets(cam, v, w, h, Y); // from 1947 the dated city limits (bounds.js) take over
  if (HAS.oldmaps(Y) && window.ccLayers.oldmaps) drawTowns(cam, v, w, h, Y); // old map lines stop when the aerial photos and dated city limits take over
  const labs = [];
  for (const r of RAN) { if (!window.ccLayers.ranchos) continue;
    if (Y < r.granted) { if (Y < RANY) continue; // not granted yet: a thin outline, so no rancho comes and goes while stepping through these years
      r.p3 = r.p3 || lines3(r.rings); strokeParts(r.p3, cam, v, w, h); g2.lineWidth = LW * .9; g2.strokeStyle = 'rgba(232,188,120,.42)'; g2.stroke(); continue; }
    // Dated surveys keep a former grant visible until city limits take over.
    const former = r.firstSurvey != null && Y < 1947 && (Y >= r.firstSurvey || Y >= r.patented + 1);
    const fa = former ? .55 : Y < r.patented + 1 ? 1 : 0;
    if (fa <= 0) continue; /* ends at its patent year, no fade */ r.al = fa; g2.globalAlpha = fa; r.p3 = r.p3 || lines3(r.rings); strokeParts(r.p3, cam, v, w, h); const on = sel === r;
    if (!window.ccHistEras || Y < ((window.ccHistEras.find(q => q.y > 1830) || { y: 1894 }).y) || on) { if (former) g2.setLineDash([LW * 6, LW * 5]); // from 1894 the period map on the ground prints the rancho lines itself: only the names stay, and a tapped rancho's outline
    g2.strokeStyle = 'rgba(0,0,0,.35)'; g2.lineWidth = LW * 3.5; g2.stroke(); g2.strokeStyle = on ? 'rgba(255,214,150,1)' : 'rgba(232,188,120,.8)'; g2.lineWidth = LW * (on ? 2.4 : 1.3); g2.stroke(); g2.setLineDash([]); }
    for (const p of r.p3) { const pts = []; for (const [x, y, z] of p) { v.set(x, y, z).project(cam); if (v.z > 1 || v.z < -1) continue; pts.push([(v.x + 1) / 2 * w, (1 - v.y) / 2 * h]); } if (pts.length > 2) dimHits.push({ pts, d: r }); }
    g2.globalAlpha = 1; v.set(r.xz[0], ground(r.xz[0], r.xz[1]) + 20, r.xz[1]).project(cam); if (v.z > 1 || v.z < -1) continue; labs.push([r, (v.x + 1) / 2 * w, (1 - v.y) / 2 * h]); }
  g2.font = '500 ' + (PHONE ? 10.5 : 11.5) + 'px ' + F; g2.textAlign = 'center'; g2.lineWidth = HALO; g2.strokeStyle = 'rgba(0,0,0,.7)'; g2.fillStyle = '#ecc98f';
  // no two names on top of each other, and none under a pin or a town name:
  // each name tries its spot, then just above, then just below; if all are taken it is left out at this view
  const fs = PHONE ? 10.5 : 11.5, pins = window.ccPinBoxes || [], taken = [...(window.ccTownBoxes || [])], ov = (L, b) => L.some(o => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]), hit = b => ov(pins, b) || ov(taken, b);
  for (const [r, x, y] of labs) { if (x < 0 || x > w || y < 0 || y > h) continue; const t = r.name.replace(/^Rancho /, ''), tw = g2.measureText(t).width / 2 + 3;
    if (ov(taken, [x - tw, y - fs, x + tw, y + 3])) continue; const dy = [0, -(fs + 9), fs + 9].find(o => !hit([x - tw, y + o - fs, x + tw, y + o + 3])); if (dy === undefined) continue; // another name here: this one is left out; a pin here: it moves aside taken.push([x - tw, y + dy - fs, x + tw, y + dy + 3]);
    g2.globalAlpha = r.al; g2.strokeText(t, x, y + dy); g2.fillText(t, x, y + dy); } g2.globalAlpha = 1;
}
// Native local tribes and language areas at the time of Spanish entry, shown on the History map from 5000 BCE to 1811
window.ccTribeLines = LAY.tribes ? LAY.tribes.lines : null; dispatchEvent(new Event("cclayers"));
function drawTribes(cam, v, w, h) {
  const T = LAY.tribes; // the borders themselves are painted into the History ground (hist_ground.js tribeMask), so they lie on the terrain
  g2.font = 'italic 600 ' + (PHONE ? 11 : 14) + 'px system-ui, -apple-system, Segoe UI, sans-serif'; g2.textAlign = 'center'; g2.lineWidth = HALO; g2.strokeStyle = 'rgba(0,0,0,.7)'; g2.fillStyle = '#f3ead6';
  const GC = { miwok: '#f3d98a', ohlone: '#9fd6ff', karkin: '#b8f0c0', yokuts: '#f5b3a0' }; // one colour per language group, so each tribe's side of the line is clear
  for (const n of T.names) { g2.fillStyle = GC[n.group] || '#f3ead6'; v.set(n.xz[0], ground(n.xz[0], n.xz[1]) + 30, n.xz[1]).project(cam); if (v.z > 1 || v.z < -1) continue;
    const x = (v.x + 1) / 2 * w, y = (1 - v.y) / 2 * h; if (x < 0 || x > w || y < 0 || y > h) continue;
    if (n.lang) { g2.save(); g2.font = '700 ' + (PHONE ? 12 : 17) + 'px system-ui, -apple-system, Segoe UI, sans-serif'; g2.letterSpacing = '4px'; g2.globalAlpha = .75; g2.strokeText(n.name, x, y); g2.fillText(n.name, x, y); g2.restore(); continue; } // language area (Bay Miwok, Karkin)
    g2.strokeText(n.name, x, y); g2.fillText(n.name, x, y); }
}
let depth = 0; U.busy = () => !extTab && !!cc;
function drawShapes() {
  if (extTab) return; // the other tabs draw their own
  const dpr = Math.min(devicePixelRatio, PHONE ? 3 : 2), w = innerWidth, h = innerHeight;
  const cw = Math.round(w * dpr), ch = Math.round(h * dpr); if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; lastKey = ''; } // resizing clears the canvas, so force a redraw (fractional zoom made this fire every frame)
  if (!cc) return; const { camera, THREE } = cc, v = new THREE.Vector3();
  const key = (sel ? sel.id : '-') + mode + cat + TNOW + window.ccHistYear + camera.matrixWorld.elements.join() + camera.projectionMatrix.elements[0] + w + h + JSON.stringify(window.ccLayers); if (key === lastKey && !(U.stale && U.stale())) return; lastKey = key; // redraw only when the view changes
  if (depth) g2.restore(); depth = 1; g2.save(); g2.setTransform(dpr, 0, 0, dpr, 0, 0); g2.clearRect(0, 0, w, h); if (U.under) { U.under(); g2.restore(); g2.save(); g2.setTransform(dpr, 0, 0, dpr, 0, 0); } hitAreas = []; dimHits = [];
  pc = pc || camera.clone(); pc.copy(camera); pc.near = 1; pc.far = 1e7; pc.updateProjectionMatrix(); const cam = pc;
  if (below(camera)) return; // looking from under the block
  if (mode === 'hist' && LAY.regions && window.ccHistYear >= 1769) drawRegions(cam, v, w, h); // ranchos and period maps
  if (mode === 'hist' && LAY.tribes && window.ccLayers.towns !== false && HAS.tribes(window.ccHistYear)) drawTribes(cam, v, w, h); // local tribes at Spanish entry (Milliken et al. 2009, fig. 12): the top (and everything drawn on it) is hidden
  const open = !!sel && $('#card').classList.contains('show');
  if (mode !== 'hist' && ((open && (sel.overlays || []).length) || window.ccLayers.rail || window.ccLayers.creeks || window.ccLayers.freeways)) drawTransit(cam, v, w, h); // today's train, bus, freeway and creek lines never lie over an old map
  // areas of interest stay on screen: every 2026 item's site/fire/road area, drawn dimmer when not selected
  const own = new Set(open ? sel.shapes || [] : []);
  const aoi = (mode === 'now' && window.ccLayers.areas && !$('#card').classList.contains('show') ? NOW : []).filter(d => life(d) > .02).flatMap(d => (d.shapes || []).filter(s => ['site', 'fire', 'road', 'water'].includes(s.kind) && !own.has(s)).map(s => ({ s, a: life(d), d })));
  const order = ['region', 'county', 'area', 'city', 'water', 'hwy', 'road', 'site', 'fire', 'venue', 'toll'], shapes = [...aoi.map(({ s, a, d }) => ({ s, dim: true, a, d })), ...[...own].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind)).map(s => ({ s, d: sel }))];
  const seen = new Set(), placed = [], labels = [];
  for (const { s: sh, dim, a, d: sd } of shapes) {
    if (dim) { const k = sh.label + sh.rings[0][0]; if (seen.has(k)) continue; seen.add(k); } // the same refinery can belong to two items
    g2.globalAlpha = dim ? .55 * (a ?? 1) : 1;
    const onModel = !dim && sh.kind === 'road' && sd && modelsFor(sd).some(k => k.endsWith('#' + sh.label) || (k === 'bridge3d.json' && /Bay Bridge/.test(sh.label))); // the 3D bridge shows, not a flat line over it
    let pts3 = shapeCache.get(sh); if (!pts3) { pts3 = lines3(sh.rings); shapeCache.set(sh, pts3); }
    let st = dim && sh.kind === 'road' ? { ...STY.road, s: STY.site.s, w: 3.5 } : STY[sh.kind] || STY.site;
    if (sh.kind === 'site' && sd) { const z = zoneOf(sd); if (z) st = { ...st, ...ZONE[z] }; } // SimCity-style zone colours for development sites
    g2.beginPath(); let top = null; // faint road sites in the same orange as other sites, not creek blue
    for (const ring of pts3) { let pen = false;
      let cut = false; const scr = []; (dim ? dimHits : hitAreas).push({ line: !!st.line, pts: scr, d: sd, sh });
      for (const [x, y, z] of ring) { v.set(x, y, z).project(cam); if (v.z > 1 || v.z < -1) { pen = false; cut = true; continue; }
        const sx = (v.x + 1) / 2 * w, sy = (1 - v.y) / 2 * h; pen ? g2.lineTo(sx, sy) : g2.moveTo(sx, sy); pen = true; scr.push([sx, sy]);
        if (sx >= 0 && sx <= w && sy >= 0 && sy <= h && (!top || sy < top[1])) top = [sx, sy]; } // label anchor: topmost on-screen point
      if (!st.line && !cut) g2.closePath(); }
    if (st.f) { g2.fillStyle = st.f === 'hatch' ? hatch : st.f; g2.fill('evenodd'); }
    if (!onModel) { g2.setLineDash(st.dash || []); g2.lineWidth = LW * (st.w); g2.strokeStyle = 'rgba(0,0,0,.45)'; g2.lineWidth = LW * (st.w + 2); g2.stroke(); g2.lineWidth = LW * (st.w); g2.strokeStyle = st.s; g2.stroke(); g2.setLineDash([]); }
    if (!dim && top && sh.kind !== 'toll' && (sh.kind !== 'county' || (sh.label && sh.label !== 'Contra Costa County'))) labels.push(() => { // labels go on after every outline, so no line crosses them
      g2.font = (PHONE ? '600 10px' : '600 12px') + ' system-ui, -apple-system, Segoe UI, sans-serif'; g2.textAlign = 'center'; g2.lineWidth = HALO; g2.strokeStyle = 'rgba(0,0,0,.65)';
      const maxW = Math.min(w - 16, PHONE ? 260 : 380), lines = [];
      for (const part of sh.label.replace(/: /, ':\n').replace(/, /g, ',\n').split('\n')) { let cur = ''; // long labels wrap at the colon, then at the width
        for (const wd of part.split(' ')) { const t = cur ? cur + ' ' + wd : wd; if (cur && g2.measureText(t).width > maxW) { lines.push(cur); cur = wd; } else cur = t; } lines.push(cur); }
      const tw2 = Math.max(...lines.map(l => g2.measureText(l).width)) / 2 + 6, lx = Math.min(Math.max(top[0], tw2), w - tw2), lh = PHONE ? 12 : 14, bh = lines.length * lh;
      let ly = Math.max(top[1] - 8 - (lines.length - 1) * lh, 16); // first line's baseline; kept inside the canvas
      for (let k = 0; k < 14 && placed.some(b => ly < b[1] + b[3] && b[1] < ly + bh && Math.abs(b[0] - lx) < b[2] + tw2); k++) ly += lh; placed.push([lx, ly, tw2, bh]); // no overlapping labels
      g2.fillStyle = sh.kind === 'city' ? '#fff' : st.s; lines.forEach((l, i) => { g2.strokeText(l, lx, ly + i * lh); g2.fillText(l, lx, ly + i * lh); }); });
  }
  if (open && sel.counts) drawCounts(sel.counts, cam, v, w, h, labels, placed);
  else if (mode === 'now' && window.ccLayers.areas && !open && cat === 'homeless') for (const d of NOW) if (d.counts && life(d) > .02) drawCounts(d.counts, cam, v, w, h, null, placed, d); // the topic itself shows where people were counted; a tap opens the count
  if (open && sel.alpr && LAY.alpr) drawAlpr(cam, v, w, h);
  g2.globalAlpha = 1; labels.forEach(f => f());
}
// license plate reader cameras on the plate reader stories: OpenStreetMap's ALPR points, Flock pink, other makers grey
let alpr3 = null;
function drawAlpr(cam, v, w, h) {
  alpr3 = alpr3 || LAY.alpr.pts.map(([x, z, f]) => [x, ground(x, z) + 10, z, f]); const r = PHONE ? 1.6 : 2.8;
  for (const f of [0, 1]) { g2.beginPath();
    for (const [x, y, z, ff] of alpr3) { if (ff !== f) continue; v.set(x, y, z).project(cam); if (v.z > 1 || v.z < -1) continue; const sx = (v.x + 1) / 2 * w, sy = (1 - v.y) / 2 * h; if (sx < -5 || sx > w + 5 || sy < -5 || sy > h + 5) continue; g2.moveTo(sx + r, sy); g2.arc(sx, sy, r, 0, Math.PI * 2); }
    g2.fillStyle = f ? '#ff9ec4' : '#c9ced4'; g2.fill(); g2.lineWidth = PHONE ? .5 : 1; g2.strokeStyle = 'rgba(0,0,0,.6)'; g2.stroke(); }
}
// people counted per community: a circle on the ground, area proportional to the count, at the middle of each community
function drawCounts(C, cam, v, w, h, labels, placed, d) {
  for (const c of C) { const R = 95 * Math.sqrt(c.n), [cx, cz] = c.xz; c.ring = c.ring || Array.from({ length: 33 }, (_, i) => { const a = i / 32 * Math.PI * 2, x = cx + R * Math.cos(a), z = cz + R * Math.sin(a); return [x, ground(x, z) + 20, z]; });
    g2.beginPath(); let ok = true, top = null; const scr = [];
    for (const [x, y, z] of c.ring) { v.set(x, y, z).project(cam); if (v.z > 1 || v.z < -1) { ok = false; break; } const sx = (v.x + 1) / 2 * w, sy = (1 - v.y) / 2 * h; g2.lineTo(sx, sy); scr.push([sx, sy]); if (!top || sy < top[1]) top = [sx, sy]; }
    if (!ok) continue; if (d) dimHits.push({ line: false, pts: scr, d, sh: { label: '' } }); g2.closePath(); g2.fillStyle = 'rgba(182,255,46,.42)'; g2.fill(); g2.lineWidth = LW * 3.5; g2.strokeStyle = 'rgba(0,0,0,.45)'; g2.stroke(); g2.lineWidth = LW * 1.6; g2.strokeStyle = '#d6ff85'; g2.stroke();
    if (labels) labels.push(() => { g2.font = (PHONE ? '600 10px' : '600 12px') + ' system-ui, -apple-system, Segoe UI, sans-serif'; g2.textAlign = 'center'; g2.lineWidth = HALO; g2.strokeStyle = 'rgba(0,0,0,.7)';
      const t = c.label + ' ' + c.txt, tw = g2.measureText(t).width / 2 + 4, lx = Math.min(Math.max(top[0], tw), w - tw); let ly = Math.max(top[1] - 6, 14);
      for (let k = 0; k < 8 && placed.some(b => ly - 12 < b[1] + b[3] && b[1] < ly + 2 && Math.abs(b[0] - lx) < b[2] + tw); k++) ly -= 13; placed.push([lx, ly - 12, tw, 14]);
      if (lx < 0 || lx > w || ly < 0 || ly > h) return; g2.fillStyle = '#eaffc4'; g2.strokeText(t, lx, ly); g2.fillText(t, lx, ly); }); }
}
const pinsEl = $('#pins'); let pinEls = new Map();
function below(c) { const p = c.position; return p.y < Math.max(ground(p.x, p.z), 0) + 5; }
// pins are smaller than their tap areas, which overlap: the pin nearest to the finger is the one meant
function pinAt(ev) { let best = null, bd = Infinity; for (const [d, e] of pinEls) { if (e.style.display === 'none') continue; const q = Math.hypot(parseFloat(e.style.left) - ev.clientX, parseFloat(e.style.top) - ev.clientY); if (q < bd) { bd = q; best = d; } } return best; }
function updatePins(rebuild) {
  if (!cc) return;
  const LY = window.ccLayers, show = (mode === 'now' ? (LY.dots ? NOW : []) : (LY.dots ? HISTF.filter(d => hlife(d) > .02) : []).concat(LMS.filter(d => LY.sites && /Mount Diablo$|CA-CCO/.test(d.title) || (d.y0 != null && window.ccHistYear >= d.y0)))).filter(d => d.xz); // sites built after contact are hidden on the pre-colonial map
  if (sel && sel.xz && !show.includes(sel)) show.push(sel);
  if (rebuild) { pinsEl.innerHTML = ''; pinEls = new Map();
    for (const d of show) { const e = document.createElement('div'); e.className = 'pin ' + (d.kind === 'issue' ? 'i' : d.kind === 'landmark' ? 'lm' : 'h') + (d.where === 'area' ? ' area' : '') + (d === sel && $('#card').classList.contains('show') ? ' sel' : '');
      if (colOf(d)) e.style.background = colOf(d); e.title = d.title; e.onclick = ev => { const n = ev.isTrusted && ev.detail ? pinAt(ev) || d : d; select(n); fly(n); }; pinsEl.append(e); pinEls.set(d, e); } }
  const { camera, THREE } = cc, v = new THREE.Vector3(), w = innerWidth, h = innerHeight;
  const hide = below(camera);
  const pb = [];
  for (const [d, e] of pinEls) { v.set(d.xz[0], ground(d.xz[0], d.xz[1]) + 30, d.xz[1]).project(camera);
    const own = d === sel && $('#card').classList.contains('show') && (d.shapes || []).some(s => s.kind === 'site' || s.kind === 'venue'); // the outline marks it
    const lf = d === sel ? 1 : life(d), on = !hide && !own && lf > .02 && v.z < 1 && v.z > -1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05; e.style.display = on ? '' : 'none'; e.style.opacity = lf;
    if (on) { const px = (v.x + 1) / 2 * w, py = (1 - v.y) / 2 * h; e.style.left = px + 'px'; e.style.top = py + 'px'; if (lf > .3) pb.push([px - 6, py - 6, px + 6, py + 6]); } }
  if (document.body.classList.contains('ccsys')) return; // systems.js has its own dots there
  window.ccPinBoxes = pb; const sig = pb.map(b => b[0] | 0).join(); if (sig !== window.ccPinSig) { window.ccPinSig = sig; lastKey = ''; } // map names keep clear of the pins (bounds.js, drawRegions)
}
(function loop() { requestAnimationFrame(loop);
  if (!cc) { try { cc = window.cc || null; if (cc) { updatePins(true); setTimeout(() => { if (sel && $('#card').classList.contains('show')) { fly(sel); regionTerrain((sel.shapes || []).some(s => s.kind === 'region')); } }, 1500); } } catch (e) { } return; }
  if (document.body.classList.contains('intro')) return; // hidden under the intro: no pin or outline work while the map flies in (index.html)
  if (anim) anim(); cc.camera.updateMatrixWorld(); updatePins(false); drawShapes(); })();

drawTrack(); $('#head').style.display = 'none'; addEventListener('resize', drawTrack);
// redraw the dots whenever the track's width changes (a tab button or the topic picker joining the bar), so none run off the bar
{ let tw0 = track.clientWidth; new ResizeObserver(() => { const tw = track.clientWidth; if (tw && tw !== tw0) { tw0 = tw; drawTrack(); if (sel && $('#head').style.display !== 'none') setHead(sel); } }).observe(track); }
import('./hist_ground.js?v=17'); // History tab: historic creeks and marshes painted into the terrain, not an overlay

// The seal, top left: pointing at it slides the tabs out (end of this file); a click closes the card, eases the camera back to the overview and resumes the slow spin.
// Always solid. The class 'moved' says the visitor has moved the map or opened a card, so a tap flies back (see the menu below).
(() => {

  const b = document.createElement('button'); b.id = 'seal'; b.setAttribute('aria-label', 'Menu, and back to the whole county'); document.body.append(b);
  // the opening view's angle (PR 11: camera (9680, 53300, 78500) looking at (3000, -2500, 2000), about 36° down)
  const TILT = Math.acos(55800 / Math.hypot(6680, 55800, 76500));
  let anim = 0, pts = null;
  const cc = () => window.cc && window.cc.controls && window.cc.camera && window.cc.model ? window.cc : null;
  const moved = () => b.classList.add('moved');
  const watch = () => { const c = cc(); if (!c) return requestAnimationFrame(watch); const { controls: ct } = c;
    c.renderer.domElement.addEventListener('pointerdown', () => { if (!anim) { ct.autoRotate = false; moved(); } }); };
  requestAnimationFrame(watch);
  addEventListener('ccselect', moved);
  // world points of the county block (a few thousand per mesh), for fitting it to the screen
  const samples = THREE => { if (pts) return pts; pts = []; const m = window.cc.model; m.updateMatrixWorld(true);
    m.traverse(o => { if (!o.isMesh || !o.visible || !o.geometry || !o.geometry.attributes.position) return; const p = o.geometry.attributes.position, st = Math.max(1, Math.floor(p.count / 60)); // a few dozen points per mesh: the map is hundreds of tile meshes, and all their vertices crashed phones
      for (let i = 0; i < p.count && pts.length < 20000; i += st) pts.push(new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld)); });
    return pts; };
  // centre on the whole block, then the distance at which it fills the page (about 92% of the width, 80% of the height, clear of the bars), like the opening view
  const fitView = (c, az) => { const THREE = c.THREE, P = samples(THREE), bb = new THREE.Box3().setFromPoints(P), t = bb.getCenter(new THREE.Vector3());
    const cam = c.camera.clone(), pol = window.ccTier === 'light' ? 1e-4 : TILT, v = new THREE.Vector3(); let d = bb.getSize(new THREE.Vector3()).length();
    // the page fits the live camera's near/far to the current view; zoomed in, the whole county lay past the clone's far plane, nothing
    // counted, and the fit came out as the closest zoom
    cam.near = 1; cam.far = 1e7; cam.updateProjectionMatrix();
    for (let it = 0; it < 3; it++) { cam.position.set(t.x + d * Math.sin(pol) * Math.sin(az), t.y + d * Math.cos(pol), t.z + d * Math.sin(pol) * Math.cos(az)); cam.lookAt(t); cam.updateMatrixWorld(); let X = 0, Y = 0;
      for (const p of P) { v.copy(p).project(cam); if (v.z < 1) { X = Math.max(X, Math.abs(v.x) * innerWidth / 2); Y = Math.max(Y, Math.abs(v.y) * innerHeight / 2); } }
      if (X > 0 || Y > 0) d *= Math.max(X / (.46 * innerWidth), Y / (.40 * innerHeight)); }
    return { t, r: Math.max(c.controls.minDistance || 0, Math.min(c.controls.maxDistance || Infinity, d)), p: pol }; };
  b.onclick = e => { e.stopPropagation(); fly(true); };
  // turn: back to the landing direction and the slow spin. Without it (a tab was picked) the map only steps back when it was zoomed in, and never turns
  window.ccWhole = () => fly(false); window.ccGoHome = () => fly(true);
  const fly = turn => {
    const x = document.getElementById('x'); const card = document.getElementById('card'); if (x && card && card.classList.contains('show')) x.click();
    const c = cc(); if (!c) return; const { camera: cam, controls: ct } = c;
    const t0 = ct.target.clone(), o0 = cam.position.clone().sub(t0), r0 = o0.length(), p0 = Math.acos(Math.max(-1, Math.min(1, o0.y / r0))), az = Math.atan2(o0.x, o0.z), s0 = performance.now(), D = 1600;
    const H = window.ccHome, home = H ? { t: H.t.clone(), r: H.r, p: H.p, az: H.az, ...(!turn && H.at && H.at(az)) } // an upright screen (frame.js) seen from another side needs its own distance
       : fitView(c, az), da = !turn || home.az === undefined ? 0 : Math.atan2(Math.sin(home.az - az), Math.cos(home.az - az)); // turns back to the landing direction the short way round; the intro's landing view, fitted only if there is none
    cancelAnimationFrame(anim); anim = 0; ct.autoRotate = false; if (!turn && r0 > home.r * .7) return;
    const step = () => { const k = Math.min(1, (performance.now() - s0) / D), q = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      const r = r0 + (home.r - r0) * q, p = p0 + (home.p - p0) * q; ct.target.lerpVectors(t0, home.t, q);
      const a = az + da * q; cam.position.set(ct.target.x + r * Math.sin(p) * Math.sin(a), ct.target.y + r * Math.cos(p), ct.target.z + r * Math.sin(p) * Math.cos(a)); cam.lookAt(ct.target); ct.update();
      if (k < 1) anim = requestAnimationFrame(step); else { anim = 0; if (turn && window.ccTier !== 'light') { window.ccSpin(); } b.classList.remove('moved'); } };
    anim = requestAnimationFrame(step); };
})();

// map labels are place names only; hovering a story's outline tells what it means (the shape's desc)
(() => {
  addEventListener('pointermove', e => { if (e.pointerType === 'touch' || e.buttons) return; const tip = document.getElementById('tip'); if (!tip) return;
    if (e.target.closest && e.target.closest('.dot, #card, #cat, #bar, button')) return;
    let hit = null; for (let i = hitAreas.length - 1; i >= 0 && !hit; i--) { const a = hitAreas[i]; if (a.sh && a.sh.label && inArea(e.clientX, e.clientY, [a])) hit = a; }
    if (!hit || !hit.sh.desc) { if (tip._zone) { tip.style.display = 'none'; tip.style.whiteSpace = ''; tip._zone = 0; } return; }
    tip._zone = 1; tip.style.whiteSpace = 'normal'; tip.textContent = hit.sh.label + ': ' + hit.sh.desc; tip.style.left = Math.min(innerWidth - 160, Math.max(160, e.clientX)) + 'px'; tip.style.top = (e.clientY - 44) + 'px'; tip.style.display = 'block'; });
})();
// shared links and the plain index pages (history.html, culture.html, news.html) open a story with /#s=<id>
(() => { const open = () => { const m = /^#s=(.+)$/.exec(location.hash); if (!m) return; const id = decodeURIComponent(m[1]);
    const d = data.items.find(x => x.id === id) || LMS.find(x => x.id === id); if (!d) return; const want = d.kind === 'issue' ? 'now' : 'hist';
    const go = () => { if (mode !== want) { const b = document.querySelector('#mode button[data-m=' + want + ']'); if (b) b.click(); } select(d); fly(d); };
    const wait = () => (cc && !document.body.classList.contains('intro')) ? setTimeout(go, 400) : setTimeout(wait, 250); wait(); };
  open(); addEventListener('hashchange', open); })();
// the menu: the tabs slide out of the seal, and most of them have a drop-down (News: topics, History: eras, the others: whatever their menu() lists).
// With a mouse it opens on pointing and folds away two seconds after the pointer leaves; on a touch screen a tap on the seal opens it and a tap on a tab opens its drop-down.
// When the map first appears it is already open, for GREET ms, so visitors know it exists; using it in that time leaves it to them.
(() => {
  const GREET = 5000;
  const seal = $('#seal'), row = $('#mode'), drop = document.createElement('div'); drop.id = 'navm'; drop.setAttribute('role', 'menu'); document.body.append(drop);
  const esc = t => String(t).replace(/[&<>"]/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[m]);
  const keyOf = b => b.dataset.tab || b.dataset.m, btnOf = k => row.querySelector(`[data-tab="${k}"], [data-m="${k}"]`);
  const eraRows = () => ERAS.map(([e, y], i) => [String(i), e.split(/\s*[(:]\s*/)[0], null, y > 1700 ? Math.round(y) : '', mode === 'hist' && !extTab && ERAS.filter(q => q[1] <= (window.ccHistYear ?? 1700)).length - 1 === i]);
  const MENU = { now: () => topicRows().map(r => [...r, mode === 'now' && !extTab && r[0] === cat]), hist: eraRows }, rowsOf = k => MENU[k] || tabs.get(k)?.menu;
  let at = null, timer = 0, touch = false, greet = 0; // at: the tab whose drop-down is open; greet: when the opening showing ends
  const isOpen = () => document.body.classList.contains('ccnav');
  const mark = () => { for (const b of row.children) b.classList.toggle('at', keyOf(b) === at); }; // the tab whose drop-down hangs below it
  const shutDrop = () => { at = null; mark(); drop.classList.remove('open'); };
  const shut = () => { clearTimeout(timer); greet = 0; shutDrop(); document.body.classList.remove('ccnav'); };
  const open = () => { clearTimeout(timer); document.body.classList.add('ccnav'); };
  const place = b => { const r = b.getBoundingClientRect(), R = row.getBoundingClientRect(); drop.style.minWidth = Math.round(r.width) + 'px'; drop.style.top = Math.round(R.bottom - 1) + 'px'; drop.style.left = Math.round(Math.max(6, Math.min(R.right - 17 - drop.offsetWidth, r.left))) + 'px'; };
  async function openDrop(k) {
    if (at === k) return; const f = rowsOf(k); if (!f) return shutDrop(); at = k; mark(); const rows = await f(); if (at !== k) return;
    drop.innerHTML = rows.map(([id, l, c, n, on]) => `<button role="menuitemradio" aria-checked="${!!on}" data-id="${esc(id)}">${c ? `<i style="background:${esc(c)}"></i>` : ''}${esc(l)}<em>${n ?? ''}</em></button>`).join('');
    const b = btnOf(k); b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); drop.classList.add('open'); drop.scrollTop = 0; place(b); }
  // go to a tab and show one row of its drop-down ('' = everything)
  function go(k, id) { const b = btnOf(k), t = tabs.get(k); if (window.cc?.controls) window.cc.controls.autoRotate = false; // picking a section holds the map where it is
    if (t) { if (t.choose) t.choose(id); if (extTab !== t) b.click(); return; }
    if (extTab || mode !== k) b.click(); // a real click event: the back-in-time spin (weather.js) and the History ground listen for it
    if (k === 'now') setTopic(id); else if (id !== '') { clearSel(); const y = ERAS[id][1]; setNow(y > -9700 && y < 1700 ? 1700 : y); } } // Native homelands opens at 1700, like the tab itself
  drop.onclick = e => { const b = e.target.closest('button'); if (!b) return; const k = at; shut(); go(k, b.dataset.id); };
  // a visitor's press is caught before any other listener, since it may only open a drop-down; go() then clicks the tab itself, and that click goes through
  addEventListener('click', e => { const b = e.isTrusted && e.target.closest?.('#mode button'); if (!b) return; const k = keyOf(b); e.stopImmediatePropagation();
    if (rowsOf(k) && (touch || tabs.get(k)?.needs)) { if (touch && at === k) shutDrop(); else openDrop(k); return; }
    if (touch) shut(); else shutDrop(); go(k, ''); }, true);
  addEventListener('pointerdown', e => { touch = e.pointerType !== 'mouse'; if (!isOpen()) return;
    if (e.target.closest('#seal, #mode, #navm')) { clearTimeout(timer); greet = 0; } else if (performance.now() >= greet) shut(); else shutDrop(); }, true); // dragging the map right away does not cut the opening showing short
  seal.addEventListener('click', e => { if (!touch || !e.isTrusted) return; const was = isOpen(); was ? shut() : open(); if (!was || !seal.classList.contains('moved')) e.stopImmediatePropagation(); }, true);
  const later = () => { clearTimeout(timer); timer = setTimeout(() => { if (!row.contains(document.activeElement) || !document.activeElement.matches(':focus-visible')) shut(); }, Math.max(2000, greet - performance.now())); };
  for (const el of [seal, row, drop]) { el.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse' && !e.buttons) open(); }); el.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') later(); }); }
  row.addEventListener('pointerover', e => { const b = e.pointerType === 'mouse' && e.target.closest('button'); if (b) openDrop(keyOf(b)); });
  // keyboard: the seal takes the focus and opens the row; down goes into the drop-down
  seal.addEventListener('focus', () => { if (seal.matches(':focus-visible')) open(); }); row.addEventListener('focusin', e => { if (e.target.matches(':focus-visible')) { open(); openDrop(keyOf(e.target)); } });
  addEventListener('keydown', e => { if (!isOpen()) return; const B = [...drop.children], i = B.indexOf(document.activeElement);
    if (e.key === 'Escape') { shut(); seal.focus(); } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && drop.classList.contains('open')) B[(i + (e.key === 'ArrowDown' ? 1 : i < 0 ? 0 : -1) + B.length) % B.length].focus(); else return;
    e.preventDefault(); e.stopPropagation(); }, true);
  addEventListener('resize', () => { if (performance.now() < greet) shutDrop(); else shut(); });
  const hello = () => { if (document.body.classList.contains('intro')) return false; greet = performance.now() + GREET; open(); later(); return true; };
  if (!hello()) { const w = new MutationObserver(() => { if (hello()) w.disconnect(); }); w.observe(document.body, { attributes: true, attributeFilter: ['class'] }); }
})();
