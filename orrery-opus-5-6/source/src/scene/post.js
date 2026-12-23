import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { Pass } from 'three/addons/postprocessing/Pass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

/** Draws the deep-sky layer, then the solar system over it with a fresh depth buffer. */
class LayersPass extends Pass {
  constructor(layers) { super(); this.layers = layers; this.needsSwap = false; }
  render(renderer, _write, read) {
    renderer.setRenderTarget(read);
    renderer.clear();
    for (const { scene, camera } of this.layers) { renderer.clearDepth(); renderer.render(scene, camera); }
  }
}

const Final = {
  uniforms: { tDiffuse: { value: null }, uExposure: { value: 1 }, uTime: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uExposure, uTime; varying vec2 vUv;
    // ACES filmic fit (Stephen Hill)
    vec3 aces(vec3 c) {
      c = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * c;
      c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.4329510) + 0.238081);
      return clamp(mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * c, 0.0, 1.0);
    }
    float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    void main() {
      vec3 c = max(texture2D(tDiffuse, vUv).rgb, 0.0) * uExposure;
      vec2 v = vUv - 0.5; c *= 1.0 - dot(v, v) * 0.42;
      c = aces(c * 1.5);
      c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
      // One code value of noise keeps dark gradients from banding.
      c += (hash(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) / 255.0;
      gl_FragColor = vec4(c, 1.0);
    }
  `,
};

export class Post {
  constructor(renderer, layers) {
    this.composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }));
    this.composer.addPass(new LayersPass(layers));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.42, 0.72, 0.95);
    this.composer.addPass(this.bloom);
    this.final = new ShaderPass(Final);
    this.composer.addPass(this.final);
  }
  resize(w, h, ratio) { this.composer.setPixelRatio(ratio); this.composer.setSize(w, h); }
  render(dt, wall) { this.final.uniforms.uTime.value = wall; this.composer.render(dt); }
}
