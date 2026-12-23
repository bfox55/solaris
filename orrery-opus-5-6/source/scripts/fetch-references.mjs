// Saves reference positions from JPL Horizons for the test suite.
import { writeFileSync } from 'node:fs';
import path from 'node:path';

const T = { mercury: [199, 10], venus: [299, 10], earth: [399, 10], mars: [499, 10], jupiter: [599, 10], saturn: [699, 10], uranus: [799, 10], neptune: [899, 10], pluto: [999, 10],
  ceres: ['1;', 10], eris: ['136199;', 10], haumea: ['136108;', 10], makemake: ['136472;', 10], halley: ['DES=1P;CAP;NOFRAG', 10],
  moon: [301, 399], phobos: [401, 499], io: [501, 599], europa: [502, 599], ganymede: [503, 599], callisto: [504, 599], mimas: [601, 699], titan: [606, 699], iapetus: [608, 699], titania: [703, 799], triton: [801, 899], charon: [901, 999] };
const EPOCHS = [2446471.0, 2451545.0, 2457000.25, 2461397.5, 2466000.75];
const EXTRA = { halley: [2446500, 2474034, 2474080] }; // around both perihelion passages
const out = {};
for (const [id, [cmd, centre]] of Object.entries(T)) {
  const q = new URLSearchParams({ format: 'text', COMMAND: `'${cmd}'`, OBJ_DATA: "'NO'", EPHEM_TYPE: "'VECTORS'", CENTER: `'500@${centre}'`, TLIST: `'${[...EPOCHS, ...(EXTRA[id] ?? [])].join(' ')}'`, REF_PLANE: "'ECLIPTIC'", OUT_UNITS: "'AU-D'", VEC_TABLE: "'1'", CSV_FORMAT: "'YES'" });
  const text = await (await fetch(`https://ssd.jpl.nasa.gov/api/horizons.api?${q}`)).text();
  const body = text.split('$$SOE')[1]?.split('$$EOE')[0];
  if (!body) { console.error(id, text.slice(-500)); continue; }
  out[id] = body.trim().split('\n').map((l) => { const c = l.split(','); return [Number(c[0]), ...c.slice(2, 5).map(Number)]; });
}
writeFileSync(path.resolve(import.meta.dirname, '../test/horizons.json'), '{\n' + Object.entries(out).map(([k, v]) => `"${k}": ${JSON.stringify(v)}`).join(',\n') + '\n}\n');
console.log(Object.keys(out).length, 'bodies');
