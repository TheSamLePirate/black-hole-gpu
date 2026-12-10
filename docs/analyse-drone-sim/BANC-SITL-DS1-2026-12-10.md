# Banc de validation de DS1 : notre contrôleur de vol face au SITL de Betaflight

**10 décembre 2026 UTC · branche `drone-sim` (commit `181ee9b65` + le banc) · M1 Max · mesuré.** Plan :
[PLAN-DRONE-SIM-AAA](../PLAN-DRONE-SIM-AAA.md) DS1, DS-S16. Données : [ds1-sitl-bench.json](../progress/drone-sim/ds1-sitl-bench.json),
planche : [ds1-sitl-bench.png](../progress/drone-sim/ds1-sitl-bench.png).

## 1. Ce qui est prouvé, et comment

Deux niveaux de preuve, l'un sous l'autre.

1. **Chaque module, au bit près, contre le code du firmware.** Le code C de Betaflight (master `e1187fde5`, 8 déc. 2026) est
   compilé hors du dépôt dans son propre banc de tests unitaires (`~/Documents/DEV/betaflight-sitl/src/test`, entrées
   `kerr_*_vectors_unittest`, `-ffp-contract=off`, un scénario par processus). Il est nourri des mêmes entrées que notre
   portage TypeScript. Seuls les vecteurs (des nombres) entrent au dépôt.

   | Module | Fichier | Test | Ce qui est comparé |
   |---|---|---|---|
   | Rates, courbe des gaz | `fc/rates.ts` | `dronesim-rates` | 1 800+ points, 5 types de rates |
   | Trigonométrie rapide, filtres | `fc/f32.ts`, `fc/filters.ts` | `dronesim-fc` | PT1/2/3, biquads, SVF, encoches |
   | PID | `fc/pid.ts` | `dronesim-pid` | 10 scénarios (Acro 2 et 8 kHz, Angle, Horizon, Acro Trainer, départ, variantes) |
   | Mixeur | `fc/mixer.ts` | `dronesim-mixer` | 12 scénarios (airmode, ralenti dynamique, boost, linéarisation, tortue, ez-landing) |
   | Gyro et filtre RPM | `fc/gyro.ts` | `dronesim-gyro` | 3 scénarios RPM, saturation int16 |
   | Traitement des manches | `fc/rc.ts` | `dronesim-rc` | 5 scénarios (60/250/500 Hz, gigue, lissage, feedforward) |
   | Armement et modes | `fc/arming.ts` | `dronesim-arming` | 6 × 9 000 trames : drapeaux, airmode, tortue, contrôle de départ |

2. **Le contrôleur assemblé, en boucle fermée, contre le firmware entier** (ce banc). La même physique du 5 pouces (`src/drone`,
   DS0) est pilotée tour à tour par le SITL de Betaflight et par notre contrôleur, sur la même séquence de manches.

## 2. Le banc

- **SITL** : `make TARGET=SITL EXTRA_FLAGS=-DENABLE_SIMULATOR_GYROPID_SYNC=1`. Une boucle PID tourne par paquet de physique :
  le pas est synchronisé, et l'horloge du SITL suit les horodatages des paquets. Configuration par sa CLI (port TCP 5761) :
  armement sur AUX1, Angle sur AUX2. Le reste reste aux défauts : boucle PID à 1 kHz et moteurs PWM, donc sans filtre RPM ni
  ralenti dynamique.
- **Pont** : `scripts/drone-sitl-bench.ts`. La physique part vers le port UDP 9003 : gyro et force spécifique en FRD,
  attitude au format du greffon Gazebo. La radio part vers le port 9004, en AETR et en µs, toutes les 4 ms. Les moteurs
  reviennent sur le port 9002, sur [0, 1]. À chaque boucle, la physique avance de 1 ms en 4 pas de 250 µs.
- **Notre contrôleur** : `FlightController` à `looptimeUs` 1000, filtre RPM coupé, même physique, mêmes pas.
- **Séquence** : démarrage tenu à la main, armement à 6 s, vol stationnaire, puis des échelons d'un demi-manche en roulis, en
  tangage et en lacet. Suivent un tonneau plein manche (670 °/s) et le mode Angle.
- **Relecture** : `debug_mode` du SITL (RX_TIMING, FEEDFORWARD, RC_SMOOTHING), lu par MSP pendant le vol (`--msp-debug`).

## 3. Résultats

| Échelon | Configuration | Dépassement nous / SITL | Établissement ±5 % nous / SITL | Écart RMS (% de la cible) |
|---|---|---|---|---|
| Roulis ½ | même liaison | 30,1 / 29,9 % | 51 / 52 ms | 2,0 % |
| Tangage ½ | même liaison | 25,0 / 24,9 % | 49 / 50 ms | 1,9 % |
| Lacet ½ | même liaison | 8,5 / 8,4 % | 226 / 226 ms | 1,0 % |
| Roulis plein | même liaison | 1,2 / 1,1 % | 46 / 47 ms | 1,1 % |
| Roulis ½ | feedforward coupé des deux côtés | 3,7 / 3,7 % | 48 / 50 ms | 1,0 % |
| Roulis ½ | défauts (nous CRSF, le SITL UDP) | 15,5 / 30,2 % | 30 / 52 ms | 5,2 % |

Sur tout le vol armé, l'écart RMS des taux vaut 3,5 / 2,5 / 0,8 °/s (roulis, tangage, lacet). Le rapport cyclique moyen en vol
stationnaire vaut 0,2361 chez nous contre 0,2360 au SITL.

## 4. Les écarts, expliqués

- **Le feedforward dépend du type de liaison, et c'est voulu.** Le premier essai, avec nos réglages par défaut, montrait un
  dépassement deux fois moindre chez nous. Couper le feedforward des deux côtés a rendu les réponses identiques. La relecture
  du SITL a écarté l'horloge radio (intervalle de 3,82 à 4,07 ms, 250 Hz lissés, comme chez nous) et le lissage (coupure de
  consigne de 93 Hz, gain de feedforward de 0,350, comme chez nous). Elle a montré le drapeau « paquet précédent dupliqué »
  toujours levé. Betaflight n'interpole le feedforward (logique des paquets dupliqués, `feedforwardInterpolate`) que pour une
  liaison **non-CRSF**. Notre défaut modélise une radio CRSF/ELRS (`rx.crsf`), celle des pilotes d'aujourd'hui ; la liaison
  UDP du SITL n'en est pas une. Avec la même sorte de liaison, l'écart disparaît. **Rien à corriger** : le défaut CRSF reste.
- **Un retard d'une boucle (1 ms) au SITL.** Il vient de sa liaison radio : un fil UDP, puis sa tâche RX ordonnancée. Notre
  contrôleur traite la trame dans la boucle où elle arrive. Sur un vrai contrôleur, ce retard dépend du récepteur et de
  l'ordonnanceur. Il n'est pas modélisé et reste écrit ici.
- **L'attitude après le tonneau** : l'écart RMS du roulis atteint 5 °. Il est né du retard d'une boucle à 670 °/s, et le mode
  Angle le résorbe ensuite (planche).

## 5. Le levier de cadence (Q4), mesuré

`scripts/drone-loop-bench.ts`. Notre contrôleur seul, préréglage 5 pouces. Vol de 10 s, médiane de 7 passes. M1 Max, charge
moyenne ≈ 3,7 (l'autre fil travaillait) : **chiffres indicatifs**.

| Cadence | µs par image de jeu à 60 i/s | µs par boucle | Dépassement roulis ½ | Lacet : établissement |
|---|---|---|---|---|
| 1 kHz | 25,6 | 1,53 | 24,9 % | 227 ms |
| 2 kHz (défaut, Q4) | 41,5 | 1,25 | 19,3 % | 228 ms |
| 4 kHz | 75,3 | 1,13 | 16,0 % | 229 ms |
| 8 kHz | 140,2 | 1,05 | 13,9 % | 229 ms |

Le coût reste minime à toutes les cadences : 0,25 % d'une image à 2 kHz, 0,8 % à 8 kHz. La réponse, elle, change avec la
cadence. Les gains par défaut de Betaflight et ses filtres dépendant de la période, le dépassement baisse quand la boucle
accélère. Les contrôleurs récents tournent à 4 ou 8 kHz. **Question ouverte à Sam (Q4)** : garder 2 kHz par défaut, ou passer
à 4 ou 8 kHz pour coller au matériel réel, pour 34 à 99 µs de plus par image.

## 6. Ce qui n'est pas validé ici

- Le bruit du gyro et les vibrations du cadre : la physique est encore sans bruit (DS1, capteurs). Le spectre n'a donc rien à
  comparer, et le filtre RPM n'est vérifié qu'au bit près, pas en vol.
- L'estimateur d'attitude (Mahony) : des deux côtés, l'attitude vraie est donnée (`USE_IMU_CALC` absent du SITL, `imu.ts`).
- Les étapes de la sécurité radio en vol, le DShot et sa télémétrie : le SITL tourne en PWM.
- Les journaux blackbox publics (NeuroBEM) : pas encore confrontés (DS-S17).
