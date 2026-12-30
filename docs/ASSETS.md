# Assets and repository size

The repository keeps the app's older binaries in plain Git and, since 13 October 2026, the ones rebuilt
or added often in Git LFS (below). About 390 MB of binaries are tracked in Git and 130 MB in LFS at the
head of main (`bun scripts/check-repo-size.ts` gives today's figures), and the site
GitHub Pages serves is made of them: Pages' limit is 1 GB for the whole deployment (the root alone since
the previews left Pages on 2026-11-10, [DEPLOY.md](DEPLOY.md)).

## Where the packs come from

Each binary under `assets/` is the output of a script, from a source kept outside the repository
(git-ignored, see `.gitignore`):

| Directory | Built by | From |
| --- | --- | --- |
| `assets/earth/ktx2`, `assets/planets/ktx2` | `scripts/build-ktx2.ts` | the colour maps, `basisu` |
| `assets/earth/relief-*.bin` | `scripts/build-earth-relief.py` | NOAA ETOPO 2022 (`assets/etopo/`) |
| `assets/earth-surface/v1` | `bun run build:earth-surface` | ESA WorldCover 2021 + Sentinel-2 COGs ([README](../assets/earth-surface/README.md): Python, basisu 2.50.0) |
| `assets/planets-hd` | `scripts/build-jupiter.ts`, `scripts/build-dem.py` | mission imagery, LOLA / MOLA (`assets/tex/`, `assets/dem/`) |
| `assets/ephemeris` | `scripts/build-ephemeris.ts` | NAIF kernels (`assets/kernels/`, `assets/nasaSolar/`) |
| `assets/sky`, `assets/etoiles` | `scripts/build-sky.ts`, `scripts/build-constellations.ts` | NASA SVS Deep Star Maps, HYG |
| `assets/ranger`, `assets/endurance`, `assets/lander` | `scripts/build-ranger.ts`, `build-endurance.ts`, `build-lander.ts`, `build-cockpit.ts` | the supplied models (git-ignored folders) |
| `assets/iss` | `scripts/build-iss.py` (Blender) | NASA's ISS2.glb |
| `assets/f35` | `scripts/build-f35.py` (Blender), `scripts/build-f35-maps.py` | the F-35 GLB ([README](../assets/f35/README.md), git-ignored `assets/airplanes/`) |
| `assets/character` | `scripts/build-astronaut.ts` | the licensed astronaut ([README](../assets/character/README.md)) |
| `assets/a320` | `scripts/build-a320.py`, `build-a320-maps.py`, `build-a320-cockpit.py`, `build-a320-sounds.py` (Blender, Python) | FlightGear's A320-family, rev. `fec1ecba`, GNU GPL v2 ([README](../assets/a320/README.md), `LICENSE`) |
| `assets/traffic` (`a320`, `crj900`, `cargo`, `tanker`, `ferry`, `trawler`, `sailboat`, `frigate`) | `scripts/build-airliners.ts`, then `scripts/whiten-airliner-maps.py` (the airliners' maps: their original schemes painted white — the livery's colours laid on by `ship.wgsl` `trafficPaint`, `src/traffic/livery.ts`) and `scripts/build-traffic-gear.ts` (their landing gear: the game's FlightGear A320's legs, GNU GPL v2 — `assets/a320/README.md` —, simplified by meshoptimizer and baked into `a320.bin` and `crj900.bin`, materials 55–58; the CRJ's stubs of its cut gear removed; 24 Nov 2026); `build-ships.py` (Blender) then `build-ships.ts` | the supplied A320 GLB, CRJ-900 OBJ and container ship FBX (git-ignored `assets/porte-avion/`; their licences as supplied, not recorded here); the airliners' gear from `assets/a320/a320.bin`; the ferry, trawler, sailing boat and frigate drawn by `build-ships.ts` |
| `assets/traffic` (`mrtt`, `drogue`, `probe`, `lamp-*`) | `scripts/build-tanker.ts` | the A320's mesh repainted, the pods, hose and probe procedural |
| `assets/traffic` (`gs-*`) | `scripts/build-a320-services.py` | FlightGear's `Models/Services` (GNU GPL v2; the tug after XPGoodWay's) |
| `assets/traffic` (`msl-*`, `gu-*`) | `scripts/build-missiles.ts`, `scripts/build-ground-units.ts` | procedural (no licence to carry) |
| `src/game/war-routes.json` (the war's convoys' roads: Route Napoléon D 4085, D 14 by Cuers-Pierrefeu) | `scripts/build-war-routes.ts` (OpenFreeMap's vector tiles, `transportation_name`) | © OpenStreetMap contributors, ODbL — credited with the scenery's |
| `assets/carriers` | `scripts/build-carriers.py` (Blender) then `build-carriers.ts` | the supplied carrier models (git-ignored `assets/porte-avion/`; licences as supplied, not recorded here) |
| `assets/runways/v1` | `scripts/build-runways.ts` | OurAirports (public domain; `assets/runways/raw/`, git-ignored) |
| `assets/approaches/v1` | `scripts/build-approaches.ts` | FlightGear's `nav.dat` (Robin A. Peel, cycle 2013.10, **GNU GPL v2 or later** — its header kept in `index.json`'s credit; `assets/approaches/raw/`, git-ignored, from `fgdata/Navaids`): the world's ILS tied to our runways — 3 259 of 3 501 localizers (2 750 by name, 509 by geometry: runways renumbered since 2013), 242 left out and listed in `report.json`; ~660 KB of JSON in 454 tiles. Rebuilt by the script; nav.dat stays at 2013 while no newer free worldwide source exists (none found on 15 Nov 2026: OurAirports' and BlueSky's navaids have no localizers). **AP0b (15 Nov 2026): the FAA's CIFP**, cycle 2611 (effective 29 Oct 2026; `assets/approaches/raw/CIFP_261029.zip`, git-ignored, from [the FAA's download page](https://www.faa.gov/air_traffic/flight_info/aeronav/digital_products/cifp/download/), read by `scripts/cifp.ts`): **public domain** (FAA: « all digital products published by the FAA are in the public domain »), its agreement's two conditions kept — **not for real navigation** (said in the game's credits and here) and **the FAA's error notes relayed**: the cycle's archive carries none (its `IN_CIFP.txt` only lists the procedures included); the FAA's CIFP pages refuse an automated read (HTTP 403, 15 Nov 2026): their notices for this cycle are to be read by hand at the next update; a note published for a cycle goes here and in the game's credits. 9 629 of its 10 171 approaches read (496 circling ones without a runway, 35 back courses, 10 without a placed first fix left out; HF/PI → HM, VI/CI/FC → CF, AF → RF counted in `report.json`), 9 568 tied to our runways (by code, small fields by K + their identifier, 336 on an end renamed or without its side letter at ours — the same course within 20°), 61 left out and listed. The tiles grow to 6.4 MB of JSON in 473 tiles. **N2 (26 Nov 2026): its SIDs and STARs** (sections PD, PE; engine-out SIDs left out): 4 132 procedures of 755 US airports, one file per airport in `v1/procs/<ident>.json` (3.4 MB of JSON, ~0.6 MB gzipped), fetched when the A320's MCDU DEPARTURE/ARRIVAL pages ask (`src/world/terminals.ts`). To update: download the new cycle's zip into `raw/`, rerun the script. **A game's data, never for real navigation** |
| `assets/detail` | `scripts/build-detail-scans.py` | five ambientCG materials (CC0), basisu UASTC |
| `assets/noise` | `scripts/build-blue-noise.ts` | procedural (void-and-cluster, deterministic seeds) |
| `assets/lux/bridges/lux-bridges-<hash>.bin` | `scripts/build-lux-bridges.ts` (télécharge une fois le zip LOD3 dans `~/Documents/DEV/earth-data/`) | ACT Luxembourg CC0 (« Modèles 3D des ponts », LOD3 2019) — les 51 ouvrages relevés (pont Adolphe, Passerelle, pont Rouge, et depuis LU-V les 48 autres : barrages, autoroutes, ponts du Grund, passerelles ; leur catalogue généré `src/system/bridge-survey-lux.ts`) (KNM1, `src/system/notable-mesh.ts`, 6,1 Mo), dans le bundle de la page (`notable-mesh-url.ts`), remis au worker du décor |
| `assets/lux/manifest.json` | `scripts/build-lux-trees.ts`, `build-lux-buildings.ts`, `build-lux-structures.ts` | ACT Luxembourg CC0 (`lidar-2024-arbres`, `BD-L-Bati3D 2023`, lignes HT) — cellules adressées par empreinte servies par `/data/lux/` (`lux-data` dans `deploy/compose.yml` & `deploy/nginx.conf`, PLAN-LUXEMBOURG-AAA LU-H) |
| `assets/title`, `assets/scenes` | `scripts/build-title-maps.py`, `title-art.ts`, `logo-render.ts`, `scene-thumbs.ts` | the game's own maps and renders |
| `assets/lens/lensdirt.jpg` | — (a copy) | the texture pack's `assets/tex/base/lensdirt-low.jpg` (git-ignored; used since c4443ece, 4 Oct 2026, versioned by 2e80e8a3); **its author and licence not recorded** — the pack's `credits.txt` does not name it: to be traced or replaced |

Most craft and traffic meshes share one format (the `.bin` "TRFC" / the craft's: a 40-byte header, 8 or 10 interleaved floats a
vertex, 32-bit indices — gzipped on the wire by Pages and the server); the F-35, the A320, the ISS and the astronaut have their own. Their compression and levels of detail by meshoptimizer were evaluated on
14 Nov 2026 ([FICHE-J3-6-MESHOPT](progress/j3/FICHE-J3-6-MESHOPT-2026-11-14.md): lossless encoding −5 % over gzip in all, the simplifier
≤ 0.07 % error at half the triangles); not adopted — PLAN-J3 question 4.

`docs/img`, `docs/video` and `docs/perf` hold captures, the gallery's videos and the benchmark's
reports. Each script's header says how to run it again.

## Why the history grows

The regional surface packs are content-addressed: each page's file name carries the hash of its bytes
(`0-0-8f5d4c86.ktx2`), so that no browser cache or tile cache ever serves an old page under a new
manifest. The price: a rebuild that changes any byte — new imagery, a new encoder version, other
flags — writes new names, and the old files stay in Git's history for good. One region is about 16 MB:
each rebuild of both pilot regions adds about 30 MB to every clone. The same holds for any binary
rewritten in place. Rebuild a pack only to change it, with the pinned encoder (the build script
refuses another `basisu` version).

## The guards

- **`bun scripts/check-repo-size.ts [--base <rev>]`** — every binary Git tracks at HEAD (Git's own
  detection: `git ls-files --eol`), summed: a warning past 650 MB, a failure past 700 MB (560 / 600 until 15 Nov 2026, raised by Sam's decision, audit QA-03). With a base,
  each binary blob the change adds or rewrites: a failure for one over 8 MB, a warning when they come
  to more than 20 MB together. Locally, before a push: `bun scripts/check-repo-size.ts --base origin/main`.
  The CI runs it with `--base HEAD^1` (a pull request against its base; a push, its last commit
  against the one before — the total catches the rest). Raising a budget is a change to that file, in
  the same commit as the binary that needs it, where a review sees it.
- **The Pages site** (`.github/workflows/pages.yml`, "Assemble the site"): past 800 MB a warning; past
  900 MB with the preview, the preview is left out and the site deploys with main alone; main alone
  past 900 MB fails before anything is deployed.
  **Left out of the Pages site (20 Dec 2026, Sam: main alone came to 913 MB)**: the films no page of the site shows
  (`scripts/build-pages.ts`, the giants' wind films among them — they stay in `docs/video`), and the GIS samples marked
  `offPages` (`src/gis/samples.ts`: the monuments' KMZ, 34.6 MB; since 30 Dec 2026, 900.96 MB with the near sea, the Mars rover's, 8.5 MB;
  the Eiffel Tower, 11.3 MB, loaded at the first launch, stays: Sam's choice, the next to go if the site needs it), removed by "Assemble the site". The page fetches such a
  sample from the game's server (samlepirate.org) when its own origin answers 404 — the same build's file by its hashed name,
  served there to other origins (`deploy/nginx.conf`); the server's image takes it back from main's build (the server job).
  **Since 27 Dec 2026** (944 MB with the Space Shuttle, 871 without it) the on-board computer's Debian image too
  (`obc/debian.erofs`, 77.8 MB since unkernel 0.3.0): `src/obc/distro-url.ts`, `tests/obc-distro-url.test.ts`; Alpine, the default, stays.
- **The craft guides' pictures too (29 Dec 2026, Sam)**: `docs/guides/img/` (AVIF, Git LFS) stays out of the Pages site; `docs/guides/guide.js` takes from
  samlepirate.org a picture its own site does not have, `deploy/nginx.conf` serves them to other origins, never cached a year.
  The Service Worker does not keep that copy (`src/pwa/rules.ts`: another origin's file passes); offline on the Pages site
  the sample rests on the GIS project's own copy (not checked). Witness: `tests/gis-samples-offpages.test.ts`.

Each app's URLs are relative to its own directory — its bundle, workers, Service Worker precache and
scope — and Pages serves no links, so the root's and the preview's builds were two copies: past 1 GB
together once main alone came to 500 MB (16 October 2026). The preview's hashed binaries that main has
byte for byte — named by their content: the textures, meshes, maps, none of them precached — are now
left to main's copy, the preview's own code (its directory's top level) pointing at them as `../x`; one
named any other way there, or in a subdirectory (the crew's, the docs' pages), or nowhere, is kept. The
preview comes to some 100 MB beside main (the run's summary says how many were left).

## Git LFS

`.gitattributes` puts these in Git LFS (decided 13 October 2026): the regional surface packs
(`assets/earth-surface/v1/**`: content-addressed, a rebuild writes new names), the licensed astronaut
(`assets/character/*.ktx2`, `*.bin`), the F-35 (`assets/f35/*.ktx2`, `*.bin`: rebuilt as its parts grow), the docs' captures (`docs/img/**` png, jpg, webp) and the
gallery's videos (`docs/video/*.mp4`). A rebuild of those no longer grows every clone: Git keeps a
pointer, the object goes to GitHub's LFS store.

- **1 December 2026 (Sam's decision: « fichiers en LFS »)**: the progress captures (`docs/progress/**` png, jpg, webp, gif, mp4 —
  every lot adds some, the app never loads them) and the carriers' meshes (`assets/carriers/*.bin`: the Charles de Gaulle comes with
  PLAN-GUERRE-AAA W7) moved to LFS — 305.5 MB, 1 515 files, the Git binaries from 699.9 MB (the budget reached: W5's push refused at
  700.1 MB) to some 394 MB. The history keeps their earlier blobs (not rewritten).
- **27 December 2026 (the site near its limit: 882 of 900 MB, the H145 adds 24)**: the six meshes stored as they were built —
  `assets/carriers/{ford,implacable,kiev}.bin`, `assets/traffic/{cargo,tanker,gs-tug}.bin` — are gzipped (27.5 → 8.6 MB, the same bytes once
  read: `src/util/inflate.ts` knows them by their first two bytes), by their build scripts too. The three interactive cockpits' normals
  and baked shade are rounded before gzip (`scripts/a320/compact.py`: 1/256, 1/64 — under what the picture shows): A320 13.2 → 9.3 MB, Shuttle
  15.1 → 11.4 MB, H145 1.0 → 0.8 MB. The players' downloads shrink by as much.
- **27 December 2026, the EC130 (`assets/ec130/`, 11 MB)**: built by `scripts/build-ec130.py` (Blender), `scripts/build-ec130-maps.py` and
  `scripts/build-ec130-cockpit.py` from FlightGear's (GPL v2 or later — [its README](../assets/ec130/README.md)); the sources stay out of the
  repository. The tools shared with the H145: `scripts/heli/`.
- **5 December 2026 (PLAN-GIS-VIEWER-AAA G4-3D)**: the GIS viewer's examples (`assets/gis-samples/*.kmz`, built by
  `scripts/build-gis-samples.ts`) in LFS — the Eiffel Tower 11.3 MB (CC BY 4.0, shatlykxfree on Sketchfab; its credit in the KML and in
  `src/gis/samples.ts`). Their sources (`assets/<folder>/scene.gltf`, `scene.bin`: 29 MB for the tower) stay out of the repository,
  fetched by hand from the page the script names.
- **19 December 2026** — The world's lighthouses (`assets/lighthouses/v1/`, PLAN-PHARES-AAA) are built by `bun scripts/build-lighthouses.ts` from frozen sources in `assets/lighthouses/sources/`: OpenStreetMap `man_made=lighthouse` and light nodes (© OpenStreetMap contributors, [ODbL 1.0](https://www.openstreetmap.org/copyright)) fused with Wikidata (CC0). The fused base is shipped under ODbL.
- **7 December 2026** — [OSM tower cranes](../assets/gis-samples/osm-tower-cranes.kmz) uses nine procedural animated GLBs (seven forms plus paint variants) and a KML generated from the [bundled OSM snapshot](../assets/gis-samples/osm-tower-cranes.json). Run `bun scripts/build-gis-cranes.ts` to rebuild it. The snapshot and KML data are credited to © OpenStreetMap contributors under [ODbL 1.0](https://www.openstreetmap.org/copyright).
- **20 December 2026** — [Monuments of the World](../assets/gis-samples/world-monuments.kmz) ([MONUMENTS.md](MONUMENTS.md)), built by
  `bun scripts/build-gis-monuments.ts` in LFS: one KML placing one GLB per monument on its OSM footprint (the frozen
  [snapshot](../assets/gis-samples/world-monuments.json), © OpenStreetMap contributors, [ODbL 1.0](https://www.openstreetmap.org/copyright)).
  Each is made from a textured Sketchfab model under [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/), modified: cut to the
  monument, simplified, its pictures baked into one picture (Blender) encoded as KTX2 (basisu), scaled to its documented size and
  placed. Each credit is in its placemark's description and `model_*` fields. Their sources
  (`assets/monument-sources/tex/<file>.glb` and `.json`) stay out of the repository, fetched by hand from these pages:

  | Monument | Model | Author |
  |---|---|---|
  | Great Pyramid of Giza (Khufu) | [The Great Pyramid of Giza](https://sketchfab.com/3d-models/the-great-pyramid-of-giza-4a251113722f4d969b6cf2ca5f35c502) | ianicolo |
  | Pyramid of Menkaure | [Pyramid of Menkaure, Giza pyramid complex, Egypt](https://sketchfab.com/3d-models/pyramid-of-menkaure-giza-pyramid-complex-egypt-b03835b1723c4395a50d0a8c54861c6b) | PolarNick239 |
  | Great Sphinx of Giza | [The Great Sphinx of Giza - Egypt](https://sketchfab.com/3d-models/the-great-sphinx-of-giza-egypt-f169dbe7974648babe327179091e0ee3) | Chenzoss |
  | Elizabeth Tower (Big Ben) | [Clock Tower (Big Ben)](https://sketchfab.com/3d-models/clock-tower-big-ben-9a1c691fac774bcca4e2ba565c4c9d9b) | noears6 |
  | Christ the Redeemer | [Christ the Redeemer](https://sketchfab.com/3d-models/christ-the-redeemer-d76206f318d14425ad12c18bf0d02ccc) | McKinneyPublicLibrary |
  | Brandenburg Gate | [Brandenburg Gate (9 Mb)](https://sketchfab.com/3d-models/brandenburg-gate-9-mb-012f2cb87cfa47029808063da072ad5c) | Res1n |
  | Taj Mahal | [TAJ MAHAL](https://sketchfab.com/3d-models/taj-mahal-4492a2b361ac467bb1450aa30845bc79) | aryadalvi21 |
  | Hagia Sophia | [Hagia Sophia (Ayasofya-i Kebir Camii) 3D Model](https://sketchfab.com/3d-models/hagia-sophia-ayasofya-i-kebir-camii-3d-model-04b270ff57b34b10a787eadb7081366e) | mikaillbayramm18 |
  | Sagrada Família | [Sagrada Familia](https://sketchfab.com/3d-models/sagrada-familia-a53f0cde8a774dcd8e85831218e14e3a) | vmmaniac |
  | Cologne Cathedral | [Cologne Cathedral](https://sketchfab.com/3d-models/cologne-cathedral-200bac005a2e42458e64060d9719cd06) | shahriyarshahrabi |
  | Saint Basil's Cathedral | [St. Basil's Cathedral, Moscow (night lit)](https://sketchfab.com/3d-models/st-basils-cathedral-moscow-night-lit-0d82df8af1de4de5b15ab5a63ed64276) | Dimitera |
  | Arc de Triomphe | [Arc de Triomphe, Paris (with texture)](https://sketchfab.com/3d-models/arc-de-triomphe-paris-with-texture-f5096afb1a3345e2bf1a82231d9f89c4) | HoangHiepVu |
  | Stonehenge | [Stonehenge England - VR](https://sketchfab.com/3d-models/stonehenge-england-vr-7e7febabef2045a68755cc39c8c7c91f) | hermes3 |
  | Sydney Opera House | [Sydney Opera House](https://sketchfab.com/3d-models/sydney-opera-house-317b2d540f0a4f7e8d87dd3b0372712d) | Nickardiamond |
  | Colosseum | [Colosseum](https://sketchfab.com/3d-models/colosseum-e749705838044be78ced42205f9f9dda) | Carlos.Maciel |
  | El Castillo (Temple of Kukulcán) | [Pyramid 2.0](https://sketchfab.com/3d-models/pyramid-20-99f974856bf0444994bbe080fe9151a6) | Mirfen |
  | Notre-Dame de Paris | [Notre Dame de Paris](https://sketchfab.com/3d-models/notre-dame-de-paris-cbe2bbde869c4139912ce2cc35567d2c) | copybrian |
  | Burj Al Arab | [Burj Al Arab](https://sketchfab.com/3d-models/burj-al-arab-31fe8830913b47b5b975105c7516d897) | DespairArc7708 |
  | Tokyo Tower | [Tokyo Tower](https://sketchfab.com/3d-models/tokyo-tower-4f667743965e4260b451ad38efcc3712) | Void.com |
  | Borobudur | [Candi Borobudur](https://sketchfab.com/3d-models/candi-borobudur-d42b4ad2e4fd443e838df1d8df1830d0) | pixforge.id |
  | Florence Cathedral (Santa Maria del Fiore) | [Santa Maria Del Fiore](https://sketchfab.com/3d-models/santa-maria-del-fiore-28cab827851a4cdd9cc20af998429bd9) | ishan.bs2015 |
  | Angkor Wat | [Angkor Wat](https://sketchfab.com/3d-models/angkor-wat-be70b89f9c264fc19d63dca2ae78b224) | 333DDD-oficial |
- **Setting up a clone**: `git lfs install` once per machine (Homebrew: `brew install git-lfs`), then
  `git lfs pull` in a clone made before. Without it the files are their pointers (a few lines of text):
  the app shows no regional surface, no astronaut. kerr-mini has no git-lfs yet — its clone pulled by
  `scripts/remote.ts` gets pointers; the remote runs are not affected (they run on the copy sent from
  here, with the real files).
- **The CI** (`pages.yml`): each checkout lists its LFS objects, restores them from the Actions cache
  keyed by their ids and runs `git lfs pull` — the objects are downloaded only when they change
  (GitHub's LFS bandwidth quota).
- **The guard**: `check-repo-size.ts` counts the LFS objects apart (a warning past 800 MB: GitHub's LFS
  quotas) — they are not in the Git binaries' 700 MB.
- **The history**: the objects committed before the switch stay in Git's history (about 96 MB); taking
  them out means rewriting main's history (`git lfs migrate import --everything`) and a force-push —
  not done.

## Later: a bucket

When the site's 1 GB binds, the content-addressed packs can leave Pages: `manifest.json` stays in Git,
and `scripts/build-pages.ts` fetches each file named there (checking its hash) into `_site/` from a
release or a bucket. The hashes make the files immutable, so any static host or CDN can keep them.

**Where — decided (Sam, 12 November 2026, audit D13): on Sam's server**, not as a GitHub release. (On 10 November the
options were samlepirate.org, a GitHub release, or Sam's other server running Portainer.) Why a release was set aside
(analysis of 12 November): its downloads redirect to a GitHub storage host that sends no CORS header, so the game could not
`fetch()` them from samlepirate.org — the CI would still have to copy them into `_site/`, freeing Git but neither the Pages
site nor the Docker image; Sam's server can serve them to the game itself, same origin or with headers we set. **Not built
yet**: which of Sam's servers and under which URL, how the CI and the lab machines (this Mac, kerr-mini, louis-pc) upload and
fetch them (the `manifest.json` above, hashes checked), and which families leave Git first, are for the lot that does it.
The rule kept: a file once published is never replaced nor deleted (an older commit, an A/B between commits, still names
it). The trigger is the Git budget, not only Pages': on
10 November the tracked binaries came to 591.6 MB of the 600 MB that `check-repo-size` allowed; on 15 November to 600.0 MB, a
140 KB capture refused at the push. Sam raised the budget to 700 MB (warning at 650) the same day (audit QA-03): a respite of
100 MB, not a plan — Pages still caps the site at 1 GB. Until the plan above is built, a new heavy binary goes to Git LFS.

## J9 shared tree geometry (20 November 2026)

`assets/vegetation/trees-v1.json` identifies the procedural source revision, compressed-file SHA-256, format, bounds and
counts. Its `file` names a content-addressed KTG1 binary (gzip; Git LFS), generated by `bun scripts/build-tree-assets.ts`.
The build does not delete previously generated revisions. Twenty-four shared models (12 × LOD 0 + 12 × LOD 1), unquantized
interleaved positions, normals and material/UV/shade attributes; no duplicated per-tree geometry. Meshoptimizer 1.3.0 (MIT)
is a **build-only dev dependency**: index/vertex reordering preserves every triangle and attribute, with no decoder or WASM
in the runtime codec. Because meshoptimizer's generic triangle simplifier cannot collapse disconnected foliage cards (`barkLodStudy`),
LOD 1 is built directly in `treeModel(kind, aspect, seed, 1)` from the same random stream, trunk and clump anchors (`lodStudy`:
60.1 %–64.2 % triangle reduction across all 12 species/aspect pairs while preserving optical coverage within < 3.8 %).
Runtime gzip support already exists in `src/util/inflate.ts`.

Le contrôle `scripts/check-repo-size.ts` capture les sorties de Git directement avec `Bun.spawnSync`
(depuis le 26 novembre 2026) ; les chemins de `git check-attr --stdin -z` sont fournis en buffer NUL.
Cela évite le blocage des commandes bufferisées Bun Shell observé lors du pre-push ; budgets inchangés.
