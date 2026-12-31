#!/bin/zsh
# banc.sh <warm|cold> <tag> <seconds> <test:start>…  : prime both starts (warm), then ABBA; no new test begun past <seconds>
MODE=$1; TAG=$2; MAXS=$3; shift 3; cd /Users/olivierveinand/Documents/black-hole-gpu-mutation11
D=/private/tmp/claude-501/-Users-olivierveinand-Documents-black-hole-gpu/5c5a7c87-8ffe-4c4e-bd18-3c886058430c/scratchpad/depart
T0=$(date +%s); COLDV=0; [[ $MODE == cold ]] && COLDV=1
one() { # <test> <start> <tag>
  local s=$2 t0=$(date +%s); [[ $s == artemis ]] && s=""
  DEPART_DIR=$D DEPART=$s COLD=$COLDV DEPART_TAG=$3 E2E_EARTH_DATA=on timeout 170 bun run e2e $1 > $D/$3-$1-$2-$t0.log 2>&1
  echo "$3 $1 $2 exit $? $(( $(date +%s) - t0 )) s · $(grep -E '^ *[0-9]+ (pass|fail)' $D/$3-$1-$2-$t0.log | tr '\n' ' ')"
}
for x in "$@"; do t=${x%%:*}; b=${x##*:}
  (( $(date +%s) - T0 > MAXS )) && { echo "pas commencé : $t"; continue; }
  [[ $MODE == warm ]] && { one $t artemis amorce; one $t $b amorce; }
  one $t artemis $TAG; one $t $b $TAG; one $t $b $TAG; one $t artemis $TAG
done
echo "paquet $(( $(date +%s) - T0 )) s"
