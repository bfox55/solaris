// Comet tails: a straight blue ion tail and a broader, curving dust tail, both blown away from the Sun.
import * as THREE from 'three';

const VERT = /* glsl */ `
  uniform vec3 uAway, uTrail, uEye; uniform float uLength, uWidth, uBend;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    float t = uv.y;
    vec3 c = uAway * (t * uLength) + uTrail * (t * t * uLength * uBend);
    vec3 tan = normalize(uAway + uTrail * (2.0 * t * uBend));
    vec3 side = normalize(cross(tan, normalize(uEye - c)));
    c += side * (uv.x - 0.5) * uWidth * uLength * (0.05 + t);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(c, 1.0);
  }
`;
const FRAG = /* glsl */ `
  uniform vec3 uColor; uniform float uStrength, uTime, uStreak; varying vec2 vUv;
  float h(float n) { return fract(sin(n) * 43758.5453); }
  float n1(float x) { float i = floor(x); return mix(h(i), h(i + 1.0), smoothstep(0.0, 1.0, fract(x))); }
  void main() {
    float x = abs(vUv.x - 0.5) * 2.0;
    float body = exp(-x * x * 5.0) * (1.0 - smoothstep(0.7, 1.0, x));
    float along = pow(max(0.0, 1.0 - vUv.y), 1.7) * smoothstep(0.0, 0.015, vUv.y);
    float streak = mix(1.0, 0.45 + 0.9 * n1(vUv.x * 26.0 + n1(vUv.y * 5.0 - uTime * 0.25) * 1.2), uStreak);
    gl_FragColor = vec4(uColor * body * along * streak * uStrength, 1.0);
  }
`;

export class CometTail {
  constructor(state) {
    this.state = state;
    this.group = new THREE.Group();
    const make = (color, width, bend, streak, gain) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 8, 48), new THREE.ShaderMaterial({
        vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
        uniforms: { uAway: { value: new THREE.Vector3() }, uTrail: { value: new THREE.Vector3() }, uEye: { value: new THREE.Vector3() }, uLength: { value: 1 }, uWidth: { value: width }, uBend: { value: bend }, uColor: { value: new THREE.Color().setRGB(...color) }, uStrength: { value: 1 }, uTime: { value: 0 }, uStreak: { value: streak } },
      }));
      m.frustumCulled = false; m.renderOrder = 2; m.userData.gain = gain; this.group.add(m);
    };
    make([0.3, 0.62, 1.0], 0.12, 0.05, 1, 1.3);
    make([1.0, 0.86, 0.62], 0.42, 0.38, 0.35, 0.75);
  }

  update(origin, eye, scale, wall) {
    const s = this.state, r = s.distance;
    const power = Math.pow(Math.max(0, 1 - r / 4.5), 1.5) * Math.min(3, 1 / Math.sqrt(r));
    this.group.visible = power > 0.002;
    if (!this.group.visible) return;
    this.group.position.set(s.drawn[0] - origin[0], s.drawn[1] - origin[1], s.drawn[2] - origin[2]);
    const away = new THREE.Vector3(...s.helio).normalize();
    const { P, Q, E, e } = s.orbit, c = Math.sqrt(1 - e * e);
    const v = new THREE.Vector3(-P[0] * Math.sin(E) + Q[0] * c * Math.cos(E), -P[1] * Math.sin(E) + Q[1] * c * Math.cos(E), -P[2] * Math.sin(E) + Q[2] * c * Math.cos(E)).normalize();
    const trail = v.multiplyScalar(-1).addScaledVector(away, v.dot(away)).normalize();
    for (const m of this.group.children) {
      const u = m.material.uniforms;
      u.uAway.value.copy(away); u.uTrail.value.copy(trail);
      u.uEye.value.copy(eye).sub(this.group.position);
      u.uLength.value = (26 + 30 * Math.min(1, power)) * Math.min(1, power * 2.2) * (1 - 0.35 * scale);
      u.uStrength.value = m.userData.gain * Math.min(1.4, power * 1.6);
      u.uTime.value = wall;
    }
  }
}
