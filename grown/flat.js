// Flat pictures of the plants. Every kind is drawn once from its own 3D shape (shaders.js) while the page loads: grasses, reeds and
// flowers in small groups, shrubs one by one, from two slanting views and from straight above, green and brown. On the map each
// picture then stands for a whole group of plants, so ground a few steps away needs no 3D plants at all.
import { TYPES } from './rules.js';
import { group } from './gen.js';
import { COMMON, LIGHT } from './shaders.js';

export const LEAN = [20, 48, 90]; // the views, in degrees above level
const COLS = 16, ROWS = 32, FLAT = TYPES.map((T, t) => t).filter(t => TYPES[t].kind !== 'tree');
const rng = s => () => { s = Math.imul(s ^ s >>> 15, 2246822519) + 0x6D2B79F5 | 0; const v = Math.imul(s ^ s >>> 13, 3266489917); return ((v ^ v >>> 16) >>> 0) / 4294967296; };

// make(t, plants): the 3D mesh of these plants, standing in a level square of its own; uniforms.uEye and uPx are set here
export function drawPictures({ THREE, renderer, make, cell }) {
  const W = COLS * cell, H = ROWS * cell, SS = 4, big = new THREE.WebGLRenderTarget(cell * SS, cell * SS, { samples: 4, minFilter: THREE.LinearFilter });
  const atlas = new THREE.WebGLRenderTarget(W, H, { depthBuffer: false, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true }); renderer.initRenderTarget(atlas); atlas.texture.generateMipmaps = false; // room for the smaller copies, made after the last picture
  const info = new Float32Array(64 * 5 * 4), table = new THREE.DataTexture(info, 5, 64, THREE.RGBAFormat, THREE.FloatType);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 400), scene = new THREE.Scene(), down = new THREE.Scene();
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, uniforms: { t: { value: big.texture } },
    vertexShader: 'in vec3 position; out vec2 v; void main(){ v = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: 'precision highp float; uniform sampler2D t; in vec2 v; out vec4 o; void main(){ vec4 s = vec4(0.); vec2 d = 1. / vec2(textureSize(t, 0)); for (int i = 0; i < 4; i++) s += texture(t, v + d * (vec2(i & 1, i >> 1) * 2. - 1.)); o = s * .25; }' })); quad.frustumCulled = false; down.add(quad);
  let next = 0; const jobs = [];
  for (const t of FLAT) {
    const T = TYPES[t], shrub = T.kind === 'shrub', G = shrub ? { n: 1, spread: 0 } : group(T), r = rng(t * 977 + 5), D = T.dia[1], top = (T.reed ? T.h[1] * 1.05 : T.h[1] * D) * (shrub ? 1.05 : 1), mean = (T.dia[0] + D) / 2, wide = shrub ? 0 : T.reed ? G.spread * 1.1 : Math.max(1.55 * G.spread, .62 * Math.sqrt(G.n) * mean), R = shrub ? D * .62 : wide + D * .5, az = shrub ? 4 : 1, tones = T.dry ? 2 : 1;
    info.set([next, az, tones, D], t * 20); info[t * 20 + 16] = T.dia[0] / D; info[t * 20 + 17] = T.reed ? .72 : 1; // smallest against biggest; reeds shade each other
    const plants = tone => { const q = rng(t * 31 + 7), a = new Uint16Array(G.n * 4), set = []; for (let i = 0; i < G.n; i++) { const u = q(), k = shrub ? 1 : Math.min(1, .14 + .6 * u * u + .3 * q()), own = (T.dia[0] + (D - T.dia[0]) * k) / 2; let x = 0, y = 0; if (!shrub) for (let z = 0; z < 30; z++) { const f = 6.2832 * q(), d = wide * q() ** .55; x = Math.cos(f) * d; y = Math.sin(f) * d; if (set.every(s => Math.hypot(s[0] - x, s[1] - y) > (s[2] + own) * .6)) break; } set.push([x, y, own]); /* each with room of its own, as on the ground */ a.set([(800 + x) / 1600 * 65535, (800 + y) / 1600 * 65535, Math.round(k * 255) << 8 | 7 << 4 | (tone ? 15 : 0), q() * 65535], i * 4); } return a; };
    LEAN.forEach((el, e) => { const s = Math.sin(el * Math.PI / 180), c = Math.cos(el * Math.PI / 180), tall = 2 * R * s + top * c, S = Math.max(2 * R, tall) * 1.06, mid = top * c / 2; info.set([S, mid, R, top], t * 20 + 4 + e * 4);
      const turns = e === 2 ? 1 : az; for (let k = 0; k < turns; k++) for (let tone = 0; tone < tones; tone++) jobs.push({ t, plants: plants(tone), el, az: k / az * 2 * Math.PI, S, mid, at: next + (e * az + k) * tones + tone }); });
    next += (2 * az + 1) * tones;
  }
  table.needsUpdate = true;
  function draw(j) { // one picture
    const m = make(j.t, j.plants), e = j.el * Math.PI / 180, dir = new THREE.Vector3(Math.sin(j.az) * Math.cos(e), Math.sin(e), Math.cos(j.az) * Math.cos(e)), up = new THREE.Vector3(-Math.sin(j.az) * Math.sin(e), Math.cos(e), -Math.cos(j.az) * Math.sin(e)), at = new THREE.Vector3(800, 0, 800).addScaledVector(up, j.mid);
    cam.left = cam.bottom = -j.S / 2; cam.right = cam.top = j.S / 2; cam.updateProjectionMatrix(); cam.up.copy(up); cam.position.copy(at).addScaledVector(dir, 100); cam.lookAt(at); cam.updateMatrixWorld();
    m.uEye.value.copy(at).addScaledVector(dir, 100); m.uPx.value = Math.max(j.S / cell, TYPES[j.t].kind === 'flower' ? .068 : .05) / 100; /* fine leaves drawn as they look from some way off */ scene.clear(); scene.add(m.mesh);
    const was = renderer.getRenderTarget(), auto = renderer.autoClear, col = renderer.getClearColor(new THREE.Color()), al = renderer.getClearAlpha(); renderer.autoClear = false; renderer.setClearColor(0, 0);
    renderer.setRenderTarget(big); renderer.clear(); renderer.render(scene, cam);
    const x = j.at % COLS, y = j.at / COLS | 0; atlas.viewport.set(x * cell, y * cell, cell, cell); atlas.texture.generateMipmaps = j === jobs[jobs.length - 1]; renderer.setRenderTarget(atlas); renderer.render(down, cam);
    renderer.setRenderTarget(was); renderer.autoClear = auto; renderer.setClearColor(col, al); m.done();
  }
  return { atlas, table, jobs, draw, done() { big.dispose(); quad.geometry.dispose(); quad.material.dispose(); atlas.viewport.set(0, 0, W, H); } };
}

const HEAD = `${COMMON}
in vec3 position; in vec4 aP; uniform sampler2D uTable; uniform vec3 uEye; uniform vec4 uCards; uniform mat4 projectionMatrix, modelViewMatrix; uniform float uBaking; /* uCards: grown in between x and y meters off (nearer stand 3D plants), out between z and w */
vec4 row(int t, int k){ return texelFetch(uTable, ivec2(k, t), 0); }
float least(int t){ return row(t, 4).x; }`;
export const cardV = `${HEAD}
out vec3 vP; out vec2 vT; flat out vec4 vA; out float vD; flat out float vS;
void main(){ uint w = uint(aP.w + .5); int t = int(w >> 10u); vec4 I = row(t, 0); vec2 p = aP.xy / 65535. * SZ; vec3 hg = hgn(p), b = vec3(p.x, hg.x, p.y), e = uEye - b; float D = length(e), k = floor(aP.z / 256.) / 255., hb = mod(aP.z, 256.), h = float(w & 1023u) / 1023., el = uBaking > .5 ? 90. : degrees(atan(e.y, length(e.xz))) + 12. * (h - .5);
  int v = el < 34. ? 0 : el < 69. ? 1 : 2; vec4 L = row(t, 1 + v); bool shrub = I.y > 1.5; float s = shrub ? mix(least(t), 1., k) : mix(.72, 1.28, k); vec3 R, U; float turn = 0.;
  if (v == 2) { float a = shrub ? 0. : 6.2832 * h; R = vec3(cos(a), 0., sin(a)); U = vec3(sin(a), 0., -cos(a)); }
  else { float a = atan(e.x, e.z); if (shrub) turn = mod(floor(a / 1.5708 + .5) + 4., 4.); R = vec3(cos(a), 0., -sin(a)); float q = v == 0 ? ${(LEAN[0] * Math.PI / 180).toFixed(4)} : ${(LEAN[1] * Math.PI / 180).toFixed(4)}; U = vec3(-sin(a) * sin(q), cos(q), -cos(a) * sin(q)); }
  vec2 c = position.xy; vec3 P = b + (R * c.x * L.x * .5 + U * (c.y * L.x * .5 + L.y)) * s; if (v == 2) P.y = hgt(P.xz) + .06;
  float at = I.x + (float(v) * I.y + turn) * I.z; vA = vec4(at, I.z, floor(hb / 16.) / 15., mod(hb, 16.) / 15.); vT = c * .5 + .5; if (!shrub && h > .5) vT.x = 1. - vT.x; vP = P; vD = D; vS = clamp(dot(normalize(vec3(hg.y, 1., hg.z)), uSun) / uSun.y, .25, 1.35) * row(t, 4).y;
  gl_Position = projectionMatrix * modelViewMatrix * bend(P); if (uBaking < .5) { vec4 n = projectionMatrix * modelViewMatrix * bend(P + normalize(uEye - P) * (L.z * s + .3)); gl_Position.z = n.z / n.w * gl_Position.w; } /* drawn as near as its nearest plant, so the ground never cuts it */
  if (uBaking < .5 && (D < uCards.x || D > uCards.w)) gl_Position = vec4(2., 2., 2., 1.); }`;
export const cardF = `${COMMON}${LIGHT}
in vec3 vP; in vec2 vT; flat in vec4 vA; in float vD; flat in float vS; uniform sampler2D uAtlas; uniform vec4 uCards; uniform float uBaking; layout(location = 0) out vec4 o;
void main(){ vec2 S = vec2(textureSize(uAtlas, 0)), cell = vec2(${COLS}., ${ROWS}.), px = S / cell; vec2 g = vT * px; float l = clamp(.5 * log2(max(dot(dFdx(g), dFdx(g)), dot(dFdy(g), dFdy(g)))), 0., 4.), m = .5 * exp2(l) / px.x; vec2 q = clamp(vT, m, 1. - m);
  vec4 c = textureLod(uAtlas, (vec2(mod(vA.x, cell.x), floor(vA.x / cell.x)) + q) / cell, l); if (vA.y > 1.5 && vA.w > 0.) { float a = vA.x + 1.; c = mix(c, textureLod(uAtlas, (vec2(mod(a, cell.x), floor(a / cell.x)) + q) / cell, l), vA.w); }
  if (c.a < .02) discard; vec3 k = lin(c.rgb / c.a) * (.62 + .46 * vA.z) * mix(vec3(1.02, 1., .96), vec3(1.16, 1.03, .84), vA.z) * mix(1., vS, .62);
  float thick = min(1., c.a * (1.2 + .36 * l)); // leaves never get thinner than a line, so from far off they cover more
  if (uBaking > .5) { k *= mix(.55, 1., shade(vP, .3)); o = vec4(enc(k), 1.) * thick; return; }
  float n = fract(52.9829 * fract(dot(floor(gl_FragCoord.xy), vec2(.06711056, .00583715)))), f = smoothstep(uCards.x, uCards.y, vD) * (1. - smoothstep(uCards.z, uCards.w, vD)); float a = thick * f + (n - .5) * .24; /* the chip's own edge smoothing turns this into partly covered pixels */ if (a < .1 || fresh(gl_FragCoord.xy)) discard;
  o = vec4(look(enc(k * mix(.42, 1., shade(vP, .1))), vP.xz) * uGain, a); }`;
// the shadow of a shrub's picture: a soft dark patch on the ground beside it
export const cardShadeV = `${HEAD}
out vec2 vT; out float vD; void main(){ uint w = uint(aP.w + .5); int t = int(w >> 10u); vec4 I = row(t, 0), L = row(t, 3); vec2 p = aP.xy / 65535. * SZ; float k = floor(aP.z / 256.) / 255., s = mix(least(t), 1., k), r = I.w * s * .46, H = L.w * s; vec2 d = -normalize(uSun.xz), q = position.xy, a = p + d * (H * .3 * length(uSun.xz) / uSun.y) + d * q.x * (r + H * .22) + vec2(-d.y, d.x) * q.y * r; vec3 P = vec3(a.x, hgt(a) + .04, a.y); vT = q; vD = distance(P, uEye); gl_Position = projectionMatrix * modelViewMatrix * bend(P); if (I.y < 1.5 || uBaking < .5 && (vD < uCards.x || vD > uCards.w)) gl_Position = vec4(2., 2., 2., 1.); }`;
export const cardShadeF = `${COMMON}
in vec2 vT; in float vD; uniform vec4 uCards; uniform float uBaking; out vec4 o; void main(){ float f = uBaking > .5 ? 1. : smoothstep(uCards.x, uCards.y, vD) * (1. - smoothstep(uCards.z, uCards.w, vD)); o = vec4(0., 0., 0., .34 * (1. - smoothstep(.35, 1., length(vT))) * f * (uNew < 1. ? uNew : 1.)); }`;
