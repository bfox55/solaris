// ORRERY — a real-time Keplerian solar system.
// Distances linear (30 units = 1 AU), body sizes exaggerated, orbit shapes true.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

/* ============================== errors & boot ============================== */
const fatalEl = document.getElementById('fatal');
const fatalMsg = document.getElementById('fatal-msg');
const errors = [];
function showFatal(msg) {
  errors.push(msg);
  fatalMsg.textContent = errors.join('\n');
  fatalEl.hidden = false;
  document.getElementById('boot')?.classList.add('gone');
}
window.addEventListener('error', e => showFatal(String(e.message || e.error)));
window.addEventListener('unhandledrejection', e => showFatal(String(e.reason)));

/* ============================== constants ============================== */
const AU = 30;                    // scene units per AU
const KM_PER_AU = 1.495978707e8;
const GM_SUN = 1.32712440018e11;  // km^3/s^2
const J2000_MS = Date.UTC(2000, 0, 1, 12, 0, 0);
const DAY_MS = 86400000;
const D2R = Math.PI / 180;

const $ = id => document.getElementById(id);

/* ============================== seeded noise ============================== */
function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
class Noise {
  constructor(seed) {
    const rand = mulberry32(seed);
    const p = Array.from({ length: 256 }, (_, i) => i);
    for (let i = 255; i > 0; i--) { const j = (rand() * (i + 1)) | 0; [p[i], p[j]] = [p[j], p[i]]; }
    this.perm = new Uint8Array(512);
    for (let i = 0; i < 512; i++) this.perm[i] = p[i & 255];
  }
  lat(ix, iy, px) {
    ix = ((ix % px) + px) % px;
    return this.perm[(this.perm[ix & 255] + (iy & 255)) & 255] / 255;
  }
  noise2(x, y, px) {
    const x0 = Math.floor(x), y0 = Math.floor(y);
    const sx = x - x0, sy = y - y0;
    const ux = sx * sx * (3 - 2 * sx), uy = sy * sy * (3 - 2 * sy);
    const v00 = this.lat(x0, y0, px), v10 = this.lat(x0 + 1, y0, px);
    const v01 = this.lat(x0, y0 + 1, px), v11 = this.lat(x0 + 1, y0 + 1, px);
    return (v00 * (1 - ux) + v10 * ux) * (1 - uy) + (v01 * (1 - ux) + v11 * ux) * uy;
  }
  // seamless-in-x fBm over u∈[0,1); baseX must be an integer (lattice count)
  fbm(u, v, baseX, oct = 4) {
    let amp = 0.5, sum = 0, norm = 0, f = baseX;
    for (let k = 0; k < oct; k++) {
      sum += amp * this.noise2(u * f, v * f * 0.5 + k * 31.7, f);
      norm += amp; amp *= 0.5; f *= 2;
    }
    return sum / norm;
  }
}

/* ============================== texture helpers ============================== */
function canvasTexture(w, h, painter, srgb = true) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d');
  painter(ctx, w, h);
  const tex = new THREE.CanvasTexture(cv);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}
const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = x => Math.min(1, Math.max(0, x));
const smoothstep = (e0, e1, x) => { const t = clamp01((x - e0) / (e1 - e0)); return t * t * (3 - 2 * t); };
function mixRGB(c1, c2, t) { return [lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t)]; }
function gradient(stops, t) { // stops: [[pos,[r,g,b]],...]
  t = clamp01(t);
  for (let i = 0; i < stops.length - 1; i++) {
    const [p0, c0] = stops[i], [p1, c1] = stops[i + 1];
    if (t >= p0 && t <= p1) return mixRGB(c0, c1, p1 === p0 ? 0 : (t - p0) / (p1 - p0));
  }
  return t <= stops[0][0] ? stops[0][1] : stops[stops.length - 1][1];
}

/* ---- body surface painters ---- */
function paintRocky(noise, W, H, opts) {
  const { base, dark, light, spots, caps } = opts;
  return (ctx) => {
    const img = ctx.createImageData(W, H);
    for (let y = 0; y < H; y++) {
      const v = y / H;
      for (let x = 0; x < W; x++) {
        const u = x / W;
        let f = noise.fbm(u, v, 8, 5);
        let c = gradient([[0, dark], [0.5, base], [1, light]], f * 1.3 - 0.15);
        if (spots) { // dark basalt patches
          const s = noise.fbm(u + 0.31, v + 0.77, 4, 3);
          if (s > 0.62) c = mixRGB(c, dark, smoothstep(0.62, 0.75, s) * 0.7);
        }
        if (caps) {
          const cap = smoothstep(0.40, 0.465, Math.abs(v - 0.5));
          c = mixRGB(c, [240, 244, 248], cap * 0.9);
        }
        const i = (y * W + x) * 4;
        img.data[i] = c[0]; img.data[i + 1] = c[1]; img.data[i + 2] = c[2]; img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  };
}
function paintGas(noise, W, H, opts) {
  const { palette, bands, warp, spot } = opts;
  return (ctx) => {
    const img = ctx.createImageData(W, H);
    const N = palette.length;
    for (let y = 0; y < H; y++) {
      const v = y / H;
      for (let x = 0; x < W; x++) {
        const u = x / W;
        const d = (noise.fbm(u, v, 6, 4) - 0.5) * warp + (noise.fbm(u, v, 16, 3) - 0.5) * warp * 0.4;
        let t = (v + d) * bands;
        const i = Math.floor(t), f = t - i;
        const fi = ((i % N) + N) % N, fi2 = (fi + 1) % N;
        let c = mixRGB(palette[fi], palette[fi2], smoothstep(0.15, 0.85, f));
        const jitter = 0.94 + 0.12 * noise.fbm(u, v, 24, 2);
        c = [c[0] * jitter, c[1] * jitter, c[2] * jitter];
        const p = (y * W + x) * 4;
        img.data[p] = c[0]; img.data[p + 1] = c[1]; img.data[p + 2] = c[2]; img.data[p + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    if (spot) { // great red spot & friends
      const { u, v, ru, rv, color } = spot;
      ctx.save();
      ctx.translate(u * W, v * H);
      ctx.scale(1, rv / ru);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, ru * W);
      g.addColorStop(0, color); g.addColorStop(0.7, color.replace(')', ',0.55)').replace('rgb', 'rgba')); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(0, 0, ru * W, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  };
}
function paintEarth(noise, W, H) {
  return (ctx) => {
    const img = ctx.createImageData(W, H);
    const ocean = [[10, 38, 84], [24, 74, 138]];
    const land = [[46, 92, 48], [92, 122, 62], [150, 132, 92], [196, 186, 160]];
    for (let y = 0; y < H; y++) {
      const v = y / H;
      for (let x = 0; x < W; x++) {
        const u = x / W;
        const c0 = noise.fbm(u, v, 5, 5) + 0.35 * noise.fbm(u + 0.5, v + 0.2, 12, 4);
        let c;
        const ice = smoothstep(0.415, 0.47, Math.abs(v - 0.5));
        if (c0 > 0.52) {
          const h = smoothstep(0.52, 0.78, c0);
          c = gradient([[0, land[0]], [0.45, land[1]], [0.75, land[2]], [1, land[3]]], h);
          c = mixRGB(c, ocean[1], smoothstep(0.56, 0.52, c0)); // coastal fade
        } else {
          c = gradient([[0, ocean[0]], [1, ocean[1]]], smoothstep(0.3, 0.52, c0));
        }
        c = mixRGB(c, [235, 240, 246], ice);
        const p = (y * W + x) * 4;
        img.data[p] = c[0]; img.data[p + 1] = c[1]; img.data[p + 2] = c[2]; img.data[p + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  };
}
function paintClouds(noise, W, H) {
  return (ctx) => {
    const img = ctx.createImageData(W, H);
    for (let y = 0; y < H; y++) {
      const v = y / H;
      for (let x = 0; x < W; x++) {
        const u = x / W;
        const f = noise.fbm(u * 0.6, v, 7, 5);
        const a = smoothstep(0.52, 0.72, f) * 210 * smoothstep(0.5, 0.42, Math.abs(v - 0.5));
        const p = (y * W + x) * 4;
        img.data[p] = 255; img.data[p + 1] = 255; img.data[p + 2] = 255; img.data[p + 3] = a;
      }
    }
    ctx.putImageData(img, 0, 0);
  };
}
function paintSun(noise, W, H) {
  return (ctx) => {
    const img = ctx.createImageData(W, H);
    const ramp = [[0, [140, 46, 4]], [0.4, [232, 116, 8]], [0.62, [255, 176, 32]], [0.82, [255, 224, 120]], [1, [255, 248, 214]]];
    for (let y = 0; y < H; y++) {
      const v = y / H;
      for (let x = 0; x < W; x++) {
        const u = x / W;
        const f = noise.fbm(u, v, 10, 5) * 0.75 + noise.fbm(u, v, 30, 3) * 0.25;
        const c = gradient(ramp, f * 1.25 - 0.1);
        const p = (y * W + x) * 4;
        img.data[p] = c[0]; img.data[p + 1] = c[1]; img.data[p + 2] = c[2]; img.data[p + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  };
}
function paintRings(ctx, W, H) {
  const noise = new Noise(4242);
  const img = ctx.createImageData(W, H);
  for (let x = 0; x < W; x++) {
    const t = x / (W - 1);
    let a = 0.55 + 0.45 * noise.fbm(t, 0.5, 60, 4);
    if (t < 0.07) a *= t / 0.07;                 // inner fade (C ring)
    if (t > 0.93) a *= (1 - t) / 0.07;           // outer fade
    if (t > 0.47 && t < 0.545) a *= 0.12;        // Cassini division
    if (t > 0.86 && t < 0.885) a *= 0.35;        // Encke-ish gap
    const b = 0.75 + 0.25 * noise.fbm(t + 0.3, 0.5, 90, 3);
    const col = [203 * b, 186 * b, 154 * b];
    for (let y = 0; y < H; y++) {
      const p = (y * W + x) * 4;
      img.data[p] = col[0]; img.data[p + 1] = col[1]; img.data[p + 2] = col[2]; img.data[p + 3] = a * 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}
function radialTexture(stops, size = 256) {
  return canvasTexture(size, size, (ctx, W, H) => {
    const g = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, W / 2);
    for (const [p, c] of stops) g.addColorStop(p, c);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  });
}
function ringHaloTexture() {
  return canvasTexture(128, 128, (ctx, W, H) => {
    ctx.clearRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 3;
    ctx.shadowColor = 'rgba(255,255,255,0.8)';
    ctx.shadowBlur = 10;
    ctx.beginPath(); ctx.arc(W / 2, H / 2, W / 2 - 14, 0, Math.PI * 2); ctx.stroke();
  });
}

/* ============================== body data ============================== */
// Orbital elements: JPL approximate, J2000 epoch. a[AU] e i[°] Om[°] varpi[°] L[°] P[days]
const PLANETS = [
  {
    key: 'mercury', name: 'Mercury', type: 'rocky planet', badge: 'rocky',
    a: 0.38709893, e: 0.20563069, i: 7.00487, Om: 48.33167, varpi: 77.45645, L0: 252.25084, P: 87.9691,
    radius: 0.55, tilt: 0.03, dayH: 1407.6, color: 0x9c8e84,
    realRadius: 2439.7, grav: '3.7 m/s²',
    fact: 'The smallest planet — and the hottest swing: −173 °C at night to 427 °C by day.',
    tex: n => paintRocky(n, 512, 256, { base: [128, 118, 110], dark: [74, 68, 64], light: [178, 170, 160], spots: true }),
  },
  {
    key: 'venus', name: 'Venus', type: 'rocky planet', badge: 'rocky',
    a: 0.72333199, e: 0.00677323, i: 3.39471, Om: 76.67992, varpi: 131.53298, L0: 181.97973, P: 224.701,
    radius: 0.95, tilt: 177.4, dayH: -5832.5, color: 0xe4c78f,
    realRadius: 6051.8, grav: '8.7 m/s²',
    fact: 'Hottest planet (465 °C) from a runaway CO₂ greenhouse — and it spins backwards.',
    tex: n => paintGas(n, 512, 256, {
      palette: [[214, 182, 128], [228, 202, 152], [206, 172, 118], [232, 210, 164], [218, 188, 136]],
      bands: 7, warp: 0.10,
    }),
  },
  {
    key: 'earth', name: 'Earth', type: 'rocky planet', badge: 'rocky',
    a: 1.00000011, e: 0.01671022, i: 0.00005, Om: -11.26064, varpi: 102.94719, L0: 100.46435, P: 365.256,
    radius: 1.0, tilt: 23.44, dayH: 23.9345, color: 0x6fa8dc, clouds: true,
    realRadius: 6371, grav: '9.81 m/s²',
    fact: 'The only known world with liquid-water oceans on the surface — and pizza.',
    tex: n => paintEarth(n, 1024, 512),
  },
  {
    key: 'mars', name: 'Mars', type: 'rocky planet', badge: 'rocky',
    a: 1.52366231, e: 0.09341233, i: 1.84972, Om: 49.57854, varpi: 336.04084, L0: 355.45332, P: 686.980,
    radius: 0.7, tilt: 25.19, dayH: 24.6229, color: 0xc1543c,
    realRadius: 3389.5, grav: '3.72 m/s²',
    fact: 'Home to Olympus Mons — 22 km tall, the tallest volcano in the solar system.',
    tex: n => paintRocky(n, 512, 256, { base: [168, 84, 52], dark: [110, 52, 34], light: [206, 128, 88], spots: true, caps: true }),
  },
  {
    key: 'jupiter', name: 'Jupiter', type: 'gas giant', badge: 'gas',
    a: 5.20336301, e: 0.04839266, i: 1.30530, Om: 100.55615, varpi: 14.75385, L0: 34.40438, P: 4332.589,
    radius: 3.2, tilt: 3.13, dayH: 9.9259, color: 0xd8a878,
    realRadius: 69911, grav: '24.8 m/s²',
    fact: 'The Great Red Spot is a storm wider than Earth, raging for at least 150 years.',
    tex: n => paintGas(n, 1024, 512, {
      palette: [[168, 128, 96], [216, 186, 148], [146, 106, 78], [228, 206, 172], [186, 142, 104], [238, 222, 192], [160, 118, 88]],
      bands: 13, warp: 0.05,
      spot: { u: 0.72, v: 0.62, ru: 0.075, rv: 0.038, color: 'rgb(190,84,58)' },
    }),
  },
  {
    key: 'saturn', name: 'Saturn', type: 'gas giant', badge: 'gas',
    a: 9.53707032, e: 0.05415060, i: 2.48446, Om: 113.71504, varpi: 92.43194, L0: 49.94432, P: 10759.22,
    radius: 2.7, tilt: 26.73, dayH: 10.656, color: 0xe6d7a8, rings: true,
    realRadius: 58232, grav: '10.4 m/s²',
    fact: 'Less dense than water — it would float in a bathtub big enough to hold it.',
    tex: n => paintGas(n, 1024, 512, {
      palette: [[214, 196, 152], [232, 218, 178], [202, 182, 138], [238, 228, 194], [220, 202, 158]],
      bands: 11, warp: 0.035,
    }),
  },
  {
    key: 'uranus', name: 'Uranus', type: 'ice giant', badge: 'ice',
    a: 19.19126393, e: 0.04716771, i: 0.76986, Om: 74.22988, varpi: 170.96424, L0: 313.23218, P: 30685.4,
    radius: 1.7, tilt: 97.77, dayH: -17.24, color: 0x9ad6d6, rings: 'faint',
    realRadius: 25362, grav: '8.7 m/s²',
    fact: 'Rolls around the Sun on its side — a 98° tilt, probably from an ancient collision.',
    tex: n => paintGas(n, 512, 256, {
      palette: [[142, 208, 210], [158, 218, 218], [132, 198, 202], [166, 224, 224]],
      bands: 8, warp: 0.02,
    }),
  },
  {
    key: 'neptune', name: 'Neptune', type: 'ice giant', badge: 'ice',
    a: 30.06896348, e: 0.00858587, i: 1.76917, Om: 131.72169, varpi: 44.97135, L0: 304.88003, P: 60189,
    radius: 1.65, tilt: 28.32, dayH: 16.11, color: 0x4a6fd4,
    realRadius: 24622, grav: '11.2 m/s²',
    fact: 'Fastest winds in the solar system — supersonic, up to 2,100 km/h.',
    tex: n => paintGas(n, 512, 256, {
      palette: [[52, 82, 178], [66, 100, 200], [44, 70, 158], [80, 114, 214]],
      bands: 9, warp: 0.03,
      spot: { u: 0.35, v: 0.58, ru: 0.05, rv: 0.03, color: 'rgb(28,44,110)' },
    }),
  },
  {
    key: 'pluto', name: 'Pluto', type: 'dwarf planet', badge: 'dwarf', dashed: true,
    a: 39.482, e: 0.2488, i: 17.16, Om: 110.307, varpi: 224.07, L0: 238.93, P: 90560,
    radius: 0.45, tilt: 122.5, dayH: 153.3, color: 0xc9a6f0,
    realRadius: 1188.3, grav: '0.62 m/s²',
    fact: 'A dwarf planet with a nitrogen-ice heart (Tombaugh Regio) 3,000 km across.',
    tex: n => paintRocky(n, 256, 128, { base: [178, 158, 138], dark: [120, 100, 88], light: [222, 208, 190], spots: true }),
  },
];
const SUN_INFO = {
  key: 'sun', name: 'Sol', type: 'G2V star', badge: 'star',
  realRadius: 696340, grav: '274 m/s²',
  fact: '99.86% of the solar system\u2019s mass. Fuses ~600 million tonnes of hydrogen per second.',
  static: { dist: '— (center)', vel: '—', year: '—', day: '25.4 d (eq.)' },
};
const MOON_INFO = {
  key: 'moon', name: 'Moon', type: 'natural satellite', badge: 'moon',
  realRadius: 1737.4, grav: '1.62 m/s²',
  fact: 'Tidally locked — always shows Earth the same face. Drifting 3.8 cm/year farther away.',
  static: { dist: '384,400 km from Earth', vel: '1.02 km/s', year: '27.3 d around Earth', day: '27.3 d (locked)' },
};

/* ============================== Kepler ============================== */
function keplerState(el, tDays, out) {
  const n = 2 * Math.PI / el.P;
  let M = (el.L0 * D2R + n * tDays - el.varpi * D2R) % (2 * Math.PI);
  if (M > Math.PI) M -= 2 * Math.PI;
  if (M < -Math.PI) M += 2 * Math.PI;
  const e = el.e;
  let E = M + e * Math.sin(M);
  for (let k = 0; k < 8; k++) {
    const f = E - e * Math.sin(E) - M;
    const fp = 1 - e * Math.cos(E);
    E -= f / fp;
  }
  const nu = 2 * Math.atan2(Math.sqrt(1 + e) * Math.sin(E / 2), Math.sqrt(1 - e) * Math.cos(E / 2));
  const r = el.a * (1 - e * Math.cos(E));
  const u = (el.varpi - el.Om) * D2R + nu;
  const OmR = el.Om * D2R, iR = el.i * D2R;
  const cosU = Math.cos(u), sinU = Math.sin(u), cosO = Math.cos(OmR), sinO = Math.sin(OmR), cosI = Math.cos(iR);
  const X = r * (cosO * cosU - sinO * sinU * cosI);
  const Y = r * (sinO * cosU + cosO * sinU * cosI);
  const Z = r * (sinU * Math.sin(iR));
  out.set(X * AU, Z * AU, -Y * AU);
  return r; // AU
}
function orbitCurve(el, segments = 512) {
  const pts = [];
  const e = el.e, OmR = el.Om * D2R, iR = el.i * D2R;
  const w = (el.varpi - el.Om) * D2R;
  const v = new THREE.Vector3();
  for (let k = 0; k < segments; k++) {
    const E = k / segments * 2 * Math.PI;
    const nu = 2 * Math.atan2(Math.sqrt(1 + e) * Math.sin(E / 2), Math.sqrt(1 - e) * Math.cos(E / 2));
    const r = el.a * (1 - e * Math.cos(E));
    const u = w + nu;
    const cosU = Math.cos(u), sinU = Math.sin(u), cosO = Math.cos(OmR), sinO = Math.sin(OmR), cosI = Math.cos(iR);
    const X = r * (cosO * cosU - sinO * sinU * cosI);
    const Y = r * (sinO * cosU + cosO * sinU * cosI);
    const Z = r * (sinU * Math.sin(iR));
    pts.push(new THREE.Vector3(X * AU, Z * AU, -Y * AU));
  }
  void v;
  return pts;
}

/* ============================== renderer / scene ============================== */
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
$('app').appendChild(renderer.domElement);
const maxAniso = renderer.capabilities.getMaxAnisotropy();

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x020409);

const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 40000);
camera.position.set(0, 150, 340);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.minDistance = 4;
controls.maxDistance = 7000;
controls.zoomSpeed = 0.8;

const composer = new EffectComposer(renderer);
composer.setPixelRatio(Math.min(devicePixelRatio, 2));
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.75, 0.55, 0.9);
composer.addPass(bloom);
composer.addPass(new OutputPass());

/* ---- lights ---- */
const sunLight = new THREE.PointLight(0xfff2dd, 2.4, 0, 0); // decay 0: orrery, not flashlight
scene.add(sunLight);
scene.add(new THREE.AmbientLight(0x2a3550, 0.65));

/* ============================== stars & deep sky ============================== */
function starField(count, rMin, rMax, size, seed, dim = 1) {
  const rand = mulberry32(seed);
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const temps = [[0.72, 0.8, 1], [0.88, 0.92, 1], [1, 1, 1], [1, 0.96, 0.86], [1, 0.85, 0.66]];
  for (let i = 0; i < count; i++) {
    // gaussian direction
    let x, y, z, l;
    do { x = rand() * 2 - 1; y = rand() * 2 - 1; z = rand() * 2 - 1; l = x * x + y * y + z * z; } while (l > 1 || l < 0.01);
    l = Math.sqrt(l);
    const r = rMin + rand() * (rMax - rMin);
    pos[i * 3] = x / l * r; pos[i * 3 + 1] = y / l * r; pos[i * 3 + 2] = z / l * r;
    const t = temps[(rand() * temps.length) | 0];
    const b = (0.35 + rand() * 0.65) * dim;
    col[i * 3] = t[0] * b; col[i * 3 + 1] = t[1] * b; col[i * 3 + 2] = t[2] * b;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const m = new THREE.PointsMaterial({ size, vertexColors: true, sizeAttenuation: false, transparent: true, opacity: 0.95, depthWrite: false });
  return new THREE.Points(g, m);
}
scene.add(starField(7000, 9000, 13000, 1.4, 11));
scene.add(starField(2200, 9000, 13000, 2.4, 22, 0.9));
scene.add(starField(300, 9000, 12000, 3.6, 33, 1));

// milky way band: dense gaussian scatter around a tilted great circle
{
  const rand = mulberry32(777);
  const count = 9000;
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const tilt = new THREE.Euler(60 * D2R, 20 * D2R, 0);
  const q = new THREE.Quaternion().setFromEuler(tilt);
  const v = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    const theta = rand() * Math.PI * 2;
    // gaussian-ish latitude concentration
    let lat = (rand() + rand() + rand() - 1.5) * 0.16;
    v.set(Math.cos(theta) * Math.cos(lat), Math.sin(lat), Math.sin(theta) * Math.cos(lat)).applyQuaternion(q);
    const r = 8500 + rand() * 3500;
    pos[i * 3] = v.x * r; pos[i * 3 + 1] = v.y * r; pos[i * 3 + 2] = v.z * r;
    const warm = rand() < 0.2;
    const b = 0.25 + rand() * 0.4;
    col[i * 3] = b * (warm ? 1 : 0.8); col[i * 3 + 1] = b * 0.85; col[i * 3 + 2] = b * (warm ? 0.72 : 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  scene.add(new THREE.Points(g, new THREE.PointsMaterial({
    size: 1.3, vertexColors: true, sizeAttenuation: false, transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending,
  })));
}
// faint nebulae
{
  const nebTex = [
    radialTexture([[0, 'rgba(122,88,190,0.5)'], [0.5, 'rgba(88,60,150,0.16)'], [1, 'rgba(0,0,0,0)']]),
    radialTexture([[0, 'rgba(70,140,160,0.4)'], [0.5, 'rgba(50,100,130,0.14)'], [1, 'rgba(0,0,0,0)']]),
    radialTexture([[0, 'rgba(190,110,70,0.35)'], [0.5, 'rgba(140,80,50,0.12)'], [1, 'rgba(0,0,0,0)']]),
  ];
  const rand = mulberry32(99);
  for (let i = 0; i < 5; i++) {
    const mat = new THREE.SpriteMaterial({ map: nebTex[i % 3], transparent: true, opacity: 0.10 + rand() * 0.08, blending: THREE.AdditiveBlending, depthWrite: false });
    const s = new THREE.Sprite(mat);
    const theta = rand() * Math.PI * 2, phi = (rand() - 0.5) * 1.2;
    const r = 8000;
    s.position.set(Math.cos(theta) * Math.cos(phi) * r, Math.sin(phi) * r, Math.sin(theta) * Math.cos(phi) * r);
    const sc = 1600 + rand() * 2400;
    s.scale.set(sc, sc * (0.6 + rand() * 0.5), 1);
    scene.add(s);
  }
}

/* ============================== sun ============================== */
const sunNoise = new Noise(1234);
const sunTex = canvasTexture(1024, 512, paintSun(sunNoise, 1024, 512));
sunTex.anisotropy = maxAniso;
const SUN_R = 7;
const sunMesh = new THREE.Mesh(
  new THREE.SphereGeometry(SUN_R, 64, 48),
  new THREE.MeshBasicMaterial({ map: sunTex })
);
sunMesh.material.color.setRGB(1.9, 1.45, 0.95); // push above bloom threshold
sunMesh.userData.body = { ...SUN_INFO, isSun: true, viewRadius: SUN_R * 5, worldPos: new THREE.Vector3() };
scene.add(sunMesh);
{
  const glowTex = radialTexture([[0, 'rgba(255,220,150,0.9)'], [0.25, 'rgba(255,170,70,0.35)'], [0.6, 'rgba(255,130,40,0.08)'], [1, 'rgba(0,0,0,0)']]);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.8 }));
  glow.scale.set(58, 58, 1);
  scene.add(glow);
  const glow2 = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.2, color: 0xffc890 }));
  glow2.scale.set(120, 120, 1);
  scene.add(glow2);
}

/* ============================== planets ============================== */
const bodies = [];        // selectable bodies (planets + sun + moon)
const pickMeshes = [];    // raycast targets
const labelRoot = $('labels');
const orbitGroup = new THREE.Group();
scene.add(orbitGroup);

function makeLabel(body) {
  const el = document.createElement('div');
  el.className = 'lbl';
  el.textContent = body.name;
  labelRoot.appendChild(el);
  body.labelEl = el;
}

for (const p of PLANETS) {
  const noise = new Noise(p.key.length * 977 + p.a * 100 | 0);
  const tex = canvasTexture(p.key === 'earth' ? 1024 : 512, p.key === 'earth' ? 512 : 256, p.tex(noise));
  tex.anisotropy = maxAniso;
  const holder = new THREE.Group();
  const tiltG = new THREE.Group();
  tiltG.rotation.z = p.tilt * D2R;
  holder.add(tiltG);
  const mat = new THREE.MeshStandardMaterial({
    map: tex, roughness: 1, metalness: 0,
    emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.09,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(p.radius, 48, 32), mat);
  tiltG.add(mesh);
  let clouds = null;
  if (p.clouds) {
    const cTex = canvasTexture(1024, 512, paintClouds(new Noise(555), 1024, 512));
    clouds = new THREE.Mesh(
      new THREE.SphereGeometry(p.radius * 1.015, 48, 32),
      new THREE.MeshStandardMaterial({ map: cTex, transparent: true, roughness: 1, depthWrite: false, opacity: 0.9 })
    );
    tiltG.add(clouds);
  }
  if (p.rings) {
    const faint = p.rings === 'faint';
    const rIn = p.radius * (faint ? 1.5 : 1.28), rOut = p.radius * (faint ? 1.95 : 2.3);
    const rg = new THREE.RingGeometry(rIn, rOut, 160, 1);
    // remap uv radially so the 1D band texture maps inner->outer
    const pos = rg.attributes.position;
    const uv = rg.attributes.uv;
    const v3 = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v3.fromBufferAttribute(pos, i);
      uv.setXY(i, (v3.length() - rIn) / (rOut - rIn), 0.5);
    }
    const rTex = canvasTexture(512, 4, paintRings);
    const ring = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({
      map: rTex, side: THREE.DoubleSide, transparent: true, depthWrite: false,
      opacity: faint ? 0.3 : 1,
    }));
    ring.rotation.x = Math.PI / 2;
    tiltG.add(ring);
  }
  // orbit line
  const oMat = p.dashed
    ? new THREE.LineDashedMaterial({ color: p.color, transparent: true, opacity: 0.35, dashSize: 7, gapSize: 5 })
    : new THREE.LineBasicMaterial({ color: p.color, transparent: true, opacity: 0.26 });
  const oLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints(orbitCurve(p)), oMat);
  if (p.dashed) oLine.computeLineDistances();
  orbitGroup.add(oLine);

  const body = { ...p, holder, tiltG, mesh, clouds, orbitLine: oLine, orbitMat: oMat, isSun: false, worldPos: new THREE.Vector3(), spin: 0 };
  mesh.userData.body = body;
  pickMeshes.push(mesh);
  if (p.rings) { tiltG.children.forEach(c => { if (c !== mesh && c.material?.map) c.userData.body = body; }); }
  makeLabel(body);
  bodies.push(body);
  scene.add(holder);
}

/* ---- moon ---- */
const earthBody = bodies.find(b => b.key === 'earth');
{
  const moonNoise = new Noise(31337);
  const tex = canvasTexture(512, 256, paintRocky(moonNoise, 512, 256, { base: [148, 146, 142], dark: [88, 86, 84], light: [200, 198, 192], spots: true }));
  const moonHolder = new THREE.Group();
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.27, 32, 24), new THREE.MeshStandardMaterial({ map: tex, roughness: 1, metalness: 0, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.09 }));
  moonHolder.add(mesh);
  earthBody.holder.add(moonHolder);
  const moon = {
    ...MOON_INFO, holder: moonHolder, mesh, isMoon: true,
    worldPos: new THREE.Vector3(), spin: 0, viewRadius: 3.2,
    orbitR: 2.6, period: 27.322, incl: 5.145 * D2R,
  };
  mesh.userData.body = moon;
  pickMeshes.push(mesh);
  makeLabel(moon);
  bodies.push(moon);
  earthBody.moonHolder = moonHolder;
  earthBody.moon = moon;
}
sunMesh.userData.body.worldPos.set(0, 0, 0);
bodies.push(sunMesh.userData.body);
pickMeshes.push(sunMesh);
makeLabel(sunMesh.userData.body);

/* ---- asteroid belt ---- */
const BELT_N = 2400;
const beltData = [];
{
  const rand = mulberry32(2718);
  const pos = new Float32Array(BELT_N * 3);
  const col = new Float32Array(BELT_N * 3);
  for (let i = 0; i < BELT_N; i++) {
    // 2.05–3.35 AU with Kirkwood-ish thinning
    let a = 2.05 + rand() * 1.3;
    if (rand() < 0.5) a = 2.3 + rand() * 0.8;
    const ang0 = rand() * Math.PI * 2;
    const inc = (rand() - 0.5) * 0.10;
    const n = 2 * Math.PI / (365.25 * Math.pow(a, 1.5)); // rad/day
    beltData.push({ a, ang0, inc, n, r: a * AU });
    const b = 0.10 + rand() * 0.22;
    const warm = rand() < 0.3;
    col[i * 3] = b * (warm ? 1 : 0.85); col[i * 3 + 1] = b * 0.82; col[i * 3 + 2] = b * (warm ? 0.7 : 0.9);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  var beltPoints = new THREE.Points(g, new THREE.PointsMaterial({ size: 1.0, vertexColors: true, sizeAttenuation: false, transparent: true, opacity: 0.5, depthWrite: false }));
  scene.add(beltPoints);
}
function updateBelt(simDays) {
  const pos = beltPoints.geometry.attributes.position;
  for (let i = 0; i < BELT_N; i++) {
    const d = beltData[i];
    const ang = d.ang0 + d.n * simDays;
    pos.setXYZ(i, Math.cos(ang) * d.r, Math.sin(ang + d.ang0 * 3) * d.r * d.inc, -Math.sin(ang) * d.r);
  }
  pos.needsUpdate = true;
}

/* ============================== selection halo ============================== */
const halo = new THREE.Sprite(new THREE.SpriteMaterial({
  map: ringHaloTexture(), color: 0xf0b45e, transparent: true,
  blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, opacity: 0.9,
}));
halo.visible = false;
halo.renderOrder = 10;
scene.add(halo);

/* ============================== state & UI ============================== */
let simTimeMs = Date.now();
let paused = false;
let dir = 1;
let dps = 5; // days per second
let selected = null;
let followBody = null;
let hovered = null;
const lastFollowPos = new THREE.Vector3();
let labelsOn = true, orbitsOn = true, beltOn = true;

const speedEl = $('speed');
const speedRead = $('speed-read');
const SIM_MIN = Math.log10(1 / 86400);   // real-time
const SIM_MAX = Math.log10(3000);        // ~8 yr/s
function sliderToDps(v) { return Math.pow(10, SIM_MIN + (v / 1000) * (SIM_MAX - SIM_MIN)); }
function dpsToSlider(d) { return (Math.log10(d) - SIM_MIN) / (SIM_MAX - SIM_MIN) * 1000; }
function paintSlider() {
  speedEl.style.setProperty('--fill', (speedEl.value / 10) + '%');
}
function fmtDps(d) {
  const s = dir < 0 ? '−' : '';
  if (d < 1.3 / 86400) return s + 'real-time';
  if (d < 1 / 24) return s + Math.round(d * 1440) + ' min/s';
  if (d < 1) return s + (d * 24).toFixed(1) + ' hr/s';
  if (d < 7) return s + d.toFixed(1) + ' days/s';
  if (d < 28) return s + (d / 7).toFixed(1) + ' wk/s';
  if (d < 330) return s + (d / 30.44).toFixed(1) + ' mo/s';
  return s + (d / 365.25).toFixed(1) + ' yr/s';
}
function setDps(d, fromSlider) {
  dps = Math.min(3000, Math.max(1 / 86400, d));
  if (!fromSlider) speedEl.value = Math.round(dpsToSlider(dps));
  paintSlider();
  speedRead.textContent = fmtDps(dps);
  markPreset();
}
speedEl.addEventListener('input', () => setDps(sliderToDps(+speedEl.value), true));

/* presets */
const PRESETS = [
  ['real-time', 1 / 86400], ['1 d/s', 1], ['1 wk/s', 7], ['1 mo/s', 30.44], ['1 yr/s', 365.25],
];
const presetRoot = $('presets');
const presetBtns = PRESETS.map(([label, d]) => {
  const b = document.createElement('button');
  b.className = 'chip';
  b.textContent = label;
  b.addEventListener('click', () => setDps(d));
  presetRoot.appendChild(b);
  return { b, d };
});
function markPreset() {
  for (const { b, d } of presetBtns) {
    b.classList.toggle('active', Math.abs(Math.log10(dps / d)) < 0.01);
  }
}

$('b-play').addEventListener('click', togglePause);
function togglePause() {
  paused = !paused;
  $('b-play').textContent = paused ? '▶' : '❚❚';
  $('b-play').classList.toggle('active', paused);
  speedRead.textContent = paused ? 'paused' : fmtDps(dps);
}
$('b-dir').addEventListener('click', () => {
  dir *= -1;
  $('b-dir').classList.toggle('active', dir < 0);
  speedRead.textContent = paused ? 'paused' : fmtDps(dps);
});
$('b-now').addEventListener('click', () => {
  simTimeMs = Date.now();
  const el = $('sim-date');
  el.classList.add('flash');
  setTimeout(() => el.classList.remove('flash'), 500);
});

/* toggles */
$('t-orbits').addEventListener('change', e => { orbitsOn = e.target.checked; orbitGroup.visible = orbitsOn; });
$('t-labels').addEventListener('change', e => { labelsOn = e.target.checked; labelRoot.style.display = labelsOn ? '' : 'none'; });
$('t-belt').addEventListener('change', e => { beltOn = e.target.checked; beltPoints.visible = beltOn; });

/* view presets */
const VIEWS = {
  inner: new THREE.Vector3(0, 80, 190),
  system: new THREE.Vector3(0, 1300, 2500),
  top: new THREE.Vector3(0, 3000, 2),
};
document.querySelectorAll('.vbtn').forEach(b => {
  b.addEventListener('click', () => flyTo(() => VIEWS[b.dataset.view], () => new THREE.Vector3(0, 0, 0), 1.3));
});

/* ============================== camera tweens ============================== */
let tween = null;
function flyTo(posFn, targetFn, dur = 1.2) {
  tween = {
    t: 0, dur,
    fromPos: camera.position.clone(),
    fromTarget: controls.target.clone(),
    posFn, targetFn,
  };
  controls.enabled = false;
}
function stepTween(dt) {
  if (!tween) return;
  tween.t += dt;
  const k = Math.min(1, tween.t / tween.dur);
  const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
  camera.position.lerpVectors(tween.fromPos, tween.posFn(), e);
  controls.target.lerpVectors(tween.fromTarget, tween.targetFn(), e);
  if (k >= 1) {
    tween = null;
    controls.enabled = true;
    if (followBody) lastFollowPos.copy(followBody.worldPos);
  }
}

/* ============================== selection ============================== */
const card = $('card');
function fmtNum(n, d = 0) { return n.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d }); }
function select(body) {
  if (selected && selected.orbitMat) selected.orbitMat.opacity = selected.dashed ? 0.35 : 0.26;
  if (selected?.labelEl) selected.labelEl.classList.remove('sel');
  selected = body;
  body.labelEl?.classList.add('sel');
  if (body.orbitMat) body.orbitMat.opacity = body.dashed ? 0.9 : 0.85;
  $('c-name').textContent = body.name;
  const badge = $('c-badge');
  badge.textContent = body.type;
  badge.className = 'badge ' + body.badge;
  $('c-rad').textContent = fmtNum(body.realRadius) + ' km';
  $('c-grav').textContent = body.grav;
  $('c-fact').textContent = body.fact;
  if (body.static) {
    $('c-dist').textContent = body.static.dist;
    $('c-vel').textContent = body.static.vel;
    $('c-year').textContent = body.static.year;
    $('c-day').textContent = body.static.day;
  }
  updateCardLive();
  card.hidden = false;
  halo.visible = true;
  // fly to body
  const dist = body.viewRadius || Math.max(body.radius * 6, 8);
  const dirV = camera.position.clone().sub(body.worldPos);
  if (dirV.lengthSq() < 0.01) dirV.set(0, 0.4, 1);
  dirV.normalize();
  if (Math.abs(dirV.y) < 0.25) { dirV.y = 0.3; dirV.normalize(); }
  flyTo(
    () => body.worldPos.clone().add(dirV.clone().multiplyScalar(dist)),
    () => body.worldPos.clone(),
    1.2
  );
  followBody = body;
  updateFollowBtn();
}
function deselect() {
  if (selected?.orbitMat) selected.orbitMat.opacity = selected.dashed ? 0.35 : 0.26;
  selected?.labelEl?.classList.remove('sel');
  selected = null;
  followBody = null;
  halo.visible = false;
  card.hidden = true;
}
function updateFollowBtn() {
  const b = $('c-follow');
  b.textContent = followBody ? '● following' : '○ follow';
  b.classList.toggle('off', !followBody);
}
$('c-follow').addEventListener('click', () => {
  if (followBody) { followBody = null; }
  else if (selected) { followBody = selected; lastFollowPos.copy(selected.worldPos); }
  updateFollowBtn();
});
$('c-close').addEventListener('click', deselect);

function updateCardLive() {
  if (!selected || selected.static) return;
  const rAU = selected.lastR ?? selected.a;
  const rKm = rAU * KM_PER_AU, aKm = selected.a * KM_PER_AU;
  const v = Math.sqrt(GM_SUN * (2 / rKm - 1 / aKm));
  $('c-dist').textContent = `${rAU.toFixed(3)} AU · ${fmtNum(rKm / 1e6, 1)}M km`;
  $('c-vel').textContent = `${v.toFixed(2)} km/s`;
  const P = selected.P;
  $('c-year').textContent = P < 900 ? `${P.toFixed(1)} days` : `${(P / 365.25).toFixed(1)} years`;
  const dh = Math.abs(selected.dayH);
  $('c-day').textContent = dh < 48 ? `${dh.toFixed(1)} hours` : `${(dh / 24).toFixed(1)} days`;
}

/* ============================== picking ============================== */
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let downPos = null;
function setPointer(e) {
  pointer.x = (e.clientX / innerWidth) * 2 - 1;
  pointer.y = -(e.clientY / innerHeight) * 2 + 1;
}
function pickBody() {
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(pickMeshes, false);
  return hits.length ? hits[0].object.userData.body : null;
}
renderer.domElement.addEventListener('pointerdown', e => { downPos = [e.clientX, e.clientY]; });
renderer.domElement.addEventListener('pointerup', e => {
  if (!downPos) return;
  const moved = Math.hypot(e.clientX - downPos[0], e.clientY - downPos[1]);
  downPos = null;
  if (moved > 6) return;
  setPointer(e);
  const b = pickBody();
  if (b) select(b); else deselect();
});
let hoverPending = false;
renderer.domElement.addEventListener('pointermove', e => {
  if (hoverPending) return;
  hoverPending = true;
  requestAnimationFrame(() => {
    hoverPending = false;
    setPointer(e);
    const b = pickBody();
    if (b !== hovered) {
      hovered = b;
      renderer.domElement.style.cursor = b ? 'pointer' : '';
      if (hovered?.labelEl && hovered !== selected) hovered.labelEl.style.color = '#fff';
      bodies.forEach(x => { if (x.labelEl && x !== selected && x !== hovered) x.labelEl.style.color = ''; });
    }
  });
});

/* ============================== keyboard ============================== */
window.addEventListener('keydown', e => {
  if (e.target === speedEl && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) return;
  switch (e.key) {
    case ' ': e.preventDefault(); togglePause(); break;
    case 'ArrowRight': setDps(dps * 1.6); break;
    case 'ArrowLeft': setDps(dps / 1.6); break;
    case 'n': case 'N': $('b-now').click(); break;
    case 'o': case 'O': $('t-orbits').click(); break;
    case 'l': case 'L': $('t-labels').click(); break;
    case 'Escape': deselect(); break;
  }
});
// (toggles natively fire 'change' on label/input click — no extra sync needed)

/* ============================== HUD text ============================== */
const WD = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const MO = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const pad = n => String(n).padStart(2, '0');
let hudClock = 0;
function updateHUD(dt) {
  hudClock += dt;
  if (hudClock < 0.2) return;
  hudClock = 0;
  const d = new Date(simTimeMs);
  $('sim-date').textContent = `${WD[d.getUTCDay()]} ${pad(d.getUTCDate())} ${MO[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  $('sim-time').textContent = `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())} UT`;
  const diff = simTimeMs - Date.now();
  const ad = Math.abs(diff);
  let off = '';
  if (ad > 400 * DAY_MS) off = `${diff > 0 ? '▲' : '▼'} ${fmtNum(ad / (365.25 * DAY_MS), 1)} yr ${diff > 0 ? 'ahead' : 'behind'}`;
  else if (ad > 2 * DAY_MS) off = `${diff > 0 ? '▲' : '▼'} ${fmtNum(ad / DAY_MS, 0)} d ${diff > 0 ? 'ahead' : 'behind'}`;
  else if (ad > 3600e3) off = `${diff > 0 ? '▲' : '▼'} ${fmtNum(ad / 3600e3, 0)} hr ${diff > 0 ? 'ahead' : 'behind'}`;
  $('sim-off').textContent = off;
  // labels text (name + live distance)
  for (const b of bodies) {
    if (!b.labelEl) continue;
    if (b.lastR != null) b.labelEl.textContent = `${b.name} · ${b.lastR.toFixed(2)} AU`;
  }
  updateCardLive();
}

/* fps */
let fpsFrames = 0, fpsTime = 0;
function updateFPS(dt) {
  fpsFrames++; fpsTime += dt;
  if (fpsTime >= 0.5) {
    $('fps').textContent = Math.round(fpsFrames / fpsTime) + ' fps';
    fpsFrames = 0; fpsTime = 0;
  }
}

/* ============================== main loop ============================== */
const clock = new THREE.Clock();
const tmpV = new THREE.Vector3();
let booted = false;
let frameCount = 0;

function animate() {
  requestAnimationFrame(animate);
  frameCount++;
  const dt = Math.min(clock.getDelta(), 0.05);
  const simDays = (simTimeMs - J2000_MS) / DAY_MS;

  if (!paused) simTimeMs += dt * dps * dir * DAY_MS;

  // planets
  for (const b of bodies) {
    if (b.isSun || b.isMoon) continue;
    const r = keplerState(b, simDays, b.worldPos);
    b.lastR = r;
    b.holder.position.copy(b.worldPos);
    // spin (capped so high time-warp doesn't strobe)
    const wReal = (2 * Math.PI) / (b.dayH / 24); // rad per sim-day
    let step = wReal * dps * dir * dt;
    const cap = 2.2 * dt;
    if (step > cap) step = cap; if (step < -cap) step = -cap;
    b.spin += step;
    b.mesh.rotation.y = b.spin;
    if (b.clouds) b.clouds.rotation.y = b.spin * 1.15 + 0.4;
  }
  // moon
  {
    const m = earthBody.moon;
    const ang = 2 * Math.PI * simDays / m.period + 1.3;
    m.holder.position.set(
      Math.cos(ang) * m.orbitR,
      Math.sin(ang) * m.orbitR * Math.sin(m.incl) * 3,
      -Math.sin(ang) * m.orbitR * Math.cos(m.incl)
    );
    m.mesh.rotation.y = -ang; // tidally locked
    m.holder.getWorldPosition(m.worldPos);
  }
  sunMesh.rotation.y += dt * 0.02;
  if (beltOn) updateBelt(simDays);

  // halo pulse on selected
  if (selected && halo.visible) {
    halo.position.copy(selected.worldPos);
    const base = Math.max((selected.radius || SUN_R) * 3.4, 5);
    const s = base * (1 + 0.06 * Math.sin(clock.elapsedTime * 3));
    halo.scale.set(s, s, 1);
  }

  // follow
  if (followBody && !tween) {
    tmpV.copy(followBody.worldPos).sub(lastFollowPos);
    camera.position.add(tmpV);
    controls.target.copy(followBody.worldPos);
    lastFollowPos.copy(followBody.worldPos);
  }

  stepTween(dt);
  controls.update();

  // labels (greedy declutter: selected > sun > biggest first)
  if (labelsOn) {
    const h2 = innerHeight / 2, w2 = innerWidth / 2;
    const placed = [];
    const order = [...bodies].sort((x, y) => {
      const px = x === selected ? 2 : x.isSun ? 1 : 0;
      const py = y === selected ? 2 : y.isSun ? 1 : 0;
      if (px !== py) return py - px;
      return (y.radius || 0) - (x.radius || 0);
    });
    for (const b of order) {
      if (!b.labelEl) continue;
      tmpV.copy(b.worldPos); tmpV.y += (b.radius || SUN_R) * 1.9 + 0.6;
      tmpV.project(camera);
      const behind = tmpV.z > 1;
      const dist = camera.position.distanceTo(b.worldPos);
      const sx = tmpV.x * w2 + w2, sy = -tmpV.y * h2 + h2;
      const wLab = b.labelEl.textContent.length * 6.6 + 8;
      const box = { x0: sx - wLab / 2, x1: sx + wLab / 2, y0: sy - 26, y1: sy - 8 };
      const hit = placed.some(p => box.x0 < p.x1 && box.x1 > p.x0 && box.y0 < p.y1 && box.y1 > p.y0);
      if (behind || dist > 5200 || hit) { b.labelEl.style.display = 'none'; continue; }
      placed.push(box);
      b.labelEl.style.display = '';
      b.labelEl.style.transform = `translate(-50%,-100%) translate(${sx.toFixed(1)}px,${sy.toFixed(1)}px)`;
      b.labelEl.style.opacity = String(Math.min(1, 900 / dist) * 0.95);
    }
  }

  updateHUD(dt);
  updateFPS(dt);
  composer.render();

  if (!booted) {
    booted = true;
    window.__ORRERY.ready = true;
    setTimeout(() => $('boot').classList.add('gone'), 150);
    // gentle intro drift
    flyTo(() => new THREE.Vector3(0, 95, 235), () => new THREE.Vector3(0, 0, 0), 2.4);
  }
}

/* resize */
window.addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  composer.setSize(innerWidth, innerHeight);
});

/* debug hooks (used by headless verification) */
window.__ORRERY = {
  ready: false,
  errors,
  select(key) { const b = bodies.find(x => x.key === key); if (b) select(b); return !!b; },
  speed(d) { setDps(d); return dps; },
  state() { return { simTimeMs, dps, paused, dir, selected: selected?.key ?? null, follow: followBody?.key ?? null, frames: frameCount, vis: document.visibilityState }; },
  bodyPos(key) { const b = bodies.find(x => x.key === key); return b ? b.worldPos.toArray() : null; },
};

setDps(5);
updateBelt((simTimeMs - J2000_MS) / DAY_MS);
updateHUD(1); // paint clock immediately, don't wait for first throttled frame
setTimeout(() => $('hint').classList.add('gone'), 12000);
animate();