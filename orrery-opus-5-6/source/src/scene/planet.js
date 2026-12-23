// Planet and moon rendering: surface, atmosphere, rings.
// Shading happens in the body's own axes with the planet radius as the unit of length, so
// eclipse shadows use real proportions even when the scene is drawn enlarged.
import * as THREE from 'three';
import { AU_KM } from '../sim/constants.js';
import { loadTexture } from './textures.js';

const SUN_AU = 695700 / AU_KM;
const MAX_OCCLUDERS = 4;

const COMMON = /* glsl */ `
  const float PI = 3.14159265;
  float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
`;

const SURFACE_VERT = /* glsl */ `
  varying vec3 vQ; varying vec2 vUv;
  void main() { vQ = position; vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;

const SURFACE_FRAG = /* glsl */ `
  ${COMMON}
  uniform sampler2D uMap; uniform float uHasMap; uniform vec3 uBase; uniform vec2 uTexel;
  uniform vec3 uSun, uCam, uShape;
  uniform float uBump, uSoft, uGas, uBlur, uFade, uSunSize, uExposure;
  uniform vec4 uOcc[${MAX_OCCLUDERS}];
  uniform vec3 uUmbra;
  #ifdef RINGS
    uniform sampler2D uRingMap; uniform vec2 uRingSpan;
  #endif
  #ifdef EARTH
    uniform sampler2D uAux; uniform float uCloudShift;
  #endif
  varying vec3 vQ; varying vec2 vUv;

  // Average along the direction of spin when a frame covers many degrees of rotation.
  vec3 spun(sampler2D map, vec2 uv) {
    if (uBlur < 0.004) return texture2D(map, uv).rgb;
    vec3 sum = vec3(0.0);
    float j = ign(gl_FragCoord.xy);
    for (int i = 0; i < 12; i++) sum += texture2D(map, uv + vec2(((float(i) + j) / 12.0 - 0.5) * uBlur, 0.0), 1.0).rgb;
    return sum / 12.0;
  }
  float luma(vec3 c) { return dot(c, vec3(0.3, 0.6, 0.1)); }

  void main() {
    if (uFade < 0.999 && ign(gl_FragCoord.xy) > uFade) discard;
    vec3 q = normalize(vQ);
    vec3 P = q * uShape;
    vec3 N = normalize(q / uShape);
    vec3 V = normalize(uCam - P);
    vec3 albedo = uHasMap > 0.5 ? spun(uMap, vUv) : uBase;
    float cosLat = max(0.08, sqrt(1.0 - q.y * q.y));
    vec3 E = normalize(vec3(q.z, 0.0, -q.x) + vec3(1e-6, 0.0, 0.0));
    vec3 NN = cross(q, E);

    // The maps double as rough height fields: brightness gradients tilt the normal.
    float detail = 1.0 - smoothstep(0.004, 0.08, uBlur);
    if (uBump > 0.0 && uHasMap > 0.5 && detail > 0.0) {
      vec2 st = max(uTexel, fwidth(vUv) * 0.75);
      st.x = min(st.x, 0.01);
      float h0 = luma(texture2D(uMap, vUv).rgb);
      float hx = luma(texture2D(uMap, vUv + vec2(st.x, 0.0)).rgb) - h0;
      float hy = luma(texture2D(uMap, vUv + vec2(0.0, st.y)).rgb) - h0;
      float k = uBump * 0.011 * detail;
      N = normalize(N - k * (E * hx / (st.x * 2.0 * PI * cosLat) * 2.0 + NN * hy / (st.y * PI) * 2.0));
    }

    float raw = dot(N, uSun);
    float geo = dot(normalize(q / uShape), uSun);
    float mu = max(0.0, dot(N, V));
    float day = smoothstep(-uSoft, uSoft + 0.02, geo) * max(0.0, (raw + uSoft) / (1.0 + uSoft));

    // Airless regolith backscatters, so a full moon looks flat rather than ball-shaded.
    float lunar = 1.35 * day / max(0.12, day + mu);
    float lit = mix(day, lunar * smoothstep(0.0, 0.12, day), (1.0 - step(0.01, uSoft)) * 0.55);

    // Eclipses: how much of the Sun's disc each moon or planet covers from this point.
    float eclipse = 1.0, umbra = 0.0;
    for (int i = 0; i < ${MAX_OCCLUDERS}; i++) {
      if (uOcc[i].w <= 0.0) continue;
      vec3 D = uOcc[i].xyz - P; float dist = length(D); D /= dist;
      if (dot(D, uSun) <= 0.0) continue;
      float a = uOcc[i].w / dist, sep = length(cross(D, uSun));
      float cover = min(1.0, (a * a) / (uSunSize * uSunSize));
      float c = cover * (1.0 - smoothstep(abs(a - uSunSize) * 0.999, a + uSunSize, sep));
      eclipse *= 1.0 - c; umbra = max(umbra, c * step(1.5, uOcc[i].w));
    }
    #ifdef RINGS
      if (abs(uSun.y) > 1e-4) {
        float t = -P.y / uSun.y;
        if (t > 0.0) {
          float r = (length((P + uSun * t).xz) - uRingSpan.x) / (uRingSpan.y - uRingSpan.x);
          if (r > 0.0 && r < 1.0) eclipse *= 1.0 - 0.9 * texture2D(uRingMap, vec2(r, 0.5)).a;
        }
      }
    #endif

    vec3 color;
    #ifdef EARTH
      vec3 aux = texture2D(uAux, vUv).rgb;
      vec2 cuv = vUv + vec2(uCloudShift, 0.0);
      float cloud = smoothstep(0.08, 0.95, spun(uAux, cuv).r);
      // Shadow each cloud casts: sample the deck a little way toward the Sun.
      vec2 toSun = vec2(dot(uSun, E) / (2.0 * PI * cosLat), dot(uSun, NN) / PI) * 0.0045 / max(0.25, geo);
      float shade = smoothstep(0.1, 0.95, texture2D(uAux, cuv + toSun).r);
      float ocean = aux.g * detail;
      vec3 ground = albedo * mix(vec3(1.0), vec3(0.62, 0.72, 0.82), ocean) * (1.0 - 0.55 * shade * (1.0 - cloud));
      vec3 H = normalize(uSun + V);
      float gloss = pow(max(0.0, dot(normalize(q), H)), 90.0) * 0.55 + pow(max(0.0, dot(normalize(q), H)), 14.0) * 0.07;
      color = mix(ground, vec3(0.93, 0.95, 0.98), cloud * 0.92) * lit;
      color += ocean * (1.0 - cloud) * gloss * vec3(1.0, 0.9, 0.74) * day * 1.6;
      // Long light at the terminator reddens the ground.
      color *= mix(vec3(1.0, 0.56, 0.32), vec3(1.0), smoothstep(-0.02, 0.24, geo));
      color *= eclipse;
      float night = smoothstep(0.06, -0.16, geo);
      float city = pow(aux.b, 1.5) * detail + spun(uAux, vUv).b * (1.0 - detail) * 0.5;
      color += night * (1.0 - cloud * 0.75) * city * vec3(1.0, 0.64, 0.3) * 1.5;
      color += albedo * vec3(0.35, 0.5, 0.9) * 0.012;
    #else
      color = albedo * lit * eclipse;
      if (uGas > 0.5) color *= 0.35 + 0.65 * pow(mu, 0.45);
      color += albedo * uUmbra * umbra * day;
      color += albedo * 0.004;
    #endif
    gl_FragColor = vec4(color * uExposure, 1.0);
  }
`;

const AIR_FRAG = /* glsl */ `
  ${COMMON}
  uniform vec3 uSun, uCam, uTint; uniform float uBeta, uHeight, uTop, uMie, uGlow, uFade;
  varying vec3 vQ; varying vec2 vUv;
  // Optical depth from altitude h toward direction with cosine c (Schueler's Chapman approximation).
  float chapman(float x, float c) {
    float k = sqrt(1.5707963 * x);
    if (c >= 0.0) return k / ((k - 1.0) * c + 1.0);
    float s = sqrt(max(0.0, 1.0 - c * c));
    return 2.0 * k * exp(min(40.0, x - x * s)) - k / ((k - 1.0) * -c + 1.0);
  }
  vec2 sphere(vec3 o, vec3 d, float r) {
    float b = dot(o, d), c = dot(o, o) - r * r, h = b * b - c;
    if (h < 0.0) return vec2(1e9, -1e9);
    h = sqrt(h); return vec2(-b - h, -b + h);
  }
  void main() {
    vec3 d = normalize(vQ - uCam);
    vec2 shell = sphere(uCam, d, uTop), ground = sphere(uCam, d, 1.0);
    float t0 = max(0.0, shell.x), t1 = shell.y;
    if (ground.x > 0.0 && ground.x < 1e8) t1 = min(t1, ground.x);
    if (t1 <= t0) discard;
    const int N = 12;
    float ds = (t1 - t0) / float(N), depth = 0.0;
    vec3 beta = uTint * uBeta, sum = vec3(0.0); float haze = 0.0;
    float j = ign(gl_FragCoord.xy);
    for (int i = 0; i < N; i++) {
      vec3 p = uCam + d * (t0 + (float(i) + 0.3 + 0.4 * j) * ds);
      float r = length(p), rho = exp(-max(0.0, r - 1.0) / uHeight);
      float seg = rho * ds / uHeight * 0.026;
      depth += seg;
      float toSun = rho * chapman(r / uHeight, dot(p, uSun) / r) * 0.026;
      vec3 tr = exp(-(toSun + depth) * beta);
      sum += seg * tr; haze += seg * exp(-toSun * uBeta * 1.4 - depth);
    }
    float c = dot(d, uSun);
    float rayleigh = 0.75 * (1.0 + c * c);
    float g = 0.76, mie = 0.12 * (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * c, 1.5);
    vec3 light = sum * beta * rayleigh + haze * mix(uTint, vec3(1.0), 0.35) * uMie * (0.25 + mie);
    float alpha = 1.0 - exp(-depth * uBeta * 0.22);
    gl_FragColor = vec4(light * uGlow, alpha * clamp(dot(light, vec3(0.53)), 0.0, 1.0)) * uFade;
  }
`;

const RING_VERT = /* glsl */ `
  varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const RING_FRAG = /* glsl */ `
  ${COMMON}
  uniform vec3 uSun, uCam, uShape; uniform vec2 uSpan; uniform sampler2D uMap; uniform float uSunSize, uFade, uExposure;
  varying vec3 vP;
  #ifdef FINE
    float line(float r, float at, float width) { float w = max(width, fwidth(r) * 0.8); return exp(-pow((r - at) / w, 2.0)) * width / w; }
  #endif
  void main() {
    float r = length(vP.xz);
    float u = (r - uSpan.x) / (uSpan.y - uSpan.x);
    if (u <= 0.0 || u >= 1.0) discard;
    #ifdef FINE
      float a = line(r, 1.637, 0.0016) * 0.35 + line(r, 1.652, 0.0016) * 0.35 + line(r, 1.666, 0.0016) * 0.35 + line(r, 1.750, 0.002) * 0.5
        + line(r, 1.786, 0.002) * 0.45 + line(r, 1.834, 0.0018) * 0.4 + line(r, 1.863, 0.0018) * 0.45 + line(r, 1.890, 0.0018) * 0.5 + line(r, 2.001, 0.0042) * 0.95;
      vec3 c = vec3(0.42, 0.45, 0.47); a = min(1.0, a) * 0.85;
    #else
      vec4 t = texture2D(uMap, vec2(u, 0.5));
      vec3 c = t.rgb * vec3(1.06, 0.98, 0.88); float a = t.a;
    #endif
    vec3 V = normalize(uCam - vP);
    // Seen from the unlit side, rings glow only where light filters through.
    float same = step(0.0, V.y * uSun.y);
    float tilt = abs(uSun.y);
    float lit = same * (0.55 + 0.45 * smoothstep(0.0, 0.3, tilt)) + (1.0 - same) * (0.2 + 0.8 * (1.0 - a)) * 0.6;
    float forward = pow(max(0.0, dot(-V, uSun)), 8.0);
    // The planet's shadow: does the path to the Sun cross the globe?
    vec3 o = vP / uShape, s = normalize(uSun / uShape);
    float along = -dot(o, s);
    float miss = length(o + s * along);
    float soft = 0.006 + abs(along) * uSunSize;
    float shadow = along > 0.0 ? smoothstep(1.0 - soft, 1.0 + soft, miss) : 1.0;
    vec3 color = c * (lit * 1.25 + forward * 0.8 * (1.0 - a * 0.6)) * shadow + c * 0.004;
    gl_FragColor = vec4(color * uExposure, a * uFade);
  }
`;

/** Mean linear brightness of a map, so dark worlds can be exposed for as a camera would. */
function brightness(image) {
  const c = new OffscreenCanvas(32, 16), g = c.getContext('2d');
  g.drawImage(image, 0, 0, 32, 16);
  const d = g.getImageData(0, 0, 32, 16).data; let sum = 0, weight = 0;
  for (let y = 0; y < 16; y++) for (let x = 0; x < 32; x++) {
    const i = (y * 32 + x) * 4, w = Math.sin(((y + 0.5) / 16) * Math.PI);
    sum += w * Math.pow((d[i] * 0.3 + d[i + 1] * 0.6 + d[i + 2] * 0.1) / 255, 2.2); weight += w;
  }
  return Math.max(0.01, sum / weight);
}

const sphereHi = new THREE.SphereGeometry(1, 160, 96);
const sphereLo = new THREE.SphereGeometry(1, 72, 48);
const blank = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); blank.needsUpdate = true;
const v = new THREE.Vector3();

export class Planet {
  constructor(state, renderer) {
    this.state = state;
    this.renderer = renderer;
    const b = (this.body = state.body);
    this.group = new THREE.Group();
    this.basis = new THREE.Matrix4();
    const flat = b.flatten ?? 0;
    this.shape = new THREE.Vector3(...(b.shape ?? [1, 1 - flat, 1]));
    this.sun = { value: new THREE.Vector3(1, 0, 0) };
    this.cam = { value: new THREE.Vector3(0, 0, 3) };
    this.fade = { value: 1 };
    this.sunSize = { value: 0.005 };
    this.exposure = { value: 0.82 };
    this.occluders = Array.from({ length: MAX_OCCLUDERS }, () => new THREE.Vector4());
    this.lunar = b.id === 'moon';

    this.surface = new THREE.ShaderMaterial({
      vertexShader: SURFACE_VERT, fragmentShader: SURFACE_FRAG,
      defines: { ...(b.id === 'earth' && { EARTH: 1 }), ...(b.rings?.texture && { RINGS: 1 }) },
      uniforms: {
        uMap: { value: blank }, uHasMap: { value: 0 }, uBase: { value: b.base ? new THREE.Color().setRGB(...b.base) : new THREE.Color(b.color).multiplyScalar(0.6) }, uTexel: { value: new THREE.Vector2(1 / 2048, 1 / 1024) },
        uSun: this.sun, uCam: this.cam, uShape: { value: this.shape }, uBump: { value: b.bump ?? 0 }, uSoft: { value: b.soft ?? 0 }, uGas: { value: b.gas ? 1 : 0 },
        uBlur: { value: 0 }, uFade: this.fade, uSunSize: this.sunSize, uExposure: this.exposure, uOcc: { value: this.occluders },
        uUmbra: { value: new THREE.Color().setRGB(...(this.lunar ? [0.07, 0.018, 0.007] : [0, 0, 0])) },
        uRingMap: { value: blank }, uRingSpan: { value: new THREE.Vector2(b.rings?.inner ?? 0, b.rings?.outer ?? 0) },
        uAux: { value: blank }, uCloudShift: { value: 0 },
      },
    });
    this.globe = new THREE.Mesh(b.kind === 'planet' || this.lunar ? sphereHi : sphereLo, this.surface);
    this.globe.scale.copy(this.shape);
    this.group.add(this.globe);

    if (b.air) {
      const top = 1 + b.air.height * 7;
      this.airTop = top;
      this.air = new THREE.Mesh(sphereHi, new THREE.ShaderMaterial({
        vertexShader: SURFACE_VERT.replace('vQ = position', `vQ = position * ${top.toFixed(5)}`).replace('vec4(position, 1.0)', `vec4(position * ${top.toFixed(5)}, 1.0)`),
        fragmentShader: AIR_FRAG, transparent: true, depthWrite: false,
        blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
        uniforms: {
          uSun: this.sun, uCam: { value: new THREE.Vector3() }, uTint: { value: new THREE.Vector3(...b.air.tint) }, uBeta: { value: b.air.beta }, uHeight: { value: b.air.height },
          uTop: { value: top }, uMie: { value: b.air.mie }, uGlow: { value: b.air.glow }, uFade: this.fade,
        },
      }));
      this.air.scale.copy(this.shape);
      this.air.renderOrder = 3;
      this.group.add(this.air);
    }

    if (b.rings) {
      const g = new THREE.RingGeometry(b.rings.inner, b.rings.outer, 256, 4).rotateX(-Math.PI / 2);
      this.ringMaterial = new THREE.ShaderMaterial({
        vertexShader: RING_VERT, fragmentShader: RING_FRAG, side: THREE.DoubleSide, transparent: true, depthWrite: false, defines: b.rings.fine ? { FINE: 1 } : {},
        uniforms: { uSun: this.sun, uCam: this.cam, uShape: { value: this.shape }, uSpan: { value: new THREE.Vector2(b.rings.inner, b.rings.outer) }, uMap: { value: blank }, uSunSize: this.sunSize, uFade: this.fade, uExposure: this.exposure },
      });
      this.rings = new THREE.Mesh(g, this.ringMaterial);
      this.rings.renderOrder = 2;
      this.group.add(this.rings);
    }
    /** Farthest drawn extent in body radii, for near-plane and label placement. */
    this.reach = Math.max(1, b.rings?.outer ?? 0, this.shape.x);
  }

  load() {
    if (this.loading) return this.loading;
    const b = this.body, jobs = [];
    const file = b.map === null ? null : (b.map ?? b.id);
    if (file) jobs.push(loadTexture(`${file}.webp`).then((t) => {
      this.renderer.initTexture(t);
      this.surface.uniforms.uMap.value = t;
      this.surface.uniforms.uHasMap.value = 1;
      this.surface.uniforms.uTexel.value.set(1 / t.image.width, 1 / t.image.height);
      this.exposure.value = (b.gas ? 0.98 : 0.82) * Math.min(2.2, Math.max(0.8, Math.pow(0.27 / brightness(t.image), 0.6)));
    }));
    if (b.id === 'earth') jobs.push(loadTexture('earth-aux.jpg', { srgb: false }).then((t) => { this.renderer.initTexture(t); this.surface.uniforms.uAux.value = t; }));
    if (b.rings?.texture) jobs.push(loadTexture(b.rings.texture, { wrap: false }).then((t) => {
      this.surface.uniforms.uRingMap.value = t;
      this.ringMaterial.uniforms.uMap.value = t;
    }));
    this.loading = Promise.all(jobs);
    this.loading.catch((e) => console.warn(`Map for ${b.name} did not load`, e));
    return this.loading;
  }

  /** `origin` is the camera target and `eye` the camera, both in scene units; `step` is days per frame. */
  update(origin, eye, step, wall) {
    const { state: s, group: g } = this;
    g.position.set(s.drawn[0] - origin[0], s.drawn[1] - origin[1], s.drawn[2] - origin[2]);
    g.scale.setScalar(s.radius);
    const [X, Y, Z] = s.axes;
    this.basis.set(X[0], Y[0], Z[0], 0, X[1], Y[1], Z[1], 0, X[2], Y[2], Z[2], 0, 0, 0, 0, 1);
    g.quaternion.setFromRotationMatrix(this.basis);

    const local = (out, x, y, z) => out.set(X[0] * x + X[1] * y + X[2] * z, Y[0] * x + Y[1] * y + Y[2] * z, Z[0] * x + Z[1] * y + Z[2] * z);
    local(this.sun.value, -s.helio[0], -s.helio[1], -s.helio[2]);
    this.sunSize.value = SUN_AU / this.sun.value.length();
    this.sun.value.normalize();
    local(this.cam.value, (eye.x - g.position.x) / s.radius, (eye.y - g.position.y) / s.radius, (eye.z - g.position.z) / s.radius);
    if (this.air) this.air.material.uniforms.uCam.value.copy(this.cam.value).divide(this.shape);

    const rate = Array.isArray(this.body.spin) ? Math.abs(this.body.spin[3]) / 360 : Math.abs(s.orbit.n) / (2 * Math.PI);
    this.surface.uniforms.uBlur.value = Math.min(1, Math.abs(step) * rate * 0.5 > 0.02 ? Math.abs(step) * rate : 0);
    this.surface.uniforms.uCloudShift.value = (wall * 0.00025) % 1;
  }

  /** Registers bodies that can come between this one and the Sun. */
  setOccluders(list) {
    const { state: s } = this, [X, Y, Z] = s.axes, k = AU_KM / this.body.radius;
    for (let i = 0; i < MAX_OCCLUDERS; i++) {
      const o = list[i];
      if (!o) { this.occluders[i].w = 0; continue; }
      const x = (o.helio[0] - s.helio[0]) * k, y = (o.helio[1] - s.helio[1]) * k, z = (o.helio[2] - s.helio[2]) * k;
      this.occluders[i].set(X[0] * x + X[1] * y + X[2] * z, Y[0] * x + Y[1] * y + Y[2] * z, Z[0] * x + Z[1] * y + Z[2] * z, o.body.radius / this.body.radius);
    }
  }
}
