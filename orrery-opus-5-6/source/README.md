# Orrery

A real-time model of the universe in Three.js. Start at the solar system, dive to the surface of any
planet, or pull back through the nearby stars and the Milky Way to 43,000 mapped galaxies, with time
running anywhere from real time to ten million years per second, forwards or backwards.

```sh
npm install
npm run dev      # http://localhost:5173
npm run build    # static site in dist/
npm test         # checks positions against JPL Horizons
```

Needs a browser with WebGL 2.

## Controls

| Input | Action |
| --- | --- |
| Drag / scroll / click | Look around / zoom / visit a body |
| Top ruler | Zoom, from the current body to the local universe |
| Bottom ruler | Speed of time |
| Date | Jump to a date, or to an eclipse, comet or conjunction |
| `Space` `,` `.` `R` `N` | Play or pause, slower, faster, reverse, today |
| `0`–`9` `O` | Sun, planets and Pluto; whole solar system |
| `T` `C` `L` `H` | True scale, constellations, names, hide controls |

## What is real

- **Planets** use JPL's approximate Keplerian elements; the **Moon** uses a truncated ELP-2000/82 series.
  Tests hold planets to 0.25° and the Moon to 0.1° of Horizons for sample dates from 1986 to 2039, and check
  that the 2 August 2027 eclipse shadow lands on Egypt.
- **21 moons** follow ellipses fitted to Horizons for 2000–2050. Most stay within 1°; the worst are
  Phobos, Deimos, Mimas, Miranda and Triton, at a few degrees.
- **Spin and tilt** follow IAU poles and rotation rates. Eclipse and ring shadows use true proportions,
  even in the enlarged view.
- **23,800 asteroids and icy bodies**, **30,613 stars** (with real distances and motions) and
  **43,046 galaxies** come from catalogues.

## What is not

- **Enlarged view** (the default) magnifies planets and shortens distances with power laws. Directions,
  timing and order are right; sizes and gaps are not. *True scale* turns this off.
- Planet orbits are fits for 1800–2050. Beyond a few thousand years they are illustrative.
- Star motions are straight lines, and stop advancing about 500,000 years out.
- The Milky Way seen from outside is a model. Galaxies in the survey do not move.
- Ceres, Haumea, Makemake and Eris use invented surface maps. Titan has no surface map, only haze. Parts
  of the Uranian moons, Triton, Pluto, Charon and Callisto were never imaged well, so those gaps are filled
  with nearby terrain.
- The Sun's surface, comet tails and the Oort cloud are procedural.

## Layout

```
src/sim/      ephemeris, clock, display scaling (no rendering)
src/scene/    camera rig, planets, Sun, orbits, stars, galaxies, post-processing
src/ui/       HUD, rulers, labels, styles
src/data/     body catalogue and fitted moon orbits
scripts/      rebuild every asset from its source
```

To rebuild the assets (about 170 MB of downloads; needs `curl` and `ffmpeg`):

```sh
scripts/fetch-assets.sh /tmp/orrery-raw
node scripts/build-textures.mjs /tmp/orrery-raw
node scripts/build-data.mjs /tmp/orrery-raw
node scripts/build-moons.mjs
```

## Credits

- Planet maps and Saturn's rings: [Solar System Scope](https://www.solarsystemscope.com/textures/), CC BY 4.0, colour-graded
- Moon, Pluto and Charon maps: NASA/JPL, NASA 3D Resources, NASA/JHUAPL/SwRI
- Milky Way panorama: NASA/Goddard Scientific Visualization Studio, Deep Star Maps 2020
- Orbits: NASA/JPL Horizons and Small-Body Database
- Stars: [HYG Database](https://github.com/astronexus/HYG-Database), CC BY-SA 4.0 (`public/data/stars.bin` is a derivative under the same licence)
- Constellation figures: [d3-celestial](https://github.com/ofrohn/d3-celestial), BSD-3-Clause
- Galaxies: 2MASS Redshift Survey, Huchra et al. 2012
