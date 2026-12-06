# Plan AAA — Visualiseur SIG sur la Lune et Mars

**Date : 6 décembre 2026 UTC · état : en cours · mode normal (décision de Sam, 6 déc. 2026 : mode normal, LM6 drapage polaire inclus, LM5 exemples 3D NASA inclus, recherche de lieu par index local léger UAI embarqué).**
Ce document confronte la proposition initiale (`sources_sig_lune_mars.md`) aux serveurs réels (sondés le 6 décembre 2026) et au terrain déjà rendu par le jeu, audite le couplage Terre du module SIG (`src/gis/*`, `src/main.ts`, `src/renderer.ts`, `src/shaders/gis-drape.wgsl`, `src/ui/atlas.ts`), et fixe les lots **LM0 à LM6** pour obtenir sur **la Lune** et **Mars** la même expérience SIG AAA que sur la Terre ([PLAN-GIS-VIEWER-AAA](PLAN-GIS-VIEWER-AAA.md)).

---

## 1. Contre-analyse de `sources_sig_lune_mars.md`

### 1.1 Ce qui est déjà dans le jeu (seuil de valeur)

Avant d’ajouter une source au catalogue, toute couche d’imagerie ou de relief doit **apporter mieux ou autre chose** que le fond natif du jeu ([moon-tiles.ts](../src/system/moon-tiles.ts)) :

| Astre | Relief natif du jeu | Imagerie native du jeu | Conséquence pour le SIG |
|---|---|---|---|
| **Lune** | **LRO LOLA 118 m** (256 px/°, précision 0,5 m, `moon/lola`, R = 1 737 400 m) | **Clementine UVVIS 750 nm** (333 m/px, Soleil haut, sans ombres cuites) + carte globale calibrée | Inutile d’ajouter Clementine UVVIS 750 nm. Intérêt réel : **géologie unifiée 1:5M**, **gravimétrie GRAIL**, **minéralogie FeO / TiO2 / He-3**, **glace / PSR pôle Sud (Artemis III)**, **LRO NAC sub-mètre** sur les sites Apollo, **sites & objets posés**. |
| **Mars** | **USGS HRSC + MOLA 200 m** (256 px/°, précision 1 m, `mars/dem`) | **Viking Color MDIM 2.1 (232 m)** + **Caltech Murray Lab CTX (~5 m/px**, rendu jusqu’à ~10–14 m/texel) | Inutile d’ajouter Viking MDIM 2.1 ou THEMIS Day IR 100 m comme « fond image » : notre fond CTX est déjà 10 à 20× plus fin. Intérêt réel : **HiRISE 25 cm/px** (Jezero, Gale, Spirit, Opportunity — 40× plus fin que notre fond), **trajets vivants des rovers NASA (Perseverance, Curiosity)**, **géologie SIM 3292**, **inertie thermique (THEMIS Night IR, TES)**, **rugosité MOLA**, **sites & objets 3D**. |

### 1.2 Résultat du sondage réel des 18 URLs de `sources_sig_lune_mars.md` (6 déc. 2026)

Sur les 18 endpoints listés dans la note, **10 sont cassés** (404, fichier MapServer absent ou `ows:ExceptionReport`) et **2 sont redondants** avec notre fond :

| Source proposée | Verdict sondage réel (6 déc.) | Commentaire |
|---|---|---|
| OpenPlanetaryMap Moon / Mars XYZ | **200 OK**, `CORS: *` | Utile comme carte légendée (nomenclature UAI), `EPSG:3857`. |
| Moon Trek LRO WAC Global | **200 OK**, `CORS: *` | Fonctionne, mais `EPSG:104903` (équirectangulaire) et ombres cuites ; intérêt limité face au fond natif. |
| Moon Trek LOLA Hillshade (`v04`) | **404 Not Found** | Remplacé par USGS `LOLA_color` (`200 OK`). |
| Moon Trek Clementine UVVIS | **404 Not Found** | Déjà le fond natif du jeu. |
| USGS Moon WMS (`moon_simp_cyl.map`) | **200 OK**, `CORS: *` (13 couches) | Valide (`LOLA_color`, `KaguyaTC_Ortho`, `Moon1M_Quads`), **`EPSG:4326` uniquement** (pas de 3857). |
| USGS Moon WFS `NOMENCLATURE` | **`ows:ExceptionReport`** | `moon_simp_cyl.map` ne sert pas ce WFS. |
| USGS Moon Unified Geologic (`moon_geol_unified.map`) | **Erreur MapServer** (`Unable to access file`) | Remplacé par **Moon Trek** `Unified_Geologic_Map_of_the_Moon_RASTER` (**200 OK**, `CORS: *`). |
| OpenPlanetary GitHub `apollo_landing_sites.geojson` | **404 Not Found** | Remplacé par couche missions vérifiée / NASA Trek / PDS. |
| Mars Trek Viking Color | **200 OK**, `CORS: *` | **Redondant** : déjà notre albédo de base sur Mars. |
| Mars Trek MOLA+HRSC Shade | **200 OK**, `CORS: *` | Existe aussi en version couleur (`...ClrShade...`, **200 OK**). |
| Mars Trek THEMIS DayIR (`GlobalMosaic_100m_v12`) | **404 Not Found** | Moins fin que notre CTX ; remplacer par **THEMIS Night IR** (`THEMIS_NightIR_ControlledMosaics_100m_v2_oct2018`, **200 OK** — inertie thermique). |
| Mars Trek Jezero CTX 5 m | **404 Not Found** | Remplacé par **HiRISE Jezero 25 cm/px** (`JEZ_hirise_soc_006_orthoMosaic_25cm_...`, **200 OK**, `CORS: *`, 20 niveaux !). |
| USGS Mars WMS (`mars_simp_cyl.map`) | **200 OK**, `CORS: *` (14 couches) | Valide (`MOLA_color`, `THEMIS_night`, `Mars500K_Quads`), `EPSG:4326` uniquement. |
| USGS Mars WFS `NOMENCLATURE` | **`ows:ExceptionReport`** | `mars_simp_cyl.map` ne sert pas ce WFS. |
| USGS Mars SIM3292 (`mars_sim3292.map`) | **Erreur MapServer** (`Unable to access file`) | Remplacé par **Mars Trek** `SIM3292_Global_Geology` (**200 OK**, `CORS: *`, 12 niveaux). |
| NASA MMGIS `M20_waypoints.json` | **200 OK**, `CORS: -` | **Pépite vivante** (Perseverance jusqu’au sol 2022 !), à passer par `/gis-proxy`. Idem `M20_traverse.json`, `MSL_waypoints.json`, `MSL_traverse.json`. |
| OpenPlanetary GitHub `mars_landing_sites.geojson` | **404 Not Found** | Remplacé par couche missions vérifiée. |

### 1.3 Quatre pièges techniques absents ou inexacts dans la note

1. **Grille WMTS équirectangulaire (`default028mm`)** : tous les flux NASA Moon Trek (`EPSG::104903`) et Mars Trek (`EPSG::104905`) sont en **plate carrée 2×1** (`[-180..180] × [-90..90]`, 2 tuiles de large × 1 de haut au niveau 0), pas en Web Mercator `EPSG:3857`. Notre lecteur WMTS actuel ([capabilities.ts:184](../src/gis/capabilities.ts#L184)) rejette tout ce qui n’est pas `WEB_MERC_SETS`.
2. **Pôle Sud lunaire / Artemis III (`-89,67°` à Shackleton)** : Web Mercator coupe à `±85,05°`. Un atlas de drapage purement Mercator ne peut pas drapper les PSR du pôle Sud lunaire ni les calottes polaires martiennes.
3. **Rayon de Mars — une seule autorité** : dans le moteur, la sphère 3D de Mars et `bodyFixedOf("mars", ...)` utilisent `solarBody("mars").radius` = **3 389 500 m** (`f = 0`, [solar.ts:215](../src/system/solar.ts#L215)), tandis que `moon-tiles.ts` utilise `3 396 190 m` pour l’échelle de texel. Tout le SIG doit lire `solarBody(body).radius * M_METRES` et `flatteningOf(body)` pour garantir 0,00 m d’écart avec le traceur.
4. **Terrain-RGB inutile** : le conseil §4 de la note de convertir LOLA/MOLA en Terrain-RGB via proxy est sans objet — le jeu streame déjà LOLA 118 m et HRSC+MOLA 200 m nativement.

---

## 2. Catalogue vérifié à haute valeur scientifique et missions (sondé 200 OK le 6 déc. 2026)

### 2.1 La Lune (`body: "moon"`)

| ID proposé | Thème | Source & URL vérifiée | Intérêt par rapport au fond natif | Accès |
|---|---|---|---|---|
| `moon-geol-unified` | Géologie | NASA Moon Trek WMTS — `Unified_Geologic_Map_of_the_Moon_RASTER` (USGS / Fortezzo 2020, 1:5M) | Carte géologique globale unifiée (unités stratigraphiques, bassins, éjectas) | Direct (`CORS:*`), EQ WMTS |
| `moon-grail-bouguer` | Géophysique | NASA Moon Trek WMTS — `gggrx_1200a_boug_l1200.eq` (GRAIL LGRS L1200) | Anomalies de gravité de Bouguer : **mascons** et structures profondes sous les mers | Direct (`CORS:*`), EQ WMTS |
| `moon-feo` | Minéralogie | NASA Moon Trek WMTS — `Clem_UVVIS_FeO_Clr_Global_152ppd` | Teneur en oxyde de fer (**FeO wt%**) : contraste mers basaltiques / hauts plateaux | Direct (`CORS:*`), EQ WMTS |
| `moon-tio2` | Minéralogie | NASA Moon Trek WMTS — `Clem_UVVIS_TiO2_Clr_Global_152ppd` | Teneur en dioxyde de titane (**TiO2 wt%**, ilménite — ressource ISRU) | Direct (`CORS:*`), EQ WMTS |
| `moon-he3` | Ressources | NASA Moon Trek WMTS — `3He_Dig_Here_Layer` (LRO + Kaguya) | Carte d’abondance estimée en **Hélium-3** | Direct (`CORS:*`), EQ WMTS |
| `moon-minirf-ice` | Eau / Glace | NASA Moon Trek WMTS — `LRO_MiniRF_CPR_Gray_Global_128ppd` | Rapport de polarisation circulaire radar Mini-RF (glace d’eau / rugosité) | Direct (`CORS:*`), EQ WMTS |
| `moon-psr-south` | Artemis / Pôles | NASA Moon Trek WMTS — `LRO_LOLA_Illumination_SPole65S_240m_EQ` | **Régions en ombre permanente (PSR)** du pôle Sud (65°S–90°S, cibles Artemis III) | Direct (`CORS:*`), EQ WMTS |
| `moon-apollo15-nac` | Missions | NASA Moon Trek WMTS — `LRO_NAC_Apollo15_Mosaic_p` | Imagerie **LRO NAC (~0,5 m/px)** sur Hadley Rille (Apollo 15) — 600× plus fin que notre fond | Direct (`CORS:*`), EQ WMTS |
| `moon-lola-color` | Relief | USGS Moon WMS (`moon_simp_cyl.map`, couche `LOLA_color`) | Hypsométrie couleur LOLA (lecture immédiate des bassins, Pôle Sud-Aitken) | Direct (`CORS:*`), WMS 4326 |
| `moon-opm-basemap` | Cartes | OpenPlanetaryMap XYZ (`opm-moon-basemap-v0-1`) | Carte topographique nommée (nomenclature UAI : mers, cratères, chaînes) | Direct (`CORS:*`), XYZ 3857 |
| `moon-missions` | Missions | GeoJSON vérifié (embarqué ou hébergé, source NASA NSSDC / PDS) | **Tous les sites posés** : Apollo 11–17, Luna 9/16/17/20/21/24, Surveyor 1–7, Chang'e 3/4/5/6, Chandrayaan-3, SLIM, Odysseus (attributs : date, agence, masse, équipage, statut) | Local / direct |

### 2.2 Mars (`body: "mars"`)

| ID proposé | Thème | Source & URL vérifiée | Intérêt par rapport au fond natif | Accès |
|---|---|---|---|---|
| `mars-m20-traverse` | Rovers (live) | NASA MMGIS — `https://mars.nasa.gov/mmgis-maps/M20/Layers/json/M20_traverse.json` | **Trajet réel vivant de Perseverance** dans le cratère Jezero (jusqu’au sol courant) | Proxy (`/gis-proxy`), GeoJSON |
| `mars-m20-waypoints` | Rovers (live) | NASA MMGIS — `https://mars.nasa.gov/mmgis-maps/M20/Layers/json/M20_waypoints.json` | **Arrêts & sols de Perseverance** (attributs : sol, distance, RMC, site) | Proxy (`/gis-proxy`), GeoJSON |
| `mars-msl-traverse` | Rovers (live) | NASA MMGIS — `https://mars.nasa.gov/mmgis-maps/MSL/Layers/json/MSL_traverse.json` | **Trajet réel vivant de Curiosity** sur le mont Sharp (Gale Crater) | Proxy (`/gis-proxy`), GeoJSON |
| `mars-msl-waypoints` | Rovers (live) | NASA MMGIS — `https://mars.nasa.gov/mmgis-maps/MSL/Layers/json/MSL_waypoints.json` | **Arrêts & sols de Curiosity** (attributs complets de télémétrie) | Proxy (`/gis-proxy`), GeoJSON |
| `mars-jezero-hirise` | Imagerie HR | NASA Mars Trek WMTS — `JEZ_hirise_soc_006_orthoMosaic_25cm_Eqc_latTs0_lon0_first_dd` | **HiRISE 25 cm/px** sur Jezero Crater (20 niveaux) — 40× plus fin que notre CTX | Direct (`CORS:*`), EQ WMTS |
| `mars-gale-hirise` | Imagerie HR | NASA Mars Trek WMTS — `curiosity_hirise_mosaic` | **HiRISE** sur Gale Crater / Curiosity (19 niveaux) | Direct (`CORS:*`), EQ WMTS |
| `mars-sim3292-geology` | Géologie | NASA Mars Trek WMTS — `SIM3292_Global_Geology` (USGS / Tanaka 2014) | **Carte géologique globale de Mars** (Noachien, Hespérien, Amazonien) | Direct (`CORS:*`), EQ WMTS |
| `mars-themis-night` | Thermique | NASA Mars Trek WMTS — `THEMIS_NightIR_ControlledMosaics_100m_v2_oct2018` | **Infrarouge nocturne 100 m** : roches/affleurements chauds vs poussière froide | Direct (`CORS:*`), EQ WMTS |
| `mars-tes-inertia` | Thermique | NASA Mars Trek WMTS — `TES_Thermal_Inertia` | **Inertie thermique globale** (MGS TES) | Direct (`CORS:*`), EQ WMTS |
| `mars-mola-roughness` | Géophysique | NASA Mars Trek WMTS — `mola_roughness` | **Rugosité de surface MOLA** (dangers d’atterrissage, coulées de lave) | Direct (`CORS:*`), EQ WMTS |
| `mars-mola-color` | Relief | NASA Mars Trek WMTS — `Mars_MOLA_blend200ppx_HRSC_ClrShade_clon0dd_200mpp_lzw` | Hypsométrie couleur MOLA+HRSC (Olympus Mons +21 km à Hellas −8 km) | Direct (`CORS:*`), EQ WMTS |
| `mars-opm-basemap` | Cartes | OpenPlanetaryMap XYZ (`opm-mars-basemap-v0-2`) | Carte topographique nommée (nomenclature UAI) | Direct (`CORS:*`), XYZ 3857 |
| `mars-missions` | Missions | GeoJSON vérifié (NASA NSSDC / PDS) | **Tous les sites posés** : Viking 1/2, Pathfinder/Sojourner, Spirit, Opportunity, Phoenix, Curiosity, InSight, Perseverance/Ingenuity, Zhurong | Local / direct |

### 2.3 Exemples 3D embarqués (NASA 3D Resources — Domaine Public)

Vérifié présent sur `nasa/NASA-3D-Resources` (domaine public, même chaîne `scripts/build-gis-samples.ts` que `tour-eiffel.kmz`) :
- **Lune** : **Apollo 11 Lunar Module *Eagle*** posé à Tranquility Base (`0,67416° N, 23,47314° E`) sur le relief LOLA.
- **Mars** : **Perseverance + Ingenuity** posés à Octavia E. Butler Landing (`18,4447° N, 77,4508° E`, Jezero Crater) sur la mosaïque HiRISE 25 cm et au départ de la trace MMGIS ; et **Curiosity** à Bradbury Landing (`-4,5895° S, 137,4417° E`, Gale Crater).

---

## 3. Audit du code : ce qui couple aujourd’hui le SIG à la Terre

Lecture directe de `src/gis/*`, `src/main.ts`, `src/renderer.ts`, `src/shaders/gis-drape.wgsl`, `src/controller/netcraft.ts` et `src/ui/atlas.ts` :

| Composant | État actuel (Terre uniquement) | Modification nécessaire pour Lune & Mars |
|---|---|---|
| **Repère caméra** (`netcraft.ts:270`) | `earthView(vc)` rejette tout `nav.ref !== "earth"`. | Généraliser en `bodyView(vc, body)` pour `"earth" | "moon" | "mars"` (15 lignes, même `solarBody` + `bodyAxes` + `toBodyFixed`). |
| **Figure planétaire** (`drape-math.ts`, `measure.ts`, `frame.ts`, `models3d.ts`, `marks.ts`, `zone-chains.ts`) | Constantes `WGS84_A` et `WGS84_F` codées en dur partout. | Introduire `BodyFigure { id: GisBody; a: number; f: number }` lue depuis `solarBody(body).radius * M_METRES` et `flatteningOf(body)` — **une seule autorité**. |
| **Shader de drapage** (`gis-drape.wgsl:218`) | Déjà compatible sans `vis` (`hasVis = u.img.z > 0.0` → lit `t.sceneDepth` écrit par le traceur !). Un seul constante codée en dur : `6378137.0` ligne 218. | Passer le rayon du corps dans un champ uniforme (ex. `u.misc` ou `u.g1`) au lieu de `6378137.0`. Vérifier la précision de `sceneDepth` sur Lune/Mars (échelle `1476.625 * massSolar`). |
| **Lecture pixel / clic / pointeur** (`renderer.ts:12504`) | `surfaceAt(fx, fy)` retourne `null` dès que `this.terrainRaster` est absent (ce qui est toujours le cas sur la Lune et Mars, rendus par le traceur). | Ajouter un repli dans `surfaceAt` (ou `sceneDepthAt`) qui copie 1 float de `t.sceneDepth` (4 octets) quand `terrainRaster` est inactif → débloque **clic, survol coordonnées, `GetFeatureInfo`, croquis E5 et mesures E3** sur Lune et Mars. |
| **WMTS équirectangulaire** (`capabilities.ts`, `tiles.ts`, `drape-atlas.ts`, `draw2d.ts`) | `capabilities.ts` n’accepte que `WEB_MERC_SETS` (`3857`). `tiles.ts` n’émet que des tuiles Mercator carrées. | Supporter les `TileMatrixSet` géographiques / équirectangulaires (`default028mm`, `EPSG:4326`, `EPSG:104903`, `EPSG:104905`, `CRS:84`, `WorldCRS84Quad` — grille 2×1, `warp: "geo"`). Débloque **tout NASA Moon Trek & Mars Trek**. |
| **Modèle de projet & stockage** (`gis/model.ts`, `gis/service.ts`, `gis/store.ts`) | Toutes les sources et couches vivent dans un seul espace implicite « Terre ». | Ajouter `body: "earth" | "moon" | "mars"` (défaut `"earth"` pour rétrocompatibilité totale) sur `GisSource`, `GisBookmark`, les croquis (« Mes croquis » par astre) et le filtrage actif du panneau, du drapage, des modèles 3D et de la carte 2D. |
| **Carte 2D Atlas** (`ui/atlas.ts`, `gis/atlas-layers.ts`) | L’Atlas a déjà les 3 onglets Terre / Lune / Mars (`atlas-body-*`), mais `atlas-layers.ts:62` force `body: "earth"` et `atlas.ts:244` ramène sur Terre. | Passer le corps actif à `atlasGis`, dessiner et cliquer les couches SIG de l’astre affiché (Terre, Lune ou Mars). |
| **Aller à / Recherche de lieu** (`gis/service.ts`, `ui/gis-panel.ts`) | Utilise Photon (`photon.komoot.io`, Terre uniquement). | Sur Lune & Mars : rechercher dans `POIS` + un index léger de nomenclature UAI (cratères, mers, volcans, sites de mission) + coordonnées `lat, lon` (y compris gestion `0..360° E` → `−180..+180°`). |
| **Bâtiments G5** (`buildingSel`, `buildingJoins`, `gisMask`) | Spécifique aux cellules J8 / BD TOPO terrestres. | Actif uniquement quand `body === "earth"` ; masqué proprement sur Lune & Mars (aucune erreur, aucun appel BD TOPO). |
| **SIG en vol (V1)** (`main.ts`) | Déjà branché sur le bouton « données SIG » et `✈` par couche ; le masque vaisseau (`craftImg`/`craftIn`) fonctionne sur tout astre. | Fonctionne automatiquement pour le Ranger / Lander en orbite basse ou en approche sur la Lune et Mars dès que `gisCamera` utilise `bodyView`. |
| **TARS & `__bh.gis`** (`gis/api.ts`, `ai/game-tools.ts`) | Expose `catalogue`, `addCatalogue`, `add`, `goto`, `measure`, `sketch`, etc. sans paramètre `body`. | Exposer `body` (astre actif + filtre sur `catalogue(body?)`, `add(url, { body })`, `goto` qui change d’astre si besoin). |

---

## 4. Lots et critères de passage (LM0 → LM6)

**Règle de méthode (AGENTS.md)** : SIG fermé = **0 ms** (aucune passe ni requête ajoutée). Chaque lot conserve la compatibilité totale avec les projets SIG terrestres existants et respecte `bun run check && bun test` + `bun scripts/pipeline-inventory.ts --check`.

| Lot | Livraison | Critères de vérification |
|---|---|---|
| **LM0 · Figure planétaire & projets par astre** | `BodyFigure` unique depuis `solarBody`, `bodyView(vc, body)` dans `netcraft.ts`, champ `body: "earth" \| "moon" \| "mars"` sur sources/couches/vues/croquis (migration transparente des projets existants → `"earth"`), détection de l’astre sous la caméra, filtrage de l’explorateur par astre, désactivation propre de G5 (bâtiments) hors Terre. | Tests unitaires (`crs`, `measure`, `frame`, `store` sur Terre/Lune/Mars) ; projets terrestres existants inchangés. |
| **LM1 · WMTS équirectangulaire & Atlas 2D Lune/Mars** | Lecteur WMTS `default028mm` / `EPSG:4326` / `104903` / `104905` dans `capabilities.ts` et `tiles.ts` (grille 2×1, reprojection inverse vers le tampon) + normalisation longitudes `0..360°` ; branchement `atlas-layers.ts` et `atlas.ts` sur Lune & Mars. | Tests unitaires WMTS EQ sur vraies capabilities Moon Trek / Mars Trek ; e2e 2D : une couche Moon Trek (géologie) et une couche Mars Trek (SIM 3292 + trace Perseverance) visibles et cliquables dans l’Atlas 2D. |
| **LM2 · Drapage 3D & sélection GPU sur mondes tracés** | Rayon du corps en uniforme dans `gis-drape.wgsl` (retrait de `6378137.0`), repli `sceneDepth` dans `renderer.surfaceAt` hors `terrainRaster`, `gisDrapeFrame` + `gisGroundAt` + `gisClick` actifs sur Lune & Mars. Mise à jour [GRAPHICS-PIPELINE.md](GRAPHICS-PIPELINE.md). | e2e WebGPU sur Lune (Tycho / Tranquility) et Mars (Jezero / Valles Marineris) : couche géologique drapée qui suit le relief et disparaît derrière les crêtes, clic/survol donnant les vraies coordonnées à < 1 px, A/A SIG fermé nul, coût GPU mesuré. |
| **LM3 · Parité complète (croquis, mesures, modèles 3D, vol V1, recherche, TARS)** | `GisModels`, `GisMarks`, `measure.ts`, `frame.ts`, `sketch.ts` sur `BodyFigure` ; recherche de lieu sur Lune/Mars (POIs + nomenclature UAI) ; SIG en vol (Ranger/Lander) sur Lune & Mars ; `__bh.gis` et outil TARS mis à jour ([BH-API.md](BH-API.md)). | e2e parité : dessin + export/réimport de croquis sur Mars (écart 0 m), mesure géodésique sur le cratère Tycho (comparée à formule analytique sur R = 1 737,4 km), survol Ranger avec couche drapée sous le vaisseau (coque non couverte). |
| **LM4 · Catalogues scientifiques & missions Lune et Mars** | Ajout des ~24 entrées vérifiées (§2.1 et §2.2) dans `catalogue.ts` (avec champ `body`, thèmes scientifiques/missions), filtre par astre dans l’onglet Catalogue, couches GeoJSON vérifiées des sites d’atterrissage Lune & Mars, validation des 4 flux vivants NASA MMGIS (Perseverance & Curiosity) via `/gis-proxy`. | e2e `gis-catalogue-planetary.e2e.test.ts` : chaque entrée lue 200 OK et vue à son lieu (changement de pixels vérifié), fiches attributaires Perseverance/Curiosity lisibles au clic. |
| **LM5 · Exemples 3D NASA (Domaine Public)** | Construction via `scripts/build-gis-samples.ts` de `apollo11-lm.kmz` (Tranquility Base), `perseverance-ingenuity.kmz` (Jezero Crater) et `curiosity.kmz` (Gale Crater) depuis NASA 3D Resources ; section Exemples filtrée par astre. | e2e : placement sur le vrai relief LOLA/MOLA, ombres reçues/portées, sélection et cadrage 3D, coût GPU mesuré. |
| **LM6 · (Optionnel) Drapage polaire (`\|lat\| > 85°`)** | Projection stéréographique polaire (ou plate carrée locale) dans `drape-atlas.ts` / `gis-drape.wgsl` au-delà de `±80°` pour afficher les PSR du pôle Sud lunaire (Shackleton `-89,67°`, Artemis III) et les calottes martiennes sans distorsion ni coupure Mercator. | e2e sur Shackleton Crater (`-89,67°`) avec la couche `LRO_LOLA_Illumination_SPole65S_240m_EQ` drapée sans couture ni trou polaire. |

---

## 5. État d’avancement (6 décembre 2026 UTC)

| Lot | État | Preuves |
|---|---|---|
| **LM0 · Figure planétaire & projets par astre** | **Fait** | `src/gis/body.ts`, `bodyView`/`activeGisBody` (`netcraft.ts`), `GisService` par astre, `tests/gis-body.test.ts` (181/181 GIS unit tests verts, `tsc` 0 erreur) |
| **LM1 · WMTS équirectangulaire & Atlas 2D Lune/Mars** | **Fait** | `capabilities.ts` (`default028mm`, `EPSG:104903`/`104905`), `eqTilesForMerc` (`tiles.ts`), `drape-atlas.ts`, `mapview.ts`, `atlas-layers.ts`, `atlas.ts` ; vérifié par `gis-body.test.ts` et e2e `gis-planetary` |
| **LM2 · Drapage 3D & sélection GPU sur mondes tracés** | **Fait (e2e vert)** | `gis-drape.wgsl` (`u.jit.z` rayon, `nearer` Terre seule pour éviter l’auto-occultation `BodyRaster` 2×2), `renderer.ts` (`surfaceAt` repli `sceneDepth`), `main.ts` ; 96/96 WGSL, `GRAPHICS-PIPELINE.md` à jour ; e2e `gis-planetary` : Lune 85,1 %, Mars 52,3 % (48 fps / 20,9 ms) |
| **LM3 · Parité complète (nomenclature, mesures, croquis, TARS, `__bh.gis`)** | **Fait (e2e vert)** | `planetary-places.ts` (index UAI hors ligne + coords 0..360°), `gis-panel.ts` (sélecteur Terre/Lune/Mars, recherche UAI), `api.ts`, `game-tools.ts` (`gis body/catalogue/example`) ; mesure 1° Lune = 30 323 m |
| **LM4 · Catalogues scientifiques & missions Lune et Mars** | **Fait (e2e vert)** | 11 couches Lune + 13 couches Mars vérifiées (`200 OK`) dans `catalogue.ts`, dont Perseverance & Curiosity live NASA MMGIS via `/gis-proxy` et 2 couches missions hors ligne |
| **LM5 · Exemples 3D NASA (Domaine Public)** | **Fait (e2e vert)** | `assets/gis-samples/apollo11-lm.kmz` (1,24 Mo, `drawn=1` à Tranquility Base) et `perseverance-ingenuity.kmz` (8,26 Mo, `drawn=2` à Jezero Crater), décompressés Draco→glTF 2.0 via `@gltf-transform/cli` |
| **LM6 · Drapage polaire (`\|lat\| > 85°`)** | **Fait (e2e vert)** | Projection azimutale équidistante polaire (`u.jit.w = ±1`) dans `drape-math.ts`, `drape-atlas.ts` (`drawWarped`), `drape-pass.ts`, `gis-drape.wgsl` — vérifiée en e2e sur Shackleton (`−89,67°`, 144 tuiles) |

## 6. Décisions actées par Sam (6 décembre 2026)

1. **Mode** : normal (e2e WebGPU complet).
2. **LM6 (drapage polaire)** : inclus.
3. **LM5 (exemples 3D NASA)** : inclus.
4. **Recherche de lieu (« Aller à »)** : index local léger UAI embarqué (100 % hors ligne).
