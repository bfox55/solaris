import * as THREE from 'three';
import { YEAR_D, skyDirection } from '../sim/constants.js';

export const GALACTIC_CENTRE_LY = 26670;
/** The Sun's trip around the galaxy: 230 km/s at 26,670 ly, one lap in about 218 million years. */
export const SUN_ORBIT_RATE = -0.02876; // radians per million years; clockwise from galactic north

export const GALACTIC_NORTH = new THREE.Vector3(...skyDirection(192.8595, 27.1284)).normalize();
const centre0 = new THREE.Vector3(...skyDirection(266.405, -28.936)).projectOnPlane(GALACTIC_NORTH).normalize();

/** Rotation taking galactic axes (X to the galactic centre, Y to galactic north) to scene axes. */
export const GALACTIC_BASIS = new THREE.Matrix4().makeBasis(centre0, GALACTIC_NORTH, new THREE.Vector3().crossVectors(centre0, GALACTIC_NORTH));

/** Andromeda, light-years from the Sun. */
export const ANDROMEDA = new THREE.Vector3(...skyDirection(10.685, 41.269)).multiplyScalar(2.54e6);

const frame = { centre: new THREE.Vector3(), level: new THREE.Quaternion(), spin: new THREE.Quaternion(), days: NaN };
const level0 = new THREE.Quaternion().setFromRotationMatrix(GALACTIC_BASIS);

/** Direction to the galactic centre at a given time, as the Sun is carried around the galaxy. */
export function galacticFrame(days) {
  if (frame.days !== days) {
    frame.days = days;
    frame.spin.setFromAxisAngle(GALACTIC_NORTH, ((SUN_ORBIT_RATE * days) / YEAR_D / 1e6) % (2 * Math.PI));
    frame.centre.copy(centre0).applyQuaternion(frame.spin);
    frame.level.copy(level0);
  }
  return frame;
}
