# Les manettes et les HOTAS

Le jeu lit tous les périphériques branchés en même temps : une manette Xbox ou PlayStation, un manche, une manette des gaz, un palonnier, souvent sur trois prises USB. Chaque axe et chaque bouton peut être affecté à une commande. Les réglages sont gardés dans le navigateur, par modèle de périphérique. Plan : [`PLAN-HOTAS.md`](PLAN-HOTAS.md) (M7, H1–H6) ; la manette du F-35 : [`progress/aviation/MANETTE.md`](progress/aviation/MANETTE.md).

## Les fichiers

| Fichier | Rôle |
|---|---|
| `src/input/axes.ts` | pur : le modèle d'un périphérique d'après son identifiant ; la mise en forme d'un axe (calibration, inversion, zone morte, courbe) ; le levier absolu et son cran ; un chapeau lu comme un axe ; les affectations lues sur tous les périphériques ; les fronts des boutons ; la détection |
| `src/input/devices.ts` | les instantanés des périphériques, les profils du joueur (`kerr.pads`), `PadControls` : la lecture de chaque image, les périphériques réclamés |
| `src/input/profiles.ts` | les profils connus (douze modèles), le profil générique d'un appareil de vol inconnu, le modèle de la manette standard |
| `src/input/haptics.ts` | les vibrations : le fond continu (`hapticMix`), les impulsions, l'envoi à chaque périphérique qui sait vibrer |
| `src/input/jetpad.ts` | pur : la disposition d'une manette standard pour les avions — de chasseur pour le F-35 (sticks, tête, zoom, palonnier, appuis brefs et longs), d'avion de ligne pour l'A320 (audit FX-07) |
| `src/input/mappad.ts` | pur : la manette sur la carte en grand — le stick droit, la croix, A, B, X et Y à la carte, le reste à l'appareil qui continue de voler ([MAP.md](MAP.md)) |
| `src/ui/pads-screen.ts` | l'écran « Manettes et HOTAS » : les périphériques en direct, l'affectation par détection, les réglages des axes, la calibration |
| `src/gamepad.ts` | la manette standard (son mapping intégré : le vol, la caméra, les menus) ; elle laisse aux profils les périphériques réclamés ; elle liste aussi la manette WebHID et le Flypad (ci-dessous) |
| `src/input/flypad.ts` | la Parrot Flypad lue par le réseau depuis Flypad Studio : son lien WebSocket (relancé de 0,25 à 4 s), sa manette virtuelle au mapping standard, ses appuis brefs tenus 60 ms |
| `src/controller/piloting.ts` | `pilotInput` : le clavier, le tactile, la manette et les profils additionnés ; la reprise du levier |

## Le chemin d'une entrée

```
navigator.getGamepads() ─ snapshotDevices ─┬─ profil du joueur (par modèle) ─┐
                                           ├─ profil connu (identifiants)   ─┼→ readCommands → axes, actions, touches tenues
                                           └─ profil générique (par le nom) ─┘
axes ────────────→ pilotInput : tangage, roulis, lacet, translations RCS, regard ; le levier → les gaz (reprise)
actions (fronts) → onPadKeyAction → la même action que la touche du clavier (keymap.ts)
touches tenues ──→ ajoutées à celles du clavier
freins aux pieds → motion.ts (ajoutés au freinage de l'arrêt)

manette standard, F-35 piloté (non réclamée) → JetPad.step (lens.ts) → commandes de vol, tête, zoom ; ses actions → onJetPadAction
```

- **Le modèle** : Chrome donne « Nom (Vendor: 044f Product: b10a) », Firefox « 044f-b10a-Nom », Safari le nom seul. Le modèle est `fournisseur:produit` (ou le nom). Le profil du joueur est gardé sous ce modèle.
- **Réclamé** : un périphérique sans mapping standard qui a un profil n'est plus lu comme une manette par `gamepad.ts`. Auparavant, un HOTAS était lu comme une manette, avec ses axes affectés au hasard. La manette standard n'est jamais réclamée (elle garde sa caméra et ses menus). Si le joueur lui crée un profil, ce profil pilote le vol à la place du mapping intégré.
- **Plusieurs sources sur une commande** (la torsion du manche et le palonnier, par exemple) : leurs valeurs s'additionnent, puis sont bornées.

## La Parrot Flypad (Flypad Studio)

La Flypad est une manette Bluetooth LE que le navigateur ne sait pas lire. L'app macOS **Flypad Studio** de Sam
(`~/Documents/DEV/physicIA/flypad-studio`) la lit et la partage sur le réseau local : `ws://HÔTE:4747/ws`, un état JSON par trame
(≈ 16 par seconde, la cadence de la manette), ses deux manches dans [−1, 1] (y vers le haut, sa calibration appliquée), ses neuf
boutons, les appuis de la trame, son lien, sa batterie (protocole 1, son README).

- **L'activer** : Paramètres → Commandes → « Manettes réseau » → *Parrot Flypad (Flypad Studio)* (`settings.flypad`, éteint par
  défaut : une connexion tentée sur chaque page échouerait pour tout le monde). Adresse : `ws://localhost:4747/ws`, ou celle donnée
  par `__bh.flypad.connect(url)` (gardée dans le navigateur, `kerr.flypad.url`, comme le profil d'une radio).
- **Sa disposition** sur le mapping standard : manche gauche → axes 0, 1 ; manche droit → 2, 3 ; A → A, B → B, 1 → X, 2 → Y, L1 → LB,
  R1 → RB, L2 → LT, R2 → RT (des boutons : 0 ou 1), Start → Menu. Ni croix, ni View, ni clic des manches.
- **Partout dans le jeu** : `gamepad.ts` la liste avec les manettes du navigateur ; reliée, elle est **lue en premier** (le joueur
  l'a choisie : une manette Xbox restée allumée à côté prenait sa place). Les avions, les vaisseaux, les menus et le drone la lisent
  comme une manette Xbox.
- **Sur le drone**, ses gaz sont son **manche gauche** (L2 / R2 n'ont pas de course) : au centre, la moitié des gaz — avec ALT HOLD
  (R1), la hauteur tenue.
- **Son état** : une annonce quand elle se connecte, quand Flypad Studio perd la manette, quand le serveur ne répond plus ;
  `__bh.flypad.state()` (`status` : `off`, `connecting`, `server`, `connected` ; `link`, `battery`, `states`, `axes`, `pressed`).
- **Preuves** : `tests/flypad.test.ts` (un faux Flypad Studio en WebSocket Bun : le protocole, la disposition, les appuis brefs, la
  manette perdue, trop vieille, le serveur perdu et retrouvé, la préférence sur une Xbox et son témoin) ; l'e2e `flypad` (le vrai
  Flypad Studio de Sam lu en direct, puis un faux qui fait voler le drone).

## Un axe

- **La calibration** : l'étendue apprise (bouger chaque axe jusqu'à ses butées), ramenée à −1…+1.
- **L'inversion**, puis **la zone morte** (8 % par défaut, 12 % pour une torsion).
- **La courbe** : x·(1 − c) + x³·c. La pleine course est conservée ; c = 0,35 par défaut.
- **Un demi-axe** : un seul côté d'un axe (un manche poussé d'un côté seulement).
- **Un chapeau** : ses huit positions, lues comme deux axes (le regard).

## La manette des gaz

- **Absolue** : la position du levier donne les gaz, de 0 à 100 %. Un cran de 4 % au ralenti garantit 0 % en butée basse. Les touches et les gâchettes de la manette Xbox restent incrémentales.
- **La reprise, comme un fader de table de mixage** : si les touches (ou le branchement) ont laissé les gaz ailleurs que sur le levier, celui-ci ne les reprend qu'en passant par leur valeur. Sans cela, au premier mouvement, les gaz sautaient de 30 % à plein.
- **En pilote automatique** (rentrée, approche), les gaz sont ceux de l'ordinateur. En mode assisté, le directeur indique sa poussée et le pilote la règle au levier.
- **Avec le F-35** : le levier bougé coupe l'auto-manette (les gaz repris par une autre main). La postcombustion
  s'allume par son action (⇧Z, ou un bouton qui lui est affecté) et met les gaz à fond ; ramener le levier sous
  95 % l'éteint, comme on sort du cran de postcombustion.

## Le F-35 à la manette (Xbox 360, Xbox, PlayStation)

Dès qu'on pilote le F-35 avec une manette au mapping standard, elle prend une disposition de chasseur
(`src/input/jetpad.ts`). Elle s'applique quand on pilote le F-35 — ni dans la vue libre, ni à pied, ni en spectateur. Un profil du joueur
pour cette manette (« personnalisée » dans l'écran des manettes) garde la priorité.

| Commande | Effet |
|---|---|
| Stick gauche | tangage (tiré : cabrer) et roulis |
| Stick droit | la tête : on regarde où il pointe (150° à droite et à gauche, 80° en haut, 45° en bas) ; lâché, elle revient droit devant |
| R3 (maintenu) | le zoom : le champ divisé par 2,5 ; relâché, le champ d'avant |
| RT · LT | plus · moins de gaz (incrémental) |
| LB · RB | palonnier gauche · droite |
| LB + RB maintenus | le curseur de désignation (TDC) : le stick droit le déplace (la tête reste), A désigne dessous au lieu du canon — voir plus bas |
| L3 | la postcombustion |
| A (maintenu) | le canon |
| B | tirer l'arme choisie (hors combat : acquitter l'alarme) — la touche Entrée |
| X | l'arme suivante |
| Y | appui bref : verrouiller la cible suivante (en combat, sinon la piste radar suivante) · maintenu : l'interception |
| Croix | ▲ train · ▼ volets · ◀ leurres · ▶ aérofrein |
| View | appui bref : la vue suivante · maintenu : la tête verrouillée sur la cible (comme ⇧L) |
| Menu | appui bref : les tenues du pilote automatique (altitude et cap) · maintenu : la pause (les réglages y sont) |

- **La tête est un ressort** : elle suit le stick droit, adoucie sur 0,09 s (la course un peu plus forte au bord
  du stick), et revient à zéro dès qu'il est lâché.
- **Le zoom suit R3** en douceur (0,12 s).
- **Le palonnier monte et descend en rampe** : plein en 0,25 s, au lieu de cogner d'un coup.
- **Appui bref ou long** (Y, View, Menu) : 0,4 s les sépare ; un seul des deux est déclenché.
- **Le verrouillage** donne une vibration brève.
- L'aide des commandes (?) a sa section « The F-35 on a controller ».

![Le stick droit poussé à droite : la tête tournée, le cockpit vu par-dessus l'épaule](progress/aviation/pad-head.jpg)

## L'A320 à la manette

Depuis le 13 novembre 2026 (audit FX-07), l'A320 a sa disposition, la même manette (`src/input/jetpad.ts`, `"airliner"`) :
les sticks, les gâchettes, le palonnier, la tête et le zoom comme au F-35 ; ni canon, ni arme, ni verrouillage, ni curseur. Avant,
il prenait la disposition générique, celle d'un vaisseau : le stick gauche en tangage et **lacet** (pas de roulis), les gâchettes
hautes en roulis, X et Y les maintiens prograde et rétrograde que le clavier refuse à un avion. Les boutons passent par les
actions du clavier et leurs gardes (les inverseurs au sol seulement, l'AP par le FCU de l'A320).

| Commande | Effet |
|---|---|
| Stick gauche · stick droit · R3 | tangage et roulis · la tête · le zoom (comme au F-35) |
| RT · LT | les manettes de poussée plus · moins (incrémental) |
| LB · RB | palonnier gauche · droite (ensemble : rien de plus — pas de curseur) |
| A | A/THR (l'auto-poussée) |
| B | acquitter l'alarme |
| X | l'autofreinage, à tour de rôle : arrêt, LO, MED, MAX (MAX au sol, pour le décollage interrompu) |
| Y | le repoussage (au sol) |
| L3 | les inverseurs de poussée (au sol) |
| Croix | ▲ train · ▼ volets (un cran) · ▶ aérofreins |
| View | la vue suivante |
| Menu | appui bref : l'AP (AP1) · maintenu : la pause (les réglages y sont) |

## Le curseur de désignation (TDC)

Sans souris, on désigne une piste avec le **curseur de désignation** (PLAN-RADAR-AAA, constat 29 ; `src/input/tdc.ts`,
`src/controller/tdc.ts`).

- **On le maintient** : les deux gâchettes hautes de la manette du F-35 ensemble ; ou la commande maintenue
  **« Curseur de désignation (TDC, maintenu) »** donnée à un bouton du HOTAS dans l'écran des manettes (au clavier :
  F15 par défaut, à changer dans les touches — aucune touche libre en vol, ni en AZERTY ni en QWERTY).
- **Où il se pose** : en vol avec un radar (le F-35, le Ranger), sur le scope radar du HUD ; dans le cockpit du F-35, sur
  la page du PCD au centre de la vue (la tête tournée vers elle). Lâché, il disparaît ; repris, il revient où on l'a
  laissé sur cet écran.
- **On le déplace** : le stick droit de la manette (la tête ne bouge plus), le mini-manche d'une manette des gaz (les
  axes de translation RCS), un chapeau affecté au regard, ou les flèches.
- **On désigne** : A sur la manette, ou l'action **« Désigner sous le curseur (TDC) »** (F14, ou la détente du HOTAS).
  Comme un clic : une piste sélectionnée, une seconde fois verrouillée ; sur le PCD, ce qu'un toucher ferait là.

## Les profils connus

| Modèle | Ce qui est affecté |
|---|---|
| Thrustmaster T.16000M, T.Flight HOTAS, Warthog (manche) ; Saitek/Logitech X52, X56 (manche) ; Logitech Extreme 3D Pro ; VKB Gladiator | le roulis, le tangage (manche tiré : nez haut), la torsion en lacet ; le SAS au bouton du pouce ; le levier intégré s'il y en a un |
| Thrustmaster TWCS, Warthog (manette) ; X56 (manette) | le levier (absolu), le culbuteur en lacet, le mini-manche en translations RCS |
| Thrustmaster TFRP, T-Rudder ; Saitek/Logitech Pro Flight | les freins aux pieds, le lacet |
| un appareil de vol inconnu (nommé manche, manette des gaz, palonnier…) | un profil générique, d'après ses axes |

L'ordre des axes varie selon le navigateur et le système. Ces profils sont donc un point de départ : la détection les corrige.

## L'écran « Manettes et HOTAS »

Il s'ouvre depuis l'écran des commandes. On y trouve :

- **Les périphériques en direct** : chacun avec son nom, son modèle, son profil (connu, générique, le mien, ou le mapping intégré d'une manette standard), ses axes en barres et ses boutons allumés.
- **Les affectations** : un clic sur la source d'une commande, puis on bouge l'axe ou on presse le bouton. Le plus grand mouvement l'emporte. Un manche bougé d'un seul côté donne un demi-axe, un levier l'axe entier.
- **Les réglages de chaque axe** : l'inversion, la zone morte et la courbe, avec la réponse tracée.
- **Les actions** : ajouter une commande (un axe, une action du clavier, une touche tenue), calibrer, revenir au profil d'origine. Une manette standard peut être « personnalisée » à partir de son mapping intégré.

Toute modification fait du profil celui du joueur, gardé pour ce modèle. **Rien n'est piloté tant que l'écran est ouvert** : un bouton pressé pour l'affecter ne déclenche pas son action.

Un bouton peut recevoir n'importe quelle action du clavier, celles du F-35 comprises : la postcombustion, les
tenues du pilote automatique, NAV, le STOVL, l'arme suivante, les leurres, la tête verrouillée (⇧L), ou la roue
des ordres de la patrouille (son action « orders », sur F13 par défaut).

## Les vibrations

- **Le fond continu**, renouvelé toutes les 100 ms : la poussée (léger, aigu), le plasma de la rentrée (lourd), le roulage (il grandit avec la vitesse).
- **Les impulsions**, par-dessus : chaque roue qui touche, les joints de la piste, un bang, les secousses transsoniques, l'amarrage et la séparation, un crash.
- **L'envoi** : `dual-rumble` (Chrome, Safari), `pulse` (Firefox), à tous les périphériques qui savent vibrer.
- **Le réglage** « Vibrations des manettes » va de 0 (aucune) à 1 (0,6 par défaut). Les vibrations sont calculées par le directeur du son, mais restent sensibles même le son coupé.

## Les tests

- **Unitaires** : `tests/hotas-axes.test.ts`, `tests/hotas-profiles.test.ts`, `tests/hotas-haptics.test.ts`,
  `tests/jetpad.test.ts` (les sticks et les gâchettes, la rampe du palonnier, la tête et son retour, le zoom,
  chaque bouton une seule action même maintenu, Y et Menu brefs ou longs, le canon tenu).
- **e2e** `tests/e2e/jetpad.e2e.test.ts`, une manette simulée dans la page : RT pousse les gaz, le stick gauche
  incline l'avion, le stick droit tourne la tête puis la rend, R3 zoome, la croix sort et rentre le train, et en
  combat au canon Y verrouille, A tire.
- **e2e** `tests/e2e/hotas.e2e.test.ts`, avec un HOTAS en trois pièces simulé dans la page :
  - la réclamation ;
  - le manche et la reprise du levier ;
  - un bouton sur le SAS ;
  - les freins aux pieds ;
  - les profils connus ;
  - l'écran par de vrais clics ;
  - les vibrations.
- **e2e** `tests/e2e/hotas-flight.e2e.test.ts`, un vol entier au HOTAS simulé, à 25 km d'Edwards :
  - le levier pris au ralenti, puis réglé pour tenir 200 m/s ;
  - une montée de 15 s et un tour complet incliné à 35°, au manche ;
  - l'approche en mode assisté : le directeur suivi au manche, le levier là où il le demande ;
  - attendu : posé sur la piste, sans remise des gaz.

Pour simuler des périphériques dans une page, remplacez `navigator.getGamepads` (voir le `FAKE` des e2e) : chaque objet a `id`, `mapping: ""`, `axes`, `buttons` et, pour les vibrations, `vibrationActuator`.
