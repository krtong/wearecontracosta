// The first two channels store elevations in 2 cm units above −60 m.
// Decode once for all overlays and release the RGBA pixels.
const { x0, x1, y0, y1, grid, cols, rows } = window.cc.meta;
const halfWidth = (x1 - x0) / 2;
const halfHeight = (y1 - y0) / 2;

async function readElevations() {
  const image = new Image();
  image.src = 'lite/height.png';
  await image.decode();
  if (image.naturalWidth !== cols || image.naturalHeight !== rows) {
    throw Error('Height image does not match the terrain grid');
  }
  const canvas = document.createElement('canvas');
  canvas.width = cols;
  canvas.height = rows;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.drawImage(image, 0, 0);
  const { data } = context.getImageData(0, 0, cols, rows);
  canvas.width = canvas.height = 1;
  const result = new Uint16Array(cols * rows);
  for (let i = 0; i < result.length; i++) {
    result[i] = data[i * 4] * 256 + data[i * 4 + 1];
  }
  return result;
}

const heights = await readElevations().catch(error => {
  console.warn('Terrain elevations unavailable', error);
  return null;
});

export function elevationAt(c, r) {
  if (!heights || c < 0 || r < 0 || c >= cols || r >= rows) return 0;
  return Math.max(0, heights[r * cols + c] / 50 - 60);
}

export function ground(x, z) {
  const c = Math.round((x + halfWidth) / grid);
  const r = Math.round((z + halfHeight) / grid);
  return elevationAt(c, r) - window.ccDrop(x, z);
}

// A line between grid points must clear all four surrounding heights.
export function upperGround(x, z) {
  const c = Math.floor((x + halfWidth) / grid);
  const r = Math.floor((z + halfHeight) / grid);
  return Math.max(elevationAt(c, r), elevationAt(c + 1, r), elevationAt(c, r + 1), elevationAt(c + 1, r + 1)) - window.ccDrop(x, z);
}
