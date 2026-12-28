// Zoom tiles: the top surface as a quadtree of 256 px photo tiles with 65 x 65 heights, sharper levels loading as you zoom in.
// Tile files come from build_zoom.py: tiles/{z}/{x}/{y}.jpg and .png, listed in tiles/manifest.json.
// The tiles are the county's top surface at every distance (index.html draws no whole-county ground mesh).
import { meldEdges } from './seams.js';
import { sheetStore } from './sheets.js';
// Weather uniforms for tile sets made without them (all off)
let WXOFF = null;
// The light on every History map: 2 pm on a clear mid-April day, the sun 51 degrees high from 232 degrees, a little warm, and the
// blue of the sky. The two add up to exactly 1 in red, green and blue on level ground, so a map's colors show there as they are in its
// picture; slopes toward the sun come out brighter and a touch warmer, slopes away from it darker and cooler. make_hist_light.py uses the same light.
const HSUN = 'vec3(-0.7070, 0.5577, 0.4349)', HSUNUP = '0.5577', HSUNC = 'vec3(0.8595, 0.835, 0.7974)', HSKYC = 'vec3(0.1405, 0.165, 0.2026)'; // toward the sun (east, up, south): 34 degrees high from 238 degrees, 3 pm by the sun at the equinox; shares of the light on level ground
export async function setupTiles({ THREE, model, camera, renderer, maskT, shadeT, meta, cx, cy, lite = false, base = 'tiles/', manP = null, maxLevel = 99, bounds = null, paint = null, water = false, allow = null, wx = null, fine = false, filesOf = null, lightT = null }) {
  // water: the History ground, lit as above. lightT: that light on 20 m ground (hist_light.jpg), for tiles too coarse to show the hills' shape
  // paint(key, z, x, y) may supply a texture plus either absolute relief or height offsets.
  let man;
  try { if (manP) man = await manP; else { const r = await fetch(base + 'manifest.json'); if (!r.ok) return null; man = await r.json(); } if (!man) return null; } catch (e) { return null; }
  // tiles may come one file each (tiles/{z}/{x}/{y}.jpg/.png) or bundled: levels 0-3 in one pack, deeper tiles by their level-3 ancestor
  const packs = new Map();
  // pack = one level of one level-3 area, so a pack holds only tiles the view is about to need; a picture-only set takes its heights from another set
  const packOf = key => { const [z, x, y] = key.split('/').map(Number); return z <= 3 ? 'top' : `3_${x >> (z - 3)}_${y >> (z - 3)}` + (man.area ? '' : '_' + z); };
  const pack = (dir, id) => { const k = dir + id; if (!packs.has(k)) packs.set(k, fetch(dir + 'p_' + id + '.json').then(r => r.json())); return packs.get(k); };
  const src = async (key, ext) => {
    if (!man.packs) return base + key + '.' + ext;
    const hdir = ext === 'png' && man.heights ? man.heights : base;
    const d = (await pack(hdir, packOf(key)))[key]; return `data:image/${ext === 'jpg' ? 'jpeg' : 'png'};base64,` + d[ext === 'jpg' ? 0 : 1];
  };
  // decoded off the drawing thread. As a bitmap a sheet can be let go the moment it is no longer needed (sheets.js): an image
  // element's 17 MB stayed until the browser got round to clearing it
  const loadImg = async u => { try { const r = await fetch(u); if (!r.ok) throw Error(u); return await createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); }
    catch (e) { const im = new Image(); im.src = u; await im.decode(); return im; } };
  // atlas sets (manifest atlas): one picture atlas p_<id>.webp and one lossless height atlas h_<id>.webp per level-3 area
  // and level (t_<z> for the top levels), tile (x, y) at its offset inside
  const idle = lite ? 3000 : 6000, tops = sheetStore({ max: 8, idle, load: f => loadImg(base + f) }), // the whole-county levels: the picture and heights of four
    atlases = sheetStore({ max: lite ? 2 : 6, idle, load: f => loadImg(base + f) }); // a deep level's picture unpacks to 64 MB
  // (willReadFrequently: cut on the processor. Otherwise the browser copies the whole 17 MB sheet to the graphics chip for each small tile)
  const cut = (im, i, j, w) => { const c = document.createElement('canvas'); c.width = c.height = w; c.getContext('2d', { willReadFrequently: true }).drawImage(im, i * w, j * w, w, w, 0, 0, w, w); return c; };
  // Small photo files (manifest fine: { from, levels, skip }): from level `from` up, f_<z>_<x>_<y>.avif holds 8 x 8 tiles, so a
  // close view fetches little. Past the set's own last level the ground is that level's heights, drawn as a smooth surface.
  // skip lists last-level tiles that are all open water. Only a set made with fine: true draws the levels past the set's own.
  const FINE = man.atlas && man.fine || null, BASE = man.levels, SKIP = new Set(FINE ? FINE.skip : []);
  const parent = key => { const [z, x, y] = key.split('/').map(Number), k = Math.max(z - BASE, 0); return `${z - k}/${x >> k}/${y >> k}`; };
  const isFine = key => +key.split('/')[0] > BASE, small = z => FINE && z >= FINE.from;
  const landFile = (z, x, y) => `h_3_${x >> z - 3}_${y >> z - 3}_${z}.webp`, photoFile = (z, x, y) => `f_${z}_${x >> 3}_${y >> 3}.avif`;
  const recent = (m, id, max, make) => { let v = m.get(id); if (v) m.delete(id); else { v = make(); v.catch(() => m.delete(id)); } m.set(id, v); while (m.size > max) { const k = m.keys().next().value; m.delete(k); } return v; };
  const sheets = sheetStore({ max: lite ? 4 : 16, idle, load: f => loadImg(base + f) }), landSheets = sheetStore({ max: lite ? 2 : 6, idle, load: f => loadImg(base + f) }), lands = new Map();
  const landOf = key => recent(lands, key, lite ? 24 : 96, async () => {
    const [z, x, y] = key.split('/').map(Number), sh = z - 3, lf = landFile(z, x, y), got = await landSheets.take([lf]); let c;
    try { const im = got.get(lf); if (!im) throw Error(lf); c = cut(im, x - ((x >> sh) << sh), y - ((y >> sh) << sh), man.nv); } finally { got.done(); }
    const d = pixels(c), h = new Float32Array(man.nv * man.nv); for (let i = 0; i < h.length; i++) h[i] = (d[i * 4] * 256 + d[i * 4 + 1]) / 50 - 60; return h; });
  const smooth = (h, x0, y0, step) => { // Catmull-Rom through the heights: rows first, then columns. Neighbors share their edge points, so edges meet
    const n = man.nv, at = (a, o, s, u) => { const i = Math.min(n - 2, Math.floor(u)), f = u - i, g = k => a[o + s * k], b = g(i), c = g(i + 1), p = i ? g(i - 1) : 2 * b - c, q = i < n - 2 ? g(i + 2) : 2 * c - b; return b + .5 * f * (c - p + f * (2 * p - 5 * b + 4 * c - q + f * (3 * (b - c) + q - p))); };
    const t = new Float32Array(n * n), o = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) t[j * n + i] = at(h, j * n, 1, x0 + i * step);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) o[j * n + i] = at(t, i, n, y0 + j * step); return o; };
  const finePair = async key => { const [z, x, y] = key.split('/').map(Number), k = Math.max(z - BASE, 0), m = (1 << k) - 1, id = photoFile(z, x, y);
    // the pictures of the tiles around it, so the edges meet: from the same sheet, and at the closest level from the next sheet too
    const around = [-1, 0, 1].flatMap(dy => [-1, 0, 1].map(dx => [x + dx, y + dy]));
    // only where a tile can be seen enlarged: the last two levels, and any tile with nothing sharper under it
    const close = z > LMAX - 2 || !has(`${z + 1}/${2 * x}/${2 * y}`) || !has(`${z + 1}/${2 * x + 1}/${2 * y + 1}`);
    const next = !close || z < LMAX ? [] : [...new Set(around.filter(([i, j]) => has(`${z}/${i}/${j}`)).map(([i, j]) => photoFile(z, i, j)))].filter(f => f !== id);
    const step = 1 / (1 << k), side = (man.nv - 1) * step, h = await landOf(parent(key)), near = await sheets.take([id, ...next]); let pic;
    try { const p = near.get(id); if (!p) throw Error(id); await turn(); pic = cut(p, x & 7, y & 7, man.px);
      if (close) meldEdges(pic.getContext('2d'), man.px, (dx, dy) => { const i = x + dx, j = y + dy, im = has(`${z}/${i}/${j}`) && near.get(photoFile(z, i, j)); return im ? { im, sx: (i & 7) * man.px, sy: (j & 7) * man.px } : null; });
    } finally { near.done(); }
    const land = (h, x, y) => k ? smooth(h, (x & m) * side, (y & m) * side, step) : h, n = man.nv, own = k ? land(h, x, y) : h.slice();
    // the neighbours' first heights past each edge, so the slope there (its light and shadow) is the same from both sides
    if (close) own.past = await Promise.all([[-1, 0], [1, 0], [0, -1], [0, 1]].map(async ([dx, dy]) => { const i = x + dx, j = y + dy, q = `${z}/${i}/${j}`; if (!has(q)) return null;
      const there = await landOf(parent(q)).catch(() => null); if (!there) return null; const t = land(there, i, j), out = new Float32Array(n);
      for (let e = 0; e < n; e++) out[e] = dx ? t[e * n + (dx < 0 ? n - 2 : 1)] : t[(dy < 0 ? n - 2 : 1) * n + e]; return out; }));
    return [own, pic]; };
  const pair = async key => {
    if (small(+key.split('/')[0])) return finePair(key);
    if (!man.atlas) return Promise.all([src(key, 'png').then(loadImg), src(key, 'jpg').then(loadImg)]);
    const [z, x, y] = key.split('/').map(Number), sh = Math.max(z - 3, 0), id = z <= 3 ? 't_' + z : `3_${x >> sh}_${y >> sh}_${z}`;
    const ox = z <= 3 ? 0 : (x >> sh) << sh, oy = z <= 3 ? 0 : (y >> sh) << sh, hf = 'h_' + id + '.webp', pf = 'p_' + id + '.webp', got = await (z <= 3 ? tops : atlases).take([hf, pf]);
    try { const h = got.get(hf), p = got.get(pf); if (!h || !p) throw Error(id); await turn(); // cutting a tile out of its atlas is part of the per-frame share too
      return [cut(h, x - ox, y - oy, man.nv), cut(p, x - ox, y - oy, man.px)]; } finally { got.done(); }
  };
  if (!WXOFF) WXOFF = { on: { value: 0 }, lit: { value: null }, cloud: { value: null }, night: { value: null }, streets: { value: null }, sbox: { value: new THREE.Vector4(0, 0, 1, 1) }, nk: { value: 0 }, rwOn: { value: 0 }, rwR: { value: 0 }, rwC: { value: Array.from({ length: 32 }, () => new THREE.Vector3()) }, box: { value: new THREE.Vector4(0, 0, 1, 1) }, dir: { value: new THREE.Vector3(0, 1, 0) }, h: { value: 0 }, k: { value: 0 } };
  const { s0: S0, nv: NV, x0: X0, y1: Y1 } = man, LMAX = Math.min(FINE && fine ? FINE.levels : BASE, maxLevel);
  const W = meta.x1 - meta.x0, H = meta.y1 - meta.y0;
  const group = new THREE.Group(); group.visible = false; model.add(group);
  const has = k => (FINE && isFine(k) ? parent(k) in man.tiles && !SKIP.has(parent(k)) : k in man.tiles) && (!allow || allow(k)); // allow: a set may stop short of the finest level except where it has detail
  const SKIRT = true; // the tiles are the whole top surface: skirts hide cracks between levels
  const cache = new Map(); // key -> { mesh, state: 'loading'|'ready'|'failed', used }
  let drawE = [], frame = 0, active = false, inflight = 0, fresh = 0, gen = 0;
  // Hold the previous view until all visible tiles are ready, then crossfade the entire map.
  const FADE = 1500;
  let hold = null, holdS = new Map(), holdT = 0, fadeMs = FADE, outgoing = [];
  const MAXQ = lite ? 4 : 16, SHARP = 1.0, KEEP = lite ? 180 : 250, RESTKEEP = lite ? 100 : 160; // phones: about 60 MB of tile pictures at most // phones: fewer parallel loads and a smaller cache, same sharpness
  const queue = [], PR = Math.min(devicePixelRatio, 2);

  // Every map's colors reach the screen as they are in its pictures: only light and shadow change them, never saturation or a tint.
  const SHADE = 'texture2D(cShade, vMaskUv).r * 1.4'; // the hill shadows, about 1 on level ground
  // today's photo has no picture in one rectangle of open water off Point Pinole (west of 554,630, north of 4,206,280, UTM 10N).
  // This is that rectangle in county uv, with 330 m of the open water around it for the part-black edge dots of the far levels
  const GAP = `vMaskUv.x < ${((554960 - meta.x0) / W).toFixed(5)} && vMaskUv.y > ${((4205950 - meta.y0) / H).toFixed(5)}`;

  // Trees stand up from the 3D ground where a picture has its own shade (cOwn). The picture looks straight down, so on a crown's steep side one dot would run
  // down it as a streak. There the dot is read from a spot that shifts with height, and leaf clusters worked out in three dimensions break it up.
  const LEAFFN = `float lh(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
  float ln(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec2 e = vec2(0.0, 1.0); return mix(mix(mix(lh(i), lh(i + e.yxx), f.x), mix(lh(i + e.xyx), lh(i + e.yyx), f.x), f.y), mix(mix(lh(i + e.xxy), lh(i + e.yxy), f.x), mix(lh(i + e.xyy), lh(i + e.yyy), f.x), f.y), f.z); }`;
  const LEAFFS = `if (cTall > 0.5) { vec3 dx = dFdx(vWxP), dy = dFdy(vWxP), gn = cross(dx, dy); float steep = 1.0 - smoothstep(0.6, 0.94, abs(gn.y) / max(length(gn), 1e-6)), step1 = max(length(dx), length(dy)); vec3 c0 = diffuseColor.rgb;
  float side1 = steep * (1.0 - smoothstep(1.2, 4.0, step1)), leafy = smoothstep(0.84, 0.96, c0.g / max(c0.r, 0.001)) * side1;
  if (side1 > 0.02) { vec3 p = mod(vWxP, 4096.0); vec2 out1 = gn.xz * sign(gn.y), off = -out1 / max(length(out1), 1e-6) * 1.3 + (vec2(ln(p / 1.9), ln(p / 1.9 + 71.0)) - 0.5) * 1.8; // read from further in on the crown, never from the ground beside it
    vec3 c1 = texture2D(map, vMapUv + vec2(off.x, -off.y) / cSide).rgb; leafy = max(leafy, smoothstep(0.84, 0.96, c1.g / max(c1.r, 0.001)) * side1);
    float near1 = 1.0 - smoothstep(0.35, 1.1, step1), near2 = 1.0 - smoothstep(0.25, 0.75, step1), tuft = 0.0; vec3 up = vec3(-0.7070, 0.5577, 0.4349);
    // leaf clusters in two sizes, each lighter toward the sun and darker behind and between
    if (near1 > 0.0) { float a = ln(p / 0.9 + 13.0), d = ln(p / 3.1 + 43.0); tuft += near1 * ((a - 0.5) * 0.7 + (a - ln((p + up * 0.45) / 0.9 + 13.0)) * 1.6 + (d - ln((p + up * 1.2) / 3.1 + 43.0)) * 1.2); } if (near2 > 0.0) { float b = ln(p / 0.5 + 29.0); tuft += near2 * ((b - 0.5) * 0.7 + (b - ln((p + up * 0.22) / 0.5 + 29.0)) * 1.5); } diffuseColor.rgb = mix(c0, c1, side1) * mix(1.0, clamp(1.0 + 1.35 * tuft, 0.18, 2.1), leafy); } }`;
  // one material per tile (own photo), sharing the county mask so tiles stop at the county line
  const makeMat = (tex, shaded, look = 0, ink = null, far = 0, level = 1, own = 0) => { // ink: a picture of map lines and colors laid over the ground, its colors already multiplied by its alpha. far: 1 takes the light from lightT. level: the light on level ground. own: 1 for pictures that hold all their light and shade
    const m = new THREE.MeshStandardMaterial({ map: tex, roughness: 1, metalness: 0, side: THREE.DoubleSide });
    const quad = m.userData.quad = { value: new THREE.Vector4() }; // how much of each quarter finer tiles draw (0 to 1)
    const come = m.userData.come = { value: 1 }; // how far this tile has dissolved in over the coarser one
    m.userData.side = { value: 1 }; m.userData.tall = { value: 0 }; // meters across; 1 where trees stand up in the tile's heights
    m.onBeforeCompile = sh => {
      sh.uniforms.cSide = m.userData.side; sh.uniforms.cTall = m.userData.tall;
      sh.uniforms.cMask = { value: maskT }; sh.uniforms.cQuad = quad; sh.uniforms.cCome = come; if (water) { sh.uniforms.cLook = { value: look }; sh.uniforms.cFar = { value: far }; sh.uniforms.cLevel = { value: level }; sh.uniforms.cOwn = { value: own }; sh.uniforms.cLight = { value: lightT || shadeT }; } if (ink) sh.uniforms.cInk = { value: ink }; sh.uniforms.cShade = { value: shadeT };
      // Weather tab (weather.js): real sun or moon light, cast shadows of the hills and the clouds' shadows; off elsewhere
      const X0w = wx || WXOFF; sh.uniforms.cWxOn = X0w.on; sh.uniforms.cWxLit = X0w.lit; sh.uniforms.cWxCloud = X0w.cloud; sh.uniforms.cWxBox = X0w.box; sh.uniforms.cWxSun = X0w.dir; sh.uniforms.cWxH = X0w.h; sh.uniforms.cWxK = X0w.k; sh.uniforms.cWxN = X0w.night || WXOFF.night; sh.uniforms.cWxS = X0w.streets || WXOFF.streets; sh.uniforms.cWxSB = X0w.sbox || WXOFF.sbox; sh.uniforms.cWxNk = X0w.nk || WXOFF.nk; sh.uniforms.cRwOn = X0w.rwOn || WXOFF.rwOn; sh.uniforms.cRwR = X0w.rwR || WXOFF.rwR; sh.uniforms.cRwC = X0w.rwC || WXOFF.rwC;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vMaskUv; varying vec3 vWxP;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>\nvWxP = (modelMatrix * vec4(position, 1.0)).xyz; vMaskUv = vec2((position.x + ${cx.toFixed(1)}) / ${W.toFixed(1)}, 1.0 - (position.z + ${cy.toFixed(1)}) / ${H.toFixed(1)});`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D cMask; uniform vec4 cQuad; uniform float cCome; uniform sampler2D cShade; varying vec2 vMaskUv;\nuniform float cWxOn, cWxH, cWxK, cWxNk, cRwOn, cRwR; uniform vec3 cRwC[32]; uniform sampler2D cWxLit, cWxCloud, cWxN, cWxS; uniform vec4 cWxBox, cWxSB; uniform vec3 cWxSun; varying vec3 vWxP;' + (water ? 'uniform float cLook, cFar, cLevel, cOwn, cSide, cTall; uniform sampler2D cLight;\n' + LEAFFN : '') + (ink ? 'uniform sampler2D cInk;' : ''))
        .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (texture2D(cMask, vMaskUv).r < 0.5) discard;\n{ vec2 qs = step(0.5, vMapUv); float dq = mix(mix(cQuad.z, cQuad.w, qs.x), mix(cQuad.x, cQuad.y, qs.x), qs.y), dn = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))); if (dn < dq || dn >= cCome) discard; }')
        // the photo's missing rectangle (black) takes a plain bay-water colour like the photo's nearby water; nothing outside it is changed
        .replace('#include <map_fragment>', '#include <map_fragment>\n' + (water ? 'if (cLook < 0.0 && ' : 'if (') + GAP + ') { float nd = 1.0 - clamp(max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)) / 0.2, 0.0, 1.0); diffuseColor.rgb += vec3(0.37, 0.5, 0.44) * nd; }\n' /* in History only on today's photo (cLook -1); edge texels, part black, get only the missing part added, so no dark seam */ + (shaded || water ? '' : 'diffuseColor.rgb *= mix(' + SHADE + ', 1.0, cWxOn);') + (water ?
          // picture alpha = water code: bay < 0.75, creek ~0.784, land 1 (glossy water with the sky reflected, as hist_ground.js had it)
          // (so the drawn alpha is the material's opacity, not the picture's: a fading tile of a map change thins out)
          '\n' + LEAFFS + '\nfloat bay = clamp((0.75 - sampledDiffuseColor.a) * 4.0, 0.0, 1.0); float river = clamp(1.0 - abs(sampledDiffuseColor.a - 0.784) * 8.0, 0.0, 1.0) * (1.0 - bay); diffuseColor.a = opacity;' + (ink ? '\nvec4 ink = texture2D(cInk, vMapUv); diffuseColor.rgb = diffuseColor.rgb * (1.0 - ink.a) + ink.rgb;' : '') :
          // History rewind (weather.js): today's map is kept only inside circles around each town's centre that shrink
          // as time runs back, so the old map shows first in the open country and last in the town centres
          '\nif (cRwOn > 0.0) { float rm = 0.0; for (int i = 0; i < 32; i++) { vec3 rc = cRwC[i]; if (rc.z <= 0.0) continue; float rr = cRwR * rc.z; float dd = length(vWxP.xz - rc.xy); rm = max(rm, 1.0 - smoothstep(rr * 0.05, rr * 1.3 + 1.0, dd)); } diffuseColor.a *= mix(1.0, rm, cRwOn); }'))
        // The vertical edge strips inherit the upward normals of the land.
        // Reversing those on their inner faces leaves a black dotted grid.
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>' + '\nif (!gl_FrontFacing) normal = -normal;')
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + (water ? 'reflectedLight.directSpecular *= max(bay, river); reflectedLight.indirectSpecular *= max(bay, river);\n' /* dry ground in History has no shine: it laid a gray veil over dark soil and trees */ : '') + WXFS + (water ? HISTFS : ''))
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>' + (water ? '\nfloat fres = 0.88 * pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 4.0); totalEmissiveRadiance += bay * fres * vec3(0.30, 0.42, 0.55) * (1.0 - 0.55 * max(cLook, 0.0));' : ''))
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>' + (water ? '\nroughnessFactor = mix(mix(roughnessFactor, 0.08, bay), 0.4, river);' : '')); // some tile sets carry the shading in their pictures
    };
    m.customProgramCacheKey = () => 'cc-tile' + (shaded ? '-s' : '') + (water ? '-w' : '') + (ink ? '-i' : '');
    return m;
  };

  // Weather: lit = this view's light picture in county uv (r = sun/moon not hidden by the hills, g = open sky), cloud = cloud
  // cover from the satellite over box (x, z, width, depth in scene metres), dir = toward the light, h = cloud layer height.
  // The light reaching the ground passes the cloud layer where the ray toward the sun crosses it, so cloud shadows move with the sun.
  const WXFS = `if (cWxOn > 0.0) { vec4 wl = texture2D(cWxLit, vMaskUv); float dh = max(cWxH - vWxP.y, 0.0);
  vec2 q = vWxP.xz + cWxSun.xz / max(cWxSun.y, 0.06) * dh; vec2 cu = (q - cWxBox.xy) / cWxBox.zw;
  float cd = (cu.x > 0.0 && cu.y > 0.0 && cu.x < 1.0 && cu.y < 1.0) ? texture2D(cWxCloud, cu).r : 0.0;
  float sv = mix(1.0, wl.r * (1.0 - cWxK * cd), cWxOn); reflectedLight.directDiffuse *= sv; reflectedLight.directSpecular *= sv; reflectedLight.indirectDiffuse *= mix(1.0, wl.g, cWxOn);
  if (cWxNk > 0.0) { vec2 nu = (vWxP.xz - cWxBox.xy) / cWxBox.zw; float nl = texture2D(cWxN, nu).r; vec3 pc = diffuseColor.rgb; float lu = dot(pc, vec3(0.3, 0.59, 0.11)), sa = max(pc.r, max(pc.g, pc.b)) - min(pc.r, min(pc.g, pc.b)); vec2 su = (vWxP.xz - cWxSB.xy) / cWxSB.zw; float rm = (su.x < 0.0 || su.x > 1.0 || su.y < 0.0 || su.y > 1.0) ? 0.0 : texture2D(cWxS, su).r; float lit = smoothstep(0.22, 0.6, lu) * (1.0 - smoothstep(0.04, 0.16, sa)) * rm; float lr = fract(sin(dot(floor(vWxP.xz / 90.0), vec2(12.9898, 78.233))) * 43758.5453); /* each 90 m of street has its own photocell level (weather.js lampsOn) */ totalEmissiveRadiance += (vec3(1.0, 0.72, 0.4) * lit * pow(nl, 1.3) * 1.4) * smoothstep(lr * 0.9, lr * 0.9 + 0.1, cWxNk) * cWxOn; } }`;
  // History: its own fixed light in place of the page's, handing over to the Weather light while the rewind runs
  const HISTFS = `\n{ vec3 hn = inverseTransformDirection(normal, viewMatrix); float hs = max(dot(hn, ${HSUN}), 0.0) / ${HSUNUP}, hk = 0.5 + 0.5 * hn.y;
  if (cFar > 0.0) { float hl = texture2D(cLight, vMaskUv).r * 1.5; hs = max(hl - 0.165, 0.0) / 0.835; hk = min(hl / 0.165, 1.0); }
  // Pictures with their own shade (cOwn) hold the whole light, worked out on the 1.25 m survey: the 3D ground, which is coarser, then only says how much of it is warm sun and how much blue sky
  vec3 hc = ${HSUNC} * hs + ${HSKYC} * hk; if (cOwn > 0.5) hc /= dot(hc, vec3(0.2126, 0.7152, 0.0722));
  reflectedLight.directDiffuse = mix(diffuseColor.rgb * cLevel * hc, reflectedLight.directDiffuse, cWxOn); reflectedLight.indirectDiffuse *= cWxOn; }`;
  // night: the towns' lights from space (NASA Black Marble, weather.js), switched on from sunset to sunrise; the glow sits on the
  // photo's grey street pixels (bright, unsaturated), only on roads (lights/mask_*.webp: Census TIGER 2024 roads widened by class,
  // Overture Maps building outlines cut out, so roofs, farmland and hills stay dark). a coloured-in look, not a night photo
  const box = (z, x, y) => { const S = S0 / 2 ** z, w = X0 + x * S, n = Y1 - y * S; return { S, x0: w - meta.x0 - cx, z0: (meta.y1 - n) - cy }; };

  const pixels = im => { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0); const d = g.getImageData(0, 0, im.width, im.height).data; c.width = c.height = 1; if (im.getContext) im.width = im.height = 1; return d; };

  const shapes = new Map(); // texture places and triangles by vertices per side, shared by all tiles with that many
  // pt.nv: a picture that brings its own heights may bring more of them than the set's tiles have (the 1500s ground does)
  const NOPAST = [];
  const build = (z, x, y, hIm, img, pt = null) => {
    const NV = pt?.nv || man.nv, { S, x0, z0 } = box(z, x, y), sp = S / (NV - 1), own = pt?.height || (hIm instanceof Float32Array ? hIm : null), hp = own ? null : pixels(hIm), N = NV * NV, past = !pt?.height && own?.past;
    const shift = !!own && !pt?.height && !!pt?.dz, h = shift ? own.slice() : own || new Float32Array(N); // a copy: other years share the stored heights
    if (hp) for (let i = 0; i < N; i++) h[i] = (hp[i * 4] * 256 + hp[i * 4 + 1]) / 50 - 60 + (pt && pt.dz ? pt.dz[i] : 0);
    if (shift) for (let i = 0; i < N; i++) h[i] += pt.dz[i]; // the old ground, where a year's map changes it
    const sk = Math.max(4, S / 30), nE = 4 * NV, P = new Float32Array((N + nE) * 3), sh = shapes.get(NV), U = sh ? null : new Float32Array((N + nE) * 2), Nn = new Float32Array((N + nE) * 3);
    for (let j = 0; j < NV; j++) for (let i = 0; i < NV; i++) {
      const k = j * NV + i; P[k * 3] = x0 + i * sp; P[k * 3 + 1] = h[k]; P[k * 3 + 2] = z0 + j * sp; if (U) U[k * 2] = (0.5 + 255 * i / (NV - 1)) / 256; if (U) U[k * 2 + 1] = 1 - (0.5 + 255 * j / (NV - 1)) / 256; // texel centres at the edges, so no bleed
      if (pt?.normal) continue;
      const hl = h[j * NV + Math.max(i - 1, 0)], hr = h[j * NV + Math.min(i + 1, NV - 1)], hu = h[Math.max(j - 1, 0) * NV + i], hd = h[Math.min(j + 1, NV - 1) * NV + i];
      let dx = (hr - hl) / (sp * ((i > 0) + (i < NV - 1))), dz = (hd - hu) / (sp * ((j > 0) + (j < NV - 1)));
      if (past) { const [l, r, u, d] = past, [L, R, U, D] = shift && pt.dzPast || NOPAST; // on an edge: across it, on the ground as drawn on both sides (the old ground where a year's map changes it)
        if (!i && l) dx = (h[k + 1] - l[j] - (L?.[j] || 0)) / (2 * sp); else if (i === NV - 1 && r) dx = (r[j] + (R?.[j] || 0) - h[k - 1]) / (2 * sp);
        if (!j && u) dz = (h[k + NV] - u[i] - (U?.[i] || 0)) / (2 * sp); else if (j === NV - 1 && d) dz = (d[i] + (D?.[i] || 0) - h[k - NV]) / (2 * sp); }
      const L = Math.hypot(dx, 1, dz); Nn[k * 3] = -dx / L; Nn[k * 3 + 1] = 1 / L; Nn[k * 3 + 2] = -dz / L;
    }
    if (pt?.normal) Nn.set(pt.normal);
    // skirts: a short wall hanging from each edge hides cracks against neighbours at other levels
    const edge = []; for (let i = 0; i < NV; i++) edge.push(i); for (let j = 0; j < NV; j++) edge.push(j * NV + NV - 1);
    for (let i = NV - 1; i >= 0; i--) edge.push((NV - 1) * NV + i); for (let j = NV - 1; j >= 0; j--) edge.push(j * NV);
    edge.forEach((k, e) => { const v = N + e; P[v * 3] = P[k * 3]; P[v * 3 + 1] = P[k * 3 + 1] - sk; P[v * 3 + 2] = P[k * 3 + 2]; /* straight down, so it fills any crack against a neighbour at another level */ if (U) { U[v * 2] = U[k * 2]; U[v * 2 + 1] = U[k * 2 + 1]; } Nn.set(Nn.subarray(k * 3, k * 3 + 3), v * 3); });
    if (U) {
    const I = new (N + nE > 65535 ? Uint32Array : Uint16Array)((NV - 1) * (NV - 1) * 6 + nE * 6); let t = 0;
    for (let j = 0; j < NV - 1; j++) for (let i = 0; i < NV - 1; i++) { const a = j * NV + i, b = a + 1, d = a + NV, f = d + 1; I[t++] = a; I[t++] = d; I[t++] = b; I[t++] = b; I[t++] = d; I[t++] = f; } // same winding as the 20 m surface: up normals face front
    for (let e = 0; e < (SKIRT ? nE - 1 : 0); e++) { const a = edge[e], b = edge[e + 1], c = N + e, d = N + e + 1; I[t++] = a; I[t++] = b; I[t++] = c; I[t++] = c; I[t++] = b; I[t++] = d; }
    shapes.set(NV, { uv: new THREE.BufferAttribute(U, 2), index: new THREE.BufferAttribute(I.subarray(0, t), 1) }); } // the same for every tile, so there is one of each
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('uv', shapes.get(NV).uv); const N16 = new Int16Array(Nn.length / 3 * 4); for (let i = 0, k = 0; i < Nn.length; i += 3, k += 4) for (let j = 0; j < 3; j++) N16[k + j] = Math.round(Nn[i + j] * 32767); const nA = new THREE.BufferAttribute(N16, 4, true); /* a third less memory than full numbers, and no visible difference */ nA.onUpload(function () { this.array = null; }); g.setAttribute('normal', nA);
    g.setIndex(shapes.get(NV).index); g.computeBoundingSphere(); g.computeBoundingBox();
    g.boundingSphere.radius += maxDrop(x0, z0, S);
    let tex; if (pt) tex = pt.tex; else { tex = new THREE.Texture(img); tex.flipY = true; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; tex.needsUpdate = true; }
    tex.onUpdate = () => { const im = tex.image; if (im && im.getContext) im.width = im.height = 1; else if (im && im.data) im.data = null; }; // once on the GPU, drop the CPU copy (memory)
    const mesh = new THREE.Mesh(g, makeMat(tex, man.shaded || !!pt?.height, pt ? (pt.look ? 1 : 0) : -1, pt?.ink, lightT && sp >= 20 && !pt?.ownShade ? 1 : 0, pt?.paper ? 0.8 : pt?.level || 1, pt?.ownLight ? 1 : 0)); // level: how light a map is shown beside today's photo, the same for every color. white paper gets a little less light, or its sunny slopes could not show brighter // -1: no painted picture, today's photo
    mesh.material.userData.side.value = S; mesh.material.userData.tall.value = pt?.tall || pt?.ownLight ? 1 : 0; mesh.userData.earlyRelief = !!pt?.height; mesh.userData.ink = pt?.ink; mesh.userData.nv = NV;
    mesh.visible = false;  mesh.matrixAutoUpdate = false; group.add(mesh); return mesh;
  };

  const fadeOld = (m, ms) => { const t = m.material; t.transparent = true; t.depthWrite = false; t.polygonOffset = true; t.polygonOffsetFactor = -1; t.polygonOffsetUnits = -4; t.needsUpdate = true;
    outgoing.push({ m, t0: performance.now(), ms }); };
  const kill = m => { m.visible = false; group.remove(m); m.geometry.deleteAttribute('uv'); m.geometry.setIndex(null); m.geometry.dispose(); m.material.map.dispose(); m.userData.ink?.dispose(); m.material.dispose(); };
  const load = (key, pre = false, px = 0) => {
    if (cache.has(key)) return; cache.set(key, { state: 'queued', used: frame, pre, px }); queue.push(key);
  };
  // Limit tile uploads per frame during zooms.
  const waiting = [], PER = bounds ? (lite ? 2 : 3) : (lite ? 1 : 2), PERH = lite ? 3 : 8, turn = () => new Promise(r => waiting.push(r));
  const pump = () => {
    const pri = k => { const c = cache.get(k); return (c && c.pre ? 1e9 : 0) - (c && c.px || 0); }; queue.sort((a, b) => pri(a) - pri(b)); // the blurriest ground on screen first (biggest there), so what is close by turns sharp before the hills on the horizon; look-ahead tiles last
    while (inflight < MAXQ && queue.length) {
      const key = queue.shift(), c = cache.get(key); if (!c || frame - c.used > 30) { if (c && c.mesh) { c.re = false; continue; } cache.delete(key); continue; }
      if (c.state === 'loading') continue; // asked for twice (dropped from the list and wanted again): it is already on its way
      const re = !!c.mesh; c.re = false; if (re && c.gen === gen) continue; if (!re) c.state = 'loading'; inflight++;
      const [z, x, y] = key.split('/').map(Number);
      const g0 = gen;
      (paint ? paint(key, z, x, y) : Promise.resolve(null))
        .then(async pt => {
          const [hIm, img] = pt?.height ? [null, null] : await pair(key);
          if (!man.atlas || paint) await turn();
          const cc = cache.get(key);
          if (cc !== c) { pt?.tex.dispose(); return; }
          const m = build(z, x, y, hIm, img, pt); m.userData.ccTile = key; fresh++;
          if (cc.mesh) { if (g0 < cc.gen || (cc.next && cc.next.gen > g0)) kill(m); else { if (cc.next) kill(cc.next.mesh); cc.next = { mesh: m, gen: g0 }; } } // repainted: held until every tile on screen has its new picture, then all switch together
          else { cc.mesh = m; cc.gen = g0; cc.state = 'ready'; } })
        .catch(() => { const cc = cache.get(key); if (cc === c) { cc.state = cc.mesh ? 'ready' : 'failed'; cc.bad = gen; cc.failT = performance.now(); } }) // a repaint that failed keeps its old picture rather than hold the whole change up
        .finally(() => { inflight--; });
    }
  };

  const frustum = new THREE.Frustum(), pm = new THREE.Matrix4(), bb = new THREE.Box3();
  // The shader lowers the vertices. Include the most distant corner in
  // both the tile traversal and Three.js's own visibility check.
  function maxDrop(x0, z0, S) {
    return window.ccDrop?.(Math.max(Math.abs(x0), Math.abs(x0 + S)),
                          Math.max(Math.abs(z0), Math.abs(z0 + S))) ?? 0;
  }
  function inView(key, { S, x0, z0 }, view = frustum) {
    const [lo, hi] = bounds?.[key] || bounds?.[parent(key)] || man.tiles[key] || man.tiles[parent(key)];
    bb.min.set(x0, lo - S / 30 - maxDrop(x0, z0, S), z0);
    bb.max.set(x0 + S, hi, z0 + S);
    return view.intersectsBox(bb);
  }
  let focalPixels = 0;
  // A sharper tile that arrives while its coarser one is on screen dissolves in over it, so nothing snaps into place.
  const COME = 300, NONE = [0, 0, 0, 0];
  const comeOf = c => c.at ? Math.min(1, (performance.now() - c.at) / COME) : 1;
  const visit = (z, x, y, draw, up = null, quarter = 0) => {
    const key = `${z}/${x}/${y}`; if (!has(key)) return true;
    const area = box(z, x, y), S = area.S;
    if (!inView(key, area)) return true;
    const c = cache.get(key); if (c) { c.used = frame; c.pre = false; }
    const ready = c && c.state === 'ready';
    if (ready && c.gen !== gen && !c.re && !(c.next && c.next.gen === gen)) { c.re = true; c.state = 'ready'; queue.push(key); }
    if (ready && c.at === undefined) c.at = up && up.mesh && up.mesh.visible && group.visible && !hold && !window.ccLoading && !((up.quad || NONE)[quarter] > 0) ? performance.now() : 0;
    const coming = ready && comeOf(c) < 1; if (coming) fresh++;
    const d = Math.max(bb.distanceToPoint(camera.position), 1);
    const pixels = S / d * focalPixels; // tile's width on screen
    if (!c) load(key, false, pixels); else c.px = pixels;
    const kids = z < LMAX ? [[2 * x, 2 * y], [2 * x + 1, 2 * y], [2 * x, 2 * y + 1], [2 * x + 1, 2 * y + 1]].filter(([a, b]) => has(`${z + 1}/${a}/${b}`)) : [];
    // A narrow view can cross a tile corner. Only wait on children that
    // actually intersect the frustum, retaining the parent until they arrive.
    const refine = kids.length > 0 && pixels > 256 * SHARP; // no finer tiles here (or not allowed): this tile is drawn
    if (refine) {
      const visible = bounds ? kids.filter(([a, b]) => inView((z + 1) + '/' + a + '/' + b, box(z + 1, a, b))) : kids;
      // Each quarter turns sharp on its own. A finer tile still loading leaves only its own quarter to this one,
      // so moving the map never drops ground that is already sharp back to a blurry picture.
      let left = 0; const covered = [0, 0, 0, 0];
      for (const [a, b] of visible) {
        const kk = `${z + 1}/${a}/${b}`, cc = cache.get(kk), n = draw.length;
        if (!cc) load(kk, false, pixels / 2); else { cc.used = frame; cc.pre = false; if (cc.state === 'failed' && performance.now() - cc.failT > 2000) { cache.delete(kk); load(kk, false, pixels / 2); } } // a tile that failed is asked for again
        const q = a - 2 * x + 2 * (b - 2 * y);
        if (coming) { left++; continue; } // this tile finishes dissolving in before finer ones start
        if (visit(z + 1, a, b, draw, ready ? c : null, q)) { const now = cache.get(kk), k = now && now.state === 'ready' ? comeOf(now) : 1; covered[q] = k; if (k < 1) left++; } else { left++; if (ready) draw.length = drawE.length = n; }
      }
      if (!left) return true;
      if (!ready) return false;
      c.quad = covered; draw.push(c.mesh); drawE.push(c); return true;
    }
    // Keep the early terrain's 2.5 m pages out of the queue during broad
    // views. On low-memory devices let the visible level finish on its own.
    // Preparing the next level for the whole view meant four more tiles for each one on screen (1,300 in a low view across the
    // county, about 1 MB each): only what is close to needing it is prepared, and only while there is room.
    const lookAhead = lite && bounds && z >= 4 ? 256 : 215;
    if (cache.size < KEEP && !refine && kids.length && pixels > lookAhead * SHARP) for (const [a, b] of kids) {
      const kk = `${z + 1}/${a}/${b}`; if (bounds && !inView(kk, box(z + 1, a, b))) continue; const cc = cache.get(kk); if (cc) { if (cache.size < KEEP) cc.used = frame; } else load(kk, true, pixels / 2); }
    if (ready) { c.quad = NONE; draw.push(c.mesh); drawE.push(c); return true; }
    return false;
  };

  // Looking ahead: plan(cam) lists the tiles a camera there would need, files(keys) the files those come from, and soon(keys)
  // builds them while the camera is still on its way (a flight to a story).
  const pf = new THREE.Frustum(), pv = new THREE.Matrix4();
  const plan = cam => { cam.updateMatrixWorld(); pf.setFromProjectionMatrix(pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const focal = renderer.domElement.clientHeight * PR / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2)), out = [];
    const go = (z, x, y) => { const key = `${z}/${x}/${y}`; if (!has(key)) return; const a = box(z, x, y); if (!inView(key, a, pf)) return;
      const px = a.S / Math.max(bb.distanceToPoint(cam.position), 1) * focal; out.push([px, key]);
      if (z < LMAX && px > 256 * SHARP) for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) go(z + 1, 2 * x + i, 2 * y + j); };
    go(0, 0, 0); return out.sort((a, b) => b[0] - a[0]).map(o => o[1]); };
  const files = keys => { const s = new Set(); for (const key of keys) { const [z, x, y] = key.split('/').map(Number); if (z < 4) continue;
    if (paint) { for (const f of filesOf ? filesOf(z, x, y) : []) s.add(f); continue; } if (!small(z)) continue;
    const [lz, lx, ly] = parent(key).split('/').map(Number); s.add(base + landFile(lz, lx, ly)); s.add(base + photoFile(z, x, y)); } return [...s]; };
  let next = [], nextT = 0;
  const soon = (keys, ms = 2500) => { next = keys.slice(0, lite ? 60 : 300); nextT = performance.now() + ms; };

  // While a map change holds the earlier tiles on screen, the view can be turned to ground none of them covers. That ground is drawn
  // from the best tiles there are now, in place of a hole down to the rock walls; held tiles stay wherever those leave a gap.
  const keyOf = m => m.userData.ccTile, over = (key, set) => { let [z, x, y] = key.split('/').map(Number); for (; z >= 0; z--, x >>= 1, y >>= 1) if (set.has(`${z}/${x}/${y}`)) return true; return false; };
  const above = keys => { const s = new Set(); for (const key of keys) { let [z, x, y] = key.split('/').map(Number); while (z-- > 0) s.add(`${z}/${x >>= 1}/${y >>= 1}`); } return s; };
  const holdView = (held, now) => {
    const keys = new Set(held.map(keyOf)), up = above(keys);
    const covers = key => { if (over(key, keys)) return true; if (!up.has(key)) return false; const [z, x, y] = key.split('/').map(Number);
      return [[0, 0], [1, 0], [0, 1], [1, 1]].every(([i, j]) => { const k = `${z + 1}/${2 * x + i}/${2 * y + j}`; return !has(k) || !inView(k, box(z + 1, 2 * x + i, 2 * y + j)) || covers(k); }); };
    if (viewOk && now.every(m => covers(keyOf(m)))) return held;
    const nk = new Set(now.map(keyOf)), nu = above(nk); return now.concat(held.filter(m => !over(keyOf(m), nk) && !nu.has(keyOf(m)))); };

  let changed = true;
  let shown = [], viewOk = false; // viewOk: every part of the view has a built tile to draw (finer ones may still be coming)
  const update = () => { fresh = 0;
    for (let i = 0, n = hold ? PERH : PER; i < n && waiting.length; i++) waiting.shift()(); // while a map change is held the screen is still, so more pieces are built per frame
    if (!active) return false; frame++;
    // Use the screen resolution for LOD, independently of the drawing buffer.
    focalPixels = renderer.domElement.clientHeight * PR / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); frustum.setFromProjectionMatrix(pm);
    let draw = [], ok, filling = false; drawE = []; ok = visit(0, 0, 0, draw); viewOk = ok && draw.length > 0;
    if (next.length) { if (performance.now() > nextT) next = []; for (const k of next) { const c = cache.get(k); if (c) c.used = frame; else load(k, true, 0); } }
    if (hold) { const now = performance.now(), ok2 = c => c.gen === gen || (c.next && c.next.gen === gen) || c.bad === gen || c.state === 'failed';
      for (const m of hold) { const c = m.userData.ccTile && cache.get(m.userData.ccTile); if (c) c.used = frame; } // held pictures stay in memory
      const root = cache.get('0/0/0'); // the whole-county tile: with it, any part of the map turned to next has ground
      if ((viewOk && root && ok2(root) && drawE.every(ok2)) || now - holdT > 60000) { // every tile of the view has its new picture (a stalled change gives up after a minute)
        const fadeIt = group.visible && fadeMs > 0, swapped = new Set();
        for (const c of cache.values()) if (c.next && c.next.gen > c.gen) { const old = c.mesh; c.mesh = c.next.mesh; c.gen = c.next.gen; c.next = null; swapped.add(old);
          if (fadeIt && holdS.has(old)) fadeOld(old, fadeMs); else kill(old); }
        draw = drawE.map(c => c.mesh); const inNew = new Set(draw);
        // every tile still holding an earlier era is let go, so panning or zooming later never brings an old-era piece back into view
        // (it is loaded afresh for this era when needed); those that were on screen fade out with the rest
        for (const [key, c] of cache) if (c.gen !== gen && c.state !== 'loading' && c.mesh && !inNew.has(c.mesh)) {
          if (c.next) kill(c.next.mesh); if (fadeIt && holdS.has(c.mesh)) fadeOld(c.mesh, fadeMs); else kill(c.mesh); cache.delete(key); }
        hold = null; holdS = new Map(); fresh++; }
      else { const d = holdView(hold, draw); filling = d !== hold; draw = d; } } // until then the old map stays as it was
    else if (drawE.some(c => c.next && c.next.gen > c.gen)) { for (const c of drawE) if (c.next && c.next.gen > c.gen) { const old = c.mesh; c.mesh = c.next.mesh; c.gen = c.next.gen; c.next = null; if (group.visible) fadeOld(old, FADE); else kill(old); } draw = drawE.map(c => c.mesh); } // a late repaint outside a change (should not happen) still fades in
    let quads = false;
    const mask = (m, k, s) => { const { quad, come } = m.material.userData, q = quad.value; if (q.x !== k[0] || q.y !== k[1] || q.z !== k[2] || q.w !== k[3] || come.value !== s) { q.fromArray(k); come.value = s; quads = true; } };
    if (!hold || filling) for (const c of drawE) mask(c.mesh, c.quad || NONE, comeOf(c));
    // a held tile goes back to the quarters it had when the change began: finer tiles that came since are not drawn with the held ones,
    // so a quarter left to them was a hole
    if (hold) { const now = new Set(filling ? drawE.map(c => c.mesh) : []); for (const m of draw) if (!now.has(m) && holdS.has(m)) mask(m, ...holdS.get(m)); }
    for (const m of shown) m.visible = false;
    for (const m of draw) m.visible = true;
    changed = quads || outgoing.length > 0 || draw.length !== shown.length || draw.some((m,i) => m !== shown[i]);
    shown = draw;
    if (outgoing.length) { const now = performance.now(); outgoing = outgoing.filter(o => { const u = (now - o.t0) / o.ms; if (u >= 1) { kill(o.m); return false; }
      o.m.visible = true; o.m.material.opacity = 1 - u * u * (3 - 2 * u); return true; }); if (outgoing.length) fresh++; }
    pump();
    if (cache.size > KEEP) for (const [key, c] of cache) if (frame - c.used > 40 && c.state !== 'loading' && !holdS.has(c.mesh)) {
      if (c.mesh) kill(c.mesh); if (c.next) kill(c.next.mesh);
      cache.delete(key); if (cache.size < KEEP * 0.78) break;
    }
    return draw.length > 0;
  };
  // the coarse levels (whole county) decoded up front, so the first frame already has the ground
  const warm = () => man.atlas ? tops.take([0, 1, 2, 3].filter(z => z <= LMAX).flatMap(z => ['h_t_' + z + '.webp', 'p_t_' + z + '.webp'])).then(got => got.done()) : Promise.resolve();
  // prune: throw away tiles whose picture is from an earlier repaint round and not yet redone (History: tiles left over from
  // another era's preparation, or out of view when the dial moved). Kept, they showed the wrong map for a moment when they came
  // back into view; without them the coarser, current tile is drawn
  const prune = () => { for (const [key, c] of cache) { if (c.state === 'loading' || c.gen === gen || (c.next && c.next.gen === gen) || holdS.has(c.mesh)) continue; if (c.mesh) kill(c.mesh); if (c.next) kill(c.next.mesh); cache.delete(key); } };
  // trim: the other map is up, so this one keeps only its far views and the tiles it last showed; the rest are drawn again on return
  const trim = () => { if (active) return; const keep = new Set(shown); for (const [key, c] of cache) { if (c.state === 'loading' || holdS.has(c.mesh) || keep.has(c.mesh) || key[0] < '5') continue;
    if (c.mesh) kill(c.mesh); if (c.next) kill(c.next.mesh); cache.delete(key); } };
  // rest: once nothing has been asked for in a while, the tiles not seen for longest go. Tiles the present view still asks for stay, or they would be drawn and thrown away over and over
  let restF = -1, restN = 0;
  const rest = () => { if (!active) for (let i = 0; i < 4 && waiting.length; i++) waiting.shift()(); // tiles still being made when the other map came up finish and let go of their sheets
    if (!active && queue.length && !hold && !window.ccLoading) { for (const k of queue) { const c = cache.get(k); if (c && !c.mesh) cache.delete(k); else if (c) c.re = false; } queue.length = 0; } // the map not shown asks for nothing
    if (inflight || queue.length || waiting.length || hold || outgoing.length || window.ccLoading) { restN = 0; return; }
    if (cache.size !== restF) { restF = cache.size; restN = 0; return; } if (++restN !== 3) return;
    if (cache.size > RESTKEEP) { const seen = new Set(shown), old = [...cache].filter(([k, c]) => c.mesh && !c.next && c.state === 'ready' && !seen.has(c.mesh) && frame - c.used > 2 && +k.split('/')[0] > 4).sort((a, b) => a[1].used - b[1].used);
      for (const [k, c] of old.slice(0, cache.size - RESTKEEP)) { kill(c.mesh); cache.delete(k); } restF = cache.size; } };
  setInterval(rest, 2000);
  // Camera clearance over reconstructed hills and former reservoir floors.
  // Use the visible surface, including while an era change is still loading.
  const localFloor = (x, z) => {
    const east = x + cx + meta.x0 - X0, south = z + cy + Y1 - meta.y1;
    for (let level = LMAX; level >= 5; level--) {
      const side = S0 / 2 ** level;
      const col = Math.floor(east / side), row = Math.floor(south / side);
      const m = cache.get(level + '/' + col + '/' + row)?.mesh;
      if (!m?.visible || !m.userData.earlyRelief) continue;
      const NV = m.userData.nv, i = Math.floor((east / side - col) * (NV - 1));
      const j = Math.floor((south / side - row) * (NV - 1));
      const p = m.geometry.attributes.position, k = j * NV + i;
      return Math.max(p.getY(k), p.getY(k + 1), p.getY(k + NV), p.getY(k + NV + 1));
    }
    return null;
  };
  return { plan, files, soon, changed: () => changed, localFloor: bounds ? localFloor : null, prune, trim, refresh: ms => { gen++; fadeMs = ms > 0 ? ms : FADE; if (!hold) { hold = active ? shown.slice() : []; holdS = new Map(hold.map(m => { const { quad, come } = m.material.userData; return [m, [quad.value.toArray(), come.value]]; })); /* each with the quarters finer tiles drew for it then */ holdT = performance.now(); } }, drop: () => { hold = hold && []; holdS = new Map(); for (const c of cache.values()) { if (c.mesh) kill(c.mesh); if (c.next) kill(c.next.mesh); } cache.clear(); queue.length = 0; while (waiting.length) waiting.shift()(); }, warm, group, texel: S0 / 2 ** LMAX / (man.px || 256), ready: () => active && viewOk && !hold, whole: () => active && viewOk, busy: () => active && (inflight > 0 || queue.length > 0 || fresh > 0 || !!hold), prog: () => { let n = 0, r = 0; for (const c of cache.values()) if (c.used === frame) { n++; if (c.state === 'ready' || c.state === 'failed') r++; } return n ? r / n : 0; }, /* share of the tiles the view needs that are built (loading bar) */ setActive: v => { active = v; group.visible = v; if (!v) for (const m of shown) m.visible = false; }, update };
}
