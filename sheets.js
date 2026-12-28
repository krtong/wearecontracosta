// The map's picture sheets, unpacked. One 2048 x 2048 sheet holds 64 tiles and takes 17 MB of memory once unpacked, whatever its
// file size, so this keeps count of them: a sheet stays while a tile is being cut from it, a few stay after that for the next
// tiles, and all go when none has been asked for in `idle` ms (the files stay on the device). A tile that needs more sheets than
// there is room for waits for the ones before it. Before, sheets were let go on a timer, and moving around close to the ground
// left up to 70 of them open at once (1.2 GB; an iPhone gives a whole page about 1.5 GB).
//   const sheets = sheetStore({ max: 4, idle: 3000, load: id => a promise of an ImageBitmap, or of null });
//   const got = await sheets.take([id, ...]);   // every sheet the tile needs, asked for together; got.get(id) is one, null if it failed
//   try { ...cut the tile... } finally { got.done(); }
export function sheetStore({ max, idle = 6000, load }) {
  const open = new Map(), waiting = []; // open: id -> { sheet: promise, users, bad }, least recently used first
  let timer = 0;
  const close = id => { const s = open.get(id); open.delete(id); s.sheet.then(im => { if (im && im.close) im.close(); }, () => { }); };
  const trim = room => { for (const [id, s] of [...open]) { if (open.size <= room) return; if (!s.users) close(id); } };
  const inUse = id => open.get(id)?.users > 0;
  const fits = ids => { let used = 0; for (const s of open.values()) if (s.users) used++; const more = ids.filter(id => !inUse(id)).length; return !used || !more || used + more <= max; };
  const start = ids => { clearTimeout(timer);
    const mine = ids.map(id => { const s = open.get(id) || { sheet: null, users: 0, bad: false }; open.delete(id); open.set(id, s); s.users++; return s; }); // now the most recently used
    trim(max);
    mine.forEach((s, i) => { s.sheet = s.sheet || Promise.resolve(load(ids[i])).then(im => { s.bad = !im; return im; }, () => { s.bad = true; return null; }); });
    return mine; };
  // the first in line keeps its turn; only tiles that need no sheet beyond those in use may pass it
  const next = () => { while (waiting.length && fits(waiting[0].ids)) { const w = waiting.shift(); w.go(start(w.ids)); }
    for (let k = 1; k < waiting.length;) { const w = waiting[k]; if (w.ids.every(inUse)) { waiting.splice(k, 1); w.go(start(w.ids)); } else k++; } };
  const take = async list => { const ids = [...new Set(list)];
    const mine = await (fits(ids) && (!waiting.length || ids.every(inUse)) ? start(ids) : new Promise(go => waiting.push({ ids, go })));
    const got = new Map(); for (let i = 0; i < ids.length; i++) got.set(ids[i], await mine[i].sheet);
    let over = false;
    return { get: id => got.get(id) || null, done() { if (over) return; over = true;
      ids.forEach((id, i) => { if (!--mine[i].users && mine[i].bad) open.delete(id); }); // a sheet that failed is asked for again next time
      next(); trim(max); clearTimeout(timer); timer = setTimeout(() => trim(0), idle); } }; };
  return { take };
}
