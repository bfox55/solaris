// Owns the renderer and every layer, and decides which layers are visible at the current zoom.
import * as THREE from 'three';
import { LY_AU, PC_LY, U, UNITS_PER_LY, skyDirection } from '../sim/constants.js';
import { GalaxySurvey } from './cosmos.js';
import { GALACTIC_BASIS, GALACTIC_CENTRE_LY, galacticFrame } from './frames.js';
import { SpiralGalaxy } from './galaxy.js';
import { Post } from './post.js';
import { OortCloud, Panorama, Stars } from './sky.js';
import { SolarLayer } from './solar.js';
import { loadBinary, loadTexture, setAnisotropy } from './textures.js';

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Orientation of a disc galaxy on the sky: position angle and inclination in degrees. */
function discBasis(ra, dec, pa, incl) {
  const D = Math.PI / 180, los = new THREE.Vector3(...skyDirection(ra, dec)).normalize();
  const pole = new THREE.Vector3(...skyDirection(0, 90));
  const north = pole.clone().addScaledVector(los, -pole.dot(los)).normalize(), east = new THREE.Vector3().crossVectors(north, los).normalize();
  const major = north.clone().multiplyScalar(Math.cos(pa * D)).addScaledVector(east, Math.sin(pa * D));
  const minor = new THREE.Vector3().crossVectors(los, major);
  const axis = los.clone().multiplyScalar(-Math.cos(incl * D)).addScaledVector(minor, Math.sin(incl * D)).normalize();
  return new THREE.Matrix4().makeBasis(major, axis, new THREE.Vector3().crossVectors(major, axis));
}
const at = (ra, dec, r) => new THREE.Vector3(...skyDirection(ra, dec)).multiplyScalar(r);

const NEIGHBOURS = [
  { id: 'm31', name: 'Andromeda Galaxy', ly: 2.54e6, ra: 10.685, dec: 41.269, pa: 37.7, incl: 77.5, scale: 15.5, pitch: 0.15, bar: 0.9, minor: 0.35, bulge: 1.35, gas: 0.85, seed: 0.37, brightness: 0.9 },
  { id: 'm33', name: 'Triangulum Galaxy', ly: 2.73e6, ra: 23.462, dec: 30.66, pa: 22.5, incl: 54, scale: 5.8, pitch: 0.5, bar: 0.25, minor: 0.8, bulge: 0.35, gas: 1.35, seed: 0.61, brightness: 0.8 },
  { id: 'lmc', name: 'Large Magellanic Cloud', ly: 1.63e5, ra: 80.89, dec: -69.76, pa: 122, incl: 35, scale: 3.1, pitch: 0.9, bar: 1.9, minor: 0.1, bulge: 0.3, gas: 1.5, seed: 0.13, brightness: 0.55 },
  { id: 'smc', name: 'Small Magellanic Cloud', ly: 2.0e5, ra: 13.19, dec: -72.83, pa: 45, incl: 60, scale: 1.7, pitch: 1.2, bar: 1.9, minor: 0.1, bulge: 0.25, gas: 1.3, seed: 0.79, brightness: 0.5 },
];

/** Named structures for labels at intergalactic scale: [name, RA, Dec, millions of light-years]. */
export const CLUSTERS = [
  ['Virgo Cluster', 187.7, 12.4, 54], ['Fornax Cluster', 54.6, -35.5, 62], ['Centaurus Cluster', 192.2, -41.3, 155], ['Hydra Cluster', 159.2, -27.5, 175], ['Norma Cluster', 243.6, -60.9, 222],
  ['Perseus Cluster', 49.95, 41.5, 240], ['Coma Cluster', 194.95, 27.98, 330], ['Leo Cluster', 176.1, 19.8, 315], ['Hercules Cluster', 241.3, 17.7, 510], ['Shapley Supercluster', 202, -31.5, 660],
].map(([name, ra, dec, mly]) => ({ name, mly, position: at(ra, dec, mly) }));

export class World {
  constructor(canvas, system) {
    this.system = system;
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false }));
    r.autoClear = false; r.setClearColor(0x000000, 1);
    setAnisotropy(r.capabilities.getMaxAnisotropy());
    this.deep = new THREE.Scene();
    this.deepCamera = new THREE.PerspectiveCamera(40, 1, 1e-4, 1e8);
    this.solar = new SolarLayer(system, r);
    this.panorama = new Panorama();
    this.oort = new OortCloud(); this.oort.points.renderOrder = 6;
    this.milkyWay = new SpiralGalaxy({ basis: GALACTIC_BASIS, centre: new THREE.Vector3(), stars: 90000, angle: 2.65, pattern: 0.03 });
    this.milkyWay.group.renderOrder = -2;
    this.neighbours = NEIGHBOURS.map((n) => { const g = new SpiralGalaxy({ ...n, basis: discBasis(n.ra, n.dec, n.pa, n.incl), centre: at(n.ra, n.dec, n.ly / 1000) }); g.volume.renderOrder = -3; return Object.assign(g, { info: n }); });
    this.milkyWay.volume.renderOrder = -2; this.milkyWay.stars.renderOrder = -1;
    this.deep.add(this.panorama.mesh, this.oort.points, this.milkyWay.group, ...this.neighbours.map((n) => n.group));
    this.post = new Post(r, [{ scene: this.deep, camera: this.deepCamera }, { scene: this.solar.scene, camera: this.solar.camera }]);
    this.quality = 1; this.frameTime = 12; this.steady = 0;
    this.eyeLy = new THREE.Vector3(); this.tmp = new THREE.Vector3();
    this.shift = { x: 0, y: 0 };
  }

  async load(onProgress) {
    let done = 0;
    const jobs = [
      ...['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'moon'].map((id) => this.solar.byId.get(id).load()),
      loadTexture('milkyway.jpg', { mipmaps: false }).then((t) => { this.renderer.initTexture(t); this.panorama.uniforms.uMap.value = t; }),
      Promise.all([loadBinary('stars.bin'), loadBinary('constellations.bin', Uint32Array), fetch('data/sky.json').then((r) => r.json())]).then(([data, lines, sky]) => {
        this.stars = new Stars(data, lines, sky.named); this.sky = sky;
        this.deep.add(this.stars.points, this.stars.figures);
      }),
      loadBinary('small-bodies.bin').then((d) => this.solar.addSmallBodies(d)),
      loadBinary('galaxies.bin').then((d) => { this.survey = new GalaxySurvey(d); this.survey.points.renderOrder = -5; this.deep.add(this.survey.points); }),
    ];
    await Promise.all(jobs.map((j) => j.then(() => onProgress(++done / jobs.length))));
  }

  /** Starts fetching the maps for a body and its moons, so they are ready when the camera arrives. */
  prepare(id) { for (const p of this.solar.planets) if (p.body.id === id || p.body.parent === id) p.load(); }

  resize(width, height) {
    this.width = width; this.height = height;
    this.ratio = Math.min(window.devicePixelRatio || 1, 2) * this.quality;
    this.renderer.setPixelRatio(this.ratio); this.renderer.setSize(width, height, false);
    this.post.resize(width, height, this.ratio);
  }

  /** Lowers internal resolution on slow GPUs and restores it when there is headroom. */
  adapt(dt) {
    this.frameTime += (dt * 1000 - this.frameTime) * 0.05;
    this.steady += dt;
    if (this.steady < 2.5) return;
    const next = this.frameTime > 26 ? Math.max(0.5, this.quality - 0.15) : this.frameTime < 14 ? Math.min(1, this.quality + 0.1) : this.quality;
    this.steady = 0;
    if (next !== this.quality) { this.quality = next; this.resize(this.width, this.height); }
  }

  update({ rig, clock, settings, wall }) {
    const { width, height } = this, px = this.ratio;
    const eye = this.tmp.set(rig.origin[0] + rig.offset.x, rig.origin[1] + rig.offset.y, rig.origin[2] + rig.offset.z);
    const eyeLy = this.eyeLy.copy(eye).divideScalar(UNITS_PER_LY);
    const zoom = Math.log10(rig.distance / UNITS_PER_LY); // log light-years
    const frame = galacticFrame(clock.days), myr = clock.years / 1e6;

    const outside = smooth(3.15, 4.35, zoom); // 0 inside the Milky Way, 1 looking back at it
    this.panorama.update(0.36 * (1 - outside), frame);
    this.stars.update({ days: clock.days, eye: eyeLy.clone().divideScalar(PC_LY), px, opacity: 1 - smooth(3.3, 4.5, zoom), figures: settings.constellations * 0.32 * (1 - smooth(2.2, 3.2, zoom)), floor: 0.7 * smooth(-0.6, 0.8, zoom) * (1 - smooth(1.9, 2.8, zoom)), gain: 1.6 + 16 * smooth(-1.2, 1.5, zoom) });
    this.oort.points.position.copy(eyeLy).multiplyScalar(-LY_AU / 1000);
    const lz = Math.log10(rig.distance / U);
    this.oort.update(px, 0.34 * settings.small * smooth(2.6, 3.9, lz) * (1 - smooth(5.0, 5.9, lz)));

    const eyeKly = eyeLy.clone().divideScalar(1000), steps = this.quality > 0.8 ? 48 : 30;
    this.milkyWay.update({ eye: eyeKly, myr, px, opacity: outside, steps, centre: frame.centre.clone().multiplyScalar(GALACTIC_CENTRE_LY / 1000) });
    const local = smooth(4.7, 5.5, zoom) * (1 - smooth(8.2, 8.9, zoom));
    for (const g of this.neighbours) g.update({ eye: eyeKly, myr, px, opacity: local, steps });
    const hScale = (height * px) / (2 * Math.tan((this.deepCamera.fov * Math.PI) / 360));
    this.survey.update(eyeLy.clone().divideScalar(1e6), px, smooth(6.0, 7.9, zoom), hScale);

    this.solar.update({ rig, clock, settings, wall, width, height, px, fade: 1 - smooth(3.2, 4.4, zoom) });

    this.deepCamera.aspect = width / height; this.deepCamera.quaternion.copy(rig.quaternion);
    this.deepCamera.updateProjectionMatrix(); this.deepCamera.updateMatrixWorld();
    // Slide the picture so the subject sits centred in the space the panels leave free.
    for (const c of [this.deepCamera, this.solar.camera]) c.setViewOffset(width, height, this.shift.x, this.shift.y, width, height);
  }

  /** Projects a point given relative to the camera onto the screen. */
  project(v, out) {
    const p = this.tmp.copy(v).applyQuaternion(this.deepCamera.quaternion.clone().invert());
    if (p.z >= 0) return null;
    const e = this.deepCamera.projectionMatrix.elements;
    out.x = ((e[0] * p.x + e[8] * p.z) / -p.z * 0.5 + 0.5) * this.width;
    out.y = (0.5 - (e[5] * p.y + e[9] * p.z) / -p.z * 0.5) * this.height;
    return out;
  }

  render(dt, wall) { this.post.render(dt, wall); }
}
