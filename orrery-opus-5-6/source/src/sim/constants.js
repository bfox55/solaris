export const TAU = Math.PI * 2;
export const D2R = Math.PI / 180;
export const AU_KM = 149597870.7;
export const LY_AU = 63241.077;
export const PC_LY = 3.261564;
export const DAY_S = 86400;
export const YEAR_D = 365.25;
export const J2000_MS = Date.UTC(2000, 0, 1, 12);

/** Scene units per astronomical unit in the solar layer. */
export const U = 100;
export const UNITS_PER_LY = U * LY_AU;

const OBLIQUITY = 23.4392911 * D2R;
export const COS_OBL = Math.cos(OBLIQUITY);
export const SIN_OBL = Math.sin(OBLIQUITY);

/**
 * Scene axes: the J2000 ecliptic is the XZ plane, ecliptic north is +Y,
 * and the March equinox direction is +X.
 */
export const eclipticToScene = (x, y, z) => [x, z, -y];
export const equatorialToScene = (x, y, z) => [x, -y * SIN_OBL + z * COS_OBL, -(y * COS_OBL + z * SIN_OBL)];

/** Unit vector in scene axes for a right ascension and declination in degrees. */
export function skyDirection(ra, dec) {
  const c = Math.cos(dec * D2R);
  return equatorialToScene(c * Math.cos(ra * D2R), c * Math.sin(ra * D2R), Math.sin(dec * D2R));
}
