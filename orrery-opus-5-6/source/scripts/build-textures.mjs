// Turns raw planet imagery into web-sized textures.
// Usage: node scripts/build-textures.mjs <raw-dir>
import { execFileSync } from 'node:child_process';
import { mkdirSync, statSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

sharp.cache(false);
const RAW = path.resolve(process.argv[2] ?? '');
const OUT = path.resolve(import.meta.dirname, '../public/textures');
mkdirSync(OUT, { recursive: true });

const open = (dir, file) => sharp(path.join(RAW, dir, file), { limitInputPixels: false });
const report = (name) => console.log(name.padEnd(22), (statSync(path.join(OUT, name)).size / 1024).toFixed(0) + ' KB');

async function pixels(img, w, h) {
  const { data } = await img.resize(w, h, { fit: 'fill' }).toColourspace('srgb').removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return data;
}

const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const clamp8 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);

/** Per-pixel grade: saturation, tint, contrast about a pivot, gain, optional luminance ramp. */
function grade(px, { sat = 1, tint = [1, 1, 1], contrast = 1, pivot = 128, gain = 1, ramp = null }) {
  for (let i = 0; i < px.length; i += 3) {
    let r = px[i], g = px[i + 1], b = px[i + 2];
    const l = lum(r, g, b);
    if (ramp) {
      const t = (l / 255) * (ramp.length - 1);
      const k = Math.min(ramp.length - 2, Math.floor(t));
      const f = t - k;
      r = ramp[k][0] + (ramp[k + 1][0] - ramp[k][0]) * f;
      g = ramp[k][1] + (ramp[k + 1][1] - ramp[k][1]) * f;
      b = ramp[k][2] + (ramp[k + 1][2] - ramp[k][2]) * f;
    } else {
      r = l + (r - l) * sat; g = l + (g - l) * sat; b = l + (b - l) * sat;
    }
    px[i] = clamp8(((r - pivot) * contrast + pivot) * gain * tint[0]);
    px[i + 1] = clamp8(((g - pivot) * contrast + pivot) * gain * tint[1]);
    px[i + 2] = clamp8(((b - pivot) * contrast + pivot) * gain * tint[2]);
  }
  return px;
}

/**
 * Spacecraft never saw parts of some moons; those areas arrive as flat black or white.
 * Fill them with terrain reflected about the edge of coverage (`side`), or from the
 * opposite hemisphere for small holes, feathered at the seam.
 */
async function fillGaps(px, w, h, { gap, side = null, reach = 1, shift = 0.37, fade = 0 }) {
  const n = w * h;
  const mask = Buffer.alloc(n);
  for (let i = 0; i < n; i++) {
    const r = px[i * 3], g = px[i * 3 + 1], b = px[i * 3 + 2];
    mask[i] = (gap === 'black' ? Math.max(r, g, b) <= 10 : Math.min(r, g, b) >= 236) ? 0 : 255;
  }
  // Blur, then push the threshold inward so the feather sits entirely on real data.
  const soft = await sharp(mask, { raw: { width: w, height: h, channels: 1 } }).blur(w / 110).extractChannel(0).raw().toBuffer();
  const weight = new Float32Array(n);
  let mr = 0, mg = 0, mb = 0, m = 0;
  for (let i = 0; i < n; i++) {
    const t = Math.min(1, Math.max(0, (soft[i] / 255 - 0.62) / 0.36));
    weight[i] = t * t * (3 - 2 * t);
    if (weight[i] > 0.99) { mr += px[i * 3]; mg += px[i * 3 + 1]; mb += px[i * 3 + 2]; m++; }
  }
  const mean = [mr / m, mg / m, mb / m];
  const src = Buffer.from(px);

  // Edge of real coverage for each column, smoothed so reflections do not streak.
  const fromTop = gap === 'black' && side === 'top';
  const edge = new Float32Array(w);
  for (let x = 0; x < w; x++) {
    let y = fromTop ? 0 : h - 1;
    const step = fromTop ? 1 : -1;
    while (y >= 0 && y < h && weight[y * w + x] < 0.98) y += step;
    edge[x] = Math.min(h - 1, Math.max(0, y));
  }
  const span = Math.round(w / 28);
  const smooth = edge.map((_, x) => {
    let sum = 0;
    for (let k = -span; k <= span; k++) sum += edge[(x + k + w) % w];
    return sum / (2 * span + 1);
  });

  const at = (x, y) => Math.min(h - 1, Math.max(0, Math.round(y))) * w + ((Math.round(x) % w) + w) % w;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x, k = weight[i];
      if (k >= 1) continue;
      let spots;
      if (side) {
        const yb = smooth[x];
        const depth = Math.abs(y - yb);
        const room = side === 'top' ? h - yb : yb;
        const gapSize = Math.max(1, side === 'top' ? yb : h - yb);
        const dir = side === 'top' ? 1 : -1;
        const stretch = Math.min(1, (room * 0.92) / gapSize);
        spots = [
          at(x + depth * shift, yb + dir * depth * stretch),
          at(x + w * 0.31, yb + dir * (depth * stretch * 0.7 + h * 0.06)),
          at(x + w * 0.57, yb + dir * (depth * stretch * 0.5 + h * 0.12)),
        ];
      } else {
        const v = (y + 0.5) / h - 0.5;
        spots = [at(x + shift * w, (0.5 - v * reach) * h), at(x + (shift + 0.31) * w, (0.5 - v * reach * 0.55) * h)];
      }
      const away = side ? Math.min(1, Math.abs(y - smooth[x]) / (h * 0.3)) * fade : 0;
      for (let c = 0; c < 3; c++) {
        let left = 1, fill = 0;
        for (const j of spots) { fill += left * weight[j] * src[j * 3 + c]; left *= 1 - weight[j]; }
        fill += left * mean[c];
        fill += (mean[c] - fill) * away;
        px[i * 3 + c] = src[i * 3 + c] * k + fill * (1 - k);
      }
    }
  }
  return px;
}

/** Some mosaics do not match where their left and right edges meet; ease both toward a common value. */
function closeSeam(px, w, h) {
  const reach = Math.round(w * 0.045);
  for (let y = 0; y < h; y++) for (let c = 0; c < 3; c++) {
    let l = 0, r = 0;
    for (let k = 0; k < 6; k++) { l += px[(y * w + k) * 3 + c]; r += px[(y * w + w - 1 - k) * 3 + c]; }
    const half = (r - l) / 12;
    for (let k = 0; k < reach; k++) {
      const t = 1 - k / reach, f = half * t * t * (3 - 2 * t), a = (y * w + k) * 3 + c, b = (y * w + w - 1 - k) * 3 + c;
      px[a] = clamp8(px[a] + f); px[b] = clamp8(px[b] - f);
    }
  }
}

async function surface(name, dir, file, w, { gaps, seam, quality = 84, ...g } = {}) {
  const h = w / 2;
  let px = await pixels(open(dir, file), w, h);
  if (gaps) px = await fillGaps(px, w, h, gaps);
  if (seam) closeSeam(px, w, h);
  if (Object.keys(g).length) grade(px, g);
  await sharp(px, { raw: { width: w, height: h, channels: 3 } }).webp({ quality, effort: 5 }).toFile(path.join(OUT, `${name}.webp`));
  report(`${name}.webp`);
}

// Planets. Grades pull the source maps toward true-colour spacecraft imagery.
await surface('mercury', 'sss-8k_mercury', '8k_mercury.jpg', 4096, { tint: [1.04, 1.0, 0.94], contrast: 1.12, quality: 80 });
await surface('venus', 'sss-4k_venus_atmosphere', '4k_venus_atmosphere.jpg', 2048, { sat: 0.62, contrast: 0.8, gain: 1.12 });
await surface('earth', 'sss-8k_earth_daymap', '8k_earth_daymap.jpg', 4096, { sat: 0.86, quality: 88 });
await surface('moon', 'sss-8k_moon', '8k_moon.jpg', 4096, { sat: 0.35, contrast: 1.12, gain: 0.94, quality: 82 });
await surface('mars', 'sss-8k_mars', '8k_mars.jpg', 4096, { sat: 0.62, tint: [1.02, 1.04, 0.98], gain: 1.08, quality: 82 });
await surface('jupiter', 'sss-8k_jupiter', '8k_jupiter.jpg', 4096, { sat: 1.08, contrast: 1.06, quality: 88 });
await surface('saturn', 'sss-8k_saturn', '8k_saturn.jpg', 2048, { sat: 0.95 });
await surface('uranus', 'sss-2k_uranus', '2k_uranus.jpg', 1024, { sat: 0.85 });
await surface('neptune', 'sss-2k_neptune', '2k_neptune.jpg', 2048, { sat: 0.5, tint: [1.0, 1.22, 1.12], gain: 1.3 });
await surface('pluto', 'pia-pluto', 'pluto.jpg', 2048, {
  gaps: { gap: 'black', side: 'bottom', fade: 0.75 },
  ramp: [[24, 12, 8], [84, 48, 34], [150, 112, 86], [208, 184, 156], [240, 228, 210], [255, 250, 240]],
});
await surface('ceres', 'sss-4k_ceres_fictional', '4k_ceres_fictional.jpg', 2048, { sat: 0.3, gain: 0.72 });
await surface('eris', 'sss-4k_eris_fictional', '4k_eris_fictional.jpg', 2048, { sat: 0.4 });
await surface('haumea', 'sss-4k_haumea_fictional', '4k_haumea_fictional.jpg', 2048);
await surface('makemake', 'sss-4k_makemake_fictional', '4k_makemake_fictional.jpg', 2048, { sat: 0.65 });

// Moons.
const W = 2048;
await surface('phobos', 'nasa-phobos', 'phobos.jpg', 1440, { seam: true, tint: [1.04, 0.95, 0.88], gain: 0.8 });
await surface('deimos', 'nasa-deimos', 'deimos.jpg', 1440, { seam: true, tint: [1.06, 0.97, 0.86], gain: 0.85 });
await surface('io', 'nasa-io', 'io.jpg', 1440, { gaps: { gap: 'black' }, seam: true, sat: 0.8, gain: 1.16 });
await surface('europa', 'nasa-europa', 'europa.jpg', 1440, { seam: true, ramp: [[70, 44, 30], [142, 104, 78], [196, 168, 140], [232, 220, 202], [250, 247, 240]] });
await surface('ganymede', 'nasa-ganymede', 'ganymede.jpg', 1440, { seam: true, tint: [1.0, 0.94, 0.86], contrast: 1.05, gain: 0.88 });
await surface('callisto', 'nasa-callisto', 'callisto.jpg', 1440, { gaps: { gap: 'white', reach: 0.6 }, seam: true, tint: [1.0, 0.91, 0.8], gain: 0.72 });
for (const [id, opt] of Object.entries({
  mimas: { sat: 0.25 }, enceladus: { sat: 0.55, gain: 1.35 }, tethys: { sat: 0.25, gain: 1.15 },
  dione: { sat: 0.25 }, rhea: { sat: 0.25 }, iapetus: { sat: 0.8 },
})) await surface(id, `pia-${id}`, `${id}.jpg`, W, opt);
for (const id of ['miranda', 'ariel', 'umbriel', 'titania', 'oberon']) {
  const gain = { miranda: 1.25, ariel: 1.35, umbriel: 0.8, titania: 1.15, oberon: 1.0 }[id];
  await surface(id, `nasa-${id}`, `${id}.jpg`, 1440, { gaps: { gap: 'black', side: 'top' }, seam: true, tint: [1.0, 0.97, 0.94], gain });
}
await surface('triton', 'pia-triton', 'triton.jpg', W, { gaps: { gap: 'black', side: 'top', fade: 0.3 }, sat: 0.3, tint: [1.05, 0.98, 0.95] });
await surface('charon', 'pia-charon', 'charon.jpg', W, { gaps: { gap: 'black', side: 'bottom', fade: 0.2 }, tint: [1.0, 0.95, 0.9], gain: 1.05 });

// Earth packed channels: R clouds, G ocean mask, B city lights.
{
  const w = 4096, h = 2048;
  const clouds = await pixels(open('sss-8k_earth_clouds', '8k_earth_clouds.jpg'), w, h);
  const ocean = await pixels(open('sss-8k_earth_specular_map', '8k_earth_specular_map.tif'), w, h);
  const night = await pixels(open('sss-8k_earth_nightmap', '8k_earth_nightmap.jpg'), w, h);
  const px = Buffer.alloc(w * h * 3);
  for (let i = 0; i < w * h; i++) {
    px[i * 3] = clouds[i * 3];
    px[i * 3 + 1] = ocean[i * 3];
    // Moonlit land is bluish; lights are warm. Red minus blue isolates the lights.
    px[i * 3 + 2] = clamp8((night[i * 3] - night[i * 3 + 2] * 0.55 - 6) * 1.35);
  }
  await sharp(px, { raw: { width: w, height: h, channels: 3 } }).jpeg({ quality: 86, chromaSubsampling: '4:4:4', mozjpeg: true }).toFile(path.join(OUT, 'earth-aux.jpg'));
  report('earth-aux.jpg');
}

// Saturn's rings: one radial strip, colour + opacity.
await open('sss-8k_saturn_ring_alpha', '8k_saturn_ring_alpha.png').extract({ left: 0, top: 240, width: 8192, height: 8 })
  .resize(4096, 4, { fit: 'fill' }).png({ compressionLevel: 9 }).toFile(path.join(OUT, 'saturn-rings.png'));
report('saturn-rings.png');

// Milky Way panorama: linear EXR to sRGB, with the grain floor removed.
{
  const tmp = path.join(RAW, 'svs-milkyway', 'milkyway-16.png');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-apply_trc', 'iec61966_2_1', '-i', path.join(RAW, 'svs-milkyway', 'milkyway.exr'), '-pix_fmt', 'rgb48be', tmp]);
  await sharp(tmp).median(3).linear(1.22, -20).jpeg({ quality: 88, chromaSubsampling: '4:4:4', mozjpeg: true }).toFile(path.join(OUT, 'milkyway.jpg'));
  report('milkyway.jpg');
}
