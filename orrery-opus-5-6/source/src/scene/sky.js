// Everything between the solar system and the galaxy: the Milky Way band, catalogue stars,
// constellation figures and the Oort cloud.
import * as THREE from 'three';
import { COS_OBL, PC_LY, SIN_OBL, YEAR_D } from '../sim/constants.js';

const PANORAMA = /* glsl */ `
  uniform sampler2D uMap; uniform float uOpacity; uniform mat3 uSpin; varying vec3 vD;
  void main() {
    vec3 s = uSpin * normalize(vD);                     // scene axes, with the Sun's galactic orbit undone
    vec3 e = vec3(s.x, -s.y * ${SIN_OBL.toFixed(8)} - s.z * ${COS_OBL.toFixed(8)}, s.y * ${COS_OBL.toFixed(8)} - s.z * ${SIN_OBL.toFixed(8)});
    vec2 uv = vec2(0.5 - atan(e.y, e.x) / 6.28318531, asin(clamp(e.z, -1.0, 1.0)) / 3.14159265 + 0.5);
    vec3 c = texture2D(uMap, uv).rgb;
    gl_FragColor = vec4(c * uOpacity, 1.0);
  }
`;

export class Panorama {
  constructor() {
    this.uniforms = { uMap: { value: null }, uOpacity: { value: 0 }, uSpin: { value: new THREE.Matrix3() } };
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), new THREE.ShaderMaterial({
      vertexShader: 'varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); }',
      fragmentShader: PANORAMA, uniforms: this.uniforms, side: THREE.BackSide, depthTest: false, depthWrite: false,
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = -10;
    this.m4 = new THREE.Matrix4(); this.q = new THREE.Quaternion();
  }
  update(opacity, frame) {
    this.uniforms.uOpacity.value = opacity;
    this.mesh.visible = opacity > 0.002 && !!this.uniforms.uMap.value;
    this.uniforms.uSpin.value.setFromMatrix4(this.m4.makeRotationFromQuaternion(this.q.copy(frame.spin).invert()));
  }
}

/** Star colour from B-V index, by way of effective temperature (Ballesteros 2012) and a blackbody fit. */
function starColor(bv) {
  const b = Math.min(2, Math.max(-0.35, bv));
  const t = 46 * (1 / (0.92 * b + 1.7) + 1 / (0.92 * b + 0.62)); // hundreds of kelvin
  const r = t <= 66 ? 255 : 329.7 * Math.pow(t - 60, -0.1332);
  const g = t <= 66 ? 99.47 * Math.log(t) - 161.1 : 288.1 * Math.pow(t - 60, -0.0755);
  const l = t >= 66 ? 255 : t <= 19 ? 0 : 138.5 * Math.log(t - 10) - 305;
  const lin = [r, g, l].map((c) => Math.pow(Math.min(255, Math.max(0, c)) / 255, 2.2));
  const top = Math.max(...lin);
  return lin.map((c) => c / top);
}

// Proper motions are straight-line fits; half a million years is about as far as they can be trusted.
const MOTION_LIMIT = 5e5;
export const starYears = (days) => MOTION_LIMIT * Math.tanh(days / YEAR_D / MOTION_LIMIT);

const STAR_VERT = /* glsl */ `
  attribute vec3 velocity; attribute vec3 tint; attribute float magnitude; attribute float named;
  uniform float uYears, uPx, uOpacity, uGain, uFloor; uniform vec3 uEye;
  varying vec3 vColor; varying float vCore;
  void main() {
    vec3 p = position + velocity * uYears - uEye;                 // parsecs from the camera
    float d = max(length(p), 1e-5);
    float m = magnitude + 5.0 * log2(d / 10.0) / 3.32192809;      // apparent magnitude from here
    float flux = pow(10.0, -0.4 * (m - 3.2)) * uGain;
    float size = 1.5 + 2.9 * pow(flux, 0.24);
    size = min(size, 15.0);
    float level = min(pow(flux, 0.62) * 1.15, 7.0);
    // Named neighbours stay visible even when they are dim red dwarfs.
    level = max(level, named * uFloor); size = max(size, named * uFloor * 4.5);
    vCore = clamp(2.1 / size, 0.12, 1.0);
    vColor = tint * level * uOpacity;
    gl_Position = level * uOpacity < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * vec4(mat3(viewMatrix) * p, 1.0);
    gl_PointSize = size * uPx;
  }
`;
const STAR_FRAG = /* glsl */ `
  varying vec3 vColor; varying float vCore;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    if (d > 1.0) discard;
    float core = exp(-pow(d / vCore, 2.0) * 1.8), halo = pow(1.0 - d, 3.0) * 0.12;
    gl_FragColor = vec4(mix(vColor, vec3(dot(vColor, vec3(0.333))), core * 0.35) * (core + halo), 1.0);
  }
`;

export class Stars {
  constructor(data, lines, named) {
    const n = (this.count = data.length / 8);
    this.data = data;
    const pos = new Float32Array(n * 3), vel = new Float32Array(n * 3), tint = new Float32Array(n * 3), mag = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      pos.set(data.subarray(i * 8, i * 8 + 3), i * 3); vel.set(data.subarray(i * 8 + 3, i * 8 + 6), i * 3);
      mag[i] = data[i * 8 + 6]; tint.set(starColor(data[i * 8 + 7]), i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('velocity', new THREE.BufferAttribute(vel, 3));
    g.setAttribute('tint', new THREE.BufferAttribute(tint, 3));
    g.setAttribute('magnitude', new THREE.BufferAttribute(mag, 1));
    const mark = new Float32Array(n); for (const s of named) mark[s.i] = 1;
    g.setAttribute('named', new THREE.BufferAttribute(mark, 1));
    this.uniforms = { uYears: { value: 0 }, uPx: { value: 1 }, uOpacity: { value: 1 }, uFloor: { value: 0 }, uGain: { value: 1 }, uEye: { value: new THREE.Vector3() } };
    const material = (vertexShader, fragmentShader, uniforms) => new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending });
    this.points = new THREE.Points(g, material(STAR_VERT, STAR_FRAG, this.uniforms));
    this.points.frustumCulled = false;

    const lp = new Float32Array(lines.length * 3), lv = new Float32Array(lines.length * 3), end = new Float32Array(lines.length);
    lines.forEach((s, i) => { lp.set(pos.subarray(s * 3, s * 3 + 3), i * 3); lv.set(vel.subarray(s * 3, s * 3 + 3), i * 3); end[i] = i % 2; });
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.BufferAttribute(lp, 3));
    lg.setAttribute('velocity', new THREE.BufferAttribute(lv, 3));
    this.lineUniforms = { uYears: this.uniforms.uYears, uEye: this.uniforms.uEye, uOpacity: { value: 0 } };
    this.figures = new THREE.LineSegments(lg, material(
      'attribute vec3 velocity; uniform float uYears; uniform vec3 uEye; void main() { gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * (position + velocity * uYears - uEye), 1.0); }',
      'uniform float uOpacity; void main() { gl_FragColor = vec4(vec3(0.42, 0.55, 0.85) * uOpacity, 1.0); }', this.lineUniforms));
    this.figures.frustumCulled = false;
  }

  update({ days, eye, px, opacity, figures, gain, floor }) {
    this.uniforms.uFloor.value = floor;
    this.uniforms.uYears.value = starYears(days);
    this.uniforms.uEye.value.copy(eye);
    this.uniforms.uPx.value = px;
    this.uniforms.uOpacity.value = opacity;
    this.uniforms.uGain.value = gain;
    this.points.visible = opacity > 0.003;
    this.lineUniforms.uOpacity.value = figures * opacity;
    this.figures.visible = figures * opacity > 0.01;
  }

  /** Current position of star i in light-years from the Sun. */
  positionOf(i, days, out) {
    const y = starYears(days), d = this.data, o = i * 8;
    return out.set(d[o] + d[o + 3] * y, d[o + 1] + d[o + 4] * y, d[o + 2] + d[o + 5] * y).multiplyScalar(PC_LY);
  }
}

/** Oort cloud: the theorised shell of icy bodies between roughly 2,000 and 100,000 AU. */
export class OortCloud {
  constructor(count = 14000) {
    const pos = new Float32Array(count * 3), v = new THREE.Vector3();
    let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    for (let i = 0; i < count; i++) {
      const u = rnd(), inner = i < count * 0.35;
      const r = (inner ? 2000 * Math.pow(10, u) : 12000 * Math.pow(8, u)) / 1000;
      const z = inner ? (rnd() + rnd() - 1) * 0.55 : 2 * rnd() - 1, a = rnd() * Math.PI * 2, c = Math.sqrt(1 - z * z);
      v.set(c * Math.cos(a), z, c * Math.sin(a)).multiplyScalar(r).toArray(pos, i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.uniforms = { uPx: { value: 1 }, uOpacity: { value: 0 } };
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      vertexShader: 'uniform float uPx; void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_PointSize = 1.7 * uPx; }',
      fragmentShader: 'uniform float uOpacity; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vec3(0.5, 0.66, 0.95) * (1.0 - smoothstep(0.3, 1.0, d)) * uOpacity, 1.0); }',
      uniforms: this.uniforms, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.points.frustumCulled = false;
  }
  update(px, opacity) { this.uniforms.uPx.value = px; this.uniforms.uOpacity.value = opacity; this.points.visible = opacity > 0.004; }
}
