// What the Systems tab draws on the map photo: buildings as flat highlights (their real outline, tinted, no walls or roofs), and networks as moving lines.
//   import { make3d } from './sys3d.js';
//   const g = make3d(window.cc);
//   await g.buildings('sys/fire_bld.bin', { color: 0xe0452f });        // stations: a strong tint
//   await g.city('sys/city', { value: row => colour or null });    // the town's buildings: a light tint, null leaves one out
//   await g.lines('sys/fire_streets.bin', { ramp: [[0, 0x46e08a], [4, 0xd9e04a], [8, 0xf0563a]], width: [..by class], pulse: { speed, every, tail } });
//   g.frame(seconds); g.dispose();       // dispose frees every buffer, material and program
// Files are gzip: u32 header length, JSON header, then little-endian int16 rows.
//   buildings: header [{ id, o: [x,y,z], n }], rows x,y,z (1/50 m from o), kind (0 roof, 1 wall, 2 door); only the roofs' outline is used, laid on the ground
//   lines: header [{ o: [x,y,z], n }], one row per piece: ax,ay,az,bx,by,bz (0.5 m from o), va,vb (value x 100), class, group (up to 32 colours)
// A line's value is whatever drives its colour and movement: minutes from a fire station, or seconds along a pipe. Light always runs
// towards the higher value, so direction and speed are in the data. Heights are metres above sea level; the earth's curve is added here.
const read = async url => {
  const r = await fetch(url); if (!r.ok) throw Error(url + ' returned ' + r.status);
  const b = await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(), n = new DataView(b).getUint32(0, true);
  return { head: JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))), rows: new Int16Array(b, 4 + n) };
};
export function make3d(cc) {
  const { THREE, scene } = cc, K = Number(cc.curveK).toExponential(8), root = new THREE.Group(), U = { t: { value: 0 }, res: { value: new THREE.Vector2(1, 1) }, dpr: { value: 1 } }, held = new Set(), picks = [], every = [], tints = [], ball = new THREE.Sphere();
  root.name = 'systems3d'; scene.add(root); let dead = false, moving = false, last = 0; const PHONE = matchMedia('(pointer: coarse)').matches, SMALL = PHONE && Math.min(screen.width, screen.height) < 900; const once = a => { a.onUpload(function () { this.array = null; }); return a; }; // the graphics card has its copy: let the page's go
  const keep = o => { held.add(o); return o; }, col = c => new THREE.Color(c);
  const drop = `float drop(vec3 p) { return (p.x * p.x + p.z * p.z) * ${K}; }`;

  // flat tint on the ground: `fill` lets the photo show through, the edge is a thin line. Both are pulled towards the eye so slopes and blurry map tiles can't swallow them
  const flat = (o, far) => { const M = edge => { const m = keep(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { o: { value: new THREE.Vector3() }, s: { value: new THREE.Vector3(...o.scale) }, al: { value: edge ? o.edge : o.fill }, f: { value: far || 1e9 } },
      vertexShader: `attribute vec4 c; uniform vec3 o, s; varying vec3 vC; varying float vD; ${drop}
        void main() { vec3 p = position * s + o; p.y += ${edge ? '.8' : '.5'} - drop(p); vC = c.rgb; vec4 e = viewMatrix * vec4(p, 1.); vD = length(e.xyz); gl_Position = projectionMatrix * e; float b = clamp(vD * .01, 5., 50.); vec4 q = projectionMatrix * vec4(e.xyz * (1. - b / max(b * 2., vD)), 1.); gl_Position.z = q.z / q.w * gl_Position.w; }`,
      fragmentShader: `uniform float al, f; varying vec3 vC; varying float vD; void main() { gl_FragColor = vec4(vC, al * (1. - smoothstep(f * .7, f, vD))); if (gl_FragColor.a < .02) discard;\n#include <colorspace_fragment>\n }` })); return m; }; return [M(false), M(true)]; };
  // one patch of highlights: a = x,y,z, c = colours, tri and rim = corner numbers of the fill and of the outline
  const patch = (a, c, tri, rim, mats, at, r, order) => { const pos = once(new THREE.BufferAttribute(a, 3)), hue = once(new THREE.BufferAttribute(c, 4, true)), out = [], big = a.length / 3 > 65535;
    [tri, rim].forEach((ix, i) => { const g = keep(new THREE.BufferGeometry()); g.setAttribute('position', pos); g.setAttribute('c', hue); g.setIndex(once(new THREE.BufferAttribute(ix.buffer ? ix : big ? Uint32Array.from(ix) : Uint16Array.from(ix), 1))); g.boundingSphere = new THREE.Sphere(at.clone(), r); g.boundingBox = new THREE.Box3().setFromCenterAndSize(at, new THREE.Vector3(r * 1.3, r, r * 1.3));
      const m = keep(mats[i].clone()); m.uniforms.f = mats[i].uniforms.f; const s = new (i ? THREE.LineSegments : THREE.Mesh)(g, m); s.renderOrder = order; root.add(s); out.push(s); }); return out; };

  async function buildings(url, o = {}) {
    const { head, rows } = await read(url); if (dead) return []; const C = col(o.color ?? o.colors?.roof ?? 0xe0452f), mats = flat({ scale: [.02, .02, .02], fill: o.fill ?? .62, edge: 1 }); let at = 0; const out = [];
    for (const h of head) { const R = rows.subarray(at, at += h.n * 4), a = [], c = [], ix = [], ids = new Map(), rim = new Map(); let low = 32767; for (let i = 0; i < R.length; i += 4) low = Math.min(low, R[i + 1]);
      const y = low + (o.sunk ?? 3) * 50; // the modelled walls reach 3 m into the ground
      for (let i = 0; i < R.length; i += 12) { if (R[i + 3]) continue; const t = [0, 4, 8].map(j => { const x = R[i + j], z = R[i + j + 2], k = x + '_' + z; if (!ids.has(k)) { ids.set(k, a.length / 3); a.push(x, y, z); c.push(C.r * 255, C.g * 255, C.b * 255, 255); } return ids.get(k); });
        if (t[0] === t[1] || t[1] === t[2] || t[0] === t[2]) continue; ix.push(...t); for (let j = 0; j < 3; j++) { const p = t[j], q = t[(j + 1) % 3], k = Math.min(p, q) + '_' + Math.max(p, q); rim.has(k) ? rim.set(k, null) : rim.set(k, [p, q]); } }
      const O = new THREE.Vector3(...h.o), [s, e] = patch(Int16Array.from(a), Uint8Array.from(c), ix, [...rim.values()].filter(Boolean).flat(), mats, O, 90, 6); s.material.uniforms.o = e.material.uniforms.o = { value: O }; s.geometry.boundingBox = new THREE.Box3().setFromCenterAndSize(O, new THREE.Vector3(160, 40, 160));
      s.userData.id = h.id; picks.push(s); out.push({ ...h, mesh: s }); }
    cc.kick(4); return out;
  }

  async function lines(url, o = {}) {
    const { head, rows } = await read(url); if (dead) return null; const w = o.width || [1, 1, 1.4, 1.8, 2.2, 2.8, 3.4], real = o.metres || [2, 2.5, 3.5, 5, 6, 7, 8], ramp = o.ramp || [[2, 0x2fe39b], [3.5, 0x9be35c], [5, 0xf5cf45], [7, 0xf5823a], [10, 0xee3a3a]], P = o.pulse || null; moving = moving || !!P;
    const pad = (a, n, v) => a.concat(Array(n).fill(v)).slice(0, n), rs = pad(ramp, 5, ramp[ramp.length - 1]);
    const u = { ...U, w: { value: pad(w, 7, w[w.length - 1]) }, wm: { value: pad(real, 7, real[real.length - 1]) }, rv: { value: rs.map(r => r[0]) }, rc: { value: rs.map(r => col(r[1])) }, gc: { value: pad((o.groups || []).map(col), 32, col(0xffffff)) }, byG: { value: o.groups ? 1 : 0 },
      pu: { value: P ? new THREE.Vector4(P.speed, P.every, P.tail, P.gain ?? 1.6) : new THREE.Vector4(0, 1, 0, 0) }, only: { value: -1 }, base: { value: o.base ?? .8 }, both: { value: P && P.both ? 1 : 0 }, thin: { value: o.far ?? .5 } };
    const mat = keep(new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, /* laid over the photo, not mixed with it, so a line keeps the colour it has in the key */
      vertexShader: `attribute vec3 p0, p1; attribute vec2 v01, cg; uniform vec3 o; uniform vec2 res; uniform float w[7], wm[7], dpr, only, thin; varying float vV, vS, vG, vA, vW; ${drop}
        void main() { vec3 a = p0 * .5 + o, b = p1 * .5 + o; a.y += 1.5 - drop(a); b.y += 1.5 - drop(b); vec4 A = projectionMatrix * viewMatrix * vec4(a, 1.), B = projectionMatrix * viewMatrix * vec4(b, 1.);
          float n = .02; if (A.w < n && B.w < n) { gl_Position = vec4(2., 2., 2., 1.); return; } if (A.w < n) A = mix(A, B, (n - A.w) / (B.w - A.w)); if (B.w < n) B = mix(B, A, (n - B.w) / (A.w - B.w));
          vec2 d = (B.xy / B.w - A.xy / A.w) * res; float L = length(d); d = L > .001 ? d / L : vec2(1., 0.); int k = int(cg.x + .5); float t = position.x; vec4 q = mix(A, B, t);
          float real = wm[k] * projectionMatrix[1][1] * res.y * .5 / q.w; vW = clamp(real, w[k] * dpr, 60. * dpr); float far = clamp(w[k] * dpr / max(real, .001) / 9., 0., 1.); vA = k <= 2 ? mix(1., thin, far) : 1.;
          float half_ = vW * .5 + 1.; vec2 off = (vec2(-d.y, d.x) * position.y + d * (t * 2. - 1.) * .5) * half_; gl_Position = q; gl_Position.xy += off / res * 2. * q.w;
          vec3 e = (viewMatrix * vec4(mix(a, b, t), 1.)).xyz; float bias = clamp(length(e) * .012, 6., 60.); vec4 z = projectionMatrix * vec4(e * (1. - bias / max(bias * 2., length(e))), 1.); gl_Position.z = z.z / z.w * gl_Position.w;
          vV = mix(v01.x, v01.y, t) * .01; vS = position.y * half_; vG = cg.y; if (only >= 0. && abs(cg.y - only) > .5) vA *= .16; }`,
      fragmentShader: `uniform float t, rv[5], byG, base, both; uniform vec3 rc[5], gc[32]; uniform vec4 pu; varying float vV, vS, vG, vA, vW;
        void main() { vec3 c = rc[0]; for (int i = 1; i < 5; i++) c = mix(c, rc[i], rv[i] > rv[i - 1] ? clamp((vV - rv[i - 1]) / (rv[i] - rv[i - 1]), 0., 1.) : 0.); if (byG > .5) c = gc[int(vG + .5)];
          float e = clamp(vW * .5 + .5 - abs(vS), 0., 1.), k = 0.; if (pu.w > 0.) { float x = mod(t * pu.x - vV, pu.y); k = exp(-x / pu.z) * smoothstep(pu.y, pu.y * .9, x); if (both > .5) { x = mod(t * pu.x + vV + pu.y * .5, pu.y); k = max(k, exp(-x / pu.z) * smoothstep(pu.y, pu.y * .9, x)); } }
          float al = e * vA * min(1., base + k * pu.w); gl_FragColor = vec4(mix(c, vec3(1.), k * .35), 1.); #include <colorspace_fragment>
          gl_FragColor *= al; }`.replace('#include', '\n#include') }));
    const spots = new Map(); // one point per colour in each 500 m square, for the key: is this kind of line on screen
    if (o.spots) { let i = 0; for (const h of head) for (const e = i + h.n * 10; i < e; i += 10) { const x = rows[i] * .5 + h.o[0], z = rows[i + 2] * .5 + h.o[2], s = spots.get(rows[i + 9]) || spots.set(rows[i + 9], new Map()).get(rows[i + 9]); s.set(Math.round(x / 500) + '_' + Math.round(z / 500), [x, z]); } }
    let at = 0; const quad = new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]);
    for (const h of head) { const g = keep(new THREE.InstancedBufferGeometry()); g.setAttribute('position', new THREE.BufferAttribute(quad, 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = h.n;
      const ib = new THREE.InstancedInterleavedBuffer(rows.slice(at, at += h.n * 10), 10); ib.onUpload(function () { this.array = null; }); for (const [n, s, f] of [['p0', 3, 0], ['p1', 3, 3], ['v01', 2, 6], ['cg', 2, 8]]) g.setAttribute(n, new THREE.InterleavedBufferAttribute(ib, s, f));
      const m = keep(mat.clone()); for (const k in u) m.uniforms[k] = u[k]; m.uniforms.o = { value: new THREE.Vector3(...h.o) }; const s = new THREE.Mesh(g, m); s.renderOrder = 5; const c = m.uniforms.o.value; g.boundingSphere = new THREE.Sphere(c.clone(), 4200); g.boundingBox = new THREE.Box3().setFromCenterAndSize(c, new THREE.Vector3(5000, 900, 5000)); root.add(s); }
    cc.kick(4); return { spots: k => [...(spots.get(k) || new Map()).values()], only: g => { u.only.value = g ?? -1; cc.kick(2); } };
  }

  // the town itself: every building's outline, tinted on the photo, in 1 km squares, only those near the camera. value(row) picks the
  // colour from its numbers (null leaves the building out): row = { fire: minutes, police: agency, water: supplier, i: place in its square, key: square }. Files: sys/city/<x>_<z>.bin, see city.py
  async function city(dir, o = {}) {
    const idx = await (await fetch(dir + '/index.json')).json(); if (dead) return; const have = new Map(), reach = o.reach || (PHONE ? 4000 : 6000), most = o.most || (PHONE ? 30 : 70); let busy = 0, lk = '';
    const mats = flat({ scale: [.05, .1, .05], fill: o.fill ?? .42, edge: o.edge ?? .85 }, reach);
    const load = async k => { busy++; const e = { k }; have.set(k, e); try { const r = await fetch(dir + '/' + k + '.bin'), R = new Int16Array(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()); if (dead || have.get(k) !== e) return;
        const C = new THREE.Color(), pts = [], pool = [], hues = []; let nv = 0, nt = 0, i = 0; // counted first, so nothing has to grow
        for (let p = 0; p < R.length; p += 6 + R[p] * 2, i++) { const q = o.value({ fire: R[p + 3] / 10, police: R[p + 4], water: R[p + 5], i, key: k }) ?? -1; hues.push(q); if (q >= 0) { nv += R[p]; nt += R[p] - 2; } }
        e.hues = new Set(hues); const a = new Int16Array(nv * 3), c = new Uint8Array(nv * 4), N = nv > 65535 ? Uint32Array : Uint16Array, tri = new N(nt * 3), rim = new N(nv * 2); let v = 0, q = 0; i = 0;
        for (let p = 0; p < R.length; p += 6 + R[p] * 2, i++) { const n = R[p], w = v; if (hues[i] < 0) continue; C.setHex(hues[i]); pts.length = 0;
          for (let j = 0; j < n; j++, v++) { const x = R[p + 6 + j * 2], z = R[p + 7 + j * 2]; pts.push((pool[j] ||= new THREE.Vector2()).set(x, z)); a[v * 3] = x; a[v * 3 + 1] = R[p + 1]; a[v * 3 + 2] = z; c[v * 4] = C.r * 255; c[v * 4 + 1] = C.g * 255; c[v * 4 + 2] = C.b * 255; c[v * 4 + 3] = 255; rim[v * 2] = v; rim[v * 2 + 1] = w + (j + 1) % n; }
          for (const t of THREE.ShapeUtils.triangulateShape(pts, [])) { tri[q++] = w + t[0]; tri[q++] = w + t[1]; tri[q++] = w + t[2]; } }
        e.mesh = []; if (!q) return; const [x, z] = k.split('_').map(Number); e.mesh = patch(a, c, tri.slice(0, q), rim, mats, new THREE.Vector3((x + .5) * 1000, 100, (z + .5) * 1000), 900, 4); const O = { value: new THREE.Vector3((x + .5) * 1000, 0, (z + .5) * 1000) }; for (const m of e.mesh) m.material.uniforms.o = O;
        cc.kick(3); } catch (x) { console.error(x); have.delete(k); } finally { busy--; } };
    const free = e => { for (const m of e.mesh || []) { root.remove(m); for (const o of [m.geometry, m.material]) { o.dispose(); held.delete(o); } } have.delete(e.k); };
    tints.push(() => { const p = cc.camera.position, o = new Set(), f = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cc.camera.projectionMatrix, cc.camera.matrixWorldInverse));
      for (const e of have.values()) if (e.mesh && e.mesh.length) { const s = e.mesh[0].geometry.boundingSphere, at = s.center; if (Math.max(0, at.distanceTo(p) - 500) < reach * .85 && f.intersectsSphere(ball.set(at, 600))) for (const h of e.hues) o.add(h); } return o; });
    every.push(() => { const p = cc.camera.position, t = cc.controls.target, k = [p.x, p.y, p.z, t.x, t.z].map(v => v / 60 | 0).join(); if (k === lk && !busy) return; if (busy > 3) return;
      const want = []; for (const s in idx) { const [x, z] = s.split('_').map(Number), dx = Math.max(0, Math.abs(p.x - (x + .5) * 1000) - 500), dz = Math.max(0, Math.abs(p.z - (z + .5) * 1000) - 500), d = Math.hypot(dx, dz, Math.max(0, p.y - 60)); if (d < reach) want.push([d, s]); }
      want.sort((a, b) => a[0] - b[0]); want.length = Math.min(want.length, most); const W = new Set(want.map(w => w[1])); for (const e of [...have.values()]) if (!W.has(e.k)) free(e); const next = want.find(w => !have.has(w[1])); if (next) load(next[1]); else lk = k; });
  }

  const ray = new THREE.Raycaster(), v2 = new THREE.Vector2(), box = new THREE.Box3(), hit = new THREE.Vector3();
  return { root, buildings, lines, city, keep, U, dead: () => dead,
    tints: () => tints.length ? tints[0]() : new Set(), // the colours of the town's buildings that are on screen now, for the key
    // which building is under the finger (x, y in page pixels)
    pick(x, y) { v2.set(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2); ray.setFromCamera(v2, cc.camera); let best = null, bd = 1e12;
      for (const m of picks) { box.copy(m.geometry.boundingBox); const s = box.getSize(hit).multiplyScalar(-.32); box.expandByVector(new THREE.Vector3(s.x, 0, s.z)); if (ray.ray.intersectBox(box, hit)) { const d = hit.distanceTo(ray.ray.origin); if (d < bd) { bd = d; best = m.userData.id; } } } return best; },
    frame(t) { if (dead) return; const c = cc.renderer.domElement; U.t.value = t; U.res.value.set(c.width, c.height); U.dpr.value = cc.renderer.getPixelRatio() * (SMALL ? .55 : 1); /* the least width of far lines and dots: thinner on a phone's fine screen */ if (moving && t - last > .03) { last = t; cc.kick(1); } for (const f of every) f(); },
    dispose() { dead = true; scene.remove(root); for (const o of held) o.dispose(); held.clear(); picks.length = every.length = tints.length = 0; root.clear(); cc.kick(3); } };
}
