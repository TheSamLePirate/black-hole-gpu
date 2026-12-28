#!/bin/sh
# The board's program, built: devices/circuit-playground/pupitre-cpx.uf2 (docs/PUPITRE-CPX.md). Its tools go in a folder of their own
# (CPX_TOOLS, by default ~/.kerr-lab/cpx-tools), nothing for the whole computer; their versions are fixed, so the file is the same
# everywhere. The first run downloads them (2.3 GB, a few minutes); a build then takes under a minute.
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"
TOOLS="${CPX_TOOLS:-$HOME/.kerr-lab/cpx-tools}"
CLI_VERSION=1.6.1; CORE=adafruit:samd@1.7.17; BOARD=adafruit:samd:adafruit_circuitplayground_m0
mkdir -p "$TOOLS/bin"
if [ ! -x "$TOOLS/bin/arduino-cli" ]; then
  case "$(uname -s)-$(uname -m)" in
    Darwin-arm64) F=arduino-cli_${CLI_VERSION}_macOS_ARM64.tar.gz ;;
    Darwin-x86_64) F=arduino-cli_${CLI_VERSION}_macOS_64bit.tar.gz ;;
    Linux-x86_64) F=arduino-cli_${CLI_VERSION}_Linux_64bit.tar.gz ;;
    *) echo "No arduino-cli named here for this computer: install $CLI_VERSION in $TOOLS/bin"; exit 1 ;;
  esac
  URL=https://github.com/arduino/arduino-cli/releases/download/v$CLI_VERSION
  (cd "$TOOLS" && curl -sSfLO "$URL/$F" && curl -sSfL "$URL/$CLI_VERSION-checksums.txt" | grep " $F\$" | shasum -a 256 -c - && tar -xzf "$F" -C bin arduino-cli)
fi
if [ ! -f "$TOOLS/arduino-cli.yaml" ]; then
  cat > "$TOOLS/arduino-cli.yaml" <<Y
board_manager:
  additional_urls:
    - https://adafruit.github.io/arduino-board-index/package_adafruit_index.json
directories:
  data: $TOOLS/data
  downloads: $TOOLS/downloads
  user: $TOOLS/user
metrics:
  enabled: false
updater:
  enable_notification: false
Y
fi
cli() { "$TOOLS/bin/arduino-cli" --config-file "$TOOLS/arduino-cli.yaml" "$@"; }
if [ ! -d "$TOOLS/data/packages/adafruit/hardware/samd/1.7.17" ]; then
  cli core update-index; cli core install arduino:samd@1.8.14; cli core install "$CORE"
fi
[ -d "$TOOLS/user/libraries/Adafruit_FreeTouch_Library" ] || cli lib install "Adafruit FreeTouch Library@1.1.3"
[ -d "$TOOLS/user/libraries/Adafruit_NeoPixel" ] || cli lib install "Adafruit NeoPixel@1.16.0"
OUT="$(mktemp -d)"
cli compile --clean --warnings default -b "$BOARD" --output-dir "$OUT" "$HERE/pupitre"
bun "$HERE/uf2.ts" "$OUT/pupitre.ino.bin" "$HERE/pupitre-cpx.uf2"
rm -r "$OUT"
