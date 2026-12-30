# Plan : la mer haute qualité sur Edmunds, AAA+ (30 décembre 2026)

**État : ME0 à ME5 faits et fusionnés dans `main` le 30 déc. 2026 avec l'accord de Sam ; ME6 (optimisation) commencé** (branche `feat/mer-optim`).
Sam garde l'eau vert-bleu, demande la scène « Edmunds, la plage à rouleaux », et laisse au registre la marche d'un mètre au bord de l'eau.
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

**Sur kerr-mini, avec et sans la mer proche** (30 déc. 2026, plein écran, 1440 × 810, image entière en ms, deux passages de chaque ; sans : 0210217b6, avec : bce9368b8, donc avec la houle,
les fonds creusés et l'air dans la sonde, avant toute optimisation) :

| Vue | sans | avec | écart |
|---|---|---|---|
| A bord | 59,4 / 59,1 | 97,8 / 96,2 | +37,8 |
| A rouleaux | 47,4 / 47,3 | 77,3 / 75,8 | +29,2 |
| A 40 m | 74,8 / 74,0 | 110,1 / 111,0 | +36,1 |
| B bord | 58,8 / 59,3 | 81,0 / 79,7 | +21,3 |
| B rouleaux | 52,5 / 55,2 | 78,6 / 77,1 | +24,0 |
| B 40 m | 67,6 / 69,0 | 91,5 / 91,2 | +23,0 |
| C bord | 39,6 / 39,6 | 74,6 / 72,8 | +34,1 |
| C rouleaux | 32,7 / 32,9 | 61,0 / 61,1 | +28,3 |
| C 40 m | 46,5 / 46,7 | 88,4 / 90,9 | +43,1 |
| D bord | 56,2 / 56,6 | 83,3 / 83,5 | +27,0 |
| D rouleaux | 49,0 / 50,9 | 74,3 / 73,6 | +24,0 |
| D 40 m | 60,2 / 60,5 | 90,6 / 91,0 | +30,4 |
| E bord | 63,4 / 64,1 | 87,9 / 87,1 | +23,8 |
| E rouleaux | 60,3 / 60,4 | 84,1 / 83,7 | +23,6 |
| E 40 m | 66,4 / 66,2 | 96,0 / 98,0 | +30,7 |

Bruit : 2,7 ms au plus entre deux passages. **La mer proche ajoute 21,3 à 43,1 ms**, au-dessus du plafond de la Terre (+14 à +38). Edmunds seul prend déjà 33 à 75 ms,
au-dessus des 33,3 ms (30 images/s) sur toutes les vues sauf les rouleaux de C.

**Les passes** (profileur, même passage) : l'ombrage du sol d'Edmunds (`body lite`) domine, 16 à 58 ms ; puis celles de la mer (`drawing` 5 à 10 ms, `look` 3 à 15). Leur somme
dépasse l’image de 34 à 72 % : elles se chevauchent, ces parts ne s'additionnent pas. **`display` (14 à 19 ms) n'est pas un poste** : GRAPHICS-PIPELINE §8.3 l'a établi sur Terre
(16 à 17 ms affichés pour une passe qui attend les autres) ; pas redosé sur Edmunds. Les nuages en volume n'y paraissent pas : la scène n'a pas de météo.

**ME6, premier gain** (30 déc. 2026, kerr-mini, 3e12d53d5, runs `20261230-080450` et `081034`) : l'eau que la mer proche recouvre n'est plus ombrée par le jeu. Même vue, l'ancien ombrage remis
(`liteSkip` 1024) puis retiré, deux fois chacun ; 4,5 ms au plus entre deux répétitions. Dernière colonne : l'écart au départ sans mer proche (0210217b6), deux commits différents.

| Vue | eau ombrée | non ombrée | gain | face au départ |
|---|---|---|---|---|
| A bord | 97,2 | 72,3 | −24,8 | +13,1 |
| A rouleaux | 76,2 | 51,9 | −24,3 | +4,6 |
| A 40 m | 111,7 | 76,7 | −35,0 | +2,3 |
| B bord | 80,9 | 67,9 | −13,0 | +8,9 |
| B rouleaux | 78,4 | 61,3 | −17,1 | +7,5 |
| B 40 m | 90,7 | 73,9 | −16,8 | +5,6 |
| C bord | 76,2 | 58,5 | −17,6 | +18,9 |
| C rouleaux | 60,7 | 47,7 | −13,0 | +14,9 |
| C 40 m | 89,6 | 66,6 | −23,0 | +20,0 |
| D bord | 84,2 | 60,2 | −24,0 | +3,8 |
| D rouleaux | 75,0 | 56,9 | −18,1 | +6,9 |
| D 40 m | 93,7 | 62,0 | −31,6 | +1,7 |
| E bord | 87,2 | 56,2 | −31,0 | −7,5 |
| E rouleaux | 84,5 | 59,7 | −24,9 | −0,7 |
| E 40 m | 96,4 | 60,1 | −36,3 | −6,2 |
| A bord, repris à la fin | 99,6 | 73,7 | −25,9 | +14,4 |
| A rouleaux, repris à la fin | 75,8 | 51,2 | −24,7 | +3,8 |
| A 40 m, repris à la fin | 111,7 | 75,9 | −35,8 | +1,5 |

**−36,3 à −13,0 ms.** La mer proche tient donc sous son plafond terrestre ; toutes les vues restent au-dessus de 42 ms, à cause du reste de l'image, le sol d'abord.

**Budget proposé pour l'image entière d'Edmunds sur kerr-mini** (30 déc. 2026, objectif, rien d'atteint) : 33,3 ms, la cible de 30 images/s de Sam ; plancher 41,7 ms (24 images/s).
Treize vues sur quinze dépassent ce plancher sans la mer. Part visée : sol 13 ms, mer proche 11 ms, tout le reste (forêt, oiseaux, sonde, finition) 9 ms. Chaque part se vérifie par une coupe, allumée
et éteinte sur la même vue, pas par le profileur, dont les passes se chevauchent. L'image ne baisse pas pour y arriver.

**ME1 à ME5, l'image** (30 déc. 2026, M1 Max) : [Terre à gauche, Edmunds à droite](progress/mer-edmunds/me3-terre-edmunds.jpg), bord, rouleaux, 40 m, sous l'eau. Raccord au large, bord du sable, reflet du ciel,
eau des canyons : réglés.

**ME4 et ME5** (30 déc. 2026, M1 Max, [planche](progress/mer-edmunds/me4-me5.jpg)) : couchant (18° N, 93° E), nuit, orage, nuages, vus ; les nuages en volume se reflètent. Le souffle des jets creuse et blanchit
l'eau, l'ombre du vaisseau tombe sur l'eau et sur le fond, le marcheur entre jusqu'à la taille, la mer s'entend : e2e `near-edmunds-craft`. Le souffle est éprouvé avec une poussée imposée, pas en vol piloté.
La teinte : gardée vert-bleu (Sam, 30 déc.). Reste à trancher : l'eau du canyon E, très claire comme son ciel. Pas regardé : Gargantua au ras de l'eau. Le son est émis, pas écouté.

**ME3, la terre n'a pas bougé** (30 déc. 2026, `main` e612f98cb contre 434171f68, calculé) : 779 692 points. Globe à trois finesses, 6 000 traits de côte à 5 mm près, carrés de 3 km autour du camp, des sept
autres sites du jeu et des rivages A, C, D et E : aucune hauteur différente, aucun signe de profondeur différent, aucun climat ni canyon changé, aucun fond remonté. La mission 7 ne nomme aucun lieu au sol.
`tests/sea-world.test.ts` en garde soixante.

**Ce que le fond redessiné touche** : les côtes des vraies mers seulement (champ des continents sous 0,06), 3,3 % des 3 000 rivages tirés au hasard, ceux dont la pente était presque nulle, comme C ; elle y est de
1,8 % en médiane sur 50 m. Les autres rivages bordent des bassins de quelques kilomètres déjà pentus (16 à 25 % en médiane) : fond inchangé, pas de houle, les vagues du vent seules. **A, B, D et E sont de ceux-là** :
leurs rouleaux sont ceux du vent, leur fond est celui d'avant.

**Où la houle se voit, et une plage** (30 déc. 2026, acceptée par Sam : la scène « Edmunds: the surf beach » de `settings.ts`) : la houle n'arrive que sur les vraies mers, qui n'ont que 3,3 % des rivages tirés au hasard. Aucun lieu proposé par le jeu n'y est : le
seul au bord de l'eau, la côte turquoise (B), borde un bassin. Les vraies mers ne manquent pourtant pas : en tirant au hasard du côté éclairé, 9 163 plages tournées vers la houle en 25 s de calcul. **Proposée : 35,34287° N,
158,99147° E**, mer au nord-ouest, étoile à 50° de haut, fond de 3 % en pente régulière, de la verdure sur la côte : [bord, rouleaux, 40 m](progress/mer-edmunds/plage-houle.jpg) (`EDM_SHORES=f`), 23,8 / 23,9 /
28,7 ms sur le M1 Max. L'ajouter, c'est une scène de plus dans la liste, « Edmunds, la plage à rouleaux » ; rien d'autre ne change. Une seconde, à 57,8° S, est écartée : le relief y a une marche d'un mètre au
bord de l'eau (registre).

**M1 Max, la mer proche en place** (30 déc. 2026, 9f97ee5a0, 1440 × 810, image entière en ms ; un passage commencé à 52 °C, régulateur « Nominal », fini « Heavy » à 95 °C) :

| Rivage | bord | rouleaux | 40 m |
|---|---|---|---|
| A | 27,8 | 19,7 | 29,5 |
| B | 26,9 | 23,0 | 27,6 |
| C | 23,9 | 19,8 | 24,6 |
| D | 21,7 | 21,9 | 22,0 |
| E | 20,3 | 21,3 | 21,7 |

**34 à 51 images/s : la cible de 60 (16,7 ms) n'est tenue nulle part.** Un second passage, lancé machine chaude, redonne douze vues à 3,2 ms près et trois aberrantes (C 40 m 85,6 ; D bord 70,7 ; D rouleaux
67,1), **inexpliquées** : un écart d'un facteur trois ne s'explique pas forcément par la chaleur seule, et un joueur joue sur une machine chaude. À rejouer à l'étape d'optimisation, fréquence du GPU et mémoire relevées ; C repris machine froide : 23,3 / 19,8 / 25,1. L'écart avec ME0 n'est pas donné : ME0 avait été pris machine chaude, en un passage.

**Pistes pour le sol d'Edmunds** (`body lite`), à dérouler à l'étape d'optimisation. Ce que le poste coûte seul n'est pas connu : 16 à 58 ms au profileur, eau comprise, passes qui se chevauchent, et l'eau
non ombrée en a déjà rendu 13 à 36. Première tâche : mesurer chaque piste par une coupe allumée et éteinte ; son gain maximal est ce que la coupe rend.

| Piste | Pourquoi | Risque pour l'image |
|---|---|---|
| Le relief lu dans les hauteurs déjà calculées par le raster | la formule entière (seize octaves de bruit et plus) tourne quatre fois par pixel : une hauteur, trois pour la normale | la finesse à moins de 2 m, à garder par la formule |
| Les champs de climat (`edmundsMacro`) dans une texture | treize octaves, recalculées au moins cinq fois par pixel, pour des champs larges de centaines de kilomètres | nul si la texture est assez fine |
| L'ombre du relief dans une carte, comme sur Terre | une marche par pixel vers l'étoile, qui ne bouge pas | les ombres fines près de l'œil |
| Un noyau par sorte de sol (sable, roche, canyon) | sur Apple, un gros noyau paie le code qu'il contient | nul |

## 7. Ce qui peut faire échouer

1. **L'image ombrée à un pixel sur deux ou quatre** sur Edmunds : la mer proche reconnaît l'eau à sa marque, que les pixels
   reconstruits n'ont pas. À trancher dans ME1.
2. **La teinte** : le sol et l'eau d'Edmunds passent par une balance des blancs que la mer proche ignore.
3. **Le repère** : un reste d'ellipsoïde lirait un rivage décalé de jusqu'à 21 km.
4. **Les noyaux** : ceux d'Edmunds sont déjà lourds ; la marque de l'eau ne doit rien ajouter ailleurs.
