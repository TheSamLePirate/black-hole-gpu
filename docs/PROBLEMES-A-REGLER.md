# Problèmes à régler

Problèmes constatés, pas encore réglés. Chaque entrée : la date (UTC), ce qui est mesuré ou observé et sa source, la cause
connue ou supposée, la piste. Une entrée réglée est barrée avec le commit qui la règle, pas effacée.

## La file du MacBook : le délai d'un test court pendant qu'il attend son tour (1er janvier 2027, M1 Max)

- **Vu** : `bridge-cables`, lancé hors de `lab-run` avec quatre travaux devant lui, a atteint son `--timeout` de 420 s dans la file et échoué sans avoir ouvert Chrome. Le délai de `bun test` part au début du test, l'attente du verrou (`scripts/lib/chrome-lock.ts`) est dedans.
- **En attendant** : lancer l'e2e dans `lab-run`, avec `KERR_CHROME_LOCK=0` pour lui seul ; le délai ne court alors qu'une fois la place obtenue. **Piste** : prendre le verrou avant le test, ou ne pas compter l'attente. **Corrigé par le lot OR0** : le verrou est pris avant le premier test (`tests/e2e/lib/live-preload.ts`), le cas et son contraire dans `tests/lab-run.test.ts` ; vu sur un vrai e2e (`pause`, 9 min d'attente, vert). **Reste** : la durée écrite au journal des verdicts compte l'attente ; à séparer avec les reçus (lot OR1).
- **Voisin, corrigé par la session Cartes** (`562eba058`, `feat/cadrages`, en ligne avec son prochain envoi) : un e2e lancé dans `lab-run` attendait le verrou tenu par son propre parent.

## ~~Étretat : des falaises vertes~~, pas un défaut du jeu : l'IGN était refusé (1er janvier 2027, M1 Max)

- **Tranché** le 1er janv. 2027 : la même vue avec l'IGN montre des falaises à pic et leur craie ([sans, avec](progress/cadrages/etretat-sans-avec-ign.jpg)). Une vue
  côtière prise avec `data.geopf.fr` refusé ne juge donc ni les couleurs ni la forme. Reste, avec l'IGN : des pans sombres, étirés du haut vers le bas (la photo prise
  d'en haut ne voit pas la paroi ; déduit, pas cherché).

- **Vu** sur `f56397db3` : depuis la mer (49,7125 N, 0,1905 E, 60 m), les falaises sont vertes au lieu de blanches. La vue refusait `data.geopf.fr` : la photo
  aérienne manquait peut-être.

## Des mesures de coût lues sur la somme des passes (1er janvier 2027, M1 Max)

- **Vu** : `passesJs` (`tests/e2e/lib/bridge-views.ts`) rend la somme brute des chronos des passes, que plusieurs essais et sondes lisent comme un temps
  d'image. Sur Apple ces chronos se recouvrent ([le piège](GRAPHICS-PIPELINE.md), §8.2) : la passe sous la vague de Miller y paraissait à 14,6 ms. Le
  profileur donne depuis le 29 décembre 2026 le temps sans double compte (`busyMs`, `own`), que cet outil ne lit pas.
- **Portée** : des coûts absolus de passes de **dessin** mesurés ainsi sur les Mac peuvent être trop hauts ; un écart entre deux états du même lancement est
  moins touché. Aucune ancienne mesure n'a été revue.
- **Piste** : faire rendre `busyMs` et `own` à `passesJs`, à côté des anciens chiffres, puis reprendre les seuils des essais qui les jugent.

## Relevés en retirant les appareils des scènes à regarder (31 décembre 2026, `feat/scenes-genre`, kerr-mini)

### ~~Une vue ouverte après celle d'un autre monde part avec ce monde~~ réglé sur `feat/scenes-genre`

- **Vu** : « Sur la Lune » ouverte juste après l'Himalaya, la caméra à 116 km sous le sol lunaire en 20 s ; « Europe : Jupiter au-dessus de la glace » sans son sol.
- **Cause** : le trépied gardait le monde de la scène d'avant (`rig.ref`) : la caméra tournait avec la Terre, à 28 km/s à la distance de la Lune.
  Le défaut existait déjà entre deux scènes au sol ; il n'apparaissait pas quand elles avaient le Ranger.
- **Réglé** : `sceneCut` (`src/controller/rig.ts`), appelé par toute scène et par le chargement d'une sauvegarde.
- **Gardes** : `tests/scene-hold.test.ts`, toutes les vues au trépied de notre système à la suite ; sans la correction, la Lune part de plus d'un kilomètre en 3 s.

### ~~F1 autour de Saturne donnait le F-35 du vol d'avant~~ réglé sur `feat/scenes-genre`

- **Cause** (lue dans le code) : l'appareil est gardé d'une scène à l'autre ; pris sur place, c'était le dernier piloté, où que l'on soit.
- **Réglé** : `craftHere` (`src/game/modes.ts`) : un avion, un hélicoptère ou un drone seulement dans l'air de la Terre (sous 20 km), le Ranger ailleurs.
- **Gardes** : `tests/scene-saves.test.ts`.

### ~~« CRAFT LOST » reste par-dessus la scène choisie ensuite~~ réglé sur `feat/scenes-genre`

- **Vu** : le Ranger perdu au-dessus de Mann, puis Miller, Mann et Edmunds sans appareil : la fenêtre de la perte au milieu de l'image.
- **Cause** : seul un placement la fermait (`tools.onPlacing`) ; choisir une scène, non.
- **Réglé** : `applyPreset` la ferme (`ownLoss.placed`). **Garde** : e2e `scene-kinds`, « a craft lost, then a view ».

### ~~Un petit carré net sur la Terre vue de loin~~ réglé sur `feat/scenes-genre`

- **Vu** (kerr-mini, 00:47 et 01:04 UTC) : 14 à 16 pixels de côté, droit à l'écran, un contenu plus fin que l'image autour ; « La bille bleue » avec et
  sans le Ranger, vers les Caraïbes, puis l'Himalaya à 09:00 UTC. Pas à toutes les prises : absent de deux autres des mêmes vues.
- **Cause** : la Lune, cachée par la Terre, exactement à ces deux points (calculé). Son disque et celui du Soleil ont leur propre petit rectangle, tracé à
  quatre rayons par pixel ; il l'était même derrière la Terre : un carré net de nuages ou de neige.
- **Réglé** : `discBehind` (`src/targeting.ts`), lu par `skyDiscsNow` (`src/main.ts`). **Garde** : `tests/disc-behind.test.ts`, les deux vues, et cinq
  vues où l'astre se voit, jamais pris pour caché.

### ~~Au premier lancement, une vue au sol restait penchée~~ réglé dans l'envoi des scènes

- **Vu** sur kerr-mini : « Un après-midi sur les plaines de la Lune » ouverte pendant que ses shaders compilent, l'horizon penché ensuite, pour de bon. Reproduit en rendant les
  shaders inconnus du cache ; le roulis passe de 3,8° à −3,5°. Avec les shaders déjà prêts, rien.
- **Cause** : la vue tourne doucement pendant une longue attente (`load/wait-rail.ts`, 16 déc.), puis revient. Elle rendait le lacet et le tangage, pas le roulis, que le trépied
  recalcule en route. Déjà possible avant ce lot, mais ces vues avaient le Ranger, dont la caméra n'est pas concernée.
- **Réglé** : le roulis est gardé et rendu avec le reste. **Gardes** : `tests/wait-rail.test.ts`, avec son témoin ; e2e `wait-rail`, « the Moon's plains ».
- **Reste** : pendant l'attente, sur la Lune ou une planète, le lacet tourne autour de l'axe de l'écliptique et non de la verticale du lieu : l'image se penche au lieu de
  balayer l'horizon. **Ouvert.**

### Mann : des lignes sur la glace, comme des courbes de niveau

- **Vu** sur kerr-mini (sonde `probes/scene-frames`, la vue des glaciers de Mann) : de fines lignes parallèles suivent les pentes de la glace. Elles y étaient
  déjà avec le Ranger, avant ce lot : ce n'est pas le retrait de l'appareil. [Planches avant et après](progress/scenes-sans-appareil/).
- **Cause** (confirmée par l'image le 31 déc. 2026 : sans les crevasses, toutes les lignes disparaissent, [avec et sans](progress/cadrages/mann-avec-sans-crevasses.jpg)) :
  ce sont les crevasses de Mann (`mannCrevasse`, `trace.wgsl` et `terrain.ts`), des fentes de 9 m de large en moyenne par le calcul (le code dit 4),
  tracées là où un bruit passe par zéro. Ces lieux sont des boucles fermées à écart constant, comme des courbes de niveau ; de vraies crevasses sont
  des fentes presque parallèles, ouvertes aux deux bouts, en travers de l'écoulement. **Réparé** le 1er janv. 2027 sur
  `feat/mann-crevasses`, pas encore envoyé : Sam a choisi les fentes parallèles et rares (version 4, [quatre images](progress/cadrages/essai-2-mann.jpg)).
- **Trouvé en chemin, réparé dans le même lot** : la glace bleue du fond des crevasses n'était jamais dessinée (la fente était relue après une pente prise à
  150 m, où elle n'est plus). La fente dessinée était à 30 à 50 cm de la fente touchée (arrondi de la direction sur le GPU), soit jusqu'à 7,6 m de hauteur sur
  une paroi : 2 cm au plus maintenant (4 000 lieux, `mann-ground.e2e.test.ts`).
- **Reste ouvert, ancien** : les montagnes de Mann elles-mêmes sont lues avec cet arrondi sur le GPU : 0,39 m d'écart au pire entre le sol dessiné et le sol touché,
  sur les mêmes 4 000 lieux. Piste : le même reste d'arrondi passé à tous les bruits du relief, sur tous les mondes sans cartes.

### Mann : un léger décrochement des crevasses là où le maillage change de finesse

- **Vu** (1er janvier 2027, M1 Max, `feat/mann-crevasses`) : vue de 35 m ou de 180 m de haut, une fente qui passe d'un niveau du maillage au suivant y a un petit
  cran ([planche](progress/mann-crevasses/mann-final.jpg), deuxième et troisième rangées).
- **Cause probable** : les nœuds des deux niveaux ne tombent pas aux mêmes endroits de la paroi. Le plus gros (une fente moins profonde d'un coup) est réparé :
  largeur et profondeur sont continues d'un niveau au suivant (`body-raster.ts bodyHeights`).
- **Piste** : fondre les hauteurs des deux niveaux sur les dernières mailles, pour tous les mondes.

### Mann : le dessous des nuages gelés est granuleux

- **Vu** (1er janvier 2027, M1 Max, sur `main` comme sur `feat/mann-crevasses`) : sous une dalle de glace, le ciel est sombre et semé de points clairs, fixes ou
  en mouvement ([planche](progress/mann-crevasses/mann-final.jpg), avant et après).
- **Cause** : non cherchée. Ce sont bien les nuages : sans eux (`bodyRaster.cloudPipe` retiré), le ciel est bleu et lisse. Leur ombrage est `bodyCloudLite`
  (`trace.wgsl`), sa lumière celle de `nearE`.

### Un programme de dessin qui ne se compile pas ne fait rougir aucun e2e

- **Vu** (1er janvier 2027, M1 Max, `feat/mann-crevasses` avant `5446a2ab8`) : le maillage du sol des autres mondes (`src/system/body-raster.ts`) ne se
  compilait plus, une structure lui manquait. Le jeu reprenait l'ancien calcul sans le dire au joueur : Mann perdait ses nuages gelés, et des images
  ont été montrées ainsi. L'erreur était dans la console et au compteur `gpuErrors`, que les e2e ne lisent pas d'eux-mêmes.
- **Réglé pour ce programme** : son module est lu en entier par `tests/body-raster.test.ts` (témoin : la structure retirée est nommée) et compilé par
  `scripts/check-wgsl.ts`.
- **Reste à faire** : que tout e2e rougisse à la fermeture de la page quand `gpuErrors` n'est pas à zéro, sauf celui qui déclare l'erreur attendue
  (`tests/e2e/lib/app.ts`). Environ 200 fichiers sont concernés : d'abord compter ceux qui en ont déjà.

### À longue focale, un relief lointain est fait de grands segments droits

- **Vu** le 1er janv. 2027 (MacBook, [Cervin à 9 km, champ de 9°](progress/cadrages/essai-2-cervin.jpg)) : la silhouette est en segments de 60 à 80 pixels, très visibles en contre-jour.
- **Cause** (lue dans le code et calculée) : le sol est dessiné sur des grilles fixes autour de la caméra (`terrain-cache-layout.ts` : 9,6, 38, 153, 611 m entre deux points),
  choisies par la distance seule. Au-delà de 3 à 5 km, un point tous les 153 m, quelle que soit la focale. La donnée n'est pas en cause : au sommet, le relevé suisse était en
  cache jusqu'au niveau 16. **Ouvert.** Piste : un anneau de plus, la grille à 38 m posée là où l'on regarde quand le champ est étroit (sous 15° environ), rien sinon.
  Coût estimé, pas mesuré : 66 049 points à cuire quand le regard change de lieu (264 Ko), 131 072 triangles de plus à dessiner avant le tri par l'image. Travail moyen : la
  fenêtre, le raccord avec l'anneau d'à côté, et le traceur qui lit les mêmes tables.
- **Réglé** le 1er janv. 2027 (`feat/zoom-relief`, lot Z1) : la grille à 38 m se pose là où l'on regarde quand le champ passe sous 15°
  ([Cervin avant et après](progress/zoom-relief/cervin-avant-apres.jpg), [Teton et Yosemite](progress/zoom-relief/autres-reliefs.jpg)). Coût sous le bruit (M1 Max ; **rien de mesuré sur kerr-mini**), rien de
  créé sans zoom ; gardé par `tests/terrain-zoom.test.ts` et l'e2e `terrain-zoom`. Le traceur ne la lit pas : une image tracée garde les grands segments.

### Des bâtiments lointains flottaient ou étaient sous le sol : corrigé (1er et 2 janvier 2027)

Question de Sam : « ça peut aussi toucher les buildings qui flottent si ils ont été placés avant le raffinage du relief ? Je crois avoir déjà vu ça ». **Oui.**
Chaque carré de 900 m posait ses bâtiments sur un seul plan, calculé une fois. Chacun a maintenant son pied au plus bas de ses quatre coins et de son centre, sur les triangles du sol dessinés à sa
distance (`src/system/far-feet.ts`, `drawn-ground.ts`) : la règle des bâtiments proches. Rien ne change dans le programme graphique ni dans la mémoire de la carte.
[Planche avant / après](progress/cadrages/batiments-poses-avant-apres.jpg) ; [l'ancien état](progress/cadrages/batiments-flottants.jpg).

| Lieu (M1 Max, sol relu sur la carte graphique) | Bâtiments | En l'air de plus de 5 m | Sous le sol de plus de 5 m |
|---|---|---|---|
| Zermatt | 10 342 | 32,1 → 0,0 % | 61,5 → 3,1 % |
| Naples, côte en pente, dense | 264 221 | 25,7 → 0,0 % | 16,4 → 0,9 % |
| Fuji | 130 896 | 13,6 → 0,0 % | 33,3 → 0,2 % |
| Amsterdam, plate | 809 954 | 0,3 → 0,0 % (plus de 1 m : 7,3 → 0,0 %) | 0,3 → 0,0 % |

- **« Sous le sol » se lit au centre du bâtiment** : ceux qui restent sont sur des versants raides, le côté aval visible. Un long refuge n'y montre qu'un coin. C'est le choix déjà fait de près.
- **Quand** : un carré se montre une fois posé, avec son fondu d'arrivée ; il est reposé si la grille du sol ou le relief changent. Un pied glisse alors en 0,8 s. En vol vers Naples (37 s, 200 m/s),
  le plus grand pas à l'écran est de 1,8 pixel, 99 % sous 1,05.
- **Coût** : image −0,17 ms à Zermatt (ancien/ancien −0,34) et +0,02 ms à Naples (+0,04), donc rien de visible. Processeur : rien quand rien ne bouge ; 0,7 ms par image au plus près de la limite tant
  qu'il reste à faire, et en vol sur une ville dense c'est en permanence ; une image sur 2 193 au-delà de 1 ms (1,5). Mémoire : 48 octets par bâtiment sans altitude, 12,7 Mo à Naples, 40 à Amsterdam.
- **L'IGN après 4,9 km : corrigé le 2 janvier.** Là où le sol est dessiné tous les 153 m, ces bâtiments descendent ou montent sur ses triangles, et reprennent leur altitude exacte quand on approche.
  En l'air de plus de 2 m : Chamonix 7,0 → 0,8 % de 4,9 à 10 km, 18,1 → 0,2 % au-delà ; Marseille 8,8 → 0,0 % et 7,9 → 0,6 %. Ceux qui sont sous le sol dessiné le restent souvent (Chamonix, au-delà de
  10 km, plus de 5 m : 58,6 → 28,6 %) : l'IGN met les toits et les arbres dans ce sol lointain, et un bâtiment posé dessus serait deux fois trop haut. À l'œil, Marseille ne change presque pas.
  Page : 2,9 Mo à Chamonix, 17,8 à Marseille (371 000 bâtiments) ; 0,8 et 1,0 ms au pire par image, le temps de tout poser (plus de 45 s à Marseille, les plus proches d'abord).
- **Trouvé en chemin** : sous une forêt ou un toit de l'IGN, la page perdait la marque « relevé fin » et se trompait de sol, jusqu'à 291 m près de Chamonix. Elle lit maintenant le sol nu.
- **Pas comptés** : lampadaires lointains (`street-far.ts liftOver`, sol pris tous les 110 m environ), clôtures, pylônes. **Pas mesuré** : kerr-mini, iPad.

### Nos essais n'ont pas de bâtiments dans un lieu étranger nouveau (1er janvier 2027)

- **Vu** : Amsterdam et Naples sans un seul bâtiment lointain dans la vraie page d'essai, aucun échec affiché. Le jeu n'est pas en cause : hors du cache, les mêmes carrés arrivent (1 694 et 681 bâtiments).
- **Cause, vérifiée** : le cache des essais garde sans limite la liste des versions d'Overture (`earth-cache.ts ttlOf` regarde le chemin, or la liste est à `/?list-type=…`). Celle du disque date du
  16 novembre ; sa version la plus récente, `2026-10-21.0`, répond 404 : 7 511 réponses « rien ici » gardées sur le MacBook. Avec une liste fraîche, tout arrive.
- **Fait** : l'essai le dit, au premier morceau absent et à la fin (« AUCUN BÂTIMENT à certains endroits : liste Overture périmée »).
- **MacBook** : liste rafraîchie le 1er janvier (accord de Sam), l'ancienne et ses 3,2 Go de fichiers gardés ; les bâtiments étrangers se retéléchargent là où un essai repasse (132 Mo pour Amsterdam et
  Naples). **kerr-mini** : pas touché, il dira « AUCUN BÂTIMENT ».

### Mont Blanc au zoom : vagues et triangles réglés ; restent de fines lignes, venues du relevé de l'IGN (2 janvier 2027)

- **Vu** par la coordination sur la [planche](progress/cadrages/photos-zoom-avant-apres.jpg) (champ 9°, depuis Chamonix, 45,9341 N, 6,8379 E, M1 Max) : les deux motifs couvrent les glaciers, avant comme après. Les photos
  nettes au zoom (Z4) n'en sont donc pas la cause.
- **Les vagues et les triangles : réglés** le 2 janv. 2027 (`fix/refus-ign`, [avant et après](progress/cadrages/ombre-glaciers-avant-apres.jpg)). La grille de zoom (Z1) n'y était pour rien. C'était l'ombre du relief : la marge qui
  empêche une pente de se faire de l'ombre à elle-même était celle d'un sol plat, trop courte sur un versant qui tourne le dos au Soleil. Elle suit maintenant la pente, bornée à 62 m, jamais plus courte qu'avant.
  Ailleurs (Cervin le soir, Yosemite à l'aube), l'image ne change pas plus que le témoin ; coût du sol sous le bruit. Gardé par `tests/sun-shadow-slope.test.ts`.
- **Les fines lignes est-ouest : cause trouvée, pas corrigé.** L'IGN garde son relief au pas de 9,54 m du nord au sud ; nous le demandons au pas de 6,66 m (niveau 14). L'écart entre les deux revient tous les 22,0 m, et
  c'est le pas mesuré dans ses réponses brutes, au glacier comme dans la vallée, pour ses deux relevés. D'est en ouest les deux pas sont égaux : aucune ligne.
- **Portée, déduite, pas vue** : tout le relief de la France, à tous les niveaux. Visible surtout sur une neige lisse, à longue focale.
- **Pistes** : lisser du nord au sud sur un point et demi au décodage (gratuit, un peu moins de détail partout en France), ou demander deux fois plus de points dans ce sens (le double de données). Les deux changent le relief
  de toute la France : à décider avec Sam.

### ~~Nos essais ne comptent pas un refus de l'IGN comme un échec~~ réglé le 2 janvier 2027 (`fix/refus-ign`)

- **Réglé** : un 429 fait échouer l'essai à sa fermeture, et plus rien n'est demandé à ce fournisseur après le premier. Les 403 et 503 sont dits, sans échec. Témoin dans la vraie page : avec un 429 injecté, une seule demande part et
  l'essai échoue ; gardé par `tests/earth-cache.test.ts`.
- **Lu dans le code** : `tests/e2e/lib/earth-cache.ts` n'ajoute à `failed` que les demandes qui lèvent une erreur. Une réponse 429 est transmise à la page et comptée comme reçue : un essai qui s'arrête « au premier
  échec » ne la voit pas.
- **Portée** : Étretat, le 1er janvier, s'appuyait sur ce compteur ; vérifié après coup, ses 62 demandes ont toutes leur réponse gardée sur le disque, donc aucun refus. Le Mont Blanc surveillait les réponses.
- **Piste** : compter à part les 403, 429 et 503 par fournisseur, et les dire à la fin de l'essai.

### Cinq essais unitaires dépassent 5 s quand toute la suite tourne (1er janvier 2027, M1 Max)

- **Vu** : `bun test --parallel` sur `563d94afa`, 28 min, charge 25 à 69 : 7 633 réussis, 5 échecs, entre 5,9 et 7,5 s pour une limite de 5 (`iss-plan`, `shuttle-docking`, `shuttle-prop-flight`, `shuttle-systems-flight`).
  Relancés seuls, tous passent.
- **Piste** : leur donner leur propre délai, sans toucher à ce qu'ils vérifient.

### Une minuterie survit à la perte de la carte graphique (2 janvier 2027)

- **Vu** : carte perdue dans la minute qui suit un zoom : l'ancien `EarthTiles` n'est jamais fermé (`renderer.ts` n'appelle pas `dispose`), et sa minuterie sonne une fois sur la carte morte. Aucune erreur, aucun effet.
- **Piste** : le fermer avec les autres, dans `lost.then`.

### ~~Des arbres lointains flottaient au bord des falaises et des crêtes~~ : corrigé (2 janvier 2027)

- **Deux causes.** L'arbre gardait la hauteur du relevé fin, alors que le sol lointain est dessiné avec un point tous les 38 puis 153 m, qui rabote l'arête. Et au-delà de
  300 m un arbre n'avait pas de tronc : à Étretat, un conifère de 31 m, le pied au sol, semblait suspendu huit mètres au-dessus.
- **Corrigé** : chaque arbre au-delà de la grille à 9,5 m a son pied sur les triangles dessinés à sa distance, dans le décor même (`src/system/tree-feet.ts`) ; ce qui le lit, ombres comprises, suit.
  Et un tronc lointain d'au moins un pixel de large est dessiné, en deux triangles (`scenery-raster.ts`). [Planche avant / après](progress/cadrages/arbres-poses-avant-apres.jpg).

| Lieu (M1 Max, mots relus sur la carte graphique, sol au-delà de 38 m) | Arbres | En l'air de plus de 5 m | Sous le sol de plus de 5 m |
|---|---|---|---|
| Yosemite | 1 657 473 | 6,7 → 0,0 % | 9,9 → 0,0 % |
| Étretat | 248 067 | 7,1 → 0,0 % | 8,2 → 0,0 % |
| Chamonix | 786 048 | 12,8 → 0,0 % | 27,6 → 0,0 % |
| En-Vau | 606 186 | 14,4 → 0,0 % | 15,1 → 0,0 % |
| Yosemite, champ de 9°, grille du zoom comprise | 1 657 473 | 3,9 → 0,0 % | 5,1 → 0,0 % |

- **Coût** (Yosemite, 3,2 millions de cases, le plus lourd) : rien quand rien ne bouge. Quand le sol change, une tranche de forêt par image : 0,17 ms, 0,20 au pire de 81 images ; la forêt entière, une
  seule fois à son arrivée, 0,8 ms. En vol (200 m/s, 7 s, deux fois avec et deux fois sans) : pire image 41,9 et 43,1 ms contre 44,0 et 42,2. Mémoire de la carte : rien de plus que 192 octets.
  Le tronc : sous le témoin sur quatre vues.
- **Pas de saut de plus** : quand une grille du sol avance, l'image change déjà par le sol (voir l'entrée suivante) ; les arbres y ajoutent 3 % à 38 m.
- **Restent** : un tronc de moins d'un pixel n'est pas dessiné, d'où quelques buissons d'En-Vau un peu détachés de la crête ; là où l'IGN met la forêt dans le sol lointain (calculé : au-delà de 5 à 7 km, de 2,5 à 3,5 avec le
  réglage « normal » de la portée du détail), un arbre est posé sur ce sol-là : monté de plus de 2 m pour 1 % des arbres d'En-Vau sur la grille à 153 m. **Pas mesuré** : kerr-mini, iPad.

### ~~Un film qui commence au zoom déforme le relief~~ : corrigé (2 janvier 2027)

- **Vu** (MacBook, Cervin, champ 9°) : grands triangles à la place du relief, de la première à la dernière des 30 images du film. [Avant et après](progress/cadrages/film-zoom-avant-apres.jpg).
- **Cause** : au départ d'un film, le moteur passe de l'horloge de la page à celle du film, 5 à 6 s en arrière ici. Le fondu de la grille du zoom valait alors 7,9 au lieu de rester entre 0 et 1.
- **Corrigé** : le fondu reprend où il en était (`terrain-zoom.ts ZoomPlace`), et la première image d'un film a déjà son relief définitif (`renderer.ts filmOpens`). Même défaut, lu dans le code, pour les ombres d'horizon de la Lune
  et des planètes : corrigé aussi (`frameclock.ts fadedIn`), **pas essayé dans un vrai film**. Sans zoom, rien ne change : l'ancien et le nouveau film diffèrent autant que deux passages de l'ancien.
- **Les autres fondus du sol ne sont pas touchés** : relief, ombres d'horizon de la Terre et bâtiments lointains suivent l'horloge de la page, qui ne recule pas.

### Après le départ d'un film, des rythmes du moteur attendent que son horloge rattrape celle de la page (lu dans le code le 2 janvier 2027)

- **Lu, pas mesuré** (`renderer.ts`, lectures de `frameMs()`) : carte d'ombre du relief redessinée (`sunBuildsAt`), sonde de lumière (`probeAt`, `keyLight`), marée, couleurs du sol (`imageryAt`), exposition après un changement de
  scène (`sceneAt`). Ils ne se déforment pas, ils tardent de quelques secondes de film.
- **Pas l'exposition** : au Cervin, le film a la luminosité de l'image enregistrée à 1 niveau sur 255 près ; seule la capture d'un écran HDR est plus claire.
- **Piste** : une seule horloge pour le moteur, qui garde son élan au départ et à la fin d'un film. Plus large que le défaut ci-dessus : elle changerait tous les films.

### ~~Le « Rendu » d'une image près du sol reste flou au zoom~~ : fait par le dessin du jeu sous 50 km (2 janvier 2027, `feat/rendu-image-raster`)

- **Cause** : il passait par l'ancien calcul, rayon par rayon, qui ne lit ni les photos fines ni la grille du zoom, et n'a ni bâtiments ni lumières de nuit.
- **Corrigé** : [la fiche](FICHE-ZOOM-PHOTO-FILM-2027-01-02.md) §5, [planche](progress/cadrages/rendu-image-avant-apres.jpg). Au-dessus de 50 km, l'ancien calcul reste. Les lampes de nuit y gardent 70 à 76 % de la lumière de l'écran.

### Mode photo près du sol : l'ancien calcul reprend l'image (relevé le 2 janvier 2027)

- **Lu, pas comparé en image** : `main.ts` lâche le dessin du jeu quand le mode photo est ouvert (`rasterHold`), pour affiner la vue immobile. Son PNG est alors celui de l'ancien calcul, sans bâtiments ni zoom net.
- **Piste** : tenir le dessin du jeu sous 50 km, comme au « Rendu ». Accordé par Sam le 2 janvier 2027, même limite et même règle ; lot à part, à faire.

### Un film commence sans la mer proche, et ses lampes de nuit sont quatre fois trop faibles (relevé le 2 janvier 2027)

- **La mer** : elle met environ 15 s à se préparer près d'une côte ; `readiness.ts` ne la connaît pas. Les premières images d'un film lancé aussitôt ont l'eau du large, d'une autre couleur.
- **Les lampes** (rues, voitures, feux) : au moins 1,5 point *dessiné*. Un film au ratio 2 leur donne le quart de la surface. Le « Rendu » d'une image a `renderer.lightScale` (la même part d'image qu'à l'écran) ; pas les films.
- **Pas corrigé** : les deux changent les films.

### Entre 30 et 100 km : marches sur la mer lointaine, et l'ancien calcul sans le reflet du Soleil (relevé le 2 janvier 2027)

- **Vu à l'écran** ([planche](progress/cadrages/terre-de-haut-50-100km.jpg)) : des marches de couleur sur la mer lointaine, nettes à 95 km, à peine visibles à 50 ; des nuages lointains plus flous que ceux de l'ancien calcul. Causes pas cherchées.
- **Ancien calcul** : un Soleil bas n'y fait aucun reflet sur la mer, à 40, 50 et 95 km. Pas regardé plus haut.
- **Fausses flaques** : les marais au nord de la baie de San Francisco, sous le niveau de la mer, se couvrent de plaques d'eau grises.

### Plaques claires sur la mer, au large des côtes françaises : la photo de l'IGN y est vide (relevé le 2 janvier 2027)

- **Vu** : Toulon à 25 km, au « Rendu » d'une image ; l'ancien calcul en montre de bien plus grandes de 3 à 12 km (cause supposée la même, pas vérifiée). Pas vu à l'écran, qui s'arrête à des tuiles moins fines.
- **Cause** (fichiers relus) : au large, `ORTHOIMAGERY.ORTHOPHOTOS` rend du blanc pur là où il n'y a pas de photo ; la tuile 13/4237/3007 l'est à plus de neuf dixièmes. Ce blanc est gardé comme couleur du sol, et la mer le laisse voir.
- **Piste** : au décodage, un blanc pur en mer compte comme « pas de photo » et garde la tuile plus large. Ne pas toucher à la neige : ne le faire que sous le masque de la mer. Images à montrer avant l'envoi.

### Le sol lointain saute quand une grille avance (mesuré le 2 janvier 2027)

- **Vu** en cherchant si les arbres sautaient : Yosemite, même œil, même forêt, une seule grille déplacée comme en vol (60 points). Celle de 38 m change 2,7 % de l'image de plus de 6 %, celle de 9,5 m 0,5 % ;
  témoin sans déplacement : 0,01 %. L'état d'avant le 2 janvier donne la même chose.
- **Cause** : la grille suit l'œil par pas de 64 à 88 points (`terrain-cache-layout.ts terrainWindow`) ; ce qui entre ou sort de la grille fine change de finesse d'un coup.
- **Pas corrigé.** Piste : un fondu des hauteurs là où la grille change, comme pour un relief qui arrive.

### ~~Yosemite au zoom : des arbres semblent flotter devant les parois sombres~~ : les arbres isolés sont sur la pente

- **Vu** le 1er janv. 2027 (MacBook, champ de 8°, parois à 3 km, [planche](progress/zoom-relief/autres-reliefs.jpg)) : quelques arbres isolés, éclairés, se détachent sur une
  paroi à l'ombre. Les mêmes, aux mêmes endroits, sans la grille de zoom : elle n'en est pas la cause.
- **Regardé de près** le même jour (0,8 km) : ils sont aux mêmes places, sur la pente sombre derrière l'arête. Ceux qui flottaient vraiment sont l'entrée des arbres, plus haut.

### ~~Le rectangle « France » de l'IGN couvre Zermatt~~ réglé le 1er janv. 2027 (`fix/petits-restes-cartes`)

- **Réglé** : les tuiles de bâtiments et de routes (BD TOPO, niveau 15) ne sont plus demandées là où la France n'est jamais à moins d'une quinzaine de kilomètres
  (`bdtopo.ts bdtopoNone` : les Alpes et le Pô à l'est de 7,4°, tout l'est de 8,5° au nord de la mer de Ligurie) ; le jeu y prend la suite comme après une réponse vide.
- **Compté** dans la vraie page, tuiles du disque, caméra au-dessus de Zermatt : 2 402 demandes vides avant, 0 après ; même décor (624 bâtiments, 259 581 arbres). Chamonix : 181
  tuiles de bâtiments avant et après. Sur les 157 352 réponses gardées au labo : 7 333 vides dans ces zones, aucune tuile perdue. Garde : `tests/bdtopo.test.ts` (Mont-Blanc,
  frontières, Corse).
- **Reste** : la Suisse à l'ouest de 7,4°, l'Italie proche, la Belgique, la Catalogne et l'Angleterre du Sud sont encore demandées pour rien. Un simple contour « hors de France » perdrait des
  données : l'IGN a des bâtiments jusqu'à 3 km et des routes jusqu'à 11 km à l'intérieur de la Suisse.

- **Vu** le 1er janv. 2027 (MacBook) : deux images du Cervin, en Suisse, ont demandé environ 315 fichiers à l'IGN, dont 306 réponses vides (404) ; aucun refus 429.
- **Cause** : toutes les réponses vides sont des tuiles de bâtiments et de routes (BD TOPO, niveau 15), pas le relief ; lu dans les fichiers gardés. Supposé : elles sont demandées
  d'après un rectangle, sans regarder la frontière. **Ouvert.** Piste : la frontière déjà connue du jeu pour chaque source, demandée aussi pour ces tuiles ; ou, à une première
  réponse vide d'un niveau plus large, ne plus demander ses enfants. Coût estimé : petit travail, aucun coût par image. Pour une image : `earthRefuse: ["data.geopf.fr"]`.

### Miller : un coin gris au bord de l'eau toute proche, et du grain sur la mer vue de dehors

- **Vu** (1er janvier 2027, M1 Max, `feat/miller-sous-la-vague`) : en sortant de la vague géante, un petit coin gris en bas à droite, là où l'eau touche
  l'objectif ; et, hors de l'eau, un grain sur toute la mer, en image fixe ([le passage](progress/cadrages/miller-passage-complet.jpg), images 1, 7 et 8).
- **Cause** : non cherchée. Le coin est sans doute la mer coupée par le plan le plus proche de la caméra. Le grain n'est pas de ce lot, qui ne dessine que
  sous l'eau.

### ~~Miller : la vue de la mer peu profonde est pâle~~ réglé sur `feat/miller-sous-la-vague` (1er janv. 2027)

- **Réglé** : Sam a choisi la vague à trois kilomètres, vue de biais ; elle passe ensuite sur la caméra ([planche](progress/cadrages/miller-sous-la-vague-final.jpg)).
- **Vu** sur kerr-mini, même sonde : peu de contraste entre l'eau et le ciel ; la vue ne montre pas bien ce qu'elle nomme. Une question de cadrage ou
  d'exposition, pas un défaut établi du rendu. **Ouvert** : à recadrer, avec « Croissant sur les Alpes » où la Lune est minuscule.
- **« Croissant sur les Alpes » réglé** (1er janv. 2027, `feat/zoom-relief`, accepté par Sam) : la scène s'appelle « Croissant sur le Cervin », vue du Riffelsee le 25 juillet
  2039, champ de 9° ([image](progress/zoom-relief/cervin-riffelsee.jpg)).
- **Premier essai** (31 déc. 2026, [planche](progress/cadrages/essai-1.jpg)) : pas retenu. Une vague géante à 7 km se lit comme une bande plate ; le Cervin est
  reconnaissable, mais la Lune se perd dans un ciel trop clair. Second essai prêt, pas dessiné (`essai/cadrages`, scènes « ZZ b … ») : Soleil plus
  bas, vague à 3 ou 4,5 km vue de biais. À voir aussi : la vague avance d'environ 24 m/s et finit par passer sur la caméra.
- **Second essai dessiné** (1er janv. 2027, MacBook : [Cervin](progress/cadrages/essai-2-cervin.jpg), [Miller](progress/cadrages/essai-2-miller.jpg)) : les deux
  se lisent. Conseillés : le Cervin en cadre serré, la Lune nette au-dessus du sommet ; la vague à 3 km vue de biais. Rien n'a changé dans le jeu :
  Sam choisit sur image. Mont Blanc et Grandes Jorasses pas dessinés (charge IGN à demander).

## Le Golden Gate filmé au couchant (31 décembre 2026, kerr-mini puis `kerr-cloud`, branche `film/golden-gate`)

Les vues du film sont dans `scripts/media/golden-gate.ts` de cette branche. Images : [façades, dalles, rivage](progress/golden-gate/defauts-2026-12-31.jpg) ; [mer, nuages, suspentes](progress/golden-gate/mer-nuages-suspentes-2026-12-31.jpg).

### ~~La dernière image d'un appareil reste à l'écran, un trait clair d'un pixel~~ réglé sur `fix/contour-appareil-cache` (31 déc.)

- **Vu** dans tout le film ([agrandissement](progress/golden-gate/silhouette-2026-12-31.jpg)). Sam l'a reconnu : « le trait fin, c'est la vue du ranger (la première image de la scène) qui a brûlé l'image ». C'est bien le Ranger de `game:artemis`, la scène où la
  page s'ouvrait, comme beaucoup d'e2e.
- **Cause, mesurée ici** ([planche](progress/craft-hidden/cause-2026-12-31.jpg)) : effacer l'historique (`resetTemporal`) laisse le trait ; vider la texture de l'appareil l'enlève. L'appareil caché (`debugSkipShip`) n'est plus dessiné, donc sa
  texture garde sa dernière image, et l'affichage la posait encore. Seuls ses bords s'y voient : le reste était déjà entré dans l'image d'avant. Une image d'une autre taille refait la texture : kerr-mini, dont la fenêtre change de taille, ne montrait rien.
- **Pour le joueur** : `debugSkipShip` ne sert qu'aux tests et aux films. Un seul lecteur l'atteignait (lu, pas vu) : les flammes et la fumée d'un décollage regardé sans appareil, après un vol.
- **Remède** : un seul endroit dit si l'appareil est dessiné et donne son image (`craftDrawn`, `craftImage`, `renderer.ts`). Preuves : `tests/craft-image.test.ts` ; e2e `craft-hidden`, dix cas sur huit appareils
  ([la navette : vue, défaut remis, corrigé](progress/craft-hidden/navette-avant-apres-2026-12-31.jpg)).

### Le reflet du Soleil coupé par une bande sombre

- **Vu** (planche, en haut à gauche) : une bande nette, sans reflet, sous l'horizon ; elle s'élargit quand l'œil monte. Mer proche coupée. Cause pas cherchée. Vue aussi le Soleil dans le dos (31 déc.) : un trait de quelques pixels à 42 et 55 m de haut, rien à 30 m.
- **La vue** : 31 déc. 2026, Soleil à 4,2°, œil à 37,8268 N 122,4584 O, 24 m (36 m à la fin, 37,8255 N 122,4608 O), visée 37,82146 N 122,4768 O à 193 m, champ 33°, `nearSea: "off"`. Aussi au téléobjectif : 37,8258 N 122,4305 O, 26 m, champ 17°.

### ~~Une vue toute noire avec la profondeur de champ~~ réglé sur `fix/contour-appareil-cache` (31 déc.)

- **Vu** sur le M1 Max (e2e `craft-hidden`, cas « blur »), l'appareil caché : tout est noir. Ce n'était pas le réglage extrême : `bloom` à 0 et `dof` allumé, deux réglages du joueur.
- **Cause** (lue) : le flou prend sa couleur dans les réductions de l'image, faites seulement quand le halo ou les reflets d'objectif les demandent. **Remède** : la profondeur de champ les demande aussi (`encodePost`). Le test exige une vue éclairée.

### Après une coupe, l'exposition s'adapte encore plus d'une minute

- **Mesuré** sur le M1 Max (31 déc., `craft-hidden`, cas « blur », de l'orbite à la baie, l'horloge du jeu arrêtée) : la moyenne du vert monte de 160 à 178 sur 255 pendant toute la mesure, l'exposition de 26,96 à 27,11 EV. Cause pas cherchée : l'œil qui s'habitue,
  ou les données qui arrivent. Le contour n'y est donc pas compté ; les autres cas, au ciel, sont immobiles.

### Près de la Terre, la profondeur de champ floute tout pareil, sauf l'appareil

- **Lu, pas mesuré** : `post.wgsl` `cocOf` borne la distance à 0,001 M, soit environ 150 000 km. Plus près, le flou ne dépend plus de la distance ni de la mise au point ; celle-ci se règle d'ailleurs par pas de 0,1 M. À vérifier à l'écran avant d'y toucher.

### La mer change de calcul le long d'une couture droite sous la caméra

- **Vu** dans la même vue, en bas à gauche (planche, en haut à droite) : d'un côté d'une ligne qui part de sous la caméra vers 215°, les vagues sont nettes ; de l'autre, étirées. Elle suit la caméra. Aucun des réglages de mer essayés ne l'enlève,
  sauf la mer proche, qui la recouvre. Cause pas cherchée.

### Des nuages réduits à leur bord, en anneau

- **Vu** (planche, en bas à gauche) : au couchant, de petits cumulus lointains ont un bord clair et un milieu de la couleur du ciel. Ciel réglé à la main (deux couches, 1 500 m et 4 200 m, 20 à 30 % de couverture), `cloudDetail: "ultra"`. Cause pas cherchée.

### ~~Les suspentes et les haubans absents ou en pointillés de loin~~ réglé (31 déc.), en ligne le 1er janvier 2027 (`ca6f3a0a0`), un quadrillage reste

- **Vu** (planche, en bas à droite) à 1,7 km : le câble et le tablier, rien entre eux. Sur le M1 Max, la même vue les montre à peine en 1800 pixels de large, et en pointillés quand le sol est dessiné à 0,75. Elles font moins d'un pixel.
- **Aussi** en pointillés à Tancarville et à Normandie, à quelques centaines de mètres (e2e `bridge-towers`, 31 déc.), avant comme après le correctif des tours. Déjà vu le 2 décembre : « Millau et le pont de Normandie », plus bas.
- **Cause la plus probable** (`scenery-raster.ts`, `STRUCT_CABLE`) : les pixels d'un câble plus fin qu'un pixel étaient gardés au hasard ; les trous, plus longs que les 3 × 3 pixels où le lissage prend ses bornes, lui faisaient effacer le trait. **Remède** : un pixel sur trois, chacun à son tour, et un tiers au moins jusqu'à 4 km (de moins en moins jusqu'à 8), pour les câbles des ponts seuls. Au Golden Gate, une suspente a la largeur de deux câbles (deux par point : calculé, pas lu).
- **Mesuré** sur kerr-mini (e2e `bridge-cables`, [suspentes](progress/bridge-cables/avant-apres-2026-12-31.jpg), [haubans](progress/bridge-cables/haubans-avant-apres-2026-12-31.jpg)) : à 1,5 km, la part manquante d'une suspente passe de 68 à 32 % — **chiffre périmé le 1er janvier 2027** : la zone lue, un rectangle de 90 à 125 m de haut, dépassait le câble principal et comptait le ciel au-dessus comme des trous (10 % de la zone à 700 m, 28 % à 1,5 km, 39 % à 3 km, caméra fixe ; plus encore quand la caméra glissait). Accord de Sam sur l'aspect : « ok pour les ponts ».
- **Mesuré de nouveau** le 1er janvier 2027 sur M1 Max (`33e86c2a6`, [planche](progress/bridge-cables/golden-gate-avant-apres-2027-01-01.jpg)), chaque suspente lue sous son câble, la caméra ramenée au même départ avant chaque prise en mouvement. Part manquante, avant → après :

  | Distance | Caméra fixe | En mouvement (30 m/s) |
  |---|---|---|
  | 300 m | 1 → 0 % | 1 → 0 % |
  | 700 m | 21 → 0 % | 30 → 1 % |
  | 1,5 km | 31 → 0 % | 51 → 0 % |
  | 3 km | 51 → 2 % | 52 → 0 % |

  Les limites de l'e2e ont changé avant ce passage, avec l'accord de la coordination : 10 % de manque au plus (35 avant) ; témoin, l'ancien tirage vu à 25 % au moins dès 1,5 km (40 avant, atteint avec le ciel). L'essai dit lui-même quand la zone sort du sujet.
- **Coût** : aucun surcoût vu sur M1 Max (sans pont, quatre passages alternés contre l'ancien code) ; variation d'un lancement à l'autre de plus de 1 ms ; kerr-mini non mesuré sans pont. Avec un pont en vue, +0,20 et +0,26 ms sur kerr-mini.
- **Reste, un quadrillage** au pont de Normandie : léger là où les deux nappes de haubans se croisent, près du pylône, et devant la colline sombre à 2 km. À cette distance, caméra fixe, un pixel de l'éventail varie de 2,7 niveaux sur 255 d'une image à l'autre, contre 2,3 avant ; de près, 1,4 contre 2,7. **Scintillement en mouvement : non mesuré.**
- **Millau revu** le 1er janvier 2027 sur M1 Max ([planche](progress/bridge-cables/millau-avant-apres-2027-01-01.jpg)) : à 2 km, les haubans passent de points épars à un éventail complet, fixe et en mouvement ; un pixel y varie de 2,4 niveaux sur 255, caméra fixe, contre 1,3 avant. Les autres vues varient moins qu'avant sur ce Mac : Normandie 3,8 → 2,1 de près et 3,1 → 2,0 à 2 km, Tancarville 1,4 → 1,3, Millau de près 1,4 → 1,3.
  **La règle de l'e2e a changé ce jour-là**, avec l'accord de la coordination : 3 niveaux au plus, sans plus comparer à l'ancien tirage, qui varie peu parce qu'il ne dessine presque rien. Scintillement en mouvement : non mesuré.
- **Reste, des tirets sombres** le long du câble principal du Golden Gate, à 1,5 km : ombrer « rond » à partir de deux pixels au lieu d'un n'a pas suffi. Supposition : la normale lue sur l'autre câble principal, 27 m derrière.

### ~~Des façades de bâtiment sur les tours des ponts célèbres~~ réglé sur `fix/tours-ponts` (31 déc.)

- **Vu** au Golden Gate, des deux côtés, sur les deux tours : des pans bruns à fenêtres sur toute la hauteur ; des plaques claires au tablier et à la pile.
- **Cause** (lue dans les données d'Overture) : elles décrivent les tours comme des bâtiments, en 22 pièces chacune au Golden Gate, dessinées sur celles du pont. **Remède** : le pied des tours des ponts suspendus et à haubans du catalogue rejoint les masques des bâtiments, comme les
  phares (`bridge-catalogue.ts` `notableTowerMaskRings`, `main.ts` `gisMask`). Rien d'autre qu'une tour n'est écarté, liste relue sur les six ponts ; Fort Point et les voisins de Brooklyn restent. Preuves : `tests/bridge-tower-masks.test.ts`, e2e `bridge-towers`.
- **Les arbres et les lampes restent** : une première version des emprises écartait aussi 38 arbres au pied de la tour de Tancarville (compté sur kerr-mini, 31 déc.). Ces emprises-là ne valent plus que pour les bâtiments (`building-masks.ts` `buildingsOnly`).
- **Reste** : quelques secondes au chargement, deux blocs clairs peuvent encore se voir sur une tour lointaine (vu une fois, à 1,9 km). Les dalles sous le tablier, elles, n'apparaissent que pendant le chargement ; pas corrigées.

### Des tours de ponts célèbres placées 20 à 35 m à côté des vraies

- **Mesuré** contre les bâtiments d'Overture (31 déc.) : Millau 3 à 34 m selon la pile, Normandie 21 à 25 m, Akashi 19 et 20 m, Tancarville 3 et 11 m, le Golden Gate 5 et 7 m, Brooklyn 1 et 2 m. Le catalogue les donne à ± 20–50 m, déduites. **Piste** : reprendre
  ces positions, en vérifiant la longueur des travées.

### Tous les littoraux en pente : des triangles de sol pris pour de l'eau

- **Relevé par Sam** (31 déc.) : « pour les litorraux en general, des que ya une pente, ya quelques triangles qui sont pris pour de l'eau alors que c'est clairement du sol, ca se voit par exemple sur la derniere image du pont de sf ». À régler plus tard (Sam).
- **Où** : au pied de la falaise de Marin, une bande claire découpée en triangles entre la roche et la mer ([agrandissement](progress/golden-gate/rive-pente-2026-12-31.jpg) ; [planche](progress/bridge-towers/avant-apres-2026-12-31.jpg), en bas à gauche).
- **Sam précise** : « oui c'est bien cette bande, elle est visible à plein d'endroit. ca touche les 2 mers ». Compris ainsi : la mer proche et la mer du jeu.
- **Cause** (1er janv. 2027, branche `fix/rive-pente`, vue à l'image) : le pixel est sur un triangle du maillage, mais `liteWater` (`trace.wgsl`) tranche terre ou mer avec la hauteur de la donnée à cet endroit.
  Le maillage a un point tous les 9,5 m puis 38 m (au-delà de 1,2 km environ) : son dernier triangle va de la falaise à la mer, et passe pour de l'eau jusqu'à plusieurs mètres de haut. Les deux mers lisent cette même marque.
  Calculé sur le relief mondial, points à 38 m : Marin, 2,3 m de haut en médiane et 8,1 m pour un endroit sur dix ; cap Canaille 2,0 et 4,5 ; Porto 1,5 et 3,8 ; Étretat 0,8 et 1,9. À 9,5 m : 0,7 à 0,9 m en médiane ; à 2,4 m, rien.
- **Correction, sur `main` depuis le 1er janvier 2027, images acceptées par Sam** : sur ces seuls pixels, le rayon continue derrière le triangle, en six lectures du relief ; ce qu'il rencontre d'abord, la terre ou la mer, est ce que le pixel montre (`shoreBehind`).
  Avant et après : [Marin](progress/rive-pente/marin.jpg), [Étretat](progress/rive-pente/etretat.jpg), où l'ancienne règle laissait des trous noirs avec la mer proche, [cap Canaille](progress/rive-pente/canaille.jpg), [de haut](progress/rive-pente/dessus.jpg), [en vol](progress/rive-pente/marin-vol.jpg).
  E2e `shore-slope` ; `sea-under` et `coast-loading` passent. Bora Bora ne change pas : autre défaut. Reste : mer proche éteinte, quelques pixels d'eau au pied de l'aiguille d'Étretat.
  **Coût mesuré après l'envoi** (M1 Max, 2 janvier 2027, définition du joueur) : +0,5 ms en montagne, où la règle ne sert pas, au-dessus de la limite de 0,3 ; +0,2 au large (pas prouvé sous 0,3) ; +0,3 au rivage avec la mer proche (sous la limite de 0,5). Le « aucun surcoût vu » du 1er janvier ne se confirme pas. kerr-mini : non mesuré.
  **Gardée telle quelle pour l'instant** (coordinatrice, 2 janvier ; Sam en est prévenu). **À faire au prochain travail sur ce noyau** : sortir la règle du gros noyau, pour qu'elle ne tourne que sur les morceaux d'écran qui ont un rivage ; ni écrit, ni mesuré, gain au mieux ces 0,5 ms ([GRAPHICS-PIPELINE](GRAPHICS-PIPELINE.md), `shoreBehind`).
- **Premier essai** : la même vue avec la mer proche éteinte, puis allumée.
- **Deux cas sans doute de la même famille** : « Au ras de l'eau, le rivage de Marin est en dents de scie » (ci-dessous) et « Bora Bora : […] de l'eau turquoise dessinée sur la pente » (plus bas). Pour Overclock, avec le lot du rivage.

### Planier : trois arbres flottent à quelques dizaines de mètres au-dessus de l'îlot (relevé le 1er janvier 2027)

- **Vu** (M1 Max, e2e `shore-slope`, vue `planier`) : trois boules d'arbre en l'air, et une plus bas, là où la photo a le phare. **Supposition** : la hauteur de végétation de l'IGN prend la tour pour des arbres (`ign-canopy.ts`). Pas cherché.

### ~~Porto (Corse) : une butte sombre sort de la mer, dans le golfe~~ (relevé et réglé le 1er janvier 2027, `fix/butte-lidar`)

- **Vu** (M1 Max, e2e `shore-slope`, vue `butte`, œil à 42,2655° N, 8,664° E) : une masse sombre de plusieurs dizaines de mètres, au bord en escalier, à gauche de la vue. Sans la mer proche, `liteWater` en peignait le bas en eau ; avec elle, il restait un trou noir. Depuis `fix/rive-pente`, elle se voit entière, avec les deux mers.
- **Mesuré à la source** : la carte y met la mer, l'IGN (RGE ALTI) n'a aucune hauteur, Terrarium a 0 m aux niveaux 11 à 14, mais 59 à 65 m à moins de 300 m aux niveaux 9 et 10.
- **Cause** : le LiDAR HD de l'IGN interpole au-dessus de la mer (tuile 16/34345/24262 : 3 226 hauteurs « connues », jusqu'à 49,6 m) ; RGE ALTI n'y a rien. `earth-tiles.ts ignGround` ne retire le LiDAR que là où RGE ALTI le contredit (`lidarYields` rend faux quand RGE n'a pas de hauteur) : la fausse pente reste.
  Même famille que le bloc noir à l'ouest de Giens (10 nov.).
- **Correction** : `earth-tiles.ts clearLidarEdge`. Une hauteur de plus de 3 m que RGE ALTI ne connaît pas s'en va si son relief touche le bord de la couverture du LiDAR ; coupée par le bord de la tuile, elle est jugée sur les neuf tuiles autour (deux demandes de plus, rares). Un îlot a la mer relevée tout autour : il reste.
  Essayé aussi et abandonné, avant d'être envoyé : ôter tout ce que RGE ALTI ne connaît pas effaçait Planier, Cordouan, Tévennec, Ar-Men, des rochers d'If et des Lavezzi.
- **Preuves** : [Porto, If et Planier](progress/rive-pente/porto-butte.jpg) ; vraies tuiles de 32 endroits (niveau 16, trois sur trois), la butte seule touchée : If, Planier, Maïre, Riou, Cordouan, Tévennec, La Vieille, Ar-Men, Fort Boyard et Roches-Douvres (sans LiDAR), Sanguinaires, Lavezzi, Chausey, phare du Four, Tatihou, Groix,
  digue du large, môle de Sète, Giens, salins d'Hyères et d'Aigues-Mortes, polder de Bouin, estuaire de la Loire, pont de Ré, Léman, Mont-Saint-Michel, Étretat, Biarritz, En-Vau, Piana, Gris-Nez. `tests/ign-lidar-sea.test.ts`. Le décor (`ign-canopy.ts`) garde l'ancienne règle pour son propre sol.

### Au ras de l'eau, le rivage de Marin est en dents de scie

- Cas particulier de l'entrée ci-dessus.
- **Vu** depuis la baie, à 20–40 m de haut, le Soleil derrière : la ligne d'eau au pied des collines découpe des triangles clairs. Une route y reste claire sur le versant noir. Cause pas cherchée.

### Huit petits objets sombres en l'air au-dessus de l'accès sud du Golden Gate

- **Vu** (kerr-mini, 31 déc., [agrandissement](progress/golden-gate/objets-en-l-air-2026-12-31.jpg)) : une rangée d'objets en forme de L, posés dans le ciel. Œil à 37,8212° N, 122,4640° O, 30 m, lever du Soleil du 21 juin ; ils sont vers 217–222°, à 2° environ au-dessus de l'horizon. Trafic coupé, vie marine allumée. Absents des deux images suivantes, prises 300 à 500 m plus loin.
- **Cause pas cherchée. Suppositions** : leur rangée suit la route, donc des morceaux de pont ou des voitures du lointain (`street-far.ts`) posés avant que leur sol soit arrivé ; ou des navires posés trop haut. **Premier essai** : la même vue avec `seaLife` éteint, puis sans le lointain des rues.

### Le phare de Mile Rocks est une boîte beige posée sur l'eau

- **Vu** à 5 km depuis la baie (images du film, 31 déc.) : une petite caisse à l'horizon, à gauche de la tour sud. C'est le vrai phare (37,7928° N, 122,5103° O, 1906), reconnu par son cap depuis deux places. Le jeu dessine sa tour en boîte, sans les rochers qui la portent.

### La tour Sutro est un bloc plein

- **Vu** depuis Marin : la tour de télévision, ajourée, est dessinée comme un immeuble de 300 m, seul au-dessus de la ville.

### Au contre-jour, le chemin du Soleil a une tache rectangulaire à l'horizon

- **Vu** depuis la baie, la mer proche en qualité haute : au-delà de la nappe proche, le reflet reprend d'un coup, large et uni, au ras de l'horizon. De la même famille que « le chemin de lumière d'un astre bas s'élargit d'un coup ».

## Écrans du cockpit (30 décembre 2026, `kerr-cloud`, branche `perf/ecrans-cockpit`)

### ~~Sous Linux, la copie des écrans du cockpit vers le GPU arrête la page~~ réglé sur `perf/ecrans-cockpit` (30 déc.)

- **Mesuré** sur `kerr-cloud` (NVIDIA L4, Chrome 159) par la session des serveurs : 12,3 ms en médiane par copie de l'écran du F-35, 12,7 % du fil principal (75 copies en 7,7 s).
- **Cause** (lue dans le code de Chrome 159, confirmée par une trace) : sous Linux, il ramène le canvas entier en mémoire à chaque copie et attend le processus graphique ; pas sur Mac.
- **Mesuré ensuite** : l'A320 y tombe à 10 images/s, trois copies par image ; les deux Macs ne sont pas touchés.
- **Remède** sur `perf/ecrans-cockpit` : une `VideoFrame` par image, sous Chrome Linux seulement. Le jeu corrigé, mesuré sur `kerr-cloud` : A320 13,6 → 37,8 images/s, F-35 43,2 → 56,1, H145 15,7 → 56,7, EC130 34,2 → 59,2,
  navette 13,8 → 45,9 ([étude](ETUDE-COPIE-ECRANS-COCKPIT.md) §7). **Non mesurés sous Linux** : le Ranger, le Lander, l'Endurance.

### Au premier chargement, les arbres autour du Ranger à Kennedy sont noirs

- **Vu** sur `kerr-cloud` (L4, Chrome Linux, 30 déc. 19:33 UTC), sur une image : troncs et feuillages noirs autour du Ranger posé, l'herbe éclairée, pendant que la barre annonçait encore la compilation de « the light probe ». Pas revu une fois chargé, pas cherché.

### ~~L'A320 montre les pages du F-35 pendant ses premières secondes~~ réglé sur `perf/ecrans-cockpit` (30 déc.)

- **Vu** sur `kerr-cloud`, F-35 puis A320 : son atlas d'écrans pas encore dessiné, la texture du F-35 restait branchée (`ship.ts`, `screenBinding`). **Réglé** : noir en attendant. **Pas encore vu à l'écran.**

## Carte graphique perdue sous Linux (30 décembre 2026, `kerr-cloud`)

### La scène « Orbite basse, l'Himalaya » du Kerr Bench bloque la carte NVIDIA

- **Vu** par la session des serveurs, pas revérifié ici : NVIDIA L4, pilote 580.196.11, Chrome 159, Vulkan, 1920×1080, jeu `68f6507`. Carte perdue deux fois dans le banc de Sam, puis à chaque essai de la scène seule (un essai) :
  `Xid 109, CTX SWITCH TIMEOUT`. Images par seconde juste avant : 56, 39, 27, 19 en 4 s. Les neuf autres scènes passent. Sur la RTX 4060 de Louis, cette scène se mesurait le 22 décembre (8 ms par image).
- **Ce que la scène a de particulier** (lu) : c'est la seule du banc où le noyau tracé `main` dessine toute la Terre — le raster s'arrête à 100 km ([ANALYSE-ORBITE-TRACEE](ANALYSE-ORBITE-TRACEE-2026-12-15.md)). Clé 33555168 : la Terre proche,
  le trou de ver et la métrique du trou. Le banc y tourne la vue de 0,25° par image : la cadence qui baisse peut venir de ce que la vue découvre, pas du temps qui passe.
- **Hypothèse affaiblie** : « des images qui s'empilent ». Le jeu n'en garde que deux en vol (`renderer.ts`, `busy`). Reste un calcul trop long dans une seule image ; aucune boucle sans borne n'a été trouvée dans les fonctions de cette clé
  (trois boucles sans compteur dans `trace.wgsl`, celles du décor, absent en orbite).
- **À regarder d'abord**, entre le 22 et le 30 décembre : le Soleil des orbites (4d422b4a3), le Soleil rond (ffeb9c756), les anneaux de l'air vus d'altitude (4bbbc2540), la marche des nuages (02a7eb7ce).
- **Rejouée sur kerr-mini** par la session de coordination (30 déc., `86f6e2722`, 1920×1080, deux passages de 40 s) : aucun arrêt ; la cadence descend puis remonte aux mêmes moments, donc avec l'angle et non avec le temps.
  GPU 22 ms en médiane, 27 à 28 au 95ᵉ centile. Metal : rien de prouvé pour Vulkan.
- **La L4 ne reçoit pas les mêmes réglages** : le mini a un profil (30 ms visés, un rayon pour 8 × 8 pixels) ; la L4 n'en a pas et vise 15 ms, avec une finesse de 3 × 3 sur les scènes légères du même banc. Le jeu affine encore d'un cran
  quand la vue tourne (`motionBlock`). La L4 peut donc tracer bien plus de rayons dans une image que le mini. Sa finesse en orbite, au moment de l'arrêt, n'est pas connue.
- **Essayé sur `kerr-cloud`** (30 déc., 19:42 UTC, site `f38338a`, une carte d'un autre numéro de série que la première) : carte perdue dès la vue **arrêtée, finesse 8 × 8**, à 9 s, après 609 images à 34–56 par seconde. Aucun ralentissement
  avant ; puis 100 % de GPU, 0 % de mémoire, 39 W pendant 4 s, et `Xid 109`. La page répondait encore. Cela écarte la charge d'une image, la rotation, le grain et une carte défectueuse.
- **Hypothèse** : un calcul qui ne finit pas. Lu sans rien trouver : les boucles à pas variable de `trace.wgsl` et `post.wgsl`, la course dans le trou de ver (bornée à 3 000 pas). Pas prouvé.
- **Outil prêt** : `scripts/orbit-cdp.ts --guard` met un compteur dans chaque boucle des shaders (`scripts/lib/loop-guard.js`) ; celle qui ne finit pas est quittée et nommée avec sa ligne. Témoins sur kerr-mini : une boucle sans fin mise
  exprès est nommée et la carte gardée ; la scène normale ne signale rien. Il ne garde pas une trentaine de boucles prises entre des barrières ou des lectures de texture. `--steps cut:<nom>` coupe une passe.
- **En rendu logiciel, rien à en tirer** (kerr-mini, Chrome 159, SwiftShader, deux passages) : son compilateur s'écroule sur le traceur après deux minutes, avant d'en dessiner une image.
- **À faire, si Sam accorde `kerr-cloud`** : la vue arrêtée avec `--guard`. Une boucle nommée : la corriger. Carte gardée sans nom : elle est hors du traceur et de sa sonde de lumière. Carte perdue quand même : couper les passes une à une.

- **La vue de ces essais regardait droit vers le bas** (assiette −86,6°), pas la chaîne : voir l'entrée suivante. Les essais du 30 décembre au soir sur `kerr-cloud` la gardent exprès.

### ~~Les scènes à vue réglée s'ouvrent dans la mauvaise direction après l'attente des shaders~~ réglé (30 déc.)

- **Vu** : « Terre : l'Himalaya depuis l'orbite », composée 45° au-dessus du nadir, montrait la plaine juste sous le vaisseau à chaque ouverture à froid.
- **Cause** : pendant l'attente, le jeu prend la vue du cockpit, puis rendait la précédente en regardant droit devant (`viewReset`), depuis le 15 décembre (C3). La direction de la scène était perdue ; celle du joueur aussi,
  avec sa cible verrouillée et son réglage de vue extérieure.
- **Réglé** (accord de Sam pour la version générale) : la vue revient telle qu'elle regardait (`controller/piloting.ts` `waitMount`). Une scène, un appareil ou une vue choisi pendant l'attente garde la sienne : une nouvelle scène
  au cockpit recevait à la fin le point de vue de l'ancienne. Gardes : `tests/scene-look.test.ts`, `tests/wait-view.test.ts`, sonde `probes/scene-look`.
- **Portée** : les 35 scènes à vue réglée depuis un vaisseau, toutes passées sur kerr-mini ([avant et maintenant](progress/vue-scenes/planche.jpg)). Mercure, Vénus, Mars, Jupiter, Saturne, Titan, Uranus, Neptune, Pluton et la demi-Lune
  s'ouvraient sur du noir, l'astre hors de l'image.
- **L'image reste sombre, et c'est juste** : le Soleil n'est qu'à 13,9° au-dessus du point survolé et l'orbite va vers la nuit (calculé). L'exposition n'a pas été touchée.

### ~~« Europe : Jupiter au-dessus de la glace » vise sous l'horizon, dans la coque du Ranger~~ réglé (30 déc. 2026)

- **Vu** sur kerr-mini (sonde `probes/scene-look`) : la scène règle le regard 54° vers le bas ; on voit le dessus du vaisseau, ni glace ni Jupiter. Même vue sans aucune attente de shaders : ce n'est pas le défaut ci-dessus, qui la cachait.
- **Cause** : Europe montre toujours la même face à Jupiter. La scène était posée à 136° O, du côté qui ne le voit jamais : 45° sous l'horizon (calculé).
- **Réglé** : posée à 70° O, Jupiter y est à une vingtaine de degrés, à moitié éclairé, le Soleil haut ([image](progress/vue-scenes/europe.jpg), kerr-mini). Garde : `tests/scene-look.test.ts` vérifie que chaque scène posée regarde un astre au-dessus de
  son horizon ; l'ancienne place d'Europe y échoue. « Io : Jupiter dans le ciel » est juste : son disque chargeait encore sur la planche.

### ~~Quand le navigateur a perdu la carte, le jeu conseille de recharger~~ réglé (30 déc.)

- **Vu** : après trois pertes, Chrome dessine avec le processeur (`google / swiftshader`) ; le jeu disait « Le jeu n'a pas pu démarrer » et « Recharger » n'y changeait rien.
- **Réglé** : la page dit de quitter complètement le navigateur, en français et en anglais, seulement si la carte a été perdue dans les dernières 24 heures et que le navigateur dessine avec le processeur
  (`gpu-loss.ts` `lostLately`, `ui/startfail.ts`, `tests/startfail.test.ts`). Une machine sans WebGPU ou sans carte garde ses messages. **Non essayé sous Linux.**

## Relevés en faisant la mer d'Edmunds (30 décembre 2026, branche `feat/mer-edmunds`, M1 Max)

### ~~Au couchant, le sol d'Edmunds est noir sous un ciel orange~~ réglé sur `feat/mer-edmunds` (30 déc.)

- **Mesuré** à 18° N 93° E, l'étoile à 3° : le ciel éclaire le sol d'environ 0,33 / 0,15 / 0,07 de l'étoile (sonde) ; le sol en recevait un dixième. À 15° de hauteur, il était juste, à peu près.
- **Réglé** : la lueur ajoutée sous une douzaine de degrés, près du sol seulement (`trace.wgsl`, `skyCol`). **Reste** : arbres et rochers gardent leur ancienne lumière ; deux hauteurs d'étoile mesurées, pas plus.

### Mer proche : le chemin de lumière d'un astre bas s'élargit d'un coup vers 450 m

- **Vu** : couchant d'Edmunds, à 40 m de haut ([première image](progress/mer-edmunds/me4-me5.jpg)) : l'éclat, étroit de près, devient une plaque large entre 450 m et 1 300 m environ. Une marque semblable se devine à l'Almanarre.
- **Cause supposée** : le passage aux vagues lointaines d'Overclock, plus rugueuses ; pas vérifié. **Piste** : comparer la rugosité des deux nappes à leur raccord, dans le cœur commun.

### ~~Porquerolles : une tache de sable aux bords droits sous l'eau~~ réglé sur `feat/mer-optim` (30 déc.)

- **Vu** sur la planche des mouillages. **Cause**, mesurée sur une grille de 160 × 160 : dans les petites criques, la mesure des fonds (115 m par case) compte de la terre, donc aucun fond ; la mer proche en devinait un
  d'après les collines derrière, jusqu'à 18 m au bord, à côté des 1 à 3 m mesurés juste après. La tache était la limite entre les deux.
- **Réglé** (`near-coast.ts` `hint`) : sans mesure, l'eau n'est pas plus profonde que la mesure la plus proche, à 160 m près, puis de moins en moins jusqu'à 320 ; le pied d'un cap, dont la mesure voisine est profonde, ne change pas
  ([avant et après](progress/mer-proche/porquerolles-fond-avant-apres.jpg), `tests/near-coast.test.ts`).

### Un appareil au ras de l'eau : de larges bandes blanches (relevé le 30 décembre 2026, `feat/flotte`, ce Mac)

- **Vu** sur les captures des amerrissages ([planche](progress/flotte/amerrissages.jpg)). Deux causes, lues sur les images, pas encore coupées une à une :
  - F-35, en approche : dans l'air, ses filets de condensation aux bouts d'ailes. Fins près de l'aile, ils passent tout contre la caméra de poursuite et couvrent alors une bande opaque de l'image.
  - Ranger, F-35 au contact : le sillage que le jeu peint sur l'eau (`trace.wgsl` `seaCraftWake`), étiré en aplats aux bords crénelés à 100 m/s.
- **Pistes** : effacer un filet à moins d'une quinzaine de mètres de l'œil ; casser l'écume du sillage dans la longueur, et adoucir son bord.

### Porquerolles : une dalle bleue couvre les hauts-fonds tant que le relief charge (relevé le 30 décembre 2026, ce Mac)

- **Vu** : à 110 m au-dessus de 43,0135° N, 6,2235° E, « Relief · 312 tiles » affiché : une nappe bleue unie, aux bords droits, posée sur les fonds clairs et jusqu'au pied de la plage. Relief chargé, la même vue est juste.
- **Cause** : pas cherchée. **Piste** : l'eau proche et la mer du jeu se partagent la vue par la profondeur ; sur le relief grossier, l'une couvre l'autre. À rejouer en arrivant vite sur l'île.

### En salle, deux joueurs n'ont pas la même vague au même instant (relevé le 30 décembre 2026, `feat/flotte`, ce Mac)

- **Mesuré**, e2e `net-afloat`, deux pages : l'A320 à flot d'Ana, montré à Ben, s'écarte de 12 cm (médiane) de la vague dessinée chez Ben, pour une vague de 26 cm (8 cm pour 18 au passage suivant) ; décalée de deux secondes, la même vague tombe
  plus près (7 cm). Un appareil vu chez un autre peut donc flotter au-dessus de son eau, ou dedans, de la hauteur de la houle au plus. Sa place, son inclinaison et son naufrage, eux, sont justes.
- **Cause** : l'horloge des vagues part de 100 s à l'arrivée de chaque page (`near-sea.ts`, `s.clock`), et leur origine est le point où le joueur a rejoint la côte (`coastAnchor`).
- **Pistes** : (1) une horloge tirée de l'heure de la salle et une origine prise sur une grille commune ; mais loin de son origine, le repère plat de la côte se décale de quelques mètres à 1 km : à étudier avant.
  (2) Chez celui qui regarde, la hauteur moyenne reçue, plus sa propre vague à cet endroit.

### `room-held-told-explore` : un essai de salle échoue parfois sous charge (relevé le 30 décembre 2026, `feat/flotte`, ce Mac)

- **Vu** une fois, dans la suite sur 8 processus : « a crew's console », pas plus de trois relevés reçus en une seconde (l. 253). Relancé : 17 passages sur 17, dont 12 à la fois, puis le fichier entier, 10 sur 10.
- **Cause supposée** : l'attente est en temps réel et n'envoie plus rien pendant qu'elle attend ; pas reproduit. **Piste** : continuer à envoyer les relevés pendant l'attente.

### L'œil à moitié sous l'eau : les collines au loin deviennent du sable nu (relevé le 30 décembre 2026, `feat/flotte`, ce Mac)

- **Vu** : F-35 qui amerrit au large de l'Almanarre, la vue de poursuite un instant au ras de l'eau : au-dessus de la surface, le Mont des Oiseaux est une dune beige, sans ville ni arbres. La vue de poursuite ne plonge
  plus (réglé le même jour) ; une caméra libre au même endroit peut encore le montrer.
- **Cause supposée** : sous l'eau, le fond de l'eau proche est dessiné jusque sur la terre, par-dessus le décor du jeu ; pas vérifié. **Piste** : au-dessus du niveau de l'eau, garder l'image du jeu.

### Edmunds, là où la mer proche n'est pas : le bord de l'eau est dessiné une dizaine de mètres trop bas (relevé le 30 décembre 2026, `feat/mer-optim`, ce Mac)

- **Vu**, rivages A et C, mer proche éteinte : la profondeur qui colore le sol n'est pas celle du pixel, mais celle du dernier pas proche de son ombre, jusqu'à 30 m vers l'étoile (`trace.wgsl`, `shadeNear`). Mer proche
  allumée, aucune différence visible aux quatre rivages regardés.
- **Pas réglé** : avec la vraie profondeur (`liteSkip` 256), l'eau remonte d'une dizaine de mètres sur la plage, avec un bord en escalier (le point est arrondi à un demi-mètre). Le trait de côte dessiné bougerait : à montrer à Sam.
- **Depuis P2** (même jour) : la marche ne lit plus qu'à 8, 20 et 32 m ; la hauteur entre 26 et 32 m est tirée entre les deux dernières lectures (`EDM_OVER`), pour que ce bord reste où il était (41 dB contre 44 entre deux prises).
- **Piste** : la vraie profondeur, son bord adouci sur un demi-mètre.

### Edmunds : une marche de sable d'un mètre, en escalier, au bord de quelques rivages (relevé le 30 décembre 2026, ce Mac)

- **Vu** : à 57,77196° S, 189,14932° E, le sable s'arrête 0,9 m au-dessus de l'eau et le fond commence 1,6 m dessous ; vu de 40 m, le bord est en dents d'un mètre.
- **Cause** : le relief (`terrain.ts` `edmundsSample`, le même dans `trace.wgsl`) n'ajoute ses rochers et ses crêtes que si `landFade > 0.01` ; à ce seuil ils valent déjà plus d'un mètre. Le défaut est d'avant la mer
  proche. Il se voit quand cette ligne tombe sur la côte : 0,1 % de 3 817 rivages de vraie mer tirés au hasard.
- **Piste** : partir de zéro au seuil (`landFade − 0.01`), dans les deux copies. **La terre bougerait** d'un mètre au plus le long de cette ligne : accord de Sam d'abord.

### ~~La sonde de lumière ignorait l'air de Miller, Mann et Edmunds~~ réglé sur `feat/mer-edmunds` (`246903ee1`)

- **Vu** : l'eau d'Edmunds reflétait un ciel presque noir. Aux cinq rivages, le ciel de la sonde était 6 à 136 fois plus sombre que le ciel vu. Les appareils en recevaient aussi leur lumière d'ambiance.
- **Cause** : le noyau `env` n'ajoutait l'air qu'aux mondes du Système solaire (`hasAir`) ; l'image, elle, passe par `nearAir` sur les mondes de Gargantua.
- **Réglé** : la sonde y passe aussi, avec la même balance des blancs. Les deux ciels se valent : 0,0080 contre 0,0080 en B, 0,065 contre 0,066 en E. **Garde** : l'e2e `near-edmunds` compare les deux.
- **Effet au-delà de la mer** : [le Ranger posé, avant et après, sur les trois mondes](progress/mer-edmunds/sonde-trois-mondes.jpg). Sur Mann, sa face à l'ombre n'est plus noire, elle prend le bleu du ciel ;
  sur Miller et Edmunds, l'écart est léger. L'ombre du Ranger au sol et un arbre diffèrent aussi entre les deux images d'Edmunds : sans doute le chargement, **pas vérifié**.
- **Reste** : les autres appareils et les cockpits n'ont pas été regardés ; le coût du noyau agrandi n'est pas mesuré.

## Relevés sur le souffle de l'hélicoptère (30 décembre 2026, `feat/souffle`)

### ~~Le souffle d'un hélicoptère sur l'eau n'est pas réaliste~~ (relevé par Sam et réglé le 30 décembre 2026, `feat/souffle`)

- **Vu** : mer proche, un tapis de mousse juste sous le rotor ; mer du large, un anneau flou. **Cause** : des coups ronds et aléatoires dans une eau simulée par cases de 12,5 cm, qui se met à bouillir ; aucune ride fine, aucun embrun.
- **Réglé** : `rotor-wash.wgsl`, d'après deux photos de Seahawk en stationnaire (US Navy, 2005 et 2006) : œil sombre, rides, couronne, filets, brume ; il suit la hauteur, la vitesse et le vent. Garde : e2e `near-wash`.
- **Reste** : la masse de l'appareil ne compte que par la part de son poids que porte le rotor ; le vent ne déplace le souffle que sur la mer proche ; pas de brume en volume sur la mer du large, un voile seulement.

### ~~Un appareil bas sur la mer proche a deux ombres côte à côte~~ (relevé par Sam et réglé le 30 décembre 2026, `feat/souffle`)

- **Vu** : H145 à 5 m de l'eau, deux silhouettes décalées de deux mètres. **Cause** : `near-sea.wgsl sceneOutMain` mêlait l'ombre à la surface et celle du fond. **Réglé** : une seule, à la profondeur d'où vient la lumière qu'on voit : le
  fond en eau claire, la surface en eau profonde et sur l'écume. Vérifié en image, pas de garde automatique.

### ~~Au large d'une plage de Méditerranée, trop de sable au fond et une eau trop claire~~ (relevé par Sam et réglé le 30 décembre 2026, `feat/souffle`)

- **Vu** : à 600 m de l'Almanarre, sur 5,6 m d'eau (EMODnet), un réseau de rubans de sable clair et une eau turquoise. La photo de l'IGN montre du sable sur 250 m, puis un herbier presque noir et de rares taches isolées.
- **Cause** : les couloirs de sable étaient la ligne zéro d'un bruit (`near/bed.ts`) ; l'eau claire portait les chiffres d'un lagon laiteux, qui renvoie 12 % du vert au lieu de 1 à 3 (`near-sea.ts WATERS`).
- **Réglé** : herbier continu dès 3 m, trous de sable isolés, plus rares en profondeur ; diffusion ramenée à celle d'une côte claire. **Reste** : les taches sont tirées au hasard, pas lues sur la photo ; la mer du large du jeu, elle,
  n'a pas changé.

- **Accepté par Sam** le 30 décembre 2026 : la nouvelle teinte, En-Vau compris. Pour mémoire, l'eau d'En-Vau est plus verte que sur la photo de l'IGN, où le large est presque noir.

### Bora Bora : la plage en terrasses blanches, une bosse de sable, de l'eau turquoise dessinée sur la pente

- **Vu** (M1 Max, e2e `near-sea-world`, lieu `bora`, 45 m de haut), sur l'ancien code comme sur `feat/souffle` : entre les maisons et la mer proche, le sable monte en marches, une bosse plus haute que les maisons descend dans l'eau, et le
  turquoise du lagon est peint sur la pente. Voisin de « Hors des relevés nationaux, le rivage est lu trop grossièrement » (la limite terre et mer, elle, est juste depuis OpenStreetMap), mais c'est ici la hauteur et la couleur du sol du jeu.
- **Cause** : pas cherchée. À regarder d'abord : le relief mondial, trop grossier au bord du lagon, et la couleur qu'il prend de la photo.

### ~~Cavalière : de faux bancs de sable secs, avec des arbres, dans la baie~~ (relevé et réglé le 30 décembre 2026, `fix/bancs`)

- **Vu** (M1 Max, 43,1495° N, 6,4318° E, 150 m de haut, cap 20°), avant `feat/souffle` comme après, donc en ligne : trois bancs secs jusqu'à 60 m du bord, des taches sombres dessus ; sur la photo de l'IGN, de l'eau puis l'herbier
  ([le jeu et la photo](progress/mer-proche/cavaliere-bancs-photo.jpg)).
- **Mesuré** : le sol du jeu y est à 0,3 à 0,8 m au-dessus de la mer. **Cause** : `shore-relief.ts shapeShore` gardait une hauteur du relevé qui diffère de moins d'un mètre du fond mesuré, même au-dessus de l'eau.
- **Réglé** : sur une mer sans marée (la Méditerranée), seules les hauteurs sous l'eau sont gardées ainsi. Ailleurs, rien ne change : une grève que la marée découvre reste au sec. Garde : `tests/shore-relief.test.ts`, qui échoue sans le correctif.
  Vu sur M1 Max, relief chargé, vraie marée, le réglage par défaut ([avant, après](progress/mer-proche/cavaliere-bancs-avant-apres.jpg)) : à la marée moyenne les bancs ne se voyaient pas. Mont-Saint-Michel et Saint-Malo inchangés à l’image (kerr-mini). Le banc de Porquerolles, plus bas, n'a pas été revu.

### Porquerolles : un banc de sable hors de l'eau, couvert de tirets, dans une anse

- **Vu** (M1 Max, e2e `near-sea-world`, lieu `porquerolles`, 43,0068° N, 6,2272° E, vue de haut), sur l'ancien code comme sur le nouveau, relief chargé : un banc brun à fleur d'eau et des rangées de tirets entre lui et l'eau. **Cause** : pas
  cherchée ; les fonds mesurés à cet endroit n'ont pas été comparés non plus.

### ~~Par mer d'huile, la mer proche ne se fabrique jamais~~ (relevé et réglé le 30 décembre 2026, `feat/mer-optim`)

- **Vu** (e2e `near-delay`, météo « fair », vent 0, sans houle) : état « failed » après trois essais, la mer simple pour de bon. **Cause** : sous 4 m/s de vent et sans houle, l'eau vendorisée n'a aucune vague et sa fabrication échoue.
- **Réglé** : 3 cm de houle au moins (`near-sea.ts leastSwell`). Garde : `tests/near-charts.test.ts`, tous les vents de 0 à 12 m/s, avec son témoin. **Coût** (kerr-mini) : 43,6 → 56,7 ms, le prix de la mer proche là où il n'y en avait pas ([avant, après](progress/mer-proche/mer-huile-avant-apres.jpg)).

### ~~Le ciel, l'avion et l'eau proche noirs, les nuages blancs, dès que la mer proche apparaît~~ (vu par Sam et réglé le 30 décembre 2026, jamais en ligne : `feat/mer-optim` seulement)

- **Vu** par Sam sur l'écran de kerr-mini, F-35 au large de Bormes ([avant, après](progress/mer-proche/ciel-noir-avant-apres.jpg), M1 Max, la même image figée). À partir de la deuxième mer proche de la page, pas à chaque fois ; jusqu'à ce que l'avion remonte.
- **Cause** : l'eau vendorisée cesse de redessiner le voile de ses embruns après six images sans embruns, et garde le dernier. Le premier lot de l'optimisation dessine la mer une fois à vide avant de la montrer : ce voile-là restait, noir, devant tout ce que la mer proche
  redessine. Sur `main`, mêmes vols : jamais (le quart le plus sombre du ciel à 111–116, contre 7).
- **Réglé** : le voile redessiné à la première image visible (`host.ts arrive`) ; ciel de 9,7 à 124,7 sur l'image figée. Garde : e2e `sky-lit`, quatre mers dans une page, chacune retenue dix images comme sur une machine lente, avec son témoin.

### ~~Une pointe sombre au bout de la plage de l'Almanarre~~ (relevé le 30 décembre 2026, réglé le 31 sur `fix/pointe-almanarre`)

- **Vu** (kerr-mini et M1 Max, [avant, après](progress/mer-proche/pointe-almanarre-avant-apres.jpg)), en ligne aussi : à la première venue, une bosse sombre dans l'eau à 300 m, jusqu'à 15 m de haut. Selon la série de pages neuves, une sur deux à quatre sur cinq. Elle reste, relief entièrement chargé.
- **Cause** : le LiDAR HD de l'IGN est interpolé au-dessus de l'eau, en rampes. Le jeu le soupçonne quand le relief déjà dessiné y met la mer, et le vérifie alors avec RGE ALTI. À la première arrivée, ce relief est encore le plus grossier : une colline à cet endroit. Mesuré dans la page : la tuile
  z 17/67767/48125 jugée à 2,8 s contre 4,1 m, aucune de ses 256 cases à la mer ; jugée une fois tout chargé, 206. La redemander seule fait disparaître la bosse.
- **Réglé** : le LiDAR est jugé aussi par les hauteurs mondiales de la tuile elle-même, déjà ramenées au trait de côte (`earth-tiles.ts judgedBy`). Gardes : `tests/ign-lidar-sea.test.ts`, e2e `relief-arrival`, qui échoue sans le correctif.
- **Écarté en route** : une tuile d'eau de 2 km, un reste de chargement, puis un raccord entre tuiles. Ce dernier est un vrai défaut, ci-dessous, mais ne dessinait pas la bosse.

### ~~Une tuile de relief reste raccordée à ce que sa voisine n'est plus~~ (trouvé et réglé le 31 décembre 2026, `fix/pointe-almanarre`)

- **Trouvé** en lisant le code, jamais vu à l'image. Un relevé est plié vers une voisine encore grossière (`tile-seams.ts`). Quand les fonds mesurés arrivent, cette voisine est corrigée sur place, dans le même tableau ; comparée à elle-même, elle passait pour inchangée, et le pli restait : 16 m dans le test.
- **Réglé** : les quatre bords gardés tels que dessinés, et comparés (`edgesOf`). Garde : `tests/tile-seams.test.ts`, qui échoue sans le correctif.

### ~~La mer proche apparaît avec cent mètres d'écume au large, sur un banc qui n'existe pas~~ (relevé et réglé le 30 décembre 2026, `feat/mer-optim`)

- **Vu** (M1 Max très chargé, e2e `near-delay`, cas `heli`, [avant](progress/mer-proche/ecume-faux-banc-avant.jpg), [après](progress/mer-proche/ecume-faux-banc-apres.jpg)) : au-dessus de 5 m d'eau, une nappe blanche les six premières secondes, puis plus rien. Jamais vu sur kerr-mini, où l'eau se fabrique en 5 à 10 s ; ici, 42.
- **Cause** : le relief précis arrivait pendant la fabrication. Le fond était relu avant l'apparition, mais pas le calcul de la houle, qui cassait encore sur le banc du relief grossier.
- **Réglé** : avant de montrer l'eau, la houle est comparée au fond d'aujourd'hui, et recalculée seulement si plus d'un centième des lieux sous l'eau ont bougé d'un mètre et demi (`squares.ts bentElsewhere`, `host.ts bendAgain`). Garde : `tests/near-charts.test.ts`, avec le banc
  disparu et le même fond.

### Mer du large : une frontière droite entre eau verte et eau bleue, devant Giens

- **Vu** (M1 Max, F-35 à 120 m, de 43,05° N, 6,09° E vers l'est-nord-est, mer proche pas encore là, [image](progress/mer-proche/giens-frontiere-verte.jpg)) : une ligne nette et droite, plusieurs centaines de mètres. **Cause** : pas cherchée. À regarder d'abord : le bord d'une tuile
  de fonds, ou la limite du fond vu à travers l'eau.

### Mer proche : une image isolée de 590 ms en vol vers l'Almanarre

- **Mesuré** une fois (kerr-mini, e2e `sea-arrival`, vol `almanarre-again`, run `20261230-171550-souffle-arr`, à 7,2 s) : 590 ms, pendant que des tuiles arrivaient ; aucune reprise de l'eau comptée. **Pas revenue** : 172 et 139 ms au pire aux deux vols suivants, 150 et 93 aux deux d'avant.
- **Trouvé** (M1 Max, 30 déc., `sea-arrival` dit maintenant ce qui remplit ses images longues) : la plus longue du premier passage, et la longue du second quand la mer proche est refaite, sont sa **première image sur une côte** : 140 à 340 ms de calcul
  dans la page en une image, et 5 Mio envoyés à la carte (2 pour le fond, 2 pour le rivage). Un premier compte en donnait 28 à 100 : il prenait la texture entière à chacune de ses couches. **Piste** : nommer ce que calcule la page dans cette
  image, et l'étaler sur plusieurs (`feat/mer-optim`).
  Autre poste vu au profil : la lecture des hauteurs du sol par la mer proche, un cinquième du temps de la page pendant ces vols. L'image de 590 ms elle-même n'a pas été reprise sur le fait.
- Au premier passage, sur kerr-mini, une image longue vers 10 ou 15 s, à chaque vol : 365 à 583 ms en six vols sans `feat/souffle`, 352 à 629 en cinq vols avec. Même cause sur les deux codes : la mer
  proche qui apparaît, ou le relief et les compilations qui arrivent.

### Mer proche : le bord des bancs de sable se découpe en dents de scie quand l'appareil avance vite

- **Vu** (M1 Max, H145 à 16 m/s et 15 m de haut, vue de dessus) : de fines dents horizontales sur la limite entre sable et herbiers. **Cause** : pas cherchée ; peut-être l'agrandissement de l'image à 75 % ou son historique.

## Relevés en fusionnant Edmunds et ce qui flotte (30 décembre 2026, `feat/flotte`)

### ~~Un vaisseau à flot ne souffle plus l'eau avec ses jets~~ (relevé et réglé le 30 décembre 2026, avant toute mise en ligne)

- **Vu** : e2e `near-edmunds-craft`, le Ranger sur l'eau d'Edmunds, ses jets de ventre à 90 % : aucune poussée sur l'eau. **Cause** : à flot, son point de référence est à 0,6 m sous la surface, et la poussée s'arrêtait là.
- **Réglé** : `near-sea.ts` pousse l'eau tant que les jets ne sont pas à plus de 2 m dessous.

### ~~Edmunds : du sable clair clignote sur la plage quand on arrive de la mer, et un liseré clair borde l'eau~~ (relevé par Sam et réglé le 30 décembre 2026, avant toute mise en ligne)

- **Vu** : plage à rouleaux, l'œil à 500 m du bord et 120 m de haut : deux coins de sable clair changent de taille à chaque image, avec des points blancs autour ; un liseré clair au bord de l'eau.
- **Cause** : (1) au-delà de 900 m, la mer proche se fiait à la marque du jeu et ne demandait plus où est le rivage ; Edmunds n'a pas de marque, et tout sol plat à moins d'un mètre du niveau passait pour la mer, d'une hauteur qui
  tremble à chaque image. (2) La couleur de son sable n'était jamais lue : la plage n'a que 13 cm à 26 m de l'eau, la lecture en voulait 20, et s'arrêtait à 160 m.
- **Réglé** : `near-sea.wgsl` (`sceneIn`, `beachIn`) : sur un monde sans marque, le rivage seul dit ce qui est la mer. Garde : e2e `sea-strand`, 7,9 % de pixels changeants avec le défaut remis, 0 à 0,01 % sans. (Jusqu'au 30 déc. au soir la mesure
  comptait aussi les oiseaux passant devant la plage et le bord de l'eau, un pixel qui tremble : 0,12 à 0,75 %, au hasard, sur tous les codes.)

### ~~Un appareil perdu puis replacé garde la fenêtre « CRAFT LOST » par-dessus son nouveau vol~~ (relevé et réglé le 30 décembre 2026, vu par Sam sur kerr-mini)

- **Vu** : e2e `sea-arrival`, un F-35 écrasé puis replacé par `__bh.game.flyAt` : la fenêtre reste, le temps que le crash a arrêté ne repart pas. **Cause** : seul le panneau « Placer » (`main.ts placeShip`) mettait fin à la perte ; les outils
  du jeu appelés sans lui (fenêtre F2, `__bh.game`, quelques parcours) non.
- **Réglé** : le placement lui-même y met fin (`game/tools.ts onPlacing`, `game/ownloss.ts placed`), sauf quand on suit un autre joueur, ou quand c'est le jeu qui rend l'épave. Test : `tests/ownloss.test.ts`.

### Les salins de Giens portent des rouleaux quand on y arrive pour la première fois

- **Vu** (kerr-mini, e2e `sea-arrival`, fin du vol `almanarre-first`, run `20261230-153314-propre-apres`) : derrière le tombolo, les bassins des salins sont couverts d'écume et de vagues en rond ; au passage suivant, ils sont plats.
- **Cause** (supposée) : la carte des eaux intérieures n'est pas encore arrivée quand le rivage est lu, et les bassins passent pour la mer. La règle est celle de `main` avant cette fusion. **Piste** : relire le rivage quand cette carte
  arrive, ou ne pas dessiner de vagues derrière une digue tant qu'elle manque ; un e2e qui y vole à froid.

### Edmunds : le sable porte de fines rayures dans la direction du reflet du soleil

- **Vu** (M1 Max, au ras de la plage à rouleaux, côté terre) : un léger motif rayé sur le sable, sous le soleil. C'est le sol du jeu, pas la mer proche. **Cause** : pas cherchée.

## Relevés en vol le long d'une côte (30 décembre 2026, `fix/mer-en-vol`)

### ~~En avion près d'une côte, l'image se fige plusieurs fois par seconde~~ (relevé et réglé le 30 décembre 2026, `fix/mer-en-vol`)

- **Vu** : F-35 à 120 m et 110 m/s le long de l'Almanarre, tout chargé : sur M1 Max, image médiane de 85 ms avec la mer proche, 20 sans ; sur kerr-mini, le pire vingtième des images à 334 ms.
- **Cause** : `near/bed.ts` relisait un carré entier du fond, 66 000 hauteurs d'un bloc sur le fil principal, chaque fois que l'œil avançait de 24 cases : 12 m pour le carré fin, neuf fois par seconde.
- **Réglé** : `near/squares.ts` ne lit que les bandes nouvelles et ce qui a changé, 2,5 ms par image ; un sol qui change paraît dans tous les carrés à la même image ; un carré que l'œil traverse en moins d'une seconde
  attend. Mêmes hauteurs qu'une lecture entière, au bit près (`tests/bed-squares.test.ts`). Chiffres : [temps-image](progress/reglages-machines/temps-image.md).

### ~~« Une erreur inattendue a été notée » près de la mer après un saut vers l'ouest~~ (relevé et réglé le 31 décembre 2026, `fix/fond-saut`)

- **Vu** sur M1 Max, dans l'e2e `sea-under`, à l'Almanarre : `RangeError: offset is out of bounds` à chaque image, l'avertissement du jeu à l'écran. En ligne depuis le 30 décembre.
- **Cause** : `near/squares.ts read`. L'œil sauté vers l'ouest de la largeur d'un carré du fond ou plus (128 m pour le fin), et peu déplacé du nord au sud : la recopie de ce que le carré tenait déjà écrivait après sa fin. La lecture s'arrêtait et
  recommençait à l'image suivante, sans fin : ce carré restait à l'ancienne place. Lu dans le code, pas vu en vol : un avion qui a volé plein ouest puis ralentit y tombe aussi.
- **Réglé** : rien en commun avec l'ancienne place, le carré est lu en entier. `tests/bed-squares.test.ts`, sept sauts ; sans le correctif il échoue.

### ~~En vol au large de Bormes, un blocage d'environ 0,9 s, une fois par seconde~~ (relevé et réglé le 30 décembre 2026, `fix/mer-en-vol`, kerr-mini)

- **Vu** : e2e `sea-arrival`, vols `bormes-first` et `bormes-again`, run `20261230-131928-arr-fix2` : 20 et 29 images de 0,6 à 1 s en 30 s, même quand plus rien n'est attendu. Déjà là avant la correction ci-dessus (819 à 862 ms).
- **Cause** : la mer proche. Éteinte, aucun blocage. Quand l'œil passe d'un coup plus loin que la moitié du carré d'eau vive, l'eau rejoue ses dernières secondes en une image (`water.js runAhead`), environ 0,9 s de GPU sur
  kerr-mini. À 110 m/s, l'œil a fait cent mètres pendant ce temps, et tout recommence. Il faut une première image lente pour entrer dans la boucle : Bormes volé seul n'y entre pas, volé après l'Almanarre, toujours.
- **Réglé** : un œil porté par un appareil (15 à 1 000 m/s) ne fait plus rejouer l'eau ; elle le fait une fois, quand il ralentit ou qu'il est jeté ailleurs (`src/sea/near/carried.ts`). Un premier correctif, en ligne quelques
  heures (`df22d6001`), mesurait la vitesse à l'horloge de la mer, qui n'avance que de 0,1 s par image : une image de 0,95 s à 110 m/s passait pour un saut, et la boucle reprenait (vu vers Edmunds sur kerr-mini). La vitesse est
  prise à la montre depuis, et la règle est prouvée sans machine : `tests/near-carried.test.ts`, de 30 à 600 m/s, images de 0,016 à 2 s, avec les deux anciennes règles en témoins. Gardes : `sea-arrival` compte
  ces reprises en vol et en veut zéro ; `sea-jumps` en veut après un saut de la caméra et un changement d'appareil.

### ~~L'eau montre une dalle striée, un instant~~ (relevé et réglé dans la mer proche le 30 décembre 2026, `fix/mer-en-vol`, M1 Max)

- **Vu** : caméra à 30 et 110 m/s le long de l'Almanarre, eau calme : une dalle plus sombre ou jaune, au bord supérieur net, une image sur cinq environ ([main, contraste poussé](progress/mer-proche/reflet-dalle-2026-12-30.jpg)).
- **Cause** : la première rangée de l'image. Le jeu y lit la distance du sol à un point décalé d'un demi-pixel au plus, donc parfois à la rangée −1, qui rend la **dernière** rangée : l'eau du haut de l'image, à 190 m, se disait
  à 29 m. Le reflet prenait cela pour une falaise et la prolongeait au-dessus de l'image. Caméra immobile : 21 images sur 100.
- **Réglé** : `near-sea.wgsl sceneIn` prend, au bord, la distance du pixel voisin ; 0 image sur 300. Garde : e2e `sea-mirror`, qui voit le défaut remis. La racine reste, ci-dessous.

### Le sol du jeu lit de l'autre côté de l'image sur sa première rangée et sa première colonne (relevé le 30 décembre 2026, M1 Max)

- **Vu** : `moments.y` de la première rangée, en mer : environ 158 pixels sur 1 350 portent la distance de la dernière rangée, d'autres à chaque image.
- **Cause** : `terrainRasterDepth`, `terrainRasterHint` et leurs sœurs (`src/system/terrain-raster-hint.ts`) lisent `floor(px)` sans borne ; avec `liteJitter`, `px` descend sous 0, et la lecture rend le bord opposé.
- **Réglé sur `fix/bord-image`, à fusionner avec l'accord de Sam** : la lecture bornée à 0 (`rasterTexelAt`), le point décalé gardé dans l'image (`liteJitter`). E2e `raster-edge`, kerr-mini et M1 Max : 147 à 168 pixels de la première rangée et 6 à 44 de la première colonne lisaient le bord
  opposé, 0 et moins de 1 ensuite.
- **À l'œil, rien ne change** : même page, monde arrêté, l'ancienne lecture et la nouvelle en alternance, mer, sol, cockpit, Edmunds ; l'écart entre les deux est celui de deux prises de l'ancienne ([sans, avec, leur écart × 8, l'écart de deux prises sans × 8](progress/mer-proche/bord-image-sans-avec.jpg)).

### Image arrêtée, le sol de la Terre sort parfois noir, ses contours seuls dessinés (relevé le 31 décembre 2026, M1 Max)

- **Vu** : e2e `raster-edge`, vue « ground », `animate` coupé puis le relief attendu : une prise sur deux, avec `fix/bord-image` comme sans. Les bords des routes et des toits sont là, tout le reste est noir. Jamais vu sur kerr-mini, où des toits sont une fois sortis sombres.
- **Cause** : pas cherchée. **À voir d'abord** : si la pause du joueur le donne aussi.

## L'explorateur du vol bloqué une fois en CI (30 décembre 2026)

- **Vu** : au déploiement de `fa910ef9c` (run 52844502055, essai 1), « tests (1) », qui ne contient que `tests/verify/flight-explore.test.ts`,
  a tourné 44 min sans finir ; annulé à la main. Le même commit a passé ce fichier en 575 s dans « Proofs », au même moment.
- **Cause non connue** : aucun journal gardé. À départager : un calcul qui ne finit pas, ou un des quatre processus
  (`flight-explore-parts.ts`) qui attend un message perdu.
- **Depuis** : un lancement bloqué est arrêté et nommé (3 fois sa durée connue, 15 min au moins : `scripts/test-parts.ts`), et l'explorateur dit
  quel morceau occupe un processus depuis plus de 5 min. Si cela revient, lire ces lignes dans le journal du lot.

## Relevé par le banc de mutation (30 décembre 2026)

### ~~Salle quittée avec un joueur amarré à notre vaisseau : le jeu croit qu'il y est encore~~ (relevé et réglé le 30 décembre 2026, `fix/net-hosting`)

- **Vu** : explorateur `room-dock-explore`, invariant RDOCK-6, vrai serveur de salles, en deux gestes : Bob s'amarre à notre Ranger, puis nous quittons la salle. `netHosting` restait vrai, et une leçon, un défi ou une mission « amarré » se validait à tort. De même connexion perdue.
- **Cause** : `src/ui/netsession.ts` `frame` ne le remettait à jour que dans une salle, sans regarder la connexion.
- **Réglé** : il retombe hors de la salle et hors connexion. Garde : RDOCK-6 sur tous les états, le défaut remis vu, cinq tests sur ce que lisent les exercices.

### ~~L'hôte coupé plus de huit secondes : à son retour il croit encore l'autre amarré~~ **Réglé** (30 décembre 2026, accord de Sam, `test/hote-coupe`)

- **Vu** : e2e `net-dock`, deux vraies pages, le serveur et la liaison directe coupés ensemble pour Ana, l'hôte. 2 s : rien ne change, Ben reste amarré sur les deux pages. 8,5 s et plus : sur la page de Ben, Ana est un fantôme après 5 s, et il se relâche à 8 s ; de retour, Ana garde le lien, se dit hôte, et dessine Ben collé à son port (14,7 m) alors qu'il est à 250 m. Le serveur seul coupé, les positions d'Ana arrivent parfois encore (sans doute par la liaison directe), et rien ne se défait.
- **Cause** : l'invité dit « undock » pendant que l'hôte ne peut pas l'entendre ; au retour, `tellHardState` (`src/ui/netsession.ts`) ne redit que les amarrages en cours, jamais leur fin.
- **Effet** : jusqu'à ce que Ben parte ou s'amarre de nouveau, Ana le voit au mauvais endroit, et ses exercices « amarré » se valident.
- **Réglé** : au retour de quelqu'un, qui n'est amarré à personne le redit aussi (« undock », marqué `again`, sans message à l'écran). Gardes : l'invariant RDOCK-7 de `room-dock-explore` (le défaut remis est vu), et `net-dock`, qui coupe l'hôte 2, 8,5 et 15 s, puis l'amarré.

### ~~Le serveur injoignable une seconde ou plus : au retour, la salle est rejointe plusieurs fois, et l'amarrage peut se perdre~~ **Réglé** (30 décembre 2026, accord de Sam, `fix/reconnexions`)

- **Vu** : e2e `net-dock`, une fois sur deux : Ben, l'amarré, coupé 2 s puis revenu, reste amarré sur sa page ; Ana ne le croit plus amarré. Hors navigateur, vrai serveur de salles, une seule coupure de Ben : 0,2 s, la salle est rejointe une fois ; 1 s, deux fois ; 2 s, trois fois ; 4 s, quatre fois ; 8 s, cinq fois, la dernière six secondes après le retour.
- **Cause** : `src/net/client.ts`. Un essai raté en programme deux autres : `lost()` à la fermeture de la liaison, puis le `catch` de `takeBack()`. Le second remplace `retryTimer` sans annuler le premier. Chaque essai en trop rejoint la salle ; le serveur (`server/rooms.ts`, `join`) l'en fait alors sortir puis y rentrer.
- **Effet** : à chaque fois, les autres le voient partir puis revenir. S'ils dessinent une image entre les deux, ils défont l'amarrage, et le revenu ne le redit pas : personne n'est nouveau pour lui. À la lecture, le reste de ce qui se perd avec un partant (rôle d'une mission à plusieurs, télémesure, suivi) y passe aussi ; pas essayé.
- **Trouvé en le corrigeant** : quitter la salle pendant qu'elle était en train d'être reprise pouvait y ramener le joueur malgré lui, la réponse du serveur arrivant après son départ ; de même, une autre salle demandée pendant la coupure.
- **Réglé** : un seul essai programmé à la fois, aucun une fois la salle reprise ou quittée ; une réponse arrivée après un départ n'est plus prise. L'attente entre deux essais plafonne à 3 s au lieu de 10 : les essais en trop faisaient revenir plus tôt, et avec un seul essai une coupure de 8 s aurait fini à 15 s.
- **Mesuré**, hors navigateur, vrai serveur de salles : une seule arrivée après 1, 2, 8 et 60 s de coupure, revenu à 1,5, 3,5, 9,5 et 60,6 s. Gardes : `tests/net-takeback.test.ts` (coupures de 0,2 à 60 s, salle quittée à quatre moments, autre salle demandée ; 11 des 18 tests échouent avec l'ancien code), `tests/net-rooms.test.ts` (« the room taken back once », même chose), et `net-dock`, qui n'écarte plus ce défaut.

### ~~Relâché par le silence de son hôte, un vaisseau en orbite est projeté à quelque 25 m/s~~ **Réglé** (30 décembre 2026, accord de Sam, `test/hote-coupe`)

- **Vu** : même essai. Ben, relâché, monte à 27,6 m/s contre 1,2 m/s pour Ana ; il est à 250 m une dizaine de secondes plus tard, son écran d'amarrage disant 26,04 m/s. Sans page ni réseau, le seul silence de l'hôte suffit : 23 m/s au relâchement. Les ressorts d'un désamarrage poussent de 5 cm/s.
- **Cause** : `src/controller/docking.ts` `flyNetDocked` : sans nouvelles de l'hôte, le vaisseau est porté 3 s en ligne droite, à vitesse constante. L'orbite, elle, tombe de 8,7 m/s chaque seconde à 400 km : 26 m/s d'écart au relâchement.
- **Trouvé en le corrigeant** : au relâchement, le vaisseau n'était pas déplacé pendant la dernière image de l'attente, alors que l'horloge avançait. La Terre file à 30 km/s : Ben restait à quelque 360 m d'Ana (353 à 366 m sur trois essais), même parti à 5 cm/s.
- **Réglé** : les 3 s se passent sur l'orbite (`coastHome`), dernière image comprise ; près du sol, où l'hôte se tient en l'air, toujours en ligne droite. Mesuré sur les deux pages : 0,05 m/s au relâchement, 0,3 à 0,6 m du port au retour. Gardes : trois tests de `tests/netport.test.ts` (2 s, plus de 3 s, bas au-dessus d'un monde) et `net-dock`, qui lit la vitesse et la distance de Ben.

### Hélicoptères : le rotor traverse parfois le bord d'un sapin sans que le jeu le voie (relevé le 30 décembre 2026, `feat/mutation-heli-drone`)

- **Où** : `src/heli/world.ts` `discDepth`. Le disque du rotor n'est essayé qu'en un ou deux points : le plus proche de l'axe du sapin et, pour un mur, le bord et le milieu.
- **Mesuré** (calcul hors du jeu, kerr-mini, 20 000 sapins de 8 à 22 m tirés au hasard par inclinaison ; référence : le disque lu en 200 points environ) : parmi les
  contacts plus profonds que les 50 cm de brindilles admis, 1,4 % ne sont pas vus à 5° d'inclinaison du rotor, 2,5 % à 10°, 3,4 % à 15°, 4,4 % à 25°.
  Dans presque tous ces cas, le jeu voit des brindilles au lieu du choc ; il ne voit rien du tout dans 0,1 % des cas à 10° et 1,7 % à 25°.
- **Effet** : au plus fort de l'inclinaison, un rotor peut entrer un instant de plus dans un sapin avant la perte. Aucun choc inventé.
- **Piste** : lire aussi le bord bas du disque. C'est un changement du vol : Sam a choisi de le laisser au registre, sans correction (30 déc.). Le mutant `discDepth:c.kind !== "prism"` reste survivant pour cette raison, sans excuse
  « équivalent ».

## Relevés en fusionnant les cartes (30 décembre 2026)

### ~~Appareil posé, la carte et la mini-carte vibrent entre deux échelles~~ (signalé par Sam et réglé le 30 décembre 2026, `fix/carte-zoom`)

- **Vu** : F-35 posé au Bourget (52 m), échelle automatique, celle par défaut. En 4 s, l'échelle demandée change 64 fois dans le panneau et 67 fois en plein écran ; l'image saute 118 fois sur 235, puis 241 fois sur 241 (kerr-mini, vraie page) ; hélicoptère posé à 457 m, pareil. Au niveau de la mer (par le calcul) et au plus près réglé à la main, jamais.
- **Cause** : `src/ui/jetmap.ts` `render`, depuis `f3dccc762`. L'échelle était choisie avant de lire le relief : à chaque nouvelle donnée, la hauteur au-dessus du sol n'était pas connue, l'altitude la remplaçait (« en l'air », 2 km) ; au dessin suivant, elle l'était (« posé », 1,2 km). L'écart dépassait le seuil qui devait empêcher ces allers et retours.
- **Réglé** : le relief est lu d'abord, et le choix (`ChartView.rangeItself`) le demande en argument. L'échelle du sol se prend sous 25 m/s et 30 m, se quitte au-delà de 30 m/s ou 60 m, et se garde quand le relief manque un instant. Échelle par défaut et bornes inchangées.
- **Gardes** : `tests/chart.test.ts`, « nothing asked and nothing moving » (sept hauteurs de sol, trois tailles d'écran, trois zooms de départ, à pied sur quatre mondes, relief manquant ou différent d'un niveau de tuiles à l'autre ; l'ancien choix y est vu) ; e2e `cartes-zoom`, qui lit l'échelle et l'image à chaque dessin.
- **Vérifié par le calcul seulement**, pas dans la page : à pied, sur la Lune et sur Mars.

### ~~Un worker ajouté casse `main` sans que les contrôles rapides le voient~~ (relevé et réglé le 30 décembre 2026, `feat/cartes-aaa` : le commit qui déplace le worker des cartes dans `src/chart/`)

- **Vu** : la mise en ligne de `10e982348` rouge, un seul test : `tests/build-entries.test.ts`, `chart-worker.js` embarquait 5 fichiers de `src/ui/`. Rien n'a été mis en ligne.
- **Cause** : ce test lit la construction comme un texte et n'importe rien du jeu : `check:tests`, qui suit les imports, ne le disait jamais touché. Il n'était pas non plus une garde.
- **Réglé** : le code du worker sorti de `src/ui/`, le test inchangé ; et ce test est maintenant une garde (`scripts/push-tests.ts`), passée à chaque `check:tests` et à chaque pre-push.

### ~~La console de l'équipage pouvait être publiée vide : sa page demandait un mauvais script~~ (relevé et réglé le 30 décembre 2026, `feat/cartes-suite`, avant toute mise en ligne)

- **Vu** : avec une part de plus (la carte), `bun build --splitting` (Bun 1.3.14) écrit dans `crew/index.html` l'adresse d'un morceau partagé de 2 Ko au lieu du départ de la console. Rien ne le disait.
- **Réglé** : `scripts/build-crew.ts` connaît le départ par sa sorte et refait la page ; `tests/crew.test.ts` vérifie que la page demande bien ce script. Un défaut de Bun, à revoir à sa prochaine version.

### ~~Une carte large recharge ses aérodromes sans fin, et ses noms clignotent~~ (relevé et réglé le 30 décembre 2026, `feat/cartes-suite`)

- **Vu** : la carte de l'équipage à l'échelle de l'Europe, deux captures à 2,5 s : pas les mêmes aérodromes, des noms à demi effacés. La carte du vol a le même cache.
- **Cause** : `src/world/runways.ts` gardait 40 carrés de 5° ; une vue qui en demande plus jetait les siens à mesure qu'ils arrivaient, et les redemandait au réseau.
- **Réglé** : un carré demandé depuis moins de 10 s n'est jamais jeté ; `tests/runways.test.ts` compte une seule demande par carré (l'ancienne règle y échoue).

## Relevés en faisant la mer de près (29 décembre 2026, branche `feat/mer-aaa`, M1 Max)

### ~~Sous l'eau, le reflet des bateaux se tient à l'envers sur le fond~~ réglé sur `film/mer` (`ship.ts imagedInSea`, 30 déc., signalé par Sam sur le film)

- **Où** : plan « dessous » du film, Porquerolles, l'œil à 3 m sous la surface, deux voiliers à une cinquantaine de mètres et plus ([avant](progress/mer-proche/reflet-sous-eau-avant-2026-12-30.jpg)).
- **Cause** : l'image d'un appareil dans la mer est dessinée sous le plan de la mer (`ship.wgsl mirrorVs`), sans demander où est l'œil. Elle n'est plus dessinée quand il est sous l'eau.
- **Preuve** : `tests/sea-image.test.ts` ; dans l'image, la reprise du plan (à relire). **Reste** : les coques du trafic n'ont pas de carène, vue de dessous la coque est une boîte posée sur la surface.

### ~~Mer proche : le reflet des bateaux ne suit pas les vagues, et ils ne font pas d'ombre sur l'eau~~ réglé sur `feat/mer-aaa` (30 déc., signalé par Sam)

- **Causes** : au reflet que l'eau de la mer proche fait déjà, vague par vague, s'ajoutait la copie retournée du bateau sous un plan plat ; et cette mer ne lisait aucune ombre du jeu.
- **Correctif** : la copie plate seulement au-delà de la mer proche ; l'ombre des appareils et des bateaux dessinée sur l'eau au repos, puis lue sous chaque vague. [Avant et après](progress/mer-proche/bateaux-reflet-ombre.jpg).
  **Preuve** : e2e `near-boats`, `tests/sea-image.test.ts`. **Reste** : l'ombre propre de l'appareil n'est pas là, vue de son cockpit ; la mer du large (au-delà de 700 à 1 500 m) reste comme avant ; coût non mesuré.

### ~~Une bande de sable au large pendant une demi-minute, à l'arrivée au bord de l'eau~~ réglé sur `feat/mer-aaa` (30 déc.)

- **Vu** : Porquerolles, 26 m de haut, à 640 à 930 m vers le nord ([capture](progress/mer-proche/bande-de-sable.jpg)), `near-boats`. **Cause** : les carrés d'eau préparés sur le premier relief, grossier, y sont secs ;
  le relief fin arrivé, ils étaient refaits du plus proche au plus lointain, justes ou faux, un toutes les une à deux secondes.
- **Correctif** : les faux d'abord (`vendor/overclock pager.js`, déclaré dans `OURS`), avec trois fois plus de temps, et la première image attend qu'il n'y en ait plus, 20 s au plus ; la mer du jeu reste là en attendant.
  **Preuve** : e2e `near-first` : 0 % de points faux à la première image, 4,4 % sans l'attente. **Prix** : cette première image est venue 5,6 s plus tard (un essai de chaque).

### Sous l'eau, une coque lointaine ne se voit que par un trait sombre à son contour (30 déc.)

- **Où** : `near-boats` `calm-below`, coques à 80 m et plus ([capture](progress/mer-proche/bateaux-ombre-fond.jpg), en haut). **Cause** : non cherchée ; présent avec et sans l'ombre. À regarder d'abord : l'eau posée
  sur le bord des coques par `nearAt`, à 75 %.

### ~~Porquerolles : sous l'eau, plus de fond, tout est bleu~~ réglé sur `feat/mer-aaa` (30 déc., vu par la session du film)

- **Où** : 43,01206 / 6,23107, l'œil à 3,2 m sous l'eau. Ce n'était pas la caméra, bien tenue au-dessus du fond (`near-floor`), mais le fond : 11,7 m au lieu des 2,1 m mesurés.
- **Cause** : les profondeurs mesurées étaient gardées pour 64 carrés, jetées dans l'ordre où on les avait demandées. Le relief lointain en demande davantage : celles du rivage où l'on est
  partaient les premières, et le fond devenait l'estimation d'une côte rocheuse.
- **Correctif** : la moins utilisée part d'abord, jamais celles du rivage où l'on est (`shore-relief.ts LastUsed`, `earth-tiles.ts holdDepths`), redemandées si elles manquent. **Preuve** :
  `tests/shore-relief.test.ts` (l'ancien ordre les perd), e2e `near-floor` (Porquerolles 2,35 m, Pampelonne 4,65 m, vus de haut puis plongés ; profondeurs retirées : 11,7 m).

### ~~Une colonne noire sur l'eau, à l'heure bleue devant une ville~~ réglé sur `feat/mer-aaa` (30 déc., trouvé à la relecture du film)

- **Vu** : plan « nuit » du film, Nice, 10 juillet 2026 à 20 h 02 min 56 s UTC, l'œil à 6 m ([avant et après](progress/mer-proche/colonne-noire.jpg)). Ni la sonde du ciel (une valeur
  non définie écrite dedans : l'eau reste finie), ni l'hélicoptère (la colonne est là sans lui).
- **Cause** : l'anneau des lumières de la ville (`shore-lights.wgsl put`). Le poids d'un pixel était tronqué à l'entier, sa distance non : une façade à peine éclairée pesait 0 et sa direction
  tombait 19 fois au-delà de la plus grande distance (lu dans l'anneau, à 359,6°), donc à l'infini ; son reflet, non défini, sortait noir.
- **Correctif** : le poids est un entier avant d'être multiplié ; les parts relues sont tenues sous 1. **Preuve** : e2e `shore-ring` (quatre minutes : 0,95 fois la plus grande distance au plus,
  aucun noir ; défaut remis : au-delà), `tests/shore-lights.test.ts`.

### ~~Le cockpit devient transparent là où est la mer proche~~ réglé sur `feat/mer-aaa` (30 déc., signalé par Sam sur le film)

- **Vu** : plan « cockpit » du film, EC130 au large de l'Estérel, 80 m ([avant et après](progress/mer-proche/cockpit.jpg)). **Quand** : vue de l'intérieur, image rendue sans mise à l'échelle temporelle (TAAU) — un film à
  l'échelle 1, un écran à sa pleine résolution. **Cause** : `ship.wgsl composeMot` inscrivait la cabine à la distance 0, au sens de « tout près » ; toutes les passes lisent 0 comme « rien ici ».
- **Correctif** : `CABIN_AT`, une distance infime mais positive ; la mer proche s'arrête sur ces pixels. Les faisceaux des phares et les lumières du rivage lisaient la même distance : corrigés à la source.
- **Preuve** : e2e `near-cockpit`, trois appareils, avec et sans TAAU : 0 à 3 % des points de la cabine changent ; défaut remis, 41 à 43 %. `tests/cabin-depth.test.ts` garde les constantes.

### Mer proche, temps arrêté : l'image plus douce, les bords en escalier avec la mise à l'échelle temporelle

- **Où** : `near-cockpit`, EC130, temps arrêté, TAAU : tout l'appareil est plus flou avec la mer proche que sans (30 déc.). **Cause** : non cherchée ; non vu sans TAAU. À vérifier d'abord : temps en marche.

### Nuages au ras de l'horizon : des taches claires, floues, à bords droits (30 déc.)

- **Où** : `bun run e2e near-sound`, Almanarre, 10 juillet 2026 à 15 h 35 UTC, vers l'ouest, temps « fair », Mac chargé, 10 à 30 images/s ([capture](progress/mer-proche/nuages-carres.jpg)).
- **Cause** : non cherchée ; non vérifié mer proche éteinte. À regarder d'abord : la résolution des nuages lointains quand la cadence tombe.

### ~~Mer proche : plus aucun rouleau pendant des minutes quand le relief s'affine~~ réglé sur `feat/mer-aaa` (30 déc.)

- **Causes** : un rivage dont le sol change pendant son calcul était jeté à l'arrivée ; le suivant n'avait que 1,2 ms par image pour prévoir ce qui y casse. **Preuve** : `tests/near-charts.test.ts`
  (échoue avec le défaut remis), e2e `near-sound` (aucune vague annoncée avant, 6 à 8 après).
- **Reste** : 9,4 s de processeur par rivage recalculé, une minute et plus sur un Mac surchargé.

### ~~Copacabana, Reynisfjara : le relief mondial dresse des murs sur la mer~~ réglé sur `feat/mer-aaa` (`shore-relief.ts`, 29 déc.)

- **Cause trouvée** : les tuiles Terrarium elles-mêmes, +20 à +27 m de terre au large ; pas leur raccord. Le trait de côte d'OpenStreetMap les corrige.

- **Où** : `WORLD_BEFORE=1 WORLD_SPOTS=copacabana,reynisfjara bun run e2e near-sea-world` ([Copacabana](progress/mer-proche/monde-copacabana-above-before.jpg),
  [Reynisfjara](progress/mer-proche/monde-reynisfjara-above-before.jpg)). **Vu** : la mer en plateau d'une trentaine de mètres, à parois verticales, le long de la plage ; un canal
  entre deux murs en Islande. **Preuve** : vu mer proche allumée **et éteinte** : le défaut n'est pas le sien. **Cause** : non cherchée ; à regarder d'abord : les tuiles
  mondiales sur la mer et leur raccord (`src/system/tile-seams.ts`, entré le 29 décembre). Tant qu'il est là, aucune mer n'y est juste.

### ~~Hors des relevés nationaux, le rivage est lu trop grossièrement~~ réglé sur `feat/mer-aaa` (OpenStreetMap, 29 déc.)

- **Vu** : Bora Bora (sable et lagon du jeu en travers de l'eau), Nazaré (liserés clairs au pied des rochers). **Piste** : le trait de côte d'OpenStreetMap ou de
  WorldCover comme vérité terre / mer, au lieu de « plus haut que 0,6 m ».

### La couche haute de la météo dessine de petits éclats blancs creux, à contre-jour (relevé le 30 décembre 2026, film du bord de mer, kerr-mini, raster)

Pampelonne à l'aube (Soleil à 4°), temps « personnalisé », couche 3 à 9 500 m, 700 m d'épaisseur, 30 % : le ciel se couvre de contours blancs de quelques pixels, creux, serrés vers l'horizon
([planche](progress/mer-proche/defaut-couche-haute-2026-12-30.jpg)). Couverture de la couche 3 à zéro : ils disparaissent. Ni la qualité des nuages, ni les rayons, ni le mélange temporel, ni les
nuages du globe n'y changent rien. Cause dans le shader non cherchée. Contourné dans le film : pas de couche 3.

### En-Vau : des arbres flottent au-dessus de la crête, des éclats de relief noircissent l'eau au pied des falaises (relevé le 30 décembre 2026, film du bord de mer)

EC130 à 52 m, à 335 m de la plage, vers le fond de la calanque, 10 juillet 2026 à 07:51 UTC, raster, mer proche « high ». Une dizaine d'arbres se tiennent dans le ciel au-dessus du bord de la falaise ;
des triangles sombres hachés percent l'eau à l'entrée. Causes non cherchées ; à regarder d'abord : la hauteur des arbres sur un à-pic (deux reliefs de finesse différente), et le relevé de l'IGN sur l'eau
(`shore-relief.ts`). Contourné dans le film : vu de plus haut, passé l'entrée.

**Les arbres flottants, vus aussi** le 31 décembre au Golden Gate : sur la crête de Marin à 2–3 km, la forêt se tient bien au-dessus du sol dessiné ; de 500 m, elle y est posée. Donc le relief lointain plus grossier que celui des arbres (déduit, pas mesuré).

### Vus de près, le ferry et le voilier du trafic sont des boîtes (relevé le 30 décembre 2026, film du bord de mer)

À moins de 60 m, l'étrave du ferry est un prisme et la coque du voilier une boîte blanche ; le sillage du voilier peut poser une nappe d'écume carrée sous lui. Les porte-avions, eux, tiennent de près.

### ~~Porquerolles, En-Vau : des îles et des plaques sombres posées sur la mer~~ réglé sur `film/mer` (`shore-relief.ts falseGround`, 30 déc.)

Relevé le 30 décembre 2026 en tournant le film du bord de mer (kerr-mini). Le relevé de l'IGN relie ses derniers points au-dessus des herbiers par de grandes nappes de 1 à 4 m de haut,
larges de cent mètres ; `clearRidges` n'ôte que les bandes étroites, et la règle du rivage gardait ces nappes comme des bancs découverts par la marée. Elles passent sous l'eau quand le fond
mesuré y est à plus de 1,5 m (à plus de 120 m du bord), ou en Méditerranée, sans marée (à plus de 12 m du bord). Perdu avec elles : un rocher bas, large et absent de la carte.

### ~~En-Vau : le fond casse net, en ligne droite, à l'entrée de la calanque~~ réglé sur `feat/mer-aaa` (`clearRidges`, 29 déc.)

- **Cause trouvée** : le relevé de l'IGN porte sur la mer de fausses crêtes de 2 à 3 m, tendues d'un dernier écho à l'autre ([après](progress/mer-proche/envau-above.jpg)).
  Les étroites et basses sont ôtées ; un rocher de moins de 4 m et de moins de 24 m de large, absent de la carte, part avec elles.

- **Où** : `NEAR_SPOT=envau NEAR_VIEWS=above bun run e2e near-sea`. **Vu** : un haut-fond sableux battu par la houle, bordé d'une arête droite côté large.
- **Preuve** : une vue. **Cause** : non cherchée ; supposée : la côte la plus proche change d'une cellule à l'autre (roche, sable) dans `near-coast.ts`.

### ~~Les fonds près des côtes sont devinés~~ réglé sur `feat/mer-aaa` (EMODnet, NOAA, 29 déc.)

- **Mesuré** (EMODnet, `depth_sample`) : 15,6 m d'eau à 200 m de la plage de Cavalière ; notre profil de sable en met 4 à 5. Notre bathymétrie mondiale donne
  1,5 à 3,8 m jusqu'à 900 m de l'Almanarre. **Piste** : EMODnet ou Litto3D (SHOM), préparés hors du jeu.

### Marée basse : au-delà de 4 à 5 km, l'estran reste en partie peint en mer

- **Où** : `TIDE_SPOTS=montsaintmichel bun run e2e near-tide` (29 déc. 2026), bande bleue derrière le Mont. **Cause** (lue) : les tuiles de plus de 40 m par pixel ne connaissent pas le fond ;
  on y garde la mer plutôt que d'en faire un plateau. **Piste** : porter les fonds aux niveaux z 10 et 11.

### Marée : le bord de l'eau se mouchette sur un estran presque plat

- **Où** : Saint-Malo à basse mer ([capture](progress/mer-proche/maree-saintmalo.jpg)), une dizaine de mètres au-dessus de l'eau. **Cause** (supposée) : le micro-relief au mètre, d'un côté et de
  l'autre du niveau, quand la mer proche décide par cases de 4 m.

### ~~La nuit, les feux du rivage et des navires ne se reflètent pas dans la mer proche~~ réglé sur `feat/mer-aaa` (`src/world/shore-lights`, 29 déc.)

- **Reste** : les avions n'y sont pas ; de plus de 400 m de haut, rien ; une lumière jamais vue depuis qu'on est là n'est pas sur l'eau.

- **Où** : `LIFE_VIEWS=night bun run e2e near-life` (29 déc. 2026, [planche](progress/mer-proche/meteo-nuit.jpg)). **Vu** : la ville brille à l'horizon, l'eau devant elle reste noire ; seuls la
  Lune et les phares y font un chemin. **Piste** : la passe `lighthouse glints` étendue aux feux des navires et à une somme des feux de la ville par direction.

### Lumières de la ville sur l'eau : quelques traits en escalier vers 100 à 300 m

- **Où** : `LIFE_VIEWS=lamps,night bun run e2e near-life` ([planche](progress/mer-proche/ville-nuit.jpg)). **Cause** (lue) : la pente des vagues vient des profondeurs, à la résolution interne ; au ras de
  l'eau une rangée couvre plusieurs mètres. **Piste** : la normale écrite par la mer elle-même, au lieu de la relire.

### Pluie et tempête : les montagnes lointaines restent bleues, un liseré clair court sur l'horizon

- **Où** : `LIFE_VIEWS=storm,rain bun run e2e near-life` ([planche](progress/mer-proche/meteo-nuit.jpg)). **Cause** (supposée) : l'air du jeu entre l'œil et le relief est éclairé par le Soleil
  d'un ciel sans nuages, et la mer lointaine du jeu de même. **Preuve** : une vue de chaque ; présent hors de la mer proche, non vérifié mer proche éteinte.

### ~~`room-held-explore` : le contre-essai de l'A320 passe ou échoue selon la charge du Mac~~ réglé sur `fix/contour-appareil-cache` (31 déc.)

- **Vu** (29 déc. 2026, `check:impact`, quatre e2e lancés à côté) : « our a320 held 450 m… without its guard, lost » : sans protection, l'A320 passe 62 m au-dessus du relief au lieu de le
  toucher ; seul, deux fois de suite, il le touche (−1 et −2 m). L'avion protégé passe toujours. **Cause** (supposée) : le pas de la salle suit l'horloge du Mac (« the room's pace stretches
  these seconds »). **Piste** : une horloge pilotée par le test.
- **Le F-35 aussi, en ligne** (31 déc., « Deploy » de `b3701990f`) : sans sa garde, 12 m au-dessus du relief au moins et pas perdu ; ici, perdu trois fois sur trois (5 m, puis rupture entre 16,8 et 33,1 g).
- **Cause** (mesurée) : la salle règle notre pas de vol sur son heure, lue sur l'horloge du Mac ; et le temps mis à la rejoindre décalait le départ de quelques millisecondes : 194 ou 195 m/s retenus, donc un autre vol. **Remède** : dans ces essais, notre vol ne suit que
  ses propres pas (`room-held-world.ts`, `stepClock`). Crête de l'A320 à 1 200 m au lieu de 900 : sans garde, il se brise au lieu de frôler. Le seuil n'a pas changé.

### Appareil laissé à son autopilote : il évite un mur, pas forcément le second

- **Vu** une fois, reproduit deux fois (31 déc.) : l'essai du F-35 posait un mur de 6 000 m en anneau. La garde l'a fait tourner devant le premier côté ; 148 s plus tard, à 5 300 m et en montée, il a touché l'autre côté, compté comme un atterrissage. Un anneau est irréel, une vallée fermée ne l'est pas.
  L'essai a maintenant une vraie crête. **À faire** : un cas à deux murs, puis `heldpilot.ts`.

### ~~Polders : les champs sous le niveau de la mer sont inondés par l'eau du jeu~~ réglé sur `feat/mer-aaa` (30 déc.)

- **Vu** : Texel, Zuidplas, Flevoland ([avant et après](progress/mer-proche/polders.jpg)). **Causes**, trois : la bande de sable mouillé et le film des vagues s'étalaient sur tout champ sous la mer, à marée haute ; une règle
  effaçait les lacs, les canaux et les fossés des polders ;
  la mer proche prenait un canal pour la mer, avec ses vagues et son sable.
- **Correctif** : `trace.wgsl liteMaterial` et `liteWater`, `near-coast.ts shut` (une eau intérieure n'est la mer que si elle la rejoint). **Preuve** : e2e `near-polder`, qui échoue sur l'ancien code ;
  `tests/near-coast.test.ts`, `tests/shore-relief.test.ts`.
- **Reste** : tant que le niveau 12 du relief n'est pas arrivé (jusqu'à une demi-minute quand on y est posé d'un coup), les champs lointains sont encore de l'eau ; un étang relié à la mer par un canal
  peut changer d'eau quand on s'en approche ; la limite entre deux sortes d'eau se voit sur les grands lacs, vers 3 et 14 km. Le sol reste à 0 au lieu de −2 à −6 m : [étude](ETUDE-SOL-SOUS-LA-MER-2026-12-30.md).

### Derrière les plages du monde, le sol porte encore les toits du front de mer

- **Vu** : Copacabana, des collines de 10 à 20 m sous les immeubles ([capture](progress/mer-proche/monde-copacabana-above.jpg)). **Cause** (lue) : le radar mesure les toits.
  La correction s'arrête à 80 m derrière la plage. **Piste** : un relief sans bâtiments (licence à vérifier).

### EMODnet répond lentement et parfois pas

- **Mesuré** (29 déc., quinze lectures) : 0,3 à 12 s la tuile, des erreurs 502 passagères. Le jeu ne l'attend pas, les fonds arrivent après. **Piste** : préparer nos propres
  tuiles de fonds et les servir (Litto3D en France).

### Des rochers bas de moins de 4 m manquent ou s'arrondissent

- **Cause** (lue) : la côte est lue sur des cellules de 4 m ; une cellule est à terre si cinq des neuf voisines le sont.

## Relevés en tournant le film de SOHO (29 décembre 2026)

### La nuit, vus de 175 km, les nuages sont des taches beiges à bords durs (relevé le 29 décembre 2026, `film/soho`, kerr-mini)

- **Où** : visite de SOHO, orbite d'attente, le 2 décembre 1995 à 9 h 26 UTC, au-dessus du Pacifique ; 1080p, échelle 1.
- **Vu** : des nappes plates et un moucheté noir à leurs bords, sans dégradé ni relief : [capture](progress/soho/defaut-nuages-nuit-2026-12-29.jpg). Attendu : des nuages
  bleu sombre aux bords doux.
- **Preuve** : vu à chaque passage, à l'échelle 0,5 et 1. **Cause** : non cherchée. **Piste** : l'exposition de nuit éclaircit la carte des nuages au-delà de ses nuances.
  Le film le contourne : aucun nuage dans ces deux plans.

### Aurore vue du sol : le rideau s'arrête net au milieu du ciel (relevé le 29 décembre 2026, `film/soho`, kerr-mini)

- **Où** : 67,94° N, 13,13° E, 12 m, le 30 octobre 2003 à 21 h 30 UTC, `aurora: 8`, cap 210 ; bouts vers les caps 108 et 218.
- **Vu** : [le rideau finit par un pli vertical](progress/soho/defaut-aurore-bout-2026-12-29.jpg). Attendu : il s'affine et pâlit. Même chose vu de 420 km.
- **Preuve** : vu à plusieurs caps. **Cause** : non cherchée. Le film cadre entre les deux bouts.

## Relevés en faisant les images du titre (29 décembre 2026)

### Au large de Porto (Corse) : des rectangles couleur sable posés sur la mer (relevé le 29 décembre 2026, `feat/avant-jeu-aaa`, M1 Max)

- **Où** : F-35 à 42,27° N, 8,62° E, 900 m du sol, cap 250, le 10 juillet 2026 à 18 h 05 UTC, vue extérieure (yaw 218, pitch 5, 26 m), Terre
  raster, imagerie satellite. `scripts/title-keyart.ts` (version `afb462e66`, `plane-f35`).
- **Vu** : la mer s'arrête net en escalier ; au-delà, un beige uni. L'image avait convergé, aucune tuile en attente. Deux passages, même image :
  [capture](progress/avant-jeu/defaut-mer-porto-corse.jpg). Attendu : la mer partout.
- **Preuve** : vu deux fois. **Cause** : non cherchée. **Piste** : la profondeur de l'eau des tuiles côtières, à cet endroit précis.

### Mont-Blanc vu de 4 600 m : un pan de montagne blanc, sans imagerie, à bord droit (relevé le 29 décembre 2026, `feat/avant-jeu-aaa`, M1 Max)

- **Où** : F-35 à 45,86° N, 6,95° E, 4 600 m du sol, cap 230, le 10 juillet 2026 à 17 h 55 UTC, vue extérieure (yaw 212).
- **Vu** : devant l'avion, un quadrilatère de neige lisse à bord droit au milieu de pentes texturées. Aucune tuile en attente.
- **Preuve** : vu une fois. **Cause** : non cherchée ; supposée : l'imagerie d'une tuile manquante remplacée par la teinte de la neige.

## Relevés en écrivant les guides de pilotage (28 et 29 décembre 2026)

Une cinquantaine de défauts relevés par les rédacteurs de `docs/guides/`, du plus gênant pour un joueur au moins gênant. Chaque entrée dit sa preuve :
lu dans le code, constaté en exécutant le code, vu sur une capture, ou supposé. Les lignes sont celles de `7ab8338ef`, à quelques lignes près. Les guides
décrivent ce que le jeu fait aujourd'hui : régler une entrée demande de relire le guide nommé.

### ~~A320 : la poignée du frein de parc serre et ne lâche jamais (relevé le 29 décembre 2026, guides)~~ — réglé le 29 décembre 2026 (`63f945245`, `src/a320/deckctl.ts`), avec le capot de l'IDG 1, même défaut ; `tests/deck-returns.test.ts` manipule chaque commande des quatre postes

- **Où** : A320, poignée du frein de parc (`src/a320/deckctl.ts:134`).
- **Vu** : Elle serre, elle ne lâche jamais ; seule la roue le fait. Attendu : un clic ou la molette la serre, un autre la lâche.
- **Preuve** : constaté en exécutant le vrai code du jeu, sans affichage. **Piste** : dans `property-adjust` ou `property-cycle`, revenir à 0 depuis 1 ; un essai qui clique deux fois. Guide à relire : `a320`.

### ~~Hélicoptères : l'aide et la roue donnent B pour les flotteurs, la vraie touche est Maj+P (relevé le 29 décembre 2026, guides)~~ — réglé le 29 décembre 2026 (`63f945245`), garde `tests/named-keys.test.ts`

- **Où** : Hélicoptères, flotteurs (`src/ui/keyhints.ts`, `src/ui/heliwheel.ts:265`).
- **Vu** : L'aide et la roue disent B, qui répond « Pas sur l'hélicoptère » ; la vraie touche est Maj+P. Attendu : la touche annoncée les arme.
- **Preuve** : lu dans le code, pas vu dans le jeu. **Piste** : écrire Maj+P aux deux endroits, ou lire la touche par `keyFor` ; un test qui compare l'aide au clavier. Guide à relire : `h145`, `ec130`.

### ~~Mission « La fronde » : perdue avec le moteur Équipage, la mission suivante reste fermée (relevé le 29 décembre 2026, guides)~~ — réglé le 29 décembre 2026 (`63f945245`) : l'Endurance part sur sa trajectoire de fronde (`theirFlybyPose`), 20/20 avec les deux moteurs. Elle échouait pour tous : sa scène impose le moteur Équipage

- **Où** : Mission « 6 · La fronde » (`src/game/spacemissions.ts`, `c6-slingshot`).
- **Vu** : Le vaisseau tombe dans le trou noir en 43 h et la mission 7 reste fermée ; avec le moteur Cinéma, elle réussit. Attendu : elle se réussit avec le moteur Équipage.
- **Preuve** : constaté en exécutant le vrai code du jeu, sans affichage. **Piste** : rejouer la mission avec les deux moteurs ; élargir la fenêtre de passage, ou exiger le moteur Cinéma dans l'énoncé. Guide à relire : `endurance`.

### ~~Drone au doigt : l'altitude, la vitesse et le chronomètre passent sous le manche et la manette des gaz (relevé le 29 décembre 2026, e2e `guides-fixes`, kerr-mini)~~ — réglé le 29 décembre 2026 (`a62ee8581`) : ces chiffres se rangent à côté, ou au-dessus sur un téléphone tenu droit

- **Où** : `.dosd-bl` et `.dosd-br` de `src/style.css`, sous `body.touch-flight`.
- **Vu** : sur une tablette (1180 × 820), « 8.5M » coupé par la manette des gaz et « 00:01 » sous le manche.
- **Preuve** : captures du mini ; l'e2e `guides-fixes` vérifie maintenant qu'aucun chiffre ne touche une commande, en trois tailles d'écran.

### ~~Vers Saturne : le plan refusé une fois sur trois, « la visée n'a pas abouti » ; le chapitre 2 bloqué (relevé le 29 décembre 2026, e2e `missions-entieres`, kerr-mini)~~ — réglé le 29 décembre 2026 (`3d541b5f5`) ; deux tests de `tests/our-plan.test.ts`

- **Où** : ordinateur de vol, onglet MISSION, depuis une orbite terrestre à 800 km (`src/system/our-predict.ts`, `our-plan.ts`).
- **Vu** : 4 départs sur 12, pris autour de la même orbite, refusés (passage annoncé entre 0,4 et 95 millions de km) ; les autres à 15 000 km près.
- **Cause** : mesurée. Le repère du jeu suit Saturne, que ses lunes secouent (Titan : 1,3 m/s en 16 jours) ; des pas de plusieurs jours lisaient cette secousse au hasard, et le premier pas hors de la sphère de la Terre faisait 540 000 km. Deux calculs du même trajet finissaient à 7 millions de km l'un de l'autre après 1 500 jours.
- **Réglé** : la croisière se calcule autour du Soleil, le pas suit aussi le temps de passage près d'un astre, et le passage au plus près se lit entre deux points. 12 départs sur 12, à 40 km de la hauteur demandée, correction de 0 m/s.

### ~~Le même bruit en vol, au-delà d'une demi-journée de jeu par image (relevé le 29 décembre 2026, session Crew)~~ — réglé le 29 décembre 2026 (`911598fff`) : la croisière se calcule autour du Soleil en vol aussi (`src/system/cruise.ts`, partagé avec la carte) ; 371 km d'écart à 2 jours par image, 654 km à 8 jours ; `tests/fleet-coast.test.ts`

- **Où** : `coastHome` (`src/system/our-coast.ts`) et le vol libre (`src/controller/motion.ts`), qui gardent le repère de Saturne.
- **Vu** : `coastHome` exécuté sans affichage, 400 jours vers Saturne, écart au trajet de la carte : 40 km jusqu'à 0,1 jour par image, 2 600 km à 0,5 jour, 59 000 km à 2 jours, 289 000 km à 8 jours. Les corrections en route devraient le reprendre (supposé). **Piste** : le même changement de repère que `predictOurs` (`CRUISE_STEP`).

### ~~Le plan vers Saturne annonçait « sur une orbite de 200 km » en visant 91 904 km ; « 7.1 y » sur la carte en français (relevé le 29 décembre 2026, e2e `missions-entieres`, kerr-mini)~~ — réglé le 29 décembre 2026 (`d0184bd75`) ; `tests/clock.test.ts`, `tests/our-plan.test.ts`

- **Vu** : la hauteur demandée est relevée au-dessus des anneaux, la ligne d'arrivée gardait celle demandée.

### ~~Ordinateur de vol : le tableau des poussées est coupé à droite (relevé le 29 décembre 2026, e2e `missions-entieres`, kerr-mini)~~ — réglé le 29 décembre 2026 (`911598fff`) : deux lignes par poussée au lieu de sept colonnes ; `missions-entieres` vérifie que rien ne déborde

- **Où** : onglet MISSION, un plan prévisualisé, fenêtre de 1600 × 900. **Vu** : [les colonnes après PRO sortent de la carte](progress/guides-defauts/plan-saturne-apres.jpg). **Piste** : des colonnes plus étroites, ou les corrections sur deux lignes.

### ~~Mer de Glace : des murs droits d'une vingtaine de mètres pendant que le relief se charge (relevé le 29 décembre 2026, e2e `heli-rescue`, kerr-mini)~~ — réglé le 29 décembre 2026 (`911598fff`) : le relevé est raccordé à ses voisines encore mondiales sur 48 texels, puis rendu tel quel quand elles arrivent (`src/system/tile-seams.ts`) ; `tests/tile-seams.test.ts`

- **Où** : secours « L'alpiniste de la Mer de Glace », en arrivant sur le glacier par ses propres moyens. **Vu** : [un carré de glacier plus bas que ses voisins, bordé de murs](progress/guides-defauts/mer-de-glace-avant.jpg), « Relief · 177 tiles » en cours ; plus rien une minute après.
- **Cause** : mesurée. Chaque tuile arrive en données mondiales, puis son relevé national la remplace, une par une ; ici les données mondiales sont 20,6 m au-dessus du RGE ALTI de l'IGN (médiane d'une tuile z 17). Le fondu n'existait qu'au bord d'un niveau, pas entre deux tuiles du même niveau.

### ~~Une mission spatiale commençait derrière la carte laissée ouverte ; « Depuis : sun » et « AU » en français (relevé le 29 décembre 2026, e2e `missions-entieres`, kerr-mini)~~ — réglé le 29 décembre 2026 (`efe9df28b`) : la carte se ferme au départ (`placeSpaceStart`), l'ordinateur dit « Soleil » et « UA »

- **Vu** : après le chapitre 2, planifié sur la carte, les chapitres 3, l'ISS et le secours commençaient sans qu'on voie le vaisseau.

### ~~« Le secours » gagné en une seconde : l'amarrage du Lander comptait pour le nôtre (relevé le 29 décembre 2026, session Crew, en volant la mission)~~ — réglé le 29 décembre 2026 (`569c27ae5`) ; `tests/spacemissions.test.ts`

- **Où** : `src/controller/spacecourse.ts` (`fixOf`, objectif « amarré »), lu par les missions, les défis, les leçons et les rôles coopératifs.
- **Vu** : l'Endurance en vrille part avec le Lander sur son port arrière ; n'importe quel amarrage de la flotte validait l'objectif.
- **Preuve** : l'essai échoue sans le correctif. La mission se vole ensuite en entier : amarrée en 2 min, 20/20 avec chaque moteur.

### ~~Chapitre 3, le trou de ver : rien ne dit comment le traverser (relevé le 29 décembre 2026, session Crew, en volant la campagne)~~ — réglé le 29 décembre 2026 (`569c27ae5`) : l'énoncé le dit ; `tests/spacemissions.test.ts`

- **Vu** : le vaisseau part à 29,5 millions de km de la sphère. L'autopilote d'approche annonce « Arrivé » et s'arrête à 22 millions de km ; au moteur
  Équipage et au temps réel, la traversée demande une journée.
- **Preuve** : nez sur la cible, plein gaz, temps accéléré : traversé, 20/20 avec chaque moteur.

### ~~A320 : « SINK RATE » sonnait toutes les deux secondes sous 3 000 m, même en palier ou en montée (relevé le 29 décembre 2026, e2e `guides-fixes`, kerr-mini)~~ — réglé le 29 décembre 2026 (`2641dda65`) ; `tests/a320-callouts.test.ts`

- **Où** : `src/a320/sound/callouts.ts`, alertes sol complètes. Relevé d'abord comme un effet du placement à 3 000 m : c'était à tout moment.
- **Vu** : le jeu dit si l'annonce est permise (`gpwsOf().sinkRate`), l'A320 le lisait comme « il descend trop vite ».
- **Correctif** : l'enveloppe du mode 1 de l'EGPWS, celle du MK VIII de FlightGear, d'où viennent ces sons.
- **Preuve** : silence en palier, en montée et en finale normale ; annonce à 4 000 ft/min à 1 500 ft et à 1 500 ft/min à 200 ft.

### ~~Téléphone tenu droit : les crédits des données recouvrent le manche tactile (relevé le 29 décembre 2026, e2e `guides-fixes`, kerr-mini)~~ — réglé le 29 décembre 2026 (`2641dda65`) : repliés sous « © » entre le manche et les touches de roulis ; vérifié par `guides-fixes`

- **Où** : `.hud-rail-br` de `src/style.css`, sous `body.touch-flight`, écran de 390 × 844.
- **Vu** : les mentions « ESA, OpenStreetMap, IGN… » passent sur six lignes et couvrent le bas du manche ; ses liens peuvent prendre le doigt.
- **Preuve** : capture du mini (job `20261229-060313-guides-fixes`, `3b-drone-390.png`). **Piste** : les replier sous un bouton « © », comme la carte.

### ~~Mission 7, Edmunds : posé, et la mission ne se termine jamais (relevé le 29 décembre 2026, session Crew, en volant la campagne)~~ — réglé le 29 décembre 2026 (`441a96eea`) : la mission lit aussi l'appareil posé sur un monde de Gargantua ; `tests/spacemissions.test.ts`

- **Où** : `src/controller/spacecourse.ts` (`fixOf`, objectif « posé »), dernier chapitre `c7-edmunds`. TARS avait le même trou (`src/main.ts`).
- **Vu** : « Landed on Edmunds · 1.5 m/s », puis plus de neuf heures de vol sans fin. Sur Miller, Mann et Edmunds, l'appareil posé est tenu par le
  repère local du monde, pas par `ourLanded`, que la mission lisait seul.
- **Preuve** : le vrai contrôleur, sans affichage, avec chaque moteur ; l'essai échoue sans le correctif.

### ~~Moteur Cinéma : l'atterrissage automatique reste suspendu à 3 m de la Lune et de Mars (relevé le 29 décembre 2026, session Crew, en volant les missions)~~ — réglé le 29 décembre 2026 (`441a96eea`) : courbe de freinage bornée à 2 g, sa correction effacée sous 0,8 m/s ; `tests/spacemissions.test.ts`

- **Où** : `src/descent.ts` (`brakingAccels`, `follow`) ; missions `moon-landing` et `mars-landing`, touche F7 partout.
- **Vu** : l'appareil tressaute à 5 cm au-dessus des 3 derniers mètres, 5 284 s de suite. Le moteur Cinéma (environ 1 000 g) demandait une courbe de
  4 110 m/s², que 30 images par seconde ne savent pas suivre.
- **Preuve** : le vrai contrôleur, sans affichage : toucher à 0,8 m/s sur la Lune et sur Mars, avec chaque moteur. L'essai échoue sans le correctif.

### ~~Mission « décoller, circulariser, se reposer » : elle dit G pour se poser, c'est F7 (relevé le 29 décembre 2026, guides)~~ — réglé le 29 décembre 2026 (`63f945245`), garde `tests/named-keys.test.ts`

- **Où** : Mission « décoller, circulariser, se reposer » (`src/game/missions.ts:78`, `:83`).
- **Vu** : Elle dit G, qui est le train. Attendu : la touche de l'atterrissage automatique : F7.
- **Preuve** : lu et relu dans le code, pas vu dans le jeu. **Piste** : F7 dans l'objectif et dans la liste des touches. Guide à relire : `ranger`.

### ~~A320, pupitre Assisté Visuel : FD, LOC et APPR ne font rien (relevé le 29 décembre 2026, guides)~~ — réglé le 29 décembre 2026 (`63f945245`) : ordres typés du FCU (`fcuAct`), chaque bouton essayé (`tests/crew-fcu.test.ts`)

- **Où** : A320, pupitre Assisté Visuel : FD, LOC, APPR (`src/ui/visual-assist.ts:198` à `:202`).
- **Vu** : Rien : ils envoient `FD`, `LOC`, `APPR`, le poste attend `FD1`, `LOCButton`, `APPRButton` (`src/a320/deckgame.ts:92`). Attendu : les boutons engagent les directeurs et l'approche.
- **Preuve** : lu et relu dans le code, pas vu dans le jeu. **Piste** : envoyer `FD1`, `LOCButton`, `APPRButton` ; un essai qui clique chaque bouton et lit le FMA. Guide à relire : `a320`.

### ~~Le stationnaire réengagé repart à son premier point (relevé le 29 décembre 2026, guides)~~ — réglé le 29 décembre 2026 (`e968d4029`) ; `tests/spaceassist.test.ts`

- **Où** : Stationnaire (8) réengagé après un déplacement, et protection du sol (`src/controller/lowthrust.ts:534`, `ourAnchor`).
- **Vu** : Il repart à son premier point : engagé à 296 m, réengagé à 221 m, il remonte à 296 m. Attendu : le vaisseau tient là où il est.
- **Preuve** : constaté en exécutant le vrai code du jeu, sans affichage. **Piste** : effacer `ourAnchor` quand le stationnaire est coupé. Guide à relire : `lander`.

### ~~« Chasse aux drones » : le texte donne Ctrl pour le canon, c'est Espace (relevé le 29 décembre 2026, guides)~~ — réglé le 29 décembre 2026 (`63f945245`), garde `tests/named-keys.test.ts`

- **Où** : Combat « Chasse aux drones » (`src/game/scenarios.ts:82`).
- **Vu** : Le texte dit Ctrl. Attendu : la touche du canon : Espace.
- **Preuve** : lu et relu dans le code, pas vu dans le jeu. **Piste** : « Espace ». Guide à relire : `f35`.

### ~~Drone au tactile : ni montée ni descente en ALT HOLD ou en drone photo, aucun bouton pour armer (relevé le 29 décembre 2026, guides)~~ — réglé le 29 décembre 2026 (`624f2e53f`) : levier rappelé au milieu en ALT HOLD et sur un drone photo, touches ARMER, mode et REPOSER ; `tests/dronesim-hands.test.ts` ; à voir à l'image

- **Où** : Drone, tactile (`src/ui/touchflight.ts`, `thrInput`).
- **Vu** : Sans effet sur un drone photo ni en ALT HOLD ; aucun bouton pour armer. Attendu : le levier fait monter et descendre ; des boutons arment et changent de mode.
- **Preuve** : lu dans le code, pas vu dans le jeu. **Piste** : lire `thrInput` comme une vitesse verticale dans ces modes ; deux boutons, armer et mode. Guide à relire : `drone`.

### ~~Roue, Autopilotes, « Transfert » : aucun écran ne planifie ce transfert~~ (relevé le 29 décembre 2026, guides) — réglé le 29 décembre (`2d14a2c7a`) : l'ordinateur de vol le planifie et le vole, moteur Équipage, près de Gargantua (`src/ui/fc/computer.ts`)

- **Où** : Roue, Autopilotes, « Transfert » (`camera.planTransfer`, `src/main.ts:4272`).
- **Vu** : Aucun écran n'appelle la planification : l'entrée répond toujours que rien n'est planifié. Attendu : un transfert se planifie quelque part, puis s'exécute là.
- **Preuve** : lu dans le code, pas vu dans le jeu. **Piste** : ajouter l'écran qui planifie, ou retirer l'entrée. Guide à relire : `ranger`, `endurance`.

### ~~Drone : Maj+X relance en plein vol quand Maj tient les gaz (relevé le 29 décembre 2026, guides)~~ — réglé le 29 décembre 2026 (`624f2e53f`) : en vol, coupe les gaz ; un second Maj+X repose ; `tests/dronesim-hands.test.ts`

- **Où** : Drone : Maj monte les gaz, Maj+X relance.
- **Vu** : Le drone est relancé en plein vol. Attendu : presser X, gaz tenus, coupe.
- **Preuve** : lu dans le code, pas vu dans le jeu. **Piste** : relancer seulement au sol ou désarmé, ou demander un second appui. Guide à relire : `drone`.

### ~~Navette en plané : la touche plein gaz annonce une remise de gaz sur les moteurs (relevé le 29 décembre 2026, guides)~~ — réglé le 29 décembre 2026 (`e968d4029`) : refusé, avec sa raison ; `tests/shuttle-commands.test.ts`

- **Où** : Navette en plané, touche plein gaz (`src/controller/computer.ts:1224`).
- **Vu** : L'annonce d'une remise de gaz « sur les moteurs », qu'elle n'a pas. Attendu : un refus.
- **Preuve** : lu dans le code, pas vu dans le jeu. **Piste** : refuser avec une phrase propre au planeur. Guide à relire : `navette`.

### ~~Navette sous 3 km : Maj+X engage le vol stationnaire (relevé le 29 décembre 2026, guides)~~ — réglé le 29 décembre 2026 (`e968d4029`) : le guidage d'atterrissage prend le plané

- **Où** : Navette sous 3 km, Maj+X (`src/controller/spaceassist.ts:107`).
- **Vu** : Le vol stationnaire est engagé, sans moteurs. Attendu : un vol stabilisé en plané.
- **Preuve** : lu dans le code, pas vu dans le jeu. **Piste** : une récupération de planeur : ailes à plat, vitesse de meilleure finesse. Guide à relire : `navette`.

### ~~Ranger amarré à l'Endurance en vrille : Maj+X abandonne après 30 s~~ (relevé le 29 décembre 2026, guides) — réglé le 29 décembre (`2d14a2c7a`) : il continue tant que la rotation baisse, et dit combien de minutes il reste

- **Où** : Maj+X depuis le Ranger amarré à l'Endurance en vrille.
- **Vu** : Abandon après 30 s (17,8 à 16,6 °/s). Attendu : la rotation s'arrête, comme depuis l'Endurance.
- **Preuve** : constaté en exécutant le vrai code du jeu, sans affichage. **Piste** : piloter l'ensemble amarré depuis le vaisseau-mère, ou le dire au joueur. Guide à relire : `endurance`.

### ~~EC130 : poignée au ralenti en vol, l'autorotation automatique ne part pas (relevé le 29 décembre 2026, guides)~~ — réglé le 29 décembre 2026 (`059b74ccd`, `HeliFlight.driven`) ; `tests/heli-aids.test.ts`, invariant HELI-17 et son témoin

- **Où** : EC130, poignée des gaz au ralenti en vol.
- **Vu** : Elle ne part pas : le moteur compte encore comme tournant. Attendu : l'autorotation automatique part.
- **Preuve** : constaté en exécutant le vrai code du jeu, sans affichage. **Piste** : juger le moteur par sa puissance, non par son état. Guide à relire : `ec130`.

### ~~EC130 : le bouton NAV du plan de vol est sans effet (relevé le 29 décembre 2026, guides)~~ — réglé le 29 décembre 2026 (`059b74ccd`, `src/ui/routepanel.ts`)

- **Où** : EC130, bouton NAV du plan de vol (`src/ui/routepanel.ts`, vers 390).
- **Vu** : Sans effet en hélicoptère ; Maj+M marche. Attendu : il engage le suivi du plan.
- **Preuve** : lu dans le code, pas vu dans le jeu. **Piste** : appeler le même ordre que Maj+M. Guide à relire : `ec130`.

### ~~F-35 : « ARRÊT IMPOSSIBLE » en rouge sur une finale normale~~ (relevé le 29 décembre 2026, guides) — réglé le 29 décembre (`2d14a2c7a`) : jugé seulement pour ce qui se pose sur sa poussée (`landsOnThrust`)

- **Où** : F-35, HUD en finale (`src/ui/hud/symbology.ts:1875`).
- **Vu** : « TWR < 1 · ARRÊT IMPOSSIBLE » en rouge. Attendu : rien sur un atterrissage normal.
- **Preuve** : vu sur une capture du jeu. **Piste** : ne juger l'arrêt que d'un vaisseau à moteurs. Guide à relire : `f35`.

### ~~F-35 : « NaN KM » sur la page TSD avec un plan de vol~~ (relevé le 29 décembre 2026, guides) — réglé le 29 décembre (`2d14a2c7a`) : la distance au point est calculée ; « -- » sans distance

- **Où** : F-35, page TSD avec un plan de vol (`src/f35/pcd.ts:2182`).
- **Vu** : « NaN KM ». Attendu : une distance.
- **Preuve** : vu sur une capture du jeu. **Piste** : tester la distance avant de l'écrire ; « -- » sinon. Guide à relire : `f35`.

### ~~F-35 : un repère d'orbite reste sur le HUD en vol~~ (relevé le 29 décembre 2026, guides) — réglé le 29 décembre (`2d14a2c7a`) : les repères d'orbite sont réservés aux vaisseaux, sur les deux HUD

- **Où** : F-35, HUD en vol.
- **Vu** : Un repère d'orbite jaune reste affiché. Attendu : rien d'orbital.
- **Preuve** : vu sur une capture du jeu. **Piste** : réserver ce repère au HUD d'espace. Guide à relire : `f35`.

### ~~F-35 : la bande d'état du PCD est coupée à gauche~~ (relevé le 29 décembre 2026, guides) — réglé le 29 décembre (`2d14a2c7a`) : les colonnes évitent l'échancrure de l'écran

- **Où** : F-35, bande d'état du PCD.
- **Vu** : La première est coupée à gauche (« LT 2900 »). Attendu : des colonnes entières.
- **Preuve** : vu sur une capture du jeu. **Piste** : décaler ou réduire la première colonne. Guide à relire : `f35`.

### ~~F-35C choisi : « Préparer un vol » et le titre écrivent F-35B~~ (relevé le 29 décembre 2026, guides) — réglé le 29 décembre (`2d14a2c7a`) : la variante choisie est lue partout

- **Où** : F-35C choisi : « Préparer un vol » et l'écran-titre (`src/ui/flighthub.ts`, `src/ui/title/plane.ts`).
- **Vu** : F-35B. Attendu : F-35C.
- **Preuve** : lu dans le code, pas vu dans le jeu. **Piste** : lire la variante choisie. Guide à relire : `f35`.

### ~~TARS sans clé, en F-35 : le carburant répondu en delta-v~~ (relevé le 29 décembre 2026, guides) — réglé le 29 décembre (`9b5c5af6b`) : en kilogrammes et en minutes, au débit du moment (`tests/tars-fuel.test.ts`)

- **Où** : TARS sans clé, en F-35 : « Combien de carburant ? » (`src/game/tars.ts:205`).
- **Vu** : « 0.0 mètres par seconde de delta-v ». Attendu : des kilos, un temps.
- **Preuve** : vu sur une capture du jeu. **Piste** : répondre en kilogrammes et en minutes pour un avion. Guide à relire : `commun`.

### ~~Miller : « une heure = sept ans » dans les textes, environ 1 h 11 dans le jeu~~ (relevé le 29 décembre 2026, guides) — réglé le 29 décembre (`2d14a2c7a`) : décision de Sam : la phrase du film reste, dite comme telle, avec la valeur du jeu à côté (1 h 11, calculée par `tests/miller-hour.test.ts`)

- **Où** : Une heure sur Miller (`src/game/spacecourse.ts:616`, `spacemissions.ts:210`, `fr-spacemissions.ts:63`, leçon 14).
- **Vu** : « Sept ans ». Attendu : ce que la physique du jeu donne : environ 1 h 11.
- **Preuve** : constaté en exécutant le vrai code du jeu, sans affichage. **Piste** : changer les textes, ou le dire comme la phrase du film. À trancher par Sam. Guide à relire : `ranger`, `endurance`.

### ~~Leçon spatiale 1 : « les flèches » tournent le nez, or elles règlent les gaz (relevé le 29 décembre 2026, guides)~~ — réglé le 29 décembre 2026 (`c598fef56`)

- **Où** : Espace, leçon 1 (`src/i18n/fr-spaceschool.ts:14`).
- **Vu** : « Les flèches » : haut et bas règlent les gaz. Attendu : les touches qui tournent le nez.
- **Preuve** : lu dans le code, pas vu dans le jeu. **Piste** : nommer les vraies touches par `keyFor`. Guide à relire : `ranger`.

### ~~Posé, « le pilote automatique : 7 » au lieu de F7 (relevé le 29 décembre 2026, guides)~~ — réglé le 29 décembre 2026 (`c598fef56`), garde `tests/named-keys.test.ts`

- **Où** : `src/i18n/fr-fc.ts:567` (et l'anglais).
- **Vu** : « le pilote automatique : 7 ». Attendu : F7.
- **Preuve** : lu et relu dans le code, pas vu dans le jeu. **Piste** : « F7 », en français et en anglais. Guide à relire : `ranger`.

### ~~Hélicoptères : « En finale » et « En croisière » annoncent les distances d'un avion (relevé le 29 décembre 2026, guides)~~ — réglé le 29 décembre 2026 (`059b74ccd`) ; `tests/title-plane.test.ts`

- **Où** : Hélicoptères, « Préparer un vol » et le titre (`src/ui/flighthub.ts:170`, `src/ui/title/plane.ts:82`).
- **Vu** : 15 et 40 km, ceux d'un avion. Attendu : 5 et 15 km.
- **Preuve** : lu dans le code, pas vu dans le jeu. **Piste** : les distances selon l'appareil. Guide à relire : `h145`, `ec130`.

### ~~Hélicoptères : l'infobulle du phare donne la touche L, qui n'existe pas (relevé le 29 décembre 2026, guides)~~ — réglé le 29 décembre 2026 (`c598fef56`), sur les deux appareils ; garde `tests/named-keys.test.ts`

- **Où** : Hélicoptères, infobulle du phare (`src/heli/deck.ts:287`).
- **Vu** : L, qui ne fait rien. Attendu : une touche qui existe.
- **Preuve** : lu dans le code, pas vu dans le jeu. **Piste** : retirer la touche, ou en donner une. Guide à relire : `h145`, `ec130`.

### ~~EC130 : l'alerte du rotor de queue donne le mauvais sens (relevé le 29 décembre 2026, guides)~~ — réglé le 29 décembre 2026 (`059b74ccd`) ; `tests/heli-aids.test.ts`

- **Où** : EC130, alerte du rotor de queue (`src/ui/hud/alerts.ts`, `heli-tail`).
- **Vu** : L'alerte dit à droite, comme au H145. Attendu : la cabine tourne à gauche.
- **Preuve** : lu dans le code, pas vu dans le jeu. **Piste** : le sens selon le rotor de l'appareil. Guide à relire : `ec130`.

### ~~EC130 : l'autonomie du VEMD est trop optimiste (relevé le 29 décembre 2026, guides)~~ — réglé le 29 décembre 2026 (`059b74ccd`) : le débit affiché est ce que le réservoir perd, sur les deux appareils ; `tests/heli-aids.test.ts`

- **Où** : EC130, autonomie du VEMD (`src/heli/systems.ts`, `S.flow`).
- **Vu** : Environ 20 % trop optimiste. Attendu : le débit réel.
- **Preuve** : constaté en exécutant le vrai code du jeu, sans affichage. **Piste** : le même débit que le modèle de vol. Guide à relire : `ec130`.

### ~~EC130 : des alertes et une leçon parlent de deux moteurs (relevé le 29 décembre 2026, guides)~~ — réglé le 29 décembre 2026 (`059b74ccd`) ; `tests/heli-aids.test.ts`

- **Où** : EC130, alertes et leçon d'autorotation (`src/heli/tasks.ts:203`, `:215`).
- **Vu** : Des textes de biturbine. Attendu : une turbine.
- **Preuve** : lu dans le code, pas vu dans le jeu. **Piste** : des textes au singulier pour l'EC130. Guide à relire : `ec130`.

### ~~EC130 : aucune alarme de survitesse (relevé le 29 décembre 2026, guides)~~ — réglé le 29 décembre 2026 (`059b74ccd`) : « TROP VITE — VNE », sur les deux appareils (le H145 n'avait que son chiffre rouge) ; `tests/heli-aids.test.ts`

- **Où** : EC130, survitesse.
- **Vu** : Aucune. Attendu : une alarme.
- **Preuve** : lu dans le code, pas vu dans le jeu. **Piste** : une alarme à la vitesse limite, comme au H145. Guide à relire : `ec130`.

### ~~Hélicoptères : le message dit que les flotteurs se replient au sol (relevé le 29 décembre 2026, guides)~~ — réglé le 29 décembre 2026 (`059b74ccd`) ; `tests/heli-aids.test.ts`

- **Où** : Hélicoptères, flotteurs sortis (`src/controller/heliflight.ts:861`).
- **Vu** : Seul Maj+X les range. Attendu : « Se replient au sol ».
- **Preuve** : lu dans le code, pas vu dans le jeu. **Piste** : changer la phrase : « Maj+X les range ». Guide à relire : `h145`.

### ~~A320 : « Pas encore relié » sur des boutons qui agissent (relevé le 29 décembre 2026, guides)~~ — réglé le 29 décembre 2026 (`e968d4029`), garde `tests/a320-deck.test.ts`

- **Où** : A320, infobulles de CLR, RCL, T.O CONFIG et du voyant rouge (`src/a320/deckgame.ts:66`, `:405`).
- **Vu** : « Pas encore relié », alors qu'ils agissent. Attendu : ce qu'ils font.
- **Preuve** : lu dans le code, pas vu dans le jeu. **Piste** : relire la liste des commandes non reliées. Guide à relire : `a320`.

### ~~A320 : AP1, AP2 et A/THR annoncés « Déconnexion » (relevé le 29 décembre 2026, guides)~~ — réglé le 29 décembre 2026 (`e968d4029`)

- **Où** : A320, infobulles d'AP1, AP2, A/THR (`src/i18n/fr-a320-deck.ts:31`).
- **Vu** : « Déconnexion ». Attendu : engager, couper.
- **Preuve** : lu dans le code, pas vu dans le jeu. **Piste** : « engager ou couper ». Guide à relire : `a320`.

### ~~A320, Assisté Visuel : « ±1000 » fait 100 ft, « rentrez les volets (P) » les sort (relevé le 29 décembre 2026, guides)~~ — réglé le 29 décembre 2026 (`63f945245`, `c598fef56`)

- **Où** : A320, Assisté Visuel (`src/ui/visual-assist.ts:273`, `visual-assist-pure.ts:126`).
- **Vu** : 100 ft si le pas est à 100 ; P ne fait que les sortir. Attendu : ±1000 ft ; rentrer les volets.
- **Preuve** : lu dans le code, pas vu dans le jeu. **Piste** : un pas fixe de 1 000 ft ; retirer la touche P du conseil. Guide à relire : `a320`.

### ~~A320 : un refus renvoie à la page HOLD du MCDU, qui n'existe pas (relevé le 29 décembre 2026, guides)~~ — réglé le 29 décembre 2026 (`e968d4029`)

- **Où** : A320, refus d'une attente (`src/i18n/fr-a320.ts:3`).
- **Vu** : La page HOLD du MCDU n'existe pas. Attendu : une page qui existe.
- **Preuve** : lu dans le code, pas vu dans le jeu. **Piste** : changer la phrase, ou faire la page. Guide à relire : `a320`.

### ~~Navette : l'onglet ATTERRIR annonce 2 000 km de portée latérale, le planificateur en utilise 1 300 (relevé le 29 décembre 2026, guides)~~ — réglé le 29 décembre 2026 (`e968d4029`) : une seule portée, `SHUTTLE_REACH`

- **Où** : Navette, onglet ATTERRIR (`src/controller/computer.ts:197`).
- **Vu** : 2 000 km. Attendu : 1 300 km de portée latérale, celle du planificateur.
- **Preuve** : lu dans le code, pas vu dans le jeu. **Piste** : lire la portée de `src/shuttle/entry-law.ts`. Guide à relire : `navette`.

### ~~Navette : « Mise en orbite » propose une autre orbite que la sienne (relevé le 29 décembre 2026, guides)~~ — réglé le 29 décembre 2026 (`e968d4029`) : 300 km, 51,6°, comme son guidage

- **Où** : Navette, « Mise en orbite » (`src/ui/fc/computer.ts`, vers 328).
- **Vu** : 200 km, plein est. Attendu : l'orbite qu'elle vise : 300 km, 51,6°.
- **Preuve** : lu dans le code, pas vu dans le jeu. **Piste** : proposer 300 km et 51,6° quand la navette est l'appareil. Guide à relire : `navette`.

### ~~Navette : la leçon « Poser la navette » sort le train trop tard (relevé le 29 décembre 2026, guides)~~ — réglé le 29 décembre 2026 (`e968d4029`) : train avant 600 m ; à revoler par l'e2e des cours

- **Où** : Navette, leçon « Poser la navette ».
- **Vu** : À 90 m du sol ; l'automatisme le sort sous 600 m. Attendu : le train assez tôt : il met 8 s.
- **Preuve** : lu dans le code, pas vu dans le jeu. **Piste** : « vers 600 m » dans la leçon. Guide à relire : `navette`.

### ~~De l'anglais dans l'interface française~~ (relevé le 29 décembre 2026, guides) — réglé le 29 décembre (`9b5c5af6b`) : traduit ; `scripts/check-bare-words.ts` voit toute phrase écrite en anglais dans le code, et l'e2e `guides-defects-2` lit les pages ; il reste 39 lignes tenues au cliquet : la console de Crew, la fenêtre d'outils (entrée à part), des notes de données, des noms propres

- **Où** : Interface française.
- **Vu** : « IN FLIGHT », « IN ORBIT » (pause, Continuer), « rpm », « shuttle », « Warp managed by the hub… », « 7,178 km » ; TARS hors ligne : « 1.5 kilomètres au-dessus de Terre. IN FLIGHT. » (`src/game/tars.ts:241`) ; ordinateur de vol : « AT AP », « AT PE », « NOW » (`src/ui/fc/computer.ts:355`, `:831`), noms des sites. Attendu : du français.
- **Preuve** : vu sur une capture du jeu. **Piste** : les traductions de `src/game/orbit.ts:238` existent déjà ; ajouter les autres, et la virgule française. Guide à relire : `commun`, `endurance`.

### ~~Atlas : des grues mêlées aux phares, aux noms bruts d'OpenStreetMap~~ (relevé le 29 décembre 2026, guides) — réglé le 29 décembre (`9b5c5af6b`) : les objets 3D fournis (monuments, grues) ont leur case, éteinte au départ ; « Grue à tour »

- **Où** : Atlas ; couche d'exemple « Cranes of the World », allumée par défaut (`src/gis/samples.ts:46`, `defaultOn: true`).
- **Vu** : des grues (« Tower crane · node/… ») parmi les phares ; elles restent même quand Phares est éteint. Attendu : rien que ce que le joueur a demandé, avec des noms lisibles.
- **Preuve** : vu sur une capture du jeu. **Piste** : éteindre cette couche par défaut, ou lui donner sa case et des noms en français (corrigé le 29 décembre : l'entrée accusait d'abord la couche des phares). Guide à relire : `commun`.

### ~~« Secours en montagne » n'est jamais affiché au titre (relevé le 29 décembre 2026, guides)~~ — réglé le 29 décembre 2026 (`059b74ccd` et suivant) : les trois secours sont dans l'onglet Défis, les cinq leçons d'hélicoptère dans l'onglet École

- **Où** : « Secours en montagne » (`src/ui/title/activities.ts:189`).
- **Vu** : Défini, jamais affiché au titre.
- **Preuve** : lu dans le code, pas vu dans le jeu. **Piste** : l'afficher dans l'onglet des missions d'hélicoptère, ou la retirer. Guide à relire : `h145`.

### ~~Roue de l'A320 : ni « Préparer un vol », ni Replay, ni Photo, ni École (relevé le 29 décembre 2026, guides)~~ — réglé le 29 décembre 2026 (`e968d4029`)

- **Où** : Roue de l'A320.
- **Vu** : Ni « Préparer un vol », ni Replay, ni Photo, ni École.
- **Preuve** : lu dans le code, pas vu dans le jeu. **Piste** : ajouter ces secteurs, comme aux autres roues. Guide à relire : `a320`.

### ~~Caméra libre avec un A320 : l'entrée s'appelle « Voler en F-35 »~~ (relevé le 29 décembre 2026, guides) — réglé le 29 décembre (`9b5c5af6b`) : le nom de l'appareil choisi

- **Où** : Caméra libre, l'A320 étant l'appareil.
- **Vu** : L'entrée s'appelle « Voler en F-35 » (`src/main.ts`, vers 7386).
- **Preuve** : lu dans le code, pas vu dans le jeu. **Piste** : nommer l'appareil piloté. Guide à relire : `a320`.

### ~~Le drone reçoit la roue des vaisseaux (relevé le 29 décembre 2026, guides)~~ — réglé le 29 décembre 2026 (`624f2e53f`) : `src/ui/dronewheel.ts`

- **Où** : Drone.
- **Vu** : Il reçoit la roue des vaisseaux, dont des fonctions lui sont refusées.
- **Preuve** : lu dans le code, pas vu dans le jeu. **Piste** : une roue à lui : modèle, mode, école, courses. Guide à relire : `drone`.

### ~~Drones : l'inclinaison de caméra propre à chaque modèle ne sert pas (relevé le 29 décembre 2026, guides)~~ — réglé le 29 décembre 2026 (`624f2e53f`) : `camTiltTaken` ; celle que le joueur a choisie reste

- **Où** : Drones, inclinaison de la caméra (`src/drone/tuning.ts`).
- **Vu** : Celle propre à chaque modèle ne sert jamais : 30° pour tous.
- **Preuve** : lu dans le code, pas vu dans le jeu. **Piste** : lire l'inclinaison du modèle quand le réglage n'a pas été touché. Guide à relire : `drone`.

### ~~Course de drones : la prochaine porte est jaune sur la carte, verte dans le paysage (relevé le 29 décembre 2026, guides)~~ — réglé le 29 décembre 2026 (`624f2e53f`) : verte des deux côtés

- **Où** : Prochaine porte d'une course.
- **Vu** : Jaune sur la carte, verte dans le paysage.
- **Preuve** : lu dans le code, pas vu dans le jeu. **Piste** : une seule couleur. Guide à relire : `drone`.

### ~~Roue hors vol : « Guide d'ombre » marqué G, c'est Maj+J (relevé le 29 décembre 2026, guides)~~ — réglé le 29 décembre 2026 (`63f945245`), garde `tests/named-keys.test.ts`

- **Où** : Roue hors vol, « Guide d'ombre ».
- **Vu** : Marqué G ; c'est Maj+J.
- **Preuve** : lu dans le code, pas vu dans le jeu. **Piste** : « Maj+J ». Guide à relire : `commun`.

### ~~F-35 : des panneaux du HUD se couvrent~~ (relevé le 29 décembre 2026, guides) — réglé le 29 décembre (`2d14a2c7a`) : instructeur, échelle de tir, TCAS et ravitaillement ont chacun leur place, à toutes les hauteurs de fenêtre (`tests/hud-panels.test.ts`)

- **Où** : F-35, HUD.
- **Vu** : L'instructeur couvre l'avionique ; la liste des armes, l'échelle de tir ; l'alerte TCAS, « AAR CLEARED ».
- **Preuve** : vu sur une capture du jeu. **Piste** : placer ces panneaux l'un sous l'autre ; un essai de recouvrement par appareil. Guide à relire : `f35`.

### ~~Atlas : les boutons de la fiche d'un lieu débordent sur la carte~~ (relevé le 29 décembre 2026, guides) — réglé le 29 décembre (`9b5c5af6b`) : ils passent à la ligne

- **Où** : Atlas, fiche d'un lieu.
- **Vu** : Les boutons de droite débordent sur la carte.
- **Preuve** : vu sur une capture du jeu. **Piste** : passer les boutons sur deux lignes. Guide à relire : `commun`.

### ~~Fumées coupées net : séparation des boosters, éjection~~ (relevé le 29 décembre 2026, guides) — réglé le 29 décembre (`1ce3884f4`) : boosters : le cône de fumée s'efface à ses deux bouts et s'éclaircit en gonflant ; éjection : un ruban plus large que long, devenu des bouffées rondes (genre 12, `tests/contrails.test.ts`)

- **Où** : Fumées : séparation des boosters, éjection.
- **Vu** : Un pan coupé net ; un carré pointillé.
- **Preuve** : vu sur une capture du jeu. **Piste** : adoucir le bord du volume de fumée. Guide à relire : `navette`, `f35`.

### ~~La fenêtre des outils du jeu est en anglais~~ (relevé le 29 décembre 2026, session Unkernel) — réglé le 29 décembre (`ea4a8a01b`) : ses huit onglets, le rapport du contrôle et l'état du pilote passent par le dictionnaire (`src/i18n/fr-tools.ts`) ; la page VAISSEAU de la tablette aussi ; cliquet des phrases anglaises de 39 à 34

- **Où** : `src/ui/gametools.ts`, ses huit onglets (« Place », « Time », « Saves », « Journal »…).
- **Vu** : lu dans le code ; la garde des phrases en anglais en compte cinq, les libellés d'un mot lui échappent. Attendu : du français, ou une fenêtre
  gardée pour le développement et dite telle.
- **Piste** : la passer par `t()` comme les autres, environ soixante textes.

### ~~L'ordinateur de vol resté ouvert donne des chiffres d'orbite à un hélicoptère posé~~ (relevé le 29 décembre 2026, e2e `guides-defects-2`, kerr-mini) — réglé le 29 décembre (`ea4a8a01b`) : fermé sur tout appareil qui n'est pas un vaisseau, il dit pourquoi et se rouvre à bord d'un vaisseau ; la barre sous la carte lit la vitesse au sol (elle affichait 324,1 m/s, la rotation de la Terre) et n'a plus ni périapside ni apoapside (e2e `guides-defects-2`)

- **Vu** : ordinateur ouvert dans le Lander, puis H145 pris : « Altitude −9867 m », « Périapside −6373 km », et « Portée latérale : 30 km (la portance de la
  rentrée) » pour un hélicoptère posé à Chamonix. Attendu : l'ordinateur fermé, ou la page d'un aéronef.
- **Piste** : le fermer au changement pour un appareil qui n'est pas un vaisseau. L'appareil était pris par une commande de l'essai ; pas refait par les menus.

### ~~F2 en vol près d'un sol : le joueur serait posé à pied sous l'appareil~~ (relevé le 29 décembre 2026, guides) — réglé le 29 décembre (`2d14a2c7a`) : confirmé puis refusé en l'air, avec sa raison

- **Où** : `src/game/modes.ts`, `planMode` : le cas sans sol dessous est refusé, l'autre non.
- **Preuve** : supposé, lu dans le code, non essayé. **Piste** : l'essayer en vol à 100 m, puis refuser en l'air. Guide à relire : `commun`.

### ~~A320 : un autofrein armé supprime le freinage au ralenti pendant le roulage (relevé le 29 décembre 2026, guides)~~ — réglé le 29 décembre 2026 (`e968d4029`, `71c4190a9`) : sous 40 kt, le ralenti freine même autofrein armé (choix de Sam) ; les quatre cas dans `tests/a320-rolling.test.ts`, GRD-6 dans l'explorateur de l'A320 au sol

- **Où** : `src/controller/motion.ts:543`.
- **Preuve** : lu dans le code ; peut-être voulu. **Piste** : à trancher par Sam ; le guide l'explique. Guide à relire : `a320`.

### ~~F-35 : la liste d'approche du PCD demande moins de 82 m/s, l'approche automatique vole vers 92 m/s réservoirs pleins~~ (relevé le 29 décembre 2026, guides) — réglé le 29 décembre (`2d14a2c7a`) : le seuil suit la masse

- **Où** : `src/f35/pcd.ts`, page CKL.
- **Preuve** : lu dans le code. **Piste** : un seuil qui suit la masse. Guide à relire : `f35`.

### ~~H145 : voyants AP1 et A.TRIM, « OFF » allumé alors qu'ils sont engagés (relevé le 29 décembre 2026, guides)~~ — réglé le 29 décembre 2026 (`702befa52`) : ces trois touches disent OFF éteintes et rien engagées ; `tests/heli-deck.test.ts` ; à revoir à l'image

- **Où** : `src/heli/deck.ts:89` ; dessin des touches : `scripts/build-h145-cockpit.py:305`.
- **Vu** : pilote automatique engagé (points verts sur HDG et TAS, ALT affiche « ON »), A.TRIM et AP1 affichent « OFF » en jaune.
- **Preuve** : vu sur une capture du jeu (`console`) et lu dans le code. **Piste** : inverser l'état de ces touches, AP2 compris (caché sur l'image). Guide à relire : `h145`.

### ~~EC130 : « 100 % » de carburant donne 215 kg dans un réservoir de 425 kg~~ (relevé le 29 décembre 2026, guides) — réglé le 1er janvier 2027 (`feat/helico-plein`, décision de Sam)

- **Réglé** : 100 % est un réservoir plein (425 kg à l'EC130, 723 kg au H145), et l'appareil part à 50 %, comme avant à 3 kg près (`vessels.ts fuelFull`, `startFuel`), à la fiche
  « Préparer un vol », à l'accueil et dans ce que TARS répond. Plein, le stationnaire tient sans les mains et dure 140 et 144 min au lieu de 78 et 79 (calculé, `tests/heli-fuel.test.ts`).
  Les sauvegardes gardent des kilos : rien n'y change.

- **Où** : `src/vessels.ts`, `src/ui/flighthub.ts`.
- **Preuve** : lu dans le code. **Piste** : un plein de 425 kg, ou « moitié » dans la fiche. Guide à relire : `ec130`.
- **D'où vient 215 kg** (lu le 29 décembre) : c'est la charge de départ, choisie à la moitié du réservoir quand l'appareil a été fait (`50c0a19e7` ; le commentaire de
  `src/vessels.ts` dit « half its fuel »). Le H145 fait de même : 360 kg sur 723. La fiche « Préparer un vol » prend cette charge pour « 100 % ». Rien n'est changé : à trancher.

### ~~Vu de l'extérieur, un rectangle d'un pixel entoure l'appareil~~ (relevé le 29 décembre 2026, guides, kerr-mini) — réglé le 29 décembre (`1ce3884f4`) : l'image de l'appareil garde d'anciens pixels hors de sa boîte, que l'agrandissement mêlait à sa première rangée ; l'affichage la lit un pixel en dedans (`innerBox`, `tests/ship-box.test.ts`, e2e `craft-box` avec son témoin)

- **Où** : vue extérieure en vol, ciel ou relief derrière l'appareil : F-35 devant le mont Blanc, A320 en croisière.
- **Vu** : un trait sombre d'un pixel, droit, dessine une partie d'un cadre autour de l'appareil. F-35, image de 1 920 × 950 : bord gauche à x = 113, haut à y = 214, bas à y = 896, le bas s'arrête à x = 1 649. A320 : bord gauche à x = 289. Aucun trait trouvé sur les vues extérieures du H145 et de l'EC130.
- **Cause (supposée)** : le bord de la boîte où l'appareil est dessiné à part. Elle est arrondie à 128 pixels (`src/ship.ts`, `up`, vers la ligne 4507) et le cadre du F-35 mesure 1 536 pixels de large, soit 12 × 128. Sa composition, ou l'affichage qui relit `shipRect` (`src/renderer.ts:10668`), assombrirait la première rangée.
- **Preuve** : vu et mesuré sur deux captures du jeu ; la cause n'est pas essayée. **Piste** : laisser un pixel de marge à la boîte, ou borner la lecture à l'intérieur ; un essai qui cherche une colonne plus sombre que ses deux voisines. Images des guides à refaire ensuite : `f35` (`heros`), `a320` (`croisiere`).

### ~~Un H145 posé sur l'eau : une tache claire à bord droit dans la mer, autour de lui~~ (relevé le 29 décembre 2026, guides) — réglé le 29 décembre (`1ce3884f4`) : ni la profondeur ni les reflets : le shader de la mer donnait à un rotor déchargé l'échappement et le sillage d'aile d'un chasseur ; réservés à une aile en vol, et un appareil qui n'appuie pas sur l'eau n'y laisse plus rien (`marksSea`)

- **Où** : H145 sur ses flotteurs, le 10 juillet 2026 à 15 h 30 UTC, vue extérieure à 17 m, face au Soleil : à 43,03° N, 6,27° E, puis 7 km plus au sud, à 42,97° N, 6,30° E.
- **Vu** : la mer passe du bleu profond à un beige clair entre l'appareil et la caméra ; les limites sont droites, l'une part de la queue. Attendu : un reflet du Soleil continu. Rien de tel sur l'EC130 posé dans les calanques, sous une autre lumière.
- **Preuve** : vu sur deux captures du jeu, à deux endroits : la tache suit donc l'appareil, ce n'est pas la profondeur de la mer. **Cause** : non cherchée ; supposée : le reflet du Soleil, coupé par la boîte des reflets ou de l'ombre de l'appareil.
- **Piste** : la même vue sans reflets à l'écran, puis sans l'ombre de l'appareil. Guide à relire : `h145` (`flotteurs`).

### ~~Le Lander posé flotte à 6 m du sol~~ (relevé le 29 décembre 2026, guides, kerr-mini) — réglé le 29 décembre (`2d14a2c7a`) : ses quatre blocs touchent le sol ; `tests/craft-on-ground.test.ts` le vérifie pour tous les appareils

- **Où** : tout atterrissage du Lander ; `src/gear.ts`, `GEARS.lander` : `height: 6`, quatre appuis à y = −6,15.
- **Vu** : sur la Lune, posé (« POSÉ », 0,0 m), le vaisseau reste en l'air, son ombre loin dessous ; très net à pied à côté de lui. Attendu : il repose sur ses quatre blocs d'angle.
- **Cause (lue dans le code)** : le bas du modèle (`assets/lander/lander.bin`) est à y = 0, le contact est donc 6 m plus bas, et aucune jambe n'est dessinée. Le même défaut a été corrigé chez le Ranger (commentaire de `GEARS.ranger`, 6 m ramenés à 1,8 m).
- **Preuve** : vu sur deux captures du jeu et lu dans le code. **Piste** (non essayée) : ramener `height` vers 0 avec les appuis sous les quatre blocs, ou dessiner des jambes. La hauteur du centre de masse et l'angle de basculement changent : revoler les atterrissages. Guide à relire : `lander`.

### ~~Points rouges et blancs sous le ventre du Lander~~ (relevé le 29 décembre 2026, guides, kerr-mini) — réglé le 29 décembre (`1ce3884f4`) : le reflet de l'astronaute dans la coque, pris dans l'image comme s'il était à l'infini ; quelqu'un à pied près de l'appareil coupe ce reflet

- **Où** : Lander posé sur la Lune, coque dans l'ombre, astronaute en combinaison orange debout devant.
- **Vu** : un paquet de pixels rouges, blancs et bleus sous la coque, et des points rouges le long de ses arêtes. Attendu : une ombre unie.
- **Preuve** : vu sur une capture du jeu (`a-pied`, guide Lander). **Cause** : non cherchée ; supposée : un reflet de l'image à l'écran qui prend les couleurs de la combinaison. **Piste** : la même vue sans l'astronaute, puis sans les reflets.

### ~~Ordinateur de vol et plan de mission : des noms et des phrases en anglais~~ (relevé le 29 décembre 2026, guides, kerr-mini) — réglé le 29 décembre (`9b5c5af6b`) : étapes, notes du planificateur et noms de sites traduits, jusque dans le worker ; « autour de la Terre », « du Soleil », jours en « j », UA

- **Où** : onglet MISSION (`src/controller/plan.ts:651` et suivantes, `solarBody(…).name`) ; fenêtre Plan de mission (`src/system/our-plan.ts:994` et `:1432`).
- **Vu** : « Depuis : Earth », « Lunes de Earth », « Vers Moon », « Saturn » ; « Moon in the orbit's plane in 11.4 d · 3.14 km/s burn… (aim rough — corrections will refine it) » ; étapes « depart », « mcc », « capture » sur la carte. Attendu : du français, comme les lignes du tableau (« Départ », « Capture · Lune »).
- **Preuve** : vu sur des captures du jeu et lu dans le code. **Piste** : le nom traduit des astres, déjà utilisé ailleurs ; une note faite de morceaux traduits. Guide à relire : `ranger`.

### ~~Le Lander en croisière de plus de douze jours : batterie à plat, il ne tourne plus son nez, et rien ne le dit~~ (relevé le 29 décembre 2026, session Unkernel) — réglé le 29 décembre (`ea4a8a01b`) : le plan compare le voyage à la batterie, à l'oxygène et aux épurateurs, prévient avant puis à l'exécution, et une alerte reste allumée tout le long (`tests/trip-lasting.test.ts`) ; modèle inchangé

- **Où** : `src/game/systems.ts`, `lander` : 1,6 kW produits, 2 kW consommés, 120 kWh ; ordinateur de vol, MISSION.
- **Vu** (vol sans affichage, du plan au JWST) : 30 jours d'attente en orbite basse, puis chaque poussée commence de côté (79° sur la première image) ; 157
  puis 96 m/s de corrections, arrivée à 1 142 km. Le Ranger et l'Endurance, sur la même route : 0 à 5 m/s, et le maintien à poste.
- **Attendu** : le plan prévient que la batterie ne tiendra pas ce voyage, ou le refuse ; une alerte en vol avant qu'elle soit vide.
- **Piste** : comparer la durée du plan (`mission.tEnd`) à l'autonomie du vaisseau au moment du plan, électricité et oxygène.

### ~~Vers le JWST ou un point L1 de la Lune : le départ part tout de suite, hors du plan, deux fois trop cher~~ (relevé le 29 décembre 2026, session Unkernel) — réglé le 29 décembre (`b69ed9afe`) : le plan attend que le point traverse le plan de l'orbite et pousse dans le sens de la marche, 3,06 à 3,20 km/s à tous les moteurs ; les points lointains (L3 à L5 du Soleil, L2 de Mars, L4 de Jupiter) cherchent leur fenêtre ; un plan qui n'arrive pas est refusé (`tests/lagrange-plan.test.ts`, `tests/endurance-jwst.test.ts`)

- **Où** : `src/system/lagrange-plan.ts`, `firstGuessLagrange` : le départ est cherché sur le premier tour de l'orbite seulement.
- **Vu** (planificateur seul, 400 km à 28,5°, à 2 g) : 7,33 km/s vers le JWST, dont 7,05 en travers ; 4,71 km/s vers L1 Terre–Lune, pour environ 3,2 attendus. Le même
  à 0,232 g : 7,71 et 5,69. Vers L2 Soleil–Terre en Halo : 3,23, juste.
- **Piste** : attendre, comme vers la Lune (`planFromParking`), que l'arrivée passe dans le plan de l'orbite ; ou dire le surcoût et la date qui l'évite.

### ~~Plan vers la Lune : un point bas annoncé à 154 403 km~~ (relevé le 29 décembre 2026, guides, kerr-mini) — réglé le 29 décembre (`2d14a2c7a`) : volé d'abord : le plan passait vraiment à 102 000 km. L'orbite de départ tourne pendant l'attente, le plan ne le comptait pas ; il vise maintenant 92 à 110 km sur 28 dates, ou refuse avec sa raison

- **Où** : Ranger en orbite terrestre basse, ordinateur de vol, MISSION, vers la Lune, orbite demandée à 100 km ; `src/system/our-plan.ts:1432`.
- **Vu** : le plan dit « Moon periapsis 154,403 km », « aim rough — corrections will refine it », et la correction prévue vaut 0,0 m/s. Attendu : un point bas proche des 100 km demandés, ou un refus.
- **Preuve** : vu sur une capture du jeu ; le plan n'a pas été volé, il est donc possible qu'une correction en route le rattrape. **Piste** : voler ce plan une fois ; sinon refuser un plan dont la visée n'a pas convergé, ou proposer la date suivante. Guide à relire : `ranger`.

### ~~Manettes : Échap pendant un calibrage laisse l'écran ouvert et les commandes coupées (relevé le 29 décembre 2026, guides)~~ — réglé le 29 décembre 2026 (`63f945245`) : `STAYS` dans `src/ui/keys.ts` ; le banc de mesure et la capture en direct avaient le même défaut ; invariant UI-ESC-3 et son témoin

- **Où** : écran MANETTES, assistant d'une radio ou écoute d'un bouton (`src/ui/pads-screen.ts:155`, `src/ui/keys.ts`, `closeFront`).
- **Vu** : Échap annule l'étape en cours, mais retire aussi l'écran de la pile d'Échap : un second Échap ne le ferme plus. Tant qu'il est ouvert, manettes et radios restent suspendues ; seul le bouton Retour en sort. Attendu : un Échap annule l'étape, le suivant ferme l'écran.
- **Preuve** : lu et relu dans le code ; une capture montre cet écran resté ouvert en vol, ce qui va dans ce sens. **Piste** : se réinscrire dans la pile quand l'écran reste ouvert, ou prendre l'annulation par `onEscapePriority`. Guide à relire : `drone`.

### ~~Drone, profils : le champ du nom est un grand rectangle gris (relevé le 29 décembre 2026, guides, kerr-mini)~~ — réglé le 29 décembre 2026 (`624f2e53f`, `fa621f9cf`) ; vu à l'image : une ligne

- **Où** : Réglages, drone, profils et Betaflight (`src/ui/settings/drone-profiles.ts:108`).
- **Vu** : le champ « Nom du profil » occupe un grand bloc gris de plusieurs lignes, sans le style des autres champs. Attendu : une ligne, comme la recherche des réglages.
- **Cause (lue dans le code)** : il porte la classe `pls-search` sans `tt-search` ; `src/ui/menus.css:141` lui donne alors 260 px dans le sens de la hauteur.
- **Preuve** : vu sur une capture du jeu et lu dans le code. **Piste** : les deux classes, comme `src/ui/settings/player.ts:316`. Guide à relire : `drone` (`diff`).

### ~~Navette, montée automatique : les boutons du poste allument CSS (relevé le 29 décembre 2026, guides, kerr-mini)~~ — réglé le 29 décembre 2026 (`e968d4029`) ; `tests/spaceassist.test.ts`

- **Où** : boutons PITCH et ROLL/YAW ; `src/main.ts:5762` (`auto` ne compte que `entry` et `land`), `src/shuttle/deckgame.ts:639`.
- **Vu** : pendant la montée guidée, ils disent CSS (le pilote tient) alors que l'écran de vol dit « DAP: Auto ». Attendu : AUTO tant que le guidage vole.
- **Preuve** : vu sur une capture du jeu et lu dans le code. **Piste** : compter aussi la montée, les abandons et les autopilotes d'orbite. Guide à relire : `navette`.

### ~~Rentrée : la carte de l'autopilote est titrée « ENTRY »~~ (relevé le 29 décembre 2026, guides, kerr-mini) — réglé le 29 décembre (`9b5c5af6b`) : « RENTRÉE » ; le point visé est à 760 m, la navette touche entre 380 et 600 m : la doc dit les deux ; les vannes des moteurs orbitaux sont bien à droite, sur O8

- **Où** : `src/controller/lowthrust.ts:2056` à `:2191` ; aucune traduction de « ENTRY » dans `src/i18n/`.
- **Vu** : « ENTRY » en tête d'une carte écrite en français. Attendu : « RENTRÉE ». **Preuve** : vu sur une capture du jeu et lu dans le code. **Piste** : l'ajouter aux traductions. Guide à relire : `navette`, `ranger`, `lander`.
- À vérifier au même endroit : la carte annonce un toucher 760 m après le seuil, `docs/VOL-VAISSEAUX.md` dit 380 à 600 m. La place des vannes des moteurs orbitaux est corrigée dans ce document (panneau O8, au plafond à droite).

### ~~Secours en montagne : l'aire de départ flotte au-dessus du sol~~ (relevé le 29 décembre 2026, guides, kerr-mini) — réglé le 29 décembre (`9b5c5af6b`) : le relief fin arrive 2,3 m plus bas que le premier lu ; l'aire n'était replacée que toutes les deux secondes, et jamais jeu figé. Elle suit maintenant le sol cinq fois par seconde jusqu'au décollage

- **Où** : exercice « L'alpiniste de la Mer de Glace », au départ, H145 posé sur l'aire ronde.
- **Vu** : le disque de l'aire est en l'air, son ombre décollée dessous, bien visible depuis la vue Poursuite. Attendu : une aire posée sur le terrain. **Preuve** : vu sur une capture du jeu (`secours-depart`). **Cause** : non cherchée. **Piste** : la hauteur du sol lue sous l'aire avant que le relief fin soit chargé, ou un disque plat sur une pente. Guide à relire : `h145`.

### ~~Barre du haut : « Saturne » à côté de la vue, en vol au-dessus de Chamonix~~ (relevé le 29 décembre 2026, guides) — réglé le 29 décembre (`9b5c5af6b`) : un astre n'est nommé que pour un vaisseau, la caméra libre, ou une vue verrouillée sur lui (`targetShown`) ; le repère « LUNE · 0.00 M » de même

- **Où** : barre du haut, bouton de la vue : « POURSUITE · Saturne » en H145, « POURSUITE · Lune » dans d'autres vols.
- **Vu** : le nom d'un astre sans rapport avec le vol. Attendu : la Terre, ou rien près du sol. **Preuve** : vu sur toutes les captures du H145 où la barre est visible. **Cause** : non cherchée ; supposée : la cible gardée d'une scène précédente. **Piste** : ne montrer la cible qu'en vol spatial. Guide à relire : `h145`.

### ~~Lander : un site « à portée » à 150 km, la rentrée n'en corrige que 30~~ (relevé le 29 décembre 2026, guides) — réglé le 29 décembre (`02bd67a4a`) : une seule portée pour tous (`src/entry.ts` `siteReach`), 45 km au moteur sans air

- **Où** : ordinateur de vol, ATTERRIR ; `src/controller/computer.ts:197` (150 km) contre `src/entry.ts:345` (`CAPSULE.reach`, 30 km).
- **Vu** : Tranquillité annoncée à portée à 147,8 km. Attendu : la même portée des deux côtés. **Preuve** : vu sur une capture du jeu et lu dans le code. **Piste** : lire `CAPSULE.reach` ; sur un monde sans air, une autre règle (la descente à moteur). Guide à relire : `lander`.

### ~~Contrôle Mission dit « Arrêt des roues » au Lander, qui n'en a pas (relevé le 29 décembre 2026, guides, kerr-mini)~~ — réglé le 29 décembre 2026 (`702befa52`) ; `tests/capcom.test.ts`

- **Où** : `src/game/capcom.ts:176`, après un posé sur la Lune. **Preuve** : vu sur une capture du jeu et lu dans le code. **Piste** : « Contact » ou « Moteurs coupés » pour un appareil sans roues. Guide à relire : `lander`.

### ~~Descente sur la Lune : « ALTITUDE −0,6 km » sur la carte, 1,3 km sur l'échelle~~ (relevé le 29 décembre 2026, guides, kerr-mini) — réglé le 29 décembre (`2d14a2c7a`) : près du sol, la carte dit la hauteur au-dessus du sol, « ALTITUDE · SOL »

- **Où** : HUD d'espace, carte RANGER en haut à droite et échelle d'altitude à droite.
- **Vu** : deux hauteurs différentes sans dire leur référence (rayon moyen de la Lune d'un côté, sol dessous de l'autre). Attendu : la hauteur au-dessus du sol, ou la référence écrite. **Preuve** : vu sur une capture du jeu. **Piste** : écrire « sol » près du sol. Guide à relire : `ranger`, `lander`.

### ~~Finale : les étiquettes « VISÉE » et « RESSOURCE 90 m » l'une sur l'autre~~ (relevé le 29 décembre 2026, guides, kerr-mini) — réglé le 29 décembre (`2d14a2c7a`) : les noms se mettent l'un sous l'autre

- **Où** : HUD d'approche du Ranger, sur l'axe, vers 1,5 km de haut. **Preuve** : vu sur une capture du jeu (`hud-approche`). **Piste** : décaler l'une quand les deux points se touchent à l'écran. Guide à relire : `ranger`.

### ~~Rentrée normale : l'incidence de 40° affichée en rouge~~ (relevé le 29 décembre 2026, guides, kerr-mini) — réglé le 29 décembre (`2d14a2c7a`) : au-delà de Mach 2,4 aucun décrochage n'est annoncé (`STALL_MACH`)

- **Où** : HUD de rentrée du Ranger. **Vu** : 40° est l'incidence voulue, mais le rouge annonce une alarme. **Preuve** : relevé sur une capture du jeu par le rédacteur (`hud-rentree`), non relu dans le code. **Piste** : le seuil selon la phase. Guide à relire : `ranger`.

### ~~Drone photo au lac Blanc : sur le dos avant d'être armé (relevé le 29 décembre 2026, guides, kerr-mini)~~ — réglé le 29 décembre 2026 (`4df399f33`) : posé sur la place douce la plus proche (jusqu'à 64 m) ; sur 52°, il finissait à 133° de roulis ; les deux relevés ci-dessous restent ouverts

- **Suite, le 29 décembre (`34376f4ed`)** : encore refusé (« ANGLE », 30° de pente) sur le mini : la place était choisie avant l'arrivée du relief fin. Elle est relue tant qu'il n'est pas armé ; `tests/dronesim-hands.test.ts`.

- **Où** : départ « lac Blanc », sol en pente.
- **Vu** : roulis de 158° avant tout ordre, armement refusé (THROTTLE, ANGLE). Attendu : posé à plat, prêt à partir. **Preuve** : lu dans le journal d'une capture et vu à l'image ; cause non prouvée, supposée : la pente au point de départ. **Piste** : chercher une place plate autour du point. Guide à relire : `drone`.
- Vu une fois aussi, au Champ-de-Mars : le 5 pouces enfoncé dans le sol en vue Poursuite, seule la batterie dépasse (`menu-modeles`).
- À Paris, un repère « LUNE · 0.00 M » reste affiché en vol (`flip`, `lecon-carre`), sans doute la même cause que « Saturne » dans la barre du haut.

### ~~A320 : les pages PRESS et HYD de l'ECAM ne s'ouvrent jamais (relevé le 29 décembre 2026, guides)~~ — réglé le 29 décembre 2026 (`702befa52`) ; garde `tests/a320-sd.test.ts`

- **Où** : boutons PRESS et HYD de l'ECAM. Ils demandent `cabPressPage` et `hydraulicPage` (`src/a320/ecam/sd.ts:15` et `:23`) ; le dessin connaît `pressPage` et `hydPage` (`src/a320/du/sd-pages.ts:1074`).
- **Vu** : la page CRUISE s'affiche à la place. Attendu : la pressurisation, l'hydraulique. **Preuve** : vu sur une capture du jeu et lu dans le code. **Piste** : les mêmes noms des deux côtés ; un essai qui presse chaque bouton et lit la page. Guide à relire : `a320`.

### ~~A320 : AP, A/THR et NAV restent éteints dans la barre du haut (relevé le 29 décembre 2026, guides, kerr-mini)~~ — réglé le 29 décembre 2026 (`702befa52`) ; `tests/a320-fms.test.ts`

- **Où** : `src/ui/flighthud.ts:2225` à `:2228`, qui lit les modes du F-35 (`i.jet.modes`).
- **Vu** : pilote automatique et auto-manette engagés, les voyants restent éteints. **Preuve** : vu sur une capture du jeu et lu dans le code. **Piste** : lire le FMGC quand l'appareil est l'A320. Guide à relire : `a320`.

### ~~A320, FMA au décollage : « MAN FLXFLX+55 » (relevé le 29 décembre 2026, guides, kerr-mini)~~ — réglé le 29 décembre 2026 (`702befa52`) ; à voir à l'image

- **Où** : `src/a320/du/pfd.ts:457` et `:461` : le mode est écrit deux fois en poussée réduite. Attendu : « MAN FLX +55 ». **Preuve** : vu sur une capture du jeu et lu dans le code. **Piste** : n'écrire que MAN dans la première case. Guide à relire : `a320`.

### ~~A320 : la route du ND reste en tirets avec NAV engagé (relevé le 29 décembre 2026, guides)~~ — réglé le 29 décembre 2026 (`702befa52`) ; à voir à l'image. Les pages DOOR et APU, ci-dessous, restent à trancher

- **Où** : `src/a320/du/nd-data.ts:210` lit `N.on.l`, que la touche NAV de l'A320 ne met pas. Attendu : un trait plein quand l'avion suit la route. **Preuve** : vu sur une capture du jeu et lu dans le code. **Piste** : lire le mode latéral du FMGC. Guide à relire : `a320`.
- Au même endroit, à trancher : la page DOOR au poste et la page APU au démarrage ne s'ouvrent pas seules (`src/a320/du/sd.ts`, `pageFor`), au contraire du vrai avion ; lu dans le code.

### ~~Endurance : la boîte RELATIVITÉ disparaît dès qu'un vaisseau est amarré (relevé le 29 décembre 2026, guides, kerr-mini)~~ — réglé le 29 décembre 2026 (`fix/fin-reseau`) : amarré, l'affichage suit ce que l'on fait ensemble (orbite, trou noir) ; le tri de l'amarrage ne vaut plus que pendant l'approche ; `tests/declutter.test.ts`, capture du guide refaite

- **Où** : HUD d'espace près de Gargantua ; `src/ui/hud/declutter.ts:58` et `:69` : « amarré » y vaut « en train de s'amarrer ».
- **Vu** : avec le Ranger au port, donc presque toujours, l'Endurance perd la boîte RELATIVITÉ, l'horizon, le cap et la trajectoire. Attendu : l'affichage normal une fois l'amarrage fini. **Preuve** : vu sur une capture du jeu et lu dans le code. **Piste** : ne garder ce tri que pendant l'approche du port. Guide à relire : `endurance`.

### ~~Endurance vers la Lune : le plan coûte 8,18 km/s au lieu de 3,11, ou des centaines de km/s, ou il est refusé~~ (relevé le 29 décembre 2026, guides, kerr-mini) — réglé le 29 décembre (`fix/plan-lune-endurance`) : 3,10 km/s, volé jusqu'à l'orbite lunaire (`tests/endurance-moon.test.ts`) ; balayage des moteurs dans `tests/our-plan.test.ts`

- **Où** : `planParkingAt` et `aimAndBuild` (`src/system/our-plan.ts`), depuis `2d14a2c7a`. Endurance à 800 km, moteur Équipage, ordinateur de vol, MISSION, Lune, orbite à 200 km.
- **Vu** : même scène et même date (1er octobre 2026), avant le lot 1 : départ à 3,11 km/s, tout en prograde, dans 27 h 48. Après : 8,18 km/s, dont 8,12 hors du plan de l'orbite, dans 20 h 52, soit une heure de poussée. Attendu : environ 3 km/s, ou un refus.
- **Preuve** : deux captures du mini ; puis le vrai planificateur lancé sur une orbite de 800 km à 51,6°. À 2 g, 20 essais sur 20 donnent 2 982 à 3 004 m/s. À 0,232 g, celui de l'Endurance, cinq essais : quatre refus (la visée passerait à 155 941, 213 830, 217 969 et 286 903 km) et un plan accepté à 897 732 m/s (nœud à 133,6°, jour 0). Aucun n'a été volé.
- **Supposé** : la poussée longue (une vingtaine de minutes sur une orbite de 101) met la visée en échec, et la recherche s'arrête sur une solution absurde. **Piste** : partir de la visée en impulsion puis l'allonger par paliers ; refuser un départ bien plus cher que le transfert de Hohmann. **Garde** : le même balayage à 0,232 g dans `tests/our-plan.test.ts`, coût borné. Guide à relire : `endurance` (note « Lisez toujours le prix du départ », images `carte-lune` et `plan-mission`).
- **Cause** : plus ancienne que ce commit (le code d'avant donnait 5,54 km/s ou manquait la Lune de 217 000 km à la même accélération, sur d'autres dates). La
  visée partait d'une poussée instantanée ; une poussée de vingt minutes laisse le vaisseau sur une tout autre orbite, et le calcul poursuivait une cible
  hors d'atteinte. Une seconde cause arrêtait la visée : la hauteur d'un passage qui touche le sol était lue là où la trajectoire s'arrête.
- **Correction** : `longBurn` cherche d'abord la poussée longue qui donne l'orbite de l'impulsion ; un départ qui coûte plus de 1,3 fois l'impulsion et 150 m/s
  est refusé avec sa raison, au plan comme en vol. Un moteur trop faible pour une seule poussée (la navette, 0,055 g) est refusé et le dit.

### ~~Des documents en retard sur le code~~ (relevé le 29 décembre 2026, guides) — réglé le 29 décembre (`1ce3884f4`) : les documents cités corrigés, avec la ligne « Manette » de l'aide et la leçon 7 (capture à 0,5 m/s) ; `CLAUDE.md` ne cite plus `apprendre-drones`

- `docs/VOL-HELICOPTERES.md` : ce que voient les autres en salle ; bouton de manette de la roue ; lieu choisi sur la carte.
- `docs/VOL-VAISSEAUX.md` : §3.2, ancienne manette (`src/input/spacepad.ts` fait foi, comme pour la ligne « Pad » de `keymap.ts`) ; onglet « LAUNCH » ; les sept ans de Miller.
- `docs/VOL-AVIONS.md` : ALT CST dit jamais produit ; `IDLE` pour `THR IDLE` ; seuil α floor des CONF 1 et 2 absent.
- `docs/VOL-DRONES.md` : 30 min de stationnaire au 7 pouces (38 mesurées) ; textes de l'OSD cités en anglais. `CLAUDE.md` cite `tests/e2e/apprendre-drones`, absent.
- `docs/F35.fr.md` : 13 missions et dix secteurs de roue (21 et 14). `docs/HOTAS.md` : Menu tenu ouvre la pause.
- `docs/COCKPIT.md`, `docs/VAISSEAUX.fr.md` : dix ou douze pages d'écran (13).
- `docs/MENUS.fr.md` : quatre façons de jouer (six). `docs/NETWORK.fr.md` : l'entrée s'appelle « Jouer ensemble ». `docs/comment-jouer.html` : observatoire sur Maj+Y (Maj+F7), ancien titre.
- `docs/spatial/fr/rendezvous-docking.md` et la leçon 7 : capture à 0,3 m/s (0,5, `src/controller/docking.ts:538`).
- **Preuve** : lus face au code. **Piste** : corriger chaque document dans le lot qui touche son sujet.

## Le pupitre Circuit Playground prend 0,25 ms par relevé, vingt fois par seconde (relevé le 29 décembre 2026, e2e `pupitre`, kerr-mini)

- **Lu en passant, machine non calme** : 0,253 ms en moyenne par relevé, soit environ 5 ms par seconde ; à 30 images/s, 0,17 ms par image (calculé). L'objectif
  était de moins de 0,1 ms par image. Rien sans carte branchée ni carte dessinée dans les Paramètres.
- **Cause** (répartition mesurée hors navigateur) : la télémétrie complète, lue cinq fois par seconde (dix en hélicoptère), fait presque tout. Le relevé
  a son propre minuteur, hors de l'image dessinée, mais sur le même fil : une lecture complète peut la retarder d'environ 1 ms (estimé).
- **Piste** : deux lectures complètes par seconde au calme, environ 0,1 ms par image de gagné au mieux sur le mini (estimé), contre une demi-seconde de
  retard sur les chiffres et les événements. Proposé de ne pas le faire.

## ~~À pied, la boussole et la mini-carte mènent au milieu de l'appareil, pas à son écoutille~~ (relevé le 29 décembre 2026, e2e `pupitre-modes`, kerr-mini) — réglé le 31 décembre 2026 (`fix/boussole-ecoutille`)

- **Vu** : sur la Lune, à côté du Ranger, « APPAREIL 18 m · 301° » quand l'écoutille est à 15,6 m, dans une autre direction. Guidé vers ce
  milieu par le voyant du pupitre, le marcheur est resté à 9,0 m de l'écoutille ; on ne monte à bord qu'à moins de 3 m.
- **Cause** (lue dans le code) : `src/ui/foothud.ts:178` vise la place de l'appareil. Le pupitre avait le même défaut ; il est corrigé dans son lot 5
  (`3f6f2c3bb`, `character.ts` `access`).
- **Réglé** : la boussole, la carte d'informations, la mini-carte, la carte, TARS et la console de l'équipage lisent tous `access()` : une distance, une
  direction. Les six appareils dont on descend (Ranger, Lander, Endurance, F-35, A320, navette) ; on ne descend pas des hélicoptères ni du drone.
- **Gardes** : `tests/foot-way.test.ts` (les six, à plat et sur une pente de 15 %, des deux côtés, la Lune et Mars ; l'ancien but y échoue) ; e2e `foot-way`.

## ~~Après un changement d'appareil, des messages de l'appareil quitté restent à l'écran~~ (relevé le 29 décembre 2026, e2e `pupitre-modes`, kerr-mini) — réglé le 31 décembre 2026 (`fix/messages-ancien-appareil`)

- **Vu, à deux passages au moins** : 1) le combat fini et le H145 pris au sol à Hyères, « DARKSTAR : 2 bandits, le plus proche 356, 22 km » est encore
  affiché. 2) Deux secondes après le début d'un combat en F-35, pris depuis le Ranger à l'ISS, la carte « TRAJECTOIRE DE COLLISION, impact dans 32 s »,
  marquée « Terminée », couvre le haut du viseur et conseille une « poussée prograde », sans objet pour un avion.
- **Cause supposée** : le sous-titre garde son temps de lecture quand le combat s'arrête ; l'alarme naît pendant le changement, avant que le F-35 vole sur ses
  ailes (`src/audio/director.ts`, `highImpact`). Les appareils étaient pris par les commandes de l'essai ; pas refait par les menus.
- **Cause, mesurée** (kerr-mini, image par image) : le combat fini et le H145 pris, « 2 bandits » reste 4,2 s, la carte de collision 1,3 s. L'alarme naît au début du
  combat, F-35 placé à 4 500 m : pendant 0,57 s son air n'est pas encore calculé, le jeu le lit en chute libre ; l'attente de 0,4 s était comptée à l'horloge du mur.
  Le vol y est retenu, ses shaders pas prêts (`session.waitHeld`) : un premier correctif, qui ne regardait que la pause, laissait l'alarme (e2e rouge, 30 déc., 23:53 UTC).
- **Réglé** : une phrase dit de quoi elle parle (`about` : le combat, l'appareil), et s'arrête avec lui (`src/audio/leftbehind.ts`) ; les alarmes de l'appareil quitté aussi. La
  salle, la mission, Houston, TARS et la tour restent, et un missile dans un combat qui continue. L'impact s'attend 0,4 s de vol (`ImpactHold`).
- **Gardes** : `tests/left-behind.test.ts`, `tests/gpws.test.ts` ; e2e `craft-messages`.

## La vue d'amarrage gardée dans un appareil qui n'en a pas : la caméra dans la coque (supposé en jeu ; relevé le 29 décembre 2026, e2e `pupitre-modes`, kerr-mini)

- **Vu** : du Ranger en vue « Amarrage » au F-35, puis au H145, la barre dit toujours « AMARRAGE » et l'image est prise de l'intérieur du nez.
- **Non prouvé pour un joueur** : l'essai changeait d'appareil par le réglage et par `__bh.heli.fly()`. Proche de l'entrée « Un préréglage choisi garde le
  vaisseau, son point de vue… » plus bas.
- **Piste** : au changement d'appareil, revenir au cockpit quand la vue n'existe pas dans le nouveau.

## ~~« lined up, runway 05 » en anglais dans le jeu en français~~ (relevé le 29 décembre 2026, e2e `pupitre-modes`, kerr-mini) — déjà réglé (`9b5c5af6b`), relu le 31 décembre 2026

- **Vu** : l'avis « Toulon-Hyères Airport (LFTH): lined up, runway 05 » entre deux avis français.
- **Cause** (lue dans le code) : la phrase est écrite sans traduction, `src/game/tools.ts:469`, sa suite aussi (« … m down it, clear of a parked craft »).
- **Piste** : passer par `tf` et une entrée française.

## Unkernel 0.3.0 : un programme de l'invité lit un fichier du jeu vieux d'une seconde au plus (relevé le 28 décembre 2026, ce Mac M1 Max)

- **Mesuré dans le vrai noyau** : `/obc/telemetry.json`, écrit quatre fois par seconde, est vu en 7 versions en 7 s par une lecture ordinaire, en 29 par
  une lecture directe.
- **Cause** : le cache des fichiers montés par Unkernel (`metatimeout=1000`). **Contourné chez nous** : nos bibliothèques (Rust, Python, Node) lisent sans
  cache (`O_DIRECT`). Reste un `cat`, ou le programme d'un joueur, qui montre un chiffre vieux d'une seconde.
- **Piste** : un délai réglable, à demander à Unkernel.

## Unkernel 0.3.0 : à 2 048 Mio, une page non isolée ne peut pas suspendre sa machine (relevé le 28 décembre 2026)

- **Observé** : l'instantané ne se transmet pas sans `SharedArrayBuffer`, et la machine repartait de zéro. **Contourné** : « 2048 » vaut 2 032 Mio dans ce
  cas (`src/obc/runtime.ts` `guestMemoryMiB`). La limite reste celle d'Unkernel.

## Unkernel : la taille du terminal lue à (0, 0) par un programme (supposé avec la 0.3.0 ; noté avec la 0.2.0 dans le kit du pilote)

- **Noté** dans `scripts/obc/pilot-kit/docs/TTY-AND-FB0.md` : `TIOCGWINSZ` rend (0, 0), et une interface Ratatui ordinaire ne dessine rien. Nos programmes
  donnent une taille de secours. **Pas revérifié avec la 0.3.0.**
- **Piste** : le relire dans le vrai noyau ; si c'est réglé, corriger le kit.

## Ordinateur de bord : ce qui n'a jamais été éprouvé en vrai (supposé ; relevé le 29 décembre 2026)

- **L'erreur d'un disque plein** (`src/obc/runtime.ts` `onDiskError`) : dite au joueur d'après le code, sans aucun test.
- **Le vrai modèle payant** pour `ai` et `tars "question"` : seulement un faux service. La réponse 5xx d'un fournisseur est comptée 0 $ ; supposé juste.
- **Un vrai Arduino sur le port série de Linux** (`obc-craft panel`) : seulement un faux. **Le son de l'invité** : jamais écouté.
- **Le coût par image**, ordinateur allumé : non mesuré.

## TARS : son budget de l'heure, deux écarts (relevé le 28 décembre 2026, lu dans le code)

- **Un réveil peut dépasser le plafond du prix d'une étape** : `src/main.ts` `tarsWakeTurn` regarde ce qui reste avant chaque étape, sans réserver son
  coût. Les programmes de bord, eux, réservent le maximum (`aa9cf5091`). Piste : la même réserve (`Purse`) pour ses réveils.
- **Une question d'un programme est refusée avec Claude Sonnet à 0,05 $/h**, le budget par défaut : la réserve compte un jeton par octet, donc bien plus que
  le coût réel. Voulu, pour ne jamais dépasser ; le refus dit quoi faire (lot 5 du pupitre). Piste : une estimation plus juste des jetons.

## Deux contrôles trop lents quand ce Mac est chargé : `mutate.test` et `obc-explore` (relevé le 29 décembre 2026, ce Mac M1 Max, charge 25 à 60)

- **Mesuré** : deux tests de `tests/mutate.test.ts` (« each new domain's mutants… », « every mutant of every domain… ») prennent de 12 à 42 s pour un délai
  de 5 s, donc échouent ; seuls, avec un délai long, ils passent. `obc-explore` : 175 s pour l'A320 et 207 s pour le H145 ; le fichier entier dépasse les 5 minutes
  permises dans la file de ce Mac.
- **Conséquence** : un rouge qui ne dit rien du code. **Piste** : un délai propre à ces deux tests ; `obc-explore` coupé par appareil.

## Crew : une liste ouverte s'allonge encore par le bas (relevé le 28 décembre 2026, session Crew, lu dans le code)

- **Supposé, non essayé** : une panne, un pilote ou un contact qui arrive pendant que sa liste est ouverte va à la fin. Les boîtes du panneau
  (pannes, flotte) sont ancrées par le bas : tant qu'elles ont la place de grandir, leurs lignes montent d'autant sous le doigt. Ce qui part ne
  bouge plus rien (`src/crew/press.ts` `SteadyList`). L'appui réel dans une liste qui bouge n'est pas essayé, seulement la règle.
- **Piste** : figer le haut de la boîte à son ouverture (`src/crew/main.ts` `placePop`), ou attendre la fermeture pour ajouter.

## ~~Crew : un pilote sans appareil laisse la console d'un F-35 (relevé le 29 décembre 2026, e2e `crew-all-craft`, kerr-mini, `882dc720c`)~~ — réglé le 29 décembre 2026 (`ce71353d1`) : la console du dernier appareil reste, « SANS APPAREIL » au badge, plus aucune mesure figée ; `tests/crew-profile.test.ts`

- **Vu** (`crew-all/10b-sans-appareil.png`) : la navette quittée pour la caméra libre, la console dit bien « Rien depuis 12 s : appareil quitté »,
  mais son badge est « F-35 · CDR-2 », avec les vues du F-35 et son panneau (AP, AAR, STOVL). L'écran de vol garde 7 703 m/s et le mode
  « SHUTTLE » de l'ancien appareil, alors que les tuiles sont à « — ».
- **Cause supposée** : sans appareil reçu, le profil retombe sur `jet` (`src/crew/main.ts`), et l'écran de vol garde les dernières mesures.

## ~~Crew, navette : « SOL » en pleine montée, et deux apoapsides différentes (relevé le 29 décembre 2026, e2e `crew-shuttle` et `crew-all-craft`, kerr-mini)~~ — réglé le 29 décembre 2026 (`1fd778675`, `ce71353d1`) ; `tests/crew-shuttle.test.ts`

- **Vu** (`crew-shuttle/8-montee.png`, T+0:32) : le badge dit « SOL » à 3 136 m et 214 m/s ; encore à 3 576 m sur le téléphone. La tuile
  Apoapside donne 5,2 km, la carte Montée 0 km. En orbite (`10-navette-checklist.png`), la tuile donne 345 km, la carte Orbite 340 km.
- **Cause** : « SOL » est la place du poste de l'équipage, pas celle de la navette ; le badge dit maintenant « POSTE AU SOL ». Les cartes mesuraient leurs
  hauteurs sur le rayon de l'équateur (4,9 km de trop peu à Kennedy), la tuile sur l'ellipsoïde ; toutes lisent l'ellipsoïde.

## ~~Crew : deux langues dans le même avis (relevé le 28 décembre 2026, e2e `crew-local`, `crew-heli`, `crew-all-craft`)~~ — réglé le 29 décembre 2026 (`835288921`) ; `tests/crew-school.test.ts`

- **Vu** : dans un jeu en anglais avec une console en français, le pilote lit « Zoé · CDR-2 (crew): lesson: Décoller et tenir sa place » et
  « asks to be aboard (CDR-2 · Copilote) ». Sur la console en français, l'ordinateur de vol écrit « FREON LOOP ».
- **Cause** (lue dans le code) : le titre de l'exercice et celui du poste partent dans la langue de la console ; le jeu ne les traduit pas.
  « FREON LOOP » vient du terminal de l'ordinateur de bord, copie de celui du pilote : il reste dans la langue du pilote, exprès.
- **Piste** : envoyer l'identifiant et laisser le jeu du pilote trouver le nom dans sa langue.

## ~~Crew, navette : des chiffres collés à leur nom, en °F et en psi sous « MÉTRIQUE » (relevé le 29 décembre 2026, e2e `crew-shuttle`, kerr-mini)~~ — réglé le 29 décembre 2026 (`835288921`, `4931521ba`) ; garde `tests/crew-shuttle.test.ts`

- **Vu** (`2-systemes.png`, `4-rentree.png`, 1180 × 820) : « huile70 °F », « temp202 °F », « carb.100 % » sans espace. Les températures sont en °F,
  les pressions en psi et le fréon en lb/h alors que la console est en métrique.
- **Décision de Sam (29 décembre)** : métrique, l'unité du vrai poste entre parenthèses (« 207 bar (3000 psi) », « 121 °C (250 °F) ») ; en impérial,
  l'ordre s'inverse (« 3000 psi (207 bar) »).

## Crew : la réponse à un ordre cache l'en-tête, et des noms de tuiles sont coupés au téléphone (relevé le 29 décembre 2026, e2e `crew-shuttle`, `crew-heli`, kerr-mini)

- **Vu** : au téléphone (390 × 844), « Exercice quitté ✓ » couvre le nom du pilote et l'état de la liaison le temps de l'avis ; sur la tablette,
  il couvre « ACTIONS ✓ » et le nombre de membres. Les tuiles « TEMPS DE VOL » et « HAUTEUR SOL » ont leur dernière lettre coupée.
- **Cause** : l'avis est posé sur l'en-tête exprès, pour ne pas couvrir les tuiles (`src/crew/style.css` `#notice`).

## ~~Houston salue un départ dans un hélicoptère posé (relevé le 29 décembre 2026, e2e `crew-all-craft`, kerr-mini, `882dc720c`)~~ — réglé le 29 décembre 2026 (`835288921`) ; `tests/capcom.test.ts`

- **Vu** (`crew-all/11-telephone-machine.png` et `12-telephone-pfd.png`) : le H145 posé sur la piste de Baïkonour, « MISSION CONTROL — Atlantis,
  Houston. You're on your way. Godspeed. » L'essai avait placé la navette en orbite, puis quitté l'appareil, puis pris le H145.
- **Deux défauts** : la phrase est fausse (aucun départ n'a été volé) et elle est dite dans un autre appareil.
- **Cause supposée** : le changement d'appareil est lu comme un passage de l'orbite à la fuite (`src/game/capcom.ts`), et la file `capcomDue` de
  `src/main.ts` n'est pas vidée quand un hélicoptère est pris.

## Les avis et la carte de la salle cachent le mode de l'hélicoptère ; la pastille de chargement cache l'avis du haut (relevé le 29 décembre 2026, e2e `crew-heli`, `crew-all-craft`)

- **Vu** : « HOVER HELD » est coupé par deux avis (`crew-heli/7-exercice.png`) et couvert par « asks to be aboard »
  (`crew-all/11-telephone-machine.png`). La pastille « Relief · 230 tiles » couvre le haut du premier avis et le cap de la boussole.
- **Cause** : les avis, la boussole, le mode et la pastille partagent le haut du centre de l'écran. La carte range déjà les alertes et l'écran
  du drone sous elle (`src/ui/netask.ts`, `--ask-low`), pas le mode de l'hélicoptère.

## ~~Une mission spatiale continuerait dans un autre appareil (relevé le 28 décembre 2026, session Crew, lu dans le code)~~ — réglé le 29 décembre 2026 (`75f2e08ed`, `4931521ba`), décision de Sam : arrêtée et dite, pas un échec ; `ACT-3` de `activities-explore`, `tests/spacemissions.test.ts`

- **Supposé, non essayé** : `activitiesLeft` (`src/controller/activity.ts`) ne termine que les activités aériennes au changement d'appareil.
  Une mission, un défi ou une leçon d'un vaisseau n'y est pas, et leurs contrôleurs ne lisent pas l'appareil piloté pour finir.
- **Vérifié** : aucune des 17 missions ne demande un second vaisseau ; une mission qui le demanderait le déclare (`also`) et continue. Près de
  Gargantua, le changement passait par un autre chemin (`holeSwitch`) qui n'arrêtait rien, pas même un défi : corrigé aussi. Un rôle coopératif
  quitté est rendu à la salle. Le message dit laquelle, dans quel appareil elle se vole, et de la relancer depuis Missions ; la progression de la
  campagne reste. `ACT-3` a ses deux témoins : une mission que le changement ne voit pas, et une qui demande l'autre appareil.

## ~~À pied, deux distances pour le même appareil~~ (relevé le 28 décembre 2026, e2e `crew-local`, kerr-mini, `5a28013a1`) — réglé le 31 décembre 2026 avec la boussole : la même mesure des deux côtés

- **Vu** (`crew-local/7-a-pied.png`) : le jeu dit « CRAFT 11 m », la console « Son appareil 6,4 m », au même instant.
- **Cause** : la console mesure jusqu'à l'accès (`accessDistance`, celle qui compte pour monter), le jeu sans doute jusqu'au centre.
- **Piste** : dire « accès » sur l'une des deux, ou la même mesure des deux côtés.

## Au format téléphone, la barre du haut du jeu couvre un tiers de l'écran (relevé le 28 décembre 2026, e2e `crew-posts`, ce Mac M1 Max)

- **Vu** (page déjà ouverte, mise à 390 × 844) : la barre se plie sur huit lignes, 250 px de haut, et couvre le ruban d'altitude ; la carte
  « à bord » tombe alors sur le panneau de la cible. Le jeu ouvert directement sur un téléphone n'a pas été essayé.

## Trois tests unitaires dépassent leur limite quand le Mac est chargé (relevé le 28 décembre 2026, `check:tests`, ce Mac M1 Max)

- **Vu** : `crew-space` (77 s pour 60), `orbit-hold` (224 s pour 120) et `fleet-coast` (276 s pour 120), la charge entre 21 et 36. `crew-space`
  n'avait pris que 8 s de calcul. Relancés au calme, les trois passent : un rouge de ce genre ne dit rien du code.
- **Piste** : dire la charge de la machine à côté d'un dépassement de temps.

## La copie du dépôt sur kerr-mini ne se met plus à jour (relevé le 28 décembre 2026, `scripts/remote.ts`)

- **Vu** à chaque envoi : « kerr-mini:~/Documents/DEV/black-hole-gpu not pulled: Please commit your changes or stash them before you merge ».
  Les essais ne sont pas touchés : chacun part avec sa propre copie. L'effet sur ce qui lit cette copie-là n'est pas cherché.
- **Piste** : regarder ce qui y est modifié avant d'y toucher.

## À l'arrivée à Nice, le worker des tuiles reste parfois occupé près d'une minute (relevé le 28 décembre 2026, sous le profileur, kerr-mini)

- **Vu** : 3 arrivées sur 13 le tiennent 53 à 57 s, au lieu de 7 à 11 ([mesures](progress/verif-calculs-2026-12-29/mesures.json)). Les autres workers et la page gardent leur vitesse. Vu seulement sous le profileur : sans lui, 9 arrivées
  sans blocage, monde complet en 37 à 41 s. L'ancien calcul de l'eau ne l'a pas montré, en 8 arrivées.
- **Écarté** : la charge de la machine ; les tuiles (969 rejouées une par une, 3 ms au pire) ; `fillRings` (0,03 à 0,35 s pendant ces trois blocages).
- **Cause supposée** : le temps passe dans `readSVarint` et `loadGeometry`, les bibliothèques qui lisent les tuiles. Chrome optimise `readSVarint`, l'abandonne et recommence, environ 6 000 fois par arrivée, avec l'ancien calcul de l'eau aussi.
- **Fait** : `1cc19c19e` lit ces nombres en entiers (4 à 6 abandons). Aucun blocage en 8 arrivées depuis, mais le hasard seul donnerait ce résultat environ une fois sur cinq : **pas prouvé réglé**.
- **Piste** : si le blocage revient, garder le profil brut et la trace `--js-flags=--trace-deopt` du même passage ; sinon, une vingtaine d'arrivées de plus sous le profileur.

## Edmunds : le bord de la forêt avance par à-coups d'environ 200 m en vol bas (relevé le 29 décembre 2026, kerr-mini)

- **Vu** : à 70 m du sol, un rang d'arbres apparaît d'un coup au bord, et les arbres proches changent de détail, chaque fois que la zone est replacée. Ancien : l'image qui plaçait les arbres elle-même le faisait aussi.
- **Cause** (lue dans le code) : les arbres proches sont placés jusqu'à 720 m du centre de la zone, qui n'est refaite qu'après 210 m. Le bord n'est alors plus qu'à 510 m de la caméra, alors que le fondu des arbres commence vers 560 m (`src/edmunds-forest.ts`, `edmunds-forest.wgsl`).
- **Piste** : placer les arbres 210 m plus loin que le fondu, ou refaire la zone plus souvent, maintenant que le placement est hors de l'image. Le nombre d'arbres est plafonné à 12 000 et la vue coûte déjà 81 ms de GPU : à mesurer.

## Edmunds : les arbres lointains d'un versant sont là ou non selon l'endroit d'où la zone lointaine a été placée (relevé le 29 décembre 2026, kerr-mini)

- **Vu** : même caméra, même heure, deux zones lointaines placées à des endroits différents : le versant du fond est couvert d'arbres dans une capture, nu dans l'autre.
- **Cause supposée** (lue dans le code) : la couche dense s'arrête à 3 600 m du centre de la zone, qui n'est refaite qu'après 3 200 m (`src/edmunds-placement.ts`, `src/edmunds-forest.ts`). Devant la caméra, il peut n'en rester que 400 m.
- **Piste** : refaire la zone lointaine plus tôt ; elle prend 52 à 64 ms dans le worker.

## Edmunds au-dessus de la forêt : 81 ms de GPU par image sur le Mac mini (mesuré le 28 décembre 2026, e2e `edmunds-cost`)

- **Mesuré** : vue « oasis », 81 à 83 ms au médian, avec l'ancien placement comme avec le nouveau. En vol, environ 150 rafraîchissements de plus de 50 ms en 25 s. La cible de cette machine est de 30 images/s, 33 ms.
- **Où** : `body lite (raster)`, le sol, est le premier poste (52 ms relevés par le profileur, dont les passes se recouvrent). Le placement des arbres n'y est pour rien.


## ~~A320 : les spoilers sol « armés » en vol se désarment aussitôt (relevé le 28 décembre 2026, session Crew)~~ — réglé le 28 décembre (`a8e35cc03`, `src/a320/spoilers.ts`), le bouton de Crew remis

- **Vu** : l'ordre « spoilers sol armés » de la console Crew ne tenait pas ; l'essai de l'A320 lit le bouton désarmé une demi-seconde après. Le
  bouton a été retiré de Crew : il mentait. Les autres commandes restent : le levier du cockpit (`src/a320/deckgame.ts:307`), la roue et le
  menu (`src/main.ts:6845` et `6993`), qui annoncent « Spoilers sol armés » sans effet durable.
- **Cause** (lue dans le code) : `src/controller/piloting.ts:1669-1676` se sert d'un seul état, `groundSpoilers`, pour « armés » et « sortis ».
  Il passe à vrai sur les roues, et à faux à chaque image au-dessus de 30 m du sol ou dès que les gaz dépassent 5 %. Un armement en vol
  est donc effacé à l'image suivante. L'approche assistée (`src/controller/a320assist.ts:200`, sous 2 000 ft) passe par le même état.
- **Conséquence** : les spoilers sortent bien au toucher, armés ou non. Le vol n'est pas faux ; l'affichage et le geste du pilote le sont, et un
  atterrissage sans les armer n'a pas la pénalité d'un vrai A320.
- **Piste** : deux états, « armés » (le levier, gardé en vol) et « sortis » (au toucher, gaz réduits) ; le second dépend du premier pour l'A320
  seulement. À proposer à Sam, car cela change l'atterrissage de qui oublie de les armer.

## `f35-challenges` : le pilote de l'essai rate les portes du slalom de Rogers (relevé le 28 décembre 2026, ce Mac M1 Max)

- **Vu** : 1 porte sur 8 passée, l'essai en demande 2. Porte 1 manquée de 14 m à gauche à 17,1 s, la 2 de 56 m à droite à 34,3 s. **Identique sur
  `main`** (`8c05cc6aa`) et sur la branche Crew : au dixième de seconde et au mètre près. L'atterrissage noté du même fichier passe.
- **Cause, non cherchée** : l'essai n'a pas changé depuis sa création (`5e624f9ad`) ; le vol du F-35, lui, a changé. Le défi se lance, se juge et
  se termine bien : seul le petit pilote écrit dans l'essai (maintiens de cap et d'altitude, 30° d'inclinaison) est en cause à première vue.
- **Piste** : comparer son rayon de virage et sa tenue de cap à celles d'octobre avant de retoucher le seuil.

## `flight-transitions-fuzz` : le premier cas appelle une fonction interne (relevé le 28 décembre 2026, kerr-mini)

- **Vu** : cas 1, « l'ILS engagé, puis le ravitaillement » : l'ILS est encore là quand l'essai l'attend coupé. Les trois autres cas passent.
- **Cause** (lue dans le code) : l'essai appelle `camera.aarBegin(…)`. Depuis V4, c'est `tankerStart`, le seul appelant dans le jeu, qui coupe
  les autres guidages (`src/controller/aar.ts:155`). Un joueur ne peut donc pas voir ce défaut ; l'essai est à écrire par `tankerStart`.

## ~~Lancer un défi du F-35 depuis Gargantua (relevé le 28 décembre 2026, session Crew)~~ — réglé le 28 décembre : refusé avec sa raison (`src/ui/airmission.ts` `takeF35`)

- **Constat d'origine** : `switchVessel` refuse le F-35 du côté de Gargantua ; le défi plaçait l'appareil piloté près de la Terre, puis le F-35
  était aligné sur une piste et le défi perdu. Un défi, un combat, une figure, une leçon, une mission ou un match refuse désormais avant de
  toucher au vol en cours, et dit pourquoi. Traverser d'abord reste au joueur.

## ~~L'écran de notre perte couvrait la vue de l'autre joueur suivi~~ (relevé le 29 décembre 2026, e2e `net-cockpit`, kerr-mini) — corrigé le jour même (`fix/carte-en-suivant`)

- **Vu** : « CRAFT LOST, The tail struck the ground » par-dessus le poste du F-35 suivi, le test vert.
- **Cause** : l'écran d'une perte survenue seul restait quand on entrait dans une salle puis suivait quelqu'un.
- **Correctif** : `src/game/ownloss.ts` l'écarte pendant le suivi et le rend au retour, sur notre appareil tel qu'il s'est perdu (RHELI-8).
- **Reste ouvert** : ce qui avait fait tomber l'hélicoptère ce jour-là n'est pas établi (vu une fois, non reproduit en deux passages) ;
  `net-cockpit` note désormais chaque perte avec son lieu.

## Le pilote automatique de l'A320 engagé en montée ou en descente garde la pente, pas l'altitude (relevé le 29 décembre 2026, sans navigateur)

- **Où** : la touche ou l'ordre « pilote automatique » en A320 (`src/controller/a320ap.ts` `a320ApKey`), sans altitude choisie au FCU.
- **Vu** : engagé en montée à 9 m/s, il monte jusqu'à l'altitude du FCU ; la vitesse passe de 200 à 138 m/s, car l'automanette suit l'ancienne consigne.
  Le F-35, lui, tient son altitude et sa vitesse du moment. C'est le vrai comportement d'un A320 (mode V/S) ; mais rien ne le dit au joueur.
- **L'appareil tenu pendant un suivi n'est pas concerné** : son altitude et sa vitesse sont données au FCU (`src/game/heldpilot.ts`).
- **À faire** : décider si la touche doit donner ces consignes, ou si la phrase doit les annoncer.

## ~~Suivre un autre joueur peut laisser une copie de son appareil dans notre partie~~ (relevé le 29 décembre 2026, e2e `net-cockpit`, ce Mac) — corrigé le jour même (`feat/appareil-tenu` : sa flotte est jetée au retour ; HELD-7, e2e `net-held`)

- **Vu** : la cabine d'un appareil suivi plus tôt à travers le poste du F-35 suivi au même endroit ([copie-appareil-suivi.jpg](progress/reseau-appareils/copie-appareil-suivi.jpg)) ;
  au retour, « Contact with the A320 ».
- **Cause lue dans le code** : suivre un A320 fait de notre appareil un A320 ; en changer ensuite laisse cet A320 en place, comme si c'était le nôtre
  (`src/controller/fleet.ts` `switchVessel`). Le nôtre de la même sorte, s'il était garé ailleurs, est pris à sa place.
- **Corrigé seulement** quand notre appareil s'était perdu avant (`src/game/ownloss.ts`) ; le cas général va avec l'appareil tenu.

## ~~En salle, un jeu figé plus de six secondes est déconnecté à tort~~ (relevé le 29 décembre 2026, `room-form-explore` sur une machine lente de GitHub) — corrigé le jour même

- **Cause** : le jeu juge le lien mort après six secondes sans réponse du serveur. Figé (longue compilation, onglet derrière), il faisait ce compte avant de
  lire les réponses déjà arrivées : la salle était quittée, puis reprise, pour rien.
- **Correctif** : `src/net/client.ts` `ping` recompte le silence à partir de la reprise. `tests/net-rooms.test.ts`, rouge sans le correctif.

## Au premier suivi d'un joueur au sol, un relief grossier recouvre son avion une à deux secondes (relevé le 29 décembre 2026, sonde `follow-ground`, kerr-mini)

- **Vu** une fois, tuiles pas encore chargées ([image](progress/reseau-appareils/suivi-relief-grossier.jpg)) : 0,7 s après la coupe, l'A320 posé à Marseille
  disparaît sous un sol vert et ondulé ; à 2,4 s tout est en place. Une fois l'endroit visité, le défaut ne se voit plus.
- **Cause lue dans le jeu** : le relief grossier (`renderer.departureReady()`) n'est là que 0,97 s après la coupe. Un lancement attend ce sol sous son voile
  (`ui/entry.ts`) ; un suivi coupe sans attendre.
- **Piste** : garder l'image d'avant jusqu'à ce sol, ou passer par ce voile. Avec un réseau lent, la durée n'est pas mesurée.

## ~~Suivre un joueur pendant une compilation rend notre appareil en vue cockpit~~ (relevé le 29 décembre 2026, sonde `follow-ground`, kerr-mini) — corrigé le jour même

- **Vu** : la vue de poursuite choisie, perdue pour toute la partie. L'attente force la vue cockpit ; suivre à ce moment rangeait cette vue forcée avec notre appareil.
- **Correctif** : `src/game/heldcraft.ts` range la vue choisie. `tests/heldcraft.test.ts`, rouge sans le correctif.

## ~~En suivant un joueur au sol depuis l'orbite, l'image reste noire les premières secondes~~ (relevé le 29 décembre 2026, e2e `net-held-craft`, kerr-mini, deux passages) — corrigé le jour même (`fix/fin-reseau`)

- **Vu** : de notre Ranger à 400 km, suivre un A320 posé à Marseille, en plein jour : le sol et le ciel noirs, un trait gris à l'horizon, les tuiles en
  chargement ; dix secondes plus tard, l'image est normale. Depuis un F-35 ou un H145 voisins, rien de tel.
- **Cause établie** : ni le chargement ni une compilation. La mer reflète une copie du ciel rangée multipliée par l'exposition de l'image où elle est prise ; elle la
  divisait par l'exposition de l'image courante. De la nuit de l'orbite au jour, l'exposition tombe de 30,9 à 15,3 : la mer brillait 2¹⁵ fois trop quelques
  images, le posemètre se fermait jusqu'à 6,2 et se rouvrait en plusieurs secondes. Toute coupe de la nuit au jour devant la mer y était exposée.
- **Correctif** : l'échelle reste avec la copie (`SeaFft.skyScale`, `trace.wgsl` `seaSkyRadiance`). Sonde `probes/follow-ground` ; `tests/sea-sky-layer.test.ts`.

## ~~Éjecté, l'alarme de relief et le combat libre continuent~~ (relevé le 29 décembre 2026, e2e `net-held-craft`, kerr-mini) — corrigé le jour même

- **Vu** : « TERRAIN AHEAD », « PULL UP », puis « COLLISION COURSE, impact in 0 s » par-dessus le pilote sous son parachute, et « Free fight, every craft a target » alors qu'il est à l'eau.
- **Cause** : l'épave tombe encore à la place de l'appareil, et les alarmes comme le combat libre d'une salle la prenaient pour un avion piloté.
- **Correctif** : `src/game/gpws.ts`, `src/ui/hud/alerts.ts`, `src/audio/director.ts` et `src/controller/telemetry.ts` (`left`), `src/ui/netmatch.ts`. La console de Crew lit la même donnée.

## ~~En suivant un appareil posé, « ⇧K, quitter le vaisseau »~~ (relevé le 29 décembre 2026, e2e `net-held-craft`, kerr-mini) — corrigé le jour même

- **Vu** : le bandeau de notre propre porte, sur l'A320 d'un autre ; la touche, elle, nous rend notre appareil.
- **Correctif** : pas de bandeau quand on suit quelqu'un en spectateur (`src/ui/characterhud.ts`). Le passager garde le sien.

## ~~En cessant de suivre un appareil posé, un faux compte rendu d'atterrissage~~ (relevé le 29 décembre 2026, e2e `net-cockpit`, kerr-mini) — corrigé, revu avec un A320 suivi posé (`room-held-told-explore`, e2e `net-held-craft`)

- **Vu** : « Touchdown on Earth », puis « FLIGHT REPORT, Landing, A 20,0 / 20, 1 s de vol », alors que nous n'avons rien posé
  ([carte-en-suivant.jpg](progress/reseau-appareils/carte-en-suivant.jpg), 3ᵉ image).
- **Cause supposée** : l'appareil suivi est volé une image par nous avant que le nôtre soit rendu, et touche le sol.
- **Depuis `feat/appareil-tenu`** : le contrôleur qui montrait l'autre est jeté au retour, la cause supposée n'existe plus. Pas encore revu avec un appareil suivi **posé**.

## En combat libre, un appareil tenu pendant qu'on suit quelqu'un ne prend aucun dégât (lu dans le code, le 29 décembre 2026)

- **Où** : une salle, hors match, deux F-35 armés (`src/ui/netmatch.ts` `freeStep`). Notre combat libre est attaché au contrôleur de la page, qui montre alors l'autre.
- **Effet** : un tir reçu est annoncé (« On tire sur votre appareil ») mais ne l'abîme pas. Suivre quelqu'un rend donc invulnérable en combat libre. Dans un
  match, on ne peut pas commencer à suivre : le cas n'existe pas.
- **À faire** : porter le combat libre sur l'appareil tenu, ou y appliquer les dégâts reçus.

## ~~Pendant qu'on suit un joueur, la salle entend mal parler de notre appareil~~ (lu dans le code, le 29 décembre 2026) — corrigé le jour même (`feat/appareil-tenu`)

- **Où** : `src/ui/netsession.ts`. Notre place était envoyée, mais d'autres messages lisaient encore le contrôleur de la page, qui montre l'autre.
- **Effet** : la salle nous croyait aux commandes de l'appareil suivi ; nos équipiers disparaissaient chez les autres au bout de trois secondes ; une mission
  partagée n'avançait plus, dans un sens comme dans l'autre ; un plan, une cible ou du carburant envoyés par un autre allaient à l'appareil suivi ; le bilan
  d'une mission finie pendant ce temps était perdu. Les trois premiers existaient avant que l'appareil soit tenu.
- **Correctif** : tout ce qui parle de notre appareil passe par lui (`ours`), la revue complète est au §5.9 du [plan](PLAN-RESEAU-APPAREILS.md) ; HELD-5 élargi, HELD-6.

## ~~Les écrans de l'équipage (Crew) ne reçoivent plus rien pendant que le pilote suit un autre joueur~~ (lu dans le code, le 29 décembre 2026) — corrigé le jour même : la console montre l'appareil tenu et le dit

- **Où** : `src/ui/netsession.ts` `crewWaits` : aucun envoi des instruments tant qu'on suit quelqu'un.
- **Effet attendu, pas encore vu** : les écrans gardent les derniers chiffres, sans le dire, alors que notre appareil vole. Les ordres, eux, sont refusés avec la raison.
- **À faire** : envoyer les instruments de l'appareil tenu, ou dire « le pilote suit un autre joueur » sur la console (périmètre de Crew).

## ~~Le bilan d'une mission ou de l'instructeur reste sur la vue de l'autre joueur suivi~~ (supposé : lu dans le code, le 29 décembre 2026) — corrigé le jour même (`src/game/ownloss.ts`, HELD-6), la roue après une éjection comprise

- Ces deux fenêtres (`mission-debrief`, `instructor-debrief`), ouvertes avant de suivre quelqu'un, ne se ferment que par le joueur. La roue qui propose de
  reprendre un équipier après une éjection peut aussi s'ouvrir pendant le suivi (`src/main.ts` `onEjectLanded`). Le compte rendu de vol, lui,
  s'efface ; la fin d'un match concerne toute la salle.

## Dans le poste d'un autre joueur, les interrupteurs et les aiguilles ne sont pas les siens (relevé le 28 décembre 2026, e2e `net-cockpit`, ce Mac)

- Les écrans disent « NON REÇU » ; les interrupteurs, les manettes et les aiguilles à l'ancienne (EC130 surtout) restent aux positions du nôtre ou
  d'origine, sans le dire. La salle ne transmet pas ces positions.
- **À faire** : les transmettre (plus de trafic), ou montrer clairement qu'elles ne sont pas reçues.

## Un secours en hélicoptère se vole seul : pas de secours à deux équipages (manque relevé le 28 décembre 2026)

- Les autres joueurs voient le secours, la victime et la fumée, mais un seul équipage le mène ; aucun rôle pour un second hélicoptère
  ([PLAN-RESEAU-APPAREILS](PLAN-RESEAU-APPAREILS.md), « Coop et missions ensemble »).

## ~~Une sonde `zz-*` envoyée au mini n'y arrive jamais, et on ne l'apprend qu'à son tour~~ (relevé le 29 décembre 2026, job `20261229-011605-zz-carte`) — réglé le 31 décembre 2026

- **Vu** : l'essai a attendu 16 minutes, puis s'est arrêté aussitôt : « no e2e file matches "tests/e2e/zz-carte.e2e.test.ts" ».
- **Cause** : les sondes `tests/e2e/zz-*` sont dans `.gitignore`, et `scripts/remote.ts` n'envoie que ce que `git ls-files --exclude-standard` donne.
- **Réglé** : `scripts/remote.ts run`, donc `bun run e2e --remote`, refuse aussitôt un script ignoré par git, en le nommant (`tests/remote-send.test.ts`). Une
  sonde se joue ici ([E2E.md](E2E.md)).

## ~~Notre appareil laissé en vol pour suivre un autre joueur : personne ne le pilote~~ (relevé le 29 décembre 2026, ce Mac) — corrigé le jour même (`feat/appareil-tenu`)

- **Réglé le 29 décembre (`fix/appareil-laisse`)** : il ne s'éloigne plus de la Terre. Un appareil laissé en l'air reste à sa place au-dessus du
  sol, tel qu'il était, et repart à sa vitesse quand on le reprend (`src/fleet.ts` `heldOver`, `tests/fleet-held.test.ts`). Vrai aussi sur la
  Lune, où il partait à 300 km en dix minutes. Une orbite continue comme avant.
- **Décidé par Sam le 29 décembre 2026** : pendant qu'on suit un autre joueur, notre appareil est tenu par son pilote automatique ; il continue de
  voler, les autres le voient, et on le reprend là où il est arrivé (`feat/appareil-tenu`). Ce qui suit est le relevé d'origine.

- **Vu dans le jeu** (page à deux joueurs, essai non gardé) : notre F-35 vole à 1 500 m, à 200 m/s, cap à l'est, au large des calanques. On suit
  l'A320 d'un autre une trentaine de secondes, on arrête, on reprend le F-35 : il est à 45,98° N, 17,91° E, à un millier de kilomètres de là.
- **Mesuré sans navigateur** : un F-35 laissé en l'air à 1 500 m est 34 km sous la mer 5 s plus tard, 68 km après 10 s.
- **Cause lue dans le code** : suivre un appareil d'une autre sorte change d'appareil, et le nôtre part en roue libre (`fleet.setFree`). Si bas dans
  l'air, sa trajectoire n'est pas jugée plausible : `Fleet.coast` (`src/fleet.ts`) rend la place où il a été laissé, fixe par rapport au
  Soleil, et la Terre s'en éloigne à quelque 25 km/s. Tout changement d'appareil en vol passe par là, pas seulement le suivi.
- **De même sorte que le nôtre** (non mesuré, lu) : rien n'est gardé de notre place ; en arrêtant de suivre, on vole à la sienne. D'une autre sorte,
  on reste aussi dans un appareil de sa sorte, à sa place, sans pilote automatique.


## ~~En suivant l'appareil d'un autre au ras de la mer, des plaques noires et blanches sur l'eau~~ (relevé le 28 décembre 2026, e2e `net-follow`, ce Mac) — cause trouvée et corrigée le jour même (`fix/mer-suivi`)

- **Cause** : l'appareil suivi était placé pour le début de l'image, puis l'horloge avançait et l'image était dessinée pour sa fin. La Terre
  avait alors avancé sur son orbite : l'œil était dessiné à 417 m de sa place à 60 images/s, à 1,25 km à 20 (mesuré par
  `tests/puppet-clock.test.ts`), donc parfois sous la mer. Lu dans la page pour ce même drone : de 45 à 214 m sous l'eau.
- **Correctif** : `puppetStep` (`src/controls.ts`) place l'appareil pour l'instant dessiné et y met l'horloge, comme un vol. L'œil lu est alors à
  3,4–3,5 m au-dessus de l'eau. Avant, après : [mer-suivi.jpg](progress/reseau-appareils/mer-suivi.jpg). La même règle place l'épave d'une éjection
  et la caméra de celui qui nous abat. Ce qui suit est le relevé d'origine.

- **Vu** : large des calanques (43,12° N, 5,40° E), 21 juin 2026, 9 h UTC, vent nul, raster. Vue autour d'un drone à 3,3 m au-dessus de la mer,
  l'œil 0,5 m plus haut, à 1,6 m de lui (lacet 150°, tangage 18°) : l'eau proche est grise, avec des plaques noires à bord granuleux et, plus
  loin, des plaques blanches ; image : [mer-noire-a-3m.jpg](progress/reseau-appareils/mer-noire-a-3m.jpg), dernière case. Aussi depuis les
  sièges d'un A320 et d'un F-35 suivis, posés au même point (e2e `net-cockpit`, premier passage).
- **Pas avec le nôtre** : notre drone, tenu au même point et à la même hauteur (3,32 m), n'en montre pas, ni sans salle dans quatre
  directions, ni dans une salle à nous (les quatre premières cases). Seule la vue d'un appareil suivi les montre.
- **Quand** : sur les deux derniers passages de `net-follow` sur trois ; le premier montrait la même eau grise, sans plaques.
- **Au même endroit**, en regardant vers l'horizon depuis un drone posé sur l'eau, la mer proche est grise aussi, sans plaques ; à 300 m, elle
  est normale.
- **Cause, supposée alors** : ce que la vue d'un appareil suivi (`puppetStep`) change pour la mer ou l'air proches ; le ciel y
  est aussi plus gris qu'avec le nôtre.

## Un drone appuyé contre le montant d'une porte y reste, manette à zéro (relevé le 28 décembre 2026, e2e `drone-room`, ce Mac)

- **Vu** : course de drones au Bourget, porte de départ. Le 5″ (`fpv5-freestyle`, mode angle, vent nul, dégâts coupés) touche le montant
  droit et y reste plus d'une minute, à 2,0 m du sol, vitesse nulle, la gâchette à 0 et le manche droit poussé (avant 0,36, droite 0,15).
  Sa place : 0,07 à 0,1 m avant le plan de la porte, 1,13 m à droite de son centre, cap 211° pour une porte à 248° ; sept chocs sur le bois.
- **Mesuré sans navigateur** (`tests/helpers/flight.ts`, même drone, même porte) : au sol, gaz à zéro et manche tenu, les moteurs donnent
  0,87 du poids avec l'airmode de Betaflight, 0,20 sans lui, moins de 0,10 manches lâchés. Simplement posé contre le montant, gaz coupés, il
  tombe tout de suite, airmode ou non : le frottement seul ne le tient pas.
- **Cause probable, non prouvée** : l'airmode garde toute l'autorité au correcteur d'attitude ; le montant empêche le drone de s'incliner, le
  correcteur pousse, et le montant n'a plus que le reste du poids à retenir. Un vrai drone coincé, airmode allumé, garde aussi ses moteurs
  en marche : une partie de ce comportement peut être fidèle. La posture exacte n'a pas été reproduite sans navigateur.
- **À faire** : la reproduire depuis cette pose, puis lire la poussée et le frottement de chaque sphère de contact
  (`src/drone/flight.ts` `collide`) avant de toucher à la physique.
- **Revu le 28 décembre 2026 à 21:22 UTC** (`e1bff9d7d`, même test, la machine chargée par d'autres contrôles) : au 2ᵉ tour, le drone de Ben
  reste à 2,5 m du sol à la porte n° 4 sur au moins quatre relevés de suite, un toutes les 20 s, puis retombe. Contact avec la porte supposé, pas
  lu dans l'état du vol.
- **Dans la course** : ⇧X relance, mais depuis le premier tour. Le pilote de test de `drone-room` ne s'appuie plus au montant de départ ; il
  peut encore toucher une autre porte.

## De jour, une ville vue du ciel scintille légèrement, image fixe (relevé le 28 décembre 2026, e2e `city-flicker`, kerr-mini M1)

**Mesuré** (Paris à 400 m, monde figé, 24 captures, hors des zones du viseur) : un pixel varie en moyenne de 0,99 à 1,05 % avant le chantier beauté (`5a78f6f4b`),
de 1,30 à 1,39 % après (`b799d8fda`). Pixels au-delà de 5 % : 0,8 à 1,2 %, puis 2,5 à 3,0 %.

**Cause de la hausse** (établie, une variante par changement retiré) : le relèvement de jour de +0,8 EV (B11), qui éclaircit un bruit déjà présent. Sans lui, 1,05 %.
Les fenêtres lointaines, les vitres et les arbres n'y sont pour rien. **L'origine du bruit lui-même n'est pas cherchée.**

**Piste** : trouver ce bruit et le réduire à sa source, en gardant la lumière. À défaut, baisser `DAY_RAISE_SDR` (`space-eye.ts`). Corriger aussi la sonde : son chiffre brut
compte un instrument du viseur apparu après la première capture. Reporté par décision de Sam, 28 décembre.

## Petites lunes en carré, vitesse fausse d'une caméra libre, orbite de Mars noire (relevé le 28 décembre 2026, sonde `sun-disc`, ce Mac M1)

- **Observé** : une lune ou une planète de quelques pixels, prise par les rayons espacés du ciel, peut paraître en carré clair d'environ 17 px quand la vue bouge (à 60 000 km, près de Neptune). Piste : lui donner
  son propre dessin, comme au Soleil (`skyDiscs`).
- **Mesuré** : une vue de test sans vaisseau, posée d'un monde à l'autre, garde une vitesse fausse (γ 70,7 à Neptune : image noire ; γ 1,003 de Mars à la Terre). Les 17 scènes du jeu, de la Lune à Pluton,
  enchaînées, restent à γ 1,000. Cause non cherchée.
- **Observé** : « Mars: from orbit », depuis le vaisseau, montre un ciel noir après 30 s, avec `66c4c6487` comme après le lot du Soleil. Cause non cherchée (peut-être le côté nuit).

## Vus d'orbite la nuit, les petits nuages sont un semis gris sans relief (relevé le 27 décembre 2026, e2e `shuttle-auto-flight`, M1 Max)

**Observé** : côté nuit, sans Lune ni ville dessous, la nappe de petits nuages se lit comme un grain gris uni sur fond noir, net au
bord et plat dedans ; plus visible quand la cabine sombre fait monter l'exposition, et dans la première image après une coupe.
Immobile avec la Terre : ce n'est pas un bruit de calcul (les cibles de nuages sont en `rgba32float`, l'image reste la même après 60
images tenues), et le lissage temporel l'adoucit sans l'effacer.

**Cause supposée** (non vérifiée) : éclairé par le seul ciel de nuit, un nuage épais rend partout la même lumière ; ses bords, creusés
à l'échelle du pixel, n'ont pas de demi-teinte.

**Piste** : d'orbite, une couverture filtrée à la taille du pixel (l'érosion fine fondue en opacité moyenne) avant le seuil de densité.

## Un scan de drone vu de près scintille sur son feuillage, image fixe (relevé le 12 décembre 2026, e2e `drone-scan`, ce Mac)

**Mesuré** (M1 Max, sans fenêtre ; un vrai scan d'ODM recalé sur le LiDAR HD, 81 596 triangles à son niveau dessiné, l'œil 1,7 m au
sol à 25 m de son pied, 60 images tenues ; `remote-results/drone-scan/6-bruit.png` : l'écart type de chaque pixel dans le temps) : la
bande du pied 3,90 à 4,17 (luminance sur 8 bits), le mur au-dessus 1,17 à 1,32, le sol du jeu à côté presque immobile. Le bruit est
sur un arbre du scan lui-même, tout proche de l'œil : son feuillage texturé, ses bords. Leviers coupés tour à tour sur le même run :
`ship.gisSceneShadow` 4,08 → 3,67 ; `ship.gisCast` 4,08 → 3,58 — les ombres n'en sont qu'une petite part.

**Cause supposée** (non vérifiée) : la composition des appareils dans le temporel (`CRAFT_ALPHA`, poids de la frame ≥ 0,5, la passe
de l'appareil sans gigue sur une scène qui en a) ou l'échantillonnage de la texture compressée de près.

**Piste** : refaire la mesure avec le temporel coupé, puis `ship.debugSkip` ; regarder si les objets SIG non traversés (le scan est
opaque) gagneraient à la gigue de la scène et à son historique entier. L'e2e `drone-scan` garde son seuil (4) et échoue sur ce scan :
il dit ce défaut, il ne le cache pas.
 suspendu temporairement pour débloquer la CI (6 décembre 2026)~~ *(réglé le 6 décembre 2026 — test réactivé avec les 5 modes incluant `mode-airport`)*

À la demande explicite de Sam, un bloc de `tests/pause-menu.test.ts` est ignoré (`test.skip`) : sa liste attendue
de quatre modes n'inclut pas `mode-airport`, déjà présent dans le menu. Échec local et CI de `4bf20b50f`.
**Ce contournement ne corrige pas le contrat et suspend aussi les contrôles d'unicité et de traduction du bloc.**
Les trois autres tests restent actifs ; aucune modification du jeu ou des workflows.
La session UI étant en pause, les agents doivent reprendre ce défaut et réactiver le test :
[cause, couverture perdue et procédure](TEST-PAUSE-MENU-SUSPENDU-2026-12-06.md).

## Au-delà de 4,19 Mpx, le raster du sol se met au repos et la Terre proche est tracée seule (relevé le 5 décembre 2026, e2e `studio-rv5`, ce Mac)

**Observé** (ce Mac, M1 Max ; le F-35 au-dessus du Golden Gate, cockpit, 260 m sol ; planche
`docs/progress/rendu-video/rv5-golden-gate-ratio2-before.jpg` : Rapide, Rapide « très loin », Rapide ratio 2, Équilibré ; après :
`rv5-golden-gate-4k.jpg`) : un film du Studio de 1920×1080 au ratio 2 (cible de 3840×2160, 8,3 Mpx) sort avec une mer verte et sans le
pont. Le même film au ratio 1, ou avec la seule portée « très loin », est juste.

**Cause** : `TERRAIN_RASTER_MAX_PIXELS` (4 194 304, `src/system/terrain-raster-frame.ts` : « au plus 32 Mio de cibles »). Au-delà, le
raster se met au repos (`idle("pixel-budget")`, `renderer.ts`) sans rien dire, et le traceur dessine seul la Terre proche : pas de
maillages du décor, l'eau du traceur. Aucune erreur GPU.

**Réglé pour le Studio** (RV5) : la toile d'un film reste sous ce budget (`tiers.ts` `fitRatio`) ; le ratio est abaissé (1,42 au plus en
1080p) et un film 4K est dessiné à une échelle sous 1, remontée par le suréchantillonnage temporel. Le dialogue le dit.

**Ouvert** :
- Le jeu lui-même sur un écran 4K, ou une fenêtre de plus de 4,19 Mpx à l'échelle 1 (vue tenue, résolution dynamique coupée), pourrait
  perdre son raster de la même façon. Non vérifié en jeu.
- Le repos du raster n'est dit nulle part à l'écran.
- ~~Un vrai ratio 2 pour les films demande un budget plus grand pendant le film, avec la vérification mémoire de RV6.~~ Fait le 5 déc.
  (RV6) : pendant un film, `renderer.rasterMaxPixels` vaut 16,8 Mpx ; un film 1080p au ratio 2 est dessiné entier (3840×2160, raster
  jamais au repos, page 2,2 → 4,6 Gio sur ce Mac) ; une `GPUOutOfMemoryError` aux deux premières images ramène le film au budget du
  jeu, en le disant. Le 4K reste au ratio 1,42. Le budget du jeu, lui, n'a pas changé : les deux points ci-dessus restent ouverts.

## La mer du Golden Gate reste blanche après un film du Studio et 20 images à +20 EV (relevé le 5 décembre 2026, e2e `studio-rv3-hold` et sondes, ce Mac)

**Reproduit** (ce Mac, M1 Max, 1600×900, le Golden Gate au couchant, nuageux, caméra libre gelée, raster au maximum ; sonde
`tmpprobe-rv3-hold`, non commitée) :
1. Un film du Studio de 8 images (`__bh.studio.start`).
2. 20 images en exposition automatique, avec la compensation `exposure` laissée à 19,65 (l'EV mesurée auparavant), soit environ
   +20 EV.
3. L'exposition refixée à 19,65.

La mer passe de 102,8 à 245,1 (luminance SDR moyenne 0–255) et le reste. La terre voisine blanchit par un halo, le ciel ne change pas.

**Ce qui l'évite** : le même geste sans film du Studio avant (la première pose de l'e2e) ; deux films d'affilée sans ce geste ; la date
reculée ; un film de l'horloge seule.

**La lumière brute de la cible `hdr` est trop forte**, sans valeur infinie (moyenne 1 765 pré-exposée, pré-exposition 49 798). Le
défaut naît donc à l'ombrage, pas dans l'historique.

**Rien de ceci ne la répare** :
- couper `seaProbeOn` ;
- forcer `envReset` ;
- couper `aerialPreExposed` ;
- dégeler ;
- tenir pour un saut un écart d'exposition de plus de 4 diaphragmes dans `encodeTemporal` (essayé, retiré).

**Cause non trouvée.** Portée probablement faible : un joueur n'impose pas +20 EV de compensation, mais l'état reste sans retour.

**Piste** : ce que le Studio laisse (son horloge, `frameMs`, `autoEVSet`, le compteur du posemètre) et ce que lit l'ombrage de l'eau ou
du sol à partir de l'EV adaptée (la nuit calibrée, l'œil ouvert).

**Contournement dans l'e2e** : `exposure: 0` avant de rallumer l'automatique.

## ~~Le rendu hors ligne vire au rouge face à l'écran : Gargantua plus rouge, moins bleu, même convergé sur le même noyau~~ (relevé le 5 décembre 2026, e2e `studio-rv3` et sonde, ce Mac) — réglé le même jour (`src/renderer.ts` `writeDisplay`, `OfflineOptions.look`)

**Réglé.** **Cause** : le profil d'image. La vue vivante d'un vol (`lookProfile` « auto » et `flightView`) passe par le profil
Caméra (`display.wgsl` `cameraLook` : saturation 0,62–0,85, noirs relevés, une pointe de bleu, vignette, grain). `writeDisplay` le
réservait à la cible vivante, et une image hors ligne sortait en Neutre, plus saturée : plus rouge, moins bleue. **Établi par trois
sondes** (non commitées, ce Mac) :
- la radiance linéaire des deux cibles (`hdr`, avant l'exposition et l'affichage) est la même : disque 0,1867 / 0,1004 / 0,0525
  à l'écran, 0,1867 / 0,1003 / 0,0525 hors ligne ;
- la table du champ lointain et la lumière renvoyée par le disque ne changent rien.

**Correctif** : une image hors ligne prend le profil de la vue vivante quand elle démarre. `OfflineOptions.look` (« camera » ou
« neutral ») l'impose. **Vérifié** (sonde, même instant) :
- disque : écran 101,3 / 47,8 / 24,4, hors ligne 101,3 / 47,8 / 24,4 ;
- avec `look: "neutral"`, on retrouve l'ancien 121,2 / 45,6 / 15,4.

Le reste de l'entrée ci-dessous est le relevé d'origine.

**Mesuré** (ce Mac, M1 Max, 1280×720, la scène « Interstellar: the Endurance before Gargantua » à un même instant, couleur moyenne
SDR 0–255 de trois zones ; sonde `tmpprobe-rv3-colour`, non commitée ; planche `docs/progress/rendu-video/rv3-colour-probe.jpg`,
l'écran convergé à gauche, le hors ligne à droite) :

| Zone | Écran, temps réel | Écran convergé (noyau qualité, 9 éch. sur 32) | Hors ligne, 16 éch. (`film.still`) |
|---|---|---|---|
| Disque extérieur (droite) | 99,8 / 47,5 / 24,5 | 101,3 / 47,8 / 24,4 | **121,2 / 45,6 / 15,4** |
| Haut de l'anneau de photons | 17,4 / 6,4 / 4,9 | 19,2 / 7,2 / 5,3 | **25,0 / 5,2 / 2,1** |
| Coin de ciel | 2,0 / 1,7 / 2,2 | 1,8 / 1,6 / 2,0 | **2,1 / 1,3 / 1,1** |

L'écran converge sur le noyau qualité sans changer de couleur ; seule l'image hors ligne (`startOffline` → `offlineFrame`, relue
par `exportRGBA`) vire au rouge, partout (le ciel aussi : moins de bleu). Ce n'est donc pas le noyau qualité ni le nombre
d'échantillons. **Cause non trouvée.** Écartés à la lecture : le décalage de Purkinje et l'exposition (tous deux tirés des mêmes réglages
dans `writeDisplay`). Un essai au noyau à pas fixe (`tolerance: 0`) a rendu des valeurs identiques au premier, donc il n'est pas
concluant (l'essai n'a peut-être pas été rendu à nouveau). **Ce que ça touche** : les images convergées des films promo (`film.still`,
PV5 : Gargantua, le trou de ver) et, depuis RV3, les images tracées du Studio quand « Scènes tracées » est réglé à 16 ou 64.
Le défaut du Studio reste donc « Vivantes ». **Piste** : comparer la radiance linéaire des deux cibles (`sceneColor` pour l'écran,
`exportEXR` pour le hors ligne) pour savoir si l'écart naît dans le tracé ou à l'affichage, puis passer en revue ce que
`offlineFrame` ne fait pas et que l'image vivante fait (les étoiles projetées, l'environnement, la chaîne temporelle).

## Coucher de soleil en SDR : pas de Soleil, pas de lueur autour, un ciel terne — l'écran HDR de ce Mac les montre (relevé le 5 décembre 2026, e2e `studio-free-camera` et sonde, ce Mac) — revu le même jour : le disque y est, la lueur non

**Observé** (Golden Gate, 10 juil. 2026 03:22 UTC, le Soleil à ~2,5° à l'ouest-nord-ouest, la caméra libre au sud du pont, ciel
« beau temps » puis sans nuages) : la vue vivante de ce Mac (sortie HDR étendue : `renderer.hdr` vrai, `matchMedia("(dynamic-range:
high)")`) montre un Soleil éblouissant au bord gauche et une grande lueur orange ; la même vue avec `settings.hdr = "off"` (SDR) et chaque
image d'un film du Studio (relu en SDR par `exportRGBA`) n'en montrent rien : un ciel gris-rose terne, le sol plus sombre. **Écarté
par la sonde** (`zz-probe-film-sun`, non commitée) : le drapeau film du renderer, le gel, le sous-échantillonnage 1, l'échelle de rendu 1,
les nuages (sans nuages, même absence en SDR) ; pendant le film, l'écran HDR montre encore le Soleil — c'est la sortie SDR qui le perd.
**Cause supposée, non vérifiée** : les deux sorties sont identiques jusqu'à la courbe (`display.wgsl`) ; l'HDR passe par `hdrMap`, le SDR
par AgX (« punchy »), qui comprime la lueur (quelques unités au-dessus du blanc) en orange terne ; et aucun disque solaire n'y paraît
blanc, comme si le disque n'était pas dessiné dans le ciel raster à cette hauteur (seule la lueur de Mie). **Portée** : tout écran SDR
(kerr-mini, la plupart des joueurs) et tout film du Studio ou de l'outil promo SDR. **Piste** : sonder la radiance du ciel au point du
Soleil (le disque est-il dans l'image linéaire ?), puis la courbe SDR des hautes lumières.
**Mesuré le même jour, même e2e** : le film est plus sombre que la vue vivante de ce Mac aux mêmes instants — luminance moyenne 39,5
contre 57,0 au terminateur de la Lune (−31 %), 113 contre 120 au Golden Gate sous « nuageux » (captures `remote-results/studio-free-camera/`,
bandeau du haut exclu). Non vérifié : que l'écart soit tout entier celui de la courbe (l'exposition automatique du film, refaite à
chaque image, n'est pas écartée).
**Revu le même jour, la caméra tournée vers le Soleil** (e2e `tests/e2e/sunset-sun-rays.e2e.test.ts`, ce Mac ; le Golden Gate vu à
3,2 km à l'est, le Soleil à 3,0° puis 0,55°, raster au maximum, sous-échantillonnage ×1, chaque pipeline compilé avant l'image ; planches
`docs/progress/rendu-video/sunset-sun-3deg.jpg`, `sunset-sun-05deg.jpg`) — **la cause supposée est en partie fausse** :
- **Le disque est dans l'image** : sans nuages, à 3,0°, la radiance linéaire (`renderer.sceneColor`, avant les optiques et la courbe)
  culmine à 11 744 exactement au pixel prévu du Soleil (5 × 5 autour : 2 961) ; et l'image SDR du film le montre : un disque blanc net
  au-dessus des collines de Marin. La sonde d'avant regardait le pont depuis le sud : le Soleil était **hors du cadre**, seule sa lueur
  HDR débordait dedans.
- **Ce que le SDR perd, c'est la lueur** : le même mélange de flou lumineux (`bloom` 0,1) pour l'écran et le film (`display.wgsl`) ; puis
  `hdrMap` (HDR) rend les valeurs telles quelles jusqu'à 0,6 et au-delà du blanc SDR, quand AgX « punchy » (SDR) ramène 0,5 à ~0,28 et
  tasse la lueur (~0,5–2) en un orange uniforme. Le disque y reste blanc ; à l'écran HDR il se noie dans une grande lueur blanche.
- À 0,55°, le Soleil est derrière les collines de Marin (rien au pixel prévu, son reflet sur l'eau au centre) ; sous « nuageux », derrière
  la bande de nuages à l'horizon (radiance 0,03–0,05 au pixel prévu).
**Reste à décider avec Sam** : une lueur du Soleil en SDR (une courbe des hautes lumières, ou un flou lumineux propre au SDR) ; aucun
code changé. Vu en passant : des étoiles dans le ciel du couchant, le Soleil à +3° (exposition 16, au plafond ?), et une route en
zigzag orange vif sur la colline de Marin, allumée dès le couchant ; le reflet du Soleil sur l'eau dessine deux colonnes jumelles
(planche `docs/progress/rendu-video/sunset-sun-3deg.jpg`, en bas) plutôt qu'une traînée de glitter — non cherchés.

## Rayons crépusculaires : l'ombre des nuages dans l'air est là, mais aucun rayon distinct (relevé le 5 décembre 2026, e2e `sunset-sun-rays`, ce Mac)

**Mesuré** (même e2e, raster au maximum, « nuageux », le temps gelé) : couper l'ombre des nuages dans l'air (`renderer.tune = {
TUNE_GSKIP: 8192 }`, trace.wgsl N3, variante compilée avant l'image) change l'image de 19,7 % (|ΔL| moyen sur une grille 160 × 90 de la
radiance linéaire) le Soleil à 3,0°, de 11,6 % à 0,55° — contre 0,4–0,9 % et 2,0–3,5 % entre deux images du même état (A/A). **Observé**
(planches, carte des écarts) : l'effet est une **ombre large** — la lueur de l'air autour du Soleil et la bande de l'horizon assombries
sous la couche de nuages —, pas des faisceaux clairs et sombres. Un premier passage (raster et traceur, avant l'attente des compilations)
donnait le même ordre (raster 33,8 % / 17,9 %, traceur 93 % / 30 %), non retenu : des images ont pu être prises pendant une compilation.
**Cause supposée, non vérifiée** : la marche de l'air sur un rayon de dizaines de km prend trop peu d'échantillons pour séparer des
faisceaux de quelques centaines de mètres (la carte d'ombre : ±40 km, ~210 m le texel, `cloud-shadow.ts`) ; ou ces nuages, en couche
continue vers le Soleil, n'en laissent pas. **Piste** : la même vue avec `TUNE_AIR_N` plus grand, puis un ciel aux nuages épars, le
Soleil derrière un trou.

## ~~Un film du Studio sur la Lune : chaque image tenue 30 s par une tuile de la Terre en échec~~ — réglé le 5 décembre 2026 (lot RV12, `earth-tiles.ts` `standIns`)

**Mesuré** (e2e `studio-free-camera`, ce Mac) : après un film au Golden Gate, le film de la Lune en était à l'image 4 sur 399 après 133 s,
chaque image attendant le plafond pour « 1 tiles failed, drawn from their parent's ». **Cause** : une tuile de la Terre en échec, gardée
remplaçante pour le retour de la caméra (`standInKeys`), était encore comptée par `earthTiles.standIns` une fois la Terre quittée — aucune
fenêtre n'en voulait plus et rien ne la redemandait. **Réglé** : ne comptent plus que les remplaçantes d'un niveau qu'une fenêtre veut ;
le même film : 374 images en 30 s, puis 390 en 28 s dans le cadrage de la scène (médiane 61 ms), aucune attente. Témoin :
`tests/earth-tiles-cm1.test.ts` passe (les remplaçantes d'une fenêtre voulue comptent toujours).

## Luxembourg : les cellules absentes du paquet sont refaites à chaque session, par chaque pool (relevé le 4 décembre 2026, e2e `studio-rv8` `RV8_PLACE=lux`, ce Mac)

**Mesuré, avec le paquet d'échantillon** (`assets/lux`, 38 cellules, le serveur local sans `LUX_DATA_DIR`) : la préparation du trajet
d'un film a fait 2 207 cellules de bâtiments en 154 s, puis le pool de la couche lointaine du jeu en a refait 1 421 sur 2 001 (185 lues
du cache) : ~170 s avant d'être résident. **Cause, lue dans le code** : une cellule luxembourgeoise qui n'est pas dans le paquet
(`fetchLuxCellResult` « absent ») est faite d'Overture, et ce remplaçant n'est jamais gardé dans `CELL_CACHE` (`luxStandInCell`,
`cell-worker.ts` `keepCell`) — ni ses forêts ni ses rues —, pour qu'un remplaçant ne cache pas la cellule de l'ACT une fois publiée.
**En production**, le paquet national est servi ; restent les cellules du pays qu'il ne contient pas (sans bâtiment de l'ACT) :
refaites d'Overture à chaque session et par chaque pool (couche lointaine, scène proche, préparation d'un film). **Non mesuré en
production.** Piste : garder le remplaçant et le valider à la lecture contre le manifeste (`luxKeptCurrent` : courant si le manifeste
est chargé et n'a pas la cellule), ou un cache de session partagé entre les pools.
**5 déc. 2026, une conséquence mesurée et bornée** : les rues posées sur ces remplaçants ne sont pas gardées non plus ; la scène
proche les lisait absentes à chaque scène, le pool les rendait, et elle se refaisait toutes les 20 s (e2e `studio-rv8`, Luxembourg-ville :
2 cellules, trois scènes complètes à la première image d'un film). Depuis RV8 (4ᵉ lot), une cellule ne demande qu'une révision
(`scenery.ts` `streetAsked`) ; reste cette révision unique, et les routes d'OpenMapTiles sur ces cellules.

## ~~Films promo HDR10 : sol flou, étoiles en traînées, le cockpit ou la poursuite du pilote incrustés dans la vue du réalisateur~~ (relevé par Sam le 4 décembre 2026 sur la bande-annonce HDR10 : « la terre est floue, les étoiles ont un gros filet », « à 27 s… en vue cockpit », « seconde 43… le F-35 apparaît en vue poursuite ») — réglé le même jour (`src/renderer.ts` `renderDisplayed`)

**Référence : `HDR-EXPORT-DOUBLE-POST`.** Les sept finals HDR10 (kerr-mini) comparés aux finals SDR (ce Mac) : le sol et les étoiles
traînés partout où le décor défile ; dans le fichier HDR de « voler partout », le cockpit du F-35 par-dessus la vue du réalisateur ;
dans la guerre, notre F-35 vu de dos à la place de la poursuite, même dans l'aperçu SDR. **Cause** : `exportHDR` (une fois par image
d'un film HDR10) passe par `renderDisplayed`, qui relançait `encodePost` sur l'image vivante déjà finie : l'historique temporel
reprojeté une seconde fois du mouvement de l'image, le flou de mouvement doublé, l'appareil redessiné dans la scène avec les réglages
du pilote (`settings`, pas ceux de la vue : sa monture, sans `shipPlace`), et cet historique sali gardé par les images suivantes —
d'où l'aperçu SDR touché aussi. **Correctif** : `encodePost` n'y repasse que pour une cible hors ligne. **Vérifié** : Terre (job
20261204-145217) et « voler partout » (20261204-145708) en HDR10 sur kerr-mini, plans accélérés ×8 : nets, étoiles en points, plus de
cockpit, le HDR identique à l'aperçu ; planche `docs/progress/promo/hdr-export-correctif.jpg`. Les finals HDR10 du 4 déc. sont à refaire.

## La caméra libre rouverte sur un appareil posé, la scène gelée : l'appareil basculé d'une soixantaine de degrés (relevé le 4 décembre 2026, e2e `ranger-shadow-camera`, jobs 20261204-055001 et 20261204-075543, kerr-mini)

**Référence : `SPECTATEUR-GEL-BASCULE`.** Le Ranger aligné à Kourou (`game.lineUp`, `freeze(true)`), vu par l'œil du réalisateur
(`film.eye`, donc le spectateur) : la première fois, droit sur son train ; après `spectate(false)`, deux montures (`chase`, `quarter`,
`viewReset`) et un nouvel `film.eye` au même endroit, il apparaît dressé sur l'arrière, d'une soixantaine de degrés. Sa pose lue
(`renderer.shipPlace.S`, les axes de la vue dans le repère de l'appareil) le confirme : la ligne « haut de la vue » passe de
[−0,077 ; 0,995 ; 0,070] à [0,413 ; 0,308 ; −0,857]. La vue `chase` entre les deux regarde déjà presque à la verticale : c'est
l'ensemble appareil + caméra principale qui a tourné, pas la caméra libre. **Cause supposée** : `stopSpectator` pose un transport de
vue (`carryCommit`, 0,8 s au moins, `reorient` de la caméra principale) qui avance avec le pas de la scène (`applyCarry(dt)`) ;
gelée, la scène ne le termine pas, et les changements de monture suivants se font au milieu de ce transport. Hors du gel, il dure
0,8 s : les films, dont le temps avance, ne l'ont pas montré. Piste : terminer le transport ou l'annuler au changement de monture
et à `viewReset`, ou l'avancer à l'horloge du mur quand la scène est gelée ; un e2e qui rejoue la suite (gel, spectateur, sortie,
monture, spectateur) et lit `shipPlace.S`.

## Au Bourget, la caméra au sol du toucher filmée derrière des arbres noirs (relevé le 4 décembre 2026 par Sam, e2e `promo-ranger` run 12, kerr-mini)

**Référence : `BOURGET-ARBRES-CAMERA`.** Le passage du réalisateur posé au sol à 110 m à gauche de l'axe de la 07, là où le Ranger
sera 12 s plus tard (`flyby` `lead: 12`, `side: -110`, `ground: true`, plancher 3 m) : le toucher et le roulage sont filmés avec des
arbres noirs devant l'objectif (Sam : « le e2e sur le mini finit l'atterrissage avec des arbres noirs devant la caméra »). La même
caméra à Edwards (lac salé, sans arbres) voyait le Ranger. **Cause supposée** : le réalisateur ne regarde pas ce qui se trouve entre
son œil et le sujet (arbres, bâtiments) ; à 3 m au-dessus du sol, la lisière du Bourget le masque. Piste : un rayon vers le sujet
avant de poser l'œil (`__bh.sys.groundAt` le long du trait, les arbres de la scène proche), ou l'œil monté au-dessus des houppiers.
Sam : « ça suffira pour le Ranger » — gardé tel quel.

## La rentrée depuis l'orbite n'annule pas son écart de côté : le Ranger passe au plané à 200–350 km de l'axe du Bourget et se pose loin de la piste (relevé le 4 décembre 2026, e2e `promo-ranger` runs 10–11, kerr-mini, et vol sans page)

**Référence : `RENTREE-ECART-LATERAL`.** Le Ranger en orbite de 400 km à 52,4°, placé un tour et 40° avant son passage au-dessus
du Bourget, dans l'axe de la piste 07 ; site posé (`entrySite`, la page ATTERRIR), ENTRY du hub engagé, l'accélération du hub coupée
(×1). La désorbitation est trouvée et volée comme prévue (104 m/s, la poussée 45 min 11 s plus tard, 3 s de retard ; « 58 W/cm²,
1,8 g, bouclier 1 806 K »), sans trim hors du plan (`trim: null`), l'orbite jugée à portée (600 km). Mais à la passation (Mach 2,5,
32 km) le Ranger est **113 km avant le seuil et 351 km sur le côté** (`entryLog.summary().handover` : `along` −113 638 m, `across`
351 637 m), au-dessus de l'Allier (45,66° N, 2,77° E) ; le plané finit sans énergie à 184 km au sud du Bourget, à 4 km d'altitude
et 110 m/s. Sur kerr-mini (run 11, job 20261204-023848-promo-ranger-11, joué par tranches synchrones de 120 s : le guidage en partie affamé, voir la leçon plus bas) il est tombé à 18 m/s à 831 m d'une piste lue « LFGH 12 », pas au Bourget.
Le décalage de l'orbite (sa longitude au placement) change l'écart latéral à la passation sans suite régulière : −16° → 106 km,
−8° → 203 km, −4° → 269 km, 0° → 351 km, +2° → −146 km (encore en l'air 9,7 km avant le seuil au bout de 2 h), **+4° → −78 km, posé
sur la 07 à 0,4 m de l'axe, 0,7 m/s** — rien de proportionnel aux ~75 km par degré que la géométrie déplace : **l'écart vient du
guidage, pas seulement du passage**. Le film garde +4° (contournement, mesuré sans page) en attendant le correctif. Mesuré sans page avec `tests/helpers/flight.ts`
(`flyShip` à 1/30 s, la réponse du guidage attendue à chaque image : la désorbitation identique à celle de kerr-mini, 104 m/s 45 min 11 s plus tard).
**Cause non établie** : le guidage d'inclinaison (`src/entry.ts` `EntryGuidance`, côté puis inversions au-delà de la bande morte)
règle la portée mais laisse la dérive latérale ; ou le plan de désorbitation (`planner` `deorbit`, sa portée de 600 km) compte une
manœuvrabilité latérale que le vol n'obtient pas. Piste : rejouer sans page avec le journal d'entrée (`entryLog`) — le côté choisi,
les inversions, l'écart latéral au fil de la chute —, puis la même rentrée vers Edwards et Kennedy depuis une orbite quelconque
(le banc `tests/entry-glide.test.ts` ne couvre que la passation et le plané).
**Leçon de test** (E2E-VOLS §7) : un e2e qui joue une rentrée dans une seule boucle `__bh.step` synchrone affame le guidage — ses
réponses viennent d'un worker, entre deux images — : sans elles (run 10, vol sans page sans attente), la rentrée rebondit à 88 km,
passe à 300 km du Bourget à Mach 13 et finit 1 400 km plus loin. Jouer une rentrée par petits pas, la réponse du guidage attendue.

## Le voyage du vaisseau vu de sa poursuite : le Ranger se balance dans l'image et en sort (relevé le 4 décembre 2026, e2e `promo-ranger` run 7, kerr-mini)

**Référence : `VOYAGE-VAISSEAU-CHASE`.** Le Ranger en orbite de 400 km, `settings.voyageWho = "ship"`, `shipMount = "chase"`,
`__bh.goTo("moon")` (`voyageWall` 9 s, β 0,063 au plus) : pendant les 9 s du voyage (job 20261204-001407-promo-ranger-7, images
1200–1425), le Ranger change de place, de taille et d'attitude d'une demi-seconde à l'autre, sort de l'image (images 1230, 1320),
puis n'en montre qu'un bout devant la Lune ([planche](progress/promo/pv5-ranger-7-voyage.jpg)) ; Sam, en le regardant : « le ranger
bouge frénétiquement n'importe comment ». La vue de poursuite est pourtant fixée au vaisseau (`mounts.ts` `chase`, 13,5 m derrière,
4,4 m au-dessus). **Cause supposée, non établie** : le voyage place lui-même la vue (`camera/voyager.ts` `voyagePlace` : la visée
tournée vers la Lune, lissée, fondue vers le cadrage d'arrivée), alors que le vaisseau dessiné garde sa propre attitude ; la vue et
le vaisseau ne tournent plus ensemble. Piste : pendant un voyage du vaisseau, orienter le vaisseau sur la vue du voyage (ou la vue
de poursuite sur le vaisseau), puis revoir ces images. En attendant, le film joue le voyage sans le filmer (coupe dans le temps).

## Des points blancs dans le ciel de jour, comme des étoiles (relevé le 3 décembre 2026, e2e `promo-world` run 1, kerr-mini)

**Référence : `CIEL-POINTS-JOUR`.** Revu le même soir dans `promo-airliner` KLAX ([premier plan, 2 s](progress/promo/pv5-klax-1.jpg) :
des traînées d'étoiles dans le ciel bleu d'une fin de journée, le Soleil encore levé). Un F-35 filmé de près au-dessus du Fuji (18 h 20 locale, le Soleil bas à l'ouest), de Rio et du
Geirangerfjord, 720p, chaque pixel, obturateur à 90° (job 20261203-224825-promo-world-1, vers 10,5 s, 14,5 s et 18,5 s) : des
dizaines de petits points blancs semés dans un ciel bleu clair, chacun étiré en trois copies par le flou de bougé de la caméra qui
tourne ([recadrage ×3, en bas](progress/promo/pv5-world-1-defauts.jpg)). Ils ressemblent à un champ d'étoiles, mais à cette
lumière, une étoile physique (quelques 10⁻⁵ lux sur un pixel de ~7·10⁻⁷ sr) reste bien sous la luminance du ciel. **Cause non
établie** : les étoiles du catalogue posées par `splatStar` (`trace.wgsl`) puis ajoutées par la passe `stars` (`post.wgsl`) sans
tenir compte du ciel de jour, ou autre chose (des points lointains, de la neige, des nuages minuscules). Piste : la même vue avec
le ciel du fond coupé (`TUNE_SKIP` 1), puis avec le splat d'étoiles coupé.

## La fumée d'une épave qui tombe : un grand triangle brun plat (relevé le 3 décembre 2026, e2e `promo-war` run 2, ce Mac)

**Référence : `FUMEE-EPAVE-PLATE`.** Le 2 contre 2 au large de Toulon au crépuscule, la caméra tournant autour d'un abattu
(`subject` `around` sur son épave, à ~50 m) : la fumée qui part de l'épave n'est pas un panache mais un **coin brun uniforme**, net,
qui s'élargit jusqu'au bord de l'image ([image 9,5 s](progress/promo/pv5-war-2-fumee.jpg), [planche](progress/promo/pv5-war-2.jpg),
4,4–11 s). **Cause non établie** : un ruban de fumée vu presque par sa tranche ou de trop près (ses quads étirés jusqu'à la caméra),
la fumée noire (sorte 10) sans bruit ni dégradé de densité. Piste : la même épave vue de 50, 200 et 1 000 m, puis la largeur et
l'opacité de la sorte 10 près de la caméra.

## KLAX : des arbres-sucettes géants et des houppiers en losange qui flottent sur l'herbe entre les pistes (relevé le 3 décembre 2026, e2e `promo-airliner` `PROMO_FIELD=KLAX` run 1, kerr-mini)

**Référence : `KLAX-ARBRES-HERBE`.** Une caméra posée à 2 m sur l'herbe, 430 m après le seuil de la 24R et 110 m à gauche de son axe
(entre la 24R et la 24L), le soir (job 20261203-230634-promo-airliner-klax-1, 31–50 s du film) : à quelques dizaines de mètres, des
arbres d'une quinzaine de mètres faits d'un tronc fin et d'un houppier rond de 8–10 m, et plus loin des houppiers en losange, seuls,
qui flottent au-dessus de l'herbe ([image 34 s](progress/promo/pv5-klax-1-arbres.jpg)). Il n'y a pas d'arbres sur cette herbe à
LAX. **Causes non établies** : (1) les arbres posés sur une herbe d'aérodrome (`forest-exclusions.ts` n'écarte pas le contour d'un
aérodrome, « ce n'est pas un revêtement ») depuis une couverture qui y voit des arbres ; (2) les houppiers sans tronc, comme les
copies en chevrons de Toulon-Hyères réglées le 3 décembre, mais hors de France. Piste : quelle source pose ces arbres à LAX (cellule,
couverture WorldCover, Overture), puis écarter l'herbe des aérodromes. Le film pose maintenant sa caméra à 70 m de l'axe.
**28 décembre 2026, les losanges : cause trouvée et corrigée** (branche `beaute-budget-constant`, B9). Les arbres lointains sont dessinés par un
octaèdre plus large que leur houppier. Dans la marge, l'ombrage ne trouvait pas l'arbre et peignait le sol : un losange d'herbe devant
ce qui se trouvait derrière. Le volume est maintenant coupé au houppier. Vu à Paris et à Lyon, **pas revérifié à KLAX**. La cause (1), des arbres
posés sur l'herbe d'un aérodrome, reste ouverte.

## Des refuges flottent au-dessus de la plaine, vus près du cratère du Fuji (relevé le 3 décembre 2026, e2e `promo-world` run 1, kerr-mini)

**Corrigé le 1er janvier 2027** avec tous les bâtiments lointains hors IGN (plus haut) : autour du Fuji, 13,6 → 0,0 % en l'air de plus de 5 m ; la vue exacte du film n'a pas été refaite.

**Référence : `FUJI-REFUGES-FLOTTANTS`.** Le jet à 3 950 m au-dessus de la mer, passant à 1,3 km du sommet du Fuji, la caméra
derrière lui (job 20261203-224825-promo-world-1, 8,5 s) : de petits bâtiments clairs, de la taille des refuges du sommet, flottent
dans l'air au-delà du bord du cratère, sur le fond de la plaine et de la mer, loin de tout sol
([recadrage, en haut](progress/promo/pv5-world-1-defauts.jpg)). **Cause supposée** : les bâtiments posés à la hauteur du relief fin
(le cône à 3 000–3 700 m) alors que le relief lointain dessiné, plus grossier, abaisse le cône sous eux ; ou une hauteur de base
prise ailleurs que sous eux. Piste : la même vue avec les bâtiments seuls, puis à un niveau de relief fixé.

## Au ras de Mars : une bande orange piquetée sur l'horizon, et les ombres d'un noir pur (relevé le 3 décembre 2026, e2e `promo-mars` run 1, kerr-mini)

**Référence : `MARS-RAS-DU-SOL`.** Valles Marineris en fin d'après-midi (le Soleil ~12° au-dessus de l'ouest-nord-ouest), la caméra
libre à 2 km au-dessus du fond de Coprates Chasma, 720p, chaque pixel (job 20261203-191306). **(1)** Au bout du canyon, regardé
vers l'est, une bande orange vif piquetée de points noirs, sans la brume qui voile tout le reste, est posée sur l'horizon : le sol
au-delà de la portée proche, dessiné autrement ([image 200](progress/promo/pv5-mars-bande-horizon.jpg)). **(2)** La paroi nord du
canyon, à l'ombre (le Soleil au nord-ouest, la saison de l'hiver austral : le point subsolaire à 20° N), est d'un noir pur : aucune
lumière du ciel poussiéreux ne l'éclaire ([image 160](progress/promo/pv5-mars-ombre-noire.jpg)) ; sur Mars, le ciel diffus éclaire
les ombres (une part notable de la lumière en fin de journée). **Causes non établies.** Le regard sur la paroi éclairée évite (2). **(1) n'est pas une affaire de direction** : vers l'ouest, dans la
brume face au Soleil (run 2, job 20261203-192429, images 180–300), la même bande revient au bout du canyon — un aplat orange aux
bords en escalier, piqueté de points noirs, posé *devant* la brume là où le fond lointain du canyon devrait se voir
([recadrage ×2](progress/promo/pv5-mars-bande-ouest.jpg)) : le sol au-delà de la portée du relief proche, dessiné sans brume. Piste :
ce qui remplit l'horizon au-delà de la portée du raster des astres (`bodyRaster`, `moonTiles`) — à mesurer avec un e2e au ras de Mars.

**(1) réglé le 5 décembre 2026 (PV5).** La bande était la sphère de secours du traceur (`earthNear`, branche de Mars : un rayon
que la marche du relief n'a pas arrêté rencontre la sphère h = 0, dessinée lisse). L'œil était au-dessus de cette sphère, dans un
canyon dont le fond (−5 km) est sous elle : ses rayons à peine plongeants la rencontraient dans l'air du canyon que la marche venait
de traverser, plus près que le sol réel. Résultat : un sol plat, éclairé de face, avec la brume d'une distance trop courte. La
preuve : avec `liteSkip` 8 (la sphère seule), tout le sol prend la couleur de la bande. Point resté ouvert : la hauteur réelle de
l'œil. Le film place la caméra à −3,2 km sur la figure, mais `__bh.sys.geodetic()` (la position « home », pas forcément la caméra
libre) rend 1 m, et le contrôle « au-dessus du sol » du film (« 5,08 km ») se fonde sur cette lecture. À vérifier avant de
fixer des hauteurs au ras des canyons. **Correctif**
(`trace.wgsl`, `MARCH_END`) : la sphère n'est acceptée qu'au-delà du dernier point que la marche a trouvé au-dessus du sol. Ce
n'est pas le pas suivant, que la marche n'a jamais lu : d'orbite, son premier pas (5 % de la distance, 450 km à 9 000 km) dépasse
déjà la portée de 120 km. Tout le disque est alors celui de la sphère (voulu depuis P8, 30 oct.). Un premier essai, qui comparait
au pas suivant, le refusait : un disque noir au début du film (job 20261205-162753-mars-face-t1). Avant et après, même
image du plan « entre les parois » (jobs 20261205-161147-mars-probe2 et 20261205-161508-mars-probe3, kerr-mini) ; film d'essai
entier sans bande, aux plans 3 et 4 (job 20261205-162007-mars-fix-t1, 1 008 images, 257 ms médianes). L'allongement de la portée
du raster des astres jusqu'aux sommets (essai `20261205-155703-mars-reach-t1`) ne l'enlevait pas ; il est retiré. (2), les ombres
noires, n'est pas traité ici.

## Sur Mars vu de 10–50 km : des lignes noires rectilignes sur le sol (relevé le 3 décembre 2026, e2e `promo-planets` « full », kerr-mini)

**Référence : `MARS-LIGNES-NOIRES`.** Descente de la caméra libre vers une plaine martienne l'après-midi (≈ 10 km sous-solaire −8°,
−55° du point sous-solaire), 720p, chaque pixel, aucun noyau en compilation ni donnée manquante à cette image (job
20261203-201414-promo-planets-full, +10 s du plan de Mars) : des traits noirs fins, rectilignes, parallèles, et de petits rectangles
creux dessinés sur le sol ([image 1:1](progress/promo/pv5-planets-lent.jpg), deuxième rangée, deuxième vignette). Plus bas, le sol
devient un aplat orange sans détail. **Cause non établie** : des fentes entre tuiles de relief de niveaux différents (le dessous
vu noir), ou les bords de la mosaïque d'images. Piste : la même vue avec les tuiles de Mars coupées (`moonTiles.enabled` faux), puis
par niveau. Les films descendent maintenant sur Valles Marineris (Sam, 3 déc. : « ok, pour Valles Marineris ») ; non cherché plus loin.
Même lot : la bande orange de `MARS-RAS-DU-SOL` revient au ras du canyon dans `promo-mars` « full »
([planche](progress/promo/pv5-mars-full.jpg), rangées 3 et 4).

## Un voyage parti des nuages de Jupiter ne bouge pas (relevé le 3 décembre 2026, e2e `promo-planets` run 4, kerr-mini)

**Référence : `VOYAGE-NUAGES-GEANTE`.** La caméra libre posée par `__bh.film.eye` à 14 km au-dessus du niveau de 1 bar de Jupiter
(14° S, l'après-midi, sans appareil piloté), puis `__bh.goTo("saturn")` : `__bh.voyage()` répond, mais β reste 0,000 et l'œil à 13 km
pendant les 8 s de film du plafond (job 20261203-190316). Parti de 1,5 km au-dessus de la Lune, le voyage vers Mars partait normalement
(β 0,93). **Cause non établie** : la borne « sol » du voyage (`K_WALL`, une vitesse de k × la hauteur par seconde), le plancher de la
caméra dans une géante (`rig.ts`) ou l'air de la géante — à vérifier dans le jeu (⇧G vers Saturne depuis les nuages de Jupiter). Le
film part maintenant de 200 000 km au-dessus de Jupiter (une coupe).

## Spectateur sorti d'un appareil piloté, après un voyage vers Mars : Mars vu deux fois (relevé le 3 décembre 2026, e2e `promo-planets` run 3, kerr-mini)

**Référence : `SPECTATEUR-VOYAGE-DOUBLE`.** L'Artemis piloté en orbite basse terrestre (caché, `debugSkipShip`), la caméra libre
(spectateur) partie en voyage relativiste vers Mars (`__bh.goTo`, `voyageWho` « observer »), puis posée par `__bh.film.eye` à 3 km
au-dessus du sol martien : le sol proche est juste, mais derrière lui se dresse le globe entier de Mars, tel que vu d'environ
4 000 km plus loin (job 20261203-185315, image 385 : [capture](progress/promo/pv5-planets-mars-double.jpg)). Sans appareil piloté
(`ship` éteint, la caméra principale voyage et se pose elle-même), rien de tel. **Cause supposée, non établie** : le spectateur
voyage sur sa propre horloge (`sp.time`, `viewTime`), et le globe tracé et le sol proche ne sont pas placés au même instant
(~170 s à 24 km/s font 4 000 km). Aussi : `__bh.sys.geodetic()` lit alors la position de l'appareil, pas celle de la vue. Les films
ne pilotent plus d'appareil (`film.eye` pose la caméra principale quand aucun n'est piloté). Piste : vérifier dans le jeu (Artemis
piloté, spectateur `G` vers Mars, descente au sol) et aligner l'instant du globe et du sol sur `viewTime`.

## Au ras d'un monde de Gargantua, vaisseau rapide : tout est flou sauf la coque (relevé par Sam le 3 décembre 2026, e2e `promo-gargantua`, kerr-mini)

**Référence : `GARGANTUA-TRAINEE`.** Préréglages « Miller: Gargantua over the sea » et « Mann: Gargantua over the ice » (l'Endurance vole
bas et vite, la caméra montée dessus) : la mer, la glace, le ciel et l'image de Gargantua sont baveux, la coque nette. Film image par
image, 720p, chaque pixel tracé (`realtimeSubsampling` 1), obturateur à 90°. **Cause établie** : le mélange temporel du rendu temps réel
(`temporalBlend` 0,5, `temporalReprojection`) ; coupé (`temporalBlend` 1, reprojection éteinte) et sans flou de mouvement, les
filaments du disque, la mer et le relief deviennent nets (job 20261203-182304) — mais le grain des lueurs apparaît. **Dans le jeu**,
le même traînage se voit en vol (la reprojection d'un ciel lentillé proche, pas à l'infini, et d'un sol qui défile). Piste : une
reprojection qui rejette l'histoire quand le mouvement de l'image dépasse un seuil, ou un poids de l'image nouvelle qui suit ce
mouvement (`imageGroundPx`, `imageTurnPx` existent déjà pour `motionBlock`). Les films contournent (`D.scene(…, { taa: false })`,
[VIDEOS-PROMO](VIDEOS-PROMO.md) §8.1).

## Un préréglage choisi garde le vaisseau, son point de vue et l'exposition du précédent (relevé le 3 décembre 2026, e2e `promo-gargantua`, kerr-mini)

**Référence : `PRESET-HERITAGE`.** `applyPreset` (`src/main.ts`) remet les réglages à défaut sauf `KEEP_ON_PRESET` (`settingKeys("pref",
"carried")`), dont `ship`, `shipMount`, `exposure`, `bgIntensity`, `temporalReprojection`, `motionBlur`. Après « Ranger: approaching
Gargantua » (`ship: true`), « Interstellar: along the disk », « Companion star close-up » et « Interstellar (no shifts) » montrent la
coque du Ranger au premier plan, que leurs vignettes n'ont pas ; l'étoile compagne sort brûlée. Un joueur qui passe d'une scène à
l'autre par le menu voit sans doute la même chose (**non vérifié dans le jeu**). Piste : ne porter que les vraies préférences du
joueur (l'exposition qu'il a réglée, ses choix de rendu), pas l'état de la scène (le vaisseau, sa monture). Les films contournent
(`carried()` de `promo-gargantua`).

## La Terre vue de 5 000 à 10 000 km : un disque aux côtés plats, presque carré (relevé le 3 décembre 2026, e2e `promo-earth` run 2, kerr-mini)

**Référence : `TERRE-FACETTES`.** Dans la descente du film « Terre » (PV5), la planète entière est ronde à 22 000 km (image 1). Plus
bas, vers 5 000 à 10 000 km (image 30 sur 288, raster, 720p, chaque pixel, échelle 1), son contour se fait **anguleux** : des côtés
presque droits reliés par des coins arrondis. Près du sol l'image est juste (New York, Golden Gate, Fuji).

![Image 30 du film « Terre » : le disque terrestre aux côtés plats](progress/promo/pv5-terre-facettes.jpg)

*kerr-mini, 3 déc. 2026, job 20261203-164722, arbre non commité au-dessus de 17f3b6a0. Caméra libre seule (`film.eye`), Artemis caché
en orbite basse.*

Cause **supposée, non vérifiée** : le maillage raster de la Terre de loin, peu de tuiles grossières, dont le bord dessine un polygone ;
ou l'horizon du raster. Piste : la même vue en `earthPipeline` tracé contre raster, le contour des tuiles affiché (`debug`).

## ~~Bâtiments émissifs : certains bâtiments, par moments, brillent en magenta, vert ou bleu~~ (relevé par Sam le 3 décembre 2026, au Luxembourg et ailleurs) — cause trouvée et corrigée le 28 décembre 2026

**Cause** (établie, `near-meshes.ts`) : les données des bâtiments proches sont rangées par blocs de 1 024 lignes. Tant que rien n'est parti, les blocs d'une cellule se suivent. Après
quelques kilomètres, ils sont éparpillés. L'ombrage lit pourtant un bâtiment d'une traite (`buildingFaceAt`). Celui qui était à cheval sur deux blocs prenait pour couleur les
coordonnées d'un autre bâtiment : (−307, 322, 0) au lieu d'un toit. D'où une teinte vive au hasard, un cœur blanc, et un défaut qui va et vient avec les chargements.

**Preuve** (kerr-mini M1, e2e `building-records`, une ville traversée par pas de 600 m) : bâtiments cassés prédits par le calcul, puis
[photographiés à l'endroit prévu](progress/batiments/batiments-emissifs-toulouse-2026-12-28.jpg). Pans cassés, dont ceux aux couleurs impossibles, sur le même trajet :

| Ville | Pans | Avant | Après |
|---|---|---|---|
| Toulouse | 37 315 | 10, dont 7 | 0 |
| Paris | 84 709 | 11, dont 6 | 0 |
| Luxembourg-Ville | 2 639 | 5, dont 2 | 0 |

**Correction** : `recordCuts` ne coupe plus jamais un pan de bâtiment entre deux blocs. Deux blocs de plus sur 392. Le [test unitaire](../tests/near-meshes.test.ts) garde
l'ancien découpage comme témoin. Le vol de Toulouse qui montrait la tache quatre fois sur quatre est
propre, à la même cadence (44,5 images/s). Non refait : le film `studio-rv8`.

Le relevé d'origine reste ci-dessous.


**Référence : `BAT-EMISSIF`.** Sam le voit en jeu, au Luxembourg comme ailleurs : des bâtiments isolés, pas toujours les mêmes,
apparaissent un moment comme des sources de lumière de couleur vive (magenta, vert ou bleu), puis redeviennent normaux. Le défaut
n'est donc pas propre aux données du Luxembourg. Il est **intermittent** et sa **cause est inconnue**.

![ELLX, plan « Apron » : une tache magenta lumineuse sur un bâtiment derrière le 747, pendant le chargement du relief](progress/batiments/batiments-emissifs-ellx-apron.jpg)

*Branche `luxembourg-aaa` à `8f7d7a58`, M1 Max headless, 1600×900, 3 déc. 2026 13:09 UTC : dernière image du test 1 de
`luxembourg-ellx`, en échec sur 481 pixels magenta. Cœur blanc et halo magenta (le flou lumineux étale une valeur très forte) sur un
bâtiment en arrière-plan, pendant que le relief se charge (« Relief · 178 tiles », décor `refreshing`).*

Ce qui est établi :
- **Captures de l'e2e** `luxembourg-ellx` (plan « Apron » de l'Airport View ELLX) : 113 px magenta sur la capture de `293b37dc`
  (2 déc.), 0 px sur celles de `0bd35b1e`, `38291ca9` et `7daf7f39`, puis 481 px à `8f7d7a58` (3 déc.). Les plans `establishing`, `tower`
  et `threshold` du même passage étaient à 0 px. Sur `luxembourg-aaa`, aucun shader n'a été modifié.
- **Les maillages proches du Luxembourg ne sont pas en cause, d'après leurs données** : les 38 cellules `.kbm` relues n'ont aucun sommet
  ni enregistrement NaN, aucune étiquette ni indice hors bornes (audit du fil `luxembourg-aaa`, 3 déc.). Elles ont 15 280 triangles
  d'aire nulle (sommet de fermeture répété des contours), qui ne produisent aucun pixel. Le signalement de Sam hors du Luxembourg va
  dans le même sens.
- **Détecteur** : `countMagentaPixels` (`tests/e2e/lib/png.ts`, branche `luxembourg-aaa` : R > 120, B > 100, G < 30). Il voit la tache
  sur l'ancienne capture (113 px ; découpe de 108 px commitée en `tests/fixtures/ellx-magenta-witness.png`) et 0 px sur une capture
  saine. Il ne voit pas encore le vert ni le bleu.
- **Vu aussi à Paris, dans un film du Studio** (4 déc. 2026, ce Mac, e2e `studio-rv8` de référence, film HD ×1, rapport 1,2 ; données
  de l'e2e sur disque) : une tache verte au cœur blanc sur un îlot du 8ᵉ arrondissement, attachée au sol, des images ~190 à ~250 sur
  264 (≈ 2,5 s), une image magenta au milieu (n° 226, celle qui a attendu 30 s la couche lointaine). Le film rejoue la scène telle qu'en
  jeu, et Sam voit ce défaut en jeu : il n'est sans doute pas propre au Studio (non vérifié en jeu à cet endroit).

  ![Film RV8, images 222–233 : la tache verte, magenta sur une image](progress/batiments/batiments-emissifs-paris-film-rv8.jpg)

**Reproduire** (intermittent) :
- Sur `luxembourg-aaa` (jusqu'à son merge) :
  `E2E=1 bun test --preload ./tests/e2e/lib/preload.ts tests/e2e/luxembourg-ellx.e2e.test.ts` ; le test 1 échoue quand la tache
  apparaît sur `ellx-av-apron.png`. Le plan est pris pendant que le relief et le décor se chargent encore.
- En jeu : Airport View ELLX (écran titre, mode Aéroport, carte ELLX), caméra « Apron », dans les secondes qui suivent l'arrivée,
  pendant le chargement des tuiles. Ailleurs (signalement de Sam) : n'importe quelle ville, par moments, sans lieu identifié.
- Pour une reproduction fiable : prendre le plan « Apron » plusieurs fois de suite pendant le chargement, ou demander le décor à
  nouveau (`__bh.touch()`) en boucle, et compter les pixels au détecteur à chaque image.

**Pistes, non vérifiées** :
1. Lire, sur l'image figée, la valeur du pixel avant le flou lumineux (`hdr`) : NaN, infini ou valeur finie trop forte.
2. Sur cette image figée, éteindre une à une les sources : `renderer.nearCellsOn`, `renderer.farBuildingsOn`, le décor
   (`settings.earthScenery`), le flou lumineux (`bloom`), les fenêtres éclairées. Celle qui fait disparaître la tache désigne le
   chemin.
3. Hypothèses à confirmer ou écarter : un code de matériau lu hors de sa table (la couche lointaine écrit ses matériaux en négatif dans
   la visibilité, `farMat`) ; la région des maillages proches au bout du tampon `scenery` lue pendant que la scène se refait
   (`EarthScenery.setRegion`, état `refreshing`) ; l'émission des fenêtres (`WINDOW_GLOW`, `bldE`, `trace.wgsl`) sur un matériau
   faux. Les trois couleurs vives évoquent une valeur de table ou de canal mal lue plutôt qu'un NaN seul.
4. Refaire la même vue sur `main` pour confirmer que le défaut ne vient pas de la branche, puis étendre le détecteur au vert et au bleu.

## ~~L'EOTS du F-35 : une image grise uniforme, même verrouillé sur une frégate à 4,5 km~~ (relevé le 2 décembre 2026, e2e `promo-cockpit` runs 1–2, ce Mac) — cause trouvée le 3 décembre : le réglage du test

**Réglé le 3 décembre 2026** (`tests/e2e/promo-cockpit.e2e.test.ts`, `tests/e2e/war-eots.e2e.test.ts`). Une sonde a relu l'image
thermique brute (`thermal.read()`) : la frégate y est chaude. Le test passait `eots.fov = "N"` sans toucher au zoom, resté à 30°. La
frégate ne couvrait que ~9 px sous le réticule, et la vidéo affichée paraissait grise. Le bouton du jeu règle les deux ; les tests
règlent désormais le zoom (`promo-cockpit` : ~440 m de champ sur la cible ; `war-eots` : 6°). **Non refilmé** : le clip cockpit reste à
refaire pour la bande-annonce.


Dans le clip cockpit (PLAN-VIDEOS-PROMO PV4-5 : combat `fregates`, l'EOTS asservi à la frégate verrouillée, champ étroit, blanc
chaud), la vidéo de l'EOTS reste **un gris clair uniforme** : ni la mer, ni l'horizon, ni la frégate (qui devrait être un point blanc
chaud). Le placement est ramené de 12 à 7 km au run 2, et l'image ne change pas. Pourtant la vidéo tourne : le compteur
`renderer.thermal.stats` augmente pendant le plan (51 → 653 images). La capture de référence de W13c (`w13c-t1-tv.jpg`, mode TV,
au-dessus des terres) est elle aussi grisâtre et sans relief.

![Le PCD au plan EOTS : la vidéo grise uniforme, le verrouillage FRIGATE 1 à 4,5 km](progress/videos-promo/pv4-eots-gris.jpg)

*Run du clip cockpit 2 (ce Mac, 1280×720, échelle 0,5), image à 8 s : l'EOTS, en blanc chaud, asservi à la frégate.*

- **Reproduire** : `E2E=1 bun test --preload ./tests/e2e/lib/preload.ts tests/e2e/promo-cockpit.e2e.test.ts` (le plan EOTS de 5 à 11 s).
- **Pistes, non vérifiées** : (1) le gain du composite (`system/thermal-view.ts` : « strong over the ground alone ») sature un champ
  de mer seule ; (2) la ligne de visée de l'EOTS en mode film (`eotsView.at` lu sur `performance.now()`, à 20 Hz sur l'horloge
  murale alors que le film avance image par image) ; (3) la frégate non dessinée parmi les objets chauds. Comparer `__bh.renderer.thermal.stats`
  (`target`, objets dessinés) hors film et pendant un film tranchera.
- Le clip garde son plan EOTS court ; il sera refilmé quand ce défaut sera réglé.

## ~~Appontage du F-35C : le brin pris, le jet se cabre, remonte de 4 m et bascule sur le pont~~ (relevé le 2 décembre 2026, e2e `promo-mission` run 2, kerr-mini) — réglé le 3 décembre 2026

**Réglé** (`src/game/trap.ts`, `src/controller/trap.ts`). Il y avait deux causes.
- Un brin pris, la consigne restait une pente nulle à pleine puissance : le jet cabrait comme au décollage. Désormais, dès qu'un brin
  est pris (en l'air ou sur les roues, quelle que soit la phase), le nez est tenu vers le pont jusqu'à l'arrêt, plein gaz sec.
- Un rebond après le toucher (roues décollées, brin pas encore pris) retombait dans le guidage d'approche. La crosse à un mètre du pont
  se lisait « trop bas tout près », d'où un *wave-off* en postcombustion au-dessus des brins. Le brin pris quand même, le jet se
  dressait à 81° et restait posé à 48° (run 9). Une fois touché, c'est désormais un brin ou un *bolter*, jamais un *wave-off*.

**Vérifié** :
- unitaire `trap.test.ts` « on the Charles de Gaulle » (finale de 900 m à 72 m/s, comme la mission) : nez à 10–17° au plus (17° quand le LSO
  rejette avant le toucher cette passe basse, selon l'ordre des suites), 0° à l'arrêt ; témoin positif : l'ancien `trap.ts` donne 81°, puis
  48° à l'arrêt ;
- kerr-mini, `promo-mission` run 10 (`20261203-023312-promo-mission`, réussi) : brin pris à 45,4 s, 17 m stables (le pont), 14 m/s (le
  navire), planche ci-dessous.

![Run 10 : toucher, brin, arrêt à plat](progress/videos-promo/pv4-appontage-regle-2026-12-03.jpg)


Le run 2 du film de mission (`20261202-234755-promo-mission`) finit par un appontage conduit par `trapLand("cdg")` après
`carrierFinal("cdg", 900, 72)`. Le brin est pris à 42,75 s, à 20 m au-dessus de la mer : le pont est à ~17 m, le jet était donc
encore en l'air. Ensuite, par seconde : 18 m à 75 m/s, **21 m à 46 m/s, 22 m à 19 m/s**, 18 m, 19 m. L'image à 44 s montre le jet
cabré d'environ 30°, roues en l'air au-dessus du pont. À 48 s le jeu déclare l'avion perdu : « F-35C: tipped over on Earth ». Le
run 1, même mission et même code, s'était posé normalement : 17 m stables après le brin, 14 m/s, soit la vitesse du navire.
Aucun dégât n'est en jeu (`f35Invulnerable`). Derrière le jet, une large nappe blanche (entrée suivante, ouverte). Le run 3 (`20261203-001701-promo-mission`) s'est posé normalement : brin
pris à 48,25 s, 17 m stables, 14 m/s. Le défaut est donc intermittent (1 run sur 3).

![Le F-35C cabré au-dessus du pont juste après la prise du brin](progress/videos-promo/pv4-appontage-cabre.jpg)

- **Reproduire** : `bun scripts/remote.ts run -- E2E=1 bun test --preload ./tests/e2e/lib/preload.ts tests/e2e/promo-mission.e2e.test.ts`
  (l'appontage est le dernier plan) ; un run sur deux environ.
- **Pistes, non vérifiées** : la prise du brin en vol (`controller/trap.ts`, `wireCaught` sur la hauteur de la crosse) applique sa
  traction le long du câble, au-dessus du centre de gravité : elle fait cabrer un jet qui n'a pas encore ses roues au pont, et la
  pleine poussée de l'appontage le soulève. Un vrai engagement en vol plaque l'avion au pont. Il faudrait vérifier le moment de la
  traction (bras de levier de la crosse) et la poussée réduite au brin.

## ~~L'éditeur de missions : une mission chargée juste après l'ouverture, et la carte repart sur l'avion~~ (relevé le 2 décembre 2026, e2e `promo-editor` runs 1–2, ce Mac) — réglé le même soir (`src/ui/missioneditor.ts`)

`open()` lisait le départ du brouillon à l'ouverture (la place de l'avion), puis faisait voler la carte à l'image suivante. Une mission
chargée entre-temps (`load(spec)`, comme dans la bibliothèque) volait vers son départ, puis la carte repartait vers celui de l'ouverture.
Dans le film, cela donnait l'Afrique centrale à la place de la route Napoléon, et aucune unité à l'écran. Une sonde (ce Mac) le montrait :
après le chargement, la carte était centrée sur (0,541 ; 0,507) en coordonnées du monde, à l'équateur, et non sur la Provence. Le départ
est maintenant lu à l'image même. Vérifié par la sonde (les unités SA-6 et Colonne à l'écran) ; l'e2e `promo-editor` run 3 le refilme.

## ~~Le JSM pique dans la mer au lieu de descendre au ras des vagues~~ (relevé le 2 décembre 2026, e2e `promo-cockpit` run 1, ce Mac) — réglé le même soir (lot PV4, `src/game/combat.ts`)

Tiré à 900 m sur la frégate, le JSM disparaissait au bout de quelques secondes. La cause : sa descente vers la hauteur de croisière
(30 m) était un ressort saturé sur l'accélération verticale, sans amortissement. Tiré de 900 m ou plus, il dépassait sa consigne et
touchait l'eau. Le correctif asservit la **vitesse** verticale (consigne `0,6 × écart`, bornée à −70…+40 m/s), puis l'accélération
sur l'écart à cette vitesse. Simulé de 300 à 9 000 m, la hauteur la plus basse est 29,9 m. Le test unitaire « a JSM fired at 900 m
and at 2 500 m comes down to skim the sea » (`tests/combat.test.ts`) a un témoin positif : il échoue avec l'ancienne loi.

## ~~Le JSM laisse une épaisse traînée blanche sur toute sa course~~ (relevé le 2 décembre 2026, e2e `promo-cockpit` run 2, ce Mac) — réglé le même soir (`src/controller/computer.ts`)

Le JSM vole avec un turboréacteur, mais sa durée de « combustion » (700 s, son autonomie) lui donnait la fumée d'un moteur-fusée sur
toute sa course. Vue de derrière lui, cette corde blanche remplissait l'image. Le JSM ne laisse plus de fumée. Non revérifié par un
e2e à l'heure de l'écriture.

## Un avion abattu : un éclair blanc, puis l'épave continue presque droit, sans feu ni fumée visibles (relevé le 2 décembre 2026, e2e `promo-combat`, kerr-mini)

Run `20261202-205859-promo-combat` (réussi), images 444–520 : l'AIM-9X détone près de la queue du bandit. On voit **l'éclair blanc de la
fusée de proximité** (`explode`, taille 0,5 pour un avion de l'IA), puis le bandit « abattu » **continue presque droit en tonneaux**
(~70 m en 4 s), sans boule de feu, sans débris, sans fumée noire ni feu sur l'épave. Pour une image de film, l'abattage ne se lit pas.

- **Ce que le jeu fait** (sonde unitaire du 2 décembre) : l'épave passe par `wreckStep` (rotation 1,2–3,2 rad/s, gravité et traînée, une
  chute lente) et émet la fumée blanche de sorte 4 à `q.p` ; vue à 1–2 km au crépuscule, elle ne se distingue pas.
- **Piste** : un effet d'abattage AAA — boule de feu à l'impact (plus grosse et orangée que l'éclair de proximité), débris, l'épave en
  feu laissant une fumée noire épaisse, une chute qui se voit (perte de portance, éventuellement l'appareil brisé). À décider avec Sam
  (proposé le 2 décembre).
- **Décidé par Sam et fait le 2 décembre (le soir)** : « oui, améliore l'abattage : des effets, une explosion, des fumées ». Ajouts :
  - une boule de feu 3D au point d'explosion ;
  - le feu de l'épave, à sa queue pendant la chute puis au sol ;
  - une fumée noire (sorte 10), huit débris projetés, la colonne de l'écrasement en noir ;
  - une chute plus franche (vitesse limite 120 m/s) ;
  - le flash plein écran réservé aux explosions proches.

  Détail : [GRAPHICS-PIPELINE](GRAPHICS-PIPELINE.md), « Un avion abattu ».
- **Cause trouvée de la fumée invisible** : elle était **dessinée loin de l'épave**. Le run 7 (kerr-mini) envoyait jusqu'à 480
  segments noirs au rendu, sans qu'aucun ne se voie près de l'épave : son point passait par un repère est-nord-haut reconstruit à la
  main. Corrigé en passant par la projection du monde, comme les missiles. Corrigé au passage : le budget des traînées, servi dans
  l'ordre de naissance, pouvait affamer une traînée née en dernier (non atteint dans ce combat).
- **Le missile passait devant le bandit** (Sam) : la fusée détonait au début du pas, jusqu'à 15 m avant son point le plus proche.
  Corrigé : l'explosion se place au point le plus proche, et quand l'impact est déjà sûr (écart prévu sous le rayon de la fusée, à
  moins de 0,2 s), le missile vise la cellule. Les coups au but et les ratés sont inchangés.
- **Vu** : Sam a jugé le run 8 bon à l'image. Au run 9, la sonde compte jusqu'à 241 segments noirs à l'image ; la vue du missile est
  dans l'axe de sa vitesse pendant ses 2 dernières secondes.
- **Reste** :
  - La boule de feu est un reflet de lampe (un disque lumineux lisse), pas un volume : un vrai volume de feu et de fumée reste à faire.
  - **Une traînée vue de près (< 100 m) se lit comme une nappe plate à bords nets.** Au run 9, images 445–452, la caméra est à 70 m à
    côté du bandit ; la traînée blanche du missile y forme un grand coin clair à bords droits. Le ruban est fait pour être vu de loin ;
    de près, il lui manque un adoucissement de bord et un volume. La fumée noire de l'épave, vue à 70 m, est elle aussi une bande lisse.

## ~~Toulon-Hyères, piste 05 : le F-35A quitte le sol avant la rotation et s'enfonce ~10 m sous le niveau de la piste~~ (relevé le 2 décembre 2026, e2e `promo-runway` run 3, kerr-mini) — réglé le 3 décembre 2026

**Réglé** (`src/world/runways3d.ts`, `src/game/sites.ts`) : le niveau d'une piste du monde est remesuré toutes les 10 s après ses trois
premières mesures (`measureDue`, unitaire `runway-level.test.ts`). L'hypothèse ci-dessous était juste. **Vérifié** sur kerr-mini
(`20261203-020758-promo-runway`, réussi) : extrémité de 05 à 1,5 m, avion à 3 m pendant toute la course, rotation à 52 m/s, 7 m puis
18 m, aucune descente.


Run `20261202-212806-promo-runway` : aligné sur 05 (`lineUp("LFTH")`, l'extrémité de l'ILS à 14,6 m sur la mer, l'avion à 16 m), le
décollage automatique (`runwayTakeoff`) passe en « climb » à **52 m/s**, sous la vitesse de rotation, puis l'avion descend à **4 m**
sur la mer (t 10 s) avant de remonter. Comme rien ne l'arrête 10 m sous la piste, le sol de contact y est plus bas que l'extrémité.

- **Indice (run 4, ce Mac, même scénario)** : là, l'extrémité de 05 est à **0,5 m** et le sol le long de l'axe est plat (49,3 m sur
  l'ellipsoïde tous les 200 m sur 2,2 km, N ≈ 49 m), l'avion aligné à 2 m. Le niveau de la piste dépend donc du moment où il est mesuré
  (`runways3d.ts` : la médiane du relief nu sous la piste, « as the relief came ») : sur le mini, mesuré sur un relief encore grossier
  (14,6 m), puis gardé quand le relief fin (≈ 0 m) est arrivé. **Hypothèse non vérifiée** : le niveau n'est pas remesuré quand le relief fin
  arrive.
- **Effet** : le décollage filmé plonge au lieu de monter ; l'atterrissage ILS vise un seuil 12 m trop haut.

## ~~Pont de Normandie : le pylône gauche flotte dans les airs, le tablier invisible~~ (relevé par Sam le 3 décembre 2026, film 1080p de `promo-bridges`, images 488 et 507, kerr-mini) — réglé le même jour (`system/ign-canopy.ts`, `system/bridge-surface-service.ts`)

Sam : « le pylône gauche flotte dans les airs », « il manque la partie basse ». Le mât du pylône sud commençait à ~100 m, sans ses jambes
en Y renversé ; le tablier ne se voyait pas. Déjà là dans le film du 2 décembre (22 h 41), avant le découpage des doublons du Golden Gate.
Ni la vapeur ni les traînées : le même plan sans elles (`PROMO_PROBE_TRAILS=1`) les montre pareil.

- **Sonde** (`PROMO_PROBE_IDS=20.33,23.5`, colonnes de solides de la scène proche par `earthScenery.contact.at`, kerr-mini
  `20261203-045235`, avant correctif) : au pylône sud, aucun solide entre l'eau et 145 m au-dessus de l'ellipsoïde ; au milieu, le
  tablier à ~9 m au-dessus de la mer.
- **Deux causes.**
  1. **Le sol du pylône sud était le pont lui-même.** Le MNT LiDAR HD de l'IGN (`IGN_LIDAR`, censé être le sol nu) contient le pont de
     Normandie : 107 m au pied du pylône sud, 110–133 m le long du tablier sur les berges, 48 m au-dessus du fleuve (lu par `IgnLand`,
     3 déc.) ; le RGE ALTI y donne 5,5 m et le fleuve. La scène proche (`IgnLand.ground`) ne prenait le RGE ALTI que dans les trous du
     LiDAR : le pied des jambes (`foot`, `bridge-notable.ts`) tombait à ~105 m, au-dessus de leur jonction. Le relief du traceur
     (`earth-tiles.ts ignGround`) vérifiait déjà ces tuiles contre le RGE ALTI.
  2. **Le tablier restait plat sur ses culées.** `BridgeContinuousProfile` allonge ses rampes tant qu'elles dépassent la pente
     maximale ; arrivées à la moitié du pont, aucun point ne restait sur le plateau (aucun pile au milieu) : la hauteur voulue tombait à
     0. Le tablier de Normandie (59 m au catalogue, rampes voulues plus longues que ses demi-longueurs de 1 070 m) restait à ~6 m, et
     le mât, accroché au-dessus du tablier, commençait à ~100 m.
- **Correctifs.** (1) Un bloc LiDAR qui saute de plus de 30 m entre deux échantillons voisins (`lidarSpiky`, `LIDAR_SPIKE_M`) est
  vérifié contre le RGE ALTI, qui l'emporte là où les deux s'écartent de plus de 15 m (`lidarYields`, la règle du relief du
  traceur) : le sol du pylône sud revient à 5,6 m. (2) La hauteur voulue ne redescend plus quand les rampes s'allongent ; le plafond
  de pente la borne : crête du tablier à 52 m (pente 6,5 %).
- **Vérifié** : unitaires avec témoins (le test du tablier échoue sans le correctif, 6,5 m ; celui du LiDAR aussi) ; sonde après
  correctif, les deux pylônes entiers du pied (~4 m) à leur jonction (~114 m), le tablier à ~49 m au milieu ; film kerr-mini
  `20261203-045928-promo-bridges` (réussi, 720p, données attendues) ci-dessous.

  ![Avant / après, images 488, 507 et 560 : à gauche le pylône gauche flotte, à droite il descend jusqu'à l'eau et le tablier dessine son arc](progress/videos-promo/pv4-normandie-pylone-entier-2026-12-03.jpg)

  *À gauche `20261203-033826-promo-bridges` (avant), à droite `20261203-045928-promo-bridges` (après), kerr-mini, 720p ×0,5. Le ciel
  plus sombre à droite se voit aussi dans le run de 04 h 29, d'avant ces correctifs : il ne vient pas d'eux (non expliqué).*
- **Reste ouvert** : ~~les taches sombres sous le tablier de Millau (entrée ci-dessous) ne changent pas avec ce correctif~~ (réglées à
  part le 3 décembre, la silhouette IGN sous les tabliers — entrée ci-dessous). Les autres
  lecteurs du LiDAR non vérifiés : une zone hors ligne (I8a) sans le RGE ALTI d'un bloc vérifié garde le LiDAR.

## ~~Viaduc de Millau : une bande de taches sombres et floues flotte sous le tablier, à mi-hauteur de la vallée~~ (relevé le 2 décembre 2026, e2e `promo-bridges` run 6, ce Mac) — réglé le 3 décembre 2026

![Taches flottantes sous Millau](progress/videos-promo/pv4-millau-taches-flottantes.jpg)

Caméra fixe à ~530 m d'altitude, ~450 m au-delà du tablier, regardant le jet passer dessous (image 312, 720p, raster ×0,5). Une bande
de taches vert sombre, floues, de quelques mètres à quelques dizaines de mètres, flotte **sous le tablier**, à la hauteur du jet et
tout du long. Elle cache presque le jet tant qu'il est loin. Rien de tel aux runs 3–5, vus d'autres points.

- **Hypothèse, non vérifiée** : de la végétation posée à la hauteur du tablier, l'arbre prenant pour sol le support multi-niveaux du
  pont (`bridge-surface-service.ts`) au lieu du relief. Même famille que les arbres flottants de Toulon-Hyères (ci-dessous) ?
- **À faire** : lire la hauteur de ces instances dans la page (`__bh`) à la verticale du tablier, puis comparer avec la scène proche
  sans les cellules d'arbres.
- **3 décembre 2026** : ni les traînées (le plan refilmé sans elles, `PROMO_PROBE_TRAILS=1`, kerr-mini `20261203-042934`) ni le LiDAR
  du pont pris pour le sol (corrigé pour Normandie, entrée ci-dessus ; refilmé `20261203-045928`) : les taches restent, au même
  endroit. Attendre les données (`PROMO_WAIT=1`) ne les ôte pas. Au relevé des surfaces (`PROMO_PROBE_IDS=10.4`), ces pixels
  se lisent comme du ciel : elles sont dessinées après la géométrie, ou la cachent.
- **Réglé le 3 décembre 2026 (Sam : « c'est des artefacts du rendu »).** La silhouette lointaine du relief IGN (I6, `earthIgnSilhouettes` :
  la surface du relevé moins son sol, niveaux z 11–13) tient le tablier là où il passe : une paroi de relief du fond de la vallée
  jusqu'au tablier. Là où le raster ne dessine que du ciel (sous le tablier, au-dessus des crêtes lointaines), le traceur — un rayon par
  bloc — la rencontrait : les taches floues piquetées de ses points d'échantillon. La même règle tenait déjà sous l'eau
  (`clearOverWater`, Cheviré) ; elle vaut maintenant sous les tabliers : `bridgeMask` (`water-mask.ts`, les lignes `transportation`
  en `brunnel` « bridge » de la tuile OpenFreeMap déjà lue, leur largeur et un texel de chaque côté) et `clearOverBridges`
  (`water-flatten.ts`), dans l'opération `flatten` du décodeur (`tile-decode.ts`, niveaux z 12–13). Les tuiles de Millau portent
  l'A75 en pont à z 12 et 13 (vérifié). Test : `tests/water-mask.test.ts`.
- **Preuve** (kerr-mini, 720p ×0,5, plan « sous le tablier », image 300) : beau temps sans le correctif `20261203-045928` (taches) ;
  beau temps avec, `PROMO_S=14` `20261203-133653` (aucune — le run échoue seulement sur l'assertion de Normandie, jamais atteinte en
  14 s, rendue conditionnelle depuis) ; nuageux avec, `PROMO_WEATHER=cloudy` `20261203-132159` (aucune, réussi).

  ![Millau, image 300 : avant, taches sous le tablier ; après, ciel net et le jet visible](progress/videos-promo/pv4-millau-sans-taches-2026-12-03.jpg)

- **Limites** : le niveau z 11 garde sa silhouette (pas de tuile vectorielle lue à ce niveau, comme pour l'eau) ; un pont absent
  d'OpenFreeMap garde la sienne ; un texel de bâtiment collé à un pont perd la sienne (20 à 40 m de côté, vus de loin). Coût du
  décodage non mesuré.

## Toulon-Hyères : ~~des arbres flottent au-dessus du sol~~, ~~suivis de copies en chevrons~~, vus d'une caméra fixe au bord de la piste (relevé le 2 décembre 2026, e2e `promo-runway` run 4, ce Mac) — le flottement et les copies réglés le 3 décembre ; un contour pâle reste en début de plan

![Bord de la piste 05 de LFTH, caméra fixe au sol : houppiers en losange au-dessus du sol, deux ou trois copies en chevrons à leur gauche](progress/videos-promo/pv4-hyeres-arbres-flottants.jpg)

*Run local `remote-results/local-promo-runway` (2 décembre, réussi), image 560 (23,3 s), plan `flyby` au sol pendant l'atterrissage.*

- **Deux défauts dans la même image.** (1) Les arbres proches flottent : leurs houppiers sont nettement au-dessus du sol et le tronc ne
  le touche pas. (2) Chaque arbre traîne deux ou trois copies en chevrons sur sa gauche, alors que la caméra est immobile. On en voit aussi
  sur les plans en poursuite pendant le roulage (images 640–760).
- **3 décembre 2026 — (1) réglé, (2) ouvert.**
  - (1) La scène proche gradait arbres et bâtiments avec le niveau de piste de sa demande, et sa clé ignorait les niveaux : un niveau
    remesuré ne la refaisait pas. La clé porte désormais `runwayLevelsRev` (`scenery.ts`, `:lv…`). Sur kerr-mini
    (`20261203-020758-promo-runway`), les arbres du plan de toucher sont posés, troncs au sol.
  - (2) Les copies restent dans les panoramiques au long foyer (image 744, 31 s, ci-dessous). Seuls les houppiers se dédoublent, et ce
    sont les seuls à écrire leur propre mouvement (balancement F1). Mais un film sans ce mouvement (`PROMO_TREE_MOTION=0`, ce Mac,
    `remote-results/local-runway-mo0`) les montre encore : ce n'est pas la cause. Le film sans flou de bougé (`PROMO_SHUTTER=0`) s'est
    arrêté sur un autre défaut (« F-35B: the gear collapsed », la variante restée B) et ne tranche pas. Prochaine étape : le même plan
    avec l'historique temporel coupé, puis avec `converge(n)`.
  - **(2) réglé le 3 décembre (après-midi).** Diagnostic (`PROMO_DIAG`, kerr-mini `20261203-135839`) : le flou de bougé, l'historique
    natif et la remontée ×0,5 coupés tour à tour puis ensemble, les copies restent — aucun historique temporel n'en est la cause.
    **Cause** : `resolve` (`post.wgsl`) garde deux images la dernière couleur d'un pixel marqué raster (le sol sous l'horizon que `shade`
    ne trouve pas toujours — `docs/progress/HORIZON-FLICKER.md`). Un houppier qui quitte un pixel de ciel y laissait sa marque : le
    pixel gardait le houppier deux images de plus, une copie par image de déplacement. `shadeMark` (`trace.wgsl`) n'ôtait que les
    marques « laissées » (`RASTER_STALE`), et ne tournait qu'à une cadence d'ombrage > 1 — les films ombrent chaque pixel.
    **Correctif** : `shadeMark` ôte aussi une marque ombrée d'une image passée là où la visibilité de cette image ne couvre rien (et
    son estampille : le pixel reconstruit comme du ciel) ; il tourne à toute cadence (`renderer.ts`). La règle de l'horizon reste là où
    le raster couvre le pixel. **Preuve** (kerr-mini, même commande, 720p ×0,5) : avant `20261203-020758`, après `20261203-141220`
    (réussi) — les chevrons sombres ont disparu (images 744, 760, 790). **Reste** : un contour pâle et translucide autour du houppier
    le plus rapide dans les premières images d'un plan (image 720, zoom ci-dessous) ; coût de la passe `shadeMark` à la cadence 1 non
    mesuré.

  ![Image 744 avant (copies en chevrons) et après (arbres nets)](progress/videos-promo/pv4-hyeres-arbres-sans-copies-2026-12-03.jpg)

  ![Zoom : avant, chevrons sombres ; après, un contour pâle en début de plan](progress/videos-promo/pv4-hyeres-houppiers-zoom-2026-12-03.jpg)

  ![Plan de toucher, image 744 : arbres posés, mais houppiers en copies pendant le panoramique](progress/videos-promo/pv4-hyeres-arbres-copies-2026-12-03.jpg)

- **Pistes, non vérifiées.** (1) Comme le niveau de la piste sur le mini (entrée ci-dessus), les arbres seraient posés sur un relief encore
  grossier puis gardés. (2) Le mouvement des arbres serait faux quand la caméra libre est fixe et que l'origine du rendu suit l'avion :
  l'anticrénelage temporel les étale dans la direction du déplacement de l'avion.

## Millau et le pont de Normandie : les haubans en pointillés, un nuage de points au lieu de câbles (relevé le 2 décembre 2026, e2e `promo-bridges` run 3, ce Mac)

**31 décembre 2026** : réglé en jeu à Normandie et à Millau (« Les suspentes et les haubans absents ou en pointillés de loin », plus haut). Le film image par image n'a pas été revu.

![Haubans en pointillés](progress/videos-promo/pv4-haubans-pointilles.jpg)

Dans le film (720p, raster ×0,5, image par image, obturateur 180°), les haubans des deux ponts à haubans de `bridge-notable.ts`
(Millau, Normandie) ne se lisent pas comme des câbles. Ils forment des nappes de points épars, bien plus larges que le câble à cette
distance (image 40 : Millau à ~2 km ; image 470 : Normandie à ~1 km). Les pylônes et le tablier sont nets.

- **Hypothèse, non vérifiée** : la couverture d'un câble plus fin qu'un pixel (`STRUCT_CABLE`, « widened to a pixel at least, coverage
  kept ») est rendue en transparence tramée. Le TAA la lisse en jeu, mais pas un film pas à pas à l'échelle 0,5 avec flou de bougé.
- **À faire** : comparer la même vue en jeu (TAA établi) et en film à l'échelle 1, pour savoir si le défaut est propre au film ou s'il
  existe aussi en jeu.

## ~~Près d'un porte-avions au large de Toulon, la scène proche ne se termine jamais pendant un film~~ (relevé le 2 décembre 2026, e2e `promo-carrier`, kerr-mini et ce Mac) — réglé le 3 décembre 2026

**Réglé** (`src/system/scenery-worker.ts`, `scenery-sources.ts`) : une tuile BD TOPO z15 n'est plus demandée quand ses 7 × 7 points de
relief sont tous à plus de 5 m sous la mer (`bdtopoAtSea`, compteur `earthScenery.stats().bdtopoSea`). La profondeur se lit dans
Terrarium **au niveau z10** (`BDTOPO_SEA_Z`) : sa bathymétrie s'arrête là. À z11 et au-delà, la pleine mer de ce point vaut 0 m
(mesuré). Un premier essai lu à z13 n'avait rien sauté (kerr-mini, `20261203-021459-promo-carrier`, « buildings 90/175 » à 49 s).
**Vérifié** sur ce Mac (`remote-results/local-promo-carrier`, réussi) : 168 tuiles sautées, 0 demandée, la scène `ready`, plus aucune
attente de la scène proche après l'image 251. L'e2e l'exige désormais (`bdtopoSea` > 50).


À 42,85° N 5,95° E (le Ford, ~20 km des côtes), la scène proche demande **~170 tuiles BD TOPO** (toutes en mer) : une construction
complète prend **plus de 60 s** (« buildings 115/173 » au bout de 60,5 s, sur les deux machines). Elle est refaite dès que la caméra
change de centre (`CENTRE_HOLD_M`), et une caméra qui suit un jet à 90 m/s change de centre toutes les quelques secondes de film. Le
réalisateur attend donc 60 s, puis 3 s à chaque image, sans que la scène soit jamais prête (`pendingWhy` : « building a full scene »).

- **Piste** : ne pas demander les tuiles BD TOPO d'une case entièrement en mer (le relief ou la couverture du sol le disent), ou réduire
  le rayon de la scène quand il n'y a pas de terre ; à mesurer avant de choisir.

## ~~Missile : sa traînée et la lueur de son moteur se décalent de son corps au fil du vol~~ (relevé le 2 décembre 2026, e2e `promo-combat`, kerr-mini) — réglé le 3 décembre 2026 (`src/contrails.ts`, `controller/computer.ts`)

- **Cause (sonde du 3 décembre, `PROMO_TRAIL_PROBE=1`)** : la tête de la traînée et le corps du missile, ramenés tous deux dans le
  repère de la caméra, s'écartaient de 0,02 m à 0,66 m, et cet écart croissait avec la distance entre le missile et l'avion piloté
  (~0,18 m par km). Les traînées sont placées par rapport à l'avion piloté : `contrails.view` projette `p − x` sur les axes de l'avion
  pris dans le repère de la scène (`fr.fromLocal`). Or ce repère, autour d'un trou de ver représenté, est étiré le long de sa normale :
  `fromLocal` n'est pas orthogonal (de l'ordre de 1,8·10⁻⁴). Un produit scalaire contre ces axes tordait donc le vecteur, d'autant plus
  que le missile était loin de l'avion. Le corps, lui, passe par `earthView().toCam`, qui garde les distances.
- **Correctif** : `contrails.view` prend un `local` qui ramène d'abord `p − x` dans le repère local orthonormé (`fr.toLocal`, sur la
  direction, la longueur gardée), puis le projette sur les axes locaux de l'avion (`shipAxesLocal`). `contrailsFrame` le passe, et
  le rejeu (`main.ts`) aussi. La vue spectateur (`shipFromView`) pose l'avion piloté par `earthView` des deux côtés, dans la même
  chaîne que le corps.
- **Vérifié** : sonde, run `promo-combat` sur kerr-mini du 3 décembre, 107 images de la vue missile, avion de 0,16 à 3,6 km : écart
  tête − corps **0,00 m** à chaque image (contre 0,66 m avant). La flamme de la tuyère revient avec : c'est la tête de la même traînée
  (type 3, la plus claire près de la tuyère), qui filait ailleurs.

  ![Avant / après : en haut, images 290 et 333 avant (traînée à côté, tuyère vide) ; au milieu, les mêmes après ; en bas, la tuyère à l'image 333, avant et après](progress/videos-promo/pv4-missile-trainee-alignee-2026-12-03.jpg)

  *Haut : run `20261203-033713-promo-combat` (avant), images 290 et 333. Milieu : run `20261203-041859-promo-combat` (après, kerr-mini),
  mêmes images. Bas : la tuyère à l'image 333, avant (vide) et après (le jet part d'elle). Le soleil triple de l'image 333 est l'obturateur
  du film (plusieurs sous-images pendant que la caméra tourne), présent avant comme après.*



Vu par Sam en suivant le run 2 de `promo-combat` (un AIM-120 tiré à 30 km au large de Toulon, filmé de derrière lui, `chase` sur
`msl:<id>`) : **au départ, la traînée et la lueur du moteur sont alignées sur le missile ; elles s'en écartent de plus en plus au fil du
vol, jusqu'à ne plus être alignées**.

![Le second AIM-120 vu de derrière, 8 s après son tir : sa traînée part en un large triangle à côté de lui](progress/videos-promo/pv4-trainee-missile-derive.jpg)

*Run `20261202-200133-promo-combat`, image 576 (24 s), vue missile : le missile au centre, sa traînée posée à côté, en éventail.*

- **Reproduire** : `bun scripts/remote.ts run -- E2E=1 bun test --preload ./tests/e2e/lib/preload.ts tests/e2e/promo-combat.e2e.test.ts`
  avec `PROMO_BANDIT_KM=30 PROMO_ENGAGE_S=0` (le tir dès la première image, la vue missile pendant toute sa course) ; run de référence
  `remote-results/20261202-200133-promo-combat` (images de la vue missile).
- **Pistes, non vérifiées** : (1) deux placements différents du même missile. Son corps est posé par `globeMap` (`controller/combat.ts`),
  qui passe du repère plat du combat à la Terre par une latitude et une longitude équirectangulaires sur une sphère depuis l'ancre du
  combat ; la traînée (`contrailStep`) et les sujets du film passent par `CW.earthOf`. Si ces deux conversions diffèrent, l'écart croît
  avec la distance à l'ancre — le missile s'en éloigne à 1 km/s. (2) Un décalage de temps : le corps placé à un instant, la traînée et
  la lueur à un autre (l'extrapolation de l'image) ; l'écart croîtrait alors avec la vitesse du missile. Comparer, image par image, la
  place du corps et celle du dernier point de la traînée tranchera.
- **3 décembre 2026 : toujours là, après le placement de la fumée par `smokeAt` (ECEF).** Run local `remote-results/local-promo-combat`
  (ce Mac, réussi ; AIM-9X tiré à 11 km, 8,75 s ; impact 18,4 s). Images 290 et 310 (12,1 et 12,9 s) ci-dessous :
  - la traînée et la lueur du moteur filent en parallèle du missile, au-dessus et à gauche de lui ;
  - la tuyère n'a plus de flamme ;
  - l'écart grandit, ~80 puis ~130 px, soit quelques mètres à cette distance de caméra.

  Le corps (`globeMap`, depuis l'œil de la vue) et la fumée (`smokeAt` → `earthOf` → `ecefHere`, depuis l'avion piloté) passent pourtant
  par la même projection latitude/longitude et la même hauteur WGS84. L'écart est donc entre les deux chaînes vers l'image (repère de la
  vue contre repère des traînées, ou leur instant), pas dans la projection du combat. Prochaine étape : une sonde qui compare, image par
  image, la place du corps dans le repère caméra à celle de la tête de la traînée remise par `contrailsFrame`.

  ![Le missile vu de derrière : traînée et lueur en parallèle, au-dessus](progress/videos-promo/pv4-missile-traine-decalee-2026-12-03.jpg)

- **Revu dans `promo-mission` run 1** (`20261202-232914-promo-mission`, kerr-mini) : les missiles ennemis (le SA-11, puis ceux des
  bandits) poursuivent le F-35 invulnérable, et leurs fumées restent près de lui. En finale vers le Charles de Gaulle (39–42 s), l'une
  d'elles forme derrière l'avion un large éventail strié, à bords nets, qui se tord au bout. Le clip désactive désormais les tirs
  ennemis (`f35EnemyMissiles: false`). Le défaut du jeu reste ouvert. **Revu le 2 décembre (soir)** : l'éventail de la finale revient
  sans aucun missile en vol (runs 3 et 4) ; ce n'est donc pas une fumée de missile (entrée « La nappe blanche derrière le F-35 en
  finale », ouverte). Le décalage de la traînée du missile en vue de près reste ouvert.

  ![Le F-35C en finale : un éventail de fumée strié derrière lui](progress/videos-promo/pv4-mission-eventail.jpg)

## ~~L'ailier traverse le porte-avions pendant l'appontage~~ (relevé par Sam le 3 décembre 2026, e2e `promo-mission` run 7, kerr-mini) — réglé le même jour

Sam : « l'ailier passe à travers le porte-avions pendant l'atterrissage ». En formation, l'ailier garde sa place d'atterrissage à côté de
son leader (`landingSlot`) jusqu'au pont, donc à travers l'îlot. **Réglé** (`src/controller/wingmen.ts`) : quand le leader est en finale
vers un porte-avions (`trapRun` ou `trapWire`), l'ailier rompt et attend au-dessus du navire. Hippodrome à 450 m au moins, plus 150 m
par place, sur le cap de la finale (`deckHold`, BH-API) ; message radio « je dégage, en attente au-dessus du bâtiment ». Il rejoint la
formation quand le leader revole. **Vérifié** : unitaire `trap.test.ts` « a wingman along » : en attente, jamais sous 594 m pendant la
finale de son leader, leader arrêté au brin. Au run 10 de la mission, le plan du pont ne le montre plus (il n'est pas cadré en l'air).

## ~~La nappe blanche derrière le F-35 en finale, après la coupe vers le porte-avions~~ (relevé le 2 décembre 2026, e2e `promo-mission` runs 1–4, kerr-mini) — réglé le 3 décembre 2026

**Réglé** (`src/controller/computer.ts`) : les fumées des unités au sol détruites sont placées par `smokeAt`, en ECEF, comme celles des
missiles, et non plus depuis la place du joueur du combat. **Vérifié** sur kerr-mini (runs 6 à 9) : plus de nappe. Toutes les têtes de
traînée ouvertes se déplacent à ~339 m/s dans le repère du journal, soit la rotation de la Terre à 43° N (465 × cos 43° ≈ 340 m/s) :
elles sont fixes au sol. Au run 9, la traînée blanche droite derrière le jet sur le pont venait de ses bouts d'aile pendant le cabré de
l'appontage (entrée « Appontage », réglée).


En finale vers le Charles de Gaulle, après une coupe dans le lieu et le temps (le jet replacé de 6 km d'altitude à la finale), une large
nappe blanche striée, à bords nets, suit l'avion jusqu'à l'arrêt sur le pont (planche ci-dessus, `pv4-mission-eventail.jpg`).
Le journal des traînées ouvertes du film (run 4, `20261203-004928-promo-mission`) ne montre alors que les fumées des unités au sol
détruites (`g1`, `g4` : genre 4, blanc, un point tous les 8 m — les stries) et celles des épaves des bandits (`w13`, `w14`, genre 10,
noires). Aucun missile, aucune nappe de vapeur (genre 2) en vol.

- **Hypothèse, non vérifiée** : les colonnes de fumée des unités au sol, posées par `at()` (`controller/computer.ts`) depuis la place du
  joueur du combat (`CB.last`) ou par `combatEnu` depuis la caméra, sont dessinées près du jet et suivent son déplacement après la coupe.
  Le run 5 journalise la vitesse de la tête de chaque traînée : une colonne monte à 5 m/s, une colonne entraînée par le jet irait à
  sa vitesse.
- **Hypothèse écartée** : la traînée du réacteur tirée d'un seul segment à travers le saut. Le défaut existait bien : une source
  replacée ailleurs prolongeait sa traînée par un segment de plusieurs kilomètres. Il est réglé (`src/contrails.ts` : une source qui
  saute plus loin qu'on ne vole en un pas, `JUMP_M` 300 m + `JUMP_SPEED` 3 000 m/s × le pas, ferme sa traînée et en ouvre une autre ;
  test unitaire « a source placed elsewhere… », avec témoin : sans la règle, une seule traînée et un segment de 40 km ; un missile à
  1 000 m/s filmé à 10 i/s n'est pas coupé). Mais la nappe est revenue au run 4, avec ce réglage : ce n'était pas sa cause.

## ~~F-35 : les nappes de vapeur sur les ailes ressemblent à des dalles qui traînent, pas à une condensation qui se dissipe~~ (relevé le 2 décembre 2026, e2e `promo-voltige`, kerr-mini) — amélioré le 3 décembre 2026

**3 décembre 2026, amélioré** (`src/contrails.ts`, `src/controller/computer.ts`, `src/shaders/ship.wgsl`) :
- une nappe par aile au lieu de six rubans, posée le long de l'envergure dans le plan de l'aile (`ContrailSource.side`), et non plus
  tournée vers l'œil ;
- aussi large que la partie extérieure de l'aile ; elle vit 0,12 s et s'amincit dès sa naissance (~19 m à 160 m/s) ;
- bords doux et lambeaux troués où le bruit est faible, de plus en plus en s'effaçant (`trailFs`).

**Vu** sur kerr-mini (`20261203-022751-promo-voltige`, réussi, planche ci-dessous, 8,3 à 16 s) : plus de dalles striées ni de bord net
derrière ; une condensation trouée. **Reste** : ses deux bords le long de la traînée (emplanture et
saumon) sont droits. Pas de mesure de coût.

![Le renversement et le tonneau : la nappe par aile, déchirée](progress/videos-promo/pv4-vapeur-nappes-2026-12-03.jpg)


Au renversement à 7 g (1 200 m sur la mer au large de Toulon, soir de juillet, air chaud et dense), la nappe de vapeur des ailes
(`src/contrails.ts`, sorte 2 « a wing's vapour sheet », `sheetTrail`, réglage `f35Vapour`) se voit comme **deux rubans opaques, striés,
qui traînent trois à quatre longueurs d'avion derrière les ailes et finissent sur un bord net**
([images 250 et 376](progress/videos-promo/pv3-nappe-vapeur.jpg)). Une vraie nappe colle à l'extrados et se dissipe en quelques mètres
derrière le bord de fuite, avec un bord flou et irrégulier. Les fils de bout d'aile (sorte 3) sont justes. Sam : « on améliorera les nappes
de vapeur ».

- **Reproduire** : `bun scripts/remote.ts run -- E2E=1 bun test --preload ./tests/e2e/lib/preload.ts tests/e2e/promo-voltige.e2e.test.ts`,
  images 200 à 380 (le renversement puis le tonneau) ; run de référence `remote-results/20261202-192147-promo-voltige-1`.
- **Cause supposée** : la sorte 2 vit 0,2 s (`KIND[2].life`) ; à 220 m/s, elle s'étire sur ~45 m dans l'air laissé derrière l'avion,
  et s'élargit vite (`spread` 2,2) ; son effacement (`fade` de 0,55 à 1 × la vie) dure 0,09 s, à peine deux images à 24 i/s, et se
  voit comme un bord net. Les stries viennent probablement des points de la traînée pris à chaque pas. Non vérifié.
- **Pistes** : une nappe attachée à l'aile (dans le repère de l'avion, sur l'extrados, densité selon la portance locale) plutôt qu'une
  traînée posée dans l'air ; une vie bien plus courte avec un effacement doux et un bord bruité ; un test visuel dans cet e2e.

## ~~Golden Gate : des dalles sombres flottent sous le tablier, vues d'un trépied sur l'eau~~ (relevé le 2 décembre 2026, e2e `promo-poi`, kerr-mini) — réglé le 3 décembre 2026

**Réglé le 3 décembre 2026 (Sam : « le golden gate est OK visuellement »).** Après le correctif de la couche lointaine (même jour, voir
GRAPHICS-PIPELINE), Sam voyait encore des « flotteurs noirs, des parties du pont » et, sur la droite, « une route sous le pont, au niveau de
la mer » (image 115 du film : une ligne grise pointillée sur l'eau, de la pile nord vers la droite). Cause : des ponts **des données** (OSM,
cellules de rues) qui longent le pont du catalogue sans être sous son tablier en plan. Le test du registre (`lineUnderDeck` : 10 m du
tablier) les laissait passer : trottoirs décalés, morceaux coupés, et l'accès nord qui court le long de la travée de rive jusqu'à
l'ancrage puis continue (moins de la moitié de sa longueur dans le couloir). Ils étaient construits à leurs propres hauteurs, dont
celle du sol, soit la mer. Désormais, la scène proche **découpe** chaque pont des données le long d'un pont du catalogue construit
(`bridge-catalogue.ts clipNotables` : échantillons tous les 15 m, entre ses extrémités, à moins de la demi-largeur + 30 m de son axe,
le segment parallèle à l'axe à |cos| ≥ 0,85). Le reste est gardé (le viaduc d'accès), une route qui passe dessous en travers aussi. Les
surfaces de pont d'OpenMapTiles le long du couloir sont écartées (`doublesNotable`). Compteur `stats().notableDoubles` : 13 au Golden
Gate (kerr-mini, 3 déc.), 2 avec le seul écart des lignes entières. Unitaires `tests/bridge-catalogue-doubles.test.ts` (témoins positifs :
trottoir à 20 m, accès le long de la travée de rive ; négatifs : rien de construit, route en travers, pont parallèle à 200 m).
Avant/après, image 115 ([ligne sur l'eau](progress/videos-promo/pv4-golden-gate-doublons-2026-12-03.jpg)) et image 312 du trépied
([flotteur](progress/videos-promo/pv4-golden-gate-flotteur-2026-12-03.jpg)) : à gauche avant (ce Mac), à droite après (kerr-mini, run
`20261203-032742-promo-poi` ; teinte du ciel différente d'une machine à l'autre).

Vu du trépied posé sur l'eau au large de Fort Point (37,8128° N, −122,481° E, 6 m au-dessus de la mer), en regardant vers le nord-est
le tablier qui monte vers la droite : deux ou trois **dalles sombres et bruitées, longues d'une vingtaine de mètres, flottent dans le ciel
sous le tablier** ([image 300](progress/videos-promo/pv2-dalle-sous-le-tablier.jpg), au centre-droit). Elles sont **fixes dans le monde** :
elles suivent le pont quand la caméra pivote. Ce n'est pas un flou de mouvement, puisque l'horloge des voitures était à l'arrêt pendant
le film. Sam : « c'est un artefact ». Elles ne se voient pas depuis les plans en vol (derrière le jet), seulement depuis ce trépied très
bas.

- **Reproduire** : `bun scripts/remote.ts run -- E2E=1 bun test --preload ./tests/e2e/lib/preload.ts tests/e2e/promo-poi.e2e.test.ts`,
  images 250 à 360 du film (`remote-results/promo-poi/frames`) ; run de référence `remote-results/20261202-185041-promo-poi-6`.
- **Identifier** : `PROMO_PROBE_LAYERS=1` en plus. Après le film, la dernière vue est redessinée en coupant chaque couche à tour de rôle
  (`slab-0-base`, `slab-1-far-lamps-cars-decks-off` — la couche lointaine des voitures, lampadaires et tabliers de RP7 —,
  `slab-2-far-buildings-off`, `slab-3-scenery-off`) ; l'état des couches est écrit dans le journal (`layers:`).
- **Pistes** : les tabliers lointains de RP7 (des dalles grises) posés à une mauvaise hauteur sur la mer ; un morceau de route OSM
  du pont ou de ses accès tiré hors du tablier remarquable (voir l'entrée réglée du 24 novembre : un second tablier au ras de l'eau) ; les
  voitures lointaines sur un tablier sans profil mesuré. Non bissecté — à faire plus tard (Sam).

## Pendant un film, les voitures du décor restent immobiles ; les faire rouler fait flotter des points gris au-dessus des collines (relevé le 2 décembre 2026, e2e `promo-poi`, kerr-mini)

Pendant un film (`__bh.film`), le monde est figé entre les pas : l'horloge du décor (`renderer.rainClock` — voitures des routes, pales
des éoliennes, gouttes de pluie) n'avance pas, **les voitures restent immobiles** dans les films. Essai du 2 décembre : faire avancer cette
horloge du pas du film (`renderer.rainClock += poseDt` à côté des poses de l'appareil, `main.ts`, quand `filmHold.on`). Le film
du Golden Gate montre alors, **au-dessus des collines lointaines de la baie, des rangées de points gris et des taches qui changent à
chaque image** ; le même film sans ce changement est propre ([comparaison](progress/videos-promo/pv2-horloge-decor-points-flottants.jpg) :
à gauche sans, à droite avec, images 1 à 95 ; runs `remote-results/20261202-185041-promo-poi-6` et `…-190101-promo-poi-7`). Le
changement est retiré : les films gardent des voitures immobiles.

- **Piste** : les voitures lointaines (`street-far.ts`, J8-L) dessinées en l'air sur les collines lointaines et visibles dès qu'elles
  roulent, ou leur mouvement mal porté par l'historique (`motionPrevTex`) à un pas par image. Sans doute la même famille que les dalles
  sous le tablier ci-dessus.
- **Reproduire** : remettre la ligne ci-dessus, lancer `promo-poi` et regarder le ciel au-dessus des collines dans le premier plan.

## Le cockpit du F-35 de nuit : des formes blanches lumineuses sur l'arceau et sous les écrans (relevé le 2 décembre 2026, e2e `war-eots`, ce Mac et kerr-mini)

Au large de Toulon à 23 h 30 UTC (juillet), vu du cockpit (regard −14°, −30°, champ 42°) : l'arceau de la verrière et le bas de la planche
de bord apparaissent comme des taches blanc-bleu très claires, sur un cockpit noir — Sam : « les dernières images du dernier test e2e sur
le mini sont bizarres ». **Pas la vue thermique de l'EOTS (W13b)** : le témoin, page EOTS fermée, montre les mêmes formes
([capture](progress/guerre/w13-nuit-cockpit-sans-eots.jpg)) ; vu aussi avant toute explosion. Piste à examiner : l'exposition de nuit et
l'éclairage du cockpit (la lumière des écrans `pcdLight`, les reflets du ciel sur la verrière). Non bissecté.

## Rentrée automatique du Ranger : ce qui reste ouvert (relevé le 26 novembre 2026, après `0c6feaea`, kerr-mini et ce Mac)

Après le correctif du 26 novembre (guidage incliné vers le site d'abord, énergie de l'approche, zone d'arrivée préchargée,
enregistreur `camera.entryLog` — [journal](../progress-to-destination.md), entrée du 26 nov. 11:08 UTC), restent :

- **« Relief N failed » pendant la descente, en jeu réel** — signalé par Sam, **non reproduit** : les vols `scripts/live-entry.ts
  --tiles` prennent les données de la Terre sur le disque du mini (`E2E_EARTH_DATA`, cache e2e), sans toucher l'IGN. Piste : un vol
  `E2E_EARTH_DATA=0 bun scripts/live-entry.ts --site Bourget --inc 55 --align --tiles` (un seul vol IGN à la fois entre les deux Macs),
  journaliser `earthTiles.failing` et la raison de chaque échec (statut HTTP, délai de 15 s file comprise, 429 de la Géoplateforme) ;
  regarder si l'entrée à ×4 fait demander et lâcher des fenêtres trop vite (`dropUnwanted`).
- **La zone d'arrivée n'est dessinée finement qu'au dernier moment** : préchargée en cache dès l'orbite (Edwards 93 Mo en 22 s), elle
  reste dessinée z 12–13 entre 10 et 20 km d'altitude (les fenêtres du relief suivent la caméra, à 60 km du site) ; z 17 sous ~60 m.
  Si Sam veut la voir fine plus tôt : une fenêtre d'arrivée tenue autour du seuil (comme les ancres J2-2, mais pour les niveaux 13–17),
  au prix de la mémoire des fenêtres ; à mesurer (coût, mémoire) avant.
- **La borne du préchargement (150 Mo, `ARRIVAL_BUDGET`) n'est pas remesurée** : Le Bourget demandait 706 Mo sans elle. Revoler
  Le Bourget `--tiles` (et un vol avec le Service Worker actif : le cache de tuiles LRU de 300 Mo) ; dire ce qui est coupé.
- **Le décor (bâtiments, arbres) n'est pas préchargé** : son préchargement HTTP avait été mesuré inutile (le worker refetche,
  `scenery.ts prefetchOn`) ; à faire par le cache du worker ou une zone hors ligne réduite à la piste.
- **La finale converge lentement sur l'axe** après une spirale ou un virage large : une remise des gaz « 149 m de l'axe aux minima »
  dans le cas synthétique « 40 km de l'axe au bout de piste » (`tests/entry-glide.test.ts`), avant comme après le correctif ; la boucle
  latérale de la finale (`computer.ts` approach, `kB`, `want`) à revoir.
- **L'estimation d'énergie est pessimiste de 1 à 2 km** sur les vols réussis (marge minimale −1,1 à −2,0 km sans que rien ne manque) :
  le seuil de secours à −2,5 km est proche (Le Bourget −2,0 km). Mieux : un modèle de finesse le long d'un profil de vitesse, ou une
  prédiction du plané par simulation courte.
- **`golden.e2e` est périmé depuis le 20 octobre** (2/8 sur main avant ce lot ; entry-glide-edwards 5,5712 contre 5,4940 km, même
  dérive avec l'énergie coupée) : à réenregistrer (`UPDATE=1`) après avoir expliqué chaque dérive, décision de Sam.
- **Kennedy n'est pas revolé** après le correctif (il se posait avant, après un grand détour).
- **L'enregistreur n'a pas d'écran** : ni courbes plan/vol dans la tablette ni export depuis le jeu ; seulement `__bh.camera.entryLog`
  et `entry-log.json` du script.
- **Le reste de la demande du 26 nov.** — « meilleurs PID, meilleur contrôle de vol, meilleur planificateur, meilleur ILS » — n'est
  couvert que pour ce qui faisait échouer les vols ; pas de refonte des lois (guidage d'inclinaison, `glideAlpha`, finale).

## ~~Nice : la moitié basse de la vue d'approche de 04 en sable~~ (relevé le 25 novembre 2026, `waterfront-runways`, kerr-mini) — réglé le même soir (`c3ea0971`) : de l'écume, pas du sable

- **Observé** (`remote-results/20261125-223112-waterfront-runways`, A main `c972b544` et B le correctif `3508b982` pareils ; les
  sondes du soir aussi) : la vue d'approche (1,5 km avant le seuil de 04 sur son axe, 80 m au-dessus) montre l'eau bleue jusqu'à mi-image,
  puis, sous une limite horizontale nette, un fond beige uni — du sable — sur toute la moitié basse. Absent des deux courses de 21 h 19 UTC
  (même code). Non diagnostiqué ; candidats : la surface de la mer (son maillage, sa portée) et la profondeur de Dean sous la caméra
  (le fond vu à travers l'eau), selon l'état de la mer du moment (le vent réel).
- ~~**Piste** : la même vue avec `seaSurfaceOn` coupé, `liteSkip` 1, l'état de la mer imposé (`seaOverride`) ; journaliser
  `seaSurfaceDrawn` et la mer (`WF_LEVERS=1`).~~
- **Cause** (25 nov. 2026, vers 22 h 20 UTC, kerr-mini, `waterfront-runways` `WF_ONLY=nce`, 13 courses sondées) : **pas une régression**
  des fusions du soir — le défaut ne paraît que quand Nice est la **première** vue de mer après le démarrage (`WF_ONLY=nce`, `nce,hkg`) ;
  les courses sans défaut la faisaient en troisième, après LaGuardia et Boston. Le beige est **l'écume du monde** (PLAN-MER-WEBGPU S4,
  `seafft.wgsl foamWorld`) : sa carte de 1 024 m relue sous la vue (`seaFft.texture`, couches 13 et 15) avait 70 % de ses texels au-dessus
  de 0,5 (moyenne 0,69), sa carte de 128 m 0 %, alors que le jacobien relu était normal (moyenne 0,997, minimum 0,92 pour un seuil de
  0,63) : l'écume n'était plus produite, elle était **tenue** — le monde arrêté de l'e2e (`animate: false`, `freeze`) ne la fait jamais
  décroître (6 s de `freeze(false)` : identique). Sa source : la passe d'écume somme le jacobien des cascades **aux mips de l'image
  d'avant** (elle tourne avant les mips de l'image) ; aux premières images de la mer, ces mips sont encore les zéros de la texture — un
  jacobien de 0 par cascade, la surface « repliée » partout, de l'écume sur toute la carte (sa limite, la ligne nette). La carte de 128 m
  lit surtout la mip 0 des longues cascades, calculée. Leviers sans effet (captures `remote-results/…wf-diag*`, `wf-dbg*`, `wf-ssr*`) :
  Dean (`liteSkip` 2³¹), lavage, surface maillée, miroir proche, noyau de la haute mer, imagerie, orthophotos, eau des tuiles, fond et
  déferlement (`tune TUNE_GSKIP` 1024), SSR (4096), cadence d'ombrage à 1 ; `seaFoamWorldOn` coupé l'efface, rallumé il revient.
  Fausse piste notée : le relief IGN z 17 tient la baie à −0,32 m sous la vue (`contactAt`) — ramené à 0 à l'essai, le beige restait.
- **Correctif** (`c3ea0971`, `sea/fft-gpu.ts foamCascades`) : l'écume ne lit que les cascades calculées **dont un encodage a déjà fait les
  mips** (`SeaFft.mipped`) — aucune à la première image, une cascade nouvellement calculée (une descente) une image plus tard. Après :
  carte de 1 024 m 0 %, la vue d'approche bleue jusqu'en bas (2/2 courses, Nice d'abord ;
  `docs/progress/pistes-bord-de-mer-2026-11-25/nce-approche-04-ecume-avant-apres.jpg`). `waterfront-runways` relit désormais les deux
  cartes sous chaque approche et échoue au-delà de 30 % ; test unitaire `tests/sea-foam-cascades.test.ts`. En jeu, le défaut était une
  bouffée d'écume de quelques secondes (décroissance 0,2/s) à la première vue de la mer ou à l'entrée en basse altitude ; non mesuré en vol.

## ~~Nice : des stries régulières sur la baie à l'ouest de l'aéroport, sur main et pas sur 18a6e4dd~~ (relevé le 25 novembre 2026, `waterfront-runways`, kerr-mini) — la plaque réglée (`3508b982`), les stries non reproduites

- **25 nov. 2026, soir — ce qui a été établi** (kerr-mini, sondes sous leviers et A/B ; `docs/progress/pistes-bord-de-mer-2026-11-25/`) :
  - **Les stries ne se reproduisent pas** : 7 courses sur le même code que la course striée (`ec302d0d` : fichiers de rendu, du relief,
    des pistes et du trafic maritime identiques à `c972b544`, sommes SHA-1 comparées sur kerr-mini), dont la même campagne A/B
    (`ab-commit` 18a6e4dd, les quatre aéroports dans le même ordre) : la baie lisse à chaque fois. Le motif de la course striée
    (`nce-stries-25nov-contraste.jpg`, contraste étiré) : des bandes droites, parallèles, une zone bornée ; à l'approche, des arcs
    concentriques. Écartés en régime établi : le champ de houle côtier (`shoreSwellOn` coupé ; six états de mer imposés — vent ou houle,
    0,2 à 1 m, 3,5 à 8 s, du sud, du sud-ouest, de l'est — : du ressac le long des côtes, pas de bandes dans la baie), le maillage de la
    surface de la mer (`seaSurfaceOn` coupé : pareil), le sillage de Kelvin d'un ferry injecté (`renderer.seaWakes`, 180 m à 6–9 m/s au
    sud du bout des pistes : un V étroit, pas le motif). Les entrées qui varient d'une course à l'autre : la météo réelle (le vent → la mer :
    pas de modèle marin ces soirs-là, `source: "wind"`), les navires AIS à 15 km (un de 258 m présent à 22 h 12 UTC), **l'arrivée des
    tuiles fines du relief sous la baie**.
  - **Le relief sous la baie, lui, était faux** : les z 16–17 de l'IGN y tiennent la surface de l'eau à −0,32 … +0,46 m (contactAt sur
    une grille de 416 points en mer : 57 et 40 au-dessus de la mer, 21 et 13 au-dessus de 0,3 m, sur deux courses de main) — et la
    course striée avait justement la baie relevée avant 04L (3,6 / 3,6 / 3,6 / 1,98 m à 50 … 600 m, toutes les reprises suivantes 0,98 / 0).
    Au-dessus de 0,3 m c'est de la terre pour le niveau des pistes (`levelOver`, `9cf0849a`) : **la plaque sombre de 18a6e4dd revient sur
    main** dès que ces tuiles sont là (vue basse, 150 m au-dessus de la baie, A1 et A4 : `nce-baie-plaque-main-correctif.jpg`), avec des
    taches pâles autour ; entre 0 et 0,3 m, un fond à quelques centimètres du niveau moyen sous les vagues. Les stries de la vue d'ensemble
    en sont **probablement** une forme (un fond partiellement relevé, juste au-dessus de la mer, à une étape de l'arrivée des tuiles) —
    **non démontré** : pas reproduites.
- **Réglé** (`3508b982`) au propriétaire du relief — sa préparation, dans le worker de décodage (`tile-decode.ts` op `flatten`) : la
  couverture de la mer d'OpenMapTiles (`waterMask(…, sea = true)`) et `water-flatten.ts clearSeaNoise` — un texel de mer à 0 < h ≤ 1 m
  ramené à la mer (une digue, un quai plus hauts gardés ; le fond gardé ; la marque du relevé gardée). Tous les lecteurs (raster, traceur,
  contact, `groundAt`) le lisent. **Vérifié** (kerr-mini, ABBA main `c972b544` / correctif, même sonde) : la grille 0 / 0 / max 0 sur les
  deux courses du correctif ; la plaque et ses taches disparues, les structures des feux d'approche sur l'eau. Tests `water-flatten`
  (`clearSeaNoise`) et `water-mask` (la couverture de la mer seule). **Non vérifié** : les stries elles-mêmes (non reproduites), le
  témoin Toulon-Hyères (vue J0) et SFO (non relancés : le code ne touche que les hauteurs nationales entre 0 et 1 m en mer — SFO a la baie
  sous la mer), le coût en jeu (hors navigateur : 4,2 ms par tuile z 13 dans le worker ; aucun shader changé). Reste : `WF_LEVERS=1`
  (`waterfront-runways`) journalise l'état de la mer et reprend la vue sans la surface ni la houle, pour la prochaine occurrence ; une
  côte atlantique levée à marée haute (eau à +2–4 m NGF) n'est pas couverte par le seuil de 1 m.

- **Observé** (`remote-results/20261125-211951-waterfront-ab`, midi du 21 juin, vue d'ensemble à 3 km au sud-ouest et 700 m, approche de 04 à
  1,5 km ; `docs/progress/pistes-bord-de-mer-2026-11-25/nce-baie-stries-avant-apres.jpg`, `nce-approche-avant-apres.jpg`) : sur main
  `8355e189`, la baie entre l'embouchure du Var et le bout sud-ouest des pistes porte des rangées de vagues très régulières, contrastées, en
  arcs (un motif plus qu'une houle) ; sur `18a6e4dd`, à la même heure, la même eau est lisse — en partie sous la plaque sombre que le
  niveau des pistes y posait alors. Ni à LaGuardia, ni à Boston, ni à Hong Kong.
- **Cause non établie** : la zone dépasse la plaque de l'ancien niveau (le correctif `9cf0849a` n'est donc pas seul en cause) ; candidats —
  l'eau du jour (surface de la mer, lumière de l'eau lue une fois), un fond à 0 m sous une eau sans bathymétrie (RGE ALTI : la mer à 0) où les
  creux des vagues découvrent le sol. Une course par côté : l'état de la mer peut différer d'une course à l'autre.
- **Piste** : la même vue sur main sous leviers (`liteSkip`, surface de la mer coupée, `__bh.sys.groundBareAt` le long d'une ligne de la baie
  pour le fond), puis bissecter entre `18a6e4dd` et main si le motif tient.

## ~~Hong Kong (VHHH) : les pistes au niveau de la mer, 0–1 m au lieu de ~8,5 m~~ (relevé le 25 novembre 2026, `waterfront-runways`, kerr-mini) — le niveau des pistes réglé (`71c83299`) ; l'île reste au niveau de la mer

- **25 nov. 2026, soir — cause** : le relief global (Terrarium, `s3.amazonaws.com/elevation-tiles-prod`) n'a pas Chek Lap Kok — décodé
  hors du jeu à z 12–14 : −0,67 à +3,2 m sur l'île, la mer à 0 ; la troisième piste (2022) en mer. Le niveau d'une piste du monde est la
  médiane du relief nu sous elle (`world/runways3d.ts measure`, le choix A7 : la publication est un autre datum) : 1 / 0 / 0 m. Le géoïde
  (N ≈ −2…−3 m) est bien retiré (le niveau est au-dessus de la mer) : pas d'erreur de datum. La publication (OurAirports, `elev1/elev2` en
  m au-dessus de la mer) : 7 / 7 / 8–9 m.
- **Réglé au propriétaire du niveau** (`71c83299`, `runwayLevelOf`) : là où la médiane du relief est à la mer (≤ `SEA_DATA_M` 1 m) et la
  publication au moins `SEA_DATA_GAP` (3 m) plus haut, le relief n'a pas le terrain : l'altitude publiée. Nice (publiée 3 m, mesurée
  3–3,6), Schiphol (−3/−4 dans les deux) gardent leur mesure (test `runway-level`). **Vérifié** (kerr-mini, A/B main `c972b544` /
  correctif, `waterfront-runways` `WF_ONLY=nce,hkg`) : Hong Kong 1/0/0 → **9 / 7 / 7 m**, Nice inchangé ; l'approche de 07 montre le bout
  de l'île relevé (`hkg-main-correctif.jpg`).
- **Reste** : la terre de l'île hors des pistes est celle du relief global (0–1,5 m, par endroits la mer) — le niveau ne relève que la
  terre des données au-delà des bandes (`levelOver`) : les pistes à 7–9 m sur une île basse, des bords en talus irréguliers ; la piste
  à peine visible à 1,5 km (l'imagerie floue). Le vrai propriétaire est la source du relief : un relief global plus récent hors des
  pays couverts (Mapterhorn — Copernicus GLO-30 — n'est lu qu'aux États-Unis) ; non fait (hors périmètre). Autre aéroport sur terre
  gagnée non vérifié (Kansai : Terrarium 2,3 … 23 m sous ses pistes, publiées 2–10 m — la règle ne s'y applique pas, non vu en jeu).

- **Mesuré** : les trois pistes 07/25 mesurées par le jeu (`sys.runways()`, `world.measured` 2) à 1,0 / 0,0 / 0,0 m au-dessus de la mer
  (l'aérodrome publie 28 ft, 8,5 m) — sur `18a6e4dd` comme sur main ; le sol de l'île à 0–1,5 m autour, 0 à 300 m de part et d'autre.
  L'approche de 07 à 1,5 km ne montre ni la piste ni ses marques, l'île floue au ras de l'eau
  (`docs/progress/pistes-bord-de-mer-2026-11-25/hkg-{approche,ensemble}-avant-apres.jpg`).
- **Cause supposée** : le relief global sous Chek Lap Kok (terre gagnée sur la mer, 1998 ; la troisième piste, 2022) à la mer dans les
  données ; le niveau mesuré lit ce relief. Non vérifié dans les tuiles.
- **Piste** : prendre l'altitude publiée (OurAirports `elevation_ft`) quand la mesure tombe à ≤ 1 m sur une île gagnée sur la mer ; la terre
  de l'aérodrome relevée à ce niveau (son contour, pas seulement la bande).

## Le matériau du sol raster (`earth lite (raster)`) +0,5 ms rue de Rivoli depuis le 25 novembre : trois lots, aucun correctif bon marché (bissecté le 26 novembre 2026, `paris-routes-cost`, kerr-mini)

- **Relevé** : la campagne du 25 nov. (GRAPHICS-PIPELINE « Le coût net de la journée ») donnait la passe +0,9–1,0 ms rue de Rivoli,
  +0,25–0,7 ailleurs, sous le gain net ; ni la marche des routes ni la garde des feux d'approche.
- **Bissecté** (A B B A, épinglé 0,75, médiane par passe, A/A ≤ 0,1 ms rue de Rivoli) : **`3d3c4e3f`** (lot « coût de Paris » : l'eau
  lue une fois, portée dans les drapeaux de l'enregistrement — `earth lite: light` −2,5 en échange) **+0,52** ; **`1d702c49`** (défauts
  de routes 1 : carrefours, trottoirs, ombres de Paris) **+0,29** ; ~+0,5 parmi `77cb9902`, `17d13083`, `f4f246d7`, `5f76368f`,
  `8c21bb46`, non séparés ; les lots suivants en reprennent 0,45 : **main (`c1519dac`) +0,5 rue de Rivoli, −0,2 au Pont de Grenelle**
  contre `18a6e4dd`. Pont de Grenelle au bruit à chaque pas.
- **Essayé** : l'eau empaquetée en un entier avant le matériau (un registre au lieu de deux) — aucun gain (+0,16, au bruit), retiré.
- **Reste ouvert** : séparer les cinq lots du soir si un plafond de 0,5 ms le justifie (règle 1 : non engagé). Chiffres et dossiers :
  GRAPHICS-PIPELINE « Liseré des couronnes devant le sol ; la hausse du matériau du 25 novembre bissectée ».

## La vue de conducteur sur le tablier de Millau regarde un pylône (relevé le 25 novembre 2026, `bridges-notable`, kerr-mini)

- **Observé** (`remote-results/20261125-211447-millau-ab`, 8 courses, `18a6e4dd` et `8355e189` pareils ;
  `docs/progress/perf-journee-2026-11-25/millau-tablier-avant-apres-mini.jpg`) : la vue « deck-millau-low » est posée sur l'axe du tablier
  (150 m avant son milieu, 6 m au-dessus, visée 200 m plus loin) — or les pylônes de Millau se dressent sur cet axe, entre les deux chaussées :
  un pylône remplit la moitié de l'image. Le temps GPU de cette vue (p50 31–38 ms, étendue A/A 3,3 à 6,8 ms) mesure donc surtout un mur
  proche ; c'est la vue dont la campagne du jour lisait +1,8 / +5,8 ms (bruit, remesuré seul : −0,4 ms).
- **Cause** : `bridges-notable.e2e.test.ts` place la caméra par `deckProfile` (`centre`, `axisDeg`) sans décalage latéral.
- **Piste** : poser la vue sur une chaussée (≈ 6–8 m à droite de l'axe) et viser le long d'elle ; la vue change alors de nature — ses
  temps ne se comparent plus aux précédents (nouvelle référence A/A à prendre).

## ~~L'eau de la baie de San Francisco verte émeraude près de l'approche de 28L : ce n'est pas de l'eau pour le rendu~~ (relevé le 25 novembre 2026, `als-sfo-28l-day-close.jpg`) — réglé le 26 (`9cf0849a`, branche des ponts) : c'était le niveau de la piste étendu sur la baie

- **25 nov. 2026, vérifié ailleurs** (kerr-mini, `waterfront-runways.e2e`, `18a6e4dd` contre main `8355e189`) : à LaGuardia, Boston Logan et
  Nice, l'eau au-delà des bouts et le long des pistes revenue à 0 m (avant : relevée au niveau de la piste, 1,2–5,1 m — des plaques sombres
  sur l'eau), les bandes à leur niveau, la terre des données gardée (`docs/progress/pistes-bord-de-mer-2026-11-25/`). Restent deux constats
  à part : les stries de la baie de Nice et les pistes de Hong Kong au niveau de la mer (ci-dessus).

- **Constat** (ce Mac, sonde `zz-water-colour` sous leviers, `docs/progress/etiquettes-als-2026-11-25/baie-sfo-eau-leviers.jpg`) : vue
  à 10 m au-dessus de la baie, 450 m avant 28L, l'eau proche sRGB ~(31–55, 64–74, 22–41), émeraude. Elle **ne change pas** avec
  l'eau claire forcée (`renderer.tune` `TUNE_GSKIP` 1024 : la couleur du corps de `seaWaterOf` remplacée par celle de l'océan clair),
  **ni sans l'eau** (`liteSkip` 1, `groundSpecular` vrai pour que le bit passe) ; elle **change sans l'imagerie** (`liteSkip` 128 :
  gris-vert). Ces pixels sont donc dessinés comme du **sol**, couverts de la photo NAIP de l'eau turbide de la baie.
- **Cause** : le sol de contact y est à −29,3 à −29,9 m ellipsoïdaux, soit **+2,4 à +3,0 m au-dessus de la mer** (géoïde −32,29 m) —
  le relief USGS 3DEP « hydro-aplati », ses plans d'eau posés à la cote de l'eau au relevé, au-dessus du niveau moyen qu'en déduit le
  géoïde —, au-dessus du seuil de `liteWater` (le relief au-dessus de la mer : de la terre). À 800 m et plus, le sol est à la mer
  (−32,29) : de l'eau, et sa couleur y est celle du corps (`day.png` à 25 m : sRGB (91, 90, 52), kaki).
- **La couleur du corps elle-même est déjà celle d'une eau turbide** (`seaWaterOf`, Kd490 de la baie 0,69–1,3 m⁻¹ — ESA OC-CCI) :
  réflectance (0,067 ; 0,066 ; 0,037) à 0,69 (kaki), (0,10 ; 0,068 ; 0,035) à 1,3 (brun) ; Doxaran et al. 2002 (Remote Sensing of
  Environment 81, la Gironde) : les eaux très chargées, R(rouge) ≈ R(vert) > R(bleu). Non modifiée faute de défaut établi.
- **Piste** (au lot de l'eau — l'agent des ponts y travaille, `liteWater`) : tenir pour de l'eau un pixel sous le polygone d'eau d'OSM
  (« ocean » d'OpenMapTiles) même si le relief y dépasse la mer de quelques mètres, ou reconnaître les plans d'eau hydro-aplatis du
  relief (une étendue plate à moins de ~3 m de la mer).
- **25 nov. — la vraie cause, réglée** (ce Mac M1 Max, e2e de diagnostic non versionné) : les **données** sous la baie sont à
  **−0,3 à −1,5 m** (au-dessous de la mer, `earthTiles.heightAt`, nu) ; le **contact** à **+2,3 à +3,1 m** jusqu'à 600 m avant le seuil,
  puis la mer au-delà de 700 m : c'est le **niveau de la piste** (28L, 3,1 m) — `runwayGrade`/`gradeAt` amène le relief au niveau de la
  piste sur sa bande et **300 m au-delà de ses extrémités, adouci sur 600 m**, et 100 m sur ses côtés : à SFO le seuil est au rivage,
  ce niveau couvrait la baie ; `liteWater` tient tout ce qui est nivelé pour de la terre (`water × (1 − lvl)`). Ni le 3DEP hydro-aplati,
  ni le polygone d'OSM (présent : `ocean` dans la tuile z 14). **Correction** au propriétaire — le nivellement des pistes
  (`game/runway-grade.ts` `Grade.past`/`levelOver`, son jumeau WGSL `runwayGrade`/`runwayLevelOver`) : **hors de la bande revêtue d'une
  piste réelle** (au-delà de ses extrémités, de ses côtés, fondu sur 30 m), **le niveau ne relève que la terre des données** (0 … 0,3 m
  au-dessus de la mer et plus) ; l'eau garde le sien. Une seule règle pour le dessin (`earthHeightExactG`/`StepG`, l'eau du raster et
  du tracé) et le contact (`terrain.ts earthHeightSampler`, les pieds du décor) : un appareil au-dessus de la baie est au-dessus de l'eau.
  Les pistes inventées (sans le drapeau des pistes réelles) gardent leur remblai sur la mer. **Vérifié** (ce Mac M1 Max) : sur l'axe de
  28L, contact **0,00 MSL de 200 à 1 000 m avant le seuil** (avant : 3,10 → 0,96) et 150–300 m à côté (avant 2,3) ; le terrain de SFO
  inchangé (3,0–3,1 m, 500 et 1 500 m le long de la piste, 250 m à côté) ; la baie dessinée en eau (`baie-sfo-28l-avant.jpg` →
  `baie-sfo-28l-apres.jpg`, même vue que la sonde de l'agent du trafic ; `sfo-terrain-apres.jpg`) ; **Toulon-Hyères** : la même vue
  du bout de piste de LFTH avant/après identique (`hyeres-piste-avant.jpg`, `hyeres-piste-apres.jpg`), le contact sur une grille de
  16 × 11 points autour des pistes inchangé hors de quelques cellules de salins à 0–0,3 m (relevées avant de 0,4–0,8 m, laissées à
  leur niveau). Tests `runway-parity.test.ts` (la parité CPU recalculée, la baie non relevée, la bande et la terre relevées, une piste
  inventée gardée). **Non vérifié** : la parité GPU (`ellipsoid.e2e`, non relancé), le coût (attendu nul), d'autres aéroports en bord
  d'eau (LaGuardia, Boston, Nice, Hong Kong).

## ~~Au parking de SFO, la finition du sol à 27 ms : l'air marché à chaque pixel~~ (relevé le 24 novembre 2026, e2e `traffic-runways` `TRW_COST=1`) — réglé le 25 novembre 2026 (branche d'agent)

- **Mesuré** (kerr-mini, `20261124-214324-trw-cost` puis `20261125-040312-tc-amp`, e2e `traffic-cost`) : `earth lite: finishing` 23–27 ms
  au parking G de SFO, 2 ms en courte finale ; couper l'air et les nuages sur la surface (`liteSkip` 2048) y rend **−22 ms de GPU p50**.
- **Cause** : l'œil à 33 m au-dessus de la mer, soit +0,9 m au-dessus de l'ellipsoïde (géoïde −32 m), le sol 30 m plus bas ; les colonnes de
  la table aérienne s'arrêtaient à h = 0, des dizaines de fois avant le sol, `apCovers` les refusait : chaque pixel marchait son air.
- **Réglé** : la colonne s'arrête au niveau de la mer sous la caméra moins 10 m (`trace.wgsl` `aerial`, `geoidN`). Mesure et images :
  GRAPHICS-PIPELINE « PERF — le trafic réel ».

## Le trafic réel : l'A320 gréé proche coûte encore ~6 ms d'ombrage ; « ses ombres au sol étirées et floues » — la photo (relevé le 25 novembre 2026, e2e `traffic-cost`, kerr-mini)

- **Mesuré** (`20261125-040312-tc-amp`, passe amplifiée ×6) : la passe d'ombrage de l'appareil 7–9,5 ms par image, dont 6–8 pour les A320
  gréés à moins d'1 km ; la moitié la géométrie (106 000 triangles), la moitié l'ombrage des pixels. Réglé le 25 nov. : l'A320 loin dessiné
  simple (`renderer.trafficRigShare`), les niveaux de détail du trafic (`ship.lodPx`, l'A320 gréé : 107 449 → 66 153 triangles à 4 cm).
- **Reste** : l'ombrage des pixels (le `fs` unique de l'appareil, toutes les branches de tous les engins) — un `fs` propre aux avions de
  ligne serait le levier.
- **Les « ombres étirées et floues » au parking (`parking-apres.jpg`) : pas les nôtres — diagnostiqué le 25 nov. 2026** (ce Mac, e2e
  `traffic-cost` `TC_LOOKS=looks TC_LOOKS_ONLY=1`, captures sous leviers, `docs/progress/perf-trafic-2026-11-25/parking-leviers-planche.jpg`,
  `parking-dessus-leviers-planche.jpg`) : elles restent sans les ombres du trafic (`ship.trafficCast` false), sans l'ombre des appareils
  sur le sol (`liteSkip` 2097152) et sans les appareils (`debugSkipShip`) ; elles **disparaissent sans l'imagerie** (`liteSkip` 128) — ce
  sont les avions, passerelles et leurs ombres **photographiés** dans l'orthophoto NAIP de l'aire de trafic, plaqués à plat et vus rasants
  (étirés) à sa résolution (floue). Nos ombres (seconde moitié de la carte) sont nettes, attachées aux roues, du bon côté. ~~**Piste** (hors
  de ce lot : le matériau des surfaces, `scenerySurface`, domaine de l'agent des routes) : sur les pavés d'aérodrome (polygones `aeroway`
  d'OpenMapTiles, genre 5, aujourd'hui de la même couleur que les places piétonnes), garder le matériau de pavage et seulement ~25 % de
  la photo près — comme la chaussée relevée (`SC_SURVEY_ROAD`, `photoSurface`) —, une couleur ou un drapeau propre aux aires d'aérodrome
  pour les distinguer des places (dont la photo est le détail).~~
  **Réglé le 25 nov. 2026 (`093fdaa3`)** : les aires de trafic (`aeroway` classe `apron`) ont leur couleur, un béton
  (`scenery-geometry.ts APRON_COLOUR`, `pavedAreaColour`) ; le matériau les reconnaît (`SC_APRON`) et n'y garde que 25 % de la photo près,
  la photo entière revenue de 1,8 à 2,5 km et de 1,4 à 2 m par pixel (pas d'anneau). Places piétonnes, pistes, voies de circulation et
  hélistations gardent la couleur et la photo d'avant (test `tests/apron-paving.test.ts` ; non revu à l'œil). Vu sur kerr-mini (A/B A B B A
  contre `280a4600`, `traffic-cost` parked et parked-above, `docs/progress/perf-trafic-2026-11-25/parking-aire-{avant,apres}.jpg`,
  `parking-dessus-aire-{avant,apres}.jpg`) : les avions, passerelles et ombres photographiés près des portes partis, le béton porte
  l'ombre du terminal. Restent : les passerelles photographiées encore devinées à 25 % le long du terminal ; une tache étirée au milieu
  de la vue basse et une au premier plan, hors du polygone de l'aire (voie de circulation ou rien : non identifié).

## La ligne sombre pointillée et l'eau verte de la baie de San Francisco en courte finale : le réel, pas un défaut (relevé le 25 novembre 2026, `finale-apres.jpg`, diagnostiqué le même jour)

- **25 nov. 2026, plus tard** : les structures de la rampe sont maintenant en 3D (`src/world/approach-lights.ts`, aux extrémités dotées d'un ILS ; e2e `approach-lights`, `docs/progress/etiquettes-als-2026-11-25/als-sfo-28l-*.jpg`). Leurs feux de nuit sur les têtes depuis (`runwayPave`). Reste : l'ALSF entier partout (un MALSR plus court non distingué).
- **La ligne** (ce Mac, e2e `traffic-cost` `final-above`, `docs/progress/perf-trafic-2026-11-25/finale-dessus-leviers-planche.jpg`) :
  ni une ombre (elle reste sans les appareils, sans leurs ombres), ni une couture de polygone. Sans l'imagerie, une ligne claire **avec ses
  barres transversales** — la rampe d'approche de 28L/28R sur pilotis dans la baie, cartographiée dans OpenStreetMap (transport, jetée)
  et dessinée par la marche des routes (elle disparaît avec `liteSkip` 2²⁷) ; avec l'imagerie, ses pylônes et leurs ombres
  **photographiés** (NAIP) en tirets sombres — qui restent sans la marche des routes. C'est la vraie structure de SFO. **Piste** : la
  rampe d'approche en objets 3D (pylônes, feux, comme `runways3d` fait les feux de piste) — un chantier de contenu, pas un correctif.
- **L'eau verte** : Kd490 de la baie 0,69 m⁻¹ (ESA OC-CCI, l'octet 162 de `assets/earth/water-kd490.png`) — eau turbide, son corps
  brun-vert ; avec l'imagerie, la photo NAIP de cette eau sous la surface (`under`), sans l'imagerie la couleur sarcelle du polygone d'eau ;
  le côté gauche, plus scintillant, est le reflet du ciel sous l'angle de vue. Aucune frontière nette, aucun « bloc » dans les captures
  sous leviers. Non changé.

## Le sol du Luxembourg (et d'Arlon) posé au niveau de la mer par la source IGN (relevé le 25 novembre 2026, analyse PLAN-LUXEMBOURG-AAA)

- **Constat** (ce Mac, 25/11, code du jeu exécuté sous Bun, pas vu en jeu) : `IGN.heights` sur Luxembourg-Ville rend une grille
  **entièrement à 0,0 m** à z 12, 14 et 16 (65 536 échantillons ; le sol réel y est à 237–310 m). Sur une grille de tuiles z 13 de
  49,40–50,25 N × 5,65–6,61 E, le WMS-R RGE ALTI répond 0,0 m exact sur 117 tuiles et en partie sur 56 (de Luxembourg-Ville à
  Ettelbruck, et Arlon en Belgique) ; de vraies valeurs au sud (marge du RGE ALTI) ; rien au nord (Terrarium). Carte :
  [progress/luxembourg/relief-ign-sur-luxembourg-2026-11-25.png](progress/luxembourg/relief-ign-sur-luxembourg-2026-11-25.png).
- **Cause (lecture du code)** : la terre de la source IGN est un rectangle (`ORTHO_BOX`, `holds: () => true`, `earth-tiles.ts:160,848`)
  placé avant Mapterhorn dans `NATIONAL` ; `ignGrid` (`earth-tiles.ts:681`) ne rejette que `< −100` ou `> 9000`, et le RGE ALTI remplit
  de 0 une partie de son emprise hors de France. Le même rectangle barre Overture dans la scène proche et y affiche le crédit IGN.
- **Piste** : [PLAN-LUXEMBOURG-AAA](PLAN-LUXEMBOURG-AAA.md) LU-0 — l'IGN sur le contour de la France seulement, une grille tout à 0,0
  refusée ; Mapterhorn (0,5–1 m) prend alors le Luxembourg, la Belgique et les autres voisins du rectangle. L'étendue des 0 hors du
  Luxembourg n'est pas cartographiée.

## ~~Pont de Cheviré (Nantes) : tablier à 25 m au-dessus de la Loire au lieu de ~55 m, en morceaux~~ (relevé le 24 novembre 2026, campagne e2e 2, `bridges-notable`) — réglé le 25 novembre 2026 (`924b34ea`, `6f1fdcd2`, `629aedc0`)

- **Constat** (kerr-mini, `20261124-181051-c2-bridges-notable-3`, capture `chevire.png`) : vu de 900 m à l'est, le viaduc traverse la Loire
  presque à plat, ~10–15 m au-dessus de l'eau ; sa plus grande pièce de tablier (copie CPU du décor) culmine à **25,2 m au-dessus de la mer**
  (le pont réel : 52 m de tirant d'air). Le tablier est en **4 pièces** dans la boîte de 500 × 1 700 m ; sur la ligne médiane de la plus
  grande, des marches de **1,5 à 11 m** entre tranches de tabliers voisins (47,1972 N, 1,6147 O). Une bande claire sur l'eau sous le tablier.
- **Cause (lecture du code)** : un pont des cellules « rue » (BD TOPO) n'a pas de hauteur de tablier, seulement un **tirant d'air minimal**
  (`street-cells.ts` : 5,5 m, codé en dm sur un octet, ≤ 25,5 m) au-dessus du sol aux culées, borné par la pente maximale (5 % pour ≥ 14 m de
  large) ; un long viaduc découpé en plusieurs tronçons donne plusieurs tabliers aux bouts non raccordés en hauteur.
- **Piste** : la cote Z des tronçons BD TOPO (géométrie 3D) comme hauteur de tablier dans la préparation des cellules, ou une entrée au
  catalogue des ponts remarquables (`bridge-catalogue.ts`, famille poutre à ajouter) ; raccorder en hauteur les bouts de tabliers voisins.
- **Causes trouvées (25 nov.)** : (1) les tuiles vectorielles BD TOPO du jeu sont 2D (leurs propriétés nomment la méthode altimétrique, jamais
  la cote) ; (2) les « 4 morceaux » : chaque cellule z 15 lit sa propre tuile BD TOPO, découpée avec une marge — le même tronçon s'y arrête
  ~30 m au-delà du bord ou en deçà, jamais à moins de 1 m de l'autre cellule (`JUNCTION_M`) : pas de chaînage ; de même aux bords z 14
  (`joinBridgeHalves` à 3 m) ; (3) la boîte de mesure de l'e2e, autour du point de Wikipédia, était 330 m à l'ouest du vrai axe.
- **Correction** : la BD TOPO 3D par le WFS de la Géoplateforme (une requête par tuile z 14 à pont, `bdtopo.ts bdtopoDecksUrl`), cellules
  « rue » au **format 6** (hauteur relevée par point d'axe, tirant sur deux octets), profil du tablier sur le relevé (`measured`, raccord
  aux culées ≤ 4 %) jusque dans la couche lointaine ; chaînage des recouvrements/trous au bord des cellules (`chainBridges`) et des tuiles
  (`spliceOpenHalves`) ; culées jointives fusionnées, bretelles posées sur le tablier rejoint (`joinDeckPieces`) ; chaussées jumelles
  nivelées à la moyenne de leurs relevés où elles se recouvrent (`levelTwinDecks`). Hors relevé (étranger) : tirant par la largeur d'eau
  franchie (`ruleClearance`, ≤ 45 m) ; pas d'entrée de catalogue nécessaire pour Cheviré.
- **Preuves** : `tests/bridge-heights.test.ts` (données réelles sur disque : deux tabliers de 1 683 / 1 674 m, crête 60,5 / 60,6 m ; témoins
  positifs : l'ancien chaînage donnait cinq morceaux de 227–1 059 m). A/B e2e sur kerr-mini (`remote-results/20261124-221208-ponts-ab-notable`,
  A = `18a6e4dd`, B = `698dbd22`) : crête **25,2 → 60,6 m** au-dessus de la mer, plus grande pièce **1 043 → 1 651 m**, marches > 25 cm sur
  l'axe **25 (11,1 m au plus) → 2 (0,41 m au plus, entre les deux chaussées jumelles — nivelées depuis par `629aedc0`)** ; GPU de la vue
  p50/p95 47,2/52,5 → 44,2/47,1 ms. Captures `docs/progress/ponts-2026-11-25/chevire-{avant,apres}.jpg`.
- **Vérifié après tous les correctifs** (kerr-mini, 25 nov. ~00:05 UTC, `629aedc0`+, `remote-results/20261125-000142-ponts-after-2`) :
  e2e Cheviré **réussi** — crête 60,4 m, plus grande pièce 1 651 m, ligne de conduite sur la travée droite 1 100 m sans marche (0,071 m au
  plus), sans trou, appui 0 cm ; `streetMissing` 0. Capture `chevire-apres-final.jpg`.
- ~~**Reste** : la bande claire sur l'eau sous le tablier (visible avant et après) ; **Grenelle** : à la bretelle de l'île aux Cygnes
  (48,8503 N), le tablier de la bretelle (descendant à 35,2 m) et celui du pont (37,5 m) se recouvrent à leur fourche : 0,43–0,54 m sur trois
  échantillons de l'axe (e2e `bridges-notable` en échec sur ce seul point ; avant, sans relevé, les deux étaient plats au tirant) ;~~
  **Grenelle réglé le 25 nov. (`cbbd1eb0`)** : le tronçon BD TOPO du pont tournait de 56° vers la bretelle de l'île à la coupure de tuile ;
  une jointure de plus de 40° termine désormais la chaîne (`BRIDGE_FORK_DEG`), un bout fermé rejoint dans l'axe le bout ouvert de l'autre
  moitié (`joinDeckPieces`) : le pont droit d'un tablier, la bretelle une branche posée dessus. e2e `bridges-notable` **7/7** sur kerr-mini
  (`remote-results/20261125-044442-ponts-d-notable` : Grenelle sans marche, 0,13 m au plus). **Bande claire et taches sombres sous Cheviré :
  voir l'entrée « L'eau sous Cheviré » ci-dessous.** Reste : à froid, la préparation des cellules attend une requête WFS
  de plus (29 cellules encore en préparation à la prise de vue côté B) ; Bay Bridge, Øresund etc. à l'étranger : tirant par règle.

## ~~Le ciel de la baie de San Francisco : une ville et son sol à l'envers au-dessus d'un navire suivi~~ (relevé le 24 novembre 2026, e2e `traffic-free-camera`) — réglé le 25 novembre 2026 (`9f850c5a`)

- **Constat** : derrière un chalutier inventé suivi en vue « poursuite », le haut de l'image rempli de rues, de maisons et de réverbères
  pendus à l'envers ; sur l'eau, de grandes taches sombres à bords droits.
- **Antérieur au lot des routes** : la même vue (même temps simulé, même navire) avec les sources du lot retirées sur `main` la montre
  (`docs/progress/sf-ciel-inverse-2026-11-25/sans-mon-lot.jpg`), comme l'essai de `18a6e4dd` (`18a6e4dd-tfc-haut.jpg`).
- **Cause** : la vie de la mer (`game/seasim.ts`) vérifie ses routes sur le masque des océans (~8 km le pixel) : un chalutier naviguait
  sur la rive de la lagune de Brisbane, et la vue 76 m derrière lui, 17 m au-dessus de la mer, était 19 à 28 m **sous le sol** (avec ou
  sans tuiles) : la ville et son sol vus par-dessous. Les taches sombres de cette vue : le sol du rivage vu au ras de la mer à travers
  laquelle la caméra était (pas examinées sous Cheviré ni à Grenelle — l'agent des ponts).
- **Correction** : la vue « poursuite » jamais sous le sol du monde (`aboveEarthGround`, 2,5 m) ; un navire inventé dont le sol est à
  plus de 2 m au-dessus de la mer n'est pas dessiné (`simShipOnLand`). e2e `sf-ship-sky` (nouveau) : hauteur de la vue sur son sol
  −27,5 m (sans tuiles) et −19,1 m (tuiles) sans la correction, +2,5 m avec ; la vue d'ensemble à 1,2 km au-dessus de son sol
  (témoin négatif) ; test `view-ship-ground.test.ts`. Après : `apres-tfc.jpg` (un voilier en mer, son sillage).

## ~~Des colonnes étirées sur le sol d'une rue de Paris, à côté d'une voiture garée~~ (relevé le 25 novembre 2026, `rue-paris-apres.jpg`) — réglé le même jour (`2813d883`, `cd789643`)

- **Cause** : une face dressée dans le maillage du relief (une bordure, un muret : la colonne x 0,93 de la vue, distances 8,12–8,19 m
  sur 7 % de la hauteur de l'image — e2e `paris-street-shadows`) là où le relief lisse ne l'est pas : la photographie, la marche des
  routes, leur matériau et les scans de détail y sont lus d'en haut, chaque pixel une ligne d'eux — des colonnes.
- **Correction** : sur la face d'une marche (normale de l'image de profondeur raide, relief lisse non) la photographie lue par une
  empreinte d'un mètre au moins, ni le détail du revêtement ni les scans de détail posés d'en haut, la couleur unie de la surface
  gardée (test `lite-sun-gate.test.ts`). Vu sur ce Mac (kerr-mini éteint), même vue : `docs/progress/sf-ciel-inverse-2026-11-25/rue-paris-colonnes-{avant,apres}.jpg`.

## Ponts et routes, campagne e2e 2 : à revoir à l'œil (relevé le 24 novembre 2026, `bridges`, `bridges-notable`, kerr-mini)

- **Golden Gate depuis Battery Spencer** (`golden-gate-1km.png`) : derrière les arbres, à gauche, devant la tour nord, des blocs gris en
  escalier (imposteurs lointains ou couche lointaine ?) masquent une partie de la tour. **Diagnostic partiel (25 nov., kerr-mini, captures
  `docs/progress/ponts-2026-11-25/golden-gate-1km-diag-*.jpg`)** : ce ne sont ni les arbres de la matière raster (`liteSkip` 64 : les arbres
  disparaissent, les blocs restent), ni les imposteurs (`treeImpostorsOn` false), ni la géométrie des arbres proches, ni la couche lointaine
  des bâtiments ; la vue de coût du traceur (`costView` 1) les montre sans travail de rayon (pixels du raster, silhouette en escalier dans la
  visibilité elle-même) et `liteSkip` 1024 (shadeLite seul) les montre hors de `shadeLite` : une surface raster ombrée par une autre passe
  (`shadeWater` probable : de l'eau dessinée au-dessus de la colline ?). **Réglé le 25 nov. (`05a44c32`)** : `surfaceAt` y lisait « tree »,
  sol 0, plus proche 80–107 m, alpha 0 — le **proxy de couronne d'un arbre devant le ciel** ; `rasterLiteTakes` refusait un pixel sans sol,
  il allait au noyau des rayons, dont les arbres ont été retirés avec J9 le 24 nov. (blocs couleur de ciel, au pas d'ombrage). Désormais
  pris par `shadeLite`, qui cherche la couronne jusqu'à 60 m au-delà du proxy et laisse un raté à la reconstruction. Vu sur kerr-mini
  (`docs/progress/ponts-2026-11-25/golden-gate-1km-apres-arbres.jpg`, e2e `bridges` 7/7, GPU de la vue 47,2 / 51,3 ms). Test
  `tests/raster-sky-trees.test.ts`. Reste : quelques points sombres au bord des couronnes (pixels ratés laissés à la reconstruction) —
  essayé le 25 nov. (`beb2615e`, **repris par `9f22bb29`**) : ces pixels tracés d'abord par la passe des rayons (`main`), `shadeLite`
  n'y dessinant que la couronne rencontrée — les points sombres partis, mais `main` y dessinait ses propres couronnes tracées, pâles :
  un halo clair au bord des couronnes, pire (ce Mac, `bridges`, Battery Spencer, `golden-gate-1km-couronnes-apres.jpg`). ~~**Non réglé** ;
  piste : au raté, le ciel lu dans la sonde (`skyMirror`) écrit par `shadeLite` lui-même.~~ **Réglé le 25 nov. 2026 (`280a4600`)** :
  au raté, `shadeLite` marque le pixel `RASTER_SKY` ; la passe de finition (`shadeLiteFinish`) le remplit d'après ses voisins (2 px) — une
  structure du raster la plus proche (tour, bâtiment) lui prête sa couleur, le ciel (rien de dessiné) : le ciel lui-même, l'air et les
  nuages jusqu'au bout de l'air (`liteFinish`, comme `skyFill`) ; seulement des arbres autour (trou entre les feuilles, autre couronne
  derrière) ou la Terre derrière : laissé à la reconstruction comme avant. Le ciel partout (premier essai, ce Mac) traçait un liseré bleu
  devant la tour nord et entre couronnes superposées : retiré. Vu sur kerr-mini (A/B A B B A contre `38c5ba52`,
  `golden-gate-1km-couronnes-ciel-{avant,apres}.jpg`, `…-zoom-avant-apres.jpg`) : les points sombres partis au bord des couronnes devant
  le ciel ; forêt des Maures vue de 60 m (témoin, aucun ciel derrière) inchangée (écart A/B 0,40 % contre A/A 0,93 %,
  `maures-canopee-temoin-avant-apres.jpg`). ~~Reste : quelques points sombres là où une couronne passe devant une autre sans ciel à 2 px~~
  — **réglé le 25 nov. 2026, nuit (`7f37c7c1`)** : sans ciel ni structure à 2 px, la passe de finition emprunte la surface d'une couronne
  que `shadeLite` a ombrée à 2 px dans cette image (`liteOut` : couleur et distance) — d'abord celle d'un autre arbre (la couronne plus
  lointaine que le raté découvre), la plus proche, puis la plus lointaine ; sinon la sienne (le trou refermé) — et la finit le long du
  rayon du pixel (air, nuages) : le même ombrage que les couronnes, pas de halo ; un voisin déjà rempli par cette passe (sa distance dans
  `moments` n'est plus celle de son `liteOut`) ne prête jamais. kerr-mini, A B B A contre `f90f66f5` : la rangée de points entre deux
  couronnes devant la tour sud partie (`golden-gate-1km-couronnes-sur-couronnes-zoom-avant-apres.jpg`), coût dans le bruit (GRAPHICS-PIPELINE).
  Au bord, le ciel propre sans le flou des suspentes que la reconstruction y étalait. **Reste, autre cas** : une couronne manquée devant
  une autre couronne **avec le sol derrière** (indice > 0) est ombrée comme le sol — un liseré orange pointillé le long des couronnes
  devant la pente à Battery Spencer, avant comme après ; non traité (le rayon n'y cherche que son propre arbre). **Cause établie et
  correctif exact mesuré, non retenu (26 nov. 2026, nuit, branche de l'agent, kerr-mini)** : le proxy de l'arbre A (son id gagne la
  profondeur du raster) cache la couronne de l'arbre B juste derrière sa marge ; le rayon de `shadeLite` manque la couronne de A et ombre
  le sol (indice > 0) — B n'est jamais cherché. (1) Chercher l'arbre B à 2 px (`treeAbout`, son proxy avant le sol) et marcher sa couronne
  dans le même appel de `sceneryTreeLite` (boucle de longueur dynamique, un seul exemplaire inliné, 8,1 k lignes, budget tenu) : le liseré
  disparaît (`docs/progress/ponts-2026-11-25/golden-gate-1km-lisere-marche-zoom-avant-apres.jpg`), la canopée des Maures plus dense
  (`landes-lisiere-temoin-marche-avant-apres.jpg` pour le témoin des Landes) — mais `earth lite (raster)` **+1,7 ms** à Battery Spencer,
  **+4,3** aux Maures, **+2,7** aux Landes (A/A 0,01–0,03) et +3 ms rue de Rivoli (les arbres de rue). (2) Recherche réduite (8 voisins,
  une lecture, avant 300 m) : +1,5 / +2,2 / +1,6. (3) La même boucle présente mais jamais prise : **+1,5 / +1,6 / +1,5** — le coût est
  celui de la présence du code (allocation de registres d'Apple), pas du travail. (4) Emprunter dans `shadeLiteFinish` la couronne d'un
  autre arbre ombrée à 2 px (comme entre couronnes) : `earth lite: finishing` +0,3 / +1,1 / +0,7 ms (5 × 5) ou +0,14 / +0,45 / +0,31
  (8 voisins), matériau inchangé — **mais le liseré reste** (`golden-gate-1km-lisere-emprunt-zoom-avant-apres.jpg` ; cause du refus non
  établie : voisins rejetés par l'un des tests — couronne touchée, ombrée cette image, distance propre — non sondé). Les points bleu-gris
  le long du cyprès sont le même cas devant l'eau (`shadeWater`, `shadeWaterFinish`), hors de (4). Tout retiré ; GRAPHICS-PIPELINE
  « Liseré des couronnes devant le sol » a les chiffres. ~~**Reste ouvert** : pour Sam — (1) au prix mesuré, ou une sonde du refus de (4).~~
  **Réglé le 26 nov. 2026, matin (décision de Sam : l'emprunt, pas la marche)** : la sonde a montré le refus — un proxy d'arbre n'écrit
  que g et b de la visibilité, son alpha garde le code du sol, et (4) n'acceptait qu'un alpha de code 0. Le test prend désormais un code
  sous celui des structures ; l'emprunt sert aussi l'eau (`shadeWaterFinish`), pour un proxy à moins de 500 m. Vu sur kerr-mini (A B B A
  contre `c1519dac`) : liseré orange et points bleu-gris partis (`golden-gate-1km-lisere-emprunt-regle-zoom-avant-apres.jpg`), Maures et
  Landes inchangées ; matériau + finitions +0,13 / +0,41 / +0,33 ms (Battery Spencer, Maures, Landes ; GRAPHICS-PIPELINE « Liseré des
  couronnes devant le sol et l'eau »).
- **Golden Gate, câble porteur en ruban plat depuis le tablier** (`golden-gate-tablier.jpg`) — **réglé le 25 nov. (`698dbd22`)** : le câble
  était ouvert le long du haut du repère ; il l'est désormais en travers de sa ligne et de la vue, sa distance celle du devant d'un cylindre
  (normale ronde rebâtie par `rasterNormal`). Vu sur kerr-mini (`golden-gate-deck-low-{avant,apres}.jpg`) ; scintillement à 30 km inchangé
  (A/B de l'e2e : réussi des deux côtés). Reste un liseré clair au bord du câble (la normale non rebâtie sur ses pixels de bord) — **réglé le 25 nov. (`acf90972`)** : `rasterNormal` prend le voisin de l'autre côté quand celui d'un côté est hors de la surface (`golden-gate-deck-low-lisere-apres.jpg`).
- **Rues de Paris** (`paris-wet-street-dry.png`, `grenelle-deck-low.png`) : ~~de fines lignes claires courbes traversent la chaussée (bords
  de voies d'un carrefour ?) ; le relief herbeux déborde sur le trottoir le long des façades~~ (nivellement `roadBank` sans lecteur, déjà noté
  plus bas). **Réglé par `c02620c0`, `a1f3b0c8` et `2cd9386f`** (25 nov. 2026), vu sur kerr-mini au même point de vue
  (`docs/progress/routes-defauts-2026-11-25/rue-paris-{avant,apres}.jpg`, `rue-paris-ombres-{avant,apres}.jpg`) : **les lignes** n'étaient
  pas des marquages mais des fuites d'ombre — la vue de débogage des ombres (`liteSkip` 8192, e2e `paris-street-shadows`) les montrait
  éclairées dans l'ombre des immeubles. `liteSun` conditionnait les ombres (relief, contact, décor, appareil) par la normale de l'image de
  profondeur (`rasterNormal`) ; sur les marches du relief du levé (bords de mailles d'un mètre, en courbes de niveau) elle se détourne du
  Soleil : ombres sautées, sol éclairé par sa normale lisse. Le sol est désormais conditionné par la verticale (test
  `lite-sun-gate.test.ts`). **Le trottoir** : les cellules « rue » donnent le trottoir d'une classe (2–3 m), pas l'emplacement des
  façades ; entre deux rangs de bâtiments, chaque route bordée est élargie jusqu'au rang le plus proche, d'un seul rang de 2,5 m au
  plus vers lui (une pelouse de square en face n'est pas pavée) (`pavement-reach.ts`, test
  `pavement-reach.test.ts`), la chaussée passant toujours avant un trottoir aux carrefours, et le trottoir est posé de niveau dans
  la lumière (sa normale vers la verticale). ~~Reste : la géométrie du relief garde ses marches d'un mètre (visibles en silhouette
  près des façades) — le nivellement `roadProfile/roadBank` sans lecteur, plus bas ; un côté de rue plus large que l'autre garde une
  bande de sol (l'enregistrement est symétrique).~~ **Réglés le 25 nov. 2026** : chaque côté son trottoir (`c3b4cea0` :
  l'enregistrement GPU du décor porte le côté gauche dans sa demi-largeur, le droit dans 6 bits libres de son mot — le format des
  cellules « rue », un octet de trottoir dans un enregistrement de surface de 4 octets sans octet libre, n'a pas été changé : il
  invaliderait toutes les cellules en cache et les zones hors ligne) ; les rues posées sur le relief national (`c87fb232`,
  `street-level.ts` : profil `roadProfile`, dévers `roadBank`, trottoirs une bordure de 0,12 m au-dessus de la chaussée, fondus sur
  1,5 m — dans les tuiles mêmes, le sol unique du raster et du contact ; 65 tuiles, 1 025 145 pixels nivelés dans la vue de la rue
  de Paris, ce Mac). ~~Reste : le nivellement suit le trottoir de la classe, pas celui élargi jusqu'aux façades (les emprises ne sont
  pas lues là) — un reste de marche au pied d'une façade au-delà ; une tuile décodée avant que sa cellule « rue » soit en cache
  reste non nivelée jusqu'à son prochain chargement.~~ **Réglés le 25 nov. 2026** (`0f3c83f6`, `74a3ba7b`, `06cc801c`) : trottoirs
  nivelés jusqu'aux façades des cellules de bâtiments, niveaux fondus aux carrefours ; une tuile venue avant ses cellules garde son
  relevé et se nivelle de nouveau à leur arrivée (le même sol quel que soit l'ordre) ; le nivellement dans le worker de décodage —
  arrivée sur la rue (ce Mac) : plus longue image 283 → 83 ms, images > 100 ms 25 → 0. Vérifié dans la tuile : chaussée plate au
  millimètre, bordure +0,12 m. ~~**Reste ouvert** : le détail procédural (`earthDetail`, sa couche fine `o3`, ±3 m × terre, que la
  résolution des données n'efface pas) remet ±0,4 m en travers de la rue dans le sol du contact et celui du GPU — à décider (fondre
  `o3` selon la résolution, ou couper le détail sous les rues nivelées comme sous les pistes) ; la tache sombre au pied de la façade
  gauche de la vue (`rue-paris-worker-apres.jpg`) reste à expliquer.~~ **Réglé le 25 nov. 2026 (`3e1c92e4`, décision de Sam)** : `o3`
  fondu là où un relevé tient le sol (`surveyKept`, contact et GPU) — la chaussée plate à 2 mm dans le contact, le sol dessiné à 2 cm
  de lui, le relief global inchangé au bit (`detail-survey.e2e`, `docs/progress/relief-detail-2026-11-26/`). La tache sombre : pas le
  sol — la visibilité y tient un bâtiment (feuille 4182336, à 76–79 m, plus loin dans la rue : un volume bas et sombre de l'emprise). ~~Sur l'approche du pont Alexandre III, un marquage en boucle fermée au milieu de la chaussée (`alexandre-iii-deck-low.png`).~~
  **Réglé par ffbecf26** (24 nov. 2026, soir), avec les chaînes d'anneaux blancs des bretelles de SFO (`traffic-runways`,
  `parked-above.png`) : `scenerySurface` gardait, entre segments égaux, le premier rencontré ; la bande d'un segment finit en
  demi-disques, et les morceaux de 1–2 m des courbes B2 et des fins de lignes aux carrefours peignaient leurs lignes autour de leurs
  bouts (cercles de rive, boucles des lignes de voie). Le plus profond dans sa bande gagne désormais (l'axe le plus proche) ;
  la peinture gardée à part (RP1) est celle de la route gagnante. Vu sur kerr-mini avant/après au même point de vue
  (`docs/progress/campagne-e2e-2026-11-24/marquages-sfo-{avant,apres}.jpg`, `marquages-alexandre-iii-{avant,apres}.jpg`). Les
  « fines lignes claires courbes » des rues de Paris sont probablement la même cause (bords de lignes autour des bouts de morceaux) :
  **non revu**. ~~Reste ouvert : un passage piéton (genre 5) a des bouts arrondis — une pilule zébrée à l'approche du pont
  (`marquages-alexandre-iii-apres.jpg`) : sa bande finit aussi en demi-disques (piste : couper la couverture d'un genre 5 hors de
  son segment, `along` non borné).~~ **Réglé par `c02620c0`** (25 nov. 2026) : `scenerySurface` lit la bande d'une ligne par
  `sceneryStrip` — bouts en demi-disque pour les morceaux de route (ils se raccordent), coupés droit pour la peinture d'un
  carrefour (genre 5 : zèbre, lignes d'arrêt et de cédez-le-passage). Tests `scenery-strip-wake.test.ts` (modèle CPU : les
  demi-disques peignaient 12,6 m² au-delà des bouts d'un zèbre de 4 m, 0 désormais), tranche GPU `strip-wake-slice` (le
  shader égal au modèle à 2·10⁻⁴).
- ~~**Pont Alexandre III** : classé `monumental_alexandre_iii` (tablier lu : 150 × 24 m, à 15 m du point du classement ; l'arc sous le tablier
  présent dans le contact) ; ses quatre pylônes sont des pavés unis, l'arc à peine visible depuis la Seine à 120 m (`alexandre-iii.png`).~~
  **Réglé le 25 nov. (`698dbd22`)** : pylônes en huit pièces (socle, piédestal, colonne effilée, chapiteau, plinthe en granit ; groupe et ailes
  dorés — palette 9 peintures) jusqu'à 22,6 m au-dessus du tablier ; l'arc posé sur sa vraie portée (107,5 m, flèche 6,28 m), clé à l'intrados,
  cinq nervures et les montants des tympans, en 12 pièces (la rivière dessous libre au contact). Vu sur kerr-mini
  (`docs/progress/ponts-2026-11-25/alexandre-iii-{avant,apres}.jpg`). Tests `bridge-structures.test.ts`.
- **Scène pleine à San Francisco** : ~108 s de construction sur kerr-mini (étape « forest », les collines de Marin), faite deux fois à la
  vue à 30 km (révision des cellules « rue » 0 → 1) : la vue attend ~3 min ; le pont y est dès la première.
- ~~**Plafond des ponts** : `bridges = 1024` (le plafond `bridgeLimit` en mode haut) dans toutes les vues de Paris — les plus proches
  gardés, les autres non dessinés.~~ **Réglé le 25 nov. (`924b34ea`, compte corrigé `3252fc19`)** : plus de plafond en nombre ; une part de
  30 % des octets du décor pour les tabliers, les plus proches d'abord, la LOD grossie à mesure (`bridge-lod.ts`), un tablier écarté compté
  (`stats().bridgesDropped`). A/B kerr-mini (`remote-results/20261124-221143-ponts-ab-bridges`) : Paris 1 024 → 1 135–1 157 ponts (tous les
  candidats), 3,2–3,8 Mo sur 20,1 Mo de part ; GPU p50 des vues de Paris dans le bruit (Grenelle 55,0 → 54,1 ms, Rivoli 59,6 → 60,2 ms).

## L'eau sous Cheviré (et la Seine) : ~~bande claire sous le tablier, taches sombres flottantes~~ (relevé le 25 novembre 2026, kerr-mini) — Cheviré réglé le 26 (`3bd3cf7b`, `06a919ed`) ; reflets de la Seine ouverts

- **Constat** : `chevire-apres-final.jpg` — une bande claire sur la Loire à l'aplomb du tablier, des taches sombres au milieu du fleuve ;
  sur la Seine (Grenelle, Alexandre III), des reflets de bâtiments détachés de leurs objets.
- **Diagnostic** (kerr-mini, e2e de diagnostic non versionnés) : `surfaceAt` dit « ground » partout (rien de dessiné par-dessus) ;
  aucun levier n'y change rien — `seaSurfaceOn`, `seaWaterOpenOn`, `seaProbeOn`, ombres du décor, couche lointaine, imagerie
  (`liteSkip` 128, 65536) —, ni le resserrement du test de l'SSR (`df5cf31d`, repris par `3bd3cf7b`). Le relief lu par `groundAt` en
  travers de la Loire n'est pas plan : eau à 0,5 m au-dessus de la mer à l'est, 2,3 m à l'ouest, et des **pointes de 3 à 5 m** dans le lit
  (sous le tablier même, 5,1 m à 47,1920 N, 1,6135 O). `liteWater` tient pour une rive toute pente de l'eau à plus de 1,5 m au-dessus de
  la mer (`flat`, conçu pour les falaises sous le polygone de la mer) : ces pointes y devenaient de la terre — la photographie de l'eau et
  de ses ombres en taches sombres, le tablier photographié d'en haut en bande claire sous le vrai.
- **Correction** (`3bd3cf7b`) : à plus de ~10 m à l'intérieur du polygone d'une rivière ou d'un lac (sa couverture entière sous une
  empreinte de 14 m, `WATER_INNER_M`), la pente du relief n'est plus une rive ; le polygone de la mer garde le test. Et le miroir de l'eau
  calme ne prend plus une pointe du lit pour une rive (`ac2aeea9`, `sceneryMirrorWet`). Tests statiques `tests/raster-sky-trees.test.ts`.
- **Vérifié** (ce Mac M1 Max — kerr-mini injoignable —, 25 nov. ~06:30 UTC, `3bd3cf7b`, e2e `bridges-notable` **7/7**,
  `remote-results/ponts-6-local/notable`) : **les taches sombres ont disparu** (`chevire-eau-apres.jpg` contre `chevire-apres-final.jpg`).
  **La bande claire reste** : une arête du relief sous le tablier (5,1 m au-dessus de la mer contre 0,5–2,3 m pour l'eau — la trace du
  pont dans le modèle de terrain) ; l'eau, désormais de l'eau, y est dessinée sur une marche de 3–5 m. La cause est la forme du relief
  sous l'eau : à régler en aplanissant le relief sous les polygones d'eau intérieure (préparation du terrain), hors de ce lot.
  **25 nov. (`6723eff9`) — le lit aplani là où les tuiles du relief sont préparées** (`water-flatten.ts` : ouverture morphologique des
  hauteurs de l'eau sur ±48 m, le lit sous les ponts compris, dans le worker de décodage — un seul propriétaire : raster, traceur, contact,
  eau) : mesuré par `groundAt` (ce Mac M1 Max, e2e `bridges-notable` 7/7, `remote-results/ponts-7-local/notable`) **2,23–2,27 m
  au-dessus de la mer sous le tablier contre 2,23–2,27 m à 150 m à l'ouest (avant : 5,1 m)**. **La bande claire reste pourtant**
  (`chevire-lit-aplani-apres.jpg`) : ce n'était donc pas l'arête du relief ; `surfaceAt` y dit « ground » à ~609 m (juste à l'ouest de
  l'axe), aucun levier essayé ne l'ôte — **cause non trouvée**, prochaine piste : la lecture de la couleur de l'eau intérieure (le
  photographique ou la peinture d'une route sous l'eau) pixel par pixel avec un mode de débogage de `liteWater`.
  **25 nov. — toujours ouverte, mieux cernée** (ce Mac M1 Max, e2e de diagnostic non versionnés) : ni la photographie (`liteSkip` 128),
  ni le spéculaire (67108864), ni le ciel et le rebond (32768), ni la couche lointaine des rues (`farLampsOn` false : ses dalles de ponts),
  ni les bits `TUNE_GSKIP` (sans effet sur le raster) ne l'ôtent ; **le matin (Soleil à l'est, derrière la caméra) elle est plus
  blanche** : une surface éclairée, pas un reflet, haute d'une dizaine de pixels à 600 m. Hypothèse essayée : l'aire de pont d'OSM
  (deux aires sur l'axe de Cheviré, 47,184–47,199 N) en dalle — leur test « sous un tablier » sonde désormais aussi leur intérieur
  (`81a59623`, `bridge-structures.ts areaUnderDeck`, test unitaire avec témoin) — **la bande reste après** (`chevire-sans-dalle-apres.jpg`) :
  ce n'était pas elle (ou pas seulement). Prochaine piste : `surfaceAt` sur les lignes de la bande (y ≈ 0,59–0,60 à 1600 × 1000) avec
  le code du raster et la feuille, puis couper une à une les passes du raster (`sea surface`, les marques de ponts, les maillages).
  **25 nov. — cause trouvée, réglée (`06a919ed`)** (ce Mac M1 Max, e2e de diagnostic non versionnés) : `surfaceAt` y dit « ground »
  (code 4, l'eau intérieure ombrée par `shadeWater`) ; de près (250 m plus près, `chevire-bande-avant.jpg`) la bande est **de l'eau
  blanche striée** : les **chutes** de l'eau intérieure (`shadeWater`, `fallOn` : de l'eau blanche où le relief lu à ±25 m est raide).
  **Témoin** : les chutes coupées (modification temporaire du shader), la bande disparaît (`chevire-bande-chutes-coupees.jpg`). Le relief
  nu y est plat (1,8–2,2 m à toutes les empreintes, `heightAt`), mais les chutes lisent à ±25 m un niveau z 12–13 — celui des
  **silhouettes lointaines** (I6) : le sol **plus le sursol** du modèle de surface de l'IGN, où le tablier de Cheviré fait une arête de
  45–49 m au-dessus du fleuve (`heightAt(q, 50, true)`, mesurée après la correction sur z 11, qu'elle ne touche pas ; sur z 12–13, non relevée avant, z 12 lu plat après). **Correction**,
  là où le relief est préparé (un seul propriétaire) : (1) le sursol des niveaux z 12–13 effacé sur l'eau intérieure (`water-flatten.ts
  clearOverWater`, le masque d'eau sans les ponts découpés, couverture ≥ 0,75 ; z 11 gardé : sa tuile OpenFreeMap n'est pas dans les
  zones hors ligne) — un tablier, un bateau dans le modèle de surface faisaient un barrage de relief sous le pont ; les tabliers sont
  ceux des ponts (scène proche, couche lointaine jusqu'à 12 km), comme sur la mer depuis T7 ; seul, il laisse deux taches blanches à
  25–50 m des rives (`chevire-bande-sursol-seul.jpg` : le viaduc d'accès sur la terre, lu à ±25 m sur des texels de 26 m) ; (2) les
  chutes cherchent l'eau au-dessus et au-dessous aussi loin qu'elles ont lu la pente (`2·ds`, 50 m, au lieu de 12 m). **Vérifié** (ce
  Mac M1 Max, même vue, même heure) : **plus de bande** (`chevire-bande-apres.jpg`, et de loin `chevire-bande-apres-loin.jpg`) ; reste
  sous le tablier une bande plus sombre, l'ombre du tablier sur l'eau. Tests `water-flatten.test.ts` (témoin positif : 360 texels du
  tablier effacés ; négatifs : la terre, les rives à demi couvertes, une tuile sans eau). **Non vérifié** : une vraie cascade (aucun
  e2e de chutes ; la portée de 50 m peut en effacer une étroite dont l'eau tourne avant), le coût (deux lectures de plus là seulement où
  la pente est raide, non mesuré). La règle `81a59623` (les aires de ponts d'OSM sous un tablier) reste : juste, mais ce n'était pas la
  bande.
  **Les reflets détachés sur la Seine — règle 1** : le reflet d'une façade vient du SSR (`seaSSR`, dans `earth water` / C19, C19d) ;
  là où l'image ne montre pas la façade (son pied caché par la rive), le repli tracé (`waterMirror` → `sceneryMirror`) ne connaît que le
  relief et les arbres, pas les bâtiments proches (cellules maillées, hors du BVH du décor). Plafond : la seule part « reflet » de l'eau ;
  sur J0 l'eau entière coûte 10,6 ms (kerr-mini) ; à Paris non mesurée. Correctifs possibles : (a) les bâtiments des cellules proches dans
  le repli tracé — une marche de plus par pixel d'eau calme, coût non borné tant que leurs cellules n'ont pas d'index par rayon ; (b) un
  reflet planaire (un rendu de plus) ; (c) un SSR raté qui s'efface vers la sonde — ne recolle pas le reflet, le rend seulement plus
  flou. **Non fait** : aucun n'est à la fois correct et bon marché ; (a) demande un index des cellules proches par rayon (à mesurer
  d'abord, kerr-mini de retour).
  **25 nov. — plafond mesuré, (a) chiffré, non fait** (ce Mac M1 Max, vue de Grenelle, profileur GPU allumé — ~10 ms de surcoût sur
  Apple, tampons qui se chevauchent : ordres de grandeur) : `earth water (raster)` 2,46 ms + `earth water: finishing` 0,38 ms — **le
  plafond du reflet ≈ 2,8 ms** (toute l'eau ombrée) ; `nearCells()` : **19 cellules, 14 519 bâtiments (~760 par cellule)**, 894 k
  triangles. Un rayon réfléchi de 300 m traverse 1–2 cellules : ~1 500 tests de boîte englobante par pixel d'eau sans index par
  cellule, sur ~0,5 M pixels d'eau (estimé) — ~0,75 G tests une image, des dizaines de ms : **au-delà du plafond de plusieurs ordres**.
  (a) n'est faisable qu'avec un index par cellule (une grille de ses bâtiments, préparée avec la cellule) — un lot à part, à mesurer sur
  kerr-mini. Rien de lent n'est fusionné.
  **25 nov. — l'index par cellule : conception et coût estimé (non construit, décision de lot)**.
  *Données* (préparées avec la cellule, dans le worker du maillage — `cell-workers.ts meshPool`, hors image —, publiées dans la région
  des cellules proches à côté de leurs enregistrements, `NEAR_REGION_BYTES`) : pour chaque bâtiment de la cellule sa boîte (x, y min/max
  dans le repère de la cellule, pied et sommet au-dessus de l'ellipsoïde : deux vec4, 32 o) ; une grille fixe de cases de 25 m sur le
  carré de la cellule (z 15 : ~800 m à Paris → 32 × 32 = 1 024 cases), chaque case un début et un compte dans une liste d'indices de
  bâtiments (u32) — un bâtiment inscrit dans toutes les cases que couvre sa boîte. Ordre de grandeur (760 bâtiments par cellule à
  Paris, ~3 cases chacun) : 1 024 × 8 o + ~2 300 × 4 o + 760 × 32 o ≈ **42 Ko par cellule, ~0,8 Mo pour les 19 cellules** de Grenelle
  (une fraction des 26 Mo d'enregistrements déjà résidents).
  *Marche* (dans le repli du reflet de l'eau calme — `waterMirror` → `sceneryMirror`, là seulement où l'SSR a manqué) : le rayon réfléchi
  descendu dans le repère de chaque cellule qu'il traverse (1–2 sur 300 m), parcouru case par case (DDA, ≤ 12 cases de 25 m sur 300 m),
  chaque case ses boîtes testées (test des plaques, ~20 opérations), la plus proche touchée ombrée de la façade de son bâtiment par
  `rasterBuilding` (ses faces exactes : un seul bâtiment, ~10–30 arêtes), pas de triangle.
  *Coût estimé* (rien de mesuré) : ~2–4 boîtes par case dans le centre de Paris → **~30–50 boîtes par pixel** contre ~1 500 sans index ;
  sur ~0,5 M pixels d'eau (estimé) dont la moitié ombrée par image (l'eau à demi-rythme, J5-5) et seulement ceux où l'SSR manque
  (estimé 10–30 %) : **~1–4 M tests de boîte par image** — de l'ordre de **0,2–1 ms** sur M1 Max (estimé ; les lectures dispersées
  plus que le calcul), sous le plafond de ~2,8 ms. À mesurer avant toute fusion : A/B sur kerr-mini à Grenelle et Alexandre III (eau
  du raster, p50/p95), témoin positif (un bâtiment au bord de l'eau, son reflet entier là où l'SSR le coupait), A/A.
  *Limites* : les bâtiments des cellules proches seulement (~2 km) ; au-delà, l'SSR et la sonde ; les arbres restent ceux du BVH du décor.
  **25 nov. — construit, mesuré, retiré** (`cd8dcb14`, repris par `228c50b9` ; levier `renderer.nearMirrorOn`) : l'index tel que conçu
  (cases de 32 m, préparé avec la cellule, dans la région proche), parcouru depuis `inlandWater` là où l'SSR manque, les murs rencontrés
  exactement, portée 800 m (à 300 m les tours de Beaugrenelle, à ~500 m, restaient en morceaux). **L'image** : les reflets entiers à
  Grenelle et Alexandre III (`seine-miroir-grenelle-avant.jpg` / `-apres.jpg`, `seine-miroir-alexandre-iii-avant.jpg` / `-apres.jpg`,
  ce Mac), sans fenêtres (la couleur unie du mur). Index : 19 cellules 255 865 vec4 (Grenelle), 24 cellules 436 605 (Alexandre III).
  **Le coût** (GPU p50 / p95 par série de 90 images, `lastGpuMs`, profileur coupé, allumé/coupé en A B B A A B B A) :
  | vue, machine | allumé p50 (p95) | coupé p50 (p95) | écart p50 | A/A (étendue des p50) |
  |---|---|---|---|---|
  | Grenelle, **kerr-mini** | 70,5 · 70,2 · 70,0 · 70,4 (73,1–73,9) | 65,3 · 65,1 · 65,1 · 64,8 (67,5–69,1) | **+5,2 ms** | 0,5 / 0,5 |
  | Alexandre III, kerr-mini (10 cellules sur 21 résidentes) | 69,9 · 66,5 · 66,8 · 67,3 (69,0–74,7) | 66,9 · 66,8 · 64,0 · 63,7 (65,9–69,5) | ≈ +1,7 (dérive) | 3,4 / 3,2 |
  | Grenelle, ce Mac M1 Max (A B B A A B) | 22,0 · 21,3 · 21,3 (23,3–24,4) | 20,0 · 19,9 · 19,8 (21,8–22,2) | +1,4 | 0,7 / 0,2 |
  | Alexandre III, ce Mac | 20,9 · 21,1 · 20,7 (23,0–23,4) | 19,9 · 20,4 · 20,0 (21,9–22,6) | +0,8 | 0,4 / 0,5 |
  **Au-delà du plafond de 2,8 ms sur kerr-mini (+5,2 ms à Grenelle)** : non fusionné, retiré de la branche ; l'estimation de la revue F
  (0,2–1 ms) était trop basse — les index font ~13 500 vec4 par cellule (3× l'estimé) et la marche lit 19 cellules par pixel d'eau. Pistes
  pour un prochain essai : ne marcher que les cellules que le rayon traverse (une grille des cellules elles-mêmes), une portée qui suit la
  hauteur des bâtiments, un rendu à demi-résolution du reflet, ou l'option (b) (un reflet planaire) à chiffrer.
  **Sam, 25 nov. 2026 (soir) : « le visuel était très bon… il faudra vraiment trouver un moyen d'avoir ce résultat »** — l'image de
  `cd8dcb14` est la cible (reflets entiers des bâtiments proches sur l'eau calme) ; le travail ouvert est de la tenir sous le plafond de
  2,8 ms sur kerr-mini (règle 1 : gain maximal lu avant d'ouvrir le lot), pas d'y renoncer.
  **Repris le 25 nov. (soir), branche `seine-mirror-cheap`** : trois coupes exactes (boule par cellule, plus haut sommet par cellule et
  par case, murs d'une feuille testés une fois) — ce Mac, Grenelle : +1,5 → **+0,48 ms**, image identique ; **kerr-mini, Grenelle :
  +2,1 ms** (plafond 2,8 ; essai +5,2) — fusionné. Alexandre III avec ses 21 cellules résidentes et mirées (kerr-mini, 25 nov. 21:14 UTC, `8355e189`) : **+0,9 ms** p50 (A/A 0,6) — sous le plafond. Reste :
  les murs mirés sans fenêtres (couleur unie du mur).
  **Reste aussi** : les reflets de bâtiments détachés sur la Seine — l'SSR ne trouve une
  façade que là où l'image la montre (son pied caché par la rive : la moitié haute du reflet manque) ; le repli tracé (`sceneryMirror`) ne
  connaît que les arbres, et les bâtiments proches (cellules maillées) ne sont pas dans le BVH du décor : non réglé.

## ~~Golden Gate : un second tablier au ras de l'eau, 60 m sous le tablier remarquable ; l'appui à 0,3 m au-dessus de la chaussée~~ (relevé le 24 novembre 2026, campagne e2e 2) — réglé le même jour (`72801f59`)

- **Constat** : vue basse le long du pont : une route à piles dans l'eau, marquée et roulée, sous et à côté du tablier rouge ; la ligne
  médiane échantillonnée sautait de 48 m en moyenne (p99) entre les deux. Puis, le double retiré, l'appui du marcheur 0,31 m au-dessus
  du dessus dessiné sur la travée de rive sud (et 0,33 m à Millau).
- **Cause** : le double d'une source n'était cherché que par le **sommet du milieu** de sa ligne ; ceux du pont des cellules, serrés sur
  une approche, tombaient hors du tablier remarquable. Les caissons de poutre du pont remarquable avaient un dessus de contact plat à la
  hauteur de leur **bout haut** : 0,69 m au-dessus de la chaussée sur la pente de 6,5 %.
- **Correction** : `bridge-structures.ts` `lineUnderDeck` (le milieu, ou la moitié de la longueur échantillonnée tous les 15 m, sur
  l'autre tablier) ; dessus de contact de la poutre au bout bas (`bridge-notable.ts`). Tests `bridge-structures.test.ts`,
  `bridge-notable.test.ts` (témoin : 0,687 m avec l'ancien code) ; e2e `bridges-notable` : ligne médiane sans marche, appui à 0 cm.

## ~~L'asphalte s'assombrit avec la distance (6 % entre 1 cm et 1,2 m d'empreinte)~~ (relevé le 24 novembre 2026, e2e `road-pavement-slice`) — réglé le même jour (`098390d0`)

- **Constat** : moyenne de l'asphalte sur une plaque de 2 m : 1,007 au pixel fin, 0,948 à 1,2 m.
- **Cause** : la bande des traces de roues filtrée par un `smoothstep` élargi par l'empreinte (la bande grandissait) ; les rustines de
  3 m effacées dès 0,8 m d'empreinte.
- **Correction** : `trace.wgsl` `roadPavement` : traces en `paveCover` (part de la bande dans le pixel), rustines gardées jusqu'à 2–4 m.
  e2e : 1,007 / 1,002.
## ~~Un trait clair et un « poteau » sombre à travers un F-35 posé sur le mont Faron~~ (relevé le 24 novembre 2026, e2e `j2-contact-camera`, campagne 1) — le trait réglé le 25 novembre 2026 (`8d4e0be1`)

- **Cause du trait (`8d4e0be1`)** : la surface de la mer (`terrain-raster.ts` `seaFs`) garde une crête dressée devant la terre derrière
  elle en ne regardant que la distance du sol (`vis.r`), pas celle de la surface la plus proche (`vis.b`). L'horizon marin à 25–57 km,
  relevé par l'air (R4b), passait devant la ligne de la terre et restait dessiné sur les arbres proches (J9, ~10 m) : la bande pâle le
  long de l'horizon, derrière l'appareil. e2e `faron-tree-streak` : pixels rendus plus pâles par le relèvement sur un sol sombre
  5 816 et 3 257 avant, 9 après (`docs/progress/sf-ciel-inverse-2026-11-25/faron-apres.jpg` contre
  `docs/progress/routes-defauts-2026-11-25/faron-avant.jpg`) ; test `sea-crest-occlusion.test.ts`.
- **Le « poteau » : pas un défaut** — le tronc d'un arbre proche (~10 m) dont le houppier est en haut à gauche. ~~Reste ouvert à côté :
  l'aile gauche de l'appareil (≈ 30 m) est dessinée devant ce houppier~~ — **réglé le 25 nov. 2026 (`599c2425`)** : les passes de
  l'appareil cachent une instance là où la profondeur d'occultation de la scène tient plus près (`ship.wgsl`, le bit « far ») ;
  l'appareil piloté ne l'avait que placé par un spectateur. La vue « autour », 24 m devant lui, était derrière un houppier à 5–6 m
  de l'œil : 20 943 de ses 21 006 pixels dessinés par-dessus ; désormais caché dès que l'œil est hors de lui (pas en cabine), 64–74
  après (le bord de son ombre, ~~le verre de la verrière — vu, reste~~ — **réglé le 25 nov. 2026, `7ba593ce`** : le verre et
  les flammes obéissent à la même occultation, 50 pixels restants, l'ombre au sol) ; e2e `faron-tree-streak` l'affirme, test
  `craft-occlusion`.


- **Constat** : F-35 posé sur le flanc sud du mont Faron (43,1405° N, 5,942° E, scène J0, 11 h UTC), caméra « autour » à ~25 m
  devant lui (yaw 180, tangage 8°) : un trait rectiligne bleu pâle, couleur de ciel, part de l'emplanture de l'aile droite vers la
  gauche de l'image, s'élargissant vers le bord ; et un trait vertical brun sombre (un « poteau ») descend du train avant jusqu'au
  bas de l'image. Reproduit sur ce Mac (sonde jetable, 24 nov., 14 lancements) ; vu de 1,5 km, de côté ou de plus haut (yaw 160,
  tangage 20°) : rien. Sur le mont Diablo (Californie), vu de derrière seulement : rien (la vue de face n'y a pas été essayée).
- **Écarté** (les deux traits restent) : la passe du vaisseau entière (`debugSkipShip`), sa carte d'ombre, ses jets, lampes,
  traînées et panaches (`ship.debugSkip`), `shipInScene`, l'air J3-2, le chemin prédit (`pathInView` ; `cameraPath` nul), les
  ancres de contact J2-2, les réverbères (`earthStreetLamps`), l'herbe (`earthGrass`), la TAAU, les imposteurs, les arbres proches
  en 3D (`nearTreeGeometryOn`) et leurs ombres, la couche `#overlay`, et dans `liteSkip` : ombre de l'appareil, ombres de contact,
  occlusion du sol, ciel/rebond, spéculaire, vallées, ombres du relief et du décor (bits 2 et 4, interrupteurs `groundSpecular`/
  `skyOpen` allumés pour qu'ils passent).
- **Ce qui les fait disparaître** : `liteSkip` 64 (les arbres retirés du matériau du raster) — les deux traits partent ; et le
  pipeline tracé (`earthPipeline` « trace »). `surfaceAt` lit sous le trait clair des arbres réels (objets 243157, 243158, 243849,
  11 à 30 m), sous le « poteau » du sol (15,8 m) : rien de la visibilité n'a cette forme ; c'est l'ombrage des arbres du matériau
  (`shadeLite`, `sceneryTreeLite` — ses arbres tracés dans le matériau) qui les dessine.
- **Piste** : un arbre du matériau dégénéré à la place de l'appareil (un tronc — le poteau — et un houppier étiré en fil vers
  l'horizon — le trait), ou un rayon du matériau qui rencontre l'appareil comme un arbre ; lire l'enregistrement d'arbre que
  `sceneryTreeLite` touche sur ces pixels (sonde du tracé d'une colonne, `colTraceFrame`) et regarder les exclusions de forêt
  autour d'un appareil posé (`forest-exclusions.ts`). Non réglé dans cette session.
- **Suite (25 nov. 2026, kerr-mini, e2e `faron-tree-streak`, nouveau)** : le trait **suit le relèvement de l'air** (R4a/R4b) :
  `renderer.liftOn = false` l'efface (`docs/progress/routes-defauts-2026-11-25/faron-avant.jpg` contre `faron-avant-sans-relevement.jpg`) ;
  9 982 pixels changent entre les deux vues. Ses pixels (texture de distance du raster) : des **arbres proches en vraie géométrie
  J9** (bit 131072, à ~10 m), le sol derrière eux à 16–56 km (`hint`) ou le ciel (0). Une incohérence trouvée en chemin est
  corrigée (`c02620c0`) : le matériau testait l'arbre relevé à la distance du **sol** derrière lui (Λ(portée) jusqu'à ~0,3 m), plus
  à la sienne — **le trait reste** (4 760 et 4 575 pixels après, même vue : il ne vient pas de là). Le « poteau » : le tronc d'un
  arbre proche (~10 m), son houppier derrière lequel l'appareil est pourtant dessiné devant — une occultation appareil/arbre
  proche à regarder (`sceneDepth` sur les pixels J9). **Piste suivante** : ce qui, pour un pixel d'arbre J9 au-dessus d'un sol
  très lointain, dépend du relèvement — la visibilité des arbres J9 (`NearTreeGeometry`, relèvement par sommet ?), la profondeur
  d'occultation, la finition de l'air (`liteFinish`). Non réglé.

## ~~Le sillage d'un navire en anneaux concentriques réguliers~~ (relevé le 24 novembre 2026, e2e `traffic-free-camera`, campagne 1) — réglé le 25 novembre 2026 (`c02620c0`)

- **Constat** : derrière « Kerlouan » (chalutier, 1,9 m/s) suivi à 76 m, un coin plein d'anneaux concentriques très réguliers,
  très contrastés au soleil bas (`docs/progress/campagne-e2e-2026-11-24/navire-suivi-apres.jpg`).
- **Cause** : `seaWake` donnait aux vagues de Kelvin une hauteur ∝ la longueur de la coque, quelle que soit sa vitesse : à
  2 m/s la longueur d'onde transversale fait 2,6 m — pentes de 0,3 à 1,8 (modèle CPU) ; transversales aussi fortes que les
  cuspides, sans aucune irrégularité.
- **Correction** : `kelvinSlope` — la cambrure par le nombre de Froude, transversales faibles et lissées sur le sillage
  turbulent, divergentes fortes sur les cuspides à 19,5°, crêtes brisées par le bruit de la mer, trains non résolus dans la
  variance des pentes, somme bornée à ak 0,4 ; le remous de l'hélice aux basses vitesses. Tests `scenery-strip-wake.test.ts`
  (l'ancien modèle témoin : pente max 1,8 contre ≤ 0,4), tranche GPU `strip-wake-slice`, e2e `ship-wake` (nouveau : le Ford
  à 28 kt, un bateau lent) et `traffic-free-camera` : `docs/progress/routes-defauts-2026-11-25/sillage-*.jpg`. Coût GPU des
  sillages dans le bruit d'une passe (GRAPHICS-PIPELINE). Le V d'un bateau lent reste discret par vent frais (physique).

## ~~Le navire suivi en caméra libre, sans appareil : ni coque ni sillage~~ (relevé le 24 novembre 2026, e2e `traffic-free-camera`, campagne 1) — réglé le même jour (`c716fefd`)

- **Constat** : « JILLIAN IRENE » suivi à 49 m (vue Chase, aucun appareil piloté, baie de San Francisco) : ses feux seuls, ni coque
  ni sillage. Sonde : un porte-conteneurs à 484 m invisible ; dessiné en gris plat (`ship.debugFs` 8) ou sans le test d'occultation
  du trafic (`far` éteint) ; la profondeur d'occlusion sous la coque à quelques mètres (`moments.y` de la mer : 0,6 à 7 m pour une
  mer à 150 m–3 km).
- **Cause** : `subjectStep` (camera/subjectcam.ts) plaçait la vue pour le début du pas, la simulation avançant son horloge après :
  le rendu dessinait la Terre une image de son mouvement orbital plus loin (patch proche à −223 m d'ellipsoïde pour une vue à 67 m, à
  ×1 ; −2,8 km à ×10 ; juste à l'arrêt). Le maillage de la mer (`seaSurf.hc` borné à 0,3 m) tombait sous la caméra et le navire,
  testé contre cette distance, était caché entier.
- **Correction** : la vue placée pour la fin de l'image (comme le rig, controller/rig.ts) et l'horloge du contrôleur à cette fin
  (`shipTime`, controller/lens.ts) : ce qui lit la vue (le trafic placé depuis elle, `geoNow`, le HUD) le fait à l'instant dessiné.
  e2e `traffic-free-camera` : hauteur du sol dessiné et de la vue à moins de 10 m (avant 290 m ; après 12,5 / 12,5 m), le chalutier
  suivi à 76 m avec sa coque et son sillage.

## ~~J9 : ombres des arbres proches à 0, `carvedOpenings` 0, hystérésis des Maures sans objet~~ (relevé le 24 novembre 2026, e2e `j9-reference`, campagne 1) — réglé le même jour (`d592aec7`)

- **Cause** : les redessins de la carte d'ombre proche étaient gardés par la hauteur de l'œil sur l'origine du repère du décor
  (l'ellipsoïde), non sur le sol : au-dessus de 120 m d'ellipsoïde (Chamonix, les Maures), seule la première image de la passation
  (ses proxies) était dessinée ; et les compteurs d'ombre étaient lus après la remise à zéro de chaque image.
- **Correction** : garde sur la hauteur WGS84 de l'œil au-dessus du sol, comptes du dernier dessin gardés ; contrôle d'hystérésis
  par arbre (témoin positif : `nearTrees.hysteresis` éteint). Revérifié sur ce Mac (M1 Max, 24 nov., `J9_GEOMETRY/TRANSITIONS/SHADOWS`) :
  pass ; Maures carvedOpenings 758, croisés 12, rebasculés 0 (éteint : 20, 3) ; Chamonix carvedOpenings 432, croisés 6, 0 (éteint : 14, 7).

## ~~Le marcheur translucide en raster (fantôme)~~ (relevé le 24 novembre 2026, e2e `walk-raster`, campagne 1) — réglé le même jour (`6d003e5b`)

- **Constat** : à pied à Chamonix, pipeline raster : l'astronaute n'est qu'un fantôme orangé, l'herbe absente.
- **Cause** : E11 (marcheur, herbe, pierres, couvert bas, ombre portée) encodé après E5 `temporal` : l'image de la TAAU — celle que
  montre l'écran dès que l'image vivante est rendue sous le canevas — ne les recevait jamais ; seule fuyait l'image d'avant.
- **Correction** : E11 avant le temporel, son mouvement écrit (marque w 1 ; le marcheur au même pixel, l'herbe reprojetée par le sol).
  Vérifié en image ici (walk-raster, `WALK_SPOTS` 45,80 ; 6,98) : astronaute opaque, herbe et pierres présentes.

## ~~Trafic réel au sol invisible vu d'au-dessus en caméra libre~~ (relevé le 24 novembre 2026, e2e `traffic-runways`, ce Mac) — pas un défaut du rendu : le placement du test, corrigé le même jour

- **Cause établie (24 nov. 2026, soir)** : les trois avions « au parking » du test n'étaient pas sur l'aire de trafic. E2EP01
  (37,6152 N, −122,39) était à 4,7 m de l'axe de la route « Arrivals » de l'aérogare internationale et à 6,4 m d'un tronçon en
  pont de niveau 2 (le tablier des départs) — OpenStreetMap, Overpass — ; E2EP03 (37,6143 N, −122,3887) dans le bâtiment de
  liaison de la jetée A. Le tablier et le bâtiment les cachaient, à juste titre (sur `parked-above.png` de
  `20261124-190941-traffic-runways-main`, seule la dérive d'E2EP01 dépasse du tablier ; les feux, dessinés sans test
  d'occultation, restaient). Le chemin `shipInScene = false` les montrait parce qu'il ne dessine pas la scène (image noire,
  `parked-above-noscene.jpg`) : rien n'y occulte — la comparaison ne disait rien du test `far` de `ship.wgsl`.
- **Correction** : le test les place aux postes G2, G5 et G6 d'OpenStreetMap (aire de la jetée G, cap d'entrée) et vérifie
  qu'aucun n'est sur une route des cellules « rue » du jeu (axe à plus de 2 m de la chaussée ; mesuré 12,1–13,6 m, le plus proche
  un chemin de 2 m — la passerelle). Vus d'au-dessus avec le sol derrière, les trois sont dessinés entiers sur le chemin « dans la
  scène » (kerr-mini, `20261124-194524-trw-after-3`, `docs/progress/campagne-e2e-2026-11-24/trafic-sfo-parking-apres.jpg`
  contre `…-avant.jpg`). Aucun code du rendu changé ; `sceneDepth` sous l'avion non relevé numériquement (pas d'accès `__bh`).
- Reste : la caméra libre basse au-dessus de SFO dessine encore la mer sur l'aérodrome tant que le relief n'est pas arrivé (relevé
  initial, non revu).

Relevé initial :

- **Constat** : les avions de ligne au sol (ou bas), placés juste (roues sur le sol de contact ± 0,5 m, `sys.groundAt`), ne sont pas
  dessinés quand la caméra libre les voit d'en haut avec le sol derrière : leurs feux et étiquettes seuls
  (`docs/progress/traffic-runways/parked-above.jpg`). La même vue avec `renderer.shipInScene = false` les montre, train sorti
  (`parked-above-noscene.jpg` — le reste de l'image noir : ce chemin n'est pas fait pour la caméra libre). Vus avec le ciel
  derrière (finale, montée), ils sont dessinés (`final.jpg`, `gearup.jpg`).
- **Cause supposée** : le test d'occultation des engins non pilotés (`ship.wgsl`, `far` : `sceneDepth` plus proche que le fragment)
  sur le chemin « dans la scène » (PLAN-J1 J1-5) — `sceneDepth` reconstruit au minimum des échantillons frais du bloc (`post.wgsl`
  `occlusion`), ou la profondeur de l'engin réécrite dans la scène. Non vérifié.
- **Piste** : mesurer `sceneDepth` sous l'avion contre sa distance ; borner le test pour un engin posé (marge de quelques mètres) ou
  ne pas l'appliquer au trafic proche. Hors du lot du trafic (passe E12a) : à la session du rendu. Aussi relevé : la caméra libre
  basse au-dessus de SFO dessine encore la mer sur l'aérodrome tant que le relief n'est pas arrivé (16 tuiles en attente après 60 s).

## ~~Trafic réel : le train des avions dessinés sans gréement reste sorti~~ (relevé le 24 novembre 2026, `traffic/runway-phase.ts`) — réglé le même jour (`8e733d41`, branche d'agent)

- **Constat** : la phase et le train de chaque avion sont décidés (`gear`, `gearWanted` de `camera.trafficNow()`), mais seul l'A320 du
  jeu a un train mobile. Les avions de ligne au maillage A320 ne le prennent que dans 4 km de la vue et à 4 au plus
  (`TRAFFIC_RIG`, emplacements gréés `JET_SLOTS` partagés avec les F-35) ; au-delà, et pour tous les régionaux (maillage
  `crj900`), le maillage simple (`assets/traffic/*.bin`) porte son train sorti, figé, même en croisière.
- **Cause réelle** (relevée en le corrigeant) : les maillages simples **n'avaient aucun train à montrer** — l'A320 fourni est
  construit train rentré (ses roues dans leurs puits), celui du CRJ était coupé par `build-airliners.ts` (ses moignons restaient
  sous le ventre) — : au sol, ils tenaient sur rien, le ventre de l'A320 à 2,3 m. Et la carte de l'A320 simple était lue à l'envers
  depuis T2 (ses hublots sur le dos, la peinture des moteurs sur le fuselage).
- **Correction** : le train de l'A320 FlightGear du jeu (GPL v2) cuit dans les deux maillages (`scripts/build-traffic-gear.ts`,
  meshoptimizer, `traffic/airliner-gear.ts`), replié par instance d'après `gear` (`ship.wgsl` `trafficGearPos` : la rotation de
  FlightGear autour de la charnière de chaque jambe, rétrécie dans sa soute) ; `MESH.a320t.wheels` 3,9 → 3,22 m ; la carte retournée
  (`build-airliners.ts` et le `.bin`). Avec lui : les livrées par compagnie (`traffic/livery.ts`, cartes blanchies par
  `scripts/whiten-airliner-maps.py`, A320 gréé sur sa livrée blanche), les ombres au sol du trafic et des navires
  (`src/ship-casters.ts`, moitié droite de la carte d'ombre), le coût GPU mesuré (e2e `traffic-runways`, étape « costs »). Tests
  `traffic-gear.test.ts`, `traffic-livery.test.ts`, e2e `traffic-runways` (737 et CRJ en croisière train rentré, CRJ garé train
  sorti, quatre livrées, ombres), `traffic-free-camera`.
- **Reste ouvert** : l'A320 gréé et le simple ont des repères un peu différents (l'échange à 4 km de la vue n'est pas mesuré à
  l'image près) ; la retraite du train simple est une rotation et un rétrécissement, sans trappes ; le CRJ porte des jambes d'A320
  raccourcies ; de légers fantômes des titres d'origine (« A320 ») restent visibles de près sur la carte simple blanchie.

## ~~Un avion en courte finale à SFO étiqueté « −17 m »~~ (relevé le 24 novembre 2026, campagne e2e 2, `traffic-free-camera` sur kerr-mini) — réglé le même jour

- **Constat** : UAL2623 (B38M), en courte finale à 3,2 km de la caméra, étiqueté « −17 m », en vol, descendant (log
  `remote-results/campaign2/20261124-172345-c2-traffic-free-camera.log`).
- **Cause** : l'étiquette donnait la hauteur sur l'ellipsoïde (`alt`), pas sur la mer ; à SFO l'ellipsoïde est ~32 m sous la mer : −17 m
  sur l'ellipsoïde, c'est ~15 m sur la mer, ~11 m sur la piste. Rien ne posait non plus une finale sur la piste du jeu : un écart
  géométrique de quelques dizaines de mètres la laissait flotter ou s'enfoncer.
- **Correction** : `controller/traffic.ts` étiquette `msl` (hauteur sur la mer, géoïde retiré) ; `traffic/runway-phase.ts` place la
  finale sur l'axe et le plan de 3° de la piste alignée, jamais sous le sol. Tests `traffic-runway.test.ts` (−17 m et −60 m sur
  l'ellipsoïde en courte finale : en vol au-dessus de la piste, train sorti, étiquette sur la mer), e2e `traffic-runways`.

## ~~« Descend, descend! » contre le ravitailleur, 1 e2e `aar` sur 3~~ (relevé le 24 novembre 2026, campagne e2e 1) — réglé le même jour (`d51017b2`)

- **Constat** : un RA « Descend, descend! » dit une fois pendant l'e2e `aar` malgré le TA ONLY (1 lancement sur 3, ici).
- **Cause** : le TA ONLY suivait `!!this.aar`, nul dès la fin de la session (« cleared to depart », sonde rentrée). Le ravitaillé reste
  alors à quelques mètres derrière et sous le ravitailleur, à sa vitesse ; au moindre rapprochement, RA. Sans tête, sur les 40 s qui
  suivent le départ : 454 pas d'RA sans maintien.
- **Correction** : `radar/tcas.ts` `aarTaOnly`, `controls.aarTaHold` posé par `aarOff` : TA ONLY toute la session et après, tant que le
  ravitailleur est à moins de 2 NM et 1 200 ft (ou hors de l'image moins de 5 s). Tests `tcas.test.ts`, `aar.test.ts` (0 RA après le départ).

## ~~Un avion de ligne garé dessiné 23 m sous le sol (SFO)~~ (relevé le 24 novembre 2026, e2e `traffic-free-camera`) — réglé le même jour (`825f1d45`)

- **Constat** : N796UA, un 777 garé à SFO (0,7 kt, `alt_baro` −200 ft numérique et non « ground ») étiqueté « −23 m », en vol sous le sol.
- **Cause** : `server/traffic.ts` ne le compte au sol que si `alt_baro === "ground"` ; beaucoup de transpondeurs au parking envoient une
  altitude-pression.
- **Correction** : `traffic/feed.ts` `groundedReport` : lent (< 35 kt), en palier et au plus au sol de l'aérodrome voisin (tuiles des
  pistes, altitude mer + géoïde) plus 270 m (baro) ou 60 m (géométrique) — au sol ; hélicoptères, planeurs, ballons, drones laissés à leur
  source. `controller/traffic.ts` ne dessine plus un avion en vol sous le sol du monde (posé dessus, sous 9 000 m). Test `traffic-ground.test.ts`.

## ~~OBC : `pi` introuvable après `obc-install` ; téléchargement de Claude Code coupé par Wisp~~ (relevé le 24 novembre 2026, e2e `obc`) — réglé le même jour (`6f493924`)

- **Constat** : `sh: pi: not found` (127) sur Alpine et Debian ; une fois, « wget: connection closed prematurely » sur les 130 Mo de Claude Code.
- **Cause** : sans `BUN_INSTALL`, `bun add -g` suit `XDG_CACHE_HOME` (`/tmp/.cache`) : `pi` dans `/tmp/.cache/.bun/bin`, hors PATH et en RAM.
  Le shim kw de Claude Code télécharge en flux, sans reprise.
- **Correction** : `BUN_INSTALL=$HOME/.bun` (obc-install, env invité, `profile.d`), `pi` lié depuis `bun pm bin -g` ; Claude Code
  téléchargé par `obc-install` sur le disque de données, repris par plage HTTP (8 essais), vérifié (zstd puis SHA-256 du manifeste).

## Ponts et routes : géométrie, supports et parité incomplets (21 novembre 2026)

**Établi en lecture du code `3a86f5e1` et sur entrées contrôlées, pas par une nouvelle observation en jeu.**
`deckBridge` calcule un profil continu mais construit des prismes à dessus horizontal ; trafic et contacts ne lisent
pas la même surface. Le constructeur ne distingue pas les bouts ouverts de tuiles des vraies culées. La recherche
du tablier par XY ne porte pas d'identité/niveau. Les ponts contournent le matériau routier partagé ; leur loin
emploie des dalles sur un plan de sol de cellule, sans hauteur de tablier pour les voitures. Les phases de pointillés
des routes repartent par segment. ~~Le nivellement `roadProfile/roadBank` existe comme fonctions, sans lecteur de
production appliquant ce profil au terrain et aux contacts.~~ (Lu depuis le 25 nov. 2026, `c87fb232` : `street-level.ts`, dans les
tuiles de relief nationales — le terrain et les contacts ensemble.)

Sonde du constructeur réel, cas **synthétique** de 100 m : marches jusqu'à 2,75 m ; ce n'est pas une mesure d'un
pont réel. Le cas de chaînage route/rail et la clé de dédoublonnage locale révèlent des risques reproductibles ;
aucun doublon trouvé dans les cinq records réels de Seine examinés. Les 37 tests unitaires ciblés passent,
sans prouver la continuité du tablier. Sources locales : `remote-results/bridges-analysis-probes.json`,
`remote-results/bridges-analysis-tests.log` ; sources de code et limites détaillées dans le
[plan Ponts et routes AAA](PLAN-PONT-ROUTES-AAA.md#2-existant-vérifié-et-causes-des-écarts).

**Suite proposée :** PR0–PR8/PR-R de ce plan, identité/profil communs avant finitions. Aucune correction implémentée
par la session documentaire ; J8 conserve sa clôture historique.

## ~~Grand carré d'ombre : récepteur hors profondeur des cascades~~ (21 novembre 2026, 07:44 UTC)

**Corrigé le 21 novembre à 08:01 UTC — commit `fix(shadows): prevent square terrain shadows on Earth and Moon`.** Le lecteur partagé contrôle la
distance du récepteur le long du Soleil, **en mètres avant normalisation**, dans la sélection et le fondu des
cascades. Hors volume, la suivante puis la marche/horizons reprennent. Même correctif pour la Terre et la
Lune (`encodeBodySunShadow`, cascade 0), sans agrandir ±20 km ni changer de texture/passe.

**Vérifié** : `sun-shadow-depth`, rapport `20261121-080037-MacBook-Pro-de-olivier`, fenêtre visible M1 Max :
1 test, 31 assertions, zéro erreur GPU/page. Treize cas sur le lecteur WGSL réel (plans proche/lointain,
carte vide, occultant, cascade suivante, fondu) ; A/A exact, huit cas réfutent l'ancien lecteur injecté.
La pose de Sam n'a plus le grand carré ; comparaison carte active/coupée : 2 211 pixels au seuil de 8 niveaux,
contre un bruit A/A de 1 668, sur 1 714 770 pixels hors interface. Lune à 30 km : 0 pixel au même seuil, A/A 0,
avec luminance médiane 117/255 (image non saturée). Lune à 5 km, Soleil rasant : couper toutes les ombres
du relief change 8 479 pixels contre un bruit A/A de 459 ; les ombres légitimes restent présentes.
Sources versionnées : `tests/e2e/sun-shadow-depth.e2e.test.ts`, `lib/sun-shadow-depth.ts`,
`lib/square-shadow-view.ts` ; captures et JSON dans `remote-results/sun-shadow-depth/`.
84/84 WGSL, TypeScript, Biome, inventaire du pipeline et 18 tests unitaires ciblés passent.

**Historique du diagnostic initial (07:44 UTC, avant correction).** Sur le M1 Max, arbre `b179e0b6`, pose fournie par Sam :
Monument Valley, latitude `36.876883648196284`, longitude `-110.51352643813274`, hauteur WGS84
`19829.09353049848 m` (environ 18 km AGL), temps `-3295162.2539921496 M` (`2015-07-27 22:33 UTC`).
Chargement par `game.load` puis `step(0)` ; coordonnées contrôlées, horloge gelée, sortie 2225 × 863,
échelle 0,75, données et shaders prêts. La simple copie des réglages laisse un rig de la scène précédente :
le premier essai a échoué sur les coordonnées et ne constitue pas une preuve d'image.

**Preuves locales** : sonde `tests/e2e/zz-square-shadow.e2e.test.ts` (ignorée par git), journal
`remote-results/square-shadow-20261121-depth.log`, captures et `state.json` dans
`remote-results/square-shadow-20261121/`, rapport `20261121-074407-MacBook-Pro-de-olivier` :
1 test passe, 6 assertions, aucune erreur de page/GPU. La carte de profondeur est lue par un compute
(`TEXTURE_BINDING` → tampon), avec scope de validation ; aucune copie illégale de `sunDepth` sans `COPY_SRC`.

- Référence A/A : 13 pixels diffèrent de plus de 8 niveaux de luminance, hors bandeau haut/marge gauche.
  Couper seulement `sunShadowOn` enlève le carré : 456 148 pixels s'éclaircissent de plus de 8 niveaux.
- Les cascades couvrent latéralement 374 943 pixels du sol raster (1668 × 647). La reconstruction de leurs
  récepteurs au centre des pixels en compte 274 834 hors profondeur `[0, 1]` à ±20 km ; cette sonde n'intègre
  pas la gigue sous-pixel. Exemple `(600,100)` : `dz=1.34549`, profondeur de carte **1**, soit un faux obstacle
  `ahead=13819.6 m`. Le lecteur ne vérifie que x/y, puis assimile ce fond vide à un occultant.
- À **±40 km**, sans couper les cascades, ces mêmes récepteurs sont tous dans la profondeur (`dz` maximal
  0,93875 contre 1,37749 à ±20 km) et le grand carré disparaît. Le retour à ±20 km le rétablit
  (12 pixels seulement diffèrent de plus de 8 niveaux de la référence). Ce changement de portée est un
  **témoin de diagnostic**, pas un correctif livré ni une recommandation de doubler la profondeur.

**Correctif proposé lors du diagnostic, désormais réalisé ci-dessus** : vérifier la profondeur du récepteur avant `sunCascadeRead` dans
`src/system/terrain-raster-hint.ts` (`sunShadowFarAt`), y compris pour la seconde cascade dans le fondu.
Une cascade sans couverture valide doit laisser la suivante, puis les horizons, prendre le relais.
Le « trou des niveaux 0–2 » n'explique pas le grand carré : une profondeur vide à 1 ne l'ombre que parce
que le récepteur dépasse lui-même 1. Un petit carré reste visible dans le diagnostic des ombres à ±40 km :
ne pas déclarer tous les défauts d'ombre résolus. À ce stade initial, aucun shader produit modifié, aucun coût GPU mesuré.
Le petit artefact relevé avec l'extension expérimentale à ±40 km n'a pas fait l'objet d'un correctif distinct.

## J9-3, prototype éteint : les feuilles proches beaucoup plus claires que la forêt (20 novembre 2026)

**Observé sur kerr-mini**, A/B/A `20261120-104528-j9-geometry-final-prototype`, source et captures dans
[la fiche J9-3](progress/j9/J9-3-PROTOTYPE.md). La géométrie proche est réellement dessinée, mais son feuillage tranche
par sa clarté et son aspect plat. Cause non isolée ; comparer normale, occlusion locale et matériau partagé, pas un facteur
arbitraire d'assombrissement. `nearTreeGeometryOn` reste **faux par défaut**. Le raccord brut à 80 m et les ombres encore
portées par les proxies sont d'autres limites connues du prototype ; lots J9-4/J9-5 avant acceptation. Aucun défaut nouveau
activé par ce levier dans les réglages produit.

## La couche lointaine de nuit : des carrés blancs éblouissants à l'horizon, **quelques secondes après un saut à la nuit** (relevé le 16 novembre 2026, PLAN-J8 J8-A)

**Requalifié (16 nov. 2026, ~18:28 UTC, kerr-mini, `j8-junction` `J8J_JUMP`)** : ce n'est pas un effet des matériaux. La nuit, sautée
depuis le jour avec les matériaux, compte **1 382 pixels blancs 3 s après le saut et 18 après 30 s** (16 sans la couche). La capture à
l'aspect générique prise 3 s après le saut en compte 1 315. Les runs précédents prenaient la capture avec matériaux juste après le saut et
les autres plus tard : la fausse piste. Un **transitoire d'une trentaine de secondes après un changement d'heure brusque** (`setDate`, les
commandes du temps), la couche lointaine présente ; non vu en temps qui s'écoule. `farMaterials` rallumé par défaut. Cause du transitoire
non cherchée (l'adaptation de l'œil, l'historique temporel des pixels lointains ?) — gravité faible.

**Revu le 20 novembre.** Une capture M1 Max de Toulon après un saut à la nuit montre des lignes orange dans le ciel
(`j8-junction-ab/after/a-toulon-nuit.png`). La capture plus tardive avec la couche des bâtiments lointains coupée ne
les montre plus. Le rejeu kerr-mini (`20261120-191626-j8-night-stabilized`) n'en montre pas à 30 s, avant ou après
la correction de la lueur. La durée et la cause de cette variante sur le M1 Max restent à établir.

**Ce qui suit est l'historique de l'enquête (la piste des matériaux, abandonnée).**


**État (16 nov. 2026, ~17:35 UTC)** : ouvert, non réglé ; la couche lointaine (`farBuildingsOn`, allumée par défaut) et ses matériaux
sont commités en local, **non poussés** tant qu'il dure.
- **Vu** (kerr-mini, e2e `j8-junction` `J8J_DIAG`, runs 20261116-172520, 173855, 180558) : à 23 h, vue de Hyères vers l'ouest à 350 m,
  à 10–20 km, des carrés blancs avec un halo et une rangée de points orangés à la ligne d'horizon.
- **Isolé** :
  - présents avec les quads et la marque lointaine ;
  - absents avec les boîtes seules (`farQuadPx` 0), avec l'aspect générique (`farMaterials` false, sans marque) et sans la couche ;
  - la marque passée de la fraction du code raster (62,5) au signe de g ne les a pas fait disparaître (moins nombreux) ;
  - le diagnostic local hors ligne (M1 Max, données partielles) ne les reproduit pas.
- **Contournement essayé, sans effet** (run 20261116-183705) : les quads sans matériaux, les boîtes avec — les carrés restent ; ils
  tiennent aux matériaux des boîtes **et** à la présence des quads (boîtes seules : rien ; générique : rien).
- **Correctif** (~17:45 UTC) : `farMaterials` false par défaut (l'aspect générique, sans marque) — 646eac75 et 17681f10, déjà déployés
  par une poussée de la session des approches, portaient le défaut ; les matériaux restent derrière le levier.
- **Sondé** (run 20261116-184609 → j8-probe2, `surfaceAt(...).vis` aux pixels blancs repérés sur la capture) : 21 sur 24 sont du **ciel**
  (texel nul), un seul un bâtiment lointain à 13,2 km (g −11 850 240 : ses matériaux) ; les carrés sont le **halo du flou lumineux**
  autour de quelques pixels de bâtiments lointains d'une luminance énorme (ou infinie) — à chercher dans l'ombrage de ces pixels avec la
  marque (le chemin qui ne la lit pas, l'aspect générique, ne les rend pas).
- **Piste** : la normale des quads (`atNg`, lue des dérivées de la profondeur sur un quad d'un à trois pixels, au bord du ciel) envoie
  peut-être leurs pixels dans la branche « toit » ou dans une lumière que la marque déclenche ; à mesurer pixel par pixel
  (`surfaceAt`, la normale et le g) sur le mini.

## Une scène proche vide après un changement de jonction — la caméra libre hors de la Terre, dans l'e2e de jonction seulement (relevé le 16 novembre 2026, PLAN-J8 J8-5)

**Corrigé (16 nov. 2026, ~20:15 UTC)** : **le défaut du jeu supposé plus bas n'est pas établi.** Un e2e nouveau, `free-camera-hold`
(la caméra libre sans appareil au-dessus de Toulon : gelée, le monde qui tourne 60 s, l'heure sautée d'une heure et remise, l'heure
remise monde gelé puis relâché, replacée gelée puis relâchée), **passe sur ce Mac et sur kerr-mini** : `jumpTo` porte déjà la caméra
libre (`rig.ts` `groundHold`). La caméra perdue tient à quelque chose de propre à la séquence de `j8-junction` (ses réglages J0, la scène
refaite à chaque jonction, ses captures), non trouvé ; contourné en gardant le monde gelé (8/8 propres). `tools.ts` non modifié.

**Enquête (16 nov. 2026, ~21:45–22:10 UTC, hors ligne — `E2E_EARTH_DATA=offline`, aucune requête)** : **reproduit sur kerr-mini**
(run 20261116-225401-j8j-run-offline, `J8J_RUN=1` : le monde qui tourne pendant l'attente, comme avant le contournement) — Toulon,
jonctions 0, 1, 2 km propres, à 3 km la caméra perdue pendant l'attente de la scène (« away-from-earth », `geoNow()` null, GPU 13,4 ms,
la date 15:31 : une minute de monde), **pas au saut d'heure** ; replacée (`viewAt`), elle revient. **Pas reproduit sur ce Mac** :
15 étapes complètes sur 15 propres (Toulon et Hyères à 0 et 1 km, la 4ᵉ interrompue ; deux séquences 0–3 km à Toulon ; une avec le fil principal bloqué 400 ms toutes les 2 s, `J8J_STALL`
— les à-coups d'une machine lente ne la perdent pas ; le pas du jeu borné à 0,1 s, le même pour l'horloge et la caméra). **Écarté** :
les réglages de J0 (`free-camera-hold` `FCH_J0=1` : la caméra tient ; avec `ship: false` l'appareil n'est pas changé). **Vu en passant** :
`geoNow()` sans appareil oscille de −730 à +306 m sous la caméra tenue (la vue, elle, ne bouge pas : `surfaceAt` constant) — à
comprendre, peut-être le même désaccord d'horloge. **Prêt** : un enregistreur image par image (`J8J_RUN` : la place de la caméra,
`held()`, l'horloge ; les images autour d'une perte écrites au journal) — à lancer sur kerr-mini après la zone de Paris (02:15 UTC). **Lancé** (11/17 ~01:00 UTC, kerr-mini, run 20261117-012051, hors ligne, deux séquences 0–3 km à Toulon) : **0 perte sur 8 étapes** cette fois (1 sur 4 au premier run) — le défaut rare ; l'enregistreur reste prêt (`J8J_RUN`).
**Suite (~22:30 UTC, ce Mac, hors ligne)** : le rig de la caméra libre (`controller/rig.ts`) suivi image par image — 11 281 images
le monde tournant, deux scènes refaites : **aucun recalage** (`rig.key` stable, « free|moon|earth »), le décalage au centre de la Terre
constant au mètre (6 368,539 km) ; le corps le plus proche toujours la Terre (le Ranger d'Artemis à ~2,6 milliards de km ; au démarrage,
avant `viewAt`, le rig le suivait à ~200 m — il bascule bien sur la Terre). **L'oscillation de `geoNow()` expliquée** : `ourNav` lit la
caméra à l'heure courante, le rig la place pour la fin de l'image — une image de mouvement de la Terre (30 km/s × 20–60 ms), un
artefact de lecture entre deux images, pas un déplacement (le décalage du rig, lui, ne bouge pas). L'enregistreur de `J8J_RUN`
porte désormais le rig (clé, corps, décalage) et le corps le plus proche : la prochaine perte sur le mini dira lequel change.



**Trouvé (16 nov. 2026, ~19:25 UTC, kerr-mini, `j8-junction` — l'état de la page relevé au blocage)** : `earthScenery` « away-from-earth »,
`camera.geoNow()` null — **la caméra libre n'était plus sur la Terre**. Deux causes, une même chose : le monde qui tourne pendant l'attente de la scène (l'e2e dégelait le monde à chaque étape), et la remise de l'heure. L'e2e remettait l'heure (`game.setDate`) après avoir placé la caméra
libre (`viewAt`, `ship: false`) : `tools.ts` `jumpTo` porte d'une heure à l'autre l'appareil près d'un sol (`s.ship`), **pas la caméra
libre sans appareil**, laissée là où était la Terre — l'image noire (l'espace), la scène vide, le GPU à 14 ms ; par intermittence selon
l'écart de temps. **L'e2e corrigé** (le monde gelé pendant l'attente, la caméra replacée après chaque saut d'heure : run 20261116-…-j8-jx-frozen, 8 étapes sur 8 propres). **Le jeu** : un joueur en caméra libre (mode photo,
sans appareil) qui change la date perd la Terre de vue — à porter comme l'appareil (`jumpTo`), hors du domaine du rendu : à régler par
la session qui tient la caméra et le temps.

**Historique de l'enquête** :


**État (16 nov. 2026, ~17:35 UTC)** : ouvert, non expliqué.
- **Vu** (kerr-mini, e2e `j8-junction`) : trois runs sur cinq. À Toulon, au passage de la jonction à 2 km (une fois à 1 km), la scène
  ne redevient jamais entière en 60 s :
  - `status` « ready », `quick` vrai, 0 bâtiment, `corridorM` 0, pas de `phases` ;
  - l'image entièrement noire, ciel compris (99,9 % des pixels noirs), le GPU à 14 ms ;
  - ensuite, à Hyères, des scènes rapides de 5 000 bâtiments seulement et un GPU à 19 ms.
- **Écarté** : une perte du périphérique (`graphicsDiagnostic`, aucun `device-lost`).
- **Non reproduit** : Toulon seul, quatre jonctions (run 20261116-181851) ; le run complet 20261116-172520.
- **Piste** : l'annulation de la scène en cours quand la jonction change (`scenery.ts`, `changed` → `cancel`) au moment d'une
  scène rapide ; l'e2e relève désormais l'état de la page au blocage (caméra, scène, tuiles, pipeline).

## Les ombres du décor à Paris : `earth-scenery` les juge « plus d'éclaircis que d'assombris » (relevé le 16 novembre 2026, J8-T)

**État (16 nov. 2026, 14:11 UTC)** : relevé par la session des approches, non étudié. C'est le domaine du rendu (les ombres du décor).
Depuis que le cache disque des e2e (J8-T) laisse `earth-scenery` atteindre sa vérification d'ombre à Paris (elle n'y arrivait jamais à
temps sur le réseau, 120 s), la comparaison avec et sans les ombres du décor échoue de peu, deux fois de suite. Le test veut plus de
pixels assombris (seuil de luminance de 4) que d'éclaircis dans la zone centrale ; il a obtenu 905 contre 921, puis 948 contre 1 007.
L'écart vient peut-être de l'image qui s'affine entre les deux captures, plutôt que des ombres elles-mêmes : à vérifier, l'image gelée
et convergée. Non lié au cache : les données sont les mêmes, seule l'attente change. En attente derrière PLAN-J8.

## ~~Un appareil qui roule glisse de côté par rapport à la Terre, 0,2–0,4 m/s, loin de 2067~~ (relevé le 16 novembre 2026, e2e `takeoff-axis`) — réglé le même jour dans `controller/motion.ts` ; deux autres intégrateurs à revoir

- **Constaté** (ce Mac) : à Edwards, le 10 juillet 2026, l'A320 au décollage, cap dans l'axe à 0,09°, finit 8,2 m à droite de l'axe à VR
  (le F-35 4,8 m) ; les pneus ne voient aucun glissement (angles de dérive ≈ 0,001°), ni vent ni braquage ; rien au Bourget ce jour-là, rien
  à Edwards en 2067 (la date par défaut). La position avançait ~0,3 m/s de plus que la vitesse ne le dit.
- **Cause** : l'horloge du vol est comptée en M depuis 2067 ; en 2026 (|t| ≈ 2,6·10⁶ M), un double ne la résout qu'à ~0,1 µs, et chaque
  sous-pas de 4 ms sur le train avançait l'horloge d'un pas arrondi pendant que l'appareil avançait du pas exact : 14 µs perdues par seconde,
  soit 0,42 m/s contre la Terre emportée à 29,8 km/s sur son orbite (calculé : `bun` sur `EPOCH_DATE`/`M_SECONDS` ; 0 en 2067).
- **Réglé** : `motion.ts` avance l'appareil du pas que l'horloge prend vraiment (`(t + dt) − t`). Vérifié : sonde 2,02 m → 0,24 m en 8 s ;
  `takeoff-axis` 7/7 (A320 et F-35, Le Bourget, la piste la plus proche, Edwards, la pluie : ≤ 0,1° et ≤ 0,9 m jusqu'à VR) ; vol et train
  unitaires 91/91.
- **Les deux autres intégrateurs** (relus le même jour) : `system/our-coast.ts` (la flotte en roue libre) avait le même schéma — corrigé de
  même ; `system/iss.ts` rend l'heure exacte et avance de `n × span/n` — pas concerné. Non mesuré en vol pour la flotte.

## La piste du HUD contre la piste dessinée : alignée ; les autres pistes des sites du jeu flottaient (réglé) ; la vue en mouvement non mesurée (relevé le 16 novembre 2026, question de Sam, e2e `hud-runway-drawn`)

- **Mesuré** (ce Mac, 10 juillet 2026, de jour) : au seuil puis 3 km en finale, chaque coin du contour HUD contre la bande dessinée et nivelée
  (`EARTH_RUNWAYS`, le sol dessiné) — Le Bourget 25, Edwards 23L (sites du jeu), Toulon-Hyères 05 et sa 13 (le géoïde +49 m), Madrid
  18R et ses trois autres : cap identique (0,000°), seuil 0,0 m, largeur et longueur identiques, ≤ 0,023° vu de l'œil. Les sites du jeu sont
  posés sur les vraies extrémités (OurAirports : Le Bourget 25 = 48,974 / 2,45825, 3 000 m ; Edwards 23L = 34,918858 / −117,857377).
- **Écart réel, réglé le même jour** : aux sites du jeu, le HUD trace les **autres** pistes (Le Bourget 03/21 et 09/27, Edwards 05L/23R et
  07/25, AP7a) d'après OurAirports, sur un sol que le jeu ne nivelle pas (seule l'orthophoto les montre). Leur contour était un plan plat au
  niveau du relief sous leur seul seuil : la 05L d'Edwards **24 m au-dessus du sol** (1,15° vu du seuil de la 23L, sa ligne au-dessus de
  l'horizon) pendant l'arrivée du relief, encore 7 m une fois chargé (la piste penche : 2 312 → 2 289 ft), Le Bourget 03/21 6,7 m. Désormais
  (`controller/lowthrust.ts`) : le niveau = la médiane du sol sous la longueur, chaque bout posé sur le sol dessiné sous lui — mesuré
  ≤ 2,1 m (0,09° au seuil, ≤ 0,03° en finale). L'alignement en plan avec la photo dépend d'OurAirports (non mesuré).
- **Non mesuré** : la vue en mouvement (le contour d'une image en retard en virage ou en roulis, un coût d'une image à 20–30 images/s) ;
  et les e2e où Sam a vu l'écart — à nommer (avec le bandeau, désormais citable) pour reproduire ce cas-là.
- **Piste** : (1) que Sam cite l'e2e et le scénario ; (2) une mesure en virage (le contour projeté contre les coins dessinés, image par image) ;
  (3) dessiner/niveler les autres pistes des sites du jeu comme celles du monde (ou ne pas les tracer au HUD).

## ~~Train oublié, l'alarme « GEAR UP · TOO LOW » ne sonnait jamais pour le Ranger ni la navette~~ (relevé le 31 décembre 2026, e2e `gear`) — réglé sur `fix/alarme-train`

- **Prouvé** par le vol simulé, plané vers Edwards : à 152 m sol, le Ranger vole à 175 m/s et la navette à 154 ; ils touchent à 133 et 116. Le seuil était de 98 m/s pour tous, celui d'un avion de ligne. Aucune alarme jusqu'au ventre.
- **Depuis** le 16 novembre (`21618024f`, l'entrée suivante) : avant, 300 m et 150 m/s. La sortie automatique du train est coupée par défaut : tout atterrissage à la main était concerné.
- **Réglé** : 200 m/s pour ces deux appareils, la même hauteur. Le train sort en 8 s ; il reste 36 s au Ranger, 25 s à la navette. Les avions gardent leur seuil. L'alarme demande une descente d'au moins 1 m/s : un passage bas en palier ne sonne pas, et coupée par Entrée elle ne resonne pas à chaque creux.
- **Gardes** : `tests/gear-warn.test.ts`, les deux planés en entier, train rentré puis sorti. L'e2e `gear` cherchait encore l'ancienne règle, à 250 m : il se place à 140 m.

## ~~L'alarme « GEAR UP · TOO LOW » en montée après le décollage et en croisière rapide~~ (relevé le 16 novembre 2026, captures des parcours-*, règle 13) — réglé le même jour (`game/gear-warn.ts`)

Observé (kerr-mini, runs `20261116-092121-r13-again`, `…-090328-r13-parcours`) : « MASTER WARNING · GEAR UP · TOO LOW » et « Too low,
gear! » (1) au décollage automatique du F-35 à Toulon-Hyères, à 34 m, en montée à +9 m/s, 98 m/s, train rentré par le décollage
(`parcours-debarquer`, 3-off-again) ; (2) en croisière sur ses maintiens, 680 m d'altitude, 275 m au-dessus des collines, 140 m/s, en palier,
à 4 km de LFTZ (`parcours-camera`, 2-back-aboard). Cause lue : `controller/computer.ts` `gearWarn` — tout avion en l'air sous 300 m du
sol **et** sous 150 m/s, train rentré, quelle que soit la phase ; un avertisseur réel (GPWS mode 4) ne s'arme qu'en descente ou en approche
(environ < 150 m, < 100 m/s), et pas au décollage. **Non corrigé** (un système de vol : son cours, VOL-AVIONS, et son e2e) — à la session
qui tient le vol. Les tests de la règle 13 ne l'assertent pas encore (l'alarme n'est pas dans `flightState`).

- **Réglé (16 nov., session 1feb2f7f)** : `game/gear-warn.ts` — le mode 4A d'un GPWS (comme la voix EGPWS de l'A320,
  `a320/sound/callouts.ts`) : train rentré, sous 152 m sol (500 ft) et 98 m/s (190 kt), en descente, jamais dans la montée initiale (de
  l'envol à 457 m sol) ; `computer.ts` `gearWarn` le lit (HUD, voyant, annonce « Too low, gear! », crew). Les deux cas des parcours-* sans
  alarme, une approche basse et lente train rentré toujours alarmée : `tests/gear-warn.test.ts` 3/3. VOL-AVIONS, COCKPIT, cours.

## ~~Relancer une approche après une prise de manche ouvre un débriefing « F 0,0/20 » en plein vol~~ (relevé le 16 novembre 2026, `parcours-meteo`) — réglé le même jour (`controller/instructor.ts`)

Observé (run `20261116-095016-r13-meteo2`, 3-after-stick) : après le manche tenu 1,5 s pendant l'ILS de LFTH, `camera.ilsStart("LFTH")`
(l'appel de la roue et de TARS) relance l'approche ; l'approche précédente, reprise au manche, est notée « DEBRIEF — ILS APPROACH F 0.0/20 »
dans un panneau qui couvre la vue pendant le vol (« Intercept 4 s », « Within tolerance 0 % »). Un débriefing de l'approche abandonnée en plein
vol, au moment où le pilote la reprend, gêne ; à décider (le noter seulement à l'atterrissage, ou ne pas noter une approche reprise au
manche puis relancée). Non corrigé — à la session des approches.

- **Réglé (16 nov., session 1feb2f7f)** : l'instructeur ne débriefe une approche qu'à sa vraie fin — sur les roues (arrondi touché,
  roulage) ou remise de gaz ; abandonnée ou relancée (`ilsStart` la remet « vers l'IAF »), elle n'est pas notée. Test
  `tests/instructor.test.ts` (relancée vers l'autre bout : aucun débriefing ; ramenée et posée : un) — témoin : sans la correction, il échoue.

## Le détail procédural au-delà du couloir d'approche de J7-1 : 4 485 extrémités où il dépasse les données de plus de 300 m (relevé le 16 novembre 2026, `scripts/approach-detail-beyond.ts`)

Mesuré (sans navigateur, carte mondiale `relief-high.bin` et l'échantillonneur du jeu sans tuiles) : sur l'axe de chaque extrémité de
piste du monde de 10 à 18,5 km — au-delà du couloir de J7-1 (7128cffe, 10 km), jusqu'au point initial —, l'excès du sol avec détail
sur les données : < 50 m pour 54 534 extrémités, 50–100 m 3 302, 100–200 m 3 009, 200–300 m 1 584, **> 300 m 4 485** (6,7 %). Les données
dégageant la pente de 150 m et plus, le détail vient à moins de 90 m de la pente sur 2 294 extrémités et **la traverse sur 1 607** — pires :
l'Altiplano bolivien (SLCB 05 : −444 m à 10,3 km, données +282 m ; SLCB 14 : −672 m à 18,5 km ; SLLP, SLOR, SLSU, SLUY), le Chili (SCCF).
Effet : les paliers des jonctions (300 m au-dessus des données — décision de Sam du 16 nov., PLAN-APPROCHES §9 q. 4) et la pente entre
10 et 18,5 km peuvent passer dans un relief inventé. **Vu en vol (16 nov.)** : F-35, ILS 32 de Cochabamba (`APS_ONLY=SLCB:32`, sans tuiles) —
avec les paliers de la jonction (les données + 300 m), deux remises de gaz sûres (au plus près 453 m du sol) ; les paliers retirés pour
l'essai (une approche réelle volée « comme publiée »), il percute le relief **10,9 km avant le seuil** à −9 m/s — là où le détail
dépasse la pente de 431 m (hors du couloir) ; vers 5,5 km la carte grossière elle-même passe sur la pente (la vallée comblée). Les
paliers restent donc (un filet tant que le sol dessiné n'est pas le relief).
**Après le couloir prolongé à 18,5 km (8b683069, 16 nov.)** : l'axe est propre ; mais `bun scripts/approach-detail-beyond.ts --joins` (les deux
jonctions de la campagne, hors du couloir) : sur **2 712 extrémités** une branche prévue passe sous le sol avec détail (3 155 à moins de 50 m) —
vent arrière à 6 km de l'axe, base, point de jonction ; pires sur l'Altiplano (SLCB 32 DW −450 m, SLOR 09 DW −334 m). **Question posée à Sam
(sans réponse, 16 nov. ~08:00 UTC)** : paliers des jonctions pris au plus haut des données et du sol dessiné hors du couloir (recommandé —
aucune approche refusée de plus), ou aplanir sous les jonctions, ou borner le détail. Rien changé en attendant. Piste (session du rendu,
`game/runway-grade.ts`) : le couloir prolongé jusqu'au point initial (18,5 km) ou à la jonction (16 km + la base), et/ou l'amplitude du
détail bornée là où les données sont planes ; côté approches, si besoin, les paliers pris au plus haut des deux sols hors du couloir.
**Réglé côté approches (16 nov., 16c3eabb — Sam : « Sol dessiné »)** : les paliers des jonctions au plus haut des données et du sol dessiné
(`groundJoinMsl`) ; sur un échantillon de 1 673 extrémités, sous le sol 54 → 0, à moins de 50 m 63 → 0. Les pentes restent sur les données.

**Couloir prolongé au point initial (11/16 07:29 UTC, PLAN-J7 J7-1, décision de Sam ~07:05 UTC : « prolonger à 18,5 km »)** —
le cône continué au même évasement (~±460 m à 18,5 km), fondu 300 m ; seul le détail retiré. **Vérifié** (kerr-mini, e2e
`j7-approach-ground`, `AG_FIELD`/`AG_RWY`, A/B contre 42c5887f) : sous l'axe de 3 à 18,2 km le sol touché égale les données (0,0 m) à
OIFK 11 et à **SLCB 05** — où le détail retiré atteignait **+770 m** (14 km : 3 528 m contre 2 758 m de données) ; hors du couloir le sol
inchangé ; parité GPU du zonage (`ellipsoid`) ; J0 sans coût (GPU p50 49,4–49,8 contre 49,5–50,2 ms). **À dire** : sur l'Altiplano les flancs
du couloir dans un détail de cette ampleur sont presque des falaises (138 m pour 50 m dans le fondu de 300 m) — réglage révisable sur la
planche. **Non vérifié** : le vol `APS_ONLY=SLCB:32` sans paliers (l'essai annulé par la session des approches) ; avec eux, le F-35 remet
les gaz deux fois (jamais sous 551 m) — à la session des approches de rejouer sa mesure.

## L'e2e `ellipsoid`, son second test (« the live polar renderer … ») expire à 300 s sur kerr-mini (relevé le 16 novembre 2026)

Observé : `the live polar renderer keeps WGS84 geometry and altitude when Earth textures are unavailable` expire à 300 s, trois fois
sur kerr-mini le 16 nov. (runs `…-j71-ellipsoid`, `…-j71-polar`, et `…-j71-polar-before` **sur 23ea4135, avant J7-1** : l'échec ne vient
pas de J7-1). Le premier test du fichier (la parité GPU de la géométrie et de `runwayGrade`) passe. Non analysé : sa page (320 × 240,
sans textures de la Terre) attend `__bh.renderer.lastNear` — sa première image, peut-être un noyau compilé à froid au-delà de 300 s sur
le mini, ou une attente qui ne vient jamais. À rejouer avec la sonde et `waitProgress` (J7-4, la santé).

## ~~L'A320 ne se repose pas à OIFK 11 après un rebond~~ (relevé le 15 novembre 2026, e2e `approach-sample`, APS_CRAFT=a320, kerr-mini) — réglé le 16 novembre 2026 (J7-1)

Observé : l'approche construite d'OIFK 11 (Kerman, 1 056 m, montagnes à 20 km), sans tuiles fines ; arrondi à 13 m au lieu de 15 (le sol
monte sous la finale : 12, 22, 17 m d'un instant à l'autre), contact, ROLL OUT, rebond ; la pente de trajectoire à +20°, l'alpha floor
et son TOGA LK. Avant le correctif d'AP10b, l'A320 montait à 6 km en ROLL OUT, sans guidage. Désormais : remise de gaz (manettes TOGA,
GA TRK/SRS), nouveau tour ; mais le second passage arrive au-dessus de la pente (OP DES à −8°), traverse le faisceau sans capter le G/S,
ALT* à 168 m du sol, puis OP CLB — pas posé en 20 min. Cause supposée : (1) le détail procédural du relief (`earthDetail`) sous la
trouée d'approche — des bosses de 10 à 50 m avant le seuil d'une piste aplanie ; (2) la jonction refaite après une remise de gaz
au-dessus de la piste (`joinFrom` depuis l'axe, l'altitude de la remise de gaz gardée) trop haute pour une capture du G/S par en
dessous. Piste : la question 4 de PLAN-APPROCHES §9 — **décidée le 16 nov. : les données seules** (les pentes jugées sans le détail) ; **demandé
à la session du rendu : aplanir le détail sous les trouées d'approche des pistes du monde** (`terrain.ts`, comme sous la piste — la
collision le garde aujourd'hui) ; côté approches : une jonction après remise de gaz qui redescend sous le faisceau avant l'interception.
Rejoué le 16 nov. sur le juge des données : toujours non posé (le détail sous la trouée inchangé).
**Cause établie (16 nov., 03:30 UTC)** : le « rebond » n'est pas un atterrissage — le FLARE se déclenche **4,0 à 4,6 km avant le seuil**,
14 m au-dessus du sol : sous la finale d'OIFK 11 les données sont plates (1 036–1 049 m de 3 à 6 km), le sol de la collision, avec le
détail procédural, monte à 1 122–1 248 m (+75 à +205 m) — le faisceau (1 313 m à 4,6 km) passe à 65 m de cette bosse inventée.
Côté approches, réglé : la jonction après une remise de gaz prend le vent arrière du côté du relief bas (`planJoin`) — le second
passage se stabilise désormais sur LOC/G/S ; il rebondit à la même bosse. **Reste entièrement à la session du rendu : le détail
procédural aplani sous les trouées d'approche des pistes du monde** (`terrain.ts` `earthDetail`, comme sous la piste) — **planifié :
[PLAN-J7](PLAN-J7-FLUIDITE.md) J7-1** (16 nov., session d'analyse), son critère : `approach-sample` A320 posé à OIFK 11.
**Réglé (16 nov., 06:00 UTC, J7-1)** : le détail procédural retiré sous le couloir d'approche de chaque extrémité de piste d'un aérodrome
réel (largeur + 80 m au seuil → ±300 m à 10 km, fondu 300 m ; `game/runway-grade.ts`, le même calcul pour la collision, le décor et le
WGSL) ; à OIFK 11 le sol de l'axe passe de bosses jusqu'à 1 245 m aux données (1 051 → 1 012 m de 3 à 10 km). **L'A320 s'y pose**
(`approach-sample -t mountain`, APS_CRAFT=a320, run `20261116-061434-j71-oifk`, note 20).


## ~~La vue « Les aurores sur les fjords des Lofoten » volée en plein jour quand la date du jeu est en été~~ (relevé le 14 novembre 2026, e2e `s2-views`) — réglé le même jour

- **Constat** : l'e2e `s2-views` échouait dans sa suite complète, pas seul : après les Alpes (`setDate` au 10 juillet), la vue des aurores
  démarrait à midi, le Soleil à 43°, sans aurores (leur bit de noyau jamais posé, l'œil adapté au jour). Seule, elle prenait la date
  de l'horloge (novembre), nuit noire.
- **Cause** : `views.ts` cherchait « une heure après le crépuscule » à −12° dans les 36 h. À 68° N, de mai à août, le Soleil ne descend
  jamais à −12° : `null`, puis le repli `?? now`.
- **Correction** : `nextDusk` passe aux jours suivants, jusqu'à la première nuit qui descend 4° plus bas que −12° (depuis le 10 juillet :
  le 8 septembre, 21 h 34 UTC, Soleil à −14,8°). La carte dit « La prochaine nuit noire ». Test `s2-views` (unité) 5/5, e2e 6/6, capture.

## ~~Le piéton passe sous le ventre du Ranger posé ; trois autres échecs des e2e du piéton~~ (relevé le 15 novembre 2026) — réglé (le train l'arrête) ; les trois autres non reproduits

- **`character-aaa` « in front of the landed vessel »** (40 et 43 pas dans la boîte de la coque, deux lancements). Sonde : le piéton marche
  vers le centre de la coque et passe **sous** le ventre, entre les roues du train. Le point le plus bas du maillage est 1,85 m au-dessus de
  ses pieds, sa capsule mesure 1,80 m ; la collision sur les vrais triangles (`vesselBlocked`, BVH) ne le bloque jamais, la boîte ne le
  touche qu'à un coin (43 pas sur 1 200). (Capture prise, non commitée : le budget de 600 Mo de binaires est atteint.) Le code de collision
  (`controller/character.ts`, `system/collide.ts`) n'a pas changé depuis le 30 octobre. Au commit 6aee50fe (13 nov.), le même test échouait
  autrement : le piéton s'arrêtait à 4,2 m de la boîte. Ce n'est donc pas une traversée de la coque : l'hypothèse du test (« la tête
  heurte le bord ») ne tient plus, à quelques centimètres de sol ou de hauteur de pose près. **Tranché par Sam (15 nov.) : « viser une
  roue ».** En le faisant, un vrai défaut est apparu : le **train du Ranger n'était dans aucune collision** (son maillage, `gear-mesh.ts`,
  à part de la coque ; la sonde au sol trouvait 0 cellule bloquée), et le piéton traversait les roues. Réglé : `controller/character.ts`
  ajoute le train sorti (sa BVH, faite une fois) à `vesselBlocked`. Le test marche vers la jambe la plus proche : 76 cellules bloquées,
  arrêté à 0,59 m, 0 pas dedans ; tests du piéton 54/54.
- ~~**`character-aaa` « the light on foot »** : `renderer.characterLight()` rend `null` (Lune) ; **« after a teleport »** : le décor
  `degraded` au lieu de `ready`. **`character`** : `variantReady && calibrationReady && !hdLoading` jamais vrai en 240 s.~~ **Non
  reproduits** le 15 nov. (~05 h 30 UTC) : `character` 2/2 et `character-aaa` 4/4 au même endroit. Une sonde avec les réglages exacts
  de `character` trouve les trois signaux prêts en 0 à 40 s par corps. Échecs passagers (machine chargée par les séries d'e2e de la nuit,
  ou corrigés entre-temps par la session du rendu), à surveiller.
  **Repris par la session du rendu (2026-11-15 02:49 UTC)** : sur kerr-mini, « the light on foot » et « after a teleport » **passent** (la charge de ce
  Mac pendant la mesure, supposée). `character` **réglé** — deux défauts du jeu : (1) une tuile de relief refusée par le réseau restait
  « en attente » pour toujours (aucun parent pour la remplacer) : `earthSettled` jamais vrai sur la Terre — le test bloque ses hôtes (`tiles:
  false`), 528 tuiles ; une photo ou un rendu hors ligne y aurait attendu sans fin — `earth-tiles.ts` : une tuile en échec compte comme échouée
  (`tests/earth-tiles.test.ts`, témoin positif) ; (2) puis, au chargement d'une sauvegarde, « Destroyed texture (RG16Float 1440×810) used in a
  submit » : le rendu du piéton détruisait sa texture d'occlusion au milieu d'une image où l'appareil l'avait déjà lue — `character-renderer.ts`
  les lâche au lieu de les détruire. `character` 2/2 sur kerr-mini ; son attente dit maintenant ce qui manque.
- ~~**`offline-settings`** : la zone hors ligne pas prête en 420 s~~ — réglé le 15 nov. : relancé seul, le même échec, mais la zone
  **avançait** (7 296 / 8 038 chaînes à 421 s, 0 échec, les dernières tuiles de l'IGN plus lentes que les premières). Le plafond fixe
  était trop court pour un téléchargement réseau. L'attente suit maintenant la progression (dite toutes les 30 s ; échec si elle
  s'arrête 150 s ou dépasse 15 min). 4/4, la zone prête en ~340 s (391 Mo).

## ~~« Climb, climb! » pendant tout le contact d'un ravitaillement en vol~~ (relevé le 14 novembre 2026, capture de l'e2e `aar`) — réglé le même jour

- **Constat** : pendant le contact, l'annonce « Climb, climb! » (signée RANGER). Sans tête, sur le vol automatique : le TCAS donne des RA
  pendant toute la phase au panier (environ 3 000 pas, « climb » et « descend » en alternance).
- **Cause** : le ravitailleur, à quelques mètres, se rapproche lentement. Pour le TCAS II, c'est un intrus dans son volume, en rapprochement.
- **Correction** : le TCAS passe en TA ONLY pendant un ravitaillement (`tcasAdvise(…, taOnly)`, `controller/radar.ts`), comme le fait un
  pilote ravitaillé. Tests : `tcas.test.ts` (même géométrie : RA, puis TA en TA ONLY), le vol automatique de `aar.test.ts` (0 RA). RADAR.md et .fr.
- **Non tranché** : les annonces sont signées « RANGER » sur tous les appareils (`ui/subtitles.ts`, la voix des annonces), F-35 et A320
  compris. Un choix de nom, laissé tel quel.

## ~~Le ravitaillement en vol automatique jamais autorisé : l'avion dépasse le panier à 5 m/s~~ (relevé le 14 novembre 2026, e2e `aar`, `crew-aar`) — réglé le même jour

- **Constat** : `aar` 1/3, `crew-aar` 2/3 (« cleared » jamais vrai en 90 s, pas de contact en 300 s). Sonde : la loi approche à 4–6 m/s,
  dépasse le panier et va jusqu'à 237 m devant lui. Sa manette passe de 0 à 1 (en 4 s : 251 fois 0, 41 fois 1).
- **Cause** : `aarJet` dérive notre vitesse de nos places successives (`(P.p − lastP) / dt`). Or la place lue est celle que le pas
  précédent a laissée : le déplacement mesuré appartient au `dt` d'avant. Aux images inégales du jeu (8, 16, 25 ms), la vitesse lue alterne
  70 et 680 m/s. Les tests sans tête, à pas égaux (1/30 s), ne le voyaient pas.
- **Correction** : `controller/aar.ts` divise le déplacement par le pas qui l'a produit (`lastDt`). Nouveau test sans tête sur des pas inégaux
  (échoue sur l'ancien code, passe sur le nouveau) ; `aar.test.ts` 4/4 ; e2e `aar` 3/3 (5 934 kg à bord), `crew-aar` 3/3.

## ~~La vidéo brouillon de la bande-annonce : 25 à 45 s par image en vol bas (e2e `s3-replay`, aucune image en 120 s)~~ (relevé le 14 novembre 2026) — réglé le 15 novembre 2026

- **Constat** : ce Mac en fenêtre visible. `replay.video(true)` acceptée, mais une image toutes les 25 à 45 s (prévu : 250 ms en brouillon) ;
  les 240 images d'un brouillon auraient pris 2 à 3 heures. Les deux tests suivants échouaient en cascade (« Un rendu est en cours »).
- **Cause** (sonde, toutes les 10 s) : l'image a ses échantillons (`offlineState.progress` 1, puis jusqu'à 1 884 spp), mais
  `renderer.ts` ne la dit finie que quand `earthSettled` est vrai. En vol bas à 250 m/s, chaque image déplace la caméra, et
  `earthTiles.anyPending` (parfois le décor) reste vrai pendant des dizaines de secondes. Aucune compilation en cours.
- **Correction** (`src/renderdialog.ts`, sans toucher au moteur) : une image **brouillon** est prise 1,5 s après avoir ses échantillons,
  même si des tuiles arrivent encore. Une vidéo finale attend toujours ses données (rien n'entre entre deux images). Après : environ
  une image toutes les 2 s, `s3-replay` 6/6 (brouillon de 239 images).

## ~~La pastille « Compiling the ray tracer for this scene » reste affichée sur une scène immobile~~ (relevé le 14 novembre 2026, e2e `a320-deck`) — corrigé le 16 novembre 2026

> **16 nov. 2026, 10:53 UTC — corrigé (PLAN-J7 J7-4)** : la cause était celle notée ci-dessous ; la phase convergée ferme maintenant la
> pastille (`noteSceneTracer(false)`, `src/renderer.ts`) avant son retour anticipé. `a320-deck` l'asserte au départ (8/8, ce Mac) ; son
> témoin (le correctif coupé) voit le défaut : « Compiling the ray tracer for this scene · 0 s » au départ, le test rouge.


- **Constat** : A320 au sol au Bourget (`lineUp`), vue cockpit, ce Mac en fenêtre visible : la pastille du bas affiche « Compiling the
  ray tracer for this scene · 2 s », figée, pendant au moins 60 s. Lus toutes les 10 s : `renderer.tracerSettled` vrai, `compilesPending` 0,
  `compilingNow` vide. Le joueur voit une compilation qui ne finit pas. L'e2e qui attendait ce texte perdait 240 s à chaque lancement.
- **Cause probable** (non corrigée : `src/renderer.ts`, le périmètre de la session du rendu, prévenue) : `noteSceneTracer(!traced)` n'est
  appelé que hors de la phase `converged` (l. ~12551). Le retour anticipé de la phase convergée passe avant. Quand l'image converge,
  le stage `scene-tracer` n'est jamais fermé.
- **Côté tests** : les 8 e2e de l'A320 attendent maintenant `app.settled(60_000)`, pas le texte.

## ~~Le jeu ne démarre pas sur un GPU à 16–18 textures échantillonnées : `seaFft` non résolu dans trace.wgsl~~ (relevé le 14 novembre 2026)
— réglé le 14 novembre 2026

**Cause établie** : la coupe de la mer FFT (`sea/fft-gpu.ts` `seaShader`) retirait la liaison et la région `seaWavesFft`, mais `seaSkyRadiance`
(le ciel que la mer reflète, PLAN-MER S5, couche `SEA_SKY_LAYER` du même tableau de textures) la lisait hors de cette région. **Réglé** : ses
marqueurs et son substitut (les harmoniques de la sonde, `nearE`, comme la mer d'un autre monde ; sur la Terre son poids y est 0) ; `seaShader`
refuse une source sans ses marqueurs. **Gardes** : `tests/tracer-limits.test.ts` (40 compositions de 16 à 48 textures, 8 à 16 tampons : aucune
liaison coupée encore nommée ; témoin positif : l'ancien `seaShader` y nomme `seaFft`, `seaSamp`) ; `check-wgsl` compile le traceur composé à
16 et 18 textures (84/84 ; l'ancien : « 9371:29 unresolved value 'seaFft' »). `site-smoke` `gpuTextures=16` OK en 8,6 s, `24` OK. **En CI après le
correctif** (run 43636295115, 62b99b61, SwiftShader) : le traceur compile (`shader-validation`, `core-pipeline-compilation@9395`,
`tracer-compilation@11523`), puis « WebGPU device lost: Device was destroyed » / « Instance dropped in popErrorScope » — le processus GPU de
Chrome tombe aux premières images (la page ne détruit pas le device : `release`/`simulateLoss` seuls l'appellent) ; **autre cause, non
cherchée** : le dessin émulé par SwiftShader (trop long, mémoire ?) ; non reproduit ici (Metal). L'étape `site-smoke` reste informative. **Depuis 9efb03a4 (session audit, choix de Sam « la fumée en porte »)** : l'étape est une porte jusqu'au renderer (`--until renderer` : les shaders compilés) ; la perte de l'appareil qui suit est rapportée, pas comptée. **Non reproduit avec SwiftShader sur macOS (14 nov., `site-smoke --swiftshader`)** : l'adaptateur « swiftshader » (16 textures) crée le renderer en 19 s et dessine la première image à 26 s, sans perte — la chute du runner tient à son Linux (le Vulkan de SwiftShader, la mémoire du runner), pas aux limites de SwiftShader. Le constat :

**Constat (observé, CI et ce Mac)** : le site construit, ouvert par `scripts/site-smoke.ts` sous SwiftShader en CI (16 textures, 10 tampons de
stockage par étage), affiche « trace.wgsl failed to compile: 9370:29 unresolved value 'seaFft' » — pas de jeu (runs 43632741249, 43634230192).
**Reproduit ici** : `bun scripts/site-smoke.ts _site --hash "scene=game:artemis&gpuTextures=16"` → le même texte (9350:29) ; avec
`gpuTextures=24` → OK. **Cause probable** : `seaFft` (@binding(33)) n'existe que si `maxSampledTexturesPerShaderStage >= SEA_TEXTURE_LIMIT`
(19 — `renderer.ts:1372`, `sea/fft-gpu.ts:34`), ses usages (trace.wgsl ≈ 9232–9253, la mer FFT du 10 nov.) restent dans la variante compilée
sans lui. 16 est la limite par défaut de WebGPU : des appareils modestes sont touchés. **Domaine du rendu** (trace.wgsl) : signalé à sa session
le 14 nov., non corrigé ici. `check-wgsl` (82/82 en CI) ne compile pas cette variante.
## ~~Des rayures horizontales dans le ciel de nuit, l'exposition relevée~~ (relevé le 14 novembre 2026, J0 `nightfloor`) — non reproduit en
régime établi : un transitoire

**Repris (mesuré, kerr-mini, même jour, phase J0 `nightbands`)** : même vue, même heure, +6 IL réglés avant d'attendre le traceur compilé — la
profondeur des bandes (le saut moyen d'une ligne à la suivante sur la moyenne) **1,0–1,6 %** dans les cinq cas : tel que dessiné, convergé
(4 s de plus), chaque rayon tracé (`realtimeSubsampling` 1), le raster ombré en entier sans résolution dynamique, le pipeline tracé ; aucune
bande à l'image. Les bandes du premier relevé venaient 20 images après un saut d'exposition de 6 IL, monde figé : **un transitoire de
l'historique** après un changement d'exposition, pas un défaut du ciel. Le constat d'origine :

**Constat (observé, kerr-mini, J0 à 21:40 UTC — Soleil −19° —, vue quarter, exposition du jeu + 6 IL)** : le ciel au-dessus de l'horizon fait des
bandes horizontales régulières, une période de ~10–11 lignes de l'image, la luminance (canal vert, colonnes 200–600) allant de 7 à 24 d'une
bande à l'autre. À l'exposition du jeu, invisible (le ciel ~0). **Cause non cherchée** (supposées : le sous-échantillonnage du temps réel par
blocs, ou un ciel dessiné par bandes, au bruit d'une nuit très sombre amplifié). **Piste** : la même vue à +6 IL monde figé, un raster ombré
en entier (`earthRasterShading: "every"`), puis le tracé seul ; la photo de nuit (mode photo, exposition longue) la montrerait.

## ~~Le sol éclairé comme de jour au crépuscule nautique (Soleil −5 à −10°)~~ (relevé le 14 novembre 2026, sonde de cohérence J0) — réglé le 14 novembre 2026

**Constat (mesuré, kerr-mini, J0 `coherence` et `twilightdim`, 14 nov.)** : de −7,5 à −9° de Soleil, le ciel que prend le sol (`liteSky` :
`skyFlat`, ou le plancher de nuit) valait **115 à 185 fois sa propre table** (`skyIrradiance`) et ~500 à 740 fois la référence calibrée du
crépuscule (`twilightGround`), quand l'appareil recevait la table (×0,88–0,93) : à l'image, une mer bleue et des collines vertes de plein jour
sous un ciel de crépuscule, l'appareil 70 à 160 fois plus sombre que le sol. **Cause** : `skyFlat` revenait, quand le ciel de la caméra est
trop sombre pour être mis à l'échelle (son Soleil sous ~−4°), à « l'ancien modèle » — un dixième bleuté du Soleil, `smoothstep(−0,18 ; 0,25 ; μ0)`,
éteint seulement vers −10,4°. **Réglé** : un lieu pas plus éclairé que celui de la caméra (son Soleil pas plus haut, son éclipse pas moins
profonde) prend le ciel de la caméra ramené à lui (facteurs ≤ 1) ; un lieu plus éclairé (vu d'orbite, hors de l'ombre de la Lune) garde
l'ancien modèle. Levier de mesure `TUNE_SKYFLAT_DIM` 0 (l'ancien, `renderer.tune`), à retirer avec J3-R. **Mesuré après** (A/B, 3ᵉ passage) :
le sol 0,94–0,97 de sa table, l'appareil / le sol 0,92–0,95 ; à l'image le sol 125,6 → 69,8 (20:00) et 85,3 → 25,6 (20:10), A/A ≤ 1,5. `twilight-sky`,
`eclipse-raster` (Burgos), `night-views` passent. **Puis (même jour, ~19:45 UTC)** : à −10…−13° l'appareil 1,7–1,8 fois le sol — au pied du
`smoothstep`, le rapport de deux nombres presque nuls amplifiait un écart de ~0,05° entre la hauteur du Soleil de la cuisson et celle du sol
(la place de la caméra 0,54 de sa table à −10,2°, rien au-delà de −10,4°) ; **réglé** (à 0,17° près de la caméra, sa table entière) : appareil /
sol **0,87–1,08 de −7,5 à −12,7°**. **Reste**, voulu : sous −15°, l'appareil 0,24–0,56 fois le sol — le plancher du sol (`EARTH_NIGHT`, ~0,01 lux,
cinq fois le ciel réel d'une nuit sans Lune « pour que le sol se devine », calibrage Q2) quand l'appareil reçoit le ciel tracé, proche du
réel : donner ce plancher à l'appareil serait un choix d'image (PLAN-J3 §8).


## ~~Les états de la galerie du HUD périmés : le final de Le Bourget remet les gaz, le Lander tombe de 27 m~~ (relevé le 13 novembre 2026, e2e `report`) — réglé le 14 novembre 2026 : les états 05, 06 et 09 refaits sur le sol d'aujourd'hui

**Réglé (observé, kerr-mini et ce Mac, 14 nov.)** : 05 (le plané) et 06 (le final) sont ceux du labo de vol (`LAB_STATES=1 bun scripts/flightlab.ts run --only '^entry-bourget-i51$'`, PASS, posé à 0,9 m de l'axe ; 06 = le passage au profil `outer`, 14 km du seuil, 2,5 km de haut, la carte « on the final » et son graphe) ; 09 est le Lander en descente sous l'autopilote d'atterrissage, 147 m au-dessus de la piste de Kennedy (enregistré par `hoverOver` + `setAuto("land")`, comme l'original : un état en vol, pas posé). Rechargé, il se pose (« Touchdown on Earth · 0,7 m/s down », nouveau test de `saves`). Les sept e2e de la galerie passent sur kerr-mini : `hub-graph` 1/1, `hub-card` 2/2, `telemetry` 1/1, `hud-layout` 10/10, `saves` 4/4, `saves-storage` 4/4, `report` 4/4. Les états 01–04, 07, 08, 10 n'ont pas été refaits (`hud-layout` et `saves` passent avec eux). Trouvé en route : un état pris **en roulage** après le toucher (le Lander posé, le Ranger qui roule) a `ship.landed = null` alors que son résumé dit LANDED : son sol n'est pas dans la sauvegarde (`landed` ne lit que `ourLanded`, pas `rolling`). Comment il se recharge, temps en marche, **non vérifié** (mes sondes l'ont lu temps arrêté : voir E2E-VOLS §7) ; à suivre si une sauvegarde au roulage doit valoir (E2E-VOLS §7). Le constat d'origine, gardé :

**Constat (observé, e2e headed sur ce Mac, 13 nov. 22:50–23:20 UTC)** : `tests/hud/states/06-final.json` (7 oct. 2026) chargé, l'autopilote d'entrée
du Ranger remet les gaz dès les premières secondes — « Go-around: 1718 m off the axis at the minima » — et ne se pose pas en 90 s ; **même chose
avant les lots de sauvegarde du 13 nov.** (arbre de travail à f84bee82 : « 1713 m off the axis »). `09-lander-descent.json` (le Lander 0,6 m au-dessus
de son contact) part à 27 m : 23 m/s, train cédé, pas de carte ; la protection du sol (X1b, 18 oct.) le mettait d'abord en stationnaire.
**Cause supposée** : le sol passé au WGS84 et au géoïde (I0, 23 oct.), et les sites posés sur leurs vrais seuils le 2 nov. (fcfd8088 ; la
même cause a déjà mis Le Bourget à 937 m de l'axe dans un autre e2e, E2E-VOLS §7) : l'état garde le site de son entrée et des positions d'avant.
L'e2e `report` : le test du Lander et celui des unités portés sur l'autopilote d'atterrissage (Kennedy), celui de Le Bourget sur l'ILS du F-35B
depuis 5 km — **4/4** (13 nov., plus tard) ; **les états eux-mêmes restent périmés**. `hub-graph` lit le même état 06 (son graphe seul : non touché). **Piste** : refaire l'état 06 en volant l'approche (`glideTo`, puis
`snapshot` au final) — ou porter le test sur une approche volée. Les autres états de la galerie (`tests/hud/states/`) sont à revérifier.

## ~~L'e2e `shootdown` instable : le Tab ne verrouille pas toujours sa cible~~ (relevé le 14 novembre 2026) — réglé le 14 novembre 2026 : la vie marine coupée, un second tir si besoin

**Constat (observé, ce Mac, fenêtre visible, trois passages)** : `tests/e2e/shootdown.e2e.test.ts` 3/4 à chaque fois, l'échec changeant de
test — deux fois « the frigate ahead » (`engage` : quatre Tab, `locked()` reste `null`), une fois « the airliner head-on », **sur le dernier
commit comme avec une retouche** (QA-09 : la pause du naufrage remplacée par une condition — retirée, faute d'avoir pu l'atteindre).
**Cause trouvée pour la frégate (sonde, 14 nov.)** : Tab parcourt aussi les navires de la vie marine (`seaLife` : « L'Espérance », « Pen
Duick », « Mega Express »…), que le test ne coupait pas (`traffic: false` ne vise que le trafic réel) : la frégate ne venait qu'au quatrième
Tab, ou pas. **Réglé dans le test** (`seaLife: false`) : la frégate verrouillée et coulée deux fois sur deux. **Reste ouvert** : une fois sur
deux, l'AIM-9X tiré face à face sur l'avion de ligne (8 km, 450 m au-dessus de la mer) ne l'abat pas en 60 s — un tir manqué (leurre, géométrie
ou la mer), cause non cherchée.

**Réglé aussi (sonde, 14 nov.)** : l'AIM-9X arrivait bien à 25–27 m et fusait (rayon 8 m) ; ses dégâts, 110 × (1 − 0,4 · écart / 8), passent sous
les 80 points de l'avion de ligne au-delà de 5,5 m d'écart : un missile ne l'abat pas toujours — le jeu fait ce qu'il doit. Le test tire de
nouveau si la cible survit (trois au plus). Trois passages : **4/4, 4/4, 4/4** (le second tir n'a pas eu à servir dans ces trois-là).

## ~~L'e2e `hub-graph` : plus de graphe dans la carte du hub une seconde après le chargement~~ (relevé le 13 novembre 2026) — réglé le 14 novembre 2026 : l'état périmé, pas le graphe

**Cause établie (lue dans le code, 14 nov.)** : la carte de l'autopilote d'entrée ne porte un graphe que sur la finale (`controller/lowthrust.ts` : `rw?.final && rw.fix ? this.glideAssist(rw) : {}`) ; l'état 06 du 7 oct., à 1,7 km de l'axe d'aujourd'hui, remettait les gaz et repartait « On the approach », sans graphe par construction. Les changements de `flighthud.ts` d'alors (le `remeasure()` de la carte) n'y étaient pour rien. Avec l'état 06 refait (ci-dessus) : `hub-graph` 1/1 sur kerr-mini. Le constat d'origine :

**Constat (observé, sonde e2e, ce Mac)** : chargé l'état 06 (le final du Ranger) ou l'état 05 (son plané), le petit graphe de la carte du hub
est là à 0,3 s, puis tout son bloc est masqué (`fl-hub-graph` en `display: none` : `drawHubGraph` reçoit `G = null`, l'assistant ne donne plus
de graphe) dès que l'autopilote d'entrée passe « On the approach » — en 1 à 2 s ; avec l'état 06, après une remise de gaz à 1,7 km de l'axe.
Le clic du test tombe alors sur la vue. **Cause non établie** : les états périmés (voir plus haut) ou un graphe d'approche retiré ;
`src/ui/flighthud.ts` était en cours de modification par la session du rendu pendant la mesure (la page servait ses changements non commités).
Les quatre autres e2e de la galerie (`hub-card` 2/2, `telemetry` 1/1, `hud-layout` 10/10, `saves` 3/3) passent depuis que leur démarrage est
borné (ils tombaient tous sur les 5 s par défaut de `beforeAll`). **Piste** : refaire les états ; vérifier si l'approche doit avoir son graphe.

## ~~Le toucher dit deux fois dans la page~~ (relevé le 13 novembre 2026, e2e `report`) — réglé le 13 novembre 2026 : chaque message du pilote était journalisé deux fois

**Constat (observé)** : le Lander posé par son autopilote près de Kennedy, dans la page : le journal du jeu a deux lignes « Touchdown on Earth ·
… » identiques avant « Landing · Earth — A » ; le même vol dans le contrôleur seul (`tests/helpers/flight.ts`, 1 km et 300 m) n'en dit qu'une.
**Cause non cherchée** : deux chemins écrivent ce message (`fallStep` et `flyHome`, `controller/motion.ts`) ; le pas de la page en prend
peut-être deux. **Piste** : compter les messages dans l'e2e, puis voir lequel des deux chemins parle.

**Réglé** (13 nov., plus tard) : la cause n'était pas le vol — une seule émission (`flyHome`, pile capturée) — mais le journal : le
gestionnaire des messages du pilote (`main.ts`) les montrait par `panel.toast`, qui écrit chaque toast au journal (« info », sans heure), puis les
y écrivait comme le pilote. **Tous** les messages du pilote étaient doublés. `panel.toast(msg, { log: false })` pour eux ; e2e `journal-once` :
avant `[info no-time, pilot t]`, après `[pilot t]`.

## ~~Après le roulage de l'ILS, le F-35 ne s'arrête jamais : il glisse de côté, freins serrés — on ne peut pas débarquer~~ (relevé le 15 novembre 2026, PLAN-J6 J6-3) — corrigé le même jour

> **15 nov. 2026, 19:13 UTC — cause trouvée, corrigé** : un relevé de la vitesse relative au sol à chaque pas : en long et en travers ~0,1 mm/s,
> **verticale −0,29 m/s** — les jambes replacent l'avion sur le sol à chaque pas sans corriger sa vitesse ; la condition de repos (`motion.ts`
> `still`) testait la vitesse en 3D : jamais sous 0,05 m/s. Désormais jugée **dans le plan du sol** (et moins de 0,5 m/s verticale) : à l'arrêt
> 0 m en 10 s, la sortie à pied, le retour et le redécollage passent (`parcours-debarquer`) ; `apprendre-avions` 7/7, `landing` 5/5, tests du
> train et des atterrissages 46/46. Reste à comprendre : pourquoi cette vitesse verticale n'est pas amortie par les jambes.

**État (15 nov. 2026, 18:45 UTC)** : relevé, cause non trouvée. Le parcours `parcours-debarquer` : l'ILS 05 de Toulon-Hyères depuis une finale de
9 km, toucher 19,5/20 (640 m, 1,6 m de l'axe, −1,2 m/s), aucun rebond, roulage jusqu'à ~0 ; puis, sans rien toucher, l'avion **reste
`rolling`** et **glisse de 2,65 à 2,71 m en 10 s** (trois passages) — vers le 165° pour un cap de 51° : de côté, un peu en arrière —, freins à
1, manette à 0, ses trois roues au sol, **aucun lacet** (0,03°), **aucun vent** (`windNow` nul). Il n'atteint donc jamais le repos
(`motion.ts` : moins de 0,05 m/s) et Maj+K répond **« Land the vessel before going out. »** (0,28–0,30 m/s).
- **L'interface le dit posé** : à l'arrêt, le bandeau propose « Craft landed — ⇧K Leave the craft » (capture `1-stopped.png`), puis la sortie
  est refusée — l'interface et `character.disembark` (qui exige `ourLanded`) ne lisent pas le même état.
- Écarté : aligné par `lineUp` (posé d'emblée), il ne bouge pas, horloge à pas fixes ou en temps réel, à Edwards comme à Toulon-Hyères ;
  `groundVelocity` concorde avec le repère tournant de la Terre (différences finies de `fromBodyFixed` : 0,015–0,033 m/s).
- **Les roues au repos par rapport au sol** (18:52 UTC, un sixième passage) : charges 32 kN (avant), 79 et 79 kN (principales), **glissement
  latéral 0 sur les trois**, roue avant non braquée, aucun frein au pied, rotation nulle : les pneus se voient immobiles par rapport à la
  vitesse du sol de référence, et la position de l'avion dérive pourtant de 0,27 m/s (≈ 1,1·10⁻⁵ de sa vitesse absolue, ~25 km/s avec la
  Terre). **Piste** : l'intégration de l'état de roulage (`motion.ts`, la position avancée à la vitesse absolue, la vitesse du sol prise à un
  autre instant ou à un autre pas que la position) — l'avion « posé » (`landedAt`, tenu dans le repère du sol) ne dérive pas ; et pourquoi la
  condition de repos (`still`, moins de 0,05 m/s relatifs) ne se déclenche pas si les roues se voient au repos.

## ~~Deux tests de `gpu-startup` échouent : le LUT de qualité et le noyau adaptatif n'atteignent pas l'état attendu~~ (relevé le 15 novembre 2026) — réglé le 16 novembre 2026 (le test)

> **16 nov. 2026, 10:53 UTC — la cause est dans le test (PLAN-J7 J7-4)** : les deux attendaient 30 s que le noyau de qualité général
> démarre, or il ne démarre qu'une fois le noyau général temps réel prêt, et celui-ci (toutes les fonctions, à la demande depuis P8)
> compile en **226 s** à froid sur ce Mac (M1 Max). Les tests demandent maintenant le noyau de qualité eux-mêmes et attendent sa
> compilation sur sa progression (dite toutes les 10 s) : **128 à 271 s** à froid ici selon la charge. Au-delà de 180 s, le délai des
> pipelines optionnels (`AsyncResource`) le marque « failed », puis il est pris à son arrivée (`lateIsCurrent`) : le troisième test
> touché (« failed quality LUT… ») l'attend aussi. `gpu-startup` 15/17 puis les deux 2/2 (ce Mac). **Reste à voir** (jeu) : sur une
> machine lente, une vue fixe s'affine sur le noyau à pas fixes pendant ces minutes ; la durée de cette compilation n'a pas été réduite.


**État (15 nov. 2026, 20:35 UTC)** : relevé en passant (PLAN-J6 J6-6), non étudié. `gpu-startup` › « the quality LUT starts compiling as the quality
kernel lands » : `qualityCompile.state === "pending" && lutWanted` jamais vrai en 30 s ; « failed adaptive kernel … » : `pipelineStatus.quality ===
"failed"` jamais vrai en 30 s (kerr-mini, deux passages). Un troisième (« variants retain … ») échouait par son faux renderer (`prof.table` absent
depuis H5, 3 nov.) : corrigé dans le test. Aucun lien établi avec les lots du jour ; non rejoués sur une révision antérieure.

## ~~Le bouton de la couche météo de la carte masqué par la carte elle-même~~ (relevé le 15 novembre 2026, e2e `weather-panel`) — corrigé le 16 novembre 2026

> **16 nov. 2026, 10:53 UTC — corrigé (PLAN-J7 J7-4)** : en vue carte, la barre de droite commence à `--fc-l + 310 px` ; les onglets
> (3D, Globe, Planisphère, Tactique, Météo) mesurent maintenant 380 px, et la boîte vide de la barre, posée après, prenait les clics
> du bouton Météo. Sa boîte laisse passer le pointeur, ses boutons le prennent (`src/style.css`). `weather-panel` 6/6 (ce Mac), le
> bouton visible sur la capture.


**État (15 nov. 2026, 18:03 UTC)** : relevé en passant (PLAN-J6 J6-2), non étudié. `weather-panel` › « the planisphere's weather layer » : le
clic réel sur `[data-testid=map-weather]` refusé — `div.fl-mapbar.m3-bar > button.fl-mapwx > div.fl-maptabs > canvas.fl-map >
div.m3-stage.gpu` au-dessus (kerr-mini, un passage). Hors du périmètre de J6-2 ; à reproduire puis à donner à qui tient la carte.

## Le décor ne suit pas un vol rapide : en arrivant sur une ville à 150 m/s, aucun bâtiment devant (relevé le 15 novembre 2026, PLAN-J6 J6-1) — **rouvert le 16 novembre 2026**

> **16 nov. 2026, 11:07 UTC — rouvert (PLAN-J7 J7-4) : la correction de J6-1 n'a pas tenu, le défaut est intermittent.** `parcours-ville`
> sur kerr-mini, 6 passages : à l'arrivée sur Toulon, **0** point de bâtiment devant (à moins de 2 km) cinq fois, **35** une fois ; la
> révision même de J6-1 (abe34202, A/B `ab-e2e`) : 0 aussi — pas une régression depuis, les 36–38 de J6-1 étaient des passages
> favorables. **Le décor est en retard, il n'est pas absent** : le même instant gelé, le décor laissé finir (`sceneryReady`, 60 s au
> plus), **41** points de bâtiment entre 1 et 2 km devant (capture `3b-arrivee-decor-fini`). À l'arrivée, la scène en vigueur est
> centrée à 3–5,5 km de l'avion (0,6 km au passage vert), la suivante encore en construction (`refreshing`, bâtiments 19/29, forêt) ;
> une scène rapide prend ~12,7 s (« before forest » 11,6 s), ~1,9 km à 150 m/s, et son centre est mis à vitesse × durée de la dernière
> construction devant, plafonné à 2,5 rayons (`buildLead`, `sceneryQuickLead`). **Non corrigé** : une scène qui couvre le point
> d'arrivée à temps relève d'un lot du décor (sa durée, la scène suivante commencée plus tôt, ou deux scènes gardées), proposé à la
> session d'analyse. `parcours-ville` garde son assertion (le défaut est vu du joueur) et mesure désormais aussi l'arrivée gelée.
> **Renvoyé à [PLAN-J8](PLAN-J8-BATIMENTS.md) J8-5** (la scène proche allégée) et J8-4 (la couche lointaine par cellules) — décision de
> la session d'analyse, 16 nov. ~11:30 UTC ; l'assertion de `parcours-ville` est le témoin du critère 2 de J8 (aucun trou devant).


> **15 nov. 2026, 17:40 UTC — corrigé** : l'avance d'une scène rapide portée de 1,2 à **2,5** fois son rayon (`renderer.sceneryQuickLead`) :
> en arrivant sur Toulon, **36–38** points de bâtiment devant (0 à trois passages sur quatre avant) ; le regard arrière **83–97** à moins de
> 2 km (~0 avant) ; GPU au même niveau (kerr-mini, deux passages de `parcours-ville`, qui l'asserte désormais).

**État (15 nov. 2026, 17:02 UTC)** : relevé, non corrigé. Le parcours `parcours-ville` (le F-35 décolle de Toulon-Hyères, vole vers le
centre de Toulon à 500 m et 150 m/s) : **en arrivant à 1,5 km du centre, la grille de visibilité devant le cockpit (48 × 27,
`renderer.surfaceAt`) ne compte ni bâtiment ni arbre à moins de 5 km** — la ville n'est que la photo aérienne (capture
`3-over-toulon.png`) ; dans le regard arrière 30 s plus tard, quelques bâtiments à plus de 2 km. Trois passages, le même résultat.

- **Mesuré** (kerr-mini, l'état du décor à chaque tranche de 10 s) : en vol au-delà de 120 m/s le décor enchaîne des scènes
  « rapides » (`fastFlight`, boîte de 0,35 fois la portée), toujours « refreshing », l'étape **`forest`** presque à chaque relevé ;
  1 800 à 3 900 bâtiments par scène (32 000 au repos), 65 000 à 233 000 arbres ; le centre de la scène dessinée **0,2 à 2,3 km** de
  l'avion.
- **Le temps des étapes** (17:18 UTC, `stats().phases` à chaque tranche, un quatrième passage) : l'étiquette « forest » est celle de
  l'étape **suivante** (`next`) ; le temps d'une scène rapide va à la **construction des tuiles de bâtiments** (entre `bdtopo` et `before
  forest` : **2 à 16 s**), la forêt ~0,5 s, le reste < 1 s ; une scène rapide finie en 3 à 17 s. Ce passage-là : **71** points de bâtiment
  devant à l'arrivée (0 aux trois autres) — selon le moment où la scène se termine.
- **Cause supposée, non vérifiée** : la boîte d'une scène rapide (0,35 fois la portée) centrée près de l'avion (l'avance de `buildLead`
  plafonnée à 1,2 fois son rayon) couvre mal ce que voit le cockpit à 500 m (le sol de 1 à 5 km devant) ; selon l'instant, la ville
  visée est dans la boîte ou non.
- **À faire** (PLAN-J6 J6-1) : asserter sur plusieurs passages (la variance : 0 à 71) ; essayer une boîte rapide décalée vers l'avant
  (couvrir le sol vu) ou des tuiles de bâtiments plus rapides ; le parcours relève `buildingsNear` sans l'asserter jusque-là.

## ~~Le repli du raster vers le pipeline tracé ne s'arme plus sur la Terre~~ (relevé le 13 novembre 2026, e2e `raster-governor`) — réglé le 15 novembre 2026 : le repli retiré (décision (b) de Sam)

**Constat (lu dans le code, 13 nov. ~14:40 UTC)** : le gouverneur (`src/game/governor.ts`, extrait de `main.ts` le 13) ne donne la Terre au
pipeline tracé, pour la session, que si la cadence d'ombrage est à son plus grossier (`renderer.rasterRateCoarsest` : cadence ≥ 16), les blocs à
8 ou plus, l'échelle à 0,5 (résolution dynamique) et l'image au-delà d'une fois et demie le budget pendant 12 s. Or :
- **depuis J2-7** (décision de Sam, 13 nov. ; l'ancien chemin retiré au lot R1, a41711f4), la cadence de la Terre sous son matériau est fixée à 1
  (elle ne réglait que les restes de `shade` : le matériau coûte autant à 16 qu'à 1) — `rasterRateCoarsest` n'est plus jamais vrai sur la Terre ;
- **et avant cela**, sous le matériau, l'échelle est épinglée à celle du raster (`want = rasterTop()`) : la condition « échelle 0,5 » ne tenait
  déjà pas, résolution dynamique active.

L'e2e `raster-governor` (écrit le 23 oct., avant ces deux changements) l'a montré : « la cadence d'ombrage dans {2, 4, 8, 16} » faux (1), puis
il attend la cadence 16 et le repli. **Le filet du GPU faible — le tracé si le raster ne tient pas — est donc dormant sur la Terre.**

**Ce qui est à décider (Sam)** : (a) le rendre atteignable — `rasterRateCoarsest` vrai quand la cadence de la Terre est fixée par son matériau,
l'épinglage de l'échelle compté comme son plancher —, mais alors il peut se déclencher sur kerr-mini pendant J0 (GPU p50 ~55 ms) et chez un
joueur à GPU faible, la vue basculant au tracé (le contrôle de 6 s le rend si le tracé n'est pas plus rapide) ; (b) le retirer sur la Terre (le
raster toujours, un plancher de qualité à la place). ~~Recommandation : (a), après une mesure du tracé contre le raster~~ — **mesuré le
13 nov. (~14:55 UTC, kerr-mini, J0, ablation `traced` : `remote-results/…-j0-traced`)** : le tracé **19,9 ms** de GPU (50 images/s) contre
**57,3 / 55,3 ms** au raster — mais **au prix de l'image** : les nuages presque tous perdus, la mer plate et floue, les écrans du cockpit brouillés
(vues comparées). Le contrôle de 6 s du gouverneur ne juge que la vitesse : réarmé, le repli garderait ce tracé dégradé sur le mini — gagner la
cadence en retirant du contenu, ce que CLAUDE.md interdit. **Recommandation révisée : (b)**, le repli retiré sur la Terre (le raster toujours,
son plancher de qualité à régler) ; ou (a) seulement avec un critère d'image en plus de la vitesse. L'e2e : sa vérification de
cadence mise au contrat actuel (1 sous le matériau) ; sa partie « repli » mise de côté jusqu'à la décision.

**Décision de Sam (2026-11-15 ~19:55 UTC) : (b)** — le repli vers le tracé est retiré sur la Terre (le raster toujours, son plancher de
qualité à régler) ; le code du repli sur la Terre et la partie « repli » de l'e2e `raster-governor` sont à retirer (lot de la session du
rendu, après J6). Reste ouvert ici jusqu'à ce retrait.

**Retiré le 15 novembre 2026 (~20:46 UTC)** : `rasterFellBack`, `rasterKept` et le contrôle de 6 s du gouverneur (`src/game/governor.ts`),
leur remise à zéro au changement de réglage (`main.ts`), leurs deux messages ; `renderer.earthPipelineNow` rend le réglage tel quel (le tracé
reste au choix du joueur). Sur les autres astres le repli n'était pas atteignable (leur cadence plafonne à 4, il en demandait 16) : retiré
avec. L'e2e `raster-governor` vérifie désormais l'inverse — le budget serré à 8 ms pendant 15 s (plus que les 12 s du repli), le raster
jamais quitté : **passé sur kerr-mini** (run `20261115-214344-raster-governor-norepli`, 1/1, GPU 36,4 ms sous ce budget, la Terre en raster
à chaque relevé). **Le plancher, réglé le 15 novembre (23:46 UTC)** — relu : sous le matériau l'échelle est épinglée (0,75) et la rétrogradation de palier
demandait 0,5 : sur la Terre en raster, plus aucun levier n'agissait. **Décision de Sam (15 nov., ~23:30 UTC) : proposer, pas imposer,
sous 15 images/s soutenues.** Le gouverneur (`slowFor`) compte les images finies par seconde en mouvement sur le raster (rien en
compilation, page visible, aucun bench) ; sous 15 pendant 12 s, il demande à `main.ts` de proposer un cran plus léger dans le panneau de
proposition de TARS (Accepter / Refuser) — l'échelle du raster en mouvement au cran suivant du menu, le décor équilibré, la distance de
détail un cran plus près (`quality-policy.ts` `lighterSettings`). Un oui : appliqué par le chemin des réglages, dit ; le cran suivant
proposé si l'image reste sous le seuil. Un non : retenu sur l'appareil. Rien ne change sans l'accord du joueur. Les e2e démarrent avec
le refus posé (aucune proposition sur une mesure). Vérifié : `tests/low-rate-offer.test.ts` 3/3 (témoin positif à 10 images/s, négatifs
à 30 et 16, page masquée, bench, caméra immobile, tracé) ; e2e `low-rate-offer` 2/2 sur kerr-mini (clics réels). **Non mesuré** : la
cadence gagnée par un cran (dépend de la machine).

## ~~Des taches de couleur sur la mer au crépuscule~~ — réglé le 13 novembre 2026 (~20:29 UTC) : la sonde en demi-flottants sous-normaux

- **Observé** (kerr-mini, J0 Toulon-Hyères, 10 juillet 19:40 UTC — le Soleil couché —, vue de trois quarts arrière vers l'ouest, profil neutre,
  run `…-j3-skyband4b`, `skyband4-1940-*.png`) : de grandes taches roses, jaunes et vertes, aux bords nets, sur la mer et la côte sous le
  couchant. Une seule vue ; non reproduit ailleurs.
- **Rétréci** (~19:14 UTC, phase J0 `seadusk`, trois runs `…-seadusk`, `-seadusk2`, `-seadusk3`, la même vue à 19:40, une source coupée à la
  fois) : les taches **restent** sans la sonde de la mer (`seaProbeOn`), sans les reflets (SSR et nuages reflétés, `TUNE_GSKIP` 20480), sans
  les nuages, sans l'eau par région (Kd490, `TUNE_GSKIP` 1024), sans la surface déplacée (`seaSurfaceOn`), sans l'écume en carte du monde ;
  elles **disparaissent** sans le matériau de l'eau (`liteSkip` 1) et **sans les vagues FFT** (`settings.seaFft` false). **La cause est dans
  le chemin des vagues FFT** (`sea/fft-gpu.ts`, le tableau de textures de la mer et sa lecture dans `trace.wgsl`). Pistes non vérifiées : une
  couche du tableau lue pour une autre (les couleurs roses / jaunes / vertes ressemblent à des normales ou des dérivées lues comme une
  couleur), un niveau de détail au crépuscule.
- **Trouvé** (~19:34 UTC, runs `…-seadusk4/5/6`, un levier de mesure `TUNE_SEA_DBG` dans `seaShade` / `seaSkyRadiance`) : les taches restent
  sans les variances LEAN (1), sans l'écume (2), la normale à plat (4), la lecture plafonnée au niveau 2 (16) ; elles **disparaissent sans la
  lecture du ciel reflété** (8 : `seaSkyRadiance`, la couche du ciel du tableau FFT — la sonde de l'appareil, `takeSky`). Couper `seaProbeOn`
  ne les ôtait pas : la sonde reste tracée pour l'appareil à l'écran (`seaProbeOn` ne commande que celle de la mer sans appareil), fraîche,
  donc lue (`P.seafft[6].z`, moins d'une seconde) — pas un défaut. **Lecture** (non vérifiée) : près de l'horizon, la mer reflète
  ce que la sonde voit sous l'horizon visible — son sol grossier, coloré, éclairé par le couchant — alors que ce chemin (PLAN-MER-WEBGPU S5)
  devait refléter le ciel, le monde étant le SSR. Correctif à choisir dans le chantier de l'eau : ne lire de la sonde que le ciel (les
  directions au-dessus de l'horizon vu de la caméra, le reste au ciel clair), ou marquer le sol dans la sonde.
- **Confirmé** (~19:39 UTC, run `…-seadusk7`, la lecture au niveau 0 — sans flou GGX —) : les taches deviennent des bandes plus fines, roses et
  jaunes, **toujours là** : c'est le contenu de la sonde près de son horizon (son rendu grossier de la mer et des terres, 1,4° le texel, coloré
  au couchant), le flou des niveaux l'étalant seulement.
- **Révisé** (~20:02 UTC) : la sonde relue et écrite en image (`renderer.readShipProbe`, phase `probedump`, run `…-probedump`) est **lisse** à
  19:40 — un dégradé, la bande orangée du couchant, aucune plaque verte ou jaune : la lecture « le sol de la sonde coloré » ne tient pas ; et
  `rUp` est déjà relevé à ≥ 1,15° (les vrais reflets de la côte y sont attendus) — une marge sur l'horizon ne serait pas le correctif.
  **Nouvelle piste, à mesurer** : le reflet est borné **canal par canal** (`min(seaSky, 4 × skyR)`) — l'orange vif de la sonde au-dessus du
  ciel clair dans le rouge seulement donne des teintes qui ne sont ni l'un ni l'autre (roses, jaunes, verts). Levier de mesure posé
  (`TUNE_SEA_DBG` 32 : borné par la luminance, la teinte gardée) ; **non testé** — trois runs bloqués au démarrage de J0 par le chargement de la
  forêt (240 s, « scenery forest » ; les services IGN et WorldCover répondaient ; une phase au même démarrage passait entre-temps : probablement
  la canopée IGN limitée par une autre campagne depuis la même adresse).
- **Cause** (~20:14 UTC, run `…-probedump3` ; `renderer.readSeaSky()` relit la couche du ciel du tableau FFT) : à 19:40 cette couche est presque
  **noire avec une bande saturée en paliers** (rouge, jaune, blanc, bleu), quand la sonde (`envBuf`, en f32) est lisse. La sonde est copiée en
  **radiance brute, non pré-exposée**, dans des textures **rgba16float** (`envRaw` → `envSpec` → la couche FFT, `takeSky`) : au crépuscule la
  radiance tombe vers 2·10⁻⁷ (l'échelle relevée), sous le plus petit demi-flottant normal (6·10⁻⁵) — dans les sous-normaux, quelques bits :
  chaque canal en paliers différents (les fausses teintes), sous 6·10⁻⁸ zéro (le noir). Le bornage par la luminance (`TUNE_SEA_DBG` 32, run
  `…-seadusk11`) ne changeait rien : la couleur est fausse dès la copie. **Touche aussi** (non vérifié à l'image) : les reflets de l'appareil
  (`ship.wgsl` `envSpec`) et du marcheur (`character.wgsl` `envSpecular`), qui lisent la même `envSpec`, la nuit et au crépuscule.
- **Correctif proposé** (comme la table aérienne, stockée × la pré-exposition pour « tenir dans un demi-flottant à tout EV » — `trace.wgsl`
  `apScale`) : la sonde copiée dans `envRaw` × une échelle (la pré-exposition, ou une puissance de deux tirée de sa luminance), écrite à côté
  (`envBuf` + 7 .w → `sh[12].w`), et chaque lecteur d'`envSpec` divisant par elle — `ship.wgsl` `envSpec`, `character.wgsl` `envSpecular`,
  `trace.wgsl` `seaSkyRadiance`. Trois lecteurs, une échelle commune : un lot à part.
- **Réglé** (~20:29 UTC) : `trace.wgsl` `env` écrit la pré-exposition de l'image dans `envBuf` + 8 ; `ship.wgsl` `envCopy` y multiplie la sonde ;
  `envSH`/`envSH4` la recopient en `sh[22]` ; `envSpec` (`ship.wgsl`) et `envSpecular` (`character.wgsl`) divisent par `sh[22]`,
  `seaSkyRadiance` par `apScale()`. **Vérifié** (kerr-mini) : la couche du ciel relue est une copie lisse de la sonde, à ~5·10⁻² au lieu de
  ~2·10⁻⁷ (`…-probedump4`) ; à 19:40 les taches ont disparu et la coque de l'appareil reflète le ciel (elle était en silhouette noire :
  ses reflets lisaient la même sonde) (`…-seadusk12`) ; de jour, les vues et l'exposition identiques (14,645 EV, `…-j3-framing-after` contre
  `…-j3-framing`). Le marcheur : `character-aaa` « the light on foot » (Lune, Terre de jour et de nuit, Mars) passe après le correctif (~20:36 UTC, 29 vérifications) — ses reflets non jugés à part. **Coût** (~20:41 UTC, J0, kerr-mini, `…-probe-scale-cost`) : les passes de la sonde inchangées au bruit (trace 0,454–0,456 ms, GGX 0,166, SH 0,157–0,159, mips 0,038–0,041 contre 0,448–0,453 / 0,166 / 0,155 / 0,037–0,039). Le levier de
  mesure `TUNE_SEA_DBG` retiré (~20:31 UTC), la phase `seadusk` gardée (9 cas) comme garde.

## ~~Le premier `renderer.tune` d'une session fige la sonde de lumière de l'appareil~~ — réglé le 13 novembre 2026 (~17:57 UTC) : la sonde de l'appareil gelée pendant la compilation de son noyau à chaque changement de clé

> **Cause et correctif** (phase J0 `tunestall`, kerr-mini) : `app.settled()` (`renderer.tracerSettled`) attend le noyau principal de la clé,
> pas celui de la sonde (`env`). À un changement de clé — un `tune`, mais aussi **en jeu le bit du décor (8192) ou de la surface (4096) qui
> s'allume en vol** —, `traceVariant("env")` rendait `null` tant que le noyau de la nouvelle clé compilait (des dizaines de secondes sur le
> mini) et la sonde de l'appareil n'était pas lancée : son éclairage, sa lumière principale, le ciel que la mer reflète restaient ceux d'avant.
> `renderer.ts` (sonde de l'appareil) : en attendant, **le dernier noyau `env` compilé**, si sa clé ne diffère que par ces bits (4096, 8192,
> le réglage 20–25) — vérifié : après le premier `tune`, `envFound` faux, la lumière relue suit l'heure (0,0463 / 0,342). Reste : la sonde tourne
> pendant ce temps sans les constantes du nouveau `tune` (une mesure de la sonde sous un `tune` attend toujours son noyau).

- **Observé** (kerr-mini, e2e J0 `J0_PHASES=keyair`, deux runs) : après le premier changement de `renderer.tune` depuis le départ — quelle
  que soit la variante (`TUNE_KEY_AIR` 1, puis `TUNE_AIR_N` 4) —, la lumière de l'appareil et sa sonde relues (`renderer.readShipKey`) restent
  **exactement** celles de l'image d'avant le changement, à toutes les heures lues ensuite, l'horloge tournant, `app.settled()` passé (la
  compilation de la variante attendue, la sonde de lumière comprise) ; au changement **suivant**, elles repartent.
- **Précisé** (troisième run, une variante de chauffe `TUNE_AIR_N` 8 lue à 19:05) : la sonde **tourne** (la hauteur de la caméra relue a
  changé, 577,7 → 580,0 m), mais le **Soleil reste à l'heure d'avant** — la transmittance lue 0,0040 (celle de 19:15) pour 0,0468 attendue à
  19:05 : après le premier `tune`, `game.setDate` n'est pas pris (ou les tables de lumière ne sont pas réécrites) jusqu'au changement suivant.
- **Rétréci** (13 nov., ~17:51 UTC, phase J0 `tunestall`, kerr-mini) : `game.setDate` **est pris** — après le premier `tune`, la date de la scène
  (`game.date()`) et le Soleil du CPU (`camera.skyInfo().sun.altDeg` 0,73° à 19:05, 6,41° à 18:30) suivent ; **seul le GPU reste** : la
  transmittance de la lumière de l'appareil relue (`readShipKey().air.table`) 0,341 aux deux heures (celle de 18:30), puis juste après le
  second `tune` (0,0468 / 0,342). `incidentNow` est remis à zéro chaque image (une valeur restée donnerait le Soleil géométrique, pas l'heure
  d'avant) : le noyau de la sonde (`env`, `keyLight`) ne tourne pas, ou pas avec les paramètres de l'image, sous la variante du premier
  `tune`. Pistes non vérifiées : le choix de la variante `env` (`renderer.ts` ~6650, le repli « par les constantes » propre aux sondes) ou la
  cadence amortie de la sonde après `invalidate()`.
- **Conséquence** : une ablation ou un A/B par `renderer.tune` qui serait le premier d'une session mesure, pour l'appareil (son éclairage, sa
  sonde, le ciel que la mer reflète), l'état d'avant. La phase `keyair` passe par une variante de chauffe et dit si sa lecture était figée.
- **Cause non trouvée** : la recherche de variante du renderer (`renderer.ts` ~6650, le noyau `env` couvert par les bits de la clé, sinon par
  ses constantes) n'a pas été instrumentée. À faire : relever, après un premier `tune`, quel pipeline `env` est lancé (ou s'il l'est).

## La page figée quand le rectangle publié d'un niveau du relief ne couvre plus la tuile de la caméra (relevé par la sonde de fuite de J2-0)

- **Observé** (12 nov. 2026, ce Mac, Chrome sans tête, F-35 gelé à 300 m au-dessus de la plaine du Gapeau, cap 20° ; e2e de mise au
  point, retiré) : la première version de `earthTiles.leakProbe` retirait toujours la **dernière** colonne et la **dernière** rangée
  d'une fenêtre entière ; la page s'est figée 3 fois sur 4 (plus aucune réponse de DevTools, même `Debugger.enable`, en ~1 s), avec
  ou sans la peinture de la sentinelle ; jamais avec seulement le rétrécissement, seulement l'effacement des clés, ou seulement le
  relief ou les orthophotos (une fois chacun). Les fenêtres sont menées **devant** l'appareil : la rangée retirée pouvait être celle
  de la caméra. En retirant la rangée/colonne **la plus éloignée de la caméra** (`probePublished(valid, span, at)`), 3 essais sur 3
  sans blocage. **Cause non prouvée** : un niveau fin dont le rectangle publié exclut la tuile sous la caméra semble bloquer le fil
  de la page ou le GPU (le fil ne répondant pas même au débogueur : une attente native — un GPU occupé — plutôt qu'une boucle JS).
- **Pourquoi c'est à regarder hors de la sonde** : en jeu, `loadedRect` garde la tuile du **centre des chargements** (devant
  l'appareil, `priorityLon`), pas forcément celle de la caméra ; une fenêtre partielle pendant un chargement pourrait donc exclure la
  tuile sous la caméra. Non observé en jeu ; à vérifier (un e2e qui force ce cas, puis la pile du GPU) — J2-1 (validité par tuile)
  touche cette règle.
- **Vérifié en jeu** (12 nov. 2026, ~12 h 55 UTC, kerr-mini, e2e [`j2-page-camera`](../tests/e2e/j2-page-camera.e2e.test.ts), code be0ec185 ;
  [fiche J2-1](progress/j2/FICHE-J2-1-2026-11-12.md) §1) : F-35 à 300 m sur la Beauce, 140 m/s, tuiles IGN chargées en vol, quatre vues de
  15 s. **Aucun blocage** de la page (écart rAF max 59 ms, toutes les lectures répondues). **Mais le trou existe en jeu** : caméra
  extérieure 1,5 km devant l'appareil, regard vers lui — 190 images sur 761 avec un niveau publié sans la tuile sous la caméra (z 15–17),
  jusqu'à **1,5 s** avec le sol sous la caméra en **z 14** au lieu de 17 ; caméra 1,5 km derrière : 37 images, z 16 au lieu de 17
  (≤ 0,12 s) ; cockpit vers l'avant : 0. Deux causes lues dans le code : (1) le rectangle d'un niveau incomplet grandi autour du centre
  des chargements (devant la caméra) même s'il laisse la tuile de la caméra ; (2) une fenêtre menée vers le regard (jusqu'à ¾ de tuile
  du bord) qui dérive de 0,8 tuile avant de se recentrer : regard en arrière sur un appareil qui avance, la caméra sort de sa propre
  fenêtre (z 16, `camIn` faux). **Corrigé par J2-1** (règle de validité : le rectangle garde d'abord la tuile de la caméra ; la tuile de
  la caméra chargée et publiée la première ; la fenêtre recentrée quand la caméra s'approche à 0,2 tuile de son bord) — effet mesuré
  dans la fiche J2-1. **Reste ouvert** : la cause du blocage de la sonde (non reproduit en jeu). ~~La tuile **sous l'appareil** quand la
  caméra est loin (le sol de contact, §19.4 : la fenêtre suit la caméra — J2-2 / le monde)~~ — **réglé par J2-2** (12 nov. 2026 : le
  monde tient les tuiles du niveau de contact sous l'appareil, `earthTiles.setAnchors`/`groundAt` ; appareil posé, caméra à 3 km puis
  revenue : sol constant au millimètre contre +0,83 m et l'avion soulevé de 0,56 m avant — [fiche J2-2](progress/j2/FICHE-J2-2-2026-11-12.md)).

## Des pointes de 2 à 20 ms du fil principal autour des tuiles : `request()` et la publication (relevé par J2-2)

- **Mesuré** (12 nov. 2026, kerr-mini, vol J0 de `j2-probes`, compteurs `earthTiles.pubStats` `reqMs`/`haloMs`/`pubMs` — [fiche J2-2](progress/j2/FICHE-J2-2-2026-11-12.md)
  §4) : **`request()`** (le balayage des chargements, appelé à chaque image et après chaque tuile arrivée) jusqu'à **7 ms** en vol (18
  images sur 939 > 2 ms) et **14–20 ms** au chargement à froid, **sans le halo** (`haloMs` 0) ; **la publication** au-delà de son budget
  quand elle écrit sa page « au moins une » ou rattrape (2,2–3,2 ms en vol ; une à 12,1 ms au chargement). Le travail des arrivées
  lui-même est ≤ 0,5–1,7 ms.
- **Cause supposée** : le balayage des fenêtres (clés de tuiles refaites et triées à chaque appel) ou les chargements qu'il démarre
  (`load` : `fetch`, imagerie, contrôleurs) — non séparés. Relancer `request()` au plus toutes les 16 ms n'a rien changé (essayé, retiré).
- **Piste** : chronométrer séparément le balayage et les démarrages ; tenir par niveau les tuiles manquantes au lieu de les recalculer ;
  étaler les démarrages ; une page qui dépasse le budget reportée sauf rattrapage. Critère de J2-1 « aucune pointe > 2 ms » non tenu.
- **Traité par le lot « pointes » de J2** (12 nov. 2026, [fiche](progress/j2/FICHE-J2-pointes-2026-11-12.md)) : la cause n'était pas le
  balayage (≤ 0,4 ms en vol) mais **les démarrages groupés** (≈ 0,3 ms chacun, leurs `fetch` : 8 d'un coup 2,1–3,3 ms) et **le regard du
  halo** (1,6–2,7 ms) ; au chargement, le balayage répété à chaque arrivée. Un budget des tuiles de 2 ms par image (publication +
  démarrages + halo, ordre des priorités gardé, le reste à l'image suivante), le halo par tranches et mémorisé, une arrivée qui ne relance
  `request()` qu'une fois par image, la publication estimée par octets avec sa queue, plus d'allocation par page. **Mesuré** (M1 Max, A/B
  A B B A refroidi, vol J0) : travail des tuiles par image p95 1,5 → 1,2–1,3 ms, `request()` max 2,8–3,6 → 1,9–2,0 ms, images > 2 ms
  37–40 → 5–7 par vol (dont la plupart à 2,1 ms, la résolution du chronomètre) ; au chargement `request()` 8,3–8,8 → 2,6–4,1 ms ; image
  inchangée. **Reste ouvert** : 1 image par vol à 3,1–3,2 ms, dont 1,7–2,7 ms dans le simple enregistrement d'une arrivée (`put`, hors de
  tout chemin coûteux : pause du ramasse-miettes probable, A en montre aussi) — critère non tenu strictement ; la mesure sur kerr-mini.
- **Mesuré sur kerr-mini** (2026-11-14 ~00:07 UTC, e2e `j2-probes` `J2_PHASES=flight`, code 9c1c5fd8, run `…-j2-pointes-mini`, un passage) : **en vol, 2
  images sur 1 010 au-delà de 2 ms** de travail des tuiles ; `request()` p95 1,2 ms, max 2,1 ; publication p95 1,2, max 1,9 ; l'écriture des
  pages (`put`) max 2,9 ; le halo max 2,0. **Au chargement** : 12 sur 1 140, `request()` max 3,7, `put` max 3,8. Le mini tient donc le lot comme
  le M1 Max (5–7 par vol) : le critère presque tenu en vol, pas au chargement.

## ~~Une marche sous le pixel aux bords des niveaux du raster près de Hyères~~ — pas une couture : des plis et des crêtes ; C0-12 tenu (J2-3, 13 novembre 2026)

La sonde géométrique des coutures (e2e `j2-probes`, phase `seams`, [fiche J2-3](progress/j2/FICHE-J2-3-2026-11-13.md) §4) comptait aux
bords des niveaux des « marches » que la géomorphose ne retirait qu'à moitié. Ce qu'elles étaient : **des plis** (deux niveaux qui se
rejoignent, leurs pentes cassées : la facette du grossier contre le relief du fin) et **des crêtes** (un rang fin qui cache un terrain plus
loin, en vue rasante). La **fissure** (les deux côtés prolongés : croisés entre les deux pixels, la surface est entière) : p95 0,004 px
(Alpes), 0,18 px (vers La Crau), et sur la plaine du Gapeau **regardée 35° vers le bas** (`hyeres-down`, les mêmes bords sans crête)
**0,069 px**, 2,9 % des paires > 0,25 px contre 1,5 % à l'intérieur ; sans géomorphose 20–31 %. La même plaine en vue rasante (p95 0,77 px)
mêle les crêtes. **C0-12 tenu.**

## ~~La reconstruction (TAAU) ne restitue bien que l'échelle 0,75~~ — un artefact de mesure (J2-6, 13 novembre 2026)

La « référence à pleine échelle » de `motion-quality` était, en raster, une vue tenue à `earthRasterScale` (0,75), jamais convergée ; et
`forceScale` d'une autre échelle recréait les cibles à chaque image. Corrigés (`motion-quality`, `main.ts` `resize`) : PSNR en virage
monotone, 2/3 30,4 ; 0,75 32,5 ; 0,80 34,3 dB. Les mesures historiques de `motion-quality` **entre échelles** en raster (Q6, I4 « ce que la
TAAU garde sous 75 % ») sont à relire avec ce biais.

## ~~« Posé sur un aérodrome » ne s'aligne plus sur sa piste au Bourget (e2e `ground-placement`)~~ — le test était périmé, pas le jeu (13 novembre 2026, ~22:45 UTC)

- **Observé** (12 nov. 2026, kerr-mini) : `game.land("earth", 48.96, 2.44)` répond « landed at 48.96°, 2.44° » au lieu de « lined up
  … » (Δcap 9,015°, décalage −936,86 m de l'axe) — **à l'identique sur 72a16452 et sur J2-2** (A/B `ab-commit`), donc antérieur à J2-2 ;
  les trois autres cas de l'e2e (appareil garé à côté, F-35 et Ranger sur une piste et sur le flanc du Fuji, chaque jambe au sol) passent.
- **Cause** : non cherchée (hors du lot J2-2) — le choix de l'aérodrome ou de sa piste en service par le placement (`game/place.ts`).
- **Cause** (13 nov.) : le test posait l'appareil à 48,96°, 2,44° — l'ancienne place du site, faite à la main ; depuis le 2 nov. (fcfd8088) le site
  est sur le seuil publié de sa piste 25 (48,974°, 2,45825°) : l'ancien point est à 937 m de l'axe, hors de la bande (150 m) — « landed »
  y est juste. Le test lit maintenant la place du site (`__bh.sys.runways()`) : « lined up, runway 25 », Δcap 0,001°, 0,00 m de l'axe ;
  `ground-placement` **4/4** (kerr-mini). Leçon : [E2E-VOLS.md](E2E-VOLS.md) §7.

## Des villes couvertes d'arbres, sans bâtiments proches, dans les e2e (Marseille, Toulon, Manhattan)

> **13 novembre 2026 — décision de Sam (« ok pour tes recommandations »)** : `earthScenery.clearCut` **allumé par défaut** (les arbres refusés
> aux îlots coupés) ; la cause de fond — le plafond gardé autour du seul centre de la scène — traitée par un couloir le long de la
> trajectoire — **fait** : `earthScenery.corridor` (allumé) ; Paris, même scène tenue (centre 3,4 km devant) : points de bâtiment à moins de
> 1 km de l'appareil **0 → 272**, entre 1 et 2 km 173 → 274, le sol nu sous l'appareil 548 → 332, le worker au même temps (~30 s)
> (`docs/progress/decor/corridor-2026-11-13.json`). Non mesuré : un vol long où la scène suivante tarde (la sonde en vol a vu deux
> scènes différentes d'un passage à l'autre).

**État (12 nov. 2026, soir)** : **confirmé en vol réel au-dessus de Paris** — les arbres de la canopée IGN couvrent les îlots dont le
plafond du décor a coupé les bâtiments (la moitié des arbres de la scène) ; et en vol l'appareil sort du disque des bâtiments gardés :
la ville visible devant lui n'est plus qu'une forêt. Cause dans le code, correctif des arbres derrière `earthScenery.clearCut`, **éteint**
(décision de Sam) ; la cause de fond (le plafond gardé autour d'un centre que l'appareil dépasse) reste ouverte (fin de l'entrée).

- **Observé** (12 nov. 2026, e2e `buildings-forward` sur kerr-mini, e482082b ; planches `docs/progress/j1/j1-5-batiments-forward-marseille.jpg`,
  `…-new-york.jpg`, `…-batiments-forward.jpg`) : le Vieux-Port de Marseille vu à 30 m au-dessus de l'eau — **les quais couverts d'arbres
  d'automne, presque aucun bâtiment** (217 pixels de bâtiment dans la vue, scène complète « all in ») ; la Darse de Toulon, des arbres
  sur la vieille ville au premier plan ; Times Square à 60 m, aucun bâtiment près de l'appareil, les tours seulement au loin.
- **Une cause trouvée, dans l'e2e** : un appareil placé (et gelé) au-dessus de 120 m/s fait chaîner au décor des scènes rapides
  (`scenery.ts` `fastFlight`, T8m — voulu en vol rapide) : la scène complète, celle des bâtiments, ne vient jamais (`quick` reste vrai
  plus de 3 min). Corrigé dans l'e2e (`BF_PLACE` à 90 m/s ; attente de `!quick`). **Mais à 90 m/s, la scène complète dessinée, les quais
  de Marseille restent sous les arbres.**
- **Relevé ensuite** (`earthScenery.stats()` loggé par l'e2e) : à 90 m/s cap 80°, **la scène est centrée à ~3,7 km devant l'appareil**
  (5,414° E pour un appareil à 5,368° E : le décor centre sa scène où l'appareil sera — l'avance du renderer, vitesse × temps d'une
  scène —, un appareil gelé n'y arrive jamais) et **ses bâtiments plafonnés à 32 000** (BD TOPO, 28 dalles), les 943 000 arbres de la
  canopée IGN couvrant le reste — le Vieux-Port, au bord de la scène, sous les arbres. **Placé à 10 m/s** (gelé) : la scène centrée sur
  lui (5,372° E), 32 000 bâtiments encore (plafond), **les façades des quais dessinées**. Donc dans ces e2e : l'avance du centre sur un
  appareil gelé. **Reste une question pour le jeu** : en vol réel au-dessus d'une ville dense, le plafond de 32 000 bâtiments laisse-t-il
  la canopée IGN planter des arbres sur les îlots coupés (les vues de Toulon et de Paris de la session J1-5 le suggèrent) — à mesurer
  (`budgetLimited`, le masque bâti des arbres relevés).
- **Paris, même jour** (Louvre et Tuileries, 60 m, appareil lent ; kerr-mini, e2e retiré depuis, `remote-results/20261112-120515-…`) :
  les bâtiments proches dessinés, **le plafond atteint** (32 000 bâtiments BD TOPO, `budgetLimited` vrai, 1,34 million d'arbres) — les
  îlots coupés sont plus loin, pas regardés ; **une requête de la canopée IGN refusée** (`surveyError` : HTTP 400 du WMS-R `data.geopf.fr`)
  — à examiner à part (quelle couche, quels paramètres).
- **Conséquence** : pour une vue de façades, placer l'appareil lent (≤ 10 m/s) et attendre `!quick` (l'e2e `buildings-forward`, qui le faisait, est retiré avec son pilote le 12 nov. : `git show 081e4b17:tests/e2e/buildings-forward.e2e.test.ts`).
- **La cause, dans le code** (`src/system/scenery-worker.ts`, 12 nov. soir) : le plafond garde les `limit` bâtiments (8 000 × portée² en
  `high` : 32 000 à la portée `veryFar`, le défaut) **les plus proches du centre de la scène** (`choices`, triés par `d` puis tronqués ; les
  dalles BD TOPO au-delà ne sont même pas chargées, OSM y tient lieu de candidat). Les arbres relevés (`growForest`, I4) poussent partout
  où la canopée (MNH : la surface du LiDAR moins le sol — **toits compris**) dépasse 2 m, quelle que soit la classe du sol (sauf l'eau) ;
  ils ne sont refusés que dans les emprises de `houses`, construites **après** la troncature : les seuls bâtiments gardés. Un îlot coupé
  reçoit donc des arbres aussi hauts que ses immeubles. (Sans la canopée IGN — hors France, ou un bloc en échec —, la couverture du sol ne
  met pas d'arbres sur le bâti : WorldCover 50 a une densité nulle.)
- **Mesuré** (e2e `cut-buildings-trees`, E2E_PROBE=1, ce Mac M1 Max, fenêtre visible, thermique « Heavy » ; F-35 au protocole de J0,
  300 m au-dessus de Passy, cap 95°, train sorti, autopilote et automanette tenus ; données
  [docs/progress/decor/cut-buildings-trees-2026-11-12.json](progress/decor/cut-buildings-trees-2026-11-12.json), aucune image commitée) :
  - **le plafond** : 32 000 bâtiments gardés (BD TOPO), **215 000 à 261 000 coupés**, les gardés à **2,5 km au plus du centre** ; la scène
    porte 1,22–1,37 million d'arbres relevés.
  - **les arbres sur le bâti coupé** : levier allumé, à centre identique, **1 366 347 → 680 567 arbres** (685 785 candidats refusés par les
    emprises coupées) et 1 217 907 → 644 764 sur une autre scène : **la moitié des arbres de la scène de Paris sont sur des bâtiments
    coupés**. Dans la grille 80 × 45 de `surfaceAt` (vue tenue, scène centrée devant l'appareil) : points « arbre » 245 → 87 et 230 → 83
    (−64 %), devenus sol (et quelques bâtiments qu'ils cachaient) ; mais dans cette vue-là la plupart sont sous le panneau du cockpit : la
    partie visible, dans le disque gardé, n'en change que 12 → 7 et 15 → 12.
  - **en vol réel** (60 s à 110 m/s, la vue tenue ensuite telle quelle) : la scène dessinée est **centrée 3,2 km derrière l'appareil**
    (demandée devant lui au départ, 36–68 s de construction à froid, l'appareil l'a dépassée ; la suivante en cours) — l'appareil, au-dessus
    de la Bastille, est **hors du disque des bâtiments gardés (2,5 km)** : dans toute la grille, **0 bâtiment, 672 points d'arbre**
    (1–2 km : 427 ; 2–3 km : 154) ; dans la partie visible, **0 bâtiment, 66 arbres, 103 sol** : l'est de Paris vu comme une forêt. Le même
    vol levier allumé (la scène du vol, ici la rapide) : **0 arbre, 0 bâtiment, 169 sol** visibles — l'orthophoto à plat, plus de forêt, mais
    toujours aucun bâtiment. Le vol à 90 m/s (α 13°, train sorti) ne montrait que le ciel : la vue regarde à −18° et vole à 110 m/s.
  - **coût du levier** : la grille des emprises coupées 0,27–0,75 s dans le worker (40 000–261 000 emprises), la forêt +0,9–1,3 s (le test
    de 1,3 million de candidats) : **+1,4–2,0 s sur une scène de Paris chaude de 22–23 s** (un échantillon par côté) ; la mémoire du GPU
    inchangée (tampon de 64 Mio fixe) ; le temps GPU d'une image inchangé dans le bruit (16,8 / 17,3 / 17,0 ms ; 19,9 / 19,9 ms, thermique
    « Heavy » : pas une mesure de gain).
- **Correctif derrière un levier éteint** : `renderer.earthScenery.clearCut` (défaut `false`) — les emprises des bâtiments coupés gardées
  à part (`cutHouses`) et refusées aux arbres comme celles des gardés ; partie de la clé de la scène (une bascule en refait une) ; stats
  `cutBuildings`, `keptReachM` (toujours), `clearedTrees`, `cutHousesMs`, `clearCutDrawn` (BH-API). **Il ne rend pas les bâtiments** :
  les îlots coupés deviennent l'orthophoto à plat.
- **Reste ouvert, pour Sam** : (1) allumer `clearCut` (le sol à plat plutôt qu'une forêt, +1,4–2 s par scène de ville) ; (2) la cause de
  fond — en vol l'appareil dépasse le centre de sa scène et sort de son disque de 2,5 km : garder les bâtiments par distance à la
  trajectoire ou à la caméra (`q.eye`) plutôt qu'au centre, un plafond plus haut dans les villes, une scène plus rapide, ou une avance qui
  tienne compte du temps réel de construction (36–68 s à froid à Paris, l'avance plafonnée à 3,6 km) ; non essayé. (3) La requête de
  canopée refusée (HTTP 400) à Paris n'a pas reparu ; un délai dépassé (`TimeoutError`) sur un bloc à froid.

## Des points blancs qui scintillent sur la mer et dans la brume de l'horizon (scène J0, Toulon-Hyères)

> **13 novembre 2026 — décision de Sam** : `renderer.seaSsrSafe` **allumé par défaut** (le miroir de la mer ne lit plus les pixels d'eau que
> sa passe écrit).

**État (12 nov. 2026, soir)** : cause trouvée — la réflexion écran de la mer lit des pixels d'eau en cours d'écriture (fin de
l'entrée) ; correctif derrière `renderer.seaSsrSafe`, éteint, en attente de la décision de Sam.


- **Observé** (Sam, 12 nov. 2026, e2e `j0-reference` sur ce Mac, fenêtre visible) : « plein de points blancs (pixels) qui apparaissent
  et disparaissent, comme du bruit ». **Relevé** sur les captures de la séance (M1 Max, 9691ed31) : des **rangées de points blancs
  d'un pixel, régulièrement espacés**, dans la brume au ras de l'horizon et sur la mer lointaine — sur l'ablation sans HUD aussi ; planche
  `docs/progress/j0/points-blancs-mer-2026-11-12.jpg`. **Déjà là le 10 novembre** (fiche du soir, e00182a2 : la même rangée sur la mer
  au virage) : **pas une régression** des lots du 12 (rejet par identité, appareil dans la scène, export, retrait du pilote).
- **Cause supposée, non vérifiée** : l'espacement régulier ressemble au motif d'ombrage clairsemé **du noyau des rayons `shade`** (1 pixel
  sur 8 ou 16 tracé frais à chaque image, le reste reconstruit) — celui de la mer lointaine et de la brume au-delà du patch raster, où
  sont les points ; le sol raster lui-même est ombré à chaque pixel par `shadeLite` (relevé de la session J1-5 bâtiments, PLAN-J1) : un
  pixel frais bien plus clair que ses voisins reconstruits — un reflet du Soleil bas sur l'eau, la brume — que la reconstruction et le
  temporel ne lissent pas ; le motif tourne à chaque image, d'où le scintillement.
  Une première sonde (`tests/e2e/sea-sparkle-probe.e2e.test.ts`, E2E_PROBE=1) ne l'a pas mesuré : elle comptait le texte du HUD, puis
  son vol a cabré (train rentré : l'autopilote remonte — remarque de Sam) ; dans la couleur de scène exportée (`renderer.sceneColor`),
  presque aucun point sur la mer pendant ce vol-là — à refaire en vol tenu.
- **Sonde corrigée, même jour** (`sea-sparkle-probe`, protocole de J0 : placé horloge gelée, données attendues, autopilote, automanette
  et train tenus — vol à 497–502 m ; **tuiles bloquées**, un e2e IGN tournant sur kerr-mini) : dans la couleur de scène
  (`sceneColor`), **aucun** pixel isolé ni au-dessus du blanc SDR sur la mer et la brume ; à l'écran, quelques dizaines à centaines de
  pixels qui changent entre deux images, en baisse avec le chargement, **sans écart** entre `earthRasterShading` « every » et auto, ni
  entre la sortie HDR coupée et non : **pas reproduit sans tuiles**. À refaire avec les tuiles (l'imagerie de la mer, le relevé) quand
  aucun autre e2e IGN ne tourne ; et demander à Sam l'instant et la vue où il les voit (vol frais, virage, ablation).
- **Avec les tuiles, même jour** (ce Mac, vol tenu à 496–499 m, les côtés tel que livré / sortie HDR coupée / `earthRasterShading`
  « every » / tel que livré) : **dans la couleur de scène même**, 0 à 20 pixels par image **isolés et plus clairs que le blanc SDR**
  (plus d'1,5 fois leurs voisins) sur la mer et la brume, **dans les trois réglages** — ni la sortie HDR ni l'ombrage clairsemé ne les
  font : ils naissent de l'ombrage de la mer, avant l'affichage. **Cause supposée** (non prouvée) : le crénelage du spéculaire —
  le reflet du Soleil bas (15:30 UTC, cap à l'ouest) sur des facettes de vague plus petites qu'un pixel, allumées une image et pas la
  suivante. Le motif en rangées régulières des captures reste à expliquer (la gigue du temporel ?).
- **Puis, leviers par leviers** (même jour, ce Mac, même sonde, côtés alternés avec l'état livré) : les pixels isolés au-delà du blanc
  dans la couleur de scène **restent** (0–24 par image, l'état livré 0–22) avec le spéculaire du sol coupé (`liteSkip` 67108864), la mer
  plate (`seaSurfaceOn` false), **le matériau de l'eau coupé** (`liteSkip` 1) — **l'hypothèse du spéculaire de la mer est donc fausse
  ou incomplète**. Certains tombent au centre bas de l'image, sur le nez de l'appareil (ses reflets métalliques, dans la scène depuis
  J1-5), d'autres sur la mer à droite. Peu nombreux pour « plein de points » : la mesure ne voit peut-être pas ce que Sam voit. **Cause
  inconnue** ; à faire : une vidéo ou une rafale d'écran à l'instant où Sam les voit, et les points localisés (nez, mer, brume).
- **Localisés par J2-0** (12 nov., e2e `j2-probes`, vol J0 tenu ; [fiche](progress/j2/FICHE-J2-0-2026-11-12.md) §6, planche
  `docs/progress/j2/j2-0-points-blancs-m1max-mini.jpg`) : **ils naissent avant la reconstruction** — déjà dans l'image résolue qui entre
  dans `temporal` (2–8 au-delà du blanc sur la mer par lecture), le temporel les garde aux mêmes pixels, la TAAU les étale (6–22 pixels) ;
  dans une vue tenue ils s'accumulent (des dizaines, **blancs et cyan**, sur la mer et le nez). **Selon la machine** : 113 par seconde
  dans la vue sur le M1 Max (la moitié des images), 0,23 par seconde sur kerr-mini, même scène et même code ; sur le M1 Max l'énergie de
  l'image oscille aussi d'une image à l'autre (0,1 ↔ 0,4), le mini est lisse. À chercher entre les deux machines : la cadence d'ombrage du
  gouverneur (`adaptRasterRate`, `rasterRate`), la cadence d'images (42 contre 17/s : la gigue), l'écran HDR et l'exposition de ce Mac ;
  outils : `renderer.sharpLog` (`points` par image) et `sceneStages()`.
- **Vue tenue, M1 Max (même jour, après J2-0 : 113 points/s sur le M1 Max contre 0,23/s sur kerr-mini, déjà avant le temporel)** :
  la sonde en vue tenue (`SP_HOLD=1`) les reproduit **avec les tuiles** (100–250 pixels isolés au-delà du blanc par image ; ~5 en vol),
  **aucun sans tuiles** ; ni les étoiles (`starBrightness` 0) ni l'affinage (`targetSpp` 0) ne les ôtent. À tester en vue tenue avec
  tuiles : le matériau de l'eau (`liteSkip` 1), le spéculaire (`liteSkip` 67108864), la gigue (`liteJitter`) — quand aucun autre e2e IGN
  ne tourne.
- **Vue tenue avec tuiles, M1 Max, même jour (suite)** : vus agrandis, ce sont **des points blancs semés sur la mer sombre, comme des
  étoiles**, dans la bande juste au-dessus du nez (≈ 70–80 % de la hauteur) ; **leurs lignes tombent toutes les ~10,7 px de l'export, soit
  8 px internes** (échelle 0,75) — un motif de grille. **Exclus en vue tenue** (100–260 points/image de chaque côté) : le matériau de l'eau
  (`liteSkip` 1), le spéculaire (`liteSkip` 67108864), l'ombrage à chaque pixel (`earthRasterShading` « every »), le sous-échantillonnage 1,
  la mer plate (`seaSurfaceOn`), les crêtes devant la terre, la sonde du ciel de la mer (`seaProbeOn`), le noyau de la haute mer
  (`seaWaterOpenOn`), les étoiles projetées (`starsSplat`), l'affinage (`targetSpp` 0), la luminosité des étoiles. **Suite** : chercher la
  passe par la sonde d'étapes de J2-0 (`stageProbe`/`sceneStages`) et des coupes passe par passe (`trace`, `shade`, les nuages, l'air), et
  ce qui a une période de 8 px internes (le bloc des rayons, la LUT du champ lointain — un rayon tous les 8 px —, la grille de gigue).
- **Localisés (même jour, soir, M1 Max, vue tenue, tuiles)** : **`liteSkip` 1024 (l'ombrage de `shadeLite` remplacé par un gris) les
  ôte tous (0 par image)** — ils naissent dans `shadeLite`. Sous chacun (`surfaceAt`), **la mer comme sol raster, à 2,0–2,3 km, au
  niveau 3 des anneaux**, et la couleur un **blanc neutre de 3 à 13 fois le blanc** (une émission ou une saturation, pas un reflet teinté).
  **Exclus en plus** : les groupes de `liteSkip` 126 (ombres du décor et du relief, surfaces, normale, ombres des nuages, arbres), 65664
  (imagerie et son empreinte), 21004288 (contact, ciel et rebond, ciel des vallées, occlusion), 3670016 (H3, H5, ombre de l'appareil),
  41943040 (bits restants), l'écume (`seaFoamWorldOn`), la FFT (`seaFft`), la frange du rivage (`shoreWash`), les lampadaires
  (`earthStreetLamps`), les nuages (`earthClouds` 0). **À faire** : lire `shadeLite` sur ce cas — un pixel de mer à ~2 km au niveau 3,
  sa valeur > 1 sans eau ni spéculaire —, en vidant ses termes un à un dans un noyau de diagnostic ; ce qui a une période de 8 px internes
  (les lignes des points) ; pourquoi le M1 Max seulement (kerr-mini 0,23/s).
- **Piste (avant ces leviers)** : un spéculaire de la mer filtré à l'échelle du pixel (rugosité élargie par la variance des normales FFT sous le pixel —
  Toksvig/LEAN —, ou plafonnée au loin), ou une borne des lucioles dans le temporel sur l'eau ; relève de la passe d'eau
  (PLAN-MER-WEBGPU / J4) ; mesurer avec la sonde (`SP_SWITCHES`), la couleur de scène et l'écran comparés aux mêmes instants ; `realtimeSubsampling`
  ou le taux raster à 1 pour voir si le motif suit l'ombrage clairsemé ; puis la reconstruction (`liteReconstruct`) ou la plage du
  temporel sur l'eau lointaine.
- **CAUSE TROUVÉE (12 nov. 2026, soir, M1 Max, vue J0 tenue, tuiles ; sonde `sea-sparkle-probe`) : la réflexion de la mer en
  espace écran (`seaSSR`, dans `seaShade` de `shadeWater`) lit des pixels d'eau que la même passe est en train d'écrire.** Elle
  accepte toute marque ≥ 10²⁹, donc celle d'une eau **finie** (`rasterMark(0, 1)` = 4·10³⁰) ; ces pixels sont écrits par d'autres
  groupes de travail du même envoi, `moments` et `accum` sans ordre entre eux : la marque vue finie, `accum` encore l'intermédiaire
  de `shadeLite` — l'**albédo** de la mer peu profonde (`w` = 2, turquoise), la lumière du fond —, lu comme la radiance du monde
  reflété. Son premier pas n'est qu'à ~10 m le long du rayon réfléchi (≈ 2,2 km) : le pixel touché est une ou deux rangées au-dessus ;
  pour la **rangée haute de chaque groupe 8 × 8**, c'est un autre groupe de travail. **Preuves** : sous 16 points sur 16, la rangée
  interne `y mod 8` = 0 (ou 1 à l'arrondi de `surfaceAt`), les colonnes quelconques ; la réflexion écran coupée (bit de diagnostic
  temporaire) → 0 point ; ne refuser que les marques d'eau (≥ 3·10³⁰) → 0 point, avec l'eau, son spéculaire et sa réflexion gardés.
  **Pourquoi le M1 Max seulement** (non prouvé) : une course entre groupes de travail dépend de l'ordonnancement et de l'ordre des
  mémoires du GPU (32 cœurs contre ceux de kerr-mini) ; elle explique aussi que tout changement de code autour en change l'issue.
  Dans une vue tenue le temporel garde chaque point lu — d'où l'accumulation et le scintillement.
- **Correctif derrière un levier éteint** : `renderer.seaSsrSafe` (bit raster 4096, `RASTER_SSR_SAFE_FLAG` ; trace.wgsl `seaSSR`) —
  la réflexion ne lit plus les pixels d'eau (marque ≥ 3·10³⁰), le miroir y est celui du ciel. **Mesuré** (r12, A B A B A, M1 Max en
  pression thermique « Heavy », même vol J0 tenu) : points au-delà du blanc par relevé **A 127–235 / B 28 puis 0 / A 128–277 / B 24 puis
  0 / A 97–191** (les 24–28 du premier relevé : les points gardés par le temporel avant la bascule) ; clignotants à l'écran A 118–394 /
  B 0 ; l'image (couleur de scène, points exclus) : la vue tenue dérive de ≈ −1,1 % de luminance par côté, et le levier s'en écarte de
  −0,2 à −0,3 % (les points et leurs halos retirés). **Non mesuré** : une vue sans mer (inchangée par construction : `seaSSR` seul lit le
  bit) ; le coût GPU (une comparaison par réflexion touchée) ; kerr-mini (hors réseau) ; en vol. **Décision de Sam** : allumer le levier
  par défaut (et le retirer ensuite), ou corriger autrement (lire l'image de l'image précédente pour la réflexion écran).
- **Défaut de mesure trouvé en chemin** : `renderer.liteSkip` arrive au noyau dans un float (`P.jet2.w`) avec, ajoutés, 2²⁶ quand
  `groundSpecular` est coupé — **le défaut** — (et 2²⁹ si `shoreWash` est coupé) : les bits 1, 2 et 4 y sont **perdus** (pas de 8 du
  float32 à 2²⁶). **`liteSkip` 1 n'a donc jamais coupé l'eau** dans les mesures ci-dessus (ni 2, ni 4 : les exclusions « eau »,
  « 126 », « 9 », « 129 », « 8193 » de cette entrée ne valent que pour leurs bits ≥ 8) ; c'est ce qui a fait chercher la cause hors de
  l'eau. À corriger (un mot entier, ou ces trois réglages hors du masque) ; BH-API le signale.

## ~~Des rectangles turquoise sur l'eau peu profonde devant l'Almanarre~~ — réglé le même jour : les blocs JPEG de l'orthophoto (8 × 8 pixels, 1,6 m) sur l'eau calme, lus de près sous huit empreintes du pixel seulement, le seuil du turquoise les découpant ; l'albédo du fond lu sur 3,2 m au moins (`shadeLite`, eau peu profonde) ; planche `docs/progress/mer/turquoise-avant-apres.jpg`. (Les diagnostics « albédo nul » plus bas avaient été pris pendant la recompilation : faux.)

**2026-11-11T08:50Z.** Observé (ce Mac, vue à 20 m au-dessus de l'eau devant la plage, regard −40° vers l'ouest ; planche
`docs/progress/mer/turquoise-rectangles.jpg`, trois instants) : des taches turquoise rectangulaires, à bords en marches de 1–3 m, fixes,
sur l'eau de 0–0,3 m — le turquoise des hauts-fonds (l'albédo du fond lu par `shadeLite`, `accum` w = 2) ouvert par endroits seulement.
Cause non cherchée ; pistes : les texels de la décision « fond visible » (l'orthophoto, ses huit empreintes) ou de la bathymétrie.
**Repris (même jour)** : ce n'est pas le seuil de `seaShade` (`smoothstep(0,05, 0,12)` élargi à 0,03–0,2 : rectangles à peine
adoucis — essai annulé) ; **c'est l'albédo lu sous l'eau qui est en blocs** (`shadeLite`, eau peu profonde : `earthImageryAniso` à 8
empreintes, `accum` w = 2). L'orthophoto y est filtrée par le matériel (`orthoGrad`) ; les blocs viennent donc vraisemblablement du
repli sur l'imagerie des tuiles du relief (`tileImgAt`, des entiers lus texel à texel) là où la couverture de l'orthophoto manque à ce
niveau, ou du bord de ses fenêtres (`smoothstep(2, 48, d)`). Suite : sortir `im.o` (la part de l'orthophoto) sur cette vue.
**Corrigé du point précédent (même jour, diagnostic temporaire)** : sur ces pixels l'albédo de l'eau peu profonde est **nul** — ils ne
passent pas par ce chemin (eau profonde au sens de la bathymétrie, sortie anticipée) : le turquoise n'y vient donc pas du fond vu. Et
la règle LiDAR du jour (`LIDAR_SEA_TRUST_M`) n'y est pour rien (A/B : identique désactivée). Restent : des pixels classés terre
(l'orthophoto de l'eau turquoise dessinée comme sol), ou la couleur de l'eau par région (Kd490) — à départager par `liteSkip` 1 (l'eau
du raster) sur cette vue.
**Encore (même jour)** : `rasterColumn` à 30 % de la largeur — les lignes des rectangles et l'eau autour portent **la même marque**
(4·10³⁰) et la même distance (11–15 m) : le même noyau, l'eau. Le turquoise naît donc dans l'ombrage de l'eau, pas d'un sol mal classé.
L'essai suivant (la vue de débogage des sillages, `TUNE_GSKIP` 32768) a été pris pendant la recompilation : non concluant. Reste à
couper une à une, une fois compilées, les sources de couleur de `seaShade` (sillages et bulles, Kd490, ciel reflété, SSR).
**Coupées une à une, compilées (ce Mac, 20 s d'attente chacune)** : sillages et bulles (vue de débogage `TUNE_GSKIP` 32768 : noire —
aucun), SSR (4096), ciel reflété (512), nuages reflétés (16384), ombres du Soleil (`liteSkip` 4096), ombres de contact (16384),
ombre de l'appareil (2097152) : **les rectangles restent à chaque fois**. Le diagnostic « albédo du fond nul » plus haut a pu être pris
pendant une recompilation (comme celui des sillages) : **suspect principal, à revérifier compilé** — la classification de l'eau peu
profonde dans `shadeLite` (`liteWater` : `wat.x ≥ 0,999` et `wat.y ≤ 0` → l'albédo de l'imagerie dans `accum`, w = 2, qui ouvre le
turquoise de `seaShade`), décidée par cellules (profondeur, masque) — d'où des rectangles.
**Revérifié compilé (25 s d'attente) : faux** — l'albédo du fond est nul sur toute la vue, aucun pixel n'y passe par l'eau peu
profonde ; et la couleur finale de `seaShade` remplacée par un diagnostic fait disparaître les rectangles : **ils naissent dans
`seaShade`**. Écartés encore, compilés : la lumière à travers les crêtes (S3), le champ de houle entier (`TUNE_SWELL` 0), le partage
entre noyau de pleine mer et noyau côtier (`seaWaterOpenOn` false). Restent dans `seaShade` : la couleur de l'eau par région (Kd490,
`seaWaterOf`), l'écume (`W` : moutons de Monahan en taches, dentelle couchée), le Fresnel moyenné (`TUNE_GSKIP` 2048), le reflet du
Soleil. Les rectangles sont fixes sur plusieurs minutes et d'un vert d'eau clair (54, 108, 85 contre 21, 36, 39 autour).
**Resserré encore** : rendre `water` seul garde les rectangles (ils sont dans la couleur de l'eau, pas dans le reflet ni l'écume) ;
`SEA_KD`, `calm` et la confiance de profondeur y sont uniformes ; l'ouverture du ciel (`liteSkip` 4194304) et H5 (1048576) écartés.
**Suspect restant** : les bulles des sillages — `water = mix(water, Ein · (0,02, 0,075, 0,085) / π, wk.bub …)`, exactement ce
turquoise —, des bandes de sillage fixes (un navire à l'arrêt ? des enregistrements anciens de `renderer.seaWakes`). Les deux vues de
débogage des sillages ont été prises **avant la fin de la recompilation** du noyau de l'eau (le sol de repli à l'écran, malgré 20–25 s
d'attente) : à refaire en attendant le noyau (`renderer.variants`), et lire `renderer.seaWakes` sur cette vue. **Lu** : `seaWakes` vide —
pas de navire ; reste le souffle d'un appareil (`seaWake`, hors navires) ou le fond peu profond de `seaShade` (le seuil sur
`luminance(under)` : `under` mesuré nul en moyenne, à revérifier pixel à pixel sur un rectangle). Recherche close pour cette session.

## ~~Le bord de l'eau sur la plage en marches d'environ 1 m~~ — réglé le même jour : c'était l'écume des crêtes (le seuil du Jacobien) — sa bande comptait les pentes des deux cascades longues seules ; bas sur l'eau, la plus fine calculée aussi pliait la surface sous le seuil sur la moitié de la mer (`renderer.ts` `seaFftParams` : la largeur sur les cascades calculées) ; planche `docs/progress/mer/ecume-puzzle-avant-apres.jpg`

**2026-11-11T07:50Z.** Observé (kerr-mini, `coast-swell` `SWELL_ABLATE=sand`, 20 m au-dessus de la plage de l'Almanarre, regard −40°
vers l'ouest ; planche `docs/progress/mer/l3-lame-plage.jpg` : sans L3, avec, et leur différence) : la limite entre l'eau (reflets)
et le sable est en marches d'environ 1 m (~20 px à 40 m), avec et sans L3. Pas la limite eau profonde / fond pâle (réglée par le
niveau 2) : celle de la terre et de la mer dans `shadeLite` (`sea0` du masque grossier × la hauteur du maillage `hW`, les polygones OSM
de `sceneryWaterAt`). Le pas — celui des texels z 17 (~0,9 m) ou des nœuds du patch (1,2 m) — désigne la hauteur lue : à vérifier si
`hW` vient d'un mélange LiDAR / RGE ALTI texel par texel (`lidarYields` les mêle depuis ce jour au niveau de la mer) ou du maillage.
C'est le « trait de côte en dents de scie » de l'analyse (§3), côté terre. Piste : la décision mer/terre par une hauteur filtrée sur
quelques mètres, et un fondu au lieu du seuil.

**Repris le même jour (ce Mac, sonde locale, 20 m au-dessus de l'eau devant la plage, regard vers l'ouest)** : ce n'est pas le bord
de la terre — c'est **un puzzle de plaques pâles et sombres à bords en marches sur toute l'eau très peu profonde** (0–0,3 m : relevé à
1 m, `heightAt`), **qui bouge avec le temps**. Écartés un à un : L3 (lame rendue continue — un vrai saut de `fract`, corrigé —, sans
effet sur le puzzle), le lavis du rivage (`shoreWash`), la surface maillée (`seaSurfaceOn`), le champ de houle (`shoreSwellOn`),
l'écume monde (`seaFoamWorldOn`), l'imagerie (`liteSkip` 128), les ombres du relief et des nuages (`liteSkip` 4, 32), les nuages, et
**tout le déferlement compilé hors** (`TUNE_GSKIP` 1024). **Il disparaît sans les vagues FFT** (`settings.seaFft` false). Suspects :
l'écume des cascades (Jacobien, dentelle) ou le fond vu au creux des vagues sur un haut-fond plus mince que leur hauteur. Suite :
`TUNE_GSKIP` des parts de `seaShade` une à une sur cette vue (les bits de la mer : 2048 Fresnel moyenné, …).

## ~~Le trait de l'eau en escalier devant l'Almanarre, qui bouge à chaque recuisson~~ — réglé (niveau 2 du cache ajouté aux distances au rivage, même jour ; planche `docs/progress/mer/trait-de-cote-niveau2.jpg` : avant / après, même vue)

**2026-11-11T06:20Z.** Observé (kerr-mini, `coast-swell` `SWELL_ABLATE=sand`, vue plongeante 25 m au-dessus de la plage de
l'Almanarre, regard −38° vers l'ouest ; planche `docs/progress/mer/trait-de-cote-escalier.jpg`, sans / avec L3) : la limite entre
l'eau verte (profonde) et le fond de sable pâle est **en marches de ~30 m** et se déplace entre deux captures de la même vue — avec
L3 comme sans. Ce n'est pas la surface maillée (elle refuse la plage basse : sol sous la borne des vagues, `seaFs`). Cause supposée :
la classification de l'eau peu profonde — la profondeur de Dean et le lavis tirés des distances au rivage aux nœuds de 38 m (niveau
3 du cache), dont l'iso-ligne suit les cellules des nœuds de terre, recuites quand les tuiles arrivent (au plus toutes les 2 s depuis
L1). C'est le « trait de côte en dents de scie qui change au recuit » de l'analyse du 10 novembre (§3). Il cache la lame de L3 dans
cette vue. Pistes : la distance au rivage d'un niveau plus fin (le niveau 2 du cache, 9,6 m) près de la caméra ; ou la profondeur du
pixel tirée du relief fin lui-même (la hauteur du sol sous l'eau) plutôt que des nœuds ; et un fondu sur quelques mètres au lieu du
seuil.

## ~~Des parois vertes à texture étirée au ras de l'eau, vues de la plage de l'Almanarre~~ — réglé le même jour : le LiDAR HD interpolé au-dessus de l'étang et de la plage (rampes jusqu'à 14,7 m, sous les seuils de 15 et 40 m) cède maintenant à RGE ALTI là où celui-ci dit niveau de la mer (`lidarYields`, `LIDAR_SEA_TRUST_M` 3 m, `earth-tiles.ts`) ; planche `docs/progress/mer/parois-tombolo-avant-apres.jpg`

**2026-11-11T05:45Z.** Observé (kerr-mini et ce Mac, sonde `forest-impostors` `IMPOSTOR_VIEW=43.066,6.1262,8,80,-9`, et `coast-swell`
vue `sand`) : à 8 m au-dessus de la plage de l'Almanarre, regard vers l'est, une paroi vert sombre de 10–15 m au loin (1–3 km) le long
du rivage, sa texture étirée en traînées verticales, sur une frange blanche ; une forme isolée pareille plus au centre. **Identique
avec les formes analytiques et avec les imposteurs** (`treeImpostorsOn`) : pas les arbres. Planche
`docs/progress/mer/parois-vertes-tombolo.jpg` (en haut formes, en bas imposteurs). **Cause supposée** (non vérifiée) : les
« silhouettes lointaines » — le MNS de l'IGN moins le sol ajouté aux hauteurs du relief aux niveaux z ≤ 13 (`earth-tiles.ts`,
`earthIgnSilhouettes`) — font des pins du rivage un relief vertical, que l'orthophoto habille en l'étirant. **Écartée le même jour**
(ce Mac, `forest-impostors` `SETTING_BOOT=earthIgnSilhouettes=false`, le réglage posé avant tout chargement) : les parois restent,
identiques ; elles restent aussi **sans aucun arbre dessiné** (`raster: false`, le décor pas encore là) — ni les arbres ni les
silhouettes. Reste le relief lui-même (un relevé LiDAR interpolé sur l'eau ? cf. le bloc noir de S2) ou une autre surface ; un
relevé des hauteurs par `earthTiles.heightAt` le long de l'éventail (relèvements 50–78°, 0,5–6 km) a rendu 0 partout, tombolo compris
— la mesure elle-même est à revoir (tuiles pas encore là, ou mauvaise lecture). Piste suivante : la passe de visibilité seule
(`__bh.renderer` distance/code au pixel de la paroi) pour savoir quelle surface la dessine.
**Localisé (même jour, ce Mac, `__bh.renderer.rasterColumn` à 10, 20 et 42 % de la largeur, sonde locale)** : sur ~50 lignes la
distance du patch le plus fin (niveau 0 des anneaux) reste à **231–233 m** — une paroi verticale du **relief** d'environ 14 m à
~230 m de la caméra, le sol au niveau de la mer à son pied (le lavis du rivage y fait la frange blanche), puis le sol qui s'approche
(distances décroissantes) en dessous ; au-dessus, la terre à 17–22 km. Ce n'est ni un arbre ni une silhouette lointaine : **les
hauteurs fines du cache contiennent une marche de la hauteur des pins** (14 m) au bord du tombolo. Cause à trouver dans les sources
fines (`earth-tiles.ts` : quel relevé fournit z ≥ 15 là — un MNS au lieu d'un MNT, ou une tuile interpolée sur l'eau comme le bloc
noir de S2) ; la mesure `heightAt` à 0 partout est à reprendre avec le niveau des tuiles dessinées.
**Resserré (même jour)** : `earthTiles.heightAt(q, 1 m, drawn)` le long de 43,0669° N, de 6,124 à 6,134° E (tous les ~16 m, la
source nationale « ign », niveau le plus fin z 17, `rem` 0 : les tuiles couvrent) : **0 à 1,2 m** sur la plage et le tombolo,
−0,5 m dans l'étang — **aucune marche dans les sources**. La paroi naît après elles : dans la cuisson du cache de relief (le relevé
fin ajouté au relief grossier, `terrain-cache.ts` — cf. son commentaire sur « une aiguille aussi haute que la mer était profonde ») ou
dans le maillage raster (`terrain-raster.ts`). Suite : lire les nœuds du cache (niveaux 0–2) autour de 43,0669 N, 6,1288 E.
**Encore resserré** (`renderer.terrainCacheLevel(k)`, niveaux 0–3, même ligne) : les nœuds du cache sont plats aussi (0 à 1,5 m) —
pas de marche dans les hauteurs. Mais la fenêtre du **niveau 1** (2,4 m) s'arrête vers 6,129° E, ~250 m à l'est de la caméra : là
où se tient la paroi (232 m) ; au-delà, la visibilité n'a plus de sol avant 17–22 km (l'étang des Pesquiers n'est pas dessiné). La
paroi est donc **un raccord entre niveaux du maillage raster** (le bord du niveau 1 et l'anneau du niveau suivant au-dessus de l'eau :
recouvrement, glissement des sommets — `MORPH_FULL`/`MORPH_BAND` —, ou l'anneau absent sur l'eau), dont la face verticale reçoit
l'orthophoto étirée — pas une donnée de hauteur. Suite : `settings.earthTerrainRasterView` « depth »/« difference » sur cette vue,
et les anneaux dessinés (`terrainRaster.ringsDrawn`) ; regarder si l'anneau du niveau 2 omet ses triangles sur l'eau.
**Corrigé du dernier point, trouvé (même jour)** : la vue des normales du raster (`earthTerrainRasterView` « normals ») montre de
**vraies facettes** — crêtes en dents, une pyramide —, et les niveaux 1 et 2 du cache **contiennent 617 et 435 nœuds à 12–14,5 m**
en bandes diagonales le long du tombolo (ex. 14,5 m à 43,0666 N 6,12883 E, voisins 0,5 m ; 14,7 m à 43,07688 N 6,12471 E), là où
`earthTiles.heightAt` lit 0–1,2 m (le relevé de la ligne précédente passait à côté des bandes). La marche naît donc **dans la cuisson
du cache** (`terrain-cache.ts`, `h = exact + fin − max(grossier, 0)`). Une hypothèse — la surélévation d'un niveau lointain (la
canopée du MNS, I6) gardée là où les fenêtres fines manquent — est **contredite** par l'A/B fait plus tôt : les parois restaient avec
`earthIgnSilhouettes` coupé au démarrage (il atteint bien `earthTiles.hlodOn`, `renderer.ts`, et relance le chargement). **Résolu ensuite** : `heightAt` à 1 m aux nœuds fautifs lisait 14,7 m — les tuiles z 17 elles-mêmes (le relevé de la ligne plus haut
passait entre les bandes) ; le LiDAR HD MNT interpolé sur l'eau. Ce qui suit est l'état d'avant. Reste à
savoir lequel des trois termes porte les 13 m : `earthHeightExactG` à l'empreinte du niveau, ou le relevé fin à 1 m (`earthH(q, 1)`)
— le GPU lit peut-être un texel que la lecture CPU (`heightAt`) ne voit pas. Suite : une passe de diagnostic qui écrit les trois
termes à un nœud fautif (43,0666 N, 6,12883 E, niveau 1).

## ~~Le Lander posé ne décolle pas avec U (autopilote de décollage)~~ — réglé le 11 novembre 2026 : sur ses jambes, un départ vertical sur sa poussée vectorée, à plat sur son cap, jusqu'à 200 m, puis la loi de montée (`controller/lowthrust.ts` `ourSurfaceWant`, `camera.liftOff`) ; e2e `apprendre-vaisseaux` leçon 10 avec le Lander : +10 m en 3 s, orbite 100,0 ± 0,04 km (9/9)

- **Constaté en jeu le 6 novembre 2026** (sonde `probe-moon` de la session, e2e `apprendre-vaisseaux`, ce Mac) : le
  Lander posé à Tranquillité (`__bh.game.land("moon", 0.674, 23.473)`), `launchGoal = { altKm: 100 }`,
  `setAuto("takeoff")` : 600 s plus tard, toujours posé, `pilot.auto === "takeoff"`, manette et poussée à 0, aucun
  message. Même chose après un stationnaire (8) demandé posé. Le Ranger, même place, même recette : décolle et monte
  (98 km en 600 s). Le Lander placé en stationnaire à 300 m par `hoverOver` puis U : décolle et monte.
- **Cause supposée** (lecture de `controller/lowthrust.ts`, branche du décollage) : la boucle de vitesse veut pointer
  le nez vers la poussée demandée et coupe le moteur tant qu'il n'y est pas (rampe d'alignement) ; posé, le Lander ne
  tourne pas — le Ranger a son cas particulier (« Airless, its 12° on the gear and the engine lift it at once »).
- **Piste** : un départ vertical du Lander posé (poussée sur son axe de moteurs, comme le cas du Ranger), puis la loi
  de montée ; un e2e qui le vérifie (`apprendre-vaisseaux`, leçon 10, avec le Lander).

## Vol et tests : défauts relevés en lisant le code, non vérifiés en vol

- **Constaté le 6 novembre 2026** par lecture du code (session de documentation : [VOL-AVIONS.md](VOL-AVIONS.md),
  [VOL-VAISSEAUX.md](VOL-VAISSEAUX.md), [E2E-VOLS.md](E2E-VOLS.md) §9). Rien n'a été lancé : chaque point est à confirmer.
- ~~**Des e2e lisent des membres qui n'existent pas**~~ — réglé le 11 novembre 2026 : `c.jetFigures()?.h` dans les 8
  fichiers, l'AGL par `__bh.sys.heightOverGround` (`cockpit-flight`, `ground-sunset`), l'élévation du Soleil par
  `__bh.camera.skyInfo().sun.altDeg` (`coast-survey`, et `earth-horizons`, `sky-open` qui lisaient
  `renderer.sunElevationDeg`, absent aussi) ; revolés : `cockpit-flight` (23 s, il s'arrête à 3 km), `runway-mesh`
  (altitude tenue à 4,5–5,6 m près). Ce qui était constaté :
  `c.jetModes.alt = c.last?.alt ?? …` dans 9 fichiers (`flight-quality`, `raster-motion`, `raster-flight`…) — `camera.last`
  n'existe pas (voulu : `c.jetFigures()?.h`) ; `cockpit-flight.e2e.test.ts` l. 60 et 82 attend `airInfo().agl` (pas de tel
  champ : l'étape « jusqu'à 3 km » court son plafond de 200 s) ; `coast-survey.e2e.test.ts:101` appelle
  `__bh.sys.sunElevation?.()` (inexistant : toujours `null`).
- ~~**U ne décolle probablement pas un F-35**~~ — confirmé en vol puis réglé le 11 novembre 2026 : le décollage
  automatique sur piste (`controller/runwaytakeoff.ts`) ; e2e `apprendre-avions` (la vraie touche U, 7/7). Ce qui était
  constaté : sur une piste, U lance l'autopilote de décollage orbital
  (`controller/lowthrust.ts`), qui refuse sous un rapport poussée/poids de 1,05 ; le F-35 sec est à ≈ 0,59.
  [F35.md](F35.md) dit que U décolle automatiquement. Piste : un essai en vol, puis un décollage propre aux avions ou la
  doc corrigée.
- ~~**Les grisés du HUD pour décoller et atterrir**~~ — confirmé et réglé le 11 novembre 2026 : la ligne du maintien de station
  (X1a, 998da6ac) s'était glissée entre `if (i.landed)` et son `else` ; rétabli — posé : atterrir et stationnaire grisés, décoller
  actif ; en l'air loin de tout sol (au-delà d'un demi-rayon) : décoller et atterrir grisés ; vérifié par une sonde (orbite
  à 505 km, posé, stationnaire à 300 m). Ce qui était constaté : (`src/ui/flighthud.ts`, vers la ligne 2274) dépendent d'un `else` qui
  semble rattaché à la condition du maintien de station : ils ne s'appliqueraient qu'avec un appareil à moins de 5 km.
- ~~**Affichage TAT/SAT de l'A320**~~ — confirmé et corrigé le 11 novembre 2026 : `air.T` est la température statique (la
  SAT) ; la TAT = T·(1 + 0,2 M²) en kelvins (`a320/du/data.ts` `airTemps`, test `a320-temps` : FL370 ISA M 0,78 → SAT −56,5 °C,
  TAT ≈ −30 °C). Non revu en jeu sur l'ECAM. Ce qui était constaté : (`src/a320/du/data.ts`, vers la ligne 203) : une température en °C divisée par
  `1 + 0,2 M²` ; la SAT affichée serait fausse en vitesse.
- **Limites non appliquées** — **décision de Sam (11 novembre 2026) : laisser tel quel** (ni alarme ni dégât ajoutés ; la doc le dit) : aucune vitesse de train, de volets ni VMO n'endommage un avion ;
  aucune masse maximale de l'A320 ; la ZFW du MCDU ne change pas la masse ; le ralenti du F135 n'est pas lu (manette 0 =
  poussée 0).

## ~~Près des mondes de Gargantua : deux points vus en vérifiant CIRC (11 novembre 2026)~~ — réglés le même jour : la hauteur par défaut au-dessus de l'air (`game/place.ts`, Miller 200 km, une minute sans dommage) ; le décollage (`controller/planet.ts`) tourne à `frameRate(F)`, part à la verticale et finit par CIRC — il ne quittait d'ailleurs pas le sol (constaté en vol) ; e2e `gargantua-circ`

- **`game.orbit("miller")` par défaut (100 km) place le Ranger dans l'air de Miller** : à ~10 km/s, sa coque y brûle en moins de
  40 s (« the hull burnt through at 1151 K ») — la hauteur par défaut des planètes de Gargantua (BH-API : 100 km) est sous le haut
  de l'air de Miller. Constaté par une sonde (ce Mac) ; non corrigé (choix : la hauteur par défaut au-dessus de l'air, comme de
  notre côté « clear of the air × 1,25 »).
- **Le décollage de Miller (`controller/planet.ts` `surfaceWant`) tourne le repère à n·ut**, quand le placement en orbite et la
  circularisation prennent `frameRate(F)` (l'étirement de la métrique près de Gargantua compris) : la vitesse orbitale qu'il vise
  peut être fausse de quelques pour cent. Lecture du code seulement ; non volé.

## ~~Les houppiers proches très étirés sur une pente raide (Chamonix)~~ — réglé le 12 novembre 2026 : l'élancement du houppier borné par sorte (les bandes jaunes, à part, restent ouvertes)

- **Constaté le 12 novembre 2026** (sonde `forest-wind`, kerr-mini, avec et sans vent : ce n'est pas le vent) : sur la pente boisée au-dessus
  de Chamonix (45,912 N, 6,872 E), la vue 40 m au-dessus du sol, 15° vers le bas — les feuillus en « œufs » hauts et étroits, les
  conifères en colonnes à étages, des bandes jaunes de sol au soleil entre eux. Capture
  `remote-results/20261112-020906-forest-wind/artifacts/remote-results/forest-wind-alps5/p1-still-a.png`.
- **Cause trouvée et corrigée le 12 novembre 2026** : le rayon d'un houppier est celui de la cellule (7 m : 2,1–3,3 m), sa
  hauteur celle de l'arbre (le MNH de l'IGN : 25–33 m pour les épicéas et les hêtres des Alpes) — un feuillu de 30 m devenait un
  ellipsoïde de 10 m de demi-hauteur sur 2,7 m de rayon, un épicéa un cône 12 fois plus long que large. L'élancement est maintenant
  borné par sorte (`KIND_SHAPES.slender` : demi-hauteur ≤ 1,5 rayon pour un houppier rond, longueur ≤ 6 rayons de base pour un
  cône, 5 pour un fuseau), le sommet en place, le fût plus long et entrant d'un dixième dans le houppier : un seul lecteur WGSL
  (`forest.wgsl` `forestShape`, pour le traceur, le raster et ses proxies), son jumeau CPU (`forest.ts` `shapeOf`, pour les contacts
  et `check-forest`), et les modèles des imposteurs (`tree-model.ts` `treeEnvelope`). Planche
  `docs/progress/vegetation/houppiers-elancement-chamonix.jpg`.
- **Reste ouvert — les bandes jaunes en diagonale entre les arbres** (avant et après). **Cause établie le 12 novembre 2026** (sonde
  `forest-wind`, `WIND_AB=treeShadowOn`, même vue, ce Mac) : sans la carte d'ombre des arbres, plus de bandes. La pente regarde au
  nord-ouest, le Soleil de 9 h 30 UTC vient de l'est-sud-est : incidence ≈ 74°, les ombres des houppiers très allongées, les trouées
  en bandes. Et la carte dessine les **proxies circonscrits sans découpe** (`scenery-raster.ts` `shadowVs`, aucun fragment) :
  l'octaèdre d'un houppier rond couvre vu du dessus ~1,9 × l'aire de son disque, la pyramide d'un cône 1,27 × — les ombres d'arbres
  presque deux fois trop larges, opaques et à bords francs. **Correctif proposé, écrit puis mis de côté** (Sam, même jour : J1 d'abord,
  sans changer l'image) : un `shadowFs` qui écarte les texels hors de la silhouette du houppier vue du Soleil (droite vers le Soleil
  dans le repère unité de la sphère ou du cône), la profondeur restant celle du proxy ; à mesurer (`trees' shadow map`, image).
- **Le correctif fait le 14 novembre 2026 (~20:43 UTC)** (PLAN-J3 J3-3, après J1) : `scenery-raster.ts` `shadowFs` — un texel de la carte n'est
  gardé que si sa droite vers le Soleil traverse le houppier (la sphère unité, ou le cône unité : sa base, son flanc) ; les troncs entiers ; levier
  de comparaison `renderer.treeShadowCut` (vrai par défaut). **Mesuré** (kerr-mini, la vue du constat, `forest-wind` `WIND_AB=treeShadowCut`) :
  l'image +13 à +17 % de luminance moyenne (8,17 → 9,24–9,58 ; A/A 0,00 et 0,34), le sol au soleil (> 40) 3,0 → 3,3–3,7 % ; GPU p50 inchangé
  au bruit (174 / 174–176 ms, cette vue très lourde) ; aucune erreur WebGPU. **Les bandes restent** en partie : les trouées entre des ombres
  allongées par le Soleil rasant (incidence ≈ 74°) — l'aspect attendu ; leur netteté (bords francs, opaques) non traitée.

## ~~La lumière de l'appareil en retard après un saut d'horloge (le ciel d'avant gardé des minutes)~~ — réglé le 13 novembre 2026 (~23:58 UTC)

- **Trouvé par la sonde de cohérence de J3** (phase J0 `coherence`, kerr-mini) : au coucher, l'heure avancée de 5 minutes à la fois, le ciel
  que reçoit l'appareil valait **1,20 à 1,80 fois** celui du sol (19:05 → 19:20 UTC), et seulement 1,00–1,02 l'heure avancée de 15 minutes.
- **Cause** : la sonde de l'appareil n'était réécrite entière (`envSpread`) que si son ciel changeait d'une demi-luminance ou si un astre
  bougeait de 0,1 rad sur ses axes **inertiels** — où le Soleil ne bouge presque pas au coucher (c'est la Terre qui tourne). Sinon, une image de
  fenêtre courte, puis la moyenne lente (jusqu'à 512 images, un texel sur seize toutes les quatre) : le ciel d'avant gardé des minutes. En
  jeu : après le curseur du temps, un `setDate`, un saut de quelques minutes.
- **Correctif** (`renderer.ts` `probeDrift`) : la sonde réécrite sur 4 images quand le Soleil tourne de plus de ¼° **sur les axes du corps
  proche** depuis la dernière réécriture (au seuil d'un texel, 1,4°, un saut de 5 minutes sur deux passait encore). Levier de mesure
  `probeSunJump`. **Mesuré** (même balayage) : 1,20 / 1,35 / 1,50 / 1,80 → **1,003 / 1,004 / 1,003 / 1,006** ; midi inchangé (0,957). Coût : au
  temps réel, quatre images de sonde de plus par minute de jeu (non chronométré).

## Le dessin de l'appareil coûte 4 à 5 ms sur kerr-mini (et non 0,25 ms) — le MSAA 4× de sa passe

- **Mesure propre** (14 nov., ~01:03 UTC ; kerr-mini, e2e `perf-ab` `SET=ship SUBS=4 NOVSYNC=disable-gpu-vsync`, fenêtre 1600 × 1000, F-35 à
  900 m au nord de Tarifa, côtés A B B A A B, **les données attendues avant la première paire** ; A/A +0,8 ms) — Δ de l'image en sautant :

  | Ce qui est sauté | Δ |
  |---|---:|
  | l'appareil entier, depuis le cockpit (`debugSkipShip`) | −4,4 |
  | ses coques (`ship.debugSkip` `hull`), depuis le cockpit | −2,3 |
  | l'appareil entier, caméra « chase » | −5,1 |
  | l'appareil entier vu de 30 m / de 300 m (monture « around ») | −5,3 / **−2,1** |
  | ses coques, vu de 30 m | −5,4 |
  | ses verrières / flammes et feux / brume de chaleur, vu de 30 m | −0,2 / +0,2 / +0,1 |

  Avant (mêmes runs, autres positions — valables) : l'ombrage des coques au bruit, même réduit à un gris constant (`ship.debugFs` 8) ; ses
  parties (ombre, réflexion d'écran, spéculaire) au bruit ; la composition dans la scène (`shipInScene`) −0,8 ; le masque propre +0,9 ; la carte
  d'ombre −1,2 ; la profondeur préalable au bruit. **Retirés** : les « −10,5 à −12,1 ms à 30 m » et « −5,9 à −7,0 ms des flammes » — chaque fois la
  première paire d'un passage, mesurée pendant que le sol et le décor de Tarifa arrivaient encore (son côté A 66–68 ms au lieu de 62–64) : un
  biais de 4 à 6 ms que l'ordre A B B A A B n'annule pas (non linéaire) ; `perf-ab` attend maintenant les données avant la première paire.
- **Reproduit** (second passage identique, A/A −0,1) : −4,5 / −3,8 / −5,3 / −5,8 / **−2,6** / −4,5 ; verrières +0,9, flammes +1,2, brume +0,2.
- **Lecture** : le coût est le dessin des coques (le F-35 : 93 000 triangles, MSAA 4×, et le trafic du détroit), **pas leur ombrage**, et il
  croît avec la surface couverte (4–6 ms de près). **Vu de loin, rien d'établi** (~01:21 UTC) : à 300 m l'appareil entier −1,9 et ses coques seules
  −1,5, pour un A/A +1,3 — au bord du bruit ; et 90 000 sommets ne pèsent presque rien pour ce GPU (hors ligne : depuis le cockpit, 3 % des
  triangles opaques du F-35 sont dans le champ) : la « part des sommets ≈ 2 ms » écrite plus tôt était une lecture trop forte — **retirée**.
  Restent, pour le coût de près : la rastérisation MSAA 4× (deux fois : la profondeur préalable puis l'ombrage), les coûts fixes des passes.
- **Sur J0** (~01:16 UTC, l'ablation `ship` de `j0-reference`, ordre base, ship, base, ship, base, kerr-mini à 1 278 MHz, « Nominal ») : GPU p50
  56,4 / 55,3 / 55,3 ms contre **52,2 / 52,0** sans le dessin de l'appareil — **−3,3 à −3,6 ms** ; le −0,25 du 10 nov. (GRAPHICS-PIPELINE §8.4)
  **périmé**. Les deux scènes concordent : l'appareil, 3,5 à 4,5 ms sur kerr-mini (cible 40 ms).
- **Le levier nommé : le MSAA 4× de sa passe** (~01:36 UTC ; `SHIP_MSAA`, une constante lue au chargement — `globalThis.__shipMsaa = 1` avant la
  page, `perf-ab` `SHIP_MSAA=1` —, la passe dessinée alors droit dans son image résolue). En 1×, sauter l'appareil ne rend plus que **−0,9 / +0,2
  ms (cockpit), −0,8 / −1,1 (chase), −3,3 / −0,3 (30 m)**, contre −4,4 à −4,8 / −5,1 à −5,6 / −5,3 à −5,8 en 4× (deux passages chaque) : **le
  MSAA de l'appareil coûte 4 à 5 ms sur kerr-mini**. Retirer l'usage `TEXTURE_BINDING` de sa profondeur multiéchantillonnée (que rien ne lit) :
  sans effet mesuré (gardé, l'usage juste). **L'image** (captures `perf-ab` `SHOTS=1`, vue à 30 m, kerr-mini, non commitées — budget des
  binaires plein) : en 1× les bords de l'appareil en escalier (ventre, dérives), ses petits feux et lignes fines scintillent davantage ; en
  mouvement, des bords qui sautillent. **Décision de Sam** (PLAN-J3 §8, question 6) : garder le 4× (son prix, 4–5 ms) ou passer à 1× (l'appareil
  lissé par l'accumulation temporelle seule — aujourd'hui son poids d'image ≥ 0,5, `CRAFT_ALPHA` : à revoir alors) ; rien n'est changé.
- Un niveau de détail vu de loin : gain non établi (≤ 2 ms, au bord du bruit).
- **La boîte de la passe n'est pas le levier** (~03:13 UTC ; `ship.lastBox`, relevé par `perf-ab` `SET=ship`) : cockpit et « chase » 100 % de
  l'image (1440 × 810), coût −3,8 / −6,7 ms ; vu de 30 m 22 %, −5,0 ; de 300 m 8 %, −2,6 (A/A −0,2) — le coût ne suit pas l'aire de la boîte
  (l'effacement et la résolution du MSAA) mais les pixels de l'appareil : resserrer la boîte ne rendrait presque rien. Le levier reste le MSAA
  lui-même (question 6 de PLAN-J3).

## ~~Le HUD : l'oscilloscope spatial touche la carte du hub d'un pixel (e2e `hud-layout`, état « 02-circ »)~~ — réglé le 14 novembre 2026 (~15:19 UTC)

- **Constaté** (14 nov. 2026, ~03:21 UTC, kerr-mini) : `.fl-hubcard [1106,783,258,265] × space-scope [1267,560,314,224]` — **aussi avec le code
  d'avant** (`hud/layout.ts` de HEAD remis pour l'essai) : antérieur. `fit` garde 6 px de marge avec les panneaux qu'il connaît : la carte du hub
  n'était sans doute pas encore dans sa mesure (en cache 250 ms) quand l'oscilloscope a été placé. Non cherché plus loin.
- **Réglé** : la carte du hub, ancrée en bas, grandit vers le haut quand une ligne s'ajoute ; la mesure des panneaux (en cache 250 ms) gardait
  son ancien haut. `flighthud.ts` redemande la mesure (`hud/layout.ts` `remeasure`) quand la carte apparaît, disparaît ou change de hauteur
  — pas à chaque mise à jour : une mesure coûte ~1,6 ms. `hud-layout` **10/10 deux fois** (9/10 avant, deux fois) ; tests HUD 151/151.

## L'observatoire : la bouche du trou de ver à peine plus claire que le ciel au télescope (e2e `observatory`, 1 sur 6)

- **Constaté** (14 nov. 2026, ~15:27 UTC, kerr-mini, trois passages) : « the wormhole: found as Gargantua… » — le posemètre spot lit le cœur de la
  bouche **1,32 / 1,33 / 1,83 fois** le ciel derrière (le test veut > 2) ; valeurs brutes 3,5·10⁻¹¹ contre 1,9·10⁻¹¹. Capture (`E2E_SHOTS`) :
  ciel bleu de crépuscule (2026-01-11 17:32 UTC, « au mieux près de Saturne »), la bouche à peine visible dans le cercle. Les 5 autres tests
  passent. Déjà noté en échec à la fin de PLAN-CAMERA-AAA (29 oct.). **Non tranché** : le ciel du soir plus clair depuis (modèles du ciel et du
  crépuscule revus) ou l'autre univers plus sombre dans la bouche ; à comparer à une version d'octobre (`ab-commit`).
- **Tenté** (même jour) : `ab-commit 3f825497` (14 oct., le posemètre spot) + `ab-e2e` sur kerr-mini — le serveur de développement d'alors
  échoue en `EMFILE` (trop de fichiers ouverts, même `ulimit -n 65536`) ; en `NODE_ENV=production` il sert, mais **le harnais e2e d'aujourd'hui ne
  démarre pas sa page** (`beforeAll` expiré à 200 s) : pas de côté A. Le côté B redonne 1,30. Pour trancher : un harnais d'époque (le test et
  `lib/` de ce commit), ou une sonde du ciel et de la bouche séparés (la luminance du ciel à la même heure, l'autre univers seul).
- **Sondé** (~15:39 UTC, `OBS_SHIFT_H`) : **la bouche est intacte, c'est le ciel**. Au « meilleur moment » de l'observatoire le Soleil n'était
  qu'à −12,2° (crépuscule nautique : la règle de l'observatoire, `system/observing.ts`, −12° pour tout objet faible ; le meilleur moment, le plus
  haut, tombe au début de la fenêtre pour une bouche qui se couche tôt) — 1,42× ; deux heures plus tard, Soleil −21,7°, **6,27×**. **Fait** : le
  trou de ver veut la nuit astronomique (`seeingRule` : Soleil sous −18°, test unitaire) — son meilleur moment 18:09, Soleil −18,1° : **1,86×**,
  encore sous 2. **Reste ouvert** : le ciel du modèle à −18° est ~4 fois celui de la pleine nuit (4,7·10⁻¹³ contre 1,2·10⁻¹³) — le crépuscule réel
  y est presque éteint : un crépuscule du modèle trop long ? À mesurer contre une courbe de référence (luminance au zénith selon la profondeur du
  Soleil) avant d'y toucher ; le seuil du test laissé tel quel.
- **Mesuré ensuite** (~15:43 UTC, J0 `coherence` de midi à la nuit, Toulon 10 juillet, `sunAlt` relevé) : **le crépuscule du modèle finit où il doit**
  — le ciel tracé (sonde de l'appareil, fond de nuit compris) vaut 7,5× son plancher de nuit à −12,7°, 2,3× à −15,1°, 1,1× à −17,2°, 1,0× à −19,2°
  (le crépuscule réel s'éteint à −18°). Les 4× de l'observatoire à −18° tiennent donc plutôt à la direction visée (bas sur l'ouest, du côté du
  Soleil couché) qu'à un crépuscule trop long. Le seuil du test (> 2) reste une question de moment choisi, pas de modèle.

## La compilation du noyau de Jupiter proche : ~200 s à froid (M1 Max, 6 nov.) — 60 s sur kerr-mini le 13 nov., ~47 s à l'arrivée d'un voyage depuis le 13

- **Constaté le 6 novembre 2026** (Sam : « 200 s pour Jupiter »), en écrivant l'e2e `aurora-jupiter` (AM3).
- **Mesuré** sur le MacBook Pro M1 Max, Chrome lancé par l'e2e, cache de pipelines vide : la caméra à 7 000 km au-dessus de
  45° N de Jupiter (dans son ombre), le noyau du traceur pour cette vue se compile en **203 s sans les aurores** et **219 s
  avec** (`__bh.renderer.compilesPending` à 0). Sonde e2e jetable, même vue, réglage `aurora` 0 puis 5. Après la compilation
  du traceur, le noyau de la sonde de lumière (« the light probe (auroras) ») en demande encore ~60 s.
- **Ce n'est pas l'aurore** : la variante sans aurore met déjà 203 s. C'est le noyau du détail proche des géantes
  (`NEAR_DETAIL`, la tuile de turbulence, le volume des nuages `giantInside`…), compilé à la première approche.
- **Effet** : à la première approche de Jupiter, l'image attend plus de trois minutes sur ce Mac (plus sur le mini, le PC
  Windows non mesuré). Les e2e de Jupiter doivent attendre jusqu'à 5 min à froid (`aurora-jupiter` le dit dans son bandeau).
- **Piste** : mesurer le temps de compilation par fonction comme pour PLAN-LEAN-TRACER-KERNELS (P0–P10 : la Terre passée de
  134 à 19 s) ; spécialiser le noyau des géantes (ce que la caméra proche n'utilise pas) ; compiler en avance dès que
  Jupiter devient la destination (G, l'Atlas, `near`) — ANALYSE-STRATEGIE §8 « anticiper les compilations ».
- **Remesuré** (2026-11-13 ~23:02 UTC, kerr-mini ; l'ancien chiffre est du M1 Max, autre machine) : la vue près de Jupiter demandée → plus rien ne compile,
  **60,3 s à froid** (une constante de pipeline poussée d'un cheveu, `AJ_COLD` : le cache du pilote manqué, comme à chaque nouvelle version) et
  **5,2 s à chaud** — `main` 42–47 s puis `env` 19–20 s, en série. La clé de Jupiter proche est celle de Mars (NEAR_KIND 2, monde avec air).
- **Fait : la compilation en avance au départ d'un voyage** (`renderer.prewarmNear`, appelée par `travelTo` — G, ⇧G, `goTo`, les visites) :
  la clé du corps visé devinée juste (celle de l'arrivée, 2/2) ; e2e `voyage-prewarm`, voyage G de la Terre à Jupiter (20 s), noyaux à froid :
  attente à l'arrivée **73,7 / 73,7 s → 46,7 / 47,6 s** (A/A serré des deux côtés). Plafond de ce levier : la durée du voyage. **En passant** :
  l'indicateur des compilations perdait le libellé d'un noyau quand un autre du même nom finissait (35 s de compilation de Jupiter affichées
  « rien ») — compté maintenant. **Reste** : ~47 s à froid après un voyage de 20 s (le noyau principal partage le GPU avec celui d'un monde sans
  air croisé au départ, 36 s pour rien) ; la spécialisation du noyau des géantes (ce que Mars apporte à leur clé commune) non essayée.
  **Lu dans le code** (non vérifié en vol) : le corps « proche » est le plus proche en rayons à moins de 300 de ses rayons (`local-patch.ts`
  `LOCAL_RANGE`) — la Lune jusqu'à ~520 000 km d'elle : en quittant la Terre la caméra passe dans sa portée, sa clé (NEAR_KIND 3) compile
  pendant le voyage, en concurrence avec celle du but (`main` de Jupiter 42,6 s seul, 47,3 s à côté). Gain d'un correctif ≈ 5 s à l'arrivée
  (règle 1 : petit) ; il toucherait à la portée du corps proche en transit — pas fait.

## ~~Le ciel de nuit de la sonde de lumière du Ranger, ~40 fois son sol~~ — réglé le 13 novembre 2026 (~21:41 UTC) : la borne provisoire retirée

- **Constaté le 6 novembre 2026** (AM2). La nuit à Tromsø, la mer des fjords dessinait une bande blanche saturée le long de
  l'horizon, avec ou sans Lune. La sonde relue : son ciel ~4·10⁻⁶, son sol ~10⁻⁷ (unités de la scène), alors que la vue
  principale dessine le ciel plus sombre que la neige. Sans le vaisseau, la bande disparaît (moyenne 170 → 4).
- **Raccord provisoire** (a1e34357) : dans `seaShade`, le reflet de la sonde est borné à 4 fois le ciel clair du modèle de la
  caméra.
- **À trouver** : pourquoi le ciel de la sonde est si clair la nuit (échelle du fond de ciel liée à l'exposition ?
  `physicalPoints` des étoiles ?) ; puis retirer la borne.
- **Relevé du 13 nov.** (~20:54 UTC, phase J0 `probedump` au-dessus de Tromsø à 500 m, `PROBE_DATES` 15 déc. 22:00 et 11:00 UTC, run
  `…-probedump-tromso`) : la nuit, la sonde (f32) vaut ~1,2·10⁻¹⁰ en haut, ~1·10⁻¹¹ en bas (axes de la sonde) ; le jour d'hiver ~1,6·10⁻⁷ /
  ~9·10⁻⁸. Les 4·10⁻⁶ du 6 nov. ne se reproduisent pas (le modèle de nuit a changé depuis). **Lié** : jusqu'au 13 nov. la sonde était recopiée
  brute en demi-flottants — à ~10⁻¹⁰ la nuit, mille fois sous le plus petit normal : le ciel reflété par la mer y était **nul** ; depuis la mise
  à l'échelle (PROBLEMES ci-dessus, réglé) il est lu. `probeNoStar` écarté (il ne retire que l'astre principal, pas le fond d'étoiles).
  **Reste** : revoir la nuit à Tromsø avec la mise à l'échelle pour décider si la borne `4 × ciel clair` sert encore.
- **Revu** (~21:01 UTC, phase `seadusk` à Tromsø, `SEADUSK_DATE` 15 déc. 22:00, vue de trois quarts vers l'est, run `…-seadusk-tromso` ; un levier
  de mesure `TUNE_SEA_NOCLAMP` ôte la borne) : **aucune bande blanche, avec ou sans la borne** ; 143 000 pixels diffèrent de plus de 6 entre
  les deux vues, sans A/A pour séparer la borne du scintillement des lumières et des étoiles. **Non conclu** : la vue d'origine (les fjords vers
  l'horizon, l'e2e des aurores AM2) reste à revoir avant de retirer la borne ; le levier reste (0 par défaut) jusque-là.
- **Réglé** (~21:41 UTC) : la vue d'origine (`aurora-oval`, Tromsø au sol vers le sud, Kp 4 ; `AO_TUNE` passe un levier à chaque vue) **sans
  la borne** : aucune bande blanche (le bas de l'image 31,3 contre 30,9 avec la borne, le ciel 9,0 / 9,0 ; runs `…-aurora-clamp`,
  `…-aurora-noclamp5`) ; au crépuscule de J0, la mer 76,05 contre 76,04 (`…-seadusk-clamp`). La borne n'agissait plus nulle part depuis la mise
  à l'échelle de la sonde (les sous-normaux des demi-flottants, ci-dessus) : **retirée de `seaShade`** avec son levier.

## L'aurore de la face nuit invisible quand la caméra est au soleil, dans l'espace

- **Constaté le 6 novembre 2026** (AM2) : à 4 000 km au-dessus du Canada, caméra au soleil, l'exposition suit la lumière
  qui tombe sur la caméra (`earthSunlight`), l'œil est adapté au jour, la face nuit et son aurore restent noires.
- **Piste** : une exposition qui tient compte de ce que la vue regarde (le posemètre lit déjà la scène pour la retenue des
  hautes lumières) plutôt que de la seule lumière incidente, hors de l'atmosphère.

## ~~Jupiter vu de près depuis l'hémisphère sud : l'image parfois toute noire~~ — réglé le 13 novembre 2026 (~22:16 UTC) : un signe perdu dans `giantLevel`

- **Constaté le 6 novembre 2026** (AM3, e2e `aurora-jupiter` et une sonde jetable) : la caméra libre à 7 000–14 000 km
  au-dessus de 50–55° S, regardant vers le sud, l'image est entièrement noire, étoiles comprises (luminance moyenne 0,1 sur
  255), **aurore éteinte comme allumée, de jour comme de nuit** — ce n'est pas l'aurore. Une autre fois, la même vue
  s'affiche (étoiles, limbe, ovale sud). Pas d'erreur GPU (`gpuErrors` 0), temps GPU normal (7–14 ms), une fois 0,5 ms.
- **Piste** : un NaN ou une exposition qui part (le posemètre après la coupe), le chemin des géantes proches
  (`giantInside`, la tuile de turbulence) sur l'hémisphère sud ; relire la luminance du posemètre et les pixels NaN dans
  cette vue.
- **Reproduit et rétréci** (~21:57 UTC, e2e `aurora-jupiter` sur kerr-mini, runs `…-aurora-giants-now`, `…-aurora-jupiter-diag` ; le test
  relève désormais l'exposition et la couleur de scène relue) : la vue `south-act5` (0,2 RJ au-dessus de 50° S, vers le sud) est **noire,
  étoiles comprises**, deux runs sur deux — et le test passe (il ne vérifie pas l'image). La couleur de scène (`sceneColor`, l'image de la
  reconstruction) : **exactement 0 partout** (max 0, moyenne 0), **aucune valeur non finie** ; l'exposition 32 EV comme dans les vues qui
  marchent (`north-act5` max 0,15, `south-far-act5` à 0,5 RJ max 0,047). **Ni un NaN, ni l'exposition** : le traceur rend un noir absolu.
  **Piste** : la caméra dans l'enveloppe du volume de la géante (PLAN-GEANTES-VOLUME, la hauteur tangente — V3) près de la surface au sud
  (aplatissement 0,065 : à 50° S le rayon est plus court) — tout absorbé ; à vérifier en faisant varier l'altitude.
- **Balayé** (~22:00 UTC, `AJ_SWEEP=1`, run `…-aurora-jupiter-sweep`) : au-dessus de **50° S**, l'image est nulle **quels que soient le
  regard** (vers le sud, le nord, l'horizon) **et la hauteur** (0,1 et 0,2 RJ) ; à **30° S** et, en miroir, à **50° N** elle est normale (max
  0,225 et 0,11). La piste du volume (la hauteur) tombe : **c'est la position de la caméra**, à ces latitudes du sud, qui éteint toute l'image —
  vraisemblablement un paramètre par image calculé depuis la caméra qui devient non fini (rendu ensuite à 0 par un `max(…, 0)`), ou un
  chemin choisi par la caméra (la tuile de turbulence des géantes proches, `bakeGiantTile` ; `giantInsideOn`). Prochain pas : relire les
  paramètres de l'image (`P`) dans cette vue, chercher le non-fini.
- **Paramètres relus** (~22:03 UTC, run `…-aurora-jupiter-params`, le test relève `renderer.paramsF`) : **aucun non-fini** dans les paramètres
  de l'image, dans la vue noire comme ailleurs. Le défaut est donc côté GPU : une table ou une texture calculée depuis la caméra et lue par
  tout pixel (candidats : la tuile des géantes proches `bakeGiantTile`, les tables du ciel ou de l'air de la géante, la sonde) — à relire
  par une passe qui compte les non-finis d'une texture (comme `readSeaSky`).
- **Écarté aussi** (~22:06 UTC, runs `…-aurora-jupiter-bodies`, `…-aurora-jupiter-key`) : la table des corps (`bodyData`) sans non-fini ; **la même
  variante du noyau** (clé 134234848, compilée, ni échec ni abandon) dans les vues noire et normales, le pipeline raster, pas de raster de
  corps. Reste une donnée calculée sur le GPU depuis la position de la caméra (la tuile, l'air de la géante, la sonde) : un lot à part, avec
  une relecture de texture par candidat.
- **Écarté encore** (~22:08 UTC, run `…-aurora-jupiter-hd`) : la carte HD (« jupiter », complète) et la tuile (« done ») **les mêmes** dans les
  vues noire et normales. Reste un calcul **dans le noyau**, commun à tous les pixels et fonction de la position de la caméra (la figure
  aplatie de Jupiter vers 50° S, l'air ou le pont de nuages à la verticale de la caméra — `giantInsideOn`, `GI_FAR` —) devenu non fini :
  prochain pas, une sortie de diagnostic du noyau (la valeur au pixel central, par étape) — un lot à part.
- **Cause et correctif** (~22:16 UTC) : `trace.wgsl` `giantLevel` (et son jumeau `giant-clouds.ts`) prenait `n.y · |z| / ba` — `n.y` signé, `|z|`
  non : au sud le terme passait négatif, le facteur de niveau traversait l'infini vers 45° S et devenait négatif au-delà ; `giantInsideOn` (la
  hauteur de la caméra × ce facteur sous le pont de nuages + 450 km) prenait alors la caméra **sous les nuages** : le chemin intérieur
  absorbait tout, étoiles comprises. Le terme signé (`n.y · z / ba`) rend le facteur symétrique (1,052 à ±50°). **Vérifié** (kerr-mini, run
  `…-aurora-jupiter-fixed`) : `south-act5` montre étoiles, Voie lactée et l'ovale sud (max 0,095 au lieu de 0) ; les cinq vues du balayage
  normales ; un test unitaire fige la symétrie (`tests/giant-clouds.test.ts`, 13/13). **Touchait aussi** (non vérifié à l'image) : les hauteurs
  des ponts et des brumes dans l'hémisphère sud des géantes (le facteur faux de 0 à 45° S), les chiffres du cockpit d'un appareil au sud.

## ~~Le coût de l'aurore terrestre de près, la nuit : +4,6 ms sur le M1~~ — mesuré nul le 13 novembre 2026

- **Mesuré le 6 novembre 2026** (e2e `aurora-cost` sur kerr-mini, Nominal, plein écran, ABAB, médiane de 24 lectures) :
  Tromsø, Kp 4, de nuit, regard au sud : 36,2 → 40,8 ms (échelle de rendu 0,75 des deux côtés), ~+12 %. Depuis 400 km :
  +2,1 ms (échelles différentes, à refaire). Le schéma de la magnétosphère : +2,3 ms à échelle 1,00 après passage à la
  demi-résolution (≥ +5,5 ms avant). Jupiter : +0,5 ms.
- **Déjà fait** : 16 évaluations par rayon au lieu de 40 ; aucun noyau d'aurore quand l'œil est adapté à plus de 1 000 lux ;
  les rayons qui restent sous 45° de latitude magnétique sautés (gain de ces deux tris non mesuré).
- **Piste** : le cache par direction d'Alex (§ 7.5 : une carte octaédrique marchée depuis l'œil, une bande par image, lue par
  la composition) — au-delà de ~100 km sans parallaxe ; la marche à ¼ de résolution recomposée.
- **Remesuré le 13 nov.** (~22:30 UTC, e2e `aurora-cost` sur kerr-mini, run `…-aurora-cost-now`) : **Tromsø Kp 4 de nuit 37,05 → 36,95 ms
  (Δ −0,1, au bruit ; échelle 0,75 des deux côtés)**, l'aurore bien dessinée (vue relue) — le coût de l'aurore au sol a disparu (les tris
  ajoutés depuis — moins d'évaluations, rien sous 45° de latitude magnétique, aucun noyau au-delà de 1 000 lux —, leur gain enfin mesuré). Jupiter
  +0,4 ms. Depuis 400 km +1,7 ms et le schéma de la magnétosphère +3,35 ms : **échelles différentes entre les côtés** (0,88 / 1,00 et
  0,88 / 0,80) — non lisibles, à refaire à échelle fixe. **Règle 1** : au sol, plus de gain à prendre ; pas de lot de performance.
- **À échelle fixe** (~22:35 UTC, `AC_FIXED=1`, run `…-aurora-cost-fixed`, kerr-mini) : Tromsø −0,55 ms (nul), **orbite à 400 km +0,95 ms**,
  Jupiter +0,25 ms, **le schéma de la magnétosphère +2,45 ms** (échelle 1,00 des deux côtés). Règle 1 : seul le schéma passe 1 ms — un mode de
  visualisation vu de 400 000 km, hors du profil principal (§8) : pas prioritaire ; l'aurore elle-même ne demande plus de lot.

## ~~Saturne vue de son ombre, l'œil adapté : des artefacts partout~~ — revue le 13 novembre 2026 (~22:20 UTC) : l'adaptation rendue ; le grain réduit le 14 (la lumière des anneaux, 4 échantillons stratifiés)

- **Constaté le 6 novembre 2026** (AM4, e2e `aurora-giants` sur kerr-mini) : la caméra à un rayon au-dessus du côté nuit de
  Saturne, dans son ombre, l'exposition adaptée au noir (comme pour Jupiter) : l'image se couvre de croissants pixellisés
  dans tout le ciel et de trous dans le disque. À la lumière du jour, rien de tel : c'est une lumière faible et fausse du
  traceur autour de Saturne (la lumière des anneaux sur la face nuit ? un bruit d'accumulation ?) que le gain révèle.
- **Raccord** : l'œil n'est pas adapté à l'ombre de Saturne (`earthSunlight`) ; ses aurores sont calculées mais à leur
  radiance physique, donc invisibles de nuit. **Piste** : relever cette lumière (sonde de pixels) et la corriger, puis
  rendre l'adaptation à Saturne.
- **Revue** (~22:20 UTC, e2e `aurora-giants` avec une vue `saturn-night` — un rayon au-dessus du point antisolaire, l'œil adapté : Saturne
  remise dans `earthSunlight` avec Jupiter, Uranus et Neptune — ; run `…-aurora-saturn`) : **ni croissants pixellisés dans le ciel ni trous
  dans le disque** ; le disque éclairé par les anneaux, les anneaux et les étoiles nets. Reste **un grain** sur la moitié du disque que les
  anneaux éclairent peu (le bruit de cette lumière faible, vraisemblablement — non sondé). Cause probable du défaut du 6 nov. (non
  prouvée) : le facteur de niveau des géantes faux au sud (`giantLevel`, réglé ce jour) ou la sonde en demi-flottants (réglée ce jour).
  L'adaptation à Saturne gardée ; le raccord retiré.
- **Le grain sondé** (2026-11-13 ~23:08 UTC, kerr-mini, e2e `aurora-giants` `AG_ONLY=saturn AG_GRAIN=1`, run `…-saturn-grain`) : **du bruit, pas une
  texture** — monde figé, la couleur de la scène relue à 1,5 s puis 8 s d'écart change de **18–29 %** en moyenne (|Δ| sur la moyenne) ; dispersion
  spatiale 0,68 (moitié haute, peu éclairée, luminance 0,0024) et 0,34 (moitié basse, 0,045). Figée, l'image devient un bruit fin pixel par pixel ;
  les taches marbrées de la vue vivante sont ce bruit lissé par l'accumulation. (Le noyau d'affinage compilait encore : la vue figée n'a pas
  convergé.) **Source probable, non isolée** (les 32 bits de `TUNE_GSKIP` sont pris) : la lumière des anneaux (`ringShine`, `trace.wgsl`) — la
  seule sur la face nuit, 10 échantillons aux azimuts tirés à chaque rayon à travers le bord net de l'ombre de la planète sur les anneaux ; le
  tirage de la phase du volume des géantes (V7) est l'autre candidat. **Piste** : cette lumière varie lentement sur le disque — la calculer une
  fois par image dans une petite table (latitude × heure locale, beaucoup d'échantillons), lue par pixel ; ou plus d'échantillons stratifiés.
  Vue hors du profil principal (§8) : pas de lot ouvert.
- **Réglé** (2026-11-13 ~23:33 UTC) : **la source prouvée et réduite** — levier `TUNE_RING_SHINE_N` (échantillons stratifiés par secteur d'azimut de
  `ringShine`) ; mesure en temps réel (le gel lançait le noyau d'affinage et brouillait la comparaison), deux passages par côté, kerr-mini :
  changement d'une image à l'autre **19–22 % / 16–17 % avec 1 → 7,4–7,5 % / 5,5 % avec 4** (moitiés haute / basse) ; le coût sous le bruit du
  compteur GPU sur cette vue (13,6–19,2 ms contre 13,7–16,0, ±3 ms). **4 par défaut** ; vérifié sans réglage : 8,3 % / 5,2 %, Uranus et Neptune
  dessinées, 0 erreur. Le reste du bruit : le tirage de phase du volume (V7), non sondé.

## ~~Le traceur (pipeline « trace ») au large de Big Sur : une nappe sombre plate jusqu'à l'horizon~~ — non reproduit le 13 novembre 2026

- **Constaté le 6 novembre 2026** (sonde e2e, vol à 450 m au large de Big Sur, cap 150°, `earthPipeline: "trace"`) : une nappe
  plate et sombre au-dessus de la mer, à droite, jusqu'à l'horizon, avec un trait clair le long de la côte. **Elle est
  identique avec le relief national coupé** (`earthIgnRelief: false`) : elle ne vient pas de Mapterhorn, elle précède le lot D.
  Le raster (le pipeline par défaut) ne la montre pas.
- **Piste** : la profondeur de la mer du traceur (`seaDepthAt`, niveaux z 8–10 de Terrarium) ou sa surface de mer lointaine ;
  sonder les pixels de la nappe (distance, `gq`, profondeur lue).
- **Regardé le 13 nov.** (~21:46 UTC, phase J0 `tracedview`, au large de Big Sur à 450 m cap 150°, 20:00 UTC, raster puis tracé ; run
  `…-bigsur-traced`) : **non concluant** — l'appareil incliné, le ciel et les nuages occupent la vue, la mer à droite à peine visible. Une piste
  nouvelle à vérifier : la sonde stockée en demi-flottants sous-normaux (réglée ce jour, ci-dessus) assombrissait le ciel reflété par la mer
  du traceur aussi. À refaire en vol tenu, la mer à droite dans le cadre (une vue `around`).
- **Non reproduit** (~21:51 UTC, run `…-bigsur-traced2`, vues `around` des deux côtés, pipeline tracé) : la mer d'un bleu normal jusqu'à
  l'horizon des deux côtés, la côte de Big Sur d'un côté — **aucune nappe sombre**. Cause probable (non prouvée : d'autres changements depuis
  le 6 nov.) : le ciel reflété lu dans la sonde en demi-flottants sous-normaux, réglé ce jour. À rouvrir si revu.

## Les e2e « hors ligne » ne coupent pas le réseau du Service Worker

- **Constaté le 10 novembre 2026** (ce Mac, copie de travail sur `fcddd376`), en cherchant pourquoi `zones-usa-night` échouait
  (8 requêtes Overture comptées « réseau » pendant le vol hors ligne).
- **Mesuré** par une sonde e2e jetable (`App.boot({ sw: true })`, puis `Network.emulateNetworkConditions { offline: true }`
  sur la session de la page) : `navigator.onLine` vaut `false`, mais une tuile Terrarium jamais chargée, demandée par la
  page, revient **200, 138 485 octets**, sans en-tête de zone ni de cache. Le Service Worker est une autre cible de Chrome :
  la coupure posée sur la page ne s'applique pas à ses `fetch`.
- **Effet** : `zones`, `zones-scenery`, `zones-usa-night`, `pwa` et `overture` coupent le réseau de cette façon. Leur compte
  « servi par la zone / demandé au réseau » reste juste (il est tenu par le Service Worker), mais ils ne prouvent pas que
  le jeu tient sans réseau : une donnée absente de la zone est servie par le réseau au lieu de manquer.
- **Les 8 requêtes de `zones-usa-night`** : 43 des 45 plages `base.pmtiles` demandées au réseau sont les tuiles z 13 autour
  de 2,54° S, 14,76° E — le point sous l'orbite de départ de la scène `game:artemis`, pas JFK (0 sur 45 autour de JFK ;
  script jetable, `PmTiles.locate`). C'est la première scène du décor : ses requêtes ne sont pas annulées au saut
  (`scenery-worker.ts:915-941`, aucun signal d'annulation par scène) et, le réseau marchant, elles durent assez pour tomber
  dans la fenêtre comptée. La zone de JFK n'a pas de trou. Le test passe ou échoue selon l'instant.
- **Corrigé dans le harnais le 10 novembre** (non commité) : `app.offline(on)` (`tests/e2e/lib/cdp.ts`, `app.ts`) coupe la page
  et les cibles du Service Worker ; sonde : la tuile échoue hors ligne, avant et après un rechargement, et revient en ligne.
  `zones-usa-night` l'utilise, liste les requêtes de la page qui échouent hors ligne et vérifie qu'aucune tuile de sol n'a
  échoué au-dessus de la zone. ~~**Restent à convertir**~~ — convertis le 11 novembre (`zones`, `zones-scenery`, `pwa`,
  `overture` : `app.offline`, recoupé après chaque `load`). Relancés, ce Mac et kerr-mini :
  - `pwa` **2/2**.
  - Le **serveur de développement** des e2e servait un `precache.json` vide (la production liste ses workers et son WASM) : au
    rechargement hors ligne, ni `earth-surface-worker.js` ni `terrain-mesh-worker.js` — le relief jamais demandé (0 tuile). Il sert
    maintenant la même liste que la production (`server.ts`) ; c'était la cause des « workers manquants » plus bas, propre au banc.
  - `zones` **vert** (ce Mac) : en vol tout vient de la zone (553 tuiles, 0 du réseau, 0 échec) ; au rechargement 53–68 tuiles hors
    zone échouent — le point sous l'orbite de départ de `game:artemis` (Terrarium et Sentinel-2 z 12 vers 2,5° E, 14,6° S) et des
    niveaux larges de GIBS : attendu, sans effet sur la vallée. Le « détail » qui manquait (3,7 contre 8,2) **était la mesure** :
    prise en phase realtime (hors du mode photo la vue raster ne converge pas — `renderer.rasterHold`), elle allait de 3,7 à 8,4
    d'un passage à l'autre, les mêmes tuiles dessinées ; mesurée en mode photo, convergée : 6,03 en ligne, 6,26 hors ligne.
  - `overture` : en ligne, 980 bâtiments au lieu de 8 000 — **le test lisait la scène rapide** (T8m, 3 nov. : à 140 m/s il était
    en « vol rapide », ses scènes rapides seules, 8 000 × 0,35² = 980) ; il vole maintenant à 100 m/s et attend `!quick`
    (`earthScenery.stats().quick`, nouveau) : 8 000 bâtiments, comme le 24 octobre (données d'Overture identiques entre ses
    publications 2026-09-23.1 et 2026-10-21.0 : 21 568 bâtiments sur les 9 tuiles). Encore **rouge** plus loin : au
    rechargement en ligne, 3 requêtes Overture au réseau sur 99 (la liste des publications et deux plages) — peut-être les
    plages d'une scène abandonnée (annulées, jamais gardées) ; non établi. **Puis** : le centre de la scène fixé (l'appareil replacé
    gelé : 9 tuiles des deux côtés) — toujours 3 ; le Service Worker relève maintenant les plages coupées avant leur fin
    (`pwa.stats().served.rangesCut`) — aucune. Ni l'éviction (71 Mo sur 315). **Établi ensuite** : ces plages sont celles du
    thème `base` d'Overture (éoliennes, pylônes jusqu'à 15 km, dont la sélection varie d'une visite à l'autre), compté avec les
    bâtiments ; séparé (`pwa/rules.ts` : `overture-base`) — au rechargement les bâtiments viennent tous du cache (12, 0 au réseau),
    hors ligne les 8 000 de la zone : **`overture` vert** (kerr-mini, 319 s). Reste noté : le thème `base` redemande au réseau 3
    de ses ~90 plages à chaque visite.
  - `zones-scenery` : il attend la scène complète (`!quick`) avant de compter ; après le vol à 120 m/s, une scène rapide permise (le
    vol rapide de T8m). Relancé une fois (ce Mac) : **rouge avant le hors ligne** — le téléchargement de la zone (476 Mo) a pris
    1 175 s et laissé 23 liens en échec (réseau, IGN). **Puis établi** (relances instrumentées sur kerr-mini) : (1) un lot sans
    réponse en 120 s mettait le téléchargement **en pause pour de bon** (3 456 / 8 620) — réglé (`pwa-zones.ts` : le lot redemandé à
    la fin, pause seulement après trois de suite ; `tests/pwa-zones.test.ts`) ; (2) une reprise comptait ses liens deux fois —
    réglé ; (3) l'estimation disait 400 s pour ~1 170 mesurées — recalée (`zoneDuration` : les chaînes de la Géoplateforme ~4,6
    par seconde) ; le temps passe dans les lots (l'attente du jeu : 2 à 30 s). Reste : 6 à 13 chaînes en échec à chaque passage,
    même après une reprise — des grilles WMS-R de l'IGN (LiDAR MNT/MNH, RGE ALTI HIGHRES z 11–12) : **HTTP 400** (au-delà de son
    débit) et **HTTP 502** ; seules, plus tard, elles répondent en 0,2–0,8 s depuis ce Mac et kerr-mini, mais l'une a mis **64 s**
    (`11/1068/733`) : le serveur de l'IGN dépasse par moments sa minute de passerelle sur certaines tuiles. Cinq essais espacés
    jusqu'à 16 s ont été essayés et retirés (les lots passaient leurs 120 s : 54 échecs, 1 530 s) ; gardés : trois essais, une pause
    de 30 s avant la dernière demande des échecs, l'erreur relevée. Le produit fait ce qu'il faut (la zone en pause, ses échecs
    nommés, une reprise plus tard) ; le test reprend la zone 12 minutes au plus. **Puis réglé** : le 400 `LayerNotDefined` (hors de la
    couverture du LiDAR HD) lu comme une absence (le repli RGE ALTI pris), et le téléchargement hors du cache HTTP du navigateur
    (soupçon : un 502 de passerelle gardé là, resservi à chaque reprise) — **`zones-scenery` vert** (kerr-mini, 1 007 s : la zone en
    851 s, 0 échec ; hors ligne 313 596 arbres, 8 000 bâtiments, 447 tuiles de sol, tout de la zone, 0 du réseau). Un seul passage
    vert : à revoir sur d'autres.
- **Ce que le premier passage réellement hors ligne a montré** (`zones-usa-night`, ce Mac, `run-2026-11-10b.log` et `c.log`) :
  - *(13 novembre ~22:43 UTC : la cause restante trouvée et réglée — e2e `pwa` instrumenté, kerr-mini. Après une seule visite, hors ligne, 5 cartes
    échouaient encore (`moon/mars/mercury/jupiter/saturn-HASH.jpg`) : le tableau des grandes cartes (`MAPS_HI`) passe par le transcodeur KTX2,
    un worker qui démarre avant que le Service Worker tienne la page (enregistré après `Renderer.create`) ; ses premiers fichiers (Terre, Lune,
    Mars en `.ktx2`) allaient au réseau sans être gardés, et `warmShell` ne lit que les ressources de la page. Hors ligne, le tableau
    compressé échouait (« Failed to fetch ») et le repli JPEG demandait des fichiers jamais chargés. Réglé : le module KTX2 note ce qu'il fait
    charger (`src/pwa/seen.ts`), `warmShell` le reprend ; après : Terre, Lune, Mars et les matériaux du sol gardés, hors ligne aucun fichier du
    jeu en échec (seul `/__deepgram`, le relais du serveur de dev), `pwa` 2/2. **Vérifié en production** le 14 nov. (~02:31 UTC, GitHub Pages
    `9d78dca`, `pwa` lancé contre le site — `E2E_URL` —, kerr-mini) : hors ligne après une seule visite, 0 fichier en échec, 2/2. Le constat
    ci-dessous reste l'historique.)*
  - **Après une seule visite, le monde est noir hors ligne.** Les fichiers du jeu sont gardés à l'usage, et la première visite
    les charge avant que le Service Worker tienne la page : au rechargement hors ligne, 24 cartes de planètes (`*-HASH.jpg`)
    et `basis_transcoder.wasm` échouent, le décor reste « away-from-earth », aucune tuile n'est demandée. Avec une seconde
    visite en ligne avant la coupure, la zone est dessinée (8 000 bâtiments, 135 réponses du décor par la zone, 0 hors zone,
    0 tuile de sol en échec, 0 plage Overture au réseau).
  - ~~**Les pistes manquent hors ligne.**~~ *Réglé le 10 novembre (lot ST1, commit de ce jour) : les zones gardent
    l'index et les tuiles de 5° des pistes à 150 km (`runwayZoneChains`) ; une tuile en échec n'est redemandée qu'après
    30 s (`world/runways.ts`). Revérifié : `zones-usa-night`, la piste 13R dessinée hors ligne.* `runways/v1/t*.json` (servi par le jeu) n'est pas gardé : 445 échecs en une minute
    sur 4 fichiers — demandé en boucle, sans recul. La piste de JFK n'est pas dessinée (capture `held.png`).
  - **Des workers et modèles manquent** (toujours ouvert ; depuis le 10 novembre, un modèle d'appareil en échec réseau
    est signalé par un avertissement et redemandé après 30 s au lieu de rester « en chargement » toute la session —
    `ship.ts` ; il n'est toujours pas gardé hors ligne) : `earth-surface-worker.js`, `terrain-mesh-worker.js`, `sailboat-HASH.bin`,
    `trawler-HASH.bin` échouent hors ligne.
  - ~~**Du relief IGN demandé à JFK**~~ *Réglé le 10 novembre : c'était la première scène du décor, au lieu de départ
    du F-35 (Le Bourget), dont le relevé IGN continuait ses requêtes et ses relances après l'annulation. Chaque scène a
    désormais son `AbortController`, déclenché par l'annulation (`scenery-worker.ts`). Revérifié : `zones-usa-night`,
    0 requête au réseau pendant le vol.* Constat d'origine : 36 grilles `wms-r` et 16 de couvert, autour de 2,44° E, 48,9° N (Le Bourget), pendant
    le vol à New York. Origine non établie.
  - *(10 novembre, après les correctifs : `zones-usa-night` **vert** sur ce Mac, `run-2026-11-10e.log`.)* Le test restait **rouge** sur son dernier critère (rien d'autre que la carte tactique demandé au réseau) : pistes, relief,
    couvert. C'est l'état réel, pas un artefact.
- **Piste** : mettre en cache à l'installation ce qu'il faut pour un premier rechargement hors ligne (cartes des corps,
  transcodeur, workers, pistes), ou le dire au joueur ; un recul sur les pistes en échec ; chercher qui demande Le Bourget.
- **Piste d'origine (faite pour le harnais)** : couper aussi la cible du Service Worker (`Target.setAutoAttach` puis la même commande sur sa session, ou
  `Network.emulateNetworkConditions` au niveau du navigateur) dans `tests/e2e/lib/app.ts`, en une fonction `app.offline()` ;
  puis compter dès le rechargement, et lire `earthTiles.failed`. Annuler les requêtes d'une scène dépassée (ST2). Ajouter la
  leçon à [E2E.md](E2E.md) §7.

## ~~Paris de nuit vu du cockpit : la ville presque noire (300 m et 900 m)~~ — pas une régression (11 nov., même machine)

- **Constaté le 11 novembre 2026** (kerr-mini) : e2e `night-views` (`NV_ONLY=300m` : 48,86° N 2,15° E, cap 95°, 300 m, nuit sans
  lune) — image presque noire, luminance moyenne 0,010, le décor « en cours d'assemblage » au moment de la photo ; e2e
  `paris-night-flight` (900 m) — de face quelques points, de côté en virage des rues orange pâles ; la planche du 6 novembre
  (`docs/progress/nuit/n1-paris-900-vues.jpg`, df9c782e) montrait les rues vives. **Antérieur aux travaux du 11** : A/B
  `ab-commit` contre 7fd26201 (début de session) — identique (0,0102 contre 0,0103, RMSE 0,5 %).
- **Cause** : non cherchée. La planche du 6 a peut-être été faite autrement (caméra libre, exposition) ; ou une régression entre le
  6 et le 10 (exposition de nuit, lumières de la carte, décor).
- **Piste** : rejouer `paris-night-flight` sur df9c782e (A/B `ab-commit`), puis bissection si l'écart se confirme ; comparer
  l'exposition choisie (`renderer` exposure) des deux côtés.
- **Vérifié le 11 novembre (ce Mac, M1 Max)** : `paris-night-flight` sur df9c782e (worktree) et sur l'arbre actuel — luminances
  moyennes de la ville 0,099 / 0,066 / 0,094 / 0,089 contre 0,100 / 0,066 / 0,099 / 0,068 : les mêmes. La planche du 6 a été faite
  sur ce Mac (sortie HDR) ; kerr-mini (SDR) rend la nuit 3 à 4 fois plus sombre en capture — un écart de machine, pas du code.
  (Le banc `ab-commit` ne charge pas le paquet de décor de ce test : « scenery pack », les deux côtés.)
- ~~**Pluie**~~ (réglé le 11 novembre, 2db276ba : la comparaison en pause faite en mode photo — 2/2) : l'e2e `rain` (« paused, the rain holds… ») échoue aussi avant et après le 11 (la vue en pause n'atteint pas
  `converged` en 150 s) — même démarche.
