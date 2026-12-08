# ORRERY — verification notes

## What was built
Single-page Three.js (r160, vendored locally under `vendor/`) solar-system orrery:
- Keplerian positions from JPL J2000 approximate elements (8 planets + Pluto), Newton-solved
  Kepler equation each frame — true ellipse shapes, inclinations, real periods.
- Distances linear (30 units = 1 AU); body radii exaggerated (stated in the HUD).
- Procedural canvas textures (banded gas giants + Jovian spot, Earth continents/clouds/ice,
  rocky mottling, sun granulation), Saturn + faint Uranus rings (radially remapped UVs),
  Earth's Moon (tidally locked), 2,400-point asteroid belt with per-object Keplerian rates
  and Kirkwood-gap thinning, starfield + Milky Way band + nebula sprites, UnrealBloom.
- Time: log slider (real-time → ~8 yr/s), presets, pause, reverse, "now", sim clock with
  ahead/behind offset. Click-to-select + follow cam, live distance/vis-viva velocity in the
  info card. Glassmorphism HUD, label decluttering, keyboard shortcuts, mobile breakpoints.

## Verified by execution (headless Chrome via browser harness, 2026-12-08)
- `node --check app.js` → clean.
- Renders with zero console errors (`window.__ORRERY.errors == []` across all sessions).
- Screenshots inspected: default oblique view, Saturn fly-to + info card, Earth fly-to,
  top-down view, 390×844 mobile viewport. Belt/label/glow issues found in v1 were fixed and
  re-screenshotted.
- Control smoke tests through debug hooks: pause/resume, preset chips (1 yr/s → dps 365.25),
  reverse (dir −1), orbit toggle, select/deselect, follow state. All matched expected state.
- Physics sanity: card velocities match known values — Earth 29.77 km/s at 1.016 AU,
  Saturn 9.77 km/s at 9.413 AU (vis-viva, GM☉ = 1.327e11 km³/s²).
- Sim clock advances and formats correctly (date/UT/offset line); offset-branch threshold bug
  found in testing and fixed.

## Not verified (honest gaps)
- **Interactive feel / real-tab fps.** The harness tab reports `visibilityState: hidden`, so
  rAF is throttled (~20 fps under forced compositor frames). On a visible tab it should run at
  display rate, but sustained 60 fps on real GPU hardware was not measured here.
- Touch gestures and real mobile performance (layout only, via emulated viewport).
- OrbitControls drag/zoom feel (headless can't drag meaningfully).
- Long-session stability (hours of runtime).

## Design decisions / known limits
- Spin is capped at ~2.2 rad/s so high time-warp doesn't strobe; below that it's exact.
- Label declutter hides colliding labels (selected > Sun > largest first) — inner planets can
  lose labels at wide zoom; that's deliberate.
- Point light uses decay 0 so outer planets stay visible (orrery, not flashlight realism).
- `window.__ORRERY` debug hooks (select/speed/state/bodyPos) left in for future testing.

## Run
`cd /home/brett/orrery && python3 -m http.server 8092` → http://192.168.1.100:8092/