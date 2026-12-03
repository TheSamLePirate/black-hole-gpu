# VIDEOS-PROMO — filmer le jeu : les films promo et n'importe quel e2e

> **Guide (3 déc. 2026, PLAN-VIDEOS-PROMO PV6).** Le code fait foi : `tests/e2e/lib/promo-settings.ts` (les réglages),
> `tests/e2e/lib/director.ts` (`recordPromo`, le film image par image), `tests/e2e/lib/page-film.ts` (le film temps réel de n'importe
> quel e2e), `src/hdr10.ts` (la sortie HDR10), `scripts/dashboard/promo.ts` et la page « Promo films » du tableau de bord.
> Demande de Sam (3 déc. 2026) : « fiabilisons et améliorons l'outil e2e création vidéo promo : s'assurer qu'on peut l'utiliser avec
> différents réglages de rendu […] lançable depuis le dashboard e2e (avec toutes les options) » ; « l'outil doit permettre de prendre
> n'importe quel e2e et d'en faire une vidéo ».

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
| `PROMO_S` | 1–120 | celui du film | la durée filmée (films promo) |
| `PROMO_WAIT` / `PROMO_FULL` | 0, 1 | 0 | attendre toutes les données de la scène / 1080p à l'échelle 1 |

Un film temps réel n'applique que les réglages donnés : les autres restent ceux du jeu ou du test.

## 3. Ce que chaque réglage garantit (film promo)

- **Appliqués avant la compilation du traceur, tenus jusqu'au bout.** Le réalisateur relit chaque seconde les réglages, la taille de
  la toile, l'échelle vivante et le HDR ; un écart est noté dans `cuts.json › render.drift` (les films promo l'exigent vide).
- **`PROMO_FPS=game`** : au premier plan posé (les données là), 48 images enchaînées sur 2 s mesurent la cadence du jeu à ces
  réglages (bornée 5–60) ; le film est ensuite tourné, pas à pas, à cette cadence. Le mouvement est celui du jeu à cette cadence,
  sans à-coups (le pas est régulier). Le chiffre est dans `cuts.json › render.measured`.
- **HDR10** : chaque image est relue en flottant (`__bh.film.hdrFrame`, `renderer.exportHDR` : l'image affichée en `rgba16float`,
  avant l'écran), l'interface composée au blanc SDR (203 cd/m², BT.2408), convertie BT.709 → BT.2020, encodée PQ (ST 2084), 10 bits,
  `libx265`, étiquette `hvc1` ; métadonnées d'affichage maître et MaxCLL bornées par `settings.hdrPeak` × 203. Un aperçu SDR
  (`film-sdr-apercu.mp4`) est fait des PNG.

## 4. Lancer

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
