# Piloter un drone : le meilleur simulateur de drone, sur la vraie Terre

**Analyse, recherche et plan du 10 décembre 2026 UTC · état : DS0 et DS1 faits, DS2a, DS2b et DS2c faits, le 10 déc. (§0.1) · branche
`drone-sim` (partie de `main` à `50d6178a1`), non poussée · mode normal (Sam, 10 déc.).** La recherche complète, sourcée lien par lien, est en
annexe : [analyse-drone-sim/RECHERCHE-SIMULATEURS-2026-12-10.md](analyse-drone-sim/RECHERCHE-SIMULATEURS-2026-12-10.md). Le code
du jeu a été lu sur `main` et sur `sig-drone` ([PLAN-DRONE-AAA](PLAN-DRONE-AAA.md), le drone rejoué du SIG).

> Sam, 10 déc. 2026 : « On va créer un nouveau plan : simulation vol drone (stabilisé, FPV, voltige…). Le meilleur simulateur de
> drone (meilleur que Uncrashed) avec les différents modes de vol, les meilleures pratiques pour la sim de drone. Donc on ajoute en
> plus du F-35, de l'A320 et des vaisseaux, un drone. Toutes les fonctionnalités, crew, réseau. Analyse, fais des recherches, pose-moi
> des questions et crée un plan pour cette feature AAA. Pour l'instant, fais seulement une analyse profonde et des recherches et un
> plan. »
>
> Puis : « Faudra des réglages des rates, des moteurs… » et « Pas besoin de tous les modes intelligents DJI, un mode stabilisé (avec
> différentes vitesses) c'est suffisant, pas de mode IA ou "intelligents". »

## 0. Les décisions de Sam (10 déc. 2026)

| # | Décision |
|---|---|
| DS-S1 | **Quatre familles dès la première version jouable** : le drone photo stabilisé, le tiny whoop / cinewhoop, le FPV 5″ freestyle et course, le FPV longue portée. |
| DS-S2 | **Le contrôleur de vol est le nôtre, fidèle à Betaflight et validé** : rates, PID, filtres, mixeur et modes écrits en TypeScript d'après le code et la doc de Betaflight, comparés hors du jeu à Betaflight SITL et à des journaux blackbox réels. Aucun code GPL dans le jeu. |
| DS-S3 | **Le drone photo : un mode stabilisé à plusieurs vitesses** (lente, normale, sport), en position GPS par défaut, **et un mode ATTI au choix** (il se remet à plat, tient l'altitude, dérive avec le vent). **Aucun mode « intelligent »** : ni suivi, ni vols programmés, ni plans de vol automatiques. |
| DS-S4 | **Le pilote est abstrait** : on vole le drone sans personnage dans le monde ; aucune perte de lien, aucune portée radio. |
| DS-S5 | **À plusieurs : vol libre et courses** (portes, tours chronométrés, fantômes, classement de salle). Pas de poste Crew dédié (cadreur, directeur de course) dans ce plan. |
| DS-S6 | **Image FPV propre** : la vue du jeu à la place de la caméra, inclinée, avec un OSD ; ni déformation fisheye, ni latence vidéo simulée, ni effets analogiques. |
| DS-S7 | **Aucune couche réglementaire** (plafond de 120 m, zones, classes) : rien d'affiché ni de bloqué. |
| DS-S8 | **Réglages complets** : rates, moteurs, hélices, batterie, châssis, PID ; préréglages modifiables. |
| DS-S9 | **Premier jalon : le FPV 5″ acro**, le cœur qui fait la réputation d'un simulateur ; les autres familles réutilisent son moteur. |
| DS-S10 | **Le drone photo vole libre** : ni retour automatique au point de départ, ni atterrissage forcé à batterie vide. La batterie qui se vide affaiblit les moteurs ; c'est au pilote de rentrer. |
| DS-S11 | **Pas de vue « à vue »** (la caméra posée au point de décollage). |
| DS-S12 | **Les drones restent hors du mode guerre.** |
| DS-S13 | **4 pilotes par salle au plus**, courses comprises. |
| DS-S14 | **Le drone se rend par le raster de la Terre, jamais par le traceur.** Il vole au ras du sol, des bâtiments et des arbres : c'est la chaîne raster (`TerrainRaster`, le sol différé, les bâtiments, la végétation, l'eau ; `earthRasterScale`, `earthRasterShading`) qui le dessine, comme le F-35 et l'A320 près du sol. Le traceur (Kerr, Dneg) reste aux trous noirs et à l'espace : aucune image traceur du drone, aucun noyau du traceur modifié pour lui, ses e2e et ses captures en raster. Ses coûts entrent dans les familles de budget du raster (GRAPHICS-PIPELINE). |

### 0.1 Exécution : les réponses de Sam (10 déc. 2026, 13:00 UTC) et l'état

| # | Décision |
|---|---|
| DS-S15 | **Mode normal** : chaque lot vérifié au fil de l'eau (tests, explorateur, e2e ciblés, captures et graphiques montrés dans T3). |
| DS-S16 | **Betaflight SITL hors du dépôt** : cloné et compilé dans `~/Documents/DEV/betaflight-sitl` (GPL), seulement comme banc de comparaison ; seuls des nombres (vecteurs, écarts) entrent au dépôt. |
| DS-S17 | **Aucune donnée FPV réelle chez Sam** (ni radio, ni journaux blackbox) : la validation de DS1 se fait contre le SITL et des journaux publics à licence compatible ; la radio, par une fausse manette dans les e2e. |
| DS-S18 | **DS0 et DS1 d'abord, sans push**, puis montrés à Sam ; pendant ce temps, le fil « Rejouer les vols DJI » merge `sig-drone` dans `main` (§4.8). |
| DS-S20 | **Pas de radio FPV : l'essai de Sam se fera à la manette Xbox** (Sam, 11 déc.). La disposition de la manette (`input/dronepad.ts` : mode 2, gaz à la gâchette droite, A arme, X le mode, Y relance, B la tortue) devient l'entrée de référence pour son essai ; elle est volée par l'e2e `drone-pad` (une manette Xbox simulée au mapping standard). La radio reste prise en charge (DS3), prouvée par `drone-radio` seulement. |
| DS-S21 | **ALT HOLD sur les FPV, manche gauche centré** (Sam, 11 déc., après son essai à la manette : « une fonction alt hold sur les FPV ») : le mode de Betaflight (sa branche de développement), RB l'engage ; à la manette, le manche gauche — que son ressort recentre — monte ou descend jusqu'à 5 m/s, au centre la hauteur tenue. Pas sur le tiny whoop (pas de baromètre). |
| DS-S22 | **Toute la manette** (Sam, 11 déc. : « tous les boutons restants, toutes les fonctions possibles ») : A armer, B tortue, X mode, Y relance ; RT gaz (photo : nacelle en bas), LT nacelle en haut ; RB ALT HOLD (photo : mode suivant) ; LB vue suivante ; croix ↑ ↓ inclinaison FPV ±5° (photo : nacelle 0° / −90°) ; croix ← → portée de la carte ; L3 carte ; R3 photo ; View ⌫ ; Menu pause ; le bouton Xbox au système. |
| DS-S23 | **L'OSD AAA : une carte tactique** (Sam, 11 déc.) : une petite carte dans un coin de l'OSD, toujours là en vol, masquable (L3, un réglage) ; M en plein écran ; portées 50 m–2 km. |
| DS-S24 | **La trace sur la carte seulement** (Sam, 11 déc.) : pas de ruban 3D dans le monde. |
| DS-S19 | **Cadence de boucle 4–8 kHz** (Sam, 10 déc., après le banc de DS1) : **8 kHz par défaut** (un contrôleur récent), **4 kHz** la cadence allégée ; 1 et 2 kHz ne sont plus offerts au joueur. Coût mesuré 75 / 140 µs par image à 60 i/s sur le M1 Max (indicatif) ; à mesurer sur kerr-mini et l'iPad. Remplace la valeur de Q4. |

**État (10 déc., 14 h UTC)** : **DS0 fait** — le cœur pur (moteur, hélice, batterie, traînées, corps rigide, `src/drone/*.ts`), le
préréglage 5″ sur constantes sourcées ([CONSTANTES-5POUCES](analyse-drone-sim/CONSTANTES-5POUCES-2026-12-10.md)). **DS1 fait, sauf
les capteurs** — chaque module de Betaflight `e1187fde5` porté au bit près contre ses propres vecteurs (rates, trigonométrie, filtres,
PID, mixeur, gyro et filtre RPM, manches et feedforward, armement et modes : `src/drone/fc/`, `tests/dronesim-*.test.ts`) ; le
contrôleur assemblé (`fc/controller.ts`) en boucle fermée sur le 5″ ; la machine déclarée de l'armement (`src/verify/machines/drone.ts`,
raffinée par le vrai code) ; le banc SITL : même physique, mêmes manches, **dépassements égaux à 0,2 point près, écart RMS ≤ 2 %
de la cible, une boucle de retard au SITL** ([BANC-SITL-DS1](analyse-drone-sim/BANC-SITL-DS1-2026-12-10.md)) ; le levier 1/2/4/8 kHz
mesuré (41,5 µs par image à 2 kHz, 140 µs à 8 kHz ; le dépassement baisse avec la cadence) — **Sam : 8 kHz par défaut, 4 kHz allégé (DS-S19)**. **Capteurs
faits** (`src/drone/sensors.ts`, [CAPTEURS](analyse-drone-sim/CAPTEURS-2026-12-10.md)) : bruit blanc de l'ICM-42688-P et son filtre de
puce de 258 Hz (fiche TDK, code de Betaflight) ; raies de balourd 1×/2×/3× par moteur et fond large bande, ajustés sur un journal
blackbox public (estimés) ; après toute la chaîne de Betaflight, **0,78 / 0,76 / 0,56 °/s au-dessus de 80 Hz** en stationnaire, dans la
fourchette du journal (0,4–1,1) ; sans filtre RPM, 1,45 / 1,53 / 3,30 (témoin). Pas de journal NeuroBEM à gyro brut (licence non dite,
gyro filtré). Non poussé (DS-S18).

**État (10 déc., 18 h 50 UTC)** : **DS2a à DS2e faits** — le vol sur la Terre WGS84, le drone piloté par le cadre du jeu, son
modèle par famille fait depuis son châssis et vu en page en raster, ses vues de niveau, son OSD à la place du HUD des vaisseaux, le
champ de sa caméra FPV, ses touches (U arme, F change de mode, ⇧X relance), prouvés par l'e2e `drone-model` (32 contrôles). Reste
de DS2 : graphes et preuves du drone, `__bh.drone`, l'outil TARS, VOL-DRONES, le drone gardé où on l'a laissé, `drone` dans
`VESSEL_IDS`, les e2e du jalon et le coût sur les deux Mac (DS2f). **DS2f fait** (sauf les 30 m/s au ras du sol) : `__bh.drone`, l'outil
TARS `drone`, ⌫ sur le turtle, VOL-DRONES ; le drone offert au joueur et garé quand on le quitte ; l'explorateur `drone-explore` et
son domaine de mutation (100 %) ; l'e2e du jalon `drone-flight` sur les deux Mac et le coût du vol (≤ 1,2 ms par image). **DS2 est
fini, à cette réserve près.** Suivant : DS3 (les radiocommandes). Non poussé.

**État (10 déc., 21 h 05 UTC)** : **DS3 fait** (11 déc. : Sam n'a pas de radio, son essai se fera à la manette Xbox — DS-S20, l'e2e `drone-pad`). La radio EdgeTX reconnue, réservée au
drone, lue par son préréglage ou par la calibration du joueur (l'assistant de l'écran des manettes), ses interrupteurs AUX en plages
de µs à la Betaflight (armement, mode, turtle) ; la manette de jeu en modes 1–4, gaz à la gâchette ou au manche ; `__bh.drone.radio()`
et l'outil TARS `drone:radio`. L'e2e `drone-radio` (35 contrôles) calibre une fausse radio TAER aux voies inversées par de vrais
clics, arme par AUX1, passe en Acro par AUX2 et vole **31,2 m/s à 5,8–7,9 m au-dessus de la piste** : **la réserve de DS2f (30 m/s
au ras du sol, les tuiles à cette vitesse) est levée** — 16,7 ms par image au 95ᵉ centile sur le M1 Max, 41 ms sur kerr-mini (sa
cible : 40), 9 tuiles en attente au plus (1–2 % des échantillons). Non poussé.

**État (11 déc., 3 h 50 UTC)** : **DS5 fait** — l'air de chaque hélice (`drone/air.ts` : effet de sol de Kan, anneau
tourbillonnaire ≤ 20 % dans la bande de Johnson, propwash à 15 Hz) sur sa poussée, sa hauteur le long de son axe au-dessus du sol
ou d'un toit, et le vent du jeu sur le drone. Le critère du plan est tenu : propwash ×65 dans les vitesses angulaires en descente
(tests unitaires), ×6,6 dans la vraie page (e2e `drone-air`, 21 contrôles), absent en stationnaire et en montée ; 20 % de perte au
cœur de l'anneau. Mutation 51/51. Coût 0,50 ms médiane par image. Reste hors DS5 : le dessous du vent des obstacles (voir DS5e).
Suivant : DS6. Non poussé.

**État (11 déc., 5 h 55 UTC)** : **DS6 fait** — les réglages aux noms et plages de Betaflight, pris quand Betaflight les prend,
un vrai `diff` du SITL lu, les profils ; `settings-parity` 218 lignes, 0 écart ; e2e `drone-tune` ; mutation de DS6 à 100 % (elle
a trouvé que DSIM-6 lisait le registre du contrôleur et non ce qui vole — corrigé, DS6-preuves). **DS7 commencé** : la recherche
des deux drones photo et les lois relevées sur les vols de Sam (DS7a). Non poussé.

**État (11 déc., 8 h 30 UTC)** : **DS7 fait** — deux drones photo (250 g, 720 g) au choix dans Paramètres : les manches demandent
des vitesses, il tient sa place et sa hauteur, la nacelle à l'horizon ; réglé sur les vols de Sam (vitesse établie 14,95 m/s contre
14,7–15,0 ; freinage 2,22 s contre 1,8–2,3 s). L'écoulement de Glauert ajouté à la physique de tous les drones. L'explorateur DSIM-P,
30 tests, l'e2e `drone-photo` à la manette Xbox (21 contrôles), mutation de DS7 à 100 %. Non poussé. Suivant : DS8 (whoop,
cinewhoop, longue portée).

**État (11 déc., 9 h 30 UTC)** : **DS8 fait** — le tiny whoop, le cinewhoop et le 7″ aux constantes sourcées
([CONSTANTES-DS8](analyse-drone-sim/CONSTANTES-DS8-2026-12-11.md)), volés par les réglages FPV du pilote ; l'OSD du chemin du retour
(GPS) ; la poursuite à la taille du drone ; la tension du pack résolue avec les moteurs (le 7″ oscillait). L'e2e `drone-families`
(25 contrôles), l'explorateur DSIM-F, mutation de DS8 à 100 %. Non poussé. Suivant : DS9 (le son).

**État (11 déc., 10 h UTC)** : **DS9 fait** — le son des drones, synthétisé depuis le vol (fréquence de passage des pales,
sifflement des moteurs, souffle et propwash, hélice abîmée, chocs par matière), vérifié sur le spectre de la vraie page (e2e
`drone-sound`) ; l'invariant DSIM-S ; mutation à 100 %. L'écoute A/B reste à Sam. Non poussé. Suivant : DS10 (courses, spots,
leçons).

**État (11 déc., 12 h UTC)** : **DS10a fait** — les courses : le Bourget (6 portes) et le Champ-de-Mars (5), jugées sur
l'ellipsoïde au centième, trois tours, le fantôme du meilleur tour, le classement local ; la démonstration vole le circuit par la
radio (un manche ou ⌫ rend la main) ; l'e2e `drone-race` 26/26, DSIM-RACE, mutation `race` à 100 %. Non poussé. Suivant : DS10b
(les leçons et défis notés, `apprendre-drones.html`).

**État (11 déc., 13 h 45 UTC)** : **DS10 fait** — DS10b : cinq leçons volées sans arrêter le vol (tenir sa place, le carré, le
slalom en Horizon, le premier flip) et le défi noté « se poser sur la cible », notés sur 100 ; la page `apprendre-drones.html` (leçons
0 à 8) ; l'e2e `drone-lessons` 27/27 par une manette simulée ; DSIM-LESSON ; mutation `lesson` à 100 %. Non poussé. Suivant : DS11
(le réseau).

**État (11 déc., 15 h 30 UTC)** : **DS11 fait** — le drone dans une salle (envoyé, vu avec son modèle, entendu), la course de
drones de salle (compte à rebours, couloirs, temps confirmés, classement), la carte DRONE de la console Crew, la leçon 9 ; l'e2e
`drone-room` à deux pages passé en fenêtres visibles ; DSIM-7 ; mutation `dronenet` à 100 % ; l'écran de fin de tout match réparé.
Non poussé. Suivant : DS12 (preuves et fin).

**DS2 en lots** (10 déc., après le merge de `main` dans `drone-sim`, `d5b5dd608`) :

| Lot | Contenu | État |
|---|---|---|
| DS2a | `src/drone/flight.ts` : le vol sur la Terre WGS84 — repère est-nord-haut ancré sous le drone et déplacé sans saut au-delà de 500 m, gravité normale de Somigliana, pas fixes de la boucle plafonnés à 0,1 s par image, sol en plan ajusté par trois sondes chaque image, contact ressort-amortisseur et frottement à point d'accroche (μ 0,6) | fait (`f7d832ec1`) ; 157 µs par image à 8 kHz (M1 Max, indicatif) |
| DS2b | L'appareil `drone` : `VesselId`, sa fiche, `settings.vessel`, la flotte (posé au sol devant la caméra), coques et réseau ; la pose donnée à la caméra depuis `DroneFlight` (ECEF → repère du jeu), `flyHome` et `pilot.step` court-circuités ; les manches → `Radio` | fait, sauf l'offre au joueur : l'appareil déclaré (`VesselId`, fiche `droneDef`, coques, réseau, couleurs, audit `!isAircraft` → `isSpacecraft`) ; piloté (`controller/droneflight.ts` : `flyShip` → `droneStep`, `pilotInput` → radio, caméra posée à la fin de l'image ; posé 3 m devant la caméra par `switchVessel`, refusé hors de la Terre ou sans relief) ; maillage du quad de `sig-drone` (`ship.ts`). Prouvé par `tests/dronesim-game.test.ts` (le vrai contrôleur). Pas encore dans `VESSEL_IDS` (modèle et vues d'abord) ; armement par touche en DS2e |
| DS2c | Le modèle 3D par famille : le quadricoptère de `sig-drone` monté dans un module commun, mis à l'échelle du châssis, dessiné par la passe de l'appareil (raster, DS-S14) | **fait** : `drone/model.ts` `droneMesh(airframe)` fait le modèle depuis le préréglage (FPV : châssis en X, 1 784 triangles pour le 5″ — dessous à la profondeur de contact, hélices tripales du diamètre et aux rotors du préréglage, batterie de la taille de sa masse, caméra relevée de son angle et vue FPV à sa lentille ; whoop avec conduits ; photo : le quadricoptère de `sig-drone` mis à l'échelle), primitives communes dans `drone/mesh-kit.ts` (le modèle de `sig-drone` y passe, triangles inchangés à l'octet près). Prouvé par `tests/dronesim-model.test.ts` et vu en page par l'e2e `drone-model` (raster, Le Bourget, au sol et en l'air, A/B de ses pixels). Trouvés en route et corrigés : le drone posé 2 mm au-dessus de son repos (il tombait et passait sa première image en l'air, lu comme un décollage) ; le jeu ne savait pas le drone au sol (`flightInfo().landed`) ; Houston annonçait son « décollage » (muet pour un drone). Coût non mesuré (DS2f) |
| DS2d | Les vues : FPV (inclinaison, champ), poursuite, autour, tour | **fait** (le champ FPV livré en DS2e avec l'OSD : changer le champ du rendu seul décalerait les symboles du HUD, qui projette avec `settings.fov` en 18 endroits) : la poursuite et l'orbite **de niveau sur l'horizon du lieu** quelle que soit l'attitude (la poursuite 1,3 m derrière la route du drone lissée sur 0,3 s, 0,45 m au-dessus ; l'orbite à 0,4 m au moins), hors du rig qui les faisait rouler avec le quad ; le passage (tour) à un cinquième des distances (12 m au moins) ; la FPV à la lentille du modèle (DS2c) ; les vues posées sur le drone dessiné (en pause, le vol n'est pas reposé). Prouvé par `tests/dronesim-views.test.ts` (le vrai contrôleur, `camera.droneViewRoll()`) et l'e2e `drone-model` étape 5 (incliné de 60° : 0,00° de roulis en poursuite et en orbite, 60,0° sur la vue fixée au châssis) |
| DS2e | L'OSD de base (tension, armé, mode, temps de vol, refus d'armement) et la relance en une touche | **fait** : l'OSD à la manière de Betaflight (`ui/drone-osd.ts` : mode ANGL/HOR/AIR/ACRO/TURTLE, pack et tension par élément, mAh, gaz, hauteur au-dessus du décollage, vitesse sol, temps armé, « ARM DISABLED » et le nom du refus tel que Betaflight le donne, « DISARMED », « LOW BATTERY » sous 3,5 V/élément, horizon artificiel à l'échelle de la lentille), dans les unités du joueur, à la place du HUD de vol (caché tant que le drone est piloté, sauf sur la carte) ; le champ FPV de l'airframe (110° en largeur, 83,5° en hauteur au 16:10) donné à la pose de vue, `settings.fov` gardé ; les touches par les actions existantes (U arme/désarme, F Angle → Horizon → Acro, ⇧X relance : reposé où il fut posé, désarmé à l'instant, pack neuf, chrono à 0) ; les fonctions des vaisseaux refusées sur le drone ; le panneau des touches du drone. Prouvé par `tests/drone-osd.test.ts` (9), la machine du drone (arête `relaunch`, `tests/dronesim-machine.test.ts`) et l'e2e `drone-model` étapes 2, 4 et 6 (touches réelles ; l'OSD hors des crédits des données, avec son témoin). Défaut trouvé et corrigé : après la relance, le contrôleur réarmait quelques ms sur l'image de l'interrupteur de l'image précédente (`Arming.relaunchDisarm`) |
| DS3a–b | La radio, son modèle pur et son intégration : `input/radio.ts` (reconnaissance EdgeTX 1209:4f54 ou par nom, préréglage AETR + AUX, lecture calibrée des manches comme les `rcData`, plages AUX en µs), `radio-cal.ts` (l'assistant pur), `radios.ts` (la radio trouvée, le profil du joueur gardé par modèle), `dronepad.ts` (la manette en modes 1–4, gaz gâchette ou manche, A/X/Y) ; `droneStep` les fusionne, la radio possède ses interrupteurs (U et F le disent) ; réglages `droneStickMode`, `droneThrottle` | **fait** (10 déc.) : `tests/dronesim-radio.test.ts` (17 tests : détection, préréglage, bords de plage, calibration d'une radio TAER inversée avec témoin, interrupteur à deux positions, modes 1–4, la radio qui arme et vole le vrai contrôleur, relance interrupteur levé → ARMSWITCH, `RadioControls` gardé/oublié/abîmé) ; défaut trouvé : la relance laissait un interrupteur d'armement resté haut réarmer le drone (`relaunchDisarm` pose désormais ARMSWITCH, comme Betaflight au démarrage) |
| DS4a | Le jeu de collisions pur (`drone/colliders.ts`) : prisme (bâtiment, tablier), cylindre (tronc), ellipsoïde et cône (houppiers), sphère contre forme, la plus profonde d'un jeu, le passage d'un repère ENU à l'autre | **fait** (10 déc.) : `tests/dronesim-colliders.test.ts` (10) |
| DS4b | La réponse dans le vol (`drone/flight.ts`) : cinq sphères (corps, hélices) contre le jeu à chaque pas, ressort et amortisseur par matière, frottement ; les dégâts d'hélices (abîmée 0,6, cassée 0 : poussée, couple, balourd dans le gyro) ; un toit ou un tablier comme sol ; le sol sous son dos (sommet, bords d'hélices) ; la tortue ; la batterie vide | **fait** (10 déc.) : `tests/dronesim-collide.test.ts` (13 : mur à 10 et 3 m/s, parapet de 30 cm à 30 m/s avec témoin, houppier, tronc, toit, sous un tablier, hélices neuves au replacement, balourd, tortue et son témoin, pack vide et son témoin, posé contre un mur). **Défauts trouvés et corrigés** : un pack « vide » gardait 3,0 V par élément sans fin et faisait monter le drone (`SOC_DEAD`) ; repris contre un mur heurté, le ressort du mur le projetait à 1,5 m (`PLACED_DEPTH_M`, vu par l'explorateur). Coût en banc unitaire (M1 Max, 8 kHz) : 0,31–0,35 ms par image au milieu d'une forêt dense à 20 m/s contre 0,26 sans formes (le tri par portée ramène 140 formes à 8 au plus) ; sans ce tri, 1,0 ms |
| DS4c | Le monde du jeu (`drone/world-colliders.ts`) : les arbres et les feuilles de la scène (`SceneryContact.solidsNear`), les bâtiments des cellules maillées (`NearMeshes.solidsNear`, `setNearBuildingsSolids`) ; l'OSD (« HÉLICE ABÎMÉE / CASSÉE »), le pilote prévenu une fois ; la tortue sur G, B de la manette, `__bh.drone.turtle`, TARS ; `__bh.drone.solids`, `state().props/hits/colliders` | **fait** (10 déc.) : `tests/dronesim-world.test.ts` (5, avec témoin), `tests/dronesim-damage.test.ts` (5) ; l'explorateur `drone-explore` a son monde (une cour fermée de murs de 30 m) et DSIM-C:COLLIDE (jamais dans un mur, santé des hélices bornée, hélices neuves à la relance) avec ses témoins positif et négatif |
| DS4d | La tortue jouable au clavier : le contrôleur du jeu (`gameFcConfig`) prend le `crashflip_rate` 30 de l'édition « race pro » de Betaflight (`GAME_CRASHFLIP_RATE`) ; la fin de la tortue par G baisse aussi l'interrupteur d'armement des touches (une seule pression sur U réarme ; une radio : son pilote) | **fait** (10 déc.) : une touche est un manche tenu à fond ; avec le défaut de Betaflight (0, ses atténuateurs coupés), le drone tournait jusqu'à 11 000 °/s, décollait et culbutait sans fin — vu par l'e2e, reproduit par une sonde unitaire. À 30, E tenue 3 s le remet à l'endroit et l'y laisse (`tests/dronesim-collide.test.ts`, avec son témoin à 0). La fin par G : `tests/dronesim-damage.test.ts` (une U réarme ; témoin : l'interrupteur d'une radio resté haut, Betaflight refuse — CRASHFLIP). **Défaut trouvé par l'explorateur** dans la première version : armé en vol, G puis G désarmait le drone (DSIM-4, l'arête `armed --turtle--> disarmed` hors de la machine) ; corrigé (seulement armé en tortue) |
| DS4e | L'e2e `drone-crash` (journey) : Paris, par les touches, en temps réel — un arbre, un mur, sous le pont d'Iéna, retourné puis la tortue — et le coût du vol avec ses collisions | **fait** (10–11 déc.) : 32 contrôles sur le code final (run `20261211-022302`) ; le mode et l'alerte de l'OSD lisibles sous la pile pleine des bandeaux, avec leurs témoins (corrigé le 11 déc. : ils les cachaient) ; le mur choisi avec une voie libre, jugé sur son contour. Coût : 0,5 / 0,7 ms (médiane / 95ᵉ centile) le 10 déc. ; 1,2–1,3 / 1,6 ms aux trois derniers passages (machines chargées, scènes plus longues), A/B de `colliders.ts` nul — cause non établie, à décomposer au calme |
| DS4f | Le banc de mutation du domaine `drone` étendu à DS4 | 1ᵉʳ passage 193/275 (70,2 %) : les tests vérifiaient qu'un choc a lieu, pas sa direction, sa profondeur ni sa force. Ajoutés : un oracle sphère-solide écrit à part sur des formes concaves ; des témoins de réponse (y, couple sur les trois axes, appui sous 0,5 m/s, renvoi, placement sur trois axes) ; deux tests qui ne faisaient pas ce qu'ils disaient, corrigés. **Passage complet final : 225/225 (100 %)** (11 déc.) |
| DS5a | Les sources de l'air : effet de sol, anneau tourbillonnaire, propwash, leurs mesures publiées et leurs limites | **fait** (11 déc.) : [AIR-DS5-SOURCES](analyse-drone-sim/AIR-DS5-SOURCES-2026-12-11.md) (Kan et al. 2019 ; Cheeseman et Bennett ; Johnson NASA/TP-2005-213477 ; Veismann et al. NASA 2021 ; Bogaerts 2023) |
| DS5b | L'air de chaque hélice (`drone/air.ts`, pur) : effet de sol de Kan effacé par la vitesse, anneau tourbillonnaire (20 % au plus, bande de Johnson, retard 1,4πR/vh), propwash (bruit d'Ornstein-Uhlenbeck à 15 Hz, σ ≤ 0,10, graine fixe) ; dans `stepDynamics`, sur la poussée de chaque hélice | **fait** (11 déc.) : `tests/dronesim-air.test.ts` (9) — vh 7,17 m/s, gain 1,14 à z = R et 1,32 à R/2, effacement de 5R à 10R, 20 % au cœur (x ≈ 1,2), rien en montée ni balayé à 0,95 vh, retard à 63 % en un τ, σ ≈ 0,10, graine, aucun `NaN` |
| DS5c | Dans le vol (`drone/flight.ts`) : la hauteur de chaque hélice au-dessus de la surface le long de son axe (`gap` : le plan du sol, ou le toit ou le tablier sous son moyeu — `colliders.ts floorUnder`) | **fait** (11 déc.) : `tests/dronesim-air-flight.test.ts` — à plat, penché, à moitié sur un toit, sur une pente sous une attitude quelconque contre un oracle écrit à part, effleurant un toit, sur le flanc ou le dos (aucune surface) ; le coussin (régime moyen 1 043 rad/s pour tenir 8 cm au lieu de 1 097 à 3 et 5 m : −4,9 %), le couple qui redresse près du sol, l'anneau à rotor fixe (0,80 ± 0,03 au cœur), **le critère du plan** : le propwash dans les vitesses angulaires sous le contrôleur ×65 en descente à 8 m/s, l'air exactement neutre en stationnaire et en montée |
| DS5d | Le vent du jeu sur le drone (`droneflight.ts droneWind`) : le `Weather` des avions (vent moyen en loi de puissance, Dryden, rafales, météo réelle) à sa hauteur au-dessus du sol, traversé à sa vitesse air ; `windNow` ; nul par air calme | **fait** (11 déc.) : dérive de 53 m en 6 s dans un vent de 7,7 m/s, dans son sens ; 9 cm par air calme ; le calme rendu en vol, le vent de l'avion jamais laissé au drone. **Changement visible** : le vent par défaut du jeu (léger) souffle maintenant sur le drone. L'explorateur `drone-explore` : un drone garé contre un mur et poussé par le vent n'est plus pris pour une fuite (la tolérance d'isolement inclut son appui sur le monde) |
| DS5e | Le banc de mutation du domaine `drone` étendu à l'air ; l'e2e `drone-air` | 1ᵉʳ passage : `air.ts` 14/25, `groundGaps` 10/19, `floorUnder` 5/6, `droneWind` 9/10, le relevé des toits 1/1 — l'effacement de l'effet de sol et la position des moyeux sur une pente n'étaient pas vus ; témoins ajoutés (milieu de l'effacement, pente et attitude quelconques contre un oracle, rotor affleurant un toit, poussée négative), 9 équivalences écrites (le générateur : mêmes statistiques sur 200 000 tirages ; le signe d'un bruit symétrique ; le rejet par boîte ; la borne de hauteur redite dans `wind.ts`) ; la garde de `ringLag` retirée (vh = 0 donne déjà 0,5 s). **2ᵉ passage : 51/51 (100 %)**, 9 équivalents (11 déc.). **Non fait en DS5** : le dessous du vent des obstacles (le vent traverse les bâtiments), l'effet de plafond, la portance de translation, le couple modulé par l'air (seule la poussée l'est), la turbulence par hélice ; le propwash non comparé à un journal blackbox réel de descente |
| DS6a | La table des réglages (`drone/tuning.ts`) : chaque réglage avec sa clé, son nom Betaflight, sa plage (CLI de Betaflight), son défaut ; `fcConfigOf`, `airframeOf` (lois d'échelle de la batterie, de la masse, des moteurs), `tuningChanges` (quand chaque partie est prise) ; `pid.setGains` (le `pidInitConfig` de Betaflight séparé de ses filtres), `FlightController.retune` | **fait** (11 déc.) : `tests/dronesim-tuning.test.ts` (17 : les défauts redonnent le contrôleur du jeu et le 5″ au dernier champ près, les plages de Betaflight, l'aller-retour de chaque réglage, les rates bornés par leur sorte, les lois d'échelle, les parties, les courbes) ; les vecteurs du PID au bit près inchangés |
| DS6b | Les réglages dans le jeu : `settings.ts` (41 nombres, la sorte, la boucle ; « pref »), `ui/schema.ts droneSchema` (Paramètres : rates, gaz, châssis, caméra ; Labo : contrôleur, boucle, filtres), `menu.ts`, le français ; `droneflight.ts` : le vol fait depuis eux, rates et gains pris à l'image suivante, châssis à la relance ou à la reprise (dit au pilote), caméra tout de suite ; `state().tuning`, `tuningPending` ; la courbe tracée en direct dans l'explication (`ui/settings/drone-curve.ts`) | **fait** (11 déc.) : `tests/dronesim-tune-game.test.ts` (7, le vrai contrôleur : rate et gain en vol, intégrateurs gardés, châssis en attente puis relance, drone garé repris, caméra ; leurs témoins) ; l'explorateur `drone-explore` DSIM-6 (74 états, 387 transitions, 0 violation ; ses témoins) ; graphe des réglages, menu, schéma, parité, français passés |
| DS6c | Le `diff` de Betaflight lu et écrit (`drone/bf-diff.ts` : sections, profils actifs de `diff all`, `battery_profile`, `rates_type`, `pid_process_denom` ; ce que le diff tait revient au défaut de Betaflight ; inconnus, bornés et lignes non lues dits) ; les profils du joueur (`drone/profiles.ts`, `kerr.droneProfiles`, vérifiés à la lecture, JSON) ; `__bh.drone` (`profiles`, `profile`, `importDiff`, `exportDiff`, `exportProfiles`, `importProfiles`, `resetTuning`) et l'outil TARS `drone` ; l'écran « Drone : profils et Betaflight » de Paramètres › Commandes | **fait** (11 déc.) : **un vrai `diff all`** imprimé par le SITL de Betaflight (2027.6.0, `e1187fde5`, hors dépôt : seule sa sortie entre) après réglage par sa CLI (`tests/fixtures/dronesim/betaflight-diff-all.txt`) : tout lu, rien rejeté, le profil 1 non actif ignoré, `debug_mode` dit non modélisé. **Défaut trouvé par ce vrai diff** : la section `battery_profile` (absente des diffs écrits à la main) était rejetée et ses `set` seraient tombés dans le profil de rates. `tests/dronesim-diff.test.ts` (9), parité TARS ↔ `__bh` avec témoin (`tests/dronesim-api.test.ts`). L'e2e `drone-tune` (24 contrôles, run `20261211-043241`) : un rate réglé au clavier, sa courbe dessinée puis volée à la fermeture de Paramètres (850 °/s), la sorte, la masse à la relance, un profil gardé, le diff du SITL collé, écrit, les défauts, le profil repris. **Défauts trouvés par l'e2e** : le compte rendu du diff effacé par le retour du focus (corrigé) ; les réglages pris en vol attendent la fermeture de Paramètres, qui tient le jeu en pause (voulu, écrit) |
| DS6-preuves | Le domaine de mutation `drone` étendu à DS6 (la table, le diff, les profils, `__bh.drone`, la reprise en vol, la relance, la pose) | **fait** (11 déc.) : 1ᵉʳ passage tuning 39/39, bf-diff 48/64, profiles 29/35, le jeu 13 survivants. **Défaut de preuve trouvé** : les preuves de DSIM-6 lisaient `fc.config` (le registre), pas ce qui vole — `rc.setRates` et `pid.setGains` retirés passaient ; elles lisent maintenant `rc.flownRates`, `rc.maxRcRate` et les gains du PID (témoin : ces appels coupés, vu). Témoins ajoutés (sections du diff, boucle par défaut, profils réparés, filtre D en attente, pose avec châssis en attente, relance armée) ; 3 équivalences écrites. **Tous les groupes à 100 %** |
| DS7a | Les deux drones photo (« drone photo 250 g », « drone photo 720 g ») aux constantes sourcées (`analyse-drone-sim/CONSTANTES-PHOTO-2026-12-11.md`) ; leurs lois de vol relevées **sur les vols de Sam** (atelier hors dépôt : 104 journaux de son drone de 720 g, 23,7 h moteurs tournants, 10 Hz ; seuls des agrégats et les écarts du jeu entrent au dépôt, aucune position, date ni lieu — même annexe, §3, J1–J22) | **recherche faite** (11 déc.) : l'annexe, ses manques (régime réel des hélices, CT installé, KV, inerties, géométrie des moyeux : à établir) ; **préréglages faits** (11 déc., 7 h UTC : `photo-250`, `photo-720` dans `drone/presets.ts`, provenance par champ ; la traînée du dessus du 720 g ajustée à J6 — annexe §9) |
| DS7b | Le pilote du drone photo (`drone/photo.ts`, pur) : manches → vitesse (courbe relevée), vitesse → assiette bornée par le mode, freinage, tenue d'altitude (manche des gaz = vitesse verticale), lacet en vitesse ; modes lent / normal / sport et ATTI (à plat, altitude tenue, dérive au vent) ; position estimée bruitée (GNSS ±0,5 m, vision près du sol) ; la boucle intérieure est le contrôleur de vol du jeu en Angle | **fait** (11 déc.) : `PhotoPilot` à 100 Hz sur Betaflight en Angle (45°, 4 kHz, `photoFcConfig`) ; boucle de vitesse (P + traînée anticipée + intégrale bornée à ±1,5 m/s de l'écart), place tenue (0,8 m/s par m, 2 m/s au plus), hauteur tenue, à-coup borné ; GNSS de Gauss-Markov (σ 0,5/2,45 m, τ 10 s), vision sous 10 m. **Écarts aux vols de Sam** (`tests/dronesim-photo.test.ts`, annexe §9) : vitesse établie 14,95 m/s (14,7–15,0), freinage 2,22 s · 12,25 m (1,8–2,3 s · 9–13 m), sport 18,85 m/s (18,1–18,5), montée/descente/lacet à 5 %. **Trouvé** : la poussée perdue en translation (écoulement de Glauert, `prop.ts edgewiseInflow`, pour tous les drones) |
| DS7c | Le drone photo dans le jeu : le préréglage choisi dans Paramètres (pris à la relance), la nacelle 3 axes (inclinaison −90…+60°, roulis tenu, lacet suivi), la vue par la caméra stabilisée, le HUD du drone photo, `__bh.drone` et TARS, DSIM-1…6 sur la famille photo, l'e2e `drone-photo`, le cours VOL-DRONES | **fait** (11 déc.) : Paramètres → Commandes → « Drone » (`dronePreset`), gaz centrés (clavier, manche de la manette, radio), nacelle −90…+60° à 100 °/s (⇞/⇟, LT/RT), vue stabilisée (`droneLensPose`), OSD photo, F ses modes, la tortue refusée, ⌫ lâche les tenues ; `__bh.drone.state().photo`, `gimbal`, `mode` ; TARS `drone` `gimbal` ; l'explorateur DSIM-P (85 états, 444 transitions, 0 violation) ; 30 tests ; l'e2e `drone-photo` à la manette Xbox simulée (run `20261211-062041`, 20/20) ; VOL-DRONES leçon 5. **Trouvés** : l'inclinaison réglée de la caméra FPV ne tournait pas la vue ; un préréglage photo en attente faisait voler au FPV les rates du drone photo ; l'aide des touches du FPV montrée pour le drone photo (une liste et une ligne d'aide à lui) |
| DS7-preuves | Le domaine de mutation `drone` étendu à DS7 (le pilote photo, `stickCurve`, `photoFcConfig`, Glauert, le pilote dans `DroneFlight.step` et `place`, `presetOf`, `dronePhotoMode`, `homeDistance`, `droneLensPose`, le drone photo dans `droneStep`, ⌫, `__bh.drone.gimbal` et `mode`) | **fait** (11 déc.) : 1ᵉʳ passage photo.ts 80/112, `droneLensPose` 3/6, `droneStep` 21/25, `checkTuning` 17/21, `:gimbal:` 2/4… ; 2ᵉ passage photo.ts 91/99 (des témoins trop faibles : l'ATTI partait sans place tenue ; la compensation d'inclinaison jugée à 80° seulement) ; après témoins **tous les groupes à 100 %**, 8 équivalences écrites (les deux signes d'un bruit symétrique, des égalités à 1e-6, un cache, la phase des mises à jour à 100 Hz, la sorte de rates déjà « actual », la garde de `mode` que chaque chemin refait). L'e2e : la poursuite d'abord prise sans le drone — l'image partait pendant le fondu des vues, pas un défaut du jeu (E2E-VOLS §7) ; contrôle de la distance ajouté, run `20261211-075836` 21/21 |
| DS8a | Les constantes du tiny whoop 65 mm, du cinewhoop 3″ et du 7″ longue portée (bancs, batteries, réglages publiés, conduit, OSD de retour) | **fait** (11 déc.) : [CONSTANTES-DS8](analyse-drone-sim/CONSTANTES-DS8-2026-12-11.md) — §8 les jeux dérivés, §9 les contrôles écrits, §10 les lacunes ; le conduit **sans gain** retenu (κ = 1 : aux vitesses d'hélice d'un whoop, les gains mesurés s'annulent) |
| DS8b | Les trois préréglages (`whoop-65`, `cinewhoop-3`, `longrange-7`, `drone/presets.ts`), choisis par `dronePreset`, volés tels que construits par les réglages FPV du pilote (rates, gains, boucle, caméra ; les lignes du châssis restent celles du 5″) ; la tension du pack résolue avec les moteurs (`dynamics.ts packVoltage`) | **fait** (11 déc.) : `tests/dronesim-presets-ds8.test.ts` (les constantes des bancs, les stationnaires 2 697 / 1 781 / 739 rad/s, poussée/poids 3,4 / 7,36 / 4,81, stationnaires tenus par Betaflight : le whoop à 3,7 A comme son banc). **Trouvé** : la tension du pas précédent fermait une boucle de gain r0·Σu²/R_m (1,45 pour le 5″, 3,5 pour le 7″ à plein gaz) : le 7″ oscillait entre pleine tension et zéro, 237 A ; résolue implicitement (32 A, 19,6 V). **Écarts dits** : le 7″ tient 30 min en stationnaire où les bancs disent 18 (CT au bas régime, à établir) ; sa traînée réduite **estimée** ; le whoop sous-estime sa poussée à fond (courant à vide effectif) |
| DS8c | Le chemin du retour sur l'OSD d'un drone à GPS (le 7″, les drones photo : flèche depuis le nez, distance — Betaflight's home direction/distance ; `homeWay` sur l'ellipsoïde), `__bh.drone.state().home`, TARS ; la poursuite à la taille du drone (`chaseScale`) ; l'e2e `drone-families` | **fait** (11 déc.) : `tests/dronesim-home.test.ts`, `tests/dronesim-families-game.test.ts` ; l'e2e (voir DS8-preuves). **Trouvé** : la poursuite à 1,3 m quelle que soit la taille — un whoop de 6,5 cm y était un point |
| DS8-preuves | L'explorateur DSIM-F (le préréglage, la relance, l'armement, les gaz, les modes, ⌫ ; le châssis volé, le pack borné, le chemin du retour exactement sur un drone à GPS, l'OSD le même que `__bh`) ; le domaine de mutation `drone` étendu (`packVoltage`, `homeWay`, l'OSD de retour, la branche DS8 d'`airframeOf`) ; l'e2e `drone-families` | **fait** (11 déc.) : DSIM-F 31 états, 192 transitions, 0 violation, ses témoins vus ; mutation 1ᵉʳ passage `packVoltage` 4/9, `homeWay` 0/1, `airframeOf` 2/3 — les survivants des inversions de bornes sur des fonctions continues (même valeur des deux côtés : `flips: false`, comme DS7), un vrai trou (un drone photo passé par la branche DS8 aurait pris la caméra du FPV : témoin) ; après : **tous à 100 %**, 3 équivalences écrites (l'axe est sans composante verticale ; rel ± 180 à un tour près). L'e2e : 25 contrôles, run `20261211-085037` (M1 Max sans fenêtre) ; sa première prise de poursuite regardait à travers le F-35 garé (E2E-VOLS §7) |
| DS9 | Le son : `audio/drone-voice.ts` (pur : par hélice, fréquence de passage des pales B·ω/2π, sifflement des moteurs p·ω/2π, souffle autour de 2,5 × la fréquence des pales, plus rugueux dans le propwash, battement d'une hélice abîmée une fois par tour, une hélice cassée sans pales ; niveaux par le régime et la vitesse en bout de pale — **estimés**), ses voix dans `audio/engine.ts` (placées, la fusée tue dessous), `droneSound` (les voix et le dernier choc, entendu une fois), les chocs par matière ; l'invariant DSIM-S ; l'e2e `drone-sound` | **fait** (11 déc.) : `tests/dronesim-sound.test.ts` (9 tests) ; DSIM-S dans l'explorateur DSIM-F, ses trois témoins vus ; mutation `droneVoice` 8/8, `mainBpf` 3/3, `droneSound` 2/2, le directeur 3/3. L'e2e (probe, run `20261211-095731`, M1 Max sans fenêtre) : la raie des pales du 5″ à 114 Hz au ralenti, 917 Hz gaz levés (son bus de −44 à −15 dB), celle du whoop à 1 274 Hz, la fusée muette, une hélice abîmée qui bat à 206 Hz (ses tours), garé : muet. **Trouvés (dans la mesure)** : l'analyseur lissé à 0,8 mêlait chaque lecture à la précédente (un spectre périmé qui s'éteint de 2 dB par lecture) ; le 6 paires de pôles et les 3 pales du whoop mettent le sifflement au double de la fréquence des pales (le pic du spectre n'est pas toujours la raie des pales : le critère juge la raie). **Écoute A/B : à Sam** |
| DS10a | Les courses : `drone/race.ts` (pur : les portes sur l'ellipsoïde WGS84, franchies vers l'avant dans leur cadre, dans l'ordre, la porte 0 la ligne ; l'instant du passage lu entre deux images — au centième quelle que soit la cadence — ; les tours, le meilleur ; le fantôme 30 fois par seconde, gardé en texte ; le classement des dix meilleurs), `drone/courses.ts` (le Bourget, le Champ-de-Mars : **pars estimés**), `drone/gate-model.ts` (les portes dessinées — la prochaine allumée, le départ en damier — et solides, le fantôme tramé), `drone/racepilot.ts` (la démonstration : en Angle par les manches, les courbes du contrôleur inversées, 8 lois pures), `controller/dronerace.ts` (la course dans le jeu), l'OSD de course, la section « Courses de drones » du panneau des défis, `__bh.drone.races/race/demo`, TARS `drone` | **fait** (11 déc.) : `dronesim-race` (21 tests), `dronesim-racepilot` (17), `dronesim-race-game` (20) ; DSIM-RACE dans l'explorateur (5 invariants, chemin profond jusqu'à l'arrivée) ; mutation `race` : 64,3 % au premier passage (les lois de la démo prouvées seulement par des tours entiers, des gardes non vues), 98,1 % au deuxième, 100 % après les derniers témoins (6 équivalents écrits). L'e2e `drone-race` (journey, M1 Max sans fenêtre, run `20261211-114618`) : 26/26, trois tours de 48,38 · 48,44 · 48,34 s au Bourget, le fantôme à 0,23 m en moyenne (0,48 au plus), un tour du Champ-de-Mars en 37,80 s, aucun choc ni porte manquée. **Trouvés** : l'OSD affichait THR 0 sous la démonstration (il lit maintenant la radio, `state().throttle` aussi) ; un écart arrondi à zéro s'écrivait « −0.00 » ; rendue sans avoir armé, la démonstration coupait les gaz du joueur. **À Sam** : la démonstration est une fonction du jeu qui tient les manches (le §4.7 dit « TARS jamais aux manches » : elle ne passe pas par TARS, mais c'est à trancher) ; les pars. |
| DS10b | Les leçons en vol et le défi noté : `drone/lessons.ts` (pur : cinq leçons — tenir sa place, le carré, le slalom en Horizon, le premier flip, se poser sur la cible —, chaque étape jugée sur l'échantillon de l'image, tenue le temps qu'elle demande, la note à la fin et ses parts ; seuils **estimés**), `controller/dronelesson.ts` (commencée là où est le drone, ses portes — un parcours `lesson:<id>` jugé comme une course, ouvert pour le slalom, hors classement et sans fantôme — ou sa cible autour de lui ; ⇧X la recommence ; une course ou un autre appareil l'arrête), la ligne de leçon de l'OSD, la section « Leçons de drone » du panneau, `__bh.drone.lessons/lesson`, TARS `drone` ; `apprendre-drones.html` (leçons 0 à 8, écrite par un sous-agent depuis VOL-DRONES, relue) | **fait** (11 déc.) : `dronesim-lessons` (6), `dronesim-lesson-game` (5, un pilote de test par la manette), le juge ouvert dans `dronesim-race` ; DSIM-LESSON dans l'explorateur (4 invariants et leurs témoins) ; mutation `lesson` 75,6 % puis 100 % (84/84, 2 équivalents écrits) ; l'e2e `drone-lessons` (journey, M1 Max sans fenêtre, run `20261211-123724`) 27/27 : tenir sa place 100/100, la cible 95/100, le flip 100/100, par une manette Xbox simulée. **Trouvés** : pris depuis le siège du F-35, le drone était posé sous son nez (3 m devant la caméra du cockpit) et sa caméra FPV entrait dans le jet une fois monté — posé désormais 12 m devant (`DRONE_CLEAR_M`, son témoin), ou le plus loin de 12, 9, 6, 3 m hors des solides du monde (l'explorateur l'avait vu posé dans le mur de sa cour : `DRONE_CLEAR_STEPS`) ; les messages du pilote couvraient la ligne de course de l'OSD — descendue en bas au centre ; la leçon 3 de VOL-DRONES donnait A/D (le lacet) pour tenir sa place contre le vent — c'est Q/E. **À Sam** : les seuils des notes (un pilote de test sans vent fait 95 à 100). |
| DS11 | Le réseau : la sorte `drone` (6) de l'échantillon de 104 octets, son bloc dans les octets des gouvernes d'un avion (châssis, moteurs sur leur stationnaire, hélices, propwash ; `F_ARMED`), lu entre deux échantillons ; le drone des autres dessiné avec le modèle de son châssis (`drone:<châssis>`) et entendu (la voix de DS9 placée, à moins de 300 m) ; jamais pris à bord ; la course de drones de salle (`game/match.ts` mode `"drone"` : compte à rebours sur l'horloge de la salle, couloirs à 2 m, chaque page juge sa course, le temps confirmé par les autres — ses tours, leur somme —, la démonstration ne compte pas) ; la carte DRONE de la console Crew (`InstrumentDrone`, `crew/draw/drone.ts`) ; la leçon 9 du cours | **fait** (11 déc.) : `dronesim-net` (10), `dronesim-crew` (5), `net-inbound` (le match « drone »), `netmatch-classes` (2) ; DSIM-7:NET dans l'explorateur et ses témoins ; mutation `dronenet` 47,7 % puis 100 % (64/64, 1 équivalent écrit) ; l'e2e `drone-room` (journey, deux pages) passé en fenêtres visibles (run `20261211-145211`) : chacun voit l'autre drone à 2,00 m, l'entend, trois tours chacun, Ben 225,60 s, Ana 230,13 s, confirmés, même classement. **Trouvés et corrigés** : la page de l'autre plantait en dessinant un drone (ses « jets » cherchés sous sa clé de maillage) ; la frontière d'entrée (`net/inbound.ts`) jetait le match « drone » (sa propre liste des modes) ; la course posée avant que le drone soit pris ; un succès lu comme un refus (`??` sur `null`) ; le propwash envoyé en moyenne signée (négatif la moitié du temps, vu par DSIM-7) ; **l'écran de fin de tout match** : la ligne du joueur prenait la grille de 100vh de l'éditeur de missions (`.me`) — `nm-me` et sa garde. **Non fait** : un e2e avec un écran d'équipage suivant un drone ; le coût du drone des autres (dessin, voix) non mesuré ; TARS ne lance pas de match de salle (comme pour les avions) |
| DS12 | Preuves et fin : le drone dans le graphe Simulation & Systèmes (quatre machines prouvées par l'explorateur), ⌫ sur les tenues du drone photo prouvé dans tous les ordres (DSIM-P), la parité TARS/`__bh` relue (`dronesim-api`, DSIM-RACE/LESSON:PARITY), le `check:explore` complet, le gros e2e du parcours §10 sur les deux Mac | **fait en partie** (11 déc.) : graphe à 23 machines, 0 violation ; `check:explore` complet 35 explorateurs, 182 tests, 0 échec ; e2e `drone-journey` (journey, manette Xbox simulée, Champ-de-Mars) **passé sur les deux Mac** — M1 Max en fenêtre 50/50 en 358 s (run `20261211-154448`), kerr-mini plein écran 50/50 en 307 s (run `20261211-165113`). **Trouvé et corrigé** : un drone posé avant que son sol soit connu tombait dans le vide puis cassait ses quatre hélices à l'arrivée du sol ; une révision du relief sous un drone posé le projetait (44 m pour +2 m) ou ébréchait ses hélices (+0,3 m) — `DroneFlight.followGround`, ses témoins dans `dronesim-flight`. **Budgets mesurés** : `droneStep` 0,7–0,8 ms médiane sur kerr-mini (objectif ≤ 1 ms : tenu) ; 1,6–2,0 ms sur le M1 Max, mesure prise Mac non au repos (un autre Chrome ouvert) — **périmée** : refaite le 11 déc. Mac au repos (run `20261211-205332`, 50/50) : **0,40 ms en l'air, 0,50 bas, 0,60 au sol — l'objectif de 0,5 ms tenu en vol libre —, 2,00 ms en course, 1,70 en photo** (0,70 médiane sur 8 806 images ; le Mac « serious » à la fin du run : les dernières phases peut-être bridées). **Non fait** : un film du Studio ; le « ressenti » d'une hélice abîmée mesuré au pas du contrôleur ; la mutation complète du domaine `drone` (650 mutants, la nuit) |
| DS13 | Après l'essai de Sam à la manette (DS-S21–S24) : **la liste des drones** de Paramètres → Commandes → Drone (le 250 g listé deux fois, la liste décalée : construite depuis les préréglages, un test) ; **ALT HOLD** de Betaflight sur les FPV (`drone/fc/althold.ts`, le baromètre `drone/altitude.ts`, l'armement, le mixeur ; T, RB, `__bh.drone.altHold`, TARS `althold`, ⌫) ; **toute la manette** (`DRONE_PAD_BUTTONS`, `camera.onDronePadAction`) ; **la carte tactique** de l'OSD (`ui/drone-map.ts` : tuiles OSM cap en haut, trace colorée par la hauteur, départ, portes, drones de la salle ; M plein écran ; réglages `droneMap`, `droneMapRange`) | **fait** (11 déc.) : `tests/dronesim-althold.test.ts` (16 : la tenue à ±1 m 10 s et la montée à 5 m/s sur le 5″, le cinewhoop et le 7″, le whoop sans baromètre, ses témoins, la zone morte, le manche centré, le baromètre, la manette, la liste, la carte, le jeu) ; DSIM-H dans l'explorateur et ses témoins, l'interrupteur dans l'alphabet et la machine `drone-craft` ; mutants DS13 du domaine `drone` (voir le journal) ; l'e2e `drone-pad` étendu (étape 3b) passé en fenêtre sur le M1 Max, 30/30 (run `20261211-174426`) : ALT HOLD tenu 7,2–7,9 m pour 7,4 m engagé, montée 4,1 m/s au manche, la carte, M, la croix, L3, LB, View. **Trouvé et corrigé** : la liste des drones (le 250 g deux fois) ; la carte plein écran sous les crédits de données ; la mesure du lacet de l'e2e lue modulo 360° (le drone tourne ≈ 340 °/s : il semblait tourner à gauche — E2E-VOLS §7). **Non fait** : les gains d'ALT HOLD en réglages ; un journal réel de baromètre ; la photo de R3 non pressée par l'e2e (un téléchargement) |
| DS14 | Le mode « En drone » sur l'écran titre (Sam, 11 déc. : « avec une image du drone à Paris (tour Eiffel), accès facile comme l'avion, AAA ») | **fait** (11 déc.) : `ui/title/drone.ts`, l'écran `droneScreen` (six drones et leurs fiches, Paris face à la tour, le Bourget, le lac Blanc, les courses et les leçons), Changer de mode › En drone dans la pause, `TitleGame.drone` ; son image faite par le jeu au couchant (le drone en ALT HOLD devant la tour du SIG) ; les objets 3D du SIG dessinés aussi en vol (`sim.ts`) ; `tests/title-drone.test.ts`, e2e `title-drone`. **Trouvé et corrigé** : la tour du SIG absente avec un appareil ; la course depuis la pause perdue le drone déjà piloté. **Fait ensuite** (décision de Sam, 11 déc. : « Oui, pour Paris ») : un lancement à 3 km de la tour allume « Données SIG » en vol et le dit (`towerNear`) ; coupé, plus aucun objet compté (`GisModels.none()`) ; e2e `title-drone` 1/1 sur le M1 Max. **Coût mesuré** : la tour en vol, vue FPV au Champ-de-Mars, +10,0 à +14,8 ms d'image GPU sur le M1 Max chaud (runs de ce soir, `tower-cost.json`). **Ouvert** : ce coût sur kerr-mini (indisponible le soir du 11 déc.) ; un lot de détail ou de portée pour la tour en vol, à Sam |
| DS13-Flypad | La Parrot Flypad de Sam comme manette du jeu (lue par Flypad Studio en WebSocket ; demande de Sam du 11 déc.) ; la vitesse stationnaire d'ALT HOLD calculée pour chaque châssis | **fait** (11 déc.) : `input/flypad.ts`, la Flypad préférée quand elle est liée, réglage `flypad` (Manettes réseau), `__bh.flypad` ; `hoverPwmOf` (1 234 µs pour le 5″, en unités du canal : le centre de la zone morte) ; `tests/flypad.test.ts` 8/8, mutants de `hoverPwmOf` 6/6 ; e2e `flypad` 15/15 sur kerr-mini (run `20261211-200309-flypad`), la vraie Flypad Studio lue sur le M1 Max. **Trouvé et corrigé** : ALT HOLD montait sans fin manche centré (le stationnaire pris à 50 %) ; la manette Xbox branchée prenait la place de la Flypad |
| DS3-Xbox | La manette Xbox comme entrée de l'essai de Sam (DS-S20) | **fait** (11 déc.) : l'e2e `drone-pad` (19 contrôles, run `20261211-004141`). **Défaut trouvé et corrigé** : le manche droit du drone tournait aussi le regard du pilote — `lens.ts`, `tests/dronesim-radio.test.ts` avec témoin |
| DS3-preuves | Le domaine de mutation `drone` étendu à la radio, à l'assistant, à la manette et à la fusion dans `droneStep` | **fait** (10 déc.) : 103/127 au 1ᵉʳ passage ; 13 témoins ajoutés (bords des plages, manches transmis, relance au clavier, canal pris, interrupteur de mode sur CH1, radio à 4 voies, profil avant la fin), 11 égalités de lectures continues équivalentes ; **115/115** puis 1/1 |
| DS3c | L'assistant de calibration dans l'écran des manettes (`ui/radio-panel.ts`), la radio suspendue pendant qu'il est ouvert, Échap qui l'arrête d'abord ; `__bh.drone.radio()` et `drone:radio` (TARS) | **fait** (10 déc.) : défaut trouvé par son test et corrigé, `radio()` plantait pendant que l'écran suspend la radio ; l'étiquette de la radio dans la liste (elle portait le profil générique d'une manette) corrigée après le premier e2e |
| DS3d | L'e2e avec une radio simulée ; l'Acro à 30 m/s au ras du sol (la réserve de DS2f) | **fait** (10 déc.) : `drone-radio`, 35 contrôles sur le M1 Max (run `20261210-205546`) : 31,2 m/s, 5,8–7,9 m, 10 s au-dessus de 25 m/s ; images 16,7 ms médiane et 95ᵉ centile (60 i/s, vsync) ; tuiles en attente 9 au plus, 1 % des échantillons. Sur kerr-mini (plein écran, run `20261210-215902-drone-radio`, 36 contrôles après le remplacement d'une attente fixe par une attente sur condition) : 31,2 m/s, images 20 ms médiane et 41 ms au 95ᵉ centile (sa cible : 40 ms), tuiles en attente 9 au plus, 2 % des échantillons. **Non fait** : l'essai de Sam avec sa vraie radio ; Safari ; le bip (beeper) non simulé ; une seule radio lue |
| DS2f | Graphes et preuves (appareil, réglages, actions), `__bh.drone` minimal, VOL-DRONES, BH-API ; les e2e du jalon (décoller, voler, se poser sur un relief réel ; un vol rejoué du SIG en même temps) ; coût CPU sur les deux Macs ; tuiles au ras du sol à 30 m/s | **fait** (les 30 m/s au ras du sol par DS3d, `drone-radio`, sur le M1 Max). **Lot 4 (e2e du jalon) fait** : `drone-flight`, en temps réel au Bourget, par les entrées du joueur — pris, armé par U, tenu à 15 m, en avant par W 8 s (17,5 m/s, le plafond d'Angle à 60° par sa traînée), le drone du SIG joué en même temps sans se toucher, posé, désarmé, garé, repris ; 27 contrôles, passé sur le M1 Max et sur kerr-mini. Coût du vol dans la page : 0,4–0,6 ms médiane (M1 Max), 0,5 ms médiane et 1,2 ms au 95ᵉ centile (kerr-mini). Défaut trouvé et corrigé : les annonces d'altitude d'avion (« Ten ») sur le drone. **Non fait** : les 30 m/s au ras du sol, hors de portée d'Angle — l'Acro volé par un e2e et les tuiles à cette vitesse restent à faire (avec DS3, la radio). Avant : Lot 1 fait (10 déc.) : `__bh.drone` et l'outil TARS `drone` sur une seule autorité (`drone/api.ts` : état, prendre, armer, mode, relancer — les actions des touches ; jamais les manches), leur parité prouvée avec témoin (`tests/dronesim-api.test.ts`) ; ⌫ coupe le turtle (DSIM-3) et garde le mode et l'armement du pilote ; VOL-DRONES (leçon 0 et la référence), BH-API, la fiche de TARS (78 outils). **Lot 2 fait** : le drone offert au joueur — « Drone FPV » dans le choix de l'appareil (Paramètres) et `set_craft` — et **garé quand on le quitte** (désarmé à l'instant, posé sous lui s'il volait, sa batterie, son chrono et son point de décollage gardés ; repris à moins de 20 km, là où il est ; plus loin, reposé devant la caméra) ; ses réponses (OSD, lentille, contact au sol, touches) seulement quand il est piloté. **Décision (à revoir avec Sam)** : `drone` reste hors de `VESSEL_IDS`, la liste des appareils de la flotte (roue libre, amarrage, carte, sauvegarde, cycle `[` `]`) : garé, il n'est pas dessiné. **Lot 3 fait** : l'explorateur `drone-explore` (DSIM-1 borné, 2 armement, 3 ⌫, 4 machine `drone-craft`, 5 isolement, R relance ; 14 entrées par la prise, le choix de l'appareil, les touches, `__bh`, les membres `__bh.camera.drone*` et TARS, profondeur 5 et 4 chemins profonds : 71 états, 756 transitions, 0 violation, 72 arêtes sur 90, les 18 autres au cliquet avec leur raison), son domaine de mutation `drone` (45/45, 100 %). Reste : les e2e du jalon et les coûts sur les deux Mac ; DSIM-6 (réglages) et DSIM-7 (réseau) avec leurs lots |

Le drone vole comme un appareil, jamais comme le marcheur : le marcheur passe par le traceur (Sam, 10 déc.), le drone reste au
pipeline raster de la Terre (DS-S14).

## 1. Conclusion

**Oui, et le jeu peut faire mieux que les meilleurs simulateurs FPV sur ce qu'aucun n'offre : la vraie Terre.** La recherche (annexe
§1) n'a trouvé aucun simulateur qui réunisse une Terre réelle à l'échelle (relief, bâtiments, forêts, eau, météo réelle, heure et
soleil vrais) et un drone FPV acro fidèle à Betaflight. Les meilleurs (Uncrashed, Liftoff, VelociDrone, TRYP) volent dans des cartes
fermées, des « spots » scannés ou des pistes. Ici, on décolle de n'importe où : la Mach Loop galloise, un parc de Paris, un col des
Alpes, une vallée de Californie. Et tout cela dans un navigateur, sans installation.

**Mais la réputation d'un simulateur de drone se joue d'abord sur le « feel ».** C'est ce que les pilotes jugent et ce que la
recherche classe en tête (annexe §10). Le plan met donc d'abord le moteur de vol au niveau des meilleurs, avant les cartes et les
courses :

1. **Pas « flottant »** : masse, inerties, poussée quadratique, traînée du corps et des rotors, chute libre justes. C'est la plainte la
   plus répétée contre Uncrashed et Liftoff.
2. **Betaflight exact** : les cinq sortes de rates au bit près, la courbe des gaz, l'airmode, Angle et Horizon, le turtle, la boucle
   PID avec feedforward, TPA, anti-gravity et I-term relax. Liftoff 2.0, Uncrashed 3.0 et TRYP y ont tous convergé en 2026.
3. **La traînée des rotors, la perte de poussée en vol rapide, le retard des moteurs**, qui dominent dès qu'on va vite.
4. **Le propwash et l'état d'anneau tourbillonnaire qui naissent de l'aérodynamique**, pas d'un interrupteur. Liftoff l'a appris à
   ses dépens : un contrôleur parfait dans un air parfait les efface (annexe §3).
5. **Une latence d'entrée basse et constante** : la physique et le contrôleur en pas fixes de l'ordre du kHz, l'entrée lue au moment
   de l'image.
6. **Les radiocommandes en vrai** : profils par identifiant USB, calibration, modes 1 à 4, interrupteurs AUX pour armer, changer de
   mode, retourner le drone.
7. **Les collisions justes** : la deuxième plainte la plus répétée. Avec dégâts d'hélices et retournement (turtle).

Le plan ajoute un appareil de plus à côté du F-35, de l'A320 et des vaisseaux, avec tout ce que le projet exige d'un appareil :
réglages dans l'interface, actions par l'interface, `__bh` et TARS, état borné et prouvé par un explorateur, ⌫ qui coupe les
automatismes, réseau, documentation et cours de pilotage.

## 2. Ce que font les meilleurs (recherche, annexe §1)

| Simulateur | Ce qui est loué | Ce qui est reproché | Ce qu'on en retient |
|---|---|---|---|
| **Uncrashed** (Luminite, 2021 → « Physics 3.0 » oct. 2026) | Les images, les décors urbains, les poursuites de voitures, l'éditeur, les replays (30 min, 0,25–8×, export) | « Flottant », chute trop lente ; collisions imprévisibles ; pas de réglage PID avant oct. 2026 ; affaissement batterie seulement en option ; aucun parcours de formation | Le niveau d'image et les replays à égaler ; la chute et les collisions à battre |
| **Liftoff** (LuGus, 2018 → 2.0 déc. 2026) | Le plus grand catalogue de drones et de pistes ; physique mesurée en soufflerie ; rates Betaflight ; éditeur de pistes à splines | « Flottant » ; collisions ; tutoriels qui mettent le vol en pause ; propwash ajouté artificiellement (42 % par défaut) | Le propwash doit naître de l'air ; ne jamais arrêter le vol pour enseigner |
| **VelociDrone** | La physique de course jugée la plus réaliste ; lobbies de 10 ; chronométrage RotorHazard | Images « atroces », peu de drones, tutoriels pauvres | La précision de course et le multijoueur stable |
| **TRYP FPV** | Spots réels scannés (dont la tour Eiffel) ; propwash et VRS par hélice ; batterie avec courant et affaissement ; import de la config Betaflight ; enregistrement blackbox (bêta nov. 2026) | Optimisation ; drones un peu lourds | La validation par blackbox et l'import Betaflight |
| **DJI Flight Simulator / Virtual Flight** | La formation aux drones photo et à l'Avata | Fermés, liés à la marque | Les vitesses et limites des modes N/S/C (sans marque chez nous) |

**Le constat commun** : en 2026, tous convergent vers Betaflight (rates Actual par défaut, courbe des gaz), vers la batterie qui
s'affaisse, les dégâts d'hélices et le turtle. Les reproches restent les mêmes : flottant, collisions, formation. Le navigateur a
déjà un pair, WebFPV, dont la physique est « encore en chantier ».

## 3. Ce que le jeu a déjà (lu dans le code, 10 déc. 2026)

| Ce qui existe | Où | Ce que le drone en fait |
|---|---|---|
| Le registre des appareils : `VesselId`, `VesselDef` (masse, inerties, moteurs, montures de caméra, aéro), `switchVessel` au pas suivant | `src/vessels.ts`, `controller/fleet.ts` | Un appareil `drone` de plus, son châssis choisi par réglage (comme `f35Variant`) |
| Le vol = la pose de la caméra, intégrée par `flyHome` en sous-pas (Verlet, 4 ms près du sol, `subCap`) ; l'attitude par une consigne de vitesse angulaire `pilot.omega` à la cadence de l'image | `controller/motion.ts`, `pilot.ts` | **Insuffisant pour un drone** : son attitude est son vol. Il lui faut sa propre dynamique à 6 degrés de liberté et son contrôleur en pas fixes rapides (§4.2) ; la caméra reçoit sa pose |
| Le sol de contact au niveau des tuiles de contact, quelle que soit la caméra ; WGS84, géoïde | `heightOverGround`, `earthHeightSampler`, PLAN-J2 | Le sol du drone, le décollage, l'atterrissage, l'effet de sol |
| **Les collisions du marcheur** : capsules contre troncs, houppiers et bâtiments (polygones, ponts, toits), et les bâtiments maillés proches | `system/scenery-contact.ts` (`at`, `collisionLines`), `setNearBuildingsContact` | Le jeu de collisions local du drone (§4.5), interrogé à chaque image, testé à chaque sous-pas |
| Le vent : loi de puissance, turbulence de Dryden, rafales ; la météo réelle | `wind.ts`, `weather.ts`, `realweather.ts` | Le vent du drone ; la turbulence à reprendre près des obstacles (DS5) |
| Les périphériques : toutes les manettes et HOTAS à la fois, profils par modèle, calibration, zone morte, courbe, levier absolu | `input/axes.ts`, `devices.ts`, `profiles.ts`, `ui/pads-screen.ts` | **Aucun profil de radiocommande** : à ajouter (EdgeTX 1209:4F54…), avec ses interrupteurs AUX et ses modes 1–4 (DS3) |
| Les défis du F-35 : portes franchies dans leur cadre, temps, pénalités, médailles ; le juge des figures de voltige | `game/challenges.ts`, `controller/challenge.ts`, `game/aerobatics.ts` | Les portes et le chronométrage des courses ; le juge pour les figures acro (DS10) |
| L'enregistreur et le replay, le Studio (films) | `game/recorder.ts`, `game/replay.ts`, `src/studio/` | Les replays longs, les fantômes, les films |
| Le réseau : 4 pilotes par salle, échantillons binaires de 104 octets à 30 Hz, interpolation de Hermite, sortes `KINDS` | `src/net/proto.ts`, `net/remote.ts` | Une sorte `drone` ; son visuel (tours des moteurs, châssis, nacelle) ; les courses de salle (DS11) |
| La console Crew (instruments à 4 Hz par blocs optionnels) | `src/crew/`, événement `instruments` | Un bloc drone (batterie, mode, armé) ; pas de poste dédié (DS-S5) |
| Le quadricoptère générique (748 triangles, sans marque) et les vues du drone (nacelle, autour, poursuite, tour) | `sig-drone` : `gis/drone-model.ts`, `gis/drone-session.ts` | Le modèle du drone photo, mis à l'échelle par châssis ; les autres familles ont leur forme (DS2, DS8). **Il n'est pas encore sur `main`** : repris au merge de `sig-drone`, sans collision de noms ni de chemins (§4.8) |
| Les preuves : explorateurs (`tests/verify/`), banc de mutation par domaine, carte des preuves, graphe Simulation & Systèmes | `src/verify/`, `src/sim/graph/` | Un explorateur `drone-explore`, un domaine de mutation `drone`, le drone dans le graphe (DS12) |

## 4. Architecture : qui possède quoi

### 4.1 Un domaine `src/drone/`, pur autant que possible

| Module | Responsabilité |
|---|---|
| `airframe.ts` | Le châssis : masse, inerties, bras, hélices (diamètre, pas, pales), moteurs (KV, résistance, courant à vide, constante de temps), batterie (cellules, capacité, résistance interne), aire projetée, caméra (inclinaison, champ), conduits (whoop). Les préréglages des quatre familles. **Pur.** |
| `motor.ts`, `prop.ts` | Le moteur : tension, courant, couple, vitesse avec son retard, sa puissance plafonnée. L'hélice : poussée et couple par CT et CQ selon le rapport d'avancement (perte de poussée en vol rapide, en descente). **Purs.** |
| `battery.ts` | La batterie : tension à vide selon la charge, affaissement sous courant (modèle de Thévenin), capacité consommée. **Pur.** |
| `aero.ts` | Traînée du corps par aire projetée selon l'incidence, traînée des rotors linéaire en vitesse, effet de sol, sillage et VRS, gain des conduits. **Pur.** |
| `dynamics.ts` | Le corps rigide : quaternion, vitesses angulaires (équations d'Euler), forces et couples sommés, intégration en pas fixes ; repère local est-nord-haut ancré près du drone, gravité selon la normale WGS84, réancré quand il s'éloigne. **Pur.** |
| `fc/rates.ts` | Les cinq formules de rates de Betaflight, au bit près ; la courbe des gaz (milieu, expo). **Pur.** |
| `fc/pid.ts`, `fc/filters.ts`, `fc/mixer.ts` | La boucle PID de Betaflight (P, I, D, feedforward, TPA, anti-gravity, I-term relax, limite de somme), ses filtres (gyro et D-term), le mixeur avec l'airmode. **Purs.** |
| `fc/modes.ts` | L'automate des modes : désarmé, armé, Acro, Angle, Horizon, Acro Trainer, turtle, contrôle de départ ; les règles d'armement. Pour le drone photo : position GPS (lente, normale, sport), ATTI, tenue d'altitude. **Machine déclarée** (`src/verify/machines/drone.ts`). |
| `gimbal.ts` | La nacelle 3 axes du drone photo : plages, vitesse, stabilisation. **Pur.** |
| `sensors.ts` | Bruit du gyro, bruit et dérive GNSS (la tenue de position qui flotte d'un mètre), baromètre. **Pur.** |
| `flight.ts` | **Le propriétaire du vol du drone** : il lit les commandes, avance contrôleur et dynamique en pas fixes, consulte le jeu de collisions, publie la pose. Un seul propriétaire, comme `DroneSession` pour la lecture d'une trace. |
| `colliders.ts` | Le jeu de collisions local (§4.5). |
| `osd.ts` | L'OSD FPV (Betaflight) et le HUD du drone photo. |

### 4.2 Le temps : un pas fixe rapide sous l'image

- **Contrôleur et dynamique à 2 kHz en pas fixes**, avec un accumulateur sous chaque image (≈ 33 pas à 60 images/s).
  Betaflight tourne de 1 à 8 kHz. Betaflight SITL recommande un pas de physique de 2,5 ms au plus. Flightmare sépare la physique
  (jusqu'à 200 kHz) du rendu. Le pas est un levier mesuré : 1, 2, 4 ou 8 kHz, son coût et son effet sur la réponse jugés en DS1.
- **L'entrée est lue au moment de l'image** (Gamepad API ; Chromium interroge à 4 ms, environ 2 ms de retard moyen) et tenue sur les
  pas de l'image. Aucune latence ajoutée (DS-S6).
- **La présentation** prend la pose du dernier pas : aucun retard d'un pas ajouté par une interpolation.
- **Pause, gel, `__bh.step`** : le drone suit le temps de scène comme les autres appareils (§19.3 de la stratégie) ; l'accélération
  du temps est refusée en vol (un drone ne vole pas à ×4).
- **Surcharge** : si une image manque, les pas sont plafonnés (pas de spirale de rattrapage) et l'écart est compté.

### 4.3 L'appareil dans le jeu

- **Un `VesselId` `drone` et un réglage de châssis** (`settings.droneAirframe` : un préréglage ou un châssis du joueur), comme le
  F-35B/C par `f35Variant`. Un seul appareil, quatre familles : le réseau, le graphe et les preuves n'ont qu'un appareil de plus.
- **Le choix** : par le même sélecteur d'appareil que les autres. **Décollage là où l'on est** : le drone posé au sol devant la
  caméra (sur un sol libre, `clearStand`), ou sur une porte de départ de course.
- **La pose** du drone est donnée à la caméra et à la flotte comme celle de l'appareil volé ; `flyHome` et `pilot.step` ne
  s'appliquent pas à lui (le contrôle est le sien : `isPlane`, `jetStep`, `keepKey` refusés, comme le veut VERIFICATION-FORMELLE §3.3).
- **⌫ (tout relâcher)** — point tranché par défaut (§11.2) : il coupe les automatismes du drone photo (tenue de position, tenue
  d'altitude), le contrôle de départ et le turtle ; il **ne change pas** le mode de vol choisi par le pilote (Acro, Angle, Horizon :
  c'est la loi de l'appareil, comme la loi de vol du F-35 reste). Le drone photo passe alors en ATTI et le dit.
- **Le crash** ne met pas la partie en pause (au contraire du F-35 en solo) : un drone se relance en une touche, comme dans tous les
  simulateurs FPV. Hélices cassées, drone retourné : le turtle, ou la relance.

### 4.4 Les vues

| Vue | Pour |
|---|---|
| **FPV** : la caméra du drone, inclinée de 0 à 60° (réglage), champ réglable, image propre, OSD | FPV et whoop |
| **Nacelle** : la caméra 3 axes du drone photo, son inclinaison commandée par une molette ou un axe | Drone photo |
| **Poursuite, autour, tour** (celles du drone rejoué de `sig-drone`) | Toutes les familles, replays, films |

Pas de vue « à vue » depuis le point de décollage (DS-S11).

Le champ FPV large charge plus de tuiles et de bâtiments qu'une vue d'avion : son coût se mesure dès DS2, au ras du sol à 30 m/s.

**Toutes ces vues passent par le raster de la Terre (DS-S14)**, au profil du jeu près du sol. Le traceur ne dessine jamais le drone.
Le modèle 3D du drone est une passe de l'appareil du raster, comme celui du drone rejoué de `sig-drone`. Le Studio filme le drone en
raster.

### 4.5 Les collisions : un jeu local, testé à chaque pas

- **À chaque image**, `colliders.ts` rassemble ce que le drone peut toucher avant l'image suivante (sa vitesse × l'image + une marge) :
  le sol de contact en petite grille, les troncs et houppiers (`SceneryContact`), les polygones de bâtiments et leurs toits, les
  bâtiments maillés proches (`nearBuildings`), les objets SIG, les autres appareils proches.
- **À chaque pas de 0,5 ms**, la sphère du drone (et ses quatre hélices, des disques) est testée contre ce jeu seulement.
- **La réponse** : restitution et frottement par matière (sol, béton, branche, eau qui noie), dégâts selon l'énergie de l'impact :
  hélice abîmée (poussée réduite, vibration injectée dans le gyro), hélice cassée, drone retourné. Le turtle (moteurs inversés) le
  remet à l'endroit s'il lui reste des hélices.
- **Ce qui manque au monde** : aucun intérieur de bâtiment. Le whoop vole dehors (parcs, ruelles, forêts, sous les ponts). Des
  troncs procéduraux ne coïncident avec le dessin qu'à leur précision (le réglage « hitboxes » du marcheur les montre).

### 4.6 Les réglages (DS-S8)

| Réglage | Où | Contenu |
|---|---|---|
| **Rates** | Paramètres (joueur) | Sorte (Actual par défaut, Betaflight, Quick, KISS, Raceflight), centre, maximum et expo par axe ; courbe des gaz (milieu, expo) ; la courbe tracée en direct |
| **Châssis** | Paramètres | Préréglage, masse, moteurs (KV), hélices, batterie (cellules, capacité), caméra (inclinaison, champ) |
| **Contrôleur** | Labo (expert) | PID par axe, feedforward, TPA, anti-gravity, I-term relax, filtres, airmode, limites d'angle (Angle, Horizon, Acro Trainer) |
| **Radiocommande** | Paramètres → Manettes | Mode 1–4, calibration, interrupteurs AUX (armer, mode, turtle, bip) |
| **Drone photo** | Paramètres | Vitesse (lente, normale, sport), ATTI, inclinaison de la nacelle |

- Chaque préréglage est modifiable ; les châssis du joueur sont gardés par profil et s'exportent ou s'importent en JSON.
- **Import d'un `diff` Betaflight** (CLI) pour les rates, les PID et les filtres, comme TRYP (DS6) : le joueur retrouve son drone.
- Tout réglage apparaît dans Paramètres ou Labo et dans le graphe de vérification (CLAUDE.md, VERIFICATION-FORMELLE §3.1).

### 4.7 TARS et `__bh`

`__bh.drone` : armer, désarmer, mode, châssis, rates, état (pose, vitesses, moteurs, batterie, mode, dégâts), télémétrie au pas du
contrôleur, export d'un journal façon blackbox. TARS : l'outil `drone` avec les mêmes actions (régler, armer, changer de mode,
décoller du lieu dit), jamais le pilotage aux manches. Parité TARS / `__bh` prouvée comme pour le drone rejoué (D5 de PLAN-DRONE-AAA).

### 4.8 Cohabiter avec le drone rejoué du SIG (le merge de `sig-drone`)

> Sam, 10 déc. 2026 : « Il faudra s'assurer qu'il n'y ait pas de collision entre drone du SIG et drone sim, car ensuite on mergera
> les deux. »

Les deux branches seront mergées. `sig-drone` ([PLAN-DRONE-AAA](PLAN-DRONE-AAA.md)) a déjà pris des noms et touché des fichiers
communs ; relevé sur `sig-drone` à `88580eb44` (79 fichiers, base `69f2d5c02`). **Règle : le simulateur ne reprend aucun nom du drone
rejoué pour autre chose, ne passe par aucun de ses chemins, et chacun des deux ignore l'état de l'autre.** Le vocabulaire : le
*drone rejoué* (SIG, une trace lue) et le *drone piloté* (le simulateur, un appareil).

| Ce que `sig-drone` possède déjà | Ce que fait le simulateur |
|---|---|
| Le code `src/gis/drone-model.ts`, `drone-package.ts`, `drone-session.ts`, `track*.ts`, `photo.ts` ; les types `DroneSession`, `DroneManifest`, `DronePackage`, `DronePhoto`, `DroneScan`, `DroneShot`, `DroneCamera`, `DroneFlight`, `DroneError`, les constantes `DRONE_MESH`, `DRONE_FORMAT`, `DRONE_VERSION`, `DRONE_MANIFEST`, `DRONE_LIMITS` | Il vit dans `src/drone/`. Ses types se nomment par ce qu'ils sont (`Airframe`, `Motor`, `Prop`, `Battery`, `FcState`, `Rates`, `DroneSim`…), jamais `Drone` + un nom de la liste ; aucune constante `DRONE_*` |
| Le sujet de caméra `drn:<objet>` (`droneSubject`, `droneFeature`) ; `subjectcam.ts` donne à `drn:` en vue `aboard` l'objectif de la nacelle, `rig.ts` une distance mini de 2,5 m | Le drone piloté est un appareil (`VesselId` `drone`) : la caméra le suit comme le F-35, jamais par un sujet `drn:`. **Le préfixe `drn:` reste aux drones rejoués** |
| Les vues de lecture (`TrackView`) : `gimbal`, `around`, `chase`, `tower`, `director` | Les mêmes noms pour les mêmes vues (§4.4), plus `fpv`. L'objectif de la nacelle et la distance mini sortent au merge dans une fonction commune lue par les deux, au lieu d'un test sur `drn:` et d'une copie |
| Le maillage du quadricoptère, `DRONE_MESH` (748 triangles), et sa clé de débogage `drone-model` | Au merge, le maillage monte dans un module partagé que le SIG importe ; la clé `drone-model` reste au drone rejoué, le drone piloté prend `drone-craft` |
| Le paquet `kerr-drone` (`kerr-drone.json`, format et version) | Le journal façon blackbox a son propre format, `kerr-dronelog`, refusé par le lecteur de paquets (et l'inverse). Le rejouer dans le SIG sera un export explicite, à décider plus tard |
| `__bh.gis.track` et `__bh.gis.photo` ; l'outil TARS `gis` (ses ops `track`, `photo`, `show`) | `__bh.drone` et un outil TARS `drone`, nouveaux. Les deux descriptions disent de quel drone elles parlent (« le drone piloté », « le vol d'un drone rejoué »), pour que TARS ne les confonde pas ; un test de TARS le vérifie (DS12) |
| L'explorateur `track-play-explore` (TRK-1…8), la machine `track-play`, le domaine de mutation `track` | L'explorateur `drone-explore`, les machines `drone-arming` (l'armement, par boucle) et `drone-craft` (le drone dans le jeu), le domaine `drone` ; les invariants se nomment **DSIM-1…7** (pas `DRN-`, trop proche du sujet `drn:`) |
| Les e2e `drone-photos`, `drone-play`, `drone-scan`, `drone-track` ; les tests `tests/gis-drone-*.test.ts` ; les données `tests/fixtures/drone/` | Le préfixe `dronesim-` partout : `tests/e2e/dronesim-*.e2e.test.ts`, `tests/dronesim-*.test.ts`, `tests/fixtures/dronesim/` |
| Les traductions `fr-gis.ts`, où « the drone » est le drone rejoué | Un fichier `fr-drone.ts`. La table est indexée par le texte anglais : une clé déjà traduite ailleurs garde sa traduction, et une clé au sens différent s'écrit autrement (« the flown drone », « the quad ») |
| Les docs : PLAN-DRONE-AAA, le manuel du joueur du SIG (D7) | PLAN-DRONE-SIM-AAA et VOL-DRONES (le cours et la référence du vol). Chaque document renvoie à l'autre : piloter, c'est VOL-DRONES ; rejouer son vol, c'est le SIG |

**L'ordre de merge.** `sig-drone` touche des fichiers communs : `main.ts` (+428 lignes), `renderer.ts`, `camera/subjectcam.ts`,
`controller/rig.ts`, `ai/game-tools.ts`, `verify/explorers.ts`, `scripts/mutate.ts`, `i18n/fr-settings.ts`,
`systems/graph/completeness*.ts` et `ui/graph/current.ts`. Le simulateur les touchera aussi à partir de DS2. Donc :
- DS0 et DS1 ne touchent que `src/drone/` et leurs tests : aucun conflit possible ;
- **`sig-drone` est mergé dans `main` avant DS2**, puis `drone-sim` reprend `main` (merge) avant d'écrire une ligne de DS2 ;
- si Sam préfère l'ordre inverse, la même règle vaut à l'envers : la branche qui arrive en second reprend l'autre avant de toucher un
  fichier commun.

**Les deux drones ensemble, en jeu** (prouvé par DSIM-5, et par TRK-3 et TRK-5 côté SIG) :
- un vol rejoué pendant que l'on pilote est le cas « un appareil est piloté » du SIG, sans exception : le drone rejoué vole dans
  l'espace aérien, la caméra reste sur le drone piloté ;
- le drone rejoué est un fantôme : le drone piloté ne le heurte pas (comme un fantôme de course). Les objets 3D du SIG, eux, sont des
  obstacles (§4.5) ;
- armer, piloter, casser ou relancer le drone piloté ne change rien à la lecture ; arrêter, chercher ou masquer une lecture ne change
  rien au drone piloté ;
- ⌫ garde son sens en vol : relâcher les commandes et couper les automatismes du drone piloté (DSIM-3). Ce que ⌫ fait à une lecture
  en cours pendant ce temps se décide au merge, puis se prouve par un témoin.

## 5. Les modèles physiques (recherche, annexe §3)

- **Corps rigide** : poussée Σ k_η ω², couple de lacet Σ ±k_m ω², équations d'Euler ; c'est la structure de RotorPy et de Swift
  (le drone de l'université de Zurich qui a battu des champions, Nature 2023 : 870 g, ≈ 35 N de poussée statique, rapport 4,1).
- **Moteur** : premier ordre ω̇ = (ω_c − ω)/τ_m (RotorS : 1/80 s à la montée) ; tension, courant, puissance plafonnée (Liftoff 6.0).
  Un 5″ met « jusqu'à 50 ms ou plus » à atteindre son plein régime (Oscar Liang). Les constantes viennent de bancs de poussée publics ;
  la recherche n'a trouvé aucune base ouverte de moteurs FPV : **à établir en DS0** sur des sources citées.
- **Hélice** : CT et CP selon le rapport d'avancement J (base de l'UIUC, des centaines de petites hélices) ; la perte de poussée en vol
  rapide et en descente.
- **Traînée des rotors**, linéaire en vitesse (battement des pales, traînée induite) : dominante dès que le drone va vite (Faessler,
  Franchi, Scaramuzza) ; **traînée du corps** par aire projetée selon l'incidence (Liftoff l'échantillonne sur 42 angles).
- **Effet de sol** (gym-pybullet-drones) ; **VRS** : jusqu'à 20 % de poussée perdue en descente, avec des fluctuations qui croissent
  avec la vitesse de chute (NASA, Veismann 2021 ; modèle temps réel de Johnson).
- **Propwash** : les hélices qui retraversent leur propre sillage en descente et en virage serré ; il naît du modèle de sillage et de
  la turbulence, le PID le combat (D-term). **Aucun interrupteur « propwash ».**
- **Batterie** : modèle à boîte grise de Bauersfeld & Scaramuzza, tension à 1,3 % près ; affaissement actif par défaut.
- **Bruit des capteurs** : gyro bruité, filtré comme le fait Betaflight ; vibrations des hélices abîmées.
- **Modèles appris** (NeuroBEM : erreur moitié moindre) : hors de ce plan ; un résidu appris pourra s'ajouter si la validation le
  demande.

## 6. Les familles et leurs préréglages

| Famille | Ce qui la distingue | Ce qu'on sait de source |
|---|---|---|
| **FPV 5″ freestyle / course** | Acro, airmode, rates rapides, caméra inclinée 20–35° (freestyle) ou 35–60° (course) | Rates par style (Oscar Liang) : freestyle centre 100–200 °/s, max 800–1000 °/s, expo 0,5–0,7 ; course 150–250 / 600–800 / 0,4–0,6 |
| **Tiny whoop / cinewhoop** | Conduits autour des hélices, petits et légers, très sensibles au propwash, caméra 10–25° | Whoop : 250 / 1100 / 0,55 (Oscar Liang) ; expo des gaz 0,6–0,8 |
| **FPV longue portée (7″)** | Grandes hélices, autonomie, vols de vallées et de montagnes ; OSD de retour (flèche, distance) | Masses et autonomies **à sourcer en DS8** |
| **Drone photo** | Gaz centrés (le manche = vitesse de montée), position GPS, ATTI, nacelle 3 axes | Classe 250 g (Mini 4 Pro, manuel DJI) : normal 12 m/s et 30° d'assiette, sport 16 m/s, inclinaison max 35°, montée/descente 5/5/3 m/s (S/N/C), stationnaire ±0,1 m (vision) ou ±0,5 m (GNSS) |

Les valeurs non sourcées d'un préréglage s'écrivent « à établir » ; aucune n'est inventée. Les préréglages n'ont **aucun nom de
marque** (règle du projet : « drone photo 250 g », pas « Mini »).

## 7. Les modes de vol (recherche, annexe §2)

### 7.1 FPV (Betaflight, `master` du 8 déc. 2026)

| Mode | Ce qu'il fait | Valeur par défaut de Betaflight |
|---|---|---|
| **Acro** (rate) | Les manches commandent la vitesse de rotation | ±1998 °/s au plus |
| **Angle** | Les manches commandent l'assiette | 60° (`angle_limit`) |
| **Horizon** | Se remet à plat au centre, laisse retourner manches à fond | `horizon_limit_degrees` 135, délai 500 ms |
| **Airmode** | Garde l'autorité des PID à gaz nuls | — |
| **Acro Trainer** | Acro borné en angle | 20° |
| **Turtle** (retournement) | Moteurs inversés pour se remettre à l'endroit | — |
| **Contrôle de départ** | Départ de course | tangage seul, gaz 20 %, gain 40 |

Les modes à GPS de Betaflight (GPS Rescue, AltHold, PosHold) ne servent pas au FPV ici (DS-S3 les réserve au drone photo).

### 7.2 Drone photo

| Mode | Ce qu'il fait |
|---|---|
| **Position, lente / normale / sport** | Les manches commandent une vitesse ; lâchés, il freine et reste sur place ; l'altitude tenue ; le manche des gaz est une vitesse de montée. Les limites par vitesse : §6 |
| **ATTI** (choisi par le pilote) | Il se remet à plat et tient l'altitude, sans tenir sa place : il dérive avec le vent |
| **Tenue d'altitude** | Ce qui reste quand le GPS manque (ATTI automatique, comme les drones réels) |

Pas de suivi, de vol programmé ni de prise de vue automatique (DS-S3), ni de retour au point de départ ou d'atterrissage forcé
(DS-S10) : le drone photo vole libre, sa batterie vide le fait descendre faute de puissance.

## 8. Les entrées (recherche, annexe §5)

- **Radiocommandes EdgeTX** (RadioMaster, Jumper, TBS…) en joystick USB : 1209:4F54, 8 axes et 24 boutons en mode classique, voies
  CH1–8 en axes ; l'ordre des axes change selon l'API (DirectInput, Multimedia). **Profil par identifiant + assistant de calibration**
  : les manches à leurs butées et au centre, le manche des gaz non centré détecté, les interrupteurs AUX lus par seuils.
- **Modes 1–4** au choix ; mode 2 par défaut.
- **Liens sans fil** (ExpressLRS en Bluetooth ou WiFi) : vus comme des manettes ; leur cadence moindre (≈ 100–150 Hz) est dite.
- **La radio FPV de DJI** se vend compatible avec les simulateurs ; sa détection varie : un profil si elle répond.
- **Manette de jeu** : la disposition des simulateurs (gauche gaz et lacet, droite tangage et roulis), le gaz par la gâchette ou le
  stick ; **clavier** : surtout pour le drone photo (gaz centrés).
- **Safari** : une régression de 2024 ignorait certains joysticks ; son état actuel n'est pas confirmé (à vérifier en DS3).
- La Gamepad API ne garantit pas l'ordre des axes d'un périphérique inconnu (`mapping == ""`) : le profil et la calibration sont
  obligatoires, comme pour les HOTAS.

## 9. Les lots

Chaque lot suit les règles AAA du projet : tests unitaires, explorateur et preuves dans le même lot, e2e en fenêtre quand Sam regarde
(`E2E_HEADED=1`), captures et graphiques montrés dans T3, références du code (BH-API, VOL-DRONES, E2E-CATALOGUE, GRAPHICS-PIPELINE)
tenues dans le même lot, journal et carnet des réglages.

| Lot | Contenu | Fini quand |
|---|---|---|
| **DS0 · Le cœur pur** | `airframe`, `motor`, `prop`, `battery`, `aero` (traînées), `dynamics` ; les rates de Betaflight au bit près ; les constantes du 5″ établies sur sources citées | Tests unitaires : les cinq rates contre des vecteurs tirés du code de Betaflight ; stationnaire à la poussée égale au poids ; chute libre et vitesse limite ; conservation sans forces ; aucun `NaN` sur entrées extrêmes |
| **DS1 · Le contrôleur de vol** | PID, filtres, mixeur avec airmode, modes Acro/Angle/Horizon/Acro Trainer/turtle/contrôle de départ, règles d'armement ; la machine déclarée ; un banc de validation hors jeu (Betaflight SITL, journaux blackbox publics NeuroBEM si leur licence le permet) | Réponse indicielle (montée, dépassement) et spectre comparés au SITL et aux journaux, écarts écrits ; pas de 1/2/4/8 kHz mesurés (coût, réponse) |
| **DS2 · Le drone dans le jeu** | **Avant tout : `sig-drone` mergé dans `main`, puis `main` repris dans `drone-sim` (§4.8).** `VesselId` `drone`, `flight.ts`, sol et décollage, vues FPV, poursuite, autour, tour ; le modèle 3D par famille ; OSD de base ; relance en une touche | e2e : décoller, voler, se poser sur un relief réel ; un vol rejoué du SIG pendant le vol, les deux drones indépendants ; coût CPU mesuré sur les deux Macs ; tuiles au ras du sol à 30 m/s mesurées |
| **DS3 · Les radiocommandes** | Profils EdgeTX et génériques, assistant de calibration, modes 1–4, AUX ; dispositions manette et clavier | e2e avec une radio simulée (fausse manette, comme les HOTAS) ; essai de Sam avec sa vraie radio |
| **DS4 · Collisions et dégâts** | Jeu de collisions local, réponse, dégâts d'hélices, turtle, batterie vide | e2e : entre des arbres, contre un mur, sous un pont, retourné puis turtle ; témoins positifs (une collision manquée injectée est vue) |
| **DS5 · L'air** | Traînée des rotors, perte de poussée selon J, effet de sol, sillage, propwash et VRS émergents ; vent et turbulence (Dryden), sous le vent des obstacles | Les effets mesurés contre la littérature (VRS ≤ 20 % de perte, NASA) ; propwash visible dans le gyro en descente, absent en air calme et en montée |
| **DS6 · Réglages et préréglages** | Éditeur de rates avec courbe, constructeur de châssis, PID au Labo, préréglages, profils, export et import, `diff` Betaflight | Parité réglages (UI ↔ code ↔ graphe), `settings-parity` passé ; import d'un `diff` réel |
| **DS7 · Le drone photo** | Position lente/normale/sport, ATTI, tenue d'altitude, gaz centrés, nacelle 3 axes, bruit GNSS, HUD | Vitesses, assiettes, montées et freinages contre la classe 250 g (§6) ; **contre les vols réels de Sam** (journaux de l'atelier, restés privés : seuls des écarts chiffrés entrent au dépôt) |
| **DS8 · Whoop, cinewhoop, longue portée** | Conduits, petits châssis, caméra basse ; 7″, autonomie, OSD de retour | Chaque famille volée par son e2e ; ses constantes sourcées |
| **DS9 · Le son** | Les moteurs par leur régime, le propwash entendu, les chocs, l'hélice abîmée | Écoute A/B et spectres |
| **DS10 · Courses, spots, formation** | Portes et chronométrage (juge des défis), spots sur la vraie Terre (lieux publics), fantômes, classements locaux ; leçons **sans arrêter le vol** et défis notés ; cours VOL-DRONES (partie I) et page `apprendre-drones.html`, son e2e qui vole les recettes | Un circuit volé trois tours avec fantôme ; les leçons volées par leur e2e |
| **DS11 · Réseau** | Sorte `drone`, visuel (tours des moteurs, châssis, nacelle), drones des autres vus et entendus ; courses de salle (compte à rebours, portes jugées chez chacun et confirmées, résultats) ; bloc drone de la console Crew | e2e à deux pages : une course à deux ; 4 pilotes par salle au plus (DS-S13) |
| **DS12 · Preuves et fin** | Explorateur `drone-explore`, domaine de mutation `drone`, graphe Simulation & Systèmes, parité TARS/`__bh` ; docs (BH-API, VOL-DRONES, E2E-CATALOGUE, carte des docs) ; le gros e2e du parcours (§10) sur les deux Macs ; un film du Studio | `check:explore` complet passé ; mutation ≥ 90 % ; parcours montré à Sam |

**Les invariants de l'explorateur** (`drone-explore`, sur le vrai code, toutes les suites d'actions jusqu'à une profondeur) :
- **DSIM-1 BORNÉ** : aucun `NaN`, vitesses, régimes, tensions et angles dans leurs bornes, quelle que soit l'entrée ;
- **DSIM-2 ARMEMENT** : on n'arme ni gaz levés, ni en mode tenue (comme Betaflight), ni retourné hors turtle ; désarmé, aucun moteur ne
  tourne ;
- **DSIM-3 ⌫** : tout relâcher coupe 100 % des automatismes (tenues, contrôle de départ, turtle) et le dit ; le mode du pilote reste ;
- **DSIM-4 MODES** : chaque pas est une arête de la machine déclarée ;
- **DSIM-5 ISOLATION** : changer d'appareil ne laisse rien du drone (aucune variable, aucun mode, aucun son), et le drone ne reçoit
  aucune commande d'avion. Le drone piloté et un drone rejoué du SIG ne partagent aucun état : les actions de l'un, dont la lecture,
  laissent l'autre identique, et la caméra n'est jamais sur un sujet `drn:` quand elle suit le drone piloté (§4.8) ;
- **DSIM-6 RÉGLAGES** : un réglage changé en vol est pris au pas suivant, les rates affichés sont ceux qui volent ;
- **DSIM-7 RÉSEAU** : l'échantillon envoyé est la pose et le visuel du drone, bornés.

## 10. Le parcours de référence et les budgets

| Étape | Condition observable |
|---|---|
| Choisir « FPV 5″ freestyle », brancher sa radio | Radio reconnue ou calibrée en moins d'une minute ; mode 2 ; AUX d'armement affecté |
| Armer et décoller dans un vrai lieu (un parc, une vallée) | Refus dit si gaz levés ; décollage sans à-coup ; image fluide au ras du sol |
| Voler en acro, changer ses rates en vol | La courbe affichée est celle qui vole ; aucun saut au changement |
| Plonger le long d'un bâtiment, tourner serré | Propwash ressenti en sortie de plongée, absent en montée |
| Toucher une branche, se retourner, turtle | Hélice abîmée dite et sentie ; retournement par turtle |
| Trois tours de course avec fantôme | Portes jugées justes, temps au centième, fantôme fidèle |
| Changer pour le drone photo, cadrer à la nacelle, passer en ATTI | Le drone dérive au vent en ATTI, tient sa place en position |
| ⌫ | Tenues coupées, dites ; le mode du pilote gardé |

**Budgets (objectifs proposés, à mesurer, pas des résultats)** :
- dynamique, contrôleur et collisions d'un drone : **≤ 0,5 ms** de CPU par image sur le M1 Max **à 110 images/s** (Sam, 11 déc. :
  le coût suit la durée de l'image — Betaflight en pas fixes de 8 kHz, ≈ 45 µs par ms d'image —, « peut-être qu'on améliorera
  par la suite » ; tenu : 0,40 ms en l'air, run `20261211-205332`), ≤ 1 ms sur kerr-mini ;
- entrée → pose : **une image au plus**, aucune file ajoutée ;
- les drones des autres : interpolation seule, sans physique ;
- l'image au ras du sol à 30 m/s, champ FPV large : la cible des 60 images/s du M1 Max et des 25 du mini, sans tuile manquante visible
  (le préchargement du corridor, §19.7 de la stratégie).

## 11. Décisions

### 11.1 Décisions de Sam : §0

### 11.2 Points tranchés par défaut (à dire à Sam, révisables)

| # | Choix | Pourquoi |
|---|---|---|
| Q1 | **Un appareil `drone`, quatre familles par préréglage** | Un seul appareil de plus pour le réseau, le graphe et les preuves |
| Q2 | **⌫ coupe les automatismes (tenues, contrôle de départ, turtle), pas le mode de vol du pilote** | La loi de vol reste, comme celle du F-35 ; couper l'auto-stabilisation en plein vol jetterait le drone |
| Q3 | **Le crash ne met pas en pause ; relance en une touche** | L'usage de tous les simulateurs FPV |
| Q4 | **Un pas de 2 kHz, levier 1–8 kHz mesuré en DS1** | Betaflight 1–8 kHz, SITL ≤ 2,5 ms ; le coût se mesure. **Mesuré le 10 déc.** ([BANC-SITL-DS1](analyse-drone-sim/BANC-SITL-DS1-2026-12-10.md) §5) : 25,6 / 41,5 / 75,3 / 140 µs par image à 60 i/s pour 1 / 2 / 4 / 8 kHz (M1 Max, indicatif) ; dépassement roulis 24,9 → 13,9 % — **décidé par Sam (DS-S19) : 8 kHz par défaut, 4 kHz allégé** |
| Q5 | **Aucun nom de marque** dans l'interface ni les préréglages | Règle du projet |
| Q6 | **Pas d'accélération du temps en vol** | Un drone vole en temps réel ; ×4 fausserait le contrôleur |
| Q7 | **Branche `drone-sim` partie de `main`** ; le modèle 3D et les vues du drone repris au merge de `sig-drone`, qui passe avant DS2 ; aucune collision de noms (§4.8) | Le simulateur ne dépend pas du SIG ; les deux branches seront mergées (Sam) |
| Q8 | **Champ FPV par réglage, sans fisheye** (image propre, DS-S6), borné par le coût mesuré | Les caméras réelles vont à 155° en fisheye ; une vue rectiligne très large étire les bords |

### 11.3 Questions à Sam : toutes tranchées le 10 déc. 2026

Retour au point de départ et atterrissage forcé : non, vol libre (DS-S10) ; vue « à vue » : non (DS-S11) ; drones hors du mode
guerre : oui (DS-S12) ; pilotes par salle : 4 au plus (DS-S13).

## 12. Limites et précautions

- **Aucun code GPL dans le jeu** (DS-S2) : Betaflight est lu, ses formules et son comportement reproduits et testés ; SITL ne sert
  qu'au banc de validation, hors du dépôt distribué.
- **Pas de modèle « exact »** : la fidélité se prouve par écarts chiffrés (réponse indicielle, spectres, vitesses), avec leurs sources.
- **Pas d'intérieurs** : le whoop vole dehors.
- **La Gamepad API** n'ordonne pas les axes d'un périphérique inconnu, et Safari a eu des régressions : calibration obligatoire.
- **Les vols réels de Sam restent privés** (dépôt public) : seuls des écarts chiffrés, sans lieu ni coordonnée, entrent au dépôt.
- **Les constantes non sourcées** (moteurs FPV, longue portée) sont à établir ; aucune n'est inventée.

## 13. Contribution à la destination

- Un appareil de plus, construit selon les pratiques de la destination : **une responsabilité unique** (le vol du drone possède sa
  dynamique et son contrôleur, la caméra sa pose, le monde son sol et ses obstacles) ; **le temps simulé séparé de l'image** (pas
  fixes sous l'image, §19.3) ; **le contact comme service du monde** (§19.4) ; **la latence comme budget** (§19.5).
- **Le monde réel devient un terrain de jeu FPV** : ce que le rendu raster au ras du sol, les bâtiments, les forêts et la météo ont
  gagné sert un usage nouveau, exigeant pour le streaming au ras du sol et à grande vitesse.
- **Tout se prouve** : explorateur, machine déclarée, mutation, parité TARS/`__bh`, e2e, validation contre des données réelles.
