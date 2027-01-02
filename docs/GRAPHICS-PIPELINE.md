# Le pipeline graphique : qui fait quoi, qui consomme quoi, ce que coûte la compilation

**Document de référence, maintenu.** État du code lu : `main` à `da4e75bd` (6 novembre 2026, arbre de travail). Chaque
session qui modifie le pipeline (une passe, une cible, un pipeline, un noyau, une étape de chargement ou de
compilation) met ce fichier à jour dans le même lot — règle dans [CLAUDE.md](../CLAUDE.md), méthode au §10.

- **Contrôle mécanique** : `bun scripts/pipeline-inventory.ts --check` (≈0,2 s, sans navigateur ni GPU) vérifie que ce
  document nomme chaque libellé de passe du profileur, chaque fichier qui crée des pipelines et chaque fichier `.wgsl` ;
  `--write` régénère l'annexe A (inventaire exhaustif), `--write --sizes` y ajoute les tailles des noyaux (~16 s de CPU).
- **Place dans la stratégie** : c'est la « liste simple de passes déclarant lectures/écritures, tailles et durée de vie »
  que demande [ANALYSE-STRATEGIE-RENDU §7.5](ANALYSE-STRATEGIE-RENDU-2026-11-03.md) avant tout render graph, et la base
  des mesures de §8 (budgets par famille) et §19 (parcours complet). La [fiche système 02](systemes/02-pipeline-rendu.md)
  explique les mécanismes (TAAU, débruiteur, exposition…) ; ses tailles de fichiers et son ordre de compilation datent
  d'avant octobre — ce document-ci fait foi pour l'inventaire, l'ordre et les coûts.
- **États de preuve** utilisés partout : **code** (lu dans le source, ligne citée), **mesuré** (machine, date, source),
  **estimé** (proxy, calcul), **périmé** (mesuré avant un changement connu du même code).

Machines : **ce Mac** = MacBook Pro M1 Max ; **kerr-mini** = Mac mini M1 (écran 50 Hz) ; **kerr-pc** = RTX 5070 Ti,
Windows/D3D12. Les numéros de ligne sont ceux de `da4e75bd`.

### Le relief à son trait de côte, ses fonds mesurés (29 décembre 2026, demande de Sam, branche `feat/mer-aaa`) — code, vu sur M1 Max

- **Où** : `src/system/shore-relief.ts`, dans le worker de décodage. Requête `shore` (relief mondial, avant la première mise à l'écran, attendue 3 s au
  plus) et fin de la requête `flatten` (relevés nationaux), z ≥ 12. Entrées : hauteurs, tuile vectorielle OpenFreeMap (déjà lue pour les rues), fonds.
- **Ce qu'il écrit** : les texels de la mer sous l'eau (au fond mesuré), les terres noyées par le radar au-dessus, les plages (`subclass=beach`) en pente ;
  un relevé national gardé, sauf sa surface d'eau (≤ 1 m). Remplace `clearSeaNoise`. Une carte de distances par tuile vectorielle (528², 8 gardées).
- **Les fonds** : `depthUrls` — EMODnet WCS (0,3 à 12 s la tuile, 502 de temps en temps : trois essais) puis NOAA (≈ 1,5 s), tuile z 12 de 130². Demandés
  seulement s'il y a de la mer, quatre à la fois ; rien ne les attend, `EarthTiles.depthsIn` reprend les tuiles à leur arrivée. `measuredDepth(lat, lon)`.
- **Deux bits dans chaque hauteur** : le dernier, « relevé » (`markFine`) ; l'avant-dernier, « sec sur la carte » (`markDry`, à plus de 30 m de la mer).
- **`trace.wgsl liteWater`** : où la tuile fait 40 m par texel ou moins, une terre de plus de 0,65 m n'est plus de l'eau (elle l'était à demi jusqu'à 2 m) ;
  un texel bas et « sec » (`tileDry`) n'est pas la mer ; ses lacs et ses canaux sont dessinés (effacés avant le 30 déc.). `liteMaterial` : pas de sable mouillé ni de film des
  vagues sur un sol sec de moins de 0,8 m. Lecture de plus : une tuile par pixel bas, coût non mesuré à part.
- **`trace.wgsl shoreBehind`** (1er janv. 2027, `fix/rive-pente`) : un pixel dit mer alors que son triangle est à plus de 0,65 m suit son rayon plus loin, six lectures du relief au plus ; la terre qu'il y rencontre donne la matière
  (`gqS`, `hS`, dans `shadeLite` comme dans le noyau de matière séparé). Le petit noyau sous la mer proche rend la tuile. Levier : `shoreSwellAblate` 32.
  Coût (M1 Max, **2250×1461**, la définition du joueur, 2 janv. 2027 02:25 UTC, `d2f9c59fc`, `probes/shore-slope-cost`, deux noyaux échangés dans une page, 20 tours, temps de l'image entière, ± une erreur type, [relevés](progress/rive-pente/cout-2027-01-02.json)) :
  montagne, sans mer, **+0,51 ± 0,06 ms** sur 32,8 (A/A −0,14 ± 0,06) ; large +0,20 ± 0,12 sur 27,4 (A/A 0,09 ± 0,13) ; rivage, mer proche, +0,31 ± 0,06 sur 35,2 (A/A 0,02 ± 0,11) ; rivage, mer proche éteinte, +0,34 ± 0,05 sur 32,5, machine en « Moderate », à refaire.
  Témoin vu sur les quatre vues. La règle ne sert pas en montagne : c'est sans doute le noyau plus gros qui coûte (supposé). Limite de 0,3 ms dépassée en montagne, pas prouvée au large. kerr-mini : non mesuré.
  *Périmé* (M1 Max, 1800×1169 et non 1440×810, 1er janv. 2027 16:24 UTC, `db90b562c`, `probes/shore-slope-cost`, deux noyaux échangés dans une page, ± une erreur type) : rivage de Marin, mer proche éteinte, −0,04 ± 0,05 ms sur 22,8 (A/A 0,03 ± 0,04).
  Mer proche allumée : 0,07 ± 0,24 ms (A/A −0,35 ± 0,33), trop de bruit pour conclure.
- **`shadeLite` sort tôt** sous la mer proche (eau entière), et pour tout le sol de la Terre vu de sous l'eau. L'eau calme derrière le rivage reste ombrée.
- **Limites** : z < 12 tel quel ; zones hors ligne sans fonds (lit en pente douce) ; le bâti étalé par le radar reste derrière les plages.

### La mer de près sur Edmunds (30 décembre 2026, demande de Sam, branche `feat/mer-edmunds`) — code ; coût mesuré avant optimisation

- **Un contrat par monde** : `src/sea/world.ts SeaWorld` (figure, niveau, sol et fond). La mer proche ne demande plus rien à la Terre quand elle est ailleurs. Sur Edmunds, la mer
  est le sol plat à la hauteur 0 : `sceneIn` la reconnaît à sa hauteur (`N.cloud.w`), sans marque d'eau. Les canyons creusés sous ce niveau ont la leur, sans houle.
- **Le fond** : `terrain.ts edmundsSeabed` = `trace.wgsl edmundsSeabed` : jusqu'à 5 m de plus, l'essentiel dans les 80 premiers centimètres de l'ancienne profondeur. Zéro à la
  profondeur zéro : ni la terre ni le trait de côte ne bougent. Rien dans les canyons.
- **La sonde de lumière** (`env`) a enfin l'air des mondes de Gargantua (`nearAir`, balance des blancs comme l'image). Sans lui, son ciel d'Edmunds était 6 à 136 fois plus sombre que
  celui qu'on voit. Cela change aussi la lumière des appareils sur Edmunds, Mann et Miller : **pas encore regardé sur eux.**
- **Une passe de plus**, `edmunds clouds: sea mirror` (`skyCs`, `src/edmunds-clouds.ts encodeSky`, 128 × 64, toutes les 1,5 s, seulement près de l'eau et s'il y a des nuages) : la même
  marche que l'image, dans le ciel que la mer reflète ; lue par `skyIn` (liaison 19, `N.deck`). Vue sous les nuages et l'orage (ciel reflété et ciel vu à 2 % près) ; coût non mesuré.
- **Au large** : l'eau d'Edmunds reflète la sonde (`seaSkyRadiance`) au lieu d'un ciel écrit en dur ; son reflet est moyenné sur la rugosité.
- **L'ombre du relief d'Edmunds** (`nearShadow`, 30 déc. 2026) s'arrête au plus haut sol que permet le climat du pixel (`edmundsCeil`, jumeau dans `terrain.ts`), et la hauteur du point n'est lue qu'une fois
  (`RELIEF_HELD`) : 3,4 ms rendues en moyenne sur kerr-mini, même image. Ses pas proches lisent le relief à 8, 20 et 32 m (`EDM_STEPS_M`) au lieu de six fois : 3,5 ms de plus, même image (`liteSkip` 16384 remet les six). Coupes propres à Edmunds, sur des bits que seul le sol de la Terre lit ailleurs (`edmCut`) : `liteSkip` 128 l'ancien chemin, 64 la normale du relief, 32 l'ombre
  des nuages, 262144 le grain fin, 131072 tout l'ombrage du sol, 256 la profondeur d'eau du pixel lui-même. Mesure : `sea-budget.e2e` ([PLAN-MER-OPTIM](PLAN-MER-OPTIM.md)).
- **`bodyLite` sort tôt** sur l'eau que la mer proche couvre (`P.wake[0].y`), avec une couleur d'eau unie ; `liteSkip` 1024 la remet pour comparer.
- **Coût sur kerr-mini** : +21 à +43 ms avant cette sortie, qui rend −36,3 à −13,0 ms (30 déc., 3e12d53d5) ; tableau dans [PLAN-MER-EDMUNDS-AAA](PLAN-MER-EDMUNDS-AAA.md) §6.

### La mer de près (29 décembre 2026, demande de Sam, branche `feat/mer-aaa`) — code, coût mesuré sur M1 Max

- **Ce que c'est** : à moins de 260 m de haut et de 900 m d'un rivage, l'eau d'Overclock.js (`vendor/overclock`, MIT) prend la place de la nôtre jusqu'à
  700 m, en fondu jusqu'à 1 500. `src/sea/near-sea.ts` décide et raccorde, `src/sea/near-coast.ts` lit la côte, `src/sea/near/` (module `/near-sea/index.js`,
  chargé au premier besoin, ≈ 849 Ko gzip) héberge Three.js r187 **sur notre device, pour cette passe seule**. Réglage `nearSea` ; il faut 32 textures et
  9 tampons par étage, sinon notre mer reste.
- **Sa place** : `encodePost`, après les appareils dans la scène, avant `temporal`. L'encodeur de l'image est coupé là (`src/util/split-encoder.ts`) : l'invité
  soumet ses propres commandes. Ses passes portent « near sea: … » ; celles sans nom de Three, « near sea: drawing n » (`gpuprof.ts guest`).
- **`src/shaders/near-sea.wgsl`** : `near sea: the scene in` (`sceneIn` : `hdr`, `moments`, `sceneDepth`, carte du rivage → image rgba32float, couleur et
  distance ; −1 là où est notre mer ou le sol sous elle ; première rangée et première colonne : la distance du pixel voisin, la leur peut venir du bord opposé) ; `near sea: the sky in` (`skyIn` : la sonde → équirect 128 × 64, toutes les 1,5 s ; les niveaux flous de Three, trente dessins, seulement si ce ciel a changé : `skyStale`) ;
  `near sea: the beach's sand` (`beachIn` : couleurs du sable et de la roche du jeu, relues) ; `near sea: the scene smaller` (`sceneSmall`, réglage `nearSeaRes`, 75 % par défaut : la scène prêtée à la taille de l'image de l'eau, `near-sea.ts nearSize` ; agrandie dans `nearAt` entre les quatre pixels voisins, passage resserré de `crisp` = 1,6 ; à 100 %, pas de passe ; toutes les images de l'invité sont à cette taille) ; `near sea: over the scene` (`sceneOutMain` → `hdr`,
  `sceneDepth`, mouvement : ses pixels ont leur propre historique).
- **Les appareils et les bateaux sur elle** (30 déc.) : `ship: shadow on the sea` (`src/ship.ts encodeSeaShadow`, `ship.wgsl seaShadowVs` : ce qui flotte ou vole bas à moins de 1 500 m, projeté le long du Soleil sur la mer au
  repos, r8unorm à la taille de la vue, sans profondeur ; pipeline compilé en asynchrone au premier besoin), juste avant ces passes ; `sceneOutMain` la lit (liaison 17), et la profondeur d'eau de chaque pixel (`looks`, liaison 18) pour la poser aussi sur le fond. Leur image plate (`mirrorVs`) n'est plus dessinée à moins de
  `sea.near` (700 m) : la mer proche les reflète elle-même. Coût non mesuré.
- **Le souffle d'un rotor** (30 déc., `src/shaders/rotor-wash.wgsl`, le même texte dans `trace.wgsl`, tenu par `tests/rotor-wash.test.ts`) : rides, couronne et filets d'écume calculés par pixel, sans passe ni cible nouvelle. Mer
  proche : `picture-wgsl.js look_at` (uniformes `wash`, `washGo`, `washes` ; `near-sea.ts wash`), le blanc passe par sa propre mousse ; les gouttes et la brume par `spray` (`MIST`). Mer du large : `seaCraftWake`, noyau de l'eau.
  Coût mesuré (kerr-mini, 30 déc., 87b546e01, H145 à 4 m, 1280×720, `near-wash` `WASH_COST=1`) : +4,9 ms mer proche, dont 0,8 pour la brume, +2,4 au large ; sans rotor, à moins de 1 ms de `main`.
  L'ombre d'un appareil (`sceneOutMain`) est lue une fois par pixel, à la profondeur d'où vient la lumière qu'on voit, et non plus à la surface et au fond.
- **Notre mer dessous** : `P.wake[0].y` = distance couverte ; `shadeWater` et `shadeWaterOpen` y écrivent un pixel fini noir et sortent, la surface maillée
  (`sea surface`) n'est pas dessinée. `near sea` a demandé la distance du marcheur dans `sceneDepth` (`layer-depth`, case 3). À pied près de la mer, l'image est
  en raster (`walkRasterNow`).
- **Profileur** : `prof.busyMs` et `own` (`gpuprof.ts shares`) partagent les horodatages qui se chevauchent ; la somme des passes, elle, comptait dix fois une
  chaîne de mips. 192 passes au plus (64 avant : une image au bord de l'eau en perdait).
- **La marée** (29 déc., `src/sea/tide.ts`) : `P.wake[0].z` = son niveau [m], `.w` = son amplitude au lieu ; la table du géoïde (`TABLE_GEOID`) est réécrite avec elle, et
  `earthH` rend des hauteurs comptées depuis la mer du moment (`overSea`, `seaClamp`). Le cache de relief se refait à chaque pas (sa révision la contient) : 10 cm au moins,
  4 s au plus vite. `baredGround` colore le sable découvert. Aucune passe ni cible nouvelle ; coût non mesuré.
- **Navires, brume et ciel couvert** (29 déc., lot MP11 à MP14) : l'uniforme `NearSeaU` passe à 480 octets (`white` : l'eau blanche éclairée et l'horloge ; `ships` : 8 navires
  en route ; `cloud` : couverture et pluie). `sceneOutMain` lit aussi `sky` (liaison 15) : écume d'étrave et de sillage (`shipFoam`), voile de brume pris à l'horizon de ce ciel
  (neuf lectures, seulement si l'extinction n'est pas nulle). `skyIn` donne à un ciel couvert son dégradé (CIE) et le met à l'échelle du ciel montré ; `beachIn` compare les
  deux (`beach[3]`, tampon de 64 octets, relu ; `near-sea.ts matchSky`). Aucune passe nouvelle ; coût non mesuré.
- **La sonde `env`** (`trace.wgsl`) pose les couches plates de la météo sur son ciel (`cloudsFallback`, `wxLightUnder`) quand `HAS_WX` : tout ce qu'elle éclaire (appareils compris) voit
  un ciel couvert sous un ciel couvert. Coût non mesuré.
- **Le fond suit l'œil** (`near/squares.ts`, 30 déc. 2026) : quatre carrés de 257 × 257 hauteurs (cases de 0,5, 2, 8 et 32 m), lus par bandes nouvelles, 2,5 ms de fil principal par image au plus, puis envoyés à la texture du carré
  entier. Après un changement du sol, les quatre paraissent à la même image. La première lecture se fait pendant que l'eau se prépare.
- **Quand le sol change** : `near/host.ts` groupe les changements (1,5 s de calme, 6 au plus) avant de refaire les dalles, 5 s avant de replier la houle ; 2 ms de
  page par image, et autant entre deux images tant qu'il reste des dalles.
- **Coût** : +4 à +11 ms selon la vue, jusqu'à +20 quand le Mac a chauffé davantage (tableaux : [PLAN-MER-PROCHE-AAA](PLAN-MER-PROCHE-AAA.md) §5, avec machine et conditions).

### L'eau des tuiles décodée plus vite (28 décembre 2026, demande de Sam) — code, mesuré sur Mac mini M1

Aucune passe, donnée ni image changée : `water-mask.ts` remplit les plans d'eau en lisant chaque segment sur ses seules lignes, plus sur les 1 024 (`fillRings`). Même couverture au bit près sur 500 vraies tuiles.
Dans `tile-decode-worker`, pendant les 60 s qui suivent un placement à Nice : `waterMask` 2,6–2,7 → 0,7 s, appels compris (Mac mini M1, 28 déc., `8c05cc6aa` contre `ddb0b9e55`, [mesures](progress/verif-calculs-2026-12-29/mesures.json)). Périmé : 5,2 → 0,7 s, un passage par version sur une machine chargée.
Les coordonnées des tuiles se lisent en entiers (`src/system/tile-reader.ts`) : Chrome abandonnait `readSVarint` de `pbf` environ 6 000 fois par arrivée, 4 à 6 fois depuis. Sous le profileur, 3 arrivées sur 13 occupaient ce worker 53 à 57 s sans cette lecture, aucune sur 8 avec (écart encore compatible avec le hasard).

### La forêt d'Edmunds placée hors de l'image (28 décembre 2026, demande de Sam) — code, à-coup mesuré sur Mac mini M1

Aucune passe, cible ni pipeline changé. Les arbres proches et les imposteurs lointains (`src/edmunds-placement.ts`) sont placés par le worker de calcul (`cpu-worker.ts`, tâches `edmundsTrees` et `edmundsFarTrees`), plus par l'image.
- **Quand** : tous les 210 m (proches) ou 3 200 m (lointains), ou quand un réglage de la forêt change. Un seul placement de chaque sorte en cours ; l'ancienne forêt reste dessinée jusqu'à ce que la nouvelle soit envoyée au GPU (`src/off-frame-patch.ts`).
- **En vol rapide** : la demande part plus tôt, de ce que la caméra parcourt pendant un placement. Sans cela, à 300 m/s, la zone suivante n'arrivait qu'à 260 m : le dernier rang d'arbres manquait 50 m de plus. Mesuré à 70 m du sol, Mac mini M1, distance la plus grande au centre de la zone dessinée, à 60, 150 et 300 m/s : 221, 237, 260 m avant cette correction ; 205, 203, 220 m après ; 211, 218, 222 m quand l'image plaçait les arbres.
- **Qui attend** : `edmundsForest.preparing` reste vrai pendant un placement. Les films et les e2e le lisaient déjà.
- **Mesuré** (e2e `edmunds-cost`, vol de 25 s, deux passages par version, contre `8b42df7b4`) : image à chaque reconstruction 136–161 → 50–75 ms ; images de plus de 100 ms 7 → 0 par vol ; rafraîchissement médian inchangé (16 ms).

### Les sommets du sol placés par un sinus exact (28 décembre 2026, demande de Sam) — code, cause mesurée sur Mac mini M1, coût non mesuré

`terrain-raster.ts` `terrainPoint` : les écarts d'angle d'un nœud à l'ancre de sa fenêtre passent par `sinSmall` (série), pas par `sin()`. Celui du M1 se trompe jusqu'à 1,9e-7 près de 0, 1,2 m au sol : au niveau 0 (nœuds à
1,2 m) des nœuds tombaient l'un sur l'autre, et le sol devenait des dalles et des murets. Aucune passe ni table changée. Garde : `tests/terrain-small-sine.test.ts`.

### Le Soleil et son dessin propre, partout (28 décembre 2026, demande de Sam) — code, image et coût mesurés sur ce Mac (Apple M1)

Aucune passe, cible ni pipeline ajouté. Les « couches de disque » (`renderer.discRects`, `trace.wgsl main` `wid.z ≥ 1`, quatre rayons par pixel) existaient au-dessus du raster de la Terre ; elles servent maintenant dès que
les rayons du ciel sont espacés (`sparseDiscs`, repris de `4d422b4a3`).
- **Qui dessine le Soleil** : sa couche, seule. Les rayons espacés du ciel sautent son disque (`SUN_LAYER`) et le point de `farPoints` (`SUN_DRAWN`).
- **Marques** (`moments`) : un pixel est « astre » (`DISC_BODY_DEPTH`) si un rayon de l'image a pris de sa lumière (`DISC_HIT`, `SUN_TAKEN`) **ou si son historique en contient** (poids > 1,0005). Un pixel de ciel noir du
  rectangle est vidé (couleur 0, estampille 0, marque « astre ») : `resolve` lit ses quatre coins sans regarder leur âge.
- **`resolve`** : `R.u.y` porte l'estampille de l'image dans ses 24 bits hauts, le décalage dans les 8 bas. Un pixel « astre » d'une autre estampille est périmé. **`temporal`** : un tel pixel n'entre pas dans les bornes
  du voisinage quand le pas dépasse 1 ; autour du disque, le pas est de 1. Ces deux contrôles ne se font que près d'un disque : `nearDisc`, les rectangles de l'image dans `Resolve.discs` (tampon de 64 octets).
- **Coût** (Mac mini M1, 28 déc. 2026, 1920 × 1080, contre `66c4c6487`, sonde `probes/sun-cost`, deux passages versions échangées) : **+0,4 ms** en orbite, **+0,2 ms** en vol.
- **Couronne** : multipliée par le mot `bodies[BV·k + 3].y`, écrit par le processeur à chaque image (`solar.ts` `coronaShown(starShare(…))`) : 1 sous 0,2 % du disque visible, 0 au-dessus de 3,3 %. À 0, sa boucle est sautée.

### Les viaducs de Luxembourg relevés par l'ACT (3 décembre 2026, demande de Sam) — code, coût mesuré sur une vue

Le pont Adolphe, la Passerelle et le pont Rouge (`bridge-catalogue.ts`) sont maintenant dessinés à partir des **ponts LOD3 de
l'ACT** (2019, CityGML, CC0) au lieu de leurs pièces paramétriques (`notableParts`). Aucune passe, cible, pipeline ni shader
n'est ajouté ; seul le contenu du décor change.
- **Préparation hors frame** : `scripts/build-lux-bridges.ts` effectue toute la conversion. Il passe les coordonnées LUREF en
  WGS84 puis sur un plan local en mètres (`metresPerDegree`), en gardant les hauteurs au-dessus de la mer. Il découpe la
  chaussée relevée, là où le catalogue dessine son tablier roulable. Il soude les sommets et simplifie à 3 cm près
  (meshoptimizer). Il découpe enfin le tout en pièces de contact : une grille de 3 × 2 m le long de l'axe, où chaque case garde
  son point bas et son point haut. Les ouvertures d'arche restent ainsi ouvertes, et les cases sous le tablier s'arrêtent
  0,6 m sous lui.
- **Volume** : 228 407 → 63 849 triangles et 752 pièces. Le résultat est `assets/lux/bridges/lux-bridges-<hash>.bin` (KNM1,
  1,31 Mo).
- **Chargement** : la page fournit l'URL de l'asset dans `SceneryRequest.notableMeshes`, car le bundle du worker ne peut pas
  embarquer un fichier. Le worker du décor le charge une seule fois, et seulement quand l'un de ces ponts est dans
  `NOTABLE_REACH_M`. Si le chargement échoue, il dessine les pièces paramétriques et l'erreur apparaît dans `surveyError`.
- **Enregistrement** : chaque pièce est un solide (kind 3). Son maillage est marqué `BRIDGE_PAINT | peinture` (granit,
  acier sombre, gris-vert, International Orange, béton), comme les autres ponts remarquables. Collision et carte d'ombre
  passent par sa boîte.
- **Tablier roulable** : il reste celui du catalogue, remis sur le relevé. La Passerelle est déplacée de 4,47 m vers l'est et
  élargie à 15 m ; le pont Rouge est élargi à 28 m. Leurs profils viennent du relevé (`deckProfile`).
- **Levier A/B** : `renderer.surveyedBridgesOn` (hash `surveyedBridges=0`). Compteurs : `earthScenery.stats()`
  `surveyedBridges`, `surveyedPieces`, `surveyedTriangles`.
- **Coût GPU** : ~~non mesuré~~ (périmé). **Mesuré sur une vue** (M1 Max headless, 3 déc. 2026 ≈ 18:55–19:15 UTC, `956150ab`,
  `PONTS_AB=3 luxembourg-ponts`, pack national local) : le Pont Adolphe plein cadre depuis le parc de la Pétrusse, 3 tours
  alternés, p50 relevés − catalogue **−0,03 ms**, écart A/A ±0,1 ms : nul à la précision de la mesure. Les trois autres vues
  (le pont vu de haut, la Passerelle, le Pont Rouge : les 63 849 triangles à l'écran) sont inexploitables : la pression
  thermique est passée de Nominal à Heavy pendant la série, avec des sauts de 60–118 ms des deux côtés. Restent à mesurer
  sur une machine froide ou sur kerr-mini.
- **LU-V (3 déc. 2026, soir, demande de Sam « Go 1, 2, 4, 5, 6, 7 ») — tous les ouvrages du relevé, la pierre, les écrans.**
  Le même zip LOD3 compte 51 ouvrages ; `build-lux-bridges.ts` les convertit tous et génère `src/system/bridge-survey-lux.ts`
  (`LUX_SURVEYED`, 48 entrées hors des trois du catalogue : barrages de Vianden et d'Esch-sur-Sûre, A1 sous la piste du
  Findel, A6, A13, B7, ponts du Grund, passerelles…). Pour une route dont le relevé montre une chaussée (≥ 5 m de large sur
  ≥ 35 % de la longueur), l'axe est une polyligne (Douglas–Peucker 0,5 m), la chaussée relevée est découpée et un tablier
  roulable est généré sur son profil (12 entrées) ; sinon l'ouvrage est dessiné entier (`deck: false`) et, sans tablier
  trouvé, les tabliers OSM restent ceux qu'on roule (`clips: false`, aussi pour les barrages). Portée de chargement par
  ouvrage (`reachM` = 8 × max(longueur, 3 × hauteur), bornée à 1,5–15 km). Asset : 746 238 → 248 449 triangles, **6,1 Mo**
  (KNM1). Peinture automatique par la couleur CityGML (rouge, vert, acier, béton, grès, enrobé). Deux peintures ajoutées
  (`BridgePaint.Sandstone` 9, `Asphalt` 10) ; la palette de `liteMaterial` passe de 9 à 11 entrées, et le granit et le grès
  reçoivent un **appareil de pierre procédural** (assises de 0,55 m, blocs de 1,1 m décalés d'une demi-pierre, teinte par bloc,
  joints sombres), calculé dans le repère du décor, éteint quand un pixel couvre plus de 4 à 25 cm (`fpM`). Le pont Rouge
  perd ses écrans vitrés (faces à plus de 12,5 m de l'axe au-dessus de chaussée + 1,1 m : la frange rouge déchiquetée).
  Aucune passe, cible ni pipeline nouveau. **Coût GPU : non mesuré** (captures de `luxembourg-ponts`, 6 vues, M1 Max
  headless, 3 déc. ≈ 19:45–19:51 UTC : réglages de capture, pas une mesure ; vue de Schieren à 115–119 ms des deux côtés,
  forêt dense).

### Films image par image : la boucle tenue, l'horloge du film (2 décembre 2026, PLAN-VIDEOS-PROMO PV0) — code, mesuré sur kerr-mini

**Sonde Canigou, 7 décembre 2026** (`3eeda2312` + outil média local) : kerr-mini, run
`20261207-201653-canigou-view`, 1280×720 natif, champ exact 2° (`film.eye`), air 8 °C / 1 022 hPa / RH 0,425,
œil 162 m MSL. Table R4 publiée : relèvement à 252,8 km / 2 784,66 m = **1 018,91 m** (CPU **1 018,74 m**).
Le sol relevé ne produit pas de silhouette identifiable ; le critère optique du média échoue. Accord de table ≠ preuve
d'occultation du massif. Aucun pipeline modifié, aucun coût de passe mesuré. [Captures et limites](progress/canigou-marseille/README.md).
Sonde de couverture suivante, même machine/arbre, `20261207-202441-canigou-tiles` : à l'emplacement du sommet,
`earthTiles.heightAt(q, 12, true)` ne trouve que z7 depuis Marseille (résolution 901 m, h MSL 2 403 m), contre z14 pondéré
en vue locale (résolution 12,46 m, h 2 774 m). Les tuiles fines manquent donc depuis Marseille. La portée géométrique des
anneaux ne garantit pas la conservation de la crête ; hauteur interpolée du cache GPU non relue. [Mesures](progress/canigou-marseille/tile-profile.json).

**Préparation des tables d’air, 7 décembre 2026** (`f97639cfe` + correction non commitée de `promo-earth-effects`) :
les constructeurs de réfraction/transmittance avancent par tranches dans `writeParams`. Pendant un film figé, demander
une image sans invalider une scène convergée peut ne plus les faire avancer. Le média demande maintenant `touch()` et
`film.converge(8)` pendant cette préparation (plafond 60 s), sans pas de simulation ni capture. Aucune passe ni ressource ajoutée.
Source : échec `20261207-142905-dash-142905`, puis aperçu `20261207-143734-effects-air-check` sur **kerr-mini** :
réfraction publiée après un premier relevé à 974/4 096 entrées du limbe, compteur du film toujours à 0 ; six plans / 72 images,
3 s HDR10 720p24, ratio 1, raster 1, ombrage every, sous-échantillonnage 1. `cuts.json › renderMs` : médiane **897 ms**,
p95 **1 085 ms**, maximum **1 381 ms**. **PROMO_WAIT=0**, décor encore incomplet : mesure de cet aperçu technique seulement,
aucune comparaison ni promesse de cadence ou de qualité finale. Le film complet de 76 s avec attente des données reste à faire.

Pour les vidéos promotionnelles (`__bh.film`, mode promo du réalisateur des e2e), la boucle (`main.ts`, `filmHold`) ne dessine
**que les images demandées** : `frame()` avance la simulation de 1/fps s puis laisse passer une seule image. Aucune image de
convergence ne passe sur la scène figée, si bien que l'image capturée est bien celle du pas, avec son mouvement. Pendant un film :
- `renderer.frameMs()` lit l'horloge du film (`frameNow`) au lieu de l'heure murale (flashs, animations) ;
- `shutterShare` donne l'obturateur du film (0,5 = 180°) au lieu d'un rapport sur l'heure murale entre deux images ;
- le décor proche ne passe jamais en scènes « rapides » (`earthScenery.speed = 0`).

Aucune passe, cible ni pipeline n'est ajouté.

**Mesure** (kerr-mini, 2 décembre 2026, e2e `promo-engine`, 1920×1080, pixel ratio 1, raster à l'échelle 1, `earthRasterShading:
"every"`, F-35 à Chamonix au couchant) : **614 ms par image en médiane** (95ᵉ centile 679 ms, maximum 704 ms), du pas à l'image
finie sur le GPU, capture PNG non comprise ; environ 1 s par image en tout. 120 images sur 120 à 1920×1080, en raster, sans donnée
manquante. Avant la règle du décor proche, chaque image attendait 20 s une scène complète qui ne venait pas.

**Le Studio, l'image complète (4 décembre 2026, [PLAN-RENDU-VIDEO-AAA](PLAN-RENDU-VIDEO-AAA.md) RV1–RV2) — code, aucune passe
ajoutée.** L'horloge du film a un seul propriétaire, `src/studio/film-clock.ts` (`FilmClock`, créé par `main.ts` ; `__bh.film` le
lit). Les données d'une image ont aussi le leur : `src/studio/readiness.ts` `worldReadiness` (le corps de `flightReady`, déplacé
sans changement ; `__bh.sys.flightReady` en est un client). **Les compilations sont toutes comptées** : `src/gpu-pipelines.ts`
`trackPipelines(device)` enveloppe `createComputePipelineAsync` et `createRenderPipelineAsync` du device (à sa création) et tient,
par libellé, celles en cours et celles échouées. `renderer.frameCompleteness()` → `{ complete, compiling, standIns, failed }` réunit
`compilingNow` (noyaux du traceur), ces pipelines en cours, la file des variantes, et les remplaçants que la dernière image a
dessinés faute de sa variante (`traceVariant` : la variante couvrante ou le remplaçant raster, `standInsNow`, vidé à chaque image).
Le réalisateur des e2e (`compiled()`, `frame()`) lit ce contrat. **Le Studio** (`src/studio/studio.ts`, RV2) l'attend à chaque image
d'un film (redessin de la même scène, `converge(1)`, jusqu'à complétude, plafond 30 s), puis relit l'image affichée
(`exportRGBA(shown)` : sortie du suréchantillonnage temporel à la taille de la toile, un `renderDisplayed` de plus par image) et
compose `canvas.fl-hud` en 2D. Pendant un film la toile est à la taille du film × son ratio quelle que soit la fenêtre (`main.ts`
`studioFrame`) et l'échelle de rendu tenue à 1 : les cibles sont refaites au départ et à la fin. Aucune passe ajoutée. Les pipelines créés en synchrone (`createComputePipeline`) ne
sont pas comptés dans les compilations en cours : ils bloquent la soumission et n'arrivent jamais en retard. Non mesuré ; témoins unitaires seulement
(`tests/gpu-pipelines.test.ts`), le témoin dans le navigateur reste à faire avant que le Studio ne s'y fie.
**Le recensement de ce qui a été fait (9 déc. 2026 UTC, `8937d70c9`, PLAN-REGLAGES-MACHINES M2)** : le même enveloppeur compte aussi
chaque pipeline (synchrone ou non, calcul ou rendu) et chaque module de shader créés depuis la naissance du device, avec leur date,
leur durée (l'appel synchrone, ou la compilation jusqu'à son règlement), leur libellé et la taille du WGSL : `renderer.pipelineCensus(since)`
→ `{ pipelines, shaders, shaderKiB, ms, log }` (les 1 500 derniers). Sur l'iPad, il se lit contre la mémoire du processus GPU de Safari
(`ipad.ts diag`, lignes MEM), qui monte de ~232 à ~380 Mo à l'arrivée du décor. Témoins unitaires (positif et négatif) ; le chiffre iPad
s'écrit au carnet quand il est mesuré.
**Les enregistrements (RV7, 4 déc.)** : `src/studio/rec-session.ts` garde, après chaque `renderer.frame`, ce que le renderer a dessiné du
vol (champs `ship*`, `combatOthers`, `seaWakes`, `shake`, `combatGlares`, `eotsHeat`, `shipFocus`, horloge de l'eau, exposition) ;
filmés, ces champs sont posés par la source du Studio à chaque image et `sim.applyRender` n'est pas appelé (`recs.play`). Aucune passe,
aucune ressource GPU ajoutées ; les traînées rejouées par `game/trail-replay.ts` (code commun avec le replay S3).
Depuis le 4 déc. au soir (« tout ce qui est dans la vue ») : aussi les autres de la salle (`netOthers` → `netShips()`), les feux du
trafic, les pièces mobiles et écrans (A320, PCD du F-35 redessiné depuis ses données), la pluie, la houle et **les horloges de la
météo** (`renderer.weatherClocks()` : dérive des nuages, mouillure du sol, horloge de la pluie). Filmées, ces dernières passent par
`renderer.wxHeld` : `weatherParams` écrit la dérive et la mouillure tenues au lieu de les avancer avec l'heure de la scène (le bloc
météo du traceur, mêmes 24 paramètres). Les champs sont réécrits juste avant `renderer.frame` (`RecSession.reapply`), et la session
réseau est mise de côté pendant un film (elle remettait la scène à l'heure de la salle toutes les 5 s : nuages qui sautent, avion de
la salle à des milliers de km sur ces images). Aucune passe ni ressource ajoutée. Le HUD (calque 2D, hors GPU) lit, pendant un film,
l'aide de piste et le futur enregistrés (`RecSession.hudView`), interpolés entre deux images.
**Le trajet préparé (RV8, 4 déc.)** — étape de chargement d'un film, avant sa première image : chaque image enregistrée garde la place
de la vue (`renderer.viewGeo`, l'œil de la couche lointaine) ; `studio/route.ts` en tire le trajet et la sélection de cellules commune
à `flightReady({ track })` ; `prepareRoute` (`studio/readiness.ts`) fait les cellules bâtiments (toute la couche lointaine, 20 km du
trajet, depuis le 2ᵉ lot), puis rues et maillages — plus les forêts (112 s de préparation pour 13–26 s évitées, Paris) —, sur des
workers à elles, dans les caches que lisent les pools du jeu. Les tuiles de relief et les orthophotos ne sont pas préparées (80 s
d'attente cumulées sur un film de Luxembourg, 4 déc.). Aucune passe ni ressource GPU ; le temps de chaque attente d'image compté par
raison (`waitBy`). Mesures : e2e `studio-rv8` (référence `RV8_PREP=0`, puis préparé ; `RV8_PLACE=lux` avec le paquet national).
**Les cellules préparées contre fabriquées (U0, 22 déc. 2026)** — étape de chargement d'une arrivée sur Luxembourg, sans passe
ni ressource GPU nouvelle. Mesuré (M1 Max, e2e `u0-lux-pack`, production, 2 + 2 passages par série ; ANALYSE-USINE-DONNEES §11) :
calcul des workers de cellules avec le paquet 64–307 s, sans 486–883 s ; 757 k triangles proches contre 300 k ; temps jusqu'au
monde complet sans écart établi (A/A de 46 s). Données : `docs/progress/usine-donnees/`.
**Les tuiles pendant un film (RV8, 4 déc.)** : la publication des pages (J2-1, `EarthTiles.publish`) et le départ des chargements
(`FrameBudget`, 2 ms) n'ont plus de budget par image pendant une capture (`earthTiles.film`, posé par le renderer avant `publish`) :
toutes les pages arrivées publiées dans l'image, chaque chargement parti dès qu'il est demandé (le plafond d'envols, `MAX_INFLIGHT` 8,
reste). Mesuré (ce Mac, e2e `studio-rv8` Luxembourg-ville, passages alternés) : attente des tuiles 97,3 / 111,9 s → 56,4 / 49,5 s,
film 155,8 / 172,7 s → 129,6 / 119,2 s ; les relevés « page » d'environ 1 350 à 58. Reste à l'image 0 l'affinage national de 8 tuiles
z 14 (« refine », 22–27 s), données sur disque.
**La scène proche pendant un film (RV8, 4 déc.)** : les révisions des rues (`EarthScenery`, au plus une toutes les 20 s,
`STREET_REBUILD_MS`, et 4 s après la première arrivée) suivent l'horloge du film (`setRhythm`, `frameNow`) pendant une capture, le
temps réel sinon. Sur le temps réel, une image de film de 20–30 s déclenchait une scène complète à chaque image : Luxembourg-ville
406,9 s pour 252 images (témoin `RV8_RHYTHM=wall`, levier `earthScenery.filmRhythm`) contre 133,5–155,4 s (ce Mac, 4 déc.).
**La scène proche centrée le long d'un film (RV8, 5 déc.)** : le Studio pose `earthScenery.focus` sur le tronçon du trajet de chaque
image (`route.ts` `sceneFoci`) à la place de l'avance de l'appareil ; sous ce centre, des scènes complètes seulement, et aucune
demandée (`earthScenery.paused`) tant que `prepareRoute` n'a pas fait les cellules de bâtiments puis de rues à 3,7 km du premier
centre (2–6 s). Une révision des rues n'est demandée qu'une fois par cellule (les cellules jamais gardées, remplaçants du
Luxembourg, refaisaient la scène toutes les 20 s). **La file de l'affinage national** (`EarthTiles`, 14 places) sert les tuiles
affichées d'abord et fait gagner une passe par `NATIONAL_TIMEOUT_MS` d'attente (une z 11 affichée attendait 179 s). Mesuré (ce Mac,
e2e `studio-rv8` Luxembourg-ville, passages alternés, témoin `RV8_FOCUS=0`) : films 142,8 / 140,4 s → 126,4 / 115,2 s.
**Les photos du sol au zoom (1er janv. 2027, [fiche](ETUDE-IMAGES-ZOOM-2027-01-01.md))** : champ vertical sous 15° (jusqu'à 20° une fois
là), deux fenêtres de 8 × 8 tuiles de plus, là où l'image montre le plus de sol qui y gagne (`photo-aim.ts`, avec les lectures de la grille
de zoom) : le niveau qu'un pixel vaut, et celui juste au-dessus. Deux couches de plus à `imagery 2048` (45 Mo), faites au premier zoom par copie,
rendues 60 s après le dernier (`earth-tiles.ts zoomTexture`) ; refusées par la carte, rien ne change. Table `TABLE_PHOTO_ZOOM` (6 vec4, en
fin de table), lue par `trace.wgsl earthImageryZoom`, appelée une fois par pixel du sol sous une seule condition. 128 tuiles au plus par visée, celles que
l'image montre. Levier : `renderer.photoZoomOn`. Mesuré (M1 Max, 1 500 px, 60 images/s, même page, en alternance) : éclairage du sol +0,12 ms au
Cervin (A/A 0,01), +0,20 au Mont Blanc (30 images/s, A/A −0,06), +0,36 et +0,41 au Teton (30 images/s, A/A −0,02, 0,05) ; sans zoom, rien au-dessus du témoin ;
`shadeLite` à froid 3,05 s contre 2,99. Pendant la copie, l'ancienne et la nouvelle texture vivent ensemble 30 à 55 ms : 223 Mo au plus fort, pour 89 avant et 134 après (2 janv.).
**Le pied des bâtiments lointains (1er janv. 2027)** : ceux dont la source ne donne pas d'altitude (Overture, OSM) sont posés un par un
sur les triangles du sol dessinés à leur distance (`far-feet.ts`, `drawn-ground.ts` : les nœuds de la cuisson, leur empreinte d'un
demi-pas, le fondu d'une grille à l'autre). Le pied est écrit dans l'enregistrement, à la place de l'altitude de l'IGN : ni passe, ni
programme, ni tampon de plus ; le plan par carré (`farCell`, composantes w) ne sert plus. Un carré ne se montre qu'une fois posé
(`waits`, compté dans `missing`). Processeur : 0,7 ms par image au plus avant le dernier bâtiment commencé, rien quand rien ne change ; un
film pose tout avant son image. Mesuré (M1 Max, 1 200 px, 60 images/s, même page, en alternance) : −0,17 ms à Zermatt (A/A −0,34), +0,02 ms
à Naples (A/A +0,04).
Depuis le 2 janv., ceux de l'IGN aussi, mais seulement là où le sol a un nœud tous les 153 m ou plus (`OWN_UNDER`) ; un carré dont les altitudes tiennent
sur un plan à 1,5 m près n'est pas tenu (`oneplane`). Les nœuds lus sont ceux du sol nu : sans le sursol de l'IGN (I6).
**Le pied des arbres lointains (2 janv. 2027)** : passe « trees' feet » (C5d). Un arbre au-delà de la grille à 9,5 m a sa hauteur réécrite, dans le mot même du décor,
d'après les triangles dessinés à sa distance (nœuds de `TABLE_TERRAIN`, fondu des cuissons, glissement d'une grille à l'autre, grille du zoom) : le tri, les
mandataires, l'ombre et le traceur lisent les mêmes mots. Près, la page remet les mots du relevé quand la grille à 9,5 m avance ; sol tracé ou levier éteint : tous remis.
**Le tronc lointain (2 janv. 2027)** : une plaque de deux triangles tournée vers l'œil dans les deux éventails lointains (`trunkPlate`, partie 5), là où le tronc fait un pixel de
large ; 24 → 30 et 18 → 24 sommets. Mesuré (M1 Max, 1 500 px, 30 images/s, même page, en alternance) : image −0,07 ms à Yosemite (A/A −0,03), +0,03 au
zoom (0,15), −0,10 à Chamonix (0,02), +0,04 à Étretat (0,48) ; la passe de visibilité +0,11 au plus (−0,03).
**Deux attentes retirées (RV8, 5 déc.), en jeu comme en film** : une cellule de la couche lointaine évincée pour une plus proche alors
qu'elle est encore voulue est tenue pour refusée pour le budget (`building-far.ts` `put`, compteur `evictedWanted`) au lieu de rester
« manquante » jusqu'au recensement suivant (2 s) ; la scène proche n'est refaite pour le niveau d'une piste que si ce niveau touche son
sol (`scenery.ts` `levelGradesScene` : sa boîte, la piste et 900 m au-delà de ses bouts ; génération `levelsGen` dans sa clé), et non
plus pour toute piste remesurée à 25 km. Mesuré (ce Mac, e2e `studio-rv8` Paris, 252 images) : film 90,3 → 70,1 → 50,6 s, image 0 de
30,1 s (au plafond, incomplète) à 15,7 s.
**La qualité du film (D6, 4 déc.)** — profil de rendu du Studio : pendant un film, `realtimeSubsampling` est celui du film (Rendu ›
Vidéo « Sous-échantillonnage », ×1 par défaut : le bloc du traceur à 1, tous les pixels tracés à chaque image), remis à celui du
joueur ensuite ; la cible de rendu = taille du film × « Ratio de pixels » (1 … 2), ramenée à la taille du film à la composition.
Un enregistrement ne rejoue jamais ces réglages (`STUDIO_OWNED`) : un vol joué à ×6 et 0,8 se filme à ×1 et 1,2 (e2e `studio-rv8`).
Ce qui bloque une image du film (Rendu › Vidéo « Attendre ») : « Toutes les données » (défaut) — `readiness` (tuiles, cellules, scènes)
et les compilations (`frameCompleteness`), le trajet préparé d'abord ; « Les shaders seulement (rapide) » — les compilations seules,
les données telles qu'elles sont, pas de trajet préparé (e2e `studio-rv8`, `RV8_WAIT=shaders`). Sans scène proche (au-dessus de 12 km,
en orbite), les cellules et la couche lointaine ne sont pas dessinées et `readiness` ne les attend plus ; il les cite dans ses
`notes`. Mesuré sur kerr-mini le 5 déc. 2026 : les deux plans en orbite du film du ciel passent de 432 images × 3,7 s d'attente
abandonnée (`sky-final2`, au commit 245835660) à aucune attente (`sky-orbit-wait`).

**Les paliers du Studio (RV5, 5 déc.)** — aucune passe nouvelle (`src/studio/tiers.ts`) :
- **Réglages tenus.** Pendant un film, le Studio tient sur les réglages du jeu sa vue (`detailReach`, `dof`, `lensFlare`,
  `lookProfile`), `realtimeSubsampling` et la porte du flou, puis les rend.
- **Flou de mouvement.** La passe `motionBlur` (`post.wgsl`, après `temporal`) tourne désormais dans les films dont l'obturateur
  dépasse 0. Avant, elle restait fermée : le réglage du jeu `motionBlur` vaut 0 par défaut. La longueur du flou est l'obturateur du
  film (`shutterShare`).
- **Budget de pixels de la cible.** La cible de la scène (toile × échelle) reste sous `TERRAIN_RASTER_MAX_PIXELS`, soit 4,19 Mpx
  (`fitRatio`) : au-delà, le raster du sol se met au repos (`idle("pixel-budget")`). Le ratio est donc abaissé : 1,42 au plus en
  1080p, une cible de 2717×1528. Un film 4K est dessiné à l'échelle 0,71 (`governor.force`), remonté par `taau`.
- **Images convergées.** Elles sont rendues à la taille du film.
- **Temps médians par image** (ce Mac, M1 Max, 1080p, e2e `studio-rv5`, 5 déc.) :

  | Palier | Golden Gate (raster) | Gargantua (traceur) |
  |---|---|---|
  | Brouillon (640×360) | 46 ms | 28 ms |
  | Rapide | 98 ms ; 172 ms en 4K | 63 ms |
  | Équilibré | 170 ms | 22,0 s |
  | Maximal | 169 ms | 96,4 s |

  Le coût de la passe `motionBlur` seule n'est pas isolé : Rapide sans obturateur mesure 103 ms, Rapide avec 98 ms, un écart dans le
  bruit.

**Les leviers du palier Maximal (RV6, 5 déc.)** — deux passes nouvelles, un budget et une variante de noyaux, tous réservés aux films du
Studio :
- **Sous-images : `studio accumulate` et `studio accumulate: resolve`** (`src/studio/accumulate.ts`, propriétaire le renderer :
  `studioAccumulate`, `studioAccumulated`, `studioAccumulateEnd`). Condition : un film dont `subframes` dépasse 1 (Maximal : 8).
  Chaque sous-image est un pas de l'horloge du film dans l'ouverture de l'obturateur (`tiers.ts subSteps` : le temps fermé avec le
  premier pas, la dernière sous-image à l'instant de l'image), rendue entière (attentes comprises, temporel gardé, son propre
  décalage de sous-pixel), puis affichée en 16 bits dans une texture à elle (`displayedTexture`, le chemin de `exportRGBA` sans
  lecture) que `studio accumulate` lit : chaque pixel du film reçoit la moyenne exacte par aire des pixels de la toile qu'il couvre,
  en lumière linéaire (courbe sRGB défaite), ajoutée à une somme `rgba32` (tampon de stockage, 16 o par pixel du film : 33 Mo en
  1080p). `resolve` divise, rend la courbe sRGB, tramage triangulaire d'un pas, écrit un `rgba8unorm` relu une fois par image. La
  passe `motionBlur` est fermée pendant ces films (`filmSettings`). Une image tracée convergée (RV3) garde un seul instant.
- **Budget raster du film** : `renderer.rasterMaxPixels` (lu par les trois portes du raster et `TerrainRaster.maxPixels`) vaut
  `STUDIO_RASTER_MAX_PIXELS` (16,8 Mpx) pendant un film, `TERRAIN_RASTER_MAX_PIXELS` (4,19 Mpx) sinon. Un film 1080p au ratio 2 est
  dessiné entier (3840×2160) ; un film 4K tient au ratio 1,42. Le plafond est aussi celui du plus grand tampon de l'appareil
  (`maxRender.pixels`). Vérification mémoire : un `GPUOutOfMemoryError` non capturé pendant les deux premières images à la taille du
  film (`renderer.gpuOutOfMemory`) ramène le film au budget du jeu, dit dans `quality.memoryFallback`.
- **Eau à pleine cadence** : `WATER_HALF` et `WATER_WG_Y` deviennent des `override` (`trace.wgsl`). `tracerConstants({ waterFull })`
  les donne (0, 8) aux seuls noyaux de l'eau (`shadeWater`, `shadeWaterOpen`, `shadeWaterFinish`) : un fil par pixel, toutes les
  tuiles d'eau chaque image. Pipelines à part (`renderer.waterFull`, par clé), compilés à la première image qui les demande, les deux
  noyaux d'eau ensemble ; les noyaux demi-cadence dessinent entre-temps (remplaçant dit). Le jeu garde le demi-rythme (J5-R2) : ses
  pipelines gardent leurs constantes. Ce changement de `const` en `override` change le texte de tous les modules spécialisés : une
  recompilation à froid une fois après le déploiement.
- **Nuages rafraîchis entiers** : `csmEvery` et `clvEvery` à 1 pendant le film (leurs pipelines refaits), rendus ensuite.
- **Avant la première image** : le Studio attend jusqu'à 120 s que les compilations demandées par la taille du film et ses noyaux aient
  abouti (`StudioResult.preroll`). Une image tenue sur un remplaçant dont la compilation vient d'aboutir est redessinée une fois.
- **Mesures** (M1 Max, 5 déc. 2026, base d496208bd + RV6 non commité, `tests/e2e/studio-rv6.e2e.test.ts`, Golden Gate, film 1080p de
  6 images, une passe par réglage ; sources `remote-results/studio-rv6/rv6-pass{1,2}.json`, `rv6.json`) : médiane par image rapide
  103 ms, équilibré au ratio 2 vrai (3840×2160) 274 ms, + 8 sous-images 2 165 ms (× 7,9 : le coût d'une image par sous-image, les
  deux passes d'accumulation non mesurées à part et sous le bruit), + pleine cadence seule 293–300 ms (+19 à +26 ms, deux passes),
  Maximal 2 190 ms. Avant la première image, pleine cadence : 2,8–4,2 s, les deux noyaux d'eau (à froid de session). Mémoire de la
  page (`bench.vram`) : 2 200 → 2 432 Mio en 1080p ratio 1, 2 199 → 4 617 Mio au ratio 2 (+2,2 Gio), aucun refus. Effets lus sur
  les images, boîtes fixes de `rv6` : grain du coteau 3,78 obturateur fermé → 2,85 ouvert (flou vrai) ; mer de la baie, rapport des
  pas x/y 1,17 au demi-rythme → 1,01 à pleine cadence, pas vertical +20 % (un indice, pas une mesure de qualité vue). Gargantua
  Maximal : images tracées convergées à 63 s, un seul instant.

**Une image, près du sol (2 janv. 2027)** — aucune passe ni programme nouveaux : Rendu › image, sous 50 km de la Terre ou sur un autre monde dessiné par le raster (`tiers.ts stillByGame`, `renderer.stillView`),
passe par le Studio (`StudioJob.still`) : 4 à 16 sous-images au ratio 2, moyennées par `studio accumulate`, rien n'avance. Ailleurs, `startOffline` comme avant. L'attente : `readiness`, et la mer proche
(`near-sea.ts awaited`), tant que quelque chose arrive (120 s au plus, 30 s sans rien). `renderer.stillClock` : l'horloge de la page pendant l'attente, figée ensuite. `renderer.lightScale` (`S.ident.y` du décor raster) : les
lampes prennent la même part de l'image qu'à l'écran (hauteur dessinée / hauteur de l'écran) ; 1 en jeu et en film. La somme se relit (`COPY_SRC`) pour le PNG 16 bits. `exportEXR` ne repasse plus les finitions sur l'image vivante. Mesuré : voir la [fiche](FICHE-ZOOM-PHOTO-FILM-2027-01-02.md) §5.

**Les images tracées convergées (RV3, 5 déc.)** — aucune passe nouvelle : le chemin hors ligne existant (`startOffline`,
`offlineFrame` : le noyau qualité par bandes, puis `writeResolve`, `encodePost` et l'affichage) servi par l'horloge du film
(`FilmClock.still`, `src/studio/film-clock.ts` ; `__bh.film.still` en est le client). Le Studio l'appelle, l'image complète, pour
chaque image sans raster dans la vue (`renderer.rasterInView` faux : l'espace, le trou noir, la Terre lointaine), à la taille du
film (RV5 ; à celle de la toile avant) et à N échantillons par pixel (Rendu › Vidéo « Scènes tracées » : vivantes par défaut, 16 ou 64) ; la capture lit la cible hors
ligne (`exportTarget`). Mesuré (ce Mac, M1 Max, 1280×720, 16 éch., e2e `studio-rv3`, 5 déc.) : Gargantua 6,6 s l'image (médiane),
l'Endurance à 300 km 0,63 s ; une image raster reste vivante. **Le profil d'image d'une image hors ligne** (`display`, `writeDisplay`,
5 déc.) : celui de la vue vivante quand le travail démarre (`OfflineJob.look`), Caméra en vol, ou celui qu'impose
`OfflineOptions.look`. Avant, une image hors ligne sortait toujours en Neutre, plus rouge que l'écran (PROBLEMES-A-REGLER, réglé).
Coût : aucun passage ajouté.
**Le son des films (RV4, 4 déc.)** : hors GPU. Les appels au moteur sonore gardés avec chaque image (enregistrement) ou chaque pas
(film à partir de maintenant), rejoués après les images sur un `OfflineAudioContext`, encodés AAC par `AudioEncoder` et écrits comme
seconde piste du MP4 (`src/video.ts`). Le rendu du son se fait après la dernière image : il n'ajoute rien au temps par image.
**Le fichier du film (RV4, 5 déc.)** : hors GPU. L'image encodée (H.264, `VideoEncoder`) part à chaque image dans une bobine
(`src/video-file.ts` : un fichier `studio/spool-*.bin` du système de fichiers du navigateur, OPFS ; la mémoire sans OPFS ou par
`__bh.studio.spoolToDisk(false)`) ; l'encodeur attend tant que sa file dépasse 4 images ou la bobine 64 Mo en écriture. À la fin, le
MP4 fragmenté se monte dans un puits (`FilmSink`) : ftyp + moov, puis les fragments image et son triés par instant, l'image relue de la
bobine — le fichier choisi par `showSaveFilePicker`, sinon un fichier du navigateur (`studio/film-*`, les deux derniers gardés),
sinon la mémoire (brouillon). Le débit : bits par pixel par palier (0,25 / 0,5 / 1) ou un quantificateur constant (QP 14, mode
`quantizer` de WebCodecs détecté par `isConfigSupported`). Option : chaque image aussi en PNG dans un dossier (`showDirectoryPicker`),
une `convertToBlob` par image (son coût par image non mesuré à part). Mesuré sur ce Mac (e2e `studio-rv4b`, 1280×720, 72 images) :
un film de 3 s fait en 9 à 45 s de bout en bout (le premier attend ses données), PNG compris ; le montage final seul non mesuré
à part, ni un film long (la mémoire bornée y est attendue, pas mesurée).

**Constat RV0** (ce Mac, M1 Max, 4 décembre 2026, `13dd200b` + RV1 non commité, e2e `studio-rv0`, 1600×900, pixel ratio 1) : le
rendu hors ligne du joueur (traceur seul, sans passe raster) donne **une image noire sauf l'appareil au ras de la mer à Toulon**
(0 échantillon en 110 s), une image convergée mais autrement éclairée à Chamonix (62 éch. en 34,8 s), une image fidèle à
Gargantua (8 éch. en 11,6 s). L'image vivante pas à pas (`film.frame`, 24 images) : médiane 104 / 60 / 272 ms, 95ᵉ centile 142 /
530 / 308 ms. Planches : `docs/progress/rendu-video/rv0-*.jpg`.

### W13b — la vue thermique de l'EOTS du F-35 (2 décembre 2026, décision de Sam : option (c) de l'[analyse W13](ANALYSE-W13-PCD-EOTS-2026-12-02.md)) — code, non mesuré

Une seconde vue réduite, **seulement quand la page EOTS du PCD est affichée** (le F-35 vu de son cockpit) ; rien sinon. Sa soumission
propre, **après** celle de l'image (`Renderer.eotsFrame`, appelée après `submit`) : les uniformes du sol et des appareils écrits pour la
vue principale ne sont pas écrasés.

| Passe (libellé du pass) | Code | Quand | Lit → écrit (consommateur) |
|---|---|---|---|
| `eots thermal` | `src/system/thermal-view.ts` `ThermalView.frame` ; sol : `TerrainRaster.encodeThermal` (`src/system/terrain-raster.ts`, points d'entrée `thermalVs`/`thermalFs` du module « terrain raster pilot », pipeline « eots thermal ground ») ; points chauds : pipeline « eots hot spots » | 20 Hz, page EOTS affichée | le patch et les anneaux de la frame (leurs tampons de sommets et d'indices, la table `bodyBuf`, la bibliothèque des hauteurs), chacun par **sa propre uniforme** tournée vers la ligne de visée (œil au jet) ; les appareils de `shipOthers` en points chauds → `rgba8unorm` (température brute en r) + `depth32float` de la taille du rectangle vidéo (≤ 1 024 × 363) |
| `eots composite` | `ThermalView.frame`, pipeline « eots composite » | chaque image, page EOTS affichée | la température (palette blanc-chaud / noir-chaud, flou d'optique, grain, vignettage) sous la symbologie de la page (ses pixels du canevas, copiés à chaque envoi — `ShipRenderer.onJetScreen`) → le rectangle vidéo de la texture du PCD (`ShipRenderer.jetScreenOut`, désormais `COPY_SRC`), puis ses mips (`MipGen.run` sur ce rectangle) → le PCD du cockpit |

Dans `eots thermal` aussi (demandes de Sam du 2 déc.) : **l'objet visé** — le plus proche de la ligne de visée parmi ceux de
`shipOthers` — dessiné par **son propre maillage** en température (pipeline « eots target mesh » : les tampons du maillage de
`ShipRenderer.meshOf`, une uniforme de 144 octets ; peau tiède, côté au soleil, queue d'un avion la plus chaude) ; **les explosions et
les épaves en feu** (`controller/combat.ts` `combatHeat` → `Renderer.eotsHeat`, plus les lueurs `combatGlares`) en points très chauds.
La ligne de visée tient 6 s sur le point quand le verrou tombe (la cible détruite : son explosion vue).

**Mesuré** (horodatages de ses deux passes, `ThermalView.stats.gpuThermalMs` / `gpuCompositeMs`, 2 déc. 2026, e2e `war-eots`, `d2aaae17`+) :
kerr-mini — `eots thermal` **2,3 à 2,9 ms** par image dessinée (20 Hz), `eots composite` **1,8 ms** quand elle était faite à chaque image
→ **1,0 ms**, faite seulement quand l'image ou le canevas change (l'attache de 2 048 × 768 chargée et rangée entière par le GPU à tuiles) ;
ce Mac (M1 Max) — 0,9 ms et 0,36 ms. Puis (même jour, W13a et suites : mips de l'image pour son niveau automatique, jusqu'à 16
maillages) **kerr-mini, isolé, état thermique nominal : 3,3 à 3,6 ms et 1,07 à 1,29 ms** (deux passages ; 6,8 / 2,4 ms mesurés juste
après une autre campagne — périmés, machine chargée) ; la hausse de ~1 ms de la vue n'est pas attribuée (pas d'A/B). Soit ≈ 2 ms par image en moyenne sur kerr-mini (estimé de ces mesures, à 50 images/s), dans les 15 %
du plan capteurs. Pas dans le profileur GPU de l'image (soumission à part). Avant la mesure — premier regard
sur kerr-mini (2 déc., e2e `war-eots`) : intervalle des images p50 20,0 ms avec la page, 20,1 ms sans ; l'écran à 50 Hz cale la cadence :
ce n'est **pas** une mesure de la marge GPU ; estimé ≈ 1 ms à
20 Hz dans l'analyse — à mesurer par un A/B sur kerr-mini (page EOTS ouverte / fermée) avant toute recommandation.

### W13 — les aérodromes dans l'EOTS (2 décembre 2026, demande de Sam) — code, coût non mesuré

Dans `eots thermal`, `thermalFs` (`terrain-raster.ts`) lit les pistes proches de la vue (`P.runways`, les quatre de `nearRunways`, déjà
liées au module) : `thermalRunway` donne la part de revêtement (la bande et ses accotements, la largeur propre d'une piste du monde ; d'un
aérodrome inventé, son taxiway, ses bretelles, son aire) et celle de la peinture (bords, axe en tirets, barres de seuil, plots de visée),
chacune fondue sur un pixel (sa largeur au sol : la distance × `Thermal.mode.y`, l'angle d'un pixel). L'asphalte plus chaud que l'herbe
de jour et de nuit, la peinture plus froide au soleil. Interrupteur de comparaison `ThermalView.runways` (`Thermal.mode.z`). Limite :
les quatre pistes les plus proches de la vue principale, dans 150 km.

### W14h — l'EOTS au regard : notre avion vu à travers (2 décembre 2026) — code, coût non mesuré

- **Condition nouvelle de E12a** (`ship: …`, `renderer.ts` `encodeShipNow`) : `renderer.seeThrough` (posé à chaque image par `main.ts` quand
  la touche GAZE de l'EOTS est allumée et que la page EOTS est vue depuis le cockpit) — l'appareil piloté n'est plus dessiné (`vessel`
  absent : ni coque, ni cockpit, ni verrière, ni son masque `ship: own mask` — le masque du cockpit d'après ne s'applique donc pas), la
  pluie sur la verrière et ses rayures non plus (`inside` faux). Les autres appareils, le trafic, les navires restent dessinés.
- **La demande de l'EOTS** (`renderer.eots`, drapeau `gaze`) prend alors l'axe de la vue à chaque image — `eotsFrame` le lit dans le repère
  du sol de la vue principale (l'avant de la caméra sur l'est, le nord, le haut ; `renderer.eotsGaze`) —, vignette casque forcée (`hmd`) : la voie TV recadre le centre de l'image principale — le dehors, l'avion vu à travers —, la voie thermique regarde le
  long du regard. Aucune passe ajoutée ; aucun coût mesuré.

### W13c — la voie TV de l'EOTS et sa vignette dans le casque (2 décembre 2026) — code, coût non mesuré

- **Voie TV** (option (b) de l'analyse W13, le repli visible) : dans `eots composite`, quand la palette est sur TV, chaque pixel de la vidéo
  prend la direction de l'EOTS tournée dans la caméra principale (une matrice 3 × 3 de leurs axes, les tangentes des deux champs) et lit
  **l'image de l'image précédente** (`taau.out` si le TAAU tourne, sinon `hdr` : radiance linéaire, liaison 4), exposée comme la vue
  principale (`2^ev / preExposure(ev)`, celle de `sceneColor`), en gris ; hors du champ principal, un gris uni (pas de vidéo). La passe
  `eots thermal` n'est **pas** faite en TV (seul le composite, à 20 Hz). Limite : ce que la vue principale montre — le cockpit compris
  quand le regard y est.
- **Vignette casque** (`eots inset`, pipeline « eots inset », module `INSET_WGSL`, créé en arrière-plan à la première demande pour le
  format du canevas) : après `encodeDisplay` et l'inspecteur du raster, dans la texture du canevas, en haut à droite sous la barre d'outils (26 % de sa largeur) :
  le rectangle vidéo de la texture du PCD tel que composité (symbologie comprise), encadré de vert ; demandée par la touche HMD de la page
  EOTS, tant que la vue thermique tourne (`Renderer.encodeEotsInset`). Écrite en valeurs sRGB encodées (canevas 8 bits ou float16 étendu).

### Sujet du mode aéroport conservé dans le rendu (26 novembre 2026)

`controller/traffic.ts` réserve au sujet filmé la première des 12 instances 3D et des 24 marques
(feux/étiquettes), même hors du rayon ordinaire de sélection (25 km pour les modèles).
Les autres places restent attribuées aux plus proches : les avions du parking ne peuvent plus évincer
le sujet lointain. Aucune passe ni ressource GPU ajoutée. Contrat vérifié par `tests/traffic-selection.test.ts` ;
coût GPU non mesuré pour ce correctif.

`traffic/attachments.ts` définit les points d'attache des trois géométries rendues (A320 articulé,
A320 trafic, CRJ-900), leur échelle et le décalage vertical du rig. `controller/computer.ts` place
les échappements sur les moteurs de chaque modèle et transpose les effets A320 sur ses ailes,
volets et roues ; le vortex d'admission au sol est exclu pour les moteurs arrière du CRJ.
Le choix rig/modèle simplifié et son hystérésis sont partagés avec le renderer via
`trafficRigVisible(instance, settings)` (disponibilité des maillages comprise). Les feux utilisent les mêmes repères ; ceux de l'A320 articulé sont vérifiés contre les lampes du
binaire livré. Les deux balises et le strobe de queue sont inclus. `ui/overlay.ts` conserve les feux
avec l'interface masquée (dont le mode aéroport), masque seulement leurs étiquettes et invalide son
cache sur les positions/couleurs/opacités des lampes. Les types ICAO restent représentés par ces
modèles mis à l'échelle ; ce correctif n'ajoute pas de géométrie propre à chaque type réel.

### État présenté et effets du trafic (28 novembre 2026)

`trafficPresentation` (`controller/traffic.ts`) prépare une pose d’actionneurs et un journal borné par avion à l’instant retardé dessiné ; les gréements A320/FGAddon, l’audio, les émissions et la fiche UI lisent cet état. Les propriétés A320 de volets/slats, spoilers au sol et inverseurs sont mappées à ces positions communes. Les effets utilisent la vitesse air pour la condensation, la vitesse sol pour les roues, la charge alaire de la famille et l’inclinaison. Spray seulement aux roues chargées ; premier affichage d’un avion déjà roulant initialisé sans faux toucher. Attaches et occlusion réutilisées. Aucun shader, format, ressource ou passe GPU ajouté. La mini-carte est un Canvas 2D à DPR ≤2, cadence bornée à 10 Hz, géométrie du réseau préparée à son changement ; ce coût CPU n’a pas été mesuré.

### Feux du trafic dans la profondeur réelle (27 novembre 2026)

La passe **`traffic lamps`** (`src/traffic/light-renderer.ts`, `src/shaders/traffic-lights.wgsl`) est encodée
après `ShipRenderer.encodeShip` et les reconstructions temporelles, sur la cible live, après l'écriture de la profondeur des avions.
Lecture : `Target.sceneDepth` en stockage (distance × mètres/unité), lampes en axes caméra ; écriture :
addition RGB dans le mip 0 de `Target.hdr` ou `taau.out` (`rgba16float`), alpha conservé. `taau.out` accepte désormais RENDER_ATTACHMENT ; historiques inchangés. Pas de cible supplémentaire.
Uniforme 48 octets (résolution de sortie et résolution de profondeur distinctes) ; buffer des lampes 256 × 32 octets. Deux tests : centre de la source avant extension
du halo, puis chaque fragment du halo. Marge : 0,6 m, et 0,4 % de la distance au-delà de 150 m (2 décembre 2026, avant : 8 cm fixes,
pas la tolérance de 2 % des étiquettes). Avec 8 cm, un feu posé sur le bord d'attaque arrondi d'un saumon était caché par sa propre
aile, car la profondeur est lue à résolution réduite. Les feux apparaissaient et disparaissaient selon la vue : de face, ni rouge ni
vert. Le fuselage ou l'autre aile, à plusieurs mètres devant, les cachent toujours. Coût inchangé (une comparaison) ; non mesuré.
Points des feux recalés sur la peau des maquettes le même jour (`tests/traffic-lights-mesh.test.ts`).
Le halo ne rentre dans aucun historique temporel, donc ne laisse pas de trace portée au-dessus du fuselage en mouvement.
Les halos du trafic sont retirés du canvas `ui/overlay.ts` ; celui-ci ne dessine plus que les étiquettes.
Les secteurs de navigation et les faces supérieure/inférieure des balises sont filtrés dans
`traffic/lights.ts`. Les positions passent par `traffic/attachments.ts` : mêmes échelle, origine et axes
que les effets, et même choix rig/modèle simplifié que le renderer. Sujet de remplissage (`filler`) priorisé aussi.

Preuve GPU : `traffic-lamps.e2e.test.ts`, sur ce Mac, témoin visible, source entièrement cachée et halo
coupé par un premier plan, sans erreur WebGPU. Le coût de cette passe n'a pas été mesuré en campagne.

### Feux des phares (19 décembre 2026, PLAN-PHARES-AAA PH3)

La passe **`lighthouse lamps`** est une seconde instance de `TrafficLightRenderer` (même shader `traffic-lights.wgsl`,
même pipeline compilé à la première lampe, son propre tampon de 256 × 32 octets et son uniforme de 48 octets). Elle est
encodée juste après `traffic lamps`, sur la même cible (`taau.out` ou le mip 0 de `hdr`), avec la même lecture de
`Target.sceneDepth`. **Condition** : `settings.lighthouses`, au moins une lampe dans la portée et `renderer.luxUnit > 0`.
**Lectures** : `renderer.lighthouseLamps` (posé par `sim.ts` → `controller/lighthouses.ts` → `world/lighthouses/lamps.ts`,
jusqu'à 256 lampes, les plus brillantes d'abord). **Écritures** : addition RGB, alpha conservé. **Différence avec le trafic** :
la lampe est **photométrique** : son éclairement à l'œil [lux] (loi d'Allard dans la visibilité du jour, portée nominale →
intensité) est converti en unités de la scène (`luxUnit` = π L☉ (R☉/UA)² / 10⁵, posé à chaque image dans `encodeTrace`).
Il reçoit le gain des points du ciel (`sky-photometry.ts pointGain`, ≈ 14), puis il est étalé sur l'intégrale du halo
(0,2507 R² pixels). L'échelle passée au shader est la pré-exposition seule, pas `pré-exposition / 2^EV` : la nuit,
l'exposition montre le feu comme Vénus ; le jour, elle l'efface. `colour.w` porte une marge de profondeur par lampe
(0 pour le trafic ; le rayon de la lanterne quand la tour est dessinée). Le feu passe sous l'horizon par la profondeur de
la scène ; le CPU élimine au-delà de 1,15 × la portée géographique (réfraction moyenne k = 0,13). **Coût non mesuré.**
Famille de budget : la même que `traffic lamps`. Mesure : profileur, libellé `lighthouse lamps` ; `__bh.lighthouses.state()`.

**Tours (PH4, 19 déc.)** : aucune passe nouvelle. Les tours sont des maillages dynamiques de la passe de l'appareil
(`ship.setDynamicMesh`, clés `lh:<id>`), placées comme les structures des feux d'approche dans
`renderer.combatOthers` (`sim.ts` → `controller/lighthouses.ts lighthouseTowers`).
- **Limites** : au plus 3 tours à moins de 6 km de l'œil, soit au plus 3 des `MAX_INST` = 40 instances partagées.
- **Maillage** : matériaux 90 (couleurs plates, le vitrage opaque compris) et 159 (métal) ; de quelques centaines à quelques milliers de
  triangles par tour.
- **Fabrication et retrait** : chaque maillage est fait une fois, refait si le relief sous la tour a changé de plus de 0,5 m
  (au plus toutes les 10 s), et libéré une minute après son dernier dessin.
- **Optique** : retirée le 19 déc. au soir. La passe de l'appareil n'a pas de verre transparent ; la lanterne restait ouverte et
  son toit semblait flotter (e2e `phares-nuit`). Elle est désormais vitrée, et la rotation de l'optique se voit dans les pinceaux.
- **Lampe** : quand la tour est dessinée, la lampe est posée à la hauteur de sa lanterne, avec une marge de profondeur égale
  au rayon de la lanterne plus 0,6 m.
- **Phares patrimoniaux (PH6, 19 déc.)** : les dix de Sam (Cordouan, Ar-Men, la Jument, le Créac'h, Eckmühl, la tour d'Hercule,
  Bell Rock, Fastnet, Eddystone, Hook Head), reconnus par leur élément Wikidata, ont leur propre maillage décrit pièce par pièce
  d'après leurs sources (`src/world/lighthouses/heritage.ts`, `heritage-mesh.ts`) : même passe, mêmes matériaux 90 et 159, même
  clé `lh:<id>`. De 1 400 à 4 800 triangles chacun (moins de 15 000, la règle des grues). Dessinés jusqu'à 20 km de l'œil
  (`HERITAGE_REACH`), toujours parmi les 3 tours au plus ; leur pied posé à la hauteur que disent les sources (rocher, plate-forme)
  ou sur le relief lu.
- **Bâtiments masqués** (PH6) : sous chaque tour patrimoniale dessinée (pas sous les génériques : un masque changé redemande la
  scène proche, `gm` de sa clé — un vol côtier la redemanderait à chaque phare), un 16-gone du rayon de son pied + 1 m rejoint les masques des objets SIG
  (`system/building-masks.ts`, `main.ts` `gisMask`) : un bâtiment des cellules J8 dont le centre y tombe n'est pas dessiné. OSM et
  Overture cartographient beaucoup de phares comme un bâtiment : Bell Rock était caché dans un bloc extrudé (e2e `phares-nuit`) ; masqué,
  la tour se voit (`renderer.maskedBuildings()` near 1, far 1). Le retrait suit le masque de quelques images (cellules refaites).
  Une tour générique à moins de 250 m d'une tour patrimoniale dessinée ne l'est pas (le site est celui du modèle).
- **Coût non mesuré.** Mesure : `__bh.lighthouses.state().towers`, `.heritage`, `.masks`.

**Pinceaux (PH5, 19 déc.)** : la passe **`lighthouse beams`** (`src/world/lighthouses/beam-renderer.ts`,
`src/shaders/lighthouse-beams.wgsl`) est un triangle plein écran encodé juste après `lighthouse lamps` et avant le flou de
profondeur.
- **Cible** : la même (`taau.out` ou le mip 0 de `hdr`), en addition RGB, après les historiques temporels (un pinceau qui tourne ne
  laisse pas de traînée).
- **Condition** : `settings.lighthouses` et `settings.lighthouseBeams` (allumés par défaut), le Soleil sous +0,5° à l'œil (de jour
  les phares sont éteints, comme les lampes), au moins un pinceau,
  `renderer.luxUnit > 0` ; pipeline compilé à la première image qui en a, sans attente.
- **Lectures** : `renderer.lighthouseBeams` (au plus 12 pinceaux de 64 octets : les optiques tournantes des 4 phares vus les plus
  brillants à moins de 40 km, `world/lighthouses/beams.ts`), `renderer.lighthouseHaze` (σ = 3,912/V), `Target.sceneDepth` (le rayon
  s'arrête à ce que la scène tient, 60 km sinon). Uniforme de 64 octets.
- **La mer** : sous chaque pinceau, elle est calculée analytiquement (un plan au niveau de la mer sous la lanterne, d'après sa
  hauteur focale). La profondeur de la scène n'arrête le rayon que si ce qu'elle rencontre dépasse la mer de 3 m et 0,3 % de sa distance, et de la moitié de la hauteur de la lanterne (un texel grossier de la mer prend la profondeur d'une rangée plus proche) (terre,
  navire) ; sinon c'est la mer, qui s'incurve sous le plan au loin, prise sur le plan. Interpolée
  entre quatre texels (la plus proche gardée de part et d'autre d'un contour), ou comparée à 0,9 fois le point du plan, elle
  découpait encore le pinceau en blocs et en
  ligne pointillée au-dessus de la mer lointaine, où ses texels sont grossiers (e2e `phares-nuit`, 19 déc.).
- **Calcul** : diffusion simple par la brume, en trois temps par pinceau et par pixel.
  1. La fenêtre du pinceau vue de la lanterne (±3 largeurs, dans son plan horizontal) devient un tronçon du rayon.
  2. Sa hauteur (±3 hauteurs) le restreint, par une inéquation du second degré en t : un, deux ou aucun tronçon.
  3. Sur chacun, 8 échantillons en tout, équiangulaires autour de la lanterne dans l'espace (le 1/r² là où il culmine). Le
     profil est lu sur les angles vrais.
  - **Pourquoi** : en une seule étape (équiangulaire dans le plan horizontal), un coin noir fendait le pinceau tourné vers
    l'œil (e2e `phares-nuit`, 19 déc.).
  - **Référence** : `beamRadiance` (CPU), dont le shader est le miroir exact, est testée contre une intégration brute de
    200 000 pas (`tests/lighthouses-beams.test.ts`) : 2 % près dans six géométries (de travers, de biais, le long du pinceau, au
    ras de la lanterne, coupé par la mer), 10 % pour un rayon qui passe exactement par la source (la singularité, que dessine
    le halo).
- **Unités** : luminance en cd/m² convertie par `luxUnit` (l'unité de la scène par nit, sans le gain des points), puis par la
  pré-exposition. Le jour l'efface, la nuit le montre.
- **Limites** : l'ombre du relief sur le pinceau n'est pas calculée, la Terre est prise plate sur 40 km.
- **Coût mesuré (PH8, 19 déc., commit 8c78d3773, sonde `probes/phares-cost`, médiane `lastGpuMs` sur 90 images, réglage
  `lighthouseBeams` éteint puis allumé)** : Créac'h de nuit à 3 km et à 15 km, **kerr-mini** (plein écran, image interne 864×486,
  run `20261219-220151-phares-cost`) **+1,9 et +2,7 ms** ; **M1 Max** (avec fenêtre, 1350×876) **+4,7 et +4,4 ms**. Le profileur
  attribue 4–6 ms au libellé, et 2,1 ms à `lighthouse lamps` dont l'A/B ne montre rien (artefact d'attribution d'Apple).
  Données `docs/progress/phares/cost/phc-*.json`. Plafond d'un lot d'optimisation des pinceaux : ces 2–5 ms (règle 1). Mesure :
  profileur, libellé `lighthouse beams` ; `__bh.lighthouses.state().beamsDrawn`.

**La mer et son déferlement (19 déc., accord de Sam ; `trace.wgsl` `seaShade`, `renderer.ts` `seaFftParams`)** :
- la mer des prévisions marines (Open-Meteo) seulement en météo réelle ; un préréglage, un tirage ou la météo du joueur ont la mer
  que lève leur vent (`windSea`) — un vent 0, une mer calme ;
- le déferlement tenu près d'un rivage : plein à 100 m + 20 Hs, nul au double (`SEA_SHORE_X`, la distance au rivage lue là où le fond
  a moins de 40 m) — la bathymétrie à ~100 m blanchissait des plateaux entiers (Ouessant, Cordouan) ;
- l'écume intérieure en traînées derrière chaque front, en dentelle, sa moyenne ~0,35 au loin (plus une nappe blanche).
- **Coût non mesuré** (une lecture de `seaShoreDist` par pixel de mer peu profonde). Vu : `docs/progress/phares/mer/`.

**Les lumières du rivage sur l'eau (29 déc., demande de Sam ; branche `feat/mer-aaa`)** : `src/world/shore-lights/` (`lights.ts` pur, `renderer.ts`), `src/shaders/shore-lights.wgsl`. Deux passes, encodées après
les historiques temporels et avant `traffic lamps` : l'image relue ne contient donc ni les lampes du trafic, ni les phares, qui ont leur propre reflet.
- **`shore lights gathered`** (calcul, dix pipelines) : chaque pixel de `taau.out` (ou de `hdr`) qui brille (0,25 à 0,8 cd/m² et plus), à 25 m et plus, au-dessus de la mer et à moins de 17° de l'horizon, est
  ajouté à un **anneau** de 4 096 directions autour de l'œil, en deux distances (700 m), par compteurs atomiques (`shore lights sums`, 256 Ko) ; les lampes des navires (`renderer.shipLamps`, 64 au plus) s'y
  ajoutent en candelas. L'anneau (`shore lights ring`, 520 Ko, sept niveaux, chacun la moitié du précédent) garde ce qui sort de l'image : une lumière au-dessus du cadre reste sur l'eau.
- **`shore lights`** (triangle plein écran, addition RGB) : chaque pixel que `moments` marque comme mer lit 13 cases par distance, au niveau que la largeur du reflet demande, et fait la somme de
  micro-facettes de `lighthouse glints` (Cox et Munk, Schlick, Smith, normale des vagues relue dans `sceneDepth`). Une direction sans lumière sort tout de suite.
- **Condition** : `renderer.shoreLights` (`controller/lighthouses.ts shoreLightsFrame`) : la nuit (rien au-dessus de −1° de Soleil, entier à −6°), l'œil de 1 à 150 m au-dessus de la mer, éteint à 400 ;
  `renderer.shoreLightsOn`, levier de mesure. Pipelines compilés à la première nuit au bord de l'eau, sans attente.
- **Limites** : une lumière jamais vue depuis qu'on est là n'est pas sur l'eau ; de haut, la ville n'est plus le long de l'horizon et l'anneau ne convient plus ; les avions n'y sont pas.
Le poids d'un pixel dans l'anneau est un nombre entier, celui par lequel sa hauteur et sa distance sont multipliées (30 déc.) : sans cela, une façade à peine éclairée tombait à l'infini et noircissait la mer (e2e `shore-ring`).

**Reflets sur la mer (19 déc., demande de Sam)** : la passe **`lighthouse glints`** (`src/world/lighthouses/glint-renderer.ts`,
`src/shaders/lighthouse-glints.wgsl`) est un triangle plein écran encodé après `lighthouse lamps` et avant `lighthouse beams`.
- **Cible** : la même que les lampes (`taau.out` ou le mip 0 de `hdr`), en addition RGB, après les historiques temporels (un éclat
  ne laisse pas de traînée).
- **Condition** : les lampes des phares présentes (`settings.lighthouses`, le Soleil sous +0,5°), au moins un reflet, l'œil à plus
  de 0,5 m au-dessus de la mer, `renderer.lighthouseGlintsOn` (levier de mesure, vrai par défaut ; pas un réglage),
  `renderer.luxUnit > 0` ; pipeline compilé à la première image qui en a, sans attente.
- **Lectures** : `renderer.lighthouseGlints` = `{ glints, sea }` (`world/lighthouses/glints.ts` : les 8 lampes visibles les plus
  brillantes, intensité `cd = E·d²·e^{σd}` retrouvée de leur éclairement ; une lampe en éclipse n'envoie rien), la mer (normale au
  zénith, hauteur de l'œil sur la mer, rayon de Gauss √(MN) à la latitude, variance des pentes), `renderer.lighthouseHaze`,
  `Target.sceneDepth` (min des quatre texels voisins). Uniforme de 96 octets, tampon de 8 × 32 octets.
- **Calcul** : par pixel, la mer est une sphère rencontrée analytiquement (racine stable `t = c/(−b+√(b²−c))`, aucun R² sommé en
  f32). La profondeur de la scène n'arrête le rayon que si ce qu'elle tient dépasse la mer de 3 m + 0,3 % de sa distance (terre,
  navire). Puis, pour chaque lampe, une BRDF de micro-facettes :
  - pentes de Cox et Munk isotropes, σ² = 0,003 + 0,00512·U10 (U10 : le vent de la météo à 10 m, `weatherNow` ou `weatherHere`) ;
  - Fresnel de Schlick (eau, F0 = 0,02) ;
  - ombrage de Smith (Λ de Beckmann, approximation rationnelle de Walter) ;
  - extinction e^{−σ(R+t)} par la brume (la visibilité de la météo).
  - **Référence** : `glintRadiance` (CPU), miroir exact du shader, `tests/lighthouses-glints.test.ts` (6 tests : chemin vers
    l'œil, pic entre le point miroir et l'horizon, rien à 8° de côté, plus large et moins haut au vent, éteint par la brume, aucun
    reflet sous la mer).
- **Météo** : le vent élargit le chemin et l'atténue (σ² × 6 de 2 à 15 m/s), la brume l'éteint avec la lampe. La pluie et la
  houle longue ne sont pas modélisées à part (la houle n'entre que par le vent).
- **Depuis le 29 déc. 2026** : la normale de l'eau est relue dans `sceneDepth` (trois texels ; entière à 120 m, nulle à 600 m), donc le reflet se brise sur les vagues ;
  la lampe éclaire en nappe (σ 2,5° en hauteur, `sheetShare`). Son éclat suit le profil du faisceau (`character.ts lampAt`) : il monte et redescend.
- **Limites** : au-delà de 600 m la mer est sans relief propre ici ; un seul rebond, pas de
  reflet des pinceaux eux-mêmes.
- **Coût non mesuré** (au plus 8 lampes par pixel, plein écran). Mesure : profileur, libellé `lighthouse glints` ;
  `__bh.lighthouses.state().glints`, `.wind` ; A/B `__bh.renderer.lighthouseGlintsOn` (e2e `phares-nuit`, partie `glints`).

---

### Liseré des couronnes devant le sol et l'eau : l'emprunt des finitions réglé (26 novembre 2026, matin, branche de l'agent, décision de Sam) — mesuré

- **Pourquoi l'emprunt (4) ci-dessous échouait** (sonde de couleur dans `shadeLiteFinish`, kerr-mini, ~03 h 00 UTC,
  `docs/progress/ponts-2026-11-25/golden-gate-1km-lisere-sonde-refus.jpg`, en rouge : un voisin d'un autre arbre refusé pour son code) :
  le proxy d'un arbre n'écrit que g et b de la cible de visibilité (`scenery-raster.ts`, `writeMask` GREEN | BLUE) — r et a gardent la
  distance et le **code du sol** dessous. Le test « un arbre : alpha sous 2¹⁸ (code 0) » refusait donc chaque proxy voisin ; seuls les
  triangles des arbres proches (J9, bit 17, code 0) passaient. Corrigé : un texel d'arbre a un code sous celui des structures
  (`RASTER_TREE_CODE_MAX` = `RASTER_CODE.turbine` × 2¹⁸, `terrain-raster-hint.ts`) et son id en g.
- **`crownAbout` (`trace.wgsl`)** : un pixel au proxy d'un arbre ombré comme ce qu'il y a derrière — le sol (sa distance celle de
  l'indice à 3 % près) ou l'eau — emprunte la surface (`liteOut`) de la couronne d'un **autre** arbre ombrée dans cette image, avant ce sol,
  parmi ses 8 voisins de ligne et de colonne (1 px puis 2 px, le premier trouvé ; une lecture `terrainRasterTexel` chacun), finie le long
  de son propre rayon. Seulement pour un proxy à moins de `CROWN_ABOUT_M` (500 m). Lu par **`shadeLiteFinish`** (C18, pixels
  `RASTER_SPLIT`) et **`shadeWaterFinish`** (`earth water: finishing`, pixels `RASTER_SPLIT_WATER` : reflets et marque d'eau
  abandonnés ; sa paire `WATER_HALF` reçoit la même chose seulement si elle est aussi un proxy d'arbre). `shadeLite` inchangé. Aucune
  passe, cible ni liaison nouvelle ; lectures en plus : `terrainDist` des voisins, `moments`, `stamps`, `liteOut` d'un candidat.
  Inliné : `shadeLiteFinish` 1,0 k (budget 1 000 tenu), `shadeWaterFinish` 1,2 k (2 000).
- **Mesuré** (kerr-mini, sans fenêtre, 26 nov. 2026 ~03 h 26–03 h 35 UTC, A B B A, A = `c1519dac` (le traceur de main `9615bd21`),
  B = l'arbre de la branche, `bridges` `BRIDGES_PASSES=1`, épinglé 0,75, médiane de 40 images ; `remote-results/20261126-042628-bridges`) :

| Vue | `earth lite (raster)` | `earth lite: finishing` | `earth water: finishing` | **Somme Δ** | A/A · B/B (finitions) | GPU p50 épinglé (p95) |
|---|---:|---:|---:|---:|---|---|
| Battery Spencer | 9,07 → 9,07 | 1,19 → 1,29 | 1,44 → 1,49 | **+0,13** | 0,02 · 0,01 | 40,4 → 40,9 (44,0 → 46,2), A/A 1,0 |
| Maures (témoin) | 12,89 → 12,86 | 1,62 → 2,07 | 0,00 | **+0,41** | 0,02 · 0,01 | 38,2 → 38,2 (41,2 → 41,5) |
| Landes (témoin) | 9,69 → 9,70 | 1,42 → 1,73 | 0,06 → 0,07 | **+0,33** | 0,00 · 0,00 | 33,7 → 34,5 (36,4 → 37,8), B/B 1,2 |

  Image : le liseré orange et les points bleu-gris partis (`golden-gate-1km-lisere-emprunt-regle-zoom-avant-apres.jpg`) ; Maures écart
  moyen A/B 0,28 / 0,30 contre A/A 0,33 — inchangée ; Landes 1,07 / 2,85 contre A/A 1,38, B/B 2,87 — au bruit. Essais du même matin :
  sans la borne de 500 m, Maures +0,64 en finition ; la borne sur la distance du sol (et non du proxy) laissait les points devant l'eau.

### Liseré des couronnes devant le sol ; la hausse du matériau du 25 novembre bissectée (26 novembre 2026, nuit, branche de l'agent) — mesuré, rien de retenu dans le traceur

Aucune passe, cible, liaison ni noyau changé au final : les variantes ci-dessous ont été mesurées puis retirées (rien de plus ne se
justifiait au regard de la règle 1). Outil ajouté : `bridges` `BRIDGES_PASSES=1` (après la capture, échelle épinglée 0,75, 40 images
profilées — médiane par passe —, `pinned` et `prof` dans `results.json`) et le témoin `landes-edge` (pins des Landes à 30 m, lisières
au-dessus des coupes). Toutes les mesures : kerr-mini (Mac mini M1, sans fenêtre), `scripts/ab-commit.ts` + `scripts/ab-e2e.ts`,
A B B A, archives `AB_TREE_A`/`AB_TREE_B` ; chiffres = moyenne des deux courses d'un côté ; A/A et B/B = écart entre les deux courses
d'un même côté. Dossiers `remote-results/<job>` à l'heure de Paris (UTC + 1).

- **Le liseré orange pointillé à Battery Spencer** (PROBLEMES « Ponts et routes, campagne e2e 2 ») : une couronne B cachée par la marge
  du proxy d'un arbre A (A gagne la profondeur) ; le rayon de `shadeLite` manque A et ombre le sol. `earth lite (raster)` (C17, le
  matériau) épinglé, A = `c1519dac`, B = la variante, 25–26 nov. 2026 entre 23 h 17 et 01 h 00 UTC :

| Variante (B) | Battery Spencer | Maures (témoin) | Landes (témoin) | Image | Job |
|---|---:|---:|---:|---|---|
| (1) l'arbre B cherché à 2 px (5 × 5) et marché dans `shadeLite` (`1c223dda`) | 9,06 → 10,73 (**+1,67**) | 12,93 → 17,23 (**+4,3**) | 9,71 → 12,38 (**+2,67**) | liseré parti | `20261126-003947-bridges` |
| (2) recherche à 8 voisins, une lecture, avant 300 m | 9,06 → 10,52 (+1,46) | 12,91 → 15,09 (+2,18) | 9,70 → 11,34 (+1,64) | — | `20261126-010053-bridges` |
| (3) = (2), la boucle présente mais jamais prise | 9,08 → 10,56 (**+1,48**) | 13,10 → 14,71 (+1,6) | 9,68 → 11,14 (**+1,45**) | inchangée | `20261126-014804-bridges` |
| (4) emprunt dans `shadeLiteFinish` (8 voisins) | matériau inchangé ; `finishing` 1,20 → 1,34 | 1,65 → 2,10 | 1,43 → 1,74 | liseré **resté** | `20261126-011437-bridges` |
| (4′) emprunt, voisinage 5 × 5 | `finishing` 1,19 → 1,49 | 1,63 → 2,74 | 1,45 → 2,14 | liseré resté | `20261126-013114-bridges` |

  A/A et B/B du matériau 0,00–0,03 ms partout (une course des Maures 0,43). **La présence du code coûte (3) presque tout (1)–(2)** :
  l'allocation de registres d'Apple, pas le travail (le travail seul ≤ 0,6 ms aux Maures). Rue de Rivoli, (1) mettait le matériau à
  16,2 ms contre 13,2 sur `c1519dac` (+3 ms : les arbres de rue ; `pack-ab` et `bisect-4` ci-dessous). GPU p50 à l'échelle du jeu, (1) :
  Battery Spencer 43,5 → 43,7, Maures 39,5 → 43,0, Landes 33,9 → 37,3 (`20261126-001734-bridges`, A/A 0,8 · 2,7 · 0,6). Images :
  `docs/progress/ponts-2026-11-25/golden-gate-1km-lisere-marche-zoom-avant-apres.jpg` (1), `…-lisere-emprunt-zoom-avant-apres.jpg` (4′),
  `landes-lisiere-temoin-marche-avant-apres.jpg` (1, témoin). Le refus de (4) n'est pas sondé ; les points bleu-gris le long du cyprès
  sont le même cas devant l'eau (finis par `shadeWaterFinish`), hors de (4).
- **La hausse d'`earth lite (raster)` du 25 novembre, bissectée** (section « Le coût net de la journée » ci-dessous : +0,9–1,0 ms rue de
  Rivoli). `paris-routes-cost` `PRC_VIEWS=rivoli-dry,grenelle`, échelle épinglée 0,75, 40 images profilées ; le test de cet arbre contre
  les deux serveurs. Matériau, rue de Rivoli (Pont de Grenelle) :

| A → B | Rivoli | Δ | A/A · B/B | Grenelle Δ | Job (`remote-results/…`) |
|---|---:|---:|---|---:|---|
| `18a6e4dd` → `3d3c4e3f` (lot « coût de Paris ») | 12,12 → 12,64 | **+0,52** | 0,03 · 0,09 | −0,16 | `20261126-002643-paris-routes-cost` |
| `3d3c4e3f` → `aa337add` (main du soir + `b8fd6cf8`) | 12,54 → 13,10 | **+0,56** | 0,03 · 0,07 | −0,05 | `…-004741-…` |
| `3d3c4e3f` → `4e95c6bc` | 12,54 → 13,25 | +0,71 | 0,01 · 0,01 | +0,11 | `…-013921-…` |
| `3d3c4e3f` → `8c21bb46` | 12,56 → 13,34 | +0,78 | 0,01 · 0,03 | +0,10 | `…-015359-…` |
| `ec321c08` → `1d702c49` (défauts de routes 1) | 12,54 → 12,83 | **+0,29** | 0,06 · 0,11 | +0,28 (A/A 0,30) | `…-021038-…` |
| `aa337add` → `c1519dac` (main) | 13,45 → 13,16 | −0,29 | 0,03 · 0,00 | −0,14 | `…-012024-…` |
| `3d3c4e3f` → `091ddd33` (sans `b8fd6cf8`) | 12,53 → 16,16 | +3,6 | 0,01 · 0,06 | +2,1 | `…-003428-…` |

  **Les lots en cause** : la moitié est **`3d3c4e3f`** (l'eau lue une fois — son couvert et son genre dans les drapeaux de
  l'enregistrement : le noyau du matériau garde deux flottants de plus jusqu'à la fin ; son propre lot mesurait +0,6 rue de Rivoli, contre
  `earth lite: light` −2,5 ici) ; **`1d702c49`** +0,29 (carrefours, trottoirs jusqu'aux façades, ombres de Paris) ; le reste (~+0,5)
  parmi `77cb9902`, `17d13083`, `f4f246d7`, `5f76368f`, `8c21bb46`, non séparé (`ec321c08` contre `3d3c4e3f` non mesuré) ; `4e95c6bc` →
  `aa337add` −0,15 et la suite jusqu'à `c1519dac` −0,29 : **main est à +0,5 ms sur `18a6e4dd` rue de Rivoli, −0,2 au Pont de Grenelle**.
  `earth lite: light` suit : 3d3c4e3f → 8c21bb46 +0,57 rue de Rivoli. Le +3,6 de `091ddd33` seul est le croisement des feux d'approche
  que `b8fd6cf8` a repris (à cette pose ; la campagne le donnait neutre à la sienne). **Plafond (règle 1) : 0,5 ms par lot — essayé** :
  l'eau empaquetée en un entier avant le matériau (`liteWaterFlags`, un registre au lieu de deux) : 16,22 → 16,38 rue de Rivoli,
  15,48 → 15,67 au Pont de Grenelle (A/A 0,09 · 0,04, B/B 0,38 · 0,41 ; `20261126-004900-paris-routes-cost`) — aucun gain, retiré.
  Rien d'autre de bon marché et neutre pour l'image.

### L'écume du monde ne lit plus de mips jamais faites ; couronnes manquées entre couronnes (25 novembre 2026, nuit, branche de l'agent, `c3ea0971`, `7f37c7c1`) — mesuré

- **`sea fft` → `foamWorld` (`sea/fft-gpu.ts`, `seafft.wgsl`)** : la passe d'écume du monde (S4) somme le jacobien des cascades aux mips
  que l'image d'avant a faites (elle tourne avant les mips de l'image). Aux premières images de la mer ces mips étaient les zéros de la
  texture : un jacobien de 0 par cascade, de l'écume sur toute la carte de 1 024 m, tenue tant que le monde est arrêté (`animate: false`
  des e2e) — la moitié basse de l'approche de 04 à Nice blanche sous une ligne nette (la limite de la carte), et le bas de la vue de
  Battery Spencer côté A ci-dessous. L'uniforme `fz.x` (le nombre de cascades sommées, lu par `foamWorld` seul) vaut désormais
  `foamCascades(actives, déjà mippées)` (`SeaFft.mipped`) : 0 à la première image, une cascade nouvellement calculée une image plus tard.
  Aucune passe, cible, liaison ni noyau nouveau ; le traceur inchangé. Relu sur kerr-mini (`seaFft.texture`, couches `FOAM_BASE`…+3,
  ~22 h 20–22 h 35 UTC) : carte de 1 024 m à 70 % de texels au-dessus de 0,5 avant, 0 % après (2/2 courses, Nice en premier) ; captures
  `docs/progress/pistes-bord-de-mer-2026-11-25/nce-approche-04-ecume-avant-apres.jpg`. Coût : aucun changement de travail GPU par image
  hors la première (non mesuré à part ; le J0 ci-dessous l'englobe).
- **`liteFinish` — les éclairs et les aurores devant le sol raster (16 déc. 2026, PLAN-REGLAGES-MACHINES D16, ANALYSE-ORBITE-TRACEE
  §5)** : l'air et les nuages devant la surface raster ajoutent désormais, comme `earthLookCompose` du traceur, le canal d'un éclair
  jusqu'au sol (`boltRadiance`, si `HAS_WX` et un éclair en cours) et les aurores (`auroraLight`, si `HAS_AURORA` et une activité),
  sur la Terre seulement ; un pixel de ciel (`tM` au-delà de `LITE_SKY_M`) va jusqu'au bout du ciel. Aucune passe, cible ni liaison
  nouvelle. Inliné : `shadeLiteFinish` 1,0 → 1,17 k lignes (son budget porté de 1 000 à 2 000, `tests/kernel-budget.json`, la règle
  du fichier : taille × 1,1 arrondie au millier), `shadeWaterFinish` 1,3 → 1,4 k (budget 2 000 tenu), `shadeLite` inchangé quand la
  finition est séparée. **Coût GPU et temps de compilation non mesurés** (mode speed : au gros e2e de fin de lot).
- **`shadeLiteFinish` (`trace.wgsl`, C18 `earth lite: finishing`)** : un raté de couronne sans sol derrière (`RASTER_SKY`) sans ciel ni
  structure à 2 px était laissé `RASTER_STALE` (points entre deux couronnes). Il emprunte maintenant la surface (`liteOut` : couleur,
  distance) d'une couronne ombrée par `shadeLite` dans cette image à 2 px — un autre arbre d'abord, le plus proche, puis le plus lointain —
  et la finit le long de son propre rayon par le seul appel de `liteFinishAt`. Lit en plus `terrainRasterId`, `moments`, `stamps` et
  `lutDirIn` (le `liteOut` de shadeLite) des voisins ; un voisin déjà fini par cette passe est reconnu à sa distance (`moments.y` ≠ celle
  de son `liteOut`). Aucune passe, cible ni liaison nouvelle ; `shadeLiteFinish` 0,9 k lignes inlinées (inchangé à l'arrondi, budget 1 000).
- **Mesuré** (kerr-mini, sans fenêtre, 25 nov. 2026 vers 22 h 40 UTC, `scripts/ab-commit.ts` + `ab-e2e.ts`, A B B A, A = `f90f66f5`,
  B = `7f37c7c1` (les deux correctifs), `bridges` `BRIDGES_ONLY=golden-gate-1km,maures-canopy`, `lastGpuMs` sur 90 images, échelle du
  jeu ; `remote-results/20261125-233933-bridges`) :

| Vue | A p50 | B p50 | Δ p50 | A p95 | B p95 | A/A | B/B |
|---|---:|---:|---:|---:|---:|---:|---:|
| Golden Gate, Battery Spencer | 43,0 · 40,5 | 41,4 · 41,1 | −0,5 | 48,8 · 46,7 | 46,9 · 45,9 | 2,5 | 0,3 |
| Maures, 60 m (témoin) | 39,7 · 41,6 | 40,3 · 40,7 | −0,2 | 42,9 · 50,1 | 45,0 · 45,3 | 1,9 | 0,4 |

  Aucun écart au-delà de l'A/A. Image : écart moyen A/B (zone des arbres de Battery Spencer) 0,27 / 0,22 % contre A/A 0,27 % et B/B
  0,19 % ; Maures 0,17 / 0,96 % contre A/A 0,96 %, B/B 0,14 % — inchangée. Les points pâles entre la couronne haute et la couronne
  basse devant la tour sud partis, sans halo (`docs/progress/ponts-2026-11-25/golden-gate-1km-couronnes-sur-couronnes-zoom-avant-apres.jpg`) ;
  côté A, l'écume de la première image blanchit le bas de la mer (le premier correctif), côté B non.
- **Témoins des deux correctifs** (kerr-mini, sans fenêtre) : **J0 Toulon-Hyères** (25 nov. 2026 vers 22 h 55 UTC, A B B A, A = `f90f66f5`,
  B = l'arbre de la branche, `J0_PHASES=flight`, chaque côté son propre test ; `remote-results/20261125-235446-j0-reference`) : GPU p50
  A 46,8 / 47,0, B 46,8 / 46,9 ms (**−0,05**, A/A 0,2, B/B 0,1), p95 A 71,3 / 70,9, B 69,8 / 70,4 ; image du virage A/B 1,39 / 1,50 %
  contre A/A 1,46 %, B/B 1,42 % — inchangé. **Aire de SFO** (`traffic-cost` `TC_LOOKS=looks TC_LOOKS_ONLY=1 TC_MOMENTS=parked`, une
  course, `remote-results/20261125-234640-traffic-cost`) : le béton des aires et la scène comme `parking-aire-apres.jpg` (`093fdaa3`).

### Aires de trafic d'aérodrome : leur béton, un quart de la photo près (25 novembre 2026, branche de l'agent, `093fdaa3`) — mesuré

- **Worker du décor → `scenerySurface` → `liteMaterial` (`trace.wgsl`)** : un polygone pavé (genre 5) `aeroway` de classe `apron` reçoit
  la couleur `APRON_COLOUR` (béton, `scenery-geometry.ts pavedAreaColour` ; les autres pavés `PAVED_COLOUR`, inchangés). Le parcours du
  décor marque `SC_APRON` quand ce polygone gagne le point (couleur à 10⁻³ près) ; la part de la photo y est `img.o · mix(0,25, 1,
  max(smoothstep(1 800, 2 500 m, tM), smoothstep(1,4, 2 m, pied)))` — comme la chaussée relevée (`SC_SURVEY_ROAD`), sans anneau. Les
  avions, passerelles et ombres que l'orthophoto NAIP tient sur l'aire ne sont plus plaqués à plat (SFO, portes G). Aucune passe, cible
  ni liaison nouvelle ; `shadeLite` (matériau) seul touché.
- **Mesuré** (kerr-mini, sans fenêtre, 25 nov. 2026 vers 21 h UTC, A B B A, A = `280a4600`, B = `093fdaa3`, `traffic-cost`
  `TC_MOMENTS=parked,parked-above`, échelle 0,75, `lastGpuMs` sur 90 images, profileur sur 24 images ;
  `remote-results/20261125-205012-apron-ab2`) :

| Moment | A p50 | B p50 | Δ p50 | A p95 | B p95 | A/A | B/B | `earth lite (raster)` A → B |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| parked | 49,8 · 50,7 | 50,1 · 50,6 | +0,1 | 77,5 · 58,7 | 72,2 · 79,1 | 0,9 | 0,5 | 14,94 · 14,99 → 15,12 · 14,98 |
| parked-above | 53,6 · 49,5 | 53,2 · 54,1 | +2,1 | 84,9 · 81,6 | 81,4 · 80,6 | 4,1 | 0,9 | 17,80 · 18,01 → 18,02 · 18,15 |

  Aucun écart au-delà de l'A/A (parked-above : A/A 4,1 ms). La passe du matériau +0,1 à +0,2 ms au profileur, dans son A/A (0,2).
  Captures `docs/progress/perf-trafic-2026-11-25/parking-aire-*.jpg`, `parking-dessus-aire-*.jpg`.

### Couronnes manquées sans sol derrière : remplies par la passe de finition (25 novembre 2026, branche de l'agent, `280a4600`) — mesuré

- **`shadeLite` → `shadeLiteFinish` (`trace.wgsl`)** : le proxy d'une couronne devant rien du raster (indice 0) dont le rayon manque l'arbre
  était laissé `RASTER_STALE` (points sombres au bord des couronnes, Battery Spencer). Il est marqué **`RASTER_SKY`** (−12,5, sous
  `RASTER_MAT`) ; la passe de finition (C18, `earth lite: finishing`) regarde ses voisins à 2 px : la structure du raster la plus proche
  (`terrainRasterBuilding`/`Mesh` : tour, bâtiment) lui prête sa couleur (son pixel de cette image ou de la précédente) ; le ciel (rien
  dessiné) — le ciel lui-même par le seul appel de `liteFinishAt` (surface nulle à `LITE_SKY_M` = 10⁹ m, nuages lus comme ceux d'un pixel
  de ciel, borne 0) ; seulement des arbres autour, ou la Terre derrière (rayon qui rencontre l'ellipsoïde) : `RASTER_STALE` comme avant.
  Aucune passe, cible ni liaison nouvelle. `shadeLiteFinish` 0,8 → 0,9 k lignes inlinées (un second appel de `liteFinishAt` pour le ciel
  l'avait porté à 1,7 k : refait en un seul appel ; `kernel-budget.test.ts` inchangé, 1 000).
- **Mesuré** (kerr-mini, sans fenêtre, 25 nov. 2026 vers 20 h 50 UTC, `scripts/ab-commit.ts` + `ab-e2e.ts`, A B B A, A = `38c5ba52`,
  B = `280a4600`, `bridges` `BRIDGES_ONLY=golden-gate-1km,maures-canopy`, `lastGpuMs` sur 90 images, échelle du jeu ;
  `remote-results/20261125-205009-sky-ab3`) :

| Vue | A p50 | B p50 | Δ p50 | A p95 | B p95 | A/A | B/B |
|---|---:|---:|---:|---:|---:|---:|---:|
| Golden Gate, Battery Spencer | 43,2 · 43,7 | 42,4 · 44,6 | −0,0 | 55,8 · 50,4 | 62,1 · 47,4 | 0,5 | 2,2 |
| Maures, 60 m (témoin) | 42,4 · 42,4 | 42,9 · 43,5 | +0,8 | 50,5 · 45,9 | 50,2 · 52,7 | 0,0 | 0,6 |

  Golden Gate : aucun écart au-delà du bruit. Maures : +0,8 ms pour un A/A de 0,0 et un B/B de 0,6 — à la limite du bruit, non attribué
  (aucun pixel `RASTER_SKY` dans cette vue ; la présence de code de `shadeLiteFinish` possible) ; à revoir passe par passe si un lot y
  touche. Image : Maures inchangée (écart moyen A/B 0,40 % contre A/A 0,93 %) ; captures
  `docs/progress/ponts-2026-11-25/golden-gate-1km-couronnes-ciel-*.jpg`, `maures-canopee-temoin-avant-apres.jpg`.

### Le miroir des bâtiments proches sur l'eau calme, repris moins cher (25 novembre 2026, branche `seine-mirror-cheap`, voulu par Sam)

- **`inlandWater` → `nearMirror` (`trace.wgsl`, noyau `shadeWater`)** : là où l'SSR manque (`ssr.w < 0,99`), le rayon réfléchi parcourt
  l'index de chaque cellule proche (`near-meshes.ts cellMirrorIndex` : boîtes des feuilles par cases de 32 m, dans la région proche du
  tampon `scenery`), murs rencontrés exactement, jusqu'à 800 m. Essai `cd8dcb14` retiré (+5,2 ms sur kerr-mini) ; repris avec trois
  coupes exactes : (1) la liste porte une **boule par cellule** dans le repère de la scène (`mirrorBall`, w = place · 4096 + rayon) — une
  cellule que le rayon ne traverse pas quittée en une lecture (avant : 6 lectures et le repère, ×19 cellules) ; (2) le **plus haut sommet**
  de la cellule (en-tête) et de chaque case (un vec4 par case) : la marche s'arrête quand le rayon, qui monte, les a dépassés ; (3) les
  murs d'une feuille testés **une seule fois**, dans la case où le rayon entre dans sa boîte.
- **Mesuré** (ce Mac M1 Max, chauffe « Moderate », `lastGpuMs` p50 sur 90 images, A B B A A B B A, scénario de l'essai) — Grenelle :
  essai `cd8dcb14` +1,4 à +1,6 ms ; coupes (2) +0,9 ; (1)+(2)+(3) **+0,48 ms** (allumé 20,7–21,0 sans la première série de chauffe,
  coupé 20,2–20,6). Passe `earth water (raster)` 3,09 ms (allumé). Alexandre III (21 cellules) : non séparable du bruit (±3 ms), la passe
  d'eau entière 1,53 ms. Image identique aux coupes près (écart moyen 0,27 contre 0,26 en A/A).
- **Mesuré sur kerr-mini** (25 nov. 2026, 19:02 UTC, `b94d93be`, `seine-mirror.e2e`, headless, mêmes séries ;
  `remote-results/20261125-200215-seine-mirror-cheap`) — Grenelle (19 cellules) : allumé 54,2 · 53,7 · 54,5 · 54,3 (p95 57,4–58,4), coupé
  52,2 · 52,4 · 51,6 · 52,2 (p95 55,2–56,1) : **+2,1 ms** sous le plafond de 2,8 (essai `cd8dcb14` : +5,2) ; A/A 0,8 / 0,8. Passe
  `earth water (raster)` 8,79 ms allumé (essai : 14,69). Alexandre III (7 cellules sur 21 résidentes) : +1,1 ms — *périmé : mesuré avec
  un tiers des cellules, remplacé ci-dessous*. Captures `docs/progress/ponts-2026-11-25/seine-miroir-*-mini-{avant,apres}.jpg`.
- **Mesuré sur kerr-mini, Alexandre III avec ses 21 cellules résidentes et mirées** (25 nov. 2026, 21:14 UTC, main `8355e189` + test
  `b53c0a7d` — l'e2e attend `nearCells()` complet : `missing` 0, `mirrorCells` = `cells` = `wanted` = 21, index 377 946 vec4 ; headless ;
  `remote-results/20261125-211412-seine-a3`) — allumé 49,6 · 49,3 · 49,9 · 49,3 (p95 52,6–54,6), coupé 48,6 · 48,3 · 48,8 · 48,7
  (p95 51,5–52,1) : **+0,9 ms** p50 (p95 ≈ +1,5), A/A 0,6 / 0,5 — sous le plafond de 2,8 ms. Passe `earth water (raster)` 4,22 ms
  allumé. Témoin positif : le grand bâtiment de la rive gauche reflété entier allumé, absent coupé
  (`seine-miroir-alexandre-iii-21cellules-mini-{avant,apres}.jpg`).

### Le coût net de la journée du 25 novembre 2026 — campagne sur kerr-mini (main 091ddd33 + b8fd6cf8 contre 18a6e4dd) — mesuré

**Mesuré**, kerr-mini (Mac mini M1, sans fenêtre, état thermique nominal avant la campagne, GPU 1 278 MHz), 25 nov. 2026 vers 17 h 50–19 h 00
UTC (dossiers à l'heure de Paris). `scripts/ab-commit.ts` + `scripts/ab-e2e.ts`, A B B A (deux tours), A = l'arbre de 18a6e4dd (`AB_TREE_A`, le début de la journée), B =
main 091ddd33 fusionné avec b8fd6cf8 (`aa337add`). `paris-routes-cost` et `traffic-cost` : le test de B contre les deux serveurs (échelle
épinglée 0,75, GPU p50 sur 90 images) ; `bridges` et `bridges-notable` : chaque côté son propre test (`AB_E2E_OWN`, nouveau — l'API de
18a6e4dd), à l'échelle du jeu. A/A et B/B : l'écart entre les deux tours d'un même côté. Données disque des e2e (aucune requête IGN).
Dossiers : `remote-results/20261125-185006-prc2`, `…-185010-br2`, `…-185012-brn2`, `…-185015-tc2`.

| Vue (e2e) | A p50 | B p50 | Δ p50 | A p95 | B p95 | A/A | B/B |
|---|---:|---:|---:|---:|---:|---:|---:|
| Pont de Grenelle (prc) | 54,3 | 49,5 | **−4,8** | 59,0 | 53,5 | 1,0 | 0,3 |
| Pont Alexandre III (prc) | 58,1 | 51,5 | **−6,6** | 63,5 | 56,8 | 2,0 | 1,3 |
| Rue de Rivoli, sec (prc) | 48,5 | 48,8 | +0,3 | 51,8 | 52,5 | 0,5 | 1,0 |
| Rue de Rivoli, pluie (prc) | 61,5 | 55,6 | **−5,9** | 65,7 | 59,5 | 2,3 | 0,2 |
| Grenelle, bord de tuile (bridges) | 53,7 | 49,3 | **−4,4** | 57,5 | 52,4 | 0,2 | 0,1 |
| Alexandre III (bridges) | 59,3 | 55,4 | −3,9 | 70,3 | 65,0 | 4,2 | 4,5 |
| Rue mouillée de Paris (bridges) | 58,6 | 56,0 | −2,6 | 63,5 | 60,8 | 0,7 | 1,8 |
| Millau (bridges) | 33,3 | 33,0 | −0,4 | 39,5 | 40,0 | 0,9 | 0,3 |
| Golden Gate à 1 km (bridges) | 46,7 | 44,9 | −1,8 | 55,3 | 55,8 | 0,2 | 2,4 |
| Golden Gate à 30 km (bridges) | 37,1 | 37,4 | +0,2 | 39,2 | 39,0 | 0,5 | 0,3 |
| Golden Gate à 30 km (notable) | 34,7 | 34,4 | −0,3 | 36,5 | 36,5 | 1,4 | 1,0 |
| Cheviré (notable) | 47,5 | 44,3 | **−3,2** | 52,5 | 48,4 | 1,1 | 0,9 |
| Tablier de Grenelle (notable) | 49,0 | 48,8 | −0,3 | 56,5 | 56,1 | 0,5 | 0,9 |
| Tablier d'Alexandre III (notable) | 50,7 | 49,4 | −1,3 | 56,6 | 58,2 | 1,0 | 0,2 |
| Tablier de Millau (notable) | 36,2 | 38,0 | +1,8 | 41,7 | 47,5 | 3,2 | 0,1 |
| Tablier du Golden Gate (notable) | 47,5 | 44,2 | **−3,3** | 60,5 | 60,1 | 3,6 | 1,4 |
| SFO, courte finale (traffic-cost) | 67,7 | 62,6 | **−5,1** | 98,5 | 92,7 | 4,5 | 4,4 |
| SFO, parking G (traffic-cost) | 74,5 | 50,5 | **−24,0** | 105,3 | 81,4 | 0,2 | 0,3 |

- **Aucune vue plus lente au-delà de l'écart A/A.** Le tablier de Millau (+1,8, p95 +5,8) reste sous l'écart de son côté A (3,2) — à surveiller,
  non bissecté ; la première campagne (main 4e95c6bc, ~16 h UTC, `…-154037-brn-day`) le donnait à +0,3.
- **Millau remesuré seul** (kerr-mini, headless, 25 nov. 2026, 21:15–21:40 UTC ; A = `18a6e4dd`, B = main `8355e189` ; `bridges-notable`
  réduit à la vue de Millau par `AB_E2E_TEST=Millau` (`scripts/ab-e2e.ts`), chaque côté son propre test, A B B A A B B A, `lastGpuMs` sur
  90 images ; `remote-results/20261125-211447-millau-ab`) — GPU p50 A 33,2 · 36,5 · 35,6 · 36,5 (moyenne 35,5, étendue 3,3), B 35,2 · 38,1 ·
  31,3 · 35,6 (35,1, étendue 6,8) : **−0,4 ms**, p95 A 36,2–49,1 (médiane 40,8), B 34,7–43,4 (41,3) : +0,5 — **bruit, aucune régression** ;
  le +1,8 / +5,8 de la campagne était dans l'écart A/A de cette vue (3,3 à 6,8 ms), non bissecté. Limite : la vue de conducteur est posée
  sur l'axe du tablier, où se dressent les pylônes de Millau — un pylône remplit la moitié de l'image (des deux côtés :
  `docs/progress/perf-journee-2026-11-25/millau-tablier-avant-apres-mini.jpg`), un témoin pauvre du tablier et de son coût (PROBLEMES).
- **Par passe** (`prc`, `tc` — les passes de calcul s'attribuent) : `earth lite: light` −2 à −4,3 ms partout (l'eau lue une fois, lot des
  ponts et rues de Paris) ; la surface maillée de la mer n'est plus dessinée à Paris ni au parking de SFO (`sea surface` 27–48 ms
  de passe de rendu chevauchée → 0 : le lot de la surface de la mer) ; `clouds (half)` −4,4 ms sous la pluie (les averses par la longueur du
  rayon) ; `earth lite: finishing` 20,4 → 1,6 ms au parking (la table d'air arrêtée à la mer). **Une passe en hausse** : `earth lite (raster)`
  (le matériau) +0,9 à +1,0 ms rue de Rivoli, +0,25 à +0,7 ailleurs — sous le gain net de chaque vue ; ni la marche des routes (coupe
  `liteSkip` 2²⁷ : −2,25 à −3,35 ms sur 18a6e4dd comme sur main, `remote-results/20261125-170829-prc-roads`) ni la garde des feux d'approche
  (b8fd6cf8 contre main 4e95c6bc, Rivoli et Alexandre III : `earth lite (raster)` 14,4–14,6 des deux côtés, GPU p50 au bruit,
  `remote-results/20261125-163303-prc-guard`) ; ~~le lot en cause non trouvé~~ — **bissecté le 26 nov. 2026** (section « Liseré des couronnes devant le sol ; la hausse du matériau du 25 novembre bissectée » en tête) : `3d3c4e3f` +0,52, `1d702c49` +0,29, ~+0,5 parmi cinq lots du soir non séparés, −0,4 repris ensuite.
- **J0 Toulon** (première campagne, main 4e95c6bc contre 18a6e4dd, vol de 70 s, `J0_PHASES=flight`, `…-160208-j0-day`) : GPU p50 49,7 / 50,1
  contre 50,2 / 49,9 ms, p95 72,6 / 72,8 contre 72,7 / 72,4 — **inchangé** ; images par seconde 19,5 / 19,3 contre 19,3 / 19,4.
- **J0 Toulon sur main `8355e189`** (fin de journée, toutes les fusions du 25 comprises — miroir de la Seine, couronnes, aires de SFO) contre
  18a6e4dd (kerr-mini, headless, 25 nov. 2026, 21:40–21:55 UTC, A B B A, même commande que la première campagne, `J0_PHASES=flight`, chaque
  côté son propre test ; `remote-results/20261125-211451-j0-net`) : GPU p50 A 47,1 / 47,7, B 46,4 / 46,7 ms (**−0,85**, A/A 0,6, B/B 0,3),
  p95 A 70,7 / 73,0, B 69,2 / 69,4 (−2,5) ; images par seconde A 20,6 / 20,2, B 21,0 / 20,7 — **inchangé, au plus un léger gain** au bord de
  l'A/A ; image du virage identique (`docs/progress/perf-journee-2026-11-25/j0-virage-avant-apres-8355e189.jpg`).
- **Non mesuré** : J0 sur main 091ddd33 (mesuré sur 4e95c6bc puis sur 8355e189, ci-dessus) ; le fondu du relief des routes (3e1c92e4) et le niveau de piste de SFO
  (9cf0849a) seuls — seulement dans le total ci-dessus ; les vues de Toulon des ponts (aucune).
- Captures avant/après (A1 contre B2 de la première campagne, main 4e95c6bc — la même image que 091ddd33 sur ces vues, sauf les deux lots
  ci-dessus) : `docs/progress/perf-journee-2026-11-25/` (`paris-*`, `ponts-*`, `trafic-*`, `j0-virage-avant-apres.jpg`).

### Le relief procédural fin fondu sur le sol relevé (25 novembre 2026, branche de l'agent, `3e1c92e4`, décision de Sam du 25 novembre)

- **`earthDetail` (`trace.wgsl`, `terrain.ts`), une règle commune `surveyKept` / `tfbmFs`** : la couche fine `o3` (32 → 8 m, ±3 m × la
  terre) perd ses octaves là où un relevé les tient — la règle des couches `o1`/`o2` (`octaveKept`), entière sous une résolution de
  12,5 m, nulle sur les données globales (res ≥ 25 m, `DETAIL_SURVEY_RES` = `TILE_RES_MIN`), lisse entre les deux (pas de couture au
  bord d'un relevé). Une octave de poids nul n'est pas calculée. Sur le relevé de l'IGN à 1 m : plus aucun relief procédural.
- **Vérifié** (`detail-survey.e2e`, ce Mac, avant = `4e95c6bc`, après deux fois ; `remote-results/local/ds-*`) :

  | Lieu | sol du contact / sol dessiné, avant (m) | après (m) | images A/B (écart moyen, % de pixels > 16) | A/A |
  |---|---|---|---|---|
  | Paris, rue (LiDAR) | +0,10 / +0,14 / +0,19 ; chaussée en V (±0,4 m) | −0,002 / −0,022 / −0,001 ; chaussée plate à 2 mm, bordure +0,12 | 7,0 · 12,4 % | 0,5 · 0,01 % |
  | Mont Faron (bois) | −0,03 / +0,06 / +0,05 | +0,03 / +0,02 / +0,07 | 6,9 · 11,6 % | 1,3 · 0,9 % |
  | Chamonix (pente 70–80 %) | +0,76 / −0,65 / +0,41 | +0,23 / −0,40 / +0,04 | 8,5 · 13,9 % | 2,6 · 3,0 % |
  | Toubkal (données globales seules) | +0,106 / +0,641 / +0,208 | **identiques au mm** | 0,9 · 0,2 % (la ligne de crête lointaine seule, le relief encore en chargement) | 0,6 · 0,03 % |

  Le contact et l'image s'accordent à 2 cm sur la rue ; sur forte pente l'écart restant suit la pente (le maillage du raster entre
  ses sommets contre la bicubique du contact — tel quel sur le Toubkal, que le changement ne touche pas). Le relief global inchangé au
  bit : `tests/detail-survey.test.ts` (valeurs d'avant à cinq lieux). Coût GPU : MINI.

### Rues nivelées hors du fil de la page, quel que soit l'ordre ; verre et flammes derrière un arbre proche (25 novembre 2026, branche de l'agent, `0f3c83f6`, `74a3ba7b`, `06cc801c`, `7ba593ce`)

- **Nivellement des rues (`earth-tiles.ts refine`, `street-level-book.ts`, `tile-decode.ts` op `level`) — `0f3c83f6`, `74a3ba7b`** :
  le nivellement quitte le fil de la page pour le worker de décodage (comme l'aplanissement de l'eau) ; il se place dans `refine`,
  après les hauteurs nationales (marquées, marques conservées) et avant l'aplanissement de l'eau. Une tuile arrivée avant une
  cellule « rue » de son voisinage 3 × 3 garde son relevé (48 au plus, 256 Kio chacun) et se nivelle de nouveau à partir de lui quand
  le pool des rues remet la cellule (`cell-workers.ts onStreetCell` → `EarthTiles.streetCellsArrived`), puis l'eau, puis `put`/`keep`
  — le même sol quel que soit l'ordre (test dans les deux ordres, témoin). Trottoirs nivelés jusqu'aux façades des cellules de
  bâtiments (`facadeSides` par segment et par côté), niveaux des routes fondus aux carrefours. Chaque route parcourt ses seuls pixels
  par segment, les cellules sont lues une fois par le worker (48 gardées). Sonde : `renderer.streetLevelProbe`.
  **Mesuré** (ce Mac, M1 Max, sans écran, machine chargée par d'autres agents — charge moyenne 8 à 15 —, sonde
  `paris-street-shadows`, arrivée sur la rue de Paris, données Terre sur disque) :

  | | temps de nivellement par tuile (moyen / max) | où | plus longue image de l'arrivée | images > 50 ms / > 100 ms |
  |---|---|---|---|---|
  | avant (`e6268c1f`, fil de la page), matin | 22,6 / 294 ms (244 tuiles) | page | 283 ms (fil principal 283 ms) | 35 / 18 |
  | worker, première version (`0f3c83f6`), matin | 206 / 665 ms (266 tuiles) | worker | 133 ms | 11 / 4 |
  | worker, par segment (`74a3ba7b`), matin | 26,2 / 108 ms (467 passages, dont 355 renivellements) | worker | 117 ms (fil principal 117 ms, GPU 133 ms) | 3 / 2 |
  | **avant** (`e6268c1f`), 13 h 37, charge 12 → 31 | 30,6 / 283 ms (266 tuiles) | page | 283 ms (fil principal 281 ms) | 40 / 25 |
  | **après** (`c87b8bdd`, main fusionnée), 13 h 34, charge 44 → 23 | 18,8 / 52 ms (484 passages, dont 268 renivellements) | worker | 83 ms (fil principal 75 ms) | 2 / 0 |
  | après, passe précédente, 13 h 31 | 12,5 / 50 ms (478 passages) | worker | 100 ms (une collecte du tas) | 6 / 0 |

  Une passe chacune ; la machine partagée avec d'autres agents (charge moyenne indiquée) : l'écart des images longues est un ordre de
  grandeur, pas une mesure fine — les deux lignes en gras, l'une après l'autre, font la comparaison. Les passages comptent les
  renivellements (une tuile venue avant ses cellules, nivelée de nouveau à leur arrivée) ; le temps du worker n'occupe plus la page.
  **Sol nivelé vérifié dans la tuile** (`streetLevelAt`, tuile 17/66386/45088 publiée) : la chaussée à 33,913–33,914 m sur ±3,5 m, la
  bordure à +0,12 m (34,034 m). **Reste** : le sol du contact (`groundAt`) et celui que dessine le GPU y ajoutent le détail procédural
  (`terrain.ts` / `trace.wgsl` `earthDetail`, sa couche fine `o3` — longueurs d'onde 32 → 8 m, ±3 m × `land` — que la résolution des
  données ne fait pas disparaître, à la différence des couches `o1`/`o2`) : ±0,4 m en travers de la même rue (78,04 → 78,89 m sur
  ±3,5 m). ~~Décision à prendre (Sam) : fondre `o3` selon la résolution des données (tout sol relevé finement change), ou une marque
  « rue nivelée » dans la tuile qui coupe le détail dessous (comme les pistes, `runway-grade.ts`).~~ Sam, 25 nov. : fondre `o3` —
  fait, `3e1c92e4` (section ci-dessus). Banc synthétique (3 × 3 de
  cellules de ville, 3 040 routes, 30 000 emprises) : par segment 2,7 × plus rapide que chaque pixel contre chaque route, sol identique
  au bit près.
- **Verre et flammes de l'appareil (`ship.wgsl fsJetGlass`, `plumeFs`, `sceneDistAt`) — `7ba593ce`** : le verre d'une instance
  « far » (tout appareil dont l'œil n'est pas dans la cabine) est caché là où la scène tient plus près, comme la coque ; la marche des
  flammes s'arrête à la distance de la scène. Les groupes du verre et des flammes portent la profondeur d'occultation de la cible
  (binding 11 ; ceux des flammes faits par cible, `res.plumeBind`). Mont Faron (`faron-tree-streak`, ce Mac) : pixels de l'appareil
  dessinés sur une surface plus proche 64 → 50 (le reste : le bord de son ombre au sol, à 14,5 m), le verre ne traverse plus le houppier
  (`docs/progress/routes-defauts-2026-11-25/faron-verre-*.jpg`). Coût GPU **non mesuré** (une lecture de `sceneDepth` par
  fragment du verre et des flammes).

### Appareil derrière un arbre proche, trottoirs par côté, rues posées sur le relief (25 novembre 2026, branche de l'agent, `599c2425`, `c3b4cea0`, `c87fb232`)

- **Passes de l'appareil (`ship.ts`, `ship.wgsl` `fs`) — `599c2425`** : l'appareil piloté est caché là où la profondeur
  d'occultation (`sceneDepth`, C… `occlusion`) tient plus près dès que l'œil est hors de lui (avant : seulement placé par un
  spectateur). Mont Faron, vue « autour » 24 m devant : 20 943 de ses 21 006 pixels dessinés sur un houppier à 5–6 m, 64–74 après
  (e2e `faron-tree-streak`, ce Mac). Coût : la lecture de `sceneDepth` par fragment de la coque, déjà faite pour le trafic,
  **non mesuré**. Reste : le verre de la verrière vu à travers le houppier.
- **`scenerySurface` — `c3b4cea0`** : une route bordée a ses trottoirs par côté ; à droite de a → b la demi-largeur `|size.w|` + le
  trottoir du mot (6 bits, dm, ≤ 6,3 m), à gauche `size.x` (`pavement-reach.ts facadeSides/widenRecordSides`, worker du décor).
  Un enregistrement symétrique se lit comme avant. Taille inlinée et coût GPU **non mesurés** (une comparaison et un produit
  vectoriel par segment de route proche).
- **Raccord des relevés en cours d'arrivée (`tile-seams.ts`, `earth-tiles.ts writeHeights`, hors GPU, 29 déc. 2026)** : une tuile de relevé
  dont la voisine est encore mondiale, à plus de 2 m (ou deux texels) d'écart moyen le long de leur bord, part vers `terrain` sur une copie amenée à la
  hauteur de la voisine en 48 texels ; ses propres hauteurs restent en mémoire (`pubOwn`) et repartent quand la voisine a son relevé. Même
  texture, même format ; une page de plus par raccord, sous le budget de publication. `seamStats` les compte. **Les relevés d'un même niveau sont posés ensemble** (`EarthTiles.holdForGroup` / `putGroups` : un relevé qui
  aurait un raccord attend ses voisins 0,4 s au plus, `HOLD_MS`) : posés un par un, ils faisaient réécrire leurs voisines et recuire le cache du sol plusieurs fois.
  **Mesuré** (kerr-mini, 1600 × 900, plein écran, tuiles sur disque, sonde `relief-seams`, `90ac90e02` sans raccord contre `5f84fd148`, 29 déc. 2026 ; Mer de Glace 22
  passages contre 8, Nice 10 contre 4) — pire image, moyenne des passages, relief immobile : 57,4 → 56,0 ms et 67,1 → 62,7 ms ; en vol : 53,8 → 57,7 et
  52,0 → 51,4 ms. Médiane : 18,4 → 18,1 et 16,8 → 16,9 ms ; en vol 31,7 → 31,6 et 17,4 → 17,8 ms. Relief fini : 24,5 → 24,1 s et 23,1 → 22,9 s. Envoyé au GPU :
  +15 % et +5 % immobile, +33 % et +10 % en vol. `joined` : 270 ms en tout au plus près du glacier (pire appel 2,6 ms, 3,5 en vol) ; `joinAround` : 57 ms (pire 2,7).
  Témoin A/A (trois séries du même code sans raccord, glacier immobile) : 48,8, 51,8 et 69,5 ms de pire image — un écart de moins d'une quinzaine de ms ne s'y lit pas.
- **Relief national (`earth-tiles.ts nationalHeights`, `street-level.ts`, hors GPU) — `c87fb232`** : chaque tuile z ≥ 15 nivelée
  sous les routes des cellules « rue » en cache autour d'elle avant d'être gardée — le sol unique de la cache du raster et du
  contact : profil `roadProfile` le long de la route, dévers `roadBank` en travers (nul en ville), trottoirs une bordure de 0,12 m
  au-dessus de la chaussée, fondus sur 1,5 m. Rue de Paris (ce Mac) : 65 tuiles, 1 025 145 pixels nivelés. Temps CPU par tuile
  **non mesuré dans la page** (sur le thread principal, à l'arrivée d'une tuile) — mesuré depuis : 22,6 ms en moyenne, 294 ms au plus, sur
  la page (section du 26 novembre ci-dessus, qui le déplace dans le worker). `renderer.streetLevelOn` (comparaison).

### Ciel inversé de San Francisco, trait du mont Faron, colonnes d'une rue de Paris (25 novembre 2026, branche de l'agent, `9f850c5a`, `8d4e0be1`, `2813d883`, `cd789643`)

- **`sea surface` (C18b, `terrain-raster.ts` `seaFs`) — `8d4e0be1`** : une crête gardée devant la terre derrière elle (une falaise
  sur une baie) doit l'être aussi devant **la surface la plus proche** (`vis.b` : un arbre, la boîte d'un bâtiment devant le sol),
  plus seulement devant le sol (`vis.r`). Sur le mont Faron l'horizon marin à 25–57 km, relevé par l'air (R4b), passait devant la
  ligne de la terre et restait sur les arbres à 10 m de la caméra : **le trait pâle rectiligne près du F-35 posé**. Cherché par
  parties (e2e `faron-tree-streak`, `FARON_DIAG=1`, kerr-mini) : ni le relèvement de projection du raster, ni la géométrie 3D des
  arbres proches, ni l'appareil n'y touchaient (9 à 28 pixels sur 4 670). Pixels rendus plus pâles par le relèvement sur un sol
  sombre : 5 816 et 3 257 avant (kerr-mini), 9 après (ce Mac). Coût : une comparaison de plus par fragment de mer hors pleine
  mer, **non mesuré**.
- **Vue « poursuite » (`camera/subjectcam.ts`) et vie de la mer (`controller/seatraffic.ts`) — `9f850c5a`, hors GPU** : la vue
  n'est jamais sous le sol (`aboveEarthGround`, 2,5 m au-dessus du sol du monde) ; un navire inventé dont le sol est à plus de 2 m
  au-dessus de la mer n'est pas dessiné (`simShipOnLand`). Le « ciel » de la baie de San Francisco : un chalutier inventé sur la
  rive de la lagune de Brisbane (le masque des océans : ~8 km le pixel), la caméra 17 m au-dessus de la mer donc 19–28 m sous le
  sol (tuiles ou non) — la ville et son sol vus par-dessous. Présent avant le lot des routes (`18a6e4dd`) et sans lui (ses sources
  retirées sur `main`) ; e2e `sf-ship-sky` (hauteur de la vue sur son sol : −27,5 m sans tuiles, −19,1 m avec, +2,5 m corrigé).
- **`shadeLite` (`liteMaterial`) — `2813d883`, `c279f169`** : la face d'une marche du maillage (normale de l'image de profondeur
  raide, relief lisse non — une bordure, un muret, le sol du levé en marche au pied d'un bâtiment) lit la photographie par une
  empreinte ronde d'un mètre au moins, ni le détail du revêtement (joints, pavés, fissures) ni les scans de détail n'y sont posés
  d'en haut, la couleur unie de la surface gardée (`cd789643` : retirer aussi la marche des routes noircissait les faces — la
  photographie y est l'ombre d'un toit) : plus de colonnes étirées sur la face (la colonne x 0,93 de la rue de Paris : distances 8,12–8,19 m sur
  7 % de la hauteur de l'image). La normale de l'image de profondeur lue une seule fois (partagée avec la lumière). Coût **non
  mesuré**.

### Étiquettes cachées et structures des rampes d'approche (25 novembre 2026, branche de l'agent) — code, e2e sur ce Mac, non mesuré

- **Étiquettes et feux du trafic cachés derrière ce qui cache leur objet** (`ui/overlay.ts` → `renderer.labelAsk` / `labelSeen`) : la
  profondeur d'occultation (C — `occlusion depth`, `sceneDepth`, déjà là : sol, bâtiments, nuages couvrant plus de la moitié du pixel,
  l'appareil composé) lue après l'image en cinq points sur l'objet de chaque marque (centre, ± la moitié de son rayon de côté, ± 0,3 en
  hauteur), copies de 4 octets, une image sur deux ; caché où la scène tient plus près que l'avant de l'objet moins son rayon et 2 % de sa
  distance ; l'étiquette et les feux estompés en 0,2 s. e2e `traffic-labels` (ce Mac, réussi) :
  `docs/progress/etiquettes-als-2026-11-25/etiquettes-sfo-parking.jpg` — l'A320 d'United derrière le bâtiment de la jetée : son étiquette
  partie ; vu depuis l'aire, les étiquettes des navires derrière le terminal parties aussi. Coût GPU : quelques copies, **non mesuré**.
- **Les structures des rampes d'approche** (`src/world/approach-lights.ts`, `controller/approach-lights.ts`, `ship.setDynamicMesh`) : aux
  extrémités dotées d'un ILS dans les données d'approche (`world/approaches.ts` `ilsAt` — CIFP de la FAA, nav.dat) d'une piste du monde
  éclairée et revêtue (et aux deux extrémités des pistes du jeu), un pylône, une barre et ses cinq têtes tous les 30 m de 30 à 900 m avant
  le seuil, la barre transversale à 300 m (21 têtes, trois pylônes) — aux places où `runwayLights` allume ses feux la nuit —, les têtes sur
  le plan d'approche (le niveau de la piste + 0,5 m), les pieds sur le sol ou l'eau (le relief au-dessus de la mer), un maillage par
  extrémité (2 736 triangles, matériau 90), une instance de la passe de l'appareil (E12a : derrière ce que la scène tient plus près), à
  8 km de l'œil au plus. e2e `approach-lights` (ce Mac, réussi : 28L, 28R, 19L à SFO) — `als-sfo-28l-*.jpg`. Coût GPU **non mesuré**
  (trois à six instances de 2 736 triangles près d'un grand aéroport, sous le pixel au-delà de quelques centaines de mètres).
  Limites : l'ALSF entier partout (un MALSR plus court non distingué) ; les structures ne portent pas de feux propres.
- **Les feux de la rampe sur les têtes, et seulement où elle existe** (même jour, plus tard ; `trace.wgsl` `runwayPave`, `runwayLights`,
  `renderer.nearRunways`) : au-delà de la bande, les feux d'approche évalués là où le rayon de vue croise leur niveau (celui de la piste
  + 0,64 m : le plan des structures + le centre des têtes), plus près que le sol ou l'eau qu'il rencontre — non plus sur l'eau, 3,5 m
  plus bas à SFO —, leur empreinte réduite d'autant ; et allumés seulement au bout d'atterrissage qui a une rampe (`runwayFlags` 64 le
  premier bout, 128 l'autre, posés par `nearRunways` depuis `alsEnds` — les bouts des structures ; les sites du jeu : toujours). Avant,
  « beau temps » à SFO allumait une rampe sur 10R, qui n'en a pas, et aucune sur 28L. `shadeLite` : ~+20 lignes inlinées (8,1 k, sous
  le budget de 9 000). e2e `approach-lights` (ce Mac, réussi ; la nuit, vent de la baie : 28L en service) —
  `docs/progress/etiquettes-als-2026-11-25/als-sfo-28l-tetes-jour-nuit.jpg` (les têtes de jour, les feux de nuit à la même hauteur),
  `als-sfo-28l-night-lit.jpg`. Coût GPU **non mesuré** (kerr-mini injoignable).

### PERF — le trafic réel : l'air au parking, l'A320 gréé loin, les niveaux de détail (25 novembre 2026, branche de l'agent) — mesuré

**Mesuré**, kerr-mini (Mac mini M1, sans fenêtre, image interne 1200×750 : échelle épinglée 0,75 par `__bh.forceScale`, chaque image
touchée, profileur sur chaque image), e2e **`traffic-cost`** (nouveau : le trafic inventé de `traffic-runways` à SFO —
`tests/e2e/lib/sfo-traffic.ts`, partagé —, la caméra libre en Chase tenue en **courte finale** et **au parking G** ; données disque de
l'e2e, aucune requête IGN). GPU p50 = `renderer.lastGpuMs` sur 90 images ; le bruit d'une mesure à l'autre est de **±2 à 3 ms** (A/A
−2,5 / +0,75 / −3,0 / +3,35 ms) : une coupe sous 3 ms ne se lit pas seule.

- **Où partait le temps (avant, `20261125-033339-tc-diag`, `20261125-040312-tc-amp`)** — appareils dessinés (`ship.lastDraws`) : en finale
  11 instances, **526 562 triangles**, dont **quatre A320 gréés à 106 261 triangles** — un à 226 m (rayon 95 px), **trois à 3,6–3,8 km
  (rayon 6 px)** —, un porte-conteneurs à 53 466 triangles à 12,8 km (10 px) ; au parking 13 instances, 569 946 triangles (trois A320
  gréés à 138–244 m, 88–155 px). Coût de chaque passe de l'appareil **amplifié** (`ship.debugRepeat` : la passe dessinée 6 fois de plus,
  Δ / 6 — au-dessus du bruit) :

  | Passe (Δ/6, ms) | finale | parking |
  |---|---:|---:|
  | `ship: shading (MSAA)` (profondeur préalable + coques + verres), tout | 9,45 | 7,06 |
  | — seulement les appareils à moins d'1 km / au-delà | 8,0 / 1,9 | 6,1 / 3,9 |
  | — ombrage gris plat (`debugFs` 8 : géométrie, MSAA seuls) | 4,1 | 3,5 |
  | — sans lecture de la carte d'ombre / du reflet d'écran / de la sonde (`debugFs` 1/2/4) | 7,7 / 9,1 / 10,1 | 6,8 / 7,2 / 7,7 |
  | — les A320 dessinés simples (`trafficRigMax` 0) | 4,55 | 5,1 |
  | `ship: shadow map` | 0,43 | 1,3 |
  | `ship: motion` | 0,97 | 0,63 |

  Lecture : la passe d'ombrage de l'appareil coûte 7–9,5 ms, dont **la moitié la géométrie** (gris plat 3,5–4,1 ms : 106 000
  triangles par A320, des triangles bien sous le pixel loin, chacun ombré par quad) et la moitié l'ombrage — l'A320 proche
  (95–155 px) en porte l'essentiel ; ni la carte d'ombre de la coque, ni le reflet d'écran, ni la sonde ne pèsent plus d'1,7 ms.
  **La profondeur réécrite par l'ombrage après la profondeur préalable** (soupçon : test de profondeur tardif avec les `discard`) :
  essayée en levier (`depthWriteEnabled` false), **finale −1,1, parking +0,6 ms : au bruit — retirée**
  (`20261125-044408-tc-levers`).
- **Le passage de finition du sol à 27 ms au parking : l'air marché pixel par pixel.** `earth lite: finishing` 23–27 ms au parking,
  1,7–2 ms en finale ; la coupe `liteSkip` 2048 (ni air ni nuages sur la surface) **−22,05 ms de GPU p50 au parking**, −2,35 en finale
  (`tc-amp`) — le temps est réel, pas un chevauchement. Cause : l'œil au parking est à **33 m au-dessus de la mer, soit +0,9 m au-dessus
  de l'ellipsoïde** (géoïde −32,3 m à SFO, le tablier à −29,5 m ellipsoïdal) ; les colonnes de la table aérienne (`aerial`, C10)
  s'arrêtaient à la sphère h = 0 — atteinte à 0,9 m / sin(θ) quand le sol est à 30 m / sin(θ) : `apCovers` (une colonne finie avant la
  moitié de la distance lue) refusait la table et **chaque pixel du sol marchait son air (`earthAir`)**. En finale, l'œil à +42 m
  ellipsoïdal, le rapport 0,57 passait de justesse. **Corrigé** : la colonne s'arrête au niveau de la mer sous la caméra moins 10 m
  (`geoidN`, EGM2008 ; plus bas que le sol, elle est seulement plus longue) — partout où le géoïde est négatif (Californie −32 m, océan
  Indien −107 m), un œil bas n'y retombe plus.
- **L'A320 gréé seulement s'il est grand sur l'image** (`renderer.trafficRigShare` 0,06 : demi-longueur ≥ 6 % de la demi-hauteur, soit
  ~60 px de long sur une image de 1 000 px ; retombe simple sous 80 % de ce seuil, pas de bascule) : les trois A320 à 3,6 km (12 px de
  long) dessinés en avion simple (11 686 triangles, train cuit, livrée) au lieu de l'A320 gréé (106 261) — en finale 526 562 → 242 837
  triangles.
- **Les niveaux de détail du trafic** (`src/ship-lod.ts`, meshoptimizer 1.3.0 déjà en dépendance : par matériau et par pièce mobile —
  jambe de train, nœud du gréement —, bords verrouillés, erreurs 4 / 16 / 64 / 256 / 1 024 cm, un niveau gardé s'il retire ¼ des
  triangles ; faits dans le worker CPU, `system/cpu-worker.ts` job `lod`, 18–175 ms par maillage sur ce Mac) ; chaque instance dessinée au
  plus grossier dont l'erreur reste sous **0,5 px** là où elle est (`ship.lodPx`) — la même image. A320 simple 11 686 → 6 338 / 3 628 /
  1 267 / 766 / 424 ; CRJ 11 506 → 7 268 / 4 642 / 1 830 ; porte-conteneurs 53 466 → 35 208 / 17 205 ; **A320 gréé 107 449 → 66 153
  (4 cm) / 15 468 / 3 915 / 2 335** (son verre après ses triangles opaques). En finale 242 837 → 154 600 triangles (avant l'A320 gréé).
- **Leviers, A/B dans la page** (off on on off off on, puis captures off / on / off comparées ; `20261125-044408-tc-levers`, l'air déjà
  corrigé) — GPU p50 off → on, écart d'image moyen off/on contre A/A (0–255) :

  | Levier | finale | parking |
  |---|---|---|
  | A320 gréé selon sa taille (`trafficRigShare` 0 → 0,06) | 76,5 → 71,8 · 3,34 / 2,59 | 58,1 → 58,2 · 1,16 / 1,09 |
  | niveaux de détail (sans l'A320 gréé ; `lodPx` 0 → 0,5) | 73,5 → 71,8 · 3,29 / 3,26 | 59,4 → 59,5 · 1,54 / 1,72 |
  | les deux (+ l'essai retiré de la profondeur) | 81,8 → 72,0 (médianes 74,7 → 71,6) · 3,02 / 2,86 | 58,9 → 57,6 · 1,34 / 1,30 |

  Les écarts d'image off/on restent dans l'A/A (la mer qui bouge, l'avion en finale) : aucune perte visible.
- **Le lot tel que livré** (l'arbre de la branche contre 11893cd4 — `scripts/ab-commit.ts` + `ab-e2e.ts`, `AB_TREE_A`, A B B A,
  `20261125-050752-tc-ab4`, kerr-mini) — moyennes des deux côtés, ms :

  | Moment | GPU p50 | GPU p50 par tour (A / B) | GPU p50 p95 | `earth lite: finishing` | `earth water: finishing` | triangles dessinés |
  |---|---:|---|---:|---:|---:|---:|
  | courte finale | 79,6 → **70,9** (−8,7) | 82,3, 76,8 / 73,7, 68,1 | 114,7 → 101,7 | 1,62 → 0,43 | 5,19 → 3,25 | 526 562 → 113 552 |
  | parking G | 79,8 → **54,8** (−25,0) | 80,9, 78,7 / 54,5, 55,1 | 115,4 → 85,9 | 23,07 → 1,66 | — | 569 946 → 260 859 |

  Captures (même vue, A1 contre B2) : `docs/progress/perf-trafic-2026-11-25/finale-avant.jpg` / `finale-apres.jpg`,
  `parking-avant.jpg` / `parking-apres.jpg` — la même image ; écarts ×4 des leviers contre leur A/A : `*-leviers-ecart-x4.jpg`,
  `*-leviers-aa-x4.jpg`. La part de chaque correctif dans ces −8,7 / −25 ms se lit au-dessus (l'air : ~−22 ms au parking, la coupe
  `noair` ; en finale l'eau finie −1,9 ms aussi, ses colonnes au ras de la mer) ; les leviers de dessin, au bruit dans l'image entière,
  se lisent en passe amplifiée (`20261125-051955-tc-lodamp`, `lodamp`, l'A320 loin déjà simple) — `ship: shading (MSAA)` Δ/6 :

  | `lodPx` | finale | parking |
  |---|---:|---:|
  | 0 (maillages entiers) | 6,93 | 7,33 |
  | **0,5 (le lot)** | **6,61** | **4,99** |
  | 4 (essai : l'A320 proche à son niveau 63 cm, visible) | 5,04 | 3,70 |
  | 0,5 en gris plat (géométrie, MSAA seuls) | 2,37 | 1,99 |

  Avant le lot la même passe valait 9,45 (finale) et 7,06 (parking) ms (`tc-amp`).
- **La table aérienne ailleurs qu'à SFO — l'image** (ce Mac, M1 Max, 25 nov. 2026, après la fusion : `paris-routes-cost` `PRC_VIEWS=rivoli-dry`,
  `ab-commit.ts 3a7228a6` — main avant le lot — contre l'arbre, A B B A) : rue de Rivoli, écart moyen A ↔ B 0,13 / 0,35 contre A/A
  0,34 et B/B 0,17 (0–255) — **la même image** (`docs/progress/perf-trafic-2026-11-25/rivoli-table-aerienne-planche.jpg`). Le temps GPU
  de ce Mac (partagé avec d'autres e2e pendant la course) n'est pas retenu : B +1,4 à +2,2 ms sur toutes les passes à la fois (y compris
  des noyaux que le lot ne touche pas, `trace`, `trace (discs)`), à reprendre sur kerr-mini — **non mesuré** là.
- **Reste** : la passe d'ombrage vaut encore 5–6,6 ms par image, dont **3–4,2 ms d'ombrage de pixels** (au-dessus du gris plat) —
  surtout l'A320 gréé proche (88–155 px ; son niveau 4 cm garde 62 % de ses triangles, plus grossier il faudrait ses pièces soudées) : le shader unique de l'appareil (`fs`,
  37 textures, toutes les branches de tous les engins) paie ses registres partout ; un `fs` propre aux avions de ligne (comme `HULL_JET`
  pour le F-35) est le levier suivant. Les ombres des avions garés au sol (seconde moitié de la carte) paraissent étirées et floues
  (captures `parking-*.jpg`) — non examinées ici. `ship: motion` (0,6–1 ms) redessine tous les maillages ; la boîte de la passe couvre
  toute l'image dès que le trafic s'étale (effacement et résolution MSAA plein écran) — non mesurés séparément.
- **Le poste de pilotage de l'A320 — son propre programme et ses seuls triangles dans le champ** (24 déc. 2026, ce Mac M1 Max, sonde jetable,
  Nice, « Jeu », 1080 × 701, passages alternés dans la même page). Il passait par le `fs` commun à tous les appareils : `ship: shading (MSAA)` y valait
  11,9 ms à pleine horloge, contre 2,3 dans le F-35. Trois changements, à image égale :
  1. **Son pipeline** (`ship.ts` `families` « deck », « ship: A320 flight deck » : `deckVs` + `fs`, constantes `HULL_JET` et `DECK`), compilé en arrière-plan quand le
     maillage du poste est là (**95 ms** à chaud) ; jusque-là, `shipJet`, qui donne la même image. Ses matériaux seuls (`deckMat`, le même texte que
     `fs`), l'ombre lue seulement sur les faces que la lumière principale atteint, ni tuyères ni feux (réservés à l'instance 0) ;
  2. l'éclairage intégral des panneaux (matériau 122) sorti de l'image dès les sommets quand il est éteint : chaque pixel était calculé puis jeté ;
  3. **`src/ship-cull.ts`** : vu de l'intérieur, la coque et le poste envoient les suites de 128 triangles que le champ contient (345 000 indices sur
     1 642 000, 122 tirages) à la profondeur, à la couleur et au masque du cockpit ; la carte d'ombre garde tout. Le F-35 aussi, sans gain mesurable.

  | M1 Max | avant | programme propre | tri seul | les deux |
  |---|---|---|---|---|
  | passe, pleine horloge | 11,94 ms | 1,87 | 11,50 | **1,43** |
  | image, pleine horloge | 23,2 ms | 13,3 | 22,8 | **12,9** |
  | en vol, Mac chaud, limite 60 (9 passages) | 23,7 images/s | — | — | **38,3** |

  **Image** : les deux dessins de la même image comparés valeur à valeur, de jour, de nuit et sous quatre angles : écart ≤ 0,0001 (deux dessins de
  l'ancien : jusqu'à 0,098, le tramage et les ombres d'un appel à l'autre) ; témoin (un tiers des suites retirées) vu partout. Le F-35 : au bit près.
  Leviers de mesure : `ship.debugSkip` « deck-lean », « ship-cull » ; `ship.lastCull`. Non mesuré : kerr-mini, RTX 4060.
- **La navette spatiale — son programme** (25 déc. 2026, branche `feat/navette`, coût **non mesuré**). `ship.ts` `families` « shuttle »,
  « ship: Space Shuttle » : `vs` + `fs`, constante `HULL_SHUTTLE`, matériaux 140–149 (`shuttleMat`) ; compilé en arrière-plan à l'arrivée du
  maillage (`assets/shuttle/orbiter.bin`, 101 067 triangles depuis le 26 déc. (106 803 avant : les tubes n'enflent plus au lissage), niveaux de détail et élagage comme l'A320), chargé seulement quand la navette est
  là. Ses cartes (`shuttle-{albedo,normal}-{0,1,2}.ktx2`, trois couches chacune, un niveau de moins avec `lightCraftMaps`) prennent les bindings 27 et 28 de l'A320 dans son
  propre bind group. **Hubble et son berceau** (26 déc., N11) : `assets/shuttle/hubble.bin`, deux maillages (`hubble`, `hubble-berth`, 61 448 triangles à eux deux),
  chargés quand le bras les porte, dessinés par `renderer.combatOthers` (`controller/arm.ts` `armShips`) avec ce même programme et ces mêmes cartes (couche 2) ;
  matériaux 148 (la feuille d'argent) et 149 (les cellules solaires). Aucune passe nouvelle. Pièces mobiles : `renderer.shuttlePose` (`src/shuttle/pose.ts`), maintenues par `renderer.shuttleForce` pour un test.
- **La coque de l'A320 et celle du F-35 — leurs seuls matériaux** (24 déc. 2026, ce Mac M1 Max, sondes jetables, « Jeu », 1080 × 701). Le programme du F-35
  (`HULL_JET`) portait encore les matériaux de tous les appareils ; l'A320 vu de dehors, et ceux du trafic, passaient par le `fs` commun.
  `ship.wgsl` : `jetMat` (30–37) et `a320Mat` (100–114), le même texte pour le programme commun et pour les programmes propres ; `HULL_JET` ne garde que
  `jetMat`, un nouveau `HULL_A320` que `a320Mat` (salissures gardées, pas de tôles). L'ombre n'y est lue que sur les faces que la lumière principale atteint.
  `ship.ts` : `families` (« deck », « a320 »), le nom du programme sur le maillage et ses niveaux de détail, compilé en arrière-plan à l'arrivée du maillage
  (**« ship: A320 » : 62 ms** à chaud) ; jusque-là, le programme commun, qui donne la même image.

  | M1 Max, image à l'horloge du GPU | ancien texte | nouveau |
  |---|---|---|
  | F-35, de derrière | 16,7 ms | **13,7** |
  | A320, de derrière, posé sur la piste | 17,6 | **16,3** |
  | A320, de côté | 16,0 | **15,0** |
  | San Francisco, A320 garés | 15,4 | 15,0 |
  | San Francisco, finale | 28,0 | 27,7 (dans le bruit) |
  | F-35, au poste | 14,1 | 13,9 (dans le bruit) |
  | A320, au poste | 11,9 | 12,0 (inchangé) |

  Recoupement par une autre sonde (l'image avec et sans la coque) : le F-35 de derrière coûtait 1,9 ms au-dessus de l'image sans coque avant, rien de mesurable après :
  retenir **2 à 3 ms**. **Image** : les deux textes dessinent la même image, comparée valeur à valeur dans neuf vues (F-35 aussi par le programme commun, Ranger, Lander,
  trafic à livrée) : écart ≤ 0,0009 ; témoin (rugosité faussée de 1 %) vu dans les vues du F-35, de l'A320 et du trafic, pas dans celles du Ranger et du Lander,
  dont il ne touche pas les matériaux. Leviers : `ship.debugSkip` « a320-lean », « deck-lean ». Non mesuré : en vol à chaud, kerr-mini, RTX 4060.
### Routes, ombres, arbres, sillages — défauts de la campagne e2e 2 (25 novembre 2026, branche de l'agent, `c02620c0`, `a1f3b0c8`)

- **`scenerySurface` (tous les noyaux Terre) → `sceneryStrip`** (nouvelle petite fonction) : la bande d'une ligne. Les
  morceaux de route gardent leurs bouts en demi-disque (ils se raccordent) ; la peinture d'un carrefour (genre 5 : zèbre,
  lignes d'arrêt et de cédez-le-passage) est coupée droit à ses bouts — plus de « pilule » zébrée. **Clé de rang** : une
  chaussée passe avant tout trottoir (`64 + cr − d` sous la bordure, `size.x − d` au-delà) — un trottoir élargi ne couvre
  jamais l'embouchure d'une rue transversale ; entre chaussées, l'axe le plus proche gagne toujours (règle de `ffbecf26`).
- **Données (worker du décor, hors image) — `pavement-reach.ts`** : chaque route de cellule bordée d'une ville, entre deux
  rangs de bâtiments, est élargie jusqu'au rang le plus proche (de chaque côté la médiane, sur ses points, du bord d'emprise
  le plus proche en travers — celles de la scène et des cellules de maillage —, au plus 8 m au-delà de la bordure ; des
  bâtiments d'un seul côté — un square, un parc, un quai — : 2,5 m de plus au plus vers eux, la pelouse d'en face gardée) : plus d'herbe ni de photographie
  entre trottoir et mur. `earthScenery.stats().pavementsWidened` : scène de la rue de Paris (kerr-mini), 15 751 des 58 827
  routes de cellule avec la règle finale (`2cd9386f`) ; 15 844 avec la première (`c02620c0`), 6 000 avec les deux rangs seuls
  (`a1f3b0c8`) — périmés.
- **`shadeLite`/`shadeWater` → `liteSun` (`a1f3b0c8`)** : les ombres du relief (cascades, horizons), les ombres de contact,
  la carte d'ombre du décor et l'ombre de l'appareil étaient conditionnées par la normale reçue — pour le sol celle de l'image
  de profondeur (`rasterNormal`, les distances des voisins) ; sur les marches du relief du levé (bords de ses mailles d'un
  mètre, en courbes de niveau) elle se détourne du Soleil : ombres sautées, sol éclairé par la normale lisse — **les fines
  lignes claires courbes des rues de Paris**. Le sol est désormais conditionné (et son point d'ombre relevé) par la verticale,
  un maillage par sa propre normale. Observé sur kerr-mini : la vue de débogage des ombres (`liteSkip` 8192) sans ses lignes
  (`docs/progress/routes-defauts-2026-11-25/rue-paris-ombres-*.jpg`). Coût : quelques lectures de la carte de plus sur les
  sols tournés du Soleil, **non mesuré seul**. **Tout le lot sur la rue de Paris sous la pluie** (`bridges -t "wet asphalt"`,
  kerr-mini, une passe chacun, `18a6e4dd` puis `2cd9386f` lancés l'un après l'autre le 25 nov. vers 03 h 40 UTC) : GPU p50
  70,0 → 68,1 ms, p95 73,2 → 73,3 ms ; une paire plus tôt (00 h 15) : 60,8 → 59,8 ms (sans la règle finale des trottoirs) —
  **pas de surcoût visible, aucun gain revendiqué** (une passe, la machine pas dans le même état d'une paire à l'autre).
- **`shadeLite` (`liteMaterial`)** : un trottoir (route bordée, au-delà de sa bordure) posé de niveau — sa normale à 80 %
  vers la verticale : les bosses d'un mètre du relief contre les murs hors de sa lumière (la géométrie du relief reste).
- **`shadeLite` → `sceneryTreeLite`, `shade`/`main` → `worldScenery`** : l'arbre que le raster a dessiné est testé relevé
  (R4b) à **sa propre distance** (`forestCandidateStart`), plus à celle du sol derrière lui — kilomètres sous l'horizontale
  sur une hauteur : arbres testés jusqu'à Λ(portée) trop bas (Λ(4,6 km) ≈ 0,28 m, relevé `sceneryLiftNow` lu sur le mont Faron) —
  incohérence corrigée ; **elle n'était pas la cause du trait pâle du mont Faron**, qui reste (il suit pourtant le relèvement :
  `liftOn` faux l'efface ; e2e `faron-tree-streak`, PROBLEMES).
- **`shadeWater`/`shadeWaterOpen`/`shade` → `seaWake` → `kelvinSlope`** (nouvelle petite fonction) : les vagues de Kelvin
  par leur cambrure selon le nombre de Froude (plus de hauteur ∝ longueur de coque : pentes jusqu'à 1,8 derrière un
  chalutier à 2 m/s — les anneaux concentriques), transversales faibles et lissées sur le sillage turbulent, divergentes
  fortes sur les cuspides à 19,5°, crêtes brisées par le bruit de la mer (une lecture partagée avec l'écume), trains non
  résolus dans la variance des pentes, somme bornée à ak 0,4 ; plus d'`atan`/`cos`/`sin` par train ; le remous de l'hélice
  et la bande lisse aux basses vitesses.
- **Tailles inlinées** (`wgsl-inline-size.ts`, earth-raster, `18a6e4dd` → `a1f3b0c8`) : `shadeLite` 7 919 → 7 966, `shade`
  27 076 → 27 109, `shadeWater` 5 608 → 5 622, `shadeWaterOpen` 4 902 → 4 916, `shadeLiteLight` 2 478 → 2 479, `main`
  42 448 → 42 471, `env` 58 874 → 58 943. `check-wgsl` passé (ce Mac, et kerr-mini pour `c02620c0`).
- **Coût GPU des sillages** (ce Mac, M1 Max, e2e `ship-wake`, une passe de chaque côté, GPU p50 avec puis sans
  `renderer.seaWakes`, trois fois en alternance, médianes) : vue arrière haute du Ford 1,0 → 0,7 ms, vue de travers basse
  0,5 → 0,2 ms — **dans le bruit d'une seule passe**, aucun gain revendiqué ; à 76 m du chalutier (`traffic-free-camera`) :
  −0,1 puis +0,8 ms selon les passes (vue en direct, bruitée). Coût GPU des autres changements **non mesuré**.

### PONT-ROUTES — revue H : l'eau sous le niveau des pistes (25 novembre 2026, branche de l'agent)

- **Le relief nivelé par les pistes** (`9cf0849a` ; `game/runway-grade.ts` `gradeAt`/`levelOver`, et son jumeau WGSL `runwayGrade`/`runwayLevelOver`,
  lus par `earthHeightExactG`, `earthHeightStepG`, l'eau du raster — `liteWater`, son `lvl` — et le sol tracé — `earthGround`) : hors de
  la bande revêtue d'une piste réelle (au-delà de ses extrémités ou de ses côtés, fondu sur 30 m — `Grade.past`, `RWY_PAST`), le niveau
  ne relève plus que la terre des données (0 … 0,3 m au-dessus de la mer et plus) ; l'eau garde son niveau et reste de l'eau. Le
  contact (`terrain.ts earthHeightSampler`) et les pieds du décor (`scenery-worker.ts`) suivent la même règle. Aucune passe, aucune
  ressource ; une sélection de plus par appel de `runwayGrade`. Coût non mesuré (attendu nul).
- **Vérifié sur kerr-mini aux aéroports en bord d'eau** (25 nov. 2026, 21:20–21:28 UTC, `waterfront-runways.e2e` — le test de main contre
  le serveur de `18a6e4dd` puis de main `8355e189`, une course chacun ; `remote-results/20261125-211951-waterfront-ab`) : LaGuardia,
  Boston Logan, Nice, Hong Kong, 12 pistes mesurées deux fois. **Sol au-dessus de la mer** (`sys.groundAt` − géoïde) : chaque bande à son
  niveau, à 0,00 m près des deux côtés ; sur l'axe au-delà des bouts, là où les données ont l'eau, avant → après : LaGuardia 04/22 au-delà
  de 22 4,0 → **0** (50 à 300 m), 13 avant le seuil 2,0 → **0** ; Boston 14/32, 4R/22L, 9/27, 15R/33L 1,2–4,6 → **0** de 150 à 600 m ;
  Nice 04L/04R au-delà de 22R/22L 3,0–3,6 → **0** dès 150–300 m ; à côté (150–300 m du bord) l'eau revenue à 0 où l'ancien niveau la
  relevait (Boston 14/32 droite 4,0 → 0 ; LaGuardia 13/31 gauche 3,5 → 0) ; la terre des données gardée (Boston 4R au-delà 4,8 / 2,7,
  LaGuardia 04 avant le seuil 6,9 / 7,3, Nice côté ville 3,0–4,1). **Image** : à LaGuardia, Boston et Nice, les plaques sombres sur l'eau
  au-delà des bouts et le long des pistes (le sol relevé vu sous l'eau) ont disparu ; l'eau reste de l'eau, le remblai et la piste à leur
  niveau (`docs/progress/pistes-bord-de-mer-2026-11-25/{lga,bos,nce,hkg}-{approche,ensemble}-avant-apres.jpg`). Hong Kong identique des
  deux côtés — ses pistes mesurées à 0–1 m (PROBLEMES). Nice : des stries régulières sur la baie à l'ouest de l'aéroport après, pas avant
  (PROBLEMES, cause non établie). Coût GPU du correctif toujours **non mesuré** séparément (dans le total de la journée).

### PONT-ROUTES — revue G : la bande de Cheviré (les chutes sur le sursol), la surface de la mer dessinée sur la Seine (25 novembre 2026, branche de l'agent)

- **Préparation du relief (hors image, worker de décodage ; `06a919ed`)** : à la seconde passe d'une tuile nationale (le sursol des silhouettes
  lointaines, I6), sur z 12–13 (`OVER_WATER_Z0` = `ROAD_Z0`), le sursol est effacé sur l'eau intérieure (`tile-decode.ts` op `flatten`
  avec `level: false` — le sol déjà aplani à la première passe —, `water-flatten.ts clearOverWater`) : la tuile OpenFreeMap déjà
  demandée pour les niveaux de rues, aucune requête nouvelle. Le tablier d'un pont n'est plus un barrage de relief sur le fleuve.
- **`earth water (raster)` (C19, `shadeWater`)** : les chutes de l'eau intérieure cherchent l'eau au-dessus et au-dessous de la pente à
  `2·ds` (50 m) au lieu de 12 m. Deux lectures de `sceneryWaterAt` comme avant, seulement où la pente est raide ; coût non mesuré.
- Vérifié en image seulement (ce Mac M1 Max, PROBLEMES « L'eau sous Cheviré ») ; aucune passe ajoutée ni retirée.
- **`sea surface` (C18b) n'est plus dessinée loin de toute mer** (`renderer.ts seaFftParams`, `46af54ad`) : les paramètres des vagues de l'image
  (`seaFftLast`, que lit `encodeSeaSurface`) n'étaient gardés qu'au bout du calcul ; quand la FFT s'arrête — mer non vue depuis
  `SEA_UNSEEN_FRAMES`, ou `seaFft` coupé — le retour anticipé laissait ceux de la dernière mer vue (celle du titre, au démarrage) : la
  surface de la mer redessinée sur Paris toute la session, vagues figées. Désormais chaque image garde les siens (zéros : rien dessiné).
  **Mesuré** (ce Mac M1 Max, 25 nov., vue de Grenelle, GPU par image `lastGpuMs` sur 90 images, profileur coupé, `seaSurfaceOn`
  allumé/coupé en A B B A A B) : avant, on 20,6 / 20,6 / 20,4 ms, off 20,4 / 20,3 / 20,5 ms (p50) — **son coût réel ≈ 0,1 ms, dans le
  bruit** (A/A ±0,2 ms) ; les **10,33–11,19 ms** que le profileur lui donnait étaient le chevauchement des passes de rendu sur Apple
  (§8.3 ; `display` 16–17 ms de même), pas un coût. Après : `drawn` false, `seaFftLast[0]` 0, plus de libellé `sea surface` dans le
  profileur ; GPU p50 20,1–20,8 ms dans les deux positions (bruit). Cohérent avec kerr-mini (24 nov., Paris, −0,2 / −0,45 ms par
  ablation).

### PONT-ROUTES — revue F : aires de ponts sous un tablier, le plafond des reflets de la Seine (25 novembre 2026, branche de l'agent)

- **Worker du décor (hors image)** : une aire de pont d'OpenStreetMap (`bridgeAreas`, une dalle) n'est plus dessinée quand un tablier
  déjà construit couvre une partie de son intérieur (`bridge-structures.ts areaUnderDeck` : centre, contour, 7 × 7 dans le contour).
  (Essayé contre la « bande claire » de Cheviré : elle reste — PROBLEMES.)
- **Mesuré** (ce Mac M1 Max, 25 nov., profileur GPU allumé — surcoût et chevauchements d'Apple : ordres de grandeur), vue de Grenelle :
  `sea surface` 10,33 ms (!) (**périmé, revue G** : un chevauchement du profileur, son coût réel ≈ 0,1 ms ; et elle était dessinée là
  par erreur), `earth lite (raster)` 5,77, `earth water (raster)` 2,46, `earth lite: light` 2,03, `trace` 1,37,
  `earth water: finishing` 0,38 ms. Le reflet des bâtiments proches par le
  repli tracé (option (a) de PROBLEMES) chiffré hors de portée sans index par cellule : non fait.

### Éclipse — la lumière renvoyée sur les murs (15 décembre 2026 UTC)

- Pendant une éclipse totale, les immeubles brillaient en orange : la lumière que le sol renvoie sur une face (`bounce`) prenait le
  plein Soleil (`Esun` sans `sunSeen`), le sol lui-même l'éclipse. `liteSun` ne multiplie plus par `sunSeen` : ses appelants le font
  dans `Esun` (`shadeLite`/`shadeLiteLight` — le `bounce` le lit aussi — et l'eau, `shadeWater*`) ; le voile des nuages garde
  `EsunAir × skySeen`. Le sol tracé (`earthGround`) partage `eclipseSun` entre sa lumière directe et son `bounce` ; `windsockShade`
  (arbres, manches, bâtiments tracés) prend `sunSeen` et le ciel de l'éclipse (`skySeen`), comme le sol.
- Tailles inlinées (`wgsl-inline-size.ts`, `a3de55907` → ce lot) : `main` +0,4 à +1,0 % selon le profil (earth-raster 43 527 →
  43 972), `env` +0,6 à +0,9 %, `shade` 27 155 → 27 304 ; les deux sites de `windsockShade` copient `sunSeen` et `skySeen`.
  Coût et compilation non mesurés.
- Mesuré (e2e `eclipse-buildings`, ce Mac, Burgos 18:29 UTC) : murs ÷ ciel 5,3 → 0,40 ; IL 22,87 → 24,41 (l'œil s'ouvre sur
  la scène redevenue sombre) ; témoin `liteSkip` 4096 : 20,6.
- `tests/kernel-budget.json` : `shadeStars` 1 000 → 3 000 (la croissance du lot du ciel, C16 — le test échouait depuis `8ec7aa107`).

### Paris — relief et rues en parallèle (14 décembre 2026 UTC)

- Au premier chargement raster, la vue lance la préparation des rues proches dans le pool existant avant la disponibilité du décor. En mode cache seul, aucune cellule ne devient résidente. StreetFar reprend les travaux en cours et relit les cellules déjà préparées. Sa portée reste de 12 km. Le carré proche de ±2,5 km vient de `nearRoadCells`, commun au planificateur et au worker, avec continuité à l’antiméridien.
- Les deux workers de rues traitent des parents z14 distincts. Chacun prépare les quatre enfants z15 en parallèle, réutilise la même réponse BD TOPO par enfant pour les bâtiments et les routes et attend la fin des écritures avant publication. Même réemploi local pour maillages et forêt. Cache de rues v6, enveloppes, budgets fournisseurs et formats GPU conservés.
- Le worker de décor complet prend les cellules après la disponibilité du levé de terrain, nécessaire aussi aux ponts et aux arbres. La phase cumulative `street snapshot` précède la lecture par six dans Cache Storage, en ordre stable. Ainsi les poteaux de caténaire ont une altitude dès la première scène complète. Une arrivée pendant la construction reste éligible à une révision si la scène publiée en a toujours besoin.
- Relief et imagerie transfèrent au worker de décodage la copie privée des octets OpenMapTiles. Masques de routes, eau douce, mer et ponts partagent les couches lues à la demande par identité du tampon. Une nouvelle réponse a ses propres couches. La durée de vie du cache faible suit celle des octets.

2026-12-14 UTC · M1 Max · 9bc13ecb8 et modifications locales · E2E local `ville-charge`, JSON `remote-results/ville/{baseline9,quad,control,final}/paris.json` (ordre référence, modifié, référence, modifié). Paris 48,85970° N, 2,30007° E à 23 m sol, raster high portée 2, 1 600 × 1 000, cache disque du labo. Mesuré, stabilisation en 42,631 / 51,32 / 81,808 / 64,098 s, révisions de rues 1 / 0 / 2 / 0. Départ avant le premier placement, deux placements, attente du relief, de l’ortho, de la surface, des maillages proches, des compilations, du décor et de ses 49 cellules de rues, exposition et 3,5 s stables. La couche lointaine reste progressive. Variabilité élevée, aucune extrapolation au réseau froid. Mesuré, temps GPU p50 de 19,8 / 20,5 / 21,6 / 24,7 ms et p95 de 21,2 / 32,2 / 29 / 33,8 ms (90 lectures lastGpuMs après stabilisation, pas une mesure de présentation soutenue). 74 valeurs positives au dernier essai.

### Préparation du décor urbain (14 décembre 2026 UTC)

Le worker démarre les infrastructures Overture avec la couverture du sol. Six lectures au plus, restitution dans l’ordre des tuiles. Le cache LRU par archive et coordonnées conserve uniquement dimensions et géométrie utiles en coordonnées source (65 536 unités, au moins 256 par tuile). Les masques et projections sont recalculés. Pour le relief IGN, seule une copie privée déjà en mémoire évite le limiteur. Un défaut de cache conserve le budget réseau. Les phases cumulées isolent désormais rues, jonctions, disponibilité du relief, tabliers, index, lampadaires et trottoirs. Le temps des tabliers peut inclure l’attente du relief.

Paris M1 Max, 14 décembre UTC, fcaf972dc + essai intermédiaire `remote-results/ville/early2/paris.json` — premier décor complet à 31,6 s puis révision des rues à 65 s. Mesure antérieure au raccourci IGN et au cache compact. A/B final à refaire à cellules identiques.

### Terre raster — hydrographie IGN et teintes des bâtiments lointains (14 décembre 2026 UTC)

- En France métropolitaine, relevé IGN activé, les axes OpenFreeMap de rivière et ruisseau sans largeur exploitable reçoivent la classe du tronçon BD TOPO de surface le plus proche. La géométrie des polygones reste inchangée. Le rapprochement se fait au milieu du segment, à 4 m sans nom et jusqu’à 64 m à nom concordant pour les divergences locales de tracé. Noms différents exclus. Estimations dans la classe 0–5 m, 3 m ou 1,5 m si intermittent. Classe 5–15 m, 10 m au maximum, sans élargir le gabarit de la ligne. Les aqueducs gardent leur largeur. Pas de simulation du débit saisonnier.
- Même URL WFS par carré z12 pour la scène z14, le masque lointain z12–13 et le nivellement des lits, y compris à la reprise des rues. `bdtopo.ts` indexe les segments par cases de 64 m. Les workers partagent leurs requêtes en cours dans chaque instance (24 secteurs, 10 min, délai de reprise de 30 s après échec). Cache persistant des tuiles et zones, budget Géoplateforme à débit limité. Au plus 1 000 tronçons par réponse, délai 4,5 s par requête, retour aux largeurs de classe OpenFreeMap sans correspondance. Les zones antérieures nécessitent une actualisation pour inclure ces URL.
- C6b, `scenery-raster.ts:farMat` lit l’octet bas du hachage d’identité de la source (mot 9 de l’enregistrement existant) pour la variation de couleur, indépendant du recyclage des emplacements. Le coloriage SIG reste prioritaire. `liteMaterial` applique la teinte propre à la façade lointaine sans la modulation par carrés de 25 m. Aucune passe, texture, géométrie ou liaison supplémentaire.

### Façades à hauteur de rue et souches de cheminée (19 décembre 2026 UTC)

- C17 et chemin tracé, `trace.wgsl`. `rasterBuilding` et `worldScenery` passent à `buildingLook` la direction dans le
  repère local de la feuille. La vitre est simulée à 14,5 cm du mur, la porte à 22 cm, les rideaux 26 cm derrière la vitre.
  Le décalage selon la vue est borné en incidence rasante et s'efface entre 3,5 et 10,5 cm par pixel. Les embrasures,
  ouvrants, panneaux et poignées, le grain des enduits, les devantures et les garde-corps sont procéduraux. Le reflet
  est teinté selon la direction, sans image des immeubles opposés. Les stores, rideaux et barreaux atténuent la lumière.
- Les souches (`stacksOf`, forme 5) ont une couronne, des traces de suie et des ouvertures simulées sur le dessus,
  sans projection de la photo aérienne. Volume et implantation inchangés. Leurs positions sont estimées, pas relevées.
  Aucune nouvelle passe, ressource ou clé. Pas de modification des contacts, de la silhouette ou des ombres portées.
  L'annexe donne les tailles statiques, le coût GPU de ces détails reste à mesurer.
- M1 Max, edebc0209 avec modifications locales, 19 décembre UTC. Sonde locale `zz-rue19`, captures comparées
  `remote-results/rue19/{avant,apres}/{paris,paris-est,paris-ouest,etampes}.png`, 1 600 × 1 000, 1,65 m AGL, raster 1,
  caméra SIG replacée après chargement, ciel clair le 10 juillet à 13 h UTC. `apres.log` signale encore la compilation
  des rayons du sol à +90 s sur la première vue, terminée à +105 s. Ce relevé de progression inclut le chargement du
  décor et du relief, sans mesure isolée du compilateur ni comparaison de performance.

### Passages sous les bâtiments, trouvés depuis les tunnels OSM (19 décembre 2026 UTC)

- Remplace la correction locale de Pomier ci-dessous (`buildingPassages`, `passageRevision`, clé `3p2` : retirés).
  `building-passages.ts` lit les lignes `transportation` à `brunnel` « tunnel » d'OpenMapTiles (OpenFreeMap z 14 ;
  tunnel=yes et tunnel=building_passage confondus par le schéma). Une ligne est un passage si elle mesure au plus 120 m,
  si au moins la moitié de sa longueur est sous des emprises, et si ses deux bouts sont dehors (2,5 m de tolérance).
  Le couloir est la ligne élargie de la largeur de sa classe, prolongée de 3 m. Chaque emprise que le couloir non
  prolongé touche sur 1 m² est coupée par le couloir prolongé (`polygon-clipping` 0.15.7, MIT). Hors du couloir,
  la partie reste au sol. Les parties dans le couloir sont fusionnées en **une** pièce surélevée, donnée au bâtiment le
  plus au-dessus de la route : un pied, un plafond continu. La hauteur libre de la classe (route 4,5 m, chemin 3 m,
  voie ferrée 5,5 m) est **estimée**. Elle est bornée à la hauteur des murs moins 2,5 m, et le passage est refusé
  sous 2,2 m. `covered=yes` et `maxheight` ne sont pas dans OpenMapTiles.
- Cellules de maillage (C6b, `mesh-prep.ts`, BD TOPO et Overture) : `cell-worker.ts` lit en plus la tuile
  OpenFreeMap z 14 au-dessus de la cellule (Service Worker, copie de zone). Le drapeau `MeshCellFlag.Passages` (4) et
  la recette `MESH_RECIPE` 4 (5 depuis le creux, ci-dessous) font refaire toutes les cellules une fois. Si la tuile ne vient pas, la cellule est faite
  sans passages et n'est pas gardée. Scène proche (C6e, `scenery-worker.ts`, sans cellules) : même découpe sur les
  bâtiments dessinés, à partir des tuiles OpenMapTiles qu'elle lit déjà ; `stats().passages`. Coût CPU et attente de la
  tuile de plus non mesurés.
- Ombrage (`trace.wgsl`, `buildingLook` et l'éclairage raster) : une sous-face (`normal.z < −0,99`) porte des solives
  de chêne tous les 0,6 m en travers du grand côté de sa pièce, sur un enduit à la chaux taché. Le pied d'un mur aveugle,
  jusqu'à ~5 m, montre des moellons sous un enduit tombé par plaques, avec une bande d'humidité et des éclaboussures.
  Le rebond du sol sur une face d'un bâtiment tournée vers le bas est pondéré par son occlusion (`bldAO`) : le plafond
  prenait le vert-or ensoleillé moyen de la région. 108/108 shaders compilent. Coût GPU **non mesuré** : le compteur de
  l'e2e est passé de ~43 à ~34 images/s au fil des captures, mais il est resté à 34 avec la maçonnerie coupée, sous
  pression thermique « Heavy » (GPU à 36 %). Ce n'est donc pas une mesure, et il n'y a pas d'A/B.
- **Passage entre deux emprises** (`gapPassage`, recette `MESH_RECIPE` 5, 19 déc. 18:15 UTC). Parfois la BD TOPO
  dessine les deux bâtiments que relie un passage, mais pas l'étage qui passe au-dessus. Exemple dans le Marais :
  [OSM 1217890173](https://www.openstreetmap.org/way/1217890173), `service`, `tunnel=building_passage`, sous aucune
  emprise IGN. Le tunnel reçoit alors un plafond si les conditions suivantes sont réunies :
  - il est au niveau du sol (`layer` ≥ 0) ;
  - il mesure 40 m au plus ;
  - aucune emprise ne le recouvre ;
  - sur au moins 60 % de sa longueur, un mur se trouve de chaque côté, à moins de la demi-largeur de sa classe
    plus 2,5 m (contrôle tous les 0,5 m).

  La pièce surélevée couvre le plus long tronçon encadré, en retrait de 0,2 m sur les façades voisines. Elle a la largeur
  du mur le plus éloigné et ne déborde sur aucune emprise. Elle appartient au bâtiment encadrant le plus proche, à sa
  hauteur libre. Les murs voisins ne sont pas coupés. Ce sont les tunnels refusés par `isPassage` qui restent ouverts au
  ciel.
- **Tunnels écartés.** `streetLevelTunnel` écarte les tunnels sous la rue : `layer` < −1, les métros, les quais, et
  le rail ou le transport en commun sous le sol. Dans le Marais, ce filtre retire 35 lignes de métro et de RER que la
  tuile découpe en morceaux courts. Une ligne à `layer` −1 reste un passage possible sous une emprise (c'est le cas de
  Pomier), mais jamais au-dessus d'un creux : les trottoirs `level=-1` et les trémies des Rives de Seine, vérifiés
  sur Overpass le 19 déc., ne reçoivent pas de plafond.
- **Résultats dans le Marais** (OpenFreeMap 14/8299/5636 et ses quatre cellules IGN du 19 déc.) :
  - 162 tunnels au niveau de la rue ;
  - 109 passages sous emprise ;
  - 2 passages entre deux emprises, tous deux `tunnel=building_passage` d'après Overpass : la voie de service
    ci-dessus et le Passage du Chantier (way 232175272) ;
  - aucun faux positif trouvé sur ces quatre cellules. Le reste de la France n'a pas été parcouru.
- Preuves : `tests/building-passages.test.ts` (couloir, plafond fusionné sur deux bâtiments, cour, négatifs : tunnel
  long, sous aucune emprise, fin dans le bâtiment, bâtiment trop bas) ; `tests/mesh-cells.test.ts` sur les tuiles figées
  IGN 15/16760/11885 et 15/16761/11885 et OpenFreeMap 14/8380/5942 : les 8 tunnels de la tuile z 14 sont tous
  `tunnel=building_passage` d'après Overpass le 19 déc., et tous ouverts sans aucune cellule nommée dans le code : 3
  dans la cellule de Pomier (Pomier et deux ruelles du vieux village), 5 dans sa voisine à l'est. (Correction du
  19 déc. 18:10 UTC : la première version disait ces cinq-là « sous aucune emprise IGN, sans plafond ». Ils étaient
  seulement hors de la cellule testée.) Le témoin négatif sans tunnels bloque l'axe. Dans Chrome (M1 Max, sonde locale `zz-contact19`), 101/101 positions libres à 1,80 m sur le
  relief chargé, gabarit de 12 m bloqué ; captures `remote-results/rue19/{auto,matiere5}/`.
  Les preuves du creux :
  - `building-passages.test.ts` vérifie le plafond posé et les flancs intacts. Il refuse le plafond dans cinq cas :
    `layer` −1, un seul côté bâti, longueur de plus de 40 m, une emprise sur la ligne, des murs trop bas ;
  - `mesh-cells.test.ts` utilise la cellule figée IGN 15/16599/11272 et les tunnels de la tuile z 14 en JSON. Sur
    5 points de l'axe, le passage est libre à hauteur de marcheur et bloqué à 4,7 m. Sans les tunnels, il est libre à
    4,7 m ;
  - dans Chrome (M1 Max, sonde `zz-marais19`, run `gap1`), 101/101 positions de l'axe sont libres à 1,80 m et
    couvertes à 12 m. Captures dans `remote-results/marais19/gap1/` (`rue`, `cour`, `plafond`).

  Le coût CPU de la découpe n'a pas été mesuré.

### Pomier, passage sous deux volumes cadastraux (19 décembre 2026 UTC) — remplacé par la section précédente

- C6b / C6e et contacts. `bdtopo.ts:buildingPassages` applique une correction locale sur la tuile 15/16760/11885.
  Les deux empreintes et leurs identifiants sont vérifiés ensemble. Si la géométrie source change, les empreintes
  d'origine restent en place. Axe de contrôle [OSM 907700993](https://www.openstreetmap.org/way/907700993)
  (© contributeurs OpenStreetMap), contours [IGN BD TOPO](https://data.geopf.fr/tms/1.0.0/BDTOPO/15/16760/11885.pbf).
  Les jambages sont dessinés localement, la hauteur de 4,5 m au-dessus du pied est **estimée**. La pente change
  le dégagement réel. Pas d'inférence automatique depuis les tunnels, aucun appel réseau supplémentaire.
- `mesh-prep.ts` et `scenery-worker.ts` reprennent la même découpe avant le calcul des murs mitoyens et des toits.
  La travée entière dépend du même pied pour éviter une marche au plafond. Rangs des bâtiments, format, shaders et
  passes conservés. `meshRecipe` et Studio demandent `3p2` pour cette cellule seule. Enveloppes lointaines inchangées.
  Test sur tuile figée dans `tests/mesh-cells.test.ts`. Coût non mesuré.

### Bâtiments proches, passages et façades (19 décembre 2026 UTC)

- C6b / C6e, scène et cellules proches. `buildingBottom` réserve la jupe aux murs au sol. Une partie surélevée
  (`min_height`, repli `min_floor` × 3,2 m ou `render_min_height` selon la source) commence à sa cote basse,
  contacts compris. `roof-mesh.ts` ferme son dessous par triangulation avec trous. Aucun plafond supplémentaire au sol.
  Au-delà de 256 sommets, `simplifyFootprint` tente d'abord 1 mm avant les tolérances historiques pour conserver
  les renfoncements et petites cours. Cette tolérance de calcul ne garantit pas la précision du relevé.
- Recette de préparation `r=3`, format v1 conservé, cellules antérieures à recalculer. Le w du premier plan vaut −1 pour
  une partie surélevée, 0 pour la jupe historique et +2 après chargement d'une cellule au sol. Aucun nouveau binding.
  Les boîtes de substitution restent approximatives. Le jeu ne déduit pas de passage d'une empreinte pleine sans cote basse.
- C17 et traceur, `trace.wgsl`. Sous-face ombrée sans photo de toiture, ni porte ni boutique en hauteur. Variations par
  pierre, joints des lames en bois, relief de corniche par normale et occlusion, traces sous les appuis. Stores et teintes
  d'éclairage déterministes par baie, partagés entre détail proche et émission filtrée. Ces finitions sont procédurales.
  Aucune passe ajoutée. Coût GPU non mesuré. Les tailles statiques sont régénérées en annexe.
- Tests `roofs` et `mesh-cells` sur cour, passage, contact et tuile Overture de Tarifa. Deux triangles de plafond à
  3,20 m sur la partie surélevée de cette tuile. Le test `buildings` à Paris force `nearCells=0` et utilise la BD TOPO.
  Il vérifie la scène historique, sans démontrer la vue sous un porche Overture.

### Bâtiments proches, façades et couvertures (14 décembre 2026 UTC)

- Dans `nearCellRecords`, au chargement en mémoire, le w réservé du premier plan de toiture reçoit le supplément de jupe (2 m pour les parties au sol, zéro pour les parties surélevées et la scène historique). Le pied visuel de `buildingLook` suit ainsi le rez-de-chaussée. Contacts, positions, cache disque et taille du bloc inchangés.
- `trace.wgsl`, matériau partagé du traceur et de C17. Motif stable lié à la peinture, joints décalés, vitrages, traverses, appuis, portes, volets et garde-corps procéduraux. Façades aveugles et cheminées exclues des ouvertures. Détails fins atténués entre 3,5 et 10,5 cm par pixel. Les toits proches utilisent leur propre matériau, avec retour progressif de la luminance de la photographie entre 5,5 et 22 cm par pixel. Suppression de bruits de gradient et du calcul des fenêtres lointaines à pleine couverture proche. Aucune passe, texture, géométrie ou liaison supplémentaire.
- M1 Max, b6e371123 modifié, 14 décembre UTC. `remote-results/facades/{avant,apres,paires}`, E2E locaux facades-proche et facades-paires, 1 600 × 1 000, trois cadrages fixes après chargement. Entre lancements, médianes de trois séries lastGpuMs en ms à Étampes 27,9 → 29,9, Étretat 26,7 → 31,2, Paris 34,1 → 35. Passes témoins variables. Dans une même page, alternance BAABABBA de shadeLite (A ancien matériau recompilé aux mêmes constantes, B courant, mêmes enregistrements), vérification de l’utilisation et captures des deux variantes. Médiane des quatre médianes par variante de `earth lite (raster)` en ms, Étampes 8,922 → 9,032, Étretat 7,085 → 6,924, Paris 6,578 → 6,517. Somme profilée des passes respectivement 30,87 → 31,09, 46,80 → 47,66 et 38,76 → 34,46. Écarts du matériau inférieurs à la dispersion des répétitions. Ni équivalence statistique ni cadence soutenue en vol démontrée.

### Bâtiments proches, préparation J8 (14 décembre 2026 UTC)

- Les deux workers passent les codes de matériaux IGN à `buildingLeaves`. Les couleurs explicites reconnues sont prioritaires. Pour les cellules Overture les parties héritent des couleurs et matériaux absents du bâtiment parent. Sans couleur explicite, la palette régionale est nuancée par bâtiment. Un second matériau connu apporte 20 % de la teinte, convention visuelle sans mesure de sa surface. Les mêmes champs de couleur sont publiés. Aucun ajout au shader proche.
- `roofs.ts` réutilise l’enveloppe convexe et les côtés et décale les plans rentrants pour respecter l’égout partout. `roof-mesh.ts` traite directement les murs sous un plan unique, soude au millimètre avec une clé entière exacte de 53 bits ou textuelle hors plage et écarte les triangles effondrés en précision GPU. Le format reste v1. Le paramètre de recette `r=2` invalide les anciennes cellules préparées, y compris pour le contrôle de disponibilité Studio. Les tuiles sources en cache restent réutilisables.
- M1 Max, b6e371123 modifié, 14 décembre UTC, `remote-results/hydro-bati/{audit.ts,packed.log,equal.ts}`. Neuf tuiles IGN z15, 4 709 bâtiments, sans canopée et sol de référence constant. Médiane des sommes de préparation Bun après chauffe, dix paires en ordre alterné, 886 → 840,5 ms. 168 524 → 163 016 triangles, 6 691 600 → 6 655 296 octets. Contrôle binaire avec et sans clé compacte identique. Ce banc exclut le réseau, le dessin et la publication GPU.
- Même machine et révision, `remote-results/hydro-bati/{avant,apres,B2,A2,construit}/paris.json`. Trocadéro gelé 1 600 × 1 000, médiane des cinq médianes de 90 lectures rAF de lastGpuMs. Teintes lointaines seules A/B 34,2 → 36,2 ms puis B/A 47,3 → 46,2 ms. Charge variable, contrôle TypeScript concurrent sur la première comparaison. Scène complète corrigée 34,2 ms après 66,1 s. Les lectures peuvent répéter une complétion. Neutralité GPU en vol non établie.

### Terre raster — limites de l’eau (13 décembre 2026 UTC)

Dans `liteWater`, la marge verticale du maillage est plafonnée à 0,5 m quand le masque marin global vaut au plus 0,95, puis rejoint la demi-empreinte au large. Lors de la relecture du relief, une résolution inférieure à 25 m donne directement la hauteur MSL. La couverture des polygones marins décroît entre 0,5 et 2 m comme celle de la mer globale. Un trou sans autre polygone couvrant dans `sceneryWaterAt` indique une terre explicite (seconde composante négative pendant le fondu), prioritaire sur la mer et les tuiles lointaines. Les lignes du décor, du masque distant et du nivellement partagent `waterwayWidth` (largeur métrique si fournie, sinon rivière 14 m, canal 8 m, ruisseau 3 m, drain 2 m, fossé 1,5 m). Les surfaces cartographiées gardent leurs contours. Aucune nouvelle passe.

### PONT-ROUTES — revue E : le lit des rivières aplani (25 novembre 2026, branche de l'agent)

**Code, tests unitaires ; e2e `bridges-notable` 7/7 et `bridges` 7/7 sur ce Mac (M1 Max ; kerr-mini injoignable)**.

- **Chargement du relief (hors image)** : chaque tuile nationale de niveau ≥ 13 (`FLATTEN_Z0`), à sa première passe, voit son sol aplani
  sous l'eau intérieure — `earth-tiles.ts refine` → `flattenInland` : la tuile vectorielle d'OpenFreeMap z 13 déjà demandée pour les
  rues (`fetchRoads`, son cache), puis une requête **`flatten` au worker de décodage** (`tile-decode.ts` : `waterMask` sans découper les
  ponts, `water-flatten.ts flattenUnderWater` : ouverture morphologique ±48 m, filtre de van Herk). Mesuré hors navigateur (ce Mac, 26
  nov., tuile synthétique mi-eau) : 6–19 ms la tuile selon la résolution (`scripts` non, `bun -e` ; un chiffre de CPU de worker, non
  mesuré en jeu). Pas d'eau : sortie immédiate. Tous les lecteurs (relief raster, `earthH` du traceur, contact, `groundAt`) lisent le sol aplani.
- **Le sol dans la mer ramené à son niveau (`3508b982`, 25 nov. 2026 ; remplacé le 29 déc. par `shore-relief.ts`)** : dans la même requête `flatten`, à la première passe, la
  couverture de la mer (`waterMask(…, sea = true)` : les polygones `ocean`/`sea` d'OpenMapTiles seuls) puis `water-flatten.ts
  clearSeaNoise` — un texel de mer (couverture ≥ 0,75) dont la hauteur nationale est entre 0 et `SEA_NOISE_M` (1 m) au-dessus de la mer
  ramené à 0 (sa marque de relevé gardée) ; une digue, un quai plus hauts, le fond sous la mer gardés. Le relevé national tient la surface
  de l'eau telle qu'il l'a trouvée (la baie de Nice à −0,32 … +0,46 m dans les z 16–17 de l'IGN) : ces décimètres étaient de la terre pour
  le niveau des pistes (`runway-grade.ts levelOver`, la terre dès 0 … 0,3 m) — la baie avant 04L relevée à 3,6 m, une plaque sombre.
  **Mesuré** hors navigateur (ce Mac M1 Max, 25 nov., la tuile OpenFreeMap z 13 de la baie, `bun`, 30 tirages) : couverture + passe
  4,2 ms médiane (14,5 max) pour une tuile z 13, 1,6 ms (2,0) pour un carré z 17 — du CPU du worker de décodage, hors image ; **non
  mesuré en jeu**. Aucun shader ni passe changés ; **coût GPU attendu nul, non mesuré** (pas d'A/B de temps d'image).
- (`beb2615e`, `main` traçant les proxys de couronnes devant le ciel, **repris par `9f22bb29`** : un halo pâle au bord des couronnes.)
- **Mesuré** (ce Mac M1 Max, 25 nov., une passe, p50 / p95 ms, `remote-results/ponts-7-local`) : `bridges` — Grenelle 26,5 / 29,6,
  Alexandre III 28,3 / 32,9, Rivoli 29,1 / 31,2, Millau 17,2 / 21,5, Golden Gate 1 km 25,9 / 33,2, 30 km 14,7 / 17,5 ; `bridges-notable` —
  Cheviré 19,8 / 21,1, Grenelle 24,1 / 28,0, Alexandre III 23,5 / 25,0, Millau 16,9 / 19,9, Golden Gate 22,9 / 31,9. Sans A/B (kerr-mini
  injoignable) : aucun écart attribué.

### PONT-ROUTES — revue D : fourche de Grenelle, eau sous Cheviré, liseré des câbles (25 novembre 2026, branche de l'agent)

**Code, tests statiques ; e2e `bridges-notable` 7/7** (kerr-mini `cbbd1eb0`, puis ce Mac M1 Max `3bd3cf7b` — kerr-mini injoignable).

- **Préparation des ponts (hors image)** : une jointure de plus de 40° termine la chaîne d'un pont (`BRIDGE_FORK_DEG`) ; dans la scène, un
  bout fermé rejoint dans l'axe le bout ouvert d'une autre moitié (`joinDeckPieces`). Grenelle : un tablier droit, la bretelle une branche.
- **`rasterNormal` (trace.wgsl, partagée)** : quand le voisin d'un côté est hors de la surface, celui de l'autre côté est pris (bord d'une
  pièce mince — le liseré clair des câbles). +8 lignes.
- **`liteWater` (shadeLite)** : la pente du relief à plus de ~10 m à l'intérieur d'un polygone de rivière ou de lac n'est plus une rive
  (une requête `sceneryWaterAt` de plus, empreinte 14 m, seulement sur les pixels d'eau en pente) ; **`waterMirror`** : un croisement du
  relief encore dans l'eau n'est pas une rive (`sceneryMirrorWet`, bloc du décor, bouchon sans décor dans `scenery.ts`).
- **Mesuré** (une passe, p50 / p95 ms) : kerr-mini `cbbd1eb0` — Cheviré 48,3 / 57,8, Grenelle (conducteur) 52,5 / 61,1, Alexandre III
  51,8 / 56,4, Millau 36,8 / 43,1, Golden Gate 51,0 / 60,9, téléobjectif 30 km 36,3 / 39,4 ; ce Mac `3bd3cf7b` (autre machine, non
  comparable) — Cheviré 24,3 / 28,3, Grenelle 29,0 / 32,1, Alexandre III 30,3 / 35,2, Millau 20,0 / 26,2, Golden Gate 26,5 / 39,8. Coût
  propre des changements d'eau **non séparé** (pas d'A/B : kerr-mini injoignable).

### PONT-ROUTES — revue C : tabliers relevés, ponts entiers, tous dessinés, câbles ronds, Alexandre III (25 novembre 2026, branche de l'agent)

**Code, vérifié par tests unitaires et par un A/B e2e sur kerr-mini** (mesures plus bas). Ce qui change pour le pipeline :

- **Chargement (cellules « rue », hors image)** : format **6** (`kerr-street-v6`, KSC6 ; le cache v5 effacé à la création du
  pool, chaque cellule refaite à sa première demande). Un point d'axe de pont porte la hauteur relevée du tablier au-dessus de
  la mer (`BRIDGE_POINT_BYTES` 8 → 12), le tirant minimal passe sur deux octets. **Nouvelle requête** : la BD TOPO 3D des
  tronçons « sur le sol » d'une tuile z 14 par le **WFS** de la Géoplateforme (`bdtopo.ts bdtopoDecksUrl` ; les tuiles
  vectorielles TMS sont 2D), une seule par tuile et seulement si une de ses tuiles BD TOPO a un pont (`bdtopoHasBridges`) ;
  8–35 ko ; classée « tuile » par la PWA (`pwa/rules.ts`), budget « rate » du SW (service « other »), ajoutée aux zones
  (`zones.ts streetTileZoneChains`, IGN allumé). Hors ligne sans elle : le profil du tirant comme avant.
- **Préparation** (`street-prep.ts`, `street-detail-prep.ts`) : les tronçons d'un même pont coupés par deux cellules z 15 —
  chaque cellule lit sa propre tuile BD TOPO, découpée avec une marge : recouvrement ou trou d'un segment au bord — sont
  chaînés (recouvrement : jusqu'au bout lointain ; trou ≤ 80 m dans l'axe : franchi). Hors relevé : tirant par l'eau franchie
  (`ruleClearance`, 5,5 m + 3,5 cm/m au-delà de 100 m d'eau, ≤ 45 m).
- **Worker du décor** (`scenery-worker.ts`) : demi-ponts z 14 qui se recouvrent ou s'arrêtent court épissés
  (`bridge-ports.ts spliceOpenHalves`), culées jointives fusionnées et bretelles posées sur le tablier qu'elles rejoignent
  (`joinDeckPieces`, registre) ; profil sur le relevé (`BridgeContinuousProfile.measured`, raccord aux culées ≤ 4 %, refusé
  sous le sol). **Plus de plafond en nombre** (`bridgeLimit` = 256 × k², 1 024 à Paris) : une **part de 30 % des octets du
  décor** (`bridge-lod.ts BRIDGE_SHARE`), les plus proches d'abord, la LOD grossie à mesure que la part se remplit (niveau 3 :
  cordes de 80 m, ni parapet ni pile — sauf viaduc) ; au-delà, un tablier écarté est compté (`stats().bridgesDropped`).
  Couche lointaine : un tablier relevé à sa hauteur (`street-far.ts farBridges`).
- **`meshVs` / `meshShade` (`scenery-raster.ts`, pipelines inchangés)** : un câble de pont remarquable (0xfff2) est ouvert
  **en travers de sa ligne et de la vue** (la ligne : les deux points distincts du triangle) au lieu du haut du repère ; son
  côté ±1 et son diamètre passent en `pyl.z/w` ; là où il couvre ses pixels en entier, **la distance écrite est celle du
  devant d'un cylindre** (`d − r√(1−a²)`) : `rasterNormal` en refait une normale ronde. Sous un pixel : la couverture tirée,
  inchangée (pas de scintillement).
- **Pont Alexandre III** (`bridge-structures.ts`) : chaque pylône en huit solides peints (socle, piédestal, colonne effilée,
  chapiteau, plinthe en granit ; groupe et ailes **dorés**) jusqu'à 22,6 m au-dessus du tablier ; l'arc : cinq nervures sur la
  vraie portée (107,5 m, flèche 6,28 m), naissances sous la clé, clé à l'intrados, montants des tympans, en 12 pièces (la
  rivière dessous reste libre au contact). Tous marqués `BRIDGE_PAINT | peinture`.
- **`shadeLite` (`liteMaterial`)** : palette des pièces peintes 8 → 9 (doré linéaire 0,62/0,41/0,10) : +1 ligne.
  `check-wgsl` 85/85 (ce Mac, 25 nov.).
- **Mesuré** (kerr-mini, 24 nov. 2026 ~22:15 UTC, sans fenêtre, A/B `bridges.e2e` en une même tâche : A = `18a6e4dd`, B = `698dbd22`,
  `remote-results/20261124-221143-ponts-ab-bridges`, `lastGpuMs` sur 90 images, p50 / p95 en ms) : Grenelle 55,0 / 57,3 → 54,1 / 57,2 ;
  Alexandre III 64,4 / 75,1 → 56,1 / 59,2 (B : 28 cellules « rue » encore en préparation à la prise — scène non comparable) ;
  rue de Rivoli 59,6 / 64,2 → 60,2 / 65,2 ; Millau 35,4 / 40,7 → 33,4 / 34,8 ; Golden Gate à 1 km 47,5 / 55,3 → 48,5 / 61,1 ;
  à 30 km 37,3 / 39,2 → 38,0 / 40,4. Ponts dessinés à Paris **1 024 (plafond) → 1 135–1 157 (tous les candidats)** pour
  3,2–3,8 Mo d'octets de tabliers (la part : 20,1 Mo). Une seule passe par côté : l'écart p50 reste dans le bruit de ±1–2 ms
  de ces vues, sauf Alexandre III (scène incomplète côté B). Préparation des cellules à froid plus lente côté B (requêtes WFS
  la première fois : 163 réponses téléchargées puis gardées, 0 échec) : `streetMissing` 28 à Paris et 46 à Millau à la prise.
- **Mesuré** (kerr-mini, 24 nov. 2026 ~23:30 UTC, A/B `bridges-notable.e2e`, mêmes côtés, `remote-results/20261124-221208-ponts-ab-notable`) :
  Cheviré 47,2 / 52,5 → 44,2 / 47,1 ms (crête 25,2 → 60,6 m sur la mer) ; Golden Gate au téléobjectif à 30 km 34,5 / 44,1 → 34,4 / 36,4 ;
  tabliers vus du conducteur : Grenelle 48,5 / 53,8 → 52,7 / 60,9, Alexandre III 50,0 / 52,1 → 50,5 / 62,0, Millau 37,7 / 45,0 → 37,0 / 45,0,
  Golden Gate 43,3 / 45,1 → 43,6 / 49,0 (une passe par côté ; Grenelle et Alexandre III : plus de pièces — pylônes, arc, tous les ponts —,
  écart non séparé du bruit d'une passe). Scintillement des câbles à 30 km : sous la moitié du décalage d'un pixel des deux côtés.
- **Non mesuré** : `levelTwinDecks`, les bouts posés sur un tablier recouvrant (`629aedc0`), `farBridges` relevé (`6f1fdcd2`).
- **`rasterLiteTakes` / `shadeLite` (trace.wgsl, `05a44c32`)** : le proxy de couronne d'un arbre devant le ciel (id en g, sol 0, alpha 0)
  est pris par `shadeLite` (avant : le noyau des rayons `shade`, sans arbres depuis J9 — les blocs gris de Battery Spencer) ; la couronne
  cherchée jusqu'à 60 m au-delà du proxy ; un raté laissé `RASTER_STALE` à la reconstruction. +8 lignes ; `check-wgsl` 85/85 (ce Mac).
- **Mesuré après tous les correctifs** (kerr-mini, 25 nov. 2026 ~00:40 UTC, `05a44c32`, `remote-results/20261125-003315-ponts-after-bridges-2`,
  une passe, p50 / p95 ms) : Grenelle 56,4 / 63,3, Alexandre III 58,8 / 64,9, Rivoli 58,8 / 62,6, Millau 33,4 / 39,7, Golden Gate à 1 km
  47,2 / 51,3, à 30 km 37,3 / 38,9 ; `bridgesDropped` 0 partout, Paris 1 007–1 166 ponts (les pièces jointes en comptent moins).
  `bridges-notable` (`629aedc0`) : Cheviré 45,2 / 53,7, Golden Gate au conducteur 46,1 / 75,6 (p95 d'une seule passe).

### PERF — ponts et rues de Paris (24 novembre 2026, branche de l'agent) — mesuré

**Mesuré**, kerr-mini (Mac mini M1, plein écran 1920×1080, image interne 1440×810 : échelle épinglée 0,75 par `__bh.forceScale`,
chaque image touchée, profileur sur chaque image, médianes de 40 images profilées), e2e `paris-routes-cost` lancé par
`scripts/ab-commit.ts` + `scripts/ab-e2e.ts` (A B B A, deux tours ; `AB_TREE_A`, une archive du commit A, git ne tournant plus sur le mini
— licence Xcode non acceptée), état thermique nominal, GPU à 1 278 MHz. Données disque de l'e2e (aucune requête IGN). Les passes de
**calcul** s'attribuent ; les passes de rendu (`display`, `sea surface`, `terrain raster visibility`) se chevauchent sur Apple (§8.3).

- **La fusion routes et ponts (640d7067) ne coûte rien de mesurable** : 0f461b3e (640d7067^1) contre 18a6e4dd, GPU p50 épinglé
  Grenelle 71,1 / 69,7, Alexandre III 72,8 / 72,0, rue de Rivoli sèche 61,5 / 63,1 (la rue choisie n'était pas la même d'un côté à
  l'autre), sous la pluie 79,3 / 77,2 ms (A/A 0,9–3,1, B/B 1,9–6,5) ; `earth lite (raster)` 17,4 / 17,5, `earth lite: light`
  12,9 / 13,1 ms à Grenelle (A/A 0,02–0,03) — `remote-results/20261124-212937-prc-ab1`. Le coût de ces vues était déjà là.
- **Ablations** (même commit, `liteSkip`, base coupe coupe base ; bruit ±0,7 ms ; Grenelle / Rivoli pluie) : l'eau (`liteSkip` 1 :
  `liteWater` ×2 + passe de l'eau) −18,2 / −3,9 ms ; la marche des routes de `scenerySurface` (2²⁷) −6,5 / −5,6 ; la lumière réduite
  (4096 : transmittances, ombres) −5,8 / −3,6 ; l'imagerie (128) −1,3 / −4,1 ; ombres du décor (2) −2,5 / −1,2 ; air (2048) −0,7 /
  −2,0 ; feuille des bâtiments (262144) −0,2 / −3,0 ; relief (4) −1,5 / −0,8 ; scans de détail −1,2 / −0,4 ; **la surface maillée de la
  mer (`seaSurfaceOn`, dessinée à Paris sans pleine mer) −0,2 / −0,45 : laissée** — `20261124-214137-prc-ablate`.
- **Le lot, mesuré tel que livré** (5d7999f3 contre 18a6e4dd, A B B A, `remote-results/20261124-235147-prc-v3`, rue de Rivoli à la
  même pose des deux côtés) — GPU p50 épinglé (p95), A → B, A/A · B/B :

  | Vue | GPU p50 | GPU p95 | `earth lite: light` | `clouds (half)` | `earth lite (raster)` | A/A · B/B (p50) |
  |---|---:|---:|---:|---:|---:|---|
  | Pont de Grenelle | 67,7 → **62,3** | 72,8 → 65,9 | 12,64 → 7,53 | 0,44 → 0,43 | 17,24 → 17,12 | 2,4 · 1,2 |
  | Pont Alexandre III | 70,0 → **63,8** | 74,9 → 66,7 | 13,07 → 7,42 | 0,65 → 0,44 | 18,28 → 18,11 | 0,2 · 0,6 |
  | Rue de Rivoli, sec | 61,2 → **57,4** | 65,5 → 61,0 | 13,36 → 10,06 | 0,45 → 0,44 | 16,55 → 17,14 | 1,5 · 0,7 |
  | Rue de Rivoli, pluie | 76,6 → **67,4** | 80,1 → 74,5 | 13,47 → 10,19 | 9,78 → 4,19 | 16,99 → 17,67 | 1,0 · 0,1 |

  Images : écart moyen A ↔ B (|Δ| RVB, 0–255) 0,16 / 0,15 / 1,65 / 1,85 contre A/A 0,34 / 2,69 / 4,24 / 2,34 — sous le bruit d'une
  course à l'autre (`docs/progress/perf-routes-2026-11-24/lot-*.jpg`, écarts ×4 `lot-ecart-x4-*.jpg` : sous la pluie, les traînées
  animées seules). Les autres passes inchangées au bruit.
  - **L'eau lue une fois** (ligne C18) : `shadeLiteLight` relisait `liteWater` (l'arbre de l'eau, le relief) à chaque pixel de sol ;
    `shadeLite` en écrit le couvert (9 bits, arrondi au-dessus) et le genre (2 bits) dans les drapeaux de l'enregistrement (bits 13–23),
    `liteWater` sort du noyau de lumière (2 478 → 2 003 lignes inlinées) : `earth lite: light` −3,3 à −5,7 ms.
  - **Les polygones d'eau en bandes aussi pour `scenerySurface`** (le registre de l'eau avait déjà ses bandes, U6 ; le polygone entier —
    jusqu'à 209 arêtes, 6 700 autour de Grenelle — était testé à chaque pixel de sa boîte) : l'enregistrement entier désigne ses bandes
    (`surfaceRecord`, son premier flottant −(10⁶ + n), son second leur table) ; mêmes réponses (`tests/scenery-water-tree.test.ts`, 6 000
    points, float32). Voir ci-dessous : son effet n'est lisible qu'avec le précédent.
  - **Les averses par la longueur du rayon** (ligne C11) : `clouds (half)` −5,6 ms sous la pluie.
- **Ce que les variantes ont appris (Apple : le coût d'un noyau suit son allocation de registres, pas son travail)** : l'eau dans les
  drapeaux sans les bandes : `earth lite (raster)` +1,3 à +2,3 ms (`20261124-230051-prc-confirm`) ; l'eau dans la marque
  (`moments.x` = `RASTER_MAT` − code, écrite avant le matériau) avec les bandes : +2,2 à +3,0 ms (`20261124-232605-prc-v2`) ; les drapeaux
  avec les bandes : au niveau de main (−0,6 à +1,0 sur les trois mesures `prc-ab2`, `prc-final`, `prc-v3`). **Essayé et retiré** : les
  places et zones piétonnes (genre 5 : 23 000 à 77 000 arêtes, 600 au plus par polygone) en bandes aussi, après les octets de la scène
  — rien de plus (`20261124-224501-prc-final` contre `prc-ab2`), retiré. Le coût de la marche des routes (−6 ms par ablation) reste
  donc dans les 92 000–96 000 segments des rues et leur marche.
- **L'appareil en caméra libre, trafic réel, A320 gréés (SFO, e2e `traffic-runways` `TRW_COST=1`)** : sa passe entière (`debugSkipShip`)
  +8,7 ms en courte finale (8 appareils dessinés dont 4 A320 gréés ; GPU p50 86,3 contre 77,7) et +7,6 ms au parking (11 ; 88,5 contre
  80,9) — `20261124-214324-trw-cost`. Au parking, `earth lite: finishing` 27 ms (2 ms en finale) : non expliqué, hors de ce lot. (Expliqué et réglé le 25 nov. 2026 : la table aérienne arrêtée à h = 0 sous un œil au-dessus d'un sol plus bas — « PERF — le trafic réel » ci-dessus.)

### PONT-ROUTES — revue A : un profil, une surface, un contact (24 novembre 2026, branche de l'agent)

**Code, non mesuré** (aucun e2e ni banc lancé dans ce lot ; les vues à vérifier sont listées dans
[PLAN-PONT-ROUTES-AAA](PLAN-PONT-ROUTES-AAA.md) en tête). Ce qui change pour le pipeline :

- **Enregistrement du décor (buffer `world forests and OSM scenery`)** : une tranche de tablier ou de parapet
  (polygone de genre 2–4 parmi les solides) porte `data[11] = DECK_PLANE` (−1) et **un vec4 après ses arêtes** :
  le plan de son dessus `z = a x + b y + c` et son épaisseur (`scenery-data.ts`). Le traceur (`sceneryQuery`, capots plats)
  et les marques de ponts (`boxMarkVs`, `stripCorner`) l'ignorent ; le contact CPU (`scenery-contact.ts topAt`) le lit.
  +16 o par tranche. Le maillage des tranches (`bridge-mesh.ts`) : faces CCW vues de l'extérieur, coins mitrés aux
  coudes, piles orientées le long de l'axe ; le pipeline `meshVs/meshFs` reste sans culling (inchangé).
- **Profil** (`bridge-surface-service.ts`) : courbe verticale bornée (rampe smoothstep + plateau, pentes d'approche aux
  extrémités, pente ≤ 5 %/8 %/3,5 %), stations ≤ 10/20/40 m selon la distance (`bridge-lod.ts selectBridgeLOD`, désormais
  branché dans `scenery-worker.ts deckBridge` ; le culling par enveloppe 3D de PR7, jamais branché, est retiré).
  Les demi-ponts coupés par une tuile z 14 sont joints avant le profil (`bridge-ports.ts joinBridgeHalves`,
  `clipLineToTile` pour OpenMapTiles).
- **`shadeLite` (`liteMaterial`)** : le tablier ne prend plus que la surface d'une route ou de sa peinture (genres 1, 5) ;
  la marche `sceneryGround` sur un tablier n'a plus lieu que sous 2 m de pied de pixel à moins de 2,5 km (avant : chaque
  pixel de tablier à toute distance). Taille inlinée (`scripts/wgsl-inline-size.ts`) : `shadeLite` 8 528 → 8 530 lignes
  (earth-raster), les autres noyaux inchangés ; la ligne qui sautait les polygones dans `scenerySurface` a été retirée
  (+1 ligne dans chaque noyau) au profit du seul test de genre dans `liteMaterial`. Coût GPU **non mesuré**.
- **Chargement** : le worker du décor ne prépare plus de cellule « rue » lui-même (e633d82b : bâtiments absents, génération
  0, réseau en série dans la scène) ; il nomme les cellules absentes ou incomplètes (`streetMissing`), la scène est
  redemandée quand le pool des rues les rend (`scenery.ts streetCellArrived`, au plus toutes les 20 s) ; **`lightSceneryOnce`**
  (9 déc. 2026, décision de Sam, auto au tier ≤ 1, le standard inchangé) : la scène complète n'est demandée qu'une fois les cellules
  de rues à 3,7 km de son centre rendues (`STREETS_FIRST_M`, 120 s au plus, `streetsFirstWaiting` ; seules celles que le pool des rues
veut encore et n'a pas ratées, `CellPool.coming` — à KLAX, 15 cellules jamais voulues tenaient l'attente jusqu'au plafond), la scène rapide dessinée
  en attendant — un seul build au lieu de deux (sur l'iPad à KLAX, le second, l'ancien décor encore tenu, fermait le processus
  GPU : 2 runs sur 2) ; gain non mesuré au moment du lot ; **`lightSceneryWorker`** (10 déc. 2026, petites machines, auto au
  tier ≤ 1, son réglage) : le worker de la scène (`scenery-worker.js`) arrêté dès sa scène rendue, son tas rendu, refait pour la
  suivante (ses réponses réseau relues dans le cache du navigateur ; `stats().workersEnded`) — sur l'iPad à KLAX, la scène complète
  laissait ~250 Mio de plus dans la page de Safari (2,50 → 2,75 Gio, pic 2,86), le processus GPU tué au début de l'approche ; gain non
  mesuré au moment du lot ;
  `streetCellComplete` (drapeau `CellStreetFlag.Built`) refuse les cellules incomplètes du cache.
- **CPU, routes des tabliers** : le bit `ROAD_ON_BRIDGE` (32768, `road-markings.ts`) écarte leurs segments de l'exclusion
  des arbres, des décalques et du contact « exclu » ; un tablier n'exclut les arbres que si son intrados est à moins de
  25 m du sol.

### PONT-ROUTES B1/B2 — revêtement des routes et marquages aux carrefours (24 novembre 2026, branche de l'agent)

**Code, non mesuré** (pas d'e2e ni de banc dans ce lot ; tailles inlinées par `scripts/wgsl-inline-size.ts`).

- **`shadeLite` (`liteMaterial` → `roadPavement`, nouvelle fonction)** : le matériau de chaussée — enrobé (granulat proche,
  bandes de roulement assombries et polies, fissures, rapiéçages), béton (dalles de 4,5 m, joints filtrés sur l'empreinte),
  pavés (rangées décalées, joints, bombé par pierre), gravier et terre (ornières) ; humidité par matériau (assombrissement,
  flaques dans les ornières et joints, brillance réduite des sols meubles), lustre sec des bandes de roulement. Chaque détail
  s'efface dans sa moyenne avec le pied de pixel (granulat < 7 cm, pavés < 25 cm, bandes < 2 m). Lu par `shadeLite` seul
  (vérifié par le modèle d'inlining : absent de `shade` et `main`), et seulement avec le décor (`HAS_SCENERY`).
- **`scenerySurface` (partagée, dans tous les noyaux Terre)** : perd les bandes de roulement et fissures de RP10 (passées au
  matériau) et rend les coordonnées de la route gagnante (`SC_ROAD`, `SC_ROAD_DIR`) ; l'abscisse des tirets lit `data[11]`
  (≤ 0 : moins l'abscisse du début du segment le long de sa route) — tirets continus d'un segment à l'autre.
- **Tailles inlinées (earth-raster, avant la revue → après A+B1/B2)** : `shadeLite` 8 528 → 8 787 (+3,0 %) ; `shade`
  27 225 → 27 073 ; `main` 42 601 → 42 449 ; `env` 59 316 → 58 860 ; Lune/planètes `shadeLite` −0,4 à −0,8 %. Coût GPU
  **non mesuré**.
- **Données (worker du décor, hors image)** : matériau par segment (`road-surface.ts` : données BD TOPO/OMT puis règle de
  classe et de lieu ; bits 16–18 du mot de route, bits 5–7 des drapeaux de surface d'une cellule KSC5 — format inchangé) ;
  courbes arrondies (Bézier quadratique en trois morceaux aux coudes de 3–60°) ; fins de lignes aux carrefours selon les rôles
  des branches (`armRoles`) ; lignes de cédez-le-passage/stop par rôle dans la préparation des cellules (mobilier VB7).
  Plus de segments de surface près des carrefours et des courbes (non compté).
- **Correctif du 24 novembre 2026 (soir) — marquages en anneaux** (`scenerySurface`, tous les noyaux Terre) : entre segments de
  même rang, le gagnant est désormais **le plus profond dans sa bande** (`size.x − distance` ; un polygone garde sa couverture),
  plus le premier rencontré (couverture 1 = 1). La bande d'un segment finit en demi-disques (distance bornée à ses bouts) ; avec
  les morceaux de 1–2 m des courbes B2 et des fins de lignes aux carrefours, le premier rencontré peignait ses lignes à sa propre
  distance : cercles de rive et boucles fermées de lignes de voie (SFO, approche du pont Alexandre III). Le plus profond est
  l'axe le plus proche : les marquages suivent la polyligne ; à un T, la route secondaire cède au bord de la principale. La
  peinture gardée à part (`SC_PAINT`, RP1, photographie nationale) ne vient plus que de la route ou de la voie ferrée gagnante,
  par la même règle (avant : le maximum de tous les segments, anneaux compris) ; celle des carrefours (genre 5) inchangée.
  Test : `tests/cell-roads.test.ts` (modèle CPU de la marche sur une rampe courbe ; l'ancienne règle, témoin positif). Tailles
  inlinées (`wgsl-inline-size.ts`, avant → après) : `shadeLite` earth-raster 7 915 → 7 919, `shade` 27 072 → 27 076, `main`
  42 444 → 42 448, `env` 58 862 → 58 874. `check-wgsl` passé (kerr-mini) ; observé avant/après au même point de vue sur
  kerr-mini (bretelles de SFO, approche du pont Alexandre III : `docs/progress/campagne-e2e-2026-11-24/marquages-*.jpg`).
  Coût GPU **non mesuré**. Reste : les passages piétons (genre 5) gardent leurs bouts arrondis (PROBLEMES).

### PONT-ROUTES B3 — ponts remarquables : suspendus et à haubans (24 novembre 2026, branche de l'agent)

**Code, non mesuré, non vu** (aucune capture ; vues à juger listées dans la fiche
[FICHE-REVUE-A-B](progress/pont-routes-aaa/FICHE-REVUE-A-B.md)).

- **Données (worker du décor)** : `bridge-catalogue.ts` (Golden Gate, Normandie, Tancarville, Millau, Brooklyn, Akashi
  Kaikyō — chiffres sourcés, tours dérivées d'OSM à ±20–50 m) ; `bridge-notable.ts` construit, dans `NOTABLE_REACH_M`
  (45 km) de l'œil ou du centre de la scène, le tablier roulable (même `deckBridge`, profil, contact, registre) puis la
  structure accrochée à ce tablier (`notableParts(…, profile.deckAt)`) : tours/pylônes, entretoises, poutre de rigidité,
  massifs d'ancrage, câbles porteurs (parabole), suspentes, haubans (éventail, semi-éventail, semi-harpe, harpe ; un ou
  deux plans). Hauteurs MSL + N du plan géoïde de la scène. Les tabliers des données sous un pont remarquable sont écartés
  (registre).
- **Enregistrement du décor** : `Primitive.meshTag` — les triangles d'une pièce peinte portent `BRIDGE_PAINT | peinture`
  (0xfff3····) ; nouvelle liste `structCables` de `packScenery`, **après les lampadaires**, depuis un sommet pair, ses
  triangles marqués `STRUCT_CABLE | 0x8000 vertical | peinture << 11 | diamètre [cm]` (0xfff2····). Pièces solides
  (kind 3, boîte BVH) : collision et carte d'ombre comme les autres maillages.
- **`meshVs` / `meshFs` (`scenery-raster.ts`, pipelines inchangés)** : 0xfff3 → code `turbine`, feuille `10 + peinture/16` ;
  0xfff2 → paire ouverte à un pixel au moins (verticale : en travers de la vue ; sinon le long du haut du repère), part de
  couverture gardée par le tirage existant des conducteurs (`v.bridge` 5 → `discard` par couverture, code `turbine`).
  **31 déc. 2026** : pour ces câbles seuls, un pixel sur trois le long du trait, chacun à son tour (`misc.x`, le numéro de l'image, modulo 4 095),
  et un tiers des pixels au moins jusqu'à 4 km (`CABLE_LEAST`), nul à 8. Les conducteurs (4) et les poteaux gardent le tirage au hasard. Levier de
  mesure : `SceneryRaster.cablesAtRandom`.
- **`shadeLite` (`liteMaterial`)** : palette de 8 peintures lue à la feuille 10…11 dans la branche des pièces peintes
  (International Orange linéaire 0,527/0,037/0,025, béton, blanc, acier sombre, granit, gris-vert, argent, ocre) : `shadeLite` earth-raster 8 793 lignes inlinées au total (8 528 avant la revue).
  +5 lignes inlinées.
- Les tours au-delà de la scène ordinaire sont dessinées parce que la scène les contient (jusqu'à 45 km) ; aucune couche
  lointaine dédiée. Ombres : seulement dans l'étendue de la carte d'ombre autour de la caméra.

### PLAN-CLOTURES-PISCINES-AAA — murs, clôtures, haies et piscines (19 décembre 2026)

[PLAN-CLOTURES-PISCINES-AAA](PLAN-CLOTURES-PISCINES-AAA.md). **Aucune passe, aucun pipeline, aucune liaison nouvelle** : de
nouveaux triangles dans la passe des maillages du décor (C6b), une branche de matériau dans `shadeLite`.

- **Données (worker du décor)** : la couche `infrastructure` d'Overture « base » (sous-type `barrier` : `wall`, `fence`, `hedge`,
  `retaining_wall`, `city_wall`, et leurs balises OSM `height`, `material`, `fence_type`, `wall`) et sa couche `water`
  (`swimming_pool`, hors `indoor`/`covered`), décodées (`barriers.ts detailTile`) dans **la même lecture** des tuiles z 13 que
  les éoliennes et les pylônes (`infraTiles`, un seul `pm.tile` par tuile), seulement pour les tuiles à moins de
  `barrierReach` du centre — 900 m × `reach` (1 300 m en mode haut ; 2 600 m au plus à `reach` 2) ; cache décodé `DetailCache`
  (400 000 points). Chaque ligne coupée au carré de sa tuile (`clipToTile` : la copie de la marge laissée à la voisine), chaque
  piscine à la tuile de son milieu ; les plus proches d'abord, `BARRIER_SEGMENTS_MAX` (60 000), `POOLS_MAX` (6 000), le budget
  d'octets de la scène. Levier de mesure `renderer.barriersOn` (hash `barriers=0`) ; comptes `earthScenery.stats()` `barriers`,
  `pools`, `detailTriangles`, `barrierReachM`.
- **Géométrie** (`barriers.ts`, repère de la scène, sol de la scène — `heightNow`, IGN/swisstopo/3DEP/Terrarium + géoïde) : murs,
  haies, soutènements, remparts en prismes (deux faces, dessus, bouts ; pas de 3 m, 2 m pour une haie au sommet irrégulier
  ±14 % et plus étroit), une jupe de 0,6 m sous le pied ; un mur de soutènement va du sol le plus bas au plus haut + 0,3 m, lus à
  1,5 m de part et d'autre ; une clôture ajourée en un seul plan, ses sommets en paires (pied, sommet) depuis un sommet pair ;
  une piscine : bassin triangulé (`earcut`) au sol le plus haut de son contour + 3 cm, margelle de 0,35 m 5 cm au-dessus et son
  côté jusqu'au sol le plus bas − 0,3 m.
- **Enregistrement** : nouvelle liste `details` de `packScenery`, **après les câbles des ponts**, depuis un sommet pair (chaque
  pièce un nombre pair de sommets) ; triangles marqués `BARRIER_TAG | BARRIER_OPEN (0x8000) | matériau` (0xfff1····) et
  `POOL_TAG | 0 eau, 1 margelle` (0xfff0····).
- **`meshVs`** : 0xfff1 → code `turbine`, feuille `11 + (matériau + 0,5)/16` ; ajourée → `v.bridge` 6, `pyl` = (abscisse le long
  de la clôture, hauteur au-dessus du pied, hauteur — lue sur le sommet apparié —, matériau + graine de l'image). 0xfff0 →
  feuille 12,25 / 12,75, sommet rapproché de la caméra de `min(0,003 d + 0,04, 1,5)` m (position à l'image inchangée).
  **`meshShade`** : clôture (6) — poteaux tous les 2,5 m (3 m pour les fils), lisse haute, barreaux (0,12/0,022 m), planches
  (0,12/0,095 m), fils (0,3 m), grillage (couverture 0,12) : gardés là où ils couvrent le pixel, sinon leur part en tirage par
  image (comme les conducteurs). **`meshShadowVs`** : clôtures ajourées et piscines hors carte d'ombre. Les conducteurs (4) et
  câbles (5) inchangés (`v.bridge < 5.5`).
- **`shadeLite` (`liteMaterial` → `barrierLook`)** : feuille 11…13 → enduit, pierre, pierre sèche, brique, béton, parpaing, haie,
  grillage vert, barreaux, bois, panneau, tôle, fils, pierre de rempart ; appareils en assises (pierre 0,35 m, pierre sèche
  0,22, brique 0,075, parpaing 0,2, rempart 0,5), taches d'enduit, feuillage, planches, estompés au-delà de 0,03–0,25 m le
  pixel ; eau de piscine turquoise, caustiques (deux bruits à l'horloge `P.scenery[7].w`), F0 0,02 (le ciel et l'éclat du
  Soleil par `bldS`) ; margelle en dalles. `shadeLite` earth-raster : **8 603 lignes inlinées (8 546 avant, +57)**,
  2 520 uniques (`scripts/wgsl-inline-size.ts --json`, ce Mac, 19 déc. 2026).
- **Identité** : `surface-id.ts decodeSurface` → `barrier` / `pool` (code `turbine`, feuille 10,97…13). Le scanner (mode
  identification) leur donne leurs couleurs (19 déc. 2026, CP5) : murs, clôtures, haies en pervenche, piscines en
  turquoise. Il lit la feuille dans le canal `g` de la visibilité (`wireDist`, la même texture que `decodeSurface`), avec la
  même règle (`scanner.wgsl identClass`, `Surf.leaf`). Aucune liaison nouvelle. La note précédente (« un canal de plus
  serait à ajouter ») était fausse : la feuille y était déjà.
- **CP5 (19 déc. 2026) — portails, solides, piscines éclairées.** Aucune passe ni liaison nouvelle.
  - Les portails : les points `gate`, `swing_gate`, `hampshire_gate`, `wicket_gate`, `sliding_gate`, `kissing_gate`
    (un vantail), `entrance`, `sally_port` (une ouverture) de la couche `infrastructure`, décodés dans la même lecture.
    Chaque ligne y est coupée (`barriers.ts cutAtGates` : l'ouverture de sa largeur, centrée sur le pied du portail à
    0,8 m au plus). Chaque ouverture reçoit ses piliers et son vantail (`gateMesh`) :
    - les piliers : maçonnés pour un mur, des poteaux pour une clôture ;
    - le vantail : un plan ajouré, des barreaux ou du bois, ouvert à 70° ; deux vantaux au-delà de 2 m.
  - Ces triangles sont des maillages de barrières comme les autres : `BARRIER_TAG`, mêmes passes.
  - Les solides : chaque tronçon dessiné porte sa boîte (`DetailMesh.solids`, `BARRIER_SOLID_STRIDE`). Ils voyagent dans la
    réponse (`SceneryReply.barrierSolids`, hors du tampon GPU) et sont indexés en grille de 8 m (`barrier-solids.ts`) pour :
    - la capsule du marcheur (`SceneryContact.at`) ;
    - les formes du drone (`solidsNear`) ;
    - le filaire de diagnostic (`collisionLines`).
  - Les piscines éclairées la nuit : un tiers par la graine de leur centre (`POOL_WATER_LIT`, feuille 12,375 dans `meshVs`).
    `shadeLite` leur donne une émission turquoise (`bldE`, 0,07, sous celle d'une fenêtre allumée) par le chemin des fenêtres
    (`WINDOW_GLOW`, éteinte de jour).
  - `shadeLite` earth-raster : 9 124 lignes inlinées, contre 9 123 sur `main` à 744c2fc52 (+1), 2 557 uniques
    (`scripts/wgsl-inline-size.ts --json`, ce Mac, 19 déc. 2026). Les 8 603 de CP2 sont périmées : `main` a grandi depuis.
- **CP6 (19 déc. 2026) — le complément plausible du cadastre.**
  - Source nouvelle : les tuiles vectorielles du PCI d'Etalab (`openmaptiles.data.gouv.fr/data/cadastre/16/x/y.pbf`, couches
    `parcelles` et `batiments`, Licence Ouverte 2.0, CORS ouvert). Seulement en France (relevé `ign`), lues par le worker du
    décor à côté des tuiles d'Overture, dans un rayon de 500 m (`PLAUSIBLE_REACH_M`, au plus la portée des barrières ; 700 m au premier passage, ramenés à 500 m après la mesure sur kerr-mini ci-dessous). Cache
    décodé `CadastreCache` (600 000 points) ; e2e : hôte mis en cache disque (`tests/e2e/lib/earth-cache.ts`).
  - Les limites d'une parcelle bâtie (120–6 000 m², contenant le milieu d'un bâtiment) deviennent des barrières, une seule fois
    pour une limite partagée. Elles sont écartées :
    - le long d'un mur de bâtiment ;
    - là où OSM a déjà une barrière (1,5 m, parallèle) ;
    - hors du carré propre de la tuile.
  - Leur sorte suit les usages de la région (`styleAt` : murs enduits au sud, haies à l'ouest) et la graine de la parcelle.
  - Mêmes maillages, mêmes passes. Comptées à part (`plausibleBarriers`), créditées à l'écran ; levier
    `renderer.barriersPlausibleOn` (hash `barriers=osm`).
  - À Hyères, une tuile z 16 en donne 8,9 km (330 lignes) en 13 ms de calcul (Bun, ce Mac, 19 déc. 2026).
  - Pas de couche lointaine ni de cellules « rue » pour les barrières : au-delà de la portée de la scène, un mur de 1,8 m fait
    moins de deux pixels.
- **Mesures** (e2e `barriers-pools`, M1 Max headless 1280×800, branche `feat/clotures-piscines-aaa` sur acd245501 + lot,
  19 déc. 2026, `remote-results/barriers-pools/barriers-pools.json`) — sans → avec → sans (A/A) au même centre :

  | Vue | Murs/clôtures/haies | Piscines | Triangles | Intervalle d'image sans / avec / sans | Pixels changés hors bruit A/A |
  |---|---|---|---|---|---|
  | Hyères 70 m | 1 292 | 1 185 | 129 399 | 17,4 / 17,6 / 17,9 ms | 2,37 % |
  | Hyères 12 m | 1 286 | 1 336 | 132 180 | 18,9 / 19,5 / 19,0 ms | 0,65 % |
  | Passy 70 m | 1 548 | 5 | 181 392 | 24,9 / 25,1 / 24,3 ms | 1,86 % |

  Portée effective 2 600 m (`reach` 2) ; la scène reste limitée par son budget d'octets avec comme sans (`budgetLimited`). L'
  **intervalle d'image** est celui des images complétées en 2,5 s, sous le plafond 60 : l'écart avec/sans (≤ 0,6 ms) est dans le
  bruit d'une prise à l'autre (A/A jusqu'à 0,6 ms). **Le coût GPU par passe (C6b, `shadeLite`) n'est pas mesuré** (ni
  `gpuTimes` ni kerr-mini) : à faire avant de dire le lot neutre sur le mini. *(Périmé : mesuré depuis, ci-dessous.)*
- **Mesures kerr-mini** (e2e `barriers-cp5-cp6`, plein écran 1920×1080, image interne 864×486, raster, cockpit, Hyères à 70 m, monde
  figé ; 744c2fc52 + lot CP5–CP6 non commité alors ; 19 déc. 2026 ; `remote-results/<run>/…/barriers-cp5/report.json`). Médiane GPU
  de l'image (`gpuTimes`, 90 images) et passe « terrain raster visibility » (`passesJs(30)`), tout / OSM seul / rien :

  | Run | Portée plausible, pas des haies | Triangles tout / OSM | GPU p50 tout / OSM / rien | Visibilité raster tout / OSM / rien |
  |---|---|---|---|---|
  | 20261219-194902 *(périmé : réglage abandonné)* | 700 m, 1,2 m | 248 187 / 135 463 | 30,2 / 28,0 / 28,1 ms | 5,31 / 4,75 / 4,17 ms |
  | 20261219-200258 | 500 m, 2 m | 174 215 / 127 159 | 29,1 / 28,9 / 28,3 ms | 5,15 / 4,98 / 4,33 ms |
  | 20261219-201516 | 500 m, 2 m | 174 215 / 127 159 | 29,7 / 28,8 / 27,3 ms | 5,28 / 4,99 / 4,40 ms |

  Lecture : la visibilité raster (la passe C6b des maillages du décor) porte le coût. Barrières d'OSM et piscines : +0,6 à
  +0,65 ms. Complément du cadastre à 500 m : +0,18 à +0,29 ms ; à 700 m il coûtait +0,56 ms (d'où 500 m). Les autres passes
  bougent dans le bruit. La médiane GPU de l'image varie de 1 ms d'un run à l'autre (rien : 28,3 puis 27,3 ms) : l'écart
  tout/rien (+0,8 à +2,4 ms) n'est pas plus précis que ça. Le p95 reste sous 35 ms ; la cible du mini est 33 ms au p50.
  `barriers-pools` sur kerr-mini (run 20261219-200258), intervalle d'image sans / avec / sans : Hyères 70 m 27,7 / 28,5 / 27,1 ms,
  Hyères 12 m 23,8 / 24,6 / 23,7 ms, Passy 70 m 34,7 / 35,7 / 34,7 ms (Passy est au-dessus du budget du mini avec comme sans).
  Le contact : 5 murs distants d'au moins 15 m, la capsule bloquée 5/5 avec, 1/5 sans (un autre solide de la scène). La nuit
  (vue extérieure plongeante, 23 h 30) : 1 182 pixels devenus turquoise, 181 en A/A.

### J9 — contenu source et inspection (20 novembre 2026)

`vegetation/tree-leaf.ts` possède désormais le masque `leafMask` partagé par la cuisson des imposteurs et l'inspection de
la géométrie source (`tests/e2e/lib/tree-model-preview.ts`, hors de la frame du jeu). Le masque est extrait sans changement
sémantique. Les bouquets d'aiguilles des conifères de `tree-model.ts` sont répartis en éventails de part et d'autre des
branches, dans la même enveloppe ; la cuisson au démarrage reprend ces modèles (aucun atlas persistant à migrer).
Les cibles, layouts et passes de production ne changent pas dans ce lot. L'inspection e2e utilise des cibles temporaires
rgba8unorm/depth24plus, détruites après lecture, sans coût de frame revendiqué. Le rendu proche dans le jeu reste à J9-3.

### J9 — arbres proches en vraie géométrie, LOD 0/1, raccord aux imposteurs, ombres 3D découpées (20 nov. 2026 ; revu le 24 nov. 2026)

`vegetation/tree-near.ts` possède les buffers et pipelines de la géométrie proche, derrière `renderer.nearTreeGeometryOn`
(allumé depuis J9-R). **Le tracé des arbres proches par le noyau des rayons est retiré (revue du 24 nov.)** : drapeau
`RASTER_NEAR_TREES_FLAG` (2048), `RASTER_NEAR_TREES_M`, `rasterNearTreesOn()`, sa branche de `rasterLiteTakes`,
`renderer.nearTreesNow` et le levier `nearTreesRays` n'existent plus. Tant que la géométrie n'est pas là (asset ou pipelines
en route, échec, ou levier éteint), les arbres proches sont dessinés par **leurs proxies découpés au houppier**
(`nearProxyVs`/`nearProxyFs`, pipeline `near tree cut proxy`) : la droite caméra–fragment est testée dans le repère unitaire
du houppier balancé (sphère ou cône, les tests de `shadowFs` factorisés en `unitSphereLine`/`unitConeLine`), le fragment
manqué est rejeté — l'enveloppe entière masquait les arbres et bâtiments derrière (« anneau de sol nu »). Le matériau
(`sceneryTreeLite`, houppier simple `detail −1`) touche ce même houppier.

**Beauté à budget constant, 27 déc. 2026, prototypes** — [plan et limites](PLAN-BEAUTE-BUDGET-CONSTANT.md).
Aucune passe, texture ou liaison ajoutée. Les vérifications de temps portent sur des vues isolées.

Mesures exploratoires du 27 déc. 2026 sur kerr-mini M1, référence cfb631af1 et variantes locales de ce lot.
Sources dans `remote-results/`, [coûts](progress/reglages-machines/couts-reglages.md) et [temps d’image](progress/reglages-machines/temps-image.md).
`materials-ab` en 1440 × 810, A320 à 170°, passe `ship: shading (MSAA)` de 10,83 à 39,11 ms,
puis 10,63 à 11,18 ms en ordre inversé. Essai B2 retiré. `tree-impostors` (`filter-e2e.log`), préparation
B10 en 203 ms sur une exécution. Cette sonde diffère de `forest-impostors`. Pas de conclusion en régime soutenu.

- **B3** `groundDetail`, lecture des cinq scans existants, quatre lectures au maximum. Tours entiers (1024,0),
  (102,77) et (3,7) par 4 096 m, soit des périodes de 4, 32,05 et 537,84 m environ. Cellules anti-répétition de
  16 m rebouclées à 256. Pentes NormalGL remises dans le repère est/nord. La forme large pèse moins sur la normale.
  Ceci traite le bouclage de l’origine à repère fixe, pas le changement de parallèle de référence de `detailOrigin`.
- **B4** `FORM_BAKE` à la création de `noiseTex`, altitude des bourgeons de cumulus et du plateau d’enclume
  modulée par les trois champs déjà présents. Tranches, intégrales verticales, planètes géantes et marche inchangées.
  Les densités peuvent changer le nombre de pas réellement exécutés.
- **B8** `buildingLook`, façade ordinaire, occupation partagée par groupes de deux baies ou quatre pour les commerces
  et bureaux. Un quart des baies tire sa propre occupation. Les stores restent individuels. Même décision de près
  et dans le filtre distant. Les tours vitrées ont déjà leur zonage et le conservent.
- **B10** `tree-impostors.ts`, les deux RGBA8 à couverture prémultipliée portent (teinte, part de feuilles, Nz, couverture)
  et (Nx, Ny, profondeur, couverture). Les composantes signées sont ramenées dans [0,1] avant prémultiplication.
  `down` moyenne directement les deux sorties sur fond transparent noir. Le traceur normalise après interpolation,
  déprémultiplie teinte et profondeur après rejet des texels vides et applique le même contrat à la canopée.
  Les normales des sommets proches restent octaédriques. Les 120 réductions hors de la plage de lecture des imposteurs
  sont retirées. La texture garde ses dix niveaux pour la canopée. Aucun gain mesuré attribué à cette suppression.

**Façades, rivages, postes, silhouettes, photo (28 déc. 2026, B5, B6, B7, B9, B14)** — [plan](PLAN-BEAUTE-BUDGET-CONSTANT.md).
Aucune passe, texture, liaison ni bloc de données ajouté. Coûts mesurés : à la fin de ce paragraphe.

- **B5** `trace.wgsl` `buildingLook` : au-delà du détail proche (empreinte de 12 à 26 cm), le vitrage de jour, les
  devantures et les deux lignes de balcons des immeubles de cinq étages et plus sont filtrés à la taille du pixel, et non plus
  effacés. Moyenne conservée quand une travée passe sous le pixel. Enduits de `roofs.ts` par région et par quartier
  (`district`, cellules d'environ 450 m, `renderColour`), pris par `buildingLeaves`, donc par les cellules proches comme par la
  scène. Recette `MESH_RECIPE` **6** : toutes les cellules préparées sont refaites une fois, zones hors ligne comprises.
- **Bâtiments reposés au sol** `near-meshes.ts` `settle` : un bâtiment recevait sa hauteur une seule fois, à l'arrivée de sa cellule,
  parfois avant le relief fin. Toutes les 150 ms, une cellule en place fait relire le sol de dix bâtiments au plus, à moins de 500 m
  de l'œil. Deux d'entre eux déplacés de plus de 0,6 m (2,5 m au-delà de 60 m/s), et la cellule est refaite, puis échangée dans la
  même image. Au plus une fois toutes les 4 s par cellule. Compteur `counts.settled`.
- **Enregistrements des cellules proches** `near-meshes.ts` `recordCuts` (28 déc.) : les blocs de 1 024 vec4 d'une cellule ne se suivent pas dans la région du tampon `scenery`,
  alors que `buildingFaceAt` et `nearMirror` lisent un pan de bâtiment d'une traite. Un pan ne passe donc plus d'un bloc à l'autre : il commence au suivant (0,5 % de blocs en
  plus à Toulouse). Tout lecteur ou écrivain passe par `placeOfRecord`. Corrige `BAT-EMISSIF`.
- **B6** `trace.wgsl` `seaShade` : la teinte du fond (sable ou herbier) se lit dans la photo aérienne, eau retirée par le modèle
  existant, au lieu d'un bruit. L'eau claire des lagons garde la couleur de la photo jusqu'à 14 m de fond, fondue jusqu'à 50 m.
- **B7** `ship.wgsl`, programmes `DECK` (A320, navette, H145, EC130) : l'occlusion précalculée des postes a plus de portée sur le ciel
  et les lampes, l'usure éclaircit les faces et la poussière reste dans les creux. `grime` n'y est plus calculé.
- **B9** `scenery-raster.ts` : les arbres lointains (listes 2 et 3) ne sont plus des octaèdres et des pyramides à quatre pans, mais des
  éventails tournés vers l'œil par le sommet (`crownFan`, parts 3 et 4 de `proxyOut`) : un octogone de l'aire du houppier, ou le contour du
  cône. 24 et 18 sommets, contre 24 et 24. L'octaèdre couvrait 1,9 fois le houppier : il écrivait un pixel de visibilité là où l'ombrage ne
  trouvait pas l'arbre, et le sol s'y dessinait en losange, devant une façade ou un autre arbre. La carte d'ombre garde les solides, qu'elle
  découpe déjà. Essayé et retiré : découper l'octaèdre au pixel (`discard`), +0,7 à +1,3 ms de visibilité à chaque passage.
- **B14** `tile-decode.ts` `orthoWord` : les gains de chrominance d'`ORTHO_FIT`, calés sur des champs et des forêts, ne s'appliquent plus
  qu'aux feuillages (`leafOf`). Rues, cours, vignes, rochers et plages gardent leur teinte, un peu renforcée. IGN, swisstopo et
  Luxembourg. États-Unis (table) inchangés. Décodage d'une tuile dans le worker : 1,97 → 2,36 ms (ce Mac M1, 28 déc., micro-mesure).

Coût sur kerr-mini M1, 28 déc., 1440 × 810 à l'échelle du jeu, médianes de 60 images profilées, `beauty-views`, référence ec51421ce (deux passages)
contre ce lot (un passage après la correction de B9, dans la même heure). Aucune passe ne sort du bruit.

| Vue | `terrain raster visibility` réf. → lot | `earth lite (raster)` réf. → lot |
|---|---|---|
| Paris, toits | 11,24 / 11,30 → 11,17 ms | 13,27 / 13,23 → 12,70 ms |
| Toulouse | 6,20 / 6,52 → 6,51 ms | 16,59 / 16,54 → 16,03 ms |
| Pampelonne | 4,63 / 4,74 → 4,75 ms | 15,32 / 15,32 → 15,26 ms |
| Porquerolles | 3,77 / 3,76 → 3,80 ms | 14,04 / 14,06 → 13,98 ms |
| Bora Bora | 4,31 / 4,31 → 4,24 ms | 9,88 / 9,88 → 9,90 ms |

Postes de pilotage, `ship: shading (MSAA)`, un passage chacun : A320 29,8 → 29,8 ms, navette 23,0 → 23,3, H145 45,3 → 44,8, EC130 51,7 → 50,9. La somme des passes ne se compare pas : `display` et les
passes de l'appareil s'y chevauchent selon la capture.

**B1, 27 déc. 2026, prototype** — `scripts/tree-sky.ts` précalcule la part de ciel dégagé dans
`scripts/build-tree-assets.ts`. Même attribut d’ombrage à 16 valeurs dans les deux LOD et, pour la reconstruction
des imposteurs au chargement, dans `assets/vegetation/tree-sky.json` (31 793 octets source inclus via le module
`tree-model.ts`, poids du bundle non mesuré). Aucune passe ou lecture GPU supplémentaire. Sur kerr-mini M1,
`tree-impostors` du 27 déc. UTC, `bakeMs` des atlas, une observation par variante : 177 ms sur 02845d3e0
(run 214153), 144 ms au premier essai (214310), 211 ms avec la correction (214501). Cache et variance
non contrôlés, aucune conclusion de performance. La visibilité des feuilles est calculée hors jeu.

**Asset (format 2, 27 déc.)** : `trees-v1-69d277706a80f2a6.bin` (KTG1, format 2 ; 24 modèles : 12 × LOD 0 + 12 × LOD 1),
**3 949 312 octets décompressés, 2 227 015 octets gzip** (périmé, 24 nov. : `trees-v1-1a95a303e00030d6.bin`, 2 278 887 gzip) (format 1 : 9 519 424 et 3 979 761). Sommet de 16 octets
(position `unorm16x4` dans la boîte commune de l'asset, normale octaédrique `snorm16x2`, attributs `unorm8x4` : u, v,
matière, ombrage) au lieu de 40 ; indices `uint16` locaux à leur modèle (tous < 65 536 sommets, `baseVertex`). Les deux blobs
sont dans l'ordre d'upload : vues du tampon décompressé, envoyées telles quelles (plus de concaténation). Récupération,
décompression et contrôle dans un worker (`tree-asset-worker.js`, `vegetation/tree-asset-load.ts` ; sur la page à défaut),
demandés **sous le voile d'entrée** (`renderer.departureReady`, qui attend la géométrie prête ou en échec une fois le décor
raster créé, 15 s au plus comme le voile) et au titre (`prewarmEarthFlight`). Un échec est redemandé après 1, 2, 4 … 60 s.
Mesuré côté Bun (pas dans le navigateur), Apple M1 Max, 24 nov. 2026, médiane de 9 : décompression 17,1 → 9,7 ms,
décodage + concaténation 22,2 → 0,17 ms (script ponctuel de la session, non commité). Mémoire GPU des sommets et
indices : 3 244 896 + 702 816 = 3 947 712 octets au lieu de 8 112 240 + 1 405 632 = 9 517 872 (tailles des tampons
calculées depuis le manifeste, non relevées dans le navigateur).

**Pipelines : trois au lieu de 36** (`near tree geometry`, `near tree shadow`, `near tree cut proxy`), compilés à la
création du décor raster, sans constante `NEAR_MODEL` : le modèle se relit de l'arbre (`nearModelOf`), la liste de l'instance
vient de l'attribut d'instance `uint32` lu dans le tampon des listes lié à l'offset de sa tranche (`setVertexBuffer(1, …)`).
WebGPU n'ayant ni décompte indirect ni multi-draw, les 24 dessins de vue, 24 d'ombre et 2 de proxies découpés restent encodés
(un dessin vide a 0 instance) ; plus de changement de pipeline entre eux.

**Sélection (`scenery raster cull`)** : groupe 1 — uniforme 27 (`NearU`, 64 octets : allumé/prêt, portée, capacité, id
diagnostic ; pas de fondu, proxies découpés prêts ; boîte de quantification), stockage 28 (50 arguments indexés de 20 octets
+ dépassement : 1 008 octets), listes 29 (50 × 4 096 u32, 800 Kio ; aussi `VERTEX`), **état par arbre 31** (`nearState`,
4 096 octets : un octet par cellule d'un tore 64 × 64 de la grille mondiale de 7 m, 448 m). `nearSelect` avance l'état
une fois par tri, avant le test de vue : cible géométrie sous 95 % de la limite de l'arbre (portée × gigue ±4 % par graine),
proxy au-delà de 105 %, inchangée entre les deux — **hystérésis indépendante du sens de déplacement** (l'ancre traînante
`anchor` de 2,5 m est retirée) ; LOD 0 si erreur projetée > 3,5 px et < 50 % de la limite, LOD 1 sous 2,9 px ou au-delà de
56 % ; progression du fondu 0…63 par pas `63 × dt / 0,3 s`. Levier de mesure seulement : `nearTrees.hysteresis = false`
(`nearU.b.z`) réduit chaque bande à un seuil (témoin positif de j9-reference) ; `readState()` lit l'octet de chaque cellule. Les
comptes d'ombre de `readCounts()` sont ceux du dernier tri qui a dessiné la carte (copiés par `keepShadowCounts`, 480 octets) :
les listes d'ombre ne sont remplies qu'aux images où elle est redessinée. `nearKeep` place l'arbre en géométrie si la progression > 0, et
son proxy découpé tant qu'elle est < 63 ; **les deux se partagent les pixels par un tramage par pixel et par image**
(`nearDither`, bruit de gradient entrelacé en phase de l'image ; le TAA l'intègre) : fondu de 0,3 s à 80 m au lieu d'un saut
par arbre. Le matériau lit l'imposteur sur les pixels du proxy (`impNear = 0` quand la géométrie est active).
`clampDraws` borne les 50 comptes ; un dépassement retombe dans les proxies, jamais un arbre supprimé.

**Ombres** : `nearShadowKeep` met en géométrie d'ombre **les arbres dessinés en géométrie** (progression ≥ 32), **au LOD
dessiné** (tranches 24…47, 12 modèles × 2 LOD), les autres dans les listes d'ombre proxy. `nearTreeShadowVs` applique **le
même balancement du vent** que la vue. Le cache de la carte (`renderer`, clé `tsmNearKey`) se redessine quand la caméra a
parcouru 8 m depuis le dernier dessin proche (au lieu d'une grille de 32 m, jusqu'à ~22 m de retard), une fois de plus
0,4 s après (fondu terminé) — **l'œil à moins de portée + 40 m au-dessus du sol WGS84** (`liveEyeHM` ; jusqu'au 24 nov. 2026 la
hauteur au-dessus de l'origine du repère du décor, sur l'ellipsoïde : tout lieu au-dessus de 120 m d'altitude ellipsoïdale —
Chamonix, les Maures — n'avait que le dessin du premier instant du fondu, ses lanceurs les proxies ; `carvedOpenings` 0) —, et au rythme du vent : 2 Hz par unité de vent, ≤ 4 Hz (le houppier bouge au plus ~0,45 m/s par
unité, un quart de texel de 0,88 m en ~0,5 s). Coût non mesuré. `treeShadowAt(p, nl)` : biais proche fonction de la pente du
récepteur au Soleil (`0,35 + texel × (0,25 + 0,5 tan θ)`, θ borné à tan 4 : ~0,57 m face au Soleil, ~1,3 m à 60°, ~2,3 m
rasant) au lieu de `0,55 m + ½ texel` pour tout récepteur à moins de 85 m ; filtre bilinéaire 2 × 2 proche fondu vers 3 × 3
entre 55 et 85 m (inchangé).

Pas de nouvelle cible : le fragment rejette les vides du masque partagé (et les cartes de feuilles en hiver lorsque
`v.bare > 0.5`), puis écrit la profondeur réelle, l'identité et le mouvement (`o.mot` uniquement lorsque le vent déplace
l'arbre) ; g/b/a de la visibilité (r du sol conservé). Sous code 0, bit 17 de a = géométrie, normale octaédrique 2×8 bits,
bit 16 = feuille ; la fraction porte l'ombrage sur 64 niveaux. `terrainRasterTreeSurface` et `sceneryTreeGeometry` lisent
cette surface dans le matériau (`earth lite`), sans `forestCandidate` ni marche de grille primaire. **Bruit du matériau
d'arbre mis en commun (24 nov.)** : `sceneryTreeGeometry`, l'imposteur et le houppier simple demandent leurs touffes et leur
grain (`treeFinishAsk`), faits une fois par `shadeLite` (`sceneryTreeFinish`, 4 `gnoise` au lieu de 15) : `shadeLite`
inliné 8 528 → 7 649 lignes (Terre raster ; avant J9 : 7 574), `shade` 27 225 → 27 224 (le retrait du chemin des rayons ne
retirait qu'un test : son tracé des arbres est le `worldScenery` commun) — `scripts/wgsl-inline-size.ts`, 24 nov. 2026.
Budgets `tests/kernel-budget.json` remis aux valeurs d'avant J9 (`d5a28dea`), ou plus serrés quand J9-6 les avait serrés.
Lorsque la géométrie est active (`P.scenery[6].w = 2`), `sceneryTreeLite` passe aux imposteurs V2 dès la portée proche
(`impNear = 0`) et prolonge en hiver les feuillus nus par `forestTwigs` jusqu'à 160 m. Les versions sans décor gardent leurs
stubs. `forestLook` et la chaîne lumière/air/finition restent communs.

**Mesures** : aucune mesure GPU de cette révision (fondu, proxies découpés, ombres au vent, pipelines uniques, sommets
quantifiés) ; les chiffres J9-A sont ceux de leurs fiches (`docs/progress/j9/`), dont la passe M1 Max est invalide (bridage
thermique) ; aucun A/B avant-J9 contre J9 n'existe.

## 1. Vue d'ensemble

Le jeu a **un** `GPUDevice` (celui de `Renderer`, `src/renderer.ts`) partagé par tous les modules de la vue et par la carte
3D ; la console d'équipage (`/crew/`) a ses propres devices. Une frame est **un encodeur, une soumission** (plus deux
soumissions optionnelles avant, et des soumissions de chargement hors frame, §4.5). Deux images au plus en vol (une en
rendu offline, `renderer.ts:1186`).

```mermaid
flowchart TD
  subgraph SRC[Sources préparées hors frame]
    T[EarthTiles : relief + imagerie z6–17] --- M[Cartes globales, HD, ciel, étoiles]
    SC[Décor : worker → buffer] --- K[Noyaux compilés : file + cache]
  end
  A[A. Soumissions séparées : warp grid, planet probe] --> B
  B[B. Prélude : horizon bake, cockpit mask] --> C1
  C1[C1–C5. Tables : sea fft, far-field LUT, terrain surface cache, earth horizons, earth shore] --> C6
  C6[C6. Visibilité raster : scenery raster cull → terrain raster visibility → terrain from the Sun → ground occlusion → trees' shadow map] --> C7
  C7[C7–C12. Air et nuages : clouds' shadow map, clouds' light volume, sky ambient, aerial perspective, clouds half + history] --> C14
  C14[C13–C19. Traceur et matériaux : trace / sky waiting, discs, stars, earth lite, earth water] --> D
  D[D. Sondes de lumière du vaisseau] --> E
  E[E. Reconstruction : gather, resolve, occlusion depth, vaisseau dans la scène, temporal, taau] --> F
  F[E10–E13. Composites : station, personnage + herbe, vaisseau hors image vivante, Endurance] --> G
  G[E14–E19. Optique : bloom, beam, depth of field, lens flare meter, light meter] --> H
  H[F. Sortie : display, inspector, cartes en surimpression] --> P[submit → onSubmittedWorkDone → gouverneurs]
  SRC -.-> C1
  SRC -.-> C6
  SRC -.-> C14
```

**Ce qui est cher, ce qui ne l'est pas** (ordre de grandeur, §8.4 pour les sources) : sur la Terre en raster, le matériau du
sol (`earth lite (raster)`, 12–17 ms sur kerr-mini à l'échelle 0,75), l'eau (`earth water (raster)`, 11–15 ms avant sa
réduction du 4/11), les nuages en demi-résolution (`clouds (half)`, 1,5–16 ms selon le Soleil) et le vaisseau (passes de
rendu, coût non attribuable sur Apple, §8.3) dominent ; la visibilité raster, les tables, la reconstruction et le traceur
du ciel coûtent chacun 0,5–2,5 ms.

---

## 2. Qui possède quoi

| Responsable | Fichier | Possède | Pipelines (création) |
|---|---|---|---|
| `Renderer` | `renderer.ts` | device, cibles `Target`, `paramBuf`, `bodyBuf` (tables), noyaux du traceur, post, display, gouverneurs, profileur | traceur (async, file), post ×18 + display ×2 (async attendus au démarrage), cockpit mask ×2, `carryHistory` (sync, au 1er redimensionnement), cloudShadow / cloudLightVolume / skyAmbient (async, paresseux), sonde de précision |
| Composition du traceur | `system/tracer-source.ts`, `system/tracer-kernels.ts`, `system/wgsl-specialise.ts` (+ worker) | source composée selon les limites du device, clé de fonctionnalités → constantes, élagage du source | — (source pour `renderer.ts`) |
| `TerrainCache`, `EarthHorizons`, `EarthShore` | `system/terrain-cache.ts`, `system/earth-horizons.ts`, `system/earth-shore.ts` | cache de hauteurs 8 niveaux × 257², horizons terrestres, rivage | async, au premier besoin |
| `TerrainRaster` | `system/terrain-raster.ts` | cible de distance rgba32f, profondeur, `sunDepth` 4096×2048, maillages (worker) | async, au premier besoin |
| `SceneryRaster` | `system/scenery-raster.ts` | listes indirectes (32 Mio), tsm 2048²×2 | 16 async, quand le décor arrive |
| `BodyRaster` | `system/body-raster.ts` | sol des autres mondes (hauteurs, visibilité, Soleil) | 4 async, à l'approche d'un monde |
| `Gtao`, `WarpGrid` | `system/gtao.ts`, `system/warp-grid.ts` | AO demi-résolution ; table `TABLE_WARP` | async au démarrage |
| `HorizonMaps` | `system/horizon-maps.ts` (`horizon.wgsl`) | cartes d'horizon des corps HD (Lune, Mars…) | 2 sync au premier bake |
| `EarthTiles` | `system/earth-tiles.ts` | textures relief/imagerie, mips d'imagerie | 1 sync (mips) au 1er tuile |
| Cartes | `system/earth-maps.ts`, `system/hd-maps.ts`, `system/day-clouds.ts`, `system/bc-encode.ts`, `system/giant-tile.ts`, `sky.ts` (`sky.wgsl`), `noise3d.ts`, `mipgen.ts` (`mips.wgsl`) | packers de cartes, BC7/BC5, tuile des géantes, ciel, bruit 3D, mips des écrans ; **10 déc. 2026, petites machines** : `lightEarthMaps` (auto au tier ≤ 1, son réglage) — les lumières de nuit de la Terre (`rg8unorm`, cube) en 1024² par face au lieu de 2048² (16 Mio avec mips au lieu de 64), la carte du relief (`rg16float`, `earthElev`) à la moitié de sa largeur, 2048×1024 au tier `med` (11 Mio au lieu de 43) ; le traceur lit leurs tailles (`textureDimensions`), les hauteurs CPU restent entières ; changé en jeu, les cartes refaites ; textures nommées (`the Earth's night lights N²`, `the Earth's relief map W×H`) ; non mesuré à l'écriture | sync à leur première création, gardés par device depuis B5 (15 déc. 2026) ; la tuile des géantes asynchrone |
| `SeaFft` | `sea/fft-gpu.ts` (`seafft.wgsl`) | spectre et houle FFT 256²×9 | 4 sync au démarrage (`rowsSpec`, `colsAssemble`, `mip`, `foamWorld` ; 15 nov.) |
| `ShipRenderer` | `ship.ts` (`ship.wgsl`) | vaisseau : sondes env/GGX/SH, ombre, MSAA, masque, panaches, verrières ; mouvement et composition dans la scène (J1-5) | 23 sync au démarrage (+ verrières A320 paresseuses) + 3 async (J1-5 : `motionVs/motionFs`, `composeColor`, `composeSurface`) |
| `CharacterRenderer` | `character-renderer.ts` (`character.wgsl` + `forest.wgsl`) | marcheur, herbe, pierres, couvert bas | 17 sync au démarrage |
| `StationRenderer`, `EnduranceRenderer` | `station.ts` (`station.wgsl`), `endurance.ts` (`endurance.wgsl`) | ISS, Endurance | 3 + 2 sync au démarrage |
| `ChartOverlay` ×2 | `chartoverlay.ts` (`overlay.wgsl`) | carte du ciel, lignes de la magnétosphère | 2 sync au démarrage + composites paresseux |
| Shaders composés | `forest-shader.ts`, `system/aerial.ts`, `system/scenery.ts`, `system/earth-surface.ts`… | fragments WGSL injectés dans le traceur | — |
| `MapGpu` (carte 3D, trace au sol) | `ui/map3d/gpu.ts` (`map.wgsl`) | sa toile ; **même device**, lit les cartes du traceur | 6 async, une fois par device et format (B5, 15 déc. 2026 ; avant : 6 sync par ouverture) |
| Console d'équipage | `crew/sys3d/gpu.ts`, `crew/draw/earth.ts` | page `/crew/`, **devices séparés** | sync |
| Profileur GPU | `gpuprof.ts` | 128 requêtes d'horodatage, 1 frame sur 8 | — |

Totaux statiques (annexe A) : **98 sites de création de pipeline** (67 rendu, 31 calcul, 38 asynchrones) et 35
`createShaderModule` dans 28 fichiers ; 34 programmes WGSL (15 fichiers `.wgsl` : `trace.wgsl` 16 541 lignes, `ship.wgsl`
2 541, `post.wgsl` 1 269, `display.wgsl` 935, `character.wgsl` 699, `map.wgsl` 616, `forest.wgsl` 355, `overlay.wgsl`
278, `station.wgsl` 209, `horizon.wgsl` 172, `seafft.wgsl` 159, `endurance.wgsl` 145, `mask.wgsl` 73, `sky.wgsl` 40,
`mips.wgsl` 23 ; et 19 chaînes WGSL dans le TypeScript).

---

## 3. La frame, passe par passe

`Renderer.frame()` (`renderer.ts:10653`). Libellé = celui du profileur (`prof.pass`), tel qu'affiché par
`__bh.game.perf().gpu`, l'onglet Perf (F2) et le Kerr Bench ; « (non chronométrée) » = aucun horodatage (§9).
**res** = résolution interne W×H (toile × `renderScale`). **Famille** = poste du budget de
[§8.2](ANALYSE-STRATEGIE-RENDU-2026-11-03.md) : V visibilité/terrain, M matériaux opaques, W eau, A air et nuages,
R reconstruction/sortie, S ombres/sondes amorties, Z hors budget (diagnostic, chargement).

### A. Avant l'encodeur principal (soumissions séparées)

| # | Libellé | Code | Programme, taille | Quand | Lit → écrit (consommateur) | Fam. |
|---|---|---|---|---|---|---|
| A1 | `warp grid` (non chronométrée) | `warp-grid.ts:156`, appel `renderer.ts:10672` | `warpShader(trace.wgsl)` `main`, WARP_N/8² par niveau | caméra < 300 km de la Terre, fenêtres déplacées | → `bodyBuf` `TABLE_WARP` (traceur) | V |
| A2 | `planet probe` | `renderer.ts:5295` | trace `env`, 1/16 de 256×128 par frame | après la 1re image, toutes les 2 s, planètes éclairées par le disque | → `probeBuf` → lecture CPU `reduceProbe` | S |

### B. Prélude de l'encodeur principal

| # | Libellé | Code | Programme, taille | Quand | Lit → écrit | Fam. |
|---|---|---|---|---|---|---|
| B1 | `horizon bake` ; `horizon mips` (non chronométrée) | `horizon-maps.ts:652`, `:757` ; `renderer.ts:10680` | `horizon.wgsl` `bake` (bande dimensionnée sur la mesure précédente, budget 2 ms), puis `mip` | corps HD de `HORIZON_BODIES` avec MNT | relief HD → cartes d'horizon (+ ligne `TABLE_HORIZON` CPU) → traceur 42/43 | S |
| B2 | (clear `t.stars`) | `renderer.ts:10781` | — | étoiles splattées | → `t.stars` | R |
| B3 | `cockpit mask` | `encodeCockpitMask` `renderer.ts:6149` | `mask.wgsl` `cell` (W/8×H/8) puis `main` (W/16×H/16) | vue cockpit, même pose à la marge du tremblement près | masque propre du vaisseau (frame précédente) → `moments.x` (−1 non tracé) | R |

### C. Le traceur et le raster (`dispatchTrace`, `renderer.ts:6226`)

| # | Libellé | Code | Programme, taille | Quand | Lit → écrit (consommateur) | Fam. |
|---|---|---|---|---|---|---|
| C1 | `sea fft` | `fft-gpu.ts` `encode` | `seafft.wgsl` **`rowsSpec` (les modes et les lignes) puis `colsAssemble` (les colonnes et l'assemblage)** — un groupe par ligne / colonne d'une cascade, ses quatre champs ensemble, les champs une seule fois en mémoire (15 nov. : 4 passes → 2, la passe 2,58 / 2,27 → 1,63 / 1,39 ms sur J0, kerr-mini, la texture la même — sonde ancien / fusionné, A/A 0, témoin positif) —, puis foamWorld, mip ; `renderer.seaFftSplitProfile` (mesure) : chaque étape sa passe, `sea fft: modes and rows`, `: columns and assembly`, `: foam`, `: mips` | mer proche, `s.seaFft` ; coupé après 120 frames sans mer vue ; **4 cascades non commensurables (1 031 / 173 / 29 / 4,9 m), les plus fines non calculées quand l'empreinte du pixel de mer le plus proche les couvre** (PLAN-MER-WEBGPU S1, 10 nov.) | → texture 256²×17 rgba16f (3 couches par cascade : déplacement+J, pentes+carrés, écume+produit des pentes ; puis l'**écume monde** `foamWorld` — 2 niveaux, 128 m et 1 024 m autour de la caméra, ×2 couches écrites tour à tour, S4 ; puis le **ciel reflété** — couche 16 : les niveaux GGX de la sonde (`envSpec`, rugosité = niveau/5) copiés par `takeSky` à chaque filtrage de la sonde, lus par `seaSkyRadiance` à la rugosité de l'eau, S5) → traceur 33/34, `sea surface` | W |
| C2 | `far-field LUT` | `renderer.ts:6244` | trace `lut`/`lutq`, (W/8+2)×(H/8+2) | `lutOn` (pas de rayons courbes locaux : `LUT_BLOCKERS`) | → `t.lut` → `main` | V |
| C3 | `terrain surface cache` ; `terrain cache fade` (non chronométrée) | `terrain-cache.ts:438–520` ; `renderer.ts:6265` | `terrainCacheShader(trace)` `main`, 33×33 groupes par niveau 257² | niveaux déplacés ou retouchés (coalescés 150–500 ms) | tuiles, `earthMaps.elev` → `TABLE_TERRAIN` (+ `_PREV` en fondu 800 ms) → maillages raster, traceur — le traceur (`earthHeightG`) recalcule la hauteur exacte là où les pistes retirent le détail (`runwayGrade(q).w > 0` : leurs aérodromes et, depuis PLAN-J7 J7-1, leurs couloirs d'approche ; `game/runway-grade.ts`, le même calcul pour la collision et le décor) | V |
| C4 | `earth horizons` | `earth-horizons.ts:417` | `bake`, une bande par frame (1,5 ms) | niveaux 4–6 du cache | → `TABLE_EARTH_HORIZON` → traceur | S |
| C5 | `earth shore` | `earth-shore.ts` `bake`, `startField`, `sweeps` | `seeds`, `flood` ×9 (pas 128 … 1, puis 1), `finish` — distance au rivage sur toute la fenêtre par inondation de sauts, en mètres vrais (cos φ d'est en ouest depuis le 11 nov.) (PLAN-MER-WEBGPU L4) ; puis, avec une houle (L1, `earth-swell.ts`) : `swellInit` (profondeur de Dean, k(h), bords : phase du niveau plus grossier ou onde plane du large), `swellSweep` ×48 en tuiles 16² (16 par image, 3 images), `swellFinish` (φ, gain) | niveaux 2 à 6 (nœuds 9,6, 38, 153, 611, 2 446 m ; ±1,2 à ±314 km — le niveau 2 depuis le 11 nov. ; « 6,1 à 390 m » écrit avant était faux), un niveau à la fois, le plus grossier d'abord, quand sa fenêtre, ses hauteurs ou la clé de la houle (direction 5°, période 0,5 s, ancre) changent ; `shoreWash`, `shoreSwellOn` | → `TABLE_SHORE` → traceur (lavis ; profil de Dean, `seaDepthAt`) ; → `TABLE_SWELL` → traceur (`seaSwellAt` : crêtes réfractées, déferlement, lavis cadencé, `seaShade`) | W |
| — | (hors image) `tree impostor bake`, `tree impostor down` | `vegetation/tree-impostors.ts` `TreeImpostors.run` | rendu `vs`/`fs` des 12 arbres de `vegetation/tree-model.ts` (64 vues chacun, 128² par vue), puis `tree canopy bake` (`vsTop` : 2 tuiles de canopée de 64 m vues du dessus, V1), puis `down` 2 × 2 dans les niveaux 0 à 4 des 24 couches des arbres et 0 à 9 des 4 couches de canopée | une fois, au premier dessin de la forêt (`sceneryRaster` créé **et une scène de décor active** — depuis le 9 déc. 2026 ; avant, même décor off) ; mesures antérieures à B10, périmées, 778 ms sur kerr-mini le 9 déc. (sonde `forest-impostors`, worktree reglages-machines) ; 523 ms sur kerr-mini, 211 ms sur le M1 Max (sonde `forest-impostors`, 11 nov., commit de ce lot) | → `tree impostors` : rgba8 512² × 28 couches (albédo 0–11, surface 12–23, canopée 24–27), 10 mips, ~39 Mo — **alloué à la première cuisson seulement** (avant : un texel par couche, `tree impostors (placeholder)`, les bind groups refaits à l'échange — PLAN-REGLAGES-MACHINES M2, la mémoire de l'iPad ; avant le 9 déc. 2026 : dès le démarrage, même décor off) → traceur groupe 0 binding 50 (`impTex`, si ≥ 38 textures) → `sceneryTreeLite` (C18 `earth lite`) au-delà de 200 m (PLAN-VEGETATION-V2 V2c) et `canopyTile` (matériau du sol, forêt au-delà de 1,5 km, V1) | — |
| C5d | `trees' feet` (2 janv. 2027) | `src/system/tree-feet.ts` ; `renderer.ts treeGroundNow` | deux noyaux : `feet` (un mot d'arbre : sa place sur chaque grille par l'uniforme de la page, la hauteur des triangles, 22 bits réécrits) puis `blocks` (le plus bas et le plus haut de chaque bloc de 8 × 8) | le sol dessiné a changé : grille déplacée, cuisson, fondu, grille du zoom, marée. Une tranche de 400 000 cases par image ; la forêt entière à son arrivée et pour un film. Rien en vue fixe. Levier `renderer.treeFeetOn` | `TABLE_TERRAIN`, `TABLE_TERRAIN_PREV`, `terrain zoom heights` → tampon du décor → C6a, C6b, C6e, traceur. Mesuré (M1 Max, Yosemite, 3,2 M de cases) : tranche 0,165 ms (médiane), 0,201 (pire de 81) ; entière 0,80 ms (pire 0,85) ; image +0,77 ms une fois (A/A −0,26). Uniforme : 192 octets | V |
| C6a | `scenery raster cull` | `scenery-raster.ts:967` | cull, clampDraws, cullBoxes, clampBoxes ; **`farCull`** (PLAN-J8 J8-4 : la couche lointaine, allumée par défaut depuis la décision de Sam du 16 nov. — `renderer.farBuildingsOn` — ; ses paramètres `far buildings params` 32 o — réserve, masque mesuré le long du couloir de la scène (`farMaskD`), seuil du quad, feuille, marque, région — ; ses enveloppes écrivent le code raster du maillage et leurs matériaux, négatifs, dans le g de la visibilité (`farMat` → `terrainRasterFar`, `terrainRasterFarMat` ; les couleurs `farRoofAlbedo`/`farWallAlbedo` dans l'ombrage, PLAN-J8 J8-A ; **G5 2ᵉ lot** : un bâtiment teinté — sélection SIG ou jointure d’une couche (3ᵉ lot : `BuildingPaint`, la sélection par-dessus) — porte sa couleur dans le dernier mot de son enregistrement, réservé jusque-là — bit 31 et couleur 3-3-2, `BuildingFar.applyTint`/`farTintWord`, réécrit au retour de sa cellule — : `farMat` met alors ses matériaux à 15 et la couleur à la place de la graine, `farTint` la rend ; une lecture de mot de plus par sommet, coût non mesuré ; **correctif du même lot** : sans masque — `maskR` 0, les bâtiments de la scène laissés aux cellules —, plus de bande de dispersion de 300 m autour du centre de la scène : elle effaçait les bâtiments lointains à 0–300 m de ce centre tant que la scène n'avait pas suivi l'œil, dessinés par personne — e2e `gis-buildings`, 4 passes sur 5) : les enregistrements de la réserve GPU de 72 Mio (24 jusqu'au 16 nov., décision de Sam « ok 72 ») — `far buildings records`, blocs de 256, `far buildings blocks`, `far buildings cells` —, triés au pixel, la scène proche exclue ; son dessin `farVs`/`farQuadVs` + `meshFs` dans la visibilité ; **les lampadaires lointains** (PLAN-J8 J8-L, `street-far.ts` : `far lamps params/records/blocks/cells`, 262 144 lampadaires au plus, les cellules « rue » dans 12 km) : `farLampCull` (dans cette passe : ceux du champ, hors de la portée gardée par la scène autour de son centre — `lampReachM` de `scenery-worker.ts`, 1,5 km sauf plafond ; avant le 16 nov. ~23:00 UTC 1,5 km autour de l'œil —, dans 12 km, le dernier sixième tramé — `far lamps list/draws`) puis `farLampVs` + `farFs` dans la visibilité en indirect, la nuit seulement ; **les voitures lointaines** de même (`farCarCull`, `farCarVs` — `far cars records/blocks/list/draws`, 524 288 au plus, roulant à l'horloge du jeu ; hors de la portée gardée des voitures de la scène, `trafficReachM`, 3 km sauf plafond), **de jour aussi** : leur caisse (la boîte de 4,4 × 1,8 m des proches, 36 sommets, peinte comme elles), sous un demi-pixel écartées ; la nuit un point (6 sommets) ; **les cellules de maillage proches** (PLAN-J8 J8-8 lot (2), levier `renderer.nearCellsOn`, allumé par défaut depuis la décision de Sam du 17 nov. 2026 : `near-meshes.ts`, kerr-mesh-v1) : `nearCellVs` + `meshFs` dans la visibilité, un seul dessin sur les blocs de triangles utilisés (`near mesh cells vertices/triangles/blocks/frames`, 128 Mio), leur feuille vers leurs enregistrements — lot (2b) : une région de 48 Mio au bout du tampon `scenery` (`EarthScenery.setRegion`, gardée d'une scène à l'autre de même taille ; son dernier vec4 la décrit), lue par `rasterBuilding` (`nearCellFrame` : le point ramené dans le repère de la cellule) — le matériau exact du proche sans liaison de plus ; **PLAN-GIS-VIEWER-AAA G5 (5 déc. 2026)** : la feuille d'un pixel ramenée à son bâtiment (cellule, rang : `NearMeshes.buildingOfLeaf`, depuis le `geomOffset` de la scène gardé à l'envoi), et **la teinte d'un bâtiment choisi** (sélection, jointure d’une couche — 3ᵉ lot) écrite dans ses enregistrements de la région — couleur des murs (3ᵉ vec4 de chaque feuille) et du toit (après ses arêtes), le mot packé et l'égout gardés —, réécrite quand sa cellule revient : aucune passe, liaison ni lecture de plus (coût GPU nul par construction, non mesuré) ; lot (3) : `nearCellShadowVs` dans la carte d'ombre des bâtiments et les cascades du relief ; lot (4) : levier allumé, la scène laisse ses bâtiments BD TOPO (et OSM dans la boîte de la BD TOPO) aux cellules et à la couche lointaine, celle-ci n'étant plus masquée que par les cellules résidentes (vu ce Mac, Toulon : 0 bâtiment dans la scène, 125 715 laissés ; 22,6 ms contre 22,5) ; la couche lointaine effacée sur leurs cellules (`farCull`/`farShadowVs` : la part du repère à −1) ; mesuré ce Mac (Toulon, 15 cellules, 541 151 triangles, la scène sans ses bâtiments) : 21,4 ms contre 22,5 avec ceux de la scène — un regard, pas un A/B ; mesuré (kerr-mini, Paris de nuit, 16 nov.) : 57,8 ms avec, 58,1 sans — dans le bruit ; sans le tri, +3,4 ms, `farShadowVs` dans la couche des bâtiments de la carte d'ombre) ; **`benchCull`** (PLAN-J8 J8-0 (c) : le banc d'enveloppes, outil de mesure, éteint sauf `renderer.envelopeBench` — dans la même passe ; son dessin `benchVs`/`meshFs` dans la visibilité, `benchShadowVs` dans la couche des bâtiments de la carte d'ombre) | décor présent, raster primaire | BVH du décor, `sunU` → `draws` indirects + `lists` | V |
| C6b | `terrain raster visibility` | `terrain-raster.ts:600` (`encodeTerrainRasterVisibility` `renderer.ts:10290`) | **rendu** : patch `terrainVs/Fs`, anneaux `ringFs`, **le sol au-delà du dernier anneau, `farVs/farFs` (23 déc. 2026 : 320 azimuts × 128 distances autour de la caméra, du bord du dernier anneau à l'horizon d'un sommet de 9 km ; hauteurs de la cuisson, filtrées au pas de la grille ; `terrainFarFrame`, absent quand il n'est pas à l'écran ; il remplace la marche du relief de `main`, `renderer.farGround` le levier de mesure)**, proxies d'arbres, boîtes, maillages de bâtiments ; **seconde cible `terrain raster motion`** (`rgba16float`, PLAN-J1 J1-2, 10 nov.) : le mouvement sur l'image depuis l'image précédente des maillages mobiles du décor et, **depuis le 12 nov. (V2e, F1), des houppiers que le vent balance** (`proxyFs`, leur position à l'horloge d'avant par la caméra d'avant ; forest.wgsl `forestSway` : vent de surface, ≤ 2 % de la hauteur, ≤ 0,5 m, éteint de 300 à 500 m ; le traceur le lit par `P.scenery[7]`, le raster par `sc.misc.yzw` ; la carte d'ombre des arbres reste immobile) (voitures — cinq silhouettes depuis VB3, 17/11 : `car-shapes.ts`, leur verre `CAR_GLASS_BIT` ; VB4, 17/11 : les voitures garées des places des cellules « rue », lues du cache par le worker du décor dans 900 m, à l'arrêt, feux éteints, `renderer.parkedCarsOn` ; VB5b, 17/11 : chaque feu vu le long de son faisceau — un phare de l'avant, son cœur dans l'axe, un feu arrière de l'arrière —, sa part de lumière dans la fraction du tag, le quad fermé de l'autre côté — `carAhead` ; RP7, 17/11 : au-delà de la scène, les tabliers des ponts des cellules « rue » tirés par le chemin des voitures lointaines (`farCarVs`, une dalle de béton par segment de tablier) ; RP2, 17/11 : en France, les routes de la scène dans 2,5 km lues des cellules « rue » du cache — axe et largeur BD TOPO — au lieu d'OMT, `cellRoadsOn` ; VB5a, 17/11 : les lampadaires proches à 12 sommets — mât, potence élargie vers le haut de l'écran (`LAMP_ARM_BIT`), tête — en trois formes, `lampShape` —, pales — leur point à l'horloge et par la caméra d'avant, `meshVs`), z 1 où donné, z 2 une voiture ramenée par sa boucle (saut > ¼ d'image : sans historique) ; effacée à 0, lue par `temporal` et `taau` ; **copiée en fin d'image** (copie non chronométrée avant la soumission, `renderer.keepMotion`, ~9 Mo à 1440×810, seulement si `sceneryRaster.motionOn`) dans `motion, the frame before` (même taille, lue à l'image suivante : désoccultations) | raster primaire, fenêtre du cache prête, ≤ 4,19 Mpx | maillages, `TABLE_TERRAIN`, décor → **distance rgba32f W×H** (r sol, g id d'instance, b surface la plus proche, a code·2¹⁸ + normale) ; **identité `r32uint` W×H** (`terrain raster identity`, PLAN-J1 J1-2, 12 nov. : objet 20 bits | génération 12 bits — la publication du décor, `sc.ident.x` —, 0 rien ; écrite par les proxies d'arbres et les maillages de bâtiments, 0 par le sol, laissée par les boîtes et marques ; lue par `renderer.surfaceAt` ; **depuis G5 2ᵉ lot (PLAN-GIS-VIEWER-AAA, 5 déc. 2026)** les bâtiments lointains y écrivent leur enregistrement de la réserve + 1 (`farFs`, `farSurfaceId` : 20 bits bas en objet, le 21ᵉ dans la génération — les générations 0xFFE et 0xFFF leur sont gardées, celles du décor et de l'appareil bouclent en dessous, `surface-id.ts`), lu par `renderer.buildingOf`/`buildingGrid` vers (cellule, rang) — `BuildingFar.buildingOfRecord`) ; **profondeur `depth32float` gardée** (Z inversé, `depthStoreOp: "store"` depuis le 12 nov. ; lue par `surfaceAt(…, true)`) ; ~~**mouvement analytique du rigide**~~ (`renderer.rigidMotionOn`, éteint, jamais lu) **retiré le 13 nov.** (PLAN-J2 J2-8 : ses entrées `terrainVsMot`/`terrainFsMot`/`ringFsMot`, les champs `pd/pr/pu/pf` — l'uniforme du terrain 13 → 9 vec4 —, le `rigidMotion` du décor) | V ; **les anneaux reconstruits au CPU à chaque pas de fenêtre** (`drawRing`) : sommets écrits au seul changement de niveau, découpe par boîtes (`ringCut`), tableau réutilisé — 393–425 → 326 ms sur un vol J0 (14 nov.) ; **le patch et les anneaux tirés par blocs, ceux du champ seulement (23 déc. 2026, `terrain-cull.ts`)** : chaque maillage rangé en 16 × 16 blocs, écartés au CPU (`blocksSeen`, ≈ 0,03 ms par maillage) quand ils sont hors d'un plan de l'image, sol supposé entre −700 et 9 300 m ; ils partaient à 360° à chaque image. Qualité « Jeu », M1 Max chaud : 2,60 → 2,08 ms à l'aéroport de Nice, 1,73 → 1,23 à la côte ; RTX 4060 (1366 × 768), aéroport : 0,49 à 0,80 → 0,30. Levier `terrainRaster.cullOn`, `drawnIndices`/`allIndices` |
| C6b-2 | `terrain zoom grid` (1ᵉʳ janv. 2027, lot Z1 de [l'étude du zoom](ETUDE-ZOOM-2027-01-01.md)) | `src/system/terrain-zoom.ts` ; cuisson `terrain-cache.ts bakeApart` ; tirée dans C6b et dans l'ombre du relief | la cuisson du cache (C3), **le même pipeline** ; deux pipelines de rendu à elle (`terrain zoom grid`, `terrain zoom grid from the Sun`), d'un module à part : celui du sol dont seule `levelHeight` est remplacée (`zoomRasterShader`) — ni le traceur, ni l'éclairage du sol, ni le module du sol ne changent | champ vertical sous 15° (jusqu'à 20° une fois là), sol visé plus loin que l'anneau à 38 m et dans l'anneau à 611 m, patch au niveau 3 ou plus fin. **Rien n'existe avant le premier zoom** : pipelines asynchrones, tampons (≈ 3 Mo, et jusqu'à 1,5 Mo d'indices pour chacun des deux anneaux du dessous) créés alors ; les siens rendus après 60 s sans zoom. Posée là où le sol grossier remplit le plus de l'image (`terrain-zoom-sight.ts` : neuf lignes des distances de C6b copiées toutes les 200 ms, champ étroit seulement, `zoom sight`, ≈ 0,2 Mo). Cuite quand elle se déplace (ce lieu à plus de 32 mailles de son milieu) ou que ses tuiles changent ; fondu de 800 ms. Levier : `renderer.terrainZoomOn`. **Mesuré** le 1ᵉʳ janv. 2027 (M1 Max, Nominal, `ab09fd56e`, vue figée, 1 500 px de large, 60 images/s, neuf allers-retours éteint/allumé/éteint dans le même lancement) : passes de terrain −0,20 ms au Cervin (A/A −0,07) et +0,14 ms au Teton (A/A −0,16) ; image entière +0,3 ms aux deux, dans le bruit (quartiles −0,5 à +0,7) ; une cuisson ≈ 0,3 ms, aucune tant que la vue ne bouge pas. kerr-mini non mesuré | relevés (atlas), `TABLE_TERRAIN` des niveaux 4 et 5 (son bord) → hauteurs à elle (jamais relues par le processeur : le contact ne la connaît pas) → profondeur et code de sol 8 (rang 7, pas 0) dans la cible du raster | R |
| C6c | `terrain from the Sun` | `terrain-raster.ts:802` ; `renderer.ts:9804` | rendu profondeur `terrainSunVs`, bâtiments `boxShadowVs/meshShadowVs` | Soleil tourné > 5e-5 rad, centres ou cuissons changés ; sinon gardée | → `sunDepth` (2 cascades 2048², ±1,5 / ±10 km, profondeur ±20 km) + `TABLE_SUN` → traceur 37 ; lecteur partagé `sunShadowFarAt` : récepteur strictement dans la profondeur (0,1), y compris dans le fondu ; sinon cascade suivante puis horizons/marche du lecteur (21 nov. 2026, carré d'ombre) ; la marge du sol suit sa propre pente (`SUN_GROUND`, bornée à 62 m, jamais plus courte que celle d'un sol plat — 2 janv. 2027, glaciers du Mont Blanc ; M1 Max, coût sous le témoin) ; **chaque cascade ne tire que les blocs du relief au-dessus de sa boîte (23 déc. 2026, `terrain-cull.ts` `blocksCasting`)** : une mise à jour 1,30 → 1,12 ms à l'aéroport, 1,06 → 0,85 dans les Alpes (M1 Max, moyennes, dispersé) | S |
| C6d | `ground occlusion` | `gtao.ts:128` | `gtao`, demi-résolution | `gtao` actif | distance → `t.ao` r32f → traceur 47 | M |
| C6e | `trees' shadow map` (les deux couches chronométrées depuis le 24 déc. 2026 ; avant, celle des arbres seule. **Bâtiments lointains : les blocs qui touchent la carte seulement** — `far-shadow-cull.ts`, tri sur le CPU —, avant toute la réserve, 85 M de sommets : un redessin 12,5 → 0,2 ms à Nice, M1 Max, carte identique au bit) | `scenery-raster.ts:1084` | rendu profondeur sur `tsmTex` 2048²×2 ; les arbres découpés à leur houppier vu du Soleil (`shadowFs`, depuis le 14 nov. 2026 ; les proxies entiers et leur levier `treeShadowCut` retirés à J5-R, 15 nov.) | caméra déplacée de 128 m dans le plan du Soleil **ou le long du Soleil** (le centre calé aussi sur cet axe depuis le 15 nov. 2026, J4-5 : il suivait la caméra, la carte redessinée **à chaque image** en vol — 359 fois par vol de 20 s sur les Maures, 36 après ; **GPU p50 55,9 → 53,1 ms**, A B A B A, kerr-mini ; `tsmDraws` le compte ; l'ancien chemin et son levier retirés à J4-R), Soleil, révision du décor, bascule de la découpe ; **arbres proches en géométrie (J9, revu le 24 nov.)** : état de la géométrie proche, caméra déplacée de 8 m depuis le dernier dessin proche puis une fois le fondu fini (+0,4 s), et le vent (2 Hz par unité, ≤ 4 Hz) — coût non mesuré | → `tsmTex`, `TABLE_TSM` → traceur 41 | S |
| C6′ | `body raster heights`, `body raster visibility`, `body from the Sun` | `body-raster.ts:420`, `:507`, `:537` ; `terrain-raster.ts:705`, `:905` | `bodyHeights` (calcul), `bodyVs/Fs` (+ nuages de Mann), `bodySunVs` | autre monde à relief, < 1,5 rayon | même cible de distance ; `sunDepth` cascade 0 ; même contrôle de profondeur du récepteur que C6c (Lune et autres corps éclairés par le Soleil), puis `nearShadow` reprend sa marche/horizons hors couverture | V/S |
| — | `weather formations` (hors image, sans timestamp) | `noise3d.ts`, compute `sculpt`, 16 × 16 × 8 groupes de 8 × 8 | une fois par création du bruit 3D | sites périodiques et profils de hauteur → `noiseTex` tranches 261–452 → C7, C8, C11 et les appels directs de `wxCloud` | A |
| — | `giant cloud formations` (hors image, sans timestamp) | `noise3d.ts`, compute `sculptGiant`, 16 × 16 × 6 groupes de 8 × 8 | une fois par création du bruit 3D | 6 familles volumétriques joviennes/kroniennes (mésas de zones, bandes de cisaillement K-H, supercellules à enclume et mammatus, terrasses spirales de vortex, canyons profonds NH₄SH/H₂O, cirrus stratosphériques) → `noiseTex` tranches 453–596 → `giantAtlas` (`giantSigmaAt`, `giantInside`) | A |
| C7 | `clouds' shadow map` | `renderer.ts:9187` | trace `cloudShadow` (**module entier**, non spécialisé), 48×48 | près de la Terre, ombre des nuages | → `csmTex` 384² → `TABLE_CSM` → traceur 40, C8, C11 | A |
| C8 | `clouds' light volume` | `renderer.ts:9275` | trace `cloudLightVolume` (module entier), 1 bande sur 4 | passe des nuages active | → `clvTex` 1536×72 → `TABLE_CLV` → C11 | A |
| C9 | `sky ambient` | `renderer.ts:9357` | trace `skyAmbient` (module entier) | près de la Terre, 1 frame sur 3 (aussi en qualité) | → `TABLE_SKY` → tous les noyaux | A |
| C10 | `aerial perspective` | `renderer.ts:6349` | trace `aerial`, volume 96×54×32 ; **chaque colonne arrêtée, sur la Terre, au niveau de la mer sous la caméra moins 10 m (géoïde EGM2008, `geoidN`) et non plus à h = 0 de l'ellipsoïde (25 nov. 2026)** : là où le géoïde est sous l'ellipsoïde (SFO −32 m), un œil à quelques mètres du sol pouvait être au-dessus de h = 0, ses colonnes finies des dizaines de fois avant le sol, `apCovers` les refusait et chaque pixel du sol marchait son air (`earth lite: finishing` 23–27 ms au parking de SFO, kerr-mini — voir « PERF — le trafic réel ») ; **la tranche que le sol coupe est écrite sur la droite qui passe par le sol, et la première tranche est au dixième de la hauteur de l'œil (`AP_T0`, `apNear` ; 3 m au moins) au lieu de 3 m partout (27 déc. 2026)** : de 45 km, les tranches faisaient 100 km de long, l'air est dans les 20 derniers, et la lecture n'en rendait qu'une part — un anneau bleu sur la mer par tranche. Écart moyen à l'air marché par pixel : 2,3 → 0,8 % à 45 km, 2,0 → 1,1 % à 12 km (sonde `air-rings`, HUD et tuiles compris, M1 Max) ; `ship.wgsl shipAir` lit la même table (`sh[12].w`) | caméra dans l'air, noyau compilé | → `aerialTex` 3D → noyaux principaux, `env` | A |
| C11 | `clouds (half)` | `renderer.ts:6404` | trace `clouds`, formes et profils météo du 13 déc. (§5.1), demi-résolution (groupes par 16×16 pixels de sortie, 32×16 en diagonale, 32×32 au quart) ; sous la pluie, les averses (`wxRainShafts`) **un pas par 100 m de rayon, 2 au moins, 10 au-delà d'un kilomètre (24 nov. 2026 ; avant : 10 pour tout rayon, le mur d'une rue à 30 m compris) — rue de Rivoli sous la pluie 9,8 → 4,2 ms, kerr-mini (`prc-v3`)** | **Terre raster seulement** | indice + C7/C8 → `cloudCurA/B` | A |
| C12 | `clouds' history` | `renderer.ts:9907` | `post.wgsl` `cloudTemporal` | après C11 | → `cloudA/B` → traceur 38/39, occlusion depth | A |
| C13 | `sky (waiting)` | `renderer.ts:6429` | trace `skyFill`, pleine résolution | le `main` de la scène pas encore compilé (ciel d'attente) | remplace C14–C17 | A |
| C13b | `stage 0` | `renderer.ts` `drawStage0` | `stage0.wgsl` `stage0` (module à part, compilé au démarrage du device), pleine résolution ; **ses aspects (D27 → D32, 16 déc. 2026 : Sam a choisi le maillage vrai)** : `renderer.stage0Style` (`__bh.loads.setStage0Style`) **1 le maillage vrai en lignes, par défaut** (lit C13b′ là où le raster de la Terre a dessiné, le graticule ailleurs), 0 le graticule seul (levier de mesure) — le balayage et l'hologramme retirés ; **sur la Terre, ses côtes et ses frontières terrestres** (D32 : Natural Earth 1:50 M simplifié à 0,01°, coupé en cellules de 1°, `assets/stage0/earth-outline-segments.bin`, 504 Kio, chargé au démarrage du device — `system/stage0-geo.ts`) : la distance du pixel aux morceaux de sa cellule (et des huit voisines quand un pixel couvre plus de 0,08°), lignes d'un pixel et demi ; mise en page explicite, groupe 1 (lignes, distances, identités du raster, cellules et morceaux des contours ; des 1 × 1 et des tampons vides sinon) ; GPU 0,04–0,30 ms (D27, trois scènes, tout aspect — périmé pour l'orbite) ; **D32 : 0,53–0,58 ms en orbite au-dessus de l'Himalaya (les frontières mesurées), 0,07–0,19 ms près du sol et dans Gargantua** (M1 Max headless, 16 déc. 2026, e2e `stage0-styles`, profileur, sans A/A) | **aucun noyau du traceur ne peut dessiner la scène** (ni le sien, ni le général, ni un couvrant, ni le ciel d'attente), temps réel seulement — depuis le 15 déc. 2026 (B2) ; avant, l'image restait figée | uniforme 14 vec4 (+ `anim` : phase, aspect, lignes liées, mètres par unité de profondeur ; `scale` : l’échelle de l’image gardée) ; **C4, 18 déc. 2026 : à l’apparition (phase 1, 0,9 s), lit aussi `stage 0 under`, l’image finie copiée à sa première image, et l’anneau qui s’ouvre (voir E20)** ; style 1 : C13b′ → **`accum`**, **`moments`**, **`stamps`** comme C14 ; remplace C13–C17 | A |
| C13b″ | `stage 0 wire prep` | `terrain-raster.ts` `encodeWire` (appelé par `drawStage0`) | **calcul** `wirePrep` du module « terrain raster pilot » (pipeline « stage 0 wire prep », compilé en arrière-plan avec C13b′ dès que le raster de la Terre existe, l'aspect 1 étant le défaut — `prepareWire`) : chaque sommet du patch et des anneaux dessinés par C6b cette image placé **une fois** comme `terrainVs` (hauteurs, géoïde, levée de l'air), tiré vers l'œil (0,2 % + deux pixels de profondeur à l'incidence rasante), sa position de découpe gardée — une invocation par sommet, un lancement par maillage | aspect 1, étage 0 en cours, visibilité de la Terre dessinée cette image | sommets des maillages, uniformes, `TABLE_TERRAIN`, hauteurs → `stage 0 wire points` (vec4 par sommet, les maillages bout à bout, base et nombre par maillage dans un petit uniforme) → C13b′ ; **0,85 ms** (F-35 à 600 m sur Edwards), **0,67 ms** (F-35 à 3 000 m au large de Toulon) (M1 Max headless, 16 déc. 2026, e2e `stage0-styles`, profileur, sans A/A) ; kerr-mini **1,48 / 1,13 ms** (même e2e, run `20261216-184236-stage0-mini`) | A |
| C13b′ | `stage 0 wire` | `terrain-raster.ts` `encodeWire` (appelé par `drawStage0`) | **rendu** `wireVs`/`wireFs` du module « terrain raster pilot » (pipeline « stage 0 wire ») : le patch et les anneaux dessinés par C6b **cette image**, leurs triangles redessinés en arêtes (liste de lignes tirée de leurs tampons d'indices et de sommets, liés en stockage : `STORAGE` ajouté à ces tampons), **D32 : chaque arête une fois** (le sens où ses indices croissent), ses deux bouts lus dans C13b″ ; une arête hors de l'image, éclaircie ou sous le seuil sort vide avant toute rastérisation ; profondeur de C6b en lecture seule ; **éclaircies par la densité à l'écran, lue sur le triangle projeté** : là où deux rangées (colonnes) voisines de la grille sont à moins de 8 px, une sur n seulement (n puissance de 2), les diagonales et les coupes de piste là où leur triangle fait 6 px ; fusion `max`. Perdues : les arêtes de la dernière rangée et de la première colonne d'une grille (sous le recouvrement de l'anneau suivant, qui les dessine) et celles du bord du trou d'un anneau (sous le sol du niveau plus fin) | aspect 1, étage 0 en cours, visibilité de la Terre dessinée cette image (`reason` « pilot ») | index, sommets (coordonnées de grille), points de C13b″, profondeur C6b → `stage 0 wire` `rgba8unorm` W×H (r la ligne, g le maillage /16) → C13b ; **1,52 ms** (Edwards), **1,08 ms** (Toulon), soit avec C13b″ **2,4 et 1,7 ms** ; kerr-mini 2,35 / 2,59 ms, avec C13b″ 3,8 / 3,7 ms (M1 Max headless, 16 déc. 2026, e2e `stage0-styles`, profileur, sans A/A) ; *périmé* : 4,3–6,0 ms (D27, chaque arête dessinée deux fois, `terrainVertex` à chaque extrémité ; 4,69 ms au même e2e le 16 déc. avant C13b″ — la sonde du nombre de sommets tirés : 0,40 ms à zéro sommet, le coût suivait les 5,1 millions d'invocations) | A |
| C14 | `trace` / `trace (converging)` | `renderer.ts:6450` | trace `main` (`rt` ou `q`) ; **depuis le 23 déc. 2026, sous le raster de la Terre (profil Terre-raster, `NEAR_KIND` 1) : le ciel seul, `NEAR_GROUND` 0 — la marche du relief et l'ombrage du sol sont compilés dehors, le sol au-delà des anneaux étant dessiné par C6b (`farVs`), et sans la marche des nuages, `CLOUD_MARCH` 0 : il lit ceux de la passe `clouds` (sans cette passe — moins de 25 textures —, la marche reste) — et les astres sont ses couches z ≥ 1 (`renderer.discsInMain`)** ; temps réel : un rayon par bloc (en raster, `quality-policy.ts` `skyBlockFloor` : 16×16 sous 1,5 km ; au-dessus, depuis le 23 déc. 2026, 4×4 au plus fin de jour, 2×2 étoiles visibles, si C6b et la passe `clouds` tournent — avant, le régulateur allait jusqu'à un rayon par pixel, 7–10 ms d'un M1 Max en qualité « Temps réel » contre 0,9–2,6); **27 déc. 2026** : sous le raster, un rayon qui a touché le sol lointain sur la ligne d'horizon est marqué comme du sol (`RASTER_MARK`), il ne colore plus les seize rangées de ciel au-dessus ; **hors du raster de la Terre (en orbite, sur la Lune), le Soleil et la Lune de moins de 96 px ont aussi leurs couches z ≥ 1 dès que les rayons sont espacés (`lastBlock` > 1, `renderer.sparseDiscs`)** : le Soleil y manquait sur 16 à 24 images de 48 ; +0,00 ms en orbite, +0,06 ms sur la Lune (M1 Max, sonde `shuttle-sun`) | toujours, noyau compilé | groupe 0 + LUT → **`accum`**, **`moments`**, **`stamps`**, `stars`, `polAcc` | V/M |
| C15 | `trace (discs)` | `renderer.ts:6492` | trace `main` + `DISC_ONLY` ; **plus compilé dans le profil Terre-raster depuis le 23 déc. 2026 (C14)** | raster d'une clé sans genre proche, astres à l'écran | → `accum`… dans leurs rectangles | M |
| C16 | `stars (raster)` | `renderer.ts:6500` | trace `shadeStars`, un fil par étoile (≤120 000) ; depuis le 15 déc. 2026 une de plus, l'ISS en point (`renderer.issPointOf` : la case de réserve du catalogue, `sky.ts loadStarCatalogue`, sa magnitude écrite à chaque image quand elle fait moins d'un demi-pixel) ; et un groupe de plus (`STARS_MAX / 64 + 1`) : nos planètes de moins d'un demi-pixel au ciel à l'échelle absolue (`skyPhysical`), chacune à son pixel, son flux la partie éclairée de son disque intégrée (`pointFlux` : 4 × 4 points, à 3 % de la loi de Lambert à toute phase — un croissant de Vénus était noir, ombré à son seul point sous-observateur) × le gain des points (`ourPointGain`) — `farPoints` les laisse là : par le rayon d'un bloc, au gain des étoiles, Jupiter et Mars disparaissaient ou se dédoublaient au crépuscule (e2e `sky-photometry`, 15 déc.) ; le noyau passe de 0,3 k à 2,5 k lignes inlinées (`wgsl-inline-size`, Tarifa raster, `0e7f563a9` contre ce lot ; 84 % `shadeBody`), `main` 43 → 44 k, `discs` 30 → 31 k ; coût et compilation non mesurés | raster, étoiles splattées (dans notre univers, sautées sous `skyAnchorEV − 13,5` IL) | → `t.stars` | R |
| C17 | `earth raster: left pixels` | `renderer.ts` (`encodeTrace`) | trace `shadeMark` seul — **le noyau des rayons `shade` est retiré le 23 déc. 2026** : le matériau prenait tous ses pixels depuis J9, il était compilé à chaque lancement et jamais lancé | raster de la Terre, à toute cadence — **et à la cadence 1 depuis le 3 déc. 2026 : il ôte la marque ombrée d'une image passée là où la visibilité ne couvre plus rien (le ciel qu'un houppier a quitté — les copies en chevrons des panoramiques), son coût non mesuré** — **il marque aussi les pixels du matériau de la Terre laissés** (`RASTER_STALE`, l'albédo et la profondeur), que le `resolve` rebâtit | → `moments` des pixels laissés | M |
| C18t | `earth lite: tiles` | `system/lite-tiles.ts` `LiteTiles.encode` (appelé par `encodeLite`) | **le matériau du sol classé par tuiles (23 déc. 2026)** : un petit module à part — `sort`, un groupe de 8 × 8 fils par tuile, puis `launches`, un fil — lit la visibilité et range chaque tuile : **nue** (aucun pixel du décor, aucune piste ni feux d'approche — le test de `runwayPave`, élargi de 10 m et de 0,4 % de la distance ; depuis le 28 déc. 2026 jusqu'à 180 m de chaque côté de l'axe au moins, la bande sans lumière de ville — `runwayDark`), **entière**, ou **vide** (le ciel : dans aucune liste). Une seule liste, les nues par le début, les autres par la fin ; ses deux comptes devant elle | profil Terre-raster, genre Terre (`liteByTiles`) | distance de C6b, vue du raster, `P.runways` → `t.liteTiles.out` (deux lancements indirects, en lignes de 1 024 groupes) et la queue de `stamps`, que la liste de l'eau (C19t) reprend ensuite | S |
| C18u | `earth lite: under the near sea`, puis `earth lite: tiles left` | `LiteTiles.encode` (`low`, `again`), `encodeLite` | **le sol caché sous la mer proche (31 déc. 2026)** : les tuiles nues toutes plus près que la portée de la mer proche (`P.wake[0].y`) passent d'abord par `shadeLiteUnder`, qui ne tient que la sortie de `shadeLite` pour un pixel tout en eau sous cette mer ; `settle` relit ensuite les marques de l'image et rend au noyau du sol nu toute tuile dont un pixel n'est pas fini (rivage, hauts-fonds émergés) | la mer proche couvre quelque chose (`nearSea.covers` > 0), un fil par pixel (cadence d'ombrage 1), noyau compilé ; levier `liteUnderOn`. Kerr-mini, 31 déc. 2026, run `under-1` : −4,3 ± 0,3 ms d'image en eau seule, −2,4 ± 0,3 à la plage ; M1 Max bridé, −1,3 à −2,5 ms | visibilité, vue, `P`, `stamps` → `accum`, `moments`, `stamps` ; `t.liteTiles.low` (liste et lancement) | S |
| C18 | `earth lite (raster)` / `body lite (raster)`, puis `earth lite: light`, `earth lite: finishing` | `encodeLite` | trace `shadeLite`, **28 déc. 2026 : pas de lumière de ville dans la bande d'une piste (`runwayDark` : 0 à moins de 150 m de l'axe et de 60 m des bouts, entière 30 m plus loin ; le raster et le sol tracé) — la carte de nuit, ~500 m par texel, y est au plus clair des feux de la piste, et la route de service le long de la Shuttle Landing Facility brillait comme une avenue ; coût non mesuré (une comparaison par piste)** ; **23 déc. 2026 : la photo cherchée en une seule marche, du premier niveau utile au plus grossier (`earthImageryAniso`, `imageryGrad` : deux boucles et quatre lectures avant), les trois lectures d'une falaise hors de la boucle commune : `earth lite (raster)` −12 % à l'aéroport de Nice, −14 % à la côte, −17 % dans les Alpes (M1 Max froid, 1800 × 1168), −7 à −16 % sur RTX 4060, compilation égale ; 23 déc. 2026 : dans `earth lite: light`, les cartes d'ombre des arbres et des bâtiments lues à moins de 750 m seulement (leur fondu les éteint au-delà) et là où il reste du Soleil : −4 % de cette passe dans les Alpes, rien de net à la côte (M1 Max) ; 23 déc. 2026 : la neige de saison pas calculée à plus de 800 m sous sa limite (`seasonSnow`) : −6 % de cette passe à la côte et −4 % à l'aéroport de Nice (M1 Max chaud, 1800 × 1168), −7,5 % à l'aéroport sur RTX 4060 (1,40 → 1,30 ms), ≈ 0,3 et 0,1 ms, image au niveau du témoin, Alpes en janvier comprises ; compilation 2,95 → 2,98 s (bruit)** ; **la normale du maillage (trois rayons, une dizaine de lectures) calculée dans le matériau seulement où elle est lue — un maillage sans normale lissée, une face raide sous un pixel de 300 m (`STEP_FACE_M`, la portée du détail fin qui l'évite ; bornée à 1 m du 23 au 24 déc., ce détail se posait sur les facettes raides des Alpes) : avec la borne de 1 m, −2 % de cette passe (gain non remesuré depuis) à l'aéroport et dans les Alpes, rien à la côte à 60 m (M1 Max, 1800 × 1168), image au niveau du témoin** ; `TUNE_GROUND` (mesure) ; **en deux noyaux sur la Terre depuis le 23 déc. 2026 : l'entier (`LITE_TILES` 1) sur les tuiles du décor et des pistes, `shadeLiteBare` (`LITE_TILES` 2, 3,2 k lignes inlinées contre 9,1 k : ni arbres, ni ponts, ni bâtiments, ni pistes) sur les tuiles nues ; tant que le second compile, l'entier prend tout ; `renderer.liteBareOn` faux : de même (levier de mesure)**. Depuis J8-A (20 nov.), `liteLight` introduit progressivement la lueur urbaine des seuls bâtiments lointains entre 1,5 et 4 km de la caméra. L’émission des fenêtres suit toujours le matériau. Sous 2 m de pied de pixel à moins de 2,5 km, la chaussée de largeur mesurée conserve son matériau avec 25 % de la part photographique (RP1/RP2). **Différé (11 nov., `withLiteDeferred`, l'appareil prenant 37 textures)** : `shadeLite` ne fait plus que le **matériau** (`liteMaterial`, 6,7 k lignes inlinées) et écrit son enregistrement — 4 `rgba32float` `matOut0…3`, groupe 1 liaisons 14–17 : albédo et distance ; normale (oct), drapeaux (arbre, verre, classe, route, **eau : couvert sur 9 bits et genre sur 2, bits 13–23 — 24 nov. 2026**), lumières de nuit ; l'émission unique (transmission d'arbre, fenêtres, feux de piste) et la part d'orthophoto ; verre/AO de bâtiment ou pavage/couvert de route, humidité, ondes —, le pixel marqué `RASTER_MAT` (−11,5) ; `shadeLiteLight` (2,0 k lignes inlinées depuis le 24 nov. 2026 ; 2,5 k avant) relit (liaisons 18–21), retrouve rayon, point, lumière et empreinte, **prend l'eau que `shadeLite` a lue dans les drapeaux de l'enregistrement (`liteWater` n'y est plus rappelé : la passe −3,3 à −5,7 ms sur les vues de Paris, kerr-mini, voir « PERF — ponts et rues de Paris » en tête)**, éclaire (`liteLight`) et finit (`liteEpilogue`) vers `liteOut` ; mesuré forêt kerr-mini : 18,1 + 18,4 + 3,0 ms (39,5 contre 42,1) ; **découpé (11 nov., `tracer-source.ts` `withLiteSplit`)** : il écrit la radiance de surface et la distance dans `liteOut` (`rgba32float`, groupe 1 liaison 13, sa propre mise en page `liteLayout`) et marque le pixel `RASTER_SPLIT` (−9,5) ; `shadeLiteFinish` (trace, 0,8 k lignes inlinées ; 0,9 k depuis le 25 nov. 2026) met l'air et les nuages (`liteFinishAt` → `liteFinish`), `liteOut` lu à la place de la LUT (groupe 1 liaison 2) ; il remplit aussi les couronnes manquées sans sol derrière (`RASTER_SKY`, voir en tête : « Couronnes manquées ») ; les deux compilés par paire (`liteWithFinish`) — mesuré sur kerr-mini (Toulon, forêt à 120 m) : 46 → 41 + 3 ms ; Terre : un fil par pixel, chaque frame — **à une cadence > 1 (`earthRasterShading` « demi »… ; « auto » garde 1 sous le matériau), un fil par pixel du motif, serrés (`rasterPixel`), le matériau, sa lumière et sa finition lancés sur la largeur divisée ; les autres marqués par `shadeMark` (PLAN-J5 J5-6, 15 nov. : « demi » mesuré J0 −1,9 à −3,2 ms, les Maures −5,7 à −6,3, kerr-mini, A/B ×2)** ; **l'eau classée d'abord (`liteWater`) : la pleine mer profonde sort aussitôt ; la mer peu profonde aussi, après la seule lecture de l'imagerie (son albédo dans `accum`, `w` = 2)** (S2 et S3, 10 nov. ; `liteSkip` 2³⁰ l'A/B des deux) ; autres corps : `bodyLite` → `shadeNear`, dont la mer de Miller ombrée par le `seaShade` de la Terre (`SEA_ALIEN`, 10 nov.) ; à une cadence > 1 son `shadeMark` (mise en page `mainLayout`) dans la même passe, **le groupe 1 de la LUT relié avant lui** (11 nov. : le groupe 1 du matériau laissé lié invalidait la passe sur la Lune — erreur WebGPU à chaque image, vue par l'e2e `apprendre-vaisseaux`) | `shadeLite` compilé | → `accum`, `moments`, `stamps` | M |
| C18b | `sea surface` (rendu) puis `sea surface resolve` (calcul) | `encodeSeaSurface` → `TerrainRaster.encodeSea` | `terrain-raster.ts` `seaVs`/`seaFs` (CDLOD de `sea/surface-nodes.ts`, 16² quads par nœud, 200–900 nœuds) et `seaResolve` | Terre, sous 3 km au-dessus de la mer, FFT prête **et calculée pour cette image** (`seaFftLast` de l'image : plus de mer vue depuis 120 images, rien — revue G, 25 nov.), `seaSurfaceOn` (PLAN-MER-WEBGPU S2) | lit `moments` (pixels de pleine mer), la visibilité, la FFT, la table des rivages (une crête gardée devant le sol plus haut que les vagues, son point en mer : `seaCrestsOverLand` ; et devant la surface la plus proche — un arbre, un bâtiment —, `8d4e0be1`) → cible r32float + profondeur propres → `moments.y` (la distance de la surface déplacée) → `shadeWater` | W |
| C19 | `earth water (raster)` | `encodeLite` | trace `shadeWater`, pleine résolution ; **23 déc. 2026 : les hauteurs des chutes lues au bout du noyau, pour la seule eau intérieure, et chaque bruit de l'écume calculé là seulement où son poids n'est pas nul : −10 % de cette passe à la côte (2 km), −6 % à l'aéroport de Nice, −5 à −7 % pour C19c (≈ −0,4 et −0,2 ms ; M1 Max chaud, 1800 × 1168, rapport à C19d inchangée, `earth-views-ab`), l'image au niveau du témoin (côte 2 km et 60 m, aéroport, Niagara), compilation 2,02 → 2,01 s** ; `TUNE_WATER` (mesure) retire une partie du noyau à la compilation ; la distance de la surface lue dans `moments.y` (celle de `sea surface` où elle est dessinée) ; l'albédo du fond laissé par `shadeLite` (`accum.w` = 2) éclairé ici ; le SSR seulement à moins de 8 km d'une terre (`seaAllAround`, une lecture du masque de mer) ; **le SSR lit `moments`/`accum` d'autres pixels, dont ceux d'eau que cette même passe écrit (marque 4e30, autres groupes de travail, sans ordre) : cause des points blancs/cyan de la mer (M1 Max, 12 nov.) — écartés (`mk > 3e30`) depuis le 13 nov. (décision de Sam), toujours depuis le lot R1 (le levier `seaSsrSafe` retiré : `shadeWaterFinish`, qui finit des pixels d'eau en lisant les autres, a la même course)** ; **l'eau étagée, première étape (13 nov., `withLiteSplit`, décision 1 de Sam) : sa fin — l'air et les nuages, `liteFinish` — sortie du noyau : il écrit la radiance de sa surface et la distance dans `liteOut` (mise en page `liteLayout`, groupe 1 `lite`) et marque le pixel `RASTER_SPLIT_WATER` (−10,25 ; −10,75 si l'eau couvre plus de la moitié du pixel) — C19d les finit ; **E2 (13 nov.) : compilé avec `WATER_REFL_DEFER` (mise en page `waterLayout` : `liteOut` et `matOut0…2`, liaisons 13–16), il laisse les reflets de la mer à C19d — leur enregistrement dans les trois premières textures du sol différé** ; ses pixels ne sont plus lus par le SSR pendant qu'il les écrit (la course des points blancs disparaît par construction)** ; **la houle côtière (L1–L2) y coûte +2,0 / +2,2 ms sur une côte** (sonde `coast-swell`, toutes les passes relevées, kerr-mini, 15 nov., 0234f17c : allumée contre compilée hors, rien ailleurs) ; **sa passe à part (`shadeSwell`, J4-4) essayée et retirée** : −0,4 à +0,3 ms, le travail déplacé, pas réduit ([PLAN-J4 §10](PLAN-J4-VOLUMES.md)) ; **à demi-rythme depuis le 15 nov. 2026 (PLAN-J5 J5-5, `WATER_HALF`, réglage provisoire)** : un pixel sur deux par image (damier tourné chaque image), des groupes de 32 fils par tuile (`WATER_WG_Y` 4), le résultat écrit aussi au pixel voisin de la paire (l'historique a les deux en deux images ; le voisin ombré quand celui du damier n'est pas de l'eau) — **J0 −6,0 à −6,4 ms, à 30 m sur la mer −6,6 / −7,2 (kerr-mini), l'image la même** ; la moitié des fils d'un groupe de 64 sortis ne rendait rien (le coût suit les groupes) ; **confirmé par Sam le 15 nov. : le seul chemin, l'ancien et son levier retirés (J5-R2)** ; **sa finition (C19d) au même demi-rythme** (le pixel fini recopié au voisin) : J0 −7,4 ms en tout (48,1 contre 55,6) | Terre, noyau prêt, sa passe de finition compilée | → `liteOut`, `moments`… + mot « mer vue » → sonde de mer | W |
| C19c | `earth water open (raster)` | `encodeLite` | trace `shadeWater` compilé avec `WATER_OPEN` (entrée `shadeWaterOpen`) : les pixels de pleine mer — sans fond connu à 60 m, sans rivage à portée du lavis, pas d'eau intérieure —, le code des côtes et de l'eau intérieure retiré (PLAN-MER-WEBGPU S3) ; `shadeWater` les lui laisse (`P.seafft[0].x` = 2) ; **sa fin vers `liteOut` comme `shadeWater` (13 nov.)** | noyau compilé (après l'image), FFT de la mer active, `seaWaterOpenOn` | → `liteOut`, `moments` | W |
| C19t | `earth water: tiles` | `encodeWaterTiles` | **la classification de l'écran par tuiles, premier lot (13 nov., décision 1 de Sam)** : un petit module à part (`earth water: tiles`, un groupe de 8 × 8 fils par tuile 8 × 8) lit les marques de `moments` et liste les tuiles qui tiennent un pixel marqué eau (`RASTER_WATER`, (−8, −5] — dont les crêtes que `sea surface resolve` marque −5,25 sur le ciel et devant la terre) ; **depuis le 23 déc. 2026 (`system/screen-tiles.ts`, partagé avec C18t) : deux entrées, `sort` puis `launch` (un fil), qui range le lancement indirect en lignes de 1 024 groupes — avant, le compte était le seul `x`, et au-delà de 65 535 tuiles WebGPU ignorait le lancement sans erreur : la mer plein cadre d'un film du Studio en 3840 × 2160 (4K, ou 1080p au ratio 2 ; 129 600 tuiles) était noire (vu et corrigé, M1 Max, e2e `studio-sea-4k`, planche `docs/progress/rendu-video/mer-4k-tuiles.jpg`)** ; **le lancement en lignes ne coûte rien de mesurable : −0,03 ± 0,9 ms l'image en pleine mer (1920 × 1080, `83cb5e35d` contre `5913bd852`, 24 tours, les pages des deux versions échangées à mi-série). Toute l'eau du raster (surface, C19, C19c, C19d), l'image avec et sans elle : 15,2 ± 0,6 ms en pleine mer (32 400 tuiles, 60 tours), 11,3 ± 1,5 ms à Porquerolles (22 040 tuiles), −0,3 ± 1,4 ms dans les Alpes (≈ 620 tuiles ; témoin) — M1 Max chaud (pression Heavy, GPU ≈ 80 % de sa cadence), 23 déc. 2026, sonde `probes/water-cost`** ; le compte (le mot devant la liste, un fil au-delà sort) et la liste sont recopiés dans la queue de `stamps` (`copyBufferToBuffer`), où C19, C19c et C19d lisent leur tuile (`waterTilePixel`) : **ces trois passes sont lancées en indirect (`dispatchWorkgroupsIndirect`) sur les seules tuiles d'eau**. Plafond mesuré avant (règle 1, J0 sans eau, kerr-mini) : les trois passes lancées plein écran sans rien à faire coûtaient 0,86 + 0,77 + 0,51 = **2,1 ms** ; le module lui-même 0,21–0,23 ms. **Mesuré (A/B A B B A, kerr-mini, 13 nov., a5b2c60b contre l'arbre)** : sur J0 (presque toute la mer) neutre — GPU p50 57,15 → 56,9 ms, les passes de l'eau 12,3 → 12,05 ms ; **sur la terre** (le même vol parti de la plaine du Gapeau, `J0_START=43.12,6.13,300,20,140`) **50,45 → 49,3 ms (−1,15)**, les passes de l'eau 1,70 → 1,08 ms. **Une première version marquait les tuiles depuis les noyaux du sol (`shadeLite`, sa lumière) : +0,8 ms pour eux (A/B J0, deux fois), et les tuiles de crêtes seules oubliées — retirée** | eau du raster lancée | `stamps` (mots des tuiles) → liste, arguments indirects → `stamps` (liste) | W |
| C19d | `earth water: finishing` | `encodeLite` | **E2 (13 nov.) : trace `shadeWaterFinish`** où l'appareil prend l'enregistrement du sol différé — les reflets de la mer (`seaSSR`, les nuages reflétés) lus dans l'enregistrement que l'eau a écrit (`matIn0…2`, liaisons 18–20), ajoutés à leur poids, puis l'air et les nuages ; mesuré 3,0–3,1 ms sur J0 (kerr-mini), `earth water` 10,5 → 8,1 ms ; ailleurs `shadeLiteFinish` (le même pipeline que `earth lite: finishing`) relancé après C19/C19c : l'air et les nuages devant les pixels `RASTER_SPLIT_WATER` (`liteFinishAt`, sans mélange à l'historique, la marque d'eau gardée) ; plein écran, sortie immédiate ailleurs (la classification par tuiles la bornera) — **l'eau étagée, première étape, 13 nov.** ; **mesuré (A/B J0 A B B A, kerr-mini, 13 nov., 22c3179a contre l'arbre) : 0,83 ms ; `earth water` 12,48 → 10,62, `open` 1,42 → 1,12 ; GPU p50 −1,55 ms** ([PLAN-MER §6](PLAN-MER-WEBGPU.md)) | C19 lancée | `liteOut` (lu à la liaison 2) → `accum`, `moments`, `stamps` | W |

### D. Sonde de lumière du vaisseau (`dispatchEnv`, `renderer.ts:5251`)

| # | Libellé | Programme | Quand | Lit → écrit | Fam. |
|---|---|---|---|---|---|
| D1 | `ship probe: trace` | trace `env`, 1 texel sur k×k de 256×128 (tant que le noyau `env` de la clé courante compile : le dernier compilé, si sa clé ne diffère que par les bits 4096, 8192 ou le réglage — 13 nov. 2026) | vaisseau, engins ou marcheur affichés, **ou mer de la Terre en vue** (`seaHere`, `seaProbeOn` — PLAN-MER-WEBGPU S5 : le ciel que la mer reflète, tracé autour de la caméra) ; toutes les `envEvery` frames (≥ 2 en raster) ; sa lumière principale (`keyLight`, texels `ENV_W·ENV_H` +0/+1 ; **23 déc. 2026, noyau de la Terre : l'air devant le Soleil lu dans la table `sunThrough` au lieu d'une marche, l'ombre des nuages dans leur carte et, sans carte, par leur couverture 2D et les couches météo**) : sur la Terre le **Soleil incident** — la rangée `TABLE_SUN + 5` du sol, R3 —, le géométrique ailleurs ou sans rangée (PLAN-J3 J3-1, 13 nov. 2026) ; la clé du cache de la carte d'ombre de l'appareil (`shipKeyDir`) la même ; cinq texels de plus (+2…+6) : la sonde de J3-1 — la transmittance marchée (celle qui l'éclaire) et celle de la table du sol (`sunThrough`), à 0,2 % l'une de l'autre sur J0, 13 nov. ; la lumière du ciel sur une surface horizontale, celle du sol (`skyIrradiance`) et celle de la sonde de l'appareil (`renderer.readShipKey().air`) ; la direction « haut » dans les axes de la sonde (`renderer.readShipSky` : l'intégrale exacte côté CPU) ; **réécrite entière sur 4 images** quand le ciel change d'une demi-luminance ou, depuis le 14 nov., quand le Soleil tourne de plus de ¼° sur les axes du corps proche (`probeDrift`, `probeSunJump` — un saut d'horloge la laissait sur le ciel d'avant des minutes) | → `ship.envBuf` (`ENV_W·ENV_H + 7` vec4) | S |
| D2 | `ship probe: mips`, `ship probe: GGX`, `ship probe: SH` | `ship.wgsl` envCopy (× l'échelle de la sonde — la pré-exposition, `envBuf` + 8 : `envRaw`/`envSpec` en rgba16float tenues hors des sous-normaux ; lecteurs `envSpec`, `character.wgsl` `envSpecular` ÷ `sh[22]`, `seaSkyRadiance` ÷ l'échelle de la copie, `SeaFft.skyScale` → `seafft[0].y` — 13 nov., 29 déc. : ÷ `apScale()`, l'échelle de l'image courante, une chute d'exposition donnait une mer 2¹⁵ fois trop claire ; passes inchangées au bruit, mesuré)/envDown, envGGX, envSH (64 fils, bandes 0–2 ; **mesuré** 0,155–0,161 ms par passage, kerr-mini, 13 nov.) (envSH4, la bande 4 — `ship.skyBand4` —, retiré à J5-R, 15 nov. 2026) | sauté une fois sur deux à k = 4 | → `envRaw`, `envSpec`, SH → `TABLE_SH` | S |

### E. Reconstruction, composites, optique (`encodePost`, `renderer.ts:7514`)

| # | Libellé | Programme | Quand | Lit → écrit (consommateur) | Fam. |
|---|---|---|---|---|---|
| E1 | `polarization` | `post.wgsl` `polgrid` | `s.polarization` | `accum`, `polAcc` → `polGrid` | R |
| E2 | `gather` | `gatherH` | vue live | `accum`, `stamps`, `moments` → `gather` | R |
| E3 | `resolve` | `resolve` ; **27 déc. 2026** : les coins de bloc du sol ou d'un astre sont écartés à toute taille de bloc ; ses échantillons valides vont de `min(validFrom, frameStamp)` : ceux de l'image en cours ne sont jamais périmés | toujours | → **`hdr` mip 0** rgba16f | R |
| E4 | `denoise` ×4 | `atrous` | convergence ≥ 2 spp ou offline | `hdr` ↔ `denoise` | R |
| E9 | `occlusion depth` | `occlusion` | toujours ; **avant le temporel depuis J1-5** (12 nov. : l'appareil s'y teste et s'y écrit) | `moments`, `stamps`, nuages → **`sceneDepth`** f32 → l'appareil, tous les composites ; **26 déc. 2026 (N23)** : le sol du raster garde sa profondeur et ne borne plus le ciel voisin (`ofRaster`) | R |
| E12a | `ship: shadow map`, `ship: shading (MSAA)` (**4 à 5 ms sur kerr-mini pour son MSAA 4×**, mesuré le 14 nov. par `SHIP_MSAA` 1 contre 4 — PROBLEMES), `ship: own mask`, **`ship: motion`**, **`ship: into the scene`**, `ship: hull distance`, `ship: thrusters and plasma` | `ship.wgsl` (`ship.ts` `encodeShip`, `encodeCompose` ; `renderer.ts` `encodeShipNow`) | **PLAN-J1 J1-5 (12 nov.)** : image vivante, `renderer.shipInScene` (allumé), les pipelines de la composition compilées (async, sinon E12) | comme E12 — **et, depuis PLAN-J3 J3-2 (13 nov.), la coque (`fs`), les traînées (`trailFs`), les flammes (`plumeFs`), le halo des feux (`lampFs`, transmittance seule) et les verrières (`fsJetGlass`) vus à travers l'air de leur distance** : la table aérienne du traceur (`aerialTex`, liaisons 41–43 de `ship.wgsl`, `shipAir` : c × T + L × alpha, au-delà de 50 m), sa portée et l'échelle en `sh[12]` (écrites par `keyLight` dans `envBuf` + 7, recopiées par `envSH`), `S.air.z` 1 quand la table est écrite cette image (`renderer.shipAirAllowed`) ; les traînées sans leur ancien `exp(−d/120 km)` —, puis `ship: motion` (hors cockpit : les maillages opaques une fois, une seule échantillon, la pose d'avant par clé d'instance — `motionVs/motionFs` → boîte `rgba32float` : px vers l'image d'avant, z 1 / 2 sans historique + 4 × instance, distance [M]) ; `ship: into the scene` (`composeColor`, `composeSurface`, sur la boîte) : où l'image de l'appareil est opaque (alpha 1 et surface du mouvement), sa couleur → **`hdr`** (avant le temporel), sa distance → `sceneDepth` (min), les étoiles splattées dessous effacées (`stars`) ; son mouvement (w 1 : l'appareil ; z 1, ou 2 depuis le cockpit — sous son masque, sans historique) → `terrain raster motion` ou, sans visibilité de la Terre, **`craft motion`** (cible du renderer) ; son identité (objet 2²⁰ − 1 − instance, génération `ship.craftGen`) → `terrain raster identity`  (copiée entière dans `resolved`, puis ces pixels effacés à 0 ; masque **`ship: in the scene`** effacé puis 1 là — lu là où l'appareil cache quelque chose : pluie, rayures de la verrière, cartes en surimpression, et pour épargner l'appareil de la brume de chaleur et de la profondeur de champ) ; poids de la frame ≥ 0,5 à ses pixels dans `temporal`/`taau` (`CRAFT_ALPHA` : déjà antialiasé par le MSAA, sans gigue — l'historique à 0,9 le ramollissait, −19 % de netteté mesurée). **Depuis le 25 nov. 2026** : les maillages du trafic (avions simples, navires, A320 gréé) dessinés à leur **niveau de détail** (`src/ship-lod.ts`, meshoptimizer par matériau et par pièce mobile, bords verrouillés, fait dans le worker CPU ; le plus grossier dont l'erreur reste sous `ship.lodPx` = 0,5 px là où il est ; jamais l'appareil piloté) — la même liste `draws` pour la profondeur préalable, l'ombrage, le mouvement et la carte d'ombre ; l'A320 du trafic dessiné gréé seulement si sa demi-longueur couvre 6 % de la demi-hauteur de l'image (`renderer.trafficRigShare`), sinon l'avion simple. **Depuis le 25 nov. 2026 aussi les structures des rampes d'approche** (maillages faits par le jeu, `ship.setDynamicMesh`, une instance par extrémité dotée d'un ILS). **Depuis le 5 déc. 2026 les objets 3D du SIG** (PLAN-GIS-VIEWER-AAA G4-3D : modèles KML/glTF/COLLADA et polygones extrudés, `src/gis/models3d.ts`, clés `gis:<objet>` — dans la caméra libre, et **depuis le 11 déc. 2026 (DS14) avec un appareil piloté quand « Données SIG » est allumé en vol** (`sim.ts` : `viewObjects` dans la liste du vol ; rien sinon, `GisModels.none()` remettant ses comptes à zéro ; un lancement du drone à Paris l'allume), **coût mesuré** sur le M1 Max chaud (e2e `title-drone`, 11 déc., `2de2a567d` + lot, la tour de l'exemple à 700 m vue FPV, 529 080 triangles, image GPU médiane, allumé/coupé ×4, la boîte J8 déduite) : **+10,0 ms** puis **+14,8 ms** (pression « Heavy ») ; kerr-mini non mesuré —, matériau 90 en couleur plate, **199** pour les couleurs de sommets glTF (RVB linéaire dans l'UV et le flottant de l'AO : les octets empaquetés du 90 rayaient une face en s'interpolant), ou **200 + couche + 64 × adressage** pour une image (`gisAlbedo`, liaison 44 ; 200…775 ; l'adressage glTF par axe — répété par l'échantillonneur, bloqué ou en miroir replié dans `gisWrap` —, la teinte du matériau cuite dans la couche ; un matériau double face redessiné dos à dos, une échelle négative retournée) ; les objets au sol (volumes extrudés, modèles) refaits sur le sol plus fin (`groundStamp`, 2 s après ; un modèle sans relire son fichier), leur pied descendu jusqu'au sol à sa place, 3 m dessous (la jupe `SKIRT_M` des bâtiments J8 : le relief dessiné diffère du relief du jeu de −0,5 à +1,3 m, mesuré par e2e le 5 déc.) ; 24 instances à 20 km au plus (la portée où la passe de l'appareil dessine les autres, `renderer.craftsShown` ; elle en dessine 40 en tout, `MAX_INST`), caméra libre sans appareil, par `sim.viewObjects`. **Depuis le 5 déc. 2026 au soir (G4-3D, 4ᵉ lot)** : un matériau double face ne redessine dos à dos que ses pièces ouvertes — une pièce (triangles joints par une arête, sommets soudés par leur position) fermée à 5 % d'arêtes libres près est dessinée une fois (`model-mesh.ts` `closedTriangles`, `CLOSED_OPEN_SHARE`) : la tour Eiffel de l'exemple, 545 000 triangles double face, en dessine 559 000 au lieu de 1,09 million ; **les bâtiments J8 sous un objet posé au sol sont retirés** (`system/building-masks.ts` : le contour au sol de l'objet — enveloppe convexe d'un modèle, anneaux d'une extrusion —, un bâtiment dont le centre de l'emprise y tombe : ses triangles proches dégénérés dans `nearCellArrays`, hors des contacts du marcheur et de l'index du miroir de l'eau, ses mots lointains — mur, toit, côtés — à 0 dans `building-far.ts` `put`) ; un changement de contour remet les cellules touchées (`renderer.remaskBuildings` : évincées puis redemandées au cache des pools, rien de relu) ; aucun masque en vol (`sim.viewObjects` vide) ; **le sursol des niveaux lointains (I6 : le modèle de surface de l'IGN sur le relief, z ≤ 13 — la vraie tour y est, en treillis) coupé sous les mêmes contours** (`building-masks.ts` `overgroundCut` : un texel dont le centre ou un coin tombe dans un contour, ou celui du centre d'un contour plus petit qu'un texel ; appliqué dans `earth-tiles.ts` `writeHeights`, le seul endroit où le sursol s'ajoute au sol ; à un changement de contours, les tuiles dessinées qui ont un sursol sous l'ancien ou le nouveau reposées depuis leurs hauteurs gardées, `remaskOverground` — sur le chemin empaqueté, une tuile sans son image gardée laissée telle quelle ; le sol CPU, `pubData`, garde son sursol) : sans lui, vu du Trocadéro, un bloc sombre et flou de ce sursol autour du deuxième étage une fois les boîtes J8 retirées (e2e gis-eiffel, 5 déc.) ; **les maillages `gis:` à leur niveau de détail** comme ceux du trafic (`ship.ts` `setDynamicMesh` → `lodsFor`, meshoptimizer dans le worker CPU, `ship.lodPx`) : la tour de l'exemple dessinée en 262 110 triangles du Trocadéro au lieu de 559 000 (e2e, kerr-mini) ; **sur un appareil de 16 textures échantillonnées par étage** (le minimum WebGPU : le SwiftShader de la CI, dont le pipeline de la coque a refusé la 17ᵉ, la liaison 44, du 5 déc. 17 h 27 UTC à son correctif), `ship.wgsl` compilé sans la liaison 44 (`ship.ts` `shipWithoutGisPictures`, `gisPicturesOn`) : les objets en couleur moyenne de leurs images. **Depuis le 5 déc. 2026 au soir (G4-3D, 5ᵉ lot), les objets SIG projettent leurs ombres** : comptés parmi les lanceurs de la seconde moitié de la carte d'ombre de la passe comme le trafic (`ship.ts` → `ship-casters.ts` `shadowGroup`, genre « craft » : celui que la vue regarde à moins de 4 km et ceux autour ; levier de mesure `ship.gisCast`) — ombrés par leurs propres pièces (le treillis sur ses étages) et leur ombre sur le sol raster et tracé (`trace.wgsl` `shipShadow`, `Params.seafft[3]`). **Depuis le 5 déc. 2026 au soir (G4-3D, 7ᵉ lot), ils reçoivent l'ombre du décor** : `ship.wgsl` `sceneSun` lit sur leurs pixels la carte du relief et des bâtiments vue du Soleil (`sunDepth` de C6c, liaison 45 `sunMap`, les deux cascades et leur fondu comme `sunShadowFarAt` du sol raster ; 3 × 3 texels, portée au pas des texels allongée sur une face rasante), là où la lumière clé est ce Soleil ; les axes de la Terre sur le repère C de la passe (`sim.ts` → `renderer.earthAxesCam`, `controller/netcraft.ts` `earthView`) et les lignes `TABLE_SUN` de l'image en cours dans l'uniforme (`S.sunAx`, `S.sunT` — `ship.ts` `setSceneSun`, rien quand la carte n'a pas été dessinée cette image) ; bit 4 de `flags.z` de l'instance ; levier de mesure `ship.gisSceneShadow`. Sur un appareil de 16 textures, la variante sans liaison 44 perd aussi la 45 (carte lue claire). **Coût mesuré** (kerr-mini, 5 déc., e2e `gis-eiffel`, vue figée du Trocadéro, dix états en miroir, image GPU p50) : l'ombre du décor sur la tour **+1,5 ms** au run `20261205-203935` (52,0 contre 50,5 ms, 1,5 aux deux passages), **−0,6 ms** au run `20261205-210018` (50,1 contre 50,7) : **sous le bruit de ces postes**, pas d'écart établi. Ce run donne aussi : drapé du contour +0,4, ombres propres +2,8, tour +6,7, couche cachée 41,0 ms — un état de la machine plus rapide que le run `-194648` (55,3 ms cachée) ; les écarts des deux runs diffèrent (drapé 2,9 contre 0,4, ombres 0,9 contre 2,8) : ces petits postes sont à ±2 ms d'un run à l'autre, seul l'écart à l'intérieur d'un run compte. **Sous un objet posé, les réverbères et les éoliennes du décor sont retirés aussi** : la requête de la scène porte les contours (`SceneryRequest.masks`, la scène refaite quand ils changent — `gm<révision>` dans sa clé —, ~30 s sur kerr-mini à Paris, l'ancienne dessinée jusque-là), le worker saute les réverbères de rue et les éoliennes d'Overture/OSM dedans (`lampsMasked`, `turbinesMasked` : les deux éoliennes du 2ᵉ étage de la vraie tour plantées au sol entre ses piliers), **et depuis le 12 déc. 2026 (PLAN-DRONE-AAA D4) les arbres de la forêt** (`treesMasked`, les candidats refusés par `growForest` et l'assemblage des cellules préparées : un scan de drone porte ses propres arbres — l'e2e `drone-scan` posait l'œil de son pied derrière un arbre du jeu planté dans l'emprise ; coût non mesuré, aucune passe nouvelle) ; les réverbères lointains (`street-far.ts`) enterrés à −10 km, leurs cellules remises au changement. **Coût de la tour de l'exemple, mesuré** (kerr-mini, 5 déc., e2e `gis-eiffel` run `20261205-194648`, ciel clair, vue figée du Trocadéro, 1440×900, quatre états en ordre miroir, image GPU p50) : couche cachée 55,3 ms ; tour sans ombres 63,4 (**+8,1 ms la tour**, 262 110 triangles à son niveau de détail, MSAA 4×) ; avec ses ombres 64,3 (**+0,9 ms**) ; sélectionnée 67,2 (**+2,9 ms le drapé** de son contour, `gis drape`). Le premier relevé (+10 ms, couche montrée et sélectionnée contre cachée, 597601623 + lot) est périmé : il mêlait tour et drapé ; le poste `gis drape` de ~9 ms lu alors était un horodatage d'Apple chevauché (l'écart d'image : 2,9 ms). **Coût de la liaison 44 et du cas des images pour les autres appareils : rien de mesurable** — A/B kerr-mini, 5 déc., `ab-commit` 782783e05 (A, sans) contre f790a9fd8 (B), `traffic-cost` final à SFO (13 avions), A B B A : `ship: shading (MSAA)` 63,28 / 63,01 contre 62,58 / 63,40 ms (horodatages d'Apple chevauchés : comparables entre eux seulement), image GPU p50 85 / 84 contre 85 / 84,9 ms ; le repli d'adressage et le cas 199, ajoutés après, non mesurés ; le coût des objets eux-mêmes non mesuré). **Transparences des objets SIG (G4-3D, 5 déc. 2026 UTC)** : un matériau MASK ou BLEND (glTF ; transparence COLLADA) porte son « mot d'alpha » dans le flottant d'occlusion de ses sommets (`model-mesh.ts alphaWord` : 1 opaque, 2 + seuil masqué, 4 + alpha fondu) ; `fs` coupe ses pixels (`gisKeep` : le seuil sur l'alpha de l'image, comparé comme glTF le fait ; le fondu par un tramage ordonné — bruit à gradient entrelacé décalé chaque image par `S.air.y` — que l'historique de la scène moyenne, sans tri ni mélange) ; **les maillages qui en portent un** (`Mesh.cut`, posé par `setDynamicMesh`) passent la profondeur préalable, la carte d'ombre et `ship: motion` par **trois pipelines à part** (`depthCutVs/Fs`, `shadowCutVs/Fs`, `motionCutVs/Fs` : matériau, mot et UV portés, `gisCut` ; liaisons 0, 12, 16, 44, plus 1 pour l'ombre et 30 pour le mouvement), les autres maillages gardant leurs passes sans fragment ni `discard` ; **compilées en asynchrone au premier tel maillage** (`cutPipesFor`), dessinés opaques d'ici là ; levier de mesure `ship.debugSkip` `"gis-cut"`. Vu par e2e `gis-alpha` (kerr-mini) ; **coût non mesuré**. **Animations glTF des objets SIG (G4-3D, 5 déc. 2026 UTC)** : les sommets restent au repos dans leur tampon ; chacun porte son **groupe de pose** (le nœud animé le plus proche au-dessus de son maillage, 0 immobile, 64 au plus par modèle) dans les huitièmes du flottant d'AO (`model-mesh.ts` : AO = 8 × groupe + mot d'alpha ou bleu ; `ship.wgsl` `gisGroup`, `jetAo` le retire) ; la carte de chaque groupe (global animé × global au repos inversé, ramené au repère de l'instance — `gis/animation.ts` `instanceMaps`) évaluée sur le CPU chaque image (`models3d.ts`, `gis/anim-play.ts`) et écrite dans **`instBuf` après les poses du trafic** (`GIS_NODE_AT`, 192 enregistrements partagés, puis 192 pour l'image d'avant — `writePrevPoses`, par clé d'instance) ; `flags.w` de l'instance donne le premier ; `shipPos` (profondeur, ombrage, ombre, découpe), la normale par les cofacteurs (`gisNormal`), `motionVert` la place d'avant par la carte d'avant (le mouvement propre des pièces dans `ship: motion`). Un maillage animé n'a pas de niveaux de détail (la simplification souderait des pièces qui se séparent) ; ses bornes couvrent la portée de ses pièces sur ses clips (`animReach`, 48 instants par clip, +5 %). Aucune passe ni pipeline nouveaux. Leviers de mesure `ship.debugSkip` `"gis-anim"` (au repos), `"gis-anim-motion"` (sans leur mouvement propre). **Coût non mesuré**. **Depuis le 10 déc. 2026 (PLAN-DRONE-AAA D2, branche `sig-drone`), le drone d'une trace rejouée** : `gis:drone-model`, un quadricoptère générique fait dans le code (`src/gis/drone-model.ts`, 940 triangles, matériau 90 en couleur plate, deux pales opaques par rotor sous un disque de flou au mot d'alpha 4,25 — tramé, donc par les pipelines de découpe), une instance posée à la pose de la lecture par `sim.viewObjects` (avec ou sans appareil, le SIG montré) ; non dessiné quand la caméra est à sa nacelle ; levier de mesure `ship.debugSkip` `"drone-model"`. Vu par e2e `drone-play` (poursuite, autour, tour : A/B de ses pixels). **Coût non mesuré**. **Depuis le 10 déc. 2026 (PLAN-DRONE-SIM-AAA DS2b, branche `drone-sim`), le drone piloté** : l'appareil `drone` a pour maillage ce même quadricoptère fait dans le code (`ship.ts` `loadVessel` → `setDynamicMesh("drone", …)`, ses disques tramés par les pipelines de découpe comme ceux de `gis:`), dessiné comme tout appareil piloté. `loadVessel` nomme désormais chaque appareil (un identifiant inconnu prenait le maillage de l'Endurance). **Depuis DS2c (10 déc. 2026, même branche), son modèle est celui de sa famille, fait depuis son châssis** (`src/drone/model.ts` `droneMesh`, primitives communes avec le drone rejoué dans `src/drone/mesh-kit.ts`) : pour le FPV 5″ un châssis en X de 1 784 triangles (matériau 90 en couleur plate ; trois pales opaques par hélice sous un disque tramé au mot 4,25, par les pipelines de découpe), son dessous à la profondeur de contact du vol (−25 mm), ses hélices du diamètre et aux rotors du préréglage, sa caméra relevée de l'angle du préréglage (la monture `cockpit` à sa lentille) ; whoop (conduits, 2 552 triangles) et photo (le quadricoptère rejoué mis à l'échelle) prêts pour DS8. Aucune passe ni pipeline nouveaux. **Vu en page** par l'e2e `drone-model` (M1 Max, sans fenêtre, 10 déc. : poursuite et trois-quarts au sol et en l'air, A/B de ses pixels par `ship.debugSkip "hull"`, 4–7 % du centre de l'image ; le tramage des disques seul change d'une image à l'autre). **Coût non mesuré**. **Depuis DS2e (10 déc. 2026, même branche), sa vue FPV a le champ de sa caméra** (110° en largeur, 83,5° en hauteur au 16:10 ; `camera.droneLens` → `viewPoseOf({fov})`, comme la lentille de la GoPro), `settings.fov` gardé pour les autres vues ; le HUD de vol n'est pas dessiné tant que le drone est piloté (il projette avec `settings.fov`), son OSD est en DOM (`ui/drone-osd.ts`). Aucune passe ni pipeline nouveaux ; coût non mesuré. **Depuis le 10 déc. 2026 (PLAN-DRONE-AAA D4), les scans de drone** : un modèle SIG comme les autres (son niveau 0, ses niveaux de détail faits par `ship-lod.ts`), ses images KTX2 dans le tableau compressé (liaison 46, matériaux 800…1951 — §4.2), non éclairé ; il masque les bâtiments J8 sous l'**emprise de son manifeste** (`service.scanFootprint`) bien qu'il soit placé en altitude absolue (`models3d.ts`, `scan`), **par chevauchement** (décision de Sam, 10 déc. : un bâtiment proche ou lointain dont 30 % de la boîte — 5 × 5 points, la boîte est-nord des proches, la boîte orientée des fiches lointaines — tombe dans l'emprise sort aussi, son centre dehors ou non ; `building-masks.ts` `OVERLAP_SHARE`, les autres objets SIG gardant la règle du centre). Aucune passe ni pipeline nouveaux. **Coût mesuré** (e2e `drone-scan`, image GPU médiane, profileur coupé, montré/caché ×4, le bâtiment J8 remplacé déduit, caméra libre sans autre objet — l'allumage de la passe compris) : scan synthétique, 3 074 triangles à 137 m, +2,2 à +3,2 ms sur le M1 Max (runs `20261210-050655`, `-051446`, `-054057`), +5,6 et +6,4 ms sur kerr-mini (`20261210-063316`, `-064017`) ; un vrai scan d'ODM, 86 954 triangles à 186 m et 32 images, +3,3 à +8,2 ms sur le M1 Max (trois runs). **Depuis le 11 déc. 2026 (PLAN-DRONE-SIM-AAA DS10, branche `drone-sim`), les courses de drone** : les portes d'une course (`src/drone/gate-model.ts` `gateMesh`, un cadre rembourré de barres et deux pieds jusqu'au sol, matériau 90 en couleur plate — départ en damier, prochaine porte verte, les autres orange —, ~300 triangles, clés `race:<course>:<porte>:<aspect>`, faites une fois par aspect) et le fantôme du meilleur tour (`ghostMesh` : le modèle du drone piloté, tous ses sommets au mot d'alpha 4,45 — tramé, par les pipelines de découpe —, clé `gis:race-ghost:<châssis>`), des instances posées par `controller/dronerace.ts` `droneRaceObjects` (dans `sim.ts`, avec les autres objets de la Terre, en vol comme en caméra libre ; 6 portes et 1 fantôme au plus). Aucune passe ni pipeline nouveaux. Vu en page par l'e2e `drone-race`. **Coût non mesuré**. **Depuis DS10b (11 déc. 2026), la cible du défi noté** : `padMesh` (une plaque carrée posée au sol, bordure orange, croix blanche, 2 × le rayon de côté, matériau 90), clé `lesson:pad:<rayon>`, une instance posée par `controller/dronelesson.ts` `droneLessonObjects` (aux mêmes endroits de `sim.ts`), seulement quand le sol sous elle est lu. Aucune passe ni pipeline nouveaux. Vu en page par l'e2e `drone-lessons`. **Coût non mesuré**. **Depuis DS11 (11 déc. 2026), le drone des autres pilotes d'une salle** : dessiné parmi les autres appareils de la salle (`renderer.netShips`), son maillage celui de son châssis — lu dans son échantillon (`net/proto.ts` `DroneVisual.preset`) —, `droneMesh` fait une fois par châssis sous la clé `drone:<châssis>` (`ui/netsession.ts`, `ship.setDynamicMesh` ; ses disques tramés par les pipelines de découpe comme ceux du drone piloté), `netOthers[].mesh` en plus de `id` (le rayon de sa coque reste celui de `drone`). Aucune passe ni pipeline nouveaux. Vu en page par l'e2e `drone-room`. **Coût non mesuré** | M/S **29 déc. 2026** : l'affichage lit l'image de l'appareil un pixel à l'intérieur de sa boîte (`ship.ts` `innerBox`, écrit dans `D.ship`) — la texture garde hors de la boîte des images d'avant, et le filtre d'agrandissement en mêlait une part le long du bord (un trait sombre d'un pixel autour de l'appareil) ; quelqu'un à pied, la coque ne reflète plus l'image à l'écran (`S.air.x` 2 : la sonde seule), elle prenait les couleurs de l'astronaute. Aucune passe ni pixel de plus. **Son image, lue** (31 déc. 2026) : la texture garde le dernier appareil dessiné ; hors des groupes de liaison, tout lecteur passe par `renderer.craftImage` (nul si aucun n'est dessiné, `craftDrawn`, qui fait aussi `D.lod.y`) — e2e `craft-hidden`. |
| E5 | `temporal` (2 sites : temps réel et passage de relais, temps additionnés) | `temporal` | live, reprojection (un pixel de maillage mobile : par son mouvement — `terrain raster motion`, liaison 49, J1-2 ; un pixel qu'un mobile couvrait à l'image d'avant et plus maintenant, ou une voiture ramenée par sa boucle — z 2 — : sans historique, `motion, the frame before`, liaison 50 ; **un pixel de l'appareil — w 1, J1-5 — : neuf, entier, sans albédo du sol, voisinage 3 × 3 au pixel ; au passage de relais, lui et ceux qu'il couvrait : l'image de la frame** ; **rejet par identité** — `renderer.identityReject`, **allumé par défaut depuis le 12 nov. (piste (b) de Sam)** — : un pixel **mobile** (l'appareil, une voiture : mouvement z 1) dont le mot d'identité n'est dans aucun des 3 × 3 autour de son historique dans `identity, the frame before` (liaisons 51, 52) : sans historique ; le décor immobile garde le sien, sauf à l'image où une **nouvelle publication du décor** est dessinée (génération changée, `TA.pFwd.w`) : ce qui apparaît ou disparaît voit le poids de son historique coupé au quart (compte `idRejects`, 8 mots, liaison 53, `renderer.identityRejects()`)), historique valide ; **J2-0 (12 nov.)** : avec `renderer.stageProbe` (diagnostic éteint par défaut), une copie non chronométrée de `hdr` mip 0 juste avant la passe → `stage probe: shade` (rgba16f W×H, créée à la demande ; lue par `renderer.sceneStages()` avec `hist[idx]` et `taau.out` : l'image avant/après le temporel et après la TAAU, dans une soumission) | `hdr`, historique → `hist`, `alb` | R |
| E6 | `taau` | `taau`, **à la taille de la toile** | toile > cible × 1,01 ; un pixel de maillage mobile reprojeté par son mouvement (`terrain raster motion`, liaison 49, J1-2) ; désoccultation par le mouvement de l'image d'avant (liaison 50) ; **l'appareil (w 1, J1-5) : ses 3 × 3 pixels internes pris comme échantillons de la frame, à leur centre (sans gigue)** ; rejet par identité comme `temporal` (éteint par défaut) ; **24 déc. 2026 : les pixels internes autour d'un groupe de 8 × 8 lus et convertis une fois pour ses 64 pixels** (`taauFill`, mémoire de groupe, 10 × 10 au plus — `tests/taau-group.test.ts` ; la passe exige donc une toile plus fine que la cible), mesuré M1 Max, 1080×701 → 1800×1169, même image, passes appariées : 1,16–1,68 → 0,86–1,18 ms ; compilation à froid 450 → 466 ms | → `taau.out` → display | R |
| E7 | `stars` | `stars` | étoiles splattées (sinon copie hist→hdr) | → `hdr` | R |
| E8 | `motion blur` | `motionBlur` | `s.motionBlur > 0` (éteint par défaut) ; un maillage mobile et l'appareil (J1-5) par leur propre mouvement (liaison 49) | → `hdr` | R |
| E10 | station (3 passes, non chronométrées ; **+ `station composite (shown)` quand le suréchantillonnage temporel tourne**, 4 déc. 2026) | `station.wgsl` (`station.ts`, la boîte, ses pipelines et la composition partagés avec E10b : `src/meshbox.ts`, 24 nov. 2026) | ISS affichée, < 3 000 km de la Terre | `sceneDepth` → `hdr` ; **et → `taau image`** (la boîte, rendue à la résolution du rendu, composée une seconde fois dans l'image affichée, lue bilinéairement à `k` = largeur affichée / rendu — `compositeMeshBox(…, { out, k })`, instance 1 de `compVs`/`compFs`). Avant : dessinée après E7/E8, la station n'entrait que dans `hdr` ; l'image du TAAU, faite avant elle, était seule affichée dès que le rendu était sous le canevas — **l'ISS absente du jeu** dans tous ces cas (vu le 4 déc. 2026 sur kerr-mini, films d'amarrage ; A/B `tmpprobe-dock-aim` : TAAU 0,75 → absente, TAAU éteint 0,75 ou natif 1 → présente). Coût de la composition en plus non mesuré. **26 déc. 2026 (PLAN-NAVETTE N12)** : l'uniforme de `station.wgsl` porte jusqu'à 7 lampes (`lampN`, `lamp[7]`) : par nuit, les projecteurs de la soute de la navette et ses propres lampes l'éclairent (zéro lampe de jour : la boucle est vide) ; de même `S.flood` passe à 8 places dans `ship.wgsl`. Coût non mesuré | M |présente). Coût de la composition en plus non mesuré | M |
| E10b | JWST (3 passes : `jwst: shadow map`, `jwst`, `jwst composite`, non chronométrées) | `jwst.wgsl` (`src/jwst.ts`, `src/shaders/jwst.wgsl`, boîte commune `src/meshbox.ts`) | JWST affiché (`s.jwst`), **prêt** (rien sur le GPU avant l'approche : module, 3 pipelines **asynchrones** et maillage créés à < 100 000 km — `JWST_PREPARE_KM` —, depuis le 24 nov. 2026 ; avant : 3 pipelines synchrones et une ombre depth32 2048² de 16 Mio au constructeur du renderer), < 2 000 km, **rayon apparent ≥ 1 px** (`JWST_MIN_PX` : au-delà de ~7 km à 1 440 px et 60° il est sous le pixel — avant, les trois passes tournaient jusqu'à 2 000 km) ; `jwst: shadow map` **seulement à ≥ 24 px de rayon** (`JWST_SHADOW_PX` ; texture créée là) et **redessinée seulement quand la direction du Soleil dans le repère du télescope bouge de plus de 2·10⁻⁴ rad** (la carte est faite dans le repère du modèle, `lightM` ; elle change avec son roulis lent, pas avec la caméra) ; maillage, ombre et boîte libérés après 120 s au-delà de 300 000 km (pipelines gardés). Lit le traqueur de JWST sans le déplacer (`jwstTrack.peek` ; seul `sim.ts` → `jwstFollow` l'avance). **Non mesuré** (aucune A/B GPU de ces portes) | `sceneDepth` → `hdr` ; **et → `taau image`** quand le TAAU tourne (même correctif qu'E10, 4 déc. 2026 ; `jwst composite (shown)`) | M |
| E10b-2 | SOHO (3 passes : `soho: shadow map`, `soho`, `soho composite`, non chronométrées une à une ; 25 déc. 2026) | `src/shaders/soho.wgsl` (`src/soho/renderer.ts`, boîte commune `src/meshbox.ts`) | SOHO affiché (`s.soho`), prêt (à < 100 000 km, ou à l'entrée de sa visite), < 2 000 km, rayon apparent ≥ 1 px. 29 pièces placées chacune (`src/soho/pose.ts` : panneaux, antenne, vue éclatée), trois niveaux de détail (197 612 / 27 665 / 3 628 triangles, à 150 et 28 px) ; l'étage Centaur a les siens (54 143 / 7 580 / 1 776), tirés à part, seulement du 2 déc. 1995 08:19 à 10:50 UTC (son coût : non mesuré). Ombre 2048² redessinée seulement quand le Soleil ou une pièce bouge. Profondeur en perspective (celle de JWST, linéaire, s'interpole mal sur un grand triangle vu de près). Le Soleil est masqué par la Terre (`src/system/sunshade.ts`, lu aussi par JWST). Libéré loin, comme JWST. **Coût, de près, plein écran 1080p (M1 Max, 25 déc. 2026, chaud, A/B entrelacé sonde montrée / cachée, e2e local) : 0,1 à 0,75 ms selon le plan, écarts A/A ±0,5 ms ; image entière ≈ 9 ms** | `sceneDepth` → `hdr` ; et → `taau image` quand le TAAU tourne | M |
| E10b-3 | `miller: under the wave` (2 ou 3 passes sous le même libellé, 1ᵉʳ janv. 2027) | `src/shaders/under-wave.wgsl` (`src/sea/under-wave.ts`) | sur la planète de Miller, caméra libre (sans vaisseau), quand la vague géante arrive à moins de 0,6 m de l'œil ou le couvre (`underWaveAt`) ; module et pipeline créés quand la vague monte à moins de 120 m sous l'œil (`waveComing`, asynchrone : ≈ 10 s d'avance), jamais ailleurs, sur la vue en direct seulement. D'abord l'eau (`waterFs` : ce qu'elle renvoie, la surface vue de dessous, les rayons) une seule fois dans sa propre image, deux fois moins large et moins haute que la plus grande à couvrir ; puis, sur chaque image finie, sa pose (`fs` : la ligne d'eau sur l'objectif, en pleine définition) et 2 048 poussières (`speckVs`) ; l'optique, les caustiques et les poussières suivent la mer proche (`vendor/overclock`, MIT). Aucun noyau du traceur n'est changé. Mesuré seul, hors du jeu (M1 Max, 1ᵉʳ janv. 2027, 1600×900 et 900×506, sans les poussières) : 0,34 à 0,64 ms ; avant, tout en pleine définition sur les deux images : 1,3 à 2,8 ms. Dans le jeu, sans chrono GPU (intervalles entre images, effet allumé et éteint en alternance, 3200×1800, quatre fois les pixels du jeu) : 0,5 ms, A/A 1,3 ms. Le profileur du jeu en dit 14 ms : sur Apple, le chrono d'une passe de dessin compte aussi la fin des calculs qui la précèdent. kerr-mini non mesuré | uniforme de 80 flottants (caméra, eau, harmoniques de la sonde de lumière de Miller) → sa propre image `rgba16float` → `hdr`, et → `taau image` quand le TAAU tourne | M |
| E10c | Camp de Brand sur Edmunds (3 passes : `edmunds camp: shadow map`, `edmunds camp`, `edmunds camp composite`, non chronométrées) | `jwst.wgsl` (`src/camp.ts`, `src/shaders/jwst.wgsl` avec matériaux émissifs `4`/`5`, boîte commune `src/meshbox.ts`) | Près d'Edmunds (`-4° S, 123° E`, terrasse aplanie à 380 m), **prêt** (rien sur le GPU avant l'approche : 3 pipelines **asynchrones** et maillage procédural CPU créés à < 50 km — `CAMP_PREPARE_KM`), < 25 km (`CAMP_DRAW_KM`), rayon apparent ≥ 1,5 px ; `edmunds camp: shadow map` à ≥ 24 px ; buffers GPU libérés après 60 s au-delà de 80 km (`CAMP_RELEASE_KM`). **Non mesuré** | `sceneDepth` → `hdr` ; **et → `taau image`** quand le TAAU tourne (`edmunds camp composite (shown)`) | M |
| E10d | Nuages volumétriques 3D d'Edmunds (3 passes : `edmunds clouds march`, `edmunds clouds composite`, `edmunds clouds composite (shown)`, non chronométrées) | `edmunds-clouds.wgsl` (`src/edmunds-clouds.ts`, `src/shaders/edmunds-clouds.wgsl`) | Près d'Edmunds (< 32 km, préparé paresseusement < 45 km), piloté par tout le système météo de la Terre (`weatherHere` + `weatherGpu` → 3 couches volumétriques, rideaux de pluie, brouillard de vallée). **Place (21 déc. 2026) : la dernière des couches d'Edmunds**, après les décors (E10f), les arbres (E10e), le camp (E10c) et leurs fusions de profondeur (E10g), quand ces fusions tournent (`layerDepth.ready` et pas `edmundsSkip` 64) : la marche s'arrête à la surface de chaque couche, le brouillard, la pluie et un plafond bas passent devant les arbres plus proches qu'eux, les nuages du ciel restent derrière. Avant, dessinés en premier, les couches pas encore dans `sceneDepth` : tout arbre, si loin qu'il soit dans le brouillard, restait net par-dessus (vu sur les images fixes de « This is Edmunds », preset `fog` dans la galerie du canyon ; corrigé, revu sur la même vue). Sans les fusions, toujours en premier. Preuve de l'ordre : `tests/layer-depth.test.ts`. **Non mesuré** (le coût de la marche ne dépend pas de sa place ; elle s'arrête plus tôt devant un arbre) | `sceneDepth` (avec les couches) → texture demi-résolution `rgba16float` → `hdr` et `taau image` | M |
| E10e | Forêt 3D K2, rochers PBR, particules atmosphériques & oiseaux d'Edmunds (passes `edmunds forest shadow map`, `edmunds ground shadows`, `edmunds 3d forest`, `edmunds 3d forest (shown)` + impostors 430 m–18 km + 900 particules + 1 032 oiseaux/nuées, non chronométrées ; **fusionnée dans main le 21 déc. 2026** depuis `feat/edmunds-flora-aaa`, ses grilles fixées au monde — chaque rangée à sa latitude, `edmunds-props.ts forWorldCells` —, sous-bois compris) | `edmunds-forest.wgsl` (`src/edmunds-forest.ts`, `src/vegetation/edmunds-flora.ts`, `src/shaders/edmunds-forest.wgsl`) | Près d'Edmunds (< 12 km, préparé paresseusement < 20 km) : **24 espèces botaniques + 6 rochers PBR + 2 troncs couchés ProcThreeTree** × 2 LODs (`KTF1` 16 B/sommet) + `texture_2d_array` PBR 38 couches (`KTT1` v2) + **24 sprites impostors 2×2** (vue 35° auto en plongée), profondeur logarithmique unifiée (`0,25 m → 25 km`), micro-grain d'écorce/roche, AO racinaire, Fresnel foliaire, diffusion Mie K2, **900 particules atmosphériques GPU** (`vsPart`/`fsPart`) et **1 032 oiseaux silhouettes noires 2 triangles** (`vsBird`/`fsBird` : **900 en 3 nuées de 300**, 24 rapaces thermiques, 60 rase-vagues côtiers, 48 migrateurs en 4 V de 12 ; **un oiseau plus proche que 15 de ses envergures est caché, entier au-delà de 30**, tout l'oiseau d'après son centre — 21 déc. 2026 : les nuées tournent à moins de ~150 m de l'œil, une silhouette plate sur plus de ~4° de l'image se lisait comme un polygone noir ; avant, seuls ses sommets à moins de 1,5 m tombaient, chacun seul, et déchiraient le triangle ; `tests/layer-depth.test.ts`). Coût par A/B : `renderer.edmundsSkip` 8 (proches), 16 (lointains) — mesures dans PLAN-EDMUNDS-AAA | `sceneDepth` + `objShadowTex` + `terShadowTex` + `floraAlbTex`/`floraNormTex` + `impAlbTex`/`impNormTex` → `hdr` et `taau image` | M |
| E10f | Merveilles géologiques & POI d'Edmunds (3 passes : `edmunds props`, `edmunds props composite`, `edmunds props composite (shown)`, non chronométrées) | `jwst.wgsl` (`src/edmunds-props.ts`, boîte commune `src/meshbox.ts`) | Près d'Edmunds (< 12 km, préparé paresseusement < 20 km) : arches naturelles traversables, cheminées de fées, geysers/panaches géothermaux, cascades, site d'atterrissage de Wolf Edmunds, stations scientifiques solaires et planeurs thermiques. **Depuis le 20 déc. 2026, les raies du ciel (Sky-Mantas) volent** : matériau `6` (`GLIDER_KIND`), chaque sommet porte dans `part` son écart au centre de l'oiseau (octets biaisés, pas de 4 cm) et l'angle de l'oiseau sur son cercle, dans `n.w` le rayon du cercle (÷ 128 m) ; `jwst.wgsl glide()` les fait tourner autour du centre du vol (9,5 m/s, inclinées dans le virage), monter et descendre, et battre des ailes par moments, sur l'horloge du film (`u.comp.z` = `timeS` mod 3 600 s). Leur ombre n'est pas portée : `vsMeshSun` (`edmunds-forest.wgsl`, l'ombre des maillages au soleil) lit désormais la couleur (`@location(2)`, `unorm8x4` à l'octet 16) et rejette le matériau 6. Coût **non mesuré** (quelques dizaines d'opérations par sommet d'oiseau, 15 sommets par oiseau) |  `sceneDepth` → `hdr` et `taau image` | M |
| E10g | `layer depth: box` (après E10f et après le camp E10c), `layer depth: log` (après E10e), non chronométrées | `layer-depth.wgsl` `mergeBox` / `mergeLog` (`src/layer-depth.ts` `LayerDepth`, appelé par `renderer.ts encodeEdmundsWorld` ; pipelines faits paresseusement < 20 km d'Edmunds, hors de la file des compilations) | **PLAN-EDMUNDS-AAA E1, 21 déc. 2026 : une profondeur pour les couches d'Edmunds.** Chaque couche opaque, une fois dessinée, écrit sa distance dans `sceneDepth` (la plus proche gardée, une invocation par pixel) : la boîte des décors (`resDepth` r/g, couverture > 0,5) et celle du camp au coin de leur boîte, la profondeur log des arbres et des imposteurs (`clipDepth`, 0,25 m–25 km, `FOREST_DEPTH_NEAR/FAR`, gardée en `store` sur la cible du rendu seulement) relue en distance le long du rayon du pixel. Les couches suivantes, le marcheur, l'herbe (E11), l'appareil dans la scène et les lecteurs de l'image finie (`surfaceAt`, le scanner) la voient : avant, chacune ne testait que le sol — un arbre derrière un strider le couvrait, l'herbe couvrait les troncs et les pattes plantées dedans. Les nuages (E10d), translucides, n'y écrivent pas. Levier `edmundsSkip` 64 (la témoin négative). Preuves : `tests/layer-depth.test.ts`, `tests/e2e/edmunds-depth.e2e.test.ts` (sous-bois : 381 points sur 640 plus proches que le sol avec la fusion, 1 sans — le bruit de la mesure —, aucun plus loin ; M1 Max, 21 déc. 2026). **Coût mesuré (kerr-mini, plein écran 1920×1200, échelle 0,75, 21 déc. 2026, 93afc3064 + lot E1, ablation `edmundsSkip` 64 dans `edmunds-cost`, run `20261221-022952-edm-e1-cost`) : dans le bruit** — oasis 83,8 ms avec, 83,1 sans (A/A 1,2 ms) ; sous-bois 74,7 avec, 75,3 sans (A/A 1,2 ms) | `sceneDepth`, `resDepth` des boîtes, profondeur de la forêt → `sceneDepth` | M |
| E11 | `character solar shadow`, `character shadow on traced terrain`, `grass: shade, footprints, blades`, `low cover: clumps`, `character HDR` / `character and grass HDR` | `character.wgsl` (`character-renderer.ts:918–1030`) | marcheur, herbe ou couvert bas ; **avant E5 sur l'image vivante** (voir sous le tableau) | `sceneDepth`, SH, ombre → `hdr` + occulteur + **mouvement** | M |

| E12 | `ship: shadow map`, `ship: shading (MSAA)`, `ship: own mask`, `ship: hull distance`, `ship: thrusters and plasma` (+ clear des panaches non chronométré) ; **9 déc. 2026, petites machines (auto au tier ≤ 1)** : `lightCraftShadow` — les deux cartes d'ombre (`ship: shadow maps`, depth32float) en 2048×1024 au lieu de 4096×2048, 8 Mio au lieu de 32, refaites et reliées (tracer, marcheur) au changement ; `lightCockpitScreens` (9 déc. 2026, décision de Sam, auto au tier ≤ 1) — l'atlas des écrans de l'A320 (`ship: the A320's displays`, rgba8unorm-srgb, désormais nommé) en 2048² au lieu de 4096², 8 niveaux, 21 Mio au lieu de 85 : chaque écran toujours dessiné sur sa toile 1024² puis réduit à sa case de 512² (`DuSet` `small`, `drawImage` lissé) avant la copie, les cases aux mêmes fractions de l'atlas (UV du poste inchangés), l'atlas et le `DuSet` refaits au changement (`ship.setLightScreens`, `craft-feed.ts`) — à KLAX en vue cockpit, l'atlas 4096² arrivait avec l'AP (WebGPU 1 310 Mio) et le processus GPU était tué ; gain non mesuré au moment du lot ; `lightCraftMaps` étendu à l'A320 — ses deux tableaux bc7 sans leur niveau 4096 (`a320Skip`, chaque écriture via `putA320`), 32 Mio au lieu de 128 — non mesurés depuis | `ship.wgsl` (`ship.ts:2635–3104`) | vaisseau ou engins visibles (à moins de 20 km : `craftsShown` — **depuis le 24 nov. 2026 aussi le trafic réel, les navires et les porte-avions vus sans appareil** : caméra libre, tournée, vue d'un spectateur ; `combatOthers` placés alors depuis la vue elle-même par `sim.ts`, `renderer.othersFromView`, sans œil d'appareil à ajouter — code, non mesuré ; **depuis le 1ᵉʳ déc. 2026 la flotte aérienne aussi** — ailiers, membres, ceux de la salle — dans la vue d'un spectateur en vol, `wingShips(vc)` : avant, la caméra libre n'en dessinait aucun ; coût non mesuré), **hors image vivante** (rendus hors ligne) ou `shipInScene` éteint — sinon E12a avant le temporel (la station se dessine alors après lui, contre `sceneDepth` qui le contient ; ses verres ne reflètent plus la station ; le marcheur, E11, avant lui depuis le 24 nov. 2026 : son occulteur cache la coque) | `hdr` (reflets), `sceneDepth`, env/SH → `resolved`, `plume` → display, bloom, masque cockpit suivant | M/S |
| E11d | `ship: beams on the world` | `craft-beams.wgsl` (`src/craft-beams.ts`) | de nuit (Soleil sous 3°), les phares ou le projecteur de l'appareil piloté allumés, ou ceux d'un autre joueur à moins de 2,5 km ; **27 déc. 2026** — section « Les faisceaux de l'appareil sur le monde » | `sceneDepth`, copie de `hdr` (mip 0) → `hdr` | M |
| E11c | `shuttle: xenon lights` | `runway-flood.wgsl` (`src/shuttle/xenon-renderer.ts`) | de nuit, la navette à moins de 28 km de sa piste et sous 9 km ; **26 déc. 2026** — section « Pas de tir 39A et 39B » | `sceneDepth` → `hdr` | M |
| E12c | `shuttle: television`, `shuttle: television screen`, puis les mips de sa cellule | `ship.wgsl` `tvVs`/`tvFs`, `tvSkyVs`/`tvSkyFs` ; `station.wgsl` `tvVs`/`tvFs` ; `cctv.wgsl` (`src/shuttle/cctv-view.ts`) | la navette pilotée, vue « cabine », les moniteurs du panneau A3 dans le champ ; un moniteur à la fois, 15 images/s chacun ; **26 déc. 2026** — section « Pas de tir 39A et 39B » | ombre, sonde, instances de l'image → 640 × 488 MSAA 4× → atlas des écrans | M |
| E11b | `pad: floodlit land` | `pad-flood.wgsl` (`src/launch/flood-renderer.ts`) | de nuit, un pas de tir à moins de 40 km ; **26 déc. 2026** — section « Pas de tir 39A et 39B » | `sceneDepth` → `hdr` | M |
| E12b | `launch: noise`, `launch: puffs`, `launch: volume`, `launch: smoke's light`, `launch: smoke`, `launch: smoke's history`, `launch: the craft's edges`, `launch: over the scene` | `launch-fx.wgsl` (`src/launch/fx-renderer.ts`) | un lancement en vue (T−20 s à la dernière fumée, moins de 160 km), le nôtre ou, depuis le 28 déc. 2026, celui d'un autre joueur de la salle (`controller/padroom.ts` `roomLaunch` : un seul à la fois, le plus près) ; **25 déc. 2026**, avant le halo — section « Le feu, la fumée et l'eau d'un lancement » | `sceneDepth`, sonde de lumière → `hdr`, `taau.out`, `ship.resolved` | M |
| E13 | endurance (2 passes, non chronométrées) | `endurance.wgsl` (`endurance.ts:262`) | `s.endurance` | → `hdr` | M |
| E14 | `bloom down …` | `downShip` puis `down` | bloom, lens flare, faisceau ou profondeur de champ (31 déc. 2026) | chaîne de mips de `hdr` | R |
| E15 | `beam` ×2 | `beamH`/`beamV` | bande radio, faisceau > 0 | → `beam` | R |
| E16 | `bloom up …` | `up` | `s.bloom > 0` | → `bloomTex` W/2×H/2 | R |
| E17 | `depth of field` | `dof`, demi-résolution | `dofOn` | → `dof.tex` | R |
| E18 | `lens flare meter` | `flareMeter` | `lensFlare > 0` | → `flare.out` | R |
| E19 | `light meter` | `meter` | exposition auto, 1 frame sur 4 | → histogramme → lecture CPU (`readMeter` : l'exposition de la lumière reçue par la caméra ; depuis le 15 déc. 2026, au-dessus de l'air et au soleil, relevée jusqu'à celle de l'ombre quand rien d'éclairé ne remplit 2 % de l'image ; la caméra au-dessus de l'air et dans l'ombre de la Terre, les 0,05 % les plus brillants de l'image tenus sous le blanc, au-delà du plancher de nuit — l'anneau de l'atmosphère devant le Soleil ; jamais la caméra au soleil — : `system/space-eye.ts`, levier de mesure `renderer.spaceEyeOff` ; depuis le 15 déc. 2026, loin de l'air de la Terre dans notre univers, ouverte jusqu'à l'exposition de la nuit quand rien d'éclairé ne remplit 0,05 % de l'image, et le ciel — étoiles, Voie lactée — à une échelle absolue, celle de l'œil adapté à une nuit noire, au lieu d'être tenu à l'écran ; ouverture en ~2,5 s, fermeture en ~1 s : `system/sky-photometry.ts`, leviers `renderer.skyPhotometryOff`, `skyPaceOff`) | R |
| E20 | `stage 0 over` | `stage0.wgsl` `stage0Over` (module de C13b, pipeline compilé avec lui au démarrage du device ; `renderer.ts` `drawStage0Over`, à la fin d'`encodePost`, après E19 — la lumière ne le lit jamais) | **C4, 18 déc. 2026** : la scène revenue, l'étage 0 **par-dessus l'image finie** (`taau.out` si la TAAU tourne, sinon `hdr` mip 0) : son fond s'efface en 0,45 s, ses lignes tenues 0,6 s au moins (2,5 s au plus, jusqu'à ce que l'exposition auto se pose), puis **un anneau balaie l'écran en 1,5 s** depuis le centre — derrière lui, le jeu ; sur son front, les lignes s'éclairent en cyan et se dissolvent (grain par 2×2 px) ; l'appareil (identité `craftSurfaceId`) jamais recouvert | la sortie de l'étage 0 en cours (`renderer.stage0Phase` « holding » puis « sweeping ») | l'image finie copiée d'abord (`copyTextureToTexture` → `stage 0 under` rgba16f W×H, créée à la première image d'étage 0 et rendue à la fin de la transition), uniforme, C13b′, identités → **l'image finie** (stockage `rgba16float`) ; non mesuré | A |
| E21 | `scanner` | `scanner.wgsl` `scan` (module « scanner » : `stage0.wgsl` + `scanner.wgsl`, ses aides et son groupe 1 repris ; pipeline compilé après l'étage 0, hors du chemin du démarrage — `scanner/pass.ts` `ScanPass` ; `renderer.ts` `drawScan`, à la fin d'`encodePost`, après E20 — la lumière ne le lit jamais) | **PLAN-SCANNER-AAA SC1, 18 déc. 2026** : le scanner du jeu (⇧@) **par-dessus l'image finie** — une onde partie de l'œil (son front à R(k), de la moitié de la hauteur sol jusqu'à l'horizon √(2Rh+h²) à k = 0,75, puis le ciel par un anneau depuis le centre de l'écran ; ce qu'elle a passé révélé dans son mode puis éteint en 3,6 s), le balayage tenu (révélé par son propre front, tenu, dissous dans un grain), cinq modes : structure, chargement, relief, identification, espace ; la distance de chaque pixel lue dans la visibilité du raster (`b`) ou la profondeur de la scène (`sceneDepth` × m/M), la normale du raster ou des pentes de la profondeur, la hauteur sur la mer depuis celle de l'œil (WGS84 : `patchGeodetic`, `geoidN`), le rayon de courbure de Gauss ; l'appareil jamais recouvert (son masque dans la scène, `ship` `res.scene` — `sceneMaskOf` —, ou son identité `craftSurfaceId` dans le raster). **Sous un air, la profondeur du traceur est celle où la transmittance de l'air tombe à ½, pas celle du sol** : un rayon qui manque la coque du sol (une sphère du rayon de courbure par le sol sous l'œil, 300 m dessous — `shellHit`) est du ciel ; la couche de nuages du raster (code 59) aussi. La profondeur est lissée entre ses quatre texels quand ils sont sur une même surface (à 4 % près : les courbes et la graticule ne font pas d'escaliers), les écarts de hauteur pris au pas de la source (texels du raster ou de la cible vivante). **SC3** : la carte du chargement est celle des fenêtres de tuiles de la Terre (`EarthTiles.loadLevels` : relief et orthophotos, l'état de chaque tuile — dessinée, suppléée par un parent, en attente, en route, en échec —, `scanner/load-map.ts` `buildLoadMap`, une ligne par niveau, le plus fin d'abord), le pixel situé dans sa tuile par Web Mercator exact (les bords des tuiles tracés), une tuile tout juste arrivée qui brille 1,5 s. **SC4** : le relief en teintes hypsométriques sous un ombrage de cartographe (lumière du nord-ouest à 45°), courbes de 2 à 10 000 m (maîtresses plus claires), pentes > 15° et > 30° hachurées à moins de 20 km, TAWS (le sol au-dessus de l'appareil en rouge, à 150 m dessous en ambre, à 300 m dessous en vert clairsemé à moins de 15 km). **SC5** : les classes du raster en couleurs ; les étiquettes — hors passe, sur le canevas de l'overlay (`ui/overlay.ts` `drawScanLabels`, `scanner/labels.ts`) : les objets nommés de la vue (trafic, navires, objets SIG), 12 au plus, au passage des fronts (`renderer.scanFronts`). **SC6** : l'orbite de l'appareil autour du corps proche (la conique de son état, `scanner/orbit-state.ts` comme le HUD, ramenée dans le repère de la caméra par le trièdre œil–est–nord, `scanner/space.ts` : 96 directions, la partie cachée par le corps atténuée, coupée près de l'œil), le prograde, la sphère d'influence, les anneaux du trou (ombre — la moyenne des deux impacts critiques de Kerr —, ISCO hors de la sphère des photons, 10 M, 20 M ; loi de Schwarzschild, aberrés par le mouvement de la caméra) ; chaque tracé a un cœur, un halo sur sept largeurs et un liseré sombre dessous, lisible sur le disque comme sur la nuit). **SC7** : le bandeau DOM `#scan-strip` (mode, onde ou tenu, légende, tuiles comptées ; sa seconde ligne, les faits : cellules de bâtiments, forêt, sources, débit en tuiles/s, temps restant, sol et appareil). **Les échantillons (lot « intention » du 18 déc.)** : chaque image où le scan se montre, la passe écrit une grille de 48 × 27 points de la vue et son centre (`scanSamples`, binding 6 du groupe 2, 1 297 × 2 vec4 : hauteur sur la mer, distance, code de surface, identité ; latitude, longitude, niveaux des tuiles de relief et d'orthophoto du point), copiée dans un de deux tampons `MAP_READ` libres et relue sans attente quelques images plus tard (`ScanPass.pollSamples`) ; le CPU y lit le point visé (SC2, le réticule et ses niveaux de tuiles), les sommets (SC4) et les bâtiments avec leur hauteur (SC5), dessinés par l'overlay. Dans la passe : les terrains où se poser (croix vertes, sol nu < 3 km de pente < 2,5°, SC4), les lignes du champ et les équipotentielles autour d'un corps, l'ergosphère et l'horizon du trou (schéma, sans la lentille) et la grille du ciel courbée par la déviation en champ faible au second ordre (SC6 ; `scanner/space.ts` `holeFrame`, uniforme du scanner porté à 13 vec4) ; la légère déformation au front de l'onde (SC1, l'image tirée vers le centre). Levier de mesure `renderer.scanDebug` : chaque pixel coloré selon l'origine de sa distance. Une image convergée et immobile ne saute plus son rendu tant que le scan se montre ou vient de se montrer (`scanMoves`, `renderer.frame`) | `renderer.scan.active` (une onde ou le balayage tenu, `scanner/state.ts`), image vivante seulement | l'image finie copiée d'abord (`copyTextureToTexture` → `scanner under` rgba16f W×H, rendue dès que le scan s'éteint), caméra de l'étage 0 (sa propre copie de l'uniforme, 14 vec4), uniforme du scanner (13 vec4), `sceneDepth`, visibilité et identités du raster (si dessiné), C13b′ (structure seulement), contours de la Terre, masque de l'appareil (`res.scene` rgba8, taille de la cible), carte du chargement (SC3 : `scanner load` rgba8 256×32 et `scanner load levels`, 32 × 2 vec4 — écrites les images où le mode chargement se montre sur la Terre), points de l’orbite (SC6 : `scanner orbit`, 96 vec4) → **l’image finie** (stockage `rgba16float`), **les échantillons** (`scanner samples`, 1 297 × 2 vec4, copiés dans `scanner samples read` ×2, `MAP_READ`) ; **mesuré le 18 déc. 2026, lot « intention » (c20ffd185 + lot, J0 figé, 106/106 ; kerr-mini run `20261218-170701-scanner`) : la passe seule 0,42 (relief), 0,46 (structure), 0,49 ms (chargement) sur le M1 Max headless 1280×800, 0,92, 0,99, 1,08 ms sur kerr-mini plein écran 1920×1080 ; les fils de la structure 0,71 + 0,34 ms (M1 Max), 3,72 + 0,77 ms (kerr-mini, 2,2 à 5,1 ms d'un run à l'autre) ; médiane GPU de l'image éteint → tenu : M1 Max 12,0 → 12,2 / 12,2 / 11,9 ms, kerr-mini 17,3 → 18,6 / 21,4 / 18,8 ms ; éteint : 0 passe.** Périmé (SC9, commit 5835ae478 + lot SC9) : la passe seule 0,32 (relief), 0,36 (structure), 0,39 ms (chargement) sur le M1 Max headless 1280×800 ; 0,72, 0,79, 0,87 ms sur kerr-mini plein écran 1920×1080 ; le mode structure y ajoute C13b′ (fils 0,7–1,3 + préparation 0,34 ms sur le M1 Max, 3,7 + 1,0 ms sur kerr-mini) ; médiane GPU de l’image éteint → tenu : M1 Max 10,4 → 11,0 / 12,0 / 11,1 ms, kerr-mini 18,7 → 19,1 / 21,3 / 19,0 ms ; éteint : 0 passe** | A |

**E11 avant le temporel (24 nov. 2026).** Sur l'image vivante, E11 est encodé juste après `encodeSceneDepth` et **avant E5
`temporal`** (et avant l'appareil dans la scène, J1-5, qui lit donc l'occulteur de cette image) : dessiné après, comme avant, il
n'entrait jamais dans l'image de la TAAU — celle qu'affiche l'écran dès que l'image vivante est rendue sous le canevas —, le
marcheur n'en était qu'un fantôme translucide (l'image d'avant fuyant par les pixels que l'ombrage entrelacé laisse) ; son
ombre portée et l'herbe de même. Sa passe couleur écrit une 3ᵉ cible, **le mouvement de l'image vivante** (celui de la
visibilité, `sceneMotion`, sinon `craft motion` effacé une fois par image et partagé avec J1-5), w 1 — la marque de l'appareil :
entier cette image, non tramé, au moins `CRAFT_ALPHA` de cette image — : le marcheur `(0, 0, 1, 1)` (son historique au même
pixel : la caméra le suit) ; l'herbe, les pierres et le couvert bas `(0, 0, 0, w)` (z 0 : leur historique reprojeté par la
profondeur du sol où ils sont posés ; l'herbe w sa couverture, prémultipliée). Hors image vivante, un mouvement à lui
(`motionScratch`, jamais lu). Limite : un autre marcheur (réseau) qui bouge garde l'historique au même pixel, sans son mouvement
propre. Coût non mesuré.

`post` est le libellé par défaut d'une passe de la chaîne sans libellé propre (`renderer.ts:1258`).

### F. Sortie

| # | Libellé | Programme | Quand | Lit → écrit | Fam. |
|---|---|---|---|---|---|
| F1 | `display` | `display.wgsl` `vs`/`fs` (rendu) | toujours | `hdr`/`taau.out`, bloom, vaisseau, DOF, flare → toile (tone map, Purkinje, HDR étendu : AgX y est raccordé à son image SDR, `agxExt`, 27 déc. 2026 — ombres et tons moyens ceux du SDR, puis `hdrMap` au-delà du blanc) | R |
| F1b | `gis drape` | `gis-drape.wgsl` `vs`/`fs` (rendu, plein écran ; `src/gis/drape-pass.ts`) | **PLAN-GIS-VIEWER-AAA G2 (5 déc. 2026)** : une couche SIG montrée (image ou lignes/surfaces), caméra libre sans appareil — **ou, depuis V1 (6 déc.), avec un appareil quand « données SIG » est allumé (`settings.gisFlight`), les couches dont le ✈ est coupé exclues** —, image vivante seulement (ni rendu hors ligne ni Studio) ; rien créé avant la première couche, rien encodé sans elle | `sceneDepth` (stockage), distance du raster de la Terre (r = sol, rgba32float ; absente : la profondeur seule), `gis drape atlas` (rgba8unorm 1024² × 9 couches, 36 Mio, prémultiplié ; **depuis G5 lot 4 (5 déc. 2026) un par cible** — `gis drape atlas ground` toujours, `… roofs` et `… decks` créés à la première couche drapée sur les toits ou les tabliers, 36 Mio chacun ; liaisons 3, 5, 6, une texture vide de 1 × 1 à la place d'un atlas absent) ; **depuis V1 (6 déc. 2026), liaison 7 : l'image de l'appareil piloté pour l'affichage (`ship.ts` `resolved`, rgba16float à la taille de la cible) et sa boîte (uniforme `craft`), liaison 8 : son masque des pixels composés dans la scène (`ship: in the scene`, rgba8unorm, r 1)** — dans la boîte, rien sur un pixel du masque (la cabine vue de l'intérieur y est, sa profondeur à 0 : le drapé la couvrait), ailleurs le drapé multiplié par 1 − l'alpha de l'image : l'appareil composé après l'historique (vue extérieure pendant la compilation de sa composition, verrière, bords) reste au-dessus → toile, mélange prémultiplié, après `display` donc après tout passage temporel (traits nets, aucune trace dans un historique) ; non éclairé (une carte) ; caché où la profondeur de la scène est plus proche que le sol (bâtiment, arbre, appareil) ; **depuis G5 lot 4, chaque pixel classé par le code du raster** (a de la visibilité, au texel le plus proche) : sol, arbre, nuage → l'atlas du sol ; maillage d'un bâtiment (62) → l'atlas des toits là où sa face regarde le ciel (normale refaite des points des texels voisins, |n·vertical| ≥ 0,4), rien sur ses murs ; maillage d'un pont (63) → l'atlas des tabliers de même ; boîte d'un pont (61, tablier tracé) → les tabliers où la scène est plus proche que le sol, à sa distance, le sol ailleurs ; éolienne, pylône → rien. **Le sol ne se drape plus sur les bâtiments** (r y est la distance du maillage : le test de profondeur ne les cachait pas, défaut de G2) ; point de sol en longitude/latitude **par différences** avec la caméra (`gis/drape-math.ts`, flottants tenus au centimètre à 300 m, 6 cm à 10 km — `tests/gis-drape.test.ts`) ; niveau de l'atlas choisi par les dérivées écran, **bornées depuis le 5 déc. à 4 × l'empreinte calculée** (distance × angle du pixel / incidence : à une silhouette les dérivées prenaient un niveau grossier, couleur répandue le long des crêtes — e2e gis-formats) ; **depuis PLAN-GIS-LUNE-MARS-AAA LM2/LM6 (6 déc. 2026), Terre, Lune et Mars** : rayon équatorial du corps en `u.jit.z`, repli sur `sceneDepth` dès que `!rasterPrimaryOn` (orbite ou monde tracé), et projection azimutale équidistante polaire (`u.jit.w = ±1`) au-delà de ±80° (pôle Sud lunaire / Shackleton, calottes martiennes). **Coût non mesuré** (horodatages d'Apple chevauchés : passe non isolable ; un coup d'œil de 60 images, 18,7 contre 18,3 ms, n'est pas une mesure) | Z |
| F1d | `gis lines` | `gis-lines.wgsl` `segVs`/`segFs` (segments en quads instanciés, 6 sommets chacun) puis `veilVs`/`veilFs` (rideaux, triangles) — `src/gis/lines-pass.ts`, données `src/gis/lines.ts` | **PLAN-DRONE-AAA D1 (10 déc. 2026, branche `sig-drone`)** : une trace horodatée du SIG montrée (`gx:Track` d'un paquet de drone ou d'un KML), sur la Terre, la carte du géoïde chargée, mêmes conditions que `gis drape` (SIG non caché, ni replay ni écran titre) ; image vivante seulement ; rien créé avant la première trace, rien encodé sans elle (`renderer.gisLinesShown`) | `sceneDepth` (stockage, la distance × `lastMPerM` : fragment caché derrière la scène à 0,3 % + 0,5 m), l'image de l'appareil composée après l'historique et son masque (comme `gis drape`, liaisons 2–3) ; segments relatifs à la caméra (soustraits en double sur le CPU chaque image : `packLines`, 48 o chacun) et sommets de rideau (32 o) dans deux tampons de stockage agrandis par doublement (≥ 4 Kio) → toile, mélange prémultiplié, après `gis drape` ; largeur en pixels quelle que soit la distance, bord sombre de 1 px, non éclairé, sRGB → linéaire sur une toile HDR. Trace synthétique de la Concorde : ~200 segments. **D2 (10 déc.)** : pendant la lecture d'une trace, rideaux non encodés (`nVeil` 0) — en vue Nacelle, la caméra sur sa propre trace, le rideau du sol à l'œil teintait toute l'image ; en poursuite et en tour il couvrait la moitié de la vue —, et à la nacelle les traits fondus à moins de 30 m de l'œil (`fadeNear`) (e2e `drone-play`, témoin : rideau de nouveau dessiné à l'arrêt). **D3 (10 déc.) : les photos** — `photoVs`/`photoFs` (un quad instancié par photo, `instance_index`), dessinées avant les rideaux et les traits : chaque `PhotoOverlay` / photo de paquet à moins de 3 km (16 au plus, `MAX_PHOTOS`), son image en cadre à sa distance devant le point de prise (20 m par défaut ; `__bh.gis.photos.frame`), non éclairée, testée en profondeur comme les traits (`seen()`), sRGB → linéaire sur toile HDR ; son cadre blanc et ses 4 rayons sont des traits ordinaires. Liaisons 6–8 (`photoTex` 2D rgba8 par photo — `copyExternalImageToTexture` à sa première vue, libérée après 120 images sans tirage —, `photoSamp` linéaire, `photoQ` 5 vec4f par photo : 4 coins relatifs à la caméra + opacité) ; rien créé sans photo. Levier de mesure `renderer.gisLines().levers.photos` (e2e `drone-photos` : A/B du cadre, témoin de profondeur derrière la tour). Coût non mesuré. **Correctif (10 déc.)** : sur les pixels de l'appareil composés dans la scène (`ship: in the scene` à 1 — l'appareil piloté, un objet SIG 3D comme la tour Eiffel), `seen()` rendait 0 : un trait ou une photo **devant** la tour était caché par elle. Leur distance étant déjà dans `sceneDepth` (« into the scene », min), le test de profondeur suffit : 1 là. Ses pixels partiels (alpha < 1, hors scène — presque tout le treillis de la tour) n'ont pas de profondeur : `seen()` y lit la distance de l'appareil dans la cible de **`ship: motion`** (`box.mot`, w = distance / `mPerM`, liaison 9 `craftDist`, la plus proche à 2 px près, `misc.y` 1 quand elle est fournie) ; un fragment plus proche est vu entier, sinon voilé par l'alpha ; aucune distance trouvée (verre de la verrière, absent de cette passe) : le voile par l'alpha, comme avant (e2e `drone-photos`, étape 5 : cadre à 150 m devant la tour, rien caché ; à 260 m derrière, caché autour de sa colonne). Coût de la recherche 5 × 5 (pixels partiels de l'appareil seulement) non mesuré. **Coût mesuré (M1 Max, 10 déc. 2026, `sig-drone` avant commit D1, e2e `drone-track` en fenêtre 1440×900, temps d'image médian de 60 images `frameTelemetry`, profileur coupé, A/B alterné ×5) : traits + rideaux −0,50 ms puis +0,10 ms sur deux runs, sous le bruit ; drape (ombre) + cette passe vide 1,4–2,2 ms.** Le temps de passe du profileur n'a pas de sens ici (horodatages d'Apple chevauchés, profileur ≈ +10 ms). kerr-mini non mesuré | Z |
| F1c | `deep sky` | `deep-sky.wgsl` `vsDeepSky`/`fsDeepSky` (rendu, plein écran ; `src/telescope/deep-sky-pass.ts`) | **Télescope AAA ciel profond (6 déc. 2026) ; pile multi-couches N-couches (13 déc. 2026)** : `s.telescope` actif ET au moins une couche visible dans la pile (`opacity > 0.001`) ; zéro pipeline compilé avant premier usage, zéro passe encodée hors télescope ou pile vide | `moments` (profondeur tracée ≥ 1e8 M), `sceneDepth` (profondeur raster), `ship`/`shipScene` (masque vaisseau), jusqu'à **16 couches simultanées** (`MAX_DEEP_SKY_LAYERS`, CDS HiPS2FITS + imports FITS/Astro-TIFF 1.0 `rgba8unorm` ou `rgba16float` linéaire) dessinées de bas en haut en une seule passe via tranches uniformes alignées à 256 octets (`4096` octets au total) → toile / cible d'export, après `display` et avant `encodeChart` (constellations et réticule restent lisibles dessus) ; matrices projectives TAN WCS affines 2×2 exactes (`CD`/`PC`/`CRPIX`) en float64 sur CPU (zéro annulation à 0,02°, dé-réfraction et dé-aberration, roulis et parité arbitraires), 4 pipelines de mélange compilés à la demande (`fade`, `screen`, `add`, `lighten`), étirement astrophoto temps réel GPU (`linear`/`asinh`/`log`/`sqrt`, noir/blanc/gamma/inversion), colorisation par couche (teinte RVB arbitraire + force + 8 palettes scientifiques `inferno`/`magma`/`viridis`/`plasma`/`cyanhot`/`fire`/`cool`/`gray`), rideau A/B optionnel. **Coût non mesuré** | Z |
| F2 | `terrain raster inspector` | `terrain-raster.ts:937` | `earthTerrainRasterView ≠ off` (diagnostic) | distance, `sceneDepth` → toile | Z |
| F3 | cartes du ciel / magnétosphère (non chronométrées) | `overlay.wgsl` | carte active | `moments` → toile | Z |
| F4 | fin du profileur, sonde de mer | `gpuprof.ts:86` ; `renderer.ts:8908` | frame profilée ; mer toutes les 15 frames | requêtes → lecture ; mot « mer » → `seaProbe` | Z |
| F5 | `sharpness probe` (non chronométrée : hors profileur) | `src/frame-probes.ts` `SharpnessProbe` (calcul 16 × 16, réduction par groupe) | **PLAN-J2 J2-0 (12 nov.), diagnostic éteint par défaut** : `renderer.sharpProbe` ; image vivante dessinée (pas une image convergée qui revient sans soumettre) | `taau.out` où la TAAU a tourné, sinon `hdr` mip 0 (la source de `sceneColor`) → sommes partielles (storage f32, ≥ 4 096) → copie vers un anneau de 4 tampons lus (`mapAsync` après la soumission) → `renderer.sharpLog` (énergie du laplacien de la luminance × exposition compressée L/(1+L), dans `sharpBox`, l'échelle, la source, la phase) ; rien créé ni encodé éteint | Z |

**Au début de `frame()`** (juste après la description de la frame, avant tout encodage) : **`earthTiles.publish()`** (PLAN-J2 J2-1,
12 nov.) — les pages de tuiles arrivées depuis l'image précédente (`src/system/earth-pages.ts` : hauteurs, imagerie, lumières,
orthophotos) écrites (`writeTexture`), la plus proche de la caméra d'abord, sous un budget du fil principal (1,5 ms, la page suivante seulement si son coût estimé y tient ; 2 ms quand une
page attend depuis 750 ms ; au moins une ; **depuis le lot « pointes » de J2** : le coût d'une page estimé par ses octets — une page de
relief, hauteurs + imagerie + lumières, en vaut trois d'orthophoto —, une page trop lourde passée pour une plus légère après elle, la queue
de la publication — niveaux complétés, mips — prise sur ce budget ; les hauteurs écrites telles quelles quand rien ne s'y ajoute, les
autres parties dans un tampon réutilisé : plus de 256 Kio alloués par partie), puis **toutes leurs mips dans un encodeur et une soumission** (`imagery mips` : une passe
par texture, mip et couche, un tracé par page), puis les rectangles des niveaux agrandis sur les pages publiées ; la version de la
table dans `frameDesc.pages`. Une page arrivée pendant l'image attend la suivante.

**Le sol de contact (PLAN-J2 J2-2, 12 nov.)** — hors GPU, dans la préparation de l'image vivante, juste avant
`earthTiles.update()` : **`earthTiles.setAnchors([notre appareil tenu, appareil piloté, appareil suivi par la caméra libre])`** (le premier, depuis
le 29 déc. 2026, seulement pendant qu'on suit un autre joueur — `renderer.heldFocus`, `src/game/heldcraft.ts` ; le troisième depuis la
décision de Sam du 12 nov. : seulement quand la caméra libre suit un appareil — `renderer.subjectFocus`) — sous 1 500 m du sol, les tuiles du niveau de contact
(z 17 IGN dans les boîtes nationales, z 14 ailleurs : jamais le choix de la caméra ni de la qualité) autour de l'appareil et de
là où il sera dans 3 s sont **tenues par le monde** : prises dans les emplacements des fenêtres ou le cache (mêmes tableaux, aucune
copie), gardées à leur arrivée, chargées en mémoire quand aucune fenêtre ne les veut (≤ 4 chargements au-delà de la limite, hauteurs
nationales en tête de la file IGN). Rien n'est écrit au GPU : les fenêtres et l'image suivent toujours la caméra. Le sol de contact
(`groundAt` → `earthHeightSampler` → `sys.groundAt`, `heightOverGround`, train, autopilotes, Auto-GCAS) lit le sol dessiné là où il
tient ce niveau en entier, ces tuiles sinon. Le cache des tuiles (`keep`) est taillé par paquets de 16 en une passe (16 tuiles au plus au-delà de sa taille : ≤ 8 Mio, calculé) (J2-2 : les
pointes du fil principal à l'arrivée des tuiles) ; compteurs `pubStats` `keepMs`/`reqMs`/`haloMs` (le balayage des chargements et celui du halo : la pointe restante, fiche J2-2 §4).
**Le budget des tuiles par image (lot « pointes » de J2, [fiche](progress/j2/FICHE-J2-pointes-2026-11-12.md))** : `earthTiles.frame`
(`FrameBudget`, `src/system/earth-pages.ts`), **2 ms du fil principal par image** pour la publication, les démarrages de chargements
(`load`/`loadOrtho` : leurs `fetch`, ≈ 0,3 ms chacun mesurés sur le M1 Max — 8 d'un coup faisaient 2,4–3,3 ms) et le regard du halo ;
ouvert à la fin de chaque image (`pubFrame()` : l'intervalle qu'attend l'image suivante — les démarrages des arrivées entre deux
images, puis sa publication et son `update`), ou par `publish()` quand aucune n'a fini depuis (une image convergée revient avant), ou
après 100 ms sans image ; la
publication prend ce qui reste. Les démarrages passent dans leur ordre (le sol de l'appareil piloté, `setAnchors` ; les fenêtres, la tuile de
la caméra d'abord ; les orthophotos ; le halo) tant que leur coût estimé haut (le 2ᵉ plus cher des 8 derniers démarrages : un
démarrage coûte 0,2–0,7 ms) tient dans ce qui reste moins 0,3 ms ; le reste à l'image suivante (un au moins après trois images sans). Le halo est regardé par
tranches de 0,5 ms (ses niveaux dans l'ordre, ses chargements démarrés une fois tous regardés : même ordre qu'en une fois) et un
niveau dont l'anneau est entier en mémoire n'est plus regardé tant que sa fenêtre, l'anneau, le cache et les sources ne changent pas.
Le temps propre de `request()` (le regard sur les fenêtres, les tuiles du cache posées) est pris sur le même budget, et un
`request()` sans place pour un démarrage ne regarde pas les fenêtres (la suite à l'image suivante). Une arrivée ne relance `request()`
qu'une fois par image (la frame le relance à chaque `update` ; une minuterie sinon). Compteurs
`reqScanMs`/`reqLoadMs`/`reqOrthoMs`/`reqMaxMs`/`reqCalls`/`loads`/`refused`/`haloLooks`/`haloLoads`/`partMaxMs`/`tailMs`.
**Mesuré** (12 nov. 2026, M1 Max, fenêtre visible, vol J0 de `j2-probes`, A/B A B B A refroidi, A = 0cda5113, B = ce lot —
[fiche](progress/j2/FICHE-J2-pointes-2026-11-12.md) §3) : travail des tuiles par image p95 1,5–1,6 → 1,1–1,2 ms, max 3,6–4,5 → 2,2–2,3 ms,
images > 2 ms 29–48 → 3 par vol de ~2 550 ; `request()` max au chargement 8,9–10,0 → 1,9–2,1 ms ; couverture à froid (`tile-arrival` en
rejeu) inchangée. kerr-mini : non mesuré.

Juste avant `keepMotion` : `earthTiles.pubFrame()` (J2-0 : clôt les compteurs de publication de l'image, rien sans
`earthTiles.pubProbe`), puis F5 si demandé. Puis `submit()` (`renderer.ts:8919`) : **un `queue.submit`**, `onSubmittedWorkDone` alimente `lastGpuMs`, le bloc du
traceur (`adaptBlock`) et le taux de shading raster (`adaptRasterRate` — **depuis J2-7, 13 nov., pour les corps seulement** : sur la Terre,
le matériau `shadeLite` tournant, la cadence vaut 1 (le levier `earthRateOne` retiré, lot R1, 13 nov.) ; elle ne gouvernait que les restes de `shade`, 0 pixel mesuré —
e2e `j2-cover`) ; **une cadence fixe (« demi », « quart »…) s'applique au matériau aussi depuis J5-6 (15 nov.)**, « auto » gardant 1 sur la Terre). Une frame **convergée et inchangée** revient sans
soumettre (`renderer.ts:10842`).

**Les images laissées hors du minutage de `adaptBlock`** (`eventFrames`) : celles qui suivent de nouvelles ressources (3) et celles où
une remise à zéro de la sonde du vaisseau est **tracée** (2, posé dans `dispatchEnv` — corrigé le 17 déc. 2026). Avant, le drapeau
de remise à zéro les posait à chaque image où la sonde attendait : caméra libre sans appareil (toujours) ou noyau `env` en
compilation — le bloc restait au plus fin. Mesuré : M1 Max, Gargantua en caméra libre, bloc 2 à 30–35 ms → bloc 3 à ≈ 17 ms ;
kerr-mini, lancement à froid, ≈ 30 images à ≈ 300 ms de GPU (bloc 2, échelle 1, 1920×1080) → bloc 3–4, trous > 250 ms 51 → 7
(sonde `probes/launch-saccade`, garde `auto-block`).

---

## 4. Ressources : qui écrit, qui lit

### 4.1 La cible live (`createTarget`, `renderer.ts:2845` ; refaite au redimensionnement)

| Ressource | Format, taille | Écrit par | Lu par |
|---|---|---|---|
| `accum` | stockage, 16 o/px | C13–C19 | gather, resolve, temporal, polgrid |
| `moments` | 8 o/px (Σl² ou marque raster, profondeur) | traceur, cockpit mask | resolve, temporal, taau, occlusion, meter, DOF, cartes |
| `stamps` | (px + 4·SKY_DISCS_MAX + 12 + tuiles + 4) × u32 — **depuis le 13 nov., avant les quatre derniers mots : la liste des tuiles 8 × 8 d'eau (C19t)** ; deux mots de plus devant elle (23 déc. 2026) : les deux comptes du sol (C18t), puis dans le second celui de l'eau | traceur ; CPU (rectangles des astres, matrice des étoiles) ; C19t (liste) | gather, resolve, temporal, taau, occlusion, sonde de mer |
| `stars` | 12 o/px atomiques | `main`, `shadeStars` | temporal, stars, taau |
| `hdr` | rgba16f W×H, 2–8 mips | resolve, **l'appareil (J1-5, avant le temporel)**, temporal, stars, composites | bloom, display, reflets du vaisseau, meter, DOF |
| `sceneDepth` | f32/px | occlusion depth, **l'appareil (J1-5 : sa distance, min)** | station, personnage, vaisseau, Endurance, inspecteur |
| `identity, the frame before` (r32uint W×H) et `the history's rejections by identity` (32 o : rejets et poids coupés, de l'image et cumulés) | | copie de `terrain raster identity` en fin d'image (`keepMotion`) ; `temporal`/`taau` (compte) — **seulement si `renderer.identityReject`** (allumé par défaut depuis le 12 nov.) | temporal, taau ; `identityRejects()` |
| `craft motion` (J1-5) | rgba16f W×H, effacée chaque image où elle sert | l'appareil (`composeSurface`) quand aucune visibilité de la Terre ne donne `terrain raster motion` (espace, autres mondes) | temporal, taau, motion blur ; copiée en fin d'image dans `motion, the frame before` |
| vaisseau : `resolved` (+ stockage), **`ship: in the scene`** (rgba8 W×H, r), boîte **`ship: motion`** (rgba32f + depth32f, taille de la boîte) | | `encodeShip` / `encodeCompose` | display et bloom (`downShip`) : l'image sans les pixels déjà dans la scène (bords, verres) ; le masque : pluie, rayures, brume de chaleur, profondeur de champ, cartes (`overlay.wgsl` liaison 4) |
| historiques `temporal.hist[2]`, `alb[2]` ; `taau.hist[2]`, `out` | rgba16f, W×H ; taille toile | temporal ; taau | temporal, taau, display ; **`taau.out` (`taau image`, COPY_SRC) ou `hdr` niveau 0 : l'export de la couleur complète de l'image vivante, avant l'optique — `renderer.sceneColor` / `sceneColorEXR`, PLAN-J1 J1-6, relu entre deux images** |
| `lut` | rgba32f + r32f, (W/8+2)×(H/8+2) | C2 | `main` |
| `noiseTex`, liaison 24 | rgba16float 128×128×597. Tranches 0–260 inchangées ; formations Terre 8×24 (261–452) ; formations géantes 6×24 (453–596, +18,8 Mio bruts et fixes) | `sculpt` et `sculptGiant` → densité, ouvertures haute et basse, masse de colonne | `wxAtlas` (Terre) et `giantAtlas` (Jupiter/Saturne), z borné aux centres des tranches |
| nuages `cloudCur/cloud/cloudHist A/B` | rgba32f demi-résolution | C11, C12 | traceur, occlusion |
| `ao` | r32f demi-résolution | C6d | traceur |
| `bloomTex`, `blur`, `denoise`, `dof`, `beam`, `gather`, `polAcc`, `polGrid` | divers | E | display |

### 4.2 Ressources du renderer et des modules

- **`paramBuf`** (uniforme `Params`, `trace.wgsl:13`) : `writeParams` (`renderer.ts:3332–4380`), réécrit par branche,
  par sonde, par bande offline ; patché en cours d'encodage pour les bits raster/lite/eau/étoiles/nuages/arbres.
- **`bodyBuf`** (un seul stockage, binding 15) : toutes les tables lues par le traceur, aux offsets `TABLE_*` de
  `gpu-tables.ts:29–120` (bodies, SH, LUT, PATH, WALK, WARP, TERRAIN, SUN, SKY, CSM, TSM, GEOID, ORTHO, RING, WIND, RINGSUM,
  TOPS, TERRAIN_PREV, HORIZON, EARTH_HORIZON, WATER, SHORE, REFR, TLUT, WXGRID, CLV, MIR, LIFT, PREFR, SWELL — ce dernier,
  le champ de houle côtier, 132 109 vec4 ≈ 2,1 Mo, ajouté le 11 nov. ; total ≈ 44,3 Mo). Le GPU écrit SH,
  TERRAIN(_PREV), WARP, CSM, CLV, SKY, EARTH_HORIZON, SHORE, SWELL (ses nœuds ; son en-tête par le CPU) ; le CPU le reste. Les offsets sont gardés égaux aux
  `*_OFF` de `trace.wgsl` par `tests/gpu-tables.test.ts`.
- **Groupe 0 du traceur** : une seule disposition explicite (`traceLayout`, `renderer.ts:1367–1467`), 8 buffers de stockage
  de base, des bindings optionnels selon les limites (35 indice raster, 37 Soleil, 38/39 nuages, 40 CSM, 41 TSM, 42/43
  horizons, 44–46 ortho, 47 GTAO, 49 détails, 50 imposteurs des arbres — V2c, à 38 textures —, 32 décor). **Groupe 1** selon le noyau (LUT/aérien en lecture ou écriture,
  env, nuages).
- **Textures sources** : bruit 3D, ciel et étoiles, cartes planétaires et HD, cartes globales de la Terre (med 2048² /
  high 4096²), tuiles (`r32uint` 2048²×9 ≈ 144 Mio en portée far/veryFar ; imagerie rgba8 1024²×19 ≈ 106 Mo avec mips depuis
  NU1 — +3 couches `IMG_ROADS0` : les lumières des rues z 12–14 en alpha, cuites dans le worker de décodage, `night-roads.ts`, calculé
  par `ORTHO_BYTES`, non mesuré ; depuis PLAN-J8 J8-E leur g porte l'eau intérieure de la même tuile OpenFreeMap z 13 (`water-mask.ts`,
  encodée sRGB, r et b la couverture ; depuis J8-RP RP7, 17/11, les tabliers des ponts de sa couche `transportation` en sont retirés), demandée de jour comme de nuit, lue par `tileWaterAt` dans `liteWater` au-delà du carré de la
  scène — aucune texture ni liaison nouvelle —, 89 Mo avant), surface régionale,
  FFT de la mer, buffer du décor (16/36/64 Mio), détails, horizons.
  **Lecture de l'imagerie** (`earthImageryAniso`, `earthImagery` dans `trace.wgsl`, lues par `shadeLite`, `main` et la marche des crêtes) :
  par niveau, l'anisotropie du matériel jusqu'à 16 par les gradients de l'empreinte du pixel ; les niveaux pondérés par l'empreinte
  (`zf` ; `TUNE_ANISO` ne sert plus qu'à ce choix) et par la **distance au bord publié** : fondu fixe de 2 à 48 texels, ou **depuis J2-3
  (13 nov. ; ΔGPU kerr-mini −0,03 ms ; le levier `earthTiles.edgeFoot` et l'ancien fondu fixe retirés, lot R1)** à l'échelle de la portée de la lecture filtrée (`edgeWeight` : ½ des deux axes de
  l'empreinte + 1,5 texel de la mip, puis `EDGE_BAND` = 12 texels au moins), porté par `P.tiles.w` = 2 sans compilation ; les hauteurs
  gardent le fondu fixe (même lecteur que le CPU). Mesuré (M1 Max, e2e `j2-probes` `J2_PHASES=edge`) : GPU dans le bruit, fuite toujours
  nulle — [fiche J2-3](progress/j2/FICHE-J2-3-2026-11-13.md).
  ~~**Profondeurs de l'image d'avant**~~ (J2-5) : **retirées le 13 nov.** (J2-8 — +0,43 ms en vol sans gain ; la liaison 54 de `temporal` et
  `taau`, `momentsPrev` et sa copie supprimés ; [fiche J2-5](progress/j2/FICHE-J2-5-2026-11-13.md)).
  **Un seul historique long** (J2-6, depuis le 13 nov. : ΔGPU kerr-mini −0,04 ms ; le levier `singleHistory` et le double historique long retirés, lot R1) : `temporal` à α ≥ 0,5 (`TA.k.z`, le sol porté
  `TA.m2.w`), `taau` à l'α long (`TU.u.w`) ; aucune passe ni cible nouvelle. L'épingle de l'échelle du raster en vol se lève à part
  (non : à 2/3, −2,1 dB en virage contre une référence à pleine échelle, pour ~8 % de GPU ; l'épingle gardée, le levier `rasterScaleFree` retiré, lot R1).
- **Modules** : `TerrainRaster` (distance + profondeur W×H, `sunDepth` 4096×2048, maillages), `SceneryRaster` (indirects,
  listes 32 Mio, tsm), `Ship` (env, SH, ombre 4096×2048, `resolved` W×H, panaches demi-résolution, MSAA ; **depuis le 5 déc. 2026 le
  tableau des images des objets SIG** `gisMaps` — PLAN-GIS-VIEWER-AAA G4-3D, `ship.ts gisPicture` : `rgba8unorm-srgb` 512² mipmappé, une
  couche par image lisible (clé : la source et son chemin ; une image introuvable n'en prend pas — depuis le 5 déc., 6ᵉ lot —, ses fichiers distants gardés avec le projet pour le hors ligne), 4 couches à la première puis doublé jusqu'à 64 — ≈ 1,4 Mio la couche, 89 Mio au plus,
  calculé, non mesuré ; liaison 44 de `ship.wgsl`, lue par les matériaux 200…775 ; blanc 1×1 sans objet SIG ; **depuis le 10 déc. 2026
  (PLAN-DRONE-AAA D4, branche `sig-drone`) son pendant compressé** `gisKtx` — `ship.ts gisKtxPicture` : une image KTX2 de 1024² ou plus
  (les scans de drone, `KHR_texture_basisu`) transcodée hors du fil (`ktx-worker`) en BC7 ou ASTC 4×4 sRGB, ses premiers niveaux
  sautés jusqu'à 1024², 1 couche à la première puis doublé jusqu'à 128, borné à 160 Mio (`GIS_KTX_BUDGET`) ; ≈ 1,3 Mio la couche avec
  ses mips (mesuré par `gisPictureStats`, e2e `drone-scan`) ; liaison 46 de `ship.wgsl`, lue par les matériaux 800…1951
  (`KTX_MATERIAL` + couche + 128 × adressage) ; blanc 1×1 sans image compressée ; une image plus petite ou non carrée, ou un appareil
  sans BC7 ni ASTC, passe par le tableau 512² ; sur un appareil de moins de 18 textures échantillonnées par étage, les images des
  objets SIG sont coupées toutes deux, `gisPicturesOn`), personnage,
  station, **JWST (paresseux depuis le 24 nov. 2026 : maillage 107 384 sommets / 98 879 triangles ≈ 3,8 Mo, ombre depth32
  2048² 16 Mio seulement quand il est grand à l'image, boîte MSAA à sa taille — tout libéré loin ; `src/jwst.ts`)**,
  **SOHO (paresseux, même règle : 169 604 sommets avec le Centaur, 7,6 Mo, ombre 2048² 16 Mio ; `src/soho/renderer.ts`)**,
  Endurance, cartes en surimpression.

### 4.3 Mémoire mesurée

Jauge `#vram` (estimation par format, `src/bench/vram.ts`) : vues terrestres **1 434–1 578 Mio** (pic ≈ 1,55 Gio sur
kerr-mini, plafond visé 2 Gio, M0a/M0b 2/11) ; après T10, Paris 1 386 Mio, Chamonix 1 258 Mio ; autres mondes 915–1 210 Mio
(mesuré, kerr-mini, `docs/progress/refraction-horizons/M0a.md`, `T10.md`). Aucune mesure par étape du parcours (§7).
Depuis le 17 déc. 2026 le recensement (`src/bench/vram.ts` `installVramCensus`) tourne sur toute page, posé par
`load/trace-boot.ts` avant le renderer ; le débogueur des chargements et TARS (`loads` trace) le lisent. Relevé au passage (observé,
M1 Max, e2e `loads-debug`, `game:artemis` sans tuiles, 17 déc. 2026, arbre de travail sur `4afe4a205`) : 1 208 Mio, pic 1 363 Mio —
relief de la Terre 8192×4096 170,7 ; tuiles 144 ; une texture BC7 4096×4096×6 sans libellé 128 ; orthophotos 101,3.

### 4.4 Lectures GPU → CPU

Horodatages (1 frame sur 8 + la bande convergente chronométrée), histogramme de l'exposition (1 sur 4), sonde de mer (1 sur
15), **étiquettes du trafic (25 nov. 2026, `renderer.labelProbeFor`/`labelRead` : 1 image sur 2, au plus 48 marques × 5 texels de 4 octets copiés de `sceneDepth` — `COPY_SRC` ajouté à sa création — dans un tampon lisible, une lecture en vol ; aucune passe)**, compteurs d'herbe (≤ 4/s), sonde planétaire (fin de tâche), diagnostics à la demande (`rasterColumn`, `skyTable`…).
**Instruments de J2-0 (12 nov., éteints par défaut)** : la netteté (F5, une petite lecture par image : ~22 Kio à 1920 × 1080),
`sceneStages()` (trois images rgba16f d'un coup, à la demande), `sceneColor()`.

### 4.5 Soumissions hors frame

Mips d'imagerie (**depuis J2-1, 12 nov. : une soumission par image au plus**, faite par `earthTiles.publish()` au début de la frame
— §3 F ; avant : une **par tuile et par couche** arrivée, `orthoMips` ; comptées par image avec
`earthTiles.pubProbe` — octets, écritures, soumissions, passes de mips, ms du fil principal dans `putTile`/`putOrtho` : J2-0,
`pubLog`/`pubStats()` ; leur temps GPU reste non mesuré. **Mesuré** (12 nov. 2026, vol J0 de 56 s, e2e `j2-probes`, code 22c69cc6 + J2-0,
[fiche J2-0](progress/j2/FICHE-J2-0-2026-11-12.md) §5) : kerr-mini ~8 Mio/s, fil principal p50 0,2 / p95 2,9 / max 9,5 ms par image,
79 images sur 963 au-delà de 2 ms, au plus 9 soumissions de mips dans une image ; M1 Max p95 1,3 / max 9,0 ms, 11 soumissions au plus ;
les mips seules ≤ 0,4 ms p95 côté CPU — le coût est l'écriture), cartes de la Terre et HD
(`earth-maps.ts:275`, `hd-maps.ts:319`), BC7/BC5 (`bc-encode.ts:219`), nuages du jour (`day-clouds.ts:180`, au changement
de date), mips des écrans du cockpit (`mipgen.ts`, `main.ts:9111/9309/9364`), ciel, bruit 3D, tuile des géantes (au
chargement), carte 3D. Leur coût GPU n'est pas mesuré : il tombe dans l'intervalle de complétion de la frame suivante.

---

## 5. Profils de rendu et compilation

**Profils machine × environnement (PLAN-REGLAGES-MACHINES D1–D4, 15 déc. 2026).** Le jeu lit l'environnement où il est
(`src/quality/environment.ts`, `__bh.env()`) et la machine reconnue (`src/quality/machine.ts`, `__bh.machine()`). En mode Jeu
automatique, le profil (`src/quality/profiles-data.ts`, écrit par `bun scripts/profiles.ts --write` depuis le banc de coût
`env-cost`) fixe le temps d'image que visent les gouverneurs (`renderer.frameBudget` → `governedBudget` : 60 images/s sur le M1 Max,
25 sur kerr-mini) et remplace les plafonds devinés du palier pour `realtimeEps` et `realtimeSteps` (`effectiveQuality`). Les
autres réglages du profil (`pixelRatio`, `earthRasterScale`, `earthRasterShading`, `denoise`, `motionDetail`, `cloudDetail`,
`farFieldLut`) passent par une copie des réglages (`quality-policy.ts profiled`), lue par `renderer.frame`, par le dimensionnement des
cibles (`main.ts resize`) et par le gouverneur (`game/governor.ts`, ses dépendances) ; les cibles sont refaites quand le profil change
d'environnement ; les réglages du joueur ne sont jamais écrits. **Sur la Terre avec son matériau (`shadeLite`), aucun gouverneur ne
suit le budget pour la résolution ni l'ombrage** : le gouverneur tient l'échelle à celle du raster (`earthRasterScale`) et la cadence
« auto » vaut 1 (J2-7) ; seuls les blocs du ciel tracé suivent le budget. Les profils y fixent donc l'échelle, le ratio et la cadence
(lu dans le code après le gros e2e de D, 15 déc. 2026). Les blocs du traceur (`realtimeSubsampling` « auto ») ne sont jamais figés.
Le banc mesure deux marches de ratio (0,75 et 0,6), l'optimiseur les prend en échelle ; une classe porte la chaleur de sa machine
(`heat`, 1,5 sur le M1 Max : les profils sont calculés pour la machine chaude) ; les valeurs trouvées par le gros e2e là où
l'estimation ne suffit pas s'appliquent telles que jouées (`scripts/profiles.ts TIGHTEN`). Mesuré le 15–16 déc. 2026 : plancher tenu
dans les dix environnements sur kerr-mini (24) et le M1 Max (30). Seule la précision est touchée (D6) ; une valeur changée à la main
reste au joueur.

### 5.1 Quels groupes de passes pour quel chemin

**Décision de Sam (15 déc. 2026) : le mode tracé ne sera plus utilisé à la surface de la Terre.** Près du sol, la visibilité
est celle du raster (`earthPipeline: "raster"`). Le chemin tracé du sol et du décor (`earthGround`, `windsockShade`, le profil
`earth-trace`) n'y est plus une cible : ne pas y valider de rendu ni y mesurer de coût. Aujourd'hui le raster y retombe encore
sur le tracé là où il ne peut pas servir (sans relief réel, à pied, hors ligne, sondes, vues relativistes — `settings.ts`
`earthPipeline`) : ces cas sont à reprendre en raster. Le retrait du chemin (réglage, noyaux, compilations) reste à dater dans un
lot à part, selon la règle 2 (un levier allumé perd son ancien chemin).

**Formations météo (13 déc. 2026).** `TABLE_WXGRID` garde sa taille. Le dernier mot, zw, porte les indices de
`cloudForm` et `cloudDetail`. En automatique, épaisseur, hauteur et couverture de chaque couche guident la famille.
Le choix manuel concerne la couche météo la plus basse. C7 et C8 lisent la même densité grossière que C11.
Le changement de forme invalide la clé d'ombre et le dixième scalaire du dernier rang de données de C8
(`clvPrev(9)`). L'historique image est invalidé au changement de forme ou de qualité. Les profils Performance,
Équilibré, Ultra et Cinématique demandent 10, 16, 28 et 56 intervalles par couche dans la passe éclairée, hors
surcharge de mesure. Les deux derniers ajoutent 16 intervalles dans les 900 premiers mètres près de la couche.
La marche s'arrête sur opacité. La couverture nulle écarte les lectures de forme. Les volutes à 200 m déforment le
support pour la caméra comme pour le Soleil. L'érosion de détail à 12,5 m décroît de 3 à 25 km, celle à 50 m de
25 à 120 km (longueurs d'une unité du bruit, pas des résolutions d'image). Le profil Performance réutilise le
damier de C11/C12 si l'historique est valide et le déplacement inférieur à 4 px par image, hors sondes.
Sinon, Équilibré et Performance alternent deux diagonales de C11 lorsque la pose courante est proche de la
précédente (mouvement total < 32 px et parallaxe < 9 px ramenés à 800 lignes, rotation < 0,032 rad).
Il faut la vue principale et un historique valide. Le bit 512 de `P.frame.z` commande cette répartition.
C11 prépare le repère du volume de lumière C8 une fois par rayon et par couche intersectée si le cache est
disponible. `clvTau` reçoit le rayon géocentrique et la direction déjà calculés pour la densité. En dehors de la
grille, le calcul retrouve la marche vers le Soleil. Les budgets et la résolution sont inchangés.

C12 (`CT.y` = 0 complet, 1 quart, 2 diagonale) parcourt une seule fois les voisins frais pour reconstruire les
trous et calculer les bornes, la moyenne et la variance. Les quatre voisins cardinaux en diagonale ou les deux à
quatre voisins immédiats au quart donnent la couleur prémultipliée. Le voisin le plus couvert fournit la profondeur
en une lecture. Les échantillons plus éloignés du damier servent seulement aux bornes et aux moments. Sans
historique ni trou, la lecture directe reste disponible. La diagonale accorde 16 % à la nouvelle mesure et 6 % à
une reconstruction. La part courante monte à 72 % lors d’une rupture de couverture uniquement si la moyenne
locale confirme une variation dans le même sens. Aucun changement de cible ou de liaison.

Les rayons rasants de 12 à 65 km
passent progressivement à une répartition cubique pour mieux échantillonner le proche.
Ultra, Cinématique et les rotations rapides gardent la demi-résolution entière. La carte mondiale garde sa couverture et sa
rotation. `mapCloudRelief` module son volume et sa densité d'ombre avec la même famille (cumulus en automatique,
relief supplémentaire coupé en Performance auto). La couche plane prend le relais entre 25 et 35 km. De 15 à 30 km,
les préréglages locaux s'effacent au profit de la carte. Cette transition ne garantit pas la persistance d'une cellule
locale depuis l'orbite. Aucune nouvelle clé de compilation par profil.

En mode Sur mesure, les couches ordonnées et bornées alimentent le bloc WX existant. Changer de météo ou modifier
les conditions locales invalide l’historique et signale une rupture à C7/C8. C8 partage rayon et poids local entre
couches et ignore les points hors enveloppe sans déplacer la fin du trajet vers la carte. C11 pondère l’érosion fine
selon la largeur de l’intervalle de marche. De 100 à 600 m, le détail à 50 m rejoint une érosion constante de 0,15
(approximation). Au-delà, la lecture est évitée. Même principe pour la brume Ultra/Cinématique de 30 à 160 m.

**Lumière du jour (27 déc. 2026, B11 à B13 du [plan Beauté](PLAN-BEAUTE-BUDGET-CONSTANT.md)).** Aucune passe, texture ou liaison nouvelle.
E19 : de jour, `readMeter` ajoute 0,8 EV (0,5 en HDR) sous « AgX punchy » (`space-eye.ts` `dayRaise`), pondéré par `shadowKeep`
(Soleil au-dessus de 4 à 15°, sans éclipse, sous 20 à 60 km). `earthAir` et la table TLUT : l'ozone est une couche de 10 à 40 km
(`airOzone`, son jumeau `ozoneAt`) et ne suit plus les molécules ; ses coefficients et ceux de Rayleigh viennent d'une intégration spectrale. F1 : `D.lensB.w` porte la balance D55 (`DAYLIGHT`,
60 % de jour, profil Caméra seul). Leviers de mesure : `renderer.dayRaiseOff`, `renderer.dayWhite`.

Dans `earthAir`, les bits 11–15 de `P.frame.z` portent 1 + le nombre de pas de 5 % pour `sunShafts`
(0 réservé aux anciens appels, équivalent à 100 %). La diffusion simple suit la carte d’ombres C7, avec interpolation
depuis le voile local et contraste borné au-delà de 100 %. Pas de lecture de carte à 0 %, si le Soleil est occulté
ou si la variante coupe ces ombres. Pas de nouvelle passe ou texture. La diffusion multiple garde le voile des couches.

C7 prend de 16 à 24 intervalles en Performance, 24 à 32 en Équilibré et 40 en Ultra et Cinématique.
Les bandes de huit lignes sont actualisées en huit images dans les deux premiers profils et en quatre dans les
autres, sauf déplacement du repère, changement de régime ou de météo. Le réglage de mesure `csmEvery=1` force
la carte entière. En vol, C7 conserve la base et la profondeur solaires et déplace son centre dans le plan
de la lumière par pas de huit texels, alignés sur les groupes de calcul. La texture 384² fonctionne en tampon circulaire sur ses deux axes. Les bandes
entrantes sont calculées immédiatement, les autres gardent leur calendrier en coordonnées physiques.
`TABLE_CSM[2].w` contient les offsets x + 4096 y, entiers exacts en f32. Le lecteur commun
`system/cloud-shadow.ts` borne les quatre voisins dans la carte avant de les adresser dans le tampon. Les deux extrémités de chaque axe sont calculées une seule fois puis combinées pour les quatre lectures.
Aucune nouvelle texture. Un saut de 20 km, une rupture de météo ou une rotation solaire excessive impose
le calcul complet. En Équilibré et Performance, le seuil angulaire vise un quart de texel à 40 km ou à
la portée oblique jusqu'à 13 km si elle est supérieure, avec le seuil historique de 0,00035 rad comme plancher.
Ultra et Cinématique conservent ce dernier seuil. C7 mutualise la distance et la pondération météo
de ses couches. Le vent est comparé entre images modulo
204 800 m. Au-delà de 12 m par image, le bit 1024 invalide C7 et C8 et force une marche complète sans historique.
Sur huit images ordinaires la dérive cumulée est alors au plus de 96 m, sous un demi-texel de C7.
Lorsque la météo locale remplace entièrement la carte, C7 saute la densité mondiale. La signature commune de C7
et C8 est un entier sur 24 bits représentable en f32. Elle inclut les familles, le régime de marche des ombres,
les couvertures et épaisseurs optiques quantifiées.
C8 stocke la racine de la profondeur optique en R32F. C11 interpole cette racine, avec des poids horizontaux
lissés, puis la remet au carré. Les échantillons des 900 premiers mètres utilisent désormais le même cache que
les autres. En temps réel Performance et Équilibré, la densité vue sur le rayon fournit les 60 premiers mètres
vers le Soleil et un échantillon décalé fournit les 120 suivants. Les autres profils gardent deux lectures.
Le cœur des couches optiquement épaisses atténue les deux apports ambiants selon la masse de la colonne.
C12 parcourt le damier avec un pas de deux, y compris pour un point calculé. Dans les 5×5 positions, seules
les valeurs fraîches contribuent aux bornes de couleur. Les points reconstruits récupèrent la distance du
voisin le plus couvert. En Performance, la pose, le roulis, le champ de vision et la parallaxe de l'image
courante sont contrôlés avant C11. Le bruit bleu avance à chaque nouvelle évaluation du pixel. La grille CPU compare les 25 points et efface les données
précédentes lors du retour au ciel clair. L'évolution du bruit déplace le champ sans changer sa longueur d'onde.

| Groupe | Tracé (espace, Gargantua, Terre > 100 km ou `trace`, **le marcheur sur la Terre**) | Terre raster | Autre monde raster | Convergence (vue fixe, photo) | Offline |
|---|---|---|---|---|---|
| A1 warp, A2 planet probe | oui | oui | oui | oui | non |
| B1 horizon bake | corps HD | — | oui | oui | non |
| B3 cockpit mask | cockpit | cockpit | cockpit | non | non |
| C1 sea fft | mer proche | si mer vue | Miller/Titan | si due | si due |
| C3–C5 cache, horizons, rivage | non | oui | non | non | non |
| C6 visibilité, Soleil, GTAO, tsm | non | oui | C6′ | non | non |
| C7–C8 ombre et volume des nuages | près de la Terre | oui | non | non | possible |
| C9 sky ambient | près de la Terre | oui | non | oui | près de la Terre |
| C10 aerial | dans l'air | oui | dans l'air | non | non |
| C11–C12 nuages demi-résolution | **non** (exige l'indice) | oui | non | non | non |
| C14 `main` | un rayon par bloc | **ciel seul** | ciel et loin | noyau `q` par bandes | `q`/`rt` par bandes |
| C15–C19 astres, étoiles, shade, lite, eau | non | oui | `body lite` seul | non | non |
| D sonde env | vaisseau/marcheur | ≥ 1 frame sur 2 | oui | tant que spp < 32 | oui |
| E5–E6 temporal, taau | oui | oui | oui | relais seul | non |

**Le marcheur sur la Terre est tracé** (`terrainRasterEligible` : `!walking` ; trace.wgsl `rasterPrimary` : `P.walk[0].w < 0.5`) : la marche du
traceur rencontre la grille de sol que ses pieds touchent. Mesuré le 15 nov. 2026 (PLAN-J5 J5-3, kerr-mini, Chamonix) : tracé 54,8 ms (×8,
à échelle fixe 115,8), le raster — levier de mesure `renderer.walkRasterOn` — 67,3 ms (chaque pixel, à échelle fixe 67,8), son image nette ;
le contact des pieds en raster reste à vérifier.

Le mode photo laisse converger la vue fixe sur le noyau de qualité (`rasterHold`, `main.ts:8660`) ; **hors du mode photo, avec
l'allègement `lightStillTrace` (9 déc. 2026, auto au tier ≤ 1), une vue fixe près de la Terre est tenue comme sous le raster même
avant qu'il soit prêt** (`renderer.ts` `rasterHeld` : `rasterEligibleNow || (lightStillTrace && nearEarthNow)`) — ni raffinement
tracé ni compilation du noyau `q` ; sur l'iPad, l'avion gelé au départ compilait `main (quality)` (features 67109600), un second jeu de
noyaux dans le processus GPU de Safari quand celui du vol arrivait (coût mémoire mesuré par l'A/B qui suit, PLAN-REGLAGES-MACHINES §0 ter) ; un PNG repasse le display dans sa
propre soumission (`renderDisplayed`) ; **depuis le 4 déc. 2026, `encodePost` n'y repasse que pour une cible hors ligne** — la vue
vivante l'a eu dans sa frame : repassé, il reprojetait l'historique temporel une seconde fois du mouvement de l'image et doublait le flou
de mouvement, et l'historique sali traînait sur les images suivantes (les films promo HDR10, un `exportHDR` par image : étoiles en
traînées, sol flou, absents des films SDR capturés à l'écran ; Sam) — **depuis le 15 nov. 2026 (PLAN-J5 J5-4), `exportPNG` de la vue
vivante sort l'image telle que l'écran la montre** (l'image du suréchantillonnage temporel à la taille de la toile où il a tourné : 1920×1080
sur kerr-mini, contre 1440×810 avant, l'image native à l'échelle 0,75) ; `exportRGBA` garde l'image native (une taille stable d'une image à
l'autre : les time-lapses), `shown` l'autre ; l'état du suréchantillonnage rendu après l'export (il le coupait, l'image suivante perdait son
historique). **Depuis le 3 déc. 2026 (PLAN-VIDEOS-PROMO PV6), `exportHDR`** relit la même image affichée en flottant
(`renderDisplayed` en 16 bits avec le drapeau HDR : la correspondance étendue `hdrMap` jusqu'à `hdrPeak`, 1 = blanc SDR, à la taille de
la toile, `rgba16float`, sans tramage ni interface) : la source des films promo HDR10 (`__bh.film.hdrFrame`, `src/hdr10.ts` : BT.2020,
PQ, 10 bits). Une relecture entre deux images, seulement pendant un film HDR ; aucune passe ni cible nouvelle dans la frame, son coût
n'est pas mesuré. Sonde `export-parity` : export contre écran 1,33 niveau en moyenne (l'interface restée à l'écran), A/A 0,12, +1 EV 23,65. Le télescope n'a pas de chemin
propre (même frame, autre champ). L'offline (`offlineFrame`, `renderer.ts:11207`) n'a ni raster ni cache.

### 5.2 Le traceur : un fichier, des noyaux spécialisés

Depuis le 19 déc. 2026, le worker et le repli sur la page élaguent d'abord le point d'entrée, puis chaque fonction
encore appelée, une fois par spécialisation. Les appels sont reconnus par identifiant puis recherchés dans la table
du module. Les déclarations locales sont comptées avant élagage pour préserver les masquages. L'analyse sans entrée
garde tous les corps. Les clés, la file, les caches et les sources émises sur les 24 cas comparés restent inchangés.

`trace.wgsl` (16 541 lignes, 64 constantes `override`, 15 points d'entrée) est d'abord **composé** selon les limites du
device (`composeTracer`, `tracer-source.ts:33` : 14 injections — forêt, cache, indice raster, Soleil, nuages, tsm, horizons,
GTAO, détails, ortho, surface, décor, mer, aérien). Ses dérivés sont découpés dans son texte (`warpShader`,
`terrainCacheShader`, `terrainRasterShader`, `bodyRasterShader`, `forestModuleOf`) : **toute modification de
`trace.wgsl` change aussi leurs sources et invalide leur cache navigateur.**

Puis pour chaque **clé de fonctionnalités** (bits 0–30, `tracer-kernels.ts:94–147` : radio, polarisation, jet, spot,
volume, trou de ver, disque épais, corps, pistes, Kerr, météo, ombre, surface, décor, aurore, cache, vue de coût, tune (20–24),
`NEAR_KIND` (25–28, 4 bits depuis le 16/12), raster primaire, raster terrain), chaque point d'entrée est **spécialisé** : constantes fixées, branches
mortes et fonctions inatteignables retirées du source (`wgsl-specialise.ts`, dans `wgsl-specialise-worker.js`), puis
compilé par `createComputePipelineAsync`. Le **profil Terre-raster** (bit 29) fixe météo, aurore, ombre, surface, décor
pour tout le vol bas : une seule série de constantes, donc pas de recompilation quand le décor ou la météo arrivent.
`NEAR_KIND` vaut 0 dans la sonde de lumière (`env`, tout corps proche), **sauf, depuis le 22/12 (EW2 quatrième lot), pour les clés
de la Terre proche dont l'`env` n'appartient qu'à elle** (`envNearKind` : `strippedBits` ≠ 0) : 1 ; `coveringVariant` ne prête
cette sonde à aucune clé d'un autre corps proche. `shade` reçoit en plus `EARTH_MAPS_ON` (son entrée ne laisse passer que la Terre
proche avec son air et ses cartes).

**Depuis le 15 déc. 2026 (B1)**, la clé a une forme pure : `system/kernel-key.ts` (`composeKernelKey`, `decodeKernelKey`,
`describeKernelKey`). `writeParams` pose toujours ses bits là où il calcule l'état de la scène, mais il nomme en même temps
chaque entrée (`renderer.keyInputs`). Chaque image, le renderer vérifie que la fonction pure redonne sa clé : un écart compte
dans `keyMismatches`, et l'e2e `load-walk` exige 0. Les clés vivantes sont gardées avec leurs entrées (`keyCensus`, 256 au
plus) : c'est la liste des clés qu'un parcours atteint, celle dont partiront l'anticipation (B3) et la calibration (B4). Les
entrées restent calculées dans `writeParams`. **Depuis le 16 déc. 2026, l'explorateur des clés atteignables**
(`tests/verify/keys-explore.test.ts`, son monde `tests/verify/key-world.ts`) les recalcule sous Bun à partir de l'état du jeu :
réglages des scènes (`presets`, `applyPreset`), corps de la scène (`sceneBodies`, `nearKindOf`), météo (`weatherAt`,
`weatherGpu`), `featuresOf` du renderer lui-même, et les conditions de `writeParams` écrites une fois chacune. Depuis le titre
du premier lancement, il parcourt les lancements du titre, les 37 groupes de scènes, les voyages vers chaque corps, les hauteurs,
le marcheur, les latitudes et les zones du sol satellite. À chaque état, il essaie toutes les vues possibles (météo, aurores, nuit,
éclipse, piste proche), sur un appareil avec l'indice raster et sur un appareil sans. Résultat : 624 états, exploration close,
**160 clés pour les parcours (107 noyaux distincts)**, et 1 140 de plus quand on change un ou deux réglages du trou noir. La liste
est générée dans `src/load/reachable-keys.ts` (`bun scripts/reachable-keys.ts --write|--check`) et lue par le premier lancement
de la calibration (B4). L'explorateur a trouvé que le bit 1024 de la météo terrestre était posé sans son entrée : chaque image
nuageuse sous 32 km comptait un écart. C'est corrigé, et un test exige désormais que chaque site nomme son entrée.

| Emplacement | Entrée | Rôle | Compilé |
|---|---|---|---|
| `rt` / `q` | `main` | rayons du temps réel / intégrateur de qualité | `rt` dans la cascade ; `q` pour une vue fixe, photo, offline |
| `discs` | `main` + `DISC_ONLY` | astres en raster | fin de cascade ; pas dans le profil Terre-raster (23 déc. 2026 : `main` les dessine) |
| `env` | `env` | sonde de lumière | cascade |
| `lut` / `lutq` | `lut` | champ lointain | après la 1re image, si aucun `LUT_BLOCKERS` |
| `air` | `aerial` | perspective aérienne | après la 1re image, bit des corps |
| `shadeMark`, `shadeLite`, `shadeWater`, `shadeStars` | idem | matériaux raster ; `shadeWater`, `shadeStars` et `clouds` pour la Terre seule (23 déc. 2026 : les autres mondes les compilaient sans jamais les lancer) | cascade raster |
| `shadeLiteBare`, `shadeLiteLightBare` | `shadeLite`, `shadeLiteLight` + `LITE_TILES` 2 | matériau et lumière des tuiles de sol nu (Terre) | après `env`, mis en service ensemble ; `shadeLite` et `shadeLiteLight` ombrent ces tuiles jusque-là |
| `shadeLiteUnder` | `shadeLite` + `LITE_TILES` 3 | tuiles de sol nu sous l'image de la mer proche : sa sortie seule | après `shadeLiteBare`, seulement quand la mer proche est dessinée (`liteUnderWanted`) ; `shadeLiteBare` ombre ces tuiles jusque-là |
| `clouds`, `skyFill` | idem | nuages demi-résolution, ciel d'attente | **avant `main`** sur une clé Terre froide |
| — | `skyAmbient`, `cloudShadow`, `cloudLightVolume` | tables de l'air | paresseux, **module entier non spécialisé** |
| — | `probe` | sonde de précision (outil) | à l'appel |

**La file** (`CompileQueue`, `util/async-resource.ts:57–179`, instance `renderer.ts:1155`) : un emplacement + un second pour
une tâche urgente ; limite de blocage apprise (max(60 s, 3× la plus longue)) ; une compilation < 5 s compte comme un
succès de cache. **Depuis le 22 déc. 2026, sur une machine qui compile lentement** (une vraie compilation de plus de 15 s déjà
vue, et 8 fils matériels ou plus : un PC Windows, où Chrome ne garde aucun gros pipeline d'un lancement à l'autre, §5.5) :
jusqu'à **3** compilations urgentes côte à côte (`CompileQueue.parallel`, `renderer.compileParallel()`), et la cascade démarre
`env` (et `discs` pour une clé qui l'a encore ; `shade` jusqu'au 23 déc. 2026) en même temps que `main` ; chacun reste pris à son étape, dans le même ordre (`compileParallelOn`,
levier de mesure). Ailleurs, une à la fois comme avant. **Le même jour**, tant que les cartes de la Terre ne sont pas arrivées
alors que le raster va dessiner le sol (les premières secondes d'un vol lancé du titre), la clé tracée de la Terre proche n'est
plus compilée (`rasterMapsHoldOn`, 30 s au plus ; l'étage 0 dessine pendant ce temps) : sur louis-pc, son `main` occupait 229 s
de compilation pour une image que le raster remplace en quelques secondes. **La cascade d'une clé** (`realtimeCascade`, `renderer.ts:5610–5709`), clé Terre-raster froide :
**L'étage 0** (B2, 15 déc. 2026, `system/stage0.ts`) : avant toute cascade, un module minuscule (`shaders/stage0.wgsl`, ≈ 1 s de
compilation à la création du device, mesuré sur le M1 Max en headless) dessine l'image quand rien d'autre ne le peut — le corps proche
en globe filaire éclairé sur sa vraie figure (WGS84 pour la Terre ; son graticule de 30° à 0,001°, chaque niveau apparu quand ses
lignes s'écartent de 4 pixels), le bleu de l'air près du sol, l'ombre du trou noir et un anneau, des points pour les étoiles. Il
remplace le dernier cas de `traceVariant` (l'image gardée : classe A) ; `__bh.loads` le classe V « stage-0 ». Son exposition est
celle de sa première image (une exposition suivie image à image courrait après sa propre image). Les liaisons : un uniforme à lui
(12 vec4, 13 depuis D27) et les `accum`, `moments`, `stamps` de la cible (groupe 0 ; depuis D27 un groupe 1, les lignes du maillage
et les distances et identités du raster, des 1 × 1 hors de l'aspect 1 — mise en page explicite). **Les volets** (C3, 15 déc. 2026, D8) : dans un vaisseau, la vue cockpit
prise pendant l'attente (`load/wait-view.ts`), l'étage 0 dessine des lames sombres là où serait le monde (`shut.x`, 0 ouvert … 1
fermé, adouci en 0,6 s par le renderer) ; le verre du cockpit, dessiné dans la scène, les montre comme il montrerait le monde. La vue
d'avant est rendue telle qu'elle regardait depuis le 30 déc. 2026 (`controller/piloting.ts` `waitMount`), sauf si une scène, un appareil
ou une vue a été choisi entre-temps.
**Le fondu** (C4, 15 déc. 2026) : *remplacé le 18 déc. 2026* — il mêlait l'étage 0 dans `accum` 600 ms de plus ; les pixels que
l'ombrage entrelacé ne refait pas convergeaient vers son fond sombre, et la mesure de la lumière lisait ce mélange.
**Apparition et effacement par-dessus l'image du jeu** (C4, 18 déc. 2026, demande de Sam : « surimposée sur la vraie image du jeu
avec effet de disparition, idem pour l'apparition ») : **à l'apparition**, l'image finie de la scène est copiée (`stage 0 under`) et
un anneau s'ouvre en 0,9 s depuis le centre (`anim.x` = 1) : devant lui l'image du jeu, sur son front une lueur cyan, derrière lui
les lignes de l'étage 0 qui s'impriment, son fond gagnant sur l'image gardée dans une traîne (`IN_TAIL` 0,45 hauteur d'écran).
**À l'effacement**, E20 : l'étage 0 redessiné par-dessus l'image finie revenue, son fond fondu en 0,45 s, ses lignes tenues le temps
que l'exposition se pose, puis balayées par un anneau (1,5 s). **Le défaut corrigé avec lui** : le gain de l'étage 0 dans `accum` était
`preExposure(EV)/2^EV` — or `accum` tient la radiance, que le resolve pré-expose ensuite — : l'étage 0 était ≈ pré-exposition fois
trop clair (×1 700 à 14,7 EV ; luminance affichée 88 au lieu de 0,09, sonde orbitale), la mesure de la lumière abaissait l'exposition de
8 diaphragmes (14,73 → 6,87 EV) et il fallait plus de 6 s pour la remonter : **l'écran noir** que Sam voyait après la grille. Gain
désormais `2^−EV` dans `accum`, `pre/2^EV` dans l'image finie ; la mesure de la lumière suspendue tant que l'étage 0 couvre l'image
(`stage0Covers`) ; au retour, les échantillons de l'étage 0 rejetés de l'accumulation (`validFrom` repris, historique temporel
invalidé). Mesuré (M1 Max headed, 18 déc. 2026, e2e `stage0` et sondes) : l'exposition reste à 0,03 EV près dans les trois scènes.
Planche : `docs/progress/reglages-machines/b2-etage0/c4-transitions-2026-12-18.jpg`. `renderer.stage0Pace` (1 ; 0,2 cinq fois plus
lent) est un levier de mesure pour en capturer les images. Coût de E20 et de la copie : non mesuré.
**Ses aspects** (D27, 16 déc. 2026 — Q20 : trois maquettes du filaire montrées à Sam ; **D32, le même jour : Sam choisit le maillage
vrai, optimisé, et les contours de la Terre** — voir la fin de ce paragraphe ; ce qui suit décrit les maquettes telles que montrées) :
`renderer.stage0Style` / `__bh.loads.setStage0Style(n)`, un levier sans réglage du joueur. **1, le maillage vrai en lignes** : près du
sol, le patch et les anneaux que C6b vient de dessiner sont redessinés en arêtes par C13b′ (`stage 0 wire`) et l'étage 0 les lit
(groupe 1 : les lignes, les distances et identités de C6b) : faces sombres éclairées par leur normale, lignes du patch vives, celles
des anneaux plus pâles selon leur rang, objets du décor (bâtiments, arbres) **seulement détourés** (changement de distance ou
d'identité : leurs maillages ne sont pas redessinés) ; ailleurs — le ciel, la Terre vue de l'orbite (pas de raster), un autre monde,
le trou noir — le globe du graticule. Le maillage est éclairci par sa densité à l'écran (C13b′) : à 600 m, tout le sol lointain, vu à
l'incidence rasante, serait un feutre de lignes. Il ne dépend d'aucun noyau du traceur, mais de C6b (le cache des hauteurs et la
visibilité déjà là) : sur un cache froid au démarrage, avant la première visibilité, il retombe sur le graticule. **2, le balayage** :
le globe sombre, son graticule pâle, une bande vive qui court de sous la caméra à l'horizon (3 s, en log de la distance) et allume le
graticule derrière elle ; hors du corps, la même bande descend l'écran. **3, l'hologramme** : globe translucide (les étoiles au
travers), bord lumineux (Fresnel), graticule cyan ; sur toute l'image une teinte cyan, une ligne sombre sur trois, une bande qui
défile, un scintillement à 15 Hz. Le balayage et le scintillement suivent l'horloge murale (`anim.x`) : le temps de la scène est
tenu pendant l'attente (C5). Planche : `docs/progress/reglages-machines/d27-filaire-maquettes-2026-12-16.jpg` (e2e `stage0-styles`,
`scripts/media/`). Coûts mesurés le 16 déc. 2026 (M1 Max, headless, profileur une image sur une, ~80 images, sans A/A) : `stage 0`
0,04–0,15 ms près du sol et dans Gargantua, 0,26–0,30 ms en orbite, sans écart lisible entre aspects ; `stage 0 wire` 4,3–6,0 ms.
**D32 (16 déc. 2026)** : l'aspect 1 devient le défaut, le balayage et l'hologramme sont retirés (0, le graticule seul, reste un levier
de mesure). Le maillage est allégé : chaque sommet placé une fois par une passe de calcul (C13b″), chaque arête tirée une fois et lue
là, l'éclaircissement décidé sur le triangle projeté avant toute rastérisation — mesuré 2,4 ms au lieu de 4,7 ms à Edwards, 1,7 au lieu
de 4,3 au large de Toulon (même e2e, M1 Max ; kerr-mini non mesuré). **Les contours de la Terre** (« montrer grossièrement les formes
des continents, pays sur le maillage ») : côtes et frontières terrestres de Natural Earth 1:50 M, simplifiées à 0,01°, coupées en
cellules de 1° (une marge de 0,1° autour de chacune) — `scripts/build-stage0-geo.ts` → `assets/stage0/earth-outline-segments.bin`
(105 000 morceaux, 81 au plus par cellule, 504 Kio), chargées au démarrage du device (`Stage0.loadOutlines`) ; l'étage 0 mesure la
distance du point de la Terre sous le pixel aux morceaux de sa cellule — sur le globe du graticule comme sur le sol du maillage (son
point tiré de la distance du raster) — et trace une ligne d'un pixel et demi, les côtes blanc chaud, les frontières ambre ; au-delà
d'un demi-degré par pixel, elles s'effacent. Un champ de distance sur une grille de 20 km, essayé d'abord, faisait des taches près du
sol (son interpolation ne descend pas à zéro entre deux texels). Planche :
`docs/progress/reglages-machines/d32-filaire-contours-2026-12-16.jpg`.
**L'attente tient le vol** (C5, 15 déc. 2026) : tant que le dernier tracé temps réel n'a pas dessiné le monde (l'étage 0, ou l'image
gardée), `renderer.sceneMissing` est vrai, la session tient le vol (`wait`) et la phase reste « temps réel » à chaque image : les
noyaux de la scène sont redemandés à chaque image, la vue immobile ne converge pas sur le noyau de qualité pendant l'attente.
`shadeLite` → `skyFill` → `clouds` (une image du ciel et du sol en quelques secondes) → `main` → `shadeWater`,
`shadeMark`, `shadeStars` → `env` → `shadeLiteBare` (`discs` avant le 23 déc. 2026) → [attente 1re image et fin du titre] → `lut`, `aerial`.
Si une autre clé couvre déjà le tracé (`coveringVariant`), les noyaux raster passent avant `main`. Le **noyau général**
(toutes fonctionnalités) n'est plus compilé au démarrage (`generalOnDemand = true`, `renderer.ts:5728`) : seulement pour
`FEATURES_ALL`, l'échec d'une scène ou un test.

**Caches** : dans la session, LRU de 4 clés (`variantCacheMax`), mémo de 64 pipelines par constantes, 32 modules
spécialisés par texte ; **entre sessions, seulement le cache du navigateur/pilote** (aucun hachage ni persistance par
l'app). Sur Mac il rend la relance rapide ; sur Windows il ne garde pas les gros noyaux (§5.5). **Pourquoi** (mesuré sur
louis-pc le 22 déc. 2026, sources de Chromium lues) : le cache WebGPU de Chrome (`<profil>/Default/DawnWebGPUCache`) a la
taille de `GetDefaultGpuDiskCacheSize()`, **6 Mo** par défaut. Sur disque, le format « blockfile » refuse une entrée de plus de
≈ 1/8 de cette taille (≈ 768 Ko) ; or Dawn y range pour un pipeline des blobs de 650 Ko à 2,2 Mo (le `env` du trou de ver :
834, 835, 1 649 et 2 227 Ko). Dans le processus GPU, Dawn ne lit qu'un cache mémoire LRU de la même taille, rempli au
démarrage par tout le disque. `--gpu-disk-cache-size-kb` agrandit le disque, mais Chrome ne transmet pas cette option au
processus GPU : le cache mémoire reste à 6 Mo (lu dans les sources et dans la ligne de commande du processus) et, déduit
de la mesure, les gros blobs en sont chassés par les autres au chargement. Avec le GPU dans le processus du navigateur
(`--in-process-gpu`, option de diagnostic) et 512 Mo, la relance ne compile plus rien. Ce n'est donc pas un réglage
qu'un joueur a. Ce que l'app peut faire : des blobs sous ≈ 700 Ko par pipeline et un ensemble par scène sous 6 Mo, petits
pipelines compris. Vulkan, qui éviterait DXC, n'est pas offert à WebGPU par Chrome sous Windows (essayé le 22 déc. : toujours
D3D12 ; carnet `compilations.md`). Pour la Terre, chaque gros pipeline range ≈ 5× son DXIL (deux copies de la taille du DXIL et
un blob ≈ 3× plus gros) et la scène remplit 30 Mo : pour qu'aucune entrée ne dépasse la limite, il faudrait un DXIL sous ≈ 250 Ko
par pipeline, et pour tenir dans 6 Mo, environ cinq fois moins de code compilé par scène. Découper ne réduit pas le total.

**Ce qui recompile** : réglages de `featuresOf` (bande, polarisation, jet, spot, flot chaud, trou de ver, épaisseur du
disque) ; passage raster ↔ tracé (altitude au-delà de la bande de 100 km — depuis le 16 déc. 2026, D16 : le raster quitté à 102 km,
repris sous 98 km, `rasterCeiling` de `system/terrain-cache-layout.ts` ; avant, une comparaison simple à 100 km à chaque image —,
latitude, marche, polarisation, mode) ; changement de corps proche
(`NEAR_KIND`) ; hors profil Terre-raster seulement : pistes, éclipse, aurore, météo/poussière ;
qualité/offline ; `csmEvery`/`clvEvery`/`skyAirN` (modules entiers) ; classe de device (composition) ; perte du device.
Une clé « en avance » est compilée quand la surface ou le décor vont arriver (`aheadKey`, `renderer.ts:4342`) ; sous le
profil, le mémo la rend instantanée.

**La file d'anticipation** (B3, 15 déc. 2026, `load/anticipation.ts`, `renderer.anticipation`) : les clés compilées d'avance — le vol
terrestre du titre (`prewarmEarthFlight`), le but d'un voyage (`prewarmNear`), la clé en avance (`aheadKey`) et la calibration (B4) —
passent par une seule file qui nomme leur source et garde leur sort : prête avant sa première image (à temps, avec son avance), utilisée
avant d'être prête (en retard : un substitut ou l'étage 0 entre-temps), abandonnée prête (compilée pour rien). Elle remplace l'ensemble
`prewarmKeys`. **Les départs du titre** (17 déc. 2026, D40) : la liste « En vaisseau » compile d'avance ses départs tant qu'elle est
ouverte, celui sous le pointeur d'abord, comme les menus de D36. Les clés viennent de `START_KEYS` (la clé propre de chaque départ du
titre et de chaque scène, générée avec la liste) par `renderer.viaKeysAhead`. Au premier lancement, la calibration compile le départ
« du côté de Gargantua » juste après le titre. Sur kerr-mini à froid, 25 s au titre : ce noyau est prêt 15 s avant le choix (avant :
17 s sous l'étage 0 après le choix). Lue par `__bh.loads.anticipation()`. **La calibration** (B4, `load/calibration.ts`) y verse, une fois par session avec le
titre, les clés que ce navigateur a atteintes avant (gardées dans `localStorage`, les 8 plus vues) quand l'empreinte du source du traceur
a changé ; elle continue pendant le jeu, la clé d'un lancement passant devant (place urgente de la file des compilations). **Au premier
lancement** (aucune clé gardée, ou toutes perdues à la migration v1 → v2 ; 16 déc. 2026), elle prend les clés atteignables les plus
probables de B1 (`renderer.firstKeys()`, `load/reachable.ts` `firstLaunchKeys`) : celles de cet appareil, avec ou sans l'indice raster,
une par noyau, pas encore compilées, 8 au plus. Avec l'indice, ce sont le vol terrestre raster, la Terre tracée et avec son décor, la
Lune posée puis en orbite, Mars, Vénus. L'annonce dit « premier lancement ». Coût et durée à froid : non mesurés. Le même jour, le vol
terrestre du titre (`prewarmEarthFlight`, AH1) est compilé avec les réglages du vol (`gameWorldSettings`) et non plus ceux du titre :
au premier lancement, il compilait le jet des réglages par défaut, sans trou de ver, pour un vol qui n'a ni l'un ni l'autre. **Le
22 déc. 2026**, sa clé porte aussi le genre proche de la Terre (`NEAR_KIND` 1) : sans lui, la clé « tout corps » couvrait le vol mais
portait le code de chaque corps proche (son `shadeLite` 60–110 s sur louis-pc, celui de la Terre 8–14 s), n'était pas prête à Voler,
et le vol compilait la sienne. Les autres
demandeurs du plan (outils de placement, préréglages, sauvegardes, trou de ver, météo, plan de vol) et le budget commun avec les tuiles
restent à brancher.

### 5.3 Taille des noyaux (statique, mesurée aujourd'hui)

Lignes WGSL une fois chaque appel inliné (ce que compile D3D12 ; proxy du coût Metal aussi). `bun
scripts/wgsl-inline-size.ts`, EW2 quatrième lot (22/12/2026, sur `93ab6d617` + le lot ; entre parenthèses, les valeurs du 16/12,
**périmées** ; avant : `da4e75bd`, 6/11) — tableau complet en annexe A.4 :

| Profil | Noyaux (milliers de lignes inlinées) | Total |
|---|---|---:|
| Terre raster (vol bas), 23/12 après les lots 1 à 3 des shaders légers (entre parenthèses, le 22/12, **périmé**) | `env` 20,8 (30) · `main` **11,5** depuis 09:30 UTC (15,0 après les lots 1 à 3, périmé ; 28) · `shadeLite` 9,1 · `shadeWater` **3,8** (5,8 périmé) · `shadeWaterOpen` **2,8** (5,0 périmé) · `clouds` 3,8 · `shadeLiteBare` 3,2 (—) · petits < 3 ; `shade` (24) et `discs` (18) ne sont plus compilés | 66k (72k périmé ; 133k) |
| Terre raster + météo et aurore, 23/12 (22/12 périmé) | `env` 20,8 (30) · `main` **11,5** (15,0 périmé ; 30) · les autres comme ci-dessus ; `shade` (28) et `discs` (18) plus compilés | 66k (72k périmé ; 139k) |
| Terre en orbite (clé 33555168, départ de `game:artemis` à 400 km ; profil `earth-orbit`, 22/12) | `main` 35 (49 sur HEAD) · `env` 26 (40) | 62k (89k) |
| Terre tracée (marche) | `main` 53 (59) · `env` 30 (49) | 84k (109k) |
| Photo (Terre, qualité) | `main` 55 (61) | 55k (61k) |
| Espace (titre, Lune, planètes ; clé 736) | `env` 38 (40) · `main` 29 (34) | 67k (75k) |
| Lune | `main` 37 (42) · `env` 38 (40) · `shadeLite` 15 (15) — la ligne du 16/12 disait 57 · 40 · 28, d'avant le troisième lot | 90k (98k) |
| Lunes glacées (Io, Europe, Ganymède, Encelade) | `main` 37 (42) · `env` 38 (40) · `shadeLite` 15 (14) | 91k (98k) |
| Mars / Titan / Vénus | `main` 41–42 (48–49) · `env` 38 (40) · `shadeLite` 17–21 (18–22) | 96–102k (106–112k) |
| Kerr + jet (clé 516) | `main` 28 (33) · `env` 26 (29) · `lut` 24 (29) | 78k (91k) |
| Noyau général | `main` 112 (119) · `lut` 108 (115) · `env` 54 (57) — par les sites d'appel fusionnés, sans travail propre (D41) | 273k (291k) |

**EW2, quatrième lot (22/12, la Terre)** : ce que les noyaux de la Terre compilaient pour rien. La sonde de lumière (`env`) des
clés propres à la Terre proche reçoit `NEAR_KIND` 1 (`envNearKind`, `tracer-kernels.ts` ; `coveringVariant` ne la prête à aucun
autre corps proche) ; les mondes à air lointains, la Terre proche, n'ont plus de marche des nuages (`earthLookSkyNotEarth`) ; le
spécialiseur retire une disjonction dont chaque terme est faux ; le décor derrière son bit (`worldSceneryOn`, `sceneryShadowOn`) ;
un seul site d'appel pour la marche de la forêt, la marche du sol (`earthMarchFrom`), les trois hauteurs du miroir d'eau et
`shadeBody` ; `shade` sans le sol d'un autre monde (`EARTH_MAPS_ON`). Aucun noyau d'aucun profil n'a grossi ; `kernel-budget`
garde chaque coupe (témoins positifs : l'ancien site remis est vu). Détail, proxy et images : `docs/progress/kernels/BASELINE.md`
« EW2, fourth lot ».

**EW2 (16/12)** : `ourSegment` (nos corps le long d'un morceau droit, la plus grosse fonction du traceur) n'a plus qu'un site
d'appel, celui de `traceLook` — la course du Dneg (`dnegStart`/`dnegRun`, `trace.wgsl`) se met en pause pour chacun de ses morceaux
de notre côté (morceau 3 de la boucle des segments). Sa deuxième copie faisait 39 % de `game-space main` (55,7k → 34,0k) ;
`tests/kernel-budget.test.ts` garde une copie par noyau, et ses budgets ont été resserrés. Images identiques (`kernel-golden` :
0 valeur différente sur les vues du trou de ver et Kerr) ; sur Metal, le pas `trace` des vues du trou de ver −29 à −31 %
(`trace-ab`, M1 Max, 16/12 : « Interstellar: wormhole to Gargantua » 27,8 → 19,7 ms ; Saturne à contre-jour inchangé) — mesuré.

**EW2, second lot (16/12)** : ce que le corps proche ne peut pas être, hors de ses noyaux (`NEAR_KIND`, que le spécialiseur
plie). (1) Le sol propre de la Terre (`earthGround`) dans `earthLook` — celui d'`earthNear` — hors des noyaux d'un autre monde
à air proche (Mars, Titan, Vénus : 2, 5, 6) : le corps proche n'y est jamais la Terre, et c'était une deuxième copie de celle
d'`earthLookFar` (13k lignes, un cinquième de `main`). (2) Les mondes de Gargantua (Miller, Mann, Edmunds : leur relief dans
`reliefBase`, la branche d'Edmunds et l'éclairage par sonde de `shadeNear` — devenu `shadeNearProbe` —) et la surface d'une
étoile, hors des noyaux dont le corps proche est un monde à nous tiré de sa carte (`gargantuaNear()` : 1, 2, 5, 6, 7) ; ils
restent dans le noyau sans air (3 : la Lune, les mondes de Gargantua, le Soleil) et le noyau général. `main` : lunes 57,9k → 42,3k,
Mars 66,7k → 47,6k, Titan/Vénus 69,5k → 49,2k ; la Lune et l'espace inchangés. `tests/kernel-budget.test.ts` garde une copie
d'`earthGround` par noyau de caméra et aucune trace des mondes de Gargantua dans ceux des lunes, de Mars, Titan et Vénus (témoins :
l'ancienne branche remise est vue). Le source spécialisé ne diffère de l'ancien que par des branches mortes retirées ; images
dans le bruit de rechargement de `kernel-golden` (BASELINE « EW2, second lot ») — mesuré.

**EW2, troisième lot (16/12, D34 de Sam : « séparer la Lune »)** : `NEAR_KIND` passe à **4 bits (25–28)**, le réglage fin
(`tune`) à 5 bits (20–24) ; **toutes les clés changent de valeur** (le cache du navigateur, lui, se clé sur le source spécialisé :
seul le noyau de la Lune est nouveau). Une valeur de plus, **8** : un monde sans air de notre côté tiré de sa carte (la Lune,
Mercure, Cérès, Phobos, Deimos, Callisto, Mimas, Téthys, Dioné, Rhéa — `scene-bodies.ts` `nearKindOf`) ; **3** ne garde que les
mondes de Gargantua, une étoile (le Soleil) et les mondes sans carte (Japet, Triton, Charon : leur code de surface 1–2 est celui
d'un monde de Gargantua). Dans `trace.wgsl`, chaque test d'un genre sans air nomme 3, 7 et 8 ; `gargantuaNear()` exclut 8. Le
noyau de la Lune est celui des mondes de Gargantua sans eux : `tests/near-kind.test.ts` vérifie que le source spécialisé de 8 est
exactement celui de 3 où `gargantuaNear()` est faux (témoin : un 8 oublié est vu), `tests/kernel-budget.test.ts` qu'aucune
trace des mondes de Gargantua n'est dans le noyau de la Lune (témoin : l'ancien partage est vu) ; nouveau profil
`gargantua-worlds` (3, la clé de la Lune d'avant). Les noyaux des genres 0–7 sont inchangés (384 sources spécialisés comparés à
HEAD, identiques aux tests ajoutés près). `main` inliné de la Lune 57,2k → 41,6k, `shadeLite` 27,6k → 14,4k. **Proxy D3D12**
(kerr-mini, Dawn 8154, une même course) : `main` de la Lune 162,9 → **81,3 s** (DXIL 1 217 → 858 Ko) ; `env` inchangé
(BASELINE « EW2, third lot »). La calibration (B4) relit une fois les clés gardées dans l'ancien format (`migrateKeyV1`,
`bh.kernelKeys.v1` → `v2`), l'ancien genre 3 abandonné (ambigu). Image : `kernel-golden` dans le bruit de rechargement (A/A
mesurés) — mesuré.

Budgets : `tests/kernel-budget.json` (73 valeurs au 16/12 — 61 écrit avant, périmé —, gardées par `tests/kernel-budget.test.ts`, `KB_WRITE=1` réécrit à
mesuré + 10 %). **Depuis `da4e75bd` plusieurs budgets Terre-raster sont à leur taille mesurée, sans marge** (`main`
41 860, `env` 57 150, `discs` 29 780, `shade` 26 060). Depuis P11 (28/10) : `env` +10 %, `main` +5 %, `shadeLite` +18 %,
`discs` +6 %. **Aucun profil ni budget pour les géantes gazeuses.**

### 5.4 Les pipelines hors traceur

- **Au démarrage, synchrones (≈56 pipelines)** dans le constructeur de `Renderer` : vaisseau 23, personnage 17, FFT de la mer
  5, station 3, Endurance 2, ciel 2, cartes en surimpression 2, bruit 3D 1, atlas météo 1. Ils bloquent le fil principal pendant leur
  création ; **leur coût n'est mesuré nulle part** (`renderer.ts:1719` le reconnaît). La plus longue tâche longue avant la
  1re image (≈ 200–380 ms, E0/E11) tombe juste après la marque `renderer`.
- **Au démarrage, asynchrones attendus** : post ×18 et display ×2 (`auxCompiled`) ; non attendus : cockpit mask ×2, warp
  grid, GTAO. Puis `getCompilationInfo` sur 9 modules (`renderer.ts:2427–2465`).
- **Paresseux** : **JWST (3, `createRenderPipelineAsync`, à l'approche — < 100 000 km —, `src/jwst.ts` ; synchrones au
  constructeur avant le 24 nov. 2026)**, **SOHO (3, même règle, ou à l'entrée de sa visite — `src/soho/renderer.ts`, 25 déc. 2026)**, **découpe des objets SIG (3, `createRenderPipelineAsync`, au premier modèle SIG à matériau MASK ou BLEND — `ship.ts cutPipesFor`, 5 déc. 2026)**, cache de terrain (2), horizons et rivage terrestres, raster du terrain, raster du décor (16), raster des
  corps (4), horizons des corps (2 sync), tuile des géantes (7, **asynchrones et gardés par device depuis B5, 15 déc. 2026** ;
  avant : synchrones, recréés à chaque cuisson), mips d'imagerie (1), packers des cartes Terre/HD et nuages du jour (sync,
  **module et pipelines gardés par device depuis B5** ; avant : nouveaux à chaque chargement), BC7/BC5 (2, en cache), mips
  des écrans (`MipGen.warm` pour le F-35), carte 3D (6, **asynchrones, une fois par device et format, partagés par la carte
  et la trace au sol depuis B5** ; avant : synchrones par instance), `carryHistory` (au 1er
  redimensionnement), **sonde de netteté** (`src/frame-probes.ts`, 1 sync, à la première image où `renderer.sharpProbe` est
  allumé — diagnostic de J2-0), **drapé SIG** (`src/gis/drape-pass.ts`, 1 sync par format de toile, à la première image où une
  couche SIG est montrée ; son atlas de 36 Mio créé alors — PLAN-GIS-VIEWER-AAA G2).
- **Validation sans compilation complète** : `bun scripts/check-wgsl.ts` (Chrome, `getCompilationInfo` seulement, pas le
  backend). Il compose les modules du traceur et du décor ; les modules à WGSL inline de `gtao.ts`, `giant-tile.ts`,
  `bc-encode.ts`, `day-clouds.ts`, `noise3d.ts` (sauf `FORM_BAKE`, contrôlé depuis le 13 déc.), `earth-maps.ts`, `hd-maps.ts`, `earth-shore.ts`, `body-raster.ts` ne
  figurent pas dans ses imports (à confirmer).

### 5.5 Temps de compilation mesurés

**Préparation CPU uniquement, 19 déc. 2026, M1 Max, Bun 1.3.14, edebc0209 puis modifications locales**.
Microtest hors dépôt `kerr-dec19.ts`, médiane de sept lots après deux chauffes, module composé une fois
(`FULL_TRACER_LIMITS`). Clé 0x60000080, rasterHint actif, spécialisation de main, env, shadeLite et shadeStars
ensemble, concaténation comprise, **855,0 → 47,6 ms**. Même protocole pour `packScenery` (grille 4, lac circulaire
de rayon 3 km, 12 000 arêtes, seul décor) **20,1 → 4,9 ms**. Dans `waterBands`, dès huit bandes, les bornes verticales
de groupes de 32 arêtes permettent de sauter les groupes hors bande avant le test exact. Ordre des anneaux et marge
de 5 cm conservés. Aucun temps Metal, Chrome ou de parcours déduit de ces microtests.

**Les temps historiques ci-dessous datent du 27–28/10 ou d'avant ; les noyaux ont grossi depuis (§5.3) : ils sont périmés au sens
strict.** Aucune mesure récente de la Terre sur kerr-mini après P11 et le ciel d'attente.

| Quoi | Machine | Valeur | Date, source | État |
|---|---|---|---|---|
| 1re image Terre, froid (cache Metal vidé) | kerr-mini | 134 s (P0) → **19–25 s** (P10) | 27/10, `docs/progress/kernels/BASELINE.md` | mesuré, périmé |
| Tout prêt, froid / relance même profil | kerr-mini | 42–64 s / **10 s** (1re image 3,8 s) | 27/10, idem | mesuré, périmé |
| Un pipeline en cache | kerr-mini | encore 2–4,5 s (chargement de bibliothèque Metal) | 27/10, idem | mesuré |
| Terre tracée froid / relance ; Lune ; trou de ver ; Kerr | kerr-mini | 18/65 s → 3,1/24 s ; 7,9 s ; 8,6 s ; 3,1 s | 27/10, idem | mesuré, périmé |
| 1re image Terre (P10) / avec le ciel d'attente | kerr-pc | 118–151 s / **7,5 s** | 28/10, BASELINE « Windows, measured », `win-p10.txt` | mesuré, périmé |
| `main` / `env` / `shade` / `discs` après P11 | kerr-pc | 72 / 42 / 60 / 21 s ; tout prêt 208–220 s | 28/10, idem | mesuré, périmé |
| Relance sur Windows | kerr-pc | **aucun gain sur les gros noyaux** (`main` 80 → 79 s ; cache Dawn ≈ 10 Mo) ; petits noyaux 0,02–0,05 s | 28/10, idem | mesuré |
| Proxy D3D12 (Tint + DXC sur ce Mac) | ce Mac | Terre raster `main` 265 → 34,5 → 20 s ; **3,4× trop optimiste** face à kerr-pc | 27–28/10, BASELINE | estimé |
| Proxy D3D12, recensement EW0 (DXC, Dawn 8154) | kerr-mini (CPU) | titre/espace `main` 161 s, `env` 86 ; Lune `main` 317 ; Mars/Titan/Vénus `main` 472–508 ; Terre raster `main` 61, `env` 39, `shade` 47 ; `general/main` 3 010 | 16/12, `docs/progress/kernels/d3d12-proxy-2026-12-16.json` | mesuré (proxy), **périmé** pour les noyaux des mondes (EW2) |
| Proxy D3D12 : facteur machine kerr-mini / M1 Max | kerr-mini, M1 Max | le source de P10, même DXC (Dawn 8078) : `game-space main` 81 s contre 28 s — **×2,7–2,9 sur un DXIL de ~1 Mo** (×1,3–1,5 sur les petits noyaux de Kerr) | 16/12, BASELINE « EW2 » | mesuré (proxy) |
| Proxy D3D12 après EW2 (`ourSegment` une fois) | kerr-mini (CPU) | titre/espace `main` **52 s**, `env` 45 ; Lune `main` 164 ; lunes 181 ; Mars/Titan/Vénus `main` 228–273 ; `env` des mondes 45–58 ; photo Terre 347 ; `general` `main` 1 568 (3 010), `env` 84, `lut` 543 ; Terre raster et Terre tracée inchangées (même DXIL) | 16/12, `docs/progress/kernels/d3d12-proxy-2026-12-16-ew2.json` (et `-ew2-general.json`), run `20261216-102237-ew2-proxy-after` | mesuré (proxy ; aucun Windows), **périmé** pour les lunes, Mars, Titan, Vénus (EW2 second lot) |
| Proxy D3D12 après EW2, second lot (ce que le corps proche ne peut pas être, hors de ses noyaux) | kerr-mini (CPU) | `main` : lunes **84 s** (181), Mars **110** (228), Titan **115** (266), Vénus **118** (273) ; inchangés (même DXIL, le bruit) : Lune `main` 164, titre/espace `main` 52, `env` 32–57, Terre raster `main` 50, Terre seule 69 | 16/12, `docs/progress/kernels/d3d12-proxy-2026-12-16-ew2b.json`, run `20261216-115221-ew2b-proxy-after` | mesuré (proxy ; aucun Windows), **périmé** pour la Terre, la Lune et le titre (EW2 quatrième lot, 22/12) |
| Proxy D3D12 : la Lune au sol (profil `moon-ground`, clé 1879048928, bits du raster), une même course que la Lune d'orbite | kerr-mini (CPU) | `main` **46,2 s** (Lune d'orbite 79,2), `env` 47,8 (44,9), `shadeLite` 2,0 (0,7) | 16/12 (00f2098b8), `docs/progress/kernels/d3d12-proxy-2026-12-16-moon-ground.json` | mesuré |
| Terre raster, premier lancement / relance, et chaque gros pipeline (`kernel-compile` `KC_WARM=1`) | louis-pc (RTX 4060 Laptop, Chrome D3D12) | scène établie **544 s** / **395 s** ; `main` 235 s, `main` 2ᵉ clé (33555168, le départ de `game:artemis`) 179 s, `shade` 157, `env` 112, `discs` 49 ; à la relance les gros recompilés (`main` 207, `shade` 102, `env` 77) | 22/12, run `20261222-043724-kc-warm`, carnet `compilations.md` | mesuré (1 passage), **avant** EW2 quatrième lot |
| Proxy D3D12 après EW2, quatrième lot (la Terre), HEAD `93ab6d617` et le lot dans une même course | kerr-mini (CPU) | Terre raster `main` 48,6 → **40,2 s**, `shade` 41,5 → **32,5**, `env` 31,1 → **14,0**, `discs` 14,2 → **10,9** (les quatre : 136 → 98 s) ; Terre en orbite (33555168) `main` 84,6 → 80,5, `env` 34,1 → 10,7 ; Lune `main` 78,5 → 64,8, `env` 44,4 → 38,9 ; titre/espace `main` 51,5 → 45,0, `env` 44,3 / 46,5 (bruit) ; Kerr + jet même DXIL | 22/12, `docs/progress/kernels/d3d12-proxy-2026-12-22-ew2d-before-c.json` et `-final.json` (et `-before-a/-b`, `-lot1`), BASELINE « EW2, fourth lot » | mesuré (proxy ; **aucune minute Windows après le lot**) |
| Terre raster après EW2 quatrième lot, premier lancement / relance (`kernel-compile` `KC_WARM=1`, même test que la ligne du matin) | louis-pc (RTX 4060 Laptop, Chrome D3D12) | scène établie **378 s** (544) / **271 s** (395) ; premier lancement : `main` raster (1644167904) **152 s** (179), `shade` **112** (157), `env` **49** (108), `discs` **36** (49), `main` d'orbite (33555168) 218 (235) ; relance : `main` raster 110 (155), `shade` 72 (102), `env` 34 (77), `main` d'orbite 207 (207) — **toujours recompilés à la relance, `env` (493 Ko de DXIL) compris** : la taille n'explique pas l'absence de cache. Témoin, le trou de ver (code inchangé) : `main` 139 → 125 s, `env` 131 → 120 s, soit ≈ −10 % de dérive de la machine entre les deux passages. Correction de la ligne du matin : 235 s était le `main` de la clé 33555168, 179 s celui de 1644167904 | 22/12, run `20261222-200446-kc-ew2d` (commit `c13c88748`), carnet `compilations.md` | mesuré (1 passage de chaque côté) ; « la taille n'explique pas » corrigé par la ligne suivante : ce qui compte est la taille du blob rangé par Dawn, pas celle du DXIL |
| Le cache de Chrome à la relance, trou de ver (`kernel-compile` `KC_WARM=1 KC_CACHE_DUMP=1 CASES=wormhole`, trois réglages de Chrome) | louis-pc (RTX 4060 Laptop, Chrome D3D12) | **sans option** : disque 6 Mo, blobs rangés ≤ 654 Ko (`main` : 653 + 654 Ko), aucun pour `env` ; relance `main` 0,5 s, `env` **97 s**. **`--gpu-disk-cache-size-kb=524288`** : le disque reçoit `env` (834, 835, 1 649, 2 227 Ko ; 16,7 Mo en tout), le processus GPU n'a pas l'option dans sa ligne de commande ; relance `env` **125 s**. **`--in-process-gpu` + 512 Mo** : relance **0 compilation à froid, 1 s** (`main` 0,3, `env` 0,2). Premiers lancements 204 / 275 / 230 s de compilation | 22/12, run `20261222-204427-kc-cache` (18f050e6 + la sonde), `docs/progress/kernels/chrome-cache-louis-pc-2026-12-22-{base,flag,inproc}.json` | mesuré (1 passage par réglage) ; la cause chez Chromium lue dans ses sources (`gpu_preferences.cc`, `gpu_disk_cache.cc`, `memory_cache.cc`, `dawn_caching_interface.cc`, `gpu_process_host.cc`) |
| Les blobs des noyaux de la Terre dans le cache de Chrome (`kernel-compile` `KC_WARM=1 KC_CACHE_DUMP=1 CASES=earth-raster`, disque à 512 Mo pour que tout soit écrit ; chaque blob rattaché à son pipeline par son heure d'écriture, à la seconde de la fin de sa compilation) | louis-pc (RTX 4060 Laptop, Chrome D3D12) | **chaque pipeline écrit trois blobs : deux de la taille de son DXIL et un ≈ 2,6–3× plus gros.** `main` raster 715 + 715 + 2 171 Ko ; `main` d'orbite (33555168) 771 + 771 + 2 101 ; `shade` 764 + 765 + 2 203 ; `env` 479 + 480 + 1 344 ; `discs` 277 + 278 + 721 ; `shadeLite` 239 + 240 + 566 ; `shadeWater` 185 + 185 + 548 ; `clouds` 128 + 128 + 344 ; `shadeWaterOpen` 104 + 104 + 304. **Le cache WebGPU de la scène : 30,3 Mo sur disque, 175 fichiers** (5× la taille par défaut). 6 blobs dépassent la limite d'entrée (≈ 768 Ko). Relance : rien de réécrit, 511 s de compilation (524 au premier lancement), les 7 mêmes pipelines recompilés | 22/12, run `20261222-213003-kc-earth-blobs` (7777f393e + la sonde), `docs/progress/kernels/chrome-cache-louis-pc-2026-12-22-earth.json` | mesuré (1 passage) ; que le gros blob soit l'état de pipeline compilé par le pilote est déduit (rapport ≈ 3× au DXIL), pas lu dans les clés |
| **Les 15 noyaux de la Terre raster à froid, l'un après l'autre** (`scripts/kernel-cold.ts earth-raster` : une constante au hasard dans chaque source, aucun cache ne la connaît), `shade` compris puis retiré | ce Mac (M1 Max, Chrome Metal) | **48,2 s → 38,6 s** ; `shade` 10,5 · `main` 12,6–13,8 · `env` 6,7–6,9 · `discs` 4,1 · `shadeLite` 2,8–3,0 · `shadeWater` 2,4–2,6 · les autres < 2 ; les noyaux communs aux deux sources : mêmes temps à 4 % près (témoin négatif) | 23/12, `4c0425a47` et le lot | mesuré, périmé (1 tour) |
| **La Terre raster à froid, la marche des nuages hors de `main` et les chutes sans relief procédural** (même outil, contre `c87da05c0` ; série plus lente que la ligne suivante, Mac plus chaud : comparer dans la ligne) | ce Mac (M1 Max, Chrome Metal) | **30,7 s → 28,9 s** ; `main` 5,1 → **3,7** · `shadeWater` 2,8 → **2,5** · `shadeWaterOpen` 2,1 → 2,0 · `env` 5,8, `shadeLite` 3,6 inchangés | 23/12 09:10 UTC, le lot | mesuré, actuel (2 tours alternés) |
| **La Terre raster à froid après les lots 2 et 3** (même outil : `main` sans le sol lointain, `env` allégé, `discs` hors du profil, `shadeLiteBare` ajouté) | ce Mac (M1 Max, Chrome Metal) | **46,1 s → 25,2 s** ; `main` 12,1 → **4,0** · `env` 6,1 → **5,3** · `shade` 10,5 et `discs` 4,1 → non compilés · `shadeLiteBare` **1,5** · `shadeLiteLightBare` **1,3** (mesuré à part) · les onze autres 13,2 → 13,1 (témoin) | 23/12, `4c0425a47` contre la branche `worktree-shaders-legers` | mesuré, actuel (2 tours ; `shade` et `discs` 1 tour) |
| Un vol libre sur la Terre lancé du titre, profil vierge (`probes/earth-first-minutes`, Edwards) : la clé tracée tenue pendant les cartes (`rasterMapsHoldOn`) et les compilations côte à côte (`compileParallelOn`, 3), A/B sur le même code (`EFM_LEVERS=off`) | louis-pc (RTX 4060 Laptop, Chrome D3D12, 12 fils) | **scène complète (dernier noyau) 327,5 s → 175,1 s** (−152 s, −47 %) ; la veille 331 s sur le code d'avant. Le voile levé à 15–17 s (inchangé), le ciel d'attente à 30 s (32), le vrai ciel (`main`) à 161 s (155). Côte à côte, chaque compilation est plus lente : `main` 120 → 128 s, `env` 44 → 52, `shade` 84 → 107, `discs` 29 → 38. La clé tracée 33555168 n'est plus compilée (225 s avec les leviers coupés). Images entières (`__bh.loads`, classe I) sur les 330 s : 2 926 → 13 644 ; rien de figé (A 0) des deux côtés | 22/12, runs `20261222-220344-efm2` (avant), `20261222-222206-efm-new` (leviers), `20261222-223014-efm-off` (leviers coupés), `docs/progress/kernels/efm-louis-pc-2026-12-22-{before,on,off}.json` | mesuré (1 passage par côté) |
| Le même vol, la préparation du titre faite comme chez un joueur (`EFM_PREWARM=1`, 20 s au titre) : la clé du titre « tout corps » (1610613472) contre celle du vol (1644167904, `NEAR_KIND` 1) | louis-pc (RTX 4060 Laptop, Chrome D3D12) | ancienne clé : son `shadeLite` 110 s, jamais utilisé ; le vol compile le sien après Voler ; **voile 22,2 s, ciel d'attente 44,7 s**, grille filaire jusque-là. Bonne clé : matériau (`shadeLite` 8 s), ciel d'attente, nuages finis 10 s avant Voler ; **voile et ciel d'attente 16,1 s**, aucune image filaire après la levée. Scène complète non regardée (100 s) | 22/12, runs `20261222-232901-efm-side` (off), `20261222-234021-efm-key` (off), `docs/progress/kernels/efm-title-key-louis-pc-2026-12-22-{any,earth}.json` | mesuré (1 passage par côté) |
| Noyau proche de Jupiter, froid | ce Mac | `main` **203 s** (219 s avec aurore) + `env` ≈ 60 s | 6/11, `docs/PROBLEMES-A-REGLER.md` | mesuré, actuel |
| Noyau proche de Jupiter, froid (pilote poussé d'un cheveu, `AJ_COLD`) / chaud | kerr-mini | vue demandée → rien ne compile : **60,3 s / 5,2 s** ; à l'arrivée d'un voyage G (20 s) : `main` 42–47 s + `env` 19–20 s, attente **73,7 s** (×2) sans anticipation, **46,7–47,6 s** avec `prewarmNear` | 13/11, e2e `aurora-jupiter`, `voyage-prewarm` (lot « prewarmNear ») | mesuré |
| Spécialisation du source (CPU, worker) | ce Mac | 14 variantes : 1,3 s, ≤ 174 ms chacune | 3/11, T8b | mesuré |
| `shadeLite` seul (profil J0 `earth-raster-wx`), froid / la fermeture « surface seule » de J1-4 | ce Mac (M1 Max, Chrome sans interface) | **1,26–1,32 s / 1,10–1,17 s** (4 tours) | 10/11, `scripts/ground-compile-cost.ts`, commit bdfd2696 | mesuré, actuel |
| **Entrée de J0 à froid** (cache Metal vidé, profil neuf ; `kernel-compile` cas `j0`, boot sur `game:artemis`) / relance | kerr-mini | file **sérielle** (temps de page) : `main` du titre 15,6 → 36,0 s (20,4 s), `env` du titre → 47,4 s (11,4), puis les noyaux raster de la Terre (`shadeLiteFinish` 1,5, `shadeLiteLight` 2,1, `shadeLite` 3,2 s, fini à 57,0 s) — **le sol à l'écran ~57 s**, avant le `main` Kerr de la Terre (60,0 → 77,5 s, 17,5) et son `env` (→ 92,5 s) ; tout prêt ~100 s, 41 compilations, 83 s de compilation. Relance : sol 1,2 s, tout prêt 4,8 s. **Le titre attend son `main`/`env` (≈ 32 s, la page démarre sur lui) ; le sol de J0, placé à ~48 s, paraît 9,2 s après — ~2 s de file puis ses noyaux raster (6,8 s) —, avant le `main`/`env` Kerr de la Terre : il n'en dépend pas** | 12/11, `remote-results/20261112-085652-kernel-compile`, arbre de f1cfa611 + export J1-6 | mesuré, actuel |
| Pipelines hors traceur (vaisseau, personnage, raster, post…) | — | **jamais mesurés** | — | angle mort |

Outils : `compileReport()` (traceur seulement), e2e `kernel-compile` (`KC_COLD=1` vide le cache Metal, kerr-mini), proxy
`d3d12-compile-proxy.ts` / `d3d12-ab.ts` (CPU), §8.
**Piège (10/11)** : pour un temps « à froid » sans vider le cache, un commentaire-nonce ou un simple renommage de l'entrée ne suffit
pas — le cache du pilote répond en ~45 ms ; il faut une branche vivante sur un nonce (`ground-compile-cost.ts`).

---

## 6. Ce que la frame partage avec le reste du jeu

- **La page par-dessus l'image** (24 déc. 2026) : Chrome recompose l'écran dès qu'un élément bouge, même entre deux images. Une animation CSS sans fin sur un
  élément toujours visible en vol coûte donc de la cadence : deux voyants, 39,0 → 41,2 images/s une fois tenus (M1 Max chaud, Nice, limite 60, sonde jetable). Les faire
  avancer par `src/ui/image-paced.ts`. `lastGpuMs` et `completedDurations` finissent quand la page l'apprend : pour la durée vraie, les horodatages du profileur.
- **Simulation → rendu** : `writeParams` lit l'état accepté (temps, caméra en float64, corps, Soleil) ; les différences vers
  l'origine locale sont faites en float64 avant la conversion (contrat de §7.3 de la stratégie). Les hauteurs sont
  géodésiques (WGS84 + géoïde, `TABLE_GEOID`).
- **Simulation → rendu, le trafic** (24 nov. 2026) : les avions et navires réels, la vie en mer et les porte-avions sont
  donnés chaque image par `sim.applyRender` dans `combatOthers` (maillages) et `seaWakes` (sillages), qu'un appareil soit
  piloté ou non — autour du foyer du trafic (`traffic/focus.ts` : l'appareil, sinon l'œil de la vue). Sans appareil ou
  depuis un spectateur, placés depuis la vue (`othersFromView`) ; leur ajustement de trajectoire borné à 1,5 ms par image
  et par famille (`FitBudget`, `controller/traffic.ts`) — coût CPU mesuré sous bun, pas dans la page. Depuis le
  24 nov. 2026 (`traffic/runway-phase.ts`) : chaque avion bas placé contre les pistes du jeu (`EARTH_RUNWAYS` — axe, plan de
  descente, phase, train) ; les avions de ligne au maillage A320 dans 4 km de la vue, les 4 plus proches, dessinés avec
  **l'A320 du jeu et son gréement** (`id: "a320"`, `a320` = propriétés de `src/a320/pose.ts` : train, volets, spoilers,
  inverseurs — `trafficRig`) dans la même passe E12, sur les emplacements gréés `JET_SLOTS` partagés avec les F-35 ; son
  maillage (`assets/a320/a320.bin`, 107 449 triangles, cartes KTX2) demandé au premier avion proche, l'avion simple
  (`a320t`, champ `alt`) dessiné en attendant (`combatShips`). Coût CPU sous bun (200 avions, 4 pistes de SFO) : +0,15 à
  0,25 ms médiane par image contre `main` (ce Mac, A/B intercalé, charge partagée).
- **Simulation → rendu, la flotte aérienne** (1ᵉʳ déc. 2026, [PLAN-GUERRE-AAA](PLAN-GUERRE-AAA.md) W1) : les A320 pilotés par l'IA
  dans la formation (`controller/wingmen.ts` `wingShips`) sont donnés dans `combatOthers` comme le trafic — un `TrafficCraft`
  synthétique (`linerCraft`) passé à `airlinerInstance` (`controller/traffic.ts`, factorisé de `trafficShips`) : l'A320 du jeu et
  son gréement, toujours gréé (hors du compte `TRAFFIC_RIG.max` du trafic), même passe E12, mêmes emplacements `JET_SLOTS`. Aucune
  passe, cible ni pipeline nouveau ; coût non mesuré. Le même jour, **ce que chaque membre montre** (`MemberVis`) : les F-35 IA ne
  sont plus dessinés au repos (train rentré, gouvernes neutres) mais par leur propre `JetPoser` (train qui sort en 6 s, gouvernes,
  volets, pétales de tuyère — `memberPose`), les A320 IA par `TrafficCraft.cfg` (levier de volets, N1, spoilers, phares) au lieu de
  la configuration devinée par la phase ; les ailiers d'un autre joueur de même (événement `wng`, champ `s`). Même passe E12 ; coût non
  mesuré.
  **Train, livrées, ombres du trafic (24 nov. 2026, branche d'agent)** — toujours dans E12/E12a, sans passe ni pipeline
  nouveaux : (1) **le train des maillages simples** (`a320t`, `crj900`) — ils n'en montraient aucun (l'A320 fourni construit
  train rentré, celui du CRJ coupé par `build-airliners.ts`) — est celui de l'A320 FlightGear du jeu, cuit dans leurs `.bin`
  par `scripts/build-traffic-gear.ts` (meshoptimizer : 32 840 → 6 616 triangles, matériaux 55–58, la jambe de chaque sommet
  dans son AO) ; `ship.wgsl` `trafficGearPos` le replie par instance (`shipPos` : `vs`, `depthVs`, `motionVs` et `shadowVs`)
  d'après `gear` de `traffic/runway-phase.ts`, l'enregistrement d'instance `MSL_AT + i` (`traffic/livery.ts`
  `liveryRecord` : position du train et livrée), les charnières en uniforme (`S.tgear`, 12 vec4, écrit une fois —
  `traffic/airliner-gear.ts` `gearUniform` d'après `game/airtypes.ts` `MESH`) ; les maillages simples passent de 5 070 / 5 172
  à 11 686 / 11 506 triangles. (2) **Les livrées** : les couleurs de la compagnie (indicatif OACI, `traffic/livery.ts`,
  50 compagnies, sinon blanc et dérive d'une couleur sourde) posées par `trafficPaint` sur la dérive, une ligne sous les
  hublots, le bas ou le haut du fuselage, les nacelles — places par maillage en uniforme (`S.tpaint`, 18 vec4,
  `TRAFFIC_PAINT_GEO`) — sur les cartes simples blanchies (`scripts/whiten-airliner-maps.py`) et, pour l'A320 gréé, sur la
  couche 3 du tableau de couleurs de l'A320 (la livrée blanche, 4 096², ~21 Mio en BC7/ASTC, chargée au premier avion du
  trafic dessiné en A320 — `loadTrafficWhite` ; le poste de pilotage passe aux couches 4–7) ; l'enregistrement de livrée de
  l'A320 gréé est le dernier de son emplacement (`A320_LIVERY_REC` = 191). (3) **Les ombres** : la moitié droite de la
  carte d'ombre de l'appareil (`ship: shadow map`), sans porte-avions proche, prend le groupe regardé de **lanceurs au sol**
  (`src/ship-casters.ts` `shadowGroup`) — unités de la guerre (200 m, comme avant), avions du trafic au sol ou à moins de
  60 m (`cast`), navires — dans 4 km devant la caméra, sa sphère ≤ 450 m ; lue par le sol et la mer (`trace.wgsl`
  `shipShadow`, `Params.seafft[3]`) ; la carte se redessine alors chaque image. Levier de mesure `ship.trafficCast`,
  `camera.trafficRigMax`. **Mesuré** (kerr-mini, 24 nov. 2026, 1600 × 1000, vue des portes G de SFO — 3 A320 gréés, un
  CRJ, le trafic et les navires de la baie dans l'image —, branche d'agent sur `18a6e4dd`, e2e `traffic-runways` étape
  « costs », jobs `20261124-222347-trw-gear` puis `20261124-223643-trw-final` (`8e733d41`) : `renderer.lastGpuMs`, médiane
  sur 3 s, ABBA sur deux tours ; ce sont des complétions, pas le temps GPU pur — §8.1) : image 76,3 / 77,0 ms ; A/A −0,2 /
  −0,4 ms ; **les A320 gréés** (3 dans l'image, contre les mêmes dessinés simples, `trafficRigMax` 0) **+2,8 / +2,4 ms** ;
  **les ombres du trafic** (contre `trafficCast` éteint) **0,0 / +0,8 ms, au bord du bruit** ; **toutes les passes de
  l'appareil** (E12a entière, `debugSkipShip`) **8,2 / 7,9 ms**. Le même passage sur ce Mac
  (M1 Max, chargé par d'autres sessions) : A/A −2,4 ms — non retenu. Correctif lié : la carte de l'A320 simple était lue à
  l'envers (v retourné) depuis T2 — ses hublots sur le dos —, corrigé dans `build-airliners.ts` et le `.bin`.
- **Rendu → simulation** : rien de décisif. Le sol de contact de l'appareil ne vient pas des cibles GPU ; les sondes
  (mer, planètes, histogramme) n'alimentent que l'image et l'exposition.
- **Rendu → interface** : `sceneDepth` et `moments` servent aux cartes en surimpression ; les écrans du cockpit (PCD, DU)
  sont des toiles 2D montées en textures par `MipGen`. La couleur moyenne de chaque écran, qui éclaire la cabine
  (`cockpit/lights.ts`), se lit dans le mip 4 de leur texture (128 × 64) par `copyTextureToBuffer` puis `mapAsync`, une
  lecture à la fois (`ship.ts` `readScreensGlow`, 17 déc. 2026). Avant, une toile réduite était lue par `getImageData`, qui
  attendait le processus GPU : 434 ms du fil principal au lancement à froid de kerr-mini. Moyenne en linéaire (les mips)
  au lieu de la réduction sRGB du navigateur.
- **Lectures et envois qui attendaient le processus GPU** (17 déc. 2026, sonde `launch-saccade` avec `LS_PROFILE=1`) :
  - les toiles 2D lues seulement par le CPU sont ouvertes avec `willReadFrequently` : l'anneau de Saturne, la luminance
    des cartes des planètes et de la Terre, `hd-maps` (664 ms pour l'anneau seul) ;
  - les cartes compressées des planètes passent par un tampon mappé à sa création, puis par `copyBufferToTexture`
    (`ktx2.ts` `writeLevelsStaged`), et plus par `writeTexture` (jusqu'à 1,2 s d'attente) ;
  - l'estimation du temps de compilation ne spécialise plus le WGSL sur le fil principal (137 ms).
  - A/B 3 × 3 à froid sur kerr-mini (runs `20261217-0154…0202`) : tâches longues du fil principal 4,4–5,1 s → 0,12 s,
    p95 des intervalles 50 → 34 ms, +8 % d'images. Les trous de plus de 250 ms, 4,4–4,7 s en tout, restent : le
    processus GPU traduit alors le noyau de la scène.

---

## 7. Le parcours joueur : chargements, compilations, ce qu'on voit

Le 13 déc. 2026, `bakeNoise3d` ajoute la préparation des colonnes nuageuses après le bruit, dans le même
encodeur avant la première image. Aucun téléchargement supplémentaire. Coût de démarrage isolé non mesuré.

Ordre réel d'une première visite puis d'un vol terrestre. **Bloquant** = rien de neuf à l'écran tant que ce n'est pas
fini. Les marques entre crochets sont celles de `__bh.boot()` (`src/boot-timeline.ts`) ou les étapes de
`gpuDiagnostics` / `loading`.

| # | Étape | Réseau / CPU / GPU | Compilations | Ce que voit le joueur | Bloquant ? | Mesuré (machine, date, source) | Instrumentation |
|---|---|---|---|---|---|---|---|
| 0 | Navigation, Service Worker | page en réseau d'abord (`no-cache`), bundle haché en cache immuable ; SW enregistré **après** `Renderer.create` (`main.ts:931`) ; sauté en dev local et en e2e ; à la première visite, ce que la page puis ses workers (le transcodeur KTX2, `src/pwa/seen.ts`) ont chargé avant lui est redemandé par `warmShell` pour être gardé (13 nov. 2026) ; le transcodeur KTX2 abandonne un fichier après 30 s **sans un octet** (`fetch-stalled.ts`, 9 déc. 2026 — avant, 30 s en tout : sur le tailnet du lab, une carte des planètes encore en route l'était à chaque essai de l'iPad, et les planètes retombaient sur leurs JPEG non compressés) ; les fichiers du transcodeur KTX2 attendent **dans la page**, un à la fois, par rang (`KTX_PRIORITY`, `ktx2.ts` : la Terre et le reste au rang normal, ses six faces demandées d'un coup, les cartes des planètes en dernier — 9 déc. 2026 ; une face de la Terre ratée (téléchargement coupé, erreur du transcodeur) redemandée une fois avant que tout le cube ne passe aux JPEG (`earth-maps.ts` `compressedCube` ; le cube rgba8 des JPEG pèse 128 Mio à 2048² contre 32 en bc7 — sur l'iPad à KLAX, 9 déc. 2026 22:20 UTC, ce repli est arrivé une fois et ses 96 Mio de plus ont précédé le kill du processus GPU ; la cause de l'échec du KTX2 non établie) ; avant, chaque face de la Terre passait derrière toutes les cartes des planètes, sur l'iPad ses cartes à 128–148 s ; la Terre devant tout, essayée, retardait la première image d'environ 35 s ; non mesuré depuis le rang normal) ; le tableau compressé des planètes jugé une fois toutes ses couches arrivées (`planet-maps.ts`) ; **la page servie
`Cache-Control: no-store`** par `server.ts` (9 déc. 2026 ; `KERR_PAGE_BFCACHE=1` le retire) : jamais gardée dans un cache de
navigation — sur l'iPad une page quittée y gardait ~1,7 Gio de mémoire WebGPU, 228 Mio avec no-store (PLAN-REGLAGES-MACHINES §0 ter) | — | page noire puis intro | oui (bundle) | bundle 2,1 Mo dont ≈ 270 ko de WGSL (5/10, ANALYSE-CHARGEMENT-GPU) | aucune marque d'installation du SW |
| 1 | JS démarre | `net-install`, polices chargées en parallèle | — | intro (worker `intro-worker.js`, lancé par `index.html` avant le script depuis le 29 déc. 2026 : le trou noir en WebGL2, hors du pipeline WebGPU, `src/intro/hole.ts`) | non | [`main`] 175 ms froid / 60 ms chaud (ce Mac, 18/10, `title-aaa/E0.md`) | `__bh.boot()` |
| 2 | Titre construit avant le GPU | DOM du titre | — | titre utilisable | non | [`title`] 170–180 ms froid, 40 ms chaud (kerr-mini, E11) | `__bh.boot()` |
| 3 | `Renderer.create` | adaptateur, device (limites, `timestamp-query`), modules (traceur composé), **≈55 pipelines synchrones**, post/display async attendus, validation de 9 modules | post ×18, display ×2 ; ≈55 sync | intro continue | oui pour la 1re image ; fil principal bloqué par moments | [`renderer`] 677 ms froid (ce Mac, E0) ; plus longue tâche 200–380 ms juste après | stades `gpuDiagnostics` [`adapter-request`, `device-request`, `shader-validation`, `core-pipeline-compilation`…] |
| 4 | Éphémérides, ciel, étoiles | DE440 d'abord (E0b), ciel Gaia 3,5 Mo (sa carte rgba16float 4096×2048 et ses mips, 85 Mio ; **`lightSky`**, 9 déc. 2026, auto au tier ≤ 1 : construite entière puis copiée sans son niveau le plus fin, 2048×1024, 21 Mio — la grande n'existe que jusqu'à la copie ; refaite si le réglage change, `renderer.remakeSky`), étoiles 3,4 Mo, JUP365 7,5 Mo | ciel 2 sync | — | la scène attend DE440 | [`ephemerides`] ; title 7,6 → 1,7 s à 20 Mbit/s (E0b) | `loading` (non exposé sur `__bh`, lu par le bench) |
| 5 | 1re image (scène du titre, clé 736) | — | cascade `main` → `env` de la clé ; `lut`/`aerial` après | l'univers derrière le titre | oui | [`first-image`] **1 058 ms froid / 387 ms chaud** (kerr-mini, E11) ; 1 341 / 865 ms en A/B ab-pages | `compileReport()`, `gpu.frames()` |
| 6 | Intro levée | intro courte 1,5 s ou complète 6,5 s ; plafond 12 s après la 1re image | — | titre ; **depuis le 29 déc. 2026** le trou noir de l'intro reste derrière lui et couvre toute la scène : le renderer ne dessine plus qu'une image toutes les 500 ms (`titleCovers`, `TITLE_COVERED_MS`, `main.ts` ; toutes les 5 s après 40 s sans un geste, `TITLE_IDLE_MS`, le trou noir arrêté aussi), de même sous une page du titre dont l'image remplit l'écran | non | [`splash-lifted`] 2,4 s froid / 1,6 s chaud (ce Mac, E0) | `__bh.boot()` |
| 7 | Titre ouvert 8 s | **pré-compilation du vol terrestre** (`prewarmEarthFlight`, `main.ts:9729`), non urgente ; noyau général, LUT, aérien retenus (`backgroundHold`) ; **depuis CM3 (12/11)**, Vol libre ou À pied sur la Terre choisis : le départ (`renderer.departure`) — cartes globales `high` puis fenêtres de tuiles du lieu demandées pendant le choix, retirées sur un autre écran | clé Terre-raster complète | titre | non | non mesuré séparément | `compilesPending`, `compileReport()` |
| 8 | Lancement d'un mode | voile d'entrée : attend le noyau de la scène (`scene-tracer`), ≤ 90 s (`ui/entry.ts:67`) ; arrêt de la pré-compilation | la clé de la scène choisie | voile 400 ms, HUD 600 ms | oui (≤ 90 s) | entrée en orbite 2,1 s (E10, e2e) ; vol libre depuis le titre (Edwards, profil neuf, ce Mac, CM3 12/11, `title-departure`) : voile levé à 2,2–2,6 s **sur une image noire** — cartes globales de la Terre et tuiles demandées seulement après, 1re tuile à 11,3 s ; **après CM3** : le voile attend aussi le sol du départ (cartes, chaque niveau z ≤ 10 dessiné autour de l'appareil ; ≤ 15 s, `__bh.entry.lastWait`) — levé à 3,3–3,7 s (Edwards), 3,5 s (Le Bourget), relief dessiné 29–50 %, plus d'image noire | `__bh.entry`, aucune marque dans `boot()` |
| 9 | Arrivée près de la Terre | cartes globales med puis high ; **tuiles** relief z6–17 (8 en vol, décodées en worker) et imagerie, IGN (14 en vol ; SW : WMS-R 25/s et 10 en vol, WMTS/TMS 16 en vol sans débit depuis CM2 12/11 — avant, les orthophotos attendaient 5 s derrière les grilles ; les 429 viennent du seul WMS-R, `pwa.stats().served.geopf`), ortho (8) ; une tuile en échec : son parent agrandi en attendant, redemandée (2 s → 30 s, aussitôt au retour du réseau ; CM1 12/11 — plus la carte mondiale à 4,9 km) ; l'imagerie de jour publiée sans la nuit si celle-ci manque ou tarde de 3 s ; cuissons du cache ; raster créé (pipelines async) | si non pré-compilé : `shadeLite` → `skyFill` → `clouds` (secondes, **image du ciel d'attente**) → `main` → … ; raster du terrain et du décor | sol grossier 2–6 s, puis affiné | **non** (le ciel d'attente remplace `main`) | ILS LFTH froid : côtés complets 38 s, file vide 44 s ; vue à 90 % en 8,1 s (rejeu, ce Mac, T8j 3/11) ; Paris relief 57 s (kerr-mini, M0b 2/11) ; **Paris 900 m froid (ce Mac, CM0 12/11, `tile-arrival`)** : vue à 90 % en 4,9–6,1 s avec ou sans SW, mais avec le SW imagerie z 9–14 reçue p50 5 s (0,25 s sans), orthophotos dessinées 4–5 s (0,7 s), relief IGN 22–23 s (7–8 s) ; à 20 Mbit/s vue à 90 % en 21–22 s, z 11–14 jamais entiers en 60 s | `earthTiles.pending`, `renderer.earthSettled` (booléen) ; **par tuile** : `earthTiles.arrivals` (demandée → reçue → écrite → dessinée, par source ; CM0) |
| 10 | Décor (forêts, bâtiments, routes) | worker du décor : WorldCover, OSM, BD TOPO/Overture, canopée IGN, forêt, BVH ; scène rapide (35 %) puis complète. Le worker continue de préparer des scènes complètes tant que le carré publié couvre la caméra (J8-A, 20 nov. 2026). **Hors de cette couverture, en vol rapide (> 120 m/s), chaque scène rapide centrée jusqu'à 2,5 fois son rayon devant (`renderer.sceneryQuickLead` — **16 nov. : ne suffit pas, bâtiments devant à l'arrivée sur Toulon 1 passage sur 6 ; le décor en retard, pas absent : 41 une fois laissé finir ; PROBLEMES** —, 1,2 avant le 15 nov. : arrivée derrière l'avion, aucun bâtiment devant en arrivant sur Toulon ; e2e `parcours-ville`)** ; fondu 600 ms ; buffer ≤ 64 Mio ; **bâtiments plafonnés** (8 000 × portée², 32 000 en `high`/`veryFar`, les plus proches **du centre de la scène** gardés — `cutBuildings`, `keptReachM`) ; les arbres de la canopée IGN exclus des emprises des seuls bâtiments gardés : sur les îlots coupés, la canopée (MNH, qui contient les toits) plante des arbres — `earthScenery.clearCut` (éteint, décision de Sam) les exclut aussi des emprises coupées ; **plafond de 32 000 bâtiments gardés le long du couloir de vol** (`earthScenery.corridor`, 13 nov. : de l'œil à l'au-delà du centre, non plus autour du centre seul ; `clearCut` allumé : les arbres refusés aux îlots coupés) | `shade` quand le décor entre (profil : déjà compilé) | arbres et bâtiments en fondu | non | scènes 24–33 s (kerr-mini, T8o 6/11) ; couverture 0,97 (T8m) ; **Paris, ce Mac, 12/11, `cut-buildings-trees`** : 215 000–261 000 bâtiments coupés, gardés à 2,5 km du centre ; `clearCut` : 1,22–1,37 M → 0,64–0,68 M arbres, grille des emprises coupées 0,5–0,75 s et forêt +0,9–1,3 s dans le worker (une scène chaude 22–23 s), image GPU inchangée dans le bruit (thermique « Heavy ») | `earthScenery.stats()`, compteur de données |
| 10 b | Cellules préparées (PLAN-J8) | le trafic et le stationnement sont filtrés côté CPU avec les axes WGS84 des pistes. Les cellules lointaines concernées sont réémises quand les pistes du catalogue changent. Workers des cellules (`cell-worker.js`, pools de `cell-workers.ts`) et worker COG HLOD Luxembourg (`lux-cog-worker.js`, LZW + projection EPSG:2169 hors fil principal pour z 11–13) hors de l'image : **bâtiments** z 15 (J8-3, `kerr-cells-v1`, lus par la couche lointaine ; au Luxembourg `CellSource.LuxBati3D` précalculés `.kbc` + maillages proches J8-8 `.kbm` servis par `meshCell` sans `SourceLater`, fusionnés avec Overture sur les cellules à cheval sur la frontière ; une cellule luxembourgeoise gardée n'est un succès du cache que si son SHA-256 est celui du manifeste publié — `luxCellCurrent`, `cellStore`/`meshStore`, LU-V 3 déc. : sinon préparée de nouveau sous la même clé, une fois par session ; manifeste absent, le cache tient), **rues** (J8-L, `kerr-street-v6` depuis le 25/11 — KSC6 : la hauteur relevée des tabliers, BD TOPO 3D par le WFS ; KSC3 : la potence des lampes, les suites et surfaces des tronçons, le mobilier des jonctions, J8-VB VB2/VB5a/VB6/VB7 ; KSC4 : les ponts chaînés par tuile, l'indice de pont par tronçon, les bouches de tunnel, J8-RP RP2/RP4/RP6/RP7/RP8 ; KSC5 : les voies ferrées, RP9 ; les caches des formats anciens effacés à la création du pool —, lampadaires et voitures lointains), **forêt par cellule** (J8-8b lot 1, 17/11 : `kerr-forest-v1` — `forest-cells.ts`, `forest-prep.ts`, `forest-cover.ts`, `forest-exclusions.ts` — : les candidats de la grille fixe de la forêt par cellule z 15 ; **assemblés par la scène depuis le lot 2** (17/11, `renderer.forestCellsOn`, éteint par défaut tant que non mesuré : le worker du décor lit les cellules sous son cadre dans `kerr-forest-v1` avant `growForest` — `forest-assembly.ts` `preparedForest`, phase `forest cells`. Avec les maillages proches, la lecture BD TOPO est évitée quand les cellules couvrent toutes les positions plantables du disque (J8-8b, 20 nov.) — et ne décide plus que le sol, l'espèce, la hauteur et le pied des cases couvertes ; les clés du cache lues une fois par scène ; une cellule sans canopée laissée à une scène qui a celle de l'IGN ; le pool forêt demandé à 7 km de l'œil seulement avec `forestPoolOn` (éteint : les cellules des zones seules) ; lot 3 (non mesuré) : les cellules lues dès le début de la scène, et toutes là avec les maillages proches, la BD TOPO n'est plus téléchargée ni décodée par la scène ; `growForest` et le décodage BD TOPO pour les arbres retirés au lot 3) ; Toulon, 4 cellules en 0,6 s, 120–210 ms la cellule, ~34 Ko, image la plus longue 18 ms, kerr-mini, `j8-forest-cells`), **maillages proches** (J8-8 lot 1, 17/11 : `kerr-mesh-v1` — `mesh-cells.ts`, `mesh-prep.ts`, le code des enregistrements partagé avec le worker du décor, `building-mesh-prep.ts` — ; **rien ne les dessine encore** : réserve GPU et dessin au lot 2) ; une zone en couloir les prépare après ses tuiles (maillages : à moins de `MESH_NEAR_M` = 1 500 m du tracé) ; `flightReady({ track })` les compte ; **PLAN-REGLAGES-MACHINES M2 (9 déc. 2026), allègement `lightSceneryStream` (auto au tier ≤ 1, le standard inchangé)** : les quatre pools du jeu partagent une borne de 2 cellules préparées à la fois (`cell-workers.ts` `cellGate`, `CELL_JOBS_LIGHT` ; sans lui, jusqu'à 3 + 2 + 2 à la fois plus le worker de la scène), dans l'ordre maillages proches, bâtiments, forêts, rues ; **`lightSceneryBuild` (9 déc. 2026, auto au tier ≤ 1, le standard inchangé)** : la construction de la scène prend son tour seule à la même porte (`scenery.ts` `buildGate`, `cellGate.alone`) — elle attend les cellules en cours, elles l'attendent ; un tour rendu à la réponse, à l'abandon (le worker finit son étape sans être attendu) ou à la fin du worker ; sur l'iPad à KLAX, la scène rapide arrivée, la scène complète et les cellules proches et lointaines lancées ensemble prenaient 1,6 Gio en ~6 s (3 runs sur 3, processus GPU tué) — non mesuré depuis ; **`lightCellsFlow` (9 déc. 2026, décision de Sam, auto au tier ≤ 1, le standard inchangé)** : une seule cellule préparée à la fois et 250 ms après chaque tour rendu avant le suivant (`cellGate.setLimit(CELL_JOBS_FLOW)`, `setSpacing(CELL_FLOW_SPACING_MS)` ; le tour seul de la scène n'attend pas la pause) — à KLAX sur l'iPad le flot des cellules lointaines (15 en 5 s) faisait perdre 500 Mio de mémoire disponible et iOS fermait le processus GPU ; sans les couches des cellules, pas de kill en 330 s ; gain non mesuré au moment du lot ; un tour tenu jusqu'à ce que le worker ait fini son travail (un annulé compris : `cell-worker.ts` répond `cancelled`, son décodage Overture n'étant pas interrompu) ; les workers faits au besoin et fermés après 15 s sans travail (`CELL_WORKER_IDLE_MS` : leurs tas rendus) ; le cache réseau du worker de la scène à 32 Mio (`SceneryRequest.fetchCacheMiB`, 96 sinon sur l'iPad) ; `__bh.sys.cells.gate()` — gain mémoire non mesuré au moment du lot ; **allègement `lightScenery` (même décision, auto au tier ≤ 1, du contenu en moins au loin)** : la couche lointaine des bâtiments demande ses cellules jusqu'à 8 km au lieu de 20 (`building-far.ts` `reachM`, `FAR_REACH_LIGHT_M`) dans une réserve de 32 Mio au lieu de 72 (`FAR_BUDGET_LIGHT_MIB`, posée au changement du réglage : `farBudgetMiB` reste un levier de mesure), les réverbères et voitures lointains jusqu'à 4 km au lieu de 12 (`street-far.ts` `reachM`, `LAMP_FAR_REACH_LIGHT_M`, aussi la portée passée à `lampParams`) ; les maillages proches, la scène et les forêts inchangés | — | — | non (workers) | maillages : Toulon centre, 9 cellules en 1,1 s à froid, médiane 254 ms la cellule, 7 854 bâtiments, 8,0 Mo, image la plus longue 10 ms (ce Mac, 17/11, `j8-mesh-cells`) ; Paris centre 345 ms la cellule et ~2,75 ko le bâtiment hors navigateur (`scripts/j8-8-mesh-measure.ts`, un fil) | `__bh.sys.cells` / `streets` / `meshes` `.stats()` |
| 10 c | Rentrée vers une piste : zone d'arrivée préchargée (26/11/2026) | de la planification de la désorbitation à l'arrêt sur la piste, l'autopilote de rentrée vers une piste de la Terre : les tuiles que les fenêtres voudront sur les points de l'approche (`ARRIVAL_PROFILE` : 40 km à 12 km de haut … le roulage), relief (premiers maillons des chaînes `zones.ts` reliefChains : hauteurs, surface, image, lumières) et orthophotos, demandées dans le cache de tuiles du SW (LRU 300 Mo), IGN par la porte de débit du relief (`ignTurn`), niveaux grossiers d'abord, **150 Mo au plus** (`ARRIVAL_BUDGET`), rien tant que les tuiles de la vue sont en attente (`system/arrival-prefetch.ts`, `EarthTiles.arrivalTiles`, main.ts) — aucun décodage, aucun upload GPU | — | la zone d'atterrissage dessinée plus tôt pendant la descente (attendu, non mesuré) | non | **avant** (kerr-mini, 26/11, Edwards, `live-entry --tiles`) : le relief au site dessiné z 8 à 35 km de haut, z 12 à 20 km, z 14 au toucher, jamais le niveau de contact z 17 ; **après** (kerr-mini, 26/11, données de la Terre servies par le disque de l'e2e) : Edwards 2 400 requêtes / 93 Mo en 22 s, site z 11 à 24 km, z 13 à 11 km, z 17 à 57 m, décor prêt au toucher ; Le Bourget 3 726 requêtes / **706 Mo** en 362 s (d'où la borne de 150 Mo, posée après — non remesurée), site z 13 à 10 km, z 17 à 11 m | `__bh.renderer.arrival.stats`, `earthTiles.contactAt(lat, lon)`, `scripts/live-entry.ts --tiles` |
| 11 | Vol | re-cuissons du cache (≈16/s en vol bas, M0b), nouvelles tuiles (publiées au début de l'image sous budget, une soumission de mips par image — J2-1), décor reconstruit 40–50 s, bandes des horizons ; gouverneurs (bloc, taux raster, échelle, palier) | clé en avance (`aheadKey`) ; rien de neuf sous le profil | — | non | vol de 2 min à Chamonix 30–32 ms médian, p95 37–40, max 72,6 (kerr-mini, M0b) | `game.perf()`, `gpu.frames()` |
| 12 | Voyage vers un autre corps | `NEAR_KIND` change → nouvelle clé — **depuis le 13/11, le noyau du corps visé demandé dès le départ du voyage** (`renderer.prewarmNear`, `main.ts` `travelTo`, non urgent ; levier de mesure `prewarmVoyage`) ; cartes HD + tuiles Lune/Mars ; bake des horizons ; raster des corps | `main`/`env`/`shadeLite` du corps (Mars 86k, Lune 73k lignes) ; **Jupiter proche 203–219 s à froid** (M1 Max, 6/11) ; **60 s** sur kerr-mini (13/11), ~47 s à l'arrivée d'un voyage anticipé | l'ancienne clé couvre si possible | parfois | Lune prête 7,9 s, trou de ver 8,6 s (kerr-mini 27/10) | `compileReport()` ; aucun chrono de re-streaming |
| 13 | Carte 3D, trace au sol | `MapGpu` : 6 pipelines asynchrones à la première ouverture, gardés ensuite (B5, 15 déc. 2026), même device ; la carte en 2D le temps de leur compilation | 6 async | carte | court | non mesuré | aucun |
| 13 b | Visualiseur SIG : un objet 3D montré (PLAN-GIS-VIEWER-AAA G4-3D) | son fichier lu (réseau ou magasin du projet), **lu et maillé dans le worker `gis-model-worker.js`** depuis le 8ᵉ lot (`gis/model-work.ts` : `parseModel`, `shipVertsCore` ; son pied posé ensuite sur le sol sur le fil, `footOnGround` ; refait sur un sol plus fin sans être remaillé), ses images décodées et montées dans `gisMaps`, ses niveaux de détail dans le worker CPU de la passe | aucune (la passe de l'appareil déjà compilée) | l'objet quand il est fait | non | **la tour Eiffel de l'exemple, à chaud** (kerr-mini, 5 déc., e2e `gis-eiffel` run `20261205-210018`, deux passages chaque) : **plus longue tâche du fil 1 113 ms sur le fil contre 62 ms avec le worker** (somme 1 285 contre 119 ms) ; affichée 1,4 s contre 1,75–2,3 s après la demande (le worker copie le fichier et rend les tableaux) | `__bh.gis.modelsWorker(false)` (levier), `PerformanceObserver` « longtask », `state().models.work` |
| 13 c | Visualiseur SIG · grues du monde OSM | Le KMZ hors ligne porte 349 positions et neuf GLB préparés (7 formes, 4 764 à 10 624 triangles). Le modèle choisi selon ses attributs et ses références suit 13 b. Dans `gis/models3d.ts`, `building_mask=off` garde les bâtiments sous la flèche. `building_mask=foot` masque uniquement les bâtiments dont le centre tombe dans l’enveloppe des sommets statiques de contact, sans changer l’emprise de sélection. Animation en quatre groupes mobiles et chemin E12a pour l’éclairage et l’ombre. | E12a | Grues animées près de la caméra | non | Coût GPU dédié non mesuré | `__bh.gis.state().models`, `__bh.gis.animations()` |
| 13 d | Exemples SIG actifs au démarrage | Après la restauration du projet, le KMZ des grues et celui de la tour Eiffel sont importés une fois comme des fichiers locaux du projet. Les téléchargements des deux ressources livrées sont asynchrones. Le lecteur de modèles utilise 13 b pour les objets proches. | E12a | Grues et Tour Eiffel visibles sur Terre sans ouvrir le panneau | non | Non mesuré | `__bh.gis.sources()`, `__bh.gis.state().models` |
| 14 | Photo / vue fixe | noyau de qualité `q` (`qualityCascade`), convergence par bandes | `main` Q, `lut` Q | image qui s'affine | non | photo `main` 67k lignes, non chronométré récemment | `compileReport()` |
| 15 | Réglages | bits de `featuresOf` → nouvelle clé ; portée/ortho/IGN → tuiles rechargées (anciennes gardées « stale ») ; décor → worker tué | selon la clé | l'ancienne image tant que possible | parfois | coût par réglage (GPU, pas compilation) : `src/ui/settings/costs.ts` | `compileReport()` sans lien vers le réglage |
| 16 | Redimensionnement | cible live refaite, `carryHistory` | `carryHistory` sync au 1er | — | court | non mesuré | aucun |
| 17 | Onglet caché | cartes et tuiles libérées (`renderer.ts:2146`) | — | — | — | — | — |
| 18 | Perte du device | tout recréé ; cache navigateur des pipelines | tout | image figée puis reprise | oui | recréation à chaud 357 ms (8/10, PLAN-MONDE) | `__bh.gpu.lose()`, `generation()` |

**Les compilations d'avance attendent un moment calme** (décision D38 de Sam, 16 déc. 2026, PLAN-REGLAGES-MACHINES B3/J7-7) : sur le
M1 Max, le démarrage d'un pipeline fige l'image 58–91 ms (≈ 150–250 ms après lui, même servi par le cache de Chrome ; kerr-mini rien
au-delà de son bruit — sonde `probes/anticipation-hitch`). Une compilation **non urgente** de la file `variantQueue` (calibration,
clé en avance, voyage, menus, noyau général, LUT) ne démarre que si `renderer.compileQuiet()` : le jeu tenu (`session.holder()` : un
menu, le titre, le voile, le retour du GPU) ou les mains du joueur lâchées depuis 2 s (clavier, pointeur sur la vue, manette) ; sinon
elle est reprise un quart de seconde plus tard (`compilesHeldQuiet` les compte). Celle de l'image elle-même (urgente) part toujours.
Mesuré sur le M1 Max (16 déc.) : mains sur les commandes, 0 compilation démarrée, 0 à-coup ; mains lâchées, 21 compilations, 9 à-coups.

**Ce qui n'attend jamais les tuiles** : l'intro se lève sur la 1re image et les étapes de `loading` (cartes globales
comprises, jamais les tuiles) ; le voile d'entrée n'attend que le noyau de la scène. La 1re image d'un vol terrestre est donc
le ciel d'attente + le sol grossier ; la couverture utile arrive en ~8–40 s selon la région et le cache (France, mesures
T8 ci-dessus).

**Caches du chargement** : cache de tuiles du SW `kerr-tiles-v1` (LRU ; depuis le 4 déc. 2026 jusqu'à 10 Go par défaut — le plus
grand de 1, 3, 10 Go dans le quart du quota du site, `defaultTileBudget` —, 1, 3, 10 ou 30 Go au choix ; avant, 300 Mo par défaut ;
son total tenu au fil des ajouts, l'index relu seulement pour évincer ; effet sur le chargement non mesuré), zones hors
ligne `kerr-zones-v1` (hors budget, consultées d'abord), grilles IGN compressées `krh1` (≈ 15 %), cache mémoire des tuiles
(jusqu'à 640 tuiles ≈ 320 Mo de tas JS en veryFar), LRU du worker du décor (96/192 Mio ; depuis `d11f0171` le worker n'est
plus tué au recentrage — la scène dépassée est abandonnée à sa prochaine phase — et garde aussi les toits planifiés,
`planCache`, 26–36 % repris d'une scène à l'autre sur une approche de JFK, ce Mac, 6/11), cache des pipelines du navigateur.
Les zones suivent `ZONE_SCHEMA` 2 depuis le 6/11 (Terrarium sa propre chaîne, rues de nuit z 12–13, infrastructure
Overture à 15 km, sol 3DEP des USA, et depuis le 10/11 les pistes du monde à 150 km : `runways/v1`, effacées avec le cache des
tuiles et redemandées en boucle hors ligne — un recul de 30 s désormais) ; une scène du décor annulée abandonne aussi ses
requêtes en vol (`AbortController` par scène, `scenery-worker.ts`) — la première scène, au lieu de départ, lisait encore le
relevé IGN du Bourget pendant un vol à JFK ; la refonte du chargement est analysée dans [ANALYSE-STREAMING-2026-11-06.md](ANALYSE-STREAMING-2026-11-06.md)
(scène de décor 20–44 s, voyant jaune 74 s sur 162 s d'une approche : l'assemblage, pas le réseau). Le cache « shell » du SW (textures, éphémérides, audio hachés) **est vidé à chaque
nouvelle version** (`sw.ts:190`) : à mesurer (selon les en-têtes HTTP de l'hébergeur).

---

## 8. Mesurer le pipeline

### 8.1 Six horloges à ne pas confondre

| Horloge | Où | Ce que c'est vraiment |
|---|---|---|
| itérations rAF | `perf.ts` `loopFps` ; `renderer.refreshMs` | la boucle et la fréquence de l'écran (kerr-mini : 50 Hz) |
| soumissions | `renderFps`, compteur à l'écran (`main.ts:8706`) | frames encodées et soumises |
| complétions | `lastGpuMs`, `gpu.frames().durationsMs` (512) | intervalle entre deux `onSubmittedWorkDone` : file d'attente et latence du rappel comprises, **pas** le temps d'exécution GPU ; c'est pourtant ce qui pilote les gouverneurs |
| horodatages GPU | `gpuprof.ts` | temps par passe, moyenne glissante, 1 frame sur 8 |
| sections CPU | `perf.ts` `CpuProfiler` | une seule section « render (encode, submit) » (`main.ts:8677`) : pas de coût d'encodage par passe |
| présentation | aucune API dans l'app | seulement de l'extérieur : `scripts/jitter-lab.ts` (screencast), e2e `cadence` (fenêtre visible) |

### 8.2 Comment mesurer quoi

**Le piège du chrono sur Apple.** Le chrono d'une passe de dessin part dès ses sommets, pendant que les calculs d'avant tournent encore : il compte
leur temps en plus du sien. La **somme** des passes (`prof.frameMs`) n'est donc pas un temps d'image, et une passe de dessin isolée paraît bien trop chère
(1ᵉʳ janv. 2027, M1 Max : « 14,6 ms » lus pour la passe sous la vague de Miller, qui en prend 1,3 à 2,8 seule ; « 7 ms » pour `display`, à 120 images/s).
Lire `prof.busyMs` (le temps occupé, sans double compte) et la part `own` de chaque passe (`gpuprof.ts shares`, depuis le 29 déc. 2026). Un écart
allumé/éteint se juge dans un même lancement, en alternance, avec un A/A ; sans chrono du tout : monter la définition jusqu'à passer sous la cadence de
l'écran, puis comparer les intervalles entre images.

| Question | Outil (coût) |
|---|---|
| L'inventaire est-il à jour ? | `bun scripts/pipeline-inventory.ts --check` (statique, < 1 s) |
| Taille d'un noyau, ce qui l'enfle | `bun scripts/wgsl-inline-size.ts [profil entrée] [--stub f]` (statique, ~16 s) ; `bun test tests/kernel-budget.test.ts` |
| Les shaders compilent-ils ? | `bun scripts/check-wgsl.ts` (Chrome, ~1 min ; validation seulement) |
| Compilation à froid / à chaud d'une scène | e2e `kernel-compile` (`KC_COLD`, `KC_WARM`), `compile-time` ; `__bh.renderer.compileReport()` (3–6 min par cas, GPU) |
| Compilation Windows sans Windows | `d3d12-compile-proxy.ts`, `d3d12-ab.ts` (CPU, minutes ; ×3,4 de correction mesurée ; proxy reconstruit sur kerr-mini le 16 déc. 2026, Dawn `chromium/8154`, facteur machine contre le M1 Max ×1,3–1,5 sur les petits noyaux mais **×2,7–2,9 sur un DXIL de ~1 Mo** (EW2) ; recensement EW0 : `docs/progress/kernels/d3d12-proxy-2026-12-16.json`, après EW2 : `d3d12-proxy-2026-12-16-ew2.json` ; `dxc -ftime-report` dit quelles passes coûtent — les boucles, ~85 % sur `game-space main`) ; un vrai Windows : louis-pc (RTX 4060 Laptop, depuis le 22 déc. 2026) via `scripts/remote.ts --host louis-pc` (kerr-pc, l'ancien, a quitté le parc le 16 déc.) |
| Coût d'une passe ou d'une fonctionnalité | e2e `perf-suite` (`AB=`), `perf-ab`, `*-cost` (`aurora-cost`, `air-cost`, `sea-cost`…), `raster-shade-ablation` ; libellés de `game.perf({gpu:true})` |
| Compilation à froid de chaque noyau d'un profil, ou deux sources en alternance | `scripts/kernel-cold.ts <profil> [--src a=…,b=…]` (≈ 1 min la Terre raster) |
| Image et passes de la Terre entre deux versions, du sol à 100 km (neuf vues fixes, sans appareil) | `probes/earth-views-ab` par `ab-commit.ts` + `ab-e2e.ts`, puis `scripts/earth-views-compare.ts` (ꟻLIP entre versions contre le bruit) |
| Coût du traceur entre deux versions | `scripts/trace-ab.ts` (vues figées, A/A ±1 %) ; `ab-commit.ts` + `ab-e2e.ts` (ABBA) |
| Coût de chaque réglage du joueur | `scripts/settings-cost.ts` → `src/ui/settings/costs.ts` (~30 min, kerr-mini) |
| Cadence présentée, saccades | e2e `cadence` (fenêtre visible), `scripts/jitter-lab.ts` |
| Démarrage, 1re image | e2e `boot-time`, `first-image-downloads`, `gpu-startup` ; `scripts/ab-pages.ts` ; `__bh.boot()` |
| Arrivée des tuiles et du décor | e2e `tile-arrival` (rejeu à latence fixe), `approach-detail`, `plan-views` (`PV_M0B=1`) ; `__bh.netLight.stats()` |
| Mémoire GPU | recensement `bench.vram()` / `vramCensus()` sur toute page depuis le 17 déc. 2026 (le journal des appels `gpuOps()` : `#vram` ou `#bench`), `stats()` des modules, e2e `tile-memory` |
| **Ce qui se prépare, en direct** (compilations, prédictions, étapes, réseau, textures, tuiles, workers, mémoire) | Le **débogueur des chargements** (17 déc. 2026) : Labo › ⋯, ⇧F10, `__bh.loads.debug.open()`, TARS `interface` open: loads. Frise des 15 s / 1 min / 5 min (bande des images par classe I/V/A/B, une voie par famille de travaux, figeable, survol et clic pour le détail) et sept cartes. Données : `__bh.loads.trace()` (`load/trace.ts`, anneau borné), `__bh.loads.cards()`, TARS `loads` debug / trace ; e2e `loads-debug`. Coût fermé : un span poussé par travail ; ouvert : la frise à 20 Hz, les cartes à 10 Hz (non mesuré) |
| Machine en état de mesurer | `bun scripts/thermal.ts --all`, `bun scripts/lab-monitor.ts` |
| **Fuite entre pages, coutures, netteté image par image, coût de publication, points blancs par étape (J2-0)** | e2e `j2-probes` (`J2_PHASES=leak,flight` ; ~4 + 3 min sur kerr-mini, tuiles IGN) : `earthTiles.leakProbe([r,g,b])` (sentinelle hors des rectangles publiés, A/B magenta/vert), `SEAM_JS` (sauts entre niveaux du raster, C0-12), `renderer.sharpProbe` + `scaleDips` (creux aux changements d'échelle), `earthTiles.pubProbe` (par image), `renderer.stageProbe` + `sceneStages()` ; mesures dans `tests/e2e/lib/j2-probes.ts`, fiche [docs/progress/j2/](progress/j2/) |
| **La scène de référence J0** (cadence, régularité, répartition par poste) | e2e `j0-reference` → `scripts/j0-fiche.ts` ([J0-CONTRAT.md](J0-CONTRAT.md) ; ~10 min, GPU, tuiles) : vol réel de 70 s, ablations par poste, vol soutenu, fréquence GPU relevée |
| Vue d'ensemble | Kerr Bench `bun scripts/bench.ts` (±20 % sur les scènes lourdes : pas pour un A/B de noyau) |

### 8.3 Protocole

Vue figée (`__bh.freeze(true)`, `touch()`), attendre `app.settled()` puis `dataSettled()`, échelle forcée
(`forceScale`), côtés alternés ABBA, 2–3 tours, médianes, état thermique noté ; les mesures sur **kerr-mini** (ou ce Mac
quand Sam le permet), une seule e2e IGN à la fois. **Sur Apple, les horodatages des passes de rendu se chevauchent** :
`display`, `ship: shading (MSAA)`, `ship: own mask` y affichent 20–45 ms dans une frame de 33–49 ms (M0b). Seules les
passes de **calcul** s'attribuent par horodatage ; une passe de rendu se mesure par A/B sur le temps de frame
(`debugSkipShip`, `ship.debugSkip`, etc.). Les mesures de passes ne s'additionnent pas.

### 8.4 Coûts de référence publiés (passes de calcul)

**13 décembre 2026 23:49 UTC, M1 Max, b6e371123 + correctifs locaux eau.** E2E ponctuel `ruisseaux-14`, sources locales `remote-results/ruisseaux/`, raster 1600×1000 en sortie, vues fixes chargées, 90 lectures rAF de lastGpuMs (répétitions possibles, aucune décomposition par passe). Médiane/p95 en ms, Louette 26,7/29,4, Chalouette 29,1/32,0 et Prédecelle 27,1/31,1. Aucune conclusion de cadence soutenue.

**13 décembre 2026 23:40 UTC, M1 Max, b6e371123 + correctifs locaux eau.** E2E ponctuel `eau-14`, sources locales `remote-results/eau-14/{etretat,paris}.json`, raster 1200×750 interne, fenêtre 1600×1000, juillet 13 h UTC, ciel dégagé, vue gelée après chargement. Médianes du profileur pour `earth water (raster)` et `earth water: finishing` respectivement, Étretat 2,517 et 0,988 ms (40 images), Paris 0,997 et 0,184 ms (31 images recueillies sur 40 demandées). Échantillons courts, sans A/B ni qualification de cadence soutenue.

**13 décembre 2026, base 03211e1ce, reconstruction des contours.** Le plafond d’économie est le coût
des deux postes visés. Sur mini témoin, C11 coûtait 7,78 / 4,13 ms et C12 0,35 / 0,35 ms. C12 vise en priorité
la stabilité. Sur Max, le dernier vol préalable 184111 donnait 4,96 / 3,56 ms et 0,28 / 0,29 ms, mais avec
de forts ralentissements. Même sonde en orage, profils, résolutions et durées que ci-dessous.
Médianes par passe et médiane de la somme des quatre passes mesurées à chaque relevé, Équilibré / Performance.

| Machine et rapport | C11 ms | C12 ms | C7+C8+C11+C12 ms | Complétions GPU/s |
|---|---|---|---|---|
| mini avant [194643](progress/nuages-volumetriques/mini-temporal-14.json) | 7,78 / 4,13 | 0,352 / 0,347 | 13,16 / 9,01 | 15,5 / 16,8 |
| mini après [194822](progress/nuages-volumetriques/mini-temporal-15.json) | 7,74 / 4,01 | 0,310 / 0,296 | 12,86 / 8,73 | 15,8 / 17,2 |
| Max après [184931](progress/nuages-volumetriques/m1-temporal-15.json) | 6,71 / 3,86 | 0,241 / 0,255 | 7,90 / 5,29 | 19,1 / 18,8 |

Sur mini, variation modeste, C7 et C8 ont aussi varié. Un passage par version, sans contrôle thermique.
Sur Max, C11 plus coûteuse que dans le dernier relevé précédent, cadence encore variable, sans A/B alterné.
Ces relevés ne prouvent pas d’accélération globale. [Stabilité mesurée en vue fixe](PLAN-NUAGES-AAA.md).

**13 décembre 2026, base 9153910b1 + météo manuelle.** `FORM_FLIGHT=live`, orage en cockpit, trois phases
de dix secondes (ligne droite, rotation de 72°, maintien), Équilibré / Performance dans cet ordre. Max 1280×800,
mini 960×540 avec ombrage au quart. Somme des temps GPU de C7, C8, C11 et C12 par relevé puis médiane.
Les complétions GPU/s couvrent le jeu entier et ne prouvent pas la présentation. Le filtrage ne peut économiser
qu’une partie de C11, dont la médiane en ligne droite avant filtre, en Équilibré, était de 4,75 ms sur Max
et 8,20 ms sur mini. Il vise surtout les détails plus petits que le pas. La sonde de grain ne montre pas de
bénéfice net. Performance omettait déjà les octaves fines.

| Machine / rapport | Filtrage | Nuages ms | Complétions/s |
|---|---|---|---|
| M1 Max [183005](progress/nuages-volumetriques/m1-manual-11.json) | avant | 5,54 / 3,16 | 28,4 / 30,2 |
| kerr-mini [193005](progress/nuages-volumetriques/mini-manual-11.json) | avant | 12,96 / 8,07 | 15,9 / 17,6 |
| M1 Max [183804](progress/nuages-volumetriques/m1-manual-12.json) | avec | 6,45 / 13,79 | 23,5 / 10,8 |
| kerr-mini [193624](progress/nuages-volumetriques/mini-manual-12.json) | avec | 12,86 / 8,65 | 15,8 / 17,1 |
| M1 Max [184111](progress/nuages-volumetriques/m1-manual-13.json) | avec | 6,06 / 4,89 | 13,8 / 19,0 |

Sur Max, 183804 avec contrôle TypeScript concurrent, puis 184111 sans ce contrôle, présentent tous deux des
ralentissements. Sur 183804, C11 passe à 11,61 ms en rotation en Performance, avec presque uniquement des diagonales
au lieu du quart. C7, C8 et C12 ralentissent aussi. Cause non isolée. Aucun gain avant/après attribuable au filtrage,
pas de validation thermique ni des cibles 60/25. Le test des rayons et ses limites figurent dans
[le plan](PLAN-NUAGES-AAA.md). Les mesures antérieures restent historiques.

**13 décembre 2026, base 19d4eeb8e, carte solaire mobile.** En vol continu, le plafond du gain
sur C7 seule était son coût initial, médianes de 0,57 / 0,51 ms sur Max et 3,39 / 2,79 ms sur mini
(Équilibré / Performance, rapports 133113 / 143101). Sur Max, priorité à la stabilité.
Même sonde `FORM_FLIGHT=live` et résolutions que ci-dessous. Le lot 6 modifie la tolérance solaire,
la densité partagée et le sommet de la supercellule. Le lot 7 ajoute le défilement. Chaque couple donne
Équilibré puis Performance. Un pic est le maximum des relevés disponibles, le profilage saute des images.

| Machine et rapport | C7 max (ms) | C7+C8+C11+C12 médiane (ms) | Complétions GPU/s |
|---|---:|---:|---:|
| mini [144102](progress/nuages-volumetriques/mini-scroll-6.json) | 27,79 / 6,99 | 13,08 / 8,81 | 15,6 / 16,7 |
| mini [144536](progress/nuages-volumetriques/mini-scroll-7.json) | 6,00 / 5,84 | 13,48 / 9,19 | 15,8 / 17,0 |
| M1 Max [134121](progress/nuages-volumetriques/m1-scroll-6.json) | 1,65 / 1,44 | 5,76 / 3,70 | 26,5 / 26,1 |
| M1 Max [134531](progress/nuages-volumetriques/m1-scroll-7.json) | 2,00 / 1,42 | 9,15 / 5,95 | 16,1 / 17,4 |
| M1 Max [135236](progress/nuages-volumetriques/m1-scroll-8.json) reprise à chaud du lot 7 | 1,8 / 1,67 | 9,03 / 6,76 | 16,6 / 17,0 |
| M1 Max [135446](progress/nuages-volumetriques/m1-scroll-9.json) témoin 19d4eeb8e | 1,46 / 2,61 | 8,27 / 5,43 | 17,7 / 18,9 |
| M1 Max [181749](progress/nuages-volumetriques/m1-scroll-10.json) lot 10 | 2,89 / 1,77 | 6,75 / 4,33 | 22,9 / 23,0 |
| mini [191756](progress/nuages-volumetriques/mini-scroll-10.json) lot 10 | 5,60 / 4,52 | 11,45 / 7,01 | 16,2 / 17,7 |

Le témoin 135446 a repris les deux sources de shaders du commit 19d4eeb8e avec le même pilote de vol et la
même interface. Le lot 10 aligne le défilement sur les groupes de travail et partage les coordonnées des quatre
lectures filtrées. Essais espacés de plusieurs heures, sans contrôle thermique ni alternance ABBA. Ils décrivent
ces trajets, sans isoler le coût de chaque modification.

Sur Max, le rapport 134531 comprend une attente de compilation météo encore active à 174 s
(`shadeWaterOpen`, après la première image). Typage simultané pendant la compilation, inventaire de tailles
pendant le vol. L'écart entre les deux séries ne peut pas être imputé au seul changement de carte.
Sur mini le pic échantillonné baisse en Équilibré mais le coût médian des quatre passes augmente dans les
deux profils. Ces essais ne bornent pas les rafraîchissements complets au changement de soleil ou de météo.

**13 déc. 2026, nuages en vol, cloud-forms, d6f1072f4 puis lot vol**. Bornes du travail côté
nuages en orage Équilibré sur le trajet initial, 9,34 ms sur M1 Max et 19,26 ms sur mini en médiane
pour C7 + C8 + C11 + C12. Indicateur de coût des passes de calcul uniquement. Les temps de rendu sur Apple
peuvent se chevaucher, la somme du profileur ne donne pas une cadence. Les vues fixes v6 ci-dessous
restent des témoins historiques distincts.

| Machine et rapports, avant → après | Nuageux Équilibré | Nuageux Performance | Orage Équilibré | Orage Performance |
|---|---:|---:|---:|---:|
| M1 Max 1280×800 [131729](progress/nuages-volumetriques/m1-flight-before.json) → [132907](progress/nuages-volumetriques/m1-flight-after.json) | 6,50 → 4,60 | 4,53 → 3,27 | 9,34 → 6,46 | 7,80 → 5,65 |
| mini 960×540 sol au quart [141735](progress/nuages-volumetriques/mini-flight-before.json) → [142852](progress/nuages-volumetriques/mini-flight-after.json) | 13,91 → 10,32 | 10,31 → 8,67 | 19,26 → 13,04 | 14,76 → 10,27 |

`FORM_FLIGHT=1`, 90 pas de 1/30 s par phase, un rAF par pas, de face puis balayage de 72° et maintien
latéral. Médiane des sommes par relevé des trois phases réunies, 24–37 relevés par case et version.
`samples` contient C7, C8, C11, C12 en ms, somme du profileur et itération. `motion` contient le mouvement
en pixels, le témoin du quart et depuis le lot vol celui de la diagonale. Un rAF ne garantit aucune complétion.
Contrôles CPU concurrents sur M1 Max, un passage par version, sans contrôle thermique. Sur le balayage seul
en orage Équilibré, 9,33 → 10,63 ms sur M1 Max. C7 monte encore à 30,62 ms sur mini en Nuageux Équilibré.

**Vol continu** (`FORM_FLIGHT=live`, orage à 4 500 m, dix secondes par phase, profilage une image sur trois).
`1000 × Σdone / Σelapsed` donne les complétions GPU/s, sans mesure de la présentation.
Sur [M1 Max 133113](progress/nuages-volumetriques/m1-flight-live.json), Équilibré puis Performance,
20,5 et 20,1 pour 7,51 et 4,69 ms de nuages. Sur [mini 143101](progress/nuages-volumetriques/mini-flight-live.json),
15,2 et 16,4 pour 13,71 et 8,94 ms. Pic C7 de 26,51 ms sur mini en Performance.
Essai intermédiaire avant correction du vent et des sommets, [M1 Max 132431](progress/nuages-volumetriques/m1-flight-intermediate-live.json)
23,7 puis 8,4 complétions/s et [mini 142446](progress/nuages-volumetriques/mini-flight-intermediate-live.json)
15,0 puis 16,2. Cause de la chute transitoire du M1 Max non isolée. Aucun gain de cadence soutenue établi.

**13 déc. 2026, base 44b2c6aea + révision v6, cloud-forms** — sommes GPU de C7, C8, C11 et C12 (ms).
Les fenêtres de 1,8 s portent sur des poses figées, les chiffres sont les valeurs lissées du profileur.
Les deux lectures Équilibré entourent Performance. Le reste du jeu et la présentation ne sont pas inclus.
M1 Max 1280×800 à chaque pixel du sol, mini 960×540 internes avec sol au quart. Exposition automatique.
Typage et contrôles partiellement concurrents sur le M1 Max. Le rapport v3 ne chronométrait pas C12.

| Machine et rapport | Vue | Équilibré | Performance | Ultra | Cinématique |
|---|---|---:|---:|---:|---:|
| [M1 Max 095859](progress/nuages-volumetriques/m1-v6.json) | orage 4 500 m | 8,97 / 8,72 | 3,57 | 13,33 | 21,43 |
| M1 Max | couche 1 900 m | 6,30 / 5,87 | 1,97 | 11,51 | 12,91 |
| [mini 105845](progress/nuages-volumetriques/mini-v6.json) | orage 4 500 m | 18,39 / 18,88 | 7,82 | 28,50 | 41,69 |
| mini | couche 1 900 m | 10,28 / 10,61 | 4,28 | 19,75 | 23,47 |

Reprise de la même pose v6, `FORM_REPEAT=1`, en alternant Équilibré et Performance, quatre lectures et trois
lectures respectivement. Sur le [M1 Max 100153](progress/nuages-volumetriques/m1-repeat-v6.json), les médianes de
ces sommes de passes sont de 9,07 et 2,91 ms. La dernière lecture Équilibré atteint 28,43 ms, toutes les passes
augmentent, cause inconnue. Sur le [mini 110309](progress/nuages-volumetriques/mini-repeat-v6.json) les médianes
sont de 16,81 et 7,63 ms. Ce sont des médianes de fenêtres, pas de temps d'image.

C7 sous orage Performance, M1 Max 0,40 ms et mini 2,34 ms. C11 seul 2,79 et 4,11 ms, plus que dans la série v3.
Les ombres peuvent coûter davantage au changement de repère. Les poses fixes ne prouvent aucun gain en virage.
La séquence de mouvement a capté 32 observations rapides à 2° par pas sans damier sur chaque machine,
puis 32 au repos avec damier. Les [premiers résultats M1](progress/nuages-volumetriques/m1-v4.json) et
[mini](progress/nuages-volumetriques/mini-v4.json) s'arrêtaient sur 2 et 3 réutilisations incorrectes.
[Reprise M1](progress/nuages-volumetriques/m1-v5.json) et [mini](progress/nuages-volumetriques/mini-v5.json)
après correction de la décision avant envoi des uniformes. Mesures intermédiaires périmées.

**13 déc. 2026, base 727578896 + révision v3, sonde cloud-forms, périmée** — poses gelées, exposition automatique, sol
à chaque pixel sur M1 Max (1280×800), au quart sur kerr-mini (960×540 internes). Mesures du profileur sur 1,8 s,
en ms, arrondies. Deux lectures Équilibré encadrent Performance. Les deux dernières colonnes isolent C7.

| Machine et rapport | Vue | C11 Équilibré | C11 Performance | C11 Ultra | C11 Cinématique | C7 Équilibré | C7 Performance |
|---|---|---:|---:|---:|---:|---:|---:|
| [M1 Max 063918](progress/nuages-volumetriques/m1-v3.json) | orage 4 500 m | 7,91 / 8,05 | 2,00 | 11,31 | 18,97 | 0,86 / 0,84 | 0,65 |
| M1 Max | couche 1 900 m | 5,77 / 5,81 | 1,22 | 11,31 | 13,00 | 0,83 / 0,83 | 0,42 |
| [mini 073853](progress/nuages-volumetriques/mini-v3.json) | orage 4 500 m | 12,83 / 13,10 | 3,09 | 20,07 | 34,11 | 6,43 / 6,84 | 4,67 |
| mini | couche 1 900 m | 8,08 / 8,06 | 2,00 | 16,75 | 19,45 | 3,91 / 4,06 | 1,95 |

Le champ JSON `gpu` est la dernière somme du profileur, pas une médiane ni le temps de présentation. Les profils
changent le travail et le grain. Les mesures ne valident pas la cadence soutenue en vol. Le montage demandé
(`mount`) peut différer de l'image effective, notamment l'orage vu de l'extérieur. La galerie est en Ultra.
Séries antérieures périmées, charge et exposition différentes, sans gain intersérie déduit. En v2 (727578896
avec relief mondial et damier, avant correction du bruit et de C7), C11 Performance sous orage valait
[3,51 ms sur M1 Max, 032930](progress/nuages-volumetriques/m1-v2.json) et
[4,71 ms sur mini, 043305](progress/nuages-volumetriques/mini-v2.json) avec C7 à 10,81 ms sur mini.
[Mini v1, 042558](progress/nuages-volumetriques/mini-v1.json), base 6d8f5acb1 avec atlas, C11 Performance 11,12 ms.

**23 déc. 2026, M1 Max, branche `worktree-shaders-legers`** — `probes/earth-views-ab` (poses gelées, leviers dans la même page, 4 tours
alternés, moyennes, ms). Le matériau du sol (`earth lite (raster)`), l'entier partout / par tuiles avec `shadeLiteBare` / l'entier encore
(témoin A/A) ; le tri des tuiles (`earth lite: tiles`) prend 0,11 à 0,19 ms en plus, des deux côtés :

| Vue | l'entier | par tuiles | l'entier, 2ᵉ | tuiles nues / autres |
|---|---:|---:|---:|---:|
| Alpes, 3 km | 10,46 | **7,00** | 10,06 | 13 583 / 380 |
| Alpes, 11 km | 6,46 | **3,87** | 6,40 | 8 109 / 2 053 |
| Alpes, 60 km | 7,03 | **4,56** | 7,12 | 8 053 / 3 347 |
| Côte, 2 km | 6,63 | **5,32** | 6,82 | 8 299 / 2 292 |
| Aéroport de Nice, 1 km | 9,46 | **8,06** | 9,90 | 8 926 / 6 305 |
| Nuit, 11 km | 3,86 | **1,90** | 3,63 | 5 311 / 336 |

**La lumière du sol nu** (`shadeLiteLightBare`, mêmes tuiles) : `earth lite: light` ≈ 3,5 → 2,8 ms (3 km), 2,3 → 1,8 (11 km), 1,6 → 1,2
(nuit), d'une page à l'autre, `taau` égal à 3 % près. **Essayé et retiré : matériau et lumière du sol nu en un seul noyau** — les deux
passes font alors 0,83 fois l'entier à 11 km contre 0,72 en deux noyaux, 0,75 contre 0,66 de nuit (les registres).

**L'image entière, avant / après** (mêmes leviers tous ensemble — sol lointain, astres, tuiles nues —, dans la même page, tours alternés ;
la sonde `env` et la lumière clé, qui n'ont pas de levier, n'y sont pas) : temps d'image GPU, médiane de 120 images. À ×1 l'écran tient ses
60 Hz et borne l'image à 16,6 ms (*) : le GPU baisse alors sa fréquence, le gain ne se lit plus ; à ×1,4 (2,3 Mpx) les deux restent au-dessus.

| Vue | ×1, avant → après (4 tours) | ×1,4, avant → après (3 tours) |
|---|---:|---:|
| Alpes, 3 km | 22,1 → **16,8** * | 46,4 → **35,2** (−24 %) |
| Alpes, 11 km | 17,9 → **16,6** * | 37,5 → **32,0** (−15 %) |
| Alpes, 60 km | 16,6 * → 16,5 * | 34,7 → **31,3** (−10 %) |
| Côte, 2 km | 25,5 → **24,2** | — |
| Aéroport de Nice, 1 km | 32,9 → **29,4** (−11 %) | — |
| Mer, 11 km | 19,7 → **17,8** (−10 %) | 37,2 → **34,7** (−7 %) |
| Nuit, 11 km | 20,7 → **17,1** (−17 %) | 37,2 → **32,3** (−13 %) |

Le sol lointain au raster (C6b) contre la marche de `main` : `trace` 3,61 → ≈ 0,6 (3 km), 2,31 → 1,08 (11 km), 1,96 → ≈ 0,95 (60 km),
3,63 → ≈ 1,05 (côte) ; `terrain raster visibility` +0,3 à +0,6. À 60 km le sol lointain, désormais ombré par le matériau, y ajoute ≈ 0,8 :
aucun gain net là.

**13 déc. 2026, M1 Max, 6d8f5acb1 + atlas v1** — [cloud-forms, 20261213-032131](progress/nuages-volumetriques/m1-v1.json),
1280×800, chaque pixel du sol, poses gelées, exposition 15. Passe C11 sous orage, Équilibré 14,09 puis 13,37 ms,
Performance 10,88 ms. Dans la couche de cumulus, Équilibré 9,86 puis 10,11 ms, Performance 7,71 ms. Fenêtres de
1,8 s, Mac chargé (typage et calcul des tailles en parallèle), chiffres exploratoires, hors validation soutenue.


kerr-mini, 1920×1080, échelle 0,75, `5cdd71fc` (2/11, avant R3/T6/T7/Q5), suite `plan-views` M0b, tour 2 —
`docs/progress/refraction-horizons/M0b/plan-views.json`. **Mesuré, en partie périmé** (eau et nuages réduits depuis).

| Vue (temps de frame médian) | `earth lite (raster)` | `earth water (raster)` | `clouds (half)` | `trace` | `terrain raster visibility`* | `temporal` | `resolve` | autres > 0,5 ms |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| Paris bas (32,9 ms) | 13,7 | — | 4,5 | 1,3 | 1,5 | 1,6 | 0,85 | cockpit mask 0,67, clouds' shadow map 0,65, terrain from the Sun 0,59, occlusion depth 0,54, aerial 0,51 |
| Chamonix Soleil bas (49,4 ms) | 16,9 | — | 15,8 | 2,4 | 1,5 | 1,3 | 0,83 | clouds' shadow map 0,8, gather 0,56, ship probe 0,55 |
| Côte à 6 km (43,9 ms) | 12,1 | 14,4 | 1,5 | 1,2 | 2,1 | 1,5 | 0,8 | sea fft 1,3, light meter 0,93 |
| Biarritz coucher (49,6 ms) | 14,2 | 11,6 | 1,9 | 2,1 | 3,4 | 1,3 | 0,89 | sea fft 1,5, clouds' shadow map 1,2, trace (discs) 0,82 |
| Lune au terminateur (20,1 ms) | `body lite` 10,4 | — | — | 0,25 | `body raster visibility` 0,37 | 1,4 | 1,7 | gather 1,05, light meter 0,71 |
| Mars au couchant (22,5 ms) | — | — | — | 8,2 | — | 1,4 | 0,89 | gather 0,74, ship probe 0,64 |

\* passe de rendu : indicative seulement sur Apple. Depuis : `shadeWater` 12 000 → 5 800 lignes (4/11), nuages Q5, matériau
Q3 ; Q6u (Tarifa, `docs/progress/refraction-horizons/Q6/q6u-i4-mini.json`) : `taau` 3,4–3,8 ms, `trace` 3,4–6,2 ms selon
l'échelle. **Une mesure de référence actuelle reste à faire** (une suite `plan-views` sur kerr-mini, §10).

**J0, scène `toulon-hyeres-v1`, 10 novembre 2026, code `5aeec7b0`** ([fiches](progress/j0/README.md), mesuré). Vol réel
de 70 s, 1920 × 1080, échelle 0,75, profil du joueur. Passes de calcul, moyenne sur la seconde moitié du vol :

| Machine (GPU par image) | `earth lite (raster)` | `earth water (raster)` | `clouds (half)` | `taau` | `terrain from the Sun` | `earth horizons` | `sea fft` | `temporal` | `trace` |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| kerr-mini, 1 278 MHz (65 ms) | 17,5 | 12,7 | 5,1 | 3,3 | 2,3 | 1,6 | 1,6 | 1,6 | 1,3 |
| M1 Max frais, 1 296 → 1 197 MHz (26 ms) | 7,2 | 4,7 | 2,3 | 1,0 | 0,9 | 1,7 | 0,4 | 0,5 | 1,1 |

Par ablation sur images terminées (kerr-mini, fréquence stable) : nuages −5,8 ms, décor −3,8, HUD et panneaux −1,4,
ombre de l'appareil −0,7, dessin de l'appareil sauté (`debugSkipShip`, son masque gardé) −0,25 (**périmé** : remesuré le 14 nov. ~01:16 UTC,
même ablation, kerr-mini à 1 278 MHz, code 2fd187c0 : GPU p50 55,3–56,4 → 52,0–52,2 ms, **−3,3 à −3,6 ms**, deux fois), matériau de l'eau dans
`shadeLite` 0,0. **Les effets de sortie** (14 nov. ~01:47 UTC, même ablation, kerr-mini 1 278 MHz, « Nominal », références 56,9 puis 55,7 ms
— la première avec des tuiles en attente) : sans bloom 55,1, sans accentuation (RCAS) 55,4, sans brume de chaleur 55,8 — chacun ≤ 1 ms, dans
l'écart des références : les « ≈ 10 ms non attribués » de la fiche du 13 nov. ne sont pas là.
**Les passes `ship: …` et `display` (37–49 ms par horodatage) ne coûtent donc presque rien** : GP-09 confirmé par
ablation. **Contredit le 14 nov.** (kerr-mini, `perf-ab` `SET=ship`, Tarifa en cockpit, intervalles d'images sans synchro, A B B A A B,
A/A +0,8 ms, les données attendues avant la première paire) : l'appareil sauté entier −4,4 ms en cockpit, −5,1 en « chase », −2,1 vu de 300 m ;
ses coques −2,3 (cockpit) à −5,4 (30 m) ; son ombrage, ses verrières, ses flammes au bruit — [PROBLEMES](PROBLEMES-A-REGLER.md) « Le dessin de
l'appareil coûte 2 à 5 ms » ; **la contradiction levée** : l'ablation J0 refaite le 14 nov. donne aussi −3,3 à −3,6 ms (le −0,25 du 10 nov. périmé). Le M1 Max bride sa fréquence GPU en jeu prolongé (389–1 296 MHz) : ses ablations ne se comparent pas.

**Une vue de mer, 10 novembre 2026, code `4c222776`** (mesuré, kerr-mini à 1 278 MHz, 1920 × 1080, échelle 0,75, caméra libre
au large de Hyères, Soleil bas ; sonde `sea-compare`, [analyse](ANALYSE-MER-LITTORAL-VEGETATION-2026-11-10.md) §2.3) : image
entière **93,2 ms** au p50 à 30 m vers le Soleil, **85,0 ms** à 2,4 m en vue rasante — contre 32,5 ms pour web-ocean (mer FFT
6 cascades, ciel, nuages, MSAA 4×, pleine résolution) sur la même machine. Non réparti par passe.

**Vue Airport View ELLX (Luxembourg-Findel), 3 décembre 2026, code `38291ca9` — *invalide (mauvaises passes, A/A > témoin)*** (mesuré, M1 Max headless, 1600 × 900, échelle 1, ombrage `every`, vue `apron` gelée, `passesJs(30)` sur `__bh.renderer.prof`, script `ab-lux-kbm1-gpu.ts`). A/B alterné `nearCellsOn` OFF vs ON (3 passes chacun, maillages proches J8-8 KBM1 : 32 cellules ELLX, 106k tris), témoin positif (`earthScenery` `off` → `high` : `+1,412 ms` sur la somme), témoin négatif A/A (`nearCellsOn=true` ×2 : `−1,799 ms`, bruit thermique/chevauchement Apple) :

| Condition (ELLX `apron`, 1600 × 900, M1 Max) | `earth lite (raster)` | `earth lite: light` | `trace` | Somme passes GPU\* |
|---|---:|---:|---:|---:|
| KBM1 OFF (`nearCellsOn = false`, médiane 3 passes) | 3,345 ms | 2,885 ms | 1,834 ms | 48,495 ms |
| KBM1 ON (`nearCellsOn = true`, médiane 3 passes) | 3,348 ms | 2,913 ms | 1,812 ms | 49,139 ms |
| Δ (ON − OFF) | **+0,003 ms** | **+0,028 ms** | **−0,022 ms** | **+0,644 ms** (dans le bruit A/A `−1,799 ms`) |

\* Entrée invalidée lors de la contre-revue n° 4 : `earth lite (raster)` et `earth lite: light` ne dessinent pas les maillages proches KBM1 (qui passent par `terrain raster visibility` et `scenery raster cull`), et l'A/A sur la somme (`−1,799 ms`) dépassait le témoin positif (`+1,412 ms`). Remplacée par la mesure ci-dessous.

**Vue Airport View ELLX (Luxembourg-Findel), 3 décembre 2026, code `41c9559b` / `c20a43a0`** (mesuré, M1 Max headless, 1600 × 900, échelle 1, ombrage `every`, vue `apron` gelée, 1 passe de chauffe jetée, `passesJs(30)` sur `__bh.renderer.prof`, script `ab-lux-kbm1-gpu-v2.ts` ; état thermique **Nominal** avant `66,5 °C` et après `1 296/1 296 MHz`, `100 %`, `91,1 °C` via `bun scripts/thermal.ts --all`). Cellules KBM1 résidentes vérifiées sur la vue : **20 cellules, 1 610 bâtiments, 71 300 triangles, 0 manquant**. A/B alterné `nearCellsOn` OFF vs ON (3 paires alternées), témoin positif (`earthScenery` `off` → `high`) et témoin négatif A/A (`nearCellsOn=true` ×2) sur les passes qui dessinent les maillages proches :

| Passe GPU (ELLX `apron`, 1600 × 900, M1 Max) | Témoin positif (`off` → `high`) | Témoin négatif A/A (ON ×2) | KBM1 OFF (brut 3 passes → méd.) | KBM1 ON (brut 3 passes → méd.) | Δ (ON − OFF) |
|---|---:|---:|---:|---:|---:|
| `terrain raster visibility` | 1,002 → 2,919 ms (**+1,917 ms**) | 3,239 → 3,262 ms (**+0,023 ms**) | `[2,969, 2,941, 2,923]` → **2,941 ms** | `[2,924, 2,941, 2,919]` → **2,924 ms** | **−0,017 ms** (dans A/A `±0,023 ms`) |
| `scenery raster cull` | 0,000 → 0,435 ms (**+0,435 ms**) | 0,447 → 0,457 ms (**+0,010 ms**) | `[0,460, 0,455, 0,431]` → **0,455 ms** | `[0,432, 0,462, 0,435]` → **0,435 ms** | **−0,020 ms** |
| `terrain from the Sun` | non mesuré (vue figée : ombres en cache) | non mesuré (vue figée) | non mesuré (vue figée) | non mesuré (vue figée) | **non mesuré (vue figée : ombres en cache)** |
| `trees' shadow map` | non mesuré (vue figée : ombres en cache) | non mesuré (vue figée) | non mesuré (vue figée) | non mesuré (vue figée) | **non mesuré (vue figée : ombres en cache)** |

\* Sur vue figée (caméra et Soleil fixes), `terrain from the Sun` et `trees' shadow map` restent en cache (`0,000 ms` lus) et ne sont donc **pas mesurées** par ce banc. Sur les deux passes actives (`terrain raster visibility` et `scenery raster cull`), le témoin positif est 83× et 43× supérieur au bruit A/A ; **à noter** que le niveau absolu de `terrain raster visibility` varie d'environ **0,3 ms** d'une série à l'autre (A/A à `3,24 ms`, témoin à `2,92 ms`, A/B à `2,92–2,97 ms`), au-delà de l'A/A intra-série (`±0,023 ms`) ; la conclusion « pas de surcoût mesurable » tient parce que ON et OFF alternent dans la même série. `kerr-mini` non mesuré.

**Décodage COG HLOD Luxembourg (`MNS_Lidar2024.tif`, `src/system/cog.ts` + `lux-cog-worker.ts`), 3 décembre 2026, code `1b6f380c`** (mesuré, M1 Max) :
- **Coût CPU pur par tuile** (`rate = 0`, `0 ms` réseau, `netPass2 = 0`, lecteur partagé sur 6 tuiles HLOD z 11–13 ; la mesure CR4 à 0,7–1,5 s incluait le `setTimeout` de `rate: 16` = 62,5 ms/Range) : avant (projection `wgs84ToLuref` par pixel + `OFFSET_CHUNK = 32`, `107` Range) = **404,6 ms** (dont `346,4 ms` de projection et `58,2 ms` LZW+F64) ; après (grille bilinéaire `17×17` + repli exact à `2e-3` px → écart hauteur **`0,0000 m`** sur les `983 040` pixels ; lecture entière des tables d'offsets/counts si `total ≤ 5 000`, `91` Range) = **78,9 ms** (**5,1× plus rapide** : `14,7–17,1 ms` à z 11–12 `512×512`, `9,0–11,3 ms` à z 13 `256×256`).
- **Arrivée des tuiles en navigateur** (`3d131d75` fil principal avant 1b vs `1b6f380c` worker + 1b, 20 km AGL sur Luxembourg-Ville, 25 s/passe, 1 chauffe jetée, A/A après chauffe, 3 paires alternées, `159–180` Range `MNS_Lidar2024.tif`/passe) : tuiles HLOD z 11–13 livrées **`8 → 13`** (+62,5 %, A/A `13/13`), latence demande → livraison p50 **`16 969,7 → 14 360,8 ms`** (−2 608,9 ms, A/A `14 144,7 / 14 176,1 ms`), p95/max **`17 860,6 → 17 522,5 ms`**, longues tâches fil principal **`11 → 6`** (`1 132 → 520 ms`, A/A `271 / 202 ms`).

---

## 9. Angles morts et anomalies relevées

**Non mesurable aujourd'hui** :

1. Passes non chronométrées (annexe A.3b) : warp grid, terrain cache fade, horizon mips, couche bâtiments de la tsm,
   station ×3, Endurance ×2, cartes en surimpression ×4, clear des panaches, `carryHistory`, et toutes les soumissions de
   chargement (mips d'imagerie par tuile, cartes, BC, nuages du jour, ciel, bruit, écrans).
2. Compilation des pipelines hors traceur (≈55 sync au démarrage, raster, post) : ni durée ni journal.
3. Coût CPU d'encodage par passe ; octets téléversés par frame (`writeBuffer`/`writeTexture`) ; mémoire par cible et par
   étape du parcours ; tas JS.
4. Présentation et latence entrée → photon ; images en vol (`inFlight` privé).
5. Étapes répétées du parcours : `loading.stage()` écrase l'entrée d'un même identifiant et `bootMark` ne note qu'une
   fois ; un second `scene-tracer` (voyage, changement de mode) est perdu ; `earthSettled` et `tracerSettled` n'ont pas
   d'horodatage ; aucune marque « image pilotable », « couverture utile », « détail complet » (§8.3 de la stratégie) dans
   le jeu — l'e2e `j0-reference` les chronomètre de l'extérieur depuis le 10 novembre (ses fiches, `progress/j0/`).
   **En partie levé le 15 déc. 2026 (A1)** : le registre des attentes (`src/load/register.ts`, `__bh.loads`) garde chaque
   travail à chaque occurrence (un second `scene-tracer` est un second travail), avec ses dates, et classe chaque image
   I/V/A/B. Il lit `renderer.sceneFresh`, `skyWaiting` et `frameCompleteness()`. Les marques « image pilotable » et
   « détail complet » restent à poser (A3).
   Première lecture (ce Mac, headless, F-35 à Edwards) : `compileReport().pending` est déjà à 0 alors que l'eau, les rayons
   du sol, les étoiles et la sonde de lumière sont encore demandés ensuite. Cela fait 1,6 à 2,6 s d'images V (attente ou
   substitut) en vol stable, après la première image complète.
   Beaucoup de pipelines compilés n'ont pas de libellé : `frameCompleteness().compiling` affiche « compute pipeline ».
6. Le profileur : 64 libellés au plus par frame (au-delà, ignorés en silence) ; un même libellé est additionné
   (`temporal` ×2) ; le bench ne garde que les 10 passes les plus chères.

**Constatées en mesurant (J0, 10 novembre, [fiches](progress/j0/README.md))** :

- **Le chargement ne suit pas le vol de référence** : à 140 m/s et 500 m, portée « veryFar », les tuiles de relief en
  attente montent de 20 → 192 (M1 Max) et 37 → 258 (kerr-mini) en 70 s sans redescendre. Cause non établie (plan CM).
- **Le M1 Max (MacBook Pro) bride son GPU en jeu prolongé** : 100 % de la fréquence au démarrage, 30–60 % après 2,5 à
  4 min (97–99 °C), puis oscillation ; la même scène coûte 25, 41 ou ≈ 83 ms selon l'instant.

**Anomalies relevées en lisant le code (non reproduites, à vérifier)** :

- **Bande d'horizon perdue sur une vue convergée** : `horizonMaps.encode` (B1, `renderer.ts:10680`) avance `job.row`
  pendant l'encodage, mais une frame « convergée et inchangée » revient à `renderer.ts:10842` sans soumettre l'encodeur.
  Pendant le bake des horizons d'un corps, une vue immobile pourrait sauter des bandes (ou passer à « done » sans mips).
- **Intro complète après mise à jour probablement jamais jouée** : la marque `kerr.intro.seen` effacée par `introBuild`
  (`intro/intro.ts:35`) est réécrite par `endSequence()` dans la foulée (`intro.ts:108, 195`).
- **Cache « shell » du SW vidé à chaque version** (`sw.ts:190`) : textures et éphémérides hachées retéléchargées après
  chaque déploiement, si le cache HTTP ne les garde pas.
- **Documents en retard sur le code** : [ANALYSE-PARIS-PIPELINE-2026-11-03 §2–3](ANALYSE-PARIS-PIPELINE-2026-11-03.md)
  (ordre des passes : air et nuages désormais **après** la visibilité ; décodage Terrarium en worker ; fondu 800 ms ; BD
  TOPO 6 coureurs ; worker du décor gardé ; délais par requête 25 s ; horizons terrestres H5 existent),
  [systemes/02 §Spécialisation](systemes/02-pipeline-rendu.md) (cascade sans `shadeLite → skyFill → clouds` avant `main`),
  [ANALYSE-CHARGEMENT-GPU §1](ANALYSE-CHARGEMENT-GPU.md) (5 pipelines du traceur attendus au démarrage : plus vrai).

---

## 10. Maintenir ce document

**Quand** : dans le lot qui ajoute, retire, déplace ou rend conditionnelle une passe ; crée un pipeline ou un module ;
change une cible, un format, une taille, une table de `bodyBuf`, un bind group ; change la cascade, la file, le profil
d'une clé, un budget de noyau ; change une étape du chargement (ordre, attente, cache, worker) ; ou mesure un coût de
passe, de compilation ou de parcours.

**Quoi** :

1. La ligne de la passe (§3), avec libellé exact, condition, lectures/écritures, consommateur, famille.
2. Les ressources (§4), le profil (§5.1), la compilation (§5.2–5.4) et l'étape du parcours (§7) touchées.
3. Une mesure nouvelle : dans §5.5, §7 ou §8.4 avec machine, date, commit, source ; marquer « périmé » ce qu'elle remplace
   sans l'effacer.
4. `bun scripts/pipeline-inventory.ts --check` doit passer ; puis `--write` (annexe), `--write --sizes` si un noyau du
   traceur a changé.
5. Une anomalie corrigée sort du §9 (avec le commit) ; une nouvelle y entre.

**Ne pas** recopier ici l'historique des optimisations (il vit dans les plans et `progress-to-destination.md`), ni
présenter un budget de §8.2 de la stratégie comme un résultat.

**Mesures qui manquent le plus** (aucune n'a été lancée pour écrire ce document) : une suite `plan-views` de référence sur
kerr-mini au commit courant (coûts par passe actuels) ; `kernel-compile` froid/chaud sur kerr-mini et kerr-pc au commit
courant ; le coût de création des ≈55 pipelines synchrones du démarrage ; un parcours complet « titre → vol au-dessus de
Paris jusqu'à `earthSettled` » chronométré par étape.

---

## Annexe A — inventaire généré

<!-- pipeline-inventory:begin (bun scripts/pipeline-inventory.ts --write) -->

_Généré le 2027-01-02T04:55:52Z sur `ac94c3122` (arbre de travail). Ne pas éditer à la main : relancer l'outil._

**189 sites de création de pipeline** (128 rendu, 61 calcul, dont 145 asynchrones) et 76 `createShaderModule` dans 59 fichiers ; **75 programmes WGSL** (37 fichiers .wgsl, 38 chaînes dans le TypeScript) ; **89 libellés de passes** du profileur GPU (+ 23 sites à libellé dynamique).

#### A.1 Sites de création de pipeline, par fichier

| fichier | rendu | calcul | modules | dont async |
|---|---:|---:|---:|---:|
| `src/ship.ts` | 28 | 3 | 1 | 12 |
| `src/system/scenery-raster.ts` | 18 | 8 | 1 | 26 |
| `src/renderer.ts` | 1 | 11 | 8 | 12 |
| `src/character-renderer.ts` | 8 | 1 | 1 | 0 |
| `src/edmunds-forest.ts` | 9 | 0 | 1 | 9 |
| `src/system/terrain-raster.ts` | 7 | 2 | 1 | 9 |
| `src/soho/renderer.ts` | 3 | 1 | 2 | 3 |
| `src/station.ts` | 4 | 0 | 1 | 1 |
| `src/system/body-raster.ts` | 3 | 1 | 1 | 4 |
| `src/system/thermal-view.ts` | 4 | 0 | 4 | 4 |
| `src/camp.ts` | 3 | 0 | 1 | 3 |
| `src/edmunds-clouds.ts` | 1 | 2 | 1 | 3 |
| `src/jwst.ts` | 3 | 0 | 1 | 3 |
| `src/noise3d.ts` | 1 | 2 | 3 | 3 |
| `src/system/earth-tiles.ts` | 1 | 2 | 3 | 3 |
| `src/vegetation/tree-impostors.ts` | 2 | 1 | 2 | 3 |
| `src/vegetation/tree-near.ts` | 3 | 0 | 0 | 3 |
| `src/chartoverlay.ts` | 2 | 0 | 1 | 1 |
| `src/crew/sys3d/gpu.ts` | 2 | 0 | 1 | 0 |
| `src/edmunds-props.ts` | 2 | 0 | 1 | 2 |
| `src/endurance.ts` | 2 | 0 | 1 | 0 |
| `src/launch/fx-renderer.ts` | 1 | 1 | 1 | 2 |
| `src/layer-depth.ts` | 0 | 2 | 1 | 2 |
| `src/sky.ts` | 0 | 2 | 1 | 0 |
| `src/studio/accumulate.ts` | 0 | 2 | 1 | 0 |
| `src/system/earth-shore.ts` | 0 | 2 | 2 | 2 |
| `src/system/horizon-maps.ts` | 0 | 2 | 1 | 2 |
| `src/system/stage0.ts` | 0 | 2 | 1 | 2 |
| `src/system/terrain-cache.ts` | 0 | 2 | 2 | 2 |
| `src/system/terrain-zoom.ts` | 2 | 0 | 1 | 2 |
| `src/world/shore-lights/renderer.ts` | 1 | 1 | 1 | 2 |
| `src/craft-beams.ts` | 1 | 0 | 1 | 1 |
| `src/crew/draw/earth.ts` | 1 | 0 | 1 | 0 |
| `src/frame-probes.ts` | 0 | 1 | 1 | 0 |
| `src/gis/drape-pass.ts` | 1 | 0 | 1 | 1 |
| `src/gis/lines-pass.ts` | 1 | 0 | 1 | 1 |
| `src/launch/flood-renderer.ts` | 1 | 0 | 1 | 1 |
| `src/mipgen.ts` | 1 | 0 | 1 | 1 |
| `src/scanner/pass.ts` | 0 | 1 | 1 | 1 |
| `src/sea/fft-gpu.ts` | 0 | 1 | 1 | 0 |
| `src/sea/near-sea.ts` | 0 | 1 | 1 | 1 |
| `src/sea/under-wave.ts` | 1 | 0 | 1 | 1 |
| `src/shuttle/cctv-view.ts` | 1 | 0 | 1 | 1 |
| `src/shuttle/xenon-renderer.ts` | 1 | 0 | 1 | 1 |
| `src/system/bc-encode.ts` | 0 | 1 | 1 | 1 |
| `src/system/day-clouds.ts` | 1 | 0 | 1 | 1 |
| `src/system/earth-horizons.ts` | 0 | 1 | 1 | 1 |
| `src/system/earth-maps.ts` | 1 | 0 | 1 | 1 |
| `src/system/giant-tile.ts` | 0 | 1 | 1 | 1 |
| `src/system/gtao.ts` | 0 | 1 | 1 | 1 |
| `src/system/hd-maps.ts` | 1 | 0 | 1 | 1 |
| `src/system/lite-tiles.ts` | 0 | 1 | 1 | 1 |
| `src/system/tree-feet.ts` | 0 | 1 | 1 | 1 |
| `src/system/warp-grid.ts` | 0 | 1 | 1 | 1 |
| `src/telescope/deep-sky-pass.ts` | 1 | 0 | 1 | 1 |
| `src/traffic/light-renderer.ts` | 1 | 0 | 1 | 1 |
| `src/ui/map3d/gpu.ts` | 1 | 0 | 1 | 1 |
| `src/world/lighthouses/beam-renderer.ts` | 1 | 0 | 1 | 1 |
| `src/world/lighthouses/glint-renderer.ts` | 1 | 0 | 1 | 1 |

<details><summary>Détail des sites (fichier:ligne, type, libellé, points d'entrée)</summary>

| site | type | libellé | entrées |
|---|---|---|---|
| `src/camp.ts:589` | render async | — | — |
| `src/camp.ts:590` | render async | — | — |
| `src/camp.ts:591` | render async | — | — |
| `src/character-renderer.ts:340` | render | — | `avatarVs`, `fs` |
| `src/character-renderer.ts:349` | render | — | `grassVs`, `grassFs` |
| `src/character-renderer.ts:358` | render | — | `stoneVs`, `stoneFs` |
| `src/character-renderer.ts:365` | render | — | `coverVs`, `coverFs` |
| `src/character-renderer.ts:384` | render | — | `skinVs`, `skinFs` |
| `src/character-renderer.ts:391` | render | — | `skinShadowVs` |
| `src/character-renderer.ts:397` | render | — | `shadowVs` |
| `src/character-renderer.ts:403` | render | — | `screenVs`, `groundShadow` |
| `src/character-renderer.ts:420` | compute | — | — |
| `src/chartoverlay.ts:18` | render async | — | — |
| `src/chartoverlay.ts:48` | render | — | `depth`, `vsFull`, `fsMagVol`, `fsMagComp` |
| `src/craft-beams.ts:116` | render async | — | `vs`, `fs` |
| `src/crew/draw/earth.ts:121` | render | — | `vs`, `fs` |
| `src/crew/sys3d/gpu.ts:137` | render | — | `vl`, `fl` |
| `src/crew/sys3d/gpu.ts:161` | render | — | `vd`, `fd` |
| `src/edmunds-clouds.ts:74` | compute async | `edmunds clouds march` | `marchCs` |
| `src/edmunds-clouds.ts:79` | compute async | `edmunds clouds: sea mirror` | `skyCs` |
| `src/edmunds-clouds.ts:84` | render async | `edmunds clouds composite` | `compVs`, `compFs` |
| `src/edmunds-forest.ts:243` | render async | `edmunds 3d forest` | `vs`, `fs` |
| `src/edmunds-forest.ts:251` | render async | `edmunds far forest impostors` | `vsFar`, `fsFar` |
| `src/edmunds-forest.ts:279` | render async | `edmunds atmospheric particles` | `vsPart`, `fsPart` |
| `src/edmunds-forest.ts:287` | render async | `edmunds atmospheric particles (motion)` | `vsPart`, `fsPartMotion` |
| `src/edmunds-forest.ts:299` | render async | `edmunds avian flocks` | `vsBird`, `fsBird` |
| `src/edmunds-forest.ts:307` | render async | `edmunds avian flocks (motion)` | `vsBird`, `fsBirdMotion` |
| `src/edmunds-forest.ts:319` | render async | `edmunds forest sun shadow` | `vsSun`, `fsSun` |
| `src/edmunds-forest.ts:333` | render async | `edmunds mesh sun shadow` | `vsMeshSun` |
| `src/edmunds-forest.ts:359` | render async | `edmunds ground shadows` | `vsGroundSh`, `fsGroundSh` |
| `src/edmunds-props.ts:1039` | render async | — | — |
| `src/edmunds-props.ts:1039` | render async | `edmunds props vbuf` | — |
| `src/endurance.ts:162` | render | — | `vs`, `fs` |
| `src/endurance.ts:185` | render | — | `compVs`, `compFs` |
| `src/frame-probes.ts:86` | compute | `sharpness probe` | `main` |
| `src/gis/drape-pass.ts:101` | render async | `gis drape` | `vs`, `fs` |
| `src/gis/lines-pass.ts:75` | render async | `gis lines` | `$` |
| `src/jwst.ts:107` | render async | — | — |
| `src/jwst.ts:108` | render async | — | — |
| `src/jwst.ts:109` | render async | — | — |
| `src/launch/flood-renderer.ts:71` | render async | `pad: floodlit land` | `vs`, `fs` |
| `src/launch/fx-renderer.ts:150` | compute async | — | — |
| `src/launch/fx-renderer.ts:157` | render async | `launch effects` | `vs`, `fs` |
| `src/layer-depth.ts:35` | compute async | `layer depth: box` | `mergeBox` |
| `src/layer-depth.ts:36` | compute async | `layer depth: log` | `mergeLog` |
| `src/mipgen.ts:39` | render async | `mips` | — |
| `src/noise3d.ts:359` | render async | — | `vs`, `fs` |
| `src/noise3d.ts:365` | compute async | — | — |
| `src/noise3d.ts:369` | compute async | — | — |
| `src/renderer.ts:2052` | compute async | — | `main` |
| `src/renderer.ts:2059` | compute async | — | `lut` |
| `src/renderer.ts:2091` | compute async | `trace env general` | `env` |
| `src/renderer.ts:2255` | render async | — | `vs`, `fs` |
| `src/renderer.ts:2263` | compute async | — | — |
| `src/renderer.ts:2301` | compute async | — | — |
| `src/renderer.ts:8448` | compute async | — | `ep` |
| `src/renderer.ts:9481` | compute async | `earth water: tiles` | — |
| `src/renderer.ts:14317` | compute async | `cloudShadow` | `cloudShadow` |
| `src/renderer.ts:14400` | compute async | `cloudLightVolume` | `cloudLightVolume` |
| `src/renderer.ts:14483` | compute async | `skyAmbient` | `skyAmbient` |
| `src/renderer.ts:17990` | compute async | `precision probe` | `probe` |
| `src/scanner/pass.ts:261` | compute async | `scanner` | `scan` |
| `src/sea/fft-gpu.ts:131` | compute | — | — |
| `src/sea/near-sea.ts:580` | compute async | — | — |
| `src/sea/under-wave.ts:267` | render async | — | `vs`, `fs` |
| `src/ship.ts:1175` | render async | — | `deckVs`, `fs` |
| `src/ship.ts:1216` | render async | `ship: Space Shuttle, television` | `tvVs`, `tvFs` |
| `src/ship.ts:1225` | render async | `ship: television` | `tvSkyVs`, `tvSkyFs` |
| `src/ship.ts:1446` | compute | — | `vs` |
| `src/ship.ts:1488` | render async | — | — |
| `src/ship.ts:1495` | render async | `ship: Shuttle head-up displays` | — |
| `src/ship.ts:1507` | render | — | `fs` |
| `src/ship.ts:1520` | render | — | `fs` |
| `src/ship.ts:1530` | render | — | `mirrorVs`, `fs` |
| `src/ship.ts:1538` | render | — | `shadowVs` |
| `src/ship.ts:1554` | render | — | `plumeVs`, `plumeFs` |
| `src/ship.ts:1566` | render | — | `glowVs`, `glowFs` |
| `src/ship.ts:1573` | render | — | `sheathVs`, `sheathFs` |
| `src/ship.ts:1582` | render | — | `trailVs`, `trailFs` |
| `src/ship.ts:1602` | render | — | `lampVs`, `lampFs` |
| `src/ship.ts:1621` | render | — | `distVs`, `distFs` |
| `src/ship.ts:1628` | render | — | `hullDepthVs`, `hullDepthFs` |
| `src/ship.ts:1639` | render | — | `fsCabin` |
| `src/ship.ts:1647` | render | — | `ctlVs`, `fsCabin` |
| `src/ship.ts:1655` | render | — | `fsCabinGlass` |
| `src/ship.ts:1675` | render | — | — |
| `src/ship.ts:1677` | render | — | `depthVs`, `ownMaskFs` |
| `src/ship.ts:1684` | render | — | `depthVs`, `hullDepthFs` |
| `src/ship.ts:1692` | render | `ship: the frame before` | `compVs`, `compFs` |
| `src/ship.ts:1721` | render async | — | `motionVs`, `motionFs` |
| `src/ship.ts:1728` | compute async | — | `composeColor` |
| `src/ship.ts:1729` | compute async | — | `composeSurface` |
| `src/ship.ts:1834` | render async | — | `depthCutVs`, `depthCutFs` |
| `src/ship.ts:1842` | render async | — | `shadowCutVs`, `shadowCutFs` |
| `src/ship.ts:1849` | render async | — | `motionCutVs`, `motionCutFs` |
| `src/ship.ts:3315` | render async | `ship: shadow on the sea` | `seaShadowVs`, `seaShadowFs` |
| `src/shuttle/cctv-view.ts:92` | render async | `shuttle: television screen` | `screenVs`, `screenFs` |
| `src/shuttle/xenon-renderer.ts:72` | render async | — | `vs`, `fs` |
| `src/sky.ts:138` | compute | — | `decode` |
| `src/sky.ts:139` | compute | `sky (lightened)` | `down` |
| `src/soho/renderer.ts:135` | render async | — | — |
| `src/soho/renderer.ts:136` | render async | — | — |
| `src/soho/renderer.ts:137` | render async | `soho` | — |
| `src/soho/renderer.ts:385` | compute | `soho: depth` | `main` |
| `src/station.ts:96` | render | — | — |
| `src/station.ts:97` | render | — | — |
| `src/station.ts:98` | render | — | — |
| `src/station.ts:186` | render async | `station: television` | `tvVs`, `tvFs` |
| `src/studio/accumulate.ts:96` | compute | `studio accumulate` | `add` |
| `src/studio/accumulate.ts:97` | compute | `studio accumulate: resolve` | `resolve` |
| `src/system/bc-encode.ts:188` | compute async | — | `f` |
| `src/system/body-raster.ts:385` | render async | — | `bodyVs`, `bodyFs` |
| `src/system/body-raster.ts:398` | compute async | — | `bodyHeights` |
| `src/system/body-raster.ts:401` | render async | — | `bodyCloudVs`, `bodyCloudFs` |
| `src/system/body-raster.ts:415` | render async | — | `bodySunVs` |
| `src/system/day-clouds.ts:153` | render async | — | `vs`, `entry` |
| `src/system/earth-horizons.ts:405` | compute async | `earth horizons staging` | `bake` |
| `src/system/earth-maps.ts:307` | render async | `the Earth` | `vs`, `entry` |
| `src/system/earth-shore.ts:245` | compute async | — | — |
| `src/system/earth-shore.ts:272` | compute async | `earth shore bake` | — |
| `src/system/earth-tiles.ts:1362` | render async | `imagery mips` | `vs`, `fs` |
| `src/system/earth-tiles.ts:1737` | compute async | — | `main` |
| `src/system/earth-tiles.ts:1738` | compute async | `bc7 study: a layer` | `main` |
| `src/system/giant-tile.ts:244` | compute async | `giant tile` | `e` |
| `src/system/gtao.ts:118` | compute async | — | `gtao` |
| `src/system/hd-maps.ts:305` | render async | — | `vs`, `entry` |
| `src/system/horizon-maps.ts:634` | compute async | `horizon bake` | `bake` |
| `src/system/horizon-maps.ts:635` | compute async | `horizon mips` | `mip` |
| `src/system/lite-tiles.ts:206` | compute async | `ground` | — |
| `src/system/scenery-raster.ts:1676` | compute async | — | `cull` |
| `src/system/scenery-raster.ts:1679` | compute async | — | `clampDraws` |
| `src/system/scenery-raster.ts:1682` | compute async | — | `cullBoxes` |
| `src/system/scenery-raster.ts:1685` | compute async | — | `clampBoxes` |
| `src/system/scenery-raster.ts:1689` | render async | — | `proxyVs`, `proxyFs` |
| `src/system/scenery-raster.ts:1714` | render async | — | `boxVs`, `boxFs` |
| `src/system/scenery-raster.ts:1727` | render async | — | `boxMarkVs`, `bridgeMarkFs` |
| `src/system/scenery-raster.ts:1740` | render async | — | `boxSolidVs`, `meshFs` |
| `src/system/scenery-raster.ts:1754` | render async | — | `meshVs`, `meshFs` |
| `src/system/scenery-raster.ts:1770` | render async | — | `shadowVs`, `shadowFs` |
| `src/system/scenery-raster.ts:1785` | render async | — | `boxShadowVs` |
| `src/system/scenery-raster.ts:1793` | render async | `envelope bench cull` | `meshShadowVs` |
| `src/system/scenery-raster.ts:1853` | compute async | — | `benchCull` |
| `src/system/scenery-raster.ts:1857` | render async | — | `benchVs`, `meshFs` |
| `src/system/scenery-raster.ts:1868` | render async | — | `benchShadowVs` |
| `src/system/scenery-raster.ts:1874` | render async | `envelope bench` | `benchQuadVs`, `meshFs` |
| `src/system/scenery-raster.ts:1989` | compute async | — | `farCull` |
| `src/system/scenery-raster.ts:1993` | render async | — | `farVs`, `farFs` |
| `src/system/scenery-raster.ts:2000` | render async | — | `farQuadVs`, `farFs` |
| `src/system/scenery-raster.ts:2007` | render async | — | `farShadowVs` |
| `src/system/scenery-raster.ts:2193` | render async | — | `nearCellShadowVs` |
| `src/system/scenery-raster.ts:2199` | render async | `far lamps draw` | `nearCellVs`, `meshFs` |
| `src/system/scenery-raster.ts:2336` | render async | — | `farLampVs`, `farFs` |
| `src/system/scenery-raster.ts:2343` | compute async | — | `farLampCull` |
| `src/system/scenery-raster.ts:2347` | render async | — | `farCarVs`, `farFs` |
| `src/system/scenery-raster.ts:2354` | compute async | — | `farCarCull` |
| `src/system/stage0.ts:356` | compute async | `stage 0` | `stage0` |
| `src/system/stage0.ts:361` | compute async | `stage 0 over` | `stage0Over` |
| `src/system/terrain-cache.ts:300` | compute async | — | `main` |
| `src/system/terrain-cache.ts:301` | compute async | — | — |
| `src/system/terrain-raster.ts:966` | render async | — | `terrainSunVs` |
| `src/system/terrain-raster.ts:997` | render async | — | `terrainVs` |
| `src/system/terrain-raster.ts:1030` | render async | — | `farVs`, `farFs` |
| `src/system/terrain-raster.ts:1163` | render async | — | `screenVs`, `inspectFs` |
| `src/system/terrain-raster.ts:1185` | render async | `sea surface` | `seaVs`, `seaFs` |
| `src/system/terrain-raster.ts:1193` | compute async | `sea surface resolve` | `seaResolve` |
| `src/system/terrain-raster.ts:1708` | render async | `eots thermal ground` | `thermalVs`, `thermalFs` |
| `src/system/terrain-raster.ts:1786` | compute async | `stage 0 wire prep` | `wirePrep` |
| `src/system/terrain-raster.ts:1791` | render async | `stage 0 wire` | `wireVs`, `wireFs` |
| `src/system/terrain-zoom.ts:284` | render async | `terrain zoom grid` | `terrainVs`, `ringFs` |
| `src/system/terrain-zoom.ts:292` | render async | `terrain zoom shadow` | `terrainSunVs` |
| `src/system/thermal-view.ts:295` | render async | `eots target mesh` | `meshVs`, `meshFs` |
| `src/system/thermal-view.ts:319` | render async | `eots hot spots` | `hotVs`, `hotFs` |
| `src/system/thermal-view.ts:355` | render async | `eots composite` | `fullVs`, `compositeFs` |
| `src/system/thermal-view.ts:684` | render async | `eots inset` | `fullVs`, `insetFs` |
| `src/system/tree-feet.ts:304` | compute async | `trees` | — |
| `src/system/warp-grid.ts:133` | compute async | — | — |
| `src/telescope/deep-sky-pass.ts:480` | render async | — | `vsDeepSky`, `fsDeepSky` |
| `src/traffic/light-renderer.ts:40` | render async | — | `vs`, `fs` |
| `src/ui/map3d/gpu.ts:123` | render async | — | `vs`, `fs` |
| `src/vegetation/tree-impostors.ts:342` | render async | `tree impostor bake` | `vs`, `fs` |
| `src/vegetation/tree-impostors.ts:359` | compute async | `tree impostor down` | `down` |
| `src/vegetation/tree-impostors.ts:470` | render async | `tree canopy bake` | `vsTop`, `fs` |
| `src/vegetation/tree-near.ts:334` | render async | `near tree geometry` | `nearTreeVs`, `nearTreeFs` |
| `src/vegetation/tree-near.ts:342` | render async | `near tree shadow` | `nearTreeShadowVs`, `nearTreeShadowFs` |
| `src/vegetation/tree-near.ts:350` | render async | `near tree cut proxy` | `nearProxyVs`, `nearProxyFs` |
| `src/world/lighthouses/beam-renderer.ts:36` | render async | `lighthouse beams` | `vs`, `fs` |
| `src/world/lighthouses/glint-renderer.ts:37` | render async | `lighthouse glints` | `vs`, `fs` |
| `src/world/shore-lights/renderer.ts:47` | compute async | — | — |
| `src/world/shore-lights/renderer.ts:51` | render async | `shore lights` | `vs`, `fs` |

</details>

#### A.2 Programmes WGSL et points d'entrée

| source | lignes | points d'entrée |
|---|---:|---|
| `src/shaders/trace.wgsl` | 21020 | 17 entrées : cloudLightVolume, aerial, lut, main, shadeMark, shadeLiteFinish, shadeWaterFinish, shadeLiteLight, shadeLite, skyFill, shadeWater, clouds, skyAmbient, cloudShadow, env, probe, shadeStars |
| `src/shaders/ship.wgsl` | 3975 | 48 entrées : envCopy, envDown, envGGX, envSH, ctlVs, depthVs, depthCutVs, depthCutFs, shadowCutVs, shadowCutFs, vs, deckVs, mirrorVs, shadowVs, seaShadowVs, seaShadowFs, fs, hullDepthVs, hullDepthFs, ownMaskFs, plumeVs, plumeFs, glowVs, glowFs, distVs, distFs, sheathVs, sheathFs, trailVs, trailFs, lampVs, lampFs, compVs, compFs, fsCabin, fsCabinGlass, fsHud, tvVs, tvFs, tvSkyVs, tvSkyFs, fsJetGlass, motionVs, motionCutVs, motionCutFs, motionFs, composeColor, composeSurface |
| `src/shaders/post.wgsl` | 1511 | 18 entrées : gatherH, atrous, beamH, beamV, polgrid, resolve, down, downShip, dof, flareMeter, up, meter, stars, motionBlur, temporal, occlusion, cloudTemporal, taau |
| `src/system/scenery-raster.ts:247` | 1317 | 31 entrées : cull, cullBoxes, clampBoxes, shadowVs, shadowFs, proxyVs, proxyFs, boxVs, boxFs, bridgeMarkFs, boxMarkVs, boxShadowVs, meshShadowVs, meshVs, meshFs, boxSolidVs, benchCull, benchQuadVs, benchVs, benchShadowVs, farCull, farVs, farQuadVs, farFs, farLampCull, farLampVs, farCarCull, farCarVs, nearCellVs, nearCellShadowVs, farShadowVs |
| `src/shaders/launch-fx.wgsl` | 1086 | 16 entrées : noiseMain, splatVs, splatFs, resolveMain, lightMain, marchMain, historyMain, farMain, litVs, seaVs, seaFs, compVs, compFs, edgeFs, sparkVs, sparkFs |
| `src/shaders/display.wgsl` | 991 | vs (v), fs (f) |
| `src/shaders/edmunds-forest.wgsl` | 876 | 15 entrées : vsSun, fsSun, vsMeshSun, vsGroundSh, fsGroundSh, vs, fs, vsFar, fsFar, vsPart, fsPart, fsPartMotion, vsBird, fsBird, fsBirdMotion |
| `src/shaders/scanner.wgsl` | 854 | scan (c) |
| `src/shaders/character.wgsl` | 717 | 22 entrées : avatarVs, shadowVs, fs, screenVs, groundShadow, skinVs, skinShadowVs, skinFs, grassLight, grassTrample, grassBlades, grassClamp, grassVs, grassFs, stonesGrow, stonesClamp, stoneVs, stoneFs, coverGrow, coverClamp, coverVs, coverFs |
| `src/shaders/map.wgsl` | 630 | bodyVs (v), bodyFs (f), skyVs (v), skyFs (f), bodyDepthFs (f), lineVs (v), lineFs (f), planiVs (v), planiFs (f), markVs (v), markFs (f) |
| `src/system/terrain-raster.ts:194` | 500 | terrainVs (v), terrainSunVs (v), terrainFs (f), thermalVs (v), thermalFs (f), ringFs (f), farVs (v), farFs (f), wirePrep (c), wireVs (v), wireFs (f), screenVs (v), inspectFs (f) |
| `src/shaders/soho.wgsl` | 492 | vs (v), shadowVs (v), fs (f), compVs (v), compFs (f) |
| `src/shaders/near-sea.wgsl` | 425 | sceneIn (c), sceneSmall (c), sceneOutMain (c), beachIn (c), skyIn (c) |
| `src/shaders/forest.wgsl` | 422 |  |
| `src/shaders/stage0.wgsl` | 409 | stage0 (c), stage0Over (c) |
| `src/shaders/edmunds-clouds.wgsl` | 408 | marchCs (c), skyCs (c), compVs (v), compFs (f) |
| `src/shaders/deep-sky.wgsl` | 342 | vsDeepSky (v), fsDeepSky (f) |
| `src/shaders/jwst.wgsl` | 326 | vs (v), shadowVs (v), fs (f), compVs (v), compFs (f) |
| `src/shaders/gis-drape.wgsl` | 300 | vs (v), fs (f) |
| `src/shaders/under-wave.wgsl` | 291 | vs (v), speckVs (v), speckFs (f), waterFs (f), fs (f) |
| `src/shaders/shore-lights.wgsl` | 281 | clear (c), gather (c), tell (c), keep (c), half1 (c), half2 (c), half3 (c), half4 (c), half5 (c), half6 (c), vs (v), fs (f) |
| `src/shaders/overlay.wgsl` | 279 | vsLine (v), fsLine (f), vsLineD (v), fsLineD (f), vsFull (v), fsComposite (f), fsMagVol (f), fsMagComp (f) |
| `src/shaders/station.wgsl` | 259 | vs (v), shadowVs (v), fs (f), tvVs (v), tvFs (f), compVs (v), compFs (f) |
| `src/shaders/seafft.wgsl` | 232 | rowsSpec (c), colsAssemble (c), mip (c), foamWorld (c) |
| `src/shaders/gis-lines.wgsl` | 228 | segVs (v), segFs (f), veilVs (v), veilFs (f), photoVs (v), photoFs (f) |
| `src/vegetation/tree-near.ts:37` | 188 | nearTreeVs (v), nearTreeFs (f), nearTreeShadowVs (v), nearTreeShadowFs (f), nearProxyVs (v), nearProxyFs (f) |
| `src/shaders/craft-beams.wgsl` | 181 | vs (v), fs (f) |
| `src/system/giant-tile.ts:45` | 175 | seed (c) |
| `src/shaders/horizon.wgsl` | 172 | bake (c), mip (c) |
| `src/shaders/runway-flood.wgsl` | 171 | vs (v), fs (f) |
| `src/system/earth-swell.ts:111` | 164 | swellInit (c), swellFinish (c) |
| `src/system/bc-encode.ts:13` | 163 | bc7 (c), bc5 (c) |
| `src/shaders/rotor-wash.wgsl` | 149 |  |
| `src/shaders/endurance.wgsl` | 145 | vs (v), fs (f), compVs (v), compFs (f) |
| `src/system/terrain-raster.ts:59` | 131 | seaVs (v), seaFs (f), seaResolve (c) |
| `src/shaders/lighthouse-beams.wgsl` | 128 | vs (v), fs (f) |
| `src/noise3d.ts:135` | 123 | sculptGiant (c) |
| `src/system/lite-tiles.ts:30` | 117 | sort (c), lowLaunch (c), settle (c), launches (c) |
| `src/system/tree-feet.ts:147` | 115 | feet (c), blocks (c) |
| `src/shaders/lighthouse-glints.wgsl` | 113 | vs (v), fs (f) |
| `src/crew/sys3d/gpu.ts:9` | 101 | vl (v), fl (f), vd (v), fd (f) |
| `src/system/body-raster.ts:106` | 100 | bodyHeights (c), bodyVs (v), bodySunVs (v), bodyCloudVs (v), bodyCloudFs (f), bodyFs (f) |
| `src/noise3d.ts:27` | 91 | sculpt (c) |
| `src/system/earth-horizons.ts:83` | 76 | bake (c) |
| `src/shaders/pad-flood.wgsl` | 75 | vs (v), fs (f) |
| `src/system/day-clouds.ts:58` | 74 | vs (v), cover (f), down (f) |
| `src/shaders/mask.wgsl` | 73 | cell (c), main (c) |
| `src/shaders/cctv.wgsl` | 72 | screenVs (v), screenFs (f) |
| `src/noise3d.ts:261` | 71 | vs (v), fs (f) |
| `src/vegetation/tree-impostors.ts:60` | 69 | vs (v), vsTop (v), fs (f) |
| `src/system/gtao.ts:34` | 67 | gtao (c) |
| `src/system/earth-shore.ts:100` | 64 | seeds (c), flood (c), finish (c) |
| `src/system/earth-maps.ts:205` | 59 | vs (v), face (f), lights (f), elev (f), downSrgb (f), downLin (f), downLights (f) |
| `src/studio/accumulate.ts:8` | 58 | add (c), resolve (c) |
| `src/system/thermal-view.ts:157` | 55 | fullVs (v), compositeFs (f) |
| `src/shaders/layer-depth.wgsl` | 54 | mergeBox (c), mergeLog (c) |
| `src/system/hd-maps.ts:122` | 52 | vs (v), copy (f), fromSeas (f), fromDem (f), fromHeight (f), downSrgb (f), downLin (f), downDem (f) |
| `src/shaders/sky.wgsl` | 40 | decode (c), down (c) |
| `src/crew/draw/earth.ts:45` | 38 | vs (v), fs (f) |
| `src/frame-probes.ts:14` | 36 | main (c) |
| `src/shaders/traffic-lights.wgsl` | 36 | vs (v), fs (f) |
| `src/system/terrain-cache.ts:125` | 36 | main (c) |
| `src/system/thermal-view.ts:87` | 26 | hotVs (v), hotFs (f) |
| `src/system/warp-grid.ts:85` | 25 | main (c) |
| `src/system/screen-tiles.ts:26` | 24 | sort (c), launch (c) |
| `src/shaders/mips.wgsl` | 23 | vs (v), fs (f) |
| `src/system/thermal-view.ts:114` | 21 | meshVs (v), meshFs (f) |
| `src/system/earth-tiles.ts:467` | 18 | vs (v), fs (f) |
| `src/system/thermal-view.ts:138` | 18 | fullVs (v), insetFs (f) |
| `src/vegetation/tree-impostors.ts:130` | 16 | down (c) |
| `src/soho/renderer.ts:17` | 14 | main (c) |
| `src/system/earth-tiles.ts:1720` | 14 | main (c) |
| `src/renderer.ts:9509` | 10 | main (c) |
| `src/system/terrain-cache.ts:165` | 9 | main (c) |
| `src/system/earth-tiles.ts:1710` | 8 | main (c) |

#### A.3 Libellés du profileur GPU (`gpuprof.ts`)

| libellé | posé à | fois |
|---|---|---:|
| `character solar shadow` | `src/character-renderer.ts:943` | 1 |
| `character shadow on traced terrain` | `src/character-renderer.ts:966` | 1 |
| `grass: shade, footprints, blades` | `src/character-renderer.ts:982` | 1 |
| `low cover: clumps` | `src/character-renderer.ts:1008` | 1 |
| `post` | `src/renderer.ts:1673` | 1 |
| `deep sky` | `src/renderer.ts:3427` | 1 |
| `gather` | `src/renderer.ts:3935` | 1 |
| `resolve` | `src/renderer.ts:3952` | 1 |
| `bloom down …` | `src/renderer.ts:3975` | 1 |
| `bloom up …` | `src/renderer.ts:3999` | 1 |
| `ship probe: trace` | `src/renderer.ts:7023` | 1 |
| `planet probe` | `src/renderer.ts:7087` | 1 |
| `stage 0 over` | `src/renderer.ts:7400` | 1 |
| `scanner` | `src/renderer.ts:7533` | 1 |
| `stage 0` | `src/renderer.ts:7645` | 1 |
| `cockpit mask` | `src/renderer.ts:9004` | 1 |
| `sea fft` | `src/renderer.ts:9053` | 1 |
| `far-field LUT` | `src/renderer.ts:9069` | 1 |
| `terrain surface cache` | `src/renderer.ts:9116` | 1 |
| `earth horizons` | `src/renderer.ts:9132` | 1 |
| `earth shore` | `src/renderer.ts:9144` | 1 |
| `aerial perspective` | `src/renderer.ts:9194` | 1 |
| `clouds (half)` | `src/renderer.ts:9229` | 1 |
| `sky (waiting)` | `src/renderer.ts:9253` | 1 |
| `trace (discs)` | `src/renderer.ts:9319` | 1 |
| `stars (raster)` | `src/renderer.ts:9327` | 1 |
| `earth raster: left pixels` | `src/renderer.ts:9342` | 1 |
| `earth water: tiles` | `src/renderer.ts:9443` | 1 |
| `body lite (raster)` | `src/renderer.ts:9540` | 1 |
| `earth lite: tiles` | `src/renderer.ts:9572` | 1 |
| `earth lite: under the near sea` | `src/renderer.ts:9583` | 1 |
| `earth lite: tiles left` | `src/renderer.ts:9591` | 1 |
| `earth lite (raster)` | `src/renderer.ts:9596` | 1 |
| `earth lite: light` | `src/renderer.ts:9610` | 1 |
| `earth lite: finishing` | `src/renderer.ts:9628` | 1 |
| `earth water (raster)` | `src/renderer.ts:9642` | 1 |
| `earth water open (raster)` | `src/renderer.ts:9663` | 1 |
| `earth water: finishing` | `src/renderer.ts:9674` | 1 |
| `beam` | `src/renderer.ts:9732` | 1 |
| `temporal` | `src/renderer.ts:10339` | 2 |
| `taau` | `src/renderer.ts:10516` | 1 |
| `stars` | `src/renderer.ts:10558` | 1 |
| `motion blur` | `src/renderer.ts:10678` | 1 |
| `occlusion depth` | `src/renderer.ts:10711` | 1 |
| `denoise` | `src/renderer.ts:10743` | 1 |
| `polarization` | `src/renderer.ts:10899` | 1 |
| `shore lights gathered` | `src/renderer.ts:11016` | 1 |
| `shore lights` | `src/renderer.ts:11017` | 1 |
| `traffic lamps` | `src/renderer.ts:11036` | 1 |
| `lighthouse lamps` | `src/renderer.ts:11068` | 1 |
| `lighthouse glints` | `src/renderer.ts:11090` | 1 |
| `lighthouse beams` | `src/renderer.ts:11110` | 1 |
| `depth of field` | `src/renderer.ts:11137` | 1 |
| `lens flare meter` | `src/renderer.ts:11147` | 1 |
| `light meter` | `src/renderer.ts:11173` | 1 |
| `display` | `src/renderer.ts:13748` | 2 |
| `clouds' shadow map` | `src/renderer.ts:14350` | 1 |
| `clouds' light volume` | `src/renderer.ts:14432` | 1 |
| `sky ambient` | `src/renderer.ts:14515` | 1 |
| `terrain zoom grid` | `src/renderer.ts:15577` | 1 |
| `clouds' history` | `src/renderer.ts:15826` | 1 |
| `body raster heights` | `src/renderer.ts:16576` | 1 |
| `trees' feet` | `src/renderer.ts:16894` | 1 |
| `scenery raster cull` | `src/renderer.ts:16903` | 1 |
| `ground occlusion` | `src/renderer.ts:16970` | 1 |
| `trees' shadow map` | `src/renderer.ts:16975` | 1 |
| `horizon bake` | `src/renderer.ts:17284` | 1 |
| `gis drape` | `src/renderer.ts:17488` | 1 |
| `gis lines` | `src/renderer.ts:17505` | 1 |
| `ship: shadow on the sea` | `src/ship.ts:3349` | 1 |
| `ship probe: mips` | `src/ship.ts:3368` | 1 |
| `ship probe: GGX` | `src/ship.ts:3380` | 1 |
| `ship probe: SH` | `src/ship.ts:3387` | 1 |
| `ship: shadow map` | `src/ship.ts:4713` | 1 |
| `ship: shading (MSAA)` | `src/ship.ts:4743` | 1 |
| `ship: own mask` | `src/ship.ts:5048` | 1 |
| `ship: hull distance` | `src/ship.ts:5088` | 1 |
| `ship: thrusters and plasma` | `src/ship.ts:5114` | 1 |
| `ship: motion` | `src/ship.ts:5265` | 1 |
| `ship: into the scene` | `src/ship.ts:5335` | 1 |
| `studio accumulate` | `src/studio/accumulate.ts:146` | 1 |
| `studio accumulate: resolve` | `src/studio/accumulate.ts:167` | 1 |
| `terrain raster visibility` | `src/system/terrain-raster.ts:1494` | 1 |
| `body raster visibility` | `src/system/terrain-raster.ts:1567` | 1 |
| `stage 0 wire prep` | `src/system/terrain-raster.ts:1954` | 1 |
| `stage 0 wire` | `src/system/terrain-raster.ts:1965` | 1 |
| `terrain from the Sun` | `src/system/terrain-raster.ts:2042` | 1 |
| `body from the Sun` | `src/system/terrain-raster.ts:2116` | 1 |
| `terrain raster inspector` | `src/system/terrain-raster.ts:2169` | 1 |

Libellés dynamiques (calculés à l'exécution) :

- `src/gpuprof.ts:99` — `label`
- `src/launch/fx-renderer.ts:386` — `name`
- `src/renderer.ts:7460` — `label`
- `src/renderer.ts:7653` — `label`
- `src/renderer.ts:9311` — `label`
- `src/renderer.ts:9399` — `label`
- `src/renderer.ts:9400` — `label`
- `src/renderer.ts:10915` — `label`
- `src/renderer.ts:11656` — `name`
- `src/renderer.ts:11684` — `name`
- `src/renderer.ts:11724` — `name`
- `src/renderer.ts:11798` — `name`
- `src/renderer.ts:11880` — `name`
- `src/renderer.ts:14875` — `label`
- `src/renderer.ts:15738` — `label`
- `src/renderer.ts:16582` — `label`
- `src/renderer.ts:16627` — `label`
- `src/renderer.ts:16934` — `label`
- `src/renderer.ts:17001` — `label`
- `src/renderer.ts:18140` — `label`
- `src/renderer.ts:18150` — `label`
- `src/sea/near-sea.ts:891` — `label`
- `src/ship.ts:1400` — `label`

#### A.3b Passes jamais chronométrées (ni libellé du profileur, ni horodatage transmis)

Leur coût n'apparaît que dans l'intervalle de complétion de la frame (ou d'une soumission séparée).

| passe (libellé GPU) | site |
|---|---|
| edmunds camp: shadow map | `src/camp.ts:705` |
| edmunds camp | `src/camp.ts:737` |
| render pass | `src/chartoverlay.ts:158` |
| render pass | `src/chartoverlay.ts:174` |
| render pass | `src/chartoverlay.ts:250` |
| render pass | `src/chartoverlay.ts:264` |
| render pass | `src/crew/draw/earth.ts:199` |
| render pass | `src/crew/sys3d/gpu.ts:255` |
| edmunds clouds: sea mirror | `src/edmunds-clouds.ts:158` |
| edmunds clouds march | `src/edmunds-clouds.ts:235` |
| render pass | `src/edmunds-clouds.ts:255` |
| render pass | `src/edmunds-forest.ts:495` |
| edmunds forest shadow map | `src/edmunds-forest.ts:898` |
| render pass | `src/edmunds-forest.ts:942` |
| render pass | `src/edmunds-forest.ts:1021` |
| render pass | `src/edmunds-forest.ts:1075` |
| edmunds props | `src/edmunds-props.ts:1197` |
| endurance | `src/endurance.ts:342` |
| endurance composite | `src/endurance.ts:369` |
| sharpness probe | `src/frame-probes.ts:132` |
| jwst: shadow map | `src/jwst.ts:241` |
| jwst | `src/jwst.ts:273` |
| layer depth: box | `src/layer-depth.ts:94` |
| layer depth: log | `src/layer-depth.ts:122` |
| render pass | `src/meshbox.ts:192` |
| render pass | `src/mipgen.ts:90` |
| render pass | `src/noise3d.ts:389` |
| weather formations | `src/noise3d.ts:400` |
| giant cloud formations | `src/noise3d.ts:405` |
| render pass | `src/renderer.ts:6600` |
| compute pass | `src/renderer.ts:10605` |
| compute pass | `src/renderer.ts:18010` |
| compute pass | `src/sea/fft-gpu.ts:279` |
| compute pass | `src/sea/fft-gpu.ts:283` |
| render pass | `src/ship.ts:5219` |
| render pass | `src/ship.ts:5232` |
| render pass | `src/ship.ts:5305` |
| shuttle: television | `src/shuttle/cctv-view.ts:167` |
| shuttle: television screen | `src/shuttle/cctv-view.ts:199` |
| compute pass | `src/sky.ts:195` |
| soho: shadow map | `src/soho/renderer.ts:318` |
| soho | `src/soho/renderer.ts:355` |
| soho: depth | `src/soho/renderer.ts:400` |
| station: shadow map | `src/station.ts:274` |
| station | `src/station.ts:306` |
| compute pass | `src/system/bc-encode.ts:224` |
| render pass | `src/system/day-clouds.ts:208` |
| render pass | `src/system/earth-maps.ts:330` |
| compute pass | `src/system/earth-tiles.ts:1763` |
| compute pass | `src/system/earth-tiles.ts:1794` |
| imagery mips | `src/system/earth-tiles.ts:4458` |
| render pass | `src/system/hd-maps.ts:326` |
| horizon mips | `src/system/horizon-maps.ts:783` |
| compute pass | `src/system/lite-tiles.ts:317` |
| render pass | `src/system/scenery-raster.ts:2825` |
| terrain cache fade | `src/system/terrain-cache.ts:482` |
| compute pass | `src/system/terrain-raster.ts:1319` |
| eots thermal | `src/system/thermal-view.ts:476` |
| eots inset | `src/system/thermal-view.ts:712` |
| warp grid | `src/system/warp-grid.ts:164` |
| render pass | `src/ui/map3d/gpu.ts:510` |
| tree impostor down | `src/vegetation/tree-impostors.ts:374` |
| render pass | `src/vegetation/tree-impostors.ts:407` |
| render pass | `src/vegetation/tree-impostors.ts:546` |

#### A.4 Noyaux du traceur : taille inlinée par profil (`scripts/wgsl-inline-size.ts`)

| profil | noyaux (lignes inlinées, en milliers) | total |
|---|---|---:|
| `earth-raster` | shadeMark 0.2 · shadeLite 9.9 · shadeLiteFinish 1.2 · shadeLiteBare 4.0 · shadeLiteUnder 1.0 · shadeLiteLight 2.1 · shadeLiteLightBare 2.0 · shadeWater 4.2 · shadeWaterOpen 3.1 · shadeWaterFinish 1.5 · shadeStars 2.5 · clouds 3.8 · skyFill 0.8 · main 11.6 · env 21.7 · aerial 0.7 | 70k |
| `earth-raster-wx` | shadeMark 0.2 · shadeLite 9.9 · shadeLiteFinish 1.2 · shadeLiteBare 4.0 · shadeLiteUnder 1.0 · shadeLiteLight 2.1 · shadeLiteLightBare 2.0 · shadeWater 4.2 · shadeWaterOpen 3.1 · shadeWaterFinish 1.5 · shadeStars 2.5 · clouds 3.8 · skyFill 0.8 · main 11.6 · env 21.7 · aerial 0.7 | 70k |
| `earth-orbit` | main 30.6 · env 18.9 · aerial 0.7 | 50k |
| `earth-trace` | main 47.5 · env 23.6 · aerial 0.7 | 72k |
| `earth-photo` | main 49.2 | 49k |
| `game-space` | main 29.5 · env 39.7 · aerial 0.7 | 70k |
| `moon` | main 37.4 · env 39.7 · aerial 0.7 · shadeLite 16.1 | 94k |
| `moon-ground` | main 32.3 · env 46.6 · aerial 0.7 · shadeLite 18.3 | 98k |
| `gargantua-worlds` | main 53.8 · env 39.7 · aerial 0.7 · shadeLite 30.1 | 124k |
| `moons` | main 38.0 · env 39.7 · aerial 0.7 · shadeLite 16.3 | 95k |
| `mars` | main 41.6 · env 39.7 · aerial 0.7 · shadeLite 17.6 | 100k |
| `titan` | main 43.2 · env 39.7 · aerial 0.7 · shadeLite 21.3 | 105k |
| `venus` | main 43.3 · env 39.7 · aerial 0.7 · shadeLite 21.9 | 106k |
| `earth-only` | main 31.9 · env 45.0 · aerial 0.7 | 78k |
| `kerr-jet` | main 28.4 · env 27.1 · lut 24.5 | 80k |
| `eclipse` | main 29.7 · env 38.4 · aerial 0.7 | 69k |
| `general` | main 114.0 · env 56.8 · lut 109.4 | 280k |

<!-- pipeline-inventory:end -->

### Boeing du trafic — 27 novembre 2026

E12/E12a utilisent aussi les extérieurs FGAddon B738, B744, B772 et B77W, chargés à la demande
(`assets/traffic/boeing`, `scripts/build-boeing.py`). Même chemin de LOD que les autres appareils.
Les matériaux 150–152 lisent les trois cartes Boeing aux couches 5–7 de `trafficAlbedo` ;
153–155 sont leurs trains, 156–157 les pièces à couleur plate, 158 le vitrage opaque réfléchissant et 159 le chrome. Les cartes des porte-avions commencent
désormais à 8. **Depuis le 1ᵉʳ déc. 2026 (PLAN-GUERRE-AAA W7), un quatrième porte-avions, le Charles de Gaulle** (`assets/carriers/cdg.bin`, 3 387 triangles,
LFS ; `cdg.deck.bin`) : sa carte `cdg-0.jpg` est la 8ᵉ et dernière de `CARRIER_MAPS` (matériau 87, `ship.wgsl`), chargée avec le premier porte-avions
seulement — une couche 2048² mipmappée de plus dans le tableau du trafic (≈ 21 Mio GPU, calculé, non mesuré) ; maillage type 25. `S.tpaint` contient 18 vec4 (six géométries de peinture). Les pièces mobiles Boeing et CRJ sont posées par les arbres rotate/translate/spin FGAddon évalués par `a320/rig.ts`.
Le CRJ articulé (`assets/traffic/crj-fg`) remplace le CRJ statique : matériau 160, carte couche 1 ; 161 pour ses pièces plates.
Les pièces sont séparées par matériau **et indice de gréement** dans les LOD.
Chaque avion reçoit au plus 256 matrices dans `instBuf`, après les enregistrements de livrée ; le record
de livrée porte leur adresse dans flags.x. La table réserve 40 × 256 records de 80 octets ; seules les
matrices des appareils dessinés sont écrites. Les enregistrements de livrée de l’A320 restent dans
son slot articulé et ne remplacent plus l’adresse de ses pièces. Les commandes de volets, spoilers,
inverseurs et N1 sont bornées en vitesse (`trafficAnimation`), partagées entre surfaces et émissions.
Feux et effets utilisent les attaches propres aux quatre maillages (`traffic/boeing.ts`), avec quatre
sorties moteur et quatre effets d’entrée/inverseur pour le 747. Aucun nouveau pipeline. Coût non mesuré.

### Occlusion et repère des traînées — 27 novembre 2026

Dans E12, la passe `ship: thrusters and plasma` dessine désormais la profondeur de **toutes** les
silhouettes opaques présentes (LOD et articulations identiques au dessin) avant les rubans de traînées.
La profondeur de scène n’incorpore l’appareil qu’ensuite (`encodeCompose`) : elle ne pouvait pas, seule,
masquer les traînées derrière le trafic. `hullDepthVs` utilise désormais l’instance et `shipPos`,
y compris quand aucun appareil piloté n’est dessiné. Une profondeur de scène non publiée (0)
n’occulte pas les rubans. La résolution du tampon des effets reste la demi-résolution existante.

Les sources du trafic emploient la rotation Terre → home → entry des maillages, sans reconstruire
un repère radial sphérique incompatible avec WGS84 (`traffic/effect-frame.ts`). Les émissions de volets
suivent la pièce animée du maillage, liée hors ligne (`build-traffic-anchors.ts`).
Preuve GPU : `traffic-trails`, témoin 156 pixels, masqué 0, demi-ruban masqué sans fuite ;
source `/tmp/airliner-acceptance.log`, MacBook Pro, 27 novembre. Aucune mesure de coût avant/après.

### Carlingues rapprochées — 27 novembre 2026

Le fragment opaque ignore lui aussi la profondeur de scène 0, non publiée, au lieu de trouer le maillage.
L’import AC3D triangule les contours concaves sans éventail traversant leur contour (`scripts/a320/polygon.py`).
Le vitrage CRJ utilise la même teinte sombre et le même matériau 158 que les Boeing. Aucun nouveau pipeline.

La prépasse depthVs exclut aussi les décals A320 105 : leurs rectangles comportent de l’alpha,
et ne doivent pas empêcher la nacelle opaque de se dessiner derrière leurs zones transparentes.
Le test GPU traffic-trails comprend cette régression de prépasse.

### Dégâts de combat : fumée et flammes — 1ᵉʳ décembre 2026

PLAN-GUERRE-AAA W4. Aucune passe ni pipeline nouveau : la fumée d'un appareil endommagé (le piloté, chaque membre de la flotte, ceux
de la salle) entre dans les traînées existantes (`ship: thrusters and plasma`, `trailVs`/`trailFs`) comme sources de
`contrailsFrame` (`controller/computer.ts`, clés `dm…` et `dw…`, `game/damage.ts smokePoints`) ; un **type de traînée 10** (fumée
noire d'un moteur en feu : `contrails.ts` KIND[10], vie 40 s ; `ship.wgsl trailFs` albédo 0,07, bouffées de 10 m) ; l'aile percée garde
le type 4 (vapeur blanche). Les flammes d'un moteur en feu passent par les reflets des lampes (`renderer.combatGlares`, `damageGlares`
ajouté à `combatGlares` dans `sim.ts`), sauf en vue de spectateur. Vérifié : `check-wgsl` 86/86 ; e2e `war-damage` (kerr-mini) — la
source `dme0` de type 10 et une lueur présentes, captures. **Coût non mesuré** (au plus une poignée de sources et de reflets par
appareil touché).

### Un avion abattu : boule de feu, épave en feu, fumée noire, débris — 2 décembre 2026

PLAN-VIDEOS-PROMO (demande de Sam : « une explosion, des effets, des fumées »). Aucune passe ni pipeline nouveau. Avant, un avion
abattu n'avait que le disque 2D du HUD (`paintBoom`) et une fumée blanche (type 4).

- **Lueurs** (`controller/combat.ts combatGlares`, reflets des lampes `lampVs`/`lampFs`) :
  - sa boule de feu là où il a explosé, plus grande que celle d'un véhicule (×1,8), emportée un instant par sa vitesse, sur 3,5 s ;
  - le feu de l'épave à sa queue pendant la chute, puis 40 s là où elle s'est écrasée.
- **Traînées** (`controller/computer.ts contrailsFrame`, `trailVs`/`trailFs`) :
  - la fumée de l'épave en type 10 (noire), depuis sa queue, et la colonne de l'écrasement en type 10 ;
  - les 2,5 premières secondes, huit sources de débris (types 4 et 10, clés `ax…`) projetées depuis le point d'explosion et emportées
    par sa vitesse.
- **HUD** : le flash plein écran de `paintBoom` est réservé à une explosion qui couvre une bonne part de l'écran (≥ 8 % du petit côté).
- **Chute** : la vitesse limite de l'épave passe de 170 à 120 m/s (`game/combat.ts wreckStep`) ; sa trajectoire s'infléchit là où il
  a explosé.

- **Placement** : la fumée d'un avion de combat (épave, débris, colonne, avion endommagé) passe désormais par la projection du monde
  (`CombatWorld.earthOf`, puis le repère commun `ecefHere`), comme celle des missiles. L'ancien repère est-nord-haut reconstruit à la
  main la plaçait loin de l'épave : au run 7 de `promo-combat` (kerr-mini), 480 segments noirs partaient au rendu, aucun près de
  l'épave. C'est la même erreur que celle des traînées des avions de l'IA, corrigée le 1ᵉʳ décembre.
- **Le budget des traînées** (`contrails.ts view`, `MAX_SEGMENTS` = 4 096 segments) était servi dans l'ordre de naissance des
  traînées : quand les traînées des moteurs (150 s de vie) le remplissaient, une traînée née en dernier n'était jamais dessinée.
  Désormais chaque traînée reçoit d'abord sa part depuis sa tête (budget ÷ nombre de traînées, au moins 16), les plus proches
  d'abord ; le reste va aux parties plus anciennes des plus proches. Unitaire `contrails.test.ts` ; témoin positif : le même test sur
  l'ancien code donne 0 segment de fumée. Dans le combat filmé, le budget n'était pas atteint (~1 400 segments) : la fumée invisible
  venait du placement.

Au plus deux reflets et neuf sources de traînée par avion abattu, sous le plafond existant de 24 reflets. **Coût non mesuré** (un
tri par image sur quelques dizaines de traînées).

### Le H145 — 27 décembre 2026

PLAN-NAVETTE-HELICOPTERES H1 et H2. Aucune passe nouvelle, un programme de plus dans `ship: shading (MSAA)` :
- **« ship: helicopter »** (`ship.ts` `families` « heli ») : `vs` + `fs`, constante `HULL_A320` — les matériaux des avions de ligne (100–114, 127) et **116, un
  rotor qui tourne trop vite pour l'image** (`rotorBlur` de `ship.wgsl` : des secteurs étirés sur l'angle balayé pendant la pose, à leur opacité de pale). Compilé en
  arrière-plan à l'arrivée de son maillage, chargé seulement quand le H145 est piloté ou présent dans la salle.
- **Son maillage** : `assets/h145/h145.bin` (65 729 triangles depuis le 27 déc. 12:00 UTC, ses deux pilotes compris, tirés de dehors seulement ; 56 647 avant, format « A320 » v1, pièces mobiles posées par `src/heli/pose.ts` et `src/a320/rig.ts`), trois couches
  d'albédo et trois de normales en KTX2 (`h145-albedo-*.ktx2`, `h145-normal-*.ktx2`, 4 096²), dans le bind group des avions de ligne.
- **Les disques** du rotor et du Fenestron passent avec les vitres (transparents) ; les pales pleines sont tirées seulement sous 8,4 rad/s environ. L'angle balayé est
  écrit dans le premier enregistrement de pièces (`flags.yz`).
- **Coût** (M1 Max, « Nominal » au départ, 2160×1215, piste d'Edwards, 27 déc. 14:15 UTC, sonde `probes/shuttle-deck-cost` avec `SDC_CRAFT=h145`, quatre passages alternés avec l'A320) :
  une image toutes les **8,1 ms** au siège, **8,6** au tableau de bord, **9,5** de dehors, contre 9,3, 8,9 et 10,2 pour l'A320. Temps GPU de bout en bout, plusieurs images en vol : 53 contre 37 ms,
  46 contre 34, 61 contre 68. Écrans au processeur : 0,8 à 0,9 contre 2,1 à 2,3 ms.

### Le poste du H145 — 27 décembre 2026

PLAN-NAVETTE-HELICOPTERES H4. Aucune passe nouvelle, un programme de plus dans `ship: shading (MSAA)` :
- **« ship: helicopter cockpit »** (`ship.ts` `families` « heli-deck ») : `deckVs` + `fs`, constantes `HULL_JET`, `DECK` et `DECK_HELI` — les matériaux des postes
  (`deckMat` : 120 la planche des panneaux, 125 la même allumée, 124 une couleur unie allumée, 126 un écran, 127 le verre, 130 une couleur unie). Ses légendes
  s'allument la nuit selon l'éclairage de ses instruments (`S.cab.x`, tiré de ses interrupteurs et de son courant). Compilé en arrière-plan à la première vue du poste.
- **Son maillage** : `assets/h145/h145-cockpit.bin` (40 718 triangles, 144 pièces mobiles, 182 commandes, format « A32C », 1 Mo), sa planche
  `h145-cockpit-0.ktx2` (4 096², 5 Mo) — chargés à la première vue du poste. La coque reste tirée autour.
- **Ses six écrans** dans l'atlas des écrans (`src/heli/du/`) : trois de 756×1 024 (page de vol 20 fois par seconde, cartes 10, page appareil 5), l'instrument de
  secours 20, deux navigateurs tactiles 8 ; trois dessinés par image au plus. Le relief des cartes : une grille de 128×128 hauteurs lue dix lignes par image
  (`src/heli/du/relief.ts`), sur le processeur.

### L'EC130 — 27 décembre 2026

PLAN-NAVETTE-HELICOPTERES H8. **Aucune passe, aucun programme nouveau** : ses deux familles (`ec130`, `ec130-deck` de `ship.ts`) prennent les programmes du H145 (`SAME`),
« ship: helicopter » et « ship: helicopter cockpit », compilés une fois pour les deux.
- **Sa coque** : `assets/ec130/ec130.bin` (132 740 triangles, 3,4 Mo ; cabine, sièges et occupants compris), deux couches d'albédo et deux de normales (4 096²). Le pilote, les
  passagers et la planche de bord de ce fichier ne sont tirés que de dehors (`ec130/crew`).
- **Son poste** : `assets/ec130/ec130-cockpit.bin` (0,47 Mo, 131 pièces mobiles, 122 commandes), sa planche `ec130-cockpit-0.ktx2` (4 096², 4,4 Mo). **Sept écrans** dans l'atlas
  (`src/heli/du/ec130.ts`) : VEMD (deux), navigateur, radio, transpondeur, compte-tours, calage ; trois dessinés par image au plus.
- **`rotorBlur`** lit l'appareil dans le quatrième nombre du premier enregistrement (1 : trois pales, l'autre sens, ses bouts orange).
- **Coût** (M1 Max, « Nominal » au départ, 2160×1215, piste d'Edwards, 27 déc. 14:20 UTC, sonde `probes/shuttle-deck-cost` avec `SDC_CRAFT=ec130`, quatre passages alternés avec
  l'A320) : une image toutes les **8,0 ms** au siège, **9,0** au tableau de bord, **9,3** de dehors, contre 9,3, 9,1 et 9,5 pour l'A320. Temps GPU de bout en bout, plusieurs images en vol :
  52 contre 38 ms, 46 contre 25, 57 contre 62. Écrans au processeur : 0,3 contre 2,2 ms. (La mesure à chaud de 10:05 UTC, 59/49, 56/32 et 60/67 ms, est périmée.)

### Les faisceaux de l'appareil sur le monde — 27 décembre 2026

PLAN-NAVETTE-HELICOPTERES H5. **`ship: beams on the world`** (`src/craft-beams.ts`, `src/shaders/craft-beams.wgsl`) : un triangle plein écran, additif sur `hdr`, juste après les
xénons de la navette et avant que l'appareil ne soit tiré dans la scène. Jusqu'à quatre faisceaux (`ship.beams`, relevés de l'image d'avant : phares d'atterrissage, de roulage, projecteur du
H145), portée 420, 190, 55 ou 30 m. L'albédo n'est gardé nulle part : le passage copie `hdr` et lit ce que chaque pixel renvoie à sa clarté contre celle de 12 voisins à la même profondeur, sa teinte gardée à
moitié. Normale par les profondeurs voisines, ombre par une marche de 10 pas vers la lampe dans la profondeur de l'image, brume par 10 pas. Aucun faisceau, ou de jour (`renderer.craftNight` = 0) : ni
passe, ni programme, ni copie. `renderer.beamsOff` : levier de mesure. Depuis le 28 déc. 2026, les faisceaux d'un autre joueur de la salle à moins de 2,5 km y entrent aussi
(`controller/netlamps.ts` → `renderer.netLit`), toujours quatre au plus, les nôtres d'abord ; ses feux sont des lueurs (`glaresNow`), sans passe de plus. Coût non mesuré.

**La peinture de piste renvoie les phares** (27 déc. 2026, au soir) : ses billes de verre (`beads` : 0,225 cd/m²/lx à 1,05° de la lampe, FAA P-620 ; la chute avec l'angle est une estimation), sur
la piste en dur la plus proche (`renderer.beamRunway`, lue dans `P.runways`), à plat, sèche (`1 − wetness`). Les marquages sont ceux du traceur : `trace.wgsl` `runwayPaint`, sortie de `runwayShade` et
prise par `wgslClosure` (`craftBeamsShader`), une seule définition. 12 flottants de plus dans l'uniforme ; ni passe ni cible.

**Les creux renvoient leur couleur** (27 déc. 2026) : `aoBounced(ao, albédo)` (rebonds multiples, Jimenez 2016), sur la lumière diffuse du ciel seule, là où une occlusion sert en jeu : celle cuite des coques, des
cabines et des chaînes de la navette (`ship.wgsl`), celle de l'astronaute (`character.wgsl`). Ni sur `gtao`, éteint par défaut, ni au pied des façades : essayé, aucune différence visible. Ni passe ni cible.

**Ce qui pend sous le H145** : sept petits maillages (`assets/h145/heli-*.bin`, 32 à 1 484 triangles, matériau 92) tirés avec les autres appareils par `renderer.hungShips` ; le câble, un cylindre
d'un mètre étiré, jamais plus fin que 1,8 pixel.

**Un secours au sol et dans la salle** (H7, 27 décembre 2026) : quatre maillages de plus (blessé, naufragé, radeau, plateforme `heli-pad`), par la même liste. Aucune passe, aucun programme de plus.
- `renderer.hungShips` : une ombre portée à moins de 30 m de l'appareil seulement (`HUNG_SHADOW_M`). Avant, le radeau à 130 m étirait la sphère d'ombre de l'appareil jusqu'à lui.
- Les hélicoptères des autres joueurs montrent leur charge, leur câble et leurs flotteurs (`hungOn`, `netShips`), à moins de 2,5 km.
- **Fumigène orange** (`contrails.ts` genre 11, `PUFFS`) : 64 bouffées, un segment chacune, tournées vers l'œil par `trailVs` ; `trailFs` → `smokePuff` : boule rongée par trois bruits, éclairée de son
  côté, fondue dans le sol. Ces sources ne dépendent plus de l'air calculé pour les avions (`airFlight.last`).
- **Souffle d'un rotor sur la mer** (`trace.wgsl seaCraftWake`, `ourWake` : longueur −3 − part) : force nulle à trois diamètres de haut, écume déchirée en anneaux seulement sous une quinzaine de
  mètres, jusqu'à quatre bruits de plus **dans son disque seulement**. La place de l'appareil vient de sa pose, plus du centre de sa sphère d'ombre (une charge sous lui l'abaissait).
  Depuis le 29 décembre, l'échappement et le sillage d'aile du même code sont réservés à une aile en vol (`wing`, de 20 à 45 m/s) : un hélicoptère sur ses flotteurs les recevait,
  en tache claire à bord droit. `ourWake` ne donne plus rien pour un rotor déchargé, un avion arrêté, un drone : la boucle de l'eau ne les lit plus.
- **Bouffées blanches** (genre 12, 29 décembre) : la fumée de la fusée d'un siège éjectable, une boule par point par le même `smokePuff`, au plus une soixantaine
  pendant 14 s. Le ruban d'avant (genre 4), plus large que long, était un carré aux coutures en pointillés.
- Coût non mesuré.

### Coût de la navette vue de dehors — 25 décembre 2026

M1 Max, `307961f03`, sonde jetable, 4 passages alternés avec l'A320 au même endroit (Edwards), rendu 2025×1315 : à 55 m 41,3 ms l'image contre 41,1 ;
à 28 m 38,9 contre 44,2. `ship: shading (MSAA)` 1,9 contre 2,5, puis 1,1 contre 5,4 ms.

### Poste de pilotage de la navette — 25 décembre 2026

PLAN-NAVETTE-HELICOPTERES N7 à N9 (branche `feat/navette`). Aucune passe nouvelle ; deux programmes de plus dans `ship: shading (MSAA)`.
- **« ship: Space Shuttle flight deck »** (`ship.ts` `families` « shuttle-deck ») : `deckVs` + `fs`, constantes `HULL_JET`, `DECK` et `DECK_SHUTTLE`,
  les matériaux du poste de l'A320 (`deckMat`, 120, 121, 126, 127, 130 ; depuis N4 ses voyants, émissifs, tirés seulement allumés : 124 une couleur unie, 125 et 131
  les deux planches). Son maillage `assets/shuttle/shuttle-cockpit.bin` (format « A32C » du
  poste de l'A320, 462 000 triangles, 1 545 pièces, 14,3 Mo ; depuis N16, 26 déc., avec une doublure de 7 600 triangles tirée de la coque, qui bouche les jours
  entre les panneaux) n'est chargé que dans la navette, et trié par le champ (`ship-cull.ts`) :
  278 000 indices envoyés sur 1 682 000 au siège, 64 tirages.
- **Ses gravures** : `shuttle-cockpit-{0,1}.ktx2` (4096², un canal utile, 2,8 Mo à elles deux), texture à deux couches au binding 27 dans son propre bind group. Leurs
  textes relus le 27 déc. 2026 (N29) : 4 190 mots et lettres replacés, là où la première lecture laissait des lettres rongées ; 106 encore le même jour (N32), restés en pâtés. Des chiffres et des
  lettres isolés de moins de 2 mm le sont encore.
- **Ses écrans** : l'atlas des écrans de l'A320 (`duTex`, 4096², cellules de 1024²), rempli par `src/shuttle/du/` — onze écrans de 4 à 20 Hz, et la visée
  tête haute à 30 Hz dans la douzième cellule.
- **La visée** : « ship: head-up display » (`fsHud`, liaisons 0, 12, 16, 25), additive sur les deux glaces (matériau 127), lue par la **direction**
  du regard et non par l'endroit de la glace : elle est focalisée à l'infini, la même des deux yeux et des deux sièges. **Le viseur optique**
  (`coasSight`, 26 déc. 2026) passe par le même tirage : sa glace porte 2 (avant) ou 3 (arrière) en UV, son réticule est calculé en
  degrés autour de l'axe du nez ou de l'axe d'amarrage, sans texture. Sa lumière et son filtre : `S.wg1.x`, `y`, `w`. Coût non mesuré
  (une glace de 7 cm).
- **Ses chiffres et les montants** (27 déc. 2026, N30) : le mélange de « ship: head-up display » écrit aussi l'alpha (`one-minus-dst-alpha` × une constante, 0,9991),
  une marque que `composeColor` rend par un poids de 0,53 et que `post.wgsl` lit (`craftAlpha` 0,85 sous 0,57) : un trait de la visée posé sur un montant ne traîne
  plus dans l'historique de l'antialiasage. Aucune passe ni cible nouvelle.
- **Ses lampes** (27 déc. 2026, N32) : `S.deckL` (7 `vec4f`, écrits par `ship.ts` depuis `src/shuttle/decklights.ts`, dans la navette seulement) porte les niveaux de
  treize projecteurs et de neuf zones de légendes. `deckLamps(q, qn)` remplace l'éclairage de nuit constant : distance, angle, direction vers le bas, rebond sur les
  parois ; `deckLegend(q)` choisit la zone. Le tout sous `DECK_SHUTTLE` : les autres postes ne le compilent pas. **Coût mesuré** (M1 Max, vue figée du siège
  arrière, de nuit, 6 séries par bras) : `ship: shading (MSAA)` 8,55 ms contre 8,40 avec la constante, l'image 17,5 contre 17,9 : dans le bruit.
- **La rentrée** : dans un poste (`deck`), le plasma n'éclaire plus les faces tournées vers l'air, mais entre par les vitres (`emit`) ; et la coque
  de l'appareil piloté ne rougeoie plus à moins de 3 m de l'œil (elle se voyait par les interstices de la cabine). `ship: hull distance` dessine
  aussi le poste (`deckMesh`, ses suites dans le champ) : le plasma s'arrête devant les montants et la visée. `distVs` place chaque sommet par
  son instance (`shipPos`), comme `hullDepthVs` : les pièces mobiles y sont à leur place. Coût de ce tirage, pendant la rentrée seulement : non mesuré.
  **Depuis le 27 déc. 2026, les vitres rougeoient** : `shuttleShock` ajoute le gaz balayé du nez par-dessus le pare-brise (`wash` : des langues qui défilent,
  orange, ×8 vues du siège — `re3.x` = 1 —, à peine visibles de dehors), et la lumière qui entre dans le poste est triplée et vacille. Mesuré à l'image
  (`probes/shuttle-entry-window`, M1 Max, moyenne du rouge derrière la visée, sur 255) : 94 à Mach 24,6 et 84 à Mach 21, contre 5 sans la passe du plasma. Coût non mesuré :
  trois bruits de plus par pas, dans la même marche, pendant la rentrée seulement.

**Coût** (M1 Max, `tests/e2e/probes/shuttle-deck-cost.e2e.test.ts`, 4 passages alternés dans la même page, Edwards, rendu 2025×1315, sans limite de
cadence ; temps GPU de bout en bout, plusieurs images en vol : il compare les deux postes, ce n'est pas la période d'une image) :

| Vue | Poste de l'A320 | Poste de la navette |
|---|---|---|
| au siège, image | 35,3 ms (34,9 à 35,5) | **22,4 ms** (22,0 à 22,6) |
| tableau de bord, image | 22,2 ms (22,0 à 22,7) | **16,7 ms** (16,4 à 16,7) |
| tableau de bord, `ship: shading (MSAA)` | 12,4 ms | **5,7 ms** |
| dessin des écrans, processeur | 2,1 ms | **1,5 ms** |

Le tri des triangles ne change pas ce coût ici (16,6 contre 16,7 ms, tout envoyé). Non mesuré : compilation des deux programmes, kerr-mini.

### Le poste de pilotage à la résolution de l'écran — 27 décembre 2026

PLAN-NAVETTE-HELICOPTERES N29, pour **tous** les postes (navette, A320, F-35, Ranger). `renderer.cockpitFine` (allumé ; levier de mesure). Avant : vu de
l'intérieur, l'appareil n'avait aucun historique (mouvement z 2, sous son masque) et se lisait toujours au centre du pixel ; à l'échelle 0,6 de la qualité
« Jeu », ses écrans et ses légendes restaient à 0,6. Aucune passe, aucune cible nouvelle ; `ship: motion` est désormais tirée aussi de l'intérieur.
- **Quand** : image vivante en temps réel, appareil dans la scène, suréchantillonnage temporel actif (`shipFine`). Sinon rien ne change.
- **La gigue des surfaces, pas des bords** (`ship.wgsl` `fineIn`, pour `fs` et `fsCabin`) : l'UV et la position sont lus en un point du pixel qui
  suit une suite de Halton de 16 images (`S.pcd1.z`), les textures un niveau plus fin (`S.pcd1.w`, l'échelle du rendu). Les silhouettes ne bougent
  pas : les bords et les verrières, composés par l'affichage hors historique, ne scintillent pas.
- **Le mouvement** (`composeColor`) : w 0,75 pour l'intérieur de l'appareil piloté, 0,6 pour ses écrans (reconnus à leur alpha de 0,9995), 1 pour le reste comme avant.
- **L'historique** (`post.wgsl` `craftAlpha`, dans `temporal` et `taau`) : part de l'image courante 0,1 pour les surfaces, 0,3 pour les écrans, jusqu'à 0,6 quand
  l'image du poste bouge de plus de 1,5 pixel (la tête qui tourne : rééchantillonné à chaque image, un long historique ramollit).
- **La visée tête haute** de la navette (`fsHud`) reste hors historique : quatre lectures par pixel au lieu d'une seule au niveau 0.
- **Les écrans de la navette** à la moitié de leur ancienne lumière (0,55 au lieu de 1,1) : leurs rubans et leur boule, grands aplats blancs, brûlaient.

**Mesuré** (`tests/e2e/probes/cockpit-fine.e2e.test.ts`, échelle 0,6 tenue, ordre A B B A) :

| | Détail des écrans, sans → avec (sonde de netteté, M1 Max) | GPU de bout en bout, sans → avec, M1 Max | kerr-mini |
|---|---|---|---|
| Navette | 14,7 → **25,5** (+73 %) | 10,3 → 10,2 ms | 19,6 → 20,4 ms |
| A320 | 17,8 → **22,6** (+27 %) | 16,6 → 16,4 ms | 18,5 → 18,5 ms |
| F-35 | 34,8 → **48,3** (+39 %) | 16,6 → 16,7 ms | 16,7 → 16,6 ms |
| Ranger | non retenu | 12,7 → 12,9 ms | 22,9 → 23,6 ms |

Les deux mesures sans la reconstruction diffèrent de 0,1 à 0,6 point de détail ; les temps GPU, de 0,2 à 3,9 ms d'un passage à l'autre : les écarts de temps sont dans ce
bruit. Le libellé `ship: motion` affiche 3,8 à 11,5 ms de l'intérieur : sur ces GPU son horodatage chevauche les passes voisines, il ne
s'ajoute pas à l'image. Au même jour, cette passe ne tire plus que les triangles dans le champ (`dr.runs`).

### Panaches des propulseurs de la navette — 25 décembre 2026

`VESSELS.shuttle.jets` : 46 panaches (2 OMS, 44 RCS), à la sortie des tuyères du maillage ; la longueur d'un propulseur est la sienne (`JetDef.len` : 5 m, 0,7 m
pour un vernier). `MAX_JETS` passe de 40 à 64 dans `jetBuf` (jets, puis ceux des autres, puis les moteurs de missiles). Le niveau de chaque jet vient du
vol (`Thrust.levels`), pas d'une reconstruction. Seuls les jets allumés sont tirés, le plus souvent 4 à 6. Coût : non mesuré.

Depuis N6b : 51 panaches, les cinq derniers aux trois moteurs principaux (22 m) et aux deux boosters (90 m, `JetDef.solid`, sorte 3 de `jetBuf`), allumés à
partir de T−6,6 s. La pile en vol et les pièces larguées sont des instances de `renderer.combatOthers` (`controller/ascent.ts` `ascentShips`), à moins de 60 km. Aucune
passe nouvelle. Coût : non mesuré. Depuis N6c, ces cinq-là (`JetDef.launch`) ne sont dessinés ici que si les effets du lancement ne le sont pas
(`ship.launchFlames`) : pendant leur compilation, ou hors de leur portée.

### Le feu, la fumée et l'eau d'un lancement — 25 décembre 2026

PLAN-NAVETTE-HELICOPTERES N6c, N6d et N6e. `src/launch/fx.ts` (pur : ce qui naît des flammes, où cela va), `src/controller/launchfx.ts` (les tuyères, le vent, l'œil,
dans le repère du pas), `src/launch/fx-renderer.ts` (les passes), `src/shaders/launch-fx.wgsl`. **Rien n'existe sans lancement** : `LaunchFxRenderer` est créé à la
première image où `renderer.launchFx` est posé (compte à moins de 20 s de T0, montée, ou fumée qui reste, à moins de 160 km), ses pipelines compilés en
arrière-plan. Encodé par `encodeLaunchFx` dans `encodePost`, après le temporel et avant le halo : la fumée a son propre historique.

| Libellé | Points d'entrée | Lit → écrit |
|---|---|---|
| `launch: noise` (une fois) | `noiseMain` | → bruit 64³ |
| `launch: puffs` (dessin) | `splatVs` / `splatFs` | les bouffées, tranche par tranche → atlas de 40 tranches de 128² |
| `launch: volume` | `resolveMain` | l'atlas → deux volumes 128 × 128 × 40 `rgba16float` : épaisseur, chaleur, blancheur ; vitesse |
| `launch: smoke's light` | `lightMain` | le volume → 64 × 64 × 20 : le Soleil, le ciel et les flammes à travers la fumée |
| `launch: smoke` | `marchMain` | volumes, traînée, flammes, eau (listes par tuiles de 8 px), `sceneDepth` → couleur et distance à demi-résolution ; la fumée des petits moteurs de séparation et le bout de la traînée, flammes éteintes, s'amincissent jusqu'à rien (29 déc. 2026 : coupés encore épais, ils montraient une face plate) |
| `launch: smoke's history` | `historyMain` | l'image d'avant, bornée au voisinage → demi-résolution |
| `launch: far ground's light` (N23) | `farMain` | `sceneDepth`, la lumière dans la fumée, l'enregistrement de l'eau → `rgba16f` à demi-définition : la lumière des flammes et l'ombre de la fumée sur ce qui est à plus de 450 m, en moyenne sur neuf pixels |
| `launch: over the scene`, `launch: over the scene (shown)` | `litVs` / `compFs`, `seaVs` / `seaFs` (N23 : les flammes dans l'eau, additif), puis `sparkVs` / `sparkFs` | la fumée, les nuages du ciel (couverture et distance, liaisons 25 et 26 ; une texture vide sans eux) → `hdr`, et `taau.out` quand le temporel suréchantillonne ; l'ombre de la fumée et la lumière des flammes sur le décor, leur reflet sur l'eau, les étincelles, la glace — **les étincelles et la glace sur les deux images depuis le 27 déc. 2026** : dessinées sur l'image agrandie seule, elles échappaient au halo dès que l'échelle de rendu passait sous 1 (0,75 par défaut) et restaient blanches |
| `launch: the craft's edges` | `edgeFs` | → `ship.resolved` : les bords de l'appareil atténués par la fumée devant eux |

- **La lumière est en unités réelles** : une flamme de booster vaut 5,5 × 10⁸ cd, un moteur principal 6 × 10⁶, les projecteurs du pas 400 lux. L'intensité
  est réglée à l'œil sur des photographies, pas mesurée. Tant que les flammes descendent dans la plate-forme, deux lumières sont ajoutées, à la bouche de la
  tranchée et au-dessus des trous (`LaunchFx.lights`).
- **L'exposition** (E19) : un lancement en vue ajoute sa lumière à celle que reçoit la caméra (`flameExposure`, `renderer.launchFire`), moins quand il est loin,
  rien quand on regarde ailleurs. De nuit la flamme brûlait toute l'image. Les projecteurs du pas baissent alors à l'écran comme leurs 400 lux (`floodShown`).
  Ce qu'elle cède à la flamme suit la lumière du lieu sans marche (`flameGive`, 27 déc.) : deux tiers de diaphragme au-dessus de 3 000 lux, cinq diaphragmes sous 3 lux.
- **De jour comme de nuit, l'exposition ne descend pas sous un plancher** (`flameFloor`, N6e) : celle du lieu divisée par 1,6 de jour, par 40 de nuit. Sans lui, la
  flamme assombrissait tout le ciel de midi.
- **Les nuages du ciel éclairés par les flammes** (N6e, `cloudGlow` dans `compFs`) : là où un nuage est l'objet le plus proche, la lumière des flammes à sa distance,
  à travers son épaisseur. Un nuage qui couvre plus de 70 % cache le sol éclairé derrière lui. De nuit sous un ciel couvert, la base s'allume autour de la colonne.
- **L'anneau de vapeur à Mach 1** (N6e, `collarMarch`, élément de sorte 4 de `launch: smoke`) : deux disques bombés, aux épaules du réservoir et de l'orbiteur, de
  Mach 0,94 à 1,1 (`vapourAt`) et dans l'air dense seulement. L'ancienne coquille de `ship.wgsl` est coupée pendant une montée.
- **Les moteurs de séparation** (N6e, sorte de flamme `sep`) : à l'avant et à l'arrière de chaque booster largué, une flamme d'une seconde (`kickAt`), sa lumière et sa
  fumée, qui restent 2,6 s.
- **Le balancement de la pile** : `ShipView.lean` tourne l'appareil dessiné autour des pieds des boosters (`launch/parts.ts` `stackLean`) ; les vues prises à bord
  tournent avec lui. Le vol n'en sait rien.
- **Mémoire** (calculée) : 11 Mo de volumes, puis environ 21 Mo de textures à demi-résolution pour une image de 2025 × 1315.
- **Coût mesuré avec N6e** (M1 Max, 25 déc. 2026 à 22:30 UTC, 59049b6a0 + N6e, même sonde, mêmes réglages) :

| Vue | Avec | Sans | Écart |
|---|---|---|---|
| le pas avant le compte (témoin) | 22,2 ms | 21,9 ms | 0,3 ms |
| l'eau et les étincelles, à 100 m | 25,5 | 24,2 | **1,3** |
| le nuage à 390 m, T+6 | 21,4 | 19,0 | **2,4** |
| dans le nuage, T+9 | 19,8 | 17,8 | **2,0** |
| les nuages du ciel allumés, ciel couvert, T+16 | 20,3 | 18,8 | **1,5** |
| autour de la navette, T+20 | 23,5 | 21,9 | **1,6** |
| la colonne vue de la mer, T+30 | 16,5 | 13,0 | **3,5** |
| l'anneau de Mach 1, T+49 | 18,5 | 17,5 | **1,0** |

- **Coût mesuré sans N6e** (périmé, remplacé par le tableau ci-dessus ; M1 Max, 25 déc. 2026, 1440 × 810 × 1,5, réglages du joueur, image entière avec puis sans, 3
  passages alternés, `probes/launch-fx-cost`) :

| Vue | Avec | Sans | Écart |
|---|---|---|---|
| le pas avant le compte (témoin : rien à dessiner) | 21,2 ms | 20,9 ms | 0,3 ms |
| l'eau et les étincelles, à 100 m | 25,0 | 23,9 | **1,1** |
| le nuage à 390 m, T+6 | 21,0 | 18,5 | **2,5** |
| dans le nuage, T+9 | 20,0 | 18,1 | **1,9** |
| autour de la navette, T+20 | 22,6 | 21,8 | **0,8** |
| la colonne vue de la mer, T+30 | 16,3 | 12,6 | **3,7** |

  Un second passage, le Mac plus chargé, donne 0,3 · 2,5 · 5,1 · 2,4 · 1,4 · 3,2 ms. La marche dans la fumée prend 0,2 à 1,8 ms, sa lumière 0,1 à 0,4, son historique 0,1. Le
  reste va aux passes de dessin, que ce GPU à tuiles ne permet pas de chronométrer une par une. La vue lointaine dépasse les 3 ms visés. Non mesuré : la
  compilation, kerr-mini.
- **Les flammes dans l'eau** (N23, 26 déc. 2026, demande de Sam) : l'eau dessinée (`seaShade`, `inlandWater`) laisse, dans le dernier flottant de son enregistrement
  (`matOut2.w`, deux bits déjà pris pour ses reflets), la pente de sa facette (9 bits par axe) et la variance des pentes sous le pixel (4 bits) : `trace.wgsl` `seaFacet`.
  Ni texture ni passe de plus de ce côté. `seaFs` y calcule l'éclat de chaque flamme comme celui du Soleil (Beckmann, Fresnel, ombrage de Smith), sur les vagues mêmes de
  l'image ; la part que la fumée arrête est calculée une fois par flamme (`seaVs`) et rendue par le nuage, une seule source large ; une flamme encore dans sa tranchée n'éclaire
  pas la mer. La passe sort tout de suite au-dessus de l'horizon et loin du trajet de lumière. Avant : un faisceau lisse posé sur l'eau. `LaunchFxRenderer.seaOff` : levier de mesure.
- **L'horizon** (N23) : `occlusion` (post.wgsl) donnait à un pixel de ciel tracé moins souvent la profondeur du sol voisin ; des pavés de ciel étaient éclairés comme du sol, et ce
  qui vole loin derrière y était caché. Le sol du raster n'est plus une borne pour ses voisins (`ofRaster`). Au loin, la lumière des flammes vient de `farMain`, sans le pointillé
  que donnait une profondeur d'une image sur une couleur de plusieurs. Contrat : e2e `launch-sea`.
- **Coût sur kerr-mini** (26 déc. 2026, 1920 × 1080, sans limite de cadence, `probes/launch-fx-cost`, image entière avec puis sans, médianes de trois passages ; avant N23,
  puis deux séries après) : eau et étincelles 6,1 ms → 6,6 et 5,2 ; nuage à 390 m 7,9 → 8,1 et 8,8 ; la mer à 1,7 km 4,7 → 8,0 et 6,4 ; dans le nuage 5,6 → 6,3 et 7,2 ; nuages
  allumés 5,2 → 7,7 et 7,3 ; autour de la navette 5,8 → 5,4 et 5,5 ; la colonne 5,6 → 6,9 et 9,4 ; anneau 3,5 → 6,3 et 4,7. Témoin (rien à dessiner) : de −0,7 à 1,7.
- **Prête d'avance** (N23) : ses programmes se compilent dès que la navette est sur son pas et le sol prêt (`renderer.launchFxAhead`), et non plus à T−20 s,
  **un à la fois** : tous ensemble, l'arrivée sur le pas gelait 615 ms ; l'un après l'autre, 226 ms au pire, et le départ du compte n'attend plus rien (kerr-mini, cache Metal vidé, 26 déc.).
- **Limites** : la fumée n'ombre et n'éclaire le décor qu'à l'écran. Une caméra dans l'épaisseur d'une couche fermée n'y voit rien (le réalisateur du lancement passe
  alors à la plage). La forme et la taille de l'anneau de Mach 1 sont réglées à l'œil.

**L'exposition et un vaisseau vu de dehors** (E19, 25 déc. 2026) : au-dessus de l'air et au soleil, l'ouverture vers la nuit est retenue quand un vaisseau
remplit l'image — de 0,05 % (rien ne change) à 0,3 % (l'exposition de la lumière reçue, entière) ; `system/space-eye.ts` `craftHold`, `ship.outsideR`. Avant, la
navette devant le ciel noir devenait une forme blanche.

### La rentrée de la navette — 26 décembre 2026

PLAN-NAVETTE-HELICOPTERES N13. Aucune passe nouvelle. La navette ne passe plus par `glowFs` ni par le terme commun « les faces au vent brillent »
(8 × trop fort sur elle : tout le ventre était blanc) ; les autres vaisseaux les gardent.

- **Sa peau** : dans son programme (`HULL_SHUTTLE`), `shuttleSkin` donne une température à chaque point d'après celle du bouclier (`re1.x`) : le nez et les bords
  d'attaque en carbone au plus chaud, les tuiles du ventre à l'équilibre radiatif d'un flux qui faiblit le long du corps (T ∝ s^−1/8), chaque tuile à ± 2 %, le dos
  froid ; `shuttleGlow` en fait une lumière. Le gaz éclaire le ventre (`re2.rgb`).
- **Son onde de choc** : `sheathFs`, branche `re2.w` = 1 : `shuttleShock`, une couche de 0,5 à 2,5 m collée au ventre (20 pas entre ses deux plans), qui déborde des bords
  d'attaque en deux voiles vers l'arrière (24 pas) ; le sillage reste celui de tous.

**Coût du gaz** (M1 Max, 26 déc. 2026, `85e49e0a0` + N15, `probes/shuttle-orbit-cost` : 1440×810 ×1,5, bloc du traceur tenu à 2, sans limite de cadence, avec puis sans,
8 passages alternés ; temps GPU de bout en bout) : à 45 m **2,0 ms** (20,0 contre 18,0), à 20 m **2,7** (21,6 contre 18,9), au siège **0,3** (12,1 contre 11,8).

### La navette en orbite — 26 décembre 2026

Même sonde, mêmes réglages. À 340 km, vue de dehors, la navette coûte autant que le Ranger au même endroit (26,2 contre 26,6 ms) ; avec Hubble, à 560 km, 13,4 à 13,7 ms.
La différence est la Terre, tracée au-dessus de 100 km ([ANALYSE-ORBITE-TRACEE](ANALYSE-ORBITE-TRACEE-2026-12-15.md)) : regard vers le ciel, 13,4 ms contre 25 à 32.
Aucun de ses effets n'en porte la majorité (nuages, relief, météo : chacun moins que la dérive de la mesure). En « Auto », le jeu tient sa cadence en grossissant le
bloc : 60 images/s relevées en direct dans cette scène, Mac froid. **Au vu de la dispersion (la même vue de 11,9 à 30,7 ms selon ce qui charge), ces chiffres comparent, ils ne
font pas une référence.**

### Le lancement de SOHO, pas 36B — 27 décembre 2026

PLAN-SOHO-AAA SO9. **Rien n'existe hors de la visite** : `controller/soho-pad.ts` `sohoPad` rend `null` si `s.soho` est faux, si un appareil est piloté, ou à une autre date que
du 2 déc. 1995 05:08 au décollage + 30 min ; à moins de 40 km, il prend la place des pas de la navette dans `sim.ts` (pièces, projecteurs, flammes). Tout est une fonction
de la date (`soho/pad36.ts`, `soho/launch.ts`) : pause, retour et saut refont les effets depuis T−20 s (7 à 25 ms de CPU pour une minute de vol, M1 Max, mesuré hors page).

- **La fusée** (`assets/soho/atlas.bin`, 103 000 triangles dessinés au plus près, trois niveaux par pièce) se dessine dans la passe `soho` (E10b-2) : huit pièces de plus dans la table `parts`,
  un appel de dessin par pièce. Nouveau dans son uniforme : `night`, `lamps`, `fires` (16 vec4f) — les projecteurs du pas et les flammes, par les vraies normales.
- **`soho: depth`** (calcul, `STAMP` dans `soho/renderer.ts`) : copie `sceneDepth` dans un tampon à part et y inscrit la fusée ; lu par les seuls effets du lancement (la fumée
  passe devant et derrière elle). Une copie, car `sceneDepth` est gardé d'une image à l'autre quand rien ne bouge : inscrite dedans, la fusée se cachait elle-même (vu, corrigé).
- **Le pas** : sept maillages TRFC (`lc36-*.bin`, 59 000 triangles, 0,84 Mo), même programme « ship: launch pad ». Le sol est nivelé le temps de la visite
  (`game/sites.ts` `setVisitGround`), les bâtiments et les arbres d'aujourd'hui retirés.
- **`launch-fx.wgsl`** : la couleur du feu est lue de l'uniforme (`tint`, celle de la navette inchangée) ; flamme de kérosène dans `srbMarch` (`I.m.w`) ; `own`, la boîte de ce qui a déjà
  reçu la lumière des flammes (liaison 30) ; `tint.w`, l'acier fin éclairé sans normale. Les effets de la navette sont identiques : même empreinte de l'état simulé avant et après.
- **Coût** (kerr-mini, 1920 × 1080, 27 déc. 2026, réglages du joueur, sans limite de cadence, image entière avec puis sans, trois passages chacun, `probes/soho-rocket` `-t cost:`) :

| Vue | Image | Effets | Pas de tir |
|---|---|---|---|
| le pas, T−90 (témoin des effets) | 17,1 ms | 0,7 | −0,5 |
| l'allumage, T−1 | 18,3 | **1,9** | **1,3** |
| l'envol, T+4 | 16,6 | −0,2 | −0,1 |
| du large, T+18 | 19,3 | **3,2** | **2,2** |
| les Castor, T+72 (le pas n'y est plus) | 22,3 | **3,3** | 0,3 |

  L'écran du mini est à 60 Hz : sous 16,7 ms, une différence ne se lit pas. M1 Max : non mesuré.

### Pas de tir 39A et 39B — 25 décembre 2026

PLAN-NAVETTE-HELICOPTERES N5. Aucune passe nouvelle. Dix maillages TRFC (`assets/launch/lc39-*.bin`, 89 138 triangles, 1,26 Mo en gzip, faits par
`scripts/build-launch-pad.ts`) et la pile (`assets/shuttle/stack.bin` coupé en `shuttle-tank` et `shuttle-srb`), instances de la passe des appareils
par `renderer.combatOthers` (`controller/launchpad.ts` `padShips`), chargés à moins de 40 km d'un pas ; niveaux de détail comme le trafic.

- **Programme « ship: launch pad »** (`ship.ts` `families` « pad ») : `vs` + `fs`, constante `HULL_PAD`, matériaux 170–180 (`padMat` : béton, acier peint et
  rouillé, caillebotis, brique, métal nu, bardage, lampes, balises, peinture lisse, pont brûlé, gravier), procéduraux, sans texture ; chaque motif rejoint sa
  moyenne avant de passer sous le pixel. Compilé en arrière-plan à l'arrivée du premier maillage ; les pièces ne sont dessinées qu'ensuite.
- **La pile** prend le programme de la navette : ses matériaux sont décalés de 22 (162–169), hors des pièces posées par le gréement.
- **Projecteurs** : `S.flood` (7 vec4f après `S.sunT` : niveau, nombre, puis chaque groupe dans le repère caméra), écrit par `renderer.padFlood` et lu par
  `padFlood` dans les programmes `HULL_PAD` et `HULL_SHUTTLE` seulement. Leurs halos passent par `combatGlares`. Le terrain autour : passe E11b, ci-dessous.
- **`pad: floodlit land`** (26 déc. 2026, N16, `src/launch/flood-renderer.ts`, `src/shaders/pad-flood.wgsl`) : un triangle plein écran, borné au rectangle que couvre
  une sphère de 900 m (`floodBox`), additif sur `hdr`. Lit `sceneDepth` ; écrit `hdr` avant l'appareil et le pas (éclairés par leur propre programme) et avant
  l'historique temporel. Herbe tondue et sable procéduraux, mêmes lampes et même décroissance que `ship.wgsl` `padFlood`. **De nuit seulement**, un pas à moins de
  40 km : le jour, ni passe ni programme (compilé en arrière-plan à la première nuit). `renderer.padFloodOff` : levier de mesure. **Coût** (M1 Max, 26 déc.,
  1440 × 810 × 1,5, 5 passages alternés, `probes/launchpad-cost`) : **1,0 ms** à 190 m, **0,6** à 420 m au-dessus de l'herbe, pour un écart entre passages de 1 ms.
  L'horodatage de la passe seule (54 ms lus une fois) ne vaut rien ici : Apple y compte l'attente des passes de calcul.
- **`shuttle: xenon lights`** (26 déc. 2026, N18, `src/shuttle/xenon-renderer.ts`, `src/shaders/runway-flood.wgsl`) : un triangle plein écran, additif sur `hdr`, au même
  endroit de l'image que E11b. Lit `sceneDepth`. Deux groupes de lampes : la piste et sa peinture (les mêmes marques que `trace.wgsl` `runwayShade`), l'herbe, les arbres ;
  l'ombre de la navette par trois ellipsoïdes ; la brume, 9 échantillons par lampe répartis en angle, sans tirage au hasard. La navette prend les mêmes lampes par `S.flood`
  (`dockLamps`, portée 600 m). `renderer.runwayFlood` (null le jour : ni passe ni programme) ; `renderer.xenonOff` : levier de mesure. **Coût** (M1 Max tiède, 26 déc.,
  1280 × 720 × 1,5, 8 passages alternés, e2e `shuttle-night`) : **1,1 ms** (30,2 contre 29,0 ms de GPU de bout en bout), image tenue sur la piste.
- **Plasma à l'affichage** (26 déc. 2026, N20, tous les vaisseaux) : quand la rentrée ou le cône de vapeur luit (`ship.plasmaOn`, `D.eye.z`), `display.wgsl` `plasmaAt` lit l'image des
  flammes sur 16 texels gaussiens, ceux posés sur la coque (`ship: hull distance`, nouvelle liaison 12) séparés des autres, au lieu d'un prélèvement bilinéaire : la trame du
  départ tiré au sort et les marches au bord de la coque disparaissent. **Coût** (M1 Max, 26 déc., 1280 × 720 × 1,5, bloc 2, 8 passages alternés) : **0,2 ms**, sous le bruit (±0,5).
- **Télévision de la navette** (26 déc. 2026, N21, `src/shuttle/cctv-view.ts`, `src/shaders/cctv.wgsl`) : les deux moniteurs du poste arrière montrent ce que voient sept caméras.
  Après le dessin de l'appareil, une seconde petite vue (640 × 488, `rgba16float` MSAA 4×, `depth32float` inversée) reprend **la même géométrie posée, les mêmes cartes,
  la même lumière et la même ombre** que l'image : `ShipRenderer.drawTv` (navette, bras, Hubble ; le ciel est la sonde de lumière `envSpec`), `StationRenderer.drawTv`
  (LOD 0, 93 000 triangles). Une matrice de plus seulement (liaison 47 de `ship.wgsl`, 5 de `station.wgsl`). Puis `cctv.wgsl` expose (mesure sur 80 points dans le vertex),
  ajoute grain, lignes, réticule et texte, et écrit la cellule `TV1` ou `TV2` de l'atlas des écrans (4 096²), ses mips refaits. Trois programmes de rendu compilés en
  arrière-plan à la première image (« ship: Space Shuttle, television », « ship: television's sky », « station: television ») et un pour l'écran. La station prépare ses
  uniformes et son ombre même hors du champ principal quand une caméra peut la voir (`StationView.tv`). `renderer.cctv.off` : levier de mesure. **Coût** : M1 Max chaud, 26 déc., 1280 × 720 × 1,5, dix passages alternés : **+0,5 ms** de GPU par image près de l'ISS (10,8 à 11,3 ms), **+0,4 ms** près de Hubble (9,5 à 9,9), à environ 90 images/s ; un moniteur se dessine toutes les trois images environ.
- **Compteurs de la navette** (N21, `src/shuttle/du/counters.ts`) : douze vitres du poste (chronomètres, horloges, radar, bras, quantités) sont des bandes d'une cellule `WIN` du même
  atlas, dessinée 8 fois par seconde sur un canvas de 1 024².
- **Halos** : `S.lamp` porte 48 halos au lieu de 24 (`MAX_GLARES`, 192 vec4f) ; `small` (w −4) : un feu de piste, 7 pixels au moins au lieu de 16. **Parachute de la navette** :
  dessiné par le programme de la navette (matériau 92), il luit quand la lumière le traverse. **Vus de l'intérieur**, les halos sont cachés par le masque propre de
  l'image même (`ship: own mask`, liaison 31 de `lampVs`, cinq points, `S.lampN.zw` son coin) ; le masque se dessine donc aussi quand un halo est là sans que la trace
  suivante l'ait demandé. Coût non mesuré.
- **Étiquettes du trafic, vues de l'intérieur** (N22, `renderer.ts` `labelProbeFor`, `labelRead`) : sous chaque point sondé (48 marques, cinq points), un texel de
  `ship: own mask` (qui prend `COPY_SRC`) est copié à côté de la profondeur, dans la seconde moitié du même tampon de lecture ; un mur du poste cache la marque comme une colline.
  Aucune passe nouvelle ; au plus 240 copies d'un texel par lecture, coût non mesuré.
- **Ombre** : `ShipInstance.pad` donne la sphère des tours (74 m) ; le pas le plus proche prend la seconde moitié de la carte d'ombre, sans porte-avions
  à moins de 20 km. Un texel vaut environ 7 cm.
- **Sol** : `sites.ts` `PAD_GRADES` aplanit le relief sous la butte par le calcul des pistes (roues, décor, tracé, mesh du terrain) ; drapeau 256
  (`PAD_FLAG`) : ni marques, ni feux (`runwayPave`, `thermalRunway`). Une des quatre places de `P.runways` par pas, à moins de 15 km. Les bâtiments actuels sur
  la butte sont masqués (`padMaskRings`), y compris ceux que `scenery-worker.ts` dessine avant l'arrivée des cellules proches (`buildingMasked`).
- **Coût mesuré** (M1 Max, 25 déc. 2026, 1440 × 810 × 1,5, vue à 190 m, 4 passages alternés, `probes/launchpad-cost`) : **1,4 à 3,3 ms** de GPU pour le pas entier et son
  voisin, selon la série : 3,3 (dont 1 pour le voisin et 1,8 pour l'ombre) avec un autre Chrome ouvert et un ciel couvert, 1,4 (0,2 et 0,6) Mac calme et
  ciel clair. L'image entière prend 57 ms dans cette vue à un rayon par pixel (`realtimeSubsampling` 1), qui n'est pas le réglage du joueur.
  Observé avec les réglages par défaut, la scène de l'écran-titre : 21,7 ms par image, 46 images/s.

### Parachute de la navette — 25 décembre 2026

PLAN-NAVETTE-HELICOPTERES N2. Aucune passe nouvelle : un maillage procédural (`scripts/build-shuttle-chute.ts` → `assets/shuttle/chute.bin`,
3 528 triangles, format TRFC, matériau 92) ajouté à `TRAFFIC_MESHES` (`shuttle-chute`, type d'instance 23), chargé au premier dessin. `ship.ts` le
pose derrière chaque navette dont la pose porte `chute { open, out, away }` : la matrice de l'orbiteur, ses axes x et y à l'échelle de
l'ouverture. **Coût non mesuré.**

### Tuiles d'orthophoto trouées (États-Unis) — 25 décembre 2026

L'USGS laisse des zones sans photo (toute la base d'Edwards). Une tuile vide (PNG de 872 octets) cède à EOX (`usgsEmpty`) ; une tuile à cheval
sur le bord (PNG à pixels transparents, `usgsHoles`) reçoit EOX **sous** ses trous dans le worker de décodage (`tile-decode.ts`, `under`), du
z 14 agrandi au-delà. Avant : un faux lac sombre aux rives droites. Une requête EOX de plus par tuile trouée, aucune ailleurs.

### Éjection : siège, voile, pilote — 1ᵉʳ décembre 2026

PLAN-GUERRE-AAA W5. Aucune passe nouvelle : cinq maillages procéduraux (`scripts/build-eject.ts` → `assets/traffic/ej-seat.bin`,
`ej-seat0`, `ej-chute`, `ej-ground`, `ej-water`, 200 à 950 triangles, format TRFC, matériau 92) ajoutés à `TRAFFIC_MESHES` et dessinés
dans la passe des appareils comme les missiles (type d'instance 23) ; chargés au premier dessin. Placés depuis l'œil de la vue
(`controller/eject.ts ejectShips`, ajoutés à `combatOthers` dans `sim.ts`, en vue pilote et de spectateur) ; la fusée du siège par un
reflet (`ejectGlares`) et une traînée de type 4 ; l'écrasement de l'épave par une colonne de traînée de type 10. **Coût non mesuré.**

**L'équipage de la navette** (PLAN-NAVETTE N24, 26 déc. 2026) : six maillages de plus du même constructeur (`bo-fall`, `bo-chute`, `bo-ground`, `bo-water`, `bo-pole`,
`bo-hatch`, 196 à 952 triangles, 47 Ko compressés en tout), même passe, même matériau ; demandés dès que le vol plané n'a plus de piste (`sim.ts`, `BAIL_MESHES`), donc prêts au
saut. Au plus neuf instances à l'image. L'appareil abandonné et ceux qui le quittent sont avancés **avant** qu'il soit placé (`controller/lens.ts`) : même instant à l'image. **Coût non mesuré.**

### Le combat dans toutes les vues ; traînées des appareils IA — 1ᵉʳ décembre 2026

PLAN-GUERRE-AAA W6, demandes de Sam (« toutes les vues, même spectateur ou suivi, doivent montrer tous les détails », « pareil pour les
traînées, effets », « les traînées ne sont pas bien placées »). Aucune passe nouvelle. En vue de spectateur, `combatOthers` reçoit aussi
`combatShips(vc)` (bandits, missiles et leurs moteurs, unités au sol, cratères) et `combatGlares`, `damageGlares`, `ejectGlares` sont placés
depuis l'œil de la vue (`globeMap(c, view)`, `sim.ts`) ; `renderer.glaresNow` prend l'œil comme `combatShips` (l'appareil, sinon zéro quand
`othersFromView`). Les traînées (`contrailsFrame`) reçoivent les moteurs, bouts d'ailes et voiles de vapeur des membres de la flotte et des
chasseurs du combat (sources `aw…`, `ab…`), et tous les points fixés à la Terre (ces sources, la fumée de dégâts, l'éjection, les missiles)
passent par le repère du jeu (`earthView.toHome` puis `sfFrame`) — avant, des axes est-nord-haut refaits à la main décalaient les
traînées de leurs appareils. Vérifié à l'image (e2e `war-dogfight`, kerr-mini) ; **coût non mesuré**.

### Théâtre France : la DCA et ses traçantes, les convois — 1ᵉʳ décembre 2026

PLAN-GUERRE-AAA W7b. Aucune passe nouvelle. Un maillage d'unité au sol de plus, `gu-aaa` (canon antiaérien automoteur, 1 448 triangles,
`scripts/build-ground-units.ts`, type 24 comme les autres `gu-*`) : sa tourelle (matériau 75) tourne vers le jet et ses tubes (76) prennent
l'élévation de la menace (`GROUND_UNITS["gu-aaa"].lays`, `groundPose` reçoit alors est, nord, haut). Ses traçantes passent par les reflets
du combat (`combatGlares` : une sur deux, les dix plus proches dans 12 km, et l'éclair de bouche) — dans la même limite de 24 reflets
(`MAX_GLARES`, triés par distance), donc visibles dans toutes les vues. Les convois roulent (`Target.drive`) : leur pose change à chaque
pas, rien de nouveau côté GPU. **Coût non mesuré.**

### L'A320 ravitailleur : nacelles, tuyaux, paniers — 1ᵉʳ décembre 2026

PLAN-GUERRE-AAA W8. Aucune passe nouvelle. Un maillage de plus, `aar-pod` (une nacelle tuyau-panier seule, 392 triangles,
`scripts/build-tanker.ts`, la même que celles du MRTT, type 16), posé deux fois sous les ailes de l'A320 FlightGear du joueur, plus les
tuyaux et paniers (`drogue`) et les feux (`lamp-*`) déjà existants : instances de `controller/a320tanker.ts tank320Ships`, ajoutées à
`combatOthers` dans `sim.ts` (vue pilote et spectateur), placées depuis l'œil de la vue. Le repère des nacelles est celui du maillage
du trafic décalé sur celui de FlightGear (`FG_FROM_TRAFFIC`, mesuré sur les deux ailes). **Coût non mesuré.** TEXACO (W8b), désormais un A320 de la flotte, reste dessiné une seule fois : par sa cible de combat (maillage `mrtt`, `combatShips`), son membre exclu de `wingShips`.

### Défauts des films promo corrigés : couche lointaine, ponts, niveaux de piste, BD TOPO en mer, traînées — 3 décembre 2026

PLAN-VIDEOS-PROMO, entrées de PROBLEMES-A-REGLER relevées dans les films PV4. Aucune passe, aucun pipeline, aucune cible nouvelle.

- **Couche lointaine des rues** (`system/street-far.ts`, J8-L/RP7) : voitures, lampadaires et tabliers étaient posés sur le plan de sol
  de leur cellule (`[h0, dh/de, dh/dn]`, ±300 m). Sur un relief creusé, ils flottaient ou s'enfonçaient : « blocs » du viaduc de Millau,
  « dalles » sur le Golden Gate, voitures au-dessus des collines. Désormais :
  - une grille de 9 × 9 écarts au plan, `liftOver`, est prise sur le sol nu de la cellule ;
  - chaque voiture porte son écart dans le dernier flottant de son enregistrement, lu par `carAt` (`scenery-raster.ts`,
    `select(b.w, 0, deck)`) ; les lampadaires et les tabliers non relevés le reçoivent aussi ;
  - un tablier non relevé va de rive à rive (interpolation des écarts aux deux bouts) ;
  - les segments marqués pont ne portent plus de voitures, et les ponts du catalogue notable (`onNotableBridge`) ne sont plus doublés
    par la couche lointaine.
  Même format de buffer : 8 flottants par voiture. Unitaires `street-far.test.ts`.
- **Niveau des pistes** (`world/runways3d.ts`) : la médiane du relief nu, mesurée à la naissance, à 5 s et à 20 s, l'est désormais
  toutes les 10 s (`measureDue`), **sauf sous un appareil qui s'y pose ou y roule** (`runwaysHeldFor`, depuis le 26 déc. 2026) : toutes
  les pistes de l'aérodrome gardent alors leur niveau, de 2,5 km avant le seuil à l'arrêt ; avant, la navette posée à
  White Sands a vu la piste descendre de 18 m sous ses roues. **Les pistes d'un aérodrome dont les sols aplanis se touchent partagent un
  niveau** (`sharedLevels`, moyenne pondérée par leur longueur) : chacune au sien, le sol faisait une marche à leur croisement. Un écart de plus de 0,3 m relève `runwayLevelsRev` (`game/sites.ts`). La clé de la scène proche
  (`scenery.ts settingsKey`, `:lv…`) en dépend : arbres et bâtiments sont regradés au niveau en vigueur. Les arbres de Toulon-Hyères
  restaient au niveau d'un relief encore grossier.
- **BD TOPO en mer** (`system/scenery-worker.ts`) : une tuile z15 dont les 7 × 7 points du MNT Terrarium sont tous sous −5 m n'est plus
  demandée (`bdtopoAtSea`, compteur `stats().bdtopoSea`). La profondeur se lit à z10 (`BDTOPO_SEA_Z`), dernier niveau de Terrarium
  avec bathymétrie. La scène proche autour d'un porte-avions au large ne s'achevait pas, à attendre des tuiles vides. Mesuré sur ce Mac
  (`promo-carrier`, 3 déc.) : 168 tuiles sautées, aucune demandée, scène prête.
- **Traînées** :
  - la fumée des missiles et des leurres est placée par `smokeAt`, en ECEF. L'ancien repère plat est-nord-haut s'écartait de d²/2R,
    soit ~70 m à 30 km ;
  - `contrails.view(now, x, ax, out, local?)` : le vecteur `p − x` (point de traînée moins avion piloté) est d'abord ramené dans le
    repère local orthonormé (`local`, `fr.toLocal` sur la direction, longueur gardée), puis projeté sur les axes locaux de l'avion
    (`shipAxesLocal`). Les axes pris dans le repère de la scène (`fr.fromLocal`) ne sont pas orthogonaux près d'un trou de ver représenté
    (étirement le long de sa normale, ~1,8·10⁻⁴) et tordaient le vecteur de ~0,18 m par km : la traînée et la lueur d'un missile
    filaient à côté de son corps. `contrailStep.local` est publié pour le rejeu (`main.ts`) et les sondes. `shipFromView` (vue
    spectateur) pose l'avion piloté par `earthView` des deux côtés. Vérifié par la sonde `PROMO_TRAIL_PROBE=1` (`promo-combat`,
    kerr-mini, 3 déc.) : écart tête − corps 0,66 m → 0,00 m sur 107 images, avion à 0,16–3,6 km ;
  - les nappes de vapeur des ailes (type 2) sont posées dans le plan de l'aile, le long de son envergure (`ship.wgsl trailVs`, `m.yzw`).
    Elles ne sont plus des rubans tournés vers l'œil ; leurs bords sont doux et elles se déchirent en lambeaux en s'amincissant
    (`trailFs`).

- **Ponts des données le long d'un pont du catalogue** (`system/scenery-worker.ts`, `system/bridge-catalogue.ts`) : dans la scène
  proche, après les ponts du catalogue, chaque tablier des données (cellules de rues, puis OpenMapTiles), une fois ses moitiés jointes,
  perd ses tronçons qui longent un pont du catalogue construit (`clipNotables` ; le reste construit à part, un bout coupé n'est ni
  ouvert ni une branche). Les surfaces de pont le long du couloir sont écartées (`doublesNotable`). Compteur `stats().notableDoubles`.
  Le Golden Gate avait un second tablier au ras de l'eau sous sa travée de rive nord et des dalles sombres sous sa travée centrale.
  Le test de couloir de la couche lointaine (`onNotableBridge`) a déménagé dans `bridge-catalogue.ts` (même règle). Observé dans le film
  `promo-poi` (kerr-mini, 3 déc.) : 13 tabliers découpés ; validé à l'œil par Sam.

- **Pont de Normandie entier** (`system/ign-canopy.ts`, `system/bridge-surface-service.ts`) : le sol de la scène proche (`IgnLand`)
  vérifie contre le RGE ALTI un bloc LiDAR qui saute de plus de 30 m entre deux échantillons (`lidarSpiky`), et le RGE ALTI l'emporte
  là où ils s'écartent de plus de 15 m (`lidarYields`, la règle du relief du traceur) : le MNT LiDAR HD y contient le pont, 107 m au
  pied du pylône sud. Le profil d'un tablier (`BridgeContinuousProfile`) ne perd plus sa hauteur quand ses rampes atteignent la moitié
  du pont (il restait à ~6 m). Les deux pylônes sont entiers, le tablier à ~49 m au milieu (sonde `promo-bridges`, kerr-mini, 3 déc.).
  Coût : une requête RGE ALTI de plus par bloc à saut (non mesuré) ; tout tablier dont les rampes atteignent la moitié de sa longueur
  monte jusqu'au plafond de sa pente.
- **Bouts des tabliers sur le sol dessiné** (20 déc. 2026, `system/national.ts` `FineGround`, `system/ign-canopy.ts`
  `IgnLand.fineGround`, `system/scenery-worker.ts` `endHeight`/`abutEnd`) : le worker du décor pose les bouts fermés des tabliers
  (cellules de rues, OpenMapTiles, ponts du catalogue, raccords) proches du centre (≤ 1,5 km) sur le sol du niveau le plus fin du
  relief, celui que la page dessine et où l'appareil touche, non plus sur ses blocs de 5–7 m. Chargement nouveau : ≤ 48 tuiles z 17 par
  scène (`FINE_TILES`, 256² flottants ; les bouts à plus de 600 m du centre et de l'œil sur la moitié, `FINE_NEAR_M`), demandées par
  le worker — en France le LiDAR HD puis le RGE ALTI dans ses trous, par la porte
  de l'enquête (`SURVEY_RATE`, 12/s, pas de porte de plus) ; au Luxembourg et en Suisse les maillages ACT/swisstopo du niveau de la
  page (`luxTerrainLevel(17)`, `swissTerrainLevel(17)`) —, puis préparées comme la page prépare les siennes : rues nivelées avec les
  cellules du cache (`tile-decode.ts` « level », mêmes cellules que `streetBook`), eau intérieure aplanie (« flatten », la tuile z 13
  d'OpenMapTiles, une fois par URL). Aucune passe GPU, aucune ressource GPU, rien dans la boucle d'image. Compteurs `stats().fineEnds`,
  `fineTiles`, `abutMoved`. Coût CPU, réseau et temps de scène non mesurés (vu : 8–21 tuiles par scène sur les bouts célèbres en
  France, les 32 d'alors épuisées dans la ville de Luxembourg).
  **Le relevé abandonné le plus loin de la vue** (20 déc. 2026, `street-level-book.ts` option `far`, `earth-tiles.ts` : la distance de
  la tuile au centre des chargements, `cost`, sur le compte de son niveau) : des 48 relevés gardés (`SURVEYS_KEPT`, inchangé), le plus
  éloigné part le premier, et non plus le plus ancien. Dans la ville de Luxembourg, 48 tuiles à la fois attendaient leurs cellules
  (celles du bord de la fenêtre, dont les cellules ne viennent jamais) et les relevés abandonnés étaient ceux du pont sous la caméra,
  jamais nivelés à l'arrivée de leurs cellules : le sol dessiné y restait celui du relevé, 0,7–1 m au-dessus du sol nivelé où le
  worker pose les tabliers. Après : le Pont Rouge sud à −0,03…−0,17 m (avant −0,67…−1,03), Pomier au 20ᵉ lieu d'une série comme en
  visite seule (e2e `bridges-joints`, M1 Max). Mémoire inchangée ; coût du choix (48 distances par abandon) non mesuré.
- **Silhouette lointaine effacée sous les ponts** (`water-mask.ts` `bridgeMask`, `water-flatten.ts` `clearOverBridges`, opération
  `flatten` de `tile-decode.ts`, niveaux z 12–13) : la surface IGN tient les tabliers ; la silhouette (I6) en faisait une paroi du fond
  de la vallée au tablier, que le traceur (un rayon par bloc, là où le raster n'a que du ciel) dessinait en taches sombres sous Millau.
  Plus de taches (kerr-mini, beau temps et nuageux, 3 déc.) ; coût du décodage non mesuré ; z 11 non traité.
- **`shadeMark` à toute cadence** (`trace.wgsl`, `renderer.ts`, passe `earth shade (raster)` / `earth raster: left pixels`) : une marque
  raster d'une image passée où la visibilité de cette image ne couvre rien est ôtée (avec son estampille) ; `resolve` la gardait deux
  images (la règle de l'horizon) : un houppier laissait deux ou trois copies de lui-même dans le ciel d'un panoramique. Copies
  disparues (promo-runway, kerr-mini, 3 déc.) ; à la cadence 1, une passe plein écran de plus — coût non mesuré.

**Coûts non mesurés** : une grille de 81 lectures de sol par cellule lointaine à sa pose (CPU), un flottant de plus lu par voiture
(déjà dans l'enregistrement), un test et une projection de plus par sommet de traînée, l'échantillonnage tous les 15 m des tabliers
proches contre les ponts du catalogue construits (worker, à la construction de la scène).

## Annexe C — la matrice mesurée : chaque passe, chaque environnement, chaque machine (PLAN-REGLAGES-MACHINES A2)

Mesurée par l'e2e `tests/e2e/probes/pipeline-matrix.e2e.test.ts` (probe-perf). Chaque passage écrit
`docs/progress/pipeline-matrix/<machine>/matrix-<jour>.json`. `bun scripts/pipeline-matrix.ts --write` relie ensuite chaque libellé
mesuré à son site dans le code, tel que l'inventaire AST le lit (annexe A). `--check` échoue si une passe mesurée n'a pas de site,
ou si l'annexe n'est pas à jour. Lancer un passage : `E2E_HEADED=0 bun run e2e pipeline-matrix` sur ce Mac, ou
`bun scripts/remote.ts … pipeline-matrix` sur kerr-mini. `ENVS=orbit,j0` limite les environnements, `WITNESS=1` ajoute les
témoins de la règle 3.

Les chiffres valent pour leur machine, leur date, leur commit et l'état thermique du passage (voir le journal). Ce ne sont pas
des paliers bornés et soutenus au sens du J0 : c'est une carte, pas un verdict.

<!-- pipeline-matrix:begin (bun scripts/pipeline-matrix.ts --write) -->

_Généré par `bun scripts/pipeline-matrix.ts --write` depuis `docs/progress/pipeline-matrix/kerr-mini/matrix-2026-12-15.json`, `docs/progress/pipeline-matrix/m1max/matrix-2026-12-15.json`. Ne pas éditer à la main._

Chaque fichier : un passage de l'e2e `tests/e2e/probes/pipeline-matrix.e2e.test.ts` sur une machine. « GPU » : l'intervalle entre
deux fins de frame sur le GPU, profileur coupé (`__bh.gpu.frames()`, ce que lit le gouverneur : le temps d'une frame quand le GPU
est le goulot, pas son travail seul). « Images » : l'intervalle entre deux images neuves vu par la page. Puis chaque passe,
profileur allumé (médiane). La colonne « sorte » est lue près du libellé dans le code : sur Apple, les passes de **rendu** se
chevauchent et leur temps est un intervalle ; seuls les temps des passes de **calcul** leur sont propres. Mémoire : recensement
des allocations vivantes (`#vram`).
Compilations : celles que l'environnement a demandées depuis son réglage, dans l'état de cache de ce passage (à chaud sauf mention).

**L'orbite (E-ORB) de ces deux fiches n'est plus la vue de la scène** (note du 30 déc. 2026). La ligne `orbit` y regarde droit vers le bas,
assiette −86,6° : le défaut de la vue rendue après l'attente des shaders, corrigé ce jour-là. La scène regarde maintenant la chaîne
et l'horizon, comme elle a été composée. Ces chiffres, ceux de `couts-env` et du Kerr Bench d'avant le 30 décembre pour `orbit` restent vrais pour
la vue vers le bas ; ils ne se comparent pas aux suivants. La nouvelle vue n'a pas encore de fiche.

#### C.kerr-mini — kerr-mini, 2026-12-15 17:52 UTC, ``, 60 images

Note : run `20261215-184422-a2-matrix-mini3`, kiosque ; état thermique non écrit par ce passage (ajouté après) : nominal juste après (scripts/thermal.ts --all), non relevé avant. Témoins A/A et positif passés.

| environnement | code | GPU p50 / p95 [ms] | images p50 / p95 [ms] | mémoire [MiB] | compilations (froides, s) | pipelines créés | manque |
|---|---|---|---|---|---|---|---|
| orbit — low orbit, the Himalaya (assiette -86.6°, 400056 m) | E-ORB | 22.3 / 27.0 | 18.6 / 35.4 | 1365.1 | 0 (0, 0) | 101 | — |
| high — high flight, 9 km over the Alps (assiette 4.7°, 11094 m) | E-HAUT | 48.0 / 78.8 | 50.2 / 85.3 | 2106.8 | 28 (0, 4) | 162 | — |
| relief — low flight over the Alps (assiette 12.9°, 4212 m) | E-RELIEF | 41.3 / 44.8 | 37.9 / 49.6 | 2106.8 | 0 (0, 0) | 162 | — |
| j0 — J0 Toulon-Hyères, the coast (assiette 5.5°, 498 m) | E-VILLE/E-MER | 52.9 / 78.8 | 50.9 / 83.7 | 2231.5 | 0 (0, 0) | 164 | Earth data not settled at 60 s |
| sea — sea at Tarifa (assiette 3°, 1328 m) | E-MER | 62.5 / 89.9 | 66.5 / 97.8 | 2232.8 | 29 (0, 0) | 164 | — |
| night — Paris by night, 600 m (assiette 7.7°, 653 m) | E-NUIT | 64.7 / 75.5 | 64.5 / 123.5 | 2318.1 | 41 (0, 0) | 164 | — |
| storm — a storm over Tarifa (assiette 5.2°, 1927 m) | E-METEO | 75.3 / 87.6 | 77.5 / 88.4 | 2232.8 | 13 (0, 0) | 164 | — |
| moon — the Moon's plains (assiette 1.4°, null m) | E-ASTRE | 44.9 / 47.3 | 48.6 / 51.6 | 2288.8 | 11 (3, 64.6) | 186 | kernels asked after the data, still compiling at 60 s: the light probe, compute pipeline, 1 queued, stand-in env (none) |
| jupiter — Jupiter from orbit | E-ASTRE | 16.7 / 21.5 | 16.8 / 31.8 | 1757.8 | 3 (1, 49.4) | 207 | — |
| gargantua — Gargantua, the disk's close pass | E-ESP | 39.0 / 43.0 | 34.3 / 52.8 | 1527.3 | 5 (0, 1.9) | 212 | — |

| passe | sorte | site (AST) | orbit | high | relief | j0 | sea | night | storm | moon | jupiter | gargantua |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `display` | rendu | `src/renderer.ts:11938` | 17.1 | 33.3 | 29.4 | 38.9 | 49.3 | 38.2 | 50.0 | 41.5 | 12.9 | 25.9 |
| `ship: shading (MSAA)` | rendu | `src/ship.ts:3719` | 7.09 | 25.3 | 21.3 | 32.4 | 41.3 | 29.5 | 42.0 | 32.0 | 4.15 | 19.3 |
| `ship: thrusters and plasma` | rendu | `src/ship.ts:4022` |  | 24.1 | 20.4 | 30.1 | 40.5 | 28.8 | 41.2 |  |  |  |
| `ship: shadow map` | rendu | `src/ship.ts:3689` |  | 19.1 | 15.4 | 25.5 | 35.1 | 24.3 | 32.0 |  |  | 8.11 |
| `ship: motion` | rendu | `src/ship.ts:4170` | 6.96 |  |  |  |  |  |  | 31.1 | 0.57 | 16.9 |
| `sea surface` | rendu | `src/system/terrain-raster.ts:1007` |  |  |  | 18.1 | 28.8 |  | 28.2 |  |  |  |
| `body lite (raster)` | calcul | `src/renderer.ts:8517` |  |  |  |  |  |  |  | 20.0 |  |  |
| `clouds (half)` | calcul | `src/renderer.ts:8243` |  | 2.14 | 0.66 | 5.51 | 13.6 | 1.10 | 18.6 |  |  |  |
| `terrain raster visibility` | rendu | `src/system/terrain-raster.ts:1187` |  | 2.54 | 2.47 | 3.27 | 3.48 | 12.3 | 5.15 |  |  |  |
| `earth lite (raster)` | calcul | `src/renderer.ts:8540` |  | 6.17 | 4.19 | 8.00 | 8.78 | 10.8 | 4.69 |  |  |  |
| `terrain from the Sun` | rendu | `src/system/terrain-raster.ts:1472` |  | 3.30 | 3.19 | 4.21 | 5.45 | 10.8 | 9.31 |  |  |  |
| `trace` | calcul | `src/renderer.ts:8324` | 3.94 | 2.76 | 3.03 | 1.50 | 1.47 | 1.53 | 2.74 | 1.76 | 1.84 | 8.00 |
| `trees' shadow map` | ? | `src/renderer.ts:14516` |  | 0.50 | 3.92 | 1.68 | 7.11 |  | 3.12 |  |  |  |
| `earth water (raster)` | calcul | `src/renderer.ts:8573` |  | 0.41 | 0.88 | 6.22 | 2.76 | 0.62 | 2.75 |  |  |  |
| `earth lite: light` | calcul | `src/renderer.ts:8549` |  | 4.26 | 2.89 | 1.43 | 2.95 | 4.81 | 1.38 |  |  |  |
| `ship probe: mips` | calcul | `src/ship.ts:2589` | 1.94 | 0.07 | 0.06 | 0.05 | 0.04 | 0.22 | 0.05 | 0.04 | 0.86 | 4.68 |
| `ship: own mask` | rendu | `src/ship.ts:3972` |  | 2.15 | 1.62 | 2.59 | 3.39 | 4.50 | 3.73 |  |  |  |
| `taau` | calcul | `src/renderer.ts:9433` | 3.44 | 3.86 | 3.62 | 3.58 | 3.65 | 3.64 | 3.77 | 4.09 | 4.12 | 3.33 |
| `scenery raster cull` | ? | `src/renderer.ts:14467` |  | 0.82 | 1.97 | 1.29 | 2.00 | 3.21 | 0.61 |  |  |  |
| `earth water open (raster)` | calcul | `src/renderer.ts:8594` |  | 0.13 |  | 0.71 | 2.74 |  | 3.18 |  |  |  |
| `terrain surface cache` | ? | `src/renderer.ts:8118` |  | 2.12 | 3.17 | 1.23 | 1.55 | 1.36 | 1.53 |  |  |  |
| `earth water: finishing` | calcul | `src/renderer.ts:8605` |  | 0.17 | 0.20 | 2.85 | 2.26 | 0.09 | 2.73 |  |  |  |
| `aerial perspective` | calcul | `src/renderer.ts:8193` |  | 2.16 | 1.65 | 1.74 | 2.41 | 1.20 | 2.76 |  |  |  |
| `sea fft` | ? | `src/renderer.ts:8068` |  | 2.07 | 2.07 | 2.10 | 2.11 |  | 2.29 |  |  |  |
| `clouds' shadow map` | calcul | `src/renderer.ts:12463` | 0.10 | 0.24 | 0.19 | 0.48 | 1.59 | 0.09 | 2.27 |  |  |  |
| `ship probe: trace` | calcul | `src/renderer.ts:6650` | 0.56 | 1.00 | 1.16 | 0.86 | 0.76 | 0.67 | 0.92 | 0.72 | 0.64 | 2.23 |
| `temporal` | calcul | `src/renderer.ts:9256` | 2.00 | 1.85 | 1.80 | 1.74 | 1.73 | 1.82 | 1.74 | 1.70 | 1.93 | 1.17 |
| `earth horizons` | ? | `src/renderer.ts:8134` |  | 1.49 | 1.71 | 1.37 | 1.44 | 1.57 | 1.38 |  |  |  |
| `resolve` | ? | `src/renderer.ts:3741` | 1.00 | 0.95 | 0.92 | 0.80 | 0.92 | 0.99 | 0.81 | 1.39 | 0.94 | 0.66 |
| `earth lite: finishing` | calcul | `src/renderer.ts:8559` |  | 1.28 | 0.93 | 0.56 | 1.04 | 1.32 | 0.53 |  |  |  |
| `gather` | ? | `src/renderer.ts:3724` | 1.20 | 1.25 | 1.20 | 0.13 | 0.11 | 0.23 | 1.07 | 1.15 | 1.05 | 0.73 |
| `earth shore` | ? | `src/renderer.ts:8146` |  | 0.83 | 1.17 | 0.57 | 1.18 | 0.28 | 0.71 |  |  |  |
| `cockpit mask` | calcul | `src/renderer.ts:8019` |  | 1.06 | 1.00 | 0.98 | 1.02 | 0.97 | 1.06 |  |  |  |
| `stars` | calcul | `src/renderer.ts:9474` | 0.97 |  |  |  |  | 0.88 |  | 0.81 | 0.72 | 0.44 |
| `ship probe: GGX` | calcul | `src/ship.ts:2601` | 0.97 | 0.17 | 0.21 | 0.17 | 0.17 | 0.22 | 0.17 | 0.19 | 0.29 | 0.38 |
| `body raster heights` | ? | `src/renderer.ts:14159` |  |  |  |  |  |  |  | 0.96 |  |  |
| `stars (raster)` | calcul | `src/renderer.ts:8332` |  |  |  |  |  | 0.90 |  |  |  |  |
| `clouds' light volume` | calcul | `src/renderer.ts:12544` | 0.04 | 0.04 | 0.05 | 0.03 | 0.39 | 0.04 | 0.89 |  |  |  |
| `occlusion depth` | calcul | `src/renderer.ts:9640` | 0.60 | 0.80 | 0.68 | 0.54 | 0.57 | 0.70 | 0.55 | 0.53 | 0.44 | 0.39 |
| `clouds' history` | calcul | `src/renderer.ts:13432` |  | 0.65 | 0.64 | 0.55 | 0.57 | 0.62 | 0.61 |  |  |  |
| `ship probe: SH` | calcul | `src/ship.ts:2608` | 0.63 | 0.23 | 0.21 | 0.18 | 0.18 | 0.24 | 0.17 | 0.20 | 0.60 | 0.25 |
| `depth of field` | calcul | `src/renderer.ts:9914` |  |  |  |  |  |  |  |  |  | 0.62 |
| `bloom down 1` | ? | `src/renderer.ts:3764` | 0.59 | 0.60 | 0.57 | 0.56 | 0.55 | 0.57 | 0.55 | 0.55 | 0.52 | 0.38 |
| `lens flare meter` | calcul | `src/renderer.ts:9924` |  |  |  |  |  |  |  |  |  | 0.55 |
| `body from the Sun` | rendu | `src/system/terrain-raster.ts:1530` |  |  |  |  |  |  |  | 0.52 |  |  |
| `body raster visibility` | rendu | `src/system/terrain-raster.ts:1240` |  |  |  |  |  |  |  | 0.40 |  |  |
| `earth raster: left pixels` | calcul | `src/renderer.ts:8364` |  | 0.38 | 0.30 | 0.29 | 0.28 | 0.35 | 0.24 |  |  |  |
| `earth water: tiles` | calcul | `src/renderer.ts:8494` |  | 0.24 | 0.23 | 0.21 | 0.19 | 0.24 | 0.20 |  |  |  |
| `ship: into the scene` | calcul | `src/ship.ts:4237` | 0.03 | 0.18 | 0.16 | 0.14 | 0.15 | 0.17 | 0.14 | 0.23 | 0.03 | 0.19 |
| `light meter` | calcul | `src/renderer.ts:9948` | 0.21 | 0.17 | 0.17 | 0.15 | 0.14 | 0.17 | 0.14 | 0.11 | 0.18 |  |
| `sky ambient` | calcul | `src/renderer.ts:12626` | 0.11 | 0.21 | 0.15 | 0.11 | 0.09 | 0.17 | 0.07 |  |  |  |
| `bloom up 1` | ? | `src/renderer.ts:3788` | 0.10 | 0.08 | 0.07 | 0.06 | 0.06 | 0.08 | 0.06 | 0.07 | 0.08 | 0.09 |
| `bloom down 2` | ? | `src/renderer.ts:3764` | 0.09 | 0.09 | 0.08 | 0.08 | 0.08 | 0.09 | 0.08 | 0.08 | 0.08 | 0.07 |
| `sea surface resolve` | calcul | `src/system/terrain-raster.ts:1023` |  |  |  | 0.08 | 0.07 |  | 0.07 |  |  |  |

Mémoire, les plus gros créateurs par environnement :

- **orbit** (1365.1 MiB) : the Earth's relief map 8192×4096 (écrite par le GPU) 170.7 · earth tiles 144 · texture bc7-rgba-unorm-srgb 4096×4096×6 128 · orthophotos (écrite par le GPU) 101.3 · texture rgba16float 1440×810 (écrite par le GPU) 100.9 · imagery 2048 (écrite par le GPU) 85.3 · texture rgba16float 4096×2048 (écrite par le GPU) 85.3 · texture rgba16float 128×128×597 (écrite par le GPU) 74.6
- **high** (2106.8 MiB) : the Earth's relief map 8192×4096 (écrite par le GPU) 170.7 · earth tiles 144 · texture bc7-rgba-unorm-srgb 4096×4096×6 128 · world forests and OSM scenery 112 · orthophotos (écrite par le GPU) 101.3 · texture rgba16float 1440×810 (écrite par le GPU) 100.9 · imagery 2048 (écrite par le GPU) 85.3 · texture rgba16float 4096×2048 (écrite par le GPU) 85.3
- **relief** (2106.8 MiB) : the Earth's relief map 8192×4096 (écrite par le GPU) 170.7 · earth tiles 144 · texture bc7-rgba-unorm-srgb 4096×4096×6 128 · world forests and OSM scenery 112 · orthophotos (écrite par le GPU) 101.3 · texture rgba16float 1440×810 (écrite par le GPU) 100.9 · imagery 2048 (écrite par le GPU) 85.3 · texture rgba16float 4096×2048 (écrite par le GPU) 85.3
- **j0** (2231.5 MiB) : the Earth's relief map 8192×4096 (écrite par le GPU) 170.7 · earth tiles 144 · texture bc7-rgba-unorm-srgb 4096×4096×6 128 · world forests and OSM scenery 112 · texture rgba8unorm-srgb 2048×2048×5 (écrite par le GPU) 106.7 · orthophotos (écrite par le GPU) 101.3 · texture rgba16float 1440×810 (écrite par le GPU) 100.9 · imagery 2048 (écrite par le GPU) 85.3
- **sea** (2232.8 MiB) : the Earth's relief map 8192×4096 (écrite par le GPU) 170.7 · earth tiles 144 · texture bc7-rgba-unorm-srgb 4096×4096×6 128 · world forests and OSM scenery 112 · texture rgba8unorm-srgb 2048×2048×5 (écrite par le GPU) 106.7 · orthophotos (écrite par le GPU) 101.3 · texture rgba16float 1440×810 (écrite par le GPU) 100.9 · imagery 2048 (écrite par le GPU) 85.3
- **night** (2318.1 MiB) : the Earth's relief map 8192×4096 (écrite par le GPU) 170.7 · earth tiles 144 · texture bc7-rgba-unorm-srgb 4096×4096×6 128 · world forests and OSM scenery 112 · texture rgba8unorm-srgb 2048×2048×5 (écrite par le GPU) 106.7 · orthophotos (écrite par le GPU) 101.3 · texture rgba16float 1440×810 (écrite par le GPU) 100.9 · imagery 2048 (écrite par le GPU) 85.3
- **storm** (2232.8 MiB) : the Earth's relief map 8192×4096 (écrite par le GPU) 170.7 · earth tiles 144 · texture bc7-rgba-unorm-srgb 4096×4096×6 128 · world forests and OSM scenery 112 · texture rgba8unorm-srgb 2048×2048×5 (écrite par le GPU) 106.7 · orthophotos (écrite par le GPU) 101.3 · texture rgba16float 1440×810 (écrite par le GPU) 100.9 · imagery 2048 (écrite par le GPU) 85.3
- **moon** (2288.8 MiB) : the Earth's relief map 8192×4096 (écrite par le GPU) 170.7 · earth tiles 144 · texture bc7-rgba-unorm-srgb 4096×4096×6 128 · texture rgba8unorm-srgb 2048×2048×5 (écrite par le GPU) 106.7 · orthophotos (écrite par le GPU) 101.3 · texture rgba16float 1440×810 (écrite par le GPU) 100.9 · imagery 2048 (écrite par le GPU) 85.3 · texture rgba16float 4096×2048 (écrite par le GPU) 85.3
- **jupiter** (1757.8 MiB) : earth tiles 144 · texture rgba8unorm-srgb 2048×2048×5 (écrite par le GPU) 106.7 · orthophotos (écrite par le GPU) 101.3 · texture rgba16float 1440×810 (écrite par le GPU) 100.9 · imagery 2048 (écrite par le GPU) 85.3 · texture rgba16float 4096×2048 (écrite par le GPU) 85.3 · near mesh cells triangles 85.3 · texture rgba16float 128×128×597 (écrite par le GPU) 74.6
- **gargantua** (1527.3 MiB) : earth tiles 144 · texture rgba8unorm-srgb 2048×2048×5 (écrite par le GPU) 106.7 · orthophotos (écrite par le GPU) 101.3 · imagery 2048 (écrite par le GPU) 85.3 · texture rgba16float 4096×2048 (écrite par le GPU) 85.3 · near mesh cells triangles 85.3 · texture rgba16float 128×128×597 (écrite par le GPU) 74.6 · far buildings records 72

#### C.m1max — m1max, 2026-12-15 17:58 UTC, `536a4e643`, 60 images

Note : passage du 15 déc. ~19:15 UTC, ce Mac sans fenêtre ; état thermique non écrit par ce passage (ajouté après) : nominal au début, **« Trapping », état sérieux à la fin** (scripts/thermal.ts), d'autres sessions au travail. Témoin A/A **échoué** (10,1 → 12,6 ms, 25 %) : les lignes de la fin (nuit, orage, Lune, Gargantua) sont prises à chaud. Une carte, pas un verdict.

| environnement | code | GPU p50 / p95 [ms] | images p50 / p95 [ms] | mémoire [MiB] | compilations (froides, s) | pipelines créés | manque |
|---|---|---|---|---|---|---|---|
| orbit — low orbit, the Himalaya (assiette -86.6°, 400056 m) | E-ORB | 8.70 / 9.80 | 16.5 / 19.4 | 1365.6 | 0 (0, 0) | 102 | — |
| high — high flight, 9 km over the Alps (assiette 4.7°, 11092 m) | E-HAUT | 16.5 / 24.1 | 16.6 / 24.4 | 2006.3 | 28 (0, 2.5) | 163 | — |
| relief — low flight over the Alps (assiette 12.8°, 4211 m) | E-RELIEF | 12.8 / 21.1 | 16.7 / 32.6 | 2006.3 | 0 (0, 0) | 163 | — |
| j0 — J0 Toulon-Hyères, the coast (assiette 5.5°, 499 m) | E-VILLE/E-MER | 16.3 / 21.2 | 16.7 / 21.1 | 2129 | 0 (0, 0) | 165 | Earth data not settled at 60 s |
| sea — sea at Tarifa (assiette 2.2°, 1326 m) | E-MER | 16.8 / 27.4 | 16.9 / 32.5 | 2130.2 | 29 (0, 0) | 165 | — |
| night — Paris by night, 600 m (assiette 7.7°, 653 m) | E-NUIT | 87.6 / 105.9 | 86.9 / 153.2 | 2215.6 | 41 (0, 0) | 165 | Earth data not settled at 60 s |
| storm — a storm over Tarifa (assiette 3.9°, 1929 m) | E-METEO | 71.3 / 102.3 | 70.6 / 146.3 | 2130.2 | 13 (0, 0) | 165 | — |
| moon — the Moon's plains (assiette 1.4°, null m) | E-ASTRE | 48.8 / 55.9 | 50.2 / 51.0 | 2185.5 | 14 (0, 9.9) | 190 | — |
| jupiter — Jupiter from orbit | E-ASTRE | 17.0 / 26.8 | 16.6 / 34.5 | 1662.7 | 3 (0, 1.5) | 206 | — |
| gargantua — Gargantua, the disk's close pass | E-ESP | 37.7 / 65.5 | 33.6 / 52.7 | 1483.6 | 5 (0, 2.9) | 211 | — |

| passe | sorte | site (AST) | orbit | high | relief | j0 | sea | night | storm | moon | jupiter | gargantua |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `display` | rendu | `src/renderer.ts:11938` | 6.86 | 9.87 | 9.25 | 11.4 | 13.6 | 39.0 | 48.4 | 40.9 | 9.55 | 26.9 |
| `ship: shading (MSAA)` | rendu | `src/ship.ts:3719` | 4.32 | 7.93 | 7.39 | 9.85 | 11.5 | 33.4 | 42.6 | 33.5 | 3.95 | 20.7 |
| `ship: thrusters and plasma` | rendu | `src/ship.ts:4022` |  | 7.42 | 6.87 | 9.32 | 11.2 | 32.2 | 41.5 |  |  |  |
| `ship: motion` | rendu | `src/ship.ts:4170` | 1.39 |  |  |  |  |  |  | 32.6 | 2.25 | 17.9 |
| `ship: shadow map` | rendu | `src/ship.ts:3689` |  | 6.36 | 5.75 |  | 10.1 | 28.8 | 17.0 |  |  | 10.4 |
| `sea surface` | rendu | `src/system/terrain-raster.ts:1007` |  |  |  | 5.33 | 7.94 |  | 27.9 |  |  |  |
| `body lite (raster)` | calcul | `src/renderer.ts:8517` |  |  |  |  |  |  |  | 18.6 |  |  |
| `terrain raster visibility` | rendu | `src/system/terrain-raster.ts:1187` |  | 0.90 | 0.81 | 1.27 | 1.44 | 16.8 | 5.66 |  |  |  |
| `clouds (half)` | calcul | `src/renderer.ts:8243` |  | 0.31 | 0.23 | 0.99 | 2.24 | 1.21 | 15.0 |  |  |  |
| `earth lite (raster)` | calcul | `src/renderer.ts:8540` |  | 1.58 | 1.18 | 2.03 | 2.67 | 11.7 | 4.04 |  |  |  |
| `trace` | calcul | `src/renderer.ts:8324` | 3.45 | 1.26 | 1.64 | 1.10 | 0.87 | 3.83 | 4.50 | 2.52 | 1.79 | 11.2 |
| `terrain from the Sun` | rendu | `src/system/terrain-raster.ts:1472` |  | 0.90 | 0.89 | 1.20 | 0.94 | 10.2 | 6.54 |  |  |  |
| `ship probe: trace` | calcul | `src/renderer.ts:6650` | 0.89 | 0.72 | 0.87 | 0.58 | 0.58 | 1.20 | 2.14 | 1.23 | 1.16 | 6.45 |
| `ship: own mask` | rendu | `src/ship.ts:3972` |  | 0.20 | 0.27 | 0.21 | 0.70 | 5.46 | 3.27 |  |  |  |
| `earth water open (raster)` | calcul | `src/renderer.ts:8594` |  | 0.11 |  | 0.29 | 0.63 |  | 4.70 |  |  |  |
| `earth lite: light` | calcul | `src/renderer.ts:8549` |  | 1.06 | 0.73 | 0.38 | 1.00 | 4.47 | 0.99 |  |  |  |
| `aerial perspective` | calcul | `src/renderer.ts:8193` |  | 0.70 | 0.55 | 1.10 | 2.30 | 1.46 | 3.68 |  |  |  |
| `earth horizons` | ? | `src/renderer.ts:8134` |  |  | 1.24 |  | 1.74 | 3.20 | 2.77 | 2.70 |  |  |
| `taau` | calcul | `src/renderer.ts:9433` | 1.00 | 0.98 | 0.96 | 0.88 | 0.90 | 2.51 | 2.85 | 3.13 | 2.50 | 2.29 |
| `earth water: finishing` | calcul | `src/renderer.ts:8605` |  | 0.06 | 0.06 | 0.82 | 0.54 | 0.14 | 2.94 |  |  |  |
| `horizon bake` | ? | `src/renderer.ts:14814` |  |  |  |  |  |  |  | 2.85 |  |  |
| `body raster heights` | ? | `src/renderer.ts:14159` |  |  |  |  |  |  |  | 2.81 |  |  |
| `stars (raster)` | calcul | `src/renderer.ts:8332` |  |  |  |  |  | 2.60 | 2.54 |  |  |  |
| `terrain surface cache` | ? | `src/renderer.ts:8118` |  | 0.39 | 1.67 | 0.34 | 0.29 | 1.28 | 2.00 |  |  |  |
| `ship probe: mips` | calcul | `src/ship.ts:2589` | 1.84 | 0.03 | 0.03 | 0.03 | 0.03 | 0.07 | 0.07 | 0.07 | 0.10 | 0.07 |
| `scenery raster cull` | ? | `src/renderer.ts:14467` |  | 0.12 | 0.35 | 0.21 | 0.42 | 1.78 | 0.28 |  |  |  |
| `earth water (raster)` | calcul | `src/renderer.ts:8573` |  | 0.21 | 0.33 | 1.76 | 0.72 | 0.87 | 1.48 |  |  |  |
| `resolve` | ? | `src/renderer.ts:3741` | 0.27 | 0.17 | 0.18 | 0.07 | 0.07 | 0.21 | 0.62 | 1.49 | 0.95 | 0.44 |
| `temporal` | calcul | `src/renderer.ts:9256` | 0.67 | 0.45 | 0.46 | 0.44 | 0.44 | 1.30 | 1.28 | 1.20 | 1.45 | 0.54 |
| `earth shore` | ? | `src/renderer.ts:8146` |  | 0.29 | 0.19 | 0.21 | 0.47 | 0.35 | 1.33 |  |  |  |
| `earth lite: finishing` | calcul | `src/renderer.ts:8559` |  | 0.36 | 0.28 | 0.18 | 0.43 | 1.19 | 0.64 |  |  |  |
| `clouds' shadow map` | calcul | `src/renderer.ts:12463` | 0.02 | 0.13 | 0.03 | 0.24 | 0.41 | 0.07 | 1.18 |  |  |  |
| `trees' shadow map` | ? | `src/renderer.ts:14516` |  | 0.04 | 0.59 | 0.13 | 0.83 |  | 0.91 |  |  |  |
| `gather` | ? | `src/renderer.ts:3724` | 0.30 | 0.17 | 0.18 | 0.06 | 0.07 | 0.15 | 0.56 | 0.69 | 0.81 | 0.42 |
| `ship probe: SH` | calcul | `src/ship.ts:2608` | 0.34 | 0.23 | 0.21 | 0.23 | 0.23 | 0.62 | 0.62 | 0.62 | 0.78 | 0.65 |
| `sea fft` | ? | `src/renderer.ts:8068` |  | 0.27 |  | 0.30 | 0.30 |  | 0.74 |  |  |  |
| `body from the Sun` | rendu | `src/system/terrain-raster.ts:1530` |  |  |  |  |  |  |  | 0.61 |  |  |
| `cockpit mask` | calcul | `src/renderer.ts:8019` |  | 0.24 | 0.32 | 0.26 | 0.25 | 0.27 | 0.61 |  |  |  |
| `ship probe: GGX` | calcul | `src/ship.ts:2601` | 0.27 | 0.15 | 0.16 | 0.15 | 0.15 | 0.53 | 0.52 | 0.52 | 0.54 | 0.55 |
| `clouds' light volume` | calcul | `src/renderer.ts:12544` | 0.02 | 0.02 | 0.02 | 0.02 | 0.12 | 0.06 | 0.55 |  |  |  |
| `clouds' history` | calcul | `src/renderer.ts:13432` |  | 0.21 | 0.28 | 0.23 | 0.14 | 0.43 | 0.45 |  |  |  |
| `depth of field` | calcul | `src/renderer.ts:9914` |  |  |  |  |  |  |  |  |  | 0.42 |
| `sky ambient` | calcul | `src/renderer.ts:12626` | 0.11 | 0.09 | 0.10 | 0.08 | 0.08 | 0.40 | 0.25 |  |  |  |
| `lens flare meter` | calcul | `src/renderer.ts:9924` |  |  |  |  |  |  |  |  |  | 0.36 |
| `body raster visibility` | rendu | `src/system/terrain-raster.ts:1240` |  |  |  |  |  |  |  | 0.35 |  |  |
| `bloom down 1` | ? | `src/renderer.ts:3764` | 0.13 | 0.10 | 0.10 | 0.10 | 0.10 | 0.30 | 0.30 | 0.30 | 0.30 | 0.15 |
| `occlusion depth` | calcul | `src/renderer.ts:9640` | 0.10 | 0.06 | 0.06 | 0.07 | 0.07 | 0.15 | 0.22 | 0.17 | 0.18 | 0.21 |
| `stars` | calcul | `src/renderer.ts:9474` | 0.11 |  |  |  |  | 0.20 | 0.20 | 0.20 | 0.15 | 0.05 |
| `bloom down 2` | ? | `src/renderer.ts:3764` | 0.05 | 0.05 | 0.05 | 0.05 | 0.05 | 0.17 | 0.17 | 0.17 | 0.17 | 0.17 |
| `ship: into the scene` | calcul | `src/ship.ts:4237` | 0.02 | 0.04 | 0.04 | 0.04 | 0.04 | 0.10 | 0.10 | 0.12 | 0.04 | 0.07 |
| `bloom down 3` | ? | `src/renderer.ts:3764` | 0.04 | 0.03 | 0.03 | 0.03 | 0.03 | 0.12 | 0.12 | 0.12 | 0.12 | 0.07 |
| `earth raster: left pixels` | calcul | `src/renderer.ts:8364` |  | 0.05 | 0.05 | 0.05 | 0.06 | 0.12 | 0.11 |  |  |  |
| `earth water: tiles` | calcul | `src/renderer.ts:8494` |  | 0.02 | 0.02 | 0.03 | 0.02 | 0.05 | 0.06 |  |  |  |
| `light meter` | calcul | `src/renderer.ts:9948` | 0.03 | 0.03 | 0.03 | 0.03 | 0.02 | 0.05 | 0.05 | 0.05 | 0.05 |  |
| `sea surface resolve` | calcul | `src/system/terrain-raster.ts:1023` |  |  |  | 0.03 | 0.02 |  | 0.05 |  |  |  |

Mémoire, les plus gros créateurs par environnement :

- **orbit** (1365.6 MiB) : the Earth's relief map 8192×4096 (écrite par le GPU) 170.7 · earth tiles 144 · texture bc7-rgba-unorm-srgb 4096×4096×6 128 · texture rgba16float 1400×875 (écrite par le GPU) 105.9 · orthophotos (écrite par le GPU) 101.3 · imagery 2048 (écrite par le GPU) 85.3 · texture rgba16float 4096×2048 (écrite par le GPU) 85.3 · texture rgba16float 128×128×597 (écrite par le GPU) 74.6
- **high** (2006.3 MiB) : the Earth's relief map 8192×4096 (écrite par le GPU) 170.7 · earth tiles 144 · texture bc7-rgba-unorm-srgb 4096×4096×6 128 · world forests and OSM scenery 112 · orthophotos (écrite par le GPU) 101.3 · imagery 2048 (écrite par le GPU) 85.3 · texture rgba16float 4096×2048 (écrite par le GPU) 85.3 · near mesh cells triangles 85.3
- **relief** (2006.3 MiB) : the Earth's relief map 8192×4096 (écrite par le GPU) 170.7 · earth tiles 144 · texture bc7-rgba-unorm-srgb 4096×4096×6 128 · world forests and OSM scenery 112 · orthophotos (écrite par le GPU) 101.3 · imagery 2048 (écrite par le GPU) 85.3 · texture rgba16float 4096×2048 (écrite par le GPU) 85.3 · near mesh cells triangles 85.3
- **j0** (2129 MiB) : the Earth's relief map 8192×4096 (écrite par le GPU) 170.7 · earth tiles 144 · texture bc7-rgba-unorm-srgb 4096×4096×6 128 · world forests and OSM scenery 112 · texture rgba8unorm-srgb 2048×2048×5 (écrite par le GPU) 106.7 · orthophotos (écrite par le GPU) 101.3 · imagery 2048 (écrite par le GPU) 85.3 · texture rgba16float 4096×2048 (écrite par le GPU) 85.3
- **sea** (2130.2 MiB) : the Earth's relief map 8192×4096 (écrite par le GPU) 170.7 · earth tiles 144 · texture bc7-rgba-unorm-srgb 4096×4096×6 128 · world forests and OSM scenery 112 · texture rgba8unorm-srgb 2048×2048×5 (écrite par le GPU) 106.7 · orthophotos (écrite par le GPU) 101.3 · imagery 2048 (écrite par le GPU) 85.3 · texture rgba16float 4096×2048 (écrite par le GPU) 85.3
- **night** (2215.6 MiB) : the Earth's relief map 8192×4096 (écrite par le GPU) 170.7 · earth tiles 144 · texture bc7-rgba-unorm-srgb 4096×4096×6 128 · world forests and OSM scenery 112 · texture rgba8unorm-srgb 2048×2048×5 (écrite par le GPU) 106.7 · orthophotos (écrite par le GPU) 101.3 · imagery 2048 (écrite par le GPU) 85.3 · texture rgba16float 4096×2048 (écrite par le GPU) 85.3
- **storm** (2130.2 MiB) : the Earth's relief map 8192×4096 (écrite par le GPU) 170.7 · earth tiles 144 · texture bc7-rgba-unorm-srgb 4096×4096×6 128 · world forests and OSM scenery 112 · texture rgba8unorm-srgb 2048×2048×5 (écrite par le GPU) 106.7 · orthophotos (écrite par le GPU) 101.3 · imagery 2048 (écrite par le GPU) 85.3 · texture rgba16float 4096×2048 (écrite par le GPU) 85.3
- **moon** (2185.5 MiB) : the Earth's relief map 8192×4096 (écrite par le GPU) 170.7 · earth tiles 144 · texture bc7-rgba-unorm-srgb 4096×4096×6 128 · texture rgba8unorm-srgb 2048×2048×5 (écrite par le GPU) 106.7 · orthophotos (écrite par le GPU) 101.3 · imagery 2048 (écrite par le GPU) 85.3 · texture rgba16float 4096×2048 (écrite par le GPU) 85.3 · near mesh cells triangles 85.3
- **jupiter** (1662.7 MiB) : earth tiles 144 · texture rgba8unorm-srgb 2048×2048×5 (écrite par le GPU) 106.7 · orthophotos (écrite par le GPU) 101.3 · imagery 2048 (écrite par le GPU) 85.3 · texture rgba16float 4096×2048 (écrite par le GPU) 85.3 · near mesh cells triangles 85.3 · texture rgba16float 1200×750 (écrite par le GPU) 77.8 · texture rgba16float 128×128×597 (écrite par le GPU) 74.6
- **gargantua** (1483.6 MiB) : earth tiles 144 · texture rgba8unorm-srgb 2048×2048×5 (écrite par le GPU) 106.7 · orthophotos (écrite par le GPU) 101.3 · imagery 2048 (écrite par le GPU) 85.3 · texture rgba16float 4096×2048 (écrite par le GPU) 85.3 · near mesh cells triangles 85.3 · texture rgba16float 128×128×597 (écrite par le GPU) 74.6 · far buildings records 72

<!-- pipeline-matrix:end -->
