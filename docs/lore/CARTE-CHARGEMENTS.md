# Carte des chargements, compilations et changements de shader

*Premier jet du 15 décembre 2026 (01:18 UTC), `main` à `1b713b229`. Lecture statique du code et de
[GRAPHICS-PIPELINE.md](../GRAPHICS-PIPELINE.md) §5 et §7. Aucun code modifié, aucun test lancé, aucune mesure nouvelle.*

**But** : savoir, pour chaque événement du jeu qui lance un chargement, une compilation ou un changement de shader, ce que le
joueur subit. C'est la base pour décider ensuite où et comment « tricher » ([BIBLE-NARRATIVE-LORE](BIBLE-NARRATIVE-LORE.md)) et
pour la vérification formelle des chargements ([PLAN-VERIFICATION-CHARGEMENTS](PLAN-VERIFICATION-CHARGEMENTS.md)).

**État de preuve de cette carte** :

| Partie | État |
|---|---|
| §3 Clé des noyaux du traceur | **lu dans le code, complet** pour `renderer.ts` (chaque `featureKey |=`) |
| §4 Pipelines hors traceur | lu dans GRAPHICS-PIPELINE §5.4 et recoupé par un comptage `grep` ; les déclencheurs de jeu de chaque site ne sont pas tous relus |
| §5 Données et workers | **incomplet** : les familles sont nommées d'après l'en-tête de chaque fichier, leurs déclencheurs et leur classe restent à lire |
| §6 Transitions de jeu | **incomplet** : les transitions connues, pas toutes celles du jeu |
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
| P14 | Vue thermique de l'EOTS | ×4 | async | à lire | non |
| P15 | Télescope (ciel profond) | ×1 | sync | à lire | non |
| P16 | Edmunds (forêt ×5, nuages ×2, objets ×1), camp ×3 | à l'arrivée sur la planète | async | à lire | non |
| P17 | Console Crew (globe 3D ×2, Terre ×1) | à l'ouverture | sync | à lire | non |
| P18 | Studio (accumulation ×2), sonde de netteté ×1 | outils | sync | hors parcours joueur | non |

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
| D12 | Aérodromes, approches, navigation, SID/STAR, réseau au sol | `world/runways.ts`, `approaches.ts`, `navdb.ts`, `terminals.ts`, `game/airportfetch.ts` | choix d'un terrain, FMGC | à lire |
| D13 | Modèles des appareils et textures KTX2 | `ship.ts`, `system/ktx2.ts`, `renderer.ts` (`shipLoading`, `enduranceLoading`, `stationLoading`) | changement d'appareil, appareil en vue | V (un remplaçant existe pour l'A320 du trafic, `alt`) |
| D14 | Personnage | `character-model.ts` | sortie à pied | à lire |
| D15 | Arbres proches | `vegetation/tree-asset-load.ts` | dès le voile d'entrée | I |
| D16 | Objets et couches SIG | `gis/*.ts`, worker `gis-model-worker.js` | projet SIG | V |
| D17 | Télescope (ciel profond, services) | `telescope/*.ts` | mode télescope | à lire |
| D18 | Linux embarqué (noyau WASM, image Alpine) | `obc/runtime.ts` | premier `boot()` du terminal | à lire |
| D19 | Sons et voix | `audio/samples.ts`, `audio/engine.ts` (worklet) | premier son | à lire |
| D20 | Zone d'arrivée d'une rentrée | `system/arrival-prefetch.ts` | désorbitation planifiée | I |
| D21 | Zones hors ligne | `pwa-zones.ts` | demande du joueur | hors parcours |
| D22 | Adresses | `game/geocode.ts` | saisie | I |

---

## 6. Transitions de jeu

Classe déclarée par lecture. « ? » : non lu.

| Id | Transition | Travaux lancés | Froid | Chaud | Durées publiées |
|---|---|---|---|---|---|
| T1 | Ouverture de la page → titre utilisable | bundle, DOM du titre | B | B | `main` 175 / 60 ms, `title` 170 / 40 ms |
| T2 | Titre → première image | P1, P2, D1–D3, clé du titre (`main`, `env`) | V (intro, titre déjà utilisable) | V | 1,06 s / 0,39 s (kerr-mini) ; 20,4 + 11,4 s cache Metal vidé ; 23,5 s iPad Pro M1 |
| T3 | Titre ouvert ≥ 8 s | K19 pré-compilé, D4 et D5 du départ (CM3) | I | I | non mesuré séparément |
| T4 | Titre ou pause → lancement d'un mode | voile : noyau de la scène ≤ 90 s, sol du départ ≤ 15 s | **B** | **B** | 2,1 s (orbite), 3,3–3,7 s (vol libre) |
| T5 | Arrivée près de la Terre | K19, D4, D5, P4 | V (ciel d'attente, sol grossier) | V | vue à 90 % en 4,9–6,1 s (Paris, M1 Max) |
| T6 | Vol bas | D5, D6, P5, K14, K15 | V | V ou I | décor 17–40 s ; Paris 42–81 s |
| T7 | Voyage vers un autre corps | K9 (anticipé), D7 ou D8, P6, P7 | **A** si le noyau n'est pas prêt à l'arrivée | I ou V | Lune 7,9 s, Jupiter 47–219 s |
| T8 | Téléportation (caméra libre, SIG, « Aller à ») | K9 non anticipé, D4–D7 | **A** ou V | V | non mesuré |
| T9 | Traversée du trou de ver | K6, K8, K11 | **A** ou V | I ? | trou de ver 8,6 s (kerr-mini, 27/10) |
| T10 | Passage raster ↔ tracé (100 km, marche, pôles) | K17–K19 | A ou V | I | non mesuré |
| T11 | Réglage du trou noir changé en jeu | K1–K7 | **A** (aucune anticipation) | I | non mesuré |
| T12 | Changement de météo | K12 (hors profil), tables de l'air | V | I | 41–81 s après une modification de shader (13/12) |
| T13 | Changement d'appareil | D13 | V ? | I ? | non mesuré |
| T14 | Sortie à pied | D14, K18–K19 (le marcheur est tracé) | A ou V ? | I ? | non mesuré |
| T15 | Photo, vue fixe | K22 | V (image qui s'affine) | V | non chronométré récemment |
| T16 | Ouverture de la carte 3D | P9 | V (à-coup) | V | non mesuré |
| T17 | Premier usage : SIG, télescope, EOTS thermique, terminal Linux, Crew | P11, P12, P14, P15, P17, D16–D18 | ? | ? | non mesuré |
| T18 | Redimensionnement | cible refaite, P13 | V | V | non mesuré |
| T19 | Perte du device | tout recréé | **B** | **B** | 357 ms à chaud (8/10) |
| T20 | Mode de jeu `ship` ↔ `foot` ↔ `free` ↔ `photo` (`MODE_MACHINE`) | selon T10, T14, T15 | ? | ? | non mesuré |

**Constats de lecture** :

- Le voile (T4) est le **seul** endroit où le jeu bloque volontairement les entrées, et il n'est posé que par le titre et
  « Changer de mode » (`src/ui/title/title.ts:410`). T7, T8, T9, T11 n'ont aucun voile : quand ils tombent sur une clé froide sans
  couverture, le joueur est à l'aveugle avec une simple pastille.
- T11 est le seul changement de clé déclenché par un réglage qui n'a aucune anticipation possible aujourd'hui.
- Tout ce qui est I l'est grâce à une anticipation nommée (`prewarmEarthFlight`, `prewarmNear`, `aheadKey`, CM3, zone
  d'arrivée) ou au profil Terre-raster.

---

## 7. Premier parcours à prouver : en vaisseau, du titre à Gargantua

Choisi par Sam le 15 décembre. Arêtes attendues, dans l'ordre : T1 → T2 → T3 → T4 (scène en vaisseau) → K11 en s'éloignant →
T7 vers le trou de ver (K9) → T9 (K6, K8, K11) → approche de Gargantua (K3–K5, K7 selon la scène) → planète de Miller (K9, D7 ?).
Chaque arête à froid et à chaud, sur le M1 Max et kerr-mini.

---

## 8. Ce que la carte ne sait pas encore

1. Les déclencheurs et classes de D12, D14, D17–D19, P14–P17, T13, T14, T17, T20.
2. Toutes les transitions de jeu : scènes du titre, missions, école, guerre, salons, Studio, drone ne sont pas parcourus.
3. Les durées : aucune mesure de cette session ; plusieurs chiffres publiés sont périmés (27–28/10).
4. Les à-coups des pipelines synchrones (P1, P7–P9, P12, P13) : jamais mesurés.
5. Si les `import()` dynamiques sont des morceaux chargés à la demande ou sont fondus dans le bundle : non vérifié.
6. Ce que voit le joueur pendant T9 (traversée) quand la clé de l'autre côté n'est pas prête : non observé.
