# Fiche : des images du sol nettes au zoom (Z4, première moitié ; 1er janvier 2027)

**Statut : fait le 1er janvier 2027 ([images](progress/cadrages/photos-zoom-avant-apres.jpg), résultats au §7) ; le texte du §1 au §6 est celui d'avant le code.** Accord de Sam : « Oui pour la qualité du zoom ». Suite de [l'étude du relief au zoom](ETUDE-ZOOM-2027-01-01.md).

**En bref.** À plusieurs kilomètres, le sol est peint avec une photo d'un point tous les 7 m environ, parce que les photos fines restent autour de la caméra. Deux
fenêtres de photos fines, posées là où l'on vise et seulement au zoom, donnent une photo quatre à huit fois plus fine.

## 1. Le défaut, mesuré

MacBook, image de 1600 × 900, niveau lu dans les fenêtres du jeu au point visé :

| Vue | Distance | Dessiné aujourd'hui | Un pixel de l'écran couvre | Niveau utile |
|---|---|---|---|---|
| Teton, champ 10° (USGS) | 11,2 km | 6,9 m par point (niveau 14) | 2,2 m | 16 : 1,7 m, le plus fin de la source |
| Cervin, champ 9° (swisstopo, **hors IGN**) | 5,8 km | 6,6 m | 1,0 m | 17 : 0,8 m |
| Mont Blanc, champ 9° (IGN) | 6,9 km | 6,7 m | 1,2 m | 17 : 0,8 m |

**Cause, lue dans le code** : chaque fenêtre de photos doit contenir la caméra (`earth-tiles.ts updateOrtho`) ; les niveaux 15 à 18 s'arrêtent donc à 1 ou 2 km d'elle.

**Gain attendu** : un point de photo couvre aujourd'hui 3 à 6,5 pixels ; il en couvrira un ou moins.

## 2. Ce qui serait ajouté

- **Deux fenêtres de 8 × 8 tuiles** au sol visé : le niveau utile, et celui juste au-dessus, qui couvre deux fois plus large. Cervin : 1,7 km et 3,4 km de côté, pour une vue
  large de 1,6 km.
- **Le lieu** est celui de la grille de relief Z1, déjà choisi par ce que l'image montre, avec la même retenue avant de se déplacer.
- **La couture** : le fondu de bord déjà en place entre deux niveaux. Les photos des niveaux 9 à 18 viennent de la même source avec le même réglage de couleur. Une tuile pas
  encore arrivée laisse la photo actuelle, jamais un trou.
- **Le programme du sol** lit ces fenêtres là où celles de la caméra ne couvrent pas. Un seul test de plus par niveau fin ; il change donc pour tout le monde, et se recompile une fois après la
  mise à jour.

## 3. Plafonds

| | Sans zoom | Au zoom |
|---|---|---|
| Tuiles par visée | 0 | **128 au plus**, moins celles hors de l'image, qui ne sont pas demandées |
| Réseau par visée | 0 | 1,7 Mo à l'IGN, 2,9 Mo chez swisstopo au plus (13 et 23 Ko par tuile, moyenne des tuiles gardées au labo) |
| Demandes à la fois | inchangé | 8, prises dans le budget actuel, après celles de la caméra |
| Mémoire graphique | 0 | **45 Mo** (deux images de 2048 × 2048 et leurs réductions), créés au premier zoom, rendus 60 s après le dernier |
| Temps d'image | un test, attendu nul, **à mesurer** | attendu sous 0,3 ms, **à mesurer** |

Au premier zoom, l'image qui porte ces photos est agrandie par copie : environ 90 Mo de plus pendant une image.

## 4. Règles tenues

- Le niveau large d'abord, puis le fin, du centre de la visée vers le bord.
- Visée changée : les demandes qui ne servent plus sont annulées ; les tuiles communes aux deux visées restent.
- Tuiles gardées par le cache actuel, sur disque.
- Le sol touché ne change pas : ces photos ne portent aucune hauteur.

## 5. Ce que ça ne fera pas

- **Parois raides** : une photo prise d'en haut y reste étirée (Yosemite, Étretat). Le gain se verra sur les pentes et les vallées.
- **Hors des pays couverts** (États-Unis, France, Suisse, Luxembourg) : pas de photo fine, donc aucun changement. Le côté italien du Cervin en fait partie.
- **Relief** : inchangé, c'est Z2.

## 6. Ce qui le prouvera

1. Sans zoom : aucune demande, aucune image créée (test et vraie page) ; coût du test mesuré avec son témoin.
2. Au zoom : coût avec son témoin, vent et temps figés ; temps jusqu'au sol net, disque et réseau séparés.
3. Couture : couleur moyenne par grands carrés, avec et sans, l'écart sous le seuil visible ; témoin, une tuile teintée exprès doit être vue.
4. Visée qui tourne vite : demandes annulées comptées, plafond de 128 tenu, aucune erreur graphique.
5. Images avant et après aux trois lieux du tableau, montrées avant l'envoi. kerr-mini : « non mesuré ».

**Arrêt** : plus de 0,5 ms au zoom, plus de 0,1 ms sans zoom, ou une couture visible : les chiffres et les images d'abord, avant d'aller plus loin.

## 7. Résultat (1er et 2 janvier 2027, M1 Max, 1 500 pixels de large)

| | Mesuré |
|---|---|
| Détail de l'image, médiane par carrés (témoin éteint / éteint) | Mont Blanc 9° (IGN) ×1,50 (1,00) ; Cervin 9° ×1,37 (1,01) ; Teton 10° ×1,15 (1,02) ; rochers au-dessus de Zermatt 5° ×1,49 (0,99) |
| Carrés qui perdent plus de 10 % | Cervin 3 % (témoin 12 % : l'arête qui se stabilise) ; les autres vues 0 % |
| Un point de photo, au sol visé | Mont Blanc 0,65 pixel (niveau 17) ; Teton 0,75 pixel (niveau 16, le plus fin de la source) ; Cervin 0,45 (niveau 17) |
| Coût au zoom, éclairage du sol | +0,20 ms au Mont Blanc (témoin −0,06, 30 images/s), +0,12 ms au Cervin (témoin 0,01), +0,36 et +0,41 au Teton (témoins −0,02 et 0,05 ; à 30 images/s : à 60, la scène sature la carte et le témoin monte à 0,5) |
| Coût sans zoom, programme avec et sans la lecture | +0,02 ms (témoin 0,01) au Cervin, −0,14 et −0,09 (témoins −0,09 et −0,10) au Teton : rien de visible |
| Compilation à froid du plus grand programme du sol | 3,05 s contre 2,99 |
| Sol net après le premier zoom | 0,4 à 0,9 s depuis le disque (1,6 à 2,0 s si l'on zoome alors que la scène se charge encore ; 7,1 s une fois, juste après la suite complète des essais, cause non trouvée, non revu au passage suivant), 1,0 s par le réseau (117 tuiles) ; aussitôt si l'on rezoome dans la minute |
| La plus longue image dessinée au premier zoom | 25, 26 et 25 ms, contre 27, 27 et 26 sans les photos |
| La même, visée qui balaie 180° en 4 s | 30 et 37 ms, contre 65 et 35 sans |
| Vol à 190 m/s et 150 m du sol (F-35, Jackson Hole, 30 images/s), zoom 60° → 9° puis retour | zoom 45 et 43 ms au plus, contre 59 et 45 sans ; retour 39 et 39, contre 39 et 39 ; le sol proche garde ses photos, comme sans (0 à 7 tuiles en attente un instant, dans les deux cas) |
| Mémoire pendant la copie de la texture | 89 Mo avant, **223 Mo au plus fort** (l'ancienne et la nouvelle, 30 à 55 ms), 134 Mo ensuite |
| Carte graphique perdue, trois cas | zoom établi, texture en cours de création, zoom fini : reprise en 1,5 à 2,0 s, sol net 6 à 7 s après, aucune erreur |
| Teinte moyenne | 1 à 3,5 niveaux sur 255 ; une photo teintée exprès de 4 % en fait 7 à 8 |

- **Remesuré à la définition du joueur** (2250 × 1461, sol à 1687 × 1095, 2 janv. 2027, M1 Max au calme, tuiles du disque) ; les deux plafonds du §6 sont tenus :

| Vue | Coût, éclairage du sol | Coût, image entière |
|---|---|---|
| Cervin 9°, photos allumées contre éteintes | +0,16 ms (A/A 0,02) ; premier passage +0,21 | **+0,30 ms** (A/A 0,03, quartiles −0,03 à 0,73) ; premier passage +0,66, deux fois moins de tours |
| Cervin 9°, programme avec la lecture contre sans | +0,15 et +0,23 ms (A/A −0,01 et 0,02) | +0,33 et +0,40 ms (A/A −0,08 et 0,12) |
| Cervin 45°, sans zoom, avec contre sans | −0,01 ms (A/A −0,02) | −0,02 ms (A/A −0,04) |
| Massif du Mont Blanc 50°, sans zoom, avec contre sans | −0,06 ms (A/A −0,01) | −0,29 ms (A/A −0,10, quartiles −0,67 à 0,41) |

  Témoin positif : la lecture faite cinq fois se voit, +0,56 ms au zoom et +0,11 ms sans zoom au Cervin.
- **Une autre voie a été essayée et écartée** : déplacer les quatre fenêtres de la caméra vers la visée, sans mémoire de plus. Le sol proche perdait 8 à 9 % de détail dans un coin du Cervin, et il fallait environ 0,5 s
  pour le retrouver au dézoom.
- **La lecture est à part, appelée une fois** (`earthImageryZoom`) : dans la boucle des niveaux, elle coûtait 0,11 à 0,20 ms sans zoom, au-dessus de la limite de 0,1.
- **Chiffre corrigé le 2 janvier** : les « 9 ms » annoncés d'abord au premier zoom étaient l'intervalle de la page, pas celui des images dessinées. La ligne ci-dessus lit la fin de
  chaque image (`renderer.lastDoneAt`), avec et sans les photos, dans une même page.
- **Mont Blanc** : une seule charge de l'IGN, 165 demandes, 165 réponses, aucun refus.
- **Après une perte de carte**, l'ancienne minuterie (rendre la texture 60 s après le zoom) sonne encore une fois sur la carte morte : sans effet ni erreur.
- **Pas fait** : kerr-mini et iPad « non mesuré ». Les reflets et la caméra secondaire gardent les photos d'avant.
