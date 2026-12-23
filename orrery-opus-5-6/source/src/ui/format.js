import { AU_KM, LY_AU } from '../sim/constants.js';

const sig = (x, n = 3) => {
  const v = Number(x.toPrecision(n));
  const decimals = v === 0 ? 0 : Math.max(0, n - 1 - Math.floor(Math.log10(Math.abs(v))));
  return v.toLocaleString('en', { minimumFractionDigits: Math.min(decimals, 3), maximumFractionDigits: Math.min(decimals, 3) });
};

/** Splits a distance in kilometres into [number, unit] at a human scale. */
export function distance(km) {
  if (km < 1) return [String(Math.max(1, Math.round(km * 1000))), 'm'];
  if (km < 1e6) return [Math.round(Number(km.toPrecision(km < 1e4 ? 3 : 4))).toLocaleString('en'), 'km'];
  const au = km / AU_KM;
  if (au < 0.1) return [sig(km / 1e6), 'million km'];
  if (au < 4000) return [sig(au), 'AU'];
  const ly = au / LY_AU;
  if (ly < 1e4) return [sig(ly), 'light-years'];
  if (ly < 1e6) return [sig(ly / 1e3), 'thousand light-years'];
  if (ly < 1e9) return [sig(ly / 1e6), 'million light-years'];
  return [sig(ly / 1e9), 'billion light-years'];
}

export function lightTime(km) {
  const s = km / 299792.458;
  if (s < 1) return [s.toFixed(2), 's'];
  if (s < 60) return [s.toFixed(1), 's'];
  if (s < 3600) return [`${Math.floor(s / 60)} min ${Math.floor(s % 60)}`, 's'];
  return [`${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)}`, 'min'];
}

export const speed = (kms) => [kms >= 10 ? kms.toFixed(1) : kms.toFixed(2), 'km/s'];
export { sig };
