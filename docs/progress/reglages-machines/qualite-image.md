# La qualité d'image selon les réglages

Carnet de [PLAN-REGLAGES-MACHINES](../../PLAN-REGLAGES-MACHINES.md) — format et règles : [README](README.md).
On y note : un défaut ou une beauté d'image lié à un réglage, avec la capture ; un chiffre de sonde de qualité (PSNR, FLIP, SSIM…).

| Date (UTC) | Machine | Commit | Source | État | Ce qui a été vu |
|---|---|---|---|---|---|
| 2026-12-04 22:35 | kerr-mini | a3d9166c6 + correctif | sonde `tmpprobe-dock-aim` (ISS à 545 m, vue de groupe) | observé | Avec le TAAU (rendu sous le canevas : échelle 0,75 ou 0,5, la résolution dynamique du mini) l'ISS et le JWST n'étaient pas dans l'image affichée ; TAAU éteint ou natif 1 : présents. Corrigé (meshbox `compositeMeshBox` dans l'image du TAAU). Pour un profil : tout réglage qui met le rendu sous le canevas cachait la station — à revoir si un profil force le TAAU éteint |
