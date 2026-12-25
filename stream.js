// Fetches the map's close-up files a step ahead of the camera, so they are on the device before the view needs them.
// The loading screen brings the whole county at medium sharpness; everything finer comes through here or, if the camera got
// there first, straight from the tile set (tiles.js). sw.js keeps each file for later visits.
export function createStream({ THREE, camera, controls, set, saving = false }) {
  const asked = new Set(); let queue = [], running = 0, last = 0, flight = 0;
  const pos = new THREE.Vector3(), tgt = new THREE.Vector3(), cam = camera.clone();
  const run = () => { while (running < 4 && queue.length) { const u = queue.shift(); if (asked.has(u)) continue; asked.add(u); running++;
    fetch(u, { priority: 'low' }).then(r => { if (!r.ok) throw Error(u); return r.arrayBuffer(); }).catch(() => asked.delete(u)).finally(() => { running--; run(); }); } };
  // the camera as it would stand at p looking at t, seeing `wide` times as much to each side
  const at = (p, t, wide = 1) => { cam.copy(camera, false); cam.fov = Math.min(100, 2 * Math.atan(Math.tan(camera.fov * Math.PI / 360) * wide) * 180 / Math.PI);
    cam.near = 1; cam.far = 1e7; cam.position.copy(p); cam.up.copy(camera.up); cam.lookAt(t); cam.updateProjectionMatrix(); return cam; };
  return {
    // a flight just began: its landing view comes first, and its tiles are built on the way
    fly(p, t) { const s = set(); if (!s || !s.plan) return; const keys = s.plan(at(p, t)); queue = s.files(keys).filter(u => !asked.has(u)); s.soon(keys); flight = performance.now() + 2200; run(); },
    // called as the map draws: once this view is complete, what lies just past its edges and one zoom step closer
    idle(now) { if (now - last < 300 || now < flight || saving || document.hidden) return; const s = set(); if (!s || !s.plan || s.busy()) return;
      if (pos.distanceToSquared(camera.position) + tgt.distanceToSquared(controls.target) < 1) return; last = now; pos.copy(camera.position); tgt.copy(controls.target);
      const nearer = pos.clone().lerp(tgt, .55), want = [...s.files(s.plan(at(nearer, tgt))), ...s.files(s.plan(at(pos, tgt, 1.35)))];
      queue = [...new Set(want)].filter(u => !asked.has(u)).slice(0, 40); run(); },
    asked };
}
