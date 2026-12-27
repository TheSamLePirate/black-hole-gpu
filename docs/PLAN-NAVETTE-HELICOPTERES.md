# Plan navette spatiale et hélicoptères (25 décembre 2026)

**Mode normal · branche `feat/navette` (partie de `main` à `0e2dcb8e6`) · état : §6.**

Deux nouvelles sortes d'appareils pilotables, au niveau de l'A320 : le modèle, le vol, le poste entier cliquable, les écrans, les
systèmes, les autopilotes, le son, la preuve. D'abord la navette spatiale, puis le H145, puis l'EC130.

## 1. Décisions de Sam (25 déc. 2026)

| # | Décision |
|---|---|
| NH-S1 | **La navette d'abord**, les hélicoptères ensuite. |
| NH-S2 | **Mission complète** : pas de tir, boosters, réservoir, orbite, soute et bras, amarrage à l'ISS, rentrée, plané, piste. Livrée par étapes jouables. |
| NH-S3 | **H145, puis EC130**, sur la même physique de rotor. Bluebird, cité au départ, est un aéroglisseur antigravité de fiction (`flight-model` « ufo ») : écarté. |
| NH-S5 | **Un poste de pilotage complet et interactif pour chaque appareil** : la navette (N7 à N9), le H145 et l'EC130 (H4, H8). Confirmé le 25 déc. |
| NH-S4 | **Mode normal, e2e de nouveau permis sur le M1 Max** (la pause du 25 déc. 00:15 est levée). kerr-mini est inaccessible : ses mesures attendent. |
| NH-S6 | **Le pas de tir au niveau AAA et réutilisable** pour les futures fusées : un kit de construction, un compte à rebours et des plates-formes communs, une définition par pas (25 déc.). |
| NH-S7 | **Le décollage doit être réaliste, avec des effets spectaculaires : une cinématique AAA** (25 déc.). C'est un critère de N6 : voir §4 bis. |
| NH-S8 | **La navette est fusionnée dans `main` avant les hélicoptères** (27 déc.), en un seul commit : l'ancien commit `307961f03` contient la table sous GPL v3, la branche ne se pousse jamais telle quelle. **Avancée au soir du 27 déc.** : la session SOHO attend le pas de tir, les flammes et les caméras ; la navette est fusionnée après N29, les commandes restantes du poste (N30 et suivants) arrivent ensuite par petits lots. |
| NH-S9 | **Quand la navette est finie, un film documentaire et promotionnel « parfait » sur la navette, ses lancements et ses missions** (27 déc.), rendu sur kerr-mini ; voir [PLAN-VIDEOS-PROMO](PLAN-VIDEOS-PROMO.md), « Le film de la navette ». **Pendant ce temps, le plan continue sur le M1 Max** : H0 à H7 (H145), puis H8 (EC130). |

## 2. Sources

Hors du dépôt, dans `~/Documents/DEV/fg-appareils/sources/` ; `outils/fgaddon.ts` les télécharge depuis FGAddon.

| Source | Révision | Ce qu'on en prend |
|---|---|---|
| `SpaceShuttle` (FGAddon) | r19798 | l'orbiteur, sa texture de 16 384 × 8 192, le poste (`cockpit.ac` 595 619 triangles, `cockpit-detailed.ac` 412 224), 864 zones cliquables déclarées, l'aérodynamique JSBSim (222 tables et fonctions, d'après les données Rockwell), SSME/SRB/OMS/44 RCS, les écrans MEDS et DPS, les lois du DAP, le guidage TAEM et de rentrée |
| `nasa/NASA-3D-Resources` | 25 déc. 2026 | le réservoir externe, les boosters, l'anneau d'amarrage ODS, trois photos des panneaux du poste de Discovery. « Free and without copyright » (son README) |
| `ec145-archive` (H145) | `a5533a6` | modèle, écrans Helionix, treuil, 514 zones cliquables |
| `ec130` (FGAddon) | r21724 | modèle (162 262 triangles dehors, 121 814 dedans), VEMD |

Le vol des hélicoptères est en YASim : une configuration, pas des tables. **La physique du rotor est à écrire chez nous.**

### Licences

- `shuttle.xml`, les moteurs et les tuyères de la navette se disent **GPL v3 ou ultérieure** ; l'A320 et le H145, **GPL v2**.
  Chaque appareil garde donc son dossier d'assets, sa licence et ses crédits, et **aucun fichier v3 n'est repris** (§5).
- Les textures photo du poste viennent des panoramas de Jon Brack, sans licence déclarée dans `AUTHORS` : **elles ne sont pas
  reprises**. Le poste est repeint depuis des photos NASA et nos propres gravures (le texte des panneaux est du texte, pas une photo).
- Le modèle du poste est de Chris Kuhn « with permission », la texture extérieure de Wolf (SSU) « with approval » : crédités.
- L'archive du H145 dit que la publication d'origine n'avait pas de texte de licence ; ses fichiers `-set.xml` déclarent « GPL v2 ».

## 3. Architecture

- **`shuttle` est un vaisseau** (`SpacecraftId`), comme le Ranger : il vit dans la flotte, s'amarre, vole dans le vide et plane dans
  l'air (`isPlane`). Il n'entre pas dans `isAircraft` : pas de turbosoufflante, pas de départ à une piste quelconque.
- **Le pas de tir et l'empilage sont un état de l'appareil** (`src/shuttle/stack.ts`, pur) : `pad → boost → core → orbiter`. Lui
  seul décide de la masse, du centre de masse, de l'inertie, de la poussée et de ce qui est dessiné. Le rendu, le vol, le HUD et le
  réseau le lisent.
- **Un seul lecteur d'animations et de commandes** : `src/a320/rig.ts`, `deck.ts`, `deckpick.ts`, `deckctl.ts` rejouent déjà les
  fichiers de FlightGear. Ce qui est générique en sort vers `src/fg/` au premier second utilisateur ; l'A320 reste identique au bit près.
- **Le vol** : `VesselAero.model = "shuttle"`, les mesures en soufflerie de la NASA (`scripts/shuttle/wind-tunnel.txt`), ≈ 1 µs l'évaluation.
- **Le rendu** : sa famille de pipeline (`ship.ts` `Family`), ses matériaux et rien d'autre, comme l'A320 depuis le 24 déc. ;
  élagage par champ (`ShipCull`), niveaux de détail pour les vues lointaines. Près du sol, raster seulement.
- **La Terre est WGS84** : le pas de tir 39A se place par latitude, longitude et hauteur géodésiques.

### Budgets (objectifs, pas des résultats)

| Poste | Objectif | Référence mesurée |
|---|---|---|
| Orbiteur vu de dehors | ≤ l'A320 dans la même vue | A320 16,3 ms l'image (M1 Max, 24 déc.) |
| Poste de la navette | ≤ le poste de l'A320 | A320 12,9 ms l'image (M1 Max, 24 déc.) |
| Assets de la navette | ≤ 45 Mo en LFS, aucun fichier > 8 Mo hors LFS | — |

## 4. Étapes

### Navette

| # | Étape | Fini quand |
|---|---|---|
| N0 | **L'appareil dans le jeu** : `VesselId`, fiche, flotte, menus, réseau, Crew, TARS, graphes | on choisit la navette partout où l'on choisit le Ranger ; les autres appareils inchangés |
| N1 | **L'orbiteur** : modèle, train, gouvernes, volet de corps, aérofreins, portes de soute, tuyères ; silhouette lissée ; textures | vu en jeu de dehors, chaque pièce animée par un test |
| N2 | **Le plané** : aérodynamique JSBSim, train, parachute, freins | finesse et vitesses comparées aux tables ; posé à Edwards et au KSC |
| N3 | **La rentrée** : bouclier, plasma, guidage de rentrée, TAEM, cône d'alignement (HAC), autoland | de l'orbite à la piste en automatique, puis à la main |
| N4 | **La propulsion** : SSME, OMS, 44 RCS, ergols par réservoir, DAP | delta-v OMS mesuré ; tenue d'attitude |
| N5 | **Le pas de tir** : 39A, réservoir, boosters, tour, compte à rebours | la pile debout, vue en jeu |
| N6 | **L'ascension** : largages, régulation, guidage explicite (PEG), abandons RTLS / TAL / ATO | orbite atteinte à l'altitude demandée |
| N7 | **Le poste** : géométrie allégée, textures refaites, éclairage | vu en jeu, coût mesuré |
| N8 | **Les commandes** : zones cliquables reliées au jeu | chaque zone agit, ou dit qu'elle est inopérante |
| N9 | **Les écrans** : 11 MDU (MEDS), DPS et clavier, HUD | les pages d'ascension, d'orbite et de rentrée vivantes |
| N10 | **Les systèmes** : piles à combustible, APU et hydraulique, thermique, ECLSS, pannes, alarmes | démarrage et pannes prouvés par explorateur |
| N11 | **La soute** : portes, radiateurs, bras (RMS), charges utiles, Hubble | une charge saisie et déployée |
| N12 | **L'ISS** : ODS, rendez-vous, amarrage | amarrée à la main et en automatique |
| N13 | **Son, effets** : SSME, SRB, fumée, onde, plasma | par la table de mixage unique |
| N14 | **École, missions, équipage, cours** : leçons, missions, postes Crew, VOL-VAISSEAUX, page illustrée | recettes revolées par leur e2e |

### Hélicoptères

| # | Étape | Fini quand |
|---|---|---|
| H0 | **La physique du rotor** (pure) : éléments de pale, flux induit, effet de sol, translation, anneau tourbillonnaire, autorotation, anticouple | **Fait le 27 déc. (UTC), en unitaire** (`src/heli/rotor.ts`, `h145.ts`, `trim.ts`, `tests/heli-rotor.test.ts`, 16 tests) — le H145 retenu est l'actuel, le D-3 (cinq pales, Ø 10,80 m, 3 800 kg). À 3 800 kg : plafond en stationnaire à 250 m près des 2 729 m publiés hors effet de sol, à 350 m près des 3 807 m dans l'effet de sol ; 241 km/h pour 73 % de couple (74 % en continu) ; autorotation vers 10 m/s de descente à 120 km/h. Repris de la famille BK117, sans source pour le D-3 : corde, vrillage et raideur des pales, inerties, traînée du fuselage, pertes d'installation des moteurs (réglées sur les chiffres ci-dessus) |
| H1 | **Le H145** : modèle, rotor, patins, livrée maison | **Fait le 27 déc. (UTC)** : 56 647 triangles, rotor à cinq pales du D-3 et Fenestron refaits, flou de rotation, livrée « Kerr » F-HKER (`assets/h145/`, `scripts/build-h145.py`) ; vu en jeu au sol, en stationnaire, en croisière, en virage (`tests/e2e/heli.e2e.test.ts`) |
| H2 | **Les commandes** : collectif, cyclique, palonnier, manette et HOTAS, aides réglables | **Fait le 27 déc. (UTC)** : quatre niveaux d'aide ; stationnaire tenu à moins de 60 cm dans le jeu (clavier), à quelques centimètres dans les tests ; manette et HOTAS en unitaire, pas encore essayés avec un vrai matériel ; le son du rotor, les alertes, le réseau, `__bh.heli`, TARS ; cours : [VOL-HELICOPTERES](VOL-HELICOPTERES.md) ; explorateur HELI-1…8 |
| H3 | **L'autopilote 4 axes** : maintien d'attitude, stationnaire, altitude, approche | **Fait le 27 déc. (UTC)** : cap, vitesse, altitude, montée, hauteur radio, chacun sur son axe ; décollage, vol vers un lieu, plan de vol, pose, tout seul, à 60 m au-dessus du relief ; couple et régime du rotor protégés ; la main reprend l'axe qu'elle touche. Clavier, manette, `__bh.heli`, TARS ; HELI-9, HELI-10 ; e2e `heli` étapes 6 et 7 |
| H4 | **Le poste** et ses écrans Helionix, cliquables | **Fait le 27 déc. (UTC)** : panneau, plafonnier, console, manches, 182 commandes qui agissent toutes (`tests/heli-systems.test.ts`) ; six écrans vivants : page de vol, page appareil, deux cartes au relief coloré par la hauteur, instrument de secours, deux navigateurs tactiles ; ses circuits (batterie, génératrices, carburant, hydraulique, voyants) tenus par ses interrupteurs ; HELI-11 ; e2e `heli-deck` aux vrais clics, de jour, sans courant, de nuit |
| H5 | **Systèmes, pannes, treuil, projecteur** | explorateur |
| H6 | **Se poser partout** : toits, héliports, navires, pentes | contacts prouvés sur bâtiment et pont |
| H7 | **Secours, école, équipage** | recettes revolées |
| H8 | **L'EC130** sur les mêmes modules | aucune physique dupliquée |

Chaque étape : tests unitaires, explorateur ou invariant avec ses deux témoins, e2e ciblé, capture montrée à Sam, références du code
tenues, journal, commit et push.

## 4 bis. Le décollage, critères de N6 (NH-S7)

Ce qui se passe, dans l'ordre et aux temps réels ; chaque ligne se juge en jeu, de jour, de nuit et au crépuscule.

| Temps | À l'image et au son |
|---|---|
| T−16 s | l'eau : les canalisations, les six « rainbirds » sur la plate-forme, les nappes dans les trous et la tranchée |
| T−10 s | les gerbes d'étincelles sous les tuyères |
| T−6,6 s | les trois moteurs, un par un : flamme orange puis bleue transparente, disques de Mach ; la vapeur jaillit de la tranchée au **sud** ; la pile s'incline (« twang ») et revient |
| T0 | les boosters : lumière blanche qui éclaire tout le pas et les nuages ; les boulons ; le nuage de fumée au **nord** ; la ligne d'évent qui tombe ; les débris de glace |
| T+0 à T+10 s | la colonne qui s'étire sous elle, l'ombre du panache, le roulis à 128 m, le pas noyé dans la fumée, l'herbe et l'eau couchées |
| ensuite | le panache volumique qui dérive au vent réel, les anneaux de condensation à Mach 1, la séparation des boosters, l'extinction, le largage du réservoir |

- **Les caméras** : un réalisateur propre au lancement (bas de la tour, tranchée, bras d'accès, plage à 5 km au téléobjectif, hélicoptère, caméra du réservoir,
  cockpit), ses coupes calées sur le compte, la secousse, et une vue libre à tout moment. Il suit les règles de [CAMERA](CAMERA.md).
- **Le son** : il arrive à son heure selon la distance (15 s à 5 km), les graves, le crépitement des boosters ; le compte en voix.
- **Le vol reste vrai** : poussées, masses et trajectoire de la vraie montée ; les effets n'inventent pas une dynamique.
- **Le budget** : écrit avant de commencer, mesuré à chaque lot ; la fumée est volumique et demi-résolution d'abord.

**Découpage de N6** (écrit le 25 déc., avant de coder)

| Lot | Contenu | Preuve |
|---|---|---|
| N6a | la montée, en calcul pur : poussée des boosters seconde par seconde, moteurs principaux de 67 à 109 %, masses, traînée, guidage du premier étage puis guidage explicite, limite à 3 g | la trajectoire de la NASA (NTRS 19770021271, tableau 1A : 62 instants jusqu'à la séparation, puis l'extinction à 478 s, 115,7 km, 7,41 km/s) |
| N6b | la montée dans le jeu : le compte va jusqu'à T0, les plots lâchent, séparations, réservoir largué, mise en orbite par les OMS ; abandons ; un joueur peut la piloter à la main | explorateur, e2e jusqu'à l'orbite |
| N6c | le feu et la fumée : flammes des trois moteurs et des boosters, leur lumière sur le pas, le panache volumique au vent, la colonne qui reste | captures jour, crépuscule, nuit ; coût mesuré |
| N6d | l'eau, les étincelles, la vapeur de la tranchée, le balancement de la pile à l'allumage, la glace qui tombe | captures ; coût mesuré |
| N6e | les caméras de lancement et le son qui arrive en retard | e2e filmé, du compte à la séparation |
| N6f | les abandons (sortis de N6b le 25 déc.) : un moteur perdu, et selon l'instant le retour au pas (RTLS), la traversée de l'Atlantique (TAL) ou l'orbite basse (ATO) | un vol de chaque, sans écran et en jeu |

- **Budget proposé** : au plus 6 ms de GPU de plus sur M1 Max au pire moment (le pas noyé dans la fumée, vu à 200 m), 3 ms en vol vu de loin, 0 hors d'un lancement. Un
  objectif, pas une mesure.
- **Une seule fumée pour tous** : les effets se décrivent par des sources (place, débit, température, direction), comme le pas par ses pièces ; une autre fusée apporte les siennes.

## 5. Questions ouvertes

- **GPL v2 et GPL v3 : réglé le 25 déc.** L'A320 est en **v2 seulement** (son `README.copyright.md` : « under the terms of version 2 »),
  `shuttle.xml` en **v3 ou ultérieure** : pas réunissables dans un même programme distribué. Les tables qui en venaient ont été refaites depuis les
  essais de la NASA (domaine public), sur décision de Sam ; il ne reste aucun fichier v3 dans la branche. **Mais ses anciens commits le contiennent**
  (`307961f03`) : à la fusion, un seul commit réuni (squash), et ne pas pousser la branche telle quelle. À ne pas reprendre non plus :
  `Engines/*.xml` de la navette (v3), pour N4 et N6.
- **Le logo de la NASA et le nom d'un orbiteur réel** sont dans la texture source. Livrée maison par défaut proposée, la livrée
  historique en option, comme pour l'A320.
- **kerr-mini** : aucun coût n'y est mesurable pour l'instant.

## 6. État

| Étape | État |
|---|---|
| Plan, sources | écrits le 25 déc. 2026 |
| N0 | fait : flotte, fiche, réglages, réseau, équipage, TARS, graphes, écran-titre « En vaisseau » (fiche, plateau tournant, scène) |
| N1 | en grande partie : l'orbiteur en jeu, de dehors, en orbite et sur la piste (`shuttle.e2e`, `tests/shuttle-rig.test.ts`). Coût mesuré le 25 déc. (M1 Max) : égal à l'A320 à 55 m, 5 ms de moins à 28 m. **Reste** : la livrée maison |
| N2 | en grande partie (25 déc.) : aérodynamique des essais NASA, aérofrein, volet de corps, cône d'alignement, finale à 20°, parachute dessiné, portes de soute. Six planés de test posés (Edwards, KSC), un en jeu (`shuttle.e2e`). La fumée des pneus : N17 |
| N3 | fait (25 déc.) : le vrai guidage de rentrée (NASA TM-81093), la désorbitation planifiée avec lui, les virages en S, la reprise par le guidage terminal, l'aérofrein à son programme ; de l'orbite à la piste en automatique et à la main (`tests/shuttle-return.test.ts`), dans le jeu (`shuttle.e2e`, « return »). La lueur du plasma, trop blanche, est refaite en N13 |
| N4 | fait pour l'orbite et la rentrée (25 déc.) : les 2 moteurs OMS et les 44 propulseurs RCS aux forces, places et tables de choix de la NASA (NTRS 19790003966) ; cinq réservoirs, 42 vannes, alimentation croisée ; pilote automatique orbital (A et B, principaux, arrière, verniers, impulsions, étoiles ou horizon) ; panneaux C3, L2, O3, O7, O8, page RCS, « ITEM n EXEC » ; panaches à leur vraie place. La rentrée ne dispose plus que de ses vrais propulseurs. **Reste** : les SSME (avec la montée, N6), la purge des ergols avant, les cadrans de quantité d'O3, la température des ergols |
| N5 | **le pas de tir en jeu** (25 déc.) : 39A et 39B, 10 pièces, 89 000 triangles, 1,3 Mo, tracés aux cotes de la NASA sur la butte relevée au lidar ; la pile debout, tenue sur ses plots moteurs à fond ; tour tournante, bras d'accès, coiffe et bras d'évent mobiles ; compte à rebours de T−9 min à T−31 s (lancé, arrêté, repris, remis au départ) ; projecteurs de nuit ; carte du pas, roue, scène « Atlantis, 8 juillet 2011 », TARS (`launch_pad`), `__bh.game.pad` ; preuve `launchpad-explore` (PAD-1 à PAD-6). La navette reste droite sur ses plots quand l'heure change ; les bâtiments d'aujourd'hui sont masqués dès le chargement. Coût du pas : 1,4 à 3,3 ms de GPU selon la série (M1 Max, passages alternés). La lumière des projecteurs sur le sol autour de la butte : N16. **Reste** : la collision d'un appareil avec les tours, les sons du pas avant l'allumage |
| N6a | fait en calcul pur (25 déc.), pas encore dans le jeu : `src/shuttle/ascent.ts`, ses tables tirées de la trajectoire de référence de la NASA (NTRS 19770021271). Rejouée : sous les boosters, au plus 0,7 km et 7 m/s d'écart ; extinction à 478,8 s contre 478,2, 156,6 t contre 156 ; pression maximale 30,7 kPa ; jamais plus de 3 g. Trois orbites (230, 350 et 560 km) atteintes à 20 m près de la hauteur voulue ; un moteur perdu à 330 s, l'orbite est tenue. **Estimé** : la traînée, déduite de cette trajectoire ; masse d'un booster vide ; atmosphère standard, sans vent |
| N6b | **la montée est dans le jeu** (25 déc.) : allumage à T−6,6 s, plots lâchés à T0, roulis, boosters largués à 2 min 04, guidage jusqu'à l'extinction, réservoir largué, orbite arrondie par les OMS (abandons : N6f) ; carte de vol, fiche du pilote automatique, voix du contrôle de tir et de Houston ; pilotage à la main, sauvegarde en pleine montée ; TARS, `__bh.game.pad`. Preuves : `tests/shuttle-launch-flight.test.ts`, `launchpad-explore` (PAD-1 à PAD-7), `shuttle-launch.e2e` |
| N6c, N6d | **le feu, la fumée et l'eau sont dans le jeu** (25 déc.) : flammes des boosters et des trois moteurs, nuage volumique au nord et au sud du pas, colonne qui dérive au vent du jour, traînée large en air mince ; eau, étincelles, glace, vapeur ; pile qui penche de 65 cm à l'allumage ; lumière des flammes sur la fumée, le pas, le sol et la mer, exposition accordée de nuit. Preuves : `tests/launch-fx.test.ts`, `launchpad-explore` (PAD-8), `launch-fx.e2e` de jour et de nuit. **Coût** (M1 Max) : 0,8 à 2,5 ms près du pas, 3,7 ms pour la colonne vue de la mer, au-dessus des 3 ms visés. L'anneau de Mach 1, la lumière sur les nuages et les moteurs de séparation sont venus avec N6e. **Reste** : l'herbe couchée ; le crépuscule vu en captures seulement |
| N6e | **le lancement est filmé et s'entend comme là-bas** (25 déc.) : vingt caméras qui se succèdent sur l'horloge, de la carte, de la roue ou par TARS ; le son en retard de son trajet (14 s depuis la plage), d'où il a été fait, avec son Doppler, et l'image qui tremble à son arrivée ; anneaux de vapeur à Mach 1 ; nuages du ciel éclairés par les flammes ; moteurs de séparation des boosters. Preuves : `tests/launch-cine.test.ts`, `launchpad-explore` (PAD-9), `sound-explore`, `launch-cameras.e2e` (le son mesuré en temps réel sur le graphe de Chrome). **Coût** (M1 Max) : 1,0 ms pour l'anneau, 1,5 ms pour les nuages, 3,5 ms au pire. **Reste** : les bruits du pas avant l'allumage (vannes, ventilation) |
| N6f | **les trois abandons se volent jusqu'au bout** (26 déc.) : un moteur perdu (carte, roue, TARS, `__bh`, boutons du poste) ; le retour à Kennedy avec son demi-tour moteurs allumés, la traversée vers Saragosse, Morón ou Istres, l'orbite basse ; le guidage choisit, l'équipage peut décider autrement ; fenêtres recalculées toutes les 2 s et annoncées par Houston ; sauvegarde en plein abandon. Équations du jeu, volées d'avance comme celles de la montée ; chute cassée à 2 g dans `entry-law.ts`. Preuves : `tests/shuttle-aborts.test.ts`, `tests/shuttle-aborts-landing.test.ts` (trois vols posés), `launchpad-explore` (PAD-10), `shuttle-aborts.e2e` (Kennedy et Saragosse). **Reste** : deux moteurs perdus (abandon improvisé, sauts en parachute), le retour après une orbite (AOA), la purge des ergols avant le plané ; un retour piloté entièrement à la main n'a pas été volé |
| N10 | **les systèmes sont dans le jeu** (26 déc.) : trois piles à combustible, bus et couplages, trois APU et leur hydraulique, boucles d'eau et de fréon, radiateurs, évaporateur, ammoniac, cabine, réchauffeurs, portes du ventre, détection de fumée ; voyants et alarme générale ; cinq pannes nouvelles, chacune réparable par sa liste ou par les vrais interrupteurs ; mécanicien de bord (réglage) qui place les interrupteurs phase par phase ; sept pages de calculateur (66, 67, 68, 78, 79, 86, 88) et les écrans OMS/MPS et HYD/APU aux vraies valeurs ; sauvegarde, TARS, tablette, consoles. Preuves : `tests/shuttle-systems.test.ts`, `tests/shuttle-systems-flight.test.ts`, `orbiter-explore` (ORB-1 à ORB-8), `shuttle-systems.e2e`. **Reste** : le blocage hydraulique des moteurs, les calculateurs (GPC) et leurs pannes, l'antenne Ku dessinée avec sa position (N11) |
| N7 | fait (25 déc.) : le poste complet (454 000 triangles), ses panneaux redessinés, sa lumière de jour et de nuit. Coût (M1 Max) : 22,4 ms contre 35,3 dans l'A320 au siège. Les photos des panneaux de FlightGear, sans licence, ne sont ni livrées ni lues. Jours entre les panneaux bouchés avec N16 |
| N16 | **finitions** (26 déc.) : plus aucun jour entre les panneaux du poste ; la soute fermée est noire vue des hublots arrière ; de nuit, les projecteurs du pas de tir éclairent aussi l'herbe et le décor autour (1,0 ms, rien le jour) ; Hubble lâché ne se traverse plus, il recule et tourne ; « AU PLUS PRÈS » en français sur la cible. Preuves : `shuttle-deck`, `shuttle-rig`, `shuttle-arm-flight` (trois collisions), `launch`, e2e `shuttle` et `launchpad` |
| N17 | **l'atterrissage** (26 déc.) : le guidage terminal n'hésite plus entre deux tours du cône (il s'écrasait 18 km avant Kennedy) et perd par un virage en S l'énergie que l'aérofrein ne peut pas prendre ; 219 planés sur 224 posés, contre 215, les cinq autres partis vraiment trop court. Fumée des pneus, tourbillons d'ailes, eau soulevée sur piste mouillée, souffle des APU à l'arrêt. Les touches affichées sont celles d'un planeur ; « Vaisseau posé » attend l'arrêt ; les annonces de hauteur portent le nom de l'appareil volé. Preuves : `shuttle-glide` (deux passations de plus), `shuttle-effects`, un atterrissage à Kennedy en jeu (0,5 m/s, 0,8 m de l'axe) |
| N18 | **l'atterrissage de nuit** (26 déc.) : la piste éclairée comme par la NASA — huit projecteurs au xénon derrière la navette, leur faisceau dans la brume, son ombre longue sur la piste, le parachute qui luit ; les deux jeux de PAPI de la pente raide (18 à 20°) et la barre rouge et la balle blanche de la pente douce, de jour aussi. La radio l'appelle Atlantis. Fausses annonces retirées : « Taux de chute ! » à chaque bon atterrissage, « Décollage » au rebond des roues. Coût : 1,1 ms (M1 Max), de nuit seulement. Preuves : `shuttle-runway`, `callouts`, `capcom`, e2e `shuttle-night` |
| N19 | **le poste plus lisible, la finale à son profil** (26 déc.) : le regard du commandant baissé de 4°, les écrans entiers en bas de l'image ; la carte du pilote automatique en haut à droite, plus devant eux. La courbe de finale, les portiques, l'écart et le PAPI du HUD étaient ceux du Ranger : la navette volait juste et la carte disait « Haut sur le profil » ; ils suivent ses pentes de 20 puis 1,5°. Les feux de piste ne se voient plus à travers le tableau de bord, dans tous les cockpits. Sortes de navires traduites sur leurs étiquettes. Preuves : `shuttle-runway`, e2e `shuttle` (sept parties) |
| N21 | **la télévision, les chronomètres et les compteurs du poste** (26 déc.) : quatorze vitres du poste étaient des rectangles blancs ou noirs. Les deux moniteurs du poste arrière montrent sept caméras (les quatre coins de la soute, le coude et le poignet du bras, l'axe du port), qui suivent la main, Hubble ou la station ; clic, boutons du panneau A3, TARS, `__bh`. Chronomètre de mission et d'événement (lancé par le compte à rebours, ou à la main sur le panneau C2), distance et vitesse du radar, position du bras, quantités d'ergols du panneau O3. Preuves : `shuttle-television`, `shuttle-deck`, e2e `shuttle-arm`, `shuttle-docking` ; image `n21-television.jpg`. **Reste** : le viseur optique (COAS), le panneau A7 de la télévision (ses boutons ne sont pas dans le modèle de FlightGear) |
| N24 | **deux moteurs perdus, et le saut de l'équipage** (26 déc.) : une deuxième panne ne finit plus la partie. La navette monte sur son dernier moteur, se remet sur le ventre, se tourne vers la côte, puis plane vers l'une des quinze pistes de secours de la NASA (de Myrtle Beach à Goose Bay, et les Bermudes) ; sur quatorze pannes doubles essayées entre T+200 s et T+347 s, treize finissent posées sur la piste. Sans piste à portée, les sept sautent : panneau, perche, combinaisons orange, parachutes, canots, bilan « Équipage sain et sauf ». ⇧⌫ deux fois, roue, TARS, `__bh`. Corrigés en chemin : un retour ou une traversée affichait en plus un rapport « mise en orbite » noté F, et toute mise en orbite de la navette était jugée sur une orbite visée de 0 km ; l'appareil quitté était dessiné une image en retard sur ceux qui en sortent (jusqu'à 19 m). Preuves : `shuttle-bailout`, `shuttle-aborts-landing`, `phase-reports`, e2e `shuttle-bailout` 4/4 ; images `n24-saut.jpg`, `n24-voile.jpg` |
| N25 | **le tour unique, et la bonne piste de l'autre côté** (26 déc.) : quatrième façon d'abandonner, comme la vraie (AOA) : la navette se met en orbite basse puis rentre dès son premier tour, à Edwards, White Sands ou Kennedy selon ce que sa route survole ; molette et bouton du poste, carte, roue, TARS, `__bh`. Corrigés en chemin : la rotation de la Terre était comptée 493 fois trop vite dans le choix de la piste d'une traversée, qui n'allait donc pas à la plus proche (Istres vers le nord, plus Saragosse ; Banjul et Dakar ajoutés pour un départ plein est) ; une rentrée demandée depuis une orbite sous 200 km ne freinait pas. **Trois défauts de tout le jeu, trouvés en se posant à White Sands dans la page** : le niveau d'une piste était remesuré sous les roues d'un appareil qui s'y posait (18 m plus bas, train cassé) ; l'arrondi suivait le sol sous l'appareil dès 1,5 km avant le seuil, trop bas quand la piste domine le terrain ; un lancement abandonné était noté comme une montée normale. Preuves : `shuttle-once-around` (3), `runway-held` (3), `shuttle-glide` (piste 33 m au-dessus du terrain), `phase-reports`, `shuttle-aborts-landing`, `launchpad-explore`, e2e `shuttle-aborts` 4/4 (Kennedy, Istres, White Sands) ; image `n25-tour.jpg`. **Cadence sur kerr-mini mesurée** : [couts-reglages](progress/reglages-machines/couts-reglages.md) |
| N32 | **le poste s'éclaire avec ses propres lampes** (27 déc.) : treize projecteurs là où ils sont vraiment, chacun à son interrupteur et à son bouton (panneaux O6, O8, L9, A6, R10) ; la lumière à travers les légendes par zone, celle des compteurs à part. Sans coût mesurable. Et 106 légendes encore empâtées réécrites (« CAB HX OUT », « VESTIBULE », « RJD MANF »). Preuves : `shuttle-decklights` (9), sonde de coût et six images ; image `n32-lampes.jpg`. **868 des 872 commandes agissent** ; les quatre autres sont les vannes de réservoirs orbitaux supplémentaires, que cette navette n'emporte pas |
| N31 | **l'électricité fine, les réservoirs, l'hélium, les radios, les pyrotechniques** (27 déc.) : trois phases par bus alternatif, bus de contrôle, alimentation de la soute, collecteurs d'oxygène et d'hydrogène, hélium passé d'un moteur à l'autre, purge des tuyaux après la montée ; bande S, UHF et antenne Ku, radar ou voix ; Houston se tait si l'équipage coupe ses radios ; le bras et l'antenne peuvent être coupés pour de bon. Un moteur principal privé d'hydraulique garde sa puissance, bloquée. Preuves : `shuttle-radios` (16), `orbiter-explore` (ORB-11 et ORB-12, un second alphabet de 24 actions, leurs défauts injectés vus) |
| N30 | **la navigation, les leviers et les écrans de vol** (27 déc.) : trois centrales qui dérivent, corrigées par satellites, TACAN et guidage micro-ondes ; sans elles, la navette se pose à côté de la piste. Sondes anémométriques, radioaltimètres, sources et modes des instruments, drapeaux rouges quand une donnée manque. Le levier de poussée et d'aérofrein, le volet, la séparation à la main. Les chiffres de la visée ne laissent plus de traînée sur les montants. Preuves : `shuttle-navigation` (12), `shuttle-levers` (5), e2e `shuttle-levers` 5/5 ; images `n30-instruments.jpg` |
| N29 | **un poste qui se lit** (27 déc.) : les légendes des panneaux relues une à une (« N F POWER » → « HUD POWER ON », « NHIB » → « INHIBIT »), les touches AUTO, CSS, MAN et BFC redessinées, les écrans moins éblouissants. Et, pour tous les cockpits du jeu, écrans et légendes reconstruits à la résolution de l'écran alors que l'image est calculée à 60 % : +73 % de détail dans la navette, +39 % dans le F-35, +27 % dans l'A320, sans coût mesurable. En pause, les gouvernes ne filent plus en butée. Preuves : `probes/cockpit-fine` sur les deux Macs ; images `n29-main.jpg`, `n29-nettete.jpg` |
| N28 | **le retour à Kennedy à la main** (26 déc.) : une panne à T+20 s, puis tout au manche jusqu'à l'arrêt, sur l'anneau du guidage dans la vitre et trois aiguilles autour de la boule. Pour qu'il se vole : le nez baissé moteurs allumés avant l'extinction, le roulis autour de la trajectoire, le manche borné quand le réservoir est encore là. Preuves : `shuttle-hand` (2 vols), `shuttle-du`, e2e `shuttle-hand` 3/3 sur les deux Macs ; image `n28-main.jpg` |
| N27 | **les pannes de calculateurs** (26 déc., d'après le manuel de formation TD0292 de la NASA) : quatre primaires qui volent ensemble et votent, un secours ; un perdu emporte ses écrans et sa part des propulseurs ; les quatre perdus, plus rien ne répond jusqu'au bouton rouge d'un manche ; en orbite, les primaires rechargés reprennent le vol. Matrice O1, panneau O6, voyants BFC, clavier GPC/CRT, liste, alertes, TARS, `__bh.game.backup`. Au passage : les faces noires des boutons sous les voyants, absentes du poste depuis N7. Preuves : `shuttle-computers` (18), `shuttle-computers-flight` (5 vols : l'orbite atteinte sur trois calculateurs, et sur le secours), `orbiter-explore` (ORB-10, quatre défauts injectés), e2e `shuttle-computers` 4/4 ; image `n27-calculateurs.jpg` |
| N26 | **le viseur optique de l'équipage** (26 déc.) : le COAS, à la vitre du commandant ou sous la fenêtre du plafond, dans l'axe d'amarrage ; un réticule de 10°, une marque par degré, focalisé à l'infini ; ses deux interrupteurs, sa lumière, son filtre ; roue, clic, TARS, `__bh.game.sight`. Preuves : e2e `coas` 4/4, `shuttle-deck`, `shuttle-dock-explore` (DCK-8) ; image `n26-viseur.jpg` |
| N23 | **les flammes dans la mer, un horizon propre** (26 déc., demandes de Sam) : le décollage vu du large se reflète dans les vagues mêmes de l'image, comme le Soleil, brisé et mouvant, au lieu d'un faisceau lisse ; rien quand les flammes sont dans la tranchée, une lueur large quand la fumée les cache. Les pavés gris et le pointillé des arbres à l'horizon ont disparu. Première série de la navette sur kerr-mini : quatorze e2e et sondes, trois défauts trouvés (un bouton de la carte du pas recréé sous le doigt, « TAKE OFF » et cinq autres titres restés en anglais, un clic d'essai trop tôt). Preuves : e2e `launch-sea` (jour, crépuscule, nuit), `launch-fx`, `launch-cameras` |
| N22 | **le pas de tir s'entend, les étiquettes derrière les murs du poste disparaissent** (26 déc.) : depuis la cabine, le souffle qui ventile la navette, le bras de l'équipage, celui de l'évent d'oxygène, la tour tournante et leurs butées, les étincelles de T−10 à T−3 s. Le nom d'un avion ou d'un satellite ne se lit plus à travers le tableau de bord ni le toit, dans tous les cockpits. Plus de « Impact dans 0 s » quand un vol vient d'être placé ailleurs. Preuves : `shuttle-sound`, `gpws`, `sound-explore`, e2e `cockpit-labels` (avec son témoin). Coût non mesuré |
| N20 | **le plasma sans trame ni marches** (26 déc.) : sa lueur, calculée à demi-définition, se lit sur seize points, ceux de la coque à part de ceux du ciel ; pour tous les vaisseaux (0,2 ms, sous le bruit de mesure). Carte du pilote automatique plus large, plus de valeur coupée ; milliers séparés par une espace (« 5,060 km » se lisait 5 km) ; plus d'alerte de bouclier sur une bonne rentrée de la navette. Preuves : `alerts`, `hub-card.e2e`, image avant et après |
| N8 | fait pour ce que le jeu simule (25 déc.) : 854 commandes cliquables, chacune éprouvée par `tests/shuttle-deck.test.ts` ; 298 agissent sur le jeu (201, puis les 97 de la propulsion avec N4), les autres bougent et le disent. Depuis N10 (26 déc.) : 540 agissent. **Reste** : calculateurs, radio et navigation |
| N9 | fait pour l'orbite, la rentrée et l'atterrissage (25 déc.) : onze écrans, les pages des calculateurs, la visée tête haute. Depuis le 26 déc., les pages de la montée et du retour (`du/climb.ts` : LAUNCH TRAJ, ASCENT TRAJ 1 et 2, RTLS TRAJ) et l'écran de vol à leurs chiffres ; preuves `tests/shuttle-du.test.ts`, `tests/shuttle-deck.test.ts`, `shuttle-climb-screens.e2e` |
| N11 | **le bras et Hubble sont dans le jeu** (26 déc.) : six articulations aux cotes et aux vitesses du manuel d'équipage, cinématique inverse exacte, collet, freins, mâts, berceaux ; approche sous Hubble sur les propulseurs (≈ 2 min, 44 kg) ; saisir, lever, poser en soute, lâcher, ranger ; à la main dans trois repères ; panneau A8 vivant, carte, roue, TARS (`robot_arm`), `__bh.game.arm` ; deux caméras sur le bras ; Hubble argenté et son berceau (NASA) ; sa masse et ses inerties dans le vol ; scène « La navette et Hubble ». Preuves : `tests/shuttle-arm`, `shuttle-arm-flight`, l'explorateur `shuttle-arm-explore` (ARM-1 à ARM-7), `shuttle-arm.e2e`. L'explorateur a trouvé trois défauts, corrigés : des propulseurs restés actifs après l'arrêt de l'approche, le panneau qui répondait d'un autre vaisseau, les verrous fermés sur Hubble en mouvement. Corrigés aussi : ⌫ arrête le bras ; la distance « TERRE 0,00 m » en orbite basse, pour tous les vaisseaux ; les tubes longs gonflés par le lissage des maillages. **Reste** : souplesse du bras, réchauffeurs, largage d'urgence, page SPEC 94, images des caméras sur les moniteurs du panneau A3 ; coût non mesuré |
| N13 | **le son et les effets qui manquaient** (26 déc.) : la mécanique de la navette s'entend (bras, soute, APU, évent du pas, verrous, train, parachute) ; l'amarrage et le crash ne sont plus muets en français, pour tous les vaisseaux ; la rentrée redessinée : carbone incandescent, tuiles à peine rouges, onde de choc collée au ventre au lieu d'une bulle blanche. Preuves : `tests/shuttle-sound`, `sound-explore`, `shuttle-arm.e2e` (son dans la page), `shuttle.e2e` « return » (de l'orbite à la piste). **Reste** : un choc de la navette contre Hubble, l'herbe et le crépuscule du pas |
| N14 | **école et missions** (26 déc.) : cinq leçons (en orbite, le décollage, vers la station, Hubble, l'atterrissage), chacune guidée, démontrée par TARS ou seul ; quatre missions (STS-135, l'ISS, STS-125, le retour) ; cinq conditions nouvelles (soute, montée, Hubble, bras rangé, roues arrêtées), aussi dans l'éditeur de missions. Preuves : `tests/shuttle-school` (quatre démonstrations et STS-125 volées en entier), `space-school.e2e` 3/3, `space-missions.e2e` 2/2. Corrigé pour tous les vaisseaux : les démonstrations « planifier puis pousser » ne poussaient plus (le plan était prévisualisé, jamais adopté). **Reste** : un poste Crew pour le bras |
| N15 | **du pas de tir à l'ISS et retour, en un seul vol** (26 déc.) : la touche « Vers l'ISS » attend la fenêtre de tir à T−9 min, la montée vise le plan de la station (à 0,05° près), le rendez-vous et l'amarrage s'enchaînent, puis le retour jusqu'à la piste (`tests/shuttle-mission.test.ts` : posée à 0,6 m/s ; `shuttle-iss.e2e` 2/2). Corrigés en chemin : le calcul du rendez-vous demandait 380 à 800 m/s aux premiers essais, 115 maintenant, et figeait l'image 1 à 3 s, 0,2 maintenant le plus souvent (tous les vaisseaux) ; à temps accéléré, une poussée partait jusqu'à 22° de travers (la navette) ; les propulseurs arrière se vidaient avant la rentrée (le mécanicien de bord les met sur les réservoirs orbitaux). |
| N12 | **l'amarrage à l'ISS est dans le jeu** (26 déc.) : l'approche de la NASA (183 m dessous, le tour complet qui montre les tuiles, le quart de tour, l'axe), en automatique (B) depuis une orbite quelconque ou à la main du poste arrière ; contact à 3–5 cm/s ; LOW Z, propulseurs par impulsions ; dix caméras d'amarrage ; page SPEC 33 REL NAV ; anneau dessiné chez nous ; sept projecteurs de la soute et les lampes de la station, de nuit ; scène « La navette s'amarre à l'ISS ». Preuves : `tests/shuttle-docking.test.ts`, l'explorateur `shuttle-dock-explore`, `shuttle-docking.e2e`. **Reste** : son du contact (N13), coût des vues amarrées à mesurer, caméra d'axe sur les écrans du panneau A3 |
