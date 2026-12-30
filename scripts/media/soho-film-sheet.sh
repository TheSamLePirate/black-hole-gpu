#!/bin/zsh
# a sheet of a run's stills, a row a shot: soho-film-sheet.sh <run folder> <out folder> <group>…
run=$1; out=$2; shift 2
for g in "$@"; do
  files=()
  for n in $(cd "$(dirname "$0")/../.." && bun -e 'const {FILM_SHOTS}=await import("./scripts/media/soho-film.ts");const g=process.argv[1];for(const x of FILM_SHOTS){const k=x.shot.frame==="earth"?"terre":x.shot.frame==="ranger"?"ranger":x.chapter.id;if(k===g)console.log(x.name)}' $g); do
    for f in $run/promo-soho-$g/stills/$n-*.png(Nn); do files+=($f); done
  done
  [ ${#files} -gt 0 ] && magick montage $files -tile 3x -geometry 640x360+3+3 -background '#333' $out/$g.jpg &
done
wait
