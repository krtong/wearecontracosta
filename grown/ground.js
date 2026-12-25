// Bare ground of the 1500s map: dirt color, gravel and rock at every spot, before anything grows on it.
// Dirt colors and stone shares: USDA soil survey. Rock kinds and the way their beds run: USGS bedrock map (OFR 94-622). Where exactly a ledge stands is worked out from the lay of the land.
import { SOILS, MARSH } from './soils.js';
import { MUD } from './rules.js';
import { land, nz, st, rng, HM, HW, shoreline } from './gen.js';
const cl = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, L = c => c.map(v => (v / 255) ** 2.2);
// weathered faces of each kind of rock, light and dark, how readily it stands out of the ground, how far its ledges run along the beds
export const ROCK = [[[140, 132, 120], [106, 100, 92], -.25, 0], [[152, 143, 128], [114, 107, 97], .35, 1], [[146, 136, 119], [112, 104, 92], .1, 1], [[130, 121, 106], [102, 95, 84], -.2, 1], [[172, 164, 149], [134, 126, 113], .1, 1], [[96, 90, 83], [66, 62, 57], .35, .35], [[118, 90, 76], [78, 58, 50], .4, .4], [[102, 97, 88], [68, 65, 59], .4, .3], [[106, 108, 98], [74, 78, 71], .35, .3], [[118, 106, 94], [84, 75, 66], .25, .3], [[148, 118, 92], [116, 88, 70], .6, 0], [[186, 178, 165], [150, 142, 130], .1, .8], [[138, 128, 114], [108, 100, 90], -.1, 1]].map(([a, b, h, s]) => ({ a: L(a), b: L(b), h, s }));
const BEACH = [.36, .32, .255], PAN = [.128, .117, .101] /* bare gray mud; the white salt on it comes from crust() */;
// loose gravel weathers gray, with only a little of its rock's own color (shaders.js: gry)
export const gravelGray = c => { const y = (.3 * c[0] + .59 * c[1] + .11 * c[2]) * .75; return [1.2 * (.25 * c[0] + 1.01 * y), 1.2 * (.25 * c[1] + .975 * y), 1.2 * (.25 * c[2] + .90 * y)]; };
const MS = L(MUD.silt), MK = L(MUD.fill), MR = L(MUD.brown), MA = L(MUD.sand), MF = L(MUD.flat), MB = L(MUD.belt), MW = L(MUD.film), SH = [-.866, .5];
// a mudflat between tides. dw, dl: meters to open water and to the marsh; (ux, uy): the way down to the water; returns color, how wrinkled, how much water stands on it
function mudAt(E, N, dw, dl, ux, uy, bank, old, out) {
  const a = nz(E, N, 170, 301), b = nz(E, N, 58, 302), c = nz(E, N, 21, 303), d = nz(E, N, 8, 304), e = nz(E, N, 3.2, 305), w = MUD.wide[0] + (MUD.wide[1] - MUD.wide[0]) * st(nz(E, N, 640, 306) + .35 * a, -.55, .6);
  const belt = Math.max(1 - st(dl + 20 * b + 13 * c + 6 * d, w * .5, w * 1.3), .85 * (1 - st(bank + 5 * c + 3 * d, MUD.channel[0], MUD.channel[1] * (1 + .5 * b)))), s = dw + 46 * a + 26 * b + 11 * c + 4 * d; // strips that run along the water's edge, broken and uneven
  const S = MUD.bands, up = .62 * nz(s, .16 * (E + N), S[0], 307) * (1 + .6 * a) + .5 * nz(s, .22 * (E - N), S[1], 308) * (1 + .9 * b) + .30 * nz(s, .3 * (E + N), S[2], 309) + .42 * a + .34 * b + .24 * c + .20 * d;
  let run = 0, lit = 0; { const R = MUD.runnel[0]; let u = 0, v = 0; for (let t = -3; t < 4; t++) { const x = E + ux * t * R * .8 + 3 * c, y = N + uy * t * R * .8 + 3 * d; /* one noise drawn out along the way the tide drains: long hollows, not rings */ u += nz(x, y, R, 310); v += nz(x + 1.7 * SH[0], y + 1.7 * SH[1], R, 310); } u = u * .36 + .22 * e; v = v * .36 + .22 * e; const g = Math.max(belt, .30 * st(b + .6 * a, -.3, .5)); run = g * st(-u, .02, .42); lit = g * cl(u - v, -.5, .5); }
  const film = (1 - .8 * belt) * st(-up + .55 * (1 - st(dw + 20 * b, 0, 110)) - .30 * e, .42 - MUD.share, 1.12 - MUD.share), k = (1 + MUD.vary * cl(up, -.9, .9) + .07 * e + .06 * d) * (1 - MUD.soaked * (1 - st(s, -10, 90))) * (1 - .42 * run * MUD.runnel[1] * 2) * (1 + 1.1 * MUD.runnel[1] * lit);
  const G = MUD.strength, R = MUD.rust, rust = G[2] * st(a + .7 * b + .5 * c + .35 * d, -.35, .75) * st(dl + 30 * b, R[0], R[1]) * (1 - st(dl + 60 * a, R[2], R[3]) * .75), rag = 1 + .5 * d + .5 * e, silt = G[0] * cl(old[0] * rag), fill = G[1] * cl(old[1] * rag), edge = .45 * (1 - st(dw + 9 * c + 6 * d + 4 * e, 6, 20)); // thin dark ragged line where the bay begins
  const sand = old[2] * (1 - st(dl + 9 * c + 7 * d + 5 * e, 6, 30)) * (1 - silt) * st(d + e + .4, -.2, .5) * (old[2] > .97 ? 1 : 0) * st(bank, 30, 60);
  for (let h = 0; h < 3; h++) { let q = MF[h] + (MR[h] - MF[h]) * rust; q += (MB[h] - q) * belt * (1 - .7 * silt); q += (MS[h] - q) * silt; q += (MK[h] - q) * fill; q += (MA[h] - q) * sand * .8; const m = q * k * (1 - edge); out[h] = m + (MW[h] * (1 + .06 * d) - m) * film * .8; }
  out[3] = belt; out[4] = film; return out; }
export const FS = 2, FM = 20;
// q: { E0, N0, soil, rock, zones: 4 m grids (w wide, m meters of margin), flow: 10 m grid like the heights, H, strike: { a: angles every 100 m from E0-100, w }, bank(x,y) }
export function bare(q, score, FN = (1600 + 2 * FM) / FS + 1, j0 = 0, j1 = FN) {
  const n = FN * FN, { E0, N0, w: W, m: M } = q, T = land(q.H), rim = shoreline(q.zones.map(v => v & 63), W, M), dirt = new Float32Array(n * 3), gravel = new Uint8Array(n), rock = new Uint8Array(n), rc = new Uint8Array(n), wet = new Uint8Array(n), crack = new Uint8Array(n), run_ = new Uint8Array(n), S = score && new Float32Array(n), un = score && new Uint8Array(n);
  const mo = [0, 0, 0, 0, 0], od = [0, 0, 0], O = q.mud && q.mud.old && [q.mud.old.pale, q.mud.old.dark, q.mud.old.moved], dq = q.mud && [q.mud.dw, q.mud.dl].map(a => Float32Array.from(a, v => (v / 8) ** 2));
  for (let j = j0; j < j1; j++) for (let i = 0; i < FN; i++) {
    const o = j * FN + i, x = i * FS - FM, y = j * FS - FM, E = E0 + x, N = N0 - y, n17 = nz(E, N, 17, 2), n17b = nz(E, N, 17, 5), n6 = nz(E, N, 6, 3), n6b = nz(E, N, 6, 6);
    const lev = T.flat[Math.min(HW - 1, Math.max(0, Math.round(y / 10) + HM)) * HW + Math.min(HW - 1, Math.max(0, Math.round(x / 10) + HM))], n34 = nz(E, N, 36, 213), n34b = nz(E, N, 36, 214); // level ground: wider, looser borders
    const wx = (16 + 22 * lev) * nz(E, N, 75, 1) + 16 * lev * n34 + 10 * n17 + 4 * n6, wy = (16 + 22 * lev) * nz(E, N, 75, 4) + 16 * lev * n34b + 10 * n17b + 4 * n6b, at = (a, u, v) => a[cl(Math.floor((v + M) / 4), 0, W - 1) * W + cl(Math.floor((u + M) / 4), 0, W - 1)];
    const z = rim.at(x + .7 * n6, y + .7 * n6b) || at(rim.land, x + .8 * wx, y + .8 * wy) & 63, tidal = z === 13 || z === 18 || z === 19;
    let u = at(q.soil, x + wx, y + wy), k = at(q.rock, x + .6 * wx, y + .6 * wy); if (tidal && !SOILS[u].w) u = z === 13 || E < 566000 ? MARSH.Novato : MARSH.Joice; const G = SOILS[u] || SOILS[1], R = ROCK[k];
    const gx = cl((x + .4 * wx) / 10 + HM, 0, HW - 1.001), gy = cl((y + .4 * wy) / 10 + HM, 0, HW - 1.001), gi = gx | 0, gj = gy | 0, fu = gx - gi, fv = gy - gj, go = gj * HW + gi, bl = a => (a[go] * (1 - fu) + a[go + 1] * fu) * (1 - fv) + (a[go + HW] * (1 - fu) + a[go + HW + 1] * fu) * fv;
    const damp = bl(T.damp), thin = bl(T.thin), flat = bl(T.flat), flow = bl(q.flow) / 16, a150 = nz(E, N, 150, 201), a55 = nz(E, N, 55, 202), a19 = nz(E, N, 19, 203), n2 = nz(E, N, 9, 204), bank = q.bank(x, y);
    // level ground keeps faint silted beds of older creeks (made up) and low mounds
    const bed = flat > .05 ? flat * (1 - st(Math.abs(nz(E, N, 330, 34) + .34 * nz(E, N, 105, 35) + .12 * n34) + .10 * st(a150, -.1, .7) - .05 * a19, .015, .17)) : 0;
    // which soil of this unit: dark ones towards the hollows, pale ones towards the crests
    const v = a150 + .8 * a55 + .5 * a19 + .3 * n2 + .55 * thin - .55 * damp - .6 * bed + .45 * flat * n34, pick = (g, v) => { const p = 1 / (1 + Math.exp(-v * 2.55)), C = g.c; for (const e of C) if (p < e[0]) return e; return C[C.length - 1]; }, c = tidal ? G.c.reduce((a, e, i, L) => e[0] - (i ? L[i - 1][0] : 0) > a.p ? { e, p: e[0] - (i ? L[i - 1][0] : 0) } : a, { p: 0 }).e : pick(G, v);
    // soils grade into each other over some 80 m: three looks around, at different distances and in ragged directions
    let c2 = c, c3 = c, c4 = c; if (!tidal && !(z > 13 && z < 18)) { const f = SOILS[at(q.soil, x + 2.1 * wx + 30 * a19, y - 1.6 * wy + 30 * n2)], g = SOILS[at(q.soil, x - 2.4 * wy - 22 * n2, y + 2.6 * wx + 26 * a19)], h = SOILS[at(q.soil, x - 1.7 * wx + 55 * n17b, y - 2.3 * wy - 55 * n17)]; if (f && !f.w) c2 = pick(f, v + .5 * n17); if (g && !g.w) c3 = pick(g, v - .6 * n17b); if (h && !h.w) c4 = pick(h, v + .7 * n6); }
    const w1 = .4 + .25 * st(a19 + n2, -.4, .4), w2 = (1 - w1) * .4, w3 = (1 - w1) * .3; // not one smooth blend: spots a few meters wide keep more of one soil than of the others
    const pu = cl(.5 + .55 * nz(E, N, 7, 230) + .45 * nz(E, N, 2.9, 231), 0, 1), pk = pu < w1 ? c : pu < w1 + w2 ? c2 : pu < 1 - w3 ? c3 : c4, mx = k => .5 * (c[k] * w1 + c2[k] * w2 + (c3[k] + c4[k]) * w3) + .5 * pk[k];
    // thin crests and little slips show the soil below, damp folds stay darker
    const run = st(flow + 1.1 * n17 + .6 * n6, 6, 10.5) * (1 - .6 * flat), slip = nz(E, N, 42, 206) + .5 * a19 + .3 * n2;
    let under = .42 * st(thin + .45 * a19 + .3 * n2, .15, .95) + .35 * st(slip, .5, .9) * (1 - flat);
    const hill0 = 1 - flat, LK = globalThis.LOOK ?? 2; let moist = tidal || G.w && z !== 13 ? .9 : cl([0, .92, .80 - .55 * st(thin + .5 * bl(T.heat) + .12 * a19 + .3 * a55, -.1, 1.5)][LK] + .42 * st(damp + .3 * a19, .25, 1.1) + .22 * run + .5 * (1 - st(bank + 3 * n17, 1, 14))); under = Math.min(.85, under + (k > 5 && k < 10 ? .28 * hill0 : 0)); under *= 1 - .75 * moist;
    const big = nz(E, N, 420, 211), tone = (1 + .10 * a19 + .08 * n2 + .07 * n6b + .10 * a55 + .07 * a150 + .06 * big + .07 * n17 + .15 * nz(E, N, 3.4, 232) + .10 * nz(E, N, 8, 233)) * (1 - .06 * run) * (1 - .10 * bed); const o3 = o * 3;
    for (let h = 0; h < 3; h++) { const d = mx(1 + h) * (1 - under) + mx(7 + h) * under; dirt[o3 + h] = (d * (1 - moist) + mx(4 + h) * moist) * tone; }
    if (tidal || G.w && !(z > 13 && z < 18)) { const Y = .3 * dirt[o3] + .59 * dirt[o3 + 1] + .11 * dirt[o3 + 2], P0 = [1.17, .955, .77], e = (z === 13 && E < 566000 ? .036 : .029) * (1 + .35 * a19 + .25 * n2 + .3 * a55 + .3 * a150) / Math.max(Y, .004); for (let h = 0; h < 3; h++) dirt[o3 + h] = (.15 * dirt[o3 + h] + .85 * Y * P0[h]) * e; } // wetland ground is near-black peat, after Kevin's peat picture; Richmond's salt marsh a touch grayer, its survey soil is silty clay
    if (z === 14 && dq) { const X = cl(x / 10 + HM, 1, HW - 2.001), Y = cl(y / 10 + HM, 1, HW - 2.001), a = X | 0, b = Y | 0, U = X - a, V = Y - b, p = b * HW + a, at = (f, p) => (f[p] * (1 - U) + f[p + 1] * U) * (1 - V) + (f[p + HW] * (1 - U) + f[p + HW + 1] * U) * V, [fw, fl] = dq;
      let ux = at(fl, p + 1) - at(fl, p - 1) - .5 * (at(fw, p + 1) - at(fw, p - 1)), uy = -(at(fl, p + HW) - at(fl, p - HW)) + .5 * (at(fw, p + HW) - at(fw, p - HW)); const le = Math.hypot(ux, uy) || 1; ux /= le; uy /= le; if (O) { const X = cl((x + 5 * n17 + 2.5 * n6) / 5 + 24, 0, 367.99), Y = cl((y + 5 * n17b + 2.5 * n6b) / 5 + 24, 0, 367.99), a = X | 0, b = Y | 0, U = X - a, V = Y - b, p = b * 369 + a; for (let h = 0; h < 3; h++) od[h] = ((O[h][p] * (1 - U) + O[h][p + 1] * U) * (1 - V) + (O[h][p + 369] * (1 - U) + O[h][p + 370] * U) * V) / 255; } mudAt(E, N, at(fw, p), at(fl, p), ux, uy, bank, od, mo);
      for (let h = 0; h < 3; h++) dirt[o3 + h] = mo[h]; crack[o] = 255 * mo[3]; run_[o] = 255 * ((Math.atan2(-uy, ux) / Math.PI + 2) % 1); wet[o] = 127 + 21 * mo[4]; rc[o] = 0; if (score) un[o] = 0; continue; }
    if (z > 13 && z < 18 || z === 30) { const g = z === 17 ? st(.5 + a150 + .5 * a55, .1, .9) : (.78 + .12 * nz(E, N, 420, 211) + .05 * a150) * (.25 + .75 * st(bank + 2 * n17, 0, 16)); for (let h = 0; h < 3; h++) dirt[o3 + h] = z === 15 ? BEACH[h] * tone * .84 : z === 17 ? PAN[h] * tone * (.62 + .50 * g) : MF[h] * g; wet[o] = z === 14 ? 127 : z > 15 && z !== 17 ? 254 : 0; rc[o] = 0; if (score) un[o] = 0; continue; }
    rc[o] = k; const hill = 1 - flat;
    // rock: beds stand out as broken ledges along their own direction, lava and Franciscan rock as separate knobs
    const af = q.strike, ax = cl((x + 100) / 100, 0, af.w - 1.001), ay = cl((y + 100) / 100, 0, af.w - 1.001), an = af.a[(ay | 0) * af.w + (ax | 0)], dE = Math.sin(an), dN = Math.cos(an); let sk = 0;
    if (hill > .05 && !tidal) { if (R.s > .25) { const g = 11 * R.s; for (let e = -3; e < 4; e++) sk += nz(E + e * g * dE, N + e * g * dN, 13, 207); sk *= .62; } else sk = 1.25 * nz(E, N, 24, 208) + .6 * n2; }
    const sc = hill > .05 && !tidal ? 1.0 * thin + .55 * sk + .45 * a55 + .35 * a150 + .3 * n2 + R.h - 1.2 * (1 - hill) : -9;
    if (score) { S[o] = sc; un[o] = u; }
    const over = sc - G.t, blk = nz(E, N, 38, 212) * .7 + .55 * n17 + .5 * n2 + .55 * n6 + .6 * nz(E, N, 4.6, 209) + .5 * sk, ro = st(over, -.02, .5) * st(blk + .5 * st(over, 0, 1), -.05, .5), scree = st(over, -.8, .3) * .62;
    let gr = c[10] * cl(.75 + .7 * a19 + .6 * n2 + .5 * nz(E, N, 4.2, 210) + .5 * thin, .1, 1.7) + scree * st(.4 + .7 * n2 + .6 * n6, .1, .9) + .16 * hill * st(run, .3, 1) * st(.4 + n6 + .5 * n2, .2, .9) * (R.h > -.3 ? 1 : .5) + hill * (.035 + .14 * st(a19 + .7 * n2 + .5 * n6 + .6 * thin, .2, 1.1));
    if (bank < 5 && hill > .1) gr = Math.max(gr, .75 * (1 - st(bank + 2.5 * n6, .5, 5)) * st(.55 + .6 * n2 + .4 * a19, .2, .8) * hill);
    crack[o] = 255 * (c[11] || k === 1 ? 0 : 1) * flat * (1 - moist) * st(.35 + a55 + .4 * a19, .1, .9) * (tidal ? .3 : .75); run_[o] = ((an / Math.PI % 1 + 1) % 1) * 255;
    gravel[o] = 255 * cl(gr, 0, .9); rock[o] = 255 * ro;
  }
  return { dirt, gravel, rock, rc, wet, crack, run: run_, S, un, FN };
}
// meters to the nearest creek bank (below 0 in the water), on the 2 m grid
export function banks(creeks) {
  const N = 821, B = new Float32Array(N * N).fill(99), f = (v, u) => Math.min(N - 1, Math.max(0, u((v + FM) / 2)));
  for (const c of creeks) for (let s = 0; s + 5 < c.length; s += 3) { const ax = c[s], ay = c[s + 1], dx = c[s + 3] - ax, dy = c[s + 4] - ay, R = Math.max(c[s + 2], c[s + 5]) + 17, L = dx * dx + dy * dy || 1;
    for (let j = f(Math.min(ay, ay + dy) - R, Math.floor); j <= f(Math.max(ay, ay + dy) + R, Math.ceil); j++) for (let i = f(Math.min(ax, ax + dx) - R, Math.floor); i <= f(Math.max(ax, ax + dx) + R, Math.ceil); i++) { const x = i * 2 - FM, y = j * 2 - FM, t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / L)), d = Math.hypot(x - ax - dx * t, y - ay - dy * t) - c[s + 2] - (c[s + 5] - c[s + 2]) * t; if (d < B[j * N + i]) B[j * N + i] = d; } }
  return { B, at: (x, y) => B[f(y, Math.round) * N + f(x, Math.round)] };
}
// how many stones, boulders and ledges per square meter a spot carries
const many = [(g, k) => g + k < .05 ? 0 : 1.5 * g * g + .9 * g * k + .35 * k, (g, k) => .035 * g * g + .20 * k * k, (g, k) => k < .3 ? 0 : .03 * (k - .3)];
export function growStones(r, q, cx, cy, kinds) { // stones rooted in this 32 m cell, as growChunk packs plants
  const CH = 32, x0 = cx * CH, y0 = cy * CH, R = rng(Math.round(q.E0 / CH) + cx, Math.round(-q.N0 / CH) + cy, 11), out = [], off = [0], at = (x, y) => Math.min(820, Math.max(0, Math.round((y + FM) / 2))) * 821 + Math.min(820, Math.max(0, Math.round((x + FM) / 2)));
  for (let t = 0; t < kinds.length; t++) { const f = many[t]; let top = 0; for (let j = 0; j <= CH; j += 2) for (let i = 0; i <= CH; i += 2) { const o = at(x0 + i, y0 + j), d = r.wet[o] ? 0 : f(r.gravel[o] / 255, r.rock[o] / 255); if (d > top) top = d; }
    for (let n = Math.floor(top * CH * CH + R()); n > 0; n--) { const x = x0 + R() * CH, y = y0 + R() * CH, o = at(x, y), u = R(), h = R() * 65535, v = R(); if (r.wet[o] || q.B[o] < -.3 || R() * top >= f(r.gravel[o] / 255, r.rock[o] / 255)) continue; out.push(Math.max(0, Math.min(65535, x / 1600 * 65535)), Math.max(0, Math.min(65535, y / 1600 * 65535)), Math.round((.03 + .97 * u ** (t ? 2.2 : 3.5)) * 255) << 8 | v * 255, h); }
    off.push(out.length / 4); }
  return { a: new Uint16Array(out), off: new Uint16Array(off) };
}
