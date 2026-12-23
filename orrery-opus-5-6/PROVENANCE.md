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
  87 tool calls. No human or other session edited the result.
- **Packaging for this repo:** `vite build` of the finished source, unmodified. This file, the licence
  texts and the `source/` copy were added.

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

- 29 of 29 tests pass (`npm test`). They compare positions with JPL Horizons: planets within 0.25°, the
  Moon within 0.1°, Ceres within 4°, and the 2 August 2027 eclipse shadow landing on Egypt.
- Loaded from a subpath in Chrome with the Vulkan backend at 1440×900 and 390×844: no page errors, failed
  requests or outside requests. About 60 fps on an RTX 5060 Ti. Play, pause, reverse, true scale and every
  zoom stop work. With the OpenGL backend the picture is badly washed out; see below.
- Tested only on Linux with an NVIDIA card. Windows, macOS and real phones have not been tested.

## Known flaws, left as built

- **White-out on some graphics backends.** With Chrome's OpenGL backend (Linux, NVIDIA) the opening view and
  several others are flooded with white, in 6 of 6 loads. Vulkan was fine in 6 of 6. Cause: the orbit-line shader in
  `src/scene/orbits.js` computes `pow(1.0 - vAge, 2.4)`. Anti-aliasing can push `vAge` just above 1, which
  gives NaN in a few pixels, and on that backend the bloom pass turns them into huge brightness. Guarding it as
  `pow(max(0.0, 1.0 - vAge), 2.4)` cured every view tested. Found after publishing, and not applied here.
- **Ruler markers drift under the mouse.** On hover or drag, CSS `scale: 1.35` also multiplies the marker's
  `translateX`, so it is drawn 35% too far right and can leave the panel. The value being set is correct,
  and the marker returns once the pointer moves away.
- **Startup hiccup on some graphics backends.** With Chrome's Vulkan backend the WebGL context is lost
  once during loading and restored about a second later. It did not happen with the OpenGL backend.
- **Galaxy-cluster names** are hard to read against the galaxy map.
- Surface maps for Ceres, Haumea, Makemake and Eris are invented, and unmapped parts of some moons are
  filled with nearby terrain. The outside view of the Milky Way is a model.
