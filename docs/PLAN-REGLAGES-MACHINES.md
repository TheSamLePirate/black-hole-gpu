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
| **E — Pipeline allégé** | les petites machines (iPad, iGPU) | en pause | M2, M3 |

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

### Questions nouvelles (15 décembre)

Elles s'ajoutent au §6 ; Q1 (contenu ou précision) devient décisive pour D6.

| # | Lot | Question |
|---|---|---|
| Q19 | C5 | **En salon, l'horloge est commune** (une seule règle : aucun menu n'arrête le vol). La simulation figée (D7) peut-elle s'y appliquer ? Proposition : en salon, le joueur qui attend est tenu seul (son appareil gelé à sa place pour les autres), le salon continue |
| Q20 | C4 | Le style du filaire : maillage vrai en lignes, balayage de type scanner, ou hologramme — trois maquettes montrées à Sam |
| Q21 | A2 | Le temps de ce Mac : les mesures du M1 Max demandent la machine calme, et la session de vérification formelle y travaille. Quels créneaux ? |
| Q22 | A3 | Le réseau de référence d'un joueur qui découvre un lieu (20 Mbit/s comme E0b ?) |
| Q23 | A2 | Le premier jeu d'environnements de la matrice (dix proposés en A2) est-il le bon ? |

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
| kerr-pc | RTX 5070 Ti, Windows (D3D12) | — | non fixée | compilations ~3,4× plus lentes que le proxy ; pas de gain de cache Dawn |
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

**RM13 — La qualification continue, d'autres machines (M).** Le banc de nuit du mini revérifie chaque nuit un sous-ensemble des
profils (coût et qualité, vues figées) et alerte si un commit les a fait sortir de leur budget ou baisser en qualité. Une vue
« Profils » du tableau de bord montre la frontière qualité/coût, les votes, l'historique. Un « kit machine » (une commande, sur
une machine nouvelle : empreinte, micro-banc, sondes, proposition de profil) ouvre kerr-pc, l'iPad, puis d'autres ordinateurs
(Q14). *Fini quand* : une alerte de témoin (régression injectée) est attrapée par le banc de nuit, et le kit a produit le profil de
kerr-pc.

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
| Q2 | RM1 | La liste des environnements est-elle juste et assez fine ? (Ville de jour et de nuit séparées ? Cockpit et vue extérieure séparés ? Les astres un par un ?) | Sam, sur les captures de RM1 |
| Q3 | RM2 | Quel temps de lab par semaine pour les campagnes ? Le mini fait aussi le banc de nuit, les e2e et les films ; ce Mac doit rester calme pendant ses mesures. | Sam, avant RM2 |
| Q4 | RM3 | FLIP et SSIM conviennent-ils, ou faut-il aussi une mesure apprise (LPIPS : poids d'un réseau, Python) ? Calcul en TS (portable) ou en Python ? | la mesure (témoins), puis Sam |
| Q5 | RM4 | Combien de paires par séance de votes, et à quel rythme ? | Sam |
| Q6 | RM5 | La cible est-elle la même dans tous les environnements ? (60 sur le M1 Max partout, ou 30 accepté pour l'espace tracé et la vue fixe de l'observatoire ? 25 sur le mini partout ?) | Sam, sur la frontière de RM5 |
| Q7 | RM5 | Le plancher de résolution interne : 2/3 par axe (hypothèse de la stratégie §8.1) ? 0,5 seulement avec sa preuve après désocclusion ? | la mesure, puis Sam |
| Q8 | RM7 | En vol, un changement de profil peut-il changer la clé du noyau (compilée d'avance), ou seulement des valeurs sans recompilation ? | la mesure RM8/RM9, puis Sam |
| Q9 | RM7 | Sur une machine inconnue, un micro-banc au premier lancement est-il acceptable ? Combien de secondes, à quel moment (pendant l'intro) ? | Sam |
| Q10 | RM9 | Quelle attente de compilation est acceptable à froid, par moment (lancement, voyage, changement de lieu) ? | Sam, sur la carte RM8 |
| Q11 | RM11 | **(D4)** Pour chaque classe d'attente longue : rail dans le moteur, vidéo pré-rendue, secours, ou mélange ? | Sam, sur la carte RM8 |
| Q12 | RM12 | Les films déjà tournés au maximum (les sept films et la bande-annonce de PV5) : retournés au profil réel, ou gardés comme vitrine avec la mention de leurs réglages ? | Sam |
| Q13 | RM12 | La bande-annonce publique montre-t-elle le mini, le M1 Max, ou les deux côte à côte ? | Sam |
| Q14 | RM13 | Quand ajouter kerr-pc, l'iPad, d'autres ordinateurs ? Avec quelle cible pour le PC ? | Sam |
| Q15 | RM3/RM12 | Les profils doivent-ils aussi couvrir le HDR (l'écran de ce Mac) ? Les mesures de couleur restent sur le SDR du mini. | Sam |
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
| M2 (iPad) | **commencée le 9 déc. 2026** : l'iPad relié et piloté (`ipad.ts diag`), le plantage reproduit 5 fois sur 6, deux constats (§0 ter). **Lot 1 fait** : la reprise après une perte que la page n'a pas demandée, puis le rechargement sur le vol sauvé quand Safari ne rend plus d'adaptateur (`gpu-loss.ts`, témoins unitaires et e2e, vu sur l'iPad). Serveur du lab et cache e2e servis à l'iPad (§0 quater). Reste : la cause de la perte (lot 2 : mémoire, horodatages par passe, bissection) |
| M1, M3 | non commencées (9 déc. 2026) ; M1 devient le chantier A (15 déc.) |
| A0–A5, B1–B6, C1–C6, D1–D4 | **écrits le 15 déc. 2026** (§0 quinquies, décisions D5–D15) ; non commencés. Prochain lot : A0 (fusion du worktree, analyse faite) puis A1. E en pause (iPad exclu pour l'instant) |
