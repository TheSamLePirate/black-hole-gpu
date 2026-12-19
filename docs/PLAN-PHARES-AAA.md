# PLAN-PHARES-AAA — les phares du monde

> **Mode : speed** (décision de Sam, 19 déc. 2026) — contrôles rapides par lot (unitaires, `tsc`, Biome, `check-wgsl`,
> `pipeline-inventory --check`), **un gros e2e en fin de plan** (PH8). Rien d'affirmé sans preuve : un lot non mesuré est
> écrit « non mesuré ».
> Branche `feat/phares-aaa`, worktree `../black-hole-gpu-phares` (Sam : « tu travailleras dans un worktree »).
> Analyse de départ : [ANALYSE-PHARES-2026-12-19](ANALYSE-PHARES-2026-12-19.md).

## 1. Décisions de Sam (19 déc. 2026)

| # | Question | Décision |
|---|---|---|
| 1 | Périmètre | **Seulement les phares** (les tours) ; pas les feux sans tour ni les bouées |
| 2 | Licence | **Base fusionnée livrée sous ODbL**, comme les grues |
| 3 | Phase des feux | **La même** pour tous : tirée de l'identifiant, sur l'horloge du jeu (la salle voit le même éclat) |
| 4 | Phares patrimoniaux | **Tous** ceux proposés : Cordouan, Ar-Men, la Jument, le Créac'h, Eckmühl, la tour d'Hercule, Bell Rock, Fastnet, Eddystone, Hook Head |
| 5 | Mode | **speed** |
| 6 | Pinceaux dans l'air | **Allumés** par défaut |

## 2. Architecture (rappel de l'analyse §5, ajustée à la lecture du code)

- **Données** : `scripts/build-lighthouses.ts` → `assets/lighthouses/v1/` en tuiles de 5° (comme `assets/runways/v1`), servies
  par `server.ts` (`/lighthouses/*`) et copiées par `build-pages.ts`. Sources figées dans `assets/lighthouses/sources/`
  (OSM filtré, Wikidata compact) : la reconstruction est hors ligne ; `--refresh` relance Overpass (bandes de 30°) et SPARQL.
- **Le feu** (`src/world/lighthouses/`) : `character.ts` (rythme → allumé/éteint, optique tournante), `range.ts` (Allard,
  portée géographique), `tiles.ts` (chargement, index, requête). Le monde possède la donnée ; le rendu la lit.
- **Les halos** : une seconde instance de la passe des lampes (`traffic/light-renderer.ts`), au flux photométrique des points
  du ciel (`system/sky-photometry.ts` : magnitude, `pointGain`) : visibles la nuit, effacés le jour par l'exposition.
- **Les tours** : maillages faits par le jeu (`ship.setDynamicMesh`, matériaux 90 peinture, 158 vitrage, 159 métal, 91 lampe),
  instances de la passe des appareils comme les structures des feux d'approche ; l'optique, une instance à part tournée.
- **Les pinceaux** : passe additive dédiée, 4 phares au plus, hors historiques temporels.

## 3. Lots

| Lot | Contenu | État |
|---|---|---|
| PH0 | Extraction OSM + Wikidata, fusion, tuiles, statistiques, licence | fait (19 déc.) |
| PH1 | Rythmes, secteurs, portées (unitaires, témoins) | fait (19 déc.) |
| PH2 | Couche du monde : tuiles, réglages, `__bh.lighthouses`, TARS, graphe, explorateur | fait sauf l'explorateur (19 déc.) |
| PH3 | Halos de nuit | codé, non vu, non mesuré (19 déc.) |
| PH4 | Tours par profils, optique tournante | à faire |
| PH5 | Pinceaux | à faire |
| PH6 | Phares patrimoniaux | à faire |
| PH7 | Fiche, scanner, carte, école | à faire |
| PH8 | Gros e2e de fin, coûts sur les deux machines | à faire |

## 4. Journal du plan

(les lots s'ajoutent ici, datés en UTC)

### 2026-12-19 — PH0 à PH3 (mode speed, branche `feat/phares-aaa`)

- **PH0, la base** : `scripts/build-lighthouses.ts` télécharge (`--refresh` : Overpass par bandes de 30° de longitude, Wikidata
  SPARQL groupé, nœuds de feux OSM), gèle les sources dans `assets/lighthouses/sources/` et fusionne dans l'ordre : l'étiquette
  `wikidata` d'OSM, l'identifiant OSM porté par Wikidata, le plus proche à 250 m, puis Wikidata seul (les démolis écartés). Un
  phare sans feu prend celui d'un nœud de feu à moins de 80 m. Sortie : `assets/lighthouses/v1/`, 611 tuiles de 5°, `index.json`,
  `names.json`, `report.json` (ODbL, comme les grues).
  - **Rapport** : 19 977 phares, dont 11 904 allumés, 347 hors service et 7 726 sans feu connu.
  - **Origine des feux** : 6 748 viennent d'OSM, plus 785 récupérés sur des nœuds de feux voisins. 2 495 phares ont des
    secteurs.
  - **Rapprochement avec Wikidata** : 3 792 par étiquette, 66 par identifiant OSM, 1 270 par proximité et 4 480 présents
    seulement dans Wikidata.
  - **Rythmes non lus** : 4 dans OSM et 55 dans Wikidata. 705 phares ont une période supposée.
- **PH1, le feu** :
  - `src/world/lighthouses/character.ts` lit la notation AIS/IALA (Fl, LFl, Q, VQ, UQ, IQ, Iso, Oc, Mo, FFl, Al., les
    composites et la notation espagnole « L x oc y »). Une séquence OSM n'est retenue que si elle tombe à 5 % de la période.
    La phase est stable, tirée de l'identifiant (décision 3).
  - Une optique tournante est lue au relèvement de l'observateur.
  - `range.ts` calcule les portées : loi d'Allard (E_t = 2·10⁻⁷ lx), portée géographique réfractée (k = 0,13) et magnitude.
  - `lamps.ts` calcule les feux de l'image : le secteur vu depuis la mer, le cap de l'horizon et la brume du jour.
  - **Tests** : 39 unitaires. Quatre témoins positifs ont été injectés puis retirés : le décalage tournant, la décimale
    espagnole, le secteur sans +180° et le cap de l'horizon.
- **PH2, la couche** :
  - **Réglages** : Paramètres › Jeu › Phares (`lighthouses`, `lighthouseBeams`, allumés par défaut), en français et en
    anglais.
  - **Accès et outils** : la route `/lighthouses/*` et la copie Pages. `__bh.lighthouses` est le même objet que l'outil
    TARS `lighthouses` (groupe *world* : state, near, info, find, look). Le contrôleur est enregistré au graphe de
    complétude.
  - **Documentation** : BH-API, TARS et systèmes (83 outils).
  - **Reste à faire** : un explorateur propre aux phares.
- **PH3, les halos** : passe `lighthouse lamps`, une seconde instance de `TrafficLightRenderer`.
  - **Calcul** : feux physiques, du lux en unités de scène (`luxUnit` × `pointGain()`). La marge d'occultation a été
    ajoutée au shader commun.
  - **Documentation** : GRAPHICS-PIPELINE, annexe régénérée.
  - **Non vu à l'écran, non mesuré.**
- **Vérifié** : tsc, Biome des fichiers touchés, `check-wgsl` (108/108), `pipeline-inventory --check` et `proof-map --check`.
  Les tests unitaires de garde passent (212). `check-proofs` ne tombe que sur les trois mutations déjà en échec sur main
  (combat, rooms, vessels).
- **Ouvert** : la convention des secteurs OSM (« depuis la mer ») est supposée, à vérifier sur des phares réels. Aucun e2e
  n'a été lancé.
