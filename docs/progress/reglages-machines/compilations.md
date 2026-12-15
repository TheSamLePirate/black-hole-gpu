# Les compilations

Carnet de [PLAN-REGLAGES-MACHINES](../../PLAN-REGLAGES-MACHINES.md) — format et règles : [README](README.md).
On y note : un noyau ou un pipeline compilé : clé, sorte, durée, à froid ou à chaud, déclencheur, bloquant ou non.

| Date (UTC) | Machine | Commit | Source | État | Ce qui a été vu |
|---|---|---|---|---|---|
| 2026-12-09 00:49 | iPad Pro M1, Safari 27.2 | 034a2db40 (site publié) | `ipad.ts diag`, run `20261209-014712` (Artemis) et `-015447` (Ranger sur Toulon) | mesuré | **À froid sur l'iPad** : Artemis `main` (features 67109600) 23,5 s avant la première image, `env` 10,0 s, `aerial` 2,0 s, trois pipelines des nuages et du ciel 5,4 s ; Terre basse (features 1677722336) `main` 15,9 s, `shade` 18,1 s, `env` 10,9 s, `shadeWater` 4,9 s, `shadeLite*` 3,9–4,4 s, `clouds` 3,9 s — ~90 s de compilations en file, l'image à 0,4–1,4 image/s par moments. **À chaud** (relance) : 0,2–0,5 s chacun, sauf `shadeWaterOpen` 4,3 s et `discs` 4,7 s (clés nouvelles). Un avion placé pendant ce temps plane : le geler |
| 2026-12-14 05:12 | M1 Max | b6e371123 + façades | remote-results/facades/apres.log | observé | Après modification de trace.wgsl, premier démarrage encore sur le traceur à 41 s, puis à Étampes noyaux du sol en attente à 71 s de la pose, terminés à 81 s. Durée de chaque compilation et état du cache pilote inconnus. |
| 2026-12-15 15:05 | M1 Max, Chrome visible | 0e7f563a9 et ce lot (trace.wgsl modifié) | remote-results/sky-avant.log, sky-apres.log, sky-apres4.log, sky-final.log (e2e sky-photometry, vue Apollo 11 à la Lune) | observé | Noyau `discs` (« compiling the sky's discs ») à froid : 40 s avant le lot, puis 165, 63 et 123 s après, d'autres travaux CPU (tsc, check-wgsl, wgsl-inline-size) tournant parfois en même temps. Taille inlinée `discs` 30 → 31 k lignes (Tarifa raster) : l'écart n'est pas attribué au lot, non mesuré à machine calme. |
