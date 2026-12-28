// Close up, the ground before the first map is drawn finer than its pictures (1.25 m a dot). Each near tile is drawn once by the
// graphics chip, at .62, .31 or .16 m a dot, from what the map already holds:
//   trees    the same trees as in the picture, each from its place, size and kind (hist/t_8_*.bin) and a sheet of crown shapes (hist/crowns.webp)
//   brush    leaf clusters wherever the picture is leafy; between them the soil beside them
//   reeds    leaning stems in clumps, where the sheet's file says marsh
//   ground   bunchgrass, bare crust and stones on soil; broken blocks on bare rock; rounded stones on gravel
// Colors come only from the picture. Shape, sun and shade decide how light a spot is against its own surroundings (about 2 m), so
// a tile keeps the average color of the picture it replaces.
const KIND = 10, SHAPES = 10, REACH = 40; // REACH: meters drawn past the tile's edge, for the shadows of trees outside it
const CELLS = [15, 9.5, 6, 3.7, 2.2], LEAST = [6.6, 4.3, 2.7, 1.55, .8], MOST = [10, 6.6, 4.3, 2.7, 1.55], TALL = [2.9, 2.5, 1.9, 1.05, 1.3, .95, .62, .8, 2.3, .5];
const hash = (i, j, s) => { let v = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(s, 1442695041)) >>> 0; v = Math.imul(v ^ (v >>> 13), 1274126177) >>> 0; v = Math.imul(v ^ (v >>> 15), 2246822519) >>> 0; return ((v ^ (v >>> 16)) & 0xffffff) / 16777216; };

// Trees of one 2,560 m sheet. The generator draws every tree from its cell in grids tied to the ground, so the file only says
// which cells of the larger grids hold one, its kind and how its size differs from its draw; place, size, shape and turn come from the same draws here. Meters, east and north.
export function readCloseSheet(buf, west, north, side = 2560) {
  const d = new DataView(buf), seed = d.getInt32(0, true), grids = d.getInt32(4, true); let o = 8; const out = [];
  for (let k = 0; k < grids; k++) { const s = CELLS[k], i0 = Math.floor(west / s), j0 = Math.floor((north - side) / s), ni = d.getUint16(o, true), nj = d.getUint16(o + 2, true), kinds = new Uint8Array(buf, o + 4, ni * nj), rad = new Uint8Array(buf, o + 4 + ni * nj, ni * nj), sd = seed + k * 131; o += 4 + 2 * ni * nj;
    for (let a = 0; a < ni; a++) for (let b = 0; b < nj; b++) { const q = a * nj + b; if (!kinds[q]) continue; const i = i0 + a, j = j0 + b;
      out.push((i + hash(i, j, sd + 1)) * s, (j + hash(i, j, sd + 2)) * s, (LEAST[k] + (MOST[k] - LEAST[k]) * hash(i, j, sd + 5) ** 1.4) * 1.08 ** (rad[q] - 64), kinds[q] - 1, hash(i, j, sd + 12), hash(i, j, sd + 13)); } }
  const trees = Float32Array.from(out.map((v, i) => i % 6 === 0 ? v - west : i % 6 === 1 ? v - north : v)); // from the sheet's corner, to keep the numbers small
  const n = o < buf.byteLength ? d.getUint16(o, true) : 0; // then the kind of ground on a 2.5 m grid, top row first: 1 reeds, 2 bare rock, 3 gravel, 0 anything else
  return { west, north, trees, n, kinds: n ? new Uint8Array(buf, o + 2, n * n) : null };
}

const NOISE = `
  uint h3(ivec2 c, int s) { uint v = uint(c.x) * 374761393u + uint(c.y) * 668265263u + uint(s) * 1442695041u; v = (v ^ (v >> 13)) * 1274126177u; v = (v ^ (v >> 15)) * 2246822519u; return v ^ (v >> 16); }
  float h1(ivec2 c, int s) { return float(h3(c, s) & 0xffffffu) / 16777216.0; }
  float noise(vec2 p, int s) { vec2 f = fract(p); ivec2 i = ivec2(floor(p)); f = f * f * (3.0 - 2.0 * f); return mix(mix(h1(i, s), h1(i + ivec2(1, 0), s), f.x), mix(h1(i + ivec2(0, 1), s), h1(i + ivec2(1, 1), s), f.x), f.y) * 2.0 - 1.0; }
  // heaps of leaves in three sizes: 0 in the gaps between them, 1 on top
  float spray(vec2 w, float s, int k) { vec2 g = w / s + .35 * vec2(noise(w / s * 1.7, k + 5), noise(w / s * 1.7, k + 6)); ivec2 c0 = ivec2(floor(g)); float m = 0.; for (int j = -1; j < 2; j++) for (int i = -1; i < 2; i++) { ivec2 c = c0 + ivec2(i, j); vec2 d = g - vec2(c) - .5 - .8 * (vec2(h1(c, k), h1(c, k + 1)) - .5); m = max(m, (1. - dot(d, d) * (1.5 + 1.4 * h1(c, k + 2))) * (.55 + .45 * h1(c, k + 3))); } return max(m, 0.); }
  vec2 rnd(ivec2 c, int s) { return vec2(h1(c, s), h1(c, s + 1)); }
  // rounded or broken pieces in cells of size s: x how far inside a piece (0 at its rim), yz the way to its middle, w a draw of its own
  vec4 pieces(vec2 w, float s, float share, float jag, int k) { ivec2 c0 = ivec2(floor(w / s)); vec4 o = vec4(0.); for (int j = -1; j < 2; j++) for (int i = -1; i < 2; i++) { ivec2 c = c0 + ivec2(i, j); float own = h1(c, k + 4); if (h1(c, k + 3) > share) continue; vec2 d = w / s - vec2(c) - .5 - .7 * (rnd(c, k) - .5); float a = atan(d.y, d.x), R = (.2 + .34 * own * own) * (1. + jag * sin(3. * a + 40. * own) + .6 * jag * sin(7. * a + 90. * own)), q = 1. - length(d) / R; if (q > o.x) o = vec4(q, d / R, fract(own * 57.)); } return o; }
  // blocks between cracks: xy a draw per block (its tilt), z how near the crack (0 on it)
  vec3 blocks(vec2 w, float s, int k) { vec2 g = w / s; ivec2 c0 = ivec2(floor(g)); float a = 9., b = 9.; ivec2 m = c0; for (int j = -1; j < 2; j++) for (int i = -1; i < 2; i++) { ivec2 c = c0 + ivec2(i, j); vec2 d = g - vec2(c) - .5 - .9 * (rnd(c, k) - .5); float q = dot(d, d); if (q < a) { b = a; a = q; m = c; } else b = min(b, q); } return vec3(rnd(m, k + 5) - .5, sqrt(b) - sqrt(a)); }
  // height of rough rock and of bunchgrass, m
  float rough(vec2 w, float dot_) { vec2 q = w + .9 * vec2(noise(w / 2.6, 97), noise(w / 2.6, 98)); float h = 0.; for (int k = 0; k < 5; k++) { float c = 4.8 * exp2(-float(k)); if (c < dot_ * 1.6) break; float a = 1.1 + 2.4 * float(k), x = cos(a), y = sin(a); h += c * .13 * (1. - 2. * abs(noise(q * mat2(x, y, -y, x) / c, 111 + k))); } return h; }
  float tuft(vec2 w, float thick, float dot_) { vec2 q = w + .3 * vec2(noise(w / .8, 74), noise(w / .8, 75)); float n = .8 * noise(q * mat2(.8, .6, -.6, .8) / .7, 71) + .75 * noise(q * mat2(.28, .96, -.96, .28) / .36, 72) + (dot_ < .2 ? .7 * noise(w * mat2(.6, -.8, .8, .6) / .19, 73) : 0.); return smoothstep(1.05 - 1.5 * thick, 1.75 - 1.5 * thick, n); }
  // bare and near-bare ground: x how light it is from its small shapes, y share of dry grass, z share of loose stone
  vec3 ground(vec2 w, int kind, float rocky, float dot_, vec3 SUN) { vec2 dir = normalize(SUN.xy); float v = 0.; for (int k = 0; k < 4; k++) { float c = .24 * exp2(float(k)); if (c > dot_ * 1.5) v += noise(w / c, 51 + k); } v = exp(.06 * v + .05 * (h1(ivec2(floor(w / dot_)), 61) * 2. - 1.));
    if (kind == 2) { vec2 e = dir * max(dot_, .2); float up = rough(w + e, dot_) - rough(w, dot_), crack = 1.; vec2 q = w + .7 * vec2(noise(w / 1.9, 91), noise(w / 1.9, 92)); vec2 t = vec2(0.); // rises toward the sun lie dark, drops lie light
      for (int l = 0; l < 3; l++) { float s = l == 0 ? 3.4 : l == 1 ? 1.25 : .5; if (s < dot_ * 3.) break; vec3 b = blocks(q * vec2(1., 1.2), s, 95 + 10 * l); t += b.xy * (l == 0 ? .9 : .7); crack *= 1. - .34 * smoothstep(.04 + dot_ / s * .6, 0., b.z) * smoothstep(-.2, .5, noise(w / 2.1, 88 + l)); }
      return vec3(v * crack * clamp(1. - .75 * up / max(dot_, .2), .6, 1.35) * clamp(dot(normalize(vec3(-t, 1.)), SUN) / SUN.z, .55, 1.4), 0., 0.); }
    if (kind == 3) { float m = 1., st = 0.; float coarse = .55 + .5 * noise(w / 5., 93) + .25 * noise(w / 1.7, 94); for (int l = 0; l < 3; l++) { float s = l == 0 ? 1.1 : l == 1 ? .62 : .36; if (s < dot_ * 1.8) break; vec4 b = pieces(w, s, clamp(coarse * (l == 0 ? .5 : .95), 0., 1.), .05, 101 + 10 * l), c = pieces(w + dir * s * .22, s, clamp(coarse * (l == 0 ? .5 : .95), 0., 1.), .05, 101 + 10 * l); if (b.x > 0.) { m = (.72 + .5 * b.w) * (1. + .55 * dot(b.yz, dir) * (1. - b.x)); st = 1.; break; } else if (c.x > 0.) m *= .72; }
      return vec3(v * m, 0., st); }
    float thick = clamp(.44 + .75 * noise(w / 9.5, 81) + .6 * noise(w / 3.3, 82) + .35 * noise(w / 1.2, 83), 0., 1.), bare = 1. - thick, stone = 0., grass = tuft(w, thick, dot_), up = tuft(w + dir * max(dot_, .17), thick, dot_) - grass; // grassy spots and bare spots
    float old = noise(w / .75, 78) + .8 * noise(w / 4.3, 79); v *= clamp(1. - .5 * up, .6, 1.35) * (1. + grass * (.3 * old - .1)) * (1. + .22 * (bare - .5)) * (1. - .2 * grass * (1. - grass) * 4. * .5); // live grass is darker than last year's, and little light gets between the stems float rill = abs(noise(w / 3.1 + .7 * noise(w / 1.3, 87), 86)); v *= 1. - .22 * bare * bare * smoothstep(.1, 0., rill); // crust, with shallow rills
    if (grass < .3) for (int l = 0; l < 3; l++) { float s = l == 0 ? 2.3 : l == 1 ? .9 : .45; if (s < dot_ * 2.5) break; float sh = ((l == 0 ? .004 : .02) + .5 * rocky + (l == 0 ? 0. : .1) * smoothstep(.15, .55, noise(w / 6., 131))) * (.4 + bare); vec4 b = pieces(w, s, sh, .12, 121 + 10 * l), c = pieces(w + dir * s * .2, s, sh, .12, 121 + 10 * l); if (b.x > 0.) { v = (.85 + .3 * b.w) * (1. + .6 * dot(b.yz, dir)); stone = 1.; break; } else if (c.x > 0.) v *= .62; }
    return vec3(v, grass, stone); }
  // how leafy a color is: leaves send back more green than red, every soil, rock and dry grass the other way round
  float leafy(vec3 c) { return smoothstep(-.02, .16, (c.g - c.r) / max(c.g, .002)); }`;

export function createClose({ THREE, renderer, crowns, colors }) { // colors: live and last year's bunchgrass, loose stone and dead wood, from the palette, linear
  const N = 256, cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.PlaneGeometry(2, 2);
  const raw = (vertexShader, fragmentShader, uniforms, more) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader, fragmentShader: 'precision highp float; precision highp int; precision highp sampler2D;\n' + fragmentShader, uniforms, depthTest: false, depthWrite: false, ...more });
  const FULL = 'in vec3 position; out vec2 uv; void main() { uv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }';
  const u = { base: { value: null }, plants: { value: null }, light: { value: null }, crowns: { value: crowns }, origin: { value: new THREE.Vector2() }, span: { value: 1 }, dot_: { value: 1 }, side: { value: 1 }, reach: { value: REACH }, slope: { value: new THREE.Vector2() }, kinds: { value: null }, straw: { value: new THREE.Vector3(...colors.straw) }, last: { value: new THREE.Vector3(...colors.last) }, stone: { value: new THREE.Vector3(...colors.stone) }, dead: { value: new THREE.Vector3(...colors.dead) } };
  // 1. what stands on the ground: height in m, kind of cover (1 crown, .5 brush), a draw of its own, height within the plant
  const treeMat = raw(`in vec3 position; in vec4 tree; in vec2 pick; uniform float span; out vec2 q, at; flat out vec2 cell; flat out float size; flat out float tall, own;
    const float WIDE[10] = float[10](1.3563, 1.0935, 1.2561, 1.5758, 1.3461, 1.355, 1.5985, 1.2483, 2.5512, 1.8383); const float T[10] = float[10](${TALL.map(v => v.toFixed(3)).join()});
    void main() { int k = int(tree.w + .5); float R = 1.15 * tree.z * WIDE[k], t = 6.2832 * fract(pick.y * 997.), f = pick.x < .5 ? 1. : -1.; tall = 2. * tree.z * T[k] * (.85 + .3 * pick.x); own = pick.x; size = R; cell = vec2(floor(pick.y * 9.999), float(k));
      vec2 p = position.xy; at = tree.xy + p * R; vec2 w = vec2(p.x, -p.y); q = vec2(w.x * cos(t) * f + w.y * sin(t), w.y * cos(t) - w.x * sin(t) * f) * .5 + .5; // turned and mirrored as in the picture
      gl_Position = vec4((tree.xy + p * R) / span * 2. - 1., 0., 1.); }`,
    `uniform sampler2D crowns; uniform float span; uniform vec2 origin; in vec2 q, at; flat in float size; flat in vec2 cell; flat in float tall, own; out vec4 o; ${NOISE}
    void main() { if (min(q.x, q.y) < .006 || max(q.x, q.y) > .994) discard; vec2 w = origin + at, e = .5 * (.3 * vec2(noise(w / .7, 3), noise(w / .7, 4)) + .16 * vec2(noise(w / .3, 7), noise(w / .3, 8))) / size; float z = texture(crowns, (cell + clamp(q + e, .006, .994)) / ${KIND}.).r; if (z < .12) discard;
      float h = z * tall; o = vec4(h, cell.y > 7.5 && cell.y < 8.5 ? .85 : 1., own, z); gl_FragDepth = 1. - h / 90.; }`, { crowns: u.crowns, span: u.span, origin: u.origin }, { depthTest: true, depthWrite: true });
  const brushMat = raw(FULL, `uniform sampler2D base, kinds; uniform vec2 origin; uniform float span, dot_; in vec2 uv; out vec4 o; ${NOISE}
    vec4 pic(vec2 q) { return texture(base, vec2(q.x, 1. - q.y)); }
    vec3 kindAt(vec2 q, vec2 w) { vec2 p = q + .55 * vec2(noise(w / 1.6, 141), noise(w / 1.6, 142)) / span; return texture(kinds, vec2(p.x, 1. - p.y)).rgb; }
    int kindOf(vec3 k) { return k.g > .5 ? 2 : k.b > .5 ? 3 : k.r > .5 ? 1 : 0; }
    void main() { vec2 p = uv * span, w = origin + p; float best = 0., own = 0., rel = 0.;
      vec3 what = kindAt(uv, w); if (kindOf(what) == 1 && pic(uv).a > .72) { // reeds: stems lean one way in each stand and part here and there
        float turn = 1.2 * noise(w / 17., 151) + .7 * noise(w / 5., 152), c = cos(turn), s = sin(turn); vec2 g = vec2(c * w.x + s * w.y, c * w.y - s * w.x); float stand = .5 + .5 * noise(w / 2.8, 153), stem = clamp(.5 + .42 * noise(g / vec2(1.1, .26), 154) + .34 * noise(g / vec2(.55, .17), 155) + .2 * noise(w / .16, 157), 0., 1.);
        // tule spreads from its roots into round stands of a few meters, tallest in the middle, with litter and mud in the gaps; poor spots of the picture have more gaps
        float full = leafy(pic(uv).rgb), clump = noise(w / 4.6, 156) + .55 * noise(w / 1.9, 157) + .22 * noise(w / .7, 159), grown = smoothstep(-.55, .5, clump + .9 * full - .35);
        float h = 2.7 * grown * (.75 + .25 * stand) * (.72 + .34 * stem) * smoothstep(.5, .75, what.r); if (h < .25) discard; o = vec4(h, .6, h1(ivec2(floor(w / 1.4)), 158), stem); gl_FragDepth = 1. - h / 90.; return; }
      // two sizes of plant, each a rounded heap of leaves standing where the picture is leafy at its own spot
      for (int l = 0; l < 2; l++) { float s = l == 0 ? 1.7 : .85; ivec2 c0 = ivec2(floor(w / s));
        for (int j = -1; j < 2; j++) for (int i = -1; i < 2; i++) { ivec2 c = c0 + ivec2(i, j); vec2 m = (vec2(c) + .5 + .8 * (vec2(h1(c, 11 + l), h1(c, 13 + l)) - .5)) * s; vec4 at = pic((m - origin) / span); float leaf = at.a < .9 ? 0. : leafy(at.rgb), r1 = h1(c, 17 + l); // nothing grows on open water
          if (leaf < .3 + .45 * r1) continue; vec2 d = w - m; float a = atan(d.y, d.x), R = s * (.5 + .34 * h1(c, 19 + l)) * (1. + .16 * sin(a * 3. + 6.3 * r1) + .1 * sin(a * 7. + 17. * r1)), e = length(d) / R; if (e >= 1.) continue;
          float h = s * (.45 + .5 * r1) * sqrt(1. - e * e); if (h > best) { best = h; own = h1(c, 23 + l); rel = 1. - e; } } }
      if (best < .05) discard; o = vec4(best, .5, own, rel); gl_FragDepth = 1. - best / 90.; }`, { base: u.base, kinds: u.kinds, origin: u.origin, span: u.span, dot_: u.dot_ }, { depthTest: true, depthWrite: true });
  // 2. how light each spot is: sun through and past the plants, open sky, the turn of the leaves. Leaves and ground are kept apart (light, share, light, share), so their averages stay apart too
  const lightMat = raw(FULL, `uniform sampler2D plants, kinds; uniform vec2 origin, slope; uniform float span, dot_; in vec2 uv; out vec4 o; ${NOISE}
    const vec3 SUN = vec3(-.7070, -.4349, .5577); // toward the sun: east, north, up; as in tiles.js
    vec3 kindAt(vec2 q, vec2 w) { vec2 p = q + .55 * vec2(noise(w / 1.6, 141), noise(w / 1.6, 142)) / span; return texture(kinds, vec2(p.x, 1. - p.y)).rgb; }
    int kindOf(vec3 k) { return k.g > .5 ? 2 : k.b > .5 ? 3 : k.r > .5 ? 1 : 0; }
    float fine(vec2 w) { return spray(w, 1.05, 31) * .5 + spray(w, .5, 41) * .3 + (dot_ < .2 ? spray(w, .27, 47) * .2 : .1); }
    float top(vec2 q, vec2 w) { vec4 t = texture(plants, q); return t.r + (t.r > .05 ? .75 * fine(w) * min(1., t.r) : 0.); }
    void main() { vec4 t = texture(plants, uv); { ivec2 all = textureSize(plants, 0); t.g = texelFetch(plants, clamp(ivec2(uv * vec2(all)), ivec2(0), all - 1), 0).g; } vec2 w = origin + uv * span, e = vec2(dot_ / span, 0.); float leaf = step(.05, t.r); vec2 dir = normalize(SUN.xy); float climb = max(SUN.z / length(SUN.xy) - dot(slope, dir), .1); // the ground rises toward the sun or falls away from it, and shadows shorten or stretch with it
      bool reed = leaf > 0. && t.g > .55 && t.g < .7; float f = reed ? t.a : fine(w), h = leaf > 0. ? t.r + (reed ? 0. : .75 * f * min(1., t.r)) : 0., path = 0., s = max(dot_ * 1.5, .3), far = s * (.6 + .4 * h1(ivec2(gl_FragCoord.xy), 5));
      for (int i = 0; i < 64; i++) { float z = h + far * climb; vec4 q = textureLod(plants, uv + dir * far / span, 0.); if (q.r > z && z > .22 * q.r * step(.75, q.g)) path += min(1., (q.r - z) * 2.) * s * (q.g > .75 ? 1. : 4.); far += s; s = min(s * 1.05, .9); if (path > 14. || z > 40.) break; }
      float sun = exp(-.33 * path), lam = 1., open = 1.; float around = textureLod(plants, uv, log2(3.2 / dot_)).r;
      if (leaf > 0.) { float hx = reed ? texture(plants, uv + e).r : top(uv + e, w + vec2(dot_, 0.)), hy = reed ? texture(plants, uv + e.yx).r : top(uv + e.yx, w + vec2(0., dot_)); hx = hx < .05 ? 0. : hx - h; hy = hy < .05 ? 0. : hy - h; vec2 g = vec2(hx, hy) / dot_; g *= .5 / max(1., length(g) / 2.2); lam = max(dot(normalize(vec3(-g, 1.)), SUN), 0.) / SUN.z; open = clamp(.62 + .13 * (h - around), .2, 1.15); }
      else open = clamp(1. - .12 * around, .3, 1.);
      float v = .835 * sun * mix(1., .25 + .75 * lam, leaf) + .165 * open;
      if (leaf > 0.) v *= (.84 + .32 * t.b) * (.3 + 1.25 * smoothstep(.1, .75, f)); // little light gets down between the leaves
      else { vec3 k = kindAt(uv, w); v *= ground(w, kindOf(k), k.g, dot_, SUN).x; }
      o = vec4(v * leaf, leaf, v * (1. - leaf), 1. - leaf); }`, { slope: u.slope, plants: u.plants, kinds: u.kinds, origin: u.origin, span: u.span, dot_: u.dot_ });
  // 3. the picture's own color of leaves or of soil near the spot, times how light the spot is against the 2 m around it
  const drawMat = raw(FULL, `uniform sampler2D base, light, plants, kinds; uniform vec2 origin; uniform float span, dot_, side, reach; uniform vec3 straw, last, stone, dead; in vec2 uv; out vec4 o; ${NOISE}
    const vec3 SUN = vec3(-.7070, -.4349, .5577);
    vec4 pic(vec2 q) { return texture(base, vec2(q.x, 1. - q.y)); }
    vec3 kindAt(vec2 q, vec2 w) { vec2 p = q + .55 * vec2(noise(w / 1.6, 141), noise(w / 1.6, 142)) / span; return texture(kinds, vec2(p.x, 1. - p.y)).rgb; }
    int kindOf(vec3 k) { return k.g > .5 ? 2 : k.b > .5 ? 3 : k.r > .5 ? 1 : 0; }
    void main() { vec2 p = (gl_FragCoord.xy - .5) / ${N - 1}. * side, q = (p + reach) / span, w = origin + p + reach; vec4 b = pic(q), t = textureLod(light, q, 0.), wide = textureLod(light, q, log2(2.2 / dot_)); float leaf = step(.5, t.g); vec4 m = leaf > .5 ? wide : textureLod(light, q, log2(1.6 / dot_));
      vec3 k = kindAt(q, w); int kind = kindOf(k); vec4 c = vec4(0.), pool = vec4(0.); float near = 0., wetness = 0.;
      // leaves take the color of leafy dots, soil that of soil dots, rock of rock, gravel of gravel, water of water, the nearest counting most
      for (int i = 0; i < 26; i++) { float r = i == 0 ? 0. : .55 * sqrt(float(i)) * (i > 12 ? 1.7 : 1.), a = 2.39996 * float(i); vec2 at = q + r * vec2(cos(a), sin(a)) / span; vec4 d = pic(at); float l = leafy(d.rgb), wet = clamp((1. - d.a) * 2., 0., 1.), g = exp(-r * r / 3.5), n = exp(-r * r / .9); vec3 e = texture(kinds, vec2(at.x, 1. - at.y)).rgb;
        float same = leaf > .5 ? l : (1. - l) * (kind == 3 ? smoothstep(.2, .8, e.b) : kind == 2 ? smoothstep(.2, .8, e.g) : 1. - .97 * smoothstep(.1, .6, max(e.b, e.g)));
        c += vec4(d.rgb, 1.) * (same * (1. - .98 * wet) + .0004) * g; pool += vec4(d.rgb, 1.) * (wet * wet + .0004) * g; near += n; wetness += wet * n; }
      vec3 col = c.rgb / c.a; float mean = leaf > .5 ? m.r / max(m.g, .02) : m.b / max(m.a, .02), own = leaf > .5 ? t.r : t.b;
      if (leaf < .5 && kind == 0) { vec3 f = ground(w, 0, k.g, dot_, SUN); float y = dot(col, vec3(.21, .72, .07)); vec3 grassy = mix(straw, last, clamp(.5 + .5 * (noise(w / .75, 78) + .8 * noise(w / 4.3, 79)), 0., 1.)), dry = grassy / dot(grassy, vec3(.21, .72, .07)) * y, rock = stone / dot(stone, vec3(.21, .72, .07)) * y * 1.15; col = mix(mix(col, dry, .7 * f.y), rock, .75 * f.z); } // dry grass and stones in their own hue
      ivec2 all = textureSize(plants, 0); float stands = texelFetch(plants, clamp(ivec2(q * vec2(all)), ivec2(0), all - 1), 0).g; // one dot, not a mix: halfway between a leafy crown and open ground is no dead tree
      if (stands > .8 && stands < .9) col = dead * clamp(dot(col, vec3(.21, .72, .07)) / .045, .1, 1.1); // bare limbs of a dead tree, as light as the leaves beside it are in the picture (.045 in full sun, the mean of the palette's trees)
      float mark = clamp(own / max(mean, .02), .3, 2.6); if (leaf < .5) mark = clamp(mark, kind == 2 ? .4 : .5, 1.6); if (stands > .8 && stands < .9) mark = min(mark, 1.); /* wood is never lighter than its own color */ // the picture already holds the plants' shade on the ground, so there this mostly sharpens its edges
      col *= mark;
      float edge = mix(clamp((1. - b.a) * 2., 0., 1.), wetness / near, .5) + .06 * noise(w / .8, 161), wet = smoothstep(.36, .56, edge) * (1. - leaf); col *= 1. - .22 * smoothstep(.12, .36, edge) * (1. - leaf); // damp at the water's edge
      o = vec4(mix(col, pool.rgb / pool.a, wet), b.a < .45 ? b.a : 1. - .5 * max(wet, 0.)); }`, { ...u });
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
    const kn = Math.round(span / 2.5), kinds = new Uint8Array(4 * kn * kn); // 2.5 m a dot, one channel for each kind
    for (const l of lists) if (l.kinds) { const x0 = Math.round((W - l.west) / 2.5), y0 = Math.round((l.north - north - REACH) / 2.5); for (let y = Math.max(0, -y0); y < kn && y + y0 < l.n; y++) for (let x = Math.max(0, -x0); x < kn && x + x0 < l.n; x++) { const v = l.kinds[(y + y0) * l.n + x + x0]; if (v) kinds[4 * (y * kn + x) + v - 1] = 255; } }
    const what = new THREE.DataTexture(kinds, kn, kn, THREE.RGBAFormat); what.minFilter = what.magFilter = THREE.LinearFilter; what.needsUpdate = true; u.kinds.value = what;
    const base = new THREE.DataTexture(patch, size, size, THREE.RGBAFormat); base.colorSpace = THREE.SRGBColorSpace; base.minFilter = base.magFilter = THREE.LinearFilter; base.needsUpdate = true;
    u.base.value = base; u.origin.value.set(W - 549000, S - 4136000); u.slope.value.fromArray(slope); u.span.value = span; u.dot_.value = d; u.side.value = side; u.plants.value = P.texture; u.light.value = L.texture;
    const was = renderer.getRenderTarget(), auto = renderer.autoClear, color = new THREE.Color(), alpha = renderer.getClearAlpha(); renderer.getClearColor(color); renderer.setClearColor(0, 0); renderer.autoClear = true;
    full.material = brushMat; trees.visible = k > 0; renderer.setRenderTarget(P); renderer.render(scene, cam);
    const rim = Math.max(0, Math.floor((REACH - 7) / d)); L.scissorTest = true; L.scissor.set(rim, rim, n - 2 * rim, n - 2 * rim); // only the tile and what its averages reach
    trees.visible = false; full.material = lightMat; renderer.setRenderTarget(L); renderer.render(scene, cam);
    full.material = drawMat; renderer.setRenderTarget(out); renderer.render(scene, cam);
    renderer.setRenderTarget(was); renderer.autoClear = auto; renderer.setClearColor(color, alpha); base.dispose(); what.dispose();
    const tex = out.texture; tex.dispose = () => out.dispose(); return tex; };
  return { tile, reach: REACH };
}
