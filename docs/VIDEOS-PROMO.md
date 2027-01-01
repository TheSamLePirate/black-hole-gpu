# VIDEOS-PROMO — filmer le jeu : les films promo et n'importe quel e2e

> **Guide (3 déc. 2026, PLAN-VIDEOS-PROMO PV6).** Le code fait foi : `tests/e2e/lib/promo-settings.ts` (les réglages),
> `tests/e2e/lib/director.ts` (`recordPromo`, le film image par image), `tests/e2e/lib/page-film.ts` (le film temps réel de n'importe
> quel e2e), `src/hdr10.ts` (la sortie HDR10), `scripts/dashboard/promo.ts` et la page « Promo films » du tableau de bord.
> Demande de Sam (3 déc. 2026) : « fiabilisons et améliorons l'outil e2e création vidéo promo : s'assurer qu'on peut l'utiliser avec
> différents réglages de rendu […] lançable depuis le dashboard e2e (avec toutes les options) » ; « l'outil doit permettre de prendre
> n'importe quel e2e et d'en faire une vidéo ».

## Les règles qui valent pour tout nouveau film

**La musique (décision de Sam, 31 décembre 2026)** : « A partir de maintenant, pour la musique, les prochaines videos devront avoir des musiques plus elaborées, de meilleurs gout (pas a faire maintenant mais le noter dans le projet) ». Donc, pour chaque nouveau film :

1. la musique se prépare **avant le tournage** ;
2. Sam écoute **deux ou trois propositions avant le montage**, et choisit ;
3. les **droits pour YouTube** sont vérifiés avant de la retenir, et notés avec le film.

Les films déjà faits gardent leur musique. Les masters restent : on n'efface rien.

## 1. Deux façons de filmer

| | Film promo (`promo-*.e2e.test.ts`) | N'importe quel e2e (`E2E_RECORD=1`) |
|---|---|---|
| Temps | **image par image** : la simulation avance d'un pas (1/fps s), l'image est rendue seule, capturée en PNG ; le jeu peut tourner à 3 i/s, le film est fluide | **temps réel** : les images que le jeu dessine, comme il les dessine (screencast DevTools, JPEG horodatés) |
| Données | attendues avant chaque plan et à chaque image (plafonné, dit dans `cuts.json`) | celles du test |
| Son | les moteurs et le vent, enregistrés image par image, rejoués hors ligne, AAC | aucun |
| HDR | **HDR10** possible (`PROMO_HDR=1`) | non : le screencast est SDR (dit dans le journal) |
| Plans | ceux du découpage du film (orbite, poursuite, trépied, cockpit, point d'intérêt…) | ceux du test |
| Pour | les clips et la bande-annonce | voir un test, comparer des réglages en vrai temps de jeu |

## 2. Les réglages de rendu (les deux façons)

Lus dans l'environnement, vérifiés : une valeur non proposée fait échouer le film tout de suite, en nommant les choix.

| Variable | Valeurs | Défaut | Effet |
|---|---|---|---|
| `PROMO_RES` | 720, 1080 | 720 (`PROMO_FULL=1` : 1080) | la taille du film (1280×720 ou 1920×1080) |
| `PROMO_HDR` | 0, 1 | 0 | la sortie étendue du jeu (`settings.hdr` « on »), filmée en HDR10 (HEVC Main 10, PQ, BT.2020) |
| `PROMO_PIXEL_RATIO` | 0.5, 0.75, 1, 1.25, 1.5, 2 | 1 | `settings.pixelRatio` : la toile vaut taille × ratio, le film garde sa taille |
| `PROMO_SUBSAMPLING` | auto, 1, 2, 3, 4, 6, 8 | auto | `settings.realtimeSubsampling` (le traceur) ; la résolution dynamique seulement en « auto » |
| `PROMO_SHADING` | auto, every, half, quarter, eighth, sixteenth | every | `settings.earthRasterShading` : chaque pixel, un sur 2, sur 4… |
| `PROMO_SCALE` | 1, 0.833, 0.75, 0.667, 0.5 | 0.5 en 720p, 1 en 1080p | l'échelle du raster en mouvement (film promo : tenue par `__bh.forceScale` ; temps réel : `settings.earthRasterScale`, la règle du gouverneur) |
| `PROMO_FPS` | 24, 25, 30, 50, 60, game | 24 | la cadence du film ; `game` : celle du jeu (voir §3) |
| `PROMO_FLARE` | 0, 1 | 0 | les reflets d'objectif (`settings.lensFlare` : 1 → 0,02, 0 → aucun) |
| `PROMO_PROFILE` | 0, 1 | 0 | (RM12) le film au **profil réel de la machine** : le jeu en mode Jeu automatique choisit lui-même, par environnement, le ratio, l'échelle, l'ombrage et le sous-échantillonnage (`src/quality/machine.ts`) ; `PROMO_PIXEL_RATIO`, `_SUBSAMPLING`, `_SHADING`, `_SCALE` et `PROMO_HDR=1` refusés avec lui (HDR : Q15) ; avec `PROMO_FPS=game`, la cadence mesurée **à chaque plan** — voir §3 |
| `PROMO_S` | 1–120 | celui du film | la durée filmée (films promo) |
| `PROMO_WAIT` / `PROMO_FULL` | 0, 1 | 0 | attendre toutes les données de la scène / 1080p à l'échelle 1 |
| `PROMO_SHUTTER` | 0–1 | 0,25 (90°) | l'obturateur du film (part du mouvement d'une image ; 0,5 = 180°) — §8.1 |
| `PROMO_SPP` | 0, n | 0 | `promo-gargantua` : chaque image rendue à convergence, n échantillons par pixel (`__bh.film.still`) — 31 s l'image, §8.4 |
| `PROMO_TAA` | 0 | — | `promo-gargantua` : le mélange temporel coupé dans toutes les scènes (sinon par scène, `taa: false`) — §8.1 |
| `PROMO_ONLY` | 2,7… | toutes | `promo-gargantua` : quelques scènes seulement, par leur numéro (une mesure ; l'exposition dépend de l'ordre, §8.2) |

Un film temps réel n'applique que les réglages donnés : les autres restent ceux du jeu ou du test.

## 3. Ce que chaque réglage garantit (film promo)

- **Appliqués avant la compilation du traceur, tenus jusqu'au bout.** Le réalisateur relit chaque seconde les réglages, la taille de
  la toile, l'échelle vivante et le HDR ; un écart est noté dans `cuts.json › render.drift` (les films promo l'exigent vide).
- **`PROMO_FPS=game`** : au premier plan posé (les données là), 48 images enchaînées sur 2 s mesurent la cadence du jeu à ces
  réglages (bornée 5–60) ; le film est ensuite tourné, pas à pas, à cette cadence. Le mouvement est celui du jeu à cette cadence,
  sans à-coups (le pas est régulier). Le chiffre est dans `cuts.json › render.measured`.
- **`PROMO_PROFILE=1`** (PLAN-REGLAGES-MACHINES RM12, 16 décembre 2026) : le réalisateur ne demande que ce qui n'est pas un réglage
  de qualité (le raster, les reflets, la trajectoire cachée, SDR) et laisse le jeu en mode automatique ; `__bh.forceScale` n'est
  pas appelé. Chaque seconde, `cuts.json › render.seen` garde l'environnement lu par le jeu, la classe de machine, le profil appliqué
  et la toile. Avec `PROMO_FPS=game`, la cadence est mesurée à chaque plan, l'environnement posé d'abord (stable 2 s, 15 s au plus) ;
  chaque image est un pas de 1/cadence du plan, `render.rates` garde chaque mesure, et le film est encodé avec la durée propre de
  chaque image (concat de ffmpeg), montré à 60 i/s comme un écran à 60 Hz montre le jeu. La bande son suit ces durées
  (`FilmTape.at`). Le film de preuve : `scripts/media/promo-profile.e2e.test.ts` (témoin en temps réel, film, sonde de parité).
- **HDR10** : chaque image est relue en flottant (`__bh.film.hdrFrame`, `renderer.exportHDR` : l'image affichée en `rgba16float`,
  avant l'écran), l'interface composée au blanc SDR (203 cd/m², BT.2408), convertie BT.709 → BT.2020, encodée PQ (ST 2084), 10 bits,
  `libx265`, étiquette `hvc1` ; métadonnées d'affichage maître et MaxCLL bornées par `settings.hdrPeak` × 203. Un aperçu SDR
  (`film-sdr-apercu.mp4`) est fait des PNG.

## 4. Lancer

**Earth Detail (19 décembre 2026)** — `scripts/media/promo-earth-detail.e2e.test.ts` (outil média). Depuis le
survol de `promo-earth` du 3 décembre, le SIG fournit les maquettes de la tour Eiffel et des grues. Les données
IGN et les tunnels OSM ouvrent le passage de Pomier. Les détails proches ajoutent des piscines et des clôtures,
dont certaines déduites des parcelles. Le Golden Gate est raccordé à ses approches. Les tours patrimoniales,
feux et faisceaux nécessitent une version avec `__bh.lighthouses` (branche `feat/phares-aaa`, 23cde1a63).

```sh
PROMO_RES=1080 PROMO_SCALE=1 PROMO_SHADING=every PROMO_FPS=24 PROMO_FLARE=1 bun run e2e promo-earth-detail
```

La deuxième réalisation remplace les onze plans de quatre secondes par douze mouvements de cinq secondes.
La visée se déplace pendant le trajet. Les toits découvrent la Seine et la tour, la caméra s’écarte de la flèche
de Hirtshals vers le port, longe le pylône sud du Golden Gate côté Pacifique et remonte au-dessus du Créac’h.
Pour les répartir entre machines, ajouter avant la commande `PROMO_DETAIL=paris,acier,pomier,cloture,passage,bassin`
ou `PROMO_DETAIL=golden,hirtshals,glasgow,cordouan,jument,creach`. Chaque sélection a son dossier sous
`remote-results/promo-earth-detail-v2-*`. `PROMO_S` règle la durée totale de la sélection. Choisir une cadence fixe.
La caméra attend la scène, le modèle SIG ou le phare au départ. Dans le Gard, le relief chargé détermine
les hauteurs des clés. Sur le seul plan du bassin, les clôtures déduites du cadastre sont désactivées car un
mur traverse un coin de la piscine. Les clôtures cartographiées restent actives. Les optiques des deux plans
de nuit lisent l’heure de chaque image dans la page de tournage, puis le script rétablit l’horloge.
Vérifier les cadrages sur les images. Les compteurs de scène ne garantissent ni la visibilité ni la qualité
des raccords. À Paris, les 24 premières images du deuxième tournage ont été écartées au montage (façade)
et la première clé a été remontée et avancée pour la suite.
Pour diffuser, joindre les crédits de la tour (shatlykxfree, Sketchfab, CC BY 4.0, voir `scripts/build-gis-samples.ts`),
des données cartographiques et des phares. La commande produit les prises brutes sans étalonnage de montage.

**This is Earth (20 décembre 2026)** — `scripts/media/promo-earth-immense.e2e.test.ts` (outil média) et
`scripts/media/this-is-earth-montage.ts`. Le documentaire tient en vingt plans de 6 s (9 s pour les Alpes et
Créac’h), filmés en caméra libre : chaque plan va du lointain au détail, ou en sens inverse. Pendant un plan, l’heure
défile (`warp` du plan, par exemple ×300, l’aube qui se lève sur le Mont-Blanc) et la météo change en douceur. Les
cadrans `wx*` du temps `custom` sont interpolés entre deux états, à chaque image, par exemple une brume qui se lève ou
un grain qui arrive. Les plans :

- Mont-Blanc dans la mer de nuages, Fuji, Marseille, la Seine ;
- le pont Alexandre-III, la tour Eiffel (SIG) au soleil couchant, le pont Adolphe, Manhattan de nuit ;
- Pomier et ses jardins, le décollage au-dessus de la vallée ;
- le Grand Canyon, Étretat, le Mont-Saint-Michel, les grues de Hirtshals, le Golden Gate ;
- les Lofoten au soleil de minuit, Cordouan, La Jument, Créac’h.

```sh
# une sélection par machine (les deux Macs), 1080p24, HDR10
PROMO_HDR=1 PROMO_WAIT=1 PROMO_RES=1080 PROMO_SCALE=1 PROMO_SHADING=every PROMO_FPS=24 PROMO_FLARE=1 \
  PROMO_IMMENSE=alpes,marseille,seine,alexandre,acier,adolphe,cevennes,jardins,envol,etretat,michel bun run e2e promo-earth-immense
# le montage : titres, légendes en français, fondus enchaînés et au noir, carton « Do you KERR ? », générique
bun scripts/media/this-is-earth-montage.ts --out remote-results/this-is-earth <dossier M1 Max> <dossier mini>
```

Chaque dossier de prise doit contenir `shots.json`, `cuts.json`, `film-hdr.mp4` et `film-sdr-apercu.mp4`. Le
montage écrit un master HDR10 (`this-is-earth-hdr10.mp4`, x265 crf 15) et un master SDR
(`this-is-earth-sdr.mp4`, x264 crf 15). `TIE_ONLY=sdr|hdr` limite la sortie à l’un des deux.
Le ffmpeg de ce Mac n’a pas `drawtext` : les légendes sont des PNG faits avec ImageMagick puis incrustés.
En HDR, leur blanc est ramené au niveau PQ du blanc SDR (gris 150) pour ne pas éblouir. ImageMagick s’appelle avec
un tableau d’arguments (`Bun.spawn`), pas par le shell de Bun : son échappement doublait une partie d’un texte contenant
une capitale accentuée (« CCÉVENNES »). Le champ `tail` d’un plan coupe sa fin au montage (Cévennes, jardins, La Jument).

Pièges vus aux répétitions :

- Une horloge des optiques réglée sur une date absolue faisait voir la grille du stage 0 à la première image d’un
  plan. L’horloge est maintenant relative au début du plan.
- La vitesse du temps du plan précédent doit être remise à ×1 avant `setDate`.
- Haute, la caméra trouve la scène à l’état `altitude` : il n’y a pas de décor proche à attendre.
- Les éclairs et la forte pluie blanchissent l’image, et la nuit noire ne montre rien : La Jument est filmée au
  crépuscule, sans éclairs.

**L’Observatoire (20 décembre 2026)** — `scripts/media/promo-observatoire.e2e.test.ts` (outil média), monté par
`scripts/media/this-is-earth-montage.ts --film observatoire`. Film de 2 min pour les astrophotographes, **l’interface
du télescope gardée** (barre de cible, tiroirs, bande des relevés, dock, échelle) : à Paranal, la nuit du 10 janvier 2026,
le trépied posé à 330 m du vaisseau (`__bh.viewAt(…, { tripod: true })` ; à pied à côté, sa coque passait dans le champ
du zénith), le télescope ouvert (Y), monture équatoriale. Deux actes, un par machine (`PROMO_OBS=a|b`) :

- **A, le ciel** (kerr-mini) : Orion au champ large avec la carte du ciel, la plongée sur M42 (DSS2), M42 dans tout le
  spectre (2MASS, AllWISE, XMM, fondus par la deuxième couche), le Trapèze dans la mosaïque de Hubble, la Tête de Cheval
  (DSS2), Jupiter à sa place de cette nuit-là ;
- **B, l’atelier** (ce Mac, qui a les fichiers) : NGC 1365 depuis de **vrais fichiers donnés au tiroir** comme un dépôt
  — son FITS DESI DR10 (float32, g r i z, 1 536², WCS TAN) brut puis étiré (asinh, points noir et blanc), séparé en
  quatre bandes teintées puis recomposé, son Astro-TIFF 16 bits calé par son WCS ; le Crabe (DSS2 puis AllWISE), la
  Carène (DSS2 puis DECaPS), le Grand Nuage de Magellan jusqu’à la Tarentule, tout le ciel.

Les fichiers (`OBS_SAMPLES`, par défaut `remote-results/obs-samples`) sont faits par `fetch_dso.py` du savoir-faire
`deep-sky-astro-imaging` (`--ra 53.4016 --dec -36.1404 --fov 14 --format both --size 1536` ; avec `uv run --with numpy
--with astropy --with tifffile --with pillow`), servis à la page par le test. Chaque image attend les découpes des
relevés qu’elle montre (état ≠ `loading`, 260 ms après le délai anti-rebond de 220 ms du chargeur, 20 s au plus).
`PROMO_OBS_ONLY=hubble` refilme un plan seul dans son propre dossier, depuis l’état que laisse le plan d’avant (`pre`) ;
le montage prend un plan dans le premier dossier qui le contient.

```sh
# acte A sur kerr-mini, acte B ici (les fichiers), 1080p24 HDR10
bun scripts/remote.ts run --detach --name obs-final-a -- E2E=1 PROMO_OBS=a PROMO_HDR=1 PROMO_WAIT=1 PROMO_RES=1080 \
  PROMO_SCALE=1 PROMO_SHADING=every PROMO_FPS=24 bun test --preload ./tests/e2e/lib/preload.ts scripts/media/promo-observatoire.e2e.test.ts --timeout 99999999
PROMO_OBS=b PROMO_HDR=1 PROMO_WAIT=1 PROMO_RES=1080 PROMO_SCALE=1 PROMO_SHADING=every PROMO_FPS=24 bun run e2e promo-observatoire
bun scripts/media/this-is-earth-montage.ts --film observatoire --out remote-results/observatoire [<dossier d’un plan refilmé>] <dossier A> <dossier B>
```

Le montage est celui de This is Earth, choisi par `--film` (`FILMS` : coupe, titre, générique, hauteur des légendes —
`capY` 110 px plus haut ici, au-dessus de la bande des relevés). Un plan peut perdre son début (`head` : Hubble, DSS2
agrandi à plat avant sa mosaïque) et retarder sa légende (`capIn` : la Carène, Jupiter, nommés quand on les voit) ; `hold` tient sa dernière image (Jupiter, son disque arrivé à la dernière seconde de sa plongée, tenu 3,8 s de plus, fondu au noir compris).

Pièges vus aux répétitions (720p ×0,5, deux Mac) et aux finals :

- **Ce qu’une horloge murale règle se fige image par image** : les toasts (chaque visée rafraîchit le sien, ils
  s’empilaient) et le bandeau des touches de vol (`.kh`) — cachés par une feuille de style du film ; la souris écartée
  des barres (une info-bulle restait).
- **Le chargeur des relevés attend 220 ms avant de demander une découpe et reste « ready » pendant ce temps** : sans les
  260 ms d’attente, une image montrait la découpe de la visée précédente.
- **Un fondu qui « s’installe » met le relevé sur la couche de base** : la faire disparaître ensuite fait disparaître ce
  relevé (Hubble effacé, ciel gris ; Tête de Cheval noire parce que la base était restée sur HST, qui ne couvre que le
  Trapèze). Pour quitter un relevé montré par la deuxième couche : la base mise sous lui au suivant, puis la couche fondue.
- **Un champ changé à chaque image garde HST sur son palier grossier** (voile gris) : le plan tient le Trapèze immobile
  après sa plongée.
- **Le posemètre n’a pas le temps de venir au disque de Jupiter** pendant la plongée (disque brûlé ; une EV posée à la
  main dans `setExposureEv`, bornée à ±4, donnait du noir : le posemètre de nuit est vers EV 19). Le film lit l’EV du
  posemètre sur le disque avant le tournage (`__bh.renderer.autoExposureEV`, 18,8) et l’atteint, épinglée, à la fin du plan.
- **Les relevés ne se valent pas partout** : sur M42 et la Tête de Cheval, DESI DR10 et Pan-STARRS sont vides ou cassés,
  DSS2 seul est beau ; Pan-STARRS brûle le Crabe ; XMM et NVSS saturent le Crabe ; DECaPS est superbe sur la Carène.
  Essayer un relevé sur sa cible, image fixe, avant de l’écrire dans un plan.
- Jupiter lu par le télescope pendant son ralliement (AD 189°, sous l’horizon) : attendre que la visée ne bouge plus.

**Boats, Phares et Airliners (20 décembre 2026)** — `scripts/media/promo-boats.e2e.test.ts` (outil média), monté par
`scripts/media/this-is-earth-montage.ts --film boats`. Demande de Sam : « Golden hour, temps clair. Vue caméra libre, un seul plan
où on suit un bateau (un gros), travelling + rotation, puis on s’approche d’un phare, puis on va suivre un avion de ligne. "This is
Earth" and it is full of life ». Un plan de 96 s devant l’embouchure de la Gironde, le 20 juin vers 19 h 22 UTC (soleil à ~4°) :
un porte-conteneurs de 300 m entre par la passe de l’Ouest (vedette de pilotage, voiliers, chalutier autour), la caméra tourne
autour de lui en se rapprochant, saute au-dessus de l’eau jusqu’à Cordouan (tour patrimoniale), en fait le tour, puis monte de
2 km rejoindre un A320 easyJet parti de Bordeaux, tourne autour de lui et le laisse filer vers le couchant.

```sh
# une moitié par machine, jointes au montage (la seconde commence 1 s avant pour remplir l’historique de l’image)
bun scripts/remote.ts run --detach --name boats-a -- E2E=1 PROMO_BOATS_FROM=0 PROMO_BOATS_TO=48 PROMO_HDR=1 PROMO_WAIT=1 \
  PROMO_RES=1080 PROMO_SCALE=1 PROMO_SHADING=every PROMO_FPS=24 bun test --preload ./tests/e2e/lib/preload.ts \
  scripts/media/promo-boats.e2e.test.ts --timeout 99999999
PROMO_BOATS_FROM=47 PROMO_BOATS_TO=96 PROMO_HDR=1 PROMO_WAIT=1 PROMO_RES=1080 PROMO_SCALE=1 PROMO_FPS=24 \
  E2E_SHOTS=remote-results/promo-boats-b bun run e2e promo-boats
bun scripts/media/this-is-earth-montage.ts --film boats --out remote-results/boats <dossier A> <dossier B>
# composer vite : PROMO_BOATS_STILLS="2,18,34,50,64,78,90" (une image fixe par instant, scène complète, ~3 min)
```

- **Le trafic inventé, sur des droites** : `camera.traffic` remplacé (navires comme l’AIS, avions comme l’ADS-B, une position
  toutes les 5 s), et `camera.trafficClock` remplacé **après** `recordPromo` (le film pose sa propre horloge du trafic au
  démarrage) par celle du test, mise à τ à chaque image. La caméra est calculée sur les mêmes droites : le navire et l’avion
  dessinés sont où elle regarde (écart lu par `__bh.film.subject` : 0,1 m).
- **Trois montures fondues l’une dans l’autre** (autour du navire, autour de la tour, autour de l’avion), l’œil et la visée
  mélangés par des rampes lissées ; vitesse de l’œil nulle aux bouts de chaque fondu. L’avion est trouvé au long foyer
  (le champ qui le garde à une part fixe de la hauteur, 12 % loin, 50 % près).
- **Le premier A320 gréé demandé manquait** : une image fixe près de l’avion montrait le ciel seul. Le film prépare avant de
  tourner la tour de Cordouan et l’A320 gréé (instants 44 et 81 s), puis attend la scène complète.
- **Une image fixe avant la scène complète montrait Cordouan sans sa tour** : attendre le décor, les tuiles, les maillages
  proches, les noyaux et la tour patrimoniale (`lighthouses.state().heritage`), cinq images de suite.
- Sans appareil piloté, le son du film est muet (pas de moteurs entendus) : le montage est sans son, comme *This is Earth*.
- `PROMO_FPS=12` n’est pas proposé : une répétition est en 720p24 ×0,5.

**Atlantis, la nuit (27 décembre 2026)** — `scripts/media/promo-launch-night.e2e.test.ts` (outil média), monté par
`scripts/media/atlantis-nuit-montage.ts`. Demande de Sam : « Fais une vidéo promo du lancement d’Atlantis de nuit, vue à distance, avec
les reflets sur la mer, avec un peu de nuages (comme sur le e2e) ». La vue de `launch-sea` : un seul lancement depuis le pas 39A, son
horloge jamais coupée (T−17 à T+45 s), vu de la mer seule, de plus en plus loin — le pas éclairé (2,5 km), l’allumage et le décollage
(1,7 km), la colonne (3,9 km), l’arc (7 km). Le 8 juillet 2011 au soir, Soleil à −8,5°, quelques cumulus (35 %, base 1 400 m), un voile haut.

```sh
# composer : une image fixe par instant du compte (≈ 1 min)
PROMO_PIXEL_RATIO=2 PROMO_NIGHT_STILLS="-12,-3,3,10,22,42" bun run e2e promo-launch-night
# le film, puis la musique du jeu, puis le montage (HDR10 et SDR)
PROMO_HDR=1 PROMO_WAIT=1 PROMO_RES=1080 PROMO_SCALE=1 PROMO_PIXEL_RATIO=2 bun run e2e promo-launch-night
bun scripts/render-music.ts remote-results/music --secs 100 --only orbit-drift
bun scripts/media/atlantis-nuit-montage.ts --in remote-results/promo-atlantis-nuit --out remote-results/atlantis-nuit
```

- **L’œil est celui du pas** (`camera.pads.eye`, vue « free »), pas `film.eye` : le son arrive en retard de son trajet, comme en jeu.
- **Au ratio 2 en 1080p, relever `renderer.rasterMaxPixels`** (`STUDIO_RASTER_MAX_PIXELS`) : au-delà de 4,19 Mpx le raster s’efface sans
  le dire, la Terre est tracée seule, et les flammes ne sont plus ni dans la mer ni sur les nuages.
- **L’exposition se pose à la main** (`autoExposure: false`, une courbe sur le compte) : le posemètre du jeu, qui lit l’image, passait du
  crépuscule à la nuit pendant les premières secondes. À T0 les boosters donnent 36 fois plus de lumière d’un coup : l’objectif, ouvert
  sur les trois moteurs, se referme en une seconde — l’éclair allume les nuages et toute la mer.
- **L’HDR10 du jeu ne creusait pas les ombres** (corrigé dans le jeu le 27 déc. au soir, `agxExt` : `hdr-grade.ts` ne sert plus qu’aux prises
  d’avant, une prise plus récente s’étalonne sans lui) : en SDR la courbe « AgX punchy » les enfonce, en plage étendue `hdrMap` les laisse linéaires
  (une lumière de 0,01 : niveau 3 en SDR, 26 en HDR) — une nuit filmée en HDR10 sort grise, son aperçu SDR aussi.
  `scripts/media/hdr-grade.ts` défait `hdrMap` et en tire deux LUT 3D : l’image SDR du jeu, et l’HDR10 avec les ombres du SDR, ses
  lumières intactes ; l’exposition d’un plan peut y être reprise (`SHOT_EV`).
- **Tourné le 27 déc. 2026 sur kerr-mini** (3b17a460f + ces outils, 1080p24 HDR10 au ratio 2) : 1 488 images, médiane 2 273 ms/image,
  p95 2 549, max 2 791, 0 donnée abandonnée, 0 dérive, crête 811 cd/m², 3 618 s en tout. L’horloge de la montée n’avance que tous les tiers
  de seconde : l’exposition calée dessus se fermait par marches et débordait de sept images sur les plans 2 et 3 ; repris au montage (`shots.json › ev`), corrigé dans l’outil (le temps du plan).
  Planche : [film-atlantis-nuit.jpg](progress/navette/film-atlantis-nuit.jpg).
- **`seaLife: false`** : un cargo de la vie maritime, à 1 km dans la lueur, était mal dessiné (coque de la couleur de la mer, superstructure
  reflétée à part). Défaut du jeu, non corrigé ici (carnet `qualite-image`).
- **Des plans qui se suivent dans le film restent une seule pièce** pour `promo-cut.ts` : enchaînés par des fondus d’une image, la suite
  du deuxième se perdait. Et `mixRadio` arrêtait le son avec la dernière réplique : corrigé (la clé du compresseur prolongée).
- **`promo-cut.ts` prenait un film HDR10 pour du SDR** quand ses métadonnées de mastering étaient dans le fichier (`ffprobe` en csv dit alors
  « smpte2084, ») : la crête tombait de 1 055 à 117 cd/m². Corrigé (`pqOf`, témoin dans `tests/promo-cut.test.ts`) ; le montage refuse
  désormais un master dont la crête ou le nombre d’images n’est pas celui de l’étalonnage (à 5 % et une image près).

**This is Edmunds (20 décembre 2026)** — `scripts/media/promo-edmunds.e2e.test.ts` (outil média), monté par
`scripts/media/this-is-earth-montage.ts --film edmunds`. Demande de Sam : « Sur le modèle de This is Earth details, fais une super
vidéo sur la planète Edmund avec tous les détails, les biomes, les POI, les arbres, les oiseaux… AAA, fais-le sur ce Mac ». Dix-sept
plans en cinq chapitres, caméra libre seule (aucun appareil) : le globe et la descente ; l’erg doré, la traversée d’une arche de
grès, le site de Wolf Edmunds, le camp de Brand ; l’oasis du canyon, son arche, les raies du ciel (Sky-Mantas) qui tournent, les
arpenteurs (Striders), la côte turquoise ; la caldeira, la cordillère enneigée, le pôle sud ; le terminateur, un orage sur l’oasis,
et la sortie vers l’espace au-dessus de la ligne du crépuscule. Edmunds est en rotation synchrone : la lumière de chaque plan est
celle de son lieu (K2 au zénith vers 0°, 180° ; rasante au terminateur, vers 104° E et au pôle).

```sh
# composer : trois images fixes par plan (u 0, ½, 1), scène complète, ~15 s le plan
PROMO_EDMUNDS_STILLS=1 PROMO_RES=720 PROMO_SCALE=0.5 PROMO_FPS=24 bun run e2e promo-edmunds
# répétition, puis film (ce Mac) ; PROMO_EDMUNDS=erg,arche… une sélection, son propre dossier
PROMO_RES=720 PROMO_SCALE=0.5 PROMO_FPS=24 PROMO_HDR=1 bun run e2e promo-edmunds
# le film en deux parties (≈ 35 et 45 min ; une tâche de fond est coupée à 30 min par défaut : lui donner sa durée)
F="PROMO_HDR=1 PROMO_WAIT=1 PROMO_RES=1080 PROMO_SCALE=1 PROMO_SHADING=every PROMO_FPS=24 PROMO_FLARE=1"
env $F E2E_SHOTS=remote-results/promo-edmunds-a PROMO_EDMUNDS=monde,descente,erg,arche,wolf,camp,oasis bun run e2e promo-edmunds
env $F E2E_SHOTS=remote-results/promo-edmunds-b PROMO_EDMUNDS=arche-oasis,mantas,striders,cote,caldera,cordillere,pole,crepuscule,orage,fin bun run e2e promo-edmunds
bun scripts/media/this-is-earth-montage.ts --film edmunds --out remote-results/this-is-edmunds remote-results/promo-edmunds-a remote-results/promo-edmunds-b
```

- **Tourné le 20 déc. 2026 sur le M1 Max** (0528430d6, 1080p24 HDR10 ×1) : partie A 1 094 images, médiane 1 648 ms/image, p95
  2 020, max 2 944 ; partie B 1 483 images, médiane 1 719, p95 2 184, max 3 059 ; 0 attente de données, 0 dérive, 17 noyaux à chaud.
  Monté : 2 641 images, 110 s (`remote-results/this-is-edmunds/this-is-edmunds-hdr10.mp4`, 62 Mo, et `-sdr.mp4`). Le premier
  plan perd sa première image (`head: 0.125`) : un anneau bleu autour du globe, l’image d’après la coupe depuis le camp. Planche :
  [docs/progress/edmunds/](progress/edmunds/this-is-edmunds-planche.jpg).

**This is Edmunds — le documentaire (21 décembre 2026)** — même outil, film `--film edmunds-doc`. Demande de Sam : « refais un
documentaire "This is Edmunds" AAA promo cinematic movie qui montre tous les détails, la richesse, de l’orbite aux biomes, les
différentes météo, golden hour, midi ». La flore fusionnée (24 espèces, 5 biomes) et la profondeur des couches (E1) en plus,
**32 plans en huit chapitres** (l’ordre : `FILM` du test) :
1. le monde : le globe, la descente sur la pointe de midi ;
2. midi sous K2 : cocotiers face à la mer (K2 à 84°), la station côtière, la savane de midi ;
3. la vie : l’oasis et son arche, une nuée d’étourneaux, les raies du ciel, les arpenteurs, la galerie du canyon, la taïga alpine ;
4. les déserts : l’erg, l’arche, le site de Wolf, le camp de Brand ;
5. feu et glace : la caldeira, la cordillère, le pôle ;
6. le ciel change : nuages (`cloudy`) sur la taïga, brouillard (`fog`) dans la galerie, l’orage sur l’oasis ;
7. l’heure dorée : savane à contre-jour (K2 à 13°), forêt des baobabs, canyons d’altitude, canyon d’or (10°), côte du couchant ;
8. le crépuscule sans fin : le terminateur, le dernier canyon (4°), l’aube éternelle des mangroves (6°), la face de la nuit.

Chaque nouveau lieu a été trouvé par les règles mêmes de la flore (`placeEdmundsTrees` : 3 300 à 8 600 arbres de son biome dans
720 m) et choisi selon la hauteur de K2 à cet endroit (asin(cos φ · cos(λ − 180°))) : midi, heure dorée et crépuscule sont des
lieux. Le plan « pluie » (preset `rain` sur la savane) reste défini mais hors du film : aucune pluie ne se voit, ni du sol ni de
250 m, seulement le plafond.

```sh
# composer : images fixes d'une sélection
PROMO_EDMUNDS_STILLS=1 PROMO_EDMUNDS=plage-midi,savane-midi PROMO_RES=720 PROMO_SCALE=0.5 PROMO_FPS=24 bun run e2e promo-edmunds
# le film en trois morceaux : A1 sur ce Mac (chapitres I–IV jusqu'à l'arche), A2 et B sur kerr-mini (A2 : de Wolf à l'orage ; B : VII–VIII)
F="PROMO_HDR=1 PROMO_WAIT=1 PROMO_RES=1080 PROMO_SCALE=1 PROMO_SHADING=every PROMO_FPS=24 PROMO_FLARE=1"
env $F E2E_SHOTS=remote-results/promo-edmunds-doc-a1 PROMO_EDMUNDS=monde,descente,plage-midi,cote,savane-midi,oasis,arche-oasis,nuee,mantas,striders,galerie,taiga,erg,arche bun run e2e promo-edmunds
bun scripts/remote.ts run --name edm-doc-a2 -- E2E=1 $F E2E_SHOTS=remote-results/promo-edmunds-doc-a2 PROMO_EDMUNDS=wolf,camp,caldera,cordillere,pole,nuages,brouillard,orage bun test --preload ./tests/e2e/lib/preload.ts scripts/media/promo-edmunds.e2e.test.ts --timeout 14400000
bun scripts/remote.ts run --name edm-doc-b -- E2E=1 $F E2E_SHOTS=remote-results/promo-edmunds-doc-b PROMO_EDMUNDS=savane-doree,oasis-doree,taiga-doree,canyon-dore,cote-doree,crepuscule,canyon-crep,cote-crep,nuit,fin bun test --preload ./tests/e2e/lib/preload.ts scripts/media/promo-edmunds.e2e.test.ts --timeout 14400000
bun scripts/media/this-is-earth-montage.ts --film edmunds-doc --out remote-results/this-is-edmunds-documentaire remote-results/promo-edmunds-doc-a1 remote-results/<id A2>/artifacts/remote-results/promo-edmunds-doc-a2 remote-results/<id B>/artifacts/remote-results/promo-edmunds-doc-b
```

- **Deux défauts vus aux images fixes, corrigés avant le tournage** (ab8481570) : le brouillard, la pluie et les nuages étaient
  marchés avant les arbres (tous restaient nets par-dessus la brume) — ils viennent maintenant après les couches, leurs distances
  dans `sceneDepth` ; les oiseaux proches (nuées autour de l’œil) se lisaient comme de grands polygones noirs — cachés sous 15
  envergures, entiers au-delà de 30.
- **Tourné le 21 déc. 2026** (ab8481570 + les plans, 1080p24 HDR10 ×1, every) en trois morceaux : A1 (du globe à l’arche, 14 plans)
  sur le M1 Max, 2 102 images, médiane 1 610 ms/image, p95 1 755, max 1 884 ; A2 (de Wolf à l’orage, 8 plans) sur kerr-mini,
  1 152 images, médiane 1 934, p95 2 086, max 2 171 ; B (heure dorée, crépuscule, nuit, sortie) sur kerr-mini, 1 512 images, médiane
  1 870, p95 1 987, max 2 111 ; 0 attente de données, 0 dérive. Monté : 4 506 images, **3 min 08 s**
  (`remote-results/this-is-edmunds-documentaire/this-is-edmunds-documentaire-hdr10.mp4`, 271 Mo, et `-sdr.mp4`). Planche :
  [docs/progress/edmunds/](progress/edmunds/this-is-edmunds-documentaire-planche.jpg).
- **Le camp qui ne se prépare pas** : la première partie A, d’un seul tenant sur le M1 Max, s’est arrêtée au plan « wolf » — la
  première préparation du camp de Brand (`camp.preparing`, 3 `createRenderPipelineAsync`) jamais finie en 180 s pendant le
  tournage ; aux images fixes de la même suite, rien. Cause non établie : le morceau qui commence au site de Wolf (la scène démarrée
  au camp) a été tourné à part.
- **Les gardes au sol** : trois plans sous leur `clear` au premier lancement du mini (savane-doree 1,6 m, oasis-doree 18,5 m,
  cote-doree 11,2 m) — relevés ; les journaux des images fixes donnent la garde de chaque plan (`⛰`) : la lire avant le film.

- **La caméra libre autour d’un monde de Gargantua** : `__bh.film.eye(…, "edmunds")` (`game/place.ts theirEyePose` : la pose
  au repos sur le monde qui tourne, sa vitesse de coordonnée donnée au rig), `__bh.sys.figure("edmunds")` (sa sphère, 6 371 km) et
  `__bh.relief("edmunds", lat, lon)` (son relief, celui où ses appareils se posent). Avant le 20 déc., le premier relevé échouait :
  `figure` nul, `relief` levait une exception, `film.eye` ne connaissait que notre côté.
- **Les clés en mètres est/nord d’un lieu et en hauteur sur le sol** : le sol lu par `terrain.ts relief` (le même que le vol), la
  hauteur de l’œil la plus basse sur le trajet vérifiée avant de filmer (`clear` du plan). Le relief des arches et des arbres n’est
  pas dans ce sol : leurs dégagements se vérifient aux images fixes.
- **Démarrer au camp de Brand, pas sur « les plaines »** : le Ranger de cette scène, laissé en l’air sous la caméra, brûlait
  (« CRAFT LOST », un voile sombre sur l’image). La scène attendue à chaque plan : couches d’Edmunds prêtes (`camp`, `edmundsClouds`,
  `edmundsForest`, `edmundsProps` sans `preparing`), noyaux compilés, cinq images de suite.
- **Les raies du ciel volent depuis ce lot** (avant : figées, tournées vers le centre du vol) : voir GRAPHICS-PIPELINE E10f.
  Vues d’en dessous, elles sont des silhouettes sombres ; le plan les prend de côté, au-dessus de la canopée, le lagon derrière.
- **La répétition a montré deux défauts d’Edmunds, corrigés dans ce lot** : (1) la grille des décors (arches, cheminées, geysers,
  raies, arpenteurs) et les trois grilles de la forêt coupaient chaque rangée à la latitude de la caméra : la grille glissait
  d’est en ouest de ~175 m pour 250 m de caméra vers le nord. L’arche des images fixes n’était pas celle du film, et en jeu les
  décors et les arbres sautaient à chaque reconstruction du carreau. Désormais chaque rangée a sa propre latitude
  (`edmunds-props.ts forWorldCells`). (2) `terrain.ts edmundsMacro` resservait son dernier résultat pour toute direction à moins
  de 2·10⁻⁴ (1,3 km) : une hauteur lue dépendait de la précédente, jusqu’à ~0,6 m, y compris le sol de contact d’un appareil.
  Le cache n’est plus servi que pour la même direction. Coût mesuré sur ce Mac (`bun`, 6 carreaux à l’oasis) : placement des
  arbres proches 53–65 → 82–107 ms, lointains 203–227 → 343–391 ms, décors inchangés (1–2 ms). Ces placements tournent sur le fil
  principal à chaque reconstruction (140 m et 750 m de déplacement) : un à-coup qui existait déjà, plus long désormais. À passer en
  préparation hors image (worker), lot à ouvrir. Témoins : `tests/edmunds-biomes.test.ts` (un carreau refait 300 m plus au nord
  place les mêmes sommets et les mêmes arbres, un glissement de 5 m est vu ; une hauteur relue après une autre est la même — les
  deux tests échouent sur l’ancien code).
- **Ce que les images fixes ont corrigé** : à 26 m l’œil traversait la canopée de l’oasis (le survol de l’arche passe à 55–80 m) ;
  les arpenteurs (4 m) ne se voient qu’à moins de ~25 m, dans leur clairière ; les raies, petites, se voient à ~200 m sur le lagon
  et les collines, pas sur la canopée ; au pôle, regarder vers K2 (au nord, 6°) ne montre qu’une pente à contre-jour : le plan
  regarde au sud, K2 dans le dos.

**Paysages terrestres (7 décembre 2026)** : `promo-landscape` (`scripts/media/promo-landscape.e2e.test.ts`),
basé sur les réglages de `promo-earth`, propose douze plans lents de caméra libre, sans appareil visible et sans plan spatial :
Étretat, les Calanques d’En-Vau, le lac d’Annecy, le Mont Blanc, Paris, Nice, Yosemite, le Grand Canyon, Monument Valley,
le Golden Gate, Manhattan et Chicago. Durée par défaut : **96 s**, huit secondes par lieu ; `PROMO_S` répartit la durée
en douze plans à nombres entiers d’images. Chaque lieu a sa date et ses nuages ; temps à ×1. Les options `PROMO_*`
sont celles de `promo-earth`, sans modification du profil commun. Plans implémentés, cadrages et rendu **pas encore vérifiés en jeu**.

```bash
PROMO_WAIT=1 bun run e2e promo-landscape
PROMO_RES=1080 PROMO_HDR=1 PROMO_PIXEL_RATIO=2 PROMO_SCALE=1 PROMO_WAIT=1 bun run e2e --remote promo-landscape
```

Sortie : `remote-results/promo-landscape/`, film et `cuts.json`, douze `landscape-01.png`…`landscape-12.png`
prises au milieu des plans, et `landscapes.json` (lieu → numéro d’image). Les attentes de données abandonnées sont
rapportées ; comme dans `promo-earth`, leur absence n’est pas un critère bloquant du film. Pour juger la beauté,
vérifier ces images à pleine définition et les mouvements au rythme du film avant de retenir un final.

**Paysages du monde (7 décembre 2026)** : `promo-landscape-earth`
(`scripts/media/promo-landscape-earth.e2e.test.ts`) garde le profil de `promo-earth` et les vues uniquement terrestres.
Douze lieux, **120 s par défaut**, dix secondes par lieu : Lofoten, Tre Cime dans les Dolomites, Oia à Santorin,
Wadi Rum, Sossusvlei dans le Namib, Rio/Pain de Sucre, Torres del Paine/lac Pehoé, lac Moraine dans les Rocheuses,
baie d’Ha Long, Fuji depuis Kawaguchi, Everest et Milford Sound/Mitre Peak. Les parcours ont trois clés,
des arcs et montées progressives, un sujet tenu et une variation de champ limitée à deux degrés ; horloge à ×1.
Le Soleil est vérifié à 3–30° de hauteur au départ par les éphémérides du jeu, sans présumer des ombres du relief local.
`PROMO_S` permet un aperçu plus court ; le rythme cinématique prévu est celui des 120 s.

```bash
PROMO_WAIT=1 bun run e2e promo-landscape-earth
PROMO_RES=1080 PROMO_HDR=1 PROMO_PIXEL_RATIO=2 PROMO_SCALE=1 PROMO_WAIT=1 bun run e2e --remote promo-landscape-earth
```

Sortie distincte : `remote-results/promo-landscape-earth/` ; trois images par lieu aux 10 %, 50 % et 90 % du plan
(`landscape-01-1.png`…`landscape-12-3.png`) et leur index `landscapes.json`, pour examiner la progression du cadrage.
Les coordonnées de visée de plusieurs reliefs ont été recoupées :
[Olstinden](https://www.mindat.org/feature-9143617.html),
[Cuernos del Paine](https://en.wikipedia.org/wiki/Cuernos_del_Paine),
[lac Moraine](https://toponymes.rncan.gc.ca/search-place-names/unique?id=IALHP&wbdisable=true),
[Ti Tốp](https://en.wikipedia.org/wiki/Ti_T%E1%BB%91p_Island) et
[Mitre Peak](https://en.wikipedia.org/wiki/Mitre_Peak).
Le relief, les données disponibles, la lumière et la beauté des compositions restent **à vérifier en jeu** ;
ces coordonnées ne constituent pas une preuve de visibilité ni de dégagement des parcours.

**En ligne de commande** (`scripts/e2e.ts` transmet `PROMO_*` et `E2E_RECORD` à kerr-mini depuis le 3 déc. 2026 ; avant, aucune
variable du tableau de bord n'y arrivait) :

```bash
# un film promo, sur kerr-mini, tous les réglages
PROMO_RES=1080 PROMO_HDR=1 PROMO_SHADING=every PROMO_SCALE=1 PROMO_FPS=24 PROMO_FLARE=1 bun run e2e --remote promo-bridges
# le même à la cadence du jeu, ombrage un pixel sur deux
PROMO_FPS=game PROMO_SHADING=half bun run e2e --remote promo-bridges
# n'importe quel e2e filmé en temps réel
E2E_RECORD=1 PROMO_RES=720 PROMO_SHADING=quarter bun run e2e --remote smoke
```

**Depuis le tableau de bord** (`bun run dashboard`, vue 🎬 **Promo films**) : choisir le film (les films promo, ou n'importe quel
e2e — alors filmé en temps réel), chaque réglage en boutons, la durée, la machine (ce Mac ou kerr-mini) ; **▶ Film it** lance une
version, **+ Add as a version** en prépare plusieurs, **▶ Film the N versions** les lance l'une après l'autre (un seul GPU). Le serveur ne laisse passer que ces
variables et ces valeurs (`promoEnvChecked`).

## 5. Ce qui sort

Film promo : `remote-results/promo-<nom>/` (un run du tableau de bord : son dossier `remote-results/dash/<id>/promo` ; sur kerr-mini :
`remote-results/<job>/artifacts/remote-results/promo-<nom>`).
- `film.mp4` (H.264 CRF 14, son AAC) — en HDR : `film-hdr.mp4` (HEVC 10 bits PQ, son) et `film-sdr-apercu.mp4` ;
- `film.wav`, `frame-*.png` (quelques images clés), `cuts.json` : les plans, les attentes de données, la durée de rendu de chaque
  image, le son, et **`render`** : les réglages demandés (`asked`), la cadence (`fps`, `measured`), ceux vus chaque seconde (`seen`),
  les écarts (`drift`).

Film temps réel : il commence à la première image du jeu (le démarrage, l'écran titre pendant la compilation du traceur, coupé ;
`E2E_RECORD_BOOT=1` le garde) ; à la fin du test la capture s'arrête, Chrome se ferme, puis l'encodage se fait (annoncé, chronométré).
`remote-results/recordings/<fichier>/` (ou `E2E_RECORD_DIR`) — `film.mp4` (H.264 CRF 16 ; `game` : les images à
leur rythme sur une base de 60 Hz, un nombre : rééchantillonnées), `film.json` (images, durée, cadence obtenue, écarts entre images
médian/p95/max, réglages vus chaque seconde), `film-still-1…8.jpg`. Un deuxième démarrage de page dans le même fichier :
`film-2.mp4`.

La page « Promo films » montre chaque film fait (du tableau de bord, de kerr-mini, lancé à la main) : ses réglages demandés et
tenus, ses vidéos (lecture dans la page), ses images, ses chiffres.

## 6. Limites connues

- Le film temps réel est SDR et sans son ; sa cadence est celle du screencast (au plus celle de l'écran), pas forcément chaque image
  du jeu.
- `PROMO_FPS=game` mesure la cadence à la première scène posée, données encore en chargement : une scène plus lourde (ou plus légère)
  plus loin dans le film n'est pas remesurée.
- HDR10 : l'encodeur `libx265` doit être dans le ffmpeg de la machine (il l'est sur kerr-mini et ce Mac).
- La limite de temps d'un film promo compte les pixels de sa toile : son budget à ratio 1 (2 h, 40 min pour `promo-airliner`)
  × ratio² (`promoTimeout`, 4 déc. 2026) — un rendu final à ratio 2 a 8 h. Les rendus finaux se lancent détachés (`nohup`) : une
  commande d'arrière-plan de l'agent s'arrête à 2 h.
- Les films ne sont pas commités (taille) : une image à garder va dans `docs/progress/`.

## 7. Les plans sans appareil, les autres astres, les scènes du jeu (PV5, 3 déc. 2026)

Pour les films de PV5 (la Terre entière, le système solaire, Gargantua) le réalisateur sait aussi filmer sans appareil dans l'image :

- **`path`** — la caméra libre sur des clés (`PathKey` : `at` lat/lon/h, `look` un point regardé — ou `heading`/`pitch` —, `fov`,
  `roll`, `u` sa part du plan), courbe de Catmull-Rom, hauteur sur une échelle logarithmique (de 22 000 km à 120 m sans à-coup), le plan
  adouci au départ et à l'arrivée (`ease: false` : à vitesse égale). Sur la Terre, `h` au-dessus de la mer (le N du géoïde ajouté :
  WGS84) ; autour d'un autre astre (`body: "moon"`, `"jupiter"`…), au-dessus de sa figure (`__bh.sys.figure`). L'appareil se cache
  (`settings.ship = false`, `renderer.debugSkipShip = true`) mais **reste près de la caméra** : la scène proche le suit (le film
  « Terre » le replace en orbite basse à chaque changement de date).
- **`free`** — la caméra du jeu telle qu'il la mène : `js` lancé à la coupe (un voyage relativiste, `__bh.goTo("mars")`, `__bh.tour`),
  `every` à chaque image (`u`, `dt` connus : `__bh.camera.viewController().orbitBy(2 * dt, 0)` tourne autour du trou noir). Mettre
  `preroll: 0` : sinon le début du voyage est joué sans être filmé.
- **`D.scene(js)`** — un préréglage du jeu en plein film (`__bh.preset(...)` remet tout à défaut) : les réglages du film reposés
  ensuite, puis **`D.compiled()`** : les noyaux du traceur compilés avant l'image suivante, dit toutes les 10 s, 90 s au plus (au-delà le
  film échoue en disant ce qui compile).
- **`PROMO_FIELD=KLAX`** pour `promo-airliner` : l'atterrissage de l'A320 à Los Angeles (24R) au lieu de Nice.

Les films de PV5 : `promo-earth`, `promo-world`, `promo-airliner` (KLAX), `promo-war`, `promo-planets`, `promo-ranger`,
`promo-gargantua` ([E2E-CATALOGUE.md](E2E-CATALOGUE.md)). Leurs durées s'étirent avec `PROMO_S` (plans et voyages à l'échelle) : un test
court les essaie, le rendu final prend leur durée par défaut.

**Attente des données par image** (`PROMO_WAIT=1`) : une raison déjà abandonnée (après le plafond) ne coûte plus que 3 s par image ; les
raisons sont comparées sans leurs chiffres, une à une — seule une raison d'un genre nouveau fait attendre le plafond entier.

## 8. Ce qui rend l'image belle (leçons des essais, 2–3 déc. 2026)

> Demande de Sam (3 déc. 2026) : « documente bien ce qui fait que l'image est belle, pour la suite et en général ». Chaque point dit ce
> qu'on a vu, sa cause, et le réglage qui la corrige ; les preuves sont des essais sur kerr-mini (720p, 3 déc.) sauf mention. Ce qui vaut
> aussi pour le jeu en temps réel est marqué **(jeu)**.

### 8.1 La netteté

| Ce qu'on voit | Cause | Ce qui le corrige |
|---|---|---|
| « Pixelisé pendant le mouvement, net juste après » (Sam, sur l'e2e « Terre ») | le raster à l'échelle 0,5 et le traceur sous-échantillonné (`auto`) — les réglages *de test* | `PROMO_SCALE=1` et `PROMO_SUBSAMPLING=1` : chaque pixel tracé, à chaque image ; le rendu final ne prend jamais moins |
| Une scène floue partout **sauf le vaisseau** (Miller, Mann : la mer, la glace, le ciel, Gargantua) | **le mélange temporel** du rendu temps réel : chaque image est pour moitié la précédente (`temporalBlend` 0,5, reprojection) — la caméra montée sur un vaisseau qui vole vite et bas, l'image reprojetée traîne ; la coque, qui bouge avec la caméra, reste nette | `D.scene(js, cap, { taa: false })` (ou `PROMO_TAA=0`) : chaque image la sienne. **Prix : du grain** dans les lueurs (le disque, sa réflexion), que le mélange cachait ; le ratio 2 (4 pixels tracés par pixel du film) le moyenne : nettement moins de grain, vu le 3 déc. (planches ci-dessous). **(jeu)** : le même traînage en vol rapide au ras d'un monde |
| Un mouvement de caméra rapide étalé (Golden Gate, Mann) | le flou de mouvement : l'obturateur à 180° (le cinéma) **et** des tests 2 à 3 fois plus rapides que le film final | l'obturateur des films promo à **90°** (défaut depuis le 3 déc. ; `PROMO_SHUTTER` le change) ; `{ shutter: 0 }` par scène pour une caméra sur un vaisseau rapide près d'un sol |
| Une image tracée « pas convergée » (Sam) | en film, le temps avance à chaque image : le traceur ne quitte jamais son chemin temps réel (1 échantillon par pixel, une intégration plus grossière) | **pas** le rendu convergé (`PROMO_SPP`, `__bh.film.still`, le chemin offline du jeu) : 31 s l'image à 720p, 16 échantillons — 15 h pour 75 s, ×4 au ratio 2. Sam (3 déc.) : « c'est déjà assez beau en temps réel au max de sous-échantillonnage (×1) ». Il reste pour une image fixe |

### 8.2 La lumière et l'exposition

- **Une scène hérite de la précédente** **(jeu)** : `__bh.preset` remet tout à défaut **sauf** les réglages « préférence » portés d'une
  scène à l'autre (`KEEP_ON_PRESET`, `settingKeys("pref", "carried")`) — dont `ship`, `shipMount`, `exposure`, `bgIntensity`,
  `temporalReprojection`, `motionBlur`. Vu : la coque du Ranger restée devant le disque des trois scènes suivantes. Le film Gargantua
  donne à chaque scène la valeur de son préréglage ou le défaut (`carried()` du test), comme les vignettes du jeu les montrent.
- **Le posemètre en retard** : les images d'un film sont à ~0,5 s l'une de l'autre ; l'exposition automatique, qui s'adoucit sur le temps
  de la page et tient une vue immobile à un diaphragme près, garde celle de la scène d'avant (la mer de Miller brûlée après le point chaud
  sombre). `Director.exposed()` l'amène au posemètre avant la première image (`renderer.settleExposure`), 8 s au plus.
- **Une scène sans posemètre** (les scènes du trou noir : `autoExposure` faux) prend l'exposition qu'on lui donne : l'étoile compagne
  brûlée à 0 EV montre ses taches à −3 EV ; Miller, posemètre pris, reste brûlé à 0 et se règle à −1,5.
- **L'ordre des scènes compte** : Mann jouée seule sort en ciel de nuit (posemètre 7,7 EV), jouée après Miller en ciel bleu — juger
  une scène dans le film entier, pas isolée (`PROMO_ONLY` sert à mesurer, pas à juger).
- **Les vignettes du jeu disent ce qu'un préréglage montre** (`assets/scenes/*.webp`) : Edmunds au crépuscule, le spin extrême et la
  Voie lactée du côté de Gargantua y sont déjà sombres — on choisit d'autres scènes plutôt que de les forcer.

### 8.3 Ce qui doit sortir de l'image

- **La trajectoire prédite** (le tube cyan `pathInView`, sa ligne `hudPath`) : coupée dans tous les films (Sam, 3 déc.) — un film
  montre la scène, pas les aides du pilote ; vérifiée chaque seconde avec les autres réglages.
- **Le compteur d'images**, les fondus de caméra (`camBlend: "cut"`) : reposés à chaque scène.
- **Une caméra qui passe le col du trou de ver** regarde en arrière : le ciel vide de l'autre côté, noir. La traversée s'arrête à
  ℓ = −0,3 M, Gargantua vu à travers.

![Miller et Mann : avec le mélange temporel (haut, obturateur 90°) puis sans mélange ni flou, au ratio 2 (bas)](progress/promo/pv5-gargantua-taa.jpg)

![Le grain du disque sans mélange : ratio 1 (gauche) puis ratio 2 (droite), recadrage 1:1](progress/promo/pv5-gargantua-grain-ratio.png)

*kerr-mini, 3 déc. 2026 : jobs 20261203-181314 (haut), 20261203-182609 (bas, droite), 20261203-182304 (gauche).*

### 8.4 Le coût de la beauté (kerr-mini, 720p, 3 déc. 2026, mesuré)

| Réglage | Une image | 75 s de film (1 800 images) |
|---|---|---|
| Temps réel, chaque pixel tracé, ratio 1 | 0,4–0,5 s (médiane 468–479 ms, scènes du trou noir) | ~15 min |
| Temps réel, ratio 2, sans mélange (étoile compagne, Miller, Mann) | médiane 1,7 s (2,7–2,8 s au ras des mondes) | ~50 min à 1 h 25 |
| Convergé, 16 échantillons, ratio 1 | 31 s | ~15 h |

### 8.5 Pour la suite (règles)

1. Juger la beauté sur des images **à pleine définition** (un recadrage 1:1), pas sur une planche réduite : le grain et le flou ne se
   voient qu'à 100 %.
2. Le test va plus vite que le film : un flou de mouvement vu en test est 2–3 fois plus fort que dans le film final.
3. Une scène au ras d'un monde, caméra sur un vaisseau : sans mélange temporel ni flou de mouvement, au ratio 2.
4. Partir des vignettes du jeu, puis reposer à chaque scène ce que les préréglages portent d'une scène à l'autre.
5. Montrer à Sam chaque essai : il voit ce que la planche cache (le flou de la glace, le blocage d'un e2e).
6. **Le rythme près d'un monde se juge au rythme du film** (Sam, 3 déc. 2026 : « les films vont trop vite, surtout proche des
   planètes et en vue de surface ; certains mouvements sont inutiles et trop brusques ») : un test peut raccourcir les voyages, jamais
   les plans proches (`promo-planets` : `PROMO_S` ne règle plus que la Terre et les voyages). Descendre bas sert à voir les détails :
   on y descend aussi bas, mais lentement (« pas aussi vite ») — la chute depuis le voyage en 17 s, le balayage latéral fait en haut,
   puis ~23 s près du sol où la hauteur baisse d'au plus un sixième par seconde et le sol glisse d'au plus 0,07 rad/s, jusqu'à l'arrêt ;
   le regard tenu sur un point, aucune tête tournée pour rien. La courbe des clés ne donne plus d'à-coup (tangentes au temps entre les
   clés) ni d'aller-retour (tangentes bornées, courbe monotone) : `pathAt`, `tests/director-promo.test.ts`. Chiffrer la cadence d'un
   plan avec `pathAt` avant de le filmer.

## 9. La bande-annonce : montage et cartons (PV5, 4 déc. 2026)

```sh
# les cartons, filmés depuis l'intro du jeu (index.html #loading, src/intro/intro.css, Rajdhani, l'emblème), clips ProRes 4444 + alpha
bun scripts/promo-intro.ts studio cards/studio.mov                     # « SAMLEPIRATE présente », le trait de lumière
bun scripts/promo-intro.ts hero cards/hero.mov                         # KERR, l'emblème, la ligne, © SamLePirate
bun scripts/promo-intro.ts act cards/terre.mov "LA TERRE ENTIÈRE" "à l'échelle réelle"   # un acte, le geste du studio
# le montage
bun scripts/promo-cut.ts cut.json
```

`cut.json` : `pieces` (`src`, `from`, `to`, et par plan `fade` [s] et `transition` — `fade`, `fadeblack`, `fadewhite`, `dissolve` ;
0,04 s fait une coupe sèche —, `sound: {src, from}` le son du jeu d'un autre film sous un plan muet), `cards` (`at`, `dur`, un carton
dessiné `title`/`sub`/`kind` — `title`, `line`, `end`, `tag` — ou un `clip` avec alpha), et pour l'ensemble `letterbox` (2,2 : bandes
de 70 px à 720p, les cartons au-dessus), `vignette`, `fadeIn`/`fadeOut` [s], `loudness` [LUFS] (−16 pour le web). Les cartons de
`promo-intro` ne sont pas une copie : la page du jeu est rechargée, ses animations arrêtées puis posées à l'heure de chaque image
(`document.getAnimations()`), dessinées au double des pixels puis réduites ; un changement de l'intro passe dans la bande-annonce
au prochain montage. Tests : `tests/promo-cut.test.ts`.

**En HDR10** (Sam, 4 déc. : « remonte maintenant en HDR ») : `"hdr": true` dans `cut.json` (et `hdrPeak` [cd/m²], 812 par défaut,
celui des finals). Les morceaux HDR10 (les `film-hdr.mp4` des finals) restent en PQ BT.2020 10 bits (ProRes 422 HQ entre les étapes) ;
un morceau ou un carton SDR (les cartons de `promo-intro`, un noir) y est amené au blanc SDR, 203 cd/m², comme l'interface des finals,
par une LUT 3D (`sdrPqCube` : la courbe sRGB défaite, BT.709 → BT.2020, PQ ; ffmpeg n'a pas `zscale` ici). Fondus, vignette, bandes et
cartons agissent sur le signal PQ ; une transition `fadewhite` monte au pic de l'écran. Sortie HEVC Main 10, `hvc1`, métadonnées
HDR10 (`x265Hdr10Params`). Pour l'aperçu SDR, le même `cut.json` sur les `film-sdr-apercu.mp4`, sans `hdr`.

## 10. La vue aéroport filmée avec son interface, son son et sa radio (PV5, 4 déc. 2026)

Sam, 4 déc. 2026 : « fais aussi une vidéo de airport view (laisse les avions charger 2-3 minutes), garde les UI et le son et la radio
(FR) ». `tests/e2e/promo-airport.e2e.test.ts` (`PROMO_AIRPORT`, LFPG par défaut — un aéroport où il fait jour à l'heure du tournage) :

```sh
PROMO_HDR=1 PROMO_RES=720 PROMO_PIXEL_RATIO=2 PROMO_SCALE=1 PROMO_WAIT=1 PROMO_AIRPORT=LFPG E2E=1 \
  bun test --preload ./tests/e2e/lib/preload.ts tests/e2e/promo-airport.e2e.test.ts --timeout 99999999
# PROMO_AIRPORT_LOAD_S (150) le trafic laissé charger en temps réel · PROMO_AIRPORT_S (45) le film · PROMO_ATC auto|fr|en · PROMO_WEATHER (fair)
```

- **L'interface gardée** : `recordPromo({ ui: true })` ne pose ni `hide-ui` ni `film-clean`. En SDR la capture de la page la contient.
  En HDR10 l'image vient du canevas en plage étendue (`film.hdrFrame`) : chaque image, le directeur capture **l'interface seule** (la
  classe `film-ui-only` cache `#view`, `#overlay` et le HUD, la page transparente), la passe à `__bh.film.uiLayer(png)`, et
  `hdrFrame` la pose sur l'image au blanc SDR (203 cd/m²), après les canevas 2D. La première est gardée : `ui-layer-first.png`.
- **Le son** : les moteurs des avions entendus depuis la vue (`sound.trafficFrame`) sont enregistrés image par image comme tout le son
  du jeu (§5).
- **La radio** : `settings.atcRadio` — à un aérodrome français `auto` (en français avec les équipages français, en anglais avec les
  autres, comme à Roissy), ailleurs `fr`. Une ligne de la tour ne s'entend pas en temps réel dans un film image par image : elle est
  gardée avec son image (`FilmTape.voices`, `film.radio()`), puis dite après la capture par `tests/e2e/lib/radio-voices.ts`. La tour
  parle avec la voix Aura Agathe ; chaque équipage garde une voix pour tout le film (Aura Hector, les voix françaises du Mac : Thomas,
  Jacques, Eddy, Flo, Rocko ; en anglais des voix Aura). La clé Deepgram vient du `.env` ; sans elle, `say`. Chaque ligne passe par une
  bande radio (300–3 200 Hz, compression, un peu d'écrêtage, le souffle, la queue du squelch), puis se pose à son image. Un seul
  parle à la fois, et le son du jeu baisse sous la voix (compression par la radio). Sorties : `radio.json` (lignes, heure dite, voix)
  et `film-radio.wav`, mêlé au film.
- **Le temps du film** : le trafic suit l'horloge du film, qui prend du retard sur le mur (2–5 s par image). Le flux garde ce que ses
  images dessinent encore : `TrafficFeed.lag` allonge d'autant le délai des avions qui ne répondent plus et l'historique. Avant cela,
  un avion posé dans la réalité disparaissait du film 120 s après son dernier message. L'heure du bandeau de l'aéroport suit aussi
  l'horloge du film (`AirportUiDeps.clock`).

## 11. Les amarrages filmés en orbite : longs mouvements des vues du jeu (PV5, 4 déc. 2026)

Demande de Sam (4 déc.) : filmer les deux scènes d'amarrage automatique (l'ISS, l'Endurance en rotation) à vitesse réelle, sans warp,
avec la Terre en fond, les deux appareils au loin mais visibles, les approches, la petitesse des objets dans l'espace, l'action vue
des caméras d'amarrage, et « des longs mouvements de caméra hyper cinématiques ». Films : `promo-dock-iss`, `promo-dock-endurance`
([E2E-CATALOGUE.md](E2E-CATALOGUE.md)) ; outils communs dans `tests/e2e/lib/promo-docking.ts`.

- **En orbite, les vues du jeu, pas les yeux calculés.** Les plans calculés du réalisateur (`orbit`, `chase`, `track`…) passent par
  `__bh.film.eye`, en coordonnées terrestres : à 7,7 km/s, le film du Ranger les a vus à quelque 300 m de leur place (essai 7, cause
  non trouvée). Les amarrages n'utilisent donc que les vues du jeu, qui suivent elles-mêmes leurs appareils : le groupe (`group`),
  la vue extérieure (`own` `around`), les caméras de bord (`own` `dock` — l'écoutille du Ranger, le long de son axe d'amarrage —,
  `station` — la caméra du port de la cible, sur le Ranger) et la vue « tour » fixe dans l'espace (`subject` `view: "tower"`).
  Les caméras des flux de l'ISS (`free` : `__bh.spectate(true); __bh.issCamera("sen-docking")`) ont été essayées puis retirées :
  « SEN docking » ne cadre pas le Ranger à IDA-2 (la poutre de la station), et laissée allumée elle prenait le pas sur le plan de
  groupe suivant (sa monture tournée, dans la station). Le réalisateur l'éteint maintenant à chaque coupe (`UNLOOK`).
- **Les angles** : le groupe prend ses côtés sur les axes de son premier appareil (lacet 0 derrière, 90 à sa droite, 180 devant) ;
  **tangage négatif = au-dessus, regard vers le bas, la Terre en fond** (positif : par-dessous, les étoiles seules — essai t3). La vue
  `around` : lacet 0 derrière l'appareil, 180 devant son nez ; le Ranger s'amarre par son écoutille arrière, l'ISS est donc derrière
  lui (lacet ~180 : on la voit au-delà du Ranger).
- **Deux défauts du jeu trouvés par ces films, corrigés** : l'ISS (et le JWST) manquaient à toute image rendue sous le canevas — le
  suréchantillonnage temporel était affiché sans eux (5f8149ad) ; les tuyères RCS ne s'allumaient pas pendant l'amarrage — le pilote
  demande 0,1–2 % de poussée, sous le seuil de 3 % ; ce sont maintenant de brèves bouffées (`jets.ts`).
- **Les longs mouvements** : `group` (côté `yaw`/`pitch`, recul `zoom` en fois le cadrage du groupe, champ `fov`), `subject`
  (`yaw`, `pitch`, `zoom`) et `own` `around` (`yaw`, `pitch`, `dist` en mètres) prennent chacun une valeur fixe ou un couple
  `[départ, arrivée]`, glissé en courbe douce sur toute la durée du plan (`animate` les règle à chaque image). Exemples : un recul de
  `zoom: [1.15, 8]` sur 14 s révèle la paire minuscule au-dessus de la Terre ; `pitch: [4, 22]` avec `dist: [55, 40]` fait une grue
  derrière le Ranger.
- **Le groupe tourne avec son premier appareil** : ses côtés sont pris sur les axes du premier de `targets`. Autour de l'Endurance
  (3 tours par minute), il faut mettre le Ranger en premier (`["self", "endurance"]`), sinon la caméra tourne avec la roue.
- **Les cibles nommées par le jeu** (`iss`, `endurance`, un astre) sont gardées dans un groupe ; seuls les appareils d'un combat ou
  de la flotte (`cbt:`, `wing:`, `msl:`) sont vérifiés vivants.
- **Vitesse réelle** : `engageDock` règle le warp au pilote (`setWarpAuthority(false)`, `game.warp(1)`) ; l'autopilote peut seulement
  le plafonner. Chaque seconde, le film relève la phase, la distance des ports, la vitesse d'approche et le warp. Il échoue si le
  warp sort de ×1 ou si l'appareil rebondit. Les attentes (points d'arrêt de 30 s et 20 s, le milieu lent) sont jouées sans être
  filmées (`playUnfilmed`, un trentième de seconde par pas, à ×1).
- **La lumière** : `startLit` essaie les dates (toutes les 20 min) jusqu'à un Soleil à 25–60° au-dessus du Ranger et descendant
  quand il avance, pour avoir une lumière plus basse au moment de l'amarrage.
- **Le plan d'au-dessus du port** (5 déc., Sam : « attaché à l'ISS, qui regarde le gap entre la navette diminuer avec la Terre qui
  passe en dessous », un film à part à monter ensuite) : `promo-dock-iss-gap`. La caméra du port de la station (monture `station`)
  est placée au-dessus de l'amarrage par `__bh.film.stationOver(h, ahead)` : `h` mètres côté zénith, `ahead` mètres le long de l'axe
  du port, regard droit vers le nadir, l'axe d'amarrage en travers de l'image. Elle est fixe sur les axes de la station : l'ISS ne
  bouge pas dans l'image, le Ranger entre par un côté et la Terre défile dessous (à 7 km/s, 400 km plus bas). Réglages `GAP_H` (14),
  `GAP_AHEAD` (2,5), `GAP_FOV` (55), `GAP_FROM` (6 m : l'approche jouée hors champ jusque-là) ; couverture nuageuse à 1 (Sam). Planche
  `docs/progress/promo/pv5-amarrage-iss-dessus.jpg`.

## 12. Le ciel remarquable sur des paysages remarquables (PV5, 5 déc. 2026)

Demande de Sam (5 déc.), pour la bande-annonce : « l'éclipse totale de 2026, les aurores boréales, une vue magnifique de coucher de
soleil en accéléré, analemme, filet d'étoiles circumpolaires avec paysage. Que des plans magnifiques, de préférence avec des beaux
paysages remarquables. » Film : `promo-sky` ([E2E-CATALOGUE.md](E2E-CATALOGUE.md)), 104 s, sans appareil (l'Artemis caché, remis en
orbite basse au-dessus de chaque lieu à chaque saut d'horloge), des plans `path` sur trépied ou en glissé.

- **Les scènes** : l'éclipse du 12 août 2026 à Kirkjufell (l'ombre ×10, le dernier croissant et la couronne au téléobjectif ×2,
  la totalité en large +2 EV — contacts du calculateur du jeu à l'œil même) ; les aurores sur Hamnøy (Lofoten, Kp 7) en travelling
  le long du rivage, puis depuis l'espace (l'ovale sur le limbe à 400 km au-dessus du Manitoba, puis l'ovale entier en descendant de
  4 000 à 2 600 km) ; le coucher de soleil de l'Everest depuis le Kala Patthar ×350 ; l'analemme au-dessus des Mittens de Monument
  Valley ; le filet d'étoiles au-dessus du Cervin depuis le Lago Blu. Heures et visées tirées des éphémérides du jeu (`azAltAt`) ; la
  hauteur du Soleil vérifiée au départ de chaque plan contre le point subsolaire du jeu (±1°).
- **Sous-échantillonnage ×1 imposé** (Sam : « pour l'éclipse, régler le sub sampling à ×1 pour la voir en détail ») : en
  automatique, le Soleil et la couronne sortaient en pile de carrés et les aurores en blocs (essai t1). Le test l'impose quel que
  soit `PROMO_SUBSAMPLING`.
- **La multi-exposition du film** (`__bh.film.stack`, `D.stack`) : chaque image posée sur les précédentes en gardant le plus clair
  de chaque pixel, sur l'image finale (SDR : une toile `#film-stack` au-dessus de la vue, que la capture voit ; HDR10 : le maximum
  des codes PQ). Deux modes :
  - `"on"` : toute l'image s'empile — le filet d'étoiles (×900, 37,5 s de ciel par image, les traînées continues) ;
  - `"over"` : seuls les pixels saturés (≥ 97 % du blanc ; en HDR ≥ 97 % du pic du film, `hdrPeak` × 203 cd/m² — fixé à 1 000,
    un pic de 812 n'empilait rien : le premier final HDR10 sans analemme) s'empilent, et la pile est posée sur l'image du
    jour — l'analemme en accéléré (Sam : « fixer la vue, 24 images par seconde, une traînée qui bouge et à chaque fois l'image
    réelle de Monument Valley, avec l'ombre qui change » ; « pas besoin de rendre la vue deux fois ») : un jour par image à 15:30 UTC,
    l'exposition fixée sur la mesure du matin du solstice — le disque est alors le seul endroit saturé.
- **Pièges rencontrés** : la toile de la pile cachée par la règle `film-clean` du réalisateur et par celle du Studio (`body.studio`)
  — les deux l'exemptent maintenant ; l'exposition lue sans attendre la mesure gardait celle du plan d'avant (29,6 EV de l'heure
  bleue de l'Everest au lieu de 14,6 : la vallée blanche) — `D.exposed()` d'abord ; vu de 4 000 km, le limbe de jour au-delà du pôle
  fait baisser l'exposition et l'ovale disparaît (+2,5 EV) ; trente-six images non filmées avant chaque plan, sinon le relief de
  l'Everest sortait lisse aux premières images ; le Mont-Saint-Michel n'est pas modélisé (une bosse de quelques pixels à 1,2 km) :
  le filet d'étoiles est passé au Cervin, éclairé par la Lune dans le dos (+2 EV).
- **Mouvements** (Sam : « un peu de mouvement caméra pour rendre la scène plus spatiale ») : les plans des aurores glissent et
  tournent (`to`, `end` : cap, tangage, hauteur d'arrivée, adoucis).
- **Final et bande-annonce** (5 déc.) : final HDR10 `sky-final2`, 99,6 s, 1,26 s par image sur kerr-mini. Dans la bande-annonce
  (Sam : « oui »), un acte « LE VRAI CIEL — chaque éclipse, chaque aurore, à son heure » est placé entre la rentrée du Ranger et le
  système solaire. Il compte huit plans (Kirkjufell, couronne, Hamnøy, 400 km, 4 000 km, Everest, analemme, Cervin), soit 28,6 s de
  plus : 148,4 s en tout (`remote-results/trailer/cut-hdr10-ciel.json`, `cut-sdr-ciel.json`). Le plan large de la totalité en est
  écarté, parce qu'il se lit comme un ciel de jour. L'acte est muet, comme le reste de l'espace dans la bande-annonce : la caméra
  libre n'enregistre pas de son.
- **L'attente des données depuis l'orbite** : sans scène proche (au-dessus de 12 km), ni la couche lointaine ni les cellules ne sont
  dessinées, et `readiness` ne les attend plus ; il les cite dans ses `notes`. Avant ce correctif, les deux plans en orbite
  attendaient environ 3,7 s par image des cellules « hors borne » qui ne viennent jamais, soit 26 des 86 minutes du final.

## 13. Arc-en-ciel, coucher réfracté et mirages (7 décembre 2026)

`scripts/media/promo-earth-effects.e2e.test.ts`, recettes dans `tests/e2e/lib/promo-earth-effects.ts` :
**76 secondes**, six plans, caméra libre uniquement terrestre, aucun appareil visible.

| Plan | Durée | Recette réutilisée |
|---|---|---|
| Arc-en-ciel large sur le détroit de Gibraltar | 12 s | `sky-showcase` : Tarifa, 400 m MSL, Soleil à ~8,6° dans le dos ; pluie 0,7, couche haute et fragmentée (2 000–4 500 m, couverture 0,5), travelling de quelques dizaines de mètres |
| Couleurs sur le bord de l’averse | 10 s | seconde longitude du même secteur, visée décalée de 34° vers une branche de l’arc, champ de 36° |
| Rayons crépusculaires entre les cumulus | 12 s | `sky-showcase` et `sunset-sun-rays` : couche fragmentée de 1 500–3 200 m ; Soleil de 4° à 1,5°, glissé lent au-dessus du détroit |
| Le disque solaire réfracté | 14 s | `refraction-wgs84` et `mirage-sun` : au large de Biarritz, 30 m MSL, champ de 2°, Soleil de +0,2° à −0,65° ; modèle atmosphérique ordinaire |
| Soleil en oméga sur mer chaude | 14 s | `mirage-sun` / R6 : `settings.mirage = "warmSea"`, même œil à 30 m et même champ, Soleil de −0,39° à −0,56° dans la zone du repli |
| Soleil étagé dans une inversion | 14 s | `mirage-tables` / R6 : `settings.mirage = "inversion"`, œil et champ constants, Soleil de −0,29° à −0,5° |

Les heures sont résolues par les éphémérides du jeu, dans une fenêtre de coucher bornée ; une fenêtre qui ne croise pas
l’élévation demandée échoue. Le warp donne chaque intervalle solaire complet même si `PROMO_S` raccourcit le film.
Aucun pré-roll ne consomme le début du phénomène. Les gros plans restent fixes pour conserver la table de mirage du
même œil et permettre de lire les déformations du disque. Leur exposition est mesurée puis tenue à −1,5 EV de la mesure,
avec bloom coupé. Le sous-échantillonnage du ciel est imposé à ×1, les reflets d’objectif et le flou de mouvement coupés ;
les autres réglages `PROMO_*` sont ceux de `promo-earth`.

La météo est **composée pour le film**, pas téléchargée comme une observation : une `WeatherState` de source `preset`
est injectée par la même entrée `weatherReal` que `sky-showcase`. Cette source évite une grille de prévision qui changerait
la couche voulue. Une image de coupure par temps clair précède son installation pour éviter le fondu de météo de 20 s.
Le shader garde ses vrais masques de pluie et ses vraies ombres : aucun `TUNE_GSKIP` ne force l’arc-en-ciel partout.

Les mirages sont les **profils illustratifs** déjà proposés par les réglages du jeu, avec dispersion par couleur.
Le film attend leur publication (`mirageNow`) au profil **et à la hauteur MSL de l’œil**, puis contrôle les tables,
le raster, la météo, la réfraction, les erreurs JS/GPU et la stabilité des réglages. Le code étudié dessine ici les
**mirages du Soleil** ; les mirages du terrain restent un chantier distinct (R6, suite). L’ondulation thermique générale
de l’air n’est pas ajoutée : `heatHaze` appartient actuellement à l’échappement des jets.

```bash
PROMO_WAIT=1 bun run e2e promo-earth-effects
PROMO_S=12 PROMO_WAIT=1 bun run e2e promo-earth-effects # aperçu des six phénomènes, intervalles solaires conservés
PROMO_HDR=1 PROMO_PIXEL_RATIO=2 PROMO_SCALE=1 PROMO_WAIT=1 bun run e2e --remote promo-earth-effects
```

Sortie : `remote-results/promo-earth-effects/`, `film.mp4` ou `film-hdr.mp4`, `cuts.json`, `effects.json`
(plans, dates, warp, profils et télémétrie), et 18 images nommées par effet, aux 10/50/90 % de chaque plan.
Les délais de données abandonnés sont rapportés comme dans `promo-earth`. **Un film réussi prouve la préparation
et la capture ; il ne prouve pas à lui seul que l’arc-en-ciel est visible ou que la silhouette est belle.**
Il faut examiner les images à pleine définition et les mouvements à la cadence du film.

**Correction de l’attente (7 décembre, 13:42 UTC)** : le run `20261207-142905-dash-142905` a échoué avant l’image 0,
après 60 s sur le prédicat global des tables. Les constructeurs CPU avancent par tranches dans `writeParams` ; une scène
figée/convergée peut ne plus le rappeler. La préparation demande désormais `touch()` et un lot de huit images `converge(8)`,
sans pas de simulation ni image capturée, jusqu’à publication. Le plafond reste **60 s**. Chaque condition et les positions
des constructeurs sont journalisées, le dernier état gardé dans `<effet>-air-wait.json`, et une erreur les détaille.
`earthEffectAirReady` refuse aussi les tables désactivées et celles d’un autre profil ou d’une autre hauteur (témoins unitaires).

**Aperçu HDR10 réussi sur kerr-mini** : run `20261207-143734-effects-air-check`, 3 s / 72 images, les six plans et leurs
18 captures, aucun écart de réglage, aucune erreur JS/GPU. Diagnostic : transmittance prête, réfraction encore à 974/4 096
entrées du limbe au premier relevé ; ensuite publiée à `10133` / `15.0` / `0.50`, compteur de film toujours à 0.
Profils `warmSea@30.0` et `inversion@30.0` publiés. **PROMO_WAIT=0** pour cet aperçu : plusieurs données du décor étaient
encore manquantes ; ce n’est ni le final de 76 s ni une validation finale de qualité. Les arcs sont partiels sur les images
examinées et les expositions des mirages restent à juger au rythme normal. L’avertissement de `git pull` du clone distant
n’a pas empêché l’envoi par rsync ni l’exécution du code courant ; aucun stash ni changement du clone distant effectué.

## 14. « ATLANTIS », le documentaire de la navette (27 décembre 2026)

**Publié le 31 décembre 2026** sur la chaîne YouTube de Sam : <https://youtu.be/tmUTJ6R5eKQ> (deuxième version, 4 min 07, HDR10). Déclarations : pas pour enfants, voix faite par une IA.

`scripts/media/promo-shuttle.e2e.test.ts` (outil média) filme six chapitres, chacun dans son dossier ; `this-is-earth-montage.ts --film atlantis`
les monte (31 plans, titres, légendes, musique, radio, cartons, générique) ; `montage-sound.ts` fait la bande-son. Les caméras sont celles du jeu
(lancement, rendez-vous, sièges, vue de dehors) et ses autopilotes volent en temps réel. Entre deux plans, le vol continue sans être filmé.

| Chapitre (`PROMO_SHUTTLE=`) | Ce qu'on y voit |
|---|---|
| `pas` | le pas 39A à l'aube, le poste, l'allumage, le décollage, la plage, Mach 1 |
| `montee` | les boosters, l'horizon courbe, l'extinction, le réservoir |
| `hubble` | le bras prend Hubble et le pose dans la soute |
| `iss` | le retournement, le contact, la station |
| `rentree` | le plasma, le plané |
| `piste` | l'approche, le toucher, le parachute, le poste qui s'éteint |

```sh
# un essai (720p, échelle 0,5), puis le vrai rendu, sur kerr-mini
bun scripts/remote.ts run --detach --name atl-pas -- E2E=1 PROMO_SHUTTLE=pas PROMO_HDR=1 \
  bun test --preload ./tests/e2e/lib/preload.ts scripts/media/promo-shuttle.e2e.test.ts --timeout 7200000
#   … le même avec PROMO_RES=1080 PROMO_SCALE=1
# le montage : la clé des voix d'abord (.env, DEEPGRAM_API_KEY ; sans elle, les voix du Mac), la musique rendue par render-music.ts
bun scripts/media/this-is-earth-montage.ts --film atlantis --music <musique> --out <sortie> <dossier>…
```

- **`PROMO_SHOTS=pas-5,pas-6`** : certains plans seulement, sous leur propre nom ; le temps des autres se joue sans être filmé. Au montage, un plan est pris
  dans le **premier** dossier qui le contient : mettre le dossier du plan refait avant l'ancien.
- **L'allumage et le décollage se filment sept minutes plus tard** que les plans du pas quand ils sont demandés seuls (`pas-5` à `pas-8`) : au premier rayon
  la pile est rouge vif, quelques minutes après elle est dorée.
- **L'exposition suit l'horloge du film** (`tests/e2e/lib/film-exposure.ts`, pour tous les films promo) : elle glisse d'image en image vers la mesure, et chaque coupe,
  celles des caméras du jeu comprises (`camera.cineCam`), trouve la sienne avant de garder sa première image. **`steady: true`** sur un acte la verrouille là où la
  coupe l'a trouvée : les feux de piste qui défilent, un corps blanc qui tourne au soleil.
- **Les images isolées mal dessinées** (une ou deux, un ciel resté sur la vue d'avant) sont trouvées par `scripts/media/film-mend.ts` et remplacées par leur
  voisine au montage (`mend: true` sur le film). `bun scripts/media/film-mend.ts <film.mp4>…` en donne la liste : le lancer sur chaque rendu.
- **`head`, `odd` dans la liste des plans** (`ATLANTIS_CUT`) : les secondes coupées au début d'un plan, et ses images à remplacer que le détecteur ne voit pas (un
  petit objet qui clignote, de fines rayures). Elles sont propres à un rendu : les revoir quand un plan est refilmé.
- **`bun scripts/media/film-jumps.ts <dossier d'un chapitre>…`** (28 déc. 2026) : chaque plan lu image par image — sa lumière au début et à la fin, et toute image
  qui change bien plus que ses voisines : un changement de caméra du réalisateur du jeu au milieu d'un plan, une caméra qui saute, une lumière qui bat, un début
  encore flou. Regarder ce qu'il liste : une coupe voulue et un défaut s'y lisent pareil. À passer sur chaque rendu, avec `film-mend.ts`.
- **`TIE_ONLY=none`** : les cartons et la bande-son seuls, en moins d'une minute, pour vérifier le son sans encoder l'image.

Pièges vus :

- **Relire à une image par seconde ne suffit pas** : la chute de lumière de l'arrondi (8 images) et cinq images à moitié dessinées avaient passé une relecture
  complète. Passer `film-mend.ts`, puis regarder chaque coupe image par image.
- **L'exposition avançait par marches** : le jeu la fait glisser sur l'horloge de la page, et une image de film prend 0,5 à 2 s. Il croyait la vue immobile, tenait
  l'exposition jusqu'à un cran d'écart, puis sautait d'un coup. Les films rendus avant le 27 décembre l'ont.
- **Le ciel à moitié dessiné, la vue d'avant dans l'image : corrigés le 27 décembre** après le rendu du film. Deux causes : les rayons du ciel qui tombaient sur la ligne
  d'horizon y prenaient la couleur du sol, et une image changée en cours de route gardait la profondeur de la vue d'avant ([HORIZON-FLICKER](progress/HORIZON-FLICKER.md)).
  Vérifié au nouveau rendu du 28 décembre : `film-mend.ts` n'a plus rien trouvé (sauf une image de tête, coupée au montage), et `odd` est vide.
- **Le Soleil clignotait** dans la soute avant l'amarrage : absent de 18 images de 144, nommées au montage (`odd`). Corrigé le 27 décembre : il a son propre dessin en orbite
  et sur les autres mondes aussi.
- **Le son s'arrêtait avec la dernière phrase de la radio** : le compresseur de ffmpeg finit avec sa plus courte entrée. Le premier montage perdait ainsi ses
  25 dernières secondes. Corrigé dans `layRadio` (`tests/e2e/lib/radio-voices.ts`), avec son test. Un film à radio monté avant le 27 décembre peut
  avoir ce défaut : comparer la durée du son à celle de l'image.
- **À l'échelle 0,5, les étincelles sous les tuyères étaient blanches et sans halo** : corrigé le 27 décembre, elles sont orange à toute échelle.

**La deuxième version (28 décembre 2026)**, avec le jeu du jour : les 31 plans rendus de nouveau, l'ordre, les titres, la musique et la radio gardés. La relecture
image par image a trouvé cinq défauts que la première version avait déjà, trois dans le jeu et deux dans le film :

- dans le jeu : la route de service qui brillait le long de la piste la nuit, la lueur du plasma qui battait dans le poste, la caméra de l'hélicoptère qui sautait
  autour de la navette à T + 17,8 s (journal du 28 décembre) ;
- dans le film : `montee-2` coupé en deux par le réalisateur du jeu (filmé maintenant de T + 290 à 297 s, une seule caméra), `rentree-3` à l'aube brûlée (vue
  maintenant du côté de l'aube, qui éclaire la navette) ;
- et mieux posés : `iss-2` montre le bouclier au soleil, `pas-6` garde le lever de soleil 1,5 s de plus, chaque plan perd ses trois premières images (`head`).

## 15. « SOHO — Trente et un ans face au Soleil », le documentaire de la sonde (29 décembre 2026)

**En ligne le 31 décembre 2026** sur la chaîne YouTube de Sam, version complète : <https://youtu.be/lowC3jo8foA> (HDR ; lien ouvert et vérifié à 05:42, heure de Paris). Déclarations : pas pour enfants, voix faite par une IA.

Demande de Sam : « le film documentaire parfait sur SOHO, toute l'histoire », tourné sur le Mac mini, dit en français. Un film raconté par une voix, fait d'une
quinzaine de minutes de plans du jeu et des images prises par SOHO elle-même.

| Fichier | Son rôle |
|---|---|
| [soho-film.ts](../scripts/media/soho-film.ts) | **la seule source du film** : chapitres, plans, dates, caméras, lumière, images de SOHO, mots dits et légendes |
| [soho-film-page.ts](../scripts/media/soho-film-page.ts) | ce que la page du jeu reçoit pour filmer : la caméra de la visite, les images de SOHO posées sur son Soleil, l'exposition tenue |
| [promo-soho.e2e.test.ts](../scripts/media/promo-soho.e2e.test.ts) | le tournage, un dossier par chapitre |
| [soho-film-images.ts](../scripts/media/soho-film-images.ts) | les images de SOHO (Helioviewer), gardées dans `~/Documents/DEV/soho-data/film/img` |
| [soho-film-voice.ts](../scripts/media/soho-film-voice.ts) | la voix : chaque phrase dite, réécrite par un second service et comparée à son texte |
| [soho-film-sound.ts](../scripts/media/soho-film-sound.ts) | la musique, le lancement, le compte à rebours, et cinq sons calculés d'après des chiffres réels |
| [soho-film-cut.ts](../scripts/media/soho-film-cut.ts) | le montage : passages, titres, légendes, cartons, sous-titres, versions HDR10 et SDR |

```sh
bun scripts/media/soho-film-images.ts                      # une fois ; puis copier img/ sur kerr-mini (~/kerr-lab/soho-film/img)
bun scripts/media/soho-film-voice.ts                       # la voix d'abord : la durée d'un plan suit ses mots (soho-film-takes.json)
# un essai : trois images par plan ; puis le vrai rendu
bun scripts/remote.ts run --detach --name soho-perdue -- E2E=1 PROMO_SOHO=perdue PROMO_SOHO_STILLS=0.06,0.5,0.94 \
  bun test --preload ./tests/e2e/lib/preload.ts scripts/media/promo-soho.e2e.test.ts --timeout 7200000
bun scripts/remote.ts run --detach --name soho-perdue -- E2E=1 PROMO_SOHO=perdue PROMO_HDR=1 PROMO_WAIT=1 PROMO_RES=1080 PROMO_SCALE=1 \
  PROMO_SUBSAMPLING=1 bun test --preload ./tests/e2e/lib/preload.ts scripts/media/promo-soho.e2e.test.ts --timeout 7200000
# le montage (--draft : 720p, les plans absents sautés ; --sound : le son seul)
bun scripts/media/soho-film-cut.ts --out <sortie> <dossier de chapitre>…
```

- **`PROMO_SOHO`** : des chapitres, ou `terre` (les plans du sol, de tous les chapitres) et `ranger` (la visite en Ranger). **`PROMO_SHOTS`** : certains
  plans seulement. Au montage, un plan est pris dans le **premier** dossier qui le contient.
- **La Terre et le Ranger se filment à part** : ils ont la caméra et le chargement du jeu, pas ceux de la visite.
- **La lumière de chaque plan est tenue** (`lock`, en EV) : un corps doré qui tourne devant un ciel noir ferait battre l'exposition mesurée. Plus la valeur est
  haute, plus l'image est claire.
- **Le fond étoilé derrière la sonde est éclairci** (`bgIntensity`) : une vraie photo d'un objet au soleil n'aurait pas d'étoiles. Le générique le dit.
- **Deux versions du même tournage** (Sam, 29 déc.) : le film de 15 minutes, et une version courte ([soho-film-short.ts](../scripts/media/soho-film-short.ts) :
  des parties de plans, un texte à elle), montée par le même script avec `--short`.
- **La voix** est Gemini 3.8 Flash TTS (« Algieba »), sans consigne de ton : ce modèle lit la consigne à voix haute. Pour une phrase plus lente, `--slow` la fait
  précéder de « lentement », coupé ensuite. Une demande à la fois : chaque demande en cours réserve plus d'un dollar du compte OpenRouter, que TARS utilise aussi en ligne.
- **Un film HDR10 se tourne presque trois fois plus vite qu'avant** (1,28 → 0,46 s par image en 1080p, kerr-mini, plan du prologue avec son interface). Le journal
  dit où part le temps de chaque image (`drawn, captured, ui, hdr, sent, coded`). L'image HDR est envoyée d'un bloc par un worker à part, et le passage en
  PQ lit une table au lieu de calculer 12 millions de puissances.
- **Le montage se fait sur kerr-mini**, où sont les plans tournés : `bun scripts/remote.ts run --detach --cpu --name soho-montage -- zsh
  scripts/media/soho-film-montage.sh "--short --sdr" "--sdr" "--short --hdr" "--hdr"`, un montage à la fois (deux ensemble réécrivent les mêmes tables de
  couleur). Les titres sont dessinés sur l'autre Mac (`--cards`, puis `cards/` copié) : le mini n'a pas ImageMagick. Un plan déjà monté est repris tel quel.
- **La version SDR est tirée du HDR10** par une table de couleur, les hautes lumières courbées vers le blanc. `lift`, par plan, ouvre les ombres des deux versions.
- **Les onze premières images d'un plan sont coupées** (`HEAD`) : la première est celle du plan d'avant, puis la lumière se cale par à-coups.
- **Les clignements d'une image** : `film-mend.ts` voit les plus nets, corrigés d'office. Les autres se notent dans `odd.json`, dans le dossier du chapitre
  (numéros à partir de 0) ; `soho-film-cut.ts --where <images>` dit de quel dossier et de quelle image du tournage vient une image du film.
- Le résultat : 15 min 19 et 3 min 56, [une image toutes les 15 s](progress/soho/film-planche-2026-12-29.jpg). Les films ne sont pas commités.

## 16. « KERR — Le bord de mer », hélicoptères, plages et vagues (30 décembre 2026)

Demande de Sam : « un film promo AAA+ hélicoptère et bord de mer, plages et vagues, bateau, avec des vues supers, des cinématiques, mouvements de caméra, les plus belles
plages, le vol doux des hélicoptères, les nuages, les rayons crépusculaires », puis « un plan vu sous l'eau qui sort de l'eau ». Une journée, de l'aube à l'heure bleue, sans
voix, coupée sur les mesures de deux thèmes du jeu. La mer est celle de la branche `feat/mer-aaa` ([PLAN-MER-PROCHE-AAA](PLAN-MER-PROCHE-AAA.md)).

| Fichier | Son rôle |
|---|---|
| [mer-film.ts](../scripts/media/mer-film.ts) | **la seule source du film** : `TAKES` (lieu, Soleil, ciel, houle, appareil, navires, caméra) et `EDIT` (l'ordre, les mesures, les légendes) |
| [promo-mer.e2e.test.ts](../scripts/media/promo-mer.e2e.test.ts) | le tournage, image par image |
| [mer-film-cut.ts](../scripts/media/mer-film-cut.ts) | le montage : passages, titres, musique, son, versions HDR10 et SDR |
| [film-lut.ts](../scripts/media/film-lut.ts) | les tables de couleur du montage (SDR tiré du HDR10), communes avec SOHO |

```sh
# un repérage : 720p, la caméra jouée sur une part du plan (PROMO_MER_SPAN), stills/ = première, milieu et dernière image de chaque plan
bun scripts/remote.ts run --detach --name mer-reperage -- E2E=1 PROMO_MER=raz,fin PROMO_MER_SPAN=0.12 PROMO_RES=720 PROMO_SCALE=0.75 \
  PROMO_SUBSAMPLING=1 PROMO_FPS=24 bun test --preload ./tests/e2e/lib/preload.ts scripts/media/promo-mer.e2e.test.ts --timeout 7200000
# le tournage
bun scripts/remote.ts run --detach --name mer-prise -- E2E=1 PROMO_HDR=1 PROMO_RES=1080 PROMO_SCALE=1 PROMO_SHADING=every PROMO_SUBSAMPLING=1 \
  PROMO_FPS=24 bun test --preload ./tests/e2e/lib/preload.ts scripts/media/promo-mer.e2e.test.ts --timeout 14400000
# les titres ici (ImageMagick), puis le montage
bun scripts/media/mer-film-cut.ts --out <sortie> --cards
bun scripts/media/mer-film-cut.ts --out <sortie> --cards-made <reprises> <dossiers du tournage>
```

- **Tout se dit depuis le rivage** : le test trouve le bord de l'eau le plus proche du lieu et le côté du large (la côte que lit le jeu), puis chaque place est « mètres vers le
  large, mètres le long du rivage, mètres au-dessus de la mer ». Le Soleil se demande par sa hauteur : l'heure en découle, et son azimut place la caméra à contre-jour.
- **L'hélicoptère vole** : posé en l'air derrière sa marque, tenu par son autopilote, joué quelques secondes sans filmer. Rien n'est sur des rails.
- **Pendant une préparation, le film tient la boucle du jeu** : sans image demandée, ni tuiles, ni côte, ni eau n'arrivent. `pump` en dessine, sur l'horloge du mur : celle du film
  est arrêtée, et la mer proche relit son relief quelques secondes après la dernière fois.
- **Un chemin de caméra peut passer sous l'eau** (`pathAt`, director.ts) : une hauteur sous 1 m était relevée à 1 m par l'échelle logarithmique des grandes descentes.
- **Le trafic se dessine autour de l'appareil piloté** : un plan de voiliers sans appareil les laissait absents. Un hélicoptère en stationnaire derrière la caméra suffit.
- **À éviter** : le ferry et le voilier vus à moins de 60 m (des boîtes) ; la couche de nuages 3 à contre-jour (éclats blancs) ; `PROMO_MER_TRY=wx3Cover:0/…` essaie des réglages
  l'un après l'autre sur la dernière vue d'un plan.
- **Ce que la relecture des prises a trouvé**, et qu'un repérage de trois images n'avait pas montré : la cabine effacée par la mer proche (`b66815775`), le reflet des voiliers à l'envers
  sur le fond (`695581b0a`), une colonne noire sur l'eau devant Nice (`ea17c7eef`), des bandes d'écume coupées net vues à la verticale (petite houle à la place). **Relire une image par
  seconde de chaque prise avant de monter.**
- **Sous l'eau** : le fond dépend du relief arrivé (Porquerolles, à 166 m du bord : 2,35 m, puis 11,7 m) ; Pampelonne tient son sable pendant toute la prise.
- **Le son est celui du jeu** (vagues, déferlantes, hélicoptère, `film.wav`), chaque plan ramené à son niveau, la note du rotor arrière (3,6 kHz) baissée de 16 dB, sous la musique ; −16 LUFS.

**Avis de Sam (30 décembre 2026)** : « c'est bien ». Rien à refaire.

**Publié le 31 décembre 2026** sur la chaîne YouTube de Sam : <https://youtu.be/SZioTOzZ12o>.

## 17. Le Golden Gate au lever du Soleil : commencé, arrêté (31 décembre 2026)

Sam, le 31 décembre 2026 : « on ne refait pas le film. on laisse ça pour une autre fois ». Rien n'est effacé. Le script et ses cadrages (`scripts/media/golden-gate.ts`) sont sur la branche locale `film/golden-gate` ; le dernier, `k`, évite la couture de la mer, le trait de l'horizon et les arbres flottants.
**À essayer la prochaine fois** : depuis les hauteurs de Marin (Battery Spencer), un soir de juin, le Soleil bas derrière la caméra, San Francisco derrière le pont. Pas encore essayé.
