// Close up, the ground before the first map is drawn finer than its pictures (1.25 m a dot). Each near tile is drawn once by the
// graphics chip, at .62, .31 or .16 m a dot, from what the map already holds:
//   trees    the same trees as in the picture, each from its place, size and kind (hist/t_8_*.bin) and a sheet of crown shapes (hist/crowns.webp)
//   brush    leaf clusters wherever the picture is leafy; between them the soil beside them
//   ground   tufts and grain, as strong per size as measured on open hills in the 2026 photo
// Colors come only from the picture. Shape, sun and shade decide how light a spot is against its own surroundings (about 2 m), so
// a tile keeps the average color of the picture it replaces.
const KIND = 10, SHAPES = 10, REACH = 40; // REACH: meters drawn past the tile's edge, for the shadows of trees outside it
const CELLS = [15, 9.5, 6, 3.7, 2.2], LEAST = [6.6, 4.3, 2.7, 1.55, .8], MOST = [10, 6.6, 4.3, 2.7, 1.55], TALL = [2.9, 2.5, 1.9, 1.05, 1.3, .95, .62, .8, 2.3, .5];
const hash = (i, j, s) => { let v = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(s, 1442695041)) >>> 0; v = Math.imul(v ^ (v >>> 13), 1274126177) >>> 0; v = Math.imul(v ^ (v >>> 15), 2246822519) >>> 0; return ((v ^ (v >>> 16)) & 0xffffff) / 16777216; };

// Trees of one 2,560 m sheet. The generator draws every tree from its cell in grids tied to the ground, so the file only says
// which cells of the larger grids hold one, its kind and how its size differs from its draw; place, size, shape and turn come from the same draws here. Meters, east and north.
export function readTrees(buf, west, north, side = 2560) {
  const d = new DataView(buf), seed = d.getInt32(0, true), grids = d.getInt32(4, true); let o = 8; const out = [];
  for (let k = 0; k < grids; k++) { const s = CELLS[k], i0 = Math.floor(west / s), j0 = Math.floor((north - side) / s), ni = d.getUint16(o, true), nj = d.getUint16(o + 2, true), kinds = new Uint8Array(buf, o + 4, ni * nj), rad = new Uint8Array(buf, o + 4 + ni * nj, ni * nj), sd = seed + k * 131; o += 4 + 2 * ni * nj;
    for (let a = 0; a < ni; a++) for (let b = 0; b < nj; b++) { const q = a * nj + b; if (!kinds[q]) continue; const i = i0 + a, j = j0 + b;
      out.push((i + hash(i, j, sd + 1)) * s, (j + hash(i, j, sd + 2)) * s, (LEAST[k] + (MOST[k] - LEAST[k]) * hash(i, j, sd + 5) ** 1.4) * 1.08 ** (rad[q] - 64), kinds[q] - 1, hash(i, j, sd + 12), hash(i, j, sd + 13)); } }
  return Float32Array.from(out.map((v, i) => i % 6 === 0 ? v - west : i % 6 === 1 ? v - north : v)); // from the sheet's corner, to keep the numbers small
}

const NOISE = `
  uint h3(ivec2 c, int s) { uint v = uint(c.x) * 374761393u + uint(c.y) * 668265263u + uint(s) * 1442695041u; v = (v ^ (v >> 13)) * 1274126177u; v = (v ^ (v >> 15)) * 2246822519u; return v ^ (v >> 16); }
  float h1(ivec2 c, int s) { return float(h3(c, s) & 0xffffffu) / 16777216.0; }
  float noise(vec2 p, int s) { vec2 f = fract(p); ivec2 i = ivec2(floor(p)); f = f * f * (3.0 - 2.0 * f); return mix(mix(h1(i, s), h1(i + ivec2(1, 0), s), f.x), mix(h1(i + ivec2(0, 1), s), h1(i + ivec2(1, 1), s), f.x), f.y) * 2.0 - 1.0; }
  // heaps of leaves in three sizes: 0 in the gaps between them, 1 on top
  float spray(vec2 w, float s, int k) { vec2 g = w / s + .35 * vec2(noise(w / s * 1.7, k + 5), noise(w / s * 1.7, k + 6)); ivec2 c0 = ivec2(floor(g)); float m = 0.; for (int j = -1; j < 2; j++) for (int i = -1; i < 2; i++) { ivec2 c = c0 + ivec2(i, j); vec2 d = g - vec2(c) - .5 - .8 * (vec2(h1(c, k), h1(c, k + 1)) - .5); m = max(m, (1. - dot(d, d) * (1.5 + 1.4 * h1(c, k + 2))) * (.55 + .45 * h1(c, k + 3))); } return max(m, 0.); }
  // how leafy a color is: leaves send back more green than red, every soil, rock and dry grass the other way round
  float leafy(vec3 c) { return smoothstep(-.02, .16, (c.g - c.r) / max(c.g, .002)); }`;

export function createClose({ THREE, renderer, crowns }) {
  const N = 256, cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.PlaneGeometry(2, 2);
  const raw = (vertexShader, fragmentShader, uniforms, more) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader, fragmentShader: 'precision highp float; precision highp int; precision highp sampler2D;\n' + fragmentShader, uniforms, depthTest: false, depthWrite: false, ...more });
  const FULL = 'in vec3 position; out vec2 uv; void main() { uv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }';
  const u = { base: { value: null }, plants: { value: null }, light: { value: null }, crowns: { value: crowns }, origin: { value: new THREE.Vector2() }, span: { value: 1 }, dot_: { value: 1 }, side: { value: 1 }, reach: { value: REACH }, slope: { value: new THREE.Vector2() } };
  // 1. what stands on the ground: height in m, kind of cover (1 crown, .5 brush), a draw of its own, height within the plant
  const treeMat = raw(`in vec3 position; in vec4 tree; in vec2 pick; uniform float span; out vec2 q, at; flat out vec2 cell; flat out float size; flat out float tall, own;
    const float WIDE[10] = float[10](1.3563, 1.0935, 1.2561, 1.5758, 1.3461, 1.355, 1.5985, 1.2483, 2.5512, 1.8383); const float T[10] = float[10](${TALL.map(v => v.toFixed(3)).join()});
    void main() { int k = int(tree.w + .5); float R = 1.15 * tree.z * WIDE[k], t = 6.2832 * fract(pick.y * 997.), f = pick.x < .5 ? 1. : -1.; tall = 2. * tree.z * T[k] * (.85 + .3 * pick.x); own = pick.x; size = R; cell = vec2(floor(pick.y * 9.999), float(k));
      vec2 p = position.xy; at = tree.xy + p * R; vec2 w = vec2(p.x, -p.y); q = vec2(w.x * cos(t) * f + w.y * sin(t), w.y * cos(t) - w.x * sin(t) * f) * .5 + .5; // turned and mirrored as in the picture
      gl_Position = vec4((tree.xy + p * R) / span * 2. - 1., 0., 1.); }`,
    `uniform sampler2D crowns; uniform float span; uniform vec2 origin; in vec2 q, at; flat in float size; flat in vec2 cell; flat in float tall, own; out vec4 o; ${NOISE}
    void main() { if (min(q.x, q.y) < .006 || max(q.x, q.y) > .994) discard; vec2 w = origin + at, e = .5 * (.3 * vec2(noise(w / .7, 3), noise(w / .7, 4)) + .16 * vec2(noise(w / .3, 7), noise(w / .3, 8))) / size; float z = texture(crowns, (cell + clamp(q + e, .006, .994)) / ${KIND}.).r; if (z < .12) discard;
      float h = z * tall; o = vec4(h, 1., own, z); gl_FragDepth = 1. - h / 90.; }`, { crowns: u.crowns, span: u.span, origin: u.origin }, { depthTest: true, depthWrite: true });
  const brushMat = raw(FULL, `uniform sampler2D base; uniform vec2 origin; uniform float span, dot_; in vec2 uv; out vec4 o; ${NOISE}
    vec4 pic(vec2 q) { return texture(base, vec2(q.x, 1. - q.y)); }
    void main() { vec2 p = uv * span, w = origin + p; float best = 0., own = 0., rel = 0.;
      // two sizes of plant, each a rounded heap of leaves standing where the picture is leafy at its own spot
      for (int l = 0; l < 2; l++) { float s = l == 0 ? 1.7 : .85; ivec2 c0 = ivec2(floor(w / s));
        for (int j = -1; j < 2; j++) for (int i = -1; i < 2; i++) { ivec2 c = c0 + ivec2(i, j); vec2 m = (vec2(c) + .5 + .8 * (vec2(h1(c, 11 + l), h1(c, 13 + l)) - .5)) * s; vec4 at = pic((m - origin) / span); float leaf = at.a < .9 ? 0. : leafy(at.rgb), r1 = h1(c, 17 + l); // nothing grows on open water
          if (leaf < .3 + .45 * r1) continue; vec2 d = w - m; float a = atan(d.y, d.x), R = s * (.5 + .34 * h1(c, 19 + l)) * (1. + .16 * sin(a * 3. + 6.3 * r1) + .1 * sin(a * 7. + 17. * r1)), e = length(d) / R; if (e >= 1.) continue;
          float h = s * (.45 + .5 * r1) * sqrt(1. - e * e); if (h > best) { best = h; own = h1(c, 23 + l); rel = 1. - e; } } }
      if (best < .05) discard; o = vec4(best, .5, own, rel); gl_FragDepth = 1. - best / 90.; }`, { base: u.base, origin: u.origin, span: u.span, dot_: u.dot_ }, { depthTest: true, depthWrite: true });
  // 2. how light each spot is: sun through and past the plants, open sky, the turn of the leaves. Leaves and ground are kept apart (light, share, light, share), so their averages stay apart too
  const lightMat = raw(FULL, `uniform sampler2D plants; uniform vec2 origin, slope; uniform float span, dot_; in vec2 uv; out vec4 o; ${NOISE}
    const vec3 SUN = vec3(-.7070, -.4349, .5577); // toward the sun: east, north, up; as in tiles.js
    float fine(vec2 w) { return spray(w, 1.05, 31) * .5 + spray(w, .5, 41) * .3 + (dot_ < .2 ? spray(w, .27, 47) * .2 : .1); }
    float top(vec2 q, vec2 w) { vec4 t = texture(plants, q); return t.r + (t.r > .05 ? .75 * fine(w) * min(1., t.r) : 0.); }
    void main() { vec4 t = texture(plants, uv); vec2 w = origin + uv * span, e = vec2(dot_ / span, 0.); float leaf = step(.05, t.r); vec2 dir = normalize(SUN.xy); float climb = max(SUN.z / length(SUN.xy) - dot(slope, dir), .1); // the ground rises toward the sun or falls away from it, and shadows shorten or stretch with it
      float f = fine(w), h = leaf > 0. ? t.r + .75 * f * min(1., t.r) : 0., path = 0., s = max(dot_ * 1.5, .3), far = s * (.6 + .4 * h1(ivec2(gl_FragCoord.xy), 5));
      for (int i = 0; i < 64; i++) { float z = h + far * climb; vec4 q = textureLod(plants, uv + dir * far / span, 0.); if (q.r > z && z > .22 * q.r * step(.75, q.g)) path += min(1., (q.r - z) * 2.) * s * (q.g > .75 ? 1. : 4.); far += s; s = min(s * 1.05, .9); if (path > 14. || z > 40.) break; }
      float sun = exp(-.33 * path), lam = 1., open = 1.; float around = textureLod(plants, uv, log2(3.2 / dot_)).r;
      if (leaf > 0.) { float hx = top(uv + e, w + vec2(dot_, 0.)), hy = top(uv + e.yx, w + vec2(0., dot_)); hx = hx < .05 ? 0. : hx - h; hy = hy < .05 ? 0. : hy - h; vec2 g = vec2(hx, hy) / dot_; g *= .5 / max(1., length(g) / 2.2); lam = max(dot(normalize(vec3(-g, 1.)), SUN), 0.) / SUN.z; open = clamp(.62 + .13 * (h - around), .2, 1.15); }
      else open = clamp(1. - .12 * around, .3, 1.);
      float v = .835 * sun * mix(1., .25 + .75 * lam, leaf) + .165 * open;
      if (leaf > 0.) v *= (.84 + .32 * t.b) * (.3 + 1.25 * smoothstep(.1, .75, f)); // little light gets down between the leaves
      else { float g = 0., a = 1.; for (int k = 0; k < 4; k++) { float c = .24 * exp2(float(k)); if (c > dot_ * 1.5) g += noise(w / c, 51 + k); } v *= exp(.085 * g + .05 * (h1(ivec2(floor(w / dot_)), 61) * 2. - 1.)); // grain, the same strength at each size
        // tufts of bunchgrass, stems and small stones: each a lit side, a dark side and a little shade behind it; thick in some spots, thin in others
        float thick = .5 + .4 * noise(w / 3.1, 81) + .22 * noise(w / .9, 82), m = 1.; for (int l = 0; l < 2; l++) { float s = l == 0 ? 1.05 : .55; if (s < dot_ * 2.) continue; ivec2 c0 = ivec2(floor(w / s)); for (int j = -1; j < 2; j++) for (int i = -1; i < 2; i++) { ivec2 c = c0 + ivec2(i, j); if (h1(c, 74 + l) > thick) continue; vec2 d = w / s - vec2(c) - .5 - .8 * (vec2(h1(c, 71 + l), h1(c, 77 + l)) - .5); float R = .2 + .32 * h1(c, 73 + l), a = atan(d.y, d.x), q = length(d) / R * (1. + .22 * sin(5. * a + 40. * h1(c, 79))); vec2 b = d + dir * R * .9;
          if (q < 1.) m *= 1. + .62 * (1. - q * q) * (.3 + dot(d / R, dir)) * (.5 + h1(c, 85)); else m *= 1. - .34 * smoothstep(1.1, .3, length(b) / R); } } v *= m; }
      o = vec4(v * leaf, leaf, v * (1. - leaf), 1. - leaf); }`, { slope: u.slope, plants: u.plants, origin: u.origin, span: u.span, dot_: u.dot_ });
  // 3. the picture's own color of leaves or of soil near the spot, times how light the spot is against the 2 m around it
  const drawMat = raw(FULL, `uniform sampler2D base, light, plants; uniform vec2 origin; uniform float span, dot_, side, reach; in vec2 uv; out vec4 o; ${NOISE}
    vec4 pic(vec2 q) { return texture(base, vec2(q.x, 1. - q.y)); }
    void main() { vec2 p = (gl_FragCoord.xy - .5) / ${N - 1}. * side, q = (p + reach) / span; vec4 b = pic(q), t = textureLod(light, q, 0.), wide = textureLod(light, q, log2(2.2 / dot_)); float leaf = step(.5, t.g); vec4 m = leaf > .5 ? wide : textureLod(light, q, log2(1.6 / dot_));
      vec4 c = vec4(0.); // leaves take the color of leafy dots, soil that of soil dots, the nearest counting most
      for (int i = 0; i < 26; i++) { float r = i == 0 ? 0. : .55 * sqrt(float(i)) * (i > 12 ? 1.7 : 1.), a = 2.39996 * float(i); vec3 k = pic(q + r * vec2(cos(a), sin(a)) / span).rgb; float l = leafy(k); c += vec4(k, 1.) * (mix(1. - l, l, leaf) + .0006) * exp(-r * r / 3.5); }
      vec3 col = c.rgb / c.a; float mean = leaf > .5 ? m.r / max(m.g, .02) : m.b / max(m.a, .02), own = leaf > .5 ? t.r : t.b;
      col *= leaf > .5 ? clamp(own / max(mean, .02), .3, 2.6) : clamp(own / max(mean, .02), .62, 1.35); // the picture already holds the plants' shade on the ground, so there this only sharpens its edges
      float wet = clamp((1. - b.a) * 2.2, 0., 1.); o = vec4(mix(col, b.rgb, wet * (1. - leaf)), b.a); }`, { ...u });
  const scene = new THREE.Scene(), full = new THREE.Mesh(quad, brushMat); full.frustumCulled = false;
  const geo = new THREE.InstancedBufferGeometry(); geo.setAttribute('position', quad.attributes.position); geo.setIndex(quad.index);
  let room = 0, inst = null; const need = n => { if (n <= room) return; room = Math.max(1024, n * 1.5 | 0); inst = new THREE.InstancedInterleavedBuffer(new Float32Array(6 * room), 6); inst.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('tree', new THREE.InterleavedBufferAttribute(inst, 4, 0)); geo.setAttribute('pick', new THREE.InterleavedBufferAttribute(inst, 2, 4)); };
  const trees = new THREE.Mesh(geo, treeMat); trees.frustumCulled = false; scene.add(full, trees); trees.renderOrder = 1;
  const work = new Map(); // working pictures, one pair per size, shared by all tiles
  const pair = n => { if (!work.has(n)) { const mk = depthBuffer => new THREE.WebGLRenderTarget(n, n, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, depthBuffer }); work.set(n, [mk(true), mk(false)]); } return work.get(n); };
  // patch: the picture around the tile, 1.25 m a dot, top row first, from REACH past its west and north edges; slope: rise of the ground per meter east and north; lists: trees of the sheets it touches
  const tile = ({ west, north, side, patch, size, lists, slope = [0, 0] }) => {
    const span = side + 2 * REACH, d = side / N, n = Math.round(span / d), [P, L] = pair(n), out = new THREE.WebGLRenderTarget(N, N, { depthBuffer: false, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, colorSpace: THREE.SRGBColorSpace, anisotropy: 8 });
    const W = west - REACH, S = north - side - REACH; let k = 0, all = 0; for (const l of lists) all += l.trees.length / 6; need(Math.max(all, 1));
    for (const { trees: T, west: tw, north: tn } of lists) { const dx = tw - W, dy = tn - S; for (let i = 0; i < T.length; i += 6) { const x = T[i] + dx, y = T[i + 1] + dy, r = 1.4 * T[i + 2]; if (x < -r || y < -r || x > span + r || y > span + r) continue; const a = inst.array; a[k] = x; a[k + 1] = y; a[k + 2] = T[i + 2]; a[k + 3] = T[i + 3]; a[k + 4] = T[i + 4]; a[k + 5] = T[i + 5]; k += 6; } }
    inst.clearUpdateRanges(); inst.addUpdateRange(0, k); inst.needsUpdate = true; geo.instanceCount = k / 6;
    const base = new THREE.DataTexture(patch, size, size, THREE.RGBAFormat); base.colorSpace = THREE.SRGBColorSpace; base.minFilter = base.magFilter = THREE.LinearFilter; base.needsUpdate = true;
    u.base.value = base; u.origin.value.set(W - 549000, S - 4136000); u.slope.value.fromArray(slope); u.span.value = span; u.dot_.value = d; u.side.value = side; u.plants.value = P.texture; u.light.value = L.texture;
    const was = renderer.getRenderTarget(), auto = renderer.autoClear, color = new THREE.Color(), alpha = renderer.getClearAlpha(); renderer.getClearColor(color); renderer.setClearColor(0, 0); renderer.autoClear = true;
    full.material = brushMat; trees.visible = k > 0; renderer.setRenderTarget(P); renderer.render(scene, cam);
    const rim = Math.max(0, Math.floor((REACH - 7) / d)); L.scissorTest = true; L.scissor.set(rim, rim, n - 2 * rim, n - 2 * rim); // only the tile and what its averages reach
    trees.visible = false; full.material = lightMat; renderer.setRenderTarget(L); renderer.render(scene, cam);
    full.material = drawMat; renderer.setRenderTarget(out); renderer.render(scene, cam);
    renderer.setRenderTarget(was); renderer.autoClear = auto; renderer.setClearColor(color, alpha); base.dispose();
    const tex = out.texture; tex.dispose = () => out.dispose(); return tex; };
  return { tile, reach: REACH };
}
