// Fire and police. systems.js calls open() when its button is pressed, and dispose() on the sys3d object when it is left.
//   const layer = await open('fire' | 'police', g);      g = make3d(window.cc)
//   layer.labels        [{ at: [x, y, z], t, f }]        names to draw, y already includes the earth's curve
//   layer.pick(x, y)    the station under the finger as a card { id, n, m, s, src, srcn, links }, or null
//   layer.select(f)     lights only that station's streets; select(null) lights all
//   layer.key           [[label, colour]]                rows for the Key
const RAMP = [[2, 0x2fe39b], [3.5, 0x9be35c], [5, 0xf5cf45], [7, 0xf5823a], [10, 0xee3a3a]];
const hex = c => '#' + c.toString(16).padStart(6, '0');
const ramp = t => { let i = 1; while (i < RAMP.length - 1 && t > RAMP[i][0]) i++; const [a, p] = RAMP[i - 1], [b, q] = RAMP[i], u = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return [16, 8, 0].reduce((s, k) => s | Math.round((p >> k & 255) * (1 - u) + (q >> k & 255) * u) << k, 0); };
export async function open(id, g) {
  const fire = id === 'fire', still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const got = await fetch('sys/safety3d.json'); if (!got.ok) throw Error('sys/safety3d.json returned ' + got.status); const r = await got.json(), who = r.agencies.map(a => parseInt(a[1].slice(1), 16));
  const [streets] = await Promise.all([g.lines(`sys/${id}_streets.bin`, fire ? { ramp: RAMP, pulse: still ? null : { speed: .9, every: 8, tail: .35 } } : { groups: who, base: .85 }),
    g.buildings(`sys/${id}_bld.bin`, { color: fire ? 0xff3b28 : 0x2f6fff }),
    // buildings shared with the water map: suppliers 6 and 7 are its own works, minutes or agency below 0 = a station, drawn above
    g.city('sys/city', { value: r => r.water === 6 || r.water === 7 ? null : fire ? r.fire < 0 ? null : ramp(r.fire) : r.police < 0 ? null : who[r.police] })]);
  const F = r[id]; for (const f of F) f.at[1] += 6 - window.ccDrop(f.at[0], f.at[2]);
  return { labels: F.map(f => ({ at: f.at, t: f.t || f.n, f })), pick: (x, y) => { const k = g.pick(x, y); return F.find(f => f.id === k) || null; }, select: f => streets && streets.only(f ? f.grp : null),
    key: fire ? RAMP.map(([m, c], i) => [i ? i === 4 ? '10 minutes or more' : m + ' minutes' : 'Under 2 minutes', hex(c)]) : [['City police', 'linear-gradient(90deg, #4f9bf0 33%, #35b9c9 33% 66%, #8f7cf0 66%)'], ['City that hires the Sheriff', '#f7dc93'], ['Sheriff', '#f2c14e'], ['Kensington Police', '#c9a4ff'], ['Highway Patrol', '#d6dde6']] };
}
