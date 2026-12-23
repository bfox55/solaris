import * as THREE from 'three';
import { BY_ID } from './data/bodies.js';
import { MAX_DISTANCE, Rig, STOPS } from './scene/rig.js';
import { CLUSTERS, World } from './scene/world.js';
import { AU_KM, D2R, J2000_MS, U, UNITS_PER_LY, YEAR_D } from './sim/constants.js';
import { Clock, RATE_STOPS } from './sim/clock.js';
import { SolarSystem } from './sim/system.js';
import { Hud } from './ui/hud.js';
import { Labels } from './ui/labels.js';
import { sig } from './ui/format.js';

const $ = (id) => document.getElementById(id);
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const YEAR = YEAR_D * 86400;

const clock = new Clock();
const system = new SolarSystem();
system.update(clock.days, 0);
const rig = new Rig(system);
const settings = { orbits: true, labels: true, small: true, constellations: false, autoPace: true, trueScale: false };
/** Eased copies of the on/off settings, so layers fade rather than pop. */
const levels = { orbits: 1, small: 1, constellations: 0, scale: 0 };

let world;
try { world = new World($('view'), system); } catch (e) {
  $('loading').querySelector('p').textContent = 'This needs WebGL 2. Turn on hardware acceleration in your browser settings, then reload.';
  $('loading').querySelector('.bar').remove();
  throw e;
}
const calm = matchMedia('(prefers-reduced-motion: reduce)');
rig.calm = calm.matches; calm.addEventListener('change', () => { rig.calm = calm.matches; });
const labels = new Labels($('labels'));

// ── Regions: what the current zoom level is "about" ─────────────────────────
const PACE = { solar: 5 * 86400, stars: 2500 * YEAR, galaxy: 4e6 * YEAR, group: 4e6 * YEAR, cosmos: 4e6 * YEAR };
const DEEP = new Set(['stars', 'galaxy', 'group', 'cosmos']);
let region = 'solar', home = null, journey = null;

function currentRegion() {
  const d = rig.flight ? rig.goalDistance : rig.distance, ly = d / UNITS_PER_LY;
  if (ly > 4e7) return 'cosmos';
  if (ly > 6e5) return 'group';
  if (ly > 3e3) return 'galaxy';
  if (ly > 0.4) return 'stars';
  return rig.focus === 'sun' && d > rig.overview * 0.16 ? 'solar' : rig.focus;
}

function enterRegion(next) {
  const was = region; region = next;
  hud.showFacts(next);
  if (!settings.autoPace) return;
  if (DEEP.has(next) && !DEEP.has(was)) home = { days: clock.days, rate: clock.target };
  const inward = DEEP.has(was) && (!DEEP.has(next) || (next === 'stars' && was !== 'stars'));
  if (inward && home && Math.abs(clock.days - home.days) > 500 * YEAR_D) {
    // Deep time is a side trip: planets and constellations should be where you left them.
    travelTo(home.days, 1.6);
    hud.toast('Back to the date you left');
  }
  if (!journey?.rate) clock.setRate(PACE[next] ?? BY_ID.get(next).pace);
}

/** Runs the clock smoothly to another date. */
function travelTo(days, seconds = 2, rate = null) { journey = { from: clock.days, to: days, t: 0, seconds, rate, playing: clock.playing || !!rate }; }

/** For ringed planets, a viewpoint on the sunlit face of the rings with them well open. */
function ringView(id) {
  const s = system.get(id), pole = s.axes[1], r = Math.hypot(...s.helio), lit = Math.sign(-s.helio.reduce((t, c, k) => t + c * pole[k], 0) / r) || 1;
  let best = null, cost = Infinity;
  for (const aim of [0.75, -0.75, 0.45, -0.45]) for (let pitch = -0.6; pitch <= 0.6; pitch += 0.05) {
    const yaw = rig.sunnyYaw(id, aim), c = Math.cos(pitch);
    const open = lit * (c * Math.sin(yaw) * pole[0] + Math.sin(pitch) * pole[1] + c * Math.cos(yaw) * pole[2]);
    const k = Math.abs(open - 0.36) + Math.abs(pitch) * 0.15;
    if (k < cost) { cost = k; best = { aim, pitch }; }
  }
  return best;
}

const nice = (id) => {
  const b = BY_ID.get(id);
  const fit = Math.max(1, 1.15 / rig.aspect);
  return { focus: id, distance: system.fullRadius(id) * (b.view?.distance ?? (id === 'sun' ? 5.2 : 4.4)) * fit, aim: id === 'sun' ? null : 0.75, pitch: 0.2, ...(b.rings?.texture && ringView(id)) };
};

const actions = {
  visit(id) { world.prepare(id); rig.flyTo(nice(id)); hud.setFocus(id); },
  travel(stop) {
    if (stop === 'body') return actions.visit(rig.focus);
    if (stop === 'solar') { hud.setFocus('sun'); return rig.flyTo({ focus: 'sun', distance: rig.overview, pitch: 0.5 }); }
    const yaw = stop === 'group' ? rig.broadsideYaw() : stop === 'galaxy' ? 2.3 : rig.goalYaw + 0.3;
    rig.flyTo({ distance: STOPS[stop] * Math.max(1, 1.3 / rig.aspect), pitch: { stars: 0.25, galaxy: 0.72, group: 0.32, cosmos: 0.3 }[stop], yaw });
  },
  zoomTo(t) { rig.flight = null; rig.goalDistance = Math.min(MAX_DISTANCE, rig.toDistance(t)); },
  togglePlay() { clock.playing = !clock.playing; hud.sync(); },
  reverse() { clock.direction *= -1; clock.playing = true; hud.sync(); },
  setRate(r) { clock.setRate(r); if (!clock.playing) { clock.playing = true; hud.sync(); } },
  stepRate(d) {
    const i = RATE_STOPS.findIndex((s) => s.rate >= clock.target * 0.999), on = Math.abs(RATE_STOPS[Math.max(0, i)].rate / clock.target - 1) < 0.01;
    const next = d > 0 ? (on ? i + 1 : i) : i - 1;
    actions.setRate(RATE_STOPS[Math.min(RATE_STOPS.length - 1, Math.max(0, next))].rate);
  },
  /** At years per second a chosen date would be gone in a blink, so ease off on arrival. */
  settle() { if (!DEEP.has(region)) clock.setRate(Math.min(clock.target, PACE[region] ?? BY_ID.get(region).pace)); },
  today() { travelTo(Clock.today(), 1.4); actions.settle(); if (region === 'solar' || !DEEP.has(region)) clock.direction = 1; hud.sync(); },
  goToDate(ms) { if (DEEP.has(region)) actions.travel('solar'); home = null; travelTo((ms - J2000_MS) / 86400000, 2); actions.settle(); },
  moment(m) {
    home = null; world.prepare(m.focus);
    const days = (m.date - J2000_MS) / 86400000, v = m.view;
    const r = system.fullRadius(m.focus);
    const shot = { focus: m.focus, distance: v.units ?? (v.overview ? rig.overview * v.overview : r * v.distance), ...(v.yaw === undefined ? { aim: v.bias } : { yaw: v.yaw }), pitch: v.pitch };
    clock.direction = 1; clock.playing = true;
    travelTo(days, 2.6, m.rate); rig.flyTo({ ...shot, duration: 3.2 }); hud.setFocus(m.focus); hud.sync();
    hud.toast(`${m.title}, ${m.when}`);
  },
  setTrueScale(on) {
    if (settings.trueScale === on) return;
    settings.trueScale = on; hud.sync();
    hud.toast(on ? 'True scale: real sizes, real distances' : 'Enlarged: planets magnified, distances shortened');
  },
  set(key, value) { settings[key] = value; hud.sync(); },
  toggleHud() { document.body.classList.toggle('bare'); hud.closeAll(); },
  fullscreen() { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.(); hud.closeAll(); },
};
const hud = new Hud({ system, clock, rig, settings, actions });

// ── Pointer and keyboard ────────────────────────────────────────────────────
const stage = $('stage'), touches = new Map();
let moved = 0, hover = null, pinch = 0;

function pick(x, y) {
  const label = labels.hit(x, y); if (label) return label;
  let best = null, score = Infinity;
  for (const a of world.solar.anchors) {
    if (!a.visible || (a.id === 'sun' && rig.distance > 3e8)) continue;
    const d = Math.hypot(a.x - x, a.y - y), reach = Math.max(14, a.globe);
    // Prefer whatever is in front when discs overlap.
    if (d < reach && (d / reach) * 0.5 + a.depth / rig.distance < score) { score = (d / reach) * 0.5 + a.depth / rig.distance; best = a.id; }
  }
  return best;
}
stage.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse' && e.button > 1) return;
  stage.setPointerCapture(e.pointerId); touches.set(e.pointerId, [e.clientX, e.clientY]);
  if (touches.size === 1) moved = 0; else { moved = 99; pinch = 0; }
  document.activeElement?.blur?.();
});
stage.addEventListener('pointermove', (e) => {
  const last = touches.get(e.pointerId);
  if (!last) { hover = pick(e.clientX, e.clientY); stage.classList.toggle('over', !!hover); return; }
  const dx = e.clientX - last[0], dy = e.clientY - last[1];
  touches.set(e.pointerId, [e.clientX, e.clientY]);
  if (touches.size === 2) {
    const [a, b] = [...touches.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (pinch) rig.zoom((pinch - d) / 14);
    pinch = d; return;
  }
  moved += Math.abs(dx) + Math.abs(dy);
  if (moved > 5) { stage.classList.add('dragging'); rig.rotate((dx / innerHeight) * 3.4, (dy / innerHeight) * 3.4); }
});
const release = (e) => {
  if (!touches.delete(e.pointerId)) return;
  stage.classList.remove('dragging'); pinch = 0;
  if (e.type === 'pointerup' && moved <= 5) { const id = pick(e.clientX, e.clientY); if (id) actions.visit(id); }
};
stage.addEventListener('pointerup', release); stage.addEventListener('pointercancel', release);
stage.addEventListener('wheel', (e) => { e.preventDefault(); const px = e.deltaMode ? e.deltaY * 32 : e.deltaY; rig.zoom(Math.max(-3, Math.min(3, px / 100))); }, { passive: false });

addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('input')) return;
  const k = e.key.toLowerCase();
  if (k === 'escape') { if (!hud.closeAll() && document.body.classList.contains('bare')) actions.toggleHud(); return; }
  if (k === ' ' && e.target.closest?.('button')) return; // let Space press the focused button
  const planets = ['sun', 'mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto'];
  const map = {
    ' ': actions.togglePlay, ',': () => actions.stepRate(-1), '.': () => actions.stepRate(1), r: actions.reverse, n: actions.today, o: () => actions.travel('solar'),
    t: () => actions.setTrueScale(!settings.trueScale), h: actions.toggleHud, l: () => actions.set('labels', !settings.labels), c: () => actions.set('constellations', !settings.constellations),
    '=': () => rig.zoom(-2), '+': () => rig.zoom(-2), '-': () => rig.zoom(2),
    arrowleft: () => rig.rotate(0.12, 0), arrowright: () => rig.rotate(-0.12, 0), arrowup: () => rig.rotate(0, 0.1), arrowdown: () => rig.rotate(0, -0.1),
  };
  const go = map[k] ?? (/^\d$/.test(k) ? () => actions.visit(planets[k]) : null);
  if (go) { e.preventDefault(); go(); }
});
let awake; addEventListener('pointermove', () => { document.body.classList.add('awake'); clearTimeout(awake); awake = setTimeout(() => document.body.classList.remove('awake'), 1800); });

// ── Labels ──────────────────────────────────────────────────────────────────
const spot = { x: 0, y: 0 }, v = new THREE.Vector3();
const RANK = { star: 100, planet: 80, dwarf: 40, comet: 38, moon: 50 };

function buildLabels() {
  const items = [], ly = rig.distance / UNITS_PER_LY;
  if (!settings.labels) return items;
  for (const a of world.solar.anchors) {
    if (!a.visible) continue;
    const b = a.body, focus = a.id === rig.focus && !DEEP.has(region);
    if (a.id === 'sun' && ly > 3000) continue;
    if (focus && a.globe > 60) continue; // no need to name what fills the view
    if (!b.parent && a.id !== 'sun' && a.orbitPx < 24 && !focus) continue;
    if (b.parent && a.orbitPx < 64 && !focus) continue;
    items.push({ key: a.id, id: a.id, text: b.name, kind: b.kind, x: a.x, y: a.y, offset: Math.min(a.radius, 400) + (a.id === 'sun' && a.radius < 8 ? 12 : 7), priority: RANK[b.kind] + Math.log10(b.radius) + (focus ? 100 : 0), focus, hot: hover === a.id });
  }
  const eye = v.set(rig.origin[0] + rig.offset.x, rig.origin[1] + rig.offset.y, rig.origin[2] + rig.offset.z).divideScalar(UNITS_PER_LY).clone();
  const blocker = world.solar.anchorById.get(rig.focus);
  const place = (p, unit, item) => {
    if (!world.project(p.clone().multiplyScalar(unit).sub(eye), spot) || spot.x < -60 || spot.x > innerWidth + 10 || spot.y < 0 || spot.y > innerHeight) return;
    if (blocker.visible && Math.hypot(spot.x - blocker.x, spot.y - blocker.y) < blocker.globe + 8) return;
    items.push({ ...item, x: spot.x, y: spot.y });
  };
  if (ly > 0.25 && ly < 900) {
    for (const s of world.sky.named) {
      const near = s.ly < ly * 2.2;
      if (!near && s.mag > 1.2) continue;
      place(world.stars.positionOf(s.i, clock.days, new THREE.Vector3()), 1, { key: `s${s.i}`, text: s.name, sub: `${sig(s.ly, s.ly < 100 ? 2 : 3)} ly`, kind: 'star', offset: 8, priority: 30 - s.mag * 1.5 - s.ly / 60 });
    }
  }
  if (levels.constellations > 0.4 && ly < 60) for (const c of world.sky.constellations) place(new THREE.Vector3(...c.dir), 1e5, { key: `c${c.name}`, text: c.name, kind: 'figure', centre: true, offset: 0, priority: 12 - c.rank });
  if (ly > 3000 && ly < 4e5) {
    place(new THREE.Vector3(), 1, { key: 'us', text: 'You are here', kind: 'region', offset: 8, priority: 90, focus: true });
    if (ly < 2.4e5) place(new THREE.Vector3().addScaledVector(rig.centre, 1), 1, { key: 'core', text: 'Galactic centre', kind: 'region', offset: 46, priority: 60 });
  }
  if (ly > 9e4 && ly < 6e7) {
    if (ly > 4e5) place(new THREE.Vector3().copy(rig.centre), 1, { key: 'mw', text: 'Milky Way', kind: 'region', offset: 12, priority: 90 });
    for (const g of world.neighbours) if (g.info.ly < ly * 3 && g.info.ly > ly * 0.06) place(g.centre, 1000, { key: g.info.id, text: g.info.name, sub: `${sig(g.info.ly / 1e6, 2)} million ly`, kind: 'region', offset: 14, priority: 60 + g.info.scale });
  }
  if (ly > 5e7) {
    place(new THREE.Vector3(), 1, { key: 'mw', text: 'Milky Way', kind: 'region', offset: 10, priority: 90 });
    for (const c of CLUSTERS) place(c.position, 1e6, { key: c.name, text: c.name, sub: `${c.mly} million ly`, kind: 'region', offset: 10, priority: 50 - c.mly / 100 });
  }
  return items;
}

// ── Scale readout ───────────────────────────────────────────────────────────
/** Real distance, in km, represented by `d` scene units around the focus. Exact at true scale. */
function realDistance(d) {
  const s = levels.scale, helio = (x) => Math.pow(x / U, 1 / (0.56 + 0.44 * s)), EDGE = 2600, OUT = 1e6;
  if (d > OUT) return (d / U) * AU_KM;
  if (d > EDGE) { const a = Math.log(helio(EDGE)), b = Math.log(OUT / U), t = Math.log(d / EDGE) / Math.log(OUT / EDGE); return Math.exp(a + (b - a) * t) * AU_KM; }
  const f = rig.state, near = (d / f.radius) * f.body.radius, w = smooth(Math.log(6), Math.log(f.body.id === 'sun' ? 16 : 90), Math.log(d / f.radius));
  return Math.exp(Math.log(near) * (1 - w) + Math.log(helio(d) * AU_KM) * w);
}

// ── Main loop ───────────────────────────────────────────────────────────────
function resize() { rig.aspect = innerWidth / innerHeight; world.resize(innerWidth, innerHeight); }
addEventListener('resize', resize);

/** Offset that centres the subject in the space the panels leave open. */
function framing(dt) {
  const bare = document.body.classList.contains('bare');
  let x = 0, y = 0;
  if (!bare) {
    if (innerWidth > 860) { x = ($('facts').offsetWidth - $('bodies').offsetWidth) / 2; y = ($('time').offsetHeight - $('space').offsetHeight) / 2; }
    else y = (innerHeight - $('bodies').getBoundingClientRect().top - $('facts').getBoundingClientRect().bottom) / 2;
  }
  const k = 1 - Math.exp(-dt * 6);
  world.shift.x += (x - world.shift.x) * k; world.shift.y += (y - world.shift.y) * k;
}

function setScale(dt) {
  const goal = settings.trueScale ? 1 : 0;
  if (levels.scale === goal) return;
  const before = rig.overview, r0 = rig.state.radius, was = levels.scale;
  levels.scale = goal > was ? Math.min(goal, was + dt / 1.7) : Math.max(goal, was - dt / 1.7);
  const e = smooth(0, 1, levels.scale), e0 = system.scale;
  system.update(clock.days, e);
  if (rig.distance > 5e4) return;
  // Keep the same framing: relative to the body when close, to the whole system when far.
  const far = smooth(8, 120, rig.distance / r0), ratio = Math.exp(Math.log(rig.state.radius / r0) * (1 - far) + Math.log(rig.overview / before) * far);
  if (rig.focus !== 'sun' || far > 0.5 || e !== e0) {
    rig.distance *= ratio;
    if (rig.goalDistance < 5e4) rig.goalDistance *= ratio;
    if (rig.flight) rig.flight.from.distance *= ratio;
  }
}

/** In close-up, other planets shrink toward their real apparent size instead of looming behind. */
function shrinkOthers(dt) {
  const family = (id) => BY_ID.get(id).parent ?? id, mine = family(rig.focus), f = rig.flight;
  const close = rig.focus === 'sun' ? 1 : 0.2 + 0.8 * smooth(12, 110, (f ? rig.goalDistance : rig.distance) / system.fullRadius(rig.focus));
  const leaving = f && f.t < 0.4 ? family(f.from.focus) : null, k = 1 - Math.exp(-dt * 3.5);
  for (const s of system.states) {
    const fam = family(s.body.id);
    if (fam === 'sun' || fam === leaving) continue;
    s.shrink += ((fam === mine ? 1 : close) - s.shrink) * k;
  }
}

let measure = 0;
function keepClear() {
  if (measure++ % 20) return;
  labels.keepOut = document.body.classList.contains('bare') ? [] : ['bodies', 'space', 'tools', 'facts', 'time'].map((id) => $(id).getBoundingClientRect());
}

let lastTime = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const raw = Math.min(0.25, (now - lastTime) / 1000 || 0.016), dt = Math.min(0.05, raw); lastTime = now;
  const wall = now / 1000, k = 1 - Math.exp(-dt * 7);
  for (const key of ['orbits', 'small', 'constellations']) levels[key] += ((settings[key] ? 1 : 0) - levels[key]) * k;

  if (journey) {
    clock.glide(dt);
    const j = journey; j.t = Math.min(1, j.t + dt / j.seconds);
    const p = j.t * j.t * j.t * (j.t * (6 * j.t - 15) + 10), at = j.from + (j.to - j.from) * p;
    clock.step = at - clock.days; clock.days = at;
    if (j.t >= 1) { clock.step = 0; if (j.rate) clock.setRate(j.rate, { immediate: true }); journey = null; }
  } else clock.advance(dt);

  setScale(dt);
  shrinkOthers(dt);
  system.update(clock.days, smooth(0, 1, levels.scale));
  rig.update(dt);
  const next = currentRegion(); if (next !== region) enterRegion(next);
  framing(dt);
  world.update({ rig, clock, settings: levels, wall });
  keepClear();
  labels.update(buildLabels());
  const half = Math.tan(20 * D2R) * rig.aspect * rig.distance;
  hud.update(2 * realDistance(half));
  world.render(dt, wall);
  world.adapt(raw);
}

resize();
world.load((p) => { $('loading').querySelector('i').style.scale = `${p} 1`; }).then(() => {
  $('hud').hidden = false; $('show-hud').hidden = false;
  hud.setFocus('sun'); hud.showFacts('solar'); hud.sync();
  rig.flyTo({ focus: 'sun', distance: rig.overview * 9, yaw: -0.5, pitch: 1.15, instant: true });
  rig.flyTo({ focus: 'sun', distance: rig.overview, yaw: 0.55, pitch: 0.5, duration: 4 });
  requestAnimationFrame((t) => { lastTime = t; frame(t); $('loading').classList.add('done'); });
}).catch((e) => {
  console.error(e);
  $('loading').querySelector('p').textContent = 'Some files did not load. Check your connection, then reload.';
});

// Handle for debugging and the screenshot script.
window.orrery = { clock, rig, system, world, settings, actions, hud };
