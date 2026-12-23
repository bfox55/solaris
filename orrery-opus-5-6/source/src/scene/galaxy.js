// Spiral galaxies as volumes: a ray march through a disc, bar, arms and dust, plus resolved stars.
//
// Arms are density waves. Stars and gas orbit at the real, nearly flat rotation speed and light up
// as they pass through the arm pattern, which turns at its own rate, so the spiral never winds up.
import * as THREE from 'three';

/** Tileable value-noise texture: R broad warp, G cloud detail, B filaments, A fine grain. */
function noiseTexture(size = 512) {
  let seed = 1234; const rnd = () => ((seed = (seed * 48271) % 2147483647) & 0xffff) / 0xffff;
  const layer = (period, octaves, ridged) => {
    const out = new Float32Array(size * size);
    let amp = 1, total = 0;
    for (let o = 0; o < octaves; o++, period *= 2, amp *= 0.55) {
      const lat = Float32Array.from({ length: period * period }, rnd);
      total += amp;
      for (let y = 0; y < size; y++) {
        const fy = (y / size) * period, iy = Math.floor(fy), ty = fy - iy, sy = ty * ty * (3 - 2 * ty), r0 = iy * period, r1 = ((iy + 1) % period) * period;
        for (let x = 0; x < size; x++) {
          const fx = (x / size) * period, ix = Math.floor(fx), tx = fx - ix, sx = tx * tx * (3 - 2 * tx), jx = (ix + 1) % period;
          const v = (lat[r0 + ix] * (1 - sx) + lat[r0 + jx] * sx) * (1 - sy) + (lat[r1 + ix] * (1 - sx) + lat[r1 + jx] * sx) * sy;
          out[y * size + x] += amp * (ridged ? 1 - Math.abs(2 * v - 1) : v);
        }
      }
    }
    for (let i = 0; i < out.length; i++) out[i] /= total;
    return out;
  };
  const L = [layer(4, 3, false), layer(8, 5, false), layer(8, 5, true), layer(48, 3, false)];
  const px = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) for (let k = 0; k < 4; k++) px[i * 4 + k] = L[k][i] * 255;
  const t = new THREE.DataTexture(px, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
let noise = null;

// Shared by the volume and the star points. p is in units of the disc scale (10 kly for the Milky Way).
const ARMS = /* glsl */ `
  uniform float uPattern, uPitch, uBar, uMinor;
  float armPhase(float r, float th) { return th - uPattern - log(max(r, uBar) / uBar) / uPitch; }
  float armAt(float ph, float r, float width) {
    float d = abs(mod(ph + 1.5707963, 3.14159265) - 1.5707963);
    float perp = max(r, 0.35) * d * uPitch / sqrt(1.0 + uPitch * uPitch);
    return exp(-perp * perp / (2.0 * width * width));
  }
`;

const VOLUME_VERT = /* glsl */ `varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const VOLUME_FRAG = /* glsl */ `
  ${ARMS}
  uniform sampler2D uNoise; uniform vec3 uCam; uniform vec2 uHalf; uniform float uOpacity, uBulge, uGas, uSeed, uSteps;
  varying vec3 vP;
  float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }

  void sampleAt(vec3 p, out vec3 glow, out float dust) {
    glow = vec3(0.0); dust = 0.0;
    float r = length(p.xz), th = atan(-p.z, p.x), z = abs(p.y);
    float edge = 1.0 - smoothstep(uHalf.x * 0.62, uHalf.x * 0.97, r);
    if (edge <= 0.0) return;
    // Structure turns with the arm pattern.
    float c = cos(uPattern), s = sin(uPattern);
    vec2 q = vec2(p.x * c - p.z * s, p.x * s + p.z * c);
    vec4 n = texture2D(uNoise, q * 0.115 + uSeed);
    vec4 m = texture2D(uNoise, q * 0.37 + uSeed * 1.7 + p.y * vec2(0.9, 0.6));
    vec4 f = texture2D(uNoise, q * 1.31 + uSeed * 2.3 + p.y * vec2(1.9, -1.3));
    float ph = armPhase(r, th) + (n.r - 0.5) * 1.15 + (m.g - 0.5) * 0.42 + (f.g - 0.5) * 0.12;
    float major = armAt(ph, r, 0.17 + 0.03 * r), minor = armAt(ph + 1.5707963, r, 0.12 + 0.02 * r) * uMinor;
    float arm = max(major, minor) * smoothstep(uBar * 0.55, uBar * 1.15, r);
    float disc = exp(-r / 1.45) * edge;
    float clouds = (0.35 + 1.5 * n.g * n.g + 1.3 * (m.g - 0.4)) * (0.35 + 1.5 * f.g * f.g + 0.6 * f.b);

    float thin = 2.0 * exp(-z / 0.026), thick = exp(-z / 0.13);
    vec3 old = vec3(1.0, 0.72, 0.46) * disc * thick * 0.95;
    vec3 young = vec3(0.42, 0.62, 1.0) * arm * max(0.0, clouds) * thin * (0.35 + disc * 2.2) * edge * 1.25 * uGas;
    float knots = smoothstep(0.6, 0.86, m.g * 0.62 + f.g * 0.42 + 0.2 * n.b - 0.06) * arm;
    vec3 nebulae = vec3(1.0, 0.24, 0.36) * knots * thin * (0.25 + disc) * edge * 1.5 * uGas;

    // The bar and central bulge.
    float bar = exp(-length(vec3(q.x / (uBar * 0.55), p.y / 0.15, q.y / (uBar * 0.24))) * 1.9);
    float core = exp(-length(vec3(p.x, p.y * 1.35, p.z)) / (0.105 * uBulge));
    vec3 centre = (vec3(1.0, 0.7, 0.42) * bar * 1.9 + vec3(1.0, 0.82, 0.6) * core * 5.0) * uBulge;
    glow = old + young + nebulae + centre;

    // Dust hugs the inner edge of each arm and the leading side of the bar.
    float lane = armAt(ph - 0.3, r, 0.085 + 0.012 * r) + armAt(ph + 1.27, r, 0.07) * uMinor * 0.8;
    float web = smoothstep(0.5, 0.86, m.b * 0.5 + n.b * 0.3 + f.b * 0.32);
    dust = (lane * (0.35 + 1.3 * web) + web * 0.7) * exp(-z / 0.02) * smoothstep(0.12, 0.42, r) * edge * exp(-r / 3.2) * 6.0 * uGas;
  }

  void main() {
    vec3 d = normalize(vP - uCam);
    // Clip the ray to a flat cylinder around the disc.
    vec2 ty = (vec2(-uHalf.y, uHalf.y) - uCam.y) / (abs(d.y) < 1e-5 ? 1e-5 : d.y);
    float t0 = max(0.0, min(ty.x, ty.y)), t1 = max(ty.x, ty.y);
    float A = dot(d.xz, d.xz), B = dot(uCam.xz, d.xz), C = dot(uCam.xz, uCam.xz) - uHalf.x * uHalf.x, D = B * B - A * C;
    if (D <= 0.0) discard;
    D = sqrt(D); t0 = max(t0, (-B - D) / A); t1 = min(t1, (-B + D) / A);
    if (t1 <= t0) discard;
    float j = ign(gl_FragCoord.xy);
    vec3 sum = vec3(0.0), T = vec3(1.0);
    // Spend samples near the mid-plane, or near the core when the disc is seen edge-on.
    float steep = smoothstep(0.03, 0.3, abs(d.y)), span = clamp(0.045 / max(abs(d.y), 1e-3), 0.045, 1.4);
    float mid = clamp(mix(-dot(uCam, d), -uCam.y / (abs(d.y) < 1e-5 ? 1e-5 : d.y), steep), t0, t1);
    float a0 = asinh((t0 - mid) / span), a1 = asinh((t1 - mid) / span), prev = t0;
    for (float i = 0.0; i < 64.0; i++) {
      if (i >= uSteps) break;
      float t = mid + span * sinh(mix(a0, a1, (i + 0.15 + 0.85 * j) / uSteps));
      t = clamp(t, t0, t1);
      float ds = t - prev; prev = t;
      vec3 g; float k; sampleAt(uCam + d * t, g, k);
      T *= exp(-k * ds * vec3(4.2, 6.0, 8.4));
      sum += T * g * ds;
    }
    float alpha = 1.0 - (T.r + T.g + T.b) / 3.0;
    gl_FragColor = vec4(sum * 2.1, alpha) * uOpacity;
  }
`;

const STAR_VERT = /* glsl */ `
  ${ARMS}
  attribute vec4 orbit; attribute vec3 tint; attribute float lum;
  uniform float uTime, uPx, uOpacity, uSpan, uTurn; varying vec3 vColor;
  void main() {
    // orbit = radius, angle, height, kind (0 disc, 1 young, 2 bulge)
    float r = orbit.x, speed = uTurn / max(r, 0.25);
    float th = orbit.y - speed * uTime;
    vec3 p = vec3(r * cos(th), orbit.z, -r * sin(th));
    float ph = armPhase(r, th);
    float arm = max(armAt(ph, r, 0.2 + 0.03 * r), armAt(ph + 1.5707963, r, 0.14) * uMinor);
    float on = orbit.w > 1.5 ? 1.0 : orbit.w > 0.5 ? arm * arm : 0.22 + 0.78 * arm;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float near = clamp(uSpan / -mv.z, 0.0, 3.0);
    vColor = tint * lum * on * uOpacity * min(1.0, 0.25 + near * 0.6);
    gl_PointSize = clamp((1.0 + lum * 0.9) * (0.6 + 0.6 * near), 1.0, 5.0) * uPx;
    if (on * lum * uOpacity < 0.01) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }
`;
const STAR_FRAG = /* glsl */ `varying vec3 vColor; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vColor * pow(max(0.0, 1.0 - d), 1.6), 1.0); }`;

export class SpiralGalaxy {
  /**
   * scale: kly per disc unit. basis: rotation from disc axes (Y = spin axis) to scene axes.
   * centre: kly from the Sun, scene axes.
   */
  constructor({ scale = 10, basis, centre, stars = 0, pitch = 0.225, bar = 1.35, minor = 0.6, bulge = 1, gas = 1, angle = 0, pattern = 0.03, turn = 0.0767, seed = 0, brightness = 1 }) {
    noise ??= noiseTexture();
    Object.assign(this, { scale, centre, angle, pattern, brightness });
    this.half = new THREE.Vector2(5.4, 0.55);
    this.group = new THREE.Group();
    this.group.quaternion.setFromRotationMatrix(basis);
    this.group.scale.setScalar(scale);
    this.inverse = this.group.quaternion.clone().invert();
    const arms = { uPattern: { value: angle }, uPitch: { value: pitch }, uBar: { value: bar }, uMinor: { value: minor } };
    this.uniforms = { ...arms, uNoise: { value: noise }, uCam: { value: new THREE.Vector3() }, uHalf: { value: this.half }, uOpacity: { value: 1 }, uBulge: { value: bulge }, uGas: { value: gas }, uSeed: { value: seed }, uSteps: { value: 44 } };
    const common = { transparent: true, depthTest: false, depthWrite: false };
    this.volume = new THREE.Mesh(new THREE.CylinderGeometry(this.half.x, this.half.x, this.half.y * 2, 64, 1), new THREE.ShaderMaterial({
      vertexShader: VOLUME_VERT, fragmentShader: VOLUME_FRAG, uniforms: this.uniforms, side: THREE.BackSide, ...common,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }));
    this.group.add(this.volume);
    if (stars) this.addStars(stars, { ...arms, turn });
  }

  addStars(count, { turn, ...arms }) {
    let seed = 99; const rnd = () => ((seed = (seed * 48271) % 2147483647) - 1) / 2147483646;
    const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(Math.PI * 2 * rnd());
    const orbit = new Float32Array(count * 4), tint = new Float32Array(count * 3), lum = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const u = rnd(), kind = u < 0.5 ? 0 : u < 0.86 ? 1 : 2;
      let r; do r = kind === 2 ? Math.abs(gauss()) * 0.55 : -Math.log(1 - rnd()) * (kind ? 1.9 : 1.5) + 0.2; while (r > 5.1);
      const h = kind === 2 ? gauss() * 0.16 * Math.exp(-r) : gauss() * (kind ? 0.025 : 0.07);
      orbit.set([r, rnd() * Math.PI * 2, h, kind], i * 4);
      const w = rnd();
      tint.set(kind === 1 ? (w < 0.12 ? [1, 0.42, 0.5] : [0.55 + 0.2 * w, 0.72 + 0.12 * w, 1]) : [1, 0.7 + 0.2 * w, 0.42 + 0.35 * w], i * 3);
      lum[i] = 0.16 + 0.95 * Math.pow(rnd(), 7) * (kind === 1 ? 1.7 : 1) + (kind === 1 ? 0.1 : 0);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    g.setAttribute('orbit', new THREE.BufferAttribute(orbit, 4)); g.setAttribute('tint', new THREE.BufferAttribute(tint, 3)); g.setAttribute('lum', new THREE.BufferAttribute(lum, 1));
    this.starUniforms = { ...arms, uTime: { value: 0 }, uTurn: { value: turn }, uPx: { value: 1 }, uOpacity: { value: 1 }, uSpan: { value: 9 } };
    this.stars = new THREE.Points(g, new THREE.ShaderMaterial({ vertexShader: STAR_VERT, fragmentShader: STAR_FRAG, uniforms: this.starUniforms, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.stars.frustumCulled = false; this.stars.renderOrder = 1;
    this.group.add(this.stars);
  }

  /** `eye` is the camera in kly from the Sun; `myr` the time in millions of years. */
  update({ eye, myr, px, opacity, steps, centre = this.centre }) {
    this.group.visible = opacity > 0.003;
    if (!this.group.visible) return;
    this.group.position.copy(centre).sub(eye);
    const cam = this.uniforms.uCam.value.copy(this.group.position).negate().applyQuaternion(this.inverse).divideScalar(this.scale);
    this.uniforms.uPattern.value = this.angle - this.pattern * myr;
    this.uniforms.uOpacity.value = opacity * this.brightness;
    // Distant galaxies cover few pixels and need fewer samples.
    this.uniforms.uSteps.value = Math.round(steps * Math.min(1, Math.max(0.4, 22 / cam.length())));
    if (this.stars) {
      this.starUniforms.uTime.value = myr; this.starUniforms.uPx.value = px;
      this.starUniforms.uOpacity.value = opacity * Math.min(1, 26 / cam.length());
      this.stars.visible = this.starUniforms.uOpacity.value > 0.02;
    }
  }
}
