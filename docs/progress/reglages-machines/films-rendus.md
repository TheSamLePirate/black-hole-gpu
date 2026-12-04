# Les films promo et les rendus

Carnet de [PLAN-REGLAGES-MACHINES](../../PLAN-REGLAGES-MACHINES.md) — format et règles : [README](README.md).
On y note : les chiffres d'un film ou d'un rendu : réglages tenus, temps par image, attentes de données, écarts (cuts.json, film.json).

| Date (UTC) | Machine | Commit | Source | État | Ce qui a été vu |
|---|---|---|---|---|---|
| 2026-12-04 22:35 | kerr-mini | a3d9166c6 (non commité : promo-dock-iss) | run `20261204-230403-dock-iss-t3` (720p24, échelle 0,5) | mesuré | Film d'amarrage ISS : 0,15 s/image au loin, 0,21–0,25 s/image près de l'ISS, 0,27–0,29 s/image en caméra d'amarrage ; 201 s et 210 s de vol joués hors champ (`step(1/30)`) en quelques secondes ; 4 tuiles en attente non attendues à une coupe ; ISS absente de l'image (défaut TAAU, corrigé ensuite) |
| 2026-12-04 22:45 | ce Mac (M1 Max) | a3d9166c6 + lot RV8 (non commité alors) | e2e `studio-rv8` `RV8_PLACE=lux` (Studio, HD 1280×720, jeu ×6/0,8, film ×1/1,2) | mesuré | Film de 252 images sur Luxembourg-ville (F-35 300 m, 150 m/s, paquet national) : référence 155,4 et 133,5 s (médiane 117–129 ms/image, p95 1,3–2,0 s) ; rapide « shaders seulement » 34,0 s (médiane 116 ms, p95 137 ms) ; préparé 101,0 et 159,6 s. Attentes restantes : tuiles + orthophotos 80 s, forêt de la scène proche 20 s. Avant correction de la cadence des rues (témoin) : 406,9 s, p95 13,4 s |
| 2026-12-04 22:45 | ce Mac (M1 Max) | idem | e2e `studio-rv8` (Paris, F-35 500 m, 220 m/s) | mesuré | Préparation du trajet sans forêts : 144,2 s (préparation 5,4 s, attente 110,5 s) contre 205,8 s sans préparation (attente 165,3 s) ; attente de la couche lointaine 46,9 s contre 101,7 s ; un passage par côté |
