# Carte des chargements, compilations et changements de shader

*Premier jet du 15 décembre 2026 (01:18 UTC), `main` à `1b713b229` ; **complétée par VC1 le même jour** (transitions de jeu,
appareils, scènes, premiers usages). Lecture statique du code et de [GRAPHICS-PIPELINE.md](../GRAPHICS-PIPELINE.md) §5 et §7.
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

Chaque arête se classe **deux fois, à froid et à chaud**, sur le M1 Max et kerr-mini (kerr-pc et l'iPad plus tard). « À froid » :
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
| `loading` (`LoadTracker`) | `src/loading.ts` | étapes en cours : `gpu`, `shaders`, `pipelines`, `ephemeris`, `sky`, `stars`, `maps`, `earth`, `scene-tracer` |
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
| K1 | Bande d'observation (`band`) | 1 | 6657 | réglage | non |
| K2 | Polarisation (hors trou de ver) | 2 | 6658 | réglage | non |
| K3 | Jet | 4 | 6659 | réglage, scène | non |
| K4 | Point chaud | 8 | 6660 | réglage, scène | non |
| K5 | Flot chaud | 16 | 6661 | réglage, scène | non |
| K6 | Trou de ver | 32 | 6662 | réglage, scène | non |
| K7 | Disque épais | 64 | 6663 | réglage, scène | non |
| K8 | Des corps dans la scène | 128 | 4058 | scène, côté du trou de ver | non |
| K9 | Genre du corps proche (`NEAR_KIND`) | 3 bits | 4063 | voyage, téléportation, approche | **oui** au départ d'un voyage (`prewarmNear`, `renderer.ts:7587`) ; non pour une téléportation |
| K10 | Pistes proches, sol non raster | 256 | 4495 | approche d'un aérodrome en vue tracée | non |
| K11 | Métrique de Kerr nécessaire | 512 | 3996 | éloignement de la Terre, côté Gargantua | non |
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

Comptage `grep` du 15 décembre : ≈ 70 sites de création **synchrone** dans 26 fichiers, ≈ 85 **asynchrones** dans 19 fichiers.
L'inventaire exact est celui de `bun scripts/pipeline-inventory.ts` (annexe A de GRAPHICS-PIPELINE).

| Id | Quand | Quoi | Sync ? | Classe déclarée | Mesuré ? |
|---|---|---|---|---|---|
| P1 | Démarrage, constructeur de `Renderer` | ≈ 56 pipelines : vaisseau 23, personnage 17, FFT de la mer 5, station 3, Endurance 2, ciel 2, cartes 2, bruit 1, atlas météo 1 | sync | B (avant la 1re image) | **jamais** (tâche longue 200–380 ms juste après) |
| P2 | Démarrage | post ×18, display ×2, attendus | async | B (avant la 1re image) | non |
| P3 | Démarrage | masque du cockpit ×2, grille du warp, GTAO, non attendus | async | I | non |
| P4 | Première tuile de la Terre | cache de terrain, raster du terrain, horizons, rivage | async | I ou V | non |
| P5 | Arrivée du décor | raster du décor (26 sites), arbres proches et imposteurs | async | V (fondu) | non |
| P6 | Approche d'un autre corps | raster des corps ×4 (async), horizons des corps ×2 (sync) | mixte | V | non |
| P7 | Près d'une géante | tuile des géantes ×7, **recréés à chaque appel** | sync | V (à-coup) | non |
| P8 | Chargement d'une carte | packers Terre, HD, nuages du jour : **nouveau module à chaque chargement** | sync | V (à-coup) | non |
| P9 | Ouverture de la carte 3D | `MapGpu` ×6 par instance | sync | V (à-coup) | non |
| P10 | JWST à moins de 100 000 km | ×3 | async | I | non |
| P11 | Premier objet SIG à matériau MASK ou BLEND | découpe ×3 | async | I | non |
| P12 | Première couche SIG montrée | drapé ×1 par format, atlas de 36 Mio | sync | V (à-coup) | non |
| P13 | Premier redimensionnement | `carryHistory` | sync | V (à-coup) | non |
| P14 | Première vue thermique de l'EOTS (`renderer.ts:13413`) | ×4 | async | I (supposé) | non |
| P15 | Télescope : un pipeline par mode de fondu, à son premier usage (`deep-sky-pass.ts:433`, `:478`) ; la passe elle-même est créée au démarrage (`renderer.ts:2109`) | ×1 par mode | sync | V (à-coup possible) | non |
| P16 | Edmunds (forêt ×5, nuages ×2, objets ×1) : **créés au démarrage** dans le constructeur (`renderer.ts:1957–1959`), pas à l'arrivée sur la planète | — | async | I | non |
| P17 | Console Crew : page séparée (`crew/index.html`, son propre build), hors de la page du jeu | — | sync | hors parcours du jeu | non |
| P18 | Studio : accumulation au premier rendu (`renderer.ts:15148`, `accumulate.ts:82`) ; sonde de netteté | outils | sync | B (le Studio tient le vol, T26) | non |
| P19 | Feux du trafic, au premier avion éclairé (`renderer.ts:9596`) | ×1 | sync | V (à-coup possible) | non |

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
| D17 | Télescope (images HiPS, services) | `telescope/deep-sky-loader.ts:287` | `toggleTelescope` | V (images qui arrivent), jeu non tenu |
| D18 | Linux embarqué (`unkernel/web`, `unkernel.wasm`, `alpine.erofs`, `obc-rs`) | `obc/runtime.ts:480`, `:513–571` | premier `boot()` : écran du cockpit, page A320, Crew, bouton de la console | V (terminal en démarrage), jeu non tenu |
| D19 | Sons et voix | `audio/engine.ts:313` (premier geste), `:919` (worklet), `audio/samples.ts:128` (par son) ; voix de TARS par ligne (`main.ts:1981`) | premier geste, puis à la demande | I |
| D23 | Réseau des salons | `net/load.ts:13` (`net.js`, fichier à part) | ouverture du panneau réseau, `#join=` | I |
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
| T5 | Scène choisie en jeu (panneau Scènes, `#scene=`, TARS `start_scene`, éclipse « aller voir ») | `applyPreset` main.ts:2225 | **rien** (seulement `resetTemporal`) | K1–K9, K11, D4–D8 | **A** | I ou V |
| T6 | Placement par les outils (`placeAt`, `flyAt`, `lineUp`, `glideTo`, `orbit`, `land`, `walk`, `near`, `wormhole`, `hoverOver` — TARS, `__bh`, panneaux) | `src/game/tools.ts` (aucun appel au renderer) | **rien** | K9–K19, D4–D8 | **A** ou V | V |
| T7 | Mission, leçon d'école, défi, figure, regard sur la guerre | `airMissions.fly`, `lessonPlace` main.ts:7509, challengepanel.ts:366, `watchMission` :3340 → `flyAt` | **rien** | comme T6 | A ou V | V |
| T8 | Salon : entrée, réapparition | netmatch.ts:523/540 → `flyAt` ; `loadNet()` | **rien** | comme T6 + `net.js` | A ou V | V |
| T9 | Sauvegarde chargée, import, `#save=`, `#resume=1`, point de reprise | `tools.load` :995, `importSave` :1107, main.ts:13145 | **rien** | tout réglage, donc K1–K22 | **A** | V |
| T10 | « Aller à » un corps en caméra libre ou spectateur | `goTo` main.ts:2628 → `travelTo` :2562 | `prewarmNear` ; `departure` sous 60 km de la Terre | K9, D7, D8, P6, P7 | A si le voyage est plus court que la compilation | I ou V |
| T11 | Voyage du vaisseau piloté | `shipVoyage` main.ts:2892 → `camera.startVoyage` | **rien** | K9, K11, D7, D8 | **A** | I ou V |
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
6. Si le serveur de développement découpe les `import()` autrement que le build.
7. Les déclencheurs un par un de D9–D11 (météo, espace, trafic) : supposés liés au lieu et à la date, non relus.
8. Les points marqués « inféré » : le point de reprise (T9), le personnage non dessiné avant son maillage (D14), l'à-coup du
   télescope (P15), l'appareil hors de la clé des noyaux.
