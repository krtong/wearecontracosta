// Loading-screen coin: started from the page, drawn in its own canvas (#coin) above the loading bar. Where the browser can
// draw WebGL in a worker (OffscreenCanvas) the coin runs there, so the site building its county on the main thread cannot
// make it stutter; otherwise it runs on the page. The page talks to it through window.coinFly / coinTurned / coinStop.
{
const V = new URL(import.meta.url).search; // the site's version (?v=), passed to every coin file so a browser never mixes old and new copies
const cv = document.getElementById('coin'), bcv = document.getElementById('loadbarcv');
if (cv && window.ccTier !== 'light') { // the weakest devices get no coin (index.html quality level)
  const PHONE = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 900;
  const box = () => { const r = document.getElementById('coinbox')?.getBoundingClientRect(); return r ? { width: r.width, top: r.top, height: r.height } : null; };
  const geo = () => [cv.clientWidth || innerWidth, cv.clientHeight || innerHeight, box()];
  let turned, flown, started, flyMs = 2400; window.coinTurned = new Promise(r => { turned = r; });
  const on = t => { if (t === 'ready') { cv.classList.add('on'); window.coinReady = true; }
    else if (t === 'turned') turned(); else if (t === 'flown') flown && flown();
    else if (t === 'flystart') { fade(flyMs); started && started(); } else if (t && t.open) window.coinOpen = t.open; };
  // the canvas fades out at the end of the fly-through (done here: a worker cannot touch the page)
  const fade = ms => { const t0 = performance.now(), step = () => { const k = Math.min(1, (performance.now() - t0) / ms), t = Math.min(1, Math.max(0, (k - .85) / .15));
    cv.style.opacity = 1 - t * t * (3 - 2 * t); if (k < 1 && cv.isConnected) requestAnimationFrame(step); }; step(); };
  if (bcv) { bcv.width = Math.round(bcv.clientWidth * devicePixelRatio) || 340; bcv.height = Math.max(2, Math.round(bcv.clientHeight * devicePixelRatio)) || 4; }
  let pend = [0, false]; window.coinBar = (p, fin) => { pend = [p, !!fin]; };   // progress before the coin has started
  const [w, h, b] = geo(), init = { w, h, box: b, dpr: devicePixelRatio, phone: PHONE, fixed: parseFloat(new URLSearchParams(location.search).get('coin')), hold: typeof GestureEvent !== 'undefined', now: Date.parse(new URLSearchParams(location.search).get('coinT')) || 0 };
  let ok = false; try { ok = 'transferControlToOffscreen' in cv && (!bcv || 'transferControlToOffscreen' in bcv) && !!new OffscreenCanvas(1, 1).getContext('webgl2') && !!new OffscreenCanvas(1, 1).getContext('2d'); } catch (e) { }
  const page = async () => { const { start } = await import('./core.js' + V); const C = await start({ ...init, canvas: cv, bar: bcv, emit: on });
    window.coinBar = (p, fin) => C.bar(p, fin); C.bar(...pend);
    addEventListener('resize', () => C.resize(...geo()));
    window.coinFly = ms => { flyMs = ms; const start = new Promise(r => { started = r; }), done = new Promise(r => { flown = r; }); C.fly(ms); return { start, done }; }; window.coinStop = () => C.stop(); };
  if (ok) {
    const W = new Worker(new URL('./worker.js' + V, import.meta.url), { type: 'module' }), off = cv.transferControlToOffscreen();
    W.onmessage = e => { if (e.data === 'f') W.postMessage({ f: 1 }); else if (e.data === 'fail') W.terminate(); else on(e.data); }; W.onerror = () => W.terminate();
    const boff = bcv ? bcv.transferControlToOffscreen() : null;
    W.postMessage({ init: { ...init, canvas: off, bar: boff } }, boff ? [off, boff] : [off]);
    window.coinBar = (p, fin) => W.postMessage({ bar: [p, !!fin] }); W.postMessage({ bar: pend });
    addEventListener('resize', () => W.postMessage({ resize: geo() }));
    window.coinFly = ms => { flyMs = ms; const start = new Promise(r => { started = r; }), done = new Promise(r => { flown = r; }); W.postMessage({ fly: ms }); return { start, done }; };
    window.coinStop = () => { W.postMessage({ stop: 1 }); setTimeout(() => W.terminate(), 500); };
  } else page().catch(e => console.error(e));
}
}
