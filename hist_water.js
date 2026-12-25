export function historyURL(path, catalog) {
  const key = path.slice(5).replace(/\.webp$/, '');
  const version = catalog.revisions?.[key] ?? catalog.v;
  return version ? path + '?v=' + version : path;
}

// Historical channel geometry is shared by every image resolution.
export function createHistoricWater(data, catalog) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const entries = [...data.lines, ...data.polygons];
  const patchCanvas = document.createElement('canvas');
  const patchContext = patchCanvas.getContext('2d', { willReadFrequently: true });
  const images = new Map();
  const load = patch => {
    if (!images.has(patch.image)) images.set(patch.image,
      fetch(historyURL(patch.image, catalog)).then(response => {
        if (!response.ok) throw Error('Marsh photograph returned ' + response.status);
        return response.blob();
      }).then(blob => createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }))
        .catch(error => { images.delete(patch.image); throw error; }));
    return images.get(patch.image);
  };
  const intersects = (b, f) => b[2] + 7 >= f.e0 && b[0] - 7 <= f.e0 + f.S && b[3] + 7 >= f.n0 && b[1] - 7 <= f.n0 + f.S;
  const visible = (item, frame, pixels) => intersects(item.bounds, frame) && (item.rings || item.width * pixels / frame.S >= .25);
  return {
    covers(frame) { return entries.some(item => intersects(item.bounds, frame)); },
    async patch(frame, side) {
      const selected = (data.patches || []).filter(item => intersects(item.bounds, frame));
      if (!selected.length) return null;
      const bitmaps = await Promise.all(selected.map(load));
      patchCanvas.width = patchCanvas.height = side;
      patchContext.imageSmoothingEnabled = true;
      patchContext.imageSmoothingQuality = 'high';
      const scale = side / frame.S;
      selected.forEach((patch, i) => {
        const [x0, z0, x1, z1] = patch.bounds;
        patchContext.drawImage(bitmaps[i], (x0 - frame.e0) * scale, (z0 - frame.n0) * scale, (x1 - x0) * scale, (z1 - z0) * scale);
      });
      const pixels = patchContext.getImageData(0, 0, side, side).data;
      patchCanvas.width = patchCanvas.height = 1;
      return pixels;
    },
    mask(frame, side) {
      const selected = entries.filter(item => visible(item, frame, side));
      if (!selected.length) return null;
      canvas.width = canvas.height = side;
      const scale = side / frame.S;
      const trace = item => {
        ctx.beginPath();
        for (const points of item.rings || [item.points]) {
          points.forEach(([x, z], i) => {
            const px = (x - frame.e0) * scale, py = (z - frame.n0) * scale;
            if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
          });
          if (item.rings) ctx.closePath();
        }
      };
      ctx.lineJoin = ctx.lineCap = 'round';
      const strokeLine = (item, margin) => {
        for (let i = 1; i < item.points.length; i++) {
          const a = item.points[i - 1], b = item.points[i];
          const width = item.widths ? (item.widths[i - 1] + item.widths[i]) / 2 : item.width;
          ctx.beginPath();
          ctx.moveTo((a[0] - frame.e0) * scale, (a[1] - frame.n0) * scale);
          ctx.lineTo((b[0] - frame.e0) * scale, (b[1] - frame.n0) * scale);
          ctx.lineWidth = (width + margin) * scale;
          ctx.stroke();
        }
      };
      // Green marks the exposed bank. Red and blue identify tidal and fluvial water.
      ctx.strokeStyle = '#00ff00';
      for (const item of selected) {
        trace(item);
        if (item.rings) { ctx.lineWidth = 2 * scale; ctx.stroke(); }
        else strokeLine(item, 2);
      }
      for (const item of selected) {
        trace(item);
        ctx.fillStyle = ctx.strokeStyle = item.kind === 'tidal' ? '#ff0000' : '#0000ff';
        if (item.rings) ctx.fill('evenodd');
        else strokeLine(item, 0);
      }
      const pixels = ctx.getImageData(0, 0, side, side).data;
      canvas.width = canvas.height = 1;
      return pixels;
    }
  };
}

export function waterPixel(r, g, b, alpha, mask, index) {
  if (!mask || alpha < 192 || !mask[index + 3]) return [r, g, b, alpha];
  const opacity = mask[index + 3] / 255;
  const bank = mask[index + 1] / 255 * opacity;
  r += (r * .8 + 12 - r) * bank;
  g += (g * .8 + 10 - g) * bank;
  b += (b * .78 + 5 - b) * bank;
  const tidal = mask[index] / 255 * opacity, stream = mask[index + 2] / 255 * opacity;
  const water = tidal + stream;
  if (water) {
    r = r * (1 - water) + 66 * tidal + 46 * stream;
    g = g * (1 - water) + 102 * tidal + 75 * stream;
    b = b * (1 - water) + 83 * tidal + 67 * stream;
    alpha = alpha * (1 - water) + 128 * tidal + 200 * stream;
  }
  return [r, g, b, alpha];
}
