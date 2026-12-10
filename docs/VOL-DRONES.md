# Piloter un drone — le cours, puis la référence

Ce document apprend à piloter le **drone FPV** du jeu à un humain au clavier, à la manette ou à la radiocommande, comme à un LLM
qui pilote par `__bh`. Le drone est un quadricoptère de 5″ en freestyle. Son contrôleur de vol reproduit Betaflight au bit près, et
il vole sur la vraie Terre (WGS84). La **partie I** est le cours. Elle commence par un premier vol, et les autres leçons viendront
avec [PLAN-DRONE-SIM-AAA](PLAN-DRONE-SIM-AAA.md) DS10 (sa page illustrée `apprendre-drones.html` et l'e2e qui vole ses recettes). La
**partie II** est la référence du code : l'appareil, la physique, le contrôleur, les commandes, l'OSD, les vues, les limites.

Ce n'est pas le drone d'un vol rejoué depuis un fichier, qui relève du SIG ([PLAN-DRONE-AAA](PLAN-DRONE-AAA.md), `__bh.gis.track`).
Pour les avions : [VOL-AVIONS.md](VOL-AVIONS.md) ; pour les vaisseaux : [VOL-VAISSEAUX.md](VOL-VAISSEAUX.md) ; pour les tests :
[E2E-VOLS.md](E2E-VOLS.md).

*Rédigé le 10 décembre 2026 (UTC), sur la branche `drone-sim` (non poussée), par lecture du code et des vols de l'e2e
`drone-model`. Les recettes de la partie I sont celles que cet e2e et `tests/dronesim-api.test.ts` volent. Le code fait foi.*

---

# Partie I — Le cours

## Leçon 0 — Prendre le drone, l'armer, décoller, le relancer

**But.** Prendre le drone, l'armer, le faire monter de quelques mètres en Angle, changer de mode, puis le reposer après une chute.

**À comprendre.**

- Le drone se prend depuis le poste d'un appareil piloté sur la Terre : il est posé au sol, 3 m devant la caméra, désarmé, en
  mode Angle (il se remet à plat seul).
- Comme un vrai contrôleur Betaflight, il refuse de s'armer pendant ses 5 s de démarrage (`BOOTGRACE`), gaz levés (`THROTTLE`) ou
  trop penché (`ANGLE`). L'OSD l'écrit au milieu de l'écran : « ARM DISABLED » suivi du nom du refus.
- Ses 5 s de démarrage comptent sur le temps du drone : en pause, elles ne passent pas.
- Les gaz restent où on les laisse : la touche les fait monter ou descendre, de 0 à 100 % en 1,25 s.

**Au clavier.**

1. Prendre le drone : **Drone FPV** dans le choix de l'appareil (Paramètres), le demander à TARS (« prends le drone »), ou
   `__bh.drone.fly()`.
2. Attendre que « ARM DISABLED BOOTGRACE » disparaisse, gaz en bas.
3. **U** : l'interrupteur d'armement. L'OSD perd « DISARMED », le chronomètre part.
4. Monter les gaz doucement : vers 30 %, il décolle. La hauteur au-dessus du décollage s'affiche en bas à droite.
5. **F** : Angle → Horizon → Acro (ANGL, HOR, AIR ou ACRO en haut de l'OSD).
6. **⇧X** : la relance. Le drone est reposé à l'endroit où il avait été posé, désarmé, avec une batterie neuve et le chronomètre à 0.

**Par `__bh`.**

```js
__bh.drone.fly();             // null : pris ; sinon la raison
// … 5 s de vol du drone (pas en pause) …
__bh.drone.arm(true);         // "Drone armed", ou pourquoi pas
__bh.camera.pilot.throttle = 0.5; // les gaz, APRÈS l'armement (levés dans la même image : THROTTLE)
__bh.drone.state();           // armé, mode, hauteurs, vitesse, attitude, batterie…
__bh.drone.mode("acro");
__bh.drone.relaunch();
```

**Réussi quand.** `state().armed` est vrai, `onGround` faux, `heightOverHomeM` augmente ; après la relance : désarmé, au sol,
`battery.usedMah` à 0.

**Erreurs.**

- Lever les gaz avant que l'armement soit pris : Betaflight refuse (`THROTTLE`).
- Armer en pause : le démarrage ne passe pas.
- Confondre ce drone avec le drone rejoué du SIG.

---

# Partie II — La référence

## 1. L'appareil

| Préréglage | Famille | Masse | Batterie | Hélices | Boucle |
|---|---|---|---|---|---|
| `fpv5-freestyle` (`src/drone/presets.ts`) | FPV 5″ | 0,65 kg tout compris | 6S, 1 208 mAh | 5″, moteurs 1 790 kV | 8 kHz (4 kHz en option, DS-S19) |

- **Modèle.** Il est fait depuis le châssis (`src/drone/model.ts`, DS2c) : un châssis en X de 1 784 triangles, dessiné par le
  raster de la Terre (DS-S14), jamais par le traceur.
- **Caméra FPV.** Relevée de 30°, champ de 110° en largeur, rectiligne.

## 2. La physique

- **Les pas.** Le vol avance en pas fixes de la boucle, 8 kHz par défaut, sous chaque image, avec au plus 0,1 s de vol par image
  (`src/drone/flight.ts`).
- **Le repère.** Le drone vole dans un repère est-nord-haut ancré sous lui, déplacé quand il s'éloigne. La gravité est la gravité
  normale du lieu et le sol vient du relief WGS84 du jeu (`earthGround`). Les positions et les hauteurs sont géodésiques.
- **Le contact.** Ses points de contact s'enfoncent de 2 mm au repos, avec un frottement qui colle. `place()` le pose au repos :
  posé plus haut, il tombait et passait sa première image en l'air, ce qui se lisait comme un décollage.
- **Le temps.** L'accélération du temps est tenue à ×4 au plus, comme pour les avions.
- **Les capteurs.** Le gyroscope est bruité (ICM-42688-P et son filtre de puce) et le châssis vibre (DS1, sourcé et calé sur un
  journal blackbox public).

## 3. Le contrôleur

C'est Betaflight réécrit en TypeScript : rates, PID, feedforward, mixeur, filtres gyroscopiques et RPM, manches, armement
(`src/drone/fc/`). Il est égal au SITL à 2 % RMS près ([banc](analyse-drone-sim/BANC-SITL-DS1-2026-12-10.md)), et aucun code GPL
n'est dans le jeu.

**Les modes.**

| Mode | Effet |
|---|---|
| Angle | Le drone se remet à plat, 60° au plus. Manche avant au bout, hauteur tenue, il plafonne vers 17,5 m/s : sa traînée égale alors la poussée de 60° d'inclinaison (e2e `drone-flight`). |
| Horizon | Angle au centre des manches, Acro au bout. |
| Acro | Les rates seulement. |
| Turtle | Le retournement après une chute (crash flip). |

**L'armement.** Les noms des refus sont ceux de Betaflight (`ARMING_DISABLED_NAMES`). L'interrupteur est lu une boucle en retard,
comme dans Betaflight. La relance vide l'image gardée des interrupteurs (`Arming.relaunchDisarm`).

## 4. Les commandes

- **Les manches.** Ce sont les entrées de vol du jeu (clavier, manette, profils, tactile), les mêmes que pour tout appareil
  (`radioFromInput`). Roulis à droite +, tangage en avant (nez en bas) +, lacet à droite +. Les gaz vont de 0 à 1, ramenés
  sur [−1, 1].

**Les touches propres au drone** (DS2e ; ce sont les actions existantes du jeu, car les chiffres 1 à 7 sont les tenues des
vaisseaux) :

| Touche | Action |
|---|---|
| **U** (décollage auto) | Armer ou désarmer. |
| **F** (mode de vol) | Angle → Horizon → Acro. |
| **⇧X** (récupération) | La relance. |

- **Ce qui est refusé.** Les fonctions des vaisseaux (`jetOnly`) et les autres touches système des avions sont refusées sur le
  drone.
- **⌫** coupe le turtle (DSIM-3). Le mode de vol et l'interrupteur d'armement restent, car ce sont des choix du pilote. C'est prouvé
  par `tests/dronesim-api.test.ts`.

## 5. L'OSD et les vues

- **L'OSD.** Il est fait à la manière de Betaflight (`src/ui/drone-osd.ts`) et remplace le HUD de vol tant que le drone est piloté.
  Il montre :
  - le mode ;
  - la tension du pack et par élément, les mAh consommés, les gaz ;
  - la hauteur au-dessus du décollage, la vitesse sol, le temps armé ;
  - les alertes : « ARM DISABLED » avec le nom du refus, « DISARMED », « LOW BATTERY » sous 3,5 V par élément ;
  - l'horizon artificiel, à l'échelle de la lentille.

  Ses unités sont celles du joueur.
- **Les vues** ([CAMERA.md](CAMERA.md)).
  - FPV : à la lentille, avec son champ propre.
  - Poursuite et orbite : de niveau sur l'horizon du lieu, quelles que soient les figures du drone (DS2d).
  - Passage : à un cinquième des distances.

## 6. Piloter depuis `__bh` et TARS

`__bh.drone` ([BH-API](BH-API.md)) et l'outil TARS `drone` sont les mêmes actions : `state`, `fly`, `arm`, `disarm`, `mode`,
`relaunch`. Ils ne touchent jamais les manches. La parité est prouvée par `tests/dronesim-api.test.ts`, avec un témoin.

**Les preuves du drone dans le jeu.**

- **L'explorateur** `tests/verify/drone-explore.test.ts` mène le vrai contrôleur à travers toutes les suites des entrées du
  pilote, jusqu'à la profondeur 5. Ces entrées sont :
  - la prise, le choix de l'appareil ;
  - les touches U et F, ⌫, `__bh.drone`, les membres `__bh.camera.drone*`, TARS ;
  - les gaz, la touche W, l'interrupteur turtle, le temps.

  Il les juge par les invariants DSIM-1 (borné), 2 (armement), 3 (⌫), 4 (la machine `drone-craft`), 5 (isolement), M (modes) et
  R (relance), et rejoue aussi des chemins plus profonds.
- **Le domaine de mutation `drone`** vérifie que ces preuves voient les défauts plausibles.
- **La machine de l'armement**, boucle par boucle (`drone-arming`), est prouvée par `tests/dronesim-machine.test.ts`.

## 7. Limites (10 déc. 2026)

- **Un seul châssis offert**, le 5″. Le whoop, la longue portée et le drone photo viennent en DS8.
- **Offert dans le choix de l'appareil** (Paramètres, `set_craft`), mais hors de `VESSEL_IDS` : la liste des appareils qui restent
  dans la flotte, en roue libre, amarrés, sur la carte et dans la sauvegarde. Il n'est donc ni dans la roue des vaisseaux, ni dans
  le cycle `[` `]`, ni sur la carte, ni dans les sauvegardes de flotte.
- **Quitté pour un autre appareil, il est garé** (DS2f). Il est désarmé à l'instant et posé au repos sur le sol sous lui,
  ses moteurs arrêtés, car personne ne tient ses manches. Sa batterie, son chronomètre et son point de décollage restent. Repris à moins de 20 km de la
  caméra (`DRONE_KEEP_M`), on le retrouve là où il est ; plus loin, il est reposé devant la caméra. **Garé, il n'est pas dessiné**
  tant qu'un autre appareil est piloté.
- **Pas de radiocommande** : les profils EdgeTX arrivent en DS3.
- **Pas de collision** avec les bâtiments ni les arbres : il touche seulement le relief (DS4).
- **Le coût du vol** (contrôleur et physique à 8 kHz, dans la page) a été mesuré par l'e2e `drone-flight` le 10 déc. : 0,4 à 0,6 ms
  par image en médiane sur le M1 Max, 0,5 ms (1,2 ms au 95ᵉ centile) sur kerr-mini. **Le coût GPU de son modèle n'est pas mesuré.**
- **La vitesse au-delà de 9 m/s est une estimation.** La traînée linéaire des rotors (0,4 s⁻¹) a été identifiée sous 9 m/s, et la
  traînée de la cellule n'est pas publiée pour un 5″ ([CONSTANTES](analyse-drone-sim/CONSTANTES-5POUCES-2026-12-10.md) A11, A16).
- **Pas de voix d'avion sur le drone.** Les hauteurs radio, les alarmes et Houston se taisent ; TARS commente encore son vrai
  décollage.
