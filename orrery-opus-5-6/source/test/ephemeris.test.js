// Checks the ephemeris against reference values from JPL Horizons (test/horizons.json).
// Regenerate the references with: node scripts/fetch-references.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { BODIES, BY_ID } from '../src/data/bodies.js';
import { AU_KM, D2R, eclipticToScene } from '../src/sim/constants.js';
import { createOrbit, moonPosition, orientation, pointOnOrbit, solveKepler, updateOrbit } from '../src/sim/ephemeris.js';

const refs = JSON.parse(readFileSync(new URL('./horizons.json', import.meta.url)));
const angle = (a, b) => Math.acos(Math.min(1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / Math.hypot(...a) / Math.hypot(...b))) / D2R;
const position = (id, d) => { const out = [0, 0, 0]; updateOrbit(BY_ID.get(id), d, createOrbit(), out); return out; };

test('Kepler solver converges for every eccentricity in use', () => {
  for (const e of [0, 0.0167, 0.25, 0.68, 0.97]) {
    for (let M = -3.14; M <= 3.14; M += 0.01) {
      const E = solveKepler(M, e);
      assert.ok(Math.abs(E - e * Math.sin(E) - M) < 1e-10, `e=${e} M=${M}`);
    }
  }
});

// Tolerances in degrees as seen from the parent body.
const LIMIT = { planet: 0.25, dwarf: 0.6, comet: 3.5, moon: 7.5 };
// Jupiter pulls Ceres off any fixed ellipse by a few degrees over decades.
const LOOSE = { ceres: 4, moon: 0.1 };
for (const [id, rows] of Object.entries(refs)) {
  const body = BY_ID.get(id);
  test(`${body.name} matches JPL Horizons`, () => {
    for (const [jd, x, y, z] of rows) {
      const want = eclipticToScene(x, y, z), got = position(id, jd - 2451545);
      const err = angle(want, got), range = Math.abs(Math.hypot(...got) / Math.hypot(...want) - 1);
      const limit = LOOSE[id] ?? LIMIT[body.kind];
      assert.ok(err < limit, `JD ${jd}: ${err.toFixed(3)} deg off`);
      assert.ok(range < (body.kind === 'comet' ? 0.05 : 0.03), `JD ${jd}: distance off by ${(range * 100).toFixed(2)}%`);
    }
  });
}

test('drawn orbits pass through the bodies on them', () => {
  for (const b of BODIES.filter((b) => b.elements && b.id !== 'earth')) {
    const o = createOrbit(), p = [0, 0, 0], q = [0, 0, 0];
    updateOrbit(b, 9000, o, p); pointOnOrbit(o, o.E, q);
    assert.ok(Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 1e-9, b.name);
  }
});

test('the 2 August 2027 eclipse shadow falls on Egypt', () => {
  // Greatest eclipse 10:07 UT near 25.5 N, 33.2 E (NASA eclipse catalogue).
  const d = (Date.UTC(2027, 7, 2, 10, 7) - Date.UTC(2000, 0, 1, 12)) / 864e5;
  const earth = position('earth', d), moon = moonPosition(d, [0, 0, 0]);
  const L = earth.map((c) => -c / Math.hypot(...earth)), R = 6371 / AU_KM;
  // Follow the shadow axis from the Moon, away from the Sun, down to the surface.
  const b = moon.reduce((s, c, k) => s - c * L[k], 0);
  const s = -b - Math.sqrt(b * b - (moon.reduce((t, c) => t + c * c, 0) - R * R));
  const hit = moon.map((c, k) => (c - L[k] * s) / R);
  const ax = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  orientation(BY_ID.get('earth'), d, moon, null, ax);
  const [x, y, z] = ax.map((a) => a[0] * hit[0] + a[1] * hit[1] + a[2] * hit[2]);
  const lat = Math.asin(y) / D2R, lon = Math.atan2(-z, x) / D2R;
  assert.ok(Math.abs(lat - 25.5) < 3 && Math.abs(lon - 33.2) < 3, `landed at ${lat.toFixed(1)} N, ${lon.toFixed(1)} E`);
});
