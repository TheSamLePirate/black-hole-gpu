# Rapport de tri des E2E — 693 fichiers (`tests/e2e/`)

**Date :** 2026-12-06 · **Total analysé :** 653 fichiers E2E

> **Aucune suppression n'a été effectuée.** Ce rapport prépare la validation de Sam avant tout déplacement ou nettoyage.

## 1. Synthèse par classe

| Classe | Nombre | % | Action proposée |
|---|---:|---:|---|
| `gate` (socle CI rapide) | 9 | 1.4 % | **Conserver & verrouiller** dans `tests/e2e/` |
| `journey` (parcours joueur / cours) | 12 | 1.8 % | **Conserver** (validation de jalon) |
| `functional` (régressions ciblées) | 519 | 79.5 % | **Conserver** (puis fusionner les doublons) |
| `probe-perf` (benchs, A/B, sondes) | 46 | 7.0 % | **Déplacer** vers `tests/e2e/probes/` |
| `tool-media` (films promo, captures) | 37 | 5.7 % | **Déplacer** vers `scripts/media/` |
| `candidate-archive` (0 assertion / skip / jalon temporaire) | 30 | 4.6 % | **Revue → archiver ou supprimer** |

### Indicateurs de qualité diagnostique
- Fichiers avec **0 `expect()`** : **20** (outils/scripts déguisés en tests)
- Fichiers **100 % `test.skip`** : **0**
- Fichiers sans en-tête `Done when:` : **253**

## 2. Outils vidéo / promo / capture → `scripts/media/` (37)

| Fichier | `expect()` | Tests | Motif |
|---|---:|---:|---|
| `scripts/media/a320-cine.e2e.test.ts` | 4 | 2 | migrated to scripts/media/ |
| `scripts/media/airport-film.e2e.test.ts` | 1 | 3 | migrated to scripts/media/ |
| `scripts/media/crew-demo-space.e2e.test.ts` | 2 | 3 | migrated to scripts/media/ |
| `scripts/media/gibraltar-shots.e2e.test.ts` | 6 | 4 | migrated to scripts/media/ |
| `scripts/media/net-shotdown.e2e.test.ts` | 28 | 5 | migrated to scripts/media/ |
| `scripts/media/photo-video.e2e.test.ts` | 10 | 4 | migrated to scripts/media/ |
| `scripts/media/promo-airliner.e2e.test.ts` | 15 | 1 | migrated to scripts/media/ |
| `scripts/media/promo-airport.e2e.test.ts` | 8 | 1 | migrated to scripts/media/ |
| `scripts/media/promo-bridges.e2e.test.ts` | 13 | 3 | migrated to scripts/media/ |
| `scripts/media/promo-carrier.e2e.test.ts` | 13 | 1 | migrated to scripts/media/ |
| `scripts/media/promo-cockpit.e2e.test.ts` | 12 | 1 | migrated to scripts/media/ |
| `scripts/media/promo-combat.e2e.test.ts` | 14 | 2 | migrated to scripts/media/ |
| `scripts/media/promo-dock-endurance.e2e.test.ts` | 11 | 2 | migrated to scripts/media/ |
| `scripts/media/promo-dock-iss-gap.e2e.test.ts` | 11 | 3 | migrated to scripts/media/ |
| `scripts/media/promo-dock-iss.e2e.test.ts` | 11 | 1 | migrated to scripts/media/ |
| `scripts/media/promo-dogfight.e2e.test.ts` | 10 | 1 | migrated to scripts/media/ |
| `scripts/media/promo-earth.e2e.test.ts` | 5 | 1 | migrated to scripts/media/ |
| `scripts/media/promo-editor.e2e.test.ts` | 14 | 1 | migrated to scripts/media/ |
| `scripts/media/promo-engine.e2e.test.ts` | 10 | 1 | migrated to scripts/media/ |
| `scripts/media/promo-formation.e2e.test.ts` | 12 | 1 | migrated to scripts/media/ |
| `scripts/media/promo-gargantua.e2e.test.ts` | 4 | 1 | migrated to scripts/media/ |
| `scripts/media/promo-lowlevel.e2e.test.ts` | 13 | 1 | migrated to scripts/media/ |
| `scripts/media/promo-mars.e2e.test.ts` | 7 | 1 | migrated to scripts/media/ |
| `scripts/media/promo-mission.e2e.test.ts` | 15 | 2 | migrated to scripts/media/ |
| `scripts/media/promo-moon.e2e.test.ts` | 6 | 1 | migrated to scripts/media/ |
| `scripts/media/promo-planets.e2e.test.ts` | 8 | 2 | migrated to scripts/media/ |
| `scripts/media/promo-poi.e2e.test.ts` | 10 | 1 | migrated to scripts/media/ |
| `scripts/media/promo-ranger.e2e.test.ts` | 29 | 1 | migrated to scripts/media/ |
| `scripts/media/promo-runway.e2e.test.ts` | 16 | 1 | migrated to scripts/media/ |
| `scripts/media/promo-sky.e2e.test.ts` | 8 | 5 | migrated to scripts/media/ |
| `scripts/media/promo-valley.e2e.test.ts` | 13 | 1 | migrated to scripts/media/ |
| `scripts/media/promo-voltige.e2e.test.ts` | 16 | 1 | migrated to scripts/media/ |
| `scripts/media/promo-war.e2e.test.ts` | 8 | 1 | migrated to scripts/media/ |
| `scripts/media/promo-world.e2e.test.ts` | 7 | 2 | migrated to scripts/media/ |
| `scripts/media/school-demos.e2e.test.ts` | 2 | 3 | migrated to scripts/media/ |
| `scripts/media/sky-showcase.e2e.test.ts` | 1 | 2 | migrated to scripts/media/ |
| `scripts/media/war-cinema.e2e.test.ts` | 15 | 1 | migrated to scripts/media/ |

## 3. Sondes, benchmarks & audits perf → `tests/e2e/probes/` (46)

| Fichier | `expect()` | Tests | Motif |
|---|---:|---:|---|
| `tests/e2e/probes/a320-du-cost.e2e.test.ts` | 2 | 1 | migrated to tests/e2e/probes/ |
| `tests/e2e/probes/air-cost.e2e.test.ts` | 1 | 1 | migrated to tests/e2e/probes/ |
| `tests/e2e/probes/air-ms.e2e.test.ts` | 1 | 1 | migrated to tests/e2e/probes/ |
| `tests/e2e/probes/airport-klax-audit.e2e.test.ts` | 7 | 0 | migrated to tests/e2e/probes/ |
| `tests/e2e/probes/aurora-cost.e2e.test.ts` | 1 | 0 | migrated to tests/e2e/probes/ |
| `tests/e2e/probes/autosave-cost.e2e.test.ts` | 4 | 3 | migrated to tests/e2e/probes/ |
| `tests/e2e/probes/boot-debug.e2e.test.ts` | 0 | 1 | migrated to tests/e2e/probes/ |
| `tests/e2e/probes/coast-cost.e2e.test.ts` | 1 | 0 | migrated to tests/e2e/probes/ |
| `tests/e2e/probes/compile-time.e2e.test.ts` | 0 | 1 | migrated to tests/e2e/probes/ |
| `tests/e2e/probes/cost-view.e2e.test.ts` | 1 | 2 | migrated to tests/e2e/probes/ |
| `tests/e2e/probes/diag-boot.e2e.test.ts` | 0 | 0 | migrated to tests/e2e/probes/ |
| `tests/e2e/probes/disc-cost.e2e.test.ts` | 0 | 0 | migrated to tests/e2e/probes/ |
| `tests/e2e/probes/eclipse-raster.e2e.test.ts` | 0 | 0 | migrated to tests/e2e/probes/ |
| `tests/e2e/probes/flight-quality.e2e.test.ts` | 0 | 1 | migrated to tests/e2e/probes/ |
| `tests/e2e/probes/fps-truth.e2e.test.ts` | 3 | 3 | migrated to tests/e2e/probes/ |
| `tests/e2e/probes/hitch-probe.e2e.test.ts` | 6 | 2 | migrated to tests/e2e/probes/ |
| `tests/e2e/probes/hlod-cost.e2e.test.ts` | 5 | 1 | migrated to tests/e2e/probes/ |
| `tests/e2e/probes/j0-reference.e2e.test.ts` | 45 | 1 | migrated to tests/e2e/probes/ |
| `tests/e2e/probes/j2-probes.e2e.test.ts` | 7 | 5 | migrated to tests/e2e/probes/ |
| `tests/e2e/probes/j8-envelope-bench.e2e.test.ts` | 4 | 0 | migrated to tests/e2e/probes/ |
| `tests/e2e/probes/j8-scenery-profile.e2e.test.ts` | 4 | 2 | migrated to tests/e2e/probes/ |
| `tests/e2e/probes/kernel-compile.e2e.test.ts` | 0 | 1 | migrated to tests/e2e/probes/ |
| `tests/e2e/probes/lightning-probe.e2e.test.ts` | 0 | 0 | migrated to tests/e2e/probes/ |
| `tests/e2e/probes/look-profile.e2e.test.ts` | 7 | 0 | migrated to tests/e2e/probes/ |
| `tests/e2e/probes/magnetosphere-diagram.e2e.test.ts` | 3 | 0 | migrated to tests/e2e/probes/ |
| `tests/e2e/probes/moon-telescope.e2e.test.ts` | 0 | 2 | migrated to tests/e2e/probes/ |
| `tests/e2e/probes/paris-routes-cost.e2e.test.ts` | 3 | 1 | migrated to tests/e2e/probes/ |
| `tests/e2e/probes/paris-street-shadows.e2e.test.ts` | 0 | 1 | migrated to tests/e2e/probes/ |
| `tests/e2e/probes/perf-ab.e2e.test.ts` | 0 | 2 | migrated to tests/e2e/probes/ |
| `tests/e2e/probes/perf-fps.e2e.test.ts` | 0 | 0 | migrated to tests/e2e/probes/ |
| `tests/e2e/probes/perf-suite.e2e.test.ts` | 0 | 1 | migrated to tests/e2e/probes/ |
| `tests/e2e/probes/photo-fps.e2e.test.ts` | 2 | 3 | migrated to tests/e2e/probes/ |
| `tests/e2e/probes/planets-ab.e2e.test.ts` | 0 | 0 | migrated to tests/e2e/probes/ |
| `tests/e2e/probes/planets-baseline.e2e.test.ts` | 0 | 1 | migrated to tests/e2e/probes/ |
| `tests/e2e/probes/probe-coarse.e2e.test.ts` | 2 | 1 | migrated to tests/e2e/probes/ |
| `tests/e2e/probes/raster-diagnose.e2e.test.ts` | 0 | 1 | migrated to tests/e2e/probes/ |
| `tests/e2e/probes/raster-pulse.e2e.test.ts` | 0 | 0 | migrated to tests/e2e/probes/ |
| `tests/e2e/probes/refr-cost.e2e.test.ts` | 1 | 0 | migrated to tests/e2e/probes/ |
| `tests/e2e/probes/scenery-bench.e2e.test.ts` | 7 | 0 | migrated to tests/e2e/probes/ |
| `tests/e2e/probes/sea-cost.e2e.test.ts` | 2 | 1 | migrated to tests/e2e/probes/ |
| `tests/e2e/probes/sea-depth-probe.e2e.test.ts` | 0 | 0 | migrated to tests/e2e/probes/ |
| `tests/e2e/probes/sea-sparkle-probe.e2e.test.ts` | 1 | 2 | migrated to tests/e2e/probes/ |
| `tests/e2e/probes/storm-blotch.e2e.test.ts` | 0 | 2 | migrated to tests/e2e/probes/ |
| `tests/e2e/probes/tile-memory.e2e.test.ts` | 6 | 0 | migrated to tests/e2e/probes/ |
| `tests/e2e/probes/traffic-cost.e2e.test.ts` | 4 | 2 | migrated to tests/e2e/probes/ |
| `tests/e2e/probes/wake-probe.e2e.test.ts` | 0 | 0 | migrated to tests/e2e/probes/ |

## 4. Candidats archivage / suppression (0 assertion, skip, jalons historiques) (30)

| Fichier | `expect()` | Tests | Motif |
|---|---:|---:|---|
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
| `tests/e2e/s1-missions.e2e.test.ts` | 4 | 4 | historical milestone-prefixed test (check if superseded by contracts/gates) |
| `tests/e2e/s2-views.e2e.test.ts` | 3 | 6 | historical milestone-prefixed test (check if superseded by contracts/gates) |
| `tests/e2e/s3-replay.e2e.test.ts` | 22 | 6 | historical milestone-prefixed test (check if superseded by contracts/gates) |

## 5. Suite `gate` (socle rapide) (9)

| Fichier | `expect()` | Tests | Motif |
|---|---:|---:|---|
| `tests/e2e/a11y.e2e.test.ts` | 18 | 7 | core gate suite |
| `tests/e2e/a320-start.e2e.test.ts` | 22 | 3 | core gate suite |
| `tests/e2e/a320-wheel.e2e.test.ts` | 12 | 5 | core gate suite |
| `tests/e2e/bh-api.e2e.test.ts` | 4 | 2 | core gate suite |
| `tests/e2e/crew.e2e.test.ts` | 36 | 8 | core gate suite |
| `tests/e2e/gis-viewer.e2e.test.ts` | 1 | 8 | core gate suite |
| `tests/e2e/smoke.e2e.test.ts` | 42 | 17 | core gate suite |
| `tests/e2e/tars.e2e.test.ts` | 5 | 1 | core gate suite |
| `tests/e2e/ui-graph-census.e2e.test.ts` | 29 | 9 | core gate suite |

## 6. Parcours joueur (`journey`) (12)

| Fichier | `expect()` | Tests | Motif |
|---|---:|---:|---|
| `tests/e2e/airport-ui.e2e.test.ts` | 7 | 1 | end-to-end player journey / lesson |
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
