// Positions and orientations of solar-system bodies. No rendering code in here.
//
// Planets    JPL approximate Keplerian elements with secular rates (Standish).
// The Moon   Truncated ELP-2000/82 series (Meeus, Astronomical Algorithms ch. 47).
// Moons      Fixed ellipses fitted to JPL Horizons, 2000-2050 (scripts/build-moons.mjs).
// Spin       IAU WGCCRE pole and prime-meridian angles.
//
// Time is days since J2000 (JD 2451545.0). Vectors are in AU, scene axes.
import { AU_KM, D2R, TAU, eclipticToScene, equatorialToScene } from './constants.js';

const GAUSS = 0.01720209895; // sqrt(GM_sun), AU^1.5 / day
const EARTH_MOON_GM = 403503.2355 * (86400 ** 2) / AU_KM ** 3; // AU^3 / day^2
const EARTH_FRACTION = 1 / 82.30057; // Moon mass / (Earth + Moon)

export function solveKepler(M, e) {
  M -= TAU * Math.round(M / TAU);
  let E = M + 0.85 * e * Math.sign(Math.sin(M) || 1);
  for (let k = 0; k < 12; k++) {
    const d = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    E -= d;
    if (Math.abs(d) < 1e-12) break;
  }
  return E;
}

/** Perifocal basis vectors in scene axes. Angles in radians. */
function basis(i, node, peri, P, Q) {
  const cO = Math.cos(node), sO = Math.sin(node), cw = Math.cos(peri), sw = Math.sin(peri), ci = Math.cos(i), si = Math.sin(i);
  const [px, py, pz] = eclipticToScene(cO * cw - sO * sw * ci, sO * cw + cO * sw * ci, sw * si);
  const [qx, qy, qz] = eclipticToScene(-cO * sw - sO * cw * ci, -sO * sw + cO * cw * ci, cw * si);
  P[0] = px; P[1] = py; P[2] = pz;
  Q[0] = qx; Q[1] = qy; Q[2] = qz;
}

/** An osculating ellipse plus the body's current place on it. */
export function createOrbit() {
  return { a: 1, e: 0, E: 0, n: 0, P: [1, 0, 0], Q: [0, 0, -1] };
}

/** Position on the ellipse at eccentric anomaly E, relative to the focus. */
export function pointOnOrbit(o, E, out) {
  const x = o.a * (Math.cos(E) - o.e);
  const y = o.a * Math.sqrt(1 - o.e * o.e) * Math.sin(E);
  out[0] = o.P[0] * x + o.Q[0] * y;
  out[1] = o.P[1] * x + o.Q[1] * y;
  out[2] = o.P[2] * x + o.Q[2] * y;
  return out;
}

// The secular rates are fits; past a few millennia they stop meaning anything, so hold them there.
const SECULAR_LIMIT = 30;

function planetOrbit(el, d, o) {
  const T = d / 36525;
  const S = Math.max(-SECULAR_LIMIT, Math.min(SECULAR_LIMIT, T));
  o.a = el.a[0] + el.a[1] * S;
  o.e = el.e[0] + el.e[1] * S;
  const varpi = el.peri[0] + el.peri[1] * S;
  const node = el.node[0] + el.node[1] * S;
  basis((el.i[0] + el.i[1] * S) * D2R, node * D2R, (varpi - node) * D2R, o.P, o.Q);
  const L = (el.L[0] + (el.L[1] * T) % 360) * D2R;
  o.n = (el.L[1] / 36525) * D2R;
  o.E = solveKepler(L - varpi * D2R, o.e);
}

/** Fixed two-body elements: { a, e, i, node, peri, M0, n } in AU, degrees and degrees per day. */
function fixedOrbit(el, d, o) {
  o.a = el.a; o.e = el.e;
  basis(el.i * D2R, el.node * D2R, el.peri * D2R, o.P, o.Q);
  o.n = el.n * D2R;
  let M = (el.M0 + (el.n * d) % 360) * D2R;
  if (el.lib) M += el.lib[0] * D2R * Math.sin((el.lib[1] * d + el.lib[2]) * D2R);
  o.E = solveKepler(M, o.e);
}

// Columns: D, M, M', F, longitude (1e-6 deg), distance (1e-3 km)
const MOON_LR = [
  [0, 0, 1, 0, 6288774, -20905355], [2, 0, -1, 0, 1274027, -3699111], [2, 0, 0, 0, 658314, -2955968],
  [0, 0, 2, 0, 213618, -569925], [0, 1, 0, 0, -185116, 48888], [0, 0, 0, 2, -114332, -3149],
  [2, 0, -2, 0, 58793, 246158], [2, -1, -1, 0, 57066, -152138], [2, 0, 1, 0, 53322, -170733],
  [2, -1, 0, 0, 45758, -204586], [0, 1, -1, 0, -40923, -129620], [1, 0, 0, 0, -34720, 108743],
  [0, 1, 1, 0, -30383, 104755], [2, 0, 0, -2, 15327, 10321], [0, 0, 1, 2, -12528, 0],
  [0, 0, 1, -2, 10980, 79661], [4, 0, -1, 0, 10675, -34782], [0, 0, 3, 0, 10034, -23210],
  [4, 0, -2, 0, 8548, -21636], [2, 1, -1, 0, -7888, 24208], [2, 1, 0, 0, -6766, 30824],
  [1, 0, -1, 0, -5163, -8379], [1, 1, 0, 0, 4987, -16675], [2, -1, 1, 0, 4036, -12831],
  [2, 0, 2, 0, 3994, -10445], [4, 0, 0, 0, 3861, -11650], [2, 0, -3, 0, 3665, 14403], [0, 1, -2, 0, -2689, -7003],
];
// Columns: D, M, M', F, latitude (1e-6 deg)
const MOON_B = [
  [0, 0, 0, 1, 5128122], [0, 0, 1, 1, 280602], [0, 0, 1, -1, 277693], [2, 0, 0, -1, 173237],
  [2, 0, -1, 1, 55413], [2, 0, -1, -1, 46271], [2, 0, 0, 1, 32573], [0, 0, 2, 1, 17198],
  [2, 0, 1, -1, 9266], [0, 0, 2, -1, 8822], [2, -1, 0, -1, 8216], [2, 0, -2, -1, 4324],
  [2, 0, 1, 1, 4200], [2, 1, 0, -1, -3359], [2, -1, -1, 1, 2463], [2, -1, 0, 1, 2211],
  [2, -1, -1, -1, 2065], [0, 1, -1, -1, -1870], [4, 0, -1, -1, 1828], [0, 1, 0, 1, -1794], [0, 0, 0, 3, -1749],
];

/** Geocentric Moon in AU. */
export function moonPosition(d, out) {
  const T = d / 36525;
  const L = 218.3164477 + (481267.88123421 * T) % 360;
  const D = (297.8501921 + (445267.1114034 * T) % 360) * D2R;
  const M = (357.5291092 + (35999.0502909 * T) % 360) * D2R;
  const Mp = (134.9633964 + (477198.8675055 * T) % 360) * D2R;
  const F = (93.272095 + (483202.0175233 * T) % 360) * D2R;
  let l = 0, b = 0, r = 0;
  for (const t of MOON_LR) {
    const a = t[0] * D + t[1] * M + t[2] * Mp + t[3] * F;
    l += t[4] * Math.sin(a);
    r += t[5] * Math.cos(a);
  }
  for (const t of MOON_B) b += t[4] * Math.sin(t[0] * D + t[1] * M + t[2] * Mp + t[3] * F);
  // The series is referred to the equinox of date; take out precession to land in J2000.
  const lon = (L + l * 1e-6 - 1.396971 * Math.max(-SECULAR_LIMIT, Math.min(SECULAR_LIMIT, T))) * D2R;
  const lat = b * 1e-6 * D2R;
  const dist = (385000.56 + r * 1e-3) / AU_KM;
  const c = Math.cos(lat) * dist;
  out[0] = c * Math.cos(lon);
  out[1] = Math.sin(lat) * dist;
  out[2] = -c * Math.sin(lon);
  return out;
}

const m0 = [0, 0, 0], m1 = [0, 0, 0];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** The Moon's osculating ellipse, so its drawn orbit always passes exactly through it. */
function moonOrbit(d, o) {
  const h = 0.02;
  moonPosition(d - h, m0); moonPosition(d + h, m1);
  const v = [(m1[0] - m0[0]) / (2 * h), (m1[1] - m0[1]) / (2 * h), (m1[2] - m0[2]) / (2 * h)];
  const r = moonPosition(d, m0);
  const mu = EARTH_MOON_GM, rm = Math.hypot(...r), v2 = dot(v, v), rv = dot(r, v);
  const ev = [0, 1, 2].map((k) => ((v2 - mu / rm) * r[k] - rv * v[k]) / mu);
  const e = Math.hypot(...ev);
  const W = cross(r, v), wm = Math.hypot(...W);
  o.a = 1 / (2 / rm - v2 / mu);
  o.e = e;
  for (let k = 0; k < 3; k++) o.P[k] = ev[k] / e;
  const q = cross(W, o.P);
  for (let k = 0; k < 3; k++) o.Q[k] = q[k] / wm;
  o.n = Math.sqrt(mu / o.a ** 3);
  o.E = Math.atan2(dot(r, o.Q) / (o.a * Math.sqrt(1 - e * e)), dot(r, o.P) / o.a + e);
}

/** Updates `orbit` for `body` at day `d` and writes the parent-relative position to `out`. */
export function updateOrbit(body, d, orbit, out) {
  const el = body.elements;
  if (!el) { out[0] = out[1] = out[2] = 0; return; }
  if (el.series === 'moon') moonOrbit(d, orbit);
  else if (Array.isArray(el.L)) planetOrbit(el, d, orbit);
  else fixedOrbit(el, d, orbit);
  pointOnOrbit(orbit, orbit.E, out);
  if (body.id === 'earth') {
    // The elements describe the Earth-Moon barycentre; step from there to Earth's centre.
    moonPosition(d, m0);
    for (let k = 0; k < 3; k++) out[k] -= m0[k] * EARTH_FRACTION;
  }
}

/** Speed relative to the parent in km/s, from the vis-viva equation. */
export function orbitalSpeed(orbit, r) {
  const mu = orbit.n ** 2 * orbit.a ** 3;
  return Math.sqrt(Math.max(0, mu * (2 / r - 1 / orbit.a))) * AU_KM / 86400;
}

/**
 * Body-fixed axes in scene coordinates: X through longitude 0, Y through the north pole.
 * Writes three column vectors to `out` as [X, Y, Z].
 */
export function orientation(body, d, relative, orbit, out) {
  const s = body.spin;
  if (s === 'locked') {
    // Synchronous moons keep longitude 0 pointed at their planet.
    const n = cross(orbit.P, orbit.Q);
    const r = Math.hypot(...relative);
    const x = relative.map((c) => -c / r);
    const h = dot(x, n);
    for (let k = 0; k < 3; k++) x[k] -= n[k] * h;
    const xm = Math.hypot(...x);
    for (let k = 0; k < 3; k++) { out[0][k] = x[k] / xm; out[1][k] = n[k]; }
    const z = cross(out[0], out[1]);
    for (let k = 0; k < 3; k++) out[2][k] = z[k];
    return;
  }
  let [ra, dec, W0, rate] = s;
  let W = W0 + (rate * d) % 360;
  if (body.id === 'moon') {
    const E1 = (125.045 - (0.0529921 * d) % 360) * D2R;
    ra -= 3.8787 * Math.sin(E1); dec += 1.5419 * Math.cos(E1); W += 3.561 * Math.sin(E1);
  }
  ra *= D2R; dec *= D2R; W *= D2R;
  // Node of the body equator on the ICRF equator, and the direction 90 degrees along it.
  const N = [-Math.sin(ra), Math.cos(ra), 0];
  const pole = [Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)];
  const M = cross(pole, N);
  const c = Math.cos(W), sn = Math.sin(W);
  const X = equatorialToScene(N[0] * c + M[0] * sn, N[1] * c + M[1] * sn, N[2] * c + M[2] * sn);
  const Y = equatorialToScene(...pole);
  const Z = cross(X, Y);
  for (let k = 0; k < 3; k++) { out[0][k] = X[k]; out[1][k] = Y[k]; out[2][k] = Z[k]; }
}

export const heliocentricMeanMotion = (a) => GAUSS / Math.pow(a, 1.5);
