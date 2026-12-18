# PLAN-SCANNER-AAA — le scanner du jeu, né de la grille de l'étage 0

**Écrit le 18 décembre 2026 (12:55 UTC), à la demande de Sam. État (18 déc., 15:15 UTC) : SC0 à SC9 faits (2138b28ee,
396d2f63f, puis le lot SC9) : le gros e2e `scanner` passe 96/96 sur le M1 Max et sur kerr-mini — ce qui reste de l'intention et les coûts : « Où en est chaque lot » (§5).**
**Mode (décision de Sam, 18 déc.) : speed — les lots d'affilée, les contrôles rapides par lot, un gros e2e à la fin (SC9).**
**Budget (décision de Sam) : la qualité d'abord ; le coût se mesure au gros e2e, puis on optimise ce qui dépasse.**

Références : [GRAPHICS-PIPELINE](GRAPHICS-PIPELINE.md) (C13b, C13b′, C13b″, E20), [PLAN-REGLAGES-MACHINES](PLAN-REGLAGES-MACHINES.md)
(B2, C4 → C4 quater : l'étage 0), [PLAN-CHARGEMENT-MONDE](PLAN-CHARGEMENT-MONDE.md) (CM0 : l'arrivée de chaque tuile),
[PLAN-J2-PAGES-RECONSTRUCTION](PLAN-J2-PAGES-RECONSTRUCTION.md) (les pages publiées), [VERIFICATION-FORMELLE](VERIFICATION-FORMELLE.md),
[BH-API](BH-API.md), [E2E](E2E.md), [E2E-VOLS](E2E-VOLS.md).

---

## 0. La demande et les décisions de Sam (18 décembre 2026)

> « On va améliorer la grille : ça doit aussi être un genre de scanner dans le jeu : activable par une touche ; plus d'effets, plus
> d'informations. AAA qualité et performances ; plusieurs modes de scan, dont un mode qui montre le chargement de chaque partie de la
> vue (dans la grille). »

| # | Question | Décision de Sam |
|---|---|---|
| SQ1 | La forme | **L'onde et le scan tenu** : un appui court lance une onde qui part de l'appareil, révèle puis s'estompe ; le scan tenu reste jusqu'au prochain appui |
| SQ2 | Les modes, en plus de « structure » (la grille et le maillage de l'étage 0) | **Les quatre** : chargement, topographie, identification, espace / physique |
| SQ3 | Le public | **Le jeu, le mode chargement aussi** : en Paramètres, pour tous les appareils, par TARS ; le chargement assumé dans l'histoire (le scanner montre ce que le vaisseau reconstruit du monde) |
| SQ4 | La touche | **⇧@** (la touche @ d'un Mac AZERTY : code physique `IntlBackslash`, particularité des claviers ISO du Mac ; la touche < > d'un PC ISO). **@ seule garde les leurres du combat F-35** (déjà aussi sur −) |
| SQ5 | Changer de mode | **⇧@ et une roue** (voir §2 : l'interprétation retenue, à confirmer par Sam) |
| SQ6 | Le budget | **La qualité d'abord** : construire l'effet complet, le mesurer, puis optimiser ce qui dépasse |
| SQ7 | L'ordre | **Tout d'un coup, en speed** : les cinq modes d'affilée, un gros e2e à la fin |

## 1. Ce qui existe et que le scanner réutilise (relevé le 18 déc. 2026)

- **L'étage 0** (`src/shaders/stage0.wgsl`, `src/system/stage0.ts`) : le globe en filaire sur sa figure (WGS84 pour la Terre), les
  côtes et les frontières (D32), le maillage vrai du sol (C13b′ `stage 0 wire`, C13b″ `stage 0 wire prep` — 2,4 ms sur le M1 Max,
  3,8 ms sur kerr-mini à Edwards), l'anneau, la lueur cyan et le grain de l'apparition et de l'effacement (C4 quater), la passe
  `stage 0 over` qui dessine par-dessus l'image finie après la mesure de la lumière, au bon gain (`pre/2^EV`), l'appareil épargné.
- **Ce que le jeu sait de chaque pixel** : la cible de visibilité du raster (distance du sol, distance de la surface la plus proche,
  code de la surface : sol et son niveau — patch ou anneau —, arbre, bâtiment, boîte, pont, éolienne, pylône, nuage) et l'identité
  (objet 20 bits, génération 12 bits ; l'appareil `craftSurfaceId`) — `system/surface-id.ts` ; `renderer.surfaceAt`, `buildingOf`,
  `surfaceKindGrid` (lectures CPU).
- **Le chargement** : les pages de la Terre (`system/earth-pages.ts` : relief z 6…17, orthophotos z 15…18, une génération par case,
  publiées quand leurs texels et leurs mips sont écrits), l'arrivée de chaque tuile (`system/tile-arrivals.ts` : demandée, reçue,
  écrite, dessinée, en échec), les cellules de bâtiments et de forêts, la couche lointaine, les noyaux du traceur remplacés par un
  substitut (`frameCompleteness().standIns`), le débogueur des chargements (⇧F10, `__bh.loads.trace()`).
- **Les entrées** : la table des touches (`src/input/keymap.ts`), la roue radiale (`src/ui/wheel.ts` : Tab maintenu), la vérification
  des actions (`src/actions/graph/verify.ts`), de l'interface (`src/ui/graph/`), TARS (`src/ai/game-tools.ts`).
- **Ailleurs** : la vue thermique EOTS du F-35 (`system/thermal-view.ts`), le radar (`src/radar/`), la désignation, le trafic.

## 2. Les commandes (interprétation de SQ4 + SQ5, à confirmer par Sam)

Sam a donné **⇧@** au scanner et choisi « ⇧@ + roue » pour les modes. Retenu, sur le modèle de Tab (appui court : la cible suivante ;
maintenu : la roue) :

| Geste | Effet |
|---|---|
| ⇧@ appui court | **L'onde** dans le mode courant (le scan tenu allumé : il s'éteint, avec son effet de disparition) |
| ⇧@ deux appuis rapprochés (< 350 ms) | **Le scan tenu** allumé, avec son effet d'apparition |
| ⇧@ maintenu (> 300 ms) | **La roue des modes** (structure, chargement, topographie, identification, espace ; « tenu ») ; le relâcher lance l'onde dans le mode choisi |
| Paramètres › Scanner | le mode par défaut, l'intensité, les étiquettes, le son |
| `__bh.scanner`, TARS `scanner` | les mêmes actions métier : `pulse(mode?)`, `hold(on, mode?)`, `mode(m)`, `state()` |
| Manette / HOTAS | une action liable (`scanner`), comme les autres |

`Backspace` (couper les automatismes) éteint aussi le scan tenu. Le scanner ne change jamais l'état de la simulation : il lit.

## 3. Les lots

### SC0 — Le socle : l'état, les entrées, la vérification

- **L'état** (`src/scanner/state.ts`, pur) : éteint, onde (son âge, son mode, son origine), tenu (son mode), la transition
  d'apparition ou de disparition ; le geste de ⇧@ (court, double, maintenu) décodé par une machine pure, testée sous Bun.
- **Les entrées** : ⇧@ par code (`IntlBackslash`, Maj) dans chaque mode (vol, scène, à pied) ; @ seule garde les leurres
  (`combat` « cm », Maj exclue) ; la ligne de l'aide ; la liaison manette.
- **Les réglages** (`src/settings.ts`, Paramètres › Scanner) : `scannerMode`, `scannerIntensity`, `scannerLabels`, `scannerSound`.
- **`__bh.scanner`**, l'outil TARS `scanner`, les textes FR et EN.
- **La vérification formelle** : l'action dans le graphe des actions (ACT-1…5), les réglages dans celui des réglages, le bandeau et la
  roue dans le graphe de l'interface ; un explorateur `scanner-explore` (l'alphabet : ⇧@ court, double, maintenu, Backspace, changement
  d'appareil, de mode de jeu, pause ; les invariants : un seul état, l'onde finit, rien n'écrit la simulation, Backspace éteint le tenu),
  son domaine de mutation, sa ligne dans la carte des preuves.

### SC1 — Le rendu : l'onde et le scan tenu par-dessus l'image du jeu

- Une passe **`scanner`** (calcul, pleine résolution, après la mesure de la lumière comme `stage 0 over` ; la lumière ne la lit
  jamais), dans le module de l'étage 0 ou un module voisin compilé au démarrage du device, par-dessus l'image finie.
- **L'onde dans le monde**, pas à l'écran : chaque pixel reconstruit sa position (sa distance, le rayon de la caméra) et sa distance à
  l'appareil ; le front est une sphère qui s'éloigne de l'appareil (vitesse adaptée à l'altitude et à la distance des surfaces,
  ≈ 3 s pour atteindre l'horizon utile). Sur le front : la lueur, les lignes qui s'allument, une légère déformation de l'image ;
  derrière : le mode révélé, qui s'estompe ; devant : le jeu intact.
- **Le scan tenu** : le mode à intensité basse, permanent, son apparition et sa disparition par l'anneau de C4 quater.
- L'appareil jamais recouvert ; la couleur au bon gain ; le grain ; une couleur par mode.
- Le coût mesuré au gros e2e (SC9) ; 0 passe quand le scanner est éteint.

### SC2 — Le mode « structure »

La grille et le maillage de l'étage 0 sur l'image vraie : le graticule, le maillage du sol (C13b′ ; seulement pendant l'onde et le
scan tenu), les côtes et les frontières, les contours des objets par leur identité (bâtiments, ponts, arbres). Les étiquettes : la
latitude et la longitude du point visé, le niveau de détail du sol.

### SC3 — Le mode « chargement » (la reconstruction du monde)

- **La carte des chargements** (`src/scanner/load-map.ts`) : une petite texture autour de la caméra, écrite par le CPU quand l'état
  change (pas à chaque image), qui dit pour chaque case : le niveau de relief voulu et le niveau dessiné, la source (IGN LiDAR,
  Terrarium, ETOPO), l'orthophoto (z, source), les bâtiments (cellule z15 chargée, en route, couche lointaine), la forêt, et l'état —
  en attente, en route, tout juste arrivée (l'âge depuis sa publication : elle pulse), en échec (les 404 de l'IGN en mer).
  Une seule autorité : elle lit `earth-pages`, `tile-arrivals`, les cellules ; elle ne décide rien.
- **Le rendu** : chaque pixel du sol coloré par sa case (une palette lisible, un motif hachuré pour l'attente, le front de l'onde qui
  fait apparaître les cases nouvelles) ; le ciel et le lointain tracés teintés si leur noyau est un substitut.
- **Le bandeau** : la légende, ce qui est attendu (tuiles, cellules, noyaux), le débit, le temps annoncé (`__bh.loads.wait()`).
- L'histoire : le scanner montre ce que le vaisseau a reconstruit du monde et ce qu'il lui manque.

### SC4 — Le mode « topographie »

Les courbes de niveau au-dessus de la mer (géoïde EGM2008 : h − N), leur pas adapté à l'altitude (10 m … 500 m), les maîtresses plus
marquées ; les pentes ; le relief par rapport à l'appareil (au-dessus de lui, à moins de 150 m, dégagé — à la manière d'un TAWS) ; les
zones où l'on peut se poser (pente faible, pas d'objet). Les étiquettes : la hauteur du sol sous l'appareil, les sommets en vue.

### SC5 — Le mode « identification »

Les objets classés et dessinés par leur identité (bâtiments, ponts, pylônes, éoliennes, arbres, nuages, appareils) ; une douzaine
d'étiquettes au plus, lues sur une grille de la vue quelques fois par seconde (jamais pixel par pixel) et sur les listes connues
(trafic, pistes, monuments, bâtiments et leur hauteur) : le nom, la distance, la hauteur ; le lien au radar et à la désignation (F-35).

### SC6 — Le mode « espace / physique »

En vol spatial : les orbites et les trajectoires, la sphère d'influence, les lignes du champ de gravité ; autour du trou noir : la
sphère des photons, l'ISCO, l'ergosphère, une grille courbée par les géodésiques. Les étiquettes : la vitesse orbitale, l'apoapside,
la périapside, le décalage temporel.

### SC7 — Le bandeau, la roue, le son

Le bandeau du scanner (le mode, ses compteurs, sa légende), la roue des modes (`ui/wheel.ts`), le son de l'onde et du scan tenu
(`src/audio/`), l'accessibilité (l'intensité, les couleurs lisibles), les réglages dans Paramètres.

### SC8 — Les références du code

BH-API (`__bh.scanner`), GRAPHICS-PIPELINE (la passe, la carte des chargements, leurs coûts), E2E-CATALOGUE, VOL-AVIONS et
VOL-VAISSEAUX (la touche, le cours), le manuel du joueur, le journal.

### SC9 — Le gros e2e de fin (speed)

Un e2e `scanner` (contrat) : chaque mode en onde et en tenu dans quatre scènes (F-35 bas sur Edwards, J0 Toulon-Hyères, l'orbite
au-dessus de l'Himalaya, Gargantua), par les trois entrées (touche, `__bh`, TARS) ; les captures montrées à Sam ; l'exposition stable ;
le mode chargement juste (une tuile bloquée dans le test se voit « en attente », puis « arrivée ») ; les coûts sur le M1 Max et sur
kerr-mini ; `check:explore` complet.

## 4. Ce qui n'est pas fait ici

- Aucun changement de la simulation : le scanner lit, il n'écrit pas.
- Pas de nouvelle donnée réseau : il montre celles qui sont là.
- Le mode tracé à la surface reste exclu (décision du 15 déc.) : le scanner s'appuie sur le raster près du sol.

## 5. Où en est chaque lot (18 déc. 2026, 15:15 UTC)

Le code fait foi ; ce tableau dit ce qui est livré, ce qui reste de l'intention du §3 et ce qui a été prouvé.

| Lot | Livré | Reste (de l'intention du §3) |
|---|---|---|
| SC0 | `scanner/state.ts` (l'état, le geste de ⇧@), ⇧@ par code dans chaque mode, @ seule aux leurres, la liaison manette (`input/bindings.ts`), les quatre réglages en Paramètres, `__bh.scanner`, l'outil TARS `scanner`, FR/EN ; l'explorateur `scanner-explore` (SCN-1…6), son domaine de mutation `scanner`, les graphes (2138b28ee) | — |
| SC1 | la passe `scanner` par-dessus l'image finie (E21), l'onde partie de l'œil puis le ciel, le tenu révélé par son front et dissous dans un grain, l'appareil jamais recouvert, 0 passe éteint (396d2f63f) | la « légère déformation de l'image » au front : pas faite |
| SC2 | la grille et le maillage de l'étage 0 (C13b′ seulement pendant le scan), les côtes, les contours des objets | les étiquettes (latitude et longitude du point visé, niveau de détail du sol) : pas faites |
| SC3 | la carte des tuiles de la Terre (relief et orthophotos : dessinée, suppléée, en attente, en route, en échec), le pixel dans sa tuile par Web Mercator, l'arrivée qui brille 1,5 s, le bandeau qui compte les tuiles | les bâtiments (cellules z15), la forêt, le nom des sources, le débit et le temps annoncé : pas faits |
| SC4 | les teintes hypsométriques sous un ombrage de cartographe, les courbes (maîtresses plus claires), les pentes hachurées, le TAWS ; la hauteur sur la mer (h − N), le soulèvement de la réfraction retiré | les zones où se poser, les sommets nommés : pas faits |
| SC5 | les classes du raster en couleurs, 12 étiquettes au plus (trafic, navires, objets SIG) au passage des fronts, la distance en unités du joueur | les bâtiments nommés et leur hauteur, le lien au radar et à la désignation du F-35 : pas faits |
| SC6 | l'orbite (96 directions de la conique du HUD), le prograde, la sphère d'influence, le limbe ; autour du trou : l'ombre, l'ISCO, 10 M et 20 M, aberrés ; un liseré sombre sous chaque tracé (lisible sur le disque) | les lignes du champ de gravité, l'ergosphère, la grille courbée par les géodésiques, les étiquettes orbitales dans la passe (le HUD les a déjà) : pas faites |
| SC7 | le bandeau `#scan-strip`, la roue des modes (⇧@ tenu), les sons (`scan-pulse` à la hauteur du mode, `scan-on`, `scan-off`), l'intensité réglable | — |
| SC8 | BH-API, GRAPHICS-PIPELINE E21, E2E-CATALOGUE, VOL-AVIONS §3.1, VOL-VAISSEAUX §3.2, les pages « apprendre », les manuels du joueur (F35, VAISSEAUX, EN et FR : la ligne de ⇧@), le journal | — |
| SC9 | `tests/e2e/scanner.e2e.test.ts` (contrat) : **96/96 sur le M1 Max** (headless, 1280×800, ≈ 2 min) **et sur kerr-mini** (plein écran 1920×1080, 201 s) ; rapport `docs/progress/verification/scanner.json` | — |

**Les coûts mesurés à J0** (Toulon-Hyères, le monde figé, temps GPU médian de l'image ; `gpuTimes`, `passesJs(30)` ; 18 déc. 2026, commit
5835ae478 plus le lot SC9) :

| Machine | Éteint | Relief tenu | Structure tenue | Chargement tenu | La passe `scanner` seule |
|---|---|---|---|---|---|
| M1 Max (headless 1280×800) | 10,4 ms | 11,0 ms | 12,0 ms | 11,1 ms | 0,32 / 0,36 / 0,39 ms |
| kerr-mini (plein écran 1920×1080) | 18,7 ms | 19,1 ms | 21,3 ms | 19,0 ms | 0,72 / 0,79 / 0,87 ms |

Le mode structure paie en plus les fils de l'étage 0 (C13b′) : 0,7–1,3 + 0,34 ms sur le M1 Max, **3,7 + 1,0 ms sur kerr-mini**. C'est
le seul poste qui dépasse le millimètre ; il ne coûte que pendant l'onde (3,6 s) ou si le joueur tient ce mode. Gain maximal d'un lot
d'optimisation (règle 1) : ≈ 4,7 ms sur kerr-mini en structure tenue, 0 ailleurs. À décider par Sam : l'optimiser (les fils à demi
résolution, ou sans la préparation quand la vue ne bouge pas) ou l'accepter pour un mode d'inspection.
