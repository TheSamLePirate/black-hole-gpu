# PLAN-CLOTURES-PISCINES-AAA — murs, clôtures, haies et piscines près du sol

**Écrit le 19 décembre 2026, à la demande de Sam (« écris le plan pour les murs, clôtures, haies et piscines AAA. Et GO ! »).
Mode : normal (aucune mention de Sam). État : voir §5, tenu à chaque lot.**

Références : l'analyse du même jour (réponse de session : ce que contient Overture « base », sonde sur Toulon, Hyères, Paris 15ᵉ,
Saint-Lô), [GRAPHICS-PIPELINE](GRAPHICS-PIPELINE.md) (C6b, la passe des maillages du décor ; `shadeLite`),
[PLAN-J8-BATIMENTS](PLAN-J8-BATIMENTS.md) (le mobilier des cellules « rue »), [VERIFICATION-FORMELLE](VERIFICATION-FORMELLE.md).

---

## 1. Pourquoi, et ce qui existe

Au ras du sol (drone, hélicoptère, approche, piéton), les parcelles ne sont séparées par rien : pas un mur de jardin, pas une
clôture, pas une haie, et les piscines, premier marqueur des quartiers pavillonnaires du Sud vu d'avion, sont écartées du masque
d'eau (`water-mask.ts`, `swimming_pool`). Le schéma OpenMapTiles d'OpenFreeMap ne porte pas ces objets ; **Overture « base »**,
que le worker du décor lit déjà pour les éoliennes et les pylônes (`turbines.ts`, `mvt-layer.ts infrastructureTile`, z 13, release
la plus récente qui répond), les porte avec les balises OSM d'origine (`source_tags` : `height`, `material`, `fence_type`, `wall`).

Sonde du 19 déc. (release 2026-10-21, une tuile z 13 ≈ 4,9 × 3,6 km) : Hyères résidentiel 808 clôtures, 237 murs, 137 murs de
soutènement, 53 haies, 1 041 piscines ; Paris 15ᵉ 399 / 266 / 106 / 70 ; Toulon Mourillon 28 / 17 / 12 / 0 et 1 030 piscines ;
Saint-Lô 30 clôtures et 112 haies pour un bocage qui en compte des milliers. **OSM est inégal** : ce plan rend fidèlement ce qui est
cartographié ; le complément plausible (cadastre, LiDAR) est un lot ultérieur (§4).

## 2. Les décisions de conception

| Sujet | Choix | Raison |
|---|---|---|
| Source | Overture `base.pmtiles`, couche `infrastructure` (sous-type `barrier`) et couche `water` (`swimming_pool`), déjà téléchargée et déjà dans les zones hors ligne (`overtureBaseZoneUrl`) | aucune requête nouvelle, aucune source nouvelle à créditer (ODbL d'OSM via Overture, déjà crédité) |
| Lecture | décodées dans la même lecture que les éoliennes, **seulement pour les tuiles à portée du détail** (≤ `BARRIER_REACH_M` du centre) ; cache décodé séparé, borné | les tuiles à 15 km ne gardent pas des milliers de lignes |
| Où on les dessine | la scène du décor (worker), comme les éoliennes, pylônes et pièces peintes des ponts : des triangles étiquetés après eux dans `packScenery`, dessinés par `meshVs`/`meshFs` dans la visibilité, ombrés par `shadeLite` | réutilise la passe, la carte d'ombre, l'identité, le mouvement ; aucun pipeline ni liaison nouvelle |
| Portée | 900 m × `reach` (mode standard), 1 300 m × `reach` (haut) ; les plus proches d'abord ; plafond de segments et budget d'octets de la scène | un mur de 1,8 m sous un pixel au-delà ; coût borné |
| Sol | chaque sommet sur le sol de la scène (`heightNow`/`height` : IGN, swisstopo, 3DEP ou Terrarium + géoïde, WGS84), une jupe de 0,6 m sous le sol | pas de mur qui flotte ni de jour sous un mur en pente |
| Murs | prisme épais (0,2–0,5 m ; rempart 2 m) avec chaperon ; matériaux : enduit, pierre, pierre sèche, brique, béton, parpaing | les balises `material`, `wall` |
| Clôtures | panneau mince + poteaux ; motif procédural dans `meshShade` : grillage, barreaux, planches, panneau plein ; ajouré → couverture tramée (comme les conducteurs) quand le motif passe sous le pixel ; **ajourées exclues de la carte d'ombre** | un grillage ne fait pas une ombre pleine |
| Haies | volume de 0,9 m d'épaisseur, sommet irrégulier (±14 % tous les 1,2 m) et plus étroit (0,72×), feuillage vert et bruit | une haie taillée n'est pas un mur vert |
| Soutènement | du sol le plus bas des deux côtés au plus haut + 0,3 m, ou `height` | il tient une marche du relief |
| Piscines | bassin triangulé (earcut) au sol le plus haut de son contour + 3 cm (un bassin ne s'enfonce pas sous le relief lu) + margelle claire de 0,35 m et son côté jusqu'au sol le plus bas − 0,3 m ; eau turquoise, Fresnel et reflet du Soleil, caustiques ; décalage de profondeur vers la caméra (comme une décalcomanie) | un bassin plat, lisible d'avion comme au sol |
| Identité | `SurfaceKind` « barrier » et « pool » (le scanner, `surfaceAt`) | une clôture n'est pas une éolienne |
| Réglage | aucun nouveau : suit le décor (`earthScenery`) et son mode | règle des réglages : pas de case de plus sans besoin |

## 3. Les lots

| Lot | Contenu | Preuve |
|---|---|---|
| **CP0** | `src/system/barriers.ts` : décodage (classes, balises, défauts de hauteur/épaisseur/matériau), géométrie des murs, clôtures, haies, soutènements, remparts ; piscines (bassin + margelle) ; pur | `tests/barriers.test.ts` |
| **CP1** | le worker du décor : lecture à portée, sol, tri par distance, budget, comptes (`barriers`, `pools`, `detailTriangles`, `barrierReachM`) ; levier de mesure `renderer.barriersOn` ; `packScenery` : étiquettes `BARRIER_TAG` / `POOL_TAG` | tests de `packScenery`, `tsc` |
| **CP2** | le rendu : `meshVs` (coordonnées du motif, décalage des piscines), `meshShade` (motifs, trame), `meshShadowVs` (clôtures ajourées hors ombre), `shadeLite` (matériaux, haie, eau de piscine) | `check-wgsl`, captures |
| **CP3** | l'identité (`surface-id.ts`, scanner), `__bh` (comptes du décor), docs (GRAPHICS-PIPELINE, BH-API) | tests `surface-id` |
| **CP4** | e2e `barriers-pools` : Hyères résidentiel à 70 m et 12 m, Passy à 70 m, jour ; comptes > 0, captures sans → avec → sans (A/A), pixels changés hors du bruit A/A ; intervalle d'image indicatif (le coût GPU par passe reste à mesurer) | e2e + mesure |
| **CP5** | contact : les solides des barrières (`barrier-solids.ts`, une grille de 8 m) dans `scenery-contact` — capsule du piéton, prismes du drone, fil de diagnostic ; portails : les points `gate`/`entrance`… d'Overture coupent leur ligne (`cutAtGates`), piliers et vantail(s) ouverts à 70° (`gateMesh`) ; nuit : 35 % des piscines éclairées (étiquette `POOL_WATER_LIT`, `bldE` turquoise dans `shadeLite`) | tests `barriers`, e2e `barriers-cp5-cp6` (contact avec/sans, nuit avec/sans/A-A) |
| **CP6** | complément plausible : les limites des parcelles bâties du cadastre (PCI Etalab, z 16) là où OSM ne trace rien à moins de 1,5 m, à moins de 500 m de la scène ; style régional (`plausible-barriers.ts`) ; levier `barriersPlausibleOn` ; crédit DGFiP | tests `barriers`, e2e `barriers-cp5-cp6` (tout / OSM seul / rien, coût) |
| CP7 (reporté) | haies du LiDAR (MNH) dans le bocage ; cellules « rue » et couche lointaine | voir §5 |

## 4. Hors de ce plan (pour plus tard)

Le mobilier réel (bancs, bornes, abribus, arbres isolés d'OSM, lampadaires et feux réels là où ils sont complets), les terrains de
sport, aires de jeux, cimetières, serres : même source, même chemin ; à proposer à Sam après CP4.

## 5. Où en est chaque lot

| Lot | État |
|---|---|
| CP0 | fait (19 déc.) — `barriers.ts`, 10 tests (`tests/barriers.test.ts`) |
| CP1 | fait (19 déc.) — worker, `packScenery` (liste `details`), comptes `stats()`, levier `barriersOn` |
| CP2 | fait (19 déc.) — `meshVs`/`meshShade`/`meshShadowVs`, `barrierLook` dans `shadeLite` ; `check-wgsl` 108/108 |
| CP3 | fait (19 déc.) — `SurfaceKind` `barrier`/`pool` ; le scanner les colore encore en « éolienne » (couleur à lui donner) |
| CP4 | fait (19 déc.) — e2e `barriers-pools` vert (M1 Max headless) ; comptes et pixels changés hors bruit dans [GRAPHICS-PIPELINE](GRAPHICS-PIPELINE.md) ; coût mesuré depuis sur kerr-mini (voir CP6) |
| CP5 | fait (19 déc., branche `feat/clotures-cp5-cp6`) — portails, solides (piéton et drone), piscines éclairées la nuit. **Le scanner ne colore pas encore les barrières à part** : son identification GPU (`scanner.wgsl`) ne lit que le code raster et l'identifiant, sans la feuille du maillage ; il faudrait un canal de plus (reporté, noté dans GRAPHICS-PIPELINE) |
| CP6 | fait (19 déc.) — cadastre Etalab, portée 500 m (700 m mesurés trop chers sur kerr-mini : +0,56 ms de visibilité raster), pas des haies 2 m. e2e `barriers-cp5-cp6` et `barriers-pools` verts sur kerr-mini ; visibilité raster +0,6 ms (OSM), +0,18–0,29 ms (cadastre) ; détail : [GRAPHICS-PIPELINE](GRAPHICS-PIPELINE.md) et le carnet des réglages |
| CP7 | reporté : **haies du LiDAR** (le MNH ne distingue pas une haie d'un alignement d'arbres déjà planté par la végétation ; à reprendre avec une règle de forme, décision de Sam) ; **cellules « rue » et couche lointaine** non faites : au-delà de 500 m un mur de jardin fait moins de 3 pixels — coût sans image |

Constats de CP4 à reprendre : le grillage vu de loin reste une bande verte pointillée (couverture 0,12) ; à 12 m, l'arbre proche
et les lampadaires changent d'une reconstruction de la scène à l'autre sans clôtures (bruit A/A de 4,4 % des pixels, hors de ce
plan : stabilité du décor à signaler).
