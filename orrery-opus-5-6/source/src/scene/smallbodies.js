// Asteroids, Trojans, Kuiper belt and near-Earth objects: real JPL orbits, moved on the GPU.
import * as THREE from 'three';
import { U } from '../sim/constants.js';

const STRIDE = 12, TAU = Math.PI * 2;
const VERT = /* glsl */ `
  attribute vec4 elements; attribute vec3 P; attribute vec3 Q; attribute vec2 info;
  uniform float uDays, uScale, uPx, uOpacity; uniform vec3 uOrigin;
  varying vec3 vColor; varying float vA;
  void main() {
    float a = elements.x, e = elements.y, M = mod(elements.z + elements.w * uDays, 6.28318531);
    if (M > 3.14159265) M -= 6.28318531;
    float E = M + 0.85 * e * sign(M);
    for (int i = 0; i < 5; i++) E -= (E - e * sin(E) - M) / (1.0 - e * cos(E));
    vec3 pos = P * (a * (cos(E) - e)) + Q * (a * sqrt(1.0 - e * e) * sin(E));
    float r = length(pos);
    pos *= ${U.toFixed(1)} * pow(r, 0.56 + 0.44 * uScale) / r;
    vec4 mv = viewMatrix * vec4(pos - uOrigin, 1.0);
    gl_Position = projectionMatrix * mv;
    float g = info.y, bright = clamp((15.0 - info.x) / 9.0, 0.0, 1.0);
    vColor = g < 0.5 ? vec3(0.80, 0.70, 0.58) : g < 1.5 ? vec3(0.72, 0.60, 0.50) : g < 2.5 ? vec3(0.56, 0.68, 0.86) : vec3(0.95, 0.62, 0.45);
    if (g > 1.5 && g < 2.5) bright = clamp((9.5 - info.x) / 7.0, 0.1, 1.0);
    gl_PointSize = (1.15 + 1.3 * bright * bright) * uPx;
    vA = (0.1 + 0.62 * bright * bright) * uOpacity;
  }
`;
const FRAG = /* glsl */ `
  varying vec3 vColor; varying float vA;
  void main() { float d = length(gl_PointCoord - 0.5) * 2.0; float a = 1.0 - smoothstep(0.45, 1.0, d); if (a <= 0.0) discard; gl_FragColor = vec4(vColor, a * vA); }
`;

export class SmallBodies {
  constructor(data) {
    this.count = data.length / STRIDE;
    const pick = (offset, size) => { const out = new Float32Array(this.count * size); for (let i = 0; i < this.count; i++) for (let k = 0; k < size; k++) out[i * size + k] = data[i * STRIDE + offset + k]; return out; };
    this.elements = pick(0, 4);
    this.start = Float64Array.from({ length: this.count }, (_, i) => data[i * STRIDE + 2]);
    this.motion = Float64Array.from({ length: this.count }, (_, i) => data[i * STRIDE + 3]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.count * 3), 3));
    g.setAttribute('elements', (this.attribute = new THREE.BufferAttribute(this.elements, 4)));
    g.setAttribute('P', new THREE.BufferAttribute(pick(4, 3), 3));
    g.setAttribute('Q', new THREE.BufferAttribute(pick(7, 3), 3));
    g.setAttribute('info', new THREE.BufferAttribute(pick(10, 2), 2));
    this.uniforms = { uDays: { value: 0 }, uScale: { value: 0 }, uPx: { value: 1 }, uOpacity: { value: 1 }, uOrigin: { value: new THREE.Vector3() } };
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: this.uniforms, transparent: true, depthWrite: false }));
    this.points.frustumCulled = false;
    this.points.renderOrder = 1;
    this.epoch = 0;
  }

  update(days, scale, origin, px, opacity) {
    // GPU floats lose the thread after a few centuries, so re-anchor the mean anomalies on the CPU.
    if (Math.abs(days - this.epoch) > 60000) {
      this.epoch = days;
      for (let i = 0; i < this.count; i++) this.elements[i * 4 + 2] = (((this.start[i] + this.motion[i] * days) % TAU) + TAU) % TAU;
      this.attribute.needsUpdate = true;
    }
    this.uniforms.uDays.value = days - this.epoch;
    this.uniforms.uScale.value = scale;
    this.uniforms.uOrigin.value.set(...origin);
    this.uniforms.uPx.value = px;
    this.uniforms.uOpacity.value = opacity;
    this.points.visible = opacity > 0.01;
  }
}
