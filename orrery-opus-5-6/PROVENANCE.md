# PROVENANCE — orrery-opus-5-6 (Run 16, "Orrery (Opus 5.6)")

## Source

- **App:** original build generated for this bench. It calls itself "Orrery"; the bench adds
  "(Opus 5.6)" because several runs share that name.
- **Model:** **Claude Opus 5.6** (`claude-opus-5-6`) in Claude Code, reasoning effort **xhigh** ("extra").
- **Date:** 2026-12-23.
- **Brief:** the fixed Orrery Bench prompt, *"Make a beautiful simulation of the universe and solar
  system. should be sped up with adjustable time, realistic motion, orbits, stars. use threejs. Make
  the HUD well styled and conform to modern design principles"*, sent once with no follow-up.
- **Session conditions:** a separate, fresh session in an empty folder, with user instructions, memory
  and MCP servers switched off. A probe before the run and a check of the full log afterwards found no
  mention of this bench or its earlier runs, and no reads of them. The session had internet access and
  used it to download public textures and catalogues.
- **Self-iteration:** the model tested and revised its own work in that one session: about 52 minutes,
  87 tool calls.
- **Patched after the run:** two bugs were fixed later the same day by a separate session; see the next section.
  Everything else is as the model left it.
- **Packaging for this repo:** `vite build` of the source. This file, the licence texts and the `source/`
  copy were added.

## Patches after the run

The untouched one-shot result is kept in the history:
[`58d4a97`](https://github.com/bfox55/solaris/tree/58d4a97/orrery-opus-5-6).

1. **White-out.** With Chrome's OpenGL backend (Linux, NVIDIA) the opening view and several others were flooded with
   white, in 6 of 6 loads; Vulkan was fine. `pow(1.0 - vAge, 2.4)` in the orbit-line shader gave NaN where
   anti-aliasing pushed `vAge` just above 1, and the bloom pass turned those few pixels into huge brightness.
   The base is now guarded with `max(0.0, …)` in `src/scene/orbits.js`, and in the comet tail
   (`src/scene/comet.js`), which had the same fault.
2. **Ruler markers.** On hover or drag, CSS `scale: 1.35` also multiplied the marker's `translateX`, so it was
   drawn 35% too far right. `src/ui/ruler.js` now positions it with the `translate` property.

`test/rendering.test.js` was added to cover both.

## Layout

- `index.html`, `assets/`, `data/`, `textures/`: the production build. No CDN and no outside requests.
- `source/`: the source, tests and asset scripts. Its `public/` folder is left out because it is the same
  as `data/` and `textures/` here; copy those two into `source/public/` to run or rebuild it.

## Third-party material

| Asset | Origin | Licence |
|---|---|---|
| Planet, cloud, ring and "fictional" dwarf-planet maps | Solar System Scope / INOVE, colour-graded and resized | CC BY 4.0 |
| Moon maps (outer planets, Mars), Pluto, Charon | NASA 3D Resources; NASA/JHUAPL/SwRI | NASA media, credited |
| Milky Way panorama | NASA/Goddard Scientific Visualization Studio, Deep Star Maps 2020 | NASA media, credited |
| `data/stars.bin` (30,613 stars) | HYG Database v4.1, converted | CC BY-SA 4.0; this file is under the same licence |
| `data/constellations.bin` | d3-celestial, Olaf Frohn | BSD-3-Clause (`d3-celestial-LICENSE.txt`) |
| `data/galaxies.bin` (43,046 galaxies) | 2MASS Redshift Survey, Huchra et al. 2012, via VizieR | cited |
| `data/small-bodies.bin` (23,800 objects), orbits | NASA/JPL Small-Body Database and Horizons | US Government work |
| three.js 0.188.0 | bundled | MIT (`three-LICENSE.txt`) |
| Instrument Sans | bundled | SIL OFL 1.1 (`instrument-sans-LICENSE.txt`) |

## Checked before publishing

- 31 of 31 tests pass (`npm test`): 29 from the run and 2 added with the patches. The originals compare positions with JPL Horizons: planets within 0.25°, the
  Moon within 0.1°, Ceres within 4°, and the 2 August 2027 eclipse shadow landing on Egypt.
- Loaded from a subpath in Chrome with the OpenGL and Vulkan backends at 1280×900, and with OpenGL at 390×844: no page
  errors or failed requests, and no NaN pixels in 16 views covering every zoom stop, six bodies, true
  scale and Halley's Comet near the Sun. About 60 fps on an RTX 5060 Ti before the patches.
- Tested only on Linux with an NVIDIA card. Windows, macOS and real phones have not been tested.

## Known flaws, left as built

- **Startup hiccup on some graphics backends.** With Chrome's Vulkan backend the WebGL context is lost
  once during loading and restored about a second later. It did not happen with the OpenGL backend.
- **Galaxy-cluster names** are hard to read against the galaxy map.
- Surface maps for Ceres, Haumea, Makemake and Eris are invented, and unmapped parts of some moons are
  filled with nearby terrain. The outside view of the Milky Way is a model.
