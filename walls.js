// Rock on the county block's cut sides.
// What is data: which package of rock sits where and how it folds (USGS Bay Area 3D model: zone.png, strat.png), the order,
// thickness and colour of the formations in each package, and each formation's rock mix and bedding (USGS OFR 94-622: beds.json).
// What is drawn: the single beds and grain. No survey maps those, so they are generated to fit each formation's mix.
const BEDS = 8192;                                 // most texels in one package's bed log (about 1 m of rock each); fewer where the graphics chip takes no picture that wide
const KIND = [[162, 154, 134], [88, 87, 82], [140, 124, 104], [74, 71, 68], [207, 202, 189], [125, 100, 80], [122, 118, 106]]; // sand, shale, conglomerate, lava, tuff, chert, silt
const RING = 253000;                                // length of the county line in metres
const HARD = [0.72, 0.18, 0.95, 0.85, 0.42, 0.8, 0.34], THICK = [1.25, 0.6, 1.3, 4, 0.9, 0.35, 0.7];
const LOOSE = [ // young deposits, which the report doesn't divide: land (sand, gravel, silt) and bay (mud with thin silt and sand)
  [[1500, [204, 184, 140], [0.45, 0.1, 0.25, 0, 0, 0, 0.2], 1.6]], [[1500, [92, 94, 87], [0.12, 0.68, 0, 0, 0, 0, 0.2], 0.8]]];

function rng(a) { return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// One package: a column of beds from its base up. Both versions (v) share the formations and the thicker bed groups; only single beds differ.
function bedLog(col, seed, v, out, at, NB) {
  const top = col[col.length - 1][0], m = top / NB, acc = new Float32Array(NB * 5);
  const put = (a, b, c) => { for (let i = Math.floor(a / m); i <= b / m && i < NB; i++) { const w = Math.min(b, (i + 1) * m) - Math.max(a, i * m); if (w > 0) { const o = i * 5; acc[o] += c[0] * w; acc[o + 1] += c[1] * w; acc[o + 2] += c[2] * w; acc[o + 3] += c[3] * w; acc[o + 4] += w; } } };
  let z = 0;
  col.forEach(([end, rgb, mix, bed], u) => {
    const G = rng(seed * 1009 + u * 97 + 5), B = rng(seed * 7919 + u * 131 + v * 3571 + 11), main = mix.indexOf(Math.max(...mix));
    const colour = mix.map((_, k) => KIND[k].map((c, q) => k === main ? rgb[q] : c * 0.55 + rgb[q] * 0.45));
    let gEnd = z, gFine = 0, mFine = 0, flip = G() < 0.5 ? 1 : -1, gTone = 1, mEnd = z, mTone = 1, last = -1;
    while (z < end - 0.01) {
      if (z >= mEnd) { mEnd = z + 70 + 170 * G(); mTone = 0.74 + 0.52 * G(); flip = -flip; mFine = flip * (0.35 + 0.65 * G()); }                 // members
      if (z >= gEnd) { gEnd = z + (4 + 56 * G() * G() * G()) * Math.max(1, Math.sqrt(bed / 2.5)); gFine = 0.9 * mFine + 0.6 * (G() * 2 - 1); gTone = 0.80 + 0.40 * G(); } // bed groups, sandier or muddier
      const w = mix.map((x, k) => x * Math.exp((HARD[k] < 0.5 ? 1.3 : -1.3) * gFine) * (k === last && x < 0.999 ? 0.45 : 1));
      let r = B() * w.reduce((a, b) => a + b, 0), k = 0; while (k < 6 && (r -= w[k]) > 0) k++;
      while (!mix[k]) k = main;
      const t = Math.min(end - z, Math.max(0.15, bed * THICK[k] * Math.exp((B() + B() + B() - 1.5) * 1.5))), l = gTone * mTone * (0.80 + 0.40 * B());
      put(z, z + t, [colour[k][0] * l, colour[k][1] * l, colour[k][2] * l, HARD[k] * 255 * (0.85 + 0.15 * B())]); z += t; last = k;
    }
    z = end;
  });
  for (let i = 0; i < NB; i++) for (let q = 0; q < 4; q++) out[at + i * 4 + q] = Math.min(255, acc[i * 5 + q] / Math.max(acc[i * 5 + 4], 1e-6));
}

const GLSL_NOISE = `
uint hu(uint x){ x ^= x >> 16; x *= 0x7feb352du; x ^= x >> 15; x *= 0x846ca68bu; return x ^ (x >> 16); }
float uf(uint x){ return float(x >> 8) / 16777216.0; }
float h1(float n){ return uf(hu(floatBitsToUint(n + 0.5))); }
uint hp(vec2 p){ return hu(uint(int(p.x)) * 0x9E3779B1u ^ hu(uint(int(p.y)))); }
float h2(vec2 p){ return uf(hp(floor(p))); }
vec2 h22(vec2 p){ uint a = hp(floor(p)); return vec2(uf(a), uf(hu(a + 77u))); }
float vn(vec2 p){ vec2 i = floor(p), f = p - i; f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++){ s += a * vn(p); p = p * 2.03 + 17.0; a *= 0.5; } return s; }
float fb2(vec2 p){ return 0.62 * vn(p) + 0.32 * vn(p * 2.03 + 17.0); }
// cells: x = distance to nearest seed, y = id
vec2 cells(vec2 p){ vec2 i = floor(p), f = p - i; float d = 9.0, id = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++){ vec2 g = vec2(x, y), r = g + h22(i + g) - f; float e = dot(r, r);
    if (e < d){ d = e; id = uf(hu(hp(i + g) + 5u)); } } return vec2(sqrt(d), id); }
float vis(float scale, float w){ return 1.0 - smoothstep(0.3 * scale, 1.2 * scale, w); } // fade a detail by the metres one pixel covers
`;

// PASS 0: rock drawn in full (close up, and once into the far-away picture). The side is a fresh, flat cut: no relief and no weathering, only the rock itself.
const ROCK = `
int cell(int x, int y){ return int(texelFetch(zoneT, ivec2((x % NX + NX) % NX, clamp(y, 0, NY - 1)), 0).r * 255.0 + 0.5); } // low half: the package; high half: how near a contact is
int code(int x, int y){ return cell(x, y) & 15; }
vec4 bs(float f){ float g = 1.0 - f, f2 = f * f, f3 = f2 * f; return vec4(g * g * g, 3.0 * f3 - 6.0 * f2 + 4.0, -3.0 * f3 + 3.0 * f2 + 3.0 * f + 1.0, f3) / 6.0; }
// breaks across the beds: each layer of blocks has its own spacing, so a crack stops at the bed it breaks
float joints(vec2 q, float len, float hgt, float w){ if (w > hgt * 0.108) return 0.0; float r = floor(q.y / hgt), l = len * (0.6 + 0.8 * h1(r * 3.1)), x = q.x / l + h1(r) * 9.0 + (q.y / hgt - r) * (h1(r + 0.7) - 0.5) * 0.35;
  x += (vn(q / (hgt * 0.3)) - 0.5) * 0.05; float c = floor(x + 0.5), on = step(0.55, h2(vec2(c, r)));
  return on * smoothstep(max(min(0.012 * len, 0.35), 0.8 * w), 0.0, abs(x - c) * l) * vis(hgt * 0.09, w); }
vec3 rock(vec2 P, float w, float uu){
  vec2 P0 = P;
  P += (vec2(vn(P / vec2(900.0, 620.0)), vn(P / 600.0 + 40.0)) - 0.5) * vec2(90.0, 12.0); uu += (P.x - P0.x) / ${RING}.0; // lets a contact wander a little instead of running dead straight
  // which package: a smooth vote of the 16 nearest samples of the model, each counting for less the nearer it is to a contact,
  // so contacts run as smooth curves and not as steps
  const int st = 2; vec2 q = vec2(uu * float(NX) - 0.5, (zmax - P.y) / float(10 * st));
  ivec2 i0 = ivec2(floor(q)) - 1; vec4 bx = bs(fract(q.x)), by = bs(fract(q.y)); int c[16]; float sure[16]; c[0] = code(i0.x, i0.y * st); // inside one package (nearly everywhere) a few samples settle it
  bool same = code(i0.x + 3, i0.y * st) == c[0] && code(i0.x, (i0.y + 3) * st) == c[0] && code(i0.x + 3, (i0.y + 3) * st) == c[0] && code(i0.x + 1, (i0.y + 1) * st) == c[0] && code(i0.x + 2, (i0.y + 2) * st) == c[0];
  if (!same) for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) { int v = cell(i0.x + i, (i0.y + j) * st); float n = float(15 - (v >> 4)) / 15.0; c[j * 4 + i] = v & 15; sure[j * 4 + i] = n * n + 0.002; }
  int win = c[0]; float m1 = 1.0, m2 = 0.0, side = 0.0;
  if (!same){ m1 = -1.0;
    for (int a = 0; a < 16; a++){ int k = c[a]; bool seen = false; for (int b = 0; b < a; b++) if (c[b] == k) seen = true; if (seen) continue;
      float t = 0.0; for (int b = 0; b < 16; b++) if (c[b] == k) t += bx[b % 4] * by[b / 4] * sure[b];
      if (t > m1){ m2 = m1; m1 = t; win = k; } else m2 = max(m2, t); }
    m2 = max(m2, 0.0); float L = 0.0, Rr = 0.0; for (int j = 0; j < 4; j++){ if (c[j * 4] == win) L += by[j]; if (c[j * 4 + 3] == win) Rr += by[j]; } side = abs(L - Rr); }
  vec3 pl = pal[win]; float slot = pl.x, layer = pl.z;
  // height in the package's column, from samples of the same package only (it grows 1 m per metre up)
  float s = 0.0, sw = 0.0, sL = 0.0, sR = 0.0, wL = 0.0, wR = 0.0; {
    for (int a = 0; a < 4; a++) for (int r = 0; r < 4; r++){ if (!same && c[r * 4 + a] != win) continue; int X = i0.x + a, Y = (i0.y + r) * st / 2;
      vec2 t = texelFetch(stratT, ivec2((X % NX + NX) % NX, clamp(Y, 0, NS - 1)), 0).rg; float v = (t.x * 65280.0 + t.y * 255.0) * 0.25 - 4000.0 + P.y - (zmax - 20.0 * float(Y)), k = bx[a] * by[r] + 1e-5;
      s += v * k; sw += k; if (a < 2){ sL += v * k; wL += k; } else { sR += v * k; wR += k; } }
    s = sw > 0.0 ? s / sw : P.y + 3000.0; }
  P = P0; float dip = wL > 1e-4 && wR > 1e-4 ? clamp((sR / wR - sL / wL) / 60.0, -2.0, 2.0) : 0.0;
  vec3 col = vec3(0.16, 0.33, 0.48);
  if (slot > 0.5 && slot < 4.5){                                                       // bedded rock
    if (slot < 1.5 && vBay > 0.5) layer = 7.0;
    vec3 ct = colTop[int(layer)]; float T = ct.x, lod = log2(max(w * 0.6 * sqrt(1.0 + dip * dip) * float(NB) / T, 1.0));
    // formations and bed groups thicken and thin along the wall (never enough to change their order), beds swell a little
    float sb = s + (vn(vec2(P.x / 4200.0, s / 420.0)) - 0.5) * 160.0 + (vn(vec2(P.x / 1500.0 + 7.0, s / 130.0)) - 0.5) * 24.0 + (vn(vec2(P.x / 500.0, s / 90.0)) - 0.5) * 4.0;
    float lens = smoothstep(0.32, 0.68, vn(vec2(P.x / 2600.0, s / 700.0 + layer * 40.0)) * 0.7 + vn(vec2(P.x / 900.0, s / 240.0)) * 0.3);   // single beds are not endless: over a kilometre or so they fade out and others take their place
    if (sb < 0.0) sb = mod(sb, ct.y); else if (sb > T) sb = T - ct.z + mod(sb - T, ct.z); // past the listed rock: more of the lowest or highest
    vec4 A = textureLod(bedT, vec3(sb / T, 0.5, layer * 2.0), lod), B = textureLod(bedT, vec3(sb / T, 0.5, layer * 2.0 + 1.0), lod), K = mix(A, B, lens);
    col = K.rgb;
    vec2 F = vec2(P.x, sb);
    // grain along the bedding at every scale the screen can show
    float g = 0.0, soft = 1.0 - smoothstep(0.3, 0.6, K.a);
    if (w < 6.0) g += (vn(F / vec2(160.0, 3.0) + 3.0) - 0.5) * 0.14 * vis(3.0, w); if (w < 1.2) g += (vn(F / vec2(45.0, 0.7) + 7.0) - 0.5) * mix(0.10, 0.30, soft) * vis(0.7, w);
    if (w < 0.4) g += (vn(F / vec2(9.0, 0.16) + 11.0) - 0.5) * mix(0.10, 0.34, soft) * vis(0.16, w); if (w < 0.1) g += (vn(F / vec2(1.2, 0.04) + 13.0) - 0.5) * mix(0.08, 0.3, soft) * vis(0.04, w) + (vn(P / 0.03) - 0.5) * mix(0.3, 0.05, soft) * vis(0.03, w);
    col *= 1.0 + g;
    if (K.a > 0.80 && w < 0.5){ vec2 cc = cells(P / 0.35); col = mix(col, vec3(0.30 + 0.45 * cc.y, 0.29 + 0.40 * cc.y, 0.27 + 0.34 * cc.y), smoothstep(0.42, 0.34, cc.x) * 0.6 * vis(0.35, w) * smoothstep(0.80, 0.88, K.a)); } // pebbles
    float brittle = smoothstep(0.25, 0.7, K.a), j = max(joints(F, 9.0, 3.2, w), joints(F, 1.6, 0.6, w)) * brittle;
    col *= 1.0 - 0.22 * j;
  } else if (slot > 4.5 && slot < 5.5){                                                // Franciscan Complex: stacked slabs of greywacke and sheared shale with hard blocks
    vec2 Pw = P + vec2(fb2(P / 2600.0), fb2(P / 2600.0 + 9.0)) * 560.0;
    float u = Pw.y + Pw.x * 0.28 + (fb2(Pw / vec2(5000.0, 900.0)) - 0.47) * 700.0 + (vn(Pw / vec2(500.0, 160.0)) - 0.5) * 50.0;
    float uq = u + 260.0 * sin(u / 610.0) + 120.0 * sin(u / 233.0), sid = floor(uq / 620.0), sf = fract(uq / 620.0), cut = 0.15 + 0.7 * h1(sid * 7.3), id = sf < cut ? sid * 2.0 : sid * 2.0 + 1.0, kind = h1(id * 13.7), isMel = step(0.55, kind);
    vec2 F = vec2(Pw.x, u); float fol = 0.5;
    if (isMel < 0.5){
    // greywacke: sandstone beds in groups, thin dark shale between
    float bt = mix(7.0, 16.0, h1(id * 3.1)), bd = u / bt + (vn(vec2(Pw.x / 2600.0, u / 34.0)) - 0.5) * 3.2 + (vn(vec2(Pw.x / 900.0, u / 13.0)) - 0.5) * 0.9, bi = floor(bd), bf = bd - bi, sh = 0.10 + 0.22 * h1(bi * 1.7);
    // groups of beds from a few hundred metres down, each its own tone, some of them mostly shale
    float t1 = u / 190.0 + (vn(Pw / vec2(3000.0, 500.0)) - 0.5) * 2.0, t2 = u / 47.0 + (vn(Pw / vec2(1700.0, 140.0) + 4.0) - 0.5) * 2.4, a1 = h1(floor(t1) * 3.7 + id), a2 = h1(floor(t2) * 5.9 + id), a3 = h1(bi * 9.7);
    vec3 gw = mix(vec3(0.40, 0.40, 0.36), vec3(0.55, 0.54, 0.46), h1(id * 17.0)) * (0.80 + 0.40 * a1) * mix(1.0, 0.76 + 0.48 * a2, vis(60.0, w)) * mix(1.0, 0.78 + 0.44 * a3, vis(bt * 1.4, w));
    gw = mix(gw, vec3(0.27, 0.275, 0.265), step(0.72, a1) * 0.45 + step(0.74, a2) * 0.5 * vis(60.0, w));
    gw = mix(gw, vec3(0.24, 0.245, 0.24), smoothstep(sh + 0.04, sh, bf) * 0.7 * vis(bt * 0.4, w) * smoothstep(0.3, 0.6, vn(vec2(Pw.x / 420.0, bi * 0.7))));
    if (w < 1.32) gw *= 1.0 + (vn(vec2(Pw.x / 60.0, u / 1.1)) - 0.5) * 0.22 * vis(1.1, w);
    col = gw; if (w < 1.2){ float j = max(joints(F, 26.0, 11.0, w), joints(F, 5.0, 2.2, w)); col *= 1.0 - 0.2 * j; }
    } else { fol = fbm(Pw / vec2(260.0, 40.0) + fb2(Pw / 700.0) * 2.5);
    vec3 mel = mix(vec3(0.29, 0.30, 0.285), vec3(0.45, 0.45, 0.40), fol) * (0.86 + 0.28 * vn(F / vec2(420.0, 34.0)));
    float m = (vn(F / vec2(900.0, 90.0) + 3.0) - 0.5) * 0.36 * vis(90.0, w); if (w < 31.0) m += (vn(F / vec2(260.0, 26.0) + 5.0) - 0.5) * 0.34 * vis(26.0, w); if (w < 7.2) m += (vn(F / vec2(70.0, 6.0)) - 0.5) * 0.30 * vis(6.0, w);
    if (w < 1.2) m += (vn(F / vec2(12.0, 1.0)) - 0.5) * 0.30 * vis(1.0, w); if (w < 0.216) m += (vn(F / vec2(2.0, 0.18)) - 0.5) * 0.28 * vis(0.18, w);
    col = mel * (1.0 + m) * mix(1.0, 0.8, smoothstep(0.06, 0.0, abs(fol - 0.5)) * vis(40.0, w)); if (kind > 0.97) col = mix(col, vec3(0.36, 0.40, 0.34) * (0.9 + 0.2 * fol), 0.6); }
    float fd = min(min(sf, 1.0 - sf), abs(sf - cut)) * 620.0;                            // the faults between slabs
    col = mix(col, vec3(0.17, 0.18, 0.17), smoothstep(max(2.0 * w, 6.0), 0.0, fd) * 0.5);
    // blocks at three sizes (hundreds, tens and a few metres), as in the real rock
    for (int k = 0; k < 3; k++){ float z = k == 0 ? 1.0 : k == 1 ? 0.22 : 0.04; vec2 S = vec2(560.0, 170.0) * z; if (w > 200.0 * z) break;
      vec2 cc = cells(F / S + float(k) * 19.0); if (h1(cc.y * 91.0) < mix(0.95, k == 0 ? 0.66 : 0.78, isMel) || cc.x > 0.52) continue;   // most of the rock has no block
      float t = h1(cc.y * 53.0), rr = mix(0.12, 0.44, h1(cc.y * 29.0) * h1(cc.y * 37.0) + 0.15), b = smoothstep(rr, rr * 0.8, cc.x + (vn(P / (S.y * 0.25)) - 0.5) * 0.14) * vis(S.y, w); if (b <= 0.0) continue;
      vec3 blk = t < 0.14 ? mix(vec3(0.41, 0.28, 0.24), vec3(0.51, 0.36, 0.30), smoothstep(0.35, 0.65, abs(fract((P.y + P.x * 0.2 + vn(P / 8.0) * 3.0) / 1.4) * 2.0 - 1.0)) * vis(1.4, w) + 0.5 * (1.0 - vis(1.4, w)))
        : t < 0.6 ? vec3(0.33, 0.39, 0.31) : t < 0.9 ? vec3(0.56, 0.54, 0.47) : vec3(0.40, 0.43, 0.45);  // ribbon chert, greenstone, sandstone, blueschist
      col = mix(col, mix(blk, vec3(dot(blk, vec3(0.33))), 0.35) * (0.72 + 0.44 * fbm(P / (S.y * 0.3))) * (0.8 + 0.3 * h1(cc.y * 11.0)), b * 0.8); }
    if (w < 0.48) col *= 1.0 + (vn(P / 0.4) - 0.5) * 0.2 * vis(0.4, w) + (vn(P / 0.06) - 0.5) * 0.16 * vis(0.06, w);
  } else if (slot > 5.5){                                                              // Coast Range ophiolite: sheared serpentinite with pale veins
    float r = abs(fbm(P / 25.0 + fbm(P / 80.0) * 2.0) - 0.5), big = fbm(P / vec2(300.0, 110.0));
    col = mix(vec3(0.17, 0.24, 0.20), vec3(0.27, 0.36, 0.29), big) * (1.0 + (fbm(P / vec2(30.0, 9.0)) - 0.5) * 0.7 * vis(9.0, w) + (vn(P / vec2(4.0, 1.2)) - 0.5) * 0.3 * vis(1.2, w) + (vn(P / 0.3) - 0.5) * 0.25 * vis(0.3, w));
    col = mix(col, vec3(0.55, 0.66, 0.54), smoothstep(0.03, 0.0, r) * vis(4.0, w) * 0.8);
  }
  // contacts between packages; where one runs steeply up the wall it is a fault, with a darker band of crushed rock
  if (!same && slot > 0.5){ float mg = m1 - m2, dp = vTop - P0.y, d = mg * mix(mix(40.0, 120.0, smoothstep(60.0, 260.0, dp)), 280.0, smoothstep(700.0, 1600.0, dp)); float f = smoothstep(0.25, 0.6, side), gw = mix(5.0, 24.0, f); gw = max(gw, 1.1 * w);
    float k = 1.0 - smoothstep(gw * 0.35, gw, d * mix(1.0, 2.2, f)); col = mix(col, vec3(0.15, 0.15, 0.145) * (0.7 + 0.6 * vn(P / vec2(3.0, 9.0))), k * mix(0.28, 0.65, f)); }
  // soil and stained rock just under the ground, a few metres
  if (vBay < 0.5 && slot > 0.5){ float d = vTop - P0.y, wz = 3.0 + 5.0 * vn(vec2(P0.x / 90.0, 1.7)); if (d < wz) col = mix(col, vec3(0.36, 0.28, 0.21) * (0.85 + 0.3 * vn(P0 / vec2(6.0, 1.5))), smoothstep(wz, wz * 0.3, d) * 0.8); }
  return col * pl.y;
}
`;

// zoneIm, stratIm: the two pictures (bitmaps); beds: beds.json; n: samples along the line; pixels: bitmap -> RGBA bytes; curve: GLSL for Earth's curve
export function makeWall(THREE, { zoneIm, stratIm, beds, zmax, maxTex, pixels, curveKS }) {
  const n = zoneIm.width, NX = Math.min(n, maxTex), NB = Math.min(BEDS, maxTex), NY = zoneIm.height, NS = stratIm.height, near = t => { t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.unpackAlignment = 1; t.needsUpdate = true; t.onUpdate = () => { t.image.data = null; t.onUpdate = null; }; return t; };
  const col = i => NX === n ? i : Math.floor((i + 0.5) * n / NX);
  // package map, one byte a sample; pal says what each code is: rock group, tone of its fault block, bed log
  const pal = [], seen = new Map(), zb = new Uint8Array(NX * NY); { const p = pixels(zoneIm);
    for (let r = 0; r < NY; r++) for (let i = 0; i < NX; i++) { const o = (r * n + col(i)) * 4, R = p[o] & 15, k = R << 16 | p[o + 1] << 8 | p[o + 2]; let c = seen.get(k);
      if (c === undefined) { seen.set(k, c = pal.length); pal.push(new THREE.Vector3(R, p[o + 1] / 248, p[o + 2] < 255 ? p[o + 2] : 6)); } zb[r * NX + i] = c | p[o] & 240; } }
  while (pal.length < 24) pal.push(new THREE.Vector3());
  const sb = new Uint8Array(NX * NS * 2); { const p = pixels(stratIm); for (let r = 0; r < NS; r++) for (let i = 0; i < NX; i++) { const o = (r * n + col(i)) * 4, q = (r * NX + i) * 2; const h = (p[o] << 8 | p[o + 1]) + 16000, g = 2 * r * NX + i, a = q - NX * 2;   // stored 4000 m up, so it can go below 0
      // the picture stops at 0, the base of the listed rock; below that the lowest rock carries on down
      const v = h === 16000 && r > 0 && (zb[g] & 15) === (zb[g - 2 * NX] & 15) ? Math.max(0, (sb[a] << 8 | sb[a + 1]) - 80) : h; sb[q] = v >> 8; sb[q + 1] = v & 255; } }
  if (zoneIm.close) { zoneIm.close(); stratIm.close(); }
  const cols = [...beds.cols, ...LOOSE], log = new Uint8Array(NB * 4 * cols.length * 2); cols.forEach((c, i) => { for (const v of [0, 1]) bedLog(c, i + 1, v, log, (i * 2 + v) * NB * 4, NB); });
  const bedT = new THREE.DataArrayTexture(log, NB, 1, cols.length * 2); bedT.wrapS = THREE.RepeatWrapping; bedT.magFilter = THREE.LinearFilter; bedT.minFilter = THREE.LinearMipmapLinearFilter; bedT.generateMipmaps = true; bedT.needsUpdate = true;
  const uniforms = { zoneT: { value: near(new THREE.DataTexture(zb, NX, NY, THREE.RedFormat)) }, stratT: { value: near(new THREE.DataTexture(sb, NX, NS, THREE.RGFormat)) }, bedT: { value: bedT }, pal: { value: pal }, colTop: { value: cols.map(c => { const m = c.length, t = c[m - 1][0]; return new THREE.Vector3(t, c[0][0], t - (m > 1 ? c[m - 2][0] : 0)); }) },
    zmax: { value: zmax }, L: { value: new THREE.Vector3(-0.55, 0.55, 0.65).normalize() }, wxK: { value: 1 }, wxC: { value: new THREE.Vector3(1, 1, 1) } };
  const vs = pos => `uniform float uOff; attribute float sd; attribute float bay; attribute float gtop; varying vec2 vUv; varying vec2 vP; varying vec3 vN; varying vec3 vW; varying float vBay; varying float vTop;
void main(){ vUv = uv; vP = vec2(sd, position.y); vN = normalize(mat3(modelMatrix) * normal); vW = (modelMatrix * vec4(position, 1.0)).xyz; vBay = bay; vTop = gtop; ${pos} }`;
  const head = `precision highp float; precision highp int; precision highp sampler2DArray;
uniform sampler2D zoneT; uniform sampler2D stratT; uniform sampler2DArray bedT; uniform vec3 pal[24]; uniform vec3 colTop[${cols.length}]; uniform float zmax; uniform vec3 L; uniform float wxK; uniform vec3 wxC;
varying vec2 vUv; varying vec2 vP; varying vec3 vN; varying vec3 vW; varying float vBay; varying float vTop;
const int NX = ${NX}, NY = ${NY}, NS = ${NS}, NB = ${NB};${GLSL_NOISE}${ROCK}`;
  // the far-away picture: colour only
  const bakeM = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...uniforms, uOff: { value: 0 } }, vertexShader: vs('gl_Position = vec4((uv + vec2(uOff, 0.0)) * 2.0 - 1.0, 0.0, 1.0);'),
    fragmentShader: head + `void main(){ gl_FragColor = vec4(rock(vP, max(length(fwidth(vP)), 0.01), vUv.x), 1.0); }` });
  const wu = { ...uniforms, uOff: { value: 0 }, BW: { value: 1e9 }, bakeT: { value: null } };
  const face = full => new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: wu,
    vertexShader: vs(`vec4 mvP = modelViewMatrix * vec4(position, 1.0); mvP.xyz -= mat3(viewMatrix)[1] * (dot(vW.xz, vW.xz) * ${curveKS}); gl_Position = projectionMatrix * mvP;`),
    fragmentShader: 'uniform sampler2D bakeT; uniform float BW;\n' + (full ? head : `precision highp float; uniform vec3 L; uniform float wxK; uniform vec3 wxC; varying vec2 vUv; varying vec2 vP; varying vec3 vN; varying vec3 vW;\n`) + `void main(){ vec3 col;
  ${full ? `float w = max(length(fwidth(vP)), 0.01); vec2 ux = dFdx(vUv), uy = dFdy(vUv);
  if (w > BW){ col = textureGrad(bakeT, vUv, ux, uy).rgb; } else col = rock(vP, w, vUv.x);` : 'col = texture2D(bakeT, vUv).rgb;'}
  vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
  col *= (0.70 + 0.30 * max(dot(n, L), 0.0)) * 0.76 * vec3(0.97, 0.98, 1.02); // even light on a flat cut
  gl_FragColor = vec4(col * wxK * wxC, 1.0); }` });
  const wallM = face(true), farM = face(false);
  // when even the nearest point of the block is too far to need the full rock, or its program isn't built yet (userData.ready), draw only the picture. c: camera, h: drawing height in pixels
  const pick = (mesh, c, h) => { const b = mesh.geometry.boundingBox || (mesh.geometry.computeBoundingBox(), mesh.geometry.boundingBox);
    mesh.material = !wallM.userData.ready || b.distanceToPoint(c.position) * 2 * Math.tan(c.fov * Math.PI / 360) / h > wu.BW.value ? farM : wallM; };
  return { wallM, farM, bakeM, pick };
}
