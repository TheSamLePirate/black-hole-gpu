# Défauts du jeu relevés en écrivant les guides

Relevés les 28 et 29 décembre 2026 par les rédacteurs des guides de pilotage (`docs/guides/`), en lisant le code et en regardant les captures. **Rien n'est
corrigé ici.** Les guides décrivent ce que le jeu fait aujourd'hui : corriger un défaut demande de relire la page nommée en dernière colonne. Les lignes de code sont celles de
`7ab8338ef`, à quelques lignes près.

Preuve : **code** = lu dans le code ; **relu** = relu une seconde fois pour ce tableau ; **essayé** = le vrai code du jeu exécuté hors navigateur ; **vu** = visible sur une capture.

## Le plus gênant d'abord : un joueur est bloqué ou trompé

| n° | Où | Ce qu'on attend | Ce qu'on a | Preuve | Page |
|---|---|---|---|---|---|
| 1 | A320, poignée du frein de parc (`src/a320/deckctl.ts:134`) | Un clic ou la molette la serre, un autre la lâche | Elle serre, elle ne lâche jamais ; seule la roue le fait | essayé | a320 |
| 2 | Hélicoptères, flotteurs (`src/ui/keyhints.ts`, `src/ui/heliwheel.ts:265`) | La touche annoncée les arme | L'aide et la roue disent B, qui répond « Pas sur l'hélicoptère » ; la vraie touche est Maj+P | code | h145, ec130 |
| 3 | Mission « 6 · La fronde » (`src/game/spacemissions.ts`, `c6-slingshot`) | Elle se réussit avec le moteur Équipage | Le vaisseau tombe dans le trou noir en 43 h et la mission 7 reste fermée ; avec le moteur Cinéma, elle réussit | essayé | endurance |
| 4 | Mission « décoller, circulariser, se reposer » (`src/game/missions.ts:78`, `:83`) | La touche de l'atterrissage automatique : F7 | Elle dit G, qui est le train | relu | ranger |
| 5 | A320, pupitre Assisté Visuel : FD, LOC, APPR (`src/ui/visual-assist.ts:198` à `:202`) | Les boutons engagent les directeurs et l'approche | Rien : ils envoient `FD`, `LOC`, `APPR`, le poste attend `FD1`, `LOCButton`, `APPRButton` (`src/a320/deckgame.ts:92`) | relu | a320 |
| 6 | Stationnaire (8) réengagé après un déplacement, et protection du sol (`src/controller/lowthrust.ts:534`, `ourAnchor`) | Le vaisseau tient là où il est | Il repart à son premier point : engagé à 296 m, réengagé à 221 m, il remonte à 296 m | essayé | lander |
| 7 | Combat « Chasse aux drones » (`src/game/scenarios.ts:82`) | La touche du canon : Espace | Le texte dit Ctrl | relu | f35 |
| 8 | Drone, tactile (`src/ui/touchflight.ts`, `thrInput`) | Le levier fait monter et descendre ; des boutons arment et changent de mode | Sans effet sur un drone photo ni en ALT HOLD ; aucun bouton pour armer | code | drone |
| 9 | Roue, Autopilotes, « Transfert » (`camera.planTransfer`, `src/main.ts:4272`) | Un transfert se planifie quelque part, puis s'exécute là | Aucun écran n'appelle la planification : l'entrée répond toujours que rien n'est planifié | code | ranger, endurance |
| 10 | Drone : Maj monte les gaz, Maj+X relance | Presser X, gaz tenus, coupe | Le drone est relancé en plein vol | code | drone |
| 11 | Navette en plané, touche plein gaz (`src/controller/computer.ts:1224`) | Un refus | L'annonce d'une remise de gaz « sur les moteurs », qu'elle n'a pas | code | navette |
| 12 | Navette sous 3 km, Maj+X (`src/controller/spaceassist.ts:107`) | Un vol stabilisé en plané | Le vol stationnaire est engagé, sans moteurs | code | navette |
| 13 | Maj+X depuis le Ranger amarré à l'Endurance en vrille | La rotation s'arrête, comme depuis l'Endurance | Abandon après 30 s (17,8 à 16,6 °/s) | essayé | endurance |
| 14 | EC130, poignée des gaz au ralenti en vol | L'autorotation automatique part | Elle ne part pas : le moteur compte encore comme tournant | essayé | ec130 |
| 15 | EC130, bouton NAV du plan de vol (`src/ui/routepanel.ts`, vers 390) | Il engage le suivi du plan | Sans effet en hélicoptère ; Maj+M marche | code | ec130 |

## Un texte, un chiffre ou un voyant faux

| n° | Où | Ce qu'on attend | Ce qu'on a | Preuve | Page |
|---|---|---|---|---|---|
| 16 | F-35, HUD en finale (`src/ui/hud/symbology.ts:1875`) | Rien sur un atterrissage normal | « TWR < 1 · ARRÊT IMPOSSIBLE » en rouge | vu | f35 |
| 17 | F-35, page TSD avec un plan de vol (`src/f35/pcd.ts:2182`) | Une distance | « NaN KM » | vu | f35 |
| 18 | F-35, HUD en vol | Rien d'orbital | Un repère d'orbite jaune reste affiché | vu | f35 |
| 19 | F-35, bande d'état du PCD | Des colonnes entières | La première est coupée à gauche (« LT 2900 ») | vu | f35 |
| 20 | F-35C choisi : « Préparer un vol » et l'écran-titre (`src/ui/flighthub.ts`, `src/ui/title/plane.ts`) | F-35C | F-35B | code | f35 |
| 21 | TARS sans clé, en F-35 : « Combien de carburant ? » (`src/game/tars.ts:205`) | Des kilos, un temps | « 0.0 mètres par seconde de delta-v » | vu | commun |
| 22 | Une heure sur Miller (`src/game/spacecourse.ts:616`, `spacemissions.ts:210`, `fr-spacemissions.ts:63`, leçon 14) | Ce que la physique du jeu donne : environ 1 h 11 | « Sept ans » | essayé | ranger, endurance |
| 23 | Espace, leçon 1 (`src/i18n/fr-spaceschool.ts:14`) | Les touches qui tournent le nez | « Les flèches » : haut et bas règlent les gaz | code | ranger |
| 24 | `src/i18n/fr-fc.ts:567` (et l'anglais) | F7 | « le pilote automatique : 7 » | relu | ranger |
| 25 | Hélicoptères, « Préparer un vol » et le titre (`src/ui/flighthub.ts:170`, `src/ui/title/plane.ts:82`) | 5 et 15 km | 15 et 40 km, ceux d'un avion | code | h145, ec130 |
| 26 | Hélicoptères, infobulle du phare (`src/heli/deck.ts:287`) | Une touche qui existe | L, qui ne fait rien | code | h145, ec130 |
| 27 | EC130, alerte du rotor de queue (`src/ui/hud/alerts.ts`, `heli-tail`) | La cabine tourne à gauche | L'alerte dit à droite, comme au H145 | code | ec130 |
| 28 | EC130, autonomie du VEMD (`src/heli/systems.ts`, `S.flow`) | Le débit réel | Environ 20 % trop optimiste | essayé | ec130 |
| 29 | EC130, alertes et leçon d'autorotation (`src/heli/tasks.ts:203`, `:215`) | Une turbine | Des textes de biturbine | code | ec130 |
| 30 | EC130, survitesse | Une alarme | Aucune | code | ec130 |
| 31 | Hélicoptères, flotteurs sortis (`src/controller/heliflight.ts:861`) | « Se replient au sol » | Seul Maj+X les range | code | h145 |
| 32 | A320, infobulles de CLR, RCL, T.O CONFIG et du voyant rouge (`src/a320/deckgame.ts:66`, `:405`) | Ce qu'ils font | « Pas encore relié », alors qu'ils agissent | code | a320 |
| 33 | A320, infobulles d'AP1, AP2, A/THR (`src/i18n/fr-a320-deck.ts:31`) | Engager, couper | « Déconnexion » | code | a320 |
| 34 | A320, Assisté Visuel (`src/ui/visual-assist.ts:273`, `visual-assist-pure.ts:126`) | ±1000 ft ; rentrer les volets | 100 ft si le pas est à 100 ; P ne fait que les sortir | code | a320 |
| 35 | A320, refus d'une attente (`src/i18n/fr-a320.ts:3`) | Une page qui existe | La page HOLD du MCDU n'existe pas | code | a320 |
| 36 | Navette, onglet ATTERRIR (`src/controller/computer.ts:197`) | 1 300 km de portée latérale, celle du planificateur | 2 000 km | code | navette |
| 37 | Navette, « Mise en orbite » (`src/ui/fc/computer.ts`, vers 328) | L'orbite qu'elle vise : 300 km, 51,6° | 200 km, plein est | code | navette |
| 38 | Navette, leçon « Poser la navette » | Le train assez tôt : il met 8 s | À 90 m du sol ; l'automatisme le sort sous 600 m | code | navette |
| 39 | Interface française | Du français | « IN FLIGHT », « IN ORBIT » (pause, Continuer), « rpm », « shuttle », « Warp managed by the hub… », « 7,178 km » | vu | commun, endurance |
| 40 | Atlas, couche Phares | Des phares | Des grues (« Tower crane · node/… ») | vu | commun |

## Il manque une entrée, ou deux éléments se couvrent

| n° | Où | Ce qu'on a | Preuve | Page |
|---|---|---|---|---|
| 41 | « Secours en montagne » (`src/ui/title/activities.ts:189`) | Défini, jamais affiché au titre | code | h145 |
| 42 | Roue de l'A320 | Ni « Préparer un vol », ni Replay, ni Photo, ni École | code | a320 |
| 43 | Caméra libre, l'A320 étant l'appareil | L'entrée s'appelle « Voler en F-35 » (`src/main.ts`, vers 7386) | code | a320 |
| 44 | Drone | Il reçoit la roue des vaisseaux, dont des fonctions lui sont refusées | code | drone |
| 45 | Drones, inclinaison de la caméra (`src/drone/tuning.ts`) | Celle propre à chaque modèle ne sert jamais : 30° pour tous | code | drone |
| 46 | Prochaine porte d'une course | Jaune sur la carte, verte dans le paysage | code | drone |
| 47 | Roue hors vol, « Guide d'ombre » | Marqué G ; c'est Maj+J | code | commun |
| 48 | F-35, HUD | L'instructeur couvre l'avionique ; la liste des armes, l'échelle de tir ; l'alerte TCAS, « AAR CLEARED » | vu | f35 |
| 49 | Atlas, fiche d'un lieu | Les boutons de droite débordent sur la carte | vu | commun |
| 50 | Fumées : séparation des boosters, éjection | Un pan coupé net ; un carré pointillé | vu | navette, f35 |

## À trancher ou à confirmer

- F2 en vol, près d'un sol : le joueur serait posé à pied sous l'appareil (`src/game/modes.ts`, `planMode`). Lu, non essayé.
- A320 : un autofrein armé supprime le freinage au ralenti au roulage (`src/controller/motion.ts:543`). Peut-être voulu.
- F-35 : la liste d'approche du PCD demande moins de 82 m/s, l'approche automatique vole vers 92 m/s réservoirs pleins.
- H145 : voyants AP1 et A.TRIM, « OFF » allumé alors qu'ils sont engagés (`src/heli/deck.ts:89`). Probable, pas vu.
- EC130 : « 100 % » de carburant donne 215 kg dans un réservoir de 425 kg.

## Documentation périmée

- `docs/VOL-HELICOPTERES.md` : B pour les flotteurs ; protections à 30 km/h (22) ; ce que voient les autres en salle ; bouton de manette de la roue ; lieu choisi sur la carte.
- `docs/VOL-VAISSEAUX.md` : §3.2, ancienne manette (`src/input/spacepad.ts` fait foi, comme pour la ligne « Pad » de `keymap.ts`) ; onglet « LAUNCH » ; les sept ans de Miller.
- `docs/VOL-AVIONS.md` : ALT CST dit jamais produit ; `IDLE` pour `THR IDLE` ; seuil α floor des CONF 1 et 2 absent.
- `docs/VOL-DRONES.md` : 30 min de stationnaire au 7 pouces (38 mesurées) ; textes de l'OSD cités en anglais. `CLAUDE.md` cite `tests/e2e/apprendre-drones`, absent.
- `docs/F35.fr.md` : 13 missions et dix secteurs de roue (21 et 14). `docs/HOTAS.md` : Menu tenu ouvre la pause.
- `docs/COCKPIT.md`, `docs/VAISSEAUX.fr.md` : dix ou douze pages d'écran (13) ; F4 pour ASSIST (Maj+F4).
- `docs/MENUS.fr.md` : quatre façons de jouer (six). `docs/NETWORK.fr.md` : l'entrée s'appelle « Jouer ensemble ». `docs/comment-jouer.html` : observatoire sur Maj+Y (Maj+F7), ancien titre.
- `docs/spatial/fr/rendezvous-docking.md` et la leçon 7 : capture à 0,3 m/s (0,5, `src/controller/docking.ts:538`).
