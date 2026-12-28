// The loading-screen coin itself: the seal scene seen through a glass window in a turning gold coin. It runs in a worker
// (coin/worker.js, drawing into an OffscreenCanvas) so the site building its county model on the main thread cannot make it
// stutter; where that is not possible coin.js runs it on the page instead. E = { canvas, w, h, box, dpr, phone, fixed, emit }.
import * as THREE from '../three.module.js';
export async function start(E) {
const cv = E.canvas, B = new URL('.', import.meta.url).href, V = new URL(import.meta.url).search, PHONE = E.phone;
// pictures arrive decoded off the main thread and already flipped the way three.js expects
const img = (u, raw) => fetch(B + u + V).then(r => r.blob()).then(b => createImageBitmap(b, { imageOrientation: 'flipY', ...(raw ? { colorSpaceConversion: 'none', premultiplyAlpha: 'none' } : {}) }));
// start every download at once, before any building
// which picture of the seal scene to show: the one for the sun's real height over the county right now (morning and evening
// apart), blending two neighbours while the sun moves between them. Only the one or two pictures needed are downloaded.
const SUN = (ms => { const r = Math.PI / 180, d = ms / 864e5 - 10957.5, g = (357.529 + .98560028 * d) * r, q = 280.459 + .98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + .02 * Math.sin(2 * g)) * r, e = (23.439 - 3.6e-7 * d) * r;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)), dec = Math.asin(Math.sin(e) * Math.sin(L));
  const H = ((18.697374558 + 24.06570982441908 * d) * 15 - 121.95) * r - ra, la = 37.92 * r;   // Mount Diablo
  return { alt: Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(H)) / r, am: Math.sin(H) < 0 }; })(E.now || Date.now());
const TOD = (() => { const K = SUN.am ? [[-12, 'night'], [-9, 'dawn'], [-4, 'dawn'], [-1, 'sunrise'], [5, 'sunrise'], [10, 'day']]   // morning pictures have the sun on the left
    : [[14, 'day'], [8, 'sunset'], [-1, 'sunset'], [-3, 'twilight'], [-8, 'twilight'], [-12, 'night']];                    // evening ones on the right
  const up = K[0][0] < K[1][0], a = SUN.alt, lo = up ? K[0] : K[K.length - 1], hi = up ? K[K.length - 1] : K[0];
  if (a <= lo[0]) return [lo[1], lo[1], 0]; if (a >= hi[0]) return [hi[1], hi[1], 0];
  for (let i = 0; i < K.length - 1; i++) { const [h0, n0] = K[i], [h1, n1] = K[i + 1]; if ((a - h0) * (a - h1) <= 0) {
    const t = (a - h0) / (h1 - h0); return n0 === n1 || t <= 0 ? [n0, n0, 0] : t >= 1 ? [n1, n1, 0] : [n0, n1, t * t * (3 - 2 * t)]; } }
  return ['day', 'day', 0]; })();
const two = TOD[2] > 0;
const LOAD = { pic: img('tod/pic_' + TOD[0] + '.webp'), bg: img('tod/bg_' + TOD[0] + '.webp'),
  pic2: two ? img('tod/pic_' + TOD[1] + '.webp') : null, bg2: two ? img('tod/bg_' + TOD[1] + '.webp') : null, dz: img('dz.webp', true), mr: img('mr.webp', true), ao: img('ao.webp', true), nm: img('nm.webp', true),
  gl: import((PHONE ? './glyphs_lite.js' : './glyphs.js') + V).then(m => [m.IDX, Uint8Array.from(atob(m.DATA), c => c.charCodeAt(0)).buffer]) };
const R = 1, T = 0.11, AR = 0.022, DEP = 0.9; // radius, coin thickness, raised lettering and lips, how deep the scene reaches behind the face
// Phones get a lighter model of the same coin: about 60,000 triangles a frame in place of 1.2 million. The gold ring has points only
// where its lips curve, the letters come from glyphs_lite.js, the tiny beads and rope strands are half-domes, and only the
// side facing the viewer is drawn (side(), below).
const SEG = 720, REEDS = 150, RSEG = PHONE ? 288 : SEG;
const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, stencil: true });
let sharp = Math.min(E.dpr, PHONE ? 3 : 2); renderer.setPixelRatio(sharp); renderer.setClearColor(0x000000, 0);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
// the canvas covers the whole screen (so the coin can grow past its box when the camera flies through it), but the coin
// is drawn at the size and place of its box above the loading bar
let fly = null;
const size = () => { if (fly) return; const w = E.w || 1, h = E.h || 1; renderer.setSize(w, h, false); camera.aspect = w / h;
  const r = E.box || { width: Math.min(w, h), top: (h - Math.min(w, h)) / 2, height: Math.min(w, h) };
  const fit = Math.min(w, h) / (0.94 * r.width); // the turning coin (wider than its face when tilted) stays inside the box
  const d = fit / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / Math.min(1, camera.aspect);
  camera.position.set(0, 0, d); camera.setViewOffset(w, h, 0, h / 2 - (r.top + r.height / 2), w, h); camera.updateProjectionMatrix(); };
size();

// studio light: a dark room with large soft boxes (bright centres that fall off softly at the edges), a warm floor bounce
// and a few small hot spots, so the gold reflects real-looking light instead of flat gradients
const pm = new THREE.PMREMGenerator(renderer);
const room = new THREE.Scene();
room.add(new THREE.Mesh(new THREE.SphereGeometry(20, 48, 24), new THREE.ShaderMaterial({ side: THREE.BackSide,
  vertexShader: 'varying vec3 p;void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: 'varying vec3 p;void main(){vec3 d=normalize(p);float y=d.y;vec3 c=mix(vec3(.10,.085,.07),vec3(.03,.035,.04),smoothstep(-.6,.2,y));c+=vec3(.05,.055,.06)*smoothstep(.2,1.,y);gl_FragColor=vec4(c,1.);}' })));
const softTex = (() => { const c = new OffscreenCanvas(256, 256); const x = c.getContext('2d'), g = x.createRadialGradient(128, 128, 10, 128, 128, 128);
  g.addColorStop(0, '#fff'); g.addColorStop(.55, '#ddd'); g.addColorStop(.85, '#555'); g.addColorStop(1, '#000'); x.fillStyle = g; x.fillRect(0, 0, 256, 256); return new THREE.CanvasTexture(c); })();
const box = (x, y, z, w, h, col, k) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: softTex, color: new THREE.Color(col).multiplyScalar(k), side: THREE.DoubleSide }));
  m.position.set(x, y, z); m.lookAt(0, 0, 0); room.add(m); };
box(-6, 7, 6, 9, 6, 0xfff1dc, 3.2);     // big key above left, warm
box(8, 1.5, 4, 3, 9, 0xe6eeff, 1.6);    // tall strip right, cool
box(-8, -1, 2, 2.5, 7, 0xffffff, .9);   // thin rim strip left
box(0, -6, 6, 12, 3, 0xffcc88, .35);    // warm bounce from below
box(2, 6, -8, 8, 5, 0xffffff, 1.1);     // behind, for the edge as it turns
box(-3, 2, 9, 1.2, 1.2, 0xffffff, 8);   // small hot spot: a crisp glint on the lips
box(0, .5, 12, 14, 10, 0xfff6e8, 1.3);  // broad soft front light behind the viewer, so the satin field reads as bright gold
scene.environment = pm.fromScene(room, 0.015).texture; scene.environmentIntensity = 1;
const key = new THREE.DirectionalLight(0xfff2dc, .9); key.position.set(-3, 4, 5); scene.add(key);

const QI = .766; // inner edge of the gold rim: the portal opening
const geom = (pos, uv, idx) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2)); g.setIndex(idx); g.computeVertexNormals(); return g; };
// the gold ring with its raised lettering: polar grid from the opening to the edge
// the gold ring: smooth, with a rounded lip at the opening and at the edge (no picture on it, so it stays clean)
// the outer lip does not drop back to the field at the edge (that left a dark groove that read as a second coin behind):
// it rolls over gently into the reeded edge
const LIPE = Math.sqrt(.4); // the outer lip's height at the very edge, as a share of its peak
const prof = q => { const b = (c, w, h) => { const t = (q - c) / w; return Math.abs(t) < 1 ? h * Math.sqrt(1 - t * t) : 0; };
  const t = (q - .979) / .021; return b(.785, .019, AR) + (t < 0 ? b(.979, .021, AR * 1.25) : AR * 1.25 * Math.sqrt(Math.max(0, 1 - .6 * t * t))); };
const RQ = (() => { if (!PHONE) return Array.from({ length: 111 }, (_, r) => QI + (1 - QI) * r / 110);
  const lip = (c, w, n, to) => Array.from({ length: n + 1 }, (_, i) => c - w * Math.cos(Math.PI * i / n * to)); // closer together where the lip is steep
  return [...lip(.785, .019, 10, 1), ...lip(.979, .021, 10, .5).map(q => Math.min(q, .979)), .985, .991, .996, 1]; })(); // the ring's points from the opening to the edge
const ring = s => { const RN = RQ.length - 1, pos = [], uv = [], idx = [];
  for (let r = 0; r <= RN; r++) for (let k = 0; k < RSEG; k++) { const a = k / RSEG * Math.PI * 2, q = RQ[r], x = q * Math.cos(a), y = q * Math.sin(a);
    pos.push(x * R, y * R, s * (T / 2 + prof(q))); uv.push(.5 + .5 * x * s, .5 + .5 * y); }
  for (let r = 0; r < RN; r++) for (let k = 0; k < RSEG; k++) { const a = r * RSEG + k, b = r * RSEG + (k + 1) % RSEG, c = a + RSEG, d = b + RSEG;
    if (s > 0) idx.push(a, d, b, a, c, d); else idx.push(a, b, d, a, d, c); }
  return geom(pos, uv, idx); };
// lettering and stars: real 3D shapes (glyphs.py: Cinzel outlines, a ridge down the middle of every stroke), set where the seal has them
const GL = await LOAD.gl.then(([ix, buf]) => { const o = {}; let at = 0; // compact glyph meshes (build_site.py): int16 positions, uint16 triangles
  for (const g of ix) { const q = new Int16Array(buf, at, g.nv * 3); at += g.nv * 6; const p = new Float32Array(g.nv * 3); for (let i = 0; i < p.length; i++) p[i] = q[i] / 32767 * g.s;
    const i16 = new Uint16Array(buf, at, g.ni); at += g.ni * 2; o[g.c] = { p, i: i16, cx: g.cx }; } return o; });
const TOP = [['T', 130.65], ['H', 123.75], ['E', 116.73], ['S', 97.17], ['E', 92.16], ['A', 85.84], ['L', 79.73], ['O', 58.87], ['F', 52.05]];
const BOT = [['C', -177.23], ['O', -170.45], ['N', -164.02], ['T', -157.62], ['R', -151.31], ['A', -144.23], ['C', -132.63], ['O', -125.52], ['S', -119.1], ['T', -113.67], ['A', -108.19],
  ['C', -97.83], ['O', -90.6], ['U', -84.31], ['N', -76.67], ['T', -70.1], ['Y', -63.91], ['C', -53], ['A', -46.11], ['L', -41.2], ['I', -36.38], ['F', -31.96], ['O', -25.94], ['R', -19.81], ['N', -12.71], ['I', -7.38], ['A', -2.13]];
const STARS = [145.14, 157.79, 170.72, 38.25, 24.6, 11.2];
const lettering = () => { const pos = [], idx = [];
  const put = (ch, deg, rb, cap, flip) => { const g = GL[ch], a = deg * Math.PI / 180, ph = a + (flip ? Math.PI / 2 : -Math.PI / 2), c = Math.cos(ph), sn = Math.sin(ph), o = pos.length / 3;
    for (let i = 0; i < g.p.length; i += 3) { const lx = (g.p[i] - g.cx) * cap, ly = g.p[i + 1] * cap;
      pos.push(rb * Math.cos(a) + lx * c - ly * sn, rb * Math.sin(a) + lx * sn + ly * c, T / 2 + g.p[i + 2] * cap); }
    for (const k of g.i) idx.push(o + k); };
  for (const [ch, d] of TOP) put(ch, d, .848, .086, false); // centred between the bead ring and the outer rope
  for (const [ch, d] of BOT) put(ch, d, .934, .086, true);
  for (const d of STARS) put('*', d, .855, .066, false);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setIndex(idx); return g; };
const coin = new THREE.Group(); scene.add(coin);
const sides = [[], []]; // what is drawn on the front and on the back
// surface of the gold, made once by surf.py over the whole face (no repeating tiles): roughness (satin field, polished letters,
// lips and ropes, soft wear, hairline scratches), shade where the field meets the raised parts, and fine grain
const SURF = await (async () => { const [a, b, c] = await Promise.all([LOAD.mr, LOAD.ao, LOAD.nm]);
  const mk = i => { const t = new THREE.Texture(i); t.flipY = false; t.anisotropy = 8; t.needsUpdate = true; return t; }; return { mr: mk(a), ao: mk(b), nm: mk(c) }; })();
const GOLD = 0xf2c167; // gold's own reflectance colour
const gold = new THREE.MeshPhysicalMaterial({ color: GOLD, metalness: 1, roughness: 1, roughnessMap: SURF.mr, aoMap: SURF.ao, aoMapIntensity: .75, normalMap: SURF.nm, normalScale: new THREE.Vector2(.6, .6), envMapIntensity: 1.15 });
{ const lg = lettering(); lg.computeVertexNormals(); const lm = new THREE.MeshPhysicalMaterial({ color: 0xf7cd74, metalness: 1, roughness: .27, side: THREE.DoubleSide, envMapIntensity: 1.25 });
  const bm = new THREE.MeshPhysicalMaterial({ color: GOLD, metalness: 1, roughness: .2, envMapIntensity: 1.2 });
  const ball = r => PHONE ? new THREE.SphereGeometry(r, 6, 2, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2) : new THREE.SphereGeometry(r, 14, 8);
  const beads = new THREE.InstancedMesh(ball(.0065), bm, 220), M = new THREE.Matrix4();
  for (let i = 0; i < 220; i++) { const a = i / 220 * Math.PI * 2; M.makeTranslation(.826 * Math.cos(a), .826 * Math.sin(a), T / 2); beads.setMatrixAt(i, M); }
  // twisted rope borders, as on the reference: one just outside the opening, one inside the outer rim; each strand a slanted oval
  const rope = (r, n) => { const im = new THREE.InstancedMesh(ball(1), bm, n), o = new THREE.Object3D();
    for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; o.position.set(r * Math.cos(a), r * Math.sin(a), T / 2 + .0012); o.rotation.set(0, 0, a + Math.PI / 2 + .85); o.scale.set(.0062, .0026, .0034); o.updateMatrix(); im.setMatrixAt(i, o.matrix); }
    return im; };
  const ropes = [rope(.806, 560), rope(.956, 660)];
  for (const s of [1, -1]) { const g = new THREE.Group(); g.add(new THREE.Mesh(lg, lm), s > 0 ? beads : beads.clone(), ...ropes.map(r => s > 0 ? r : r.clone())); if (s < 0) g.rotation.y = Math.PI; coin.add(g); sides[s > 0 ? 0 : 1].push(g); } }
for (const s of [1, -1]) {
  const m = new THREE.Mesh(ring(s), gold); coin.add(m); sides[s > 0 ? 0 : 1].push(m); }
// reeded edge: a band joining the front and back outlines, with ridges cut across it
const ep = new Float32Array(SEG * 2 * 3);
for (let k = 0; k < SEG; k++) { const a = k / SEG * Math.PI * 2, rr = R * (1 - 0.006 * (0.5 - 0.5 * Math.cos(a * REEDS)));
  for (const row of [0, 1]) { const s = row ? -1 : 1, i = (row * SEG + k) * 3; ep[i] = rr * Math.cos(a); ep[i + 1] = rr * Math.sin(a); ep[i + 2] = s * (T / 2 + AR * 1.25 * LIPE); } }
const ei = []; for (let k = 0; k < SEG; k++) { const a = k, b = (k + 1) % SEG, c = SEG + k, d = SEG + b; ei.push(a, c, b, b, c, d); }
const eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.BufferAttribute(ep, 3)); eg.setIndex(ei); eg.computeVertexNormals();
{ const ec = new Float32Array(SEG * 2 * 3); for (let k = 0; k < SEG; k++) { const a = k / SEG * Math.PI * 2, g = .72 + .28 * (0.5 + 0.5 * Math.cos(a * REEDS)); for (const row of [0, 1]) ec.set([g, g, g], (row * SEG + k) * 3); }
  eg.setAttribute('color', new THREE.BufferAttribute(ec, 3)); }
coin.add(new THREE.Mesh(eg, new THREE.MeshPhysicalMaterial({ color: GOLD, vertexColors: true, metalness: 1, roughness: .26, envMapIntensity: 1.1 })));
// ---------- the scene behind the opening: a glass window that closes the opening. Looking through it, each sightline bends at the
// glass (like a thick lens) and travels into the picture's depth until it meets the scene: the depth image gives how far back each pixel
// sits. Straight on it is exactly the picture; turned, near things (works, ship, bridge) shift against the mountain and sky, and where
// a near thing moves aside the scene behind it shows (bg.webp: the picture with the near things' edges filled in). The bending keeps
// every sightline inside the picture even when the coin is almost edge-on, and the window hides the coin's far side.
const PW = 2720, PH = 1530, PCX = 1360, PCY = 780, PR = 720;   // picture size; the seal circle's centre and radius in picture pixels
const NG = 1.6;                                                 // how strongly the glass bends sightlines
const CAMG = ((1 / 0.84) / Math.tan(THREE.MathUtils.degToRad(14)) - T / 2) * NG;
const r0 = QI * R;
const [pi, bi, zi, pi2, bi2] = await Promise.all([LOAD.pic, LOAD.bg, LOAD.dz, LOAD.pic2, LOAD.bg2]);
const T2 = (i, mip) => { const t = new THREE.Texture(i); t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.generateMipmaps = mip;
  t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.anisotropy = 8; t.needsUpdate = true; return t; };
const TX = { pic: T2(pi, true), bg: T2(bi, true), dz: T2(zi, false) }; TX.pic2 = two ? T2(pi2, true) : TX.pic; TX.bg2 = two ? T2(bi2, true) : TX.bg; TX.dz.minFilter = TX.dz.magFilter = THREE.NearestFilter; // crisp steps at depth edges, so thin things (stacks, truss) keep straight sides
const FADE = { value: 1 }; // 1 = the landscape shows, 0 = the window is clear (see-through to the county behind)
const NMAX = PHONE ? 64 : 160, STEPS = { value: NMAX }; // march steps: fewer while the landscape fades during the fly-through, when the
// opening grows to fill the screen (all 160 steps over the whole screen made the hand-off drop to 20-30 frames a second)
const glass = () => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, toneMapped: false, transparent: true,
  uniforms: { uPic: { value: TX.pic }, uBg: { value: TX.bg }, uPic2: { value: TX.pic2 }, uBg2: { value: TX.bg2 }, uMix: { value: TOD[2] }, uDz: { value: TX.dz }, uCam: { value: new THREE.Vector3() }, uFade: FADE, uN: STEPS },
  vertexShader: 'out vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: `precision highp float; in vec3 vP; out vec4 oc; uniform sampler2D uPic, uBg, uPic2, uBg2, uDz; uniform vec3 uCam; uniform float uFade, uN, uMix;
  const float DEP = ${DEP.toFixed(3)}, CAMG = ${CAMG.toFixed(4)}, K = ${(PR / r0).toFixed(3)};
  float zof(float d){ return DEP * pow(1. - d, 1.35) + .004; }
  vec2 uvAt(vec3 P){ float zd = -P.z; vec2 q = P.xy * CAMG / (CAMG + zd); return vec2((${PCX}. + q.x * K) / ${PW}., 1. - (${PCY}. - q.y * K) / ${PH}.); }
  int layer(vec3 P){ vec3 z = texture(uDz, uvAt(P)).rgb; float zf = zof(z.r), zb = zof(z.g), zd = -P.z, TH = clamp(z.b * .1, .015, .08);
    if (zd >= zf && (zd <= zf + TH || zb - zf < TH)) return 1; if (zd >= zb) return 2; return 0; }
  void main(){
    vec3 I = normalize(vP - uCam), N = vec3(0, 0, 1), r = refract(I, N, 1. / ${NG.toFixed(2)});
    float tmax = (DEP + .03) / max(-r.z, .05), t0 = 0., t1 = 0.; int hit = 0;
    for (int i = 1; i <= ${NMAX}; i++) { if (float(i) > uN) break; t1 = tmax * float(i) / uN; hit = layer(vP + r * t1); if (hit > 0) break; t0 = t1; }
    if (hit == 0) hit = 2;
    for (int k = 0; k < 7; k++) { float tm = .5 * (t0 + t1); if (layer(vP + r * tm) == hit) t1 = tm; else t0 = tm; }
    vec2 uv = uvAt(vP + r * t1);
    vec3 c = hit == 1 ? mix(textureLod(uPic, uv, 0.).rgb, textureLod(uPic2, uv, 0.).rgb, uMix) : mix(textureLod(uBg, uv, 0.).rgb, textureLod(uBg2, uv, 0.).rgb, uMix);
    float ct = clamp(dot(-I, N), 0., 1.), F = .04 + .96 * pow(1. - ct, 5.);                 // the glass reflects more at grazing angles
    vec3 R = reflect(I, N), env = mix(vec3(.16, .18, .2), vec3(.85, .88, .92), smoothstep(-.3, .9, R.y));
    c = mix(c, env, F * .55);
    float rr = length(vP.xy) / ${r0.toFixed(4)}; c *= 1. - .25 * smoothstep(.93, 1., rr);           // a little shade where the glass meets the rim
    oc = vec4(c, uFade); }` });
const panes = [];
for (const s of [1, -1]) { const m = new THREE.Mesh(new THREE.CircleGeometry(r0 + .004, 180), glass()); m.position.z = s * T / 2; if (s < 0) m.rotation.y = Math.PI;
  m.onBeforeRender = () => { m.material.uniforms.uCam.value.copy(camera.position); m.worldToLocal(m.material.uniforms.uCam.value); }; coin.add(m); panes.push(m); }
// the far side is hidden by the coin itself; both show for the moment it stands edge-on
const seen = new THREE.Vector3(), side = () => { coin.updateMatrixWorld(); coin.worldToLocal(seen.copy(camera.position)); return [seen.z > -.35, seen.z < .35]; };
coin.rotation.x = -0.12;
// turning speed depends on how far the face is turned away: slow up to about 30 degrees, where the depth reads best,
// then faster through 45-90 degrees, past edge-on, and slowing again as the other face comes round (about 24 s a turn)
const fixed = E.fixed;
const SLOW = 9, FAST = 70; // degrees per second
const speed = th => { const off = Math.acos(Math.abs(Math.cos(th))) * 180 / Math.PI, k = Math.min(1, Math.max(0, (off - 28) / 52)); return SLOW + (FAST - SLOW) * k * k * (3 - 2 * k); };
let th = 0, last = performance.now();
// hand-off to the site: the coin turns to face the viewer, its landscape fades to clear glass (the county shows through),
// then the camera flies through the opening and the coin is gone
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
let first = true, done = false, isTurned = false;
// the loading bar under the coin, drawn here too (its own small canvas), so it fades in with the coin and moves smoothly even
// while the page is busy building the county; the page only reports progress (0-100) and when loading is complete
const BAR = E.bar ? E.bar.getContext('2d') : null; let barP = 0, barTo = 0, barDone = 0, barA = 0, barT0 = 0, lastBar = 0, barOff = false;
const drawBar = now => { if (!BAR || barOff) return;   // once faded out after loading it is finished for good
  if (!barT0) barT0 = now; const dt = Math.min(.1, (now - (lastBar || now)) / 1000); lastBar = now;
  barP += (barTo - barP) * Math.min(1, dt * 6);                                   // glide toward the reported progress
  const want = barDone && now - barDone > 1400 ? 0 : 1;                           // full bar shows a moment, then fades
  barA += Math.sign(want - barA) * Math.min(Math.abs(want - barA), dt / .8);
  const c = E.bar, w = c.width, h = c.height; BAR.clearRect(0, 0, w, h); if (barA <= 0) { if (want === 0) barOff = true; return; }
  if (!BAR.roundRect) BAR.roundRect = function (x, y, rw, rh) { this.rect(x, y, rw, rh); };
  BAR.globalAlpha = barA; BAR.fillStyle = 'rgba(255,255,255,.13)'; BAR.beginPath(); BAR.roundRect(0, 0, w, h, h / 2); BAR.fill();
  BAR.fillStyle = '#cfd8df'; BAR.beginPath(); BAR.roundRect(0, 0, Math.max(h, w * barP / 100), h, h / 2); BAR.fill(); };
// a phone draws the coin at its screen's own sharpness, and at 2 pixels per point if that is too slow: the middle one of 30 frame
// times is over 25 ms. Single late frames, while the page is busy loading, don't count, nor do frames that waited for the page
const times = []; let drewLast = false;
const keepPace = (dt, drew) => { if (drew && drewLast) times.push(dt); drewLast = drew; if (times.length < 30) return;
  if (times.sort((a, b) => a - b)[15] > .025) { sharp = 2; renderer.setPixelRatio(sharp); renderer.setSize(E.w, E.h, false); } times.length = 0; };
renderer.setAnimationLoop(() => {
  const now = performance.now(), dt = Math.min(.25, (now - last) / 1000); last = now;   // keeps its true pace even when the busy page makes frames late
  if (fly && fly.wait) { th += speed(th) * dt * Math.PI / 180;   // keep the natural spin, always the same way round, until a face (either: both are the same) turns to the viewer
    if (th >= fly.face) { th = fly.face; fly.wait = false; fly.t0 = now; E.emit('flystart'); } }
  else if (fly) { const k = Math.min(1, (now - fly.t0) / fly.ms);
    // once the ring starts to grow toward the viewer it is drawn at one pixel per screen point: it soon covers the whole screen, and at
    // full sharpness the glass's depth march over every pixel made the coin itself stutter (20-40 ms frames on a Mac)
    if (!fly.low && k > .2) { fly.low = true; renderer.setPixelRatio(1); renderer.setSize(E.w, E.h, false); }
    FADE.value = 1 - sm(.08, .55, k);   // the landscape slowly clears to glass, showing the county behind
    STEPS.value = Math.round(28 + (NMAX - 28) * FADE.value);   // a fading picture needs less precision
    // the camera glides through the ring at an even, unhurried zoom (equal steps in distance ratio), easing in and out
    const e = sm(.2, 1, k); camera.position.z = fly.z0 * Math.pow(.25 / fly.z0, e);
    if (k >= 1) { fly = null; FADE.value = 0; E.emit('flown'); } }
  else if (fixed === fixed) th = fixed * Math.PI / 180; else th += speed(th) * dt * Math.PI / 180;
  coin.rotation.y = th; const show = PHONE ? side() : [true, true]; panes.forEach((m, i) => { m.visible = FADE.value > .003 && show[i]; });   // a clear window costs nothing: skip its ray march
  sides.forEach((L, i) => { for (const m of L) m.visible = show[i]; });
  const draw = !E.wait || !E.wait(); if (draw) { renderer.render(scene, camera); E.drew && E.drew(); } if (PHONE && !fly && sharp > 2) keepPace(dt, draw);
  // during the hand-off, tell the page how big the opening is on screen (radius in CSS pixels), so the county never outgrows it
  if (fly) E.emit({ open: R / (camera.position.z - T / 2) * (E.h / 2) / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) }); // the coin's outer edge
  if (th >= Math.PI * 2 && !isTurned) { isTurned = true; E.emit('turned'); }
  if (!draw) return;
  drawBar(now);
  if (first) { first = false; E.emit('ready'); } });
return {
  resize(w, h, box) { Object.assign(E, { w, h, box }); size(); },
  bar(p, fin) { barTo = Math.max(barTo, p); if (fin && !barDone) { barTo = 100; barDone = performance.now(); } },
  // hand-off to the site: the coin turns to face the viewer, its landscape fades to clear glass (the county shows through),
  // then the camera flies through the opening
  // (it finishes the turn it is on: it never swings back to a face that has already passed)
  fly(ms = 2400) { fly = { wait: true, face: Math.ceil(th / Math.PI + 1e-4) * Math.PI, ms, z0: camera.position.z }; },
  stop() { if (done) return; done = true; renderer.setAnimationLoop(null); renderer.dispose(); renderer.forceContextLoss(); } }; // the site is ready: free the GPU
}
