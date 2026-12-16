# Carte des chargements, compilations et changements de shader

*Premier jet du 15 décembre 2026 (01:18 UTC), `main` à `1b713b229` ; **complétée par VC1 le même jour** (transitions de jeu,
appareils, scènes, premiers usages) **et tenue depuis VC2 par `bun scripts/load-inventory.ts --check`** (chaque fichier, bit de
la clé et étape de chargement du code y est nommé ; annexe B générée) ; **écrite en données depuis VC3** dans
`src/load/graph/current.ts`, vérifiée par `bun scripts/load-graph.ts --check`. Les deux se tiennent ensemble : une ligne
changée ici change là. Lecture statique du code et de [GRAPHICS-PIPELINE.md](../GRAPHICS-PIPELINE.md) §5 et §7.
Aucun code modifié, aucun test lancé, aucune mesure nouvelle.*

**But** : savoir, pour chaque événement du jeu qui lance un chargement, une compilation ou un changement de shader, ce que le
joueur subit. C'est la base pour décider ensuite où et comment « tricher » ([BIBLE-NARRATIVE-LORE](BIBLE-NARRATIVE-LORE.md)) et
pour la vérification formelle des chargements ([PLAN-VERIFICATION-CHARGEMENTS](PLAN-VERIFICATION-CHARGEMENTS.md)).

**État de preuve de cette carte** :

| Partie | État |
|---|---|
| §3 Clé des noyaux du traceur | **lu dans le code, complet** pour `renderer.ts` (chaque `featureKey |=`) |
| §4 Pipelines hors traceur | lu dans GRAPHICS-PIPELINE §5.4 et recoupé par un comptage `grep` ; les déclencheurs de jeu de chaque site ne sont pas tous relus |
| §5 Données et workers | familles nommées d'après l'en-tête de chaque fichier ; déclencheurs lus pour les appareils, le personnage, l'aviation, le Linux embarqué, le son ; **supposés** pour la météo, l'espace et le trafic (D9–D11) |
| §6 Transitions de jeu | **lu dans le code** (VC1, 15 déc.) : chaque chemin de placement, d'appareil et de premier usage, avec sa fonction ; quelques points inférés, dits en §8 |
| Toutes les classes | **déclarées par lecture**, aucune observée. Les durées citées viennent de GRAPHICS-PIPELINE §5.5 et §7, avec leur date |

---

## 1. Les classes (décisions de Sam, 15 décembre 2026)

| Classe | Sigle | Définition | Seuil |
|---|---|---|---|
| **Invisible** | I | Le travail se fait sans que l'image ni les commandes ne le montrent | à-coup < 100 ms |
| **Visible mais jouable** | V | Le joueur voit un état provisoire (sol grossier, remplaçant, fondu, pastille, à-coup) et garde image et commandes | à-coup ≥ 100 ms, ou état provisoire affiché |
| **À l'aveugle** | A | L'image est figée ou absente alors que la simulation avance : les commandes répondent, le joueur ne voit pas | image figée ≥ 1 s |
| **Injouable** | B | Les entrées de jeu sont bloquées (voile, intro, reprise du GPU) | toute durée |

Chaque arête se classe **deux fois, à froid et à chaud**, sur le M1 Max et kerr-mini (l'iPad plus tard ; kerr-pc retiré du parc le 16 déc. 2026). « À froid » :
cache des pipelines du pilote vidé (`KC_COLD=1`, `tests/e2e/probes/kernel-compile.e2e.test.ts`) et cache de tuiles vide. Un même
voyage peut être I à chaud et A à froid.

---

## 2. Ce que le moteur fait quand un noyau manque

`traceVariant` ([renderer.ts:6676](../../src/renderer.ts)) rend, dans l'ordre :

1. le noyau de la clé elle-même ;
2. le noyau général, s'il est compilé (il ne l'est plus au démarrage : `generalOnDemand`) ;
3. un noyau d'une autre clé qui **couvre** ses fonctionnalités (`coveringVariant`, `renderer.ts:7259`) ;
4. pour le raster, un **remplaçant** : la clé la plus proche, les fonctionnalités manquantes non dessinées (`rasterStandIn`,
   `renderer.ts:6798`) ;
5. rien : **la dernière image reste**, et l'étape `scene-tracer` s'affiche en pastille (`noteSceneTracer`, `renderer.ts:14575`).

Les cas 1 à 3 sont I, le cas 4 est V, le cas 5 est A.

**Signaux déjà présents dans le code** (à réutiliser, rien à inventer) :

| Signal | Où | Ce qu'il dit |
|---|---|---|
| `compileReport()` | `renderer.ts:12286` | `complete`, `compiling`, `standIns` (« stand-in » ou « none » par noyau), `failed` |
| `loading` (`LoadTracker`) | `src/loading.ts` | étapes en cours : `gpu`, `shaders`, `pipelines`, `ephemeris`, `sky`, `stars`, `maps`, `earth`, `scene-tracer`, et les maillages demandés en jeu `ranger`, `endurance`, `iss`, `jwst` |
| `gameEntry.busy`, `lastWait` | `src/ui/entry.ts` | voile levé ou non, ce qu'il a attendu et combien |
| `earthTiles.pending`, `arrivals` | `src/system/earth-tiles.ts` | tuiles en attente, parcours d'une tuile (demandée → dessinée) |
| `earthScenery.stats()` | `src/system/scenery.ts` | état du décor |
| `__bh.boot()` | `src/boot-timeline.ts` | marques du démarrage |

**Défaut connu à corriger avant toute mesure** (GRAPHICS-PIPELINE §9.5) : `loading.stage()` écrase une étape de même identifiant
et `bootMark` ne note qu'une fois. Un second `scene-tracer` (voyage, changement de mode) est perdu ; `earthSettled` et
`tracerSettled` n'ont pas d'horodatage.

---

## 3. Changements de shader : la clé des noyaux du traceur

Chaque ligne est une condition qui change `featureKey` dans `src/renderer.ts`, donc qui peut demander un nouveau jeu de noyaux
(`main`, `env`, `lut`, `aerial`, et en raster `shade*`, `clouds`, `skyFill`, `discs`).

| Id | Condition | Bit | Ligne | Déclencheurs de jeu | Anticipé ? |
|---|---|---|---|---|---|
| K1 | Bande d'observation (`band`) | 1 | 6657 | réglage | galerie des scènes ouverte (AH9, D36 — 16 déc. 2026) |
| K2 | Polarisation (hors trou de ver) | 2 | 6658 | réglage | galerie des scènes ouverte (AH9) |
| K3 | Jet | 4 | 6659 | réglage, scène | galerie des scènes ouverte (AH9) |
| K4 | Point chaud | 8 | 6660 | réglage, scène | galerie des scènes ouverte (AH9) |
| K5 | Flot chaud | 16 | 6661 | réglage, scène | galerie des scènes ouverte (AH9) |
| K6 | Trou de ver | 32 | 6662 | réglage, scène | au premier lancement : la calibration (AH8, 16 déc. 2026) |
| K7 | Disque épais | 64 | 6663 | réglage, scène | au premier lancement (AH8) |
| K8 | Des corps dans la scène | 128 | 4058 | scène, côté du trou de ver | au premier lancement (AH8) |
| K9 | Genre du corps proche (`NEAR_KIND`) | 4 bits à `NEAR_KIND_SHIFT` (25–28 ; 3 bits à 26 avant le 3ᵉ lot d'EW2, 16 déc. 2026 : la Lune et Mercure, 8, à part des mondes de Gargantua et d'une étoile, 3) | 4063 | voyage, téléportation, approche | **oui** au départ d'un voyage (`prewarmNear`, `renderer.ts:7587`) ; non pour une téléportation |
| K10 | Pistes proches, sol non raster | 256 | 4495 | approche d'un aérodrome en vue tracée | non |
| K11 | Métrique de Kerr nécessaire | 512 | 3996 | éloignement de la Terre, côté Gargantua | au premier lancement (AH8) |
| K12 | Météo, orage ou poussière près de la caméra | 1024 | 4978, 5852 | météo réelle ou choisie, Mars | figé par le profil Terre-raster |
| K13 | Ombre d'un corps sur un autre | 2048 | 4533 | éclipse | figé par le profil |
| K14 | Surface régionale | 4096 | 4991 | arrivée des données de la zone | **oui** (`aheadKey`, `renderer.ts:4987`) |
| K15 | Décor | 8192 | 4994 | arrivée du décor | **oui** (`aheadKey`) |
| K16 | Aurore (kp > 0) | 16384 | 4873 | météo spatiale, latitude | figé par le profil |
| K17 | Cache de terrain | `FEATURE_TERRAIN_CACHE` | 4961 | vue tracée de la Terre | non |
| K18 | Raster du terrain | `FEATURE_TERRAIN_RASTER` | 4962 | altitude, mode | non |
| K19 | Raster primaire (profil Terre-raster) | `FEATURE_RASTER_PRIMARY` | 4964 | passage sous ~100 km, fin de la marche, pôles, polarisation | **oui** si le titre est resté ouvert 8 s (`prewarmEarthFlight`, `renderer.ts:7555`) |
| K20 | Vue de coût | bits 16–19 | 3806, 8524 | Labo | non |
| K21 | Réglage fin (`tuneKey`) | bits 20+ | 3806, 8578 | Labo | non |
| K22 | Noyau de qualité `q`, `lutq` | hors clé | cascade qualité | vue fixe, photo, rendu hors ligne | non |

**Sous le profil Terre-raster (K19)**, météo, aurore, ombre, surface et décor ont leurs constantes fixées pour tout le vol bas :
K12 à K16 n'y recompilent rien (GRAPHICS-PIPELINE §5.2).

**Cache en session** : 4 clés (`variantCacheMax`), 64 pipelines par constantes, 32 modules spécialisés. Entre sessions, seul le
cache du navigateur et du pilote : rapide sur Mac, sans effet sur les gros noyaux sous Windows (kerr-pc, 28/10, périmé).

**Autres causes de recompilation** : `csmEvery`, `clvEvery`, `skyAirN` (modules entiers), classe de device, perte du device.

---

## 4. Pipelines hors traceur

Compté par l'arbre syntaxique (`bun scripts/load-inventory.ts`, VC2, 15 décembre) : **158 sites de création de pipeline** dans
42 fichiers — 72 **synchrones** (37 dans un constructeur, 35 ailleurs) et 86 **asynchrones**. « Hors d'un constructeur » est
une lecture de la syntaxe : une fonction appelée au démarrage (le bruit 3D, la FFT de la mer) y compte aussi ; seule
l'observation dira lesquels tombent après la première image. Le détail des sites est en annexe B, et dans l'annexe A de
GRAPHICS-PIPELINE (`bun scripts/pipeline-inventory.ts`).

| Id | Quand | Quoi | Sync ? | Classe déclarée | Mesuré ? |
|---|---|---|---|---|---|
| P1 | Démarrage, constructeur de `Renderer` | ≈ 56 pipelines : vaisseau 23, personnage 17, FFT de la mer 5, station 3, Endurance 2, ciel 2, cartes 2, bruit 1, atlas météo 1 | sync | B (avant la 1re image) | **jamais** (tâche longue 200–380 ms juste après) |
| P2 | Démarrage | post ×18, display ×2, attendus ; **l'étage 0** (B2, 15 déc. 2026 : `stage0.wgsl`, ≈ 1 s parmi le travail du démarrage sur le M1 Max, non attendu — l'image qu'il dessine quand aucun noyau du traceur ne peut le faire, classe V au lieu de A) | async | B (avant la 1re image) | non |
| P3 | Démarrage | masque du cockpit ×2, grille du warp, GTAO, non attendus | async | I | non |
| P4 | Première tuile de la Terre | cache de terrain, raster du terrain, horizons, rivage | async | I ou V | non |
| P5 | Arrivée du décor | raster du décor (26 sites), arbres proches et imposteurs | async | V (fondu) | non |
| P6 | Approche d'un autre corps | raster des corps ×4 (async), horizons des corps ×2 (sync) | mixte | V | non |
| P7 | Près d'une géante | tuile des géantes ×7 ; **depuis B5 (15 déc. 2026) asynchrones, une fois par device** (avant : recréés à chaque cuisson, synchrones) | async | I | non |
| P8 | Chargement d'une carte | packers Terre, HD, nuages du jour ; **depuis B5, module et pipelines gardés par device** (avant : nouveaux à chaque chargement) ; encore synchrones à leur première création | sync (1ʳᵉ fois) | V (à-coup, 1ʳᵉ fois) | non |
| P9 | Ouverture de la carte 3D | `MapGpu` ×6 ; **depuis B5, asynchrones, une fois par device et format, partagés par la carte et la trace au sol** (avant : synchrones à chaque instance) ; la carte reste en 2D le temps de leur compilation | async | I | non |
| P10 | JWST à moins de 100 000 km | ×3 | async | I | non |
| P11 | Premier objet SIG à matériau MASK ou BLEND | découpe ×3 | async | I | non |
| P12 | Première couche SIG montrée | drapé ×1 par format, atlas de 36 Mio ; **depuis B5 (2ᵉ lot, 16 déc. 2026), le drapé et les lignes asynchrones** : la couche paraît dès son pipeline prêt, l'image n'attend pas | async | I | non |
| P13 | Premier redimensionnement | `carryHistory` | sync | V (à-coup) | non |
| P14 | Première vue thermique de l'EOTS (`renderer.ts:13413`) | ×4 | async | I (supposé) | non |
| P15 | Télescope : un pipeline par mode de fondu, à son premier usage (`deep-sky-pass.ts:433`, `:478`) ; la passe elle-même est créée au démarrage (`renderer.ts:2109`) ; **depuis B5 (2ᵉ lot, 16 déc. 2026), asynchrones** : un calque attend son pipeline, l'image non | ×1 par mode | async | I | non |
| P16 | Edmunds (forêt ×5, nuages ×2, objets ×1) : **créés au démarrage** dans le constructeur (`renderer.ts:1957–1959`), pas à l'arrivée sur la planète | — | async | I | non |
| P17 | Console Crew : page séparée (`crew/index.html`, son propre build), hors de la page du jeu | — | sync | hors parcours du jeu | non |
| P18 | Studio : accumulation au premier rendu (`renderer.ts:15148`, `accumulate.ts:82`) ; sonde de netteté | outils | sync | B (le Studio tient le vol, T26) | non |
| P19 | Feux du trafic, au premier avion éclairé (`renderer.ts:9596`) ; **depuis B5 (2ᵉ lot, 16 déc. 2026), asynchrone** : les feux paraissent une image ou deux plus tard | ×1 | async | I | non |
| P20 | Camp d'Edmunds ×3 | async | à l'arrivée | I (supposé) | non |

**Fichiers de chaque ligne** (chaque fichier qui crée un pipeline ou un module de shader) :

| Ligne | Fichiers |
|---|---|
| P1 | `ship.ts`, `character-renderer.ts`, `sea/fft-gpu.ts`, `station.ts`, `endurance.ts`, `sky.ts`, `chartoverlay.ts`, `noise3d.ts`, `mipgen.ts` |
| P2, P3 | `renderer.ts`, `system/gtao.ts`, `system/warp-grid.ts`, `system/stage0.ts` |
| P4 | `system/terrain-cache.ts`, `system/terrain-raster.ts`, `system/earth-horizons.ts`, `system/earth-shore.ts`, `system/earth-tiles.ts` (mips d'imagerie) |
| P5 | `system/scenery-raster.ts`, `vegetation/tree-near.ts`, `vegetation/tree-impostors.ts` |
| P6 | `system/body-raster.ts`, `system/horizon-maps.ts` |
| P7 | `system/giant-tile.ts` |
| P8 | `system/earth-maps.ts`, `system/hd-maps.ts`, `system/day-clouds.ts`, `system/bc-encode.ts` |
| P9 | `ui/map3d/gpu.ts` |
| P10 | `jwst.ts` |
| P11 | `ship.ts` (`cutPipesFor`) |
| P12 | `gis/drape-pass.ts`, `gis/lines-pass.ts` |
| P14 | `system/thermal-view.ts` |
| P15 | `telescope/deep-sky-pass.ts` |
| P16, P20 | `edmunds-forest.ts`, `edmunds-clouds.ts`, `edmunds-props.ts`, `camp.ts` |
| P17 | `crew/sys3d/gpu.ts`, `crew/draw/earth.ts` |
| P18 | `studio/accumulate.ts`, `frame-probes.ts` |
| P19 | `traffic/light-renderer.ts` |

---

## 5. Données et workers

16 sites de création de worker, 60 fichiers de `src/` qui téléchargent (hors service worker). Familles relevées d'après l'en-tête
des fichiers ; **les colonnes « déclencheur » et « classe » sont des hypothèses de lecture, à confirmer une par une**.

| Id | Famille | Fichiers | Déclencheur supposé | Classe supposée |
|---|---|---|---|---|
| D1 | Éphémérides DE440, JUP365 | `system/de440.ts` | démarrage (la scène attend DE440) | B |
| D2 | Ciel et étoiles | `renderer.ts` `loadSky` | démarrage | I ou V |
| D3 | Cartes des planètes | `system/planet-maps.ts` | démarrage (étape `maps`) | B puis I |
| D4 | Cartes de la Terre med puis high | `system/earth-maps.ts` | approche de la Terre, titre (CM3) | V |
| D5 | Tuiles de la Terre (relief, imagerie, IGN, ortho) | `system/earth-tiles.ts`, `national.ts`, `cog.ts`, `pmtiles.ts` | déplacement, téléportation | V |
| D6 | Décor, cellules, rues, forêt, maillages | `system/scenery*.ts`, `cell-*.ts`, `bdtopo.ts`, `cell-overture.ts`, `lux-manifest.ts` | déplacement | V (workers) |
| D7 | Cartes HD et tuiles Lune, Mars | `system/hd-maps.ts`, `moon-tiles.ts` | approche du corps | V |
| D8 | Géantes, anneaux | `system/giant-tile.ts`, `ring-profile.ts` | approche | V |
| D9 | Météo, aérosols, mer, METAR | `openmeteo.ts`, `metar.ts`, `system/weather-grid.ts`, `aerosols.ts`, `sea/marine.ts`, `water-kd.ts` | lieu, date du jeu | I ou V |
| D10 | Météo spatiale, vent solaire, ISS | `system/space-weather.ts`, `solar-wind.ts`, `iss.ts` | démarrage ou approche | I |
| D11 | Trafic réel, porte-avions, vie en mer | `traffic/feed.ts`, `controller/carriers.ts`, `game/seasim.ts` | lieu | I ou V |
| D12 | Aérodromes, approches, navigation, SID/STAR, réseau au sol | `world/runways.ts`, `approaches.ts`, `navdb.ts`, `terminals.ts`, `game/airportfetch.ts` | par tuile autour du lieu (`fieldsNear`, `loadApproachTile` depuis `controller/approach.ts`, `airportview.ts`) ; les lecteurs prennent ce qui est déjà en cache | I ou V (donnée d'instrument qui arrive) ; un aéroport du monde choisi au titre attend sa fiche (main.ts:13296) |
| D13 | Modèles des appareils et textures KTX2 | `ship.ts` (`has` :1566, `loadVessel` :1682, `loadJet` :1749, `loadTraffic` :1590), `system/ktx2.ts`, `renderer.ts` (`shipLoading` :6463, `enduranceLoading` :9576, `stationLoading` :10335) | Ranger au premier vaisseau ; les autres au changement d'appareil, une fois le Ranger prêt ; ailiers, trafic, Endurance, ISS quand ils entrent en vue | V : rien n'est dessiné avant le maillage (appareil invisible mais pilotable) ; un remplaçant n'existe que pour l'A320 gréé du trafic (`alt`) |
| D14 | Personnage | `character-renderer.ts:740` → `character-model.ts:196` | sortie à pied, EVA, marcheurs d'un salon | V (non dessiné avant son maillage, inféré) |
| D15 | Arbres proches | `vegetation/tree-asset-load.ts` | dès le voile d'entrée | I |
| D16 | Objets et couches SIG | `gis/*.ts`, worker `gis-model-worker.js` | projet SIG | V |
| D17 | Télescope (images HiPS, services) | `telescope/deep-sky-loader.ts:287`, `telescope/astro-services.ts`, `telescope/controller.ts` | `toggleTelescope` | V (images qui arrivent), jeu non tenu |
| D18 | Linux embarqué (`unkernel/web`, `unkernel.wasm`, `alpine.erofs`, `obc-rs`) | `obc/runtime.ts:480`, `:513–571` | premier `boot()` : écran du cockpit, page A320, Crew, bouton de la console | V (terminal en démarrage), jeu non tenu |
| D19 | Sons et voix | `audio/engine.ts:313` (premier geste), `:919` (worklet), `audio/samples.ts:128` (par son) ; voix de TARS par ligne (`main.ts:1981`) | premier geste, puis à la demande | I |
| D23 | Réseau des salons | `net/load.ts:13` (`net.js`, fichier à part) | ouverture du panneau réseau, `#join=` | I |
| D24 | Services de TARS (modèle, écoute) | `ai/openrouter.ts`, `ai/deepgram.ts` | une question à TARS, le push-to-talk | I pour le jeu (TARS répond plus tard) |
| D25 | Écrans de l'A320 (dessins SVG) | `a320/du/display.ts`, `a320/du/dcdu.ts`, `a320/du/ecam-common.ts` | premier affichage de chaque écran | V (écran vide puis dessiné, supposé) |
| D26 | Terminal du Linux embarqué (xterm, catalogue de scripts, commandes de l'hôte) | `ui/obc-console.ts:970` (trois `import()`), `obc/scripts-catalog.ts`, `obc/host-commands.ts` | ouverture de la console | V |
| D27 | Workers de calcul : spécialisation des shaders, mirages et réfraction, planificateur de vol, travaux CPU | `renderer.ts:7630`, `renderer.ts:5572`, `system/plan-client.ts`, `system/cpu-client.ts` | à la demande | I |
| D28 | Surface régionale (Sentinel-2, WorldCover) | `system/earth-surface.ts`, `system/earth-surface-worker.ts` | arrivée dans la zone (K14) | V |
| D29 | Fichiers de hauteurs, transcodage KTX2 (téléchargement jugé à son avancée, `system/fetch-stalled.ts`), arbres | `system/heights-file.ts`, `system/ktx-worker.ts`, `system/fetch-stalled.ts`, `vegetation/tree-asset-worker.ts` | avec D4, D13, D15 | comme eux |
| D30 | Intro (peinture en worker), noms des aéroports du titre, mise en cache hors ligne | `intro/intro.ts`, `ui/title/plane.ts`, `pwa.ts` | démarrage, titre | I |
| D31 | Outils : captures et vidéos de l'automatisation | `automation.ts` | tests et captures seulement | hors parcours joueur |
| D32 | Contours de la Terre de l'étage 0 (côtes et frontières de Natural Earth, 504 Kio — D32 du plan, 16 déc. 2026) | `system/stage0-geo.ts` | démarrage du device, hors de l'image | I (l'étage 0 dessine sans eux jusqu'à leur arrivée) |

Compté par l'arbre syntaxique : 107 appels de `fetch`, 16 créations de worker, 29 étapes de chargement annoncées, et
**10 `import()` réels** (`net.js`, `unkernel/web` six fois, xterm et deux de ses modules).
| D20 | Zone d'arrivée d'une rentrée | `system/arrival-prefetch.ts` | désorbitation planifiée | I |
| D21 | Zones hors ligne | `pwa-zones.ts` | demande du joueur | hors parcours |
| D22 | Adresses | `game/geocode.ts` | saisie | I |

---

## 6. Transitions de jeu

### 6.1 Qui anticipe quoi : trois appelants seulement

Dans tout `src/`, **trois** endroits du jeu demandent une anticipation au renderer, tous dans `src/main.ts` (vérifié par `grep` de
`prewarmNear(`, `prewarmEarthFlight(`, `renderer.departure`) :

| Anticipation | Appelant | Ligne | Couvre |
|---|---|---|---|
| `prewarmNear` | `travelTo` (voyage de la caméra libre ou du spectateur, « aller à » un corps, outil TARS `goTo`) | 2598 | K9 du corps visé |
| `prewarmEarthFlight` | `titleHold`, titre ouvert depuis 8 s, hors e2e | 13204 | K19 et la cascade Terre-raster |
| `renderer.departure` | `titleDepart` (titre : Vol libre, À pied) et `travelTo` quand le but est à moins de 60 km de la Terre | 598–609, 12383, 2590 | D4, D5 du lieu de départ |
| `calibrator.start` (B4, AH8 ; ajout du 16 déc. 2026) | `titleHold`, titre ouvert depuis 8 s, hors e2e, une fois par session | à côté de `prewarmEarthFlight` | au premier lancement (aucune clé gardée), les clés atteignables les plus probables de l'appareil (B1, `load/reachable-keys.ts`, une par noyau, 8 au plus : le jeu du trou de ver, ses corps, la métrique, la Terre, la Lune, Mars, Vénus — K6, K7, K8, K9, K11) ; après un changement des shaders, les clés gardées du joueur |
| `renderer.menuAhead` (B3, AH9, D36 ; ajout du 16 déc. 2026) | la galerie des scènes ouverte (ses scènes affichées), le panneau Météo ouvert, l'écran Charger montré ; `menuAheadStop` à leur fermeture | `ui/scenes.ts` `ahead`, `ui/weatherpanel.ts` `ahead`, `ui/pause.ts` `pause:load` `enter` | les clés de leurs choix : les scènes (explorateur B1, `sceneKeys`), le bit de météo proche retourné, les clés gardées par les sauvegardes (`GameSave.kernelKey`) ; deux compilations à la fois, abandonnées à la fermeture |

(16 déc. 2026, B1 : `prewarmEarthFlight` compile le vol avec ses propres réglages — `settings.ts` `gameWorldSettings`, ceux du monde du
jeu comme `atlasReady` les pose — et non plus avec ceux du titre. Au premier lancement, ceux du titre sont les réglages par défaut : il
compilait alors une clé avec le jet et sans trou de ver, qui ne servait pas au vol. Le test `keys-explore` vérifie que la clé demandée
est celle du vol, sans son genre de corps.)

S'y ajoute, dans le renderer lui-même, `aheadKey` (K14, K15) et le préchargement de la zone d'arrivée d'une rentrée (D20).
**Tout autre placement du jeu n'anticipe rien.**

### 6.2 Les transitions

Classe déclarée par lecture, à froid puis à chaud. « ? » : à observer (VC6, VC7).

| Id | Transition | Fonction | Voile / anticipation | Travaux possibles | Froid | Chaud |
|---|---|---|---|---|---|---|
| T1 | Ouverture de la page → titre utilisable | — | — | bundle, DOM du titre | B | B |
| T2 | Titre → première image | `Renderer.create` | intro | P1, P2, D1–D3, clé du titre | V | V |
| T3 | Titre ouvert ≥ 8 s | `titleHold` main.ts:13189 | `prewarmEarthFlight` | K19 | I | I |
| T4 | Titre ou pause → lancement direct (avion, à pied, balade, orbite, atterrissage, scène, drone, aéroport) | `titleGame` main.ts:13257 → `GameEntry.play` | **voile** ; `departure` pour Vol libre et À pied seulement (title.ts:395) | clé de la scène, D4, D5 | **B** | **B** |
| T4b | Titre → activité qui ouvre un panneau (hub de vol, défis, école, missions, atlas, lieu, missions spatiales), puis lancement depuis ce panneau | title.ts:396 (`a.opens` : pas de voile) | **rien** | clé de la scène, D4–D6 | A ou V | V |
| T5 | Scène choisie en jeu (panneau Scènes, `#scene=`, TARS `start_scene`, éclipse « aller voir ») | `applyPreset` main.ts:2225 | **rien** (seulement `resetTemporal`) | K1–K9, K11, D4–D8 | **V** depuis B2 (étage 0 ; observé à vrai froid sur kerr-mini le 15 déc. 2026 : 0 s de A, avant 20,3 s) | I ou V |
| T6 | Placement par les outils (`placeAt`, `flyAt`, `lineUp`, `glideTo`, `orbit`, `land`, `walk`, `near`, `wormhole`, `hoverOver` — TARS, `__bh`, panneaux) | `src/game/tools.ts` (aucun appel au renderer) | **rien** (le mécanisme général : étage 0, vol tenu, vue cockpit — B2, C3, C5) | K9–K19, D4–D8 | **V** depuis C5 (observé à vrai froid sur kerr-mini le 15 déc. 2026 : stationnaire sur Edwards, 68 s dont 8 s d'étage 0 vol tenu, 0 s de A, 0 s aveugle) | V |
| T7 | Mission, leçon d'école, défi, figure, regard sur la guerre | `airMissions.fly`, `lessonPlace` main.ts:7509, challengepanel.ts:366, `watchMission` :3340 → `flyAt` | **rien** (le mécanisme général) | comme T6 | V (le chemin de T6, non parcouru lui-même) | V |
| T8 | Salon : entrée, réapparition | netmatch.ts:523/540 → `flyAt` ; `loadNet()` | **rien** (le mécanisme général ; en salon le joueur qui attend est tenu seul, Q19) | comme T6 + `net.js` | V (le chemin de T6, non parcouru lui-même) | V |
| T9 | Sauvegarde chargée, import, `#save=`, `#resume=1`, point de reprise | `tools.load` :995, `importSave` :1107, main.ts:13145 | **rien** (le mécanisme général) | tout réglage, donc K1–K22 | **V** depuis C5 (observé I à vrai froid sur kerr-mini : la clé de la Lune déjà compilée par le voyage — une sauvegarde vers une clé neuve reste à parcourir) | V |
| T10 | « Aller à » un corps en caméra libre ou spectateur | `goTo` main.ts:2628 → `travelTo` :2562 | `prewarmNear` ; `departure` sous 60 km de la Terre | K9, D7, D8, P6, P7 | A si le voyage est plus court que la compilation | I ou V |
| T11 | Voyage du vaisseau piloté | `shipVoyage` main.ts:2892 → `camera.startVoyage` | **rien** (le mécanisme général) | K9, K11, D7, D8 | **V** depuis C5 (observé à vrai froid sur kerr-mini : la Terre → la Lune, 60 s, dont 39 s d'étage 0 vol tenu, 0 s de A, 0 s aveugle) | I ou V |
| T12 | SIG « Aller à », lieu, vue nommée ; Atlas (caméra, trépied, orbite, se poser, marcher) | gis/service.ts:1982/2050/2117 → `cameraFramed` main.ts:8018 ; `atlasGo` :8807 | **rien** | K9, K17–K19, D4–D7 | **A** ou V | V |
| T13 | Traversée du trou de ver | pas de bascule : le côté est le signe de `ell` (`tunnelState`, wormhole.ts:43) | **rien** pour une traversée pilotée | K9, K11 (bit 512 lâché loin de la bouche) | **A** ou V | I ? |
| T14 | Passage raster ↔ tracé (≈ 100 km, marche, pôles, polarisation) | `writeParams` | T3 si le titre a duré 8 s | K17–K19 | A ou V | I |
| T15 | Réglage du trou noir changé en jeu | panneau, TARS | **rien** | K1–K7 | **A** | I |
| T16 | Changement de météo | panneau Météo, météo réelle | profil Terre-raster | K12 hors profil, tables de l'air | V | I |
| T17 | Changement d'appareil (F-35, A320, Lander, Endurance) ; prise d'un ailier | `switchVessel` controller/fleet.ts:158 ; `camera.onPossess` main.ts:7392 | **rien** | D13 | V (appareil invisible mais pilotable) | I |
| T18 | Passage au drone | `switchVessel` fleet.ts:171 | — | D5 | **B** tant que le relief de la Terre n'est pas connu (« The drone waits for the ground to load ») | I |
| T19 | Sortie à pied, EVA | `character.disembark`, `walkHere` | **rien** | D14, K17–K19 (le marcheur est tracé) | A ou V | I ? |
| T20 | Photo, vue fixe | `rasterHold` | — | K22 | V | V |
| T21 | Carte 3D ouverte | `MapGpu` | — | P9 | V (à-coup) | V |
| T22 | Télescope | `toggleTelescope` main.ts:2533 | — | P15, D17 | V (à-coup possible) | V |
| T23 | Vue thermique de l'EOTS | renderer.ts:13413 | — | P14 | I ? | I |
| T24 | Terminal Linux (écran du cockpit, page A320, Crew, bouton) | `obc.boot()` runtime.ts:480 | — | D18 | V (terminal en démarrage) | V |
| T25 | Premier geste du joueur | audio/engine.ts:313 | — | D19 | I | I |
| T26 | Rendu hors ligne, Studio | Session « render » | — | K22, P18 | **B** (vol tenu, manette ignorée — main.ts:4305, 5013, 5028) | **B** |
| T27 | Redimensionnement | — | — | cible refaite, P13 | V | V |
| T28 | Perte du device | `recoverGpu` main.ts:720 | — | tout | **B** | **B** |
| T29 | Banc | `location.reload()` main.ts:13373 | — | page entière | B | B |

**Les modes `ship` ↔ `foot` ↔ `free` ↔ `photo`** (`MODE_MACHINE`) ne lancent rien par eux-mêmes : leurs effets sont T14, T19 et T20.

### 6.3 Ce que les scènes changent dans la clé

`src/settings.ts:1220–2202` : 88 scènes écrites et 14 paysages (`LANDSCAPES`), soit 102, plus 3 construites en jeu
(`__atlas_edmunds`, « Multiple exposure », « Eclipse »). `applyPreset` repart des réglages par défaut : chaque scène fixe donc
les sept réglages K1–K7. Classement à la main d'après `grep`, **à ± 2 près** :

| Bits K1–K7 | Scènes |
|---|---|
| trou de ver + disque épais (96) | ≈ 83 : tout ce qui repose sur les vues Terre, monde, Gargantua, les paysages, `game:*`, les missions |
| disque épais (64) | 4 |
| disque épais + jet (68) | 1 |
| jet (4) | 7 |
| aucun (0) | 4 |
| bande + polarisation + jet + flot chaud (23) | 1 (EHT M87* 230 GHz) |
| point chaud (8) | 1 |
| flot chaud (16) | 1 |

Huit combinaisons de K1–K7, dont une porte ≈ 80 % des scènes. Les bits des corps (K8, K9, K11) par scène ne sont pas relevés.

### 6.4 Constats

1. **Le voile n'existe que pour un lancement direct depuis le titre** (T4). Un lancement par un panneau ouvert depuis le titre
   (T4b), une scène choisie en jeu (T5), une sauvegarde (T9) font la même chose sans voile ni anticipation.
2. **Une vingtaine de chemins de placement passent par `src/game/tools.ts`, qui n'appelle jamais le renderer** (T6, T7, T8).
   Une seule anticipation posée là couvrirait missions, école, défis, salons, TARS et `__bh`.
3. **Le voyage du vaisseau piloté (T11) n'anticipe pas**, alors que celui de la caméra libre (T10) le fait.
4. **La traversée du trou de ver (T13) n'a aucune anticipation de l'autre côté.** `prewarmNear` garde le bit 512 de la clé
   courante : il ne couvrirait pas non plus la clé « Terre seule » de l'arrivée (inféré, non observé).
5. **Aucune pause du jeu n'est posée pour un chargement** : les détenteurs de la session (`frozen`, `paused`, `gpu`, `render`,
   `replay`, game/session.ts:13) ne servent qu'aux menus, au GPU et au rendu. Attentes relevées : « Launching… » du titre
   (`splash.launching`), le mode aéroport qui attend le pilotage jusqu'à 30 s (main.ts:13337), le drone du titre réessayé
   jusqu'à 60 s (:13400), un aéroport du monde qui attend sa fiche (:13296).
6. **Un appareil dont le maillage n'est pas arrivé est invisible mais pilotable** (`ship.ts:3518`) ; ses contacts utilisent une
   boîte, l'amarrage est refusé. Le Ranger se charge au premier usage d'un vaisseau (`renderer.ts:6463`) ; les autres seulement
   une fois le Ranger prêt (`ship.ts:1568`).

### 6.5 Ce qu'on montre pendant une attente longue (RM11, décision D17 de Sam, 16 décembre 2026)

Le mécanisme de C (étage 0, vue cockpit et volets, fondu, vol tenu) se déclenche sur ce que le renderer n'a pas pu dessiner, d'où
qu'on vienne. RM11 y ajoute, **pour une attente longue seulement**, un rail dans le moteur : la caméra tourne lentement sur ce qui est
déjà chargé (le cockpit, le ciel, le filaire de l'étage 0), le son et TARS continuent, aucune vidéo pré-rendue
(`src/load/wait-rail.ts`, machine `cam-wait-rail` du graphe de la simulation, `__bh.loads.waitRail()`).

- **Longue** : le monde absent depuis 2 s, ou depuis 0,6 s quand l'attente prévue (`waitTracker.etaS`) dépasse 4 s. Un à-coup
  plus court reste sans rail.
- **Le geste** : un regard de ±24° en lacet et jusqu'à 8° vers le bas, entré en 2 s ; sa période suit l'attente prévue
  (8 à 40 s, 14 s si elle est inconnue) ; à la fin, retour en douceur (0,7 s) au regard d'avant, puis rien.
- **Le joueur garde la main** : un geste de la souris (glisser, molette, `camera.activity`) cède le rail, et la vue reste où il l'a
  mise. Les touches et la manette de vue sont lues par `camera.update`, tenu pendant l'attente (C5) : elles ne bougent pas la vue
  et ne cèdent pas le rail ; le rail ne les combat donc pas (limite connue, à reprendre si Sam veut regarder au clavier pendant
  une attente).

| Classe d'attente (transitions de §6.2) | Ce qui est montré | Canal du rail |
|---|---|---|
| Un appareil piloté ou un vaisseau : T5–T9, T11, T13, T17 | le cockpit forcé (C3), les volets fermés dans un vaisseau, le regard qui tourne dans le cockpit | `cockpit` (`shipLookYaw`/`shipLookPitch`, comme le regard libre du joueur) |
| La caméra libre ou spectateur : T10, T12, T15 | le ciel et le filaire de l'étage 0, la vue qui tourne autour de sa direction | `free` (la vue dessinée, `camera.viewSettings()`) |
| À pied, EVA : T19 | l'étage 0 seul, sans rail (canal `none`) | — |

Prouvé dans l'e2e `wait-rail` (contrat, 16 déc. 2026) : chiffres dans le [plan](../PLAN-REGLAGES-MACHINES.md) (ligne RM11).

---

## 7. Premier parcours à prouver : en vaisseau, du titre à Gargantua

Choisi par Sam le 15 décembre. Arêtes attendues, dans l'ordre : T1 → T2 → T3 → T4 (scène en vaisseau) → K11 en s'éloignant →
T11 vers le trou de ver (K9, sans anticipation) → T13 (K9, K11) → approche de Gargantua (K3–K5, K7 selon la scène) → planète de
Miller (K9, D7 ?). Chaque arête à froid et à chaud, sur le M1 Max et kerr-mini. Ensuite, dans l'ordre choisi par Sam : la caméra
libre (T10, T12, T6), les parcours sur la Terre (T4, T4b, T7, T14, T17–T19), le système solaire (T10, T11 vers la Lune, Mars et
les géantes).

---

## 8. Ce que la carte ne sait pas encore (après VC1, 15 décembre 2026)

Lu pendant VC1 et donc sorti de cette liste : les transitions de jeu (§6), les appareils, les scènes, les premiers usages, les
`import()` (presque tous ne sont que des types ; seuls `unkernel/web` du Linux embarqué et `net.js` du réseau se chargent à la
demande ; le build n'a pas de découpage, `scripts/build-pages.ts:11`).

Reste, et ne se saura que par l'observation (VC5–VC7) ou une lecture ciblée :

1. **Toutes les classes** : déclarées, aucune observée. Les « ? » des tables sont les plus incertaines.
2. Les durées : aucune mesure de cette session ; plusieurs chiffres publiés sont périmés (27–28/10).
3. Les à-coups des pipelines synchrones (P1, P7–P9, P12, P13, P15) : jamais mesurés.
4. Ce que voit le joueur pendant T13 quand la clé de l'autre côté n'est pas prête ; si `prewarmNear` vaut pour un but de l'autre
   univers.
5. Les bits des corps (K8, K9, K11) de chaque scène (§6.3 ne classe que K1–K7, à ± 2 près).
6. Si le serveur de développement découpe les `import()` autrement que le build ; si xterm (trois `import()` de
   `ui/obc-console.ts`) est un fichier à part.
7. Les déclencheurs un par un de D9–D11 (météo, espace, trafic) : supposés liés au lieu et à la date, non relus.
8. Les points marqués « inféré » : le point de reprise (T9), le personnage non dessiné avant son maillage (D14), l'à-coup du
   télescope (P15), l'appareil hors de la clé des noyaux.

---

## Annexe B — inventaire généré

<!-- load-inventory:begin (bun scripts/load-inventory.ts --write) -->

_Généré le 2026-12-15T16:52:27Z sur `7528f0dee` (arbre de travail) par `bun scripts/load-inventory.ts --write`. Ne pas éditer à la main._

**408 sites** dans 110 fichiers : 158 créations de pipeline (72 synchrones, dont 35 hors d'un constructeur ; 86 asynchrones), 58 modules de shader, 23 écritures de la clé des noyaux, 5 anticipations, 29 étapes de chargement, 1 voile(s), 16 workers, 108 téléchargements, 10 `import()` réels.

#### B.1 Clé des noyaux (23)

| site | dans | quoi |
|---|---|---|
| `src/renderer.ts:3880` | `Renderer.writeParams` | featureKey = this.featuresOf(s) \| ((this.costViewMode & 15) << 16) \| … |
| `src/renderer.ts:4077` | `Renderer.writeParams` | featureKey \|= 512 |
| `src/renderer.ts:4139` | `Renderer.writeParams` | featureKey \|= 128 |
| `src/renderer.ts:4144` | `Renderer.writeParams` | featureKey \|= (nb ? nearKindOf(nb) : 4) << NEAR_KIND_SHIFT |
| `src/renderer.ts:4583` | `Renderer.writeParams` | featureKey \|= 256 |
| `src/renderer.ts:4621` | `Renderer.writeParams` | featureKey \|= 2048 |
| `src/renderer.ts:5006` | `Renderer.writeParams` | featureKey \|= 16384 |
| `src/renderer.ts:5094` | `Renderer.writeParams` | featureKey \|= FEATURE_TERRAIN_CACHE |
| `src/renderer.ts:5095` | `Renderer.writeParams` | featureKey \|= FEATURE_TERRAIN_RASTER |
| `src/renderer.ts:5097` | `Renderer.writeParams` | featureKey \|= FEATURE_RASTER_PRIMARY |
| `src/renderer.ts:5111` | `Renderer.writeParams` | featureKey \|= 1024 |
| `src/renderer.ts:5126` | `Renderer.writeParams` | featureKey \|= 4096 |
| `src/renderer.ts:5133` | `Renderer.writeParams` | featureKey \|= 8192 |
| `src/renderer.ts:5991` | `Renderer.weatherParams` | featureKey \|= 1024 |
| `src/renderer.ts:6796` | `Renderer.featuresOf` | featuresOf: BANDS[s.band] ? 1 |
| `src/renderer.ts:6797` | `Renderer.featuresOf` | featuresOf: s.polarization && !s.wormhole ? 2 |
| `src/renderer.ts:6798` | `Renderer.featuresOf` | featuresOf: s.jet ? 4 |
| `src/renderer.ts:6799` | `Renderer.featuresOf` | featuresOf: s.hotSpot ? 8 |
| `src/renderer.ts:6800` | `Renderer.featuresOf` | featuresOf: s.hotFlow ? 16 |
| `src/renderer.ts:6801` | `Renderer.featuresOf` | featuresOf: s.wormhole ? 32 |
| `src/renderer.ts:6802` | `Renderer.featuresOf` | featuresOf: s.diskThickness > 0 ? 64 |
| `src/renderer.ts:8678` | `Renderer.costView` | costViewMode = v |
| `src/renderer.ts:8732` | `Renderer.tune` | tuneKey = k |

#### B.2 Anticipations (5)

| site | dans | quoi |
|---|---|---|
| `src/main.ts:2601` | `travelTo` | prewarmNear() |
| `src/main.ts:12400` | `loop` | renderer.departure = … |
| `src/main.ts:13221` | `main` | prewarmEarthFlight() |
| `src/main.ts:13226` | `main` | prewarmStop() |
| `src/renderer.ts:5122` | `Renderer.writeParams` | this.aheadKey = … |

#### B.3 Voile d'entrée (1)

| site | dans | quoi |
|---|---|---|
| `src/main.ts:617` | `entry` | gameEntry.play() |

#### B.4 Étapes de chargement annoncées (29)

| site | dans | quoi |
|---|---|---|
| `src/main.ts:655` | `ephemerisFetch` | fetch ephemeris |
| `src/main.ts:662` | `main` | stage ephemeris |
| `src/main.ts:663` | `main` | track ephemeris |
| `src/main.ts:664` | `main` | stage sky |
| `src/main.ts:665` | `main` | stage stars |
| `src/main.ts:669` | `main` | fetch (id) |
| `src/main.ts:11148` | `compile` | stage scene-tracer |
| `src/renderer.ts:657` | `skyAsset` | fetch (id) |
| `src/renderer.ts:657` | `skyAsset` | fetch (id) |
| `src/renderer.ts:2192` | `Renderer.loadSky` | track sky |
| `src/renderer.ts:2199` | `Renderer.loadSky` | track stars |
| `src/renderer.ts:2265` | `Renderer.requestPlanetMaps` | stage maps |
| `src/renderer.ts:2266` | `Renderer.requestPlanetMaps` | track maps |
| `src/renderer.ts:2270` | `Renderer.requestPlanetMaps` | fetch maps |
| `src/renderer.ts:2288` | `Renderer.requestEarthMaps` | stage earth |
| `src/renderer.ts:2291` | `Renderer.requestEarthMaps` | fetch earth |
| `src/renderer.ts:2312` | `Renderer.requestEarthMaps` | track earth |
| `src/renderer.ts:2689` | `Renderer.createGraphics` | stage gpu |
| `src/renderer.ts:2690` | `Renderer.createGraphics` | stage shaders |
| `src/renderer.ts:2865` | `Renderer.createGraphics` | stage pipelines |
| `src/renderer.ts:6602` | `Renderer.dispatchEnv` | track ranger |
| `src/renderer.ts:6606` | `Renderer.dispatchEnv` | fetch ranger |
| `src/renderer.ts:9732` | `Renderer.encodePost` | track endurance |
| `src/renderer.ts:9736` | `Renderer.encodePost` | fetch endurance |
| `src/renderer.ts:10527` | `Renderer.encodeStationOrPoint` | track iss |
| `src/renderer.ts:10531` | `Renderer.encodeStationOrPoint` | fetch iss |
| `src/renderer.ts:10733` | `Renderer.encodeJwst` | track jwst |
| `src/renderer.ts:10737` | `Renderer.encodeJwst` | fetch jwst |
| `src/renderer.ts:14966` | `Renderer.noteSceneTracer` | stage scene-tracer |

#### B.5 Pipelines synchrones hors d'un constructeur (35)

*État au 16 déc. 2026 : **0 au cliquet `LOAD-4`** (5ᵉ lot, le dernier : la carte du ciel, la cuisson du bruit 3D, les nuages de jour, le
packer de la Terre, les cartes HD, les mips de l'imagerie, la cuisson des horizons — tous asynchrones, attendus par leur chargement ou
leur passe laissée de côté jusqu'à leur pipeline). Historique :* (`src/load/graph/current.ts`) — B5 a rendu asynchrones la tuile des géantes, la carte 3D
(1er lot, 15 déc.), puis le drapé et les lignes SIG, les calques du télescope, les feux du trafic (2ᵉ lot, 16 déc.), puis les variantes
de la verrière du vaisseau, demandées d'avance (3ᵉ lot, 16 déc. : `ShipRenderer.glassOf`) ; le même lot a retiré cinq faux positifs —
le personnage (`grassPipe`, `compute`), la mer (`SeaFft.pipe`), le vaisseau (`cp`, `plume`) compilent dans leur constructeur, par une
aide que l'inventaire suit désormais. Le 4ᵉ lot (16 déc.) : les mips des écrans (`MipGen` — la texture leur est due, refaite entière
dès son pipeline prêt), l'encodeur BC7/BC5 des cartes HD (`blockPipeline`, attendu) et l'étude BC7, l'eau en tuiles et le
rééchantillonnage de l'historique (`Renderer.askSmallPipes`, demandés à la création). Restent la carte (`chartoverlay` ×2), le bruit 3D
(appelé du constructeur du renderer : faux positif que l'inventaire ne suit pas d'un fichier à l'autre), les nuages de jour, la Terre
(`Packer`, `flushMips`, `hd-maps`, `horizon-maps`). La liste ci-dessous est l'inventaire d'origine.*

| site | dans | quoi |
|---|---|---|
| `src/character-renderer.ts:349` | `CharacterRenderer.grassPipe` | createRenderPipeline |
| `src/character-renderer.ts:420` | `CharacterRenderer.compute` | createComputePipeline |
| `src/chartoverlay.ts:122` | `ChartOverlay.encodeVolume` | createRenderPipeline |
| `src/chartoverlay.ts:146` | `ChartOverlay.encodeVolume` | createRenderPipeline |
| `src/chartoverlay.ts:187` | `ChartOverlay.composite` | createRenderPipeline |
| `src/gis/drape-pass.ts:99` | `GisDrapePass.pipe` | gis drape |
| `src/gis/lines-pass.ts:73` | `GisLinesPass.pipe` | createRenderPipeline |
| `src/mipgen.ts:31` | `MipGen.pipe` | createRenderPipeline |
| `src/noise3d.ts:342` | `bakeNoise3d` | createRenderPipeline |
| `src/noise3d.ts:367` | `bakeNoise3d` | weather formations |
| `src/noise3d.ts:376` | `bakeNoise3d` | giant cloud formations |
| `src/renderer.ts:8320` | `Renderer.encodeWaterTiles` | earth water: tiles |
| `src/renderer.ts:9392` | `Renderer.carryHistory` | createComputePipeline |
| `src/sea/fft-gpu.ts:131` | `SeaFft.pipe` | createComputePipeline |
| `src/ship.ts:1039` | `ShipRenderer.cp` | createComputePipeline |
| `src/ship.ts:1059` | `ShipRenderer.glassPipe` | createRenderPipeline |
| `src/ship.ts:1134` | `ShipRenderer.plume` | createRenderPipeline |
| `src/system/bc-encode.ts:186` | `pipeline` | createComputePipeline |
| `src/system/day-clouds.ts:164` | `pipe` | createRenderPipeline |
| `src/system/earth-maps.ts:300` | `Packer.pipe` | createRenderPipeline |
| `src/system/earth-tiles.ts:1526` | `EarthTiles.bc7Study` | createComputePipeline |
| `src/system/earth-tiles.ts:1527` | `EarthTiles.bc7Study` | createComputePipeline |
| `src/system/earth-tiles.ts:3778` | `EarthTiles.flushMips` | imagery mips |
| `src/system/giant-tile.ts:244` | `bakeGiantTile` | createComputePipeline |
| `src/system/hd-maps.ts:300` | `pipe` | createRenderPipeline |
| `src/system/horizon-maps.ts:628` | `HorizonMaps.pipelines` | horizon bake |
| `src/system/horizon-maps.ts:629` | `HorizonMaps.pipelines` | horizon mips |
| `src/telescope/deep-sky-pass.ts:478` | `DeepSkyPass.ensurePipeline` | createRenderPipeline |
| `src/traffic/light-renderer.ts:29` | `TrafficLightRenderer.encode` | traffic lamps |
| `src/ui/map3d/gpu.ts:166` | `MapGpu.build` | map: bodies |
| `src/ui/map3d/gpu.ts:174` | `MapGpu.build` | map: the bodies |
| `src/ui/map3d/gpu.ts:182` | `MapGpu.build` | map: stars |
| `src/ui/map3d/gpu.ts:190` | `MapGpu.build` | map: lines |
| `src/ui/map3d/gpu.ts:198` | `MapGpu.build` | map: planisphere |
| `src/ui/map3d/gpu.ts:206` | `MapGpu.build` | map: marks |

#### B.6 Workers (16)

| site | dans | quoi |
|---|---|---|
| `src/gis/model-work.ts:117` | `ask` | new URL(url, location.href) |
| `src/intro/intro.ts:140` | `Intro.startPainter` | new URL("intro-worker.js", location.href) |
| `src/renderer.ts:5711` | `Renderer.updateLift` | new URL("mirage-worker.js", location.href) |
| `src/renderer.ts:5741` | `Renderer.updatePlanetRefraction` | new URL("mirage-worker.js", location.href) |
| `src/renderer.ts:5801` | `Renderer.updateMirage` | new URL("mirage-worker.js", location.href) |
| `src/renderer.ts:7769` | `Renderer.specialiseCode` | new URL("wgsl-specialise-worker.js", location.href) |
| `src/system/cell-workers.ts:182` | `CellWorkers.spawn` | new URL(this.url, location.href) |
| `src/system/cog.ts:624` | `getCogWorker` | new URL("lux-cog-worker.js", location.href) |
| `src/system/cpu-client.ts:17` | `the` | new URL("cpu-worker.js", location.href) |
| `src/system/earth-surface.ts:85` | `cover` | new URL("earth-surface-worker.js", location.href) |
| `src/system/earth-tiles.ts:547` | `decodeWorker` | new URL("tile-decode-worker.js", location.href) |
| `src/system/ktx2.ts:25` | `getWorker` | new URL("ktx-worker.js", location.href) |
| `src/system/plan-client.ts:73` | `getWorker` | new URL("plan-worker.js", location.href) |
| `src/system/scenery.ts:205` | `EarthScenery.constructor` | new URL("scenery-worker.js", location.href) |
| `src/system/terrain-raster.ts:1089` | `TerrainRaster.prepare` | new URL("terrain-mesh-worker.js", location.href) |
| `src/vegetation/tree-asset-load.ts:52` | `inWorker` | new URL("tree-asset-worker.js", location.href) |

#### B.7 `import()` réels (10)

| site | dans | quoi |
|---|---|---|
| `src/net/load.ts:16` | `loadNet` | url |
| `src/obc/runtime.ts:513` | `ObcRuntime.doBoot` | "unkernel/web" |
| `src/obc/runtime.ts:744` | `ObcRuntime.resetDataDisk` | "unkernel/web" |
| `src/obc/runtime.ts:1157` | `ObcRuntime.diskInfo` | "unkernel/web" |
| `src/obc/runtime.ts:1212` | `ObcRuntime.exportVmSnapshot` | "unkernel/web" |
| `src/obc/runtime.ts:1229` | `ObcRuntime.importVmSnapshot` | "unkernel/web" |
| `src/obc/runtime.ts:1346` | `ObcRuntime.getProfile` | "unkernel/web" |
| `src/ui/obc-console.ts:970` | `ObcConsoleOverlay.loadXtermModules` | "@xterm/xterm" |
| `src/ui/obc-console.ts:971` | `ObcConsoleOverlay.loadXtermModules` | "@xterm/addon-fit" |
| `src/ui/obc-console.ts:972` | `ObcConsoleOverlay.loadXtermModules` | "@xterm/addon-image" |

#### B.8 Par fichier

| fichier | pipeline | module | key | prewarm | stage | veil | worker | fetch | import |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `src/a320/du/dcdu.ts` |  |  |  |  |  |  |  | 1 |  |
| `src/a320/du/display.ts` |  |  |  |  |  |  |  | 1 |  |
| `src/a320/du/ecam-common.ts` |  |  |  |  |  |  |  | 1 |  |
| `src/ai/deepgram.ts` |  |  |  |  |  |  |  | 1 |  |
| `src/ai/openrouter.ts` |  |  |  |  |  |  |  | 1 |  |
| `src/audio/samples.ts` |  |  |  |  |  |  |  | 1 |  |
| `src/automation.ts` |  |  |  |  |  |  |  | 3 |  |
| `src/camp.ts` | 3 | 1 |  |  |  |  |  |  |  |
| `src/character-model.ts` |  |  |  |  |  |  |  | 1 |  |
| `src/character-renderer.ts` | 9 | 1 |  |  |  |  |  |  |  |
| `src/chartoverlay.ts` | 4 | 1 |  |  |  |  |  |  |  |
| `src/controller/carriers.ts` |  |  |  |  |  |  |  | 1 |  |
| `src/crew/draw/earth.ts` | 1 | 1 |  |  |  |  |  | 1 |  |
| `src/crew/sys3d/gpu.ts` | 2 | 1 |  |  |  |  |  |  |  |
| `src/edmunds-clouds.ts` | 2 | 1 |  |  |  |  |  |  |  |
| `src/edmunds-forest.ts` | 5 | 1 |  |  |  |  |  |  |  |
| `src/edmunds-props.ts` | 2 | 1 |  |  |  |  |  |  |  |
| `src/endurance.ts` | 2 | 1 |  |  |  |  |  |  |  |
| `src/frame-probes.ts` | 1 | 1 |  |  |  |  |  |  |  |
| `src/game/airportfetch.ts` |  |  |  |  |  |  |  | 3 |  |
| `src/game/geocode.ts` |  |  |  |  |  |  |  | 2 |  |
| `src/game/seasim.ts` |  |  |  |  |  |  |  | 1 |  |
| `src/gis/drape-pass.ts` | 1 | 1 |  |  |  |  |  |  |  |
| `src/gis/images.ts` |  |  |  |  |  |  |  | 1 |  |
| `src/gis/lines-pass.ts` | 1 | 1 |  |  |  |  |  |  |  |
| `src/gis/model-work.ts` |  |  |  |  |  |  | 1 |  |  |
| `src/gis/net.ts` |  |  |  |  |  |  |  | 1 |  |
| `src/gis/samples.ts` |  |  |  |  |  |  |  | 1 |  |
| `src/gis/service.ts` |  |  |  |  |  |  |  | 2 |  |
| `src/intro/intro.ts` |  |  |  |  |  |  | 1 |  |  |
| `src/jwst.ts` | 3 | 1 |  |  |  |  |  |  |  |
| `src/loading.ts` |  |  |  |  |  |  |  | 1 |  |
| `src/main.ts` |  |  |  | 4 | 7 | 1 |  | 2 |  |
| `src/metar.ts` |  |  |  |  |  |  |  | 1 |  |
| `src/mipgen.ts` | 2 | 1 |  |  |  |  |  |  |  |
| `src/net/load.ts` |  |  |  |  |  |  |  |  | 1 |
| `src/noise3d.ts` | 3 | 3 |  |  |  |  |  | 1 |  |
| `src/obc/host-commands.ts` |  |  |  |  |  |  |  | 1 |  |
| `src/obc/runtime.ts` |  |  |  |  |  |  |  | 2 | 6 |
| `src/obc/scripts-catalog.ts` |  |  |  |  |  |  |  | 1 |  |
| `src/openmeteo.ts` |  |  |  |  |  |  |  | 1 |  |
| `src/pwa.ts` |  |  |  |  |  |  |  | 1 |  |
| `src/renderer.ts` | 13 | 8 | 23 | 1 | 22 |  | 4 | 5 |  |
| `src/sea/fft-gpu.ts` | 1 | 1 |  |  |  |  |  |  |  |
| `src/sea/marine.ts` |  |  |  |  |  |  |  | 1 |  |
| `src/ship.ts` | 25 | 1 |  |  |  |  |  |  |  |
| `src/sky.ts` | 2 | 1 |  |  |  |  |  |  |  |
| `src/station.ts` | 3 | 1 |  |  |  |  |  |  |  |
| `src/studio/accumulate.ts` | 2 | 1 |  |  |  |  |  |  |  |
| `src/system/aerosols.ts` |  |  |  |  |  |  |  | 1 |  |
| `src/system/arrival-prefetch.ts` |  |  |  |  |  |  |  | 1 |  |
| `src/system/bc-encode.ts` | 1 | 1 |  |  |  |  |  |  |  |
| `src/system/bdtopo.ts` |  |  |  |  |  |  |  | 1 |  |
| `src/system/body-raster.ts` | 4 | 1 |  |  |  |  |  |  |  |
| `src/system/cell-overture.ts` |  |  |  |  |  |  |  | 2 |  |
| `src/system/cell-worker.ts` |  |  |  |  |  |  |  | 5 |  |
| `src/system/cell-workers.ts` |  |  |  |  |  |  | 1 |  |  |
| `src/system/cog.ts` |  |  |  |  |  |  | 1 | 1 |  |
| `src/system/cpu-client.ts` |  |  |  |  |  |  | 1 |  |  |
| `src/system/day-clouds.ts` | 1 | 1 |  |  |  |  |  |  |  |
| `src/system/de440.ts` |  |  |  |  |  |  |  | 1 |  |
| `src/system/earth-horizons.ts` | 1 | 1 |  |  |  |  |  |  |  |
| `src/system/earth-maps.ts` | 1 | 1 |  |  |  |  |  | 2 |  |
| `src/system/earth-shore.ts` | 2 | 2 |  |  |  |  |  |  |  |
| `src/system/earth-surface-worker.ts` |  |  |  |  |  |  |  | 1 |  |
| `src/system/earth-surface.ts` |  |  |  |  |  |  | 1 |  |  |
| `src/system/earth-tiles.ts` | 3 | 3 |  |  |  |  | 1 | 9 |  |
| `src/system/fetch-stalled.ts` |  |  |  |  |  |  |  | 1 |  |
| `src/system/giant-tile.ts` | 1 | 1 |  |  |  |  |  |  |  |
| `src/system/gtao.ts` | 1 | 1 |  |  |  |  |  |  |  |
| `src/system/hd-maps.ts` | 1 | 1 |  |  |  |  |  | 1 |  |
| `src/system/heights-file.ts` |  |  |  |  |  |  |  | 1 |  |
| `src/system/horizon-maps.ts` | 2 | 1 |  |  |  |  |  |  |  |
| `src/system/iss.ts` |  |  |  |  |  |  |  | 1 |  |
| `src/system/ktx2.ts` |  |  |  |  |  |  | 1 |  |  |
| `src/system/lux-manifest.ts` |  |  |  |  |  |  |  | 3 |  |
| `src/system/moon-tiles.ts` |  |  |  |  |  |  |  | 3 |  |
| `src/system/national.ts` |  |  |  |  |  |  |  | 1 |  |
| `src/system/plan-client.ts` |  |  |  |  |  |  | 1 |  |  |
| `src/system/planet-maps.ts` |  |  |  |  |  |  |  | 1 |  |
| `src/system/pmtiles.ts` |  |  |  |  |  |  |  | 1 |  |
| `src/system/ring-profile.ts` |  |  |  |  |  |  |  | 1 |  |
| `src/system/scenery-raster.ts` | 26 | 1 |  |  |  |  |  |  |  |
| `src/system/scenery-worker.ts` |  |  |  |  |  |  |  | 6 |  |
| `src/system/scenery.ts` |  |  |  |  |  |  | 1 | 1 |  |
| `src/system/solar-wind.ts` |  |  |  |  |  |  |  | 1 |  |
| `src/system/space-weather.ts` |  |  |  |  |  |  |  | 1 |  |
| `src/system/terrain-cache.ts` | 2 | 2 |  |  |  |  |  |  |  |
| `src/system/terrain-raster.ts` | 6 | 1 |  |  |  |  | 1 |  |  |
| `src/system/thermal-view.ts` | 4 | 4 |  |  |  |  |  |  |  |
| `src/system/warp-grid.ts` | 1 | 1 |  |  |  |  |  |  |  |
| `src/system/water-kd.ts` |  |  |  |  |  |  |  | 1 |  |
| `src/system/weather-grid.ts` |  |  |  |  |  |  |  | 1 |  |
| `src/telescope/astro-services.ts` |  |  |  |  |  |  |  | 3 |  |
| `src/telescope/controller.ts` |  |  |  |  |  |  |  | 2 |  |
| `src/telescope/deep-sky-loader.ts` |  |  |  |  |  |  |  | 2 |  |
| `src/telescope/deep-sky-pass.ts` | 1 | 1 |  |  |  |  |  |  |  |
| `src/traffic/feed.ts` |  |  |  |  |  |  |  | 1 |  |
| `src/traffic/light-renderer.ts` | 1 | 1 |  |  |  |  |  |  |  |
| `src/ui/map3d/gpu.ts` | 6 | 1 |  |  |  |  |  | 1 |  |
| `src/ui/obc-console.ts` |  |  |  |  |  |  |  |  | 3 |
| `src/ui/title/plane.ts` |  |  |  |  |  |  |  | 1 |  |
| `src/vegetation/tree-asset-load.ts` |  |  |  |  |  |  | 1 | 1 |  |
| `src/vegetation/tree-asset-worker.ts` |  |  |  |  |  |  |  | 1 |  |
| `src/vegetation/tree-impostors.ts` | 3 | 2 |  |  |  |  |  |  |  |
| `src/vegetation/tree-near.ts` | 3 |  |  |  |  |  |  |  |  |
| `src/world/approaches.ts` |  |  |  |  |  |  |  | 2 |  |
| `src/world/navdb.ts` |  |  |  |  |  |  |  | 1 |  |
| `src/world/runways.ts` |  |  |  |  |  |  |  | 3 |  |
| `src/world/terminals.ts` |  |  |  |  |  |  |  | 1 |  |

<!-- load-inventory:end -->
