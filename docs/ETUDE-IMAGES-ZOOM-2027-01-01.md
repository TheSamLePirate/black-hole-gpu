# Fiche : des images du sol nettes au zoom (Z4, première moitié ; 1er janvier 2027)

**Statut : écrite avant de coder ; rien n'est fait.** Accord de Sam : « Oui pour la qualité du zoom ». Suite de [l'étude du relief au zoom](ETUDE-ZOOM-2027-01-01.md).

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
