// The houses of the two Native villages (villages.js): domes of bent poles covered with bundles of tule, with a low doorway and a
// smoke hole, and a few hearths between them. Shapes and details are estimates after early descriptions and museum houses.
import { COMMON, LIGHT } from './shaders.js';
import { VILLAGES } from './villages.js';

const NOISE = `
vec2 g2(ivec2 i){ uint h = pcg(uint(i.x + 70000) * 1973u + pcg(uint(i.y + 70000) * 9277u)); float a = float(h >> 8u) / 16777216. * 6.2832; return vec2(cos(a), sin(a)); }
float ns(vec2 p){ ivec2 i = ivec2(floor(p)); vec2 f = fract(p), u = f*f*(3.-2.*f); return 1.5 * mix(mix(dot(g2(i), f), dot(g2(i + ivec2(1,0)), f - vec2(1,0)), u.x), mix(dot(g2(i + ivec2(0,1)), f - vec2(0,1)), dot(g2(i + ivec2(1,1)), f - vec2(1,1)), u.x), u.y); }
float h1(float i, uint k){ return hs(uint(i + 70000.) * 131u + k, k * 77u + 5u); }`;
const HOUSE_IN = `
in vec3 position, normal; in vec2 aC; in vec4 aT; /* aC: middle of the house. aT: way around (m), height within the course, course (-1: a pole), seed */
vec3 place(out float up){ up = position.y; return vec3(position.x, hgt(aC) + position.y, position.z); }`;
const houseV = `${COMMON}${HOUSE_IN}
uniform mat4 projectionMatrix, modelViewMatrix; out vec3 vP, vN; out vec4 vT; out float vU;
void main(){ vP = place(vU); vN = normal; vT = aT; gl_Position = projectionMatrix * modelViewMatrix * bend(vP); }`;
const CUT = `/* loose ends of the bundles at the foot of each course */
bool gone(vec4 T){ return T.z > .5 && T.y < .04 + .24 * h1(floor(T.x / .05), uint(T.w) + uint(T.z) * 13u) + .12 * h1(floor(T.x / .23), uint(T.w) + 7u); }`;
const houseF = `${COMMON}${LIGHT}${NOISE}${CUT}
in vec3 vP, vN; in vec4 vT; in float vU; layout(location = 0) out vec4 o; uniform float uBaking;
void main(){ if (uBaking < .5 && fresh(gl_FragCoord.xy) || gone(vT)) discard; vec3 n = normalize(vN); uint sd = uint(vT.w + .5); float own = hs(sd, 3u), px = fwidth(vT.x), ao = mix(.5, 1., smoothstep(0., .7, vU)); vec3 c;
  if (vT.z < -.5) c = lin(vec3(.40, .345, .28)) * (.8 + .5 * ns(vec2(vT.x * 9., vT.w)));
  else { float s = vT.x / .028, k = 1. - smoothstep(.3, 1., px / .028), st = h1(floor(s), sd + 11u + uint(vT.z) * 7u), b = vT.x / .19 + .25 * ns(vec2(vT.x * .8, vT.y * 1.5 + vT.z)), kb = 1. - smoothstep(.35, 1.1, px / .19), be = h1(floor(b), sd + 90u + uint(vT.z) * 3u), rb = abs(fract(b) - .5) * 2.;
    vec3 gray = lin(vec3(.475, .45, .395)), tan_ = lin(vec3(.51, .455, .355)), old = lin(vec3(.345, .315, .265)); c = mix(tan_, gray, .15 + .8 * own); c = mix(c, old, .55 * be * kb + .4 * smoothstep(.1, .7, ns(vec2(vT.x * .55 + 9. * own, vP.y * .9))));
    c *= 1. + k * (st - .5) * .55; c *= 1. - .42 * kb * smoothstep(.72, 1., rb); c *= mix(.52, 1., vT.z < .5 ? smoothstep(.92, .74, vT.y) : smoothstep(.80, .46, vT.y)); /* tucked under the course above */ c *= .92 + .16 * hs(sd, 8u);
    vec3 side = normalize(vec3(-n.z, 0., n.x) + 1e-5); n = normalize(n + side * (k * ((fract(s) - .5) * .7 + (st - .5) * .4) + kb * (fract(b) - .5) * .55)); }
  if (!gl_FrontFacing && vT.z > -.5) { c *= .16; ao = .5; n = -n; } float d = dot(n, uSun), w = max(d, 0.) * .9 + .1 * smoothstep(-.8, .4, d); o = vec4(look(enc(lit(c, w, shade(vP, vU + .22), ao)), vP.xz) * uGain, 1.); }`;
const shadeV = `${COMMON}${HOUSE_IN}
void main(){ float up; vec3 P = place(up); vec2 u = (P.xz - uSun.xz * (up / uSun.y) - uSC.xy) / uSC.z; gl_Position = vec4(u, 1. - 2. * clamp(up / 80., 0., 1.), 1.); }`;
const shadeF = `${COMMON} out vec4 o; void main(){ o = vec4(1.); }`;
const yardV = `${COMMON}
in vec3 position; in vec2 aO; uniform mat4 projectionMatrix, modelViewMatrix; out vec3 vP; out vec2 vO; void main(){ vP = vec3(position.x, position.y + .03, position.z); vO = aO; gl_Position = projectionMatrix * modelViewMatrix * bend(vP); }`;
const yardF = (nh, nf) => `${COMMON}${LIGHT}${NOISE}
in vec3 vP; in vec2 vO; layout(location = 0) out vec4 o; uniform vec2 uOrg; uniform float uBaking; uniform vec3 uHouse[${nh}], uFire[${nf}];
void main(){ vec2 p = vP.xz, w = p + uOrg; if (uBaking < .5 && fresh(gl_FragCoord.xy)) discard; float px = max(length(fwidth(p)) * .7, 1e-4), c = ns(w / 1.1), d = ns(w / .33) * (1. - smoothstep(.1, .5, px)), e = ns(w / .09) * (1. - smoothstep(.03, .15, px)), k = 0.; vec3 s = vec3(0.);
  for (int i = 0; i < ${nh}; i++) k = max(k, .5 * smoothstep(.8, -.1, distance(p, uHouse[i].xy) - uHouse[i].z)); /* the ground is darker right against a wall */
  for (int i = 0; i < ${nf}; i++) { vec2 v = p - uFire[i].xy; float q = length(v) / uFire[i].z + .55 * c + .30 * d + .12 * e, m = .7 * smoothstep(1.7, .5, q); if (m > k) { k = m; s = mix(lin(vec3(.20, .18, .165)), lin(vec3(.40, .385, .36)), smoothstep(.55, .1, q + .5 * d)) * (1. + .4 * d + .3 * e); } } /* hearths: charcoal and trampled ash */
  if (k < .01) discard; o = vec4(look(enc(lit(s, uSun.y, shade(vP, 0.), 1.)), p) * uGain, k); }`;

const rng = s => () => { s = Math.imul(s ^ s >>> 15, 2246822519) + 0x6D2B79F5 | 0; const v = Math.imul(s ^ s >>> 13, 3266489917); return ((v ^ v >>> 16) >>> 0) / 4294967296; };
// one house: rows of overlapping bundles from the ground up, a low doorway, a smoke hole, thin poles tied over the outside
function house(out, cx, cz, R, bearing, seed) {
  const g = rng(seed * 733 + 5), tall = Math.max(2, R * (.88 + .1 * g())), hole = .3, door = [.44 + .06 * g(), 1.15 + .15 * g()], at = Math.atan2(-Math.cos(bearing), Math.sin(bearing)), w1 = g() * 6, w2 = g() * 6;
  const rad = (y, a) => R * Math.pow(Math.max(0, 1 - Math.pow(Math.max(0, y) / tall, 2.3)), .5) * (1 + .025 * Math.sin(2 * a + w1) + .015 * Math.sin(5 * a + w2)), turn = a => Math.atan2(Math.sin(a - at), Math.cos(a - at));
  const vert = (x, y, z, n, u, v, c) => { out.p.push(cx + x, y, cz + z); out.n.push(...n); out.c.push(cx, cz); out.t.push(u, v, c, seed); return out.p.length / 3 - 1; };
  const tilt = (y, a) => { const e = .02, s = (rad(y - e, a) - rad(y + e, a)) / (2 * e), L = Math.hypot(1, s); return [Math.cos(a) / L, s / L, Math.sin(a) / L]; };
  const top = tall * Math.pow(1 - Math.pow(hole / R, 2), 1 / 2.3), rows = Math.max(5, Math.round(top / .42)), N = 96;
  const lift = k => top * Math.pow(k / rows, .82); // the courses get lower toward the top, where the roof lies flatter
  for (let k = 0; k < rows; k++) { const y0 = k ? lift(k) - .16 : -.5, y1 = Math.min(top, lift(k + 1) + .02), S = 3; let last = null;
    for (let i = 0; i <= N; i++) { const a = i / N * 2 * Math.PI, row = [], thick = k ? .17 + .035 * Math.sin(a * 9 + k * 2.1) + .025 * Math.sin(a * 23 + k * 4) : .04;
      for (let j = 0; j <= S; j++) { const v = j / S, y = y0 + (y1 - y0) * v, r = rad(y, a) + thick * (1 - v) + .02; row.push(vert(r * Math.cos(a), y, r * Math.sin(a), tilt(y, a), a * R, v, k)); }
      if (last) for (let j = 0; j < S; j++) { const m = turn((i - .5) / N * 2 * Math.PI) * R, y = y0 + (y1 - y0) * (j + .5) / S; if (Math.abs(m) < door[0] && Math.abs(turn((i - .5) / N * 2 * Math.PI)) < 1 && y < door[1] * Math.sqrt(Math.max(0, 1 - Math.pow(m / door[0], 4) * .35))) continue; out.i.push(last[j], last[j + 1], row[j], row[j], last[j + 1], row[j + 1]); }
      last = row; } }
  const tube = (pts, r) => { let last = null; pts.forEach((P, i) => { const A = pts[Math.max(0, i - 1)], B = pts[Math.min(pts.length - 1, i + 1)], d = [0, 1, 2].map(k => B[k] - A[k]), L = Math.hypot(...d) || 1, D = d.map(v => v / L), o = Math.abs(D[1]) > .9 ? [1, 0, 0] : [0, 1, 0];
      const cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], u = cr(D, o), l = Math.hypot(...u), U = u.map(v => v / l), V = cr(D, U), ring = [];
      for (let q = 0; q < 5; q++) { const t = q / 5 * 2 * Math.PI, n = U.map((v, k) => v * Math.cos(t) + V[k] * Math.sin(t)); ring.push(vert(...P.map((v, k) => v + n[k] * r), n, i * .2, .5, -1)); }
      if (last) for (let q = 0; q < 5; q++) { const e = (q + 1) % 5; out.i.push(last[q], ring[q], last[e], last[e], ring[q], ring[e]); } last = ring; }); };
  for (const f of [.36, .70]) { const y = tall * f, P = []; const low = y < door[1] + .12, a0 = low ? door[0] / R + .06 : 0; for (let i = 0; i <= 60; i++) { const a = at + a0 + i / 60 * (2 * Math.PI - 2 * a0), yy = y + .018 * Math.sin(3 * a + w2) + .03 * Math.sin(11 * a + w1) * Math.sin(5 * a), r = rad(yy, a) + .13; P.push([r * Math.cos(a), yy, r * Math.sin(a)]); } tube(P, .016); }
  for (let k = 0; k < 9; k++) { const a = k / 9 * 6.283 + g() * .4, lean = .5 + .5 * g(), P = []; for (let i = 0; i <= 5; i++) { const s = i / 5 * (.45 + .35 * g() * (i === 5)); P.push([(hole + .28 - s * lean) * Math.cos(a), top - .10 + s * .75, (hole + .28 - s * lean) * Math.sin(a)]); } tube(P, .02); } // pole ends around the smoke hole
  { const P = []; for (let i = 0; i <= 22; i++) { const m = -1 + 2 * i / 22, y = i === 0 || i === 22 ? -.2 : door[1] * Math.sqrt(1 - Math.pow(m, 4) * .35) * (Math.abs(m) > .9 ? .6 : 1) , a = at + m * (door[0] + .03) / R, r = rad(y, a) + .12; P.push([r * Math.cos(a), y, r * Math.sin(a)]); } tube(P, .035); }
}

// the villages whose middle is in the square with this upper left corner, in meters from it
export function villagesOf(E, N, size) {
  return VILLAGES.map((v, id) => { const b = v.turn * Math.PI / 180, x = v.E - E, y = N - v.N; return { id: id + 1, x, y, ax: Math.sin(b), ay: -Math.cos(b), A: v.long, B: v.short, houses: v.houses.map(h => [x + h[0], y + h[1], h[2], h[3] * Math.PI / 180]) }; })
    .filter(v => v.x >= 0 && v.y >= 0 && v.x < size && v.y < size);
}
// meshes for one village. height(x, y): the ground of the square. raw, mute: hist_grown.js
export function buildVillage({ THREE, raw, mute, uniforms }, v, height) {
  const o = { p: [], n: [], c: [], t: [], i: [] }; v.houses.forEach((h, k) => house(o, h[0], h[1], h[2], h[3], v.id * 40 + k));
  const geo = new THREE.BufferGeometry(), set = (g, k, a, n) => g.setAttribute(k, new THREE.Float32BufferAttribute(a, n)); set(geo, 'position', o.p, 3); set(geo, 'normal', o.n, 3); set(geo, 'aC', o.c, 2); set(geo, 'aT', o.t, 4); geo.setIndex(o.i);
  const g = rng(v.id * 91 + 3), fires = []; for (let t = 0; t < 400 && fires.length < 8; t++) { const a = g() * 6.283, r = Math.sqrt(g()) * .75, l = r * Math.cos(a) * v.A, s = r * Math.sin(a) * v.B, x = v.x + l * v.ax - s * v.ay, y = v.y + l * v.ay + s * v.ax; if (v.houses.every(h => Math.hypot(x - h[0], y - h[1]) > h[2] + 2) && fires.every(f => Math.hypot(x - f.x, y - f.y) > 8)) fires.push(new THREE.Vector3(x, y, .45 + .4 * g())); }
  const Y = { p: [], o: [], i: [] }, n = 64, L = 1.3; for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const a = (i / n * 2 - 1) * L, b = (j / n * 2 - 1) * L, x = v.x + a * v.A * v.ax - b * v.B * v.ay, y = v.y + a * v.A * v.ay + b * v.B * v.ax; Y.p.push(x, height(x, y), y); Y.o.push(a, b); if (i && j) { const e = j * (n + 1) + i; Y.i.push(e - n - 2, e - 1, e - n - 1, e - n - 1, e - 1, e); } }
  const yard = new THREE.BufferGeometry(); set(yard, 'position', Y.p, 3); set(yard, 'aO', Y.o, 2); yard.setIndex(Y.i);
  const u = { ...uniforms, uHouse: { value: v.houses.map(h => new THREE.Vector3(h[0], h[1], h[2])) }, uFire: { value: fires } };
  return { ground: mute(new THREE.Mesh(yard, raw(yardV, yardF(v.houses.length, fires.length), u, { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 }))), houses: mute(new THREE.Mesh(geo, raw(houseV, houseF, uniforms))), shade: mute(new THREE.Mesh(geo, raw(shadeV, shadeF, uniforms))) };
}
