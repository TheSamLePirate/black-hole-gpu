# Analyse — les phares du monde dans le jeu (19 décembre 2026)

> **Nature : analyse datée, rien n'est implémenté.** Demande de Sam (19 déc.) : « Ajoutons les phares du monde, y a-t-il
> des données publiques sur tous les phares du monde ? […] de manière AAA. Il y a déjà la fonctionnalité SIG pour les grues,
> on peut s'en inspirer. Commence par analyser. »
> Code lu au commit `acd245501`. Comptes de données relevés le 19 déc. 2026 vers 17:20 UTC (sources au §2). Le code fait foi ;
> les coûts de ce document sont des estimations, **aucun n'est mesuré**.

## 1. Réponse courte

**Oui, il existe des données publiques réutilisables, mais aucune liste mondiale complète et libre à la fois.** Les listes
officielles (NGA, UKHO, SHOM) sont soit des PDF, soit propriétaires. Deux sources libres couvrent ensemble l'essentiel des
phares (les tours), avec leur feu pour une bonne part :

- **Wikidata (CC0, sans condition)** : 11 601 lignes, soit **10 099 phares distincts** (correction du 19 déc., PH0 : la requête comptait une ligne par valeur multiple). Pour près des deux tiers, le **rythme du feu**, la **hauteur focale**
  et la **portée** sont renseignés.
- **OpenStreetMap / OpenSeaMap (ODbL, comme les grues)** : 15 498 objets `man_made=lighthouse`. Ce sont les positions les
  plus précises, avec les **secteurs colorés** (2 160 phares) et le rythme du feu (4 477 phares).

La fusion des deux, indexée par le tag `wikidata` d'OSM puis par proximité, donne une base mondiale estimée à
**~16–20 k phares** (non mesurée : la fusion n'est pas faite). Elle pourrait être livrée dans le jeu comme l'extrait des grues.
Pour les feux sans données, la **forme et les couleurs de la tour** se déduisent de profils, comme les grues. Il manque
souvent la forme de la tour (`seamark:landmark:colour` n'est présent que sur 341 phares OSM).

**Différence majeure avec les grues.** Les grues sont 349 objets regardés de près. Les phares sont ~16 k objets, et un phare
**se voit d'abord de loin, la nuit, par son feu**, jusqu'à 25–30 milles (46–56 km). Le chemin SIG des grues ne suffit pas : il
parcourt tous les objets à chaque image, dessine au plus 24 modèles dans 20 km, et la passe partage 40 instances en tout.
Le phare AAA est donc **deux objets** :

1. **un feu**, couche du monde mondiale, indexée et légère, visible à sa vraie portée ;
2. **une tour**, modèle 3D proche fait comme les grues (profils, GLB préparés, animation de l'optique).

## 2. Les sources (relevé du 19 déc. 2026)

| Source | Couverture | Comptes relevés | Champs utiles | Licence, redistribution | Verdict |
|---|---|---|---|---|---|
| **Wikidata** (Q39715 et sous-classes) | Monde, inégale | **11 601** phares ; rythme P1030 : **7 592** ; hauteur focale P2923 : **7 224** ; portée P2929 : **6 646** ; hauteur P2048 : **4 131** (SPARQL, 19 déc.) | Position, rythme (texte « Fl(2) W 10s »), focale, portée, hauteur, image Commons (P18), mise en service, statut | **CC0** : aucune condition | **Colonne vertébrale** des métadonnées |
| **OpenStreetMap `man_made=lighthouse`** | Monde, meilleure en Europe | **15 498** ; avec `seamark:light:character` : **4 477** ; `:range` : **3 710** ; secteurs `seamark:light:1:*` : **2 160** (`:1:colour`, 2 317) ; `seamark:light:sector_start` sans numéro : 20 ; `height` : **1 645** ; `seamark:landmark:colour` : **341** ; `colour` : 54 (Overpass `maps.vk.com`, 19 déc.) | Position précise (nœud ou contour), rythme, période, couleurs, **secteurs**, focale, portée, couleurs de la tour, nom, `wikidata` | **ODbL 1.0** : attribution, et partage à l'identique de la base dérivée. **C'est déjà le régime des grues** (KMZ livré, crédit dans la fiche) | **Positions et secteurs** |
| **OSM `seamark:type=light_major`** | Monde | non obtenu (Overpass a expiré deux fois) | Feux principaux, y compris ceux qui ne sont pas des tours | ODbL | À compter au PH0 |
| **NGA List of Lights** (Pub. 110–116, États-Unis) | Monde hors États-Unis | API `msi.nga.mil/api/publications/ngalol/lights-buoys` : **HTTP 503** (deux essais, 19 déc.) | Liste officielle complète, avec secteurs et rythmes ; structure des champs non vérifiée | Œuvre fédérale américaine, réputée dans le domaine public (non confirmé sur une page de la NGA) | **Complément à tester** au PH0 (corriger ou compléter les feux) |
| **USCG Light List** | Eaux américaines | non compté | PDF par volume, et **XML** (LLNR, position, rythme, hauteur, portée, structure, remarques) | Œuvre fédérale (17 U.S.C. §105) ; conditions NAVCEN non vérifiées | Complément pour les États-Unis |
| ARLHS World List of Lights, EMODnet « lighthouses » (dérivé d'ARLHS), Lighthouse Directory (Rowlett, ~20 700 phares, chiffre non vérifié) | Monde | — | Très complets, patrimoine | **Propriétaires** : permission écrite requise | **Exclus** du paquet ; consultation seulement |
| Admiralty List of Lights (UKHO), Livre des feux (SHOM) | Monde / France | — | Référence officielle | Propriétaires | Exclus |
| data.gouv.fr « Signalisation et surveillance des côtes » (UBO) | Finistère seulement | — | Schéma non lu | Licence Ouverte 2.0 | Témoin local possible |
| GeoNames `LTHSE`, data.gov.au (feux côtiers australiens), Irish Lights | Partielles | non comptés | Position, nom | CC BY (à vérifier) | Plus tard, si un trou le justifie |

**Lecture des chiffres.** Wikidata est plus riche en caractéristiques du feu que les tags OSM des tours (7 592 rythmes contre
4 477). OSM est seul à porter les **secteurs**, qui sont un élément visuel majeur (le feu blanc dans la passe, rouge et vert
sur les bords). Le format des secteurs y est numéroté (`seamark:light:1:sector_start`…), comme dans les listes officielles.
Le sens des relèvements est discuté sur le wiki OSM. La convention des listes officielles est de donner les relèvements
**depuis le large, vers le feu**. Elle est à vérifier au PH0 sur des phares connus (les témoins du §6).

**Licence dans le jeu.** La fiche garde la provenance de chaque champ (« OSM nœud n », « Wikidata Q… »), comme celle des grues.
Le crédit ODbL va dans la fiche, la page des crédits et `docs/ASSETS.md`. L'extrait fusionné est une base dérivée d'OSM : il
reste sous ODbL et se publie avec son script de reconstruction, comme `osm-tower-cranes.json`.

## 3. Ce que le jeu a déjà (lecture du code)

| Besoin du phare | Existant | Réutilisable tel quel ? |
|---|---|---|
| Extrait de données figé, script, KMZ, crédit | `scripts/build-gis-cranes.ts` (Overpass `--refresh`, `assets/gis-samples/osm-tower-cranes.json`, profils `scripts/lib/gis-crane-profiles.ts`, GLB procéduraux `gis-crane-model.ts`/`gis-crane-showcase.ts`), [PLAN-GIS-VIEWER-AAA §11](PLAN-GIS-VIEWER-AAA.md) | **La méthode, oui.** Le format KMZ de placemarks, non, à 16 k objets (ci-dessous) |
| Modèle 3D animé à sa place | `gis/models3d.ts` + `gis/animation.ts` + `ship.wgsl` (clips glTF, déclencheur « à moins de N m », groupes de pose) | Oui pour la tour et l'optique tournante, **dans la limite de 24 modèles à 20 km, et de 40 instances pour toute la passe** (`ship.ts` `MAX_INST`) |
| Sélection des modèles proches | `GisModels.instances()` | **Non, à cette échelle** : un parcours de tous les objets SIG, avec `geodeticToCart` chacun, à chaque image. Sans conséquence pour 349 grues ; à 16 k, c'est un coût CPU par image (non mesuré) et une liste SIG que le panneau n'est pas fait pour montrer |
| Feux ponctuels dans la vraie profondeur | Passe **`traffic lamps`** (`traffic/light-renderer.ts`, `shaders/traffic-lights.wgsl`, 34 lignes) : halos additifs dans `hdr`/`taau.out` après les reconstructions, testés contre `sceneDepth`, **secteurs de navigation déjà filtrés** (`traffic/lights.ts`), hors historiques temporels | **Oui, c'est la base des feux de phare.** Tampon de 256 lampes à élargir ou à doubler ; les feux à 30–50 km sont au-delà de la profondeur utile, d'où un test d'horizon (ligne suivante) |
| Portée géographique (le feu passe sous l'horizon) | Réfraction en couches (`system/refraction*.ts`), horizons (`earth-horizons.ts`, `horizon-maps.ts`) | Oui : hauteur focale et hauteur de l'œil, avec la même réfraction que le reste du jeu |
| Portée lumineuse selon le temps qu'il fait | `weather.ts` : `visibility` en m (réglage `wxVisibility`, 50 m–50 km), brouillard `fogTop` | Oui : la loi d'Allard (§4.2) transforme la portée nominale en portée du jour |
| Identifier un objet | Scanner (mode identification), fiche SIG, TARS | Oui, à brancher |
| Mer, côte, géoïde | `sea/`, `geoidN`, sol `max(H,0)+N` | Oui : le pied d'un phare en mer (Ar-Men, la Jument) est sur son rocher ou au niveau de la mer, jamais sur le fond |

Aucune trace de phare dans `src/` aujourd'hui (les « phares » trouvés sont ceux des avions).

## 4. Ce que « AAA » veut dire pour un phare

### 4.1 Le feu : son rythme exact

- **Analyseur de rythme** (notation des listes de feux / IALA) : `F`, `Fl`, `Fl(2)`, `Fl(2+1)`, `LFl`, `Q`, `VQ`, `UQ`, `IQ`,
  `Iso`, `Oc`, `Oc(2)`, `Mo(U)`, `FFl`, `Al.WR`…, couleur, période, puis `seamark:light:sequence` quand il est donné
  (« 0.3+(1.2)+0.3+(8.2) »). On en tire une fonction **allumé/éteint(t)** exacte. Sinon, les durées standard de l'IALA.
  Fonction pure, testée sur un corpus de rythmes réels, avec un témoin négatif (un rythme faux doit être vu).
- **Phase** : les phares réels ne sont pas synchronisés. La phase est tirée de l'identifiant, et le temps est celui du jeu :
  la pause gèle le feu, l'accélération du temps l'accélère, et deux joueurs de la même salle voient le même éclat (horloge
  commune, cf. le plan réseau).
- **Optique tournante** : un éclat de phare n'est pas un clignotement. C'est un **faisceau qui balaie** : la durée de l'éclat
  vient de la largeur du faisceau et de la vitesse de rotation. Pour les grands feux à éclats, on dérive la rotation du
  rythme (n éclats groupés, des panneaux de lentilles par tour). Le feu vu de loin et le pinceau visible dans l'air (§4.3)
  sortent alors **de la même rotation**, et ne peuvent pas se contredire.
- **Secteurs** : couleur selon le relèvement de l'observateur depuis le feu, avec un fondu de ~0,5° au bord (réaliste).
  Les secteurs masqués (« obscured ») restent éteints.

### 4.2 La portée vraie

- **Portée géographique** : le feu est caché quand il passe sous l'horizon réfracté (hauteur focale, hauteur de l'œil). Avec
  la réfraction standard, c'est d'environ `2,08 (√H + √h)` milles pour H et h en mètres. Le jeu la calcule avec son
  propre modèle de réfraction.
- **Portée lumineuse** : la portée **nominale** des données (définie pour 10 milles de visibilité météo) donne l'intensité
  par la loi d'Allard et la relation de l'IALA : `I = 3,43·10⁶ · E_t · D² · 0,05^(−D/V)` (D, V en milles ; E_t = 2·10⁻⁷ lux
  la nuit). Exemple : un feu de 25 M ≈ 0,77 Mcd. À l'affichage, l'éclairement reçu suit la visibilité **du jour**
  (`wxVisibility`) et la distance. Par brume, le feu de 25 milles se perd à 6 ; par nuit claire, il porte loin. Le seuil
  de perception reste un réglage (Labo), dont la valeur par défaut est celle de l'IALA.
- **Occlusion** : la profondeur de la scène pour ce qui est proche (relief, bâtiments, appareil) ; au-delà, l'horizon et
  les cartes d'horizon du relief (un cap cache le feu).
- **Le jour** : le feu est invisible ou faible, selon la luminance du ciel. Beaucoup de phares sont éteints le jour, mais
  certains feux de jour existent (`seamark:light:category`).

### 4.3 Le pinceau dans l'air

Le marqueur visuel d'un phare la nuit : **les pinceaux qui tournent dans la brume**. Le coefficient de diffusion vient de la
visibilité (Koschmieder σ ≈ 3,912 / V), de la bruine ou du brouillard. On intègre en forme fermée la diffusion simple d'un
projecteur conique dans un milieu homogène, le long du rayon de vue. C'est un calcul par pixel, **pour les 2 à 4 phares
les plus proches seulement**, borné à quelques dizaines de km. Il est atténué dans les nuages par leur densité, si la
passe des nuages l'expose.

Place dans le pipeline, à décider avec GRAPHICS-PIPELINE : au plus simple, une passe additive comme `traffic lamps`, hors
historiques (le pinceau tourne : il ne doit pas traîner dans la TAA), avec la profondeur de la scène pour arrêter le cône
sur le relief. Coût **à mesurer** avant toute affirmation. Gain maximal en ms : sans objet, c'est un lot de qualité et
d'expérience (règle de méthode n° 1).

### 4.4 La tour

- **Profils**, comme les grues : tour cylindrique, conique, octogonale, carrée, en treillis (« skeletal »), sur maison,
  sur caisson en mer, sur jetée. Ils sont déduits de `seamark:landmark:category`, de la hauteur, du site (en mer ou à
  terre) et de Wikidata. Livrées selon `seamark:landmark:colour`/`colour_pattern` (bandes horizontales rouge et blanc,
  noir et blanc…), sinon blanc avec une lanterne sombre, et la provenance « estimée » affichée dans la fiche.
- **Lanterne** : galerie, garde-corps, vitrage avec reflet, coupole, **lentille de Fresnel** émissive. Elle **tourne**
  (animation glTF à groupe de pose, déjà jouée par `gis/animation.ts`), en phase avec le §4.1. Maison du gardien optionnelle.
- **Phares patrimoniaux** (comme les grues Finnieston ou Hammerhead) : un premier lot de modèles dédiés et sourcés, par
  exemple Cordouan, Ar-Men, la Jument, le Créac'h, Eckmühl, la tour d'Hercule, Bell Rock, Fastnet, Eddystone, Hook
  Head. **Sam choisit la liste** (question Q4).
- Budget : moins de 15 000 triangles par GLB (règle des grues), un LOD lointain réduit à une colonne, et le feu seul au-delà.
- **Le pied** : ancrage WGS84. En mer, le pied se pose sur l'îlot (relief) ou au niveau de la mer (`N` du géoïde), jamais
  sur le fond. Le bâtiment générique d'OSM qui occupe le même pied est masqué (`building_mask=foot`, comme la Finnieston).

### 4.5 L'expérience

- **Vol de nuit le long d'une côte** (Bretagne, Cotentin, Écosse) : la côte se lit par ses feux. C'est une scène promo
  naturelle (PLAN-VIDEOS-PROMO), et un cas pour la scène de référence J0 (Toulon : Porquerolles, Cap Bénat, le Titan).
- **Identifier un feu par son rythme** : la fiche (le scanner, mode identification) affiche « Créac'h — Fl(2) W 10s 32M —
  focale 70 m — OSM/Wikidata ». TARS : « quel est ce feu ? ». Exercice d'école possible : reconnaître un phare à son
  rythme, de nuit (navigation à vue).
- **Carte** : couche des phares, avec leurs secteurs dessinés comme sur une carte marine.
- **Son** : cornes de brume (`seamark:fog_signal`), plus tard, par le plan audio.
- **Contrats transverses** : réglages dans Paramètres (afficher les phares, les pinceaux) et dans Labo (seuil, phase,
  témoins) ; actions via l'UI, `__bh.lighthouses` et TARS ; graphes de vérification et explorateur (CLAUDE.md, vérification
  formelle) ; BH-API, GRAPHICS-PIPELINE, ASSETS, E2E-CATALOGUE tenus dans le même lot que le code.

## 5. Architecture proposée

```
scripts/build-lighthouses.ts        (hors ligne, comme build-gis-cranes)
  Overpass (OSM, ODbL) + SPARQL (Wikidata, CC0) [+ NGA/USCG si utilisables]
  → fusion (tag wikidata, puis ≤ 300 m et nom) → champ par champ, sa source
  → assets/lighthouses/lighthouses.json   (extrait figé, relu en revue)
  → assets/lighthouses/lights.bin         (tableau compact, trié par cellule)
  → assets/lighthouses/towers/*.glb       (profils + patrimoniaux)

src/world/lighthouses/   (responsabilité du monde : les données et leur index)
  data.ts      chargement, index par cellules (≈1°) ; requête « feux à ≤ R km »
  character.ts analyseur de rythme → on(t), couleur(relèvement)
  range.ts     portée géographique (réfraction du jeu) et lumineuse (Allard, visibilité)
src/render/lighthouse-lamps.ts + shaders/lighthouse-lamps.wgsl
  (sœur de traffic lamps, ou passe commune élargie : un seul propriétaire des halos)
src/render/lighthouse-beams.ts + shaders/lighthouse-beams.wgsl   (pinceaux, N ≤ 4)
Tours : le chemin des modèles 3D SIG/vaisseaux, avec un quota réservé (≤ 4 tours)
```

- **Taille** : ~16–20 k feux × ~48 octets (position, focale, portée, rythme encodé, jusqu'à 4 secteurs résumés) ≈ **1 Mo**,
  et les noms et provenances à part (~1–2 Mo, chargés à la demande pour la fiche). **Estimation**, non mesurée.
- **Coût par image** : la requête par cellules donne une centaine de feux dans 50 km sur une côte dense. Leur état se calcule
  sur le CPU (rythme, portée, secteur) ; les halos passent par une passe additive à une comparaison de profondeur.
  **Non mesuré.** À mesurer au PH3 sur J0 de nuit, sur le M1 Max et kerr-mini.
- **Pourquoi pas le KMZ SIG** : il ferait apparaître 16 k objets dans le projet SIG du joueur, avec son panneau, sa recherche
  et sa sauvegarde, et il garderait le parcours linéaire à chaque image. Le phare est une **donnée du monde**, comme les
  aéroports. Le SIG reste un lecteur : la recherche « phare » et « aller à » peuvent passer par lui sans que les phares
  soient des placemarks.

## 6. Lots proposés (proposition, rien n'est commencé)

| Lot | Contenu | Preuve attendue |
|---|---|---|
| **PH0** | Extraction et fusion : script, extrait figé, statistiques (comptes par champ, par pays), essai NGA/USCG, sens des secteurs vérifié sur 5 témoins (Créac'h, Cap Fréhel, Porquerolles, la Jument, Fastnet) | Unitaires sur la fusion ; rapport des comptes ; licence écrite dans ASSETS |
| **PH1** | Analyseur de rythme, secteurs, portées (Allard, réfraction) | Unitaires sur un corpus réel ; témoin positif et témoin négatif |
| **PH2** | Couche du monde : index, `__bh.lighthouses`, outil TARS, réglages, graphe et explorateur | Explorateur et mutation ; settings-parity |
| **PH3** | Halos de nuit (passe des lampes élargie), occlusion profondeur et horizon | e2e de nuit, côte bretonne et J0 ; coût mesuré sur les deux machines |
| **PH4** | Tours par profils, lanterne tournante, masque du pied | Unitaires GLB (triangles, matériaux) ; captures |
| **PH5** | Pinceaux dans l'air | e2e brume et nuit claire, A/B coût ; captures montrées à Sam |
| **PH6** | Phares patrimoniaux (liste de Sam) | Sources par modèle, captures avant et après |
| **PH7** | Fiche, scanner, carte, école (« reconnaître un feu »), son | e2e parcours ; ui-walk |
| **PH8** | Gros e2e de fin, film promo de nuit | Selon le mode choisi par Sam |

## 7. Questions pour Sam

1. **Périmètre** : seulement les phares (les tours, ~16 k), ou aussi les feux principaux sans tour (`light_major` :
   feux de jetée, d'alignement), puis plus tard les feux secondaires et les bouées ?
2. **Licence** : la base dérivée d'OSM livrée sous ODbL (comme les grues) convient-elle ? Wikidata seul (CC0) donnerait
   ~11,6 k phares sans les secteurs.
3. **Phase des feux** : tirée de l'identifiant (stable et partagée par la salle), ou aléatoire à chaque session ?
4. **Phares patrimoniaux** : lesquels en premier (proposition au §4.4) ?
5. **Mode de travail** du plan : normal ou speed ?
6. **Pinceaux** : allumés par défaut (coût à mesurer au PH5), ou d'abord réservés à Labo ?

## 8. Ce qui n'a pas été vérifié

- Le comptage `light_major` et le nombre de phares OSM liés à Wikidata (Overpass a expiré). Le taux de recouvrement
  OSM ↔ Wikidata est donc **inconnu**.
- L'API de la NGA (503 à deux essais), la structure de ses champs et sa licence exacte ; les conditions de NAVCEN.
- La qualité réelle des tags (rythmes mal formés, secteurs inversés) : à mesurer au PH0.
- Tous les coûts GPU et CPU et toutes les tailles de ce document sont **estimés**.
