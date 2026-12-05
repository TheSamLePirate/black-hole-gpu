# Le coût des réglages et des passes

Carnet de [PLAN-REGLAGES-MACHINES](../../PLAN-REGLAGES-MACHINES.md) — format et règles : [README](README.md).
On y note : un réglage, une passe ou un profil mesuré : son coût GPU ou CPU, sa vue, ses deux valeurs comparées.

| Date (UTC) | Machine | Commit | Source | État | Ce qui a été vu |
|---|---|---|---|---|---|
| 2026-12-04 22:55 | M1 Max | 1a5672d15 | e2e `studio-rv8` (Paris et Luxembourg-ville) | mesuré | Le réglage du film Studio (×1, ratio 1,2, 1536×864) contre le jeu à ×6, ratio 0,8 (960×540) : le film coûte ≈ 110–150 ms l'image à dessiner (dessin 27–38 s pour 252 images) ; le coût du jeu au réglage bas n'a pas été relevé dans ces runs |
| 2026-12-05 04:15 | ce Mac (M1 Max) | 5d2a11936 + e2e `studio-free-camera` (`FREE_ONLY=sunset`) | e2e `studio-free-camera`, ● de 16 s au Golden Gate, raster au maximum (×1, ombrage `every`, sous-échantillonnage des nuages ×1, `detailReach` veryFar, décor high, ombres du décor, nuages volumétriques, réfraction), « nuageux » | mesuré | **La vue vivante tient ≈ 9 images/s** à ce réglage maximal : l'enregistrement garde 150 images en 16,7 s. L'attente d'un variant de noyau (`TUNE_GSKIP` changé) dure des dizaines de secondes, et une capture pendant cette attente montre une image de remplacement. **Conclusion** : ce réglage est un réglage de film, pas un réglage de jeu sur ce Mac. |
