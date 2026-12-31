# Optimiser la mer, sur la Terre et sur Edmunds

30 décembre 2026, branche `feat/mer-optim`, bâtie sur `feat/flotte`. État : mesuré ; un lot écrit, l'ordre des suivants proposé à Sam.

Décision de Sam : « Puis le but est d'optimiser la mer haute qualité sur terre et sur edmunds. Qualité et performances AAA+ ». Les coûts d'aujourd'hui sont acceptés provisoirement ; aucune cible n'est tenue.
Cibles : 60 images/s sur M1 Max (16,7 ms) ; 30 sur kerr-mini (33,3 ms), plancher 24 (41,7 ms).

## 1. La règle de ce plan

- **Un gain se lit sur l'image entière**, un poste éteint puis rallumé : les temps du profileur se chevauchent et ne s'additionnent pas.
- **Ce qu'une coupe rend est le plus que tout travail sur ce poste peut rendre.** Il est écrit avant le code.
- **D'abord ce qui ne change pas l'image.** Toute perte de qualité est montrée à Sam côte à côte avant d'entrer.
- kerr-mini fait foi pour la part de chaque poste : sur le M1 Max, qui chauffe, le bruit atteint ±3 ms.

L'outil : `BUDGET=al,ea bun run e2e sea-budget` (`tests/e2e/sea-budget.e2e.test.ts`). Il coupe un réglage du moteur, ou n'importe quelle passe par son nom.
Ses témoins : rien de coupé, et tout le sol coupé. Une coupe lue juste après une image entière en rend 1 à 3 de trop sur la Terre, jusqu'à 7 sur Edmunds : sous ce seuil, elle ne dit rien.

## 2. Où va le temps

kerr-mini, plein écran, image interne de 1 440 × 810, cadence libre, vues immobiles ; médiane de l'image entière en ms, puis ce que rend chaque coupe, deux relevés.
Runs `20261230-105035-budget-1` et `20261230-111025-budget-2`.

| Vue | Image | Sol, géométrie comprise | Lointain de la mer, et ce qui en dépend | Formes de l'eau par pixel | Dessin de l'eau | Eau en mouvement | Finition |
|---|---|---|---|---|---|---|---|
| Almanarre, au bord | 56,5 | 14,6 / 15,5 | 13,6 / 13,9 | 8,2 / 8,2 | 7,5 / 7,3 | 6,4 / 6,2 | 6,2 / 5,3 |
| Almanarre, 41 m | 68,7 | 17,0 / 16,8 | 21,2 / 20,7 | 14,5 / 15,1 | 9,5 / 10,2 | 5,9 / 5,8 | 6,7 / 6,6 |
| Porquerolles, 110 m | 69,7 | 33,0 / 32,6 | 10,2 / 10,6 | 7,8 / 7,8 | 4,6 / 3,4 | 5,6 / 5,2 | 7,0 / 6,5 |
| Edmunds A, au bord | 74,2 | 29,5 / 26,5 | 17,3 / 22,6 | 12,3 / 14,2 | 6,2 / 9,8 | 2,8 / 6,3 | 10,2 / 4,1 |
| Edmunds A, 40 m | 78,3 | 30,2 / 27,4 | 20,4 / 22,2 | 14,7 / 17,9 | 7,5 / 6,0 | 1,9 / 2,7 | 6,7 / 4,7 |

- **Rien à gagner** (au bruit) : l'affichage, que le profileur donnait à 14–19 ms ; l'air, le traceur, la sonde de lumière, les caustiques ; sur Edmunds, rochers, grain du sol, ombre des nuages, arbres et décor.
- **Les nuages** de la Terre rendent 1,5 à 3,5 ms, l'eau du jeu sous la mer proche 2 à 3.
- **Sur Edmunds, l'ombre du relief est la moitié du sol** : 13,3 à 15,3 ms au rivage A sur les 22 à 28 de son ombrage, 5,8 à 7,6 au D.
- **L'approche au ras de l'eau** (F-35 tenu à 12 m, 57,7 ms) coûte autant que le bord de l'eau : sol 12,5, mer 7,3, appareil 1,8. Les 7 à 14 images/s des captures d'amerrissage, prises sur ce Mac pendant que le relief
  arrivait, ne viennent donc pas d'un poste propre à l'approche ; le relief qui arrive reste à mesurer en vol.
- **Écartée** : la coupe du climat d'Edmunds. Un climat unique changeait ses mers en terre et ralentissait l'image.

Au-dessous de 16,7 ms, l'écran à 60 Hz de kerr-mini borne la mesure : toutes les passes vides, l'image reste à 16 à 20 ms (run `20261230-112302-budget-3`).

## 3. Les lots

**P1 — l'ombre du relief d'Edmunds, à image identique : fait** (064f9e7cf). Au plus : ce que rend l'ombre éteinte, 13 à 15 ms au rivage A, 6 à 8 au D.

- Au-delà de la carte d'ombre (4 km), chaque pixel cherchait des montagnes jusqu'à 6 km de haut, seize octaves de bruit par pas. Il s'arrête maintenant au plus haut sol que son climat permet (`edmundsCeil`) : moins de 2 km
  sur plus de neuf rivages bas sur dix. La hauteur du point du pixel, calculée deux fois, ne l'est plus qu'une.
- **Mesuré**, l'ancien chemin remis puis retiré sur la même vue, dix paires en deux runs : 1,5 à 4,5 ms rendues (`20261230-112302-budget-3`, rivages A et D), 2,8 à 5,1 (`20261230-113426-budget-4`, rivage A) ; **3,4 ms en moyenne**, sur des images de
  58 à 75 ms.
- **Même image** : à cinq endroits, l'ancienne et la nouvelle diffèrent autant que deux prises de l'ancienne (PSNR 37 à 43 dB contre 32 à 43). Le plafond tient sur 120 000 points (`tests/edmunds-ceil.test.ts`).

**P2 — les pas d'ombre proches d'Edmunds, à image identique : fait.** Au plus : 0,9 à 5,3 ms selon la vue, la carte d'ombre lue dès 8 m au lieu de 32 (`20261230-114706-budget-near-1`, témoins à ±2).

- Entre 8 et 32 m du point, l'ombre relisait le relief six fois, seize octaves chacune. Ses plus courtes ondes font 70 m : le sol y est presque un plan. Trois lectures suffisent, à 8, 20 et 32 m.
- **Plus juste qu'avant** : sur 70 000 points du monde entier, contre une marche par pas de 3 %, l'erreur est la moitié de celle des six pas, étoile à 5, 10 et 15° (`tests/edmunds-shadow-steps.test.ts`). Deux lectures
  rendaient un peu plus, mais se trompaient davantage à 10° : écartées.
- **Mesuré**, les six pas remis puis retirés sur la même vue, douze paires en deux runs : **3,5 ms rendues en moyenne** (de −0,6 à 6,4), sur des images de 57 à 71 ms (`20261230-115151-budget-p2-1`, `20261230-120006-budget-p2-2`).
- **Même image** : à quatre endroits où l'étoile est basse et où ces ombres couvrent la moitié du sol, l'ancienne et la nouvelle diffèrent de 49 à 51 dB, deux prises de l'ancienne de 47 à 51 ; au bord de l'eau, 41 contre 44. Toute
  ombre coupée, l'écart tombe à 20–27 dB : la comparaison la voit bien ([planche](progress/mer-proche/edmunds-ombre-trois-lectures.jpg) : avant, après, puis trois écarts grossis huit fois : deux prises d'avant, avant et après, sans ombre).
- **Trouvé en chemin** : le trait de côte dessiné sans la mer proche vient du dernier pas de cette marche (registre). Il est gardé tel quel, tiré entre les deux dernières lectures.

**Essayé, retiré** : les dix images réduites vues à travers l'eau, calculées en une passe au lieu de dix. Annoncé 4 à 10 ms ; mesuré rien sur la Terre, 1,5 ms au bruit sur Edmunds ; supprimées tout à fait, rien non plus
(run `20261230-113925-budget-5`). Pourquoi la coupe de ces dix passes rendait 4 à 10 ms n'est pas établi : vidées sans être retirées, elles laissaient des images noires à l'eau qui les lit. Leçon : une coupe qui change ce que lit la
suite n'est pas un plafond sûr ; refaire la mesure en remplaçant le travail avant d'annoncer un gain.

**P0 — l'à-coup quand la mer proche apparaît : fait** (30 déc. au soir), pas encore vu par Sam. Au plus : la longue image elle-même, 0,4 à 0,6 s sur kerr-mini pour un avion, 1,3 s pour un œil arrêté ; rien sur l'image courante.

- **Deux causes**, nommées au profil : les programmes de dessin de toute la scène écrits et compilés dans la première image (104 à 187 ms de page sur M1 Max) ; et, pour un œil arrêté ou lent, les huit dernières secondes de l'eau rejouées d'un coup
  (240 pas). Ce n'est pas ce qu'elle envoie à la carte : 5 Mio.
- **Fait** : les programmes préparés un objet à la fois, entre les images (`host.ts prepared`) ; l'eau rejouée par sept pas par image, cinq secondes en 100 pas (`water.js runOn`), la mer du jeu affichée jusque-là ; tant que personne ne la voit, les dalles
  d'un sol qui a changé et le fond se relisent plus vite.
- **Mesuré**, kerr-mini au calme, `near-hitch` et `near-delay`, `main` puis la branche. Œil arrêté, quatre apparitions : la plus longue image juste après de 1,31–1,33 s à 0,13–0,18. Délai jusqu'à la mer entière : avion 13,2 et 13,7 s ; hélicoptère 12,6 et 14,9 contre 12,5
  et 15,1 ; à pied 13,6, 17,2 et 14,9 contre 19,3, 14,1 et 11,9 ; partie rechargée 6,9, 11,0 et 10,2 contre 8,5, 9,2 et 8,8. Le relief qui arrive fait varier ce délai plus que le code.
- **Revérifié sur la version finale** (commit `7fed8bfc8`, `main` = `fa910ef9c`, runs `acoup-*`, `delai-*`, `usuel-*` du 30 déc. au soir). Six apparitions : plus longue image juste après de 1,24–1,32 s à 0,13–0,19 ; l'eau se prépare en 5,7–6,4 s au lieu de 4,0–4,2. Délai jusqu'à
  la mer entière, un passage chacun, `main` puis la branche : avion 14,3 et 17,4 s ; hélicoptère 13,4 et 11,9 ; à pied 19,6 et 15,3 ; partie rechargée 8,3 et 10,6. Image courante, deux passages chacun, dans l'ordre `main`, branche, branche, `main` : bord de l'eau 69,2 et 71,6 ms contre 69,3
  et 69,6 ; au large, 45 m, 39,1 et 39,7 contre 38,9 et 38,9 ; plage d'Edmunds 71,5 et 72,0 contre 68,4 et 68,0.
- **Le prix** : cinq secondes de passé au lieu de huit, l'écume ancienne se complète après l'apparition ; des images jusqu'à 0,2 s pendant les deux secondes d'avant.
- **Trouvé par Sam** à l'écran, pendant les essais : le ciel, l'avion et l'eau proche noirs dès la deuxième mer d'une page. Le dessin à vide laissait son voile d'embruns devant l'image ; il est maintenant redessiné à la première image visible (e2e `sky-lit`).
- **Trouvé en le vérifiant** : sur un Mac très chargé, la houle cassait encore sur le fond grossier du premier instant, cent mètres d'écume au large. Elle est maintenant recalculée avant l'apparition, là seulement où le fond a vraiment changé.
- **Reste** : une mer refaite alors qu'une autre est affichée (marée, houle changée), ou un avion qui ralentit, rejoue encore son passé d'un coup. La fabrication de l'eau elle-même prend 5 à 10 s.

**Le sol caché sous la mer proche** (31 déc. 2026, branche `perf/rivage`) : fait, mesuré sur kerr-mini. Les tuiles du sol toutes sous l'image de la mer proche passent par un petit noyau qui ne tient que leur sortie (`shadeLiteUnder`) ; toute tuile dont un
pixel n'est pas entièrement de l'eau revient au noyau du sol nu, comme avant.

- **Au plus** : dans une vue où il n'y a que de l'eau (`es`, 14 m au-dessus, kerr-mini, image de 58 ms), le matériau du sol coupé rend 8,5 à 8,7 ms. Le lot ne peut pas rendre plus, et moins dans une vue mixte.
- **Mesuré**, kerr-mini, run `under-1`, huit alternances dans la même page : eau seule (`es`), image de 54,8 ms, **4,3 ± 0,3 ms** gagnées (témoin −0,7 ± 1,0) ; plage et terre (`am`), 69,9 ms, **2,4 ± 0,3 ms** (témoin +0,2 ± 0,4). La moitié du plafond. M1 Max,
  bridé par la chaleur (GPU à 850 MHz sur 1 296) : 27,8 et 36,9 ms ; 2,4 et 2,5 ms gagnées, mais le témoin penche de 1,1 et 0,9 ms du même côté. Retenu : **entre 1,3 et 2,5 ms**.
- **Même image** (`sea-under`, M1 Max) : le sol et l'eau calculés deux fois dans une même image, avec et sans, comparés bit pour bit. 0 pixel dans cinq vues ; à la plage 0 à 2 pixels lointains, autant que sans rien changer (0 à 4). Défaut injecté : 115 385 pixels, vu.
- **Rare** : une image a rendu toutes ses tuiles au noyau du sol nu au début de la mesure de kerr-mini (au moins une sur trente) ; elle reste juste, le gain perdu ce coup-là. Compté ensuite image par image sur M1 Max, vue `es` tenue 30 s : 0 sur 659. Cause pas établie.

**P6 relu dans le code** (31 déc. 2026, rien de mesuré) : la passe nommée `far off` n'est pas « le lointain ». Elle pose toute la surface de l'eau dans l'image, le maillage entier déplacé par les vagues, et note la distance de chaque pixel. Deux travaux
y paraissent inutiles :

1. **La finesse ne regarde que la distance à l'horizontale** (`tiles.js`, `water_place`) : des carrés de 12,5 cm jusqu'à 12 m autour de l'œil, même vus de 100 m de haut, où la règle du maillage (un centième de la distance) en demanderait d'un mètre.
2. **Les carrés à moins de 40 m sont dessinés deux fois**, soulevés pour l'écume en paquets puis à plat, y compris là où il n'y a pas d'écume.

**Essayé, abandonné** (31 déc. 2026, branche locale `perf/surface`, `cdbed70e8`, jamais envoyée). Les deux ont été écrits avec un levier chacun, puis mesurés sur kerr-mini (run `surface-1`, même page, cinq alternances) :

| Vue | Image | Témoin | 1. finesse selon la hauteur | 2. une seule passe sans écume | les deux |
|---|---|---|---|---|---|
| 14 m | 61,4 ms | 0,1 ± 0,2 | −0,4 ± 0,4 | 0,6 ± 0,6 | 1,0 ± 0,5 |
| 45 m | 61,3 ms | −0,1 ± 0,7 | −1,2 ± 0,3 | 0,2 ± 0,1 | −1,1 ± 0,2 |
| 110 m | 69,2 ms | −0,3 ± 0,4 | −0,4 ± 0,4 | −0,9 ± 0,8 | 0,0 ± 0,3 |

Gain en ms ; négatif : plus lent. Aucun ne gagne 1 ms, la limite fixée avant la mesure. Il n'y a qu'environ 510 carrés à 14 m et 377 à 110 m : poser le maillage ne coûte presque rien. Les « 14 ms au plus » venaient d'une coupe qui vidait aussi l'eau pour tout ce qui la lit.
**Même leçon que pour les images réduites** (§3) : une passe vidée n'est pas un plafond. Avant d'écrire un lot, remplacer le travail par un autre qui donne le même résultat, et mesurer cela.

**La fiche refaite, postes tenus** (31 déc. 2026, kerr-mini, runs `tenus-1` et `tenus-2`, e2e `sea-budget`, `BUDGET_HOLD`). Un poste tenu garde son dernier résultat ; ce qui le lit travaille ; un poste dont l'image change est écarté. Plafonds en ms, eau seule (52,6 à 52,9 ms) et plage (65,7 à
66,8) :

| Poste | Eau seule | Plage |
|---|---|---|
| Dessin de l'eau, 13 passes de Three | 21,7 | 19,9 |
| Formes de l'eau (`look`) | 10,3 | 10,5 |
| Finition : TAAU, temporel, bloom | 6,4 | 6,5 |
| Mouvement de l'eau | 5,9 | 5,7 |
| Sol (`earth lite`) | 5,3 | 16,3 |
| Reflets, nuages | 1,5 chacun | 1,5 et 1,8 |
| Tout le relief dessiné | 1,4 | écarté |

- **Les postes ne s'additionnent pas** : dessin de l'eau et formes tenus ensemble, 23,2 ms et non 32. Un lot se juge sur l'image entière.
- **Ce que sont les 13 passes** (run `passes-3`, mer en 1080×608) : le fond et la scène du jeu recopiée ; dix réductions ; l'eau, le sable mouillé, l'écume et les embruns ; la finition, un triangle plein écran, que Three ouvre en premier.
- **Les triangles du fond qu'on ne voit pas** : essayé dans la page, abandonné (run `fond-1`, branche locale `perf/fond`). Le fond envoie 524 288 triangles par image. En retirer 90 %, à image identique, rend 0,4 à 0,7 ms en eau seule : sous la limite de 1 ms. Le nombre de triangles ne compte presque pas dans cette mer.
- **Le travail des pixels** (run `pixels-1`, branche locale `perf/fond`, quatre alternances, eau seule 54,2 ms et plage 66,9) : une couleur unie à la place de celle du fond rend 1,6 ± 0,4 et 1,4 ± 0,3 ms ; à la place de celle de l'eau, 6,4 ± 0,2 et 5,1 ± 0,2 ; les deux, 8,4 et 6,8. Ce sont les plafonds
  des motifs du fond calculés une fois, et de P4.
- **La résolution de la mer** (même run) : le temps d'image suit la surface de l'image de la mer. À 50, 60, 75 et 100 % : 41,6, 46,5, 54,2 et 70,2 ms en eau seule ; 55,7, 59,9, 66,9 et 82,7 à la plage. Mer calme, monde arrêté :
  [les quatre images](progress/mer-proche/resolution-mer-50-60-75-100.jpg), à peine moins nettes. Pas regardé en mouvement ni par grosse mer. Changer le défaut (75 %) revient à Sam.
- **Le film de comparaison 60 / 75 %** (branche `film/mer-resolution`, 31 déc., kerr-mini, 1440 × 810, mer « moyenne », jeu en marche, œil fixe au début du plan, quatre relevés par taille) :
  grosse mer à Hossegor 17,1 images/s à 60 % contre 14,9 à 75 % ; survol de Pampelonne 15,5 contre 13,8 ; mer calme au soleil bas 19,2 contre 17,7. Les nuages et les rayons du film sont dans ces temps :
  à comparer entre eux, pas aux 54,2 ms plus haut. Aucun n'atteint 24. Films faits : [grosse mer](progress/mer-proche/film-60-75-grosse-mer.jpg) et [survol](progress/mer-proche/film-60-75-survol.jpg)
  (images tirées des films ; runs `mer-tailles-grosse`, `mer-tailles-survol`). **Reste à tourner : la mer calme**, annulée à la pause demandée par Sam :
  `E2E=1 PROMO_MER=calme PROMO_MER_SIZES=0.6,0.75 PROMO_SUBSAMPLING=1 PROMO_FPS=24 bun test --preload ./tests/e2e/lib/preload.ts scripts/media/promo-mer.e2e.test.ts`. Puis Sam choisit.
- **Le relief caché sous la mer** : clos, 1,4 ms au plus.
- **Le sol caché** : le petit noyau coûte encore environ 4 ms en eau seule (déduit). Idée notée, pas écrite : décider par tuile de l'écran, avant le pixel, qu'elle est toute en eau.

## 4. L'ordre proposé à Sam

« Au plus » : ce que rend le poste éteint, sur kerr-mini. Aucun lot ne peut rendre davantage, et la plupart en rendront une part.

| # | Lot | Planète | Au plus | Ce que l'image risque |
|---|---|---|---|---|
| P2 | Les pas d'ombre tout proches (8 à 32 m) : **fait**, trois lectures au lieu de six (§3) | Edmunds | 1 à 5 ms | rien : même image |
| P3 | Les formes de l'eau par pixel (`look`) : un noyau par sorte d'eau, calme, écume, rouleau | les deux | 8 à 18 ms | rien, si chaque noyau garde sa formule |
| P4 | Le dessin de l'eau (la passe de Three) réécrit en WGSL, morceau par morceau | les deux | 3 à 10 ms | rien visé ; long, et c'est la sortie de Three déjà prévue |
| P5 | L'eau en mouvement, un pas sur deux, l'image entre deux pas interpolée | les deux | 5 à 6 ms sur la Terre | rouleaux moins nerveux ; à montrer en film |
| P6 | ~~Le lointain : les carrés trop larges pour porter une ride ne la calculent plus~~ : **abandonné**, mesuré sous 1 ms (§3) | les deux | — | — |
| P7 | La finition : TAAU, historique et bloom, communs à tout le jeu | les deux | 5 à 7 ms | tout le jeu : hors de la mer, avec le plan de rendu |
| P8 | Le sol de la Terre vu de haut, 33 ms à Porquerolles | Terre | 33 ms, géométrie comprise | rien visé ; le plan de rendu a déjà ses lots |

**Ce que cela ferait au mieux** : même en rendant tout P2, P3 et P5, kerr-mini passerait de 74 à une quarantaine de ms au rivage A d'Edmunds. **Les 30 images/s ne viendront pas de la mer seule** ; le sol et la finition
devront suivre.

**La marche dans l'éclat au couchant** (registre) entre dans ce plan, après P3 qui touche au même calcul. Elle coûte de l'image, pas du temps.
