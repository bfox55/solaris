// Camera rig: orbits a focus point, zooms across 22 orders of magnitude, and flies between targets.
import * as THREE from 'three';
import { UNITS_PER_LY } from '../sim/constants.js';
import { ANDROMEDA, GALACTIC_CENTRE_LY, galacticFrame } from './frames.js';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const ease = (t) => t * t * t * (t * (6 * t - 15) + 10);
const wrapAngle = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

export const STOPS = {
  stars: 45 * UNITS_PER_LY,
  galaxy: 1.15e5 * UNITS_PER_LY,
  group: 4.6e6 * UNITS_PER_LY,
  cosmos: 1.1e9 * UNITS_PER_LY,
};
export const MAX_DISTANCE = STOPS.cosmos;

/**
 * Smooth zoom-and-pan path (van Wijk & Nuij 2003). Returns [fraction of the way, distance]
 * at progress p, pulling back just far enough to keep both ends legible.
 */
function flightPath(separation, d0, d1, p) {
  const RHO = 1.25, R2 = RHO * RHO;
  if (separation < 0.02 * Math.max(d0, d1)) {
    const d = d0 * Math.pow(d1 / d0, p);
    return [Math.abs(d1 / d0 - 1) > 1e-3 ? (d - d0) / (d1 - d0) : p, d, Math.abs(Math.log(d1 / d0)) / RHO];
  }
  const b0 = (d1 * d1 - d0 * d0 + R2 * R2 * separation ** 2) / (2 * d0 * R2 * separation);
  const b1 = (d1 * d1 - d0 * d0 - R2 * R2 * separation ** 2) / (2 * d1 * R2 * separation);
  const r0 = -Math.asinh(b0), r1 = -Math.asinh(b1), S = (r1 - r0) / RHO;
  const s = p * S;
  const u = (d0 / R2) * (Math.cosh(r0) * Math.tanh(RHO * s + r0) - Math.sinh(r0));
  return [clamp(u / separation, 0, 1), (d0 * Math.cosh(r0)) / Math.cosh(RHO * s + r0), S];
}

export class Rig {
  constructor(system) {
    this.system = system;
    this.focus = 'sun';
    this.distance = 1; this.goalDistance = 1;
    this.yaw = 0.6; this.goalYaw = 0.6;
    this.pitch = 0.5; this.goalPitch = 0.5;
    this.anchor = [0, 0, 0]; //  the focused body (or a point in flight), scene units from the Sun
    this.origin = [0, 0, 0]; //  what the camera looks at: the anchor plus any galactic recentring
    this.offset = new THREE.Vector3(); // camera relative to origin
    this.quaternion = new THREE.Quaternion();
    this.flight = null;
    this.aspect = 1.6;
    this.galactic = 0;
    this.centre = new THREE.Vector3(); // galactic centre, light-years from the Sun
    this.drift = 0;
  }

  get state() { return this.system.get(this.focus); }
  /** Distance that frames the planets, for the current scale mode and window shape. */
  get overview() { return 1180 * Math.pow(5.9, this.system.scale) * Math.max(1, 1.45 / this.aspect); }
  get minDistance() { return this.system.fullRadius(this.focus) * (this.focus === 'sun' ? 1.5 : 1.22); }

  /** Landmarks along the zoom range, evenly weighted so scrolling feels steady at every scale. */
  anchors() {
    const lo = Math.log10(this.minDistance), solar = Math.log10(this.overview);
    return [[0, lo], [0.24, solar], [0.46, Math.log10(STOPS.stars)], [0.65, Math.log10(STOPS.galaxy)], [0.82, Math.log10(STOPS.group)], [1, Math.log10(STOPS.cosmos)]];
  }

  toPosition(distance) {
    const A = this.anchors(), l = Math.log10(distance);
    for (let i = 1; i < A.length; i++) if (l <= A[i][1] || i === A.length - 1) {
      return clamp(A[i - 1][0] + ((l - A[i - 1][1]) / (A[i][1] - A[i - 1][1])) * (A[i][0] - A[i - 1][0]), 0, 1);
    }
    return 1;
  }

  toDistance(t) {
    const A = this.anchors();
    for (let i = 1; i < A.length; i++) if (t <= A[i][0] || i === A.length - 1) {
      return 10 ** (A[i - 1][1] + ((t - A[i - 1][0]) / (A[i][0] - A[i - 1][0])) * (A[i][1] - A[i - 1][1]));
    }
    return MAX_DISTANCE;
  }

  zoom(notches) {
    if (this.flight) return;
    const d = this.goalDistance;
    const next = this.toDistance(clamp(this.toPosition(d) + notches * 0.0065, 0, 1));
    // Close to a body, cap the step so small worlds do not rush past.
    const cap = d < 3e4 ? Math.pow(10, 0.06 * Math.abs(notches)) : Infinity;
    this.goalDistance = clamp(clamp(next, d / cap, d * cap), this.minDistance, MAX_DISTANCE);
  }

  rotate(dx, dy) {
    this.goalYaw -= dx; this.yawFree = true;
    this.goalPitch = clamp(this.goalPitch + dy, -1.55, 1.55);
    if (this.flight) { if (this.flight.aim !== null) this.flight.aim -= dx; this.flight.yaw1 -= dx; this.flight.pitch1 = clamp(this.flight.pitch1 + dy, -1.55, 1.55); }
  }

  /** Yaw that puts the camera on a body's sunlit side with a little terminator showing. */
  sunnyYaw(id, bias = 0.75) {
    const p = this.system.get(id).drawn;
    return Math.atan2(-p[0], -p[2]) + bias;
  }

  /** Yaw that sees the Milky Way and Andromeda side by side. */
  broadsideYaw() {
    const a = ANDROMEDA.clone().applyQuaternion(galacticFrame(this.system.days).level.clone().invert());
    return Math.atan2(a.x, a.z) + Math.PI / 2;
  }

  /** `aim` is a sunlit-side offset: yaw then tracks the Sun during the flight, whatever the clock is doing. */
  flyTo({ focus = this.focus, distance, aim = null, yaw = aim === null ? this.goalYaw : this.sunnyYaw(focus, aim), pitch = this.goalPitch, instant = false, duration }) {
    const from = { origin: [...this.anchor], focus: this.focus, anchored: this.flight ? null : this.focus, distance: this.distance };
    const base = this.system.get(from.focus).drawn;
    from.shift = from.origin.map((c, k) => c - base[k]);
    this.focus = focus;
    this.goalDistance = distance;
    const yaw1 = this.yaw + wrapAngle(yaw - this.yaw);
    this.goalYaw = yaw1; this.goalPitch = pitch;
    if (instant || this.calm) { this.flight = null; this.distance = distance; this.yaw = yaw1; this.pitch = pitch; return; }
    const sep = Math.hypot(...this.system.get(focus).drawn.map((c, k) => c - from.origin[k]));
    const [, , S] = flightPath(sep, from.distance, distance, 1);
    this.flight = { t: 0, duration: duration ?? clamp(0.9 + S * 0.32, 1.1, 4.2), from, yaw0: this.yaw, pitch0: this.pitch, yaw1, pitch1: pitch, aim };
  }

  update(dt) {
    const target = this.system.get(this.focus).drawn;
    if (this.flight) {
      const f = this.flight;
      f.t = Math.min(1, f.t + dt / f.duration);
      const p = ease(f.t);
      if (f.aim !== null) this.goalYaw = f.yaw1 = f.yaw1 + wrapAngle(this.sunnyYaw(this.focus, f.aim) - f.yaw1);
      const start = this.system.get(f.from.focus).drawn;
      const a = [0, 1, 2].map((k) => start[k] + f.from.shift[k]);
      const goal = clamp(this.goalDistance, this.minDistance, MAX_DISTANCE);
      const [q, d] = flightPath(Math.hypot(target[0] - a[0], target[1] - a[1], target[2] - a[2]), f.from.distance, goal, p);
      const w = f.t >= 1 ? 1 : q;
      for (let k = 0; k < 3; k++) this.anchor[k] = a[k] + (target[k] - a[k]) * w;
      this.distance = d;
      this.yaw = f.yaw0 + (f.yaw1 - f.yaw0) * p;
      this.pitch = f.pitch0 + (f.pitch1 - f.pitch0) * p;
      if (f.t >= 1) { this.flight = null; this.distance = goal; }
    } else {
      this.goalDistance = clamp(this.goalDistance, this.minDistance, MAX_DISTANCE);
      const k = 1 - Math.exp(-dt * 9);
      this.goalYaw += this.drift * dt;
      this.distance = Math.exp(Math.log(this.distance) + (Math.log(this.goalDistance) - Math.log(this.distance)) * k);
      this.yaw += (this.goalYaw - this.yaw) * k;
      this.pitch += (this.goalPitch - this.pitch) * k;
      for (let i = 0; i < 3; i++) this.anchor[i] = target[i];
    }

    // Past a few thousand light-years, recentre on the galaxy and level the horizon with its disc.
    const ly = this.distance / UNITS_PER_LY;
    this.galactic = smooth(3.4, 4.9, Math.log10(Math.max(1, ly)));
    const frame = galacticFrame(this.system.days);
    this.centre.copy(frame.centre).multiplyScalar(GALACTIC_CENTRE_LY);
    const g = this.galactic * GALACTIC_CENTRE_LY * UNITS_PER_LY;
    // Farther out still, look at the midpoint of the Milky Way and Andromeda.
    const m = 0.5 * smooth(5.6, 6.4, Math.log10(Math.max(1, ly))) * UNITS_PER_LY;
    this.origin[0] = this.anchor[0] + frame.centre.x * g + ANDROMEDA.x * m;
    this.origin[1] = this.anchor[1] + frame.centre.y * g + ANDROMEDA.y * m;
    this.origin[2] = this.anchor[2] + frame.centre.z * g + ANDROMEDA.z * m;
    const tilt = new THREE.Quaternion().slerp(frame.level, this.galactic);
    const c = Math.cos(this.pitch);
    this.offset.set(c * Math.sin(this.yaw), Math.sin(this.pitch), c * Math.cos(this.yaw));
    const look = new THREE.Matrix4().lookAt(this.offset, new THREE.Vector3(), new THREE.Vector3(0, 1, 0));
    this.quaternion.setFromRotationMatrix(look).premultiply(tilt);
    this.offset.applyQuaternion(tilt).multiplyScalar(this.distance);
  }
}
