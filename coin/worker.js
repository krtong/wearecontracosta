// Runs the loading coin off the page's main thread (see core.js), so it keeps turning smoothly while the site builds.
const core = import('./core.js' + location.search);
let C = null;
onmessage = async ({ data: d }) => {
  if (d.init) { try { const { start } = await core; C = await start({ ...d.init, emit: t => postMessage(t) }); } catch (e) { postMessage('fail'); } }
  else if (!C) return;
  else if (d.resize) C.resize(...d.resize);
  else if (d.bar) C.bar(...d.bar);
  else if (d.fly) C.fly(d.fly);
  else if (d.stop) { C.stop(); close(); }
};
