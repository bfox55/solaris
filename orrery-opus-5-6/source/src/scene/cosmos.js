// The local universe: 43,000 galaxies from the 2MASS Redshift Survey at their measured distances.
import * as THREE from 'three';

const VERT = /* glsl */ `
  attribute float magnitude; attribute float late;
  uniform float uPx, uOpacity, uHeight; uniform vec3 uEye;
  varying vec3 vColor; varying float vSize, vTurn, vFlat;
  float h(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
  void main() {
    vec3 p = position - uEye; float d = max(length(p), 1e-3);
    float lum = pow(10.0, -0.4 * (magnitude + 24.0));                 // relative to a large spiral
    float across = 0.11 * pow(lum, 0.4) / d * uHeight;                // pixels, for a ~110 kly disc
    float glow = 0.35 + 1.9 * pow(lum, 0.7) * clamp(pow(700.0 / d, 0.5), 0.4, 3.0);
    vSize = clamp(across * 1.6, (1.7 + 0.8 * min(lum, 2.0)) * uPx, 46.0 * uPx);
    vTurn = h(position) * 6.28318; vFlat = mix(0.75, 0.3 + 0.6 * h(position.zxy), late);
    vec3 warm = vec3(1.0, 0.62, 0.36), cool = vec3(0.46, 0.68, 1.0);
    vColor = mix(warm, cool, late) * glow * uOpacity * 0.5;
    gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * p, 1.0);
    gl_PointSize = vSize; vSize /= uPx;
  }
`;
const FRAG = /* glsl */ `
  varying vec3 vColor; varying float vSize, vTurn, vFlat;
  void main() {
    vec2 p = (gl_PointCoord - 0.5) * 2.0;
    float big = smoothstep(4.0, 10.0, vSize);
    float c = cos(vTurn), s = sin(vTurn);
    p = vec2(c * p.x - s * p.y, s * p.x + c * p.y); p.y /= mix(1.0, vFlat, big);
    float d = length(p); if (d > 1.0) discard;
    float a = mix(1.0 - smoothstep(0.2, 1.0, d), exp(-d * 9.0) * 1.7 + pow(1.0 - d, 2.0) * 0.4, big);
    gl_FragColor = vec4(vColor * a, 1.0);
  }
`;

export class GalaxySurvey {
  constructor(data) {
    const n = (this.count = data.length / 5);
    const buffer = new THREE.InterleavedBuffer(data, 5), g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.InterleavedBufferAttribute(buffer, 3, 0));
    g.setAttribute('magnitude', new THREE.InterleavedBufferAttribute(buffer, 1, 3));
    g.setAttribute('late', new THREE.InterleavedBufferAttribute(buffer, 1, 4));
    g.setDrawRange(0, n);
    this.uniforms = { uPx: { value: 1 }, uOpacity: { value: 0 }, uHeight: { value: 1000 }, uEye: { value: new THREE.Vector3() } };
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: this.uniforms, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.points.frustumCulled = false;
  }
  update(eye, px, opacity, heightScale) {
    this.uniforms.uEye.value.copy(eye); this.uniforms.uPx.value = px; this.uniforms.uOpacity.value = opacity; this.uniforms.uHeight.value = heightScale;
    this.points.visible = opacity > 0.003;
  }
}
