import { BODIES, BY_ID, moonsOf } from '../data/bodies.js';
import { AU_KM } from '../sim/constants.js';
import { RATE_STOPS, describeRate, positionToRate, rateToPosition } from '../sim/clock.js';
import { orbitalSpeed } from '../sim/ephemeris.js';
import { distance, lightTime, speed } from './format.js';
import { icons } from './icons.js';
import { Ruler } from './ruler.js';

const $ = (id) => document.getElementById(id);
const make = (tag, props = {}, ...children) => { const e = Object.assign(document.createElement(tag), props); e.append(...children); return e; };

export const SPACE_STOPS = ['body', 'solar', 'stars', 'galaxy', 'group', 'cosmos'];

export const REGIONS = {
  solar: {
    title: 'Solar System', kind: 'One star, eight planets', color: '#ffc774',
    about: 'Everything here formed 4.6 billion years ago from one collapsing cloud. The dots between Mars and Jupiter, and beyond Neptune, are 23,800 real asteroids and icy bodies on their own orbits.',
    facts: { 'Planets': '8', 'Known moons': '400+', 'Neptune’s orbit': '60 AU across', 'Sun’s share of mass': '99.8%' },
  },
  stars: {
    title: 'Nearby Stars', kind: 'Our corner of the galaxy', color: '#a9c8ff',
    about: 'Each point is a catalogued star at its measured distance, drifting at its measured speed. Watch the constellations slowly come apart over tens of thousands of years.',
    facts: { 'Stars plotted': '30,613', 'Nearest': 'Proxima, 4.2 light-years', 'Brightest': 'Sirius, 8.6 light-years' },
  },
  galaxy: {
    title: 'Milky Way', kind: 'Barred spiral galaxy', color: '#ffd2a0',
    about: 'The arms are not fixed structures. They are waves of crowding that stars drift through, lighting up with newborn suns as they pass. This view is a model; nobody has seen our galaxy from outside.',
    facts: { 'Diameter': 'About 100,000 light-years', 'Stars': '100–400 billion', 'Sun to centre': '26,700 light-years', 'One solar lap': '218 million years' },
  },
  group: {
    title: 'Local Group', kind: 'Our galactic neighbourhood', color: '#c3b8ff',
    about: 'The Milky Way and Andromeda dominate a family of over 50 galaxies. The two are drawing closer, and may merge in several billion years.',
    facts: { 'Andromeda': '2.5 million light-years', 'Triangulum': '2.7 million light-years', 'Magellanic Clouds': '200,000 light-years' },
  },
  cosmos: {
    title: 'Local Universe', kind: 'Mapped by redshift', color: '#ffb8a6',
    about: 'Every point is a whole galaxy from the 2MASS Redshift Survey. They gather into clusters, walls and filaments around great voids. The dark wedge is where our own galaxy blocks the view.',
    facts: { 'Galaxies plotted': '43,046', 'Mapped radius': '1.1 billion light-years', 'Visible universe': '46 billion light-years' },
  },
};

export const MOMENTS = [
  { id: 'eclipse', title: 'Total solar eclipse', when: '2 Aug 2027', note: 'The Moon’s shadow crosses North Africa', date: Date.UTC(2027, 7, 2, 8, 40), rate: 600, focus: 'earth', view: { distance: 4.1, bias: 0.3, pitch: 0.3 } },
  { id: 'halley', title: 'Halley’s Comet returns', when: 'Jul 2061', note: 'Tail at full stretch as it rounds the Sun', date: Date.UTC(2061, 6, 4), rate: 86400, focus: 'halley', view: { units: 105, bias: 1.15, pitch: 0.42 } },
  { id: 'conjunction', title: 'Great conjunction', when: '21 Dec 2020', note: 'Jupiter and Saturn line up seen from Earth', date: Date.UTC(2020, 11, 1), rate: 2 * 86400, focus: 'sun', view: { overview: 0.95, yaw: 2.2, pitch: 1.3 } },
  { id: 'mars', title: 'Mars at its closest in 60,000 years', when: '27 Aug 2003', note: '55.8 million km from Earth', date: Date.UTC(2003, 7, 7), rate: 2 * 86400, focus: 'sun', view: { overview: 0.38, yaw: 2.9, pitch: 1.25 } },
];

export class Hud {
  constructor({ system, clock, rig, settings, actions }) {
    Object.assign(this, { system, clock, rig, settings, actions });
    this.buildBodies(); this.buildSpace(); this.buildTime(); this.buildMenu(); this.buildCalendar(); this.buildTools();
    this.tick = 0;
  }

  // ── Bodies ────────────────────────────────────────────────────────────────
  buildBodies() {
    const nav = $('bodies');
    this.rows = new Map(); this.moonLists = new Map();
    const size = (r) => `${Math.max(5, Math.min(16, 3.2 * Math.pow(r / 2000, 0.4) + 3)).toFixed(1)}px`;
    const row = (b, sub) => {
      const dist = make('span');
      const el = make('button', { className: `body${sub ? ' sub' : ''}`, type: 'button' }, make('i'), make('span', { textContent: b.id === 'halley' ? 'Halley' : b.name }), dist);
      el.style.setProperty('--c', b.color); el.style.setProperty('--d', sub ? '6px' : size(b.radius));
      el.addEventListener('click', () => this.actions.visit(b.id));
      this.rows.set(b.id, { el, dist, body: b });
      return el;
    };
    const add = (b) => {
      nav.append(row(b));
      const moons = moonsOf(b.id);
      if (moons.length) { const box = make('div', { className: 'moons' }, make('div', {}, ...moons.map((m) => row(m, true)))); nav.append(box); this.moonLists.set(b.id, box); }
    };
    BODIES.filter((b) => b.kind === 'star' || b.kind === 'planet').forEach(add);
    nav.append(make('h2', { textContent: 'Smaller worlds' }));
    BODIES.filter((b) => b.kind === 'dwarf' || b.kind === 'comet').forEach(add);
  }

  // ── Rulers ────────────────────────────────────────────────────────────────
  buildSpace() {
    const labels = ['Sun', 'Solar System', 'Nearby stars', 'Milky Way', 'Local Group', 'Universe'];
    this.space = new Ruler($('space'), {
      label: 'Zoom', ticks: 14, stops: labels.map((label, i) => ({ label, at: i / 5, minor: i === 4 })),
      onInput: (t) => this.actions.zoomTo(t), onStop: (i) => this.actions.travel(SPACE_STOPS[i]), describe: () => $('span').textContent,
    });
  }

  buildTime() {
    const host = $('time');
    this.date = make('b'); this.hour = make('span');
    this.dateButton = make('button', { className: 'date', type: 'button', title: 'Choose a date' }, this.date, this.hour);
    this.dateButton.setAttribute('aria-expanded', 'false');
    this.dateButton.addEventListener('click', () => this.toggle('calendar', this.dateButton));
    this.play = make('button', { className: 'icon-button', id: 'play', type: 'button' });
    this.play.addEventListener('click', () => this.actions.togglePlay());
    this.reverse = make('button', { className: 'icon-button', type: 'button', innerHTML: icons.reverse, title: 'Run time backwards (R)' });
    this.reverse.setAttribute('aria-label', 'Run time backwards');
    this.reverse.addEventListener('click', () => this.actions.reverse());
    this.now = make('button', { className: 'icon-button', type: 'button', innerHTML: icons.now, title: 'Back to today (N)' });
    this.now.setAttribute('aria-label', 'Back to today');
    this.now.addEventListener('click', () => this.actions.today());
    this.rateText = make('div', { className: 'rate' });
    host.append(make('div', { className: 'clock' }, this.dateButton, make('div', { className: 'transport' }, this.reverse, this.play, this.now), this.rateText));
    const n = RATE_STOPS.length - 1;
    this.speed = new Ruler(host, {
      label: 'Speed of time', ticks: 7, stops: RATE_STOPS.map((s, i) => ({ label: s.label, at: i / n, minor: [1, 4, 6, 8].includes(i) })),
      onInput: (t) => this.actions.setRate(positionToRate(t)), onStop: (i) => this.actions.setRate(RATE_STOPS[i].rate), describe: () => describeRate(this.clock.target),
    });
  }

  // ── Tools, menu, calendar ─────────────────────────────────────────────────
  buildTools() {
    const button = $('menu-button');
    button.innerHTML = icons.options;
    button.addEventListener('click', () => this.toggle('menu', button));
    this.scaleButtons = [...document.querySelectorAll('[data-scale]')];
    for (const b of this.scaleButtons) b.addEventListener('click', () => this.actions.setTrueScale(b.dataset.scale === '1'));
    document.addEventListener('pointerdown', (e) => {
      for (const [id, opener] of [['menu', button], ['calendar', this.dateButton]]) if (!$(id).hidden && !$(id).contains(e.target) && !opener.contains(e.target)) this.close(id, opener);
    }, true);
    $('show-hud').addEventListener('click', () => this.actions.toggleHud());
  }

  toggle(id, opener) {
    const el = $(id), open = el.hidden;
    this.closeAll();
    if (!open) return;
    el.hidden = false; opener.setAttribute('aria-expanded', 'true');
    if (id === 'calendar') {
      const r = opener.getBoundingClientRect(), panel = $('time').getBoundingClientRect();
      el.style.left = `${Math.max(10, Math.min(innerWidth - el.offsetWidth - 10, r.left - 6))}px`;
      el.style.bottom = `${innerHeight - panel.top + 8}px`;
      const iso = this.clock.format().iso; if (iso) this.dateInput.value = iso;
    }
  }
  close(id, opener) { $(id).hidden = true; opener.setAttribute('aria-expanded', 'false'); }
  closeAll() {
    const open = !$('menu').hidden || !$('calendar').hidden;
    this.close('menu', $('menu-button')); this.close('calendar', this.dateButton);
    return open;
  }

  buildMenu() {
    const menu = $('menu');
    this.switches = {};
    const add = (key, title, note) => {
      const b = make('button', { className: 'switch', type: 'button' }, make('span', {}, title, ...(note ? [make('small', { textContent: note })] : [])), make('i'));
      b.setAttribute('role', 'switch');
      b.addEventListener('click', () => this.actions.set(key, !this.settings[key]));
      this.switches[key] = b; menu.append(b);
    };
    add('orbits', 'Orbits'); add('labels', 'Names'); add('small', 'Asteroids and icy bodies'); add('constellations', 'Constellations');
    add('autoPace', 'Match speed to view', 'Picks a sensible speed as you move between planets, stars and galaxies');
    const keys = make('div', { className: 'keys' });
    for (const [k, t] of [['Space', 'Play or pause'], [', .', 'Slower, faster'], ['0–9', 'Sun, planets, Pluto'], ['O', 'Whole solar system'], ['T', 'True scale'], ['H', 'Hide controls']]) keys.append(make('kbd', { textContent: k }), t);
    menu.append(keys);
    const hide = make('button', { className: 'button', type: 'button', textContent: 'Hide controls' }); hide.addEventListener('click', () => this.actions.toggleHud());
    const full = make('button', { className: 'button', type: 'button', textContent: 'Full screen' }); full.addEventListener('click', () => this.actions.fullscreen());
    menu.append(make('div', { className: 'menu-foot' }, hide, full));
    menu.append(make('p', { className: 'credits', textContent: 'Orbits: NASA/JPL. Planet maps: Solar System Scope, CC BY 4.0. Moon maps and Milky Way: NASA. Stars: HYG, CC BY-SA 4.0. Galaxies: 2MASS Redshift Survey.' }));
  }

  buildCalendar() {
    const box = $('calendar');
    this.dateInput = make('input', { type: 'date', min: '0001-01-01', max: '9999-12-31', required: true });
    this.dateInput.setAttribute('aria-label', 'Date');
    const go = make('button', { className: 'button', type: 'submit', textContent: 'Go to date' }); go.style.flex = 'none'; go.style.minHeight = '36px';
    const form = make('form', {}, this.dateInput, go);
    form.addEventListener('submit', (e) => { e.preventDefault(); const t = Date.parse(`${this.dateInput.value}T12:00:00Z`); if (Number.isFinite(t)) { this.actions.goToDate(t); this.closeAll(); } });
    box.append(form, make('h2', { textContent: 'Moments worth seeing' }));
    for (const m of MOMENTS) {
      const b = make('button', { className: 'moment', type: 'button' }, m.title, make('small', { textContent: `${m.when}. ${m.note}` }));
      b.addEventListener('click', () => { this.closeAll(); this.actions.moment(m); });
      box.append(b);
    }
  }

  // ── Facts ─────────────────────────────────────────────────────────────────
  showFacts(key) {
    const box = $('facts'); box.scrollTop = 0;
    const region = REGIONS[key], b = region ? null : BY_ID.get(key);
    const info = region ?? { title: b.name, kind: b.type, about: b.about, facts: b.facts, color: b.color };
    document.documentElement.style.setProperty('--accent', info.color);
    this.live = null;
    const parts = [make('h1', { textContent: info.title }), make('p', { className: 'kind', textContent: info.kind }), make('p', { className: 'about', textContent: info.about })];
    if (b && b.id !== 'sun') {
      const cell = (label) => { const v = make('dd'); return [make('div', {}, make('dt', { textContent: label }), v), v]; };
      const parent = b.parent ? BY_ID.get(b.parent).name : 'the Sun';
      const [a, distanceTo] = cell(`From ${parent}`), [c, moving] = cell('Orbital speed'), [d, light] = cell('Sunlight takes'), [e, earth] = cell('From Earth');
      parts.push(make('dl', { className: 'live' }, a, c, d, ...(b.id === 'earth' || b.id === 'moon' ? [] : [e])));
      this.live = { state: this.system.get(b.id), distanceTo, moving, light, earth: b.id === 'earth' || b.id === 'moon' ? null : earth };
    }
    parts.push(make('dl', {}, ...Object.entries(info.facts).map(([k, v]) => make('div', {}, make('dt', { textContent: k }), make('dd', { textContent: v })))));
    if (b && !['earth', 'sun', 'halley'].includes(b.id)) parts.push(this.sizeFigure(b));
    const toggle = make('button', { id: 'facts-toggle', type: 'button', innerHTML: icons.chevron }); toggle.setAttribute('aria-label', 'Show or hide details');
    box.replaceChildren(...parts, toggle);
    box.onclick = () => box.classList.toggle('open');
    this.updateLive();
  }

  /** The body drawn beside Earth, both to scale. */
  sizeFigure(b) {
    const k = b.radius / 6371, H = 76, W = 248;
    const eR = (H / 2 - 1) / Math.max(1, k), bR = Math.max(0.8, eR * k), bx = eR * 2 + 20 + bR;
    const text = k >= 1 ? `${k.toFixed(1)} times as wide as Earth` : k > 0.095 ? `${Math.round(k * 100)}% of Earth’s width` : `Earth is ${Math.round(1 / k)} times wider`;
    const fig = make('figure');
    fig.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMinYMid meet" aria-hidden="true"><circle cx="${eR + 1}" cy="${H / 2}" r="${eR}" fill="#7db8ff"/><circle cx="${bx}" cy="${H / 2}" r="${bR}" fill="${b.color}"/></svg><figcaption>${text}</figcaption>`;
    return fig;
  }

  updateLive() {
    const L = this.live; if (!L) return;
    const put = (el, [n, unit]) => { const t = `${n}|${unit}`; if (el._t !== t) { el._t = t; el.replaceChildren(n + ' ', make('small', { textContent: unit })); } };
    const s = L.state, helio = Math.hypot(...s.helio) * AU_KM;
    put(L.distanceTo, distance(s.distance * AU_KM));
    put(L.moving, speed(orbitalSpeed(s.orbit, s.distance)));
    put(L.light, lightTime(helio));
    if (L.earth) { const e = this.system.get('earth').helio; put(L.earth, distance(Math.hypot(s.helio[0] - e[0], s.helio[1] - e[1], s.helio[2] - e[2]) * AU_KM)); }
  }

  // ── State ─────────────────────────────────────────────────────────────────
  setFocus(id) {
    const b = BY_ID.get(id), family = b.parent ?? id;
    for (const [key, r] of this.rows) r.el.toggleAttribute('aria-current', false), key === id && r.el.setAttribute('aria-current', 'true');
    for (const [key, box] of this.moonLists) box.classList.toggle('open', key === family);
    this.space.setStop(0, { label: b.name.replace('Halley’s Comet', 'Halley') });
    const el = this.rows.get(id).el, nav = $('bodies');
    setTimeout(() => {
      const r = el.getBoundingClientRect(), n = nav.getBoundingClientRect();
      if (r.left < n.left || r.right > n.right) nav.scrollBy({ left: r.left - n.left - n.width / 2 + r.width / 2, behavior: 'smooth' });
      if (r.top < n.top || r.bottom > n.bottom) nav.scrollBy({ top: r.top - n.top - n.height / 2, behavior: 'smooth' });
    }, 380);
  }

  sync() {
    for (const [k, b] of Object.entries(this.switches)) b.setAttribute('aria-checked', String(!!this.settings[k]));
    for (const b of this.scaleButtons) b.setAttribute('aria-checked', String((b.dataset.scale === '1') === this.settings.trueScale));
    this.play.innerHTML = this.clock.playing ? icons.pause : icons.play;
    this.play.setAttribute('aria-label', this.clock.playing ? 'Pause' : 'Play'); this.play.title = this.clock.playing ? 'Pause (Space)' : 'Play (Space)';
    this.reverse.setAttribute('aria-pressed', String(this.clock.direction < 0));
    this.rateKey = null;
  }

  update(span) {
    const { clock, rig } = this;
    this.speed.set(rateToPosition(clock.rate));
    const A = rig.anchors(); for (let i = 0; i < 6; i++) this.space.setStop(i, { at: A[i][0] });
    this.space.set(rig.toPosition(rig.distance));
    if (this.tick++ % 4) return; // text at a readable rate
    const f = clock.format();
    if (this.date.textContent !== f.date) this.date.textContent = f.date;
    if (this.hour.textContent !== f.time) this.hour.textContent = f.time;
    const words = describeRate(clock.rate), key = words + clock.playing + clock.direction;
    if (key !== this.rateKey) {
      this.rateKey = key;
      const [amount, rest] = words === 'Real time' ? [words, ''] : [words.replace(' per second', ''), 'per second'];
      this.rateText.replaceChildren(amount, make('small', { textContent: !clock.playing ? 'paused' : [rest, clock.direction < 0 ? 'backwards' : ''].filter(Boolean).join(', ') || 'one second per second' }));
    }
    const [n, unit] = distance(span);
    const text = `${n} ${unit}`; if (this.spanText !== text) { this.spanText = text; $('span').replaceChildren('This view spans ', make('b', { textContent: text })); }
    if (this.tick % 8 === 1) {
      this.updateLive();
      if (this.tick % 32 === 1) for (const r of this.rows.values()) if (r.body.id !== 'sun' && !r.body.parent) { const t = `${this.system.get(r.body.id).distance.toFixed(r.body.kind === 'planet' && r.body.radius < 7000 ? 2 : 1)} AU`; if (r.dist.textContent !== t) r.dist.textContent = t; }
    }
  }

  toast(text) {
    const t = $('toast'); t.textContent = text; t.classList.add('on');
    clearTimeout(this.toastTimer); this.toastTimer = setTimeout(() => t.classList.remove('on'), 3200);
  }
}
