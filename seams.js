// Makes neighbouring picture tiles meet without a line. A tile's outermost dots are drawn exactly on its edge, so on each side of
// the edge a different dot was shown and the color jumped there. Here both sides get the average of the two (four at a corner):
// the same color on the edge from either side, with pictures the same size as before.
// ctx holds the w x w tile; at(dx, dy) gives the sheet and corner { im, sx, sy } of the tile that many places over, or null.
let ring = null;
export function meldEdges(ctx, w, at) {
  const n = w + 2;
  if (!ring) ring = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  if (ring.canvas.width !== n) ring.canvas.width = ring.canvas.height = n; else ring.clearRect(0, 0, n, n);
  let any = false; // the tile with one more dot all round, taken from its neighbours
  for (let dy = -1; dy < 2; dy++) for (let dx = -1; dx < 2; dx++) { const t = dx || dy ? at(dx, dy) : null; if (!t || !t.im.width) continue; any = true;
    const tw = dx ? 1 : w, th = dy ? 1 : w; ring.drawImage(t.im, t.sx + (dx < 0 ? w - 1 : 0), t.sy + (dy < 0 ? w - 1 : 0), tw, th, dx < 0 ? 0 : dx ? w + 1 : 1, dy < 0 ? 0 : dy ? w + 1 : 1, tw, th); }
  if (!any) return;
  ring.drawImage(ctx.canvas, 1, 1);
  const side = (x, y, sw, sh, across) => { // x, y: the first dot of one edge of the tile; across: the step to the neighbour's dots
    const rx = x + 1 + Math.min(across[0], 0), ry = y + 1 + Math.min(across[1], 0), tall = sh > 1; // two dots deep, one longer at both ends
    const bw = tall ? 2 : w + 2, bh = tall ? w + 2 : 2, b = ring.getImageData(tall ? rx : 0, tall ? 0 : ry, bw, bh).data, out = ctx.createImageData(sw, sh), o = out.data;
    const own = (tall ? across[0] : across[1]) < 0 ? 1 : 0, dot = (deep, along) => (tall ? along * 2 + deep : deep * bw + along) * 4;
    for (let i = 1; i <= w; i++) { const q = (i - 1) * 4, me = dot(own, i), ends = i === 1 ? [0, 1] : i === w ? [w, w + 1] : [i];
      let r = 0, g = 0, bl = 0, k = 0; if (b[me + 3] > 100) for (const e of ends) for (let d = 0; d < 2; d++) { const p = dot(d, e); if (b[p + 3] > 100) { r += b[p]; g += b[p + 1]; bl += b[p + 2]; k++; } } // see-through dots have no color to share
      if (k) { o[q] = r / k; o[q + 1] = g / k; o[q + 2] = bl / k; } else { o[q] = b[me]; o[q + 1] = b[me + 1]; o[q + 2] = b[me + 2]; }
      o[q + 3] = b[me + 3]; } // the 1500s ground keeps its water codes here
    ctx.putImageData(out, x, y); };
  side(0, 0, w, 1, [0, -1]); side(0, w - 1, w, 1, [0, 1]); side(0, 0, 1, w, [-1, 0]); side(w - 1, 0, 1, w, [1, 0]);
}
