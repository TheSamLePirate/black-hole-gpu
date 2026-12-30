# Console Équipage

La page `crew/` est une entrée HTML autonome pour rejoindre une salle depuis un ordinateur, un téléphone ou
une tablette peu puissants. Exemple : `https://samlepirate.org/crew/#join=ABCDEF` (ajouter le sous-répertoire du
site lorsque nécessaire). En développement : `http://localhost:3000/crew/`.

Dans le simulateur : **Réseau → Écrans → Instruments** génère son lien et son QR code. La console demande le
nom, le code et, si nécessaire, le mot de passe. Elle rejoint comme `instruments`, sans occuper un des quatre
sièges de pilote ; elle compte parmi les huit appareils de la salle. Chaque document possède une identité
distincte, conservée pendant ses reconnexions, afin de ne pas remplacer le pilote ou un autre onglet.

## Chargement et données

`crew/index.html` ne charge que `src/crew/main.ts` et sa feuille de style. Il importe le client réseau pur,
le protocole, les mathématiques WGS84 et un fond vectoriel. Aucun moteur de simulation, modèle ou moteur audio du
jeu ; WebGPU n'est demandé qu'à l'ouverture de la vue Globe (l'e2e compte les accès à `navigator.gpu` : aucun au
démarrage). Le build place tous ses fichiers sous `crew/`, en dehors
du précache du simulateur.

**Les morceaux par appareil** ([PLAN-CREW-TOUS-APPAREILS](PLAN-CREW-TOUS-APPAREILS.md) L2) : ce qui ne sert qu'à un appareil (ses cartes
de Systèmes, ses vues, son panneau d'ordres) est une part (`src/crew/craft/<appareil>.ts`, un `CraftPart`), demandée quand un pilote
qui le vole est suivi, puis gardée d'avance dès que la console est au repos dans une salle. Le contour des terres vient aussi à part.
Le site les construit par `scripts/build-crew.ts` (un morceau par part ; la page y est refaite pour demander le bon script de départ, que Bun 1.3.14 peut confondre
avec un morceau partagé) ; le départ de la console garde son plafond (440 000 octets,
`tests/crew.test.ts`). Une part qui ne vient pas est dite par-dessus la vue : « Pas de réseau », avec **Réessayer** ; ou « La console
a été mise à jour », avec **Recharger**, qui ramène dans la même salle (une tablette restée ouverte pendant une mise en ligne
demande un ancien morceau qui n'existe plus). Depuis L5, les vues d'un vaisseau (`craft/space.ts`), la carte système en 3D
(`craft/sysmap.ts`) et l'École (`craft/school.ts`) sont aussi à part : le départ tient en 373 Ko, 66 Ko sous le plafond.

 Le service worker du simulateur laisse passer ces URL et ne les remplace jamais
par sa page principale hors ligne. La console n'installe pas de service worker ; une première ouverture
nécessite donc une connexion.

Les poses existantes alimentent les positions et une télémétrie de secours. Lorsqu'un membre `instruments`
est présent, chaque pilote transmet aussi un événement `instruments` (version 1, au plus 4 Hz). La version 1
ne grandit que par blocs optionnels : une ancienne console les ignore, la nouvelle affiche « indisponible »
pour ce qu'un ancien pilote n'envoie pas.

- les mesures, en SI : altitude (au-dessus de la mer sur Terre, celle de l'altimètre du pilote), vitesse HUD (celle de l'air
  pour un hélicoptère, du sol pour un drone), vitesse verticale, charge, pression dynamique, Mach, flux
  thermique, gaz, fraction de carburant, taux du temps propre ;
- la position géographique et le cap (coordonnées géodésiques WGS84) ;
- `flight` : assiette, inclinaison, cap, route, pente, incidence, dérapage, TAS/EAS/GS, hauteur sol, facteur
  de charge et sa limite, buffeting, incidence de décrochage, vent, secondes avant le sol (GPWS) ;
- `auto` : mode de vol, niveau d'assistance, consignes ALT/CAP/VIT, PC, LNAV/VNAV, tenue, ordre, assistant
  (hub : titre, phase, prochaine étape, progression), voyants AP et A/THR du jeu (`ap`, `athr`, ceux du PCD ;
  absents d'un pilote plus ancien, la console les déduit alors des consignes) ;
- `nav` : point actif, distance, relèvement, ETE, écart latéral, phase VNAV, T/D, consignes, croisière, bingo,
  carburant et temps restants du plan ;
- `sys` : moteur (régime, poussée, PC, débit), carburant (kg, plein), train, volets, aérofrein, STOVL,
  température de coque, bouclier, dommages, masse ;
- `ils`, `orbit` (apogée, périgée, inclinaison, période, temps aux apsides, rayon du corps, demi-grand axe),
  `next` (prochain événement, avec son corps `body` : la console le nomme en français),
  `msn` (objectif de mission), `alerts` (les alarmes du HUD du pilote, dans les deux langues), `warn` (alertes : FLY UP, PULL UP, STALL, GEAR, BINGO, MISSILE, BREAKAWAY…) ;
- `aar` (le ravitaillement en vol derrière TEXACO 11, `controller/aar.ts aarCrew`) : l'étape (rendez-vous ou derrière
  le tuyau), la phase du HUD (PRE-CONTACT, CLEARED, CONTACT, FUEL FLOW, FULL, BREAKAWAY, DEPART), la conduite
  (automatique, assistée, manuelle), le ravitailleur et le côté du tuyau, le carburant transféré et demandé (un exercice
  quand les réservoirs ne le prennent pas), l'écart de la sonde au panier le long du tuyau et hors de son axe, la vitesse
  de rapprochement, le tuyau enfoncé contre sa plage de transfert et son dégagement, les feux du pod, les contacts et les
  ratés, la distance au ravitailleur ;
- `drone` (PLAN-DRONE-SIM-AAA DS11, le drone piloté — `ui/crew-feed.ts droneInstrument`, lu borné par `net/instruments.ts`
  `readDroneBlock`) : ce que montre son OSD — armé ou pourquoi non (les refus de Betaflight), le mode (ACRO, ANGL, HOR, TURTLE, le
  mode d'un drone photo), la batterie (tension, éléments, mAh, % d'un drone photo), les gaz, la hauteur au-dessus du décollage et
  la vitesse sol, le temps armé, les hélices, la distance au décollage, la course (tour, porte, chrono) ; dessiné en carte
  **DRONE** de la vue des systèmes (`crew/draw/drone.ts` : la batterie verte, orange sous 3,5 V par élément, rouge sous 3,3 V) ;
- `heli` (l'hélicoptère piloté — `src/net/instruments-heli.ts`, rempli par `ui/crew-heli.ts`) : rotor, couple par turbine,
  hauteurs et vitesses, carburant, mode de commande et tenues, pilote automatique, destination, tour, élingue ou treuil,
  exercice, et ses systèmes (turbines, huiles, hydraulique, électricité, voyants, pannes) ;
- `sts` (la navette spatiale — `src/net/instruments-shuttle.ts`, rempli par `ui/crew-shuttle.ts`) : le pas de tir et le compte, la
  montée et les abandons encore possibles, la propulsion et le DAP, les ergols par réservoir, la soute, le bras et Hubble, la
  télévision, les systèmes (piles, APU, fréon, cabine, calculateurs, centrales), la rentrée, le pilotage tout automatique ;
- `guide` (`src/net/instruments-guide.ts`, `ui/crew-guide.ts`) : la carte du pilote automatique du pilote, de tout appareil — sa phase,
  ses chiffres, son graphique (trajectoire idéale, couloir, trajectoire volée) ;
- `drx` (le drone au-delà de son OSD) et `foot` (le pilote sorti à pied : où il est, à quelle distance et dans quelle direction est son
  appareil) : `src/net/instruments-drone.ts`, `ui/crew-local.ts` ;
- `exo` (`src/net/instruments-school.ts`, `ui/crew-school.ts`) : l'exercice en cours, quel qu'il soit — leçon, défi, combat, figure,
  qualification, mission, secours, course — : ce qui est demandé, qui pilote, les objectifs, le temps, le résultat ;
- **l'image tactique du pilote** (`pic`, PLAN-RADAR-AAA RD5 — [RADAR.fr.md](RADAR.fr.md)), quatre fois par seconde :
  - chaque piste, la vérité et ce qu'en tiennent ses capteurs, en lignes compactes avec un dictionnaire des noms ;
  - d'abord le verrou, la sélection, les hostiles, les missiles et les leurres ; le reste à tour de rôle ;
  - le faisceau du radar et sa portée ;
  - les deux dernières minutes de chaque traînée pour un crew qui arrive.

  Elle remplace les anciens blocs (la liste radar, `tracks` et le trafic de `traffic`). Ceux-ci ne sont plus envoyés
  que sans image ;
- la route (32 points, avec contraintes d'altitude et de vitesse) et la trajectoire prévue (48 points, avec
  leur temps et leur hauteur géodésique) : pour un avion en vol, son virage actuel prolongé sur 3 minutes
  (pas à pas sur l'ellipsoïde WGS84), sinon la trajectoire de chute libre ou planifiée ;
- à chaque envoi, `tracks` (PLAN-RADAR-AAA RD1) : le combat autour du pilote — ses cibles, unités de mission comprises,
  avec vitesse, cap et id stable (`f:<id>` du combat), **les missiles en vol** (`msl:`) et **les leurres vivants**
  (`cm:`, fusée ou paillettes) —, 48 au plus, les plus menaçants d'abord, placés depuis le plan tangent du pilote par le
  problème direct de la géodésique (`wgs84Direct`) ;
- une fois par seconde, `traffic` et `zones` : le trafic réel (les 64 avions ADS-B les plus proches), les
  unités d'une mission (hostiles, amies, neutres, détruites), les porte-avions, les cibles d'un combat (leur camp
  réel, celui du monde de combat, et leur vitesse ; en mission, celles que ses unités ne montrent pas déjà ; le
  ravitailleur TEXACO 11 y figure en ami, nommé « A330 MRTT »), les
  zones d'objectif et la portée des SAM. La console fusionne les listes de tous les pilotes (sans doublon, la mesure la
  plus fraîche gagnant) et les prolonge **en heure de salle** depuis leur envoi (`net.roomNow() − t` : en pause rien ne
  bouge, en accéléré tout va plus vite d'autant), le long de leur cap et de leur virage (le taux tiré de leurs deux
  derniers caps). Une nouvelle place est prise en 0,2 s, sans saut.
- Les joueurs, dont celui qu'on suit, sont placés par la prédiction de leur piste à l'heure de salle
  (`remotes.track(slot).at`), comme sur les pages des pilotes.
- Un événement de plus de 16 384 caractères serait jeté en silence par le serveur : le client le refuse et le compte
  (`net.sent.oversize`), et l'instantané est allégé avant l'envoi (`fitSnapshot` : le trafic, les corps, les
  trajectoires… ; `netsession.crewCut`).

Les blocs « espace » (PLAN-VAISSEAUX K1, `src/net/instruments-space.ts`), en km et km/s autour de chaque corps, sur
les axes du repère du jeu :
- à chaque envoi :
  - `craft` : l'appareil suivi (avion ou vaisseau, s'il se pose, s'il a un anneau, son état — posé, en vol, suborbital,
    en orbite, orbite de Kerr liée ou non… — et le corps de sa sphère) ; la console choisit son profil, ses vues et ses
    tuiles d'après lui ;
  - `desc` : la descente motorisée d'un vaisseau qui se pose, près d'un sol (sous 60 km, ou posé) : hauteur sol, vitesses
    verticale et horizontale, stationnaire, autopilote, temps avant le sol, point d'atterrissage (distance, portée du
    LPD) ;
  - `state` : position et vitesse autour du corps de la sphère d'influence, son GM, son rayon, sa sphère ;
  - `nodes` : les poussées du plan (dans combien de secondes, Δv prograde · normal · radial en m/s, rôle) ; `burn`
    (Δv restant de la poussée en cours) ;
  - `target` : distance, rapprochement, approche minimale et sa date ; la place d'une station ou d'un vaisseau ciblé
    (la carte système la dessine) ;
  - `sysx` : batterie, bilan, oxygène, épurateurs, équipage, pannes (X3) ;
  - `time` : facteur de temps, horloge de salle, dτ/dt et temps propre ; depuis le départ du vol, le temps de la salle
    et son avance sur celui du vaisseau (`since`, `lag` : le temps propre repart de zéro à chaque vol, l'écart
    « salle − temps propre » n'était que l'âge de la scène) ;
  - `link` : temps de la lumière vers la Terre, coupé derrière le trou de ver ;
  - `ring`, `ports` : l'anneau et les ports de l'Endurance ;
  - `kerr` : du côté de Gargantua, r, E et L ;
  - `att` (nez et haut du vaisseau, axes de sa pose), `dock` (géométrie d'amarrage à moins de 5 km d'un port),
    `land` (le site visé ou le point du LPD, en latitude et longitude sur son corps), `time.met` (temps de
    mission) — PLAN-VAISSEAUX K4.
- une fois par seconde :
  - `traj` : la trajectoire libre (96 points) et la trajectoire planifiée (72 points), découpées par sphère
    d'influence (6 morceaux au plus), avec leur sort (continue, impact, trou de ver) ;
  - `bodies` : le Soleil, les planètes et les lunes du corps visité, depuis la bouche du trou de ver (leur vitesse et
    leur GM : la console en tire leurs orbites) ;
  - `hole` : le côté Gargantua (le trou noir, son spin, Miller et Mann, la bouche, l'Endurance) pour la carte
    système (K3) ;
  - `others` (PLAN-VAISSEAUX N6) : les autres vaisseaux de la salle autour du même corps, en km, 8 au plus, leur nom,
    leur vaisseau et leur couleur (vérifiée à la lecture, remplacée si fautive).
- Les blocs envoyés une fois par seconde sont gardés par la console et remis dans les instantanés suivants (K7 : ils
  se perdaient trois images sur quatre).
- Un instantané lourd tient sous 16 Ko (Endurance en orbite : 8,8 Ko).

Le contrat est `src/net/instruments.ts`. Les tableaux et les textes reçus sont bornés, les valeurs non finies
écartées. Après trois secondes sans pose, les mesures actuelles sont remplacées par des tirets et le signal
ancien est annoncé. Les courbes conservent au plus 2 400 points reçus par pilote (pas d'historique antérieur
à la connexion) ; l'export CSV contient les mesures SI reçues.

## Les vues

Toutes dessinées en canvas 2D, à la demande (nouvelles données, geste, lissage des valeurs reçues à 4 Hz) :
seuls le balayage du radar et une alerte clignotante entretiennent l'animation, à 30 images/s au plus. Le
tampon suit la densité de l'écran, borné à ~4 Mpx.

### Cinq consoles : avion, vaisseau, hélicoptère, drone, à pied

La console prend le profil de l'appareil que pilote le joueur suivi (PLAN-VAISSEAUX K2, `src/crew/profile.ts`). **Une seule
table dit la console de chaque appareil** (`src/crew/craft-table.ts` : son profil, ses vues, ses tuiles ;
[PLAN-CREW-TOUS-APPAREILS](PLAN-CREW-TOUS-APPAREILS.md) L1) : un appareil ajouté au jeu sans sa ligne ne compile pas, et
`tests/crew-coverage.test.ts` tient le reste. Elle lit l'appareil dans le bloc `craft` de l'instantané ; pour un appareil
qu'elle ne connaît pas, sa sorte (`craft.kind`) ; pour un pilote plus ancien, les familles d'ordres (`weapons` signifie le
F-35). Elle change d'elle-même quand le pilote change d'appareil : ses vues, leur ordre, ses tuiles, son
thème et son badge. Une vue commune à tous (la carte, la navigation, le globe, la télémétrie, Commande) est gardée ; sinon la
console s'ouvre sur la première vue du profil.

| profil | badge | vues, dans l'ordre | tuiles |
|---|---|---|---|
| F-35 (tactique, vert phosphore) | `F-35 · TACTIQUE` | **Mission aérienne** (radar et carte côte à côte, bandeau objectif · combat · arme · radar · verrou · emports · alertes ; le panneau d'armes dessous), Vol, Navigation, Radar, Carte, Globe, Tableau, Plan de vol, Systèmes, Télémétrie | altitude, vitesse, vario, Mach, charge, cap, carburant, hauteur sol |
| Vaisseau (contrôle de mission, bleu) | `VAISSEAU · RANGER` | **Tableau** vaisseau (l'orbite en grand, la boule, la colonne de l'ordinateur de vol : Δv, ergols, poussées du plan, prochain événement, cible, systèmes, anneau et ports, horloges, liaison), **Orbite**, **Carte système**, **Boule**, **Amarrage**, **Δv**, **EECOM**, **Chronologie**, **Relativité**, **Sol**, Globe, Télémétrie | Δv restant, ergols, périapside, apoapside, période, prochain événement, charge, dτ/dt, liaison |

| Hélicoptère (H145, EC130 ; ambre) | `HÉLICOPTÈRE · H145 — CDR-2` | Vol, **Stationnaire** (dérive au sol, hauteur, rotor, couple, le câble et sa charge vus de dessus et de profil : `draw/hover.ts`), Navigation, Carte, **Systèmes** (rotor et couple, turbines, carburant et masse, pilote automatique, boîte et hydraulique, électrique, treuil ou élingue, alertes : `draw/heli.ts`), Plan de vol, Globe, Télémétrie | hauteur sol, vitesse air, vitesse sol, vario, couple, rotor, carburant, altitude |
| Navette (bleu) | `VAISSEAU · SPACE SHUTTLE` | celles d'un vaisseau, et les siennes : **Lancement** (compte, pas de tir, montée, moteurs, abandons), **Bras** (de dessus et de côté, articulations, Hubble, télévision), **EECOM** de l'orbiteur, **Rentrée** (site, énergie, approche, aérofreins, parachute, évacuation) : `draw/shuttle.ts` | en orbite celles d'un vaisseau ; **en montée** temps de vol, altitude, vitesse, vario, charge, apoapside, réservoir ; **dans l'air** altitude, hauteur, vitesse, vario, Mach, charge, cap (le Ranger aussi) |
| Drone (vert d'eau) | `DRONE — CDR-2` | **OSD** (l'image du pilote : horizon, batterie, retour, course), **Systèmes** en quatre cartes, Vol, Carte, Navigation, Globe, Télémétrie | hauteur, vitesse sol, vario, batterie, distance au décollage, mode, altitude |
| À pied | `À PIED — CDR-2` | **À pied** (son cap, la direction et la distance de son appareil), Carte, Globe, Télémétrie | vitesse, cap, altitude, distance de l'appareil |

Deux vues sont communes à tous les appareils : **Pilote auto** (le bloc `guide` ; pas pour un hélicoptère ni un drone, dont le pilote
automatique a ses propres cartes) et **École** (plus bas).

**Le panneau d'ordres** sous une vue est celui de l'appareil, jamais d'un autre (`src/crew/panel.ts`) : pilote automatique, FCU,
systèmes ou armes d'un avion ; ordinateur de vol d'un vaisseau ; le Ranger qui vole dans l'air a celui d'un avion sous ses
vues de vol ; un hélicoptère, la navette, un drone et un pilote à pied ont le leur (`src/crew/craft/`, plus bas).

**Les alarmes** (bloc `alerts`) sont celles que l'affichage tête haute du pilote allume, par la même règle
(`ui/hud/alerts.ts`), dites dans la langue de la console ; `warn` garde les mots d'un avion. Un hélicoptère ou un drone n'a
que les siennes : il n'y a plus de « PULL UP » pour un appareil posé sur ses patins.

**Carte système** (PLAN-VAISSEAUX K3, `src/crew/sys3d/`) : le système solaire ou celui de Gargantua en 3D.
- **Navigation** : on la fait tourner en glissant et on zoome en pinçant. On la centre sur le corps de la sphère, le
  vaisseau ou le Soleil. L'échelle est vraie ou logarithmique (les distances au centre compressées : les planètes
  intérieures et extérieures sur un même écran). Deux vues toutes faites : **Dessus** et **Profil**.
- **Notre côté** :
  - le Soleil et les planètes ;
  - leurs orbites, chacune reconstruite autour de son parent à partir de la position, de la vitesse et du GM reçus ;
  - les lunes du corps visité, la sphère d'influence, l'orbite du vaisseau ;
  - la trajectoire libre (cyan) et la trajectoire planifiée (magenta, en tirets), les poussées, la cible.
- **Le côté Gargantua** : le trou noir avec son horizon (noir sous l'anneau de photons), l'ergosphère, l'orbite des
  photons et l'ISCO (rayons de Bardeen pour son spin), les mondes sur leurs cercles, la bouche du trou de ver, le
  vaisseau et sa chute.
- **Prédiction** : un curseur avance le temps (jusqu'à la trajectoire la plus longue reçue, six heures au moins). Les
  corps avancent sur leurs orbites (Kepler) et un fantôme du vaisseau suit sa trajectoire.
- **Rendu** :
  - en WebGPU, demandé à la première ouverture de la vue comme pour le globe : sphères éclairées par l'étoile (leur
    nuit sombre, le halo du Soleil), rubans antialiasés, profondeur (une planète cache l'orbite qui passe derrière
    elle) ;
  - sinon sur le canvas 2D (disques ombrés, du plus loin au plus proche).
- Les étiquettes, la légende et la barre d'échelle sont dessinées par-dessus l'un ou l'autre rendu.

**Les vues vaisseau** (PLAN-VAISSEAUX K4, `draw/navball.ts`, `draw/spaceviews.ts`) :

| vue | contenu |
|---|---|
| Boule | la boule de navigation : l'attitude contre l'orbite (ciel du côté radial extérieur), marqueurs prograde, rétrograde, normal, anti-normal, radial, nœud de manœuvre ; SAS, maintien, autopilote, assiette, vitesses |
| Amarrage | le couloir d'approche vu de côté (cône ±0,3 m + 10 % de la distance), le réticule de face (COAS), distance, rapprochement et sa limite, dérive, axes écartés, rotation relative, phase de l'autopilote ; les pistes des capteurs de l'engin (radar, lidar, liaison) sous les chiffres — et, à plus de 5 km de tout port, leur scope LVLH (V-bar en haut, H-bar à droite, 100 m à 1 000 km) avec leur liste ; une piste touchée : **Cibler** |
| Δv | les poussées du plan bout à bout contre le Δv des ergols, la marge, le réservoir, la poussée en cours |
| EECOM | batterie, oxygène, épurateurs, bilan et autonomie ; chaque panne avec sa checklist (le français du jeu) |
| Chronologie | le temps de mission (MET) ; les poussées, apsides, changements de sphère, approches minimales des 24 h à venir sur un axe en racine carrée |
| Relativité | dτ/dt, « une heure à bord = … sur Terre », β, γ, horloge de salle, temps propre du vol, depuis le départ (Terre) et le temps écoulé en plus sur Terre (`time.lag`), r · E · L côté Gargantua, liaison |
| Sol | le corps survolé en projection orthographique autour du vaisseau : grille, terminateur, trace au sol, point d'atterrissage (et sa redésignation au LPD). **Toucher un point le désigne pour l'atterrissage** (`sp.lpd`, pendant un atterrissage motorisé sous 5 km). Côté Gargantua : « Posé sur Miller », « Autour de Mann » |
| Descente | (vaisseaux qui se posent ; la deuxième vue du Lander) la hauteur sol sur un ruban, sa tendance, les vitesses verticale et horizontale, le temps avant le sol, le stationnaire ou l'atterrissage piloté, ergols et Δv ; le point d'atterrissage vu de dessus autour du vaisseau et la portée du LPD ; posé : « POSÉ · LUNE » |

Le Tableau vaisseau montre la boule à la place du PFD. Il faut pour cela les blocs `att` (nez et haut du vaisseau, axes
de sa pose), `dock`, `land` et `time.met` de l'instantané.

**Une console par vaisseau** (AUDIT-CREW priorité 4, `profile.ts craftViews/craftTiles`) :
- le **Lander** : Tableau, **Descente**, Sol en tête ; tuiles hauteur sol, vario, vitesse horizontale, ergols, Δv ; dans
  l'ordinateur de vol, le panneau **Descente** passe en premier quand il est bas au-dessus d'un sol (stationnaire,
  « Atterrir ici », le point d'atterrissage déplacé de 100 m devant, derrière, à gauche, à droite) ;
- le **Ranger** (il se pose aussi) : la Descente après le Sol ;
- l'**Endurance** (elle ne se pose jamais) : ni Descente ni panneau Descente, ni atterrissage, décollage, rentrée ou
  stationnaire dans ses autopilotes ; une tuile Anneau (tr/min) ;
- tous : le panneau **Flotte** (N1) — chaque autre pilote de la salle et trois ordres (« Rejoins-moi », « Maintiens-toi
  sur moi », « Amarre-toi à moi », `sp.fleet`) que le pilote suivi lui envoie ; l'autre reçoit sa carte Accepter / Refuser.
- **Posé** : l'Orbite et la Descente disent « POSÉ » et où, les tuiles Périapside et Hauteur sol « posé ».
- **Côté Gargantua** : l'Orbite dessine le trou de dessus (horizon, ergosphère, orbite des photons, ISCO pour son spin),
  ses mondes, la chute du vaisseau, et r · E · L (orbite liée si E < 1, non liée, chute dans l'horizon) ; autour d'un
  monde (Miller, Mann…), son orbite d'après ses apsides. La Boule le dit (« pas de boule orbitale »), l'Amarrage dit
  « AMARRÉ · ENDURANCE » quand c'est le cas.
- **Carte système** : les autres vaisseaux de la salle (à leur couleur) et une cible station ou vaisseau (l'ISS) y sont
  dessinés.

**Orbite** : la conique autour du corps de la sphère, vue de dessus de son plan (périapside en haut), reconstruite à
partir de l'état reçu (`src/crew/orbitmath.ts`) ; le corps à l'échelle, Pe et Ap avec leurs hauteurs, le vaisseau,
les poussées du plan là où elles tombent (Kepler), la branche d'une hyperbole et la trajectoire libre dans la
sphère ; les éléments à côté. **Les autres vaisseaux de la salle** autour du même corps (bloc `others`, N6) y sont
dessinés dans le plan de l'orbite suivie, à leur couleur, avec leur nom et leur vaisseau (pas encore sur la carte
système 3D).

| vue | contenu |
|---|---|
| Tableau | PFD + ND ; sur grand écran aussi la carte et le plan de vol. Toucher un panneau l'ouvre |
| Vol (PFD) | horizon, échelle de tangage, inclinaison et dérapage, vecteur vitesse, rubans vitesse (consigne, tendance) et altitude (consigne, sol), vario, cap (consigne, route, point actif, objectif), FMA (la phase AAR à la place du mode pendant un ravitaillement), ILS, **barres du directeur de vol** (vertes, « FD » : le guidage de l'approche du F-35 ou le FD de l'A320 — PLAN-APPROCHES AP7b), hauteur radio, G, α ; derrière le ravitailleur, le panneau AAR sur l'horizon |
| Navigation (ND) | arc cap en haut ou rose nord en haut, route (branche active magenta), T/D, prédiction, vent, trafic façon TCAS (hauteur relative), navires, unités, zones, joueurs, pistes radar |
| Carte | la carte du jeu (relief, mers, routes, noms ; Terre, Lune, Mars, mondes de Gargantua), le relief à la hauteur de l'appareil en ambre et rouge, zoom continu ; traînée colorée par l'altitude, prédiction minutée, plan, zones, tous les contacts, joueurs ; étiquettes sans chevauchement |
| Globe | la Terre photographiée : NASA Blue Marble (relief ombré et bathymétrie) le jour, Black Marble (lumières des villes) la nuit, terminateur à l'heure du simulateur du pilote (`sun` dans l'instantané), limbe assombri, halo de l'atmosphère, étoiles — en WebGPU (textures 4 096 px avec leurs mipmaps), sinon sur le processeur (2 048 px, une image par changement de vue), sinon (hors ligne) le globe vectoriel |
| Radar | deux filtres de l'image du pilote (RD6). **Capteur** : ce que tiennent ses capteurs, aux couleurs de leur IFF, son vrai secteur de ±60° et son faisceau. **Partagé** : toute la vérité, estompée hors de ses capteurs, sans faux balayage. Les **missiles** (trait, temps, LEURRÉ, SPLASH/RATÉ), les **leurres**, les avis TCAS ; la liste par menace puis distance ; la portée par les pas du jeu (molette ; le pincement se cale sur le plus proche), gardée avec le nord et la vue ; les **terrains** (PLAN-APPROCHES AP6) et l'approche choisie ou volée, un terrain, un axe ou un seuil touché la choisit (`app.select`, les pistes gardant la priorité) |
| Approche | (PLAN-APPROCHES AP6) l'approche choisie ou volée comme une carte d'approche, produite par nous : la vue en plan (la finale vers le haut, la piste, le cône du localizer, les repères et leurs altitudes, la jonction, la remise de gaz, l'attente, l'avion en direct), les mots (l'approche, sa source, ses repères, le relief le plus haut sous la finale — pas une MSA publiée —, pourquoi elle est choisie), le profil vertical ; les appels de l'approche (alignement, glide, minimums, arrondi, toucher, remise de gaz) dits dans la console et gardés dans la boîte APP |
| Systèmes | moteur, carburant (bingo, autonomie, rayon, à l'arrivée), **ravitaillement en vol** (phase, conduite, feux du pod, sonde → panier, hors axe, rapprochement, tuyau enfoncé sur sa plage, carburant transféré, contacts et ratés), configuration, charge/incidence, structure, pilote automatique et assistance, orbite, alertes |
| Plan de vol | profil vertical (niveaux, contraintes, T/D, hauteurs prévues) et branches (distance, ETE, ETA, altitude, vitesse), carburant à l'arrivée |
| Télémétrie | une mesure (min/moy/max, curseur) ou quatre empilées |

Unités : métrique par défaut, impérial en option (bouton de l'en-tête ou TARS) ; seul l'affichage change.

### Langue : français ou anglais

La console parle français ou anglais (`src/crew/lang.ts`). Par défaut, elle prend la langue du navigateur ; on la
change au lobby (« Langue ») ou par le bouton FR/EN de l'en-tête, et le choix est gardé (`kerr.crew.lang`). Tout est
redessiné aussitôt : la page, les vues et leurs notes, les tuiles, les panneaux, le MCP et l'ordinateur de vol, les
checklists de panne (celles du jeu, en anglais et dans leur traduction française), les phases de l'autopilote
d'amarrage, le journal de bord, les nombres (1 234,5 ou 1,234.5).

- La console garde son propre petit module de langue : les dictionnaires du simulateur alourdiraient son bundle.
  Chaque texte est une paire écrite là où il sert, `L("…", "…")`. Un test (`tests/crew-lang.test.ts`) refuse tout texte
  français hors d'une paire dans `src/crew/`.
- **Les réponses du pilote arrivent dans la langue de la console**, quelle que soit celle du pilote. L'ordre porte la
  langue de la console (`crew-cmd.lang`). Le pilote y répond : ce qui a été demandé, les refus de ses contrôles, et les
  mots de ses outils, traduits par ses dictionnaires (`translateTo` dans `src/i18n.ts`, gabarits `{0}` compris).
- L'accusé porte aussi les arguments de l'ordre (`crew-ack.args`). Chaque autre écran redit donc la ligne du journal
  dans sa propre langue et ses propres unités.

### Géodésie

Tout ce qui touche la Terre passe par WGS84 (`src/system/ellipsoid.ts`) : distances et azimuts par
`wgs84Inverse` (Andoyer–Lambert sur l'ellipsoïde, azimut dans l'est/nord géodésique), décalages locaux par
`wgs84Offset` (rayons de courbure), hauteurs géodésiques. La carte utilise Web Mercator (EPSG:3857, `src/chart/mercator.ts`,
définie sur les coordonnées WGS84). Les autres corps sont des sphères ; ceux que la carte du jeu connaît ont leur sol, une grille situe
la trace sur les autres. Les positions inertielles ne sont jamais interprétées comme terrestres ; sans position
géographique fournie par le pilote, la vue l'indique, et les distances locales de Gargantua sont indisponibles.
Les vues relatives ne comparent que des poses dans le même corps et le même repère.

### Le globe

`src/crew/draw/earth.ts`. Les deux images équirectangulaires viennent de GIBS (NASA, WMS EPSG:4326, CORS) à la
première ouverture du Globe : 2 048 px d'abord (le serveur les dessine à la demande : ~1 s), puis 4 096 px pour
WebGPU en arrière-plan. Chaque pixel du disque est ramené à sa latitude et sa longitude (l'orthographique inverse),
le niveau de mip choisi d'après l'empreinte du pixel (pas de couture à l'antiméridien). Le crédit « Imagerie NASA
Blue Marble · Black Marble (GIBS) » s'affiche avec l'image.

### Fond de carte

La carte du jeu ([MAP.md](MAP.md), [PLAN-CARTES-AAA](PLAN-CARTES-AAA.md)), par `src/crew/draw/basemap.ts` : une part de la console (13 Ko),
demandée quand une carte est affichée ; ses tuiles sont peintes par le worker du site (`../chart-worker.js`). Si ce worker manque, la page les
peint elle-même. Noms droits, dans la langue de la console, jamais sur un appareil ni une étiquette. Crédit des sources toujours visible.
Hors ligne, la carte garde le fond vectoriel Natural Earth (continents remplis). `__crew.map()` dit ce qui est dessiné. Jusqu'au 30 déc. 2026,
c'était l'image d'OpenStreetMap assombrie.

## Les postes : à bord ou au sol (vaisseaux)

Au lobby, l'équipier choisit son poste (PLAN-VAISSEAUX K5, `src/crew/station.ts`). Son indicatif suit son nom dans la
salle (« Brand · FIDO ») et la console vaisseau s'ouvre sur la vue de son poste.

| poste | lieu | s'ouvre sur |
|---|---|---|
| Copilote (CDR-2) | à bord | Tableau |
| Navigateur (NAV) | à bord | Carte système |
| Ingénieur de bord (ING) | à bord | EECOM |
| FLIGHT — directeur de vol | sol | Tableau |
| FIDO — dynamique de vol | sol | Orbite |
| GUIDO — guidage | sol | Boule |
| EECOM — systèmes | sol | EECOM |
| CAPCOM — communications | sol | Chronologie ; les tonalités Quindar à chaque prise de parole (2 525 Hz à l'ouverture, 2 475 Hz à la fermeture) **mêlées à sa voix** : toute la salle les entend |

- **Les droits** : tous les postes peuvent tout ordonner (décision du 2026-10-21) ; le poste choisit la vue d'accueil et
  l'ordre des panneaux.
- **À bord, sur accord du pilote** (2026-10-21) : une console à un poste de bord qui suit un vaisseau demande au pilote
  (`crew-aboard`). Sa carte : Accepter / Refuser (`crew-aboard-ok`). Acceptée, elle est en direct ; en attente ou refusée,
  elle est au sol. L'instantané porte les consoles acceptées (`caps.aboard`). Un avion n'a pas de délai : rien à
  demander.
- **Au sol**, la console reçoit les instantanés en retard du délai de la lumière ; ses ordres et leurs réponses
  partent en retard de la même façon.
  - **Le délai est tenu par le jeu du pilote** (`caps.hold`) : il retient les ordres et les messages d'une console non
    acceptée à bord du temps de la lumière, quoi qu'elle ait fait (elle les lui envoie donc tout de suite ; à un pilote
    plus ancien, elle les retarde elle-même).
  - **Le délai est un réglage de salle, celui de son créateur** : *Réseau › Délai lumière vers le sol* (réel, un
    dixième, aucun) chez celui qui a créé la salle part en `room-delay`. Le serveur vérifie son jeton de création, le
    retire, et rejoue la valeur aux arrivants. Sans valeur de salle (ou un serveur plus ancien), chaque pilote garde la
    sienne. L'instantané en porte la valeur (`link.delay`).
  - Exemples : la Lune 1,3 s, Mars plusieurs minutes. Pour les longs délais, la file ne garde qu'un instantané par
    seconde.
- **Derrière le trou de ver**, la liaison est coupée pour le sol.
  - Plus rien de neuf n'arrive. Les ordres sont refusés : par la console, et par le jeu du pilote s'ils lui arrivent
    quand même.
  - Les messages sont enregistrés ; ils partent au retour de la liaison, avec leur âge (« Message enregistré de Brand ·
    CAPCOM (il y a 2 h 10) : … »).
  - **La voix** est coupée entre le sol et ce vaisseau, des deux côtés. Elle n'est **jamais retardée** (décision du
    2026-10-21).
- **Message à l'équipage** (panneau Équipage) : un texte de 280 caractères au plus pour le pilote suivi. En direct à
  bord, en différé depuis le sol. Le pilote le reçoit en toast (`crew-msg`).
- Le badge indique le poste et la liaison (« VAISSEAU · RANGER — FIDO · POSTE AU SOL +2 S », en rouge quand la liaison est
  coupée). La ligne d'état indique les mesures différées.
- Un poste au sol reconnaît un vaisseau déjà derrière le trou de ver à son dernier mot (son profil, son badge, sa
  carte) : « Liaison coupée — derrière le trou de ver : son dernier mot » (K7).
- Pas de messages vocaux enregistrés : la voix n'a pas de délai (décision du 2026-10-21) ; derrière le trou de ver, le texte
  seulement.

## Un appui, un ordre (28 déc. 2026)

`src/crew/press.ts` tient trois règles pour toute la console, même sur une page lente :

- **rien n'est redessiné sous le doigt** : `refresh()` attend que le bouton pressé soit relâché et son clic donné (1,5 s au plus, pour
  qu'un bouton tenu — parler, tirer — n'arrête pas l'écran). Avant, une liste qui changeait pendant l'appui remplaçait le bouton, et
  l'ordre se perdait (« AGENT 1 » de l'ECAM pendant son compte à rebours) ;
- **un bouton tenu répète après 0,4 s**, puis toutes les 140 ms ; une répétition en retard laisse d'abord lire le relâchement. Avant,
  un appui court sur une page bloquée comptait double (l'altitude du FCU) ;
- **une liste ouverte ne bouge pas sous le doigt** (`SteadyList` : contacts, pannes, flotte) : ce qui part reste à sa place, inerte, ce qui
  arrive va à la fin ; l'ordre donné (les contacts par distance) revient à la fermeture. Avant, le contact ou la leçon d'à côté était pris.

Preuve : `tests/crew-press.test.ts`, les deux premiers défauts injectés.

Quatre autres règles des panneaux (`src/crew/craft/host.ts`) :

- **un bouton sans objet n'est pas montré** (`Shown`) : pas de compte à rebours sans pas de tir, rien à quitter sans course ni exercice ;
  dans une boîte ouverte, il attend sa fermeture pour partir ou paraître, et une liste d'exercices se ferme quand l'un d'eux commence ;
- **un menu de la carte n'offre que ce que l'appareil peut recevoir** : un hélicoptère qui touche un aérodrome ou un navire peut y aller, un
  avion y choisit une approche, un drone n'a pas de plan de vol ;
- **ce que le jeu du pilote dit sur demande est à un seul appareil** (`ToldDesk`) : au changement d'appareil, les listes de l'ancien
  disparaissent et une réponse tardive n'est pas prise pour la sienne (`tests/crew-told.test.ts`) ;
- **une boîte qui défile le montre** par un « ⌄ » en bas.

L'explorateur `tests/verify/crew-craft-explore.test.ts` presse chaque bouton de ces panneaux sur le vrai contrôleur.

## Les postes d'un avion : plusieurs tablettes, un cockpit (CK1, 2 déc. 2026)

Sur un avion (le profil « jet »), chaque console choisit son **poste** dans l'accueil, comme sur un vaisseau : **Copilote** (pilote 2),
**Navigateur**, **Ingénieur de bord** (systèmes), **Armes et capteurs** (WSO), **Chef de patrouille** (LEAD), **Radio** (COMM)
— `src/crew/post.ts` `JET_POSTS`. Chacun a **ses vues, dans son ordre** (le WSO : mission aérienne, radar, carte, commande, ND ; le
navigateur : plan de vol, ND, carte, approche, globe ; le LEAD : commande, carte, mission aérienne, radar, plan…) ; un poste au sol
(FLIGHT, CAPCOM…) garde toutes les vues.

**La phase de vol** (`phaseOf` : au sol, décollage, croisière, combat — les armes actives et un hostile connu —, approche) s'affiche
dans le bandeau (« F-35B · WSO · COMBAT ») ; à chaque changement de phase, la vue du poste pour cette phase s'ouvre d'elle-même (le WSO
et le LEAD sur la mission aérienne au combat, le navigateur sur la carte, l'approche à l'approche…), le choix de l'équipier restant
jusqu'au changement suivant. Le bouton **AUTO · <phase>** au bout des vues coupe ou rétablit ce suivi (« (MANUEL) » dans le bandeau) ;
réglage gardé par tablette.

**La reprise** : le poste et la dernière vue de chaque poste sont gardés par la tablette (`kerr.crew.station`,
`kerr.crew.view.jet.<poste>`) — une tablette rechargée ou reconnectée revient sur son poste et sa vue.

**Plusieurs tablettes, sans conflit** : chez le pilote, les ordres des équipiers s'exécutent **un à la fois, dans leur ordre
d'arrivée** (`ui/crew-exec.ts`) — avant, deux ordres simultanés mélangeaient leurs réponses (celle du navigateur disait l'ordre du LEAD).

## Le FCU de l'A320 et le plan de vol depuis la tablette (CK2, 2 déc. 2026)

Sous les vues de vol d'un avion (PFD, tableau de bord, **ND et approche** depuis CK2), la console montre le panneau de son
autopilote. Pour le F-35, c'est son MCP : AP, A/THR, LNAV, VNAV, les trois sélecteurs, les modes (orbite, attente, suivi de terrain),
l'approche, le ravitaillement et la remise de gaz, comme sa page AP du PCD. **Pour l'A320, c'est désormais tout son FCU**
(`controller/fcu-acts.ts`, l'ordre `ap.fcu`) :

- **la FMA** en tête, cinq colonnes : la poussée, le mode vertical (engagé en vert, armé en cyan), le latéral, l'approche
  (APPR, LOC), et AP1/AP2, les FD et l'A/THR ;
- **les quatre boutons** SPD/MACH, HDG/TRK, ALT et V/S/FPA. − et + présélectionnent (les crans partent ensemble quand le doigt
  se pose, maintenus : de dix en dix). **PUSH** passe en géré (fenêtre en tirets, point ●) : HDG poussé, c'est NAV ; ALT poussé,
  CLB/DES sur les contraintes du plan ; V/S poussé, une mise en palier. **PULL** passe en sélecté : ALT tiré, OP CLB/DES ; V/S
  tiré, la V/S du moment ;
- **les boutons**, allumés comme ceux du pilote : AP1, AP2, A/THR, LOC, APPR, EXPED ; SPD/MACH, HDG-V/S/TRK-FPA, le pas de
  l'altitude (100/1 000 ft), FD1, FD2.

Ce sont les mêmes appels au FMGC que le FCU du cockpit 3D (`a320/deckgame.ts`), et ceux de TARS (`jet_autopilot`, paramètres
`fcu*`). L'instantané du pilote porte le bloc `fcu` (fenêtres, voyants, colonnes de la FMA) pour l'A320 seulement. Un AP refusé
(au sol avant le RWY, sous 100 ft après le décollage) est dit refusé.

**Le plan de vol** se modifiait déjà au doigt (PLAN-CREW-ACTIONS A2). Un point touché permet : direct, contraintes d'altitude et de
vitesse, supprimer, glisser pour déplacer ; et depuis CK2, **attente sur ce point** (le circuit d'attente sur le point, axe
d'arrivée selon la branche qui y mène). Pour le F-35 seulement : l'attente de l'A320 est celle de son MCDU, qui le dit. Les procédures
et l'approche (choisir, armer, ILS, remise de gaz) sont dans le panneau APP.

## Les systèmes d'un avion : ECAM, pannes, dégâts (CK3, 2 déc. 2026)

Sous la vue **Systèmes** d'un avion (le synoptique), la console montre un panneau **Systèmes** (`controller/jsys-acts.ts`, bloc `jsys`
de l'instantané) :

- **l'ECAM de l'A320**, comme son E/WD :
  - les voyants **MASTER WARN** (rouge) et **MASTER CAUT** (ambre), qui s'éteignent d'un appui ;
  - les alarmes et leurs procédures, aux couleurs de l'ECAM, avec les mémos à droite ;
  - le panneau de commande : **CLR, RCL, STS, EMER CANC** ;
  - la page **STATUS** et les systèmes inopérants, puis les pannes en cours.
- **Chaque ligne de procédure faisable a son bouton FAIRE** (`a320/ecam-acts.ts`). La ligne est lue avec l'alarme dont elle relève :
  « -AGENT 1....DISCH » sous ENG 1 FIRE, c'est l'agent 1 du moteur 1, même sous une condition « •IF FIRE AFTER 23 S: ». Le bouton
  agit sur l'interrupteur du panneau supérieur que la ligne nomme : ENG MASTER, FIRE P/B, AGENT des moteurs et de l'APU, DISCH des
  soutes. **Les manettes restent au pilote** : leur ligne est marquée PILOTE (« tout sauf le manche » les lui garde jusqu'à CK5).
- **Le jeu du pilote vérifie chaque ordre contre son ECAM du moment.** La ligne doit encore y être, avec le même texte ; sinon il
  répond « No longer on the ECAM », et l'équipier appuie de nouveau quand sa tablette s'est mise à jour (elle a un quart de seconde
  de retard). Un bouton-poussoir est relâché après la première image des systèmes qui l'a vu, et non au bout d'un délai ;
  l'extincteur du jeu fait désormais de même.
- **Les dégâts par zone** (F-35, A320) : intégrité de chaque zone, feu ou arrêt de chaque moteur, bouteilles, fuite, train bloqué,
  et le bouton **Extincteur** (`sys.extinguish`, l'action `extinguish` de TARS).
- **Le synoptique de l'A320** a ses propres cartes : les deux moteurs (N1 sur cadran, N2, EGT, débit ; un moteur arrêté en ambre),
  l'hydraulique (vert, bleu, jaune, en psi) et l'électrique (AC 1, AC 2, AC ESS, DC 1, DC 2, DC ESS) ; le voyant STOVL ne s'affiche
  que sur le F-35.

TARS a les mêmes actions (outil `ecam` : lire, faire une ligne, presser un bouton).

## La flotte et le combat sur la carte (CK4, 2 déc. 2026)

Sur la **Carte** et dans la **Mission aérienne** d'un avion, la console demande la flotte au pilote toutes les deux secondes
(`crew-fleet`). Elle dessine chaque membre : un losange avec son nom, son ordre en pointillé cyan (ligne vers son point, cercle d'orbite,
point d'attente, branches d'une route, terrain d'atterrissage) et **la cible que l'équipe lui a donnée**, en trait magenta
(`crew/draw/fleet.ts`). Les ordres se donnent au doigt, par les actions de l'outil `fleet` (les mêmes que la roue et la vue
Commande) :

- **un membre touché** (sa piste `wng:k`) ouvre un menu : en formation, attente ici, orbite ici, atterrir au plus près, suivre mon plan,
  lui donner la cible du pilote, lui retirer sa cible, prendre en main. Pour un appareil, il y a aussi « Intercepter » (l'interception
  par le F-35 du pilote) ;
- **un point touché** ouvre un menu avec « Envoyer <membre> ici » (aller au point, puis orbiter dessus) ;
- **une piste hostile touchée** ouvre un menu avec « Donner à <membre> » (la cible donnée à un F-35 de la flotte).

Le panneau armes (radar, arme, verrou, tir, canon, leurres) et le ravitailleur du panneau AAR (PLAN-CREW-ACTIONS, P2) complètent le
combat depuis la tablette.

## La manette depuis la tablette, jamais le manche (CK5, 2 déc. 2026)

Décision de Sam : « tout sauf le manche ». Sous le panneau d'autopilote, un bloc **MANETTE** (ordre `fly.lever`) :
- **sur le F-35** : glissière, pas de −5 % et +5 %, **PC** (postcombustion, manette pleine) et **STOVL** (la conversion, refusée
  au-dessus de 128 m/s, et dite refusée) ;
- **sur l'A320** : les crans **IDLE, CL, FLX/MCT, TOGA**.

**Le pylône de l'A320** (28 déc. 2026, vue Systèmes, `src/net/crewcmd-a320.ts`, bloc `a32`) : volets 0, 1, 2, 3, FULL, aérofreins, spoilers sol armés ou non, autofrein (MAX au sol seulement, comme au cockpit), frein de parc, inverseurs. Chaque bouton est allumé comme le levier du pilote.
Les spoilers sol armés sortent au toucher, manettes au ralenti ; sans armement, seulement avec les inverseurs (`src/a320/spoilers.ts`).

Bouger la manette coupe l'A/THR, comme la main du pilote. Le train, les volets et l'aérofrein étaient déjà sur la tablette. Il n'y a
pas de trims : les commandes de vol électriques des deux avions trimment seules.

**La sécurité** (`net/lever-guard.ts`) :
- **un seul poste tient la manette** : un autre poste qui l'actionne dans les 10 s est refusé (« Manette tenue par Ana ») ;
- **le pilote d'abord** : si la manette a bougé depuis le dernier réglage de l'équipage (touches, HOTAS), elle est au pilote, et
  l'équipage est refusé pendant 5 s (« Le pilote a la manette »).

Le manche, le palonnier et les touches restent interdits (`NEVER`).

**Latence mesurée** sur kerr-mini (e2e `crew-lever`, 10 appuis réels, 2 déc. 2026) :
- de l'appui sur la tablette à la manette du pilote : médiane 149 ms, 95ᵉ centile 247 ms ;
- jusqu'au retour de la valeur sur la tablette : médiane 478 ms, 95ᵉ centile 534 ms. Le retour attend l'instantané suivant
  (quatre par seconde).

## La vue 3D d'un avion (CK6, 2 déc. 2026)

**Vue 3D** (`crew/draw/view3d.ts`), chez le copilote, le chef de patrouille et sur tout poste au sol. C'est une petite 3D dessinée au
canevas, sans carte graphique, ni tuile, ni maillage. Trois cadrages au choix dans la barre de la vue :
- **Attitude** : l'avion de près, avec son assiette et son inclinaison, un anneau d'horizon à sa hauteur et sa trajectoire ;
- **Formation** : les membres de la flotte à leurs places et leurs hauteurs, avec un trait jusqu'au sol. La caméra se cadre sur leur
  écart ; les silhouettes grossissent avec lui, les places restent exactes ;
- **Approche** : l'approche choisie vue de côté et à l'horizontale, avec la piste, la pente de 3°, le relief sous la finale et
  l'avion. Les **hauteurs sont exagérées ×4**, et la vue l'indique.

On glisse pour tourner, on pince pour zoomer. **Coût mesuré** sur kerr-mini (e2e `crew-3d`, environ 110 images par cadrage) :
0,1 ms de dessin par image en médiane, 0,2 à 0,3 ms au 95ᵉ centile, pour 90 à 150 segments.

## Les actions vaisseau (K6)

Sous chaque vue de la console vaisseau, l'ordinateur de vol propose ses panneaux. Le premier est celui du poste, mis en
avant : Systèmes pour EECOM et l'ingénieur, Manœuvre pour FIDO et le navigateur, Tenue pour GUIDO, Autopilote pour
FLIGHT.

| panneau | ordres |
|---|---|
| Tenue · Autopilote · Manœuvre · Mission · Plan | comme avant (PLAN-CREW-ACTIONS) |
| **Cible** | `sp.target` : un corps, la station, un vaisseau par son nom |
| **Amarrage** | `sp.dock` : maintien à poste (`keep` : l'engage seulement, jamais un désamarrage — amarré, refusé avec sa raison, contrairement au ⇧8 du pilote), désamarrer (`undock`), faire le plein, mode RCS |
| **Systèmes** | chaque panne en cours avec sa checklist. Les cases sont **partagées** avec la tablette du pilote (`sys.step`) ; l'action (isoler le bloc, rallumer, passer sur la centrale de secours…) n'est permise qu'une fois toutes les étapes cochées (`sys.fix`) |
| **Anneau** | `sp.ring` : l'anneau de l'Endurance plus ou moins vite |
| **Descente** | (vaisseaux qui se posent) stationnaire, atterrir ici, le point d'atterrissage déplacé de 100 m (`sp.lpd {fwd, right}`) ; sur la vue Sol, un point touché (`sp.lpd {lat, lon}`) |
| **Flotte** | `sp.fleet {order, slot}` : un ordre de flotte à un autre pilote de la salle (rejoindre, maintien, amarrage) |

- **Carte système** : toucher un corps ouvre un menu : « Prendre pour cible », « Mission vers … — aperçu ».
- **Orbite** : on fait glisser une poussée du plan le long de l'orbite. Son nouveau temps s'affiche pendant le geste
  (Kepler) et la poussée est déplacée d'autant (`sp.node`).
- Comme toujours, « tout sauf piloter » : liste blanche, verrou du pilote, 4 ordres par seconde — bornés dès leur arrivée chez le pilote (une rafale de 8 par écran, 16 au plus en attente du délai lumière ; au-delà, abandonnés sans réponse : audit NET-25, 13 nov. 2026). Un ordre refusé l'est
  avec sa raison, dans la langue de la console (français ou anglais).
- **Un « ✓ » veut dire que c'est fait** (V8, 8 déc. 2026). Un mode du F-35 (ravitaillement, orbite, hippodrome, suivi de
  terrain) et une approche ILS sont jugés par ce qu'ils ont engagé, pas par leurs mots. Avant, sur l'A320 ou sur le jet
  abandonné après éjection, le refus de l'arbitre (« Tanker: the F-35's », « Ejected: … ») revenait en vert. L'explorateur
  `tests/verify/crew-explore.test.ts` le vérifie sur le vrai exécuteur, avec CREW-1…6 :
  - une seule réponse par ordre, et jamais deux fois pour le même ordre ;
  - le verrou du pilote tient ;
  - un refus ne change rien ;
  - un « ✓ » est vrai ;
  - le pilote passe d'abord sur la manette.

## L'École : les exercices de chaque appareil (L5, 28 déc. 2026)

La vue **École** (`src/crew/craft/school.ts`) montre l'exercice en cours et, sinon, les listes de ceux de l'appareil avec leurs records :
leçons, défis et combats, missions, vues d'exception du F-35 ; leçons, défis et missions du vaisseau piloté ; secours et leçons d'un
hélicoptère ; leçons et courses d'un drone. L'A320 n'a pas d'exercice dans le jeu : la vue le dit.

- Un ordre passe par les outils du jeu (`lesson`, `mission`, `f35`, `helicopter`, `drone`), les mêmes que TARS. Un chapitre de
  la campagne encore fermé l'est aussi ici, avec sa raison.
- Un équipier ne change jamais l'appareil du pilote : l'exercice d'un autre appareil est refusé, en disant lequel il faut.
- « ✓ » veut dire que l'exercice est en cours chez le pilote.

**Une alarme touchée** dans le bandeau dit **pourquoi** elle est allumée et **quoi faire**, avec les mots du jeu (`ui/hud/alerts.ts`).

## Commandes tactiles et radio

Toutes les commandes sont accessibles sans clavier ni survol, en portrait et en paysage. Glisser déplace la
carte ou tourne le globe ; pincer règle le zoom ou la portée. Des boutons permettent aussi de zoomer,
déplacer, recentrer, suivre, ajuster la portée et sélectionner les joueurs ou les contacts. La télémétrie
propose le choix de la mesure, de la durée, la consultation figée, un curseur tactile et le CSV.

**Écouter** active la réception sans demander le microphone. **Activer le micro** demande la permission ;
le microphone reste silencieux jusqu'à la commande de transmission. Maintenir **Parler** pour émettre,
relâcher pour couper, ou choisir **Toucher pour parler** pour une commande à bascule. Le bouton est aussi
utilisable au clavier (Espace/Entrée) ou par activation accessible. Le volume et la coupure sont réglables
par membre. Les deux modes de transmission ne sont pas enregistrés comme un micro ouvert au prochain accès.

Une annulation du geste, la perte de capture, la perte de focus de la fenêtre, une page masquée, la coupure du
microphone ou la perte de connexion ferme la transmission. Une permission obtenue après annulation ne peut
pas ouvrir le micro. Une reconnexion exige une nouvelle commande. Une seconde main peut manipuler la carte
pendant que la première tient le bouton radio.

Le transport est le WebRTC existant : signalisation par le serveur de salle, STUN et TURN configuré sur ce
serveur. La voix n'a pas de repli WebSocket. Le microphone nécessite HTTPS (localhost accepté) et une
permission ; l'audio peut nécessiter une interaction explicite, notamment sous Safari. L'arrière-plan et
la reprise après verrouillage doivent être vérifiés sur l'appareil cible ; aucune continuité d'émission
en arrière-plan n'est promise.

Dans le simulateur classique, le réglage radio existant qui coupe les appareils du même réseau s'applique
aussi à la voix d'une console sur ce réseau. Le désactiver côté pilote si cet appareil doit être entendu.

## Agir à bord : tout sauf piloter

Depuis la console, un équipier commande à bord du pilote qu'il suit ce que ferait un copilote, un navigateur
ou un officier systèmes d'armes — jamais le manche, la manette des gaz, le mode de vol ni une touche libre
(plan et audit : `docs/PLAN-CREW-ACTIONS.md`). Tout membre entré comme **Équipage** peut agir, sans validation
du pilote ; le pilote voit un toast « Ben (équipage) : train sorti » et garde un **verrou général** : Réseau ›
Écrans › « L'équipage peut agir à bord », ou Réglages › Réseau › Actions de l'équipage. Verrouillé, les
équipiers ne font que regarder (pastille VERROUILLÉ, contrôles grisés avec leur raison).

| famille | où dans la console | ce qui est commandé |
|---|---|---|
| navigation (sur Terre) | Plan de vol (barre), Carte et ND (toucher, glisser un point), menu d'un contact | ajouter un terrain ou un lieu, un point touché (à la fin, avant le point actif, « Direct ici »), contraintes d'altitude et de vitesse, déplacer, supprimer, direct, croisière, procédures, vider (second appui), cibler |
| configuration (appareil qui vole) | Systèmes (barre), bandeau des alertes | train, volets 0/½/plein, aérofrein, SAS, acquitter l'alarme |
| approche (PLAN-APPROCHES AP6, tous les postes) | boîte **APP** du MCP | le terrain (ou **Destination**), ses approches réelles et construites (« ILS 31R · 111.15 · 4.0° · CAT I · nav.dat 2013 ») et, pour une approche publiée, sa transition ; **Choisir** (`app.select {field, rwy?, approach?, via?}`), **Auto** (`app.auto`), **Armer** (`app.arm` — un refus dit comme tel), **Remise de gaz** (`app.goAround`), `app.clear`, `app.hold {laps}` ; la ligne « Choisie … — volée … » et sa raison, lues des instruments du pilote (`appr` : sélection, génération, approche volée) ; le DME en km (il était redivisé par 1 000) ; l'approche de l'A320 envoyée aussi |
| pilote automatique avion | MCP sous le PFD et le Tableau | AP, A/THR, sélecteurs VIT/CAP/ALT (maintenir : plus vite), LNAV, VNAV, approche ILS, orbite ici, attente, suivi de terrain, interception et formation (menu d'un contact), remise de gaz, **Tout relâcher** (`ap.release`, depuis le 9 déc. 2026 : le ⌫ du pilote — automatismes, maintiens, NAV, l'AP et l'A/THR de l'A320 ; avant, l'équipage n'avait que le « relâcher » d'un vaisseau) ; **AAR** : le ravitailleur TEXACO posé et rejoint derrière le tuyau droit ou gauche (à 25 km et 7 000 m, ou à 1,5 km à notre altitude), la conduite automatique, assistée ou manuelle, l'arrêt du ravitaillement (`ap.mode` `tanker`, `refuelMode`, `tankerOff`) |
| ordinateur de vol (vaisseau) | le même bandeau, hors de l'air | tenue d'attitude, autopilotes (atterrir, décoller vers une orbite…), manœuvres et missions en **aperçu** chiffré puis exécutées, plan, relâcher |
| hélicoptère (`src/net/crewcmd-heli.ts`, famille `heli`) | sous Vol, Stationnaire, Navigation, Carte, Systèmes et Plan de vol | **Voler tout seul** (décoller, se poser ici, revenir, aérodrome proche, suivre le plan, sur le navire, tourner autour d'un lieu ou lui faire face) ; sélecteurs VITESSE, CAP, ALT et H. SOL, chacun lâché en le touchant, « Tenir tout », vario ; **Au travail** (treuil, crochet, projecteur, portes, flotteurs ; couper le câble, lâcher la charge et sortir les flotteurs se maintiennent 0,6 s) ; **Machine** (turbines, coupe-feu, extincteurs, chaque interrupteur du panneau haut) ; **Aide** (GTC, ATT, SAS, nu ; protections) ; **Secours · école** ; STABILISER, Tout relâcher. Un point touché sur la carte : y aller, s'y poser, tourner autour. Jamais le manche ni le pas collectif |
| navette (`src/net/crewcmd-shuttle.ts`, famille `shuttle`) | sous Lancement, Bras, EECOM et Rentrée ; **Tout automatique** dans l'ordinateur de vol | poser sur un pas de tir, tours et bras, compte lancé, suspendu, repris ; montée automatique, largages, abandons RTLS, TAL, AOA et ATO ; levier, moteurs orbitaux, DAP, vidange avant ; portes de soute, séquences et bout du bras, télévision, viseur ; interrupteurs, extincteurs, calculateur de secours ; parachute, évacuation (à maintenir) |
| drone (`src/net/crewcmd-local.ts`, famille `drone`) | sous OSD, Systèmes, Vol et Carte | armer (à maintenir) et désarmer, mode, tenue de hauteur, tortue, nacelle, reposer, courses, démonstration, leçons ; jamais les sticks |
| à pied | **Sortir à pied** sous la Carte d'un appareil posé ; **À bord** sous la vue À pied | sortir et remonter (à moins de 3 m de la porte) ; jamais un pas |
| école (`src/net/crewcmd-school.ts`) | vue **École** | commencer une leçon (guidée, démonstration, essai), un défi, une mission **de l'appareil piloté**, quitter l'exercice : tout se maintient 0,6 s, car le vol en cours est laissé |
| armement (F-35) | bandeau sous le Radar, menu d'un contact | mode radar, arme, verrouillage, **TIR** et canon à maintenir 0,6 s (au clavier : deux appuis), leurres |

Chaque contrôle montre l'état réel lu dans les instruments du pilote (jamais supposé), tourne pendant
l'attente de la réponse (3 s au plus), puis clignote vert ou rouge avec la raison d'un refus ; un ordre d'hélicoptère n'est « ✓ » que
si l'appareil le fait vraiment (`src/ui/crew-exec-heli.ts` lit son état après l'action), sinon la raison du jeu est affichée ; le **journal de
bord** (panneau Équipage) liste qui a demandé quoi, sur tous les écrans.

Le contrat est `src/net/crewcmd.ts` : `crew-cmd { v: 1, id, to, act, args }` vers le pilote suivi,
`crew-ack { v: 1, id, to, act, ok, msg, what, data?, args? }` entendu par tous (l'ordre porte aussi `lang`, la langue
de la console : la réponse vient dans celle-ci). Chaque acte du catalogue a sa famille et
le schéma de ses arguments (le vérificateur des outils du jeu). À bord (`src/ui/crew-exec.ts`), l'ordre n'est
exécuté que s'il vient d'un membre `instruments` (rôle de la liste, numéro estampillé par le serveur), qu'il
vise ce pilote, que le verrou est ouvert, que sa famille est ouverte sur cet appareil et dans ce mode
(instantané : `caps`), au plus quatre par seconde et une fois chacun ; il passe par les fonctions des outils du
jeu, appelées directement — aucun agent, aucun modèle — et par trois appels ajoutés au contrôleur : `apSet`
(sélecteurs du pilote automatique), `navSet` (LNAV/VNAV), `routeSetPoint` (un point du plan modifié). Un toucher
sur le ND redevient un lieu par le problème direct de WGS84 (`wgs84Direct`).

**Le copilote à bord** (PLAN-VAISSEAUX N3) : un joueur passé dans le vaisseau d'un autre par le sas (amarré en orbite,
onglet Flotte › Monter à bord, ou ⇧K) en devient le passager et reçoit dans l'onglet Flotte du panneau Réseau les
commandes de copilote — SAS, prograde, rétrograde, tenue coupée, maintien à poste, autopilote coupé, anneau + et −,
exécuter le plan. Elles partent par ce même chemin (`crew-cmd`, validées par leur schéma, au rythme de l'équipage) :
le pilote les accepte d'un passager à bord comme d'un écran d'équipage, sous le même verrou, et la réponse revient au
copilote (« Copilote : Anneau : 5 tr/min demandés »). Le passager peut aussi demander les commandes (`helm-ask`) ;
voir [`NETWORK.fr.md`](NETWORK.fr.md), *Les vaisseaux ensemble*.

La console n'a plus de TARS : elle agit par ses propres contrôles. Dans l'application classique, TARS peut
toujours ouvrir le partage et son QR via `show_screen(crew_console)`.

L'interface d'automatisation est `window.__crew`, indépendante de `__bh` :

| membre | usage |
|---|---|
| `net` | `NetClient` : salle, membres, état, horloge, mesh, microphone |
| `model` | `crafts()`, `own()`, `selected`, `contacts()` (en heure de salle), `history`, `csv()` ; le pilote suivi retrouvé par son appareil après une reconnexion, et suivi d'un vaisseau à l'autre lors d'un passage des commandes (`helm`) |
| `views` | vue, zoom, portée en mètres, orientation, suivi, canal, fenêtre en secondes, inspection ; `onGround`, `onWp`, `onMoveWp` (les touchers de la carte, du ND et du plan) |
| `actions` | `send(act, args)` (Promise : `ok`, `msg`, `data`), `can(famille)`, `board` (journal), `busy` |
| `radio` | `listen()`, `enableMic()`, `disableMic()`, `gate`, `speaking(slot)`, `volume(slot, value?)`, `mute(slot)` |
| `join(code, name, password?)` | rejoindre comme instruments (Promise) |
| `setView(view)` | `dash`, `pfd`, `nd`, `map`, `globe`, `radar`, `schematic` (systèmes), `plan`, `telemetry` |
| `lang()`, `setLang("fr" \| "en")` | la langue de la console |

## La vue « Commande » : la roue, la flotte, les réglages, les outils (W10, 2 déc. 2026)

Décision de Sam : « Crew doit être capable de tout faire, sauf le manche », « dans Crew, chaque fonction de la roue, réglage avions,
flotte, dans des super UI AAA » (suite : [PLAN-CREW-COCKPIT.md](PLAN-CREW-COCKPIT.md)). La vue **Commande** (profil avion, deuxième
vue ; `src/crew/command.ts`) a quatre onglets, chacun nourri à la demande par le pilote suivi (`crew-tools-ask` → réponse à cette
console seule) :

| onglet | données (événement, cadence) | action (acte) |
|---|---|---|
| **Roue** | la roue que le pilote ouvrirait maintenant (`crew-wheel`, 2 s) : ses secteurs en tuiles, un sous-menu ouvert sur place (fil d'Ariane), « ENGAGÉ » allumé, sa touche | `wheel.run` `{ path, label }` : la fonction à sa place, son libellé vérifié — la roue a changé entre-temps : refusé, jamais une autre fonction |
| **Flotte** | la flotte aérienne en direct (`crew-fleet`, 1 s) : une carte par appareil — type (A320 TANKER, type réel d'un vol pris), indicatif, rôle, ordre, altitude, vitesse, distance, barre de dégâts, feu moteur | `tool.run` `fleet` : formation, attente, orbite ici, atterrir, RTB, incarner, retirer ; ajouter un A320 ou un F-35, prendre un vol réel par son indicatif |
| **Réglages** | les réglages de l'appareil piloté, eux seuls (`crew-settings`, 3 s) : F-35, A320, hélicoptère, drone, vaisseau — par groupe, interrupteurs, choix, curseurs | `set.aircraft` `{ key, value }` (clé gardée par `crewSetting(key, appareil)`, celle d'un autre appareil refusée, valeur vérifiée par le schéma des réglages) |
| **Outils** | les 25 outils du jeu ouverts à l'équipage (`crew-tools`) : le formulaire de chacun tiré de son schéma | `tool.run` `{ name, args }` (arguments JSON, vérifiés par le schéma de l'outil) |

Les outils ouverts (`CREW_TOOLS`) : flotte, patrouille, trafic, armes, PCD, missions, porte-avions, approches, autopilote et modes
(dont les tuyaux du ravitailleur A320 : `jet_mode` `hoses`/`receivers`), plan de vol, actions de vol (dont l'extincteur et
l'éjection, celle-ci seulement avec `confirm: true`), cibles et manœuvres, l'hélicoptère (`helicopter` : treuil, crochet, projecteur,
flotteurs, autopilote, exercices), le drone (`drone`), la navette (`launch_pad`, `shuttle_by_itself`, `robot_arm`,
`shuttle_television`), l'école de vol (`lesson`). La page Flotte n'existe que pour un avion ; la page Réglages manque seulement à un pilote à pied. Jamais : manche, manette, touches libres, appareil, temps,
sauvegardes, réglages autres que ceux de l'avion (`NEVER`). Chaque réponse s'affiche sur le bouton (vert/rouge), dans un toast de la
vue et au journal de bord. Tests : `tests/crew-game-tools.test.ts`, `tests/crew-actions.test.ts` ; e2e `war-net`.

## Vérification

`bun test tests/crew.test.ts tests/pwa-rules.test.ts` vérifie le garde de transmission, le contrat, WGS84 et
les frontières du build et du cache. `bun test tests/crew-coverage.test.ts` tient la table des appareils : chacun sa console,
aucun panneau d'un autre, les treize pannes ordonnables, et ce que le vrai contrôleur de chacun envoie (vitesse, altitude,
alarmes) ; `bun run e2e crew-all-craft` les fait défiler dans une vraie salle, avec les vrais boutons, sur tablette et
téléphone. `bun test tests/crew-heli.test.ts` donne les ordres d'un hélicoptère au vrai contrôleur et juge leur effet ; `bun run e2e crew-heli`
les passe avec les vrais boutons ; `bun run e2e crew-parts` sert la console comme le site (racine, sous-dossier, réseau coupé, site mis
à jour pendant qu'elle est ouverte). Navette : `tests/crew-shuttle.test.ts` et `crew-shuttle` ; drones et à pied :
`tests/crew-local.test.ts` et `crew-local` ; École : `tests/crew-school.test.ts`, `tests/exercises.test.ts` et `crew-school` ; vue Commande : `tests/crew-command.test.ts`, chaque valeur
que ses formulaires et ses réglages peuvent envoyer, contre le vérificateur du pilote. `bun test tests/crew-actions.test.ts` vérifie le contrat des ordres, la cadence, qu'aucun acte ne pilote, les
refus de l'exécuteur et le problème direct de WGS84. `bun run e2e crew-actions` (ou sur le mini :
`bun scripts/remote.ts run -- E2E=1 bun test tests/e2e/crew-actions.e2e.test.ts --timeout 600000`) pilote le vrai
simulateur depuis la console dans un cadre de la même page : configuration, verrou, plan de vol, MCP, ordinateur
de vol près de l'ISS, armement en combat libre. `bun run e2e crew` exerce une salle réelle, toutes les vues à 390×844,
1024×768 et 844×390, une conversation WebRTC entre deux pages du même Chrome, le PTT à plusieurs doigts,
les interruptions et les permissions retardées, puis les mesures émises par le vrai simulateur (avec ses blocs
`auto`, `sys`, `warn`) et le lien de ses Écrans.

`bun scripts/crew-demo.ts [ws://localhost:3000/net]` ouvre une salle scriptée sans simulateur : deux pilotes
de Paris à Lyon (plan, prédiction, pilote automatique, systèmes, alertes), 36 avions de ligne, un porte-avions
et un ferry, des unités et des zones de mission. Il affiche le lien `/crew/#join=CODE`.

`bun scripts/crew-demo.ts --space` (PLAN-VAISSEAUX K7, `scripts/lib/space-demo.ts`) garde le F-35 de tête et ajoute
trois vaisseaux scénarisés (une salle accueille quatre pilotes) :
- **Cooper**, le Ranger en orbite basse, qui s'approche de l'ISS : son orbite, une poussée planifiée, la géométrie
  d'amarrage, une panne de RCS à 40 s dont l'équipage coche la checklist ;
- **Brand**, le Lander en descente sur la Lune à Tranquillité (hauteur, trace au sol, point d'atterrissage, 1,28 s de
  lumière) ;
- **Romilly**, l'Endurance près de Gargantua (anneau, Ranger au moyeu, mondes du trou noir, liaison coupée pour le
  sol).

Chacun répond aux ordres de l'équipage. Les e2e vaisseau : `crew-space` (profils, vues, carte 3D), `crew-stations`
(postes, délai, liaison coupée), `crew-space-actions` (ordres sur le vrai simulateur), `crew-demo-space` (la salle
de démonstration sans WebGPU : le repli 2D de la carte). Captures : `remote-results/crew-*.png`. Le WebGPU est rendu
inaccessible dans la console pendant ce test. Safari/iPadOS et les chemins TURN réels demandent une validation sur
appareil/réseau réel. Côté réseau : `net-time` (un écran crew reçoit l'autre pilote dans le bloc `others`, la vue
ORBITE le dessine) et `net-crew` (le copilote à bord). La référence des vaisseaux :
[`VAISSEAUX.fr.md`](VAISSEAUX.fr.md).

Fond vectoriel : Natural Earth, domaine public, `ne_110m_coastline.geojson`, issu de
https://github.com/nvkelso/natural-earth-vector/blob/master/geojson/ne_110m_coastline.geojson ; un point sur deux
conservé (ainsi que les extrémités), coordonnées arrondies au centième de degré dans `src/crew/coastlines.json`.
Conditions : https://www.naturalearthdata.com/about/terms-of-use/.
