// Runs the loading coin off the page's main thread (see core.js), so it keeps turning smoothly while the site builds.
const core = import('./core.js' + location.search);
let C = null;
// Safari hands every frame to the page before showing it. While the page is busy they pile up, 20 MB each, over a gigabyte in a
// second. There (hold) the page answers each frame, and no more are drawn while two are still waiting; the coin keeps its pace.
let out = 0;
onmessage = async ({ data: d }) => {
  if (d.f) out--;
  else if (d.init) { try { const { start } = await core; C = await start({ ...d.init, emit: t => postMessage(t), ...(d.init.hold && { wait: () => out > 1, drew: () => { out++; postMessage('f'); } }) }); } catch (e) { postMessage('fail'); } }
  else if (!C) return;
  else if (d.resize) C.resize(...d.resize);
  else if (d.bar) C.bar(...d.bar);
  else if (d.fly) C.fly(d.fly);
  else if (d.stop) { C.stop(); close(); }
};
