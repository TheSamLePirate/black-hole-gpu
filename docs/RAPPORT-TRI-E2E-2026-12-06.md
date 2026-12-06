# Rapport de tri des E2E — 693 fichiers (`tests/e2e/`)

**Date :** 2026-12-06 · **Total analysé :** 693 fichiers E2E

> **Aucune suppression n'a été effectuée.** Ce rapport prépare la validation de Sam avant tout déplacement ou nettoyage.

## 1. Synthèse par classe

| Classe | Nombre | % | Action proposée |
|---|---:|---:|---|
| `gate` (socle CI rapide) | 10 | 1.4 % | **Conserver & verrouiller** dans `tests/e2e/` |
| `journey` (parcours joueur / cours) | 11 | 1.6 % | **Conserver** (validation de jalon) |
| `functional` (régressions ciblées) | 526 | 75.9 % | **Conserver** (puis fusionner les doublons) |
| `probe-perf` (benchs, A/B, sondes) | 47 | 6.8 % | **Déplacer** vers `tests/e2e/probes/` |
| `tool-media` (films promo, captures) | 38 | 5.5 % | **Déplacer** vers `scripts/media/` |
| `candidate-archive` (0 assertion / skip / jalon temporaire) | 61 | 8.8 % | **Revue → archiver ou supprimer** |

### Indicateurs de qualité diagnostique
- Fichiers avec **0 `expect()`** : **52** (outils/scripts déguisés en tests)
- Fichiers **100 % `test.skip`** : **0**
- Fichiers sans en-tête `Done when:` : **280**

## 2. Outils vidéo / promo / capture → `scripts/media/` (38)

| Fichier | `expect()` | Tests | Motif |
|---|---:|---:|---|
| `tests/e2e/a320-cine.e2e.test.ts` | 4 | 2 | media/film/capture tool name |
| `tests/e2e/airport-film.e2e.test.ts` | 1 | 3 | media/film/capture tool name |
| `tests/e2e/crew-demo-space.e2e.test.ts` | 2 | 3 | media/film/capture tool name |
| `tests/e2e/gibraltar-shots.e2e.test.ts` | 6 | 4 | media/film/capture tool name |
| `tests/e2e/net-shotdown.e2e.test.ts` | 28 | 5 | media/film/capture tool name |
| `tests/e2e/photo-video.e2e.test.ts` | 10 | 4 | media/film/capture tool name |
| `tests/e2e/promo-airliner.e2e.test.ts` | 15 | 1 | uses recordPromo/pageFilm; media/film/capture tool name |
| `tests/e2e/promo-airport.e2e.test.ts` | 8 | 1 | uses recordPromo/pageFilm; media/film/capture tool name |
| `tests/e2e/promo-bridges.e2e.test.ts` | 13 | 3 | uses recordPromo/pageFilm; media/film/capture tool name |
| `tests/e2e/promo-carrier.e2e.test.ts` | 13 | 1 | uses recordPromo/pageFilm; media/film/capture tool name |
| `tests/e2e/promo-cockpit.e2e.test.ts` | 12 | 1 | uses recordPromo/pageFilm; media/film/capture tool name |
| `tests/e2e/promo-combat.e2e.test.ts` | 14 | 2 | uses recordPromo/pageFilm; media/film/capture tool name |
| `tests/e2e/promo-dock-endurance.e2e.test.ts` | 11 | 2 | uses recordPromo/pageFilm; media/film/capture tool name |
| `tests/e2e/promo-dock-iss-gap.e2e.test.ts` | 11 | 3 | uses recordPromo/pageFilm; media/film/capture tool name |
| `tests/e2e/promo-dock-iss.e2e.test.ts` | 11 | 1 | uses recordPromo/pageFilm; media/film/capture tool name |
| `tests/e2e/promo-dogfight.e2e.test.ts` | 10 | 1 | uses recordPromo/pageFilm; media/film/capture tool name |
| `tests/e2e/promo-earth.e2e.test.ts` | 5 | 1 | uses recordPromo/pageFilm; media/film/capture tool name |
| `tests/e2e/promo-editor.e2e.test.ts` | 14 | 1 | uses recordPromo/pageFilm; media/film/capture tool name |
| `tests/e2e/promo-engine.e2e.test.ts` | 10 | 1 | uses recordPromo/pageFilm; media/film/capture tool name |
| `tests/e2e/promo-formation.e2e.test.ts` | 12 | 1 | uses recordPromo/pageFilm; media/film/capture tool name |
| `tests/e2e/promo-gargantua.e2e.test.ts` | 4 | 1 | uses recordPromo/pageFilm; media/film/capture tool name |
| `tests/e2e/promo-lowlevel.e2e.test.ts` | 13 | 1 | uses recordPromo/pageFilm; media/film/capture tool name |
| `tests/e2e/promo-mars.e2e.test.ts` | 7 | 1 | uses recordPromo/pageFilm; media/film/capture tool name |
| `tests/e2e/promo-mission.e2e.test.ts` | 15 | 2 | uses recordPromo/pageFilm; media/film/capture tool name |
| `tests/e2e/promo-moon.e2e.test.ts` | 6 | 1 | uses recordPromo/pageFilm; media/film/capture tool name |
| `tests/e2e/promo-planets.e2e.test.ts` | 8 | 2 | uses recordPromo/pageFilm; media/film/capture tool name |
| `tests/e2e/promo-poi.e2e.test.ts` | 10 | 1 | uses recordPromo/pageFilm; media/film/capture tool name |
| `tests/e2e/promo-ranger.e2e.test.ts` | 29 | 1 | uses recordPromo/pageFilm; media/film/capture tool name |
| `tests/e2e/promo-runway.e2e.test.ts` | 16 | 1 | uses recordPromo/pageFilm; media/film/capture tool name |
| `tests/e2e/promo-sky.e2e.test.ts` | 8 | 5 | uses recordPromo/pageFilm; media/film/capture tool name |
| `tests/e2e/promo-valley.e2e.test.ts` | 13 | 1 | uses recordPromo/pageFilm; media/film/capture tool name |
| `tests/e2e/promo-voltige.e2e.test.ts` | 16 | 1 | uses recordPromo/pageFilm; media/film/capture tool name |
| `tests/e2e/promo-war.e2e.test.ts` | 8 | 1 | uses recordPromo/pageFilm; media/film/capture tool name |
| `tests/e2e/promo-world.e2e.test.ts` | 7 | 2 | uses recordPromo/pageFilm; media/film/capture tool name |
| `tests/e2e/school-demos.e2e.test.ts` | 2 | 3 | media/film/capture tool name |
| `tests/e2e/sky-showcase.e2e.test.ts` | 1 | 2 | media/film/capture tool name |
| `tests/e2e/war-cinema.e2e.test.ts` | 15 | 1 | media/film/capture tool name |
| `tests/e2e/zz-mvshot.e2e.test.ts` | 0 | 0 | media/film/capture tool name |

## 3. Sondes, benchmarks & audits perf → `tests/e2e/probes/` (47)

| Fichier | `expect()` | Tests | Motif |
|---|---:|---:|---|
| `tests/e2e/a320-du-cost.e2e.test.ts` | 2 | 1 | benchmark/perf/probe/audit measurement |
| `tests/e2e/air-cost.e2e.test.ts` | 1 | 1 | benchmark/perf/probe/audit measurement |
| `tests/e2e/air-ms.e2e.test.ts` | 1 | 1 | benchmark/perf/probe/audit measurement |
| `tests/e2e/airport-klax-audit.e2e.test.ts` | 7 | 0 | benchmark/perf/probe/audit measurement |
| `tests/e2e/aurora-cost.e2e.test.ts` | 1 | 0 | benchmark/perf/probe/audit measurement |
| `tests/e2e/autosave-cost.e2e.test.ts` | 4 | 3 | benchmark/perf/probe/audit measurement |
| `tests/e2e/coast-cost.e2e.test.ts` | 1 | 0 | benchmark/perf/probe/audit measurement |
| `tests/e2e/compile-time.e2e.test.ts` | 0 | 1 | benchmark/perf/probe/audit measurement |
| `tests/e2e/cost-view.e2e.test.ts` | 1 | 2 | benchmark/perf/probe/audit measurement |
| `tests/e2e/diag-boot.e2e.test.ts` | 0 | 0 | benchmark/perf/probe/audit measurement |
| `tests/e2e/disc-cost.e2e.test.ts` | 0 | 0 | benchmark/perf/probe/audit measurement |
| `tests/e2e/fps-truth.e2e.test.ts` | 3 | 3 | benchmark/perf/probe/audit measurement |
| `tests/e2e/hitch-probe.e2e.test.ts` | 6 | 2 | benchmark/perf/probe/audit measurement |
| `tests/e2e/hlod-cost.e2e.test.ts` | 5 | 1 | benchmark/perf/probe/audit measurement |
| `tests/e2e/j0-reference.e2e.test.ts` | 45 | 1 | benchmark/perf/probe/audit measurement |
| `tests/e2e/j2-probes.e2e.test.ts` | 7 | 5 | benchmark/perf/probe/audit measurement |
| `tests/e2e/j8-envelope-bench.e2e.test.ts` | 4 | 0 | benchmark/perf/probe/audit measurement |
| `tests/e2e/j8-scenery-profile.e2e.test.ts` | 4 | 2 | benchmark/perf/probe/audit measurement |
| `tests/e2e/lightning-probe.e2e.test.ts` | 0 | 0 | benchmark/perf/probe/audit measurement |
| `tests/e2e/look-profile.e2e.test.ts` | 7 | 0 | benchmark/perf/probe/audit measurement |
| `tests/e2e/magnetosphere-diagram.e2e.test.ts` | 3 | 0 | benchmark/perf/probe/audit measurement |
| `tests/e2e/paris-routes-cost.e2e.test.ts` | 3 | 1 | benchmark/perf/probe/audit measurement |
| `tests/e2e/perf-ab.e2e.test.ts` | 0 | 2 | benchmark/perf/probe/audit measurement |
| `tests/e2e/perf-fps.e2e.test.ts` | 0 | 0 | benchmark/perf/probe/audit measurement |
| `tests/e2e/perf-suite.e2e.test.ts` | 0 | 1 | benchmark/perf/probe/audit measurement |
| `tests/e2e/photo-fps.e2e.test.ts` | 2 | 3 | benchmark/perf/probe/audit measurement |
| `tests/e2e/planets-ab.e2e.test.ts` | 0 | 0 | benchmark/perf/probe/audit measurement |
| `tests/e2e/probe-coarse.e2e.test.ts` | 2 | 1 | benchmark/perf/probe/audit measurement |
| `tests/e2e/raster-diagnose.e2e.test.ts` | 0 | 1 | benchmark/perf/probe/audit measurement |
| `tests/e2e/refr-cost.e2e.test.ts` | 1 | 0 | benchmark/perf/probe/audit measurement |
| `tests/e2e/scenery-bench.e2e.test.ts` | 7 | 0 | benchmark/perf/probe/audit measurement |
| `tests/e2e/sea-cost.e2e.test.ts` | 2 | 1 | benchmark/perf/probe/audit measurement |
| `tests/e2e/sea-depth-probe.e2e.test.ts` | 0 | 0 | benchmark/perf/probe/audit measurement |
| `tests/e2e/sea-sparkle-probe.e2e.test.ts` | 1 | 2 | benchmark/perf/probe/audit measurement |
| `tests/e2e/tile-memory.e2e.test.ts` | 6 | 0 | benchmark/perf/probe/audit measurement |
| `tests/e2e/traffic-cost.e2e.test.ts` | 4 | 2 | benchmark/perf/probe/audit measurement |
| `tests/e2e/wake-probe.e2e.test.ts` | 0 | 0 | benchmark/perf/probe/audit measurement |
| `tests/e2e/zz-bld-probe.e2e.test.ts` | 0 | 0 | benchmark/perf/probe/audit measurement |
| `tests/e2e/zz-gcprobe.e2e.test.ts` | 0 | 0 | benchmark/perf/probe/audit measurement |
| `tests/e2e/zz-ignprobe.e2e.test.ts` | 0 | 0 | benchmark/perf/probe/audit measurement |
| `tests/e2e/zz-liteprobe.e2e.test.ts` | 0 | 0 | benchmark/perf/probe/audit measurement |
| `tests/e2e/zz-peaks-probe.e2e.test.ts` | 0 | 0 | benchmark/perf/probe/audit measurement |
| `tests/e2e/zz-q2-cost.e2e.test.ts` | 0 | 1 | benchmark/perf/probe/audit measurement |
| `tests/e2e/zz-rec-cost.e2e.test.ts` | 1 | 1 | benchmark/perf/probe/audit measurement |
| `tests/e2e/zz-sceneryprobe.e2e.test.ts` | 0 | 0 | benchmark/perf/probe/audit measurement |
| `tests/e2e/zz-t6probe.e2e.test.ts` | 0 | 1 | benchmark/perf/probe/audit measurement |
| `tests/e2e/zz-visprobe.e2e.test.ts` | 0 | 1 | benchmark/perf/probe/audit measurement |

## 4. Candidats archivage / suppression (0 assertion, skip, jalons historiques) (61)

| Fichier | `expect()` | Tests | Motif |
|---|---:|---:|---|
| `tests/e2e/boot-debug.e2e.test.ts` | 0 | 1 | 0 expect() assertions (diagnostic/manual script) |
| `tests/e2e/eclipse-raster.e2e.test.ts` | 0 | 0 | 0 expect() assertions (diagnostic/manual script) |
| `tests/e2e/flight-quality.e2e.test.ts` | 0 | 1 | 0 expect() assertions (diagnostic/manual script) |
| `tests/e2e/j2-contact-camera.e2e.test.ts` | 3 | 0 | historical milestone-prefixed test (check if superseded by contracts/gates) |
| `tests/e2e/j2-cover.e2e.test.ts` | 3 | 1 | historical milestone-prefixed test (check if superseded by contracts/gates) |
| `tests/e2e/j2-page-camera.e2e.test.ts` | 2 | 0 | historical milestone-prefixed test (check if superseded by contracts/gates) |
| `tests/e2e/j7-approach-ground.e2e.test.ts` | 5 | 0 | historical milestone-prefixed test (check if superseded by contracts/gates) |
| `tests/e2e/j7-f1-return.e2e.test.ts` | 1 | 0 | historical milestone-prefixed test (check if superseded by contracts/gates) |
| `tests/e2e/j7-first-kernel.e2e.test.ts` | 1 | 1 | historical milestone-prefixed test (check if superseded by contracts/gates) |
| `tests/e2e/j7-placement-arrival.e2e.test.ts` | 1 | 2 | historical milestone-prefixed test (check if superseded by contracts/gates) |
| `tests/e2e/j7-weather-arrival.e2e.test.ts` | 1 | 0 | historical milestone-prefixed test (check if superseded by contracts/gates) |
| `tests/e2e/j8-a.e2e.test.ts` | 5 | 2 | historical milestone-prefixed test (check if superseded by contracts/gates) |
| `tests/e2e/j8-cells.e2e.test.ts` | 6 | 2 | historical milestone-prefixed test (check if superseded by contracts/gates) |
| `tests/e2e/j8-corridor-levels.e2e.test.ts` | 2 | 2 | historical milestone-prefixed test (check if superseded by contracts/gates) |
| `tests/e2e/j8-far-layer.e2e.test.ts` | 3 | 0 | historical milestone-prefixed test (check if superseded by contracts/gates) |
| `tests/e2e/j8-far-track.e2e.test.ts` | 2 | 1 | historical milestone-prefixed test (check if superseded by contracts/gates) |
| `tests/e2e/j8-forest-cells.e2e.test.ts` | 7 | 1 | historical milestone-prefixed test (check if superseded by contracts/gates) |
| `tests/e2e/j8-junction.e2e.test.ts` | 3 | 0 | historical milestone-prefixed test (check if superseded by contracts/gates) |
| `tests/e2e/j8-mesh-cells.e2e.test.ts` | 15 | 1 | historical milestone-prefixed test (check if superseded by contracts/gates) |
| `tests/e2e/j8-near-cells.e2e.test.ts` | 2 | 0 | historical milestone-prefixed test (check if superseded by contracts/gates) |
| `tests/e2e/j8-overture-cells.e2e.test.ts` | 7 | 0 | historical milestone-prefixed test (check if superseded by contracts/gates) |
| `tests/e2e/j8-silhouettes.e2e.test.ts` | 1 | 0 | historical milestone-prefixed test (check if superseded by contracts/gates) |
| `tests/e2e/j8-street-cells.e2e.test.ts` | 8 | 1 | historical milestone-prefixed test (check if superseded by contracts/gates) |
| `tests/e2e/j8-street-far.e2e.test.ts` | 1 | 0 | historical milestone-prefixed test (check if superseded by contracts/gates) |
| `tests/e2e/j8-water.e2e.test.ts` | 2 | 0 | historical milestone-prefixed test (check if superseded by contracts/gates) |
| `tests/e2e/j8-wms-spacing.e2e.test.ts` | 12 | 1 | historical milestone-prefixed test (check if superseded by contracts/gates) |
| `tests/e2e/j8-zone-cells.e2e.test.ts` | 11 | 2 | historical milestone-prefixed test (check if superseded by contracts/gates) |
| `tests/e2e/j8-zone-paris.e2e.test.ts` | 6 | 1 | historical milestone-prefixed test (check if superseded by contracts/gates) |
| `tests/e2e/j9-models.e2e.test.ts` | 2 | 0 | historical milestone-prefixed test (check if superseded by contracts/gates) |
| `tests/e2e/j9-reference.e2e.test.ts` | 93 | 0 | historical milestone-prefixed test (check if superseded by contracts/gates) |
| `tests/e2e/kernel-compile.e2e.test.ts` | 0 | 1 | 0 expect() assertions (diagnostic/manual script) |
| `tests/e2e/moon-telescope.e2e.test.ts` | 0 | 2 | 0 expect() assertions (diagnostic/manual script) |
| `tests/e2e/paris-street-shadows.e2e.test.ts` | 0 | 1 | 0 expect() assertions (diagnostic/manual script) |
| `tests/e2e/planets-baseline.e2e.test.ts` | 0 | 1 | 0 expect() assertions (diagnostic/manual script) |
| `tests/e2e/raster-pulse.e2e.test.ts` | 0 | 0 | 0 expect() assertions (diagnostic/manual script) |
| `tests/e2e/s1-missions.e2e.test.ts` | 4 | 4 | historical milestone-prefixed test (check if superseded by contracts/gates) |
| `tests/e2e/s2-views.e2e.test.ts` | 3 | 6 | historical milestone-prefixed test (check if superseded by contracts/gates) |
| `tests/e2e/s3-replay.e2e.test.ts` | 22 | 6 | historical milestone-prefixed test (check if superseded by contracts/gates) |
| `tests/e2e/storm-blotch.e2e.test.ts` | 0 | 2 | 0 expect() assertions (diagnostic/manual script) |
| `tests/e2e/zz-beach.e2e.test.ts` | 0 | 0 | 0 expect() assertions (diagnostic/manual script) |
| `tests/e2e/zz-gc3.e2e.test.ts` | 0 | 0 | 0 expect() assertions (diagnostic/manual script) |
| `tests/e2e/zz-gc4.e2e.test.ts` | 0 | 0 | 0 expect() assertions (diagnostic/manual script) |
| `tests/e2e/zz-gc5.e2e.test.ts` | 0 | 0 | 0 expect() assertions (diagnostic/manual script) |
| `tests/e2e/zz-gc6.e2e.test.ts` | 0 | 0 | 0 expect() assertions (diagnostic/manual script) |
| `tests/e2e/zz-h3-stipple.e2e.test.ts` | 0 | 0 | 0 expect() assertions (diagnostic/manual script) |
| `tests/e2e/zz-hold-paris.e2e.test.ts` | 0 | 0 | 0 expect() assertions (diagnostic/manual script) |
| `tests/e2e/zz-issphase.e2e.test.ts` | 0 | 0 | 0 expect() assertions (diagnostic/manual script) |
| `tests/e2e/zz-montblanc-scenery.e2e.test.ts` | 0 | 0 | 0 expect() assertions (diagnostic/manual script) |
| `tests/e2e/zz-mv.e2e.test.ts` | 0 | 0 | 0 expect() assertions (diagnostic/manual script) |
| `tests/e2e/zz-mvpose.e2e.test.ts` | 0 | 0 | 0 expect() assertions (diagnostic/manual script) |
| `tests/e2e/zz-mvrig.e2e.test.ts` | 0 | 0 | 0 expect() assertions (diagnostic/manual script) |
| `tests/e2e/zz-mvwait.e2e.test.ts` | 0 | 0 | 0 expect() assertions (diagnostic/manual script) |
| `tests/e2e/zz-passes.e2e.test.ts` | 0 | 1 | 0 expect() assertions (diagnostic/manual script) |
| `tests/e2e/zz-placement.e2e.test.ts` | 0 | 0 | 0 expect() assertions (diagnostic/manual script) |
| `tests/e2e/zz-regress.e2e.test.ts` | 0 | 0 | 0 expect() assertions (diagnostic/manual script) |
| `tests/e2e/zz-seamgap.e2e.test.ts` | 0 | 0 | 0 expect() assertions (diagnostic/manual script) |
| `tests/e2e/zz-seams.e2e.test.ts` | 0 | 0 | 0 expect() assertions (diagnostic/manual script) |
| `tests/e2e/zz-stairs.e2e.test.ts` | 0 | 0 | 0 expect() assertions (diagnostic/manual script) |
| `tests/e2e/zz-t10cham.e2e.test.ts` | 0 | 0 | 0 expect() assertions (diagnostic/manual script) |
| `tests/e2e/zz-t6fly.e2e.test.ts` | 0 | 0 | 0 expect() assertions (diagnostic/manual script) |
| `tests/e2e/zz-walls.e2e.test.ts` | 0 | 0 | 0 expect() assertions (diagnostic/manual script) |

## 5. Suite `gate` (socle rapide) (10)

| Fichier | `expect()` | Tests | Motif |
|---|---:|---:|---|
| `tests/e2e/a11y.e2e.test.ts` | 18 | 7 | core gate suite |
| `tests/e2e/a320-start.e2e.test.ts` | 22 | 3 | core gate suite |
| `tests/e2e/a320-wheel.e2e.test.ts` | 12 | 5 | core gate suite |
| `tests/e2e/airport-ui.e2e.test.ts` | 7 | 1 | core gate suite |
| `tests/e2e/bh-api.e2e.test.ts` | 4 | 2 | core gate suite |
| `tests/e2e/crew.e2e.test.ts` | 34 | 8 | core gate suite |
| `tests/e2e/gis-viewer.e2e.test.ts` | 1 | 8 | core gate suite |
| `tests/e2e/smoke.e2e.test.ts` | 42 | 17 | core gate suite |
| `tests/e2e/tars.e2e.test.ts` | 5 | 1 | core gate suite |
| `tests/e2e/ui-graph-census.e2e.test.ts` | 29 | 9 | core gate suite |

## 6. Parcours joueur (`journey`) (11)

| Fichier | `expect()` | Tests | Motif |
|---|---:|---:|---|
| `tests/e2e/apprendre-avions.e2e.test.ts` | 46 | 11 | end-to-end player journey / lesson |
| `tests/e2e/apprendre-vaisseaux.e2e.test.ts` | 28 | 9 | end-to-end player journey / lesson |
| `tests/e2e/parcours-camera.e2e.test.ts` | 8 | 0 | end-to-end player journey / lesson |
| `tests/e2e/parcours-debarquer.e2e.test.ts` | 10 | 2 | end-to-end player journey / lesson |
| `tests/e2e/parcours-gpu-salle.e2e.test.ts` | 6 | 3 | end-to-end player journey / lesson |
| `tests/e2e/parcours-gpu.e2e.test.ts` | 10 | 0 | end-to-end player journey / lesson |
| `tests/e2e/parcours-meteo.e2e.test.ts` | 13 | 0 | end-to-end player journey / lesson |
| `tests/e2e/parcours-orbite.e2e.test.ts` | 4 | 0 | end-to-end player journey / lesson |
| `tests/e2e/parcours-reprise.e2e.test.ts` | 18 | 3 | end-to-end player journey / lesson |
| `tests/e2e/parcours-tars.e2e.test.ts` | 17 | 7 | end-to-end player journey / lesson |
| `tests/e2e/parcours-ville.e2e.test.ts` | 7 | 3 | end-to-end player journey / lesson |
