import { bare, banks, growStones, FS, FM } from './ground.js';
import { TYPES, STONES, PATCH, BANK, POOL, SALT, GRAVEL } from './rules.js';
import { fringe, makeFields, crop, growChunk, growCards, NSHRUB, st, nz } from './gen.js';
import { TROD, VILLAGES } from './villages.js';
const FN = 821, CH = 32, NC = 50, S = v => 255 * Math.pow(Math.min(1, Math.max(0, v)), 1 / 2.2);
// plants trodden away along a footpath: segments [x, y, half width] in meters
function worn(c, x0, y0, paths) { const seg = []; for (const p of paths) for (let k = 0; k + 5 < p.length; k += 3) if (Math.max(p[k], p[k + 3]) > x0 - 4 && Math.min(p[k], p[k + 3]) < x0 + CH + 4 && Math.max(p[k + 1], p[k + 4]) > y0 - 4 && Math.min(p[k + 1], p[k + 4]) < y0 + CH + 4) seg.push(k, p);
  if (!seg.length) return c; const out = new Uint16Array(c.a.length), off = c.off.slice(); let n = 0;
  for (let t = 0; t + 1 < c.off.length; t++) { off[t] = n; for (let i = c.off[t]; i < c.off[t + 1]; i++) { const x = c.a[i * 4] / 65535 * 1600, y = c.a[i * 4 + 1] / 65535 * 1600; let keep = true;
    for (let s = 0; s < seg.length && keep; s += 2) { const k = seg[s], p = seg[s + 1], dx = p[k + 3] - p[k], dy = p[k + 4] - p[k + 1], u = Math.min(1, Math.max(0, ((x - p[k]) * dx + (y - p[k + 1]) * dy) / (dx * dx + dy * dy || 1))); if (Math.hypot(x - p[k] - dx * u, y - p[k + 1] - dy * u) < p[k + 2] * (.7 + .5 * ((c.a[i * 4 + 3] & 255) / 255))) keep = false; }
    if (keep) { for (let q = 0; q < 4; q++) out[n * 4 + q] = c.a[i * 4 + q]; n++; } } } off[off.length - 1] = n; return { a: out.slice(0, n * 4), off }; }
// no plant or stone stands in a house or against its wall
const housesAt = (E0, N0) => VILLAGES.flatMap(v => v.houses.map(h => [v.E - E0 + h[0], N0 - v.N + h[1], h[2] + .5])).filter(h => h[0] > -9 && h[1] > -9 && h[0] < 1609 && h[1] < 1609);
const indoors = (a, i, homes) => { const x = a[i] / 65535 * 1600, y = a[i + 1] / 65535 * 1600; return homes.some(h => Math.hypot(x - h[0], y - h[1]) < h[2]); };
function outdoors(c, homes) { if (!homes.length) return c; const a = new Uint16Array(c.a.length), off = c.off.slice(); let n = 0;
  for (let t = 0; t + 1 < c.off.length; t++) { off[t] = n; for (let i = c.off[t]; i < c.off[t + 1]; i++) if (!indoors(c.a, i * 4, homes)) a.set(c.a.subarray(i * 4, i * 4 + 4), 4 * n++); } off[off.length - 1] = n; return { a: a.slice(0, n * 4), off }; }
const cardsOutdoors = (c, homes) => homes.length ? outdoors({ a: c, off: new Uint32Array([0, c.length / 4]) }, homes).a : c;
// one strip of the square: ground, stones and plants for chunk rows c0..c1
// key: the ground worked out here is kept under this name, for the plants close by (near)
const kept = new Map(), FULL = 3, NTREE = TYPES.filter(T => T.kind === 'tree').length;
// (their inputs are; the fields themselves only for the strips used last, and worked out again if they are asked for later)
function fields({ zones: z, flow, strike, E0, N0, creeks, H, water, mud, c0, c1 }) {
  z = { ...z, d: fringe(z.d, z.w, z.m, E0, N0, mud) }; const k = banks(creeks), q = { E0, N0, w: z.w, m: z.m, zones: z.d, soil: z.soil, rock: z.rock, H, flow, strike: { a: strike, w: 19 }, bank: k.at, B: k.B, mud };
  const a = Math.max(0, Math.floor((c0 * CH + FM - 30) / FS)), b = Math.min(FN, Math.ceil((c1 * CH + FM + 32) / FS)), r = bare(q, false, FN, a, b), F = makeFields(z, E0, N0, creeks, H, water); F.rows(a, b); F.rock = r.rock; wash(F, r, a, b); crust(F, r, a, b); shores(F, r, a, b); tread(F, r, a, b);
  return { F, r, q, a, b };
}
function hold(k, F, a, b) { k.F = crop(F, a, b); let n = 0; for (const o of [...kept.values()].reverse()) if (o.F && ++n > FULL) o.F = null; }
export function strip(d) {
  const { key, E0, N0, paths = [], c0, c1 } = d, { F, r, q, a, b } = fields(d);
  const lo = c0 ? a + 8 : 0, hi = c1 < NC ? b - 8 : FN, n = (hi - lo) * FN, soil = new Uint8Array(n * 4), stone = new Uint8Array(n * 4), wet = new Uint8Array(n);
  for (let i = 0, o = lo * FN; i < n; i++, o++) { const g = r.wet[o] ? 1 : ground(F, o); for (let c = 0; c < 3; c++) soil[i * 4 + c] = S(r.dirt[o * 3 + c] * g) + .5; soil[i * 4 + 3] = r.crack[o] * (r.wet[o] ? 1 : 1 - .8 * Math.min(1, F.open[o])); stone[i * 4] = r.gravel[o]; stone[i * 4 + 1] = r.rock[o]; stone[i * 4 + 2] = r.rc[o]; stone[i * 4 + 3] = r.run[o]; wet[i] = r.wet[o] || (F.zone[o] === 13 || F.zone[o] === 18 || F.zone[o] === 19 ? 5 : 0); }
  const homes = housesAt(E0, N0), chunks = []; for (let cy = c0; cy < c1; cy++) for (let cx = 0; cx < NC; cx++) { const p = outdoors(worn(growChunk(F, cx, cy, NSHRUB), cx * CH, cy * CH, paths), homes); chunks.push({ cx, cy, ...join(p, outdoors(growStones(r, q, cx, cy, STONES), homes)), ...pictures(p, cardsOutdoors(growCards(F, cx, cy), homes)) }); }
  if (key) { const k = { d, paths, homes }; kept.set(key + '/' + c0, k); hold(k, F, a, b); }
  return { a: lo, b: hi, soil, stone, wet, chunks };
}
// shrubs, then groups of small plants, each to be shown by its flat picture (flat.js)
function pictures({ a, off }, small) { const s = off[NTREE], n = off[NSHRUB] - s, cards = new Uint16Array(n * 4 + small.length); for (let t = NTREE, i = s; t < NSHRUB; t++) for (; i < off[t + 1]; i++) { const o = (i - s) * 4; cards[o] = a[i * 4]; cards[o + 1] = a[i * 4 + 1]; cards[o + 2] = a[i * 4 + 2]; cards[o + 3] = t << 10 | a[i * 4 + 3] & 1023; } cards.set(small, n * 4); return { cards, shrubs: n }; }
// every single plant of one cell, for the ground right in front of the viewer
export function near({ key, c0, cx, cy }) { const id = key + '/' + c0, k = kept.get(id); if (k) { kept.delete(id); kept.set(id, k); if (!k.F) { const f = fields(k.d); hold(k, f.F, f.a, f.b); } } return k ? outdoors(worn(growChunk(k.F, cx, cy), cx * CH, cy * CH, k.paths), k.homes) : null; }
export function forget(key) { for (const k of kept.keys()) if (k.startsWith(key + '/')) kept.delete(k); }
// bars inside the bends: washed gravel by a stream, wet mud in a tidal marsh
export function wash(F, r, a, b) { for (let o = a * FN; o < b * FN; o++) { const v = F.bar[o], z = F.zone[o]; if (v > .1 && !r.wet[o] && z !== 13 && z !== 18 && z !== 19) r.gravel[o] = Math.max(r.gravel[o], 235 * v * Math.min(1, .4 + F.size[o])); } }
// salt crust, thin and damp at its rim, and gravel lying open on thin rocky ground
export function crust(F, r, a, b) { const lin = c => c.map(v => (v / 255) ** 2.2), s1 = lin(SALT.color), s0 = lin(SALT.damp); for (let o = a * FN; o < b * FN; o++) { if (r.wet[o]) continue; const s = F.salt[o], g = F.grav[o];
  if (s > .01) { const k = st(s, .05, .4), w = st(s, .3, 1); for (let c = 0; c < 3; c++) r.dirt[o * 3 + c] += ((s0[c] + (s1[c] - s0[c]) * w) - r.dirt[o * 3 + c]) * k * .85; }
  if (g > .01) r.gravel[o] = Math.max(r.gravel[o], GRAVEL.most * g); } }
// trampled earth around the houses of a village: paler, smooth, no cracks, gravel or ledges
export function tread(F, r, a, b) { if (!F.trod) return; const c = TROD.color.map(v => (v / 255) ** 2.2); for (let o = a * FN; o < b * FN; o++) { const k = F.trod[o]; if (k <= 0 || r.wet[o]) continue; const E = F.E0 + o % FN * FS, N = F.N0 - (o / FN | 0) * FS, m = 1 + .2 * nz(E, N, 13, 303) + .16 * nz(E, N, 4, 304); for (let q = 0; q < 3; q++) r.dirt[o * 3 + q] += (c[q] * m - r.dirt[o * 3 + q]) * k * .8; r.rock[o] *= 1 - k; r.gravel[o] *= 1 - .8 * k; r.crack[o] *= 1 - k; } }
// the banks of every stream: a dark wet rim, a raw face lit or shaded by the way it faces, a shaded lip; bare wet mud where the tide runs
const SUN = [-.784, .482, .453];
export function shores(F, r, a, b) { const lin = c => c.map(v => (v / 255) ** 2.2), silt = lin(BANK.silt), mud = lin(BANK.mud);
  for (let j = Math.max(a, 1); j < Math.min(b, FN - 1); j++) for (let i = 1; i < FN - 1; i++) { const o = j * FN + i, u = F.across[o]; if (u > 1.4 || r.wet[o]) continue; const z = F.zone[o], tidal = z === 13 || z === 18 || z === 19, cut = F.cut[o], inside = Math.max(0, -cut, F.bar[o]), face = st(u, .15, .4) * (1 - st(u, .8, 1.05)), rim = 1 - st(u, .1, .42), lip = st(u, .75, .95) * (1 - st(u, 1.05, 1.4));
    const gx = F.edge[o + 1] - F.edge[o - 1], gy = F.edge[o + FN] - F.edge[o - FN], L = Math.hypot(gx, gy) || 1, sl = (tidal ? .35 : BANK.steep[0] + (BANK.steep[1] - BANK.steep[0]) * Math.max(0, .5 + .5 * cut)) * (face + .5 * rim) * Math.min(1, .3 + F.size[o] * 1.6), lit = Math.max(.35, Math.min(1.6, (SUN[1] - sl * (gx * SUN[0] + gy * SUN[2]) / L) / Math.hypot(1, sl) / SUN[1]));
    for (let c = 0; c < 3; c++) { const p = o * 3 + c; let v = r.dirt[p]; if (tidal) v += (mud[c] - v) * .85 * (1 - st(u, .6, 1)); else { const raw = v * BANK.raw[c]; v += (raw + (silt[c] - raw) * (.25 + .6 * inside) - v) * face; v *= 1 - BANK.wet * rim; } r.dirt[p] = v * lit * (1 - .3 * lip * (1 - inside)); } } }
// fallen leaves and old roots darken the dirt under trees and thick planting
export const ground = (F, o) => (1 - POOL.dark * st(F.pool[o], .15, .9)) * (1 - .30 * st(F.shade[o], .25, .9)) * (1.10 - .30 * Math.min(1.2, F.open[o])) * (.5 + .5 * PATCH[F.patch[o]].soil) * (1 - (F.zone[o] === 13 || F.zone[o] === 18 || F.zone[o] === 19 ? .4 : .46) * F.scar[o]) * (1 - .22 * (1 - st(F.near[o], .6, 2.3)) * Math.min(1, F.size[o] * 1.6) * (1 - F.face[o])) * (1 - (F.zone[o] === 13 || F.zone[o] === 18 || F.zone[o] === 19 ? .3 : 0) * F.bar[o]);
function join(p, s) { const a = new Uint16Array(p.a.length + s.a.length), n = p.a.length / 4, off = new Uint16Array(p.off.length + s.off.length - 1); a.set(p.a); a.set(s.a, p.a.length); off.set(p.off); for (let i = 1; i < s.off.length; i++) off[p.off.length - 1 + i] = s.off[i] + n; return { a, off }; }
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) self.onmessage = e => { const d = e.data; if (d.forget) return forget(d.forget); if (d.near) { const c = near(d.near); return self.postMessage(c, c ? [c.a.buffer] : []); } const r = strip(d); self.postMessage(r, [r.soil.buffer, r.stone.buffer, r.wet.buffer, ...r.chunks.flatMap(c => [c.a.buffer, c.cards.buffer])]); };
