# La caméra — vol libre, voyages, vues autour de tout appareil

(English: [CAMERA.md](CAMERA.md). Le plan et ses mesures : [PLAN-CAMERA-AAA.md](PLAN-CAMERA-AAA.md).)

## La caméra libre

- **F3** sort la vue de l'appareil piloté (il continue de voler) ; **F1** ramène à bord, le regard gardé (sans saut).
- **Vitesse selon la surface** : en vol libre, la vitesse de la caméra est proportionnelle à sa hauteur au-dessus du
  monde le plus proche — tous les mondes comptés ensemble (un minimum doux) : rien ne saute quand le plus proche
  change. La molette et le curseur du panneau caméra règlent le facteur, une seule plage (× 1/16 … × 32).
- Les touches d'orbite autour d'une cible démarrent et s'arrêtent en douceur (un dixième de seconde), et la focale
  zoome sur un ressort critique : aucun zoom ne part ni ne s'arrête d'une image à l'autre.

## Le voyage — G

Choisir une cible (la carte, la liste des cibles, un clic sur un monde), puis **G** dans la caméra libre. **G** à
nouveau arrête le voyage où il est, au repos avec ce qui est proche. **Espace** le met en pause comme le reste du monde.

- **La fusée relativiste** : accélération propre constante jusqu'à mi-chemin, la même décélération ensuite. Elle est
  freinée près de tout monde (vitesse ≤ k × la hauteur au-dessus de sa surface) : relativiste dans le vide, douce
  près d'une planète. Départ et arrivée en douceur, jamais d'arrêt net en une image.
- **L'allure** (panneau caméra › Voyage) : *selon le trajet* (par défaut : 10⁵ g plafonné à 0,999 c — quelques % de c
  vers la Lune, ~0,93 c vers Mars, ~0,99 c vers Saturne), ou une **vitesse** de pointe, une **durée** sur votre
  horloge τ ou sur celle du monde t, ou une **accélération**.
- **Deux horloges** : le monde avance du temps coordonné t (les planètes ont bougé à l'arrivée) ; la carte du voyage
  montre t, votre temps propre τ, l'écart t − τ, β, γ et l'accélération.
- **La lecture** : une vingtaine de secondes à l'écran (*lecture* dans le panneau) : temps réel près d'un monde,
  l'accélération du temps qui monte dans le vide pour traverser sa propre hauteur au même rythme tout du long.
- **Le regard est libre** : glisser pour regarder autour pendant le voyage — devant, le ciel se resserre et bleuit ;
  derrière, il s'éclaircit et rougit (aberration, Doppler, effet projecteur). Le regard revient sur le cadrage de la
  cible dans les deux dernières secondes.
- **La route ne traverse aucun monde** : elle quitte en spirale le monde de départ et entre de même dans celui
  d'arrivée ; une cible mobile (une lune, l'ISS) est rejointe là où elle sera.
- **Qui voyage** (panneau) : **l'observateur** (la caméra libre ; l'appareil continue), ou **l'appareil lui-même** —
  l'horloge de l'équipage avance de τ et sa mission continue.

## Le voyage ciné — ⇧G

Le même voyage, filmé : un rase-motte sur le monde quitté (900 m au-dessus du sol, relief anticipé — 250 km sur une
géante gazeuse —, vers le côté jour), le voyage, un rase-motte sur le monde atteint, puis la montée au cadrage. Deux
montages (panneau › Voyage › *ciné*) :

- **plan-séquence** : un seul plan continu ;
- **montage** : des coupes — regard en arrière sur le monde quitté, puis devant dans le sens de la vitesse, puis sur
  la cible.

## À travers le trou de ver

Les mondes de Gargantua et le trou noir sont de l'autre côté du trou de ver. Un voyage vers eux depuis notre côté se
fait tout seul : voyage jusqu'à notre embouchure, **descente de la gorge** (un voyage relativiste aussi, le long de la
coordonnée ℓ de la gorge, ralenti dans la gorge même pour qu'on voie la traversée), sortie par l'autre embouchure,
puis la suite vers la cible. Et retour de la même façon. La cible **trou de ver** seule mène à l'embouchure de son côté.

**Un itinéraire** : `__bh.tour(["saturn", "wormhole", "hole"])` voyage vers chaque étape tour à tour, avec une pause à
chacune — depuis la Terre : Saturne, le trou de ver, la gorge, Gargantua.

## La caméra sur tout appareil

Cibler un appareil — de la flotte, l'ISS, un avion de ligne du trafic, un bateau, un ailier, celui d'un autre joueur —
et choisir sa vue dans le panneau caméra :

| tuile | la vue |
|---|---|
| **Autour** | l'orbite autour de lui (glisser, molette = distance) |
| **Poursuite** | derrière lui et un peu au-dessus, ses virages suivis avec retard (molette = distance, glisser = tourner autour) |
| **Cockpit** | à son poste — le cockpit, la passerelle —, regard vers l'avant (glisser = tourner la tête) |
| **Tour** | posée en avant de sa route — au sol, ou dans l'espace en le suivant —, pivotant pour le suivre, la focale resserrée sur lui ; reposée plus loin une fois qu'il est passé et loin |

Choisir une de ces vues arrête le suivi de votre propre appareil par la caméra libre. Depuis le 24 novembre 2026, ces
vues marchent aussi sans aucun appareil piloté (le sol de l'appareil suivi tenu de même, `renderer.subjectFocus`).

## Un lancement filmé

La navette sur son pas ou en montée, **Caméras du lancement** (la carte du pas, la roue du vaisseau › Pas de tir, TARS) donne la vue Réalisateur aux
caméras du lancement (`src/launch/cameras.ts`). Avant la dernière demi-minute, elles font lentement le tour du véhicule. Ensuite, chacune a son
moment sur l'horloge : l'eau sur la plate-forme, sous les moteurs, la pile qui penche, le décollage depuis le château d'eau, le haut de la tour, la
longue focale sur le roulis, l'hélicoptère, la plage à cinq kilomètres, l'avion d'accompagnement à Mach 1, la caméra du réservoir, les boosters
largués, le bord de la Terre. La molette zoome toujours. Une caméra qui volerait à l'aveugle dans une couche de nuages fermée laisse la place à la plage.

**Le son arrive en retard**, comme là-bas : quatorze secondes depuis la plage, tout de suite à bord. L'image tremble quand il arrive.

## Le trafic autour de la caméra

Les avions et les bateaux réels (avec la vie en mer et les porte-avions) vivent autour du **foyer du trafic**
(`src/traffic/focus.ts`, demande de Sam du 24 novembre 2026 : toujours actifs, même en caméra libre sans appareil) :
l'appareil piloté, sinon l'œil de la vue elle-même — la caméra libre sans appareil, un spectateur parti à 60 km ou plus de
l'appareil (l'appareil à nouveau sous 40 km), la caméra qui suit un avion de ligne ou un bateau, une tournée, un trépied.
Ils sont demandés au relais autour de lui, rejoués une minute en différé sur leur trajectoire, dessinés, étiquetés (leurs
feux, leurs noms) depuis la vue et peuvent être suivis par les vues ci-dessus — qu'un appareil soit piloté ou non.

- **Hystérésis** : le lieu demandé ne bouge qu'une fois le foyer parti d'un quart de son rayon (30 km à basse altitude) —
  une caméra libre rapide ne redemande pas à chaque image — ; un saut d'un demi-rayon ou plus (téléportation, voyage) est
  demandé aussitôt, au rythme des sources (air 10 s, mer 5 s) ; ce qui reste au-delà de 1,6 rayon est oublié.
- **Rayon selon la hauteur** : l'air 120 km en bas, jusqu'à 160 km dès 15 km de haut (les feux alors visibles jusqu'à
  128 km) ; la mer 60 km, jusqu'à 90 km (le relais sert 250 km au plus).
- **Éteint** : par le réglage (Réglages › Trafic réel), page hors ligne, loin de la Terre (le foyer de la vue au-dessus de
  160 km, rallumé sous 140 km), et sous l'écran titre — sa scène n'est pas un vol et ses menus couvrent les étiquettes ;
  les quotas du relais et de ses sources sont gardés pour le jeu.
- `__bh.trafficFocus()` — [BH-API.md](BH-API.md).

## La vue Aéroport

Un aéroport choisi (panneau caméra › Aéroport, ou `__bh.airport.start("KLAX")` ou carte Aéroport de l’écran titre) : ses vraies
arrivées et ses vrais départs, l'un après l'autre, filmés par un réalisateur. **Réalisateur** (Auto) filme un atterrissage depuis la
tour, derrière lui, dessous au seuil, puis le toucher depuis le bord de piste ; un décollage dès l’alignement vu de derrière, son accélération en poursuite, sa rotation depuis le bord
de piste près de l’envol prévu, puis sa montée initiale. On peut aussi tenir un seul plan : Tour, Seuil, Bord de piste, Rotation, Montée
initiale, Poursuite, Cockpit, Drone.

**Depuis le 2 déc. 2026 (PLAN-AEROPORT-AAA AAA-2) :**
- **Plans nouveaux.** Huit plans s'ajoutent, et Cinéma les emploie dans son répertoire :
  - De face : la finale au téléobjectif depuis l'au-delà du bout de piste ;
  - Train principal : au ras du sol et serré, au contact ;
  - Voiture caméra : le long du roulage, à sa vitesse ;
  - Plan large : de haut, la piste et l'avion ;
  - Panorama : du toit d'un terminal, l'avion filmé et jusqu'à cinq avions autour, le champ ouvert pour tenir ceux qui y entrent ;
  - Finales en file : au téléobjectif vers l'approche, deux finales l'une derrière l'autre ;
  - Aire de trafic : la vie de l'aéroport, un avion qui roule suivi d'en haut, les avions au parking derrière lui ;
  - Point d'attente : au ras du sol derrière un avion qui attend, l'atterrissage au-delà.
- **Une coupe pendant l'attente du sujet.** Un départ arrêté sur la piste, ou une arrivée encore loin, cède la place à un autre
  mouvement à son moment ; le réalisateur revient ensuite au sujet, aussitôt s'il commence à rouler.
- **La place des caméras au sol.**
  - La place d'une caméra au sol est essayée contre le relief avant la coupe.
  - Masquée après la coupe, elle se déplace de 140 m, puis de 280 m, le long de la piste, avant qu'un autre plan soit choisi.
  - Un sujet masqué de partout, un nuage par exemple, ne fait jamais clignoter les plans : un changement toutes les 4 s au plus.
  - Un départ qui disparaît dans les nuages termine sa séquence.
- **Le ressenti de la caméra.** Le toucher secoue la caméra, plus fort à bord et à côté de l'avion. Un avion rapide est cadré avec de
  l'espace devant lui. Les longs foyers au sol prennent une faible profondeur de champ, mise au point sur l'avion ; le réglage du joueur
  est rendu en sortant.

Le HUD et les panneaux du jeu sont cachés ; la barre du haut reste et se masque comme d'habitude. À droite, un panneau liste les
**arrivées**, les **départs** et les avions **autour de l'aéroport**. Un avion cliqué est suivi, et sa fiche s'affiche ; cliqué à
nouveau, il est rendu au réalisateur. En bas à gauche, un bandeau télé nomme l'avion filmé, sa piste et le temps restant avant le
toucher ou l'envol.

Auto et Cinéma conservent le même avion pendant la séquence : approche, toucher, freinage puis arrêt ou sortie de piste suivie de 12 s de taxi ; alignement, attente, accélération, rotation et montée (jusqu’à 1 200 m sol ou 60 s en l’air). Un autre mouvement imminent attend la fin de cette séquence. « Suivant » et le choix manuel d’un avion gardent la priorité. Un départ aligné est préféré à une finale lointaine lors du choix suivant. Une interruption de décollage et une remise de gaz sont accompagnées avant de rendre la main. Le suivi dépend des observations disponibles ; il ne recrée pas un début de vol absent.

Le plan Canvas intégré au HUD montre les pistes et, si disponibles, taxiways, points d’attente et stands. Cliquer une silhouette épingle le même suivi que les listes. Molette ou +/− pour zoomer, glisser pour déplacer, ⌖ pour recentrer, Sol pour filtrer, flèche pour replier. Le sujet filmé est ambre ; sa trace récente et un indicateur hors cadre facilitent son repérage. Sur écran bas, le plan démarre replié. Sans réseau détaillé, seules les pistes sont dessinées.

La fiche montre la configuration animée estimée (train, volets, inverseurs) et les trois dernières actions. Les phases sont stabilisées avant notification ; un saut temporel ou une lacune de plus de 20 s réinitialise ce journal sans inventer les actions manquées. Ces actions et pourcentages décrivent la reconstruction visuelle, pas une télémétrie de commandes reçue de l’équipage.

L'heure du jeu est réglée sur l'instant du trafic dessiné, donc la lumière est celle du lieu.

**Sa radio** (`src/traffic/atc.ts`) : la tour et les équipages se parlent à chaque mouvement, en anglais OACI et en bande radio
(Réglages › Voix activées) — l'appel en finale et « cleared to land », « line up and wait », « cleared for takeoff », le passage au
sol et au départ. Les dernières lignes s'affichent dans le panneau. Voir docs/PLAN-AEROPORT-AAA.md.

La météo réelle de l'aéroport et son METAR apparaissent dans le panneau. Ce mode utilise cette météo
pour les attitudes des avions et restaure votre ancien choix météo à la sortie. Les vols observés gardent
priorité ; les passages reconstruits portent « Reconstitué », les avions complémentaires « Simulé ».
Le bouton « Trafic complémentaire » active les mouvements simulés sur le réseau cartographié : recul,
roulage, attente au point d'arrêt puis départ si le chemin et la piste sont disponibles. Sans réseau connu,
aucun parcours au sol n'est inventé. Les feux sont cachés par le fuselage et les obstacles.

## Touches

| touche | dans la caméra libre (F3) |
|---|---|
| G | voyage vers la cible · à nouveau : arrêt |
| ⇧G | le voyage ciné |
| F1 / F3 | retour à bord / sortie |
| molette | la vitesse (en vol), la distance (orbite, poursuite) |
| glisser | regarder autour (aussi pendant un voyage) |
| Espace | pause |

À bord d'un appareil, **G** reste le train d'atterrissage.

## Pendant que le monde se charge (le rail d'attente)

Quand le monde ne peut pas être dessiné un moment (un noyau du traceur qui compile, des données en route), le vol est tenu et
la vue montre ce qui est déjà là : le cockpit forcé, les volets fermés dans un vaisseau, le filaire de l'étage 0
([CARTE-CHARGEMENTS](lore/CARTE-CHARGEMENTS.md) §6.5). Si l'attente est longue — le monde absent depuis 2 s, ou depuis 0,6 s
quand l'attente prévue dépasse 4 s —, la caméra tourne lentement d'elle-même : la tête dans le cockpit (le même regard libre
que celui du joueur), ou la caméra libre autour de sa direction ; ±24° en lacet, jusqu'à 8° vers le bas, sa période réglée
sur l'attente prévue. Le monde revenu, le regard revient en douceur où il était (0,7 s). Un geste de la souris (glisser,
molette) l'arrête, et la vue reste où le joueur l'a mise. À pied, pas de rail. `src/load/wait-rail.ts` (décision D17 de Sam,
16 déc. 2026), `__bh.loads.waitRail()`, e2e `wait-rail`.

## Pour les tests et les outils

- `__bh.goTo(cible)`, `__bh.tour(étapes, pause?)`, `__bh.touring()`, `__bh.voyage()` (les chiffres du voyage),
  `__bh.cam` (le capteur de fluidité : sauts, visées cassées, sauts de focale, cassures de vitesse) — [BH-API.md](BH-API.md).
- e2e : `camera-smooth` (14 situations passées au capteur), `camera-voyage`, `camera-subject`, `traffic-free-camera` (le
  trafic autour d'une caméra libre sans appareil) —
  [E2E-CATALOGUE.md](E2E-CATALOGUE.md).
- Films : `bun scripts/camera-video.ts [voyage cine montage subject tour]` — 720p, 30 images/s, image par image (jeu
  figé et avancé pas à pas), encodés par ffmpeg dans `remote-results/camera-video/`.

## Le code

| fichier | rôle |
|---|---|
| `src/camera/voyage.ts` | le plan de la fusée relativiste (pur) : la borne selon la surface, les spirales, la lecture |
| `src/camera/voyager.ts` | le voyage joué par le contrôleur ; la traversée de la gorge (`startThroat`) |
| `src/camera/cinevoyage.ts`, `skim.ts` | le voyage ciné, les rase-mottes |
| `src/camera/subjectcam.ts` | les vues autour d'un appareil |
| `src/traffic/focus.ts` | le foyer du trafic : l'appareil, sinon l'œil de la vue ; hystérésis, rayons selon la hauteur |
| `src/camera/speed.ts` | la vitesse selon la surface |
| `src/camera/metrics.ts` | le capteur de fluidité |
| `src/ui/voyagehud.ts`, `src/ui/camerapanel.ts` | la carte du voyage, le panneau caméra |
| `src/main.ts` (`goTo`, `travelTo`, `mouthGoal`, `tour`) | les cibles, la traversée du trou de ver, l'itinéraire |
