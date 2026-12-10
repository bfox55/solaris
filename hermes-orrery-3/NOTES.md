# ORRERY — Verification Notes

Solar-system simulation (Three.js via CDN import map, no build step).
Served at `http://192.168.1.100:8077/` (`python3 -m http.server 8077`, persist).

## What was PROVEN by execution (this session, 2026-12-09)

- **Syntax:** `node --check` on the module passed after every edit round.
- **Render loop:** headless-browser probe — `window.__sim.frames` advanced
  20 → 30 over 2 s; `window.__errors` empty on load and after interaction.
- **Motion is real:** `__sim.pos('earth')` sampled 1.5 s apart returned
  different coordinates (`[-23.1, 0, 56.41]` → `[-27.06, 0, 54.64]`), i.e. the
  Kepler solver is advancing the body, not just spinning a static mesh.
- **Scene draws:** headless screenshots (overview + Saturn close-up) inspected
  via vision — sun glow, orbit ellipses, labels, asteroid belt with Kirkwood
  gaps, Milky Way band, banded gas-giant textures, and Saturn's ring structure
  (C / B / Cassini / A) all present. HUD panels, slider, presets, body chips,
  and info card render correctly.
- **HTTP:** index/main/style all served 200 before handing over the link.

## Bugs found & fixed during verification

1. **TDZ crash:** sun-label block pushed to `labels` before its `const`
   declaration → moved registry declarations above first use.
2. **Black planets:** PointLight decay 1.6 crushed illumination at scene scale
   (inverse-square over hundreds of units) → decay 0.35, intensity 3.2.
3. **Milky Way streaks:** 1 px "sprinkle" texels on a 5 200-unit cylinder
   stretched into diagonal scratches → band stars moved to the Points
   starfield; cylinder keeps only a soft gradient + a few nebula blobs.
4. **Ring moiré:** high-frequency alpha banding aliased into fake wide gaps →
   piecewise alpha (C/B/Cassini/A/Encke) with color-only ringlet modulation.
5. **Belt too hot:** dimmed + thinned + carved real Kirkwood gaps (2.50/2.82/
   2.95 AU).

## What was NOT tested (honest limits)

- **Interactive feel / mobile touch:** headless only. Drag-zoom, pinch, and
  touch targets untested on a real phone.
- **Performance:** unmeasured on-device; pixelRatio capped at 2 and belt/
  star counts kept modest, but a low-end phone may chug.
- **Fun/aesthetics at every angle:** screenshots prove it renders, not that
  every camera position looks good.
- **Texture realism:** procedural canvas textures, not NASA maps (kept the
  build dependency-free and offline-capable apart from the Three.js CDN).

## Deliberate design decisions

- **Distances compressed** (`62 · a^0.72`) so all nine bodies fit one screen;
  periods, eccentricities, inclinations, nodes are true J2000 elements, so
  Kepler's 2nd law and orbit shapes are physically correct even though the
  radial scale is not linear. Stated in the HUD footer.
- **Planet radii art-directed** (not to scale vs distances) — true scale would
  make everything sub-pixel except the sun.
- **Bloom** (UnrealBloomPass, threshold 0.82) for sun/stars only; planets stay
  below threshold so they don't glow.
- **Debug hook** `window.__sim` (frames, simDays, setSpeed, select, pos,
  bodies, three handles) exists for headless verification; safe to delete.