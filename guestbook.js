import { ground } from './terrain.js';
// Guest book tab + comments under every News story and History event.
// Sign-in is with Google through Supabase Auth; entries live in the Supabase table gb_entries (schema: guestbook.sql, kept
// outside the site). Each entry carries the writer's town in Contra Costa; guest book entries show as dots at their town.
// Everything (the entries, the signed-in user) is fetched while the loading screen is up: window.ccGbReady().
// Towns: gb_towns.json, US Census 2024 Gazetteer place points for the 53 Contra Costa cities and CDPs.
const SB_URL = '', SB_KEY = '';   // Supabase project URL and its publishable (anon) key; empty = the feature stays off
const CFG = window.ccGbConfig || { url: SB_URL, key: SB_KEY };
if (!CFG.url) { window.ccGbReady = () => Promise.resolve(); } else {

const css = document.createElement('style'); css.textContent = `
#gbcard { position: fixed; right: 12px; top: 12px; width: 360px; max-height: calc(100% - 110px); overflow: auto; z-index: 20; display: none;
  font: 13px/1.45 'Public Sans', system-ui, -apple-system, Segoe UI, sans-serif; color: #eef0f2; background: rgba(14,16,20,.78); backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px); border: 1px solid rgba(255,255,255,.14); border-radius: 14px; padding: 14px 15px 11px; }
#gbcard.show { display: block; }
#gbcard h2 { font-family: 'Public Sans', system-ui, sans-serif; font-weight: 600; font-size: 17px; line-height: 1.28; color: #fff; margin: 0 26px 4px 0; }
#gbcard .sub { color: #9aa3ad; font-size: 12px; margin: 0 0 10px; }
#gbcard .sub button { background: none; border: 0; padding: 0; color: #cfd5db; font: inherit; text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
#gbx { position: absolute; right: 10px; top: 10px; background: none; border: 1px solid rgba(255,255,255,.14); color: #eef0f2; border-radius: 8px; padding: 3px 10px; cursor: pointer; font: inherit; }
.cm { margin-top: 12px; padding-top: 10px; border-top: 1px solid rgba(255,255,255,.14); font-family: 'Public Sans', system-ui, sans-serif; cursor: auto; }
#gbcard .cm { margin-top: 0; padding-top: 0; border-top: 0; }
.cm .rk { font-size: 10.5px; letter-spacing: .06em; text-transform: uppercase; color: #9aa3ad; font-weight: 600; margin-bottom: 6px; }
.cm ol { list-style: none; margin: 0; padding: 0; }
.cm li { padding: 7px 0; border-top: 1px solid rgba(255,255,255,.07); }
.cm li:first-child { border-top: 0; }
.cm li.on { background: rgba(255,255,255,.06); margin: 0 -8px; padding: 7px 8px; border-radius: 8px; }
.cm .who { font-size: 12px; color: #eef0f2; font-weight: 600; display: flex; gap: 6px; align-items: baseline; flex-wrap: wrap; }
.cm .who span { font-weight: 400; color: #9aa3ad; }
.cm .who em { font-style: normal; color: #7fd6a4; font-size: 11px; }
.cm .who time { margin-left: auto; font-family: 'IBM Plex Mono', ui-monospace, monospace; font-size: 10.5px; color: #8a939d; font-weight: 400; }
.cm .tx { margin: 2px 0 0; font-size: 13px; line-height: 1.5; color: #d4d8e0; white-space: pre-wrap; overflow-wrap: anywhere; }
.cm .del { background: none; border: 0; padding: 0; margin-top: 2px; color: #8a939d; font: inherit; font-size: 11px; cursor: pointer; text-decoration: underline; text-underline-offset: 2px; }
.cm .none { color: #9aa3ad; font-size: 12.5px; margin: 0 0 8px; }
.cm .more2 { background: none; border: 0; color: #9aa3ad; font: inherit; font-size: 12px; padding: 6px 0 0; cursor: pointer; text-decoration: underline; text-underline-offset: 3px; }
.cm form { margin: 4px 0 10px; display: flex; flex-direction: column; gap: 7px; }
.cm textarea { width: 100%; min-height: 40px; resize: none; overflow-y: auto; background: rgba(255,255,255,.06); border: 1px solid rgba(255,255,255,.14); border-radius: 9px; color: #eef0f2;
  font: inherit; font-size: 13px; line-height: 1.45; padding: 7px 9px; outline: none; }
.cm textarea:focus { border-color: rgba(159,231,255,.5); }
.cm .row { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; font-size: 12px; color: #9aa3ad; }
.cm .btn { background: none; border: 1px solid rgba(255,255,255,.22); color: #eef0f2; border-radius: 8px; padding: 4px 11px; cursor: pointer; font: inherit; font-size: 12.5px; }
.cm .btn:hover { background: rgba(255,255,255,.1); }
.cm .btn.go { border-color: rgba(242,169,59,.6); color: #f6c26b; font-weight: 600; margin-left: auto; }
.cm .btn.go:hover { background: rgba(242,169,59,.14); }
.cm .btn:disabled { opacity: .45; cursor: default; }
.cm .gin { display: flex; align-items: center; justify-content: center; gap: 8px; width: 100%; margin: 2px 0 10px; padding: 8px 12px; }
.cm .gin svg { flex: none; }
.cm .from { font-size: 12px; color: #9aa3ad; } .cm .from b { color: #eef0f2; font-weight: 600; } .cm .from em { font-style: normal; color: #7fd6a4; }
.cm .ok { color: #7fd6a4; } .cm .err { color: #ff9b8a; }
.cm .me { margin-left: auto; } .cm .me button { background: none; border: 0; padding: 0; color: #9aa3ad; font: inherit; font-size: 11.5px; cursor: pointer; text-decoration: underline; text-underline-offset: 2px; }
#gbtrack { position: absolute; inset: 0 170px 0 0; cursor: pointer; touch-action: none; user-select: none; font: 11px 'Public Sans', system-ui, sans-serif; color: #9aa3ad; }
#gbtrack .rail { position: absolute; left: 0; right: 0; top: 30px; height: 2px; background: rgba(255,255,255,.14); }
#gbtrack .mt { position: absolute; top: 24px; width: 1px; height: 12px; background: rgba(255,255,255,.16); pointer-events: none; }
#gbtrack .t { position: absolute; top: 40px; transform: translateX(-50%); white-space: nowrap; pointer-events: none; }
#gbtrack .ev { position: absolute; width: 7px; height: 7px; margin: -3.5px 0 0 -3.5px; border-radius: 50%; z-index: 1; }
#gbtrack .ev::after { content: ''; position: absolute; inset: -5px; border-radius: 50%; }
#gbtrack .ev.later { opacity: .3; }
#gbtrack .ev:hover, #gbtrack .ev.on { transform: scale(1.6); z-index: 2; } #gbtrack .ev.on { box-shadow: 0 0 0 1.5px #fff; opacity: 1; }
#gbtrack .hd { position: absolute; top: 12px; width: 2px; height: 38px; margin-left: -1px; background: #fff; border-radius: 1px; pointer-events: none; }
#gbtrack .lb { position: absolute; top: -14px; transform: translateX(-50%); font-weight: 600; color: #eef0f2; white-space: nowrap; }
#gbw { position: absolute; right: 0; top: 50%; transform: translateY(-50%); z-index: 3; background: rgba(14,16,20,.6); border: 1px solid rgba(242,169,59,.6); color: #f6c26b; border-radius: 9px; padding: 5px 12px;
  font: 600 12.5px 'Public Sans', system-ui, sans-serif; cursor: pointer; white-space: nowrap; }
#gbw:hover { background: rgba(242,169,59,.14); }
@media (max-width: 700px) {
  #gbcard { left: 6px; right: 6px; width: auto; top: auto; bottom: calc(52px + env(safe-area-inset-bottom)); max-height: 42%; padding: 9px 11px 7px; border-radius: 11px; font-size: 11px; }
  #gbcard h2 { font-size: 13.5px; } #gbcard .sub { font-size: 10px; margin-bottom: 6px; } #gbx { top: 4px; right: 6px; padding: 1px 7px; font-size: 11px; }
  .cm .who { font-size: 10.5px; } .cm .who time { font-size: 9.5px; } .cm .tx { font-size: 11.5px; } .cm textarea { font-size: 16px; min-height: 36px; }
  .cm .row, .cm .btn, .cm .from { font-size: 11px; } .cm .rk { font-size: 8.5px; }
  #gbtrack { font-size: 8.5px; right: 0; } #gbtrack .rail { top: 18px; } #gbtrack .t { top: 25px; } #gbtrack .mt { top: 13px; height: 10px; }
  #gbtrack .ev { width: 6px; height: 6px; margin: -3px 0 0 -3px; } #gbtrack .ev::after { inset: -7px; } #gbtrack .hd { top: 6px; height: 26px; } #gbtrack .lb { top: -12px; }
  #gbw { position: fixed; right: 8px; top: calc(48px + env(safe-area-inset-top)); transform: none; font-size: 10px; padding: 4px 8px; border-radius: 7px; background: rgba(14,16,20,.78); }
}`; document.head.append(css);

const esc = t => String(t).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m]);
const PHONE = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 900, LW = PHONE ? .6 : 1;
const GOOGLE = '<svg width="16" height="16" viewBox="0 0 48 48"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';

// ---- Supabase over plain fetch (auth: Google sign-in by redirect; data: the gb_entries table)
const LS = 'gb.s', AUTH = CFG.url + '/auth/v1', REST = CFG.url + '/rest/v1/gb_entries';
let S = null; try { S = JSON.parse(localStorage.getItem(LS) || 'null'); } catch (e) { }
const save = () => { if (S) localStorage.setItem(LS, JSON.stringify(S)); else localStorage.removeItem(LS); };
const H = (tok) => ({ apikey: CFG.key, Authorization: 'Bearer ' + (tok || CFG.key), 'Content-Type': 'application/json' });
async function token() { if (!S) return null;
  if (Date.now() / 1000 > S.expires_at - 60) { const r = await fetch(AUTH + '/token?grant_type=refresh_token', { method: 'POST', headers: H(), body: JSON.stringify({ refresh_token: S.refresh_token }) });
    if (!r.ok) { S = null; save(); return null; } const j = await r.json(); S = { ...S, access_token: j.access_token, refresh_token: j.refresh_token, expires_at: j.expires_at || Date.now() / 1000 + j.expires_in }; save(); }
  return S.access_token; }
async function loadUser() { const t = await token(); if (!t) return; const r = await fetch(AUTH + '/user', { headers: H(t) }); if (!r.ok) { S = null; save(); return; }
  const u = await r.json(), m = u.user_metadata || {}; S.user = { id: u.id, full: m.full_name || m.name || '' }; save(); }
// back from Google: the tokens arrive in the address's # part; take them, clear the address, reopen where the visitor was
const fromHash = (() => { const h = new URLSearchParams(location.hash.slice(1)); if (!h.get('access_token')) return null;
  S = { access_token: h.get('access_token'), refresh_token: h.get('refresh_token'), expires_at: +h.get('expires_at') || Date.now() / 1000 + +h.get('expires_in') }; save();
  let ret = null; try { ret = JSON.parse(sessionStorage.getItem('gb.ret') || 'null'); } catch (e) { } sessionStorage.removeItem('gb.ret');
  history.replaceState(null, '', location.pathname + location.search); return ret || {}; })();
function signIn(ret) { sessionStorage.setItem('gb.ret', JSON.stringify(ret)); const back = location.origin + location.pathname;
  location.href = AUTH + '/authorize?provider=google&redirect_to=' + encodeURIComponent(back); }
async function signOut() { const t = S && S.access_token; S = null; save(); paintAll(); if (t) fetch(AUTH + '/logout', { method: 'POST', headers: H(t) }).catch(() => { }); }
const shortName = full => { const p = String(full).trim().split(/\s+/).filter(Boolean); return !p.length ? '' : p.length === 1 ? p[0] : p[0] + ' ' + p[p.length - 1][0].toUpperCase() + '.'; };

let E = [], TOWNS = [], TN = new Map(), admin = false;
async function loadEntries() { const t = await token().catch(() => null);
  const r = await fetch(REST + '?select=id,user_id,story,name,town,checked,body,hidden,created_at&order=created_at.desc&limit=5000', { headers: H(t) });
  if (r.ok) E = await r.json(); }
async function post(o) { const t = await token(); if (!t) throw new Error('Please sign in again');
  const r = await fetch(REST, { method: 'POST', headers: { ...H(t), Prefer: 'return=representation' }, body: JSON.stringify(o) });
  if (!r.ok) { let m = 'Could not post'; try { const j = await r.json(); if (j.code === 'P0001') m = j.message; } catch (e) { } throw new Error(m); }
  const [row] = await r.json(); E.unshift(row); return row; }
async function remove(id) { const t = await token(); if (!t) return; const mine = E.find(e => e.id === id);
  const r = mine && mine.user_id === S.user.id ? await fetch(REST + '?id=eq.' + id, { method: 'DELETE', headers: H(t) })
    : await fetch(REST + '?id=eq.' + id, { method: 'PATCH', headers: H(t), body: JSON.stringify({ hidden: true }) });
  if (r.ok) { E = E.filter(e => e.id !== id); paintAll(); } }
async function checkAdmin() { const t = await token(); if (!t) return; const r = await fetch(CFG.url + '/rest/v1/gb_admins?select=user_id', { headers: H(t) }); admin = r.ok && (await r.json()).length > 0; }

// ---- where the visitor is from: one of the county's towns (kept on this device), optionally checked by the browser's location
const ME = () => { try { return JSON.parse(localStorage.getItem('gb.me') || '{}'); } catch (e) { return {}; } };
const setMe = o => localStorage.setItem('gb.me', JSON.stringify({ ...ME(), ...o }));
const D2R = Math.PI / 180;
function ll2utm(lat, lon) { const a = 6378137, f = 1 / 298.257223563, k0 = .9996, e2 = f * (2 - f), ep2 = e2 / (1 - e2), L = lat * D2R, dl = (lon + 123) * D2R;
  const N = a / Math.sqrt(1 - e2 * Math.sin(L) ** 2), T = Math.tan(L) ** 2, C = ep2 * Math.cos(L) ** 2, A = Math.cos(L) * dl;
  const M = a * ((1 - e2 / 4 - 3 * e2 * e2 / 64 - 5 * e2 ** 3 / 256) * L - (3 * e2 / 8 + 3 * e2 * e2 / 32 + 45 * e2 ** 3 / 1024) * Math.sin(2 * L) + (15 * e2 * e2 / 256 + 45 * e2 ** 3 / 1024) * Math.sin(4 * L) - (35 * e2 ** 3 / 3072) * Math.sin(6 * L));
  return [500000 + k0 * N * (A + (1 - T + C) * A ** 3 / 6 + (5 - 18 * T + T * T + 72 * C - 58 * ep2) * A ** 5 / 120),
    k0 * (M + N * Math.tan(L) * (A * A / 2 + (5 - T + 9 * C + 4 * C * C) * A ** 4 / 24 + (61 - 58 * T + T * T + 600 * C - 330 * ep2) * A ** 6 / 720))]; }
function inCounty(x, z) { const m = window.cc && window.cc.meta; if (!m || !m.ring) return true; const W = m.x1 - m.x0, Hh = m.y1 - m.y0, r = m.ring; let ins = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const xi = r[i][0] - W / 2, zi = Hh / 2 - r[i][1], xj = r[j][0] - W / 2, zj = Hh / 2 - r[j][1];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) ins = !ins; } return ins; }
const inRing = (r, x, z) => { let ins = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if ((r[i + 1] > z) !== (r[j + 1] > z) && x < (r[j] - r[i]) * (z - r[i + 1]) / (r[j + 1] - r[i + 1]) + r[i]) ins = !ins; return ins; };
const townAt = (lat, lon) => { const [E_, N_] = ll2utm(lat, lon), x = E_ - 589000, z = 4196500 - N_; if (!inCounty(x, z)) return OUT;
  const inT = TOWNS.find(t => t.r.some(r => inRing(r, x, z))); if (inT) return inT.n;
  let b = null, bd = Infinity; for (const t of TOWNS) { const d = Math.hypot(t.x - x, t.z - z); if (d < bd) { bd = d; b = t; } } return b.n; }; // outside every town line: the nearest town
const OUT = 'Outside Contra Costa';
// exact: the browser's own location (the visitor allows it); the town it falls in is kept, never the coordinates
const locate = () => new Promise((res, rej) => { if (!navigator.geolocation) return rej(new Error('This browser cannot share its location'));
  navigator.geolocation.getCurrentPosition(p => res(townAt(p.coords.latitude, p.coords.longitude)), () => rej(new Error('Location was not shared')), { enableHighAccuracy: false, timeout: 15000, maximumAge: 600000 }); });
// approximate: the town of the visitor's internet connection, looked up once when they sign in
async function approx() { if (ME().town) return; try { const r = await fetch('https://get.geojs.io/v1/ip/geo.json'); const j = await r.json();
  if (j.latitude && j.longitude) setMe({ town: townAt(+j.latitude, +j.longitude), checked: false }); } catch (e) { } }

// ---- the write box + list, used in the guest book card and under each story
const ago = s => { const d = new Date(s), m = (Date.now() - d) / 6e4; if (m < 1) return 'now'; if (m < 60) return Math.floor(m) + 'm'; if (m < 1440) return Math.floor(m / 60) + 'h';
  if (m < 10080) return Math.floor(m / 1440) + 'd'; return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) }); };
const item = (e, on) => `<li data-id="${e.id}"${on ? ' class="on"' : ''}><div class="who">${esc(e.name)} <span>${esc(e.town)}</span>${e.checked ? '<em title="Their location matched this town when they wrote">✓</em>' : ''}<time datetime="${esc(e.created_at)}">${esc(ago(e.created_at))}</time></div><p class="tx">${esc(e.body)}</p>${S && S.user && (e.user_id === S.user.id || admin) ? `<button class="del" data-del="${e.id}">${e.user_id === S.user.id ? 'Delete' : 'Hide'}</button>` : ''}</li>`;
function box(story, ret) { const me = ME();
  if (!S || !S.user) return `<button class="btn gin" data-gin='${esc(JSON.stringify(ret))}'>${GOOGLE} Sign in with Google to ${story ? 'comment' : 'write'}</button>`;
  return `<form data-story="${esc(story || '')}"><textarea maxlength="1000" rows="2" placeholder="${story ? 'Add a comment' : 'Write in the guestbook'}" required></textarea>
    <div class="row"><span class="from">${me.town ? `From <b>${esc(me.town)}</b>${me.checked ? ' <em>✓</em>' : ''}` : ''}</span>
    ${me.checked ? '' : '<button type="button" class="btn" data-loc>Use my location</button>'}<button class="btn go">Post</button></div>
    <div class="row"><span class="msg"></span><span class="me">as ${esc(me.name || shortName(S.user.full) || 'you')} · <button type="button" data-name>Change name</button> · <button type="button" data-out>Sign out</button></span></div></form>`; }
function wire(root, redraw) {
  root.addEventListener('pointerdown', e => e.stopPropagation()); root.addEventListener('click', e => e.stopPropagation()); root.addEventListener('keydown', e => e.stopPropagation());
  root.addEventListener('click', async e => { const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.gin) return signIn(JSON.parse(t.dataset.gin));
    if (t.dataset.del) { t.disabled = true; return remove(+t.dataset.del); }
    if (t.dataset.out != null) return signOut();
    if (t.dataset.name != null) { const n = (prompt('Name shown with what you write', ME().name || shortName(S.user.full)) || '').trim().slice(0, 40); if (n) { setMe({ name: n }); redraw(); } return; }
    if (t.dataset.loc != null) { const f = t.closest('form'), msg = f.querySelector('.msg'); t.disabled = true; msg.className = 'msg'; msg.textContent = 'Finding your town…';
      try { setMe({ town: await locate(), checked: true }); msg.textContent = ''; redraw(); } catch (err) { msg.className = 'msg err'; msg.textContent = err.message; t.disabled = false; } return; }
    if (t.classList.contains('more2')) { t.parentNode.querySelectorAll('li[hidden]').forEach(l => l.hidden = false); t.remove(); } });
  // the box grows with what is written, up to a limit, then scrolls
  root.addEventListener('input', e => { const ta = e.target; if (ta.tagName !== 'TEXTAREA') return; ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight + 2, PHONE ? 160 : 260) + 'px'; });
  root.addEventListener('submit', async e => { e.preventDefault(); const f = e.target, ta = f.querySelector('textarea'), msg = f.querySelector('.msg'), go = f.querySelector('.go');
    const body = ta.value.trim(); if (!body) return; go.disabled = true; msg.className = 'msg'; msg.textContent = 'Posting…';
    if (!ME().town) { try { setMe({ town: await locate(), checked: true }); } catch (err) { await approx(); } }
    const me = ME(); if (!me.town) { msg.className = 'msg err'; msg.textContent = 'Tap Use my location so your entry can go on the map'; go.disabled = false; return; }
    try { await post({ story: f.dataset.story || null, name: me.name || shortName(S.user.full) || 'Neighbor', town: me.town, checked: !!me.checked, body });
      ta.value = ''; redraw(); paintAll(); } catch (err) { msg.className = 'msg err'; msg.textContent = err.message; go.disabled = false; } });
}
const list = (L, onId, cap = 8) => L.length ? `<ol>${L.map((e, i) => item(e, e.id === onId).replace('<li', i >= cap ? '<li hidden' : '<li')).join('')}</ol>${L.length > cap ? `<button class="more2">Show all ${L.length}</button>` : ''}` : '';

// ---- comments under a News story / History event card (news.js calls this after drawing the card)
let cardHost = null, cardItem = null;
function paintCard() { if (!cardHost || !cardItem) return; let el = cardHost.querySelector('.cm');
  if (!el) { el = document.createElement('div'); el.className = 'cm'; (cardHost.querySelector('.more') || cardHost).append(el); wire(el, paintCard); }
  const L = E.filter(e => e.story === cardItem.id);
  el.innerHTML = `<div class="rk">Comments${L.length ? ' · ' + L.length : ''}</div>${box(cardItem.id, { s: cardItem.id })}${list(L)}`; }
window.ccComments = (host, d) => { cardHost = host; cardItem = d && d.id ? d : null; paintCard(); };

// ---- the Guest book tab: entries as dots at the writers' towns; the card lists them (all, or one town's after a tap)
const card = document.createElement('div'); card.id = 'gbcard'; card.innerHTML = '<button id="gbx" aria-label="Close">×</button><div id="gbb"></div>'; document.body.append(card);
let active = false, town = null, onId = null, slotEl = null;
const guest = () => E.filter(e => !e.story);
// ---- the bar: a dial of days from the first entry to today; entries are dots on their day, the map shows what was written up to the dial's day
const DAYMS = 864e5, MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const day0 = (() => { const d = new Date(); d.setHours(12, 0, 0, 0); return d; })(), dayAt = i => new Date(day0.getTime() + i * DAYMS);
const dayOf = e => e._d ?? (e._d = Math.round((new Date(new Date(e.created_at).setHours(12, 0, 0, 0)) - day0) / DAYMS));
let selDay = 0, keyW = null;
const range = () => { const G = guest(); let a = -30; for (const e of G) a = Math.min(a, dayOf(e)); return [a - 1, 2]; };
const LIFE = 30, upTo = e => dayOf(e) <= selDay && dayOf(e) > selDay - LIFE;   // each entry shows for 30 days from the day it was written
const life = e => upTo(e) ? Math.min(1, 1.15 - (selDay - dayOf(e)) / LIFE) : 0;   // and fades out over them
function paintGB() { if (!active) return; const G = guest().filter(upTo), L = town ? G.filter(e => e.town === town) : G, towns = new Set(G.filter(e => TN.has(e.town)).map(e => e.town)).size;
  $gbb.innerHTML = `<h2>${town ? esc(town) : 'Guestbook'}</h2><p class="sub">${town ? `${L.length} ${L.length === 1 ? 'entry' : 'entries'} · <button data-all>All towns</button>` : `${G.length} ${G.length === 1 ? 'entry' : 'entries'} from ${towns} ${towns === 1 ? 'town' : 'towns'}`}</p>
    <div class="cm">${box(null, { g: 1 })}${list(L, onId, 30)}</div>`;
  drawTrack();
  lastKey = ''; }
const $gbb = card.querySelector('#gbb'); wire($gbb, paintGB);
$gbb.addEventListener('click', e => { if (e.target.closest('[data-all]')) { town = null; onId = null; paintGB(); } });
card.querySelector('#gbx').onclick = () => { card.classList.remove('show'); town = null; onId = null; lastKey = ''; };
function paintAll() { paintCard(); paintGB(); }
const fmtDay = i => { const d = dayAt(i); return i === 0 ? 'Today' : MON[d.getMonth()] + ' ' + d.getDate() + (d.getFullYear() !== day0.getFullYear() ? ', ' + d.getFullYear() : ''); };
function drawTrack() { if (!slotEl) return; const [D0, D1] = range(), DAYS = D1 - D0, fx = i => (i - D0 + .5) / DAYS;
  const small = PHONE || innerWidth <= 700, top = small ? 19 : 31, room = small ? 15 : 22, wpx = slotEl.clientWidth || 600; let h = '<div class="rail"></div>';
  const step = DAYS > 400 ? 'm' : DAYS > 60 ? 'm' : 'w';
  for (let i = D0; i < D1; i++) { const d = dayAt(i); if (step === 'm' ? d.getDate() !== 1 : d.getDay() !== 0) continue; h += `<div class="mt" style="left:${fx(i) * 100}%"></div>`;
    if (step === 'm' || fx(i) * wpx > 0) h += `<div class="t" style="left:${fx(i) * 100}%">${step === 'm' ? (d.getMonth() === 0 ? d.getFullYear() : MON[d.getMonth()]) : MON[d.getMonth()] + ' ' + d.getDate()}</div>`; }
  slotEl.innerHTML = h; const gap = small ? 6 : 8, rows = 2 * Math.floor(room / gap) + 1, bin = i => Math.round(fx(i) * wpx / 8), cnt = {}, lanes = {}, G = guest();
  for (const e of G) { const b = bin(dayOf(e)); cnt[b] = (cnt[b] || 0) + 1; }
  for (const e of G) { const i = dayOf(e), b = bin(i), n = (lanes[b] = (lanes[b] || 0) + 1) - 1, cols = Math.ceil(cnt[b] / rows), per = Math.ceil(cnt[b] / cols);
    const c = Math.floor(n / per), k = n % per, lane = k === 0 ? 0 : (k % 2 ? 1 : -1) * Math.ceil(k / 2), dx = (c - (cols - 1) / 2) * gap;
    const el = document.createElement('div'); el.className = 'ev' + (!upTo(e) ? ' later' : '') + (e.id === onId ? ' on' : ''); el.style.cssText = `left:calc(${fx(i) * 100}% + ${dx}px);top:${top + lane * gap}px;background:${e.checked ? '#7fd6a4' : '#f2c46b'}${upTo(e) && e.id !== onId ? ';opacity:' + Math.max(.3, life(e)).toFixed(2) : ''}`;
    el.title = e.name + ' · ' + e.town; el._e = e; slotEl.append(el); }
  const hd = document.createElement('div'); hd.className = 'hd'; hd.style.left = fx(Math.min(selDay, 0)) * 100 + '%'; hd.innerHTML = `<div class="lb">${fmtDay(selDay)}</div>`; slotEl.append(hd);
  if (keyW) { keyW.textContent = S && S.user ? 'Write' : 'Sign the guestbook'; if (!small) slotEl.parentNode.append(keyW); else if (keyW.parentNode !== document.body) document.body.append(keyW); } }
function openEntry(e) { town = e.town; onId = e.id; if (!upTo(e)) selDay = Math.min(0, dayOf(e)); card.classList.add('show'); paintGB();
  const li = $gbb.querySelector(`li[data-id="${e.id}"]`); if (li) { li.hidden = false; li.scrollIntoView({ block: 'nearest' }); } }
function mountTrack(slot) { slotEl = document.createElement('div'); slotEl.id = 'gbtrack'; slot.append(slotEl);
  keyW = document.createElement('button'); keyW.id = 'gbw'; keyW.onclick = e => { e.stopPropagation(); card.classList.add('show'); town = null; onId = null; paintGB(); const ta = $gbb.querySelector('textarea'); if (ta) ta.focus(); };
  keyW.addEventListener('pointerdown', e => e.stopPropagation());
  let drag = false; const at = e => { const [D0, D1] = range(), r = slotEl.getBoundingClientRect(); return Math.max(D0, Math.min(0, D0 + Math.floor((e.clientX - r.left) / r.width * (D1 - D0)))); };
  const set = i => { if (i === selDay) return; selDay = i; if (onId != null && !E.some(e => e.id === onId && upTo(e))) onId = null; paintGB(); };
  slotEl.addEventListener('pointerdown', e => { const dot = e.target.closest('.ev'); if (dot) { e.stopPropagation(); openEntry(dot._e); return; }
    drag = true; slotEl.setPointerCapture(e.pointerId); set(at(e)); });
  slotEl.addEventListener('pointermove', e => { if (drag) set(at(e)); });
  slotEl.addEventListener('pointerup', () => { drag = false; });
  drawTrack(); }
addEventListener('resize', () => { if (active) drawTrack(); });

// dots: each entry at its town's point, spread on a sunflower spiral so every one can be tapped
const cv = document.createElement('canvas'); Object.assign(cv.style, { position: 'fixed', inset: '0', width: '100%', height: '100%', pointerEvents: 'none', zIndex: 19, display: 'none' });
document.body.append(cv); const g2 = cv.getContext('2d');
let lastKey = '', pc = null, dots = [];
function spots() { const by = new Map(), out = []; for (const e of [...guest()].reverse()) { if (!upTo(e)) continue; const t = TN.get(e.town); if (!t) continue; const i = by.get(t.n) || 0; by.set(t.n, i + 1);
    const r = 140 * Math.sqrt(i), a = i * 2.39996; out.push([t.x + r * Math.cos(a), t.z + r * Math.sin(a), e, t]); } return out; }
function draw() { const { camera, THREE } = window.cc, dpr = Math.min(devicePixelRatio, PHONE ? 3 : 2), w = innerWidth, h = innerHeight, cw = Math.round(w * dpr), ch = Math.round(h * dpr);
  if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; lastKey = ''; }
  const key = town + '|' + onId + '|' + E.length + '|' + selDay + camera.matrixWorld.elements.join() + camera.projectionMatrix.elements[0] + w + h; if (key === lastKey) return; lastKey = key;
  g2.setTransform(dpr, 0, 0, dpr, 0, 0); g2.clearRect(0, 0, w, h); dots = []; const tg = window.cc.controls.target; if (camera.position.y < ground(tg.x, tg.z)) return;
  pc = pc || camera.clone(); pc.copy(camera); pc.far = 1e7; pc.updateProjectionMatrix(); pc.updateMatrixWorld();
  const m = new THREE.Matrix4().multiplyMatrices(pc.projectionMatrix, pc.matrixWorldInverse).elements, q = [0, 0];
  const proj = (x, y, z) => { const cw_ = m[3] * x + m[7] * y + m[11] * z + m[15]; if (cw_ <= 0) return false; q[0] = ((m[0] * x + m[4] * y + m[8] * z + m[12]) / cw_ + 1) / 2 * w; q[1] = (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / cw_) / 2 * h; return true; };
  const r0 = PHONE ? 2.6 : 4;
  for (const [x, z, e, t] of spots()) { if (!proj(x, ground(x, z) + 8, z) || q[0] < -20 || q[0] > w + 20 || q[1] < -20 || q[1] > h + 20) continue; dots.push([q[0], q[1], e]);
    const on = e.id === onId, dim = town && e.town !== town;
    g2.globalAlpha = (dim ? .35 : 1) * (e.id === onId ? 1 : life(e)); g2.beginPath(); g2.arc(q[0], q[1], (on ? r0 * 1.7 : r0) + (PHONE ? 1 : 1.4), 0, 7); g2.fillStyle = 'rgba(8,10,14,.85)'; g2.fill();
    g2.beginPath(); g2.arc(q[0], q[1], on ? r0 * 1.7 : r0, 0, 7); g2.fillStyle = e.checked ? '#7fd6a4' : '#f2c46b'; g2.fill(); if (on) { g2.lineWidth = 1.5; g2.strokeStyle = '#fff'; g2.stroke(); } g2.globalAlpha = 1; }
}
let down = null;
addEventListener('pointerdown', e => { down = active && e.target.tagName === 'CANVAS' && e.target !== cv ? [e.clientX, e.clientY, performance.now()] : null; }, true);
addEventListener('pointerup', e => { if (!down || !active) return; const [x, y, t] = down; down = null; if (Math.hypot(e.clientX - x, e.clientY - y) > 7 || performance.now() - t > 500) return;
  let best = null, bd = PHONE ? 16 : 12; for (const [dx, dy, it] of dots) { const d = Math.hypot(dx - e.clientX, dy - e.clientY); if (d < bd) { bd = d; best = it; } }
  if (best) openEntry(best);
  else if (town) { town = null; onId = null; paintGB(); } }, true);
(function loop() { requestAnimationFrame(loop); if (active && window.cc) { window.cc.camera.updateMatrixWorld(); draw(); } })();

const tab = { id: 'guestbook', label: 'Guestbook',
  enter(slot) { active = true; cv.style.display = ''; selDay = 0; mountTrack(slot);
    if (innerWidth >= 700) card.classList.add('show'); paintGB(); }, // phones: the map first; the list opens from the Write button or a dot
  leave() { active = false; cv.style.display = 'none'; card.classList.remove('show'); slotEl = null; if (keyW) keyW.remove(); keyW = null; town = null; onId = null; } };
if (window.ccTabs) window.ccTabs.add(tab); else addEventListener('cctabs-ready', () => window.ccTabs.add(tab), { once: true });

// ---- prepared behind the loading screen: towns, the signed-in user, every entry
let ready = null;
window.ccGbReady = () => ready || (ready = (async () => {
  const tj = await window.cc.loadJSON('gb_towns.json'); TOWNS = tj.towns; TN = new Map(TOWNS.map(t => [t.n, t]));
  if (S) { await loadUser().catch(() => { }); if (S) { if (!ME().name && S.user) setMe({ name: shortName(S.user.full) }); await approx(); await checkAdmin().catch(() => { }); } }
  await loadEntries().catch(e => console.error(e)); paintAll();
  if (fromHash) setTimeout(() => { // back from signing in: reopen the story or the guest book the visitor was writing in
    if (fromHash.s) { location.hash = '#s=' + encodeURIComponent(fromHash.s); setTimeout(() => { const ta = document.querySelector('#cbody .cm textarea'); if (ta) { document.querySelector('#card').classList.remove('mini'); ta.scrollIntoView({ block: 'nearest' }); } }, 600); }
    else if (fromHash.g) { document.querySelector('#mode button[data-tab="guestbook"]')?.click(); card.classList.add('show'); paintGB(); } }, 0);
})());
addEventListener('hashchange', () => { if (location.hash === '#guestbook') document.querySelector('#mode button[data-tab="guestbook"]')?.click(); });
}
