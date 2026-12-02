# Flight lab — campagne de vols des autopilotes

Le laboratoire de vol fait voler des **scénarios** complets dans la vraie application. Il les observe pendant le vol et mesure la **qualité** du pilotage. Un scénario part d'un état connu : une orbite, un plané, un amarrage, une mission de l'ordinateur de vol, une traversée du trou de ver. Il vole jusqu'à un verdict.

L'objectif est un autopilote de niveau AAA : il doit arriver, et il doit bien voler.

## Lancer

```bash
bun scripts/flightlab.ts list                               # les scénarios, leur durée estimée
bun scripts/flightlab.ts run --tags smoke                   # les 3 vols de contrôle (~1 min)
bun scripts/flightlab.ts run --only 'dock|glide'            # par expression sur l'id ou le titre
bun scripts/flightlab.ts run --shard 1/2                    # la moitié de la campagne, ici
bun scripts/flightlab.ts run --only '^war-' --realtime     # en temps réel (la boucle d'images de la page), au lieu de la simulation accélérée
bun scripts/remote.ts run --detach --name lab -- bun scripts/flightlab.ts run --shard 2/2   # l'autre, sur le mini
bun scripts/remote.ts doctor                                # le mini : joignable, internet, écran, bun, veille
```

- **Répartition :** les scénarios sont répartis par durée estimée, du plus long au plus court. La répartition est identique sur chaque machine, donc `1/2` ici et `2/2` là-bas couvrent tout une seule fois.
- **Chrome :** il tourne en headless sur ce Mac et en plein écran sur le mini (le choix habituel de `remote.ts`).
- **Temps réel ou simulation accélérée** (décision de Sam, 1ᵉʳ déc. 2026) : par défaut, les phases `lab.fixed` volent en pas fixes,
  la page gelée — la **simulation accélérée**, plus rapide que le temps réel, sans image entre deux échantillons. `--realtime`
  (dans le tableau de bord : *Time › Real time*) vole les mêmes phases dans la boucle d'images de la page (`lab.live`), comme un
  joueur : au rythme de l'horloge (le warp des autopilotes s'applique toujours), rendu à chaque image, échantillon chaque seconde.
  Le plafond simulé d'une phase devient un plafond d'horloge (×1,5 + 1 min, 1 h au plus), la limite du scénario est ×4, et le
  `summary.json` de la campagne porte `mode: "realtime" | "accelerated"`. Les phases déjà `lab.live` ne changent pas.
- **Le film (temps réel)** (demande de Sam, 1ᵉʳ déc. 2026) : un vol en temps réel est **filmé par le réalisateur**
  (`tests/e2e/lib/director.ts`, [E2E.md](E2E.md) « Filming a real-time flight ») — les vraies caméras du jeu (la vue Director et ses
  plans, le cockpit, l'orbite, la caméra-sujet sur les ailiers et membres de la flotte), coupées sur les événements que le scénario
  annonce (`lab.cue`, `lab.cast`, `lab.hold`, `lab.aboard`), un programme de plans entre eux ; le film est l'image **raster en temps
  réel** de la page (screencast, `earthPipeline: "raster"`), écrit dans `<scénario>/film/film.mp4` avec `cuts.json` (chaque plan et le
  pipeline effectivement dessiné), son chemin dans les mesures (`film`). `--no-cinema` (tableau de bord : la case *Cinematic*) : non
  filmé. En simulation accélérée, les annonces sont seulement notées.

## Dans le tableau de bord e2e

`bun run dashboard` (http://localhost:4700, vue **Flight lab**) fait tout ce qui suit sans la ligne de
commande : choisir les scénarios (familles, tags), les lancer ici, sur le mini ou réparti sur les deux,
suivre les campagnes en vol (scénario, échantillon courant, carte du hub, événements), les piloter (pause,
reprise, passer, arrêter, note, capture, code évalué dans la page), et lire chaque rapport de façon
interactive (couloirs, consigne contre réel, télémétrie, mesures de qualité). Les tests e2e enregistrent
la même télémétrie, au même format (docs/E2E.md §4).

## Piloter pendant le vol

Pendant une campagne, le lanceur écoute sur `127.0.0.1:4711` (option `--port`). La commande `ctl` l'interroge, ici ou sur le mini via SSH avec `--host kerr-mini` :

```bash
bun scripts/flightlab.ts ctl status                         # le scénario en cours, le dernier échantillon complet, les événements
bun scripts/flightlab.ts ctl shot approche --to x.png       # une capture maintenant
bun scripts/flightlab.ts ctl eval '__bh.camera.entryRun?.app'  # une expression évaluée dans la page
bun scripts/flightlab.ts ctl pause | resume | skip | abort  # entre deux tranches de vol
bun scripts/flightlab.ts ctl note "rebond au toucher"       # une note dans le rapport
bun scripts/flightlab.ts ctl --host kerr-mini status        # la même chose sur le mini
```

La sortie affiche aussi une ligne toutes les 10 s (phase, hauteur, vitesse, autopilote, carte du hub), plus chaque message du pilote et chaque changement de phase.

## Ce qu'il écrit

`flight-results/<campagne>/` (ignoré par git) contient :
- `index.html` et `summary.json` pour la campagne entière ;
- un dossier par scénario, `<scénario>/` :

| Fichier | Contenu |
|---|---|
| `telemetry.jsonl` | Un échantillon par seconde de vol simulée (ou de temps réel en vol live) : position, vitesse, orbite, autopilote, carte du hub, entrée (phase, profil, écart prédit par le guidage `entry.miss` en km, approche : pente visée `gRef` et pente volée `gam` en degrés, aérofrein, cercle de spirale), aéro (α, β, Mach, q, g, flux thermique, L/D), attitude, roulage (`rollSite` : la piste suivie, `steer` : la roulette de nez en degrés), amarrage, warp, ergols. |
| `events.jsonl` | Messages du pilote, journal du jeu, changements de phase, erreurs de la page. |
| `graphs.json` | Les graphes des assistants (optimum, couloir, tracé volé) et la position de l'appareil à chaque échantillon. |
| `shots/` | Une capture à chaque changement de phase (autopilote, carte du hub, phase d'entrée, profil d'approche, amarrage, statut, univers), une à la fin, et celles prises à la demande. |
| `summary.json` | Le verdict, la raison, les mesures du scénario et les mesures de qualité `q_…`. |
| `report.html` | Le rapport graphique (ci-dessous). |

`bun scripts/flightlab.ts report <dossier>` régénère les rapports.

## Rejouer un vol (tableau de bord, 1ᵉʳ déc. 2026)

Demande de Sam : « voir les traces 3D de chaque avion et rejouer le vol — un slider pour voir chaque moment et la progression du
vol ; un visualisateur avec toutes les données pour vérifier les vols plus facilement, pour un LLM et pour moi ». Le rapport d'un vol
(scénario ou test e2e, tableau de bord › le rapport) porte une section **Replay** (`scripts/dashboard/ui/replay.ts`) :

- **Les traces 3D** de chaque appareil — l'appareil piloté (`you`, ses types au fil des incarnations) et chaque membre de la flotte
  (`wing:k`) — dans un repère local est, nord, haut [m] autour de la première position du pilote (la normale WGS84 là), sur une grille
  au sol ; déjà volé en trait plein, à venir en pâle ; chaque appareil à l'instant choisi (une flèche : nez, ailes, inclinaison) et son
  ombre portée jusqu'au sol. Glisser : tourner autour ; Maj-glisser (ou bouton droit) : déplacer ; molette : distance ; double clic :
  vue d'origine ; *suivre le pilote* ; *hauteurs ×5* pour lire les écarts verticaux d'une formation.
- **Le curseur du temps** (temps simulé), lu à ×1, ×4, ×16 ou ×64, les positions interpolées entre deux échantillons ; les annonces
  (`cue`), les moments et les vérifications (✓ ✗) marqués dessous — un clic y va.
- **À cet instant** : l'appareil du pilote (type, altitude sur la mer, vitesse air, Mach, g, α, pilote automatique et modes, train,
  volets, images/s, GPU), chaque appareil (position, cap, assiette, inclinaison, vitesse, son écart à sa place, son mode) ; la liste des
  événements, ceux passés estompés, ceux à moins de 2 s éclairés.
- **Pour un LLM** : *Copy for an LLM* copie le rejeu en texte (`/api/report/replay?dir=…&format=text`), et chaque rapport de scénario
  écrit `replay.txt` à côté de `report.html` : verdict, appareils, événements datés, puis un tableau de chaque appareil à intervalles
  réguliers et à chaque événement (`tests/flight/lib/replay.ts`, `replayText`).
- **La donnée** : le sampler enregistre depuis le 1ᵉʳ déc. `own` (position fixée à la Terre, nez, dessus, vitesse de l'appareil piloté,
  et `own.vis` : train sorti, volets, aérofreins, spoilers, manette, postcombustion, feux de navigation) et, pour chaque membre de `fleet`,
  `p`, `fwd`, `up`, `v` et `vis` (manette, PC, train 0–1, volets, frein, commandes, α, feux — `MemberVis`) ; les vols plus anciens n'ont
  pas de rejeu.
- **En direct** (demande de Sam) : la carte d'une campagne en cours (vue Flight lab › *In flight now*, ici ou sur kerr-mini) porte le
  même visualiseur, alimenté toutes les 2 s par le serveur de contrôle de la campagne (`/replay?from=…&efrom=…` — les échantillons et
  événements nouveaux seulement ; `/api/flight/live-replay` ; par SSH pour le mini) ; *live* garde l'instant affiché au dernier
  échantillon, décoché le curseur est libre ; un nouveau scénario repart de zéro. Les e2e lancés sur le mini n'ont pas de direct
  (leur télémétrie revient à la fin du job).
- **Le combat** (Sam, 2 déc. 2026 : « tout le combat, les missiles, les flares… visibles en temps réel et historique dans le visualiseur
  3D ») : le sampler enregistre `fight` — chaque appareil et unité du combat (pas nos ailiers, déjà dans `fleet` ; pas la doublure d'un
  cargo), chaque missile en vol (son type, son camp), chaque leurre allumé (flares, paillettes), un obus sur trois (40 au plus) et les
  explosions des deux dernières secondes, fixés à la Terre comme le jeu les dessine. Dans le visualiseur : les appareils ennemis en
  rouge, amis en bleu, neutres en gris (`cbt:<id>`), les unités au sol en carrés, nos missiles en cyan et les leurs en orange (`msl:<id>`,
  leur trace jusqu'à l'instant et leur tête), les flares en orange, les paillettes en argent, les obus en points, les coups en cercles ;
  une légende commune pour les missiles et les effets. Direct et historique : le même constructeur (`buildReplay`).
- **Les avions de ligne de la vue Aéroport** (Sam, 2 déc. 2026 : « que les e2e aéroport capturent chaque position
  (brute/interpolée/reconstruite) dans le visualiseur 3D ») : tant que la vue est active, l'échantillonneur enregistre `traffic` (la sonde
  `trafficAudit` à 2 Hz). Pour chaque avion de ligne près de l'aéroport ou en file :
  - son dernier rapport reçu, qui donne les points bruts : blancs, verts cerclés au sol ;
  - son chemin interpolé à l'instant dessiné : `fit:<id>`, en pointillé cyan ;
  - sa pose dessinée, c'est-à-dire reconstituée : `air:<id>`, en ambre, l'avion filmé en jaune.

  Le rejeu prend l'origine à l'aéroport. Le sélecteur « airliner » montre l'avion filmé, un avion choisi ou tous, et la caméra suit
  l'avion regardé. « À cet instant » donne pour cet avion :
  - sa phase, sa provenance et sa piste ;
  - son atterrissage reconstitué ;
  - l'écart entre l'interpolé et le dessiné, et l'avance du dernier rapport sur l'instant dessiné.

  Le texte pour un LLM a une section « Airliners » (les avions filmés ou en file, toutes les 2 s, et leurs rapports). Il faut
  enregistrer avec le préchargement : `E2E=1 bun test --preload ./tests/e2e/lib/preload.ts tests/e2e/airport-film.e2e.test.ts`.
- **L'horloge du rejeu** : monotone depuis le 2 déc. 2026 — une date réglée en cours de vol (une mission, une scène) faisait reculer ou
  sauter le temps simulé de jours, les échantillons hors d'ordre et le curseur inutilisable ; un tel saut prend désormais le pas de
  l'horloge murale, les événements recalés sur l'échantillon le plus proche.
- **Un instant par l'adresse** : `?t=<s>&d=<m>` ouvre le rejeu à cet instant et à cette distance de vue (un lien vers un moment, une
  capture d'un combat de quelques kilomètres dans un vol de centaines).

## Les graphiques (`report.html`)

- **Couloirs :** le graphe propre de chaque assistant (entrée, plané, descente, montée, approche, amarrage) avec son optimum, son couloir et le tracé enregistré par le HUD. Les points de l'appareil y sont colorés selon le verdict de l'assistant : dans le couloir ou hors couloir.
- **Approche :** la trace au sol par rapport à l'axe de piste, le profil vertical et le roulage.
- **Amarrage :** la distance au port, l'écart latéral et la vitesse de rapprochement.
- **Télémétrie :** hauteur, vitesse, vitesse verticale, **angle d'attaque α et dérapage β**, inclinaison volée et commandée, assiette, Mach, pression dynamique, facteur de charge, flux thermique, L/D, gaz, ergols, apsides, distance à la cible, warp.

Chaque graphique ne porte qu'une mesure, sans double axe. Il affiche un réticule et une infobulle au survol, et suit le thème clair ou sombre.

## Les mesures de qualité (`q_…`)

Elles sont calculées pour chaque scénario, quel que soit son verdict (`tests/flight/lib/quality.ts`) :
- `q_shipS` : la durée du vol (temps simulé) ;
- `q_gMax`, `q_alphaMaxDeg`, `q_qMaxKPa`, `q_heatMaxKWm2` : les maximums (la charge sans les 5 premières secondes : l'à-coup du placement de `glideTo` ou `orbit`, qui n'est pas du vol — 2,75 g par calme à Kennedy) ;
- `q_alphaSwings` : les oscillations d'α de plus de 2° en vol — les inversions qui en ont une autre à moins de 15 s (une ressource, un piqué isolés sont des manœuvres), hors des 30 dernières secondes avant le toucher (l'arrondi) et des 5 premières (la mise en place) ; par vent fort en rafales (vent 2, un orage), 3 de plus permises — la réponse aux rafales, pas une oscillation du pilote ;
- `q_bankReversals` : les inversions d'inclinaison commandée de plus de 15° de la rentrée guidée (les virages du plané vers sa piste n'en sont pas) ;
- `q_throttleChanges` : le battement des gaz ;
- `q_fuelUsed`, `q_dvSpentMps` : ce qui a été dépensé ;
- `q_corridor_<graphe>_pct` : la part du temps passée dans le couloir de chaque assistant.

## La météo (`weather.ts`, PLAN-METEO W8)

La famille `weather` pose le Ranger depuis la remise nominale (80 km, 25 km, 750 m/s) dans un temps fixé — l'état « réel » (W7) écrit par le scénario, le même à chaque vol : un vent de travers de 15 kt avec rafales à Edwards, le vent dans l'axe de la 22 (la 04, l'autre bout, attendue), le brouillard au Bourget (300 m, LIFR), un orage à Kennedy (13 m/s, rafales à 21, turbulence sévère, cisaillement, forte pluie). Jugés comme tout atterrissage (`LIMITS`), les venteux sur la descente du vent fort, le bout posé vérifié. `--only "^weather"` : 4 scénarios, ~2 min de vol chacun.

## Les aéroports (`airports.ts`, PLAN-AEROPORTS A6)

La famille `airport` vole les procédures d'approche (A5) : Edwards de nuit (01:00 locale, `game.setDate` — le balisage OACI de A1), une finale tardive décalée de 300 m à 5 km du seuil (instable aux minima : la remise de gaz automatique, puis une nouvelle approche), plein gaz à 3 km (TOGA : la remise de gaz commandée), Le Bourget de nuit dans un brouillard CAT III (150 m, sommet 60 m). Jugés comme tout atterrissage, puis sur la procédure — le nombre de remises de gaz attendu, la dernière décision aux minima stabilisée (télémétrie `entry.ga`, `entry.dh`) ; les remises de gaz sont dispensées du couloir de finale et des inversions d'inclinaison, que leurs virages manquent par construction. `--only airport` : 4 scénarios.

## Les approches ILS (`approaches.ts`, 5 novembre 2026)

La famille `approach` vole les quatre seuils de Toulon-Hyères (LFTH : 05/23, 2 120 m ; 13/31, 1 902 m), avec le F-35 et
avec l'A320, soit 8 scénarios (`--only '^approach-lfth'`, ~6–7 min chacun).

- **Le départ :** 28 km du seuil, à 50° de l'axe de finale, à 1 800 m au-dessus du sol, de jour, par calme. L'appareil est
  gelé tant que les données du lieu arrivent (`lab.ready`).
- **La piste :** elle est demandée par son numéro, par la même action que la roue et TARS
  (`camera.ilsStart("LFTH", { runway })`).
  - Le F-35 vole sa procédure (`game/ils.ts`).
  - L'A320 vole son FMGC (`controller/a320ap.ts`, `a320Approach`) : vecteurs vers un point d'entrée, visée de l'axe à
    13 km, APPR armé, puis LOC, G/S, LAND, FLARE et ROLL OUT. La configuration est sortie pas à pas, quand la vitesse le
    permet.
- **Le relief :** une pente de 3° qui perce le relief est refusée par l'action (`glideClearance`). Une marge mince est dite
  à la clairance.
- **Le jugement :** le toucher sur la piste demandée — la note de l'approche (`camera.ilsLast`), le taux de chute, l'écart à
  l'axe, la distance au seuil —, plus les mesures `q_…`.
- **La télémétrie** porte en plus `ils` (piste, aiguilles en points, distance, phase), `fmgc` (modes de l'A320), `cfg`
  (volets, train) et `ilsLast`.

## La guerre : la flotte aérienne (`war.ts`, PLAN-GUERRE-AAA W1, 1ᵉʳ décembre 2026)

La famille `war` vole la flotte aérienne ([PLAN-GUERRE-AAA](PLAN-GUERRE-AAA.md)) au large de Toulon, à 3 000 m, par calme
(`--only '^war-'` — `war` seul attrape aussi « Edwards » et « warp » ; 2 scénarios, ~4 min chacun) :

- `war-fleet-possess` : un F-35, deux ailiers IA et un A320 ajouté (`camera.fleetAdd`) ; Deux, l'A320, puis le F-35 quitté
  incarnés tour à tour (`camera.possess`). Jugé : le pilote posé à moins de 5 m de la pose du membre et à sa vitesse (±1 m/s),
  l'appareil quitté devenu un membre IA de son type là où était le pilote, la formation retrouvée après chaque échange, l'indicatif
  de l'A320 gardé.
- `war-fleet-a320-lead` : un A320 mène trois F-35 cinq minutes, son AP1 et son A/THR engagés (`HELD_JS` de `tests/e2e/lib/held.ts` :
  6 s de pas d'abord — l'AP1 est refusé dans les 5 s d'un placement) ; jugé sur l'écart maximal de chacun à sa place (< 150 m), tous
  vivants, l'AP tenu tout du long et la vitesse air au-dessus de 200 m/s (le chef volé comme demandé, pas une lente dérive que
  l'escorte suivrait — défaut vu au premier vol : AP jamais engagé, 220 → 103 m/s).
- `war-fleet-orders` *(W2)* : au large de Hyères, un A320 envoyé atterrir au terrain le plus proche (`fleetLand` — Toulon-Hyères, relief
  réel), un F-35 en orbite, un autre sur un plan de vol en boucle ; jugé sur l'A320 arrêté sur sa piste (moins de 30 m de l'axe, train
  sorti), les autres toujours sur leurs ordres, tous vivants.
- `war-intercept-divert` *(W3)* : au large de Nice, un F-35 IA intercepte un A320 de la flotte (course, signal, ordre), le détourne vers
  le terrain le plus proche ; jugé sur l'A320 posé seul sur sa piste (moins de 30 m de l'axe).
- Chaque incarnation est suivie des tenues engagées sur le nouvel appareil (`HELD_JS`), vérifiées.

**La télémétrie** porte en plus `fleet` (chaque membre : `k`, `type`, `name`, `alive`, `dist` à sa place [m], `mode`) — dans
les e2e aussi, le sampler étant commun. Deux moments s'ajoutent à tous les vols : `vessel` (l'appareil piloté change — une
incarnation, un changement d'appareil) et `fleet` (le nombre de membres vivants change), chacun noté et capturé. Le rapport
trace « Fleet: distance from the formation's places » (le plus loin, le plus près).

## L'attente sur la progression de la page (5 novembre 2026)

Sur un GPU partagé (ce Mac, d'autres programmes sur le GPU), la page tombait à 3 images/s : son démarrage dépassait les
60 s et 180 s fixes, et toute la campagne échouait avant de voler. Les attentes du démarrage, des compilations et des
données ne sont plus des délais fixes. Elles suivent la progression de la page (`App.waitProgress`, `tests/e2e/lib/app.ts`) :
l'écran de chargement, la première image, les compilations (`compilingNow`, `compilesPending`, le traceur), les tuiles du
relief et des photos, le décor, les cartes, les horizons.

- **Le journal :** toutes les 10 s, ce qui manque encore (`… the lab's page: 40 s — compiling …`).
- **L'échec :** il ne vient que si plus rien ne bouge — 90 s pour les données, 300 s pendant une compilation, 15 min en
  tout. L'erreur dit ce qui manquait.
- **Les appels :** `Lab.open` et `lab.rearm` attendent ainsi la page ; `lab.ready(label)` attend les données d'un lieu
  (`App.dataSettled`). Les e2e en profitent aussi : `App.load` et `App.settled`.

## Écrire un scénario

Les scénarios sont dans `tests/flight/scenarios/<famille>.ts`, réunis par `index.ts`. Un scénario :
1. charge une scène (`scene(lab, "…")`, date fixée) ;
2. prépare l'appareil via `__bh` (`lab.js(…)`) ;
3. vole par phases, puis juge le résultat.

Il y a deux façons de voler :
- **`lab.fixed({ until, maxSim, maxWall })`** : pas fixes de 1/30 s, la page gelée. C'est rapide, puisqu'un pas ne fait aucun rendu, et le warp demandé par les autopilotes s'applique. Le vol est découpé en tranches de 5 s pour être observable.
- **`lab.live({ until, maxWall })`** : la boucle d'images de la page, comme un joueur. À utiliser pour le toucher, l'amarrage ou la traversée.

`until` est une expression JS évaluée dans la page sur `T`, le dernier échantillon, et `c`, la caméra.

Dans la page, `__bh.sys.nav()` donne l'état de navigation de l'appareil de notre côté (repère d'origine, en M et c, celui dont partent les autopilotes : `X`, `V`, le corps de référence et sa position, `t`), et `__bh.sys.geodetic()` sa latitude, sa longitude et sa hauteur au-dessus de l'ellipsoïde — posé ou non (la distance au pad des atterrisseurs s'en sert quand l'engin glisse encore). Un dossier de campagne réutilisé est vidé scénario par scénario avant son vol. Chaque phase se termine aussi sur un échec commun : appareil perdu, crash annoncé, erreur de la page, état NaN, temps simulé figé.

Le découpage en tranches laisse tourner l'asynchrone de la page entre deux tranches (tuiles, cartes). C'est voulu, puisque c'est ce que vit un joueur. C'est ainsi qu'on a trouvé les tuiles de relief en terrasses, corrigées en `d533c6a`.

## Les deux Macs : un Chrome chacun, tout surveillé

- **Un seul Chrome par Mac.** Tout ce qui lance Chrome passe par le verrou `scripts/lib/chrome-lock.ts` (`~/.kerr-lab/chrome.lock`) : l'e2e et le flight lab via `tests/e2e/lib/cdp.ts`, la vérification des shaders, les bancs, trace-ab, les galeries, `quality`.
  - Les autres attendent dans l'ordre d'arrivée, et un message dit qui tient Chrome.
  - Un détenteur mort est remplacé.
  - Un même processus peut rouvrir Chrome (réentrant).
- **Plus d'orphelins.**
  - Un Chrome de test dont le processus est mort brutalement est arrêté à la prise suivante du verrou. On le reconnaît à son port DevTools et à son rattachement à `launchd` ; le Chrome personnel n'a pas de port DevTools et n'est pas concerné.
  - Le serveur de production d'un test s'arrête avec son parent (`KERR_PARENT_PID`, `server.ts`).
- **Pas d'attente infinie.**
  - Chaque appel DevTools échoue après `E2E_CDP_TIMEOUT` secondes (300 par défaut), et immédiatement si Chrome meurt.
  - Le flight lab arrête un scénario au-delà de `--over` × son estimation (3 par défaut, 5 min minimum). Ctrl-C ou une annulation distante ferme son Chrome et son serveur.
- **Affichage par machine.** `~/.kerr-lab/config.json` : `{"chrome": "window"}` sur ce Mac (une fenêtre à regarder), `headless` par défaut. Le mini est en plein écran via le runner distant.
- **Ports.** Une campagne prend le port de contrôle demandé ou le suivant libre ; deux campagnes sur un Mac ne se gênent plus.
- **Le mini.**
  - `remote.ts` transmet les mots tels qu'ils ont été tapés : `--only 'a|b'` n'y devient plus un tube.
  - Une seule synchronisation à la fois depuis ce Mac, tous worktrees confondus (`~/.kerr-lab/sync.lock`).
  - Un job dont le processus de travail est mort est réglé : groupe tué, GPU rendu, état « done ».
  - `remote.ts doctor` vérifie le mini.
- **Surveiller :** `bun scripts/lab-monitor.ts --watch` montre, pour les deux Macs :
  - qui tient Chrome et la file d'attente ;
  - les Chrome vivants ;
  - les orphelins (`--sweep` les arrête) ;
  - les campagnes et leur scénario en cours ;
  - les jobs distants, y compris les morts ;
  - les `bun test` et leur worktree.
