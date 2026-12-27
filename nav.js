// Moving round the map: drag to move it, right-drag (or Ctrl/Shift-drag) to turn and tilt, wheel to zoom at the pointer.
// Touch: one finger moves, two fingers zoom, twist to turn, and slide up or down together to tilt. Four buttons do the same.
// Whatever the gesture, the middle of the view stays on the county, the camera stays above the ground (above sea level past the
// county line) and the tilt stops before the land leaves the screen. Flights from the tabs are not limited; if one ends outside
// these limits, the next drag or zoom eases back inside them.
// ground(x, z): height there or null off the county. grid(): { A, w, h }, the 120 m floor heights (-60 = off the county) or null.
export function createNav({ THREE, camera, controls, ground, grid, cx, cy, flat, ready }) {
  const el = controls.domElement, CELL = 120, clamp = THREE.MathUtils.clamp, drop = (x, z) => window.ccDrop(x, z);
  const F = new THREE.Vector3(), R = new THREE.Vector3(), off = new THREE.Vector3(), sph = new THREE.Spherical();

  // ---- how far a spot is outside the county line, in metres (negative inside), smoothed so a view slides along the line evenly
  let S = null, edge = null, sw = 0, sh = 0;
  const nearest = (w, h, is) => { // for each cell, the closest cell that is() accepts
    const N = new Int32Array(w * h).fill(-1), D = new Float32Array(w * h).fill(1e9);
    for (let i = 0; i < N.length; i++) if (is(i)) { N[i] = i; D[i] = 0; }
    const look = (x, y, dx, dy) => { const a = x + dx, b = y + dy; if (a < 0 || b < 0 || a >= w || b >= h) return; const n = N[b * w + a]; if (n < 0) return;
      const i = y * w + x, d = Math.hypot(n % w - x, (n / w | 0) - y); if (d < D[i]) { D[i] = d; N[i] = n; } };
    for (let y = 0; y < h; y++) { for (let x = 0; x < w; x++) { look(x, y, -1, 0); look(x, y, 0, -1); look(x, y, -1, -1); look(x, y, 1, -1); } for (let x = w - 1; x >= 0; x--) look(x, y, 1, 0); }
    for (let y = h - 1; y >= 0; y--) { for (let x = w - 1; x >= 0; x--) { look(x, y, 1, 0); look(x, y, 0, 1); look(x, y, 1, 1); look(x, y, -1, 1); } for (let x = 0; x < w; x++) look(x, y, -1, 0); }
    return { N, D }; };
  const measure = () => { const g = grid(); if (S || !g) return !!S; const { A, w, h } = g, land = i => A[i] > -59.9, o = nearest(w, h, land), n = nearest(w, h, i => !land(i));
    let s = new Float32Array(w * h); for (let i = 0; i < s.length; i++) s[i] = (o.D[i] - n.D[i]) * CELL;
    for (const step of [1, w, 1, w]) { const b = new Float32Array(s.length), lim = step === 1 ? w : h; // box blur over 7 cells, along rows then columns, twice
      for (let i = 0; i < s.length; i++) { const at = step === 1 ? i % w : i / w | 0; let sum = 0; for (let k = -3; k <= 3; k++) sum += s[i + (clamp(at + k, 0, lim - 1) - at) * step]; b[i] = sum / 7; } s = b; }
    S = s; edge = o.N; sw = w; sh = h; return true; };
  const outside = (x, z) => { const c = (x + cx) / CELL, r = (z + cy) / CELL, a = clamp(c, 0, sw - 1.001), b = clamp(r, 0, sh - 1.001), i = a | 0, j = b | 0, u = a - i, v = b - j, k = j * sw + i;
    return (S[k] * (1 - u) + S[k + 1] * u) * (1 - v) + (S[k + sw] * (1 - u) + S[k + sw + 1] * u) * v + Math.hypot(c - a, r - b) * CELL; };
  // the lowest the camera may be: over the county the page's own floor holds; past the line it is the height of the nearest edge, sinking to sea level over 3 km
  const floorAt = (x, z) => { if (ground(x, z) !== null) return -Infinity; const g = grid(), i = clamp(Math.round((z + cy) / CELL), 0, sh - 1) * sw + clamp(Math.round((x + cx) / CELL), 0, sw - 1), n = edge[i];
    return Math.max(0, n < 0 ? 0 : g.A[n]) * (1 - THREE.MathUtils.smoothstep(outside(x, z), 0, 3000)) + controls.minDistance - drop(x, z); };

  // ---- the limits, applied after every move that came from the visitor
  let drive = 0, slack = 0; // drive: camera updates left to guard after the last input (its glide included); slack: how far outside the view may still be
  const lowest = r => THREE.MathUtils.lerp(1.5, 1.22, THREE.MathUtils.smoothstep(Math.log(r), Math.log(4000), Math.log(70000))); // steepest tilt: almost level close in, 70 degrees with the whole county in view
  const pull = () => { const t = controls.target, x0 = t.x, z0 = t.z; let x = x0, z = z0, d = outside(x, z); slack = Math.min(slack * .94, Math.max(0, d)); if (slack < 1) slack = 0;
    for (let i = 0; i < 8 && d > slack + .5; i++) { const e = 180; let gx = (outside(x + e, z) - outside(x - e, z)) / (2 * e), gz = (outside(x, z + e) - outside(x, z - e)) / (2 * e), l = Math.hypot(gx, gz);
      if (l < .3) { gx = x; gz = z; l = Math.hypot(x, z) || 1; } // no clear way back: toward the county's middle
      x -= gx / l * (d - slack); z -= gz / l * (d - slack); d = outside(x, z); }
    // the further out, the nearer the view's middle is drawn to the county's own, so zooming out never leaves the county in a corner
    let y = 0; const H = window.ccHome; if (H) { const r = camera.position.distanceTo(t) / wide(H), a = THREE.MathUtils.lerp(60000, 3000, THREE.MathUtils.smoothstep(r, .7, 1.5)), b = THREE.MathUtils.lerp(40000, 2000, THREE.MathUtils.smoothstep(r, .3, 1));
      const l = Math.hypot(x - H.t.x, z - H.t.z), k = Math.max(0, l - a) / (l || 1) * .12, v = t.y - H.t.y; x -= (x - H.t.x) * k; z -= (z - H.t.z) * k; y = -Math.sign(v) * Math.max(0, Math.abs(v) - b) * .12; }
    t.y += y; camera.position.y += y; t.x = x; t.z = z; camera.position.x += x - x0; camera.position.z += z - z0; };
  const wide = H => H.r * Math.max(1, (H.asp ||= camera.aspect) / camera.aspect); // the distance that shows the whole county; a phone turned upright needs more
  const farthest = () => { const H = window.ccHome; return H ? wide(H) * 1.7 : 4e5; };

  let tween = null; // a button's move: { r, p, a } from and to
  const base = controls.update.bind(controls);
  controls.update = dt => {
    const on = drive > 0 && measure(); if (drive > 0) drive--;
    if (tween) { const k = Math.min(1, (performance.now() - tween.t0) / 450), q = 1 - (1 - k) ** 3, { from: a, to: b } = tween;
      sph.set(a.r * (b.r / a.r) ** q, a.p + (b.p - a.p) * q, a.a + (b.a - a.a) * q).makeSafe(); camera.position.setFromSpherical(sph).add(controls.target); if (k >= 1) tween = null; }
    if (!flat) { controls.maxPolarAngle = Math.PI; if (on) { sph.setFromVector3(off.copy(camera.position).sub(controls.target)); const lim = lowest(sph.radius); controls.maxPolarAngle = lim + Math.max(0, sph.phi - lim) * .94; } }
    if (on) controls.maxDistance = Math.max(farthest(), camera.position.distanceTo(controls.target) * .98);
    const changed = base(dt);
    if (on) { pull(); const p = camera.position; p.y = Math.max(p.y, floorAt(p.x, p.z)); }
    return changed; };
  const halt = () => { controls._sphericalDelta.set(0, 0, 0); controls._panOffset.set(0, 0, 0); tween = null; drive = 0; };

  // ---- every drag or zoom starts from the ground in the middle of the screen, so turning and zooming always happen round a spot on the map
  const reach = (nx, ny) => { const p = camera.position; R.set(nx, ny, .5).unproject(camera).sub(p).normalize(); if (R.y > -.03) return 0;
    for (let t = 0, i = 0; i < 400 && t < 2e6; i++) { const x = p.x + R.x * t, z = p.z + R.z * t, h = p.y + R.y * t - (ground(x, z) ?? -drop(x, z)); if (h < .5) return i ? t : 0; t += Math.max(.5, h * .6); } return 0; };
  const aim = (nx, ny, wheel) => { camera.updateMatrixWorld(); const p = camera.position, h = p.y - (ground(p.x, p.z) ?? 0), known = measure(); controls.panSpeed = 1; camera.getWorldDirection(F);
    // the ground under the pointer follows the pointer; drags slide along the ground and never lift or lower the camera
    controls.flatPan = Math.max(.25, -F.y - ny * Math.tan(camera.fov * Math.PI / 360) * Math.hypot(F.x, F.z)); if (h < 0) return;
    let t = reach(0, 0); const c = reach(nx, ny), cd = c && c * R.dot(F), on = c && (!known || outside(p.x + R.x * c, p.z + R.z * c) < 0);
    controls.zoomToCursor = !!on; // pointing past the county zooms at the middle of the view instead
    // looking far across the land, the turning point stays within a few heights of the camera, so a turn or a zoom never flings it away
    t = Math.min(t || 1e9, Math.max(4 * h, 60)); if (wheel && on) t = Math.min(t, cd); t = Math.max(t, controls.minDistance);
    // and it stays on the county when the view looks out past the line
    if (known && outside(p.x + F.x * t, p.z + F.z * t) > 0) for (let k = .97; k > .02; k *= .97) { const s = t * k; if (s < controls.minDistance) break; if (outside(p.x + F.x * s, p.z + F.z * s) <= 0) { t = s; break; } }
    controls.target.copy(p).addScaledVector(F, t); slack = known ? Math.max(0, outside(controls.target.x, controls.target.z)) : 0;
    if (cd) controls.panSpeed = clamp(cd / t, .1, 12); };
  const usable = e => e.target === el && controls.enabled && ready();
  const at = e => [e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2];
  addEventListener('pointerdown', e => { if (e.target.closest?.('#nav')) return; halt(); if (usable(e)) aim(...at(e), false); }, { capture: true, passive: true });
  addEventListener('wheel', e => { if (!usable(e) || controls.state !== -1) return; tween = null; aim(...at(e), true); drive = 200; }, { capture: true, passive: true });
  addEventListener('pointermove', e => { if (controls.state !== -1 && usable(e)) drive = 200; }, { capture: true, passive: true });
  // story pins sit on top of the map: a drag, pinch or wheel that starts on one moves the map too, and a plain click or tap still opens the story
  const held = new Map(), give = () => { for (const [id, e] of held) { held.delete(id); el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: id, pointerType: e.pointerType, isPrimary: e.isPrimary, button: e.button, buttons: e.buttons,
    clientX: e.clientX, clientY: e.clientY, ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, metaKey: e.metaKey }));
    try { el.setPointerCapture(id); } catch (x) { } } }; // the rest of this finger's moves, and its lift, go to the map
  addEventListener('pointerdown', e => { if (e.isTrusted && e.target.closest?.('.pin')) held.set(e.pointerId, e); if (held.size && !e.isPrimary) setTimeout(give, 0); }, { passive: true });
  addEventListener('pointermove', e => { const d = held.get(e.pointerId); if (d && Math.hypot(e.clientX - d.clientX, e.clientY - d.clientY) > 5) give(); }, { passive: true });
  for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, e => held.delete(e.pointerId), true);
  addEventListener('contextmenu', e => { if (e.target.closest?.('.pin')) e.preventDefault(); });
  addEventListener('wheel', e => { if (!e.target.closest?.('.pin')) return; e.preventDefault(); el.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: e.deltaY, deltaMode: e.deltaMode, clientX: e.clientX, clientY: e.clientY, ctrlKey: e.ctrlKey })); }, { passive: false });
  { const up = controls._panUp; controls._panUp = function (d, m) { const s = this.screenSpacePanning; this.screenSpacePanning = false; up.call(this, d / (this.flatPan || 1), m); this.screenSpacePanning = s; }; }

  // ---- mouse and fingers
  controls.mouseButtons.LEFT = THREE.MOUSE.PAN; controls.touches.ONE = THREE.TOUCH.PAN; controls.touches.TWO = THREE.TOUCH.DOLLY_PAN;
  if (!flat) { controls.mouseButtons.RIGHT = THREE.MOUSE.ROTATE;
    const start = controls._handleTouchStartDollyPan, move = controls._handleTouchMoveDollyPan; let g = null;
    const pair = e => { const o = controls._getSecondPointerPosition(e), dx = e.pageX - o.x, dy = e.pageY - o.y, k = e.pointerId === controls._pointers[0] ? 1 : -1;
      return { d: Math.hypot(dx, dy), a: Math.atan2(dy * k, dx * k), x: (e.pageX + o.x) / 2, y: (e.pageY + o.y) / 2 }; };
    const turn = a => Math.atan2(Math.sin(a), Math.cos(a));
    controls._handleTouchStartDollyPan = function (e) { start.call(this, e); const s = pair(e); g = { s, y: s.y, a: s.a, mode: '', twist: false }; };
    controls._handleTouchMoveDollyPan = function (e) { const n = pair(e), { s } = g;
      // two fingers sliding up or down together tilt; any other two-finger move zooms, moves and turns
      if (!g.mode) { if (Math.abs(n.d / s.d - 1) > .1 || Math.abs(turn(n.a - s.a)) > .16 || Math.abs(n.x - s.x) > 14) g.mode = 'free'; else if (Math.abs(n.y - s.y) > 12) { g.mode = 'tilt'; g.y = n.y; } else return; start.call(this, e); g.a = n.a; return; }
      if (g.mode === 'tilt') { this._rotateUp(Math.PI * (n.y - g.y) / el.clientHeight); g.y = n.y; return; }
      move.call(this, e); if (!g.twist && Math.abs(turn(n.a - s.a)) > .14) { g.twist = true; g.a = n.a; }
      if (g.twist) { this._rotateLeft(-turn(n.a - g.a)); g.a = n.a; } }; }

  // ---- the buttons
  const box = document.createElement('div'); box.id = 'nav'; box.setAttribute('role', 'group'); box.setAttribute('aria-label', 'Map controls');
  const svg = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const press = to => { if (!controls.enabled || !ready()) return; const goal = tween?.to; if (!goal) { halt(); aim(0, 0, false); } controls.autoRotate = false; document.getElementById('seal')?.classList.add('moved');
    sph.setFromVector3(off.copy(camera.position).sub(controls.target)); const from = { r: sph.radius, p: sph.phi, a: sph.theta }, b = to({ ...(goal || from) });
    b.r = clamp(b.r, controls.minDistance, Math.max(farthest(), from.r)); if (!flat) b.p = Math.min(b.p, lowest(b.r)); b.a = from.a + Math.atan2(Math.sin(b.a - from.a), Math.cos(b.a - from.a));
    tween = { from, to: b, t0: performance.now() }; drive = 200; window.cc.kick(30); };
  const button = (label, art, to) => { const b = document.createElement('button'); b.type = 'button'; b.title = label; b.setAttribute('aria-label', label); b.innerHTML = svg(art); b.onclick = () => press(to); box.append(b); return b; };
  const north = flat ? null : button('Face north', '<path d="M12 2.5 16 12H8z" fill="#e2624a"/><path d="M12 21.5 8 12h8z" fill="#cfd6db"/>', v => ({ ...v, a: 0 }));
  const tilt = flat ? null : button('', '', v => ({ ...v, p: v.p > .3 ? .001 : .95 }));
  button('Zoom in', '<path d="M12 5v14M5 12h14"/>', v => ({ ...v, r: v.r / 2 }));
  button('Zoom out', '<path d="M5 12h14"/>', v => ({ ...v, r: v.r * 2 }));
  document.body.append(box);
  // the needle points north, and the tilt button names the view it switches to
  if (!flat) { const n = north.firstChild; let last = ''; const show = () => { const s = Math.round(controls.getAzimuthalAngle() * 573) / 10 + 'deg'; if (s !== last) { last = s; n.style.transform = `rotate(${s})`; }
      const to = controls.getPolarAngle() > .3 ? '2D' : '3D'; if (tilt.textContent !== to) { tilt.textContent = to; tilt.title = to === '2D' ? 'Look straight down' : 'Tilt the view'; tilt.setAttribute('aria-label', tilt.title); } };
    show(); controls.addEventListener('change', show); }
  return { outside: (x, z) => measure() ? outside(x, z) : null };
}
