#!/bin/zsh
# The two versions of SOHO's film cut on kerr-mini, where it was filmed (VIDEOS-PROMO §15): the rushes under ~/kerr-lab/soho-film/film/rushes, the first
# folder that has a shot taken — the retakes first —, the words and the music beside them, the titles' pictures made on the other Mac (--cards).
#   soho-film-montage.sh ["--short --sdr" …]
set -e
export PATH=/opt/homebrew/bin:$PATH SOHO_DATA=$HOME/kerr-lab/soho-film/film
R=$SOHO_DATA/rushes; O=$HOME/kerr-lab/soho-film/out
S=(); for d in epilogue2 terre2 voyage2 lancement2 ranger terre prologue naissance lancement voyage regards perdue sans tempete cometes trente epilogue; do S+=($R/$d); done
W=("$@"); [ $#W -eq 0 ] && W=("--short --sdr" "--sdr" "--short --hdr" "--hdr")
for a in "${W[@]}"; do date; bun scripts/media/soho-film-cut.ts --out $O --cards-made ${=a} "${S[@]}"; done
date
