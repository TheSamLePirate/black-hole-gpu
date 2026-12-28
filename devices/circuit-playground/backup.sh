#!/bin/sh
# What the board has now, kept before anything is written on it: RESET pressed twice, its CPLAYBOOT disk there, its CURRENT.UF2 is copied in
# a dated folder (by default under ~/.kerr-lab/cpx-backup), read back and compared, with its size, its fingerprint and the way to put it back.
# It writes nothing on the board. Prints the folder.
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"
DISK="${CPX_DISK:-/Volumes/CPLAYBOOT}"
[ -f "$DISK/CURRENT.UF2" ] || { echo "No $DISK/CURRENT.UF2: press the board's RESET twice, quickly"; exit 1; }
OUT="${1:-$HOME/.kerr-lab/cpx-backup}/$(date -u +%Y%m%d-%H%M%S)"
mkdir -p "$OUT"
cp "$DISK/INFO_UF2.TXT" "$OUT/"
cp "$DISK/CURRENT.UF2" "$OUT/"
A="$(shasum -a 256 < "$DISK/CURRENT.UF2")"; B="$(shasum -a 256 < "$OUT/CURRENT.UF2")"
[ "$A" = "$B" ] || { echo "The copy differs from the board: nothing kept is sure, write nothing"; exit 1; }
{
  echo "CURRENT.UF2  $(wc -c < "$OUT/CURRENT.UF2" | tr -d ' ') bytes  sha256 ${B%% *}"
  bun -e 'const {fromUf2}=await import(process.argv[1]);const f=fromUf2(await Bun.file(process.argv[2]).bytes());
    const app=f.bin.subarray(0x2000-f.start);const v=new DataView(app.buffer,app.byteOffset);
    console.log(`from 0x${f.start.toString(16)}, ${f.blocks} blocks; its program: stack 0x${v.getUint32(0,true).toString(16)}, start 0x${v.getUint32(4,true).toString(16)}`);
    console.log("names in it: "+[...new TextDecoder("latin1").decode(app).matchAll(/[\w .-]{4,40}\.ino|pupitre-cpx/g)].slice(0,4).map(m=>m[0]).join(", "))' "$HERE/uf2.ts" "$OUT/CURRENT.UF2"
  echo "To put it back: RESET twice, then  cp \"$OUT/CURRENT.UF2\" /Volumes/CPLAYBOOT/"
} | tee "$OUT/README.txt"
echo "$OUT"
