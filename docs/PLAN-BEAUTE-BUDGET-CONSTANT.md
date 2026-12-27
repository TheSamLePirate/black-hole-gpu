# Beauté à budget constant

27 décembre 2026 · Mode normal · Branche `beaute-budget-constant` · Base `66c4c6487`

**B1 en prototype, 27 décembre 2026.** Les E2E passent sur le Mac mini partagé, dans la file du labo.
La qualité en vol et le coût complet restent à établir. B2 à B10 restent des propositions.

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

## Lots candidats, dans l'ordre proposé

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
