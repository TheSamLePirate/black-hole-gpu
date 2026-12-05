# La qualité d'image selon les réglages

Carnet de [PLAN-REGLAGES-MACHINES](../../PLAN-REGLAGES-MACHINES.md) — format et règles : [README](README.md).
On y note : un défaut ou une beauté d'image lié à un réglage, avec la capture ; un chiffre de sonde de qualité (PSNR, FLIP, SSIM…).

| Date (UTC) | Machine | Commit | Source | État | Ce qui a été vu |
|---|---|---|---|---|---|
| 2026-12-04 22:35 | kerr-mini | a3d9166c6 + correctif | sonde `tmpprobe-dock-aim` (ISS à 545 m, vue de groupe) | observé | Avec le TAAU (rendu sous le canevas : échelle 0,75 ou 0,5, la résolution dynamique du mini) l'ISS et le JWST n'étaient pas dans l'image affichée ; TAAU éteint ou natif 1 : présents. Corrigé (meshbox `compositeMeshBox` dans l'image du TAAU). Pour un profil : tout réglage qui met le rendu sous le canevas cachait la station — à revoir si un profil force le TAAU éteint |
| 2026-12-04 22:55 | M1 Max | 1a5672d15 | planches `docs/progress/rendu-video/rv8-base-vs-fast.jpg`, `rv8-lux-base.jpg` / `rv8-lux-fast.jpg` | observé | Film « shaders seulement » (sans attendre les données) contre film complet, mêmes instants : même cadrage, même regard, même HUD ; bâtiments plus grossiers par endroits (Paris), forêt un peu plus grossière en bas à droite (Luxembourg). Écart faible pour un rendu 4 à 7 fois plus rapide |
| 2026-12-05 00:20 | kerr-mini | 5f8149adc | sonde `tmpprobe-dock-aim` (pilote d'amarrage ISS pas à pas 1/30 s, 490 s, non commitée) | mesuré | **Les tuyères RCS ne se voyaient ni ne s'entendaient pendant un amarrage** : le pilote demande 0,1–2 % de la poussée RCS sur presque toute l'approche (moyennes par 10 s de 0,07 % à 1,8 %), sous le seuil de 3 % de `jets.ts`/`sim.ts` ; jets dessinés aux seules grosses impulsions (départ, reprises après les attentes). Conclusion : défaut indépendant des réglages ; corrigé (bouffées de 0,1 s, au plus toutes les 5 s) ; coût du dessin des jets non mesuré |
