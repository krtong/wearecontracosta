// Flooding: FEMA's flood zones laid on the ground, the buildings that stand in them, and creeks, channels and levees with the water moving the way
// the USGS says it flows. systems.js calls open() when Flooding is pressed; same shape as safety.js. Files are made by make_flood.py.
// sys/flood_zones.bin (gzip): u32 header length, header [{ o: [x, z], v: corners, i: indices }], int16 rows x, y, z, zone (1/4 m, 1/10 m, 1/4 m), then uint16 indices.
import { ground } from './terrain.js';
const FEMA = 'https://www.fema.gov/flood-zones', LAYER = 'https://www.fema.gov/flood-maps/national-flood-hazard-layer';
const ZONE = [
  ['Floodway', 0x7a2bff, 'The channel and the land beside it that must stay clear so a 100-year flood can pass.'],
  ['100-year flood', 0x1470ff, 'A flood with a 1% chance of coming in any year would cover this land.'],
  ['500-year flood', 0x5cc4ff, 'A flood with a 0.2% chance of coming in any year would cover this land.'],
  ['Behind a levee', 0xffb13d, 'FEMA counts on a levee to hold back the 100-year flood here. It could flood if the levee is overtopped or fails.'],
  ['Not studied', 0x9aa3ad, 'FEMA has not worked out the flood hazard here.']];
const WATER = [['Creek', 0x4fe3d0], ['Channel or ditch', 0x25e0a0], ['River or slough', 0xe8fbff], ['Delta levee', 0xffe14a], ['Storm drain', 0xff7ad9]];
const hex = c => '#' + c.toString(16).padStart(6, '0'), num = v => v.toLocaleString('en-US');
const get = async f => { const r = await fetch(f); if (!r.ok) throw Error(f + ' returned ' + r.status); return r; };

async function zones(g) {
  const cc = window.cc, { THREE } = cc, b = await new Response((await get('sys/flood_zones.bin')).body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); if (g.dead()) return () => null;
  const n = new DataView(b).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))); let at = 4 + n; const T = [], C = ZONE.map(z => new THREE.Color(z[1]));
  for (const h of head) { h.p = new Int16Array(b, at, h.v * 4); at += h.v * 8; } for (const h of head) { h.t = new Uint16Array(b, at, h.i); at += h.i * 2; }
  const K = Number(cc.curveK).toExponential(8), mat = g.keep(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { o: { value: new THREE.Vector3() }, hue: { value: C }, al: { value: .5 } },
    // pulled towards the eye, more from far away, so the sharper ground of the photo tiles doesn't cut into it
    vertexShader: `attribute vec4 q; uniform vec3 o; varying float vK; void main() { vec3 p = vec3(q.x * .25, q.y * .1, q.z * .25) + o; p.y += 1. - (p.x * p.x + p.z * p.z) * ${K}; vK = q.w; vec4 e = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * e;
      float d = length(e.xyz), b = clamp(d * .012, 5., 60.); vec4 z = projectionMatrix * vec4(e.xyz * (1. - b / max(b * 2., d)), 1.); gl_Position.z = z.z / z.w * gl_Position.w; }`,
    fragmentShader: `uniform vec3 hue[5]; uniform float al; varying float vK; void main() { gl_FragColor = vec4(hue[int(vK + .5)], al);\n#include <colorspace_fragment>\n }` }));
  for (const h of head) { const geo = g.keep(new THREE.BufferGeometry()); geo.setAttribute('position', new THREE.BufferAttribute(h.p, 4)); geo.setAttribute('q', geo.attributes.position); geo.setIndex(new THREE.BufferAttribute(h.t, 1));
    const c = new THREE.Vector3(h.o[0], 100, h.o[1]); geo.boundingSphere = new THREE.Sphere(c, 3600); const m = g.keep(mat.clone()); m.uniforms = { ...mat.uniforms, o: { value: new THREE.Vector3(h.o[0], 0, h.o[1]) } }; const s = new THREE.Mesh(geo, m); s.renderOrder = 3; g.root.add(s); T.push(h); }
  cc.kick(4);
  return (x, z) => { for (const h of T) { const a = (x - h.o[0]) * 4, c = (z - h.o[1]) * 4, p = h.p, t = h.t; if (Math.abs(a) > 11500 || Math.abs(c) > 11500) continue; // which zone a place on the ground is in
      for (let i = 0; i < t.length; i += 3) { const A = t[i] * 4, B = t[i + 1] * 4, D = t[i + 2] * 4, s = (i, j) => (p[j] - p[i]) * (c - p[i + 2]) - (p[j + 2] - p[i + 2]) * (a - p[i]), u = s(A, B), v = s(B, D), w = s(D, A); if (u >= 0 && v >= 0 && w >= 0 || u <= 0 && v <= 0 && w <= 0) return p[A + 3]; } } return null; };
}
// the place on the ground under a finger
function under(x, y) { const { camera, THREE } = window.cc, p = camera.position, d = new THREE.Vector3(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2, .5).unproject(camera).sub(p).normalize(); let t = 0, step = 20;
  for (let i = 0; i < 900 && t < 3e5; i++) { const a = p.x + d.x * t, c = p.z + d.z * t, h = p.y + d.y * t - ground(a, c); if (h <= 0) { if (step < 1) return [a, c]; t -= step; step /= 4; } else step = Math.max(step < 5 ? step : 5, Math.min(h * .5, 400)); t += step; } return null; }
export async function open(id, g) {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches, [info, homes, zoneAt] = await Promise.all([get('sys/flood.json').then(r => r.json()), get('sys/flood_homes.json').then(r => r.json()), zones(g),
    g.lines('sys/flood_lines.bin', { groups: WATER.map(w => w[1]), pulse: still ? null : { speed: 1.4, every: 5, tail: 1.1, gain: 1.7 }, base: .9, far: .35, width: [.6, .7, .9], metres: [1, 1.5, 2.5] })]);
  const near = new Map(), zoneOf = r => { let m = near.get(r.key); if (!m) { m = new Map(); (homes[r.key] || []).forEach((l, k) => { for (const i of l) m.set(i, k); }); near.set(r.key, m); } return m.get(r.i); };
  await g.city('sys/city', { value: r => { const k = zoneOf(r); return k == null ? null : ZONE[k][1]; }, fill: .75 });
  const city = c => { const [way, y100, y500, levee] = c.in, main = way + y100, pct = main / c.all * 100; return { id: 'c' + c.n, k: 'city', n: c.n, c: main ? hex(ZONE[1][1]) : '#8b9096', g: main < 1000 ? String(main) : (main / 1000).toFixed(1) + 'k', r: 11,
    m: `${num(main)} buildings in the 100-year flood zone`, s: `That is ${pct < 1 ? 'under 1' : Math.round(pct)}% of its ${num(c.all)} buildings, garages and sheds included.${y500 ? ` Another ${num(y500)} are in the 500-year zone.` : ''}${levee ? ` ${num(levee)} are behind a levee.` : ''}`, src: LAYER, srcn: 'FEMA flood maps', links: [['Buildings: Overture', 'https://docs.overturemaps.org/attribution/']] }; };
  const creek = ([n, x, z, mi], i) => ({ id: 'w' + i, k: 'water', n, c: hex(WATER[0][1]), close: 1, m: `${mi} miles mapped in the county`, src: 'https://www.usgs.gov/national-hydrography', srcn: 'USGS National Hydrography Dataset' });
  const lay = (f, x, z, up) => ({ at: [x, ground(x, z) + up, z], t: f.k === 'city' ? ' ' : f.n, f }), zone = { id: 'zone', k: 'zone', n: '' };
  return { kinds: { city: { label: 'Buildings in the flood zone', color: hex(ZONE[1][1]), dot: true }, water: { label: 'Waterway', color: hex(WATER[0][1]) }, zone: { label: 'Flood zone', color: hex(ZONE[1][1]) } }, select: () => {},
    labels: [...info.cities.filter(c => c.p).map(c => lay(city(c), ...c.p, 6)), ...info.water.map((w, i) => lay(creek(w, i), w[1], w[2], 4)), { at: [1e7, 0, 1e7], t: ' ', f: zone }], // the zone card has no place of its own
    pick: (x, y) => { const at = under(x, y), k = at && zoneAt(...at); if (k == null) return null; const d = info.panels.filter(p => at[0] >= p[2] && at[1] >= p[3] && at[0] <= p[4] && at[1] <= p[5]).map(p => p[1]).sort().pop();
      return { id: 'zone', card: { n: ZONE[k][0], col: hex(ZONE[k][1]), m: d ? `FEMA map in effect since ${new Date(d + 'T12:00').toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}` : '', s: ZONE[k][2], src: FEMA, srcn: 'What the zones mean', links: [['FEMA flood maps', LAYER]] } }; },
    key: [...ZONE.map(([l, c]) => [l, hex(c)]), ...WATER.map(([l, c]) => [l, hex(c)])] };
}
