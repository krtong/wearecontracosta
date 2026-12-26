// Power, everything flat on the map photo. systems.js calls open('power', g) when Power is pressed (g = make3d(window.cc), see sys3d.js) and g.dispose() when it is left.
//   sys/pw_<id>.bin       a plant, substation or solar farm at true size: rows x,y,z (1/50 m from o), kind 0 roof, 1 wall, 2 solar panel
//   sys/pw_street.bin     every street line, light running outward from its substation (value = 100 m along the wire, group = substation)
//   sys/pw_net.bin        high-voltage lines along their real routes; sys/pw_tie.bin the ones that leave a power plant, light running from the plant
//   sys/pw_wire.bin       the wind farms' cables along their service roads, light running to the substation
//   sys/pw_wind.bin       every wind turbine: place, hub height and rotor width
//   sys/pw_homes.bin      outlines of the buildings with solar panels; sys/pw_roofs.bin one dot for each, for far away
const GAS = 0xff5a2c, SUN = 0xffd23e, BAT = 0xff7ac8, GRID = 0xffffff, WIND = 0x35e07c, STREET = 0x2f7dff, SEA = 0xb14dff;
const PLACE = ['gas', 'sun', 'bat', 'grid'], COL = { gas: GAS, sun: SUN, bat: BAT, grid: GRID };
const hex = c => '#' + c.toString(16).padStart(6, '0');
const unzip = async url => { const r = await fetch(url); if (!r.ok) throw Error(url + ' returned ' + r.status); const b = await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(), n = new DataView(b).getUint32(0, true);
  return { head: JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))), rows: new Int16Array(b, 4 + n) }; };

export async function open(id, g) {
  const cc = window.cc, { THREE } = cc, still = matchMedia('(prefers-reduced-motion: reduce)').matches, K = Number(cc.curveK).toExponential(8), keep = g.keep, picks = [];
  const drop = `float drop(vec3 p) { return (p.x * p.x + p.z * p.z) * ${K}; }`, end = '\n#include <colorspace_fragment>\n';
  const lift = (e, m) => `{ vec4 q = projectionMatrix * vec4(${e}.xyz * (1. - ${m} / max(12., length(${e}.xyz))), 1.); gl_Position.z = q.z / q.w * gl_Position.w; }`; // a little nearer to the eye, so a blurry map tile can't swallow it

  const pulse = still ? null : { speed: 2.2, every: 14, tail: .8, gain: 1.5 };
  const [meta, street, , tie] = await Promise.all([fetch('sys/power3d.json').then(r => r.json()),
    g.lines('sys/pw_street.bin', { ramp: [[0, STREET]], width: [1, 1, .9, 1, 1.3], metres: [1, 1, 1, 1, 1.6], pulse, base: .8, far: .1 }),
    g.lines('sys/pw_net.bin', { groups: Array(6).fill(GRID), width: [1, 1, 1.3, 1.7, 2.3], metres: [4, 4, 6, 8, 12], base: .95 }),
    g.lines('sys/pw_tie.bin', { groups: [GAS, GAS, GAS, GAS, GAS, SEA], width: [1.6, 1.6, 1.8, 2.2, 3], metres: [4, 4, 6, 8, 12], pulse: still ? null : { speed: 3, every: 5, tail: .5, gain: 1.6 }, base: .9, spots: 1 }),
    g.lines('sys/pw_wire.bin', { groups: [WIND], width: [1.4, 1.8, 2.2, 2.6, 3], metres: [4, 4, 5, 6, 8], pulse: still ? null : { speed: 2, every: 6, tail: .6, gain: 1.5 }, base: 1 })]);

  // plants, substations, solar farms: their real buildings, machines and panels laid flat over the photo in the colour of the kind
  const site = async f => { const { head: [h], rows } = await unzip(`sys/pw_${f.id}.bin`); if (g.dead()) return;
    const m = keep(new THREE.ShaderMaterial({ transparent: true, side: THREE.DoubleSide, depthFunc: THREE.LessDepth, uniforms: { o: { value: new THREE.Vector3(...h.o) }, base: { value: h.base + .5 }, tint: { value: new THREE.Color(COL[f.k]) }, on: { value: 0 } },
      vertexShader: `attribute vec4 a; uniform vec3 o; uniform float base; ${drop}
        void main() { vec3 p = a.xyz / 50. + o; p.y = base; p.y -= drop(p); vec4 e = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * e; ${lift('e', '30.')} }`,
      fragmentShader: `uniform vec3 tint; uniform float on; void main() { gl_FragColor = vec4(tint, .5 + .3 * on); ${end} }` }));
    const q = keep(new THREE.BufferGeometry()); q.setAttribute('a', new THREE.BufferAttribute(rows, 4)); q.setAttribute('position', q.attributes.a); let r = 0; for (let i = 0; i < rows.length; i += 4) r = Math.max(r, Math.hypot(rows[i], rows[i + 2]) / 50);
    f.at[1] = h.base + 12; q.boundingSphere = new THREE.Sphere(new THREE.Vector3(...h.o), r + 60); q.boundingBox = new THREE.Box3(new THREE.Vector3(h.o[0] - r * .75, h.base - 5, h.o[2] - r * .75), new THREE.Vector3(h.o[0] + r * .75, h.base + 15, h.o[2] + r * .75));
    const s = new THREE.Mesh(q, m); s.renderOrder = 3; g.root.add(s); picks.push({ f, s }); };

  // wind turbines: one flat mark at each real spot, as wide as its rotor, three blades turning
  const wind = async () => { const { head: h, rows } = await unzip('sys/pw_wind.bin'); if (g.dead()) return; const at = [], q = []; for (let i = 0; i < rows.length; i += 5) { at.push(rows[i], rows[i + 1], rows[i + 2]); q.push(rows[i + 4] / 20, Math.sin(i * 12.9898) * 43758.5453 % 6.2832); }
    const s = keep(new THREE.InstancedBufferGeometry()); s.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); s.setIndex([0, 1, 2, 0, 2, 3]); s.setAttribute('at', new THREE.InstancedBufferAttribute(new Float32Array(at), 3)); s.setAttribute('q', new THREE.InstancedBufferAttribute(new Float32Array(q), 2)); s.instanceCount = q.length / 2;
    const m = keep(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { o: { value: new THREE.Vector3(...h.o) }, t: g.U.t, res: g.U.res, dpr: g.U.dpr, still: { value: still ? 0 : 1 }, tint: { value: new THREE.Color(WIND) } },
      vertexShader: `attribute vec3 at; attribute vec2 q; uniform vec3 o; uniform vec2 res; uniform float t, still, dpr; varying vec2 vU; ${drop}
        void main() { vec3 c = at * .5 + o; c.y += 2. - drop(c); vec4 C = projectionMatrix * viewMatrix * vec4(c, 1.); float px = q.x * projectionMatrix[1][1] * res.y * .5 / C.w, r = q.x * max(1., 5. * dpr / px), a = q.y + t * still * 40. / q.x;
          vU = mat2(cos(a), sin(a), -sin(a), cos(a)) * position.xy; vec4 e = viewMatrix * vec4(c + vec3(position.x, 0., position.y) * r, 1.); gl_Position = projectionMatrix * e; ${lift('e', '60.')} }`,
      fragmentShader: `uniform vec3 tint; varying vec2 vU; void main() { float d = length(vU), a = atan(vU.y, vU.x), k = abs(mod(a + 1.0472, 2.0944) - 1.0472) * d, w = fwidth(d); if (d > 1.) discard;
          float b = 1. - smoothstep(0., w * 1.2, k - mix(.10, .035, d)), c = 1. - smoothstep(.13, .13 + w, d); gl_FragColor = vec4(tint, max(max(b, c), .16)); ${end} }` }));
    const w = new THREE.Mesh(s, m); w.frustumCulled = false; w.renderOrder = 6; g.root.add(w); };

  // homes with solar from far away: a dot each, gone once the lit house itself can be seen, so a whole town of them can be seen at once
  const roofs = async () => { const { head: H, rows } = await unzip('sys/pw_roofs.bin'); if (g.dead()) return;
    const m = keep(new THREE.ShaderMaterial({ transparent: true, side: THREE.DoubleSide, uniforms: { o: { value: new THREE.Vector3() }, res: g.U.res, dpr: g.U.dpr, sun: { value: new THREE.Color(SUN) } },
      vertexShader: `attribute vec3 at; attribute vec4 q; uniform vec3 o; uniform vec2 res; uniform float dpr; varying float vF; ${drop}
        void main() { vec3 c = at * .5 + o; c.y -= drop(c); float t = q.z * .01; vec2 u = position.xy * q.xy * .05; vec3 p = c + vec3(u.x * cos(t) - u.y * sin(t), .6, -(u.x * sin(t) + u.y * cos(t))); vec4 e = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * e;
          vec4 C = projectionMatrix * viewMatrix * vec4(c, 1.); float px = max(q.x, q.y) * .1 * projectionMatrix[1][1] * res.y * .5 / C.w, far = smoothstep(.07, .35, px / dpr), k = mix(.8, 2.2, far) * dpr; vF = mix(.9, 1., far) * (1. - smoothstep(1.2, 3., px / dpr)); if (px < k) { gl_Position = C; gl_Position.xy += position.xy * k / res * C.w; }
          vec4 z = projectionMatrix * vec4(e.xyz * (1. - 12. / max(24., length(e.xyz))), 1.); gl_Position.z = z.z / z.w * gl_Position.w; }`,
      fragmentShader: `uniform vec3 sun; varying float vF; void main() { if (vF < .01) discard; gl_FragColor = vec4(sun, vF); ${end} }` }));
    let at = 0; for (const h of H) { const r = rows.subarray(at, at += h.n * 6), n = h.n, a = new Int16Array(n * 3), q = new Int16Array(n * 4); for (let i = 0; i < n; i++) { a.set(r.subarray(i * 6, i * 6 + 3), i * 3); q.set(r.subarray(i * 6 + 3, i * 6 + 6), i * 4); }
      const s = keep(new THREE.InstancedBufferGeometry()); s.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); s.setIndex([0, 1, 2, 0, 2, 3]); s.setAttribute('at', new THREE.InstancedBufferAttribute(a, 3)); s.setAttribute('q', new THREE.InstancedBufferAttribute(q, 4)); s.instanceCount = n;
      const M = keep(m.clone()); Object.assign(M.uniforms, { res: g.U.res, dpr: g.U.dpr }); M.uniforms.o = { value: new THREE.Vector3(...h.o) }; s.boundingSphere = new THREE.Sphere(M.uniforms.o.value.clone(), 3200); const t = new THREE.Mesh(s, M); t.renderOrder = 7; g.root.add(t); } };

  // the buildings that carry them: each real outline lit up on the photo, nothing else is marked
  const homes = async () => { const { head: H, rows } = await unzip('sys/pw_homes.bin'); if (g.dead()) return; const pts = [], pool = [];
    const m = (a, line) => keep(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { o: { value: new THREE.Vector3() }, sun: { value: new THREE.Color(SUN) }, a: { value: a } },
      vertexShader: `uniform vec3 o; varying float vF; ${drop}
        void main() { vec3 p = position * .1 + o; p.y += .5 - drop(p); vec4 e = viewMatrix * vec4(p, 1.); vF = 1. - smoothstep(2500., 9000., length(e.xyz)) * ${line ? '1.' : '.4'}; gl_Position = projectionMatrix * e; ${lift('e', '14.')} }`,
      fragmentShader: `uniform vec3 sun; uniform float a; varying float vF; void main() { gl_FragColor = vec4(sun, a * vF); ${end} }` })), fill = m(.62), edge = m(.95, true); let at = 0;
    for (const h of H) { const xyz = new Int16Array(h.v * 3), ix = [], ed = []; let v = 0;
      for (const to = at + h.n; at < to;) { const n = rows[at++], w = v; pts.length = 0; for (let j = 0; j < n; j++, at += 3) { xyz.set([rows[at], rows[at + 1], rows[at + 2]], v * 3); pts.push((pool[j] ||= new THREE.Vector2()).set(rows[at], rows[at + 2])); v++; ed.push(w + j, w + (j + 1) % n); }
        for (const t of THREE.ShapeUtils.triangulateShape(pts, [])) ix.push(w + t[0], w + t[1], w + t[2]); }
      const b = new THREE.BufferAttribute(xyz, 3), sp = new THREE.Sphere(new THREE.Vector3(...h.o), 3200);
      for (const [M, I, K, r] of [[fill, ix, THREE.Mesh, 3], [edge, ed, THREE.LineSegments, 4]]) { const q = keep(new THREE.BufferGeometry()), k = keep(M.clone()); q.setAttribute('position', b); q.setIndex(h.v < 65536 ? new THREE.BufferAttribute(new Uint16Array(I), 1) : new THREE.BufferAttribute(new Uint32Array(I), 1)); q.boundingSphere = sp; k.uniforms.o.value = new THREE.Vector3(...h.o); const t = new K(q, k); t.renderOrder = r; g.root.add(t); }
      await 0; if (g.dead()) return; } cc.kick(4); };

  const F = meta.feats.filter(f => !f.gone);
  await Promise.all([...F.filter(f => PLACE.includes(f.k)).map(site), wind(), roofs().catch(e => console.error(e)), homes().catch(e => console.error(e))]);
  for (const f of F) f.at[1] -= window.ccDrop(f.at[0], f.at[2]); cc.kick(4);
  const ray = new THREE.Raycaster(), v2 = new THREE.Vector2(), hit = new THREE.Vector3();
  return { kinds: { gas: { label: 'Gas power plant', color: hex(GAS) }, sun: { label: 'Solar farm', color: hex(SUN) }, bat: { label: 'Battery', color: hex(BAT) }, grid: { label: 'Substation', color: hex(GRID) }, wind: { label: 'Wind farm', color: hex(WIND) }, out: { label: 'Power from outside', color: hex(SEA) } },
    labels: F.map(f => ({ at: f.at, t: f.t, f })),
    pick(x, y) { v2.set(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2); ray.setFromCamera(v2, cc.camera); let b = null, d = 1e12; for (const { f, s } of picks) if (ray.ray.intersectBox(s.geometry.boundingBox, hit)) { const q = hit.distanceTo(ray.ray.origin); if (q < d) { d = q; b = f; } } return b; },
    select(f) { street && street.only(f && f.grp != null ? f.grp : null); for (const p of picks) p.s.material.uniforms.on.value = f === p.f ? 1 : 0; cc.kick(3); },
    key: [['Solar', hex(SUN)], ['Gas', hex(GAS), s => s.near('gas')], ['Wind', hex(WIND), s => s.near('wind')], ['Battery', hex(BAT), s => s.near('bat', 15000)], ['High voltage', hex(GRID)], ['Street lines', hex(STREET)], ['Undersea cable', hex(SEA), s => s.sees(tie.spots(5))]] };
}
