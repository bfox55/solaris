// Fits a fixed Kepler ellipse to each moon using state vectors from JPL Horizons (2000-2050).
// Usage: node scripts/build-moons.mjs   ->  src/data/moon-orbits.json
import { writeFileSync } from 'node:fs';
import path from 'node:path';

const AU_KM = 149597870.7, TAU = 2 * Math.PI, R2D = 180 / Math.PI, J2000 = 2451545;
// [id, horizons id, centre, approximate sidereal period in days]
const MOONS = [
  ['phobos', 401, 499, 0.31891023], ['deimos', 402, 499, 1.2624407],
  ['io', 501, 599, 1.769137786], ['europa', 502, 599, 3.551181], ['ganymede', 503, 599, 7.154553], ['callisto', 504, 599, 16.689017],
  ['mimas', 601, 699, 0.9424218], ['enceladus', 602, 699, 1.370218], ['tethys', 603, 699, 1.887802], ['dione', 604, 699, 2.736915],
  ['rhea', 605, 699, 4.517503], ['titan', 606, 699, 15.945421], ['iapetus', 608, 699, 79.330183],
  ['miranda', 705, 799, 1.413479], ['ariel', 701, 799, 2.520379], ['umbriel', 702, 799, 4.144177], ['titania', 703, 799, 8.705872], ['oberon', 704, 799, 13.463239],
  ['triton', 801, 899, 5.876854], ['charon', 901, 999, 6.387230],
];

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => { const m = Math.hypot(...a); return a.map((x) => x / m); };
const wrap = (x) => x - TAU * Math.round(x / TAU);

async function vectors(id, centre, start, stop, step) {
  const q = new URLSearchParams({
    format: 'text', COMMAND: `'${id}'`, OBJ_DATA: "'NO'", EPHEM_TYPE: "'VECTORS'", CENTER: `'500@${centre}'`,
    START_TIME: `'${start}'`, STOP_TIME: `'${stop}'`, STEP_SIZE: `'${step}'`, REF_PLANE: "'ECLIPTIC'", OUT_UNITS: "'KM-S'", VEC_TABLE: "'2'", CSV_FORMAT: "'YES'",
  });
  const text = await (await fetch(`https://ssd.jpl.nasa.gov/api/horizons.api?${q}`)).text();
  const body = text.split('$$SOE')[1]?.split('$$EOE')[0];
  if (!body) throw new Error(`${id}: ${text.slice(0, 600)}`);
  return body.trim().split('\n').map((l) => { const c = l.split(',').map(Number); return { t: c[0] - J2000, r: c.slice(2, 5), v: c.slice(5, 8) }; });
}

const out = {};
for (const [name, id, centre, period] of MOONS) {
  // A short dense stretch pins the period down before the long baseline is unwrapped.
  const dense = await vectors(id, centre, '2000-01-02', '2001-12-30', '1457m').catch(() => null)
    ?? await vectors(id, centre, '2000-01-02', '2001-12-30', '1d');
  const long = await vectors(id, centre, '2002-01-05', '2049-12-20', '20d');
  const all = [...dense, ...long];

  const n3 = unit(all.reduce((s, p) => { const h = unit(cross(p.r, p.v)); return s.map((x, k) => x + h[k]); }, [0, 0, 0]));
  const inc = Math.acos(n3[2]);
  const node = Math.atan2(n3[0], -n3[1]);
  const X = [Math.cos(node), Math.sin(node), 0], Y = cross(n3, X);
  const angle = (p) => Math.atan2(dot(p.r, Y), dot(p.r, X));

  let n = TAU / period, u0 = angle(all[0]) - n * all[0].t;
  for (const span of [30, 120, 500, 2000, 6000, 20000]) {
    const pts = all.filter((p) => p.t < span);
    let st = 0, sy = 0, stt = 0, sty = 0; const N = pts.length;
    for (const p of pts) { const y = wrap(angle(p) - u0 - n * p.t); st += p.t; sy += y; stt += p.t * p.t; sty += p.t * y; }
    const slope = (N * sty - st * sy) / (N * stt - st * st);
    n += slope; u0 += (sy - slope * st) / N;
  }
  // Mimas and Tethys librate about their 4:2 resonance over ~70 years; fit that sinusoid too.
  let lib = null;
  if (name === 'mimas' || name === 'tethys') {
    let best = Infinity;
    for (let years = 64; years <= 78; years += 0.25) {
      const f = TAU / (years * 365.25);
      const row = (t) => [1, t / 1e4, Math.sin(f * t), Math.cos(f * t)];
      // Residuals about the local rate are unwrapped sequentially: the swing is slow but large.
      let prev = 0; const ys = all.map((p) => { const y = wrap(angle(p) - u0 - n * p.t); prev += wrap(y - prev); return prev; });
      const M = Array.from({ length: 4 }, () => Array(5).fill(0));
      all.forEach((p, k) => { const g = row(p.t); for (let i = 0; i < 4; i++) { for (let j = 0; j < 4; j++) M[i][j] += g[i] * g[j]; M[i][4] += g[i] * ys[k]; } });
      for (let i = 0; i < 4; i++) { const d = M[i][i]; for (let j = i; j < 5; j++) M[i][j] /= d; for (let r = 0; r < 4; r++) if (r !== i) { const q = M[r][i]; for (let j = i; j < 5; j++) M[r][j] -= q * M[i][j]; } }
      const c = M.map((r) => r[4]);
      const err = all.reduce((s, p, k) => { const g = row(p.t); return s + (ys[k] - g.reduce((a, b, i) => a + b * c[i], 0)) ** 2; }, 0);
      if (err < best) { best = err; lib = { amp: Math.hypot(c[2], c[3]), freq: f, phase: Math.atan2(c[3], c[2]), du: c[0], dn: c[1] / 1e4 }; }
    }
    u0 += lib.du; n += lib.dn;
  }
  const libration = (t) => (lib ? lib.amp * Math.sin(lib.freq * t + lib.phase) : 0);

  // Equation of centre: residual = 2e sin(L - w). Fast-precessing apsides average out to e = 0.
  let ss = 0, cc = 0;
  for (const p of all) { const L = u0 + n * p.t + libration(p.t), y = wrap(angle(p) - L); ss += y * Math.sin(L); cc += y * Math.cos(L); }
  const A = ss / all.length, B = cc / all.length;
  let e = Math.hypot(A, B), w = Math.atan2(-B, A);
  if (e < 0.002) { e = 0; w = 0; }
  const a = all.reduce((s, p) => s + Math.hypot(...p.r), 0) / all.length / (1 + e * e / 2);

  const M0 = u0 - w;
  let sum = 0, worst = 0;
  for (const p of all) {
    const M = M0 + n * p.t + libration(p.t); let E = M; for (let k = 0; k < 6; k++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    const x = a * (Math.cos(E) - e), y = a * Math.sqrt(1 - e * e) * Math.sin(E);
    const cw = Math.cos(w), sw = Math.sin(w), xi = x * cw - y * sw, yi = x * sw + y * cw;
    const pos = X.map((c, k) => c * xi + Y[k] * yi);
    const err = Math.acos(Math.min(1, dot(unit(pos), unit(p.r)))) * R2D; sum += err * err; worst = Math.max(worst, err);
  }
  out[name] = { a: a / AU_KM, e: +e.toFixed(5), i: +(inc * R2D).toFixed(4), node: +(((node * R2D) % 360 + 360) % 360).toFixed(4), peri: +((w * R2D + 360) % 360).toFixed(3), M0: +(((M0 * R2D) % 360 + 360) % 360).toFixed(4), n: +(n * R2D).toFixed(9) };
  if (lib) out[name].lib = [+(lib.amp * R2D).toFixed(3), +(lib.freq * R2D).toFixed(9), +(lib.phase * R2D).toFixed(3)];
  console.log(name.padEnd(10), `P=${(TAU / n).toFixed(6)}d a=${a.toFixed(0)}km e=${e.toFixed(4)} i=${(inc * R2D).toFixed(2)}  rms ${Math.sqrt(sum / all.length).toFixed(2)}deg  worst ${worst.toFixed(2)}deg`);
}
writeFileSync(path.resolve(import.meta.dirname, '../src/data/moon-orbits.json'), JSON.stringify(out, null, 1).replace(/\n {2,}/g, ' ').replace(/\n (?=})/g, ' ') + '\n');
