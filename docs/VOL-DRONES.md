# Piloter un drone — le cours, puis la référence

Ce document apprend à piloter le **drone FPV** du jeu à un humain au clavier, à la manette ou à la radiocommande, comme à un LLM
qui pilote par `__bh`. Le drone est un quadricoptère de 5″ en freestyle. Son contrôleur de vol reproduit Betaflight au bit près, et
il vole sur la vraie Terre (WGS84). Depuis DS7 (11 déc. 2026), deux **drones photo** stabilisés, de 250 g et de 720 g, se choisissent
à sa place (leçon 5). La **partie I** est le cours. Elle commence par un premier vol, et les autres leçons viendront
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
  mode Angle (il se remet à plat seul). Pris depuis le siège d'un avion, il est posé 12 m devant, au-delà de son nez, ou à 9, 6
  puis 3 m si un mur du monde se trouve là (`DRONE_CLEAR_STEPS`).
- Comme un vrai contrôleur Betaflight, il refuse de s'armer pendant ses 5 s de démarrage (`BOOTGRACE`), gaz levés (`THROTTLE`) ou
  trop penché (`ANGLE`). L'OSD l'écrit au milieu de l'écran : « ARMEMENT REFUSÉ » (« ARM DISABLED » en anglais) suivi du nom du refus.
- Ses 5 s de démarrage comptent sur le temps du drone : en pause, elles ne passent pas.
- Les gaz restent où on les laisse : la touche les fait monter ou descendre, de 0 à 100 % en 1,25 s.

**Au clavier.**

1. Prendre le drone : le plus simple, **En drone** sur l'écran titre (à côté d'En avion ; ou la pause › Changer de mode ›
   En drone) — un onglet par drone (Q / E, LB / RB), sa fiche, puis où voler (Paris au Champ-de-Mars face à la tour Eiffel, la
   piste du Bourget, le lac Blanc face au Mont-Blanc), une course ou une leçon : le drone y est posé, désarmé, sur la place douce la plus proche
   (à défaut, la moins raide à 64 m à la ronde), relue tant qu'il n'est pas armé : le relief fin arrive après lui. À Paris, le
   lancement allume « Données SIG » en vol (et le dit) : la vraie tour de l'exemple du SIG remplace la boîte des bâtiments ; elle
   coûte ≈ 10 à 15 ms d'image sur un M1 Max — la couper (« Données SIG », barre du haut ou Paramètres) rend ces images. En vol : **Drone
   FPV** dans le choix de l'appareil (Paramètres), le demander à TARS (« prends le drone »), ou `__bh.drone.fly()`.
2. Attendre que « ARMEMENT REFUSÉ BOOTGRACE » disparaisse, gaz en bas.
3. **U** : l'interrupteur d'armement. L'OSD perd « DÉSARMÉ », le chronomètre part.
4. Monter les gaz doucement : vers 30 %, il décolle. La hauteur au-dessus du décollage s'affiche en bas à droite.
5. **F** : Angle → Horizon → Acro (ANGL, HOR, AIR ou ACRO en haut de l'OSD).
6. **⇧X** : la relance (en vol, deux fois : la première coupe les gaz, comme X seul). Le drone est reposé à l'endroit où il avait été posé, désarmé, avec une batterie neuve et le chronomètre à 0.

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

## Leçon 1 — Brancher sa radio, la calibrer, voler en Acro

**But.** Piloter le drone avec sa vraie radiocommande (EdgeTX, branchée en USB) : la calibrer une fois, l'armer et changer de mode
par ses interrupteurs, voler en Acro. Ou, sans radio, avec une manette de jeu.

**À comprendre.**

- Une radio EdgeTX branchée en USB est un joystick pour le navigateur (identifiants 1209:4f54). Le jeu la reconnaît comme une
  **radio FPV** : elle ne pilote que le drone, jamais un avion ni un vaisseau.
- **Le mode des manches (1 à 4) se règle sur la radio** : ses voies sont déjà les fonctions (roulis, tangage, gaz, lacet). Le
  réglage « Drone : mode des manches » du jeu ne sert qu'aux manettes de jeu.
- **Sans calibration**, le jeu la lit comme elle vient : AETR (voie 1 roulis, 2 tangage, 3 gaz, 4 lacet), AUX1 (voie 5) en haut
  arme, AUX2 (voie 6) à trois positions — en bas Angle, au milieu Horizon, en haut Acro —, AUX3 (voie 7) en haut le turtle. Si sa
  radio est câblée autrement (TAER, une voie inversée), il faut la calibrer.
- Ses interrupteurs sont lus comme les plages de l'onglet **Modes** de Betaflight : une fonction est active tant que sa voie est
  dans sa plage en µs (1000 à 2000 µs pour la course entière de la voie).
- Branchée, **la radio possède l'armement et le mode** : U et F disent alors « Sur votre radio : son interrupteur ».
- Pendant que l'écran des manettes est ouvert, ni la radio ni les manettes ne pilotent.

**La calibration (Paramètres → Commandes → Manettes, choisir la radio, « Calibrer la radio »).** Chaque étape attend le geste,
« Suivant » ne s'allume qu'une fois le geste vu, et l'écran dit ce qu'il a appris (« Gaz : CH1 (inversée) ») :

1. Manches au centre, gaz en bas, interrupteurs au repos (désarmé).
2. Les deux manches font le tour de leur course, deux ou trois fois.
3. Gaz à fond, tenus. 4. Roulis à fond à droite. 5. Tangage à fond en avant. 6. Lacet à fond à droite.
7. L'interrupteur d'armement sur « armé ».
8. L'interrupteur de mode par toutes ses positions (Angle, Horizon, Acro) — ou « Passer ».
9. L'interrupteur du turtle — ou « Passer ».

Le profil est gardé dans le navigateur pour ce modèle de radio. « Profil d'origine » l'oublie. Échap arrête une calibration en
cours avant de fermer l'écran.

**En vol.** Attendre la fin des 5 s de démarrage, gaz en bas, puis basculer AUX1 : armé. AUX2 en haut : Acro. En Acro, le manche
de tangage commande une vitesse de rotation, pas un angle : le drone garde l'assiette qu'on lui laisse. Nez à 75–80° vers le bas,
gaz autour de 60 %, il file à 30 m/s au ras du sol (l'e2e `drone-radio` le vole à 6 m au-dessus de la piste du Bourget).

**À la manette de jeu.** Mode 2 par défaut : manche gauche gaz (vertical) et lacet, manche droit tangage et roulis. Les gaz sont,
depuis le 21 déc. 2026 et par défaut, le **manche centré (3D)** : lâché au centre, **aucune poussée** ; poussé vers le haut, la
poussée ; **tiré vers le bas, les moteurs tournent à l'envers** et poussent dans l'autre sens — le mode 3D de Betaflight, celui des
drones de freestyle 3D. On arme manche lâché (au centre ; en bas, il refuse : `THROTTLE`). Pour tenir un vol stationnaire, le
manche reste vers 22 % de sa course haute (le 5″ : `3D THR 22` à 10 m, e2e `drone-pad-3d` du 22 déc.) ; pour voler sur le dos, on retourne le drone et on tire le manche. L'inversion n'est pas
instantanée : les hélices sont freinées jusqu'à l'arrêt (≈ 0,1 s sur un 5″), puis repartent dans l'autre sens ; repassé par le
centre depuis le bas, le drone reste « à l'envers » au ralenti jusqu'à ce qu'on pousse vers le haut. Par défaut (depuis le 22 déc.
2026), le drone porte des **hélices 3D symétriques** : elles poussent autant à l'envers qu'à l'endroit (le 5″ à fond : 53 N dans
les deux sens). Le réglage « Drone : hélices 3D symétriques » coupé, ce sont des hélices ordinaires, cambrées, qui n'en gardent
qu'environ les deux tiers à fond (36 N ; la moitié à vitesse égale, `prop.reverse`, mais moins chargées elles tournent plus vite) ;
elles se changent au sol : un changement fait en vol attend le désarmement. L'OSD l'affiche : `3D THR -45`. Les autres choix du réglage
« Drone : gaz à la manette » : la **gâchette droite** (relâchée : 0, enfoncée : plein gaz), ou le manche des gaz comme une radio
(en bas 0, en haut plein gaz ; le ressort le tient à moitié). Le mode 3D se prend drone désarmé (s'il change en vol, au prochain
désarmement) ; une radio et les drones photo ne le prennent jamais. La Parrot Flypad le prend comme toute manette (depuis le
22 déc. 2026 : son manche des gaz revient au centre ; ses L2/R2 sont des boutons, la « gâchette » y devient le manche comme une
radio). Une manette Xbox convient telle quelle ; c'est l'entrée de
référence de l'essai de Sam (DS-S20), volée par l'e2e `drone-pad`. Le manche droit pilote le drone ; il ne tourne jamais le regard
(la vue reste derrière le drone). Tous ses boutons servent (DS13, disposition choisie par Sam le 11 déc.) :

| Bouton | Drone FPV | Drone photo |
|---|---|---|
| **A** | armer / désarmer | armer / désarmer |
| **B** | la tortue | — |
| **X** | le mode (Angle → Horizon → Acro) | le mode (lent → normal → sport → ATTI) |
| **Y** | relancer (reposer) | relancer |
| **RT** | les gaz | la nacelle vers le bas |
| **LT** | — | la nacelle vers le haut |
| **RB** | ALT HOLD (leçon 10) | le mode suivant |
| **LB** | la vue suivante (FPV → poursuite → autour…) | la vue suivante |
| **Croix ↑ ↓** | l'inclinaison de la caméra FPV ±5° | la nacelle à l'horizontale · droit vers le bas |
| **Croix ← →** | la portée de la carte tactique | la portée de la carte |
| **L3** (clic du manche gauche) | la carte tactique affichée ou masquée | idem |
| **R3** (clic du manche droit) | une photo (la vue enregistrée en PNG) | idem |
| **View** (⧉) | ⌫ : coupe les automatismes | idem |
| **Menu** (≡) | la pause | la pause |

Le bouton Xbox reste au système.

**Par `__bh`.**

```js
__bh.drone.radio();   // null sans radio ; sinon son nom, calibrée ou non, chaque fonction sur sa voie en µs, ce qu'elle commande
```

**Réussi quand.** `__bh.drone.radio().calibrated` est vrai, chaque fonction est sur sa voie (`channels`) et, au repos, la radio
lit roulis 0, gaz 0, désarmé (`read`).

**Erreurs.**

- Chercher le mode 1–4 dans le jeu pour une radio : il est sur la radio.
- Armer gaz levés : Betaflight refuse (`THROTTLE`).
- Lâcher le tangage en Acro : le drone garde son assiette et continue de piquer.

## Leçon 2 — Les chocs, les hélices, la tortue

**But.** Savoir ce que le drone touche, ce qu'un choc lui fait, et le remettre à l'endroit sans le relancer.

**À comprendre.**

- Le drone heurte ce que le jeu dessine près du sol : les troncs et les houppiers des arbres, les bâtiments (leurs murs, leurs
  toits), les tabliers des ponts, et depuis le 19 déc. 2026 les murs, clôtures, haies et piliers de portail (PLAN-CLOTURES-PISCINES-AAA
  CP5) — les mêmes formes que celles où marche l'astronaute. Il passe sous un pont et par un portail ouvert ; il se pose sur un
  toit, ou sur un muret, comme sur le sol.
- Un choc d'une hélice au-delà d'une vitesse **l'abîme** (sa poussée réduite, le drone vibre et tire) ; au double, il la
  **casse** (plus de poussée de ce côté). Les seuils (estimés) : 4 m/s contre un mur, un tronc ou le sol, 2 m/s dans le feuillage.
  L'OSD l'écrit (« HÉLICE ABÎMÉE », « HÉLICE CASSÉE » qui clignote) et le pilote est prévenu une fois.
- À l'envers, il repose sur son dos. Comme Betaflight, il refuse de s'armer ainsi (`ANGLE`), sauf en **tortue** : les moteurs
  tournent à l'envers et le manche de roulis ou de tangage fait basculer le drone sur un côté.
- Une batterie **vide** ne le porte plus : un dernier sursaut, puis il redescend. Rien ne le pose de force.

**Au clavier.**

1. Après un choc, à l'envers : **G** (la tortue), puis **U** (armer).
2. Tenir **E** (roulis à droite ; à gauche, la touche à sa gauche : A sur AZERTY, Q sur QWERTY) : il bascule et retombe sur ses pieds.
3. **G** de nouveau : la tortue s'arrête, il est désarmé ; **U** pour repartir.
4. Hélices cassées : **⇧X** le repose là où il a été posé, avec des hélices neuves.

À la manette : **B** la tortue. À la radio : son interrupteur AUX3.

**Par `__bh`.**

```js
__bh.drone.solids(30);    // les arbres, bâtiments et tabliers à 30 m, le plus proche d'abord
__bh.drone.state().props; // la santé de chaque hélice : 1 neuve, moins abîmée, 0 cassée
__bh.drone.state().hits;  // ses chocs : combien, le dernier (matière, vitesse, hélice), hélices abîmées et cassées
__bh.drone.turtle(true);  // la tortue (la touche G)
```

**Réussi quand.** Après la tortue, `state().rollDeg` est proche de 0 et `onGround` vrai ; après ⇧X, `props` vaut `[1, 1, 1, 1]`.

**Erreurs.**

- Croire qu'il faut doser la tortue au clavier : une touche est un manche tenu à fond, et le jeu règle la tortue comme l'édition
  « race pro » de Betaflight (`crashflip_rate` 30, `GAME_CRASHFLIP_RATE`) — sa puissance baisse à mesure qu'il tourne et se coupe
  une fois à l'endroit. Tenir E jusqu'à ce qu'il soit retombé sur ses pieds suffit. Avec l'autre défaut de Betaflight
  (`crashflip_rate` 0, ses atténuateurs coupés), un manche tenu le faisait tourner sans fin (jusqu'à 11 000 °/s), décoller et
  casser ses hélices au sol.
- Lever la tortue alors qu'il est armé : il faut désarmer puis réarmer (Betaflight ne bascule qu'à l'armement).
- Compter sur la tortue avec deux hélices cassées du même côté : elle a besoin d'hélices pour pousser.

## Leçon 3 — L'air : le vent, le coussin du sol, le propwash

**But.** Sentir ce que l'air fait au drone et voler avec : tenir sa place dans le vent, se poser sur le coussin du sol, sortir d'une
descente sans tomber dans son propre sillage.

**À comprendre.**

- **Le vent** est celui du jeu, le même que pour les avions (Paramètres → Vent, ou la météo réelle) : un vent moyen qui croît avec
  la hauteur, la turbulence de Dryden et ses rafales. Le drone n'a pas de GPS qui le retienne : en Angle, manches au neutre, **il
  part avec le vent**, presque à sa vitesse (≈ 53 m en 6 s dans un vent de 8 m/s). Il faut l'incliner contre le vent pour tenir sa
  place. Par vent nul et beau temps, l'air est immobile.
- **Le coussin du sol.** Près d'une surface — le sol, un toit, un tablier sous l'hélice —, chaque hélice pousse plus fort, d'autant
  plus qu'elle est près : ≈ +14 % à une demi-longueur d'hélice du sol, presque rien à cinq rayons (≈ 32 cm sur le 5″). Le drone
  « flotte » au moment de se poser : il faut moins de gaz, et il s'assoit plus doucement. Penché près du sol, ses hélices basses
  poussent plus que les hautes : le coussin le redresse. Le coussin s'efface avec la vitesse (le souffle part de côté).
- **L'anneau tourbillonnaire et le propwash.** Une descente verticale à la vitesse de son propre souffle (≈ 7 m/s pour le 5″
  en stationnaire) fait entrer les hélices dans leur sillage : elles perdent jusqu'à 20 % de poussée (le maximum mesuré par la NASA)
  et chacune tremble à sa façon. Le contrôleur corrige sans cesse : **le drone secoue en roulis et en tangage** (le propwash).
  En montée et en stationnaire, rien. Avancer en descendant (≥ 7 m/s de côté) sort les hélices du sillage.

**Au clavier.**

1. Paramètres → Vent « modéré » ; armer, monter à 10 m et lâcher les manches : le drone dérive dans le vent.
2. Le tenir : tangage W/S et roulis Q/E (Z/S et A/E sur AZERTY) contre le vent, juste ce qu'il faut — A/D (Q/D) sont le lacet
   (`input/bindings.ts` ; corrigé le 11 déc. 2026 : la leçon disait A/D).
3. Descendre droit, gaz coupés, puis les remettre : il secoue, il perd de la portance. Recommencer en avançant : il ne secoue plus.
4. Se poser lentement : les derniers centimètres, il flotte.

**Par `__bh`.**

```js
__bh.camera.windNow;      // le vent où est le drone : { speed: m/s, from: ° d'où il vient } ; null par air calme
__bh.drone.state().agl;   // sa hauteur au-dessus du sol (m) : le coussin agit sous ≈ 0,3 m
```

**Réussi quand.** Dans un vent modéré, le drone tient sa place à quelques mètres près ; il sort d'une descente en avançant sans
secousse.

**Erreurs.**

- Croire que le drone « dérive » d'un défaut : il n'a pas de tenue de position (c'est un FPV), le vent l'emporte.
- Descendre verticalement vite et remettre les gaz au dernier moment : il traverse son sillage, perd de la poussée et secoue
  au moment où il en a besoin.

## Leçon 4 — Régler son drone : rates, gaz, châssis, contrôleur

**But.** Régler la réponse du drone à ses manches, sa courbe des gaz, son châssis et, pour l'expert, son contrôleur, et savoir
quand chaque réglage est pris.

**À comprendre.**

- Les **rates** changent un manche en vitesse de rotation. Ce sont ceux de Betaflight : cinq sortes (Actual par défaut,
  Betaflight, Quick, KISS, RaceFlight) et trois nombres par axe, les mêmes que dans le configurateur (`roll_rc_rate`,
  `roll_srate`, `roll_expo`). En Actual : le centre × 10 °/s, le maximum × 10 °/s, l'expo en %. Le défaut, 7 / 67 / 0, donne
  670 °/s manche à fond. Freestyle : souvent 800 à 1 000 °/s.
- **La courbe tracée** à droite des réglages est celle que le contrôleur vole : chaque sorte borne ses nombres comme Betaflight
  (en Actual, 200 au plus), et la courbe le montre. Ses chiffres sont écrits en dessous (°/s au centre et à fond, par axe).
- **Quand chaque réglage est pris** (comme Betaflight) :
  - les rates, la courbe des gaz et les gains du contrôleur : **à l'image suivante, en vol**, sans désarmer (les intégrateurs et
    les filtres gardés) ;
  - le châssis (masse, batterie, KV), la boucle (8 ou 4 kHz) et les filtres : **à la prochaine relance** (⇧X) ou quand on reprend
    le drone garé — un drone neuf, comme un « save and reboot » de Betaflight. Le pilote en est prévenu ;
  - la caméra FPV (inclinaison, champ) : tout de suite.
- **Le châssis** part du 5″ (650 g). Sa batterie, ses moteurs et sa masse se règlent ; les lois d'échelle sont dans la référence,
  et la plupart sont **estimées**.
- **Retrouver son drone.** Paramètres → Commandes → « Drone : profils et Betaflight » : garder ses réglages sous un nom et les
  reprendre ; **coller le `diff` de son vrai drone** (la commande `diff` ou `diff all` de la CLI de Betaflight) — ses rates, PID,
  filtres et sa boucle deviennent ceux du drone du jeu, ce que le diff ne nomme pas revient au défaut de Betaflight, le châssis
  reste ; l'écran dit ce qu'il a pris, ce que le jeu ne modélise pas et ce qu'il a borné. L'inverse : écrire les réglages en diff,
  à coller dans la CLI. Les profils s'exportent et s'importent en JSON.
- Paramètres **met le jeu en pause** : un réglage changé l'écran ouvert est pris à la reprise, à l'image suivante. La courbe,
  elle, montre déjà ce qui volera.

**Au clavier, à la manette.** Paramètres → Commandes → « Drone : rates et gaz » et « Drone : châssis et caméra » ; ← → change la
valeur de la ligne choisie. Le contrôleur (PID, feedforward, D max, forces d'Angle et d'Horizon, TPA, anti-gravité, filtres,
boucle) est au **Labo**, section Jeu, case « avancé ».

**Par `__bh` et TARS.**

```js
__bh.settings.droneRollRate = 90;      // le maximum du roulis (Actual : 900 °/s), pris à l'image suivante
__bh.drone.state().tuning;             // { ratesType, maxRateDps: [r, t, l], loopKhz, massG } : ce qui vole
__bh.drone.state().tuningPending;      // vrai : un réglage du châssis attend la relance
__bh.drone.importDiff(texte);          // le diff de Betaflight collé : { said, taken, unknown, clamped, rejected }
__bh.drone.profile("save", "Freestyle"); // garder ; "load" pour reprendre, "delete" pour oublier
```

TARS règle les mêmes clés par `set_settings` (« mets les rates du roulis à 900 °/s »).

**Réussi quand.** La courbe affichée et `state().tuning.maxRateDps` disent la même vitesse ; après ⇧X, `tuningPending` est faux.

**Erreurs.**

- Monter le maximum en Actual au-delà de 200 : la sorte le borne (2 000 °/s), comme Betaflight.
- Changer la masse en vol et s'étonner que rien ne change : le châssis attend la relance.

## Leçon 5 — Le drone photo : vitesses, tenues, nacelle

**But.** Voler un drone photo : le choisir, monter, filmer en avançant, s'arrêter net, cadrer avec la nacelle.

**À comprendre.**

- **Le choisir** : Paramètres → Commandes → « Drone » : « Drone photo 250 g » ou « Drone photo 720 g » (`settings.dronePreset`).
  Comme un châssis, le choix est pris à la **relance** (⇧X) ou quand on reprend le drone garé. Les rates, le PID et le châssis du
  FPV ne s'appliquent pas à lui : il a les siens.
- **Les manches demandent des vitesses, pas des angles.** Le manche droit en avant : une vitesse vers l'avant (15 m/s à fond en
  normal pour le 720 g) ; sur le côté : une vitesse latérale (9,4 m/s). **Lâchés, il freine et reste sur place** (environ 2 s et
  12 m depuis 9 m/s), et le GNSS le fait errer d'un demi-mètre au plus.
- **Les gaz sont centrés.** Le manche gauche en haut : une montée (6 m/s en normal), en bas : une descente ; **au centre, il tient
  sa hauteur.** Au clavier, les touches des gaz tenues montent ou descendent ; relâchées, il tient.
- **Le lacet** : une vitesse de rotation (60 °/s à fond en normal), douce au centre. **Lâché, il tient son cap** (depuis le
  13 déc. 2026) : la rotation s'arrête, puis le cap où elle s'est arrêtée est tenu, dans tous les modes, ATTI compris — un
  travelling latéral, aller et retour, laisse le nez où il était (avant : 7 à 14° de dérive en sport selon le cap de départ).
- **Les modes (F)** : lent (5 m/s, 3 m/s en vertical, 25 °/s), normal, sport (19 m/s, 10 m/s en vertical, 100 °/s), puis
  **ATTI** : il se remet à plat et tient sa hauteur, mais pas sa place — le manche demande une inclinaison et **il dérive avec le
  vent**. Pas de mode tortue, pas de retour automatique, pas d'atterrissage forcé : batterie vide, c'est au pilote de rentrer.
- **La nacelle** : la vue « cockpit » est la caméra de sa nacelle à 3 axes, **à l'horizon** quoi que fasse le drone. Elle se baisse
  et se relève de −90° (droit vers le sol) à +60°, à 100 °/s : ⇟ / ⇞ (PageDown / PageUp), ou les gâchettes de la manette (RT
  baisse, LT relève).
- Ces lois viennent des **104 vols du drone de 720 g de Sam** (vitesses, montées, freinages, courbes des manches) et de la fiche
  du 250 g ([les constantes](analyse-drone-sim/CONSTANTES-PHOTO-2026-12-11.md)).

**À la manette.** A arme ; manche gauche : gaz centrés (monter, descendre) et lacet ; manche droit : avancer, aller de côté ; RT / LT :
la nacelle ; X : le mode ; Y : la relance.

**Par `__bh` et TARS.**

```js
__bh.settings.dronePreset = "photo-720"; // pris à la relance
__bh.drone.relaunch();
__bh.drone.state().photo;     // { mode, gimbalDeg, holdingPlace, holdingHeight, holdingHeading, homeM } — null pour le FPV
__bh.drone.mode("sport");     // slow, normal, sport, atti
__bh.drone.gimbal(-30);       // la nacelle à −30°
```

**Réussi quand.** Les manches lâchés, `state().photo.holdingPlace`, `holdingHeight` et `holdingHeading` sont vrais et `groundMs`
retombe sous 0,5 m/s ; la vue reste à l'horizon pendant que le drone penche (`__bh.camera.droneViewRoll()` ≈ 0) ; après un
travelling latéral, `headingDeg` n'a pas bougé de plus d'un degré (e2e `drone-photo-yaw`).

**Erreurs.**

- Chercher les gaz à la gâchette comme sur le FPV : sur le drone photo, la gâchette tourne la nacelle ; les gaz sont au manche
  gauche, centré.
- Changer le préréglage en vol : il attend la relance (⇧X).
- En ATTI par vent fort : il dérive ; repasser en normal le fait tenir là où il est.

## Leçon 6 — Le whoop, le cinewhoop et le 7″

**But.** Changer de drone FPV : le minuscule whoop pour l'intérieur et les arbres, le cinewhoop pour filmer de près, le 7″ pour
aller loin et revenir.

**À comprendre.**

- **Les choisir** : Paramètres → Commandes → « Drone » : « Tiny whoop 65 mm », « Cinewhoop 3″ », « Longue portée 7″ ». Pris à la
  **relance** (⇧X, ou Y à la manette), comme un châssis.
- **Ce sont des drones FPV** : le même contrôleur de Betaflight, les mêmes modes (Acro, Angle, Horizon), **vos rates, vos gains,
  votre boucle et votre caméra** — un pilote qui change de drone garde sa radio et ses réglages. Les lignes du châssis de
  Paramètres (masse à vide, pack, KV) sont celles du 5″ : le whoop, le cinewhoop et le 7″ volent **tels que construits**.
- **Le whoop** (25 g, 1S) : quatre minutes de batterie, des moteurs lents à répondre ; les rates qu'on lui donne d'ordinaire sont
  plus vifs au centre (250 / 1 100 / 0,55) et sa caméra peu inclinée (10–15°) : à régler soi-même.
- **Le cinewhoop** (286 g, 4S) : poussée sept fois son poids, une dizaine de minutes de vol ; ses conduits sont dessinés mais ne
  changent pas sa poussée (les mesures publiées ne montrent pas de gain à sa vitesse d'hélice : κ = 1).
- **Le 7″** (895 g, 6S Li-ion) : près de 40 minutes en stationnaire selon le jeu (38 mesurées le 29 décembre 2026 ; les bancs disent plutôt 18 min : le jeu est trop
  optimiste, voir la référence). Il a un **GPS** : son OSD montre **le chemin du retour**, une flèche tournée vers le point de
  départ depuis le nez et la distance, comme les éléments « home » de Betaflight. Le whoop et le 5″ n'en ont pas.
- **La poursuite** se met à la taille du drone : un whoop est suivi de près (un tiers des distances du 5″), un 7″ de plus loin.

**Par `__bh` et TARS.**

```js
__bh.settings.dronePreset = "longrange-7"; // whoop-65, cinewhoop-3, longrange-7 ; pris à la relance
__bh.drone.relaunch();
__bh.drone.state().home;     // { distM, relDeg } — la distance et la direction du retour (0 devant, 90 à droite) ; null sans GPS
```

**Réussi quand.** Le 7″ envoyé loin, la flèche de l'OSD pointe vers le départ quand on tourne et la distance grandit ; le whoop
tient à 3 m dans une pièce sans GPS.

**Erreurs.**

- Chercher à alléger le whoop par la masse à vide de Paramètres : ces lignes sont celles du 5″.
- Croire l'autonomie du 7″ : le modèle sous-estime sa puissance au stationnaire (à établir, DS8).

## Leçon 7 — Les courses : portes, tours, fantôme

**But.** Voler un circuit de portes sur un vrai lieu, trois tours chronométrés au centième, contre son fantôme.

**À comprendre.**

- **Les circuits** : menu → « Défis et courses » → **Courses de drone**. Deux circuits pour commencer :
  - **la piste du Bourget** : six portes de 2 m sur la piste 07/25, une porte haute (4 m) au retour ;
  - **le Champ-de-Mars** : cinq portes de course de 1,5 m sur les pelouses, la tour Eiffel au départ.

  « **Courir** » prend le drone (depuis le siège de l'appareil piloté ; sans appareil, un appareil est garé à côté du circuit) et
  le pose **derrière la porte de départ**, désarmé, batterie neuve.
- **Le chrono part à la ligne** : la porte de départ (en damier) est aussi l'arrivée. On l'arme, on décolle, on passe la ligne.
- **Les portes se passent dans l'ordre, dans leur cadre, dans leur sens.** La prochaine est **verte**. Passée à côté (ou
  au-dessus), elle est dite **manquée** — « à droite de 0,4 m » — et reste à passer : on fait demi-tour pour elle, comme sur
  VelociDrone ou Liftoff. L'instant du passage est lu entre deux images, là où la trajectoire perce le plan de la porte : le
  temps est juste **au centième**, quelle que soit la cadence.
- **Les portes sont solides** : un poteau heurté fait rebondir le drone et peut abîmer une hélice, comme un arbre.
- **L'OSD** montre en bas au centre (au-dessus du chemin du retour) le tour et son chrono (`TOUR 2/3  12.34`), et en dessous la porte à passer, le meilleur tour
  et l'écart du dernier tour au meilleur (`+0.54`). Chaque tour est annoncé, avec sa médaille (or au temps de référence du
  circuit, argent à +15 %, bronze à +35 %) et son rang au classement.
- **Le fantôme** : le meilleur tour jamais volé sur ce circuit, rejoué en drone translucide contre le chrono du tour en cours.
  Plus rapide que lui, il devient le nouveau fantôme.
- **Le classement local** : les dix meilleurs tours du circuit, gardés dans le navigateur, avec le drone qui les a volés ; le
  podium est sur la carte du circuit.
- **La démonstration** (« Démonstration » sur la carte) : le jeu vole le circuit pour vous, **par les mêmes manches et
  interrupteurs que les vôtres** (Angle, l'armement), une ligne prudente — ses tours (50 s au Bourget) donnent un premier
  fantôme et ne vont pas au classement. **Touchez un manche, ou ⌫, et vous avez la main**, les gaz où elle les tenait. Pas pour
  un drone photo.
- **⇧X recommence la course** : le drone reposé derrière la porte de départ, le chrono en attente, le fantôme gardé.

**Par `__bh` et TARS.**

```js
__bh.drone.races();          // les circuits : id, titre, lieu, tours, portes, temps de référence, meilleur tour, classement
__bh.drone.race("bourget");  // courir (le drone pris d'abord : __bh.drone.fly()) ; null pour quitter
__bh.drone.demo(true);       // la démonstration ; false, ou un manche, ou ⌫, pour reprendre la main
__bh.drone.state().race;     // status (wait, run, done), lap/laps, clock, best, last, delta, gate/gates, demo, ghost, lapTimes
```

TARS : outil `drone`, actions `races`, `race` (`course`), `race_stop`, `demo` (`on`).

**Réussi quand.** Trois tours sans porte manquée ; le dernier sous le fantôme ; une médaille.

**Erreurs.**

- Couper le virage vers une porte prise de biais : elle est manquée de peu, et le demi-tour coûte plus que l'alignement.
- Oublier qu'une porte haute se prend en montant avant, pas en piquant dessous au dernier moment.
- Croire qu'un tour de la démonstration compte au classement : seuls les vôtres.

## Leçon 8 — Les leçons en vol et le défi noté

**But.** Apprendre les gestes de base **en volant**, sans arrêter le vol : chaque étape est dite et affichée, jugée sur le vol
lui-même, la suivante dite dès que la précédente est faite ; à la fin, une note sur 100 et ses parts.

**À comprendre.**

- **Les leçons** : menu → « Défis et courses » → **Leçons de drone** → « Voler ». La leçon se vole **là où est le drone** : il y
  est reposé, désarmé, batterie neuve, et ses portes ou sa cible sont posées autour de lui, face à son nez. Sans appareil piloté,
  un appareil est d'abord garé à côté de la piste du Bourget.
- **L'OSD** montre en bas au centre `LEÇON 2/5` et, en dessous, ce que l'étape demande (et la porte à passer quand la leçon en a) ;
  à la fin `LEÇON 87/100`. Chaque étape est aussi annoncée en message.
- **Les cinq leçons** (les seuils des notes sont des choix du jeu, **estimés**) :

| Leçon | Mode | Étapes | La note |
|---|---|---|---|
| **Décoller et tenir sa place** (`hover`) | Angle | armer en Angle ; monter à 2 m (tenu 2 s) ; tenir sa place à 1,5 m du départ et 0,7 m de la hauteur, 8 s ; se poser ; désarmer | 60 pour la place (l'écart quadratique moyen pendant les 8 s : plein à 0,3 m, nul à 1,5 m), 40 pour le toucher (la vitesse de descente au contact : plein à 0,5 m/s, nul à 2 m/s) |
| **Le carré** (`square`) | Angle | armer et décoller ; quatre portes en carré de 12 m autour du départ, dans l'ordre, retour par la première | 70 pour le temps (plein à 14 s, nul à 45 s), 30 pour la propreté (une porte manquée ôte 10, un choc 20) |
| **Le slalom en Horizon** (`slalom`) | Horizon | passer en Horizon (F), armer, décoller ; cinq portes en zigzag droit devant, à 3 m de part et d'autre de l'axe, une seule fois (la dernière est l'arrivée) | 70 pour le temps (plein à 9 s, nul à 30 s), 30 pour la propreté |
| **Le premier flip** (`flip`) | Acro | armer, monter à 10 m (tenu 1 s) ; passer en Acro ; un tonneau complet (330° de roulis comptés) ; revenir à plat (roulis et tangage sous 12°, tenu 1 s) | 40 pour la vitesse du tonneau (plein en 0,6 s, nul en 2,5 s), 40 pour la hauteur perdue (pleine sous 1 m, nulle à 6 m), 20 pour le retour à plat (plein en 0,8 s, nul en 4 s) |
| **Se poser sur la cible** (`land`, **défi noté**) | Angle | armer et décoller ; se poser sur la cible, 12 m devant | 50 pour la précision (plein à 0,3 m du centre, nul à 4 m), 30 pour la douceur (comme ci-dessus), 20 pour l'immobilité au contact (plein sous 0,3 m/s de glissade, nul à 2 m/s) |

- **La meilleure note** de chaque leçon est gardée dans le navigateur et montrée sur sa carte.
- **Les portes d'une leçon** sont jugées comme celles d'une course (dans leur cadre, dans l'ordre, au centième), mais ses tours ne
  vont ni au classement ni au fantôme.
- **⇧X recommence la leçon** à sa première étape, le drone reposé où elle a commencé. Une course commencée, un autre appareil pris,
  ou « Quitter la leçon » y mettent fin.

**Par `__bh` et TARS.**

```js
__bh.drone.lessons();         // id, titre, consigne, mode, étapes, noté ou non, meilleure note
__bh.drone.lesson("hover");   // commencer (le drone pris d'abord : __bh.drone.fly()) ; null pour quitter
__bh.drone.state().lesson;    // id, title, step/steps, say (ce que l'étape demande), done, marks, parts
```

TARS : outil `drone`, actions `lessons`, `lesson` (`lesson`), `lesson_stop`. TARS ne tient jamais les manches : c'est vous qui volez.

**Réussi quand.** Les cinq leçons finies ; « Se poser sur la cible » au-dessus de 80.

**Erreurs.**

- Monter trop haut à l'étape « Montez à 2 m » : l'étape attend la hauteur à 0,5 m près, tenue 2 s.
- Descendre vite sur la cible : la douceur compte autant que la précision ; un drone qui glisse au contact perd l'immobilité.
- Faire le flip trop bas : la hauteur perdue se paie, et le sol aussi.

## Leçon 9 — À plusieurs : la salle, la course de drones

**But.** Voler avec les autres pilotes d'une salle, les voir et les entendre, et courir contre eux.

**Le drone dans une salle (DS11).**

- Dans une salle (menu → « En réseau »), votre drone est envoyé aux autres comme leurs appareils le sont : sa position, son
  attitude, armé ou non, le régime de ses quatre moteurs, l'état de ses hélices et son châssis (5″, whoop, cinewhoop, 7″, photo).
- Les autres le voient avec **son propre modèle** (un whoop reste un whoop chez eux) et l'**entendent** à moins de 300 m : la même
  voix que le vôtre (le bourdonnement des pales, le sifflement des moteurs), placée là où il est.
- Les salles comptent **4 pilotes au plus**, drones compris.
- On ne monte pas dans le drone d'un autre (« Monter à bord » ne le propose pas).

**La course de salle.**

1. Un pilote ouvre le panneau de la salle, onglet **Match** : mode « Course de drones », un parcours (la piste du Bourget,
   le Champ-de-Mars), puis « Lancer ».
2. Un compte à rebours de 8 s tourne sur l'horloge de la salle, la même pour tous.
3. À « GO », chaque page prend son drone et le pose sur le parcours, désarmé, une batterie neuve. Le premier pilote est au milieu,
   les autres à 2 m de part et d'autre.
4. Chacun arme et vole ses tours. Son chrono part à la ligne de départ, comme en course seule, et sa propre page juge ses portes.
5. Chaque page envoie son temps et ses tours. Les autres pages le **confirment** : il faut le bon nombre de tours, chacun un vrai
   temps, et leur somme égale au total annoncé. Un temps qui ne se confirme pas compte comme « pas arrivé ».
6. Quand tout le monde a fini, ou au bout du temps du match (5 min), le classement s'affiche chez tous : le meilleur total d'abord.

Les tours volés par la démonstration ne comptent pas en salle : un pilote qui la lance n'est « pas arrivé ».

**La console Crew.** Un écran d'équipage qui suit un pilote de drone voit une carte **DRONE** dans la vue des systèmes : armé ou
pourquoi non, le mode, la batterie (verte, orange sous 3,5 V par élément, rouge sous 3,3 V), la consommation, la hauteur et la
vitesse, le temps armé, la distance au décollage, la course (tour, porte, chrono), les hélices et les gaz.

**Par `__bh` et TARS.**

```js
__bh.net.match.start("drone", "bourget");   // une course de drones pour la salle (un pilote la lance)
__bh.net.match.phase;                       // "countdown", "run", "over"
__bh.camera.droneNet();                     // ce que la salle reçoit du drone : châssis, moteurs, hélices, armé, manches
```

**Réussi quand.** Une course à deux finie, les deux temps confirmés et le même classement sur les deux pages.

**Erreurs.**

- Lancer la démonstration pendant une course de salle : vos tours ne comptent pas.
- Croire qu'on vole la même course au même instant : chacun part quand il passe la ligne ; c'est son total qui compte.

## Leçon 10 — Tenir l'altitude (ALT HOLD) et lire la carte tactique

**But.** Laisser le drone FPV tenir sa hauteur pendant qu'on soigne sa trajectoire ; voir où l'on est et par où l'on est passé.

**ALT HOLD (DS13).** C'est le mode de Betaflight (version de développement, `alt_hold.c`) : le contrôleur lit son baromètre et
prend la main sur les gaz pour tenir la hauteur où il a été engagé. Il force **Angle** (le drone se remet à plat). Tous les FPV
l'ont, **sauf le tiny whoop** : sa carte n'a pas de baromètre. Les drones photo tiennent déjà leur hauteur seuls.

1. Décoller en Angle et monter à la hauteur voulue (5 à 20 m pour commencer).
2. **T** au clavier, **RB** à la manette : ALT HOLD s'engage. L'OSD affiche **ALTH** à la place du mode.
3. Manche des gaz **au centre** : la hauteur est tenue. À la manette, c'est le manche gauche, que son ressort ramène au centre ;
   au clavier, les touches des gaz relâchées. Les gaz au moment de l'engagement deviennent le « stationnaire » du contrôleur.
4. Manche poussé : le drone monte, jusqu'à 5 m/s manche au bout ; tiré : il descend. Une zone morte de 20 % autour du centre ne
   bouge rien.
5. **T** / **RB** encore : ALT HOLD coupé, les gaz reviennent au pilote. **⌫** (ou View à la manette) le coupe aussi et le dit.

Armé au sol avec l'interrupteur déjà mis, il n'engage qu'une fois les gaz montés : l'OSD dit alors « ALT HOLD : MONTEZ LES GAZ
POUR L'ENGAGER ». Gaz à zéro, Betaflight ne bouge rien : on ne peut pas poser le drone à zéro sous ALT HOLD. On le coupe d'abord.

**À la Parrot Flypad** (ou tout manche de gaz qui revient au centre). Par défaut elle vole en 3D comme toute manette (armer manche
lâché, au centre ; e2e `flypad`, étape 3b, 22 déc.). La recette d'ALT HOLD ci-dessous est celle du manche comme une radio (réglage
« Gâchette droite » ou « Son manche » ; en 3D, ALT HOLD garde les moteurs en avant, mais cette recette n'y a pas été revolée) : armer manche gauche en bas (A), **R1** pour ALT HOLD, puis
lâcher le manche — au centre, ALT HOLD s'engage au sol et le drone y reste ; pousser pour monter (5 m/s au plus), lâcher pour tenir.
Engagé en pleine montée, il dépasse sa hauteur de ce que sa vitesse l'emporte (≈ 13 m à 17 m/s), puis y revient à 5 m/s : c'est
la loi de Betaflight. Le stationnaire de chaque châssis est réglé par le jeu (`hoverPwmOf`) : le manche centré est le stationnaire.

**La carte tactique (DS13).** À droite de l'OSD, au milieu, une carte ronde : le sol (OpenStreetMap, assombri), le drone au
centre, **cap en haut** (le N tourne autour), sa **trace** colorée par sa hauteur au-dessus du décollage (verte au sol, jaune puis
rouge vers 120 m, bleue sous le point de départ), son point de départ **H**, les portes d'une course ou d'une leçon (la prochaine
en jaune), les autres drones de la salle (en rose, leur nom). La trace s'efface à la relance.

- **M** l'ouvre en plein écran (M encore la ramène dans son coin). La carte générale du vol reste dans le menu de la barre du haut.
- **L3** l'affiche ou la masque ; réglage « Drone : carte tactique ».
- **Croix ← →** : sa portée (← zoom arrière, → zoom avant), de 50 m à 2 km du centre au bord le plus proche ; réglage « Drone :
  portée de la carte ».

**Par `__bh` et TARS.**

```js
__bh.drone.altHold(true);          // l'interrupteur ALT HOLD (sans argument : basculé)
__bh.drone.state().altHold;        // { baro, switch, flying, targetH, climbMs } — null sur un drone photo
__bh.camera.droneMapData();        // ce que la carte dessine : le drone, sa trace, son départ, les portes
__bh.settings.droneMap = true;     // la carte dans l'OSD ; droneMapRange : 50, 100, 200, 500, 1000 ou 2000 m
```

TARS : l'outil `drone`, action `althold` (`on` facultatif) ; la carte par `set_settings` (`droneMap`, `droneMapRange`).

**Réussi quand.** ALT HOLD engagé à 10 m, la hauteur reste à ±1 m pendant 10 s sans toucher aux gaz ; manche au bout, le drone
monte à 4–5 m/s ; relâché, il tient sa nouvelle hauteur (`tests/dronesim-althold.test.ts`, sur le 5″, le cinewhoop et le 7″).

**Erreurs.**

- Chercher ALT HOLD sur le tiny whoop : pas de baromètre, le jeu le dit.
- Vouloir se poser gaz à zéro sous ALT HOLD : rien ne bouge. Couper ALT HOLD, puis descendre.
- Engager ALT HOLD avec les gaz très bas : ce « stationnaire » est borné à 1 100 µs, le drone descend un peu avant de se reprendre.

---

# Partie II — La référence

## 1. L'appareil

| Préréglage | Famille | Masse | Batterie | Hélices | Boucle |
|---|---|---|---|---|---|
| `fpv5-freestyle` (`src/drone/presets.ts`) | FPV 5″ | 0,65 kg tout compris | 6S, 1 208 mAh | 5″, moteurs 1 790 kV | 8 kHz (4 kHz en option, DS-S19) |
| `whoop-65` (DS8) | tiny whoop, conduits | 0,025 kg | 1S LiHV, 306 mAh | 31 mm tripales, moteurs 25 000 kV | celle du pilote |
| `cinewhoop-3` (DS8) | cinewhoop, conduits | 0,286 kg | 4S, 841 mAh | 3″ tripales, moteurs 3 850 kV | celle du pilote |
| `longrange-7` (DS8) | longue portée, GPS | 0,895 kg | 6S1P Li-ion 21700, 3,92 Ah | 7″ tripales, moteurs 1 300 kV | celle du pilote |
| `photo-250` (DS7) | drone photo, classe C0 | 0,249 kg | 2S Li-ion, 2 590 mAh | 6″ bipales (6030), moteurs 1 720 kV **estimés** | 4 kHz |
| `photo-720` (DS7) | drone photo, classe C1 | 0,724 kg | 4S Li-ion, 4 285 mAh | 8,7″ bipales, moteurs 666 kV **estimés** | 4 kHz |

Les constantes des drones photo, ce qui est mesuré, dérivé ou estimé : [CONSTANTES-PHOTO](analyse-drone-sim/CONSTANTES-PHOTO-2026-12-11.md)
§6 (hélices de substitution UIUC ; le CT réel des hélices DJI, le KV, les inerties et la géométrie des moyeux restent à établir). Le
choix : `settings.dronePreset` (`drone/tuning.ts presetOf`), pris à la relance ; un drone photo vole son propre châssis et son propre
contrôleur.

Les whoops et le 7″ (DS8) : [CONSTANTES-DS8](analyse-drone-sim/CONSTANTES-DS8-2026-12-11.md) §8 (bancs de moteurs et d'hélices,
batteries mesurées ; inerties, traînées et inerties de rotor **estimées**). Ils volent les réglages FPV du pilote ; les lignes du
châssis de Paramètres restent celles du 5″ (`airframeOf`). Leurs écarts connus (§9 de l'annexe, tests `dronesim-presets-ds8`) :
- le whoop consomme 3,7 A en stationnaire (le banc : 3,78 A ; 4 min de pack) grâce à un courant à vide **effectif** (1,21 A) qui
  ferme le banc — sa poussée à fond en est sous-estimée (3,4 fois son poids, 4,05 avec le courant à vide physique) ;
- le 7″ tient 38 min en stationnaire (mesuré le 29 décembre 2026) où les bancs disent 18 : son CT pris aux hauts régimes surestime la poussée au bas régime du
  stationnaire (à établir : CT selon le régime) ; sa traînée est une **estimation** réduite (0,010 m², 0,159 s⁻¹), celle de
  l'annexe le faisant croiser penché de 43° ; le plafond de courant de ses éléments (45 A) n'est pas modélisé ;
- les conduits : κ = 1 (aucun gain de poussée), dessinés seulement.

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
- **L'air (DS5, `src/drone/air.ts`)** : sur chaque hélice, à chaque pas, un facteur de sa poussée (jamais un interrupteur) tiré de
  son propre état ([sources](analyse-drone-sim/AIR-DS5-SOURCES-2026-12-11.md)) :
  - **l'effet de sol** : 1 / (1 − (3R/25z) / (1 + (V⊥/vh)²)) (Kan et al. 2019, « modèle 1 », effacé par la vitesse comme chez
    Cheeseman et Bennett — **estimé**), z la hauteur de l'hélice au-dessus de la surface **le long de son axe** (le plan du sol, ou
    le toit ou le tablier sous son moyeu, `floorUnder`), bornée à 0,5R, effacé de 5R à 10R ; penché au-delà de ≈ 78°, aucune
    surface ;
  - **l'anneau tourbillonnaire** : 20 % de perte au plus (Veismann et al., NASA 2021) dans la bande de Johnson (descente de 0,45 à
    2 vh, pic vers 1,2 vh), effacé par la vitesse latérale (0,95 vh), suivi avec le retard τ = 1,4πR/vh (≈ 39 ms au stationnaire
    du 5″ — la loi d'un hélicoptère à l'échelle d'un 5″ : **estimé**) ;
  - **le propwash** : la poussée × (1 + σn), n un bruit d'Ornstein-Uhlenbeck de coin 15 Hz (Bogaerts 2023 — **forme estimée**),
    σ de 0 (stationnaire, montée) à 0,10 au cœur de l'anneau, graine fixe (un vol rejoué est le même) ;
  - vh = √(T / 2ρA), la vitesse induite de l'hélice à sa poussée du moment (7,17 m/s au stationnaire du 5″) ;
  - **le vent** : celui du jeu (`wind.ts`, `weather.ts` : vent moyen en loi de puissance, Dryden, rafales, météo réelle), à la
    hauteur du drone au-dessus du sol, traversé à sa vitesse air ; nul par vent nul et beau temps. `__bh.camera.windNow` le dit.
- **Le vol en translation (DS7, `prop.ts edgewiseInflow`)** : les coefficients des hélices viennent de bancs en écoulement axial ;
  en translation, la vitesse induite de l'hélice baisse (Glauert : vᵢ = vₕ² / √(Vₑ² + vᵢ²)) et l'air qui traverse le disque
  avec elle. J est lu à la vitesse axiale moins cette baisse. Avant, une hélice penchée dans sa course perdait sa poussée comme
  une hélice qui monte : deux fois la puissance du stationnaire à 13 m/s pour le 720 g, contre 1,04 fois mesuré ; ce n'est plus
  le cas (1,13 fois). Pour tous les drones, le 5″ compris : ses vitesses de pointe en ont changé.
- **La tension du pack (DS8, `dynamics.ts packVoltage`)** est résolue avec le courant des moteurs qu'elle alimente, à chaque pas :
  V = (E − V_rc − r0·I_aux + r0·Σ uᵢ·Kₑ·ωᵢ/R_m) / (1 + r0·Σ uᵢ²/R_m). Avant, la tension du pas précédent fermait une boucle de
  gain r0·Σuᵢ²/R_m — 1,45 pour le 5″ à plein gaz, 3,5 pour le pack Li-ion du 7″ — : au-delà de 1, elle oscillait entre pleine et
  nulle (le 7″ tirait 237 A à plein manche). Le 5″ n'en change presque pas (4,62 A en stationnaire contre 4,59).
- **Le son (DS9, `audio/drone-voice.ts`, joué par `audio/engine.ts`)** : sans enregistrement, chaque hélice fait entendre
  - sa **fréquence de passage des pales** B·ω/2π (le bourdonnement : 114 Hz au ralenti du 5″, 524 Hz en stationnaire, ~900 Hz
    gaz levés ; 1,27 kHz pour le whoop) et ses harmoniques ;
  - le **sifflement de ses moteurs**, à la commutation des enroulements p·ω/2π (p paires de pôles : 7 pour un 12N14P, 6 pour le
    9N12P du whoop — dont le sifflement tombe alors au double de la fréquence des pales) ;
  - son **souffle** (bruit filtré autour de 2,5 fois la fréquence des pales), plus rugueux dans le propwash (× (1 + 4 × son bruit,
    DS5)) ;
  - une **hélice abîmée** bat une fois par tour (le gain de sa voix modulé à ω/2π) ; **cassée**, plus de pales : le moteur seul,
    plus libre.

  Les fréquences sont physiques ; les **niveaux sont estimés** (aucun enregistrement de ces drones mesuré ici) : le ton croît
  comme le carré du régime sur celui du stationnaire, le souffle à la puissance 2,5, mis à l'échelle de la vitesse en bout de pale
  au cube (le whoop plus doux, le 7″ plus fort). Les **chocs** se font entendre selon la matière (béton : un craquement et un
  coup ; bois : un coup sourd ; feuillage : un froissement ; sol : un bruit mat), aussi forts que le choc. Le drone est placé
  dans l'espace comme les moteurs des autres appareils (`audio/space.ts`) ; la fusée se tait sous lui. Garé : silencieux.

## 3. Le contrôleur

C'est Betaflight réécrit en TypeScript : rates, PID, feedforward, mixeur, filtres gyroscopiques et RPM, manches, armement
(`src/drone/fc/`). Il est égal au SITL à 2 % RMS près ([banc](analyse-drone-sim/BANC-SITL-DS1-2026-12-10.md)), et aucun code GPL
n'est dans le jeu.

**Les modes.**

| Mode | Effet |
|---|---|
| Angle | Le drone se remet à plat, 60° au plus. Manche avant au bout, hauteur tenue, il plafonnait vers 17,5 m/s (e2e `drone-flight`, 10 déc. : **avant** l'écoulement de Glauert de DS7, qui rend la poussée perdue en translation — non remesuré). |
| Horizon | Angle au centre des manches, Acro au bout. |
| Acro | Les rates seulement. |
| Turtle | Le retournement après une chute (crash flip). |

**L'armement.** Les noms des refus sont ceux de Betaflight (`ARMING_DISABLED_NAMES`). L'interrupteur est lu une boucle en retard,
comme dans Betaflight. La relance vide l'image gardée des interrupteurs (`Arming.relaunchDisarm`).

**ALT HOLD (DS13, `src/drone/fc/althold.ts`).** La loi de Betaflight (branche de développement : `alt_hold.c`, `autopilot.c`),
réécrite d'après ses nombres et son comportement, sans code copié. Une tâche à 100 Hz :

| Partie | Loi et nombres |
|---|---|
| Engagement (`Arming.onRx`) | armé, l'interrupteur `altHold`, une altitude lue (un baromètre : `hasBaro`, tous sauf le tiny whoop), les gaz montés depuis l'armement ; force Angle (le drapeau de la boucle précédente, comme Betaflight) |
| Stationnaire | `ap_hover_throttle` réglé pour chaque châssis comme le ferait son constructeur (`hoverPwmOf` : le gaz du mixeur de Betaflight qui donne aux moteurs le rapport cyclique d'un stationnaire, `hoverDuty`, à 3,8 V par élément ; en µs de la voie des gaz, centre de la zone morte : 1 234 µs pour le 5″) ; à 0 (une configuration donnée sans lui), capturé des gaz à l'engagement, borné 1 100–1 700 µs. Avant (DS13, premier jet) il était toujours capturé : engagé manche centré (la Flypad, 50 %), le drone montait sans fin |
| Consigne | le manche des gaz hors d'une zone morte de 20 % autour du stationnaire : ±`alt_hold_climb_rate` 5 m/s ; rien gaz à zéro (« throttle low ») |
| Régulateur | P 30 × 0,018, I 30 × 0,005 (borné à 150 µs, relâché ×0,1 au-delà de 2 m d'écart), D 30 × 0,03 (renforcé au-delà de 5 m/s), A 30 × 0,006, F 30 × 0,02 ; P borné à ±vmax·D ; divisé par cos(inclinaison) (0,5 au plus) |
| Sortie | 1 100–1 900 µs, ramenée sur `min_check` 1 050 ; remplace les gaz du mixeur après le launch control (`MixerInput.autopilotThrottle`) |

**Le baromètre (`src/drone/altitude.ts`).** La hauteur vraie (l'ancre plus la verticale locale, sur l'ellipsoïde), plus un bruit
de 0,15 m et une dérive de Gauss-Markov de 0,3 m (60 s), fusionnée à 100 Hz avec l'accélération verticale par un filtre α-β
(α 0,08, β 0,004) : **estimé** (pas de journal blackbox de baromètre). **La manette (choix de Sam, DS-S21)** : sous ALT HOLD, son
manche de gaz centré (ou les touches) est traduit en la voie des gaz que Betaflight lit — au centre le stationnaire, au bout plein
gaz, en bas juste au-dessus de `min_check` (`altHoldStickThrottle`) ; la radio garde son propre manche.

**Les réglages (DS6, `src/drone/tuning.ts`).** Une seule table porte chaque réglage du drone : sa clé de jeu, son nom dans la CLI
de Betaflight, sa plage (celle de `cli/settings.c`) et son défaut (celui de Betaflight et du préréglage 5″). Les réglages du jeu
(`settings.ts`), leurs contrôles (`ui/schema.ts droneSchema` : Paramètres, Labo, TARS, recherche, parité), la configuration du
contrôleur (`fcConfigOf`) et le châssis (`airframeOf`) en dérivent.

| Partie | Réglages | Pris |
|---|---|---|
| rates | `droneRatesType` ; `drone{Roll,Pitch,Yaw}{RcRate,Rate,Expo}` ; `droneThrMid`, `droneThrExpo` | à l'image suivante (`rc.setRates`, comme un changement de profil de rates) |
| gains | `drone{Roll,Pitch,Yaw}{P,I,D,F}`, `drone{Roll,Pitch}DMax`, `droneAngleStrength`, `droneHorizonStrength`, `droneAngleLimit`, `droneTrainerLimit`, `droneTpaRate`, `droneTpaBreakpoint`, `droneAntiGravity` | à l'image suivante (`pid.setGains` = `pidInitConfig` de Betaflight : filtres et intégrateurs gardés) |
| craft | `droneLoopKhz`, `droneItermRelaxCutoff`, `droneGyroLpfHz`, `droneDtermLpfHz` ; `droneDryMassG`, `droneCells`, `droneCapacityMah`, `droneMotorKv` | à la relance ou à la reprise : le vol refait (« save and reboot ») |
| view | `droneCamTilt`, `droneFov` | tout de suite ; au changement de modèle, l'inclinaison prend celle du modèle tant que le joueur n'a pas choisi la sienne (`camTiltTaken` ; 30° pour tous avant le 29 déc. 2026) |

Les filtres réglés sont les passe-bas dynamiques de Betaflight : le minimum réglé, le maximum au double (le rapport des défauts,
250/500 et 75/150), 0 les coupe. **Le châssis** suit des lois d'échelle depuis le 5″ :
- la batterie : masse ∝ éléments × capacité, résistances ∝ éléments / capacité, constante de temps gardée, capacité utile dans la
  part mesurée du nominal (1 208 / 1 300) — **estimé** ;
- la masse totale : la masse sèche plus la batterie ; l'inertie ∝ masse (même géométrie) ; la traînée des rotors ∝ √masse
  (la formule du préréglage) — dérivé ;
- les moteurs : résistance ∝ (1790/KV)², courant à vide ∝ KV/1790 — **estimé** (un autre KV est un autre moteur).
- Ni les hélices ni la géométrie ne se règlent : elles viennent des familles (DS8).

**Le pilote du drone photo (DS7, `src/drone/photo.ts`).** Entre les manches et le contrôleur, à 100 Hz, il lit le drone (sa
position par un GNSS bruité, ±0,5 m à 95 %, ±0,1 m sous 10 m par la vision — à établir pour la vision) et écrit la radio que le
contrôleur vole en **Angle** (limite 45°, lacet linéaire à 150 °/s, boucle à 4 kHz : `photoFcConfig`) :

| Boucle | Loi |
|---|---|
| manches → vitesses | au-delà de la zone morte (5 %), (|s| − 0,05)/0,95 à la puissance 1,7 × la vitesse du mode (J17) ; latérale : sa vitesse propre |
| gaz → vitesse verticale | zone morte 10 %, puissance 1,8 × la montée ou la descente du mode (J18) ; au centre, la hauteur tenue (0,8 m/s par mètre d'écart, 1 m/s au plus) |
| lacet | puissance 2,4 × le lacet du mode (J19) ; au centre, le cap tenu (13 déc. 2026) : pris une fois la rotation sous 5 °/s, 3 s⁻¹ × l'écart (10° demandent 30 °/s), borné par le lacet du mode — **estimé** (un drone photo tient son cap sur sa boussole et son gyro ; le gain n'est pas publié) |
| vitesse → accélération | 2,0 s⁻¹ × l'écart, plus la traînée de la cellule à la vitesse demandée (J6, par anticipation), plus une intégrale (0,35 s⁻², bornée à 10 m/s·s en longueur) qui ne croît qu'à moins de 1,5 m/s de l'écart : le vent ; bornée par g·tan(inclinaison du mode) ; sa variation bornée à 18 m/s³ **en vecteur** (`stepToward`) — bornées sur l'est et le nord à part jusqu'au 13 déc. 2026, une demande latérale tournait avec le cap, le drone piquait puis cabrait (−6…+9°) et, penché, tournait son nez |
| lâché | freine ; sous 0,5 m/s, la place où il s'est arrêté tenue (0,8 m/s par mètre, 2 m/s au plus) |
| ATTI | le manche demande l'inclinaison (30° à fond), ni place tenue ni boucle de vitesse ; la hauteur tenue |

Les boucles ont été **réglées** pour que le jeu vole les lois relevées (J17–J22) ; `tests/dronesim-photo.test.ts` le tient à
leurs bandes ; le même fichier tient le cap à 0,6° près à travers deux travellings latéraux, pour les deux drones, les quatre modes
et trois caps de départ, avec ses témoins (l'ancienne rampe par axe vue, la boucle de cap retirée vue). ⌫ lâche ses tenues —
place, hauteur, cap — (`PhotoPilot.release`) et le dit (« position hold ») ; son mode reste. Il reprend la place où il est à la mise
à jour suivante. DSIM-P le prouve dans tous les ordres depuis DS12.

## 4. Les commandes

- **La barre du haut** (13 déc. 2026, Sam) : le drone piloté, son groupe d'appareil est le sien — son nom celui de son modèle
  (« FPV 5″ freestyle », « Drone photo 720 g »…), ni les puces d'un avion (AP, A/THR, train, NAV) ni celles d'un vaisseau ;
  le menu de l'appareil liste **ses six modèles** : un clic en pilote un autre — `settings.dronePreset` posé, le drone relancé
  avec lui (⇧X : là où il a été posé, désarmé, un pack neuf), dit. **[ · ]** font de même : le modèle suivant ou précédent.
  Avant, la barre gardait le nom et les puces du F-35 (le HUD, caché pour l'OSD, n'était plus dessiné : `flightHud.barNow`
  l'est désormais à chaque image) et son menu les avions et vaisseaux. Prouvé par l'e2e `title-drone` (étapes 3 et 5).
  Par `__bh` et TARS : `__bh.settings.dronePreset = "photo-720"` puis `__bh.drone.relaunch()` ; `set_settings dronePreset`
  puis l'outil `drone` (`relaunch`).
- **Les manches.** Ce sont les entrées de vol du jeu (clavier, profils, tactile), les mêmes que pour tout appareil
  (`radioFromInput`). Roulis à droite +, tangage en avant (nez en bas) +, lacet à droite +. Les gaz vont de 0 à 1, ramenés
  sur [−1, 1].
- **La manette de jeu** (DS3, `input/dronepad.ts`) : ses manches selon le mode 1–4 (`settings.droneStickMode`, « 2 » par défaut),
  une dérive de 5 % ignorée ; ses gaz (`settings.droneThrottle`) : `"centre"` par défaut depuis le 21 déc. 2026 (le manche des gaz
  centré, sa dérive ôtée : le contrôleur en 3D, ci-dessous), `"trigger"` la gâchette droite — relâchée, les gaz reviennent aux
  touches —, `"stick"` le manche comme une radio ; ses boutons (DS13, `DRONE_PAD_BUTTONS`) : A arme, X change de mode, Y relance, B la
  tortue, RB ALT HOLD (`droneSystem`) ; LB la vue suivante sans le spectateur, View ⌫, Menu la pause, L3 la carte, R3 une photo
  (`savePNG`), croix ↑ ↓ l'inclinaison FPV ±5° (`droneCamTilt`, 0–60°) ou la nacelle à 0° / −90° (`__bh.drone.gimbal`), croix ← →
  la portée de la carte (`camera.onDronePadAction`, `main.ts`) ; le tableau est en leçon 1. Le chemin générique
  des manettes est sauté tant que le drone est piloté à la manette (`dronePadOut`), le regard du manche droit compris (`lens.ts` ;
  avant le 11 déc., ce manche tournait aussi la vue de poursuite vers le ciel — vu par l'e2e `drone-pad`, prouvé par
  `tests/dronesim-radio.test.ts` avec son témoin).
- **La radio** (DS3, `input/radio.ts`, `radio-cal.ts`, `radios.ts`) : reconnue par ses identifiants USB (EdgeTX 1209:4f54) ou son
  nom (Safari ne donne que le nom), réservée au drone (`devices.ts` `claimed` ; ni manette ni HOTAS ne la lit). Lue chaque image
  par son profil : celui du joueur (`kerr.radios` dans le navigateur, par modèle), sinon son préréglage (AETR, AUX1 arme 1700–2100,
  AUX2 Angle 900–1300 · Horizon 1300–1700, AUX3 turtle 1700–2100). Ses manches calibrés comme les `rcData` de Betaflight (bas,
  centre, haut appris, inversion), sans zone morte ni courbe : les taux et la zone morte de Betaflight les façonnent
  (`drone/fc/rc.ts`). Ses interrupteurs : une plage en µs par fonction, deux plages d'une même boîte en OU. Branchée, elle remplace
  les manches des autres entrées et possède les interrupteurs qu'elle porte (`DroneRun.radioOwns`). Son assistant :
  `ui/radio-panel.ts` dans l'écran des manettes (`ui/pads-screen.ts`), qui la suspend (`RadioControls.suspended`) tant qu'il est
  ouvert.

- **Le drone photo (DS7)** : ses gaz sont **centrés** — les touches des gaz tenues (une montée ou une descente, rien : la hauteur
  tenue), le manche des gaz de la manette (`DronePadOut.climb`, quel que soit `droneThrottle`), le manche des gaz d'une radio
  autour de son milieu. Sa nacelle : ⇞ / ⇟ (PageUp / PageDown) ou les gâchettes (LT relève, RT baisse), 100 °/s, −90…+60°
  (`DroneRun.gimbalDeg`). F parcourt ses modes ; G (la tortue) est refusé.

**Les touches propres au drone** (DS2e ; ce sont les actions existantes du jeu, car les chiffres 1 à 7 sont les tenues des
vaisseaux) :

| Touche | Action |
|---|---|
| **U** (décollage auto) | Armer ou désarmer. |
| **F** (mode de vol) | Angle → Horizon → Acro. |
| **⇧X** (récupération) | La relance. ⇧ monte aussi les gaz et X les coupe : en vol, un premier ⇧X coupe les gaz, un second dans les 2 s relance (`droneRelaunchKey`). Les autres entrées (roue, manette, `__bh`, TARS, Crew) relancent tout de suite. |
| **Tab** tenu | Sa roue (`ui/dronewheel.ts`) : armer, mode, reposer, modèle, école, courses, caméra et carte, ailleurs, réglages. |
| Écran tactile | Le manche l'incline, les deux boutons le tournent ; le levier règle les gaz, ou monte et descend autour de son milieu en ALT HOLD et sur un drone photo ; trois touches : ARMER, le mode, REPOSER (désarmé). |
| **T** (SAS) | ALT HOLD (DS13) ; refusé sur le tiny whoop, le mode suivant sur un drone photo (RB). |
| **M** (carte) | La carte tactique en plein écran (DS13) ; la carte du vol reste au menu de la barre. |

- **Ce qui est refusé.** Les fonctions des vaisseaux (`jetOnly`) et les autres touches système des avions sont refusées sur le
  drone.
- **⌫** coupe le turtle et ALT HOLD (DSIM-3 ; « altitude hold » dit depuis DS13). Le mode de vol et l'interrupteur d'armement
  restent, car ce sont des choix du pilote. C'est prouvé par `tests/dronesim-api.test.ts` et l'explorateur.

- **Les chocs (DS4, §4.5 du plan).** Une fois par image, `drone/world-colliders.ts` rassemble ce que le drone peut toucher avant
  l'image suivante (sa taille, sa vitesse × l'image, un mètre) : les arbres et les feuilles des bâtiments et ponts de la scène
  (`SceneryContact.solidsNear`), les murs, clôtures et haies (CP5 : `SceneryContact.walls`, `barrier-solids.ts` — chaque tronçon
  dessiné une boîte, entre son pied et son sommet le plus bas), les bâtiments des cellules maillées (`NearMeshes.solidsNear`, par `setNearBuildingsSolids`), en
  formes de `drone/colliders.ts` dans le repère du vol (prisme : un bâtiment ou un tablier, entre son bas et son toit sous le drone ;
  cylindre : un tronc ; ellipsoïde ou cône : un houppier). À chaque pas (8 kHz), cinq sphères — le corps, chaque hélice autour de son
  moyeu — sont testées contre ce jeu seulement : poussées dehors par un ressort et un amortisseur de la matière (béton, bois,
  feuillage ; `MATERIALS`, raideur `COLLIDE_K` 5·10⁵ N/m), tenues par son frottement. Le premier pas d'une hélice dans une forme est
  un choc s'il y entre à 0,5 m/s au moins (`STRIKE_MIN_MS` : un frôlement plus lent n'en est pas un ; les chocs sont comptés par
  matière et ceux de son dessus — un tablier, une branche au-dessus — à part) : au-delà de la vitesse de dégât de la matière, l'hélice est abîmée (`PROP_CHIPPED`, 0,6 de sa poussée et de son couple,
  son balourd ×`DAMAGE_VIB` dans le gyro), au double cassée (0). Un toit ou un tablier sous lui (normale vers le haut) le porte comme
  le sol. Un recouvrement plus profond qu'un pas n'en fait (posé, garé ou repris contre un mur) le remet dehors sans choc
  (`PLACED_DEPTH_M`).
- **Le sol sous son dos (DS4).** Outre ses cinq pieds, le contact du sol a son sommet (`FRAME_ABOVE_M`, la batterie) et le bord de
  chaque hélice (son point le plus bas, à chaque pas : `rimPoints`) ; un bord d'hélice qui frappe le sol s'abîme comme contre un mur.
- **La batterie vide (DS4).** Passé 0 %, la tension des éléments s'effondre jusqu'à 0 V sur `SOC_DEAD` (2 %, estimé) de la capacité :
  avant, un pack « vide » gardait 3,0 V par élément sans fin et faisait encore monter le drone.
- **La tortue** : le contrôleur de vol du jeu (`gameFcConfig`) est celui de Betaflight par défaut, ses atténuateurs de tortue
  allumés comme dans son édition « race pro » (`crashflip_rate` 30 : la puissance baisse au-delà de 150 °/s et se coupe une fois
  retourné) — prouvé, avec son témoin à 0, par `tests/dronesim-collide.test.ts`. `droneSystem("turtle")` (G, B de la manette,
  `__bh.drone.turtle`, TARS) bascule l'interrupteur `crashflip` ; une
  radio qui le porte le possède.
- **Le mode 3D (21 déc. 2026, demande de Sam : « relâchée à 50 %, du vrai zéro ; vers le bas, inverser »).** La `FEATURE_3D` de
  Betaflight (master e1187fde5), sans BOX3D ni `switched_mode3d` : `rc.ts` lit les gaz sur toute la course de la voie ;
  `mixer.ts` (`set3d`, `endpoints3d` : `calculateThrottleAndCurrentMotorEndpoints`) met le milieu ± `3d_deadband_throttle`
  (50 µs) au ralenti dans le sens qu'avaient les moteurs (INVERTED/NORMAL_TO_DEADBAND), au-dessus en avant, en dessous à l'envers
  (les deux moitiés du DShot 3D, `dutyOf3d` ; le mix négatif, `motorOutputMixSign`), les I remis à zéro 250 ms après une
  inversion ; `arming.ts` tient le milieu pour « gaz bas » (`calculateThrottleStatus`, `calculateThrottlePercent` en valeur
  absolue) et refuse le launch control. Choix du jeu, déclaré : ALT HOLD en vol garde les moteurs en avant (son stationnaire est
  sous la zone morte ; Betaflight ne définit pas 3D + maintien d'altitude), et ne lit pas le milieu comme « gaz bas ». La fonction
  est prise désarmé (`FlightController.setFeature3d`, faux armé) quand `drone3dWanted` le veut (`droneThrottle` `"centre"`, une
  manette — la Flypad comprise depuis le 22 déc. —, ni radio, ni drone photo ; la source des gaz d'une manette :
  `input/dronepad.ts padThrottleSource`, la « gâchette » de la Flypad lue comme son manche) ; prise ou quittée, les gaz vont au milieu ou à 0, et la relance les remet au
  milieu (pas en bas : ce serait l'inversion à fond). **L'inversion physique** (`dynamics.ts escSense`) : un ESC ne change de sens
  qu'avec ses rotors presque arrêtés (`REVERSAL_RAD_S`, 30 rad/s) ; avant, il les freine (aucune commande : le freinage actif de
  `motor.ts`, borné par `decelMax`), le drone gardant son ancien sens — la tortue en profite aussi. Prouvé par
  `tests/dronesim-3d.test.ts` (les bornes du mixeur, le passage par le milieu, les I, le roulis inversé, l'armement au milieu, un
  vol qui monte puis s'inverse après freinage, l'OSD — chaque propriété avec son témoin sans 3D) et par DSIM-3D (ci-dessous).
  **Les hélices 3D symétriques** (22 déc. 2026, `settings.droneProps3d`, vrai par défaut) : `SimState.symmetricProps` lève
  `prop.reverse` (à l'envers, toute leur poussée et leur couple), posé par `droneflight.ts` seulement désarmé, jamais pour un
  drone photo. À l'endroit elles sont prises comme celles du cadre (le moindre rendement d'une pale symétrique n'est pas modélisé :
  « à établir »). La tortue en profite aussi. Prouvé par `tests/dronesim-3d.test.ts` (à fond, 53,2 N à l'endroit, 53,3 N à
  l'envers ; témoin : cambrées, 36,3 N) et par DSIM-3D.

## 5. L'OSD et les vues

- **L'OSD.** Il est fait à la manière de Betaflight (`src/ui/drone-osd.ts`) et remplace le HUD de vol tant que le drone est piloté.
  Il montre :
  - le mode ;
  - la tension du pack et par élément, les mAh consommés, les gaz ;
  - la hauteur au-dessus du décollage (son zéro suit le sol tant que le drone est posé et désarmé, puis reste au point
    d'armement, comme l'altitude de Betaflight — DS14), la vitesse sol, le temps armé ;
  - les alertes : « ARMEMENT REFUSÉ » avec le nom du refus, « DÉSARMÉ », « BATTERIE FAIBLE » sous 3,5 V par élément, « ALT HOLD :
    MONTEZ LES GAZ POUR L'ENGAGER » (DS13) ; le mode **ALTH** sous ALT HOLD ;
  - l'horizon artificiel, à l'échelle de la lentille ;
  - **la carte tactique (DS13, `src/ui/drone-map.ts`)** : un disque à droite au milieu (plein écran sur M), toile 2D redessinée
    15 fois par seconde (30 en plein écran) — aucune passe GPU — : les tuiles OpenStreetMap de la console Crew (`crew/draw/tiles.ts`)
    tournées cap en haut et assombries (`night`), la trace (10 points/s de vol au plus, un point seulement après 0,3 m au sol ou 1 m
    de hauteur, 6 000 au plus : `addTracePoint`) colorée par la hauteur sur le décollage (`heightColour`), le départ, les portes
    (`droneRace`, la prochaine en jaune), les drones de la salle (`NetSession.roomDrones`, sur l'ellipsoïde), le nord, la portée
    (`DRONE_MAP_RANGES` 50 m–2 km, `settings.droneMapRange`) ; `settings.droneMap` l'affiche.

  Ses unités sont celles du joueur. **Le drone photo (DS7)** : son mode en lettres (C, N, S, ATTI), sa batterie en %, sa tension,
  sa distance au point de départ (sur l'ellipsoïde), sa vitesse verticale et l'angle de sa nacelle ; son horizon est celui de la
  nacelle, à plat. **Le chemin du retour (DS8)**, pour un drone à GPS (le 7″, les drones photo : `airframe.ts hasGps`) : en bas au
  centre, une flèche tournée vers le point de départ depuis le nez et la distance (mètres sous le kilomètre, puis kilomètres ;
  `homeWay`, lu sur l'ellipsoïde là où est le drone) ; pas de flèche à moins de 2 m. **La course (DS10)** : en bas au centre, au-dessus du chemin du retour (en haut jusqu'au 11 déc. : les messages du pilote la couvraient), le
  tour et son chrono au centième (`raceOsd`), dessous la porte à passer (ou la ligne), le meilleur tour, l'écart du dernier, DÉMO
  quand la démonstration vole ; avant la ligne « VERS LA PORTE DE DÉPART », à la fin « ARRIVÉE » et le dernier tour. **La leçon
  (DS10b)**, à la même place (`lessonOsd`) : « LEÇON 2/5 », dessous ce que l'étape demande et la porte à passer ; à la fin la note.
- **Les vues** ([CAMERA.md](CAMERA.md)).
  - FPV : à la lentille, avec son champ propre, relevée de l'inclinaison réglée (`droneLensPose` ; DS7 : avant, la vue gardait
    les 30° du 5″ quel que soit le réglage, seul `droneLens` le disait).
  - Drone photo : la caméra de la nacelle, à l'horizon (son haut est celui du monde), au cap du nez, à l'angle de la nacelle.
  - Poursuite et orbite : de niveau sur l'horizon du lieu, quelles que soient les figures du drone (DS2d). La poursuite à la taille
    du drone (DS8, `chaseScale`) : les distances du 5″ multipliées par son rayon sur celui du 5″, entre un tiers et trois fois.
  - Passage : à un cinquième des distances.

## 6. Piloter depuis `__bh` et TARS

`__bh.drone` ([BH-API](BH-API.md)) et l'outil TARS `drone` sont les mêmes actions : `state`, `fly`, `arm`, `disarm`, `mode`,
`relaunch`, `radio` (l'état de la radio branchée ; sa calibration reste au pilote, dans l'écran des manettes) ; DS7 : `state().photo`,
`mode` aux modes du drone photo (`slow`, `normal`, `sport`, `atti`), `gimbal` ; DS8 : `state().home` (le chemin du retour d'un drone
à GPS) ; DS10 : `races`, `race(id | null)`, `demo(on?)`, `state().race` ; DS10b : `lessons`, `lesson(id | null)`, `state().lesson` ;
DS13 : `altHold(on?)` (TARS : `althold`), `state().altHold`, `__bh.camera.droneMapData()`. Ils ne touchent jamais les manches (la démonstration
est une fonction du jeu qu'ils allument, comme un bouton). La parité est prouvée par `tests/dronesim-api.test.ts`, avec un témoin.

**Les courses (DS10).** Le juge (`src/drone/race.ts`) : chaque porte un cadre sur l'ellipsoïde WGS84 (son centre à la hauteur du
sol sous elle plus la sienne, son plan en travers de son cap, ses axes l'est, le nord et la verticale de l'ellipsoïde à sa place) ;
passée quand le centre du drone franchit son plan **vers l'avant, dans son cadre** — l'instant lu par interpolation entre les deux
positions de l'image —, franchie hors du cadre (à 12 m au plus) « manquée » et toujours à passer ; les portes dans l'ordre, la
porte 0 ligne de départ et d'arrivée ; les tours ; le chrono au centième (`raceTime`). Les circuits (`src/drone/courses.ts`) :
tracés dans un repère plat (le long d'un cap, en travers à droite), posés en latitude et longitude une fois ; leur temps de
référence (26 s au Bourget, 21 s au Champ-de-Mars) **estimé** — un pilote à 12 m/s de moyenne. Les portes et le fantôme sont
dessinés par la passe de l'appareil (`gate-model.ts`, [GRAPHICS-PIPELINE](GRAPHICS-PIPELINE.md)) ; les portes sont des solides
du drone (deux poteaux, deux barres : `gateColliders`), attachés au vol en cours. Le fantôme : la pose du drone 30 fois par seconde
pendant le tour (place relative au centre de la porte de départ, axes en quaternion ; 3 cm d'écart au plus entre deux
échantillons à 30 m/s dans un virage de 5 m), le plus rapide gardé (`kerr.droneGhost.<circuit>`), le classement
(`kerr.droneRaces`). La démonstration (`src/drone/racepilot.ts`) : en Angle, la vitesse voulue vers un point devant la porte
(d'autant plus loin qu'on arrive de biais), plus lente avant un virage serré, l'inclinaison qui y mène, le nez vers où il va, les
gaz tenant la hauteur ; l'inclinaison demandée par le manche dont la consigne d'Angle de Betaflight est cet angle (les courbes du
contrôleur inversées : n'importe quels rates la volent). Ses lois sont des fonctions pures, testées à leurs bornes :
`cruiseSpeed` (45 % de la vitesse à la porte avant un demi-tour, 3 m/s au plus derrière son plan), `isLow` (sous 1 m, ou une
descente qui l'y mènerait en 0,6 s), `levelAccel` (inclinaison plafonnée), `climbWant` (+2,5 / −1,5 m/s, −0,8 à moins de 3 m du
sol), `verticalAccel`, `yawRateFor` (±240 °/s), `hoverStep` et `throttleFor`. Avant d'être armé, elle baisse les gaz quoi que les
touches aient laissé ; rendue sans avoir armé, elle laisse les gaz du pilote tels quels.

**Les preuves du drone dans le jeu.**

- **L'explorateur** `tests/verify/drone-explore.test.ts` mène le vrai contrôleur à travers toutes les suites des entrées du
  pilote, jusqu'à la profondeur 5. Ces entrées sont :
  - la prise, le choix de l'appareil ;
  - les touches U et F, ⌫, `__bh.drone`, les membres `__bh.camera.drone*`, TARS ;
  - les gaz, la touche W, l'interrupteur turtle, le temps.

  Il les juge par les invariants DSIM-1 (borné), 2 (armement), 3 (⌫), 4 (la machine `drone-craft`), 5 (isolement), M (modes) et
  R (relance), et rejoue aussi des chemins plus profonds. **DSIM-H (DS13)** : l'interrupteur ALT HOLD (T, RB, `__bh`, TARS) est
  une entrée de l'alphabet ; ALT HOLD ne vole qu'armé, interrupteur mis, baromètre lu, gaz montés depuis l'armement, et en Angle ;
  l'interrupteur basculé dit ce qu'il est ; ⌫ le coupe et le dit (DSIM-3). **DSIM-RACE (DS10)** : ses propres entrées (les circuits, quitter, la
  démonstration, un manche, ⌫, ⇧X, le jet) jugées par RACE:BOUND, PARITY, DEMO, RELAUNCH, ISOLATION, et un chemin profond jusqu'à
  l'arrivée des trois tours. **DSIM-LESSON (DS10b)** : les leçons (une, celle de TARS, le défi, quitter, une course, ⇧X, le
  jet) jugées par LESSON:BOUND (l'étape dans ses étapes, la note seulement à la fin, 0…100, somme de ses parts), PARITY,
  RELAUNCH et ISOLATION (pas de leçon sans le drone ; un parcours de leçon seulement avec sa leçon ; jamais une leçon et une course).
  **DSIM-7:NET (DS11)** : à chaque état, ce que la salle reçoit du drone (`droneNet`, `netOwnState`) : rien tant qu'il n'est pas
  piloté ; piloté, sa place celle du drone (à 5 cm près, pas celle du jet d'où il a été pris), armé comme son contrôleur, son
  châssis le sien, ses moteurs et ses hélices ceux de son vol, dans les bornes du fil, et relu du fil comme un drone. Il a vu la
  moyenne signée du propwash (négative la moitié du temps) avant qu'elle ne parte. **DSIM-3D:REVERSIBLE (21 déc. 2026)** : les
  entrées d'une manette en « centre » (manche lâché, poussé, tiré ; manette partie ; le réglage changé ; armer, ⇧X, ⌫, le temps),
  le réglage des hélices, profondeur 4 (115 états, 620 transitions, 77 s
  sur le M1 Max le 22 déc.) : le contrôleur en 3D exactement quand le jeu le veut une fois désarmé, jamais changé
  armé ; armé en 3D seulement manche au milieu ; moteurs inversés seulement en 3D ou en tortue, jamais une poussée contre le sens
  de ses rotors ; relancé ou repris en 3D, les gaz au milieu ; l'OSD dit « 3D » exactement quand il vole en 3D ; les hélices symétriques comme le réglage une fois
  désarmé, jamais changées armé. Il a trouvé un
  défaut : la relance laissait la dernière poussée (inversée) des rotors sous des ESC remis en avant — `flight.ts place` l'efface.
- **Le domaine de mutation `race`** (DS10) prouve ces preuves des courses ; **le domaine `lesson`** (DS10b) celles des leçons ;
  **le domaine `dronenet`** (DS11) celles du réseau : le bloc du fil, sa lecture entre deux échantillons, ce que le drone envoie,
  le modèle et la voix du drone d'un autre, la course de salle (parcours, couloirs, résultats confirmés), la carte Crew.
- **La salle (DS11)** : `__bh.net.match.start("drone", id)` lance une course de drones (le mode `"drone"` de `game/match.ts`,
  `droneCourseOf`, `droneLane`, `confirmDroneResult`) ; `__bh.camera.droneNet()` rend ce que la salle reçoit (son châssis, ses moteurs
  sur leur stationnaire, ses hélices, son propwash, armé, ses manches) ; l'échantillon de 104 octets porte la sorte `drone` (6) et
  ce bloc à la place des gouvernes d'un avion (`net/proto.ts` `DroneVisual`, le drapeau `F_ARMED`) ; la console Crew lit le bloc
  `drone` des instruments (`net/instruments.ts` `InstrumentDrone`, `crew/draw/drone.ts`).
- **Le domaine de mutation `drone`** vérifie que ces preuves voient les défauts plausibles.
- **La machine de l'armement**, boucle par boucle (`drone-arming`), est prouvée par `tests/dronesim-machine.test.ts`.
- **Le graphe Simulation & Systèmes (DS12)** : `src/sim/graph/current.ts` porte le drone en quatre machines, chacune avec ce
  qui la prouve dans l'explorateur. `dr-fpv-craft` : ⌫ par DSIM-3, le drone garé quand on en change et jamais commandé depuis un
  autre appareil par DSIM-5. `dr-photo-holds` : ⌫ coupe ses tenues de place et de hauteur et le dit, par DSIM-P. `dr-race-lesson` :
  ⌫ coupe la démonstration (la course continue) ; DSIM-RACE et DSIM-LESSON prouvent l'isolement. `dr-room` : rien n'est envoyé
  d'un drone qui n'est pas piloté (DSIM-7). `bun test tests/sim-graph.test.ts` exige que chaque preuve nommée existe.

## 7. Limites (10 déc. 2026)

- **ALT HOLD (DS13, 11 déc.)** : la loi et ses nombres sont ceux de Betaflight ; son baromètre (bruit, dérive, filtre) est
  **estimé** et non comparé à un journal réel ; ses gains ne sont pas des réglages du jeu (ceux de Betaflight par défaut) ; pas de
  tenue de position (GPS) ni de POS HOLD ; une radio garde son manche de gaz (pas de traduction centrée). La carte tactique a
  besoin d'internet (tuiles OSM ; hors ligne, un fond sombre et la trace seule). La photo de R3 est l'export PNG du jeu (un
  téléchargement du navigateur), non pressée par l'e2e `drone-pad` (qui vole le reste de la manette, ALT HOLD et la carte : run
  `20261211-174426`, 30 contrôles).

- **Six châssis offerts** depuis DS8 : le 5″, le tiny whoop, le cinewhoop, le 7″ et les deux drones photo. Pas de retour
  automatique (GPS Rescue) sur le 7″ : son OSD montre le chemin, le pilote rentre.
- **Le whoop armé gaz à zéro tourne à peine** (7 tr/min) : son courant à vide effectif (1,21 A, DS8) est compté comme un
  frottement à l'arrêt ; un vrai whoop tourne au ralenti (« dynamic idle »). À reprendre (le courant à vide physique en frottement,
  la perte du banc en courant électrique).
- **Le son (DS9)** : ses niveaux et ses timbres sont des estimations (pas d'enregistrement de ces drones) ; pas de réverbération
  des bâtiments, pas d'effet de sol sur le son ; l'écoute A/B par Sam reste à faire.
- **Le drone photo (DS7, 11 déc.)** : ses boucles sont réglées sur les vols de Sam, pas tirées de son firmware ; le 250 g reprend
  les formes de courbes du 720 g (**estimé**) ; pas d'évitement d'obstacles, pas de limites d'altitude ni de zones (GEO), pas de
  vol programmé (DS-S3) ni de retour automatique (DS-S10) ; la nacelle n'a ni roulis réglable ni lacet propre (elle suit le nez) ;
  son coût par image n'est pas mesuré. Les hélices sont celles d'un banc de substitution (CT installé peut-être 25–30 % plus bas).
- **Son coût par image à Paris (DS12, mesuré le 11 déc., e2e `drone-journey`)** : `droneStep` 0,7–0,8 ms médiane sur kerr-mini
  (objectif ≤ 1 ms : tenu), 0,5 ms pour le drone photo (Angle à 4 kHz). Sur le M1 Max, 1,6–2,0 ms, mais mesurés sur un Mac qui
  n'était pas au repos : à refaire avant de juger l'objectif de 0,5 ms (au Bourget, 0,4–0,6 ms).
- **Le relief révisé sous lui (DS12)** : posé avant que son sol soit connu, il attend sur place (son contrôleur tourne, rien ne
  bouge) puis s'y pose ; posé, il suit une révision du relief vers le haut ou vers le bas ; en l'air, un sol remonté à travers lui
  le pose dessus (`DroneFlight.followGround`). Avant le 11 déc., le ressort du contact le projetait et cassait ses hélices.
- **Offert dans le choix de l'appareil** (Paramètres, `set_craft`), mais hors de `VESSEL_IDS` : la liste des appareils qui restent
  dans la flotte, en roue libre, amarrés, sur la carte et dans la sauvegarde. Il n'est donc ni dans la roue des vaisseaux, ni dans
  le cycle `[` `]`, ni sur la carte, ni dans les sauvegardes de flotte.
- **Quitté pour un autre appareil, il est garé** (DS2f). Il est désarmé à l'instant et posé au repos sur le sol sous lui,
  ses moteurs arrêtés, car personne ne tient ses manches. Sa batterie, son chronomètre et son point de décollage restent. Repris à moins de 20 km de la
  caméra (`DRONE_KEEP_M`), on le retrouve là où il est ; plus loin, il est reposé devant la caméra. **Garé, il n'est pas dessiné**
  tant qu'un autre appareil est piloté.
- **La radiocommande (DS3)** : vérifiée avec une radio EdgeTX simulée (l'e2e `drone-radio`), **jamais avec une vraie radio** (Sam
  n'en a pas : la manette Xbox est l'entrée de son essai, volée par l'e2e `drone-pad` ; l'essai de Sam reste à faire). Safari n'est pas vérifié (une régression de 2024 ignorait certains joysticks). Pas de bip de
  la radio ni du drone (beeper) simulé. Une seule radio lue à la fois (la première branchée).
- **Les collisions (DS4)** : arbres, bâtiments (de la scène et des cellules maillées), tabliers de ponts, murs, clôtures et haies (CP5,
  dans la portée du décor : 900 m à 2,6 km du centre de la scène) ; **pas** les objets SIG, les
  autres appareils, l'eau (le drone se pose sur la surface d'une rivière comme sur le sol : pas de noyade), les intérieurs. Les
  matières, raideurs, seuils de dégât, le sommet du châssis et l'effondrement de la batterie sont **estimés** (à établir sur des vols
  filmés et des courbes de décharge). Le toit d'un bâtiment est lu sous le drone une fois par image.
- **Le coût du vol** (contrôleur et physique à 8 kHz, dans la page) a été mesuré par l'e2e `drone-flight` le 10 déc. : 0,4 à 0,6 ms
  par image en médiane sur le M1 Max, 0,5 ms (1,2 ms au 95ᵉ centile) sur kerr-mini. **Le coût GPU de son modèle n'est pas mesuré.**
- **La vitesse au-delà de 9 m/s est une estimation.** La traînée linéaire des rotors (0,4 s⁻¹) a été identifiée sous 9 m/s, et la
  traînée de la cellule n'est pas publiée pour un 5″ ([CONSTANTES](analyse-drone-sim/CONSTANTES-5POUCES-2026-12-10.md) A11, A16).
- **Les réglages (DS6, 11 déc.)** : les filtres réglables sont les passe-bas dynamiques seulement (pas les notchs, ni les filtres
  RPM) ; les hélices et la géométrie ne se règlent pas (familles, DS8) ; les lois d'échelle de la batterie et des moteurs sont
  estimées ; l'inclinaison de la caméra ne tourne pas la caméra du modèle 3D (seulement la vue FPV, depuis DS7).
- **L'air (DS5, 11 déc.)** : seule la **poussée** de chaque hélice est modulée, pas son couple ; **pas** d'effet de plafond, **pas**
  de dessous du vent des obstacles (le vent traverse les bâtiments), **pas** de portance de translation au-delà de la poussée
  statique (DS7 : l'écoulement de Glauert rend la poussée perdue, sans en ajouter) ; la turbulence est tirée au
  centre du drone, pas par hélice, et le vent du jeu suppose au moins 5 m/s de vitesse air (Dryden) ; l'effacement de l'effet de
  sol par la vitesse, son extension de 5R à 10R, le retard de l'anneau et la forme du propwash sont **estimés**. Le propwash est
  vérifié dans les vitesses angulaires sous le contrôleur (×65 en descente à 8 m/s par rapport au stationnaire), **pas** contre un
  journal blackbox réel de descente.
- **Pas de voix d'avion sur le drone.** Les hauteurs radio, les alarmes et Houston se taisent ; TARS commente encore son vrai
  décollage.
- **En salle (DS11, 11 déc.)** : le drone d'un autre n'a pas de collision avec le vôtre (ils se traversent), et ses hélices
  ne tournent pas sur son modèle (le disque flou est le même à tout régime) : seuls le son et la console disent ses moteurs. La
  nacelle d'un drone photo n'est pas envoyée. Une seule voix de drone des autres à la fois : le plus proche qui tourne, à moins de
  300 m. Une page qui ne connaît pas encore le drone refuse ses échantillons (il n'y est pas dessiné). Les temps de course sont
  confirmés par leur cohérence (tours, somme), **pas** rejoués : une page modifiée pourrait annoncer un faux temps cohérent.
