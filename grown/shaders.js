// shared bits: ground height, sun shadow (plants pressed along the sun onto the ground), light
export const COMMON = `
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D uH; uniform vec3 uSun, uGain; uniform float uCurve, uNew; uniform vec2 uOff; uniform vec4 uSC; /* shadow window: center x, z, half size, on */
const float SZ = 1600.;
uint pcg(uint v){ uint s = v * 747796405u + 2891336453u; uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
float hs(uint a, uint b){ return float(pcg(a * 1973u + pcg(b * 9277u + 26699u)) >> 8u) / 16777216.; }
float hgt(vec2 p){ vec2 g = clamp(p / 10., 0., 159.999); ivec2 i = ivec2(g); vec2 f = g - vec2(i); return mix(mix(texelFetch(uH, i, 0).r, texelFetch(uH, i + ivec2(1,0), 0).r, f.x), mix(texelFetch(uH, i + ivec2(0,1), 0).r, texelFetch(uH, i + ivec2(1,1), 0).r, f.x), f.y); }
vec3 hgn(vec2 p){ vec2 g = clamp(p / 10., 0., 159.999); ivec2 i = ivec2(g); vec2 f = g - vec2(i); return mix(mix(texelFetch(uH, i, 0).rgb, texelFetch(uH, i + ivec2(1,0), 0).rgb, f.x), mix(texelFetch(uH, i + ivec2(0,1), 0).rgb, texelFetch(uH, i + ivec2(1,1), 0).rgb, f.x), f.y); }
/* the Earth's curve, as for the rest of the map (index.html) */
vec4 bend(vec3 p){ vec2 q = p.xz + uOff; return vec4(p.x, p.y - dot(q, q) * uCurve, p.z, 1.); }
/* a square just grown fades in over the map's picture in fine grain */
bool fresh(vec2 f){ return uNew < 1. && fract(52.9829 * fract(dot(floor(f), vec2(.06711056, .00583715)))) > uNew; }
vec3 lin(vec3 c){ return pow(c, vec3(2.2)); }
vec3 gry(vec3 c){ return 1.2 * (.25 * c + .75 * dot(c, vec3(.30, .59, .11)) * vec3(1.01, .975, .90)); } /* loose gravel weathers gray */
`;
export const LIGHT = `
uniform sampler2D uSM; uniform float uSN;
float shade(vec3 p, float up){ if (uSC.w < .5) return 1.; vec2 q = p.xz - uSun.xz * (up / uSun.y); vec2 u = (q - uSC.xy) / uSC.z; float e = 1. - smoothstep(.86, .98, max(abs(u.x), abs(u.y))); if (e <= 0.) return 1.; u = u * .5 + .5; float d = up / 80. + .0005, s = 0.;
  vec2 t = vec2(1. / uSN); for (int i = 0; i < 4; i++) { vec2 o = vec2(i == 0 ? -.7 : i == 1 ? .7 : i == 2 ? -.35 : .35, i == 0 ? -.35 : i == 1 ? .35 : i == 2 ? .7 : -.7); s += step(1. - texture(uSM, u + o * t).r, d); } return mix(1., s * .25, e); }
vec3 lit(vec3 alb, float ndl, float sh, float ao){ vec3 amb = vec3(.40, .42, .46) * ao, sun = vec3(1.42, 1.35, 1.21); return alb * (amb + sun * max(ndl, 0.) * sh); }
vec3 enc(vec3 c){ return pow(clamp(c, 0., 1.), vec3(1. / 2.2)); }
/* the hill shadows of the whole map and its color strength (tiles.js), on everything grown; not while the square's own picture is drawn */
uniform sampler2D uRel; uniform vec4 uRelB; uniform vec2 uLook; uniform float uLive;
vec3 look(vec3 c, vec2 p){ if (uLive < .5) return c; float r = texture(uRel, vec2((p.x + uOff.x) * uRelB.x + uRelB.y, 1. - ((p.y + uOff.y) * uRelB.z + uRelB.w))).r * 1.4; c = lin(c); float hi = max(c.r, max(c.g, c.b)), st = (hi - min(c.r, min(c.g, c.b))) / max(hi, .001); /* dull colors gain most, strong ones stay */ return enc(mix(vec3(dot(c, vec3(.3, .59, .11))), c, mix(uLook.y, 1., smoothstep(.45, .8, st))) * pow(r, uLook.x)); }
`;
const PLANT_IN = `
in vec4 position; in vec4 aP;
#define aV position
 /* aV: piece id, along, side, part. aP: packed plant */
float dryK = 0.; uniform vec3 uDry; uniform vec3 uHead; uniform vec4 uDia; uniform vec4 uBl; uniform vec3 uA, uB; uniform float uWide; uniform vec2 uFade; uniform vec3 uEye; uniform float uPx, uOld; uniform vec4 uCr, uSt, uTip, uFw; uniform vec3 uLf; uniform sampler2D uStone; uniform vec3 uRA[13], uRB[13];
void unpack(out vec2 p, out float R, out float H, out float hue, out uint sd){ p = aP.xy / 65535. * SZ; float k = floor(aP.z / 256.) / 255.; hue = (aP.z - floor(aP.z / 256.) * 256.) / 255.;
#if KIND < 3
  float hb = floor(hue * 255. + .5); dryK = mod(hb, 16.) / 15.; hue = floor(hb / 16.) / 15.;
#endif
 sd = uint(aP.w) + uint(aP.x) * 31u; float d = mix(uDia.x, uDia.y, k); R = d * .5; H = d * mix(uDia.z, uDia.w, hs(sd, 991u));
#if KIND == 0 && REED > 0
  H = mix(uDia.z, uDia.w, hs(sd, 991u)) * mix(.80, 1.05, k);
#endif
}
`;
// a lump of rock cut by flat faces, different each time; the pixel works out its own face, so edges stay sharp
const FACE = `
float facet(vec3 n, uint sd, out vec3 fn){ float k = 1.; fn = n; for (int i = 0; i < 11; i++) { vec3 pl = normalize(vec3(hs(sd, uint(i) + 3u), hs(sd, uint(i) + 13u) * (i < 3 ? .5 : 1.) + (i < 3 ? .5 : 0.), hs(sd, uint(i) + 33u)) - .5); float e = mix(.42, .86, hs(sd, uint(i) + 53u)) / max(dot(n, pl), .2); if (e < k) { k = e; fn = pl; } } return k; }`;
const SPRAY = `
float spray(vec3 l){ if (l.z < 0.) return 1.; vec2 p = l.xy * 2.6 + 9.; ivec2 b = ivec2(floor(p)); vec2 f = fract(p); float m = 0.; for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { ivec2 c = b + ivec2(i, j); uint k = uint(c.x) * 131u + uint(c.y) * 977u + uint(l.z); float a = 6.2832 * hs(k, 3u); vec2 q = vec2(i, j) + vec2(hs(k, 1u), hs(k, 2u)) - f; q = vec2(q.x * cos(a) + q.y * sin(a), q.y * cos(a) - q.x * sin(a)); float e = length(q * vec2(1.45, 3.1)); if (e < 1.) m = max(m, .72 + .5 * hs(k, 4u)); } return m; }`;
const FACET = `out vec3 vLeaf; ${FACE}
out vec4 vStone; out vec3 vBox; out vec2 vTilt; flat out uint vSeed;`;
// one plant: pieces placed by hashing (plant seed, piece number), so no two plants share a shape
const BUILD = `
void build(out vec3 P, out vec3 Nn, out vec3 col, out float up, out float ao){
  vec2 c; float R, H, hue; uint sd; unpack(c, R, H, hue, sd); vec3 hg = hgn(c); float g = hg.x, D = distance(vec3(c.x, g, c.y), uEye);
  float f = 1. - smoothstep(uFade.x, uFade.y, D); uint id = uint(aV.x + .5); float r1 = hs(sd, id * 7u + 1u), r2 = hs(sd, id * 7u + 2u), r3 = hs(sd, id * 7u + 3u), r4 = hs(sd, id * 7u + 4u), r5 = hs(sd, id * 7u + 5u); vLeaf = vec3(0., 0., -1.); vec3 q; vec3 base = lin(mix(uA, uB, clamp(hue, 0., 1.))); base = mix(base, lin(uDry) * (.8 + .4 * hue), clamp(dryK * (.7 + .6 * r5), 0., 1.));
#if KIND == 0 && REED > 0
  /* reeds: stems or flat leaves standing straight up from the whole footprint, a few carry a head */
  float az = 6.2832 * r1, t = aV.y, sk = uWide > 8. ? 0. : step(1. - uSt.x, r4), le = mix(uBl.x, uBl.y, r2 * r2) * (uWide > 2. ? 1.25 : 1.), L = H * mix(.68, 1.06, r3) * (REED == 2 ? mix(1., .92, sk) : 1.), an = le + uBl.w * t * t * r5 * (1. - .8 * sk), a2 = 6.2832 * hs(sd, id * 11u + 8u); vec2 dir = vec2(cos(az), sin(az)), sdv = vec2(-dir.y, dir.x), root = vec2(cos(a2), sin(a2)) * R * 1.08 * sqrt(hs(sd, id * 11u + 9u));
  float reach = L * t * sin(an), y = L * t * cos(an), w = uBl.z * (.75 + .5 * r5);
float hd = 0.;
#if REED == 2
  { hd = step(uHead.x + .005, t) * step(t, uHead.y + .005) * sk; w = mix(w * (1. - smoothstep(.72, 1., t)) , mix(w * .33, uHead.z, hd), sk); sdv = normalize(mix(sdv, dir, .7 * (r5 - .5) * t)); }
#else
  w *= mix(1. - .75 * smoothstep(.8, 1., t), 1. + .9 * smoothstep(.86, .93, t) * (1. - smoothstep(.95, 1., t)), sk);
#endif
  if (uWide > 7.) w = (REED == 2 ? .16 : .12) * (.7 + .6 * r5) * (1. - .75 * t); else w *= mix(uWide, 1.15, hd);
  w = max(w, uPx * D * .42 * (1. - .45 * t) * (1. - .25 * hd)); q = vec3(root.x + dir.x * reach + sdv.x * w * aV.z, y, root.y + dir.y * reach + sdv.y * w * aV.z);
  Nn = normalize(vec3(dir.x * .35 + sdv.x * (r3 - .5) * 1.2, .55 + .5 * t, dir.y * .35 + sdv.y * (r3 - .5) * 1.2)); float old = step(1. - uOld - .5 * dryK, hs(sd, id * 7u + 6u)); col = base * (.62 + .62 * r2) * mix(vec3(1.), vec3(1.05, 1.02, .90), r5); col = mix(col, lin(uDry) * (.75 + .5 * r5), old * .85); col = mix(col, lin(uSt.yzw) * (.75 + .3 * r5), sk * smoothstep(HEAD, HEAD + .02, t)); ao = mix(.20, 1.14, smoothstep(.05, .85, t));
#elif KIND == 0
  /* a tuft: every blade starts from the crown of the plant and bows outward along its own curve; a few carry seed */
  float az = 6.2832 * r1, k = pow(r2, .65), ob = SKIRT == 1 ? step(1. - uOld * 2.1 * k * k, hs(sd, id * 7u + 6u)) : 0., t = aV.y, sk = uWide > 8. ? 0. : step(1. - uSt.x, r4), le = (mix(uBl.x, uBl.y, k) + .38 * ob + .62 * smoothstep(1.2, 9., uWide) * (1. - .5 * uBl.x)) * mix(1., .35, sk), L = H * (1. - .30 * ob) * mix(.62, 1.10, r3) * mix(1., 1.35, sk) * (1. - .22 * k), an = le + uBl.w * t * (.35 + .75 * r5) * (sk > .5 ? .30 + .9 * t * t : 1.); vec2 dir = vec2(cos(az), sin(az)), sdv = vec2(-dir.y, dir.x), root = dir * R * BASE * sqrt(r2) + (vec2(r5, r3) - .5) * R * .22;
  float reach = L * t * sin(le * .7 + an * .3), y = L * t * (uWide > 7. ? max(cos(mix(le, an, .55)), .12 + .3 * r5) : cos(mix(le, an, .55))); reach = min(reach, R * 1.25 * t); float tw = 2.2 * (r5 - .5) * t, w = uBl.z * (.65 + .7 * r5);
#if LEAFY == 1
  w *= sin(3.1416 * clamp(t * .86 + .10, 0., 1.)) * 1.25;
#else
  w *= mix(uWide > 8. ? 1.3 : 1. - .88 * t * t, .45 + 1.6 * smoothstep(HEAD + .06, HEAD + .16, t) * (1. - smoothstep(.90, 1., t) * .8), sk);
#endif
  if (uWide > 7.) w = R * (BASE > .5 ? (uDia.z < .6 ? .60 : .24) : .34) * (.65 + .7 * r5) / uWide; /* far off: wedges as wide as the tuft's many blades together */
  w = max(w * uWide, uPx * D * .42 * (1. - .55 * t)); sdv = normalize(sdv + dir * tw); q = vec3(root.x + dir.x * reach + sdv.x * w * aV.z, y, root.y + dir.y * reach + sdv.y * w * aV.z);
  Nn = normalize(vec3(dir.x * (.15 + .75 * t) + sdv.x * (r3 - .5) * .9, 1., dir.y * (.15 + .75 * t) + sdv.y * (r3 - .5) * .9)); float old = SKIRT == 1 ? ob : step(1. - uOld, hs(sd, id * 7u + 6u)); col = base * (.70 + .62 * r2) * mix(vec3(1.), vec3(1.07, 1.02, .88), r5 * .7); col = mix(col, lin(SKIRT == 1 ? vec3(.42, .345, .265) : vec3(.45, .42, .375)) * (.7 + .5 * r5), old * .8); col = mix(col, lin(uSt.yzw) * (.75 + .5 * r5), sk * smoothstep(HEAD, HEAD + .1, t)); ao = mix(mix(.30, .92, smoothstep(1.2, 9., uWide)), 1.12, smoothstep(.0, .75, t)) * mix(.8, 1.05, k);
#elif KIND == 1
  /* trees and shrubs: a trunk forks into limbs, each limb carries a handful of leaf bunches, each bunch many small sprays of leaves */
  vec3 n; vec2 fr = vec2(0.); uint lb = aV.w > .5 ? uint(floor(aV.x / 8.)) : uint(floor(r1 * LOBES)); float bf = uCr.x, dome;
  float la = 2.39996 * float(lb) + 6.2832 * hs(sd, 499u) + 1.1 * (hs(sd, lb + 501u) - .5), lr = uCr.y * sqrt((float(lb) + .35) / LOBES) * mix(.72, 1.12, hs(sd, lb + 521u)), ls = uCr.w * mix(.70, 1.22, hs(sd, lb + 541u)) * (1.12 - .30 * lr);
  float sq_ = mix(.80, 1.20, hs(sd, 497u)); vec2 ell = vec2(sq_, 1. / sq_); dome = sqrt(max(0., 1. - .92 * lr * lr)); vec3 e = vec3(ls * R, min(ls * R * .82, H * (1. - bf) * .40), ls * R);
  vec3 lc = vec3(cos(la) * lr * R * ell.x, 0., sin(la) * lr * R * ell.y); lc.y = H * bf + max(0., (H * (1. - bf) - e.y * 1.15) * (dome * mix(mix(.70, .22, TREE > 0 ? smoothstep(.75, 1.4, H / (2. * R)) : 0.), 1.04, hs(sd, lb + 561u)) - TREE_LOW * step(.55, hs(sd, lb + 571u)) * step(.35, lr))) + e.y * .15;
#if CONE == 1
  { float t = pow(r1, .72), y = H * mix(.14, .985, t), wh = floor(t * 34.), a3 = 6.2832 * (floor(hs(sd, id * 5u + 9u) * 7.) / 7. + hs(sd, uint(wh) + 7u)) + .55 * (r2 - .5), w = R * (1. - .95 * t) * (.68 + .45 * hs(sd, uint(wh) * 9u + uint(a3 * 3.) + 7u)), rr = w * sqrt(mix(.12, 1., r4)); n = normalize(vec3(cos(a3), .55, sin(a3))); q = vec3(cos(a3) * rr, y - rr * .30 + (r5 - .5) * .5, sin(a3) * rr); vec3 tn = normalize(n + (vec3(r4, r5, r1) - .5) * 1.8), tx = normalize(cross(tn, vec3(.31, .2, .93))), tz = cross(tn, tx); float an = r2 * 40. + aV.y * 6.2832, s = uSt.x * (R / 4.2) * uWide * (.65 + .8 * r3); q += (tx * cos(an) + tz * sin(an)) * s * (.75 + .5 * hs(sd, id * 5u + uint(aV.y * 5.))); ao = mix(.38, 1.08, clamp(rr / max(w, .01), 0., 1.)) * mix(.75, 1.05, t); Nn = normalize(n * .8 + tn * .45 + vec3(0, .15, 0)); vLeaf = vec3(vec2(cos(an), sin(an)), floor(r5 * 4000.)); }
#else
  uint sb = uint(floor(r2 * 9.)), su = lb * 16u + sb; float ga = 2.39996 * float(sb) + 6.2832 * hs(sd, lb + 601u), gz = mix(-.42, 1., (float(sb) + .5) / 9.), gs = sqrt(1. - gz * gz); vec3 sn = vec3(cos(ga) * gs, gz, sin(ga) * gs); sn = normalize(sn + (vec3(hs(sd, su + 611u), hs(sd, su + 1231u), hs(sd, su + 1871u)) - .5) * .7);
  float keep = step(uCr.z, hs(sd, su + 2531u)), sr = ls * R * mix(.34, .62, hs(sd, su + 3167u)) * mix(.45, 1., keep); vec3 sc = lc + sn * e * .84;
  float cz = 1. - 1.72 * hs(sd, id * 7u + 6u), sz = sqrt(max(0., 1. - cz * cz)), a2 = 6.2832 * r3; n = vec3(cos(a2) * sz, cz, sin(a2) * sz); vec3 tn = normalize(n + (vec3(r4, r5, hs(sd, id * 5u + 3u)) - .5) * 2.0 + vec3(0, .25, 0)), tx = normalize(cross(tn, vec3(.31, .2, .93))), tz = cross(tn, tx);
  float s = uSt.x * (TREE > 0 ? mix(.75, 1., clamp(R / 5.5, .5, 1.6)) * mix(.8, 1.25, clamp(R / 11., 0., 1.)) : max(.6, R / .9)) * uWide * (.75 + .9 * r5), an = r4 * 40. + aV.y * 6.2832; float rad = sr * (.55 + .55 * sqrt(r4)); q = sc + n * vec3(rad, rad * .78, rad) + (tx * cos(an) + tz * sin(an)) * s * (.7 + .6 * hs(sd, id * 5u + uint(aV.y * 5.)));
  vLeaf = vec3(vec2(cos(an), sin(an)), floor(r5 * 4000.));
  { vec3 d = vec3(q.x / ell.x, (q.y - H * (bf + (1. - bf) * .35)) * (R / (H * (1. - bf))) * 1.25, q.z / ell.y) / R; float dp = clamp(length(d), 0., 1.); vec3 lo = (q - lc) / e; ao = mix(.34, 1.08, smoothstep(.25, .95, dp)) * mix(.52, 1.06, smoothstep(-.75, .8, n.y * .6 + sn.y * .5)) * mix(.62, 1., smoothstep(.45, 1.05, length(lo))); Nn = normalize(n * .62 + sn * .50 + d * .35 + tn * .28 + vec3(0, .18, 0)); }
#endif
  col = base * (.70 + .52 * r4) * mix(vec3(1.), vec3(1.08, 1.02, .88), r5 * .5) * mix(.86, 1.14, hs(sd, lb + 701u));
  if (uTip.w > 0. && hs(sd, id * 5u + 7u) < uTip.w * (.3 + 1.2 * hs(sd, 977u)) * smoothstep(-.2, .5, n.y)) col = lin(uTip.rgb) * (.78 + .4 * r4); /* in flower */
  if (aV.w > .5) { /* wood */ vLeaf.z = -1.; float ta = 2.0944 * mod(aV.x, 8.), r0 = R * (CONE == 1 ? .075 : TREE > 0 ? .042 : .03); vec3 c0 = vec3(0.), c1, d1 = vec3(cos(ta), 0., sin(ta)); float hk = H * max(bf, .10) * 1.05;
    if (aV.w < 1.5) { q = d1 * r0 * mix(1.6, .9, smoothstep(0., .5, aV.y)) + vec3((hs(sd, 21u) - .5) * R * .16 * aV.y, aV.y * (CONE == 1 ? H * .9 : hk), (hs(sd, 22u) - .5) * R * .16 * aV.y); if (CONE == 1) q.xz *= 1. - .9 * aV.y; }
    else { vec3 a0 = vec3((hs(sd, 21u) - .5) * R * .16, hk * .92, (hs(sd, 22u) - .5) * R * .16), m = mix(a0, lc, .5) + vec3(hs(sd, lb + 31u) - .5, .10 * (TREE > 0 ? 1. : 0.), hs(sd, lb + 41u) - .5) * R * .22; float t = aV.y; vec3 p_ = mix(mix(a0, m, t), mix(m, lc, t), t); q = p_ + vec3(cos(ta), sin(ta) * .7, sin(ta)) * r0 * mix(.60, .10, t); }
    Nn = normalize(vec3(cos(ta), .25, sin(ta))); col = lin(uLf) * (.75 + .4 * hs(sd, uint(aV.x) + 3u)); ao = .62; }
  q.y = max(q.y, .02);
#elif KIND == 2
  /* wildflowers: open blossoms (or spikes of small ones) held over a mound of fine leaves */
  float full_ = mix(.12, 1., pow(hs(sd, 313u), 1.4)); float t = aV.y; if (aV.w < .5) { float a1 = 6.2832 * r1, rr = R * .95 * sqrt(r2), y = H * (.98 - .34 * r2) * mix(.80, 1.08, r3), up_ = 0.;
#if SPIKE == 1
    uint st_ = uint(floor(r4 * STEMS)); float sh_ = mix(.70, 1.08, hs(sd, st_ + 91u)); a1 = 6.2832 * hs(sd, st_ + 71u); rr = R * .85 * sqrt(hs(sd, st_ + 81u)); up_ = pow(r2, .9); y = H * sh_ * mix(.50, 1.02, up_); vec2 of = vec2(cos(6.2832 * r3), sin(6.2832 * r3)) * uFw.x * 1.35 * (1.15 - .85 * up_); float s = uFw.x * (1.1 - .45 * up_) * (.8 + .4 * r5);
    s = max(s * uWide, uPx * D * .40); vec3 c = vec3(cos(a1) * rr + of.x, y, sin(a1) * rr + of.y), tl = normalize(vec3(of.x, uFw.x * .7, of.y));
#else
    float s = uFw.x * (.72 + .5 * r5); s = max(s * uWide, uPx * D * .40); vec3 c = vec3(cos(a1) * rr, y, sin(a1) * rr), tl = normalize(vec3((r3 - .5) * .9 - uSun.x * .25, 1., (r5 - .5) * .9 - uSun.z * .25));
#endif
    vec3 tx = normalize(cross(tl, vec3(.31, .2, .93))), tz = cross(tl, tx); float an = t * 6.2832 + r1 * 9.; if (uFw.w > .5 && hs(sd, id * 3u + 8u) > full_) s = 0.; q = c + (tx * cos(an) + tz * sin(an)) * s * aV.z + tl * s * uFw.y * aV.z * aV.z; Nn = normalize(tl - (tx * cos(an) + tz * sin(an)) * aV.z * uFw.y + vec3(0, .3, 0)); col = base * (.80 + .36 * r4) * (.66 + .42 * aV.z);
#if SPIKE == 1
    col = mix(col, lin(uTip.rgb) * .9, uTip.w * smoothstep(.62, 1., up_ + .25 * (r5 - .5)) * .75); ao = .72 + .4 * up_;
#else
    ao = 1.02;
#endif
  } else { float az = 6.2832 * r1, k = sqrt(r2), w = uFw.z * uWide * (.7 + .6 * r5); vec2 dir = vec2(cos(az), sin(az)), sdv = vec2(-dir.y, dir.x); w = max(w * sin(3.1416 * clamp(t * .8 + .15, 0., 1.)), uPx * D * .38 * (1. - .5 * t)); float re = R * (.10 + .80 * k) * t * (.5 + .7 * r3), y = H * (.62 - .30 * k) * t * (1.25 - .45 * t) * (.35 + .85 * hs(sd, id * 7u + 6u)); { vec2 br = (vec2(hs(sd, id * 5u + 2u), hs(sd, id * 5u + 4u)) - .5) * R * .9; q.xz = br; } q = vec3(q.x + dir.x * re + sdv.x * w * aV.z, y, q.z + dir.y * re + sdv.y * w * aV.z); Nn = normalize(vec3(dir.x * .5 + sdv.x * (r3 - .5), 1., dir.y * .5 + sdv.y * (r3 - .5))); col = lin(uLf) * (.62 + .62 * r4) * mix(vec3(1.), vec3(1.06, 1.02, .88), r5); ao = .36 + .66 * t; }
#else
  /* stones: a lump pushed in and out differently each time, half sunk */
  vec4 T = texelFetch(uStone, ivec2(clamp((c + 20.) / 2. + .5, 0., 820.)), 0); int kd = int(T.b * 255. + .5); float st_ = T.a * 3.14159, big = smoothstep(1., 5., R * 2.);
  vec3 n = normalize(aV.xyz), fn; float k = facet(n, sd, fn), a = mix(hue * 6.2832, 1.5708 - st_ + (hue - .5) * 1.1, step(.7, R)), th = R * mix(.62, 1., hs(sd, 5u)) * (1. - .28 * big); q = n * k * vec3(R, H * .95, th); q.xz = mat2(cos(a), sin(a), -sin(a), cos(a)) * q.xz; q.y -= H * .2; q.y -= dot(q.xz, hg.yz); vStone = vec4(n, a); vSeed = sd; vBox = vec3(R, H, th); vTilt = hg.yz; Nn = fn;
  col = mix(uRB[kd], uRA[kd], clamp(hs(sd, 77u) * .8 + .25 * n.y + .1, 0., 1.)); col = mix(gry(col), col, smoothstep(.12, .5, R)) * (.86 + .3 * hs(sd, 78u)); ao = mix(.45, 1., smoothstep(-.1, .5, n.y));
#endif
  { float k = dot(normalize(vec3(hg.y, 1., hg.z)), uSun) / uSun.y; col *= mix(1., clamp(k, .25, 1.35), .62); }
  q *= vec3(f); up = max(q.y, 0.); vec2 xz = c + q.xz; P = vec3(xz.x, g + q.y - .015, xz.y);
}`;
export const plantV = (defs) => `${COMMON}${defs}${PLANT_IN}${FACET}${BUILD}
uniform mat4 projectionMatrix, modelViewMatrix; out vec3 vC, vN, vP; out float vU, vA;
void main(){ vec3 P, n, col; float up, ao; build(P, n, col, up, ao); vC = col; vN = n; vU = up; vA = ao; vP = P; gl_Position = projectionMatrix * modelViewMatrix * bend(P); }`;
export const plantF = `${COMMON}${LIGHT}
in vec3 vC, vN, vP, vLeaf; in float vU, vA; layout(location = 0) out vec4 o; uniform float uBaking;
${SPRAY}
void main(){ if (uBaking < .5 && fresh(gl_FragCoord.xy)) discard; float lf = spray(vLeaf); if (lf <= 0.) discard; vec3 n = normalize(vN); float d = dot(n, uSun), sh = shade(vP, vU); if (uBaking > .5) sh = mix(sh, 1., .8 * (1. - smoothstep(.8, 2., vU))); /* the shadow picture is too coarse there for small tufts */ float w = max(d, 0.) * .84 + .16 * smoothstep(-.9, .4, d); o = vec4(look(enc(lit(vC * lf, w, sh, vA)), vP.xz) * uGain, 1.); }`;
export const stoneF = `${COMMON}${LIGHT}${FACE}
in vec3 vC, vN, vP; in float vU, vA; in vec4 vStone; in vec3 vBox; in vec2 vTilt; flat in uint vSeed; layout(location = 0) out vec4 o; uniform float uBaking;
float vn(vec3 p){ ivec3 i = ivec3(floor(p)); vec3 f = fract(p); f = f*f*(3.-2.*f); float s = 0.; for (int k = 0; k < 8; k++) { ivec3 c = ivec3(k & 1, k >> 1 & 1, k >> 2); vec3 w = mix(1. - f, f, vec3(c)); c += i; s += w.x * w.y * w.z * hs(uint(c.x + 900) * 71u + uint(c.y + 900) * 4177u, uint(c.z + 900) + vSeed); } return s; }
void main(){ if (uBaking < .5 && fresh(gl_FragCoord.xy)) discard; vec3 l = normalize(vStone.xyz), fn; float k = facet(l, vSeed, fn), a = vStone.w; vec3 s = l * k * vBox; float px = length(fwidth(vP)); vec3 g = vec3(0.); float m = 0., am = 1., f = 1.6; for (int i = 0; i < 5; i++) { float w = 1. - smoothstep(.2, .6, px * f); if (w <= 0.) break; float v = vn(s * f + 40.); vec3 e = vec3(.35 / f, 0., 0.); g += w * am * (vec3(vn((s + e.xyy) * f + 40.), vn((s + e.yxy) * f + 40.), vn((s + e.yyx) * f + 40.)) - v); m += w * am * (v - .5); f *= 2.4; am *= .72; }
  fn = normalize(fn / vec3(1., clamp(vBox.y / vBox.x, .3, 1.), vBox.z / vBox.x) - g * .9); fn.xz = mat2(cos(a), sin(a), -sin(a), cos(a)) * fn.xz; fn = normalize(fn + vec3(vTilt.x, 0., vTilt.y) * .5); float d = dot(fn, uSun), bed = 1. - .22 * smoothstep(.62, .8, vn(vec3(s.x * .6, s.y * 7. / max(vBox.x, .3), s.z * .6) + 11.));
  vec3 c = vC * (1. + .55 * m) * bed; float li = smoothstep(.60, .72, vn(s * 5. + 90.)) * smoothstep(.2, .7, fn.y); c = mix(c, lin(vec3(.57, .55, .47)), li * .22); float ao = mix(.45, 1., smoothstep(0., .45 * vBox.y, vU)) * (.8 + .2 * fn.y); o = vec4(look(enc(lit(c, d, shade(vP, vU + .02), ao)), vP.xz) * uGain, 1.); }`;
export const shadowV = (defs) => `${COMMON}${defs}${PLANT_IN}${FACET}${BUILD}
void main(){ vec3 P, n, col; float up, ao; build(P, n, col, up, ao); vec2 q = P.xz - uSun.xz * (up / uSun.y); vec2 u = (q - uSC.xy) / uSC.z; gl_Position = vec4(u, 1. - 2. * clamp(up / 80., 0., 1.), 1.); }`;
export const shadowF = `${COMMON} in vec3 vLeaf; ${SPRAY} out vec4 o; void main(){ if (spray(vLeaf) <= 0.) discard; o = vec4(1.); }`;
export const groundV = `${COMMON}
in vec3 position; in vec3 normal; uniform mat4 projectionMatrix, modelViewMatrix; out vec3 vP, vN; void main(){ vP = position; vN = normal; gl_Position = projectionMatrix * modelViewMatrix * bend(position); }`;
export const groundF = `${COMMON}${LIGHT}
in vec3 vP, vN; layout(location = 0) out vec4 o; uniform sampler2D uSoil, uBake, uWet, uLines, uMask, uStone; uniform vec3 uRA[13], uRB[13]; uniform vec4 uM; uniform vec2 uFade, uOrg; uniform vec3 uEye; uniform float uBaking;
vec2 g2(ivec2 i){ uint h = pcg(uint(i.x + 70000) * 1973u + pcg(uint(i.y + 70000) * 9277u)); float a = float(h >> 8u) / 16777216. * 6.2832; return vec2(cos(a), sin(a)); }
vec3 nd(vec2 p){ ivec2 i = ivec2(floor(p)); vec2 f = fract(p), u = f*f*f*(f*(f*6.-15.)+10.), du = 30.*f*f*(f*(f-2.)+1.); vec2 ga = g2(i), gb = g2(i + ivec2(1,0)), gc = g2(i + ivec2(0,1)), gd = g2(i + ivec2(1,1)); float va = dot(ga, f), vb = dot(gb, f - vec2(1,0)), vc = dot(gc, f - vec2(0,1)), vd = dot(gd, f - vec2(1,1));
  return 1.5 * vec3(va + u.x*(vb-va) + u.y*(vc-va) + u.x*u.y*(va-vb-vc+vd), ga + u.x*(gb-ga) + u.y*(gc-ga) + u.x*u.y*(ga-gb-gc+gd) + du*(u.yx*(va-vb-vc+vd) + vec2(vb,vc) - va)); }
float h1(ivec2 i, uint k){ return hs(uint(i.x + 70000) * 131u + k, uint(i.y + 70000)); }
const mat2 RT = mat2(.8, .6, -.6, .8);
vec2 cell(vec2 p, out ivec2 id){ ivec2 b = ivec2(floor(p)); vec2 f = fract(p); float d1 = 9., d2 = 9.; for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { ivec2 c = b + ivec2(i, j); vec2 q = vec2(i, j) + vec2(h1(c, 1u), h1(c, 2u)) - f; float d = dot(q, q); if (d < d1) { d2 = d1; d1 = d; id = c; } else if (d < d2) d2 = d; } return sqrt(vec2(d1, d2)); }
void main(){ vec2 p = vP.xz, w = p + uOrg; if (uBaking < .5 && (texture(uMask, uM.xy + p / SZ * uM.zw).r < .5 || fresh(gl_FragCoord.xy))) discard; float px = max(length(fwidth(p)) * .7, 1e-4), D = distance(vP, uEye); vec2 jg = vec2(0.); /* soils meet along broken, crumbly lines, not in a soft fade */
  { float k1 = 1. - smoothstep(.3, 1.2, px), k2 = 1. - smoothstep(.10, .35, px), k3 = 1. - smoothstep(.03, .11, px); jg = 1.5 * k1 * nd(w / 2.3 + 5.).yz + (k2 > 0. ? 1.1 * k2 * nd(w / .74 + 9.).yz : vec2(0.)) + (k3 > 0. ? .8 * k3 * nd(w / .21).yz : vec2(0.)); }
  vec4 S = texture(uSoil, (p + .8 * jg + 20.) / 2. / 821. + .5 / 821.); vec3 c = lin(S.rgb); vec2 sl = vec2(0.); float ao = 1., l = 0.; vec2 q = w;
  float am = 1., sc = 3.1; for (int i = 0; i < 7; i++) { float k = 1. - smoothstep(.22, .6, px / sc); if (k <= 0.) break; vec3 n = nd(q / sc); l += n.x * k * am; mat2 back = mat2(1.); sl += k * n.yz * (i == 0 ? .05 : i < 4 ? .05 : .034) * am; q = RT * q + 17.3; sc *= .47; am *= .93; }
  c *= 1. + .10 * l; { float k = 1. - smoothstep(.08, .4, px); if (k > 0.) { vec3 a = nd(w * 1.35 + 31.), b = nd(w * 4.7 + 3. + .3 * a.yz), e = nd(w * 13. + .4 * b.yz), g = nd(w * 37.); float kf = 1. - smoothstep(.02, .09, px), m = .45 * a.x + .75 * b.x + .8 * e.x * kf + .6 * g.x * kf; c *= 1. + k * (.17 * smoothstep(.15, .45, m) - .22 * smoothstep(.15, .45, -m)); } } /* clods and crumbs: many small lumps, few big ones, each lit on its own */ { vec3 n = nd(w * .8); for (int i = 0; i < 3; i++) { float f = i == 0 ? 3.4 : i == 1 ? 9. : 26., k = 1. - smoothstep(.10, .34, px * f); if (k <= 0.) break; ivec2 id; vec2 wq = RT * w * f + float(i) * 13.; vec3 b = nd(wq * 1.9), e_ = nd(wq * 4.3); vec2 d = cell(wq + .20 * b.yz + .07 * e_.yz, id); float h = h1(id, 61u), on = step(h, .30 + .22 * n.x + .08 * float(i)), rs = mix(.18, .46, h1(id, 64u)), m = smoothstep(rs, rs * .55, d.x) * on; c *= 1. + k * (m * (.17 + .34 * (h1(id, 65u) - .5)) - .34 * on * (1. - m) * smoothstep(rs + .16, rs, d.x)); sl += k * m * .5 * (vec2(h1(id, 62u), h1(id, 63u)) - .5); } }
  /* gopher and ground squirrel dirt: fresh pale spots, scattered */
  { vec2 g = w / 19.; ivec2 id; vec2 d = cell(g, id); float r = mix(.03, .085, h1(id, 5u)); vec3 n = nd(w / .9); float m = smoothstep(r, r * .45, d.x + .012 * n.x); c = mix(c, c * vec3(1.26, 1.22, 1.16), m * .8 * step(h1(id, 6u), .4)); }
  /* dried clay plates */
  float ck = S.a * (1. - smoothstep(.04, .12, px)); if (ck > .01) { ivec2 id; vec3 n = nd(w * 1.7); vec2 d = cell(w * 2.6 + .35 * n.yz * .5, id); float e = d.y - d.x, m = smoothstep(.09, .015, e); c *= 1. - .55 * ck * m; c *= 1. + .10 * ck * (h1(id, 9u) - .5); sl += ck * m * .3 * vec2(h1(id, 3u) - .5, h1(id, 4u) - .5); d = cell(w * 8. + n.yz * .3, id); c *= 1. - .28 * ck * smoothstep(.10, .02, d.y - d.x); }
  /* gravel and bare rock, colored by the bedrock below */
  { vec2 uv = (p + 20.) / 2. / 821. + .5 / 821.; vec4 T = texture(uStone, uv); vec2 jt = (vec2(h1(ivec2(floor(w * 1.3)), 31u), h1(ivec2(floor(w * 1.3)), 32u)) - .5) * 5.; int kd = int(texelFetch(uStone, ivec2(clamp((p + jt + 20.) / 2. + .5, 0., 820.)), 0).b * 255. + .5); vec3 A = uRA[kd], B = uRB[kd]; float gv = T.r;
    vec3 n1 = nd(w / 1.7), n2 = nd(w * 2.1 + 9.); float r1 = smoothstep(.5, .15, px / 1.7), rm = mix(T.g, smoothstep(.30, .62, T.g + .20 * n1.x + .12 * n2.x), r1);
    /* broken face: blocks between cracks, each a little tipped and its own shade */
    float a = T.a * 3.14159; vec2 ax = vec2(sin(a), -cos(a)), bx = vec2(cos(a), sin(a)), sq = vec2(dot(w, ax) * .55, dot(w, bx) * 1.25); ivec2 id; vec2 d = cell(sq + .05 * n1.yz, id); float k1 = 1. - smoothstep(.12, .5, px), ck = smoothstep(.07, .01, d.y - d.x) * k1 * smoothstep(-.25, .35, n1.x + .6 * n2.x), hv = h1(id, 41u); ivec2 i2; vec2 d2 = cell(sq * 3.7 + .06 * n2.yz, i2); float k2 = 1. - smoothstep(.04, .14, px), c2 = smoothstep(.08, .02, d2.y - d2.x) * k2 * smoothstep(-.1, .4, n2.x + .4 * l);
    vec3 face = mix(B, A, clamp(.5 + (hv - .5) * .9 * k1 + .22 * n1.x + .16 * n2.x + .10 * l + (h1(i2, 42u) - .5) * .35 * k2, 0., 1.)) * (1. - .5 * ck) * (1. - .3 * c2); c = mix(c, face, rm); sl = mix(sl, sl * 1.6 + (vec2(h1(id, 43u), h1(id, 44u)) - .5) * .9 * k1 + .25 * n1.yz * r1, rm); ao *= 1. - .4 * rm * ck;
    /* pebbles from fist to pea size */
    float gc = gv * (1. - rm), far_ = 0.; for (int i = 0; i < 3; i++) { float f = i == 0 ? 3.2 : i == 1 ? 8. : 21., k = 1. - smoothstep(.12, .35, px * f); if (k <= 0.) { far_ += .30; continue; } ivec2 g; vec2 wq = RT * w * f + float(i) * 7.; vec3 wn = nd(wq * 1.3); vec2 e = cell(wq + .11 * wn.yz, g); float h = h1(g, 51u), on = step(h, gc * (i == 0 ? .45 : .85) + .03 * float(i)), rs = mix(.22, .44, h1(g, 52u)), m = smoothstep(rs, rs * .8, e.x) * on; vec3 pc = gry(mix(B, A, h1(g, 53u))) * (.8 + .4 * h1(g, 54u)); c *= 1. - .35 * on * smoothstep(rs + .14, rs, e.x) * (1. - m) * k; c = mix(c, pc, m * k); sl += m * k * (vec2(h1(g, 55u), h1(g, 56u)) - .5) * .8; far_ += .30 * (1. - k); }
    c = mix(c, gry(mix(B, A, .5)) * .88, clamp(gc * far_, 0., .85)); }
  /* smooth mud and open water */
  float wt = texture(uWet, (p + 20.) / 2. / 821. + .5 / 821.).r * 2.; if (wt > .1) { vec3 a = nd(w / 23.), b = nd(w / 7.); float m = smoothstep(.2, .8, wt + .25 * b.x), k = smoothstep(1.35, 1.65, wt + .3 * a.x + .12 * b.x); if (k > .5 && uBaking < .5) discard; /* the bay is drawn by the map itself */ vec3 v = normalize(uEye - vP); vec2 ms = vec2(0.); float mt = 1.;
    { /* mud: small ripples across the way the tide drains, lumps and wrinkles near the marsh, and a skin of water that mirrors the sky */
      vec2 uv = (p + 20.) / 2. / 821. + .5 / 821.; float an = texelFetch(uStone, ivec2(clamp((p + 20.) / 2. + .5, 0., 820.)), 0).a * 3.14159, R = S.a, film = clamp((wt - 1.) / .16, 0., 1.); vec2 dn = vec2(cos(an), sin(an));
      float k1 = 1. - smoothstep(.25, .8, px), k2 = 1. - smoothstep(.10, .34, px), k3 = 1. - smoothstep(.04, .14, px); vec3 r1 = vec3(0.), r2 = r1; if (k1 > 0.) { float q = an / 3.14159 * 8.; for (int i = 0; i < 2; i++) { float t = (floor(q) + float(i)) * .392699, e = i == 0 ? 1. - fract(q) : fract(q); vec2 u = vec2(cos(t), sin(t)), rp = vec2(dot(w, u), dot(w, vec2(-u.y, u.x)) * .24); /* eight fixed directions, the nearest two blended, so lines never break */ r1 += e * nd(rp / 1.5 + .25 * b.yz); if (k2 > 0.) r2 += e * nd(rp / .55 + 40.); } } vec3 g1 = k1 > 0. ? nd(w / 1.9 + .3 * b.yz) : vec3(0.), g2 = k2 > 0. ? nd(w / .7 + .3 * g1.yz) : vec3(0.), g3 = k3 > 0. ? nd(w / .23) : vec3(0.); float cr = 1. - film;
      ms = cr * (1. - R) * .13 * (k1 * r1.y + k2 * .8 * r2.y) * dn + cr * R * .20 * (k1 * g1.yz + .8 * k2 * g2.yz) + cr * .10 * k3 * g3.yz; mt = 1. + cr * ((1. - R) * .09 * (k1 * r1.x + k2 * r2.x) + R * (.10 * k1 * g1.x + .13 * k2 * g2.x) + .07 * k3 * g3.x);
      c = mix(c, lin(S.rgb) * mt * (1. + .04 * a.x), m); if (uBaking < .5) { vec3 nn = normalize(vec3(-ms.x, 1., -ms.y)); float gl = pow(1. - clamp(dot(v, nn), 0., 1.), 3.) * mix(.16, .62, film); c = mix(c, vec3(.30, .36, .40), gl * m * (1. - k)); } }
    sl = mix(sl, ms, m); float fr = uBaking > .5 ? .06 : .04 + .5 * pow(1. - max(v.y, 0.), 4.); c = mix(c, mix(vec3(.050, .080, .084) * (1. + .08 * a.x), vec3(.34, .42, .47), fr), k); ao = mix(ao, 1., m); }
  vec3 n = normalize(vec3(vN.x - sl.x, vN.y, vN.z - sl.y)); vec3 near = enc(lit(c, dot(n, uSun), shade(vP, 0.), ao));
  float f = uBaking > .5 ? 0. : smoothstep(uFade.x, uFade.y, D); vec2 t = vec2(p.x, SZ - p.y) / SZ; vec3 far = f > 0. ? texture(uBake, t).rgb : near; vec4 ln = uBaking > .5 ? vec4(0.) : texture(uLines, p / SZ);
  o = vec4(mix(look(mix(near, far, f), p), ln.rgb / max(ln.a, .001), ln.a) * uGain, 1.); }`;

export const creekV = `${COMMON}
in vec3 position; in vec3 aW; uniform mat4 projectionMatrix, modelViewMatrix; out vec3 vP, vW; void main(){ vP = position; vW = aW; gl_Position = projectionMatrix * modelViewMatrix * bend(position); }`;
export const creekF = `${COMMON}${LIGHT}
in vec3 vP, vW; layout(location = 0) out vec4 o; uniform sampler2D uSoil, uWet; uniform vec2 uOrg; uniform vec3 uEye; uniform float uBaking;
vec2 g2(ivec2 i){ uint h = pcg(uint(i.x + 70000) * 1973u + pcg(uint(i.y + 70000) * 9277u)); float a = float(h >> 8u) / 16777216. * 6.2832; return vec2(cos(a), sin(a)); }
vec3 nd(vec2 p){ ivec2 i = ivec2(floor(p)); vec2 f = fract(p), u = f*f*f*(f*(f*6.-15.)+10.), du = 30.*f*f*(f*(f-2.)+1.); vec2 ga = g2(i), gb = g2(i + ivec2(1,0)), gc = g2(i + ivec2(0,1)), gd = g2(i + ivec2(1,1)); float va = dot(ga, f), vb = dot(gb, f - vec2(1,0)), vc = dot(gc, f - vec2(0,1)), vd = dot(gd, f - vec2(1,1));
  return 1.5 * vec3(va + u.x*(vb-va) + u.y*(vc-va) + u.x*u.y*(va-vb-vc+vd), ga + u.x*(gb-ga) + u.y*(gc-ga) + u.x*u.y*(ga-gb-gc+gd) + du*(u.yx*(va-vb-vc+vd) + vec2(vb,vc) - va)); }

void main(){ vec2 p = vP.xz, w = p + uOrg; if (min(p.x, p.y) < 0. || max(p.x, p.y) > SZ || uBaking < .5 && fresh(gl_FragCoord.xy) || texture(uWet, (p + 20.) / 2. / 821. + .5 / 821.).r > .72) discard; vec3 a = nd(w / 2.7), b = nd(w / .8), c = nd(w / 9.); float hw = vW.y, hs_ = min(hw, 1.5), e = abs(vW.x + .5 * hs_ * c.x) - hw + hs_ * (.15 - .45 * a.x - .3 * c.x - .12 * b.x), px = max(fwidth(vW.x), .01), R = .5 * min(hw, 4.) + 1.2, tide = smoothstep(.004, .012, texture(uWet, (p + 20.) / 2. / 821. + .5 / 821.).r); /* channels of a marsh carry the bay's own water */
  float wa = 1. - smoothstep(-px * .5, px * .5 + .03, e), bk = 1. - smoothstep(.15, 1., (e + .35 * a.x + .2 * b.x) / R); vec3 mud = lin(texture(uSoil, (p + 20.) / 2. / 821. + .5 / 821.).rgb) * (.62 + .1 * b.x); vec3 v = normalize(uEye - vP); float fr = uBaking > .5 ? .05 : .04 + .5 * pow(1. - max(v.y, 0.), 5.), dp = smoothstep(0., .7 * hw + .1, -e);
  vec3 wc = mix(mix(mix(mud * .55, vec3(.018, .030, .024), .4 + .5 * dp), mix(vec3(.060, .096, .092), vec3(.042, .078, .080), dp), tide), vec3(.20, .25, .26), fr); float sh = shade(vP, 0.); vec3 l = mix(lit(mud, uSun.y, sh, .85), wc * (.45 + .75 * sh), wa); o = vec4(look(enc(l), p) * uGain, max(wa, bk * .85)); }`;

// a footpath one person wide: worn earth, faint, lost here and there
export const pathF = `${COMMON}${LIGHT}
in vec3 vP, vW; layout(location = 0) out vec4 o; uniform sampler2D uSoil, uWet; uniform vec2 uOrg; uniform vec3 uEye; uniform float uBaking;
vec2 g2(ivec2 i){ uint h = pcg(uint(i.x + 70000) * 1973u + pcg(uint(i.y + 70000) * 9277u)); float a = float(h >> 8u) / 16777216. * 6.2832; return vec2(cos(a), sin(a)); }
vec3 nd(vec2 p){ ivec2 i = ivec2(floor(p)); vec2 f = fract(p), u = f*f*f*(f*(f*6.-15.)+10.), du = 30.*f*f*(f*(f-2.)+1.); vec2 ga = g2(i), gb = g2(i + ivec2(1,0)), gc = g2(i + ivec2(0,1)), gd = g2(i + ivec2(1,1)); float va = dot(ga, f), vb = dot(gb, f - vec2(1,0)), vc = dot(gc, f - vec2(0,1)), vd = dot(gd, f - vec2(1,1));
  return 1.5 * vec3(va + u.x*(vb-va) + u.y*(vc-va) + u.x*u.y*(va-vb-vc+vd), ga + u.x*(gb-ga) + u.y*(gc-ga) + u.x*u.y*(ga-gb-gc+gd) + du*(u.yx*(va-vb-vc+vd) + vec2(vb,vc) - va)); }

void main(){ vec2 p = vP.xz, w = p + uOrg; if (min(p.x, p.y) < 0. || max(p.x, p.y) > SZ || uBaking < .5 && fresh(gl_FragCoord.xy)) discard; vec3 a = nd(w / 2.1), b = nd(w / .5), c = nd(w / 31.), d = nd(w / 9.);
  float e = abs(vW.x + .25 * d.x), px = max(fwidth(vW.x), .01), k = (1. - smoothstep(vW.y * .5, vW.y * 1.25 + px, e + .12 * a.x + .06 * b.x)) * min(1., 2. * vW.y / px) * clamp(.62 + .5 * c.x + .3 * d.x, .1, .9);
  vec3 s = lin(texture(uSoil, (p + 20.) / 2. / 821. + .5 / 821.).rgb) * vec3(1.20, 1.16, 1.10) * (1. + .08 * b.x + .05 * a.x); o = vec4(look(enc(lit(s, uSun.y, shade(vP, 0.), 1.)), p) * uGain, k); }`;
