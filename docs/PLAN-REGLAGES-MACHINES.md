# PLAN-REGLAGES-MACHINES — le bon réglage pour chaque machine et chaque lieu, des compilations prévues, des films vrais

**Écrit le 4 décembre 2026 (04:45 UTC), à la demande de Sam. Réorienté le 9 décembre 2026 (§0 bis) : le pipeline par machine,
deux pipelines à la fin (grosse machine, petite machine), l'iPad dans le lab. Réorienté de nouveau le 15 décembre 2026 (§0 quinquies) :
jouable partout, au-dessus d'un plancher de cadence, des compilations prévues et des attentes jouables ; cinq chantiers A–E, l'iPad en
pause. État : chantier A à ouvrir (lot A0) ; le travail iPad du 9–10 déc. (M2) est dans le worktree, non fusionné.**
**Mode (décision de Sam, 15 déc.) : normal pour le chantier A, speed pour les chantiers B, C et D.**

Références : [stratégie](ANALYSE-STRATEGIE-RENDU-2026-11-03.md) §8 (contrat de performances), §19 (expérience continue), §24
(paliers bornés et soutenus) ; [J0-CONTRAT](J0-CONTRAT.md) ; [GRAPHICS-PIPELINE](GRAPHICS-PIPELINE.md) §5 (profils et compilation),
§7 (parcours joueur), §8 (mesurer) ; [PLAN-J7-FLUIDITE](PLAN-J7-FLUIDITE.md) (à-coups) ; [PLAN-CHARGEMENT-MONDE](PLAN-CHARGEMENT-MONDE.md) ;
[VIDEOS-PROMO](VIDEOS-PROMO.md) et [PLAN-VIDEOS-PROMO](PLAN-VIDEOS-PROMO.md) ; [WEBGPU-MATERIELS](WEBGPU-MATERIELS.md) ; [E2E](E2E.md),
[E2E-VOLS](E2E-VOLS.md).

---

## 0. La demande et les décisions de Sam (4 décembre 2026)

> « Optimisation réglages/config, shaders, compilations prédictives… Par la suite, on fera un outil qui analyse les images et les
> réglages pour trouver les meilleurs réglages (qualité et performances) sur ce Mac et sur le Mac mini (et d'autres ordis plus tard),
> pour pouvoir appliquer à chaque environnement de jeu les meilleurs réglages par rapport à chaque config machine, et cet outil
> promo-video servira. À la fin, le but c'est que les vidéos de promo soient belles mais reflètent le vrai jeu sur ce Mac et le Mac
> mini. Ces analyses nous amèneront sûrement à modifier les shaders, les automatisations de compilation de shader (prévisions) pour
> passer de manière fluide d'un endroit à un autre. Mais aussi peut-être à devoir trouver des stratégies (vidéos d'attente sur rail
> pendant téléchargement et compilation). »

Décisions prises à l'écriture du plan :

| # | Question | Décision de Sam |
|---|---|---|
| D1 | Comment les réglages trouvés arrivent chez le joueur | **Profils automatiques et proposés.** Le jeu reconnaît la machine et applique d'office, en mode Jeu automatique, le profil mesuré pour chaque environnement. Sur une machine inconnue, il propose le profil le plus proche sans l'imposer (règle du 15 nov.). Un réglage changé à la main reste celui du joueur (audit M8). |
| D2 | Qui juge la qualité | **Les métriques, puis l'œil de Sam.** Les métriques automatiques éliminent les mauvais candidats. Sam tranche les derniers en A/B à l'aveugle. Ses votes calent ensuite les seuils des métriques. |
| D3 | Ce que veut dire « la promo reflète le vrai jeu » | **Les réglages réels, filmés image par image.** Un film « M1 Max » ou « kerr-mini » est tourné image par image avec exactement le profil que le joueur a sur cette machine dans chaque environnement, à la cadence du jeu. Le carton dit la machine et le profil, et un film témoin en temps réel l'accompagne. |
| D4 | Que montrer pendant une longue attente (compilation, téléchargement) | **Pas encore décidé.** Sam répondra sur des données : quand on saura mesurer et prédire les longues attentes des parcours réels. « Sûrement un mélange » des rails dans le moteur, des vidéos pré-rendues et d'un secours. Question Q11, lot RM11. |

## 0 bis. La demande du 9 décembre 2026 : un pipeline par classe de machine

> « Le jeu est beau, performant sur les ordis les plus puissants ; sur d'autres, c'est lent, et sur plein d'autres (Windows,
> iPad) ça crashe à cause du GPU. J'ai un iPad M1 branché à kerr-mini, on va l'inclure dans les machines. […] Il faut mesurer
> les coûts de chaque shader, leurs tailles, la mémoire utilisée, le nombre de textures/buffers […] et le coût de l'addition des
> shaders. […] À la fin, il y aura deux pipelines graphiques : machine haut de gamme / petite machine, chacun avec ses réglages.
> Sur Terre, c'est la Terre raster (jamais tracée), sauf s'il y a une raison que je ne comprends pas. »

Ce que cela change au plan : il ne s'agit plus seulement de **choisir des réglages** (RM0–RM7) dans un pipeline fixe, mais
d'**avoir deux pipelines** — le pipeline principal (haut de gamme) et un pipeline allégé (petite machine : iPad, iGPU,
Windows modestes) — dont le contenu sera décidé **sur des mesures**, puis de régler chacun par machine et par environnement
(RM5–RM7 s'appliquent alors à chacun). Le pipeline actuel a été construit passe après passe, chacune ajoutée tant que le M1 Max
la tenait, sans optimisation croisée : la mesure du coût de leur **addition** (et pas seulement de chacune seule) est au cœur
du travail. Trois phases, dans l'ordre de Sam :

| Phase | Ce qu'elle produit | Machines | Lots existants repris |
|---|---|---|---|
| **M1 — Cartographier et mesurer 100 % du pipeline** | Pour chaque passe et chaque pipeline : coût GPU (par passe, par image, par environnement), taille du code (WGSL, noyaux spécialisés), temps de compilation à froid/à chaud, **mémoire** (chaque texture et buffer vivants : nombre, format, octets, qui l'a créé), nombre de liaisons (textures, buffers, échantillonneurs par étage), soumissions et passes par image ; puis le **coût de l'addition** : retrait passe par passe depuis l'image complète et ajout passe par passe depuis un minimum (marginal contre cumulé, les paires qui interagissent), et le **coût de présence** d'un code (Apple paie les registres d'un noyau pour le code qu'il contient, même non exécuté). | ce Mac (M1 Max), kerr-mini, iPad | RM0, RM2, RM8 ; GRAPHICS-PIPELINE §3–§5, `pipeline-inventory --sizes`, `gpuprof`, `vram.ts` |
| **M2 — Faire tourner le jeu sur l'iPad, puis le pipeline allégé** | La cause du plantage (§0 ter), sa correction ; la reprise du jeu après une perte du GPU ; puis la définition du **pipeline allégé** à partir des fiches de M1 (ce qu'on retire, ce qu'on remplace par une version plus légère, ce qu'on amortit), son contrat (même monde, mêmes données, mêmes contrats WGS84 et de sol), sa sélection au démarrage (classe de machine), ses tests | iPad d'abord, puis kerr-pc (Windows), un iGPU si disponible | RM7 (sélection), RM10 (moins de noyaux) |
| **M3 — Recherche de pointe sur le pipeline principal** | Un état de l'art daté (sources primaires) et, pour chaque piste, son gain maximal lu dans les fiches de M1 (règle 1) avant tout lot : fusion de passes qui relisent les mêmes cibles, tables partagées (air, lumière), demi-précision (`shader-f16`, offert par le M1 Max comme par l'iPad) contre la pression de registres, classification de l'écran par tuiles et lancements indirects (déjà décidés le 13 nov.), compilation et spécialisation (constantes surchargeables contre bits de clé), mémoire (formats, ASTC/BC partout, alias de cibles), qualité (stabilité temporelle, sondes RM3). Chaque piste devient un lot mesuré A/B, jamais une promesse. | ce Mac, kerr-mini | RM3, RM10 ; stratégie §8, §18 |

**À la fin** : deux pipelines, « haut de gamme » et « petite machine », chacun avec ses profils par environnement (§4), choisis
par la classe de machine (D1 reste : appliqués d'office en mode Jeu automatique, proposés sur une machine inconnue).

**La Terre tracée (question de Sam).** État du code (GRAPHICS-PIPELINE §5.1, relu le 9 déc.) : près du sol, la Terre est raster
(le repli tracé du vol bas a été retiré, décision du 15 nov.) ; **restent tracés** (1) la Terre **au-dessus de 100 km** (orbite :
le noyau `main` fait tout), (2) **le marcheur sur la Terre** (`terrainRasterEligible` : `!walking` — 54,8 ms tracé sur kerr-mini à
Chamonix le 15 nov.), et (3) en raster, `main` dessine encore **le ciel** (et le loin) à chaque image. M1 mesure ce que coûte ce
reste (y compris le coût de présence du code du sol tracé dans les noyaux raster) ; la question Q16 (§6) demande à Sam si
l'orbite et le marcheur doivent passer au raster. La transition espace → orbite → atterrissage n'impose pas le tracé : le raster
couvre déjà la rentrée jusqu'à 100 km ; c'est un choix de bascule, à mesurer.

## 0 ter. L'iPad : premiers relevés (9 décembre 2026, 00:44–01:05 UTC ; les noms des runs sont à l'heure de Paris)

Machine : iPad Pro 12,9" M1 (`iPad13,8`, 8 Go, GPU M1 8 cœurs — le même GPU que kerr-mini), iOS 27.2.1, Safari 27.2, branché en
USB au mini, piloté par `safaridriver` (`scripts/ipad.ts`, nouvelle commande `diag`, [IPAD-TESTS](IPAD-TESTS.md)). Site publié
`a1b2741`/`034a2db` (le rapport du jeu dit `034a2db`). Adaptateur : 44 textures échantillonnées et 44 buffers de stockage par
étage, textures 16 384, buffers 1 Gio, `shader-f16`, `timestamp-query`, ASTC et BC ; **pas de `subgroups`**. Canevas du jeu
1123 × 802 (palier « apple · 8 GB · touch »). Six essais `diag` (runs `20261209-014712` à `-020305`, `remote-results/`) :

| Essai | Scénario | Ce qui s'est passé |
|---|---|---|
| 1 | titre → Artemis à froid, 150 s | **tient** : 24–28 images/s, GPU 25–30 ms ; `main` compilé en 23,5 s avant la première image, `env` 10 s |
| 2 | titre → Artemis (à chaud) → Ranger à 400 m sur Toulon | **GPU perdu ~10 s après le démarrage, dans l'espace, avant la mise en vol** |
| 3 | titre → Artemis → Ranger à 400 m sur Toulon | les noyaux du sol raster compilés un à un (`main` Terre 15,9 s, `shade` 18,1 s ; des images à 0,4–1,4 image/s pendant ce temps) ; **GPU perdu 1,1 s après l'arrivée de `shade`** |
| 4 | titre → Artemis → F-35 à 600 m sur Toulon (images/s affichées) | 13 images/s, 75 ms au crépuscule de Toulon ; **GPU perdu 1,4 s après `discs`** ; train du F-35 cédé (il planait pendant les compilations) |
| 5 | titre → Artemis (puis F-35 gelé) | **GPU perdu 250 ms après la première image d'Artemis** (images de 398, 112, 39, 70 ms) ; le message « problème GPU, téléchargez le diagnostic » vu par Sam |
| 6 | Artemis chargé directement (sans titre) → F-35 gelé à 1 500 m sur Toulon | Terre à 18–25 ms par image, puis 50–60 ms, **deux images de 4,2 s et 2,3 s**, **GPU perdu 160 ms après l'arrivée de `shade`** (`features 1677730528`) |

Ce qui est établi (observé ; perte dans 5 essais sur 6) :

1. **La perte est rapportée par Safari avec la raison `destroyed` et sans message.** Le jeu prend cette raison pour sa propre
   libération de la page (`renderer.ts`, `lost.then` : `"destroyed"` → `"released"`, `onLost` non appelé) : **il ne reprend
   pas**. Il continue à 60 images/s sur un appareil mort (GPU 0 ms, `createTexture`/`createShaderModule` refusés) : **l'image se
   fige et la barre du haut devient transparente** (vu par Sam). C'est un défaut du jeu, indépendant de la cause de la perte :
   la reprise après perte (PLAN-MONDE M2) n'est jamais déclenchée sur Safari.
   **Corrigé le 9 déc. (M2 lot 1)** : `src/gpu-loss.ts` — la page marque chaque appareil qu'elle détruit elle-même
   (`markReleased` : sa fermeture, un démarrage abandonné ; `markSimulated` : `__bh.gpu.lose()`), et toute autre perte est
   une vraie perte, reprise, quelle que soit la raison du navigateur ; le diagnostic l'écrit `device-lost:<raison>:<sorte>`.
   Preuves : `tests/gpu-loss.test.ts` (5 cas ; l'ancienne règle échoue le cas de l'iPad) ; e2e `gpu-loss-browser` sur
   kerr-mini — `__bh.gpu.lose("browser")` (appareil détruit sans marque, rapporté `destroyed` comme sur l'iPad) **repris**,
   `lose("released")` (la fermeture de la page) **non repris** ; **témoin négatif** : l'ancienne règle remise, l'e2e échoue
   (aucune reprise en 90 s, run `20261209-021427`) ; `gpu-recovery`, `gpu-recovery-hold`, `gpu-startup` (18) inchangés, verts.
   **Sur l'iPad (même jour, serveur du lab sur kerr-mini par Tailscale, §0 quater)** : la reprise se déclenche, mais **Safari ne
   rend plus aucun adaptateur à la page après une vraie perte** (6 demandes sur 8 s, toutes nulles), alors que sur une page
   saine il en rend à chaque demande, même à côté d'un appareil vivant ou juste après un `destroy()` (sonde `ipad.ts adapters` ;
   une destruction par la page donne d'ailleurs la même signature, `destroyed` et message vide). **Second lot** : `adapterPatiently`
   (6 demandes, ~8 s), puis, le vol sauvé, **le rechargement sur `#resume=1`** — le vol repris aussitôt, sans titre, l'adresse
   nettoyée ; deux tels rechargements en cinq minutes au plus, ensuite la page de rechargement. Preuves : `tests/gpu-loss.test.ts`
   (11) ; e2e `gpu-loss-reload` (Chrome, `requestAdapter` rendu nul) — rechargé, 400 km retrouvés, `device-recovery-resumed` ;
   autosauvegarde coupée : pas de rechargement ; **témoin négatif** (le rechargement retiré : l'e2e échoue, aucune nouvelle page
   en 60 s) ; les 22 e2e de perte et de démarrage verts. **Sur l'iPad** (run `20261209-024940`) : perte → rechargement → F-35
   repris sur Toulon → perte ~24 s plus tard → rechargement → reperte → abandon propre, la page de rechargement offerte. La
   chaîne de reprise est complète ; **la perte se reproduit à chaque entrée du sol raster de Toulon** : sa cause est le lot 2.
2. **Sur la Terre basse, la perte suit de 0,2 à 1,4 s l'entrée en service du noyau `shade`** (ou du dernier noyau du sol) —
   essais 3, 4, 6 —, après des images de plusieurs secondes (essai 6). Hypothèses à départager en M2, par ordre de plausibilité :
   (a) une soumission trop longue tuée par le chien de garde du GPU d'iOS (images de 2–4 s juste avant) ; (b) la mémoire (le sol
   raster, l'eau, les tuiles IGN et le décor alloués d'un coup ; iOS tue le processus GPU de Safari bien avant 8 Go) ; (c) un
   défaut du compilateur Metal d'iOS sur ce noyau. **Aucune n'est prouvée.**
3. **Une perte au démarrage dans l'espace** (essais 2 et 5), chaque fois qu'une page de titre venait d'être quittée 1,5 s plus
   tôt : possiblement un artefact du test (deux appareils WebGPU l'un après l'autre) ; en chargement direct (essai 6), l'espace a
   tenu. À refaire plusieurs fois en chargement direct avant d'en conclure.
4. Compilations sur l'iPad à froid : `main` 23,5 s (espace) et 15,9 s (Terre), `shade` 18,1 s, `env` 10–11 s ; à chaud 0,2–0,5 s.

Prochaines étapes (M2, lot 1) : corriger la reprise (une perte que la page n'a pas demandée — drapeau posé par `release()` —
déclenche toujours la reprise ; invariant et témoins positif/négatif, règle 3) ; puis départager (a)/(b)/(c) sur l'iPad : le
recensement des ressources GPU (octets vivants par créateur), les horodatages par passe (`timestamp-query` existe sur l'iPad),
une soumission par passe pour isoler celle qui dure, et la bissection par les leviers existants (échelle, eau, décor, ombres).

**Lot 2 — la cause (9 déc. 2026, 03:00–04:10 UTC, runs `ipad-*` sur kerr-mini, serveur du worktree)** :

- **Ce n'est pas la durée des images** : à basse résolution la perte vient aussi ; l'avion figé sur Toulon à 60 images/s
  (`ipad-frozen`, images de 45–50 ms puis de 16 ms) perd le GPU ~1,5 s après l'arrivée du décor. Ce n'est pas non plus le vol.
- **Ce n'est ni un noyau ni une passe du décor** : chacun des leviers (`sceneryTraceOn`, `shadeKernel` off ou compilé seul,
  `sceneryKernelOn`, `nearCellsOn`, `farBuildingsOn`, `sceneryRasterOn`, arbres proches, imposteurs, ombres) coupé seul : perte
  2 fois sur 2. **Seul `earthScenery = "off"` la supprime** (2 sur 2, 130 s chacun) : il est le seul à ne pas construire la scène.
- **Le journal des appels WebGPU** (`#vram`, `__bh.bench.gpuOps`, l'appelant de chaque gros appel anonyme) montre l'arrivée de
  la scène en ~40 ms : `world forests and OSM scenery` 64 Mio, `far buildings records` 72 Mio, `near mesh cells` 85 + 43 Mio,
  `scenery raster instances` 32 Mio, voitures, lampadaires, carte d'ombre des arbres 32 Mio — ~340 Mio d'un coup —, puis la
  perte. Les allocations recensées montent alors à ~1,6–1,9 Gio (les 30 premières lignes : 1,25 Gio). Le journal Safari dit
  `GPUProcessProxy::gpuProcessExited: reason=Crash`, sans rapport jetsam ni `.ips`.
- **Témoin positif de la mémoire** (`ipad-ballast-toulon`) : Toulon **sans décor** (base 1 117 Mio recensés, tenait 130 s),
  plus un lest de 256 Mio effacé par le GPU toutes les 8 s : **perte quand le total recensé passe ~1,9–2,1 Gio**. Dans l'espace,
  le même lest était monté à 3,8 Gio avant que la session ne meure : la limite porte sur l'empreinte du processus GPU, dont le
  recensement ne voit pas tout (pipelines compilés — les noyaux spécialisés de la Terre font 50–290 k caractères —, copies de
  transit des `writeTexture`, surfaces du canevas).
- **Mais la perte est aléatoire** (04:13–04:35 UTC) : le décor « balanced » perd aussi, à ~1,36 Gio recensés seulement, sous
  le seuil du lest ; « tous les leviers du décor coupés ensemble » perd une fois (~3 s après l'arrivée de la scène, +16 Mio
  seulement) et tient 150 s l'autre ; le décor complet, avion figé, perd une fois (`ipad-frozen`) et tient 150 s l'autre
  (`ipad-destroys`). Les essais « un levier à la fois » (un ou deux passages chacun) ne prouvent donc rien levier par levier ;
  seul « décor off » a tenu à chaque fois (2 sur 2). Les runs qui ont tenu ont suivi le signalement par Sam des fenêtres Safari
  accumulées (une par session WebDriver, que iPadOS garde) : **la mémoire libre de tout l'iPad**, pas seulement celle du jeu, est
  désormais la première hypothèse — une allocation Metal refusée sous pression, qui ferait planter le processus GPU (`Crash`,
  sans jetsam). Rien de prouvé : il faut des séries (5 passages par configuration, les fenêtres fermées et comptées), et
  `destroyBuffer`/`destroyTexture` sont au journal pour l'hypothèse concurrente (un tampon libéré pendant qu'une image le lit).
- **Les séries (9 déc., 05:00–05:20 UTC, l'iPad redémarré, `ipad.ts diag --repeat`, pilote automatique engagé)** — plusieurs
  chargements dans le même onglet :
  - espace seul ×3 : tenu · perdu au démarrage (10 s) · tenu ;
  - Toulon décor off ×5 : tenu · perdu au démarrage · perdu au démarrage (`createTexture`/`createBuffer` : « Unable to
    create » — **des allocations refusées**) · tenu · perdu au démarrage ;
  - Toulon décor complet ×5 : **le 1ᵉʳ tient 150 s** (en vol, pilote automatique, ~60 images/s) · les 4 suivants perdus 18–29 s
    après le chargement, dès l'arrivée sur Toulon.
  - **Le premier chargement d'un onglet propre tient, les suivants tombent** : la mémoire GPU d'une page n'est pas rendue tout
    de suite quand l'onglet change de page, et la page suivante manque d'allocations. Deux conséquences : (1) une série dans
    un même onglet n'est pas faite d'essais indépendants — il faut un onglet neuf (et donc une fenêtre que iPadOS garde, à
    fermer) ou un délai mesuré entre deux essais ; (2) **la reprise du jeu par rechargement (`#resume=1`, lot 1) rencontre
    le même mur** : c'est la « reperte » vue après chaque rechargement. Une reprise sur l'iPad devra d'abord libérer (ou
    attendre la libération de) la mémoire, ou recharger avec un profil plus léger.
- **Correctif essayé (9 déc., 05:25 UTC) : le GPU libéré au `pagehide` même quand la page entre dans le cache avant/arrière**
  (avant : gardé entier ; une page ressortie du cache se recharge ; seul l'événement du navigateur libère). Safari y mettait
  bien les pages (`page-left` : 6 fois sur 8 « kept in the back-forward cache »). **Mais la série refaite donne 5 pertes sur 5,
  le premier essai compris** (perdu à 44 s, ~1,1 Gio recensés) : ce cache n'était pas la cause, ou pas la seule. Le correctif
  reste (une page en cache ne doit pas garder des centaines de Mio de GPU), sans gain mesuré sur la perte. L'hypothèse « le
  premier chargement tient » ne tient pas (2 sur 3 en tout). **La cause reste inconnue** : une perte aléatoire du processus GPU
  autour de l'arrivée sur Toulon, ~1,0–1,4 Gio recensés, sans message. Il faut le journal du système de l'iPad au moment du
  plantage (`idevicesyslog` en direct sur le mini, ou `log collect` avec sudo) pour lire ce que WebKit et Metal disent.
- **LA CAUSE, lue dans le journal système de l'iPad (9 déc., 05:30 UTC, `idevicesyslog` sur kerr-mini — libimobiledevice
  installé par décision de Sam —, extrait : [ipad-logs/2026-12-09-0530-gpu-process-jetsam.log](progress/reglages-machines/ipad-logs/2026-12-09-0530-gpu-process-jetsam.log))** :
  ce n'est pas un plantage de WebKit, c'est **jetsam** — le noyau tue le processus GPU de Safari faute de mémoire libre :
  `memorystatus: killing process 1279 [com.apple.WebKit.GPU] in high band FOREGROUND (100) - memorystatus_available_pages: 39905`,
  puis `killing_highwater_process … 319971KB`, `exceeded mem limit: ActiveSoft 300 MB`. Deux fois de suite (05:30:54, 05:31:15,
  320 et 322 Mo d'empreinte), la mémoire libre de l'iPad passée de ~91 000 pages à 05:30:09 à ~40 000–55 000 au moment de la
  mise à mort. Safari la rapporte comme `reason=Crash` (d'où `destroyed` sans message) ; il n'y a pas de JetsamEvent : les
  rapports écrits sont des `ExcUserFault_com.apple.WebKit.GPU-….ips`. **Le mécanisme** : le processus GPU de Safari a une
  limite douce de 300 Mo ; il la dépasse dès la Terre basse ; quand la mémoire libre de tout l'iPad tombe sous le seuil
  critique, il est la première victime. Ce qui fait tomber la mémoire libre : l'ensemble du jeu (processus GPU + contenu web
  — tuiles, décor, tas JavaScript — + les autres fenêtres et apps). D'où l'aléa (l'état du reste de l'iPad), l'effet du
  décor (un gros ajout d'un coup) et les pertes au démarrage (compilations et envois).
  **Remède** : un budget mémoire du jeu sur l'iPad (classe `touch`), mesuré sur la mémoire libre du système pendant le vol
  (`memorystatus_available_pages` dans le même journal) — témoin négatif : 5 vols sur 5 sans mise à mort.
- **Conclusion provisoire (observée, pas encore prouvée par la correction)** : sur l'iPad, Safari tue son processus GPU quand
  la mémoire disponible ne suffit plus en scène terrestre — ~2 Gio d'allocations WebGPU dans l'essai au lest ; le décor
  (~0,3–0,8 Gio, arrivé d'un coup) fait passer le seuil. Remèdes à mesurer : un budget mémoire par classe de machine (tier `touch` 8 Go), le décor et ses tampons dimensionnés par ce
  budget, les pics des cibles recréées (`rgba16float` 132 Mio, pic 342 Mio : les cibles du redimensionnement de la résolution
  dynamique, recréées toutes les 3–5 s, vivent avec les anciennes), les orthophotos (101 Mio) et la texture `rgba8unorm-srgb` ×5
  (107 Mio). Le témoin négatif attendu : le décor allumé sous ce budget, plus de perte en 150 s.
- **La série A/B des allègements (9 déc., 10:56–11:33 UTC, Paris 11:56–12:33 ; commits `2537a7354` → `4bbc133af`, kerr-mini
  `ipad-server`)** : Toulon, F-35 au pilote automatique et à l'auto-manette, décor complet, 150 s ; `auto` (les trois allègements
  au tier 1 de l'iPad) contre `off`, en alternance, chaque essai dans sa session, sans nettoyage (Sam se servait de l'iPad).
  **Allègements : 1 mise à mort sur 6 ; sans : 5 sur 6.** Avec : page 1 921–2 286 Mio au plus haut, processus GPU 261–472 Mio,
  mémoire libre au plus bas 901–1 413 Mio (médiane ~1 270) ; sans : page 2 262–2 405 Mio, processus GPU 337–451 Mio, mémoire
  libre au plus bas 889–902 Mio (le seuil de jetsam, ~59 000 pages, à chaque essai). **Mesuré, mais pas encore la cible de
  5 sur 5.** Ce qui reste au-dessus : le processus GPU (au-dessus de sa limite douce de 300 Mo dans 5 essais allégés sur 6) ; les
  mises à mort tombent vers 2 min–2 min 30, quand le jeu de noyaux du vol raster (features 1677722336, 1677730528) compile alors
  qu'un premier jeu (67109600, dont `main (quality)`, compilé pendant que l'avion est gelé) est encore tenu — **hypothèse, non
  mesurée** : une vue immobile compile le noyau tracé de raffinement ; sur l'iPad (règle « sur la Terre, le raster »), le prochain
  allègement à essayer est de ne pas le compiler.
  **Deux défauts trouvés au passage, corrigés :** (1) les cartes compressées des planètes — `Promise.all` détruisait leur tableau
  au premier échec pendant que les autres couches y écrivaient encore (20 `writeTexture` dans une texture détruite par essai ;
  `159d75c1b`, 0 sur 4 essais après) ; (2) la cause de cet échec : le worker KTX2 abandonnait un fichier après 30 s **en tout**,
  et sur le tailnet une carte encore en route l'était à chaque essai — les planètes retombaient sur leurs JPEG non compressés ;
  désormais 30 s **sans un octet** (`4bbc133af`, test aux deux témoins ; pas encore revu sur l'iPad).
- **Cette série était biaisée par le banc (trouvé le 9 déc., 12:00 UTC)** : une fenêtre WebDriver fermée sur l'iPad garde sa
  page — 1,3 à 1,8 Gio vivants des minutes durant, dans le cache de navigation quand `close()` passait par `about:blank` — et
  les mises à mort suivaient cette page restante (7 sur 9 avec 1,4 Gio ou plus restés, 1 sur 9 sous 1 Gio). Le même jour,
  `lightStillTrace` (`ddb0d8526`, pas de noyau `main (quality)` compilé quand l'avion est gelé, vérifié dans les journaux) n'a rien
  changé sur une série encore biaisée (1 sur 4 allégé, 3 sur 4 sans) : **son gain mémoire n'est pas mesuré**.
- **La série équitable (9 déc., 12:58–13:28 UTC ; `e2b50f4d4`)** : chaque essai précédé de `--kill-leftover` (les pages
  Safari ≥ 1 Gio arrêtées, autorisé par Sam ; 1,3 à 1,6 Gio arrêtés avant 7 essais sur 8), 4 + 4 en alternance, même scène.
  **8 essais sur 8 sans mise à mort, avec et sans allègements** — la cible « 5 sur 5 » atteinte sur un iPad propre, sans
  allègement nécessaire sur cette scène. Les allègements gardent de la marge : processus GPU au plus haut 214–331 Mio (3 sur 4
  sous sa limite douce de 300 Mo) contre 235–350 Mio (1 sur 4) ; page 1 966–2 483 Mio contre 2 237–2 436 Mio. **Conclusion** : le
  jeu tient sur l'iPad seul ; ce qui le faisait tomber, c'était une seconde page du jeu dans Safari — chez un joueur, un
  deuxième onglet du jeu ou une page gardée en cache aurait le même effet. Suite : mesurer ce qui reste de la page dans le cache
  de navigation (le jeu y garde ~1,5 Gio après `pagehide`, le GPU libéré), et un parcours plus long que 150 s.
- **Le vol long et la page laissée (9 déc., 14:17–15:05 UTC, `d3b207596`)** :
  - **10 min de vol tenues** (Toulon, F-35 au pilote automatique, décor complet, allègements `auto`) : page ~2,48 Gio stable dès
    4 min (pic 2 744), processus GPU 420 → 470 Mio en 5 min (~+10 Mio/min, pic 502, au-dessus de sa limite douce sans mise à mort :
    1,06 Gio disponibles au plus bas selon jetsam), allocations du pilote GPU 2 693 Mio au plus haut, écran 34 images/s en moyenne
    (5ᵉ centile 23), GPU occupé à 97 %, batterie 32,5 → 35,3 °C. **Mesuré.**
  - **Ce que la page garde** (`ipad.ts leftover`) : en vol 2,1–2,3 Gio ; 90 s après une autre page du site (le jeu y note
    `page-left`, gardée dans le cache de navigation, son device détruit) **1,7–1,8 Gio** ; 90 s après la fenêtre fermée
    **1,55–1,59 Gio**. Le pilote GPU suit : 2 158 → 1 619 → 1 555 Mio. **Arrêter ce seul processus de page rend 983 Mio au pilote
    GPU** (1 436 → 453 Mio) et ~1 Gio de mémoire disponible : ce gigaoctet est bien celui de la page, que WebKit ne rend qu'à la
    mort de son processus.
  - **Deux remèdes essayés, sans effet mesuré** : détruire à `pagehide` chaque texture et tampon encore vivant (284 détruits —
    le pilote garde 1 664 Mio ; essai retiré, pas de code sans gain) ; sur une page vivante, `renderer.release()` et le canevas
    déconfiguré rendent 140 Mio au pilote (1 841 → 1 698) et arrêtent le rendu (GPU 100 → 37 %), la page restant à ~1,5 Gio.
  - **Conclusion provisoire** : sur l'iPad, la mémoire WebGPU d'une page n'est rendue qu'avec son processus ; une page du jeu
    quittée (cache de navigation, onglet fermé) garde ~1,5 Gio tant que Safari la garde. Un joueur qui revient au jeu par un second
    onglet ou par « précédent » cumule deux pages. Pistes, non essayées : rendre la page inéligible au cache de navigation
    (`Cache-Control: no-store` du document — à vérifier sur WebKit), laisser le ramasse-miettes reprendre les objets (références du
    renderer coupées à `pagehide`). Q à Sam : faut-il le traiter avant d'autres allègements ?
  - **Remède trouvé : la page servie `Cache-Control: no-store`** (Sam, 9 déc. : « explore les pistes, seulement si ça fait
    avancer » ; run `ipad-leftover-nostore`, 15:39 UTC, iPad nettoyé des pages ≥ 256 Mio) : à sa sortie le jeu note « left » (plus
    gardée dans le cache de navigation) ; la page tombe de 2 078 Mio en vol à **228 Mio** 90 s après une autre page, **105 Mio**
    fenêtre fermée ; le pilote GPU de 2 172 à 699 puis 661 Mio — contre 1,7–1,8 Gio et 1,55 Gio gardés sans. **Mesuré.** Fait le
    défaut de `server.ts` (la page `/` ; `KERR_PAGE_BFCACHE=1` le retire) : rien de perdu, une page reprise du cache était déjà
    rechargée (`main.ts` `pageshow`). **Limite** : un hébergement qui ne pose pas d'en-têtes (GitHub Pages) n'en bénéficie pas ; la
    piste du ramasse-miettes n'a pas été essayée, `no-store` suffisant.
- **Une ville dense : l'A320 gelé à 24 km de KLAX (9 déc., 15:57–16:43 UTC)** — sans les nouveaux allègements, le processus GPU de
  Safari tué 3 fois sur 3 pendant le chargement de Los Angeles. Décision de Sam (« les 2 », pour le réglage des petites machines
  seulement, le standard inchangé) : deux allègements réglables, auto au tier ≤ 1.
  - **`lightSceneryStream`** (`297fc4483`) — étaler sans rien retirer : les quatre pools de cellules du jeu préparent 2 cellules à
    la fois en tout (jusqu'à 7 sans), maillages proches d'abord, un tour tenu jusqu'à la fin réelle du travail, les workers inactifs
    fermés après 15 s ; le cache réseau du worker de la scène à 32 Mio.
  - **`lightScenery`** (`dfcd7b245`) — du contenu en moins au loin : bâtiments lointains jusqu'à 8 km (20) dans 32 Mio (72),
    réverbères et voitures lointains jusqu'à 4 km (12).
  - **Mesuré** (`ipad.ts diag --vram`, un essai chacun, runs `ipad-klax-stream-on`, `-both`, `-probe`) : avec l'un ou les deux,
    l'iPad tient les 4 min ; pilote GPU au plus haut 2 789 Mio (stream seul) puis 2 551 (les deux) ; mémoire libre au plus bas
    928 puis 1 006–1 024 Mio (903 à la mise à mort de référence). **Le bond de la page reste** (1,9 → 3,1–3,2 Gio), et le
    processus GPU passe toujours de ~220 à ~385 Mo au même instant (au-dessus de sa limite douce de 300 Mo : il survit tant que
    la mémoire libre reste au-dessus d'environ 900 Mio). Un essai par configuration : la survie n'est pas encore attribuable aux allègements.
  - **Ce que le bond n'est pas** : ni la mémoire WebGPU (le pilote GPU ne bouge pas au bond ; une sonde de 256 Mio de tampons
    montre qu'un tampon créé ne compte pas dans la page, écrit il compte une fois — +260 à 430 Mio, −190 détruit) ; ni les
    cellules (le bond reste avec 2 préparations à la fois ; la sonde de `ipad.ts diag` — `window.__diagProbe`, nouvelle — montre
    leurs pools au repos à cet instant). **Ce qu'il accompagne** : le passage de la scène rapide à la scène complète du décor
    (arbres 612 → 3 971), puis +410 Mio passagers à la reconstruction suivante de la scène. Hypothèse, **non mesurée** (iOS ne
    donne que le processus entier) : le tas du worker de la scène pendant qu'il construit la scène complète (Overture dans
    1 800 m, OSM, couverture du sol, plans de toits). Prochaine étape : mesurer ce tas sur Chrome (le tas d'un worker par CDP) et
    le borner pour les petites machines.
- **Les données de la Terre et le réseau local (9 déc., 17:00–18:15 UTC).** Par Internet (127 ms, 25–110 ko/s), les cartes de la
  Terre arrivaient à ~230 s et le relief après elles ; sur le réseau local du mini (décision de Sam : les deux appareils sur le même
  réseau), page en 25 s, cartes à 67–77 s, relief complet à 90–107 s. La file du transcodeur KTX2 (`90b5a4d11`, `93d2e48d4`) met
  les cartes des planètes après celles de la Terre. Mais le processus GPU de Safari est tué 3 fois sur 3, 10–25 s après la scène
  rapide, quand la scène complète et les cellules proches et lointaines démarrent ensemble : −1,6 Gio de mémoire disponible en ~6 s,
  processus GPU 345–364 Mio. Recensement WebGPU au kill (`--vram`, désormais séparé en « écrit par le GPU » et téléversé,
  `e693b720a`) : 1 330 Mio dont 638 écrits par le GPU. Décision de Sam (les quatre, petites machines seulement, chacun son réglage) :
  - **`lightSceneryBuild`** — la construction de la scène prend son tour seule à la porte des cellules : jamais en même temps qu'elles ;
  - **`lightSky`** — la carte de la Voie lactée en 2048×1024 (−64 Mio) ;
  - **`lightCraftMaps` étendu à l'A320** — ses deux tableaux bc7 sans leur niveau 4096 (−96 Mio) ;
  - **`lightCraftShadow`** — les cartes d'ombre de l'appareil en 2048×1024 pour les deux (−24 Mio).
  Gains écrits d'après les descripteurs ; **non mesurés sur l'iPad** à l'écriture de ces lignes.
- **9 déc. 2026, 21:30 UTC — le flot des cellules.** Mesuré ensuite (carnet `machines.md` 19:10–21:04) : les quatre allègements
  baissent le pic WebGPU de 184 Mio, mais l'iPad est encore tué ; le processus GPU de Safari prend ~140 Mio à la première arrivée du
  décor et les garde (ni les buffers, ni les cibles, ni des pipelines recréés ne le font bouger : tout cela compte dans la page) ; sans
  les couches des cellules, pas de kill en 330 s (2 runs), avec leur flot (15 cellules en 5 s) la mémoire disponible perd 500 Mio et
  iOS le ferme. Décision de Sam : **`lightCellsFlow`** (petites machines, son réglage) — les cellules préparées une à une, 250 ms entre
  deux (`cellGate` `setLimit(1)`, `setSpacing(250)`) ; rien de retiré, la ville lointaine arrive plus lentement. Non mesuré à l'écriture.
  Mesuré ensuite (2 runs) : le flot passe, le kill se déplace au second build complet du décor quand ses cellules de rues arrivent
  (`streetRevision`). Décision de Sam : **`lightSceneryOnce`** (petites machines, son réglage) — la scène complète attend les cellules
  de rues à 3,7 km de son centre (120 s au plus), construite une seule fois ; la scène rapide reste affichée. Non mesuré à l'écriture.
  Mesuré ensuite : 2 runs de 420 s sans kill en vue extérieure. L'e2e `a320-klax-landing` sur l'iPad (vue cockpit) perd encore le
  processus GPU (3 essais : le domaine `Network` du pont, puis la capture de la page, puis le début du vol) — WebGPU 1 310 Mio au
  moment « prêt ». Décisions de Sam (22:20 UTC) : chercher les ~140 Mio du processus GPU, **et** **`lightCockpitScreens`** (petites
  machines, son réglage) — l'atlas des écrans de l'A320 en 2048² (−64 Mio), chaque écran réduit à 512². Non mesuré à l'écriture.
  10 déc. 2026 (UTC ~23:50) : l'e2e suit la mémoire de Safari (`ipad: MEM`). Au 10ᵉ essai, le processus GPU est tué (jetsam) pendant
  l'attente des données, **la page à 2,56–2,73 Gio** et le processus GPU à ~400 Mio : la page (WebGPU ~1,25 Gio + ~1,35 Gio hors
  WebGPU : tas JS des workers, décodages…) est la vraie charge, le processus GPU la victime désignée (au-dessus de sa limite douce de
  300 Mo). L'estimation « disponible » de `systemMemory` surestime de ~1,1 Gio ce que jetsam compte (2 051 contre 911 au kill).
  Allègement suivant, dans la règle de Sam (petites machines, son réglage) : **`lightEarthMaps`** — lumières de nuit 1024², relief à
  demi-largeur (≈ −80 Mio). Mesuré au 11ᵉ essai : la page ~90 Mio plus basse au même moment, toujours tuée à t ≈ 190 s. Au 12ᵉ
  (départ 4,7 Gio), l'attente passe ; la scène complète fait monter la page de 2,50 à 2,75 Gio (pic 2,86, WebGPU stable à 1 166 Mio) :
  tué au début de l'approche. Allègement suivant : **`lightSceneryWorker`** — le worker de la scène arrêté dès sa scène rendue (son
  tas rendu), refait pour la suivante. Non mesuré à l'écriture.

## 0 quater. Le banc de l'iPad : l'arbre local et le cache du lab (9 décembre 2026, décisions de Sam)

Sam : le travail de ce plan se fait **dans un worktree** (`.claude/worktrees/reglages-machines`), ses essais **sur kerr-mini et
l'iPad** — ce Mac est à la session de vérification formelle. L'iPad est sur le même Tailscale que le mini : le serveur du jeu tourne
sur le mini (le code du worktree, en production) derrière `tailscale serve` (HTTPS reconnu, port 8443), et **sert à l'iPad le cache
e2e du mini** (`server/lab-earth.ts`, `KERR_LAB_EARTH` ; le service worker ne le demande que sur une adresse du lab). Plus besoin
d'attendre Pages, et les essais sur Toulon lisent les tuiles du disque (1 444 contre 10 téléchargées) comme les e2e Chrome.
Mode d'emploi : [IPAD-TESTS](IPAD-TESTS.md).

Ce que le plan ne remet pas en cause (décisions antérieures) : 60 images/s bornées et soutenues pour le M1 Max, 25 images/s
régulières (40 ms) pour kerr-mini (13 nov.) ; un palier se juge borné et soutenu, la machine dans l'état d'un jeu prolongé ;
aucun contenu supprimé en silence pour gagner une cadence ; aucune image dégradée pour le mini (15 nov. : MSAA, petits arbres et
nuages amortis refusés) ; sous 15 images/s, proposer plutôt qu'imposer (15 nov.) ; sol différé, petits noyaux (12–13 nov.).

## 0 quinquies. La demande du 15 décembre 2026 : jouable partout, des compilations prévues, des attentes jouables

> « À qualité égale ou supérieure, avoir de meilleures perfs, de meilleurs temps de chargement et de compilation, des réglages
> optimisés selon les situations du jeu et la machine de l'utilisateur. Chaque partie du pipeline graphique dans chaque situation
> doit être cartographiée, sur de vraies mesures et sur le code (AST). Le but : une image nickel dans toutes les conditions avec une
> cadence acceptable, toujours au-dessus de 24/30 images/s. Refondre la structure des chaînes de compilation et de chargement pour
> prévoir et faire beaucoup plus d'avance. Pendant les chargements et compilations qui empêchent de jouer, trouver des choses à
> faire : un cockpit complètement fonctionnel (vitres noires, fermées par un bouclier) même pendant les compilations, la vue cockpit
> forcée ; des shaders allégés pendant les compilations de l'espace, de la Terre, des planètes (un filaire qui s'étoffe au fil du
> chargement). Bref, rendre ce jeu jouable. »

Ce plan reprend à son compte [CARTE-CHARGEMENTS](lore/CARTE-CHARGEMENTS.md) et [PLAN-VERIFICATION-CHARGEMENTS](lore/PLAN-VERIFICATION-CHARGEMENTS.md)
(VC0–VC3 faits le 15 déc. : 407 sites relevés par l'AST, le graphe `src/load/graph/`, 57 écarts au cliquet) : VC4 à VC8 deviennent
des lots des chantiers ci-dessous, sans changer leurs critères ni la décision 10 de ce plan-là (contrôles branchés seulement quand ils
ont fait leurs preuves).

### Ce qui manque, relu le 15 décembre (`6ff1ce9fe`)

1. **Pas de carte passe × situation × machine.** `gpuprof` donne le coût de chaque passe, mais aucune matrice par environnement n'a
   été faite ; les coûts des réglages datent du 20 oct. ; les pipelines hors traceur n'ont jamais été chronométrés ; quatre systèmes
   de retour de chargement séparés (`loading`, `entry`, `compileReport`/`earthTiles`/`earthScenery`, `gpu-tip`).
2. **Des compilations subies.** Un `trace.wgsl` spécialisé par une clé de 23 écritures (~18 sortes de noyaux) : **chaque
   modification de `trace.wgsl` remet tous les joueurs à froid**. Ordres de grandeur relevés : Terre basse ~90 s de compilations sur
   l'iPad, Jupiter proche 203 s sur le M1 Max, `main` ~2 min sur kerr-pc sans gain de cache, `discs` 40–165 s sur ce Mac (carnet,
   15 déc.). Trois anticipations seulement ; rien pour la vingtaine de placements de `src/game/tools.ts` (missions, école, défis,
   salons, TARS, `__bh`), les scènes, les sauvegardes, le voyage du vaisseau piloté, le trou de ver (CARTE §6.4).
3. **Rien à voir pendant une compilation hors de la Terre.** Sur Terre, le ciel d'attente (`skyFill`) et le sol grossier existent ;
   dans l'espace et près des autres corps, sans noyau la dernière image reste (`traceVariant`, cas 5 : classe A). Le cockpit n'a pas
   de chemin garanti indépendant du noyau de la scène (à relire en C2).
4. **La mémoire** est le mur des petites machines (iPad : jetsam à ~900 Mio libres, la page Safari à 2,5–2,9 Gio, rapport du 10 déc.
   dans le worktree).

### Les décisions de Sam (15 décembre 2026)

| # | Question | Décision |
|---|---|---|
| D5 | Le plancher de cadence | **30 images/s sur le M1 Max, 24 sur kerr-mini**, dans le pire environnement, borné et soutenu. Les cibles restent 60 (M1 Max) et 25 (mini). **L'iPad est exclu pour l'instant** ; kerr-pc non fixé |
| D6 | Ce qui cède quand une machine ne tient pas son plancher à pleine qualité | **La précision seule, d'office** (résolution interne avec TAAU, rythmes amortis, portée du détail, tailles des tables) ; **le contenu jamais** (bâtiments, arbres, nuages, eau) ; si cela ne suffit pas, le jeu propose au joueur sans imposer. « À qualité égale ou supérieure » vaut pour les chantiers B et C : une optimisation garde l'image identique (`kernel-golden`) ou la rend meilleure |
| D7 | La simulation pendant une attente où le monde ne peut pas s'afficher | **Toujours figée.** Cockpit, écrans, terminal Linux et TARS restent vivants. (Salons : Q19) |
| D8 | Le cockpit blindé, la vue cockpit forcée | **Vaisseaux** (Ranger, Lander, Endurance) : volets ou bouclier fermés, vue cockpit forcée. **F-35, A320, drone sur la Terre** : vue cockpit forcée, ciel d'attente et sol filaire qui s'étoffe, pas de volets. **Caméra libre, à pied, SIG** : le filaire progressif seulement |
| D9 | L'ordre | **A en socle court, puis B et C ensemble, puis D.** E (pipeline allégé, iPad) en pause |
| D10 | Une calibration au premier lancement et après chaque mise à jour des shaders | **Oui, en jeu et interruptible** : elle compile d'avance le probable pendant une activité jouable (cockpit blindé, briefing, école) ; le joueur part quand il veut ; ce qui n'est pas prêt retombe sur l'étage 0 ; la durée est affichée honnêtement |
| D11 | La latitude de la refonte du traceur | **Profonde et mesurée** : bits de clé changés en branches uniformes, gros noyaux découpés, étages 0 légers par famille, cache et file réorganisés. Chaque lot mesuré à froid sur deux machines, son gain maximal écrit avant (règle 1), l'image identique (`kernel-golden`, `kernel-equivalence`) |
| D12 | La Terre au-dessus de 100 km passe-t-elle au raster ? | **Seulement si elle y est d'aussi bonne qualité, avec toutes ses fonctionnalités, voire mieux, et plus performante.** Décidé sur les mesures de A4 et une parité fonction par fonction (lot B6). (Le marcheur, lui, passe au raster par la décision du 15 déc. : plus de tracé à la surface de la Terre — Q16 tranchée pour lui) |
| D13 | Le mode | **Normal pour A** (sondes neuves, témoins), **speed pour B à D** (contrôles rapides par lot, un gros e2e en fin de chantier) |
| D14 | TARS et le Lore pendant les attentes | **Un état d'attente lisible d'abord** (ce qui compile ou charge, depuis quand, la durée estimée : LOAD-5), dit sobrement par TARS ; les répliques et le terminal de [BIBLE-NARRATIVE-LORE](lore/BIBLE-NARRATIVE-LORE.md) viennent après, dans leur plan |
| D15 | Les 78 commits du worktree `reglages-machines` (iPad, 9–10 déc.) | **À analyser, puis décider** (Sam). Analyse ci-dessous ; recommandation : les fusionner au lot A0 |
| D16 | L'orbite au raster (Q24, B6) — 16 déc. 2026 | **Garder l'orbite tracée.** Faire tout de suite l'hystérésis à 100 km et les deux appels manquants ; B6 ne se rouvre qu'avec un prototype de globe raster plein disque, mesuré contre le traceur (qualité, fonctions, coût) |
| D17 | Que montrer pendant une longue attente (Q11, RM11 ; tranche D4) — 16 déc. 2026 | **Des rails dans le moteur** : une caméra cinématique sur ce qui est déjà chargé (cockpit, ciel, filaire), son et TARS qui continuent, durée réglée sur l'attente prévue ; pas de vidéo pré-rendue |
| D18 | Les films de PV5 tournés au maximum (Q12) — 16 déc. 2026 | **Gardés en vitrine, avec la mention de leurs réglages** ; les films nouveaux se tournent au profil réel (RM12) |
| D19 | La cible du mini, son écran à 60 Hz (Q26) — 16 déc. 2026 | **Viser 30 images/s (deux rafraîchissements, 30 ms), plancher 24** ; CLAUDE.md, AGENTS.md et le contrat J0 mis à jour |
| D20 | kerr-pc — 16 déc. 2026 | **kerr-pc ne fait plus partie du parc** (Sam). Son profil (fin de RM13) est retiré du plan ; les mesures prises sur lui restent dans l'historique, marquées périmées. Le kit machine reste l'outil pour une machine nouvelle (Q14 pour l'iPad et d'autres ordinateurs) |
| D21 | La bande-annonce publique (Q13) — 16 déc. 2026 | **Le M1 Max, sa machine et son profil indiqués** sur la carte du film (RM12) ; le mini reste dans les films de preuve |
| D22 | Le HDR dans les profils (Q15) — 16 déc. 2026 | **Non : les profils restent SDR.** Le HDR reste un réglage du joueur, sans profil propre ; les mesures de couleur restent sur le SDR du mini |
| D23 | `lightScenery` (Q25) — 16 déc. 2026 | **Proposé au joueur, jamais d'office** (D6 sans exception) : « auto » ne l'allume plus ; il entre dans la proposition des réglages plus légers (TARS, Accepter/Refuser) quand l'image passe sous son plancher — sur une petite machine (palier ≤ 1) avec le reste, ailleurs en dernier ; « Désactivé » le refuse |
| D24 | Les sondes de qualité et les votes (RM3/RM4) — 16 déc. 2026 | **Les construire** : sondes en TS, témoins positif et négatif, puis une séance de votes à l'aveugle d'**environ 40 paires** (Q5) ; les votes calent les seuils |
| D25 | La liste des environnements (Q2) — 16 déc. 2026 | **Gardée telle quelle** ; on ne la découpe que si les sondes ou les votes montrent un environnement mal servi |
| D26 | La simulation figée en salon (Q19) — 16 déc. 2026 | **Ne pas figer en salon** : D7 (la simulation figée tant que le monde ne peut pas être montré) ne vaut qu'en solo ; en salon, l'horloge commune continue pendant l'attente (le joueur voit l'étage 0, le cockpit forcé, les volets) |
| D27 | Le style du filaire de l'étage 0 (Q20) — 16 déc. 2026 | **Trois maquettes dans le moteur, dont le maillage vrai en lignes** (le relief et les objets réels en arêtes), montrées à Sam avant de choisir |
| D28 | Le chantier E (pipeline allégé) — 16 déc. 2026 | **Repris, d'abord pour les ordinateurs Windows peu puissants** (iGPU, petites cartes), l'iPad ensuite et non en priorité ; sans PC Windows dans le parc (D20), mesuré par le proxy D3D12 de ce Mac et les profils de palier |
| D29 | Le proxy D3D12 (Q27) — 16 déc. 2026 | **Le construire** : sur kerr-mini (processeur libre, 43 Go), run `20261216-062209-d3d12-proxy-build`, Dawn `chromium/8154` (Chrome 159) |
| D30 | La cible Windows de E (Q28) — 16 déc. 2026 | **Une petite carte graphique** (classe GTX 1650 / RX 6400), **plancher 30 images/s** |
| D31 | La preuve de E (Q29) — 16 déc. 2026 | **Un PC à NVIDIA 4050 arrive dans quelques jours** — faire le maximum d'ici là ; **les joueurs volontaires** intéressent aussi Sam (une fiche machine exportée depuis le jeu). Note : le support de Windows de l'outillage, retiré avec kerr-pc (`c4e242b94`, D20), se restaure depuis son parent pour ce PC, sous son propre nom d'hôte ; WebGPU ne donne pas le modèle de la carte (une 4050 et une 4090 se présentent pareil) : sa classe se fera par le kit machine lancé dessus |
| D32 | Le filaire retenu (Q20, suite) — 16 déc. 2026 | **Le maillage vrai en lignes, optimisé** (« 1 maillage vrai, optimisé ») ; et, de Sam pendant le lot : « Et si c'est la terre, montrer grossièrement les formes des continents, pays sur le maillage ». Fait le même jour : l'aspect 1 par défaut, le balayage et l'hologramme retirés (0, le graticule seul, reste un levier de mesure) ; chaque sommet placé une fois, chaque arête une fois ; les côtes et frontières de Natural Earth 1:50 M sur le globe et sur le maillage (C4 ter). |
| D33 | La nuit au M1 Max (Q30) — 16 déc. 2026 | **Ratio 0,8 + ombrage complet** : le profil de nuit du M1 Max prend les deux leviers que les votes préféraient, une fois leur coût mesuré au plancher (60,2 / 50,8 images/s frais / chaud, contre 61,2 / 55,6). Appliqué le même jour par `scripts/profiles.ts` (`CHOSEN`, régénéré). |
| D34 | Séparer la Lune (EW2, la suite du second lot) — 16 déc. 2026 | **« Oui, séparer la Lune »** : le noyau de la Lune n'est plus celui des mondes de Gargantua et du Soleil — une valeur de plus pour `NEAR_KIND`, donc un bit de clé de plus, un noyau de plus à compiler, les clés changent. Appliqué le même jour (EW2, troisième lot). |
| D35 | Le bit du cache de terrain (Q31) — 16 déc. 2026 | **Le garder** : aucune clé atteignable ne le pose aujourd'hui (la Terre du jeu est dans le monde du trou de ver), il reste pour un monde sans trou noir ; la raison écrite au graphe des chargements (K17). |
| D36 | Les menus qui changent la clé des noyaux (B3) — 16 déc. 2026 | **Menu ouvert + calibration** : quand le joueur ouvre un menu qui propose ces changements (galerie des scènes, météo, écran Charger), les clés de ses choix se compilent d'avance, deux à la fois, abandonnées à sa fermeture ; ces clés entrent aussi au recensement, donc la calibration suivante les compile |
| D37 | Les bits du trou noir de Labo en branches uniformes (B5) — 16 déc. 2026 | **« Oui, les 4 bits retirés »** : polarisation (2), jet (4), point chaud (8) et flot chaud (16) quittent la clé des noyaux. Leur code est toujours compilé dans les noyaux du trou noir (branches uniformes, réglées par leurs paramètres) et retiré des noyaux de la Terre proche, comme le disque épais. Les clés gardées (calibration, sauvegardes) sont migrées, la liste B1 régénérée, le coût vérifié après coup. La bande (1) reste un bit de clé. **Annulée le même soir, sur la vérification après coup** : à Gargantua, les quatre codes ensemble coûtent +21 % à la passe « trace » de kerr-mini (A/B entre commits), alors que chacun seul ne coûtait rien. Choix de Sam : **« Annuler D37 »** — les quatre bits restent dans la clé ; rien de D37 n'est commité hors la sonde, ses mesures et la leçon |
| D38 | Où lancer les compilations d'avance (B3/J7-7) — 16 déc. 2026 | **Aux moments calmes** : une compilation non urgente (calibration, clé en avance, voyage) ne démarre que sous un menu, la pause, le titre ou le voile, ou quand le joueur ne touche à rien depuis 2 s ; la compilation que le joueur attend (sa clé) part toujours tout de suite. Mesure qui l'a motivée : sur le M1 Max, chaque démarrage de pipeline fige l'image 58–91 ms, même servi par le cache de Chrome |
| D39 | Q10 — l'attente de compilation acceptable à froid — 16 déc. 2026 | **Le voile ≤ 5 s, le reste libre** : seul le temps aveugle compte — le voile du lancement à froid au plus 5 s, aucune image figée nulle part ; l'attente sous l'étage 0 n'a pas de seuil (le jeu reste vivant). Tenu par la fin de B rejouée le 16 déc. (voile 3,5 s, 0 ms figée) : **RM9 est fini** |
| D40 | Ce qui reste après les correctifs du fil principal — 17 déc. 2026 | **« Les deux, dans cet ordre »** : d'abord compiler avant le lancement le noyau du départ le plus probable (en vaisseau, du côté de Gargantua, ou le dernier choix du joueur), puis EW2 (le noyau général allégé). Le premier fait le 17 déc. (ligne « B3 — le départ le plus probable compilé au titre ») |
| D43 | Une classe pour une puce graphique intégrée — 22 déc. 2026 | **« Pas de classe puce intégrée »**. Mesurée sur l'Intel UHD de louis-pc, elle reste sous le plancher même allégée (orbite p95 67,8 ms, 50 ms estimés au profil). Le jeu y garde son palier deviné, sans profil de machine, et l'aide « carte dédiée » oriente le joueur vers sa carte NVIDIA ou AMD |
| D42 | EW3 : la classe de louis-pc et la puce Intel — 22 déc. 2026 | **Plancher 30, visée 60** pour la classe `louis-pc` (RTX 4060 Laptop) ; **accord pour tester sa puce Intel** (le réglage GPU de Chrome sur ce PC basculé le temps des tests, puis remis sur NVIDIA). Le plafond de cadence propre à la classe (son écran est à 144 Hz) n'est pas décidé |
| D41 | EW2 : le noyau général allégé — 17 déc. 2026 | **« Ne pas le faire »**. La question de D40 le présentait à tort comme le noyau qui dessine pendant les compilations. En fait il n'est compilé qu'à la demande (`generalOnDemand`, P8 : échec du noyau d'une scène, clé `FEATURES_ALL`, tests et banc) ; pendant les attentes, c'est l'étage 0 qui dessine. Son allègement (une variante « loin de la Terre », 119 k → ≈ 25 k lignes dépliées, mesure `wgsl-inline-size --stub`) ne gagnerait rien dans le parcours du joueur. EW2 est clos ; il ne reste au plan que EW3 (un vrai PC Windows) |

D1–D4 restent : profils appliqués d'office en mode Jeu automatique (D1), métriques puis œil de Sam (D2), films au profil réel (D3).
D4 (que montrer pendant une longue attente) est **tranchée en partie** par D7, D8, D10 et D14 ; reste à choisir, attente par attente,
sur la carte mesurée (A3), ce que l'étage 0 ne couvre pas.

### Le worktree `reglages-machines` : analyse (15 décembre 2026)

78 commits depuis `6c5b09d67` (9 déc.), 68 fichiers (+5 480 / −194), dont 29 de `src/` (+1 583). `main` a avancé de 147 commits
depuis. `git merge-tree` : **9 fichiers en conflit**, dont 6 de `src/` (`renderer.ts`, `system/cell-workers.ts`, `ktx-worker.ts`,
`scenery-data.ts`, `street-far.ts`, `tests/cell-pool.test.ts`) et 3 docs (BH-API, E2E-CATALOGUE, journal).

- **Ce qui sert le nouveau plan** : le recensement de la mémoire par créateur (`src/bench/vram.ts` +204, `tests/vram-census.test.ts`)
  — c'est la colonne « mémoire » de la matrice A2 ; les réglages `light*` (pixels, cartes des appareils et de la Terre, ciel, ombres,
  flot des cellules, écrans de l'A320) — des boutons « précision » pour le plancher du mini (D6), à classer en RM0 ; le décodage KTX2
  redemandé avant le repli JPEG (−96 Mio quand il échoue) ; `fetch-stalled.ts` (une requête bloquée arrêtée).
- **Ce qui n'en a pas besoin tout de suite** : l'outillage des e2e iPad et `ipad-runs` (l'iPad est en pause), utile à la reprise.
- **Ce que la fusion demande** : les conflits résolus contre le `main` d'aujourd'hui ; les réglages nouveaux dans l'UI (Labo › Rendu ›
  Petites machines) et dans le graphe de vérification (parité des réglages) ; une ligne dans la carte des preuves pour chaque fichier
  nouveau de `src/` ; `check:impact`, `tsc`, Biome, `check-wgsl`, les tests unitaires du code touché ; `pipeline-inventory` et
  `load-inventory` à jour (les sites de chargement changent).
- **Recommandation** : fusionner (lot A0), sur une branche, puis dans `main` après ces contrôles. Le risque est dans `renderer.ts`
  (191 lignes changées des deux côtés). Les commits de documentation iPad restent tels quels (historique).

### Les cinq chantiers

Les lots RM0–RM13 du §5 restent la référence de méthode ; ce tableau dit dans quel chantier ils tombent et ce qui s'ajoute.

| Chantier | Ce qu'il livre | Lots | Reprend |
|---|---|---|---|
| **A — Socle de mesure** (normal) | la vérité sur ce qui coûte, où, sur quelle machine | A0–A5 | VC5, VC6, RM0, RM1 (version courte), RM8, M1 |
| **B — Chaîne de compilation refondue** (speed) | toujours une image, des compilations prévues, moins nombreuses, plus courtes | B1–B6 | VC4, RM9, RM10, D10, D11, D12 |
| **C — Attente jouable** (speed) | le joueur garde un cockpit vivant et un monde lisible pendant toute attente | C1–C6 | LOAD-5, D4 (en partie), D7, D8, D14 |
| **D — Profils machine × environnement** (speed) | le plancher 30/24 tenu partout, la précision réglée d'office | D1–D4 | RM1–RM7, D5, D6 |
| **E — Pipeline allégé** | les petites machines : **d'abord les PC Windows peu puissants** (iGPU, petites cartes), l'iPad ensuite | **repris le 16 déc. 2026 (D28)** | M2, M3 |

Les films au profil réel et la qualification continue (RM12, RM13) viennent après D, inchangés.

#### A — Socle de mesure (mode normal)

- **A0 — Fusion du worktree** (D15) : conflits, réglages dans l'UI et le graphe, carte des preuves, contrôles. *Fini quand* : `main`
  contient le recensement de la mémoire et les réglages `light*`, `check:impact` passe, le journal le dit.
- **A1 — Le registre à l'exécution** (= VC5) : d'abord `loading.stage()` qui écrase une étape répétée et les horodatages manquants
  (GRAPHICS-PIPELINE §9.5) ; puis un module unique qui note chaque travail (début, fin, déclencheur, ce qui couvrait) et calcule sa
  classe I/V/A/B ; exposé par `__bh` et dans Labo. Témoins : une compilation retardée exprès est vue A, A/A nul ; coût par image
  mesuré (il ne doit rien coûter de visible).
- **A2 — La matrice du pipeline** : pour chaque passe (libellé du profileur, fichier et ligne joints par l'AST de
  `pipeline-inventory`/`load-inventory`), dans chaque environnement d'un premier jeu court (orbite, vol haut, relief, ville J0, mer,
  nuit, orage, Lune, Jupiter proche, Gargantua — la liste du §4 réduite, Q23), sur le M1 Max et kerr-mini : temps GPU p50/p95 borné,
  mémoire par créateur, pipelines et noyaux vivants, temps de compilation à froid (`KC_COLD`) et à chaud. **Générée** (un script, comme
  l'annexe A) dans GRAPHICS-PIPELINE, et une vue du tableau de bord. Témoin : une passe ralentie exprès retrouvée à sa place.
- **A3 — Les parcours mesurés** (= VC6, début de RM8) : en vaisseau du titre à Gargantua (VC6), puis titre → F-35 en vol bas et A320
  en approche ; à froid et à chaud, cache du lab coupé et réseau bridé (Q22) puis plein. Frise seconde par seconde en captures ;
  classes observées contre déclarées ; classement des attentes durée × fréquence × classe.
- **A4 — L'orbite tracée et le marcheur, mesurés** : coût d'image et de compilation de la Terre au-dessus de 100 km et du marcheur
  tracé, coût de présence du code du sol tracé dans les noyaux raster ; **l'inventaire des fonctionnalités de l'orbite tracée** (limbe
  et réfraction, nuages vus d'en haut, aurores, lumières des villes et exposition au-dessus de l'air, ombres et éclipses, reflet du
  Soleil sur la mer, couronne d'atmosphère…) avec, pour chacune, son existence ou non dans le raster. C'est la base de D12.
- **A5 — RM0, les boutons** : la table générée des réglages qui touchent l'image ou le coût, chacun classé « contenu » ou
  « précision » (Q1, maintenant décisive : D6 n'autorise d'office que la précision) et étiqueté « recompile / recharge / rien »
  (LOAD-6).

*A est fini quand* la matrice A2 et les frises A3 sont montrées à Sam, mesurées sur les deux Macs, et que chaque ligne de la carte des
chargements touchée par les parcours a sa classe observée.

#### B — La chaîne de compilation refondue (mode speed)

- **B1 — La clé en fonction pure** (= VC4) : le calcul de `featureKey` sorti de `writeParams` à résultat égal ; un explorateur sous Bun
  parcourt modes, placements de `tools.ts`, scènes, sauvegardes, voyages, réglages, et donne **l'ensemble des clés atteignables** par
  parcours et les transitions qui les changent. C'est la liste de travail de B3 et B4.
- **B2 — L'étage 0** : pour chaque famille (espace et trou noir, Terre raster, autres corps, géantes), un noyau minuscule compilé au
  démarrage, qui dessine toujours une image (le filaire ou l'image allégée de C4). Il remplace le cas 5 de `traceVariant` : **la classe A
  due à une compilation disparaît** (LOAD-2, la ligne de base rétrécit). Coût de compilation et de présence mesurés.
- **B3 — Une seule file d'anticipation** (= RM9) : `prewarmNear`, `prewarmEarthFlight` et `departure` en deviennent des cas ; branchée
  sur `tools.ts`, `applyPreset`, les sauvegardes, le voyage du vaisseau piloté, le trou de ver, la météo qui arrive, le plan de vol ;
  un budget commun avec le préchargement des tuiles ; les démarrages de compilation placés là où leur à-coup ne se voit pas (J7-7).
  Mesures : clé prête à temps, compilations pour rien, coût de l'anticipation.
- **B4 — La calibration** (D10) : au premier lancement et quand l'empreinte des shaders a changé, la file B3 reçoit tout le probable
  (B1) pendant l'activité jouable de C ; interruptible ; durée annoncée ; mesurée à froid sur les deux Macs.
- **B5 — Moins de clés, des noyaux plus petits** (= RM10, D11), lot par lot sur la matrice A2 : bits de clé changés en branches
  uniformes quand la mesure le permet ; découpe des plus gros noyaux ; les pipelines synchrones tardifs (LOAD-4) rendus asynchrones ou
  créés une fois — d'abord ceux qui se **recréent à chaque appel** (tuile des géantes P7, packers des cartes P8, carte 3D P9).
- **B6 — L'orbite au raster** (si D12 l'accepte sur A4) : seulement à parité de fonctionnalités et de qualité, plus rapide, mesuré.

*B est fini quand*, sur les parcours de A3 à froid, aucune compilation ne laisse une image figée, et les attentes de compilation des
cas prévisibles sont sous le seuil choisi par Sam (Q10), sur les deux Macs.

#### C — L'attente jouable (mode speed)

- **C1 — Un état d'attente unique** (LOAD-5, D14) : lu par l'interface, TARS, `__bh` et plus tard le Lore ; il remplace la lecture
  directe des quatre systèmes actuels (leur retrait daté, règle 2).
- **C2 — Le cockpit sans le monde** : le vaisseau, son cockpit, ses écrans, le HUD et le terminal dessinés même quand le noyau de la
  scène manque (fond noir ou volets), relu et prouvé dans le code.
- **C3 — Volets et vue cockpit forcée** (D8) : les volets ou le bouclier des vaisseaux, la vue cockpit imposée pendant l'attente puis
  rendue ; machine d'état déclarée (graphe UI et simulation) ; ⌫ et Escape inchangés.
- **C4 — Le filaire qui s'étoffe** : la Terre raster (maillage du terrain), les corps (raster des corps), l'espace ; le monde passe du
  filaire à l'image vraie au fil des données et des noyaux. Style à montrer à Sam (Q20).
- **C5 — La simulation figée** (D7) : un détenteur « attente » dans la session (`game/session.ts`), tenu tant que le monde ne peut pas
  s'afficher, avec son explorateur ; le cas des salons à trancher (Q19).
- **C6 — Toutes les transitions couvertes** : le voile d'entrée n'existe aujourd'hui que pour T4 ; T4b, T5, T6–T9, T11, T12, T13
  reçoivent le même mécanisme.

*C est fini quand* le gros e2e du chantier joue les parcours de A3 à froid et ne trouve aucune image figée sans cockpit vivant ni
filaire, montré à Sam.

#### D — Les profils machine × environnement (mode speed)

RM1 (le classificateur d'environnement complet), RM2 (le banc de coût v2), RM3 et RM4 (qualité et votes, D2), RM5 (l'optimiseur, sous
les contraintes du plancher D5 et de D6), RM6 (les parcours réels), RM7 (les profils dans le jeu), tels qu'écrits au §5. *D est fini
quand* le M1 Max tient 30 images/s et kerr-mini 24 dans chaque environnement de la liste, bornés et soutenus, mesurés par RM6.


#### E — Le pipeline allégé, repris pour les PC Windows modestes (D28, 16 décembre 2026)

*Écrit le 16 déc. 2026 (05:10 UTC). Sans PC Windows dans le parc (D20) : ce qu'un PC Windows compile se mesure par le proxy D3D12
de ce Mac (`scripts/d3d12-compile-proxy.ts`, Tint + DXC de la branche Dawn de Chrome, ×3,4 de correction mesurée sur kerr-pc le
27–28 oct., GRAPHICS-PIPELINE §8) ; ce qu'il dessine, par le palier de machine (`src/tier.ts` : Intel → palier 1, une carte portable
→ 2) et kerr-mini comme borne basse de GPU du parc.* Ce qui existe déjà pour l'iPad (M2) et sert tel quel : les allègements
`light*` d'office au palier ≤ 1 (`quality-policy.ts lightOn` : budget de pixels, cartes des avions, noyaux gardés, vue fixe non
affinée, décor par étapes, ciel, ombres de l'appareil, écrans de l'A320, cartes de la Terre, worker du décor ; `lightScenery`
proposé au joueur depuis D23), le classement des réglages (`knobs.ts`), le kit machine (RM13).

| Lot | Ce qu'il livre | Mesure |
|---|---|---|
| **EW0 — Le recensement D3D12** | le temps de compilation de chaque pipeline du parcours principal (raster de la Terre, orbite, Gargantua, cockpit) pour D3D12, par le proxy, corrigé ×3,4 ; les plus longs nommés, ce qu'un PC modeste attendrait au premier lancement et à chaque clé nouvelle | proxy (CPU de ce Mac, minutes) — **demande de construire le proxy** (`scripts/setup-d3d12-proxy.sh` : Dawn à compiler, plusieurs Go, longtemps ; Q27) |
| EW0 — fait (16 déc. 2026, UTC) | proxy construit sur kerr-mini (`setup-d3d12-proxy.sh`, Dawn `chromium/8154`, run `20261216-062209-d3d12-proxy-build`) ; recensement de 69 pipelines (run `20261216-062942-ew0-d3d12-census`, 2 h 25, `docs/progress/kernels/d3d12-proxy-2026-12-16.json`). Facteur machine mesuré ×1,3–1,5 (même DXIL). **Le raster de la surface tient** (`shade` 47 s, `main` 61 s, `env` 39 s au proxy). **Les noyaux tracés ont grossi depuis P10** : titre/espace `main` 161 s (28 le 27 oct.), Lune 317 s, Mars/Titan/Vénus 472–508 s, `general/main` 3 010 s (176), soit ×2,5 à ×12 corrigés — estimés à ≈ 6 min (titre), ≈ 13 min (Lune), plus d'une heure (général) sur un PC Windows modeste avec le ×3,4 du 27 oct. Carnet `compilations.md`. **Suite** : EW2 vise d'abord `game-space/main` et les astres ; la calibration ×3,4 à refaire sur le PC 4050 (EW3). *Corrigé en EW2 (même jour) : sur un DXIL de ~1 Mo le facteur machine mini/M1 Max est ×2,7–2,9, non ×1,3–1,5 ; la croissance réelle depuis P10 est ×1,9 pour le titre, et les minutes estimées ci-dessus sont environ deux fois trop fortes.* |
| **EW1 — Une classe « Windows modeste »** | la classe de machine pour un PC Windows reconnu au palier ≤ 1–2 (iGPU Intel/AMD, petite carte) : son profil de départ pris dans les leviers de précision les plus légers mesurés sur le mini, sa visée et son plancher (Q28) ; le classificateur ne change pas (D25). **Fait le 17 déc. 2026 (00:30 UTC), estimé** (D30 : une petite carte, plancher 30) : la classe `windows-small` (`src/quality/profiles.ts`) reconnaît Windows (la plateforme du navigateur), une carte NVIDIA ou AMD et le palier ≤ 2 — d'emblée pour une carte portable (le palier deviné : 2), après une rétrogradation mesurée pour une carte de bureau (devinée 3) ; plancher 30, visée 60. Aucune machine pour la mesurer : elle **emprunte** les profils de kerr-mini (`borrows`, les mêmes leviers de précision, mesurés), avec son propre budget (17 ms) et une source dite « estimated » ; l'empreinte reçoit `windows` et `tierLevel`, la classe se relit quand le palier change. Tests `profiles.test.ts` (témoins : palier 3, pas Windows, Intel, palier inconnu, les Macs du labo). **Reste** : des profils mesurés sur un vrai PC (EW3) | emprunt aux profils mesurés du mini, estimé (aucune machine pour les mesurer) — dit « estimé » ; tests unitaires |
| **EW2 — Moins de code compilé au palier bas** | les noyaux du traceur réduits pour le palier ≤ 1 (moins de fonctionnalités par clé, les plus longues coupées — suite de PLAN-LEAN-TRACER-KERNELS), le raster seul à la surface (déjà, D du 15 déc.), l'anticipation (B4) au premier lancement | proxy D3D12 avant/après ; `kernel-budget` |
| EW2 — premier lot fait (16 déc. 2026, UTC, par un agent dans son worktree) | **La cause** : la croissance lue en EW0 venait surtout de la machine — le source de P10 compile en 81 s sur le mini (DXC de Dawn 8078 reconstruit) contre 28 s sur le M1 Max le 27 oct., soit ×2,7–2,9 sur un DXIL de ~1 Mo, pas ×1,3–1,5 ; sur la même machine, `game-space main` a grossi ×1,9 depuis P10 (76 → 147 s), entre le 28 oct. et le 4 nov., sans commit unique ; DXC y passe ~85 % dans ses passes de boucles, dont le coût suit la taille de l'unique grosse fonction (boucles roulées +28 %, déroulées +56 % : écartées). **La coupe** : la deuxième copie d'`ourSegment` que P9 avait laissée dans l'intégration de `dnegTrace` (39 % de `game-space main`) — `dnegStart` + `dnegRun`, la course du Dneg mise en pause pour chaque morceau droit de notre côté, regardé par l'unique appel de `traceLook` ; `kernel-budget` garde une copie par noyau (témoin : l'ancien appel remis est vu). **Proxy (kerr-mini, Dawn 8154, DXC)** : titre/espace `main` 161 → 52 s, `env` 86 → 45 s ; Lune 317 → 164 s ; lunes 367 → 181 s ; Mars, Titan, Vénus 472–508 → 228–273 s ; photo de la Terre 486 → 347 s ; noyau général (à la demande) `main` 3 010 → 1 568 s, `lut` 1 132 → 543 s ; raster de la Terre et témoins inchangés (`docs/progress/kernels/d3d12-proxy-2026-12-16-ew2.json`, BASELINE « EW2 »). **Image** : `kernel-golden` 0 valeur différente sur les vues du trou de ver et Kerr, la Lune sous son A/A ; **Metal** : le pas du traceur −29 à −31 % sur ces vues (`trace-ab`, M1 Max). Budgets de `kernel-budget` resserrés. **Reste** : les mondes proches (`main` de Mars, Titan, Vénus 228–273 s, Lune 164 s : `shadeNear` et le sol des astres), le noyau général (à la demande), l'anticipation (B4) au premier lancement ; aucune minute Windows mesurée (EW3) | proxy D3D12 avant/après ; `kernel-budget` ; `kernel-golden` ; `trace-ab` |
| EW2 — second lot fait (16 déc. 2026, UTC, par un agent dans son worktree) | **La cause** (arbres d'appels inlinés, `wgsl-inline-size.ts`) : ce que le corps proche ne peut pas être restait compilé, derrière des tests faits à l'exécution. Dans les noyaux de Mars, Titan, Vénus (`NEAR_KIND` 2, 5, 6), `earthLook` — celui d'`earthNear`, qui regarde le corps proche — gardait le sol propre de la Terre (`earthGround`, 13k lignes inlinées, un cinquième de `main`), deuxième copie de celle d'`earthLookFar` ; dans ceux des lunes glacées (7), de Mars, Titan, Vénus, les mondes de Gargantua (relief de Miller, Mann, Edmunds dans `reliefBase`, inliné 5 à 7 fois ; branche d'Edmunds et éclairage par sonde de `shadeNear`) et la surface d'une étoile, un quart du `main` des lunes. **La coupe** : `earthLook` sous `NEAR_KIND` ≠ 2, 5, 6 ; `gargantuaNear()` devant ces branches, l'éclairage par sonde déplacé tel quel dans `shadeNearProbe` (un seul appel) ; le source spécialisé ne diffère que par des branches mortes retirées. `kernel-budget` : une copie d'`earthGround` par noyau de caméra, aucune trace des mondes de Gargantua chez les lunes, Mars, Titan, Vénus (témoins : l'ancienne branche remise est vue) ; budgets resserrés. **Proxy (kerr-mini, Dawn 8154, DXC)** : `main` des lunes 181 → **84 s**, Mars 228 → **110 s**, Titan 266 → **115 s**, Vénus 273 → **118 s** ; témoins de même DXIL (Lune 164 s, titre 52 s, `env`, Terre raster, Terre seule) −22 … +18 %, le bruit ; A/B dans une même course : lunes 178,9 → 84,5 s, Mars 225,9 → 109,3 s (`docs/progress/kernels/d3d12-proxy-2026-12-16-ew2b.json`, BASELINE « EW2, second lot »). **Image** : `kernel-golden` dans le bruit de rechargement des vues (A/A mesurés) ; **Metal** (`trace-ab`, M1 Max) : Lune et Europe égales, Mars, Titan, Vénus bimodales sur les deux versions — pas de perte, aucun gain revendiqué. **Reste** : la Lune `main` 164 s, désormais le plus long des astres — son noyau (3) est partagé avec les mondes de Gargantua et le Soleil, rien n'y est mort ; les séparer demande une valeur de plus pour `NEAR_KIND` (ses 3 bits sont pris : un bit de clé, à décider) ; le noyau général (à la demande) ; l'anticipation (B4) ; aucune minute Windows mesurée (EW3) | proxy D3D12 avant/après et A/B ; `kernel-budget` ; `kernel-golden` ; `trace-ab` |
| EW2 — troisième lot fait (16 déc. 2026, UTC, par un agent dans son worktree ; D34) | **La Lune à part.** `NEAR_KIND` passe à 4 bits (25–28), le réglage fin à 5 (20–24) : toutes les clés changent de valeur (le cache du navigateur se clé sur le source : seul le noyau de la Lune est nouveau). Valeur **8** : un monde sans air de notre côté tiré de sa carte (Lune, Mercure, Cérès, Phobos, Deimos, Callisto, Mimas, Téthys, Dioné, Rhéa — `scene-bodies.ts` `nearKindOf`) ; **3** garde les mondes de Gargantua, une étoile (le Soleil) et les mondes sans carte (Japet, Triton, Charon). `trace.wgsl` : chaque test d'un genre sans air nomme 8 avec 3, `gargantuaNear()` l'exclut. Tout ce qui lit la clé suit : `composeKernelKey`/`decodeKernelKey`/`describeKernelKey` (B1, le recensement), `prewarmNear` (le noyau de la Lune anticipé au départ d'un voyage), `coveringVariant`, la sonde du vaisseau (`SWAPPABLE`), la calibration (B4 : `bh.kernelKeys.v2`, le v1 relu une fois par `migrateKeyV1`, l'ancien 3 abandonné — ambigu), le graphe des chargements (K9), `kernel-profiles` (`moon` en 8, nouveau `gargantua-worlds` en 3). **Preuves** : les noyaux des genres 0–7 identiques à HEAD (384 sources spécialisés comparés) ; `tests/near-kind.test.ts` — le source de 8 est exactement celui de 3 sans les mondes de Gargantua (témoin : un 8 oublié est vu), chaque corps et son genre ; `kernel-budget` — rien des mondes de Gargantua dans le noyau de la Lune (témoin : l'ancien partage est vu) ; `kernel-key`, `calibration` (migration). **Proxy (kerr-mini, Dawn 8154, une même course)** : `main` de la Lune 162,9 → **81,3 s** (DXIL 1 217 → 858 Ko), `env` inchangé, lunes (témoin) 84,1 s (`docs/progress/kernels/d3d12-proxy-2026-12-16-ew2c.json`, BASELINE « EW2, third lot »). **Image** : `kernel-golden` et `kernel-equivalence` (`KE_FLAG=nearKinds`) dans le bruit mesuré par des A/A sur HEAD. **Metal** (`trace-ab`, M1 Max) : le pas `trace` de la Lune 0,94–0,96 → 0,84 ms, Mercure 0,77 → 0,69 (−10 à −13 %, quatre courses) ; Mann (même source) bimodal sur HEAD même. **Reste** : le profil `moon` est la clé sans les bits du raster des corps (la Lune au sol les a : non mesurée au proxy) ; le noyau général (à la demande) ; l'anticipation au premier lancement ; aucune minute Windows mesurée (EW3) | proxy D3D12 avant/après dans une course ; `near-kind`, `kernel-budget`, `kernel-key`, `calibration` ; `kernel-golden`, `kernel-equivalence` ; `trace-ab` |
| EW2 — le noyau général (17 déc. 2026, UTC) | **Non fait, par D41** : compilé seulement à la demande, il ne sert pas dans le parcours du joueur (l'étage 0 dessine pendant les attentes) ; une variante « loin de la Terre » le réduirait de 119 k à ≈ 25 k lignes dépliées (`wgsl-inline-size general main --stub …`, estimation statique), sans gain pour le joueur. **EW2 est clos** | `wgsl-inline-size` |
| EW2 — la Lune au sol mesurée (16 déc. 2026, UTC) | Le « reste » du troisième lot : la Lune au sol a les bits du raster, sa clé (1879048928, « Alunir » du titre) n'était pas mesurée au proxy. Nouveau profil `moon-ground` (`scripts/lib/kernel-profiles.ts`, budgets `kernel-budget` ajoutés pour lui seul). **Proxy (kerr-mini, Dawn 8154, une même course)** : `main` **46,2 s** (DXIL 767 Ko) contre 79,2 s pour la Lune d'orbite, `env` 47,8 contre 44,9 s, `shadeLite` 2,0 contre 0,7 s (`docs/progress/kernels/d3d12-proxy-2026-12-16-moon-ground.json`, carnet `compilations.md` 22:06). La clé du sol n'est pas plus lourde : rien à couper ici. **Reste d'EW2** : le noyau général (à la demande, hors parcours) ; aucune minute Windows mesurée (EW3, le PC RTX 4050) | proxy D3D12 ; `kernel-budget` |
| EW2 — quatrième lot : la Terre (22 déc. 2026, UTC, par un agent dans son worktree ; non fusionné à l'écriture) | **Pourquoi** : sur louis-pc (RTX 4060 Laptop, Chrome D3D12), la Terre raster s'établit en 544 s à froid et 395 s à la relance (`main` 235 s, `main` d'une 2ᵉ clé 179 s, `shade` 157 s, `env` 112 s, `discs` 49 s ; les gros recompilés à chaque lancement). Demande de Sam : « Découpe les gros noyaux de la Terre », image identique, coût GPU non dégradé, sans découpe en passes. **Les coupes** (code mort sous les constantes de la clé, ou deux sites d'appel faits un, mêmes arguments et même arithmétique) : la sonde de lumière (`env`) des clés propres à la Terre proche compilée pour la Terre (`envNearKind` : `NEAR_KIND` 1 au lieu de 0, « tout corps proche » ; `coveringVariant` ne la prête à aucun autre corps) ; les mondes à air lointains, la Terre proche, sans marche des nuages (`earthLookSkyNotEarth`) ; le spécialiseur retire une disjonction dont chaque terme est faux ; le décor derrière son bit (`worldSceneryOn`, `sceneryShadowOn`) ; un seul site pour la marche de la forêt, la marche du sol (`earthMarchFrom`), les trois hauteurs du miroir d'eau, `shadeBody` ; `shade` sans le sol d'un autre monde (`EARTH_MAPS_ON`). Nouveau profil `earth-orbit` (clé 33555168). **Lignes inlinées** : Terre raster 165k → 133k (`env` −35 %, `main` −20 %, `discs` −23 %, `shade` −15 %), orbite 89k → 62k ; aucun noyau d'aucun profil n'a grossi. **Proxy (kerr-mini, Dawn 8154, HEAD et le lot dans une même course)** : raster `main` 48,6 → **40,2 s**, `shade` 41,5 → **32,5 s**, `env` 31,1 → **14,0 s**, `discs` 14,2 → **10,9 s** (les quatre 136 → 98 s, −28 %) ; orbite `env` 34,1 → **10,7 s**, `main` 84,6 → 80,5 s (ses boucles, que ces coupes ne touchent pas) ; Lune `main` 78,5 → 64,8 s ; titre 51,5 → 45,0 s (`docs/progress/kernels/d3d12-proxy-2026-12-22-ew2d-*.json`). **Image** : `kernel-golden` (6 vues, HEAD enregistré, A/A répétés) et l'image vivante du raster (3 vues, A B B A) dans l'écart des rechargements du même code. **Metal** (`trace-ab`, M1 Max, 2 passages alternés) : −5,5 à +2,4 %, dans le bruit — aucune perte vue, aucun gain revendiqué. **La 2ᵉ clé** : 33555168 est celle de `game:artemis` (400 km, au-dessus du plafond du raster), où `kernel-compile` démarre avant de se poser à 700 m ; la 3ᵉ vue sur l'iGPU (+ décor) a attendu la même compilation (`pipelineMemo`) et `compileReport()` la compte froide. **Non fait, proposé** : le cas Terre de `kernel-compile` démarré bas ; `compileReport()` qui marque une compilation rejointe ; d'autres sites à fusionner dans le `main` d'orbite (≈ −9,5k lignes, gain DXC non établi) ; un découpage de `shade` par matériau seulement si la mesure sur louis-pc le demande. **Aucune minute Windows après le lot** : la mesure réelle sur louis-pc est à faire (dont : l'`env`, 493 Ko de DXIL au proxy, sous les 696 Ko de la plus grosse entrée vue dans le cache du profil, est-il gardé d'un lancement à l'autre ?) — BASELINE « EW2, fourth lot », carnet `compilations.md`. **Mesuré sur louis-pc le même soir** (run `20261222-200446-kc-ew2d`, 1 passage contre celui du matin) : Terre établie 544 → **378 s** au premier lancement, 395 → **271 s** à la relance ; `env` −55 %, `shade` −29 %, `discs` −26 %, `main` raster −15 % (le proxy disait −55, −22, −23, −17 %) ; témoin trou de ver ≈ −10 % (dérive de la machine). Réponse à la question : **non**, `env` est encore recompilé à la relance malgré ses 493 Ko — la taille n'est pas la cause | proxy D3D12 A/B dans une course ; `kernel-compile` sur louis-pc avant/après ; `kernel-budget` (témoins) ; `tracer-kernels` ; `kernel-golden` ; image vivante du raster ; `trace-ab` |
| **EW3 — La preuve sur une vraie machine** | un PC Windows modeste prêté ou acheté, ou le parcours joué par un joueur volontaire avec `__bh.machine()` et la fiche du kit (RM13) renvoyée. **En cours depuis le 22 déc. 2026 sur louis-pc** (portable MSI, RTX 4060 Laptop + Intel UHD, Windows 11, Chrome D3D12 ; `--host louis-pc`). Ce qui est fait : Kerr Bench 1462 ; le kit machine (orbite, Gargantua ; relief non établi) ; **la classe `louis-pc`, plancher 30, visée 60 (Sam, 22 déc.)**, ses profils écrits depuis la fiche (`couts-env/louis-pc-2026-12-22.json` : budget 17 ms, aucune perte de précision). Les compilations réelles : Terre établie en 544 s au premier lancement, puis 395 s, ses gros noyaux recompilés à chaque lancement (le cache de 512 Mo n'y change rien ; cause non établie) — la correction ×3,4 du proxy est du bon ordre (×2,9–3,9). Carnet `compilations.md`, `machines.md`. **Reste** : le relief et la mer de la fiche ; `profile-floor` joué sur cette classe ; la puce Intel (en cours) ; un PC plus modeste (la classe `windows-small` reste estimée) | Kerr Bench ; kit machine ; `kernel-compile` à froid et relancé ; tests `profiles`, `dashboard-profiles` |
| **EW4 — La fiche des joueurs volontaires** (D31) | depuis le jeu (Labo, `__bh`, TARS), une fiche machine exportée : l'empreinte, le palier, la classe reconnue ou proposée, l'environnement courant, sa cadence et ses intervalles sur 15 s, les compilations vues (`compileReport`) — sans donnée personnelle (pas de nom d'hôte) ; le joueur vole où il veut et la renvoie. **Fait le 16 déc. 2026 (06:15 UTC), par un agent dans son worktree** : `src/quality/machine-sheet.ts` — une action (`MachineSheetAction`) pour trois entrées : Labo ⋯ › « Fiche machine (15 s)… », `__bh.machine.measureSheet(s, { deliver })` / `.sheet()` / `.sheetState()`, l'outil `machine_sheet` de TARS (groupe « monde ») ; la fiche (`kerr-machine-sheet`, v1) : build, date UTC, plateforme et moteur, empreinte, palier, classe reconnue ou proposée (`volunteer-<fabricant>-<cœurs>c`), environnement, réglages de qualité, profil, budget, 15 s mesurées (médiane, p95, p99, histogramme, intervalles bruts, GPU, perturbations : cachée, pause, attente, étage 0…), compilations ; **reconstruite champ par champ par son schéma (`cleanSheet`) avant de quitter la page et à la lecture** — un nom d'hôte injecté est retiré et dit (témoin négatif, `tests/machine-sheet.test.ts`) ; téléchargée et copiée. `bun scripts/machine-kit.ts --sheet <fiche>` la lit (classe, plancher jugé, compilations ; pas de profil : pas de coûts). Graphe de l'interface : menu `lab:more` ancré à `LAB_MORE_ITEMS` (R1c, témoins). e2e `machine-sheet` (clics réels) passé ici ; il a trouvé l'en-tête du Labo ouvert sous la barre du haut (⋯ et ✕ inatteignables), corrigé (`style.css`). **Reste** : une fiche d'une vraie machine Windows (EW3) ; la cible de plancher d'une classe proposée reste à Sam | la fiche relue par le kit (RM13) ; e2e de la fiche |

*E (Windows) est fini quand* une machine Windows modeste réelle tient son plancher dans les environnements de la liste, ses
compilations prévues, mesurées par le kit machine ; avant cela, chaque chiffre de E est « estimé ».
### Questions nouvelles (15 décembre)

Elles s'ajoutent au §6 ; Q1 (contenu ou précision) devient décisive pour D6.

| # | Lot | Question |
|---|---|---|
| Q19 | C5 | **En salon, l'horloge est commune** (une seule règle : aucun menu n'arrête le vol). La simulation figée (D7) peut-elle s'y appliquer ? Proposition : en salon, le joueur qui attend est tenu seul (son appareil gelé à sa place pour les autres), le salon continue. **Répondu le 16 déc. 2026 : ne pas figer en salon (D26).** |
| Q20 | C4 | Le style du filaire : maillage vrai en lignes, balayage de type scanner, ou hologramme — trois maquettes montrées à Sam. **Répondu le 16 déc. 2026 : les trois maquettes, dont le maillage vrai en lignes (D27) ; puis le maillage vrai retenu, optimisé, avec les contours de la Terre (D32).** |
| Q21 | A2 | Le temps de ce Mac : les mesures du M1 Max demandent la machine calme, et la session de vérification formelle y travaille. Quels créneaux ? |
| Q22 | A3 | Le réseau de référence d'un joueur qui découvre un lieu (20 Mbit/s comme E0b ?) |
| Q23 | A2 | Le premier jeu d'environnements de la matrice (dix proposés en A2) est-il le bon ? |
| Q26 | D4 | (numérotée Q25 par erreur dans les entrées du 15 déc. — Q25 était déjà celle de `lightScenery`, A5) L'écran de kerr-mini tourne à **60 Hz** (mesuré le 15 déc. 2026, 16,69 ms), pas à 50 Hz comme l'écrivent CLAUDE.md et le contrat J0 : 25 images/s n'y tombent pas sur un nombre entier de rafraîchissements. Proposition : viser 30 images/s (deux rafraîchissements, budget 30 ms — ce que fait D4) avec le plancher de 24 ; ou remettre l'écran à 50 Hz — **répondu le 16 déc. 2026 : viser 30, plancher 24 (D19)** |
| Q24 | A4, B6 | L'orbite au raster demande d'abord un globe raster qui couvre le disque visible (la pièce actuelle fait ±314 km), puis les aurores et le canal des éclairs dans ses noyaux ([ANALYSE-ORBITE-TRACEE](ANALYSE-ORBITE-TRACEE-2026-12-15.md)). Proposition : garder l'orbite tracée, faire tout de suite l'hystérésis à 100 km et les deux appels manquants, et ne rouvrir B6 qu'avec un prototype de globe mesuré — **répondu le 16 déc. 2026 : garder l’orbite tracée (D16)** |
| Q25 | A5, D | `lightScenery` (palier ≤ 1, d'office) retire du contenu : la ville lointaine jusqu'à 8 km au lieu de 20. D6 ne l'autorise pas d'office. Le garder d'office sur les petites machines (exception de Sam du 9 déc.), ou le proposer au joueur ? **Répondu le 16 déc. 2026 : proposé au joueur (D23), fait le même jour.** |
| Q27 | E (EW0) | Construire le proxy D3D12 sur ce Mac (`scripts/setup-d3d12-proxy.sh` : la branche Dawn de Chrome compilée — plusieurs Go, longtemps) pour mesurer ce qu'un PC Windows compile ? | Sam — **répondu le 16 déc. 2026 : oui (D29)** |
| Q28 | E (EW1) | Quelle machine Windows modeste viser (ex. un portable Intel Iris Xe, une GTX 1650), à quelle définition, avec quelle visée et quel plancher (24 ? 30 ?) ? | Sam — **répondu le 16 déc. 2026 : une petite carte, plancher 30 (D30)** |
| KB3 — Le Kerr Bench des volontaires (hors lots, demande de Sam du 17 déc. 2026) | Le banc du jeu (`…/#bench`, Mesurer › Kerr Bench), qui datait des scènes du traceur d'octobre (`kerr-bench/2`), refait pour ce plan (`kerr-bench/3`) : les **dix environnements** de la matrice placés comme les e2e les placent (`src/quality/env-places.ts`, table commune avec `tests/e2e/lib/environments.ts` et `scripts/profiles.ts`), le jeu **tel qu'il est livré** (Jeu, son automatique, ses gouverneurs), chaque environnement jugé au **plancher de la classe** (la règle de `profile-floor`), ses attentes de compilation et de données (la trace des chargements) ; en profondeur complète, les coûts des leviers de précision (A B B A, témoin positif), le vol J0 enchaîné (70 s) et les profils de l'optimiseur — « Appliquer » les garde pour cette machine (`bh.localProfile`, pris par l'automatique à la place de la classe du labo ; « Retirer »). Tous les sons coupés pendant le banc (Sam). Le **Kerr Score** : les images/s régulières (1000/p95, comptées jusqu'à 60 : au-delà, c'est l'écran qui décide — 120 Hz ici, 60 sur le mini) sur celles du M1 Max, moyenne géométrique × 1000 — **le M1 Max vaut 1000** (Sam : premier passage sur ce Mac, puis kerr-mini ; `src/bench/lab-data.ts`, écrit par `bun scripts/bench.ts --lab`). Le rapport (sans donnée personnelle, relu par son schéma) est ce que **les joueurs volontaires renvoient (EW3, D31)** : `bun scripts/machine-kit.ts --sheet <rapport>` le lit (verdicts ; ses coûts → la fiche `couts-env/` avec `--write-sheet`, puis `scripts/profiles.ts`). Mêmes actions pour l'écran, `__bh.bench` et l'outil TARS `kerr_bench`. e2e `kerr-bench` (contrat). **Passages du labo faits (17–18 déc. 2026, UTC)**, plein écran à l'échelle de l'écran (Retina ×2 sur le M1 Max), cadence bornée à 60 (la règle « borné et soutenu ») : **M1 Max = 1000** (référence, 9/10 au plancher 30 — **J0 sous le plancher : 17,1 images/s, GPU 62 ms à 1872×1175**, la vue E-VILLE au profil emprunté à la mer) ; **kerr-mini = 879** (9/10 au plancher 24, l'orage proche). Deux passages d'essai du M1 Max gardés, en fenêtre 1440×900 ×1 : `-window1440` (borné, 1067) et `-uncapped` (au rythme de l'écran, 1132) ; tous finissent en pression Heavy après 2–3 min. **Fait le 18 déc. 2026** : **le profil ville au Retina du M1 Max** — J0 joué à l'échelle de l'écran (`FLOOR_NATIVE=1`, ×2), A/B en miroir (`scripts/inject-ab.ts`) : le ratio du Jeu (1,25) tenait à froid (59,9 images/s) et tombait chaud (38,9, p95 51,6 ms — run `inject-ab/2026-12-18T0130`) ; **ratio 1** tient froid et chaud (60,2 / 43,7, p95 27,5 / 37,4 — `-T0151`) ; l'ombrage au quart n'y ajoute rien de mesurable ; inscrit dans `TIGHTEN` (`m1max` E-VILLE `{ pixelRatio: 1 }`), puis rejoué tel que le jeu le prend, 4 passages sur 4 au plancher (59,9 → 42,4 images/s en pression Heavy, p95 ≤ 39,2 ms — `-T0207`). Les données de la Terre ne se posaient pas en 90 s dans ces passages : la mesure est celle du joueur qui arrive. **Et le plafond de cadence de la machine** (Sam : « Plafond 60fps sur M1 ») : le réglage `fpsCap` 0 s'appelle « Auto » et prend celui de la classe reconnue (`MachineClass.fpsCap`, `effectiveFpsCap` de quality-policy.ts) — 60 sur le M1 Max, dont l'écran à 120 Hz demandait sinon deux fois les images visées ; le choix du joueur (30, 60, 120) l'emporte. **La référence refaite avec ce profil et ce plafond** (18 déc., `kerr-bench-m1max-complete-2026-12-18-ratio1`, build 4cf485419) : **M1 Max = 1000** (1036 sur l'ancienne référence, qui est périmée), d'où **kerr-mini = 848** (879 sur l'ancienne) ; 9/10 au plancher. **J0 reste sous le plancher dans le bench** : 19,5 images/s, GPU 53,8 ms à 1800×964 ; dans la sonde, la même vue tenait (42 à 60 images/s). Dans les deux cas, les données de la Terre ne se posent pas en 60–90 s : **128 tuiles en échec à J0 sur le M1 Max** (108 au passage précédent), **0 sur kerr-mini** ; pendant la mesure des coûts qui suit, le temps d'image descend vers 20 ms. J0 est donc mesuré en plein chargement. **Piste suivie (18 déc., 11:30 UTC)** : ces tuiles sont des orthophotos IGN z17–18 en pleine Rade d'Hyères, auxquelles l'IGN répond 404 (rien ici). Chacune n'est demandée qu'une fois, et le mini ne demande pas ces zooms en mer. **Elles ne sont pas la cause.** J0 rejoué par le bench tient le plancher seul (59,9), après le relief (59,2) et après le relief avec ses coûts (59,2). Le 19,5 ne vient que de la suite complète, sans cause tranchée : la mémoire au pic (3,0 GiB contre 2,4) ou la fenêtre de ce passage (1440×813) — `profils/ville-retina-2026-12-18/`. **Cause trouvée (18 déc., 11:50 UTC)** : la suite gargantua, orbit, high puis J0, relevée par `bench.ts --watch`, reproduit J0 à 18,4 images/s. La fenêtre ne bouge pas (1800×1130). **Le GPU, à 100,8 °C au bout de 216 s, est bridé par macOS à 389 MHz (30 %) de 226 à 448 s**, et le temps d'image triple exactement sur cette fenêtre (17–25 → 55–100 ms). J0 tombe au moment où le M1 Max sort de son régime. **Question pour Sam** : en jeu soutenu au plafond de 60, le budget de 15 ms garde le GPU à près de 100 % et mène au bridage en 3–4 min — viser moins que 100 % sur cette machine (un budget plus bas, ou un plafond de 30 une fois chaud) ? **Reste** : cette question ; ne plus demander l'ortho IGN fine en mer ; les rapports des volontaires (EW3) | tests `bench-report`, `bench-runner`, `env-places`, `local-profile` ; e2e `kerr-bench` |
| Q29 | E (EW3) | Comment prouver E sur une vraie machine Windows : un PC modeste prêté ou acheté pour le parc, ou des joueurs volontaires qui renvoient la fiche du kit ? | Sam — **répondu le 16 déc. 2026 : un PC à NVIDIA 4050 dans quelques jours, et les joueurs volontaires (D31)** |
| Q30 | RM4 suite | La nuit au M1 Max : le profil actuel (ratio 0,6, ombrage au quart) tient 55–61 images/s ; ratio 0,8 + ombrage complet, l'image que les votes préfèrent, tient 51–60 (mesuré le 16 déc., chaud et frais). Changer le profil de nuit du M1 Max pour celui-ci ? | Sam — **répondu le 16 déc. 2026 : oui (D33), appliqué** |
| Q31 | B1 | L'explorateur des clés atteignables (B1, 16 déc.) ne voit le bit du cache de terrain (K17) dans aucune clé atteignable : la Terre du jeu est toujours dans le monde du trou de ver, avec sa métrique. Le bit garde-t-il une raison d'être (un monde sans trou noir à venir), ou se retire-t-il avec son code ? | Sam — **répondu le 16 déc. 2026 : le garder (D35)** |

---

## 1. Ce qui existe déjà (relevé du 4 décembre, `4ae92e07`)

Le plan s'appuie sur ces outils. Il les étend et les relie ; il ne les refait pas.

### 1.1 Les réglages et qui les décide

| Pièce | Ce qu'elle fait | Limite pour ce plan |
|---|---|---|
| `src/settings.ts` `QUALITY` (low, medium, high, ultra, realtime, game) | préréglages de précision du traceur (pas, epsilon, spp, budget 16/30/60 ms) | globaux : la même valeur partout, en orbite comme au ras d'une ville |
| `src/ui/settings/player.ts`, `menu.ts` | l'écran Réglages du joueur (Graphismes, etc.) | aucun lien vers la machine ni vers le lieu |
| `src/tier.ts` (`guessTier`, `promoted`, `demoted`, `rememberLevel`) | palier d'appareil 0–4 = **un plafond de pixels** (0,5 à 6 Mpx), deviné puis corrigé par la mesure, retenu une semaine par adaptateur | **toutes les puces Apple sont devinées au palier 2** (le M1 et le M1 Max, un facteur 4 à 8 d'écart) ; le palier ne règle que les pixels et quatre valeurs du traceur |
| `src/quality-policy.ts` (`effectiveQuality`, `earthMapQuality`, `LOW_RATE_FLOOR`) | plafonne la précision du mode Jeu automatique par palier, choisit les cartes de la Terre | quatre valeurs du traceur seulement ; rien pour le raster, le décor, l'eau, les nuages |
| `src/game/governor.ts` | échelle dynamique en mouvement, échelle du raster, palier promu ou rétrogradé, proposition d'un cran plus léger sous 15 images/s (`offerLighter`) | réactif : il corrige après coup, une seule dimension (l'échelle) |
| `src/ui/settings/costs.ts` (`SETTING_COSTS`) | coût GPU mesuré de 15 réglages, montré au joueur | **mesuré le 20 oct. sur kerr-mini, périmé** ; chaque réglage seul, sur une seule vue, sans interactions ; quatre réglages écartés (« plus lourd moins cher », inexpliqué) ; aucune mesure de qualité |

### 1.2 Mesurer le coût

`scripts/settings-cost.ts` (chaque réglage léger contre lourd, alternés A B B A, vues figées, ~30 min sur le mini),
`perf-suite`/`perf-ab`/`perf-fps` (e2e), `scripts/trace-ab.ts` (±1 % sur vue figée), `ab-commit.ts`/`ab-e2e.ts` (deux révisions),
`j0-reference` + `scripts/nightly-bench.ts` (vol J0 chaque nuit sur le mini, alerte au-delà de +10 %), `j0-fiche.ts`, le Kerr Bench
(`src/bench/`, Kerr Score, `vram.ts`), le profileur `gpuprof.ts` (libellés par passe, GRAPHICS-PIPELINE annexe A.3), `cadence`
(présentation réelle, fenêtre visible), la sonde des à-coups J7-0 (`tests/e2e/lib/hitch-probe.ts`), `scripts/thermal.ts` (état
thermique des deux Macs, [THERMAL](THERMAL.md)).

### 1.3 Mesurer la qualité

`scripts/quality.ts` (PSNR de l'image temps réel contre la même vue convergée), `flight-quality` (même chose en vol, cockpit),
`motion-quality` (Q6 : simulation figée et avancée de 1/30 s, la netteté en mouvement comparable entre modes), `raster-motion`,
la sonde `export-parity` (export contre écran), `scripts/landscapes-compare.ts` (captures contre photographies Commons),
`kernel-golden` / `kernel-equivalence` (un noyau spécialisé dessine comme le général), `scripts/gallery.ts`.
**Il manque** une mesure perceptive (le PSNR rate le grain, le flou et le scintillement), une mesure de stabilité dans le
temps, une mesure de complétude (tuile manquante, décor pas publié, apparition brusque), et un jugement humain calé.

### 1.4 Compiler

Clé de noyau : `featuresOf` + `costViewMode` + `tuneKey` (`renderer.ts`), ~18 sortes de noyaux spécialisés (`traceVariant` :
`rt`, `q`, `env`, `shade*`, `shadeLite*`, `shadeWater*`, `clouds`…), file de compilation (`CompileQueue`, deux places),
clé en avance (`aheadKey`), **deux anticipations seulement** : `prewarmEarthFlight` (titre ouvert 8 s) et `prewarmNear` (voyage G,
13 nov.). Mesures : `compileReport()`, e2e `kernel-compile` (`KC_COLD=1` vide le cache Metal du mini), `compile-time`,
`j7-first-kernel`, `boot-time`, proxy D3D12. **Les temps de compilation de GRAPHICS-PIPELINE §5.5 datent du 27–28 oct. et sont
périmés** ; les pipelines hors traceur (vaisseau, personnage, raster, post) n'ont **jamais** été mesurés. Ordres de grandeur connus :
Jupiter proche 203 s à froid sur ce Mac, 60 s sur le mini ; Terre sur kerr-pc (D3D12) ~2 min, sans gain de cache au relancement ;
433–784 ms de thread principal au premier noyau de la partie (J7-7).

### 1.5 Charger

Cache de tuiles du SW (10 Go par défaut depuis le 4 déc.), zones hors ligne, départ préchargé (CM3), arrivée de rentrée préchargée
(150 Mo, `arrival-prefetch.ts`), décor en worker, cellules J8. **Au lab** : les tuiles sur disque (`~/Documents/DEV/earth-data`,
`E2E_EARTH_DATA`), partagées entre les deux Macs par le câble (`earth-peer`, 48 Go chacun depuis le 4 déc., thread « Partage de
cache entre ordinateurs ») et `play-cached`. **Conséquence pour ce plan : le lab ne voit plus les attentes réseau d'un joueur qui
découvre un lieu.** Les mesures d'attente doivent se faire aussi cache coupé et réseau bridé (RM8).

### 1.6 Filmer (l'outil promo)

Le réalisateur des e2e (`tests/e2e/lib/director.ts` `recordPromo`, `page-film.ts`, `promo-settings.ts`) : image par image
(la simulation avance de 1/fps s, l'image est rendue seule), données attendues avant chaque plan, réglages appliqués avant la
compilation et **relus chaque seconde** (`cuts.json › render.seen/drift`), `PROMO_FPS=game` (mesure la cadence du jeu au
premier plan), HDR10, son, `E2E_RECORD=1` (n'importe quel e2e filmé en temps réel), la vue « Promo films » du tableau de bord
(plusieurs versions d'un film d'affilée, un seul GPU). C'est **un banc de comparaison déjà prêt** : même trajectoire, mêmes données,
réglages vérifiés, images à pleine définition. Les leçons de beauté sont dans VIDEOS-PROMO §8 (juger à 100 %, mélange temporel,
obturateur, posemètre, l'ordre des scènes).

### 1.7 Les machines du lab

| Machine | GPU | Écran | Cible | Particularités |
|---|---|---|---|---|
| ce Mac | M1 Max | HDR (les mesures de couleur y passent par `hdrMap` : les faire sur le mini) | 60 images/s bornées, soutenues | chauffe (un vol « frais » à 100 °C ne vaut rien) ; à garder calme pendant une mesure |
| kerr-mini | M1, 8 cœurs GPU | 50 Hz, SDR | 25 images/s régulières (40 ms) | machine des A/B, des e2e (depuis le 1er déc.) et du banc de nuit ; rend aussi les films promo |
| kerr-pc (**retiré du parc le 16 déc. 2026, D20**) | RTX 5070 Ti, Windows (D3D12) | — | — | compilations ~3,4× plus lentes que le proxy ; pas de gain de cache Dawn |
| iPad | iPad Pro M1 (`iPad13,8`, 8 Go, GPU M1 8 cœurs), Safari 27.2 / iOS 27.2.1, branché à kerr-mini | tactile, 60 Hz, canevas 1123 × 802 | non fixée (Q17) | [IPAD-TESTS](IPAD-TESTS.md) ; **perd le GPU sur la Terre basse et ne reprend pas** (§0 ter, 9 déc.) |

Hors lab, [WEBGPU-MATERIELS](WEBGPU-MATERIELS.md) : une seule limite décide des fonctions (`maxSampledTexturesPerShaderStage`,
16 ou 48 sous Chrome) ; le reste est la puissance du GPU, de 440 à 3 805 au Kerr Score.

---

## 2. Le diagnostic : ce qui manque pour « le meilleur réglage partout »

1. **Pas d'environnement.** Les réglages sont globaux. Or ce qui coûte change avec le lieu : en orbite, le traceur ; au ras d'une
   ville, le sol, le décor et l'eau (J0 : eau 16,2 ms sur le mini avant le demi-rythme) ; à Gargantua, le mélange temporel
   (84 → 117 ms). Un réglage juste à Toulon est gaspillé en orbite et insuffisant sur Paris la nuit.
2. **Pas de machine.** Le palier ne distingue pas un M1 d'un M1 Max et ne règle que les pixels.
3. **Des coûts périmés et isolés** (20 oct., un réglage à la fois, sans interactions, sans la qualité en face).
4. **Pas de mesure de qualité qui ressemble à l'œil**, ni de jugement de Sam enregistré et réutilisable.
5. **Des compilations subies.** Deux anticipations seulement ; aucune carte des clés qu'un parcours va demander ; temps périmés ;
   un changement de réglage ou de lieu peut changer la clé du noyau en plein vol (GRAPHICS-PIPELINE §7, étapes 12 et 15).
6. **Pas de carte des longues attentes** des parcours réels par machine, à froid et à chaud, cache plein et vide. Sans elle, D4 ne
   peut pas être tranchée.
7. **Les films promo sont tournés au maximum** (ratio 2, chaque pixel), pas au profil d'une machine (D3).

---

## 3. Principes

- **Une seule autorité pour le profil.** Un module (`src/quality/`, nom à confirmer en RM0) possède : les réglages réglables et
  leurs plages, les environnements, la machine reconnue, le profil choisi. Le jeu, les e2e, les benchs et les films le lisent
  **par la même fonction**. Un film « kerr-mini » applique ce que le joueur du mini aurait, pas une copie à la main.
- **Le contenu n'est pas un réglage de performance.** Chaque réglage est classé « contenu » (bâtiments, arbres, nuages volumétriques,
  trafic… : ce que le monde contient) ou « précision » (échelle, taux d'ombrage, pas, portée de détail, résolution des tables) ;
  l'optimiseur ne joue que sur la précision, sauf décision de Sam (Q1).
- **Mesure bornée et soutenue** (13 nov.) : la cadence bornée, la machine chauffée comme après une longue partie, A et B alternés,
  repos thermique vérifié (`thermal.ts`), un seul Chrome par machine (`chrome-lock`), ce Mac au calme pendant ses mesures, une seule
  charge IGN à la fois entre les deux Macs.
- **Toute sonde nouvelle passe ses témoins** (règle 3) : positif (elle voit un défaut injecté : flou, bruit, tuile retirée, image
  figée) et négatif (A/A nul) avant que son chiffre n'entre dans un profil ou une recommandation.
- **Gain maximal écrit avant chaque lot de performance** (règle 1), lu dans la fiche de coût.
- **Provenance partout** : un profil porte la machine, le commit, la date, les mesures qui l'ont produit. Un profil dont le code a
  changé depuis est marqué « à revérifier » par le banc de nuit, pas cru.
- **Juger à 100 %** (VIDEOS-PROMO §8.5) : recadrages 1:1 et images en mouvement, pas des planches réduites.
- **Les références se tiennent dans le même lot** : BH-API, GRAPHICS-PIPELINE, E2E/E2E-CATALOGUE, VIDEOS-PROMO, WEBGPU-MATERIELS, la
  carte docs/README, le journal et l'État courant.

---

## 4. Le vocabulaire du plan

- **Réglage** (« bouton ») : une clé de `Settings` qui change l'image ou le coût, avec sa plage, son type (continu, cran, booléen),
  ce qu'il déclenche (uniforme seul ; nouvelle clé de noyau ; données rechargées ; worker du décor relancé) et sa famille de budget.
- **Environnement** : une classe de scène où les coûts se ressemblent. Première liste, à valider (Q2) :

  | Code | Environnement | Vues de référence existantes à reprendre |
  |---|---|---|
  | E-ESP | espace profond, trou noir, trou de ver (tracé) | scènes Gargantua de `settings-cost`, `promo-gargantua` |
  | E-ORB | orbite basse de la Terre, nuages vus d'en haut | orbite Amazonie (`settings-cost`) |
  | E-HAUT | vol haut (> 5 km), Terre raster | — |
  | E-RELIEF | vol bas sur relief et campagne | Cévennes, Alpes, Chamonix (M0b) |
  | E-VILLE | vol bas sur ville dense | J0 Toulon-Hyères, Paris (ponts, Seine) |
  | E-MER | mer et littoral | Reine, Tarifa |
  | E-PISTE | approche, piste, aéroport, trafic | OIFK, LFTH, KLAX, vue aéroport |
  | E-METEO | orage, pluie, couches nuageuses traversées | orage J0, `cirrus-weather` |
  | E-NUIT | nuit urbaine | parcours nuit J8 |
  | E-SOL | à pied (le marcheur, tracé) | Chamonix (J5-3) |
  | E-ASTRE | Lune, Mars, Titan, Jupiter proche | `moons-ground`, `titan-ground`, `aurora-jupiter` |

  Chaque environnement a des **vues figées** (position WGS84, heure, météo), **un plan en mouvement pas à pas** (la méthode de
  `motion-quality` et du réalisateur) et **un court parcours en temps réel**. Le jeu sait dans quel environnement il est grâce aux
  signaux qu'il a déjà (corps proche `NEAR_KIND`, hauteur sur le sol, raster éligible, bits météo de la clé, densité du décor publié,
  vue cockpit ou extérieure).
- **Machine** : une empreinte (fournisseur, architecture et description de l'adaptateur, limites WebGPU, taille et fréquence de
  l'écran) et une mesure courte (Kerr Score ou micro-banc). Une **classe de machine** regroupe celles qui se ressemblent.
- **Profil** : pour une classe de machine et un environnement, le vecteur de réglages retenu, avec son coût et sa qualité mesurés.
- **Coût** : temps GPU p50/p95 borné et soutenu, temps du thread principal, mémoire, compilations déclenchées.
- **Qualité** : les scores de RM3 et les votes de Sam (RM4).
- **Attente** : un moment où le joueur ne voit pas ce qu'il devrait (noyau qui compile, tuiles, décor), avec sa durée, sa cause et
  ce qui s'affiche pendant ce temps.

---

## 5. Les lots

Quatre phases. A mesure, B choisit et applique, C anticipe, D filme vrai. C peut commencer après RM1, en parallèle de B.

```mermaid
flowchart LR
  RM0[RM0 boutons] --> RM2[RM2 banc de coût v2]
  RM1[RM1 environnements] --> RM2
  RM1 --> RM3[RM3 sondes qualité]
  RM3 --> RM4[RM4 votes de Sam]
  RM2 --> RM5[RM5 optimiseur]
  RM4 --> RM5
  RM5 --> RM6[RM6 parcours réels]
  RM6 --> RM7[RM7 profils dans le jeu]
  RM1 --> RM8[RM8 carte des attentes]
  RM8 --> RM9[RM9 anticipation]
  RM8 --> RM10[RM10 moins de compilations]
  RM8 --> RM11[RM11 stratégies d'attente]
  RM7 --> RM12[RM12 films vrais]
  RM9 --> RM12
  RM12 --> RM13[RM13 qualification continue + autres machines]
```

### Phase A — Mesurer le jeu tel qu'il est

**RM0 — Les boutons (S).** Inventaire généré des réglages qui touchent l'image ou le coût : type, plage, crans du menu, effet
(uniforme, clé de noyau via `featuresOf`/`tuneKey`, données rechargées, décor relancé), famille de budget (GRAPHICS-PIPELINE §8.4),
ceux que le gouverneur bouge déjà, classe « contenu » ou « précision » (proposée, tranchée par Sam en Q1). Un module unique
(`src/quality/knobs.ts` ou équivalent) généré ou vérifié depuis `settings.ts` pour ne pas dériver ; un test unitaire qui échoue si un
réglage nouveau n'y est pas classé. *Fini quand* : la table est dans ce plan et dans GRAPHICS-PIPELINE, le test passe.

**RM1 — Les environnements (M).** Le catalogue du §4 en code (vues figées, plans pas à pas, parcours), le classificateur
d'environnement (pur, testé sur des états enregistrés, avec hystérésis pour ne pas basculer à chaque image au passage d'un seuil),
exposé en `__bh` (lecture seule) et dans le HUD de diagnostic. *Fini quand* : le classificateur reconnaît chaque vue de référence
(tests unitaires), un e2e court le montre basculer sur une descente orbite → ville, et Sam a validé la liste (Q2).

**RM2 — Le banc de coût v2 (M).** `settings-cost.ts` étendu : par environnement, par bouton, A B B A, cadence bornée, machine chauffée
puis tenue (protocole J0), GPU par passe (`gpuprof`), thread principal, mémoire (`vram.ts`), compilations déclenchées. Les
interactions par un plan réduit (chaque bouton depuis une base, puis les paires qui partagent une passe : échelle × taux d'ombrage,
portée × décor, eau × réflexions), pas la grille complète. Les témoins : A/A, et un coût injecté connu (une boucle GPU de durée
réglée) que le banc doit retrouver. Les quatre réglages écartés le 20 oct. expliqués. Sur kerr-mini puis le M1 Max (au calme).
*Fini quand* : une fiche par machine (tuiles, graphique coût par bouton et par environnement), `costs.ts` régénéré, la mesure
remplacée marquée « périmée » dans GRAPHICS-PIPELINE.

**RM3 — Les sondes de qualité (M).** Une référence par vue = la même vue convergée, chaque pixel tracé, ratio 2 (le chemin de
`quality.ts`, `film.still`), à la même définition de sortie. Quatre mesures :
1. **Fidélité perceptive** : FLIP (NVIDIA ꟻLIP) et SSIM contre la référence ; le PSNR gardé pour la continuité. La bibliothèque est
   examinée selon la règle des bibliothèques (licence, Bun, coût) ; implémentation TS de préférence, pour tourner sur le mini sans
   numpy (Q4).
2. **Netteté en mouvement** : les images pas à pas du plan en mouvement contre la référence convergée à la même pose (Q6 de
   PLAN-REFRACTION-HORIZONS, `motion-quality`).
3. **Stabilité dans le temps** : le scintillement (différence d'une image à la suivante, caméra immobile puis panoramique lent,
   compensée du mouvement) — arbres, eau, reflets, câbles, bords de tuiles.
4. **Complétude** : lue dans l'état du moteur (tuiles en attente, décor publié, couronnes manquées, LOD qui saute), pas dans les pixels.

Les témoins : flou, bruit, image décalée d'une image, tuile retirée injectés, qui doivent être vus ; A/A nul. *Fini quand* : les quatre
sondes ont passé leurs témoins sur les deux Macs et leurs chiffres sur trois environnements sont montrés à Sam.

**RM4 — Les votes de Sam (S).** Une page (vue du tableau de bord, montrée dans T3) : paires anonymisées A/B, recadrage 1:1 et clip en
mouvement de deux secondes, « A mieux / B mieux / pareil ». Les votes sont gardés dans le dépôt (`docs/quality/votes.jsonl`, avec
les vues, réglages et commit). Ils servent à caler le seuil « différence visible » de chaque sonde, par environnement. *Fini quand* :
une séance de votes (taille en Q5) a calé les seuils, et le désaccord sonde/œil restant est écrit.

### Phase B — Trouver et appliquer les meilleurs réglages

**RM5 — L'optimiseur (M).** Pour chaque (machine, environnement) : la meilleure qualité sous contraintes. Contraintes : GPU p95 dans
le budget (16,7 ms M1 Max, 40 ms mini, ou la cible propre à l'environnement selon Q6), thread principal, mémoire, aucun bouton
« contenu » baissé, résolution interne au-dessus du plancher (Q7). Méthode : d'abord le meilleur rapport « qualité gagnée par ms »
bouton par bouton, à partir des fiches RM2 et RM3, puis le vecteur choisi revérifié en entier (les interactions), puis les
voisins immédiats essayés. Sortie : un fichier de profils par classe de machine (`src/quality/profiles/…`) avec sa provenance, et
la **frontière qualité/coût** montrée à Sam : chaque candidat en point, le profil choisi entouré. Sam valide en votant sur les
deux ou trois derniers (D2). *Fini quand* : un profil validé par environnement pour le mini et le M1 Max.

**RM6 — Le profil en parcours réel (M).** Les profils joués en temps réel sur les parcours (titre → vol libre, approche, ville
de nuit, orbite → rentrée, voyage G), fenêtre visible pour la cadence : cadence présentée (`cadence`), à-coups (`hitch-probe`), âge
des instruments, chaleur soutenue. C'est le **gros e2e** de la phase. Un échec renvoie à RM5 pour cet environnement. *Fini quand* :
les deux machines tiennent leur cible sur chaque parcours, mesuré, montré à Sam.

**RM7 — Les profils dans le jeu (L).** Le module d'autorité (§3) : la machine reconnue (empreinte + mesure retenue, à la place du
palier deviné quand un profil existe), le profil appliqué à l'entrée de chaque environnement **sans à-coup** (un changement qui
change la clé du noyau est compilé avant d'arriver, RM9 ; sinon il attend, Q8), le gouverneur gardé comme ajustement fin sous le
profil. En mode Jeu automatique, le profil est appliqué ; une machine inconnue reçoit la proposition du profil le plus proche
(panneau ou TARS, même action métier que la proposition de `offerLighter`) ; un réglage changé à la main reste au joueur. L'écran
Réglages montre « Profil : kerr-mini · vol bas ville » et le coût mesuré des réglages pour cette machine. `__bh.profile` (BH-API),
pour que les e2e et les films lisent le même profil. Règle 2 : l'ancienne règle (palier deviné, plafonds de `effectiveQuality`)
perd son chemin au lot de retrait suivant, daté. *Fini quand* : les e2e ciblés et le parcours RM6 passent avec les profils en
jeu, et une machine inconnue (le PC sous un autre nom, ou un profil effacé) voit la proposition.

### Phase C — Des compilations et des chargements prévus

**RM8 — La carte des attentes (M).** Chaque compilation (clé, sorte, durée, déclencheur, bloquante ou non) et chaque attente de
données (tuiles, cartes, décor, cellules) tracées le long de parcours réels de tous les modes : titre → chaque mode, missions,
voyage G (Lune, Mars, Jupiter), rentrée du Ranger, vue aéroport, guerre, marcheur, changement de réglage, arrivée d'une météo,
nuit. **À froid** (`KC_COLD`) **et à chaud**, **cache du lab coupé** (`E2E_EARTH_DATA=0`) avec un **réseau bridé** de joueur, puis
cache plein, sur le mini et le M1 Max. Les pipelines hors traceur mesurés pour la première fois. Les chiffres de
GRAPHICS-PIPELINE §5.5 et §7 renouvelés (les anciens marqués « périmés »). *Fini quand* : une frise par parcours et par machine
(ce que voit le joueur seconde par seconde, en captures) et le classement des attentes par durée × fréquence. C'est la base de la
réponse de Sam à D4.

**RM9 — L'anticipation (L).** Un module unique, à la place de `prewarmEarthFlight` et `prewarmNear` qui en deviennent deux cas :
à partir de l'état du jeu (le mode choisi au titre, le plan de mission, la cible d'un voyage, le plan de vol et la route, la météo
qui arrive, la tombée de la nuit, la descente vers un environnement, le profil du prochain environnement), il prévoit les clés de
noyau et les données qui seront demandées, et les prépare en arrière-plan **dans un seul budget** partagé avec le préchargement
des tuiles (`arrival-prefetch`, départ CM3). Les démarrages de compilation, qui coûtent du thread principal (J7-7), sont placés aux
moments où un à-coup ne se voit pas (titre, voile, voyage, rail). Mesures : le taux de réussite (la clé prête quand on en a besoin),
les compilations faites pour rien, le coût de l'anticipation elle-même. *Fini quand* : sur les parcours de RM8, les attentes de
compilation des cas prévisibles sont sous un seuil fixé par Sam (Q10), mesuré à froid.

**RM10 — Moins de compilations, plus courtes (L, par lots).** Côté shaders, guidé par la carte RM8 et lot par lot (règle 1) :
réduire les clés qu'un parcours traverse (un bit de clé qui pourrait devenir une branche uniforme bon marché, mesuré), garder les
noyaux petits (décision du 12–13 nov.), viser d'abord les gros coûts mesurés (Jupiter proche, `main` D3D12, premier noyau de la
partie), étudier ce que Chrome garde d'une session à l'autre par plateforme (cache Metal conservé sur macOS, pas de gain Dawn sur
Windows) et ce qu'on peut compiler pendant l'intro. *Fini quand* : chaque lot ouvert a son gain mesuré à froid sur deux machines
au moins.

**RM11 — Les stratégies d'attente (selon D4, M).** Avec la carte RM8 et ce que RM9 et RM10 n'ont pas pu supprimer, Sam choisit par
classe d'attente ce qu'on montre : un rail dans le moteur (voyage, orbite tracée, approche lente, ciel d'attente : caméra
cinématique, son et TARS qui continuent, durée réglée sur l'attente prévue), une vidéo pré-rendue par l'outil promo (poids à
télécharger, image qui n'est pas l'état du monde), un secours, ou un mélange. Les rails réutilisent le réalisateur (`pathAt`, plans
sans à-coup), `__bh.tour` et le voyage G. *Fini quand* : chaque attente longue de la carte a sa réponse, prototypée et jouée dans
un parcours, montrée à Sam.

### Phase D — Des films vrais, une qualification continue

**RM12 — Les films au profil réel (M).** Le réalisateur reçoit `PROMO_PROFILE=<machine>` : il applique le profil du module d'autorité
**environnement par environnement**, comme le jeu (le classificateur tourne pendant le film), image par image à la cadence du jeu
**mesurée par plan** et non plus une fois au premier plan (limite connue de `PROMO_FPS=game`). Le carton dit la machine et le
profil. Un film témoin en temps réel (`E2E_RECORD=1`, même parcours, même machine) l'accompagne, et une sonde de parité (RM3)
compare les deux images : le film image par image doit montrer la même image que le jeu, aux à-coups près. `cuts.json` garde le
profil vu à chaque seconde (`render.seen`). *Fini quand* : un film par machine (mini, M1 Max) sur trois environnements au moins, sa
parité mesurée, montré à Sam ; puis les films de PV5 selon Q12.

**RM13 — La qualification continue, d'autres machines (M).** (30 déc. 2026, décision de Sam : plus de test automatique de nuit sur les Macs, le banc se
lance à la main — [E2E.md](E2E.md).) Le banc de nuit du mini revérifie chaque nuit un sous-ensemble des
profils (coût et qualité, vues figées) et alerte si un commit les a fait sortir de leur budget ou baisser en qualité. Une vue
« Profils » du tableau de bord montre la frontière qualité/coût, les votes, l'historique. Un « kit machine » (une commande, sur
une machine nouvelle : empreinte, micro-banc, sondes, proposition de profil) ouvre kerr-pc, l'iPad, puis d'autres ordinateurs
(Q14). *Fini quand* : une alerte de témoin (régression injectée) est attrapée par le banc de nuit, et le kit a produit le profil de
kerr-pc (critère retiré le 16 déc. 2026 : kerr-pc n'est plus dans le parc, D20 ; le kit reste prêt pour une machine nouvelle).

### Les e2e dans ce plan

- **Les e2e normaux tournent sous un profil déclaré.** Le harnais applique le profil de la machine du lab (ou le dit quand un test
  impose ses réglages), et l'écrit dans son bandeau. On teste ainsi le jeu du joueur, pas une configuration de test.
- **Les e2e de mesure** (RM2, RM3, RM6, RM8) suivent E2E et E2E-VOLS : attentes plafonnées et dites, réglages relus, cockpit par
  défaut, captures aux moments clés montrées à Sam, sorties complètes en fichier (jamais tronquées).
- **Les films** (RM12) réutilisent les scénarios de PV4/PV5 ; ils ne remplacent pas les e2e de vol.

---

## 6. Les questions, à répondre au fil des lots

| # | Lot | Question | Qui répond, quand |
|---|---|---|---|
| Q0 | — | Mode du plan : normal (vérifié au fil de l'eau) ou speed (un gros e2e à la fin de chaque phase) ? Proposition : normal pour A (des sondes neuves, à témoins), speed possible pour B à D. | Sam, avant RM0 |
| Q1 | RM0 | Quels réglages sont du **contenu** intouchable, lesquels de la **précision** que l'optimiseur peut baisser ? (Cas limites : densité de l'herbe, décor « équilibré », portée du détail, nuages volumétriques, FFT de la mer, ombres du décor, reflets SSR.) | Sam, sur la table de RM0 |
| Q2 | RM1 | La liste des environnements est-elle juste et assez fine ? (Ville de jour et de nuit séparées ? Cockpit et vue extérieure séparés ? Les astres un par un ?) | Sam — **répondu le 16 déc. 2026 : gardée (D25)** |
| Q3 | RM2 | Quel temps de lab par semaine pour les campagnes ? Le mini fait aussi le banc de nuit, les e2e et les films ; ce Mac doit rester calme pendant ses mesures. | Sam, avant RM2 |
| Q4 | RM3 | FLIP et SSIM conviennent-ils, ou faut-il aussi une mesure apprise (LPIPS : poids d'un réseau, Python) ? Calcul en TS (portable) ou en Python ? | la mesure (témoins), puis Sam |
| Q5 | RM4 | Combien de paires par séance de votes, et à quel rythme ? | Sam — **répondu le 16 déc. 2026 : environ 40 paires (D24)** |
| Q6 | RM5 | La cible est-elle la même dans tous les environnements ? (60 sur le M1 Max partout, ou 30 accepté pour l'espace tracé et la vue fixe de l'observatoire ? 25 sur le mini partout ?) | Sam, sur la frontière de RM5 |
| Q7 | RM5 | Le plancher de résolution interne : 2/3 par axe (hypothèse de la stratégie §8.1) ? 0,5 seulement avec sa preuve après désocclusion ? | la mesure, puis Sam |
| Q8 | RM7 | En vol, un changement de profil peut-il changer la clé du noyau (compilée d'avance), ou seulement des valeurs sans recompilation ? | la mesure RM8/RM9, puis Sam |
| Q9 | RM7 | Sur une machine inconnue, un micro-banc au premier lancement est-il acceptable ? Combien de secondes, à quel moment (pendant l'intro) ? | Sam |
| Q10 | RM9 | Quelle attente de compilation est acceptable à froid, par moment (lancement, voyage, changement de lieu) ? | **répondue le 16 déc. 2026 (D39)** : le voile ≤ 5 s, aucune image figée, le reste libre |
| Q11 | RM11 | **(D4)** Pour chaque classe d'attente longue : rail dans le moteur, vidéo pré-rendue, secours, ou mélange ? | Sam — **répondu le 16 déc. 2026 : rails dans le moteur (D17)** |
| Q12 | RM12 | Les films déjà tournés au maximum (les sept films et la bande-annonce de PV5) : retournés au profil réel, ou gardés comme vitrine avec la mention de leurs réglages ? | Sam — **répondu le 16 déc. 2026 : gardés en vitrine, réglages mentionnés (D18)** |
| Q13 | RM12 | La bande-annonce publique montre-t-elle le mini, le M1 Max, ou les deux côte à côte ? | Sam — **répondu le 16 déc. 2026 : le M1 Max, indiqué (D21)** |
| Q14 | RM13 | Quand ajouter kerr-pc, l'iPad, d'autres ordinateurs ? Avec quelle cible pour le PC ? | Sam — **kerr-pc retiré du parc le 16 déc. 2026 (D20)** ; l'iPad et d'autres ordinateurs restent à Sam |
| Q15 | RM3/RM12 | Les profils doivent-ils aussi couvrir le HDR (l'écran de ce Mac) ? Les mesures de couleur restent sur le SDR du mini. | Sam — **répondu le 16 déc. 2026 : non, SDR seul (D22)** |
| Q16 | M1/M3 | La Terre **au-dessus de 100 km** (orbite) et **le marcheur** passent-ils au raster, pour qu'il n'y ait plus de Terre tracée ? (Le ciel resterait dessiné par `main`.) | Sam, sur les mesures de M1 |
| Q17 | M2 | La cible de l'iPad (et du pipeline allégé) : 30 images/s régulières ? 25 comme le mini ? Le plancher de résolution interne de la petite machine ? | Sam, sur les mesures de M1/M2 |
| Q18 | M2 | Qu'est-ce qui est **intouchable** dans le pipeline allégé (le monde contient la même chose) et qu'est-ce qui peut y être remplacé par une version plus simple (eau, nuages, ombres, décor lointain) ? | Sam, sur les fiches de M1 |

---

## 7. Risques

- **Le bruit de mesure** (M1 Max « Heavy GPU » ±80 %, chaleur, autres sessions sur le même GPU, Agent Universe sur le lab) : protocole
  J0, alternance, repos thermique, `chrome-lock`, demander la suspension d'Agent Universe avant une campagne.
- **L'explosion combinatoire** : des boutons × des environnements × des machines. Réponse : un plan réduit (RM2), l'optimiseur glouton
  puis vérifié (RM5) et des environnements regroupés.
- **Le surapprentissage sur les vues de référence** : chaque profil revérifié en parcours réel (RM6), et une vue tenue à l'écart pour
  le contrôle.
- **Des profils périmés par le code des autres sessions** : leur provenance et le banc de nuit (RM13).
- **Des métriques qui ne voient pas ce que voit Sam** : ses votes calent les seuils (RM4), et un écart persistant reste écrit, pas caché.
- **Le cache du lab qui masque le réseau d'un joueur** : RM8 mesure cache coupé et réseau bridé.
- **Le cache Metal de macOS** garde des noyaux d'un profil Chrome à l'autre : un « froid » ne l'est qu'avec `KC_COLD` (seulement sur
  le mini). Un premier lancement chez un joueur Windows est plus lent que tout ce que mesure le lab sur Mac.
- **Un changement de profil qui fait lui-même un à-coup** : interdit sans compilation d'avance (RM7/RM9).
- **IGN** : une seule charge lourde à la fois entre les deux Macs (429).

## 8. Ce que ce plan ne fait pas

Pas de réécriture du renderer ; pas de contenu supprimé pour une cadence ; pas d'image dégradée pour le mini au-delà des décisions de
Sam ; pas de nouvelle machine achetée ; pas de bibliothèque ajoutée sans son examen (§18 de la stratégie) ; il ne change rien aux
cibles de cadence décidées ; les films de vitrine déjà faits restent tels quels jusqu'à Q12.

## 9. Ce qui sera réutilisé, ce qui sera retiré

**Réutilisé** : `settings-cost.ts`, `quality.ts`, `motion-quality`, `flight-quality`, `cadence`, `hitch-probe`, `kernel-compile`,
`j0-reference`, le banc de nuit, le Kerr Bench, le réalisateur des films, le tableau de bord, `thermal.ts`, `remote.ts`, le cache de
données du lab. **Retiré, au lot de retrait daté (règle 2)** : le palier deviné quand un profil mesuré existe, les plafonds de
`effectiveQuality` que le profil remplace, les deux anticipations séparées (`prewarmEarthFlight`, `prewarmNear`) fondues dans RM9,
`costs.ts` écrit à la main ou périmé.

## 10. Contribution à la destination

Stratégie §8 (régularité, temps jusqu'à une scène utile, profils par machine au lieu d'une cible unique), §19 (expérience continue :
transitions et attentes), J7 (à-coups), 60 images/s progressifs : on mesure enfin, par machine et par lieu, où va chaque ms et ce
qu'elle rapporte à l'image. Aucun gain n'est attendu de l'écriture de ce plan.

## 11. Le carnet (dès maintenant, avant la mise en œuvre)

Décision de Sam du 4 décembre 2026 : en attendant les lots, chaque session ou agent qui recueille une information utile au plan
la note dans [docs/progress/reglages-machines/](progress/reglages-machines/README.md) (coûts, temps d'image, compilations,
attentes, qualité d'image, films et rendus, machines). La consigne est dans CLAUDE.md et AGENTS.md (section temporaire « Carnet du
plan des réglages par machine »). **Quand le plan sera terminé, cette section sera retirée de CLAUDE.md et d'AGENTS.md.** Le
carnet est la première source de RM2, RM3, RM8 et de la décision D4.

## 12. État des lots

| Lot | État |
|---|---|
| RM0–RM13 | non commencés (4 déc. 2026) |
| M2 (iPad) | **commencée le 9 déc. 2026** : l'iPad relié et piloté (`ipad.ts diag`), le plantage reproduit 5 fois sur 6, deux constats (§0 ter). **Lot 1 fait** : la reprise après une perte que la page n'a pas demandée, puis le rechargement sur le vol sauvé quand Safari ne rend plus d'adaptateur (`gpu-loss.ts`, témoins unitaires et e2e, vu sur l'iPad). Serveur du lab et cache e2e servis à l'iPad (§0 quater). Reste : la cause de la perte (lot 2 : mémoire, horodatages par passe, bissection). **Lot 2, 9 déc.** : la cause trouvée (jetsam,
§0 ter) ; les allègements des petites machines, chacun un réglage (Labo › Rendu › Petites machines : `lightPixelCap`,
`lightCraftMaps`, `lightKernels`, `lightStillTrace`, `auto` = tier ≤ 1), plus les imposteurs paresseux ; première série A/B
biaisée par les pages que le banc laissait vivantes ; **série équitable : 8 sur 8 sans mise à mort, avec et sans allègements**
(ceux-ci gardent le processus GPU sous 300 Mo 3 fois sur 4) ; outils de l'iPad (`ipad-device.ts`) |
| M1, M3 | non commencées (9 déc. 2026) ; M1 devient le chantier A (15 déc.) |
| A0 | **fait le 15 déc. 2026** : le worktree fusionné dans `main` (10 conflits, contrôles statiques, `check:impact`), voir le journal |
| A1 | **fait le 15 déc. 2026** : le registre des attentes (`src/load/register.ts`, `__bh.loads`) classe chaque image I/V/A/B et garde chaque travail avec ses dates ; témoins A/A, A (image retenue 2,5 s) et B (perte du GPU) passés en e2e `load-register` sur le M1 Max. Pas encore affiché dans Labo : C1 le montrera. Coût par image : < 20 µs en test unitaire, non mesuré en jeu |
| A2 | **fait le 15 déc. 2026** : la matrice (`tests/e2e/probes/pipeline-matrix.e2e.test.ts`, `scripts/pipeline-matrix.ts`) écrite en annexe C de GRAPHICS-PIPELINE, kerr-mini et M1 Max ; témoins passés sur les deux (A/A à 1–10 %, passe `trace` coupée par 5 en blocs de 2). Le M1 Max n'était pas calme (pression thermique d'autres sessions) : une carte, pas un verdict. Les vols F-35 cabraient au premier passage : autopilote hauteur-cap-vitesse ajouté, assiette écrite dans chaque ligne. Vue du tableau de bord : pas encore |
| A3 | **première partie faite le 15 déc. 2026** : `load-walk` (titre → Ranger → Gargantua, Terre, perte du GPU) à vrai froid et à chaud sur kerr-mini, à chaud sur le M1 Max ; frise à 1 Hz, classes observées. Restent : F-35 en vol bas et A320 en approche, réseau bridé (Q22) |
| A4 | **fait le 15 déc. 2026** (lecture du code) : [ANALYSE-ORBITE-TRACEE](ANALYSE-ORBITE-TRACEE-2026-12-15.md), inventaire des fonctions de l'orbite tracée face au raster ; proposition Q24. Coût de présence du sol tracé dans les noyaux raster : non mesuré |
| A5 | **fait le 15 déc. 2026** : `src/quality/knobs.ts` (126 réglages classés), annexe générée ci-dessous, `tests/knobs.test.ts` ; Q25 ouverte |
| B1 | **première étape faite le 15 déc. 2026** : `composeKernelKey` (fonction pure, `src/system/kernel-key.ts`) recalcule la clé à chaque image à côté de `writeParams` ; 0 écart sur les parcours de A3 ; recensement des clés atteintes par génération (`renderer.keyCensus`). L'explorateur Bun des clés atteignables : à faire. **Explorateur fait le 16 déc. 2026 (16:45 UTC, par un agent dans son worktree)** : `tests/verify/keys-explore.test.ts`, son monde `tests/verify/key-world.ts`. Le monde ne simule pas le renderer : il garde ce que `writeParams` lit (les réglages de la scène tels que `applyPreset` les pose, le corps proche, la hauteur, la latitude, le marcheur, la zone et la région du sol satellite, les données arrivées) et en tire les entrées avec les fonctions du jeu : le `featuresOf` du renderer lui-même, `sceneBodies`, `nearKindOf`, `bodyHasAir`, `reliefMax`, `rasterCeiling`, `weatherAt`/`weatherGpu`. Les conditions de `writeParams` y sont écrites une fois chacune, puis `composeKernelKey` compose la clé. On part du titre du premier lancement. Les actions sont les lancements du titre (vol, marche, orbite, Lune, Mars), les 89 scènes réduites à 37 groupes d'effet égal, les voyages vers chaque corps, les hauteurs, la marche, les latitudes et les zones du sol satellite. À chaque état, toutes les vues sont essayées : la météo (11 préréglages réduits à 4 effets), les aurores, la nuit, une éclipse, une piste proche. Deux appareils sont explorés, avec ou sans l'indice raster. Les décisions sont appliquées : raster seul à la surface (15 déc.), orbite tracée (D16). Résultat : **624 états, exploration close, 160 clés de parcours (107 noyaux distincts ; 152 sur un appareil avec l'indice, 100 sans)**, et 1 140 clés de plus en changeant un ou deux réglages du trou noir depuis chaque départ. Le genre 8 (la Lune) et les 8 genres de corps sont tous atteints. Invariants KEY-1…5, avec témoins : la clé se compose sous 2³¹ et se recompose une fois décodée ; son `NEAR_KIND` est celui du corps ; aucun bit n'est inconnu du graphe des chargements ; raster à la surface sauf repli déclaré ; orbite tracée. Les clés réellement vues par la marche A3 du 15 déc. (migrées en v2) sont toutes dans la liste. **Liste générée** : `src/load/reachable-keys.ts` (`bun scripts/reachable-keys.ts --write`, `--check` échoue si elle est périmée, le test aussi), rang par appareil, noyau (deux clés aux mêmes constantes ne font qu'une compilation), chemin le plus court. **Trouvé en route**, corrigé et gardé : (1) la météo terrestre posait le bit 1024 sans son entrée, donc chaque image nuageuse sous 32 km comptait un écart dans `keyMismatches` ; un test exige désormais que chaque site nomme son entrée. (2) AH1 (`prewarmEarthFlight`) compilait, au premier lancement, la clé des réglages du titre (jet, sans trou de ver) au lieu de celle du vol ; il prend maintenant `gameWorldSettings`, que le test « AH1 » de l'explorateur vérifie. (3) Le bit du cache de terrain (K17) n'apparaît dans aucune clé atteignable : la Terre du jeu est dans le monde du trou de ver, avec toujours la métrique du trou. Ce point est noté, sans rien changer. Mutation `kernel-keys` (`composeKernelKey`, `nearKindOf`, `firstLaunchKeys`, `calibrationPlan`) : 35/35, 1 équivalent motivé. **Reste** : le modèle reprend `writeParams` à la main, et la preuve à l'exécution reste `keyMismatches` et le recensement ; ce qui reste hors du modèle est écrit en tête du monde (leviers du Labo, noyau de qualité, sondes, `earthPipeline: "trace"`) |
| B2 | **première étape faite le 15 déc. 2026** : un étage 0 unique (`src/shaders/stage0.wgsl`, `src/system/stage0.ts`), compilé au démarrage (≈ 0,94 s sur le M1 Max, parmi le reste du démarrage), dessine une image neuve quand le traceur n'a ni sa clé, ni la générale, ni un substitut : étoiles, ombre et anneau du trou noir, corps proche en filaire sur son ellipsoïde (WGS84 pour la Terre, aplatissement de Jupiter et Saturne), ciel d'air au ras du sol. Le registre classe ces images V « stage-0 ». e2e `stage0` (contrat) : 0 image A sur 2,5 s de noyaux manquants en orbite, en F-35 à 600 m et à Gargantua ; le témoin (étage 0 coupé) redonne 2,5 s de A. Restent : une variante par famille si la mesure le demande, le style définitif du filaire (C4, Q20), le coût de présence par image (non mesuré) |
| B3 | **première étape faite le 15 déc. 2026** : la file unique (`src/load/anticipation.ts`, `renderer.anticipation`) remplace l'ensemble `prewarmKeys` ; titre, voyage, clé en avance et calibration y passent avec leur source, et chaque clé garde son sort (à temps et son avance, en retard, compilée pour rien), lu par `__bh.loads.anticipation()`. Tests unitaires ; en jeu : non mesuré (gros e2e de fin de B). Restent les autres demandeurs (`tools.ts`, `applyPreset`, sauvegardes, trou de ver, météo, plan de vol), le budget commun avec les tuiles et le placement des démarrages (J7-7) |
| B3 — les menus (D36) | **fait le 16 déc. 2026 (UTC)** : la file reçoit une source « menu » (`renderer.menuAhead`, `menuAheadStop`, `pumpMenu`) : deux compilations à la fois (une à côté d'une calibration), la suivante à l'arrivée d'une clé, celles pas prêtes abandonnées à la fermeture (les compilées restent, comptées « à temps » si le joueur choisit ensuite leur scène, « pour rien » sinon). **La galerie des scènes** demande les clés de ses scènes affichées (filtre, recherche), celles de l'explorateur B1 (`reachable.ts` `sceneKeys` : le chemin direct `scene:<nom>`, la plus probable d'abord, une par noyau, au plus 8) ; **le panneau Météo** demande la clé du bit de météo proche retourné (K12, 1024 ; aucune sous le profil Terre-raster, qui le fixe) ; **l'écran Charger** demande les clés que gardent les sauvegardes (`GameSave.kernelKey` {v: 2, key}, écrit par `tools.snapshot`). Graphe des chargements : anticipation **AH9**, nommée par T5 (scène), T9 (sauvegarde) et T16 (météo) ; K1–K5 sortent du cliquet LOAD-3 (9 → 4 : restent K10, K20, K21, K22). Preuves : `tests/menu-ahead.test.ts` 3/3 (témoins : deux à la fois puis la suivante, une à côté d'une calibration, abandon à la fermeture ; négatif : la clé vivante, une clé compilée, rien), `tests/reachable-keys.test.ts` (sceneKeys, témoins), e2e `menu-ahead` 3/3 sur ce Mac (sans fenêtre) : galerie 8 noyaux demandés, un prêt en 0,4 s galerie ouverte (cache Metal chaud), 7 abandonnés à la fermeture ; météo : la clé 33556192 demandée (33555168 ^ 1024) ; sauvegarde gardant la clé vivante, rien demandé ; la sauvegarde changée vers une autre clé, demandée. Coût : non mesuré (une compilation en fond pendant un menu). **Le trou de ver mesuré le même jour** (sonde `probes/wormhole-key`, M1 Max, sans fenêtre) : la clé est la même à notre embouchure, dans la gorge et du côté de Gargantua (134218464 : trou de ver, disque épais, corps, métrique, aucun corps proche) — la traversée ne compile rien, rien à anticiper (T13 garde sa classe A à froid jusqu'à une traversée regardée : ses données, pas ses noyaux). **Le plan de vol** : un voyage vers un corps est déjà couvert (`prewarmNear`, AH2) ; un plan de vol d'avion reste sur la Terre au profil raster, qui fixe ses bits (AH5) — aucune clé nouvelle, raisonné et non mesuré. **Restent** : le budget commun avec les tuiles, le placement des démarrages (J7-7) |
| B3 — le départ le plus probable compilé au titre (D40) | **fait le 17 déc. 2026 (UTC)**. Le départ « vaisseau, du côté de Gargantua » (le parcours de référence A3) manquait au recensement des clés : la calibration du premier lancement ne le compilait jamais. Au choix, le joueur attendait 17 s sous l'étage 0, le monde filaire (le profil des passes : pas de passe « trace » avant le noyau de la scène — le noyau général ne démarre que la file vide) (kerr-mini, à froid). **Fait** : l'explorateur des clés reçoit les destinations du titre qui lui manquaient (`tests/verify/key-world.ts` : `title:gargantua` en tête par D40, puis `title:orbit-mars` et `title:near-saturn`) ; la liste générée gagne `START_KEYS` (la clé propre de chaque départ, par appareil) ; la calibration du premier lancement compile Gargantua en 2ᵉ, juste après le titre ; la liste « En vaisseau » compile d'avance ses départs tant qu'elle est ouverte, celui sous le pointeur d'abord (`TitleGame.ahead` → `renderer.viaKeysAhead` → `menuAhead`, comme D36). **Mesure** (sonde `launch-saccade` `LS_REAL=1 LS_TITLE_S=25`, à froid, A/B 2 × 2 alterné sur kerr-mini, base `34861cfba`) : le noyau du départ **prêt 15 s avant le choix** (compilé de −25,7 à −14,7 s), contre une compilation de +0,6 à +17,1 s après le choix ; trous de plus de 250 ms **10 et 10 (5,1 s) → 5 et 7 (3,3 et 3,9 s)**. Limite : le joueur qui choisit dans les 20 premières secondes du titre attend encore une partie de la compilation ; le trou de ver vu de notre côté n'est pas modélisé par l'explorateur, donc pas compilé d'avance | sonde `launch-saccade` (mode réel) ; `reachable-keys.test.ts` (témoins) ; `keys-explore` |
| B3 — les démarrages aux moments calmes (J7-7, D38) | **fait le 16 déc. 2026 (UTC)**. **Mesure** (sonde `probes/anticipation-hitch`, orbite basse en vaisseau ; carnet `compilations.md` 21:32, données `anticipation-hitch/`) : sur le **M1 Max** (120 Hz), chaque compilation d'avance démarrée en vol fige l'image **58–91 ms** environ 150–250 ms après son démarrage, même servie par le cache de Chrome (7 à-coups pour 20 compilations ; 0 sans compilation) ; **kerr-mini** rien au-delà de son bruit. **Décision D38 de Sam : aux moments calmes.** **Fait** : la file des compilations (`CompileQueue.quiet`, `src/util/async-resource.ts`) ne démarre une compilation non urgente que si `renderer.compileQuiet()` — `main.ts` : le jeu tenu (`session.holder()` : menu, titre, voile, retour du GPU) ou les mains lâchées depuis 2 s (clavier, pointeur sur la vue, manette : `GamepadInput.activeAt`) — et la reprend un quart de seconde plus tard ; celle de l'image part toujours ; `renderer.compilesHeldQuiet` compte les retenues. **Preuves** : `async-resource` 15/15 (témoin : non calme, la compilation d'avance attend et se compte, puis part au calme ; l'urgente part tout de suite) ; sonde, M1 Max avec fenêtre : **mains sur les commandes 0 compilation démarrée, 0 à-coup (max 17,8 ms) ; mains lâchées 21 compilations, 9 à-coups de 60–92 ms** (témoin positif) ; kerr-mini plein écran (run `20261216-225123-d38-hitch`) : mains sur les commandes 0 compilation démarrée, 0 à-coup ; mains lâchées 20 compilations, 1 à-coup de 66,7 ms ; `ui-graph-census` 9/9. Limite : un joueur actif sans arrêt retarde la calibration jusqu'à une pause ou un menu (voulu) ; le « budget commun avec les tuiles » n'est pas fait : aucune mesure ne montre encore les deux se gêner |
| B4 | **première étape faite le 15 déc. 2026** : `src/load/calibration.ts` ; les clés atteintes (recensement de B1) gardées dans `localStorage` avec leur nombre d'images ; quand l'empreinte du traceur change, les 8 plus vues sont recompilées en arrière-plan par la file B3, une fois par session à l'ouverture du titre, la clé d'un lancement passant devant ; interruptible (`calibrationStop`, alors non marquée faite) ; durée annoncée (clés restantes × compilation moyenne de la session). Tests unitaires (8) ; en jeu : non mesuré. Restent : le premier lancement (aucune clé gardée : il attend l'explorateur des clés atteignables de B1), l'annonce et l'arrêt dans l'interface et pour TARS (avec C2), la mesure à froid sur les deux Macs. **Annonce et arrêt faits le 16 déc. 2026 (16:05 UTC, par un agent dans son worktree)** : la jauge des compilations porte une seconde ligne (`src/ui/loads-ui.ts` `CalibNotice`) — « Préparation des shaders · jeu mis à jour · 3 sur 8 · ~1:20 », sa barre, son bouton « Arrêter » (la jauge laisse passer les clics vers lui seul), « Shaders prêts » 4 s une fois tout prêt —, au titre comme en jeu ; **une seule action** (`src/load/loads-summary.ts` `LoadsAction.stopCalibration` → `Calibrator.stop`, qui garde qui l'a arrêtée) derrière le bouton, `__bh.loads.calibrationStop()` et l'outil TARS `loads` (`stop_calibration`) ; l'arrêt ne retire que les clés pas encore prêtes (`AnticipationQueue.dropPending` : les compilées restent, pas de « compilation pour rien »), la compilation en cours finit, la calibration n'est pas marquée faite (reprise au lancement suivant). Lu par `__bh.loads.calibrationNotice()` et le statut de `loads`. Graphe UI : surface `calibration-notice` et son action `stop` ancrée (R1d, témoins). Preuves : `tests/loads-summary.test.ts` (8 : l'annonce, ses mots FR/EN, l'arrêt — témoin positif : les clés restantes retirées et son auteur ; négatif : rien en cours, rien retiré —, les trois chemins jusqu'à `Calibrator.stop`), `ui-graph` (R1d), e2e `calibration-notice` passé (M1 Max, sans fenêtre : annonce vue, « Arrêter » cliqué par la souris CDP, puis `__bh` et TARS, chacun avec son auteur). Coût par image : non mesuré (un calcul de compteurs toutes les 0,5 s). Restent : le premier lancement, la mesure à froid sur les deux Macs. **Premier lancement fait le 16 déc. 2026 (16:45 UTC, par un agent dans son worktree)**. S'il n'y a aucune clé gardée (premier lancement, ou toutes les clés v1 perdues à la migration), `calibrationPlan` reçoit les clés de `renderer.firstKeys()` et le plan prend la raison `"first"`. Ce sont les clés atteignables de B1 (`src/load/reachable-keys.ts`) les plus probables sur cet appareil, une par noyau, pas encore compilées, 8 au plus, choisies par `src/load/reachable.ts` `firstLaunchKeys`. Rien n'est demandé si ces shaders ont déjà été calibrés. Le budget, l'annonce et l'arrêt sont ceux d'aujourd'hui ; l'annonce dit « premier lancement · 3 sur 8 ». **Ordre retenu**, avec l'indice raster : vol terrestre raster, Terre tracée (marche, orbite), Terre tracée avec son décor, Lune posée (raster), Lune en orbite, Mars posée (raster), Vénus, Mars en orbite. Sans l'indice : Terre tracée, avec décor, Lune, Mars, Vénus, Io, Titan, Miller. La clé du titre, déjà compilée pour la première image, est sautée. Graphe des chargements : anticipation **AH8** (la calibration) ; K6, K7, K8 et K11 sortent du cliquet LOAD-3 (13 → 9). Preuves : `tests/calibration.test.ts` (plan du premier lancement ; témoins : sans liste, rien ; shaders déjà faits, rien ; clés gardées, les leurs et la liste jamais demandée ; migration v1 qui perd tout, d'où un premier lancement), `tests/reachable-keys.test.ts` (intégrité de la liste ; choix par appareil, un par noyau, dans le budget ; témoins), `tests/loads-summary.test.ts` (les mots), mutation `kernel-keys` 35/35. En jeu : **non mesuré** (aucune durée de compilation à froid, aucun e2e). Restent : la mesure à froid sur les deux Macs (combien de minutes compile ce premier lancement sur le mini, puis sur un PC modeste avec EW3) |
| B4 — premier lancement mesuré | **16 déc. 2026 (UTC)** : e2e `probes/first-launch` (à froid, cache Metal vidé). **Défaut trouvé et corrigé** : la calibration restait à 2–3 clés sur 8 — demandées d'un coup, elles dépassaient les 4 jeux de noyaux du renderer (les évincés abandonnés), et la file n'avançait qu'aux images (un titre immobile n'en dessine pas) ; désormais une clé à la fois, la suivante lancée à l'arrivée du noyau (`renderer.pumpCalibration`, `calibrationTick`). **Mesuré** : 8/8 en 217 s au M1 Max (429 s sous pression thermique Heavy), 195 s sur kerr-mini. La durée annoncée passe à un calcul par clé (taille × allure de la session), puis, dès la première clé de la calibration, à la moyenne de ses clés × celles qui restent : sur kerr-mini (run `20261216-184851-first-launch-eta`), un tiers trop courte en cours de route au lieu d’un facteur 5 ; l’annonce de départ reste fausse (39 s pour 197). **Annonce juste le 16 déc. 2026 (18:20 UTC)** : ni la moyenne de la session ni la taille du code ne disent le temps d’une clé (les 8 `main` spécialisés font 324–391 Ko, leurs clés 13–55 s jusqu’à prêtes — une clé n’est prête qu’avec tous ses pipelines). Chaque clé porte désormais son temps mesuré jusqu’à prête sur kerr-mini (`src/load/calibration.ts` `KEY_READY_S`, moyenne de deux runs à 1 s près, plus le `main` du titre `TITLE_MAIN`, 4,9 s), multiplié par le facteur de la machine : son `main` du titre sur la référence avant toute clé, puis ses clés prêtes sur les leurs (`keyCostEta`, `renderer.calibrationTook`) ; une clé hors table vaut la moyenne de la table ; sans facteur, l’ancien calcul. **Vérifié sur kerr-mini** (run `20261216-191428-first-launch-eta2`, à froid) : **173 s annoncées au départ pour 195** (39 avant), puis à 4 s près du réel restant à chaque clé (169/172, 155/159, 135/137, 99/100, 87/87, 32/32, 15/15). Tests : `tests/calibration.test.ts` (témoins positif : la grosse clé annoncée à son propre temps, le titre ou les clés prêtes donnant le facteur ; négatif : rien pour le dire, un titre sorti du cache — nul). **Limites** : la table est celle de la source du 16 déc. — elle vieillit avec `trace.wgsl` (rapports gardés entre clés, mais à remesurer par la sonde quand les noyaux changent beaucoup) ; le M1 Max n’est pas revérifié (sa seule mesure à froid était sous pression Heavy) ; une calibration « changed » (clés gardées) a peu de clés dans la table. **Reste** : le PC 4050 (EW3). |
| C1 | **première étape faite le 15 déc. 2026** : `src/load/wait-state.ts`, un état unique (sorte : GPU, voile, compilation, données ; ce qu'on attend, depuis quand, durée annoncée ; ce que le monde montre : tout, en partie, étage 0, image retenue) écrit à chaque image par `main.ts`, lu par la jauge des compilations (son temps restant), `__bh.loads.wait()` et TARS (`game.perf().graphics.wait`). Tests unitaires (5) ; en jeu : non mesuré. Restent : le voile et Labo qui lisent encore leurs systèmes directement (retrait à dater avec C2), l'affichage dans Labo du registre A1. **Labo fait le 16 déc. 2026 (16:05 UTC, par un agent dans son worktree)** : Labo › Rendu porte un groupe « Chargements » en lecture seule (`src/ui/loads-ui.ts` `LabLoadsView`, rafraîchi deux fois par seconde quand il est montré) — la part des images par classe I/V/A/B (barre et légende), la classe courante et la pire, l'image figée et l'à-coup les plus longs, l'attente en cours de l'état unique, les travaux en cours, les six derniers finis, les quatre derniers épisodes, la calibration ; il lit le registre A1 et l'état unique C1 par la même lecture que `__bh.loads.summary()` et le statut de l'outil TARS `loads` (`loadsSummary`) ; graphe UI : surface `lab-loads`. Prouvé : `tests/loads-summary.test.ts` (le résumé) et l'e2e `calibration-notice` (le groupe ouvert à la souris, ses classes sommant à ses images, égal à `__bh`, vivant). **Le voile** (`ui/entry.ts`) lit encore `loading` directement : **retrait daté** au premier lot de C6 qui touche une transition à voile (T4b, T5…), au plus tard à la fin de C — non fait ici, le voile tenant l'entrée du jeu et sa preuve étant l'e2e `load-walk` |
| B5 | **premier lot fait le 15 déc. 2026** (pipelines synchrones tardifs, LOAD-4) : la tuile des géantes (P7, 7 pipelines) et la carte 3D (P9, 6) compilées en asynchrone une fois par device (et par format pour la carte, partagée avec la trace au sol) ; les packers des cartes Terre/HD et des nuages du jour (P8) gardent module et pipelines par device. Deux lignes de base LOAD-4 retirées (25 → 23). Test témoin `pipeline-cache` (faux device : créés une fois, redemandés après un refus). Gain non mesuré (ces à-coups ne l'ont jamais été, CARTE-CHARGEMENTS §5). Restent : les clés et les gros noyaux (D11, mesurés sur la matrice A2), les 23 autres sites synchrones |
| B5 — 2ᵉ lot | **fait le 16 déc. 2026 (UTC)** : quatre sites de plus rendus asynchrones, à leur premier usage, demandés une fois, redemandés après un refus — le drapé et les lignes SIG (P12), les calques du télescope (P15), les feux du trafic (P19) ; la passe attend son pipeline, l'image jamais. Cliquet LOAD-4 : 23 → 19. Témoin `pipeline-cache` (les feux : aucune passe avant le pipeline, une seule demande, redemandé après un refus). Au passage, LOAD-7 réparé : les contours de l'étage 0 (D32) reçoivent leur travail de données (D32 de la carte). Gain non mesuré (ces à-coups ne l'ont jamais été). Restent 19 sites (personnage, superpositions de carte, mipgen, bruit 3D, eau, historique, mer FFT, appareil, BC7, nuages du jour, cartes, horizons). |
| B5 — 3ᵉ lot (vaisseau, personnage) | **fait le 16 déc. 2026 (UTC)** : cliquet LOAD-4 **19 → 13**. (1) **Cinq faux positifs retirés** : l'inventaire (`scripts/load-inventory.ts` `calledOnlyInConstructor`) suit désormais une fonction d'aide déclarée dans un constructeur — y compris dans une fonction immédiatement appelée — et seulement appelée là : elle compile à la création. Le personnage (`grassPipe`, `compute`), la mer (`SeaFft.pipe`), le vaisseau (`cp`, `plume`) n'étaient pas tardifs. Une aide gardée dans un champ ou appelée par une fermeture qui survit au constructeur reste tardive (témoins `tests/load-inventory.test.ts`). (2) **Le seul vrai site du vaisseau rendu asynchrone** : les variantes de la verrière (celle de l'A320, le surlignage de la commande sous le pointeur, les modes A/B du Labo) compilées à part par `ShipRenderer.glassOf` (`createRenderPipelineAsync`, une fois, redemandée après un refus), **demandées d'avance** — l'A320 au chargement de son maillage, le surlignage quand les commandes du cockpit sont cartographiées ; la verrière de l'A320 manque les images de sa compilation au lieu de figer la première (témoin `pipeline-cache`). Preuves : tests unitaires (load-inventory, load-graph, pipeline-cache 5/5), `vessel-explore` et `keys-explore` reprouvés, `ui-graph-census` 9/9 (un premier passage raté sur l'Échap du télescope, sans lien, vert au second), e2e `a320-deck` sur kerr-mini (run `20261216-192439-b5-a320-deck`) : les 7 tests du cockpit passent (survol, clics, écrans, FCU, MCDU) ; le 8ᵉ (ARRIVAL) échoue sur un point `RW28R` ajouté au plan par le lot SID/STAR `d2efd1aa7`, sans lien avec ce lot — signalé. Coût : non mesuré (aucune saccade chiffrée). **Restent 13 sites** : carte (`chartoverlay` ×2), mips, bruit 3D, eau en tuiles et historique (renderer), BC7 (`bc-encode`, `bc7Study`), nuages de jour, Terre (`Packer`, `flushMips`, `hd-maps`, `horizon-maps`) — des passes de données, à traiter par famille |
| B5 — 4ᵉ lot (textures, eau, historique) | **fait le 16 déc. 2026 (UTC)** : cliquet LOAD-4 **13 → 8**. Les mips des écrans du cockpit (`src/mipgen.ts` : `run` ne compile plus ; avant son pipeline, la texture se voit **due** ses mips, refaites entières dès qu'il est prêt — `warm` une fois, redemandé après un refus) ; l'encodeur BC7/BC5 des cartes HD (`bc-encode.ts` `blockPipeline`, asynchrone, attendu par `hd-maps` et l'étude BC7, qui compile aussi ses propres pipelines en asynchrone et hors chrono) ; l'eau en tuiles et le rééchantillonnage de l'historique du renderer (`Renderer.askSmallPipes`, demandés à sa création : l'image saute leur passe les premières millisecondes, l'historique repart à neuf). Preuves : `pipeline-cache` 7/7 (témoins des mips dues et du refus redemandé, de l'encodeur une fois par appareil), `keys-explore` reprouvé ; kerr-mini : `f35-pcd` 3/3 (écran panoramique, coût sous 0,70 ms), `airless-ground` 5/6 (cartes HD BC7 de Mercure et Cérès dessinées ; l'échec est le centre de Cérès trop sombre — 12,5/255 pour 20 —, la carte juste, un éclairage de scène sans lien), `coast-refs` 036 et 057 (la passe de l'eau tourne : 1,7 et 1,9 ms GPU) — runs `20261216-193144-b5-mips-bc7`, `20261216-193531-b5-water-tiles2`. **Restent 8** : la carte (`chartoverlay` ×2), le bruit 3D (faux positif : appelé du constructeur du renderer, que l'inventaire ne suit pas d'un fichier à l'autre), les nuages de jour, la Terre (`Packer`, `flushMips`, `hd-maps#pipe`, `horizon-maps`) |
| B5 — 5ᵉ lot (LOAD-4 vidé) | **fait le 16 déc. 2026 (UTC)** : cliquet LOAD-4 **8 → 0** — plus aucun pipeline synchrone hors d'un constructeur. La carte du ciel (`ChartOverlay.lateOf` : composition et volume magnétique par format, la passe laissée de côté jusqu'à son pipeline) ; la cuisson du bruit 3D (`noise3d.ts` `bakeInto`, trois pipelines asynchrones : la texture lit 0 quelques ms, des secondes avant la première image tracée — comme le bruit bleu déjà) ; les nuages de jour (`dayCloudsReady`, demandés pendant le téléchargement des images du jour, la fabrication attend les deux) ; le packer de la Terre et les cartes HD (`Packer.pipe`, `hd-maps` : asynchrones, attendus par leur chargement) ; les mips de l'imagerie (`EarthTiles.askOrthoMip`, demandé à la première page : les mips restent en file jusqu'au pipeline) ; la cuisson des horizons (`HorizonMaps.pipelines`, la cuisson commence l'image où ils sont prêts). Témoins `pipeline-cache` 9/9 (nuages de jour, carte du ciel : refus redemandé, une seule demande, nul jusqu'à l'arrivée) ; tests existants 73/73 (bruit bleu, formes de nuages, nuages de jour, nuit, géantes, tuiles) et `horizon-maps` 16/16. E2E : voir la ligne suivante. **B5 reste ouvert** pour ses deux autres parts : bits de clé changés en branches uniformes (à mesurer sur la matrice A2) et découpe des plus gros noyaux (EW2 en a fait trois lots) |
| B5 — bits en branches uniformes : l'aurore (go de Sam, 16 déc.) | **mesuré le 16 déc. 2026 (UTC) : le bit reste.** Sonde `probes/key-bit-cost` (levier de mesure `renderer.debugAuroraCode` : le code de l'aurore dans le noyau, Kp 0), temps GPU de la passe « trace », ABAB, témoins A/A et aurore dessinée. Code inactif : orbite 400 km kerr-mini **+0,25 ms (+5,8 %)**, M1 Max **+0,10 ms (+1,7 %)** ; Jupiter de nuit kerr-mini **+0,13 ms (+4,6 %)** (M1 Max écarté, A/A 3,1 ms). Témoin positif vu partout (+0,5 à +1,1 ms). Le code pèse 11,3 Ko de source spécialisée par clé. En branche uniforme, chaque image paierait 2 à 6 % de la passe pour éviter une compilation rare (Kp presque toujours > 0 en météo spatiale réelle) : refusé. Premier passage écarté (l'intervalle d'image, plafonné par l'écran, ne voyait pas le témoin). **Déjà mesurés avant** : l'ombre (2048, +6 à 12 %, PLAN-CIEL 10 oct.) — reste. **Suivants** : la météo proche (1024), puis les bits du trou noir de Labo (K1–K5), avec la même sonde ; la découpe des gros noyaux reste à EW2 |
| B5 — les bits du trou noir de Labo (D37, annulée) | **mesuré le 16 déc. 2026 (UTC) : les quatre bits restent.** (1) **Chaque bit seul** (sonde `probes/key-bit-cost` `KB_SET=lab`, levier `renderer.debugFeatureBits`, Gargantua figée, passe « trace », ABAB ; carnet `couts-reglages.md` 20:45, données `key-bits/lab-*.json`) : polarisation, jet, point chaud et flot chaud ne coûtent rien de visible quand leur code est présent et leur réglage éteint (kerr-mini −2,1 à +0,56 ms sur ≈ 86 ms ; M1 Max froid −0,39 à −0,08 ms sur 28,3) ; la bande jusqu'à +2,5 % au M1 Max. (2) **Décision D37 de Sam : les 4 bits retirés**, implémentée (`featuresOf` sans eux, `tracerConstants` les gardant dans tout noyau du trou noir et les retirant de ceux de la Terre proche, migration des clés gardées, liste B1 160 → 152 clés). Sur le M1 Max, l'e2e écrit pour elle passait : les quatre basculés à Gargantua sans changer la clé, 0 compilation, l'image dessinée puis revenue. (3) **Vérification après coup, échouée** : A/B entre commits sur kerr-mini (`scripts/ab-commit.ts` 339f2d418 contre D37, A B B A, run `20261216-220515-d37-ab`, données `key-bits/ab-d37/`) — passe « trace », tous effets éteints, **avant 86–89 ms, après 105–108 ms (+19 ms, +21 %)** ; le run seul d'après (`20261216-220049-d37-after`) lisait déjà 101–103 ms. Les quatre codes ensemble coûtent ce que chacun seul ne coûtait pas : le noyau est limité par ses registres, la somme passe un seuil. (4) **Choix de Sam : « Annuler D37 »** — le code de D37 n'est pas commité ; restent la sonde (une paire « les quatre ensemble », `fourTogether`, s'ajoute aux bits seuls), son levier, ses mesures. **Leçon** : le retrait d'un bit se juge avec les bits qu'il rejoint dans le même noyau, jamais seul. **Restent** : la météo proche (1024), à mesurer seule *et* avec les bits qu'elle rejoindrait ; la découpe des gros noyaux (EW2) |
| B5 — bits en branches uniformes : la météo proche (1024) | **mesuré le 16 déc. 2026 (UTC) : le bit reste.** Sonde `probes/key-bit-cost` `KB_SET=weather` (levier `renderer.debugWeatherCode` : le code de la météo dans le noyau tracé par temps clair, le paramètre de tempête à 0 ; témoin : une tempête de poussière), kerr-mini plein écran, run `20261216-221957-b5-weather-bit`, données `key-bits/weather-kerr-mini.json`. Orbite terrestre à 400 km : **+0,41 ms sur 4,29 (+9,6 %)**, A/A +0,005 ; la tempête dessinée +0,40 (à cette distance elle ne dessine guère plus que son code). Mars en orbite : témoin plat (−0,05), la vue ne dit rien. En branche uniforme, chaque image tracée de la Terre paierait ≈ 10 % de la passe pour éviter une compilation au changement de météo (déjà anticipée par le panneau météo, D36) : refusé. Le bit double 50 des 160 clés atteignables ; il reste. Le M1 Max n'est pas mesuré ici (le chiffre du mini suffit à trancher). **Les bits de B5 sont tous jugés** : aurore, ombre, météo, bande et les quatre du trou noir restent des spécialisations ; reste la découpe des gros noyaux (EW2) |
| Fin de B (gros e2e) | **passé en partie le 15 déc. 2026** : le parcours A3 rejoué à vrai froid sur kerr-mini (`load-walk`, `WALK_COLD`, run `20261215-194608-b-end-walk`) — **0 s d'image figée** sur tout le parcours (avant : 20,3 s vers la Terre), voile du lancement 3,1 s (avant : 27,9 s), à chaud inchangé. Le critère « aucune compilation ne laisse une image figée » tient sur ce parcours ; T5 déclaré V à froid (ligne de base LOAD-2 : 13 → 12). Planche [b-fin-parcours-2026-12-15.png](progress/reglages-machines/b-fin-parcours-2026-12-15.png). **Pas fini** : le M1 Max à froid (vidage du cache Metal permis seulement sur le mini), les parcours F-35/A320 (A3), le seuil d'attente de Q10 (à Sam), l'anticipation et la calibration non exercées (une page e2e n'a ni titre ni voyage), et **les images à ≈ 0,7 s d'écart pendant les compilations du lancement** (l'étage 0 se voit mais saccade : les compilations prennent le processus GPU) |
| Fin de B (gros e2e) — rejouée le 16 déc. 2026 (UTC) | Le parcours A3 rejoué à vrai froid sur kerr-mini sur le code de B fini (menus D36, calibration B4, LOAD-4 vidé, D38 ; commit 8973571c8, `load-walk` `WALK_COLD`, run `20261216-230800-b-end-walk2`, rapport `docs/progress/verification/load-walk-last.json`, planche [b-fin-parcours-2026-12-16.png](progress/reglages-machines/b-fin-parcours-2026-12-16.png)) : **0 ms d'image figée (classe A) sur tout le parcours, à froid comme à chaud**, 0 seconde aveugle, 0 clé discordante ; voile du lancement à froid **3,5 s** (3,1 s le 15 déc.), à chaud 1,2 s ; perte du GPU 1,2 s de voile ; toutes les étapes observées comme déclarées ou mieux (l'ouverture B → V). À froid, les longues attentes restent visibles et tenues par l'étage 0 : lancement 26 s (13 s d'étage 0), Terre 16 s, voyage vers la Lune 16 s, survol d'Edwards 60 s (8 s d'étage 0, puis les tuiles). **Puis, le même soir (run `20261216-232010-b-end-walk-air`, sur le go de Sam) : les appareils ajoutés au parcours** — le F-35 pris et placé en croisière au-dessus d'Edwards, tenu par ses maintiens, **2,2 s à froid** (2,1 à chaud) ; l'A320 au-dessus du Bourget, **4,6 s à froid** (3,2 à chaud) ; classe V, 0 ms figée, 0 clé discordante sur tout le parcours (9 clés à froid). Le seuil de Q10 tranché par Sam (D39 : voile ≤ 5 s, tenu à 3,3–3,5 s). **La saccade remesurée** (le parcours relève désormais chaque image, `pace` ; run `20261216-232752-b-end-walk-pace`) : au **lancement à froid**, 746 images en 29,6 s, médiane 16,7 ms, 95ᵉ centile 267 ms, **48 intervalles de plus de 250 ms, le plus long 1,37 s** — les compilations du lancement (urgentes, celles de l'image) prennent le processus GPU ; les autres étapes à froid ≤ 2 intervalles de plus de 250 ms ; à chaud, le lancement 0. **17 déc. (UTC), sur le go de Sam** : (1) **le M1 Max à vrai froid** (cache Metal de ce Mac vidé, avec fenêtre ; `docs/progress/reglages-machines/load-walk-m1max-cold-2026-12-17.json`) — 0 ms figée, voile 3,1 s, lancement 27,2 s, 10 intervalles > 250 ms (le plus long 1,08 s), F-35 2,1 s, A320 4,8 s ; (2) **la saccade du lancement à froid expliquée et corrigée** — sonde `probes/launch-saccade` : ≈ 30 images à ≈ 300 ms de GPU (bloc 2, échelle 1, 1920×1080) pendant que le noyau `env` compilait, le gouverneur du bloc gelé (`eventFrames` reposé à chaque image tant que la sonde du vaisseau attendait — aussi en caméra libre sans appareil, toujours) ; corrigé dans `dispatchEnv` (seules les images où une remise à zéro est tracée sont laissées de côté) ; kerr-mini à froid : trous > 250 ms 51 → 7 (sonde), parcours `pace` du lancement **48 → 8, p95 267 → 50 ms** (run `20261217-011221-b-end-walk-fix`) ; M1 Max en caméra libre à Gargantua : bloc 2 à 30–35 ms → bloc 3 à ≈ 17 ms ; garde e2e `auto-block` (témoin négatif joué sur l'ancienne ligne). **B est fini** ; restent les 8 à-coups du lancement à froid (le titre, la création du module principal). **Ces 8 à-coups étudiés le 17 déc. 2026 (UTC)** : la sonde `launch-saccade` relève les tâches longues du fil principal, un profil CPU (`LS_PROFILE=1`) et le coût de chaque passe. Le fil principal attendait le processus GPU à quatre endroits : `getImageData` sur des toiles tenues côté GPU (l'anneau de Saturne, 664 ms), ouvertes désormais avec `willReadFrequently` ; la lueur des écrans du cockpit (434 ms), lue dans le mip 4 de leur texture sans attendre ; `writeTexture` des cartes des planètes (jusqu'à 1,2 s), remplacé par un tampon mappé à sa création ; l'estimation du temps de compilation, qui spécialisait le WGSL (137 ms). A/B 3 × 3 alterné à froid sur kerr-mini (base `cf02e8ed7`) : tâches longues **4,4–5,1 s → 0,12 s**, p95 des intervalles **50 → 34 ms**, +8 % d'images pendant le lancement. Les trous de plus de 250 ms ne bougent pas (4,4–4,7 s en tout, 8–10 trous) : le processus GPU de Chrome traduit le noyau de la scène (319 Ko de WGSL), hors d'atteinte du JavaScript. Le découpage des bandes du titre a été essayé : il n'a rien changé, il est retiré. Le temps GPU du profileur est faux pendant les compilations (≈ 150 ms par image quand les images passent à 16,7 ms) : à ne pas lire comme un coût. **Reste** : ces trous, à réduire seulement par des noyaux plus petits (EW2) ou une compilation finie avant le lancement (B4) |
| B6 | **décidé le 16 déc. 2026 (D16, Q24) : l'orbite reste tracée** ; B6 ne se rouvre qu'avec un prototype de globe raster plein disque mesuré. **Fait dans le même lot** : (1) l'hystérésis à 100 km — le raster quitté à 102 km, repris sous 98 km (`rasterCeiling`, `system/terrain-cache-layout.ts`, le cache de surface jusqu'à 102 km), test `raster-ceiling` (témoin négatif : la comparaison simple bascule à chaque image) ; **observé en jeu** (e2e `aurora-oval`, ce Mac) : `rasterInView` à 95, 101, 103, 99, 97 km = raster, raster, tracé, tracé, raster ; (2) les deux appels manquants du raster dans `liteFinish` : le canal des éclairs (`boltRadiance`) et les aurores (`auroraLight`), sur la Terre, comme `earthLookCompose` — `shadeLiteFinish` 1,0 → 1,17 k lignes inlinées (budget porté à 2 000). **Vu** : à 95 km au-dessus du Manitoba, Kp 7, les rideaux le long du limbe sont les mêmes en raster et en tracé ([planche](progress/reglages-machines/d16-aurores-raster-2026-12-16.jpg)) ; **coût mesuré le 16 déc. (kerr-mini, A/B entrelacé contre `daeca2b9d`, run `20261216-040621-d16-ab-storm`)** : orage sur Tarifa ≈ +2,1 ms GPU médian (24,0 → 26,2 ms ; 31,3–31,9 images/s, plancher et visée tenus), mer sans orage aucun écart ; **non vérifiés** : les éclairs à l'image, le coût de compilation de la finition |
| C2 | **fait le 15 déc. 2026** : relu dans le code — l'image continue après un tracé sans noyau (résolution, affichage, appareil) ; prouvé dans l'e2e `stage0` : le cockpit du F-35 dessiné sur l'étage 0 à chaque relevé (8/8, `renderer.ownMaskStamp === frameStamp`), témoin négatif (passes de l'appareil coupées : 0/3). Depuis B2, l'étage 0 tient lieu du « fond noir » de D8 ; le voile ne retient plus l'entrée pour le noyau de la scène (3,1 s au lieu de 27,9 s à froid sur le mini) |
| C3 | **fait le 15 déc. 2026** : `src/load/wait-view.ts`, machine déclarée au graphe de la simulation (`cam-wait-view` : libre, forcée, cédée) — le monde absent 400 ms (étage 0 ou image retenue), la vue cockpit prise ; dans un vaisseau, les volets fermés (lames sombres dessinées par l'étage 0 là où serait le monde, adoucies en 0,6 s) ; le monde revenu 300 ms, la vue d'avant rendue ; un choix du joueur pendant l'attente l'emporte. ⌫ et Escape inchangés. Tests unitaires (7) ; e2e `stage0` : Ranger en vue de poursuite → cockpit, volets à 1,00, puis poursuite rendue, volets à 0 ([planche](progress/reglages-machines/c3-volets-2026-12-15.png)). Le style des volets est à montrer à Sam (avec Q20). Coût : non mesuré (quelques lignes de l'étage 0) |
| C4 | **première étape faite le 15 déc. 2026** : l'image de la scène revenue, l'étage 0 fond par-dessus en 0,6 s (le filaire et les volets s'ouvrent dans l'image au lieu d'un coup) ; `__bh.loads.stage0().fading` ; e2e `stage0` : le fondu vu puis fini dans les trois scènes (≈ 12 relevés de 50 ms sur 24). Restent : le maillage du terrain raster en filaire là où ses tuiles manquent, les corps raster, le style définitif (Q20, à Sam) |
| C4 bis (D27, maquettes du filaire) | **fait le 16 déc. 2026 (UTC), par un agent dans son worktree (`1bb523223`)** : `__bh.loads.setStage0Style(n)` — 0 le graticule (par défaut, le choix de Sam attendu), 1 **le maillage vrai en lignes** (une passe raster `stage 0 wire` qui redessine en arêtes les triangles du sol que le raster du terrain a posés — hauteurs, géoïde, réfraction comme lui —, éclaircie au-delà de 8 px à l'écran, bâtiments et arbres en contours par la profondeur et l'identité ; repli sur le graticule loin du sol, en orbite, ailleurs), 2 le balayage scanner, 3 l'hologramme. e2e `scripts/media/stage0-styles` (tool-media) : planche [d27](progress/reglages-machines/d27-filaire-maquettes-2026-12-16.jpg) (lignes : styles 0–3 ; colonnes : orbite, F-35 à 600 m sur Edwards, Gargantua). **Coût mesuré (M1 Max, sans A/A)** : `stage 0` 0,04–0,30 ms quel que soit le style ; `stage 0 wire` 4,3–6,0 ms (non optimisé : arêtes doublées). **Reste** : le choix de Sam ; le style 1 optimisé s'il est choisi ; kerr-mini non mesuré. |
| C4 ter (D32, le filaire retenu et les contours de la Terre) | **fait le 16 déc. 2026 (UTC)** : `stage0Style` 1 par défaut, aspects 2 et 3 retirés. **Allégé** : passe de calcul `stage 0 wire prep` (chaque sommet des maillages placé une fois), `stage 0 wire` qui tire chaque arête une fois et l'éclaircit sur le triangle projeté avant toute rastérisation. Une sonde (le nombre de sommets tirés : 0,40 ms à zéro sommet) a montré que le coût suivait les 5,1 millions d'invocations ; la seule déduplication des arêtes n'avait rien rendu (4,69 ms). **Mesuré (M1 Max headless, e2e `stage0-styles`, profileur, sans A/A)** : à Edwards 0,85 + 1,52 = **2,4 ms** (contre 4,7 ms au même e2e avant), au large de Toulon 0,67 + 1,08 = **1,7 ms** (contre 4,3). **Contours** : côtes et frontières terrestres de Natural Earth 1:50 M (domaine public), simplifiées à 0,01°, coupées en cellules de 1° (`scripts/build-stage0-geo.ts` → `assets/stage0/earth-outline-segments.bin`, 504 Kio, 105 000 morceaux), chargées au démarrage ; lignes d'un pixel et demi sur le globe (orbite) et sur le sol du maillage ; `stage 0` passe en orbite de 0,30 à 0,53–0,58 ms (les frontières de l'Himalaya mesurées). Planche [d32](progress/reglages-machines/d32-filaire-contours-2026-12-16.jpg). **kerr-mini mesuré le 16 déc.** (run `20261216-184236-stage0-mini`) : 4,4 ms à Edwards, 4,8 ms à Toulon (étage 0 + préparation + lignes), 2,4–2,6 ms en orbite avec les contours. **Reste** : un A/A des passes non fait. |
| C4 quater (apparition et effacement par-dessus l'image du jeu) | **fait le 18 déc. 2026 (UTC)**, demande de Sam (« quand il disparaît, l'image est noire pendant encore quelques secondes » ; « surimposée sur la vraie image du jeu avec effet de disparition, idem pour l'apparition. AAA game effect ») : **la cause de l'écran noir** — le gain de l'étage 0 dans `accum` (qui tient la radiance) était `preExposure(EV)/2^EV` : l'étage 0 ≈ 1 700 fois trop clair à 14,7 EV ; la mesure de la lumière abaissait l'exposition de 8 diaphragmes (14,73 → 6,87 EV, sonde orbitale ; cible 6,3 EV pendant 3,4 s en F-35 à 600 m) et mettait plus de 6 s à la remonter. Corrigé (`2^−EV`), la mesure suspendue tant que l'étage 0 couvre l'image, ses échantillons rejetés au retour. **Les transitions** : à l'apparition un anneau s'ouvre en 0,9 s sur l'image du jeu copiée, les lignes s'impriment derrière son front cyan ; à l'effacement une passe nouvelle `stage 0 over` (GRAPHICS-PIPELINE E20) redessine l'étage 0 par-dessus l'image finie revenue, fond fondu en 0,45 s, lignes tenues jusqu'à l'exposition posée (0,6–2,5 s), puis balayées par un anneau (1,5 s) ; l'appareil jamais recouvert. `loads.stage0().phase`, `renderer.stage0Pace` (levier de mesure). **Vérifié** : e2e `stage0` (contrat, headed, M1 Max) 6/6, l'exposition à 0,03 EV près dans les trois scènes ; planche [c4-transitions](progress/reglages-machines/b2-etage0/c4-transitions-2026-12-18.jpg). **Non mesuré** : le coût GPU de `stage 0 over` et de la copie ; kerr-mini. |
| C5 | **fait le 15 déc. 2026** : un cinquième détenteur, `wait`, dans la session (`game/session.ts`, après le GPU) : tenu tant que le dernier tracé temps réel n'a pas dessiné le monde (l'étage 0 ou l'image gardée, `renderer.sceneMissing`) ; le tracé reste en temps réel tant que dure l'attente (sinon la vue immobile s'affinait sur un autre noyau et lâchait la prise à chaque image — vu par l'e2e, corrigé) ; l'horloge du vol arrêtée avec lui ; le registre juge toujours une image figée pendant que le joueur joue (A inchangé). Explorateur `session-explore` (le détenteur dans l'ordre, en salon et sous un menu ; témoin : l'attente oubliée est vue) ; e2e `stage0` : `held()` « wait » et le temps arrêté pendant l'attente, plus après, dans les trois scènes. **Q19 tranchée par Sam le 16 déc. 2026 (D26) : pas de simulation figée en salon** — `session.waitHeld` ne tient rien quand le joueur est dans un salon (l'horloge commune continue, l'étage 0, le cockpit forcé et les volets restent) ; prouvé par `session-explore` (SES-1 compte l'attente avec les menus ; témoin : la règle du salon retirée, SES-1 vu) ; **non joué** en salon réel (e2e réseau). |
| C6 | **fait le 15 déc. 2026** : le mécanisme de l'attente n'est pas propre à une transition — l'étage 0 (B2), la vue cockpit et les volets (C3), le fondu (C4) et le vol tenu (C5) se déclenchent sur ce que le renderer n'a pas pu dessiner, d'où qu'on vienne. Prouvé sur le parcours : `load-walk` reçoit le voyage du Ranger vers la Lune (T11), un placement par les outils (T6, le chemin de T7/T8) et une sauvegarde chargée (T9), et lit chaque seconde l'étage 0, la prise du vol et la vue cockpit (« aveugle » : étage 0 sans vol tenu, refusé). T6–T9 et T11 déclarés V à froid (LOAD-2 : 12 → 7) ; restent déclarés A, faute d'être parcourus : T4b, T10, T12–T15, T19 |
| Fin de C (gros e2e) | **passé le 15 déc. 2026** : `load-walk` à vrai froid sur kerr-mini (run `20261215-203510-c-end-walk`), deux passes : **0 s d'image figée, 0 s aveugle**, le vol tenu 88 s par l'attente (lancement 22 s, Terre 16 s, voyage 39 s, placement 8 s, Gargantua 3 s), la vue cockpit prise à chaque fois, les volets fermés et le cockpit vivant sur les images. Planche [c-fin-parcours-images-2026-12-15.png](progress/reglages-machines/c-fin-parcours-images-2026-12-15.png). Vus et laissés : deux images de l'étage 0 **surexposées** (presque blanches, au début du voyage et du placement — l'exposition prise de la scène d'avant), le style du filaire (Q20), Q19 à confirmer, les parcours F-35/A320 et le M1 Max à froid toujours à faire |
| D (découpage) | **posé le 15 déc. 2026** : D1 = RM1 (le classificateur d'environnement), D2 = RM2 (le banc de coût v2 par environnement, les boutons « précision » seuls — D6), D3 = RM5 (l'optimiseur sous le plancher D5, la qualité classée d'abord par la précision rendue, RM3/RM4 ensuite — les votes de Sam ne se simulent pas), D4 = RM7 (les profils dans le jeu) ; le gros e2e de D = RM6 sur les deux Macs |
| D1 | **fait le 15 déc. 2026** : `src/quality/environment.ts` — les onze environnements du §4 (liste à valider, Q2), un classificateur pur par ordre de priorité (loin de nos mondes, un astre, à pied, l'orbite, l'orage, la nuit sur une ville, la piste, le vol haut, la ville, la mer, le relief), des seuils à bande (orbite 100/90 km, vol haut 5/4,5 km, astre 2 000/2 200 km, piste 1,5/1,8 km train sorti, pluie 0,15/0,08, nuit −6°/−4°, ville 20 000/15 000 bâtiments résidents — **provisoire**, calé sur une seule mesure) et un temps de garde de 1,5 s ; signaux lus dans le jeu (corps proche et hauteur, `camera.geoNow`, la pluie, le Soleil à l'œil, la mer dessinée, les bâtiments résidents de la couche lointaine, le train) ; `__bh.env()` et une ligne du HUD de diagnostic. Tests : 17 unitaires (les vues de référence, les bandes, le temps de garde, une descente orbite → ville) ; e2e `environment` sur ce Mac : E-ORB, E-HAUT, E-VILLE (Toulon à 600 m : 48 203 bâtiments, la mer), E-RELIEF (Edwards : 1 531). Limites : la hauteur du vol haut est sur la mer, pas sur le sol (les Alpes) ; rien n'est appliqué d'après lui avant D4 |
| D2 | **fait le 15 déc. 2026** : le banc de coût v2, e2e `env-cost` (`tests/e2e/lib/environments.ts`, partagé avec `pipeline-matrix`) — chaque réglage de précision (D6) entre sa valeur plus légère et celle du jeu, A B B A, dans les dix environnements, sur les deux Macs ; fiches `progress/reglages-machines/couts-env/` ; [planche](progress/reglages-machines/d2-couts-env-2026-12-15.png). Résultat : l'échelle, l'échelle du raster et la cadence d'ombrage rendent seules (9 à 26 ms sur le mini), et ce sont les gouverneurs qui les tournent déjà ; les autres ne rendent rien au-delà du bruit. Deux anomalies notées (nuages `low` plus chers à l'orage, `denoise` coupé plus cher). j0 (et la nuit sur le M1 Max) pas posés à 60 s : à remesurer |
| D3 | **fait le 15 déc. 2026** : l'optimiseur (`src/quality/profiles.ts optimise`, `bun scripts/profiles.ts --write/--check` → `src/quality/profiles-data.ts`, 15 profils). Il fixe le budget des gouverneurs à la visée de la machine (60 images/s sur le M1 Max, 25 sur kerr-mini) ; les réglages que les gouverneurs tournent déjà (échelle, échelle du raster, blocs, cadence d'ombrage « auto ») ne sont jamais figés — leurs économies disent la marge qu'ils reprennent seuls (`governorsMs`) ; les autres ne s'ajoutent que si cette marge ne suffit pas au plancher. Sur les fiches de D2, aucun n'y suffit ni n'en a besoin : **les profils se réduisent au budget** (un `farFieldLut: true` à Gargantua, déjà la valeur du jeu). Les environnements pas posés au banc sont laissés hors (le budget seul). La qualité classée par la précision seule : les votes de Sam (RM3/RM4) restent à faire |
| D4 | **fait le 15 déc. 2026** (et **la qualité « Jeu » au départ depuis le 26 déc.**, décision de Sam : jusque-là un nouveau joueur démarrait en « High », où aucun profil ne s'applique) : la machine reconnue (`src/quality/machine.ts`, empreinte : adaptateur, cœurs, mémoire, écran ; le M1 Max à ses 10 cœurs, kerr-mini à ses 8 cœurs et son ratio 1), son profil pris dans l'environnement courant en mode Jeu automatique : le budget (`governedBudget` → `renderer.frameBudget`), le pas et le seuil du traceur (`effectiveQuality`, à la place des plafonds devinés du palier), les autres réglages par une copie des réglages de l'image (`profiled`) ; une valeur changée à la main reste au joueur (audit M8). `__bh.machine()`, une ligne « profil » au HUD de diagnostic. **Défaut trouvé et corrigé** : le rafraîchissement de l'écran (`renderer.refreshMs`) était la médiane des intervalles de la boucle, soit le temps d'image dès que le GPU est lent (50 ms au démarrage du mini) ; le budget s'y ajustait (40 ms visés → 45 ms, sous le plancher). Désormais la médiane de la grappe la plus rapide (`displayRefresh`). e2e `machine` sur le mini (run `20261215-211349`) : reconnu, écran à **60 Hz** (16,69 ms — pas 50 Hz : 25 images/s n'y tombent pas juste, le budget du mini devient deux rafraîchissements, 30 ms, au lieu de 15 ms avant D4 ; **Q26 à Sam** : la cible du mini à 60 Hz) ; budget changé à la main gardé. Restent : le profil montré dans Paramètres, le profil le plus proche proposé sur une machine inconnue (D1 du §0 quinquies), la règle 2 (le palier deviné perd son chemin là où une mesure existe : fait pour eps/pas, pas encore pour les cartes et l'échelle de départ) |
| RM3 (sondes de qualité) | **fait le 16 déc. 2026 (UTC), selon D2 et D24** — `tests/e2e/lib/image-quality.ts` (TS, sans Python — Q4) : **FLIP** (l'article de 2020, filtres séparables) **égal à l'implémentation de référence de NVIDIA (`flip-evaluator` 1.7) à 4 décimales sur 10 paires**, dont une capture du jeu (vérifié dans un venv jetable, figé dans `tests/image-quality.test.ts`), SSIM, PSNR, netteté (énergie du laplacien), scintillement fixe et en panoramique (chaque paire d'images recalée par son meilleur décalage) ; 8 tests unitaires (A/A nul, flou, bruit et décalage vus et croissants). E2E `probes/quality-probes` (probe-perf) : dans l'orbite, la mer à Tarifa et la nuit sur Paris, le jeu au profil de la machine, la simulation et l'horloge figées, contre une **référence de la même pose** (tracé : affiné à 32 échantillons sans toucher la vue ; raster — qui n'affine jamais une vue tenue, décision du 15 déc. — : chaque pixel ombré, échelle 1, ratio plein, sans TAAU, 120 images d'historique) ; la complétude lue dans le moteur ; **témoins** : A/A (l'image 10 images plus tard) et défauts injectés dans la référence (bruit 2 %, une image de retard vus partout ; le flou de 2 px noté, sous le plancher A/A dans les nuages de la mer). **Mesuré, M1 Max** (fiche `progress/reglages-machines/qualite/m1max-2026-12-16.json`) : orbite FLIP 0,076 (A/A 0,021), mer 0,030 (0,017), **nuit sur Paris 0,137, PSNR 16,8** (A/A 0,014) ; **kerr-mini** (`kerr-mini-2026-12-16.json`, runs `20261216-042424` et `20261216-052115`) : orbite 0,132 (en mouvement 0,092 ; refaite avec le panoramique d'échauffement — la première mesure, 0,198, prise à une pose décalée, périmée), mer 0,042, nuit 0,131. **Constat** : la nuit sur Paris au profil du M1 Max (ratio 0,6, échelle 0,6, un pixel sur quatre ombré) perd beaucoup — réverbères en pavés, ville lointaine effacée — ; à trancher par les votes (RM4) puis l'optimiseur (RM5). **Non fait** : la netteté en mouvement en vol (la sonde tourne la vue, l'appareil figé) ; l'iPad (exclu, D5). |
| RM4 (votes de Sam) | **fait le 16 déc. 2026 (UTC) : séance de 39 paires votée par Sam** — e2e `probes/quality-pairs` (tool-media) : par environnement la base (le profil) et ses variantes de **précision seule** (D6 : résolution dynamique coupée à ratio × 0,85/0,75/0,5, ratio plein, historique, cadence d'ombrage, sous-échantillonnage, débruiteur, pas du traceur, échelle du raster) et 2 contrôles A/A, chacune en recadrage 1:1 (512 × 384) et clip de 2 s ; une première prise jetée (la pose du premier panoramique décalée de 8 px : A/A de l'orbite 0,10 → 0,016). Vue « Votes » du tableau de bord (`scripts/dashboard/votes.ts`) **à l'aveugle** — la page reçoit des adresses opaques, ni nom de variante, ni côté, ni chiffre (`tests/dashboard-votes.test.ts`) ; touches A · S · B ; les votes dans `docs/quality/votes.jsonl` ; `bun scripts/quality-thresholds.ts` cale le seuil « différence visible » de FLIP et de 1 − SSIM par environnement et écrit les désaccords sonde/œil (`tests/quality-thresholds.test.ts`). **Limite** : la nuit de cette séance prise avant que ses données soient toutes posées (A/A 0,027 et 0,047). **Votes (`docs/quality/votes.jsonl`) et seuils (`docs/quality/thresholds.json`)** : contrôles A/A 5/6 votés « pareil » (sea-aa deviné) ; seuil « différence visible » FLIP nuit 0,090 (10/11), orbite 0,057 (10/11), mer 0,029 (8/11) ; 1 − SSIM nuit 0,095 (11/11), orbite 0,103 (11/11), mer 0,085 (8/11). **Désaccords sonde/œil écrits** : nuit « un pixel sur deux » FLIP 0,127 non vu ; orbite sans débruiteur 0,097 non vu ; à la mer « moins d'historique », échelle 0,667 et ratio plein au-dessus du seuil, non vus. **Ce que disent les votes — lecture corrigée le 16 déc. (04:58 UTC)** : le profil d'une machine ne s'applique qu'en mode automatique (`quality-policy.ts profiled` : résolution dynamique et sous-échantillonnage « auto ») ; les variantes qui coupaient la résolution dynamique ou fixaient le sous-échantillonnage **sortaient du profil tout entier** (le jeu en Game manuel), pas seulement de ce levier. Donc : la nuit sur Paris, **le jeu hors profil (à tout ratio essayé, même × 0,5) est préféré au profil automatique du M1 Max** (ratio 0,6, échelle 0,6, un pixel sur quatre, sa résolution dynamique) ; dans le profil, « chaque pixel ombré » et l'échelle 0,667 sont préférés, « un sur deux » et « un sur quatre » jugés pareils, « un sur huit » moins bon ; à l'orbite, **le jeu hors profil préféré au profil** (ratio 0,75), le ratio × 0,5 moins bon ; à la mer, le profil égal ou meilleur, sauf « chaque pixel ombré ». **Suite** : RM5 sur la qualité — ces leviers mesurés en coût sur les deux Macs, puis les profils revus sous le plancher. |
| RM4 suite (la nuit au M1 Max, ce que coûte l'image préférée) | **mesuré le 16 déc. 2026 (UTC)** — `scripts/inject-ab.ts` + `profile-floor` (`ENVS=night`, 20 s), M1 Max sans fenêtre, ordre A B C D D C B A, run `remote-results/inject-ab/2026-12-16T0618`. Première moitié (machine fraîche) / seconde (pression thermique **Heavy** à la fin — chiffres ralentis, ±40 % vu sous Heavy) : **profil** (ratio 0,6, échelle 0,6, ombrage au quart, toile 960×600) 61,2 / 55,6 images/s ; **ratio 0,8 + ombrage complet** (1280×800) 60,2 / 50,8 ; **ratio 0,99 + ombrage complet** (1584×990) 59,9 / 34,4 ; **Game manuel** (profil quitté, 1600×1000) 34,6 / 14 — sous le plancher. Lecture : le jeu hors profil, préféré par Sam aux votes, ne tient pas le plancher la nuit ; une image plus fine dans le profil (0,8 et l'ombrage complet, les deux leviers votés) le tient, même chaud. **Q30 → D33 (Sam) : appliqué** — `scripts/profiles.ts` `CHOSEN` (m1max E-NUIT : ratio 0,8, ombrage complet), `profiles-data.ts` régénéré. Non revérifié par le gros e2e `profile-floor` après le changement (la mesure ci-dessus en tient lieu). |
| RM11 (stratégies d'attente) | **fait le 16 déc. 2026 (UTC), selon D17 (Q11) : des rails dans le moteur** — `src/load/wait-rail.ts`, machine pure déclarée au graphe de la simulation (`cam-wait-rail` : repos, rail, retour, cédé), `__bh.loads.waitRail()`, `game.perf().graphics.waitRail`. Une attente **longue** (le monde absent 2 s, ou 0,6 s quand `waitTracker.etaS` prévoit plus de 4 s) fait tourner la caméra sur ce qui est déjà chargé : la tête dans le cockpit forcé (canal `cockpit`, le regard libre `shipLookYaw/Pitch`) ou la caméra libre autour de sa direction (canal `free`, la vue dessinée `camera.viewSettings()`, celle du spectateur quand il regarde) ; ±24° en lacet, jusqu'à 8° vers le bas, entrée en 2 s, période réglée sur l'attente prévue (8–40 s) ; le monde revenu, retour en douceur (0,7 s) au regard d'avant. Un geste de la souris cède le rail et la vue reste au joueur ; à pied, pas de rail. Le son et TARS ne sont pas coupés par l’attente (lu dans le code : aucun lecteur du détenteur `wait` dans `src/audio` ni TARS ; non écouté). Chaque classe d'attente de la carte a sa réponse ([CARTE-CHARGEMENTS](lore/CARTE-CHARGEMENTS.md) §6.5). **Défaut de C3 trouvé et corrigé dans le lot** : pendant le vol tenu (C5), `camera.update` ne tourne pas, la bascule vers le cockpit forcé restait à t = 0 — la vue cockpit était demandée mais jamais dessinée ; elle avance désormais tenue (`stepMount(dt, true)` : la bascule seule, sans le ressort de la caméra ni les secousses), hors spectateur. **Prouvé** : 7 tests unitaires (dont les témoins de la caméra qui traîne et du geste du joueur), e2e contrat `wait-rail` 4/4 sur ce Mac (F-35 : rail à 2,05 s, lacet jusqu'à 24,0°, au plus 15,6°/s, vol figé, regard rendu à [0, 0] et la poursuite rendue ; à-coup de 0,8 s sans rail ; glisser réel → cédé, vue gardée ; caméra libre en orbite rendue à 3·10⁻⁸ ° près) ; `stage0` repassé après le correctif (le cockpit du F-35 dessiné 8/8). [Planche](progress/reglages-machines/rm11-rails-2026-12-16.jpg). **Non fait** : joué dans un parcours complet à froid (le prochain `load-walk`), kerr-mini, le regard au clavier ou à la manette pendant l'attente (lus par `camera.update`, tenu), un rail à pied. |
| RM13 (banc de nuit des profils) | **première partie faite le 15 déc. 2026** : chaque nuit sur kerr-mini, après J0 et les contrats, `profile-floor` sur quatre environnements (orbite, vol haut, nuit, Gargantua ; 15 s chacun), le jeu tel que le joueur l'a ; chaque environnement jugé contre ses sept dernières nuits (`judgeProfiles` : le plancher perdu là où il tenait, ou 15 % de cadence perdus) ; `bun scripts/nightly-bench.ts profiles [--inject k=v]` le lance seul, `fetch` ramène les nuits dans `progress/reglages-machines/nightly-profiles.jsonl`. **Témoin attrapé** : une nuit de référence (61, 58, 32, 52 images/s) puis une nuit `--inject pixelRatio=2` : deux alertes (vol haut 30 images/s, nuit 21, sous le plancher), aucune sur la référence ; Gargantua (52 → 30) attendra trois nuits pour la règle de cadence. **Le kit machine** (`bun scripts/machine-kit.ts [--label x] [--envs …]`, lancé sur la machine — ou par `remote.ts [--host h] run --`) : le banc de coût sur trois environnements sans IGN, la fiche avec l'empreinte vue par le jeu (`progress/reglages-machines/kit/`), la classe reconnue ou une classe proposée (`proposeClass` : fabricant, cœurs, ratio — plancher et visée à fixer par Sam), les profils que l'optimiseur en tire. Validé sur kerr-mini (run `20261215-225324` : reconnu, profils proposés) et sur une empreinte inconnue (fictive, pour le test : la classe proposée la reconnaît). **La vue « Profils » du tableau de bord** (`bun run dashboard`, `#profiles` ; `scripts/dashboard/profiles.ts`, `/api/profiles`) : pour chaque classe, son profil par environnement (réglages, p95 du banc et estimé), sa dernière partie au plancher (le gros e2e de D) et les nuits du banc (les témoins marqués). Les votes de qualité (RM3/RM4) y entreront quand ils existeront. Le profil de kerr-pc, qui restait, est retiré : kerr-pc ne fait plus partie du parc (D20, 16 déc. 2026). |
| RM12 (films au profil réel) | **fait le 16 déc. 2026 (UTC) pour l'outil et la preuve, sur les deux Macs** : `PROMO_PROFILE=1` — le réalisateur ne demande que ce qui n'est pas un réglage de qualité (raster, reflets, trajectoire cachée, SDR), le jeu reste en mode Jeu automatique et applique lui-même le profil de l'environnement qu'il lit (aucun `forceScale`) ; `cuts.json › render.seen` garde chaque seconde l'environnement, la classe, le profil et la toile. Avec `PROMO_FPS=game`, la cadence est **mesurée à chaque plan, en mouvement** (pas de 1/60 s joués dans la page, un par image dessinée, la contre-pression du GPU les cadençant comme le jeu) : mesurée sur une vue figée comme avant, le mini donnait 21 i/s en orbite là où il en joue 58 (le jeu affine la vue immobile). Chaque image garde sa durée (concat de ffmpeg, film montré à 60 i/s, son suivant ces durées : `FilmTape.at`). Le carton (machine, environnement, cadence jouée, profil) est dessiné par la page, le ffmpeg du lab n'ayant pas `drawtext`. Le film de preuve `scripts/media/promo-profile.e2e.test.ts` : orbite, mer à Tarifa, Gargantua ; le témoin joué en temps réel, puis le film. **Mesuré** : la parité structurelle tient partout (environnement, profil, toile, 0 écart ; cadence du film 0,90 à 1,14 × celle du jeu) — kerr-mini run `20261216-005729`, M1 Max e2e local ; la parité d'image (SSIM à pose figée, témoins A/A et profil défait) tient en orbite et sur Gargantua sur les deux machines, la mer n'est pas jugeable à pose figée (données proches jamais prêtes à 60 s, nuages sur l'horloge réelle). [Planche](progress/reglages-machines/rm12-films-profil-2026-12-16.jpg), chiffres dans `progress/reglages-machines/films/`. Le témoin temps réel est la partie jouée du même test (sa cadence, ses images) ; aucun film `E2E_RECORD=1` n'a été tourné (son screencast aurait pesé sur la cadence mesurée). **Restent** : les films de PV5 selon **Q12** et la bande-annonce selon **Q13** (Sam) ; le HDR des profils (**Q15**) ; une sonde de parité en mouvement (la pose figée ne juge pas la mer) |
| Fin de D, critère tenu | **le 15 déc. 2026 (UTC) : le plancher tenu dans les dix environnements sur les deux Macs** — kerr-mini 10/10 à 24 images/s (run `20261215-235958`), M1 Max 10/10 à 30 joué chaud (« Heavy », 80 °C en fin de passe) ; [planche](progress/reglages-machines/d-fin-plancher-10-10-2026-12-16.png). Ce qu'il a fallu de plus, mesuré : (1) une deuxième marche de ratio (0,6) au banc (`COST_TAG=ladder`) et l'échelle de l'optimiseur (une marche plus profonde classée par son économie marginale) ; (2) la chaleur du M1 Max dans sa classe (`heat` 1,5 : GPU à J0 et en mer 16,5 → 25,4 ms, le plancher jugé soutenu) ; (3) RM6 → RM5 : les valeurs trouvées par le gros e2e là où l'estimation ne suffisait pas, appliquées telles que jouées (`scripts/profiles.ts TIGHTEN` : mer du mini ratio 0,6, orage ratio 0,6 et nuages `performance`) ; (4) les fiches d'une machine fusionnées (la base de la fiche entière, les sondes de toutes). Diagnostic des pointes de Tarifa : nulle arrivée de données ne les explique (`spike-hunt`), le vol figé les efface ; les images du mini y chevauchent deux rafraîchissements d'un écran à 60 Hz (Q26). Corrigé en route : le banc sondait `cloudDetail` « low », valeur que le jeu n'a pas (l'« anomalie » de D2) — il refuse désormais une valeur non prise. **Restent** : la marge de l'orage du mini (p95 50,6 ici, 54 à 66 sur les passages précédents), un seul passage par machine (pas d'heure de jeu soutenu mesurée), la qualité des images allégées (RM3/RM4, Sam), Q26 |
| Fin de D (gros e2e, RM6) | **joué le 15 déc. 2026** : e2e `profile-floor`, chaque environnement joué 20 s en mode Jeu automatique avec le profil de la machine (les vues de scène tournées lentement), jugé au plancher (médiane ≥ plancher, 95ᵉ centile des intervalles ≤ 1,5 intervalle du plancher). **kerr-mini : 2 → 8 environnements sur 10 au plancher de 24** (budget seul, run `20261215-213132` → profils, run `20261215-221737`) ; la mer et l'orage à Tarifa tiennent une médiane de 30 images/s mais un 95ᵉ centile de 66 ms que nul réglage de résolution ne change (des pointes GPU à comprendre : nuages, mer ?). **M1 Max : 9 sur 10 au plancher de 30**, ~60 images/s ; j0 (Toulon) mesuré pendant un chargement qui n'était pas fini à 150 s, et la mer qui le suivait aussi (seule sur une page neuve : 56,5 images/s). [Planche](progress/reglages-machines/d-fin-plancher-2026-12-15.png). **Ce que le gros e2e a appris et que D3/D4 ont corrigé** : (1) sur la Terre avec son matériau, aucun gouverneur ne suit le budget pour la résolution ni l'ombrage (l'échelle tenue à `earthRasterScale`, la cadence « auto » à 1) — les profils y fixent ratio, échelle et cadence, lus aussi par le dimensionnement et le gouverneur ; (2) le Soleil de D1 était calculé en degrés passés pour des radians (Tarifa à 10 h lue comme nuit) ; (3) la pluie de D1 ne voyait que les gouttes autour de la caméra (l'orage lu comme une ville) — la météo du lieu désormais ; (4) le seuil de ville (20 000 bâtiments résidents) prenait les Alpes et Tarifa pour des villes — 120 000, provisoire (le compte croît avec le temps passé : 48 000 puis 199 000 à Toulon) ; (5) l'optimiseur vise 90 % du plancher (le jeu a plus de pointes que le banc), accepte les économies faibles quand les sûres ne suffisent pas, et prend l'environnement que le jeu lit (reclassé depuis les signaux enregistrés), le plus lourd des proches quand il n'en a pas. **Restent** : les pointes de Tarifa sur le mini, le chargement de Toulon jamais posé sur le M1 Max, la qualité des images allégées (votes RM3/RM4 à Sam : la nuit allégée paraît plus lumineuse), un signal de ville meilleur que le compte des résidents, Q26 |

## Annexe — les boutons (A5, RM0)

Chaque réglage qui touche l'image ou son coût, avec sa classe : `src/quality/knobs.ts`. `tests/knobs.test.ts` fait échouer un
réglage nouveau de la section Rendu, ou qui agit sur la scène, l'affichage ou la taille, tant qu'il n'est pas classé.
La colonne « chargement » vient du graphe des chargements (LOAD-6). Le coût de chaque bouton viendra de la matrice (A2,
annexe C de GRAPHICS-PIPELINE) quand sa passe y sera mesurée seule.

<!-- knobs:begin (bun scripts/knobs.ts --write) -->

_Généré par `bun scripts/knobs.ts --write` depuis `src/quality/knobs.ts`, `src/ui/schema.ts` et le graphe des chargements. Ne pas éditer à la main._

131 réglages : 39 précision, 33 contenu, 17 rendu (goût), 35 monde, 7 outil. D6 : seule la précision cède d'office pour tenir le plancher ; un réglage de contenu réglé d'office par la machine est signalé (**à trancher**).

| réglage | classe | ce qu'on perd en le baissant | d'office | interface (section · effet) | chargement |
|---|---|---|---|---|---|
| `pixelRatio` | précision | des pixels calculés par pixel d'écran | dynamicResolution, lightPixelCap | render · resize | — |
| `denoise` | précision | le débruiteur : du bruit nettoyé, rien d'ôté | — | render · display | — |
| `denoiseStrength` | précision | la force du débruiteur | — | render · display | — |
| `realtimeSubsampling` | précision | des rayons par bloc de pixels en mouvement | auto : renderer.adaptBlock sur le budget d'image | render · — | — |
| `dynamicResolution` | précision | le rapport de rendu gouverné par le temps d'image | allumé par défaut | render · none | — |
| `temporalReprojection` | précision | l'historique réutilisé d'une image à l'autre | — | render · none | — |
| `motionDetail` | précision | la netteté gardée en mouvement | — | render · — | — |
| `realtimeBudget` | précision | le temps d'image visé par les gouverneurs | — | render · none | — |
| `temporalBlend` | précision | la part d'historique gardée à chaque image | — | render · — | — |
| `realtimeEps` | précision | le pas du traceur en mouvement | — | render · — | — |
| `realtimeSteps` | précision | le plafond de pas du traceur en mouvement | — | render · — | — |
| `targetSpp` | précision | les échantillons vers lesquels une image fixe converge | — | render · — | — |
| `adaptiveIntegrator` | précision | le contrôle d'erreur de l'intégrateur | — | render · — | — |
| `integratorTolerance` | précision | la tolérance de l'intégrateur | — | render · — | — |
| `noiseThreshold` | précision | où l'échantillonnage adaptatif s'arrête | — | render · — | — |
| `qualityEps` | précision | le pas du traceur sur une image fixe | — | render · — | — |
| `qualitySteps` | précision | le plafond de pas du traceur sur une image fixe | — | render · — | — |
| `farFieldLut` | précision | le champ lointain lu dans une table au lieu d'être tracé | — | render · none | — |
| `lightPixelCap` | précision | le budget de pixels plafonne le rapport de rendu | palier ≤ 1 | render · resize | — |
| `lightCraftMaps` | précision | les textures des avions un niveau plus grossières | palier ≤ 1 | render · scene | — |
| `lightKernels` | précision | moins de noyaux compilés gardés en mémoire | palier ≤ 1 | render · none | — |
| `lightStillTrace` | précision | une vue fixe près de la Terre non affinée par le traceur | palier ≤ 1 | render · none | — |
| `lightSceneryStream` | précision | le décor préparé un peu à la fois | palier ≤ 1 | render · none | — |
| `lightSceneryBuild` | précision | la scène construite à son propre tour | palier ≤ 1 | render · none | — |
| `lightCellsFlow` | précision | les cellules de la ville préparées une à une | palier ≤ 1 | render · none | — |
| `lightSceneryOnce` | précision | le décor complet construit une fois, le rapide en attendant | palier ≤ 1 | render · none | — |
| `lightSky` | précision | la carte de la Voie lactée sans son niveau le plus fin | palier ≤ 1 | render · none | — |
| `lightCraftShadow` | précision | les cartes d'ombre de l'appareil à moitié de taille | palier ≤ 1 | render · none | — |
| `lightCockpitScreens` | précision | les écrans de l'A320 dessinés à 1024², montrés à 512² | palier ≤ 1 | render · none | — |
| `lightEarthMaps` | précision | les cartes des lumières de nuit et du relief de la Terre à moitié de taille | palier ≤ 1 | render · none | — |
| `lightSceneryWorker` | précision | le worker du décor arrêté entre deux scènes | palier ≤ 1 | render · none | — |
| `orthoDelight` | précision | les ombres cuites des photographies levées | — | sky · scene | — |
| `earthTerrainCache` | précision | le cache du sol (expérimental) | — | sky · scene | — |
| `earthTerrainRasterUse` | précision | les indices du raster donnés au traceur (expérimental) | — | sky · scene | — |
| `earthPipeline` | précision | la Terre proche dessinée par le raster ou le traceur (raster seul à la surface depuis le 15 déc. 2026) | — | sky · scene | — |
| `earthRasterShading` | précision | la cadence d'ombrage du sol | auto : renderer.adaptRasterRate | sky · scene | — |
| `earthRasterScale` | précision | l'échelle du raster en mouvement | — | sky · scene | — |
| `edmundsTreeLod` | précision | la portée du détail le plus fin des arbres d'Edmunds (au-delà, le même arbre moins fin) | — | sky · scene | — |
| `cloudDetail` | précision | le détail des nuages de la météo | — | render · scene | — |
| `dof` | contenu | un effet d'objectif dessiné ou non | — | camera · display | — |
| `lensFlare` | contenu | un effet d'objectif dessiné ou non | — | camera · display | — |
| `motionBlur` | contenu | un effet de mouvement dessiné ou non | — | render · none | — |
| `lightScenery` | contenu | la ville lointaine dessinée jusqu'à 8 km au lieu de 20 ; lampes et voitures jusqu'à 4 km au lieu de 12 — proposé au joueur (D23) | — | render · none | — |
| `aurora` | contenu | les aurores dessinées ou non | — | sky · scene | — |
| `iss` | contenu | la station spatiale dessinée ou non | — | sky · scene | — |
| `jwst` | contenu | le télescope James Webb dessiné ou non | — | sky · scene | — |
| `soho` | contenu | la sonde SOHO dessinée ou non | — | sky · scene | — |
| `earthTerrain` | contenu | le vrai relief ou une Terre lisse | — | sky · scene | recharge |
| `earthOrtho` | contenu | les photographies aériennes (France, Suisse) | — | sky · scene | recharge |
| `earthIgnRelief` | contenu | le relief plus fin des relevés nationaux | — | sky · scene | recharge |
| `earthIgnSilhouettes` | contenu | les silhouettes lointaines (France) | — | sky · scene | recharge |
| `earthOverture` | contenu | les bâtiments hors de France | — | sky · scene | recharge |
| `earthSurface` | contenu | l'imagerie satellite du sol | — | sky · scene | recharge |
| `earthScenery` | contenu | le décor du monde : bâtiments, arbres, routes | — | sky · scene | recharge |
| `earthGrass` | contenu | l'herbe à pied | — | sky · scene | — |
| `earthDetail` | contenu | la portée du détail du sol | — | sky · scene | recharge |
| `earthStreetLamps` | contenu | les lampadaires | — | sky · scene | recharge |
| `earthLowCover` | contenu | la végétation basse vue d'avion (prototype) | — | sky · scene | — |
| `earthGrassDensity` | contenu | le nombre de brins d'herbe | — | sky · scene | — |
| `earthGrassReach` | contenu | la portée de l'herbe | — | sky · scene | — |
| `earthGrassWind` | contenu | le balancement de l'herbe | — | sky · scene | — |
| `earthSceneryShadows` | contenu | les ombres du décor | — | sky · scene | — |
| `edmundsTreeDist` | contenu | la portée des arbres 3D d'Edmunds (au-delà, leurs imposteurs) | — | sky · scene | — |
| `edmundsFarTreeDist` | contenu | la portée de la forêt lointaine d'Edmunds | — | sky · scene | — |
| `edmundsTreeDensity` | contenu | le nombre d'arbres d'Edmunds | — | sky · scene | — |
| `refraction` | contenu | la réfraction de l'air sur le Soleil et l'horizon | — | sky · scene | — |
| `horizonMaps` | contenu | les ombres longues du relief | — | sky · scene | — |
| `sunShafts` | contenu | les rayons crépusculaires | — | render · scene | — |
| `cloudForm` | contenu | les formations nuageuses | — | render · scene | — |
| `volumetricClouds` | contenu | les nuages en volume, ou plats | — | render · scene | — |
| `glassBlur` | contenu | le verre dépoli des panneaux | — | render · none | — |
| `pathInView` | contenu | la trajectoire future dessinée dans la vue | — | game · scene | — |
| `dofAperture` | rendu (goût) | la force de la profondeur de champ | — | camera · display | — |
| `dofFocus` | rendu (goût) | la distance de mise au point | — | camera · display | — |
| `exposure` | rendu (goût) | l'exposition | — | render · display | — |
| `autoExposure` | rendu (goût) | l'exposition suivie par la cellule | — | render · display | — |
| `tonemap` | rendu (goût) | la courbe de tons | — | render · display | — |
| `lookProfile` | rendu (goût) | le profil d'image | — | render · display | — |
| `cameraLens` | rendu (goût) | la projection de l'objectif extérieur | — | render · display | — |
| `hdr` | rendu (goût) | la sortie HDR de l'écran | — | render · display | — |
| `hdrPeak` | rendu (goût) | le pic HDR | — | render · display | — |
| `bloom` | rendu (goût) | le halo des lumières | — | render · display | — |
| `sharpen` | rendu (goût) | l'accentuation finale | — | render · display | — |
| `purkinje` | rendu (goût) | le glissement des couleurs la nuit | — | render · display | — |
| `shipLight` | rendu (goût) | l'éclairage de l'appareil | — | game · display | — |
| `shipAlbedo` | rendu (goût) | la clarté de la coque | — | game · display | — |
| `shipMetal` | rendu (goût) | le métal de la coque | — | game · display | — |
| `shipCoat` | rendu (goût) | le vernis de la coque | — | game · display | — |
| `shipRough` | rendu (goût) | la rugosité de la coque | — | game · display | — |
| `radioPeak` | monde | le niveau de blanc de l'image radio, une vue de physique | — | physics · display | — |
| `beamUas` | monde | la taille du lobe radio, une vue de physique | — | physics · display | — |
| `uasPerM` | monde | l'échelle angulaire, une vue de physique | — | physics · display | — |
| `polView` | monde | la polarisation montrée, une vue de physique | — | physics · display | — |
| `polTickSize` | monde | l'espacement des traits de polarisation | — | physics · display | — |
| `earthClouds` | monde | la couverture nuageuse, un état du ciel | — | sky · scene | recharge |
| `auroraLive` | monde | les aurores tirées de la vraie météo spatiale | — | sky · scene | — |
| `weather` | monde | la météo locale | — | game · scene | recharge |
| `wxSpeed` | monde | le vent | — | game · scene | — |
| `wxFrom` | monde | la direction du vent | — | game · scene | — |
| `wxGust` | monde | les rafales | — | game · scene | — |
| `wxShear` | monde | le cisaillement du vent | — | game · scene | — |
| `wxTurbulence` | monde | la turbulence | — | game · scene | — |
| `wxVisibility` | monde | la visibilité | — | game · scene | — |
| `wxFogTop` | monde | l'épaisseur du brouillard | — | game · scene | — |
| `wxRain` | monde | les précipitations | — | game · scene | — |
| `wxLightning` | monde | les éclairs | — | game · scene | — |
| `wxDust` | monde | la poussière martienne | — | game · scene | — |
| `wxTemperature` | monde | la température | — | game · scene | — |
| `wxDew` | monde | le point de rosée | — | game · scene | — |
| `wxPressure` | monde | la pression | — | game · scene | — |
| `wx1Base` | monde | la base d'une couche nuageuse | — | game · scene | — |
| `wx1Depth` | monde | l'épaisseur d'une couche nuageuse | — | game · scene | — |
| `wx1Cover` | monde | la couverture d'une couche nuageuse | — | game · scene | — |
| `wx1Density` | monde | la densité d'une couche nuageuse | — | game · scene | — |
| `wx2Base` | monde | la base d'une couche nuageuse | — | game · scene | — |
| `wx2Depth` | monde | l'épaisseur d'une couche nuageuse | — | game · scene | — |
| `wx2Cover` | monde | la couverture d'une couche nuageuse | — | game · scene | — |
| `wx2Density` | monde | la densité d'une couche nuageuse | — | game · scene | — |
| `wx3Base` | monde | la base d'une couche nuageuse | — | game · scene | — |
| `wx3Depth` | monde | l'épaisseur d'une couche nuageuse | — | game · scene | — |
| `wx3Cover` | monde | la couverture d'une couche nuageuse | — | game · scene | — |
| `wx3Density` | monde | la densité d'une couche nuageuse | — | game · scene | — |
| `shipLookYaw` | monde | la visée du regard libre | — | game · scene | — |
| `shipLookPitch` | monde | la visée du regard libre | — | game · scene | — |
| `goproHud` | outil | l'incrustation GoPro | — | render · none | — |
| `earthTerrainRasterView` | outil | la vue pilote du raster du terrain | — | sky · scene | — |
| `earthTerrainRasterLevel` | outil | le niveau du pilote du raster | — | sky · scene | — |
| `fpsCap` | outil | le plafond de cadence | — | render · none | — |
| `showFps` | outil | la cadence affichée | — | render · none | — |
| `showLoading` | outil | le chargement affiché | — | render · none | — |
| `showNetwork` | outil | le réseau affiché | — | render · none | — |

<!-- knobs:end -->
