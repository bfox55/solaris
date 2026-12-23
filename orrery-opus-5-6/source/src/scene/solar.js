// The solar-system layer: Sun, planets, moons, orbits and small bodies.
import * as THREE from 'three';
import { moonsOf } from '../data/bodies.js';
import { CometTail } from './comet.js';
import { OrbitRibbon } from './orbits.js';
import { Planet } from './planet.js';
import { SmallBodies } from './smallbodies.js';
import { Sun } from './sun.js';

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const GLINT = { planet: 3, dwarf: 2, comet: 2, moon: 1.6, star: 0 };

export class SolarLayer {
  constructor(system, renderer) {
    this.system = system;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.01, 1e5);
    this.sun = new Sun(system.get('sun'));
    this.scene.add(this.sun.group);
    this.planets = system.states.filter((s) => s.body.id !== 'sun').map((s) => new Planet(s, renderer));
    this.byId = new Map(this.planets.map((p) => [p.body.id, p]));
    this.orbits = this.planets.map((p) => new OrbitRibbon(p.state, p.body.parent ? { segments: 200, width: 2.2 } : {}));
    this.tail = new CometTail(system.get('halley'));
    this.scene.add(...this.planets.map((p) => p.group), ...this.orbits.map((o) => o.mesh), this.tail.group);
    this.occluders = new Map(this.planets.map((p) => [p, p.body.parent ? [system.get(p.body.parent)] : moonsOf(p.body.id).map((m) => system.get(m.id)).sort((a, b) => b.body.radius - a.body.radius).slice(0, 4)]));

    const n = this.planets.length;
    this.glintPosition = new Float32Array(n * 3); this.glintStyle = new Float32Array(n * 2);
    const g = new THREE.BufferGeometry(), tint = new Float32Array(n * 3);
    this.planets.forEach((p, i) => new THREE.Color(p.body.color).toArray(tint, i * 3));
    g.setAttribute('position', new THREE.BufferAttribute(this.glintPosition, 3));
    g.setAttribute('style', new THREE.BufferAttribute(this.glintStyle, 2));
    g.setAttribute('tint', new THREE.BufferAttribute(tint, 3));
    this.glints = new THREE.Points(g, new THREE.ShaderMaterial({
      vertexShader: 'attribute vec2 style; attribute vec3 tint; varying vec4 vC; uniform float uPx; void main() { vC = vec4(tint, style.y); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_PointSize = style.x * 2.0 * uPx; if (style.y < 0.01) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }',
      fragmentShader: 'varying vec4 vC; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; float a = 1.0 - smoothstep(0.55, 1.0, d); if (a <= 0.0) discard; gl_FragColor = vec4(vC.rgb * 1.15, a * vC.a); }',
      uniforms: { uPx: { value: 1 } }, transparent: true, depthWrite: false,
    }));
    this.glints.frustumCulled = false; this.glints.renderOrder = 4;
    this.scene.add(this.glints);

    /** Screen anchors for labels and picking, refreshed each frame. */
    this.anchors = system.states.map((state) => ({ id: state.body.id, body: state.body, x: 0, y: 0, radius: 0, depth: 0, visible: false, orbitPx: 0 }));
    this.anchorById = new Map(this.anchors.map((a) => [a.id, a]));
    this.v = new THREE.Vector3();
  }

  addSmallBodies(data) { this.small = new SmallBodies(data); this.scene.add(this.small.points); }

  update({ rig, clock, settings, wall, width, height, px, fade }) {
    const { system, camera } = this, { origin, offset: eye, distance } = rig;
    const view = Math.tan((camera.fov * Math.PI) / 360) * 2; // screen height at unit distance
    const direction = Math.sign(clock.direction) || 1;
    const focus = system.get(rig.focus);
    const inside = distance < 3e6; // close enough that individual planets matter

    this.sun.group.visible = fade > 0.01;
    this.sun.update(origin, eye, rig.quaternion, wall);
    const recede = smooth(4, 7.3, Math.log10(distance));
    this.sun.glow.scale.multiplyScalar(1 - 0.72 * recede * (distance * 0.055 > system.get('sun').radius * 6.5 ? 1 : 0));
    // From light-years away the Sun is just another star: a small bright core, no corona.
    const disc = this.sun.glow.material.uniforms.uDisc; disc.value = Math.max(disc.value, 0.075 * recede);
    this.sun.glow.material.uniforms.uStrength.value *= fade;

    let near = Infinity;
    const nearest = (x, y, z, r) => { near = Math.min(near, Math.hypot(x - eye.x, y - eye.y, z - eye.z) - r); };
    nearest(-origin[0], -origin[1], -origin[2], system.get('sun').radius);

    this.planets.forEach((p, i) => {
      const s = p.state, ribbon = this.orbits[i], a = this.anchorById.get(s.body.id);
      p.group.visible = ribbon.mesh.visible = false; a.visible = false;
      this.glintStyle[i * 2 + 1] = 0;
      if (!inside) return;
      const x = s.drawn[0] - origin[0], y = s.drawn[1] - origin[1], z = s.drawn[2] - origin[2];
      const d = Math.hypot(x - eye.x, y - eye.y, z - eye.z), perPx = (d * view) / height;
      const radiusPx = s.radius / perPx;

      // Moons only separate from their planet once you are near it.
      let apart = 1;
      if (s.parent) {
        const q = s.parent.drawn;
        a.orbitPx = Math.hypot(s.drawn[0] - q[0], s.drawn[1] - q[1], s.drawn[2] - q[2]) / perPx;
        apart = smooth(12, 34, a.orbitPx);
      } else a.orbitPx = Math.hypot(...s.drawn) / perPx;
      if (apart <= 0) return;

      // When one frame spans a large part of an orbit, the body smears into its own track.
      const sweep = Math.abs(clock.step * s.orbit.n);
      const smear = s === focus ? 0 : smooth(0.35, 1.3, sweep);
      p.fade.value = (1 - smear) * apart;

      if (radiusPx > 0.4 && p.fade.value > 0.02) {
        p.group.visible = true;
        nearest(x, y, z, s.radius);
        p.load();
        p.update(origin, eye, clock.step, wall);
        p.setOccluders(this.occluders.get(p));
        if (p.air) p.air.visible = radiusPx > 3;
      }
      this.glintPosition.set([x, y, z], i * 3);
      this.glintStyle[i * 2] = GLINT[s.body.kind];
      this.glintStyle[i * 2 + 1] = (1 - smooth(0.9, 2.6, radiusPx)) * p.fade.value * (s.body.kind === 'planet' ? 1 : 0.85);
      a.visible = p.fade.value > 0.3; a.radius = radiusPx * p.reach; a.globe = radiusPx; a.world = [x, y, z];

      // Orbits
      const major = s.body.kind === 'planet' || s.body.kind === 'moon';
      let alpha = s.parent ? 0.45 : major ? 0.62 : s === focus ? 0.6 : 0.2;
      if (s.parent) alpha *= smooth(18, 70, a.orbitPx) * (1 - 0.6 * smooth(1.2, 5, a.orbitPx / height));
      else {
        alpha *= smooth(5, 26, a.orbitPx);
        if (focus.body.id !== 'sun') alpha *= 0.16 + 0.84 * smooth(12, 160, distance / focus.radius);
      }
      if (s === focus) alpha *= smooth(3, 26, distance / s.radius);
      alpha *= settings.orbits;
      if (alpha > 0.012) {
        ribbon.mesh.visible = true;
        ribbon.update(system, origin, direction);
        const u = ribbon.material.uniforms;
        u.uOpacity.value = alpha; u.uEven.value = Math.max(smear, clock.playing ? 0 : 0); u.uPixel.value = view / height;
      }
    });
    this.glints.geometry.attributes.position.needsUpdate = true;
    this.glints.geometry.attributes.style.needsUpdate = true;
    this.glints.material.uniforms.uPx.value = px;

    this.tail.group.visible = false;
    if (inside) this.tail.update(origin, eye, system.scale, wall);
    if (this.small) {
      const close = focus.body.id === 'sun' ? 1 : 0.35 + 0.65 * smooth(6, 80, distance / focus.radius);
      this.small.update(clock.days, system.scale, origin, px, settings.small * close * (1 - smooth(4.2, 5.4, Math.log10(distance))) * 0.85);
    }

    camera.aspect = width / height;
    camera.position.copy(eye); camera.quaternion.copy(rig.quaternion);
    camera.near = Math.max(1e-8, Math.max(near * 0.35, distance * 1e-5));
    camera.far = Math.max(distance * 6, 3e4);
    camera.updateProjectionMatrix(); camera.updateMatrixWorld(); camera.matrixWorldInverse.copy(camera.matrixWorld).invert();

    // Screen anchors
    const sunAnchor = this.anchorById.get('sun');
    sunAnchor.world = [-origin[0], -origin[1], -origin[2]];
    const ds = Math.hypot(eye.x + origin[0], eye.y + origin[1], eye.z + origin[2]);
    sunAnchor.radius = sunAnchor.globe = (system.get('sun').radius / (ds * view)) * height;
    sunAnchor.visible = fade > 0.2; sunAnchor.orbitPx = 0;
    const blocker = this.anchorById.get(rig.focus);
    for (const a of this.anchors) {
      if (!a.visible) continue;
      this.v.set(...a.world);
      a.depth = Math.hypot(a.world[0] - eye.x, a.world[1] - eye.y, a.world[2] - eye.z);
      this.v.project(camera);
      const ahead = this.v.z < 1 && this.v.z > -1;
      a.x = (this.v.x * 0.5 + 0.5) * width; a.y = (0.5 - this.v.y * 0.5) * height;
      a.visible = ahead && a.x > -40 && a.x < width + 40 && a.y > -40 && a.y < height + 40;
    }
    // Hide labels of anything passing behind the body in focus.
    for (const a of this.anchors) if (a.visible && a !== blocker && blocker.visible && a.depth > blocker.depth && Math.hypot(a.x - blocker.x, a.y - blocker.y) < blocker.globe) a.visible = false;
  }
}
