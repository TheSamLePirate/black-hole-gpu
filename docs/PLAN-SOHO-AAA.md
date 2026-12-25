# PLAN-SOHO-AAA — la sonde SOHO, sa mission entière, en visite documentaire

**Demande de Sam (25 déc. 2026)** : ajouter SOHO « AAA qualité et perf, tout son trajet, toutes les données » ; « le but est
de faire une partie visite/documentaire et de montrer tous les détails de la mission ». Le lancement vient en dernier, sur le
travail du thread de la navette et de son pas de tir, une fois fusionné.

Mode : **normal**. Branche `feat/soho`, dossier `../black-hole-gpu-soho`. Sources brutes hors du dépôt : `~/Documents/DEV/soho-data`.

## 1. Ce que l'on montre

Une seule expérience, **« SOHO — la visite »**, qui se regarde (chapitres enchaînés, caméra tenue par le jeu, voix de TARS et
sous-titres) ou se fait à la main (la caméra est au joueur, chaque instrument se touche et s'ouvre). Tout se passe dans le vrai
monde du jeu, à la vraie date : pas de vidéo.

| Chapitre | Date | Ce qu'on voit |
|---|---|---|
| 1. Le lancement | 2 déc. 1995, 08:08:01 UTC | Atlas IIAS AC-121 au pas 36B (dernier lot, SO9) |
| 2. Quitter la Terre | 2 déc., 08:19 – 10:10 | l'orbite d'attente, les 118 s du Centaur, la séparation, les panneaux |
| 3. La sonde | déc. 1995 | l'extérieur, l'éclaté, les modules, les douze instruments un à un |
| 4. Le voyage | déc. 1995 – mars 1996 | les corrections, l'insertion en halo, l'orbite vue de loin |
| 5. Le Soleil vu par SOHO | 1996 – 2026 | les images d'époque à la date du jeu, chaque instrument et ce qu'il mesure |
| 6. La perte | 24 juin – 25 sept. 1998 | les trois ESR, la vrille à 53 s, le silence, le radar, le dégel, le retour |
| 7. Sans gyroscope | 21 déc. 1998 – 2 févr. 1999 | la panne du dernier gyro, le logiciel sans gyro |
| 8. L'antenne bloquée | 2003 → | les retournements de 180° tous les trois mois |
| 9. Les tempêtes | oct. – nov. 2003 | Halloween 2003 : l'éruption, le halo, la neige des protons |
| 10. Les comètes | 1996 – 2026 | cinq mille comètes, la chute d'une rasante |
| 11. L'héritage | aujourd'hui | où est SOHO maintenant, ce qu'il a changé |

## 2. Données (toutes réelles, leur source écrite à l'écran)

| Donnée | Source | Dans le jeu |
|---|---|---|
| Trajectoire, 2 déc. 1995 → 1ᵉʳ févr. 2027 | JPL Horizons, cible −21 (solutions du GSFC) | `assets/soho/orbit.bin`, `scripts/build-soho-orbit.ts` |
| Départ (orbite d'attente, injection) | intégré à rebours depuis 10:40 TDB ; Short & Behuncik 1996 (NASA) | idem |
| Manœuvres | lues dans les états ; le rapport de 1996 pour les premières | `src/soho/data.ts` |
| Roulis (retournements) | `nominal_roll_attitude.dat`, 98 dates, 1995 → 2026 | `src/soho/data.ts` |
| Fenêtres sans grande antenne | `keyholes.txt` (prévisions APL, 2023 → 2030) | `src/soho/data.ts` |
| Images EIT, LASCO, MDI | Helioviewer (1996 → aujourd'hui), relais du serveur | à la date du jeu |
| Éjections de masse coronale | catalogue CDAW/LASCO, 43 000 lignes | `assets/soho/cme.bin` |
| Particules | COSTEP/EPHIN niveau 3 (Kiel), moyennes du jour | `assets/soho/particles.bin` |
| Perte et sauvetage | Bulletin ESA 97 (Vandenbussche 1999), rapport du 15 juil. 1998 | `src/soho/timeline.ts` |
| Forme de la sonde | photos ESA/NASA de l'intégration, vue légendée (ISSI SR-002), éclaté (Bulletin ESA 84) | `scripts/build-soho-model.ts` |

**Ce qui est reconstruit, et dit comme tel** : l'orbite d'attente (la source y est fausse) ; les coutures entre solutions d'orbite
hebdomadaires, lissées sur les jours d'avant ; l'attitude pendant la perte (l'axe et la période viennent du radar, la phase est
inventée) ; après la fin des données, un halo calculé. Le côté ±Z des instruments n'est pas vérifié (la chiralité l'est, sur photo).

## 3. Lots

| Lot | Contenu | État |
|---|---|---|
| SO0 | sources, plan, trajectoire | **fait** |
| SO1 | `src/system/soho.ts` : place, attitude, état de la sonde ; registre des sondes partagé avec JWST | **fait** |
| SO2 | le modèle : 30 pièces articulées, matériaux de vol (Kapton noir et cuivré, miroirs OSR, cellules) | **fait** (28 pièces) |
| SO3 | le rendu : passe propre, éclaté, mise en valeur, niveaux de détail, coût mesuré | **fait** (0,1 à 0,75 ms de près, M1 Max) |
| SO4 | cible, carte, voyage, HUD, équipage, TARS, `__bh.soho`, réglage | **fait** ; la console de l'équipage ne la montre pas encore |
| SO5 | les données à la date : relais Helioviewer, CME, particules, comètes | **fait** : données embarquées, et l'image de SOHO la plus proche de n'importe quelle date (« Le Soleil ce jour-là », demandée à Helioviewer) |
| SO6 | l'œil de SOHO : EIT et LASCO posés dans le ciel du jeu, à leur taille | **fait** dans les chapitres |
| SO7 | la visite : le moteur des chapitres, la caméra, la voix, les fiches des instruments | **fait** (10 chapitres, 40 plans) , l'étage Centaur sous la sonde jusqu'à la séparation |
| SO8 | preuves, e2e, coûts, documentation, fusion | explorateur SOHO-1…9, mutation 90,3 %, e2e `soho` **faits** ; fusion : à décider |
| SO9 | le lancement (Atlas IIAS, LC-36B) — après la fusion de la navette | attend |

**Gain maximal en performance** : aucun, le lot ajoute du contenu. Plafond visé : 0 ms loin de SOHO (rien sur le GPU), ≤ 1,5 ms
en gros plan sur le M1 Max.
