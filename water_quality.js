// Tap water tests by year (Systems > Water quality). systems.js calls load(), see BYYEAR there. The figures come from sys/water_quality.json,
// made by make_water_quality.py, which says what is counted:
//   { years, to: date of the newest test, systems: [{ id, n: name, t: map label, pop, a + lp: area and label place | p: dot, y: { year: result } }] }
//   result = [substances tested, [[name, value, unit, limit, percent of the limit, tests (0 = the utility's own yearly figure), 1 = at the well, year tested],
//             ... highest first, up to 3], [lead at taps, taps]?]
const KINDS = [
  { id: 'over', label: 'Over the legal limit', color: '#e5383b' },
  { id: 'near', label: 'Half the limit or more', color: '#f5b83d' },
  { id: 'low', label: 'Under half the limit', color: '#3f9bff' },
  { id: 'none', label: 'Too few tests to say', color: '#9aa0a6' }];
const WHAT = { trihalomethanes: 'left over from disinfection', 'haloacetic acids': 'left over from disinfection', bromate: 'left over from ozone treatment', arsenic: 'natural in much of the well water here' };
const FEW = 5; // substances: with fewer tested and none near its limit, there is too little to go on
const SRC = 'https://data.ca.gov/dataset/drinking-water-open-environmental-data-project-march-23-2023-workshop';
const AREAS = 'https://www.arcgis.com/home/item.html?id=80c6912ef14f46e480f5afd807767b4b';
const LEAD = 15; // ppb, the federal action level

const top = r => r && r[1].length ? r[1][0][4] : 0;
const kindOf = r => top(r) > 100 ? 'over' : top(r) >= 50 ? 'near' : r && r[0] >= FEW ? 'low' : 'none';
function sentence(year, r, upTo) {
  if (!r) return `The state's table has no tests of this water for ${year} or the two years before.`;
  const [tested, [a, ...rest], lead] = r, out = [], some = `${tested} ${tested === 1 ? 'substance' : 'substances'}`;
  if (!a) out.push(`None of the ${some} tested for was found.`);
  else {
    const [name, value, unit, limit, percent, tests, well, when] = a;
    out.push(`Closest to its limit: ${name}${WHAT[name] ? `, ${WHAT[name]}` : ''}. ${tests === 0 ? "The utility's yearly figure" : tests === 1 ? 'One test' : 'The average'} ${when === year ? '' : `in ${when}, the latest, `}was ${value} ${unit}, ${percent}% of today's limit of ${limit} ${unit}.`);
    if (well) out.push('That is at the well, before any treatment.');
    if (rest.length) out.push(`Next: ${rest.map(x => `${x[0]} at ${x[4]}%`).join(' and ')}.`);
    out.push(`${some} tested for${upTo ? `, up to ${upTo}` : ''}.`);
  }
  if (lead) out.push(`Lead at ${lead[1]} customers' taps: ${lead[0] ? `9 in 10 had ${lead[0]} ppb or less` : 'none found in at least 9 in 10'}. The limit for action is ${LEAD}.`);
  return out.join(' ');
}

export async function load() {
  const got = await fetch('sys/water_quality.json'); if (!got.ok) throw Error('sys/water_quality.json returned ' + got.status);
  const { years, to, systems } = await got.json(), color = Object.fromEntries(KINDS.map(k => [k.id, k.color]));
  const feats = systems.map(({ n, t, pop, a, lp, p, y }) => ({ k: 'none', n, t, a, lp, p, r: 6, o: .42, m: `${pop.toLocaleString('en-US')} people${n === 'EBMUD' ? ', many outside the county' : ''}`,
    src: SRC, srcn: 'State test results', links: [...(n === 'EBMUD' ? [["EBMUD's reports", 'https://www.ebmud.com/wqr']] : []), ['Service areas', AREAS]], by: y }));
  const lastDay = new Date(to + 'T12:00:00').toLocaleDateString('en-US', { month: 'long', day: 'numeric' });
  const setYear = i => { const year = years[i];
    for (const f of feats) { const r = f.by[year]; f.k = kindOf(r); f.col = color[f.k]; f.s = sentence(year, r, i === years.length - 1 && lastDay);
      f.series = [{ title: "Highest substance, percent of today's limit", at: i, pts: years.map(y => [y, f.by[y] ? top(f.by[y]) : null]) }]; } };
  return { kinds: KINDS.map(k => ({ ...k, draw: 'area', one: k.label })), feats, years, setYear };
}
