// History: packs the grey decade aerial mosaics (aer_<decade>.webp, one per channel of two RGBA arrays) off the page's main
// thread, so opening History does not freeze the page while millions of pixels are copied. Used by hist_ground.js.
onmessage = async ({ data: { list, aw, ah } }) => {
  try {
    const PA = new Uint8Array(aw * ah * 4), PB = new Uint8Array(aw * ah * 4), cv = new OffscreenCanvas(aw, ah), x = cv.getContext('2d', { willReadFrequently: true });
    for (const d of list) { // one at a time (memory)
      const im = await createImageBitmap(await (await fetch(`aer_${d.d}.webp`)).blob(), { imageOrientation: 'flipY', colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
      x.clearRect(0, 0, aw, ah); x.drawImage(im, 0, 0); im.close(); const p = x.getImageData(0, 0, aw, ah).data, P = d.ch < 4 ? PA : PB, o = d.ch % 4;
      for (let i = 0, n = aw * ah; i < n; i++) P[i * 4 + o] = p[i * 4]; }
    postMessage({ PA, PB }, [PA.buffer, PB.buffer]);
  } catch (e) { postMessage({ fail: String(e) }); }
};
