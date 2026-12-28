# Le Soleil rond, sur Terre et dans l'espace (28 décembre 2026)

Demande de Sam : des artefacts autour du Soleil depuis toujours, et des rayons très forts quand il est petit, vu de l'espace.
Sonde : [`sun-disc`](../../../tests/e2e/probes/sun-disc.e2e.test.ts). Machine : Mac Apple M1. Avant : `66c4c6487` ; après : le même commit et ce lot, non commité.

![Avant et après](planche.png)

Chaque vignette montre 40 × 40 pixels de l'image, sans lissage.

## Pixels blancs autour du Soleil, vue tenue, médiane de 120 images

| Vue | Disque attendu | Avant | Après | Éclairs après (sur 120) |
|---|---:|---:|---:|---:|
| Avion, 10 km | 91 | 187 | 168 | 0 |
| Orbite, 420 km | 91 | 1 171 | 113 | 0 |
| Orbite, au bord de la Terre | 91 | 527 | 112 | 0 |
| 60 000 km | 91 | 1 190 | 113 | 0 |
| Lune, au sol | 51 | 281 | 57 | 0 |
| Orbite de la Lune | 91 | 695 | 166 | 0 |
| Orbite de Mercure | 609 | 1 261 | 519 | 0 |
| Orbite de Jupiter | 3 | 0 (manquant), éclairs à 312 | 14 | 0 |
| Orbite de Neptune | < 1 | 0 (manquant), éclairs à 378 | 4 | 0 |

- Au sol, vue fixe (25° et 4°) : rond et pareil avant et après, 157 à 176 et 138 à 153 pixels blancs dans les deux cas, aucun éclair après sur 120 images. Le dernier passage de l'ancien code au sol
  (972 et 946) est écarté : son exposition était grande ouverte (30,6 contre 14,7). Sur Terre, le défaut se voyait en vol (F-35 de la planche).
- Mars au sol : 85 après (attendu 39), aucun éclair ; avant, Soleil manquant sur la médiane, 50 éclairs.
- Totalité à Burgos : couronne gardée, 117 417 à 126 856 pixels clairs après (110 000 à 120 000 avant).
- Le test entier : 13 échecs sur 14 avec l'ancien code, aucun avec le nouveau. Après, deux vues au sol ont été repassées à part : le premier passage les avait arrêtées sur un seuil de vitesse trop serré.
- Observé une fois : rond aussi avec un champ de 5° et de 2°, et à 1° et 0,2° au-dessus de la mer.

## Coût par image

Mac mini Apple M1, 1920 × 1080, contre `66c4c6487`, sonde `sun-cost`. Les deux versions sont ouvertes ensemble et dessinent à tour de rôle ; deux passages, versions échangées, ôtent le biais de la page.

| Version | Orbite | Vol |
|---|---:|---:|
| Contrôle réservé aux abords du disque | +1,4 ms | +0,9 ms |
| Boucle d'origine rétablie (retenue) | **+0,4 ms** | **+0,2 ms** |

La toute première version (`ffeb9c756`) n'a été mesurée que dans un ordre : +5,0 et +3,6 ms, biais compris.

## Non vérifié

Le M1 Max, le PC, la sortie HDR.

## Vu, non corrigé

- Une petite lune ou planète de quelques pixels peut paraître en carré quand la vue bouge.
- Une caméra libre qui passe d'un monde à l'autre par une vue de test a gardé une vitesse fausse, jusqu'à 0,9999 c (image noire à Neptune). Les 17 scènes du jeu de la Lune à Pluton, enchaînées, ne l'ont pas.
- « Mars: from orbit », depuis le vaisseau : ciel noir après 30 s, avant comme après.
