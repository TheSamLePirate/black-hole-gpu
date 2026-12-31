#!/bin/zsh
FRESH=1 E2E_EARTH_DATA=on timeout 330 bun scripts/title-stills.ts "Earth: crescent Moon at dusk over the Alps|ZZ b mont blanc|ZZ b jorasses"
cd /Users/olivierveinand/Documents/black-hole-gpu-mutation
cp remote-results/stills/mann-the-glaciers.webp remote-results/stills/mann-sans.webp
FRESH=1 E2E_EARTH_DATA=on timeout 150 bun scripts/title-stills.ts "Mann: the glaciers"
