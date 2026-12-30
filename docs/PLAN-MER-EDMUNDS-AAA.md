# Plan : la mer haute qualité sur Edmunds, AAA+ (30 décembre 2026)

**État : ME0 fait, ME1 en cours** (branche `feat/mer-edmunds`, partie de `main` e7b213162 le 30 déc. 2026).
Base : l'étude de lecture `ETUDE-MER-EDMUNDS.md` (branche `etude/mer-edmunds`, 2a578e95d), dont **rien n'a été vu à l'image**.

## 1. Ce que Sam a décidé (30 déc. 2026)

- « Faire la même mer que sur Terre, voire mieux », « je veux une mer parfaite ». La mer de la Terre est le minimum.
- **Une houle sur Edmunds** : oui, pour de vrais rouleaux.
- **Redessiner le fond près des côtes** : oui, sous l'eau seulement. La ligne de côte, le camp et les parties sauvegardées à terre ne
  bougent pas. Si garder la terre intacte se révèle impossible, on s'arrête et on lui redemande.
- Ensuite ce qui flotte, une fois pour les deux mondes (Ranger ou Lander posé sur l'eau compris, pas de bouées), puis l'optimisation sur la
  Terre et sur Edmunds (un seul cœur d'eau), puis le sol sous le niveau de la mer. Ordre proposé à Sam par le coordinateur.
- Ce Mac est à cette session ; kerr-mini se demande au coordinateur.

## 2. Un seul cœur, un contrat par monde

Aujourd'hui la mer proche demande « est-ce la Terre ? » à une dizaine d'endroits. Elle demandera à un **monde de mer** (`SeaWorld`) :

| Ce qu'il dit | Terre | Edmunds |
|---|---|---|
| Sa figure : repère, courbure | ellipsoïde WGS84, géoïde | sphère de 6 371 km, aplatissement 0 |
| Le sol et le fond à un point | relief, trait de côte, fonds mesurés, profil deviné | `edmundsSample` : exact partout |
| Le niveau de la mer | marée | 0, toujours |
| La houle et le vent | météo, réglages | un vent et une houle à lui, réglables par le même panneau |
| L'eau : couleur, limpidité, herbiers | `coastKd`, Méditerranée | une eau à lui, sans herbiers |
| La lumière : astre, sonde, balance des blancs | Soleil, Lune | son étoile, fixe ; Gargantua |
| Ce qui l'agite et ce qui s'y pose | navires, rotors, marcheur | Ranger, Lander, marcheur |

**Piège à fermer par un test** : `coastKd`, `inMediterranean` et `earthTiles` répondent aux coordonnées d'Edmunds comme si c'était la
Terre. Le contrat les range côté Terre ; un test échoue si le monde d'Edmunds les appelle.

## 3. Le fond redessiné sans toucher la terre

**Principe** : la nouvelle profondeur est une fonction de l'ancienne, nulle à zéro : `d + A (1 − e^(−d / B))`. Là où il n'y a pas d'eau,
rien ne change : ni le sol, ni la ligne de côte, par construction. Elle ne s'applique qu'aux mers (`landRaw` proche de 0) ; les
canyons gardent leur fond.

**Calculé** avec `edmundsSample`, `A` = 5 m, `B` = 0,8 m, 773 rivages de mer (pente sur les 50 premiers mètres d'eau) :

| | 10ᵉ centile | médiane | 90ᵉ centile |
|---|---|---|---|
| Aujourd'hui | 0,10 % | 0,29 % | 0,57 % |
| Redessiné | 0,71 % | 1,94 % | 3,57 % |

À la grève plate de l'étude (C) : 0,8 m d'eau à 10 m du bord, 2,5 à 50 m, 3,5 à 100 m, au lieu de 0,1, 0,4 et 0,7.

- **Lu** : le camp, les forêts et les points d'intérêt ne lisent que « sous l'eau ou non » et la hauteur du sol. Les deux sont inchangés.
- **À vérifier à l'image** : la continuité au bord (la pente change d'un coup là où la grève est plate) ; la barre de sable, à ajouter ;
  la couleur de la mer lointaine, qui dépend de la profondeur.
- **Preuve** : un test compare l'ancien et le nouveau relief sur une grille et aux lieux connus : aucun point émergé, aucun trait de côte
  ne bouge ; `terrain.ts` et `trace.wgsl` donnent le même fond. Témoin : un sol émergé déplacé exprès est vu.
- **Réseau** : deux versions du jeu ne diffèrent que sous l'eau.
- **Les cartes lisent aussi cette profondeur** (`src/chart/worlds.ts groundOf`, `src/ui/mapview.ts getEdmundsSheet`), en direct, sans cache : elles suivront. Leurs dégradés de bleu (0 à 320 m, quelques dizaines
  de mètres) sont à revoir à l'image, et `docs/progress/cartes/40-edmunds-camp.jpg` à refaire. Le test vérifie donc aussi que l'ensemble des points sous l'eau est exactement le même avant et après.

## 4. Parité avec la Terre

| Effet | Sur Edmunds | Lot |
|---|---|---|
| Rouleaux, écume, va-et-vient | pareil, avec sa houle | ME2, ME3 |
| Sable mouillé, plage | pareil, sable ocre | ME3 |
| Fond à travers l'eau, roches, caustiques | pareil, fond exact ; détail fin ajouté | ME3 |
| Vue sous l'eau, ligne d'eau | pareil | ME4 |
| Raccord avec la mer lointaine | pareil | ME1 |
| Reflets et ombres des appareils | pareil | ME5 |
| Souffle des moteurs | Ranger, Lander | ME5 |
| Marcheur dans l'eau, traces | pareil | ME5 |
| Son des vagues | pareil | ME5 |
| Pluie, brume, nuages | pareil | ME4 |
| Nuit | étoiles, Gargantua, lueur vivante ; pas de Lune | ME4 |
| Réglages, résolution | les mêmes | ME2 |
| Herbiers | **absent** : aucune plante marine n'est décrite sur Edmunds | à confirmer par Sam |
| Marée | **absente** : la même face toujours vers son étoile | à confirmer par Sam |
| Navires, phares, ville | **absents** : il n'y en a pas | à confirmer par Sam |

**« Voire mieux »**, à proposer en images : le reflet de Gargantua et des murs de canyon dans les vagues ; la lumière de fin de journée,
permanente ; aucun relief qui arrive en retard, donc aucune mer fausse à l'arrivée ; l'eau turquoise sur sable ocre.

## 5. Les lots

| Lot | Contenu | Fini quand |
|---|---|---|
| ME0 | Images de départ des cinq rivages de l'étude (A à E) ; coût actuel | planche et mesure, avant toute ligne de code |
| ME1 | Le contrat `SeaWorld` ; la Terre passe par lui sans changer ; la mer proche s'ouvre sur Edmunds et se raccorde à sa mer lointaine | image de la Terre identique ; eau visible à A et B |
| ME2 | La houle d'Edmunds, dans le panneau météo | rouleaux à A |
| ME3 | Le fond redessiné ; sable, roche, eau, balance des blancs | test « la terre ne bouge pas » ; rouleaux à C |
| ME4 | Sous l'eau, temps, nuit, Gargantua | mêmes vues que la Terre |
| ME5 | Appareils, marcheur, son | chaque effet a son test |
| ME6 | Mesures, puis optimisation commune aux deux mondes | §6 |

Chaque lot se montre côte à côte, Terre et Edmunds, aux mêmes vues : bord, rouleaux, 40 m, sous l'eau, couchant, nuit.

## 6. Le coût

- **Plafond de départ** : ce que la mer proche ajoute sur Terre, à 75 % : +5,8 à +9,5 ms sur M1 Max, +14 à +38 ms sur kerr-mini, coût
  accepté provisoirement par Sam. Edmunds ne doit pas dépasser ces valeurs. **Le coût d'Edmunds n'est pas mesuré** : ME0 le dit.
- **À gagner sur Edmunds** : pas de tuiles ni de rivage recalculé. Une fenêtre de côte coûte 0,5 à 0,8 s de processeur (calculé par
  l'étude), à découper ou à mettre dans le worker.
- **Un gain se fait dans le cœur commun**, et se mesure sur les deux mondes.

**ME0, le départ** (30 déc. 2026, M1 Max déjà chaud, 1440 × 810, e2e `near-edmunds`, un passage, [les quinze vues](progress/mer-edmunds/me0-depart.jpg)), temps GPU de toute l'image, en ms :

| Rivage | bord | rouleaux | 40 m |
|---|---|---|---|
| A, plage à rouleaux | 20,2 | 17,4 | 27,6 |
| B, côte turquoise | 22,6 | 19,2 | 24,4 |
| C, grève plate | 14,7 | 13,2 | 17,5 |
| D, rivière de canyon | 19,4 | 17,5 | 21,4 |
| E, falaise | 23,1 | 21,1 | 23,6 |

Vu : l'eau s'efface dans une bande brune floue au bord, aucune vague ne casse, le fond ne se voit pas ; en C, la mer et le sable ont la même couleur.
**Edmunds dépasse déjà 16,7 ms (60 images/s) presque partout, sans la mer proche** : l'optimisation (ME6) devra porter aussi sur le reste.

**ME1, premier état** (30 déc. 2026, M1 Max déjà chaud, un passage) : la mer proche se dessine sur Edmunds à A et B, avec rouleaux, écume, fond et caustiques. Image entière, bord / rouleaux / 40 m :
A 35,5 / 30,0 / 40,9 ms, B 31,0 / 28,8 / 33,2 ms, soit +8,4 à +15,3 ms sur le départ. **Au-dessus des +5,8 à +9,5 ms de la Terre** ; la sonde de lumière, qui n'était pas calculée ici avant, y compte peut-être.
Le piège des pixels non ombrés (§7, 1) est évité : l'eau se reconnaît à sa hauteur, sans marque. **À régler** : le raccord vers 700 à 1 500 m ; le bord du sable mouillé, en dents ; la teinte à côté de la Terre.

## 7. Ce qui peut faire échouer

1. **L'image ombrée à un pixel sur deux ou quatre** sur Edmunds : la mer proche reconnaît l'eau à sa marque, que les pixels
   reconstruits n'ont pas. À trancher dans ME1.
2. **La teinte** : le sol et l'eau d'Edmunds passent par une balance des blancs que la mer proche ignore.
3. **Le repère** : un reste d'ellipsoïde lirait un rivage décalé de jusqu'à 21 km.
4. **Les noyaux** : ceux d'Edmunds sont déjà lourds ; la marque de l'eau ne doit rien ajouter ailleurs.
