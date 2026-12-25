import { elevationAt } from './terrain.js';
// Weather tab: the county under its real sky over the last 24 hours, now, and (from the forecast) the next 24 hours.
// - Sun and moon: positions over the county from astronomy-engine (Don Cross, MIT) for the dial's time; each is a ball in its
//   real direction, at its real size in the sky and so far off that it never moves as the camera moves. The moon ball is lit by the real sun, so its phase and the side that is lit are the real ones; its face is
//   NASA's LRO colour map (moon.jpg, NASA Scientific Visualization Studio, public domain) turned to the side that faces Earth.
// - Light: the map is lit from the sun (or the moon at night) at its real height and bearing, with the hills' own shadows
//   (worked out on the graphics chip from the page's 60 m height picture) and less sky light in narrow valleys.
// - Clouds: GOES-West GeoColor satellite pictures (NOAA, served by NASA GIBS), every 10 minutes, moved back to where the clouds
//   really are (the satellite sees them from the south-west, so high clouds look shifted). Their bases are the lowest layers the
//   airport weather stations around the county report (NWS), their thickness the moist layers of the Oakland weather balloon.
//   Drawn as a ray-marched volume, lit toward the sun; their shadows fall on the ground along the sun's rays.
// - Rain: NEXRAD radar (Iowa Environmental Mesonet composite, every 10 minutes); rain falls under the cloud where the radar sees it,
//   as much as the radar's rain rate.
// - Forecast: NOAA's HRRR model through Open-Meteo, hourly cloud layers and rain for the next 24 hours (see getForecast).
// Everything is fetched and prepared during the loading screen (window.ccWxReady, awaited by index.html). While the tab is open the
// newest pictures are added every 10 minutes. Registers with news.js's tab API (window.ccTabs).
// Scene: x = UTM10 E - centre, z = centre - N, metres at 1:1.
const cc = window.cc, { THREE, scene, renderer, camera, controls, wx, lights, wallU, maskT, meta } = cc;
// Earth's curve (index.html): the map is drawn with the ground falling away from the county's middle by d^2 / 2R. The cloud
// and haze volumes are marched along straight lines in that drawn space; CV turns a point there back into the flat map space the
// clouds, haze and heights are kept in. CDMAX: the most the ground drops anywhere in the county (its corners)
const CK = cc.curveKS || '0.0', CDMAX = Math.ceil(window.ccDrop ? window.ccDrop(Math.max(meta.x1 - meta.x0, meta.y1 - meta.y0) / 2 * 1.05, (meta.y1 - meta.y0) / 2 * 1.05) : 0);
const CVGL = `vec3 CV(vec3 p){ return vec3(p.x, p.y + dot(p.xz, p.xz) * ${CK}, p.z); }`;
const TIER = window.ccTier || 'full', PHONE = TIER !== 'full', LIGHT = TIER === 'light';
const W = meta.x1 - meta.x0, H = meta.y1 - meta.y0, cx = W / 2, cy = H / 2;
const STEP = PHONE ? 12e5 : 6e5;   // pictures every 10 minutes (20 on phones)
// the dial is today, midnight to midnight (local time): what the satellite and radar saw up to now, the forecast after
// The dial is the COUNTY's day (Pacific time), whatever the visitor's own time zone.
const TZ = 'America/Los_Angeles', tzF = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
const tzOff = t => { const o = {}; for (const x of tzF.formatToParts(new Date(t))) o[x.type] = +x.value; return Date.UTC(o.year, o.month - 1, o.day, o.hour % 24, o.minute, o.second) - Math.floor(t / 1000) * 1000; };
const tzMid = (wall) => { let s = wall - tzOff(wall); s = wall - tzOff(s); return s; };   // UTC ms of a Pacific wall-clock time
const tzHour = t => new Date(t + tzOff(t)).getUTCHours();
const dayStart = () => { const n = Date.now(); return tzMid(Math.floor((n + tzOff(n)) / 864e5) * 864e5); }, dayEnd = () => { const n = Date.now(); return tzMid(Math.floor((n + tzOff(n)) / 864e5) * 864e5 + 864e5); };
const HMAX = 9000;   // cloud heights are kept as fractions of this (metres)
const prep = (f) => window.ccLoadPrep && window.ccLoadPrep('wx', f);

const css = document.createElement('style'); css.textContent = `
#wxtrack { position: absolute; inset: 0; cursor: pointer; touch-action: none; user-select: none; font: 11px system-ui, -apple-system, Segoe UI, sans-serif; color: #9aa3ad; }
#wxtrack .rail { position: absolute; left: 0; right: 0; top: 30px; height: 2px; background: rgba(255,255,255,.14); }
#wxtrack .rail.sun { top: 28px; height: 6px; border-radius: 3px; }
#wxtrack .rail.fc { top: 28px; height: 6px; background: repeating-linear-gradient(90deg, rgba(10,14,22,.55) 0 4px, transparent 4px 8px); }
#wxtrack .tk.sl { top: 24px; height: 14px; width: 1px; background: rgba(255,255,255,.35); }
#wxtrack .tk.sl.sr { width: 2px; margin-left: -1px; background: rgba(255,196,120,.9); }
#wxtrack .tk.nw { top: 22px; height: 18px; width: 2px; margin-left: -1px; background: rgba(255,255,255,.5); }
#wxtrack .t { position: absolute; top: 40px; transform: translateX(-50%); white-space: nowrap; pointer-events: none; }
#wxtrack .tk { position: absolute; top: 26px; width: 1px; height: 10px; background: rgba(255,255,255,.25); pointer-events: none; }
#wxtrack .hd { position: absolute; top: 12px; width: 2px; height: 38px; margin-left: -1px; background: #fff; border-radius: 1px; pointer-events: none; }
#wxtrack .lb { position: absolute; top: -14px; transform: translateX(-50%); font-weight: 600; color: #eef0f2; white-space: nowrap; }
@media (max-width: 700px) { #wxtrack { font-size: 8.5px; } #wxtrack .rail { top: 18px; } #wxtrack .t { top: 25px; } #wxtrack .tk { top: 14px; } #wxtrack .hd { top: 6px; height: 26px; } #wxtrack .lb { top: -12px; } }`;
document.head.append(css);

// ---- places: UTM zone 10 <-> latitude/longitude (WGS84; the county grid is NAD83, within a metre or two here)
const D2R = Math.PI / 180;
function utm2ll(E, N) { const a = 6378137, f = 1 / 298.257223563, k0 = 0.9996, e2 = f * (2 - f), ep2 = e2 / (1 - e2), x = E - 500000;
  const mu = N / k0 / (a * (1 - e2 / 4 - 3 * e2 * e2 / 64 - 5 * e2 ** 3 / 256)), e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
  const p = mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * Math.sin(2 * mu) + (21 * e1 * e1 / 16 - 55 * e1 ** 4 / 32) * Math.sin(4 * mu) + (151 * e1 ** 3 / 96) * Math.sin(6 * mu) + (1097 * e1 ** 4 / 512) * Math.sin(8 * mu);
  const C = ep2 * Math.cos(p) ** 2, T = Math.tan(p) ** 2, Nn = a / Math.sqrt(1 - e2 * Math.sin(p) ** 2), R = a * (1 - e2) / (1 - e2 * Math.sin(p) ** 2) ** 1.5, D = x / (Nn * k0);
  const lat = p - (Nn * Math.tan(p) / R) * (D * D / 2 - (5 + 3 * T + 10 * C - 4 * C * C - 9 * ep2) * D ** 4 / 24 + (61 + 90 * T + 298 * C + 45 * T * T - 252 * ep2 - 3 * C * C) * D ** 6 / 720);
  const lon = (D - (1 + 2 * T + C) * D ** 3 / 6 + (5 - 2 * C + 28 * T - 3 * C * C + 8 * ep2 + 24 * T * T) * D ** 5 / 120) / Math.cos(p);
  return [lat / D2R, -123 + lon / D2R]; }
const sceneLL = (x, z) => utm2ll(x + cx + meta.x0, meta.y1 - (z + cy));
const [LAT, LON] = sceneLL(0, 0);
// grid north (the map's up) is this many degrees east of true north here
const GAMMA = Math.atan(Math.tan((LON + 123) * D2R) * Math.sin(LAT * D2R));
// a direction in the sky (azimuth from true north, clockwise; altitude) as a scene vector
const skyVec = (az, alt, v = new THREE.Vector3()) => { const A = az * D2R - GAMMA, h = alt * D2R; return v.set(Math.sin(A) * Math.cos(h), Math.sin(h), -Math.cos(A) * Math.cos(h)); };

// the area the cloud and radar pictures cover: the county and 15 km around it (shadows of clouds outside it can fall inside)
const M = 15000, BX = -cx - M, BZ = -cy - M, BW = W + 2 * M, BH = H + 2 * M, RES = PHONE ? 400 : 250;
const TW = Math.round(BW / RES), TH = Math.round(BH / RES);
wx.box.value.set(BX, BZ, BW, BH);
const LL = (() => { const c = [[BX, BZ], [BX + BW, BZ], [BX, BZ + BH], [BX + BW, BZ + BH]].map(([x, z]) => sceneLL(x, z));
  const la = c.map(p => p[0]), lo = c.map(p => p[1]); return { s: Math.min(...la) - .02, n: Math.max(...la) + .02, w: Math.min(...lo) - .02, e: Math.max(...lo) + .02 }; })();
// each texel's latitude/longitude, once
const TLL = new Float32Array(TW * TH * 2);
for (let r = 0; r < TH; r++) for (let c = 0; c < TW; c++) { const [la, lo] = sceneLL(BX + (c + .5) * RES, BZ + (r + .5) * RES); TLL[(r * TW + c) * 2] = la; TLL[(r * TW + c) * 2 + 1] = lo; }
// GOES-West (GOES-18 over 137.0 W) sees a cloud at height h shifted away from itself by h * tan(view angle): the shift per metre of height
const PAR = (() => { const a = 6378137, Rs = 42164160, la = LAT * D2R, lo = LON * D2R, ls = -137 * D2R;
  const P = [a * Math.cos(la) * Math.cos(lo), a * Math.cos(la) * Math.sin(lo), a * Math.sin(la)], S = [Rs * Math.cos(ls), Rs * Math.sin(ls), 0];
  const L = [S[0] - P[0], S[1] - P[1], S[2] - P[2]], up = [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)];
  const east = [-Math.sin(lo), Math.cos(lo), 0], north = [-Math.sin(la) * Math.cos(lo), -Math.sin(la) * Math.sin(lo), Math.cos(la)];
  const dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2], le = dot(L, east), ln = dot(L, north), lu = dot(L, up);
  return { e: -le / lu, n: -ln / lu }; })(); // apparent = true + h * (e, n) metres east/north

// ---- sky
await new Promise((res, rej) => { if (window.Astronomy) return res(); const s = document.createElement('script'); s.src = 'astronomy.min.js'; s.onload = res; s.onerror = rej; document.head.append(s); });
const A = window.Astronomy, OBS = new A.Observer(LAT, LON, 100);
const horiz = (body, d) => { const e = A.Equator(body, d, OBS, true, true); return A.Horizon(d, OBS, e.ra, e.dec, 'normal'); };
// astronomy-engine's horizon frame (x north, y west, z up) to the scene
const hor2scene = (v, out = new THREE.Vector3()) => { const n = v.x, e = -v.y, u = v.z; return out.set(e * Math.cos(GAMMA) - n * Math.sin(GAMMA), u, -(n * Math.cos(GAMMA) + e * Math.sin(GAMMA))).normalize(); };
function skyAt(ms) { const d = new Date(ms), s = horiz(A.Body.Sun, d), m = horiz(A.Body.Moon, d), il = A.Illumination(A.Body.Moon, d);
  // the moon's north pole and the point on it that faces us (libration), for turning the ball's map
  const rot = A.Rotation_EQJ_HOR(d, OBS), ax = A.RotationAxis(A.Body.Moon, d), np = A.RotateVector(rot, ax.north), lib = A.Libration(d);
  return { sAlt: s.altitude, sAz: s.azimuth, mAlt: m.altitude, mAz: m.azimuth, frac: il.phase_fraction, north: hor2scene(np), lon: lib.elon, lat: lib.elat }; }

// sun and moon balls: their real directions, 38 km out from the county's middle, so they sit in the picture just beyond the
// county (sizes and distance are markers, not to scale)
// the sun and moon are drawn at their real size in the sky (about half a degree across, as seen from Walnut Creek) and, like the
// real ones, so far away that moving the camera never changes where they stand: each frame they're put in their real direction from
// the camera, just inside the far edge of what's drawn, so the county is always in front of them
const SUN_R = Math.tan(0.533 / 2 * D2R), MOON_R = Math.tan(0.518 / 2 * D2R) * 1.4 /* slightly bigger than true size */, sv = new THREE.Vector3(), mv = new THREE.Vector3();
const sky = new THREE.Group(); sky.visible = false; scene.add(sky);
const sunBall = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), new THREE.MeshBasicMaterial({ color: 0xfff4dc, fog: false, transparent: true }));
// the sun sets behind an invisible horizon (level with the eye) instead of vanishing: the part below it isn't drawn
sunBall.material.defines = { CC_FLAT: '' }; // the sun is in the sky, not on the curved ground
sunBall.material.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vHz;').replace('#include <project_vertex>', '#include <project_vertex>\nvHz = (modelMatrix * vec4(transformed, 1.0)).xyz;');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vHz;').replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vHz.y < cameraPosition.y) discard;'); };
let sunAltOv = null; // the sun's height while it rises (opening Weather) or sets (leaving it); null = its real height
const moonMap = await new Promise(r => new THREE.TextureLoader().load('moon.jpg', t => { t.colorSpace = THREE.SRGBColorSpace; r(t); }, undefined, () => r(null)));
const moonU = { map: { value: moonMap }, sun: { value: new THREE.Vector3(1, 0, 0) }, k: { value: 1 }, day: { value: 0 }, fa: { value: 1 } };
const moonBall = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 32), new THREE.ShaderMaterial({ uniforms: moonU, transparent: true,
  vertexShader: `varying vec2 vUv; varying vec3 vN; void main(){ vUv = uv; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `uniform sampler2D map; uniform vec3 sun; uniform float k, day, fa; varying vec2 vUv; varying vec3 vN;
  void main(){ vec3 a = texture2D(map, vUv).rgb; a = a * a; float l = max(dot(normalize(vN), sun), 0.0), lit = clamp(l * 6.0, 0.0, 1.0);
    vec3 c = a * (vec3(1.0, 0.98, 0.94) * min(1.0, l * 3.0) * 5.0 + vec3(0.35, 0.42, 0.55) * (1.0 - day)) * k;
    gl_FragColor = mix(vec4(min(vec3(1.0), sqrt(c)), lit + (1.0 - lit) * 0.3), vec4(min(vec3(1.0), 0.72 + 0.6 * sqrt(a)), clamp(l * 2.5, 0.0, 1.0) * 0.85), day); gl_FragColor.a *= fa; }` })); // by day the unlit part is the sky's own colour
sky.add(sunBall, moonBall);
// they don't count toward the scene's size (index.html sets the far plane from it), or they would push it out every frame
for (const o of [sunBall, moonBall]) { o.geometry = o.geometry.clone(); o.geometry.boundingBox = new THREE.Box3(); o.frustumCulled = false; }
const placeSky = () => { const D = camera.far * .8, p = camera.position; starU.D.value = D * 1.02; if (sunAltOv !== null && sk) skyVec(sk.sAz, sunAltOv, sv);
  sunBall.position.copy(sv).multiplyScalar(D).add(p); sunBall.scale.setScalar(D * SUN_R);
  moonBall.position.copy(mv).multiplyScalar(D).add(p); moonBall.scale.setScalar(D * MOON_R); sky.updateMatrixWorld(true); };
{ const was = scene.onBeforeRender; scene.onBeforeRender = function (...a) { if (sky.visible) placeSky(); if (was) was.apply(this, a); }; }
// turn the moon's map so the point facing us (libration lon/lat) faces the county and its north pole points to the real north
const E1 = new THREE.Vector3(), E2 = new THREE.Vector3(), E3 = new THREE.Vector3(), F1 = new THREE.Vector3(), F2 = new THREE.Vector3(), F3 = new THREE.Vector3(), MB = new THREE.Matrix4(), MF = new THREE.Matrix4();
function orientMoon(toUs, north, lon, lat) { const L = lon * D2R, B = lat * D2R; E1.set(Math.cos(B) * Math.cos(L), Math.sin(B), -Math.cos(B) * Math.sin(L)); // the ball's map: longitude 0 at +x, 90 E at -z
  E2.set(0, 1, 0).addScaledVector(E1, -E1.y).normalize(); E3.crossVectors(E1, E2);
  F1.copy(toUs); F2.copy(north).addScaledVector(F1, -north.dot(F1)).normalize(); F3.crossVectors(F1, F2);
  MB.makeBasis(E1, E2, E3).transpose(); MF.makeBasis(F1, F2, F3); moonBall.quaternion.setFromRotationMatrix(MF.multiply(MB)); }

// ---- the night sky: every star in the Yale Bright Star Catalog (9,096 stars to magnitude 6.5, J2000 positions,
// V magnitudes, colours from each star's temperature) and the planets, in their real places over the county at the dial's time.
// They're laid over the unchanged background, like the sun and moon: just inside the far edge of what's drawn, so the county and
// clouds are in front. Brightness sets each point's size and strength (planets by astronomy-engine's magnitudes). Stars come out
// through twilight as the sun sinks (brightest first), a bright moon hides the faintest, and cloud cover dims them.
const starsBuf = await fetch('stars.bin').then(r => r.ok ? r.arrayBuffer() : null).catch(() => null);
const starU = { rot: { value: new THREE.Matrix3() }, D: { value: 1e6 }, lim: { value: 6.5 }, k: { value: 0 }, px: { value: Math.min(2, devicePixelRatio || 1) }, hb: { value: 1.5 } };
// stars also show a little below the horizon line, so looking down at the county still shows some around it; they fade out
// between about 9 and 33 degrees down
const starVS = `attribute float mag; attribute vec3 col; uniform mat3 rot; uniform float D, lim, k, px, hb; varying vec3 vC; varying float vA;
  void main(){ vec3 d = normalize(rot * position); vec4 w = vec4(cameraPosition + d * D, 1.0); gl_Position = projectionMatrix * viewMatrix * w;
    float m = mag; vA = k * smoothstep(lim + 0.4, lim - 0.6, m) * (d.y > 0.0 ? mix(0.6, 1.0, smoothstep(0.0, 0.05, d.y)) : 0.6 * (1.0 - smoothstep(0.15, 0.55, -d.y))) * clamp(pow(10.0, -0.4 * (m - 2.5)), 0.42, 1.0); vA = min(1.0, vA * hb); /* hb: brighter, never bigger */
    gl_PointSize = px * (1.8 + 1.1 * pow(max(0.0, 4.6 - m), 0.85)); vC = col; if (vA < 0.01) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`;
const starFS = `varying vec3 vC; varying float vA; void main(){ vec2 q = gl_PointCoord * 2.0 - 1.0; float r = dot(q, q); if (r > 1.0) discard;
  gl_FragColor = vec4(mix(vec3(1.0), vC, 0.55), vA * exp(-r * 2.6)); }`;
const starMat = () => new THREE.ShaderMaterial({ uniforms: starU, vertexShader: starVS, fragmentShader: starFS, transparent: true, depthWrite: false, fog: false });
// today's sky (News, Weather) shows fewer stars, washed out by the towns' light (about magnitude 5.5, a bright suburban sky, drawn a bit brighter; 4.6 showed too few);
// the History sky shows the full dark sky (6.5), brighter, as it was before the light pollution
const LP_LIM = 5.5;
let trails = null; const trailU = { rot: starU.rot, D: starU.D, lim: starU.lim, k: starU.k, spin: { value: 0 } };
let stars = null; if (starsBuf) { const n = starsBuf.byteLength / 10, dv = new DataView(starsBuf), P = new Float32Array(n * 3), M = new Float32Array(n), Cc = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const o = i * 10; for (let j = 0; j < 3; j++) { P[i * 3 + j] = dv.getInt16(o + j * 2, true) / 32767; Cc[i * 3 + j] = dv.getUint8(o + 7 + j) / 255; } M[i] = dv.getUint8(o + 6) / 30 - 2; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('mag', new THREE.BufferAttribute(M, 1)); g.setAttribute('col', new THREE.BufferAttribute(Cc, 3));
  g.boundingBox = new THREE.Box3(); g.boundingSphere = new THREE.Sphere(); stars = new THREE.Points(g, starMat()); stars.frustumCulled = false; stars.renderOrder = 1; sky.add(stars);
  // star trails for the History rewind: each star (brighter than 4.5,
  // so it stays light) is also drawn as an arc of 6 short lines over the stretch of sky it crossed in the last moment of the
  // animation, like a long-exposure photo. The arc turns about the celestial pole by the angle the earth turned (trail.spin).
  const B = []; for (let i = 0; i < n; i++) if (M[i] < 4.5) B.push(i); const K = 6, V = B.length * K * 2, TP = new Float32Array(V * 3), TM = new Float32Array(V), TC = new Float32Array(V * 3), TF = new Float32Array(V);
  let v = 0; for (const i of B) for (let k = 0; k < K; k++) for (const e of [k, k + 1]) { TP.set(P.subarray(i * 3, i * 3 + 3), v * 3); TC.set(Cc.subarray(i * 3, i * 3 + 3), v * 3); TM[v] = M[i]; TF[v] = e / K; v++; }
  const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.BufferAttribute(TP, 3)); tg.setAttribute('mag', new THREE.BufferAttribute(TM, 1)); tg.setAttribute('col', new THREE.BufferAttribute(TC, 3)); tg.setAttribute('f', new THREE.BufferAttribute(TF, 1));
  tg.boundingBox = new THREE.Box3(); tg.boundingSphere = new THREE.Sphere();
  trails = new THREE.LineSegments(tg, new THREE.ShaderMaterial({ uniforms: trailU, transparent: true, depthWrite: false, fog: false,
    vertexShader: `attribute float mag, f; attribute vec3 col; uniform mat3 rot; uniform float D, lim, k, spin; varying vec3 vC; varying float vA;
      void main(){ float a = spin * f, c = cos(a), s = sin(a); vec3 q = vec3(c * position.x - s * position.y, s * position.x + c * position.y, position.z);
        vec3 d = normalize(rot * q); gl_Position = projectionMatrix * viewMatrix * vec4(cameraPosition + d * D, 1.0);
        vA = k * smoothstep(lim + 0.4, lim - 0.6, mag) * (d.y > 0.0 ? mix(0.6, 1.0, smoothstep(0.0, 0.05, d.y)) : 0.6 * (1.0 - smoothstep(0.15, 0.55, -d.y))) * clamp(pow(10.0, -0.4 * (mag - 2.5)), 0.45, 1.0) * (1.0 - 0.8 * f); vC = col; }`,
    fragmentShader: `varying vec3 vC; varying float vA; void main(){ gl_FragColor = vec4(mix(vec3(1.0), vC, 0.5), vA); } /* plain alpha: an alpha of 1 would print dark lines over the page backdrop */` }));
  trails.frustumCulled = false; trails.renderOrder = 1; trails.visible = false; sky.add(trails); }
// planets: their directions from the county (already in the scene's frame, so this set's rot stays the identity)
const PLAN = [['Mercury', [1, .93, .85]], ['Venus', [1, .98, .9]], ['Mars', [1, .62, .42]], ['Jupiter', [1, .95, .84]], ['Saturn', [1, .9, .7]], ['Uranus', [.8, .95, 1]]];
const planU = { ...starU, rot: { value: new THREE.Matrix3() } };
const planG = new THREE.BufferGeometry(); planG.setAttribute('position', new THREE.BufferAttribute(new Float32Array(PLAN.length * 3), 3)); planG.setAttribute('mag', new THREE.BufferAttribute(new Float32Array(PLAN.length), 1));
planG.setAttribute('col', new THREE.BufferAttribute(Float32Array.from(PLAN.flatMap(p => p[1])), 3)); planG.boundingBox = new THREE.Box3(); planG.boundingSphere = new THREE.Sphere();
const planets = new THREE.Points(planG, new THREE.ShaderMaterial({ uniforms: planU, vertexShader: starVS, fragmentShader: starFS, transparent: true, depthWrite: false, fog: false }));
planets.frustumCulled = false; planets.renderOrder = 1; sky.add(planets);
const pv = new THREE.Vector3(); window.ccStarU = starU;
function nightSky(ms, sunAlt, moonAlt, moonFrac, cov) { const d = new Date(ms);
  // equatorial (J2000) -> horizon here -> scene: the columns are where the three equatorial axes point
  const R = A.Rotation_EQJ_HOR(d, OBS), col = [];
  for (const v of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) { const h = A.RotateVector(R, new A.Vector(v[0], v[1], v[2], d)); col.push(hor2scene(h, new THREE.Vector3())); }
  starU.rot.value.set(col[0].x, col[1].x, col[2].x, col[0].y, col[1].y, col[2].y, col[0].z, col[1].z, col[2].z);
  // faintest star seen: 1 at sunset, 6.5 once the sun is 18 degrees down; a bright moon up washes out the faintest
  const dark = Math.max(0, Math.min(1, (-sunAlt - 3) / 15)), mUp = Math.max(0, Math.min(1, (moonAlt + 1) / 6));
  starU.lim.value = Math.min(LP_LIM, 1 + 5.5 * dark - 2 * moonFrac * mUp * dark); /* LP_LIM: today's light-polluted sky */ starU.k.value = Math.min(1, (-sunAlt - 1) / 4) > 0 ? Math.min(1, (-sunAlt - 1) / 4) * (1 - .7 * cov) : 0;
  const P = planG.attributes.position.array, M = planG.attributes.mag.array;
  PLAN.forEach(([b], i) => { try { const h = horiz(A.Body[b], d), a = h.altitude * D2R, z = h.azimuth * D2R;
    hor2scene({ x: Math.cos(a) * Math.cos(z), y: -Math.cos(a) * Math.sin(z), z: Math.sin(a) }, pv); P[i * 3] = pv.x; P[i * 3 + 1] = pv.y; P[i * 3 + 2] = pv.z; M[i] = A.Illumination(A.Body[b], d).mag; } catch (e) { M[i] = 99; } });
  planG.attributes.position.needsUpdate = planG.attributes.mag.needsUpdate = true;
  const on = starU.k.value > 0; if (stars) stars.visible = on; planets.visible = on; }

// ---- ground heights (60 m), for the hills' shadows, the open sky and where rain lands
const HC = meta.cols, HR = meta.rows, G = meta.grid;
const hArr = new Uint16Array(HC * HR);
for (let r = 0; r < HR; r++) {
  for (let c = 0; c < HC; c++) hArr[r * HC + c] = THREE.DataUtils.toHalfFloat(elevationAt(c, r));
}
const hT = new THREE.DataTexture(hArr, HC, HR, THREE.RedFormat, THREE.HalfFloatType); hT.magFilter = hT.minFilter = THREE.LinearFilter; hT.needsUpdate = true;
const HGL = `uniform sampler2D hT; uniform vec2 hN; float hAt(vec2 xz){ return texture2D(hT, ((xz + vec2(${cx.toFixed(1)}, ${cy.toFixed(1)})) / ${G.toFixed(1)} + 0.5) / hN).r; }`;

// light picture in county uv (the tiles' vMaskUv): r = light reaching the ground past the hills (soft-edged like the sun's
// own disc), g = share of the open sky seen from the ground. Remade when the sun or moon has moved.
const LW = PHONE ? 1024 : 2048, LH = Math.round(LW * H / W);
const litRT = new THREE.WebGLRenderTarget(LW, LH, { depthBuffer: false, type: THREE.UnsignedByteType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
const litM = new THREE.ShaderMaterial({ uniforms: { hT: { value: hT }, hN: { value: new THREE.Vector2(HC, HR) }, L: { value: new THREE.Vector3(0, 1, 0) } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
  fragmentShader: `${HGL} uniform vec3 L; varying vec2 vUv;
  void main(){ vec2 p = vec2(vUv.x * ${W.toFixed(1)} - ${cx.toFixed(1)}, (1.0 - vUv.y) * ${H.toFixed(1)} - ${cy.toFixed(1)}); float h0 = hAt(p) + 3.0;
    float vis = 0.0;
    if (L.y > -0.01) { vec2 d = normalize(L.xz + vec2(1e-6)); float tn = L.y / max(length(L.xz), 1e-4); float t = 45.0; vis = 1.0;
      for (int i = 0; i < ${PHONE ? 52 : 70}; i++){ float ray = h0 + t * tn; if (ray > 1250.0) break; float th = hAt(p + d * t);
        vis = min(vis, clamp(0.5 + (ray - th) / (0.0095 * t + 25.0), 0.0, 1.0)); t *= 1.1; } }
    float open = 0.0;
    for (int k = 0; k < 8; k++){ float a = float(k) * 0.7853982 + 0.39; vec2 d = vec2(cos(a), sin(a)); float t = 60.0, mx = 0.0;
      for (int i = 0; i < 10; i++){ mx = max(mx, (hAt(p + d * t) - h0) / t); t *= 1.55; } open += 1.0 - sin(atan(max(mx, 0.0))); }
    gl_FragColor = vec4(vis, open / 8.0, 0.0, 1.0); }` });
const litQ = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), litM), litS = new THREE.Scene(), litC = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); litS.add(litQ); litQ.frustumCulled = false;
const lastL = new THREE.Vector3(0, -2, 0);
function bakeLight(dir) { if (dir.angleTo(lastL) < .004) return; lastL.copy(dir); litM.uniforms.L.value.copy(dir);
  const rt = renderer.getRenderTarget(); renderer.setRenderTarget(litRT); renderer.render(litS, litC); renderer.setRenderTarget(rt); }
wx.lit.value = litRT.texture;

// ---- clouds and rain pictures over the box, one per 10 minutes
const cloudArr = new Uint8Array(TW * TH), rainArr = new Uint8Array(TW * TH);
const cloudT = new THREE.DataTexture(cloudArr, TW, TH, THREE.RedFormat, THREE.UnsignedByteType); cloudT.magFilter = cloudT.minFilter = THREE.LinearFilter; cloudT.needsUpdate = true;
const rainT = new THREE.DataTexture(rainArr, TW, TH, THREE.RedFormat, THREE.UnsignedByteType); rainT.magFilter = rainT.minFilter = THREE.LinearFilter; rainT.needsUpdate = true;
wx.cloud.value = cloudT;
const iso = ms => new Date(ms).toISOString().slice(0, 19) + 'Z';
const PW = Math.round((LL.e - LL.w) / .005), PH = Math.round((LL.n - LL.s) / .005);
const bbox = `${LL.s.toFixed(4)},${LL.w.toFixed(4)},${LL.n.toFixed(4)},${LL.e.toFixed(4)}`;
const pixelsOf = async (u) => { const r = await fetch(u, { signal: AbortSignal.timeout(12000) }); if (!r.ok) return null; const b = await r.blob(); if (!/^image\//.test(b.type)) return null;
  const im = await createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0); return { w: im.width, h: im.height, d: g.getImageData(0, 0, im.width, im.height).data }; };
// ---- the towns' lights at night: NASA Black Marble 2016, the VIIRS day/night band's cloud-free night-lights picture
// (about 500 m a pixel, public domain), from GIBS like the cloud pictures. The map's tiles glow with it from sunset to sunrise.
const nightArr = new Uint8Array(TW * TH), nightT = new THREE.DataTexture(nightArr, TW, TH, THREE.RedFormat, THREE.UnsignedByteType);
nightT.magFilter = nightT.minFilter = THREE.LinearFilter; nightT.needsUpdate = true; wx.night.value = nightT;
let nightFade = 1; // the History rewind turns the lights down as today's map dissolves into the old one
const BM = l => `https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0&LAYERS=${l}&CRS=EPSG:4326&BBOX=${bbox}&WIDTH=${PW}&HEIGHT=${PH}&FORMAT=image/png`;
const nightVal = im => { const n = im.w * im.h, o = new Float32Array(n), d = im.d; for (let i = 0; i < n; i++) { const L = .3 * d[i * 4] + .59 * d[i * 4 + 1] + .11 * d[i * 4 + 2]; o[i] = Math.min(1, Math.max(0, (L - 40) / 215)) * 255; } return o; };
// where the photo may glow at night: roads only, roofs cut out; 8 m (16 m on phones); lights/mask.py made it
wx.sbox.value.set(-cx, -cy, W, H);
let maskPx = null;
// kept as strips of 544 rows and unpacked one at a time: whole, the 8 m picture is 215 MB in the browser before it is even used
async function getMask() { try { const [n, w, h] = PHONE || cc.renderer.capabilities.maxTextureSize < 10000 ? ['16m', 5000, 2688] : ['8m', 10000, 5375], a = new Uint8Array(w * h), S = 544;
  const files = Array.from({ length: Math.ceil(h / S) }, (_, k) => fetch(`lights/${n}_${k}.webp`).then(r => { if (!r.ok) throw Error(r.status); return r.blob(); }));
  await Promise.all(files); for (let k = 0; k < files.length; k++) a.set(window.ccOneByte(await createImageBitmap(await files[k]), false).a, k * S * w);
  const t = new THREE.DataTexture(a, w, h, THREE.RedFormat, THREE.UnsignedByteType); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; t.onUpdate = () => { t.image.data = null; }; wx.streets.value = t; maskPx = { a, w, h }; } catch (e) { } }
// kept with the site (lights/night.png, the same picture), so the lights never wait on NASA's server; that server is only the spare
async function getNight() { for (const u of ['lights/night.png', BM('VIIRS_Black_Marble'), BM('VIIRS_CityLights_2012')]) { try { const im = await pixelsOf(u); if (!im) continue;
  resample(im, nightVal, nightArr); nightT.needsUpdate = true; skyGlowBuild(); return; } catch (e) { } } }
// ---- twinkle: distant town lights shimmer through the air. A made-up effect, not data: tiny points (about 2-3 pixels at any distance)
// sit on the brightest speck of lit street in each ~48 m square (the same lit streets and Black Marble lights as the glow above), and
// each flickers on its own; none close up, strongest far away. The speed rides random gusts (1.5-4x) and lulls like wind.
const TW_OK = !LIGHT && !matchMedia('(prefers-reduced-motion: reduce)').matches;
const twU = { mT: { value: maskT }, hT: { value: hT }, hN: { value: new THREE.Vector2(HC, HR) }, t: { value: 0 }, k: { value: 0 }, px: { value: 1 }, vh: { value: 800 } };
let twPts = null;
function buildTwinkle() { if (!TW_OK || !maskPx || twPts) return; const { a, w, h } = maskPx, st = Math.max(2, Math.round(48 / (W / w))), xs = [];
  for (let j = 0; j + st <= h; j += st) for (let i = 0; i + st <= w; i += st) { let b = 0, bi = 0, bj = 0;
    for (let y = j; y < j + st; y++) for (let x = i; x < i + st; x++) { const v = a[y * w + x]; if (v > b) { b = v; bi = x; bj = y; } }
    if (b < 200) continue; const X = -cx + (bi + .5) / w * W, Z = -cy + (bj + .5) / h * H;
    const tu = Math.min(TW - 1, Math.max(0, Math.floor((X - BX) / BW * TW))), tv = Math.min(TH - 1, Math.max(0, Math.floor((Z - BZ) / BH * TH))), nl = nightArr[tv * TW + tu] / 255;
    if (nl < .12) continue; xs.push(X, Math.pow(nl, 1.3), Z); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(xs, 3));
  twPts = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: twU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `${HGL} uniform sampler2D mT; uniform float t, k, px, vh; varying float vA;
      vec2 muOf(vec2 xz){ return vec2((xz.x + ${cx.toFixed(1)}) / ${W.toFixed(1)}, 1.0 - (xz.y + ${cy.toFixed(1)}) / ${H.toFixed(1)}); }
      float h1(float n){ return fract(sin(n) * 43758.5453); }
      void main(){ vec3 p = vec3(position.x, hAt(position.xz) + 4.0, position.z); p.y -= dot(p.xz, p.xz) * ${CK}; vec4 mv = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
        float d = -mv.z, path = 1.0 - smoothstep(0.12, 0.85, abs(normalize(p - cameraPosition).y)), m = smoothstep(300.0, 8000.0, d) * mix(0.6, 1.0, path);
        float r = h1(position.x * 0.0137 + position.z * 0.0291), tt = t * (2.2 + 1.6 * r) + 37.0 * r, i = floor(tt), f = fract(tt); f = f * f * (3.0 - 2.0 * f);
        float n = mix(h1(i * 1.73 + r * 91.0), h1((i + 1.0) * 1.73 + r * 91.0), f);
        /* where many points share a pixel (far away) only a few stay, brighter, so the shimmer stays specks and the total light stays about the same */
        float cp = 48.0 * projectionMatrix[1][1] * 0.5 * vh / max(d, 1.0) / (2.5 * px), cov = cp * cp, keep = min(1.0, cov * 3.0);
        vA = r < keep && texture2D(mT, muOf(position.xz)).r > 0.5 ? k * m * position.y * min(1.0, cov) / keep * (0.4 + 1.1 * smoothstep(0.15, 0.85, n)) : 0.0; gl_PointSize = 2.5 * px; }`,
    fragmentShader: `varying float vA; void main(){ if (vA < 0.004) discard; vec2 q = gl_PointCoord - 0.5; float e = exp(-dot(q, q) * 14.0); gl_FragColor = vec4(vec3(1.0, 0.78, 0.5) * e * vA * 0.6, 1.0); }` }));
  twPts.frustumCulled = false; twPts.renderOrder = 1; twPts.visible = false; scene.add(twPts); maskPx = null; }
// lulls at 1.5-2.2x for 4-30 s, gusts at 2.6-4x for 2-12 s; a gust picks up in about a second and dies away over about three
const twG = { v: 2, to: 2, until: 0, gust: false, ph: 0, now: 0 };
const twStep = dt => { const g = twG; g.now += dt; if (g.now >= g.until) { g.gust = !g.gust; const r = Math.random();
    g.to = g.gust ? 2.6 + 1.4 * r : 1.5 + .7 * r; g.until = g.now + (g.gust ? 2 + 10 * Math.random() ** 1.5 : 4 + 26 * Math.random() ** 1.5); }
  g.v += (g.to - g.v) * (1 - Math.exp(-dt / (g.to > g.v ? .9 : 3))); g.ph = (g.ph + dt * g.v) % 3600; return g.ph; };
// ---- light pollution. The same Black Marble
// lights, spread out the way skyglow spreads (a near blur of about 1.5 km and a far one of about 5 km), light thin layers of air stacked
// from 60 m to about 2.5 km over the box: brightest low over the brightest towns, thinning with height. Seen across the county the
// stack reads as a warm haze over each town. It is a look made from the real lights picture, not a measured skyglow map
const glowArr = new Uint8Array(TW * TH * 2), glowT = new THREE.DataTexture(glowArr, TW, TH, THREE.RGFormat, THREE.UnsignedByteType);
glowT.magFilter = glowT.minFilter = THREE.LinearFilter;
function boxBlur(a, r) { const t = new Float32Array(a.length); for (let pass = 0; pass < 3; pass++) {
  for (let y = 0; y < TH; y++) { let acc = 0; const o = y * TW; for (let x = -r; x <= r; x++) acc += a[o + Math.min(TW - 1, Math.max(0, x))];
    for (let x = 0; x < TW; x++) { t[o + x] = acc / (2 * r + 1); acc += a[o + Math.min(TW - 1, x + r + 1)] - a[o + Math.max(0, x - r)]; } }
  for (let x = 0; x < TW; x++) { let acc = 0; for (let y = -r; y <= r; y++) acc += t[Math.min(TH - 1, Math.max(0, y)) * TW + x];
    for (let y = 0; y < TH; y++) { a[y * TW + x] = acc / (2 * r + 1); acc += t[Math.min(TH - 1, y + r + 1) * TW + x] - t[Math.max(0, y - r) * TW + x]; } } } return a; }
function skyGlowBuild() { const n = TW * TH, a = new Float32Array(n), b = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = b[i] = nightArr[i] / 255;
  boxBlur(a, Math.max(1, Math.round(500 / RES))); boxBlur(b, Math.max(2, Math.round(1700 / RES))); let ma = 1e-3, mb = 1e-3; for (let i = 0; i < n; i++) { if (a[i] > ma) ma = a[i]; if (b[i] > mb) mb = b[i]; }
  for (let i = 0; i < n; i++) { glowArr[i * 2] = Math.round(255 * Math.min(1, a[i] / ma)); glowArr[i * 2 + 1] = Math.round(255 * Math.min(1, b[i] / mb)); } glowT.needsUpdate = true; }
// v2: a volume of air over the
// county only, marched like the clouds. At each point the light comes from the towns below (near blur low down, the wide one higher
// up, so each town's glow widens into a dome as it rises) and thins with height (about 2.2 km scale height, up to 7 km; taller, same opacity). The ground and the
// county's sides hide what is behind them, and nothing is drawn outside the county's edge
const GLOW_TOP = 7000, GLOW_ST = LIGHT ? 0 : PHONE ? 28 : 64;
const glowU = { gT: { value: glowT }, mT: { value: maskT }, hT: { value: hT }, hN: { value: new THREE.Vector2(HC, HR) }, box: wx.box, nk: wx.nk, on: wx.on, cov: { value: 0 },
  bmin: { value: new THREE.Vector3(-cx, -CDMAX, -cy) }, bmax: { value: new THREE.Vector3(W - cx, GLOW_TOP, H - cy) } };
const glowG = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.ShaderMaterial({ uniforms: glowU, transparent: true, depthWrite: false, depthTest: false, side: THREE.BackSide, premultipliedAlpha: true,
  vertexShader: `uniform vec3 bmin, bmax; varying vec3 vW; void main(){ vW = mix(bmin, bmax, position + 0.5); gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }`,
  fragmentShader: `${HGL} ${CVGL} uniform sampler2D gT, mT; uniform vec4 box; uniform vec3 bmin, bmax; uniform float nk, on, cov; varying vec3 vW;
  vec2 muOf(vec2 xz){ return vec2((xz.x + ${cx.toFixed(1)}) / ${W.toFixed(1)}, 1.0 - (xz.y + ${cy.toFixed(1)}) / ${H.toFixed(1)}); }
  void main(){ float K = nk * on * smoothstep(-800.0, 200.0, cameraPosition.y); if (K < 0.002) discard; vec3 ro = cameraPosition,   /* seen from beside the block's walls (camera below the ground's level) the air over the county showed as a grainy patch: it fades out there */
     rd = normalize(vW - ro);
    vec3 ia = 1.0 / rd, t0 = (bmin - ro) * ia, t1 = (bmax - ro) * ia, tmn = min(t0, t1), tmx = max(t0, t1);
    float tn = max(max(max(tmn.x, tmn.y), tmn.z), 0.0), tf = min(min(tmx.x, tmx.y), tmx.z); tf = min(tf, length(vW - ro)); if (!(tf > tn + 1.0)) discard;
    // the county block between the camera and the air hides it (seen from the side or from underneath)
    if (ro.y < bmax.y) for (int k = 0; k < 16; k++) { vec3 q = CV(ro + rd * (tn * (float(k) + 0.5) / 16.0)); if (q.y > ${meta.zmin.toFixed(1)} && texture2D(mT, muOf(q.xz)).r > 0.5 && q.y < hAt(q.xz)) discard; }
    float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), dt = (tf - tn) / ${GLOW_ST}.0, sum = 0.0; vec3 col = vec3(0.0);
    vec2 e = vec2(${(2500 / W).toFixed(6)}, ${(2500 / H).toFixed(6)});
    for (int i = 0; i < ${GLOW_ST}; i++){ vec3 p = CV(ro + rd * (tn + (float(i) + jit) * dt)); vec2 mu = muOf(p.xz);
      if (p.y < hAt(p.xz) && texture2D(mT, mu).r > 0.5) break;   // reached the ground
      // inside the county only, softly toward its edge
      if (texture2D(mT, mu).r < 0.5) continue; float m = smoothstep(0.5, 1.0, 0.25 * (texture2D(mT, mu + vec2(e.x, 0.0)).r + texture2D(mT, mu - vec2(e.x, 0.0)).r + texture2D(mT, mu + vec2(0.0, e.y)).r + texture2D(mT, mu - vec2(0.0, e.y)).r)); if (m < 0.01) continue;   /* the air thins out over the last 2-3 km to the county's edge, so it has no hard walls */
      vec2 g = texture2D(gT, (p.xz - box.xy) / box.zw).rg; float h = clamp(p.y / ${GLOW_TOP}.0, 0.0, 1.0);
      float v = mix(g.r, g.g, smoothstep(0.0, 0.5, h)), d = m * pow(v, 1.6) * exp(-p.y / 2200.0) * (1.0 - smoothstep(0.8, 1.0, h));
      float a = d * dt * 0.00006; sum += a; col += a * mix(vec3(1.0, 0.62, 0.34), vec3(0.92, 0.58, 0.48), h); }
    float A = 0.35 * (1.0 - exp(-2.0 * sum * K * (1.0 + 0.8 * cov)));   /* thin from above, never more than half-covering edge-on */ if (A < 0.003) discard; gl_FragColor = vec4(col / max(sum, 1e-5) * A, A); }` }));
glowG.frustumCulled = false; glowG.renderOrder = 2; glowG.visible = false; scene.add(glowG);
{ const was = scene.onBeforeRender; scene.onBeforeRender = function (...a) { glowG.visible = wx.nk.value * wx.on.value > .002 && !LIGHT; if (was) was.apply(this, a); }; }
// sample a lat/lon picture (north-up, the request's box) at a texel's place, moved by dE/dN metres
const MLAT = 111320, MLON = 111320 * Math.cos(LAT * D2R);
function resample(img, val, out, dE = 0, dN = 0) { const { w, h } = img, v = val(img);
  for (let i = 0; i < TW * TH; i++) { const la = TLL[i * 2] + dN / MLAT, lo = TLL[i * 2 + 1] + dE / MLON;
    const fx = (lo - LL.w) / (LL.e - LL.w) * w - .5, fy = (LL.n - la) / (LL.n - LL.s) * h - .5, x0 = Math.max(0, Math.min(w - 2, Math.floor(fx))), y0 = Math.max(0, Math.min(h - 2, Math.floor(fy)));
    const ax = Math.min(1, Math.max(0, fx - x0)), ay = Math.min(1, Math.max(0, fy - y0)), k = y0 * w + x0;
    out[i] = Math.round((v[k] * (1 - ax) + v[k + 1] * ax) * (1 - ay) + (v[k + w] * (1 - ax) + v[k + w + 1] * ax) * ay); } }
// GeoColor to cloud (0-255). Day: clouds are the white, grey-to-bluish bright parts (brown and green land, dark water and grey
// towns stay under the threshold). Night: GeoColor shows clouds grey from the infrared and low cloud and fog light blue over a dark
// background with orange city lights; light shines through fog, so city-light pixels take the cloud around them.
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const geoCloud = (day) => img => { const n = img.w * img.h, d = img.d, o = new Float32Array(n), fl = [];
  for (let i = 0; i < n; i++) { const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2], a = d[i * 4 + 3]; if (a < 128) { o[i] = 0; continue; }
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255, rb = b / Math.max(r, 1), sat = (Math.max(r, g, b) - Math.min(r, g, b)) / Math.max(1, Math.max(r, g, b));
    const dd = sm(.42, .74, lum) * sm(.72, .92, rb) * (1 - sm(.3, .5, sat) * (rb < 1.05 ? 1 : 0));
    const dn = sm(.19, .45, lum) * sm(.82, 1.0, rb);
    o[i] = 255 * (dn + (dd - dn) * day); if (day < .5 && rb < .9 && lum > .18) { o[i] = -1; fl.push(i); } }
  for (let p = 0; p < 12; p++) { let left = 0; const q = o.slice(); for (let i = 0; i < n; i++) if (q[i] < 0) { let s = 0, k = 0; for (const j of [i - 1, i + 1, i - img.w, i + img.w]) if (j >= 0 && j < n && q[j] >= 0) { s += q[j]; k++; } if (k) o[i] = s / k; else left++; } if (!left) break; }
  for (let i = 0; i < n; i++) if (o[i] < 0) o[i] = 0;
  if (fl.length) for (let p = 0; p < 6; p++) { const q = o.slice(); for (const i of fl) { let s = 0, k = 0; for (const j of [i - 1, i + 1, i - img.w, i + img.w, i - img.w - 1, i - img.w + 1, i + img.w - 1, i + img.w + 1]) if (j >= 0 && j < n) { s += q[j]; k++; } o[i] = s / k; } }
  return o; };
// NEXRAD composite colours (IEM n0q palette, index i = -32.5 + i/2 dBZ) to rain rate, 0-255 = log scale of mm/h
const PAL = 'ffffff,85718f,85728f,86738d,87758b,87768b,887789,897987,897a87,8a7b85,8b7d84,8b7e84,8c7f82,8d8180,8d8280,8e837e,8f847c,8f857c,90877b,918879,918979,928b77,938d75,969153,989457,9b975b,9d9a60,a09d64,a3a068,a5a36d,a8a671,aaa976,adac7a,b0af7e,b2b283,b7b88c,babb90,bdbe94,bfc199,c2c49d,c4c7a2,c7caa6,cacdaa,ccd0af,d2d4b4,cfd2b4,c9ccb4,c6c9b4,c3c7b4,c0c4b4,bdc1b4,b9beb4,b6bbb4,b3b9b4,b0b6b4,adb3b4,aab0b4,a4abb4,a0a8b4,9da5b4,9aa2b4,97a0b4,949db4,919ab4,949bb5,9098b4,8c95b3,8892b2,808cb0,7c89af,7886ae,7483ac,7080ab,6c7daa,6779a9,6376a8,5f73a7,5b70a6,576da4,4f67a2,4b64a1,4761a0,435e9f,415b9e,4361a2,4568a6,486faa,4a76ae,4d7db2,4f84b6,518bbb,5699c3,599fc7,5ba6cb,5eadcf,60b4d4,62bbd8,65c2dc,67c9e0,6ad0e4,6fd6e8,68d6d7,59d6b3,52d6a2,4bd690,43d67e,3cd66d,35d65b,11d518,11d117,10cd17,10c816,10c416,0fbc15,0fb714,0eb314,0eaf13,0eab13,0da612,0da212,0d9e11,0c9911,0c9510,0c9110,0b880f,0b840e,0a800e,0a7c0d,0a770d,09730c,096f0c,096b0b,08660b,08620a,095e09,327308,467d08,5b8807,6f9207,849d06,98a806,adb205,c1bd05,d6c704,ead204,ffe200,ffd800,ffd300,ffce00,ffc900,ffc400,ffc000,ffbb00,ffb600,ffb100,ffac00,ffa700,ffa200,ff9900,ff9400,ff8f00,ff8a00,ff8500,ff8000,ff0000,f80000,f10000,ea0000,e30000,d50000,cd0000,c60000,bf0000,b80000,b10000,aa0000,a30000,9b0000,940000,8d0000,7f0000,780000,710000,ffffff,fff5ff,ffeaff,ffdfff,ffd4ff,ffc9ff,ffbeff,ffb3ff,ff9dff,ff92ff,ff75ff,fc6bfd,f960fa,f656f7,f34bf4,f040f1,ed36ef,ea2bec,e720e9,e10be3,b200ff,ac00fc,a400f7,9b00f4,9300ef,8800ea,8300e8,7900e2,7200dd,6900db'.split(',');
const DBZ = new Map(); PAL.forEach((h, i) => { if (i) DBZ.set(parseInt(h, 16), -32.5 + i / 2); });
const rainOf = img => { const n = img.w * img.h, d = img.d, o = new Float32Array(n);
  for (let i = 0; i < n; i++) { if (d[i * 4 + 3] < 128) continue; const z = DBZ.get(d[i * 4] << 16 | d[i * 4 + 1] << 8 | d[i * 4 + 2]); if (z === undefined || z < 20) continue;   // below 20 dBZ is clear-air return (insects, dust, inversions) or virga, not rain reaching the ground
    const mmh = Math.pow(Math.pow(10, z / 10) / 200, 1 / 1.6); o[i] = Math.min(255, 255 * Math.log2(1 + mmh) / 7); } return o; }; // 127 mm/h = 255

// Radar clutter. The radar sees things that aren't rain: the wind farms in the
// Montezuma Hills (across the river from Antioch) and Altamont Pass return 30-60 dBZ every scan, and on calm nights a temperature
// inversion bends the beam into the ground. So radar rain is kept only (1) where the satellite sees cloud over that spot (rain falls
// from cloud; echoes under a clear sky are clutter) and (2) where the echo is not there in nearly every scan of the day (rain moves,
// turbines don't), nor seen under a clear sky in three or more scans today (the wind farms often sit under night fog).
let clut = null, clutN = 0;
function clutterMask() { if (clut && clutN === rad.size + sat.size) return clut; const N = rad.size, c = new Uint16Array(TW * TH), q = new Uint8Array(TW * TH); clutN = N + sat.size; clut = new Uint8Array(TW * TH);
  for (const [t, f] of rad) { const a = f.a; for (let i = 0; i < a.length; i++) if (a[i] > 5) c[i]++;
    // an echo under a clear sky (satellite) can't be rain: a spot that does that in 3 or more scans today is clutter
    // (the satellite picture from the same 10 minutes, and no cloud anywhere within 2 texels, so a storm's edge never counts)
    const ts = before(sat, t); if (ts === null || t - ts > 9e5) continue; const cw = satArr(sat.get(ts), cloudH);
    for (let r = 0; r < TH; r++) for (let x = 0; x < TW; x++) { const i = r * TW + x; if (a[i] <= 5 || q[i] === 255) continue; let cl = 0;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const yy = r + dy, xx = x + dx; if (yy >= 0 && yy < TH && xx >= 0 && xx < TW) cl = Math.max(cl, cw[yy * TW + xx]); }
      if (cl < 40) q[i]++; } }
  for (let i = 0; i < c.length; i++) clut[i] = q[i] >= 3 || (N >= 24 && c[i] >= N * .7 && q[i] >= 1) ? 1 : 0; return clut; }   // there all day AND seen at least once under clear sky (an all-day storm stays)
function unclutter(cloudSeen) { const m = clutterMask();   // cloudSeen false: no satellite picture near this time, so the cloud test is skipped
  for (let r = 0; r < TH; r++) for (let x = 0; x < TW; x++) { const i = r * TW + x; if (!rainArr[i]) continue; if (m[i]) { rainArr[i] = 0; continue; }
    let cl = 0, n = 0; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const yy = r + dy, xx = x + dx; if (yy >= 0 && yy < TH && xx >= 0 && xx < TW) { cl += cloudArr[yy * TW + xx]; n++; } }
    if (cloudSeen && cl / n < 115) rainArr[i] = 0; } }   // under 45% cloud around it (5 x 5 texels): no rain
const sat = new Map(), rad = new Map(); let obs = null, cloudH = 1500;
const GIBS = t => `https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0&LAYERS=GOES-West_ABI_GeoColor&CRS=EPSG:4326&BBOX=${bbox}&WIDTH=${PW}&HEIGHT=${PH}&FORMAT=image/png&TIME=${iso(t)}`;
const IEM = t => `https://mesonet.agron.iastate.edu/cgi-bin/wms/nexrad/n0q-t.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&LAYERS=nexrad-n0q-wmst&SRS=EPSG:4326&BBOX=${LL.w.toFixed(4)},${LL.s.toFixed(4)},${LL.e.toFixed(4)},${LL.n.toFixed(4)}&WIDTH=${PW}&HEIGHT=${PH}&FORMAT=image/png&TRANSPARENT=true&TIME=${iso(t)}`;
// cloud heights. Bases: the lowest cloud layer reported by the airport weather stations around the county (NWS latest
// observations, metres above each station, plus the station's height), blended across the map by distance. Thickness: the moist
// layers of the latest Oakland weather balloon (NWS radiosonde, from the Iowa Environmental Mesonet archive), where the air is
// within a few per cent of saturation. Without a balloon layer the cloud is drawn 600 m thick.
const STN = [['KCCR', 37.9897, -122.0569, 7], ['KLVK', 37.6934, -121.8204, 120], ['KOAK', 37.7213, -122.2208, 3], ['KHWD', 37.6589, -122.1217, 16],
  ['KSUU', 38.2627, -121.9275, 18], ['KAPC', 38.2132, -122.2807, 10], ['KSCK', 37.8942, -121.2386, 8], ['KTCY', 37.6891, -121.4417, 59],
  ['KSFO', 37.619, -122.375, 4], ['KDVO', 38.1436, -122.5561, 1]];
// Both change over the day, so each moment on the dial uses the station reports from within 90 minutes of it and the latest balloon
// launched before it (they go up at 4 AM and 4 PM local); the forecast hours use the latest of each.
let stnHist = [], snds = [];
const parseOb = (el, p) => { const lay = (p.cloudLayers || []).filter(l => l.base && l.base.value != null && !/CLR|SKC/.test(l.amount || '')).sort((a, b) => a.base.value - b.base.value);
  const fog = (p.presentWeather || []).some(w => /fog/i.test(w.weather || '')) || /fog/i.test(p.textDescription || '');
  return { t: Date.parse(p.timestamp), fog, base: fog ? el : lay.length ? el + lay[0].base.value : null, wdir: p.windDirection && p.windDirection.value, wspd: p.windSpeed && p.windSpeed.value }; };
async function getStation([id, la, lo, el]) { try {
  const j = await fetch(`https://api.weather.gov/stations/${id}/observations?start=${iso(dayStart() - 2 * 36e5)}&limit=80`, { signal: AbortSignal.timeout(10000) }).then(r => r.json());
  const h = (j.features || []).map(f => parseOb(el, f.properties || {})).filter(o => o.t > 0).sort((a, b) => a.t - b.t); return h.length ? { id, la, lo, el, h } : null; } catch (e) { return null; } }
async function getSounding(t) { const ts = new Date(t).toISOString().slice(0, 13).replace(/[-T]/g, '') + '00';
  try { const j = await fetch(`https://mesonet.agron.iastate.edu/json/raob.py?ts=${ts}&station=KOAK`, { signal: AbortSignal.timeout(8000) }).then(r => r.json());
    const pr = j.profiles && j.profiles[0] && j.profiles[0].profile; if (!pr || pr.length < 10) return null;
    const L = pr.filter(l => l.hght != null && l.tmpc != null && l.dwpc != null).sort((a, b) => a.hght - b.hght), out = []; let cur = null;
    for (const l of L) { const rh = Math.exp(17.625 * l.dwpc / (243.04 + l.dwpc) - 17.625 * l.tmpc / (243.04 + l.tmpc));
      if (rh >= .9) { if (!cur) cur = [l.hght, l.hght]; else cur[1] = l.hght; } else if (cur) { out.push(cur); cur = null; } }
    if (cur) out.push(cur); return { t, moist: out.filter(c => c[0] < 12000) }; } catch (e) { return null; } }
async function getObs() { const t0 = Math.floor((Date.now() - 2 * 36e5) / 432e5) * 432e5, want = []; for (let k = 0; k < 4; k++) want.push(t0 - k * 432e5);
  const [s, m] = await Promise.all([Promise.all(STN.map(getStation)), Promise.all(want.map(getSounding))]);
  stnHist = s.filter(Boolean); snds = m.filter(Boolean).sort((a, b) => a.t - b.t); hCache.clear(); for (const f of fc.values()) f.x = null;
  const k = stnHist.find(x => x.id === 'KCCR') || stnHist[0], o = k && k.h[k.h.length - 1]; obs = o ? { t: o.t, wdir: o.wdir, wspd: o.wspd, base: o.base, fog: o.fog } : null; }
// heights are smooth across the county (a blend between stations), so they're kept on a grid 8 times coarser than the cloud picture
const HW = Math.ceil(TW / 8), HH = Math.ceil(TH / 8), HN = HW * HH, HLL = new Float32Array(HN * 2), hFull = new Int32Array(HN);
for (let r = 0; r < HH; r++) for (let c = 0; c < HW; c++) { const k = Math.min(TH - 1, r * 8 + 4) * TW + Math.min(TW - 1, c * 8 + 4), i = r * HW + c; hFull[i] = k; HLL[i * 2] = TLL[k * 2]; HLL[i * 2 + 1] = TLL[k * 2 + 1]; }
const hbArr = new Uint16Array(HN * 2), hbT = new THREE.DataTexture(hbArr, HW, HH, THREE.RGFormat, THREE.HalfFloatType);   // half floats: whole bytes (20 m steps) drew contour rings on flat cloud tops
hbT.magFilter = hbT.minFilter = THREE.LinearFilter;
let hLo = 0, hHi = 2000, baseM = 1500; const hCache = new Map();
// the heights at time T: bases (B), tops (Tp), as a texture (hb), their range, mean and the satellite parallax height
function heightsAt(T) { const key = Math.round(Math.min(T, Date.now()) / 18e5); if (hCache.has(key)) return hCache.get(key); const Tk = key * 18e5;
  let sd = null; for (const x of snds) if (x.t - 36e5 <= Tk) sd = x; if (!sd) sd = snds[0]; const moist = sd ? sd.moist : [];
  const topOf = b => { for (const [lo, hi] of moist) if (hi > b + 40 && lo < b + 700) return Math.max(hi, b + 80); return b + 600; };
  const B0 = []; for (const x of stnHist) { let o = null; for (const y of x.h) if (Math.abs(y.t - Tk) < 54e5 && (!o || Math.abs(y.t - Tk) < Math.abs(o.t - Tk))) o = y; if (o && o.base != null) B0.push({ la: x.la, lo: x.lo, base: o.base }); }
  const cl = Math.cos(37.9 * D2R), b0 = moist.length ? moist[0][0] : 1500, B = new Float32Array(HN), Tp = new Float32Array(HN), hb = new Uint16Array(HN * 2); let sb = 0, st = 0, lo = 1e9, hi = 0;
  for (let i = 0; i < HN; i++) { let b = b0;
    if (B0.length) { let w = 0, s = 0; for (const x of B0) { const dy = HLL[i * 2] - x.la, dx = (HLL[i * 2 + 1] - x.lo) * cl, wt = 1 / (dx * dx + dy * dy + 1e-6); w += wt; s += wt * x.base; } b = s / w; }
    b = Math.min(4800, Math.max(0, b)); const t = Math.min(HMAX, topOf(b)); B[i] = b; Tp[i] = t;
    hb[i * 2] = THREE.DataUtils.toHalfFloat(b / HMAX); hb[i * 2 + 1] = THREE.DataUtils.toHalfFloat(t / HMAX); sb += b; st += t; lo = Math.min(lo, b); hi = Math.max(hi, t); }
  const r = { B, Tp, hb, lo, hi, base: sb / HN, cloudH: Math.round(st / HN / 50) * 50 }; hCache.set(key, r); if (hCache.size > 120) hCache.delete(hCache.keys().next().value); return r; }
// ---- the next 24 hours: NOAA's HRRR forecast model (3 km grid, hourly), served to browsers by Open-Meteo, read on a grid of points
// over the county: total, low (below 2 km), middle (2-6 km) and high (above 6 km) cloud cover and each hour's rain. Drawn with the
// same clouds and rain as the satellite and radar. Middle and high cloud sit at those layers' heights; low cloud at the bases the
// stations measure now.
const FX = PHONE ? 12 : 16, FY = PHONE ? 6 : 9, fc = new Map(); let fcAt = 0;
async function getForecast() { try {
  const la = [], lo = []; for (let y = 0; y < FY; y++) for (let x = 0; x < FX; x++) { la.push((LL.n - (y + .5) / FY * (LL.n - LL.s)).toFixed(4)); lo.push((LL.w + (x + .5) / FX * (LL.e - LL.w)).toFixed(4)); }
  const j = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${la}&longitude=${lo}&hourly=cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,precipitation&models=gfs_hrrr&timezone=GMT&forecast_hours=26`, { signal: AbortSignal.timeout(15000) }).then(r => r.json());
  const P = Array.isArray(j) ? j : [j]; if (P.length !== FX * FY || !P[0].hourly) return;
  P[0].hourly.time.forEach((ts, k) => { const g = n => Float32Array.from(P, p => +(p.hourly[n] && p.hourly[n][k]) || 0);
    fc.set(Date.parse(ts + 'Z'), { c: g('cloud_cover'), l: g('cloud_cover_low'), m: g('cloud_cover_mid'), h: g('cloud_cover_high'), r: g('precipitation'), x: null }); });
  fcAt = Date.now(); for (const t of [...fc.keys()]) if (t < Date.now() - 2 * 36e5) fc.delete(t); } catch (e) { } }
// ---- temperature at each town.
// The same HRRR model at each town's centre: its hourly analyses for the hours already past today, its forecast after.
let TP = null, tpAt = 0;
async function getTemps() { try {
  const pl = (await window.cc.loadJSON('bounds/places.json')).places.filter(p => p.c), ll = pl.map(p => sceneLL(p.c[0], p.c[1]));
  const hrs = Math.ceil((Date.now() - dayStart()) / 36e5) + 3;
  const j = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${ll.map(q => q[0].toFixed(4))}&longitude=${ll.map(q => q[1].toFixed(4))}&hourly=temperature_2m&temperature_unit=fahrenheit&models=gfs_hrrr&timezone=GMT&past_hours=${hrs}&forecast_hours=26`, { signal: AbortSignal.timeout(15000) }).then(r => r.json());
  const P = Array.isArray(j) ? j : [j]; if (P.length !== pl.length || !P[0].hourly) return;
  TP = { t: P[0].hourly.time.map(ts => Date.parse(ts + 'Z')), by: new Map(pl.map((p, i) => [p.n, P[i].hourly.temperature_2m])) }; tpAt = Date.now(); } catch (e) { } }
// °F at a town at time T (straight line between the model's hours), or null
function tempAt(name, t) { if (!TP) return null; const v = TP.by.get(name), ts = TP.t; if (!v) return null; let k = 0; while (k < ts.length - 2 && ts[k + 1] <= t) k++;
  const a = v[k], b = v[k + 1]; if (a == null || b == null || t < ts[0] - 36e5 || t > ts[ts.length - 1] + 36e5) return a ?? b ?? null; const u = Math.max(0, Math.min(1, (t - ts[k]) / (ts[k + 1] - ts[k]))); return a + (b - a) * u; }
// cold blue -> cool cyan -> mild green -> warm yellow -> hot orange -> red
const TCOL = [[30, [70, 110, 235]], [45, [70, 180, 230]], [58, [90, 200, 140]], [70, [235, 205, 70]], [85, [245, 140, 50]], [100, [220, 50, 45]]];
function tempCol(f) { let i = 0; while (i < TCOL.length - 2 && f > TCOL[i + 1][0]) i++; const [fa, ca] = TCOL[i], [fb, cb] = TCOL[i + 1], u = Math.max(0, Math.min(1, (f - fa) / (fb - fa)));
  return `rgb(${ca.map((c, j) => Math.round(c + (cb[j] - c) * u))})`; }
// bounds.js asks this for each town name it draws
window.ccTownTemp = name => { if (!active) return null; const f = tempAt(name, T); return f == null ? null : { f: Math.round(f), col: tempCol(f) }; };

// a forecast hour as texels: cloud (0-255), rain (same log scale as the radar) and per-texel base/top
const grid = a => ({ w: FX, h: FY, a });
function fcFrame(f) { if (f.x) return f.x; const N = TW * TH, c = new Uint8Array(N), r = new Uint8Array(N), l = new Uint8Array(N), m = new Uint8Array(N), h = new Uint8Array(N), hb = new Uint16Array(HN * 2), now = heightsAt(Date.now());
  resample(grid(f.c), g => g.a.map(v => v * 2.55), c); resample(grid(f.r), g => g.a.map(v => Math.min(255, 255 * Math.log2(1 + v) / 7)), r);
  resample(grid(f.l), g => g.a.map(v => v * 2.55), l); resample(grid(f.m), g => g.a.map(v => v * 2.55), m); resample(grid(f.h), g => g.a.map(v => v * 2.55), h);
  let lo = 1e9, hi = 0;
  for (let i = 0; i < HN; i++) { const k = hFull[i], wl = l[k], wm = m[k], wh = h[k], S = wl + wm + wh; let b = now.B[i], t = now.Tp[i];
    if (S > 2) { b = (wl * now.B[i] + wm * 2400 + wh * 6500) / S; t = (wl * now.Tp[i] + wm * 4200 + wh * 7800) / S; }
    t = Math.min(HMAX, Math.max(t, b + 80)); hb[i * 2] = THREE.DataUtils.toHalfFloat(b / HMAX); hb[i * 2 + 1] = THREE.DataUtils.toHalfFloat(t / HMAX);
    if (c[k] > 5) { lo = Math.min(lo, b); hi = Math.max(hi, t); } }
  if (lo > hi) { lo = now.lo; hi = now.hi; }
  return f.x = { c, r, hb, lo, hi }; }
async function getFrames(times) { const q = times.slice(), jobs = [];
  for (let k = 0; k < (PHONE ? 4 : 8); k++) jobs.push((async () => { while (q.length) { const t = q.shift();
    if (!sat.has(t)) { const img = await pixelsOf(GIBS(t)).catch(() => null); let any = false; if (img) for (let i = 3; i < img.d.length; i += 4) if (img.d[i] > 0) { any = true; break; }
      if (img && any) { const day = sm(-8, 5, skyAt(t).sAlt); sat.set(t, { img, day, a: null }); } }
    if (!rad.has(t)) { const img = await pixelsOf(IEM(t)).catch(() => null); if (img) rad.set(t, { a: (() => { const o = new Uint8Array(TW * TH); resample(img, rainOf, o); return o; })() }); }
    done++; prep(.1 + .8 * done / total); } })());
  let done = 0; const total = times.length; await Promise.all(jobs); }
// a satellite frame's cloud texels at the current cloud height (parallax moved back)
// the satellite's 1 km pixels, smoothed (three box passes = a gaussian about 1 km wide) so cloud edges are round, not square
function soften(a, w, h, r) { const t = new Float32Array(w * h); for (let i = 0; i < a.length; i++) t[i] = a[i]; const u = new Float32Array(w * h);
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < h; y++) { let s = 0; const o = y * w; for (let x = -r; x <= r; x++) s += t[o + Math.min(w - 1, Math.max(0, x))];
      for (let x = 0; x < w; x++) { u[o + x] = s / (2 * r + 1); s += t[o + Math.min(w - 1, x + r + 1)] - t[o + Math.max(0, x - r)]; } }
    for (let x = 0; x < w; x++) { let s = 0; for (let y = -r; y <= r; y++) s += u[Math.min(h - 1, Math.max(0, y)) * w + x];
      for (let y = 0; y < h; y++) { t[y * w + x] = s / (2 * r + 1); s += u[Math.min(h - 1, y + r + 1) * w + x] - u[Math.max(0, y - r) * w + x]; } } }
  for (let i = 0; i < a.length; i++) a[i] = Math.round(t[i]); }
const satArr = (f, ch) => { if (!f.a || f.h !== ch) { f.a = f.a || new Uint8Array(TW * TH); resample(f.img, geoCloud(f.day), f.a, PAR.e * ch, PAR.n * ch); soften(f.a, TW, TH, PHONE ? 1 : 2); f.h = ch; } return f.a; };
const before = (m, T) => { let b = null; for (const t of m.keys()) if (t <= T + 1 && (b === null || t > b)) b = t; if (b === null) for (const t of m.keys()) if (b === null || t < b) b = t; return b; };

// ---- clouds as a volume, ray-marched on the graphics chip (the usual way games and films draw clouds: march along each view
// ray through a density field, light each step by marching toward the sun). Where the cloud is and how much: the satellite cover
// texture; its base and top: the station and balloon heights above. The 3D noise only gives the cloud its billows and ragged
// edges finer than the satellite's 1 km pixels, and slowly churns in place; it never moves a cloud.
const NS = 32, nzArr = new Uint8Array(NS * NS * NS);
{ const lat = (P, seed) => { const a = new Float32Array(P * P * P); let x = seed; for (let i = 0; i < a.length; i++) { x = (x * 16807) % 2147483647; a[i] = x / 2147483647; } return a; };
  const oct = [[4, 11, .55], [8, 23, .3], [16, 47, .15]].map(([P, sd, w]) => [P, lat(P, sd), w]), f = t => t * t * (3 - 2 * t);
  for (let z = 0; z < NS; z++) for (let y = 0; y < NS; y++) for (let x = 0; x < NS; x++) { let v = 0;
    for (const [P, L, w] of oct) { const gx = x * P / NS, gy = y * P / NS, gz = z * P / NS, ix = Math.floor(gx), iy = Math.floor(gy), iz = Math.floor(gz), fx = f(gx - ix), fy = f(gy - iy), fz = f(gz - iz);
      const at = (a, b, c) => L[((a % P) * P + (b % P)) * P + (c % P)];
      const l = (a, b, c) => at(ix + a, iy + b, iz + c);
      v += w * ((((l(0, 0, 0) * (1 - fx) + l(1, 0, 0) * fx) * (1 - fy) + (l(0, 1, 0) * (1 - fx) + l(1, 1, 0) * fx) * fy) * (1 - fz)) + (((l(0, 0, 1) * (1 - fx) + l(1, 0, 1) * fx) * (1 - fy) + (l(0, 1, 1) * (1 - fx) + l(1, 1, 1) * fx) * fy) * fz)); }
    nzArr[(z * NS + y) * NS + x] = Math.round(255 * v); } }
const nzT = new THREE.Data3DTexture(nzArr, NS, NS, NS); nzT.format = THREE.RedFormat; nzT.magFilter = nzT.minFilter = THREE.LinearFilter; nzT.wrapS = nzT.wrapT = nzT.wrapR = THREE.RepeatWrapping; nzT.needsUpdate = true;
const STEPS = LIGHT ? 20 : PHONE ? 32 : 56, LSTEPS = PHONE ? 2 : 3;
const cloudU = { cT: { value: cloudT }, rT: { value: rainT }, mT: { value: maskT }, hbT: { value: hbT }, nT: { value: nzT }, hT: { value: hT }, hN: { value: new THREE.Vector2(HC, HR) }, box: wx.box,
  bmin: { value: new THREE.Vector3(-cx, 0, -cy) }, bmax: { value: new THREE.Vector3(W - cx, 2000, H - cy) }, lc: { value: new THREE.Color(1, 1, 1) }, sc: { value: new THREE.Color(.6, .65, .7) }, dir: wx.dir, time: { value: 0 }, op: { value: 1 } };
const clouds = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.ShaderMaterial({ uniforms: cloudU, transparent: true, depthWrite: false, depthTest: false, side: THREE.BackSide, premultipliedAlpha: true,
  vertexShader: `uniform vec3 bmin, bmax; varying vec3 vW; void main(){ vW = mix(bmin, bmax, position + 0.5); gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }`,
  fragmentShader: `precision highp sampler3D; ${HGL} ${CVGL} uniform sampler2D cT, rT, mT, hbT; uniform sampler3D nT; uniform vec4 box; uniform vec3 bmin, bmax, lc, sc, dir; uniform float time, op; varying vec3 vW;
  vec2 muOf(vec2 xz){ return vec2((xz.x + ${cx.toFixed(1)}) / ${W.toFixed(1)}, 1.0 - (xz.y + ${cy.toFixed(1)}) / ${H.toFixed(1)}); }
  float dens(vec3 p, float c, vec2 hb){ float h = (p.y - hb.x) / max(hb.y - hb.x, 40.0); if (h <= 0.0 || h >= 1.0) return 0.0;
    // tops heap up unevenly at two sizes (mounds a few km across, lumps under a km), so the layer has hills and hollows on top;
    // only the densest parts reach the measured top
    float nb = 0.65 * texture(nT, vec3(p.xz / 16000.0, 0.37 + time * 0.0015)).r + 0.35 * texture(nT, vec3(vec2(0.8 * p.x - 0.6 * p.z, 0.6 * p.x + 0.8 * p.z) / 4200.0, 0.71 + time * 0.003)).r;
    float ht = h / mix(0.22, 1.0, smoothstep(0.28, 0.72, nb) * (0.35 + 0.65 * c)); if (ht >= 1.0) return 0.0;
    float prof = smoothstep(0.0, 0.08, h) * smoothstep(1.0, 0.6, ht);
    vec3 q = p / vec3(10500.0, 2600.0, 10500.0), q2 = vec3(0.8 * p.x + 0.6 * p.z, p.y * 1.9, -0.6 * p.x + 0.8 * p.z) / 3300.0;   // turned, so no tile lines up
    float n = 0.55 * texture(nT, q + vec3(0.0, time * 0.004, 0.0)).r + 0.33 * texture(nT, q2 + vec3(time * 0.009, 0.0, -time * 0.006)).r + 0.12 * texture(nT, q2 * 3.7 + vec3(0.31, time * 0.015, 0.77)).r;
    float er = mix(0.35, 0.7, ht);   // eaten away more toward the top, so tops are lumpy and bases flatter
    float d = c * prof; return clamp((d - n * er) / (1.0 - n * er), 0.0, 1.0); }
  float hg(float mu, float g){ float g2 = g * g; return (1.0 - g2) / pow(1.0 + g2 - 2.0 * g * mu, 1.5); }
  float densAt(vec3 p){ vec2 u = (p.xz - box.xy) / box.zw; return dens(p, texture2D(cT, u).r, texture2D(hbT, u).rg * 9000.0); }
  void main(){ vec3 ro = cameraPosition, rd = normalize(vW - ro); bool edge;
    { vec3 fw = max(fwidth(vW) * 6.0, vec3(1.0)), lo = vW - bmin, hi = bmax - vW; bvec3 on = lessThan(min(lo, hi), fw); edge = int(on.x) + int(on.y) + int(on.z) >= 2; }
    vec3 ia = 1.0 / rd, t0 = (bmin - ro) * ia, t1 = (bmax - ro) * ia, tmn = min(t0, t1), tmx = max(t0, t1);
    float tn = max(max(max(tmn.x, tmn.y), tmn.z), 0.0), tf = min(min(tmx.x, tmx.y), tmx.z); tf = min(tf, length(vW - ro)); if (!(tf > tn + 1.0)) discard;
    if (edge && tf - tn < 1500.0) discard;   // the box's outline, where the ray only clips a corner. Its far inside edges (where the back meets the top or bottom) have cloud in front of them, and cutting those left a bar of sky across the clouds
    { vec3 pe = CV(ro + rd * (tn + 1.0)); if (texture2D(mT, muOf(pe.xz)).r > 0.5 && pe.y < hAt(pe.xz)) discard; }
    // the county block (ground surface down to its base) between the camera and the clouds hides them, e.g. seen from underneath
    if (ro.y < bmax.y) for (int k = 0; k < 24; k++) { vec3 q = CV(ro + rd * (tn * (float(k) + 0.5) / 24.0)); if (q.y > ${meta.zmin.toFixed(1)} && texture2D(mT, muOf(q.xz)).r > 0.5 && q.y < hAt(q.xz)) discard; }   // the ray meets a hill or the county's side first
    // long steps (0.5-1.1 km) through empty air. A long step that crosses the cloud layer's own height range where the satellite sees
    // cloud is gone over again in short steps, so every pixel finds the same cloud; before, a thin layer was hit in one pixel and
    // missed in the next, which drew it as loose grains. Short steps are a fourteenth of the layer's depth, longer with distance
    float dt = 0.0, t = tn, yp = CV(ro + rd * tn).y, dc = 0.0; int miss = 0; bool fine = false;   // dc > 0: inside cloud, its step length
    float T = 1.0; vec3 col = vec3(0.0); float sunUp = smoothstep(-0.05, 0.1, dir.y);
    // water droplets throw most light forward: looking toward the sun the cloud edges glow (silver lining), away from it they're duller
    // (two Henyey-Greenstein lobes, scaled so light scattered evenly = 1)
    float mu = dot(rd, dir), ph = clamp(0.65 * hg(mu, -0.1) + 0.35 * hg(mu, 0.75), 0.0, 5.0);
    for (int i = 0; i < ${STEPS * 4}; i++){ if (t >= tf) break;
      if (!fine) { float t1 = min(t + clamp(t * 0.02, 500.0, 1100.0), tf); vec3 q = CV(ro + rd * t1); vec2 uq = (q.xz - box.xy) / box.zw, hq = texture2D(hbT, uq).rg * 9000.0;
        if (max(texture2D(cT, uq).r, texture2D(cT, (CV(ro + rd * t).xz - box.xy) / box.zw).r) < 0.02 || max(yp, q.y) < hq.x - 60.0 || min(yp, q.y) > hq.y + 60.0) { if (q.y < hAt(q.xz)) break; yp = q.y; t = t1; continue; }
        fine = true; miss = 0; }
      vec3 p = CV(ro + rd * t); if (p.y < hAt(p.xz)) break; vec2 u = (p.xz - box.xy) / box.zw, hb = texture2D(hbT, u).rg * 9000.0; float c = texture2D(cT, u).r;
      float t0s = t; dt = dc > 0.0 ? dc : max(clamp((hb.y - hb.x) / (14.0 * max(abs(rd.y), 0.02)), 60.0, max(180.0, t * 0.005)), (tf - t) / float(${STEPS * 4} - i)); t += dt;
      if (c < 0.02 || p.y < hb.x || p.y > hb.y) { dc = 0.0; if (++miss > 6) { fine = false; yp = p.y; } continue; }
      miss = 0;
      // inside the county and 400 m from its edge, so no cloud hangs in front of the county's sides
      vec2 mu = muOf(p.xz); if (any(lessThan(mu, vec2(0.003))) || any(greaterThan(mu, vec2(0.997)))) continue; vec2 e = vec2(${(400 / W).toFixed(6)}, ${(400 / H).toFixed(6)});
      float m = 0.2 * (texture2D(mT, mu).r + texture2D(mT, mu + vec2(e.x, 0.0)).r + texture2D(mT, mu - vec2(e.x, 0.0)).r + texture2D(mT, mu + vec2(0.0, e.y)).r + texture2D(mT, mu - vec2(0.0, e.y)).r); if (m < 0.97) continue;
      float d = dens(p, c, hb); if (d < 0.001) { dc = 0.0; continue; }
      if (dc == 0.0) {   // just met the cloud: find its surface between the last step and this one, then go on from there in short steps that slowly grow
        float a0 = max(t0s - dt, tn), a1 = t0s; for (int k = 0; k < 6; k++) { float am = 0.5 * (a0 + a1); if (densAt(CV(ro + rd * am)) > 0.001) a1 = am; else a0 = am; }
        dc = dt = clamp((hb.y - hb.x) / 12.0, 25.0, 90.0); p = CV(ro + rd * (a1 + 0.5 * dc)); t = a1 + dc; u = (p.xz - box.xy) / box.zw; c = texture2D(cT, u).r; hb = texture2D(hbT, u).rg * 9000.0; d = dens(p, c, hb); }
      else dc *= 1.07;
      float ld = 0.0; for (int j = 1; j <= ${LSTEPS}; j++) ld += densAt(p + dir * (140.0 * float(j * j)));
      // sunlight reaching this point (Beer's law, plus a weaker term for light scattered many times inside the cloud, which goes deeper)
      float Tl = max(exp(-ld * 3.0), 0.25 * exp(-ld * 0.75)), h = clamp((p.y - hb.x) / max(hb.y - hb.x, 40.0), 0.0, 1.0);
      float pw = 1.0 - exp(-d * 4.0);   // 'powder': thin cloud edges catch less of the light scattered inside
      vec3 lum = sc * (0.3 + 0.45 * h) + lc * Tl * (0.35 + 0.55 * pw) * sunUp * ph; float r = texture2D(rT, u).r; lum *= 1.0 - 0.45 * smoothstep(0.1, 0.6, r);
      float a = 1.0 - exp(-d * dt * 0.009); col += T * a * lum; T *= 1.0 - a; if (T < 0.02) break; }
    if (T > 0.995) discard; gl_FragColor = vec4(col, 1.0 - T) * op; }` }));
clouds.frustumCulled = false; clouds.renderOrder = 3; clouds.visible = false; scene.add(clouds);

// ---- rain: streaks from the cloud base to the ground where the radar sees rain, as many as its rate
const NR = LIGHT ? 3000 : PHONE ? 8000 : 24000;
const rp = new Float32Array(NR * 2 * 3), rs = new Float32Array(NR * 2 * 4);
for (let i = 0; i < NR; i++) { const a = Math.random(), b = Math.random(), c = Math.random(), d = Math.random(); for (let e = 0; e < 2; e++) { rs.set([a, b, c, d], (i * 2 + e) * 4); rp[(i * 2 + e) * 3 + 1] = e; } }
const rgeo = new THREE.BufferGeometry(); rgeo.setAttribute('position', new THREE.BufferAttribute(rp, 3)); rgeo.setAttribute('seed', new THREE.BufferAttribute(rs, 4));
const rainU = { rT: { value: rainT }, mT: { value: maskT }, hT: { value: hT }, hN: { value: new THREE.Vector2(HC, HR) }, box: wx.box, base: { value: 1500 }, time: { value: 0 }, len: { value: 60 }, wind: { value: new THREE.Vector2() }, col: { value: new THREE.Color(.7, .75, .82) }, op: { value: 1 } };
const rain = new THREE.LineSegments(rgeo, new THREE.ShaderMaterial({ uniforms: rainU, transparent: true, depthWrite: false,
  vertexShader: `${HGL} uniform sampler2D rT; uniform vec4 box; uniform float base, time, len; uniform vec2 wind; attribute vec4 seed; varying float vA; varying vec2 vMu;
  void main(){ vec2 xz = vec2(-${cx.toFixed(1)} + seed.x * ${W.toFixed(1)}, -${cy.toFixed(1)} + seed.y * ${H.toFixed(1)}); float r = texture2D(rT, (xz - box.xy) / box.zw).r;
    vA = step(seed.w, r * 1.6) * step(0.02, r); vMu = vec2(seed.x, 1.0 - seed.y);
    float g = hAt(xz), f = fract(seed.z + time / max(base - g, 50.0));   // time = metres fallen so far (see the loop below)
    vec3 p = vec3(xz.x, mix(base, g, f), xz.y); p.xz -= wind * (1.0 - f) * (base - g) * 0.15; p += vec3(wind.x * 0.15, 1.0, wind.y * 0.15) * len * position.y;   // the streak hangs down (y is up)
    p.y = max(p.y, g);   // both ends of a streak are kept or dropped together, so none is pulled across the screen
    if (vA < 0.5) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; } p.y -= dot(p.xz, p.xz) * ${CK}; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
  fragmentShader: `uniform sampler2D mT; uniform vec3 col; uniform float op; varying float vA; varying vec2 vMu; void main(){ if (texture2D(mT, vMu).r < 0.5) discard; gl_FragColor = vec4(col, 0.45 * op); }` }));
rain.frustumCulled = false; rain.renderOrder = 4; rain.visible = false; scene.add(rain);

// ---- the light for a moment: sun by day, moon by night, the sky's own light in between
const keep = { hemiI: lights.hemi.intensity, hemiC: lights.hemi.color.clone(), hemiG: lights.hemi.groundColor.clone(), sunI: lights.sun.intensity, sunC: lights.sun.color.clone(), sunP: lights.sun.position.clone(), fillI: lights.fill.intensity, bg: '' };
// the sun's colour and brightness at the ground for its height: sunlight dimmed along its path through the air (Kasten & Young air
// mass; Rayleigh scattering by the air, which takes blue most, plus a light haze of aerosols), relative to the sun straight overhead
const TAU = [.0400 + .060, .0973 + .080, .2371 + .107];   // optical depth at sea level for red 680, green 550, blue 440 nm
function sunLight(alt) { const h = Math.max(-.5, alt), m = 1 / (Math.sin(h * D2R) + .50572 * Math.pow(h + 6.07995, -1.6364));
  const t = TAU.map(x => Math.exp(-x * m) / Math.exp(-x)), k = .2126 * t[0] + .7152 * t[1] + .0722 * t[2], mx = Math.max(...t);
  // the low sun here is a strong orange; the air-mass colour alone looked washed out, so near the horizon the
  // colour is pushed further from grey (up to 1.6x saturation at the horizon, back to the plain physics by 25 degrees up)
  const c = t.map(x => x / mx), L = .2126 * c[0] + .7152 * c[1] + .0722 * c[2], sat = 1 + .6 * (1 - sm(3, 25, alt));
  const o = c.map(x => Math.max(0, L + (x - L) * sat)), om = Math.max(...o);
  return { c: new THREE.Color(o[0] / om, o[1] / om, o[2] / om), k }; }
const C = (r, g, b) => new THREE.Color(r, g, b), mixC = (a, b, t) => a.clone().lerp(b, Math.min(1, Math.max(0, t)));
let live = false; // the Guestbook tab shows the sky as it is right now (window.ccWxLive), without the Weather tab's dial
// shown: the sky is up. Switching straight between Weather and Guestbook keeps it up instead of setting and rising again
let shown = false;
const skyOff = () => { if (!active && !live && !rw && shown) { shown = false; fadeOut(); } };
// ---- street lights switch like real ones, by a photocell (ANSI C136.10): on when dusk falls to 10-16 lux, off when dawn reaches
// 15-24 lux (the 1.5:1 gap of electronic cells, so none flickers around one level). Every lamp has its own level inside that range,
// so they come on one after another over a few minutes; this gives the share that is on (tiles.js picks which)
// daylight on level ground under a clear sky, in lux, by the sun's altitude in degrees (Seidelmann 1992, Explanatory Supplement to the
// Astronomical Almanac); a full overcast leaves a quarter of it (Kasten and Czeplak 1980)
const LUX = [[20, 3.74, 3.97, -4.07, 1.47], [5, 3.05, 13.28, -45.98, 64.33], [-.8, 2.88, 22.26, -207.64, 1034.3], [-5, 2.88, 21.81, -258.11, -858.36], [-12, 2.7, 12.17, -431.69, -1899.83]];
const luxAt = (alt, cov) => { const k = LUX.find(q => alt >= q[0]), x = alt / 90; return k ? 10 ** (k[1] + k[2] * x + k[3] * x * x + k[4] * x ** 3) * (1 - .75 * cov ** 3.4) : 0; };
const lampsOn = () => { const E = luxAt(sk.sAlt, cover), [lo, hi] = sk.sAz > 180 ? [10, 16] : [15, 24]; /* sun in the west: evening */ return Math.min(1, Math.max(0, (hi - E) / (hi - lo))); };
let rwSoft = 0, rwNightMs = 0, T0rw = 0, rw = false, gl = false /* News opening light (glance) */, T = 0, sk = null, cover = 0, rainAny = false, active = false;
function apply() { window.ccTempSig = active + ':' + Math.round(T / 6e4) + ':' + tpAt;
  sk = skyAt(T); skyVec(sk.sAz, sk.sAlt, sv); skyVec(sk.mAz, sk.mAlt, mv);
  // pictures for this moment: the latest at or before it
  const fk = T > Date.now() + 3e5 && fc.size ? before(fc, T) : null;
  const hz = rw || gl ? null : heightsAt(T); if (hz) { cloudH = hz.cloudH; baseM = hz.base; }
  if (rw || gl) { cloudArr.fill(0); rainArr.fill(0); }   // the History rewind: sun, moon and stars only
  else if (fk !== null) { const f = fcFrame(fc.get(fk)); cloudArr.set(f.c); rainArr.set(f.r); hbArr.set(f.hb); hLo = f.lo; hHi = f.hi; }   // the forecast
  else { const ts = before(sat, T), tr = before(rad, T); hbArr.set(hz.hb); hLo = hz.lo; hHi = hz.hi;   // what the satellite and radar saw
    if (ts !== null) cloudArr.set(satArr(sat.get(ts), cloudH)); else cloudArr.fill(0);
    if (tr !== null) { rainArr.set(rad.get(tr).a); unclutter(ts !== null && T - ts < 2 * 36e5); } else rainArr.fill(0); }
  cloudT.needsUpdate = rainT.needsUpdate = hbT.needsUpdate = true; rainAny = rainArr.some(v => v > 5);
  { let s = 0, n = 0; for (let r = Math.round(M / RES); r < TH - M / RES; r += 2) for (let c = Math.round(M / RES); c < TW - M / RES; c += 2) { s += cloudArr[r * TW + c]; n++; } cover = s / n / 255; }
  const day = sm(-6, 6, sk.sAlt), sunUp = sm(-.8, 5, sk.sAlt), moonUp = sm(-.8, 5, sk.mAlt) * (1 - sm(-4, 2, sk.sAlt)); // moonlight counts once the sun is down
  const warm = 1 - sm(2, 32, sk.sAlt), sl = sunLight(sk.sAlt);
  const sunC = sl.c, sunI = 2.6 * sunUp * Math.pow(sl.k, .35) * (1.08 - .2 * cover) * (1 + .6 * (1 - sm(2, 15, sk.sAlt)));   // golden hour: the low sun's light reads stronger on the land   // a little stronger under a clear sky, so its shadows are crisper
  const rwB = rw && T0rw - T > rwNightMs; /* the rewind's brighter nights only after it has left tonight, so it starts from the light News showed */
  // a high full moon has to stay far below daylight (the map's plain daylight is about 1.9 in all): enough to see the hills by, in blue
  const moonI = (rwB ? 1.3 : .34) * sk.frac * moonUp, useSun = sunI >= moonI * .5;
  const L = useSun ? sv : mv; wx.dir.value.copy(L); bakeLight(L);
  lights.sun.position.copy(L).multiplyScalar(40000); lights.sun.color.copy(useSun ? sunC : rwB ? C(.72, .8, 1) : C(.55, .68, 1)); lights.sun.intensity = useSun ? sunI : moonI;
  // sky light: blue by day, warm in twilight, deep blue at night (a little more under a moon); greyer and softer under cloud
  const tw = sm(-14, 4, sk.sAlt), twc = 1 - Math.abs(sm(-12, 6, sk.sAlt) * 2 - 1);
  let hc = mixC(C(.32, .4, .7), C(.82, .9, 1), tw).lerp(sunC.clone().lerp(C(.95, .62, .7), .3), twc * .7); hc.lerp(C(.85, .86, .88), cover * .7);
  if (rwB) hc.lerp(C(.6, .66, .86), .55 * (1 - tw)); /* rewind nights read as bright moonlight, never black */
  lights.hemi.color.copy(hc); lights.hemi.groundColor.copy(mixC(rwB ? C(.2, .2, .25) : C(.05, .05, .07), C(.23, .2, .18), tw));
  // under a clear sky most light comes straight from the sun and shadows are deep; under cloud the sky's light fills them in
  lights.hemi.intensity = rwB ? 1.25 - .3 * tw + .3 * sk.frac * moonUp : (.42 + .4 * tw ** 1.6) * (.7 + .65 * cover) + .07 * sk.frac * moonUp; lights.fill.intensity = 0; // night: the towns' sky glow, and a full moon lights the land a lot more than a new one
  wx.k.value = .85; wx.h.value = cloudH; wx.nk.value = (rw ? 1 - sm(-6, 1, sk.sAlt) : lampsOn()) * nightFade; glowU.cov.value = rw || gl ? 0 : cover; // the rewind's days pass too fast for switching lamps: there the lights ease in and out
  cloudU.bmin.value.y = Math.max(0, hLo - 20) - CDMAX; cloudU.bmax.value.y = hHi + 40; rainU.base.value = baseM;
  cloudU.lc.value.copy(useSun ? sunC : C(.72, .8, 1)).multiplyScalar(useSun ? Math.min(1, sunI / 1.6) : moonI * .5);
  cloudU.sc.value.copy(hc).multiplyScalar(lights.hemi.intensity * 1.1).lerp(C(.5, .52, .6), 1 - tw); // at night cloud and fog glow from town light cloudU.op.value = 1;
  rainU.col.value.copy(hc).multiplyScalar(.4 + lights.hemi.intensity * .8);
  if (rw && rwSoft > 0) { lights.sun.intensity += (1.7 - lights.sun.intensity) * rwSoft; lights.sun.color.lerp(C(1, .94, .86), rwSoft); lights.hemi.intensity += (1.05 - lights.hemi.intensity) * rwSoft; } /* the fast part of the rewind: steadier light, no hard flicker */
  // the rock walls and base follow the overall light
  const lev = Math.min(1, (lights.sun.intensity * Math.max(.3, L.y) + lights.hemi.intensity) / 1.3);
  wallU.wxK.value = .12 + .88 * lev; wallU.wxC.value.set(hc.r * .3 + .7, hc.g * .3 + .7, hc.b * .3 + .7);
  // the balls
  sunBall.visible = sk.sAlt > -1.2; sunBall.material.color.copy(mixC(C(1, .97, .88), C(1, .6, .3), warm));
  nightSky(T, sk.sAlt, sk.mAlt, sk.frac, rw || gl ? 0 : cover); /* the rewind draws no clouds, so its stars are not dimmed by them */
  moonBall.visible = true; moonU.sun.value.copy(sv).sub(mv.clone().multiplyScalar(3.844e8 / 1.496e11)).normalize(); // from the moon toward the sun
  orientMoon(mv.clone().negate(), sk.north, sk.lon, sk.lat); moonU.k.value = 1 - .35 * day; moonU.day.value = day;
  cc.kick(3); drawTrack(); if (ramp) ramp.cap(); }

// ---- the dial: today from midnight to midnight; observed up to now, forecast after (dashed). Coloured by the sun: night, twilight
// (civil: the sun up to 6 degrees below the horizon) and day, with lines at sunrise and sunset; drag to move through it
let slotEl = null; const sameDay = (a, b) => Math.floor((a + tzOff(a)) / 864e5) === Math.floor((b + tzOff(b)) / 864e5);
const fmt = ms => new Date(ms).toLocaleString([], sameDay(ms, Date.now()) ? { timeZone: TZ, hour: 'numeric', minute: '2-digit' } : { timeZone: TZ, weekday: 'short', hour: 'numeric', minute: '2-digit' });
const t0 = dayStart, t1 = dayEnd;
let sunDay = null;   // today's dawn, sunrise, sunset and dusk (astronomy-engine, for the county)
function sunTimes() { const a = t0(); if (sunDay && sunDay.a === a) return sunDay; const f = (dir, alt, from) => { try { const r = A.SearchAltitude(A.Body.Sun, OBS, dir, new Date(from), 1, alt); return r ? r.date.getTime() : null; } catch (e) { return null; } };
  const rise = f(+1, -.833, a), set = rise && f(-1, -.833, rise); return sunDay = { a, dawn: f(+1, -6, a), rise, set, dusk: set && f(-1, -6, set) }; }
const isNow = t => Math.abs(t - Date.now()) < 9e4;
function drawTrack() { if (!slotEl) return; const a = t0(), b = t1(), pos = t => (t - a) / (b - a) * 100, pn = pos(Date.now()), S = sunTimes();
  const N = 'rgba(70,80,140,.45)', W = 'rgba(232,140,96,.6)', D = 'rgba(245,214,150,.5)', P = t => pos(t).toFixed(2) + '%';
  const st = S.rise && S.set ? `${N} 0%, ${N} ${P(S.dawn || S.rise)}, ${W} ${P(S.rise)}, ${D} ${P(S.rise + 36e5)}, ${D} ${P(S.set - 36e5)}, ${W} ${P(S.set)}, ${N} ${P(S.dusk || S.set)}, ${N} 100%` : `${N} 0%, ${N} 100%`;
  let h = `<div class="rail sun" style="background:linear-gradient(90deg, ${st})"></div>` + (b > Date.now() + 6e5 ? `<div class="rail fc" style="left:${pn}%"></div>` : '');
  for (const [k, t] of [['dawn', S.dawn], ['sunrise', S.rise], ['sunset', S.set], ['dusk', S.dusk]]) if (t) h += `<div class="tk sl${k[0] === 's' ? ' sr' : ''}" style="left:${P(t)}" title="${k} ${fmt(t)}"></div>`;
  h += `<div class="tk nw" style="left:${pn}%"></div>`;
  const every = (slotEl.clientWidth || 600) < 520 ? 6 : 3;
  for (let t = a + 36e5; t < b; t += 36e5) { const d = new Date(t), hr = tzHour(t); if (hr % every) continue; const p = pos(t); if (p < 3 || p > 97 || Math.abs(p - pn) < 4) continue;
    h += `<div class="tk" style="left:${p}%"></div><div class="t" style="left:${p}%">${d.toLocaleTimeString([], { timeZone: TZ, hour: 'numeric' })}</div>`; }
  h += `<div class="hd" style="left:${pos(T)}%"><div class="lb">${isNow(T) ? 'Now' : fmt(T)}</div></div>`; slotEl.innerHTML = h; }
function mountTrack(slot) { slotEl = document.createElement('div'); slotEl.id = 'wxtrack'; slot.append(slotEl);
  let drag = false; const at = e => { const r = slotEl.getBoundingClientRect(), f = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), a = t0(), b = t1(); let t = a + f * (b - a); if (Math.abs(t - Date.now()) < (b - a) * .012) t = Date.now(); return t; };
  const go = e => { const t = at(e); if (Math.abs(t - T) > 3e4) { T = t; apply(); } };
  slotEl.addEventListener('pointerdown', e => { drag = true; slotEl.setPointerCapture(e.pointerId); go(e); });
  slotEl.addEventListener('pointermove', e => drag && go(e)); slotEl.addEventListener('pointerup', () => { drag = false; });
  drawTrack(); }
// the bar's ‹ › buttons and the arrow keys: one hour back or forward on the dial, on the hour
addEventListener('keydown', e => { if (!active || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || e.metaKey || e.ctrlKey || e.altKey || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return; e.preventDefault();
  const k = e.key === 'ArrowLeft' ? -1 : 1, h = 36e5, n = k < 0 ? Math.ceil(T / h) * h - h : Math.floor(T / h) * h + h, t = Math.max(t0(), Math.min(t1(), n)); T = isNow(t) ? Date.now() : t; apply(); });

// rain moves; everything else only when something changes
// the twinkle redraws the still map up to 60 times a second while the lights are on (while it turns it draws every frame anyway)
let lastF = 0, lastR = 0, lastTw = 0, lastTwF = 0; (function loop(t) { requestAnimationFrame(loop);
  const K = twPts ? wx.nk.value * wx.on.value : 0; if (twPts) { twPts.visible = K > .002; twU.k.value = K; twU.px.value = renderer.getPixelRatio(); twU.vh.value = renderer.domElement.height; }
  if (K > .002) { twU.t.value = twStep(Math.min(.1, (t - (lastTwF || t)) / 1000)); lastTwF = t; if (t - lastTw > 15) { lastTw = t; cc.kick(1); } } else lastTwF = 0;
  if (!active && !gl && !live) return;
  if (clouds.visible && cover > .002) { cloudU.time.value = t / 1000; cc.kick(1); }
  // the drops fall about three streak lengths a second at any zoom: at the real 9 m/s a streak seen from across the county would
  // take minutes to move its own length and look frozen
  if (rain.visible && rainAny) { const len = Math.min(900, Math.max(15, camera.position.distanceTo(controls.target) * .012)); rainU.len.value = len;
    rainU.time.value = (rainU.time.value + Math.min(.1, (t - (lastR || t)) / 1000) * len * 3) % 1e7; lastR = t; cc.kick(1); } else lastR = 0;
  if (t - lastF > 3e4) { lastF = t; if (Math.abs(Date.now() - T) < 9e5) { const was = T; T = Date.now(); if (Math.abs(T - was) > 3e4) apply(); } } })(0);

// newest pictures every 10 minutes while the tab is open
let refreshing = false;
setInterval(async () => { if (!(active || live) || refreshing || document.hidden) return; refreshing = true;
  try { await getObs(); if (Date.now() - fcAt > 36e5) await getForecast(); if (Date.now() - tpAt > 36e5) await getTemps(); const end = Math.floor(Date.now() / STEP) * STEP, want = []; for (let t = end - 3 * STEP; t <= end; t += STEP) if (!sat.has(t) || !rad.has(t)) want.push(t);
    await getFrames(want); for (const m of [sat, rad]) for (const t of [...m.keys()]) if (t < dayStart() - STEP) m.delete(t); if (Math.abs(Date.now() - T) < 12e5 || (live && pin === null)) T = Date.now(); if (active || live) apply(); } catch (e) { } refreshing = false; }, STEP);

// ---- prepared during the loading screen: data, pictures, light and shaders, so the tab opens ready
let ready = null;
// the downloads start as soon as this file loads (while the intro's other steps run); the intro then waits for them here
// (the map opens under clear News light, so the newest cloud and radar pictures come once it is up, and the rest of the day's,
// up to 150 of each, only when a tab that shows them is opened)
const fetched = Promise.all([getObs(), getForecast(), getTemps(), getNight(), getMask()]);
const lately = n => { const end = Math.floor(Date.now() / STEP) * STEP, out = []; for (let t = end; t >= dayStart() - STEP && out.length < n; t -= STEP) if (!sat.has(t) || !rad.has(t)) out.push(t); return out; };
let dayJob = null; const newest = () => getFrames(lately(3)).then(() => { if (active || live) apply(); }).catch(() => { });
const wholeDay = () => dayJob || (dayJob = getFrames(lately(400)).then(() => { if (active || live) apply(); }).catch(() => { dayJob = null; }));
window.ccWxReady = () => ready || (ready = (async () => { prep(.02);
  await fetched; buildTwinkle(); T = Date.now();
  // build everything once, hidden behind the coin, so the first click shows it at once
  const was = wx.on.value; wx.on.value = 1; apply(); for (const o of [sky, clouds, rain]) o.visible = true;
  try { renderer.compile(scene, camera); } catch (e) { }
  if (!active) { for (const o of [sky, clouds, rain]) o.visible = false; wx.on.value = was; restore(); if (glanceOK()) glance(); } prep(1); setTimeout(newest, 9000); })());
// the map opens on News under this moment's real light (sun or moon, stars, the towns' lights at night; no clouds),
// and eases back to the plain daylight once a story is opened or another tab is picked. The background stays as it is.
function glanceOK() { const b = document.querySelector('#mode button[data-m="now"]'); return !LIGHT && !active && !rw && b && b.classList.contains('on'); }
function glance() { gl = true; unfade(); wx.on.value = 1; sky.visible = true; clouds.visible = rain.visible = false; if (trails) trails.visible = false; T = Date.now(); apply(); cc.kick(3); }
let fromGl = false;
function unglance() { if (!gl) return; gl = false; fadeOut(); }
addEventListener('ccselect', unglance); /* news.js select(): a story or event opened (dot, pin, search or arrow keys) */
document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('#mode button'); if (!b || !gl) return; if (b.dataset.m === 'hist' || b.dataset.tab === 'weather') { gl = false; fromGl = b.dataset.tab === 'weather'; } /* the rewind and Weather carry on from this light */ else if (b.dataset.m !== 'now') unglance(); }, true);

// ---- History's opening: time runs backward. The real sun, moon and stars wheel back across the sky (rising in
// the west, setting in the east) and the land goes through its days and nights in reverse: the first day slowly, then faster and
// faster, about six days in all, while the History map gets ready. The background stays as it is.
// "like rewinding a clock really quickly". Time runs backward continuously, nights included: the real sun,
// moon and stars wheel west to east, each night lit by that night's moon (phase and height), and the stars streak into trails.
// The first day takes about a second, then faster and faster: six days in 3.6 s.
const RW_MS = 16000, RW_DAYS = 24, /* nights skipped (sunrise to sunset and straight back, rewind()); slow at first, faster, then slowing again at the end like coming out of time travel; fewer days and never more than about 3 a second (he worried the fast flashing could trigger seizures; WCAG 2.3.1 says under 3 flashes a second), with the light's swings softened while it runs fast */ SIDEREAL = 2 * Math.PI / 86164.1e3;
let spinSign = 0;   // which way the equatorial frame turns as time runs forward, worked out once from the ephemeris
function spinDir() { if (spinSign) return spinSign; const d = new Date(), R0 = A.Rotation_EQJ_HOR(d, OBS), R1 = A.Rotation_EQJ_HOR(new Date(d.getTime() + 36e5), OBS), a = SIDEREAL * 36e5;
  const v = new A.Vector(1, 0, 0, d), want = A.RotateVector(R1, v), try_ = sg => A.RotateVector(R0, new A.Vector(Math.cos(sg * a), Math.sin(sg * a), 0, d));
  const e = sg => { const w = try_(sg); return (w.x - want.x) ** 2 + (w.y - want.y) ** 2 + (w.z - want.z) ** 2; }; return spinSign = e(1) < e(-1) ? 1 : -1; }
// no labels or town lines while it rewinds (bounds.js skips them while window.ccRwYear is set), and today's map
// picture slowly dissolves into the old History map: today's tiles are drawn see-through on top of the History tiles, fading out
// town centres for the rewind's shrinking circles (bounds/places.json cities; bigger towns get bigger circles), radius at the start
const RW_RMAX = 42000;
window.cc.loadJSON('bounds/places.json').then(j => { const area = p => { const v = p.v[p.v.length - 1]; let a = 0; for (const poly of v.r || []) { const f = poly[0]; for (let i = 0; i < f.length; i += 2) { const k = (i + 2) % f.length; a += f[i] * f[k + 1] - f[k] * f[i + 1]; } } return Math.abs(a) / 2; };
  const cs = j.places.filter(p => p.k === 'city' && p.c).map(p => [p, area(p)]).sort((a, b) => b[1] - a[1]).slice(0, 32), amax = cs.length ? cs[0][1] : 1;
  cs.forEach(([p, a], i) => wx.rwC.value[i].set(p.c[0], p.c[1], .45 + .55 * Math.sqrt(a / amax))); }).catch(() => { });
const RW_Y0 = new Date().getFullYear() + new Date().getMonth() / 12, RW_Y1 = 1840;
function tileLook(g, a, force) { if (!g) return; const on = force || a < 1; /* while the rewind runs today's map always sits on top of the History map, even at full strength */
  for (const o of g.children) { const t = o.material; if (!t) continue;
    if (t.transparent !== on) { t.transparent = on; t.needsUpdate = true; }
    t.opacity = a; t.depthWrite = !on; t.polygonOffset = on; t.polygonOffsetFactor = -1; t.polygonOffsetUnits = -4; } }
function rwOverlay() { const ov0 = cc.override, base = cc.zoomNow ? cc.zoomNow() : null, x = { z: null, at: 0, a: 0, left: false };
  document.body.classList.add('ccrw'); window.ccRwNoTribes = true; dispatchEvent(new CustomEvent('ccrwtribes', { detail: 0 })); /* hist_ground.js: no tribe borders while it runs */
  cc.override = z => { if (z && base && z !== base) { x.z = z; x.at = performance.now(); if (z.group) z.group.visible = false; return; }
    if (x.z) { x.z.setActive(false); x.z = null; } x.left = true; ov0(z); };
  x.set = u => { window.ccRwYear = RW_Y0 - (RW_Y0 - RW_Y1) * sm(.04, .86, u);
    // today's map stays while the days start spinning back, then over the cycles it shrinks back into circles
    // around the town centres (tiles.js cRw*), so the old map comes up from the open country inwards; the centres go last
    // today's map keeps updating for the camera's
    // move to the whole county, and the History map stays hidden until the circles start
    if (base && base.update && base !== x.z) base.update(); if (x.z && x.z.group) x.z.group.visible = u >= .3;
    if (x.z) { x.z.update(); x.a = sm(.3, 1, u); wx.rwOn.value = 1; wx.rwR.value = RW_RMAX * Math.pow(1 - x.a, 1.4); tileLook(base && base.group, 1 - sm(.45, 1, u), true); /* the circles fade out while they shrink */ } nightFade = 1 - x.a; };
  x.show = () => { const b = document.body; b.classList.add('ccrwin'); window.ccRwYear = undefined; cc.kick(3);
    window.ccRwNoTribes = false; dispatchEvent(new CustomEvent('ccrwtribes', { detail: 1800 })); /* the tribe borders come with the tribe names, fading in alongside them */ /* labels, pins and town lines come back, fading in */
    requestAnimationFrame(() => requestAnimationFrame(() => { b.classList.remove('ccrw'); setTimeout(() => b.classList.remove('ccrwin'), 2200); })); };
  x.end = hold => { if (x.z && x.z.group) x.z.group.visible = true; cc.override = ov0; nightFade = 1; wx.rwOn.value = 0; tileLook(base && base.group, 1); if (!hold) x.show();
    if (x.z && !x.left) ov0(x.z); x.z = null; cc.kick(3); };
  return x; }
{ const s = document.createElement('style'); s.textContent = 'body.ccrw #pins, body.ccrw #shapes, body.ccrw #era, body.ccrw #bounds { opacity: 0 !important; } body.ccrw:not(.ccrwin) #pins { visibility: hidden; } body.ccrwin #pins, body.ccrwin #shapes, body.ccrwin #era, body.ccrwin #bounds { transition: opacity 1.8s ease; }'; document.head.append(s); }

// the sun's height, the quick way (low-precision solar formulas, a tenth of a degree or so): enough to tell day from night for a year's rewind
function sunAltQ(ms) { const n = ms / 864e5 - 10957.5, g = (357.529 + .98560028 * n) * D2R, q = 280.459 + .98564736 * n, L = (q + 1.915 * Math.sin(g) + .02 * Math.sin(2 * g)) * D2R, e = (23.439 - 3.6e-7 * n) * D2R;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)), dec = Math.asin(Math.sin(e) * Math.sin(L)), gmst = (18.697374558 + 24.06570982441908 * n) * 15, H = (gmst + LON) * D2R - ra, la = LAT * D2R;
  return Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(H)) / D2R; }
function rewind() { if (LIGHT || active || rw || !sk) return; rw = true; shown = false; const T0 = Date.now(); T0rw = T0;
  unfade(); wx.on.value = 1; sky.visible = true; clouds.visible = rain.visible = false;
  const span = RW_DAYS * 864e5 + ((T0 - Date.UTC(2000, 0, 1, 21)) % 864e5 + 864e5) % 864e5; /* ends on a bright early afternoon (about 1 PM in the county), so the light never finishes dark */
  // no nights, sunrise to sunset and back to sunrise at once. Time is weighted by the sun's height: full weight with the
  // sun up, fading to none 3 degrees below the horizon, so the dark hours take no time at all
  const STP = 6e5, NS = Math.ceil(span / STP), W = new Float32Array(NS + 1);
  // it starts from the light the map shows now: at night the night itself runs back to sunset first, as News showed it
  let N0 = 0; while (N0 < NS && sunAltQ(T0 - (N0 + .5) * STP) < 2) N0++; rwNightMs = N0 * STP;
  for (let i = 1; i <= NS; i++) { const al = sunAltQ(T0 - (i - .5) * STP); W[i] = W[i - 1] + (i <= N0 ? 1 : al > 6 ? 1 : al < 2 ? 0 : (al - 2) / 4); /* only the sun well up counts, so each jump joins two similar low-sun lights */ }
  const back = u => { const w = W[NS] * (1 - Math.cos(Math.PI * u)) / 2; /* ease in and out: peak pace = pi/2 * days / 16 s = about 2.4 days a second */ let lo = 0, hi = NS; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (W[m] < w) lo = m; else hi = m; } const f = W[hi] > W[lo] ? (w - W[lo]) / (W[hi] - W[lo]) : 0; return Math.min(span, (lo + f) * STP); }, sd = spinDir(); if (trails) trails.visible = true;
  const ov = rwOverlay(); let el = 0, lastP = performance.now(), k0 = null, l0 = null;
  const step = () => { if (active) { ov.end(); return; } /* Weather opened mid-rewind: its enter() already cleared rw and applied the real weather */
    const nowP = performance.now(); el += Math.min(nowP - lastP, 50); lastP = nowP; const u = Math.min(1, el / RW_MS); /* the clock counts drawn frames (at most 50 ms each), so a slow first frame after the click can't skip the start */
    if (ov.left) { ov.end(); if (trails) trails.visible = false; rw = false; fadeOut(() => { T = Date.now(); }); return; } /* left History mid-rewind */
    { const du = Math.min(u, .01), rate = du > 0 ? (back(u) - back(u - du)) / 864e5 / (du * RW_MS / 1000) : 0; rwSoft = .7 * sm(.8, 2.2, rate); }
    T = T0 - back(u); apply(); ov.set(u);
    // the stars stay out the whole way and streak as the sky spins back (day or night, same strength, so nothing flickers)
    if (k0 === null) { k0 = starU.k.value; l0 = starU.lim.value; } { const e = sm(0, .08, u); starU.k.value = k0 + (.9 - k0) * e; starU.lim.value = l0 + (5.5 - l0) * e; if (stars) stars.visible = planets.visible = starU.k.value > 0; }
    // the trail: the sky crossed in the last 1/12 s of the animation (at most 2 hours of turn)
    const tr = Math.min(2 * 36e5, back(u) - back(Math.max(0, u - 1 / (12 * RW_MS / 1000)))); trailU.spin.value = sd * SIDEREAL * tr;
    if (u < 1) return requestAnimationFrame(step);
    if (trails) trails.visible = false; ov.end(true);
    rw = false; fadeOut(() => { T = Date.now(); ov.show(); histStars(true, true); }, true); }; /* the streaks have shrunk back to points as it slowed; those stars stay and brighten */
  requestAnimationFrame(step); }
// from any tab: from Weather it starts once Weather has handed back (news.js runs leave() after this capture handler)
document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('#mode button[data-m="hist"]'); if (b && !b.classList.contains('on')) { if (active || live) setTimeout(rewind, 0); else rewind(); setTimeout(() => { if (!rw && !hs) histStars(true); }, 60); } }, true);
document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('#mode button'); if (b && b.dataset.m !== 'hist') histStars(false); }, true);
// the History map has the night sky's stars over it, bright, at their real places for now (after the rewind, fading in
// with the labels). Only the stars and planets: the map keeps its usual light and the background stays as it is
let hs = null;
function histStars(on, cont) { if (hs && hs.raf) cancelAnimationFrame(hs.raf);
  if (!on) { if (hs) { hs = null; starU.hb.value = 1.5; if (!active && !rw && !gl) sky.visible = false; } return; }
  if (LIGHT || active || !stars) return; const k0 = cont ? starU.k.value : 0, l0 = cont ? starU.lim.value : 6.5, h0 = starU.hb.value; /* cont: straight on from the rewind's last sky, no jump */
  if (!cont) nightSky(Date.now(), -30, -30, 0, 0); sunBall.visible = moonBall.visible = false; if (trails) trails.visible = false;
  sky.visible = true; stars.visible = planets.visible = true; hs = {};
  const t0 = performance.now(), step = () => { if (!hs) return; const u = Math.min(1, (performance.now() - t0) / 1800); starU.k.value = k0 + (1 - k0) * u; starU.lim.value = l0 + (6.5 - l0) * u; starU.hb.value = h0 + (2.6 - h0) * u; cc.kick(1); if (u < 1) hs.raf = requestAnimationFrame(step); }; step(); }

// ---- leaving Weather: the light eases back to the map's usual light, the clouds and rain thin away and the sun,
// moon and stars fade, over about a second and a half, instead of switching off at once
let fading = null;
function fadeOut(done, keepStars) { if (fading) fading.stop(); if (ramp) ramp.stop(true); /* leaving mid-opening: carry on from what's on screen */ const t0 = performance.now(), MS = 2000, C0 = (c) => c.clone(), a0 = sunAltOv !== null ? sunAltOv : sk && sunBall.visible ? sk.sAlt : null, w0 = wx.on.value, o0 = cloudU.op.value, m0 = moonU.fa.value;
  const s = { hI: lights.hemi.intensity, hC: C0(lights.hemi.color), hG: C0(lights.hemi.groundColor), sI: lights.sun.intensity, sC: C0(lights.sun.color), sP: lights.sun.position.clone(),
    fI: lights.fill.intensity, wK: wallU.wxK.value, wC: wallU.wxC.value.clone(), k: starU.k.value };
  let alive = true; const stop = () => { alive = false; fading = null; }; fading = { stop };
  const step = () => { if (!alive) return; let u = Math.min(1, (performance.now() - t0) / MS); const e = u * u * (3 - 2 * u), f = 1 - e;
    lights.hemi.intensity = s.hI + (keep.hemiI - s.hI) * e; lights.hemi.color.copy(s.hC).lerp(keep.hemiC, e); lights.hemi.groundColor.copy(s.hG).lerp(keep.hemiG, e);
    lights.sun.intensity = s.sI + (keep.sunI - s.sI) * e; lights.sun.color.copy(s.sC).lerp(keep.sunC, e); lights.sun.position.copy(s.sP).lerp(keep.sunP, e);
    lights.fill.intensity = s.fI + (keep.fillI - s.fI) * e; wallU.wxK.value = s.wK + (1 - s.wK) * e; wallU.wxC.value.copy(s.wC).lerp(new THREE.Vector3(1, 1, 1), e);
    wx.on.value = w0 * f; cloudU.op.value = rainU.op.value = o0 * f; if (!keepStars) starU.k.value = s.k * f; moonU.fa.value = m0 * f; if (a0 !== null) sunAltOv = a0 + (-1.2 - a0) * u * u; else sunBall.material.opacity = f; cc.kick(2); /* the sun sets, faster and faster */
    if (u < 1) return requestAnimationFrame(step);
    stop(); sunAltOv = null; for (const o of keepStars ? [clouds, rain] : [sky, clouds, rain]) o.visible = false; unfade(); wx.on.value = 0; restore(); cc.kick(3); if (done) done(); };
  requestAnimationFrame(step); }
// opening Weather: the light eases from the map's usual light to this moment's over 2 s, clouds and
// stars come up and the sun rises from behind the invisible horizon to where it really is. apply() re-reads its targets (ramp.cap)
let ramp = null;
function fadeIn() { if (ramp) ramp.stop(); const t0 = performance.now(), MS = 2000, tg = {}; let alive = true, e = 0;
  const mix = () => { lights.hemi.intensity = keep.hemiI + (tg.hI - keep.hemiI) * e; lights.hemi.color.copy(keep.hemiC).lerp(tg.hC, e); lights.hemi.groundColor.copy(keep.hemiG).lerp(tg.hG, e);
    lights.sun.intensity = keep.sunI + (tg.sI - keep.sunI) * e; lights.sun.color.copy(keep.sunC).lerp(tg.sC, e); lights.sun.position.copy(keep.sunP).lerp(tg.sP, e);
    lights.fill.intensity = keep.fillI * (1 - e); wallU.wxK.value = 1 + (tg.wK - 1) * e; wallU.wxC.value.set(1, 1, 1).lerp(tg.wC, e);
    wx.on.value = e; cloudU.op.value = rainU.op.value = moonU.fa.value = e; starU.k.value = tg.k * e;
    sunAltOv = sk && sk.sAlt > -1.2 ? -1.2 + (sk.sAlt + 1.2) * (1 - (1 - e) * (1 - e)) : null; };
  const cap = () => { tg.hI = lights.hemi.intensity; tg.hC = lights.hemi.color.clone(); tg.hG = lights.hemi.groundColor.clone(); tg.sI = lights.sun.intensity; tg.sC = lights.sun.color.clone();
    tg.sP = lights.sun.position.clone(); tg.wK = wallU.wxK.value; tg.wC = wallU.wxC.value.clone(); tg.k = starU.k.value; mix(); };
  const stop = soft => { if (!alive) return; alive = false; ramp = null; if (soft) return; sunAltOv = null; wx.on.value = 1; cloudU.op.value = rainU.op.value = moonU.fa.value = 1; starU.k.value = tg.k; };
  ramp = { cap, stop }; cap();
  const step = () => { if (!alive) return; const u = Math.min(1, (performance.now() - t0) / MS); e = u * u * (3 - 2 * u); mix(); cc.kick(2);
    if (u < 1) return requestAnimationFrame(step); apply(); stop(); };
  requestAnimationFrame(step); }
// back to full strength (opening Weather again during a fade)
function unfade() { if (fading) { fading.stop(); sunAltOv = null; } cloudU.op.value = rainU.op.value = moonU.fa.value = sunBall.material.opacity = 1; }

function restore() { lights.hemi.intensity = keep.hemiI; lights.hemi.color.copy(keep.hemiC); lights.hemi.groundColor.copy(keep.hemiG); lights.sun.intensity = keep.sunI;
  lights.sun.color.copy(keep.sunC); lights.sun.position.copy(keep.sunP); lights.fill.intensity = keep.fillI; wallU.wxK.value = 1; wallU.wxC.value.set(1, 1, 1); }

// on opening, the camera swings round (same distance and tilt) to look toward the sun, or the moon at night, so its ball stands
// in the sky beyond the county
let anim = null;
function faceLight() { if (LIGHT || !sk) return; const L = sk.sAlt > -.3 ? sv : sk.mAlt > -.3 ? mv : null; if (!L) return;
  const t = controls.target, o = camera.position.clone().sub(t), r = o.length(), ph = Math.acos(Math.max(-1, Math.min(1, o.y / r))), a0 = Math.atan2(o.x, o.z);
  let a1 = Math.atan2(-L.x, -L.z), da = a1 - a0; da = Math.atan2(Math.sin(da), Math.cos(da)); if (Math.abs(da) < .05) return;
  const t0 = performance.now(); controls.autoRotate = false;
  anim = () => { let u = Math.min(1, (performance.now() - t0) / 1600); u = u < .5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2; const a = a0 + da * u;
    camera.position.set(t.x + r * Math.sin(ph) * Math.sin(a), t.y + r * Math.cos(ph), t.z + r * Math.sin(ph) * Math.cos(a)); camera.lookAt(t); cc.kick(2); if (u >= 1) anim = null; }; }
addEventListener('pointerdown', () => { anim = null; }, true);
(function spin() { requestAnimationFrame(spin); if (anim) anim(); })();
// Labels on/off on the Weather tab: one button left of the bar's arrows turns the town names, their temperature
// circles and the town lines off together, for a clean view of the sky and the land; remembered between visits, Weather only
let wxLabels = (() => { try { return localStorage.getItem('cc-wxlabels') !== 'off'; } catch (e) { return true; } })(), labBtn = null;
{ const s = document.createElement('style'); s.textContent = '#wxlab { flex: none; align-self: center; margin-right: 6px; background: rgba(255,255,255,.06); color: #eef0f2; border: 1px solid rgba(255,255,255,.14); border-radius: 9px; padding: 5px 9px; font: inherit; font-size: 12.5px; cursor: pointer; white-space: nowrap; } #wxlab:hover { background: rgba(255,255,255,.14); } #wxlab.off { color: #9aa3ad; } #wxlab.off { text-decoration: line-through; } @media (max-width: 700px) { #wxlab { padding: 3px 7px; font-size: 10px; border-radius: 7px; } }'; document.head.append(s); }
const showLabels = () => { window.ccLabels = active && !wxLabels ? false : !window.ccLayers || window.ccLayers.towns !== false; window.ccWxBare = active && !wxLabels;
  if (labBtn) { labBtn.classList.toggle('off', !wxLabels); labBtn.setAttribute('aria-pressed', wxLabels); labBtn.title = wxLabels ? 'Hide town names, temperatures and town lines' : 'Show town names, temperatures and town lines'; } cc.kick(3); cc.controls.dispatchEvent({ type: 'change' }); };
const tab = { id: 'weather', label: 'Weather',
  enter(slot) { wholeDay(); const was = shown && !fading; shown = true; unfade(); if (trails) trails.visible = false; active = true; rw = false; wx.on.value = 1; for (const o of [sky, clouds, rain]) o.visible = true; T = Date.now(); mountTrack(slot); apply(); faceLight(); if (fromGl) fromGl = false; else if (!was) fadeIn(); /* from the News opening light it is already lit */
    const left = document.getElementById('stl'); labBtn = document.createElement('button'); labBtn.id = 'wxlab'; labBtn.textContent = 'Labels';
    labBtn.onclick = e => { e.stopPropagation(); wxLabels = !wxLabels; try { localStorage.setItem('cc-wxlabels', wxLabels ? 'on' : 'off'); } catch (er) { } showLabels(); };
    if (left) left.before(labBtn); else slot.before(labBtn); showLabels(); },
  leave() { active = false; window.ccTempSig = 'off'; slotEl = null; if (labBtn) { labBtn.remove(); labBtn = null; } showLabels(); setTimeout(skyOff, 0); } };
if (window.ccTabs) window.ccTabs.add(tab); else addEventListener('cctabs-ready', () => window.ccTabs.add(tab), { once: true });
// the live sky for other tabs (the Guestbook): today's sun or moon, stars, clouds and rain as they are now, faded in and out like
// Weather's own; it follows the clock minute by minute and takes the new pictures every 10 minutes
window.ccWxLive = on => { if (LIGHT || !sk) return;
  if (on) { if (live || active) return; const was = shown && !fading; live = true; shown = true; gl = false; unfade(); if (trails) trails.visible = false; rw = false; wx.on.value = 1; for (const o of [sky, clouds, rain]) o.visible = true; T = Date.now(); apply(); if (!was) fadeIn(); }
  else { if (!live) return; live = false; pin = null; pinRun++; setTimeout(skyOff, 0); } };
setInterval(() => { if (((live && pin === null) || (gl && !document.hidden)) && !active && !rw) { T = Date.now(); apply(); } }, 6e4); /* gl: News left open through dusk sees its lights come on */
// the Guestbook's entries: the sky at the moment one was written (ms), or back to now (null); the clock runs up to it over 1.6 s, at most half a day
let pin = null, pinRun = 0;
window.ccWxAt = ms => { if (!live || active || rw) return; pin = ms == null ? null : +ms; const to = pin ?? Date.now(), from = Math.abs(to - T) > 432e5 ? to - Math.sign(to - T) * 432e5 : T, t0 = performance.now(), run = ++pinRun;
  const step = () => { if (run !== pinRun || !live || active || rw) return; const u = Math.min(1, (performance.now() - t0) / 1600), e = u * u * (3 - 2 * u); T = from + (to - from) * e; apply(); cc.kick(2); if (u < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step); };
window.ccWx = { get T() { return T; }, set T(v) { T = v; apply(); }, sat, rad, get obs() { return obs; }, get cover() { return cover; }, get sky() { return sk; }, cloudU, rainU, starU, apply }; // for testing
