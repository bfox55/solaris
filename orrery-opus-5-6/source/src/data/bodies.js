// Catalogue of every body you can visit.
//
// elements  planets: JPL approximate elements as [value at J2000, change per century];
//           others: fixed two-body elements (see src/sim/ephemeris.js)
// spin      IAU [pole RA, pole Dec, prime meridian at J2000, degrees per day], or 'locked'
// pace      seconds per second that make this body's motion pleasant to watch up close
import moonOrbits from './moon-orbits.json' with { type: 'json' };

const HOUR = 3600, DAY = 86400;
const J2000 = 2451545;
const el = (a, e, i, L, peri, node) => ({ a, e, i, L, peri, node });
/** Elements quoted at an epoch other than J2000. */
const at = (epoch, a, e, i, node, peri, M, n) => ({ a, e, i, node, peri, M0: (M - n * (epoch - J2000)) % 360, n });

const PLANETS = [
  {
    id: 'sun', name: 'Sun', kind: 'star', type: 'Yellow dwarf star', radius: 695700, color: '#ffc774', pace: 12 * HOUR,
    spin: [286.13, 63.87, 84.176, 14.1844],
    about: 'Holds 99.8% of the mass in the solar system. Light leaving its surface now reaches Earth in just over eight minutes.',
    facts: { Diameter: '1,391,400 km', Surface: '5,500 °C', Core: '15 million °C', Rotation: '25 days at the equator', Age: '4.6 billion years' },
  },
  {
    id: 'mercury', name: 'Mercury', kind: 'planet', type: 'Rocky planet', radius: 2439.7, color: '#c3b5a6', pace: 1.5 * DAY, bump: 1.1,
    elements: el([0.38709927, 0.00000037], [0.20563593, 0.00001906], [7.00497902, -0.00594749], [252.2503235, 149472.67411175], [77.45779628, 0.16047689], [48.33076593, -0.12534081]),
    spin: [281.0103, 61.4155, 329.5988, 6.1385108],
    about: 'The smallest planet and the fastest. It turns three times for every two trips around the Sun, so one sunrise to the next takes 176 Earth days.',
    facts: { Diameter: '4,879 km', Gravity: '3.7 m/s²', Rotation: '58.6 days', Year: '88 days', Temperature: '−180 to 430 °C', Moons: '0' },
  },
  {
    id: 'venus', name: 'Venus', kind: 'planet', type: 'Rocky planet', radius: 6051.8, color: '#e9cd97', pace: 3 * DAY, bump: 0, soft: 0.22,
    elements: el([0.72333566, 0.0000039], [0.00677672, -0.00004107], [3.39467605, -0.0007889], [181.9790995, 58517.81538729], [131.60246718, 0.00268329], [76.67984255, -0.27769418]),
    spin: [272.76, 67.16, 160.2, -1.4813688],
    air: { tint: [1.0, 0.82, 0.5], beta: 5, height: 0.016, mie: 0.6, glow: 1.0 },
    about: 'Hidden under sulphuric-acid cloud and hotter than Mercury. It spins backwards, and slowly enough that its day outlasts its year.',
    facts: { Diameter: '12,104 km', Gravity: '8.9 m/s²', Rotation: '243 days, backwards', Year: '225 days', Temperature: '465 °C', Moons: '0' },
  },
  {
    id: 'earth', name: 'Earth', kind: 'planet', type: 'Rocky planet', radius: 6371, color: '#7db8ff', pace: 2 * HOUR, bump: 0.35, soft: 0.06, flatten: 0.00335,
    elements: el([1.00000261, 0.00000562], [0.01671123, -0.00004392], [-0.00001531, -0.01294668], [100.46457166, 35999.37244981], [102.93768193, 0.32327364], [0, 0]),
    spin: [0, 90, 190.147, 360.9856235],
    air: { tint: [0.18, 0.42, 1.0], beta: 9, height: 0.0105, mie: 0.18, glow: 0.8 },
    about: 'The only place known to harbour life. Oceans cover 71% of the surface, and a large moon keeps its tilt, and so its seasons, steady.',
    facts: { Diameter: '12,742 km', Gravity: '9.8 m/s²', Rotation: '23 h 56 min', Year: '365.26 days', Temperature: '15 °C average', Moons: '1' },
  },
  {
    id: 'mars', name: 'Mars', kind: 'planet', type: 'Rocky planet', radius: 3389.5, color: '#ee8f66', pace: 2 * HOUR, bump: 0.9, soft: 0.04, flatten: 0.0059,
    elements: el([1.52371034, 0.00001847], [0.0933941, 0.00007882], [1.84969142, -0.00813131], [-4.55343205, 19140.30268499], [-23.94362959, 0.44441088], [49.55953891, -0.29257343]),
    spin: [317.68143, 52.8865, 176.63, 350.89198226],
    air: { tint: [0.95, 0.62, 0.42], beta: 2.2, height: 0.012, mie: 0.8, glow: 0.7 },
    about: 'A cold desert with the tallest volcano and one of the deepest canyons known. Dried river deltas show water once ran here.',
    facts: { Diameter: '6,779 km', Gravity: '3.7 m/s²', Rotation: '24 h 37 min', Year: '687 days', Temperature: '−63 °C average', Moons: '2' },
  },
  {
    id: 'jupiter', name: 'Jupiter', kind: 'planet', type: 'Gas giant', radius: 69911, color: '#e6bd95', pace: HOUR, soft: 0.1, flatten: 0.0649, gas: true,
    elements: el([5.202887, -0.00011607], [0.04838624, -0.00013253], [1.30439695, -0.00183714], [34.39644051, 3034.74612775], [14.72847983, 0.21252668], [100.47390909, 0.20469106]),
    spin: [268.056595, 64.495303, 284.95, 870.536],
    air: { tint: [0.95, 0.78, 0.6], beta: 2.6, height: 0.008, mie: 0.5, glow: 0.6 },
    about: 'More than twice as massive as every other planet combined. The Great Red Spot is a storm wider than Earth that has blown for centuries.',
    facts: { Diameter: '139,820 km', Gravity: '24.8 m/s²', Rotation: '9 h 56 min', Year: '11.9 years', Temperature: '−110 °C at cloud tops', Moons: '97' },
  },
  {
    id: 'saturn', name: 'Saturn', kind: 'planet', type: 'Gas giant', radius: 58232, color: '#ecd6a6', pace: HOUR, soft: 0.1, flatten: 0.098, gas: true, view: { distance: 6.4 },
    elements: el([9.53667594, -0.0012506], [0.05386179, -0.00050991], [2.48599187, 0.00193609], [49.95424423, 1222.49362201], [92.59887831, -0.41897216], [113.66242448, -0.28867794]),
    spin: [40.589, 83.537, 38.9, 810.7939024],
    air: { tint: [1.0, 0.86, 0.6], beta: 2.4, height: 0.009, mie: 0.5, glow: 0.55 },
    rings: { inner: 74500 / 60268, outer: 140220 / 60268, texture: 'saturn-rings.png' },
    about: 'Its rings span 280,000 km yet are mostly tens of metres thick: countless pieces of ice, from dust grains to house-sized blocks.',
    facts: { Diameter: '116,460 km', Gravity: '10.4 m/s²', Rotation: '10 h 33 min', Year: '29.4 years', Temperature: '−140 °C at cloud tops', Moons: '274' },
  },
  {
    id: 'uranus', name: 'Uranus', kind: 'planet', type: 'Ice giant', radius: 25362, color: '#a9e3e6', pace: HOUR, soft: 0.12, flatten: 0.0229, gas: true,
    elements: el([19.18916464, -0.00196176], [0.04725744, -0.00004397], [0.77263783, -0.00242939], [313.23810451, 428.48202785], [170.9542763, 0.40805281], [74.01692503, 0.04240589]),
    spin: [257.311, -15.175, 203.81, -501.1600928],
    air: { tint: [0.6, 0.92, 1.0], beta: 2.6, height: 0.01, mie: 0.4, glow: 0.6 },
    rings: { inner: 1.6, outer: 2.02, fine: true },
    about: 'Tipped on its side, so each pole gets 42 years of sunlight followed by 42 years of darkness. Its narrow rings are as dark as coal.',
    facts: { Diameter: '50,724 km', Gravity: '8.9 m/s²', Rotation: '17 h 14 min, backwards', Year: '84 years', Temperature: '−195 °C at cloud tops', Moons: '29' },
  },
  {
    id: 'neptune', name: 'Neptune', kind: 'planet', type: 'Ice giant', radius: 24622, color: '#8fb2ff', pace: HOUR, soft: 0.12, flatten: 0.0171, gas: true,
    elements: el([30.06992276, 0.00026291], [0.00859048, 0.00005105], [1.77004347, 0.00035372], [-55.12002969, 218.45945325], [44.96476227, -0.32241464], [131.78422574, -0.00508664]),
    spin: [299.36, 43.46, 249.978, 541.1397757],
    air: { tint: [0.42, 0.66, 1.0], beta: 2.8, height: 0.01, mie: 0.4, glow: 0.7 },
    about: 'Found by mathematics before it was seen. Winds here pass 2,000 km/h, the fastest measured on any planet.',
    facts: { Diameter: '49,244 km', Gravity: '11.2 m/s²', Rotation: '16 h 6 min', Year: '165 years', Temperature: '−200 °C at cloud tops', Moons: '16' },
  },
];

const SMALL = [
  {
    id: 'ceres', name: 'Ceres', kind: 'dwarf', type: 'Dwarf planet', radius: 469.7, color: '#b8b2a8', pace: HOUR, bump: 1,
    elements: at(2461200.5, 2.765552595, 0.07969229515, 10.5880278, 80.2486268, 73.2942145, 274.4193464, 0.21430445065),
    spin: [291.418, 66.764, 170.65, 952.1532], map: 'ceres',
    about: 'The largest object in the asteroid belt, holding about a third of its mass. Bright salt deposits hint at brine below.',
    facts: { Diameter: '939 km', Gravity: '0.28 m/s²', Rotation: '9 h 4 min', Year: '4.6 years', Temperature: '−105 °C average', Moons: '0' },
  },
  {
    id: 'pluto', name: 'Pluto', kind: 'dwarf', type: 'Dwarf planet', radius: 1188.3, color: '#e0bf9f', pace: 8 * HOUR, bump: 0.7, soft: 0.02,
    elements: el([39.48211675, -0.00031596], [0.2488273, 0.0000517], [17.14001206, 0.00004818], [238.92903833, 145.20780515], [224.06891629, -0.04062942], [110.30393684, -0.01183482]),
    spin: [132.993, -6.163, 302.695, 56.3625225],
    air: { tint: [0.4, 0.6, 1.0], beta: 0.9, height: 0.018, mie: 0.6, glow: 0.45 },
    about: 'A world of nitrogen glaciers and water-ice mountains. Its moon Charon is so large that the pair orbit a point in the space between them.',
    facts: { Diameter: '2,377 km', Gravity: '0.62 m/s²', Rotation: '6.4 days, backwards', Year: '248 years', Temperature: '−229 °C average', Moons: '5' },
  },
  {
    id: 'haumea', name: 'Haumea', kind: 'dwarf', type: 'Dwarf planet', radius: 780, color: '#d8dbe0', pace: HOUR / 2, bump: 0.8, shape: [1.49, 0.66, 1.09],
    elements: at(2461200.5, 43.0602902365, 0.194443014889, 28.2084739, 121.7860561, 240.6905473, 223.2104119, 0.003488097732),
    spin: [282.6, -13, 0, 2206.6],
    about: 'Spins once every four hours, fast enough to have stretched it into an egg. Its surface detail here is an artist’s impression.',
    facts: { Diameter: '2,322 km on its long axis', Rotation: '3 h 55 min', Year: '283 years', Temperature: '−223 °C average', Moons: '2' },
  },
  {
    id: 'makemake', name: 'Makemake', kind: 'dwarf', type: 'Dwarf planet', radius: 715, color: '#d99f86', pace: 2 * HOUR, bump: 0.7,
    elements: at(2461200.5, 45.570933173, 0.158888995399, 29.027856, 79.2948338, 297.0922733, 169.9379962, 0.00320385012),
    spin: [265, 60, 0, 378.4],
    about: 'A reddish, methane-frosted world beyond Pluto. No spacecraft has visited, so its surface detail is an artist’s impression.',
    facts: { Diameter: '1,430 km', Rotation: '22 h 50 min', Year: '307 years', Temperature: '−239 °C average', Moons: '1' },
  },
  {
    id: 'eris', name: 'Eris', kind: 'dwarf', type: 'Dwarf planet', radius: 1163, color: '#c9d1da', pace: 12 * HOUR, bump: 0.5,
    elements: at(2461200.5, 67.93394687853, 0.438238534797, 43.925828, 36.0047704, 150.7949236, 211.7744343, 0.00176024777),
    spin: [250, 50, 0, 22.8],
    about: 'More massive than Pluto; finding it in 2005 is what prompted the term “dwarf planet”. Its surface detail is an artist’s impression.',
    facts: { Diameter: '2,326 km', Gravity: '0.82 m/s²', Rotation: '15.8 days', Year: '559 years', Temperature: '−231 °C average', Moons: '1' },
  },
  {
    id: 'halley', name: 'Halley’s Comet', kind: 'comet', type: 'Short-period comet', radius: 5.5, color: '#bfe6ee', pace: 6 * HOUR, bump: 1.4, map: 'phobos', shape: [1.45, 0.75, 0.75],
    // Mean motion is set so perihelion lands on both 9 Feb 1986 and 28 Jul 2061; Jupiter shifts each return.
    elements: at(2446470.959, 17.858, 0.96725, 162.1, 59.13, 112.0, 0, 0.0130608637),
    spin: [60, 50, 0, 163.6],
    about: 'Returns every 75 years or so on a long backwards orbit. It rounded its far point in December 2023 and is due back in July 2061.',
    facts: { Length: '15 km', Rotation: '2.2 days', Year: '76 years', 'Closest to Sun': '0.59 AU', 'Farthest from Sun': '35 AU' },
  },
];

const moon = (id, parent, name, radius, color, pace, about, facts, extra = {}) => ({
  id, parent, name, kind: 'moon', type: `Moon of ${parent[0].toUpperCase()}${parent.slice(1)}`, radius, color, pace, spin: 'locked', bump: 0.6, elements: moonOrbits[id], about,
  facts: { Diameter: `${(radius * 2).toLocaleString('en', { maximumFractionDigits: 0 })} km`, ...facts }, ...extra,
});

const MOONS = [
  moon('moon', 'earth', 'Moon', 1737.4, '#cfccc6', 8 * HOUR, 'Turns once per orbit, so the same face always points at Earth. It drifts away by 3.8 cm each year.', { Gravity: '1.62 m/s²', Orbit: '27.3 days', Temperature: '−170 to 120 °C' }, { elements: { series: 'moon' }, spin: [269.9949, 66.5392, 38.3213, 13.17635815], bump: 0.8 }),
  moon('phobos', 'mars', 'Phobos', 11.1, '#a89684', HOUR / 2, 'Circles Mars faster than Mars turns, and is spiralling inward. In about 50 million years it will break up or crash.', { Orbit: '7 h 39 min' }, { shape: [1.17, 0.82, 1.0] }),
  moon('deimos', 'mars', 'Deimos', 6.2, '#b8a48c', HOUR, 'A small, smooth, dusty moon. From its surface Mars would look over 30 times wider than our own full Moon.', { Orbit: '30.3 hours' }, { shape: [1.26, 0.82, 0.97] }),
  moon('io', 'jupiter', 'Io', 1821.6, '#ecd374', 2 * HOUR, 'The most volcanically active world known. Jupiter’s tides flex its rock enough to keep hundreds of volcanoes erupting.', { Gravity: '1.80 m/s²', Orbit: '1.77 days' }),
  moon('europa', 'jupiter', 'Europa', 1560.8, '#e6d8c2', 3 * HOUR, 'A cracked ice shell over a salty ocean that may hold twice the water of all Earth’s seas.', { Gravity: '1.31 m/s²', Orbit: '3.55 days' }, { bump: 0.5 }),
  moon('ganymede', 'jupiter', 'Ganymede', 2634.1, '#bfae9a', 6 * HOUR, 'The largest moon in the solar system, wider than Mercury, and the only one with its own magnetic field.', { Gravity: '1.43 m/s²', Orbit: '7.15 days' }, { bump: 0.5 }),
  moon('callisto', 'jupiter', 'Callisto', 2410.3, '#a08e7a', 12 * HOUR, 'Among the most heavily cratered surfaces known, barely changed in four billion years.', { Gravity: '1.24 m/s²', Orbit: '16.7 days' }),
  moon('mimas', 'saturn', 'Mimas', 198.2, '#c9c9c9', HOUR, 'One crater, Herschel, spans a third of its width. The impact nearly shattered it.', { Orbit: '22.6 hours' }),
  moon('enceladus', 'saturn', 'Enceladus', 252.1, '#edf3f6', 1.5 * HOUR, 'Bright as fresh snow. Jets at its south pole spray a hidden ocean into space and feed one of Saturn’s rings.', { Orbit: '32.9 hours' }),
  moon('tethys', 'saturn', 'Tethys', 531.1, '#dadada', 2 * HOUR, 'Almost pure water ice, split by a canyon running three quarters of the way around it.', { Orbit: '1.89 days' }),
  moon('dione', 'saturn', 'Dione', 561.4, '#cfcfcf', 3 * HOUR, 'Its bright wisps are ice cliffs hundreds of metres high.', { Orbit: '2.74 days' }),
  moon('rhea', 'saturn', 'Rhea', 763.8, '#cdcac4', 4 * HOUR, 'Saturn’s second-largest moon, an old and battered ball of ice.', { Orbit: '4.52 days' }),
  moon('titan', 'saturn', 'Titan', 2574.7, '#e8b25e', 12 * HOUR, 'The only moon with a thick atmosphere and the only other world with rain, rivers and seas, all of liquid methane.', { Gravity: '1.35 m/s²', Orbit: '15.9 days', Temperature: '−179 °C' }, { map: null, base: [0.78, 0.5, 0.2], bump: 0, soft: 0.25, air: { tint: [0.95, 0.62, 0.28], beta: 5, height: 0.03, mie: 0.5, glow: 0.9 } }),
  moon('iapetus', 'saturn', 'Iapetus', 734.5, '#b8a890', 2 * DAY, 'Two-faced: one half is dark as coal, the other bright as snow, with a ridge 13 km high along its equator.', { Orbit: '79.3 days' }),
  moon('miranda', 'uranus', 'Miranda', 235.8, '#c4c6c8', HOUR, 'A jumble of mismatched terrain with a cliff about 20 km high, the tallest known.', { Orbit: '33.9 hours' }),
  moon('ariel', 'uranus', 'Ariel', 578.9, '#d2d2d0', 2 * HOUR, 'The brightest of Uranus’s moons, criss-crossed by fault valleys.', { Orbit: '2.52 days' }),
  moon('umbriel', 'uranus', 'Umbriel', 584.7, '#8f8f90', 3 * HOUR, 'The darkest of Uranus’s large moons, and nobody is sure why.', { Orbit: '4.14 days' }),
  moon('titania', 'uranus', 'Titania', 788.9, '#c9c2ba', 6 * HOUR, 'Uranus’s largest moon, cut by canyons up to 1,500 km long.', { Orbit: '8.71 days' }),
  moon('oberon', 'uranus', 'Oberon', 761.4, '#b3aaa3', 9 * HOUR, 'The outermost large moon of Uranus, reddish and heavily cratered.', { Orbit: '13.5 days' }),
  moon('triton', 'neptune', 'Triton', 1353.4, '#dcc9bf', 4 * HOUR, 'Orbits backwards, a sign that Neptune captured it. Geysers of nitrogen erupt through its frozen surface.', { Gravity: '0.78 m/s²', Orbit: '5.88 days, backwards', Temperature: '−235 °C' }),
  moon('charon', 'pluto', 'Charon', 606, '#b9b0a9', 6 * HOUR, 'Half the width of Pluto. The two keep the same faces turned to each other forever.', { Orbit: '6.39 days' }),
];

export const BODIES = [...PLANETS, ...SMALL, ...MOONS];
export const BY_ID = new Map(BODIES.map((b) => [b.id, b]));
export const moonsOf = (id) => MOONS.filter((m) => m.parent === id);
