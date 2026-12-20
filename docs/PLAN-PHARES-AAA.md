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
| PH3 | Halos de nuit | vu (e2e `phares-nuit`), non mesuré (19 déc.) |
| PH4 | Tours par profils (l'optique retirée : vitrage opaque) | vu de jour, non mesuré (19 déc.) |
| PH5 | Pinceaux, feux éteints le jour | vu de nuit, au brouillard et de jour ; non mesuré (19 déc.) |
| PH6 | Phares patrimoniaux | les dix modélisés d'après leurs sources, vus de jour ; non mesuré (19 déc.) |
| PH7 | Fiche, scanner, carte (l'exercice d'école retiré par Sam, 19 déc.) | faits (19 déc.), non mesurés |
| PH8 | Gros e2e de fin, coûts sur les deux machines | fait (19 déc. : `phares-nuit` 51/51 avec fenêtre ; coûts mesurés, journal) |
| PH9 | Les feux se reflètent sur la mer, selon la météo (demande de Sam, 19 déc.) | fait ; sur les vraies vagues FFT le 20 déc. (vu en e2e, coût sous le bruit sur kerr-mini) |

### À faire (todo)

| # | Contenu | Origine | État |
|---|---|---|---|
| T1 | **Le pinceau qui balaie l'eau l'éclaire** : quand le faisceau pointe ailleurs que vers l'œil, la mer qu'il traverse près de la tour reste noire. Éclairer la surface sous le pinceau (le cône de la lampe sur la mer, l'intensité selon l'angle à l'axe du faisceau tournant, la brume), en lisant les mêmes vagues que les reflets. Lot à part : plafond de coût à écrire avant (règle 1), A/B sur kerr-mini | Sam, 20 déc. 2026 | à faire |
| T2 | Retirer le dessin entier des pinceaux (`renderer.lighthouseBeamsHalf = false`, l'ancien chemin ; l'image au même instant ne montre aucune différence) | règle 2, 20 déc. | à faire |
| T3 | Les coûts des reflets et de la demi-résolution sur le M1 Max | 20 déc. | non mesuré |
| T4 | Les brisants du plateau de Cordouan perdus avec le correctif de la mer (hauts-fonds OSM `seamark`) | 19 déc. | à faire |
| T5 | Un explorateur propre aux phares (PH2) | 19 déc. | à faire |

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
- **Correction (19 déc., soir)** : l'e2e `phares-nuit` a trouvé Le Créac'h deux fois, en nœud et en bâtiment. La base les fusionne
  désormais (voir PH4).

### 2026-12-19 — PH3 vu, PH4 (mode speed)

- **PH3 vu de nuit** (e2e `phares-nuit`, agent, ce Mac headless, ciel clair, 22 h 30 UTC, commit e1c37270f) :
  - **De près** (658 m) : le halo du Créac'h est net, avec un cœur de 6 à 8 px et une lueur d'environ 40 px, sans disque brûlé.
  - **À 15 km** : un seul point de 2 à 3 px en 8 images prises à 1,2 s d'intervalle. C'est cohérent avec des éclats brefs
    (Fl(2) 10 s) et un halo de 5 px qui garde son énergie. La finesse temporelle sera vérifiée au gros e2e.
  - **Erreurs** : aucune erreur de console.
  - **Captures** : `docs/progress/phares/ph3-*.png`.
- **Doublons retirés de la base** :
  - **OSM** : un phare tracé deux fois (nœud du feu et bâtiment de la tour, à moins de 60 m, même élément Wikidata ou même
    rythme) est fusionné : 576 cas.
  - **Wikidata** : un élément resté seul à moins de 60 m d'un phare déjà présent est écarté (tour reconstruite, un élément par
    tour) : 404 cas.
  - **Base** : 19 015 phares, dont 11 589 allumés.
  - **Garde** : un test vérifie toutes les tuiles livrées. Avant le correctif, il voyait 22 doublons.
- **PH4, les tours** :
  - **Profil** (`src/world/lighthouses/tower.ts`) : la lanterne est posée à la hauteur focale au-dessus du sol lu. Si cette
    hauteur tombe sous le relief, la tour garde sa propre hauteur et sa lampe y est déplacée. Le reste vient des sources quand
    elles le donnent :
    - la forme (ronde, octogonale, carrée, pyramidale, treillis, colonne) ;
    - les couleurs et le motif (bandes horizontales, rayures verticales), lus dans les champs OSM ou dans les mots de la
      description ;
    - sans rien de connu : une tour blanche de 14 m, ou de pierre si elle est dite maçonnée.
  - **Maillage** : soubassement, fût, encorbellement, galerie et garde-corps, chambre de veille, montants de la lanterne (sans
    vitrage, pour que l'optique se voie), toit, boule et paratonnerre.
  - **Optique** : un tambour d'une lentille par éclat, tourné par `beamAzimuths` (le panneau fait face au relèvement à l'instant
    où `lightAt` montre l'éclat). Un feu fixe ou à occultations a une ceinture de 8 panneaux.
  - **Contrôleur** : `lighthouseTowers` dessine les 3 tours les plus proches à moins de 6 km et 2 optiques à moins de 1,5 km.
  - **Tests** : 8 unitaires. Le témoin positif du sens de rotation est vu.
- **Non fait** : tours non vues à l'écran, coût non mesuré.

- **Ouvert** : la convention des secteurs OSM (« depuis la mer ») est supposée, à vérifier sur des phares réels. Aucun e2e
  n'a été lancé.

### 2026-12-19 — PH5, les pinceaux (mode speed)

- **Modèle** : la lumière d'une optique tournante, diffusée une fois par la brume vers l'œil, avec σ = 3,912/V, une fonction de
  phase de Henyey-Greenstein (g = 0,6) et la transmission de la lanterne au point puis du point à l'œil.
  - **Forme** : chaque pinceau est un faisceau horizontal gaussien. Sa largeur est la part de l'éclat dans le tour, sa hauteur
    ±2,5°, et il est orienté par `beamAzimuths`, le même calcul que l'optique et que `lightAt`. Il n'existe que là où le
    secteur montre le feu.
  - **Intégrale** : 8 échantillons équiangulaires par pinceau et par pixel, pris dans le plan horizontal de la lanterne sur
    ±3 largeurs de l'axe, donc sans bruit.
  - **Sélection** : les optiques tournantes des 4 phares vus les plus brillants à moins de 40 km, 12 pinceaux au plus.
  - **Unités** : cd/m² convertis par `luxUnit` puis par la pré-exposition.
- **Code** :
  - `src/world/lighthouses/beams.ts` contient `lighthouseBeams` et la référence CPU `beamRadiance` ;
  - `src/shaders/lighthouse-beams.wgsl` en est le miroir exact ;
  - `beam-renderer.ts` porte la passe `lighthouse beams`, placée après `lighthouse lamps` ;
  - le réglage `lighthouseBeams` (allumé par défaut) et `state().beamsDrawn`.
- **Preuves** :
  - 6 unitaires. L'intégrale suit une intégration brute de 200 000 pas à 2 % près, dans quatre géométries.
  - Rien n'apparaît derrière le pinceau, au-dessus de lui ni au-delà de la profondeur.
  - Plus la brume est épaisse, plus le pinceau est vif de près et terne de loin.
  - Le témoin positif est vu (jacobien faussé).
  - `check-wgsl` 109/109, `pipeline-inventory` à jour.
- **Limites** : ombre du relief sur le pinceau, courbure de la Terre au-delà de 40 km. **Coût non mesuré.**

### 2026-12-19 — PH5 vu : trois défauts corrigés, les feux éteints le jour (mode speed)

- **Vu** par trois lancements de l'e2e `phares-nuit` (`PH_PARTS=ph5,ph4`, M1 Max, sans fenêtre), captures dans
  `docs/progress/phares/ph5-*.png` et `ph4-*.png`.
- **Coin noir coupant le pinceau tourné vers l'œil** : la paramétrisation équiangulaire horizontale était mal conditionnée en
  f32. L'intégrale se fait désormais en trois temps : la fenêtre angulaire ±3σh vue de la lanterne donne un tronçon du rayon
  (une borne à ±90° est le bout du rayon) ; la fenêtre en hauteur ±3σv, une inégalité du second degré (`heightStretches`),
  en garde 0, 1 ou 2 morceaux ; 8 échantillons équiangulaires en 3D autour de la lanterne s'y répartissent, le profil lu à
  l'azimut et à l'élévation vrais. Disparu à l'image ; la référence suit l'intégration brute à 2 % dans six géométries
  (10 % quand le rayon passe par la source).
- **Blocs et coupure le long de l'horizon** : la profondeur de la scène, grossière au loin sur une mer courbe, arrêtait le
  rayon. Un plan de mer analytique est posé sous chaque lanterne (hauteur focale) ; la profondeur n'arrête le rayon que si ce
  qu'elle touche dépasse ce plan de 3 m + 0,3 % de la distance et de la moitié de la hauteur de l'œil au-dessus du plan ;
  lecture bilinéaire, la plus proche aux contours. La règle « 0,9 × la mer » essayée avant a échoué. Les blocs ont disparu ;
  une fine ligne pointillée reste sous le bord du pinceau, visible seulement image éclaircie ×5.
- **Lanterne ouverte, toit flottant** : le verre des appareils (matériau 158) est dessiné clair. Le vitrage est une peinture
  opaque (matériau 90, `GLAZING`) et l'optique, qu'on ne verrait plus, n'est plus dessinée.
- **Feux allumés de jour** : feux et pinceaux s'éteignent quand le soleil est à plus de 0,5° sur l'horizon de l'œil
  (`altitudeAt`, revu chaque seconde). `state()` donne `sunAlt` (18° à midi, −57° à 22 h 30 à Ouessant ; 0 feu, 0 pinceau le
  jour, 3 tours).
- **Visibilité en caméra libre** : `weatherNow` y est nul ; la visibilité est lue par `weatherHere` (brouillard de 4 km :
  5 feux, 7 pinceaux, contre 21 et 12 par temps clair).
- **e2e** : l'attente de la tour de jour attend désormais les tuiles de relief demandées après `look` (60 s au plus,
  échec qui dit ce qui manque).
- **Limites** : au brouillard de 4 km, le pinceau reste fin, sans halo de diffusion multiple autour (diffusion simple
  seulement) ; la scène de nuit sans lune y est noire. Coût des pinceaux et des tours **non mesuré** (PH8).

### 2026-12-19 — PH6, les dix phares patrimoniaux (mode speed)

- **Sources** : une recherche documentaire (19 déc.) a réuni pour chacun ses cotes et leur source — Stevenson (*Account of the Bell
  Rock Light-House*, 1824) pour Bell Rock, les cotes du projet de Douglass (*Lifeboat Journal* 1882, EB 1911) pour Eddystone,
  Mérimée / DRAC pour Ar-Men, la Jument, le Créac'h et Eckmühl, le Concello da Coruña et une étude MDPI (2023) pour la tour
  d'Hercule, Irish Lights et le NIAH pour Fastnet et Hook Head, le livret officiel et l'AFGC pour Cordouan. Une cote non publiée est
  mesurée sur la photographie principale de l'article, rapportée à une cote connue (±15 %), et dite « est. » dans le code.
- **Code** :
  - `src/world/lighthouses/heritage-mesh.ts` : une tour décrite pièce par pièce — tronçons de fût (ronds, octogonaux, carrés ; droits
    ou concaves), récif, corbeaux, galeries et garde-corps colorés, rangées de fenêtres, colonnes, dômes, rampe d'une tour carrée,
    maisons, héliport ; une pièce peut être décalée de l'axe (tourelles, moignons, crête). Mêmes sommets, matériaux et repère que
    les tours génériques (tower.ts).
  - `src/world/lighthouses/heritage.ts` : les dix, reconnus par leur élément Wikidata (`w` de la base) ; le pied posé à la hauteur
    que disent les sources (un rocher, la plate-forme d'Hercule à 57 m) ou sur le relief lu ; la lampe à la lanterne.
  - Contrôleur : une tour patrimoniale dessinée jusqu'à 20 km ; une tour générique à moins de 250 m d'elle ne l'est pas (la fiche
    Wikidata de l'ancien Fastnet faisait une tour blanche à côté du moignon modélisé) ; sous elle, les bâtiments du jeu masqués
    (`towerMaskRing`, joints aux masques SIG dans `main.ts`).
  - `__bh.lighthouses.heritage()`, `state().heritage`, `state().masks`, la fiche (`heritage: { year, sources }`, sa hauteur celle
    du modèle — la base donnait 1 m à la tour d'Hercule), l'action TARS `heritage`.
- **Vu** (e2e `phares-nuit` `PH_PARTS=ph6`, M1 Max sans fenêtre, quatre passages) : les dix dessinés, posés, lanterne en place ;
  le Créac'h à bandes, Ar-Men noir puis blanc, la Jument octogonale à lanterne rouge, Eckmühl à corniche à échauguettes, Hook Head
  à deux bandes, Eddystone et le moignon de Smeaton, Fastnet et le moignon de 1854, Bell Rock concave à pied brun, la tour
  d'Hercule et sa bande en spirale.
- **Défauts trouvés et corrigés** :
  - Bell Rock caché dans un bloc : le bâtiment OSM du phare, extrudé. Les tours patrimoniales masquent les bâtiments sous leur
    pied ; Bell Rock se voit de près (`maskedBuildings()` near 1, far 1). Pas les tours génériques : un masque changé redemande la
    scène proche, un vol côtier la redemanderait à chaque phare.
  - Le récif d'Hercule à l'envers (son sommet sous l'eau) : retiré, et un récif au sommet immergé fait d'une seule pente.
  - La tour générique en trop à Fastnet (ci-dessus).
- **Preuves** : 8 unitaires (`tests/lighthouses-heritage.test.ts`) — les dix trouvés une fois dans la base ; budget (1 400 à
  4 800 triangles, sous 15 000) ; hauteur ; lanterne et focale des sources (à 7 m près, la marée et les estimations) ; Bell Rock au
  diamètre de Stevenson à 1 % (témoin : un rayon déplacé vu) ; les bandes ; le corps carré d'Hercule et sa rampe ; le masque
  (témoin : un anneau trop petit le manque) ; un phare hors liste garde la tour générique.
- **Limites** : la crête du Fastnet reste un bloc anguleux ; les annexes ne sont pas modélisées (sauf les abris d'Ar-Men ; en France
  les bâtiments IGN les dessinent) ; la lanterne d'Hercule à 109 m au-dessus de la mer contre 106 m (sommet estimé) ; les vues par
  défaut à contre-jour l'après-midi d'hiver. **Coût non mesuré** (PH8).


### 2026-12-19 — PH7 (a), le scanner nomme les phares (mode speed)

- **Code** : `lighthouseMarks(view, settings)` (`src/controller/lighthouses.ts`) — les phares chargés à 40 km au plus et sous leur
  portée géographique (`geographicRange(focale, œil)` : un feu sous l'horizon n'est pas marqué), 16 au plus, la marque à la
  lanterne. `lighthouseLabel` : « nom · caractère portée » (`Phare du Créac'h · Fl(2) W 10s 32M`), la portée tue quand la base
  la suppose. Le scanner (⇧@) les étiquette en classe `lighthouse` (« PHARE », ton jaune pâle), préfixe `lh:` (`scanLabelClass`).
- **Preuves** : unitaires (`scanner-labels` : `lh:` → `lighthouse` ; `lighthouses-heritage` : l'étiquette du Créac'h). Non vu en
  jeu (l'e2e de PH7 le regardera), non mesuré.

### 2026-12-19 — PH7 (b), la fiche du phare (mode speed)

- **Code** : `src/ui/lighthouse-card.ts` (pur) fait les lignes de la fiche depuis `info(id)` : le caractère en notation et en mots
  (« Fl(2) W 10s — à éclats, groupes de 2, blanc, toutes les 10 s »), la portée nominale en milles et en km (« inconnue » quand la base
  la suppose), la hauteur focale (« estimée » si elle l'est), la tour (sa hauteur, son année, « modélisée d'après ses sources » pour
  les dix), de l'œil (distance, feu tourné vers ici, portées géographique et lumineuse ce soir), les secteurs depuis le large (le masqué
  nommé), les sources de chaque donnée, les liens OSM et Wikidata, la licence. Le panneau SIG la montre par-dessus le reste
  (`showLighthouse`, `data-testid="gis-lighthouse"`), un bouton ⌖ « le regarder depuis la mer » (`look`). Elle s'ouvre : par un clic
  sur la tour dans la vue, panneau SIG ouvert (l'instance `lh:<id>` de la passe des appareils) ; par `__bh.lighthouses.card(id)` et
  l'action TARS `card` (le panneau ouvert). `state().card` dit laquelle est montrée.
- **Preuves** : 4 unitaires (`tests/lighthouses-card.test.ts`) — le caractère en mots ; le Créac'h (32 M = 59 km, 1863, liens) ; un
  feu à secteurs les liste, le masqué nommé ; témoins : un feu sans secteur n'en liste pas, un phare sans feu le dit, une portée
  inconnue n'est pas inventée. i18n : chaque texte a son français. Non vu en jeu (l'e2e de PH7), non mesuré.

### 2026-12-19 — PH7 (c), les phares sur l'Atlas (mode speed)

- **Code** : `src/ui/atlas-lighthouses.ts` — de loin, les ~20 000 en points (l'index des noms) ; sous 12° de large, la carte marine
  depuis les tuiles : chaque secteur en arc de sa couleur du côté du feu (relèvements depuis le large + 180°), ses limites en tirets,
  le secteur masqué gris, le feu tous azimuts en larme magenta, la tour allumée en point de sa couleur, l'éteinte grise ; sous 2,5°,
  le nom et « Fl(2) W 10s 32M ». Un clic à 8 px choisit un phare : la carte de l'Atlas, avec **Sa fiche** (le panneau SIG) et **Le
  regarder depuis la mer**. Le bouton **Phares** de l'Atlas les montre ou les cache. `docs/MAP.md`.
- **Preuves** : 4 unitaires (`tests/lighthouses-atlas.test.ts`, les vraies tuiles lues par `file://`) — l'arc du bon côté et dans le
  sens horaire, un tour entier quand a = b ; les tuiles d'une boîte, à travers l'antiméridien ; au large d'Ouessant, des feux, des
  secteurs, des noms, et le clic sur le Créac'h le choisit ; de loin, les points ; témoins : la couche éteinte ne dessine ni ne
  choisit rien, un clic en pleine mer ne choisit rien. Non vu en jeu, non mesuré (le dessin est sur le canevas de l'Atlas, hors
  de la frame du jeu).

### 2026-12-19 — PH7 clos : pas d'exercice d'école (décision de Sam)

- Sam, 19 déc. : « pas d'exercice école ». L'exercice « reconnaître un feu » prévu par l'analyse est retiré du plan, pas remis à
  plus tard. PH7 = le scanner, la fiche et l'Atlas, faits ci-dessus.

### 2026-12-19 — PH7 vu (e2e `phares-nuit` `PH_PARTS=ph7`, M1 Max sans fenêtre)

- **Vu, 11 vérifications sur 11** : de nuit, à 4 km du Créac'h, le scanner étiquette le Créac'h (« Fl(2) W 10s 32M ») et Nividic
  (`ph7-scanner.png`) ; `card(id)` ouvre la fiche (« Fl(2) », « 32 M (59 km) », le bouton ⌖), `card(null)` la ferme
  (`ph7-card.png`) ; de jour, un vrai clic sur la tour ouvre la fiche dès le premier essai (`ph7-click.png`, instance
  `lh:w282723238#0`).
- **Corrigé** : « État : allumé » à midi devient « en service » (le phare a un feu en service, il n'est pas allumé le jour) ;
  « Vu cette nuit jusqu'à » devient « Son feu vu, par cette visibilité, jusqu'à ».
- **Limites** : une étiquette de bâtiment du scanner peut chevaucher celle d'un phare (les étiquettes du scanner ne s'écartent
  pas : défaut du scanner, hors PH7) ; les étiquettes ne se lisent pas par `__bh` (le test lit leurs conditions, la capture
  montre le dessin) ; la page de test en anglais. L'Atlas n'est pas vu en jeu. Non mesuré.

### 2026-12-19 — PH8 : le gros e2e et les coûts (mode speed)

- **Gros e2e** : `phares-nuit`, toutes les parties, avec fenêtre sur ce Mac (décision de Sam : les e2e d'ici en headed) :
  **51/51 en 800 s**. L'attente « la côte » de la vue lointaine portée à 150 s (en headless, le relief chargeait encore à 60 s).
- **Coûts** (sonde nouvelle `tests/e2e/probes/phares-cost.e2e.test.ts` : leviers on/off/off/on, puis pinceaux off/on de nuit ;
  témoins : aucune passe des phares éteints, la passe des pinceaux seulement pinceaux allumés de nuit ; médiane `lastGpuMs`
  sur 90 images, les sommes du profileur ne servant pas sur Apple) :

  | Vue | kerr-mini on / off (ms) | pinceaux seuls | M1 Max on / off (ms) | pinceaux seuls |
  |---|---|---|---|---|
  | Créac'h, nuit, 3 km | 24,2–24,8 / 22,1–22,7 | +1,9 | 24,3–25,7 / 20,4–22,2 | +4,7 |
  | Créac'h, nuit, 15 km | 21,3 / 18,3–18,4 | +2,7 | 22,8–23,4 / 18,2–19,5 | +4,4 |
  | Créac'h, jour (tour) | 19,6–20,3 / 19,5–20,0 | — | trop bruité | — |
  | Cordouan, jour (tour) | 19,3–20,3 / 18,3–18,4 | +1,4 ? (non confirmé) | trop bruité | — |

  kerr-mini : run `20261219-220151-phares-cost`, plein écran, 864×486 ; M1 Max : avec fenêtre, 1350×876, thermique nominale
  avant. Données `docs/progress/phares/cost/phc-mini.json`, `phc-m1max.json`, captures de nuit en `.jpg`.
- **Lecture** : les lampes ne coûtent rien de mesurable (les 2,1 ms que le profileur leur prête sont une attribution) ; **les
  pinceaux coûtent 2–3 ms sur kerr-mini et ≈ 4,5 ms sur le M1 Max** (≈ 27 % des 16,7 ms) : le seul poste lourd du plan. Un lot
  d'optimisation (demi-résolution, moins d'échantillons, pinceaux bornés à l'écran) ne peut pas rendre plus que ces chiffres ;
  il est proposé à Sam, pas ouvert. Les tours de jour : sous le bruit sur le M1 Max, ≤ 1,4 ms non confirmé sur kerr-mini.

### 2026-12-19 — PH9 : les feux se reflètent sur la mer, selon la météo (mode speed, demande de Sam)

- **Fait** : la passe `lighthouse glints` (`src/world/lighthouses/glints.ts`, `glint-renderer.ts`,
  `src/shaders/lighthouse-glints.wgsl`), GRAPHICS-PIPELINE « Reflets sur la mer ». Chaque lampe visible (8 au plus, les plus
  brillantes ; rien pendant une éclipse) trace son chemin de scintillement : pentes de Cox et Munk selon le vent de la météo à
  10 m, Fresnel de l'eau, ombrage de Smith, brume. La mer est une sphère au rayon de Gauss, la terre et les navires l'arrêtent.
- **Météo** : le vent (`wxSpeed` en météo personnalisée, ou la météo réelle) élargit et atténue le chemin ; la visibilité
  l'éteint avec la lampe. `state().glints`, `.wind`.
- **Preuves** : 6 unitaires (`tests/lighthouses-glints.test.ts`, la référence CPU dont le shader est le miroir : chemin vers l'œil,
  pic entre le point miroir et l'horizon — physique : 1/μv au rasant, borné par Smith —, rien à 8° de côté, plus large au vent,
  éteint par la brume) ; `check-wgsl` 110/110 ; e2e `phares-nuit` partie `glints` (avec fenêtre) : calme 8 reflets, vent lu
  2 puis 15 m/s ; `glints-calm-*.png` montrent le chemin rouge et blanc, `glints-off.png` (levier
  `renderer.lighthouseGlintsOn`) aucun.
- **Au vent fort, non vu** : relancé avec trois vues par météo (vent 15 m/s, 7 reflets, vent lu) : aucun chemin visible sur
  `glints-windy-*.png` — les éclats blancs (toutes les 10 s) tombent hors des 1,4 s des vues, et le chemin rouge, six fois moins
  haut et plus large qu'au calme, passe sous le noir de l'image. Le modèle le veut (unitaires), l'image ne le montre pas encore.
- **Limites** : la mer sans les vagues du shader de l'eau (le chemin est lisse, statistique) ; la pluie n'agit que par la
  visibilité ; pas de reflet des pinceaux. **Coût non mesuré.**

### 2026-12-19 — La mer : les taches « comme des nuages » (accord de Sam, hors du périmètre des phares)

- **Cause** (analyse d'un agent, leviers un à un, témoins) : l'écume du déferlement. La houle de tempête du jour (Hs 7,4 m, prévision
  marine) sous un « beau temps » vent 0, sur une bathymétrie à ~100 m : des km² de « hauts-fonds » blanchis en nappe.
- **Corrigé** (`trace.wgsl` `seaShade`, `renderer.ts`) : (1) le déferlement tenu à 100 m + 20 Hs d'un rivage (nul au double) ;
  (2) l'écume intérieure en traînées derrière chaque front et en dentelle, moyenne ~0,35 au loin ; (3) **décision de la session
  (Sam : « à toi de trancher »)** : la mer des prévisions seulement en météo réelle, toute autre météo a la mer de son vent.
- **Vu** (sonde avec fenêtre, M1 Max, `docs/progress/phares/mer/`) : Ouessant en beau temps calme (Hs 0,01 m), la même tempête
  imposée en bandes près des roches, le témoin sans déferlement ; météo réelle : la prévision lue (7,43 m Ouessant, 4,62 m
  Cordouan). `check-wgsl` 110/110, `tsc`, tests de la mer 14/14.
- **Limite constatée** : sur le plateau de Cordouan, les vrais brisants du large sont perdus (le risque annoncé) ; les compenser
  demande les hauts-fonds connus (OSM `seamark`, roches découvrantes), non faits. Coût non mesuré. La scène J0 (10 juillet, hors de
  la fenêtre des prévisions) n'en dépend pas, non vérifié en e2e.

### 2026-12-20 — Les pinceaux en demi-résolution (demande de Sam, mode speed)

- **Plafond (règle 1)** : les pinceaux coûtaient +1,9 à +2,7 ms sur kerr-mini, +4,4 à +4,7 ms sur le M1 Max (PH8) ; ce lot ne peut pas
  rendre plus.
- **Fait** : calcul dans une image au quart des pixels (sa portée en alpha), puis `lighthouse beams: up` (`lighthouse-beams-up.wgsl`)
  l'ajoute en pleine résolution, pondéré par l'écart des profondeurs (contours nets). Levier `renderer.lighthouseBeamsHalf` ; sonde
  `phares-cost` `PHC_HALF_ONLY=1` et ses témoins.
- **Mesuré** (kerr-mini, run `20261220-004825-phc-half`, B A A B) : **−2,4 ms** à 3 km (23,9 contre 26,3 ms), **−1,5 ms** à 15 km :
  l'essentiel du coût des pinceaux rendu sur le mini. M1 Max non mesuré (Mac occupé par l'autre session).
- **Image** : comparaison au même instant (temps du jeu en pause) en file sur kerr-mini derrière le film de l'autre session — **pas
  encore vue**. **Retrait de l'ancien chemin** (le dessin entier) au lot suivant si l'image le confirme (règle 2).
- **Image vue** (20 déc., kerr-mini, run `20261220-010802-half-ab`, même instant en pause, `docs/progress/phares/half-ab/`) : demi et
  entier sans différence visible à 600 m et à 3 km. Le retrait du dessin entier (règle 2) reste à faire, au lot de retrait suivant.

### 2026-12-20 — Les reflets sur les vraies vagues, réalistes (demande de Sam, mode speed)

- **Demande** : « juste une tache blanche sur l'eau, pas une vraie réflexion », puis « visibles uniquement en face, très nets sur les
  bords ».
- **Fait** (`lighthouse-glints.wgsl`, `glint-renderer.ts`, `renderer.ts` `glintWaves()`) : là où le chemin statistique luit, la
  facette des vagues FFT de la mer au pixel (pentes des cascades au LOD de l'empreinte, variance non résolue et LEAN, comme le reflet du
  Soleil de `seaShade`) : le chemin se brise en éclats, l'eau sombre entre eux. Puis : seuil de lecture 1e-5 du blanc (1e-3 coupait
  le chemin en ellipse nette) ; pentes à queue lourde (Cox et Munk : 0,9 × 0,8σ² + 0,1 × 2,8σ², même variance), des éclats épars à
  l'écart ; un quart de la moyenne sous les éclats (le halo, la passe suivant le bloom). Levier `renderer.lighthouseGlintWaves`.
- **Preuves** : unitaires 7/7 (`peaked` : masse et variance de la gaussienne, queue × 10 à 3σ) ; `check-wgsl` 111/111 ; e2e
  `phares-nuit` partie `glints` (avec fenêtre) : `glints-waves-2.png` contre `glints-stat-2.png`, plus de bord net.
- **Coût mesuré** (kerr-mini, `PHC_GLINTS=1`) : **sous le bruit (≤ 0,5 ms)**, vagues comme passe entière. M1 Max non mesuré.
