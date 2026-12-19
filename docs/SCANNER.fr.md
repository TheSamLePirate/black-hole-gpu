# Le scanner

*[English version](SCANNER.md)* — *à jour au 2026-12-18*

Chaque appareil porte un scanner : le F-35B/C, l'A320, le Ranger, le Lander, l'Endurance et le drone. Il marche aussi à pied.
Une onde part de l'appareil et balaie la vue. Le scanner montre ce que le vaisseau sait du monde : sa grille, ce qu'il a reconstruit
de la Terre et ce qu'il attend encore, le relief, les objets, la physique de l'espace. Il lit le monde mais ne pilote jamais : il ne
change rien au vol.

## 1. Les gestes

| Geste | Effet |
|---|---|
| ⇧@ appui bref (⇧< > sur un clavier de PC) | **Une onde** dans le mode courant. Elle part de l'appareil, révèle la vue, puis s'estompe en 4 s environ. Si le scan tenu est allumé, l'appui l'éteint avec son effet de disparition |
| ⇧@ deux appuis rapprochés (< 350 ms) | **Le scan tenu** : le mode reste sur la vue, à intensité basse, jusqu'au prochain appui |
| ⇧@ maintenu (> 300 ms) | **La roue des modes** (structure, chargement, relief, identification, espace, et « tenu »). La relâcher lance l'onde dans le mode choisi |
| ⌫ Retour arrière | Coupe tous les automatismes, et le scan tenu avec eux |
| Manette / HOTAS | L'action liable `scanner` (Paramètres › Commandes) |

@ seule garde les leurres du F-35.

## 2. Les cinq modes

Chaque mode a sa couleur, son son d'onde (accordé au mode) et son bandeau. Le bandeau est la ligne du haut de la vue : le mode, la
légende, puis les faits.

### Structure : la grille du monde
- Le graticule sur la figure du corps (WGS84 pour la Terre), les côtes et les frontières, le maillage vrai du sol, et les contours
  des bâtiments, des ponts et des arbres.
- **Le point visé ⌖** : un réticule sur le sol au centre de la vue, ou sur le premier sol sous ce centre. Il donne :
  - sa latitude et sa longitude ;
  - sa distance et sa hauteur ;
  - le niveau de ses tuiles (« relief z13 · ortho z17 »). ↓ veut dire qu'une tuile plus grossière la supplée ; … qu'une tuile est
    encore en route.

### Chargement : ce que le vaisseau a reconstruit
- Chaque tuile de relief et d'imagerie de la Terre est colorée par son état : **dessinée** (vert), **suppléée** (jaune : une tuile
  plus grossière à sa place), **en attente**, **en route**, **en échec** (par exemple les 404 de l'IGN en mer). Une tuile tout juste
  arrivée brille 1,5 s.
- Le bandeau compte les tuiles de chaque état. Ses faits donnent :
  - les cellules de bâtiments (chargées/voulues) et la forêt (ses arbres, prête ou en chargement) ;
  - les sources des données (IGN, swisstopo, ACT, USGS, Mapterhorn, ou Terrarium/SRTM) ;
  - le débit en tuiles par seconde, et le temps restant (« tout est là » quand rien ne manque).

### Relief : la topographie
- Les hauteurs sur la mer (géoïde EGM2008) en teintes hypsométriques sous un ombrage de cartographe.
- Les courbes de niveau, dont le pas suit l'altitude ; les maîtresses plus claires.
- Les pentes de plus de 15° hachurées, et le sol au-dessus de l'appareil en rouge, à la manière d'un TAWS.
- **Les terrains où se poser** : des croix vertes sur un sol ferme, dégagé et nu, à moins de 3 km, de pente inférieure à 2,5°. L'eau,
  les bâtiments et les objets sont exclus.
- **Les sommets ▲** : les points hauts locaux de la vue, étiquetés de leur hauteur (6 au plus). Le bandeau donne le sol sous
  l'appareil et la hauteur de l'appareil.

### Identification : ce qu'il y a
- Les classes du raster en couleurs : bâtiments, ponts, pylônes, éoliennes, arbres, eau.
- Une douzaine d'étiquettes au plus, avec la distance dans vos unités, posées au passage des fronts :
  - le trafic, les navires et les objets de la carte ;
  - **les bâtiments ↕** avec leur hauteur au-dessus du sol qui les entoure.
  - **les phares** (PHARE) à moins de 40 km dont la lanterne est au-dessus de votre horizon, avec leur feu tel que l'écrivent les
    livres des feux (« Phare du Créac'h · Fl(2) W 10s 32M »), de jour comme de nuit.
- Les pistes du radar du F-35 : la piste **accrochée** est marquée en rouge, la piste **désignée** en ambre, et elles passent en
  premier.

### Espace : la physique
- L'orbite parcourue autour du corps le plus proche (la conique du HUD), le prograde, la sphère d'influence.
- Autour d'une planète, **les lignes du champ** : des chevrons qui tombent vers l'intérieur, et les équipotentielles en tirets à
  1,5, 2 et 3 rayons.
- Autour du trou noir :
  - l'ombre, l'ISCO, les anneaux de 10 M et 20 M, aberrés ;
  - **l'ergosphère** (magenta en tirets) et **l'horizon** ;
  - **les chemins de la lumière** : la grille du ciel courbée par la lentille.
- Chaque tracé a un liseré sombre pour rester lisible sur le disque.
- Les faits du bandeau donnent les chiffres de l'orbite tels que le HUD les calcule : la vitesse autour du corps, les hauteurs de la
  périapside et de l'apoapside (aucune sur une trajectoire non liée), et près du trou le rythme du temps propre dτ/dt.

## 3. Réglages (Paramètres › Scanner)

| Réglage | Défaut | |
|---|---|---|
| Mode | structure | Le mode des prochaines ondes (aussi choisi par la roue) |
| Intensité | 0,8 | 0,2 … 1, le poids du scanner sur l'image |
| Étiquettes | oui | Les étiquettes et le bandeau |
| Son | oui | L'onde et le bourdon du scan tenu |

## 4. TARS et l'automatisation

- Demandez à TARS : « scanne le relief », « garde le scan de chargement », « que voit le scanner ? ». Son outil `scanner` prend
  `pulse`, `hold_on`, `hold_off`, `mode`, `stop` et `status`.
- `__bh.scanner` fait de même : `pulse(mode?)`, `hold(on, mode?)`, `mode(m)`, `stop()`, `state()`. `state()` rend :
  - le point visé ;
  - les sommets et les bâtiments vus ;
  - les faits du bandeau.

  Voir [BH-API](BH-API.md).

## 5. Ce qu'il est, et ses limites

Le scanner dessine par-dessus l'image finie, après la mesure de la lumière : il ne change donc jamais l'exposition. L'appareil n'est
jamais recouvert. Éteint, il ne coûte rien. Son coût allumé a été mesuré à J0 le 18 déc. 2026 :
- la passe elle-même : 0,3 à 0,4 ms sur un M1 Max, 0,7 à 0,9 ms sur un Mac mini M1 ;
- le mode structure redessine aussi le maillage du sol, ce qui coûte plus (jusqu'à ≈ 4,7 ms sur le mini).

Les limites, dites franchement :
- Les étiquettes et les sommets viennent d'une grille de 48 × 27 points de la vue, lue quelques fois par seconde. La hauteur d'un
  sommet est celle du point échantillonné : le vrai sommet est à une case de grille près.
- Les terrains où se poser sont une lecture de la pente et de ce qui couvre le sol. Ce n'est pas une aire certifiée.
- L'ergosphère et l'horizon autour du trou sont un schéma, dessiné sans la lentille. La grille courbée suit la déviation en champ
  faible au second ordre : elle est fidèle loin du trou, seulement indicative près de l'ombre.
- Près du sol, le scanner s'appuie sur le raster (le mode tracé n'y sert pas).

Référence du code : [PLAN-SCANNER-AAA](PLAN-SCANNER-AAA.md), [GRAPHICS-PIPELINE](GRAPHICS-PIPELINE.md) E21.
