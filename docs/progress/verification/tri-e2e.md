# Tri des e2e

Écrit par `bun scripts/e2e-verdicts.ts --triage` le 2026-12-28. **Rien n'est supprimé ni déplacé : la liste est pour Sam.**

804 fichiers. Les lancements viennent du journal des verdicts, des nuits de kerr-mini et du relevé des conversations du 28 décembre
2026 (depuis le 3 octobre). Un lancement fait à la main hors d'une conversation peut manquer : « aucun lancement retrouvé » n'est pas
« jamais lancé ».

| Nature | relancé, dernier verdict vert | dernier verdict rouge | relancé, verdict inconnu | vu seulement dans ses trois premiers jours | aucun lancement retrouvé | moins de 14 jours |
|---|---:|---:|---:|---:|---:|---:|
| socle | 6 | 1 | 1 | 1 | 0 | 0 |
| parcours | 4 | 0 | 0 | 8 | 0 | 0 |
| régression ciblée | 145 | 29 | 13 | 265 | 105 | 51 |
| mesure, A/B, sonde | 10 | 2 | 1 | 18 | 21 | 40 |
| film, capture | 3 | 0 | 1 | 30 | 4 | 15 |
| jalon ancien ou sans assertion | 2 | 2 | 0 | 20 | 6 | 0 |

## 1. Dernier verdict rouge : à réparer ou à retirer (34)

| Fichier | Né le | Dernier lancement connu | Verdict | Durée écrite |
|---|---|---|---|---|
| `smoke` | 2026-10-03 | 2026-12-27 | rouge | — |
| `golden` | 2026-10-03 | 2026-12-24 | rouge | — |
| `s5` | 2026-10-03 | 2026-10-29 | rouge | — |
| `assist-approach` | 2026-10-04 | 2026-10-09 | rouge | — |
| `ellipsoid` | 2026-10-05 | 2026-11-16 | rouge | — |
| `music` | 2026-10-09 | 2026-12-23 | rouge | 60 s |
| `tars-voice` | 2026-10-09 | 2026-12-23 | rouge | — |
| `rain` | 2026-10-10 | 2026-12-23 | rouge | — |
| `earth-scenery` | 2026-10-11 | 2026-11-16 | rouge | — |
| `f35-sound` | 2026-10-13 | 2026-12-23 | rouge | — |
| `camera-travel` | 2026-10-14 | 2026-10-29 | rouge | — |
| `observatory` | 2026-10-14 | 2026-11-14 | rouge | — |
| `net-voice` | 2026-10-14 | 2026-10-21 | rouge | — |
| `net-ui` | 2026-10-14 | 2026-10-21 | rouge | — |
| `sea-motion` | 2026-10-16 | 2026-10-29 | rouge | — |
| `shootdown` | 2026-10-16 | 2026-11-14 | rouge | — |
| `crew-en` | 2026-10-21 | 2026-11-13 | rouge | — |
| `a320-deck` | 2026-10-22 | 2026-12-27 | rouge | 3 min |
| `offline-settings` | 2026-10-23 | 2026-11-15 | rouge | 6 min |
| `zones-scenery` | 2026-10-24 | 2026-11-11 | rouge | 17 min |
| `kernel-equivalence` | 2026-10-27 | 2026-12-16 | rouge | 2 min |
| `kernel-golden` | 2026-10-27 | 2026-12-22 | rouge | 60 s |
| `data-meter` | 2026-11-03 | 2026-12-24 | rouge | 2 min |
| `j8-junction` | 2026-11-16 | 2026-11-20 | rouge | 14 min |
| `j8-a` | 2026-11-16 | 2026-11-20 | rouge | 16 min |
| `drone-sound` | 2026-12-11 | 2026-12-23 | rouge | 2 min |
| `pipeline-matrix` | 2026-12-15 | 2026-12-15 | rouge | 60 s |
| `bridges-joints` | 2026-12-19 | 2026-12-24 | rouge | 2 min |
| `launch-cameras` | 2026-12-27 | 2026-12-26 | rouge | 60 s |
| `shuttle` | 2026-12-27 | 2026-12-27 | rouge | 2 min |
| `shuttle-aborts` | 2026-12-27 | 2026-12-26 | rouge | 3 min |
| `heli` | 2026-12-27 | 2026-12-27 | rouge | 5 min |
| `heli-ec130` | 2026-12-27 | 2026-12-27 | rouge | 4 min |
| `shuttle-sun` | 2026-12-27 | 2026-12-27 | rouge | 60 s |

## 2. Régressions et parcours endormis : à rejouer une fois, puis garder ou archiver (379)

| Fichier | Né le | Dernier lancement connu | Verdict | Durée écrite |
|---|---|---|---|---|
| `prefs` | 2026-10-03 | — | — | — |
| `assist` | 2026-10-04 | 2026-10-04 | vert | — |
| `assist-burn` | 2026-10-04 | 2026-10-07 | vert | — |
| `runway-wind` | 2026-10-08 | 2026-10-10 | vert | — |
| `approach-charts` | 2026-10-08 | 2026-10-10 | vert | — |
| `hotas` | 2026-10-08 | 2026-10-08 | vert | — |
| `hotas-flight` | 2026-10-08 | 2026-10-10 | vert | — |
| `voice` | 2026-10-09 | 2026-10-10 | vert | — |
| `callouts` | 2026-10-09 | 2026-10-10 | vert | — |
| `tars-online` | 2026-10-09 | 2026-10-10 | vert | — |
| `tars-agent-live` | 2026-10-09 | 2026-10-09 | rouge | — |
| `tars-eval` | 2026-10-09 | 2026-10-09 | rouge | — |
| `ground-details` | 2026-10-12 | 2026-10-13 | — | — |
| `ground-planets` | 2026-10-12 | 2026-10-13 | — | — |
| `scenery-hitboxes` | 2026-10-12 | 2026-10-13 | — | — |
| `grass-aaa` | 2026-10-12 | 2026-10-13 | rouge | — |
| `landscapes` | 2026-10-12 | 2026-10-13 | vert | — |
| `hud-kinds` | 2026-10-12 | 2026-10-13 | — | — |
| `atlas` | 2026-10-12 | 2026-10-14 | — | — |
| `sky-events` | 2026-10-12 | 2026-10-14 | rouge | — |
| `f35-nav` | 2026-10-13 | 2026-10-15 | vert | 60 s |
| `f35-challenges` | 2026-10-13 | 2026-10-15 | vert | — |
| `runway-placement` | 2026-10-14 | — | — | — |
| `ground-camera-warp` | 2026-10-14 | 2026-10-14 | vert | — |
| `tars-reach` | 2026-10-14 | 2026-10-14 | vert | — |
| `f35-high-alpha` | 2026-10-15 | 2026-10-15 | vert | — |
| `f35-aerobatics` | 2026-10-15 | 2026-10-15 | vert | — |
| `f35-gunsight` | 2026-10-15 | 2026-10-15 | vert | — |
| `f35-flight-ops` | 2026-10-15 | 2026-10-15 | vert | — |
| `traffic-relay` | 2026-10-15 | 2026-10-15 | vert | — |
| `traffic-formation` | 2026-10-15 | 2026-10-15 | vert | — |
| `deckland` | 2026-10-15 | — | — | — |
| `trap` | 2026-10-15 | — | — | — |
| `quals` | 2026-10-15 | — | — | — |
| `mission` | 2026-10-15 | — | — | — |
| `missionmap` | 2026-10-15 | — | — | — |
| `missioneditor` | 2026-10-15 | — | — | — |
| `ils` | 2026-10-15 | — | — | 2 min |
| `cases` | 2026-10-15 | — | — | — |
| `knowledge` | 2026-10-15 | — | — | — |
| `course` | 2026-10-16 | — | — | — |
| `radio` | 2026-10-16 | — | — | — |
| `wreck-replay` | 2026-10-16 | — | — | — |
| `shootdown-gpu` | 2026-10-16 | — | — | — |
| `motion-detail` | 2026-10-17 | — | — | — |
| `detail-reach` | 2026-10-17 | — | — | — |
| `vaisseaux-x1` | 2026-10-18 | — | — | — |
| `vaisseaux-x5` | 2026-10-18 | — | — | — |
| `crew-space` | 2026-10-18 | 2026-10-21 | vert | — |
| `boot-time` | 2026-10-18 | 2026-10-18 | vert | — |
| `crew-stations` | 2026-10-18 | 2026-10-21 | vert | — |
| `intro` | 2026-10-18 | 2026-10-20 | vert | — |
| `terrain-raster-hint` | 2026-10-20 | — | — | — |
| `net-share` | 2026-10-20 | 2026-10-21 | — | — |
| `net-time` | 2026-10-20 | 2026-10-21 | — | — |
| `title-more` | 2026-10-20 | 2026-10-20 | vert | — |
| `pause` | 2026-10-20 | 2026-10-20 | vert | — |
| `entry` | 2026-10-20 | 2026-10-20 | vert | — |
| `menus-campaign` | 2026-10-20 | 2026-10-21 | vert | — |
| `tars-orbs` | 2026-10-20 | 2026-10-20 | vert | — |
| `pad-rotation` | 2026-10-20 | 2026-10-20 | rouge | — |
| `view-reset` | 2026-10-21 | 2026-10-21 | vert | — |
| `crew-aar` | 2026-10-21 | 2026-10-21 | vert | — |
| `radar-sync` | 2026-10-21 | 2026-10-21 | vert | — |
| `f35-sea-trail` | 2026-10-21 | 2026-10-23 | — | — |
| `decoys` | 2026-10-21 | 2026-10-21 | vert | — |
| `jetmap` | 2026-10-21 | 2026-10-21 | vert | — |
| `missile-cues` | 2026-10-21 | 2026-10-21 | vert | — |
| `space-sensors` | 2026-10-21 | 2026-10-21 | vert | — |
| `tcas` | 2026-10-21 | 2026-10-21 | — | — |
| `link16` | 2026-10-21 | 2026-10-21 | vert | — |
| `lander-radar` | 2026-10-21 | 2026-10-21 | vert | — |
| `crew-lvlh` | 2026-10-21 | 2026-10-21 | vert | — |
| `monument-relief` | 2026-10-21 | 2026-10-23 | — | — |
| `a320-ecam` | 2026-10-22 | 2026-10-23 | vert | — |
| `a320-gate` | 2026-10-23 | 2026-10-23 | vert | — |
| `ortho` | 2026-10-23 | 2026-10-24 | vert | 8 min |
| `raster-fine-relief` | 2026-10-23 | 2026-10-23 | vert | 6 min |
| `ign-canopy` | 2026-10-23 | 2026-10-24 | vert | 7 min |
| `bdtopo` | 2026-10-23 | 2026-10-23 | vert | 8 min |
| `hlod` | 2026-10-23 | 2026-10-23 | vert | 14 min |
| `swisstopo` | 2026-10-23 | 2026-10-23 | vert | 8 min |
| `relief-toggle-flight` | 2026-10-23 | 2026-10-23 | vert | 3 min |
| `relief-codec` | 2026-10-23 | 2026-10-23 | vert | 5 min |
| `offline-map` | 2026-10-24 | 2026-10-24 | vert | 2 min |
| `raster-companion` | 2026-10-27 | 2026-10-28 | — | 8 min |
| `cloud-occlusion` | 2026-10-28 | 2026-10-28 | vert | — |
| `rain-glass` | 2026-10-28 | 2026-10-28 | vert | — |
| `ground-sunset` | 2026-10-28 | 2026-10-29 | vert | — |
| `camera-smooth` | 2026-10-29 | 2026-10-29 | vert | 4 min |
| `camera-voyage` | 2026-10-29 | 2026-10-29 | vert | 7 min |
| `camera-subject` | 2026-10-29 | 2026-10-29 | vert | 2 min |
| `miller-wave` | 2026-10-30 | 2026-10-30 | rouge | 3 min |
| `mann-ice` | 2026-10-30 | 2026-10-30 | vert | 4 min |
| `walker-jitter` | 2026-10-30 | 2026-10-30 | vert | 4 min |
| `moon-tiles` | 2026-10-30 | 2026-10-30 | vert | 5 min |
| `mars-tiles` | 2026-10-30 | 2026-10-30 | vert | 7 min |
| `venus-ground` | 2026-10-30 | 2026-10-30 | vert | 5 min |
| `airless-ground` | 2026-10-30 | 2026-10-30 | vert | 8 min |
| `moons-ground` | 2026-10-30 | 2026-10-30 | vert | 9 min |
| `giants-flow` | 2026-10-30 | 2026-10-31 | vert | 12 min |
| `refraction-wgs84` | 2026-10-31 | 2026-10-31 | vert | 4 min |
| `giant-descent` | 2026-10-31 | 2026-10-31 | vert | 4 min |
| `giant-lightning` | 2026-10-31 | 2026-10-31 | vert | 3 min |
| `giant-crush` | 2026-10-31 | 2026-10-31 | vert | 3 min |
| `giant-poles` | 2026-10-31 | — | — | 60 s |
| `world-details` | 2026-11-01 | — | — | 3 min |
| `hud-runway` | 2026-11-01 | — | — | — |
| `plan-views` | 2026-11-02 | — | — | 25 min |
| `relief-shadows` | 2026-11-02 | — | — | 4 min |
| `horizon-pilot` | 2026-11-02 | — | — | 2 min |
| `terrain-bakes` | 2026-11-02 | — | — | 2 min |
| `terrain-fade` | 2026-11-02 | — | — | 2 min |
| `ground-relight` | 2026-11-02 | — | — | 10 min |
| `horizon-discs` | 2026-11-03 | — | — | 2 min |
| `horizon-near` | 2026-11-03 | — | — | 3 min |
| `earth-horizons` | 2026-11-03 | — | — | 4 min |
| `ortho-filter` | 2026-11-03 | — | — | 3 min |
| `tile-cpu` | 2026-11-03 | — | — | 2 min |
| `cadence` | 2026-11-03 | — | — | 2 min |
| `gopro` | 2026-11-04 | — | — | 2 min |
| `motion-blur` | 2026-11-04 | — | — | 2 min |
| `canopy-scratches` | 2026-11-04 | — | — | 2 min |
| `earth-horizons-truth` | 2026-11-04 | — | — | 5 min |
| `sky-open` | 2026-11-04 | — | — | 4 min |
| `gtao` | 2026-11-04 | — | — | 4 min |
| `city-shadows` | 2026-11-04 | — | — | 3 min |
| `city-flicker` | 2026-11-04 | — | — | 4 min |
| `l4-specular` | 2026-11-04 | — | — | 3 min |
| `coast-survey` | 2026-11-04 | 2026-10-28 | — | 60 s |
| `sea-pieces` | 2026-11-04 | — | — | 60 s |
| `sea-repeat` | 2026-11-04 | — | — | 2 min |
| `raster-roads` | 2026-11-04 | — | — | 3 min |
| `bakes-loading` | 2026-11-04 | — | — | 4 min |
| `sea-sunset` | 2026-11-04 | — | — | 3 min |
| `coast-refs` | 2026-11-04 | — | — | 60 s |
| `lunar-eclipse-ring` | 2026-11-04 | — | — | 4 min |
| `iss-sunset` | 2026-11-04 | — | — | 4 min |
| `air-tlut` | 2026-11-04 | — | — | 4 min |
| `air-tlut-read` | 2026-11-04 | — | — | 60 s |
| `air-aerosols` | 2026-11-04 | — | — | 3 min |
| `weather-grid` | 2026-11-04 | — | — | 3 min |
| `day-clouds-mix` | 2026-11-04 | — | — | 2 min |
| `air-grain` | 2026-11-04 | — | — | 2 min |
| `cloud-amortize` | 2026-11-04 | — | — | 3 min |
| `cloud-layers-air` | 2026-11-04 | — | — | 5 min |
| `cloud-shadow-c6` | 2026-11-04 | — | — | 6 min |
| `cirrus-weather` | 2026-11-05 | — | — | 3 min |
| `sun-behind-deck` | 2026-11-05 | — | — | 2 min |
| `cloud-volume-fade` | 2026-11-05 | — | — | 5 min |
| `cloud-glory` | 2026-11-05 | — | — | 3 min |
| `cloud-near-field` | 2026-11-05 | — | — | 3 min |
| `cloud-light-volume` | 2026-11-05 | — | — | 5 min |
| `cloud-fallback` | 2026-11-05 | — | — | 3 min |
| `cloud-shadow-amortise` | 2026-11-05 | — | — | 4 min |
| `mirage-tables` | 2026-11-05 | — | — | 60 s |
| `mirage-sun` | 2026-11-05 | — | — | 3 min |
| `iss-moonset` | 2026-11-05 | — | — | 4 min |
| `venus-aureole` | 2026-11-05 | — | — | 3 min |
| `lite-sky-share` | 2026-11-05 | — | — | 3 min |
| `runway-wear` | 2026-11-05 | — | — | 3 min |
| `season-snow` | 2026-11-05 | — | — | 4 min |
| `snowfall` | 2026-11-05 | — | — | 3 min |
| `ship-shadow-cache` | 2026-11-05 | — | — | 2 min |
| `ortho-delight` | 2026-11-05 | — | — | 3 min |
| `low-cover` | 2026-11-05 | — | — | 4 min |
| `wind-turbines` | 2026-11-05 | — | — | 3 min |
| `detail-scans` | 2026-11-05 | — | — | 4 min |
| `street-lamps` | 2026-11-05 | — | — | 4 min |
| `coast-flight` | 2026-11-05 | 2026-11-05 | vert | 60 s |
| `approach-detail` | 2026-11-05 | 2026-11-06 | vert | 3 min |
| `missile-view` | 2026-11-06 | 2026-11-06 | vert | 2 min |
| `sea-life` | 2026-11-06 | 2026-11-06 | vert | 2 min |
| `war-mode` | 2026-11-06 | 2026-11-06 | vert | 3 min |
| `war-airbase` | 2026-11-06 | 2026-11-06 | rouge | 2 min |
| `aurora-mars` | 2026-11-06 | — | — | 2 min |
| `usa` | 2026-11-06 | 2026-11-06 | vert | 2 min |
| `mapterhorn-world` | 2026-11-06 | — | — | 2 min |
| `usa-landscapes` | 2026-11-06 | — | — | 4 min |
| `nyc-sunset` | 2026-11-06 | 2026-11-06 | vert | 60 s |
| `zones-usa-night` | 2026-11-10 | 2026-11-10 | vert | 6 min |
| `tree-impostors` | 2026-11-11 | 2026-11-11 | vert | 60 s |
| `gargantua-circ` | 2026-11-11 | 2026-11-11 | vert | 2 min |
| `forest-wind` | 2026-11-12 | 2026-11-14 | vert | 3 min |
| `surface-id` | 2026-11-12 | 2026-11-13 | vert | 60 s |
| `title-departure` | 2026-11-12 | 2026-11-12 | vert | 2 min |
| `craft-in-scene` | 2026-11-12 | 2026-11-12 | rouge | 3 min |
| `identity-reject` | 2026-11-12 | 2026-11-12 | vert | 4 min |
| `scene-color` | 2026-11-12 | 2026-11-12 | vert | 2 min |
| `cut-buildings-trees` | 2026-11-12 | 2026-11-13 | vert | 7 min |
| `j2c-bc7` | 2026-11-13 | 2026-11-13 | vert | 3 min |
| `aircraft-save` | 2026-11-13 | 2026-11-15 | vert | 60 s |
| `resume-point` | 2026-11-13 | 2026-11-13 | rouge | 60 s |
| `net-inbound` | 2026-11-13 | 2026-11-13 | vert | 2 min |
| `aircraft-autokeys` | 2026-11-13 | 2026-11-14 | vert | 60 s |
| `modifier-keys` | 2026-11-13 | 2026-11-13 | vert | 60 s |
| `tars-aircraft-tools` | 2026-11-13 | 2026-11-15 | vert | 60 s |
| `hidden-tab` | 2026-11-13 | 2026-11-13 | vert | 2 min |
| `loop-cpu` | 2026-11-13 | 2026-11-13 | vert | 2 min |
| `frame-guard` | 2026-11-13 | 2026-11-13 | rouge | 60 s |
| `view-pose` | 2026-11-13 | — | — | 40 s |
| `instruments-age` | 2026-11-13 | — | — | 40 s |
| `release-all` | 2026-11-13 | 2026-11-15 | vert | 40 s |
| `tars-settings-panel` | 2026-11-13 | 2026-11-13 | vert | 40 s |
| `tars-ear-latency` | 2026-11-13 | 2026-11-13 | vert | 40 s |
| `tars-voice-stream` | 2026-11-13 | 2026-11-13 | vert | 60 s |
| `tars-room` | 2026-11-13 | 2026-11-13 | vert | 30 s |
| `tars-zones` | 2026-11-13 | 2026-11-13 | vert | 40 s |
| `tars-pcd` | 2026-11-13 | 2026-11-13 | vert | 40 s |
| `pwa-update` | 2026-11-13 | 2026-11-13 | vert | 40 s |
| `csp` | 2026-11-13 | 2026-11-13 | vert | 30 s |
| `menu-listeners` | 2026-11-13 | 2026-11-13 | vert | 2 min |
| `quickload` | 2026-11-13 | 2026-11-13 | vert | 30 s |
| `net-slot-state` | 2026-11-13 | 2026-11-13 | vert | 40 s |
| `net-cut` | 2026-11-13 | 2026-11-13 | vert | 60 s |
| `voyage-prewarm` | 2026-11-13 | 2026-11-14 | vert | 3 min |
| `a320-pad` | 2026-11-13 | 2026-11-13 | vert | 60 s |
| `mount-cycle` | 2026-11-13 | 2026-11-13 | vert | 40 s |
| `stuck-keys` | 2026-11-13 | 2026-11-13 | vert | 30 s |
| `craft-switch-config` | 2026-11-13 | 2026-11-13 | vert | 60 s |
| `shift-m` | 2026-11-14 | 2026-11-14 | vert | 40 s |
| `undamaged-flight` | 2026-11-14 | 2026-11-14 | vert | 40 s |
| `hud-clone` | 2026-11-14 | 2026-11-14 | vert | 2 min |
| `journal-once` | 2026-11-14 | 2026-11-14 | vert | 60 s |
| `crew-errors-fr` | 2026-11-14 | 2026-11-14 | vert | 60 s |
| `crew-flood` | 2026-11-14 | 2026-11-14 | vert | 40 s |
| `export-parity` | 2026-11-15 | 2026-11-15 | — | 3 min |
| `sea-marks` | 2026-11-15 | 2026-11-15 | — | 3 min |
| `approach-auto` | 2026-11-15 | 2026-11-16 | vert | 60 s |
| `approach-join` | 2026-11-15 | 2026-11-16 | vert | 3 min |
| `parcours-ville` | 2026-11-15 | 2026-11-16 | rouge | 6 min |
| `takeoff-armed` | 2026-11-15 | 2026-11-15 | vert | 60 s |
| `a320-approach-join` | 2026-11-15 | 2026-11-15 | vert | 10 min |
| `parcours-meteo` | 2026-11-15 | 2026-11-16 | vert | 5 min |
| `jetmap-approach` | 2026-11-15 | 2026-11-16 | vert | 60 s |
| `radar-approach` | 2026-11-15 | 2026-11-16 | vert | 60 s |
| `parcours-debarquer` | 2026-11-15 | 2026-11-16 | vert | 5 min |
| `crew-approach` | 2026-11-15 | 2026-11-16 | vert | 60 s |
| `parcours-reprise` | 2026-11-15 | 2026-11-16 | vert | 2 min |
| `hud-runways-all` | 2026-11-15 | 2026-11-16 | vert | 60 s |
| `parcours-camera` | 2026-11-15 | 2026-11-16 | vert | 4 min |
| `parcours-gpu` | 2026-11-15 | 2026-11-16 | vert | 4 min |
| `parcours-tars` | 2026-11-15 | 2026-11-16 | vert | 60 s |
| `parcours-gpu-salle` | 2026-11-15 | 2026-11-16 | vert | 3 min |
| `fd-approach` | 2026-11-15 | 2026-11-15 | vert | 2 min |
| `approach-wheel` | 2026-11-15 | 2026-11-16 | vert | 60 s |
| `approach-sample` | 2026-11-15 | 2026-11-17 | rouge | 4 min |
| `low-rate-offer` | 2026-11-15 | 2026-11-15 | vert | 60 s |
| `hud-runway-drawn` | 2026-11-16 | 2026-11-16 | rouge | 3 min |
| `takeoff-axis` | 2026-11-16 | 2026-11-16 | rouge | 4 min |
| `earth-cache-witness` | 2026-11-16 | 2026-11-16 | vert | 4 min |
| `earth-cache-sw-witness` | 2026-11-16 | 2026-11-16 | vert | 4 min |
| `free-camera-hold` | 2026-11-16 | 2026-11-16 | rouge | 3 min |
| `sun-shadow-depth` | 2026-11-21 | 2026-11-21 | — | 2 min |
| `obc` | 2026-11-22 | 2026-11-24 | — | 60 s |
| `traffic-free-camera` | 2026-11-24 | 2026-11-24 | — | 5 min |
| `road-pavement-slice` | 2026-11-24 | — | — | 60 s |
| `traffic-runways` | 2026-11-24 | — | — | 7 min |
| `faron-tree-streak` | 2026-11-24 | — | — | 3 min |
| `ship-wake` | 2026-11-24 | — | — | 3 min |
| `strip-wake-slice` | 2026-11-24 | — | — | 60 s |
| `sf-ship-sky` | 2026-11-25 | — | — | 3 min |
| `traffic-labels` | 2026-11-25 | — | — | 3 min |
| `approach-lights` | 2026-11-25 | — | — | 3 min |
| `detail-survey` | 2026-11-25 | 2026-10-28 | — | 6 min |
| `seine-mirror` | 2026-11-25 | — | — | 2 min |
| `waterfront-runways` | 2026-11-25 | — | — | 3 min |
| `airport-view` | 2026-11-26 | 2026-11-26 | vert | 4 min |
| `airport-experience` | 2026-11-27 | 2026-11-28 | — | 2 min |
| `traffic-lamps` | 2026-11-27 | — | — | 60 s |
| `airliner-fx` | 2026-11-27 | 2026-11-27 | — | 4 min |
| `traffic-trails` | 2026-11-27 | — | — | 30 s |
| `airport-klax-live` | 2026-11-29 | 2026-11-29 | — | 13 min |
| `war-fleet` | 2026-12-01 | 2026-12-02 | vert | 5 min |
| `war-fleet-orders` | 2026-12-01 | 2026-12-02 | — | 4 min |
| `war-intercept` | 2026-12-01 | 2026-12-02 | — | 5 min |
| `war-damage` | 2026-12-01 | 2026-12-02 | — | 4 min |
| `war-eject` | 2026-12-01 | 2026-12-02 | — | 3 min |
| `war-dogfight` | 2026-12-01 | 2026-12-02 | — | 4 min |
| `war-cdg` | 2026-12-01 | 2026-12-02 | vert | 4 min |
| `war-france` | 2026-12-01 | 2026-12-02 | — | 5 min |
| `war-mission` | 2026-12-01 | 2026-12-02 | — | 7 min |
| `war-tanker` | 2026-12-01 | 2026-12-02 | — | 5 min |
| `war-texaco` | 2026-12-01 | 2026-12-02 | — | 4 min |
| `war-cargo` | 2026-12-01 | 2026-12-02 | — | 5 min |
| `war-net` | 2026-12-02 | 2026-12-02 | vert | 3 min |
| `war-editor` | 2026-12-02 | 2026-12-02 | vert | 2 min |
| `war-simulate` | 2026-12-02 | 2026-12-02 | vert | 4 min |
| `war-editor-tools` | 2026-12-02 | 2026-12-02 | vert | 2 min |
| `war-eots` | 2026-12-02 | 2026-12-02 | vert | 2 min |
| `war-eots-airliner` | 2026-12-02 | 2026-12-02 | vert | 2 min |
| `war-eots-track` | 2026-12-02 | 2026-12-02 | vert | 2 min |
| `war-eots-tv` | 2026-12-02 | 2026-12-02 | vert | 2 min |
| `war-eots-airport` | 2026-12-02 | 2026-12-02 | vert | 2 min |
| `war-pcd-pages` | 2026-12-02 | 2026-12-02 | vert | 3 min |
| `war-assign` | 2026-12-02 | 2026-12-02 | vert | 3 min |
| `war-pcd-pro` | 2026-12-02 | 2026-12-02 | vert | 2 min |
| `war-pcd-hotas` | 2026-12-02 | 2026-12-02 | vert | 2 min |
| `crew-fcu-plan` | 2026-12-02 | 2026-12-02 | vert | 3 min |
| `crew-tablets` | 2026-12-02 | — | — | 3 min |
| `crew-ecam-fire` | 2026-12-02 | 2026-12-02 | vert | 3 min |
| `crew-fleet-map` | 2026-12-02 | 2026-12-02 | vert | 3 min |
| `crew-lever` | 2026-12-02 | 2026-12-02 | vert | 2 min |
| `crew-3d` | 2026-12-02 | 2026-12-02 | vert | 2 min |
| `airport-lights` | 2026-12-02 | 2026-12-02 | vert | 3 min |
| `luxembourg` | 2026-12-02 | — | — | 5 min |
| `luxembourg-ellx` | 2026-12-02 | — | — | 4 min |
| `luxembourg-prod` | 2026-12-03 | 2026-12-03 | vert | 3 min |
| `luxembourg-corniche` | 2026-12-03 | 2026-12-03 | — | 2 min |
| `luxembourg-grund-refs` | 2026-12-03 | 2026-12-03 | vert | 3 min |
| `luxembourg-adolphe-refs` | 2026-12-03 | 2026-12-03 | vert | 3 min |
| `luxembourg-ponts` | 2026-12-03 | 2026-12-03 | vert | 4 min |
| `luxembourg-relief-charge` | 2026-12-03 | 2026-12-03 | — | 3 min |
| `ranger-shadow-camera` | 2026-12-04 | — | — | 3 min |
| `studio-rv0` | 2026-12-04 | 2026-12-04 | vert | 6 min |
| `studio-rv2` | 2026-12-04 | 2026-12-04 | vert | 5 min |
| `studio-rv7` | 2026-12-04 | 2026-12-04 | vert | 3 min |
| `studio-rv7-jitter` | 2026-12-04 | — | — | 3 min |
| `studio-rv4` | 2026-12-04 | 2026-12-04 | vert | 3 min |
| `studio-rv7-a320` | 2026-12-04 | 2026-12-04 | vert | 3 min |
| `studio-rv7-world` | 2026-12-04 | 2026-12-04 | vert | 6 min |
| `studio-rv8` | 2026-12-04 | 2026-12-05 | vert | 12 min |
| `studio-rv4b` | 2026-12-05 | 2026-12-05 | vert | 4 min |
| `studio-free-camera` | 2026-12-05 | 2026-12-05 | vert | 10 min |
| `sunset-sun-rays` | 2026-12-05 | 2026-12-05 | vert | 8 min |
| `studio-rv3` | 2026-12-05 | 2026-12-05 | vert | 10 min |
| `studio-rv5` | 2026-12-05 | 2026-12-05 | vert | 30 min |
| `studio-rv6` | 2026-12-05 | 2026-12-05 | vert | 25 min |
| `gis-viewer` | 2026-12-05 | 2026-12-06 | vert | 2 min |
| `gis-formats` | 2026-12-05 | 2026-12-05 | rouge | 3 min |
| `gis-models` | 2026-12-05 | 2026-12-05 | vert | 2 min |
| `gis-gltf` | 2026-12-05 | 2026-12-05 | vert | 60 s |
| `gis-eiffel` | 2026-12-05 | 2026-12-07 | vert | 5 min |
| `gis-buildings` | 2026-12-05 | 2026-12-05 | vert | 2 min |
| `gis-alpha` | 2026-12-05 | 2026-12-05 | vert | 70 s |
| `gis-anim` | 2026-12-05 | 2026-12-07 | vert | 3 min |
| `gis-hosted` | 2026-12-05 | 2026-12-05 | vert | 3 min |
| `gis-catalogue` | 2026-12-06 | 2026-12-06 | rouge | 12 min |
| `gis-order` | 2026-12-06 | 2026-12-06 | vert | 2 min |
| `gis-style` | 2026-12-06 | 2026-12-06 | vert | 2 min |
| `gis-select` | 2026-12-06 | 2026-12-06 | vert | 3 min |
| `gis-import` | 2026-12-06 | 2026-12-06 | vert | 3 min |
| `gis-sketch` | 2026-12-06 | 2026-12-06 | vert | 2 min |
| `telescope-aaa-ui` | 2026-12-06 | 2026-12-06 | — | — |
| `telescope-all-services` | 2026-12-06 | 2026-12-06 | — | — |
| `telescope-atlas` | 2026-12-06 | 2026-12-06 | — | — |
| `telescope-deepsky` | 2026-12-06 | 2026-12-06 | — | — |
| `telescope-full-campaign` | 2026-12-06 | 2026-12-06 | — | — |
| `telescope-grids-clean` | 2026-12-06 | 2026-12-06 | — | — |
| `telescope-multilayer-fits` | 2026-12-06 | 2026-12-06 | — | — |
| `gis-flight` | 2026-12-06 | 2026-12-06 | vert | 2 min |
| `gis-planetary` | 2026-12-06 | 2026-12-06 | — | — |
| `flight-transitions-fuzz` | 2026-12-07 | 2026-12-07 | — | 40 s |
| `verify-monitor` | 2026-12-08 | 2026-12-08 | vert | 40 s |
| `gpu-loss-browser` | 2026-12-09 | 2026-12-09 | vert | 60 s |
| `gpu-loss-reload` | 2026-12-09 | 2026-12-09 | vert | 60 s |
| `topbar-crafts` | 2026-12-09 | 2026-12-09 | vert | 60 s |
| `a320-klax-landing` | 2026-12-09 | 2026-12-10 | rouge | 8 min |
| `klax-scene-heap` | 2026-12-09 | 2026-12-09 | vert | 6 min |
| `drone-track` | 2026-12-10 | 2026-12-10 | vert | 5 min |
| `drone-play` | 2026-12-10 | 2026-12-10 | vert | 4 min |
| `drone-photos` | 2026-12-10 | 2026-12-10 | vert | 8 min |
| `drone-scan` | 2026-12-10 | 2026-12-12 | rouge | 10 min |
| `drone-model` | 2026-12-10 | 2026-12-10 | vert | 3 min |
| `drone-flight` | 2026-12-10 | 2026-12-10 | vert | 3 min |
| `drone-radio` | 2026-12-10 | 2026-12-10 | vert | 3 min |
| `drone-crash` | 2026-12-11 | 2026-12-11 | rouge | 4 min |
| `drone-pad` | 2026-12-11 | 2026-12-11 | rouge | 3 min |
| `drone-air` | 2026-12-11 | 2026-12-11 | vert | 3 min |
| `drone-tune` | 2026-12-11 | 2026-12-11 | vert | 2 min |
| `drone-photo` | 2026-12-11 | 2026-12-11 | vert | 2 min |
| `drone-families` | 2026-12-11 | 2026-12-11 | vert | 3 min |
| `drone-race` | 2026-12-11 | 2026-12-11 | vert | 6 min |
| `drone-lessons` | 2026-12-11 | 2026-12-11 | vert | 4 min |
| `drone-room` | 2026-12-11 | 2026-12-11 | vert | 6 min |
| `drone-journey` | 2026-12-11 | 2026-12-11 | vert | 9 min |
| `title-drone` | 2026-12-11 | 2026-12-13 | vert | 3 min |
| `drone-photo-yaw` | 2026-12-13 | 2026-12-13 | vert | 2 min |
| `edmunds-ranger` | 2026-12-14 | 2026-12-14 | — | — |

## 3. Mesures et sondes endormies : à archiver, sauf besoin dit (39)

| Fichier | Né le | Dernier lancement connu | Verdict | Durée écrite |
|---|---|---|---|---|
| `scenery-bench` | 2026-10-11 | — | — | 10 min |
| `sea-cost` | 2026-10-15 | 2026-10-15 | vert | 60 s |
| `cost-view` | 2026-10-16 | — | — | 10 min |
| `perf-suite` | 2026-10-16 | — | — | 10 min |
| `flight-quality` | 2026-10-16 | — | — | 10 min |
| `boot-debug` | 2026-10-16 | — | — | 10 min |
| `compile-time` | 2026-10-16 | — | — | 10 min |
| `raster-diagnose` | 2026-10-21 | — | — | 10 min |
| `sea-depth-probe` | 2026-10-21 | — | — | 10 min |
| `wake-probe` | 2026-10-21 | — | — | 10 min |
| `lightning-probe` | 2026-10-21 | — | — | 10 min |
| `diag-boot` | 2026-10-22 | — | — | 10 min |
| `hlod-cost` | 2026-10-23 | 2026-10-23 | vert | 12 min |
| `raster-pulse` | 2026-10-25 | 2026-10-25 | vert | 3 min |
| `moon-telescope` | 2026-10-25 | 2026-10-25 | vert | 6 min |
| `probe-coarse` | 2026-10-27 | — | — | 6 min |
| `planets-ab` | 2026-10-29 | 2026-10-31 | vert | 60 s |
| `tile-memory` | 2026-11-02 | — | — | 3 min |
| `look-profile` | 2026-11-03 | — | — | 2 min |
| `refr-cost` | 2026-11-04 | — | — | 3 min |
| `air-ms` | 2026-11-04 | — | — | 5 min |
| `air-cost` | 2026-11-04 | — | — | 3 min |
| `coast-cost` | 2026-11-05 | — | — | 2 min |
| `magnetosphere-diagram` | 2026-11-06 | 2026-11-06 | vert | 2 min |
| `sea-sparkle-probe` | 2026-11-12 | 2026-11-12 | vert | 3 min |
| `j2-probes` | 2026-11-12 | 2026-11-14 | vert | 4 min |
| `fps-truth` | 2026-11-13 | 2026-11-13 | rouge | 50 s |
| `autosave-cost` | 2026-11-13 | 2026-11-13 | vert | 60 s |
| `a320-du-cost` | 2026-11-14 | 2026-11-14 | vert | 2 min |
| `hitch-probe` | 2026-11-16 | 2026-11-16 | vert | 2 min |
| `j8-envelope-bench` | 2026-11-16 | 2026-11-16 | rouge | 8 min |
| `j8-scenery-profile` | 2026-11-16 | 2026-11-16 | vert | 6 min |
| `paris-routes-cost` | 2026-11-24 | — | — | 5 min |
| `paris-street-shadows` | 2026-11-25 | — | — | 2 min |
| `traffic-cost` | 2026-11-25 | — | — | 2 min |
| `airport-klax-audit` | 2026-11-29 | 2026-11-29 | — | 60 s |
| `ui-layout-audit` | 2026-12-06 | 2026-12-08 | vert | 35 s |
| `cloud-forms` | 2026-12-13 | 2026-12-13 | vert | 6 min |
| `edmunds-perf-clouds` | 2026-12-14 | 2026-12-14 | — | 10 min |

## 4. Films et captures endormis : à garder s'ils refont un film publié (34)

| Fichier | Né le | Dernier lancement connu | Verdict | Durée écrite |
|---|---|---|---|---|
| `photo-video` | 2026-10-12 | 2026-10-14 | — | 20 min |
| `school-demos` | 2026-10-18 | 2026-10-17 | rouge | 20 min |
| `crew-demo-space` | 2026-10-18 | 2026-10-21 | vert | 20 min |
| `a320-cine` | 2026-10-22 | 2026-10-23 | vert | 2 min |
| `sky-showcase` | 2026-10-28 | 2026-10-28 | vert | 60 s |
| `war-cinema` | 2026-12-01 | — | — | 3 min |
| `airport-film` | 2026-12-02 | 2026-12-02 | vert | 5 min |
| `promo-engine` | 2026-12-02 | 2026-12-03 | vert | 10 min |
| `promo-poi` | 2026-12-02 | 2026-12-03 | vert | 6 min |
| `promo-voltige` | 2026-12-02 | 2026-12-03 | vert | 7 min |
| `promo-bridges` | 2026-12-02 | 2026-12-03 | rouge | 6 min |
| `promo-carrier` | 2026-12-02 | 2026-12-03 | vert | 8 min |
| `promo-combat` | 2026-12-02 | 2026-12-03 | vert | 8 min |
| `promo-formation` | 2026-12-02 | 2026-12-02 | vert | 8 min |
| `promo-lowlevel` | 2026-12-02 | 2026-12-02 | vert | 8 min |
| `promo-runway` | 2026-12-02 | 2026-12-03 | vert | 8 min |
| `promo-airliner` | 2026-12-03 | 2026-12-04 | vert | 10 min |
| `promo-cockpit` | 2026-12-03 | 2026-12-03 | vert | 8 min |
| `promo-editor` | 2026-12-03 | 2026-12-02 | vert | 10 min |
| `promo-mission` | 2026-12-03 | 2026-12-03 | vert | 12 min |
| `promo-valley` | 2026-12-03 | 2026-12-02 | vert | 8 min |
| `promo-gargantua` | 2026-12-03 | 2026-12-04 | vert | 6 min |
| `promo-planets` | 2026-12-03 | 2026-12-04 | vert | 20 min |
| `promo-ranger` | 2026-12-03 | 2026-12-04 | vert | 30 min |
| `promo-war` | 2026-12-03 | 2026-12-04 | vert | 15 min |
| `promo-world` | 2026-12-03 | 2026-12-04 | vert | 15 min |
| `promo-mars` | 2026-12-03 | 2026-12-05 | vert | 6 min |
| `promo-moon` | 2026-12-03 | 2026-12-03 | vert | 6 min |
| `promo-airport` | 2026-12-04 | 2026-12-04 | rouge | 5 min |
| `promo-dock-endurance` | 2026-12-04 | — | — | 12 min |
| `promo-dock-iss` | 2026-12-04 | — | — | 12 min |
| `promo-dock-iss-gap` | 2026-12-05 | — | — | 6 min |
| `promo-sky` | 2026-12-05 | 2026-12-05 | vert | 15 min |
| `topbar-capture` | 2026-12-09 | 2026-12-09 | vert | 2 min |

## 5. Jalons anciens ou sans assertion : à archiver (26)

| Fichier | Né le | Dernier lancement connu | Verdict | Durée écrite |
|---|---|---|---|---|
| `s1-missions` | 2026-10-16 | — | — | — |
| `j2-page-camera` | 2026-11-12 | — | — | 4 min |
| `j2-contact-camera` | 2026-11-12 | 2026-11-12 | vert | 4 min |
| `j2-cover` | 2026-11-13 | 2026-11-13 | vert | 6 min |
| `j7-approach-ground` | 2026-11-16 | 2026-11-16 | vert | 3 min |
| `j7-first-kernel` | 2026-11-16 | 2026-11-16 | vert | 2 min |
| `j7-f1-return` | 2026-11-16 | 2026-11-16 | vert | 2 min |
| `j7-weather-arrival` | 2026-11-16 | 2026-11-16 | vert | 3 min |
| `j7-placement-arrival` | 2026-11-16 | 2026-11-16 | vert | 3 min |
| `j8-silhouettes` | 2026-11-16 | — | — | 4 min |
| `j8-cells` | 2026-11-16 | 2026-11-16 | vert | 2 min |
| `j8-far-layer` | 2026-11-16 | 2026-11-16 | vert | 8 min |
| `j8-zone-cells` | 2026-11-16 | 2026-11-16 | vert | 15 min |
| `j8-overture-cells` | 2026-11-16 | 2026-11-16 | rouge | 4 min |
| `j8-water` | 2026-11-16 | 2026-11-16 | vert | 12 min |
| `j8-corridor-levels` | 2026-11-16 | 2026-11-16 | vert | 10 min |
| `j8-zone-paris` | 2026-11-16 | 2026-11-17 | vert | 0 s |
| `j8-street-cells` | 2026-11-16 | 2026-11-16 | vert | 60 s |
| `j8-street-far` | 2026-11-16 | — | — | 5 min |
| `j8-mesh-cells` | 2026-11-16 | 2026-11-17 | vert | 60 s |
| `j8-wms-spacing` | 2026-11-16 | 2026-11-16 | vert | 60 s |
| `j8-far-track` | 2026-11-17 | 2026-11-17 | vert | 4 min |
| `j8-near-cells` | 2026-11-17 | — | — | 5 min |
| `j8-forest-cells` | 2026-11-17 | 2026-11-17 | vert | 60 s |
| `j9-reference` | 2026-11-20 | 2026-11-20 | — | 6 min |
| `j9-models` | 2026-11-20 | — | — | 60 s |
