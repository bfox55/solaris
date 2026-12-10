/* ============================================================
   ORRERY — solar system simulation
   Three.js via CDN import map. Real Keplerian motion:
   elliptical orbits (J2000 elements: a, e, i, Ω, ω), true
   orbital periods, Kepler's 2nd law via eccentric-anomaly solve.
   Distances compressed for viewability (see HUD footnote).
   ============================================================ */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';

/* ---------------- tiny utils ---------------- */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function makeNoise(rand) {
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const t = p[i]; p[i] = p[j]; p[j] = t;
  }
  const perm = new Uint8Array(512);
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  const lerp = (a, b, t) => a + (b - a) * t;
  const grad = (h, x, y) => {
    switch (h & 3) {
      case 0: return x + y; case 1: return -x + y;
      case 2: return x - y; default: return -x - y;
    }
  };
  return (x, y) => {
    const X = Math.floor(x) & 255, Y = Math.floor(y) & 255;
    x -= Math.floor(x); y -= Math.floor(y);
    const u = fade(x), v = fade(y);
    const aa = perm[perm[X] + Y], ab = perm[perm[X] + Y + 1];
    const ba = perm[perm[X + 1] + Y], bb = perm[perm[X + 1] + Y + 1];
    const x1 = lerp(grad(aa, x, y), grad(ba, x - 1, y), u);
    const x2 = lerp(grad(ab, x, y - 1), grad(bb, x - 1, y - 1), u);
    return lerp(x1, x2, v);
  };
}
function fbm(noise, x, y, oct = 4) {
  let a = 0, amp = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { a += amp * noise(x * f, y * f); amp *= 0.5; f *= 2; }
  return a;
}
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const deg = Math.PI / 180;

/* ---------------- orbital elements (J2000, approx) ----------------
   a: semi-major axis AU · e: ecc · i: incl · om: long.asc.node
   w: arg.perihelion · M0: mean anomaly at epoch · period: days      */
const BODIES = [
  { key: 'mercury', name: 'Mercury', type: 'Terrestrial planet',
    a: 0.387, e: 0.206, i: 7.00, om: 48.3, w: 29.1, M0: 174, period: 87.97,
    rotDays: 58.6, tilt: 0.03, radius: 1.5, color: 0x9c8e82, tex: 'rocky',
    real: { diameter: '4,879 km', day: '58.6 Earth days', year: '88 Earth days', moons: '0', au: '0.39 AU' },
    fact: 'Smallest planet, extreme temperature swings: 430 °C days to −180 °C nights. Its orbit is the most eccentric of the eight.' },
  { key: 'venus', name: 'Venus', type: 'Terrestrial planet',
    a: 0.723, e: 0.007, i: 3.39, om: 76.7, w: 54.9, M0: 50, period: 224.7,
    rotDays: -243, tilt: 177.4, radius: 2.3, color: 0xe8cda2, tex: 'venus',
    real: { diameter: '12,104 km', day: '243 d (retrograde)', year: '225 Earth days', moons: '0', au: '0.72 AU' },
    fact: 'Runs backwards and almost perfectly circular — the flattest orbit of any planet. A day there outlasts its year.' },
  { key: 'earth', name: 'Earth', type: 'Terrestrial planet',
    a: 1.000, e: 0.017, i: 0.00, om: -11.26, w: 114.2, M0: 357, period: 365.256,
    rotDays: 0.997, tilt: 23.44, radius: 2.45, color: 0x5b8fd6, tex: 'earth', moon: true,
    real: { diameter: '12,742 km', day: '23.9 hours', year: '365.25 days', moons: '1', au: '1.00 AU' },
    fact: 'The only body known to harbor life — and the pale blue dot that Carl Sagan meant. Its axial tilt gives us seasons.' },
  { key: 'mars', name: 'Mars', type: 'Terrestrial planet',
    a: 1.524, e: 0.093, i: 1.85, om: 49.6, w: 286.5, M0: 19, period: 686.98,
    rotDays: 1.026, tilt: 25.19, radius: 1.9, color: 0xc1553b, tex: 'mars',
    real: { diameter: '6,779 km', day: '24.6 hours', year: '687 Earth days', moons: '2', au: '1.52 AU' },
    fact: 'Home to Olympus Mons, the tallest volcano in the solar system — ~22 km high, nearly three Everests.' },
  { key: 'jupiter', name: 'Jupiter', type: 'Gas giant',
    a: 5.203, e: 0.048, i: 1.30, om: 100.5, w: 273.9, M0: 20, period: 4332.6,
    rotDays: 0.414, tilt: 3.13, radius: 6.4, color: 0xd8b48a, tex: 'jupiter',
    real: { diameter: '139,820 km', day: '9.9 hours', year: '11.9 Earth years', moons: '95+', au: '5.20 AU' },
    fact: 'More massive than all other planets combined. The Great Red Spot is a storm that has raged for centuries.' },
  { key: 'saturn', name: 'Saturn', type: 'Gas giant',
    a: 9.537, e: 0.054, i: 2.49, om: 113.7, w: 339.4, M0: 317, period: 10759,
    rotDays: 0.444, tilt: 26.73, radius: 5.5, color: 0xe3d3a3, tex: 'saturn', rings: true,
    real: { diameter: '116,460 km', day: '10.7 hours', year: '29.4 Earth years', moons: '146+', au: '9.54 AU' },
    fact: 'Its rings are ~280,000 km across but mostly only ~10 m thick. Saturn would float in a big enough bathtub.' },
  { key: 'uranus', name: 'Uranus', type: 'Ice giant',
    a: 19.19, e: 0.047, i: 0.77, om: 74.0, w: 97.0, M0: 142, period: 30687,
    rotDays: -0.718, tilt: 97.77, radius: 3.6, color: 0x9fd6d9, tex: 'ice',
    real: { diameter: '50,724 km', day: '17.2 h (retrograde)', year: '84 Earth years', moons: '28', au: '19.2 AU' },
    fact: 'Rolls around the Sun on its side — likely the scar of an ancient giant impact. Seasons last 21 years each.' },
  { key: 'neptune', name: 'Neptune', type: 'Ice giant',
    a: 30.07, e: 0.009, i: 1.77, om: 131.8, w: 273.2, M0: 256, period: 60190,
    rotDays: 0.671, tilt: 28.32, radius: 3.5, color: 0x4a6fdc, tex: 'ice',
    real: { diameter: '49,244 km', day: '16.1 hours', year: '164.8 Earth years', moons: '16', au: '30.1 AU' },
    fact: 'Found by mathematics before望远镜 saw it — predicted from Uranus\u2019s wobble in 1846. Winds reach 2,100 km/h.' },
  { key: 'pluto', name: 'Pluto', type: 'Dwarf planet',
    a: 39.48, e: 0.249, i: 17.2, om: 110.3, w: 113.8, M0: 14, period: 90560,
    rotDays: -6.39, tilt: 122.5, radius: 1.1, color: 0xc9b7a4, tex: 'rocky',
    real: { diameter: '2,377 km', day: '6.4 Earth days', year: '248 Earth years', moons: '5', au: '39.5 AU' },
    fact: 'Its orbit crosses inside Neptune\u2019s for 20 years per lap — a 3:2 resonance keeps them from colliding.' },
];
const SUN_INFO = {
  key: 'sun', name: 'Sun', type: 'G-type main-sequence star',
  real: { diameter: '1.39M km', day: '25–35 d (differential)', year: '230M yr (galactic)', moons: '8 planets', au: '0 AU' },
  fact: '99.86% of the solar system\u2019s mass. Fuses ~600M tons of hydrogen per second; its light is ~8 min 20 s from Earth.',
};

/* distance compression: keeps ordering + ellipse shapes, viewable */
const COMPRESS_K = 62, COMPRESS_P = 0.72;
const distFor = (a) => COMPRESS_K * Math.pow(a, COMPRESS_P);

/* ---------------- Kepler solver ---------------- */
function solveKepler(M, e) {
  // Newton-Raphson on E - e sinE = M
  let E = e < 0.8 ? M : Math.PI;
  for (let k = 0; k < 8; k++) {
    const f = E - e * Math.sin(E) - M;
    const fp = 1 - e * Math.cos(E);
    E -= f / fp;
  }
  return E;
}
function orbitalPosition(el, daysSinceEpoch, out) {
  const n = (2 * Math.PI) / el.period;                 // mean motion rad/day
  const M = el.M0 * deg + n * daysSinceEpoch;         // mean anomaly
  const E = solveKepler(M % (2 * Math.PI), el.e);     // eccentric anomaly
  const a = distFor(el.a);
  const r = a * (1 - el.e * Math.cos(E));
  const nu = 2 * Math.atan2(Math.sqrt(1 + el.e) * Math.sin(E / 2),
                            Math.sqrt(1 - el.e) * Math.cos(E / 2));
  const u = el.w * deg + nu;                          // arg. of latitude
  const O = el.om * deg, inc = el.i * deg, ci = Math.cos(inc);
  // ecliptic X,Y,Z (Z up) then map to three (x, y=Z, z=Y)
  const Xe = r * (Math.cos(O) * Math.cos(u) - Math.sin(O) * Math.sin(u) * ci);
  const Ye = r * (Math.sin(O) * Math.cos(u) + Math.cos(O) * Math.sin(u) * ci);
  const Ze = r * (Math.sin(u) * Math.sin(inc));
  out.set(Xe, Ze, Ye);
  return out;
}
/* full orbit path for the line (uses same transform) */
function orbitPathPoints(el, segments = 256) {
  const pts = [];
  const v = new THREE.Vector3();
  for (let s = 0; s <= segments; s++) {
    const E = (s / segments) * 2 * Math.PI;
    const a = distFor(el.a);
    const r = a * (1 - el.e * Math.cos(E));
    const nu = 2 * Math.atan2(Math.sqrt(1 + el.e) * Math.sin(E / 2),
                              Math.sqrt(1 - el.e) * Math.cos(E / 2));
    const u = el.w * deg + nu;
    const O = el.om * deg, inc = el.i * deg;
    const ci = Math.cos(inc);
    const Xe = r * (Math.cos(O) * Math.cos(u) - Math.sin(O) * Math.sin(u) * ci);
    const Ye = r * (Math.sin(O) * Math.cos(u) + Math.cos(O) * Math.sin(u) * ci);
    const Ze = r * (Math.sin(u) * Math.sin(inc));
    pts.push(new THREE.Vector3(Xe, Ze, Ye));
  }
  return pts;
}

/* ---------------- procedural textures ---------------- */
function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function makePlanetTexture(kind, seed) {
  const rand = mulberry32(seed);
  const noise = makeNoise(rand);
  const W = 512, H = 256;
  return canvasTexture(W, H, (ctx) => {
    const img = ctx.createImageData(W, H);
    const d = img.data;
    for (let y = 0; y < H; y++) {
      const lat = (y / H - 0.5) * Math.PI;          // -pi/2..pi/2
      for (let x = 0; x < W; x++) {
        const lon = (x / W) * 2 * Math.PI;
        // wrap-friendly coords: sample on a cylinder
        const cx = Math.cos(lon) * 2.2, cy = Math.sin(lon) * 2.2;
        let r = 128, g = 128, b = 128;
        const band = Math.sin(lat * 9 + fbm(noise, cx + 5, cy + lat * 3, 3) * 2.4);
        if (kind === 'rocky') {
          const n = fbm(noise, cx * 2 + 11, cy * 2 + lat * 4, 5);
          const cr = fbm(noise, cx * 5 + 31, cy * 5, 3);
          const v = 118 + n * 60 + (cr > 0.35 ? -38 : 0);
          r = v; g = v * 0.96; b = v * 0.9;
        } else if (kind === 'venus') {
          const n = fbm(noise, cx * 1.6 + lat * 2.5, cy * 1.6, 4);
          r = 226 + n * 26; g = 196 + n * 24; b = 148 + n * 26;
        } else if (kind === 'earth') {
          const cont = fbm(noise, cx * 1.9 + 3, cy * 1.9 + lat * 2.2, 5);
          const polar = Math.abs(lat) > 1.25 ? 1 : 0;
          if (polar) { r = 235; g = 240; b = 245; }
          else if (cont > 0.06) { // land
            const v = fbm(noise, cx * 6, cy * 6, 3);
            if (cont > 0.3) { r = 150 + v * 30; g = 130 + v * 20; b = 96; }      // mountains
            else { r = 74 + v * 26; g = 122 + v * 30; b = 62 + v * 18; }          // green
          } else { r = 16; g = 52 + cont * 30; b = 118 + cont * 40; }             // ocean
        } else if (kind === 'mars') {
          const n = fbm(noise, cx * 2.4 + 7, cy * 2.4 + lat * 3, 5);
          const polar = Math.abs(lat) > 1.32 ? 1 : 0;
          if (polar) { r = 235; g = 232; b = 228; }
          else { r = 172 + n * 46; g = 84 + n * 30; b = 52 + n * 20; }
        } else if (kind === 'jupiter') {
          const turb = fbm(noise, cx * 2.5, cy * 2.5 + lat * 7, 4) * 0.55;
          const t2 = Math.sin(lat * 11 + turb * 3.2);
          const base = 0.5 + 0.5 * t2;
          r = 150 + base * 88; g = 118 + base * 74; b = 92 + base * 62;
          // great red spot
          const dx = ((x / W) - 0.68), dy = ((y / H) - 0.62);
          const spot = Math.exp(-((dx * dx) / 0.0016 + (dy * dy) / 0.0007));
          r += spot * 120; g -= spot * 30; b -= spot * 40;
        } else if (kind === 'saturn') {
          const turb = fbm(noise, cx * 2, cy * 2 + lat * 6, 3) * 0.4;
          const t2 = Math.sin(lat * 8 + turb * 2.4);
          const base = 0.5 + 0.5 * t2;
          r = 196 + base * 46; g = 176 + base * 42; b = 132 + base * 40;
        } else { // ice giants
          const t2 = Math.sin(lat * 5 + fbm(noise, cx, cy + lat * 3, 3));
          const base = 0.5 + 0.5 * t2;
          if (kind === 'ice') { r = 120 + base * 40; g = 190 + base * 30; b = 205 + base * 30; }
        }
        const i = (y * W + x) * 4;
        d[i] = clamp(r, 0, 255); d[i + 1] = clamp(g, 0, 255);
        d[i + 2] = clamp(b, 0, 255); d[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  });
}
function makeCloudTexture(seed) {
  const rand = mulberry32(seed);
  const noise = makeNoise(rand);
  return canvasTexture(512, 256, (ctx) => {
    const img = ctx.createImageData(512, 256);
    const d = img.data;
    for (let y = 0; y < 256; y++) {
      for (let x = 0; x < 512; x++) {
        const lon = (x / 512) * 2 * Math.PI;
        const lat = (y / 256 - 0.5) * Math.PI;
        const cx = Math.cos(lon) * 3, cy = Math.sin(lon) * 3;
        const n = fbm(noise, cx * 2.4 + lat * 1.5, cy * 2.4, 5);
        const a = clamp((n - 0.12) * 3.2, 0, 1) * 235;
        const i = (y * 512 + x) * 4;
        d[i] = 255; d[i + 1] = 255; d[i + 2] = 255; d[i + 3] = a;
      }
    }
    ctx.putImageData(img, 0, 0);
  });
}
function makeSunTexture(seed) {
  const rand = mulberry32(seed);
  const noise = makeNoise(rand);
  return canvasTexture(512, 256, (ctx) => {
    const img = ctx.createImageData(512, 256);
    const d = img.data;
    for (let y = 0; y < 256; y++) {
      for (let x = 0; x < 512; x++) {
        const lon = (x / 512) * 2 * Math.PI;
        const cx = Math.cos(lon) * 4, cy = Math.sin(lon) * 4;
        const n = fbm(noise, cx * 3, cy * 3 + y * 0.02, 5);
        const i = (y * 512 + x) * 4;
        d[i] = 255;
        d[i + 1] = clamp(150 + n * 130, 60, 220);
        d[i + 2] = clamp(30 + n * 60, 0, 120);
        d[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  });
}
function makeGlowSprite(inner, outer) {
  return canvasTexture(256, 256, (ctx) => {
    const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
    g.addColorStop(0, inner);
    g.addColorStop(0.35, outer);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
  });
}
function makeRingTexture(seed) {
  const rand = mulberry32(seed);
  return canvasTexture(1024, 8, (ctx, w, h) => {
    for (let x = 0; x < w; x++) {
      const t = x / w;
      // real structure: faint C ring, bright B ring, Cassini division,
      // moderate A ring with a thin Encke gap near t~0.88
      let a;
      if (t < 0.30) a = 0.22;                          // C ring (crepe)
      else if (t < 0.62) a = 0.95;                     // B ring (bright)
      else if (t < 0.68) a = 0.06;                     // Cassini division
      else if (t < 0.95) a = 0.68;                     // A ring
      else a = 0.68 * (1 - t) / 0.05;                  // outer fade
      if (Math.abs(t - 0.88) < 0.006) a *= 0.15;       // Encke gap
      if (t < 0.04) a *= t / 0.04;                     // inner fade
      // fine ringlets (color-only modulation, keeps alpha piecewise-clean)
      const ringlet = 0.92 + 0.08 * Math.sin(t * 220) + (rand() - 0.5) * 0.05;
      const v = Math.floor(225 * ringlet);
      ctx.fillStyle = `rgba(${v},${Math.floor(v * 0.94)},${Math.floor(v * 0.82)},${a})`;
      ctx.fillRect(x, 0, 1, h);
    }
  });
}

/* ---------------- scene setup ---------------- */
const sceneEl = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
sceneEl.appendChild(renderer.domElement);

const labelRenderer = new CSS2DRenderer({ element: document.getElementById('css2d') });
labelRenderer.setSize(window.innerWidth, window.innerHeight);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x02030a);

const camera = new THREE.PerspectiveCamera(52, window.innerWidth / window.innerHeight, 0.1, 20000);
camera.position.set(0, 190, 420);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.minDistance = 4;
controls.maxDistance = 4000;

/* lights */
// gentle decay (0.35) so outer planets stay visible without inverse-square crush
const sunLight = new THREE.PointLight(0xfff2e0, 3.2, 0, 0.35);
scene.add(sunLight);
scene.add(new THREE.AmbientLight(0x30405c, 0.5));

/* post: bloom for sun/stars */
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight), 0.85, 0.55, 0.82);
composer.addPass(bloom);

/* ---------------- starfield + milky way ---------------- */
function starTexture() {
  return canvasTexture(64, 64, (ctx) => {
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.4, 'rgba(255,255,255,0.5)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
  });
}
const starGroup = new THREE.Group();
scene.add(starGroup);
{
  const rand = mulberry32(1234);
  const COUNT = 14000;
  const pos = new Float32Array(COUNT * 3);
  const col = new Float32Array(COUNT * 3);
  const siz = new Float32Array(COUNT);
  const c = new THREE.Color();
  const R = 6000;
  for (let i = 0; i < COUNT; i++) {
    // uniform on sphere, with 45% biased into a galactic band
    let x, y, z;
    if (rand() < 0.45) {
      const th = rand() * Math.PI * 2;
      const band = (rand() + rand() + rand() - 1.5) * 0.16; // tight gaussian-ish
      const phi = Math.acos(band);
      x = Math.sin(phi) * Math.cos(th); y = Math.cos(phi); z = Math.sin(phi) * Math.sin(th);
      // tilt the band
      const t = 0.5;
      const yy = y * Math.cos(t) - z * Math.sin(t);
      const zz = y * Math.sin(t) + z * Math.cos(t);
      y = yy; z = zz;
    } else {
      const u = rand() * 2 - 1, th = rand() * Math.PI * 2;
      const s = Math.sqrt(1 - u * u);
      x = s * Math.cos(th); y = u; z = s * Math.sin(th);
    }
    pos[i * 3] = x * R; pos[i * 3 + 1] = y * R; pos[i * 3 + 2] = z * R;
    const temp = rand();
    if (temp < 0.12) c.setHSL(0.58, 0.7, 0.75);        // blue
    else if (temp < 0.7) c.setHSL(0.13, 0.25, 0.85);   // warm white
    else c.setHSL(0.07, 0.75, 0.62);                    // orange
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    siz[i] = rand() < 0.92 ? 6 + rand() * 10 : 18 + rand() * 26;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('size', new THREE.BufferAttribute(siz, 1));
  const m = new THREE.PointsMaterial({
    size: 14, map: starTexture(), vertexColors: true, transparent: true,
    depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
  });
  // per-star size via shader would be nicer; scale whole field modestly
  const pts = new THREE.Points(g, m);
  starGroup.add(pts);
}
/* milky way glow band (large additive sprite ring) */
const galaxyGroup = new THREE.Group();
scene.add(galaxyGroup);
{
  const tex = canvasTexture(512, 128, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.42, 'rgba(120,132,190,0.34)');
    grad.addColorStop(0.5, 'rgba(168,178,230,0.5)');
    grad.addColorStop(0.58, 'rgba(120,132,190,0.34)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, w, h);
    // NOTE: no per-pixel "sprinkle" stars here — the cylinder is huge, so a
    // 1px texel stretches into a giant streak. Band stars live in the Points
    // starfield (45% of them are biased into this band).
    for (let i = 0; i < 26; i++) {
      const rand2 = mulberry32(i * 77 + 5);
      const x = rand2() * w, y = h / 2 + (rand2() - 0.5) * h * 0.4;
      const rr = 18 + rand2() * 40;
      const g2 = ctx.createRadialGradient(x, y, 0, x, y, rr);
      g2.addColorStop(0, 'rgba(190,196,240,0.10)');
      g2.addColorStop(1, 'rgba(190,196,240,0)');
      ctx.fillStyle = g2;
      ctx.fillRect(x - rr, y - rr, rr * 2, rr * 2);
    }
  });
  const mat = new THREE.MeshBasicMaterial({
    map: tex, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, side: THREE.BackSide, opacity: 0.45,
  });
  const cyl = new THREE.Mesh(new THREE.CylinderGeometry(5200, 5200, 1400, 48, 1, true), mat);
  cyl.rotation.z = 0.5;
  galaxyGroup.add(cyl);
}

/* ---------------- sun ---------------- */
const sunGroup = new THREE.Group();
scene.add(sunGroup);
const SUN_R = 15;
const sunMesh = new THREE.Mesh(
  new THREE.SphereGeometry(SUN_R, 48, 32),
  new THREE.MeshBasicMaterial({ map: makeSunTexture(7) })
);
sunMesh.userData.key = 'sun';
sunGroup.add(sunMesh);
const sunGlow = new THREE.Sprite(new THREE.SpriteMaterial({
  map: makeGlowSprite('rgba(255,220,150,0.9)', 'rgba(255,140,40,0.28)'),
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
}));
sunGlow.scale.setScalar(SUN_R * 7);
sunGroup.add(sunGlow);

/* shared registries — declared here so the sun label (and planets loop) can use them */
const labels = [];
const planets = [];
const pickMeshes = [sunMesh];
const bodyByKey = {};

/* sun label */
{
  const div = document.createElement('div');
  div.className = 'body-label';
  div.textContent = 'Sun';
  div.style.color = '#ffd27d';
  const lab = new CSS2DObject(div);
  lab.position.set(0, SUN_R + 6, 0);
  sunGroup.add(lab);
  labels.push(lab);
}

/* ---------------- planets ---------------- */
BODIES.forEach((el, idx) => {
  const group = new THREE.Object3D();       // positioned along orbit
  scene.add(group);

  const tiltGroup = new THREE.Object3D();   // axial tilt + spin holder
  tiltGroup.rotation.z = el.tilt * deg;
  group.add(tiltGroup);

  const mat = new THREE.MeshStandardMaterial({
    map: makePlanetTexture(el.tex, 100 + idx * 17),
    roughness: 0.92, metalness: 0.0,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(el.radius, 40, 28), mat);
  mesh.userData.key = el.key;
  tiltGroup.add(mesh);
  pickMeshes.push(mesh);

  // earth clouds
  if (el.key === 'earth') {
    const clouds = new THREE.Mesh(
      new THREE.SphereGeometry(el.radius * 1.02, 40, 28),
      new THREE.MeshStandardMaterial({
        map: makeCloudTexture(55), transparent: true, depthWrite: false,
        roughness: 1, opacity: 0.85,
      })
    );
    tiltGroup.add(clouds);
    el._clouds = clouds;
  }

  // saturn rings
  if (el.rings) {
    const inner = el.radius * 1.35, outer = el.radius * 2.4;
    const rg = new THREE.RingGeometry(inner, outer, 96, 1);
    // remap UVs radially so the band texture maps radius->u
    const p = rg.attributes.position;
    const uv = rg.attributes.uv;
    const v3 = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v3.fromBufferAttribute(p, i);
      const r = v3.length();
      uv.setXY(i, (r - inner) / (outer - inner), 0.5);
    }
    const ring = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({
      map: makeRingTexture(31), side: THREE.DoubleSide, transparent: true,
      depthWrite: false, opacity: 0.95,
    }));
    ring.rotation.x = Math.PI / 2;
    tiltGroup.add(ring);
  }

  // orbit line
  const linePts = orbitPathPoints(el);
  const lineGeo = new THREE.BufferGeometry().setFromPoints(linePts);
  const lineCol = new THREE.Color(el.color).lerp(new THREE.Color(0x8b94ab), 0.45);
  const orbitLine = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({
    color: lineCol, transparent: true, opacity: 0.32, depthWrite: false,
  }));
  scene.add(orbitLine);

  // label
  const div = document.createElement('div');
  div.className = 'body-label';
  div.textContent = el.name;
  div.style.color = '#' + new THREE.Color(el.color).getHexString();
  const lab = new CSS2DObject(div);
  lab.position.set(0, el.radius + 2.2, 0);
  group.add(lab);
  labels.push(lab);

  const rec = {
    el, group, mesh, tiltGroup, orbitLine, labelObj: lab,
    spinSpeed: (2 * Math.PI) / (el.rotDays * 86400), // rad per sim-second-day
  };
  planets.push(rec);
  bodyByKey[el.key] = rec;

  // earth's moon
  if (el.moon) {
    const moonPivot = new THREE.Object3D();
    group.add(moonPivot);
    const moon = new THREE.Mesh(
      new THREE.SphereGeometry(0.7, 24, 16),
      new THREE.MeshStandardMaterial({ map: makePlanetTexture('rocky', 77), roughness: 1 })
    );
    moon.position.set(el.radius + 3.4, 0, 0);
    moonPivot.add(moon);
    rec.moonPivot = moonPivot;
  }
});

/* ---------------- asteroid belt ---------------- */
const beltGroup = new THREE.Object3D();
scene.add(beltGroup);
{
  const rand = mulberry32(4242);
  const COUNT = 2200;
  const pos = new Float32Array(COUNT * 3);
  const col = new Float32Array(COUNT * 3);
  const c = new THREE.Color();
  const KIRKWOOD = [2.50, 2.82, 2.95]; // AU gaps where resonances clear the belt
  for (let i = 0; i < COUNT; i++) {
    let au = 2.1 + Math.pow(rand(), 0.8) * 1.2;
    // carve the gaps (re-draw until clear)
    for (let tries = 0; tries < 6; tries++) {
      if (!KIRKWOOD.some((g) => Math.abs(au - g) < 0.045)) break;
      au = 2.1 + Math.pow(rand(), 0.8) * 1.2;
    }
    const a = distFor(au);
    const th = rand() * Math.PI * 2;
    const y = (rand() + rand() - 1) * 3.2;
    pos[i * 3] = Math.cos(th) * a;
    pos[i * 3 + 1] = y;
    pos[i * 3 + 2] = Math.sin(th) * a;
    const v = 0.22 + rand() * 0.22;
    c.setRGB(v, v * 0.9, v * 0.8);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const pts = new THREE.Points(g, new THREE.PointsMaterial({
    size: 1.3, vertexColors: true, transparent: true, opacity: 0.6,
    depthWrite: false, sizeAttenuation: true,
  }));
  beltGroup.add(pts);
}

/* ---------------- simulation state ---------------- */
const EPOCH = Date.now();
let simDays = 0;                 // days since epoch
let running = true;
let daysPerSec = 5;
let lastT = performance.now();
let frames = 0;

const tmpV = new THREE.Vector3();

function updateBodies() {
  planets.forEach((rec) => {
    orbitalPosition(rec.el, simDays, tmpV);
    rec.group.position.copy(tmpV);
    // spin (visual): rotate mesh about local y
    const spin = rec.spinSpeed * simDays * 86400; // rad
    rec.mesh.rotation.y = spin % (Math.PI * 2);
    if (rec.el._clouds) rec.el._clouds.rotation.y = (spin * 1.15) % (Math.PI * 2);
    if (rec.moonPivot) {
      rec.moonPivot.rotation.y = (simDays / 27.32) * Math.PI * 2;
    }
  });
  // belt slow rotation ~ 4.6 yr period at 2.7 AU
  beltGroup.rotation.y = (simDays / (4.6 * 365.25)) * Math.PI * 2 * 0.2;
  // sun gentle churn
  sunMesh.rotation.y = (simDays / 25) * 0.02;
}

/* camera follow / focus */
let followKey = null;
let flyTween = null;
function worldPos(key, out) {
  if (key === 'sun') return out.set(0, 0, 0);
  const rec = bodyByKey[key];
  if (!rec) return out.set(0, 0, 0);
  return rec.group.getWorldPosition(out);
}
function flyTo(key) {
  const target = worldPos(key, new THREE.Vector3());
  const rec = bodyByKey[key];
  const radius = key === 'sun' ? SUN_R : (rec ? rec.el.radius : 2);
  const dist = radius * 7 + 8;
  const dir = camera.position.clone().sub(target);
  if (dir.lengthSq() < 0.001) dir.set(0, 0.4, 1);
  dir.normalize();
  const camDest = target.clone().add(dir.multiplyScalar(dist)).add(new THREE.Vector3(0, dist * 0.25, 0));
  flyTween = {
    t: 0, dur: 1.1,
    fromCam: camera.position.clone(), toCam: camDest,
    fromTgt: controls.target.clone(), toTgt: target.clone(),
  };
}
function stepTween(dt) {
  if (!flyTween) return;
  flyTween.t += dt;
  const k = clamp(flyTween.t / flyTween.dur, 0, 1);
  const e = 1 - Math.pow(1 - k, 3); // easeOutCubic
  camera.position.lerpVectors(flyTween.fromCam, flyTween.toCam, e);
  controls.target.lerpVectors(flyTween.fromTgt, flyTween.toTgt, e);
  if (k >= 1) flyTween = null;
}

/* ---------------- picking ---------------- */
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let downAt = null;
renderer.domElement.addEventListener('pointerdown', (e) => { downAt = [e.clientX, e.clientY]; });
renderer.domElement.addEventListener('pointerup', (e) => {
  if (!downAt) return;
  const moved = Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]);
  downAt = null;
  if (moved > 6) return; // was a drag
  pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
  pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(pickMeshes, false);
  if (hits.length) select(hits[0].object.userData.key, true);
});

/* ---------------- HUD wiring ---------------- */
const $ = (id) => document.getElementById(id);
const dateReadout = $('date-readout');
const rateReadout = $('rate-readout');
const speedSlider = $('speed');
const btnPause = $('btn-pause');
const bodyList = $('body-list');
const infoName = $('info-name');
const infoType = $('info-type');
const infoGrid = $('info-grid');
const infoFact = $('info-fact');
const infoDot = $('info-dot');

function fmtRate(d) {
  if (d < 1 / 60) return (d * 86400).toFixed(0) + ' sim-sec / real-sec';
  if (d < 1) return (d * 24).toFixed(1) + ' hrs / sec';
  if (d < 400) return d.toFixed(d < 10 ? 1 : 0) + ' days / sec';
  return (d / 365.25).toFixed(1) + ' yrs / sec';
}
function sliderToDays(v) {
  const t = v / 1000;
  const exp = -1 + t * 4.6;             // 0.1 .. ~4000 days/s
  return Math.pow(10, exp);
}
function daysToSlider(d) {
  return clamp(((Math.log10(d) + 1) / 4.6) * 1000, 0, 1000);
}
function syncRate() {
  rateReadout.textContent = fmtRate(daysPerSec);
}
speedSlider.addEventListener('input', () => {
  daysPerSec = sliderToDays(+speedSlider.value);
  syncRate();
  document.querySelectorAll('.presets .chip').forEach((c) => c.classList.remove('active'));
});
document.querySelectorAll('.presets .chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    const d = +chip.dataset.days;
    daysPerSec = d;
    speedSlider.value = daysToSlider(d);
    syncRate();
    document.querySelectorAll('.presets .chip').forEach((c) => c.classList.toggle('active', c === chip));
  });
});
btnPause.addEventListener('click', togglePause);
function togglePause() {
  running = !running;
  btnPause.textContent = running ? '⏸ Pause' : '▶ Play';
}
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && e.target === document.body) { e.preventDefault(); togglePause(); }
});
$('btn-reset').addEventListener('click', () => { simDays = 0; updateDate(); });

function updateDate() {
  const d = new Date(EPOCH + simDays * 86400000);
  dateReadout.textContent = d.toLocaleDateString(undefined, {
    year: 'numeric', month: 'short', day: 'numeric',
  });
}

/* body list buttons */
const SELECTABLE = [{ key: 'sun', name: 'Sun', color: '#ffd27d' },
  ...BODIES.map((b) => ({ key: b.key, name: b.name, color: '#' + new THREE.Color(b.color).getHexString() }))];
SELECTABLE.forEach((b) => {
  const btn = document.createElement('button');
  btn.className = 'body-btn';
  btn.dataset.key = b.key;
  // safe: b.name/b.color come from the static SELECTABLE constant, not user input
  btn.innerHTML = `<span class="swatch" style="background:${b.color}"></span>${b.name}`;
  btn.addEventListener('click', () => select(b.key, true));
  bodyList.appendChild(btn);
});

let selectedKey = null;
function select(key, fly) {
  selectedKey = key;
  document.querySelectorAll('.body-btn').forEach((el) =>
    el.classList.toggle('active', el.dataset.key === key));
  const info = key === 'sun' ? SUN_INFO : BODIES.find((b) => b.key === key);
  if (!info) return;
  infoName.textContent = info.name;
  infoType.textContent = info.type;
  infoDot.style.background = key === 'sun' ? '#ffd27d'
    : '#' + new THREE.Color(BODIES.find((b) => b.key === key).color).getHexString();
  infoGrid.innerHTML = '';
  const labelsMap = { diameter: 'Diameter', day: 'Day', year: 'Year', moons: 'Moons', au: 'Distance' };
  for (const [k, v] of Object.entries(info.real)) {
    const div = document.createElement('div');
    div.className = 'stat';
    // safe: labelsMap keys + info.real values are static constants from BODIES/SUN_INFO
    div.innerHTML = `<div class="k">${labelsMap[k] || k}</div><div class="v">${v}</div>`;
    infoGrid.appendChild(div);
  }
  infoFact.textContent = info.fact;
  if (fly) flyTo(key);
}
$('btn-follow').addEventListener('click', () => {
  if (!selectedKey) select('earth', false);
  followKey = selectedKey;
});
$('btn-overview').addEventListener('click', () => {
  followKey = null;
  flyTween = {
    t: 0, dur: 1.2,
    fromCam: camera.position.clone(), toCam: new THREE.Vector3(0, 190, 420),
    fromTgt: controls.target.clone(), toTgt: new THREE.Vector3(0, 0, 0),
  };
});

/* toggles */
$('t-orbits').addEventListener('change', (e) =>
  planets.forEach((p) => { p.orbitLine.visible = e.target.checked; }));
$('t-labels').addEventListener('change', (e) =>
  labels.forEach((l) => { l.visible = e.target.checked; }));
$('t-belt').addEventListener('change', (e) => { beltGroup.visible = e.target.checked; });
$('t-galaxy').addEventListener('change', (e) => { galaxyGroup.visible = e.target.checked; });

/* HUD show/hide */
const hud = $('hud');
$('hud-toggle').addEventListener('click', () => hud.classList.toggle('hud-off'));

/* ---------------- resize ---------------- */
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  labelRenderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
});

/* ---------------- main loop ---------------- */
function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min((now - lastT) / 1000, 0.1);
  lastT = now;
  frames++;
  if (running) {
    simDays += daysPerSec * dt;
    updateDate();
  }
  updateBodies();
  stepTween(dt);
  if (followKey && !flyTween) {
    worldPos(followKey, tmpV);
    controls.target.lerp(tmpV, 0.12);
  }
  controls.update();
  composer.render();
  labelRenderer.render(scene, camera);
}
updateBodies();
updateDate();
syncRate();
select('earth', false);
requestAnimationFrame(animate);

/* ---------------- debug/verify hook ---------------- */
window.__sim = {
  get frames() { return frames; },
  get simDays() { return simDays; },
  setSpeed(d) { daysPerSec = d; speedSlider.value = daysToSlider(d); syncRate(); },
  select: (k) => select(k, false),
  bodies: BODIES.map((b) => b.key),
  pos: (k) => { const v = worldPos(k, new THREE.Vector3()); return [v.x, v.y, v.z]; },
  // debug/verification surface: raw three handles for headless camera setup
  three: { camera, controls, scene },
};