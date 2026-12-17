# Orrery (Hermes IV) — run 15 notes

Model: Qwen4-35B-A3B Heretic (NVFP4 weights), **nvfp4 KV cache** (512K ctx Basalt
on one RTX 5060 Ti, :8013), local via Hermes, thinking low. 2026-12-17.

## What was verified (ad-hoc, this session)

Behaviour, in a real browser (headless-driven), against the exact shipped bytes:

- Zero-error boot (`window.__errors` empty), canvas present, frame loop advancing.
- Follow camera flies to and tracks a selected body; deselect frees the camera.
- Pause freezes the sim clock (simMs delta ≈ 0 over 0.6 s) while rendering continues.
- Reverse direction flips the status chip and motion sign.
- Live info card updates: heliocentric distance moved 0.986 → 0.996 AU across
  ~0.8 s at 50 d/s, i.e. the card reads the Kepler solution, not a constant.
- Warp-rate sanity: Earth swept ≈31.7°/s at 30 d/s vs ≈29.6° theoretical
  (360°/365.25 d × 30), within timing jitter — orbital rate is real, not cosmetic.
- Screenshots at three viewport sizes (750×450, 1280×800 wide, Earth close-up):
  HUD legible, labels declutter without piling up at the Sun, no blank canvas.
- Artifact integrity: `node --check` clean; shipped `index.html` byte-identical
  (sha256) to a fresh assembly of the sources; no `</script>` in injected code.

Not verified: interactive feel, mobile/touch, sustained performance at extreme
warp, GPU-side rendering differences across drivers. No committed test suite —
everything above was one-off probes, not reproducible assertions.

## Design decisions / limitations

- Distances radially compressed `6.5·AU^0.62`, body radii art-directed
  (`0.16·(km/6371)^0.45`): ordering and visibility preserved, absolute scale not.
- Static J2000 approximate elements (a, e, i, Ω, ω, L, perihelion); Newton–Raphson
  on Kepler's equation, 10 iterations. No secular rates, no Pluto.
- Orbit lines are sampled from the same transform that places each planet, so a
  planet can never sit off its own line.
- Sidereal spin at true rate, uncapped: strobes/aliases at extreme time warp.
- Sun glow is additive sprites + emissive texture, not bloom post-processing.
- three.js r128 UMD + its OrbitControls vendored inline so the build is a single
  self-contained HTML that opens from a double-click with no CDN or server.
- HUD: body list hidden below 860 px width (transport bar would collide);
  labels use greedy screen-space decluttering.