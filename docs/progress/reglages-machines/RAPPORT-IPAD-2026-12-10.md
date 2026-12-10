# Rapport : le jeu sur l'iPad — ce qui a été fait, où on en est, les solutions, la suite

*10 décembre 2026, ~00:45 UTC. Demande de Sam : « fais des recherches internet pour voir s'il y a des problèmes/solutions similaires pour
debug des apps WebGPU lourdes sur iPad et le meilleur moyen de le faire. Tu me feras un rapport de tout ce qui a été fait sur l'iPad, là
où on en est et les solutions et les suites à faire. » Travail du worktree `reglages-machines`, non poussé. Plan : PLAN-REGLAGES-MACHINES
M2. Registre des essais : [ipad-runs.md](ipad-runs.md). Carnet : [machines.md](machines.md).*

## 1. En bref

- **L'objectif du moment** : l'A320 qui atterrit à KLAX en temps réel, en vue cockpit, sur l'iPad Pro M1 (8 Go, Safari 27.2), données
  chargées avant le vol, images vérifiées.
- **Résultat** : 0 réussite sur 17 essais. Deux essais sont descendus jusqu'à 2 m : l'approche entière était volée, et le processus GPU
  a été perdu au toucher. Les autres ont perdu le processus GPU de Safari plus tôt.
- **La cause est comprise.** C'est la **mémoire de tout l'appareil**, comptée par jetsam :
  - la page de Safari pèse **2,5 à 2,86 Gio** (dont WebGPU ~1,2 Gio), et le processus GPU ~0,4 Gio ;
  - jetsam tue quand la mémoire disponible tombe à ~900 Mio. Sa victime est toujours le processus GPU, le seul au-dessus de sa limite
    douce (300 Mo) ;
  - la marge dépend surtout de **l'état de l'iPad au départ** (3,2 à 4,7 Gio disponibles selon les essais).
- **Ce soir l'iPad ne revient plus au-dessus de 3,25 Gio**, même sans aucune app ouverte. Sa mémoire « wired » est à 1,43 Gio contre
  0,99 plus tôt. **Un redémarrage s'impose** avant tout nouvel essai.
- **Les outils sont maintenant bons.** Un essai iPad se suit en direct et dit pourquoi il échoue. Il s'arrête à la seconde où le GPU
  est perdu, et refuse de partir si l'iPad n'a pas la mémoire voulue. Chaque essai entre dans un registre.

## 2. Ce qui a été fait (8–10 décembre)

### 2.1 Le banc

- **L'iPad branché au Mac mini (kerr-mini)**, piloté par WebDriver (safaridriver). La page est conduite par le pont Web Inspector de
  pymobiledevice3, qui parle le même protocole que Chrome.
- Le jeu est servi par le mini en HTTPS (`tailscale serve`, port 8443), avec le cache des données Terre du lab.
- `scripts/ipad.ts` sert aux diagnostics : `diag`, `--vram`, `--until-loss`, `--clean`, les relevés MEM/GPU/APP.
- `scripts/ipad-device.ts` lit l'appareil lui-même : processus, mémoire, GPU, batterie, journal système, apps.
- **Nos e2e tournent sur l'iPad** (`E2E_DEVICE=ipad`, `tests/e2e/lib/ipad-cdp.ts`). Il y a eu 152 runs iPad en deux jours :
  134 diagnostics et 18 e2e.

### 2.2 L'outillage de l'e2e iPad (ce soir, à ta demande)

| Quoi | Pourquoi | Commit |
|---|---|---|
| Apps fermées avant le run (`E2E_IPAD_CLEAN=1`), Safari fermé après une perte | la page rechargée gardait 2,1–2,8 Gio | `33bb21b97`, `0e2c02b90` |
| Attente de la mémoire (`E2E_IPAD_MIN_AVAIL_MIB`), échec immédiat si elle ne revient pas en 8 min | 3 essais partis de 3,2–3,5 Gio, perdus d'avance | `0e2c02b90` |
| Arrêt **immédiat** sur perte du GPU (journal système), même dans une attente qui réessaie (`Cdp.fatal`), le run fini au plus 30 s après | les tests attendaient des minutes une page morte | `33bb21b97`, `a3cf8a58f` |
| Mémoire de Safari toutes les 5 s (`ipad: MEM`), recopiée dans le message de perte, pics à la fin | savoir qui grossit | `6eede2777` |
| Journal système gardé à la perte (`ipad-syslog-*.txt`) | la cause d'une perte sans ligne jetsam | `4149730b8` |
| État de la page toutes les 10 s pendant l'attente (scène, cellules, WebGPU, noyaux) | savoir ce que fait la page au moment du bond | `dcf9b09e0` |
| Suivi d'un run repris quand le lien ssh tombe (`remote.ts`) | 2 suivis perdus dans une attente silencieuse | `d0ea8ae2c` |
| **Registre des essais** (`bun scripts/ipad-runs.ts --write`) | voir si on avance, combien échouent | `82bf7d243` |

### 2.3 Les allègements des petites machines

Chaque allègement a son réglage (auto au tier ≤ 1, on, off ; Labo › Rendu › Petites machines), selon ta règle du 9 déc.

| Réglage | Effet | État |
|---|---|---|
| `lightPixelCap`, `lightCraftMaps`, `lightKernels`, `lightStillTrace` | pixels plafonnés, textures d'avions /2, variantes du traceur, pas d'affinage tracé | avant ce soir |
| `lightSceneryStream`, `lightScenery`, `lightSceneryBuild` | cellules du décor deux à deux, bâtiments lointains à 8 km, build et cellules jamais ensemble | avant ce soir |
| `lightSky`, `lightCraftShadow` | Voie lactée 2048×1024 (−64 Mio), ombres de l'appareil 1024² | avant ce soir |
| `lightCellsFlow` | cellules une à une, 250 ms d'écart | **mesuré** : le flot passe (420 s sans perte, vue extérieure, 2/2) |
| `lightSceneryOnce` | scène complète construite une seule fois, après ses rues (120 s au plus) | **mesuré** (vue extérieure) ; bug du plafond corrigé `a9d2462d7` |
| `lightCockpitScreens` | écrans de l'A320 en 512² (atlas 21 Mio au lieu de 85) | mesuré en mémoire ; netteté non montrée en A/B |
| `lightEarthMaps` | lumières de nuit 1024², relief à demi-largeur | **mesuré** : page −90 Mio au même instant |
| `lightSceneryWorker` | worker de la scène arrêté après chaque scène | **non mesuré** (l'essai n'a pas pu partir) |

Hors réglage : une face KTX2 de la Terre ratée est redemandée avant le repli JPEG (`ece9aa118`, 128 → 32 Mio quand elle échoue).

### 2.4 Les 17 essais de l'atterrissage (résumé du registre)

- **Essais 1–3** (vue extérieure) : la page s'est rechargée en vol ; le 3ᵉ est descendu à 2 m.
- **Essais 4–8** (vue cockpit) : chaque cause trouvée a été retirée tour à tour (domaine Network du pont, capture de la page 3180×2384,
  atlas des écrans, cube Terre en JPEG). Le 8ᵉ a **volé toute l'approche** (LOC/G/S, LAND, FLARE à 2 m), perdu au toucher.
- **Essais 9–17** :
  - l'attente de `lightSceneryOnce` repartait de zéro à chaque recentrage (corrigé) ;
  - mémoire suivie : la page est la charge ;
  - `lightEarthMaps` a été mesuré ;
  - l'attente des données est passée avec 4,7 Gio au départ, puis la scène complète a fait monter la page de ~250 Mio, perdu à l'entrée
    en approche ;
  - les autres essais sont partis avec trop peu de mémoire.

## 3. Ce qu'on sait, mesuré

- **Le mécanisme.**
  - Jetsam tue `com.apple.WebKit.GPU` en bande FOREGROUND quand la mémoire disponible tombe à ~58 000 pages (~910 Mio, la même
    valeur à chaque perte).
  - Le processus GPU dépasse sa limite douce « ActiveSoft 300 MB » dès le chargement du jeu. Ce dépassement est « non fatal », mais il
    en fait le premier tué.
- **La page porte presque tout.** Une sonde l'a montré le 9 déc., et WebKit le confirme : les tampons et textures WebGPU sont
  attribués au processus de la page, pas au processus GPU (WebKit [254219](https://bugs.webkit.org/show_bug.cgi?id=254219)).
  - À KLAX : page 2,5–2,86 Gio, dont WebGPU ~1,17 Gio.
  - Recensement : orthophotos 101 Mio, cellules proches 85 + 43, décor 64, A320 43, imposteurs 37, ombres…
  - Il reste **~1,35 Gio hors WebGPU** : tas JS de la page et des workers, décodages, copies CPU, toile. Ils ne sont pas encore répartis.
- **Le processus GPU monte lentement pendant que l'avion est gelé** (369 → 415 Mio en 2 min, run 10), en plus de son bond de ~140 Mio
  au premier build du décor.
- **Les bonds qui tuent** :
  - l'arrivée des données KLAX (~+600 Mio de page vers t ≈ 60 s) ;
  - la construction de la scène complète (+250 Mio) ;
  - l'entrée en vol.
- **L'estimation « disponible »** de nos outils surestime d'environ 1,1 Gio ce que compte jetsam (2 051 contre 911 au moment de la perte).
- **L'état de l'iPad varie** : 3,2 à 4,7 Gio disponibles au départ.
  - D'autres processus prennent leur part : `mediaanalysisd` analyse les photos la nuit pendant la charge (196 Mio), `backboardd`
    290 Mio.
  - Après une douzaine de pertes, la mémoire « wired » (noyau, pilote GPU) reste haute.

## 4. Ce que dit la recherche

| Constat | Source | Pour nous |
|---|---|---|
| Fuite du processus GPU de WebKit avec WebGPU sur iPadOS 26 : il monte jusqu'à ~650 Mio puis jetsam ; allocations dans `WebGPU::CommandEncoder::trackEncoder`, **plus rapide avec plusieurs command encoders** ; ouvert, sans correctif confirmé | WebKit [303203](https://bugs.webkit.org/show_bug.cgi?id=303203) | Le plus probable pour la montée de notre processus GPU (le renderer crée des encodeurs en 27 endroits ; leur nombre par image n'est pas mesuré) |
| Rétention de mémoire du processus GPU sur iOS et macOS | WebKit [302711](https://bugs.webkit.org/show_bug.cgi?id=302711) | Même famille |
| Les ressources Metal de WebGPU sont attribuées au processus de la page (jeton de tâche) | WebKit [254219](https://bugs.webkit.org/show_bug.cgi?id=254219), [BrowserEngineKit](https://developer.apple.com/documentation/browserenginekit/attributing-memory-to-a-content-extension) | Confirme notre sonde : la page porte WebGPU |
| iOS tue sous pression mémoire bien plus tôt que macOS ; la limite dépend de l'appareil, de sa RAM, de sa charge ; elle ne se relève pas | WebKit [261685](https://bugs.webkit.org/show_bug.cgi?id=261685), [forum Apple 133449](https://developer.apple.com/forums/thread/133449) | Pas de réglage côté Safari ; seul un budget plus bas protège |
| Pages WebGL lourdes (beaucoup de textures) tuées sous pression mémoire puis rechargées en boucle par Safari (oct. 2025) ; un autre rapport : une page de ~2,7 Go sur ordinateur perd son GPU sur iPad (numéro non relevé) | WebKit [300782](https://bugs.webkit.org/show_bug.cgi?id=300782) | Notre cas : chiffre voisin, même rechargement |
| L'entitlement `increased-memory-limit` ne change rien pour WebContent (WONTFIX) ; une WKWebView publique n'a même pas les entitlements mémoire privés de Safari | WebKit [274637](https://bugs.webkit.org/show_bug.cgi?id=274637), [269302](https://bugs.webkit.org/show_bug.cgi?id=269302) | **Une app native qui emballe le jeu ne réglerait rien**, elle risque d'être pire |
| Une perte du GPU par manque de mémoire devait se traduire en `device.lost` propre ; changement annulé (crashs) | WebKit [280929](https://bugs.webkit.org/show_bug.cgi?id=280929) | Pas de préavis côté page : il faut se tenir sous le seuil, pas réagir |
| Sur Safari iOS, deux command buffers en vol suffisent à déclencher un problème ; contournement : attendre chaque soumission (rapport WebKit de 2026, vu en extrait de recherche — probablement [311598](https://bugs.webkit.org/show_bug.cgi?id=311598), non ouvert) | WebKit | À vérifier chez nous (images en vol sur l'iPad) |
| Les formats ASTC sont sûrs sur iOS (Apple 100 %) ; un rapport WebKit dit que des textures BC échouent en silence sur certains appareils iOS (numéro non relevé) | [web3dsurvey ASTC iOS](https://web3dsurvey.com/webgpu/features/texture-compression-astc/platform/iOS) | Le cube Terre BC7 marche sur ce M1 ; l'ASTC 6×6/8×8 diviserait encore la mémoire |
| Outils : Timelines de Web Inspector (Memory, JavaScript Allocations) ; `footprint`/`vmmap`/`malloc_history` sur macOS ; le simulateur iOS permet ces outils, sans jetsam et « pas une mesure exacte » | [Guide Safari](https://support.apple.com/guide/safari-developer/dev935efea11/mac), [WebKit Memory Inspection](https://docs.webkit.org/Infrastructure/MemoryInspection.html), [Memory Debugging with Web Inspector](https://webkit.org/blog/6425/memory-debugging-with-web-inspector/), [forum 739598](https://developer.apple.com/forums/thread/739598) | Pour répartir les 1,35 Gio hors WebGPU |

Aucune source officielle ne donne de budget chiffré par appareil. Les chiffres viennent de rapports de bugs et de forums. Ces sources
ont été lues en extraits de recherche, pas page par page ; l'état actuel des bugs (303203, 280929) reste à vérifier sur bugs.webkit.org.

## 5. Les solutions, par ordre d'intérêt

1. **Un banc propre** (sans coût de code) : redémarrer l'iPad avant une série, couper l'analyse des photos pendant les essais, garder le
   seuil de départ. Sans cela, les essais mesurent l'état de l'iPad, pas le jeu.
2. **Répartir les ~1,35 Gio de la page hors WebGPU** avant de couper encore à l'aveugle :
   - le domaine Memory de Web Inspector par le pont (catégories JavaScript/Page), si le pont le transmet ;
   - les tas des workers (déjà mesurés sous Chrome : le worker de la scène monte à 400–590 Mio pendant un build) ;
   - le jeu dans le simulateur iOS du mini, avec `footprint`/`vmmap`, pour une répartition (chiffres indicatifs).
3. **Moins de command encoders sur iOS** (bug 303203). Lecture du code (10 déc., statique) :
   - **l'image elle-même n'en crée qu'un**, avec une seule soumission (`frame`, `src/renderer.ts:13960`) ;
   - les encodeurs en plus viennent **des chargements** : mips des tuiles et des images de la Terre (`earth-tiles.ts:1537`, `1566`,
     `3772`), arbres proches (`tree-near.ts`), raster du décor (`scenery-raster.ts`), une vingtaine de sites dans le renderer ;
   - ils sont donc concentrés pendant l'arrivée des données, au moment même où le processus GPU grossit.
   
   À faire : compter les encodeurs par seconde à l'exécution (comme `pipelineCensus`), puis regrouper les envois de chargement d'une
   image dans l'encodeur de l'image, et mesurer la pente du processus GPU, l'avion gelé. Gain plafonné par la fuite elle-même :
   ~100–250 Mio sur un vol de 5 min. Non mesuré.
4. **Lisser les bonds** plutôt que baisser la moyenne :
   - la construction de la scène complète en morceaux (le pic du worker) ;
   - la file des cellules, qui fait passer les rues proches avant les bâtiments lointains (aujourd'hui les 39 cellules de rues
     n'arrivent pas en 120 s) ;
   - l'arrivée des données KLAX étalée.
5. **Les grosses textures** :
   - les orthophotos (`rgba8`, 101 Mio) compressées sur l'iPad (BC7 par notre encodeur existant, ou ASTC) : environ −75 Mio ;
   - les maillages des cellules proches quantifiés.
6. **Un gouverneur de budget par tier.** Safari ne prévient pas la page avant de tuer le GPU. Il faut tenir un compte (recensement
   WebGPU + estimation des tas) et délester avant le seuil : portée du décor, cellules lointaines, résolution interne.
7. **Un profil iPad plus léger pour la scène la plus dure** (cockpit, ville dense, 900 m) : portée du décor réduite au tier ≤ 1. C'est un
   choix de contenu qui te revient.
8. À écarter : l'emballage natif (WKWebView) n'aide pas, et l'entitlement mémoire ne s'applique pas.

## 6. La suite proposée

1. **Toi** : redémarrer l'iPad et le déverrouiller (le mini ne peut pas le piloter avant).
2. Relancer l'atterrissage avec `lightSceneryWorker` (un essai, mémoire pleine) et l'inscrire au registre.
3. Mesurer la pente du processus GPU l'avion gelé, puis essayer un seul encodeur par image sur iOS (solution 3).
4. Répartir la page hors WebGPU (solution 2) : le domaine Memory par le pont, et les tas des workers.
5. Réordonner la file des cellules (les rues proches d'abord) et découper le build de la scène.
6. Selon les mesures : les orthophotos compressées sur l'iPad, puis le gouverneur de budget.

**Questions pour toi** :
- Accepterais-tu une portée du décor réduite sur iPad pour les scènes les plus denses (solution 7) ?
- Faut-il garder l'atterrissage en **vue cockpit** comme critère, ou d'abord le réussir en vue extérieure ?
