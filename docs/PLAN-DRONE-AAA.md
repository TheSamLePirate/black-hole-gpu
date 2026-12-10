# Un drone dans le SIG : rejouer ses vols, poser ses photos, charger ses scans

**Analyse et plan du 10 décembre 2026 UTC, révisés le même jour après les précisions et décisions de Sam (§9.1) · état : en cours —
D0 à D6 faits le 10 déc., avec T0, T1, T3, T4 et T5 dans l'atelier, et une case par objet du KMZ ; restent les budgets, D7 et
les manques listés au §0 · branche `sig-drone`, non poussée · mode normal par défaut (Sam choisit).** **L'état d'ensemble —
fait, actuel, à faire — est au [§0](#0-état-au-10-décembre-2026-soir)** ; chaque lot garde son encadré « Fait ». L'analyse
d'origine est une lecture statique de `main` (HEAD `1b22d65d8`) et de l'atelier `~/Documents/DEV/drone-black-hole`, un dépôt git
**à part** (local, sans données du drone). C'est là que les données réelles ont été lues et mesurées les 9 et 10 décembre.

> Sam, 10 déc. 2026 : « Étudie/analyse comment créer un process/pipeline pour :
> – afficher une trace d'un vol dans le jeu (en 3D SIG) et pouvoir "rejouer le vol en jeu" vue de la "caméra" du drone ;
> – pouvoir importer une photo du drone dans le jeu et l'avoir dans le cadre 3D comme une carte postale placée au bon endroit (SIG) ;
> – pouvoir importer un ODM glb d'un vol du drone.
> Les outils d'un côté dans drone-black-hole, de l'autre l'intégration dans black-hole-gpu. Tout d'abord analyse, puis prépare un
> plan AAA en respectant les règles du projet et la qualité AAA. »
>
> Puis, après la première version : « Quand je dis "rejouer le vol" je veux juste dire placer la caméra du jeu le long de la trace
> du vol 3D avec l'attitude et rejouer le vol dans le jeu, pas la vidéo du drone. Un bouton play dans le calque SIG pour la lecture,
> on passe pas par le lecteur de replay. Pour l'instant l'atelier, on le garde à part (tu feras un git init dedans, n'inclus pas les
> données drones). Donc pas de "vidéo réelle synchronisée et superposée au rendu". »
>
> (Le même jour : « le splat, ça prend trop de temps et c'est trop complexe » — les splats gaussiens sortent du périmètre.)

**Ce que la révision a retiré :**
- la vidéo du drone (proxy, synchronisation, vignette, superposition) ;
- le passage par le lecteur de replay du vol (`ui/replay.ts`).

**Ce dépôt est public.** Ce plan ne cite aucun lieu ni aucune coordonnée des vols de Sam. Les données réelles (journaux,
photos, scans) restent dans l'atelier, hors de git même là. Le dépôt du jeu ne reçoit que des données d'essai synthétiques,
sur un lieu public.

## 0. État au 10 décembre 2026 (soir)

### 0.1 Ce qui est fait

| Lot | Ce que le joueur a | Commit(s) | Preuve |
|---|---|---|---|
| D0 | Lecteurs purs des traces horodatées (KML `gx:Track`, GPX) et du paquet `kerr-drone` v1 | `e10eeb487` | tests unitaires |
| D1 | La trace en 3D à sa hauteur, son rideau et son ombre, cachée derrière le relief (passe `gis lines`) | `b7c818a42` | e2e en fenêtre ; coût sous le bruit sur le M1 Max |
| D2a | ▶ dans le calque : le drone sujet `drn:`, la caméra à sa nacelle, son champ, le regard libre | `76fe45651` | e2e `drone-play` |
| D2d | Le drone vu de dehors : quadricoptère générique (748 triangles, sans marque), vues autour, poursuite, tour | `45181b823` | A/B |
| D2c + S12 | Le réalisateur ; le drone vole dans l'espace aérien pendant qu'on pilote ; pales visibles | `56e49b54e` | e2e `drone-play` |
| D3 | Les photos en cartes postales, « voir depuis la photo » avec fondu et rideau | `98b297c62` | e2e `drone-photos` (tour Eiffel, détails élevés) |
| D4 | Le scan ODM : KTX2 compressé, niveaux de détail du jeu, bâtiments du jeu masqués par recouvrement (30 %) | `92f39e3cd`, `297a4cb43`, `5fb06063d` | e2e `drone-scan` sur les deux Macs et sur un vrai scan de Sam |
| D5 | Parité TARS / `__bh` : rejoue, pause, vitesse, va à la photo, montre le scan | `21e772421` | `tests/gis-drone-tars.test.ts` |
| D6 | La lecture a un propriétaire (`gis/drone-session.ts`) : caméra rendue, « heure du vol » rendue, arrêts pour leurs seules raisons ; cinq défauts trouvés et corrigés | `21e772421` | explorateur `track-play-explore` (TRK-1…7), mutation `track` 76/76 |
| Hors lot | **Une case par objet du KMZ** dans l'explorateur (trace, chaque photo, scan) et une case par sorte (« Toutes ses photos / objets 3D / traces ») ; même action par `__bh.gis.show(id \| ids)` et TARS ; gardé avec le projet ; une trace cachée ne se joue pas | le commit qui suit `21e772421` | `tests/gis-feature-switch.test.ts`, TRK-8 et son témoin, e2e `drone-photos` étape 3b en vrais clics (0 → 1 → 3 cadres), passé sur kerr-mini (117 contrôles) ; essayé par Sam dans le jeu (« ça marche bien ») |
| Atelier T0–T5 | Paquet synthétique (Concorde, tour Eiffel) ; vraie trace d'un vol (temps GNSS, hauteur sol IGN + baro corrigée) ; photos posées (SfM et télémétrie) ; scans ODM convertis ; paquet en une commande (`make.ts`) ; `uncertaintyM` des photos | atelier `e207479` → `a863740` | témoins de l'atelier ; paquet de juin relu par le jeu |

### 0.2 L'état actuel

- **Branche** `sig-drone` (worktree `black-hole-gpu-sig-drone`), 12 commits sur `main`, **non poussée** (Sam attend avant le push et
  le merge). Le pre-push bloquerait de toute façon sur les scores de mutation `combat` (< 90 %) et `vessels` (38 %), hors de ce plan.
- **Preuves tenues :**
  - e2e `drone-scan`, `drone-photos`, `drone-play` passés ;
  - explorateur `track-play-explore` : 2 978 états, 0 violation ;
  - `drone-photos` passé aussi sur kerr-mini (sa première fois là, 10 déc.) après une correction de sa mesure de profondeur : un pixel
    « caché » est celui qui ne bouge pas de plus de 4 niveaux avec ou sans la photo. Avec le seuil de 20, le bleu de la mire devant
    le ciel, à 14 niveaux de lui sur l'écran SDR du mini, comptait comme caché (21,6 % lu pour 0 %) ;
  - `check:impact`, `check:proofs`, `proof-map --check`, `pipeline-inventory --check`, `tsc` et Biome passent.
- **Mesuré sur les vraies données de juin** (privées, dans l'atelier) :
  - photos du scan (SfM) à 0,38–0,70° du rendu ;
  - photos de télémétrie à 2,6–3,6°, toutes dans le même sens vertical, à rapprocher des +1,26 m du scan de juin, fait de deux saisons.
- **Mesuré en passant, non budgété :** le vrai scan coûte 8,4–9,2 ms net sur le M1 Max, activation de la passe de l'appareil comprise.

### 0.3 Ce qui reste à faire

Ordre décidé par Sam : les budgets, puis D7. Les manques des lots se prennent au passage.

1. **Budgets (§8)** — aucun n'est encore mesuré contre son objectif :
   - le scan : séparer l'activation de la passe de l'appareil du coût du scan (`debugSkipShip`, même vue sans l'objet), puis viser
     ≤ 1,5 ms sur le M1 Max (8,4 ms net mesuré aujourd'hui) ;
   - SIG fermé : 0 par un A/A contre `main` (seul « caché → aucune passe » est vérifié) ;
   - trace et photos montrées : ≤ 0,3 ms sur le M1 Max, ≤ 0,6 ms sur kerr-mini ;
   - coûts jamais mesurés : le modèle du drone, le dessin des photos, le temps de préparation avant ▶ ;
   - une économie possible à mesurer : les traits dessinés dans la passe du drape (drape + passe vide : 1,4–2,2 ms) ;
   - les chiffres dans GRAPHICS-PIPELINE et le carnet des réglages.
2. **D7 · Finir :**
   - la **fiche d'import** (§8, première étape) : ce qui est lu, les datums, les incertitudes, ce qui est ignoré — elle n'existe pas ;
   - le **gros e2e du parcours** du §8 (importer, cadrer, ▶, ⏸ / glisser / ×4, voir depuis une photo, ⌫ / Échap / prendre un avion),
     en captures et graphiques, avec un film du Studio ;
   - le manuel du joueur du SIG (FR et EN), GRAPHICS-PIPELINE, E2E-CATALOGUE, la carte des docs.
3. **Manques des lots faits :**
   - vie privée (§10) : l'export d'une couche marquée `private` ne demande pas encore confirmation ;
   - la lecture : le motif d'un arrêt (`why`) n'est pas affiché dans la fiche ; « heure du vol » sans e2e ; un GPX perd ses temps ;
     un `gx:MultiTrack` hors paquet ne joue que son premier morceau ;
   - la trace (D1) : repères de temps, points de décollage et d'atterrissage, couleur par attribut, simplification par erreur projetée ;
   - les photos (D3) : transition de la caméra (elle saute à la pose), vignettes dans l'explorateur, cône sur la carte 2D, arrêt de la
     lecture sur une photo prise pendant le vol, images réduites à 2048 px ;
   - le scan (D4) : l'option « éclairé », l'ombre du scan vérifiée à part.
4. **Données et réglages, dans l'atelier :**
   - refaire le scan ODM sur une seule saison (Docker, jamais en même temps que le jeu) : il dira si l'écart vertical des photos de
     télémétrie vient du scan ;
   - calibrer le champ des photos (47,7°, non mesuré) ; mesurer la distorsion résiduelle de l'optique.
5. **À confirmer par Sam :**
   - la photo projetée sur le relief et sur le scan (lue comme un oui, pas commencée) ;
   - ranger le paquet en dossiers Trace / Photos / Scan dans l'atelier (une case de couche par dossier, en plus de la case par objet) ;
   - ~~le push et le merge de `sig-drone`~~ : **fait le 10 déc.** à la demande de Sam (merge `d0f48fe66` dans `main`, poussé).
6. **Le drone pilotable arrive ensuite** (`docs/PLAN-DRONE-SIM-AAA.md` §4.8, sur la branche `drone-sim` : pas encore ici) ; les deux
   branches seront mergées, sans collision (Sam, 10 déc.). Ce qu'il faut tenir ici :
   - **`sig-drone` est mergé dans `main` avant DS2**, le premier lot du simulateur qui touche les fichiers communs (`main.ts`, la
     caméra, le renderer, TARS, le registre des preuves) ;
   - D7 ne prend aucun nom réservé au simulateur : le dossier `src/drone/`, le préfixe `dronesim-` (tests, e2e, données),
     `__bh.drone` et l'outil TARS `drone`, le format `kerr-dronelog`, la clé de débogage `drone-craft`, les invariants `DSIM-*`,
     le cours VOL-DRONES ;
   - le sujet de caméra `drn:` reste celui des drones rejoués : le drone piloté est un appareil et ne passe jamais par lui.

## 1. Conclusion

**Oui, et presque tout se branche sur le SIG existant** ([PLAN-GIS-VIEWER-AAA](PLAN-GIS-VIEWER-AAA.md)). Le jeu sait déjà :
- importer GPX, KML/KMZ, GeoJSON et glTF ;
- garder un projet de couches hors ligne ;
- draper au sol ;
- poser des objets 3D texturés, ombrés et sélectionnables ;
- animer ces objets par un bouton ▶/⏸ dans leur fiche ;
- afficher les couches en vol.

Trois sortes d'objets SIG nouvelles suffisent :

| Objet | Format porteur | Ce que le joueur en fait |
|---|---|---|
| **Trace** | KML `gx:Track` (temps, position, angles), **ou toute trace GPX horodatée** | La voir en 3D à sa hauteur, avec rideau et ombre au sol. **▶ dans son calque** : le drone (un modèle générique) revole sa trace avec son attitude. Pause, ⏮, vitesse et barre de temps. Plusieurs vues :<ul><li>sa nacelle, avec son champ et le regard libre ;</li><li>autour, poursuite, tour, réalisateur.</li></ul>En vol, il passe dans l'espace aérien du joueur. |
| **Photo** | KML `PhotoOverlay` (caméra, champ, image) | Une carte postale dans la scène, avec son cadre et sa pyramide de visée. **« Voir depuis la photo »** : la caméra prend la pose et le champ de la photo, la photo se fond sur le rendu. |
| **Scan** | `Model` KML → GLB en repère local est-nord-haut, sans Draco, textures KTX2, niveaux de détail | Le maillage d'OpenDroneMap posé sur le relief, à la bonne hauteur, masquant les bâtiments génériques du jeu sous lui |

**La lecture est un comportement du calque, pas un mode de jeu.**
- Elle se range à côté des animations d'objets SIG : un automate de plus dans `src/gis/`, ses réglages gardés avec le projet, son horloge avancée par celle du jeu.
- Elle publie le drone comme un **sujet de la caméra** (`drn:`), comme le trafic. Les vues de sujet existantes le suivent : autour, poursuite, à bord avec le regard libre, tour. Il y ajoute sa vue de nacelle, sur le modèle des caméras de l'ISS, et un réalisateur repris des fonctions pures du replay.

**L'atelier fabrique un paquet KMZ**, que Google Earth ouvre aussi (contrôle indépendant). Il porte un manifeste `kerr-drone.json` avec les hauteurs ellipsoïdales exactes et leur provenance. Le jeu lit aussi une trace KML ou GPX venue d'ailleurs, avec un statut de précision moindre.

**Première livraison conseillée.** Un vol d'orbite de l'exemple A, de bout en bout :
- la trace en 3D ;
- ▶ depuis la caméra du drone ;
- trois photos ;
- le scan ODM du même site.

Le parcours tourne d'abord sur des données d'essai synthétiques (e2e), puis avec les vraies données de l'atelier sur ce Mac, sans rien commiter.

## 2. Ce que le drone donne (mesuré dans l'atelier, 9–10 déc. 2026)

Détails : `drone-black-hole/docs/ANALYSE-DJI-AIR3S-2026-12-09.md` et `OPENDRONEMAP-2026-12-09.md`.

| Source | Contenu | Cadence, temps | Exactitude mesurée / limite |
|---|---|---|---|
| Journal `FlightRecord` v14 (RC 2, chiffré, clé DJI Open API) | **tout le vol** : position, `height` barométrique, `vpsHeight`, vitesses, attitude du drone, nacelle (mode, angles), manches, batterie, point de départ | **10 Hz** (vérifié), **UTC** | 104/104 journaux déchiffrés. En mode `YawFollow`, le lacet de la nacelle suit le cap (−16° contre −17,1°). **Source principale de la trace.** |
| Piste `djmd` du MP4 (`dvtm_Air3s.proto`) | position, hauteur, attitude du drone et de la nacelle | 50 Hz, **seulement pendant une vidéo** | **le lacet du drone est son cap** (route GPS − lacet : médiane ≤ 2° sur 5 vidéos). Sert à vérifier l'interpolation du journal, pas à la lecture. |
| XMP `drone-dji` des photos | position, `RelativeAltitude`, angles du vol et de la nacelle, focale | une par photo, **heure locale** | décalage du lacet nacelle propre à chaque vol (−93° à +75°) : recalé par le journal à la même seconde (T3) |
| ODM, exemple A (2 orbites, 196 images, 41 min 30 s) | GLB texturé, orthophoto, DSM, nuage dense | — | voir ci-dessous |

**Hauteur (la règle, vérifiée contre le LiDAR HD) :**
- La hauteur sur l'ellipsoïde est le sol au décollage plus la hauteur barométrique : `max(H,0) + N` (IGN, EGM2008) + `osd.height`.
- Avec cette règle, le sol LiDAR sous le drone se retrouve à −0,2…−0,1 m (médiane, vols bas).
- L'altitude « absolue » DJI s'écarte du sol de −70 à +43 m selon le vol : jamais utilisée.
- La dérive barométrique va jusqu'à −3 m en 14 min, et se recale avec `vpsHeight` quand les capteurs du dessous voient le sol.
- **Même convention que le jeu.** Le jeu prend l'altitude NGF-IGN69 pour le niveau de la mer et y ajoute EGM2008 au pas de 15′ (`geoid.ts`), sans grille RAF20. L'atelier fait exactement de même. Les hauteurs du paquet et le sol du jeu tombent ensemble, même là où cette convention s'écarte du vrai ellipsoïde de quelques décimètres. Le manifeste dit la convention employée.

**Optique mesurée** (calibration OpenSfM de l'exemple A, prise 4K 16:9) : focale normalisée 0,7162, soit un **champ horizontal de 69,8° et vertical de 42,9°**.

**Le GLB d'ODM tel qu'il sort** (mesuré le 10 déc.) :

| Propriété | Valeur mesurée | Conséquence dans le jeu |
|---|---|---|
| Géométrie | **`KHR_draco_mesh_compression` requise** | le jeu la refuse avec sa raison (`gis/gltf.ts:113`) |
| Taille | 192 559 sommets, 251 418 triangles, 3,9 Mo | sous les plafonds du maillage SIG (4 M sommets) |
| Repère | `CESIUM_RTC` (centre relatif), UTM 31N, décalage dans `odm_georeferencing/coords.txt` | à placer sommet par sommet sur le WGS84 |
| Textures | 32 JPEG 2048² | le jeu les réduit à **512²** (`GIS_PICTURE_PX`, `ship.ts:438`) : quatre fois moins de détail par axe |
| Matériaux | `KHR_materials_unlit` | déjà lu |
| Hauteur | DSM au sol nu ≈ **+1,0 m** au-dessus du LiDAR HD (mode ; p05 +0,57 m) | à recaler sur le LiDAR |

**Le piège du repère UTM.** Poser ce GLB comme un objet rigide orienté au nord le tournerait d'environ 0,8° :
- à 1,2° du méridien central de la zone, vers 44° N, la convergence des méridiens vaut environ 0,8° (Δλ·sin φ) ;
- le facteur d'échelle s'écarte de 1 de 4·10⁻⁴.

L'atelier reprojette donc chaque sommet (T4).

## 3. Ce que le jeu a déjà (lu dans le code, 10 déc. 2026)

| Besoin | Existant | Manque |
|---|---|---|
| Import, projet gardé | SIG : URL, fichiers glissés, KMZ lu comme hostile (`gis/zip.ts`), projet en IndexedDB « kerr-gis » (`gis/store.ts`), ressources gardées hors ligne | sorte « paquet drone » (manifeste) |
| Trace | <ul><li>GPX → GeoJSON (`gis/gpx.ts`) **posé au sol**, `ele` et `time` gardés en attributs texte ;</li><li>KML `gx:Track` **noté « non dessiné »** (`gis/kml.ts:138`) ;</li><li>lignes drapées au sol par `gis drape` (F1b) ;</li><li>marques à leur hauteur (`gis/marks.ts`) ;</li><li>extrusion seulement des polygones (`model-mesh.ts:325`).</li></ul>Les traînées (`contrails.ts`, `ship.wgsl` `trailVs`) sont des rubans face à la caméra, mais **seulement avec un appareil piloté**. | **lignes à leur hauteur** ; le temps par point ; le rideau d'une ligne |
| Lecture dans un calque | **Animations des objets SIG** (`gis/anim-play.ts`, `ui/gis-panel.ts:2343`) : ▶/⏸, ⏮, clip, mode (boucle, une fois, aller-retour), déclencheur (toujours, proche, sélectionné, à la demande), vitesse −10…10, temps. Réglages gardés avec le projet (`GisAnimKept`), horloge avancée par celle du jeu, arrêtée en pause, pas d'au plus 0,25 s. `__bh` et TARS les pilotent. | une lecture de **trace** sur le même modèle, qui mène la caméra |
| Placer la caméra à chaque image | **`__bh.filmEye(lat, lon, hM, cap, tangage, champ, roulis, corps)`** (`main.ts:10665`, BH-API `film.eye`) :<ul><li>pose géodésique, h ellipsoïdale, roulis ;</li><li>`rig.cut` : pas de virage amorti vers la nouvelle visée. L'historique temporel n'est **pas** remis à zéro (`controller/rig.ts:238`), donc l'appel à chaque image est sain, et les films promo le font déjà ;</li><li>avec un appareil piloté, passe d'abord en spectateur.</li></ul>`settings.fov` est le **champ vertical** (`settings.ts:198`). | (après la dernière analyse : la lecture passe par les vues de sujet, pas par `filmEye` ; voir D2) |
| Préparer les données d'un trajet | `studio/readiness.ts` `prepareRoute(track, tell, signal, near)`, `studio/route.ts` `trackOf`/`routeCells`, `__bh.sys.flightReady({ track })`. Déjà utilisés hors du Studio (`renderdialog.ts:1101`). | les appeler avec la trace avant ▶ |
| Vues sur un engin (sujets) | `camera/subjectcam.ts` :<ul><li>autour, poursuite, **à bord (le glisser tourne la tête : `subjectLook`)**, tour, groupe ;</li><li>sujets publiés par `craftSubjects` (`main.ts:2993` : `trf:`, `msl:`, `bmb:`, `ejc:`…) ;</li><li>fenêtre Caméra « Caméra sur… » (`ui/camerapanel.ts:861`).</li></ul>Une caméra d'engin avec sa propre visée et son champ, champ du joueur gardé puis rendu : les caméras de l'ISS (`issCameraFrame`, `subjectcam.ts:150`). Un réalisateur sur une bande connue d'avance : fonctions pures de `game/replay.ts` (`directorShot`, `shotPose`). | le sujet `drn:` et ses axes de caméra ; une taille minimale par sorte d'engin (`lenM = max(longueur, 5 m)`) ; le réalisateur sur un sujet |
| Objets 3D | glTF/GLB et COLLADA lus dans un worker, posés sur le WGS84, ombres portées et reçues, transparences, animations, sélection, masquage des bâtiments J8 et du mobilier sous l'objet (`gis/models3d.ts`, passe de l'appareil E12a). Un GLB glissé seul est posé au centre de la vue (`service.ts` `addModelFile`), son géoréférencement non lu. | **Draco**, `CESIUM_RTC`, **textures > 512²**, niveaux de détail, conflit avec le sol. Le paquet passe par un `Model` KML (`Location`, `Orientation`), qui existe. |
| Photo | KML `PhotoOverlay` **noté « non dessiné »** (`gis/kml.ts:135`) | le rendu et « voir depuis la photo » |
| Textures compressées | `system/ktx2.ts` + worker : KTX2 → BC7/ASTC, sinon RGBA8 ; les textures du F-35 en KTX2 | `KHR_texture_basisu` dans le glTF du SIG |
| Preuves | `src/gis/` prouvé par e2e (`proof-map.ts:47`) ; aucun explorateur SIG | un explorateur de la lecture (⌫ coupe les automatismes de la caméra) |

## 4. Architecture : qui possède quoi

```
 atelier (dépôt à part, Bun + ExifTool + Docker ODM)                  jeu (black-hole-gpu)
 ───────────────────────────────────────────────────                 ──────────────────────────────────────────────────
 journal 10 Hz ─── T1 trace fusionnée ─┐                              GisService (sources, projet, hors ligne)
 XMP photos  ───── T3 photos posées ───┼─ T5 paquet KMZ + manifeste ─▶ ├─ lecteur du paquet (gis/drone-package.ts, pur)
 ODM GLB     ───── T4 scan ENU/KTX2 ───┘    (relu par --check)        ├─ Trace → lignes 3D, carte 2D, table (temps, hauteur…)
 sol LiDAR (cache e2e) : hauteurs, recalages                          │     └─ TrackPlay (automate, à côté d'AnimPlayer)
                                                                      │           └─▶ caméra libre (chemin de filmEye)
                                                                      ├─ Photo → cadre + pyramide (passe de l'appareil)
                                                                      └─ Scan  → maillage SIG + LOD + KTX2 + masque
                                                    toute trace GPX/KML horodatée d'ailleurs ─▶ même Trace (précision dite)
```

**Principes :**
- **L'atelier fait le travail lourd et incertain**, hors ligne, avec ses rapports :
  - déchiffrer, fusionner ;
  - recaler hauteurs et caps ;
  - reprojeter, décimer, compresser.

  Le jeu ne voit jamais la clé DJI, ni un journal chiffré, ni une altitude DJI.
- **Le jeu lit un contrat fermé, versionné, borné.** Un paquet invalide est refusé avec sa raison, jamais lu à moitié.
- **Le SIG possède les données et l'horloge de lecture ; la caméra possède sa pose ; le renderer possède ses ressources.**
  - La lecture ne touche ni à un appareil, ni à la simulation, ni au temps simulé.
  - Elle ne change l'heure de la scène que si l'option « heure du vol » est allumée (éteinte par défaut, S4), et la rend en sortant.
- **SIG fermé = zéro** : aucune passe, aucune liaison, aucune clé de noyau en plus.

## 5. Le contrat du paquet (`kerr-drone`, version 1)

Un KMZ aux limites du lecteur du jeu : au plus 10 000 entrées, 256 Mio décompressés, chemins confinés.

| Entrée | Contenu |
|---|---|
| `doc.kml` | Un `Folder` par vol, contenant :<ul><li>`gx:Track` : `when` en UTC, `gx:coord` lon lat H, `gx:angles` cap/tangage/roulis de la **caméra** ;</li><li>`ExtendedData`/`gx:SimpleArrayData` : hauteur sur le sol, vitesse, attitude du drone ;</li><li>un `PhotoOverlay` par photo ;</li><li>un `Placemark` `Model` par scan.</li></ul>H est écrit **h − N(EGM2008)** : le jeu, qui lit l'absolu KML avec N2008, retrouve h exactement ; Google Earth est à quelques décimètres près. |
| `kerr-drone.json` | Le manifeste :<ul><li>version ;</li><li>provenance : outil, commit de l'atelier, fichiers sources ;</li><li>**datums** et convention de hauteur, sol au décollage et sa source, recalage de dérive appliqué ;</li><li>base de temps UTC ;</li><li>champ de la caméra par mode ;</li><li>incertitudes par objet ;</li><li>emprise ;</li><li>drapeau `private`.</li></ul> |
| `track/<vol>.bin` | Échantillons à 10 Hz en Float64 little-endian : t, lat, lon, h, vitesses est/nord/haut, attitude du drone, attitude de la caméra. Le KML en garde une version simplifiée (≤ 0,2 m d'écart) pour l'interopérabilité. |
| `photos/<id>.jpg` | La photo réduite à 4096 px, EXIF de série retirés ; vignette 256 px. Sa pose au manifeste : place, angles, champ, source (`telemetry`, `sfm`), et ses incertitudes facultatives — `uncertaintyDeg` (angles) et, depuis le 10 déc., `uncertaintyM` (place, en mètres : à quelques mètres de ce qu'elle montre, la place pèse plus que les angles) |
| `scans/<id>/lod{0,1,2}.glb`, `footprint.geojson` | Maillage en repère est-nord-haut autour d'une origine (lat, lon, h ellipsoïdale) ; sans Draco ; `KHR_materials_unlit` ; textures KTX2. Emprise au sol pour le masquage. |

**Qualité visée, mesurée par l'atelier et écrite dans le manifeste :**

| Grandeur | Cible | Mesure |
|---|---|---|
| Position horizontale de la trace | ≤ 2 m | GNSS ; contrôle au décollage et à l'atterrissage contre le point du journal |
| Hauteur de la trace | ≤ 0,5 m | sol LiDAR via `vpsHeight` aux phases basses ; dérive répartie entre décollage et atterrissage |
| Interpolation du journal 10 Hz | ≤ 0,3 m, ≤ 1° | contre la piste `djmd` 50 Hz des vidéos du même vol |
| Cap de la caméra | ≤ 2° | route GPS ; photos : ≤ 3° (télémétrie), ≤ 0,3° (raffinées par SfM) |
| Scan, en plan / en hauteur | ≤ 0,5 m / ≤ 0,2 m après recalage | sol nu LiDAR (`odm-vs-lidar.ts`) |

## 6. L'atelier (`drone-black-hole`, dépôt à part) : lots T0–T5

**Le dépôt de l'atelier est fait le 10 déc.**
- Local, sans dépôt distant, premier commit `52c5ac0` : outils et analyses seulement.
- `.gitignore` exclut `data/`, `odm/`, `report/`, `vendor/`, `.env` et les médias (`*.MP4`, `*.SRT`, `*.JPG`, `*.glb`, …).
- Les deux lieux qui étaient des valeurs par défaut dans `ground-check.ts` et `report.ts` sont passés dans `.env`.

Chaque lot a son test (`bun test`) et sa page de résultats pour T3 Code. Rien n'est écrit sur le drone ni sur la RC 2.

| Lot | Contenu | Critère de passage |
|---|---|---|
| **T0 · Schéma** | `tools/package/schema.ts` : types et validation du manifeste (mêmes plafonds que le jeu) ; un générateur de paquet **synthétique** (trajet fictif sur un lieu public) pour les essais du jeu | Écrire → relire → réécrire, identique à l'octet ; 10 paquets malformés refusés avec leur raison |
| **T1 · Trace** | Depuis le journal 10 Hz :<ul><li>hauteur par la règle du §2, dérive recalée par `vpsHeight` et répartie entre décollage et atterrissage ;</li><li>attitude de la caméra : lacet et tangage de la nacelle, roulis 0 (stabilisée) ; attitude du drone gardée à part ;</li><li>trous (perte GNSS, coupure) gardés comme trous ;</li><li>contrôle de l'interpolation contre la piste `djmd` 50 Hz là où une vidéo existe.</li></ul> | Sur 8 vols d'un même site : écart au sol LiDAR (médiane, p95) avant/après recalage ; écart d'interpolation contre `djmd` publié |
| **T3 · Photos** | XMP + image du journal à la même seconde.<ul><li>Pose : position de la trace, angles de la nacelle du journal.</li><li>Raffinement facultatif : la pose OpenSfM si la photo est dans une reconstruction ODM.</li><li>Sortie : `PhotoOverlay`, champ par la focale et le format.</li></ul> | Écart télémétrie contre SfM (médiane, p95) sur les photos d'une reconstruction |
| **T4 · Scan** | <ul><li>GLB d'ODM → décodé (`glb-undraco.ts`) ;</li><li>`CESIUM_RTC` + UTM → WGS84 → est-nord-haut **par sommet** (inverse UTM écrit et testé sur points IGN) ;</li><li>recalage vertical sur le sol nu LiDAR ;</li><li>**bande de sol rognée** (S5) : les triangles à moins de ~0,3 m du sol LiDAR retirés, avec un bord en pente douce, le scan se posant alors sur le relief du jeu ;</li><li>**meshoptimizer** pour 3 niveaux de détail ;</li><li>textures réatlasées puis KTX2 ;</li><li>emprise.</li></ul> | Écart vertical au sol nu ≤ 0,2 m (médiane) ; emprise contre l'orthophoto IGN ; triangles et Mo par niveau publiés |
| **T5 · Paquet et rapport** | `bun tools/package.ts <vol> [--photos] [--scan]` → KMZ + manifeste. `--check` relit comme le jeu. Une page T3 Code par paquet : carte, hauteurs et dérives, poses des photos, écarts du scan. | Le paquet s'ouvre dans Google Earth, avec la trace, les photos et le modèle aux bonnes places |

(L'ancien T2, la vidéo proxy, est retiré par la révision.)

> **Fait — T1, T5, T3 (10 déc., atelier `2360cf9`, `6443643`, `0ba1d40`, `90e992c` ; ordre décidé par Sam)** :
> - **T1** (`tools/package/track-log.ts`) : la trace d'un vrai journal sur le datum du jeu. Les images avant l'heure GNSS (1970) et
>   celles à des heures du vol (une en 2034) écartées ; un fix perdu reste un trou. Hauteur = sol IGN au décollage + N + hauteur
>   barométrique − dérive. **La dérive** : la hauteur captée par le dessous (`vpsHeight`) n'est lue que vivante (une valeur répétée
>   plus d'une demi-seconde est tenue hors de portée : 22,9 m lus à 158 m) ; ce qu'elle voit n'est jamais sous le sol nu, donc une
>   fenêtre de 20 s ne donne qu'un **plafond** de la dérive (son 25ᵉ centile ; au-dessus d'arbres et de toits elle en lit la cime,
>   5–10 m) ; ancrages sûrs : le décollage au sol, les touchers (capteur < 0,8 m), l'atterrissage ; un plafond n'abaisse la ligne sûre
>   que s'il passe dessous de plus d'1 m ; sans ancrage sûr (fix pris en l'air, 27 m haut, le 19 janv.), les plafonds eux-mêmes.
>   Lacet caméra = lacet nacelle − le **décalage propre au vol** (−36,5°, +53,7°, −50,7°, +67,9° : constant dans un vol, la piste
>   vidéo l'atteste à 1–3°). Témoins : 7 tests synthétiques (canopée lue en plafond, fix en l'air, heure aberrante, plafond sous la
>   ligne de moins d'1 m sans effet).
> - **Mesuré sur 12 vrais vols d'un même site** : toucher au sol contre le LiDAR après recalage ≤ 8 cm sur 10 vols (la plupart < 1 cm),
>   0,36 m et 1,8 m sur deux (3,2 m avant : un toucher sur une surface plus haute, vraisemblablement) ; avant, jusqu'à 9,3 m.
>   **Contre la piste `djmd` des vidéos** (50 Hz, horloge calée par les positions) : position 4–9 cm (p50), variations de hauteur
>   < 1 cm, cap 0,2–0,3°, lacet caméra 0,4–2,6°. **Contre la reconstruction ODM des deux vidéos** (196 images ; l'horloge des
>   sous-titres SRT est décalée du journal de −0,32 s et +1,02 s — 8–10° de lacet sur une orbite à 18°/s —, recalée par la piste
>   `djmd` image par image) : position 0,6 m (p95 0,8–0,9), hauteur −0,30 m (janv.) et +1,26 m (juin), lacet caméra −4,2° et
>   −0,6°. La reconstruction elle-même n'est pas tournée (SfM contre `djmd` à la même image : 1,9° et 0,4°). L'écart de 1,26 m de
>   juin, la trace calée au décollage et au toucher sur le LiDAR, est attribué au modèle ODM (deux vols, deux saisons) — à revoir avec
>   le scan d'une seule saison.
> - **T5** (`tools/package/make.ts`) : `bun tools/package/make.ts <journal> [--photos-from <carte>] [--scan <projet ODM> --photos N]
>   --check` → `out/packages/<vol>.kmz` (privé), son rapport JSON et sa page (la trace sur son propre plan est-nord, sans fond de
>   carte : rien du lieu envoyé ; hauteurs, contrôles). `--check` relit le paquet avec le lecteur du jeu, colonne par colonne, bit
>   pour bit (témoin : une valeur changée après coup est refusée). Le vol du 11 juin 2026 : 516 s, 4 825 échantillons, 62 725
>   valeurs relues identiques, scan et 10 photos, 31 Mo.
> - **T3** (`tools/package/photo-log.ts`) : les photos du vol (XMP, lues sur la carte du drone en lecture seule) posées par sa
>   trace — heure affinée dans sa seconde par la position, pose par l'interpolation du jeu, décalage de nacelle retiré, champ par le
>   24 mm équivalent (47,7° de haut en 16:9, non calibré). 7 photos du 11 juin : XMP et trace d'accord à 7 cm et 6 mm (cohérence
>   d'horloge seulement : DJI contre DJI). Leur juste mesure est dans le jeu, contre le scan (D4, e2e `drone-scan`, étape 8).
> - **Pas fait** : T3 contre une reconstruction (aucune photo de ces vols n'est dans l'exemple ODM) ; la calibration du champ des
>   photos ; la distorsion résiduelle des photos (non mesurée).

## 7. Le jeu : lots D0–D8

Chaque lot suit les règles de `CLAUDE.md` :
- graphes UI et simulation, carte des preuves ;
- interface, `__bh` et TARS pour chaque action ;
- `GRAPHICS-PIPELINE.md` pour toute passe ;
- BH-API, E2E-CATALOGUE, le journal ;
- les coûts dans le carnet des réglages.

Mode normal : un e2e par lot, headless sur ce Mac, une seule charge IGN à la fois entre les deux Macs.

### D0 · Le lecteur du paquet, et les traces horodatées d'ailleurs (pur)

- `src/gis/drone-package.ts` : manifeste validé, échantillons `Float64Array`, refus avec raison.
- **Sans manifeste**, une trace reste lisible :
  - KML `gx:Track` : temps, position, angles s'ils y sont ;
  - **GPX avec `time`** : `ele` au-dessus de la mer + N = h. Un GPX sans `ele` est posé au sol.

  Sans angles, la caméra regarde le long de la route, inclinée selon la pente. Le statut dit « hauteur et attitude approchées ». Une randonnée ou un vol exporté par un autre outil devient ainsi rejouable de la même façon.
- Données d'essai : le paquet synthétique de T0 et un GPX horodaté, dans `tests/fixtures/drone/`.
- **Passage :** `bun test` :
  - relecture exacte ;
  - 10 paquets hostiles refusés ;
  - un `gx:Track` tiers et un GPX horodaté lus.

> **Fait (10 déc., `e10eeb487`)** : `src/gis/track.ts` (Hermite sur ECEF, dérivée d'une parabole non uniforme, attitudes par
> squad, trous tenus), `track-read.ts` (GPX, KML), `drone-package.ts` (manifeste strict, 14 paquets hostiles refusés). Les trous
> d'un KML ou d'un GPX viennent de leurs coupures explicites (`gx:MultiTrack`, fin de `trkseg`), jamais de l'écart médian.
> **Limite** : un GPX importé par le SIG est rangé en GeoJSON et perd ses temps ; sa lecture (▶) est un sous-lot de D2.

### D1 · La trace en 3D

- Une sorte d'objet `track` du SIG, faite de :
  - sa ligne **à sa hauteur** ;
  - un **rideau** vertical jusqu'au sol, facultatif ;
  - son **ombre** drapée au sol, par la passe F1b existante ;
  - des repères de temps ;
  - les points de décollage et d'atterrissage.
- Couleur par attribut (hauteur, vitesse, temps) par les styles E2. Sur la carte 2D de l'Atlas, la table attributaire, la recherche et le cadrage : les chemins des lignes d'aujourd'hui.
- **Rendu proposé** : une petite passe **`gis lines`** après `display`, comme `gis drape` (traits nets, hors de tout historique temporel).
  - Segments relatifs à la caméra, en différences en double comme `drape-math.ts`, élargis à l'écran.
  - Testés contre `sceneDepth` : cachés derrière une crête, un bâtiment ou le scan.
  - Rideau semi-transparent dans la même passe.
  - Simplification par erreur projetée.
- **Alternative** : un ruban maillé dans la passe de l'appareil (`setDynamicMesh`, comme les structures des rampes d'approche). Plus simple, mais sa largeur se compte en mètres et non en pixels, et le trait passe par le temporel. Le choix se mesure à l'ouverture du lot (règle 1 : écrire d'abord ce que coûte le poste).
- **Passage :**
  - e2e `drone-track` : la trace d'essai à sa hauteur, cachée derrière la crête, son ombre sous elle (±1 px au nadir) ;
  - A/A SIG fermé contre `main` ;
  - coût de la passe relevé sur les deux Macs.

> **Fait (10 déc.)** : la passe **`gis lines`** retenue (F1d de GRAPHICS-PIPELINE) : segments instanciés de largeur en pixels
> (3 px par défaut, bornés à 1,5–8) avec un bord sombre de 1 px, rideaux en triangles, testés contre `sceneDepth` et masqués sur
> l'appareil ; l'ombre drapée par F1b ; rien encodé quand aucune trace n'est montrée. L'atelier écrit un `gx:MultiTrack` par
> vol troué et simplifie par Douglas–Peucker temporel (SED, 0,2 m ; écart relu par le jeu ≤ 0,5 m). e2e `drone-track` passé
> **en fenêtre sur le M1 Max** : trace vue à ≥ 7/8 points de l'orbite, ombre à ≥ 6/8, cachée derrière un bloc de 87 m, coût
> des traits et rideaux **sous le bruit** (−0,50 et +0,10 ms sur deux runs, A/B alterné ×5, profileur coupé).
> **Non fait** : le coût sur kerr-mini, l'A/A SIG fermé contre `main` (seul « caché → aucune passe » est vérifié), les repères
> de temps, les points de décollage et d'atterrissage, la couleur par attribut, la simplification par erreur projetée.
> Drape + passe vide coûtent 1,4–2,2 ms : dessiner les traits dans la passe du drape est une économie possible, à mesurer.

### D2 · ▶ dans le calque : la lecture (`TrackPlay`)

- **L'interface.**
  - Un bouton **▶/⏸ sur la ligne du calque de la trace**, à côté de ✈ (`gis-flight-btn`).
  - Dans sa fiche, le même jeu de commandes que les animations SIG (`renderAnimation`) :
    - ⏮ ;
    - vitesse ×0,25…×8 ;
    - une barre de temps à glisser ;
    - une fois ou en boucle ;
    - le point de vue (§9) ;
    - l'interrupteur **« heure du vol »** (S4, éteint par défaut).
  - Une ligne d'état : temps du vol, hauteur sur le sol, vitesse, en unités du joueur (`unitsFor`).
- **L'automate**, déclaré par `defineMachine` dans `src/gis/track-play.ts`, à côté d'`anim-play.ts` et sur ses règles d'horloge (pas d'au plus 0,25 s, arrêtée quand le jeu est en pause) :
  - `idle → preparing → playing ⇄ paused → ended`, plus `refused` ;
  - une seule autorité, appelée par le calque, `__bh.gis.track` et TARS ;
  - réglages gardés avec le projet (temps, vitesse, boucle, point de vue).
- **Le drone devient un sujet de la caméra** (révision après la dernière analyse, S8–S12).
  - La pose du drone à l'instant de la lecture est publiée comme un sujet **`drn:<calque>`** dans `craftSubjects` (`main.ts:2993`), comme le trafic `trf:`, les missiles `msl:` ou le pilote éjecté `ejc:`. Elle comprend : place, vitesse, axes du drone, longueur 0,35 m, et **axes de sa caméra**.
  - Le drone entre ainsi dans la liste des cibles et dans la fenêtre Caméra (« Caméra sur… », `ui/camerapanel.ts:861`).
  - La caméra n'est pas posée par `filmEye` : ce sont les vues de sujet (`camera/subjectcam.ts`) qui la placent.
- **Les vues** (S8), choisies dans la fenêtre Caméra :
  - **Nacelle.** La vue « à bord » du drone prend la ligne de visée de la nacelle et son champ, sur le modèle des caméras de l'ISS (`issCameraFrame` : monture, visée, champ sur les axes de l'engin, champ du joueur gardé dans `fov0` et rendu en sortant). **Le glisser tourne le regard** (`subjectLook`, déjà là : S9), et un clic sur la vue le rend à la nacelle.
  - **Autour, poursuite, tour.** Les vues existantes, avec une **taille minimale par sorte d'engin**. Aujourd'hui `lenM = max(longueur, 5 m)` cadre un drone de 0,35 m comme un engin de 5 m : trop loin.
  - **Réalisateur.** La trace étant connue d'avance, les fonctions pures du replay du vol (`game/replay.ts` : `startShot`, `shotPose`, `directorShot` ; poursuite, orbite, passage) servent sur une `FlightTape` remplie par la trace. Seules ces fonctions sont reprises : ni le lecteur `ReplayPlayer`, ni son interface.
- **Le modèle du drone** (S10).
  - Un quadricoptère générique **fait dans le code** (`src/gis/drone-model.ts`, maillage du SIG) : corps, quatre bras, moteurs, nacelle et caméra, patins, et des disques d'hélice flous en transparence tramée (G4-3D) qui tournent. Environ 3 000 triangles, aucune marque, aucun fichier à télécharger.
  - Dessiné par la passe de l'appareil comme un objet SIG **mobile** : son ancre et ses axes viennent de la lecture à chaque image. Il est éclairé et ombré, et compte dans les 24 objets SIG proches.
- **Avec un appareil piloté** (S12), ▶ est autorisé : le drone vole dans l'espace aérien, sur sa trace, la caméra restant à l'appareil. Il suffit que le SIG en vol (`gisFlight`) et le ✈ du calque soient allumés. Le spectateur peut le prendre comme sujet, comme le trafic. Il n'a pas de collision, ni de place au radar ou au TCAS.
- **Le champ** est celui du drone dans la vue Nacelle (S11) : vertical du mode de prise, 42,9° en 16:9 pour l'exemple A. Celui du joueur est rendu en quittant la vue.
- **L'horloge de la lecture.**
  - Avec « heure du vol » allumée : la lecture *est* l'heure de la scène moins le début du vol. Le Soleil avance avec elle, et ×4 avance aussi la scène.
  - Éteinte : la lecture a sa propre horloge, avancée par celle du jeu.

  Dans les deux cas, la pose publiée est celle de l'instant que l'image montre (le décalage d'une image déjà corrigé pour le trafic : `subjectStep`, `frameEnd`).
- **Interpolation :**
  - position : Hermite sur les vitesses du journal ;
  - attitude : quaternions continus (squad), sans à-coup aux échantillons ;
  - **trou** de plus de 0,5 s : coupe franche, jamais une ligne inventée.
- **Préparation avant ▶** : `prepareRoute` sur la trace (cellules, scène proche), annoncée dans la ligne d'état avec ce qui manque. Pour quelques kilomètres de vol de drone, la préparation est locale, mais son temps se mesure (RV8 a vu 133 s pour 10 s de F-35 rapide sur Paris).
- **▶ en caméra seule** démarre la lecture et met la caméra sur le drone, dans la dernière vue choisie (Nacelle la première fois).
- **Sorties :**
  - ⌫ arrête la lecture et laisse la caméra libre à sa pose ;
  - Escape ferme d'abord la fenêtre au premier plan (V5a) ;
  - prendre un appareil ne l'arrête pas : le drone continue dans l'espace aérien (S12) ;
  - quitter la cible, retirer le calque ou cacher le SIG l'arrête.
- **Passage :**
  - e2e `drone-play` :
    - vue Nacelle à 3 instants de la trace d'essai, pose lue par `__bh` égale à l'échantillon (1 cm, 0,05°) ;
    - regard libre au glisser, puis rendu à la nacelle ;
    - poursuite, autour, réalisateur : le drone dans l'image, cadré (son rectangle mesuré) ;
    - ⏸, glisser le temps, ×4, fin ;
    - ⌫ en lecture : caméra immobile, aucun appareil touché ;
    - en F-35 avec le SIG en vol : le drone vole sur sa trace, l'avion inchangé ;
  - unitaires d'interpolation et du trou.

> **Fait — première partie, D2a (10 déc.)** : l'automate `TrackPlayer` (`src/gis/track-play.ts`) et sa machine déclarée
> (`src/verify/machines/track-play.ts`, chaque pas des tests contrôlé contre elle, témoin négatif) ; l'autorité `TrackPlayback`
> (`src/gis/track-playback.ts`) appelée par le ▶ — sur la ligne de la source et sur celle du calque, la source repliée ne
> montrant pas ses calques —, la fiche (⏮, ⏹, temps à glisser, vitesse, vue, ↻, ☀ « heure du vol », ligne d'état en unités du
> joueur), `__bh.gis.track` et TARS (`gis` `track`) ; réglages gardés avec le projet. Le drone sujet `drn:<entité>` (pose exacte
> de la lecture, pas extrapolée ; taille minimale 1,2 m pour les vues autour de lui) ; la vue **Nacelle** (S8, S9, S11) : œil sous
> le drone, axes de la nacelle, champ du drone, regard libre au glisser, rendu en rechoisissant la vue. ⌫ arrête la lecture aussi
> sans appareil (`stopCinematic`). Rideau de sa propre trace coupé en vue Nacelle. e2e `drone-play` passé en fenêtre sur le
> M1 Max (25 contrôles ; caméra à 0,09 cm et 0,006° de la nacelle).
> **Fait — D2d (10 déc.)** : le quadricoptère générique (`src/gis/drone-model.ts`, 748 triangles, aucune marque ; disques
> d'hélice tramés, statiques : un flou ne se voit pas tourner) dessiné à la pose de la lecture (`gis:drone-model`), caché à la
> nacelle. Vues autour (plancher de la monture abaissé de 50 m à 2,5 m pour un `drn:`), poursuite et tour vérifiées par
> l'e2e : drone dans l'image, cadré, dessiné (A/B par le levier `ship.debugSkip "drone-model"` : 25–27 % des pixels de sa boîte
> changés, 0–1,7 % à côté). Le rideau de la trace
> coupé pendant toute lecture (il couvrait la poursuite et la tour). ⌫ rend aussi le mode de rotation d'avant (« autour » le
> met en orbite). La tour garde son champ minimal de 2° : le drone y fait ~20 px à 260 m.
> **Fait — pales, D2c et S12 (10 déc.)** : Sam, en voyant les captures : « pas d'hélices » — deux pales visibles par rotor, à un
> angle propre à chacun, sous un disque de flou à 25 % (940 triangles en tout). **Réalisateur** : les plans du replay
> (`game/replay.ts`) sont ceux d'un avion, à 24–35 m — un drone de 0,35 m y fait quelques pixels — ; il coupe donc entre les
> vues du drone (nacelle, poursuite, autour, tour) selon les 3 s à venir (nadir, virage > 30°, > 6 m/s, montée > 5 m, sinon
> chacune à son tour, jamais deux fois la même), au rythme du replay (`cutLength`, 3,2–5 s du vol). **S12** : ▶ en F-35 avec
> « données SIG » : le drone vole sur sa trace (42 m en 6 s), la caméra reste à l'avion, ses maintiens et son vol intacts.
> **Trouvé par l'e2e** : en pause, le sujet portait la vitesse de la trace et la monture « autour » dérivait à ~6 m/s (sa
> vitesse est maintenant celle de la trace × la vitesse de lecture, 0 en pause ; test unitaire) ; `set`/`seek` sans lecture
> active répondaient « no track » (ils vont maintenant à la première trace). e2e `drone-play` run 12 : 43 contrôles.
> **Pas encore** : « heure du vol » non vérifiée par e2e ; le temps de préparation non mesuré ; le coût du modèle non mesuré ;
> la lecture d'un GPX importé (il perd ses temps) ; un KML `gx:MultiTrack` hors paquet ne joue que son premier morceau ; le
> drone n'a ni collision ni place au radar (voulu, S12).

### D3 · Les photos en cartes postales

- `PhotoOverlay` dessiné :
  - un cadre texturé à une distance réglable devant le point de prise ;
  - les arêtes de la pyramide de visée ;
  - le point de prise.

  On le choisit dans la vue, dans l'explorateur (vignettes) ou sur la carte 2D (cône de visée). Le cadre passe par la passe de l'appareil, non éclairé, image en 2048 px (voir la limite de D4).
- **« Voir depuis la photo »** :
  - la caméra libre va à la pose de la photo (transition de l'Atlas) ;
  - son champ devient celui de la photo ;
  - la photo se fond sur le rendu, avec opacité et rideau glissant.

  C'est aussi l'outil d'alignement entre la réalité et le jeu.
- **Témoins de l'outil d'alignement (règle 3)** : l'écart des contours entre la photo et le rendu, mesuré en pixels. Témoin positif : une pose décalée de 2°, vue. Témoin négatif : une A/A, nulle.
- Une photo prise pendant un vol tracé a son repère sur la trace, et la lecture peut s'y arrêter.
- **Plus tard (sur décision de Sam)** : la photo projetée sur le relief et le scan, une seconde sorte de drapé.
- **Passage :** e2e `drone-photos` :
  - trois photos d'essai à leur place ;
  - « voir depuis » : pose et champ égaux au manifeste ;
  - fondu à 50 % ;
  - cadre caché derrière la crête.

> **Fait (10 déc., branche `sig-drone`)** : `gis/photo.ts` (pose d'une photo : celle du manifeste du paquet, sinon celle du
> `PhotoOverlay` KML — absolu + N, tilt − 90, ViewVolume rendu symétrique —, son cadre), `PhotoOverlay` lu par `kml.ts`, les cadres
> dessinés par la passe `gis lines` (16 au plus à moins de 3 km, non éclairés, testés en profondeur ; trait blanc et rayons),
> « Voir depuis la photo » (`ui/photo-view.ts` : caméra libre à la pose, champ de la photo, fondu et rideau, Échap), la distance du
> cadre dans la fiche, `__bh.gis.photos`, l'action TARS `gis photo`. **Deux défauts de profondeur de D1 trouvés et corrigés** : un
> trait ou une photo devant un objet SIG 3D (la tour Eiffel) en était caché — ses pixels dans la scène, puis ses pixels partiels
> (la distance lue dans « ship: motion »). e2e `drone-photos` (tour Eiffel, détails élevés, tout chargé avant chaque vue) passé en
> fenêtre sur le M1 Max, 109 contrôles. **Écarts au plan** : la crête devient la tour Eiffel (Sam) ; la caméra va à la pose d'un
> coup, sans la transition de l'Atlas ; ni vignettes dans l'explorateur ni cône sur la carte 2D ; l'arrêt de la lecture sur une
> photo prise pendant le vol n'est pas fait ; image non réduite à 2048 px (les photos d'essai font 640 × 480). Coût du dessin des
> photos non mesuré.

### D4 · Le scan d'ODM

- Le lecteur glTF accepte **`KHR_texture_basisu`** par le décodeur KTX2 existant.
- Les images des scans et des photos sortent de la limite de 512² : un tableau par scan, de 1024² ou 2048² compressés, borné par un budget mémoire écrit (§8).
- **Niveaux de détail** par erreur projetée, avec un fondu tramé comme les transparences G4-3D.
- **Masquage** des bâtiments J8, des arbres et du mobilier sous l'emprise (le mécanisme existe pour les objets SIG).
- **Conflit avec le sol du jeu** : la bande de sol est rognée par l'atelier (S5). Le jeu ne touche pas son sol différé. Si un raccord se voit malgré cela, une priorité de profondeur dans l'emprise sera proposée à Sam, mesure à l'appui.
- **Non éclairé par défaut**, la lumière étant cuite dans ses photos ; option « éclairé ». Il projette son ombre.
- **Draco** : décodé par l'atelier (S6) ; le jeu continue de le refuser avec sa raison, « convertir avec l'atelier ».
- **Passage :** e2e `drone-scan` :
  - scan d'essai posé ;
  - bâtiment générique masqué ;
  - aucun scintillement au raccord, en vue rasante et en mouvement (60 images, écart temporel mesuré) ;
  - mémoire GPU et coût relevés sur les deux Macs.

> **Fait (10 déc., branche `sig-drone`)** — avec T4 dans l'atelier (`cd36d4a`, `b91d70b`).
> - **Atelier (T4)** : `tools/package/scan-odm.ts` lit le GLB d'ODM (Draco décodé par glTF Transform, `CESIUM_RTC` + UTM), passe
>   chaque sommet en WGS84 (`utm.ts`, Krüger à l'ordre 6, < 0,1 mm contre PROJ), le recale sur le sol nu LiDAR (le biais : le mode
>   des écarts près du sol, 1,02 m sur le vrai site), rogne la bande de sol (< 0,3 m), le passe en est-nord-haut autour de son
>   origine, fait 3 niveaux par meshoptimizer, ses images en KTX2 UASTC 1024², son emprise (cellules de 1 m tenues, élargies d'un
>   mètre, une enveloppe convexe par morceau). Un scan synthétique sur un lieu public (`scan.ts` : un bâtiment BD TOPO du
>   Champ-de-Mars refait en maillage scanné, croix orange au milieu du toit) est la donnée d'essai du dépôt
>   (`tests/fixtures/drone/eiffel-scan.kmz`). **Défaut trouvé par l'e2e et corrigé** : le passage aux axes glTF retournait les
>   triangles alors que c'est une rotation — toutes les faces à l'envers, le toit sombre et sa croix invisible ; un test
>   d'orientation de chaque côté (atelier, `tests/gis-scan.test.ts`).
> - **Jeu** : `gltf.ts` accepte `KHR_texture_basisu` (images `.ktx2`) ; un **tableau d'images compressées** à part (`ship.ts`
>   `gisKtxPicture`, liaison 46 `gisKtx` : 1024², BC7 ou ASTC sRGB transcodé hors du fil, 128 couches et 160 Mio au plus ;
>   matériaux 800…1951) ; le masquage par l'**emprise du manifeste** (`service.scanFootprint`), pas l'enveloppe du maillage — et
>   **un scan masque bien qu'il soit placé en altitude absolue** (défaut trouvé par l'e2e : seuls les objets posés au sol
>   masquaient ; témoins positif et négatif dans `tests/gis-scan.test.ts`) ; `drone-package.ts` lit les erreurs par niveau ;
>   Draco toujours refusé, la raison dite (« décode-le d'abord — glTF Transform, un scan par l'atelier »).
> - **Écarts au plan** :
>   - le jeu dessine le niveau 0 du paquet et fait **ses propres niveaux de détail** (`ship-lod.ts`, déjà là pour tout maillage
>     SIG, choisis sous 0,5 px) : pas de fondu tramé entre les niveaux du paquet, qui restent pour Google Earth et les autres
>     lecteurs ;
>   - l'option « éclairé » n'est pas faite (non éclairé seulement) ; l'ombre portée est celle de tout objet SIG, non vérifiée
>     à part pour le scan ;
>   - images en 1024² (pas 2048²).
> - **e2e `drone-scan`** (près de la tour Eiffel, détails élevés, tout chargé avant chaque vue, exemples du SIG retirés) passé sur
>   les deux Macs avec le scan synthétique — M1 Max en fenêtre (run `20261210-054057`), kerr-mini plein écran
>   (`20261210-064017-drone-scan-mini2`) :
>   - A/B vu du dessus (la passe de l'appareil coupée, mêmes masques) : 99,5 / 99,4 % changé dans l'emprise, 0,04 / 0,06 % hors ;
>   - croix du toit à 0,02 / 0,01 m de sa place ; 1 bâtiment J8 retiré dessous, rendu quand le scan est caché ;
>   - pied en vue rasante : écart temporel 0,01 / 0,02 sur 60 images (mur 0,05 / 0,06) ;
>   - images BC7, 1,3 Mio ; aucune erreur de page.
> - **Le vrai scan de Sam** (ODM, son lieu gardé privé ; paquet dans l'atelier, hors de git) passé sur le M1 Max (run
>   `20261210-054544`) : 86 954 triangles dessinés à 186 m (182 088 au niveau 0), 32 images BC7, 42,7 Mio ; 42,3 % changé dans
>   l'emprise (le sol rogné y laisse celui du jeu), 0,01 % hors ; 6 morceaux d'emprise, 5 bâtiments du jeu retirés ; pied 0,40
>   (mur 0,48). Un bâtiment du jeu restait visible au bord de la maison (son centre hors des morceaux de l'emprise) : **le
>   masquage d'un scan est maintenant par chevauchement** (Sam, 10 déc. : 30 % de la boîte d'un bâtiment dans l'emprise suffit ;
>   `building-masks.ts`, témoins dans `tests/building-masks.test.ts`) — 6 bâtiments retirés, le bâtiment gris parti (run
>   `20261210-063526`).
> - **Coût** (image GPU médiane, profileur coupé, montré/caché alternés ×4, le bâtiment remplacé déduit) : synthétique +2,2 à
>   +3,2 ms sur le M1 Max (trois passages), +5,6 et +6,4 ms sur kerr-mini (deux) ; vrai scan +3,3 à +8,2 ms sur le M1 Max (trois).
>   Ces écarts mêlent le scan et l'allumage de la passe de l'appareil, sans autre objet en caméra libre ; non séparés, bruit de
>   plusieurs ms d'un passage à l'autre. La mémoire GPU des images est celle de `gisPictureStats` ; le reste non mesuré.
>   Le vrai scan n'a pas été passé sur kerr-mini (le paquet ne quitte pas ce Mac).
> - **Photos du même endroit (10 déc., à la demande de Sam)** : l'atelier pose les images de la reconstruction par OpenSfM
>   (`photo-odm.ts`, `scan-odm --photos N`, `6ac5c04` : images non distordues, centre −Rᵀt et attitude depuis la rotation de la
>   vue, hauteurs sur le datum du scan — le raffinement SfM de T3, source `sfm`). e2e `drone-scan` étape 8 sur le vrai scan et
>   trois de ses photos (run `20261210-061347`, repassé à l'identique après `-060622`) : « voir depuis la photo » tombe sur le scan
>   à **0,68°, 0,38° et 0,17°** (corrélation des gradients sur tous les décalages, `tests/e2e/lib/photo-align.ts`, témoins A/A,
>   décalage connu et bruit dans `tests/photo-align.test.ts`) ; chaque photo plus semblable à la vue sous elle (0,13–0,23) qu'à
>   celles des deux autres (0,08–0,12). La chaîne entière — pose SfM, UTM → WGS84, biais LiDAR, N EGM2008, origine du scan, caméra
>   du jeu — tient donc sous 1°. Défauts propres au scan vus au rideau : textures de deux vidéos (janvier, juin) en patchwork,
>   arbres en blocs, un toit voisin mal reconstruit.
>
> **Les photos du vol contre le scan (10 déc., paquet T5 du 11 juin : 7 photos posées par la télémétrie, 3 par la reconstruction)**.
> Trois corrections d'abord, vues aux captures : les cadres des autres photos (images et rayons) et le rideau orange de la trace
> étaient dessinés dans la vue comparée — retirés pendant « voir depuis la photo » (main.ts) — ; le choix des photos comparées ne
> regardait que l'origine du scan à 4 m — c'est désormais la portée le long de l'axe jusqu'au maillage fin (`tests/e2e/lib/scan-ray.ts`,
> témoins `tests/scan-ray.test.ts`) — ; le témoin croisé opposait deux vues d'une même descente (3,6 m, même axe) — il n'oppose plus
> que des poses à plus de 5 m ou 15°. **Le contrat gagne `uncertaintyM`** (facultatif, la place de la photo en mètres ; l'atelier
> écrit 1,5 m pour la télémétrie : GNSS sans RTK, trace contre ODM 0,6 m en plan et 1,26 m en hauteur) : à 12 m du toit, 1,3 m
> d'écart vaut 6°, l'angle seul ne juge pas une photo prise de près. **Résultats** (run du 10 déc., e2e `drone-scan` passé) : SfM
> 0,38–0,70° (limite 1°) ; télémétrie, photos à 10–18 m du scan, 2,6–3,6° pour des limites √(3² + atan(1,5/portée)²) de 5,6–9,1° ;
> deux photos à 7,4 et 5,2 m d'un toit dites et non comparées ; chaque photo plus semblable à sa vue qu'à celles des autres poses
> (8/8). L'écart des photos de télémétrie est **vertical et du même signe** sur les cinq (le rendu voit de plus haut) : cohérent
> avec les +1,26 m du scan de juin contre la trace ; à revoir avec le scan d'une seule saison (accordé par Sam). Non fait : la
> calibration du champ des photos (47,7° non mesuré).

### D5 · TARS et `__bh`

- **TARS** : « rejoue le vol du 11 juin », « pause », « deux fois plus vite », « va à la photo 3 », « montre le scan ». Les mêmes actions que le calque, avec leurs refus dits.
- **`__bh.gis.track`** : `play`, `pause`, `seek`, `speed`, `view`, `state`. Les photos et le scan passent par les membres existants de `__bh.gis`. BH-API est tenu.
- **Filmer** : le Studio enregistre déjà la caméra libre (RV12). Une lecture enregistrée par ● se filme donc sans code nouveau ; c'est vérifié une fois dans l'e2e de D7.
- **Passage :** `tests/tars-tools.test.ts` ; parité calque / TARS / `__bh` (VERIFICATION-FORMELLE §3.2).

> **Fait — D5 (10 déc.)** : les actions étaient déjà là depuis D2–D4 — TARS `gis` `track` (`track_op` list, play, pause, stop, seek,
> set : `speed`, `view`, `loop`, `flight_time`, `t`), `photo` (`photo_op` list, view, set, close, frame), `find` + `goto` pour
> « montre le scan » ; `__bh.gis.track` (`list`, `active` — l'état —, `play`, `pause`, `stop`, `seek`, `set` — vitesse et point de
> vue passent par `set`, pas par des membres à part : une seule porte, vérifiée une fois) et `__bh.gis.photos`. Le lot ajoute leur
> **preuve de parité**, `tests/gis-drone-tars.test.ts` (plutôt qu'un ajout à `tars-tools.test.ts`, qui ne monte pas de SIG) : deux
> mondes jumeaux, chacun le vrai `GisService` avec le paquet synthétique de l'atelier et le scan d'exemple, la vraie `TrackPlayback`
> derrière le vrai `gisApi` ; l'un mené par l'outil `gis` de TARS, l'autre par `__bh.gis`. Après chaque ordre (rejouer, ×2, pause,
> glisser à 30 s, vue poursuite en boucle, ▶, ×4 à l'heure du vol, ⌫) les deux lectures sont identiques — état, temps, réglages, la
> caméra posée et la date de la scène, les réglages gardés au projet ; chaque refus (piste inconnue, vitesse 3, vue inconnue) est dit
> par TARS mot pour mot comme `__bh` le dit ; « va à la photo 3 » et « montre le scan » font les mêmes appels (cadrage identique).
> Témoin négatif injecté : `flight_time` mal transmis par TARS → le test échoue. **Reste à D6** : Escape, ⌫, le calque retiré et
> l'appareil pris, sur le vrai chemin de `main.ts` (l'explorateur). Le Studio qui filme une lecture : à l'e2e de D7.

### D6 · Les preuves

- **Explorateur `tests/verify/track-play-explore.test.ts`**, sur le vrai `TrackPlay` et le vrai chemin de pose. Son alphabet est fait des entrées du joueur, de TARS et de `__bh` : charger, ▶, ⏸, glisser, vitesse, point de vue, ⌫, Escape, changer de mode, prendre un appareil, retirer le calque. Ses invariants :
  - TRK-1 : en lecture, le sujet `drn:` est l'échantillon interpolé. En vue Nacelle sans regard libre, la caméra est la sienne ;
  - TRK-2 : ⌫ arrête toute lecture, et la caméra reste à sa pose ;
  - TRK-3 : la lecture ne change aucun appareil, ni le temps simulé hors de l'option « heure du vol », ni les réglages du joueur. Le champ est rendu en quittant la Nacelle, et l'heure en fin de lecture ;
  - TRK-4 : la recherche reste bornée, et un trou n'est jamais interpolé ;
  - TRK-5 : retirer le calque ou cacher le SIG arrête la lecture ; prendre un appareil ne touche ni la lecture ni l'appareil ;
  - TRK-6 : SIG fermé = aucune passe, aucun sujet `drn:`.
- Inscriptions :
  - registre `src/verify/explorers.ts` ;
  - domaine de mutation `track` (90 %) ;
  - fichiers dans `proof-map.ts`.
- Fichiers que la fonction touche (relevé du 10 déc.) :

  | Domaine | Fichiers |
  |---|---|
  | Réglages | `settings.ts`, `ui/schema.ts`, `ui/settings/menu.ts` (ou `LAB_ONLY`), `settings/graph/verify.ts` |
  | Actions | `automation.ts` + BH-API, `ai/game-tools.ts`, `ui/core/actions.ts`, `input/keymap.ts` si une touche est ajoutée |
  | Interface | `ui/gis-panel.ts`, `ui/graph/current.ts`, `tests/verify/surfaces-parity.test.ts` |
  | Simulation et modes | `sim/graph/current.ts`, `game/modes.ts` |
  | Preuves | `verify/proof-map.ts`, `verify/explorers.ts`, `tests/verify-register.test.ts`, `tests/mutate.test.ts` |
- E2E `contract` : `drone-play` (données synthétiques). E2E `journey` (D7) : avec les vraies données de l'atelier, sur ce Mac seulement, jamais commitées.

> **Fait — D6 (10 déc.)** : la lecture a désormais **un propriétaire**, `src/gis/drone-session.ts` : la `TrackPlayback`, la caméra
> mise sur le drone et rendue, « heure du vol » et sa date rendue, les arrêts (SIG caché, caméra sortie du drone), le drone publié ou
> non ; `main.ts` lui donne la caméra et l'horloge du jeu derrière une interface. **L'explorateur
> `tests/verify/track-play-explore.test.ts`** mène ce vrai code avec le vrai `GisService` (le paquet synthétique et une seconde
> trace KML), `__bh.gis` et l'outil `gis` de TARS : ▶ (calque, TARS, scène déjà prête, l'autre trace), ⏸, glisser (120 s, 77 s dans
> un trou, la fin), ×4, une vitesse refusée, les vues, « heure du vol », ⌫, regarder ailleurs, une date du joueur, prendre et ranger
> un appareil, le SIG en vol, retirer le calque, des images, et la préparation (prête, partielle, en échec, une ancienne répondant
> en retard). Profondeur 4 (2 804 états, ~50 s) et trois chemins plus longs (une seconde lecture après une première). Invariants
> TRK-1…7 (pose publiée, caméra sur le drone, une seule lecture, préparation à elle ; ⌫ et tout arrêt rendant cible et mode ; rien
> d'autre possédé, la date suivant le vol puis rendue ; temps borné, trous ; arrêts pour leurs raisons seules, dites dans la ligne ;
> SIG caché = aucun drone ; réglages et temps gardés au projet), la machine (27 arêtes faites, 17 déclarées hors de portée de
> l'autorité, au cliquet), 6 témoins positifs. **Banc de mutation `track` : 76/76 = 100 %** (les lignes du réalisateur, testées à
> part, et 11 mutants équivalents écartés avec leur raison). **Défauts trouvés et corrigés** : la vue laissée « à bord » de la Lune
> après ⌫ ; la lecture poursuivie le SIG caché (drone toujours publié) ou la caméra mise ailleurs ; la date de la scène non rendue
> après « heure du vol » ; ▶ sur une lecture en cours la re-préparait, et l'échec de cette préparation la lâchait encore « en
> lecture » — ▶ ne prépare plus que ce qui repart, et remet la caméra sur le drone. Une lecture arrêtée sans le joueur dit pourquoi
> (`why`). e2e `drone-play` repassé. **Pas encore** : la fiche n'affiche pas cette raison ; « heure du vol » non vérifiée par e2e.

> **Fait (10 déc. 2026, hors lots, demande de Sam en essayant le jeu) : chaque objet d'un KMZ affiché ou caché à part.** Dans
> l'explorateur SIG, chaque objet d'une couche ouverte a sa case (trace, chaque photo, le scan), et une case par sorte (« Toutes ses
> photos / objets 3D / traces ») les bascule ensemble. Même action par `__bh.gis.show(id | ids)` et TARS `show`. Gardé avec le
> projet. Une trace cachée ne se joue pas, et sa lecture s'arrête. Preuves : `tests/gis-feature-switch.test.ts`, TRK-8 dans
> `track-play-explore` avec son témoin.

### D7 · Finir

- Docs :
  - manuel du joueur (SIG, FR et EN) ;
  - BH-API ;
  - GRAPHICS-PIPELINE (passes, budgets, mesures) ;
  - E2E-CATALOGUE ;
  - la carte des docs.
- Le gros e2e du parcours du §8, montré à Sam en captures et graphiques, un film du Studio inclus.
- Le journal et le carnet des réglages.

## 8. Le parcours de référence et les budgets

| Étape | Condition observable |
|---|---|
| Glisser le paquet sur le SIG | Fiche d'import :<ul><li>ce qui est lu (vol, photos, scan) ;</li><li>datums ;</li><li>incertitudes ;</li><li>ce qui est ignoré.</li></ul>Le projet est relu hors ligne après un rechargement. |
| Cadrer le vol | Trace, rideau, ombre et photos visibles ; trace cachée derrière le relief ; scan posé sans scintillement |
| ▶ dans le calque | Préparation annoncée, puis lecture sans attente de tuile visible ; la caméra suit la trace, sans à-coup aux échantillons ni aux virages |
| ⏸, glisser, ×4, fin | La pose suit le temps choisi ; la fin rend la caméra au joueur |
| Voir depuis une photo | Pose et champ exacts ; fondu |
| ⌫, Escape, prendre un avion | Lecture arrêtée, caméra libre à sa pose, l'avion pris comme d'habitude |

**Budgets (objectifs proposés, à mesurer, pas des résultats) :**
- SIG fermé : **0** (A/A).
- Trace et photos montrées : **≤ 0,3 ms** sur le M1 Max, ≤ 0,6 ms sur kerr-mini. La lecture elle-même est du CPU, quelques µs par image.
- Un scan de 250 000 triangles : **≤ 1,5 ms** sur le M1 Max dans la passe de l'appareil.
- Textures : ≤ 64 Mio par scan, compressées.

Chaque lot écrit son coût mesuré (GRAPHICS-PIPELINE §8).

## 9. Décisions

### 9.1 Décisions de Sam (10 déc. 2026)

| # | Décision |
|---|---|
| S1 | **La lecture = la caméra du jeu le long de la trace 3D, avec l'attitude.** Pas la vidéo du drone : ni proxy, ni synchronisation, ni superposition. |
| S2 | **Un bouton ▶ dans le calque SIG**, sans passer par le lecteur de replay du vol. |
| S3 | **L'atelier reste à part, sur ce Mac** : un dépôt git local, sans les données du drone (fait : `52c5ac0`). |
| S4 | **L'heure de la scène prise à celle du vol : une option**, un interrupteur dans la fiche de la trace, éteint par défaut ; l'heure d'avant est rendue à la fin. |
| S5 | **La bande de sol du scan est rognée dans l'atelier** (T4) : le jeu ne change pas son sol différé. |
| S6 | **Draco est décodé dans l'atelier** (T4) : le jeu continue de le refuser avec sa raison, « convertir avec l'atelier ». |
| S7 | **Les modifications de `black-hole-gpu` se font sur la branche `sig-drone`.** |
| S8 | **Deux sortes de vues pendant ▶** : la caméra de la nacelle, et le drone vu avec sa position et son attitude, avec les vues de caméra habituelles d'un avion (autour, poursuite, réalisateur…). |
| S9 | **Regard libre** pendant la lecture. |
| S10 | **Voir le drone de l'extérieur : oui**, avec un modèle simple mais réaliste, peu coûteux. |
| S11 | **Le champ du drone** dans la vue de la nacelle. |
| S12 | **▶ autorisé avec un appareil piloté** : le drone vole dans l'espace aérien. |

### 9.2 Points tranchés par défaut (à dire à Sam, révisables)

| # | Choix | Pourquoi |
|---|---|---|
| Q7 | Données d'essai **synthétiques sur un lieu public** ; les vrais vols seulement sur ce Mac | dépôt public |
| Q8 | Lignes en altitude par une passe **`gis lines`** après `display`, confirmée par la mesure à l'ouverture de D1 | traits nets, largeur en pixels, SIG fermé = 0 |
| Q11 | Ordre : T0 → D0 → T1 + D1 → D2 → T3 + D3 → T4 + D4 → D5 → D6/D7 | la trace et ▶ portent toute la chaîne des datums et du temps |
| Q12 | Le drone sans collision, ni radar, ni TCAS | c'est un replay visuel, pas un trafic simulé |
| Q13 | Le modèle du drone fait dans le code, sans fichier ni marque | aucune licence ni téléchargement, coût borné |

## 10. Limites et précautions

- **Vie privée.**
  - Une trace révèle des lieux de vie, une photo des personnes et des propriétés. Le manifeste porte `private`.
  - Le jeu n'envoie jamais un paquet à un service (proxy SIG, TARS distant).
  - L'export d'une couche privée demande confirmation.
- **Aucune marque DJI dans l'interface.** La clé DJI Open API ne quitte pas l'atelier.
- **Les saisons.** Le scan, les photos et l'orthophoto IGN ont chacun leur date. La fiche la dit, et le fondu des photos montre l'écart sans le corriger.
- **Distorsion.** Le jeu rend en perspective pure ; la distorsion résiduelle de l'optique (k1 = 0,065) laisse quelques pixels d'écart aux bords du fondu d'une photo. Un redressement par l'atelier existe (`undistort_frames.py`), à prendre si D3 le montre.
- **Pas de modèle de vol du drone.** Ce plan **rejoue** des vols, il ne les **simule** pas : c'est le « replay visuel » de [§19.9 de la stratégie](ANALYSE-STRATEGIE-RENDU-2026-11-03.md#199-sauvegarde-checkpoint-et-replay--trois-fidélités-distinctes). Piloter un drone serait un appareil de plus, avec toute sa vérification.

## 11. Contribution à la destination

Ce plan ajoute du contenu réel et vérifiable sans second système, selon les pratiques de la destination WebGPU AAA :
- les données sont préparées avant la frame (atelier, workers, KTX2, niveaux de détail) ;
- les datums restent explicites (ellipsoïde, EGM2008, provenance) ;
- une seule autorité par responsabilité : le SIG possède la lecture, la caméra sa pose ;
- chaque passe nouvelle a son budget et sa mesure, et le SIG fermé coûte zéro.

« Voir depuis la photo » donne au projet une comparaison directe entre la réalité et le rendu, à la pose exacte (relief,
bâtiments, lumière). C'est le jugement humain que demande le §19.13 de l'[analyse stratégique](ANALYSE-STRATEGIE-RENDU-2026-11-03.md),
hors de tout score d'image.
