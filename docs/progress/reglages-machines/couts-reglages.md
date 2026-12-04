# Le coût des réglages et des passes

Carnet de [PLAN-REGLAGES-MACHINES](../../PLAN-REGLAGES-MACHINES.md) — format et règles : [README](README.md).
On y note : un réglage, une passe ou un profil mesuré : son coût GPU ou CPU, sa vue, ses deux valeurs comparées.

| Date (UTC) | Machine | Commit | Source | État | Ce qui a été vu |
|---|---|---|---|---|---|
| 2026-12-04 22:55 | M1 Max | 1a5672d15 | e2e `studio-rv8` (Paris et Luxembourg-ville) | mesuré | Le réglage du film Studio (×1, ratio 1,2, 1536×864) contre le jeu à ×6, ratio 0,8 (960×540) : le film coûte ≈ 110–150 ms l'image à dessiner (dessin 27–38 s pour 252 images) ; le coût du jeu au réglage bas n'a pas été relevé dans ces runs |
