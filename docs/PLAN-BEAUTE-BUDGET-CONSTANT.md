# Beauté à budget constant

27 décembre 2026 · Mode normal · Branche `beaute-budget-constant` · Base `66c4c6487`

**Prototypes B1, B3 à B14, B2 retiré, 28 décembre 2026.** Essais sur le Mac mini partagé.
Les comparaisons restent exploratoires. Le coût soutenu et le bénéfice en mouvement restent à établir.

## Objectif et décision de livraison

Améliorer sensiblement l'image en mouvement à qualité de rendu, contenu et cadence préservés.
Privilégier la préparation des assets hors jeu. Garder les passes, la résolution interne, les distances
d'affichage et les fonctions existantes. Une lecture de texture ou un nombre de triangles identique
ne garantit pas un temps GPU identique. Vérifier aussi le chargement, la mémoire et la stabilité temporelle.

Références : [stratégie WebGPU §§7, 8, 19 et 20](ANALYSE-STRATEGIE-RENDU-2026-11-03.md),
[pipeline §§4 et 8](GRAPHICS-PIPELINE.md), [contrat J0](J0-CONTRAT.md).

## Premier lot en cours — B1, la lumière dans les arbres

**Scène décisive.** En hélicoptère, longer une lisière à contre-jour, descendre au niveau des cimes
puis s'éloigner. On doit distinguer les bouquets de feuilles sans que la forêt change de luminosité
au passage d'un niveau de détail à l'autre.

1. Relever les lecteurs de la teinte et de la normale dans [tree-model.ts](../src/vegetation/tree-model.ts),
   [tree-assets.ts](../src/vegetation/tree-assets.ts), le [générateur](../scripts/build-tree-assets.ts)
   et les représentations lointaines. La teinte dépend déjà de la profondeur dans la couronne.
2. Sur un feuillu et un conifère, estimer hors ligne la part de ciel visible depuis chaque bouquet.
   Remplacer la composante de profondeur par cette visibilité, à luminance moyenne comparable par espèce.
   Garder le soleil et ses ombres dynamiques. Tester la teinte seule avant de modifier les normales.
3. Vérifier sur les données qu'un bouquet masqué reçoit moins de ciel qu'un bouquet dégagé et que deux
   générations à graine fixe sont identiques. Contrôler le format, les tailles compressées, les sommets
   et les indices. Vérifier la cohérence entre les deux niveaux et les imposteurs avant extension aux douze modèles.
4. Si les creux se bouchent, si les ombres sont comptées deux fois ou si les transitions deviennent visibles,
   revoir le calcul avant généralisation. Conserver la référence pour l'A/B.

### État du prototype B1

[Calcul hors ligne](../scripts/tree-sky.ts) sur les douze modèles, 96 directions sur l’hémisphère supérieur.
Chaque carte de feuilles est approchée par un disque opaque réduit. Le calcul conserve une part de la variation
initiale. La teinte reste un facteur de matière et affecte donc aussi la lumière directe. Normales inchangées.
La table des imposteurs et les sommets proches viennent de la même génération, avant réduction du maillage.

Le premier essai dépassait le seuil de 0,025 entre niveaux sur les palmiers. La génération recentre maintenant
séparément les cartes conservées et les autres, avec report de l’erreur d’arrondi. Le [test](../tests/tree-model.test.ts)
exige moins de 0,001 d’écart entre les moyennes des deux niveaux. Ce contrôle ne pondère ni la surface projetée ni la lumière.

Sur kerr-mini, A (02845d3e0, teinte analytique), puis B corrigé (asset 69d277706a80f2a6), les tests
`j9-models` et `tree-impostors` passent. Sur les vues isolées du feuillu la différence est discrète.
**Prochaine décision** : conserver le lot uniquement si la lisière en mouvement montre un bénéfice,
sans scintillement ni saut aux transitions, avec les mesures ci-dessous. Contrôler aussi le poids du bundle
et la mémoire de la table embarquée. Aucun verdict de cadence à partir des temps de génération des atlas.

### Passage dans les Maures

Le 27 déc. sur kerr-mini M1, `J9_CASES=maures-floor J9_GEOMETRY=1 bun run e2e j9-reference` passe
sur 02845d3e0 et cfb631af1. Dans chaque exécution, seul le milieu de la séquence active la géométrie.
Le témoin sans géométrie ne représente donc pas la version précédente. Voir les [mesures](progress/reglages-machines/temps-image.md).
Le changement est discret dans cette vue au sol. La lisière en mouvement reste à contrôler.

## Deuxième série — prototypes et limites

- **B2 retiré** — faute des sources FlightGear et de l’encodeur, essai de vernis et de rugosité
  liés à la normale existante sur l’A320. Reflets peu différents. Au second passage en ordre inverse,
  l’ombrage coûte encore 0,27 à 0,55 ms de plus selon la vue. Le pic initial de face ne se reproduit pas.
  La sonde Edwards reste disponible pour un futur essai sur les textures.
- **B3** — les scans sources manquent également. Les trois échelles des textures existantes sont différenciées
  par le poids du relief et du contraste. La pente suit désormais l’orientation du motif et les coordonnées
  rebouclent à 4 096 m. En Beauce, les traces au sol sont plus lisibles, avec moins de contraste local.
  Le décor témoin se rafraîchissait encore. Ne pas en déduire une différence de cadence.
- **B4** — seule la préparation des volumes météo terrestres 1 et 2 change, sans modifier le bruit partagé
  avec le disque ou les planètes géantes. Les sommets secondaires utilisent les sites existants et la base
  du cumulus garde la même hauteur. Les intégrales d’éclairage suivent la densité modifiée.
- **B8** — groupement des pièces par deux ou quatre baies, sans toucher aux tours vitrées déjà zonées.
  Les mêmes choix alimentent les fenêtres proches et filtrées. Le [test numérique](../tests/material-budget.test.ts)
  compare les taux d’occupation à un témoin indépendant, sans garantir l’énergie finale après stores et exposition.
- **B10** — la normale cartésienne remplace le filtrage des coordonnées octaédriques dans les atlas des arbres.
  Le canal bleu libre de l’albédo reçoit Z. Couverture prémultipliée, profondeur et attributs reconstitués
  sur les texels retenus. Le [témoin du pli](../tests/tree-assets.test.ts) vérifie que deux feuilles tournées
  vers le bas ne produisent pas une normale vers le haut. Les sommets proches gardent leur format.

## Troisième série — la lumière du jour (B11 à B13)

Constat sur les captures : à midi en été, l'image était grise et l'horizon mauve. Ces trois lots ne touchent ni les passes ni les textures.

- **B11, exposition de jour** — le posemètre vise 0,4 pour un sol d'albédo 0,3, puis « AgX punchy » assombrit les tons moyens. De jour
  seulement, +0,8 EV (+0,5 en HDR, valeur à juger sur un vrai écran HDR). Sur les quatre vues de jour, le 95ᵉ centile passe d'environ 150 à 180 sur 255,
  sans pixel brûlé. À +1,1 les ombres grisent. Couchant et nuit gardent la même exposition.
- **B12, ozone à sa vraie altitude** — il était réparti comme les molécules, donc surtout près du sol, et retirait 16 % du vert sur 50 km de vue
  horizontale. Il forme maintenant une couche de 10 à 40 km. Ses trois coefficients viennent d'une
  [intégration spectrale](../tests/earth-air-spectral.test.ts) (0,040 / 0,025 / 0 au zénith). L'ancien rouge, pris à 680 nm, rendait un Soleil à 5°
  35 % trop rouge. Les trois coefficients de Rayleigh suivent le même calcul. Effets visibles : horizon de midi bleu clair, ciel bleu profond après le coucher, bande bleue du limbe vu de l'orbite.
  Conséquence : un Soleil à 5° est doré et non plus orange. **Sam garde le doré (28 déc.).** Essayé et retiré : des aérosols dépendant de la couleur
  (loi d'Ångström), sans effet visible à cette épaisseur.
- **B13, balance des blancs** — un nuage de midi avait 18 % de rouge de plus que de vert. Le profil Caméra ramène 60 % de l'écart vers le
  blanc D55, de jour seulement. Le profil Neutre (science, photo) reste physique.

Sonde : [day-exposure](../tests/e2e/probes/day-exposure.e2e.test.ts). [Planche avant/après](progress/beaute-budget-constant/lumiere-du-jour-2026-12-28.jpg).
Coût sur kerr-mini M1, A B B A, trois vues, avant les derniers coefficients : aucune passe ne se sépare du bruit. Sol des Maures (`earth lite`)
18,4 et 18,6 ms contre 18,7 et 18,9, `display` 44,0 et 44,4 contre 44,4 et 44,4. Une hausse de l'ordre de 1 à 2 % ne peut pas être exclue.
Non fait : M1 Max, écran HDR, vol continu, météo pluvieuse, éclipses.

## Quatrième série — façades, rivages, postes, silhouettes (B5, B6, B7, B9, B14)

Demande de Sam du 28 décembre. Aucune passe, texture ou liaison ajoutée. Détail technique dans [GRAPHICS-PIPELINE](GRAPHICS-PIPELINE.md).

- **B5, façades** — les murs devenaient lisses dès quelques centaines de mètres. Fenêtres, devantures et balcons se voient
  maintenant à plus d'un kilomètre, filtrés à la taille du pixel. Les enduits varient par quartier, sans couture entre tuiles.
  Paris garde ses crèmes et ses gris.
- **B14, photo aérienne** — trouvé en regardant B5 : le calage des couleurs, fait sur des champs et des forêts, verdissait tout. Les rues
  de Paris et la promenade de Nice ressemblaient à des pelouses, les plages perdaient leur turquoise. Il ne s'applique plus
  qu'aux feuillages. Les États-Unis passent par une autre table, inchangée.
- **Bâtiments flottants** — boulevard Haussmann, des immeubles restaient trois mètres au-dessus de la rue, posés avant l'arrivée du relief fin.
  Ils sont maintenant reposés quand le sol se précise près de l'œil.
- **B6, rivages** — sable et herbiers viennent de la photo aérienne, non plus d'un bruit. Lagon de Bora Bora continu, baie de Porquerolles claire.
- **B7, postes de pilotage** — creux plus profonds, arêtes usées, poussière dans les angles, pour les quatre postes modélisés.
  Les atlas sources manquent, l'effet se calcule donc dans l'ombrage à partir de l'occlusion existante.
- **B9, silhouettes** — l'écart entre les maillages simplifiés des appareils et leur courbe a été calculé : moins de 4 mm sur la plupart des facettes,
  30 à 120 mm au pire, soit moins d'un pixel aux distances habituelles. Refaire leur simplification n'aurait rien montré. Le vrai défaut de silhouette
  était celui des arbres lointains, dont le volume découpait des losanges d'herbe sur les façades. Ils ont maintenant un contour à la taille
  de leur houppier. Une première version les découpait au pixel et coûtait 0,7 à 1,3 ms. Elle est retirée.

Sondes : [beauty-views](../tests/e2e/probes/beauty-views.e2e.test.ts), [beauty-cockpits](../tests/e2e/probes/beauty-cockpits.e2e.test.ts).

[Planche avant/après](progress/beaute-budget-constant/facades-rivages-postes-2026-12-28.jpg). Coût sur kerr-mini M1, cinq vues de villes et de côtes : visibilité et
matériau du sol au niveau de la référence, à 0,1 ms près, et 0,5 ms de moins à Paris et à Toulouse sur le matériau. Un seul passage du lot final.

Reste visible : ombres noires des rues, présentes dans la photo elle-même, et salins d'Hyères dessinés en vaguelettes grises.
**Vol continu, 28 déc. (kerr-mini M1)** : même cadence qu'avant le chantier, sur J0 et à Toulouse. Le scintillement moyen de Paris figé passe de 1,05 à 1,39 %. Il vient
entièrement du relèvement de jour de B11, qui éclaircit un bruit déjà présent. Les façades et les arbres n'y ajoutent rien.
Non fait : M1 Max, écran HDR, pluie.

## Liste initiale des pistes

| Lot | Changement à essayer | Scène et risque à surveiller |
|---|---|---|
| B2 · Peau de l'A320 | Remplacer la variation procédurale de rugosité par une carte liée aux panneaux, trappes et zones polies. Vérifier que l'alpha des normales survit à la chaîne KTX2 et au transcodage avant de l'utiliser. | Soleil rasant sur le nez et les nacelles. Vérifier toutes les livrées, les reflets lointains et les autres usages de `grime` dans [ship.wgsl](../src/shaders/ship.wgsl). |
| B3 · Sol | Dans le budget des [scans existants](../src/system/detail-scans.ts), différencier le grain à 4 m, les touffes à 32 m et les structures du terrain à 512 m. | Finale puis survol bas. Préserver la couleur moyenne de l'orthophoto et éviter répétitions et scintillement. |
| B4 · Nuages | Essayer des formes de convection et d'érosion dans le volume précalculé. Cartographier d'abord les canaux partagés avec le disque et les géantes. | Traversée puis vue au-dessus de la couche. Vérifier couverture météo, ombres, nombre réel de pas et parité CPU/GPU des géantes. |
| B5 · Architecture | Corréler matériaux et palettes par quartier à la génération, en priorité d'après les données locales disponibles. | Paris et Luxembourg à basse altitude. Préserver les monuments et éviter les frontières de couleur entre tuiles. |
| B6 · Rivages | Exploiter les données de fond disponibles pour distinguer sable, roche et sédiments. Condition préalable, trouver une place dans les données déjà lues. | Survol oblique puis vertical. Conserver bathymétrie, WGS84, géoïde et continuité entre tuiles. |
| B7 · Cockpits | Peindre dans les atlas existants l'usure localisée des commandes et les différences de finition. | Siège de jour et de nuit. Garder lisibles textes, écrans et alarmes. |
| B8 · Ville de nuit | Grouper les fenêtres éclairées par étage et par usage, à énergie comparable. | Approche urbaine. Motifs stables en mouvement, lumière conservée au loin. |
| B9 · Silhouettes | Pondérer la simplification des maillages en faveur des contours, à nombre de triangles constant. | Réacteurs, ailes et pales en rotation de caméra. Vérifier les ruptures entre niveaux et le coût de visibilité. |
| B10 · Mipmaps | Adapter le filtrage hors ligne à la couverture du feuillage, au contraste des inscriptions ou à l'énergie des lumières. | Éloignement continu. Éviter la double correction de variance des normales déjà traitées dans le shader. |

## Validation en vol à faire

- Pour chaque lot, figer le commit témoin, la scène, le trajet, l'heure, la météo, la graine, le profil
  et les résolutions. Séparer chaque changement pour pouvoir l'attribuer et le retirer.
- Appliquer [E2E](E2E.md) et [E2E-VOLS](E2E-VOLS.md). Établir le bruit par répétitions A/A.
  Toute nouvelle sonde doit aussi détecter un défaut injecté. Alterner A/B sur chaque machine en régime
  soutenu, avec la même limite de cadence. Montrer dans T3 les vues appariées et les courbes.
- Relever les temps CPU et GPU de la frame et des passes touchées, médiane et p95, la cadence réelle,
  les à-coups, la mémoire, les octets chargés et le temps de préparation. Distinguer à froid et à chaud.
  Examiner les transitions en mouvement et la lisibilité depuis le siège.
- Livrer si le bénéfice visuel est visible et qu'aucune régression reproductible n'apparaît sur M1 Max
  ou kerr-mini. Si le bruit masque une perte possible, laisser le verdict ouvert. Consigner les mesures
  avec leur source dans le journal, le pipeline et le [carnet](progress/reglages-machines/README.md).
