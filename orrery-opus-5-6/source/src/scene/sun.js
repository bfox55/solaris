import * as THREE from 'three';

const NOISE = /* glsl */ `
  vec3 hash3(vec3 p) { p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6))); return -1.0 + 2.0 * fract(sin(p) * 43758.5453); }
  float noise(vec3 p) {
    vec3 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    return mix(mix(mix(dot(hash3(i), f), dot(hash3(i + vec3(1,0,0)), f - vec3(1,0,0)), u.x), mix(dot(hash3(i + vec3(0,1,0)), f - vec3(0,1,0)), dot(hash3(i + vec3(1,1,0)), f - vec3(1,1,0)), u.x), u.y),
               mix(mix(dot(hash3(i + vec3(0,0,1)), f - vec3(0,0,1)), dot(hash3(i + vec3(1,0,1)), f - vec3(1,0,1)), u.x), mix(dot(hash3(i + vec3(0,1,1)), f - vec3(0,1,1)), dot(hash3(i + vec3(1,1,1)), f - vec3(1,1,1)), u.x), u.y), u.z);
  }
`;

const SURFACE = /* glsl */ `
  ${NOISE}
  uniform float uTime; uniform vec3 uCam; varying vec3 vP;
  float fbm(vec3 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }
  void main() {
    vec3 q = normalize(vP), V = normalize(uCam - vP);
    float mu = max(0.0, dot(q, V));
    float near = 1.0 - smoothstep(4.0, 26.0, length(uCam));
    vec3 flow = q * 3.0 + vec3(0.0, uTime * 0.012, uTime * 0.018);
    float warp = fbm(flow);
    float cells = noise(q * 34.0 + warp * 5.0 + uTime * 0.09) * 0.6 + noise(q * 72.0 - warp * 7.0 - uTime * 0.13) * 0.4;
    float broad = fbm(q * 5.0 + warp * 2.0 + uTime * 0.02);
    // Sunspots keep to two belts either side of the equator.
    float belt = exp(-pow((abs(q.y) - 0.3) / 0.14, 2.0));
    float spot = smoothstep(0.3, 0.46, noise(q * 6.5 + vec3(11.0) + uTime * 0.004) + noise(q * 21.0) * 0.1) * belt;
    float faculae = smoothstep(0.1, 0.5, broad) * (1.0 - mu) * 0.8;
    float heat = 0.76 + (cells * 0.42) * (0.35 + 0.65 * near) + broad * 0.5 + faculae - spot * 0.72;
    // Limb darkening, stronger in blue so the edge runs orange.
    vec3 limb = pow(vec3(max(mu, 0.02)), vec3(0.34, 0.6, 0.95));
    vec3 color = mix(vec3(0.95, 0.24, 0.03), vec3(1.0, 0.78, 0.48), clamp(heat, 0.0, 1.0));
    color = mix(color, vec3(1.0, 0.95, 0.82), smoothstep(0.85, 1.35, heat));
    gl_FragColor = vec4(color * limb * (0.5 + heat * 1.15) * mix(3.4, 0.62, near), 1.0);
  }
`;

const GLOW = /* glsl */ `
  ${NOISE}
  uniform float uTime, uDisc, uStrength; varying vec2 vP;
  void main() {
    float r = length(vP) / uDisc;           // 1.0 at the limb
    float edge = 1.0 - smoothstep(0.55, 1.0, length(vP));
    vec2 dir = vP / max(1e-4, length(vP));
    float t = uTime * 0.03;
    float rays = noise(vec3(dir * 2.6, t)) * 0.6 + noise(vec3(dir * 7.0, t * 1.7 + 4.0)) * 0.4;
    float outside = max(0.0, r - 1.0);
    float corona = exp(-outside * 2.2) * 0.75 + (0.16 + 0.28 * rays) / (1.0 + outside * outside * 1.3);
    float loops = exp(-outside * 14.0) * (0.75 + 1.2 * noise(vec3(dir * 11.0, t * 3.0 + outside * 6.0)));
    float core = smoothstep(0.9, 1.0, r);
    vec3 c = vec3(1.0, 0.66, 0.34) * corona + vec3(1.0, 0.36, 0.1) * loops * 0.9;
    gl_FragColor = vec4(c * edge * edge * mix(1.0, core, step(0.03, uDisc)) * uStrength, 1.0);
  }
`;

export class Sun {
  constructor(state) {
    this.state = state;
    this.group = new THREE.Group();
    this.uniforms = { uTime: { value: 0 }, uCam: { value: new THREE.Vector3() } };
    this.globe = new THREE.Mesh(new THREE.SphereGeometry(1, 128, 96), new THREE.ShaderMaterial({
      vertexShader: 'varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: SURFACE, uniforms: this.uniforms,
    }));
    this.glow = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      vertexShader: 'varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: GLOW, uniforms: { uTime: this.uniforms.uTime, uDisc: { value: 0.2 }, uStrength: { value: 1 } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.glow.renderOrder = 0;
    this.group.add(this.globe, this.glow);
    this.basis = new THREE.Matrix4();
    this.inverse = new THREE.Quaternion();
  }

  update(origin, eye, quaternion, wall) {
    const s = this.state;
    this.group.position.set(-origin[0], -origin[1], -origin[2]);
    const [X, Y, Z] = s.axes;
    this.basis.set(X[0], Y[0], Z[0], 0, X[1], Y[1], Z[1], 0, X[2], Y[2], Z[2], 0, 0, 0, 0, 1);
    this.globe.quaternion.setFromRotationMatrix(this.basis);
    this.globe.scale.setScalar(s.radius);
    this.uniforms.uTime.value = wall;
    const cam = this.uniforms.uCam.value.copy(eye).sub(this.group.position);
    const distance = cam.length();
    cam.applyQuaternion(this.inverse.copy(this.globe.quaternion).invert()).divideScalar(s.radius);
    // The glow follows the disc up close but never shrinks below a readable star-like flare.
    const size = Math.max(s.radius * 6.5, distance * 0.055);
    this.glow.scale.setScalar(size);
    // Face the camera itself, and match the sphere's outline, which perspective makes slightly larger than its radius.
    this.glow.quaternion.copy(quaternion);
    this.glow.up.set(0, 1, 0).applyQuaternion(quaternion);
    this.glow.lookAt(eye);
    const outline = s.radius / Math.sqrt(Math.max(0.05, 1 - (s.radius / distance) ** 2));
    this.glow.material.uniforms.uDisc.value = Math.max(outline / size, 0.012);
    const near = 1 - Math.min(1, Math.max(0, (distance / s.radius - 4) / 34));
    this.glow.material.uniforms.uStrength.value = 1 - 0.62 * near;
  }
}
