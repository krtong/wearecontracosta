// Calendar tab: what is coming up in the county, one category at a time (Kevin 2026-12-12: don't mix council meetings with carnivals;
// opening the tab shows a menu of categories), one date at a time, on the 3D model.
// Events: festivals, parades, theater, concerts, exhibits and community events (the Culture tab's dated items from culture.json plus calendar.json "items"),
// election days with polling places and precinct lines, and city council / Board of Supervisors meetings (one "meetings" event per date, pinned at each hall).
// Data: calendar.json (cutout/vote/build_calendar.py, cutout/meetings/build_meetings.py, cutout/calendar_events/build_events.py) and culture.json.
// Registers with news.js's tab API (window.ccTabs). Needs window.cc = {camera, controls, THREE, scene}. Scene: x = UTM10 E - 589000, z = 4196500 - N, metres at 1:1.
const css = document.createElement('style'); css.textContent = `
#calcard { position: fixed; right: 12px; top: 12px; width: 310px; max-height: calc(100% - 110px); overflow: auto; z-index: 20; display: none;
  font: 13px/1.45 system-ui, -apple-system, Segoe UI, sans-serif; color: #eef0f2; background: rgba(14,16,20,.78); backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px); border: 1px solid rgba(255,255,255,.14); border-radius: 14px; padding: 12px 15px 11px; }
#calcard.show { display: block; }
#calmenu { position: fixed; z-index: 21; display: none; min-width: 230px; font: 13px/1.4 system-ui, -apple-system, Segoe UI, sans-serif; color: #eef0f2; background: rgba(14,16,20,.9);
  backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px); border: 1px solid rgba(255,255,255,.14); border-radius: 12px; padding: 5px; }
#calmenu.show { display: block; }
#calmenu button { display: flex; align-items: center; gap: 8px; width: 100%; background: none; border: 0; color: inherit; font: inherit; text-align: left; padding: 6px 9px; border-radius: 8px; cursor: pointer; }
#calmenu button:hover, #calmenu button.on { background: rgba(255,255,255,.1); } #calmenu i { width: 8px; height: 8px; border-radius: 50%; flex: none; } #calmenu span { margin-left: auto; color: #9aa3ad; font-size: 11.5px; padding-left: 12px; }
#calcard .chip { border: 1px solid rgba(255,255,255,.18); border-radius: 999px; padding: 1px 9px; margin: 0 0 2px; font-size: 10.5px; letter-spacing: .05em; text-transform: uppercase; color: #c3c9cf; }
#calcard .k { font-size: 10.5px; letter-spacing: .05em; text-transform: uppercase; color: #9aa3ad; }
#calcard h2 { font-size: 16px; line-height: 1.3; margin: 4px 22px 4px 0; font-weight: 650; }
#calcard .m { color: #c3c9cf; font-size: 12px; margin: 0 0 6px; }
#calcard a { color: #7fc8ff; text-decoration: none; font-size: 11.5px; margin-right: 10px; } #calcard a:hover { text-decoration: underline; }
#calcard button { background: none; border: 1px solid rgba(255,255,255,.14); color: #eef0f2; border-radius: 8px; padding: 2px 9px; cursor: pointer; font: inherit; font-size: 11.5px; margin-top: 4px; }
#calcard #cx { position: absolute; right: 8px; top: 6px; border: 0; color: #9aa3ad; font-size: 18px; padding: 0 6px; margin: 0; }
#calcard .sec { margin: 8px 0 0; padding-top: 6px; border-top: 1px solid rgba(255,255,255,.1); }
#calcard .it { margin: 0 0 6px; padding-left: 14px; position: relative; } #calcard .it i { position: absolute; left: 0; top: 5px; width: 8px; height: 8px; border-radius: 50%; }
#calcard .it b { font-weight: 600; cursor: pointer; } #calcard .it b:hover { text-decoration: underline; } #calcard .it div { color: #c3c9cf; font-size: 12px; }
#calcard .tg { cursor: pointer; color: #c3c9cf; font-size: 12px; user-select: none; } #calcard .tg:hover { color: #fff; }
#calcard .mt { margin: 5px 0 0; } #calcard .mt b { font-weight: 600; } #calcard .mt b.pl { cursor: pointer; }
#calcard .mt div { color: #c3c9cf; font-size: 12px; margin: 1px 0 0; } #calcard .nav { display: flex; justify-content: space-between; margin-top: 9px; } #calcard .nav button { margin: 0; }
#caltrack { position: absolute; inset: 0; cursor: pointer; touch-action: none; user-select: none; font: 11px system-ui, -apple-system, Segoe UI, sans-serif; color: #9aa3ad; }
#caltrack .rail { position: absolute; left: 0; right: 0; top: 30px; height: 2px; background: rgba(255,255,255,.14); }
#caltrack .t { position: absolute; top: 40px; transform: translateX(-50%); white-space: nowrap; }
#caltrack .ev { position: absolute; top: 31px; width: 9px; height: 9px; margin: -4.5px 0 0 -4.5px; border-radius: 50%; border: 1.5px solid #0b0d10; box-shadow: 0 0 0 1px rgba(255,255,255,.4); }
#caltrack .ev.on { transform: scale(1.4); box-shadow: 0 0 0 2px #fff; z-index: 2; }
#caltrack .ev.mt { width: 5px; height: 5px; margin: -2.5px 0 0 -2.5px; border-width: 1px; box-shadow: none; }
#caltrack .hd { position: absolute; top: 12px; width: 2px; height: 38px; margin-left: -1px; background: #fff; pointer-events: none; }
#caltrack .lb { position: absolute; top: -2px; transform: translateX(-50%); font-weight: 600; color: #eef0f2; white-space: nowrap; }
@media (max-width: 700px) {
  #calcard { left: 6px; right: 6px; width: auto; top: auto; bottom: calc(52px + env(safe-area-inset-bottom)); max-height: 34%; padding: 7px 10px 6px; border-radius: 11px; font-size: 11px; line-height: 1.38; }
  #calcard .k { font-size: 8.5px; } #calcard h2 { font-size: 12px; margin: 1px 22px 1px 0; } #calcard .m { font-size: 10px; margin-bottom: 3px; }
  #calcard a, #calcard button { font-size: 9.5px; } #calcard .mt div, #calcard .it div, #calcard .tg { font-size: 10px; } #calcard .sec { margin-top: 4px; padding-top: 4px; } #calcard #cx { font-size: 16px; right: 3px; top: 2px; }
  #calcard .it { margin-bottom: 4px; } #calcard .it i { top: 4px; width: 7px; height: 7px; }
  #caltrack { font-size: 8.5px; } #caltrack .rail { top: 18px; } #caltrack .t { top: 25px; }
  #caltrack .ev { top: 19px; width: 7px; height: 7px; margin: -3.5px 0 0 -3.5px; } #caltrack .ev.mt { width: 4px; height: 4px; margin: -2px 0 0 -2px; } #caltrack .hd { top: 6px; height: 26px; } #caltrack .lb { top: -4px; }
}`; document.head.append(css);

const $ = s => document.querySelector(s);
const meta = await fetch('lite/meta.json').then(r => r.json());
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const fmtD = s => { const d = new Date(s + 'T12:00:00'); return DOW[d.getDay()] + ', ' + MON[d.getMonth()] + ' ' + d.getDate() + ', ' + d.getFullYear(); };
const fmtS = s => { const d = new Date(s + 'T12:00:00'); return MON[d.getMonth()] + ' ' + d.getDate(); };
const today = () => { const t = new Date(); return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0'); };
const PHONE = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 900, LW = PHONE ? .6 : 1;
const PAL = ['#4fc3f7', '#ffb74d', '#81c784', '#f06292', '#ba68c8', '#fff176', '#4db6ac', '#e57373'];
const HALL = '#cfd8dc', ELEC = '#ffffff';

// ---- data: one entry per date from today on. DAYS[i] = {date, ev: [items on that date], runs: [longer runs going on], meet, elec}
// An item whose listed dates span more than 4 days (a show's run, an exhibit, a rink) is a "run": it is an event on its first date (or today, if it already started),
// and is listed under "Also on" on other dates.
let DAYS = [], KIND = {}, loading = null, CAL = null, ITEMS = [], BAY = new Set(), cat = null;
const RUN = it => it.dates.length > 4;
// the menu: council meetings on their own, then one entry per kind of event (concerts only by Bay Area artists); empty ones are left out
const CATS = [{ id: 'meetings', label: 'Council meetings', col: HALL }, { id: 'elections', label: 'Elections', col: ELEC },
  { id: 'festivals', label: 'Festivals and fairs', kinds: ['festivals', 'parades'] }, { id: 'arts', label: 'Fine art', kinds: ['arts'] },
  { id: 'concerts', label: 'Concerts by Bay Area artists', kinds: ['music'], bay: true }, { id: 'theater', label: 'Theater and dance', kinds: ['theater'] },
  { id: 'openings', label: 'Grand openings', kinds: ['openings'] }, { id: 'holiday', label: 'Holiday', kinds: ['holiday'] }, { id: 'native', label: 'Native and Indigenous', kinds: ['native'] },
  { id: 'nature', label: 'Parks and nature', kinds: ['nature'] }, { id: 'family', label: 'Family', kinds: ['family'] }, { id: 'sports', label: 'Races and sports', kinds: ['sports'] },
  { id: 'community', label: 'Community', kinds: ['community'] }];
const inCat = (c, it) => c.kinds && c.kinds.includes(it.kind) && (!c.bay || BAY.has(it.id));
function build(cal, cul) {
  CAL = cal; BAY = new Set(cal.bay || []);
  for (const [id, label, col] of [...(cul.kinds || []), ...(cal.kinds || [])]) KIND[id] = { label, col };
  const seen = new Set(), t = today(); ITEMS = [];
  for (const it of [...(cul.items || []).filter(i => i.dates && i.dates.length && i.xz), ...(cal.items || [])]) {
    const ds = it.dates.filter(d => d >= t); if (!ds.length) continue;
    const key = it.name + '|' + it.city + '|' + ds[0]; if (seen.has(key)) continue; seen.add(key); ITEMS.push(it); }
  for (const c of CATS) c.n = c.id === 'meetings' ? cal.events.filter(e => e.kind === 'meetings' && e.date >= t).reduce((n, e) => n + e.places.reduce((m, p) => m + p.m.length, 0), 0) : c.id === 'elections' ? cal.events.filter(e => e.kind !== 'meetings' && e.date >= t).length : ITEMS.filter(it => inCat(c, it)).length;
  for (const c of CATS) if (!c.col) c.col = (KIND[c.kinds[0]] || { col: '#fff' }).col;
}
// the dates of one category from today on: DAYS[i] = {date, ev: [items on that date], runs: [longer runs going on], meet, elec}
function daysFor(c) {
  const t = today(), by = new Map(), day = d => by.get(d) || (by.set(d, { date: d, ev: [], runs: [], meet: null, elec: null }), by.get(d));
  const items = ITEMS.filter(it => inCat(c, it));
  for (const it of items) {
    const ds = it.dates.filter(d => d >= t).sort();
    it.last = it.dates[it.dates.length - 1]; it.first = it.dates[0];
    if (RUN(it)) { day(ds[0]).ev.push(it); it.runAll = ds; }
    else for (const d of ds) day(d).ev.push(it);
  }
  for (const e of CAL.events) if (e.date >= t) { if (e.kind === 'meetings') { if (c.id === 'meetings') day(e.date).meet = e; } else if (c.id === 'elections') day(e.date).elec = e; }
  // a run is listed under "Also on" on every later date of its category that has something of its own
  for (const it of items) if (it.runAll) for (const d of it.runAll.slice(1)) { const D = by.get(d); if (D && !D.runs.includes(it) && !D.ev.includes(it)) D.runs.push(it); }
  const out = [...by.values()].sort((a, b) => a.date < b.date ? -1 : 1);
  for (const D of out) D.ev.sort((a, b) => (RUN(a) - RUN(b)) || (a.name < b.name ? -1 : 1));
  return out;
}
const load = () => loading || (loading = Promise.all([fetch('calendar.json').then(r => r.json()), fetch('culture.json').then(r => r.json()).catch(() => ({}))])
  .then(([cal, cul]) => { build(cal, cul); hImg.src = 'lite/height.png'; }));
const col = it => (KIND[it.kind] || { col: '#fff' }).col;

// ground height from the page's 60 m height picture (same as news.js)
let hgt = null; const hImg = new Image();
hImg.onload = () => { const c = document.createElement('canvas'); c.width = hImg.width; c.height = hImg.height; const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(hImg, 0, 0); hgt = g.getImageData(0, 0, c.width, c.height).data; for (const D of DAYS) if (D.elec) D.elec.p3 = null; lastKey = ''; };
const W = meta.x1 - meta.x0, H = meta.y1 - meta.y0;
const ground = (x, z) => { if (!hgt) return 0; const c = Math.round((x + W / 2) / meta.grid), r = Math.round((z + H / 2) / meta.grid);
  if (c < 0 || r < 0 || c >= meta.cols || r >= meta.rows) return 0; const i = (r * meta.cols + c) * 4; return Math.max(0, (hgt[i] * 256 + hgt[i + 1]) / 50 - 60); };
const drape = f => { const o = new Float32Array(f.length / 2 * 3); for (let i = 0, j = 0; i < f.length; i += 2, j += 3) { o[j] = f[i]; o[j + 1] = ground(f[i], f[i + 1]) + 8; o[j + 2] = f[i + 1]; } return o; };
function prepElec(e) { if (e.p3) return; e.p3 = { lines: e.lines.map(drape), areas: e.places.map(p => (p.area || []).map(poly => poly.map(drape))) }; }

// ---- UI: card + overlay canvas
const card = document.createElement('div'); card.id = 'calcard'; document.body.append(card);
const cv = document.createElement('canvas'); Object.assign(cv.style, { position: 'fixed', inset: '0', width: '100%', height: '100%', pointerEvents: 'none', zIndex: 19, display: 'none' });
document.body.append(cv); const g2 = cv.getContext('2d');
// sel: null (the whole date), {t:'item', it}, {t:'hall', p}, {t:'poll', p}
let active = false, day = null, sel = null, lastKey = '', cc = null, pc = null, paths = [], dots = [], anim = null;

const E = s => String(s).replace(/[&<>"]/g, c => '&#' + c.charCodeAt(0) + ';');
const navH = () => `<div class="nav"><button id="cp" aria-label="Previous date">‹ Prev</button><button id="cn" aria-label="Next date">Next ›</button></div>`;
const meetH = p => `<div class="mt"><b class="pl" data-n="${E(p.n)}">${E(p.n)}</b>` + p.m.map(m => `<div>${E(m.o)}${m.t ? ' · ' + m.t : ''} <a href="${E(m.u)}" target="_blank" rel="noopener">${m.l}</a></div>`).join('') + '</div>';
const consec = it => (new Date(it.last) - new Date(it.first)) / 864e5 === it.dates.length - 1;
const span = it => it.dates.length > 1 ? (RUN(it) || it.dates.length > 2 && consec(it) ? fmtS(it.first) + ' – ' + fmtS(it.last) : it.dates.map(fmtS).join(', ')) : fmtD(it.first);
const itemH = (it, also) => `<div class="it"><i style="background:${col(it)}"></i><b data-id="${E(it.id)}">${E(it.name)}</b>` +
  `<div>${also ? 'through ' + fmtS(it.last) : [RUN(it) || !it.when && it.dates.length > 1 ? span(it) : '', it.when, it.where].filter(Boolean).map(E).join(' · ')}${it.city ? ' · ' + E(it.city) : ''}</div></div>`;
const allItems = () => day ? [...day.ev, ...day.runs] : [];
function wire() { const c = $('#cp'), n = $('#cn'); if (c) c.onclick = () => step(-1); if (n) n.onclick = () => step(1);
  const x = $('#cx'); if (x) x.onclick = () => { card.classList.remove('show'); sel = null; lastKey = ''; };
  const bk = $('#cb'); if (bk) bk.onclick = () => { sel = null; show(); lastKey = ''; flyHome(); };
  const ch = $('#chip'); if (ch) ch.onclick = e => { e.stopPropagation(); openMenu(ch); };
  for (const b of card.querySelectorAll('.it b')) b.onclick = () => { const it = allItems().find(i => i.id === b.dataset.id); if (it) pick({ t: 'item', it }); };
  for (const b of card.querySelectorAll('b.pl')) b.onclick = () => { const p = day.meet.places.find(p => p.n === b.dataset.n); if (p) pick({ t: 'hall', p }); }; }
function show() {
  if (!day) return; const D = day; card.classList.add('show'); const X = `<button id="cx" aria-label="Close">×</button>`, back = `<button id="cb">‹ ${fmtS(D.date)}</button>`;
  if (sel && sel.t === 'item') { const it = sel.it, k = KIND[it.kind];
    card.innerHTML = X + `<div class="k" style="color:${col(it)}">${E(k ? k.label : '')}</div><h2>${E(it.name)}</h2><div class="m">${E(span(it))}${it.when ? ' · ' + E(it.when) : ''}</div>` +
      `<div class="m">${[it.where, it.addr || it.city].filter(Boolean).map(E).join(' · ')}</div>` + (it.sum ? `<div class="m">${E(it.sum)}</div>` : '') +
      (it.from ? `<div class="m">${E(it.from)}${it.fromsrc ? ` · <a href="${E(it.fromsrc)}" target="_blank" rel="noopener" style="margin:0">bio</a>` : ''}</div>` : '') +
      `<a href="${E(it.src)}" target="_blank" rel="noopener">${E(it.srcn || 'Source')}</a><br>` + back + navH(); }
  else if (sel && sel.t === 'hall') { const p = sel.p;
    card.innerHTML = X + `<div class="k">Public meeting · ${fmtS(D.date)}</div><h2>${E(p.n)}</h2><div class="m">${E(p.h)} · ${E(p.a)}</div>` + meetH(p).replace(/<b[^>]*>.*?<\/b>/, '') + back + navH(); }
  else if (sel && sel.t === 'poll') { const p = sel.p, e = D.elec;
    card.innerHTML = X + `<div class="k">Polling place · ${fmtS(D.date)}</div><h2>${E(p.n)}</h2><div class="m">${E(p.a)}</div>` +
      (p.pc ? `<div class="m">${p.pc} precinct${p.pc > 1 ? 's' : ''} · ${p.reg.toLocaleString()} active registered voters</div>` : '') + `<div class="m">Polls ${e.hours}</div>` + back + navH(); }
  else {
    let h = X + `<button class="chip" id="chip" aria-label="Choose what to show">${E(cat.label)} ▾</button><h2>${D.date === today() ? 'Today · ' : ''}${fmtD(D.date)}</h2>`;
    if (D.elec) { const e = D.elec; h += `<div class="sec"><div class="it"><i style="background:${ELEC}"></i><b>${E(e.title)}</b><div>Polls ${e.hours} · ${e.places.length} polling places</div></div>` +
      `<a href="${e.src}" target="_blank" rel="noopener">Contra Costa County Elections</a><a href="${e.src2}" target="_blank" rel="noopener">Precinct map</a></div>`; }
    if (D.ev.length) h += `<div class="sec">` + D.ev.map(it => itemH(it)).join('') + '</div>';
    if (D.runs.length) h += `<div class="sec"><div class="k">Also on</div>` + D.runs.map(it => itemH(it, true)).join('') + '</div>';
    if (D.meet) h += `<div class="sec">` + D.meet.places.map(meetH).join('') + '</div>';
    card.innerHTML = h + navH();
  }
  wire();
}
function pick(s) { sel = s; show(); lastKey = ''; flyPlace(s); }
function selectDay(D) { day = D; sel = null; if (D.elec) prepElec(D.elec); show(); lastKey = ''; drawTrack(); }
// previous/next date: card buttons, the bar's ‹ › buttons and the arrow keys
function step(k) { const i = DAYS.indexOf(day), D = DAYS[i + k]; if (!D) return; selectDay(D); flyHome(); }
addEventListener('keydown', e => { if (!active || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return; e.preventDefault(); step(e.key === 'ArrowLeft' ? -1 : 1); });

// ---- the bar: twelve months from this month, one dot per date (colour of its first event; small grey = meetings only)
let slotEl = null;
const t0 = () => { const t = new Date(); return new Date(t.getFullYear(), t.getMonth(), 1); }, t1 = () => { const a = t0(); return new Date(a.getFullYear() + 1, a.getMonth(), 1); };
const fx = s => (new Date(s + 'T12:00:00') - t0()) / (t1() - t0());
const dotCol = D => D.elec ? ELEC : D.ev.length ? col(D.ev[0]) : HALL;

// ---- the category menu: opens with the tab, and from the chip on the card or another click on the tab
const menu = document.createElement('div'); menu.id = 'calmenu'; document.body.append(menu);
function openMenu(anchor) { const b = anchor || document.querySelector('#mode button[data-tab="calendar"]'); if (!b || !CAL) return;
  menu.innerHTML = CATS.filter(c => c.n).map(c => `<button data-c="${c.id}" class="${c === cat ? 'on' : ''}"><i style="background:${c.col}"></i>${E(c.label)}<span>${c.n}</span></button>`).join('');
  for (const x of menu.querySelectorAll('button')) x.onclick = e => { e.stopPropagation(); pickCat(CATS.find(c => c.id === x.dataset.c)); };
  menu.classList.add('show'); const r = b.getBoundingClientRect(); menu.style.left = Math.max(6, Math.min(r.left, innerWidth - menu.offsetWidth - 6)) + 'px'; menu.style.top = (r.bottom + 6) + 'px'; }
const closeMenu = () => menu.classList.remove('show');
addEventListener('pointerdown', e => { if (menu.classList.contains('show') && !menu.contains(e.target) && e.target.id !== 'chip') closeMenu(); }, true);
function pickCat(c) { cat = c; closeMenu(); DAYS = daysFor(c); if (!DAYS.length) return; selectDay(DAYS[0]); flyHome(); }
function drawTrack() {
  if (!slotEl) return; const a = t0(), narrow = slotEl.clientWidth < 330;
  let h = '<div class="rail"></div>';
  for (let m = 0; m < 12; m++) { if (narrow && m % 2) continue; const d = new Date(a.getFullYear(), a.getMonth() + m, 16), y = d.getMonth() === 0 || m === 0;
    h += `<div class="t" style="left:${(d - a) / (t1() - a) * 100}%">${MON[d.getMonth()]}${y ? ' ’' + String(d.getFullYear()).slice(2) : ''}</div>`; }
  for (const D of DAYS) { const f = fx(D.date); if (f > 1) break; const only = !D.ev.length && !D.elec && cat.id !== 'meetings';
    h += `<div class="ev${only ? ' mt' : ''}${D === day ? ' on' : ''}" style="left:${f * 100}%;background:${dotCol(D)}"></div>`; }
  if (day) h += `<div class="hd" style="left:${fx(day.date) * 100}%"><div class="lb">${fmtS(day.date)}</div></div>`;
  slotEl.innerHTML = h;
}
function mountTrack(slot) {
  slotEl = document.createElement('div'); slotEl.id = 'caltrack'; slot.append(slotEl);
  const pickT = e => { const r = slotEl.getBoundingClientRect(), f = (e.clientX - r.left) / r.width, list = DAYS.filter(D => fx(D.date) <= 1); if (!list.length) return;
    // prefer dates with events over meeting-only dates when they are close on the bar
    const score = D => Math.abs(fx(D.date) - f) + (D.ev.length || D.elec ? 0 : 6 / r.width);
    const D = list.reduce((b, D) => score(D) < score(b) ? D : b, list[0]); if (D !== day) { selectDay(D); flyHome(); } else if (!card.classList.contains('show')) show(); };
  slotEl.addEventListener('pointerdown', pickT); drawTrack();
}

// ---- camera
const FOVr = () => cc.camera.fov * Math.PI / 360;
function flyTo(P, T) { const { camera, controls } = cc, p0 = camera.position.clone(), q0 = controls.target.clone(), t = performance.now();
  anim = () => { let u = Math.min(1, (performance.now() - t) / 1500); u = u < .5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2;
    camera.position.lerpVectors(p0, P, u); controls.target.lerpVectors(q0, T, u); controls.update(); if (u >= 1) anim = null; }; }
// a view from the south at a 40 degree tilt that fits a circle of radius R around (x,z) into the free part of the screen
function frame(x, z, R) {
  const { THREE, camera } = cc, vf = FOVr(), hf = Math.atan(Math.tan(vf) * camera.aspect), phone = innerWidth < 700;
  const L = Math.max(R * 1.15 / Math.tan(Math.min(vf, hf)) * (phone ? 1.25 : 1), (cc.controls.minDistance || 1800) * 1.6), t = 40 * Math.PI / 180;
  const T = new THREE.Vector3(x, ground(x, z), z);
  if (phone) T.z += L * Math.tan(vf) * .45; // the bottom sheet covers the lower part: put the spot higher on screen
  else if (card.classList.contains('show')) T.x += (card.offsetWidth + 12) / 2 * (2 * L * Math.tan(vf) / innerHeight); // desktop: centre it left of the card
  return [new THREE.Vector3(T.x, T.y + L * Math.sin(t), T.z + L * Math.cos(t)), T];
}
// every pin of the date; on a portrait phone look from the west so the long east-west county runs up the screen
const dayPts = () => !day ? [] : [...day.ev.map(i => i.xz), ...day.runs.map(i => i.xz)].filter(Boolean).concat([ ...(day.meet ? day.meet.places.map(p => p.xz) : []), ...(day.elec ? day.elec.places.map(p => p.xz) : [])]);
function flyHome() { const pts = dayPts(); if (!cc || !pts.length) return; const { THREE, camera } = cc, xs = pts.map(p => p[0]), zs = pts.map(p => p[1]);
  const x = (Math.min(...xs) + Math.max(...xs)) / 2, z = (Math.min(...zs) + Math.max(...zs)) / 2, ew = Math.max(9000, Math.max(...xs) - Math.min(...xs)), ns = Math.max(6000, Math.max(...zs) - Math.min(...zs));
  const tall = camera.aspect < .8, t = (tall ? 50 : 40) * Math.PI / 180, vf = FOVr(), hf = Math.atan(Math.tan(vf) * camera.aspect), phone = innerWidth < 700;
  const across = tall ? ns : ew, deep = tall ? ew : ns, freeW = phone ? 1 : 1 - (card.offsetWidth + 24) / innerWidth, freeH = phone ? 1 - (card.offsetHeight + 60) / innerHeight : 1 - 100 / innerHeight;
  const L = Math.max(across / 2 / Math.tan(hf) / freeW, deep / 2 * Math.sin(t) / Math.tan(vf) / freeH) * (phone ? 1.45 : 1.08) + deep / 2 * Math.cos(t);
  const u = tall ? new THREE.Vector3(-1, 0, 0) : new THREE.Vector3(0, 0, 1), T = new THREE.Vector3(x, 0, z);
  const right = new THREE.Vector3(u.z, 0, -u.x), toward = u.clone(), mpp = 2 * L * Math.tan(vf) / innerHeight;
  if (phone) T.addScaledVector(toward, (card.offsetHeight + 50) / 2 * mpp / Math.sin(t) * .8); else T.addScaledVector(right, (card.offsetWidth + 12) / 2 * mpp);
  flyTo(new THREE.Vector3(T.x + u.x * L * Math.cos(t), T.y + L * Math.sin(t), T.z + u.z * L * Math.cos(t)), T); }
function flyPlace(s) { const xz = s.t === 'item' ? s.it.xz : s.p.xz; if (!xz) return; let R = 1500;
  if (s.t === 'poll') { const ar = day.elec.p3.areas[day.elec.places.indexOf(s.p)];
    if (ar && ar.length) { let m = 0; for (const poly of ar) for (const r of poly) for (let i = 0; i < r.length; i += 3) m = Math.max(m, Math.hypot(r[i] - xz[0], r[i + 2] - xz[1])); R = Math.max(R, m * 1.05); } }
  flyTo(...frame(xz[0], xz[1], R)); }

// ---- drawing: election precinct lines and polling place areas, meeting halls, event pins
function draw() {
  const dpr = Math.min(devicePixelRatio, PHONE ? 3 : 2), w = innerWidth, h = innerHeight, cw = Math.round(w * dpr), ch = Math.round(h * dpr);
  if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; lastKey = ''; }
  const { camera } = cc, key = (day && day.date) + (sel && (sel.it || sel.p).n + (sel.it || sel.p).name) + camera.matrixWorld.elements.join() + camera.projectionMatrix.elements[0] + w + h + !!hgt;
  if (key === lastKey) return; lastKey = key;
  g2.setTransform(dpr, 0, 0, dpr, 0, 0); g2.clearRect(0, 0, w, h); paths = []; dots = [];
  if (!day) return;
  pc = pc || camera.clone(); pc.copy(camera); pc.far = 1e7; pc.updateProjectionMatrix(); pc.updateMatrixWorld();
  const m = new cc.THREE.Matrix4().multiplyMatrices(pc.projectionMatrix, pc.matrixWorldInverse).elements;
  const proj = (x, y, z, out) => { const cw_ = m[3] * x + m[7] * y + m[11] * z + m[15]; if (cw_ <= 0) return false;
    out[0] = ((m[0] * x + m[4] * y + m[8] * z + m[12]) / cw_ + 1) / 2 * w; out[1] = (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / cw_) / 2 * h; return true; };
  const q = [0, 0], selObj = sel && (sel.it || sel.p);
  const trace = (a, path, close) => { let pen = false, cut = false; for (let i = 0; i < a.length; i += 3) { if (!proj(a[i], a[i + 1], a[i + 2], q)) { pen = false; cut = true; continue; }
    pen ? path.lineTo(q[0], q[1]) : path.moveTo(q[0], q[1]); pen = true; } if (close && !cut) path.closePath(); };
  const e = day.elec;
  if (e) { prepElec(e);
    e.places.forEach((p, i) => { const ar = e.p3.areas[i]; if (!ar.length) return; const path = new Path2D(); for (const poly of ar) for (const r of poly) trace(r, path, true);
      paths.push([path, p]); g2.fillStyle = PAL[p.c % PAL.length] + (selObj === p ? '55' : selObj ? '14' : '2c'); g2.fill(path, 'evenodd'); });
    const pl = new Path2D(); for (const l of e.p3.lines) trace(l, pl, false);
    g2.lineJoin = g2.lineCap = 'round'; g2.strokeStyle = e.places.some(p => p.area) ? 'rgba(255,255,255,.28)' : 'rgba(255,255,255,.5)'; g2.lineWidth = LW * .8; g2.stroke(pl);
    for (const [path, p] of paths) { if (p === selObj) continue; g2.strokeStyle = 'rgba(0,0,0,.35)'; g2.lineWidth = LW * 3; g2.stroke(path); g2.strokeStyle = PAL[p.c % PAL.length] + 'e0'; g2.lineWidth = LW * 1.5; g2.stroke(path); }
    const sp = paths.find(x => x[1] === selObj); if (sp) { g2.strokeStyle = 'rgba(0,0,0,.5)'; g2.lineWidth = LW * 5; g2.stroke(sp[0]); g2.strokeStyle = '#fff'; g2.lineWidth = LW * 2.6; g2.stroke(sp[0]); } }
  const pin = (xz, r, fill, ring, obj, alpha) => { const y = ground(xz[0], xz[1]) + 8; if (!proj(xz[0], y, xz[1], q) || q[0] < -20 || q[0] > w + 20 || q[1] < -20 || q[1] > h + 20) return;
    dots.push([q[0], q[1], obj]); if (obj.o === selObj) r *= 1.7; g2.globalAlpha = alpha;
    g2.beginPath(); g2.arc(q[0], q[1], r + (PHONE ? 1 : 1.4), 0, 7); g2.fillStyle = 'rgba(8,10,14,.85)'; g2.fill();
    g2.beginPath(); g2.arc(q[0], q[1], r, 0, 7); g2.fillStyle = fill; g2.fill(); if (ring) { g2.lineWidth = 1; g2.strokeStyle = '#fff'; g2.stroke(); } g2.globalAlpha = 1; };
  if (e) for (const p of e.places) pin(p.xz, p.area ? (PHONE ? 2 : 3.6) : PHONE ? 2 : 3.6, p.area ? PAL[p.c % PAL.length] : ELEC, !!p.area, { t: 'poll', p, o: p }, 1);
  if (day.meet) for (const p of day.meet.places) pin(p.xz, PHONE ? 2.6 : 3.6, HALL, false, { t: 'hall', p, o: p }, .9);
  for (const it of day.runs) if (it.xz) pin(it.xz, PHONE ? 3.2 : 4.4, col(it), true, { t: 'item', it, o: it }, .7);
  for (const it of day.ev) if (it.xz) pin(it.xz, PHONE ? 4 : 5.6, col(it), true, { t: 'item', it, o: it }, 1);
  // the picked pin carries its short name
  if (selObj) { const d = dots.find(x => x[2].o === selObj); if (d) { const n = selObj.name || selObj.n; g2.font = (PHONE ? '600 10px' : '600 12px') + ' system-ui, -apple-system, Segoe UI, sans-serif'; g2.textAlign = 'center';
    g2.lineWidth = 3; g2.strokeStyle = 'rgba(0,0,0,.7)'; g2.strokeText(n, d[0], d[1] - 16); g2.fillStyle = '#fff'; g2.fillText(n, d[0], d[1] - 16); } }
}
// taps on the map: a pin, or (elections with assignments) anywhere in a polling place's area
let down = null;
addEventListener('pointerdown', e => { down = active && e.target.tagName === 'CANVAS' && e.target !== cv ? [e.clientX, e.clientY, performance.now()] : null; }, true);
addEventListener('pointerup', e => { if (!down || !active || !day) return; const [x, y, t] = down; down = null;
  if (Math.hypot(e.clientX - x, e.clientY - y) > 7 || performance.now() - t > 500) return;
  let best = null, bd = PHONE ? 16 : 12; for (const [dx, dy, o] of dots) { const d = Math.hypot(dx - e.clientX, dy - e.clientY); if (d <= bd) { bd = d; best = o; } }
  if (!best) { const dpr = cv.width / innerWidth; g2.setTransform(dpr, 0, 0, dpr, 0, 0); for (const [path, p] of paths) if (g2.isPointInPath(path, e.clientX, e.clientY, 'evenodd')) { best = { t: 'poll', p }; break; } }
  if (best) pick(best); }, true);

(function loop() { requestAnimationFrame(loop); if (!cc) { cc = window.cc || null; return; } if (!active) return;
  if (anim) anim(); cc.camera.updateMatrixWorld(); draw(); })();

const tab = { id: 'calendar', label: 'Calendar',
  async enter(slot) { active = true; cv.style.display = ''; lastKey = ''; await load(); if (!active) return; mountTrack(slot);
    if (!cat || !cat.n) cat = CATS.find(c => c.id === 'festivals' && c.n) || CATS.find(c => c.n); if (cat) { DAYS = daysFor(cat); const D = DAYS.find(D => day && D.date === day.date) || DAYS[0]; if (D) { selectDay(D); flyHome(); } } openMenu(); },
  leave() { active = false; cv.style.display = 'none'; card.classList.remove('show'); closeMenu(); slotEl = null; anim = null; } };
// another click on the Calendar tab while it is open brings the menu back
addEventListener('click', e => { if (active && e.target.closest && e.target.closest('#mode button[data-tab="calendar"]')) openMenu(); });
if (window.ccTabs) window.ccTabs.add(tab); else addEventListener('cctabs-ready', () => window.ccTabs.add(tab), { once: true });
addEventListener('resize', () => { drawTrack(); lastKey = ''; });
import('./bounds.js');
