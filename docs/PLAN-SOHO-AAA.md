# PLAN-SOHO-AAA — la sonde SOHO, sa mission entière, en visite documentaire

**Demande de Sam (25 déc. 2026)** : ajouter SOHO « AAA qualité et perf, tout son trajet, toutes les données » ; « le but est
de faire une partie visite/documentaire et de montrer tous les détails de la mission ». Le lancement vient en dernier, sur le
travail du thread de la navette et de son pas de tir, une fois fusionné.

Mode : **normal**. Fusionné dans `main` le 27 décembre 2026. Branche `feat/soho`, dossier `../black-hole-gpu-soho`. Sources brutes hors du dépôt : `~/Documents/DEV/soho-data`.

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
| SO4 | cible, carte, voyage, HUD, équipage, TARS, `__bh.soho`, réglage | **fait**, console de l'équipage comprise |
| SO5 | les données à la date : relais Helioviewer, CME, particules, comètes | **fait** : données embarquées, et l'image de SOHO la plus proche de n'importe quelle date (« Le Soleil ce jour-là », demandée à Helioviewer) |
| SO6 | l'œil de SOHO : EIT et LASCO posés dans le ciel du jeu, à leur taille | **fait** dans les chapitres |
| SO7 | la visite : le moteur des chapitres, la caméra, la voix, les fiches des instruments | **fait** (10 chapitres, 40 plans) , l'étage Centaur sous la sonde jusqu'à la séparation |
| SO8 | preuves, e2e, coûts, documentation, fusion | explorateur SOHO-1…9, mutation 90,7 %, e2e `soho` **faits** ; fusion : à décider |
| SO9 | le lancement (Atlas IIAS, LC-36B) | **fait** : montée, fusée, pas de tir, flammes, son, chapitre (§ 4.5) ; coût A/B à mesurer |

**Gain maximal en performance** : aucun, le lot ajoute du contenu. Plafond visé : 0 ms loin de SOHO (rien sur le GPU), ≤ 1,5 ms
en gros plan sur le M1 Max.

## 4. SO9 — le lancement : ce que l'on reprend de la navette

Analyse du 25 décembre 2026, sur `feat/navette` à `3f7b4a6a1` (lots N5 à N6e ; N6f, les abandons, ne nous concerne pas). **Le 27 décembre,
Sam a demandé de commencer ce qui n'en dépend pas** ; la navette est entrée dans `main` le même jour (`f4a45c5cf`). État par lot : § 4.5.

### 4.1. Le lancement réel d'AC-121

Source principale : *Atlas Mission Planner's Guide*, révision 3 (DTIC ADA258845, public), copié dans `~/Documents/DEV/soho-data/atlas`.
Les pages citées ont été lues sur l'image, le texte numérisé étant abîmé.

| Fait | Valeur | Source |
|---|---|---|
| Décollage | 2 déc. 1995, 08:08:00,859 UTC, 3 h 08 du matin à Cap Canaveral, après un arrêt du compte, juste avant la fin de la fenêtre | Short & Behuncik 1996 |
| Ciel | nuit noire : Soleil à −49,7°, Lune couchée (−3,7°) | calculé par le jeu |
| Premier étage | 3,05 × 24,9 m, 156,24 t d'ergols (kérosène et oxygène) ; bloc booster 1 841 kN, moteur central 269 kN | fig. 1-1 |
| Quatre Castor IVA | 11,3 × 1,02 m, 11,56 t, 433,6 kN, 53 s ; deux allumés au sol, deux en vol | § 1.2, fig. 1-1 |
| Centaur, coiffe | 3,05 × 10,05 m, 16,8 t ; grande coiffe de 4,19 × 12,22 m (supposée pour SOHO : à confirmer sur photo) | fig. 1-1 |
| Montée | altitude, vitesse, accélération et pression dynamique de 0 à 400 s, propres à l'IIAS | fig. 2-22 |
| Pas 36B | plan du complexe ; tour mobile de 209 pieds, dix-neuf niveaux ; tour ombilicale d'environ 185 pieds (cote peu lisible), quinze niveaux, ses deux bras et le conduit d'air de la coiffe | fig. 5-8 à 5-10 |

Séquence type de l'IIAS (table 2-2, mission vers l'orbite de transfert géostationnaire), en secondes : Castor 1 et 2 allumés −0,5 ; éteints
54,1 ; Castor 3 et 4 allumés 57,5 ; première paire larguée 88,1 ; seconde éteinte 112,1, larguée 114,1 ; bloc booster éteint 167,9 (à 5,2 g),
largué 171,0 ; coiffe 220,6 ; moteur central éteint 277,4 ; séparation 279,4 ; Centaur allumé 290,4, éteint 567,5. **Pour SOHO, seule la
dernière est connue** : 652,96 s. Les autres resteront « séquence type » à l'écran ; le vrai rapport (ATS-96-008) n'est pas public à ma connaissance.

> **Corrigé le 27 décembre.** Les 652,96 s n'étaient pas une donnée du vol : elles venaient de mon propre calcul (l'injection moins 74 minutes
> arrondies). En revanche, **le film de la NASA donne de vraies heures d'AC-121**, à une demi-seconde près : la lumière des moteurs et la télémétrie
> lue à voix haute.
>
> | Fait (secondes après le décollage) | Vol réel (film) | Séquence type | Calculé |
> |---|---|---|---|
> | Première paire de Castor éteinte | 55,7 à 58 | 54,1 | — |
> | Seconde paire allumée | 61,6 | 57,5 | — |
> | Première paire larguée | 75,1 | 88,1 | — |
> | Seconde paire éteinte, puis larguée | 117,5 à 119,5 ; 121,8 | 112,1 ; 114,1 | — |
> | Bloc booster éteint (5,2 g) | — | 167,9 | 167,8 |
> | Coiffe | — | 220,6 | reprise de la séquence type |
> | Moteur central éteint, Centaur allumé | — | 277,4 ; 290,4 | 279,7 ; 292,7 |
> | Centaur éteint, en orbite | « environ 10 min » | 567,5 | 568,7 |
>
> La montée calculée passe par les chiffres lus en direct : à T+81 s, « 9 miles, 1 249 mph » ; à T+118 s, « 22 miles d'altitude, 22 miles de distance »
> (`tests/soho-atlas.test.ts`). Photos : la coiffe est bien la grande (4,2 m), l'écusson SOHO mesure 3,07 m de côté, sur deux faces opposées.
> Le pas : 28,46834° N, 80,54102° O, à 5 m près (photo aérienne NAIP de 2010 contre la figure 5-8) ; ses flammes sortent vers 28° (nord-nord-est).

### 4.2. Ce qui se reprend

| Brique de la navette | Pour l'Atlas |
|---|---|
| `scripts/launch/kit.ts` : poutrelles, treillis, planchers, escaliers, tuyaux, occlusion cuite ; matériaux `padMat` | tel quel, pour les deux tours, le massif et les réservoirs du 36B |
| `launch/sites.ts` : repère du pas, WGS84 et géoïde ; terrain aplani, bâtiments d'aujourd'hui masqués (`padMaskRings`) | tel quel, un site de plus ; indispensable, le 36 est aujourd'hui le pas de New Glenn |
| `launch/sequence.ts` : compte fait d'événements, chaque véhicule apporte sa liste | le moteur tel quel ; `PadCue` et `PadPose` (tour tournante, bras d'équipage, coiffe d'évent) sont ceux de la navette : à ouvrir |
| `launch/fx.ts`, `fx-renderer.ts` : fumée volumique, traînée au vent, eau, lumière des flammes sur le pas, les nuages et la mer | le cœur tel quel ; **flammes à refaire** (4.3) |
| `launch/sound.ts` : le son en retard, son Doppler, les détonations | tel quel |
| `launch/cameras.ts` : `track`, `still`, `air`, `aboard`, `column`, coupes sur l'horloge | la méthode et les constructeurs ; `MIDDLE`, `SIZE` et la liste sont ceux de la navette |
| `flameExposure`, projecteurs `FLOODS` | tel quel : notre lancement est de nuit, c'est leur cas le plus dur, déjà réglé |
| `shuttle/ascent.ts` : `us76`, `cutoffFor`, `flyAhead`, `steer` | la méthode de guidage pour le Centaur, moteurs et masses en paramètre |
| Critères du § 4 bis, preuves PAD-1 à PAD-9, e2e du son mesuré en temps réel | le même niveau d'exigence |

### 4.3. Ce qui ne convient pas en l'état

1. **Le véhicule est la navette partout.** `launchcine.ts` (l. 64, 109), `launchfx.ts` (l. 33), `launchpad.ts` et les preuves lisent
   `fleet.active === "shuttle"`, `fleet.stack` et `c.ascent`. Il faut une couture : un objet « lancement » qui donne le site, la pose du véhicule,
   ses tuyères et leur niveau, ses pièces, ses caméras, son compte. La navette en devient la première réalisation, sans changer d'un pixel.
2. **La navette se pilote, SOHO se regarde.** Pas de `padPlace`, de pilote, de carburant ni de sauvegarde pour l'Atlas : sa place est une
   fonction pure de la date, comme la sonde. La visite se met en pause, recule et saute d'un plan à l'autre.
3. **Les effets avancent, ils ne se placent pas à une date.** Essayé hors du jeu, sur leur `LaunchFx`, avec deux boosters fictifs : rejoué par pas de
   0,1 s, le nuage de T+60 s se refait en 5 ms, son centre à 1 m et sa masse à 0,6 % de la version jouée à 60 images/s ; deux passages identiques donnent
   exactement le même. À chaque saut, il suffit donc de repartir de T−20 s, à pas fixe.
4. **Il n'y a pas de flamme de kérosène.** `srb` est un solide de 12 MN long de 105 m, `ssme` un moteur à hydrogène presque transparent. L'Atlas
   demande une troisième sorte, orange, lumineuse, avec sa suie, et des solides à l'échelle (un Castor pousse 28 fois moins). `flameShape`, `flameLight` et
   le partage « trois moteurs, deux boosters » (`exhaust`) prennent la taille en constante : à lire de la tuyère.
5. **La sortie des gaz est celle du pas 39.** `PadFlow` est bien une donnée, mais `mist` lit la fosse du 39 et `lights` suppose les orifices en
   positions 1 et 2. Le 36B n'a ni plate-forme mobile ni longue fosse : un massif et un déflecteur (« flame bucket »).
6. **Les détonations et les pièces larguées** sont celles de la navette : ajouter les quatre Castor, le bloc booster, les deux demi-coiffes, l'étage Atlas.

### 4.4. Le raccord avec l'orbite d'attente

**Fait le 27 décembre.** L'orbite d'attente de la première version passait à 134 km du pas : elle supposait une poussée sans composante
latérale. La direction de la poussée est maintenant résolue pour que le plan passe par le pas au décollage, et l'instant de la coupure pour que la
fusée arrive sur l'orbite là où l'orbite l'attend (écart nul). La poussée est de 8,5° sur le côté et tourne le plan de 3,0° ; la vitesse gagnée ne
change presque pas (3,174 km/s au lieu de 3,184), l'orbite de transfert reste celle de JPL Horizons. Orbite d'attente : 174 × 182 km, 29,9°.

La NASA écrit « environ » 10 min de montée, 74 min de vol libre, 118 s de poussée et 35 min jusqu'à la séparation. Le calcul donne 9,5 min, 75,8 min,
118 s et 35,2 min. L'écart de 1,8 min sur le vol libre reste inexpliqué ; les quatre chiffres arrondis de la source ne s'additionnent pas exactement.

### 4.5. Découpage

| Lot | Contenu | Preuve |
|---|---|---|
| SO9a **(fait)** | l'Atlas en calcul pur : poussées, masses, séquence, montée jusqu'à l'orbite d'attente, `rocketAt(date)` | la figure 2-22 rejouée ; T/P de 1,3 au départ, 5,2 g à l'arrêt du bloc booster ; raccord sans saut avec la sonde |
| SO9b **(fait autrement)** | pas de couture générale : `controller/soho-pad.ts` donne à `sim.ts` les mêmes trois choses que la navette (pièces, projecteurs, effets), à sa place, pendant la visite | effets de la navette : même empreinte avant et après |
| SO9c **(fait)** | l'Atlas IIAS (`build-atlas-model.ts`) et le pas 36B (`build-lc36.ts`, `soho/pad36.ts`) ; la base de la fusée remontée de 1,5 m : les bras de la tour la touchent aux mêmes endroits que sur les photos | cotes contre le guide (`tests/soho-launch.test.ts`) ; captures de nuit |
| SO9d **(fait, coût à mesurer)** | flamme de kérosène, solides à l'échelle, allumage en vol, largages, nuage du 36B | captures ; coût mesuré, au plus le leur (0,8 à 3,7 ms sur M1 Max) |
| SO9e **(fait)** | le chapitre « Le lancement » : plans, voix, compte, son en retard, saut et pause | e2e filmé, du compte à l'orbite ; invariants SOHO-10 et suivants |
| SO9d, SO9e : coût mesuré | kerr-mini, 1920 × 1080, 27 déc. 2026, `probes/soho-rocket` `-t cost:` (ABBA, image entière) : 16 à 23 ms par image. Effets : 1,9 ms à l'allumage, 3,2 du large, 3,3 à T+72 s ; pas de tir : 1,3 à l'allumage, 2,2 du large. Les écarts sous 16,7 ms, l'écran du mini, ne se voient pas. M1 Max : non mesuré | |
| SO9f | documentation, coûts, preuves complètes | `check:explore`, mutation |

Tout ce qu'il fallait trouver avant SO9c l'est : voir l'encadré du § 4.1.

### 4.6. La fusion

Essai à blanc de `feat/soho` avec `feat/navette` : neuf fichiers en conflit, dont six de documentation ou de résultats ; les trois autres sont
`src/verify/explorers.ts` et les deux fichiers des vignettes. **Les deux branches ont réparé le même générateur de vignettes** : garder une seule
version. La navette se fusionne en un seul commit (ses anciens commits portent un fichier GPL v3) : ne jamais fusionner `feat/navette` ici, attendre `main`.
