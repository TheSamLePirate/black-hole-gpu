# Monuments du monde — un exemple SIG

**Référence du code, datée du 20 décembre 2026 UTC.** Le code fait foi : `scripts/build-gis-monuments.ts`,
`scripts/lib/monuments/`, `tests/gis-monuments.test.ts`.

« Monuments of the World » (« Monuments du monde ») est un exemple du visualiseur SIG
([PLAN-GIS-VIEWER-AAA](PLAN-GIS-VIEWER-AAA.md)). Il est fait comme la tour Eiffel : un KMZ dont le KML place un GLB
(`Model`, `clampToGround`, `Location`, `Orientation`) à la vraie place de chaque monument. Il est chargé au premier
lancement (`defaultOn`), comme la tour Eiffel et les grues. Ensuite, le joueur peut le masquer ou le retirer, et ce choix
est gardé. Le fichier est `assets/gis-samples/world-monuments.kmz` (Git LFS). Sa vue d'ouverture est Gizeh, depuis le
plateau au sud-ouest.

![Les 22 monuments texturés, cinq vues chacun (rendu Blender de look.py, 20 déc. 2026)](progress/monuments/planche-textures-2026-12-20.jpg)

**20 décembre 2026 : seuls des modèles texturés de bonne qualité** (décision de Sam : « n'ajoute que des modèles de bonne
qualité avec textures »). Les 23 monuments modélisés d'après leurs cotes et les imports cuits en couleurs de sommets ont
été retirés ; la planche précédente (41 monuments) reste dans `progress/monuments/planche-2026-12-20.jpg`.

## 1. Ce que contient le KMZ

- `doc.kml` : un `Placemark` par monument, avec :
  - son nom anglais ;
  - sa description : ce dont il est fait, ses limites, le crédit de son empreinte OSM ;
  - ses `ExtendedData`, décrites ci-dessous ;
  - son `Model`.
- `models/<id>.glb` : un GLB par monument : POSITION (flottants), NORMAL (octets normalisés), TEXCOORD_0 (entiers 16 bits
  normalisés, `KHR_mesh_quantization`), des indices 16 bits quand ils tiennent, une primitive, un matériau métal-rugosité et
  **une image KTX2** (`KHR_texture_basisu` ; basisu UASTC, mips, zstd — les réglages des données de la Terre). Le jeu la met
  dans son tableau compressé (1024 px par couche, 128 couches, BC7/ASTC) : une couche par monument. Ni Draco ni meshopt, que
  le lecteur refuse.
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
  | `model_author`, `model_author_url`, `model_url`, `model_license` | Auteur, sa page, la page du modèle, sa licence |
  | `model_dimensions` | Cotes documentées que le modèle suit |
  | `model_limits` | Ce qui est approché ou omis |
  | `model_placement` | Empreinte, rectangle du modèle, cap retenu |
  | `building_mask` | Absent : les bâtiments du jeu sous son enveloppe sont masqués. `foot` : seulement sous le pied. `off` : aucun |

## 2. D'où viennent les modèles

Chaque monument est fait d'un **modèle Sketchfab texturé sous CC BY 4.0** (`scripts/lib/monuments/catalogue.ts`), téléchargé à
la main comme celui de la tour Eiffel. Le GLB d'origine et sa fiche `.json` (titre, auteur, page, licence) vont dans
`assets/monument-sources/tex/`, qui n'est pas versionné (`.gitignore`) ; le KMZ construit l'est. La liste et les auteurs sont
dans [ASSETS.md](ASSETS.md). Le traitement (`textured.ts`) :

1. **Blender, sans interface** (`bake.py`, Blender 5.0) :
   - les maillages sont joints, leurs transformations appliquées ;
   - la source est découpée au monument : `crop` (une boîte en parts de la sienne, est/nord/haut) et `maxFace` (les faces
     plus grandes qu'une part de la diagonale au carré : un plan d'exposition, un fond) ;
   - une copie est simplifiée à `triangles` (décimation par effondrement), ses normales lissées sous 40°, puis dépliée
     (projection intelligente, îlots tassés) ;
   - la couleur de base de l'original est cuite sur la copie dans une image carrée (Cycles, passe d'émission : un matériau
     éclairé, non éclairé — `KHR_materials_unlit` —, une image, des couleurs de sommets ou une couleur unie donnent tous leur
     couleur, sans lumière ni ombre : le jeu éclaire). Les texels qu'aucune face ne couvre sont gris pierre, pas noirs.
   - La cuisson est gardée dans `assets/monument-sources/baked/` sous une clé de ses entrées (taille et date de la source,
     options, texte de `bake.py`) : une reconstruction sans changement ne relance pas Blender.
2. **basisu** encode l'image en KTX2 (UASTC niveau 1, RDO 1.0, zstd 18, mips).
3. Le modèle cuit est relu par le lecteur du jeu, tourné (`tiltX`, `turn`), mis à sa hauteur documentée (son plan à `size`
   au besoin, les normales par l'inverse de l'échelle), centré, posé à z = 0, puis écrit en GLB.

**La construction refuse toute licence autre que CC BY.** Le crédit figure dans la description du monument, dans
`model_source`, `model_author`, `model_url` et `model_license`, dans la description du document KML et dans
[ASSETS.md](ASSETS.md).

Les sources écartées après cuisson et rendu : les captures de quartiers entiers (Empire State, Chrysler, Himeji,
Neuschwanstein, Saint-Pierre, Westminster, Panthéon, Sacré-Cœur), les modèles couchés ou souvenirs (Burj Khalifa, Pise),
le Mont-Saint-Michel (trop flou), et la statue de la Liberté (un modèle texturé de la statue seule : son piédestal de 47 m
manquerait).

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
- l'enroulement ne concorde pas avec les normales (moins de 97 % : une capture simplifiée garde quelques plis) ;
- l'image KTX2 dépasse 2 Mo ;
- la hauteur s'écarte de plus de max(2 m, 4 %) de la hauteur documentée ;
- le pied est enfoncé de plus de 2 m ;
- le monument est posé à plus de 150 m de sa place documentée.

`--preview <dossier>` écrit une planche de cinq vues par monument (Blender, `look.py`, Workbench avec son image) :
sud-ouest, sud-est, nord-est, nord-ouest, dessus.

`tests/gis-monuments.test.ts` relit le KMZ livré avec les lecteurs du jeu et vérifie :

- chaque GLB lu sans note, dans son budget, à sa hauteur, pied à l'ancre, avec une image KTX2 et des coordonnées de
  texture dans [0, 1] ;
- chaque monument à empreinte posé sur son contour figé ;
- chaque modèle crédité sous CC BY ;
- le masquage des bâtiments : l'Arc de Triomphe masque ceux sous son enveloppe, Angkor Vat (`off`) aucun.

## 5. Reconstruire

```sh
bun scripts/build-gis-monuments.ts                    # le KMZ depuis l'instantané
bun scripts/build-gis-monuments.ts --refresh          # les empreintes relues (Overpass), puis le KMZ
bun scripts/build-gis-monuments.ts --only a,b --preview /tmp/m   # quelques-uns, avec leurs planches, sans écrire le KMZ
```

La reconstruction complète a besoin des sources dans `assets/monument-sources/` (fiches `.json` comprises). Leurs pages
sont dans le KMZ et dans [ASSETS.md](ASSETS.md).

## 6. Limites

- **Rendu en jeu** : l'e2e `tests/e2e/gis-monuments.e2e.test.ts` (trois vues par monument, kerr-mini) en fait foi ; ce que ses
  vues ont montré est au journal (`progress-to-destination.md`). Coût et mémoire non mesurés : 22 couches KTX2 de 1024 px
  (≈ 1,4 Mo chacune en BC7 avec ses mips) sur les 128 du tableau, qui ne les rend pas.
- Les proportions sont celles des auteurs, mises à la hauteur documentée ; certains restent plus larges que leur empreinte
  OSM, socle ou parvis compris (Taj Mahal, Sagrada Família, Cologne, Burj Al Arab, tour de Tokyo) — leur `model_placement` le dit.
- Les photogrammétries gardent la lumière de leur capture (Cologne : un soir orangé) ; l'atlas d'une capture simplifiée a
  des milliers de petits îlots (densité uniforme, mais des coutures possibles de loin).
- El Castillo est une pyramide maya générique, proche du vrai temple, pas un relevé ; Angkor Vat et Borobudur sont posés à
  leur place documentée sans empreinte (cap fixe).
- Les monuments sont statiques et ne sont pas éclairés la nuit.
- Le KMZ fait 34,6 Mo (LFS), lu au premier lancement puis gardé dans le projet ; les modèles se maillent à moins de 20 km de
  la vue (`models3d.ts`).
