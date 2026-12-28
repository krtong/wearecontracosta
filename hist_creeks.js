// The creeks of the 1500s with water in them. Every point of hist/creeks.bin carries its own water level, so a creek climbs with its bed.
// The lines become ribbons on the 3D ground, and the ripples move downstream at the worked-out speed of the stream.
// createCreeks(...).show(true) loads the file the first time. tick() goes in the frame loop; it returns true while ripples close by need another frame.
const TONE = [42, 48, 42], DAY = 1, SKY = [0.30, 0.42, 0.55]; // narrow Delta sloughs in the shared palette (true color, no sky in it); DAY: as light as the map around it (level in hist/catalog.json); the sky in the water's shine as in tiles.js, so creeks and the bay match
const CROWN = [51, 66, 44], TREES = 8; // oak in the shared palette; the height of the plants that a creek mirrors is an estimate, in meters

export function readCreeks(buf) {
  const [blocks, lines, points] = new Uint32Array(buf, 0, 3), head = new Int32Array(buf, 12, 4 * blocks);
  const start = 12 + 16 * blocks, lengths = new Uint16Array(buf, start, lines), p = new Uint16Array(buf, start + 4 * Math.ceil(lines / 2), 6 * points);
  const out = []; let l = 0, i = 0;
  for (let b = 0; b < blocks; b++) {
    const [x, z, nl, np] = head.subarray(4 * b, 4 * b + 4);
    out.push({ x, z, lengths: lengths.subarray(l, l + nl), p: p.subarray(6 * i, 6 * (i + np)) });
    l += nl; i += np;
  }
  return out;
}

function ribbon(THREE, { x, z, lengths, p }) {
  const n = p.length / 6, pos = new Float32Array(6 * n), side = new Int8Array(8 * n), size = new Uint16Array(8 * n), run = new Float32Array(2 * n), index = new Uint32Array(6 * (n - lengths.length));
  let i = 0, t = 0;
  for (const len of lengths) {
    let far = 0;
    for (let k = 0; k < len; k++) {
      const o = 6 * (i + k), a = 6 * (i + Math.max(k - 1, 0)), b = 6 * (i + Math.min(k + 1, len - 1));
      let dx = p[b] - p[a], dz = p[b + 1] - p[a + 1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      if (k) far += Math.hypot(p[o] - p[a], p[o + 1] - p[a + 1]) / 10;
      for (let s = 0; s < 2; s++) {
        const v = 2 * (i + k) + s, e = s ? 127 : -127;
        pos[3 * v] = p[o] / 10 - 200; pos[3 * v + 1] = p[o + 2] / 50 - 50; pos[3 * v + 2] = p[o + 1] / 10 - 200;
        side[4 * v] = -dz * e; side[4 * v + 1] = dx * e; side[4 * v + 2] = e;
        size.set([p[o + 3], p[o + 4], p[o + 5], 0], 4 * v); run[v] = far;
      }
      if (k) { const v = 2 * (i + k); index.set([v - 2, v - 1, v, v - 1, v + 1, v], t); t += 6; }
    }
    i += len;
  }
  const g = new THREE.BufferGeometry(), add = (name, a, n, norm) => { const q = new THREE.BufferAttribute(a, n, norm); q.onUpload(function () { this.array = null; }); g.setAttribute(name, q); };
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(2560, 300, 2560), 4300); // the block, with the county's highest and lowest ground and the Earth's curve
  add('position', pos, 3); add('side', side, 4, true); add('size', size, 4); add('run', run, 1);
  g.setIndex(new THREE.BufferAttribute(index, 1)); g.index.onUpload(function () { this.array = null; });
  const m = new THREE.Mesh(g); m.position.set(x, 0, z); m.updateMatrix(); m.matrixAutoUpdate = false;
  return m;
}

const vertexShader = `
  attribute vec4 side; attribute vec4 size; attribute float run; uniform float pixel, line;
  varying float across, along, halfWidth, speed, away, shown, depth; varying vec3 view; varying vec2 county, bank;
  uniform vec2 span;
  void main() {
    vec4 c = modelViewMatrix * vec4(position, 1.0); float px = max(-c.z, 1.0) * pixel, w = size.x * 0.01;
    // a creek thinner than this on screen keeps the width of a line on a map, wider for larger creeks; the smallest ones fade instead
    float g = log2(max(w, 0.05)), least = g < 0.0 ? max(0.8 + 0.2 * g, 0.35) : min(0.8 + 0.1 * g + 0.025 * g * g, 3.2); least *= line;
    float full = max(w, least * px); shown = min(full / px, 1.0); halfWidth = 0.5 * max(full, px);
    vec4 m = modelMatrix * vec4(position + vec3(side.x, 0.0, side.y) * (halfWidth + 0.5 * px), 1.0);
    county = vec2(0.5 + m.x / span.x, 0.5 - m.z / span.y);
    m.y -= dot(m.xz, m.xz) * CURVE;
    bank = side.xy * sign(side.z);
    vec4 e = viewMatrix * m; view = cameraPosition - m.xyz; float d = length(e.xyz);
    // the stored ground is good to about 0.6 m in the narrow beds, and far ground is drawn from fewer points and can stand over the bed: the water is brought forward by as much as that ground is coarse
    e.xyz *= 1.0 - min((max(halfWidth - 0.5 * w, 0.0) + 0.6 / clamp(view.y / max(d, 1.0), 0.35, 1.0) + 2.0 * px) / max(d, 1.0), 0.5);
    across = side.z * (halfWidth + 0.5 * px); along = run; speed = size.y * 0.01; away = -c.z;
    depth = mix(size.z * 0.01, max(size.z * 0.01, 0.25), smoothstep(0.7, 1.4, least * px / w)); // drawn wider than it is, a thin creek keeps clear, shallow water with its bed showing, not a dark line
    gl_Position = projectionMatrix * e;
  }`;
const fragmentShader = `
  uniform vec3 tone, sky, crown; uniform float time, pixel; uniform sampler2D mask;
  varying float across, along, halfWidth, speed, away, shown, depth; varying vec3 view; varying vec2 county, bank;
  float h(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
  void main() {
    if (texture2D(mask, county).r < 0.5) discard; // the county line, as for the ground
    float px = away * pixel, near = clamp(1.5 - px * 1.2, 0.0, 1.0);
    // plants and small bays make the waterline uneven: up to two thirds of the half width, on average a third, an estimate
    float shore = halfWidth * (1.0 - clamp(halfWidth / px * 0.5 - 0.3, 0.0, 1.0) * (0.42 * n(vec2(along / 13.0, sign(across) * 5.0 + 3.0)) + 0.26 * n(vec2(along / 4.0, sign(across) * 9.0 + 1.0)))), edge = clamp((shore - abs(across)) / px + 0.5, 0.0, 1.0);
    // small waves in two sizes, stretched along the stream and carried down it
    vec2 q = vec2((along - time * speed) / 1.6, across / 0.7), r = vec2((along - time * speed * 0.8) / 5.0, across / 2.1 + 7.0); const vec2 X = vec2(0.35, 0.0), Y = vec2(0.0, 0.35);
    vec2 tilt = near * (0.4 * vec2(n(q) - n(q + X), n(q) - n(q + Y)) + 0.3 * vec2(n(r) - n(r + X), n(r) - n(r + Y))), flow = vec2(bank.y, -bank.x);
    vec2 lean = flow * tilt.x + bank * tilt.y;
    vec3 v = normalize(view), up = normalize(vec3(lean.x, 1.0, lean.y)), ray = reflect(-v, up); float c = clamp(dot(up, v), 0.0, 1.0), shine = 0.02 + 0.98 * pow(1.0 - c, 5.0);
    // the ray that the water mirrors meets the plants on the bank or passes over them into the sky
    float toward = dot(ray.xz, bank), reach = (halfWidth - across * sign(toward)) / max(abs(toward), 0.02), top = TREES * 2.0 * n(vec2((along + dot(ray.xz, flow) * reach) / 6.0, sign(toward) * 9.0));
    vec3 mirror = mix(crown * 0.6, sky, smoothstep(0.7, 1.3, reach * max(ray.y, 0.0) / max(top, 0.1)));
    float sun = near * pow(max(dot(ray, SUN), 0.0), 90.0), t = across / halfWidth;
    // the bed shows through where the water is shallow, most of all along the banks
    float body = 1.0 - exp(-CLOUDY * depth * max(1.0 - t * t, 0.0));
    // fast shallow water breaks white: Froude number from the worked-out speed and depth
    float white = near * smoothstep(0.7, 1.3, speed / sqrt(9.81 * max(depth, 0.02))) * smoothstep(0.62, 0.85, 0.6 * n(q * 1.7) + 0.4 * n(r * 2.3)) * (1.0 - t * t);
    vec3 light = tone * body + shine * mirror + 0.6 * shine * 10.0 * sun; float a = max(body, shine);
    gl_FragColor = vec4(mix(light / max(a, 0.01), vec3(0.5), white), max(a, white) * edge * shown);
    #include <colorspace_fragment>
  }`;

export function createCreeks({ THREE, parent, camera, renderer, url, mask, span, curve = 0, changed = () => {} }) {
  const group = new THREE.Group(), lin = c => Math.pow(c / 255, 2.2) * DAY, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const material = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, defines: { SUN: 'normalize(vec3(-0.7070, 0.5577, 0.4349))', CLOUDY: '5.0', TREES: TREES.toFixed(1), CURVE: curve.toExponential(8) }, vertexShader, fragmentShader,
    uniforms: { line: { value: 2 }, mask: { value: mask }, span: { value: new THREE.Vector2(...span) }, pixel: { value: 1 }, time: { value: 0 }, tone: { value: new THREE.Vector3(...TONE.map(lin)) }, crown: { value: new THREE.Vector3(...CROWN.map(lin)) }, sky: { value: new THREE.Vector3(...SKY) } } });
  group.visible = false; group.renderOrder = 1; parent.add(group);
  let job = null, near = false; const at = new THREE.Vector3();
  const load = () => job ||= fetch(url).then(r => { if (!r.ok) throw Error(url + ' returned ' + r.status); return r.arrayBuffer(); })
    .then(buf => { for (const b of readCreeks(buf)) { const m = ribbon(THREE, b); m.material = material; m.renderOrder = 1; m.onBeforeRender = before; group.add(m); } changed(); })
    .catch(e => { job = null; console.error(e); });
  function before(r, s, cam) { material.uniforms.pixel.value = 2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2) / r.domElement.height; material.uniforms.line.value = 2 * r.getPixelRatio(); }
  return {
    group, show(on) { if (group.visible === on) return; group.visible = on; if (on) load(); changed(); },
    tick() { // ripples show within about 1.25 m per screen dot
      if (!group.visible || still) return false;
      material.uniforms.time.value = performance.now() / 1000 % 3600;
      const reach = 1.25 / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) / renderer.domElement.height); camera.getWorldPosition(at);
      near = group.children.some(m => Math.hypot(Math.max(Math.abs(at.x - m.position.x - 2560) - 2560, 0), Math.max(Math.abs(at.z - m.position.z - 2560) - 2560, 0)) < reach) && at.y < reach + 1200;
      return near;
    },
  };
}
