// History tab: the county before 1769 (pre-colonial ground picture, cutout/history_creeks/render2.py + compose.py) on a
// pre-colonial version of the terrain (hist_terrain.py): landfill and levees back down to bay and marsh level, road cuts smoothed.
// The History dial year (news.js 'histyear') switches whole snapshots, never blending toward today:
//   before 1896 the pre-colonial ground; from 1896 the land use read off the 1896-1918 USGS sheets (map1900.png, cutout/history_era/snap);
//   from each decade's first flight year its real aerial photo mosaic where that flight covers (aer_a/aer_b, aer.json; frames
//   orthorectified on the Mac with the 3DEP DEM, cutout/history_era/aerial/). Cells a decade's flights miss keep the latest earlier photo.
// hist_ground.webp alpha marks water (creeks, sloughs, bay), which is drawn glossy. While History is on, today's ground
// and zoom tiles are hidden for each frame and restored after it.
let mesh = null, loading = null, want = false;
async function build() {
  const cc = window.cc; if (!cc || !cc.model) return null;
  const { THREE, model, scene } = cc;
  const top = model.children.find(m => m.isMesh && m.material && m.material.alphaMap && m.material.map); if (!top) return null;
  const bmp = async (u, f = true) => createImageBitmap(await (await fetch(u)).blob(), { imageOrientation: f ? 'flipY' : 'none', colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  // desktops get the full 10 m picture and shading; phones (coarse pointer, small screen) the 4096 ones, to stay within memory
  const phone = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 900;
  const big = !phone && cc.renderer && cc.renderer.capabilities.maxTextureSize >= 8192;
  const [g, sh, hIm, dIm, meta, detIm, typIm, eIm, tlIm, nIm, nsIm, bIm, aer] = await Promise.all([bmp(big ? 'hist_ground_10m.webp' : 'hist_ground.webp'), bmp(big ? 'hist_shade_10m.jpg' : 'hist_shade.jpg'), bmp('lite/height.png', false), bmp('hist_dz.png', false), fetch('lite/meta.json').then(r => r.json()), bmp('hist_detail.png', false), bmp('hist_types.webp'),
    bmp(big ? 'map1900_10m.png' : 'map1900.png'), bmp('era_tiles.jpg'), null, bmp('lite/shade.jpg'), null, fetch('aer.json').then(r => r.json())]);
  // heights: today's lite/height.png plus hist_dz.png (whole metres, offset 100), same 60 m grid
  const px = im => { const cv = document.createElement('canvas'); cv.width = im.width; cv.height = im.height;
    const x = cv.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0); return x.getImageData(0, 0, cv.width, cv.height).data; };
  const hp = px(hIm), dp = px(dIm);
  const { cols, rows, grid: G } = meta, Wd = meta.x1 - meta.x0, Hd = meta.y1 - meta.y0;
  const src = top.geometry, P0 = src.attributes.position.array, P = new Float32Array(P0.length), DZ = new Float32Array(P0.length / 3);
  for (let i = 0; i < P0.length; i += 3) {
    const c = Math.min(cols - 1, Math.max(0, Math.round((P0[i] + Wd / 2) / G))), r = Math.min(rows - 1, Math.max(0, Math.round((P0[i + 2] + Hd / 2) / G))), k = (r * cols + c) * 4;
    DZ[i / 3] = dp[k] - 100; P[i] = P0[i]; P[i + 1] = (hp[k] * 256 + hp[k + 1]) / 50 - 60 + DZ[i / 3]; P[i + 2] = P0[i + 2]; }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setAttribute('uv', src.attributes.uv); geo.setIndex(src.index); geo.computeVertexNormals();
  // pre-colonial normals kept aside; the mesh itself carries today's heights and normals, the vertex shader lifts pre-change cells by dz
  geo.setAttribute('normal0', geo.attributes.normal.clone());
  for (let i = 0; i < P.length; i += 3) P[i + 1] -= DZ[i / 3];
  geo.computeVertexNormals(); geo.setAttribute('dz', new THREE.BufferAttribute(DZ, 1));
  const gT = new THREE.Texture(g); gT.flipY = false; gT.colorSpace = THREE.SRGBColorSpace; gT.anisotropy = 16; gT.premultiplyAlpha = false; gT.needsUpdate = true;
  const sT = new THREE.Texture(sh); sT.flipY = false; sT.needsUpdate = true;
  // close-range grain (real NAIP 2.5 m grain of natural grass, oak woodland and scrub, repeated) and where each applies
  const dT = new THREE.Texture(detIm); dT.flipY = false; dT.wrapS = dT.wrapT = THREE.MirroredRepeatWrapping; dT.anisotropy = 8; dT.needsUpdate = true;
  const tT = new THREE.Texture(typIm); tT.flipY = false; tT.needsUpdate = true;
  const eT = new THREE.Texture(eIm); eT.flipY = false; eT.magFilter = eT.minFilter = THREE.NearestFilter; eT.generateMipmaps = false; eT.premultiplyAlpha = false; eT.needsUpdate = true; // map1900: land state codes
  const lT = new THREE.Texture(tlIm); lT.flipY = false; lT.colorSpace = THREE.SRGBColorSpace; lT.anisotropy = 8; lT.needsUpdate = true;
  // aerial photo mosaics: grey decades packed one per channel into two RGBA textures (0 = no photo); colour NAIP decades as their own textures
  const aw = 4096, ah = 2202, aerY = { value: Array(8).fill(9999) }, grey = aer.filter(d => d.kind === 'grey');
  for (const d of grey) aerY.value[d.ch] = d.y;
  // packed in a worker (hist_pack.js) where the browser can; on the page otherwise
  let { PA, PB } = await new Promise(res => { try { const w = new Worker('hist_pack.js'); w.onmessage = e => { w.terminate(); res(e.data.fail ? {} : e.data); }; w.onerror = () => { w.terminate(); res({}); };
    w.postMessage({ list: grey.map(d => ({ d: d.d, ch: d.ch })), aw, ah }); } catch (e) { res({}); } });
  if (!PA) { PA = new Uint8Array(aw * ah * 4); PB = new Uint8Array(aw * ah * 4);
    for (const d of grey) { const im = await bmp(`aer_${d.d}.webp`); const p = px(im); const P = d.ch < 4 ? PA : PB, o = d.ch % 4;   // one at a time (memory)
      for (let i = 0, n = aw * ah; i < n; i++) P[i * 4 + o] = p[i * 4]; im.close && im.close(); } }
  const dTex = P => { const t = new THREE.DataTexture(P, aw, ah, THREE.RGBAFormat); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t; };
  const nT = dTex(PA), bT = dTex(PB);
  const col = aer.filter(d => d.kind === 'colour').slice(0, 3), colY = { value: [9999, 9999, 9999] }, colT = [];
  for (let k = 0; k < 3; k++) { const d = col[k]; let t;
    if (d) { t = new THREE.Texture(await bmp(d.file || `aer_${d.d}_c.webp`)); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.needsUpdate = true; colY.value[k] = d.y; }
    else t = new THREE.DataTexture(new Uint8Array(4), 1, 1);
    colT.push({ value: t }); }
  const nsT = new THREE.Texture(nsIm); nsT.flipY = false; nsT.needsUpdate = true;
  const yearU = { value: -1e5 };
  const m = new THREE.MeshStandardMaterial({ map: gT, alphaMap: top.material.alphaMap, alphaTest: 0.5, roughness: 1, metalness: 0, side: THREE.DoubleSide });
  m.onBeforeCompile = s => { s.uniforms.shadeT = { value: sT }; s.uniforms.detT = { value: dT }; s.uniforms.typT = { value: tT }; s.uniforms.waterTint = { value: new THREE.Color(0x3a7f9c) }; // same tint and opacity as the page's bay water
    Object.assign(s.uniforms, { eraT: { value: eT }, tileT: { value: lT }, nowT: { value: nT }, aerB: { value: bT }, nowShT: { value: nsT }, uYear: yearU, uAerY: aerY, uColY: colY, col0: colT[0], col1: colT[1], col2: colT[2] });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 normal0; attribute float dz; uniform sampler2D eraT; uniform float uYear; float preCol;')
      .replace('#include <beginnormal_vertex>', 'float m19 = floor(texture2D(eraT, vMapUv).r * 255.0 + 0.5); preCol = (uYear < 1896.0 || ((m19 < 0.5 || m19 > 254.5) && uYear < 1940.0)) ? 1.0 : 0.0;\nvec3 objectNormal = normalize(mix(normal, normal0, preCol));\n#ifdef USE_TANGENT\nvec3 objectTangent = vec3(tangent.xyz);\n#endif')
      .replace('#include <begin_vertex>', 'vec3 transformed = vec3(position); transformed.y += dz * preCol;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D shadeT, detT, typT, eraT, tileT, nowT, aerB, nowShT, col0, col1, col2; uniform vec3 waterTint; uniform float uYear; uniform float uAerY[8]; uniform float uColY[3];')
      .replace('#include <map_fragment>', '#include <map_fragment>\nfloat bay = clamp((0.75 - sampledDiffuseColor.a) * 4.0, 0.0, 1.0); float river = clamp(1.0 - abs(sampledDiffuseColor.a - 0.784) * 8.0, 0.0, 1.0) * (1.0 - bay); diffuseColor.a = opacity;\ndiffuseColor.rgb *= mix(texture2D(shadeT, vMapUv).r * 1.4, 1.0, bay * 0.7);\ndiffuseColor.rgb = mix(diffuseColor.rgb, waterTint, bay * 0.55) * (1.0 - 0.45 * river); // creeks: painted dark in the picture, darker still here\nvec2 wp = vMapUv * vec2(62.5, 33.59); vec4 g1 = texture2D(detT, wp), g2 = texture2D(detT, mat2(0.8, -0.6, 0.6, 0.8) * wp * 0.61 + vec2(0.37, 0.21));\nfloat grain = dot(texture2D(typT, vMapUv).rgb, (g1.rgb + g2.rgb) - 1.0);\ndiffuseColor.rgb *= 1.0 + grain * 0.6 * (1.0 - bay) * (1.0 - river);\n' +
        // land use at the dial year: e = (first change year, uses, second change year, year today's use is reached), years as year-1769, 255 = never
        'float st = 0.0; if (uYear >= 1896.0) { float m19 = floor(texture2D(eraT, vMapUv).r * 255.0 + 0.5); if (m19 < 254.5) st = m19; }\n' +
        // latest decade photo at or before the dial year that covers this cell
        'vec4 pa = texture2D(nowT, vMapUv), pb = texture2D(aerB, vMapUv); float ph = 0.0;\n' +
        'if (uYear >= uAerY[0] && pa.r > 0.11) ph = pa.r; if (uYear >= uAerY[1] && pa.g > 0.11) ph = pa.g; if (uYear >= uAerY[2] && pa.b > 0.11) ph = pa.b; if (uYear >= uAerY[3] && pa.a > 0.11) ph = pa.a;\n' +
        'if (uYear >= uAerY[4] && pb.r > 0.11) ph = pb.r; if (uYear >= uAerY[5] && pb.g > 0.11) ph = pb.g; if (uYear >= uAerY[6] && pb.b > 0.11) ph = pb.b; if (uYear >= uAerY[7] && pb.a > 0.11) ph = pb.a;\n' +
        'vec3 pc = vec3(-1.0); if (uYear >= uColY[0]) pc = texture2D(col0, vMapUv).rgb; if (uYear >= uColY[1]) pc = texture2D(col1, vMapUv).rgb; if (uYear >= uColY[2]) pc = texture2D(col2, vMapUv).rgb;\n' +
        'if (pc.r >= 0.0) { diffuseColor.rgb = pc * 1.15; bay = 0.0; river = 0.0; }\n' +
        'else if (ph > 0.0) { diffuseColor.rgb = vec3(pow(ph, 2.2) * 1.1); bay = 0.0; river = 0.0; }\n' +
        'else if (st > 0.5) { float shN = texture2D(nowShT, vMapUv).r * 1.4; vec3 c;\n' +
        '  if (abs(st - 4.0) < 0.5) c = waterTint * 0.55;\n' +
        '  else { float k = abs(st - 2.0) < 0.5 ? 1.0 : 0.0; vec2 q = abs(mod(vMapUv * vec2(62.5, 33.59), 2.0) - 1.0) * 0.98 + 0.01;\n' +
        '    c = texture2D(tileT, vec2((k + q.x) / 3.0, q.y)).rgb;\n' +
        '    if (abs(st - 6.0) < 0.5) c = mix(c, vec3(dot(c, vec3(0.33))), 0.6);\n' +
        '    if (abs(st - 5.0) < 0.5) c = mix(c, vec3(0.62, 0.58, 0.52), 0.75);\n' +   // quarry / mine: bare rock and spoil
        '    if (abs(st - 3.0) < 0.5) c = mix(c, vec3(0.60, 0.54, 0.43), 0.55); }\n' +   // town of ~1900: bare yards and lots on field ground
        '  diffuseColor.rgb = c * mix(shN, 1.0, abs(st - 4.0) < 0.5 ? 0.7 : 0.0); bay = abs(st - 4.0) < 0.5 ? 1.0 : 0.0; river = 0.0; }')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nfloat fres = 0.12 + 0.88 * pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 4.0);\ntotalEmissiveRadiance += bay * fres * vec3(0.30, 0.42, 0.55); // sky reflected on water, stronger at low angles')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(mix(roughnessFactor, 0.08, bay), 0.4, river);'); };
  for (const t of [gT, sT, dT, tT, eT, lT, nT, bT, nsT, ...colT.map(u => u.value)]) t.onUpdate = () => { const im = t.image; if (im && im.close) im.close(); else if (im && im.data) im.data = null; t.onUpdate = null; };
  const h = new THREE.Mesh(geo, m); h.renderOrder = 1; h.visible = false; h.frustumCulled = false;
  const setYear = y => { yearU.value = (y === null || y === undefined) ? -1e5 : +y; };
  setYear(window.ccHistYear); addEventListener('histyear', e => setYear(e.detail));
  model.add(h);
  // compile its shader and upload its pictures now (hidden), so the first History frame does not wait for them
  if (cc.renderer.compileAsync && cc.camera) { h.visible = true; const p = cc.renderer.compileAsync(h, cc.camera, scene); h.visible = false; await p.catch(() => { }); }
  for (const t of [gT, sT, dT, tT, eT, lT, nT, bT, nsT, ...colT.map(u => u.value)]) { cc.renderer.initTexture(t); await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0))); } // one picture per frame
  // hide today's ground, its zoom tiles and today's bay water for each History frame, put them back after
  const today = o => o !== h && (o === top || o.isGroup || (o.isMesh && o.material && o.material.alphaMap && o.material.transparent && o.material.opacity < 0.5)); // ground, zoom tiles, today's bay water (this mesh tints its own water the same)
  let hidden = [];
  const b0 = scene.onBeforeRender, a0 = scene.onAfterRender;
  scene.onBeforeRender = function (...a) { if (b0) b0.apply(this, a);
    if (h.visible) { hidden = model.children.filter(o => today(o) && o.visible); for (const o of hidden) o.visible = false; } };
  scene.onAfterRender = function (...a) { for (const o of hidden) o.visible = true; hidden = []; if (a0) a0.apply(this, a); };
  return h;
}
async function set(on) { want = on; if (on && !mesh) { loading = loading || build(); mesh = await loading; } if (mesh) mesh.visible = want; }
window.ccHistGround = set;
// built in the background once the site has loaded (the loading screen calls this), so History opens at once
window.ccHistPrepare = () => { if (!loading) loading = build().then(m => (mesh = m, m && (m.visible = want), m)); return loading; };
const sync = () => setTimeout(() => set(!!(window.ccTabs && window.ccTabs.active === 'history')), 0);
document.addEventListener('click', e => { if (e.target.closest && e.target.closest('#mode button')) sync(); }, true);
sync();
