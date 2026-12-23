#!/usr/bin/env bash
# Downloads the raw source material used by the simulation.
# Usage: scripts/fetch-assets.sh <raw-dir>
# Every download lands in its own directory under <raw-dir>; existing files are kept.
set -uo pipefail
RAW="${1:?usage: fetch-assets.sh <raw-dir>}"
AGENT="orrery-asset-fetch/1.0"

get() { # <name> <filename> <url>
  local dir="$RAW/$1" out="$RAW/$1/$2"
  [[ -s "$out" ]] && return 0
  mkdir -p "$dir"
  if curl -fsSL --retry 3 --retry-delay 2 -m 600 -A "$AGENT" -o "$out.part" "$3"; then
    mv "$out.part" "$out"; echo "ok    $1"
  else
    rm -f "$out.part"; echo "FAIL  $1  $3"; return 1
  fi
}

# Planet maps: Solar System Scope, CC BY 4.0
SSS="https://www.solarsystemscope.com/textures/download"
for f in 8k_mercury.jpg 4k_venus_atmosphere.jpg 8k_earth_daymap.jpg 8k_earth_nightmap.jpg \
         8k_earth_clouds.jpg 8k_earth_normal_map.tif 8k_earth_specular_map.tif 8k_moon.jpg \
         8k_mars.jpg 8k_jupiter.jpg 8k_saturn.jpg 8k_saturn_ring_alpha.png 2k_uranus.jpg 2k_neptune.jpg \
         4k_ceres_fictional.jpg 4k_eris_fictional.jpg 4k_haumea_fictional.jpg 4k_makemake_fictional.jpg; do
  get "sss-${f%.*}" "$f" "$SSS/$f"
done

# Moon maps: NASA 3D Resources, public domain
NASA="https://raw.githubusercontent.com/nasa/NASA-3D-Resources/master/Images%20and%20Textures"
while IFS='|' read -r id name; do
  enc="${name// /%20}"
  get "nasa-$id" "$id.jpg" "$NASA/$enc/$enc.jpg"
done <<'L'
phobos|Mars - Phobos
deimos|Mars - Deimos
io|Jupiter - Io (A)
europa|Jupiter - Europa
ganymede|Jupiter - Ganymede
callisto|Jupiter - Callisto
miranda|Uranus - Miranda
ariel|Uranus - Ariel
umbriel|Uranus - Umbriel
titania|Uranus - Titania
oberon|Uranus - Oberon
L

# Cassini, Voyager and New Horizons global mosaics: NASA/JPL Photojournal, public domain
PIA="https://assets.science.nasa.gov/content/dam/science/psd/photojournal/pia"
while IFS='|' read -r id num; do
  get "pia-$id" "$id.jpg" "$PIA/pia${num:0:2}/pia$num/PIA$num.jpg"
done <<'L'
dione|18434
enceladus|18435
iapetus|18436
mimas|18437
rhea|18438
tethys|18439
triton|18668
pluto|19858
charon|19866
L

# Milky Way background with stars removed: NASA/GSFC SVS Deep Star Maps 2020, public domain
get svs-milkyway milkyway.exr "https://svs.gsfc.nasa.gov/vis/a000000/a004800/a004851/milkyway_2020_4k.exr"

# Star catalogue: HYG 4.1, CC BY-SA 4.0.  Constellation figures: d3-celestial, BSD-3
get hyg hyg.csv "https://raw.githubusercontent.com/astronexus/HYG-Database/main/hyg/CURRENT/hygdata_v41.csv"
get constellations lines.json "https://raw.githubusercontent.com/ofrohn/d3-celestial/master/data/constellations.lines.json"
get constellation-names names.json "https://raw.githubusercontent.com/ofrohn/d3-celestial/master/data/constellations.json"

# Galaxies: 2MASS Redshift Survey (Huchra et al. 2012), 45k galaxies
get tmrs 2mrs.tsv "https://vizier.cfa.harvard.edu/viz-bin/asu-tsv?-source=J/ApJS/199/26/table3&-out=RAJ2000,DEJ2000,Ktmag,type,cz,b/a&-out.max=60000"

# Small bodies: NASA/JPL Small-Body Database
SBDB="https://ssd-api.jpl.nasa.gov/sbdb_query.api?fields=a,e,i,om,w,ma,epoch,H&full-prec=1"
get sbdb-belt    belt.json    "$SBDB&sb-kind=a&sb-class=IMB,MBA,OMB&sort=H&limit=26000"
get sbdb-trojans trojans.json "$SBDB&sb-kind=a&sb-class=TJN&sort=H&limit=5000"
get sbdb-tno     tno.json     "$SBDB&sb-kind=a&sb-class=TNO&sort=H&limit=5000"
get sbdb-neo     neo.json     "$SBDB&sb-kind=a&sb-class=APO,AMO,ATE&sort=H&limit=1500"
