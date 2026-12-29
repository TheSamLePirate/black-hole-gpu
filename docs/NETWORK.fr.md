# Jouer ensemble

*[English version](NETWORK.md)* — le plan et ses étapes : [PLAN-RESEAU.md](PLAN-RESEAU.md) ; les planches :
`docs/progress/reseau/`.

Deux à quatre joueurs dans un même monde, avec des spectateurs et des écrans instruments à côté. Le solo
reste entier : rien ne se connecte tant que le joueur ne demande pas une salle, et le code réseau
(`net.js`, 13 Ko) n'est chargé qu'à ce moment.

## Démarrer

1. **Ouvrir le panneau Réseau** : **Échap** (le menu pause) → **Jouer ensemble** ; ou **Tab maintenu**
   (la roue) → **Réseau**. (Le panneau peut être masqué : Réglages › Réseau.)
2. **Votre nom et votre couleur** en haut du panneau.
3. **Créer une salle** (un nom, un mot de passe facultatifs) → son **code de six lettres** s'affiche, avec
   **Copier le lien**. Envoyez le code ou le lien aux autres.
4. **Les autres** : le même panneau → **Rejoindre une salle**, le code (et le mot de passe s'il y en a un), le
   rôle — **Pilote**, **Spectateur** ou **Instruments** ; ou simplement en ouvrant le lien. Un téléphone ou une
   tablette : l'onglet **Écrans** affiche un **QR code** à scanner.
5. **En salle**, le badge en haut à gauche (● CODE · joueurs · latence) rouvre le panneau : onglets **Équipage**
   (Suivre, À côté, volumes), **Match** (combats, courses, atterrissages), **Voix** (micro), **Écrans**, et pour les
   vaisseaux **Flotte** (les vaisseaux de la salle, les ordres, le partage, monter à bord) et **Résultats** (le
   classement de la salle).
6. **Quitter la salle** en bas du panneau ; **Reprendre mon engin** au retour dans une salle.

## Les salles (R0)

- **Jouer ensemble** (le menu pause, la roue) : un pseudo et une couleur ; **Créer une salle**
  (un nom et un mot de passe, tous deux facultatifs) ou en **Rejoindre** une par son code, comme pilote,
  spectateur ou écran instruments ; **Vos salles** : celles que l'appareil connaît, rejointes d'un clic,
  supprimées par leur propriétaire.
- **Le lien de la salle** (`#join=CODE`) : la page s'ouvre directement dans le jeu, la salle rejointe.
- **Le badge** à côté de la carte de la cible : le code de la salle, ses membres, l'aller-retour ; ambre
  quand la liaison est perdue (le jeu continue, la liaison est retentée et la salle reprise, à la même
  place). Si la salle ne nous reprend plus — supprimée, pleine, son mot de passe changé —, on la quitte et c'est dit
  (« retour au jeu solo ») ; avant le 13 nov. 2026 le refus était avalé et le joueur volait « en salle », seul (audit NET-12).
  Pendant une coupure de la liaison au serveur, les liens directs continuent : nos échantillons partent encore vers ceux qu'on
  atteint en WebRTC, et le serveur nous garde 30 s dans la liste de la salle, marqués `cut` — les autres gardent notre piste et
  leur lien direct ; repris à la même place, nos pistes et nos liens sont gardés, pas reconstruits (avant le 13 nov. 2026, audit
  NET-11 : plus rien ne partait sans le WebSocket, les autres nous lâchaient aussitôt, et tout était effacé au retour). Un
  « quitter » dit : parti aussitôt. Les autres voient « liaison coupée » à côté de nous dans le panneau Réseau, dit à la coupure et au retour.
  Un arrivant, ou un coupé de retour, reçoit de chacun son état dur à nouveau — un appareil amarré à un autre, un passager, un
  appareil cédé — (marqué `again` : pas de « amarré à vous » dit deux fois) ; avant le 13 nov. 2026 (audit NET-10) il n'était dit
  qu'une fois, et un arrivant voyait libre un appareil amarré. De même son rôle co-op (et sa mission), sa part du défi de salle et ses derniers résultats (le tableau) — gardés une fois,
  pas redits.
  L'instantané des instruments d'un pilote (jusqu'à 16 ko, 4 fois par seconde) ne va qu'aux écrans d'équipage — les autres
  pilotes le décodaient pour le jeter (audit NET-19, 13 nov. 2026).
  Un lien à moitié mort — aucun pong depuis 6 s — est jugé mort, fermé et retenté (avant le 13 nov. 2026, audit NET-23 : « en
  ligne » jusqu'à une erreur TCP) ; au-delà de 64 ko en attente sur le WebSocket, nos échantillons relayés sont sautés, pas
  empilés (la règle des liens directs).
  Un événement dur dit pendant une coupure (un amarrage, une montée à bord, un coup, un résultat…) est gardé — 32 au plus — et
  envoyé une fois la salle reprise ; un événement mou (télémétrie, ailiers, liaison de données, instruments — redits de toute
  façon) ne l'est pas (avant le 13 nov. 2026, audit NET-10 : perdu).
- Une salle accueille 8 appareils, dont 4 pilotes. Le serveur la garde jusqu'à ce que son propriétaire la
  supprime ; son horloge continue quand personne n'y est.
- **Réglages › Réseau › Menu Réseau** désactivé : aucune trace du réseau dans le jeu.

## Voler ensemble sur Terre (R1)

- **Chacun pilote son engin** (le F-35, le Ranger, le Lander…, plusieurs du même type) : ceux des autres sont
  dessinés là où ils sont — les gouvernes, le train, la tuyère et les trappes STOVL d'un F-35 bougent comme
  les commandes de son pilote, sa flamme de postcombustion, les traînées de ses moteurs, les fils de ses
  saumons et sa nappe de vapeur sous facteur de charge —, leur pseudo, leur engin et leur distance au-dessus
  d'eux (une flèche au bord de l'écran hors champ), sur le radar du F-35 dans leur couleur avec leur route et
  leur hauteur par rapport à la nôtre.
- **Affichés au présent** : prolongés depuis leur dernier échantillon par leur mouvement (vitesse,
  accélération, rotation), un désaccord résorbé en douceur — un ailier à 25 m vole à 25 m (un cinquième de
  seconde de retard le mettrait 50 m en arrière à 250 m/s). Placé ailleurs — un autre appareil pris, un écart que sa
  vitesse n'explique pas —, il se tient au premier endroit, puis à l'autre : jamais dessiné en train de glisser entre les deux.
- **À côté** (le panneau de la salle, pour chaque autre pilote) : votre engin placé à sa droite, à sa vitesse,
  son cap et son altitude — en patrouille ; au sol, garé à côté de lui. `__bh.net.teleport(slot, écart?)`.
- **Formation** (le panneau de la salle, pour chaque autre pilote en vol dans l'air de la Terre ; à nouveau :
  coupée) : votre pilote automatique vole en échelon à sa droite — à 15 m de ses ailes et des vôtres (26 m
  entre deux F-35), 15 m en arrière — et s'y tient, ses virages et ses changements de vitesse suivis ; le HUD
  affiche `FORM ANA 4 M` (son nom, la distance au poste). Il rejoint d'où vous êtes (3 km en deux minutes, en
  ralentissant de lui-même — l'aérofrein quand le ralenti ne suffit pas — pour ne pas dépasser) ; au-delà de
  20 km, ou au sol : À côté d'abord. Le manche, les gaz, les touches du pilote automatique ou un autre pilote
  automatique la coupent : l'altitude, le cap et la vitesse sont alors tenus. Elle n'entre jamais à portée de
  ses ailes : à sa hauteur à moins de 14 m, elle repousse vers l'extérieur, et pour passer de son autre côté
  elle passe derrière lui (35 m). `__bh.net.formation(slot, { side?, gap?, back?, up? })`. La loi
  (`game/formation.ts`) : chaque axe de son repère une boucle amortie sur l'écart au poste, la vitesse de
  rapprochement plafonnée et assez lente pour s'y arrêter ; son virage d'après son inclinaison, aussitôt
  (anticipé par sa vitesse de roulis), ses changements de vitesse d'après sa trajectoire ; l'inclinaison, la
  pente et la vitesse de l'auto-manette volées par la loi avion.
  Mesuré sur kerr-mini (`tests/e2e/net-formation-ap`, vent léger) : parti 3,2 km derrière et 1 km sur le côté,
  au poste en 115 s puis tenu à 4 m ; le virage de 90° d'Ana à 30° d'inclinaison, Ben à l'intérieur, 7 à 13 m
  au pire pendant sa mise en virage, puis 6 m ; son accélération de 220 à 250 m/s, 12 à 14 m au pire (sa
  postcombustion), puis 6 m ; depuis 55 km, À côté puis au poste à 8 m. En air calme, leader régulier : moins
  d'un mètre.
  ![Ben en formation à droite d'Ana](progress/net/form-b.jpg)
- **Le temps de la salle** : ×1 (temps réel) pour tous, un warp demandé est refusé ; en entrant, la scène est
  mise à l'heure de la salle (le même Soleil) si elle en est à plus d'une minute.
- **Les liens directs** : un canal de données WebRTC vers chaque autre page — sans ordre, jamais renvoyé —,
  établi par le serveur de salles, les échantillons en direct (1–3 ms sur un même réseau), par le serveur tant
  qu'un pair n'est pas joint ; le panneau dit comment arrivent ceux de chacun (direct, local · relayé · via le
  serveur).

Mesuré sur kerr-mini (`tests/e2e/net-flight`, deux pages) : un lien direct local de 1–3 ms ; les deux F-35 en
patrouille se voient à 27,6–27,7 m ; la postcombustion du leader vue allumée chez l'ailier.

Deux Mac, le serveur de salles de production entre eux (`tests/e2e/net-formation` : le leader ici, l'ailier
sur kerr-mini, tous deux au pilote automatique 3000 m, cap 090, 220 m/s, journaux mis côte à côte sur l'heure
de la salle, 3 min) :
- en air calme l'écart reste de 40,0 à 40,1 m (dérive 4 cm) : les deux pages volent le même vol ;
- par vent léger (sa turbulence propre à chaque engin) il s'ouvre de 40 à ~105 m en 3 min (≈50 m en arrière,
  35 m sur le côté) — comme deux vrais jets au pilote automatique : ils tiennent une vitesse air et un cap, pas
  une place ;
- quel que soit l'écart, chaque page dessine l'autre là où il est à 2–5 cm près (9 cm au plus).

**La navette dans une salle** ([PLAN-RESEAU-APPAREILS](PLAN-RESEAU-APPAREILS.md) A1, A2, 28 déc. 2026) :
- les autres voient sa soute, son train, ses élevons, son volet et son aérofrein, son parachute, son antenne et son anneau
  d'amarrage, son bras et ce que porte sa soute, chaque moteur pour lui-même (une poussée orbitale allume deux flammes, pas sept),
  son réservoir et ses propulseurs tant qu'elle les a ;
- **une navette par pas de tir** : 39A pris, la vôtre se tient sur 39B ; les deux pris, on vous dit par qui ; deux navettes posées
  sur le même pas avant de se rencontrer : la dernière arrivée change de pas, sauf si son compte est en cours ;
- **tous voient un lancement** : les tours et les bras tels que son pilote les a, le compte dans l'étiquette de son nom
  (`T−00:40`), l'eau, les moteurs, la fumée, les propulseurs puis le réservoir qui tombent, le son après le temps qu'il met à venir ;
- **Auprès** d'une navette sur son pas vous pose au pied du pas, à un demi-kilomètre au sud, face à elle (dans une navette : l'autre
  pas) ; pendant sa montée, non : une fois en orbite ;
- rien ne s'amarre à son anneau à travers des portes fermées : le pilote le sait, le pilote automatique d'amarrage aussi.

**Les hélicoptères et les drones dans une salle** (A3 à A6, 28 déc. 2026) :
- **entendus, et vus la nuit** : le rotor et les turbines d'un autre à moins de 4 km, à leur place, plus graves quand il s'éloigne ; les
  feux de chaque appareil — navigation, éclats, anticollision, atterrissage, projecteur d'un hélicoptère — comme son pilote les a, points
  de lumière à moins de 15 km, faisceaux au sol à moins de 2,5 km ;
- **un sauvetage se voit de tous** : la personne qui attend, son radeau, la fumée orange, la lampe dans le noir, l'aire peinte, les charges
  laissées au sol ; le nom de l'exercice dans l'étiquette du pilote ; redit à qui arrive plus tard ;
- **un hélicoptère ailier d'un autre** : *Voler tout seul › Ailier d'Ana* sur sa roue, ou Formation dans le panneau de la salle. Il rejoint
  de 10 km au plus, garde la première place libre à un rotor d'écart et s'arrête avec celui qu'il suit ; jusqu'à 66 m/s, au-delà on vous
  le dit ; la main sur le manche le fait lâcher. Tenu à 2 m près en croisière, 5 m en virage à 2°/s (`tests/heli-form.test.ts`, sans vent).
  Un drone, la navette : refusés, avec la raison ;
- **Auprès**, en hélicoptère : en stationnaire ou en vol à son côté, le levier où il s'équilibre ; en drone : posé au sol à cet endroit ;
- **Suivre** montre l'appareil de l'autre comme il l'a : le rotor tourne, ce qui pend, la soute, le bras et le réservoir d'une navette,
  ses feux ;
- **un exercice d'hélicoptère proposé à la salle** : *École › Proposer à la salle* sur sa roue, `room challenge` pour TARS ; la meilleure
  note en tête de l'onglet Résultats. **Le seul atterrissage de la navette** est aussi un défi : à 25 km d'altitude et 80 km d'Edwards, le
  mieux noté gagne ;
- **Une visite à la navette**, mission à deux : l'un ouvre la soute et se tient immobile, l'autre, mis à 150 m dans un Ranger, s'amarre ;
- les commandes de la navette passent avec sa soute, son bras et ce qu'il tient, ses réservoirs et ses systèmes tels qu'ils sont.

Pas encore : le train du Ranger d'un autre (une uniforme de l'engin piloté).

## Les matchs (R3)

- **Un match** (le panneau de la salle, un pilote : le mode, ce qu'on vole, les règles — munitions infinies,
  invulnérable, tir ami, missiles ennemis, la durée, la limite de victoires) : **chacun pour soi**, **deux
  équipes** (bleus et rouges, distribués à tour de rôle), **ensemble contre les agresseurs** (les quatre
  combats), une **course de portes**, un **concours d'atterrissage**, une **course de drones** (PLAN-DRONE-SIM-AAA DS11 :
  un parcours de drone — la piste du Bourget, le Champ-de-Mars). Un compte à rebours de 8 s sur l'horloge
  de la salle, puis chaque pilote placé à son départ : le cercle de 8 km de l'arène au-dessus du lac Rogers,
  face au centre, les équipes de front à 15 km l'une de l'autre, le départ du combat de front, la course en
  échelon (60 m à droite, 40 m en arrière), l'atterrissage en file à 2,5 km, les drones posés côte à côte sur le
  parcours (à 2 m, désarmés, une batterie neuve). Le temps d'une course de drones est celui de son pilote depuis sa ligne
  de départ, jugé sur sa page ; les autres le confirment (ses tours ceux du parcours, leur somme le total), sinon il compte
  « pas arrivé » ; les tours de la démonstration ne comptent pas.
- **Le drone dans une salle** (DS11) : envoyé comme les appareils des autres — la sorte `drone` (6) de l'échantillon, son
  châssis, ses quatre moteurs sur leur stationnaire, ses hélices, son propwash et armé (`F_ARMED`) dans les octets des gouvernes
  d'un avion —, dessiné avec le modèle de son châssis, ses moteurs entendus là où il est (le plus proche qui tourne, à moins de
  300 m), jamais pris à bord ; 4 pilotes par salle, drones compris. Une page qui ne connaît pas le drone refuse ses échantillons.
- **En combat** : les autres dans votre monde, là où le réseau les place — les équipiers en bleu, jamais
  verrouillés, jamais touchés sans tir ami — ; **vos tirs jugés chez vous** (un coup sur un autre lui est
  envoyé, ses dégâts sont les siens) ; les agresseurs de l'hôte visent le pilote le plus proche, tournent sur
  son monde et sont envoyés aux autres avec leurs missiles ; **les missiles de chaque pilote sont envoyés** —
  dessinés avec leur fumée, l'alerte missile quand l'un vous poursuit — ; vos leurres trompent aussi les
  missiles des autres.
- **Abattu** : annoncé à tous (le fil : *Ben ✕ Ana · AIM-120*), la victoire comptée, de retour au combat 5 s
  plus tard à votre place du cercle ; une **collision en vol** entre deux joueurs les détruit tous les deux
  (hors match : pas de pause, retour sur la piste la plus proche 4 s plus tard).
- **Le HUD** : le marqueur de coup (quatre traits ; une victoire : épais et rouge), la barre de score (le
  mode, le chrono, les scores ou ceux des équipes), les grands mots (le compte à rebours, *GO*, *abattu par …
  — retour dans 4 s*), le classement final ; un arrivant est informé du match en cours.
- **L'hôte part** : seul l'hôte appelle la fin d'un match (le temps, le score, tous arrivés). Depuis le 9 déc. 2026, son départ
  de la salle le termine sur chaque page qui y est encore, chacune sur sa feuille (« L'hôte du match est parti : le match est
  terminé ») ; avant, il y tournait sans fin (V8, `netmatch-pure.ts hostGone`). Un pilote qui quitte une course ou un
  atterrissage : la limite de temps la termine.

Mesuré sur kerr-mini (`tests/e2e/net-battle`, `net-coop`) : l'AIM-120 tiré à 15 km vu dans le casque de la
cible à 15 km, la victoire sur les deux feuilles ; les drones de l'hôte dans le monde de l'invité à un mètre
près ; l'AIM-9X de l'invité en abat un, la victoire est la sienne des deux côtés ; les coureurs à 72 m au
départ.

### Le combat libre, l'ailier par la roue

- **Ailier par la roue** : Tab maintenu › *Patrouille* › *Ailier de Ana* (chaque pilote de la salle en vol dans
  l'air de la Terre ; *Quitter la formation* quand on y est), ou TARS « rejoins Ana » : la formation automatique,
  à **la première place libre** de la forme choisie — celles de ses ailiers IA et des autres joueurs sur son aile
  (chaque page dit à la salle sur l'aile de qui elle vole, toutes les 2 s) prises ; les trois prises, en file
  derrière lui, à 80 m et plus.
- **Le combat libre** (en salle, en F-35, sans match en cours, ni mission, leçon ou défi à soi ; le réglage
  *Combat libre en salle*, actif par défaut) : armes actives — missiles air-air, canon —, **tout appareil est une
  cible** : les autres joueurs (orange, verrouillés par Tab comme toute piste), leurs ailiers IA et les nôtres
  (tir ami autorisé), les avions de ligne, navires, porte-avions et escortes réels que le radar voit — celui
  verrouillé, et tout ce qui est à moins de 6 km (le canon), pris dans le combat par une doublure placée chaque
  image d'après l'image radar (`controller/fightproxy.ts`) ; abattu, le vrai disparaît sur toutes les pages de la
  salle (*Ana ✕ AFR123*). Le radar en armes libres : la piste liaison de données d'un ami se verrouille aussi.
  Abattu : de retour en l'air 6 s plus tard, 15 km au sud, à 5 000 m. Pas de score à atteindre, pas de fin ; la
  barre dit *Combat libre* et les victoires. Un match demandé le remplace.
- **Coop** : les pilotes d'un même camp (bleus, jamais verrouillés, pas touchés sans tir ami) — ils étaient
  jusqu'ici les cibles les uns des autres.

## Les voix (R2)

- **Activer le micro** (le panneau de la salle) : le navigateur demande une fois ; notre voix part sur chaque
  lien direct (WebRTC, Opus — écho annulé, bruit réduit). Elle s'ouvre **à la voix** (par défaut, un seuil),
  **en tenant une touche** (appuyer pour parler : la touche choisie dans le panneau — aucune des touches de vol
  n'est libre) ou **toujours**.
- **Chacun entendu par radio** d'un engin à l'autre : la bande d'un casque, un peu de saturation, un souffle
  pendant qu'il parle, les **bips Quindar** au début (2 525 Hz) et à la fin (2 475 Hz) de chaque prise de
  parole, comme pour Apollo ; les moteurs, l'ambiance et la musique baissés sous sa voix (−8 dB) ; qui parle
  allumé dans le panneau (◉) et sur son étiquette ; le volume de chacun.
- **Deux appareils d'un même réseau ne s'entendent pas** (ils sont dans la même pièce : l'écho) — une case
  pour les entendre.
- Le relais (TURN) pour les téléphones en 4G : le coturn du serveur, une fois activé ([DEPLOY.md](DEPLOY.md)) ;
  STUN seul d'ici là.

Mesuré sur kerr-mini (`tests/e2e/net-voice`, deux pages, une phrase enregistrée comme micro de chacun) : la voix
de chacun reçue par l'autre à −8 à −12 dBFS, allumée « parle », deux bips Quindar ; le même réseau coupé.

## Suivre un autre, les écrans ajoutés (R4)

- **Suivre** (le panneau de la salle, pour chaque pilote) : votre engin devient sa marionnette — placé là où il
  est à chaque image, son type, ses gouvernes, son train, sa tuyère et sa flamme, ses instruments (sa
  télémétrie quatre fois par seconde : le carburant, la manette, le train, les volets, l'aérofrein) —, **toutes
  les vues** du jeu sur lui (le cockpit et son écran panoramique, la poursuite, le fly-by, la vue libre autour
  de lui…). Votre appareil perdu avant : son écran s'efface pendant ce temps, et revient avec
  vos commandes, sur votre appareil tel qu'il s'est perdu, avec ses choix.
- **Pendant ce temps, votre appareil est tenu par son pilote automatique** (29 déc. 2026). Il continue de voler, les autres le voient, avec « pilote
  automatique » sur son étiquette. Un pilote automatique déjà engagé garde ses consignes ; sinon l'avion tient cap, altitude et vitesse, l'hélicoptère sa place
  (ou son cap s'il allait vite), un vaisseau son orbite. Un drone FPV tient sa hauteur et dérive avec le vent. L'avion et l'hélicoptère passent
  au-dessus du relief devant eux, ou font demi-tour. Le carburant est annoncé à 10 min puis à 3 min ; l'avion ne se pose pas seul.
  - **⇧K** le reprend là où il est arrivé, pilote automatique encore engagé ; **⌫** le reprend et coupe tout.
  - Les autres ordres (touches de vol, TARS, équipage, Linux) sont refusés, avec la raison.
  - Si vous vous êtes éjecté, votre pilote continue de descendre ; la roue pour reprendre un équipier s'ouvre à votre retour.
  - Une console d'équipage continue de montrer votre appareil et dit qu'il est tenu par son pilote automatique.
  - TARS peut suivre un joueur, dire comment votre appareil est tenu et vous le rendre.
  - Vos équipiers IA volent avec lui, une mission partagée continue. Son bilan, celui d'une leçon ou le compte rendu d'un atterrissage est annoncé en une ligne,
    et s'ouvre à votre retour.
  - En plein match ou en plein combat, on ne peut pas commencer à suivre quelqu'un ; abattu dans un match, si. Un combat qui commence pendant ce temps
    est annoncé. Une navette qui plane à la main doit d'abord être confiée à son atterrissage automatique.
- **Un spectateur** (le lien de la salle avec `&role=spectator`, ou le rôle du panneau) suit aussitôt le premier
  pilote ; **un écran instruments** (`&role=instruments`) aussi, dans son cockpit.
- **La caméra de mort** : abattu en match par un autre, on suit son avion jusqu'à ce qu'on revole.
- **Ajouter un écran** (le panneau de la salle) : le lien de la salle en **QR code** — l'appareil photo d'un
  téléphone ou d'une tablette l'ouvre (en HTTPS : samlepirate.org) — comme spectateur, écran instruments ou
  pilote ; le code est le nôtre (`src/net/qr.ts`, mode octet, correction M, versions 1–10, vérifié module par
  module contre la bibliothèque Python qrcode).

Mesuré sur kerr-mini (`tests/e2e/net-spectate`) : l'engin suivi à 1–11 m de là où son pilote l'a (lu à 0,1 s
d'écart), son train posé d'après le sien, le HUD et le cockpit du F-35 ; le pilote ne voit personne.

**Aucune alarme à vous sur son vol** (28 déc. 2026) : ses systèmes et ses dégâts ne sont pas envoyés, et les vôtres ne sont pas les siens. Pendant qu'on le suit, le HUD, le son, TARS, le TCAS et l'alerte missile se taisent ; seules ses hauteurs de radiosonde
sont annoncées. L'écran d'un drone suivi n'est pas montré, ses rotors s'entendent. Les écrans de bord de son
A320, de sa navette ou de son hélicoptère ne sont pas envoyés : ils le disent (« NON REÇU »). Le F-35 montre ce qui se lit de sa pose, et le
carburant qu'il envoie ; ni nos armes, ni notre combat.

Pas encore : la prédiction de chute libre du spectateur (« IMPACT … ») est celle de son propre engin (sans
portance), pas celle du pilote ; la route et les modes du pilote automatique ne sont que sur l'écran du pilote.

## À pied ensemble (R5)

- **Marcher** (⇧K hors d'un engin posé, ou le mode À pied) : les autres voient votre astronaute — le vrai, son
  corps articulé, sa démarche (marche, course, virage, saut) d'après votre vitesse —, là où vous marchez sur la
  Terre, votre nom au-dessus de lui (« à pied ») ; votre engin garé se voit aussi. 15 échantillons par seconde,
  sa place et sa vitesse prédites au présent comme celles des engins.
- **Monter à bord d'un ami** (⇧K à pied près de l'engin posé d'un autre — à moins de 4 m de l'une de ses
  portes, ou 2 m de sa coque) : vous voyagez en **passager** — son engin est le vôtre sous toutes les vues, ses
  instruments, son vol ; le pilote en est averti (« Ben est à bord »), le panneau de la salle et son étiquette
  le disent. Votre propre engin reste garé où il était.
- **Descendre** (⇧K une fois son engin posé et immobile) : à pied à sa porte de droite, son nez devant ; votre
  engin revient là où vous l'aviez laissé (au décimètre).
- Les engins des autres sont placés depuis votre caméra où qu'elle soit — à pied à 14 km de votre engin, celui
  d'à côté est bien à côté.
- **Sur la Lune, sur Mars** aussi : un engin posé y est envoyé fixé à ce sol (non plus en vol libre : il ne
  dérive plus chez les autres), son astronaute y marche.
- **À côté** d'un joueur à pied : vous à pied à côté de lui (2,5 m à sa droite, tourné comme lui), votre engin
  garé près du sien s'il est posé sur ce sol.

Mesuré sur kerr-mini (`tests/e2e/net-walk`) : deux astronautes à 12 m l'un de l'autre sur le parking
d'Edwards, chacun vu par l'autre à la bonne distance ; l'un marche 3 s — vu se déplacer à 1,1–1,3 m/s ; il
monte dans le F-35 de l'autre (sa vue à moins de 0,1 m de lui, posé : aucun faux décollage annoncé), descend à
8 m de lui, son propre F-35 retrouvé à 14 km à 0,1 m près.

Pas encore : l'herbe désactivée, les autres à pied ne sont dessinés que si vous marchez aussi ; le passager a
la vue du pilote (pas de second siège modélisé). En orbite, monter à bord d'un vaisseau amarré, les commandes de
copilote et la passation du manche sont venus avec PLAN-VAISSEAUX N3 (plus bas, *Les vaisseaux ensemble*).

## Ensemble dans l'espace (R6)

- **Le warp de la salle** : le warp de chaque pilote est son vote ; la salle tourne au plus lent demandé. Une
  baisse est immédiate pour tous (datée de l'instant où son pilote a ralenti) ; une hausse attend que tous les
  pilotes la demandent — « ×100 demandé — on attend Ben » dans la barre du temps, « Ana demande ×100 —
  accélérez pour accepter » chez Ben (accélérer l'accepte) ; elle part alors au même instant pour tous. Une pause
  met la salle en pause (« en pause par Ana ») ; une salle vide continue à ×1.
- **Hors de vue** (13 nov. 2026, audit NET-14 ; `src/game/out-of-view.ts`) : un pilote dont l'onglet est mis de côté
  (ou la fenêtre réduite) n'arrête rien — l'horloge de la salle continue. Sa page le dit au serveur
  (`{ type: "presence", away }`, capacité `"presence"` dans le `f` de l'accueil) ; les autres le voient (« Ben est hors
  de vue — la salle continue », une pastille *hors de vue* à son nom dans le panneau Réseau) et sa demande d'allure ne
  compte pas pendant ce temps — un pilote qui avait mis en pause puis s'est absenté ne tient plus la salle en pause.
  À son retour, sa demande compte de nouveau, sa scène est mise à l'heure de la salle dès sa première image et il en
  est averti (« De retour après 42 s : la scène est mise à l'heure de la salle »). Son propre engin est resté
  immobile (le navigateur ne dessine aucune image d'une page masquée) : les autres le voient comme après tout
  silence de ses échantillons.
- **Une horloge** : chaque scène est tenue sur celle de la salle (recalée de la moitié au double du pas, remise
  dessus d'un coup si elle s'en est trop écartée — un à-coup —, ou au retour d'une absence hors de vue, en le
  disant) ; les échantillons portent le temps de scène de leur émetteur et sont lus à celui du lecteur — une
  horloge un peu décalée ne déplace personne.
- **En orbite** : au-dessus de 100 km (ou hors de la sphère de la Terre), un engin est envoyé dans le repère
  inertiel du corps dont il est dans la sphère ; en roue libre (sans poussée), il est porté le long de son orbite
  (Kepler, plus les attractions autres que le centre du corps que son pilote mesure — l'aplatissement de la
  Terre, la Lune, le Soleil —) entre ses échantillons, de 1 à 30 par seconde selon le warp, un aussitôt quand il
  quitte l'orbite que les autres lui prêtent.
- **Vus** : dessinés jusqu'à 60 km, au-delà une étiquette avec la distance (des milliers de km) ; **cibles**
  (Tab, la carte, un clic) : la distance et la vitesse de rapprochement du HUD, le verrouillage, le rendez-vous,
  la carte 3D avec l'orbite de chacun ; **À côté** fonctionne en orbite (à 200 m de l'aile, à la même vitesse).

Mesuré sur kerr-mini (`tests/e2e/net-space`) : deux Rangers à 200 m l'un de l'autre sur une orbite de 400 km ;
le ×100 d'Ana tenu à ×1 jusqu'à ce que Ben accepte, puis 500 s de scène à ×100 — les deux scènes à moins de
0,1 s de l'horloge de la salle, la patrouille gardée (169 m) ; Ben ralentit à ×10 puis ×1 : immédiat pour les
deux, les deux à moins d'une seconde ; Ben ciblé : les 168 m du HUD = ceux de la vue ; à un quart d'orbite : un
marqueur à 6 400 km.

Tranché (PLAN-VAISSEAUX N6) : une seule horloge de salle, pas de pas qui suive le temps propre — le τ de chacun
sur son étiquette (R8) ; un pilote en poussée retient le warp, et le panneau dit qui. Pas encore : un changement de
date en salle.

## S'amarrer ensemble, le monde persistant (R7)

- **S'amarrer à l'engin d'un autre** : ciblez-le (Tab, la carte), approchez au HUD d'amarrage ou enclenchez
  **DOCK** (B) : l'autopilote vous amène sur son port libre comme sur celui de la station. À la capture, l'engin
  le plus léger s'accroche au plus lourd (à masse égale, le dernier arrivé) : il est **tenu** par l'autre — sa
  place celle de l'hôte composée avec celle des ports, ses caméras et ses écrans gardés — ; l'hôte pilote
  l'assemblage et vous voit sur son port, rigide. **DÉSAMARRER** (ou une poussée) : les ressorts vous écartent à
  5 cm/s. Il quitte la salle, ou vous la quittez : vous êtes lâché aussitôt (depuis le 9 déc. 2026 ; avant, tenu 3 s de plus
  sur ses derniers échantillons, et hors de la salle le lien gardé) ; amarré à l'engin d'un joueur absent (le monde
  persistant, ci-dessous), vous restez. Un amarrage sur un engin déjà amarré au vôtre est refusé : un seul assemblage, piloté
  par l'un des deux (l'explorateur d'amarrage en salon de V8, `tests/verify/room-dock-explore.test.ts`).
- **Les contacts** : un engin qui heurte la coque d'un autre rebondit ; l'autre reçoit sa part du choc (selon
  leurs masses). (Les collisions en vol des combats restent dans l'air terrestre.)
- **Le monde persistant** : la salle garde l'engin de chacun tel qu'il l'a laissé — garé là où il était, ou
  sur son orbite (porté par Kepler) : les autres le voient (« Ana (absent) »), le ciblent, s'y amarrent. De
  retour dans la salle, **Reprendre mon engin** (le panneau de la salle) vous remet dessus, là où il est ; une navette, avec sa soute, son
  bras et ce qu'il tient, ses réservoirs et ses systèmes comme vous les avez laissés (gardés par votre navigateur, pour les huit dernières
  salles : depuis un autre appareil, elle revient fermée et pleine). Un engin
  laissé en vol dans l'air n'est pas montré aux autres (il y resterait figé — audit NET-18, 13 nov. 2026) ; son pilote le
  reprend toujours.
  Le monde garde ceux qu'il sert : un appareil sans engin laissé — une console d'équipage, un spectateur — est oublié dix minutes après
  son départ, et une salle se souvient de 64 appareils au plus, les plus anciennement vus oubliés d'abord (audit NET-17, 13 nov. 2026 :
  chacun restait pour toujours).

Mesuré sur kerr-mini (`tests/e2e/net-dock`) : le Ranger de Ben dérivant à 15 cm/s sur le moyeu avant de
l'Endurance d'Ana : accroché, tenu à moins d'un millimètre de là où son engin le porte, vu sur son moyeu (à
14,7 m de son centre) ; Ana déplacée d'1 km : Ben avec elle (1,5 cm) ; désamarré : 0,2 m d'écart 4 s après ;
l'autopilote DOCK de 25 m à la capture ; hors de l'axe à 0,5 m/s : « Contact avec l'Endurance d'Ana · 0,42 m/s »,
sa part reçue ; Ana partie : son Endurance sur son orbite, Ben s'y amarre ; Ana revenue dessus, à 3,6 m de Ben.

Pas encore (toujours après PLAN-VAISSEAUX N) : un engin libre partagé (l'Endurance de la salle) avec des baux —
il faut des identifiants de vaisseau plutôt qu'un vaisseau par joueur ; la masse de l'assemblage pour l'hôte ; le
dessin du train et des feux d'un Ranger distant (le drapeau `F_LIGHTS` est envoyé).

## Près de Gargantua (R8)

- **Du côté de Gargantua**, chaque engin est envoyé sur la carte du trou (la carte plate de Boyer–Lindquist, sa
  vitesse de coordonnée) ; les autres près du vôtre sont ramenés dans le repère propre de votre caméra —
  dessinés, étiquetés, **À côté** y fonctionne aussi (en orbite de Miller, au tiers de la vitesse de la lumière,
  à 200 m d'une aile).
- **Par le trou de ver** : ceux de l'autre côté sont signalés sur sa bouche (« près de Gargantua — par le trou de
  ver », « dans notre système solaire — par le trou de ver »).
- **Une horloge** pour la salle — son temps de coordonnée — : près de Miller votre temps propre ralentit, et votre
  étiquette le dit aux autres (τ ×0,85 sur une orbite de 400 km autour de Miller).

Mesuré sur kerr-mini (`tests/e2e/net-gargantua`) : deux Rangers autour de Miller, chacun vu à 206 m de l'autre ;
Ben revenu près de la Terre : Ana signalée sur la bouche avec le rythme de son horloge.

Pas encore : les marqueurs déviés par la lentille au loin (ils pointent en ligne droite) ; le train et les feux
d'un Ranger distant.

## Les vaisseaux ensemble (PLAN-VAISSEAUX N1–N6)

Le jeu propre aux vaisseaux en salle ([VAISSEAUX.fr.md](VAISSEAUX.fr.md), *Jouer ensemble* ; les planches
`docs/progress/vaisseaux/N1.md` … `N6.md`). Ce qui est vérifié à la réception : l'état de la flotte (`stel` : un
champ faux, et le message est ignoré), les quantités données (finies, positives), les comptes rendus (`rpt`), les
ordres du copilote (leur schéma, comme ceux de l'équipage) et le bloc `others` des instruments (borné, sa couleur
vérifiée).

- **La flotte** (N1, `net/spacefleet.ts`) : chaque pilote aux commandes d'un vaisseau envoie **`stel`** une fois
  par seconde — le vaisseau, le corps de sa sphère, son altitude et son état de vol (orbite, posé, échappement, trou
  de ver…), son Δv restant, ses pannes non réparées, son amarrage, son O₂ et sa batterie, son côté du trou de ver.
  L'onglet **Flotte** du panneau les liste, soi d'abord, puis du plus proche au plus loin : où, Δv (en km/s pour les
  réservoirs du jeu), consommables, pannes, distance, vitesse de rapprochement ▼ ou d'éloignement ▲ (un
  déplacement instantané ne compte pas comme une vitesse).
- **Les cibles** (`assign`, depuis le 2 déc. 2026 — PLAN-GUERRE-AAA W13e) : un leader donne à un joueur de sa salle une cible de son
  image (l'id de sa piste, son nom, son genre, sa place WGS84 ; `null` la retire). La page du joueur sélectionne la même cible sur sa
  propre image (par son id, sinon la plus proche de son genre à moins de 500 m — les miroirs d'un théâtre partagé ont leurs propres ids),
  l'annonce à la radio et l'affiche sur la page TEAM de son PCD (« TASKED BY … »). Un joueur est informé, jamais piloté ; le message est
  vérifié à son arrivée.
- **Le SPI** (`spi`, W14f) : le point d'intérêt capteur d'un joueur (le point de son EOTS, sinon sa sélection : place WGS84 et nom ;
  `null` le retire), à toute la salle ; montré sur la TSD, l'ATK et TEAM des autres, leur EOTS asservi à lui par la touche SPI.
- **Les ordres** (`sorder` / `sorder-ack`) : « Rejoins-moi », « Maintiens-toi sur moi », « Amarre-toi à moi »,
  depuis l'onglet Flotte ou la roue du vaisseau (Flotte › Flotte de la salle, puis le pilote ciblé). L'autre reçoit
  une carte (Accepter / Refuser, 30 s) ; accepté, son vaisseau cible le nôtre et son autopilote s'amarre ou maintient
  à poste s'il est à sa portée (3 km), sinon il cible et dit de planifier le rendez-vous ; la réponse revient dans
  le panneau de celui qui a donné l'ordre.
- **La proximité** : « PROXIMITÉ » sous 200 m à plus de 1 m/s, ou sous 1 km et moins d'une minute de l'impact ;
  « Trafic » sous 2 km et 3 min ; jamais entre vaisseaux amarrés ni pour un passager ; une alerte par vaisseau et
  par 15 s au plus.
- **Le partage entre vaisseaux amarrés l'un à l'autre** (N2, `net/spaceshare.ts`) : **`xask` / `xgive`** — des
  ergols, de l'électricité, de l'oxygène demandés depuis l'onglet Flotte, autant que son réservoir peut encore en
  contenir ; la carte chez l'autre ; accepté, il donne sans jamais descendre sous **25 % de sa propre capacité** —
  son client retire, celui du receveur ajoute dans la limite de ce qu'il contient ; les quantités doivent être
  finies et positives, dites dans leur unité (t ou kg, kWh, kg d'O₂) ; les ergols seulement dans les scènes qui les
  comptent. **`xtgt`** envoie sa cible (si l'on visait son vaisseau, il vise le nôtre) ; **`xplan`** son plan de
  mission (12 poussées au plus, à leurs heures sur l'horloge de la salle, les passées écartées). Mesuré
  (`net-share`) : Ben à 10 kWh en demande 50, Ana 2 000 → 1 950 kWh, Ben 60.
- **À bord, le copilote, les commandes** (N3) : amarré au vaisseau d'un autre en orbite, **Monter à bord** (l'onglet
  Flotte, ou ⇧K) — son passager, toutes ses vues et ses instruments, son propre vaisseau laissé amarré (⇧K pour y
  revenir) ; les onglets Flotte disent « à bord : Ben ». Les boutons de **copilote** du passager — SAS, prograde,
  rétrograde, tenue coupée, maintien à poste, autopilote coupé, anneau + et −, exécuter le plan — passent par le
  chemin des écrans d'équipage (**`crew-cmd`**, validés par leur schéma, au rythme de l'équipage), sous le verrou
  d'équipage du pilote ; la réponse revient (« Copilote : Anneau : 5 tr/min demandés »). **`helm-ask` /
  `helm`** : le passager demande les commandes, le pilote accepte (un refus : `helm-no`) ; le passager prend le
  vaisseau là où il le voyait (la trace du pilote, relative à son corps et à l'horloge de la salle) avec ses ergols,
  sa batterie et son oxygène ; l'ancien pilote devient son passager, un événement **`board`** avec `gone: true`
  disant à la salle que son ancien vaisseau a disparu (plus dessiné, plus amarrable ni heurtable). Dans notre
  univers seulement. Mesuré (`net-crew`) : Ben pilote l'Endurance à 80 m de là où serait celle d'Ana (≈ 10 ms de
  Kepler à 7,7 km/s).
- **Comptes rendus et défis de salle** (N4, `net/roomboard.ts`) : tout compte rendu volé en salle — leçon, défi,
  mission, compte rendu de phase — part à tous en **`rpt`** (un toast chez chacun), avec une référence stable
  (`challenge:dock-clock`, `mission:iss`, `lesson:holds`) lue dans la langue de chacun, la médaille et le résultat
  brut d'un défi ; vérifiés : type, note de 0 à 20, référence, médaille, mesure. L'onglet **Résultats** classe le
  meilleur de chaque pilote par chose volée (un défi par son résultat, le plus bas devant ; le reste par la note ;
  sa propre ligne en bleu). **Proposer à la salle** sur la carte d'un défi (**`rchal`** / **`rchal-in`**) : ceux
  qui acceptent sont placés au même départ et sont des **fantômes** l'un pour l'autre tant qu'ils le volent tous
  deux — un nom, jamais un vaisseau à heurter ni à amarrer ; un pilote qui a fini cesse d'en être un ; la bannière
  de l'onglet dit qui le vole.
- **Les missions coopératives à rôles** (N5, `game/coopmissions.ts`) : « La Lune ensemble » (Endurance — l'orbite
  · Lander — la descente) et « Le sauvetage ensemble » (Endurance — arrêter la vrille · Ranger — l'amarrage),
  proposées depuis la section « En coopération, dans la salle » du panneau des missions (**`coop`** /
  **`coop-in`**, un pilote par rôle, le premier qui accepte) ; chaque objectif et la fin de chaque rôle partent en
  **`coopst`** ; l'onglet Résultats montre chaque rôle, son pilote et sa progression (« 2/2 ✓ »). Gagnée quand tous
  les rôles sont finis, perdue dès que l'un finit sans ses objectifs ; le compte rendu de la mission va au tableau
  de la salle ; un pilote qui part libère son rôle (« libre », « Prendre le rôle »).
- **Le temps, le son, la carte du crew** (N6) : la salle tourne au warp du pilote le plus lent et un pilote en
  poussée le retient — « ×10 demandé — en attente de Ben (en poussée) » sous l'horloge, « retenu par Ben (en
  poussée) » dans le panneau (la poussée lue dans sa télémétrie) ; le vaisseau le plus proche qui pousse à moins de
  3 km s'entend comme un grondement à sa place (le volume suit sa manette ; plus clair dans l'air, sourd dans le
  vide) ; le bloc **`others`** des instruments (8 vaisseaux au plus autour du même corps, en km, vérifiés couleur
  comprise) met les autres vaisseaux de la salle sur la vue ORBITE de la console crew.

Mesuré à deux navigateurs (`net-fleet`, `net-share`, `net-crew`, `net-board`, `net-coop`, `net-time` ; trois pour
`net-time`, avec un écran crew) : les ordres, les transferts, le copilote et la passation, un défi de salle classé
(« 1. Ben 20,0/20 · 🥇 2,9 s »), une mission coopérative gagnée sur les deux écrans et un rôle libéré, Ana qui
entend Ben pousser à 400 m.

Pas encore : l'Endurance de salle avec bail, monter à bord depuis le vaisseau hôte vers l'invité amarré, le
contrôle de mission comme rôle compté, la reprise d'un rôle après une reconnexion, les autres vaisseaux sur la
carte 3D du crew, les messages vocaux enregistrés derrière le trou de ver.

## Comment ça marche

- **Le serveur de salles** (`server/rooms.ts`, Bun, SQLite) : les salles et leurs membres, l'horloge, les
  événements de la salle, les échantillons des engins relayés. En production sur
  `wss://stream.samlepirate.org/` ([DEPLOY.md](DEPLOY.md)) ; en dev et dans les tests, sur le serveur de
  la page, en `/net` (`#server=` en choisit un autre, `?prodnet` celui de production depuis localhost).
- **Le protocole** (`src/net/proto.ts`) : du JSON pour la vie de la salle, des échantillons binaires de
  104 octets pour les engins (position en float64, vitesse, attitude, rotation, accélération, ce que montre
  l'engin : manette, postcombustion, train, volets, STOVL, commandes de vol, α, CL, Mach).
- **La frontière d'entrée** (`src/net/inbound.ts`, depuis le 13 nov. 2026 — PLAN-RESEAU-DURCISSEMENT RD1) : ce
  qu'envoie un autre membre est une donnée, jamais une confiance. Chaque événement relayé est lu avant que le jeu le
  voie — son enveloppe (un objet, un type court, un `to` qui est un slot) et, pour les types que le jeu garde et relit à
  chaque image (`match`, `matchEnd`, `cs`, `dock`, `tel`, `bump`, `board`, `wingCrash`, `hit`, `hitWing`, `down`,
  `crash`), chacun de ses champs : fini, borné, de sa forme ; sinon il est jeté et compté. Un écouteur qui lève une
  exception est compté (`__bh.net.net.inbound`), jamais relancé dans l'image ; les étapes réseau de l'image sont gardées
  de même. Les échantillons : finis et dans leurs bornes (une place à moins de ~70 UA, une vitesse sous celle de la
  lumière), d'un membre de la salle, un temps à moins d'une minute de celui de la salle (étirée par son allure) ; celui
  d'un lien direct porte le slot du lien, pas celui qu'a écrit l'émetteur. Le serveur lit de même : un événement ou un
  échantillon mal formé n'est ni relayé ni gardé pour les arrivants (`/health` les compte : `rejected`). Une page d'une
  autre version du protocole est refusée aussitôt, et le dit (« rechargez-la »). Avant : un seul `match`, `tel` ou `dock`
  mal formé figeait l'image de tous les membres (une exception avant le rendu, à chaque image) et le serveur rejouait le
  match à chaque arrivant — reproduit, puis fermé, par `tests/e2e/net-inbound`.
- **Le serveur se défend** (`server/rooms.ts`, depuis le 13 nov. 2026 — RD2) : une adresse crée au plus 10 salles par
  heure (son adresse : le `X-Real-IP` du proxy) ; une salle vide est oubliée 30 jours après son dernier usage ; les
  messages JSON d'une connexion passent par un seau de 120, rempli de 60 par seconde (une page en envoie ~20 par seconde ;
  au-delà, jetés et comptés) ; cinq mots de passe faux d'une adresse pour une salle en dix minutes, puis une
  demi-minute d'attente (« Trop de mots de passe faux ») ; mots de passe gardés salés (argon2id — l'ancien sha256 d'une
  salle encore lu, salé à son prochain bon essai) ; l'identifiant d'appareil d'un membre — la clé de sa place et de son
  monde — ne sort jamais : la liste et le monde montrent un identifiant public, le même à chaque reconnexion (la console
  d'équipage suit un pilote par lui), le copier ne prend la place de personne ; une place reprise garde son rôle, sauf
  s'il reste une place de pilote ; les identifiants du relais TURN, à un membre d'une salle seulement. Chaque défaut a
  d'abord été vu (`tests/net-server-defence.test.ts`, avant la correction : 60 salles d'une adresse, 3 000 événements
  relayés d'un coup, une place prise par l'identifiant publié, un cinquième pilote, ni frein ni expiration).
  Deux onglets d'un même navigateur en partagent l'appareil : le dernier qui rejoint prend la place, et l'autre — son socket
  lâché, « replaced » — quitte la salle et le dit (« La salle a été ouverte dans un autre onglet de ce navigateur : celui-ci l'a
  quittée »), sans se reconnecter (avant le 13 nov. 2026, audit NET-05 : il se reconnectait, reprenait la place, et les deux
  onglets s'expulsaient deux fois par seconde — 12 listes des membres en 3 s, `tests/net-rooms.test.ts`).
  Une place reste à son appareil après une coupure commune (un serveur redémarré) : le monde de la salle retient la place
  de chacun, rendue à son retour, et réservée dix minutes ; avant le 13 nov. 2026 (audit NET-13) chacun reprenait la première
  libre dans l'ordre d'arrivée — les places, qui portent scores, équipes, formations et rôles, s'échangeaient. Ce que la page
  garde d'un joueur par sa place (sa télémétrie, son appareil cédé, l'état de son vaisseau, sa réponse à un ordre) part avec
  lui, et avec la salle (avant : jamais — une place « cédée » le restait dans la salle suivante, son appareil jamais dessiné).
- **L'horloge** (`src/net/clock.ts`) : l'échange de NTP, le décalage du huitième le plus rapide des 64
  derniers échanges ; à moins d'une milliseconde entre deux pages sur une même machine.
- **Les autres** (`src/net/remote.ts`) : affichés un peu dans le passé — assez pour que l'échantillon
  suivant soit là —, une spline d'Hermite entre deux échantillons, prolongés par leur mouvement au-delà du
  dernier (puis un fantôme), un désaccord résorbé en douceur.
- **Le labo réseau** : `#netlab=latence,gigue,pertes` (par exemple `100,20,0.05`) simule un réseau par-dessus
  la liaison.
- **Le robot** (`src/net/bot.ts`) : `bun src/net/bot.ts --room CODE` rejoint une salle et vole un cercle
  au-dessus d'Edwards, 30 échantillons par seconde.

Mesuré sur kerr-mini (deux pages et le robot, `tests/e2e/net-rooms`) : aller-retour 5–7 ms, les
échantillons en retard de 5 ms (95 % : 27 ms), les autres affichés avec 60–75 ms de retard, les horloges des
deux pages à 0,3 ms près.

## Tests

De bout en bout aussi : `tests/e2e/net-fleet`, `net-share`, `net-crew`, `net-board`, `net-coop`, `net-time` (les
vaisseaux ensemble, PLAN-VAISSEAUX N1–N6), `tests/e2e/net-gargantua` (près de Gargantua, par le trou de ver), `tests/e2e/net-dock` (s'amarrer ensemble, les contacts, le monde persistant), `tests/e2e/net-space` (en orbite ensemble, le warp de la salle, les cibles), `tests/e2e/net-walk` (à pied ensemble, un passager), `tests/e2e/net-moon` (à pied sur la Lune, À côté à pied), `tests/e2e/net-formation` (deux Mac en patrouille, la dérive), `tests/e2e/net-formation-ap` (le pilote automatique de formation : rejoindre, virer, accélérer, couper, de loin), `tests/e2e/net-flight` (deux F-35 : vus à 8 km, sur le radar, le lien direct, À côté —
la patrouille, le même écart vu des deux côtés —, la postcombustion vue). Unitaires : `tests/net-server-defence.test.ts` (les défenses du serveur : salles par adresse, inondation, identité,
rôles, mots de passe, expiration), `tests/net-inbound.test.ts` (la frontière d'entrée : chaque type lu, les formes du jeu acceptées et les
mal formées refusées, les échantillons bornés, le slot d'un lien direct, le serveur qui jette et ne rejoue pas, un
écouteur qui lève, la page d'un autre protocole refusée), `tests/net-core.test.ts` (les échantillons, l'horloge sous 200 ms et 5 % de pertes, Hermite au
centimètre, le lissage, le vol du robot), `tests/net-rooms.test.ts` (un vrai serveur : salles, limites, mots
de passe, la place reprise à la reconnexion, la suppression par le propriétaire, les salles gardées après un
redémarrage). De bout en bout : `tests/e2e/net-rooms` (la page solo intacte, une salle depuis le menu pause,
une page par le lien, le robot, les horloges, le départ), `tests/e2e/net-inbound` (le `match`, la télémétrie,
l'amarrage et les échantillons mal formés d'un pair : la page continue de dessiner, l'arrivant ne reçoit pas le
mauvais match).
