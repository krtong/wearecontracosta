// Public schools and school districts, year by year. systems.js calls load() when Schools is picked and setYear() when the year bar moves.
// Data: sys/schools.json, made by make_schools.py from California Department of Education files:
// { years: [1981, ...] (the fall a school year starts), testYears: [2014, ...],
//   districts: [{ n, high: 1 = high schools only, a: [ring, ...], lp: [x, z], e: [students per year or null] }],
//   schools: [{ n, k: kind, d: [[from year, district number or the name of who oversees it], ...], p: [x, z], e: [students per year or null], t: { year: [% English, % math, % of students tested] }, gone: 1 = no students in the latest year }] }
const KINDS = [
  { id: 'elem', label: 'Elementary', one: 'Elementary school', color: '#ffc94d' },
  { id: 'mid', label: 'Middle', one: 'Middle school', color: '#ff8a4c' },
  { id: 'high', label: 'High', one: 'High school', color: '#ff5f8f' },
  { id: 'other', label: 'Other public', one: 'Other public school', color: '#c9a4ff' }];
const LINES = [
  { id: 'dist', label: 'District', one: 'School district', color: '#8fd3f0', draw: 'area' },
  { id: 'hdist', label: 'High school district', one: 'High school district', color: '#ffffff', draw: 'area', off: 1 }];
const ENROLL = 'https://www.cde.ca.gov/ds/ad/enrolldowndata.asp', TESTS = 'https://caaspp-elpac.ets.org/caaspp/ResearchFileListSB';
const span = y => `${y}-${String((y + 1) % 100).padStart(2, '0')}`, num = n => n.toLocaleString('en-US');
export async function load() {
  const r = await fetch('sys/schools.json'); if (!r.ok) throw Error('sys/schools.json returned ' + r.status); const S = await r.json(), Y = S.years;
  const ran = e => { const at = e.map((v, i) => v == null ? -1 : i).filter(i => i >= 0); return [at[0], at[at.length - 1]]; };
  const series = (e, i) => [{ title: 'Students by year', pts: Y.map((y, j) => [span(y), e[j]]), at: i }];
  const districts = S.districts.map(d => ({ f: { k: d.high ? 'hdist' : 'dist', n: d.n + ' School District', t: d.n + ' district', a: d.a, lp: d.lp, o: d.high ? .04 : .12, src: ENROLL, srcn: 'California Department of Education' }, d }));
  const schools = S.schools.map(s => { const [a, b] = ran(s.e); return { f: { k: s.k, n: s.n, p: s.p, src: ENROLL, srcn: 'California Department of Education', links: s.t ? [['Test results', TESTS]] : [] }, s, a, b }; });
  const D = { kinds: [...KINDS.map(k => ({ ...k, draw: 'dot' })), ...LINES], feats: [...districts, ...schools].map(x => x.f), shares: [], years: Y.map(y => span(y)) };
  // everything that depends on the year; a school with no students counted that year is left off the map
  D.setYear = i => { const y = Y[i];
    for (const { f, d } of districts) { const n = d.e[i]; f.m = n == null ? `No student count for ${span(y)}` : `${num(n)} students in ${span(y)}`; f.s = "The outline is today's district."; f.series = series(d.e, i); }
    for (const { f, s, a, b } of schools) { const n = s.e[i]; f.hide = n == null; if (f.hide) continue; const who = s.d.findLast(w => w[0] <= y)[1];
      f.r = Math.max(2.6, Math.sqrt(n) * .2); f.m = `${num(n)} students in ${span(y)} · ${S.districts[who]?.n || who}`;
      const t = s.t && s.t[y], when = [a > 0 ? `First counted in ${span(Y[a])}.` : '', s.gone ? `Last counted in ${span(Y[b])}.` : ''].filter(Boolean).join(' ');
      f.s = [t ? `Met or exceeded the state standard: ${[['English', t[0]], ['math', t[1]]].filter(q => q[1] != null).map(q => `${q[1]}% in ${q[0]}`).join(', ')}.${t[2] != null && t[2] < 90 ? ` Only ${t[2]}% of its students were tested.` : ''}` : S.testYears.includes(y) ? 'No test results published for this year.' : '', when].filter(Boolean).join(' '); f.series = series(s.e, i); } };
  return D;
}
