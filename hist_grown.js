// Close views of the 1500s ground (hist_ground.js): the squares of land under the view are grown here plant by plant from the
// ecosystem regions and the planting rules in grown/. The map's own pictures come from the same rules, so far views match.
// From a little way off every group of plants is a flat picture of its own 3D shape (grown/flat.js); 3D plants stand only close by.
import { TYPES as PLANTS, STONES } from './grown/rules.js';
import { ROCK } from './grown/ground.js';
import { creekV, creekF, pathF, plantV, plantF, stoneF, shadowV, shadowF, groundV, groundF } from './grown/shaders.js';
import { SIZE, CH, NC, FN, HM, HW } from './grown/gen.js';
import { strip, near as nearby, forget } from './grown/grow.js';
import { drawPictures, cardV, cardF, cardShadeV, cardShadeF } from './grown/flat.js';
import { villagesOf, buildVillage } from './grown/houses.js';
import { historyURL } from './hist_water.js?v=2';

const TYPES = [...PLANTS, ...STONES];
const HN = 161; // heights every 10 m
const NTREE = TYPES.filter(t => t.kind === 'tree').length;
const KINDS = { blade: 0, tree: 1, shrub: 1, flower: 2, stone: 3 };
const rest = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });
const bilinear = (H, x, y) => {
  x = Math.min(HN - 1.001, Math.max(0, x / 10)); y = Math.min(HN - 1.001, Math.max(0, y / 10));
  const i = x | 0, j = y | 0, u = x - i, v = y - j, o = j * HN + i;
  return (H[o] * (1 - u) + H[o + 1] * u) * (1 - v) + (H[o + HN] * (1 - u) + H[o + HN + 1] * u) * v;
};

// ---- plant models: only piece numbers; the shape is worked out per plant on the graphics chip
function model(THREE, T, l) {
  const v = [], tri = (a, b, c) => v.push(...a, ...b, ...c);
  if (T.kind === 'blade') { // fewer and wider blades farther off, covering the same ground
    const N = T.reed ? [130, 60, 22] : T.leafy ? T.base === 1 ? [70, 32, 16] : [60, 22, 8] : T.skirt ? [300, 90, 20] : [136, 44, 12], n = N[l], sg = [3, 2, 1][l];
    if (T.reed) { const h = l < 2 && T.head ? [0, .4, T.head[0], T.head[0] + .01, T.head[1], T.head[1] + .01, 1] : l < 2 ? [0, .5, .86, .94, 1] : [0, 1]; for (let i = 0; i < n; i++) for (let s = 0; s + 1 < h.length; s++) { const a = h[s], b = h[s + 1]; tri([i, a, -1, 0], [i, a, 1, 0], [i, b, 1, 0]); if (b < 1 || l < 2) tri([i, a, -1, 0], [i, b, 1, 0], [i, b, -1, 0]); } }
    else if (l === 2) for (let i = 0; i < n; i++) tri([i, .04, 0, 0], [i, 1, -1, 0], [i, 1, 1, 0]); // far off a blade is one wedge, widest at its outer end, so a tuft keeps its cover
    else for (let i = 0; i < n; i++) for (let s = 0; s < sg; s++) { const a = s / sg, b = (s + 1) / sg; tri([i, a, -1, 0], [i, a, 1, 0], [i, b, 1, 0]); if (b < 1 || T.leafy) tri([i, a, -1, 0], [i, b, 1, 0], [i, b, -1, 0]); }
    return { v, wide: T.reed ? [1, 1.7, 9][l] : N[0] / n * [1.15, 1.15, T.base ? 2.1 : 1.7][l] };
  }
  if (T.kind === 'flower') {
    const n = [T.heads, Math.ceil(T.heads / (T.heads > 30 ? 4 : 2)), T.heads > 30 ? 7 : 4][l], k = [T.petals * 2, T.petals, 3][l], g = [80, 20, 5][l], notch = T.petals === 4 ? .84 : .5;
    for (let i = 0; i < n; i++) for (let s = 0; s < k; s++) { const f = j => l ? 1 : j % 2 ? 1 : notch; if (k === 3) { if (s === 0) tri([i, 0, 1, 0], [i, 1 / 3, 1, 0], [i, 2 / 3, 1, 0]); } else tri([i, 0, 0, 0], [i, s / k, f(s), 0], [i, (s + 1) / k, f(s + 1), 0]); }
    for (let i = 0; i < g; i++) { tri([i + 200, 0, -1, 1], [i + 200, 0, 1, 1], [i + 200, .55, 1, 1]); tri([i + 200, 0, -1, 1], [i + 200, .55, 1, 1], [i + 200, .55, -1, 1]); tri([i + 200, .55, -1, 1], [i + 200, .55, 1, 1], [i + 200, 1, 0, 1]); }
    return { v, wide: Math.sqrt(T.heads / n) };
  }
  if (T.kind === 'stone') {
    const g = new THREE.IcosahedronGeometry(1, [2, 1, 0][l]).attributes.position.array;
    for (let i = 0; i < g.length; i += 3) v.push(g[i], g[i + 1], g[i + 2], 0);
    return { v, wide: 1 };
  }
  const tree = T.kind === 'tree', n = (tree ? [16000, 4600, 1000, 240] : [2600, 800, 120])[l], N0 = tree ? 16000 : 2600;
  for (let i = 0; i < n; i++) tri([i, 0, 0, 0], [i, 1 / 3, 0, 0], [i, 2 / 3, 0, 0]);
  const wood = (id, w, m) => { for (let q = 0; q < m; q++) for (let k = 0; k < 3; k++) { const a = q / m, b = (q + 1) / m, i = id * 8 + k, j = id * 8 + (k + 1) % 3; tri([i, a, 0, w], [j, a, 0, w], [j, b, 0, w]); tri([i, a, 0, w], [j, b, 0, w], [i, b, 0, w]); } };
  if (l < (tree ? 3 : 1)) { if (!T.low) wood(0, 1, l > 1 ? 1 : 4); if (!T.cone && l < 2) for (let k = 0; k < limbs(T); k++) wood(k, 2, l ? 3 : 5); }
  return { v, wide: Math.sqrt(N0 / n) * (tree ? [1, .97, .94, .9] : [1, .97, .92])[l] };
}
const limbs = T => T.kind !== 'tree' ? 7 : T.low || T.airy ? 8 : T.id === 'valley oak' ? 13 : 11;

// cc: the map (index.html). heights(E, N): early ground heights around the square with that upper left corner.
// cells: tiles.js sets these squares of its own picture aside.
// overlay(g, x, z, size, px): draws the tribe borders and land grants of the year shown. on(): is this the ground on screen?
export async function createGrown({ cc, cat, phone, group, cells, heights, overlay, on }) {
  const { THREE, renderer, camera, controls, meta } = cc;
  const map = await cc.loadJSON('hist/grown.json');
  const W = meta.x1 - meta.x0, H = meta.y1 - meta.y0, OX = map.E0 - meta.x0 - W / 2, OZ = meta.y1 - map.N1 - H / 2;
  const TIER = phone ? { bake: 2048, tile: 512, px: .32, shadow: 1024, cut: [95, 36], slots: 2, keep: 3, near: .055, cell: 64 } : { bake: 3072, tile: 768, px: .42, shadow: 2048, cut: [56, 18], slots: 4, keep: 10, near: .075, cell: 128 };
  const log = { grown: [] }, aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  // the county line, for leaving out plants past it
  const mk = document.createElement('canvas'); mk.width = Math.round(W / 40); mk.height = Math.round(H / 40);
  const mg = mk.getContext('2d', { willReadFrequently: true }); mg.drawImage(cc.maskT.userData.small, 0, 0, mk.width, mk.height);
  const mw = mk.width, mh = mk.height, md = mg.getImageData(0, 0, mw, mh).data, flip = cc.maskT.flipY ? 0 : 1;
  const inside = (x, z) => { const i = Math.floor((x + W / 2) / 40), r = Math.floor((z + H / 2) / 40), j = flip ? mh - 1 - r : r; return i >= 0 && j >= 0 && i < mw && j < mh && md[(j * mw + i) * 4] > 127; };

  const squares = map.have.map(([i, j]) => ({ i, j, x: OX + i * SIZE, z: OZ + j * SIZE, E: map.E0 + i * SIZE, N: map.N1 - j * SIZE }));
  for (const s of squares) { s.drop = window.ccDrop(s.x + SIZE / 2, s.z + SIZE / 2); s.lo = -20; s.hi = 300; s.box = new THREE.Box3(); }
  const packs = new Map();
  function pack(s) { // nine squares to a file: regions and creeks
    const id = `grown_${s.i / 3 | 0}_${s.j / 3 | 0}`;
    let p = packs.get(id);
    if (p) packs.delete(id);
    else p = fetch(historyURL(`hist/${id}.bin`, cat)).then(r => { if (!r.ok) throw Error(id); return r.arrayBuffer(); }).then(b => {
      const n = new DataView(b).getUint32(0, true), index = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n)));
      return { index, get: (k, w = 'z') => new Blob([new Uint8Array(b, 4 + n + index[k][w][0], index[k][w][1])], { type: 'image/png' }) };
    });
    packs.set(id, p); p.catch(() => packs.delete(id));
    if (packs.size > TIER.keep) packs.delete(packs.keys().next().value);
    return p;
  }
  async function regions(blob) {
    const im = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0); im.close();
    const d = g.getImageData(0, 0, c.width, c.height).data, pick = k => { const out = new Uint8Array(c.width * c.height); for (let i = 0; i < out.length; i++) out[i] = d[i * 4 + k]; return out; };
    return { d: pick(0), soil: pick(1), rock: pick(2), w: c.width, m: 40 }; // region, soil unit, kind of bedrock
  }

  // ---- shared settings
  const sun = new THREE.Vector3(-.866, .532, .5).normalize(); // the sun of the map's own light
  const shadowRT = new THREE.WebGLRenderTarget(TIER.shadow, TIER.shadow, { depthTexture: new THREE.DepthTexture(TIER.shadow, TIER.shadow, THREE.UnsignedIntType), minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  shadowRT.depthTexture.minFilter = shadowRT.depthTexture.magFilter = THREE.NearestFilter;
  const ALL = { uSun: { value: sun }, uSM: { value: shadowRT.depthTexture }, uSN: { value: TIER.shadow }, uFade: { value: new THREE.Vector2(1e8, 1e9) }, uFar: { value: new THREE.Vector2(1e8, 1e9) }, uCurve: { value: cc.curveK }, uPx: { value: 0 }, uGain: { value: new THREE.Vector3(1, 1, 1) }, uLive: { value: 1 }, uRel: { value: cc.shadeT }, uRelB: { value: new THREE.Vector4(1 / W, .5, 1 / H, .5) }, uLook: { value: new THREE.Vector2(window.ccLook?.shade ?? 1, window.ccLook?.color ?? 1.25) } };
  const MODELS = TYPES.map(T => (T.kind === 'tree' ? [0, 1, 2, 3] : [0, 1, 2]).map(l => { const m = model(THREE, T, l); return { pos: new THREE.BufferAttribute(new Float32Array(m.v), 4), wide: m.wide }; }));
  const RA = ROCK.map(k => new THREE.Vector3(...k.a)), RB = ROCK.map(k => new THREE.Vector3(...k.b));
  const noBox = new THREE.Box3(new THREE.Vector3(), new THREE.Vector3(1, 1, 1)), noBall = new THREE.Sphere(new THREE.Vector3(), 1);
  const mute = m => { m.frustumCulled = false; m.raycast = () => { }; m.geometry.boundingBox = noBox; m.geometry.boundingSphere = noBall; return m; };
  const raw = (vertexShader, fragmentShader, uniforms, more) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader, fragmentShader, uniforms, side: THREE.DoubleSide, ...more });
  function fill(P, list) { // copy the chosen chunks' plants of one kind into its buffer
    let n = 0; for (const c of list) n += c.off[P.t + 1] - c.off[P.t];
    P.mesh.visible = P.shade.visible = n > 0; if (!n) return;
    if (n > P.cap) { P.cap = Math.ceil(n * 1.4) + 64; const pos = P.geo.attributes.position; P.geo.deleteAttribute('position'); P.geo.dispose(); P.geo.setAttribute('position', pos); /* the model is shared by all squares: only this square's own plants are freed */ const b = new THREE.InstancedBufferAttribute(new Uint16Array(P.cap * 4), 4); b.setUsage(THREE.DynamicDrawUsage); P.geo.setAttribute('aP', b); }
    const b = P.geo.attributes.aP; let o = 0; for (const c of list) { const s = c.a.subarray(c.off[P.t] * 4, c.off[P.t + 1] * 4); b.array.set(s, o); o += s.length; }
    b.clearUpdateRanges(); b.addUpdateRange(0, o); b.needsUpdate = true; P.geo.instanceCount = n;
  }
  function render(target, scene, cam, wipe = true) { // into a picture of our own, leaving the map's renderer as it was
    const auto = renderer.autoClear, before = renderer.getRenderTarget(); renderer.autoClear = false; renderer.setRenderTarget(target);
    if (wipe) renderer.clear(); if (scene) renderer.render(scene, cam); renderer.setRenderTarget(before); renderer.autoClear = auto;
  }

  const oc = new THREE.OrthographicCamera(-SIZE / 16, SIZE / 16, SIZE / 16, -SIZE / 16, 1, 1600); oc.up.set(0, 0, -1);
  const pieceRT = new THREE.WebGLRenderTarget(TIER.tile, TIER.tile, { samples: 4, minFilter: THREE.LinearFilter });
  const copy = new THREE.Scene(); copy.add(mute(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), raw('in vec3 position; out vec2 v; void main(){ v = position.xy*.5+.5; gl_Position = vec4(position.xy, 0., 1.); }',
    'precision highp float; uniform sampler2D t; uniform float e; in vec2 v; out vec4 o; void main(){ vec3 s = vec3(0.); for (int i = 0; i < 4; i++) { vec3 c = texture(t, v + e * vec2(i & 1, i >> 1) - e * .5).rgb; s += c * c; } o = vec4(sqrt(s * .25), 1.); }',
    { t: { value: pieceRT.texture }, e: { value: 4 / TIER.bake } }, { depthTest: false }))));
  // the ground's triangles, with a short wall hanging from each side to close hairline gaps against its neighbors
  const EDGE = []; for (let k = 0; k < HN; k++) EDGE.push([k, 0], [k, HN - 1], [0, k], [HN - 1, k]);
  const groundIndex = (() => { const v = Array.from(new THREE.PlaneGeometry(1, 1, HN - 1, HN - 1).index.array), at = ([i, j]) => j * HN + i, w = HN * HN; for (let e = 0; e + 4 < EDGE.length; e++) { const a = at(EDGE[e]), b = at(EDGE[e + 4]); v.push(a, b, w + e, b, w + e + 4, w + e); } return new THREE.BufferAttribute(new Uint16Array(v), 1); })();

  // ---- the flat pictures, drawn while the page loads
  const corners = new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3);
  function spread(C, list) { // the chosen chunks' pictures, in one buffer
    let n = 0; for (const c of list) n += c.cards.length / 4; C.mesh.visible = C.dark.visible = n > 0; if (!n) return;
    if (n > C.cap) { C.cap = Math.ceil(n * 1.4) + 256; C.geo.deleteAttribute('position'); C.geo.dispose(); C.geo.setAttribute('position', corners); const b = new THREE.InstancedBufferAttribute(new Uint16Array(C.cap * 4), 4); b.setUsage(THREE.DynamicDrawUsage); C.geo.setAttribute('aP', b); }
    const b = C.geo.attributes.aP; let o = 0; for (const c of list) { b.array.set(c.cards, o); o += c.cards.length; } b.clearUpdateRanges(); b.addUpdateRange(0, o); b.needsUpdate = true; C.geo.instanceCount = n;
  }
  const pictures = drawPictures({ THREE, renderer, cell: TIER.cell, make: (t, a) => stage.show(t, a) }); let stage;

  // ---- a place on the graphics chip for one grown square
  class Slot {
    constructor() {
      this.root = new THREE.Group(); this.root.visible = false; group.add(this.root); this.shade = new THREE.Scene();
      const data = (a, w, F, T) => { const t = new THREE.DataTexture(a, w, w, F, T); t.unpackAlignment = 1; return t; };
      this.hT = data(new Float32Array(HN * HN * 4), HN, THREE.RGBAFormat, THREE.FloatType); this.soilT = data(new Uint8Array(FN * FN * 4), FN, THREE.RGBAFormat); this.wetT = data(new Uint8Array(FN * FN), FN, THREE.RedFormat); this.stoneT = data(new Uint8Array(FN * FN * 4), FN, THREE.RGBAFormat);
      for (const t of [this.soilT, this.wetT, this.stoneT]) t.minFilter = t.magFilter = THREE.LinearFilter;
      this.lines = document.createElement('canvas'); this.lines.width = this.lines.height = phone ? 512 : 1024; this.linesT = new THREE.CanvasTexture(this.lines); this.linesT.flipY = false;
      this.bake = new THREE.WebGLRenderTarget(TIER.bake, TIER.bake, { depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: aniso });
      const U = this.U = { ...ALL, uOff: { value: new THREE.Vector2() }, uH: { value: this.hT }, uSC: { value: new THREE.Vector4(0, 0, 100, 0) }, uEye: { value: new THREE.Vector3() }, uSoil: { value: this.soilT }, uWet: { value: this.wetT }, uStone: { value: this.stoneT }, uRA: { value: RA }, uRB: { value: RB }, uBake: { value: null }, uLines: { value: this.linesT }, uMask: { value: cc.maskT }, uM: { value: new THREE.Vector4() }, uNew: { value: 0 }, uOrg: { value: new THREE.Vector2() }, uBaking: { value: 1 } };
      this.pools = TYPES.map((T, t) => {
        const tree = T.kind === 'tree', color = v => new THREE.Vector3(...v).divideScalar(255);
        const defs = `#define KIND ${KINDS[T.kind]}\n#define TREE ${tree && !T.low ? 1 : 0}\n#define TREE_LOW ${!tree ? '.95' : T.crown[0] < .2 ? '.80' : '.38'}\n#define CONE ${T.cone ? 1 : 0}\n#define LEAFY ${T.leafy ? 1 : 0}\n#define BASE ${(T.base || .34).toFixed(2)}\n#define REED ${T.reed || 0}\n#define HEAD ${T.head ? (T.head[0] - .012).toFixed(3) : T.tip === 1 ? '.86' : '.58'}\n#define SPIKE ${T.spike ? 1 : 0}\n#define SKIRT ${T.skirt ? 1 : 0}\n#define STEMS 7.\n#define LOBES ${T.crown ? limbs(T) : 1}.\n`;
        return MODELS[t].map(m => {
          const geo = new THREE.InstancedBufferGeometry(); geo.setAttribute('position', m.pos);
          const u = { ...U, uDia: { value: new THREE.Vector4(...T.dia, ...T.h) }, uBl: { value: new THREE.Vector4(...(T.lean || [0, 0]), T.w || 0, T.bow || 0) }, uOld: { value: T.old || 0 }, uCr: { value: new THREE.Vector4(...(T.crown || [0, 0, 0, 0])) }, uSt: { value: T.leaf ? new THREE.Vector4(T.leaf, 0, 0, 0) : new THREE.Vector4(T.stalk?.[0] || 0, ...(T.stalk?.[1] || [0, 0, 0]).map(v => v / 255)) }, uTip: { value: new THREE.Vector4(...(T.kind === 'flower' && T.tip || T.bloom?.[0] || [0, 0, 0]).map(v => v / 255), T.kind === 'flower' && T.tip ? 1 : T.bloom?.[1] || 0) }, uFw: { value: new THREE.Vector4(T.r || 0, T.petals === 4 ? .55 : .25, T.fl === 2 ? .0055 : .003, T.petals === 4 ? 1 : 0) }, uLf: { value: color(T.lf || T.bark || [0, 0, 0]) }, uDry: { value: color(T.dry || T.a) }, uHead: { value: new THREE.Vector3(...(T.head || [2, 2, 0])) }, uA: { value: color(T.a) }, uB: { value: color(T.b) }, uWide: { value: m.wide } };
          if (tree) u.uFade = this.treeFade ??= { value: new THREE.Vector2(1e8, 1e9) }; else if (T.kind === 'stone') u.uFade = ALL.uFar;
          const P = { t, cap: 0, geo, mesh: mute(new THREE.Mesh(geo, raw(plantV(defs), T.kind === 'stone' ? stoneF : plantF, u))), shade: mute(new THREE.Mesh(geo, raw(shadowV(defs), shadowF, u))) };
          P.mesh.visible = P.shade.visible = false; this.root.add(P.mesh); this.shade.add(P.shade); return P;
        });
      });
      // flat pictures: where 3D plants stand in front of them, and where they do not
      this.cards = [0, 1].map(k => { const geo = new THREE.InstancedBufferGeometry(); geo.setAttribute('position', corners); geo.setIndex([0, 1, 2, 2, 1, 3]); const u = { ...U, uAtlas: { value: pictures.atlas.texture }, uTable: { value: pictures.table }, uCards: { value: new THREE.Vector4(-2, -1, 1e8, 1e9) }, uBaking: { value: 0 } };
        const C = { cap: 0, geo, u, mesh: mute(new THREE.Mesh(geo, raw(cardV, cardF, u, { alphaToCoverage: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }))), dark: mute(new THREE.Mesh(geo, raw(cardShadeV, cardShadeF, u, { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -12 }))) };
        C.dark.renderOrder = 1; C.mesh.renderOrder = 2; C.mesh.visible = C.dark.visible = false; this.root.add(C.dark, C.mesh); return C; });
      this.ground = new THREE.BufferGeometry(); this.ground.setIndex(groundIndex); for (const a of ['position', 'normal']) this.ground.setAttribute(a, new THREE.BufferAttribute(new Float32Array((HN * HN + EDGE.length) * 3), 3));
      this.root.add(mute(new THREE.Mesh(this.ground, raw(groundV, groundF, U))));
      const over = { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 };
      this.creekM = mute(new THREE.Mesh(new THREE.BufferGeometry(), raw(creekV, creekF, U, over))); this.pathM = mute(new THREE.Mesh(new THREE.BufferGeometry(), raw(creekV, pathF, U, over)));
      this.root.add(this.pathM, this.creekM); this.key = '';
    }
    async set(s) { // grow this square
      this.sq = s; this.ready = this.drawing = false; this.key = ''; const mine = this.job = {}, stale = () => this.job !== mine;
      for (const p of this.pools) for (const P of p) fill(P, []); for (const C of this.cards) spread(C, []); this.gone();
      const t0 = performance.now(), [p, big] = await Promise.all([pack(s), heights(s.E, s.N)]); if (stale()) return;
      const id = s.key ??= `${s.E}_${s.N}`; this.held = id; const [zones, fl, mu, hi] = await Promise.all([regions(p.get(id)), regions(p.get(id, 'f')), p.index[id].m && regions(p.get(id, 'm')), p.index[id].h && regions(p.get(id, 'h'))]), { c: creeks, t: paths = [], k: dir, o: old = [] } = p.index[id], flow = fl.d, strike = Float32Array.from(dir, v => v / 100); if (stale()) return;
      const h = this.H = new Float32Array(HN * HN), hx = this.hT.image.data, P = this.ground.attributes.position, N = this.ground.attributes.normal, v = new THREE.Vector3(), U = this.U; this.top = -1e9; let low = 1e9;
      for (let j = 0; j < HN; j++) for (let i = 0; i < HN; i++) {
        const o = j * HN + i, b = (j + HM) * HW + i + HM, y = h[o] = big[b], a = (big[b - 1] - big[b + 1]) / 20, c = (big[b - HW] - big[b + HW]) / 20;
        hx[o * 4] = y; hx[o * 4 + 1] = a; hx[o * 4 + 2] = c; P.setXYZ(o, i * 10, y, j * 10); v.set(a, 1, c).normalize(); N.setXYZ(o, v.x, v.y, v.z); this.top = Math.max(this.top, y); low = Math.min(low, y);
      }
      EDGE.forEach(([i, j], e) => { const o = j * HN + i, k = HN * HN + e; P.setXYZ(k, i * 10, h[o] - 4, j * 10); N.setXYZ(k, N.getX(o), N.getY(o), N.getZ(o)); });
      s.lo = low; s.hi = this.top; P.needsUpdate = N.needsUpdate = this.hT.needsUpdate = true; this.root.position.set(s.x, 0, s.z); this.root.updateMatrixWorld(true);
      U.uM.value.set((s.x + W / 2) / W, 1 - (s.z + H / 2) / H, SIZE / W, -SIZE / H); U.uOff.value.set(s.x, s.z); U.uOrg.value.set(s.E % 50000, 50000 - s.N % 50000);
      this.ribbon(this.creekM, creeks); this.ribbon(this.pathM, paths); this.settle(s); this.drawLines();
      this.chunks = new Array(NC * NC); this.hosts = []; this.asked = 0; const S = 10, jobs = [];
      for (let k = 0; k < S; k++) jobs.push(run({ key: s.key, zones, flow, strike, water: { reach: fl.soil, size: fl.rock, old }, mud: mu && { dw: mu.d, dl: mu.soil, old: hi && { pale: hi.d, dark: hi.soil, moved: hi.rock } }, E0: s.E, N0: s.N, creeks, paths, H: big, c0: k * NC / S, c1: (k + 1) * NC / S }, stale, w => this.hosts[k] = w).then(r => {
        if (stale() || !r) return; this.soilT.image.data.set(r.soil, r.a * FN * 4); this.wetT.image.data.set(r.wet, r.a * FN); this.stoneT.image.data.set(r.stone, r.a * FN * 4);
        for (const c of r.chunks) if (inside(s.x + (c.cx + .5) * CH, s.z + (c.cy + .5) * CH)) this.chunks[c.cy * NC + c.cx] = c;
      }));
      await Promise.all(jobs); if (stale()) return; this.chunks = this.chunks.filter(Boolean); this.soilT.needsUpdate = this.stoneT.needsUpdate = this.wetT.needsUpdate = true;
      const t1 = performance.now(); this.drawing = true; for (let k = 0; k < 64; k++) { if (stale()) return; this.piece(k); if (k % 4 === 3) await (document.hidden || window.ccLoading ? rest() : new Promise(requestAnimationFrame)); } if (stale()) return;
      U.uBake.value = this.bake.texture; this.key = ''; this.ready = true; this.t0 = performance.now(); s.slot = this; shadowKey = ''; dirty = true;
      log.grown.push([s.key, Math.round(t1 - t0), Math.round(performance.now() - t1)]);
    }
    gone() { if (this.held) { for (const w of new Set(this.hosts)) if (w) w.postMessage({ forget: this.held }); else forget(this.held); this.held = ''; } }
    drop() { this.gone(); this.job = null; if (this.sq && this.sq.slot === this) this.sq.slot = null; this.sq = null; this.ready = false; this.chunks = null; this.root.visible = false; dirty = true; }
    drawLines() { const c = this.lines, g = c.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height); overlay(g, this.sq.x, this.sq.z, SIZE, c.width); this.linesT.needsUpdate = true; }
    settle(s) { // the houses of this square
      for (const v of this.built || []) for (const m of [v.ground, v.houses, v.shade]) { m.removeFromParent(); m.geometry.dispose(); m.material.dispose(); }
      this.built = villagesOf(s.E, s.N, SIZE).map(v => buildVillage({ THREE, raw, mute, uniforms: this.U }, v, (x, y) => bilinear(this.H, x, y)));
      for (const v of this.built) { this.root.add(v.ground, v.houses); this.shade.add(v.shade); }
    }
    ribbon(mesh, list) { // creeks and footpaths: a strip laid on the ground, [x, y, half width] per point
      const v = [], a = [], index = [];
      for (const c of list) { let s = 0; for (let k = 0; k < c.length; k += 3) {
        const p = Math.max(0, k - 3), n = Math.min(c.length - 3, k + 3); let dx = c[n] - c[p], dy = c[n + 1] - c[p + 1]; const L = Math.hypot(dx, dy) || 1; dx /= L; dy /= L; if (k) s += Math.hypot(c[k] - c[k - 3], c[k + 1] - c[k - 2]);
        const w = c[k + 2], R = w * 1.5 + 1.6, b = v.length / 3;
        for (let q = -2; q <= 2; q++) { const x = c[k] - dy * R * q / 2, y = c[k + 1] + dx * R * q / 2; v.push(x, bilinear(this.H, x, y) + .02, y); a.push(R * q / 2, w, s); if (k && q < 2) { const e = b + q + 2; index.push(e - 5, e, e + 1, e - 5, e + 1, e - 4); } }
      } }
      mesh.geometry.dispose(); const G = mesh.geometry = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); G.setAttribute('aW', new THREE.Float32BufferAttribute(a, 3)); G.setIndex(index); mute(mesh); mesh.visible = index.length > 0;
    }
    piece(k) { // the grown square seen from above, drawn once in 64 pieces: the view from farther off
      const n = 8, S = SIZE / n, i = k % n, j = k / n | 0, x = (i + .5) * S, z = (j + .5) * S, w = TIER.bake / n, U = this.U, fade = ALL.uFade.value.clone(), gain = ALL.uGain.value.clone(), px = ALL.uPx.value; ALL.uPx.value = 0;
      const list = this.chunks.filter(c => Math.abs((c.cx + .5) * CH - x) < S / 2 + CH && Math.abs((c.cy + .5) * CH - z) < S / 2 + CH);
      for (const [t, p] of this.pools.entries()) p.forEach((P, l) => fill(P, l === 2 && (t < NTREE || TYPES[t].kind === 'stone') ? list : [])); spread(this.cards[0], list); spread(this.cards[1], []);
      const own = this.cards[0], cards = own.u.uCards.value.clone(), far = ALL.uFar.value.clone(); ALL.uFar.value.set(1e8, 1e9); own.u.uBaking.value = 1; Object.assign(own.mesh.material, { transparent: true, depthWrite: false, alphaToCoverage: false, blendDst: THREE.OneMinusSrcAlphaFactor });
      ALL.uFade.value.set(1e8, 1e9); ALL.uCurve.value = 0; ALL.uGain.value.set(1, 1, 1); ALL.uLive.value = 0; U.uBaking.value = 1; U.uSC.value.set(x, z, S / 2 + 12, 1); this.root.visible = true; render(shadowRT, this.shade, camera);
      oc.position.set(this.sq.x + x, this.top + 80, this.sq.z + z); oc.lookAt(this.sq.x + x, 0, this.sq.z + z); oc.updateMatrixWorld(); render(pieceRT, this.root, oc);
      this.bake.viewport.set(i * w, (n - 1 - j) * w, w, w); this.bake.texture.generateMipmaps = k === 63; render(this.bake, copy, oc, false);
      own.u.uCards.value.copy(cards); own.u.uBaking.value = 0; Object.assign(own.mesh.material, { transparent: false, depthWrite: true, alphaToCoverage: true, blendDst: THREE.ZeroFactor }); ALL.uFar.value.copy(far); this.root.visible = false; ALL.uFade.value.copy(fade); ALL.uGain.value.copy(gain); ALL.uLive.value = 1; ALL.uCurve.value = cc.curveK; ALL.uPx.value = px; U.uBaking.value = 0; shadowKey = '';
    }
    choose(R, K) { // which pieces of the square to draw as plants, and how finely
      const R0 = TIER.near / K, A = [], B = [], SL = [[], [], []], ask = [];
      const eye = this.U.uEye.value.copy(camera.position).sub(this.root.position); eye.y += window.ccDrop(camera.position.x, camera.position.z);
      const L = [[], [], []], TL = [[], [], [], []], sink = window.ccDrop(this.sq.x + SIZE / 2, this.sq.z + SIZE / 2); let s = '';
      for (const c of this.chunks) {
        const x = c.cx * CH, z = c.cy * CH, y = c.g ??= bilinear(this.H, x + 16, z + 16), d = Math.hypot(Math.max(x - eye.x, 0, eye.x - x - CH), Math.max(z - eye.z, 0, eye.z - z - CH), eye.y - y), near = d < R, tree = c.off[NTREE] > 0;
        if (!near && !tree) continue; const X = x + this.sq.x, Z = z + this.sq.z; box.min.set(X - 9, y - 24 - sink, Z - 9); box.max.set(X + CH + 9, y + 74 - sink, Z + CH + 9); if (!frustum.intersectsBox(box)) continue;
        const p = 1 / (d * K), l = p > TIER.cut[0] ? 0 : p > TIER.cut[1] ? 1 : 2, i = c.cy * NC + c.cx;
        if (near) { SL[l].push(c); const own = d < R0 && c.full; if (own) L[l].push(c.full); if (!own) A.push(c); else if (d + 46 > R0 * .72) B.push(c); s += i + '.' + l + (own ? 'n' : '') + ','; if (d < R0 * 1.15 && !c.full && !c.asked) ask.push([d, c]); } if (tree && p > .25) { const q = p > 34 ? 0 : p > 9 ? 1 : p > 2.4 ? 2 : 3; TL[q].push(c); s += 't' + i + q; }
      }
      if (s !== this.key) { this.key = s; this.pools.forEach((p, t) => p.forEach((P, l) => fill(P, t < NTREE ? TL[l] : TYPES[t].kind === 'stone' ? SL[l] : L[l]))); spread(this.cards[0], A); spread(this.cards[1], B); shadowKey = ''; }
      this.cards[0].u.uCards.value.set(-2, -1, R * .72, R); this.cards[1].u.uCards.value.set(R0 * .66, R0 * .92, R * .72, R);
      ask.sort((a, b) => a[0] - b[0]); for (const [, c] of ask) { if (this.asked >= 24) break; this.asked++; c.asked = true; const mine = this.job, k = Math.floor(c.cy / (NC / 10)); run({ near: { key: this.sq.key, c0: k * NC / 10, cx: c.cx, cy: c.cy } }, () => this.job !== mine, null, this.hosts[k]).then(f => { if (this.job !== mine) return; this.asked--; c.full = f || c.full; dirty = true; }); }
    }
  }

  // ---- background workers
  const idle = [], queue = []; let workers = 0;
  function hire() { for (let i = phone ? 2 : Math.min(4, Math.max(2, (navigator.hardwareConcurrency || 4) - 2)); i > 0; i--) try {
    const w = new Worker(new URL('./grown/grow.js', import.meta.url), { type: 'module' }); workers++; idle.push(w);
    w.onmessage = e => { const j = w.job; w.job = null; idle.push(w); j.yes(e.data); pump(); };
    w.onerror = () => { workers--; const k = idle.indexOf(w); if (k >= 0) idle.splice(k, 1); if (w.job) queue.unshift(w.job); w.job = null; for (const j of queue) if (j.host === w) j.stale = () => true; w.terminate(); pump(); };
  } catch (e) { /* grown on the page itself instead */ } }
  function pump() { while (queue.length && (idle.length || !workers)) { const n = queue.findIndex(j => j.stale() || !j.host || idle.includes(j.host)); if (n < 0) return; const j = queue.splice(n, 1)[0]; if (j.stale()) { j.yes(null); continue; } if (workers) { const w = j.host || idle[0]; idle.splice(idle.indexOf(w), 1); w.job = j; if (j.took) j.took(w); w.postMessage(j.d); } else { rest().then(() => { j.yes(j.d.near ? nearby(j.d.near) : strip(j.d)); pump(); }); return; } } }
  // took: hears which worker does the job. host: the one worker that can do it (it kept that ground)
  const run = (d, stale, took, host) => new Promise(yes => { queue[d.near ? 'unshift' : 'push']({ d, stale, yes, took, host }); pump(); });
  hire();

  // ---- what this view needs
  const slots = [], frustum = new THREE.Frustum(), M = new THREE.Matrix4(), box = new THREE.Box3();
  let shadowKey = '', dirty = true, last = -1e9, shown = false;
  for (let k = 0; k < TIER.slots; k++) slots.push(new Slot());
  { // the pictures are taken on level ground with the models of the first slot
    const S = slots[0], U = S.U, eye = U.uEye.value.clone(); stage = { show(t, a) { const P = S.pools[t][1]; fill(P, []); const c = { a, off: new Uint32Array(TYPES.length + 1).fill(0) }; for (let i = t + 1; i < c.off.length; i++) c.off[i] = a.length / 4; fill(P, [c]); return { mesh: P.mesh, uEye: U.uEye, uPx: ALL.uPx, done: () => { fill(P, []); S.root.add(P.mesh); } }; } };
    const keep = { px: ALL.uPx.value, curve: ALL.uCurve.value }; for (const [k, j] of pictures.jobs.entries()) { ALL.uCurve.value = 0; ALL.uLive.value = 0; U.uNew.value = 1; U.uBaking.value = 0; pictures.draw(j); ALL.uLive.value = 1; ALL.uCurve.value = keep.curve; ALL.uPx.value = keep.px; if (k % 24 === 23) await rest(); }
    U.uBaking.value = 1; U.uEye.value.copy(eye); pictures.done(); }
  const waiting = () => slots.some(q => q.sq && !q.ready), growing = () => slots.some(q => q.sq && !q.ready && !q.drawing); // the next square starts while the last one is drawn
  const away = (s, p, y) => Math.hypot(Math.max(s.x - p.x, 0, p.x - s.x - SIZE), Math.max(s.z - p.z, 0, p.z - s.z - SIZE), Math.max(0, y - s.hi + s.drop));
  function want(K, now) {
    const cp = camera.position, t = controls.target, near = [];
    for (const s of squares) { const d = away(s, cp, cp.y); if (d * K > 2.6) continue; s.box.min.set(s.x, s.lo - s.drop - 30, s.z); s.box.max.set(s.x + SIZE, s.hi - s.drop + 60, s.z + SIZE); if (!frustum.intersectsBox(s.box)) continue; s.w = away(s, t, -1e9) + .25 * away(s, cp, -1e9) - (s.slot ? 150 : 0); near.push(s); }
    near.sort((a, b) => a.w - b.w); near.length = Math.min(near.length, TIER.slots); // the ground looked at first
    for (const q of slots) if (q.sq && !q.ready && !near.includes(q.sq)) q.drop();
    if (growing()) return; const s = near.find(s => !(s.wait > now) && !slots.some(q => q.sq === s)); if (!s) return;
    const q = slots.find(q => !q.sq) || slots.filter(q => !near.includes(q.sq)).sort((a, b) => away(b.sq, cp, cp.y) - away(a.sq, cp, cp.y))[0]; if (!q) return;
    if (q.sq) q.drop(); q.set(s).catch(e => { console.error(e); if (q.sq === s) q.drop(); s.wait = now + 5000; });
  }
  // the map's light now against its light at rest (the History rewind passes through nights)
  const glow = () => { const { hemi, sun, fill } = cc.lights, f = (l, k) => [l.color.r, l.color.g, l.color.b].map(v => v * l.intensity * k), a = f(hemi, .9), b = f(sun, Math.max(0, sun.position.y / sun.position.length())), c = f(fill, .23); return a.map((v, i) => v + b[i] + c[i]); };
  const atRest = glow();

  // called for every frame of the map, before it is drawn. True when the picture changes
  function update() {
    const active = on(); if (!active) { if (shown) { for (const q of slots) q.root.visible = false; shown = false; for (const v of cells) v.z = 0; } return false; }
    const now = performance.now(), K = 2 * Math.tan(camera.fov * Math.PI / 360) / renderer.domElement.clientHeight;
    camera.updateMatrixWorld(); frustum.setFromProjectionMatrix(M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    if (now - last > 180) { last = now; want(K, now); }
    const R = TIER.px / K, t = controls.target; ALL.uPx.value = K / renderer.getPixelRatio(); ALL.uFade.value.set(TIER.near / K * .72, TIER.near / K); ALL.uFar.value.set(R * .72, R); let any = false, moved = dirty; dirty = false; shown = true;
    slots.forEach((q, k) => { const u = q.U.uNew; q.root.visible = q.ready; cells[k].set(q.sq?.x || 0, q.sq?.z || 0, q.ready ? 1 : 0); if (!q.ready) return; any = true; u.value = Math.min(1, (now - q.t0) / 500); if (u.value < 1) moved = true; q.choose(R, K); });
    if (!any) return moved;
    const g = glow(); ALL.uGain.value.set(...g.map((v, i) => Math.pow(v / atRest[i], 1 / 2.2)));
    const d = camera.position.distanceTo(t); let half = Math.min(R * .55, Math.max(8, d) * .62 * Math.max(1, camera.aspect) * .8 + 6); if (camera.aspect > 1) half = Math.min(half, R * .5);
    const st = 2 * half / TIER.shadow * 8, cx = Math.round(t.x / st) * st, cz = Math.round(t.z / st) * st, key = [cx, cz, Math.round(half * 20)].join();
    if (key !== shadowKey) { shadowKey = key; render(shadowRT, null); for (const q of slots) if (q.ready) { q.U.uSC.value.set(cx - q.sq.x, cz - q.sq.z, half, 1); render(shadowRT, q.shade, camera, false); } }
    return moved;
  }
  const api = { update, busy: () => waiting() || slots.some(q => q.ready && performance.now() - q.t0 < 700), log, slots, redraw: () => { for (const q of slots) if (q.sq && q.H) q.drawLines(); dirty = true; },
    // is the ground at this spot grown? (closer views are allowed there)
    at: (x, z) => slots.some(q => q.ready && x >= q.sq.x && z >= q.sq.z && x < q.sq.x + SIZE && z < q.sq.z + SIZE),
    clear: () => { for (const q of slots) q.drop(); } };
  api.pictures = pictures; api.tier = TIER; window.ccGrown = api; return api;
}
