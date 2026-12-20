# Monuments du monde — un exemple SIG

**Référence du code, datée du 20 décembre 2026 UTC.** Le code fait foi : `scripts/build-gis-monuments.ts`,
`scripts/lib/monuments/`, `tests/gis-monuments.test.ts`.

« Monuments of the World » (« Monuments du monde ») est un exemple du visualiseur SIG
([PLAN-GIS-VIEWER-AAA](PLAN-GIS-VIEWER-AAA.md)). Il est fait comme la tour Eiffel : un KMZ dont le KML place un GLB
(`Model`, `clampToGround`, `Location`, `Orientation`) à la vraie place de chaque monument. Il est chargé au premier
lancement (`defaultOn`), comme la tour Eiffel et les grues. Ensuite, le joueur peut le masquer ou le retirer, et ce choix
est gardé. Le fichier est `assets/gis-samples/world-monuments.kmz` (Git LFS). Sa vue d'ouverture est Gizeh, depuis le
plateau au sud-ouest.

![Les 41 monuments, deux vues chacun (rastériseur logiciel de preview.ts, 20 déc. 2026)](progress/monuments/planche-2026-12-20.jpg)

## 1. Ce que contient le KMZ

- `doc.kml` : un `Placemark` par monument, avec :
  - son nom anglais ;
  - sa description : ce dont il est fait, ses limites, le crédit de son empreinte OSM ;
  - ses `ExtendedData`, décrites ci-dessous ;
  - son `Model`.
- `models/<id>.glb` : un GLB par monument. Chaque GLB contient POSITION, NORMAL, COLOR_0 et des indices 32 bits, avec
  une primitive par matériau. Les matériaux sont métal-rugosité, sans texture. Les couleurs sont dans les sommets,
  lumière de pied et salissure comprises. Le jeu dessine une image SIG en 512 px, sur 64 couches en tout, d'où les
  couleurs : elles gardent l'aspect sans consommer ces couches. Aucune compression Draco ni meshopt, que le lecteur
  refuse.
- `ExtendedData` de chaque monument :

  | Champ | Contenu |
  |---|---|
  | `name_fr` | Nom français |
  | `place` | Lieu |
  | `wikidata`, `wikidata_url` | Identifiant Wikidata et son lien |
  | `osm_url`, `osm_snapshot_utc` | Empreinte OSM et date de l'instantané |
  | `height_m` | Hauteur documentée |
  | `model_height_m` | Sommet du modèle au-dessus de son ancre |
  | `model_triangles` | Nombre de triangles |
  | `model_source` | Origine et crédit |
  | `model_author`, `model_author_url`, `model_url`, `model_license` | Pour un modèle ouvert seulement |
  | `model_dimensions` | Cotes documentées que le modèle suit |
  | `model_limits` | Ce qui est approché ou omis |
  | `model_placement` | Empreinte, rectangle du modèle, cap retenu |
  | `building_mask` | Absent : les bâtiments du jeu sous son enveloppe sont masqués. `foot` : seulement sous le pied. `off` : aucun |

## 2. D'où viennent les modèles

Deux voies, une par monument :

1. **Modélisé d'après ses cotes documentées** (`scripts/lib/monuments/models/*.ts`). C'est un modeleur de solides
   écrit pour ce lot (`mesh.ts`) :
   - opérations : prismes avec trous, lofts, révolutions, balayages, poutres, arcs, pyramides ;
   - triangulation des faces planes par earcut (`src/system/earcut.ts`) ;
   - lofts retournés si leur volume signé est négatif ;
   - pièces nommées (`parts.ts` et `parts-modern.ts`) : colonnes doriques, ioniques, corinthiennes, colonnades, dômes,
     bulbes, treillis, murs à arcades, plans en Y, lofts torsadés.

   Monuments modélisés (23) : pyramides de Gizeh, Sphinx, Washington Monument, Parthénon (en ruine), Panthéon,
   Ahu Tongariki, pyramide du Louvre, tours modernes (Petronas, Empire State, Chrysler, Taipei 101, Shard, Gherkin,
   Marina Bay Sands, Burj al Arab, CN Tower, Space Needle, Perle de l'Orient, tour de Tokyo), Gateway Arch, Atomium.
2. **Fait d'un modèle ouvert** (`models/imported.ts`, `import.ts`) : 18 monuments, la liste et les auteurs dans
   [ASSETS.md](ASSETS.md). La source est un modèle Sketchfab sous
   **CC BY 4.0**, téléchargé à la main comme celui de la tour Eiffel. Le GLB d'origine et sa fiche `.json` (titre,
   auteur, page, licence) vont dans `assets/monument-sources/`. Ce dossier n'est pas versionné (`.gitignore`) ; le KMZ
   construit l'est. Le traitement :
   - le modèle est lu par le lecteur du jeu ;
   - ses images sont cuites dans les couleurs des sommets ;
   - il est soudé, puis simplifié par meshoptimizer (`simplifyWithAttributes`, puis `simplifySloppy` au besoin) ;
   - il est tourné, mis à sa hauteur documentée et posé à z = 0 ;
   - ses normales sont coupées aux arêtes de plus de 40°.

   Selon le monument, on retire un socle (`dropBelow`), un matériau (`dropMaterials`) ou des triangles choisis par
   position ou couleur (`keep`). On peut aussi recolorer (`recolour`), caler le plan sur les cotes (`size`) ou poser le
   modèle sur un piédestal modélisé (`lift`) : c'est le cas de la statue de la Liberté.

   **La construction refuse toute licence autre que CC BY.** Le crédit figure dans :
   - la description du monument ;
   - `model_source`, `model_author`, `model_url` et `model_license` ;
   - la description du document KML ;
   - [ASSETS.md](ASSETS.md).

   Les modèles écartés : ceux sous licence NC ou ND, et les captures de quartiers entiers (photogrammétrie de ville :
   Florence, Milan, Saint-Pierre, Angkor).

## 3. Placement

L'instantané `assets/gis-samples/world-monuments.json` fige les empreintes OSM. Il est créé par `--refresh` (Overpass
`out geom`) et cité ODbL. Pour chaque monument :

1. **Le cap** :
   - pour une empreinte allongée : le cap de son rectangle d'aire minimale, moins celui du rectangle du modèle (ses
     points entre les hauteurs `fitZ`) ;
   - le demi-tour (ou quart de tour pour une empreinte carrée) le plus proche de `front` (le cap de la vraie façade) ;
   - un cap fixe `heading` pour un plan symétrique ou ambigu : étoile de Fort Wood, croix d'escaliers d'El Castillo.
2. **L'ancre** : le centre de l'empreinte, moins le centre du modèle tourné.
3. **Sans empreinte** (statue, site) : la place documentée `at`.

La construction refuse un monument posé à plus de 150 m de sa place documentée. Le test vérifie qu'il est à moins de
80 m du centre des points de son contour.

## 4. Vérifications

La construction échoue si l'un de ces contrôles échoue :

- le lecteur du jeu émet une note ;
- le budget est dépassé (60 000 triangles par défaut) ;
- l'enroulement ne concorde pas avec les normales (moins de 99,9 %) ;
- la hauteur s'écarte de plus de max(2 m, 4 %) de la hauteur documentée ;
- le pied est enfoncé de plus de 2 m ;
- le monument est posé à plus de 150 m de sa place documentée.

`--preview <dossier>` écrit une planche de cinq vues par monument (`preview.ts`, rastériseur logiciel) : sud-ouest,
sud-est, nord-est, nord-ouest, dessus.

`tests/gis-monuments.test.ts` relit le KMZ livré avec les lecteurs du jeu et vérifie :

- chaque GLB lu sans note, dans son budget, à sa hauteur, pied à l'ancre ;
- chaque monument à empreinte posé sur son contour figé ;
- chaque modèle ouvert crédité sous CC BY ;
- le masquage des bâtiments : l'Empire State masque ceux sous son enveloppe, la statue de la Liberté seulement ceux sous
  son pied.

## 5. Reconstruire

```sh
bun scripts/build-gis-monuments.ts                    # le KMZ depuis l'instantané
bun scripts/build-gis-monuments.ts --refresh          # les empreintes relues (Overpass), puis le KMZ
bun scripts/build-gis-monuments.ts --only a,b --preview /tmp/m   # quelques-uns, avec leurs planches, sans écrire le KMZ
```

La reconstruction complète a besoin des sources dans `assets/monument-sources/` (fiches `.json` comprises). Leurs pages
sont dans le KMZ et dans [ASSETS.md](ASSETS.md).

## 6. Limites

- **Pas d'e2e** dans ce lot (mode speed, demande de Sam). Le rendu en jeu n'a pas été regardé : coût, ombres, masquage
  sur une vraie ville. Les planches sont celles du rastériseur logiciel.
- La plupart des proportions des modèles ouverts sont celles de leurs auteurs, mises à la hauteur documentée. Certains
  restent un peu plus larges que leur empreinte OSM, socle compris : Taj Mahal, Sagrada Família, cathédrale de
  Cologne. Leur `model_placement` le dit.
- Les monuments sont statiques et ne sont pas éclairés la nuit.
- La taille du KMZ (≈ 15 Mo) est du même ordre que celle de la tour Eiffel (11,3 Mo). Il est lu au premier lancement,
  puis gardé dans le projet. Les modèles se maillent à moins de 20 km de la vue (`models3d.ts`).
