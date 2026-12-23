// Per-frame state of the solar system: where everything is, and where it is drawn.
import { BODIES, BY_ID } from '../data/bodies.js';
import { AU_KM, U } from './constants.js';
import { createOrbit, orientation, updateOrbit } from './ephemeris.js';

/**
 * Display mapping. `s` runs from 0 (enlarged) to 1 (true scale).
 *
 * At true scale the planets are far too small to see, so the enlarged view compresses
 * distance and size with power laws. Directions, timing and orbit order are untouched.
 */
export const helioDistance = (au, s) => U * Math.pow(au, 0.56 + 0.44 * s);
export const drawnRadius = (km, s, moon = false) => Math.pow(1.8 * Math.pow(km / 6371, moon ? 0.62 : 0.48), 1 - s) * Math.pow((km / AU_KM) * U, s);
/** Moon distance in parent radii. */
export const moonDistance = (x, s) => Math.pow(2 * Math.pow(x, 0.32), 1 - s) * Math.pow(x, s);

export class SolarSystem {
  constructor() {
    this.scale = 0;
    this.days = 0;
    this.states = BODIES.map((body) => ({
      body,
      parent: null,
      orbit: createOrbit(),
      relative: [0, 0, 0], // AU from parent
      helio: [0, 0, 0], //    AU from Sun
      drawn: [0, 0, 0], //    scene units from Sun
      radius: 1, //           scene units
      shrink: 1, //           <1 while another planet is in close-up, so this one reads as distant
      axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
      distance: 0, //         AU from parent
    }));
    this.byId = new Map(this.states.map((s) => [s.body.id, s]));
    for (const s of this.states) if (s.body.parent) s.parent = this.byId.get(s.body.parent);
  }

  get(id) { return this.byId.get(id); }

  update(days, scale) {
    this.days = days;
    this.scale = scale;
    for (const s of this.states) {
      const { body, relative, helio, drawn, parent } = s;
      updateOrbit(body, days, s.orbit, relative);
      s.distance = Math.hypot(relative[0], relative[1], relative[2]);
      s.radius = drawnRadius(body.radius, scale, !!parent);
      s.radius *= s.shrink;
      if (parent) {
        const k = this.moonFactor(s, s.distance);
        for (let i = 0; i < 3; i++) {
          helio[i] = parent.helio[i] + relative[i];
          drawn[i] = parent.drawn[i] + relative[i] * k;
        }
      } else {
        const k = s.distance > 0 ? helioDistance(s.distance, scale) / s.distance : 0;
        for (let i = 0; i < 3; i++) { helio[i] = relative[i]; drawn[i] = relative[i] * k; }
      }
      orientation(body, days, relative, s.orbit, s.axes);
    }
  }

  /** Radius a body will have once it is the one in close-up. */
  fullRadius(id) { const b = this.get(id).body; return drawnRadius(b.radius, this.scale, !!b.parent); }

  /** Multiplier from AU (relative to the planet) to scene units for a moon at `distance` AU. */
  moonFactor(s, distance) {
    const x = (distance * AU_KM) / s.parent.body.radius;
    return (moonDistance(x, this.scale) * s.parent.radius) / distance;
  }
}

export { BY_ID };
