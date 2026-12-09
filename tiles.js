// Zoom tiles: the top surface as a quadtree of 256 px photo tiles with 65 x 65 heights, sharper levels loading as you zoom in.
// Tile files come from build_zoom.py: tiles/{z}/{x}/{y}.jpg and .png, listed in tiles/manifest.json.
export async function setupTiles({ THREE, model, camera, renderer, maskT, shadeT, meta, cx, cy, lite = false, base = 'tiles/' }) {
  let man;
  try { const r = await fetch(base + 'manifest.json'); if (!r.ok) return null; man = await r.json(); } catch (e) { return null; }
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
  const loadImg = u => { const im = new Image(); im.src = u; return im.decode().then(() => im); }; // decoded off the drawing thread
  // atlas sets (manifest atlas): one picture atlas p_<id>.webp and one lossless height atlas h_<id>.webp per level-3 area
  // and level (t_<z> for the top levels), tile (x, y) at its offset inside; the last few atlases stay decoded
  const atlases = new Map();
  const atlas = id => { let v = atlases.get(id); if (v) atlases.delete(id); else v = Promise.all([loadImg(base + 'h_' + id + '.webp'), loadImg(base + 'p_' + id + '.webp')]);
    atlases.set(id, v); while (atlases.size > (lite ? 2 : 8))  /* a deep-level atlas decodes to 64 MB; phones keep only two */ atlases.delete(atlases.keys().next().value); return v; };
  const cut = (im, i, j, w) => { const c = document.createElement('canvas'); c.width = c.height = w; c.getContext('2d').drawImage(im, i * w, j * w, w, w, 0, 0, w, w); return c; };
  const pair = async key => {
    if (!man.atlas) return Promise.all([src(key, 'png').then(loadImg), src(key, 'jpg').then(loadImg)]);
    const [z, x, y] = key.split('/').map(Number), sh = Math.max(z - 3, 0), id = z <= 3 ? 't_' + z : `3_${x >> sh}_${y >> sh}_${z}`;
    const ox = z <= 3 ? 0 : (x >> sh) << sh, oy = z <= 3 ? 0 : (y >> sh) << sh, [h, p] = await atlas(id);
    return [cut(h, x - ox, y - oy, man.nv), cut(p, x - ox, y - oy, man.px)];
  };
  const { levels: LMAX, s0: S0, nv: NV, x0: X0, y1: Y1 } = man;
  const W = meta.x1 - meta.x0, H = meta.y1 - meta.y0;
  const group = new THREE.Group(); group.visible = false; model.add(group);
  const has = k => k in man.tiles;
  const SKIRT = false; // cracks show the 20 m surface, lowered underneath (see index.html)
  const cache = new Map(); // key -> { mesh, state: 'loading'|'ready'|'failed', used }
  let frame = 0, active = false, inflight = 0, fresh = 0;
  const MAXQ = lite ? 6 : 16, SHARP = 1.0, KEEP = lite ? 400 : 1400; // phones: fewer parallel loads and a smaller cache, same sharpness
  const queue = [], PR = Math.min(devicePixelRatio, 2);

  // one material per tile (own photo), sharing the county mask so tiles stop at the county line
  const makeMat = tex => {
    const m = new THREE.MeshStandardMaterial({ map: tex, roughness: 1, metalness: 0, side: THREE.DoubleSide });
    m.onBeforeCompile = sh => {
      sh.uniforms.cMask = { value: maskT }; sh.uniforms.cShade = { value: shadeT };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vMaskUv;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>\nvMaskUv = vec2((position.x + ${cx.toFixed(1)}) / ${W.toFixed(1)}, 1.0 - (position.z + ${cy.toFixed(1)}) / ${H.toFixed(1)});`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D cMask; uniform sampler2D cShade; varying vec2 vMaskUv;')
        .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (texture2D(cMask, vMaskUv).r < 0.5) discard;')
        .replace('#include <map_fragment>', man.shaded ? '#include <map_fragment>' : '#include <map_fragment>\ndiffuseColor.rgb *= texture2D(cShade, vMaskUv).r * 1.4;'); // some tile sets carry the shading in their pictures
    };
    m.customProgramCacheKey = () => 'cc-tile' + (man.shaded ? '-s' : '');
    return m;
  };

  const box = (z, x, y) => { const S = S0 / 2 ** z, w = X0 + x * S, n = Y1 - y * S; return { S, x0: w - meta.x0 - cx, z0: (meta.y1 - n) - cy }; };

  const pixels = im => { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0); return g.getImageData(0, 0, im.width, im.height).data; };

  const build = (z, x, y, hIm, img) => {
    const { S, x0, z0 } = box(z, x, y), sp = S / (NV - 1), hp = pixels(hIm), N = NV * NV;
    const h = new Float32Array(N); for (let i = 0; i < N; i++) h[i] = (hp[i * 4] * 256 + hp[i * 4 + 1]) / 50 - 60;
    const sk = Math.max(4, S / 30), nE = 4 * NV, P = new Float32Array((N + nE) * 3), U = new Float32Array((N + nE) * 2), Nn = new Float32Array((N + nE) * 3);
    for (let j = 0; j < NV; j++) for (let i = 0; i < NV; i++) {
      const k = j * NV + i; P[k * 3] = x0 + i * sp; P[k * 3 + 1] = h[k]; P[k * 3 + 2] = z0 + j * sp; U[k * 2] = (0.5 + 255 * i / (NV - 1)) / 256; U[k * 2 + 1] = 1 - (0.5 + 255 * j / (NV - 1)) / 256; // texel centres at the edges, so no bleed
      const hl = h[j * NV + Math.max(i - 1, 0)], hr = h[j * NV + Math.min(i + 1, NV - 1)], hu = h[Math.max(j - 1, 0) * NV + i], hd = h[Math.min(j + 1, NV - 1) * NV + i];
      const dx = (hr - hl) / (sp * ((i > 0) + (i < NV - 1))), dz = (hd - hu) / (sp * ((j > 0) + (j < NV - 1)));
      const L = Math.hypot(dx, 1, dz); Nn[k * 3] = -dx / L; Nn[k * 3 + 1] = 1 / L; Nn[k * 3 + 2] = -dz / L;
    }
    // skirts: a short wall hanging from each edge hides cracks against neighbours at other levels
    const edge = []; for (let i = 0; i < NV; i++) edge.push(i); for (let j = 0; j < NV; j++) edge.push(j * NV + NV - 1);
    for (let i = NV - 1; i >= 0; i--) edge.push((NV - 1) * NV + i); for (let j = NV - 1; j >= 0; j--) edge.push(j * NV);
    const mx = x0 + S / 2, mz = z0 + S / 2;
    edge.forEach((k, e) => { const v = N + e; P[v * 3] = P[k * 3] + (mx - P[k * 3]) * 0.04; P[v * 3 + 1] = P[k * 3 + 1] - sk; P[v * 3 + 2] = P[k * 3 + 2] + (mz - P[k * 3 + 2]) * 0.04; /* leans under its own tile */ U[v * 2] = U[k * 2]; U[v * 2 + 1] = U[k * 2 + 1]; Nn.set(Nn.subarray(k * 3, k * 3 + 3), v * 3); });
    const I = new Uint32Array((NV - 1) * (NV - 1) * 6 + nE * 6); let t = 0;
    for (let j = 0; j < NV - 1; j++) for (let i = 0; i < NV - 1; i++) { const a = j * NV + i, b = a + 1, d = a + NV, f = d + 1; I[t++] = a; I[t++] = d; I[t++] = b; I[t++] = b; I[t++] = d; I[t++] = f; } // same winding as the 20 m surface: up normals face front
    for (let e = 0; e < (SKIRT ? nE - 1 : 0); e++) { const a = edge[e], b = edge[e + 1], c = N + e, d = N + e + 1; I[t++] = a; I[t++] = b; I[t++] = c; I[t++] = c; I[t++] = b; I[t++] = d; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2)); g.setAttribute('normal', new THREE.BufferAttribute(Nn, 3));
    g.setIndex(new THREE.BufferAttribute(I.subarray(0, t), 1)); g.computeBoundingSphere(); g.computeBoundingBox();
    const tex = new THREE.Texture(img); tex.flipY = true; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; tex.needsUpdate = true;
    const mesh = new THREE.Mesh(g, makeMat(tex)); mesh.visible = false;  mesh.matrixAutoUpdate = false; group.add(mesh); return mesh;
  };

  const load = (key, pre = false) => {
    if (cache.has(key)) return; cache.set(key, { state: 'queued', used: frame, pre }); queue.push(key);
  };
  const pump = () => {
    const pri = k => { const c = cache.get(k); return (c && c.pre ? 100 : 0) + +k.split('/')[0]; }; queue.sort((a, b) => pri(a) - pri(b)); // what the view needs first, coarse to fine; look-ahead tiles after
    while (inflight < MAXQ && queue.length) {
      const key = queue.shift(), c = cache.get(key); if (!c || frame - c.used > 30) { cache.delete(key); continue; }
      c.state = 'loading'; inflight++;
      const [z, x, y] = key.split('/').map(Number);
      pair(key)
        .then(([hIm, img]) => { const cc = cache.get(key); if (!cc) return; cc.mesh = build(z, x, y, hIm, img); cc.state = 'ready'; fresh++; })
        .catch(() => { const cc = cache.get(key); if (cc) cc.state = 'failed'; })
        .finally(() => { inflight--; });
    }
  };

  const frustum = new THREE.Frustum(), pm = new THREE.Matrix4(), bb = new THREE.Box3(), v3 = new THREE.Vector3();
  const visit = (z, x, y, draw) => {
    const key = `${z}/${x}/${y}`; if (!has(key)) return true;
    const { S, x0, z0 } = box(z, x, y), [lo, hi] = man.tiles[key];
    bb.min.set(x0, lo - S / 30, z0); bb.max.set(x0 + S, hi, z0 + S);
    if (!frustum.intersectsBox(bb)) return true;
    const c = cache.get(key); if (c) { c.used = frame; c.pre = false; }
    const ready = c && c.state === 'ready';
    if (!c) load(key);
    const d = Math.max(bb.distanceToPoint(camera.position), 1);
    const k = renderer.domElement.clientHeight * PR / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)); // screen's own pixels, not the (adaptive) drawing size
    const refine = z < LMAX && S / d * k > 256 * SHARP;
    if (refine) {
      const kids = [[2 * x, 2 * y], [2 * x + 1, 2 * y], [2 * x, 2 * y + 1], [2 * x + 1, 2 * y + 1]].filter(([a, b]) => has(`${z + 1}/${a}/${b}`));
      let all = true;
      for (const [a, b] of kids) { const kk = `${z + 1}/${a}/${b}`, cc = cache.get(kk); if (!cc) load(kk); else { cc.used = frame; cc.pre = false; } if (!cc || cc.state !== 'ready') { if (!cc || cc.state !== 'failed') all = false; } }
      if (all || !ready) { let ok = true; for (const [a, b] of kids) ok = visit(z + 1, a, b, draw) && ok; if (all) return ok; }
    }
    // look ahead: load the next finer level once a tile is within 2x of needing it, so zooming in finds it ready
    if (!refine && z < LMAX && S / d * k > 128 * SHARP) for (const [a, b] of [[2 * x, 2 * y], [2 * x + 1, 2 * y], [2 * x, 2 * y + 1], [2 * x + 1, 2 * y + 1]]) {
      const kk = `${z + 1}/${a}/${b}`; if (!has(kk)) continue; const cc = cache.get(kk); if (cc) cc.used = frame; else load(kk, true); }
    if (ready) { draw.push(c.mesh); return true; }
    return false;
  };

  let shown = [];
  const update = () => { fresh = 0;
    if (!active) return false; frame++;
    pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); frustum.setFromProjectionMatrix(pm);
    const draw = [], ok = visit(0, 0, 0, draw);
    for (const m of shown) m.visible = false; for (const m of draw) m.visible = true; shown = draw;
    pump();
    if (cache.size > KEEP) for (const [key, c] of cache) if (frame - c.used > 120 && c.state !== 'loading') {
      if (c.mesh) { group.remove(c.mesh); c.mesh.geometry.dispose(); c.mesh.material.map.dispose(); c.mesh.material.dispose(); }
      cache.delete(key); if (cache.size < KEEP * 0.78) break;
    }
    return draw.length > 0;
  };
  return { label: man.imagery, texel: S0 / 2 ** LMAX / (man.px || 256), busy: () => active && (inflight > 0 || queue.length > 0 || fresh > 0), setActive: v => { active = v; group.visible = v; if (!v) for (const m of shown) m.visible = false; }, update };
}
