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
