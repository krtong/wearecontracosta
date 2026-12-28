// The opening view on an upright screen. The county is almost twice as long (east to west) as it is deep, so seen from the south its
// long side is squeezed into a phone's narrow width. Here the camera stands to the west, over the Bay: Richmond is at the bottom of
// the screen, the Delta at the top, and the long side runs up the screen. Wider screens keep the view set in index.html.
const TALL = .8;                 // screens narrower than this (width / height) get the upright view
const TILT = 44;                 // degrees from straight down
const TURN = { from: -84, to: -104 }; // the camera's compass side as the slow turn starts and ends (0 = south, -90 = west); the county fits the screen all the way
const SPIN = .055;               // autoRotateSpeed that covers TURN in the minute the turn lasts
const COVER = { top: 56, bottom: 56 }; // px the seal and the menu, and the bottom bar, cover (plus the phone's own safe areas)
const COVER_SIDEWAYS = { top: 24, bottom: 96 }; // the same once a phone is turned on its side: the seal is in the corner, the bar is taller
const WIDTH = .96;               // share of the screen's width the county may take
const rad = d => d * Math.PI / 180;

export const isTall = () => innerWidth / Math.max(1, innerHeight) < TALL;

// pts: points on the county's outline, top and bottom. flat: the map seen straight down that the weakest devices get.
export function createFrame({ THREE, camera, pts, flat }) {
  const cam = camera.clone(), v = new THREE.Vector3(), dir = new THREE.Vector3(), right = new THREE.Vector3(), tilt = flat ? 1e-6 : rad(TILT);
  const safe = side => { const e = document.createElement('i'); e.style.cssText = `position:fixed;visibility:hidden;height:env(safe-area-inset-${side},0px)`; document.body.append(e); const h = e.offsetHeight; e.remove(); return h; };
  const look = (t, p, az, r) => { dir.set(Math.sin(p) * Math.sin(az), Math.cos(p), Math.sin(p) * Math.cos(az)); cam.position.copy(t).addScaledVector(dir, r); cam.lookAt(t); cam.updateMatrixWorld(); };
  // the centre and distance at which the county fits the free part of the screen from every side in azs
  const fit = (azs, p, w = WIDTH) => {
    const cover = isTall() ? COVER : COVER_SIDEWAYS, top = 1 - 2 * (cover.top + safe('top')) / innerHeight, bottom = -1 + 2 * (cover.bottom + safe('bottom')) / innerHeight, mid = azs[azs.length >> 1];
    const t = new THREE.Box3().setFromPoints(pts).getCenter(new THREE.Vector3()); let r = 250000, far = 0;
    cam.aspect = innerWidth / innerHeight; cam.near = 1; cam.far = 1e7; cam.updateProjectionMatrix();
    for (let k = 0; k < 10; k++) { let x0 = 9, x1 = -9, y0 = 9, y1 = -9; far = 0;
      for (const az of azs) { look(t, p, az, r); for (const q of pts) { v.copy(q).project(cam); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); far = Math.max(far, Math.hypot(v.x * innerWidth, v.y * innerHeight) / 2); } }
      const h = r * Math.tan(rad(cam.fov / 2)), k2 = Math.max((x1 - x0) / 2 / w, (y1 - y0) / (top - bottom)); look(t, p, mid, r); right.setFromMatrixColumn(cam.matrixWorld, 0);
      t.addScaledVector(right, (x0 + x1) / 2 * h * cam.aspect); // sideways, then along the ground away from the camera
      const up = ((y0 + y1) / 2 - (top + bottom) / 2) * h / Math.cos(p); t.x -= Math.sin(mid) * up; t.z -= Math.cos(mid) * up; r *= k2; }
    return { t, r, far }; };
  const south = Math.atan2(6680, 76500), low = Math.acos(55800 / Math.hypot(6680, 55800, 76500)); // the wide screens' angle (index.html)
  // the view the site opens on and the seal returns to: centre t, distance r, tilt p, compass side az (radians); far: its farthest
  // point from the centre in px; wide: the distance that shows the county from any side (nav.js limits); at(az): the view from another side
  return () => { const tall = isTall();
    if (!tall) return { ...fit([flat ? 0 : south], flat ? tilt : low, .92), p: flat ? tilt : low, az: flat ? 0 : south };
    const a = rad(TURN.from), b = rad(TURN.to), azs = flat ? [-Math.PI / 2] : [a, (a + b) / 2, b];
    return { ...fit(azs, tilt), p: tilt, az: azs[0], spin: SPIN, wide: flat ? 0 : fit([south], low, .92).r, at: az => fit([az], tilt) }; };
}
