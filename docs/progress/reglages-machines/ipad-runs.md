# Registre des essais sur l'iPad

Tenu par `bun scripts/ipad-runs.ts --write` à partir des runs rapatriés de kerr-mini (`remote-results/<id>/meta.json` et `log`) ;
les notes à la main par run dans [ipad-runs-notes.json](ipad-runs-notes.json), les données dans [ipad-runs.jsonl](ipad-runs.jsonl).
Demande de Sam (10 déc. 2026) : voir si on avance, combien d'essais se passent mal, ne pas tourner en rond. Ne pas éditer à la main :
relancer le script (les runs non rapatriés n'y sont pas).

**152 runs** sur l'iPad (18 e2e, 134 diagnostics `ipad.ts`), du 2026-12-09 01:38 au 2026-12-10 00:12 UTC.

## Issues par test

| test | réussi | tenu (diag) | GPU perdu | mémoire pas revenue | échec | annulé | en cours | total |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| ipad.ts diag game:artemis |  | 80 | 24 |  | 22 |  |  | 126 |
| a320-klax-landing |  |  | 13 | 1 | 2 | 1 |  | 17 |
| ipad.ts leftover game:artemis |  | 4 |  |  |  | 1 |  | 5 |
| ipad.ts adapters |  | 3 |  |  |  |  |  | 3 |
| smoke | 1 |  |  |  |  |  |  | 1 |

## Les e2e, un par ligne

Étape : la plus avancée atteinte. Mémoire : la disponible estimée au départ (≈ 1,1 Gio au-dessus de ce que compte jetsam). Page et
GPU : les pics relevés (Mio). Plus bas : la hauteur la plus basse d'un vol (m).

| # | départ (UTC) | test | commit | mémoire au départ | étape | issue | plus bas | page | GPU | note / cause |
|---:|---|---|---|---:|---|---|---:|---:|---:|---|
| 1 | 2026-12-09 13:14 | smoke | `86460654f` | — | — | **réussi** | — | — | — | premier e2e sur l'iPad (pilote WebDriver + pont Web Inspector) |
| 2 | 2026-12-09 14:47 | a320-klax-landing | `98a99ccf1` | — | 5/5 · the approach and the landing, real time | **échec** | 828 | — | — | 1er KLAX, vue extérieure : la page rechargée en vol (« __bh » introuvable) |
| 3 | 2026-12-09 14:52 | a320-klax-landing | `cdf43d0d7` | — | 5/5 · the approach and the landing, real time | **GPU perdu** | 868 | — | — | KLAX vue extérieure : page rechargée en vol |
| 4 | 2026-12-09 16:44 | a320-klax-landing | `7aa60df59` | — | 5/5 · the approach and the landing, real time | **échec** | 2 | — | — | KLAX vue extérieure : descendu à 2 m, échec d'une assertion (le relief arrivé sous l'avion pendant l'arrondi) |
| 5 | 2026-12-09 21:56 | a320-klax-landing | `ac77f67a3` | — | 3/3 · held until the data and the kernels are in | **GPU perdu** | — | — | — | vue cockpit ; domaine Network du pont actif : tué pendant l'attente des données |
| 6 | 2026-12-09 22:02 | a320-klax-landing | `7daefb1f7` | — | 5/5 · the approach and the landing, real time | **GPU perdu** | 888 | — | — | Network coupé : attente passée, tué pendant la capture de la page (snapshotRect 3180×2384) |
| 7 | 2026-12-09 22:08 | a320-klax-landing | `33b87a9dd` | — | 5/5 · the approach and the landing, real time | **GPU perdu** | 888 | — | — | captures par exportRGBA : tué au début du vol, WebGPU 1 310 Mio (atlas des écrans 85 Mio) |
| 8 | 2026-12-09 22:17 | a320-klax-landing | `f373dd469` | — | 5/5 · the approach and the landing, real time | **GPU perdu** | 888 | — | — | lightCockpitScreens ; le cube de la Terre arrivé en JPEG rgba8 (128 Mio) : tué à la capture « prêt » |
| 9 | 2026-12-09 22:24 | a320-klax-landing | `ece9aa118` | — | 5/5 · the approach and the landing, real time | **GPU perdu** | 2 | — | — | face KTX2 redemandée : l'approche entière volée (LOC/G/S, LAND, FLARE jusqu'à 2 m), tué au toucher |
| 10 | 2026-12-09 22:39 | a320-klax-landing | `2f82a2589` | — | 3/3 · held until the data and the kernels are in | **annulé** | — | — | — | perdu pendant l'attente des données (journal système non suivi) ; annulé |
| 11 | 2026-12-09 22:48 | a320-klax-landing | `6dce7ad2e` | — | 5/5 · the approach and the landing, real time | **GPU perdu** | 797 | — | — | perdu 73 s dans l'approche : l'attente de lightSceneryOnce repartait à chaque recentrage (corrigé a9d2462d7) |
| 12 | 2026-12-09 23:04 | a320-klax-landing | `33bb21b97` | 3756 | 4/4 · AP1 engaged, the ILS asked | **GPU perdu** | — | — | — | départ 3,76 Gio : tué 1,5 s après l'attente des données, l'avion encore gelé |
| 13 | 2026-12-09 23:16 | a320-klax-landing | `6eede2777` | 3378 | 2/2 · placed east of KLAX, frozen | **GPU perdu** | — | 2567 | 377 | mémoire suivie ; départ 3,38 Gio : processus GPU 377 Mio puis plantage sans ligne jetsam |
| 14 | 2026-12-09 23:29 | a320-klax-landing | `e569b7f0b` | 4097 | 3/3 · held until the data and the kernels are in | **GPU perdu** | — | 2731 | 415 | départ 4,10 Gio : jetsam à t = 184 s pendant l'attente, page 2,69 Gio — la page est la charge |
| 15 | 2026-12-09 23:47 | a320-klax-landing | `f341bfe9a` | 3508 | 3/3 · held until the data and the kernels are in | **GPU perdu** | — | 2724 | 409 | lightEarthMaps (≈ −90 Mio de page) : même perte à t ≈ 190 s pendant l'attente |
| 16 | 2026-12-09 23:57 | a320-klax-landing | `dcf9b09e0` | 4731 | 5/5 · the approach and the landing, real time | **GPU perdu** | — | 2859 | 401 | départ 4,73 Gio : attente passée ; la scène complète monte la page 2,50 → 2,75 Gio, tué au début de l'approche |
| 17 | 2026-12-10 00:04 | a320-klax-landing | `e36756299` | 3236 | 2/2 · placed east of KLAX, frozen | **GPU perdu** | — | 2085 | 271 | lightSceneryWorker ; départ 3,24 Gio (le jeu rechargé du run 12 laissé dans Safari) : tué à 59 s, non probant |
| 18 | 2026-12-10 00:12 | a320-klax-landing | `0e2c02b90` | 3251 | — | **mémoire pas revenue** | — | — | — | lightSceneryWorker ; non lancé : la mémoire restée à 3,25 Gio en 8 min, aucune app ouverte — mémoire « wired » 1 426 Mio (~990 avant les pertes), mediaanalysisd 196 Mio |
