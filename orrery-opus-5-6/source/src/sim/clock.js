import { DAY_S, J2000_MS, YEAR_D } from './constants.js';

const MIN = 60, HOUR = 3600, DAY = DAY_S, YEAR = YEAR_D * DAY_S, MONTH = YEAR / 12;

/** Detents on the time ruler: simulated seconds per real second. */
export const RATE_STOPS = [
  { rate: 1, label: 'Real time' },
  { rate: MIN, label: '1 min' },
  { rate: HOUR, label: '1 hour' },
  { rate: DAY, label: '1 day' },
  { rate: MONTH, label: '1 month' },
  { rate: YEAR, label: '1 year' },
  { rate: 100 * YEAR, label: '100 yr' },
  { rate: 1e4 * YEAR, label: '10,000 yr' },
  { rate: 1e6 * YEAR, label: '1 Myr' },
  { rate: 1e7 * YEAR, label: '10 Myr' },
];
export const MAX_DAYS = 13e9 * YEAR_D;

const last = RATE_STOPS.length - 1;

export function rateToPosition(rate) {
  const l = Math.log(Math.max(1, Math.abs(rate)));
  for (let i = 0; i < last; i++) {
    const a = Math.log(RATE_STOPS[i].rate), b = Math.log(RATE_STOPS[i + 1].rate);
    if (l <= b) return (i + (l - a) / (b - a)) / last;
  }
  return 1;
}

export function positionToRate(p) {
  const x = Math.min(1, Math.max(0, p)) * last;
  const i = Math.min(last - 1, Math.floor(x));
  const a = Math.log(RATE_STOPS[i].rate), b = Math.log(RATE_STOPS[i + 1].rate);
  return Math.exp(a + (b - a) * (x - i));
}

const plural = (n, unit) => `${n} ${unit}${n === '1' ? '' : 's'}`;
const short = (x) => (x >= 100 ? Math.round(x).toLocaleString('en') : x >= 10 ? x.toFixed(0) : x.toFixed(1).replace(/\.0$/, ''));

export function describeRate(rate) {
  const r = Math.abs(rate);
  if (r < 1.05) return 'Real time';
  for (const [size, name, limit] of [[1, 'second', MIN], [MIN, 'minute', HOUR], [HOUR, 'hour', DAY], [DAY, 'day', 60 * DAY], [MONTH, 'month', 1.95 * YEAR]]) {
    if (r < limit * 0.985) return plural(short(r / size), name) + ' per second';
  }
  const y = r / YEAR;
  if (y < 0.985e6) return plural(y >= 1000 ? Number(y.toPrecision(2)).toLocaleString('en') : short(y), 'year') + ' per second';
  return `${short(y / 1e6)} million years per second`;
}

export class Clock {
  constructor() {
    this.days = Clock.today();
    this.rate = 5 * DAY;
    this.target = this.rate;
    this.direction = 1;
    this.playing = true;
    this.step = 0; // simulated days covered by the latest frame
  }

  static today() { return (Date.now() - J2000_MS) / 86400000; }

  setRate(rate, { immediate = false } = {}) {
    this.target = Math.min(RATE_STOPS[last].rate, Math.max(1, rate));
    if (immediate) this.rate = this.target;
  }

  /** Moves between rates in log space, so a jump from days to millennia reads as acceleration. */
  glide(dt) {
    const k = 1 - Math.exp(-dt * 5);
    this.rate = Math.exp(Math.log(this.rate) + (Math.log(this.target) - Math.log(this.rate)) * k);
    if (Math.abs(this.rate / this.target - 1) < 1e-2) this.rate = this.target;
  }

  advance(dt) {
    this.glide(dt);
    this.step = this.playing ? (this.rate * this.direction * dt) / DAY : 0;
    this.days += this.step;
    if (Math.abs(this.days) >= MAX_DAYS) {
      this.days = Math.sign(this.days) * MAX_DAYS;
      this.playing = false;
    }
  }

  get years() { return this.days / YEAR_D; }

  /** { date, time } strings; falls back to an offset from today once calendars stop being useful. */
  format() {
    const y = 2000 + this.years;
    if (Math.abs(this.years) < 8000) {
      const t = new Date(J2000_MS + this.days * 86400000);
      const year = t.getUTCFullYear();
      const label = year > 0 ? String(year) : `${1 - year} BC`;
      return {
        date: `${t.getUTCDate()} ${t.toLocaleString('en', { month: 'short', timeZone: 'UTC' })} ${label}`,
        time: `${String(t.getUTCHours()).padStart(2, '0')}:${String(t.getUTCMinutes()).padStart(2, '0')} UTC`,
        iso: year > 0 && year < 10000 ? t.toISOString().slice(0, 10) : null,
      };
    }
    const away = Math.abs(y - (2000 + Clock.today() / YEAR_D));
    const size = away >= 1e9 ? `${(away / 1e9).toFixed(3)} billion` : away >= 1e6 ? `${(away / 1e6).toFixed(1)} million` : Math.round(away / 100) * 100 >= 1e4 ? (Math.round(away / 100) * 100).toLocaleString('en') : Math.round(away).toLocaleString('en');
    return { date: `${size} years`, time: this.days > 0 ? 'from now' : 'ago', iso: null };
  }
}
