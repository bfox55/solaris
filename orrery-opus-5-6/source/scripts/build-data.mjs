// Converts raw catalogues into compact binaries the browser can upload straight to the GPU.
// Usage: node scripts/build-data.mjs <raw-dir>
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const RAW = path.resolve(process.argv[2] ?? '');
const OUT = path.resolve(import.meta.dirname, '../public/data');
mkdirSync(OUT, { recursive: true });

const D2R = Math.PI / 180;
const OBLIQUITY = 23.43928 * D2R;
const ce = Math.cos(OBLIQUITY), se = Math.sin(OBLIQUITY);
/** Equatorial J2000 to scene axes: ecliptic plane is XZ, ecliptic north is +Y. */
const toScene = (x, y, z) => [x, -y * se + z * ce, -(y * ce + z * se)];
const direction = (ra, dec) => toScene(Math.cos(dec * D2R) * Math.cos(ra * D2R), Math.cos(dec * D2R) * Math.sin(ra * D2R), Math.sin(dec * D2R));

const save = (name, data) => {
  const buf = typeof data === 'string' ? data : Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  writeFileSync(path.join(OUT, name), buf);
  console.log(name.padEnd(22), (buf.length / 1024).toFixed(0) + ' KB');
};

function parseCSV(line) {
  const out = []; let cur = '', q = false;
  for (const ch of line) {
    if (ch === '"') q = !q; else if (ch === ',' && !q) { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur);
  return out;
}

// ── Stars ───────────────────────────────────────────────────────────────────
{
  const lines = readFileSync(path.join(RAW, 'hyg/hyg.csv'), 'utf8').split('\n');
  const col = Object.fromEntries(parseCSV(lines[0]).map((n, i) => [n, i]));
  const stars = [];
  for (let k = 1; k < lines.length; k++) {
    if (!lines[k]) continue;
    const f = parseCSV(lines[k]);
    if (f[col.id] === '0') continue; // the Sun
    const num = (n) => Number(f[col[n]]);
    let dist = num('dist');
    const mag = num('mag');
    if (!(mag < 7.6 || dist < 25)) continue;
    let p = [num('x'), num('y'), num('z')], v = [num('vx'), num('vy'), num('vz')], abs = num('absmag');
    if (dist >= 90000) {
      // Parallax unknown: park the star at a plausible distance so it still shows in the sky.
      const s = 900 / dist; p = p.map((c) => c * s); v = [0, 0, 0];
      abs = mag - 5 * Math.log10(90); dist = 900;
    }
    const ci = f[col.ci] === '' ? 0.6 : num('ci');
    stars.push({ ra: num('ra') * 15, dec: num('dec'), mag, dist, abs, ci, p: toScene(...p), v: toScene(...v), name: f[col.proper] });
  }
  stars.sort((a, b) => a.mag - b.mag);
  const buf = new Float32Array(stars.length * 8);
  stars.forEach((s, i) => buf.set([...s.p, ...s.v, s.abs, s.ci], i * 8));
  save('stars.bin', buf);

  // Constellation figures, snapped onto catalogue stars so they deform with parallax and proper motion.
  const bright = stars.map((s, i) => ({ d: direction(s.ra, s.dec), i, mag: s.mag })).filter((s) => s.mag < 6.6);
  const nearest = (ra, dec) => {
    const d = direction(ra, dec); let best = -1, score = -1;
    for (const s of bright) {
      const dot = d[0] * s.d[0] + d[1] * s.d[1] + d[2] * s.d[2];
      const val = dot - s.mag * 2e-8;
      if (val > score) { score = val; best = s.i; }
    }
    return best;
  };
  const segs = [];
  const figure = {};
  for (const f of JSON.parse(readFileSync(path.join(RAW, 'constellations/lines.json'), 'utf8')).features) {
    const used = (figure[f.id] ??= new Set());
    for (const line of f.geometry.coordinates) {
      const ids = line.map(([ra, dec]) => nearest(ra, dec));
      ids.forEach((id) => used.add(id));
      for (let i = 1; i < ids.length; i++) if (ids[i] !== ids[i - 1]) segs.push(ids[i - 1], ids[i]);
    }
  }
  save('constellations.bin', new Uint32Array(segs));
  const labels = [];
  for (const f of JSON.parse(readFileSync(path.join(RAW, 'constellation-names/names.json'), 'utf8')).features) {
    const ids = figure[f.id]; if (!ids?.size) continue;
    const c = [0, 0, 0];
    for (const i of ids) { const d = direction(stars[i].ra, stars[i].dec); for (let k = 0; k < 3; k++) c[k] += d[k]; }
    const m = Math.hypot(...c);
    labels.push({ name: f.properties.name, rank: Number(f.properties.rank), dir: c.map((x) => +(x / m).toFixed(4)) });
  }
  const seen = new Set();
  const named = stars.map((s, i) => ({ i, name: s.name, mag: +s.mag.toFixed(2), ly: +(s.dist * 3.26156).toFixed(1) }))
    .filter((s) => s.name && !seen.has(s.name) && seen.add(s.name) && (s.mag < 2.3 || s.ly < 13 || ['Polaris', 'Mizar', 'Alcyone', 'TRAPPIST-1'].includes(s.name)));
  save('sky.json', JSON.stringify({ named, constellations: labels }));
  console.log(`  ${stars.length} stars, ${segs.length / 2} figure segments, ${named.length} named`);
}

// ── Galaxies ────────────────────────────────────────────────────────────────
{
  const H0 = 70, MPC_TO_MLY = 3.26156;
  const rows = [];
  for (const line of readFileSync(path.join(RAW, 'tmrs/2mrs.tsv'), 'utf8').split('\n')) {
    if (line.startsWith('#')) continue;
    const [ra, dec, k, type, cz] = line.split('\t').map((s) => s.trim());
    if (!/^\d/.test(ra) || !cz) continue;
    const d = direction(+ra, +dec);
    // Remove the Sun's motion with respect to the Local Group (Karachentsev & Makarov 1996).
    const apex = direction(334.9, 54.3).map((x) => x * 316);
    const v = +cz + d[0] * apex[0] + d[1] * apex[1] + d[2] * apex[2];
    if (v < 350) continue;
    const mpc = v / H0;
    if (mpc > 330) continue;
    const absK = +k - 5 * Math.log10(mpc * 1e5);
    const t = parseInt(type, 10); // de Vaucouleurs class where known: negative = elliptical, 1..9 = spiral
    const late = Number.isFinite(t) && t < 20 ? Math.min(1, Math.max(0, (t + 3) / 8)) : 0.45;
    rows.push([...d.map((x) => x * mpc * MPC_TO_MLY), absK, late]);
  }
  const buf = new Float32Array(rows.length * 5);
  rows.forEach((r, i) => buf.set(r, i * 5));
  save('galaxies.bin', buf);
  console.log(`  ${rows.length} galaxies`);
}

// ── Small bodies ────────────────────────────────────────────────────────────
{
  const J2000 = 2451545;
  const out = []; const counts = {};
  const add = (name, group, max) => {
    const { fields, data } = JSON.parse(readFileSync(path.join(RAW, `sbdb-${name}`, `${name}.json`), 'utf8'));
    const ix = Object.fromEntries(fields.map((f, i) => [f, i]));
    let n = 0;
    for (const r of data) {
      if (r[ix.H] === null || n >= max) continue;
      const [a, e, i, om, w, ma, epoch, H] = ['a', 'e', 'i', 'om', 'w', 'ma', 'epoch', 'H'].map((k) => Number(r[ix[k]]));
      if (![a, e, i, om, w, ma].every(Number.isFinite) || a > 400 || e >= 0.97) continue;
      const nMotion = 0.01720209895 / Math.pow(a, 1.5);
      const M0 = ma * D2R + nMotion * (J2000 - epoch);
      const [cO, sO, cw, sw, ci, si] = [Math.cos(om * D2R), Math.sin(om * D2R), Math.cos(w * D2R), Math.sin(w * D2R), Math.cos(i * D2R), Math.sin(i * D2R)];
      const P = [cO * cw - sO * sw * ci, sO * cw + cO * sw * ci, sw * si];
      const Q = [-cO * sw - sO * cw * ci, -sO * sw + cO * cw * ci, cw * si];
      const tau = 2 * Math.PI;
      out.push(a, e, ((M0 % tau) + tau) % tau, nMotion, P[0], P[2], -P[1], Q[0], Q[2], -Q[1], H, group);
      n++;
    }
    counts[name] = n;
  };
  add('belt', 0, 16000); add('trojans', 1, 3500); add('tno', 2, 3500); add('neo', 3, 800);
  save('small-bodies.bin', new Float32Array(out));
  console.log(' ', counts);
}
