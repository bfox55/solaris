# Provenance — /orbita/ (run 14)

This run is **Joe Jordan's "Orbita"**, a standalone static build of the Orrery Bench prompt.

- **Source:** https://github.com/joejordan/solar-system
- **Created with:** GPT-6.3 Astra (attribution supplied by the bench operator; the repo's commits are the author's)
- **Author:** Joe Jordan (https://joejordan.net)
- **Build type:** Vite 8 + TypeScript (rolldown); `dist/` deployed to GitHub Pages;
  three.js `0.187.0` bundled into `assets/` chunks (code-split `three-core`) — **no CDN**, self-contained.
- **Three.js revision shipped:** 0.187.0 (bundled by Vite/rolldown).

## Legal basis — important
The source repository **has no LICENSE file**. The bench operator elected to host
this build with full attribution and a link to the author's repo; separate written
author permission was **not** obtained (the permission check timed out at add time,
2026-12-12). There is no open license to fall back on. If the author asks for
removal, it comes out in a single revert.

## Third-party assets preserved (NOT stripped)
This build embeds its own third-party IP. All of it is retained here:

- **Planet, Sun, Moon, ring, cloud and sky maps** — Solar System Scope / INOVE,
  **CC BY 4.0** (credited in the source README). Maps retained unmodified in `assets/`.
- **Fonts** — Inter + Space Grotesk via fontsource, **SIL Open Font License**. The
  built `dist/` omitted the license files, so they were pulled from the source's
  dependencies into `fonts-inter-LICENSE.txt` and `fonts-space-grotesk-LICENSE.txt`.
- **three.js (MIT)** — `three-LICENSE.txt`; **Lucide (ISC)** — `lucide-LICENSE.txt`
  (pulled from dependencies; neither the build nor the source repo ships notices).
- **Orbital model data** — JPL Solar System Dynamics, "Approximate Positions of the
  Planets" tables 2a/2b plus per-century rates (https://ssd.jpl.nasa.gov/planets/approx_pos.html).

## Model fidelity (per author's README + source)
- Elements + rates from JPL tables 2a/2b, applied linearly per Julian century, with
  periodic correction terms for the giant planets; Kepler's equation solved by
  Newton–Raphson (7 iterations, 1e-11 tolerance) at each simulated date.
- Moon on a mean orbit with nodal regression and apsidal precession; Earth uses the
  Earth–Moon barycenter approximation. **No N-body integration.**
- The display enlarges bodies and compresses each orbit independently; there is no
  true-scale toggle. Surface orientations are artistic.
- Star fields and the asteroid belt are procedural; an 8K Milky Way panorama texture
  serves the sky layer. The Milky Way and Universe views are illustrative (synthetic
  clusters, bounded Hubble expansion), not surveys.
- Source ships 6 tests (`npm test` — orbital geometry and time controls). The static
  build does **not** include them.

## Adaptation for the bench
Built with `vite build --base=/solaris/orbita/` so asset URLs resolve under the bench
mount; no other changes to the author's build. Render-verified headless before merge:
WebGL scene mounts, textures + fonts + bundles load, zero JS/console errors; 6/6
source tests pass (`npm test`).