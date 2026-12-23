// Orbit ribbons: constant pixel width, brightest just behind the body, fading around the loop.
import * as THREE from 'three';
import { pointOnOrbit } from '../sim/ephemeris.js';
import { helioDistance } from '../sim/system.js';

const TAU = Math.PI * 2;

const VERT = /* glsl */ `
  attribute vec3 tangent; attribute vec2 aux;
  uniform float uPixel, uWidth;
  varying float vSide, vAge;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vec3 t = (modelViewMatrix * vec4(tangent, 0.0)).xyz;
    vec3 side = cross(normalize(t), normalize(mv.xyz));
    float m = length(side);
    side = m > 1e-4 ? side / m : vec3(1.0, 0.0, 0.0);
    mv.xyz += side * aux.x * uWidth * 0.5 * uPixel * abs(mv.z);
    vSide = aux.x; vAge = aux.y;
    gl_Position = projectionMatrix * mv;
  }
`;
const FRAG = /* glsl */ `
  uniform vec3 uColor; uniform float uOpacity, uEven;
  varying float vSide, vAge;
  void main() {
    float edge = 1.0 - smoothstep(0.35, 1.0, abs(vSide));
    // MSAA can extrapolate vAge past 1; pow() of a negative is NaN, which bloom spreads over the screen.
    float trail = mix(0.16 + 0.84 * pow(max(0.0, 1.0 - vAge), 2.4), 0.6, uEven);
    gl_FragColor = vec4(uColor, edge * trail * uOpacity);
  }
`;

const p = [0, 0, 0];

export class OrbitRibbon {
  constructor(state, { segments = 320, width = 2.6 } = {}) {
    this.state = state;
    this.n = segments;
    const verts = (segments + 1) * 2;
    this.positions = new Float32Array(verts * 3);
    this.tangents = new Float32Array(verts * 3);
    const aux = new Float32Array(verts * 2), index = [];
    this.phase = new Float64Array(segments + 1);
    for (let i = 0; i <= segments; i++) {
      const x = i / segments;
      // Crowd vertices around the body so the curve stays exact even in close-up.
      this.phase[i] = TAU * (x - (0.94 * Math.sin(TAU * x)) / TAU);
      aux.set([-1, x, 1, x], i * 4);
      if (i < segments) { const a = i * 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const g = (this.geometry = new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('tangent', new THREE.BufferAttribute(this.tangents, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aux', new THREE.BufferAttribute(aux, 2));
    g.setIndex(index);
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uColor: { value: new THREE.Color(state.body.color) }, uOpacity: { value: 1 }, uEven: { value: 0 }, uPixel: { value: 0.001 }, uWidth: { value: width } },
    });
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.points = new Float64Array((segments + 1) * 3);
  }

  update(system, origin, direction) {
    const { state: s, n, points: q } = this, { orbit, drawn, parent } = s;
    const base = parent ? parent.drawn : null;
    for (let i = 0; i <= n; i++) {
      pointOnOrbit(orbit, orbit.E - direction * this.phase[i], p);
      const r = Math.hypot(p[0], p[1], p[2]);
      const k = parent ? system.moonFactor(s, r) : helioDistance(r, system.scale) / r;
      for (let c = 0; c < 3; c++) q[i * 3 + c] = p[c] * k + (base ? base[c] : 0) - drawn[c];
    }
    for (let i = 0; i <= n; i++) {
      const a = Math.max(0, i - 1) * 3, b = Math.min(n, i + 1) * 3, o = i * 6, j = i * 3;
      for (let c = 0; c < 3; c++) {
        this.positions[o + c] = this.positions[o + 3 + c] = q[j + c];
        this.tangents[o + c] = this.tangents[o + 3 + c] = q[b + c] - q[a + c];
      }
    }
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.tangent.needsUpdate = true;
    this.mesh.position.set(drawn[0] - origin[0], drawn[1] - origin[1], drawn[2] - origin[2]);
  }
}
