# `__bh` — the page's automation handle

The independent `crew/` page exposes `window.__crew` instead of loading the simulator's `__bh`.
Its API and units are documented in [CREW.md](CREW.md#tars-et-automatisation).

`globalThis.__bh` is how the e2e tests, the scripts, the benches and the devtools drive the game: scenes,
settings, the simulation frozen and stepped, the ship and its autopilots, the game's tools, offline
renders, sound, TARS. It is built in `src/automation.ts` (with members from `src/main.ts`'s context and
`src/game/tools.ts`), and exists in every build, production included.

From a test: `await app.js("__bh.game.status()")` (tests/e2e/lib/app.ts: the expression runs in an async
function, Promises are awaited, the value comes back as JSON — return plain data, not class instances).
From the browser console: the same expressions; `__bh.game.help()` lists the game tools. How to write and
run tests: [E2E.md](E2E.md).

**Conventions.** The sim's own unit is **M** (the black hole's mass in geometric units: lengths GM/c², times
GM/c³; `src/system/solar.ts` `M_METRES`, `M_SECONDS` convert). Most game tools take **km, degrees, m/s**
and say so. "Home frame": our universe's frame, our wormhole's mouth at the origin. Unless said otherwise
a function is synchronous.

**Heights — which datum** (CLAUDE.md, "The Earth is WGS84"). Getting this wrong is a frequent cause of failed flight tests:

| read | datum |
|---|---|
| `__bh.game.flyAt(…, aglM)`, `glideTo(…, altKm)`, `hoverOver(…, altKm)` | over the ground (relief loaded at the call; `hoverOver`: the gear's clearance) |
| `__bh.game.orbit({ altKm, peKm, apKm })`, `near({ altKm })` | over the sphere of the body's equatorial radius |
| `__bh.game.status().altKm`, `camera.geoNow().alt`, `camera.jetModes.alt`, `camera.jetFigures().h`, `apSet({ alt })` | the Earth: over the sea (geoid, h − N) |
| `__bh.sys.geodetic().altM`, `airFlight.last.h` | over the ellipsoid |
| `__bh.relief`, `__bh.sys.groundAt` | the ground over the ellipsoid |
| `__bh.sys.heightOverGround(id, X, t)` | over the ground: **the AGL to use** |
| `status().orbit.peKm/apKm`, `__bh.recorder` `alt` | geodetic heights over the surface / over the ground |

**Before writing a flight test**, read [E2E-VOLS.md](E2E-VOLS.md) (placing a craft, time, waits, autopilots, gear, the
frequent failures) and, for the physics, [VOL-AVIONS.md](VOL-AVIONS.md) / [VOL-VAISSEAUX.md](VOL-VAISSEAUX.md).

**The live list.** `bun scripts/bh-api.ts` prints every member as the running page has it (path, kind,
arity). `bun scripts/bh-api.ts --check` lists the members this page is missing. `tests/e2e/bh-api.e2e.test.ts`
fails when one is missing: every member of `__bh`, and of its namespaces (`game`, `bench`, `iss`, `sky`,
`gpu`, `hud`, `sys`, `pwa`, `tarsVoice`, `tars`, `mode`), has its own heading or table row here, under its full path.
The big live objects (`settings`, `camera`, `renderer`, `sim`, `fleet`, `mission`, …) are documented by the
members tests use; their source is their full reference. "Used in" counts are file counts in `tests/` and `scripts/`
(6 Nov 2026); regenerate with `git ls-files tests scripts | xargs grep -lE "game\.<m>\b" | wc -l`.

**Contents**

1. [The loop, scenes, settings and rendering](#the-loop-scenes-settings-and-rendering) — `freeze`, `step`,
   `preset`, `settings`, `render`, `video`, `gpu`, `pwa`, `hud`, …; the time controls compared; the
   [readiness predicates](#readiness-predicates)
2. [The game's tools — `__bh.game`](#the-games-tools--__bhgame) — status, orbit, land, glide, saves, warp, targets
3. [The ship, its flight, the world](#the-ship-its-flight-the-world) — `camera` (the pilot, autopilots,
   holds, the jets' members), `fleet`, `mission`, `sys`, `iss`, `sky`, the cockpit
4. [The aircraft's game and the network — `__bh.flight`, `__bh.net`](#the-aircrafts-game-and-the-network--__bhflight-__bhnet)
   — the F-35's pages (hub, route, challenges, missions, views, replay, flight school), the room
5. [Sound, voices, TARS, the bench](#sound-voices-tars-the-bench)

---

## The loop, scenes, settings and rendering

These paths drive the simulation's clock, load a scene, read and write the settings, render an offline still or a video, and read the GPU, the Service Worker and the HUD's room. Units are in the game's geometric units unless said: lengths and times in M (GM/c², GM/c³ of the black hole), angles in degrees, time in M for `time`/`setTime`, milliseconds of wall clock where said. The scene's own real-second value is `secondsPerM = 4.925490947e-6 s × massSolar`. Most paths are synchronous; `snapshot`, `render`, `video`, `captureScenes`, `pwa.ready()`, `pwa.stats()`, `pwa.clearTiles()` and `skyLoading` return Promises.

**Determinism pattern (used by most flight and scene tests).** The live loop steps the simulation on its own clock, so a test takes it over:

```js
__bh.freeze(true);                       // the loop stops stepping the simulation
__bh.game.preset("game:world");
for (let i = 0; i < 150; i++) __bh.step(1 / 30); // each call advances camera, ship, mission, clock by dt s
__bh.freeze(false);
```

**Films frame by frame** (`__bh.film` — the e2e director's promo mode, `tests/e2e/lib/director.ts` `recordPromo/frame/roll`):

```js
__bh.film.start({ fps: 24, shutter: 0.5 }); // frozen; the loop draws only the frames asked; clocks on the film's; its sound taped (audio: false: none)
const { before } = __bh.film.frame();      // one step of 1/24 s, its frame drawn alone — wait __bh.renderer.completedFrames > before, capture
__bh.film.frame({ take: false });          // a step played and drawn but not captured (a pre-roll): its sound not taped
__bh.film.converge(3);                      // three frames over the scene as it stands (data coming in), none stepped
await __bh.film.still({ spp: 16, capS: 180 }); // (PV5) the frame just stepped rendered offline to convergence at the canvas's size, left shown
                                            // for the capture; the next frame() lets it go → { ms, spp, size } (traced scenes; 31 s at 720p, kerr-mini)
                                            // (RV3, 5 Dec: the film clock's `still`, studio/film-clock.ts — the Studio's converged frames too;
                                            // its image's profile the screen's, Camera in flight — look: "neutral" | "camera" forces one)
__bh.film.tripod(37.81, -122.48, 3);        // the free camera's tower view kept at a place, 3 m over its ground (WGS84) — followed as finer tiles come in
__bh.film.eye(45.9, 6.84, 2550, 50, -8, 55); // the free camera set as a cut: lat, lon, height over the ellipsoid [m], heading, pitch, field [°]
                                            // (follow let go, no turn/momentum left: the director's orbits place it each frame);
                                            // a craft flown: the spectator taken out; none (`ship` off): the main camera itself → true;
                                            // false: refused (the spectator could not start)
__bh.film.eye(45.9, 6.84, 2550, 50, -8, 55, 12); // … and a roll [°]: positive, the camera banked right (the horizon rises on the picture's right)
__bh.film.eye(-20, 140, 9e6, 300, -40, 45, 0, "jupiter"); // … about another body (PV5): its latitude, longitude, height over its figure
                                            //   (__bh.sys.figure), heading and pitch on its own local horizon
__bh.film.eye(-54, 174, 300, 270, -5, 40, 0, "edmunds"); // … about one of Gargantua's worlds (20 Dec 2026, « This is Edmunds »): its
                                            //   sphere, the eye at rest on the turning world (game/place.ts theirEyePose)
__bh.film.stationOver(14, 2);               // the station's port camera (shipMount "station") over the ISS's docking (PV5): 14 m over
                                            //   the port on the zenith side, 2 m out along its axis, straight down at the Earth; null: back
__bh.film.stack("on");                      // (PV5) a multiple exposure: each frame laid on the ones before, the brightest of each pixel kept
                                            //   ("lighten" on the final image: star trails, an analemma); "off" stops adding, "reset" forgets
                                            //   the stack; film.stop() clears it. HDR10 frames (hdrFrame): the max of their PQ codes
__bh.film.stack("over", 0.97);              // … only each frame's pixels at 97 % of white or above (all three values; the HDR10 frame's at
                                            //   97 % of its peak, hdrPeak × 203 cd/m², or at a 3rd argument in cd/m²) laid on the stack,
                                            //   the stack laid on each frame filmed: an analemma's Suns over
                                            //   each day's own image (at a fixed exposure the disc is the one place that saturates)
await __bh.film.stackFrame();               // the frame just drawn added to the stack, the stack shown over #view (a canvas #film-stack —
                                            //   "over": its stacked pixels only) for the SDR capture → [w, h]; null when no stack on (the
                                            //   director calls it before each capture; its film-clean and the Studio's CSS leave the canvas shown)
__bh.film.subject("msl:last");              // a subject's pose, ECEF metres { id, p, v, fwd, up, len } — null when gone (PV4):
                                            //   "self" (the player's craft, v its velocity over the ground), "wing:<k>", "cbt:<id>" / "cbt:first" (the first live fighter
                                            //   or drone), "msl:<id>" / "msl:last" (the newest missile), "trf:", "ais:", "ejc:me",
                                            //   "cv:<i>" (the i-th carrier: its bow as fwd, its length), "bmb:<id>" / "bmb:last" (a bomb
                                            //   falling, the newest — a GBU-31, ours or a wingman's: PV4-8, 2 Dec 2026)
__bh.film.focus(180, 1.5);                  // the depth of field on, focused at 180 m; aperture × 3 % of the height (0 m: autofocus)
__bh.film.state();                          // { fps, frames, held, completed, taped } — null when no film
await __bh.film.audio();                    // the film's sound rendered offline → { seconds, sampleRate, bytes, frames, calls, peakDb, rmsDb }
__bh.film.audioPart(0, 4 << 20);            // its WAV (16-bit PCM, 48 kHz stereo), a part in base64 (the director reads it 4 MiB at a time)
await __bh.film.hdrFrame(1920, 1080);       // PV6 (settings.hdr "on"): the frame just drawn as an HDR10 frame of the film's size — renderer.exportHDR's
                                            //   extended-range image, the 2D overlays (#overlay, the cockpit's HUD) laid over at SDR white (203 cd/m²),
                                            //   BT.2020, PQ, 16 bits (src/hdr10.ts) → { bytes, width, height, source, maxNits, meanNits }
await __bh.film.hdrPost("http://127.0.0.1:<port>/"); // that frame's rgb48le bytes posted whole (12 MB at 1080p) to the filming's own server on this machine — the director pipes them to x265
await __bh.film.uiLayer(png);               // VIDEOS-PROMO §10 (4 Dec 2026): the page's DOM interface alone (a PNG with alpha, base64 — the director's
                                            //   capture with #view, #overlay and the HUD hidden, the page transparent) laid over the NEXT hdrFrame at
                                            //   SDR white, then let go; null: none → [width, height] | null
__bh.film.radio();                          // the radio's lines said during the film, each with its frame → { fps, lines: [{ f, who, text, lang, id }] }
                                            //   (FilmTape.voices — the airport's ATC, main.ts airportAtcFrame): their voices made after the film
                                            //   (tests/e2e/lib/radio-voices.ts)
__bh.studio                                 // the offline Studio renderer (src/studio/studio.ts, PLAN-RENDU-VIDEO-AAA): start(), cancel(), state(), last()
__bh.telescope                              // the astronomical telescope controller (src/telescope/controller.ts): open(), close(), point(), state()
__bh.film.stop();                           // the page's own time again
```

**A film's sound** ([PLAN-VIDEOS-PROMO](PLAN-VIDEOS-PROMO.md) PV3; `src/audio/film-sound.ts`): the game's own sounds only — the engines, the wind, the airframe, the others' engines, the gun, a boom, the transonic shudder, an explosion —, no beep, voice, radio, alarm, music nor click. Each captured frame's calls into the sound engine are taped (`sound.tape`: a `FilmTape`; the continuous calls one state a frame, the events each); `audio()` plays the tape back on a second `SoundEngine({ offline })` over an `OfflineAudioContext`, suspended at each frame's time (on the 128-sample quantum): in step with the picture to the frame, whatever the capture's pace. The mix is the player's master, engines and ambience. The director (`recordPromo({ audio })`, true by default) writes `film.wav`, notes its level in `cuts.json › audio` and muxes it AAC 256 kb/s into the mp4. The radio's lines are not in the tape's sound: each is kept with its frame (`film.radio()`), said again after the capture by `tests/e2e/lib/radio-voices.ts` (Deepgram Aura from `.env`'s key, else the Mac's `say`), put through a radio's band and mixed in at its frame — `radio.json`, `film-radio.wav` (VIDEOS-PROMO §10). While a film's clock lags the wall's, the traffic feed keeps what its frames still draw (`TrafficFeed.lag`: the unheard aircraft and the histories kept that much longer).

**The player's Studio** ([PLAN-RENDU-VIDEO-AAA](PLAN-RENDU-VIDEO-AAA.md) RV2, 4 Dec 2026; `src/studio/studio.ts`) — a film of the scene from now, everything on screen but the interface, each frame complete:

```js
__bh.studio.start({ width: 1920, height: 1080, fps: 24, frames: 240, shutter: 0.5, ratio: 1, subsampling: 1, hud: "cockpit", waitCapS: 30, keep: [0], sound: true }); // false: one is rendering
                              //   subsampling (D6): the film's own (1 … 8, default 1 — every pixel traced), the game's realtimeSubsampling
                              //   held at it while the film renders, set back after; a recording never brings its own; ratio 1 … 4;
                              //   wait: "all" (default: each frame waits for the world's data — readiness — and the compiles) | "shaders"
                              //   (a quick film: the compiles alone, the data as they stand, the route not prepared)
__bh.studio.start({ …, converge: { spp: 16, capS: 120 } }); // RV3 (5 Dec): each traced frame (renderer.rasterInView false: space,
                              //   the hole, the far Earth), once complete, rendered offline to convergence at spp samples a pixel (the
                              //   film clock's still; other OfflineOptions taken, STILL_DEFAULTS otherwise) — its image the film's; a frame
                              //   with the raster in its view stays live; a frame not converged in capS [s] (default 120) taken live, told;
                              //   RV5 (5 Dec): rendered at the film's size (its samples its antialiasing — the ratio is the raster's)
__bh.studio.start({ …, view: { detailReach: "veryFar", dof: true, lensFlare: 0.6, lookProfile: "neutral" } }); // RV5 (5 Dec): the film's
                              //   view, held on the game's settings while it renders (the keys not given: as played) with the motion
                              //   blur's gate (motionBlur on for a shutter > 0 — its exposure the film's —, 0 without) and the
                              //   sub-sampling; all set back after. The ratio lowered to fit the device's textures (quality.ratioLowered)
__bh.studio.start({ …, subframes: 8, fullRate: true }); // RV6 (5 Dec): each frame the mean of 8 images drawn within its shutter's
                              //   opening (studio/accumulate.ts: summed on the GPU in linear light at the film's size, the post blur off;
                              //   a converged traced frame keeps one instant); the water at full rate and the clouds' maps whole each
                              //   frame (renderer.waterFullRate, csmEvery/clvEvery 1 — their kernels compiled before the first frame).
                              //   The raster's budget the film's (STUDIO_RASTER_MAX_PIXELS, 16.8 Mpx: a 1080p film at ratio 2) while it
                              //   renders; an allocation the device refuses at the start → the game's budget (quality.memoryFallback)
__bh.studio.played();         // RV5: while a film renders, the settings it holds as the player had them (null: no film) — the preferences
                              //   written meanwhile (pagehide included) are these, a recording filmed never sets its own over them
__bh.studio.state();          // running: { running, frame, frames, elapsedS }; done: { running: false, frames, width, height, render, shown, format, bytes,
                              //   stopped, error, wallS, sound: { seconds, peakDb, rmsDb, calls, firstUs, codec, bitrate, renderMs } | null, soundError,
                              //   kept, summary: { median, p95, max, waited, held, incomplete, standIns, waits }, log: [per frame:
                              //   { i, ms, drawMs, held, waitMs, waits, incomplete, standIns, at }] } — the last film's, ours or the render dialog's;
                              //   `at`: the view's pose as its image was drawn (distance, inclination, azimuth, yaw, pitch, roll, fov, time, frame;
                              //   a recording filmed: recT, recI, recU — the instant set — and setD/I/A, nowD/I/A — written, held)
                              //   RV8: summary.waitMs — the film's wait by reason [ms], a held frame's time under each reason it
                              //   waited on then (log[i].waitBy, per frame); prep — the route prepared before the first frame:
                              //   { route, ms, cells: { buildings|streets|meshes|forests: { wanted, made, failed, ms } } } | null;
                              //   quality — the film's as rendered: { subsampling, ratio, ratioLowered, wait, spp, shutter } (RV5),
                              //   { subframes, fullRate, rasterBudget, canvasPixels, memoryFallback } (RV6); preroll — before the first
                              //   frame: { ms, waits, incomplete } (RV6); log[i].sub — the sub-images its image is the mean of;
                              //   held — the settings it held (RV5); foci — the near scenes its route
                              //   asked (RV8: route.ts sceneFoci, 0 without places or with focusRoute off)
                              //   RV3: summary.converged (frames rendered offline), convergeMs (their offline render's median [ms]),
                              //   liveRaster (left live: the raster in view), convergeFailed; log[i].still — { ms, spp } | "raster" |
                              //   { error } (absent: a live film)
                              //   RV4 (5 Dec): file — { kind: "browser" | "picked" | "memory", name, bytes, spool: "browser" | "memory",
                              //   videoBytes } | null; rate — { bpp } | { qp } as encoded (a quantizer asked where this browser has
                              //   none: { bpp: 1 }); png — the frames written as PNGs
__bh.studio.start({ …, rate: { qp: 14 }, pngFolder: "rv4b-A" }); // RV4: its rate ({ bpp } bits per pixel — default 0.25 — or
                              //   { qp } H.264's constant quantizer, 0–51), each frame also a PNG into that folder of the browser's own
                              //   file system (studio/<pngFolder>, emptied first: the e2e's stand-in for the folder the player picks)
__bh.studio.spoolToDisk(false); // measuring lever (RV4, 5 Dec): the film's picture kept in memory until its end (the old path), not
                              //   spooled into the browser's own file system (default true where it has one)
await __bh.studio.pngInfo("rv4b-A");  // { count, first, last, firstBytes, bytes } of a pngFolder
await __bh.studio.pngFile("rv4b-A", "frame-00036.png"); // one of its PNGs, base64
await __bh.studio.files();    // the browser's own file system as the Studio leaves it: [{ name, kind, size }] — its films
                              //   (film-*, the two newest kept), its spools (spool-*: none after a film), the pngFolders
__bh.studio.stop();           // the film ended at the frame under way (its file not made); a route's preparation stopped with it
__bh.studio.prepRoute(false); // measuring lever (RV8): a recording's route not prepared before its film's first frame (default true)
__bh.studio.focusRoute(false); // measuring lever (RV8, 5 Dec): a recording's film's near scene not centred along its route — the
                              //   game's own centring (default true: earthScenery.focus set to its stretch, route.ts sceneFoci)
__bh.studio.videoPart(0, 4 << 20); // its MP4's (else WebM's) bytes from an offset, base64
await __bh.studio.framePng(0);     // a kept frame (job.keep) as the film has it, PNG base64
```

Each frame: one step of 1/fps s on the film's clock (`FilmClock`, the clock `__bh.film` uses), its image drawn, then held — frames
redrawn over the scene as it stands — until `worldReadiness` is ready and `renderer.frameCompleteness()` complete, capped at
`waitCapS` (the frame taken as it is, its `incomplete` reasons logged). The image read back is the view's (`exportRGBA(shown)`: no
`#overlay`, no DOM, no sky-chart words); `canvas.fl-hud` is laid over it in the cockpit's view (`hud: "cockpit"`, D2), in every view
(`"all"`) or never (`"off"`). While it runs the canvas is rendered at the film's size × `ratio` whatever the window's (`body.studio`
letterboxes the view and the HUD to the film's shape; the HUD drawn at the film's pixels, `FlightHud.studioPixels`) and the render scale
held at 1 (`forceScale(1)`, released after: a forced scale of the caller's is not kept). The flight is frozen between the steps and
unfrozen at the end. The render dialog's video (Render › Video: a recording, the live, orbit, dive, journey and director shots) goes
through it; the replay's take keeps the traced path. While it films, the predicted paths drawn in the view (`pathInView`, `hudPath`)
are off (interface, D2), put back after.

**Its sound** (RV4, 4 Dec 2026): `sound` (default true; the dialog's « The game's sound », `data-testid=video-sound`) writes the game's
sound as the MP4's second track, AAC-LC 48 kHz stereo 192 kb/s by WebCodecs' `AudioEncoder` (`VideoWriter.addSound`; `Mp4Writer`'s
`mp4a`/`esds` trak, its fragments of ~1 s interleaved with the picture's by their start). The sound is the one films have
(`src/audio/film-sound.ts`, PV3 above): the calls into the sound engine taped — from now, as the film is stepped (the film clock's tape);
a recording, as it was recorded (its own tape) — played back offline (`renderCalls`) with the player's master, engines and ambience: the
engines, the wind, the airframe, the others, the game's events; no beep, voice, radio, alarm, music nor click. The WebM gets none
(`soundError` says so); a sound that fails leaves the picture written and says why in `soundError`. A fresh offline engine's gains rise
from silence over ~0.6 s: it is run 1 s before the film's first instant and that second cut (`renderCalls`' `preroll`). AAC's priming
(2 112 samples, `AAC_PRIMING`) is skipped by the sound trak's edit list (`elst`): decoded by ffmpeg, a beep sounds on its frame.
`await __bh.studio.syncProbe(beeps = [1, 2.05], disk = true)` is the sync witness: a 3 s 320×180 film through the same writer, white frames at 1 s and
2 s, 10 ms 1 kHz beeps at `beeps` [s]; its bytes by `__bh.studio.videoPart`; returns `{ seconds, firstUs, codec, bitrate, bytes, beeps, disk }`
(studio-rv4 measures 0.0 and +50.0 ms; RV4, 5 Dec: `disk` — through the films' own path, the picture spooled into the browser's file
system and the file put together into one of its files; studio-rv4b measures 0 and +50 ms there too).

**A film's file (RV4, 5 Dec 2026; `src/video-file.ts`)**: the MP4's picture is spooled as it is encoded into the browser's own file system
(OPFS `studio/spool-*.bin`, written in order; the memory where there is none, or with `spoolToDisk(false)`); the sound is made after the
pictures, so the file is put together at the end — ftyp, moov, the fragments interleaved by their start, the picture's read back a frame
at a time — into a sink: the file the player chose as the render started (Rendu › Vidéo « Enregistrer dans », `showSaveFilePicker`,
written through the browser's swap file: nothing downloaded after), else a file of the browser's own (`studio/film-*`, the two newest
kept: the film a File on disk, then downloaded), else the memory (a draft). A WebM is made in memory, then written there. Rates
(`VIDEO_RATES`): standard 0.25, high 0.5 (the dialog's default), very high 1 bit per pixel, constant quality (QP 14, H.264's quantizer mode,
WebCodecs `bitrateMode: "quantizer"` with `avc.quantizer` each frame). « Aussi les images en PNG »: a folder chosen at the start
(`showDirectoryPicker`), `frame-00000.png` … — the image given to the encoder.

**The game's recordings** (RV7, 4 Dec 2026; `src/studio/recording.ts`, `rec-session.ts`, `recording-store.ts`) — Sam's D6: ● on the
time bar, a flight, ● again, then Render › Video › « a recording »:

```js
__bh.studio.rec.toggle();      // ● as the time bar's: begins a recording, or ends it and keeps it (too short: nothing)
__bh.studio.rec.state();       // { on, seconds, frames, last: { id, seconds, frames, soundCalls, route } | null } — the recorder's clock is the
                               //   loop's; route: the points of its route (RV8 — a point every 250 m of the view's way)
await __bh.studio.rec.list();  // the recordings kept in the browser (IndexedDB "kerr-studio"), latest first:
                               //   [{ id, name, created, seconds, craft, place, frames }]
__bh.studio.rec.film({ recording: id, from: 0, to: 6, fps: 24, draft: false, subsampling: 1, ratio: 1.2, wait: "all" }); // Render › Video's
                               //   « a recording » (the dialog's size; its « Sub-sampling » ×1 … ×8, « Pixel ratio » 1 … 2 — a draft at 1 —
                               //   and « Wait for » all the data | the shaders only: the film's quality, not the game's as flown); why not,
                               //   or null. Its progress: __bh.studio.state(). RV3: traced: "live" | 16 | 64 — « Traced scenes »
                               //   (data-testid=video-traced): the traced frames converged at so many samples a pixel (default "live":
                               //   ~50× a live frame's cost; their colour the screen's since 5 Dec 2026 — a draft's always live)
                               //   RV5 (5 Dec): tier: "draft" | "quick" | "balanced" | "maximal" (studio/tiers.ts TIERS: its ratio,
                               //   sub-sampling, waits, traced samples and integrator, shutter, bitrate, detail reach — where the job
                               //   says nothing; « Film quality », data-testid=video-tier); integrator: "high" | "reference"; hud:
                               //   "cockpit" | "all" | "off"; the film's view — look: "camera" | "neutral", dof, lensFlare, detailReach —
                               //   held while it renders and set back after (not given: the game's)
__bh.studio.rec.lastVideo();   // the last video the dialog made: { name, frames, seconds, width, height, fps, format, bytes, draft, sound,
                               //   soundError } | null (sound as __bh.studio.state()'s)
await __bh.studio.rec.videoPart(0, 4 << 20); // its bytes from an offset, base64
__bh.studio.rec.reapply(false); // measuring lever (the witness): the frame's fields not written again before the draw (default true)
__bh.studio.rec.probe((t) => …); // measuring lever: called after each frame kept, t its time on the recording [s] — the scene read at
                               //   the very frame kept (a page's requestAnimationFrame may fall before or after the capture); null: none
__bh.studio.trace(true);       // measuring lever: each film frame's log keeps `scene` — what the scene drew of the others (below)
__bh.studio.scene();           // what the scene drew at the last frame: { net: [{ slot, at }] (the room's craft from the camera [m]),
                               //   others: [{ id, uid?, rel }] (airliners by their feed's id, missiles, wrecks, ships…), lamps,
                               //   pcd: { pages, alt } | null (the F-35 PCD's pages, the altitude it shows), a320: { slats, flaps, gear }
                               //   | null, wx: { drift, wet } (the clouds' drift with the wind [m], the ground's wetness),
                               //   runway: { name, along, across, agl } | null (the HUD's runway aid as it reads it — the recording's
                               //   while one is filmed — [m]) }
```

A recording keeps, besides the renderer's fields, **the HUD's own views as it drew them** (RV7, 4 Dec 2026 21:30 UTC): the runway's
aid (`camera.runwayView()`: its outline, centreline, gates, fixes, card) and the places to come and the impact (`camera.futureView(at)`)
are made once a loop pass (`RecSession.hudView`, main.ts's `flightHud.runway` and `.future`), kept in the frame captured in that pass,
and while it is filmed given back interpolated between the two recorded frames as the view is (`studio/tree-between.ts`; across a cut,
the first frame's). Before, the film's HUD read the live flight's — frozen where the recording ended. Each frame also keeps the view's
place on the Earth (`renderer.viewGeo`, the far layer's eye, ° WGS84): the film's route (RV8, `studio/route.ts`).

Each frame drawn while recording keeps the settings changed since the last (the view as played: its mount, its look, its lens), the
scene's time, what the renderer drew of the flight (the craft's pose, its flames, plasma, moving parts, the others, the wakes, the
shake, the glares, the heat, the tiles' focus, the water's clock, the exposure), the flight's figures without their functions (the HUD's
and the cockpit screens') and the trails' step (their whole state every 1.5 s). Since 4 Dec 2026 (Sam: « TOUT ce qui est dans la vue en jeu doit être
enregistré »), also: the room's others and those on foot (`netOthers`, `netWalkers`), the real traffic's lights, the gear, the cockpit's
controls, dashboard and screens' glow, the A320's ground vehicles, windshield (rain, frost, wipers) and the deck's control under the
pointer, the PCD's light, the rain seen, the craft's speed through the air, the swell, the weather's clocks (`renderer.weatherClocks()`:
the clouds' drift, the ground's wetness, the rain's clock — filmed through `renderer.wxHeld`, the film's clouds where the game's were,
not moved by the film's own time steps); and kept by their changes (`src/studio/changes.ts`:
a frame holds the keys that moved) the A320's moving parts (surfaces, slats, flaps, spoilers, gear, doors, lights, wipers, its wings'
bend, its fans), its deck's properties, its display units' data, and the F-35 PCD's data (its functions — the ground's sampler — left
out) and pages (`Pcd.viewState`: its pages, halves, menu, ranges, filters, the EOTS's settings, the designation cursor). Ten minutes at most. Filmed, each film frame sets the
recording's state at its time: the poses and the placing settings interpolated between the two frames about it (none across a change
of mount, of motion or of the wormhole's side — whL, ℓ, is a place, interpolated), the rest the earlier frame's; the recording's clock is
the flight's steps (a frame not drawn carries its step to the next); the HUD reads the recorded figures, the flight's own drawing is not
applied. The loop's own writers — the room's session, the overlay's traffic lights, `game/craft-feed.ts`'s poses and cockpit — run
after the film frame's state is set: it is written again just before `renderer.frame` (`RecSession.reapply`). The room's session is set
aside while a recording is filmed (main.ts `filmAway`: as when the game is out of view — `NetSession.outOfView` —, our craft not sent,
the scene never set on the room's hour; after the film, set on it and said): before 4 Dec 19:30 UTC it set the scene on the room's hour
every 5 s once the film was 30 s behind, the room's craft drawn thousands of km off and the clouds jumping on those frames. The others are each
interpolated with their own (`game/others-between.ts`: the traffic by its feed's id, the room's craft by their slot, the rest by mesh and
nearest within 1 km; one without its pair as the earlier frame has it). The displays are drawn from the recording's data
(`CraftFeed` `film`): the PCD whole at each change of its data or pages, the A320's units all each frame. Its
sound (RV4): every loop pass while it records tapes the sound engine's calls into the frame kept next (`FilmTape.openAt`; a pass not
drawn into the next drawn), kept with it (`Recording.sound`; in the store under `<id>:sound`); a film of [from, to] plays the calls of
that span at their frames' times less `from`, the engines' last state before it at 0 (`recordingCalls`). Not replayed (not kept): the
walker on foot (`renderer.character`), the Ranger's screens' inputs beyond the figures (its systems' page, the chrono), the real-time
weather's own changes, the traffic's tags (interface), the voices and the music.

`__bh.renderer.pipelineCensus(since = 0)` → `{ pipelines, shaders, shaderKiB, ms, log }` or null ([PLAN-REGLAGES-MACHINES](PLAN-REGLAGES-MACHINES.md) M2, 9 Dec 2026): every pipeline (synchronous and asynchronous, compute and render) and shader module the device made since its creation, on every page (`src/gpu-pipelines.ts`, the same wrapper as the compiles in flight) — their counts, the WGSL given to `createShaderModule` [KiB], the time spent [ms: a synchronous call, an asynchronous compile until settled], and `log`, the last 1 500 as `{ at, kind, label, ms, chars }` (`at`: ms on the page's clock; `kind`: `compute`, `render`, `compute async`, `render async`, `shader`), from `since` on. A pending or failed compile is not counted. Read against Safari's GPU process on the iPad (`ipad.ts diag`'s MEM), which grows when the scenery appears.

`__bh.renderer.frameCompleteness()` → `{ complete, compiling, standIns, failed }` ([PLAN-RENDU-VIDEO-AAA](PLAN-RENDU-VIDEO-AAA.md) RV1, 4 Dec 2026): what the last frame lacked of its own compiles — `compiling` the tracer's kernels in flight (`compilingNow`), every async pipeline of the device still compiling by its label (`src/gpu-pipelines.ts`, all of them, not only the tracer's) and `"n queued"` variants; `standIns` the kernels the last frame drew a stand-in for (`"<kind> (stand-in)"`, `"<kind> (none)"`); `failed` the async pipelines that failed. `complete` when nothing compiles. The e2e director's `compiled()` and `frame()` wait on it. `__bh.sys.flightReady` (the data side) keeps its signature; its body is `src/studio/readiness.ts` `worldReadiness` since the same day.

`__bh.renderer.earthTiles.pendingWhy(max)` says the tiles `flightReady`'s « tiles n pending » counts, each with what it waits for (`load z/x/y (in flight | queued | in memory, not placed)`, `refine z/x/y (step, t s)` its national refine — `queue` waiting for one of its 14 places, then `heights`, `streets`, `water`, `imagery`, t the time in that step (RV8, 5 Dec 2026: the queue serves the shown tiles first and a pass more each `NATIONAL_TIMEOUT_MS` waited) —, `page` its publication) — the promo director logs them when it gives up on its data wait.

During a film the rain clock (`renderer.rainClock`: the road cars, the turbines' blades, the drops) stands still, the world being frozen between the steps: the cars stand still in a film. Moved by the steps, it showed rows of grey dots floating over the far hills (docs/PROBLEMES-A-REGLER.md, 2 Dec 2026) — left so until that is fixed.

`freeze(true)` stops the loop's own `sim.step` (and the flight clock and the rain clock); the image still redraws, and the tiles, the compiles, the network, the traffic and the weather keep going. `step(dt)` is what moves time. Fix the calendar with `setDate` when a scene uses "now" (the station, the fleet). `freeze(true)` appears in about 184 e2e files.

**Time controls compared** (details: [E2E-VOLS.md](E2E-VOLS.md) §3).

| call | what stops / moves | what keeps running |
|---|---|---|
| `__bh.freeze(true)` | the loop's `sim.step`: craft, autopilots, mission, character, clocks, replay tape; live sound muted | rendering, tile streaming, kernel compiles, network, traffic, weather |
| `__bh.step(dt)` | advances the frame clock and `sim.step(dt)` once, then asks for a redraw (it draws nothing itself) | — **if the page is not frozen, the loop steps too: the flight is stepped twice** |
| `__bh.game.pause(on)` | `settings.animate = !on`: scene time stops and `flyShip` returns at once (no autopilot, no vessel switch); `step` no longer advances the clock | rendering, compiles, the camera's look |
| `__bh.game.warp(x)` | `timeSpeed` and `animate = true` (**it also un-pauses**); in thick air the flight caps it at ×4 every step; autopilots set their own ceilings | — |
| `__bh.setTime(t)` | the raw clock [M]; the craft is **not** carried | — |
| `__bh.game.setDate(iso)` / `jumpTo(t)` | the clock, the craft carried with the moving world (Gargantua-system scenes); clears the flight plan | — |
| `__bh.film.start({fps, shutter})` … `frame()` … `stop()` | a film captured frame by frame ([PLAN-VIDEOS-PROMO](PLAN-VIDEOS-PROMO.md) PV0): frozen, and the loop **draws only the frames asked** — `frame()` steps 1/fps s then lets one frame be drawn; `converge(n)` lets n frames be drawn over the scene as it stands; `still({spp, capS})` (PV5, 3 Dec 2026) renders the stepped frame offline to convergence (the renderer's video path, `startOffline`) and leaves it shown — frames let through until done, `capS` at most, an error past it. The renderer's clock (`frameMs`) and the real traffic's (`trafficClock`) follow the film; the motion blur uses the film's `shutter` (0.5 = 180°); the near scene never chains a fast flight's quick scenes | tile streaming, compiles, network (on the wall clock) |
| `__bh.setDate(ms)` | the calendar "now" read by the ISS, the fleet, the solar layout | the scene clock itself |

The loop clamps its `dt` to 0.1 s: under 10 fps the flight runs slower than the wall clock.

**Loading a scene.** Two routes:
- By URL: `App.boot({ hash: "scene=game:artemis" })` (tests/e2e/lib/app.ts) navigates to `…?e2e=…#scene=game:artemis`. At start, `main.ts` reads `scene` from the hash and calls `applyPreset(scene)` when `presets[scene]` exists, skipping the title screen. A `#save=…` link wins over it.
- In the page: `__bh.preset("game:world")`. It replaces the scene's settings with the defaults, then the preset's; the player's `pref` settings and the image's `carried` settings are kept (`SETTING_KIND` in `settings.ts`). An unknown name is not an error: it silently resets to the defaults.

Scene names that exist: `__bh.scenes()` (96 keys on 6 Nov 2026 of `__bh.presets`, e.g. `"Interstellar (no shifts)"`, `"Earth: docking to the ISS"`, `"Miller: the water world"`, `"game:artemis"`, `"game:interstellar"`). The `game:` ones are flight scenes.

**A scene says what it is for** (31 Dec 2026, `src/settings.ts` `SCENES`, `sceneOf`): `look` — a view, the free camera, **no craft**, held (`rotation: "tripod"` on the ground or over the place it looks at, `"free"` round a world) —, `craft` — its craft flown —, `visit` (SOHO's). `presets` has them as applied, without the kind. Two kinds of names are in no list but apply by name: **`game:world`**, the Ranger 15 000 km over the Atlantic in the game's world — what a test that flies boots on, and what a craft placed from the title, the Atlas or TARS is put in —, and `"<scene> · aboard"`, a view's place with the Ranger, that Kerr Bench measures (`aboardScene`). A test that needs the Ranger in a view: `aboard(name)`, [tests/e2e/lib/aboard.ts](../tests/e2e/lib/aboard.ts).

### `__bh.viewPose()` → `ViewPose` | null

Returns the frozen `ViewPose` (`src/game/view-pose.ts`) of the current frame, or null before the first frame.

### `__bh.cameraState()` → `UnifiedCameraSnapshot`

Returns the unified camera snapshot (`src/camera/unified.ts`): active `PoseDriver` (`free-rig` | `ship-mount` | `director` | `airport-director` | `subject-cam` | `iss-feed` | `voyage-cinematic` | `promo-script`), `spectating`, `piloting`, `shipMount`, `directorShot`, `rotation`, `lookAt`, `target`, and unified `optics` (`mode`, `fovDeg`, `focalMm`, `telescope`, `telescopeSpot`, `cameraLens`, `exposureEv`, `autoExposure`, `dof`).
### `__bh.simState()` → `SimState` | null

The frame's two descriptions (`src/game/view-pose.ts`, 13 Nov 2026 — audit AR-07, wave 4.3), made once each loop and frozen:
`viewPose()` — the view's own settings (`VIEW_POSE_KEYS`: its place, look, lens, target — the spectator's own keys too), the scene's
`time` it is drawn at, the canvas `width`/`height`, the render `scale`, the loop's `frame` number (the GoPro lens's field in `fov`
when it is on); `simState()` — the flight's accepted state at the end of the frame's steps: `time`, `frame`, `gen`
(`camera.flightGen`), `held` (what held the step, as `held()`), `craft` (`id`, `X`, `V`, `ax` in the home frame, copied) or null.
Null before the first frame. **Since 13 Nov 2026 the renderer draws from it** (`renderer.frame(viewPose, settings, …)`: the view's own settings and the time from the frozen pose, the preferences and the scene's from `settings` — AR-07's render side); its other entry points (`startOffline`, `refractivity`, the probes) still take a `Settings`.
*Used in:* `view-pose.e2e.test.ts`.

### `__bh.held()` → `"frozen"` | `"paused"` | `"gpu"` | `"wait"` | `"render"` | `"replay"` | null

What holds the flight's own step this frame, the first of them (`src/game/session.ts`, 13 Nov 2026 — audit AR-02, AR-12): `freeze(true)`; a menu holding the game (the pause, the title, the missions — not in a network room); a GPU device made again (from its loss to the new renderer's first image); the wait — the world cannot be shown, the renderer's last realtime trace drew stage 0 or held the image (`renderer.sceneMissing`; PLAN-REGLAGES-MACHINES C5, Sam's D7, 15 Dec 2026; solo only — in a network room the clock goes on through the wait, Sam's D26, 16 Dec 2026); an offline render or a video; a replay. `null`: `sim.step` runs in the loop. One answer the loop itself asks (`session.runs`), where the same condition was copied four times.

### `__bh.freeze(on: boolean)` → void

Stops (`true`) or resumes (`false`) the live loop's `sim.step`, and with it the flight clock and the rain clock, so that the simulation only moves when a test calls `__bh.step`. It does not stop redraws. It has no effect on an offline render or a video, which step on their own. Call `freeze(false)` before leaving the test: while frozen the loop never steps the simulation.

```js
(__bh.freeze(false), __bh.game.importSave(json, false), true)
```
Returns its argument. A camera mount or a view written while frozen is applied at the next steps: step 3 frames (or unfreeze briefly) before shooting.

*Used in:* `tests/e2e/worlds.e2e.test.ts`, `tests/e2e/landing.e2e.test.ts`, `tests/e2e/dock-undock.e2e.test.ts` (about 184 e2e files).

### `__bh.step(dt: number)` → number

Advances the whole scene by `dt` seconds of wall time: the frame clock (`frameclock.ts`), `sim.step(dt)` (camera and ship and their autopilots, the mission, the clock if `animate` and `timeSpeed > 0`), the ship's render state, then a redraw is requested. Returns the scene time after the step [M]. `step(0)` runs the step with no time passing: used after a manual `sim.setTime` so the display catches up. Works frozen or not, but **only frozen is it the only stepper** (unfrozen, the loop's own steps add to it); the usual step is `1/30` s. It does not render, and the tiles are requested by rendered frames, not by steps: a long stepped flight inside one call meets no new tile. With `settings.animate` false (paused), the clock does not advance.

```js
(() => { for (let i = 0; i < 5; i++) { __bh.step(1 / 30); if (c.ourLanded || c.airFlight.failure) return true; } return false; })()
```
*Used in:* about 88 files, e.g. `tests/e2e/worlds.e2e.test.ts`, `tests/e2e/callouts.e2e.test.ts`, `tests/e2e/landing.e2e.test.ts`.

### `__bh.time()` → number

The scene's time [M] (`sim.time`). It only moves while `settings.animate` is on and `timeSpeed > 0` (or when a step runs), so a test compares two reads to see whether time is running.

```js
const t0 = __bh.time(); /* … */ __bh.time() > t0
```
*Used in:* `tests/e2e/smoke.e2e.test.ts`, `tests/e2e/title.e2e.test.ts`.

### `__bh.setTime(t: number)` → void

Sets the scene's time to `t` [M] (sets `sim.time`, marks it dirty, and updates the wormhole's own clock). Use it to put a scene at a moment; the preset's own `time` is the usual value. For a scene with no `time` of its own, the tests set `0` so the picture is the same every run.

```js
if (__bh.presets[name].time === undefined) __bh.setTime(0);
```
*Used in:* `tests/e2e/rates.e2e.test.ts`, `tests/e2e/golden.e2e.test.ts`.

### `__bh.setDate(ms: number | null)` → void

Fixes "now" for the scenes of the real time (the station, the fleet, the solar system's placement), as milliseconds since 1970. `null` frees it back to the wall clock. Call it before `preset` for a scene whose layout depends on the date. It does not move the scene's clock of a flight already placed: for that use `__bh.game.setDate` (which carries the craft) — `__bh.setDate` alone once left a game in 2067.

```js
__bh.setDate(Date.UTC(2026, 9, 1, 12)); __bh.game.preset("Earth: docking to the ISS");
```
*Used in:* `tests/e2e/dock-undock.e2e.test.ts`, `tests/e2e/rates.e2e.test.ts`, `tests/e2e/golden.e2e.test.ts` (restored with `setDate(null)`).

### `__bh.touch()` → true

Marks the scene changed so the next frame is drawn again. Direct assignments to `settings` bypass the routing that the panel uses (`main.ts`: a change says what it affects), so a test that sets a field directly calls `touch()` afterwards. Use `refresh()` instead when the change also needs the panels rebuilt. Also call it before waiting on GPU frames: a converged, unchanged view submits no frame.

```js
(__bh.settings.exposure = 0, __bh.touch(), 1)
```
*Used in:* about 178 files, e.g. `tests/e2e/smoke.e2e.test.ts`, `tests/e2e/photo-fps.e2e.test.ts`.

### `__bh.refresh()` → void

`panel.refresh(); syncButtons()` (`main.ts` `refreshGui`): the settings panel's controls and the toolbar's buttons are redrawn from `settings`. Nothing else: the renderer and the cockpit read `settings` every frame anyway, and the panel's own change handlers are **not** run — so after writing `settings.shipMount` directly, call `__bh.camera.viewReset()` too (the look reset the panel would have done), then step a few frames and read the mount back:

```js
(__bh.settings.shipMount = "cockpit", __bh.refresh(), __bh.camera.viewReset(), true)
```
*Used in:* about 49 files, e.g. `tests/e2e/cockpit.e2e.test.ts`, `tests/e2e/hotas.e2e.test.ts`, `tests/e2e/audio-space.e2e.test.ts`, `tests/e2e/rain.e2e.test.ts`.

### `__bh.preset(name: string)` → void

Loads a scene by its key in `__bh.presets` (the same as `#scene=…` at start, see above). Every setting goes back to `defaultSettings()` except the kept ones (the `pref` and `carried` kinds, `KEEP_ON_PRESET` in `main.ts`), then the scene's fields apply. Through `applyPreset` it also stops the mission, the voices, the callouts, the score and the music, resets the camera (`newFlight`), leaves the spectator, sets the scene's `time` when it has one, and refreshes the GUI. Unknown names are not reported: `presets[name] ?? {}` gives the defaults.

```js
(__bh.setDate(Date.UTC(2026, 9, 1, 12)), __bh.preset("game:world"), __bh.touch(), 1)
```
`applyPreset` is synchronous: settings, pose, time, pilot and fleet are set on return (a look aimed at a body ends a frame later). The Earth's maps and tiles and the scene's kernels load afterwards: wait on the readiness predicates (see *Readiness predicates* below), not a fixed delay.

*Used in:* about 23 files, e.g. `tests/e2e/rates.e2e.test.ts`, `tests/e2e/ellipsoid.e2e.test.ts`, `tests/e2e/golden.e2e.test.ts`.

### `__bh.presets` → object `Record<string, Preset>` (96 keys on 6 Nov 2026)

The built-in scenes. Each value is a partial `Settings` plus `time?`, `mission?`, `pose?` (a body view such as `"iss"`, `"earth"`, `"fleet"`, or `{ body, at:[lat,lon], altKm, look, retrograde?, … }`), `issDistance?`, and `fall?` (no ship: the camera falls freely from the pose on its velocity, the camera panel's « fall » view — Apollo 11's Earthrise). Tests add or override a scene by writing a key and then loading it with `preset`.

```js
__bh.presets["WGS84 polar audit"] = { ...__bh.presets["game:world"], animate: false, pose: { body: "earth", at: [90, 0], altKm: 400, look: "earth" }, earthClouds: 0 };
__bh.preset("WGS84 polar audit"); __bh.touch();
```
*Used in:* `tests/e2e/planet-detail.e2e.test.ts`, `tests/e2e/ellipsoid.e2e.test.ts`, `tests/e2e/rates.e2e.test.ts` (it reads `presets[name].time`).

### `__bh.scenes()` → string[]

The built-in scene names: `Object.keys(presets)`. Use it to loop over every scene (`tests/e2e/lib/app.ts` does; `scripts/gallery.ts` reads `presets` itself).

### `__bh.settings` → `Settings` (object, 388 fields in `defaultSettings()` on 6 Nov 2026)

The live settings of the view and the game: every field of `src/settings.ts` `Settings`, read and written directly (`__bh.settings.spin = 0.5`). Writes take effect on the next frame; after a write, call `__bh.touch()` (redraw) or `__bh.refresh()` (rebuild the panels and buttons). `preset` resets every field to `defaultSettings()` except the kept ones (see `__bh.preset`), so a field the scene does not set comes back at its default, not at its last value. Units and defaults of the most used fields:

| field | type | unit / values | default | meaning |
|---|---|---|---|---|
| `spin` | number | a/M, dimensionless | 0.94 | the black hole's spin |
| `distance` | number | M | 36 | the camera's radius (Boyer–Lindquist) |
| `inclination` | number | degrees from the spin axis | 82 | the camera's polar angle |
| `azimuth` | number | degrees | 0 | the camera's azimuth |
| `fov` | number | degrees, vertical | 45 | field of view |
| `target` | Target | `"hole"`, `"star"`, `"wormhole"`, `"barycentre"`, a body (`"earth"`, `"moon"`, `"miller"`, `"iss"`, `"ranger"`, `"lander"`, `"endurance"`…) | `"hole"` | the body the camera orbits or aims at |
| `animate` | boolean | | true | the clock runs (`sim` moves time with `step`) |
| `timeSpeed` | number | M per second | 6 | the time warp (a multiple of the scene's real time) |
| `massSolar` | number | solar masses | 6.5e9 | the black hole's mass, for the physical readouts and the seconds per M |
| `exposure` | number | EV | 0 | exposure (0 = none); `autoExposure` is a separate switch |
| `targetSpp` | number | samples per pixel | 64 | samples of the converged still image |
| `adaptiveIntegrator` | boolean | | true | error-controlled RK4 in the converged pass |
| `noiseThreshold` | number | relative std error | 0.01 | adaptive sampling stop (0 = off) |
| `denoise` | boolean | | true | variance-guided filter on the accumulated image |
| `renderMode` | string | `"physical"` … | `"physical"` | the rendering model |
| `quality` | string | `"low"`, `"medium"`, `"high"`, `"ultra"`, `"realtime"`, `"game"` | `"high"` | quality preset (`QUALITY`) |
| `pixelRatio` | number | canvas ratio | min(devicePixelRatio, 1.5) | image resolution relative to the canvas |
| `temporalReprojection` | boolean | | true | realtime: the previous image carried over by the camera's rotation |
| `showFps` | boolean | | false | the frame rate shown in a corner |
| `autoWarp` | boolean | | true | a hub or manoeuvre sets the warp by itself |
| `disk` | boolean | | true | the accretion disk |
| `jet` | boolean | | true | the relativistic jet |
| `iss` | boolean | | true | the ISS on its real orbit near the Earth |
| `sun` | boolean | | false | a companion star |
| `system` | string | `"none"`, `"gargantua"` | `"none"` | the planetary system from the body registry |
| `wormhole` | boolean | | false | Interstellar's wormhole |
| `anchor` | string | `"hole"`, `"wormhole"` | `"hole"` | what the camera orbits |
| `whL` | number | M (< 0: our side) | -14 | camera position ℓ when orbiting the wormhole |
| `ship` | boolean | | false | the spaceship carrying the camera |
| `vessel` | string | `"ranger"`, `"lander"`, `"endurance"`, `"f35"`, `"a320"` | `"ranger"` | the craft wanted. Applied **at the next flight step with time running** (`switchVessel`, `controller/piloting.ts`): wait `__bh.fleet.active === "<id>"` before placing it. An aircraft chosen for the first time is lined up on the nearest runway (Edwards if none within 60 km), throttle 0 — a placement (`placeAt`, `flyAt`, `glideTo`…) makes a switch still due at once, then places the craft wanted (since 28 Dec 2026; before, the switch overwrote it). A refused switch puts the setting back and says why through `__bh.camera.onPilotMessage`. Each craft keeps its own gear, flaps, brakes, air brake and STOVL while another is flown (`__bh.fleet.config[id]`, `controller/craftsave.ts` — since 13 Nov 2026, audit FX-14; a craft never flown: its gear by its height, flaps and brakes in); the jet's holds, the NAV and the spoilers are let go at a switch, and an air activity begun in the craft left ends, said (`activitiesLeft`, `controller/activity.ts`, since 28 Dec 2026) — but for a craft of the fleet taken over in the fight |
| `f35Variant` | string | `"B"`, `"C"` | `"B"` | the F-35's variant (no F-35A) |
| `crashSpeed` | number | m/s | 4.5 | touchdown sink rate: ≤ ⅔ landed, ≤ 1 hard, above crashed (F-35C: at least 8) |
| `shipMount` | string | attach point (`ship.ts` MOUNTS: `"quarter"`, `"cockpit"`, `"cabin"`, `"dorsal"`, `"chase"`, `"dock"`…) | `"quarter"` | where the camera sits on the craft (`refresh()` after a change). Chosen as the game does (`main.ts setMount`: the look reset), set it with `__bh.camera.viewReset()` after: otherwise the look the scene turned (its `tilt`, its `look` onto a body) stays, and a chase view can leave the craft out of the image (`giant-entry.e2e.test.ts`) |
| `shipLookYaw` | number | degrees | 0 | free look: the camera turned on its mount |
| `navLights` | boolean | | false | the navigation lights |
| `nightLighting` | boolean | | false | the cabin lit red at night |
| `cabinLight` | number | 0 … 1 | 1 | the cabin's ceiling lights |
| `cockpitPages` | string | 8 page ids, comma-separated | `""` | each cockpit display's page (empty: automatic) |
| `autoGear` | boolean | | false | landing gear lowered and raised by itself below 600 m |
| `cloudForm` | string | `auto`, `cumulus`, `cumulonimbus`, `cirrus`, `lenticular`, `mammatus`, `stratocumulus`, `supercell`, `sea` | `auto` | Lowest weather layer's morphology and global map relief. Use `__bh.game.set("weather","cloudy")` or `"storm"` first. Does not change the flying weather. |
| `cloudDetail` | string | `performance`, `balanced`, `ultra`, `cinematic` | `balanced` | Weather volume sampling preference. Balanced and Performance alternate diagonals under moderate motion. Performance prioritises quarter sampling below 4 px. Set with `__bh.game.set("cloudDetail","ultra")`. |
| `weather` | string | a weather preset (`weather.ts`), including `custom` | `"fair"` | Flight and rendering use the same local conditions. Example: `__bh.game.set("weather","custom")` then `__bh.game.set("wx1Cover",66)`. |
| `sunShafts` | number | 0–150 %, steps of 5 | 100 | Direct atmospheric light through the cloud shadow map. Zero uses the deck veil. |
| `wxSpeed`, `wxFrom`, `wxGust`, `wxShear`, `wxTurbulence` | number | 0–35 m/s at 10 m, 0–359° from, 0–25 m/s extra gust, 0–20 m/s shear, 0–3 | 6, 270, 3, 1, 1 | Custom weather only. |
| `wxVisibility`, `wxFogTop`, `wxRain`, `wxLightning`, `wxDust` | number | 50–50000 m, 0–2500 m, 0–100 % each | 18000, 0, 0, 0, 0 | Precipitation, lightning with clouds, dust on Mars. |
| `wxTemperature`, `wxDew`, `wxPressure` | number | −60…50 °C, −70…50 °C, 900–1080 hPa | 18, 10, 1013 | Surface temperature, dew point capped at temperature, QNH. |
| `wx1Base`, `wx1Depth`, `wx1Cover`, `wx1Density` (repeat with 2 and 3) | number | 0–15000 m AGL, 50–12000 m, 0–100 %, 5–200 % | 1100/2000/60/100, 4200/1100/20/100, 9000/700/0/100 | Zero coverage disables a layer. Sorted, merged for bases less than 50 m apart, clipped at the next base and 16 km. |
| `wind` | 0–3 | calm, light, moderate, strong | 1 | the wind and its turbulence |
| `damage` | boolean | | true | the air can destroy the craft |
| `flightMode` | string | `"rocket"`, `"plane"`, `"sf"` | `"plane"` | how the craft flies in the air |
| `antigrav` | boolean | | false | the flight computer's modes hold against gravity for free |
| `autosave` / `autosaveEvery` | boolean / number | s | true / 10 | the flight kept in the browser |
| `hudBank` | boolean | | true | the HUD's bank scale |
| `keyHints` | boolean | | true | the key hints strip |
| `uiScale` | number | 0.8 … 1.5 | 1 | interface scale |
| `voice` | boolean | | true | the voices spoken (callouts, mission control, TARS); off: subtitles only |
| `subtitles` | boolean | | true | the line being said, its speaker named |
| `sound` | boolean | | true | the sound: off, everything is silent and the audio thread sleeps |
| `soundVolume` | number | 0 … 1 | 0.7 | master volume |
| `soundVoice` | number | 0 … 1 | 0.9 | voices volume |
| `soundMusic` | number | 0 … 1 | 0.6 | score volume |
| `soundAlerts` | number | 0 … 1 | 0.8 | the alarms' volume (23 Dec 2026) |
| `soundEngines` | number | 0 … 1 | 0.9 | the flown craft: engines, thrusters, gun |
| `soundWorld` | number | 0 … 1 | 1 | wind, rain, thunder, booms, explosions, the other craft, the stations (23 Dec 2026) |
| `soundAmbience` | number | 0 … 1 | 0.5 | the cabin |
| `soundBeeps` | number | 0 … 1 | 0.8 | the flight computer's beeps, the onboard Linux computer's sound |
| `soundUi` | number | 0 … 1 | 0.35 | the interface's clicks |
| `music` | boolean | | **false** | the score at the flight's great moments (off by default since 23 Dec 2026) |
| `tarsOnline` | boolean | | true | TARS through OpenRouter when a key is there |
| `tarsModel` | string | OpenRouter model id | `"z-ai/glm-5.3-flash"` | the model TARS thinks with |
| `tarsWake` | boolean | | true | his reflexes and rules wake him |
| `tarsRemarks` | boolean | | true | TARS speaks unasked at the flight's moments |
| `tarsHonesty` | number | 0 … 100 % | 90 | his honesty |
| `tarsHumour` | number | 0 … 100 % | 75 | his humour |
| `tarsBudget` | number | USD per hour | 0.05 | what his own initiatives and the on-board computer's programs (`ai`, `tars` of its shell) may cost, together |
| `tarsEar` | string | `"auto"`, `"deepgram"`, `"browser"` | `"auto"` | what hears the pilot |
| `tarsEarModel` | string | `"nova-3"`, `"nova-2"` | `"nova-3"` | Deepgram's recognition model |
| `tarsEarLang` | string | `"game"`, `"fr"`, `"en"`, `"multi"` | `"game"` | the language heard |
| `tarsVoiceEngine` | string | `"auto"`, `"deepgram"`, `"robot"`, `"system"` | `"auto"` | his voice |
| `radioVoiceEngine` | string | `"auto"`, `"deepgram"`, `"system"` | `"auto"` | mission control's and the tower's voices |
| `atcRadio` | string | `"auto"`, `"fr"`, `"en"` | `"auto"` | the airport view's radio (`src/traffic/atc.ts`, 4 Dec 2026): `auto` French between a French airfield (LF…) and a French crew (Air France, HOP, Transavia, French bee, Corsair, … or an F- registration), English otherwise, as there; `fr`, `en` every exchange in that language |
| `haptics` | number | 0 … 1 | 0.6 | the controllers' vibrations |
| `droneStickMode` | `"1"`…`"4"` | — | `"2"` | the FPV drone on a game pad: which stick is which function (mode 2: left throttle and yaw, right pitch and roll). A radio's mode is set on the radio itself (PLAN-DRONE-SIM-AAA DS3) |
| `droneProps3d` | boolean | — | `true` (since 22 Dec 2026) | the FPV drone's props symmetric (3D props): reversed — 3D's lower range, the turtle — they push as hard as forwards; off, cambered props (`prop.reverse`, half the thrust at a speed). Applied only disarmed (`SimState.symmetricProps`); never a photo drone |
| `droneThrottle` | `"centre"` \| `"trigger"` \| `"stick"` | — | `"centre"` (since 21 Dec 2026; `"trigger"` before) | the FPV drone on a game pad: its throttle the stick mode's throttle stick centred as a 3D drone's (released no thrust, up thrust, down the motors reversed — the flight controller in Betaflight's 3D, taken disarmed; never a radio or a photo drone — the Flypad as any pad since 22 Dec 2026, its « trigger » read as its stick: `padThrottleSource`), the right trigger (released 0, pressed full) or the stick as a radio's (down 0, up full) |
| `dronePreset` | `"fpv5-freestyle"` \| `"whoop-65"` \| `"cinewhoop-3"` \| `"longrange-7"` \| `"photo-250"` \| `"photo-720"` | — | `"fpv5-freestyle"` | (DS7, DS8 — 11 Dec 2026) the drone flown: the 5″ FPV, a tiny whoop (25 g, 1S), a cinewhoop (286 g, 4S), a long range 7″ (895 g, 6S Li-ion, a GPS), or a stabilised photo drone (250 g, 720 g); taken at its next relaunch or take (`drone/tuning.ts presetOf`). The FPV ones fly the pilot's rates, gains, loop and camera; the airframe rows (dry mass, pack, KV) are the 5″'s. Paramètres → Commandes → « Drone » |
| `dynamicResolution` | boolean | | false | lower the render scale when the GPU misses its budget |
| `lightPixelCap`, `lightCraftMaps`, `lightKernels`, `lightStillTrace` | string | `"auto"`, `"on"`, `"off"` | `"auto"` | the small machines' lightenings (PLAN-REGLAGES-MACHINES M2, 9 Dec 2026 — each one a toggle, Lab › Render › Small machines): `auto` on a modest device (tier ≤ 1 — `quality-policy.ts` `lightOn`), `on` always, `off` never. `lightPixelCap`: the tier's pixel budget caps the render ratio even without dynamic resolution. `lightCraftMaps`: the traffic's livery atlas at 1024² a layer instead of 2048², the F-35's KTX2 maps without their finest level (a quarter of their memory; changed: the loaded ones made again). `lightKernels`: the tracer's variants kept for two feature keys instead of four (`renderer.variantCacheMax` capped at 2) and 12 specialised modules instead of 32 (`renderer.lightKernels`). `lightStillTrace`: near the Earth a still view (paused, frozen) held on the realtime frames as the raster holds it — no traced refinement, the quality kernel never compiled (`renderer.lightStillTrace`; the photo mode, which clears `rasterHold`, still refines) |

Not in the table (see `Settings` in `src/settings.ts`, 388 fields): the thin disk and jet parameters (`diskTemp`, `jetLorentz`…), the hot spot, the polarization, the wormhole's water, the HUD aids (`hud*`), the gear and the atmosphere's details, the TARS and sound details.

*Used in:* `tests/e2e/cockpit.e2e.test.ts`, `tests/e2e/audio-space.e2e.test.ts`, `tests/e2e/smoke.e2e.test.ts`, `tests/e2e/rates.e2e.test.ts` (`settings.target`, `settings.shipMount`, `settings.weather`, `settings.massSolar`, `settings.timeSpeed`, `settings.wind`, `settings.vessel`, `settings.voice`).

### `__bh.resize()` → void

Re-reads the canvas size and resizes the renderer's targets to `pixelRatio` times the canvas, then redraws. With dynamic resolution on, the ratio is capped to the hardware tier's pixel budget, and the renderer's targets follow the current render scale. Call it after a change of `pixelRatio` or `uiScale`, or when the window's size changed in a test (about 10 e2e files do).

### `__bh.forceScale(x: number | null)` → void

Holds the render scale for the image (0.25 … 1, values out of range are clamped), upscaled by the display; `null` releases it to the governor and puts `renderScale` back to 1. Calls `resize()` itself. The way to sweep resolution in a measure (not `pixelRatio`). Used by 6 e2e files (`raster-motion`, `raster-flight`, `perf-ab`, `lowflight-governor`, `ghost`, `motion-quality`).

### `__bh.offerLighter(rate = 10)` → boolean

The playable floor's proposal shown now, as the governor shows it when the image runs under `LOW_RATE_FLOOR` (15) images a second for
`LOW_RATE_HOLD_S` (12) s in motion on the raster, nothing compiling, the page seen, no bench (`src/game/governor.ts` `slowFor`; Sam's
decision of 15 Nov 2026: proposed, not imposed). In TARS's proposal panel: one step lighter (`quality-policy.ts` `lighterSettings` —
the raster's motion scale the settings' next one down, the scenery balanced, the detail's reach one step nearer), `rate` said. Accept
(`data-testid=tars-accept`): applied through the settings' own path (`panel.setValue`), said by a toast, the next step proposed if still
under the floor. Refuse (`tars-refuse`): `localStorage["kerr.lowrate-refused"]` set — never proposed again on this device (the e2e set
it at boot: no proposal over a measure). False: nothing left lighter, or refused here. *Used in:* `tests/e2e/low-rate-offer.e2e.test.ts`.

### `__bh.jitter` → object

The flight's jitter probe (`src/jitter/probe.ts`, `src/jitter/analyze.ts`; docs/progress/JITTER-VOL.md). While on, it records
every turn of the loop: the rAF stamp, the step given to the flight, whether an image was submitted and when the GPU
finished it, the camera's axes, the view's mount on the craft (`shipMatrix`), the camera shake's turn, the display shake
(`renderer.shake`), the field, the output size, the render scale, the raster's shading rate. Off, it gathers nothing.
`scripts/jitter-lab.ts` drives it, with a screencast video beside it.

### `__bh.jitter.start(max?: number)` → true

Starts recording, clearing what was recorded before. `max` is the ring's size (20 000 turns by default).

### `__bh.jitter.stop()` → true

Stops recording. The samples are kept.

### `__bh.jitter.mark(label: string)` → true

Labels the samples from now on (a lever set, a view). `__bh.jitter.marks()` lists the labels with their rAF stamp.

### `__bh.jitter.marks()` → `{ at, label }[]`

The labels set by `mark`.

### `__bh.jitter.active` → boolean

Whether it is recording.

### `__bh.jitter.recorded` → number

How many turns it has recorded since `start`, the dropped ones included.

### `__bh.jitter.samples(from?: number)` → JitterSample[]

The recorded turns, from the rAF stamp `from` [ms] on.

### `__bh.jitter.report(o?: { from?, to?, sigma? })` → JitterReport

The image's jitter, in output pixels per frame, by cause, over the samples between `from` and `to` (rAF ms). Each layer's
motion per frame is compared with the local trend of its rate (`sigma`, 0.1 s), and what is left is the jitter. Channels:
`flight` (the craft's own attitude), `mount` (the rig and the camera shake), `camShake`, `display` (the whole-image offset),
`view` (all of them together, as the eye gets it), `pacing` (the latency's variation times the image's speed). Each has
`rms`, `p95`, `max`, `freqHz` (as the frames show it), `peakShare`. Also the steps' statistics (`dt`), the completions'
(`present`), the renderer's scale and rate changes, a `ranking` and a `verdict`.

```js
__bh.jitter.start(); await new Promise((r) => setTimeout(r, 5000)); __bh.jitter.report().ranking
```

### `__bh.jitter.levers(o?: { airShake?: number; step?: number | null })` → `{ airShake, step }`

Levers that take one cause out: `airShake` is the display shake's gain (0 removes it), and `step` makes the flight advance by
this many seconds every turn, whatever the loop's interval (`null`: the interval, as played). The camera shake is the
setting `flightShake`. Returns the levers as they are now.

### `__bh.cam` → object

The camera's smoothness sensor (`src/camera/metrics.ts`, docs/PLAN-CAMERA-AAA.md CAM0). While on, it records every drawn
frame: the view's place from the body it is nearest (on that body's ground for our bodies, so the planet's turn and orbit
are not the view's motion), its height over that ground (WGS84 and relief), its look, up and field. Off, it gathers nothing.
`tests/e2e/camera-smooth.e2e.test.ts` drives it.

### `__bh.cam.start(max?: number)` → true

Starts recording afresh (the ring keeps the last `max` frames, 20 000 by default).

### `__bh.cam.stop()` → true

Stops recording; the samples stay.

### `__bh.cam.mark(label: string)` → true

Labels the frames from now on (a situation). The label `"cut"` marks a cut made on purpose: the next frame's move is
forgiven.

### `__bh.cam.active` → boolean

Whether it records.

### `__bh.cam.recorded` → number

The frames kept.

### `__bh.cam.samples()` → CamSample[]

The frames kept: `t` (rAF ms), `ref` (the body), `P` (m), `h` (m), `fwd`, `up`, `fov`, `moving`.

### `__bh.cam.report(o?: { from?, to? })` → CamReport

The faults between `from` and `to` (rAF ms): `jump` (a frame's move over 3× its neighbours' and over 2 % of the height),
`turn` (a frame's turn of the look over 3× its neighbours' and over 1°), `fov` (the field over 3× its neighbours' change
and over 0.5°), `speed` (the speed in heights a second halved or doubled in a frame, both frames moving). Each fault has
its `kind`, frame `i`, `t`, `label`, `score` (the ratio to the neighbours), `size` and `h`. Also `counts`, `worstJump`,
`p95Jump`, `worstTurn`, `frames`, `seconds`.

### `__bh.voyage()` → VoyageFigures | null

The relativistic voyage under way (`src/camera/voyager.ts`, docs/PLAN-CAMERA-AAA.md CAM4), null when none: `name`, `T` and
`Tau` (the world's and the traveller's whole durations [s]), `t` and `tau` (so far [s]), `beta`, `gamma`, `betaPeak`, `a`
(the proper acceleration [1/M]), `u` (the share of the way), `left` [M], `phase` (`accel`, `cruise`, `decel`, `bound` —
held by a nearby world —, `done`), `limited` (a duration asked shorter than the ground's bound allows). G starts one to
the target (`__bh.goTo` too), G again stops it there. Down the wormhole's throat (a goal beyond it) the voyage's `name` is
the wormhole's, its places along the throat's coordinate ℓ (`startThroat`).

### `__bh.tour(stops: Target[], hold?: number)` → string | null

An itinerary (`src/main.ts`, docs/CAMERA.md): a voyage to each stop in turn, `hold` wall seconds (2.5) at each before the
next — through the wormhole by itself where a stop lies beyond it (a voyage to the mouth, down its throat, on). null: begun;
else why not. `["saturn", "wormhole", "hole"]` from the Earth: Saturn, the wormhole, Gargantua. Used by
`scripts/camera-video.ts tour`.

### `__bh.touring()` → { stop, i, of } | null

The itinerary under way: the stop voyaged to now, how many begun (`i`) of how many (`of`); null when none (its last stop
reached and held).

### `__bh.trafficFocus()` → { focus, here, moves, status, at, asks, planes, ships }

The real traffic's focus (`src/traffic/focus.ts`, docs/CAMERA.md "The traffic about the camera"; 24 Nov 2026) and the
feed's state (`src/traffic/feed.ts`), copied. `focus`: where the traffic is asked — `{ lat, lon }` [°, WGS84 geodetic],
`alt` [m over the sea, `geoNow`'s], `airR`, `seaR` [km], `who` (`"craft"` the flown craft, `"view"` the view's eye: the free
camera with no craft, a spectator 60 km or more from the craft, a subject or a tour), `jumps` (its moves of half a radius
or more so far) — or null (the setting off, the title screen, far from the Earth, the view above 160 km). `here`: the place
followed now, even off (`{ lat, lon, alt }` or null — the sea's own life is made about it). `moves`: its re-centrings so far
(a quarter radius each: a free camera flown fast must not add one each frame). `status`: the feed's (`off`, `waiting`,
`live`, `error`, `offline`); `at`: the place last asked (null off); `asks`: `{ air, sea, trace }` sent so far (the relay's
pace: air 15 s — 10 s after a jump —, sea 10 s — 5 s —, a trace 15 s); `planes`, `ships`: how many held. The aircraft and
ships themselves: `__bh.camera.trafficNow()`, `__bh.camera.seaNow()` (Earth-fixed metres; each aircraft also its `alt` over
the ellipsoid and `msl` over the sea — the label's —, and since 24 Nov 2026 its place against the game's runways,
`src/traffic/runway-phase.ts`: `phase` — `parked`, `taxi`, `takeoff`, `landing`, `approach`, `climb`, `cruise`, `descent`,
`rotor` —, `gear` 0 up … 1 down as drawn and `gearWanted`, `over` its wheels' height over the ground [m], `runway`
`{ key, a, c, pull }` — the way it lines up with, « KSFO:KSFO 10R< » for 28L, its distance past the threshold and off the axis
as reported [m], how far it is drawn pulled onto it —, `landing` its touchdown made up through a gap in its reports,
`traffic/landing.ts`), their marks
`__bh.camera.trafficOverlay(fmt, __bh.camera.viewController())`, `seaOverlay(fmt, view)` — the view's controller places
them from the view (a spectator's, else the camera's own). What the renderer draws of them: `__bh.renderer.combatOthers` (in a spectator's view in flight, since 1 Dec 2026, the air fleet too — `camera.wingShips(view)`), each
airliner's instance with (since 24 Nov 2026) `cast` (on the ground or under 60 m over it: its shadow in the craft's shadow map's
second half when the view looks at it — `src/ship-casters.ts`; the ships `cast` too) and `traffic` `{ gear, livery, pose? }` — its gear
0…1 (the plain meshes' baked gear folded by it, `ship.wgsl` `trafficGearPos`) and its airline's colours by its callsign
(`src/traffic/livery.ts` `liveryOf`: `icao`, `pattern`, `tail`, `stripe`, `body`, `engine` — on the plain meshes and on the game's
A320 drawn near the view alike). Measuring levers: `__bh.camera.trafficRigMax` (none: 4 — the game's A320 drawn for that many at
most within 4 km; 0: all plain) and `__bh.renderer.ship.trafficCast` (true; false: the traffic's and the ships' shadows left out).
`__bh.renderer.trafficRigVisible(instance, settings)` → boolean reports the actual rig/plain choice (mesh availability,
projected size and hysteresis). The internal callback `__bh.camera.trafficRigVisible(instance)` delegates to it with
`camera.viewSettings()` so traffic lights and atmospheric sources use the same model and origin as the renderer.
The airport subject reserves the first mesh/light slot even beyond the usual selection radius; hiding the UI keeps
physical lights and hides labels.
e2e: `traffic-free-camera`, `traffic-runways` (a made-up feed: `camera.traffic` replaced, `camera.trafficClock` the test's — gear,
liveries, shadows and their costs since 24 Nov 2026).

### `__bh.spectate(on: boolean)` → boolean

Puts the camera out of the ship as a free spectator (`on: true`; the ship goes on flying) or back into it (`false`). Returns whether the spectator is out. Refused with a toast ("fly one first (K)") when no craft is being flown: the spectator starts only from a piloted ship (`startSpectator` in `controller/spectator.ts`). No e2e test calls it.

### `__bh.airport` → { start, stop, mode, next, caption, state, brief, activity, audit }

The airport view (`src/controller/airportview.ts`, `src/cine/airport.ts`, `src/ui/airportui.ts` — docs/PLAN-AEROPORT-AAA.md): an
airport's real arrivals and departures filmed one after the other by a director, the game's HUD and panels hidden (`body.airport-mode`),
its own panel (the queues, the card of the one filmed) and its broadcast caption shown.
- `await start(code?, mode = "auto")` → its code: an airport by ICAO/IATA code (none: the nearest with a paved runway of 1 800 m
  within 80 km), the free camera out, the game's clock set to the moment the traffic is drawn at (now less `trafficDelay`), real
  time. Throws `no airport …` or why (no paved runway, no free camera).
- `stop()`; `mode(m)` — `"auto"` or a shot: `"tower" | "threshold" | "touchdown" | "rotation" | "climbout" | "chase" | "cockpit" |
  "drone"`; `next()` — the next movement (the one followed let go).
- `caption()` → `{ title, line, eta, runway, shot, dep, free } | null` — the one filmed (`eta`: seconds to its touchdown or lift-off).
- `state()` → `{ code, name, mode, shot, current, done, queue: [{ id, cs, type, runway, eta, dep, gnd, over }] } | null`.
- `activity(enabled?: boolean)` → `{ active, code?, enabled, network, weather, aircraft }` : lit l'expérience
  aéroport ; active/désactive les mouvements complémentaires seulement. Réseau `osm|tiles|null`, météo avec
  source/bulletin/vent ; chaque avion donne `id`, `type`, `source` (`observed|reconstructed|synthetic`), phase,
  `crabDeg`, vitesse dans l'air [m/s], âge des données [s]. `presentation` contient `{ at, estimated:true, gear, gearWanted, flap, spoiler, reverse, n1, events:[{key,at,estimated}] }` : temps retardé en secondes Unix ; positions normalisées 0…1, N1 en %, événements estimés bornés à 12, remis à zéro aux sauts temporels/lacunes >20 s. `state().experience` donne le même état et
  `state().queue[].provenance` distingue les mouvements. L'outil TARS `airport_activity` utilise la même action.
- `audit(enabled?: boolean)` → `{ enabled, rateHz:1, dropped, frames }` : sonde désactivée par défaut. `audit(true)` active et remet à zéro ; `audit(false)` désactive et vide. **Chaque appel draine** les enregistrements. Une capture par avion et seconde du temps accepté, avant/après contraintes sol/piste : rapport reçu, couverture historique, ajustement, reconstruction d'atterrissage, pose avant piste, placement piste et état final. Tampon borné à 4 096 éléments ; `dropped` compte les pertes depuis la dernière activation. Diagnostic de comparaison, pas une autorité de simulation. Exemple : activer, puis drainer toutes les secondes pendant une observation réelle.
- Pendant ce mode, la météo réelle fait autorité ; l'ancien préréglage est restauré à la sortie. Le vent en
  altitude est un profil estimé à partir du vent de surface, pas une observation ADS-B.
- `camera.trafficAirport` porte `code`, `net`, `weather`, `activity` ; `TrafficCraft` ajoute `provenance`,
  `airspeed` [m/s], `yawRate` [rad/s], `crab` [rad], `contact` (compressions nez/gauche/droite [m]).
- `renderer.trafficLamps` contient les sources physiques `{at, colour, size}` en axes caméra [m], RGB linéaire.
  Elles passent par la profondeur GPU complète, jamais par le canvas d'étiquettes.
- `brief()` → `{ code, lat, lon, mode, shot, current, subject, eyeDist, fov, queue: [{ id, eta, dep, rw }] } | null` (`current` : l'avion filmé — celui d'une coupe pendant l'attente du sujet ; `subject` : celui de la séquence ; `eyeDist` [m] et `fov` [°] : la caméra) : l'état léger de la vue, sans le calcul de
  l'expérience (l'échantillonneur du rejeu le lit deux fois par seconde) ; `audit(on?, rateHz = 1)` : la sonde du trafic à `rateHz`
  relevés par avion et par seconde (2 pour le rejeu 3D des e2e — docs/FLIGHTLAB.md), vidée à chaque appel.

*Used in:* `scripts/airport-look.ts`, `tests/e2e/airport-experience.e2e.test.ts`, `tests/e2e/traffic-lamps.e2e.test.ts`.

### `__bh.viewAt(lat, lon, { altM?, heading?, pitch?, fov?, tripod?, body? })` → string \| null

A photograph's view on the Earth (`cameraAt` in `src/main.ts`): with `tripod`, the tripod set on the ground at the geodetic
latitude, longitude [°]; else the free camera at the place itself, `altM` [m] over the WGS84 ellipsoid. Either faces `heading`
[° from the north], pitched `pitch` [°] (over the geodetic horizontal), through a vertical field `fov` [°] — the view's own lens:
the spectator's when a craft is flown (`camera.viewController().s.fov`, not `settings.fov`). A craft flown flies on (the
spectator). Each call is a cut: the view placed anew, even over one already placed. `body`: another of ours (default
`"earth"`; latitude and east longitude on its own axes, `altM` over its figure). Returns why not, or null. *Used in:*
`tests/e2e/coast-refs.e2e.test.ts` (the T7 reference photographs reproduced), `tests/e2e/iss-sunset.e2e.test.ts`.

### `__bh.camera.ilsRunways(field?)` / `__bh.camera.ilsStart(field?, { runway?, hold? })`

The ILS's runway chosen (`src/controller/ils.ts`, Sam, 5 Nov 2026). `ilsRunways` lists the runways an approach can take at the
airfield named (ICAO or name), or at the nearest one within 150 km: `{ field, auto, ends }`, or null when there is none. Each
end is `{ id, rwy, len, wind }`:
- `id` is its number (05, 23L);
- `rwy` is the ILS's runway (threshold, heading, level over the sea);
- `len` is its length [m];
- `wind` marks the end in use (into the wind, or the published one in fair weather).

Every paved runway of 900 m or more is listed (its runway tile in), the longest first. `auto` is the end taken when none is
asked — since 15 Nov 2026 (PLAN-APPROCHES AP1) the automatic choice below, not « the longest runway, into the wind ».

`ilsStart(field, { runway, hold?, rwy?, base? })` engages the approach on that end: « 13 », « RWY 05 », « 23L », or both ends « 05/23 » for that
runway's end in use. It **always returns a message**: on success `"ILS approach: <rwy>, N km"`; a refusal (`"ILS: …"`, `"… refused"`) when the field has no such runway, or when the 3° slope runs into the relief
(`glideClearance`, `game/ils.ts`) — test the text, not null. On the A320 it hands the approach to its own FMGC (`a320Approach`; its fields in knots, feet, degrees). When the margin over the relief is thin, it says so. Each end of `ilsRunways` also
carries `clearM`, the slope's least clearance [m].

### `__bh.camera.approachSelect(sel, by?)` / `approachState()` / `approachResolve(o?)` · `__bh.sys.approaches(code)`

The approach chosen (PLAN-APPROCHES AP1, `src/controller/approach.ts`): the simulation's state `approachSel = { field, rwy, approach,
entry }`, each « auto » or named (`field` an ICAO code, `rwy` an end « 31R », `approach` an id « I31R » — ILS —, « L… » LOC, « X… »
LDA/SDF/IGS, « C… » built), with its generation `approachGen` counted at each change; saved with the flight (the `craft` block).
- `approachSelect({ field?, rwy?, approach?, entry?, via? }, by)` changes it, checked (`via`, AP3: a published transition of the
  approach by its first fix « ARCHI », « none » for vectors, « auto » the nearest): the field known (fetched when its tile is not in:
  « its data coming »), the end and the approach its own; a new field puts its end and approach back to « auto ». **Returns a
  message** (« Approach: LFTH C23 (test) », « Approach: LFTH has no runway 99 »).
- `approachState()` → `{ sel, gen, resolved }` — `resolved`: what was last flown: `{ field, rwy, approach, kind, source: "navdat" |
  "built", fieldWhy: "named" | "selected" | "plan" | "ahead" | "nearest", why: { wind: { head, cross } | null, aid, way: { km, turn } } }`.
- `approachResolve({ name?, runway? })` → the ILS's runway and the resolution, `{ say }` (a refusal) or « loading » — what
  `ilsStart` uses: the field named, else selected, else the flight plan's destination, else the nearest **ahead** (±60° of the track)
  within 150 km (the game's own sites too); its end and approach selected, else chosen (`game/approach-choice.ts`): a tail wind over
  10 kt or a cross wind past the craft's limit out, from 5 kt the end into the wind; then the aid (ILS by category, LOC, built);
  a tight runway paid for (A320: 2 000 m; F-35: 1 500 m); then the way in (the path to the approach's IF and the turns).
- `approachesAt(code)` → the airfield's approaches now (its tile asked; null: the field not known yet); `approachForField(code, from)`
  → `{ f, a, via }`: the approach a flight would fly there without being in the air — the selection, else the automatic choice
  seen from `from` (the flight plan's arrival, the MCDU's ARRIVAL and RAD NAV). `routeProcedures()` puts the chosen
  approach's transition and final in the plan — the FAA's, nav.dat's or the built one's legs (« IA23L, IF23L, FF23L »; AP-R: the fixed
  « IAF23L, FAF23L » kept only for a game's own site without an approach) (`proc: { kind: "arr", rwy, approach, join }`; passing the IF — `join` — in NAV,
  the jet's or the A320's FMGC, engages the approach).
- `__bh.sys.approaches(code)` → every approach of the airfield (`world/approaches.ts`, async): each end's real ones — in the US the
  FAA's published ones (`source: "cifp"`, cycle « 2611 »: ILS, LOC, LDA, RNAV « R28R-Z », VOR « V13L », NDB, with their own
  transitions, final and missed approach, altitude constraints and speeds), elsewhere nav.dat's ILS (`source: "navdat"`, nav.dat's
  kept at an end for a kind the CIFP has not there) — (`loc { lat, lon, crs, freq [kHz], ident, cat, range }`, `gs { …, angle }`,
  `dme`, `markers`; `was`: the runway's name in the data when ours differs) then the built one — `final`, `transitions`, `missed`
  legs (ARINC 424 types: `IF TF CF DF RF HM CA VA`, the others mapped; `alt [at or above, at or below]` over the sea, `spd` m/s,
  courses true), `dh { m, why }`.

The join (PLAN-APPROCHES AP2, `game/approach-plan.ts`): planned at the engagement, and again after a missed approach, in
`camera.ilsRun.join` (and `camera.a320App.join`, AP3) `= { plan: { entry: "straight" | "vectors", pts: [{ name: "DOG" | "INT" | "DW" |
"BASE" | "JOIN", x, y, lat, lon, alt, floor }], msa, floors: [{ x, m }] }, i }` — `x`, `y` the runway's frame [m] (along the final from the threshold, across it), `alt` and `m`
over the sea; `i` the point flown to. Straight in from behind the final (on its line: no point, the localizer intercepted at once);
else a downwind 6 km off the final on the craft's side, out to 24 km, a base to the join 16 km out. Each point ≥ its legs' ground
+ 300 m (`floor`: its legs' ground, 2 km either side, + 300 m); `floors` the step-down — the highest floor still ahead held until
the glideslope is captured (the slope not captured where it is under it). Too high to reach the join at 3° (the A320: 2.5°), track
miles: a dogleg `DOG` on the craft's side straight in, the base pushed out on vectors; each point no lower than the craft's height
less the path to it at that slope. A built approach is out of the choice (`choice.table[].out === "relief"`) when its slope is
« thin » over the relief, or when the relief round its outer part (4–26 km out, 7 km either side, + 1 000 ft) is over the slope at
the join (`boxOverSlope`, `controller/approach.ts`: Nice's 22R from the north-east).

*Used in:* `approach-auto.e2e.test.ts`, `approach-join.e2e.test.ts`, `a320-approach-join.e2e.test.ts`, `apprendre-avions.e2e.test.ts`
(through `ilsStart`).

On the A320 the same call flies its FMGC (`camera.a320Approach`, `controller/a320ap.ts`), state in `camera.a320App`:
- the ILS is tuned on that end;
- `leg: "entry"` flies the join planned (above; AP3, 15 Nov 2026 — before, a fixed entry point 22 km out reached straight): the
  FCU's heading along its legs, its altitude level at the approach's (`altFt`), higher where a leg's relief asks; APPR armed on
  its last leg only; then `intercept`: the axis aimed at 13 km out; a round again plans the join anew. An FCU target moved during
  ALT*, or one now the other way of an OP DES/CLB, is pulled again;
- LOC, G/S, LAND, FLARE and ROLL OUT follow;
- the flaps and the gear go out a step at a time;
- the touchdown is graded in `camera.ilsLast`.

`approachAudio()` says the approach flown in the headset: `{ key, ident, marker }` — its localizer's ident once received, the
marker beacon (nav.dat's) over which the craft is (PLAN-APPROCHES AP9). The clearance is said on the radio with real values when an
approach is engaged (« Sofia approach: cleared ILS approach runway 09, descend 2000 m, QNH 1013 »; no altitude when established).
`ilsOff()` disarms it; `ilsGoAround()` asks the missed approach (the F-35's climbs ahead and rounds again, the A320's levers to
TOGA — PLAN-APPROCHES AP8; TARS's and the crew's « go around » use it). `approachPreview()` says what an engagement now would fly
without recording it, `approachFields()` the airfields to choose from (the plan's destination, the selected, the nearest ahead) — and, first,
the carriers at sea within 150 km (`why: "carrier"`, code `R91`, `CVN78`… — PLAN-GUERRE-AAA W7). A carrier selected (`approachSelect({ field: "R91" })`)
has no runway nor procedure: `ilsStart()` (or `ilsStart("R91")`) engages its recovery by instruments — the F-35C's Case III `trapLand`, the
F-35B's `deckLand`, refused in the A320 —, beyond 35 km first flown to it at angels 6 (`camera.cvTransit`, its bearing steered each second).
The wheel's « Approach » sector (ui/approach-wheel.ts) and TARS's
`approach` tool (`runway`, and `action: "runways"`) use the same calls. *Used in:* `tests/e2e/ils-runway.e2e.test.ts`,
`tests/e2e/approach-wheel.e2e.test.ts`.

### `__bh.issCamera(id: "sen-nadir" | "sen-horizon" | "sen-docking" | "nasa-harmony" | "back")` → string \| null

Q6-ISS ISS4: looks through one of the ISS's live-stream cameras (`issCameraView` in `src/main.ts`, the same action as the
Camera panel's "The ISS's live cameras" and TARS's `camera` tool `issCamera`). It targets the ISS, puts the eye at the camera's
mount on the station's LVLH axes, along its line of sight with the picture's up and field across from the registry
(`src/system/iss-cameras.ts` `issCameraFrame`; drawn by `camera/subjectcam.ts`), and sets `settings.issView` (a scene setting:
saved and replayed). `"back"` gives the view held before back (`viewHold`/`viewBack`). A drag turns the head; choosing the
camera again restores its native framing. The scene's clock and the craft's state are left as they are; a craft flown flies
on — the view is the spectator's (F3). Refused (the reason is returned) from the ship's own view. *Used in:* `tests/e2e/iss-cameras.e2e.test.ts`.

### `__bh.issCameras()` → `{ id, label, status, calibrated, fovDeg }[]`

The registry's cameras in order, with their name and status (calibrated on the live stream, or estimated) in the interface's
language, and their horizontal field [°] (`null`: none known; the view then uses 60°).

### `__bh.mode` → object

The game's four modes (`src/game/modes.ts`, the top bar `src/ui/topbar.ts`; PLAN-MODES-AAA M1):

- `"ship"`: a craft flown, the view on it.
- `"foot"`: walking (the third-person explorer).
- `"free"`: the free camera anywhere in the system. With a ship flown it is the spectator, and the ship flies on.
- `"photo"`: the photo mode, opened over one of the other three.

The mode is read each frame from `settings.ship`, `camera.piloting`, `camera.spectating`, `camera.character.active`
and the photo mode. The top bar's tabs, F1–F4, TARS's `set_mode` tool and `/play` change it through the same
plan (`planMode`).

### `__bh.mode.get()` → `"ship" | "foot" | "free" | "photo"`

The mode now (`modeOf`).

### `__bh.mode.set(m)` → string \| null

Puts the game in a mode, without a toast. Returns why it was refused, or `null`. The steps:

- **ship:**
  - from the photo mode, it is closed;
  - on foot, the explorer boards (at the hatch, within 3 m) or else stops walking, the view carried back onto the
    craft;
  - from the spectator, the view goes back on board;
  - with no ship in the scene, the Ranger is put in.
- **foot:**
  - out of a landed craft at rest (`disembark`);
  - else the explorer is set down on the solid world under the camera (`camera.groundBelow()`, within 2 radii).
  - Refused far from any ground, or during an offline render.
- **free:**
  - with a ship flown, the spectator;
  - from foot, the walker's camera stays out where it was (the spectator with a ship; the free camera without
    one).
- **photo:** the photo mode over the current mode. Leaving it (Esc, or any other mode) goes back to that mode.

### `__bh.mode.state()` → `ModeState`

What the mode is read from: `{ ship, piloting, spectating, onFoot, photo, photoOver, landedStill, groundBelow,
rendering }`. `groundBelow` is the id of the solid world under the camera, or `null`.

### `__bh.mode.bar()` → `{ mode, hidden }`

The top bar: the mode its tabs show, and whether it is hidden (the slim handle with TARS shown instead).

### `__bh.mode.hideBar(on: boolean)` → void

Hides the top bar (`true`) or shows it again (`false`). The choice is remembered in the browser
(`kerr.topbar.hidden`).

### `__bh.snapshot(name?: string)` → Promise<Response>

Exports the current view as a PNG (`renderer.exportPNG(settings)`) and POSTs it to the dev server at `/__snapshot?name=…` (`snapshots/<name>.png`, default name `"snapshot"`; the server's own pages only — a POST without `Origin` or from another origin is refused, 403, since 13 Nov 2026, audit QA-20). The POST goes to `server.ts`, which answers 404 `disabled` outside dev (the `fetch` does not throw). Run it in the dev server only.

```js
await __bh.snapshot("pass-2")
```
*Used in:* no e2e test and no script in `tests/` or `scripts/` calls it.

### `__bh.render(name: string, preset: string | null, patch?: Partial<Settings>, o?: Partial<OfflineOptions> & { time?: number })` → Promise<string>

An offline still at 1920 × 1080, 128 samples per pixel by default, after `applyPreset(preset)` and the `patch`. It waits for the Earth's maps and terrain (up to 30 s), then runs the offline job to the end (`renderer.startOffline`), saves `snapshots/<name>.png` and returns `"<name>: <seconds> s"`. Throws on a renderer error, returns `"cancelled"` when cancelled. `animate: false`, `exposure: 0` and `renderMode: "physical"` are set first, then the `patch` on top. `o.time` is the scene time of the still (default: the current `sim.time`).

```js
await __bh.render("hero", "Kerr a=0.94, near edge-on", { exposure: 0.3 }, { width: 1920, spp: 128 })
```
*Used in:* no e2e test (the offline renders are for the sets of pictures).

### `__bh.video(name: string, o?: { seconds?: number; fps?: number; rate?: number; path?: (u: number) => Partial<Settings> } & Partial<OfflineOptions>)` → Promise<string>

A video of the current view: each frame an offline render at the scene's time advancing by `rate` M per second of video (`rate` defaults to `settings.timeSpeed`). With `path(u)` (u from 0 to 1) the camera moves frame by frame instead; without it the scene runs live, stepped by the video at 1/60 s. H.264 in an MP4, posted to `snapshots/<name>.mp4`. Progress is in `videoState`. Returns `H.264 at W×H not supported` as its result (it does not throw) when the browser has no encoder. It sets `settings.timeSpeed` to `rate` for the video and restores it afterwards. Defaults: 10 s, 30 fps, 1920 × 1080, 24 spp.

```js
__bh.video("pass", { seconds: 10, fps: 30, rate: 8, width: 1920, height: 1080, spp: 24, path: (u) => ({ azimuth: 40 + 12 * u }) })
```
*Used in:* `tests/e2e/gpu-startup.e2e.test.ts` (an injected failure, one second at 1 fps, to test that a failed video leaves the game alive).

### `__bh.videoState` → `{ frame, frames, started, done, result }`

The last video's progress: `frame` (frames done), `frames` (total), `started` (performance.now ms), `done` (boolean), `result` (the message: `"<name>.mp4: N frames in S s"`, `"cancelled"`, or the error text).

*Used in:* no direct e2e read; the video's own status.

### `__bh.captureScenes(names?: string[], maxMs?: number)` → Promise<number>

For each scene: applies its defaults and the scene (`quality: "high"`), waits until it converges (still scenes; flights and missions get 9 s), crops the picture to 16:9, 640 × 360, and posts it to `snapshots/scene-<slug>.webp`. Returns the number of scenes. Then run `bun scripts/scene-thumbs.ts`. `maxMs` (default 14 000) caps the wait for a still scene.

```js
await __bh.captureScenes(["Earth: sunset from orbit"])
```
*Used in:* `scripts/gallery.ts` (one scene at a time, line 226); `scripts/scene-thumbs.ts` only mentions it in its comments.

### `__bh.skyLoading` → Promise<unknown>

The real sky's loading (`renderer.loadSky()`), resolved once it is in (it redraws then). A failure is caught and logged, so the Promise resolves in every case: the procedural sky is used when the real one is not there. Await it before a sky screenshot.

### `__bh.mx` → object

The multiple-exposure runners the game wires into the automation (PLAN-CIEL C8): `runAnalemma`, `runEclipse`, `runTrails`, `runMoonPath`, `runIss`, `issPasses`, `planEclipse`, and the `host` and `dialog` objects of the multiple-exposure feature. This entry only names them; their own arguments are not documented here.

`__bh.mx.framedView()` → `{ lat, lon, az, alt, fov } | null`: the view framed on the Earth's ground (on foot, the tripod, the free camera near the ground) — its own geodetic place [°], its aim (azimuth from the north, altitude, from the geodetic zenith) and its vertical field [°]; null when the view is not on the Earth's ground (flying a ship). What a multiple exposure takes "from this view". *Used in:* `tests/e2e/multiexposure.e2e.test.ts`, `tests/e2e/observatory.e2e.test.ts`.

### `__bh.verify` → object

The page's own monitor of the game's invariants ([PLAN-VERIFICATION-REELLE](PLAN-VERIFICATION-REELLE.md) V3,
`src/verify/runtime.ts`), on by default (setting `verifyWatch`, Labo › Game › Verification). Each frame, and each
`__bh.step`, it reads on the live controller the state invariants of the real-code explorer (`FLT-1` at most one automation
flies the aircraft, `FLT-3` the A320's guard, `FLT-5` nothing after ejection, `FLT-6` finite throttle and pose). It also checks
that each change of the guidance state is an edge of the declared machine (`MCH:guidance`, `src/verify/machines/guidance.ts`).

- `__bh.verify.report()` → `{ ok, frames, state, steps, violations }`:
  - `state` is the guidance state now (`"f35:ils"`, `"a320:idle"`, `"ejected"`), and `steps` the state changes seen;
  - each violation has its `id`, `why`, the `frame` it began at, how many `frames` it lasted, and the `craft`.
- `__bh.verify.reset()` empties the log; the e2e journeys reset it after each test (`tests/e2e/lib/verify.ts` `verifyClean`).
- `__bh.verify.watch(on = true)` turns the monitor on or off. It writes `settings.verifyWatch`.
- `__bh.verify.witness()` → `{ caught, seen }` is the monitor's positive witness, run on the live game without writing to it:
  - two automations at once, seen through a lens;
  - a step the machine forbids.

  Both must be caught. The Labo's *Witness* button runs it.
- `__bh.verify.machine.states()`, `.edges()` (without self-loops) and `.mermaid()` give the guidance machine and its graph.

```js
__bh.verify.report().ok === true
```
*Used in:* the 12 `journey` e2e (`airport-ui`, `apprendre-*`, `parcours-*`) through `verifyClean`.

### `__bh.graphicsDiagnostic()` → object

The GPU diagnostic report (`gpu-diagnostics.ts`): `version`, `timestamp`, `status`, `stage`, `elapsedMs`, the adapter and the events (`events[].message`), and `previousIncompleteSession` when the last session ended unexpectedly. The same report the page downloads as `graphics-diagnostic.json`.

```js
__bh.graphicsDiagnostic().events.filter((e) => e.message.includes("after the first image")).length === 2
```
*Used in:* `tests/e2e/gpu-startup.e2e.test.ts` (4 lines use it).

### `__bh.menu` → object

The menus (PLAN-TITRE-AAA; [MENUS.md](MENUS.md)): which is up, on which screen — and opened by the tests.

| member | what it is |
|---|---|
| `state()` | `{ title, pause, settings, entry }`: the title's screen (`"title"`, `"mode:ship"`, `"plane:field"`, `"credits"`…), the pause's (`"pause"`, `"pause:save"`, `"pause:load"`, `"pause:leave"`), the player's settings' tab (`"game"`, `"graphics"`…), the entry's veil up (boolean) — each null when closed |
| `title(mode?)` | the title opened; with a mode (`"foot"`, `"plane"`, `"ship"`, `"free"`), that mode's launch screen alone — its back the pause |
| `pause()` | the pause opened |
| `settings(tab?)` | the player's settings opened, on a tab |

### `__bh.ui` → object (`UiActionRegistry` + `WindowManager`)

Unified UI action registry, side-effect tracer, and AAA window manager (`src/ui/core/actions.ts`, `src/ui/wm/window-manager.ts`, Refonte UI AAA L0–L6).

### `__bh.studio` → object (`Studio`)

Offline high-quality Studio renderer (`src/studio/studio.ts`, `PLAN-RENDU-VIDEO-AAA`): `start(job)`, `cancel()`, `state()`, `last()`.

### `__bh.telescope` → object (`TelescopeApi`)

Astronomical observatory & telescope controller (`src/telescope/controller.ts`): motorized mount tracking (`equatorial` North-up / `altaz` sidereal / `ground` fixed), up to 16 simultaneous deep-sky layers (live CDS HiPS2FITS + imported FITS / Astro-TIFF 1.0), per-layer GPU stretch, colorization, scientific colormaps, multi-band channel mapping & band splitting, and TARS parity.

| member | what it is |
|---|---|
| `open(drawer?)`, `close()`, `drawer(tab)` | open/close the observatory eyepiece and switch drawers (`targets`, `catalog`, `layers`, `instrument`, `capture`) |
| `aim(query, at?)`, `aimRaDec(raDeg, decDeg, label?, fovDeg?)`, `aimOnline(query, fovDeg?)`, `recenter()` | slew & lock the mount onto a Messier/solar-system/SIMBAD object or J2000 coordinates, or recenter the active target |
| `setMountMode(mode)` | set motorized mount drive: `"equatorial"` (North up + Earth-rotation compensation, default), `"altaz"` (local horizon + Earth-rotation compensation), or `"ground"` (Earth-fixed tripod) |
| `setFov(fovDeg)`, `setNorthUp(on)`, `setExposureEv(ev)`, `setAutoExposure(on)`, `setReticle(style)`, `setMeasures(on)`, `setVignette(on)`, `setCleanView(on)`, `setSkyOption(key, on)`, `setSkyOpacity(op)`, `setNightVision(on)` | optical, eyepiece, grid and night-vision controls |
| `layers()` | list all layers in the unified N-layer compositing stack (bottom-to-top Z-order, up to `MAX_DEEP_SKY_LAYERS = 16`): `{ id, kind, name, surveyId?, meta?, style, hasCutout, canSplitBands, soloed }` |
| `importLayerBytes(buf, name, style?)`, `importLayerUrl(url, style?)` | parse a FITS or uncompressed Astro-TIFF 1.0 (including exact 2×2 `CD`/`PC`/`CRPIX` TAN WCS and multi-band cubes) and append it as a new independent layer in the stack |
| `updateLayer(id, patch)` | update per-layer `visible`, `opacity`, `blendMode` (`add`/`screen`/`fade`/`lighten`), `intensity`, `tint` (`none`/`red`/`green`/`blue`/`halpha`/`oiii`/`sii`/`hbeta`/`ir`/`uv`/`custom`), `tintColor` (`#rrggbb`), `tintStrength`, `colormap` (`none`/`inferno`/`magma`/`viridis`/`plasma`/`cyanhot`/`fire`/`cool`/`gray`), `stretchCurve` (`linear`/`asinh`/`log`/`sqrt`), `blackPoint`, `whitePoint`, `stretchA`, `gamma`, `invert`, `brightness`, `contrast`, `saturation` |
| `setLayerBands(id, [r, g, b])`, `splitLayerBands(id)` | remap `[R, G, B]` planes on a multi-band FITS layer (e.g. DESI DR10 `grz`/`griz`) or split each plane into its own colorizable monochrome layer |
| `moveLayer(id, -1 \| 1)`, `soloLayer(id \| null)`, `removeLayer(id)`, `clearImportedLayers()` | reorder Z-stack, isolate a single layer, or remove imported layers |
| `applyStackPreset(preset)` | apply astrophotography palette presets across imported layers: `"sho"` (Hubble SII/Hα/OIII), `"hoo"`, `"rgb"`, `"natural"`, `"reset"` |
| `deepSky(opts)`, `overlay(opts)`, `importUrl(url, slot?)`, `importBytes(buf, name, slot?)`, `importLegacyFits(slot?, layer?)`, `clearImport(slot?)` | live CDS survey / DESI Legacy Survey FITS controls and legacy 2-slot helpers (synchronized with the unified N-layer stack) |
| `resolve(query)`, `coverage()`, `identifyField(limit?)`, `surveys()`, `messier()`, `injectSynthetic(opts)`, `capture(annotated?)`, `state()` | online Sesame/MocServer/SIMBAD queries, synthetic WCS test injection, PNG capture, and full live state snapshot (including `mountMode`, `siderealTracking`, `layers`, `soloLayerId`) |

### `__bh.ui` → object (`UiAutomationApi`)

Interactive UI surface & window manager controller (`src/ui/graph/`):

| member | what it is |
|---|---|
| `open(id, arg?)`, `close(id)`, `toggle(id, arg?)` | open, close, or toggle any of the 42 registered interactive UI surfaces with explicit guard & before/after snapshot. Since 9 Dec 2026: `map-view` (the full-screen map, M) is one of them; a surface that refuses to open says why — `{ ok: false, refused }` (the sky's events off the Earth, a replay without a tape), no longer `ok` with nothing open (V10 lot 11) |
| `dispatch(actionId, arg?, source?)` | run a registered UI/topbar action (`topbar.gisFlight`, `topbar.tripod`, `topbar.sound`, `topbar.capture`, `surface.open:*`, etc.) and record a `UiTraceEntry` |
| `state()` | `{ mode, held, openSurfaces }` live UI snapshot |
| `list()`, `listSurfaces()`, `trace()`, `clearTrace()` | inspect registered actions/surfaces and bounded side-effect ring buffer (200 entries) |
| `surfaceSel(id)` | the selector of a surface's element when open (null: none declared) — the e2e `ui-explore` reads its real z there (V5c) |
| `escape()` | the Escape stack (`ui/keys.ts`), in opening order: `{ layer, front, id }` — each surface's layer (a window's z in the WindowManager, 50 for the pause/screens/modals, 40 for the wheel), whether it is the front one (the one Escape closes: highest layer, latest among equals), its element's testid or id for a window |
| `wm.list()`, `wm.state()` | list attached floating windows/modals and their live `{ id, open, z, rect, maximized, folded }` state |
| `wm.focus(id)`, `wm.dock(id, zone)`, `wm.maximize(id, on?)`, `wm.fold(id, on?)`, `wm.tile()`, `wm.reset(id?)`, `wm.reclampAll()` | bring-to-front focus, edge docking (`left`/`right`/`bottom`/`center`), maximize, fold, non-overlapping grid tiling, persisted geometry reset (`store`), and viewport re-clamp |

### `__bh.entry` → object

The way into the game from the menus (`src/ui/entry.ts`, PLAN-TITRE-AAA E10): a fade to black, the launch under it,
a scene loading screen while the scene's tracer compiles, the black lifted and the HUD's start.

| member | what it is |
|---|---|
| `busy` | the veil up (`[data-testid=entry]`, its `data-phase`: `in`, `loading`, `out`; `data-earth` once known: `none`, `ready`, `timeout`) |
| `lastWait` | `{ earth, ms }` or null — CM3 ([PLAN-CHARGEMENT-MONDE.md](PLAN-CHARGEMENT-MONDE.md) §8): what the last entry waited for besides the scene's tracer — the departure's ground for a launch low over the Earth (`renderer.departureReady()`): `"none"` (nothing to wait for), `"ready"`, `"timeout"` (15 s from the launch, `EARTH_WAIT_MS`: the veil lifted without it, a console warning) — and how long the veil held after the launch [ms]. The e2e: `tests/e2e/title-departure.e2e.test.ts` |
| `compile(ms)` | holds the scene tracer's loading stage `ms` long — the renderer raises it only when nothing else can draw (its general tracer draws meanwhile), so a fast machine never shows the loading screen: the tests' way to see it |

### `__bh.intro()` → object

The intro (`src/intro/intro.ts`, PLAN-TITRE-AAA E1):

- `bg`: what drew its background. The Worker answers `"webgl2"`, `"2d"` or `"none"`; it reads `"page …"` when
  drawn in the page (no OffscreenCanvas), and `null` while the Worker has not answered yet.
- `orb`: the loading orb's state (`connecting`, `searching`, `weaving`, `solving`, `composing`, `breathing`; null
  once gone).
- `ended`: the sequence played or was passed.
- `skipped`: it was passed by a key, a click or a touch.
- `docked`: its name has glided onto the title's logo.
- `lifted`: it has given way to the title or the live scene.
- `short`: its short version, the intro already seen.
- `behindTitle`: its black hole kept behind the title (the scene under it then drawn twice a second only).
- `gpuMs`: the GPU's time for an image of that black hole [ms], smoothed, as measured at the call before (0: not measured).

```js
__bh.intro().bg === "webgl2" && __bh.intro().lifted
```
*Used in:* `tests/e2e/intro.e2e.test.ts`.

### `__bh.pcd` → object

The F-35's panoramic display (`src/f35/pcd.ts`, PLAN-PCD-AAA).

- `pcd`: the display itself: its pages, `portals()` (each portal's `frame`), `touch(u, v)`, and its actions `show(slot, page)` (a page in a portal 0–3, left to right) and `full(side, on)` (a side, 0 left or 1 right, as one portal) — TARS's `pcd` tool (audit TA-17).
- `stats`: its CPU cost since `reset()`, in ms a frame: `frames`, `draws`, `ms` (the mean), `max` (the worst),
  `up` (the uploads) and `read` (the data read).

```js
__bh.pcd.stats.reset(); /* … fly … */ __bh.pcd.stats.ms < 0.7
```
*Used in:* `tests/e2e/f35-pcd.e2e.test.ts`.

### `__bh.boot()` → object

The boot's timeline (`src/boot-timeline.ts`, PLAN-TITRE-AAA E0), all in ms since the navigation:

- `marks`: each stage once, in order, as `{ name, t }`. The graphics diagnostic's stages, `<stage> done` for the
  loading stages, and `main`, `renderer`, `ephemerides`, `title`, `first-image`, `splash-lifted`.
- `firstImage`: when the first image was drawn.
- `long`: the main thread's long tasks (over 50 ms), observed from the page's first byte by `index.html`'s inline
  script, as `{ count, totalMs, maxMs, list: [start, duration][] }`.
- `gaps`: the gaps of over 50 ms between animation frames until 2 s after the splash lifts, as
  `{ count, maxMs, list }`.
- `blockedMs`, `blockedShare`: the time spent in long tasks before the first image, in ms and as a share of the
  wait.

The `#slowboot=N` address flag holds the graphics' start N seconds longer, to try the menus during a slow start.

```js
const b = __bh.boot(); b.marks.find((m) => m.name === "renderer").t > 10_000 // after #slowboot=10
```
*Used in:* `tests/e2e/boot-time.e2e.test.ts`.

### `__bh.gpu` → object

The GPU device's handle: `lose()`, `generation()`, `lost()`, `frames()` (below). Use them to test the loss and recovery.

### `__bh.gpu.frames()` → `{ completedFrames, firstFrameDoneAt, durationsMs }`

Completed GPU submissions (not browser animation callbacks): their count, the performance.now ms of the first finished frame, and the recent frame durations in ms.

```js
__bh.gpu.frames().completedFrames > 30
```
*Used in:* `tests/e2e/gpu-recovery.e2e.test.ts`.

### `__bh.gpu.generation()` → number

The renderer's generation: 1 at start, plus one for each renderer made again on a new device after a loss.

*Used in:* `tests/e2e/gpu-recovery.e2e.test.ts`.

### `__bh.gpu.lose(kind = "simulated")` → void

Destroys the device on purpose: the page then recovers, with a new generation, as a reset (not a reload). Used to test the recovery. Since 13 Nov 2026 (audit AR-02, strategy §19.8) the flight is held — its step and its clock — from the loss to the new renderer's first image (e2e `gpu-recovery-hold`).

- `"simulated"` (`renderer.simulateLoss()`): the device marked as a test's loss, told `lost() === "simulated"`, recovered.
- `"browser"` (`renderer.browserLoss()`, since 9 Dec 2026): the device destroyed **with no mark** — what Safari reports when it loses the GPU under the page (reason `"destroyed"`, no message: the iPad, PLAN-REGLAGES-MACHINES §0 ter). Recovered: who lost a device is read from the page's own marks (`src/gpu-loss.ts`), never from the browser's reason. The diagnostic records `device-lost:destroyed:lost`.
- `"released"` (`renderer.release()`, the page going away): the device marked as released, `lost() === "released"`, **not** recovered — the game stops drawing; for the negative witness only.

```js
(__bh.gpu.lose(), true)
(__bh.gpu.lose("browser"), true)
```
When no new device can be made in the page — Safari after a real loss gives it no adapter any more (the iPad, 9 Dec 2026) —,
the renderer asks for an adapter ~8 s (`gpu-loss.ts adapterPatiently`, each try recorded `adapter-retry`), then, the flight
saved, the page reloads with **`#resume=1`**: the autosave resumed at once, no title, the address cleaned
(`device-recovery-reload`, then `device-recovery-resumed` in the new page's diagnostic); two such reloads in five minutes at
most (sessionStorage `kerr.gpu-reloads`), past that — or nothing saved — the reload offered (`gpu-lost`). A link with
`#resume=1` opens the last autosave the same way.

*Used in:* `tests/e2e/gpu-recovery.e2e.test.ts`, `tests/e2e/gpu-recovery-hold.e2e.test.ts`, `tests/e2e/gpu-loss-browser.e2e.test.ts`, `tests/e2e/gpu-loss-reload.e2e.test.ts`.

### `__bh.gpu.lost()` → string | null

The loss's reason when the device is lost (null while it is up).

*Used in:* `tests/e2e/gpu-recovery.e2e.test.ts`.

### `__bh.env()` → `{ id, since, next, nextSince, changes, signals }`

The environment the game reads itself in (PLAN-REGLAGES-MACHINES D1 = RM1, 15 Dec 2026 — `src/quality/environment.ts`): `id` one of
`E-ESP`, `E-ORB`, `E-HAUT`, `E-RELIEF`, `E-VILLE`, `E-MER`, `E-PISTE`, `E-METEO`, `E-NUIT`, `E-SOL`, `E-ASTRE` (the plan's §4, Q2:
Sam to validate the list), held since `since` [ms]; `next` this frame's own answer — taken once it has held 1.5 s (`ENV_DWELL_MS`) —
and `changes` the changes taken. `signals`: what it was read from — `near` (the body), `altKm` (over the sea on the Earth,
`camera.geoNow`; over the body's sphere elsewhere), `onFoot`, `rain`, `sunDeg`, `sea` (drawn this frame), `buildings` (the far layer's
resident round the eye), `gearDown`. Read only: no profile is applied from it yet (D2–D4). Shown in the diagnostic HUD's line
« environment ».
*Used in:* `environment.e2e.test.ts`.

### `__bh.machine()` → `{ fingerprint, class, profile, budgetMs, cadence }`

The machine as the game sees it (PLAN-REGLAGES-MACHINES D4 = RM7, 15 Dec 2026 — `src/quality/machine.ts`, `profiles.ts`):
`fingerprint` (`vendor`, `architecture`, `description` of the adapter, `cores` — `navigator.hardwareConcurrency` —, `memoryGB`,
`screen`, `dpr`, `refreshMs` the display's measured refresh; null before it is measured), `class` the class recognised
(`MACHINE_CLASSES`: `m1max`, `kerr-mini` — their floor and aim in images/s —, `windows-small` — EW1, a Windows PC with an NVIDIA/AMD
card at tier ≤ 2, `estimated: true`, `borrows: "kerr-mini"`: its profile is kerr-mini's with its own budget, source said "estimated";
null: an unknown machine, the guessed tier alone; the fingerprint also carries `windows` and `tierLevel`), `profile`
the profile taken in the environment now (`profiles-data.ts`, written by `bun scripts/profiles.ts --write` from D2's sheets; null:
none measured there — the class's budget alone), `budgetMs` the frame time the governors aim at now (`renderer.frameBudget`: in Game's
automatic mode the profile's budget unless `realtimeBudget` was changed by hand). The profile also replaces the tier's guessed caps of
`realtimeEps`/`realtimeSteps` where they are the Game quality's (`effectiveQuality`). Read only.
`cadence` (24 Dec 2026 — `src/quality/cadence.ts`): the « Auto » frame rate cap of a class capped at 60 (the M1 Max) turned to a steady
30 while the chip is too hot to follow: `eased` (the 30 in force), `times` (how many times this session), `forS` (seconds in the cadence
in force), `holdS` (how long the 30 is held before 60 is tried: 90 s, doubled up to 600 s while the tries fail within a minute),
`slowness` (the fixed upsampling pass over its best time: 1 the chip at full speed, 1.15 the threshold, null unknown — read only once the image is late and while the pass runs (28 Dec 2026): a cool chip slows its
clock by itself under a light view). The player's own
30, 60 or 120 wins over it.
*Used in:* `machine.e2e.test.ts`.

**The volunteers' machine sheet** (PLAN-REGLAGES-MACHINES EW4, Sam's D31, 16 Dec 2026 — `src/quality/machine-sheet.ts`): three members
of the function `__bh.machine`, the same action as the Lab's ⋯ › « Machine sheet (15 s)… » and TARS's `machine_sheet` tool:

- `__bh.machine.measureSheet(seconds = 15, { deliver } = {})` → Promise of the sheet: a measure of `seconds` (3–60) where the game is,
  then the sheet; `deliver: true` downloads it (`kerr-machine-sheet-<date>.json`) and copies it to the clipboard, as the Lab and TARS
  do. One measure at a time: asked again while it runs, the same promise answers.
- `__bh.machine.sheet()` → the sheet now, with the last measure (null if none) — no new measure.
- `__bh.machine.sheetState()` → `{ running, seconds, progress, last, delivered }`: the measure under way (progress 0…1), the last sheet,
  how it was handed over (`{ file, downloaded, copied }`, null when not delivered).

The sheet (`format: "kerr-machine-sheet"`, `version: 1`): `build` (version.json's commit), `date` (UTC), `browser` (`platform`, the
engine and its major version — no full user agent), `fingerprint` (as `__bh.machine()`), `tier` (`level`, `label`), `class` (`id`,
`label`, `floorFps`, `aimFps`, `recognised` — false: the class the kit would propose, `volunteer-<vendor>-<cores>c`), `env`, `settings`
(`quality`, `dynamicResolution`, `realtimeSubsampling`, `pixelRatio`, `realtimeBudget`), `profile`, `budgetMs`, `measure` (`seconds`,
`images`, `medianMs`, `p95Ms`, `p99Ms`, `fps`, `gpuMedianMs`, `gpuP95Ms`, `histogram` `{ edgesMs, counts }`, `intervalsMs` — the first
2 400 —, `intervalsCut`, `disturbed` and `reasons` — the frames hidden, paused, frozen, waiting, at stage 0… —, `compilesDuring`, `envs`),
`compiles` (`count`, `cold`, `seconds`, `pending`, `list` — the last 120: `pipeline`, `key`, `seconds`, `ok`, `cached`,
`beforeFirstImage` —, `cut`). It is rebuilt field by field from this schema before it leaves the page (`cleanSheet`): no host name,
user, address or place can be in it. Read back by `bun scripts/machine-kit.ts --sheet <file>`.
*Used in:* `machine-sheet.e2e.test.ts`.

### `__bh.loads` → object

PLAN-REGLAGES-MACHINES A1 (= PLAN-VERIFICATION-CHARGEMENTS VC5), since 15 Dec 2026: the loads' register at run time
(`src/load/register.ts`). The frame loop (`main.ts`) hands it each frame it draws (a frame the rate cap skips is not counted),
judged by the classes of [CARTE-CHARGEMENTS](lore/CARTE-CHARGEMENTS.md) §1:

- **B**: the inputs are held (the entry veil `gameEntry.busy`, the GPU's recovery `session.gpuHeld`);
- **A**: the scene's image not renewed for ≥ 1 s (`renderer.sceneFresh` false: its kernel compiling, the last image shown) while the
  flight runs (`session.runs`); the episode is dated from the last renewed image;
- **V**: a gap ≥ 100 ms between two frames, the waiting sky drawn (`renderer.skyWaiting`), or a stand-in
  (`frameCompleteness().standIns`);
- **I**: otherwise.

Each frame also hands it the works under way: the compiles (`frameCompleteness().compiling`), the active loading stages' ids, `tiles`
while `earthTiles.pending > 0`, and `held image` while `holdImage` runs. The register is bounded (400 episodes, 600 works,
400 marks) and costs under 20 µs a frame (unit test).

- `report()` → `{ now, worst, frames, counts: {I,V,A,B}, episodes: [{cls, start, end, works, why}], works: [{id, start, end, worst}], longestFrozenMs, longestHitchMs, marks }`.
  `why` is `"veil/gpu"`, `"frozen"`, `"hitch"`, `"stage-0"`, `"waiting-sky"` or `"stand-in"`. Times are in ms on `performance.now()`.
- `reset()`: empties it (a test's start).
- `running()` → `[{ id, ms }]`: the works under way now, and for how long.
- `mark(name)`: notes a dated event (each occurrence is kept).
- `holdImage(ms)`: does not dispatch the scene for `ms` (30 s at most), as if its kernel were missing. It is the register's positive
  witness (`renderer.holdSceneUntil`).
- `missKernels(ms)` (15 Dec 2026, B2): for `ms` (30 s at most) the scene's realtime tracer kernels — and the waiting sky's — are taken
  as missing, as on a cold cache: stage 0 draws (`renderer.missKernelsUntil`). The register then sees V `"stage-0"`, not A.
- `stage0()` → `{ ready, failed, compileMs, now, on, fading, phase }`: stage 0 compiled (at the device's start), its compile [ms],
  drawing this frame, switched on, going off over the scene's own image come back (C4 — `renderer.stage0Fading`), and its
  transition (`renderer.stage0Phase`, since 18 Dec 2026): `"appearing"` (a ring opens over the game's image, 0.9 s), `"stage"`,
  `"holding"` (the scene back, the lines held over it until the exposure settles, 0.6–2.5 s), `"sweeping"` (a ring sweeps them off,
  1.5 s), `null`. `renderer.stage0Pace` (1; 0.2 five times slower): a lever of measure, the transitions' clock, for captures. `setStage0(on)`: off, a frame no kernel can draw keeps the last image again (the old path: A) — a lever of measure.
  Since 16 Dec 2026 (D27, Q20) also `style` (its look), `wireNow` (the last stage 0 drew the mesh's lines), `wire: { ready,
  compileMs, frames }` (the lines' pipeline compiled, its compile [ms], its passes encoded) and, since D32, `outlines` (the Earth's
  coastlines and borders loaded — `system/stage0-geo.ts`). `setStage0Style(n)`: the look — **1 the mesh in lines, the default since
  D32** (Sam's choice: near the ground, the Earth's raster's own patch and rings drawn again as their triangles' edges, the scenery's
  objects outlined; elsewhere the graticule's globe; on the Earth its coastlines and land borders over both), 0 the graticule alone
  (no wire pass — a lever of measure). Any other value is taken as 1; the mock-ups 2 (scanner) and 3 (hologram) were removed with
  D32. A lever, no player setting.
- `anticipation()` (15 Dec 2026, B3; source `menu` since 16 Dec — Sam's D36: the keys an open menu offers, `renderer.menuAhead`)
  → `{ asked, inTime, late, wasted, wanted, bySource: {title|voyage|ahead|calibration|menu: {asked,
  inTime, late, wasted}}, headStartMs, entries: [{key, source, askedAt, readyAt, usedAt, droppedAt}] }`: the kernels compiled ahead
  (`renderer.anticipation`) and what became of each — ready before the camera's first frame on it (in time; `headStartMs` the median
  margin), used before it was ready (late), dropped once ready (a compile for nothing). `anticipationReset()`: its past emptied.
- `calibration()` (15 Dec 2026, B4, `load/calibration.ts`) → `{ plan: {needed, reason: "first"|"changed"|"done", keys}, startedAt,
  stopped: {by: "player"|"bh"|"tars", at, keys} | null, fingerprint, stored: {calibrated, keys: [{key, frames, last}]}, total, ready, left,
  dropped, estimateS }`: the calibration — the keys
  this browser's renderer reached before (kept in `localStorage["bh.kernelKeys.v2"]` since 16 Dec 2026 — the key's layout changed, EW2's
  third lot: a `v1` store is read once, its keys migrated, the old airless kind dropped —, most used first, 8 at most), compiled again in the
  background when the tracer's source's fingerprint changed; started once a session with the title (never on `?e2e=` pages). **With no key
  kept** (16 Dec 2026, B4's first launch — a first launch, or a `v1` store whose every key the migration dropped), `plan.reason` is
  `"first"` and its keys are `renderer.firstKeys()`: B1's reachable keys (`load/reachable-keys.ts`, generated by the explorer's world),
  the most likely this device reaches (`rasterHint` or not), one per kernel, those not compiled yet, 8 at most — the Earth flight, the
  Earth traced, the Moon, Mars, Venus… (`load/reachable.ts` `firstLaunchKeys`); none when these shaders were calibrated already. `estimateS`:
  the keys left × this session's mean compile (null: none measured yet). `calibrate(keys?)`: started now (keys given: those, a test's);
  `calibrationStop()` → the keys dropped: its keys not yet ready dropped (interruptible — then not marked done, asked again next
  session; those already compiled stay) — since 16 Dec 2026 the loads' one action (`load/loads-summary.ts` `LoadsAction.stopCalibration`
  → `Calibrator.stop`), as the compile meter's « Stop » and TARS's `loads` stop_calibration: `calibration().stopped.by` says who (`"bh"`
  here, `"player"`, `"tars"`); `calibrationSave()`: the census merged into the store now (main.ts does it every 30 s and when the page
  goes).
- `calibrationNotice()` (16 Dec 2026, B4) → `{ phase: "idle"|"running"|"done"|"stopped", shown, reason: "changed"|"first"|"asked", total,
  ready, left, etaS }`: what the player is told — the compile meter's second line (« Preparing shaders · game updated · 3 of 8 · ~1:20 » and its
  Stop while running, « Shaders ready » `NOTICE_DONE_MS` = 4 s once in after being seen running; gone when stopped); `reason` "changed"
  for a calibration started by the shaders' change, "first" for a first launch's (« first launch · 3 of 8 »), "asked" for keys given by
  hand. TARS's `loads` status reads the same.
- `summary()` (16 Dec 2026, C1, `load/loads-summary.ts`) → `{ frames, now, worst, counts: {I,V,A,B}, share: {I,V,A,B} [%], longestFrozenMs,
  longestHitchMs, wait: {waiting, kind, what, forS, etaS, world, background}, running: [{id, s}], recent: [{id, worst, s, agoS}],
  episodes: [{cls, why, s, agoS, works}], calibration }`: the register A1, the wait state and the calibration's notice read together — what
  the Labo's « Loads » group (Render tab) shows and TARS's `loads` status says (the 6 longest works running, the 6 last ended, the 4
  last episodes).
- `trace()` (17 Dec 2026, `load/trace.ts`) → `{ at, running, ended, marks, frames, lanes, memory }`: the loads' trace — every work the
  game does to get its pictures ready, a span `{ id, lane, label, start, end, ok, detail }` on the page's clock in one of eight lanes:
  `kernels` (the tracer's, labelled `trace <entry>[ (quality)] <key>`), `pipelines` (every other pipeline; the shader modules as marks
  with their kb and ms), `ahead` (the keys asked ahead — `detail.outcome` ready, late or dropped; marks « used · key » with their head
  start, « wasted · key »), `stages` (the loading stages), `network` (requests, by `urlKind`), `textures` (KTX2 files from their asking to
  their levels back, images), `tiles` (tile downloads, the pages' publications), `workers` (each message to a worker closed by its next
  reply — an approximation). Bounded (3 000 ended spans, 2 000 marks, 18 000 frames ≈ 5 min, dropped a tenth at a time); `frames`: each
  frame's `{ t, ms, cls: I|V|A|B, gpuMs }`; `lanes`: per lane running, begun, failed since the start; `memory`: the VRAM census
  `{ mib, peakMiB, gpuWrittenMiB, top: [{ label, kind, n, mib }] }` (`bench/vram.ts`, on every page since 17 Dec 2026 — the WebGPU calls'
  log `__bh.bench.gpuOps()` stays #vram's). Wired at the page's start (`load/trace-boot.ts`: fetch, Worker, the census) and on the
  renderer's device (`traceDevice`).
- `cards()` (17 Dec 2026, `load/loads-debug-model.ts`) → the loads debugger's seven cards `[{ id: "image"|"compiles"|"predictions"|"wait"|
  "tiles"|"assets"|"gpu", title, tone: "idle"|"ok"|"busy"|"warn"|"bad", big, unit, sub, rows: [{ k, v, tone }], meter }]`, every word
  `{ fr, en }`: what the window draws, from the same sources (the register's frames over 10 s, the renderer's compiles and report, the
  anticipation queue, the calibration's notice, the wait state, the Earth's tiles and pages, the KTX2 worker's queue, the trace's lanes,
  the GPU profiler's passes, the VRAM census). TARS's `loads` debug reads them.
- `debug.open()` / `debug.close()` / `debug.isOpen()` / `debug.setWindow(15|60|300)` / `debug.setPaused(bool)` / `debug.clear()` /
  `debug.state()` (17 Dec 2026, `ui/loads-debug.ts`): the Labo's loads debugger — the same window as the Lab's ⋯ › « Loads debugger »,
  ⇧F10 and TARS's `interface` open: loads. `state()` → `{ open, windowS, paused, tone, cards: {id: tone}, spansDrawn, pinned, bars: [{ lane,
  label, running, x, y }] }` (each lane's last 8 bars drawn, their middle on the page in CSS px — for a real pointer). `clear()` empties
  the trace, the works running kept; `setPaused(true)` holds the timeline (TARS's `loads` freeze / resume).
- `wait()` (15 Dec 2026, C1, `load/wait-state.ts`) → `{ waiting, kind: "none"|"gpu"|"veil"|"compile"|"data", what, since, etaS, world:
  "full"|"partial"|"stage0"|"held", background }`: the one wait state, written each frame by main.ts from the veil, the GPU's recovery,
  the loading stages, the compiles, the tiles and what the image shows. `waiting` only when the player lacks something (a compile
  behind a full image is `background`); `since` [performance.now ms] kept while the same kind lasts; `etaS` the time announced (the
  scene's tracer's for a compile, the stages' own for data; null: unknown). The compile meter's time left and TARS's
  `game.perf().graphics.wait` read the same state.
- `waitView()` (15 Dec 2026, C3, `load/wait-view.ts`) → `{ phase: "free"|"forced"|"yielded", before, view, shutters, missingSince,
  backSince, shuttersDrawn }`: the view while the world cannot be shown (stage 0 or the image held, 400 ms at least) — the cockpit
  view taken (`before`: the view to give back once the world is back 300 ms — since 30 Dec 2026 looking where it looked, its lock and its
  outside place too; `view`: what had placed it — a scene, a craft or a view chosen since keeps its own, `before` null), a spacecraft's shutters wanted shut (`shutters` 1;
  `shuttersDrawn` the renderer's eased value, 0.6 s from open to shut, drawn by stage 0); the player's own view meanwhile wins
  (`yielded`, nothing forced again until the wait ends). TARS: `game.perf().graphics.waitView`.
- `waitRail()` (16 Dec 2026, RM11 — Sam's D17, `load/wait-rail.ts`) → `{ phase: "idle"|"rolling"|"returning"|"yielded", channel:
  "cockpit"|"free"|"none", base, last, startedAt, returnAt, returnFrom, periodS }`: a long wait's rail — a slow look over what is
  there while the world cannot be shown (2 s at least, or 0.6 s when 4 s or more are announced): in a cockpit the head turned on its
  mount (`camera.setLook`), with the free camera a turn in place (`settings.yaw`/`pitch`); one there-and-back over the wait announced
  (`periodS`, 8–40 s, 14 unknown), ±24° and 8° down; never a step of the simulation nor a move of the camera's place. The wait over,
  the view eased back to `base` in 0.7 s, the free camera's `roll` kept with it (31 Dec 2026: a tripod's horizon was left aslant); the player's own look wins (`yielded` until the wait ends). TARS:
  `game.perf().graphics.waitRail`.

```js
(__bh.loads.reset(), __bh.loads.holdImage(2500), true)
// 3.5 s later: one A episode, about 2500 ms, its works including "held image"
__bh.loads.report().episodes.filter((e) => e.cls === "A")
```

*Used in:* `tests/e2e/load-register.e2e.test.ts`, `tests/e2e/stage0.e2e.test.ts`.

### `__bh.scanner` → object

The scanner (PLAN-SCANNER-AAA, 18 Dec 2026; `src/scanner/state.ts`, main.ts `scannerApi`): the same verbs as ⇧@, its wheel, Settings ›
Display & HUD › Scanner and TARS's `scanner` tool. It reads the world; it changes nothing of the flight.

- `modes` → `["structure", "load", "topo", "ident", "space"]`.
- `pulse(mode?)`: a wave leaves the craft in `mode` (else the current one; the mode is kept — the setting `scannerMode`), its life
  `SCAN_WAVE_MS` (3.6 s).
- `hold(on = true, mode?)`: the held scan on or off, eased in 0.9 s, out 0.7 s.
- `mode(m)`: the mode for the next waves (throws on a name not of `modes`). `stop()`: the wave and the held scan off (Backspace too).
- `state()` → `{ mode, held, heldPhase: "in" | "on" | "out" | null, wave: { mode, ageMs } | null, active, pulses, drawn, ready,
  load, space, aim?, summits?, buildings?, facts? }` —
  `drawn`: the renderer's pass (`renderer.drawScan`, GRAPHICS-PIPELINE E21) dispatched at the last frame; `ready`: its pipeline
  compiled (after stage 0's, off the start's path); `space`: what the space mode drew (`{ orbitPoints, rings, prograde, soi,
  ergosphere, field }`: `rings` and `ergosphere` near the hole, `field` about a body). While the scan shows, from the pass's samples (a 48 × 27 grid of
  the view and its centre, read back a few times a second — `scanner/samples.ts`): `aim` → `{ lat, lon, d, h, relief, imagery }`
  (the aimed point: the centre, else the first ground down the centre column; `relief` / `imagery` → `{ z, state }`, the level of
  its tiles and their state — the load map's codes), `summits` → how many summits it labels (6 at most, local high points of the
  grid, h over the sea), `buildings` → how many buildings it labels (6 at most, nearest first, height over the ground around them),
  `facts` → the strip's second line (`string[]`: the load mode's cells, forest, sources, tiles/s, time left; the relief's ground and
  craft heights; the space mode's speed, periapsis, apoapsis and, near the hole, dτ/dt — game/status.ts, as the HUD).
- `pose(k | null)` — a lever of measure (SC1): the pulse held at `k` (0 … 1 of its run: the horizon reached at 0.75, the sky after)
  for repeatable captures; `null` gives it its clock back.
- `renderer.scan` (the frame's `ScanView`, set by main.ts), `renderer.scanCraft` (the flown craft's height over the sea, TAWS's
  reference — null not flying), `renderer.scanPass` (`ScanPass`: `ready`, `compileMs`, `failed`, `floats` — the uniform written
  at the last frame), `renderer.scanDrawn`; `renderer.scanLoad` (SC3: the load mode's tiles counted at its last frame —
  `{ none, waiting, inFlight, coarse, fine, failed }` —, null when it does not show), `renderer.scanFronts` (SC5: `{ waveR,
  waveWidth, heldR }` [m], the fronts the overlay's ident labels follow), `renderer.scanOrbit` (SC6: the craft's state about its
  body, main.ts from `scanner/orbit-state.ts` — the space mode's orbit), `renderer.scanDebug` (a lever of measure: each pixel
  coloured by where its distance came from — red the raster's, green the scene's depth, yellow the ground's shell in place of the
  air's depth, blue the sky), `renderer.scanSamples` (the last samples read back — `{ grid, aim, at }` — while the scan is active,
  else null), `renderer.scanOnEarth` (the pass drew over the Earth at its last frame), `renderer.scanSpace` (what the space mode
  drew, `state().space`); `overlay.scanRadar` (`{ lock, selected }`, set by main.ts from the F-35 radar: the ident labels' LOCKED and
  DESIGNATED tags).
- The strip: `#scan-strip` (`ui/scanstrip.ts`), its `data-mode` and `data-how` (`pulse` | `held`) while the scan shows.

*Used in:* `tests/e2e/scanner.e2e.test.ts` (SC9).

### `__bh.gpuChoice` → object

Which GPU the game draws on, and the help for a Windows laptop on its integrated one (22 Dec 2026; `src/gpu-choice.ts`,
`src/ui/gpu-tip.ts`, docs/MENUS.md « Graphics card »). Chrome on Windows gives WebGPU the GPU of the whole browser and ignores the
page's `powerPreference`: the game sees it and says how to change it. The verdict is set when the renderer gets its adapter, kept in
`localStorage["kerr.gpuChoice"]` (`{ was?: "intel" | "amd", dismissed?: true }`).

- `state()` → `null` (no adapter yet) | `{ kind: "integrated", which: "intel" | "amd", label, dismissed }` | `{ kind: "fixed", label }`
  (an earlier start on the integrated GPU, this one not — confirmed by a toast at the first image, then `"ok"`) | `{ kind: "ok", label }`.
  `label`: the adapter's description, else « Vendor (architecture) » — Chrome on Windows often gives no description (« NVIDIA
  (lovelace) », « Intel (gen-12lp) »).
- `dismiss()` → the title's card put away (its « Don't show again »); Settings › Graphics › Graphics card keeps the help.
- `reset()` → everything kept forgotten.
- `simulate(adapter: { vendor, architecture?, description? }, userAgent?)` → the verdict — a lever of test: the adapter judged as a
  Windows Chrome would give it (a Windows user agent by default), kept as a real start keeps it.

*Used in:* `tests/e2e/gpu-help.e2e.test.ts`.

### `__bh.pupitre` → object

The Circuit Playground panel (docs/PUPITRE-CPX.md, `src/pupitre/page.ts`): the same verbs as TARS's `panel` tool. Its port is opened by the
player's click alone, on its screen in Settings › Controls: no verb here does it.

- `status()` → `{ supported, phase, board, error, state, reads, lines }` — `supported`: this browser has serial ports; `phase`: `off` ·
  `opening` · `greeting` · `live` · `silent` (mute for two seconds: all it held let go) · `foreign` (not our program); `board`:
  `{ version, id }`; `state`: `{ page, auto, mode, watching, said }`, null with no board, and `event`, what just happened while it shows (`src/pupitre/events.ts`) — `auto`: the game chooses the page, `watching`:
  the switch lets nothing command the craft, `said`: the last action `{ act, how }`, `how` `asked` · `taken` · `refused` · `watching` —;
  `reads`: its contacts and sensors now; `lines`: `{ heard, false, sent, dropped }`; `costMs`: what one of its twenty beats a second takes of the page.
- `pages()` → the pages of the moment: `{ id, name, does }`, `does` what A asks there.
- `page(id | null)` → puts one on; null: the game's choice again. False: no such page now.
- `test()` → its lights tried for five seconds; false with no board.

Settings: `pupitre` (a board already allowed taken up by itself, off), `pupitreBright` (1…100 %, 16), `pupitreAutoLight`, `pupitreTilt` (the board
tilted flies while a finger is on A7, off), `pupitreSound` (off). `state.stick`: `{ pitch, roll }` while it flies, else null.

*Used in:* `tests/e2e/pupitre.e2e.test.ts`, `tests/e2e/pupitre-modes.e2e.test.ts`.

### `__bh.lighthouses` → object

The world's lighthouses (PLAN-PHARES-AAA, 19 Dec 2026; `src/world/lighthouses/api.ts`): the same object as TARS's `lighthouses` tool
and the lighthouse's card. Data: `scripts/build-lighthouses.ts` → `assets/lighthouses/v1/` (OpenStreetMap ODbL + Wikidata CC0, 5°
tiles, served at `lighthouses/v1/`). Settings › Game › Lighthouses (`lighthouses`, `lighthouseBeams`). It reads the world; `look`
moves the free camera only.

- `state()` → `{ on, beams, about, lamps, lit, towers, heritage, masks, card, beamsDrawn, glints, wind, sunAlt, visibility, eyeMsl, tiles, index }` — `about`: the lighthouses within 80 km of the
  eye this frame (their tiles in); `lamps`: the lamps handed to the renderer (`renderer.lighthouseLamps`, GRAPHICS-PIPELINE
  « Feux des phares »); `lit`: those showing now (the others in an eclipse of their character); `towers`: the towers
  drawn (the nearest 3 within 6 km, a heritage one within 20 km, PH4); `heritage`: of them the heritage towers (PH6); `masks`: the outlines under the heritage towers drawn that leave the game's buildings out (OSM / Overture map many lighthouses as a building; not under the generic towers — a mask changed asks the near scene again); `beamsDrawn`: the beams in the air handed to
  the pass « lighthouse beams » (PH5: ≤ 12, the turning optics of the 4 brightest lighthouses within 40 km; `beams` is the setting); `glints`: the lamps whose path on the sea the pass « lighthouse glints » draws (≤ 8, the brightest showing; 0 by day, with the eye under 0.5 m over the sea) — `__bh.renderer.lighthouseGlintsOn = false` turns that pass off (a measurement lever, not a setting); `wind` [m/s] the weather's wind at 10 m that sets the sea's slopes (Cox–Munk); `sunAlt` [°] the Sun's height at the eye — over +0.5° the lights are out (no lamps,
  no beams; the towers stand); `visibility` the weather's, the setting's in the free camera; `visibility` [m] the day's (Allard's
  law); `eyeMsl` [m over the sea]; `tiles`: tiles fetched since the start; `index` → `{ count, osm, wikidata, attribution }` (null
  before the index arrives); `card`: the id of the lighthouse whose card the GIS panel shows (PH7), else null.
- `near(n = 8)` → the nearest lighthouses about the eye (≤ 50), nearest first: `{ id, name, lat, lon, d, lights: [{ character, colours,
  range, sector, obscured }], focal, focalKnown, height, lit, sources: { position, light, height, focal }, wikidata?, osm?, year?,
  colours?, shape?, heritage? }` — `heritage` `{ year, sources }` for the ten heritage lighthouses (PH6; their `height` then the
  model's), `character` canonical (« Fl(2) W 10s »), `range` the nominal range [nmi] (null: unknown, 10 assumed),
  `sector` [°, bearings from seaward], each field's source « OpenStreetMap », « Wikidata » or « none ».
- `info(id)` → Promise of the same, plus `fromEye: { d, facing, geographicKm, luminousKm }` when the eye is within 400 km (the light
  facing the eye, its ranges tonight); null for an unknown id (its tile fetched first).
- `find(query, n = 10)` → Promise of `[{ id, name, lat, lon, d? }]`: by name anywhere (`names.json`, accents and case ignored),
  nearest first.
- `heritage()` → `[{ qid, name, year, height, sources }]`: the ten heritage lighthouses modelled from their sources (PH6,
  `src/world/lighthouses/heritage.ts`), found in the base by their Wikidata item; `find(name)` gives their id.
- `look(id, { dist?, bearing?, up? })` → Promise of `string | null`: the free camera put to look at it (GIS `lookOver`): from the sea's
  side of its main sector when it has sectors (else bearing 20°), `dist` default max(400, 12 × its height) m, `up` max(30, 0.8 × its
  height) m; the reason why not, or null — with a craft out, the GIS viewer's refusal (« stow it first (K) »: `ship: false`
  before).
- `card(id | null)` → Promise of `string | null` (PH7, `src/ui/lighthouse-card.ts`): its card opened in the GIS panel (the panel
  opened, the GIS selection and the chosen building let go) — its lights in notation and in words, nominal range [nmi and km], focal
  height, tower, from the eye (distance, the light facing it, its ranges tonight), its sectors from seaward, a heritage tower's
  sources, its OSM and Wikidata links and the licence; `null` closes it. The same card opens when its tower is clicked in the view
  with the GIS panel open (the craft pass's instance `lh:<id>`). The reason why not, or null.

### `__bh.renderer` → `Renderer` (class, several hundred members: `bun scripts/bh-api.ts` gives the live size)

The renderer (`src/renderer.ts`). The members the tests read. Many are TypeScript-`private` in the source but readable from the page (`featureKey`, `variants`, `lastPhase`, `lastDoneAt`, `earthMaps`, `hdLoading`, `hdMap`, `device`, `variantQueue`, `live`, `liveEyeHM`, `terrainRaster`, `terrainSurfaceCache`, `completedDurations`): a test may read them, a refactor may rename them.

**Readiness — the members to wait on** (the composite waits are `App.settled`, `App.dataSettled`, `App.waitProgress` in `tests/e2e/lib/app.ts`; see *Readiness predicates* at the end of this section):

| member | type | meaning |
|---|---|---|
| `tracerSettled` | getter boolean | **the scene's image is its own**: the first frame done, no "scene-tracer" or "pipelines" pill, the surface/scenery kernel compiled ahead ready, and the current key's realtime kernel compiled (or failed, or given up). The primary wait (`App.settled`). Covers the current kernel key only: moving the view can change the key (raster, bodies, runways, weather, eclipses, surface, scenery, auroras) and start a new compile |
| `compilesPending` | getter number | kernels still queued or compiling (the variant queue + the general/quality/LUT compiles). Stays above 0 for a while after `tracerSettled` (probe, raster, LUT, aerial kernels follow); a compile hung past 60 s of visible time (or 3× the longest seen) stops being counted |
| `compilingNow` | getter string[] | the kernels compiling now, as the pill names them — **localised labels**: test the length, not the text. Each label once however many run (since 13 Nov 2026 counted: two « the tracer » at once — the camera's and a key compiled ahead — no longer lose the label when the first ends) |
| `featureKey` | number (private) | the scene's kernel key (bit field — its layout in `system/kernel-key.ts`: the tune bits 20–24, the near body's kind 25–28 since 16 Dec 2026); `FEATURES_ALL = 16383` is the general family, also the value at start |
| `variants` | Map (private) | key → `{ rt, q, env, lut, lutq, air, shade, …, failed?, rtGivenUp?, busy? }`; `!!r.variants.get(r.featureKey)?.rt` = the scene's realtime kernel compiled |
| `kernelsSettled` | getter boolean | the current kernel with its realtime cascade (probe, aerial table) and the surface/scenery its key asks for — what a measure needs |
| `lastPhase` | string (private) | the last frame's `"realtime" \| "converging" \| "converged" \| "offline"`. Near the Earth in the raster pipeline it stays `realtime` forever: never wait for `converged` there (use Photo mode for a converged still) |
| `lastFrameDoneAt` / `lastDoneAt` | number | when the GPU last finished a frame [performance.now ms] (`lastDoneAt` is the private field 19 tests poll; same value) |
| `earthTiles.pending` / `.finest` / `.orthoPending` / `.orthoFinest` / `.stamp` | number | relief tiles wanted and not in (national sources included); the finest level drawn; orthophoto tiles pending; their finest level; bumped when what the tracer draws changes. **`pending` reads 0 just after a jump, before the tiles are asked: require 3 s of calm** (`tests/e2e/lib/place.ts`) |
| `arrival` / `livePixelAngle` | `ArrivalPrefetch \| null` / number | the landing zone asked ahead (since 26 Nov 2026, `system/arrival-prefetch.ts`, main.ts): while the entry autopilot brings the craft to an Earth runway (from its deorbit's plan on), the tiles the windows will want over the approach's places — `ARRIVAL_PROFILE`: 40 km out 12 km up … the rollout — fetched into the Service Worker's tile cache (`earthTiles.arrivalTiles`, `zones.ts` reliefChains' first links, the orthophotos; the IGN's grids through the relief's rate gate, nothing asked while the view's tiles are pending; coarse levels first, 150 MB at most — `ARRIVAL_BUDGET`, `arrival.capped`). `arrival.key` (the site), `arrival.stats` (`urls`, `done`, `failed`, `bytes`, `relief`, `ortho`, `t0`, `t1`), `arrival.progress` (0…1). `livePixelAngle`: the live view's pixel's angle [rad], the windows' measure |
| `hdLoadingName` | string \| null | the finer maps loading (`"name:mode"`), null none |
| `autoExposureEV` (get/set), `autoEV`, `ev(s)`, `settleExposure()`, `exposureGap`, `meterSettled` | number / function / boolean | the auto exposure in use [EV] (settable), what the meter adds, the exposure in use; bring it to the meter, the gap left, within a tenth of a stop. `App.exposureSettled()` wraps them: call it before a frozen A/B (one side once came out 6 % darker) |
| `spaceRaiseNow` / `spaceEyeOff` | number / boolean | (15 Dec 2026, `system/space-eye.ts`) the last meter reading's raise over the incident exposure [×, 1 none]: above the air, the camera sunlit over the Earth's night side and nothing sunlit filling 2 % of the image, the exposure the Earth's shadow would give — the night side's cities shown from orbit; and, the camera above the air in the Earth's shadow, a thin bright rim — the air's ring round the Earth before the Sun — held under white (`rimCap`: the image's brightest 0.05 % of the meter's cells at 1, past the night's 3-EV floor; never with the camera sunlit: a limb's sliver would pull the raised exposure down); `rimWeightNow` its weight at the last reading (0: none); `spaceEyeOff` a measure's lever: both left out, the meter as before (`night-lights-space.e2e`) |
| `skyPhotometryOff` / `skyPhysicalNow` / `skyAnchorEV` / `skyPaceOff` | boolean / boolean / number / boolean | (15 Dec 2026, `system/sky-photometry.ts`) the sky's photometry in our universe: the catalogue's stars and the Milky Way at one absolute scale — as the eye adapted to a dark night sees them at `skyAnchorEV` (the exposure the meter gives the night's floor, ~30.8 EV), 2^(EV − anchor) of that under any other exposure (none in daylight or a sunlit scene); the planets' points at the stars' point gain (~14) — on the raster's Earth drawn each at its own pixel with the catalogue's stars, their flux their lit disc's (a crescent Venus seen) —, the stars' veil off, the regolith's measured phase curve (the full Moon −12.7, the quarter −10.1), the earthshine on the Moon; away from the Earth's air, the meter opens to the night's exposure when nothing sunlit fills the image's brightest 0.05 % (`spaceRaiseNow` then reads it); the auto exposure opens up over ~2.5 s, closes down over ~1 s (at once past 6 EV, a new place at once). `skyPhysicalNow` true when the frame drew it; `skyPhotometryOff` a measure's lever: the sky kept on screen as before (and none of the above); `skyPaceOff` the old pace (`sky-photometry.e2e`) |
| `issPointNow` / `issPointOff` | object \| null / boolean | (15 Dec 2026) the ISS drawn as a point among the catalogue's stars this frame — under half a pixel, the stars at their own pixels (the raster's Earth): `{ mag, ratio }` its magnitude as drawn (range, phase, its sunlit share, the point gain's fade) and its radius over the pixel's; null: its mesh, in the Earth's shadow, under the horizon, or nothing. `issPointOff` a measure's lever: the mesh at any size, no point |
| `sceneFresh` / `holdSceneUntil` | boolean / number | (15 Dec 2026, A1) the last frame drew the scene anew — traced, rastered, the waiting sky, or a converged still — or showed the last image again (its kernel compiling); what `__bh.loads` reads for class A. `holdSceneUntil` [performance.now ms]: the scene not dispatched until then — `__bh.loads.holdImage`'s lever |
| `shuttersTarget` / `shutters` | number / number | (15 Dec 2026, C3) a spacecraft's shutters wanted (main.ts from `load/wait-view.ts`) and drawn (eased 0.6 s from open to shut; stage 0 draws them where the world would be — `shaders/stage0.wgsl` `shut`) |
| `traceFingerprint` / `calibrate(keys)` / `calibration()` / `stopCalibration()` | string / function / function / function | (15 Dec 2026, B4) the tracer's source's fingerprint (FNV-1a, memoised); the calibration's keys asked ahead (source `calibration`, those not compiled), their count; its keys total, ready, left, dropped and the time announced [s] (`__bh.loads.calibration()`); (16 Dec 2026) its keys not ready yet dropped, their count — called through `Calibrator.stop` only (`__bh.loads.calibrationStop()`, the meter's Stop, TARS's `loads`), never on its own |
| `anticipation` | `AnticipationQueue` | (15 Dec 2026, B3, `load/anticipation.ts`) the keys compiled ahead, each with its source (`title`, `voyage`, `ahead`, `calibration`): `ask`, `drop` (→ the count dropped), `dropPending` (16 Dec 2026: only a source's keys not ready yet — the calibration's stop), `has` (a queued compile kept wanted), `frame` (each frame: ready? the camera's?), `report()` (`__bh.loads.anticipation()`). It replaces the private set `prewarmKeys` |
| `stage0` / `stage0On` / `stage0Now` / `stage0Phase` / `stage0Pace` / `missKernelsUntil` | `Stage0 \| null` / boolean / boolean / string \| null / number / number | (15 Dec 2026, B2; `stage0Phase`, `stage0Pace`: C4, 18 Dec — see `loads.stage0()`; `system/stage0.ts`, `shaders/stage0.wgsl`) stage 0: the image when no tracer kernel of the scene can draw it (its own, the general, a covering one, the waiting sky) — the near body as a lit wireframe globe on its figure (WGS84's for the Earth), the air's blue near the ground, the hole's shadow and a ring, points for stars —, compiled at the device's start (≈ 1 s on this M1 Max, headless). `stage0On` false: the last image kept instead (the old path). `stage0Now`: this frame drawn by it. `missKernelsUntil` [performance.now ms]: `__bh.loads.missKernels`'s lever |
| `stage0Style` / `stage0WireNow` / `setStage0Style(s)` / `stage0Wire()` | 0–1 / boolean / method / `{ ready, compileMs, frames }` | (16 Dec 2026, D27 → D32, Q20 — Sam's choice) stage 0's look: 1 the mesh in lines, the default (`TerrainRaster.encodeWire`: the Earth's raster patch and rings drawn again as their triangles' edges, each edge once, pass « stage 0 wire »; its pipeline asked as soon as the Earth's raster exists), 0 the graticule alone (a lever of measure); `stage0WireNow` the last stage 0 drew those lines; `stage0.outlinesReady` the Earth's coastlines and borders loaded (D32) |
| `keyInputs` / `keyMismatches` / `keyCensus` | object / number / `KeyCensus` | (15 Dec 2026, B1, `system/kernel-key.ts`) the tracer's kernel key as a pure function: `keyInputs` the named inputs of the last `writeParams` (features, bodies, near kind, runways, shadow, storm, aurora, terrain cache, raster hints, raster profile, surface, scenery, cost view, tune); `keyMismatches` counts the frames where `composeKernelKey(keyInputs)` differed from the renderer's key (0 expected: `load-walk` asserts it; until 16 Dec 2026 every frame of the Earth's weather under 32 km — its 1024 set by `weatherParams` without `storm` — counted one, found by B1's reachable keys' explorer); `keyCensus.list()` → `[{ key, parts, inputs, first, last, frames }]` the live keys seen (256 at most), `keyCensus.clear()` |
| `lastGpuMs` | number | the last frame's GPU time [ms] |
| `liteSkip` | number | bit mask of raster-material parts cut for an A/B: 1 water, 2 scenery shadows, 4 relief shadow, 8 surfaces, 16 mesh normal, 32 cloud shadows, 64 trees, 128 imagery, 256 moons' ground, 512 airless rocks, 1024 shadeLite alone (on Edmunds: the water under the near sea's image shaded all the same), 2048 giants' towers, 4096 Mars dust devils, 8192 bodies' relief shadow map, 16384 contact shadows, 32768 sky/bounce (Q2), 65536 imagery footprint, 524288 H3, 1048576 H5, 2097152 craft shadow, 4194304 valleys' sky, 16777216 ground occlusion, 67108864 specular (`renderer.ts` above `liteSkip`). **It reaches the kernels through a float** (`P.jet2.w`) with the switches `skyOpen`, `groundSpecular`, `shoreWash` off adding 2²², 2²⁶, 2²⁹: with `groundSpecular` off — the default — **the bits 1, 2 and 4 are lost** (float32's step 8 at 2²⁶), with `shoreWash` off the bits under 64 — a `liteSkip` 1 cuts no water then (found 12 Nov 2026, PROBLEMES-A-REGLER « points blancs ») |
| `debugAuroraCode` | boolean (read/write) | (a measuring lever, false in play — PLAN-REGLAGES-MACHINES B5, 16 Dec 2026) the auroras' code kept in the kernel with no aurora drawn (its key bit 16384 set, Kp 0): what that bit as a uniform branch would cost — `tests/e2e/probes/key-bit-cost.e2e.test.ts` |
| `compileQuiet` | `() => boolean` (read/write) | (Sam's D38, 16 Dec 2026 — PLAN-REGLAGES-MACHINES B3/J7-7) whether a compile that is not the frame's own may start now: main.ts — the game held (`session.holder()`: a menu, the title, the veil, the GPU's return) or the player's hands off for 2 s (keys, pointer on the view, pad); true until set. A pipeline's start froze the image 58–91 ms on an M1 Max (`tests/e2e/probes/anticipation-hitch.e2e.test.ts`) |
| `compilesHeldQuiet` | number (read-only) | (D38) the compiles ahead held for a quiet moment since the start, each counted once |
| `debugWeatherCode` | boolean (read/write) | (a measuring lever, false in play — PLAN-REGLAGES-MACHINES B5, 16 Dec 2026) the weather's code kept in the traced kernel with fair weather (its key bit 1024 set, the storm parameter at 0): what that bit as a uniform branch would cost — `tests/e2e/probes/key-bit-cost.e2e.test.ts` `KB_SET=weather`. Measured +9.6 % of the trace pass in Earth orbit on kerr-mini: the bit stays |
| `debugFeatureBits` | number (read/write) | (a measuring lever, 0 in play — PLAN-REGLAGES-MACHINES B5, 16 Dec 2026) the black hole's feature bits forced into the kernels' key (1 band, 2 polarisation, 4 jet, 8 hot spot, 16 hot flow) while their settings are off: their code's cost — `tests/e2e/probes/key-bit-cost.e2e.test.ts` `KB_SET=lab` (each alone, and the four last together: 30). Each alone read free at Gargantua, the four together +21 % of the trace pass on kerr-mini: Sam's D37 (taking them out of the key) was undone the same evening |
| `bodyRasterNow` / `rasterLiteActive` / `realtimeBlockNow` | boolean / boolean / number | the body raster draws the near ground this frame; the raster's ground drawn by `shadeLite`; the realtime subsampling block (1 ray per block²) |

The other members tests read:

| member | type | meaning |
|---|---|---|
| `firstFrameDoneAt` | number | performance.now ms when the first GPU frame finished (0 before) |
| `seaSurfaceOn` | boolean (read/write) | the sea's surface drawn as a displaced mesh (PLAN-MER-WEBGPU S2; default true); false: the flat sea, as before — an A/B's switch |
| `nearSea` | NearSeaLayer \| null | the sea up close (src/sea/near-sea.ts; null until a sea was near): `on` (read/write, an A/B's switch), `state` ("drawn", or why not), `near`, `settled` (coast and bed read on the relief that is in), `covers` [m], `coast` (`toShore(x, z)`, `height(x, z)`), `groundAt(lat, lon)` [rad → m over the sea], `waveAt(lat, lon)` [rad → m over the mean sea, the waves with it; null where it is not drawn], `skyScale` (its sky's match to the one shown under clouds), `world` (whose sea: `id` "earth" or "edmunds", src/sea/world.ts), `skies` ([the sky seen, the sky it mirrors, the share of the image that showed it], the near sea's units: the first two alike when its light probe is right), `stats()` |
| `earthTiles.measuredDepth(lat, lon)`, `earthTiles.dryAt(lat, lon)`, `earthTiles.lakeAt(lat, lon)` | (radians) | the sea's measured depth there [m] (null: none in); whether the map has the place dry whatever its height, and whether it has an inland water there, in a tile that has some sea too (null: not known) — `system/shore-relief.ts` |
| `shoreLightsOn` | boolean (read/write) | the lights of the shore, its town and the ships mirrored on the sea by night (src/world/shore-lights; default true); false: not — a measure's switch |
| `nearImages`, `nearShadows` | boolean (read/write) | the craft and boats on the near sea mirrored by its own water rather than by their flat image; their shadow on it (default true, both); false: a comparison |
| `shoreLights` | object \| null | the sea about the eye for them this frame (`sea.share`: how much of them is mirrored, by the Sun's height and the eye's); null: by day, off the Earth, from high up |
| `seaHeard()` | object \| null | what there is to hear of the sea from the view (src/audio/sea-voice.ts): each wave that breaks (its place from the ear, height, strength, since when), the water's edge, the shore's distance, under it or not; null: no sea near |
| `tide` | number | the sea's level over the mean one now [m] (src/sea/tide.ts): what the ground, the ships and the water stand on |
| `tideOverride` | number \| null (read/write) | a tide imposed [m]; null (default): the setting `tide`'s — the place's real one, its highest or lowest water, none |
| `nearSea.scale` | number \| null | a measure's own size of its image, a share of the game's side (0.25 … 1); null (default): the setting `nearSeaRes`'s |
| `seaLook` | {absorption, scattering} \| null | a measure's own water for the near sea [1/m, red green blue]; null (default): its world's |
| `nearSeaQuality` | "low" \| "medium" \| "high" \| null | a measure's own quality of it; null (default): the setting `nearSea`'s |
| `seaFoamWorldOn` | boolean (read/write) | the sea's foam kept in two world maps about the camera (PLAN-MER-WEBGPU S4; default true); false: the per-cascade foam alone — an A/B's switch. The maps are layers `FOAM_BASE` … + 3 of `seaFft.texture` (rgba16float: foam lying, foam made, Jacobian; level 0 128 m, level 1 1 024 m, two parities) — read back by `tests/e2e/waterfront-runways.e2e.test.ts`; `seaFft.mipped`: the cascades whose mips an encode has made, the only ones the foam sums (`foamCascades`, 25 Nov 2026) |
| `seaProbeOn` | boolean (read/write) | over the Earth's sea, the light probe traced about a free camera too — the sky the sea mirrors (PLAN-MER-WEBGPU S5; default true); false: traced only with a craft, a ship or a walker shown, the sea mirroring the analytic sky elsewhere — an A/B's switch |
| `seaWaterOpenOn` | boolean (read/write) | the open sea's pixels shaded by their own kernel — `shadeWater` compiled with `WATER_OPEN` (`shadeWaterOpen`: the coasts' and the inland water's code out), once compiled (PLAN-MER-WEBGPU S3; default true); false: `shadeWater` alone — an A/B's switch |
| `seaCrestsOverLand` | boolean (read/write) | the sea surface's crests drawn before the land behind them — a cliff, a hill over a bay — where the crest's own point is the sea's by the shore's distances and the land stands over the waves' bound (PLAN-MER-WEBGPU S2; default true); false: the sea's mesh on the open sea's and the sky's pixels only — an A/B's switch |
| `shoreSwellOn` | boolean (read/write) | the coastal swell field (PLAN-MER-WEBGPU L1–L2, `system/earth-swell.ts`) baked on the shore's levels and read by the water — refracted crests, breaking by the shoaled height, the wash timed by the crests (default true); false: the surf's bands by the depth alone, as before — an A/B's switch |
| `earthShore.stats()` | `{ compiled, swellCompiled, error, key, job, levels: [{ level, published, bakes, field, fieldBakes, fromCoarse }] }` | the shore's distances and the swell field on the relief cache's levels 3–6: the swell's key (`""`: no field — no Earth sea, no swell, `shoreSwellOn` off), the level whose field is being baked (`job.sweeps` of 48), each level's distances and field published, its bakes, whether its field's edges took the coarser level's phases |
| `shoreSwellAblate` | number (read/write) | the swell field's reading ablated for an A/B (runtime branches: 1 no crests on the water's normal, 2 no groups, 4 not read by the open sea's kernel, 8 no surf nor wash from it; 32 the foot of the slopes judged water by the data alone, as before 1 Jan 2027 — trace.wgsl `shoreBehind`; default 0) |
| `nearTreeGeometryOn` | boolean, true | PLAN-J9: indexed 3D geometry inside 80 m (24 KTG1 format-2 models: 12 × LOD 0 + 12 × LOD 1, quantised 16-byte vertices and uint16 indices in 2 shared buffers; one pipeline each for view, shadows and cut proxies). A per-tree GPU state (direction-independent hysteresis ±5 % about each tree's limit, LOD band 2.9–3.5 px) crossfades geometry and the tree's crown proxy over 0.3 s by a per-pixel dither (the impostor on the proxy's pixels); shadow casters are the drawn trees at their drawn LOD with the same wind sway. Off — or while the asset (fetched in a worker from the entry veil on, retried 1, 2, 4 … 60 s after a failure) and pipelines are not in —: the near trees are their crowns' proxies cut to the crowns (no ring of bare ground). `sceneryRaster.nearTrees` exposes diagnostic `ready`, `error`, `timings` (`{ decodedIn: "worker"\|"page", decodeMs, uploadMs }`), `gpuBytes()` (`{ vertices, indices, lists, draws, uniforms, state, total, capacity, slots, ready, timings }`), `readCounts()` (`{ instances, lod0, lod1, shadow, shadowLod0, shadowLod1, proxies, overflow }`: per model; `proxies` the cut proxies, round and cone; the `shadow*` counts are those of the last cull that drew the shadow map — its lists are filled only then —, the others the last cull's), `readState()` (24 Nov 2026: the per-tree state, 4 096 bytes — one per cell of the 64 × 64 torus, `(gi & 63) + (gj & 63) · 64`: bit 7 the hand-over's target, bit 6 the LOD, bits 0–5 the fade; a cell out of reach keeps its last byte), `hysteresis` (measure lever, true; false collapses the hand-over's and LOD's bands to one threshold each — j9-reference's positive witness), and `capacity` (1 for the injected overflow witness, 4096 normally). `reachM` is a diagnostic radius in metres (80 normally); `debugTreeId` isolates a local tree after selection: positive hides it, negative draws only its opposite id, zero draws all. Hidden trees stay out of proxy visibility and shadow lists. PWA/offline caching registered in `noteAsset` (`vegetation/tree-asset-load.ts`). The rays' near-tree path and its lever `nearTreesRays` were retired on 24 Nov 2026. |
| `treeImpostorPreview(layer)` | async → `{ png, bakeMs, models }` | (PLAN-VEGETATION-V2 V2b) bakes the trees' hemi-octahedral impostors once (`treeImpostors`, `vegetation/tree-impostors.ts`) and returns layer 0–11 (kind × proportion) lit as a PNG data URL, the bake's time [ms] and the twelve models (kind, aspect, leaves, triangles, radius) |
| `treeFeetOn` | boolean (read/write; default true) | (2 Jan 2027, tree-feet.ts) the trees past the 9.5 m grid stand on the ground as it is drawn — its triangles, 38 then 153 m wide, the zoom's grid —, their words rewritten in the scenery's buffer when it changes; false: every word the survey's again at the next frame (the A/B's). `treeFeet.counts`: `runs` (passes), `whole` (the forest in one), `put` (the survey's words back under the 9.5 m grid), `restored` |
| `treeWindOn` | boolean (read/write) | (V2e, F1) the near trees sway in the surface wind (forest.wgsl `forestSway`: a lean the gusts raise and a sway at the tree's own rate, ≤ 2 % of its height and 0.5 m, none past 300–500 m; the raster writes their motion for the history) — default true; false: still, the A/B. `earthScenery.sway`, `sceneryRaster.sway`: the wind given (towards east, north; strength 0…2 from `u10` / 8; the clock) |
| `treeImpostorsOn` | boolean (read/write) | (V2c) the far trees (> 200–300 m) of the raster's material read from their impostors (default true); false: their plain shapes and noise, as before — an A/B's switch |
| `treeImpostors` | `TreeImpostors \| null` | bound where the device takes 38 sampled textures; `.ready`, `.stage` (`idle`, `pipelines`, `models n`, `ready`), `.failed`, `.bakeMs` — baked when the forest is first drawn |
| `frameDesc` | FrameDesc \| null (read-only) | the frame's frozen description (`src/frame-desc.ts`, PLAN-J1 J1-1): `id`, `realMs` (the frame's real clock, read once at `frame()`'s start — the encoding's fades, freshness tests and animation clocks read it), `dtRealMs`, `flightMs` (frameclock.ts), `simTime`, `camera` and `prev` (axes, `tanHalf`), `view` (the camera's whole frame, `camera.ts` `cameraFrame` at `simTime` — the live image's one camera: `writeParams` and the light probe's schedule read it, 12 Nov 2026), `pages` (PLAN-J2 J2-1: `{ version, waiting }` — the Earth's tile pages this image reads, set right after the image's publication, `earthTiles.publish`) |
| `seaSurfaceDrawn` | boolean | the sea's surface was drawn this frame (under 3 km over the sea, the FFT's waves on, the raster's visibility drawn) |
| `seaFftActive` | number (private) | the FFT's cascades computed this frame (1–4, the coarsest first: the finest left out when the nearest sea's pixel covers them) |
| `terrainRaster.seaStats` | `{ nodes, frames, reason }` | the sea surface's last draw: its quadtree's nodes, frames drawn, `"drawn"` / `"compiling"` / `"no visibility"` / `"off"` / `"failed: …"` |
| `terrainRaster.motionTexture()` | GPUTexture \| null | the moving meshes' motion of the last Earth visibility pass (PLAN-J1 J1-2: `rgba16float`, xy [px of the internal image] since the frame before, z 1 where given; read by `temporal` and `taau`); null when that pass did not run (copied from by the probes) |
| `sceneryRaster.motionOn` | boolean (read/write) | the scenery's moving meshes — cars, turbines' blades — write their motion (PLAN-J1 J1-2; **default true** since 10 Nov: with the frame before's motion — `renderer.motionPrevTex`, copied at the frame's end — the history is dropped where a mover was and no longer is, and where a car's loop took it back (z 2): no trails); false: none, the history reprojects them as still scenery (their trails as before) — an A/B's switch |
| `seaOverride` | `SeaState \| null` (read/write) | a sea state imposed instead of the marine model's — the real weather's (`weather: "real"`); any other weather is flown with the sea its wind raises, `windSea`, since 19 Dec 2026 — (`{ wind: { hs, tp, to }, swell: { hs, tp, to } }`, metres, seconds, radians towards): a measure's fixed sea |
| `completedFrames` | number | GPU submissions finished |
| `gpuErrors` | number | uncaptured GPU errors so far (0 expected) |
| `gpuOutOfMemory` / `gpuOutOfMemoryLast` | number / string | of them, the allocations refused (`GPUOutOfMemoryError`) and the last one's message — a Studio film's larger canvas checked by it (PLAN-RENDU-VIDEO-AAA RV6) |
| `rasterMaxPixels` | number (read/write) | the raster's pixel budget (its attachments): past it the raster idles (`idle("pixel-budget")`), the near Earth traced alone. The game's `TERRAIN_RASTER_MAX_PIXELS` (4 194 304); a Studio film's `STUDIO_RASTER_MAX_PIXELS` (16 777 216) while it renders, set back after (RV6). *Used in:* `studio-rv6`. |
| `waterFullRate` | boolean (read/write) | (RV6) the water at full rate — every water pixel shaded each frame, `WATER_HALF` false, a thread a pixel — by kernels of its own (compiled the first frame that asks them, the half-rate ones drawing meanwhile as stand-ins). The Studio's films only (Maximal), set back after; the game keeps its half rate (J5-R2). Default false. *Used in:* `studio-rv6`. |
| `lost` | string \| null | why the device is lost, or null |
| `generation` | number | the renderer's generation (see `gpu.generation`) |
| `pipelineStatus` | object | the compile states: `general`, `quality`, `qualityError`, `lut`, `lutQuality` (`"pending"`, `"ready"`… ) |
| `variantReady` | boolean | `featureKey === FEATURES_ALL` or the scene variant's `rt` compiled. **True at start, before anything compiled** (the key is then `FEATURES_ALL`): wait on `tracerSettled` for the scene's image |
| `compileReport()` | object | every tracer compile of the session: `compiles` (`pipeline` — the entry, `(quality)`, `general …` —, `key`, `startedAt`, `seconds`, `ok`, `cached` under 5 s, `beforeFirstImage`), `count`, `cold`, `seconds`, `pending`, `firstFrameDoneAt` ([PLAN-LEAN-TRACER-KERNELS.md](PLAN-LEAN-TRACER-KERNELS.md)) |
| `sceneCompileEta()` | number \| null | the seconds left before the scene's own tracer is in, from this session's compile pace (null: nothing learnt yet; 0: in) |
| `sourceSpecialise` | boolean | each specialised pipeline made from a module specialised as source (default true; `globalThis.__kernelSpecialise = false` before load turns it off — `tests/e2e/kernel-equivalence.e2e.test.ts`) |
| `stableProfiles` | boolean | the Earth-raster profile (default true): while the raster draws the near Earth, one set of kernel constants for the whole flight (`FEATURE_RASTER_PRIMARY`) |
| `leanMain` | boolean | the Earth-raster profile's traced kernels (`main`, `discs`) without the near ground's sub-pixel detail (`NEAR_DETAIL` off — the raster draws it; default true, P4) |
| `coarseProbe` | boolean | the light probe (`env`) without the near ground's sub-pixel detail, whatever the scene (default true, P5) |
| `discsKernel` | boolean | the sky's discs in their own kernel (`main` with `DISC_ONLY`; default true) — the Earth's raster keys out of the Earth-raster profile alone since 23 Dec 2026 (`discsInMain`) —; false: in `main`'s layers, one compile less (P6) |
| `farGround` | boolean | a measuring lever (default true): the ground past the terrain cache's last ring drawn by the raster — `terrain-raster.ts` `farVs`, a grid of 320 azimuths × 128 distances to the horizon — and the Earth-raster profile's `main` compiled without the relief's march and the ground's shading (`NEAR_GROUND` 0); false: `main` traces it, as before 23 Dec 2026. Read at a key's compile: set it with a `tune` of its own to compare in one page (`probes/earth-views-ab` `EV_LEVERS`) |
| `discsInMain` | boolean | a measuring lever (default true): in that lean `main` the discs are its layers z ≥ 1, no `discs` kernel; false: their own kernel there too |
| `liteBareOn` | boolean | a measuring lever (default true): the ground's material by tiles — `system/lite-tiles.ts` —, those holding bare ground alone to the lighter kernels `shadeLiteBare` and `shadeLiteLightBare`; false: every tile to the whole `shadeLite`, the same image. Read each frame, nothing compiled: A/B in one page |
| `liteUnderOn` | boolean | a measuring lever (default true): the tiles under the near sea's image given first to `shadeLiteUnder`, the ground there all hidden; false: to the bare ground's kernel, the same image. Read each frame: A/B in one page once the kernel is in |
| `liteTileCounts()` | Promise<{bare, rest, under, all} \| null> | the last frame's 8 × 8 tiles by kernel, read back (`under`: tried by the near sea's kernel, those it left counted among `bare` too; `all` less the others: the sky's, launched nowhere); null before the first |
| `waterTileCounts()` | Promise<{water, launched, all} \| null> | the last frame's 8 × 8 tiles holding water, the workgroups their kernels were launched over — rows of 1 024 (`system/screen-tiles.ts`): up to 1 023 more than the tiles, 0 were the launch past the device's limit — and all the image's, read back; null before the first water. *Used in:* `studio-sea-4k`. |
| `terrainRaster.stats().far` | boolean (read-only) | the far ground's grid drawn this frame (false: none of it in the view — looking down inside the rings —, or its pipeline not in yet) |
| `nearKinds` | boolean | the near body's kind in the camera's kernels' key (`NEAR_KIND`, bits 25–28: 1 the Earth, 2 a world with air, 3 Gargantua's worlds or a star, 4 none, 5 Titan, 6 Venus, 7 the moons with their own ground, 8 the Moon, Mercury and the other airless worlds drawn from their map — 4 bits since 16 Dec 2026, EW2's third lot; `scene-bodies.ts` `nearKindOf` — default true, P7) |
| `compileParallelOn` / `compileParallel()` | boolean / number | (22 Dec 2026) on a machine that compiles slowly — a real compile over 15 s seen and 8 hardware threads or more: a Windows PC, where Chrome keeps no large pipeline between launches — the frame's own compiles run 3 side by side and the cascade starts `env`, `discs` beside `main` (each still taken at its step). `compileParallel()` reads how many may run now (1 elsewhere). `compileParallelOn` false: one at a time everywhere (measure lever, default true) |
| `rasterMapsHoldOn` / `rasterAwaitsMaps` | boolean / boolean | (22 Dec 2026) the raster about to draw the near Earth, only the Earth's maps not in yet: the frame's traced near-Earth key not compiled meanwhile, 30 s at most — stage 0 draws (default true; false: compiled as before, measure lever). `rasterAwaitsMaps` (read): this frame's key held so |
| `generalOnDemand` | boolean | the general kernel family (every feature) compiled only when asked — a scene's kernels failing, the `FEATURES_ALL` key, an explicit start (default true, P8); false: after every start, as before |
| `otherUniverseOut` | boolean | the realtime kernels of the wormhole's world with the Earth near the camera without the other universe's hole (`HAS_KERR`, `HAS_THICK` off — Gargantua seen only through the mouth by Saturn; default true, P11); false: kept, as before |

| `skyFillOn` | boolean | while the Earth-raster scene's `main` compiles, the raster's ground and a waiting sky (`skyFill`: the clear air, the far Earth of the day map) draw the image, their kernels compiled first (default true); false: no image before `main`, as before. `skyWaiting` (read): this frame drawn so |
| `prewarmEarthFlight(settings)` / `prewarmStop()` | function | the Earth's low flight compiled ahead (main.ts: the title open; never on e2e pages — call it yourself), and its queued compiles dropped. Since 16 Dec 2026 (B1) with the flight's settings — `settings.ts` `gameWorldSettings`: these when the world is the game's, else `GAME_WORLD`'s as `atlasReady` applies it —, not the title's (from the first launch's defaults it compiled the jet, no wormhole) |
| `firstKeys()` | function | (16 Dec 2026, B4) the first launch's keys: B1's reachable keys (`load/reachable-keys.ts`) the most likely on this device (its raster's hint or not), one per kernel, those not compiled yet, 8 at most — what `Calibrator.start` asks when no key is kept |
| `terrainRasterStats.ringBuilds` / `terrainRaster.ringReuse` | object / boolean | the raster's far rings' rebuilds since the start: `kept` (a window's step, the same cut), `rebuilt` (a cut changed — every step in flight), `vertexWrites` (its level changed: the grid is the level's), `ms` (their CPU time). `ringReuse` (true; a measuring lever): false rebuilds and rewrites the vertices at every step, as before 14 Nov 2026. J0 flight (kerr-mini): 283 rebuilds, vertices written 6 times for 99, 326 ms for 393–425 |
| `ship.gisCast` | boolean | (a measuring lever, true) the GIS viewer's 3D objects (`gis:…` meshes, PLAN-GIS-VIEWER-AAA G4-3D) casters in the craft shadow map's second half like the traffic (`ship-casters.ts` `shadowGroup`, the one the view looks at within 4 km and those about it): shadowed by their own parts and casting on the ground under them (`trace.wgsl` `shipShadow`); false: none. *Used in:* `gis-eiffel` (its shadows against it off). |
| `ship.gisSceneShadow` | boolean | (a measuring lever, true) the scene's shadow from the Sun on the GIS viewer's 3D objects (PLAN-GIS-VIEWER-AAA G4-3D, 7th lot): the relief's and buildings' map from the Sun (`sunDepth`) read on their pixels (`ship.wgsl` `sceneSun`); false: lit as before. *Used in:* `gis-models` (step 8b: December noon in the Aiguille du Midi's shadow, July morning as the negative witness), `gis-eiffel` (its cost). |
| `ship.trafficCast` | boolean | (a measuring lever, true) the casters on the ground other than the war's units — the traffic's airliners on the ground or low over it, the ships (`ship-casters.ts`) — in the shadow map's second half when the view looks at them; false: left out (their cost: e2e `traffic-runways`, step « costs »). `ship.shadowBound2` (read): that half's sphere in the camera's axes, null none |
| `ship.lastBox` | number[] | the last box the craft's pass drew in: `[x, y, w, h, image w, image h]` (a measure: 14 Nov 2026, the MSAA's cost follows the craft's pixels, not this box's area) |
| `ship.setDynamicMesh(key, verts, idx)`, `ship.hasDynamic(key)` | function | (25 Nov 2026) a mesh made by the game, drawn by the craft's pass as the traffic's under `key` as an instance's id (its vertices in the common layout — position, normal, material, occlusion, UV —, material 90's flat colours; made again under the same key: replaced). Used by the approach lights' structures (`src/world/approach-lights.ts`, `controller/approach-lights.ts`: keys `als:<runway> <end>#<0|1>`, e.g. `als:KSFO 10R#1` for 28L) |
| `ship.lastDraws` | object[] (read) | (25 Nov 2026) the instances drawn last: `{ id, tris, d, r, cast }` — the mesh, its solid triangles at the level of detail drawn, its distance [m], its bounding radius on the image as a share of its half-height (× H/2: pixels), in the shadow map (1 the first half, 2 the second). `tests/e2e/traffic-cost.e2e.test.ts` |
| `ship.gisPictureStats` | `{ used, layers, ktx: { used, layers, bytes, format } }` (read) | the GIS objects' pictures held: the 512² RGBA array's layers used and allocated (`gisMaps`, binding 44); since PLAN-DRONE-AAA D4 (10 Dec 2026, branch `sig-drone`) the compressed array's (`gisKtx`, binding 46: a KTX2 picture of 1024² or more — a drone scan's, `KHR_texture_basisu` — transcoded off the thread to BC7 or ASTC 4×4 sRGB, its first levels skipped down to 1024², 128 layers and `GIS_KTX_BUDGET` 160 MiB at most), its bytes and format (null before its first picture). A smaller or oblong KTX2, or a device without BC7 and ASTC: through the 512² array. *Used in:* `drone-scan` |
| `ship.lodPx` | number | (25 Nov 2026, default 0.5) the traffic's meshes drawn at their coarsest level of detail whose error stays within this many pixels where they stand (`src/ship-lod.ts`: meshoptimizer, by material, borders locked, made in the CPU worker — `system/cpu-worker.ts` job `lod`); 0: the meshes whole (a measuring lever). Not the flown craft, not the rigged A320 |
| `ship.debugOthers` | `((o) => boolean) \| null` | (a measuring lever, null in play) the other craft drawn: those the function keeps (`o.id`, `o.t` in the camera's axes) — `traffic-cost` prices them by kind and distance |
| `ship.debugRepeat` | `{ shadow, shade, motion }` | (a measuring lever, zeros in play) the shadow map's, the shading's (depth pre-pass, hulls, glass) and the motion's passes drawn that many times more: a pass's cost amplified above the frame's noise (Δ / repeats) |
| `ship.msaa` | number (read only) | the craft's pass's samples this page: 4 (its MSAA), or 1 when `globalThis.__shipMsaa = 1` was set before the load (a measure: 14 Nov 2026, the MSAA costs 4–5 ms on kerr-mini — PROBLEMES) |
| `ship.debugFs` | number | (a measuring mask, 0 in play — `ship.wgsl` `fs`, the uniform's `air.x`, no recompile) 1 no shadow map read, 2 no screen reflection, 4 no probe specular, 8 a flat grey (no shading at all); with `ship.debugSkip` `hull-half` (half of each hull's triangles drawn). `tests/e2e/perf-ab.e2e.test.ts` `SET=ship` (14 Nov 2026: none of these parts priced over the noise — the craft's cost follows its pixels) |
| `probeSunJump` | boolean | (a measuring lever, true) the craft's light probe written over whole when the Sun turns more than ¼° on the near body's axes since its last rewrite (a clock jump: `setDate`, the time slider). False, as before 14 Nov 2026: after a 5-minute jump the probe kept the sky of before for minutes (at sunset the craft's sky light 1.2–1.8 × the ground's; with it 1.003–1.006 — J0 `coherence`, `COH_OLD=1`) |
| `prewarmNear(id)` / `prewarmVoyage` / `voyageKey` | function / boolean / number | a voyage's goal's kernels compiled from its start (main.ts `travelTo`): the camera's key with that world's near kind, the Earth's own bits left out away from it, the moment's bits (auroras, a body's shadow, a dust storm) not guessed; not urgent; the previous voyage's dropped. `prewarmVoyage` (true) the measuring lever; `voyageKey` the key asked (−1: none). Measured 13 Nov 2026 (kerr-mini, cold): Jupiter's arrival wait 73.7 → 47 s. e2e `voyage-prewarm` |
| `backgroundHold` | boolean | background compiles (the general kernel, a key's LUT and aerial table) held — set while the title screen holds the game |
| `weatherBlock` | Float32Array | the weather near the camera's 24 params (the weight, the decks, the ground's height, the drift, the rain: `weatherParams`), as the tracer reads them (its offset in `paramsF` moves with the other blocks: read it here) |
| `earthSettled` | boolean | the Earth's relief tiles, requested surface pages and scenery not pending, the surface/scenery kernel not held, the wanted map tier in (a relief tile that failed counts as in once its parent's heights stand in for it — `earthTiles.standIns`, CM1). **The orthophotos are not part of it** (`earthTiles.orthoPending`; `App.dataSettled` includes them). `earthScenery.pending` stays true 600 ms after its data lands, `earthSurface.pending` 350 ms |
| `earthSurface.stats()` | object | Regional Sentinel-2/WorldCover: `mode`, `supported`, `region`, `year`, `sourceResolutionM`, `format`, `loaded`, `pages`, `pending`, `inflight`, `failed`, `lastError`, `status`, `gpuBytes`, cumulative `uploadedBytes` and `uploadCpuMs`, `credit`. `settings.earthSurface`: `off`, `satellite`, `materials`; see [PLAN-TERRE-PHOTOREALISTE.md](PLAN-TERRE-PHOTOREALISTE.md). |
| `earthSurface.colorView()` | GPUTextureView | a new view of the regional colour pages (a `2d-array`, one layer a page; the 1 × 1 placeholder without a region; viewed as `rgba8unorm-srgb` in the RGBA transcoding fallback). The fallback test reads its `label`; a view to bind in a test's own pass. |
| `earthScenery.stats()` | object | `runwayCarsRejected` counts moving and parked cars rejected by the runway mask in the published scene. Worldwide WorldCover forests and OpenStreetMap scenery: `mode`, `supported`, `status`, `pending`, `lat`, `lon`, `trees` (the procedural forest's trees), `surveyedTrees` (of them, placed and sized by the IGN's LiDAR canopy over France — I4, `settings.earthIgnRelief`, `src/system/ign-canopy.ts`), `surveyRequests` (its WMS-R requests), `surveyError` (a block's or a BD TOPO tile's failure: its trees the land cover's, its buildings OSM's, the scene not degraded), `lampsMasked` / `turbinesMasked` / `treesMasked` (PLAN-GIS-VIEWER-AAA G4-3D, 5 Dec 2026: the street lamps and wind turbines the scene left out under the GIS objects standing on the ground — the request's `masks`, the scene made again when they change; the forest's tree candidates since 12 Dec 2026, PLAN-DRONE-AAA D4: a drone scan holds its own trees), `cutBuildings` (the buildings the cap — 5 000 / 8 000 × reach², the nearest **the scene's centre** kept — left out), `keptReachM` (the farthest kept one's distance from the centre [m]; 0: none cut), `clearedTrees` / `cutHousesMs` (the survey's tree candidates the cut buildings' footprints refused, and their grid's time in the worker [ms]), `bdtopoBuildings` (of the buildings, the IGN's BD TOPO's over France — I5, `src/system/bdtopo.ts`), `bdtopoTiles` (its z 15 tiles taken), `bdtopoSea` (3 Dec 2026: its z 15 tiles not asked for, at sea — the 7 × 7 points of the Terrarium relief all under −5 m, `scenery-sources.ts bdtopoAtSea`: a carrier's scene off the coast no longer waits on empty tiles), `forestCells` (its grid's cells, one tree at most each), `forestCellM` (a cell's side [m]), `buildings`, `footprintEdges`, `roads`, `railways`, `waterways` (segment counts), `waterPolygons`, `pavedPolygons`, `bridges`, `bridgePiers`, `notableBridges` (PLAN-PONT-ROUTES-AAA B3: the catalogue's famous bridges built — `bridge-catalogue.ts`, within 45 km of the eye or the centre), `surveyedBridges` / `surveyedPieces` / `surveyedTriangles` (3 Dec 2026: of them, those drawn from a survey's mesh — the Luxembourg viaducts from the ACT's LOD3, `notable-mesh.ts`, `renderer.surveyedBridgesOn` —, their pieces and triangles kept), `barriers` / `pools` / `detailTriangles` / `barrierReachM` (PLAN-CLOTURES-PISCINES-AAA, 19 Dec 2026: the walls, fences, hedges, retaining and town walls drawn — their lines —, the swimming pools, their triangles, and the reach round the scene's centre they are drawn within [m] — `barriers.ts`, Overture's base theme; `renderer.barriersOn`), `gates` / `barrierSolids` (CP5: the gates cut in their lines — pillars and a leaf swung open —; the walls', fences' and hedges' solid pieces, `SceneryContact.walls`: the walker's capsule and the drone's colliders), `plausibleBarriers` / `cadastreTiles` (CP6: of the barriers, those made plausible from the cadastre's built plots over France — `plausible-barriers.ts`, `renderer.barriersPlausibleOn` —, and its z 16 tiles read), `notableDoubles` (3 Dec 2026: the data's decks cut along a famous bridge built — `clipNotables`, the rest kept — and bridge areas left out along one — `doublesNotable`), `notableJoins` / `notableLinks` (19 Dec 2026: the data decks' ends moved onto a famous bridge's end and set at its drawn top — `notableEndJoin`, scenery-worker.ts `joinNotableEnds`: an approach viaduct no longer starts on its own ground short of the deck —, and the roads on the ground carried on at that top from an end no data deck continues, to the next deck or the ground within their grade — the Golden Gate's north end; since 20 Dec 2026 carried on through the road's next pieces, `chainOnward`: the Pont Rouge's west end stopped 2.5 m over the ground at the end of its first), `surveyedLowered` (20 Dec 2026: the surveyed pieces' contact boxes lowered 0.6 m under a deck built after them — the data's past a famous bridge's end, its links: a kerb's or a screen's box ran across the road beyond the Luxembourg bridges' ends, 0.3 m over it), `fineEnds` / `fineTiles` / `abutMoved` (20 Dec 2026: the decks' closed ends within 1.5 km of the scene's centre set on the ground the relief's finest level draws — `national.ts FineGround`: over France the IGN's z 17 tiles, LiDAR then RGE ALTI, over Luxembourg and Switzerland their meshes of the page's level; the streets levelled with the cached cells and the inland water flattened as the page does, `tile-decode.ts` "level" then "flatten" —: the heights read that way, the z 17 tiles asked (`FINE_TILES` 48 at most a scene, the ends farther than 600 m from its centre and the eye on half of them), and the ends carried on along their axis, 8 m at most, off an abutment's face onto its bank — `bridge-ports.ts abutReach`: Pomier's track stood on the riverbed's slope), `twinSidewalks` / `twinFollowed` (19 Dec 2026: the data's footways left out inside a road's or a railway's deck of their layer — its sidewalk, drawn twice —, and the decks whose profile follows their twin carriageway's where they overlap — `bridge-ports.ts twinDecks`, `followTwin`; the same index leaves out the parapets standing in a twin's roadway), `bridgeCandidates`, `bridgesDropped`, `bridgeBytes`, `bridgeShare` (25 Nov 2026: the decks considered, those left out past the decks' share of the scene's bytes — `bridge-lod.ts` `BRIDGE_SHARE` 0.3; no count's cap any more, the farther decks drawn coarser as the share fills —, their bytes and that share), `measuredBridges` (the decks drawn on their surveyed profile — street cells' format 6, the BD TOPO's Z), `streetMissing` / `streetRevision` (review A3: the street cells the drawn scene wanted and lacked — absent or incomplete in the cache —, still awaited; the scene's street revision, bumped when the streets' pool hands them, at most every 20 s: the scene made again with their roads and bridges), `osmLayers` (feature counts and field names), `shadows`, `shadowReceiverRangeM`, `shadowRayRangeM`, `quick` (T8m: the scene drawn is the quick first one — its box 0.35 of the reach's, its budgets 0.1225 of the full one's: 980 buildings at most in `high` —, the full one to follow; a test counting what the scene holds waits for `!quick`), `budgetLimited`, `gpuBytes`, `reach` (the detail's: 1, 1.5, 2), `retiringGpuBytes`, `coverPixels`, `rgbPixels`, `workerMs` (network included), `tileNetworkBytes` (all scenery responses), cumulative `uploadCpuMs`, `lastError`, `coverage`, `credit`, `sources`; `progress` (while it loads: the worker's step `{ step: "start" | "cover" | "osm" | "buildings" | "forest" | "pack", done?, of? }` — the BD TOPO's tiles in and wanted at `buildings` —, null once the scene is in; shown by the data meter). `status`: `"ready"`, `"refreshing"` (data in, a new scene pending), `"loading"` (none yet), `"degraded"` (`lastError`), else the reason (`"off"`, `"orbit"`, …). `settings.earthScenery`: `off`, `balanced`, `high`; `settings.earthSceneryShadows`: boolean. Data readiness does not imply shader readiness: wait for `variantReady` and completed frames before capturing. See [FORETS-BATIMENTS-WORLDWIDE.md](FORETS-BATIMENTS-WORLDWIDE.md). |
| `earthScenery.corridor` | boolean (read/write; default **true**) | PLAN-J2 §9 undecies (Sam, 13 Nov 2026): the buildings' cap (32 000) kept by their distance to the corridor the craft flies — the segment from the eye at the request through the scene's centre to as far past it —, not to the centre alone; the BD TOPO's tiles taken in that order. A craft at rest (the eye within 50 m of the centre): the disc as before. In the scene's key; `stats().corridorM` its half-length [m], `stats().corridorA` its end at the eye from the centre [m east, m north] (null: the disc) — the far layer's mask measured along it (PLAN-J8 J8-5, `farMaskD`). Measured over Paris, the same scene: building points within 1 km of the craft 0 → 272 (grid of `surfaceAt`), the worker's time the same |
| `earthScenery.focus` | `[lat, lon]` ° WGS84 \| null (read/write) | PLAN-RENDU-VIDEO-AAA RV8 (5 Dec 2026): where a film wants its near scene centred — set by the Studio to the stretch of its route the frame is in (`route.ts` `sceneFoci`: every place of a stretch within 0.6 of the scene's radius of its centre; the first stretch asked before the route's preparation), in place of the craft's lead and the centre's hold, and full scenes only (a quick one under way given up: the game's fast flight before the film had left them); null (the game's own) after the film |
| `earthScenery.endWorker` / `earthScenery.workersEnded` | boolean (set each frame by the renderer from `settings.lightSceneryWorker`) / number (read; also in `stats()`) | PLAN-REGLAGES-MACHINES M2 (10 Dec 2026, small machines only: auto at tier ≤ 1): the scene's worker terminated once its scene is handed — its heap given back at once —, made again for the next scene (its network answers read again from the browser's cache); `workersEnded` counts them. On the iPad over KLAX a full scene left ~250 MiB more in Safari's page, the GPU process killed at the approach's start |
| `earthScenery.streetsFirst` / `earthScenery.streetsFirstWaiting` | boolean (set each frame by the renderer from `settings.lightSceneryOnce`) / number (read) | PLAN-REGLAGES-MACHINES M2 (9 Dec 2026, Sam's decision, small machines only: auto at tier ≤ 1): a full scene is asked only once no street cell within `STREETS_FIRST_M` (3.7 km) of its centre is still to come from the streets' pool (`streetComing`, from `CellPool.coming`: wanted by the pool's last `want`, not handed, not failed and waiting out its back-off — a cell the pool does not want is not waited for, since 9 Dec 2026 21:45 UTC), 120 s at most for a centre (`STREETS_FIRST_CAP_MS`), the quick scene drawn meanwhile (a film's focus prepares its own); `streetsFirstWaiting` — the cells it waits for (0: none, or not held; also in `stats()` and `pendingWhy()`). Without it the full scene was built, then built whole again when its street cells came (`streetRevision`), the old one held: on the iPad over KLAX that second build closed Safari's GPU process (2 runs of 2) |
| `earthScenery.paused` / `earthScenery.streetMissingDrawn` | boolean (read/write) / number (read) | PLAN-RENDU-VIDEO-AAA RV8 (5 Dec 2026): `paused` — no scene asked, one under way given up, while a film's route prepares the cells about its first centre (set by the Studio, `readiness.ts prepareRoute` `near`); `streetMissingDrawn` — the street cells the drawn scene lacked as it was drawn (a measure's reading: `stats().streetMissing` is emptied in the same frame as the pool hands them). A street cell handed and still lacking at the next scene (one the pool never keeps: a Luxembourg stand-in's) asks no second revision |
| `earthScenery.levelsGen` / `levelsIgnored` / `levelsLast` | number / number / `{ runway, km, from, to, graded }` \| null (read) | PLAN-RENDU-VIDEO-AAA RV8 (5 Dec 2026): the world runways' levels as the near scene knows them — `levelsGen` (in its key, `lv…`) advances only when a level that grades its own ground moved (`scenery.ts levelGradesScene`: within its box's half diagonal, the runway's length and 900 m past its ends — the level's reach, not the approach funnel's); `levelsIgnored` the moves set aside (a runway farther off); `levelsLast` the last move read (which runway, its distance [km], from → to [m], whether it graded the scene). Until then any level moving within 25 km made the scene again: a film's first scene over Paris was made twice for Chavenay, 23 km off (studio-rv8) |
| `earthScenery.filmRhythm` | boolean (read/write; default **true**) | PLAN-RENDU-VIDEO-AAA RV8 (4 Dec 2026), a measure's lever: during a film (`renderer.film`), the streets' rebuilds (`streetRevision`: at most every 20 s, 4 s after the first arrival) keep the film's clock (`frameNow`, `setRhythm`), the wall's otherwise; false keeps the wall's during a film too — the old path, the witness (e2e `studio-rv8` `RV8_RHYTHM=wall`: Luxembourg-ville 406.9 s against 133.5–155.4 s for 252 frames) |
| `earthScenery.drawnBox()` / `earthScenery.buildingLeaf` | function / number | PLAN-J8: the drawn scene's square — centre [°], half-side [m]: its box's radius (a quick scene's 0.35 of it) + the bounds' 650 m —, null none; a building's leaf in the drawn scene (−1: none — the envelope bench's material) |
| `envelopeBench({ lat, lon, n, rMin?, rMax?, seed? })` / `benchInView()` / `benchSkip` | async function → string \| null / async → number / number (read/write) | PLAN-J8 J8-0 (c), a measuring tool (the image then not the scene's): `n` synthetic envelopes on the bare ground round a place, on the ring rMin … rMax [m] (2 000 … 15 000; seeded), drawn as J8-4's far layer will be — culled by the GPU (field of view, ≥ 1 px), solid in the visibility with a real building's material, all into the buildings' shadow map; `n` 0 off; set again after the scene moves. `benchInView` the envelopes in view at the last cull; `benchSkip` its parts left out (1 culling, 2 visibility, 4 shadow). e2e `j8-envelope-bench` |
| `farQuadPx` | number (read/write; default 8) | (the far layer) under this projected size [px] a far building one quad facing the camera (each building its own threshold, 0.75–1.25 ×); 0: boxes all — a lever to compare their looks |
| `farBuildingsOn` / `farBuildings()` | boolean (read/write; default **true** since Sam's decision of 16 Nov 2026, ~16:10 UTC) / async → `{ layer, inView, pool }` | PLAN-J8 J8-4, the far buildings' layer (building-far.ts): the cells round the eye (cellPool, J8-3 — BD TOPO, Overture beyond, J8-7) resident on the GPU, culled at the pixel, boxes over 8 px and quads under, into the shadow map, the near scene's own left to it; the look of a building without a leaf (U2: the roof the orthophoto's, stone walls), their own materials (`farMaterials`). `farBuildings()`: `layer` (cells, records, blocks free, counts handed/put/evicted/refused/empty, `evictedWanted` — of the evicted, those still wanted, let go for a nearer cell and kept as refused for the budget since RV8, 5 Dec 2026: left « missing », each held a film's frame until the next want; `missing` — wanted, not resident or not yet set on the ground —, `feet` — the buildings without an altitude of their own, set on the ground drawn (far-feet.ts): cells `waiting` for their first place, `due` again, `gliding`, `bytes` held, `ms` and `worstMs` of the page —, of them `missingRefused` for the budget, `missingNearestM` the nearest one's distance [m] or null), `inView` (boxes, quads at the last cull), `pool` (the preparation pool's stats). e2e `j8-far-layer`, `j8-junction` |
| `farLampsOn` / `farLamps()` | boolean (read/write; default true) / `{ cells, lamps, cars, freeBlocks, blocks, wanted, missing, handed, put, evicted, refused, empty }` \| null | PLAN-J8 J8-L: the far street lamps and cars (`street-far.ts`; the cars: on the busy roads' segments — traffic.ts ROAD_TRAFFIC —, each way allowed, driven by the game's clock, at night a point, white coming, red going — `farCarCull`, `farCarVs`, tags 5 and 6): the street cells (`__bh.sys.streets`, KSC2) within 12 km resident on the GPU (blocks of 256 lamps, 262 144 at most), culled by the GPU (`farLampCull`), each head in view drawn at night as a near one's (`farLampVs`: the turbines' code, tag 7 — shadeLite lights it), none within the near scene's own lamps' and cars' kept reach round its centre (`earthScenery.stats().lampReachM`, `trafficReachM` — shorter where their caps cut; until 16 Nov 2026 ~23:00 UTC 1.5 km round the eye: a gap under the camera and a double ahead when the scene was centred off it); by day the far cars drawn as their bodies (the near ones' 4.4 × 1.8 m box, painted as theirs — under half a pixel left out), the lamps at night only; off with the far layer |
| `streetLevelOn` / `streetLevelled` / `streetLevelTiles` / `streetRelevelled` / `streetLevelCpu` / `streetLevelWhere` | boolean (read/write; default **true**) / number / number / number / `{ ms, max, n, redrawn }` / `"worker"` (read-only) | (25 Nov 2026; 26 Nov: in the decode worker, the same ground whatever arrives first) the national relief's tiles (z ≥ 15) levelled under the streets of the street cells about them — the one ground of the raster and the contact — by `earthTiles` (its `streetLevelOn`, `streetLevelStats()`, `streetCellsArrived(cells)`; `street-level-book.ts`): in `refine`, after the national heights and before the inland water's flattening, the levelling in the decode worker (`tile-decode.ts` op `level`: `street-level.ts` — `roadProfile` along, `roadBank` across, the pavements a 0.12 m kerb over the carriageway out to the façades of the building cells' footprints, faded over 1.5 m; where roads meet, their levels blended). A tile come while a street cell about it is missing keeps its survey (48 at most, 256 KiB each) and is levelled again from it when the streets' pool hands the cell (`cell-workers.ts onStreetCell`), then flattened under its water, kept and drawn. Figures: pixels moved and tiles levelled since the start, tiles levelled again, the levelling's time in the worker [ms] (total, longest tile, tiles; `redrawn` the tiles drawn again). Off: the tiles fetched after that kept as surveyed. The packed path (heights and imagery in one texture) without the tile's imagery held is not drawn again. |
| `streetLevelProbe(lat, lon, m = 30)` | async function → `{ cell, present, complete, roads, tile }` | (a diagnosis, 26 Nov 2026) the z 15 street cell holding a place in the page's cache — there or not, complete (prepared with its building cell) — and its roads within `m` metres: class, flags, layer, width, distance, and whether the street levelling takes each (`"yes"`, else why not: a bridge, a tunnel, a class without a profile — `street-level.ts roadsAbout`) —, and `tile`: `earthTiles.streetLevelAt(lat, lon)` — the finest drawn level holding the place, its tile's key, its published height at the nearest texel (over the sea), whether it is published, and what the levelling did to it (pixels moved at its arrival, `"again"`, null). Logged by `paris-street-shadows.e2e` (its cross-section reads both the contact and the tile). |
| `nearMirrorOn` | boolean (read/write; default **true**) | (25 Nov 2026 — PROBLEMES « les reflets de la Seine ») calm inland water mirrors the near cells' buildings where the screen-space reflection misses (`trace.wgsl nearMirror`: each cell's index of leaf boxes in 32 m bins, `near-meshes.ts cellMirrorIndex`, walked along the mirrored ray to 800 m, walls met exactly). Off: the list of mirrored cells empty — the walk visits none (the ABBA's lever). `nearCells()` adds `mirrorCells`, `mirrorVec4s`, `mirrorOn`. |
| `nearCellsOn` / `nearCells()` | boolean (read/write; default **true** since Sam's decision of 17 Nov 2026 — the page's hash `nearCells=0`: off from the start) / `{ cells, wanted, missing, vertBlocks, freeVertBlocks, triBlocks, freeTriBlocks, handed, put, evicted, refused, empty, buildings, triangles, groundMs }` \| null | PLAN-J8 J8-8 lot (2): the near buildings drawn from their mesh cells (`near-meshes.ts`; kerr-mesh-v1 — `mesh-cells.ts`, `__bh.sys.meshes`): the cells within ~2 km of the eye resident on the GPU (blocks of 4 096 vertices and triangles, 128 MiB), each building set on the relief drawn (the lowest of five samples under its box — `groundMs` their time on the page, spread over the frames: 3 ms a frame at most, NEAR_PUT_MS), drawn into the visibility (`nearCellVs`) with their exact near material — their records (packScenery's, in the cell's frame) in a region past the scene's bytes in the scenery buffer (`earthScenery.setRegion`, 48 MiB; its last vec4 says where), read by the tracer's `rasterBuilding` as the scene's own (`nearCellFrame`: the point taken in the cell's frame) — (lot 2b; stats `records`, `recBlocks`, `freeRecBlocks`); the far layer leaves their cells to them. Their triangles in the buildings' shadow map and the relief's cascades, their buildings solid to the walker (`SceneryContact.at` asks `near-meshes.ts` `contactAt` — lot 3). On, the near scene leaves the BD TOPO's and Overture's buildings to them and the far layer (and OSM's within the BD TOPO's box or Overture's tiles: `earthScenery.stats().meshLeft`; OSM's elsewhere kept — their cells have no mesh, SourceLater) and the far layer is no longer masked by the scene, only by the resident cells (lot 4). J8-A flown strict with them (kerr-mini, both tracks, day and night, online and offline). Off: the reserve let go, the scene made again with its buildings. (`farNearOnlyM`, J8-5's junction, retired with it: the near buildings and the far layer meet cell by cell.) |
| `cellRoadsOn` | boolean (read/write; default **true** — the page's hash `cellRoads=0`: off from the start) | PLAN-J8 J8-RP RP2: the near scene's roads within `CELL_ROAD_REACH_M` (2.5 km) drawn from the street cells in the cache (kerr-street-v6, `cell-roads.ts` `cellRoadSurfaces` over `roadRuns`: the BD TOPO's axis and measured width, their markings, kerb and pavements the cells' own surfaces) in place of OpenMapTiles' in each cell found (their rails and waterways kept; none on a bridge nor in a tunnel); a cell not cached: OpenMapTiles' there. `earthScenery.stats().cellRoads`, `cellRoadCells`. RP4: with it the scene's bridges in the cells found come from the cells too (`readBridges` — the BD TOPO's axis, deck width, clearance, kind; OpenMapTiles' bridges there left out), on the one deck builder of RP5 (`deckBridge`: between its abutments' ground, lifted to its clearance, piers by `bridgePiers` where the deck stands over 3.5 m); `cellBridges`. Not measured (speed mode). **PLAN-PONT-ROUTES-AAA review A/B (24 Nov 2026, not measured)**: a bridge's halves cut by a z 14 tile's edge joined into one deck (`bridge-ports.ts joinBridgeHalves`; the neighbour cell read for an open end); its profile a bounded vertical curve (`bridge-surface-service.ts`); each slice's top a plane the contact reads (`DECK_PLANE`); the scene no longer prepares a missing cell itself — it names it (`stats().streetMissing`) and is made again when the pool hands it; a cell prepared without its building cell (`CellStreetFlag.Built` absent, generation 0, no lamp) read as missing and prepared again. The roads' surface material (`road-surface.ts`: data, then class and place), their dashes continuous along their road, their bends rounded, their lines ending at a junction by its arms' roles (`street-detail-prep.ts armRoles`). **25 Nov 2026 — street cells' format 6 (`kerr-street-v6`, KSC6)**: a bridge's points carry its deck's surveyed height over the sea (the BD TOPO's Z, read from the Géoplateforme's WFS — `bdtopo.ts bdtopoDecksUrl`: its vector tiles are 2D) and its clearance two bytes; abroad a clearance by the water crossed (`street-cells.ts ruleClearance`); a section cut by two cells or two tiles chained whole (`chainBridges`' overlap/gap splice, `bridge-ports.ts spliceOpenHalves`), the pieces that meet joined in height (`joinDeckPieces`); the deck's profile follows its survey (`bridge-surface-service.ts measured`), the far layer's too (`street-far.ts farBridges`). |
| `furnitureOn` | boolean (read/write; default **true** — the page's hash `furniture=0`: off from the start) | PLAN-J8 J8-VB VB7: the junctions' furniture of the street cells (kerr-street-v3, the approaches' inferred data, read by the scene's worker from the street cache with the places) within `FURNITURE_REACH_M` (900 m), the nearest `FURNITURE_MAX` (4 000): stop and yield lines and zebra crossings painted over the road (surface segments of kind 5 — trace.wgsl scenerySurface), signals (a pole and a dark head, its lit lens on a 60 s cycle — `SIGNAL_BIT`) and guardrails (in pieces of 20 m on the ground) as solids. `earthScenery.stats().furniture`. Not measured (speed mode). **B2 (24 Nov 2026, new cells only)**: the lines by the junction's arms' roles — a yield line on an arm below the through road (a stop line where that road is a trunk or above), in a town or not; none between equal arms; crossings and signals in the towns alone —; a bridge's guardrails (`FurnitureFlag.OnBridge`) on its deck by place, a beam following its slope (review A4). |
| `barriersOn` | boolean (read/write; default **true** — the page's hash `barriers=0`: off from the start) | PLAN-CLOTURES-PISCINES-AAA (19 Dec 2026), a lever — the A/B's: the walls, fences, hedges, retaining and town walls and the swimming pools of Overture's base theme (`barriers.ts`: OSM's `barrier=*` with their `height`, `material`, `fence_type`; `swimming_pool` not indoor) within 900 m × the detail's reach (1 300 m in the high mode) of the near scene's centre, on its ground: walls as prisms in their material, see-through fences drawn by pattern (posts, rails, bars, boards, wire mesh) and out of the shadow map, pools as turquoise water with their coping. CP5: the gates (OSM's `barrier=gate` and kin on their line) cut as openings with their pillars and leaf; the walls solid to the walker and the drone (`earthScenery.contact.walls`, `at`, `solidsNear`, `collisionLines`); a third of the pools lit at night. Changed: the scene made again. `earthScenery.stats().barriers`, `pools`, `detailTriangles`, `barrierReachM`, `gates`, `barrierSolids`. |
| `barriersPlausibleOn` | boolean (read/write; default **true** — the page's hash `barriers=osm`: off from the start) | PLAN-CLOTURES-PISCINES-AAA CP6 (19 Dec 2026), a lever — the A/B's: over France, the walls, fences and hedges made plausible from the cadastre's built plots (Etalab's vector tiles of the PCI, z 16, `plausible-barriers.ts`) within 500 m of the near scene's centre — a plot of 120–6 000 m² holding a building, its boundaries but those along a building's wall or where OSM maps a barrier, its kind by the region's habits (the south's rendered walls, the west's hedges) and the plot's seed. Credited on screen (« © DGFiP — cadastre (Etalab) ») while drawn. Changed: the scene made again. `earthScenery.stats().plausibleBarriers`, `cadastreTiles`. |
| `parkedCarsOn` | boolean (read/write; default **true** — the page's hash `parkedCars=0`: off from the start) | PLAN-J8 J8-VB VB4: the parked cars — the street cells' places (kerr-street-v3, the approaches' VB4 data, read by the scene's worker from the street cache: the far lamps' pool and the zones fill it) within `PARKED_REACH_M` (900 m) of the near scene's centre, the nearest `PARKED_MAX` (2 500): each a car at rest on its place (car-shapes.ts, no bus — `parkedKind` —, its lamps dark; on the left of its street facing the other way), on the ground already in. Changed: the scene made again. `earthScenery.stats().parkedCars`. Not measured (speed mode). |
| `surveyedBridgesOn` | boolean (read/write; default **true** — the page's hash `surveyedBridges=0`: off from the start) | (3 Dec 2026, a lever — the A/B's) the famous bridges a public survey publishes drawn from its own mesh in place of the catalogue's parametric parts: the Luxembourg viaducts (Pont Adolphe, Passerelle, Pont Rouge — and since LU-V, 3 Dec 2026, the survey's 48 other structures: dams, motorways, the Grund's bridges, footbridges, `bridge-survey-lux.ts`, each fetched within its own `reachM`) from the ACT's LOD3 bridges (2019, CC0 — `scripts/build-lux-bridges.ts` → `assets/lux/bridges/lux-bridges-<hash>.bin`, `notable-mesh.ts` KNM1), the page handing the asset's URL to the scene's worker (`SceneryRequest.notableMeshes`), fetched once when one of them is within `NOTABLE_REACH_M`; the drivable deck stays the catalogue's. Changed: the scene made again. A failed fetch draws the parametric parts (said in the worker's errors). |
| `forestCellsOn` | boolean (read/write; default **true** since 17 Nov 2026 — J8-A green on kerr-mini with it; the page's hash `forestCells=0`: off from the start) | PLAN-J8 J8-8b lot (2): the near scene's forest assembled from its prepared cells (kerr-forest-v1 — `forest-assembly.ts` `preparedForest`; `__bh.sys.forests`) instead of decided case by case: the scene's worker reads the z 15 cells under its forest frame from the forest cache (its keys read once a scene; any generation, the newest, the canopy's first — a cell made without the canopy left to a scene that has the IGN's: its town's trees are the canopy's), takes each owned case's word (class, canopy — the draw, the cover and the data's exclusions applied at the cell's preparation) and decides only what hangs on the scene (its live exclusions `sceneryExcluded`, the ground, the slope, the kind, the height, the foot); a case no cell covers is decided as before — the trees the same either way (`tests/forest-assembly.test.ts`: 34 870 trees, byte for byte, a cell missing too). With `forestPoolOn` (default **false**) the forest pool is also asked for the cells within `FOREST_NEAR_M` (7 km) of the eye (every 2 s or 200 m — `forestWants`): its cells, made outside a zone, have no canopy (left out in France online) and its two workers compete with the scene's — off, an offline zone's cells alone serve. Changed: the scene made again. `earthScenery.stats().forestPrepared`: `{ cells, missing, noCanopy, cases, bdtopoSkipped }` of the last scene (null: not asked). Lot (3): the cells read at the scene's start, beside its data; with `nearCellsOn` and every cell under the frame there and usable (none missing, none without the canopy the scene has), the BD TOPO's tiles are not fetched nor decoded (`bdtopoSkipped`; OSM's within its box left to the cells as before) — not measured (speed mode). Probe (M1 Max, Notre-Dame, 17 Nov, before the canopy rule): the forest's phase 13.5 → 3.0 s with 185 of 272 cells, but the trees 668 796 → 330 252 (the pool's cells without the canopy) — the rule added since, **not measured after it** (speed mode: the milestone's e2e). Lot 3 (to come): `growForest`'s own decision and the BD TOPO decode for the trees retired from the scene. |
| `farBudgetMiB` | number [MiB] (read/write; default 72 — Sam's decision of 16 Nov 2026, « ok 72 »: all Paris resident) | PLAN-J8 J8-A (the far layer): its GPU pool's budget — set, the layer made again (its cells asked again, from the preparation pool's cache); ~96 the measure 2 of Sam's decision (16 Nov 2026: all Paris resident, once) |
| `farMaterials` | boolean (read/write; default true — off from ~17:45 to ~18:28 UTC on 16 Nov 2026 for white squares at night, found to be a transient after a jump to night, the generic look's too: PROBLEMES) | PLAN-J8 J8-A (the far layer): each far building drawn with its own materials — its roof's and walls' from its record (building-cells.ts bytes 28–30, packed in the visibility's g by `farMat`, negative — the far envelope's mark, the mesh's code kept whole: `terrainRasterFar`, `terrainRasterFarMat`), coloured as the near records are (`roofs.ts` roofColour / wallColour, the region's defaults: trace.wgsl `farRoofAlbedo`, `farWallAlbedo`), the roof's light brought to the orthophoto's as the near mesh's (0.6–1.5); false: generic, a near building's without a leaf (the orthophoto desaturated, stone walls) — a lever to compare (Sam, 16 Nov 2026: far roofs greyer and lighter than the near ones) |
| `renderer.skyTable()` | Promise<Float32Array> | the clear sky's harmonics as the tracer reads them (`TABLE_SKY`, the sky ambient pass): its first vec4s the frame (up, east, north, the heights 0/2/5/10 km), then 9 rgb coefficients a height — a level ground's light is band 0 × 0.282095π + band 1's up term × 0.488603 × 2.094; `tests/e2e/twilight-sky.e2e.test.ts`. |
| `renderer.aerosolOverride` / `aerosolSource` / `tlutAerosols` / `tlutWanted` / `msLutOn` / `tlutOn` | number \| null / string / number / number / boolean / boolean | (Q5) the air's tables: the day's aerosols forced (an optical depth at 550 nm; null: the real weather's, CAMS through Open-Meteo, else an ordinary day's 0.028), their source (`"cams"` or `"ordinary"`), the aerosols the tables in the tracer's table are for and those being built (over an ordinary day's), the multiple scattering's table and the transmittance's used (false: their stand-ins — a measure's A/B). *Used in:* `air-aerosols`, `air-ms`, `air-tlut`. |
| `renderer.weatherGridOn` / `weatherGridEnabled` | boolean / boolean | (Q5 C5) the real weather's model on a grid about the camera in use (the layers' cover read at each point) and its switch (false: the camera's cover carried round it — a measure's A/B). *Used in:* `weather-grid`. |
| `renderer.dayCloudsOf` / `dayCloudsMixOn` | object \| null / boolean | (PLAN-CIEL C2, Q5 C5) the day's clouds in the night cube: `{ date, layer, next, key }` — the game's day's mosaic, the next one mixed in by each region's pass time (null: not out yet), the mix's key (the half hour) — and the mix's switch (false: the first day's alone — an A/B). *Used in:* `day-clouds-mix`, `metar`. |
| `renderer.cloudAmortize` / `cloudAmortizedNow` | boolean \| "still" / boolean | (Q5 VIPER C2) the clouds' march amortised — a texel in four of the half image a frame, a 2 × 2 checker turning, the others rebuilt from the history — and whether it is this frame (the history held); "still": only while the image moves under half a pixel a frame; "moving": only while it moves more. Off by default (the still image 2–4 dB under its reference). *Used in:* `cloud-amortize`, `ghost`. |
| `renderer.cloudAmortizeWeight` / `cloudSamples` / `frameMotionPx` | number / number / number (read-only) | (Q5 VIPER C2) an amortised march's weight in the clouds' history (0.2), the samples a weather layer while amortised (16), the image's motion last frame [px] (the turn and the nearest ground's parallax). *Used in:* `ghost`, `cloud-amortize`. |
| `renderer.cloudVolumeFade` | boolean | (Q5 C10) the map's clouds' volume faded into the flat layer from 25 to 35 km up (false: the old step at 30 km — an A/B). Default true. *Used in:* `cloud-volume-fade`. |
| `renderer.cloudLightVolumeOn` | boolean | (Q5) the clouds' light volume about the camera (±48 km, 64 × 64 × 24; trace.wgsl `cloudLightVolume`, `clvTau`): the cloud pass's samples read the sunlight's optical depth past their first 180 m from it rather than marching it (false: the march — an A/B). Default true. *Used in:* `cloud-light-volume`. |
| `renderer.cloudDiagonalNow` | boolean | Read-only diagnostic for the two-phase cloud march on the current view. *Used in:* `cloud-forms`. |
| `renderer.csmEvery` | number | (Q5 P8) the clouds' shadow map's rows refreshed one in csmEvery a frame, in turn — all of them when its frame moves (20 km jump or solar rotation beyond the profile limit, 0.02° to 0.075°); 1: every row every frame (setting it makes the map's pipeline again). Default 8, capped at 4 in Ultra and Cinematic. Ordinary flight scrolls the map and refreshes entering strips immediately. A wind shift over 12 m in one frame also invalidates the cache. *Used in:* `cloud-shadow-amortise`. |
| `renderer.clvEvery` | number | (Q5 P8) the clouds' light volume's bands of 8 rows refreshed one in clvEvery a frame, in turn — all of them when its frame moves (its centre, the Sun by 0.02°, its heights by 30 m: a row after its data holds the frame it was made in); 1: every row every frame (the pipeline made again). Default 4. *Used in:* `cloud-light-volume`. |
| `renderer.mirageProfile` / `mirageNow` | "off" \| "standard" \| "warmSea" \| "inversion" / string (read-only) | (R6a-ciel) the forced profile of the air near the sea the mirages come from — illustrative, never an observation (system/mirage.ts) —, and the tables published for it (`kind@eyeHeight`, "" none): traced in `mirage-worker.js`, asked again when the eye moves by 2 m or a tenth of its height. Default "off" — the player's setting `settings.mirage` (Sky › The Earth › Mirages; TARS by set_settings) is used when this is "off". Drawn by the tracer (trace.wgsl `mirageTrue`, `airBend`). *Used in:* `mirage-tables`, `mirage-sun`. |
| `renderer.mirageOneColour` | boolean | (R6a-ciel, an A/B) the mirage's band read with the green's direction alone for every colour, the plain air's dispersion (Edlén's ratios) instead of each colour's own table (trace.wgsl `REFR_DR`/`REFR_DB`; the table's head 2). Default false. *Used in:* `mirage-sun` (`MS_AB`). |
| `renderer.mirageGuess` | object \| null (read-only) | (R6b) with `settings.mirage` "weather" and the real weather: the mirage it makes plausible here (system/refraction-weather.ts `mirageFromWeather`: `kind` warmSea/inversion/standard, `strength` 0–1, `confidence`, `why`) — the tables made for that profile at that strength; TARS's `get_weather.mirage`. |
| `renderer.liftOn` / `liftNow` | boolean / string (read-only) | (R4, contract C0-3) the ground, the scenery and the craft afar drawn lifted by the air (system/refraction-lift.ts: Λ by distance and height, in the tables' worker; trace.wgsl `refrLiftM`, `rasterPoint`; terrain-raster `terrainVs`; scenery-raster `view`; ship.wgsl `project`) and the eye's height its table was made for ("" none). Default true since Sam's decision 42 (5 Nov 2026; ~+1 ms on an M1). *Used in:* `refraction-lift`. |
| `renderer.prefrOn` / `prefrNow` | boolean / string (read-only) | (R5) the near body's own air bending its limb seen from orbit — Venus's CO₂, Titan's N₂ (system/refraction-planets.ts: Abel's integral on reference profiles; trace.wgsl `planetBend`) — with the refraction setting; its table's body ("" none). Default true. *Used in:* `venus-aureole`. |
| `renderer.skyAirN` | number | the sky ambient's air samples a ray (0: the kernels' default, 32); a measure's — set it, then `skyPipe = null` and `skyWanted = false` to compile it again. |
| `renderer.hdLoadingName` | MapName \| null (read-only) | the world whose finer maps are loading (the data meter's `Maps` segment), null none. The data meter itself: `[data-testid="data-meter"]` (`data-state` `idle` / `loading` / `failed`, one span per source with `data-kind` `relief`, `photos`, `tiles`, `scenery`, `maps`, `horizons`, `failed`), shown with `settings.showLoading` (Settings › Render › Show the data's loading; default on), hidden under `hide-ui`; `tests/e2e/data-meter.e2e.test.ts`. |
| `earthScenery.contact` | SceneryContact \| null | the CPU's copy of the scenery the GPU draws (src/system/scenery-contact.ts; null until a reply is in, or with the scenery off): `reply` (`lat`, `lon`, `bounds` — west, south, east, north —, `rgbPixels`), the packed buffer as `f` (Float32Array) and `u` (Uint32Array; the WorldCover raster's 512 × 512 pixels from `f[2] * 4`, class << 24 \| satellite sRGB), `forest`, `bytes`; `local(q)` (a world point in metres → the cache's east/north/up metres), `cover(q)`, `vegetation(q)` (`{ cover, rgb }`: 0 where nothing grows — a road, a building, water), `grass(q)`, `excluded(q)`, `at(q, radius, height, step)` (the walker's capsule: blocked, highest support), `collisionLines(q, range)` (the pink colliders). The walker collides against it; the e2e tests search its raster for a class (grass-aaa, scenery-hitboxes). |
| `streamingState` | `{ leadM, lookAheadSeconds, gazeM }` | how far ahead of the ship, along its horizontal velocity, the Earth's tiles are asked for [m]: up to `lookAheadSeconds` (6 s) of flight and at most 650 m, 0 on foot, below 5 m/s or away from the Earth (src/system/streaming-focus.ts); `gazeM`: how far towards where the view looks the finest relief windows and the scenery's box are led (`gazeLead`: where the gaze meets the ground, at most 6 km — 12 and 20 km with `settings.detailReach` far and veryFar). Also in `game.perf().streaming`. |
| `gazeStreaming` | boolean | the detail led where the view looks (default true; a switch for comparisons) |
| `earthTiles.reliefOn` | boolean | the IGN's relief over France (I2, `settings.earthIgnRelief`): the levels z 11 … 14 take their heights from RGE ALTI, and three finer ones (z 15 … 17, `finest` then up to 17) from the IGN alone — LiDAR HD from z 16; switching it takes every tile again — the tiles drawn stay the ground (the contacts, `sys.groundAt`) until each is in from the new source: never the global map's meanwhile (`tests/e2e/relief-toggle-flight.e2e.test.ts`, a jet low in the Chamonix valley). A height's source is its float's last bit (`isFine` in `earth-tiles.ts`): `heightAt(q, foot).res` is 1 m-floored for the IGN's, 25 m for the global data's. The e2e: `tests/e2e/ign-relief.e2e.test.ts`. |
| `earthTiles.waterTiles` | `{ with, without }` (read-only) | PLAN-J8 J8-E: the street tiles (z 12–14) put with their inland water (`water-mask.ts`, in their layer's g — `tileWaterAt`) and without (no vector tile, none in it) — a measure |
| `earthTiles.hlodOn` | boolean | the far levels' overground over France (I6, `settings.earthIgnSilhouettes`, default true): on z 11 … 13 (`HLOD_Z1`) the IGN's surface less its ground (LiDAR HD MNS, RGE ALTI's MNS in its gaps; each texel the highest of its 2 × 2 samples below z 13 — `addOverground`/`overground` in `earth-tiles.ts`), drawn by the tracer and the raster's rings — over the survey's own ground alone, measured from the sea's surface where that ground is under it (T7: the surface model over the sea is noise; `surveyOnly`); a far tile's array holds its bare ground then its overground (`drawnHeight`): the CPU — contacts, the Auto-GCAS's terrain, `sys.groundAt` — keeps the bare ground; `earthTiles.heightAt(q, foot, true)` reads the drawn one. Switching it takes every tile again. The e2e: `tests/e2e/hlod.e2e.test.ts`. |
| `waterIn` | boolean | T7: the sea's water map in the tracer's table (`TABLE_WATER`, `system/water-kd.ts`: ESA OC-CCI's Kd490, 2020–2021 at 1/12°), loaded once with the Earth's maps; the water's clarity and colour by region near the camera (`trace.wgsl seaKd490`, `seaWaterOf`). False: the clear water everywhere, as before. The e2e: `tests/e2e/coast-survey.e2e.test.ts` logs it. |
| `earthTiles.nationalAt` | string \| null | the national source under the camera (I7, `src/system/national.ts`): `"swisstopo"` over Switzerland and Liechtenstein, `"lux"` over Luxembourg (PLAN-LUXEMBOURG-AAA), `"ign"` in the IGN's box elsewhere, `"usa"` over the contiguous USA, `"mapterhorn"` over Mapterhorn's relief boxes, null beyond — each tile takes its centre's (`tileSource`); its credit on screen (`[data-testid="swiss-credit"]`, `[data-testid="lux-credit"]`, `[data-testid="ortho-credit"]`, …) while national tiles are drawn. The e2e: `tests/e2e/swisstopo.e2e.test.ts`. |
| `earthTiles.orthoFinest` | number (read-only) | the IGN's orthophotos over France (I1, `settings.earthOrtho`): the finest of their levels drawn, z 15 … 18 (0: none — off, abroad, high up). `orthoPending`: their windows' tiles not yet in (beside `pending`, the relief's); `orthoLoaded`: those loaded; `orthoOn`: as the setting has it. Over France the relief's levels z 9 … 14 take the IGN's imagery too (EOX's where it has none); switching the setting takes every tile's imagery again. Since T9a–T9b (contract C0-4) the imagery lives in filtered textures: `earthTiles.orthoTexture` (rgba8 with an sRGB view, 1024² × 13 layers — the orthophotos' 4, then the relief levels z 6 … 14 whose window is 1024² —, a window the whole layer, wrapped; 5 mips made by tile, alpha the coverage; 73 MB) and `earthTiles.imagery2k` (2048² × 4: z 11 … 14 at the farther reaches, 89 MB; a 1 × 1 stand-in at the normal one), read by the tracer through a trilinear, 16× anisotropic sampler (`orthoAt`, `orthoGrad`, `tileImgAt`, `tileImgGrad`); since T9c the night's lights (GIBS, z 6 … 8) in three more layers of the 1024² texture (alpha the lights) and the relief's texture its heights alone (`r32uint`, `earthTiles.filtered`; `rg32uint` with the packed imagery where the device lacks the 31 textures). The e2e: `tests/e2e/ortho.e2e.test.ts`, `tests/e2e/ortho-filter.e2e.test.ts` (an A/B of the filtering). |
| `departure` / `departureReady()` | object \| null / boolean \| null | CM3 ([PLAN-CHARGEMENT-MONDE.md](PLAN-CHARGEMENT-MONDE.md) §8): where a launch or a voyage will start before the craft is there — `{ body: "earth", c, altKm }` (on the Earth's axes over its radius, as `shipFocus`; `altKm` over the WGS84 figure for both — `shipFocus`'s was `|q| − radius` until 14 Nov 2026, −12 km at Paris's ground) — set each frame by main.ts from the title's free flight airfield or walk place (while the title or the entry's veil is up) and from the voyage G's goal low over the Earth (while it goes): read as the ship's focus when there is none — the Earth's `high` maps and the relief's windows round it. `departureReady()`: the Earth's maps in and each relief level z ≤ 10 drawn round the craft (`earthTiles.coarseReady(10)`); null when no craft or departure is low over the Earth. The e2e: `tests/e2e/title-departure.e2e.test.ts` |
| `earthTiles.standIns` / `.failed` / `.failing` | number (read-only) | CM1 ([PLAN-CHARGEMENT-MONDE.md](PLAN-CHARGEMENT-MONDE.md)): the windows' relief tiles drawn from their parent's heights now — the nearest coarser tile in (drawn or kept), its square enlarged, up to 7 levels up — because their own load failed; counted on a level a window wants only (5 Dec 2026: the camera gone from the Earth — on the Moon —, those kept for its return count 0; one Earth tile failed at the Golden Gate had held every frame of a Studio film on the Moon 30 s, `studio-free-camera`); asked again after 2, 4, 8, 16 then every 30 s while the window wants them, at once when the page sees the network back (`online`), their failures forgotten on a success. Never the global map's 4.9 km heights as a level's any more (ST-03: they hid the real coarser levels and were the contacts' ground, for good); with no coarser tile in, none: the coarser levels draw there. A stand-in's national heights (IGN, swisstopo) are asked all the same, its heights filling their gaps (ST-04). `failed`: the tiles that failed at least once since the start (cumulative: a time-out retried and in a moment later counts). `failing` (24 Nov 2026): the tiles failing now — still wanted by a window, refused `FAIL_SHOWN` (3) times in a row, ~6 s of retries —, out of it as soon as one comes in; the data meter's « Relief N failed » shows it while it lasts (it showed `failed`'s growth, transient failures included). The e2e: `tests/e2e/tile-arrival.e2e.test.ts` (`TA_CUT_S`), unit `tests/earth-tiles-cm1.test.ts` |
| `earthTiles.arrivals` | `ArrivalLog` (`src/system/tile-arrivals.ts`) | CM0 ([PLAN-CHARGEMENT-MONDE.md](PLAN-CHARGEMENT-MONDE.md)): each tile's arrival timed (`performance.now()` ms) — `req` its load asked (a retry keeps the first), `got` its data in (Terrarium: fetched and decoded; an orthophoto: decoded), `put` first written to the GPU, `img` its imagery (levels ≤ 14), `nat` its national heights written (`natSrc`: `ign`, `swisstopo`, …), `drawn` first inside its level's drawn rectangle; `fails`, `ahead` (the halo's loads, into memory). `stats(ahead = false)` → by source (`terrarium`, `nat:<id>`, `ortho:<id>`): `{ tiles, drawn, failed, fails, standIns, got, put, img, nat, drawnAfter }`, each delay `{ n, p50, p95, max }` from the request [ms]; `list()` the rows (4 096 kept, the oldest dropped); `reset()`. The e2e: `tests/e2e/tile-arrival.e2e.test.ts` |
| `earthTiles.cpu` | object (read-only) | the tiles' work on the page's thread (T8, `TILE_CPU`): `decode`, `colour`, `put` — each `{ ms, max, n }` (total, longest piece [ms], count) — and `worker` (the decode worker's own time, off the page: `tile-decode-worker.js`, T8a). Resettable (set the fields to 0). The e2e: `tests/e2e/tile-cpu.e2e.test.ts` |
| `earthTiles.pubProbe` / `.pubLog` / `.pubStats(since?)` / `.pubFrame()` | boolean (default false) / array / function / function | PLAN-J2 J2-0, the tiles' publication counted per image: with `pubProbe` on, what the arrivals write to the GPU between two images — `bytes` (`writeTexture`: heights, imagery, lights, orthophotos), `writes`, `tiles` (relief pages written), `orthos` (orthophoto pages written), `submits` (the queue submissions of the mips: since J2-1 one an image at most — before, one a tile and a layer), `mipPasses` (since J2-1 one a texture, a mip and a layer), `putMs` (the page's time in the arrivals' `put`/`putOrtho` and in the image's publication, mips included), `mipMs` (the mips' encoding and submission alone), `pubMs` (J2-1: the image's publication, `publish`), `waiting` (J2-1: the pages still queued after it), `keepMs` (J2-2: the memory's cache trimmed — `CACHE_SLACK` tiles past its size, the farthest dropped in one pass), `reqMs` (J2-2: the loads looked for, `request` — the memory's tiles it puts counted in `putMs` too —, the halo included), `haloMs` (J2-2: the halo's part — its rings' candidates, four times a second at most, since the J2 peaks' lot looked over in slices), and since that lot (FICHE-J2-pointes) `reqScanMs` (the windows' tiles looked over and sorted), `reqLoadMs` (the windows' loads started), `reqOrthoMs` (the orthophotos' part), `reqMaxMs` (the longest single `request` of the image), `reqCalls`, `loads` (every load started: anchors, windows, orthophotos, halo), `refused` (starts held for the image's budget — `earthTiles.frame`), `haloLooks`/`haloLoads` (the halo's slices and its loads) [ms, CPU; their GPU time is not measured]; the renderer closes each image's counts (`pubFrame()`, before its submission) into `pubLog` (`{t, …}`, 4 096 kept). `pubStats(since)` (performance.now() ms): `images`, `withWrites`, `over2ms` (images over 2 ms of the page's time — J2-1's bound), `maxSubmits`, `per.<count>` `{p50, p95, max, total}`. Off: nothing counted or timed. *Used in:* `tests/e2e/j2-probes.e2e.test.ts` |
| `earthTiles.publish(budgetMs?)` / `.pages` | function → pages written / `PagePublisher` | PLAN-J2 J2-1 (`src/system/earth-pages.ts`): a tile in from the network is kept on the CPU and its page queued; the renderer calls `publish()` at each image's start (before anything of it is encoded): the queued pages written to the GPU nearest the camera first (in their level's tiles, the finer first in a ring) while the next page fits in `PUB_BUDGET_MS` (1.5 ms) of the page's thread — since the J2 peaks' lot its cost from its bytes (`pages.estOf(job)`, the running mean `pages.msPerMiB`; a page that does not fit passed over for a smaller one after it), the publication's tail (levels completed, mips) taken from that budget first; 2 ms once a page waited 750 ms; at least one —, every mip of every page in one submission, then their levels completed (a rectangle grows over a page only once published; it holds the camera's tile first). `pages.size` / `.bytes` / `.version` (bumped at each publication that wrote a page — `earthTiles.imagery` is now this) / `.oldest(now)`. `pending` and `orthoPending` count the queued pages too. `heightAt` reads the heights published (the ground drawn). Tests feeding tiles by hand: `tests/lib/published-tiles.ts`. *Used in:* `tests/earth-pages.test.ts` |
| `earthTiles.film` / `.filmUnbounded` | boolean / boolean (read/write; default **true**) | PLAN-RENDU-VIDEO-AAA RV8 (4 Dec 2026): `film` — set by the renderer each image as `renderer.film && filmUnbounded` — lifts the tiles' budgets of an image while a film is captured: every load started as it comes (`startOk`), every page published at once (`publish` with no budget) — a film keeps no cadence. `filmUnbounded` false keeps the game's budgets during a film: the measure's lever (e2e `studio-rv8` `RV8_TILES=bounded`: Luxembourg-ville's tiles' waits 97–112 s against 50–56 s, the film 156–173 s against 119–130 s, this M1 Max) |
| `earthTiles.frame` / `.haloSliceMs` | `FrameBudget` / number (default 0.5) | PLAN-J2, the main thread's peaks (`src/system/earth-pages.ts`, FICHE-J2-pointes): the tiles' budget of the page's thread an image, `TILE_FRAME_MS` (2 ms) — opened at each image's end (`pubFrame()`: the interval the next image waits through), at `publish()` when none ended since (a converged image returns before its end), or after `TILE_FRAME_IDLE_MS` (100 ms) without either; the publication takes what is left —, spent by the publication, the loads' starts (in their order: the flown craft's ground, the windows' — the camera's tile first —, the orthophotos', the halo's) and the halo's look. A start goes while its high cost (`frame.estHi`: the second dearest of the last `TILE_START_WINDOW` (8) starts, never under the running mean `frame.est`) fits in what is left less `TILE_START_MARGIN_MS` (0.3); one at least after `TILE_STARVE_IMAGES` (3) images without; the rest at the next image. `frame.spent` / `.startSpent` / `.image` / `.refusedAll`; `frame.limit = Infinity`: unbounded (the tests reading what one request does — `tests/lib/published-tiles.ts`, with `haloSliceMs = Infinity`). `request()`'s own time (the windows looked over, the memory's tiles put) is spent from the budget too, and a `request()` with no room left for a start skips its look (a refusal counted, `refused`). An arrival asks for the loads again at most once an image (the frame's `update` asks each image; a timer when none comes). *Used in:* `tests/earth-pages.test.ts` |
| `earthTiles.coverAt({ lat, lon }?)` | function → `{ camZ, atZ, finest, wantZ, holes, atHoles, levels }` | PLAN-J2 J2-1 step A: what covers the ground under the camera (and under the point given — the craft's, geodetic degrees): per level wanted `{ z, cam, at, tiles, span, camIn }` (its published rectangle holds the camera's tile / the point's; the tiles published; the camera's tile in its window), `camZ`/`atZ` the finest level holding that tile, `finest` the finest published anywhere, `wantZ` the finest wanted, `holes`/`atHoles` the levels published without that tile. A read. *Used in:* `tests/e2e/j2-page-camera.e2e.test.ts`, `tests/earth-pages.test.ts` |
| `earthTiles.groundAt(q, foot)` / `.setAnchors(list)` / `.contactAt(lat, lon)` / `.contactLevel(lat, lon)` / `.contactStats` | function → `TileSample` / function / function → `{ h, rem, z, src, drawnH, drawnZ, drawnW, contactZ, anchors, tiles, held, loads, fromAnchor }` / function → z / object | PLAN-J2 J2-2 — **the contact ground belongs to the world, not to the camera** (strategy §19.4). `groundAt(q, foot)` is what `sys.groundAt`, `sys.heightOverGround`, the gear, the autopilots and the Auto-GCAS stand on (`renderer` → `earthHeightSampler`): the drawn ground (`heightAt`, the CPU's = the GPU's) wherever it holds the contact level there in full, else — near a craft held — that level's own heights. `setAnchors([{ c, agl, id? }])` (the renderer, each live image: the flown craft on the Earth — id `"ship"` — and, since Sam's decision of 12 Nov 2026, **the craft the free camera follows** — id `"subject"`: `renderer.subjectFocus`, set by main.ts while the spectator's target is a craft other than the flown one and its view is about it (chase, cockpit, tower, around); `renderer.anchorSubject` (default true; false: the flown craft's alone, the e2e's comparison) —; `c` on the Earth's axes [equatorial radii], `agl` [m]; each craft led along its own motion, by its id, a jump teaching none) holds, for a craft under `ANCHOR_AGL_M` (1 500 m), the contact level's tiles within `ANCHOR_MARGIN` (1/16 tile: 15 m at z 17) of it and of its path to where it will be in `ANCHOR_LEAD_S` (3 s, ≤ 1.5 tile): taken from a window's slot or the memory (the same arrays, no copy), kept as they arrive (`put`, `keep`, `refine`), loaded when no window wants them (into memory; up to `ANCHOR_LOADS` past the windows' load limit; their national heights first in the IGN's queue; `clear()` keeps them). `contactLevel` — the IGN's z 17 in the national sources' boxes with their relief on (an offline zone's own at most), z 14 elsewhere: never the camera's nor the graphics'. `contactAt(lat, lon)` (a read): the tiles' height there above the sea (before the detail, the runways' grading and the geoid), its level `z`, `src` `"drawn"` or `"anchor"`, the drawn ground's own height/level/weight, the counts. `heightAt` returns `z`/`zw` too (the finest level drawing there, its weight). *Used in:* `tests/earth-contact.test.ts`, `tests/e2e/j2-contact-camera.e2e.test.ts` |
| `earthTiles.leakProbe([r, g, b] \| null)` / `.leakProbing` | function → `{slots, levels}` / boolean | PLAN-J2 J2-0, the leak probe (a diagnostic, never in play): holds the windows as they are (no window moved, no tile asked; an arrival dropped, asked again once let go), keeps each imagery window (relief levels z ≤ 14, orthophotos z 15–18) published over its valid rectangle less one tile on an axis it spans whole — the one farther from the camera's tile (`probePublished`: the wrap's sentinel column; the windows are led ahead, the camera's own row kept), and fills every slot outside it with the sentinel colour (8-bit sRGB, alpha 1, its mips made from it). A pixel showing the sentinel read past a published edge: the filtered footprint (mip × anisotropy 16) reached the other side before the edge's fade (2–48 texels). Called again with another colour: the same slots repainted (an A/B: magenta − green is the leak, `tests/e2e/lib/j2-probes.ts` `leakCompareJs`). `null`: let go — the slots' tiles asked again. While held, a level's ground beyond its shrunk rectangle is the next coarser one's (the CPU's as the GPU's). *Used in:* `tests/e2e/j2-probes.e2e.test.ts` (J2-4, 13 Nov: called again with the positive control on, the new colour repaints the published slots too — a whole change of every page, `trail`'s controlled arrival; before, they kept the first control colour) |
| `invalidationsBy` | Record<string, number> | PLAN-J2 J2-4, step A: the global invalidations (`invalidations`) by cause — `scene` (the frame's scene changed: the camera, a setting, `__bh.touch()`), `tiles`, `tilesResize`, `moon`, `moonSwitch`, `surface`, `surfaceContent`, `scenery`, `sceneryContent`, `imagery`; `other` every other caller. *Used in:* `tests/e2e/j2-probes.e2e.test.ts` (`J2_PHASES=trail`) |
| `earthTiles.bc7Study(maxLayers = 8)` | async function → `{feature, layers: [{layer, kind, encodeMs, psnrByMip, rgbaBytes, bc7Bytes}], textureRgbaBytes}` | PLAN-J2 J2-C, the study (a diagnostic, never in play): the 1024² imagery texture's layers holding pages, each copied with its mips, compressed to BC7 by `bc-encode.ts`, timed, both read back through the hardware's decoding — the PSNR of each mip, the bytes before and after; `feature` false without `texture-compression-bc`. *Used in:* `tests/e2e/j2c-bc7.e2e.test.ts` |
| `earthTiles.kept` | number (read-only) | the relief's tiles held in memory past its windows (`settings.detailReach` far: 128 at most, veryFar: 256; normal: none) — those the windows left on their finest levels, and the next ring round them loaded ahead once the windows are whole (the finest 2 or 3 levels): drawn at once when the windows come to them. `earthTiles.loaded`, `pending`: the tiles loaded, the windows' tiles not yet in. `settings.detailReach` (`normal`, `far`, `veryFar`; Settings › The Earth › Detail distance): the windows 4 or 8 tiles a side (the texture 1024² × 12 layers or 2048² × 6 — the 4-tile levels by quadrants, T10 —, its heights alone since T9c: 48 or 96 MiB; the filtered imagery 89 MB, and 89 MB more at the farther reaches; `earthTiles.textureBytes` its bytes, `peakBytes` the most the textures alive together reached — the old one kept until the work with it is done; `tests/e2e/tile-memory.e2e.test.ts`), the scenery's box × 1, 1.5, 2 (its buffer 16, 36, 64 MiB, its raster 512, 768, 1024 px; `earthScenery.stats().reach`). |
| `costView` | number | the cost view, a debug view: each ray's work in the trace kernel as a heat map in place of the image, shown raw (neither exposed nor tone-mapped; no depth of field, no motion blur) — black none, blue, cyan, green, yellow, red, log scale. 0 off (the counters out of the kernel), 1 all of it (weighed: a height read the unit; red ≈ 2048), 2 … 13 one kind alone (red ≈ 512): 2 the ground's march steps (the Earth's, a world's), 3 its heights read (`earthH`, `relief`), 4 its shadows' steps, 5 the clouds' steps (the volume's, the weather's), 6 the air's (the auroras'), 7 the water's (the sea's surface search, the mirror's march), 8 the scenery's boxes visited, 9 the geodesic integrator's tries, 10 the noise's octaves, 11 the sky's stars looked at, 12 the bodies tested, 13 the main loop's steps; 14 and 15 the raw counts for `costStats()` (14 the ground's march steps, heights read, shadow steps; 15 the main loop's steps, the bodies tested, the integrator's tries). Its own kernel variant (a compile on first use). |
| `costStats()` | async → `{ share, mean, p50, p90, p99 }[]` \| null | under `costView` 14 or 15: its three counts read back from the image, each the share of the pixels where it is not nil and there its mean and percentiles (perf-suite `COST=14,15` prints them); null under any other view |
| `edmundsSkip` | number | Edmunds' raster layers left out, for their cost by A/B on the frame (PLAN-EDMUNDS-AAA E0, 21 Dec 2026): 1 the volumetric clouds, 2 the object shadow map and its ground shadows, 4 the props, 8 the near 3D trees, 16 the far billboards, 32 Brand's camp, 64 their depths not written into `sceneDepth` (E1's negative witness: each layer, the grass and the astronaut tested against the ground alone, as before 21 Dec 2026); `edmundsForest.stats` also counts its patches placed (`rebuilds`, `farRebuilds`) and their last placement's CPU time (`placeMs`, `farPlaceMs` — in the CPU worker since 28 Dec 2026, off the page's thread); `edmundsForest.preparing` is true while its pipelines are made or a patch is being placed. e2e `edmunds-cost`, `edmunds-depth` |
| `sceneDepthGrid(nx, ny)` | Promise<number[]> | (a diagnostic, PLAN-EDMUNDS-AAA E1) the live image's `sceneDepth` — the occlusion depth the raster layers, the astronaut and the grass test against, the layers' own depths merged into it — at the centres of an nx × ny grid, row by row from the top left, in metres (0 nothing there); [] without it. (`surfaceAt` reads the raster's own target where it runs, Edmunds included.) e2e `edmunds-depth` |
| `layerDepth` | LayerDepth (read) | one depth for the raster layers drawn after the occlusion depth (PLAN-EDMUNDS-AAA E1, 21 Dec 2026; `src/layer-depth.ts`): Edmunds' decors, forest and camp each write their distance into `sceneDepth` once drawn (the nearer kept). `ready` its pipelines made; `stats` `{ box, log, failed }` the merges encoded (meshbox, log depth) and failed preparations; `skip` set each frame from `edmundsSkip` 64. e2e `edmunds-depth` |
| `camBody` | `{ body, qM }` \| null | the camera's place on one of Gargantua's worlds, body-fixed [m], as the controller holds it (`camera.cameraBodyPos()`: the walker's, the craft's landed or low, the free camera's or tripod's ground place — `film.eye` on such a world holds it exactly): the ground patch is built from it. Without it, from the map's coordinates 2 026 M from the hole, the camera's place shook by ~20 cm a frame (measured 21 Dec 2026, e2e `edmunds-cost`) |
| `debugSkipShip` | boolean | the craft's raster passes left out (a switch for measuring their cost), and its last image read nowhere; `ship.debugSkip` (a Set) leaves out parts of them: `"shadow"`, `"pre"`, `"hull"`, `"glass"` (`"glass-sr"` the glass without the traced image's reflection, `"glass-flat"` a flat tint), `"plume"`, `"motion"` (the craft's motion pass, 25 Nov 2026), `"gis-cut"` (the GIS objects' cut pipelines: their cut-out and faded materials' depth, shadow and motion drawn whole — the e2e gis-alpha's witness, 5 Dec 2026), `"gis-anim"` (the GIS objects' animations: drawn at rest) and `"gis-anim-motion"` (their moving parts' own motion left out of the motion pass — the e2e gis-anim's witnesses, 6 Dec 2026) |
| `labelAsk`, `labelSeen` | object \| null, Map<string, boolean> (read) | (25 Nov 2026) the overlay's marks — the traffic's, the ships', the carriers' labels and lights — tested against the scene: `labelAsk` (`{ marks: [{ id, at, r }], fov, mPerM }`, written each frame by `ui/overlay.ts`: each anchor in the camera's axes from the eye [m] and its object's radius) read at five points over the object in the occlusion depth after the frame (a few 4-byte copies, every other frame, one read in flight); `labelSeen.get(id)` false where the scene holds something nearer than the object's front less its radius and 2 % of its distance — the overlay fades its label and lights out over 0.2 s. `tests/e2e/traffic-labels.e2e.test.ts` |
| `trafficRigShare` | number | (25 Nov 2026, default 0.06) the traffic's A320s drawn rigged — the game's A320, 106 000 triangles, its gear, flaps, spoilers, reversers moving — while their half-length covers at least this share of the image's half-height (drawn plain under four fifths of it once rigged: no swap back and forth); smaller, the plain airliner (its gear baked, its livery, 11 700 triangles). 0: rigged within the controller's reach as before (`camera.trafficRigMax`, 4 km) — a measuring lever |
| `taParallaxPx` | number | the camera's move that breaks the temporal history: the nearest ground's or scenery's shift on the image [px] (default 64 — the history kept in flight, reprojected by depth; 0.5 dropped it every frame of a low flight) |
| `cockpitMask` | boolean | the rays the flown craft's own opaque parts hide from the cockpit not traced (shaders/mask.wgsl; default true; a switch for comparisons) |
| `aerialTable` | boolean | the air before the near world's ground read from the aerial perspective's table (trace.wgsl aerial; default true where the device binds its two textures) |
| `aerialPreExposed` | boolean | the aerial table's light stored × the frame's pre-exposure (trace.wgsl apScale; default true; false: raw, as before the 18/10 audit — `perf-suite` AB=aerialraw) |
| `reliefCeiling` | boolean | the Earth's ground marches under the relief's ceiling round the camera, not 9 600 m (system/relief-ceiling.ts; default true) |
| `bodyList` | boolean | our universe's bodies a ray from the camera — and one from the wormhole mouth's region (`bodyListSizes`) — may meet listed for the kernel, not all looked at (default true) |
| `probeEveryMoving` | number | the craft's light probe traced every this many frames while what it sees moves (default 1) |
| `bodyListSizes` | object (read-only) | our bodies (`ours`), those the camera's list holds (`camera`) and the mouth's list (`mouth`: the bodies a ray from the mouth's region may meet) — −1: every body (the list off, or over 16) |
| `imageTurnPx` | number (read-only) | the camera's turn: its line of sight's over its last 8 frames [px a second] — `settings.motionDetail`'s measure in a turn (denser rays over 25 px/s for 200 ms, back under 18 after 300 ms) |
| `imageGroundPx` | number (read-only) | the seen ground's slide: the mean over fifteen of the view's directions — those below the horizon each to the ground (its height over it, flat), the camera's move across each over its distance; the sky nothing — [px a second]; `motionDetail` "low"'s measure (over 12 px/s, back under 9) |
| `kernelsSettled` | boolean (read-only) | the current kernel settled: its own variant compiled with its realtime cascade done (its probe's, its aerial table's pass), the surface and the scenery asked for in its key — a measure is this kernel's (`variantReady` alone let a tuned variant be measured without its aerial table or scenery) |
| `aerialWanted` | boolean (read-only) | the last live realtime frame would read the aerial table (the camera in a world's air), its pass's kernel compiled or not |
| `warpGrid` | boolean | the mountains' warp read from its grids round the camera (system/warp-grid.ts, trace.wgsl earthWarp; the crests within 3 cm near, 6 m at 78 km); false: worked out by each ray, as the physics does (a switch for comparisons; default true) |
| `terrainCacheStats` | object (read-only) | experimental height cache: `requested` (preparation eligible in the last realtime frame for `settings.earthTerrainCache` or the raster inspector), `tableBytes` (reserved even when off), `compiled`, `error`, `levelsReady`, `builds`, `invalidations`, `stagingBytes`, `uniformBytes`; T4: `bakesMoved`, `bakesDirty` (the bakes by level: a window moved, or newer tiles), `changesVisible`, `changesHidden` (the tiles' changes seen by the levels: in the ring a level draws — baked again once they calm, 150–500 ms —, or under its finer levels — baked again 10 s later at most); the tiles' change log is `earthTiles.changes` (`z`, its box in longitude and latitude, `seq`). T4b: `fades` (the bakes faded in over the heights drawn before them); `renderer.terrainSurfaceCache.fadeMs` (the fade's length, 250 ms; 0: none, a bake drawn at once); `await renderer.terrainCacheLevel(k)` reads a level back as the GPU holds it after the last frame — `share` (its previous bake's share on screen), `ready`, `current`, `previous` (the nodes' heights [m]) — `tests/e2e/terrain-fade.e2e.test.ts`. The inspector can prepare it while the tracer's lookup remains off. Counters describe preparation, not a measured speedup or a guarantee every ray used the cache. Default off; reference terrain for runways, walking, quality/offline, probes and relativistic kernels. See [P1a](progress/terrestrial-aaa/P1a.md). |
| `terrainRasterStats` | object (read-only) | `requested` (last camera frame eligible for the diagnostic); `primary` (the last camera frame shaded the patch's pixels one a pixel: `settings.earthPipeline` `"raster"`); once created: `compiled`, `error`, `active` (draw encoded in the last frame), `reason` (`off`, `waiting`, `compiling`, `cache-not-ready`, `pixel-budget`, `retiring-target`, `pilot`, `failed`), `encodedFrames`, last `level`, `triangles`, grid `columns`/`rows` (129…193), `meshBuilds` (topology rebuild count), `conforming` (the runway outlines are mesh edges; false = rectilinear fallback), `cutVertices`/`cutTriangles` (added by cutting cells along the outlines), `width`, `height`, `targetBytes`, `retiredBytes`, `indexBytes`, `vertexBytes`, `uniformBytes`. `settings.earthTerrainRasterView`: `off`/`depth`/`normals`/`difference`; `earthTerrainRasterLevel`: the patch's cache level, 0…7, default 0 (nodes 1.2 m apart; 1: 2.4 m, 2: 9.5 m … 7: 9.8 km), the coarser levels drawn round it as rings out to level 6 (`renderer.terrainRaster.ringsDrawn`; 2.4 km nodes); `earthTerrainRasterUse` (default false, experimental): the realtime kernel starts each camera ray's ground search from the patch's distance — verified by two full-relief reads, the march kept where it does not bracket the ground; needs 22 sampled textures per stage ([P1d](progress/terrestrial-aaa/P1d.md)); while on, `requested` stays true and the realtime view is held like the inspector's. `earthPipeline` (`"raster"` default, `"trace"` the classic — [PLAN-RENDU-RASTER-AAA](PLAN-RENDU-RASTER-AAA.md) étape 1): the patch drawn first, the trace leaving the pixels it covers, which the kernel `shade` (trace.wgsl) shades one a pixel through `earthNear` — the ground from the patch's distance, its air, clouds, sea and scenery —, the sky and what lies beyond the patch traced as before; GPU pass `earth shade (raster)`. One WGS84 patch; diagnostic depth, not authoritative scene depth. See [P1b](progress/terrestrial-aaa/P1b.md). The patch's mesh (cut along the runways on the CPU): `meshBuilds` (meshes put in), `meshAhead` (of them, made ahead in the worker `terrain-mesh-worker.js` for the window the cache moves to next — `terrainSurfaceCache.upcomingWindow(level)`, `upcomingTaken` / `upcomingMissed` —), `meshInFrame` (made in the frame: none ready), `meshWorkerMs` (the worker's last mesh); `tests/e2e/runway-mesh.e2e.test.ts`. |
| `terrainRasterInspecting` | boolean (read-only) | a terrain diagnostic (the inspector, the height cache, the hints without the raster pipeline) was requested in an eligible camera frame, even while compiling or blocked by its pixel budget; automatic block, scale and tier calibration are paused until it is disabled or leaves that domain — not for the raster pipeline itself, governed as the traced one |
| `rasterInView` | boolean (read-only) | the raster wanted and eligible for the last camera frame — the near Earth, a near body with relief (PLAN-RENDU-VIDEO-AAA RV3, 5 Dec 2026): such a frame's image is the raster's, which has no offline path; the Studio's converged frames leave it live |
| `rasterPrimaryNow` | boolean (read-only) | the last camera frame drew the near Earth by the raster pipeline (its patch's pixels shaded by `shadeLite` and `shadeWater`); false while its kernels compile (the trace takes them), off the Earth, walking, offline |
| `earthPipelineNow(s)` | method → `"raster" \| "trace"` | the near Earth's pipeline for settings `s`: `s.earthPipeline` (its fallback to the traced one, `rasterFellBack`/`rasterKept`, retired on Sam's decision (b), 15 Nov 2026) |
| `rasterRateCoarsest` | boolean (read-only) | the raster's automatic shading rate (`settings.earthRasterShading` `"auto"`) is at its coarsest, one pixel in sixteen — the governor's floor: only then the render scale lowered (the fallback to the traced pipeline retired, 15 Nov 2026) |
| `lightning` | Lightning | a storm's lightning about the camera (system/lightning.ts, N5): `strike(east, north, ground?, h?)` a flash now [m from the camera]; `distance(f)` a flash's from the camera [m], its height over the camera's (`eyeH`); `drain()` the flashes born since (main.ts: the thunder) |
| `cloudPassOn`, `cloudHistoryOn`, `cloudPassStats` | boolean, boolean, object (read-only) | the half-resolution cloud pass (trace.wgsl `clouds`, N1) and its own history (post.wgsl `cloudTemporal`) — switches for comparisons, default true; the Earth-raster profile's `main` is compiled without the clouds' march (`CLOUD_MARCH` 0), so `cloudPassOn = false` once compiled leaves its sky without clouds: set `tune = { CLOUD_MARCH: 1 }` with it; `cloudPassStats`: `{ drawn, history, supported, on }` this frame |
| `cloudShadowOn`, `skyAmbientOn`, `sunShadowOn`, `treeShadowOn` | boolean | the clouds' transmittance map from the Sun (N3), the physical sky light (N2b: `skyIrradiance`, carried to each point by its Sun's height and eclipse), the relief's shadow map, the trees' and buildings' shadow map — switches for comparisons, default true where the device binds them |
| `tsmDraws` | number (read-only) | (PLAN-J4 J4-5, 15 Nov 2026) the trees' shadow map's redraws since the page started — its centre snapped along the Sun as across it, drawn again only when it jumps 128 m (before, whenever the camera moved a metre along the Sun: every frame in flight, +2.8 ms GPU over the Maures, kerr-mini). ~~`tsmSnapAlong`~~ its A/B, **retired with the old path** (J4-R, 15 Nov 2026) |
| `sceneryQuickLead` | number | (PLAN-J6 J6-1, 15 Nov 2026) a fast flight's quick scenery scene (outside the current full square) centred at most this many of its radii ahead — 2.5 (1.2 before: it came behind a craft at 150 m/s, no buildings ahead on arriving over Toulon); a lever for comparisons |
| `seaFftSplitProfile` | boolean | (a measure, 15 Nov 2026) the sea's FFT profiled step by step — each its own pass in `prof`: `sea fft: modes and rows`, `: columns and assembly`, `: foam`, `: mips` —; false (default): one pass, `sea fft` |
| `walkRasterOn` | boolean | (PLAN-J5 J5-3, 15 Nov 2026 — a measure) the walker on the Earth drawn by the raster, its walking grid still sent (`P.walk[0].w` 2: trace.wgsl `rasterPrimary`); false (default): the traced pipeline while walking — but by the sea, where the near sea needs the raster (29 Dec 2026) —, as ever — its march meets the grid the feet stand on. On foot at Chamonix (kerr-mini): raster 67.3 ms (fixed scale 67.8), traced 54.8 (115.8) |
| ~~`waterHalfRate`~~ | — | (PLAN-J5 J5-5) the water at half rate — a pixel in two a frame, workgroups of 32 threads, each result written to the pixel beside it — **confirmed by Sam (15 Nov 2026) and made the only path** (trace.wgsl `WATER_HALF`, `WATER_WG_Y` constants): the lever and the old path retired (J5-R2). J0 −6.0 to −7.4 ms on kerr-mini |
| `cloudLightRuntimeOff` | boolean | (PLAN-J5 J5-1, 15 Nov 2026 — a measure) the clouds' sunward march off at run time, its code still compiled (trace.wgsl `FLAG_CLOUD_LIGHT_OFF`, the frame's flags' bit 256): against `renderer.tune = { TUNE_CLOUD_LIGHT: 0 }`, which compiles it out — its work against its presence (storm, kerr-mini: −6.0 / −8.7 ms). Default false |
| `rasterRingsOn` | boolean | the far raster rings about the patch (the height cache's two coarser levels) drawn; off: those pixels marched from the camera (default true) |
| `singleNativeAlpha` | number (0.5) | **The lever `singleHistory` retired with its old path (both histories long), lot R1, 13 Nov 2026 — as are `seaSsrSafe` (the sea's mirror kept off the water's pixels: always), `earthRateOne` (the Earth's rate 1 under its material: always), `rasterScaleFree` (the raster's scale pinned: always), `earthTiles.edgeFoot` (the footprint's edge fade: always) and `earthScenery.clearCut` (the cut buildings' trees cleared: always) — PLAN-J2 §9 quattuordecies.** PLAN-J2 J2-6, step A — one long history (Sam's decision 5): while the temporal upsampling runs, the native temporal pass keeps a short one (its least α raised to `singleNativeAlpha`, the carried ground's too — `TA.m2.w`) and the upsampling the long one (its least α the one the native pass had — `TU.u.w`, else shared `TA.k.z`). Measured (a full-scale reference): in a turn neutral (+0.1 dB), no pulse at a change of scale either way, the held view's new page 3 × faster, held noise 0.41 → 0.54 % (PLAN-J2 §9 octies (d), (e)). *Used in:* `tests/e2e/motion-quality.e2e.test.ts` (`+single`), `tests/e2e/j2-probes.e2e.test.ts` (`J2_EXTRA`) |
| ~~`disocclusionOn` / `disocclusionTol`~~ | — | **retired** (PLAN-J2 J2-8, 13 Nov 2026, Sam's « ok pour tes recommandations »): J2-5's disocclusion (the frame before's depths kept, a pixel farther than the four of them at its history's place starting without history) measured without gain (a turn's PSNR, `ghost`) for +0.43 ms on J0 in flight on kerr-mini — its binding 54, `momentsPrev` and the test gone (FICHE-J2-5) |
| `rasterMorphOn` | boolean | the raster levels' geomorphose (PLAN-REFRACTION-HORIZONS T3): along each level's window edge its vertices slide onto the next coarser level's triangles, the two one surface at the seam; off: the levels meet as drawn (a comparison — default true) |
| ~~`ship.skyBand4`~~ | — | **retired at J5-R (15 Nov 2026)**: band 4 of the craft's sky harmonics (PLAN-J3 J3-1), a comparison off as drawn — its option, its kernel envSH4 and its J0 phase removed |
| ~~`ship.nightFloor`~~ | — | **retired at J5-R (15 Nov 2026)**: the ground's night floor on the craft (PLAN-J3 §8 question 7), a comparison off as drawn — its option and its J0 phase removed |
| `shipAirAllowed` | boolean | (PLAN-J3 J3-2, 13 Nov 2026) the craft — its hull, its trails — seen through the air of its distance (ship.wgsl `shipAir`: the tracer's aerial table, beyond 50 m); off: drawn without air, as before (a comparison — default true). *Used in:* `tests/e2e/j0-reference.e2e.test.ts` (`J0_PHASES=keyhaze`, ablation `shipAir`) |
| `readSeaSky()` | Promise<object \| null> | (PROBLEMES, the sea at dusk) the sky the sea mirrors as the tracer reads it — the sea FFT array's sky layer (16), level 0, 256 × 256, `{ w, h, rgb }` (half floats unpacked); null without the sea FFT. *Used in:* `tests/e2e/j0-reference.e2e.test.ts` (`J0_PHASES=probedump`) |
| `readShipProbe()` | Promise<object> | (PROBLEMES, the sea at dusk) the craft's light probe as it stands — `{ w: 256, h: 128, rgb }`, radiance per texel on the probe's axes (row 0 its zenith) —, read back for a look. *Used in:* `tests/e2e/j0-reference.e2e.test.ts` (`J0_PHASES=probedump`) |
| `readShipSky()` | Promise<object \| null> | (PLAN-J3 J3-1) the sky's light on a level surface at the camera from the craft's probe, three ways — `exact` its texels integrated over the hemisphere above (cos θ dω, the probe whole read back: 512 KB), `sh` its harmonics' (as the craft reads it), `ground` the ground's clear sky (`skyIrradiance`) —, luminances; `shCpu`, `shHann`, `shLanczos` the same texels projected on the CPU on the nine harmonics, plain (its control against `sh`) and windowed; `shBand4` plain with band 4 added (A₄ = −π/24); null off the Earth. Measured 13 Nov 2026 on J0: the harmonics add 8–13 % to the exact. Since 14 Nov also `bandsProbe` / `bandsGround` (the probe's mean radiance in skyAmbient's grid rows 1, 3, 5, 7 — 0.9°, 6.5°, 17.6°, 61.6° — beside the grid's own), `gridE` (the grid integrated on a level surface, no harmonics) and `shE0` (the ground's harmonics at the sea's level); `groundTaken` what the ground takes of its sky (trace.wgsl `liteSky`: the clear sky as carried by `skyFlat`, or the night's floor over the star's light, the greater — the table alone has no floor) and `groundFloor` that floor alone (`nightFloor`), luminances. `sceneryAtCraft`: the trees' and buildings' shadow map read at the craft (the camera's place) as its key light reads it — 0 shadowed … 1 lit, −1 off the map (`keyLight applies it since 15 Nov 2026 — its lever `TUNE_SHIP_SCENERY_SHADOW` retired at J5-R; PLAN-J3 question 3). *Used in:* `tests/e2e/j0-reference.e2e.test.ts` (`J0_PHASES=keysky`, `coherence`, `twilightdim`, `craftshade`) |
| `readShipKey()` | Promise<object> | the craft's key light now, read back from the GPU (`ship.wgsl` `shOut[10..11]`, written by trace.wgsl `keyLight`): `{ dir, rs, e, on, air }` — its direction on the probe's axes, the disc's angular radius [rad], its irradiance's luminance, on. On the Earth the incident Sun (PLAN-J3 J3-1, 13 Nov 2026: the craft lit by the ground's Sun; `incidentSunOn` off, the geometric). `air` (null off the Earth): the key's air two ways at the camera — `march` the transmittance along its ray (`earthLookNoGround`, the one lighting the craft), `table` the ground's (`sunThrough`), luminances (measured 13 Nov 2026 on J0: within 0.2 %); `cloud` the clouds' share (−1 none read), `h` the camera's air height [m]; `skyGround` / `skyCraft` the sky's light on a level surface at the camera — the ground's clear sky (`skyIrradiance`) and the craft's probe (its harmonics, clouds and all), luminances (−1 none) (`ship.envBuf` after the key); `skyGroundTaken` what the ground takes of it (the clear sky carried or the night's floor, the greater — `liteSky`; 14 Nov 2026). *Used in:* `tests/e2e/j0-reference.e2e.test.ts` (`J0_PHASES=keylight`, `keyair`, `keysky`) |
| `incidentSunOn` | boolean | the incident Sun (PLAN-REFRACTION-HORIZONS R3, contract C0-5): the Earth's raster ground lit from the geometric Sun lifted by the refraction at the camera's place (whole at the horizon, none from 10° up — `refraction.ts incidentAltitude`; table row `TABLE_SUN + 5`), its shadow maps (relief, trees and buildings, clouds) oriented by it, the craft's key light too (PLAN-J3 J3-1); the disc, the eclipses and the air keep the geometric Sun; off: the geometric Sun lights the ground, as before (a comparison — default true). `__bh.camera.skyInfo().sun.lightAltDeg`: that lighting altitude [°] |
| `terrainRaster.sunDrewNow`, `terrainRaster.sunSkipped`, `terrainRaster.sunFrames` | boolean, number, number (read-only) | the relief's shadow cascades (PLAN-REFRACTION-HORIZONS T6: the Earth's raster ground seen from the Sun in two cascades, ±1.5 km and ±10 km, read by `liteSun` with the contact shadows — `liteSkip` 16384 cuts these; `sunShadowOn` above turns the map off): drawn this frame, how many frames kept them, how many drew them. `terrainRaster.sunKey = ""` draws them again (a comparison) |
| `rasterRingLast`, `rasterRingsInfo` | number, object (read-only) | the coarsest cache level drawn as a far ring (default `TERRAIN_CACHE_RING_LAST`, 6); the rings asked last frame — `{ patchLevel, drawn, rings: [{ level, step, window, hole, ratio }] }` (docs/progress/HORIZON-FLICKER.md) |
| ~~`rigidMotionOn`~~ | — | **retired** (PLAN-J2 J2-8, 13 Nov 2026): PLAN-J1 J1-2's analytic motion of the ground and the still scenery (z −1 in the motion target) never had a reader — J2-5's disocclusion reads the depths, not it (decision 8 of Sam) —; its pipelines (`terrainVsMot`, `terrainFsMot`, `ringFsMot`), the frame uniform's `pd/pr/pu/pf` (now 9 vec4s) and the scenery's `rigidMotion` gone |
| `surfaceAt(xFrac, yFrac, withDepth?)` | Promise<object \| null> | the surface's identity at a point of the image (PLAN-J1 J1-2, `src/system/surface-id.ts`; fractions from the top left), read back from the visibility pass's targets — nothing drawn changes: `id` the pass's own identity word (`terrain raster identity`, r32uint), `decodedId` the adapter's from the visibility texel (the same), `vis` that texel raw (`[r, g, b, a]`: g negative on a far building — its materials), `depth` the kept reversed-Z depth with `withDepth` (a whole-texture copy: WebGPU's depth copies) else null; `motion` the motion target's texel `[x, y, z, w]` (xy px to the frame before; z 1 a moving mesh's, 2 no history; −1 the rigid's analytic motion, written only with `rigidMotionOn`; w 1 the craft's — J1-5); `craft` the craft's instance where the word is the craft's (PLAN-J1 J1-5: 0 the flown one; `surface-id.ts` `craftInstanceOf`), else null; `kind` (`none` the sky, `ground`, `tree`, `building`, `box`, `bridge`, `bridgeMesh`, `turbine`, `pylon`, `cloud`), `ground` and `nearest` distances [m], `object` (a tree's cell + 1, a building's leaf + 1; 0 the ground and the marks), `level` (the ground's: 0 the patch, its rings after; −1 not the ground), `generation` (the scenery's publication, `earthScenery.revision`), `id` (the contract's word: object 20 bits \| generation 12 bits; 0 nothing — since G5's 2nd lot the generations 0xFFE and 0xFFF mark a far building's record + 1, the others wrap below them: `surface-id.ts` `farRecordOf`), `x`, `y` (the texel). null without the raster's target. *Used in:* `tests/e2e/surface-id.e2e.test.ts`, `tests/e2e/craft-in-scene.e2e.test.ts` |
| `identityReject` | boolean (default **true** since 12 Nov 2026, Sam's piste (b)) | PLAN-J1 (after J1-5): the history's rejection by identity (`temporal`, `taau`; post.wgsl `identityKept`). A **mobile** pixel (the craft, a car: motion z 1) whose identity word (`terrain raster identity`: object \| generation) is in none of the 3 × 3 about where its history is taken in the frame before's identity starts again without history. The still scenery keeps its history (judged too at first, it softened the near forest), except the frame a **new publication of the scenery** is drawn (its generation changed): what appeared (an object where the 3 × 3 held none) or vanished (nothing where it held only objects) has its history's weight cut to a quarter. Off: nothing bound but stand-ins, nothing copied. *Used in:* `tests/e2e/identity-reject.e2e.test.ts` |
| `identityRejects()` | Promise<`{temporal, taau, totalTemporal, totalTaau, cutTemporal, cutTaau, totalCutTemporal, totalCutTaau}`> | the pixels whose history the identity turned away in the last frame and since the boot (`total…`), and those whose history's weight a publication cut (`cut…`); 0 while `identityReject` is off. *Used in:* `tests/e2e/identity-reject.e2e.test.ts` |
| `identRepublished` | number | the frames a new publication of the scenery was drawn with `identityReject` on (its generation changed: `TA.pFwd.w` 1). *Used in:* `tests/e2e/identity-reject.e2e.test.ts` |
| `sceneColor(settings)` | Promise<`{width, height, exposure, source, data}`> | PLAN-J1 J1-6: the live image's complete colour read back — the scene's pre-exposed linear radiance (`data`, Float32Array RGBA) as the display receives it, **before the optics** (bloom, lens flare, depth of field, tone mapping, HUD): `source` `taau image` (the temporal upsampling's, the canvas's size) where it ran this frame, else `hdr` (its first level); the craft's opaque pixels in it (J1-5 — its edges and glass, composed by the display, not); `exposure` brings it to the display's scale (× it: 2^EV / the pre-exposure). Read between two frames (the last one's). Not for an offline render (`exportEXR`). *Used in:* `tests/e2e/scene-color.e2e.test.ts` |
| `sceneColorEXR(settings)` | Promise<Blob> | the same as half-float OpenEXR at the display's scale (× `exposure`). *Used in:* `tests/e2e/scene-color.e2e.test.ts` |
| `sceneStages(settings)` | Promise<`{exposure, stages}` \| null> | PLAN-J2 J2-0: the last image's reconstruction stages read in one submission — `stages.shade` the native image entering the temporal pass (resolved: the shading, the rays), `stages.temporal` the native history it made, `stages.taau` the temporal upsampling's image (null where it did not run) — each `{width, height, data}` (Float32Array RGBA, pre-exposed linear radiance as `sceneColor`'s); `exposure` as `sceneColor`'s. Needs `stageProbe` on and a frame whose temporal pass ran (moving, realtime); null otherwise. *Used in:* `tests/e2e/j2-probes.e2e.test.ts` (the sea's white points by stage) |
| `stageProbe` | boolean (default false) | PLAN-J2 J2-0: each image the temporal pass runs on, `hdr` copied aside just before it (`stage probe: shade`, rgba16f at the render's size) for `sceneStages()`. A diagnostic: off, no copy, no texture |
| `sharpProbe` / `sharpLog` / `sharpBox` / `sharpSkipped` | boolean (default false) / array / `[x0, y0, x1, y1]` / number | PLAN-J2 J2-0 (`src/frame-probes.ts`): on, each image drawn ends with a compute pass over the scene's colour (`sceneColor`'s source) — the mean energy of the Laplacian of its luminance × exposure, compressed L / (1 + L), × 10⁴, in the box `sharpBox` (fractions of the image; default the view through the F-35's canopy, `motion-quality`'s) — read back a frame or two later into `sharpLog` rows `{frame, t, sharp, points, width, height, scale, renderScale, source, phase, invalidations}` (`points`: the white points in the box — pixels over the SDR's white, × exposure > 1, and 1.5 × their four neighbours' mean — counted and left out of `sharp`: one of them outweighed the whole image) (`renderScale`: the render's width over the canvas's — 0.75 in raster flight, 1 held; `scale` the measured image's — 1 where the TAAU ran); `sharpSkipped` the images whose readback ring was full. Off: nothing created or encoded. *Used in:* `tests/e2e/j2-probes.e2e.test.ts` (the dips at a change of scale: `tests/e2e/lib/j2-probes.ts` `scaleDips`) |
| `invalidations` | number (read-only) | PLAN-J2 J2-0: the renderer's global invalidations since the start (each `invalidate()`: a tile, a scenery publication, a setting… — the accumulation restarted); the sharpness probe's rows carry it, a step between two rows an invalidation between them. **In realtime motion it steps every image** (measured 12 Nov 2026, M1 Max, J0's flight: 1 467 of 1 469 moving images) — not a tile's mark |
| `shipInScene` | boolean (default true) | PLAN-J1 J1-5: the craft drawn into the live image's scene before the history — its opaque pixels in `hdr` with their motion (w 1), identity (objects 2²⁰ − 1 − instance, generation `ship.craftGen`) and distance (`sceneDepth`), its edges and glass composited by the display —; false: composited after the history, as before (an A/B's lever). `ship.composed` says the last frame did it, `ship.composeReady` that its pipelines are compiled. *Used in:* `tests/e2e/craft-in-scene.e2e.test.ts` |
| `rasterColumn(xFrac?)` | Promise<object \| null> | a diagnostic: one column of the raster's visibility target at that fraction of the width — `{ width, height, rows: [{ d, step, m, age }] }`: each row's ground distance [m] (0: no triangle, the tracer's), its level step (0 the patch, 1 its first far ring…, −1 none), the live target's moments.x there (≥ 1e30: a raster pixel shaded) and its stamp's age [frames]. `scripts/jitter-lab.ts` lists where the rings begin and end with it |
| `traceColumn(xFrac, y0, n, frames)` | Promise<object[]> | a diagnostic: the next `frames` live frames, `n` rows from `y0` of a 32 px strip — each frame `{ stamp, validFrom, acc, res, tem, m, stale, row(k), resRow(k) }`: the rows' mean luminance (and their first pixel's) as the kernels wrote it (`acc`), after the reconstruction (`res`), after the temporal pass (`tem`), the first pixel's moments.x, each row's share of pixels the tracer's stamp calls stale; `row(k)` row k's 32 pixels — moments.x, accum's luminance / weight, its weight, the stamp — and `resRow(k)` their luminance after the reconstruction (functions: called in the page, PLAN-J5). Which pass makes a flicker (docs/progress/HORIZON-FLICKER.md) |
| `horizonMaps` | HorizonMaps | the near body's horizon maps (PLAN-REFRACTION-HORIZONS H1–H3, `system/horizon-maps.ts`): `state` (`idle`, `baking`, `done`), `body`, `stats()` (rows, bands, `doneMs`, bytes, ranges), `read()` (level 0's bytes, layer by layer), `reads` (`mean`: option (d)). Baked for the Moon, Mars, Mercury and Ceres when their finer maps are in and the setting `horizonMaps` is on |
| `specialiseCpu` | object (read-only) | T8b: the tracer variants' WGSL specialisation's time in its worker (`wgsl-specialise-worker.js`, off the page's thread): `{ ms, max, n }`; the page's own specialiser where there is no worker |
| `horizonStatus(settings)` | → object | the horizons' state in figures (H4; [HORIZONS.md](HORIZONS.md)): `on` (the setting), `world` (`body`, `mode` — full or relief —, `state`, `bakeMs`, `bytes`, `weight` in the tracer) or null, `earth` (each relief level's `published`, `weight`); TARS's "sky" telemetry carries it as `horizons` |
| `horizonRow` | Float32Array (read-only) | H2/H3: the tracer's table row (`TABLE_HORIZON`: weight, the map's and caps' D_bake [m], caps' rmax, receivers' levels). `[0]` fades from 0 to 1 over 1.5 s after the bake is done for the HD body; 0 when unavailable or disabled. `renderer.liteSkip` bit 524288 bypasses H3 alone for comparisons (the bake and H2 remain enabled) |
| `earthHorizons` | EarthHorizons \| null | H5, the Earth's horizons in 8 directions on the relief cache's levels 4–6 (`system/earth-horizons.ts`; made with the cache): `stats()` — `levels` (each `{ level, published: { i, j, gen } \| null, weight, bakes }`: its window, the cache's generation it was baked from, its weight faded in to 1 over 1.5 s), `baking` (`{ level, row }` or null), `rows` a band, `lastMs` (the band's GPU time, the profiler on), `bands`, `lastBakeMs` (a whole level, first band to publication), `bytes`. Read by the raster's ground (`liteSun`) and the tracer's (`earthGround`) past the shadow cascades; `liteSkip` 1048576 skips the read; the setting `horizonMaps` off: none. `tests/e2e/earth-horizons.e2e.test.ts` |
| `earthHorizonTable(slot)` | Promise<{ headers, nodes, terrainCache }> | a diagnostic: the Earth's horizons as the tracer reads them — the three levels' headers (8 floats each: the window's reference, nodes a radian, D_bake [m], weight, the cache level) and level `slot`'s (0–2: levels 4–6) 257² node records (8 floats a node: two sine bytes a float, three blocker steps a float, the node's height [m]) |
| `horizonKeep`, `horizonFarAlpha` | boolean | the horizon's fixes (post.wgsl, docs/progress/HORIZON-FLICKER.md): a pixel of the raster's ground never rebuilt from the tracer's samples in `resolve`; its temporal history longer (α down to 1/16) where it barely moves on the image — switches for comparisons, default true |
| `sceneryTraceOn`, `sceneryKernelOn` | boolean, boolean | measure levers of PLAN-REGLAGES-MACHINES M2 (the iPad's GPU loss, 9 Dec 2026), all default on: `sceneryTraceOn` false skips the tracer's walks through the scenery at run time (its params' `[0].w`, `[2].w` zeroed, the kernels unchanged); `sceneryKernelOn` false never asks for the scenery's kernel bit (8192), its data still loaded and sent (`shadeKernel`, `shadeDispatched`: gone with the kernel `shade`, 23 Dec 2026). Not player settings |
| `sceneryRasterOn`, `sceneryRasterLod`, `treeMinPx` | boolean, `{ nearM, near, far }`, number | the trees drawn as raster instances under the raster pipeline (default true; off: the forest's grid walked), their proxies' detail (`SCENERY_RASTER_LOD`), the least projected radius [px] of a tree drawn (smaller: the ground's imagery) |
| `rasterJitter` | `"gauss" \| "halton"` | the raster's sub-pixel jitter: each pixel's own (default) or a frame-wide Halton offset shared by the projection and the rays (worse in motion: kept for comparisons) |
| `taauOn`, `taauSigma`, `taauNative` | boolean, number, number | the temporal upsampling under the render scale (post.wgsl `taau`; off by default — no better than the display's Catmull–Rom at sparse shading, 2–3 ms more), its kernel's σ [output px], the native result's weight in its history |
| `variantCacheMax` | number | how many feature keys' kernel variants are kept (default 4; a bench alternating many tunings raises it) |
| `tune` | object | debug tuning: trace.wgsl `TUNE_*` constants (`{ TUNE_AIR_N: 8 }`…), a kernel variant of their own — what a loop's count costs, A/B in one build; `{}` the kernel as it is (docs/PLAN-RENDU-PERF.md); `TUNE_BLD_TILE`, `TUNE_BLD_BRICK`, `TUNE_BLD_PHOTO` (PLAN-J3 J3-5, measuring levers until Sam judges), `TUNE_TILE_WATER` (PLAN-J8 J8-E: 0 the street levels' inland water past the scene's square off — the A/B): the tiles' and bricks' albedo scale; 0 the raster's roofs not pulled to the photograph |
| `characterRenderer.stats()` | object | native skinned astronaut readiness/error, triangles, joints, mesh/texture bytes and CPU pose time; the living ground — round the ground under the camera, with or without a walker (a free camera, a tripod, a photo, a landed ship's cockpit): `active` (the astronaut or the grass drawn), `reason` (`off`, `other-planet` — the camera, or the walker, off the Earth —, `above-ground` — the camera more than 25 m over the ground —, `mask-unavailable`, `loading` — its ground grid not yet built —, `outside-grass` — nothing grows round the camera —, `grass`), `blades` (drawn at each level: near, middle, far — read back a few times a second), `roots` (their sum), `stones` (the stones drawn round the camera, ground-stones.ts), `maxRoots` and `lodCapacity` (the levels' capacities), `lattice` (the GPU lattice's points a side), `pending`, `groundCells` (cells of the 1 m ground grid where something grows), `groundCpuMs`, resident `rootBytes`/`indexBytes`, depth/shadow/occluder bytes, CPU times; `probe` (lit by the light probe round the camera), `shipShadow` (the landed vessel's shadow map read). |
| `characterRenderer.footprints()` | Promise<object> | the footprints' ring read back: `cells` pressed over 0.3 (12.5 cm cells), the `deepest`, their `mean` — they rise again over ~9 s |
| `characterRenderer.grassGround` | GrassGround | the CPU's ground grid under the grass, round the ground under the camera: `frame` (its fixed frame), `centre`, `heights`, `cells` (kind << 24 \| satellite sRGB), `ready`, `stamp`, `vegetated`, `remaining` |
| `characterLight()` | Promise<object \| null> | on foot, with a fresh probe: the light the astronaut stands in, read back from the probe — `key` and `sky` (irradiance luminances on a surface facing up, tracer units), `cosine` (the Sun's height), `shadowDepth` (the key's share of the light: how dark his shadow is — near 1 on an airless world, lower under a sky, 0 at night) |
| `characterRenderer.occluder` | object \| null | the astronaut on foot or the grass drawn: their distance texture (`rg16float`, distance × coverage, coverage) and its rect; the vessel drawn after them is hidden behind them (ship.wgsl's occluder, the station's otherwise). |
| `characterRenderer.model` | AstronautModel | the licensed astronaut (src/character-model.ts, assets/character): `ready` (mesh, rig, clips and textures on the GPU), `error` (string \| null — a failed load; the procedural suit stays drawn), `count` (indices), `vertices`/`indices`/`bones`/`texture` (its GPU resources), `stats()`. Loaded on first use on foot; tests wait for `model.ready \|\| model.error`. |
| `encodeCharacter(enc, target, s)` | method (private) | encodes the astronaut, the grass and the stones into a frame (called by the frame's encoder on foot). Tests replace it with a no-op for an A/B without the character, and put it back. |
| `ship.hullBound(id)` | `{ lo, hi }` \| null | the vessel's box in its own frame [m], the Ranger's gear included; null until its mesh is loaded. |
| `ship.displayAges(now?)` / `ship.displayAt` | `{ jet, du, screens }` [ms] (null: never) / their last uploads [ms, `performance.now()`] | **PLAN-J3 J3-0 — the instruments' age** (13 Nov 2026): the time since each display surface — the F-35's panoramic display (`jet`), the A320's displays' atlas (`du`), the other cabins' screens (`screens`) — was last uploaded. A display whose picture does not change is not uploaded: its age then grows without its information being stale. J0 reads `jet` at every image (`instrumentAge`); its controls (`J0_PHASES=agecheck`) passed: uploads stopped 4 s → 3 998 ms, A/A p95 57.0 / 56.7 ms (kerr-mini). |
| `calibrationReady` | boolean | requested resources settled and no pending shader compilation; failures can still use fallback. Capture tests additionally require successful source statuses, lighting shader and model readiness. |
| `tier` | `{ level, capMpx, label }` | the hardware tier and its pixel budget |
| `adapter` | object \| null | the GPU adapter: `vendor`, `architecture`, `device`, `description`, `fallback`, `features` (sorted), `limits` |
| `device` | GPUDevice | the WebGPU device (private in the source; read at run time: `device.features.has(…)`, `device.limits`) |
| `frameTelemetry` | getter | the same figures as `gpu.frames()` |
| `offlineActive` | boolean | an offline render is running — or an image the Studio makes of it near the ground (Render › image, 2 Jan 2027: `offlineScene` is then null) |
| `stillView` | `{ raster, earth, altKm }` (read-only) | what Render › image chooses its drawing by (`studio/tiers.ts` `stillByGame`): the game's under 30 km of the Earth, else the offline tracer |
| `lightScale` | number | the drawn pixels of one pixel of the image made, for the night's lamps' least size; 1 but while the Studio makes an image |
| `offlineState` | `{ width, height, progress, spp, targetSpp, elapsed, eta, paused, done, error? }` \| null | the running offline render's progress |
| `startOffline(s, time, opts)` / `cancelOffline()` | methods | start or cancel an offline render (used by `render` and `video`) |
| `exportPNG(s)` / `exportRGBA(s, shown?)` | Promise | the current image as a PNG Blob, or RGBA pixels `{ data, width, height }`. The live view: `exportPNG` as the screen shows it — the temporal upsampling's image at the canvas's size where it ran (PLAN-J5 J5-4, 15 Nov 2026; before, the native image at the render's scale, 0.75 of the screen) —; `exportRGBA` the native image (a size that holds from frame to frame: the time-lapses), `shown` true as the screen shows it. An offline render: its own size. The upsampling's state is put back after (an export no longer drops its history) |
| `effectiveQuality(s)` | method | the quality the renderer uses for `s` on this tier |
| `simulateLoss()` | method | the device destroyed on purpose (`gpu.lose`) |
| `ship` | ShipRenderer | the spaceship's renderer: `cabinShown` (the cabin is on screen), `cabinRay(x, y)` and `cabinProject(p)` (cabin ndc ↔ ray/point) |
| `rain`, `rainClock` | object, number | the rain (weather): its state and clock |
| `weatherReal` | WeatherState \| null | the airfields' real weather when it came in |
| `shipPose`, `shipPlace`, `shipThrust`, `shake` | state | the ship's pose, where it is drawn in a spectator's view, its thrust flame and the buffeting |
| `hdMap` | object (private) | a world's finer maps (`system/hd-maps.ts`): `name`, `mode` (`full`: the near or pinned world — colour and relief, its heights the CPU's ground; `relief`: the world looked at from afar, its heights alone, the coarse colour drawn, the CPU's ground untouched — PLAN-REFRACTION-HORIZONS H1b), `hasRelief`, `dem`, `color` (`width`, `height`, `format`, `mipLevelCount`) |
| `hdGeneration` | number | each set of finer maps published counts one (H1b: the world, its mode, its relief swapped at once) |
| `looked` | array | the worlds with measured heights the view looks at (main.ts `lookedBodiesNow`, 4 times a second): `{ map, dN, inView, nearView }` — `dN` its distance in its radii; the relief alone goes to the nearest in view past `reliefAt` (8 × `hdAt`'s reach, ~3° of field for the Moon from the Earth), kept while within half a field and twice the reach, freed 3 s after |
| `earthMaps` | object (private) | the Earth's map set; `earthMaps.tier`: `"med" \| "high" \| null` (null: the placeholder before the maps load; `earthMaps.heights` is null then too) |
| `prof` | GpuProfiler | the GPU profiler (`src/gpuprof.ts`): `enabled` (false), `supported` (needs `timestamp-query`), `every` (8: one frame in N profiled), `frames`, `frameMs` (the last profiled frame's GPU time summed over passes), `table(maxAge?)` → `{ label, ms, last, n, at }[]` (most expensive first; `at` the profiled frame it was last measured in; with `maxAge`, only the passes measured within that many profiled frames — a pass no longer run keeps its last value otherwise: 14 Nov 2026, the start's waiting sky read 14 ms in a flight), `reset()`, `traceMs()`. **On Apple, turning it on costs ~10 ms a frame and the passes' stamps overlap**: measure whole frames with it off (`gpu.frames().durationsMs`) |
| `moonTiles` | object | the Moon's tiles: `pending`, `drawn`, `enabled`, `failed`, `imagery`, `world` |
| `refrPublished` / `tlutPublished` | string / boolean | the refraction tables' air (`""` none) / the transmittance table published |

Hooks set by the page (not read by tests): `onLost`, `onGpuError`, `onAssets`. `resize(w, h)` takes the pixel size of the image (the page calls it through `__bh.resize`).

*Used in:* `tests/e2e/gpu-startup.e2e.test.ts` (`renderer.pipelineStatus.quality`, `firstFrameDoneAt`), `tests/e2e/reload.e2e.test.ts` (`gpuErrors`), `tests/e2e/planet-detail.e2e.test.ts` (`hdMap.hasRelief`).

### `__bh.sim` → `Simulation` (class, `src/sim.ts`)

The simulation's step, shared by the live loop, `__bh.step` and the video.

| member | type | meaning |
|---|---|---|
| `time` | number | the scene's time [M] (the bodies, the disk, the ship's flight) |
| `play` | number | the playback clock [s]: the flames' flicker and the liquid's waves; frozen when time is paused |
| `timeDirty` | boolean | the scene's time moved since the last frame |
| `mission` | `{ update(dt) }` \| null | the mission, stepped with the camera |
| `setTime(t)` | method | sets the scene's time [M] (same as `__bh.setTime`) |
| `step(dt)` | method | one step of `dt` s; returns whether the camera moved |
| `afterStep` | `() => void` \| null | called at the end of every whole step (the loop's, `__bh.step`'s): main.ts takes the craft lost's resume points there, not inside the flight's step (game/resume-point.ts) |
| `applyRender(info \| null)` | method | what the renderer draws of the flight (null when nothing is flown); returns whether the image must be redone |
| `airShakeGain` | number | the display shake's gain (set by `__bh.jitter.levers`) |

```js
__bh.sim.setTime(c.nowTime()); __bh.step(0);
```
`step(dt)` advances `time` by the ship's own clock when a craft is flown (`camera.shipClock()`), else by `dt × timeRate`, only while `settings.animate` and the rate > 0.

*Used in:* `sim.time` in about 34 files; `tests/e2e/wormhole-map.e2e.test.ts` (`sim.setTime`, then `step(0)` to refresh the display).

### `__bh.netLight` → `{ stats, reset }` (object, `src/ui/net-light.ts`)

The network's light in the screen's top-left corner (Settings › Render › Show the network): every request the page and its fetching workers (scenery, KTX2, surface) have in flight, counted by `src/system/net-activity.ts` (a `fetch` wrapper per scope, the workers' counts summed over the `bh-net` BroadcastChannel). Its element `[data-testid="net-light"]` carries `data-state` (`loading` green: requests in flight · `waiting` amber: data asked — relief or photo tiles queued, a scene building — and nothing in flight · `error` red: a failure or a 429/503 in the last 2.5 s · `idle` grey) and `data-inflight`.

### `__bh.netLight.stats()` → `{ inflight, byKind, started, done, failed, aborted, limited, cached, bytes, failAt, limitAt, state, scopes, seconds, stallShare, since }`

The counts now (`inflight`, `byKind` — `relief`, `photos`, `ign`, `scenery`, `weather`, `traffic`, `assets`, `other` by URL —, totals since the page's start; `cached`: answered by the Service Worker's caches, no download) and since the last `reset()`: `seconds` in each state, `stallShare` — of the time data was asked, the share with nothing in flight —, `since` `{ started, done, failed, limited, cached, mb }`.

```js
__bh.netLight.reset(); /* … a flight … */ __bh.netLight.stats().stallShare
```

### `__bh.netLight.reset()` → void

Restarts the time in each state and the `since` counts.

### `__bh.heli` → `HeliApi` (object, `src/heli/api.ts`)

The helicopter the pilot flies (the Airbus H145, the EC130 — [VOL-HELICOPTERES](VOL-HELICOPTERES.md), 27 Dec 2026). The same actions as its keys (F, ⇧B,
⇧X, U, F7, ', ⇧M) and TARS's `helicopter` tool, on the controller's own methods (`camera.heliMode`, `heliSystem`, `heliAir`): one path. Never its sticks.
Each action answers what the game says (in the player's language); « No helicopter flown » without it. Proved by
`tests/verify/heli-explore.test.ts`.

| Member | Returns | What |
|---|---|---|
| `__bh.heli.state()` | object \| null | Null without it. `lat`, `lon` [°], `h` [m over the ellipsoid], `agl` and `radar` [m, its skids over the ground]; `heading`, `pitch` (nose up +), `bank` (right side down +) [°]; over the ground `ahead`, `right`, `climb` [m/s], through the air `air` [m/s]; `mode` (`gtc`, `att`, `sas`, `off`), `holds` {`place`, `height`, `heading`}; `blades` (its controls as they are: collective 0…1, fore, left, pedal −1…1); `nr` (the rotor's speed, 1: 100 %), `torque` (each engine's, 1: 100 %), `over` (over the limit it is given: past 1, too much), `ring` (how deep in its own vortex ring 0…1), `stall`; `engines` [bool, bool], `fuel`, `mass` [kg]; `onGround`, `lost` (`ground`, `rotor`, `tail`, `hull` — null), `touch` (its hardest touch of the ground [m/s]); `doors` (front, sliding, rear — left, right —, 0…1); (H3) `ap` — what its autopilot holds, null: nothing —: `hdg` [°], `ias` [m/s], `alt` [m over the sea], `vs` [m/s], `crht` [m over the ground], each null when not; `go` — where it flies itself, null: nowhere —: `name`, `land`, `phase` (`climb`, `cruise`, `slow`, `over`, `down`, `done`), `dist` [m], `left` (the places left); (H9) `tour` — the turn round a place, null: none —: `name`, `r`, `dist` [m]; `guard` (its protections asked), `shield` (they clear the ground ahead now), `fall` (`glide`, `flare`, `down`: flown down by itself without engines; null) |
| `__bh.heli.recover()` | string | (H9) Steadied from any attitude: level, stopped, its place held; the key T |
| `__bh.heli.home()` · `field()` | string | (H9) It flies itself back where it took off (its ship, wherever that is), or to the nearest airfield within 300 km, and lands |
| `__bh.heli.tour(ask?)` | string | (H9) Round a place, on and on: `{ lat?, lon?, name?, r?, dir?, facing?, over? }` — none: beside it, or before its nose when `facing` —, `r` 30…5 000 m (400; 60 facing), `dir` 1 clockwise or −1, `over` the ground [m, 25 at least]. Null: let go. A hand on a stick takes it back |
| `__bh.heli.protect(on?)` | string | (H9) Its protections (`settings.heliProtect`), flipped when omitted: with the hands-on hover the ground, trees and buildings ahead cleared; with no engine turning, its autorotation flown to the clearest strip in reach |
| `__bh.heli.fly(kind?)` | string \| null | `"h145"` or `"ec130"` (omitted: the one flown, else the H145). Taken: on the nearest airfield's runway, its rotor turning; from one helicopter to the other, where the first one is, on the ground or in the air. Null: done; else why not |
| `__bh.heli.mode(m?)` | string | Its flying aid, kept for the next flights (`settings.heliAssist`); the next one when omitted |
| `__bh.heli.modes()` | `{ id, name, says }[]` | The four, in the player's language |
| `__bh.heli.doors(open?)` | string | Its sliding doors; flipped when omitted; under 31 m/s only |
| `__bh.heli.engine(n, on?)` | string | Engine 1 or 2 (the EC130 has 1 only) running or shut down; flipped when omitted |
| `__bh.heli.ap(ask?)` | string | (H3) Its autopilot, in flight: `{ hdg?, ias?, alt?, vs?, crht? }` in the units above, each on its own axis, one of the last three at a time; null lets that one go. Nothing asked: it holds the heading, speed (over 15 m/s) and height it has, or lets all go if something was held. The hands-on hover taken from `sas` and `off`. The hand on a stick takes its axis back |
| `__bh.heli.apOff()` | string | Its autopilot and its flight to a place let go |
| `__bh.heli.go({ lat, lon, name?, land?, hover? })` | string | It flies itself there [°], 60 m over the relief on the way, to a hover `hover` [m, 12] over it, or down on it. A hand on a stick takes it back, said |
| `__bh.heli.takeoff()` · `land()` · `plan()` | string | Up to a hover where it stands; down where it can stop; along the flight plan, landed at its last point |
| `__bh.heli.switches()` | `{ id, name, at, says, min, max }[]` | (H4) Every switch of its cockpit (`src/heli/systems.ts SWITCHES`: `battery`, `generator1`, `engine1` — 0 off, 1 idle, 2 flight —, `transferAft`, `pitotHeat1`, `instrumentLevel`, `baro`…), its place and what the panel calls it. Empty when not flown. The EC130's own list: no second engine, generator or bus; `horn`, `horizon`, `gyro`, `crank` (its engine turned with no fuel), `rotorBrake` (on the ground, its engine off) |
| `__bh.heli.switch(id, at?)` | string | One of them moved to a place, or to the next: « Battery master: OFF » |
| `__bh.heli.fire(n, bottle?)` | string | Engine `n`'s emergency switch: its fuel and air cut, or open again; `bottle` true: a fire bottle into it (its switch pressed first) |
| `__bh.heli.systems()` | object \| null | Its current: `volts` {`battery`, `gen` [2], `bus` [2]}, `amps` [2], `battery` 0…1; `supply` [2, kg]; its engines' `n1` [%], `tot` [°C], `oilT`, `oilP`, `flow` [kg/h]; `mgb` {`t`, `p`}, `hyd` [2, bar]; `fire`, `emer` [2], `bottles`; `lamps`: those lit on its warning unit |
| `__bh.heliDeck` | `HeliDeck` \| `Deck130` | (H4; H8: the EC130's, `src/heli/deck130.ts` — `props`, `pages` with `vemd` {`page`, `swapped`, `fuel`, `most`}, `gps`, `xpdr` {`code`, `typed`, `mode`}, `out`) The flown one's cockpit. The H145's (`src/heli/deck.ts`): `props` — its rig's properties —, `pages` — its three displays' pages, ranges, brightness, its two navigators' —, `set` — the figures turned on the autopilot's panel, not held yet —, `mfdKey(display, key)` — a bezel's key pressed (`T1`…`T6`, `L`, `R`, `B`, `PWR`, `BRT`, `LUM`, `CTRS`, `KNOB`); false: nothing on it. Its picture: `__bh.renderer.heliDu.canvasOf("MFD0")`. *Used in:* `heli-deck` |
| `__bh.heli.failures()` · `fail(id, on?)` | `{ id, name, on }[]` · string | (H5) What can break: `engine1`, `engine2`, `fire1`, `fire2`, `tail` (its drive), `hydraulics1`, `hydraulics2`, `generator1`, `generator2`, `gearbox` (its oil), `fuelLeak`, `autopilot`; `on` false: mended |
| `__bh.heli.hook(kind?)` · `drop()` | string | (H5) In a still hover under 15 m a load on the belly hook's 10 m sling — `crate` (600 kg), `bucket` (900 kg), or the one lying within 6 m —; let go (the hook's switch armed) |
| `__bh.heli.hoist(what)` | string | (H5) `out`: the rescuer down on the hoist's cable, 1 m/s, 90 m; `stop`, `in`, `cut`. Under 31 m/s, with current. `state().line`: `from`, `kind`, `length`, `asked` [m], `r` [m: east, north, up of the craft], `pull` [N], `lean` [°], `down`, `free`; `state().lying`: what was left on the ground |
| `__bh.heli.search(on?)` | string | (H5) Its searchlight: where the pilot looks, or at what hangs; by night on the world (`renderer.beamsOff`: a measure's lever) |
| `__bh.heli.ship(kind?)` | string | (H6) It flies itself onto a carrier at sea (`camera.carrierSpawn`) — `ford`, `kiev`, `implacable`, `cdg`, else the nearest —, to its deck's spot, the ship moving; `land()` over the sea does the same |
| `__bh.heli.floats()` | string | (H6) Its emergency floats out: armed first (`switch("floats", 1)`), under 41 m/s; armed, by themselves on the water. `state().floats` 0 … 1, `armed`, `wet`, `on`: `ground`, `roof`, `deck`, `water` or null in the air; `struck`: what it was lost against (`ground`, `tree`, `structure`, `ship`, `water`) |
| `__bh.heli.tasks()` | `{ id, kind, title, brief, level, steps, date, best }[]` | (H7) Its lessons (`hover`, `circuit`, `pad`, `autorotation`, `sling`) and its rescues (`mountain`, `sea`, `night`: real places, hours): their best marks out of 100 (null: not flown) |
| `__bh.heli.task(id \| null)` | string | (H7) One begun — set at its start, the game's date its own —, or let go. `state().task`: `id`, `kind`, `title`, `step` of `steps`, `say`, `state` (`flown`, `done`, `failed`), `time` [s], `person` (`waiting`, `found`, `harnessed`, `aboard`, `safe`, `lost`; null: a lesson), `dist` to the step's place [m], `marks`, `parts`. `relaunch()` begins it again. `state().waits`: set down where the fine ground still loads — held on it, 25 s at the most, the autopilot refused meanwhile |
| `__bh.heli.relaunch()` | string | Set down again where it took off — on its ship, where that now is; over water with none, in a hover —, both engines running, its tanks full, its doors shut |
| `__bh.heli.air({ lat, lon, h, hdg?, speed? })` | string \| null | In the air there, balanced: `h` [m over the ellipsoid], `hdg` [°], `speed` ahead [m/s]. Null: done; else why it cannot fly so |

### `__bh.drone` → `DroneApi` (object, `src/drone/api.ts`)

The drone the pilot flies ([PLAN-DRONE-SIM-AAA](PLAN-DRONE-SIM-AAA.md) DS2f, branch `drone-sim`, 10 Dec 2026): an FPV quad flown by
its own Betaflight flight controller on the WGS84 Earth. The same actions as its keys (U arm, F mode, ⇧X relaunch) and TARS's
`drone` tool, on the controller's own methods (`camera.droneSystem`, `droneSetMode`, `switchVessel`): one path. Never its sticks.
Not the GIS's replayed drone (`__bh.gis.track`). Each action returns what the game says (in the player's language). Proved by
`tests/dronesim-api.test.ts` (the same script through `__bh.drone` and TARS, with its witness).

| Member | Returns | What |
|---|---|---|
| `__bh.drone.state()` | `DroneApiState \| null` | Null without the drone. A drone left for another craft is parked (disarmed, on the ground, its pack kept): `flown` false, its actions refused (« No drone flown ») until it is taken again. `flown` (it is the craft flown); `airframe` {`id`, `family`, `massKg`, `cells`, `loopHz` — 8000 by default}; `armed`; `mode` its switches ask (`angle`, `horizon`, `acro`) and `flying` its controller flies (`turtle`: the crash flip); `armingDisabled`: Betaflight's names of what keeps it from arming (`BOOTGRACE` — its 5 s after power-up, on the drone's time, none while paused —, `THROTTLE`, `ANGLE`, `ARMSWITCH`…); `onGround`; `lat`, `lon` [° WGS84], `h` [m over the ellipsoid]; `agl` [m over the ground under it, null unknown], `heightOverHomeM` [m over its take-off]; `groundMs`, `climbMs` [m/s]; `rollDeg`, `pitchDeg`, `headingDeg` [°, off the local horizon, heading from north]; `throttle` 0…1 (its radio's, as Betaflight reads it — the race's demonstration's when it flies; 11 Dec 2026, was the keys' level); `motorsRpm` [4]; `battery` {`voltage`, `cellV` [V], `usedMah`, `capacityMah`}; `armedS` [s]. (DS4) `props` [4]: each prop's health in Betaflight's motor order (1 whole, 0.6 chipped, 0 broken off); `hits` {`count` (strikes at 0.5 m/s or more — a graze slower is not one), `chipped`, `broken`, `byMat` (the strikes by material), `ceiling` (those on its top — under a deck, a branch), `last` {`mat` — `concrete`, `wood`, `foliage`, `ground` —, `speed` [m/s into it], `prop` (−1 the body), `result` — `none`, `chipped`, `broken`} \| null} since set down (a relaunch clears them); `colliders`: the world's shapes in its collision set this frame. (DS6) `tuning` {`ratesType`, `maxRateDps` [roll, pitch, yaw — the full-stick rate its controller flies, °/s], `loopKhz`, `massG`}: its settings as flown (the kind and rates read from its RC processor — what flies —, not from its configuration's record); `tuningPending`: an airframe, loop or filter setting set since its flight was made, taken at its next relaunch or take. Its settings are `__bh.settings.drone*` (drone/tuning.ts: Betaflight's names and ranges; rates and gains taken at the next frame, the camera at once — VOL-DRONES §3). (DS7, 11 Dec 2026) `photo` — the photo drone's pilot (`settings.dronePreset` `photo-250` / `photo-720`, taken at the next relaunch or take), null for the FPV: `mode` (`slow`, `normal`, `sport`, `atti`), `gimbalDeg` (−90 straight down … +60), `holdingPlace` (sticks let go and stopped: its place held on its GNSS), `holdingHeight` (throttle centred: its height held), `holdingHeading` (13 Dec 2026: the yaw stick centred and the turn stopped, under 5 °/s: its heading held — a sideways travelling leaves its nose where it was), `homeM` [m, from its take-off, on the ellipsoid]. A photo drone flies its own airframe and controller (Angle, 45°, 4 kHz): `tuning` says its rates, not the FPV settings'. (DS8) `home` — the way home of a drone with a GPS (the long range 7″, the photo drones: `drone/airframe.ts hasGps`), as its OSD's arrow shows it: `distM` [m across the ground to its take-off, on the ellipsoid at its height], `relDeg` [° clockwise from its nose: 0 ahead, 90 on its right, ±180 behind; its nose straight up or down: its top's way] (`controller/droneflight.ts homeWay`); null without a GPS. (DS10) `race` — the race flown (`controller/dronerace.ts droneRaceState`), null without one: `course`, `title`, `status` (`wait` before its line, `run`, `done`), `lap` (1…) of `laps`, `clock` (the lap's [s]), `best` (this race's and the board's fastest [s]), `last` and `delta` (the last lap and its gap to the best before it [s]), `gate` (to pass next, 0 the line) of `gates`, `demo`, `ready` (its gates on the ground: their ground read), `ghost` (the ghost's place now, ECEF [m] — null when none, or not running), `lapTimes` [s]. (DS10b) `lesson` — the lesson flown (`controller/dronelesson.ts droneLessonState`), null without one: `id`, `title`, `step` (1…) of `steps`, `say` (what the step asks now), `done`, `marks` (0…100, null until done), `parts` (the marks' parts by name). (DS13) `altHold` — its ALT HOLD, null on a photo drone: `baro` (a barometer on its board: all but the tiny whoop), `switch`, `flying` (the mode Betaflight flies: armed, the switch on, the throttle raised since the arming), `targetH` [m over the ellipsoid: the height held, null unless flying], `climbMs` (the climb its stick asks [m/s]). |
| `__bh.drone.gimbal(deg)` | `string` | (DS7) The photo drone's gimbal set to `deg` (clamped −90…+60; the view's tilt, world-stabilised); keys ⇞ / ⇟, the pad's LT / RT. Refused on the FPV (« Not on an FPV drone: its camera's tilt is a setting (droneCamTilt) ») and for a value that is not a number. TARS: `drone` `gimbal` with `deg`. |
| `__bh.flypad.state()` · `__bh.flypad.connect(url?)` · `__bh.flypad.disconnect()` | `{ on, status, url, link, battery, states, axes, pressed }` · `boolean` · `boolean` | The Parrot Flypad read from Flypad Studio (`input/flypad.ts`, docs/HOTAS.md): `status` `off` · `connecting` · `server` (Flypad Studio answers, the pad not on it) · `connected`; `link` the server's own word for its pad; `battery` [%]; `states` received; `axes` and `pressed` (the standard mapping's) while live. `connect` turns `settings.flypad` on, at `url` when given (a `ws://` or `wss://` address kept in the browser, `kerr.flypad.url`; false otherwise); `disconnect` turns it off. Linked, it is the pad the game reads first. |
| `__bh.drone.altHold(on?)` | `string` | (DS13) Its ALT HOLD switch (Betaflight's, `drone/fc/althold.ts`) on or off, flipped when omitted (key T, the pad's RB): on, armed, the throttle raised once, the height it has held (Angle forced) — the throttle stick climbs or descends about its middle, up to 5 m/s. « No barometer on this drone's board: no ALT HOLD » on the tiny whoop; « A photo drone holds its height itself: no ALT HOLD switch »; a radio holding it says so. ⌫ cuts it (« altitude hold »). TARS: `drone` `althold` with `on`. |
| `__bh.drone.turtle(on?)` | `string` | (DS4) Its turtle's switch (Betaflight's crash flip) on or off, flipped when omitted (key G, the pad's B; a radio holding it: « On your radio: its turtle switch »). On, then armed upside down, the roll or pitch stick levers it over; off, disarmed. Set while armed: disarm and arm again. |
| `__bh.drone.solids(reach = 30)` | `DroneSolid[]` | (DS4) The world's solids within `reach` [m] of its centre — the same the drone collides with (`drone/world-colliders.ts`: the scene's trees and buildings' and bridge decks' leaves, the mesh cells' buildings) —, the nearest first: `kind` (`trunk`, `crown`, `building`, `deck` — a prism off the ground by more than 2 m), `mat`, `east`, `north` [m, its box's centre from the drone], `bottom`, `top` [m, the flight's local frame], `width`, `depth` [m], `dist` [m, from the drone's centre to its box]. Empty without the Earth's scenery. *Used in:* `drone-crash` |
| `__bh.drone.profiles()` | `string[]` | (DS6) The player's drone profiles' names (`drone/profiles.ts`, kept in the browser as `kerr.droneProfiles`: each a named copy of every drone setting, checked and repaired when read). |
| `__bh.drone.profile(op, name)` | `string` | (DS6) `"save"`: the drone settings now kept under `name` (trimmed, ≤ 40 chars; empty refused); `"load"`: a profile's taken into `__bh.settings` (rates and gains flown at the next frame, the airframe at the next relaunch); `"delete"`: forgotten. Says what it did. TARS: `drone` `profile_save`/`profile_load`/`profile_delete`. |
| `__bh.drone.importDiff(text)` | `{ said, taken, unknown, clamped, rejected }` | (DS6) A Betaflight CLI `diff` or `diff all` taken into the settings (`drone/bf-diff.ts`): the active profiles' rates, PIDs, filters, `rates_type`, `pid_process_denom`; what it does not name goes back to Betaflight's default, the airframe and camera kept; `unknown` (Betaflight settings the game does not model), `clamped` (out of range), `rejected` (lines not read); nothing taken from a text that is not a diff. TARS: `import_diff`. |
| `__bh.drone.exportDiff()` | `string` | (DS6) The settings as a Betaflight diff (only what differs from its defaults; master, `profile 0`, `rateprofile 0`; the airframe as comments). TARS: `export_diff`. |
| `__bh.drone.exportProfiles()` / `importProfiles(text)` | `string` / `{ said, imported, problems }` | (DS6) The profiles as a JSON file's text (`format: "kerr-drone-profiles"`, `v: 1`) and a file's profiles kept (one of the same name replaced; a later version, not ours or not JSON refused; a repaired profile said). |
| `__bh.drone.resetTuning()` | `string` | (DS6) Every drone setting back to its default (Betaflight's, the 5″'s). TARS: `reset_tuning`. |
| `__bh.drone.fly()` | `string \| null` | The drone taken by the pilot: set down on the Earth's ground 3 m before the camera (`settings.vessel` becomes `"drone"`) — or, parked within 20 km of the camera, taken where it stands. Null: done (or already flown); else why not — no craft flown, not on the Earth, its ground not loaded. |
| `__bh.drone.arm(on?)` | `string` | Its arm switch put on or off (flipped when omitted). On: « Drone armed », or why Betaflight will not (« … not armed: BOOTGRACE »), decided at its next loop. Raising the throttle in the same frame as arming makes it refuse (`THROTTLE`), as Betaflight does. |
| `__bh.drone.mode(m?)` | `string` | Its flight mode set: `"angle"` (it levels itself), `"horizon"`, `"acro"`; the next of Angle → Horizon → Acro when omitted (key F). (DS7) A photo drone: `"slow"`, `"normal"`, `"sport"`, `"atti"` (next: slow → normal → sport → ATTI); an FPV mode refused there, a photo mode refused on the FPV. |
| `__bh.drone.relaunch()` | `string` | Set down again where it was set down: disarmed at once, upright and still, a fresh pack, its timer at 0 (key ⇧X). (DS10) In a race: behind its start gate, the race again from its line (its ghost kept). |
| `__bh.drone.races()` | `{ id, title, place, brief, laps, gates, par, best, board, ghost }[]` | (DS10, 11 Dec 2026) The drone race courses (`drone/courses.ts`: `bourget` — six 2 m gates on Le Bourget's runway 07/25 —, `champ-de-mars` — five 1.5 m racing gates on the Paris lawns): their laps (3), gates, `par` (a gold lap [s], ESTIMATED), `best` (the local board's fastest lap [s] or null), `board` (its ten best laps, the fastest first: `lap` [s], `at`, `craft` — the preset that flew it; kept as `kerr.droneRaces`), `ghost` (the kept ghost's lap [s], `kerr.droneGhost.<id>`, or null). TARS: `drone` `races`. |
| `__bh.drone.race(id \| null)` | `string` | (DS10) A race begun on a course: the drone (flown first: `fly()`) set down behind its start gate, disarmed, a fresh pack; the clock starts at the start gate's line; the gates passed in order, forwards, inside their frame (one crossed outside: « Gate 2/6 missed · 0.4 m right — turn back for it », still to pass); each lap timed to the hundredth (its crossing read between two frames), said with its medal and its rank on the board; the laps flown: done. `null`: the race left (its gates gone). A course unknown, or no drone flown, says so. The Challenges panel's « Drone races » cards call the same. TARS: `drone` `race` (`course`), `race_stop`. *Used in:* `drone-race` |
| `__bh.drone.demo(on?)` | `string` | (DS10) The race's demonstration on or off (flipped when omitted): the course flown for the pilot through the drone's own radio — its sticks, its Angle and arm switches (`drone/racepilot.ts`) —, a prudent line (≈ 50 s a lap at Le Bourget); a stick touched or ⌫ hands it back (the throttle where it held it). Its laps are not on the board; its fastest may become the ghost. Refused without a race, and on a photo drone. TARS: `drone` `demo` (`on`). |
| `__bh.drone.lessons()` | `{ id, title, brief, mode, steps, graded, best }[]` | (DS10b, 11 Dec 2026) The drone lessons (`drone/lessons.ts`): `hover` (take off, hold your place 8 s, land, disarm), `square` (four gates on a 12 m square in Angle), `slalom` (five gates zigzagging in Horizon, flown once), `flip` (a whole roll in Acro at 10 m, back level), `land` (`graded`: the challenge — land on a pad 12 m ahead); their `mode`, their number of `steps`, `best` (the best marks kept, `kerr.droneLessons`, or null). TARS: `drone` `lessons`. |
| `__bh.drone.lesson(id \| null)` | `string` | (DS10b) A lesson begun where the drone is (flown first: `fly()`): set down there, disarmed, a fresh pack; its gates (a course of its own, `lesson:<id>`, judged as a race's but off the board and without a kept ghost) or its pad set round it, facing its nose; each step said and shown on the OSD, judged on the live flight, the next said at once; at its end its marks out of 100 (said, the best kept). Refused for a photo drone. A race begun, the drone left or `null` ends it; ⇧X (the relaunch) begins it again. The Challenges panel's « Drone lessons » cards call the same. TARS: `drone` `lesson` (`lesson`), `lesson_stop`. *Used in:* `drone-lessons` |
| `__bh.drone.radio()` | `DroneRadioState \| null` | (DS3, 10 Dec 2026) The FPV radio plugged in by USB (EdgeTX 1209:4f54, or a radio's name — `input/radio.ts isRadio`), null without one. `name`, `model`; `calibrated` (by the player in the controllers' screen — `ui/radio-panel.ts` —, kept as `kerr.radios` in the browser; else its preset: AETR, AUX1 arm 1700–2100 µs, AUX2 Angle 900–1300 · Horizon 1300–1700, AUX3 turtle 1700–2100); `channels` — each function (`roll`, `pitch`, `throttle`, `yaw`, then each switch range `arm`, `angle`, `horizon`, `turtle`) with its `axis` (CH = axis + 1), its reading `us`, a stick's `invert`, a switch's `range` [lo, hi) µs and `on`; `read` — what it commands now: `roll`, `pitch`, `yaw` −1…1, `throttle` 0…1, `switches` (`arm`, `angle`, `horizon`, `crashflip`) — read even while the controllers' screen holds it from the drone. While the drone is flown the radio's sticks replace the other inputs' and its switches own arm and mode: `arm()`, `mode()` and the keys U, F then answer « On your radio: its … switch ». *Used in:* `drone-radio` |

### `__bh.gis` → `GisApi` (object, `src/gis/api.ts`)

(6 Dec 2026) `show(layerId, true)` turns the layer's groups on too (their switches only, as QGIS does): before, a layer turned on under a hidden group stayed unseen.

The GIS viewer ([PLAN-GIS-VIEWER-AAA](PLAN-GIS-VIEWER-AAA.md), lot G1, 5 Dec 2026): WMS 1.1.1/1.3.0, WMTS, XYZ tiles and KML over the Earth, in the free camera without a craft. The same operations as the SIG panel (`ui/gis-panel.ts`) and TARS's `gis` tool, on one service (`gis/service.ts`); the project (sources, layers' visibility, opacity, order) is kept in IndexedDB `kerr-gis`. Ids: a source `s…` (from its URL or file name), a layer `<source>/<path>`, a feature `<layer>#<index>`. Places are geodetic WGS84 degrees, heights over the ellipsoid [m]. Text read from a service or a file (names, descriptions, attributes) is data, never markup.

| Member | Returns | What |
|---|---|---|
| `state()` | `{ sources, visible, selected, open, rev, marks, drape, models, lines, tracks, building, buildingTints }` | (PLAN-DRONE-AAA D1, 10 Dec 2026, branch `sig-drone`) `lines` — the lines at their height (the « gis lines » pass): `shown` this frame, `segs` and `veil` (the last frame's segments and curtain vertices), frames `drawn`; `tracks` — the timed tracks of the shown layers (a drone package's flights, a KML's gx:Track): `{ id, name, track, private }`, `track` `{ n, seconds, quality: { heights: exact/sea/ground, attitude, camera }, start (ISO UTC), vfov, gaps: [from, to][] }` or null while a KML track's heights wait for the geoid, `private` the package's flag (null: not a package). The project told shortly: each source (`kind`, `state` `reading`/`ready`/`error`, `error`, `access` `direct`/`proxy`, `notes` — what is not drawn —, its layer count), the layers shown (image or vector), the selection (name, props, description, `at`), whether the panel is open, the revision, the 3D marks drawn; `drape` (G2) — the ground drape: `shown`, its `levels` (their zooms, finest first), pictures `made` / `partial` (a tile still coming) / `lastMs`, `tiles` `{ loaded, failed }`, `uploads`, frames `drawn`; `models` (G4-3D) — the 3D objects: meshes `made`, `failed`, instances `drawn`, `placed` (each drawn one: `{ id, lat, lon, h }`, h over the ellipsoid); `building` (G5) — as `building()`; `buildingTints` — `{ kept, drawn, stale, far }`: the buildings' tints kept (the renderer's, by J8 cell and rank), drawn now near (their near cell resident, of their generation), left for another generation, drawn now far (2nd lot: their far cell drawn — its record's last word, `farTintWord`) |
| `open(on = true)` | `string \| null` | opens (or with `false` closes) the panel; a reason when refused (a craft out with « GIS data » off: « turn GIS data on, or stow the craft (K) »; with it on the panel opens, and what moves the free camera — `goto`, `place`, `frame` — is still refused in flight) |
| `add(url, opts?)` | Promise<`{ id, kind, format, title, state, error, access, notes, opts, attribution, layers }`> | (E4, 6 Dec 2026: `opts` the import's — `kind` forced (`wms`, `wmts`, `xyz`, `wfs`, `kml`, `geojson`, `gpx`, `csv`, `model`), `title`, `proxy` (through `/gis-proxy` at once, no direct try), `wms` `{ version, format, style, crs, time }`, `xyz` `{ minZ, maxZ, subdomains, size 256 \| 512, credit }`, `wfsType` (a WFS's feature type: its GetFeature in 1.0.0, GeoJSON, ≤ 20 000); a GPX or a CSV of places — lat/lon by their names or a WKT column — seen in the answer is read as GeoJSON, `format` says which; a WFS's capabilities added without a type: an error naming its types; all kept with the project) a source added by its URL (a GetCapabilities or a service endpoint, a WMTS, an XYZ template with `{z}/{x}/{y}`, a KML, a KMZ, a GeoJSON — G4; a 3D model's file `.glb`, `.gltf` — its buffers and pictures beside it on its server, put inside it before it is read — or `.dae`: put where the view looks, its file kept with the project and read again after a reload, offline the kept bytes — G4-3D, 5 Dec 2026); asked directly, through `/gis-proxy` when CORS or `http://` forbids it. A service exception sent with HTTP 200 is an error |
| `addKml(name, text)` | Promise<same> | a KML document added as if its file had been chosen. For a Model placemark, ExtendedData `building_mask=off` keeps the native buildings. The value `foot` uses the ground-contact vertices of a standing model to mask only its base. The default uses the model's full outline. |
| `addFile(name, data, opts?)` | Promise<same as `add`> | (E4: GPX, CSV of places, WKT lines too, by extension or content; `opts` `{ kind, title }`; rows without a place said in `notes`) (G4, G4-3D) a file added as if chosen: KML or GeoJSON text, a KMZ's bytes, or a 3D model alone (`.glb`, `.gltf`, `.dae` — kind `model`: put on the ground at the view's centre, an error when no ground is there) (`ArrayBuffer`/`Uint8Array`, read as hostile: paths leaving the archive, bombs, lying headers refused with the reason) |
| `links()` | `{ id, href, state, depth, error }[]` | (G4) the KML network links followed: `idle` (waiting for their Region on screen), `loading`, `ready`, `error`; their documents never kept in the project (read again when wanted) |
| `remove(sourceId)` | void | a source and its layers forgotten |
| `sources()` | rows as `add` | (E4) every source with its `format`, import options and credit |
| `wfsTypes(url, proxy = false)` | Promise<`{ title, version, json, access, types }`> | (E4) a WFS's capabilities read: its feature types (`name`, `title`, `box`), the GeoJSON format it announces (null: none) |
| `addText(text, opts?)` | Promise<same as `add`> | (E4) text pasted — GeoJSON, KML, GPX, a CSV of places, WKT lines — found by itself or `opts.kind`, added as a document (`format` `text` for GeoJSON/KML), under `opts.title` |
| `wmsOptions(sourceId, w?)` / `xyzOptions(sourceId, x?)` | options \| null | (E4) a WMS's (`version`, `format`, `style`, `crs`, `time`) or an XYZ's (`minZ`, `maxZ`, `subdomains`, `size`, `credit`) options set when given — its tiles asked again — and returned; kept with the project |
| `tileUrl(layerId, z, x, y)` | string \| null | (E4) a layer's tile request as the drape asks it: what an option changes |
| `sketch()` | `{ items, draw, vertexMode, grab }` | (E5, 6 Dec 2026) « Mes croquis » — the player's sketches, a GeoJSON source `sketch` kept with the project: each item `{ i, id: "sketch/g#i", kind: point \| line \| area, pts: [lon, lat][], props }`; the draft (`mode`, its vertex count), whether vertices are being moved, the vertex grabbed |
| `draw(mode)` / `drawAdd(lat, lon)` / `drawFinish()` | mode / index \| null | (E5) a kind to draw (null: off — the measure off with it), a vertex added as a click on the ground would (a point made at once), the draft made (2 vertices for a line, 3 for an area): its index, named « Point n », « Line n », « Area n », selected |
| `vertexMode(on)` / `vertexClick(lat, lon, tolM = 30)` / `moveVertex(item, vertex, lat, lon)` | on / `grabbed` \| `moved` \| `none` / boolean | (E5) moving vertices as the panel's ✥: a click grabs the vertex within `tolM` (its sketch selected), the next puts it there; or a vertex put directly |
| `sketchProps(item, props)` / `deleteSketch(item)` / `undoSketch()` | boolean | (E5) a sketch's attributes replaced (keys ≤ 64, values ≤ 2 000 characters, 100 at most), a sketch deleted, the sketches' last change undone (50 kept) |
| `flight(on?)` | `{ on, flying, layers: { id, title, flight, shown }[] }` | (V1) « GIS data »: the project's layers drawn with a craft too (aircraft, spacecraft, space) — `settings.gisFlight`, kept with the player's settings, the top bar's button `topbar-gis-flight` (lit: `active`) —, set when given; whether a craft flies now; the top layers, whether each is drawn in flight (its ✈) and shown now. Off with a craft: no drape pass, no 3D objects, no marks |
| `layerFlight(layerId, on)` | boolean | (V1) a layer drawn in flight or not — its ✈ in the explorer (`gis-flight-btn`), a group's for its layers; read only while a craft flies; kept with the project (`GisLayer.flight`) |
| `exportLayer(layerId, format)` / `lastExport()` | `{ name, text, type } \| null` / `{ name, bytes } \| null` | (E5) a vector layer (its sub-layers too) written as GeoJSON or KML 2.2 (attributes as ExtendedData, every digit of the coordinates: read back to the same doubles) — what the panel's ⤓ downloads; the panel's last download |
| `layers(sourceId?)` | `{ id, name, title, parent, visible, shown, opacity, image, queryable, features, box }[]` | the layers, of one source or all; `shown` with their parents |
| `show(layerId, on = true)` · `opacity(layerId, v)` · `move(layerId, by)` | void | visibility (a WMS/WMTS group cascades), opacity 0–1, drawing order |
| `show(featureId \| featureIds[], on = true)` · `hiddenFeatures()` | `boolean` · `string[]` | (10 Dec 2026, branch `sig-drone`, Sam: « afficher/cacher chaque objet dans le kmz ») one feature of a document — a drone package's track, a photo, a scan; a KML's placemark — or several, shown or hidden by its own switch (the explorer's checkbox on its row, « Toutes ses photos / objets 3D / traces » for a layer's kind, TARS's `show` with `id` or `ids`: one action, `GisService.show`); false if an id is neither a layer nor a feature (none changed). A feature hidden is not drawn (`shownFeatures`: lines, photo frames, 3D objects), not a track to play (▶ refused: « not a timed track shown »; playing, stopped at the next frame: `why` « its track gone or hidden »); shown again, its layer and groups are switched on. Kept with the project (`GisProject.hiddenFeatures`), forgotten with its source. `hiddenFeatures()`: the ids hidden. *Used in:* `tests/gis-feature-switch.test.ts`, `track-play-explore` (TRK-8) |
| `drapeTarget(layerId, target?)` | `"ground" \| "roofs" \| "decks" \| null` | (G5, 4th lot) what a layer is draped on — the ground (default), the buildings' roofs (their faces turned up), the bridges' decks —, set when `target` is given (kept with the project; its children unset follow it); the target in force (its own, else its parent's), null for an unknown layer or target. `layers()` rows carry it as `drape`; `state().drape.targets` the targets drawn. TARS: `gis` `target`. *Used in:* `gis-buildings` (steps 9, 10) |
| `buildingBack()` | `string \| null` | (G5, 5th lot) « Back to the building » (the card's ⌖, TARS `gis` `back`): the free camera 200 m south of the building selected, 120 m up, looking at it — from its card's place, else the one kept with the project; why not (no building, its place not known yet), or null. *Used in:* `gis-buildings` (step 11: back from Lyon) |
| `state().kept` | `{ selected, joins, restored } \| null` | (G5, 5th lot) what the project keeps of the game's buildings (`gis/building-keep.ts`, written as they change): `selected` its J8 cell, rank, generation, source and place `at`; `joins` each layer joined `{ layerId, by, field }`; `restored` what was put back after the project was read (`selected`, `joins` count, `failed`). A kept selection whose cell was made again since is put back with its card stale and its tint not drawn. |
| `animations(featureId?)` | `AnimRow[]` | (G4-3D, animations — `gis/models3d.ts`) the animated 3D objects made (one's, or all): `{ id, name, clips: { name, duration }[], groups, settings, from, running, drawn, posed }` — `settings` `{ clip (index; null all), mode loop/once/pingpong, speed, trigger always/near/select/manual, near [m], playing, t [s] }`, `from` `player` (set and kept with the project) / `attributes` (the feature's `animation`, `animation_mode`, `animation_speed`, `animation_trigger` — `near:200` —, `animation_near`) / `default` (all clips looping, always); `running` its clock ran at the last frame; `drawn` its maps written at the last frame; `posed` the frames whose maps were made again. *Used in:* `gis-anim` |
| `animate(featureId, patch)` | `AnimRow \| string` | (G4-3D, animations) an object's animations set — `clip` (index, name; `null` all), `mode`, `speed` −10…10, `trigger`, `near` 1…100 000 m, `playing`, `t`; `restart: true` back to its start; `reset: true` its own settings again —, kept with the project; a clip or mode changed starts it over unless `t` is given; why not (unknown feature, not made yet, no animation, a wrong value). A « once » clip plays forward while its trigger holds and back to its start once it lets go; the clock stops while the game or its time is paused. The card's controls and TARS `gis` `animate` call it. *Used in:* `gis-anim` |
| `track.list()` · `track.active()` | `TrackPlayRow[]` · `TrackPlayRow \| null` | (PLAN-DRONE-AAA D2, 10 Dec 2026, branch `sig-drone` — `gis/track-playback.ts`, the one authority of the layer's ▶, the card and TARS) the timed tracks shown, each one's playback; the one shown now. A row: `{ id (its feature), name, state idle/preparing/playing/paused/ended/refused, why (refused: the preparation's reason; since D6, idle after a stop the player did not ask: « the GIS hidden », « the camera taken off the drone (on …) », « its layer removed », « its track gone or hidden » — its own switch off: `show(featureId, false)`), t [s], duration [s], settings { t, speed, loop, view gimbal/around/chase/tower, flightTime }, missing (what the preparation left when it gave up waiting), pose { lat, lon, h (ellipsoid), agl, gs [m/s], yaw, pitch, roll, gap } \| null }`. *Used in:* `drone-play` |
| `track.play(featureId?)` · `pause()` · `stop()` | `TrackPlayRow \| string` · `TrackPlayRow \| null` · `void` | (D2) ▶ on a track (none: the first shown): the scene near it prepared (`studio/readiness.ts prepareRoute`, given up after 45 s), then played; the camera put on the drone — the subject `drn:<feature>` — in the view chosen (not while a craft is flown: the drone flies in the airspace, Sam's S12); another track's playback stopped first. `pause` ⏸ (preparing: cancelled). (D6, 10 Dec 2026: ▶ prepares only a playback that starts again — idle, ended, refused —; paused or playing, it goes on, the camera put back on the drone.) `stop` — as ⌫ (the free camera's `stopCinematic`, a craft's `releaseControls`) — the camera left where it stands, the target before it given back, the player's field back. The clock: the game's, at most 0.25 s a step, × its speed, stopped while the game or its time is paused. (D6, 10 Dec 2026 — `gis/drone-session.ts`, the playback's one owner with the camera and the clock:) stopped at the next frame when the GIS is hidden (a craft without « GIS data », no layer, the GIS on another body) — no drone published then —, when its layer is removed, or when the camera the playback put on the drone is taken elsewhere (not while a craft is flown: it stays with the craft); stopped, the scene's date « heure du vol » moved given back, and the view about a subject it set given back unless the player chose another. Its states: the machine `src/verify/machines/track-play.ts`; its sequences: the explorer `tests/verify/track-play-explore.test.ts` (TRK-1…7). *Used in:* `drone-play` |
| `track.seek(t, featureId?)` · `track.set(patch, featureId?)` | `TrackPlayRow \| string` | (D2) on the track given, else the one playing, else the first shown — the time dragged (clamped to the flight; ended dragged back: paused); the settings — `speed` 0.25/0.5/1/2/4/8, `view` gimbal/around/chase/tower/director (chosen again: the camera put back in it, the head's turn given back; `director` (D2c) cuts between the four by what the next 3 s of the flight hold — the gimbal at nadir: gimbal, a turn over 30°: around, over 6 m/s: chase, a climb over 5 m: tower, else in turn, never the same twice — every 3.2–5 s of the flight, the replay's rhythm; the row's `shot` the view now, `cuts` the cuts made), `loop`, `flightTime` (the scene's date follows the flight, jumped when 1 s or more off), `t` — checked, kept with the project (`trackPlays`). The gimbal's view: the camera 8 cm under and 10 cm ahead of the drone's centre on the gimbal's axes, its field the drone's (`vfov`, `aspect`: the picture's width kept), a drag turns the head; the track's own curtain left out there and its line faded within 30 m. The views about it (around — the rig no nearer than 2.5 m for a `drn:` subject —, chase, tower) frame the drone's model (`gis:drone-model`, drawn at the playback's pose, hidden at the gimbal); the curtain left out while it plays. *Used in:* `drone-play` |
| `photos.list()` | `PhotoRow[]` | (PLAN-DRONE-AAA D3, 10 Dec 2026, branch `sig-drone` — `gis/photo.ts`, main.ts `photoLook`) the photos of the shown layers (a KML `PhotoOverlay`, a drone package's pictures): `{ id (its feature), name, pose { lat, lon, h (over the ellipsoid), yaw, pitch, roll, vfov, aspect, source package/kml, time, notes } \| null (null: its KML heights wait for the geoid's map), frame (its frame's distance ahead [m]), picture (read) }`. The pose is the package's manifest's when the photo is one of its (exact), else its KML's (absolute: over the sea + N EGM2008; relative: over the ground; tilt − 90 the pitch; the ViewVolume's field, made symmetric). Each photo within 3 km (16 at most) is drawn in the `gis lines` pass: its picture as a frame ahead, a white line round it and from its camera to its corners. *Used in:* `drone-photos` |
| `photos.view(id, { opacity?, wipe? })` · `photos.set({ opacity?, wipe? })` · `photos.close()` | `string \| null` | (D3) « Voir depuis la photo » — the card's button, TARS's `gis photo` —: a drone played stopped, the free camera placed at the photo's pose (`placeEye`), its field the photo's (its whole picture in the window: its vertical field where the window is wider, else widened), the photo over the view (`ui/photo-view.ts`: fitted whole, opacity 0…1 — default 0.5 —, a curtain 0…1 from the left); `set` its opacity and curtain; `close` (✕, Escape) the field before given back. While seen from a photo, no photo's frame is drawn and no track's curtain (since 10 Dec 2026: the others' pictures and rays, and the flight's orange veil, stood in the view compared with it; `state().drawn` 0); the tracks' lines stay. Why not, or null. *Used in:* `drone-photos`, `drone-scan` |
| `photos.frame(id, m)` · `photos.state()` | `string \| null` · `{ viewing, opacity, wipe, box, drawn } \| null` | (D3) a photo's frame's distance ahead (2…500 m; the card's slider), kept for the session; the photo seen from, its overlay's box in the window (CSS px), the frames drawn last frame. *Used in:* `drone-photos` |
| `agedKept()` | boolean | (G5, 5th lot — a test's injection) the kept selection's generation made one older, as a project kept before its cell was made again: after a reload its card says it stale. *Used in:* `gis-buildings` (step 11) |
| `kindGrid(nx = 32, ny = 18)` | Promise<string[]> | (G5, 4th lot — a measure) what the raster drew on a grid of nx × ny points of the view (row by row, each at its cell's centre): each point's kind as `surfaceAt`'s (`ground`, `building`, `bridgeMesh`, `bridge`, `tree`, `box`, `none`…), the visibility target read once (`renderer.surfaceKindGrid`). *Used in:* `gis-buildings` (where the drape's layers land, by kind) |
| `find(q, max = 50)` | `{ id, name, layer, type, at, shown }[]` | features by name or attribute; `shown`: drawn now (its own switch on, its layer shown) |
| `select(featureId \| null)` | void | the selection (its card in the panel, cyan on the map and in 3D) |
| `goto(id)` | `string \| null` | « Aller à »: the free camera framed on a source, a layer or a feature (its box and heights, the relief's highest kept clear); a reason when refused |
| `camera()` | `{ p0, right, up, fwd } \| null` | the view's camera in the Earth-fixed axes (its place [m], its unit axes) — as the drape and the 3D objects get it; null away from the Earth |
| `look(from, aim)` | `string \| null` | (G4-3D) the free camera put at `from` looking at `aim`, each `{ lat, lon, agl }` (° and metres over the ground there); a reason when refused |
| `modelsWorker(on?)` | boolean | (a measuring lever, G4-3D 8th lot; true) a 3D model's file read and its vertices made in their worker (`gis-model-worker.js`, `gis/model-work.ts`) — false: on the page's thread, as before; no argument: as it is. *Used in:* `gis-eiffel` (step 8b: the page's long tasks while the tower loads, thread against worker) |
| `pick(lat, lon, tolM = 50)` | `{ id, name }[]` | the features shown near a place, nearest first |
| `info(layerId, lat, lon, z = 15)` | Promise<string> | a queryable WMS layer asked what is there (GetFeatureInfo, as text) |
| `flush()` | Promise<void> | waits for the project to be written (before a reload) |
| `examples(body?)` | `{ id, body, title, credit, defaultOn }[]` | Shipped GIS examples, optionally filtered by body. `defaultOn` marks the Eiffel Tower, Cranes of the World and Monuments of the World (`world-monuments`, docs/MONUMENTS.md), which load on first use while preserving later hide and remove choices. `osm-tower-cranes` adds the offline Cranes of the World collection and starts at Hirtshals. In a selected crane’s props, `model_shape`, `model_form_source`, `model_paint_source`, `model_height_m` and `model_reach_m` report the representation and its provenance. Use `find` with its OSM ID (`4762276268`), then use the feature ID with `animations` or `animate`. |
| `example(id)` | Promise<`string \| null`> | one example shown and looked at from its view, reusing its installed file or importing it into the project; its source's id, null when unknown |
| `body(b?)` | `"earth" \| "moon" \| "mars"` | (LM0, 6 Dec 2026) active planetary body for the GIS viewer; set when given (switches explorer, drape, marks, 3D models, sketches, measures and 2D Atlas) |
| `catalogue(body?)` | `{ id, body, theme, title, url, layer, why, credit, place, sourceId }[]` | (6 Dec 2026, LM4) the catalogue of public layers on the web (`src/gis/catalogue.ts`: 36 Earth + 11 Moon + 13 Mars), optionally filtered by `body` (`"earth"`, `"moon"`, `"mars"`) |
| `fromCatalogue(id)` | Promise<`{ sourceId, why }`> | an entry added as its « Add » does (or found among the sources: the same URL), titled and credited from the catalogue, its layer shown alone in its source (its groups turned on), the free camera put over its place (`lookOver`); `why` null when done, else why not (unknown id, not read, a layer gone from the service) |
| `order(ids?)` | `{ id, title, kind, shown, opacity }[]` | (E1, 6 Dec 2026) the layers of the order, **top first**: image layers and vector documents (a KML, a GeoJSON, a model: their root layer; a folder's features drawn at their document's place); a hidden one keeps its place; one shown that is not in it yet is drawn on top. With `ids` (top first) the order set whole, the others kept under. Kept with the project. The drape draws them in this order, each at its opacity × the GIS's (a vector document drawn whole on a picture of its own, then laid at its opacity) |
| `reorder(layerId, top)` | boolean | (E1) a layer of the order put at a place (0: the top) — the « Order » tab's drag and its Alt+↑/↓; false when not a layer of the order |
| `unlist(layerId)` | boolean | (E1) a layer taken out of the view: hidden and out of the order (its source stays; shown again, it comes back on top) |
| `globalOpacity(v?)` | number | (E1) the whole GIS's opacity 0…1 (the drape and the points' lights), set when given; kept with the project (`GisProject.opacity`) |
| `solo(layerId)` | boolean | (E1) a layer shown alone: every other layer of the order hidden (its groups turned on) |
| `style(layerId, patch?)` | `{ layer, style, legend, fields, kept, features, labels } \| null` | (E2) a vector document's look (its root's; `gis/style.ts` LayerStyle: `line`, `lineWidth`, `fill`, `fillOpacity`, `filled`, `pointColour`, `pointSize`, `label` — an attribute or `name` —, `by` `{ field, mode: classes \| ramp }`, `filter` `{ field, op: = != < > <= >= contains !contains, value }`), changed first when given (merged; a key at null or "" taken off; `null`: its own look again), kept with the project. Every reader gets the features as styled and filtered (`GisService.shownFeatures`): the drape, the 3D marks, the 2D map, the picker, the search, the attribute table. `legend`: the classes (value, colour — Tableau 10 by frequency —, count) or the ramp's range; `fields`: its attributes, the most common first; `kept`/`features`: the filter's count; `labels`: its first kept features' labels. Null when not a vector layer |
| `selection(ids?)` | string[] | (E3, 6 Dec 2026) the features selected, in the order chosen (the last one's card shown), set when given (unknown ids left out). A click selects one; Shift + click adds one, or takes it off (`toggleSelect`); the card lists the selection when it holds several |
| `toggleSelect(featureId)` | boolean | (E3) a feature added to the selection, or taken off when in it (Shift + click) |
| `frame(ids)` · `frameSelection()` · `frameAll()` | string \| null | (E3) the free camera framed on several sources, layers or features together (their boxes and heights), on the selection, on every layer of the order shown: why not, or null. Each move keeps the view it leaves for `stepView(-1)` |
| `gotoPlace(lat, lon, dist = 3000)` | string \| null | (E3) the free camera `dist` m south of a place, looking at it (the panel's box: coordinates in decimal or DMS, else a feature by name, else an address — Photon, Nominatim) |
| `stepView(dir)` · `viewSteps()` | string \| null · `{ back, forward }` | (E3) the view before the last move (−1) or after it (+1), a browser's history (50 kept; a new move forgets what was ahead) |
| `views()` · `saveView(name)` · `gotoView(name)` · `dropView(name)` | `{ name, lat, lon, hM, aimLat, aimLon, aimH, … }[]` · … | (E3) the named views, kept with the project (`GisProject.views`): the free camera's pose kept under a name (a name taken: replaced), gone back to, forgotten |
| `pose()` | Framing \| null | (E3) the free camera's view now: its place and height over the ellipsoid, a point 1 km ahead looked at; null out of the free camera |
| `measure(mode?)` · `measureAdd(lat, lon)` · `measureUndo(all?)` | `{ mode, points, length, area, pts }` | (E3) the measure: `distance`, `area` or null (off; its points forgotten when the kind changes), set when given; a click on the ground adds a point. On the WGS84 ellipsoid (`gis/measure.ts`): a path's length by Vincenty, an area on the authalic sphere (exact for edges along parallels and meridians) and its perimeter [m, m²]; drawn on the drape and the 2D map |
| `pointer()` | `{ at, text, copied, measure } \| null` | (E3) the explorer's foot: the ground under the pointer [°] (read at most 8 times a second) and its text, the text last copied (⧉), the measure's text |
| `panel(patch?)` | `{ dock, x, y, w, h, card, folded, tab, rect } \| null` | (6 Dec 2026) the explorer's geometry — docked on the right or free, its place and size [CSS px], the card's height, folded to its head, the tab (`layers`, `order`, `catalogue`, `objects`) — and its rectangle as drawn (null: closed); set from a patch first. Kept in the browser (`localStorage` `gis.panel.v1`, a convenience) |
| `extent(featureId)` | `{ rings, hLow, hHigh } \| null` | a 3D object's extent once made: its outline on the ground (lon, lat [°] — a model's footprint hull, an extrusion's outer rings) and its heights over the ellipsoid [m]; what « Aller à » frames, what masks the game's buildings; null before it is made |
| `buildingAt(fx, fy)` | Promise<`{ kind, leaf, building } \| null`> | (G5) the game's building at a place of the view (fractions of its width, height): the pixel's kind (`surfaceAt`), its leaf, and `building` `{ x, y, rank, generation, source, leafAt }` — its J8 cell (z 15), its rank there, the cell's generation and source — for a near mesh cell's building (`NearMeshes.buildingOfLeaf`; `leafAt` its leaf's record) or, since the 2nd lot, a far one (its record in the identity word: `BuildingFar.buildingOfRecord`; `leafAt` −1) — the same cell and rank near and far; null otherwise (the near scene's own buildings carry no source identity) |
| `selectBuilding(pick \| null)` | Promise<row> | (G5) a game building selected as a click on it (the panel's card, an amber tint on its walls and roof wherever its near cell is drawn — kept through the cell's eviction —; any GIS feature let go) or let go (null); the row of `building()` once its card is read |
| `building(props = false)` | `{ pick, read, state, source, cleabs, rnb, stale, key, keyed, cellGeneration, tileGeneration, props, error } \| null` | (G5) the building selected: its pick; its card (`gis/buildings.ts` `resolveBuilding`) once `read` — `state` `ok` (its J8 record's rank and key agree with the BD TOPO tile's building there: its full `cleabs` hashed gives the key), `moved` (the tile changed: found elsewhere by its key — `stale`), `ambiguous` (its key shared by several: a collision — none chosen), `missing`, `unsourced` (no cell kept, or a source without attributes: Overture, OSM, Luxembourg's); its RNB ids (`identifiants_rnb`), the tile ranks with its key (`keyed`), the attributes' count — with `props` true, `attributes` (the tile's, as text) |
| `buildingGrid(nx = 32, ny = 18, box?)` | Promise<`({ fx, fy, x, y, rank, far } \| null)[]`> | (G5 — a measure) the game's buildings on a grid of nx × ny points of the view (row by row, each at its cell's centre), or of the window `box` = [fx0, fy0, fx1, fy1] (fractions of the view; nx × ny as its pixels: read pixel by pixel): each one's J8 cell and rank, whether from the far layer, or null — the visibility target and identity read once. *Used in:* `gis-buildings` (two adjoining buildings found; from 3 km, A's pixels at the view's centre; the tint's pixels judged at their points) |
| `joinBuildings(layerId, { by?, field? })` | Promise<`{ layer, by, field, counts, left, legend, ms, hits } \| null`> | (G5, 3rd lot) a vector layer joined to the game's buildings (`gis/building-join.ts`): each feature by its BD TOPO `cleabs` (an attribute with that form), else its RNB id (an attribute named for it), else its place (`by`: `auto`, `cleabs`, `rnb`, `space`) — the key finds the J8 records, the tile read again checks the full cleabs at the record's rank; a place on one footprint (the tile's outlines), an area holding several buildings' middles: ambiguous. Coloured by `field` (numbers — 80 % of the values — a ramp min → max; else up to eight classes, the rest grey), else each feature's fill, else one cyan; the selection's amber over the joins', a later join's over an earlier one's (`BuildingPaint`). `counts`: `ok`, `ambiguous`, `missing`, `stale` (the source has it, not where the drawn cell says), `nocell`, `unsourced`, `coloured`; `hits`: each feature's `{ feature, by, state, pick, cleabs, candidates, keyed, colour }` — only `ok` colours. Kept with the project since the 5th lot and joined again when it is read (`state().kept`). TARS: `gis` `join` / `unjoin`. *Used in:* `gis-buildings` (step 8) |
| `clearJoin(layerId)` / `joins(layerId?)` | true / rows | (G5, 3rd lot) a layer's join taken off (its colours with it); the joins kept — a layer's with its `hits`, else all shortly (also `state().joins`; `state().paint` `{ selected, joined, joins }`: the buildings coloured by the selection, by the joins) |
| `injectKeyCollision(a \| null, b?)` | boolean | (G5, 3rd lot — a test's injection) the cleabs `a` given `b`'s key in the joins that follow (null: none) — a hash collision made in the scene. *Used in:* `gis-buildings` |

`state().models` (G4-3D): `{ made, failed, drawn, pictures, placed, masks, masked, overgroundRemasked, overgroundCutWrites, resourcesKept }` — meshes made and failed, instances drawn, the picture array's use, each drawn object's anchor, the outlines masking the game's buildings now, the J8 buildings left out under them (`{ near, far, farLamps, nearLamps, turbines, trees }`: mesh cells, far records, and the street lamps — far cells, the scene's —, wind turbines and the forest's tree candidates left out there), and the relief tiles put again since the start because a mask changed (their far levels' overground — the IGN's surface model, z ≤ 13 — cut under the masks: `earth-tiles.ts` `remaskOverground`, `building-masks.ts` `overgroundCut`), and the tiles written with their overground cut since the start (those put again and those that came after the mask). `work`: the models' jobs since the start (`{ worker, inline }`: a file read or its vertices made in the worker `gis-model-worker.js` — G4-3D, 8th lot, `gis/model-work.ts` —, or on the page's thread for want of it or by the lever below). `resourcesKept`: the remote files of models (a KML by URL's `.dae`, `.glb`, their pictures) read from the project's store for want of their server since the start — each one read online is kept beside its source (`GisService.resourceBytes`, ≤ 64 MiB a file, IndexedDB key `<source>#r:<url>`) and dropped with it (`remove`). A picture neither in the file, its KMZ, on its server nor kept is said on its source (`notes`: « models: picture … missing (drawn in its material's colour) ») and takes no layer.

```js
const s = await __bh.gis.add("http://localhost:4790/wms?SERVICE=WMS&REQUEST=GetCapabilities")
__bh.gis.layers(s.id).filter((l) => l.image)
__bh.gis.goto(s.id)
```
*Used in:* `tests/gis-service.test.ts` (the service underneath).

### `__bh.pwa` → `Pwa` (object, `src/pwa.ts`)

The page's Service Worker (the offline cache, PLAN-MONDE M1). It is registered only when the page allows it: not in the e2e tests unless `App.boot({ sw: true })` (adds `&sw=1`), not on the dev server's reload, not on the benchmark page (`#bench`). Entries below.

### `__bh.pwa.ready()` → Promise<boolean>

Resolves to `true` once the worker controls the page (on a first visit, after its `controllerchange`). The shell's warm-up (every resource fetched once more through the worker) only *starts* then, in idle time: it is not guaranteed in. `false`: not registered on this page (the dev server, an e2e page without `sw: true`) or the registration failed.

```js
await __bh.pwa.ready()
```
*Used in:* `tests/e2e/pwa.e2e.test.ts`.

### `__bh.pwa.stats()` → Promise<{ build, shell, tiles, tileBytes, tileBudget, zoneTiles, zoneBytes, kinds, served } | null>

The cache's figures: the build's id, the shell's number of files, the tiles cached and their bytes against the budget; the offline zones' tiles and bytes (`kerr-zones-v1`, out of the budget); `served` — `{ zone, lru, network }`, the tiles the worker answered since it started from a zone, from the budgeted cache, from the network (a flight within a zone: `network` unchanged), with `kinds` by kind, `recent` (the last 64 URLs asked of the network) and `rangesCut` (the archives' — Overture's — byte ranges cut before their end, the asker gone: not kept, the last 32) and `geopf` (CM2: the Géoplateforme's answers by service — `wms-r`, `wmts`, `tms`, `other` —, each `{ sent, limited, refused, retried, gaveUp, waitMs, waitMax, inflightMax }`: requests sent, 429s, other refusals by status, asked again after a 429, 429s left to the page, the wait in the worker's budget before sending (total, longest, ms), the most Géoplateforme requests in flight when one was sent); `kinds` — by kind (`pwa/rules.ts` tileKind: `relief` the IGN's 256² grids, `relief512`, `mesh` swisstopo's, `terrarium`, `imagery`, `overture` its buildings' ranges, `overture-base` its base theme's — turbines, pylons —, `overture-list`…), `{ lru, lruBytes, zone, zoneBytes }`, the tiles and the bytes kept, the relief's grids packed (`pwa/relief-codec.ts`, I8c: each height to the centimetre, served again as float32 — such a response carries `x-kerr-codec: krh1`). `null` when the worker does not answer (3 s).

```js
(await __bh.pwa.stats())?.tiles > 5
```
*Used in:* `tests/e2e/pwa.e2e.test.ts`.

### `__bh.pwa.clearTiles()` → Promise<void>

Empties the tiles' cache (the terrain tiles the worker kept). Used by a test that starts from an empty cache.

### `__bh.pwa.setBudget(bytes)` → Promise<void>

The tiles' cache's budget (Settings › Offline: 1, 3, 10, 30 GB since 4 Dec 2026 — before, 300 MB, 1 GB, 3 GB; a player's earlier
choice kept): kept by the worker across its restarts (its IndexedDB `meta` store), the least recently served tiles beyond it evicted at
once; `stats().tileBudget` reads it back. Until one is chosen, `defaultTileBudget` (`src/pwa/rules.ts`): the largest of 1, 3, 10 GB
within a quarter of the site's storage quota. Setting it asks the storage to persist (`navigator.storage.persist`; Chromium also at
start).

### `__bh.pwa.zones` → Zones \| null (`src/pwa-zones.ts`, I8a)

The offline zones, once the worker is in (null before, or without one). A zone: every tile the game's windows would want with the camera anywhere in a disc, to its profile's levels (`system/zones.ts`: `airport` — relief z 17, orthophotos z 18 —, `low` 16/17, `valley` 15/16, `overflight` 14/15), as chains of fetches (a source's fallback asked only where the one before falls short), the sources and the detail's reach of the moment kept in its record. Fetched by the worker 64 chains a batch, 16 at once, waiting while the game streams its own tiles; resumed after a reload. A batch with no answer within 120 s is asked again at the end and the next one goes on (11 Nov 2026: one slow IGN batch had stood the download paused for good); three in a row pause it (no worker). The player's screen: Settings › Offline (`ui/settings/offline.ts`, I8b).

| member | → | what |
|---|---|---|
| `estimate({ lat, lon, radiusKm, profile, coreKm?, corridor? })` | `{ chains, urls, bytes, seconds, meshes }` | what it would hold, its size by the kinds' means, its download time (`system/zones.ts` zoneDuration: the Géoplateforme's chains ~4.6 a second — measured 11 Nov 2026 —, the rest 35 chains a second, the two at once); `meshes` (PLAN-J8 J8-8): a corridor's near mesh cells — within `MESH_NEAR_M` of its track — `{ cells, bytes }`, counted in `bytes` and `seconds` already at an estimated 1.5 MB and 0.71 s a cell (measured in a zone: the Paris corridor's 199 cells, 298 MB, 142 s) (Paris's centre 2.5 MB, Toulon's 0.9 MB — `mesh-cells.ts` `MESH_CELL_BYTES_EST`; the J8-A Paris corridor: 199 cells, ~300 MB) |
| `add({ name, lat, lon, radiusKm, profile })` | Promise<id \| null> | added (the storage asked to persist), its download started. Its sources the settings' now and — PLAN-J8 J8-A, the offline relief's rule (17 Nov 2026) — `seaCheck`: whether its disc touches the sea (`zones.ts` `zoneTouchesSea`, the ground's relief less the geoid's N within 0.5 m, unknown: yes), judged once here; a zone on the coast holds RGE ALTI beside the LiDAR at z ≥ 16 (the game's check of the LiDAR — the Calanques' — kept offline); elsewhere, offline, the Service Worker answers a RGE ALTI it lacks beside a LiDAR it holds with a 404 at once (`pwa/rules.ts` `lidarTwinOf`; online asked as ever) |
| `list()` | Promise<ZoneRecord[]> | `{ id, name, lat, lon, radiusKm, profile, total, cursor, done, bytes, none, failed, failedUrls? (the first URLs of the failed chains, 8 at most), waitMs?, batchMs? (this download's time waiting for the game's tiles, and in its batches), state: "downloading" \| "paused" \| "ready", sources, created, updated?, fresh? }` |
| `pause(id)` / `resume(id)` | Promise<void> | a pause resolves once its batch under way is in (nothing asked after); a ready zone's resume — or a paused one whose list is done — asks its chains again from the start, those in only marked, its tally counted anew |
| `update(id)` | Promise<void> | fetched again from its start, every tile asked anew (the sources' new vintage), the old one kept where the network fails; the sources the settings' now |
| `remove(id)` | Promise<void> | its tiles no other zone holds deleted, its building cells too (PLAN-J8 J8-6) |
| `active` | string \| null | the zone downloading |
| `persisted()` | Promise<boolean> | `navigator.storage.persisted()` |

A zone ready prepares its building cells (PLAN-J8 J8-6, `system/zone-cells.ts`: each BD TOPO z 15 tile of its chains into the prepared
cache `kerr-cells-v1`, a worker of its own) and keeps their count in its record: `cells: { count, buildings, bytes, failed, ms }`
(Settings › Offline says it in the zone's help); an update drops them first and prepares them again.

*Used in:* `tests/e2e/zones.e2e.test.ts`, `tests/e2e/zones-scenery.e2e.test.ts`, `tests/e2e/offline-settings.e2e.test.ts`, `tests/e2e/j8-zone-cells.e2e.test.ts`, `tests/pwa-zones.test.ts` (a fake worker), `tests/pwa-zones-cells.test.ts` (the cells).

### `__bh.pwa.talk(msg: object, timeoutMs = 3000)` → Promise<T \| null>

A message posted to the Service Worker (the controller, else the active registration) over a `MessageChannel`: its first answer, or `null` with no worker or none within `timeoutMs`. `stats()` (`{ type: "stats" }`), `clearTiles()` (`"clear-tiles"`) and `setBudget()` (`"tile-budget"`, 30 s) are built on it (`src/pwa.ts`). No test calls it directly.

### `__bh.pwa.registration` → ServiceWorkerRegistration \| null

The registration, or null when the page does not register the worker (see above).

### `__bh.pwa.waiting` → boolean

True when a new build is installed and waiting: a toast then asks the user to reload.

### `__bh.pwa.update()` → void

Makes the waiting worker take over (`skip-waiting`); the page then reloads onto the new build. Does nothing when none waits. The player's way to it: the notice shown when a new build waits (`[data-testid=pwa-update]`, its button `pwa-update-run` — « Recharger maintenant » —, « Plus tard » hides it until the next load; audit QA-16, 13 Nov 2026: before, only a toast said to reload, and a reload alone leaves the old worker in charge — `tests/e2e/pwa-update.e2e.test.ts`). The e2e's server makes a new build at each ask of `sw.js` under `KERR_SW_FRESH=1`.

### `__bh.hud` → object

The HUD's room (`ui/hud/layout.ts`). Its one member is `boxes()`.

### `__bh.hud.boxes()` → `Box[]`

The panels shown on the screen and the boxes the HUD's canvas drew this frame, in CSS px: `{ x, y, w, h, id }` (`id` is the panel's class such as `.fl-tel`, or an instrument's name). `boxes()` calls `remeasure()` first, so the panels are measured afresh on each call (the 250 ms cache of `panels()` is bypassed). The "nothing overlaps" test reads them: boxes that overlap are a bug.

```js
const boxes = __bh.hud.boxes(); // expect boxes.length > 5 when the HUD is up
```
*Used in:* `tests/e2e/hud-layout.e2e.test.ts` (after a save is imported and 2.5 s of settling).

### `__bh.mapView()` → `{ dist, yaw, pitch, focus: number[] }` \| null

The flight's 3D map view: its distance and angles, the goal the map's gestures set. Null when the flight HUD has no map. The map is open with `document.querySelector(".fl-root.mapview")`.

```js
const d0 = (await app.js("__bh.mapView()")).dist;
```
*Used in:* `tests/e2e/touch.e2e.test.ts` (the pinch and the drag on the map).

### `__bh.phase()` → `FlightPhase` \| null

The flight's phase (`game/phase.ts`): `{ mode, control, stage, detail }`, e.g. `{ mode: "flight", control: "manual", stage: "orbit", detail: "" }`. Null when there is no phase yet. `mode`: `free \| cinematic \| offline \| landed \| docked \| flight`; `control`: `manual \| hold \| auto \| null`; `stage`: `ground \| air \| entry \| approach \| suborbital \| orbit \| escape \| docking \| kerr \| throat \| space \| null`; `detail`: the hold's or autopilot's name, or `""`.

```js
__bh.phase().control === "hold"
```
*Used in:* `tests/e2e/smoke.e2e.test.ts`.

### `__bh.relief(body: string, lat: number, lon: number)` → number

The ground's height [m] **over the body's figure** (the WGS84 ellipsoid on the Earth) at a geodetic latitude and an east longitude [°] — `groundRelief` (`system/our-surface.ts`). On our side only the Earth has a relief function: its global height map once the Earth's maps are in, refined by the terrain tiles loaded — since J2-2 the contact level's tiles under the flown craft whatever the camera (`earthTiles.groundAt`) —, runways graded, the sea at the geoid (`max(H, 0) + N`). **One of Gargantua's worlds** (Edmunds, Miller, Mann — since 20 Dec 2026): its own relief over its sphere, the one its craft land on (`game/place.ts theirRelief`, `groundR`). **Every other body gives 0** (the Moon's and Mars's craters are drawn, not read here), and the Earth gives 0 until its maps' heights are in. Same value as `__bh.sys.groundAt` on the Earth. Used to wait for the ground before a landing.

```js
await app.waitFor(`__bh.relief("earth", 34.905, -117.884) > 100`, 60_000); // Edwards
```
*Used in:* `tests/e2e/landing.e2e.test.ts`, `tests/e2e/callouts.e2e.test.ts`, `tests/flight/scenarios/helpers.ts`.

### `__bh.goTo(b: Target)` → string \| null

Points the free camera at a target (the camera panel's "Go to"): null when it went, or the reason in a string when it did not (the Ranger flown: "the planner (O), the autopilot (0: approach)"; a craft of the fleet outside the Gargantua wormhole scenes). Works the same with a spectator out.

```js
__bh.goTo("earth")
```
*Used in:* the camera panel; about 5 e2e files (`iss-cameras`, `camera-smooth`, `camera-subject`, …).

### Readiness predicates

No single page-side "everything is ready" exists: the composites live in `tests/e2e/lib/app.ts`. Wait on these, never on
a fixed delay (Sam, 2 Nov 2026: no silent 240 s / 600 s waits; fail on a stall, saying what is missing).

| what | predicate | wrapped by |
|---|---|---|
| handle installed | `typeof __bh !== "undefined"` | `App.load` |
| page started, first image | `__bh.renderer.firstFrameDoneAt > 0 && !document.querySelector("#loading:not(.done)")` | `App.load` (via `waitProgress`) |
| a craft is flown | `__bh.camera.piloting` | the usual boot wait of flight tests (≈ 120 files) |
| the right craft | `__bh.fleet.active === "f35"` after `__bh.settings.vessel = "f35"` (the switch happens at the next step with time running) | — |
| the scene's own kernel | `__bh.renderer.tracerSettled` | `App.settled(ms = 180 000)`: then `compilesPending === 0` and `compilingNow` empty (60 s at most, what still compiles printed), then 3 frames. Run by `App.load` (120 s) and before every `App.shot` |
| the kernel with its cascade (measures) | `__bh.renderer.kernelsSettled` | perf tests |
| the place's data in | `tracerSettled && !compilesPending && !compilingNow.length && !earthTiles.pending && !earthTiles.orthoPending && scenery not loading/refreshing && !hdLoadingName` | `App.dataSettled()` |
| progress, not time | the READY_PROBE fields (first frame, settled, compiling, relief, photos, failed, scenery, maps, horizons; the scenery's field, while a full scene waits for its street cells — `lightSceneryOnce`, small machines —, says « waits n street cells — cells a+b », the building and street cells handed: each cell is progress) — fails when nothing moved for 90 s (300 s while a kernel compiles), 15 min at most, logging what is missing every 10 s | `App.waitProgress(cond, label, o)` |
| relief tiles to a level | `earthTiles.pending === 0 && earthTiles.finest >= N`, held **3 s** (pending reads 0 just after a jump) | `tests/e2e/lib/place.ts` `placeLow` |
| network calm | `__bh.netLight.stats().state === "idle"` (nothing asked, nothing in flight; refreshed every 100 ms, workers included; `since.limited` counts 429s) | — |
| exposure | `renderer.settleExposure()` then `exposureGap < 0.02` | `App.exposureSettled(5000)` |
| GPU frames progressing | `completedFrames` grows / `lastFrameDoneAt` changes — call `__bh.touch()` first (a converged unchanged view submits nothing) | — |
| on foot | `__bh.camera.character.active`; the strict scene check in `tests/e2e/lib/character-ready.ts` | `captureLoadedCharacter` |
| sky | `await __bh.skyLoading` (resolves even when the sky failed) | — |

Traps: `variantReady` is true at start (before any compile); `earthSettled` leaves out the orthophotos; `compilingNow`'s
labels are translated; a page opened without `#scene=` (or a save, a mission link) sits on the title screen, which holds
the game and its background compiles.

---

## The game's tools — `__bh.game`

`__bh.game` is the `GameTools` instance (src/game/tools.ts) behind the F2 window. It places **the flown craft** (`__bh.fleet.active`: the Ranger, the Lander, the Endurance, the F-35 or the A320 — switch the craft first, then place it), sets the target, the clock and the warp, reads the status, manages saves and settings, and keeps the journal. Units: heights in km, except `flyAt`'s `aglM` and `lineUp`'s `alongM` in metres; angles in degrees; speeds in m/s; times in seconds of sim time; scene time `t` in M (geometric units: `M_SECONDS` seconds each). Placement and time calls are synchronous and return a note string unless stated.

**Every placement goes through `placeAt`** (tools.ts), which:
- needs a scene with the wormhole on our side (`game:artemis`, `game:interstellar`…; `settings.wormhole`), else throws `our universe is reached through the wormhole: pick a Gargantua-system scene (game:interstellar)`; Gargantua's planets need `settings.system === "gargantua"`;
- calls `camera.setPilot(true)`: **throttle 0, hold and autopilot off, the plan and nodes cleared**, the user's warp restored, gravity on;
- calls `camera.newFlight()`: **tanks refilled, flaps cleared, the air model and the weather reset, the crash state cleared**, the gear decided at the first frame (down on the ground, up in the air) unless `camera.gearInit` is set, the spectator dropped, the A320's systems reset;
- does **not** touch `__bh.freeze`, `settings.animate` (a paused game stays paused — after a crash, `__bh.game.pause(false)`), `settings.timeSpeed`, `settings.shipMount`, `settings.vessel`, the SAS.

So set fuel, flaps, gear, throttle and autopilots **after** placing. Then `near`, `hoverOver` and `wormhole` engage the hover autopilot, `glideTo` the entry autopilot; `flyAt` raises the gear. Recipes and pitfalls: [E2E-VOLS.md](E2E-VOLS.md), [VOL-AVIONS.md](VOL-AVIONS.md), [VOL-VAISSEAUX.md](VOL-VAISSEAUX.md).

### `__bh.game` — class instance (GameTools)

| member | type | meaning |
|---|---|---|
| `status()` | function → RangerStatus | the flown craft's state (see below) |
| `orbit(body, o)` / `orbitOver` / `orbitTarget` | function | put the craft in orbit |
| `flyAt(lat, lon, aglM, hdg, speed)` | function | in the air over a place (aircraft and spacecraft) |
| `fight(id)` | function | a fight of game/scenarios.ts by its id (`drones`, `guns`, `bvr`, `dogfight` — PLAN-GUERRE-AAA W6 —, `war`, …): placed at its start, on — as the title's « Combat » cards (the page sets it) |
| `lineUp(name?, alongM)` · `atStand(airport, ref?)` · `pushedBack()` · `parkAt(…)` · `walk(…)` | function | on a runway, at a gate (async), pushed back, parked exactly, on foot |
| `placeAt(pose)` · `placings` | function / number | a raw pose; the placements made |
| `soi()` · `bodies()` · `pilotState()` · `waveIn(s)` · `watch(st)` · `savedAt` | function / field | readouts |
| `land(body, lat, lon)` / `hoverOver` / `near` / `wormhole` | function | put it on a ground, at rest over a place, beside a body, before a mouth |
| `glideTo(site, …)` | function | on a runway's approach, the entry autopilot lands it |
| `target(id)` · `targets()` | function | the target and the valid ids |
| `warp(x)` · `pause(on)` · `realTime()` · `setDate(d)` · `date()` · `now()` · `jumpTo(t)` | function | time |
| `set(key, v)` · `get(key)` · `settings()` · `quality(q)` | function | settings and quality levels |
| `preset(name)` | function | a scene |
| `save` · `load` · `saves` · `deleteSave` · `snapshot` · `exportSave` · `importSave` · `shareLink` · `autosaveNow` | function | saved games |
| `perf()` · `audit({planner})` · `help()` | function | performance, self-checks, the list of tools |
| `log` | object | the journal (`log.events`, `log.text()`) |
| `lastAudit` | field | the last audit report (null until run) |
| `errors` | private field, read at runtime | uncaught errors since the page loaded (an array of strings) |
| `ctx`, `lastStatus`, `error`, `hover`, `shipOn` | private | see their entries; callable at runtime |

Prefer the tests' own forms: `__bh.game.orbit("earth", { altKm: 400, inc: 51.6 })`, `__bh.game.glideTo("Edwards")`, `__bh.game.status().label`.

### `__bh.game.audit` → Promise<AuditReport>

Runs the self-checks (settings finite, ephemeris, ship state, SOI agreement, Kepler vs free fall, save round trip, frame rate, light and exposure steadiness, errors; with `planner: true` also the flight planner on the target). Async: `await` it. Sets `__bh.game.lastAudit` and writes an `audit` event to the journal (its `data` is the report). Slow (it samples frames); not used by any e2e test.

```js
const rep = await __bh.game.audit({ planner: false });
// rep = { at, sceneDate, checks: [{ id, name, verdict: "pass"|"warn"|"fail"|"skip", detail, value?, ms? }], counts: { pass, warn, fail, skip } }
```
*Used in:* none under tests/e2e or scripts.

### `__bh.game.autosaveNow()` → boolean (stored or not; sets `savedAt` when stored)

Writes the autosave slot now, from `snapshot("autosave")`. The game autosaves every `autosaveEvery` s (setting range 2–120, default 10; Settings › Game › Saved games), after a setting changed (two seconds after the last write at the soonest), and as the page goes or goes out of view — one owner, `src/game/persistence.ts` (since 13 Nov 2026; never during an offline render or a replay, a setting changed meanwhile written after it). An autosave this version cannot read (a later version's) is first kept aside (`kerr.kept:autosave@<ms>`); false when the browser refuses — the game then says so once (a toast), not every ten seconds.

```js
__bh.game.autosaveNow();
```
*Used in:* none.

### `__bh.game.bodies(universe?)` → array

`universe` is `"ours"` or `"gargantua"` (default: the ship's side). Ours: `[{ id, name, parent, radiusKm, soiKm, distKm, altKm }]` for the 27 solar bodies (distance and altitude are NaN when the ship has no reference frame). Gargantua's: `[{ id, name, parent, radiusKm }]`.

```js
__bh.game.bodies("ours").find((b) => b.id === "moon").distKm   // km from the ship to the Moon's centre
```
*Used in:* none.

### `__bh.game.ctx` → object (GameContext)

The context given to the tools by main.ts: `{ settings, camera, renderer, time(), setTime(t), preset(name), changed(keys), refresh(), toast(text), fps(), renderScale(), scene: { get(), set(name) } }`. `fps()`: the frames drawn over the wall's time of the last half-second, whole — since 13 Nov 2026 (audit AR-06) not over the loop's step bounded at 0.1 s, which made a 400 ms stall count for 100 ms (e2e `fps-truth`). Private field; use the other tools instead. (Writing to it is not a supported path.)

*Used in:* none.

### `__bh.game.date()` → string

The scene's date now, UTC, `"YYYY-MM-DD HH:MM"`.

```js
__bh.game.date()   // "2026-10-10 12:00"
```
*Used in:* `tests/e2e/time.e2e.test.ts`, `tests/e2e/eclipses.e2e.test.ts`.

### `__bh.game.deleteSave(name)` → void

Removes the named slot from the browser's saves (journal entry `save`). An unknown name is not an error.

```js
__bh.game.deleteSave("before TMI");
```
*Used in:* none.

### `__bh.game.error(msg)` → void

Private in the class, callable at runtime: pushes `msg` to `__bh.game.errors` and writes an `error` event to the journal. The window's `error` and `unhandledrejection` listeners call it.

*Used in:* none.

### `__bh.game.errors` → string[]

Uncaught errors since the page loaded: the window `error` and `unhandledrejection` events, as text (a private field, read as a plain array).

```js
__bh.game.errors.length   // 0 when clean
```
*Used in:* `scripts/live-entry.ts` (`__bh.game.errors?.length`).

### `__bh.game.exportSave(name?)` → string

Downloads a save as a JSON file (`name` a slot, `"autosave"`, or omitted for a snapshot named `"ranger"`) and returns its name. Triggers a browser download (`downloadSave`).

```js
__bh.game.exportSave("before TMI");
```
*Used in:* none.

### `__bh.game.fight(id: string)` → void

A fight of `src/game/scenarios.ts` by its id (`drones`, `guns`, `bvr`, `dogfight` — PLAN-GUERRE-AAA W6, two aggressors off Toulon on the
real flight model and the BFM brain —, `strike`, `war`, `war-airbase`; the French theatre, W7: `alpes-convoi` — a column driving the Route
Napoléon, two anti-aircraft guns, an SA-11 —, `cuers-base` — the Cuers-Pierrefeu base, its guns, its supply convoy on the D 14 —, `fregates`
— two frigates off Toulon, the JSM's): the craft placed at its start, the fight on — what the title's
« Combat » cards do (the page sets it: `GameTools.fight`). Throws for an unknown id. Used by `war-dogfight.e2e`.

### `__bh.game.flyAt(lat, lon, aglM, headingDeg, speed, body = "earth")` → string

The flown craft in the air over a place of one of our worlds (geodetic latitude, east longitude [°]), `aglM` metres
**above its ground** (not above the sea), flying `headingDeg` [° true] at `speed` m/s **relative to the turning ground**
(the airspeed only without wind), level on the geocentric radial (≤ 0.19° off the geodetic vertical), by hand. A
challenge's or a lesson's start (the F-35's: docs/PLAN-F35.md F9). Our worlds only (throws `flyAt: our worlds`).

What it leaves (beyond `placeAt`'s resets above): **throttle 0, hold and autopilot off, the F-35's holds
(`camera.jetModes`) as they were, the gear fully up at once** (`gearInit = true, gearDown = false, gearExt = 0`), not
landed. An aircraft at throttle 0 glides down: engage its holds and autothrottle right after
([E2E-VOLS.md](E2E-VOLS.md) §2).

**The height is measured once, against the relief loaded at the call.** Before the fine tiles are in (or before the
Earth's maps: over the bare ellipsoid), the craft can be put inside a mountain or a building, or hundreds of metres too
high. For low flights: place, freeze, wait for the relief tiles to settle 3 s, place again, step 3 frames — that is
`tests/e2e/lib/place.ts` `placeLow`. It flies **the craft flown now**: switch `settings.vessel` and wait for
`__bh.fleet.active` first (an aircraft's first switch lines it up on a runway, which would overwrite this placement).

Returns `` `<Body>: <aglM> m over <lat>°, <lon>°, heading <h>°, <speed> m/s` ``.

```js
__bh.game.flyAt(45.85, 6.75, 2500, 110, 150);   // over the Alps, 2 500 m above the ground (school-demos.e2e.test.ts)
```
*Used in:* about 185 files — `instructor.e2e.test.ts`, `school-demos.e2e.test.ts`, `gibraltar-shots.e2e.test.ts`, `carriers.e2e.test.ts`, `net-flight.e2e.test.ts`, `knowledge.e2e.test.ts`, …

### `__bh.game.get(key)` → the setting's value

Reads one setting by its key (the keys of the settings schema: `src/settings.ts`).

```js
__bh.game.get("crashSpeed")
```
*Used in:* none.

### `__bh.game.glideTo(site, distKm = 80, altKm = 25, speed = 750, o = {})` → string

Places the flown craft on the approach of one of our worlds' sites, `distKm` km out on the runway's line (the end in use, into the wind), `altKm` km **above the ground** under that point, flying at `speed` m/s relative to the turning ground; the entry autopilot's glide takes it from there. The first argument (the parameter is `name`) is matched by case-insensitive substring of a game site's name (`SITES`), then by `siteByName` (an airfield's code); no match throws with the list. Our worlds only (Gargantua's throw). `o.acrossKm` (km, positive to the right of the line) and `o.headingDeg` (degrees, positive clockwise; course relative to the runway's). Sets `camera.entrySite` and **engages the `entry` autopilot**; throttle 0, the gear lowered by the entry autopilot. Synchronous.

Pitfalls: the default 80 km start is the reliable one — shorter starts come in low on energy and go around; the entry autopilot never adds thrust while gliding. A spacecraft's glide (Ranger), not an airliner's approach: for the F-35 and the A320 use `camera.ilsStart`.

```js
__bh.game.glideTo("Edwards");                                   // defaults: 80 km out, 25 km up, 750 m/s
__bh.game.glideTo("Edwards", 30, 5, 220);                       // closer, slower
__bh.game.glideTo("Edwards", 6, 0.25, 120);
__bh.game.glideTo("Edwards", -5, 6, 250, { headingDeg: 180 });  // (as landing.e2e.test.ts: distKm negative, course reversed)
```
*Used in:* `tests/e2e/landing.e2e.test.ts`, `gear.e2e.test.ts`, `runway-wind.e2e.test.ts`, `approach-charts.e2e.test.ts`, `assist-entry.e2e.test.ts`, `assist-handover.e2e.test.ts`, `assist-final.e2e.test.ts`, `audio-space.e2e.test.ts`, `hotas-flight.e2e.test.ts`, `cockpit-flight.e2e.test.ts`, `callouts.e2e.test.ts`, `rain.e2e.test.ts`, `tests/e2e/lib/flights.ts`, `tests/flight/scenarios/landing.ts`, `smoke.ts`, `tests/flight/lib/quality.ts`.

### `__bh.game.help()` → string[]

Prints the list of the tools to the console and returns it as an array of lines (one per tool, with its signature in brief).

```js
__bh.game.help().length
```
*Used in:* none under tests/e2e or scripts.

### `__bh.game.hover()` → void

Private in the class, callable at runtime: re-engages the hover autopilot at rest where the craft is (`pilot.auto` "none", then "hover"). `hoverOver`, `near` and `wormhole` call it.

*Used in:* none directly.

### `__bh.game.hoverOver(body, lat, lon, altKm = 1.5)` → string

Places the flown craft with its gear `altKm` km (default 1.5) clear of one of our solid bodies' ground at latitude / east longitude (degrees), along the geodetic normal, at rest over it (carried by the planet's turning), not landed, and engages the hover autopilot. F7 lands it from there (a powered landing's last minutes). Our worlds only (throws `hoverOver: our worlds`). Like every placement it **refills the tanks**: a heavy craft may then lack the thrust to hover — lower `fleet.fuel` after placing if the test needs it. Over a giant (Jupiter, Saturn): `altKm` is over its 1 bar level, negative under it — in its clouds (PLAN-PLANETES-AAA P11 D5); the hover holds the place there.

```js
__bh.game.hoverOver("moon", 0.674, 23.473, 1.5);   // over Tranquility Base
```
Deep enough, with `damage` on, the hull gives way to the pressure (P11 D1c: `__bh.camera.airFlight.pressure()` — the
outside pressure and what the hull holds now, in Pa; `.margins().p` their ratio).

*Used in:* `tests/e2e/tars-eval.e2e.test.ts`, `tests/flight/scenarios/vertical.ts`, `tests/e2e/giant-descent.e2e.test.ts`,
`tests/e2e/giant-crush.e2e.test.ts`.

### `__bh.game.importSave(json, store = true)` → string

Parses a save from its JSON text, stores it in a slot (unless `store` is false — under its name, or `"name (2)"`… when
that one is taken: never over another save), loads it, and returns its summary. Throws on a bad file.

```js
(__bh.freeze(false), __bh.game.importSave(${JSON.stringify(json)}, false), true)
```
*Used in:* `hub-graph.e2e.test.ts`, `hub-card.e2e.test.ts`, `report.e2e.test.ts`, `telemetry.e2e.test.ts`, `hud-layout.e2e.test.ts`, `saves.e2e.test.ts`, `scripts/hud-gallery.ts`.

### `__bh.game.jumpTo(t)` → `{ date, planDropped }`

Sets the scene's clock to `t` [M] and carries the ship with the world — **only in a Gargantua-system scene, flying, not landed** (`settings.system === "gargantua"`): on our side under 100 km over a solid world it stays over the same ground at the same height; farther than 3 gluing radii from the mouth it moves with its body; by a mouth it stays against it; on Gargantua's side it keeps its place in the world's frame. Always: the flight computer cleared (`fcClear`), a running entry autopilot switched off, the carriers' courses shifted, a ground view carried. A plan made on the old clock is dropped and `planDropped` is true. Journals the change. Throws `not a time: <t>`.

```js
__bh.game.jumpTo(__bh.game.now() + 1000);   // t in M: 1000 M later (`M_SECONDS` from src/units.ts, re-exported by src/system/solar.ts, gives the seconds per M)
```
*Used in:* none under tests or scripts (`setDate` calls it).

### `__bh.game.land(body, lat = 0, lon = 0)` → string

Puts the flown craft on the ground at latitude / east longitude (degrees), on its gear as the relief under each leg has it (tilted on a slope), **its nose on the craft's current heading (90° when none)**, moved 70 m east while another craft is within 50 m. On the Earth, a point on a runway strip of `EARTH_RUNWAYS` is handed to `lineUp` (near an end: 60 m past the end in use). Our solid bodies, or Gargantua's worlds (`miller`, `mann`, `edmunds`: lat / lon on the world's frame, x away from Gargantua, z its pole; needs the Gargantua-system scene; set down at once: `camera.local.L.landed`, `camera.landed`, `camera.gearDown`). Gas giants throw `<Name>: no ground to land on`; `gargantua` too. Leaves it landed (`camera.ourLanded`), gear down at the first frame, throttle 0.

```js
__bh.game.land("earth", 28.573, -80.649);            // KSC pad
__bh.game.land("moon", 0.674, 23.473);               // Tranquility Base
__bh.game.land("mars", 18.44, -102.55);
```
*Used in:* `tests/e2e/weather-panel.e2e.test.ts`, `eclipses.e2e.test.ts`, `multiexposure.e2e.test.ts`, `pwa.e2e.test.ts`, `spectator.e2e.test.ts`, `assist-climb.e2e.test.ts`, `metar.e2e.test.ts`, `tars-eval.e2e.test.ts`, `assist-handover.e2e.test.ts`, `tests/flight/scenarios/gargantua.ts`, `vertical.ts`.

### `__bh.game.pad(what?, { pad?, from? })` → `{ said, on, name, clock, t, running, held, window, cues, lights, lit, pose, moving, next, camera }`

The Space Shuttle's launch pads (`src/controller/launchpad.ts`, `src/launch/`). Without an order: the state. `what`: `place` (sets the
flown Shuttle on `pad`, `"lc39a"` by default or `"lc39b"`, standing on its tank and boosters, held on its posts whatever its engines do),
`start` (the count, from `from` seconds before the lift-off: 540 to 31), `hold`, `resume`, `recycle`; a tower or an arm:
`rss-open|rss-close`, `arm-retract|arm-extend`, `hood-retract|hood-extend`, `all-clear|all-close`; `lights-on|off|auto`. `said` is what the
order answers, a refusal included. `pose`: each moving part from 0 (against the vehicle) to 1 (clear). The main engines light at T−6.6 s; a
`hold` after that shuts them down (`held: "cutoff"`: only `recycle` or a new `start`). `station` binds the launch for the ISS (`src/launch/window.ts`):
the count held at T−9 min — or `from` seconds before (N37: « by itself » takes 155) — (`held: "window"`), the time run on by itself — the hub's warp, `autoWarp` on — until the Earth's turn brings the pad into the
station's orbit plane, then the count on; `window` `{ in, ahead }`: seconds to that lift-off, the station ahead of the pad then [°], else null. The climb then goes into
the station's own plane, 50 to 200 km under it (`ascent.to: "iss"`), and once round (`__bh.camera.toStation` meanwhile) the whole rendezvous and the docking follow. At T−0 the boosters light, the posts let go and the
ascent begins (`src/controller/ascent.ts`): `on` null, `ascent` `{ t, stage: "boosters"|"engines"|"coast", auto, power, tank, left, altKm,
incDeg, height, speed, apoapsis, periapsis, g, q }` until the tank is let go, then null and the `circularize` autopilot flies. The orbit is
`__bh.camera.launchGoal = { altKm, incDeg }` (185 to 600 km; null: 300 km, 51.6°). `fly-hand` lets the pilot steer, `fly-auto` gives the
guidance back. An abort (`src/shuttle/aborts.ts`, `src/controller/aborts.ts`): `engine-out` loses the left main engine, again the right one, then the last; the guidance then takes the
best way left as soon as the boosters are gone (two lost and nothing else possible: `abort.mode` `"contingency"`, `site` null — up on the last engine until it falls
back, then `entrySite` a runway of the coast (`ECAL_SITES`) its glide reaches, or a stretch of open sea and the crew's bailout: `eject()`); `abort-rtls` (back to Kennedy), `abort-tal` (Istres, Zaragoza, Morón, Banjul or Dakar: the nearest its way), `abort-aoa` (one turn: 195 km, `onceHome` the runway meanwhile, then the entry's autopilot
on the first pass — White Sands, Kennedy or Edwards), `abort-ato` (195 km). In
`ascent`: `engineOut` (the first lost: 0 upper, 1 left, 2 right, null), `enginesOut` (all of them, in order), `able` `{ rtls, tal, aoa, ato, meco }` — what two engines (one, two lost) still allow, looked at every 2 s, null under the
boosters —, `abort` `{ mode, leg: "out"|"turn"|"back", site }` or null. `__bh.camera.ascentOut(engine)` loses another one. `__bh.camera.loose`: the boosters and the tank let go. The same orders: the pad's card, the ship's wheel, TARS's `launch_pad`.
A long climb by `__bh.step`: a frame drawn every 2 s of flight (`await requestAnimationFrame`), else the ground below is never asked for.
`__bh.camera.pads.eye = { from: [e, n, u], at: [e, n, u] }` with `shipMount "free"` puts the eye anywhere at the pad (metres east, north,
up from its origin); `null` lets it go. Kept through the lift-off, it then looks where it was told, or at the craft with `track` (metres above
its middle).

A launch's effects (`src/launch/fx.ts`, drawn by `src/launch/fx-renderer.ts`): `__bh.camera.pads.fx` `{ site, fx }` from T−20 s until the last
smoke is gone, else null — `fx.puffs`, `fx.trail`, `fx.water`, `fx.spark`, `fx.lights()`. `__bh.camera.pads.lean`: how far the stack is drawn
leaning by its lit engines [rad]. `__bh.renderer.launchFxRenderer` `{ ready, stats: { puffs, cuts, items, listed, voxel } }`, null before the
first launch; `__bh.renderer.launchFxOff = true` leaves the effects out (a measure's lever: the plain plumes come back).
`__bh.renderer.padFlood` `{ level, lux }`: the floodlights as shown (0 … 1), and their light. `__bh.renderer.padFloodRenderer` `{ ready }`, null before the first
night: their light on the land about the pad; `__bh.renderer.padFloodOff = true` leaves it out (a measure's lever). `fx.input.collars`: the vapour at Mach 1 (`level`
0 … 1); `fx.input.flames` of `kind` `"sep"`: the boosters' separation motors.

The runway a Shuttle comes down to, lit (`src/controller/shuttlerunway.ts`, since 26 Dec 2026): `__bh.renderer.runwayFlood` `{ level, at, len, halfWidth, lamps, onCraft,
haze }`: the xenon lights behind it by night (`onCraft`: each group's light on the orbiter, 0 … 1), null by day or with no long runway near;
`__bh.renderer.xenonRenderer` `{ ready }`; `__bh.renderer.xenonOff = true` leaves them out (a measure's lever). `__bh.camera.shuttle.runway`: the end landed on
(`"name|heading|0 or 1"`), or null. Its path lights and its ball-bar are among `__bh.renderer.combatGlares` (`small`).

The Shuttle's docking filmed (`src/shuttle/rdv-cameras.ts`, `src/controller/rdvcine.ts`, since 26 Dec 2026): in the « director » view near the
station, `__bh.rdvCam(id)` holds one of its cameras (`arrival window beside below truss profile bay port ring round`), `__bh.rdvCam(null)` gives them back to
the cut. `__bh.camera.dockAuto.rdv` `{ phase: "join" | "flip" | "round" | "axis", turned }` [rad], null when straight in; `__bh.renderer.dockLamps` its lamps by
night (`level` 0 … 1). *Used in:* `shuttle-docking.e2e.test.ts`.

### `__bh.game.backup(on?)` → `{ said, running, failed, halted, backup, fly, strings, votes, displays, systems }`

The Shuttle's five computers (`src/shuttle/computers.ts`, since 26 Dec 2026), and its backup engaged (`true`: the fifth flies, the four primaries stop) or disengaged
(`false`, on orbit, a primary loaded again); without it, how they stand: those running, failed, halted (1 … 5), whether a computer flies, the four strings alive, the votes
(`"1→2"`: the first against the second), the computer feeding each of the four displays and the systems' pages (null: crossed out). A failure:
`__bh.camera.systemsFail("gpc")`, of the four together `"gpcSet"`; a display given: `__bh.camera.orbiterCrt(gpc, crt)`. The same by the button on each hand controller,
panel F6's switch, the failure's checklist, TARS (`set_controls` `backupComputer`). *Used in:* `shuttle-computers.e2e.test.ts`.

| `__bh.game.auto(plan?)` | `{ said, now, plans }` | (N35) The Space Shuttle flown whole by itself (`src/controller/shuttleauto.ts`): `orbit`, `iss`, `hubble`, `letgo`, `home`; the same again, or null: let go — the stage under way ends, no other begins. `now`: `plan`, `name`, `stage`, `say`, `n` (stages seen), null when none; `plans`: those possible from here |
### `__bh.game.stars(align?)` → `{ said, misalignment, looking, turning, since, trackers, table }`

The Shuttle's inertial units and its star trackers, on orbit (`src/controller/startrack.ts`, `src/shuttle/alignment.ts`, since 27 Dec 2026). `true`: the ship turns to
two bright stars by itself, then its platforms are turned onto them, a minute; `false` lets that go; without it, how they stand: `misalignment` the worst unit's
error [°], `looking` whether the order is under way, `turning` the seconds left of the platforms' turn, `since` the last alignment's age [s] (null: none), each
tracker's `mode`, `star`, `status` (`"DOOR"`, `"NO PWR"`, `"BRITE"`, `"NO STAR"`, `"ok"`), the stars kept in the `table`. The same: the wheel (« Systems »), the pages
SPEC 21 and SPEC 22, `__bh.camera.orbiterInfo().alignment`, TARS (`set_controls` `alignStars`). *Used in:* `shuttle-systems.e2e.test.ts`.

### `__bh.game.sight(at?)` → `{ said, on, mount }`

The Shuttle's optical alignment sight (COAS, `src/shuttle/sight.ts`, since 26 Dec 2026): the eye brought behind it and its reticle lit — `"aft"` (the default),
overhead along the docking axis; `"fwd"`, by the commander's window along the nose; `"off"`, put out. `__bh.camera.arm.sight` is its state (`mount`, `on`,
`bright` 0 … 1, `filter`). The same by the wheel, a click on it, its two switches (panels O1, O19), TARS's `shuttle_television` (`sight`). *Used in:*
`coas.e2e.test.ts`.

### `__bh.game.television(monitor?, camera?)` → `{ said, monitors }`

The Shuttle's television (`src/shuttle/cctv.ts`, since 26 Dec 2026): a camera on a monitor (1 the upper one, 2) of its aft station — `"auto"`, the payload bay's
`"A"` `"B"` `"C"` `"D"`, the arm's `"elbow"` and `"wrist"`, the docking hatch's `"centre"`; without one, what both show. The same by a click on the monitor (its
next camera), its buttons on panel A3 (power, cross-hairs, brightness, contrast: `__bh.shuttleDeck.props["kerr/cctv/monitor[1]/…"]`), TARS's
`shuttle_television`. `__bh.renderer.cctv.stats` `{ drawn, cam, fov }` for each monitor (null until its aft station is manned), `__bh.renderer.cctv.off = true`
stops it (a measure's lever), `__bh.renderer.shuttleTv.scene` what its cameras have before them. Its event timer: `__bh.shuttleDeck.pages.timer`
(`turn("mode" | "control" | "timer", place, now)`, `value(now)`), run by the launch until the crew takes it; `__bh.camera.orbiter.liftoff` [s], null when the
flight began in orbit: the mission's clock then shows Greenwich's. *Used in:* `shuttle-arm.e2e.test.ts`, `shuttle-docking.e2e.test.ts`.

### `__bh.game.arm(what?, joint?)` → `{ said, power, brakes, out, cradle, stowed, mode, joint, joints, end, por, opr, snare, load, latch, task, stop, hands, approach, kept, leaving, bay, pin, hubble, next }`

The Shuttle's robot arm and Hubble (`src/controller/arm.ts`, `src/shuttle/armdrive.ts`, since 26 Dec 2026). An order: `deploy`, `stow`, `approach` (the ship
brought under Hubble), `leave` (backed 40 m away from it, let go), `grapple`, `raise`, `release`, `berth`, `hands` (the thruster keys to the arm), `snare`, `brakes`, `power`, `halt`; or its hand's
axes, `ship`, `end`, `joint` (with `joint` 0–5: shoulder yaw and pitch, elbow, wrist pitch, yaw, roll). Without one, its state alone. `load` `"none" | "free" |
"arm" | "berth"`; `joints` [°]; `pin` `{ across, along, askew }` [m, °] of the snare off Hubble's pin; `hubble` `{ range, v }` [m, m/s]; `next` the order that
comes next; `stop` why it stands. `__bh.camera.arm.state` is the arm itself, `__bh.camera.armFit("free" | "berth" | "none", [x, y, z])` puts Hubble there (a test's).
Its end sent to the crew's own point: `arm([x, y, z, pitch, yaw, roll])` — inches in the orbiter's axes, degrees, as `por` reads it now and SPEC 94 shows it —, or
`arm("point")` for the one typed there (`opr` `{ end, check }`).
The same orders: its card, panel A8, the wheel, TARS's `robot_arm`.

```js
__bh.game.preset("Earth: the Space Shuttle and Hubble");
__bh.game.arm("approach");                            // kept: true after ≈ 2 min
__bh.game.arm("grapple"); __bh.game.arm("berth");     // each once the one before is done (task null)
```

*Used in:* `shuttle-arm.e2e.test.ts`.

The launch filmed (`src/launch/cameras.ts`, `src/controller/launchcine.ts`): `__bh.game.pad("cameras")` gives the view to the launch's cameras
(`shipMount "director"`, `cineShot "auto"`), or takes it back (`"around"`). `camera` is `{ id, name }`, the one on now, else null: `wide`, `hatch`,
`crown`, `engines`, then by the clock `deck`, `nozzles`, `lean`, `cabin`, `liftoff`, `tower`, `roll`, `helicopter`, `beach`, `sonic`, `tank`,
`chase`, `limb`, `apart`, and `ahead`, `farewell`. And heard (`src/launch/sound.ts`): `__bh.camera.pads.air.now` `{ dir, dist, srb, ssme, dop, lag,
aboard, water, bangs }`, null when nothing burns — `lag` is how late it is heard [s]; `pads.air.ear.past` what the engines did, 90 s of it.

```js
__bh.settings.vessel = "shuttle"; __bh.game.pad("place", { pad: "lc39a" }); __bh.game.pad("start", { from: 155 });
```
*Used in:* `launchpad.e2e.test.ts`, `shuttle-launch.e2e.test.ts`, `launch-fx.e2e.test.ts`, `launch-cameras.e2e.test.ts`, `shuttle-aborts.e2e.test.ts`, `probes/launchpad-cost.e2e.test.ts`, `probes/launch-fx-cost.e2e.test.ts`.

### `__bh.game.lineUp(name?, alongM = 60)` → string

Lined up on a runway of the Earth, `alongM` metres past the threshold of the end in use (into the wind), its nose
down the runway's axis as drawn (`sites.ts` `EARTH_RUNWAYS`, WGS84), at rest on its gear — a take-off's start. `name`
(a string or a `Site`) goes through `siteByName`: an exact ICAO code or name, then a substring of the game's sites, then
a world airfield **whose tile is already loaded** (runway ≥ 600 m); a match off the Earth counts as none; throws
`` no runway "<name>" — <list>, or an airfield's code ``. Omitted: the nearest runway ≥ 1 200 m within 60 km of the
craft, else the nearest of the game's Earth runways when within 20 000 km of the Earth's centre, else Edwards. A craft
already parked there: 90 m further down until none is within 60 m. Leaves it landed, throttle 0. This is also what an
aircraft's first vessel switch does by itself.

```js
__bh.game.lineUp("Edwards");
```
*Used in:* about 23 files, e.g. `f35-challenges.e2e.test.ts`, `f35-flight-ops.e2e.test.ts`, `ground-placement.e2e.test.ts`, `runway-placement.e2e.test.ts`.

### `__bh.game.lastAudit` → AuditReport | null

The last `audit()` report (null until one ran). Shape: see `__bh.game.audit`.

*Used in:* none.

### `__bh.game.lastStatus` → `{ soi, status }` | null

Private bookkeeping of the journal: the last sphere of influence and status seen by `watch()`. Not for tests.

*Used in:* none.

### `__bh.game.load(g, o = {})` → string

Restores a saved game: `g` is a slot's name, `"autosave"`, or a `GameSave` object (from `snapshot()`). Own preferences (budget, display, sound, aids) stay the player's; the scene, the ship, the fleet, the plan and the clock come from the save — and, since 13 Nov 2026, the craft's own state (`craft`: every craft's fuel and payload, the spacecraft's systems, the flown craft's gear, flaps, brakes, engine, jet holds — taken up by the jet's law at its first frame in the air, `camera.jetResume` —, STOVL, skin; controller/craftsave.ts). A save without `craft` (older) loads with full tanks and the gear by the height, as before. An activity named in the save (`activity`: a mission, a fight, a challenge, a lesson) is not resumed: a toast says so. `o.quiet` keeps it out of the journal and silent. Returns the save's summary. Throws `no saved game "<g>"`.

```js
const save = __bh.game.snapshot("test");
__bh.game.load(save, { quiet: true });
```
*Used in:* `prefs.e2e.test.ts`, `wormhole-map.e2e.test.ts`.

### `__bh.game.log` → GameLog

The journal. Members:

| member | type | meaning |
|---|---|---|
| `events` | LogEvent[] | the events, oldest first (at most 2000; the oldest dropped) |
| `text(dateOf?)` | function → string | one line per event: wall clock, scene date (when `dateOf` is given), kind, text |
| `add(kind, text, t?, data?)` | function → LogEvent | writes an event |
| `on(f)` | function → unsubscribe | calls `f` on each new event |
| `clear()` | function | empties the journal |

#### Event shape (`__bh.game.log.events[i]`)

| field | type | meaning |
|---|---|---|
| `at` | number | `Date.now()`: the wall clock, ms |
| `t` | number | the scene's time [M] (NaN when none) |
| `kind` | `"info"` \| `"pilot"` \| `"phase"` \| `"soi"` \| `"status"` \| `"place"` \| `"save"` \| `"audit"` \| `"warn"` \| `"error"` | what it is |
| `text` | string | the message (`pilot` events: the pilot's spoken lines, e.g. `"Touchdown …"`, `"Landing · … — B ("`) |
| `data?` | unknown | an extra payload: for `audit`, the AuditReport |

```js
__bh.game.log.events.filter((e) => e.kind === "pilot").map((e) => e.text)
__bh.game.log.events.filter((e) => e.kind === "phase").at(-1)?.text ?? ""
__bh.game.log.events.some((e) => /Landing · .* — [ABCDF] \(/.test(e.text))
```
*Used in:* `worlds.e2e.test.ts`, `landing.e2e.test.ts`, `gear.e2e.test.ts`, `hotas-flight.e2e.test.ts`, `approach-charts.e2e.test.ts`, `assist-entry.e2e.test.ts`, `runway-wind.e2e.test.ts`, `smoke.e2e.test.ts`, `report.e2e.test.ts`, `tests/flight/lib/lab.ts`.

### `__bh.game.near(body, o = {})` → string

Places the flown craft beside a body at rest, targets it, and engages the hover autopilot. `o.altKm` [km] for every body except `"gargantua"`: over the sphere of its radius, default two radii, **at most 0.7 × its sphere of influence**; ours: on the sunlit side 35° round towards evening, nose on the body, at rest relative to its centre (not its turning ground); the Sun: on the Earth's side. Gargantua's planets: at rest in their turning frame. `o.rM` [M] only for `"gargantua"`: a static observer on its equator (default 12), the target `"hole"`.

```js
__bh.game.near("moon", { altKm: 3 });
__bh.game.near("moon", { altKm: 20000 });
__bh.game.near("jupiter", { altKm: 50000 });
__bh.game.near("gargantua", { rM: 12 });   // a static observer 12 M from Gargantua
```
*Used in:* `assist-approach.e2e.test.ts`, `assist-descent.e2e.test.ts`, `assist-handover.e2e.test.ts`, `place-docked.e2e.test.ts`, `tests/flight/scenarios/orbit.ts`.

### `__bh.game.flyby(rM = 40, peM = 7.75)` → string

Places the flown craft `rM` [M] from Gargantua, on its way in along the prograde equatorial geodesic whose closest pass is `peM` [M], barely unbound (E = 1.001): the engines cold, it goes round and out past `rM` again. The hole targeted, no autopilot engaged. The start of the campaign's « 6 · The slingshot ».

```js
__bh.game.flyby();        // 40 M out, 7.75 M at the closest: about 47 h of flight
```

### `__bh.game.now()` → number

The scene's time now [M] (`ctx.time()`).

*Used in:* `tests/flight/scenarios/dock.ts`, `tests/flight/scenarios/missions.ts`.

### `__bh.game.orbit(body, o = {})` → string

Puts the flown craft in orbit around a body (ours, or Gargantua's side). **Heights are over the sphere of the body's `radius`** (the Earth: its equatorial radius, 6 378.137 km), not geodetic: `altKm: 400` flies 400 km over the equator, ~421 km over the poles (`status().orbit` reads geodetic heights). Default height: clear of the air × 1.25 (10–100 km for airless bodies); Gargantua's planets clear of their air (where it thins to nothing, `aero.ts airTop`: Miller 200 km, Mann 170, Edmunds 190 — 100 km before 11 Nov 2026, inside Miller's air: the Ranger burnt). Throws `<Name>: that orbit (N km) leaves its sphere of influence (M km)`. Options (`OrbitPlacement` + `rM`):

| field | unit | meaning |
|---|---|---|
| `altKm` | km | a circular orbit's height above the surface; or the periapsis/apoapsis below |
| `peKm`, `apKm` | km | the periapsis and apoapsis heights (above the surface) |
| `inc` | ° | inclination, relative to the body's equator (the Sun: the ecliptic) |
| `raan` | ° | the node's longitude (Ω) |
| `argPe` | ° | argument of periapsis (ω) |
| `nu` | ° | true anomaly: where on the orbit the ship is |
| `retrograde` | boolean | turning against the body's spin |
| `rM` | M | Gargantua only: a Kerr circular orbit's radius (default 12) |

If that body was the camera's target, the target moves to the Sun (for our bodies other than the Sun) or to the hole (Gargantua's). For the Sun itself the target becomes `"hole"`: intended — in a Gargantua-system scene Gargantua, through the wormhole, is a valid target from our side. Throws for an unknown body (lists the ids) or a Gargantua planet outside the Gargantua-system scene.

```js
__bh.game.orbit("earth", { altKm: 400, inc: 51.6 });
__bh.game.orbit("earth", { peKm: 300, apKm: 600, nu: 60 });
__bh.game.orbit("earth", { peKm: 300, apKm: 420, inc: 20, nu: 165 });
__bh.game.orbit("earth", { altKm: 400, inc: 40 });
__bh.game.orbit("gargantua", { rM: 12 });   // Kerr circular orbit
```
*Used in:* `time.e2e.test.ts`, `landing.e2e.test.ts`, `cockpit.e2e.test.ts`, `assist-burn.e2e.test.ts`, `hub-warp.e2e.test.ts`, `tars-eval.e2e.test.ts`, `assist-handover.e2e.test.ts`, `tests/flight/scenarios/gargantua.ts`, `landing.ts`, `orbit.ts`, `smoke.ts`.

### `__bh.game.orbitOver(body, lat, lon, o = {})` → string

An orbit passing over a place now (latitude / east longitude, degrees): the node and anomaly are found, the inclination raised to the latitude if lower. `o` takes `inc`, `argPe`, `retrograde`, `altKm` / `peKm` / `apKm` (not `raan` or `nu`, which are found).

```js
__bh.game.orbitOver("earth", 48.86, 2.35, { altKm: 400, inc: 51.6 });   // passing over Paris now
```
*Used in:* `tests/flight/scenarios/vertical.ts`.

### `__bh.game.orbitTarget(altKm?)` → string

Orbit around the current target at its default height (or `altKm`, km). For Gargantua's hole, no height is passed: the Kerr default (`rM` 12).

```js
__bh.game.target("moon"); __bh.game.orbitTarget();
```
*Used in:* none.

### `__bh.game.atStand(airport, ref?)` → Promise<string>

At a stand of an Earth airfield (the A320's start at the gate — PLAN-A320 A14): the airport's ground network fetched
from OpenStreetMap, the stand by its `ref` (none: of the named or gate stands, the nearest the airfield's middle), the
aircraft on its ground there — its nose wheel on the stop, its nose on the stand's heading in, the parking brake set —,
its route out to the runway in use made (A320 only). Throws `no airfield "<x>"`, `<ICAO>: no ground network (OpenStreetMap unreachable, or none mapped)`, `<ICAO>: no stand mapped`. Returns `` `<site>: stand <ref>` ``. Needs the network (OSM): not for a test with tiles blocked.

### `__bh.game.pushedBack()` → string

The A320 pushed back from its stand at once (the tug's work done): at the end of its pushback's path, its nose along the
taxiway, the parking brake set, its route out kept. Throws when not at a stand (`atStand` first). Its line.

### `__bh.game.parkAt(body, lat, lon, heading, note?)` → string

Parked on its gear at a geodetic latitude, east longitude [°] and heading [°] — exactly there: no runway's lining up,
no moving aside from another craft (as `land` and `lineUp` do). Used by the network to put our craft back where it
was left after riding in another's (docs/PLAN-RESEAU.md R5). `note` replaces the journal's line.

*Used in:* none under tests (`ui/netsession.ts`).

### `__bh.game.pause(on = true)` → "Paused" | "Running"

Stops or resumes the scene's clock: `settings.animate = !on`, nothing else (not `__bh.freeze`). Paused, `flyShip` returns at once (no autopilot, no vessel switch) while rendering and compiles go on. A solo crash pauses the game this way (and shows the craft-lost screen): `pause(false)` before the next flight. `warp(x)` with `x > 0` also un-pauses.

```js
__bh.game.pause(false);   // running
__bh.game.pause(true);    // frozen
```
*Used in:* `rain.e2e.test.ts`.

### `__bh.game.perf(o = {})` → object

Where the frame's time goes. `o.gpu !== false` (the default) switches on the GPU timestamps the first time (read again a few seconds later). Returns:

| field | meaning |
|---|---|
| `loopFps`, `renderFps`, `worstLoopMs`| the loop's and the rendered frame rates; the worst loop time [ms] |
| `loops` | the loop's iterations finished since the page began — its end reached (13 Nov 2026: a stage that threw skipped it, e2e `frame-guard`) |
| `gpuFrameMs`, `gpuPassesMs`, `gpuProfiled`, `gpuSupported` | GPU time per frame, its passes' total, the frames profiled, whether timestamps are supported |
| `image` | the canvas size, e.g. `"1920×1080"` |
| `pixelRatio`, `renderScale`, `quality`, `budgetMs`, `block` | the pixel ratio, dynamic-resolution fraction, quality level, the realtime frame budget [ms], realtime block |
| `tier` | the renderer's tier |
| `terrainCache` | `renderer.terrainCacheStats`: eligibility, compilation, prepared levels, builds/invalidations and bounded buffer bytes for the experimental height cache |
| `terrainRaster` | `renderer.terrainRasterStats`: raster inspector's eligibility, compilation, encoded draws, selected patch and current/retired memory; no completed-frame or image-accuracy claim |
| `cpu` | `[{ section, ms, worst }]` main-thread sections |
| `loopCpu` | `{ n, p50, p95, p99, max }` the main loop's CPU time per iteration over the last 600 (~10 s) [ms]: the frame's CPU budget as a distribution (strategy analysis §8.3) |
| `gpu` | `[{ pass, ms, last, frames }]` GPU passes measured within the last 60 profiled frames (`prof.table(60)`, since 14 Nov 2026) |
| `earthSurface`, `earthScenery` | their `stats()` |
| `streaming` | `{ leadM, lookAheadSeconds, gazeM }` |
| `character`, `grass` | `camera.character.state()`, `characterRenderer.stats()` |
| `graphics` | `{ compiling, compilesPending, sceneCompileEtaS, adapter, integratedGpu }` — the tracer's compiles |

```js
const p = __bh.game.perf(); [p.loopFps, p.worstLoopMs, p.tier]
```
*Used in:* `scripts/ipad.ts` (`loopFps`, `worstLoopMs`, `tier`).

### `__bh.game.pilotState(shown?)` → string

The pilot's modes in one line, in English for a model; `shown` true: in the player's language, as the game tools and TARS's panel show it, e.g. `"SAS · auto hover · throttle 0 % · landed"` (the hold appears only when one is set), or `"not flying (the Ranger off)"`.

```js
__bh.game.pilotState()
```
*Used in:* `tars-agent-live.e2e.test.ts`, `tars-eval.e2e.test.ts`.

### `__bh.game.placeAt(pose)` → string

Puts the flown craft at a state, the restart of its flight there (every placement tool ends here: see the section's head for what it resets). `pose`: `{ frame, X, vel, fwd, up, landed?, localLanded?, note }`:

| field | meaning |
|---|---|
| `frame` | `"ours"` (the home frame; needs the wormhole scene), `"hole"` (Gargantua's Boyer–Lindquist map), `"mouth"` (by the far mouth, on Gargantua's side) |
| `X`, `vel`, `fwd`, `up` | 3-vectors. `"ours"`: home frame [M] (our mouth at the origin), `vel` d/dt in units of c; `"hole"`: Boyer–Lindquist Cartesian [M], `vel` = β (fraction of c) on the ZAMO axes; `"mouth"`: the far mouth's rest axes (x at the hole, z towards its spin axis) [M] from its centre, `vel` β. `fwd`, `up`: the **craft's** nose and top (unit), converted through the mount. Speeds are built as `m/s ÷ C_MPS` |
| `landed?` | `{ body, q [M, body axes], h? [m] }` when on a body (`h`: the origin's height over the ground) |
| `localLanded?` | `{ body, xi }` on Gargantua's worlds |
| `note` | a line for the journal and the toast (required) |

Throws when the scene is not loaded: `"ours"` and `"mouth"` need the wormhole scene (`settings.wormhole`).

*Used in:* `tests/flight/scenarios/dock.ts`, `missions.ts`.

### `__bh.game.placings` → number

How many times the craft was placed (`placeAt` counts every placing: `flyAt`, `lineUp`, `land`, `parkAt`, a lesson's,
a mission's…). A placing awaited — the room's runway after a loss, Beside before a formation — compares it before and
after to see whether a later one took its place.

*Used in:* none under tests (`ui/netsession.ts`).

### `__bh.game.preset(name)` → void

Loads a scene by name (`"game:artemis"`, `"game:interstellar"`, `"Earth: docking to the ISS"`, …): `applyPreset`, synchronous — settings, pose, time, pilot and fleet are set on return (a look aimed at a body ends a frame later). The maps, tiles and kernels load afterwards: wait on the readiness predicates (old tests slept 3 s; don't copy that). Journals `Scene: <name>`. An unknown name silently gives the defaults.

```js
__bh.game.preset("game:artemis"); await app.settled();
__bh.game.preset("Earth: docking to the ISS");
```
*Used in:* `worlds.e2e.test.ts`, `dock-undock.e2e.test.ts`, `audio-space.e2e.test.ts`, `scripts/trace-ab.ts`, `tests/flight/scenarios/helpers.ts`. (`tars-eval.e2e.test.ts` calls the root `__bh.preset`, the same scene loader.)

### `__bh.game.quality(q)` → string

Applies a quality level's budgets (`QUALITY[q]`: samples, steps, integrator tolerance, realtime budget ...) and sets `settings.quality`. `q` is one of `"low"`, `"medium"`, `"high"`, `"ultra"`, `"realtime"`, `"game"` (≈ 60 fps); throws for another name.

```js
__bh.game.quality("game");
__bh.game.quality("realtime");   // ≈ 15 fps (the comment in src/settings.ts)
```
*Used in:* none under tests/e2e or scripts.

### `__bh.game.realTime()` → "Warp ×1"

Same as `warp(1)`: real time.

*Used in:* none.

### `__bh.game.save(name?, o = {})` → string

Snapshots the game into a named browser slot and returns the name (default: `"Save <locale date>"`, made free with
` (2)`, ` (3)`… if taken). Journals it. **A name already taken is not replaced** unless `o.replace` is true (the pause's
*Overwrite*, F5's `"Quick save"`, TARS's `"Before TARS"`): it throws « A save named “…” already exists ». Throws, too,
if the browser refuses the storage (full, private mode) — the other saves untouched.

Storage (since 13 Nov 2026, audit AR-19): one key per save, `kerr.save:<name>`; the former single key `kerr.saves`
(every save in one JSON) is read and moved one per key at the first access. A save's text that cannot be read (an
interrupted write, a later version's) is listed by no one but kept: saved again under its name, or the autosave written
over it, its text is first copied to `kerr.kept:<what>@<ms>` (`slots.kept()`), never overwritten in silence.

```js
__bh.game.save("before TMI");
```
*Used in:* none under tests/e2e or scripts.

### `__bh.game.savedAt` → number | null

When the game was last saved in this page — `save()` or `autosaveNow()`; `load()` does not set it (`Date.now()` ms; null: not yet) — the pause menu's "last save" and
its question before going back to the title unsaved (docs/MENUS.md, E8).

```js
__bh.game.save("before"); __bh.game.savedAt !== null   // true
```

### `__bh.game.saves()` → `{ name, summary, savedAt }[]`

The named slots, newest first. `summary` is the one-line state (`"Earth · IN ORBIT 400 km · 2026-10-10 12:00"`); `savedAt` a locale string.

```js
__bh.game.saves().map((g) => g.name)   // the slots' names, newest first
```
*Used in:* `smoke.e2e.test.ts`.

### `__bh.game.set(key, value)` → value

Sets a setting by key (the keys of `src/settings.ts`), routed as the panel does (`changed([key])`: re-trace, resize ...). Throws `no setting "<key>"` for an unknown key.

```js
__bh.game.set("uiScale", 1.25);
__bh.game.set("hudPalette", "okabe");
__bh.game.set("reduceMotion", true);
__bh.game.set("crewG", 5);
__bh.game.set("soundHeadphones", true);
__bh.game.set("haptics", 0.6);
```
*Used in:* `a11y.e2e.test.ts`, `audio-space.e2e.test.ts`, `hotas.e2e.test.ts`.

### `__bh.game.setDate(d)` → string

Sets the scene's clock: `d` an ISO string or a number [M]. A string gets a `Z` appended unless it ends with one (so `"2067-06-01T12:00"` is UTC, and an explicit offset like `+02:00` throws `not a date: …`). Returns the new date (`"YYYY-MM-DD HH:MM"`). The bodies move; the ship keeps its place as `jumpTo` says (Gargantua-system scenes, flying). **It drops a flight plan made on the old clock: set the date before planning.** For a daylight test pick the date (the e2e harness forces daylight unless the test sets one).

```js
__bh.game.setDate("2026-01-01T12:00:00Z");
__bh.game.setDate(new Date().toISOString());
__bh.game.setDate("2067-06-01T10:30:00");
```
*Used in:* about 205 files, e.g. `eclipses.e2e.test.ts`, `multiexposure.e2e.test.ts`, `metar.e2e.test.ts`, `tests/flight/scenarios/airports.ts`. (`dock-undock` and `audio-space` use the root `__bh.setDate`.)

### `__bh.game.settings()` → object

A shallow copy of all the settings (the full `Settings` object).

```js
__bh.game.settings().weather
```
*Used in:* none.

### `__bh.game.shareLink()` → string

The URL carrying this moment (`#save=…`, the plan left out).

*Used in:* none.

### `__bh.game.shipOn()` → void

Private in the class, callable at runtime: turns the Ranger on (`settings.ship = true`) if it was off. `placeAt` does it too.

*Used in:* none.

### `__bh.game.snapshot(name = "autosave")` → GameSave

A save object, not stored: `{ v: 2, name, savedAt, summary, scene, settings, time, ship: { piloting, sas, hold, auto, throttle, precision, speedMode, landed, spent, spentBy, properTime, tunnelEntry, entrySite, entryPlan }, fleet, plan, camera, craft, activity }`. Its `settings` are the scene's and what it carries (not the player's own). `craft` (`{ v: 1, fuel, payload, systems?, gear: { down, ext }, flaps, brake, airBrake, engine, jet: { alt, hdg, spd, ab, bankMax? }, stovl?, skin?, approach?, a320? }`, controller/craftsave.ts — `a320`, since 15 Nov 2026: the A320 on the ground, its systems' start state `"cold"` \| `"apu"` \| `"ready"`, given back at the load instead of `settings.a320Start`) is the craft's own state; `activity` (`{ kind, title }` or null) the mission, fight, challenge or lesson under way — named, not saved. Pass it to `load()`.

```js
__bh.game.snapshot("wx").settings.weather   // a scene setting, e.g. the weather
const save = __bh.game.snapshot("test"); __bh.game.load(save, { quiet: true });
```
*Used in:* `weather-panel.e2e.test.ts`, `wormhole-map.e2e.test.ts`, `prefs.e2e.test.ts`, `tests/flight/lib/lab.ts`.

### `__bh.game.soi()` → object

The sphere of influence the ship is in and the chain of its primaries up to the Sun (ours):

```js
// { body, name, soiKm, altKm, chain: [{ id, name, soiKm }] }
__bh.game.soi().chain.map((c) => c.id)   // e.g. ["moon", "earth", "sun"]
```
*Used in:* none.

### `__bh.game.status()` → RangerStatus

The flown craft's state, the same figures as the craft's tab. Units: km, m/s, s.

| field | type | meaning |
|---|---|---|
| `side` | `"ours"` \| `"gargantua"` \| `"throat"` | which side of the wormhole |
| `soi`, `soiName` | string | the body of the sphere of influence (`"earth"`), its name |
| `soiKm` | number | its radius from the body's centre [km] (∞ for the Sun) |
| `status` | `"landed"` \| `"flight"` \| `"suborbital"` \| `"orbit"` \| `"escape"` \| `"hyperbolic"` \| `"throat"` \| `"plunge"` \| `"bound"` \| `"unbound"` | what the ship does |
| `label` | string | its label: `"LANDED"`, `"IN FLIGHT"`, `"SUBORBITAL"`, `"IN ORBIT"`, `"ESCAPING"`, `"HYPERBOLIC"`, `"IN THE THROAT"`, `"PLUNGING"`, `"KERR ORBIT"`, `"UNBOUND"` (constants, `STATUS_LABEL`), and `"Near the wormhole"` (translated) |
| `altKm` | number | **the Earth: altitude over the sea** (the geoid, h − N — an altimeter's); other bodies: over their figure. **Never over the ground** (AGL: `__bh.sys.heightOverGround`) |
| `speed` | number | speed relative to the body's centre [m/s] (inertial — not to its turning ground, not the airspeed) |
| `vVert` | number | vertical speed along the geodetic normal [m/s] |
| `orbit` | OrbitFigures \| null | null when landed; see below |
| `target` | `{ id, name, distKm, rate, caKm, caIn }` \| null | distance [km], range rate [m/s] (positive when the distance grows), closest approach [km] and its time [s] (`caKm`, `caIn`; NaN on Gargantua's side) |
| `next` | `{ kind: "exit"\|"enter"\|"impact"\|"mouth", body, name, inS }` \| null | the next event on the free-fall path; `inS` in s |
| `kerr` | `{ r, E, L }` \| null | Gargantua's side, far from the planets: r [M], energy, angular momentum |

`orbit` (OrbitFigures): `peKm`, `apKm` (lowest and highest heights over the surface [km], geodetic); `peNu`, `apNu` (their true anomalies [rad]; apNu NaN unbound); `incDeg` [°]; `ecc`; `period` [s] (∞ unbound); `tPe`, `tAp` [s] (time to the apsides); `aKm` (semi-major axis [km]); `radiusKm` (equatorial radius, for drawing); `circular` (`{ km, swingKm }` when near-circular: the height over the mean radius and its swing, else null).

```js
const s = __bh.game.status();
s.label                       // "IN ORBIT"
s.orbit.peKm, s.orbit.apKm    // km
s.altKm * 1000                // metres above the sea (Earth) — not above the ground
```
*Used in:* `smoke.e2e.test.ts` (label), `time.e2e.test.ts` (soi, peKm, apKm, incDeg), `spectator.e2e.test.ts` (`soi`, `altKm`, `status`), `tars-agent-live.e2e.test.ts`, `tars-eval.e2e.test.ts`, `golden.e2e.test.ts`, `rates.e2e.test.ts`, `assist.e2e.test.ts` (`speed`), `assist-climb.e2e.test.ts` (`altKm`), `place.e2e.test.ts` (side, soi), `gpu-recovery.e2e.test.ts`, `a11y.e2e.test.ts`, `saves.e2e.test.ts`, `place-docked.e2e.test.ts`, `worlds.e2e.test.ts`, `scripts/ipad.ts`, `scripts/live-entry.ts`.

### `__bh.game.target(id)` → string

Targets anything `camera.availableTargets()` accepts — wider than `targets()`: on our side in a Gargantua-system scene with the wormhole, `"wormhole"`, our bodies, **`"iss"` when `settings.iss`**, the fleet's crafts, the network's, and `"hole"` + Gargantua's worlds; on Gargantua's side `"hole"`, `"star"` (with `sun`), `"barycentre"`, `"wormhole"`, its worlds, then ours. Throws `<name> is not in this universe`. Returns `"Target: <name>"`. Does not move the camera (`focus: false`); calls `refresh`.

```js
__bh.game.target("iss");
__bh.game.target("mars");
```
*Used in:* `tests/e2e/place-docked.e2e.test.ts`, `dock-undock.e2e.test.ts`, `tars-eval.e2e.test.ts`, `tars-agent.e2e.test.ts`, `tests/flight/scenarios/dock.ts`, `gargantua.ts`, `missions.ts`, `orbit.ts`.

### `__bh.game.targets()` → string[]

The ids the target can take: on our side the 27 solar bodies and `"wormhole"`; on Gargantua's `["hole", "miller", "mann", "k2", "edmunds", "wormhole"]`.

*Used in:* none.

### `__bh.game.warp(x)` → "Warp ×x"

Runs the clock at `x` times real time (`settings.timeSpeed`, animation on). `x <= 0` pauses (returns `"Paused"`).

```js
__bh.game.warp(1000);
__bh.game.warp(30);
__bh.game.warp(1);   // real time
```
*Used in:* `landing.e2e.test.ts`, `assist-burn.e2e.test.ts`, `cockpit.e2e.test.ts`, `assist-handover.e2e.test.ts`, `tests/flight/scenarios/gargantua.ts`, `landing.ts`, `missions.ts`, `orbit.ts`.

### `__bh.game.waveIn(sec = 120)` → `{ inSec, crestM, awayM, bearing, movedKm }`

Miller only, the craft afloat on its sea: lands it, along a giant wave's way from where it was, where that wave's crest is
`sec` seconds away (~30 m/s × `sec`; a wall of 55 % of the tallest at least) — the clock left as it is. Returns the crest's
height [m], its distance [m], the bearing it comes from [° from Miller's north, eastwards] and how far the craft was moved
[km]. The wave is felt (`terrain.ts millerWave`, `landing.ts stepLocal`): the craft rides it up, and its breaking lip sweeps
it away (the craft lost). PLAN-PLANETES-AAA P3.

```js
__bh.game.preset("Miller: Gargantua over the sea");
__bh.game.waveIn(90);   // { crestM: 876, awayM: 2789, bearing: 15, … }
__bh.game.warp(4);
```
*Used in:* `miller-wave.e2e.test.ts`.

### `__bh.game.watch(st)` → void

Public. Journals the changes of the sphere of influence (`soi`) and of the status (`status`), given a RangerStatus. Called each tick by the main loop while the Ranger flies (`src/main.ts`) and by the F2 window (`src/ui/gametools.ts`); tests do not need it.

*Used in:* none.

### `__bh.game.wormhole(side = "ours", dM?)` → string

Places the flown craft before a mouth of the wormhole, `dM` [M] from the mouth's centre (default 4 × the throat's radius ρ), at rest, targets the mouth, engages the hover autopilot. `"ours"` (our side's mouth: the home frame's origin; on its sunlit side, nose on it) or `"gargantua"` (frame `"mouth"`, X = [−d, 0, 0]). Needs a scene with the wormhole (`settings.wormhole`).

```js
__bh.game.wormhole("gargantua");
__bh.game.wormhole("ours");
```
*Used in:* `tests/flight/scenarios/gargantua.ts`.

---
Section counts: 57 `__bh.game.*` members (with `walk`, below) plus `__bh.game` itself.

### `__bh.game.walk(body, lat = 0, lon = 0)` → string

The placement panel's On foot mode: `land(body, lat, lon)`, then `camera.character.disembark(body)` — the astronaut out
beside the craft (third person). Latitude and longitude in degrees. Returns `land`'s note. A refused exit throws
`the ship landed, but no walk from it: <why>` and leaves the craft landed. On Gargantua's worlds (`mann`, `miller`,
`edmunds`), `land` sets the craft down at once (`camera.local.L.landed` and its own contact coordinates), so **⇧K** can
step out with no physics step first; Miller allows walking on its sea's contact plane between the waves chosen by the
placement (the waves stay visual); gas giants are refused.

---

## The ship, its flight, the world

The flown craft and its controller (`__bh.camera`, the `pilot` flight computer and the air model), the fleet and the
station, the flight's record and mission, the sky and the cabin. Units are the sim's own unless said otherwise:
**M** = 1 M = GM/c² of the hole, `M_METRES` = 1.476625e11 m, `M_SECONDS` = 492.5490947 s (src/units.ts, re-exported by
src/system/solar.ts); **c** = C_MPS = 299792458 m/s. So a length in M × 1.476625e11 = metres, a time in M × 492.549 = seconds,
a speed in c × 299792458 = m/s. Frames: the **home frame** is our universe (our side of the wormhole, its mouth at the
origin): positions in M, velocities in c, times in M of the sim clock (`__bh.time()`). The **body-fixed** frame turns with a body.
The **hole frame** is Gargantua's Cartesian frame (Boyer–Lindquist `r, θ, φ` in M on the hole's side).

### `__bh.camera.character` → PlanetCharacter

Independent explorer, in planet-fixed metres. Call after `__bh.freeze(true)` and advance with `__bh.step(dt)`.
The piloted vessel stays in place on the surface; `camera.piloting` can remain true while the explorer owns the view.

| member | meaning |
|---|---|
| `start(body, lat=0, lon=0)` | Explore a solid body's geodetic location, degrees north/east; returns null or refusal reason. Earth requires known dry ground. |
| `disembark()` / `board()` / `toggle()` | Same physical action as the configurable Shift+K key: parked, slow craft, clear dry exit and access within 3 m for boarding. Null on success or reason. Every way out stops the airport view and calls `camera.onEva("foot")` (the page lets the EOTS on the gaze, the helmet's and the ISS's view go); every way in closes the craft's telescope and calls `onEva("ship")` — since 9 Dec 2026 (V10), proved by `tests/verify/eva-explore.test.ts`; before, only the menu's action did. |
| `move(forward, right, seconds=1, run=false)` | Camera-relative input −1…1, at most 10 real seconds; zero stops movement. |
| `jump()` | Asks a jump, integrated with local gravity; Space invokes this only on foot. Made at once on the ground or within `COYOTE_S` (0.12 s) of walking off an edge; asked in the air, kept `JUMP_BUFFER_S` (0.15 s) and made on landing. In the air the velocity follows the input at `AIR_RESPONSE` (2.5/s) instead of `GROUND_RESPONSE` (14/s). |
| `orbit(dx, dy)` / `zoom(delta)` | Camera orbit input and wheel distance; `yaw`, `pitch` radians, `distance` metres. |
| `stop({ keepView? })` / `releaseInput()` | End exploration and release view (`keepView`: the walker's camera stays out as the spectator — the Free mode), or only stop held inputs. TARS `character(stop)` stops movement rather than ending the explorer. |
| `state()` | `active`, `body`, `ours`, `positionM`, `speedMs` (along the ground: the gait's pace — a jump in place is 0), `verticalMs`, `grounded`, `heightM`, `accessDistanceM`, `airborneS` (time off the ground), `dipM` (the legs' give on landing, ≤ 0), `hull` (`{ distanceM, half }`: the landed vessel's box and the astronaut's distance to it; null when unknown), `cpuMs`, `groundPatch` readiness/grid/bytes/CPU, `error`. Infinity access distance serializes to null when no landed craft is reachable. Refusals are English, shown in French with a French interface. |
| `vesselHull()` | The flown, landed vessel's box in the walk's metres (`centre`, `axes`, `half`), from its mesh with the gear out (`renderer.ship.hullBound`); the walk, the orbit camera and the exits keep out of it. Null when no vessel is landed on this body or its mesh is not loaded. |
| `hullBounds` | `() => { lo, hi } \| null`: the vessel's box in its own frame (x left, y up, z nose) [m]; wired to `renderer.ship.hullBound(settings.vessel)` by the page. |
| `active` / `body` / `q` | on foot now (the "on foot" wait, 18 files); the body walked; the body-fixed position [m] |
| `place()` | `{ body, lat, lon, altM (on the Earth over the sea, h − N, since 28 Dec 2026; over the body's figure elsewhere of ours; over the mean radius on Gargantua's worlds), aglM, radiusM, headingDeg, viewDeg, speedMs }` or null |
| `accessDistance()` | [m] to the landed craft's door, Infinity when none on this body |
| `snapshot()` / `restore(saved)` | Save/restore position, heading, orientation, camera distance and vertical velocity. |
| `frame()` | Camera-relative origin/axes in metres and body-fixed position, speed, phase, `airborne`, `dip` and time for the renderer. |
| `groundPatch` | Shared CPU/GPU Earth heightfield; `ready`, `size` (17 coarse, 65 refined), `stamp`, `values`, `cpuMs`. |

```js
__bh.camera.character.start('moon', 0, 0);
__bh.camera.character.move(1, 0, 2);
__bh.step(1 / 60);
__bh.camera.character.state();
```

*Used in:* `tests/e2e/character.e2e.test.ts`. [Implementation and strict capture protocol](THIRD-PERSON-IMPLEMENTATION.md).

### `__bh.camera` → CameraController (the flight controller)

The camera and the ship flown. About 736 members counted in the source on 6 Nov 2026 (215 in the class of src/controls.ts, the rest mixed in from src/controller/*.ts and src/camera/*.ts; `bun scripts/bh-api.ts` gives the live figure). Only the members tests
use are tabled below; the rest are internal. Most functions are synchronous and read the live state, so call them after
`__bh.freeze(true)` or `__bh.step(dt)` when a test needs a settled frame. Async (return a Promise): `missionPlan`, and `planOurs` (the planner's core, not tabled).

| member | type | meaning |
|---|---|---|
| `piloting` | boolean | a craft is flown (any `fleet.active`: ranger, lander, endurance, f35, a320); set by `setPilot`. The boot wait of most flight e2e: `waitFor("__bh.camera.piloting")`. |
| `pilot` | FlightComputer | the flight computer; see the table below. |
| `hubInfo()` | → HubInfo \| null | the hub card: `mode`, `title`, `phase`, `rows: [label, value, severity?][]` (severity "warn" or "bad", optional), `next` (the prediction, "→ …", or null), `bar` (phase progress 0…1 or null), `graph`, `cue`, `say`. Cached 250 ms. |
| `flightInfo()` | → FlightInfo | the HUD figures for this frame (a partial list: also `dv`, `accel`, `railsNote`, `rollAlign`, `precision`, `hub`, `plan`, `engine`, `planes`, and more, see src/controller/telemetry.ts): `region` ("hole" \| "throat"), `r, theta, phi` (BL, M), `ell, n` (throat), `speed` [c], `gamma`, `dtau`, `E, L, Q`, `spin`, `vr`, `rH, isco, photon` [M], `ergo`, `wantSpeed` [c], `throttle` (0…1), `sas`, `hold`, `auto`, `assist`, `director`, `omega`, `properTime`, `landed`, `landedOn`, `dirs` (camera coords), `ourAlt` [M], `ourVr`, `ourCa`, `targetDist`, `targetRate`, `target`, `ref`, `dock`, `dockPhase`, `links`, `vessel`, `assembly`, `mass` [kg], `map`, `surface`, `air`, `entry`. |
| `airFlight` | AirFlight | the air model of the flown craft: `g` (load, in g: the current), `gPeak`, `heatPeak`, `skin` (thermal), `inAir` (getter), `reset(vessel, T?)`. |
| `airFlight.cfg.flaps` | number 0…1 | the flaps setting, as the aero model reads it (`cfg: AeroConfig`, `{}` by default, all fields optional: `flaps`, `brake` 0…1, `gear` (boolean), `agl` [m], `deflect`; so `flaps` may be undefined until set). Used by 7 test lines (`airFlight.cfg.flaps`). |
| `airFlight.failure` | string \| null | set when a limit is passed (the craft is lost): `"<craft>: broke up under N g (its limit …)"`, `"<craft>: the heat shield failed at … K (its limit …)"`, `"<craft>: the hull burnt through at … K (its limit …)"`; null while fine. |
| `spent` | number (get/set) | the Δv the flown craft's engines spent since its tank was filled, in units of c (multiply by `C_MPS` for m/s, as `gargantua.ts` does). Set to `1e12` to empty the tank (`smoke.e2e.test.ts`). Stored per craft in `fleet.spent`. |
| `spectating` | boolean (readonly) | a spectator view is out (the free camera, the ship flying on). |
| `weatherReal` | WeatherState \| null (settable) | the real weather over the flight, when the setting is "real" (source "metar" \| "model" \| "random" \| "preset"; `visibility` [m], `layers`, `model.T`). **Since 15 Nov 2026 (PLAN-J6 J6-2) a new one — the source arriving or changing in flight, the setting already "real" — is faded in over `WEATHER_FADE_S` (20 s, weather.ts `weatherHere`) for both the flight (`windNow`, `weatherNow`) and the image (`renderer.weatherBlock`)**; a setting chosen (a preset, the wind's level, real on or off) and a placement (`newFlight`) take effect at once. A test reading the image's weather after a report arrives waits for the fade. |
| `weatherRealInfo` | RealInfo \| null | why the real weather is or is not in use (`why`, e.g. "out-of-range"). |
| `docked` | boolean (getter) | the flown craft is held by the station (directly or through craft docked to it). |
| `landed` | boolean | the camera stands on a star's surface (gravity on). |
| `ourLanded` | `{ body, q, h?, deck? }` \| null | our side: resting on a body's ground (`q`: body-fixed coordinates; `deck: { pl, l, cat? }` on a carrier). |
| `liftOff` | [x, y, z] \| null | the Lander's vertical start from its legs under the take-off autopilot (`controller/lowthrust.ts` `ourSurfaceWant`): the level heading it keeps (home frame) while it climbs on its vectored thrust, up to 200 m over its gear (`LIFT_TOP_M`) — then `null` and the climb's law. By Gargantua (`controller/planet.ts` `surfaceWant`, any craft on a world's ground): the same start, the heading in the hole's local axes. Read-only for tests (`!!c.liftOff`: still in the vertical start). |
| `gearDown` / `gearExt` | boolean / number 0…1 | landing gear commanded down, and its extension (8 s each way; only `gearExt ≥ 1` carries the craft). Set at the flight's first frame from the state (down on the ground, up in the air) **unless `gearInit` is true**; driven by itself with `settings.autoGear` or the entry/land/takeoff autopilots (down below 600 m AGL and 250 m/s). Gear down at once: `c.gearDown = true; c.gearExt = 1; c.gearInit = true` (and `settings.autoGear = false` to keep it so). |
| `gearInit` | boolean | keep the gear as written instead of the first-frame choice; reset by every placement (`newFlight`). |
| `flightGen` | number | the flight's number: +1 at every `newFlight` (a scene, a placement, a load) — what belongs to one flight is kept with it (the craft lost's resume points, game/resume-point.ts). |
| `noDamageGen`, `damageOn` | number, boolean (getter) | the flight spared its damage by « Go on without damage » (its `flightGen`, −1 none — audit FX-20: this flight only); `damageOn` = `settings.damage` unless this flight was spared — what the crash, the air's limits and `airInfo().damage` read |
| `jetResume` | `{ modes, frames }` \| null | the jet's holds a load gives back (`alt`, `hdg`, `spd`, `ab`, `bankMax`), taken up at the first frame the jet flies in the plane's law in the air, or let go after `frames` frames; cleared by `newFlight`. |
| `onAirEntry` / `onAirborne(dtSec, g)` / `onCraftLost(why)` | hooks | set by main.ts: thin air above 1 km/s (a resume point due before the entry), each frame in the air not lost (a recent point due every 10 s of steady flight), the craft lost (the loss screen; its Resume picks the lost flight's own point: « Resume before the entry », else « Resume N s earlier », the newest at least 15 s old). A test can raise `onCraftLost("why")` to show the screen. |
| `nowTime()` | → number | the sim time now [M] (the ship's time once it is set). |
| `activePoseNow(evenOff?)` | → Pose & {t} \| null | the flown craft's place [M, c] and axes at `nowTime()`. |
| `ourNav(cam)` | → nav \| null | our side's navigation state: `X` [M], `V` [c] (home frame), `t` [M], `ref` (reference body), `refPos`, `refVel`, `radial`. Needs `cameraFrame(settings)` as argument: from the page use `__bh.sys.nav()`. |
| `attitudeNow()` | → `{pitch, bank, heading}` [rad] \| `{}` | the flown craft's attitude over the ground below (bank: right positive). |
| `thrustMax()` | → number | the engine's maximum proper acceleration [c²/M]; 0 once the tank is empty. |
| `fcPlan()` | → `{burns, note, executing}` \| null | the flight computer's plan. Each burn: `t` [s from now], `dv` [m/s, 3 components: prograde, normal, radial], `label`. `executing` true while it flies. |
| `fcExecute()` | → string \| null | starts the planned burns (node autopilot on our side or about the hole; the "burns" autopilot elsewhere). Returns null when started, else why not ("No burns planned"). |
| `fcSetPlan(burns, note)` | → string \| null | adopts a plan (as returned by a planner: `burns` with `t`, `dv`, `label`). Same return convention. |
| `fcKerrInfo()` | → `{o, t, Msec, Mm, a}` \| null | the orbit about the hole (Kerr): `Msec` [s per M], `Mm` [m per M], `a` = spin. Null unless about the hole. |
| `missionPlan(spec)` | → Promise `{ok, note, burns, dvTotal, arrive, afterText, warn}` \| `{ok:false, note}` | plans a mission: `spec = {target, arrival?: "orbit" \| "flyby" \| "freeReturn", altKm?, retKm?, orbit?}`. Async. `warn`: what runs out before the arrival (its battery, its oxygen, its scrubbers — `camera.tripWarning(days)`), said again by `fcExecute()`; in flight, `camera.systemsInfo().short` and the alert `sys-trip`; null: it lasts. |
| `missionCommit()` | → string \| null | adopts the previewed mission into the plan (null: done; string: why not). |
| `undock()` | → void | releases the flown craft from its links; the springs push it 5 cm/s off the first port. Nothing if not docked. |
| `runwayView()` | → RunwayView \| null | the runway in reach as the eye sees it (`RunwayView`, src/controls.ts: directions in camera coordinates, distances [m]: `name`, `along`, `across`, `agl`, `papi`, `fix`, `wind`, `mls`, `site`, `fixes`, …). Cached 100 ms. |
| `goAround(why?)` | → boolean | starts a go-around (`why`: `{what: "axis" \| "high" \| "low", by}`), false if it cannot. Only during the entry autopilot's glide to a runway (`pilot.auto === "entry"`, not already going around, not rolling out); otherwise false. |
| `requestWarp(speed)` | → void | the pilot's warp (×speed, the time bar's value); capped by the autopilot's ceiling. |
| `setWarpAuthority(auto)` | → void | sets `settings.autoWarp`. `true`: the hub (or the manoeuvre) sets the warp while an autopilot flies; `false`: the pilot sets it, below the autopilot's ceiling. Clears the hub's and the node's pending warp wishes. |
| `setLook(yaw, pitch)` | → void | turns the camera on its mount, degrees (yaw wraps, pitch clamped to ±85); the ship stays put. Used in cockpit tests to aim at a control. |
| `planTransfer(goal, r2?, o?)` | → string | plans a transfer to `"orbit" \| "star" \| "wormhole"`. `r2` (default 30) is the orbit's radius in M, floored at max(1.02 × ISCO, horizon + 2 M); with the Crew engine it is a low-thrust plan (`o.orbitStar` for the star). Returns a message string. |
| `courseState()` | → object | the flight school's lesson flown now (src/controller/course.ts) — what `__bh.flight.school.state()` returns; see there. |
| `courseLast` | `{ id, mode, t, late, failed? }` \| null | the last lesson flown to its end or given up: its id, mode (`"demo"` \| `"try"` \| `"guided"`), its time [s], the steps ended by their time at most (`late`), and `failed` (the step's name) when a demonstration stalled 90 s and was given up. Cleared when a lesson begins. Read by `school-demos.e2e.test.ts`. |
| `radarLockWant` | number \| undefined | a lock asked (Tab) before the radar had any contact: until when [the radar's s] the first contact is locked as it comes (3 s after the Tab; the beam swept at once). Undefined once locked, or past. `tests/radar-flight.test.ts`. |

Flight computer: `__bh.camera.pilot` (src/pilot.ts, class FlightComputer). Members of the object, as tests use them:

| member | type | meaning |
|---|---|---|
| `pilot.throttle` | number 0…1 | the main engine's command. Clamped to 0…1 each step; the stick moves it at up to 0.6/s (0.15/s precision). Writes take effect at once (`hotas.e2e.test.ts` sets it to 0.2, `gargantua.ts` to 1 and 0). |
| `pilot.engineNow` | number 0…1 | the engine's thrust now, as a share of its maximum (lags the command: spool). |
| `pilot.accel` | number [c²/M] | last proper acceleration. |
| `pilot.omega` | [number, number, number] [rad/s] | body rates about the ship's x (left), y (up), z (nose). |
| `pilot.fired` | object | what fired last step: `throttle`, `rcs`, `rcsSide`, `turn`, `yaw`, `at`, `force`, `torque`. |
| `pilot.sas` | boolean | stability assist (default true). Toggled by a key or the cockpit's SAS control (`title.e2e.test.ts`, `cockpit.e2e.test.ts`). |
| `pilot.hold` | Hold | an attitude hold: `"none"`, `"prograde"`, `"retrograde"`, `"radialOut"`, `"radialIn"`, `"normal"`, `"antinormal"`, `"target"`, `"antiTarget"`, `"maneuver"`. |
| `pilot.auto` | Auto | the autopilot engaged: `"none"`, `"hover"`, `"circularize"`, `"approach"`, `"orbit"`, `"node"`, `"transfer"`, `"land"`, `"takeoff"`, `"dock"`, `"entry"`, `"burns"`, `"keep"` (station keeping). Autopilots chain (circularize → node, dock beyond 3 km → rendezvous) and a touchdown ends all but take-off: wait on the end state, not on `pilot.auto`. |
| `pilot.setAuto(a)` | → void | toggles the autopilot `a`: when `a` is already engaged it goes to `"none"`. Clears the anchor. When not assisted, it also clears the hold; when it switches off (or is assisted) the throttle goes to 0. Examples: `__bh.camera.pilot.setAuto("takeoff")`, `__bh.camera.pilot.setAuto("dock")`, `tests/flight/scenarios/helpers.ts:41` (`auto = "none"` then `setAuto(auto)`). |
| `pilot.setHold(h)` | → void | toggles the hold `h`: same hold → `"none"`. When not assisted and a hold is set, it clears the autopilot. Example: `__bh.camera.pilot.setHold("retrograde")`. |
| `pilot.assist` | boolean | assisted: the autopilots compute their cue (`director`) but the pilot flies. Off: they fly (`assist.e2e.test.ts:21`, `:30`). |
| `pilot.director` | Director \| null | the assisted cue, in camera coords: `nose`, `up` (unit vectors or null), `throttle`, `rcs`, `align`. Null when none. |
| `pilot.rollAlign` | boolean | rolls the wings into the orbital plane while the nose is pointed. |
| `pilot.precision` | boolean | fine rotation and throttle (as Caps Lock). |
| `pilot.anchor` | V3 \| null | the position an autopilot holds (set when it engages). |

Valid values, from src/pilot.ts: `Hold` = none, prograde, retrograde, radialOut, radialIn, normal, antinormal, target,
antiTarget, maneuver. `Auto` = none, hover, circularize, approach, orbit, node, transfer, land, takeoff, dock, entry, burns, keep.
An unknown name is not checked: it is stored, and nothing flies it.

*Used in:* `tests/e2e/smoke.e2e.test.ts:48`, `tests/e2e/hotas.e2e.test.ts:84`, `tests/e2e/assist.e2e.test.ts:21`,
`tests/flight/scenarios/helpers.ts:41`, `tests/flight/scenarios/gargantua.ts:259`, `tests/flight/scenarios/missions.ts:25`,
`tests/flight/scenarios/dock.ts:28`, `tests/flight/scenarios/orbit.ts:235`.

#### The drone's members — `__bh.camera` for the flown drone (PLAN-DRONE-SIM-AAA, branch `drone-sim`)

The flown drone (`__bh.settings.vessel = "drone"`, set down 3 m ahead of the camera on the Earth's relief), flown by its own
Betaflight controller (`controller/droneflight.ts`). Its handle for scripts and TARS is `__bh.drone` (above); these are the
controller's own. Used by
`tests/e2e/drone-model.e2e.test.ts`.

| member | signature | meaning, units, pitfalls |
|---|---|---|
| `windNow` | `{ speed, from } \| null` | The wind where the flown craft is [m/s; ° it comes from, 0 north, 90 east], the game's (`wind.ts`, `weather.ts`: the mean wind by height, Dryden's turbulence, the gusts, the real weather). (DS5) On the drone too: null in calm air (wind 0, fair weather), and the drone flies in it (`droneRun.flight.env.wind`). |
| `droneRun` | `DroneRun \| null` | The drone flown. `flight` (`drone/flight.ts`: `position()`, `geodetic()`, `heightOverGround()`, `localAxes()`, `onGround`, `state` — `battery.usedMah` among it; (DS5) `air.ring` [4], each rotor's lagged vortex-ring factor (1: none, 0.8 at the ring's core), `air.noise` [4] its propwash noise —, (DS5) `gap` [4] each rotor's height over the surface along its axis [m] (the ground's plane, or a roof or deck under its hub; Infinity tilted past ~78°), `env.wind` the air's velocity in its frame [m/s east, north, up], `fc.arming` — `armed`, `reasons()`, `angleMode`, `horizonMode`), `radio` (its switches), `view` (the views' smoothed heading and its last posed axes), `armedS`, `homeH`, `home`, `radioOwns` (the switches the radio plugged in sets this frame — DS3). Null without the drone. |
| `dronePad` · `dronePadOut` | `DronePad` · `DronePadOut \| null` | (DS3) The FPV drone on a game pad (`input/dronepad.ts`): its sticks by `settings.droneStickMode`, its throttle by `settings.droneThrottle` (`"centre"`: 0.5 at rest, the 3D drone's no thrust), its buttons' presses (A arm, X mode, Y relaunch); `dronePadOut` this frame's (null: the drone not flown, no pad, the controllers' screen open). |
| `radioRead` | `() => RadioRead \| null` | (DS3) This frame's FPV radio (main.ts: `RadioControls.read()` while the drone is flown; null else, or while the controllers' screen is open). |
| `droneRelaunchKey()` | `() → string` | ⇧X from the keyboard: on the ground, or a second time within 2 s, the relaunch; in the air, the throttle cut and said — ⇧ is also the throttle up |
| `droneSystem(what)` | `("arm" \| "mode" \| "relaunch" \| "turtle" \| "althold") → string` | The keys' actions, saying what was done. `"arm"`: the arm switch flipped; on with arming refused, it says why (`BOOTGRACE`, `THROTTLE`…). `"mode"`: Angle → Horizon → Acro. `"relaunch"`: set down again where it was set down, disarmed at once, a fresh pack, the timer at 0, its map's trace cleared. (DS13) `"althold"`: its ALT HOLD switch flipped (« ALT HOLD on: the height held once in the air », « ALT HOLD: the height held — the left stick climbs or descends », « ALT HOLD off: the throttle is yours again »); refused without a barometer (the tiny whoop) or when a radio holds it; a photo drone's next mode. Keys: U, F, ⇧X, G, T; the pad's A, X, Y, B, RB. |
| `droneMapData()` | `→ DroneMapData \| null` | (DS13) What the drone's tactical map draws (`ui/drone-map.ts`): `lat`, `lon` [°], `hdg` [rad from north — the views' eased heading], `trail` [{`lat`, `lon`, `h` over its take-off}, 10 a second of flight at most, a point after 0.3 m across or 1 m up or down, 6 000 at most, cleared at the relaunch], `home`, `gates` [{`lat`, `lon`, `hdg`, `w`, `next`}] of the race or lesson flown, `others` [] (the room's drones are added by main.ts from `NetSession.roomDrones`). Null unless the drone is flown. |
| `onDronePadAction` | `(a: DronePadGameAction) → void` | (DS13) The drone pad's buttons that are the game's (`input/dronepad.ts DRONE_PAD_BUTTONS`), set by main.ts: `view` (LB, the next view, the spectator left out), `release` (View, ⌫), `pause` (Menu), `map` (L3, `settings.droneMap`), `mapOut` / `mapIn` (D-pad ← →, `settings.droneMapRange`), `tiltUp` / `tiltDown` (D-pad ↑ ↓: the FPV camera's tilt ±5° — `droneCamTilt` 0…60 — or a photo drone's gimbal 0° / −90°), `photo` (R3, the view saved as a PNG). |
| `droneSetMode(m)` · `droneArmSay()` · `flownDrone()` | `string` · `string` · `boolean` | The mode set (`"angle"`, `"horizon"`, `"acro"`); what the arm switch's place means now (disarmed, armed, or why not); the drone is the craft flown. `__bh.drone` calls them. |
| `droneArm(on?)` · `droneAngle(on?)` | `(boolean?) → boolean` | The arm and Angle switches, set or flipped. Betaflight arms at its next RX frame, once the throttle is low and its 5 s boot grace has passed; that grace runs on the drone's time, not while paused. |
| `droneOsdState()` | `→ DroneOsdState \| null` | What the OSD reads (`ui/drone-osd.ts`): armed, the modes, the reasons it will not arm, the pack (V, cells, mAh), the throttle, the height over its take-off [m], the ground speed [m/s], the time armed [s], the roll and pitch [°]. |
| `droneLens(aspect)` | `(number) → { fovDeg, tiltDeg, stabilised } \| null` | The drone camera's vertical field for a picture of that aspect, from the airframe's field across (110° the 5″; DS7: 71.5° the 720 g, 69.7° the 250 g), and its tilt (the FPV's up-tilt setting; a photo drone's gimbal angle); `stabilised` true for the photo drone's gimbal. Null outside the drone (« cockpit ») view. The view pose's `fov` takes it then (`__bh.viewPose().fov`), while the player's `settings.fov` is kept. (DS7) The view is posed by `droneLensPose`: the FPV's body-fixed camera raised by its tilt (before DS7 the view kept the 5″'s 30° whatever the setting), the photo drone's at the horizon, the world's up its up, the nose's heading. |
| `droneRun.gimbalDeg` · `droneRun.flight.nav` | `number` · `PhotoPilot \| null` | (DS7) The photo drone's gimbal angle [°]; its pilot (`drone/photo.ts`: `mode`, `hold` · `holdH` · `holdPsi` — the place, height and heading it holds, null when none —, `est` its GNSS estimate, `release()` — ⌫, all three let go) — null on the FPV. `dronePhotoMode(m?)`: its mode set or cycled (`__bh.drone.mode` calls it). |
| `droneNet()` | `{ drone, armed, sticks } \| null` | (DS11) the flown drone as the room is sent it (`controller/droneflight.ts droneNetOf`): `drone` its airframe's index (`AIRFRAME_PRESETS`), its rotors over their hover, its props' health, its propwash (each rotor's rise, their mean); armed; its sticks as a craft's commands (pitch nose up +). Null unless the drone is flown (DSIM-7). |
| `droneRace` · `droneRaceStart(id, lane?)` · `droneRaceStop()` · `droneRaceDemo(on?)` · `droneRaceState()` · `droneRaceObjects(view, meshes)` | `DroneRaceRun \| null` · `string` · `string` · `string` · `DroneRaceState \| null` · instances | (DS10) The race flown (`controller/dronerace.ts`: its course, its gates' frames on the ground — `drone/race.ts gateFrame` —, its judge `RaceJudge` — `next`, `laps`, `lapT`, `status` —, its clock, its demonstration `RacePilot`, its ghost's recorder and tape); begun, left, the demonstration — the actions `__bh.drone.race`/`demo` call; its state (`__bh.drone.state().race`); its gates and ghost as the craft pass's instances (`sim.ts`). |
| `droneSound()` | `→ { rotors: RotorVoice[]; hit: { mat, speed } \| null } \| null` | (DS9) The flown drone's sound this frame (`audio/drone-voice.ts droneVoice`): each rotor's voice — `revHz` (its turns a second), `bpfHz` (its blades' passing), `motorHz` (its windings' switching), `tone`, `whine`, `noise` (linear levels, 1 ≈ the 5″'s blade tone at its hover — ESTIMATED), `noiseHz`, `wobble` (a chipped prop's once-a-turn beat, 0…1) —; `hit`: its last strike not yet heard (its material, its speed into it), handed once — a call consumes it (main.ts calls it each frame for the sound director). Null without the drone flown (parked: silent). The engine's voices: `__sound.droneV`; its bus's spectrum `__sound.busSpectrum("engine")` (set `__sound.busMeters.engine.smoothingTimeConstant = 0` to read it seldom). *Used in:* `drone-sound` |
| `droneViewRoll()` | `→ number \| null` [°] | The real camera's roll off the local horizon (the local up as the camera sees it); 0 for a level view. The chase and the orbit keep 0 whatever the drone's attitude. |
| `dronePose(t)` | `(t: M) → void` | Poses the camera's craft on the drone's flight at scene time t. A test that moves `flight.state` while paused calls it: paused, the flight step does not pose it. |

#### The aircraft's members — `__bh.camera` for jets (F-35, A320)

The members flight tests use most, beyond the tables above (file counts in tests/ and scripts/, 6 Nov 2026). How the
aircraft fly: [VOL-AVIONS.md](VOL-AVIONS.md); recipes: [E2E-VOLS.md](E2E-VOLS.md).

| member | files | signature | meaning, units, pitfalls |
|---|---|---|---|
| `jetToggle(what)` | 86 | `(what: "ap" \| "athr" \| "ab") → string` | **a toggle, not an engage**: `"ap"` engages the altitude and heading holds at the current altitude (rounded to 10 m) and heading — or lets both go if either is set; `"athr"` the autothrottle at the current airspeed — or lets it go; `"ab"` the afterburner (on: throttle 1, autothrottle off). Returns the message. **Refused (message only) until the jet flies in plane mode, in the air** — right after `flyAt` or `importSave` nothing engages: step a few frames first. Lets go formation, intercept and any `pilot.auto` first. On the A320 `"ap"`/`"athr"` go to its FMGC. Guard it: `if (c.jetModes.alt === null) c.jetToggle("ap")` |
| `apSet(want)` | 3 | `({ alt?, hdg?, spd?, ap?, athr? }) → string` | MCP-style selectors, safe to call again: `alt` [m over the sea] 0–20 000, `hdg` [rad], `spd` [m/s airspeed] 30–700; a target given engages its system; VNAV off. On a craft other than the F-35 and the A320 it is refused and says so (15 Nov 2026). During the F-35's automatic take-off (`rwyRun`) the targets are armed (`rwyRun.sel`) and become its holds at its end — nothing engaged before (15 Nov 2026). Prefer it to toggles |
| `jetModes` | 77 | field `{ alt, hdg, spd, ab, lnav?, vnav?, form?, icpt?, bankMax?, tf? }` | the F-35's holds: `alt` [m **over the sea**] (over the ground on Gargantua's worlds), `hdg` [rad, clockwise from true north], `spd` [m/s airspeed]; `null` = that hold off. Tests write targets once engaged (`c.jetModes.alt = 900`) |
| `jetFigures()` | 9 | `() → { h, hdg, V } \| null` | what the holds read: `h` [m over the sea], `hdg` [rad], `V` airspeed [m/s]; null when not in the air. (Tests writing `c.last?.alt` read a member that does not exist: a no-op) |
| `geoNow()` | 58 | `() → { lat, lon, alt, gs, track, vs } \| null` | WGS84 lat/lon [°], `alt` [m **over the sea**] (h − N), ground speed [m/s], `track` [rad], vertical speed [m/s]; null off the Earth. **Not AGL**: `__bh.sys.heightOverGround("earth", __bh.fleet.pose(__bh.fleet.active, t).X, t)` |
| `airInfo()` | 6 | `() → { inAir, q [Pa], mach, alpha, beta [rad], nz [g], buffet, stalled, speed [m/s], h, g, gMax, gPeak, failure, rolling, mode, flaps, brake, gear, … }` | the air figures. **It has no `agl` field** (a test waiting on `airInfo().agl` waits for nothing) |
| `attitudeNow()` | 28 | `() → { pitch, bank, heading, velBank? } \| {}` | [rad] over the ground below; bank right +; `{}` off a world |
| `airFlight.last.speed` / `airFlight.failure` | 36 | | airspeed [m/s]; the loss reason (null fine). `airFlight.last.h` is the height over the ellipsoid, not AGL |
| `flightModeNow()` | 3 | `() → "rocket" \| "plane" \| "sf"` | the flight mode in effect: the jets' holds need `"plane"` |
| `rolling` | 5 | `{ body } \| null` | on the ground and rolling |
| `pilotInput(pad)` | 4 | | the held keys read each frame; tests wrap it to inject stick (`f35-flight-ops`: pitch 0.8 above 67 m/s for a take-off) |
| `onPilotMessage` | 8 | hook `(text) => void` | replace it to capture the pilot's messages (refusals included) |
| `setLook(yaw, pitch)` / `viewReset()` / `outside` | 60 / 33 / 31 | | the look on the mount [°]; the view afresh (look offsets cleared, `outside` reset, then `setLook(0, 0)`) — call after writing `settings.shipMount`; the outside views' angles and distances |
| `setFov(fov)` | 7 | `(fov: number [° vertical])` | **eased**: wait `Math.abs(__bh.settings.fov - F) < …` |
| `flightDirector()` | — | `() → { gamma, bank, dGamma, dBank, src } \| null` | the flight director (PLAN-APPROCHES AP7b): the flight path angle and bank asked [rad] and the gaps to the flown ones [rad, > 0 up/right]; `src` `"ils"` (the F-35's approach, flown by its autopilot or by hand) or `"fmgc"` (the A320's FD, FD1 or FD2 on with a lateral mode). Null: neither. The HUD's guidance cue, the A320's bars and the crew's PFD read it |
| `ilsStart(name?, o?)` / `ilsRunways(field?)` / `ilsRun` / `ilsLast` / `ilsInfo()` | 5 / — / 6 / 5 / 4 | `ilsStart(name?, { hold?, rwy?, base?, runway? }) → string` | the ILS approach: always returns a message (success `"ILS approach: <rwy>, N km"`, refusals `"ILS: …"`); its run, its last grade `{ rwy, score, notes, touch? }`, the HUD figures. On the A320 it hands over to its own FMGC approach (fly ≥ 6 s live first: its AP engages 5 s after lift-off) |
| `carrierSpawn(kind, o?)` / `carrierLand(kind, spot?)` / `carrierFinal(kind, d?, speed?)` / `carrierNow(t?)` / `carrierClear()` | 7 / 3 / 4 / 8 / 3 | `carrierSpawn(kind, { lat?, lon?, heading?, speed?, seed? }) → string`; `carrierFinal(kind, d = 1500 m, speed = 70 m/s)` | a carrier at sea — `kind` `ford`, `kiev`, `implacable`, `cdg` (Charles de Gaulle R91, W7) — (default 4 km ahead, into the wind); set down on its deck (poll until it answers `"On …"`: the deck map loads asynchronously); on its final; their poses; removed |
| `deckLand` / `deckTakeoff` / `catLaunch(i)` / `trapLand` / `trapRun` / `trapLast` / `deckLast` | | | F-35B deck recovery and short take-off; F-35C catapult and wires; their runs and grades |
| `runwayTakeoff()` / `rwyRun` | | `() → string \| null` / `{ phase: "roll" \| "rotate" \| "climb", t, hdg, field, off? } \| null` | the F-35's automatic take-off from a runway (U off a deck — `controller/runwaytakeoff.ts`, `RWY_TAKEOFF`): started (or, running, stopped) — its message; `null` when not the F-35 or not on the ground. `rwyRun`: the run under way (`hdg` the runway's [rad], `field` its height over the sea [m]); `null` once the holds are handed over (`jetModes` alt = field + 1 500, hdg, spd 210, ab off). The Auto-GCAS is disarmed while it runs |
| `tankerStart(o)` / `aar` / `aarModeNow()` / `aarModeSet(m?)` | | | air-to-air refuelling (`{ near: true }`, `settings.f35AarMode`); `aarModeNow()` resolves `"level"` to the active mode (`"auto"` \| `"assisted"` \| `"manual"`) |
| `combat.world.targets[i].ai.prey` / `.fleetK` / `.fleetDrawn` | — (war-cargo.e2e, war-cargo.test) | | the A320 at war (PLAN-GUERRE-AAA W9, since 1 Dec 2026): a fighter's `prey` — the target it goes after instead of the nearest player (its guns and missiles on it; the bandits' rounds now hit the friends in their stream, `friendly` targets); a fleet member's stand-in (`fleetK` its number) drawn by the fight (`fleetDrawn`, TEXACO's MRTT) or by the fleet (a cargo's own A320): hit there — the member's damage by zones shown —, shot down there, the member down with it (`controller/texaco.ts standIn`, `fleetAirliner`). Since W9 the AI's gun fires along its flight path (the brain's line), not its nose |
| `texacoAdd(at, hdg, spd, name, target)` / `texacoSync(dt?)` / `wing.list[i].texaco` / `combat.world.targets[i].fleetK` | — (war-texaco.e2e, aar.test) | `texacoAdd({ lat, lon, h }, hdg [rad], spd [m/s], name, target) → k \| null` | TEXACO an A320 of the fleet (PLAN-GUERRE-AAA W8b, since 1 Dec 2026; `controller/texaco.ts`): `tankerStart` sets it (`fleetAdd("a320", "TEXACO 11")`, mode `tanker`: its racetrack — 40 km legs, turns at 25°, rolled at 3°/s — on the A320's own model; while it refuels, `ai.straight` of its stand-in, a steady leg — heading, height, speed exact, wings level); the fight's TEXACO its stand-in (`fleetK` the member's number), placed from it each frame where it will be at the step's end, its velocity the fight frame's own (not flown by the fight). Taken over (`possess(k)`): the pilot the tanker's captain — `tankerTrail({ on, orbit })`, the F-35 he left sent to his basket (`texacoTaken`) |
| `pcd.pcd.read(page)` / `pcd.pcd.press(page, label)` / `pcd.pcd.keyList(page)` / `pcd.pcd.atkShow` / `pcd.pcd.atkToggle(layer, on?)` / `pcd.pcd.atkZoom(±1 \| 0)` / `pcd.pcd.atkRange` / `pcd.pcd.rwrSearch` / `pcd.pcd.dasAir` / `pcd.pcd.linkRange` / `pcd.pcd.linkOwn` | — (war-pcd-pages.e2e) | `read` → the page as data (RWR `{ state, emitters[{ symbol, name, kind, mode, bearingDeg, rangeKm, insideItsReach }] }`; DAS `{ missilesAtUs[{ clock, bearingDeg, rangeKm, ttiS, decoyed, defend }], … }`; ATK `{ weapon, left, armed, aim, inRange, timeOfFallS, missM, reachKm, fallPoint, bombsFalling, groundUnits, craters, layers, rangeUnits, rangeAuto }`; LINK `{ tracks[…] }`; TSD/FCR, SMS, EOTS, ICAWS, MSN, FUEL, AP); `press` a key by its label (as a touch — ATK's layers by their names `ATK_LAYERS`: RELIEF FIELDS ROADS UNITS AIR THREAT WPN EOTS TRAIL NAMES), throws listing the keys if none; `atkRange` 0 = automatic | the F-35's W13d pages (PLAN-GUERRE-AAA, since 2 Dec 2026): ATK, RWR, DAS, LINK — their data `pcdData.{ rwr, attack(), link }` (`game/rwr.ts` `rwrScan`, `game/attack.ts` `jdamFall`/`jdamReach`, `f35/attack-data.ts`, asked at most every 0.5 s while ATK is drawn); the TARS / crew tool `pcd` actions `read`, `key`, `select`; the action `eotsClear` (PT CLR, the SLAVE key: `camera.eotsPoint` let go); the wheel's « Écrans / Screens » sector (pages, the ATK's layers and zoom) |
| `pcd.pcd.trkFilter` / `pcd.pcd.trkSort` / `pcdData.fused` / `pcdData.sys` | — (war-pcd-pro.e2e) | `read("TRK")` → `{ tracks[{ id, name, type, iff, sources, state, ageS, quality, bearingDeg, rangeKm }] }` (`f35/fusion.ts` `trackQuality`, `sourcesOf`); `read("SYS")` → the damage's zones `hp`, `fire`, `out`, `bottles`, `thrust`, `auth`, `gScale`, `liftL/R`, `drag`, `leak`, `gearJammed`, `log`; `read("DAS").missilesAtUs[].defend` → « BEAM R 090 · CHAFF » (`game/defense.ts` `defenseCue`), `.seeker`; the action `extinguish` | the F-35's W14 pages (PLAN-GUERRE-AAA, since 2 Dec 2026): TRK, SYS; the common drawing kit `f35/pcd-kit.ts`; the radar's missiles carry their `seeker` |
| `pcd.pcd.focus` / `pcd.pcd.focusNext()` / `pcd.pcd.focusPage(±1)` / `pcd.pcd.focusRect()` / `pcd.pcd.eots.gaze` / `pcd.pcd.gazeDir` / `renderer.seeThrough` / `renderer.eotsGaze` | — (war-pcd-hotas.e2e) | W14g: the portal picked without a mouse (keys F16 `pcdPortal`, F17 / ⇧F17 `pcdPage`), the TDC's room (`camera.tdcWhere`); W14h: the EOTS on the gaze (`EotsAsk.gaze`: the renderer turns its line to the view's axis each frame — `eotsGaze` {hdg, el} —), our own craft not drawn while it is (`seeThrough`) | |
| `camera.spiOwn()` / `camera.spiShare(clear?)` / `camera.spiHeard(wire, from)` / `camera.spiLast()` / `camera.spiIn` / `camera.spiOut` / `camera.spiSink` | — (war-assign.e2e) | W14f: the SPI shared (`controller/spi.ts`); `pcdData.spis`; PCD actions `spi`, `spiSlave`; the pcd tool's `spi_share`, `spi_clear`, `spi_slave`; the room's `spi` event | |
| `camera.planTot(inS? \| null, gap = 15)` / `camera.tot` / `camera.memberEta(m)` | — (war-assign.e2e) | W14e: the team's time on target [s of the fight's clock]; `Assignment.tot`, `Wingman.tot` (its slot); `pcdData.tot`, `.team[].eta`, `.team[].slot` (seconds from now); the fleet tool's `tot` (seconds), `tot_clear`; the PCD action `tot` | |
| `camera.teamMembers()` / `camera.assignTarget(member, track?)` / `camera.assignAuto(keep = true)` / `camera.assignClear(member?)` / `camera.assignHeard(wire, from)` / `camera.assigns` / `camera.assignedToMe` / `camera.assignSink` | — (war-assign.e2e) | `teamMembers()` → `{ id: "wng:2" \| "net:3", name, kind: "ai" \| "net", type, alive, mode, r (from us, m; null), target: Assignment \| null }[]` (prunes the targets destroyed or gone); `assignTarget` (track undefined: `pictureSelected`, else the lock; null: let go) → what to say; `assignedToMe` → `{ name, by, slot, lat, lon, h, … }` | the team's targets (PLAN-GUERRE-AAA W13e, since 2 Dec 2026; `controller/assign.ts`, `game/assign.ts` `autoAssign`): an AI F-35 → `wing` mode `attack` on the fight's target (a ground unit or a ship: `strikeCmd`, its `bombs` 2, `CombatWorld.dropFrom`, a bomb's `from`); a player → the room's `assign` event; PCD TEAM (`pcdData.team`, `.tasked`, actions `assign` / `assignAuto` / `assignClear`), the tactical map's track card (`JetMap.onAssign`, testids `jm-assign-<member>`, `jm-pick-<track>`), the wheel (Flotte ▸ Cibles de l'équipe), the TARS / crew tool `fleet` actions `team`, `assign` (member, track), `assign_auto`, `assign_clear` |
| `renderer.eots` / `renderer.eotsLive` / `renderer.thermal` / `pcd.pcd.eotsView` / `pcd.pcd.eotsVideo` | — (war-eots.e2e) | `renderer.thermal.stats → { drawn, composited, w, h, spots, encodeMs, target, meshes, gpuThermalMs, gpuCompositeMs, gpuSamples, tv }` (`target`: an object drawn by its own mesh; `meshes`: how many — the one looked at and those of the field over 4 px, at most 16; `gpu…Ms` its passes' own timestamps); W13a's `pcd.pcd.eots.{ zoom, point, slew }`, `pcd.pcd.eotsPointer(phase, u, v)` (the hand on the video: a click tracks the ground point, a drag slews), `pcd.pcd.eotsGround(d, hdg, el)`, `pcd.pcd.eotsZoom(±1)`, `camera.eotsPoint` (the JDAM's aim with no lock); the TARS tool `pcd` action `eots` (zoom, whot, tv, mode slave/bore/point, lat/lon); W13c's `pcd.pcd.eots.{ tv, hmd }` (the TV channel — the main view's picture cropped —, the helmet's inset), `pcd.pcd.eotsMode()` → `"WHOT" | "BHOT" | "TV"`, `pcd.pcd.eotsCycle()` (WHOT → BHOT → TV), `renderer.thermal.readVideo() → Promise<{ w, h, t }>` (the video as composited into the display, grey 0…255, read just after the next composite; `stats.tv`: the TV channel's exposure, picture format and axes, null in thermal), `renderer.thermal.insetStats.drawn`; `renderer.thermal.runways` (the runways in temperature on the ground — a switch for comparisons, war-eots-airport); `renderer.eotsHeat` (the fight's explosions and burning wrecks — `camera.combatHeat(view?)` → `{ rel, r, heat }[]`); `renderer.thermal.read() → Promise<{ w, h, t: number[] }>` (the raw temperature, 0…255, top row first) | the F-35's EOTS in thermal (PLAN-GUERRE-AAA W13b, since 2 Dec 2026; `system/thermal-view.ts`): asked by the EOTS page (`eotsView`: its video rectangle on the display, line of sight — true heading, elevation —, field, white-hot), from the cockpit; its own submit before the frame's (the ground from the jet along the line of sight — `TerrainRaster.encodeThermal` —, the hot things of `shipOthers`), composited under the page's symbology (the page leaves its video area transparent while `eotsVideo`) |
| `warAutoSet(on?, { spectate? })` / `warAutoInfo()` / `warAuto` | — (war-simulate.e2e) | `warAutoSet → string`; `warAutoInfo() → { on, task, obj, target, shots, landing } \| null` | the war autopilot (PLAN-GUERRE-AAA W11c, since 2 Dec 2026; `controller/warauto.ts`): in a mission, the F-35 flown by its own autopilot toward its first active objective — an aircraft: lead pursuit, AIM-120 / AIM-9X in their zones; a ship: a JSM; a ground unit: a JDAM run at 3 000 m over the ground; escort/protect: beside the unit, its bandits engaged; identify, reach; land: the field's or the carrier's approach (`ilsStart`) —, flares at a missile, the wingmen ordered to engage. `spectate`: the in-game director's cuts (main.ts `warWatchFrame`: a missile's target, a wreck, the autopilot's target, the craft's chase or cockpit, every 7 s). The briefing's « Suivre en spectateur » (`mission-watch`) and the editor's « Simuler » (`me-simulate`, ×4) start it once the mission is flying; a deck's start is flown from the air above it |
| `tankerTrail(o?)` / `tankerRefuel(k?)` / `tank320Info()` / `tank320` / `tankerFrame()` | — (war-tanker.e2e) | `tankerTrail({ on?, orbit?, alt?, spd? }) → string`; `tank320Info() → { out, orbit, given, flown, hoses: [{ side, k, stage, phase, lights, given, along, takeup }] } \| null` | the player's A320 as a tanker (PLAN-GUERRE-AAA W8, since 1 Dec 2026; `controller/a320tanker.ts`): its two pods under the wings (`aar-pod`), their hoses trailed in 8 s, the racetrack on its autopilot (`orbit`: 6 100 m, 140 m/s, a 180° turn each 150 s); the F-35 wingmen sent to the hoses (Two right, Three left — mode `refuel`): `stage` `obs` (observation slot) → `pre` (astern of the basket, the formation's law) → `in` (held astern until the hose clears it, into the basket at 1.1 m/s, the hose pushed 2.2 m) → `out` (full: back 10 m behind the basket) → back in formation; the hose's own state `game/aar.ts` (`phase`, `lights`); the fuel moved from `fleet.fuel.a320` to the wingman's jet. `tankerFrame()`: the hoses' frame (the traffic mesh's — `FG_FROM_TRAFFIC` — on FlightGear's A320) |
| `stovlToggle()` | | | the F-35B's hover mode (below 128 m/s, light enough) |
| `combat`, `combatTrigger(what)`, `combatEnd()`, `radar`, `icpt`, `icptOn(name)`, `form`, `wing` | 30 / 5 / 6 / 18 / 5 / — / 4 / 5 | | a fight (`combat.world.targets`, `status: "run" \| "won" \| "lost"`); the triggers `"fire" \| "lock" \| "weapon" \| "cm"`; the radar (`tracks: Map` — read `.size`, `.has(id)`), the intercept, the formation, the wingmen (since 3 Dec 2026, `wing.list[i].deckHold`: a wingman in formation broken off when its leader is on a carrier's final — `trapRun`/`trapWire` —, holding over the ship, mode `hold`, 450 m and up, 150 m a place, on the final's heading; back in formation once the leader flies again) |
| `fleetAdd(type, cs?)` / `fleetMembers()` / `possess(k)` / `possessCs` / `onPossess` | — (war-fleet.e2e, airfleet.test) | `fleetAdd("a320" \| "f35", cs?) → string \| null`; `fleetMembers() → { k, name, type, alive, you, dist, mode }[]`; `possess(k) → string \| null` | the air fleet (PLAN-GUERRE-AAA W1, `controller/airfleet.ts`, since 1 Dec 2026): a craft added to the flown F-35's or A320's formation in the next place from 5 (an A320 gets callsign `AFR10k` — `wing.list[i].cs`), flown by the AI on its type's profile (`wing.list[i].jet.prof.id`, `game/aijet.ts` `AI_PROFILES`) and kept whatever `settings.wingmen` (`extra`); `fleetMembers()` the pilot's craft (k 1, `you`) then each member; `possess(k)` the pilot taken into member k **in flight** (refused on the ground, for an unknown or lost member, or with no page): its type switched at once (`settings.vessel`, no line-up), placed at its pose, speed, throttle, gear and fuel (`onPossess`, main.ts); the craft he leaves an AI member of its type in place k at his pose. Nothing that flew the craft left is carried over — its automations, holds and NAV are cleared at the take-over, whatever the type (`clearAircraftModes`; since 8 Dec 2026 — before, a same-type take-over kept the ILS, orbit, tanker or AP flying; `tests/verify/fleet-explore.test.ts` FLEET-3): engage the new craft's own with `apSet({ ap: true, athr: true, alt, hdg, spd })` (not `jetToggle`, which toggles). `possessCs` the callsign of the airliner flown (kept for it when left). The wingmen fly behind an A320 leader too, their places scaled by the wider wingspan (`memberSlot`). **What each member shows** (since 1 Dec 2026): `wing.list[i].vis` (`MemberVis`: throttle, boost, gear 0–1 moving over its travel — F-35 6 s, A320 10 s —, flaps by its speed, brake, pitch/roll/yaw commands, α [°], `lights` bits `LIGHT` — 1 nav, 2 beacon, 4 strobe, 8 landing, 16 taxi); the gear goes down with the leader's in formation; drawn (the F-35's surfaces through its own `JetPoser`, the A320's rig through `TrafficCraft.cfg`), sent to the room (`wng` event: `t`, `cs`, `s` packed — `visPack` / `visRead`, bounded), recorded (telemetry `fleet[i].vis`, `own.vis`). Own fleet (`wng:`) excluded from the TCAS. **Orders (W2, `game/fleetorders.ts`)**: `fleetOrder(k, order) → string | null` — `{ kind: "form" }` (back in the formation, role `wing`), or on its own (role `auto`, `wing.list[i].order`, progress `wing.list[i].ord.phase`): `{ kind: "hold", fix: {lat, lon}, alt, spd }`, `{ kind: "orbit", fix, radius, alt, spd, dir: 1 \| -1 }`, `{ kind: "goto", to, alt, spd }` (then an orbit there: phase `"orbit"`), `{ kind: "route", plan: FlightPlan, loop? }` (phases `"wp i/n"`, then `"orbit"` over its last point unless looped), `{ kind: "follow", target: k (1 the pilot), dist }`, `{ kind: "land", field: { name, lat, lon, elev (over the sea), hdg (°) } }` (phases `"entry"`, then mode `approach` / `rollout`), `{ kind: "rtb" }` (= `fleetLand`); heights over the sea [m], speeds [m/s]. `fleetLand(k)` the nearest field with a runway (300 km). `fleetRemove(k)`. `fleetMembers()` rows also carry `role`, `order` (said), `phase`, `lat`, `lon`, `alt`, `spd`. A member on a route taken over: its plan becomes `camera.nav.route`. The panel: `__bh.flight.fleet.open()` / `.shut()` / `.isOpen` (`ui/fleetpanel.ts`; test ids `fleet-panel`, `fleet-member-<k>`, `fleet-<action>`, `fleet-alt`, `fleet-spd`). TARS: tool `fleet`. **Interceptions (W3)**: the order `{ kind: "intercept", target: k (1 the pilot), outcome: "escort" \| "divert" \| "engine" }` (phases `"run"`, `"signal"` — the wings rocked 6 s —, then `"escort"`, `"lead"` or `"gun"` → `"lead"`; places `ICPT_SLOT` alongside on the left, `GUN_SLOT` 450 m behind); `interceptRequest(outcome, fromM = 20 000)` two F-35s of the fleet sent from behind to intercept the pilot; `hijack` `{ field, by, since, warned, complied, engine }` and `hijackComply()` (the approach to the field: `ilsStart`); not complying, warned at 90 s, an engine shot at 150 s (`HIJACK`); `interceptAct("take" \| "escort" \| "divert" \| "engine")` on the radar's lock or the INTERCEPT's target (a real flight `trf:<hex>` or a member `wng:<k>`, within 8 km; the gun within 1.5 km); `fleetTakeTraffic(callsign \| hex)` → its place (a real flight out of the feed — `trafficTaken` — into the fleet: `wing.list[i].airliner` `{ type, mesh, len, span, reg, hex }`, the A320's model with `massScale` by its family); `fleetDivert(target, by)`, `fleetKillEngine(target, by)` (the pilot's A320: `eng1-fire` + `eng1-fail`; a member: `thrustShare` 0.5, `engineOut`). **Films** (since 1 Dec 2026): `inView(ids) → ({ x, y, ahead, dist } \| null)[]` — each craft (`self`, `wing:k`, `trf:…`) where the eye sees it, `x`/`y` in half-fields (−1 … 1 within the picture), `ahead` in front of the eye, `dist` [m]; the subject view `"group"` (`settings.subjectView`, `camera.subject.group` the other ids framed with the target — docs/CAMERA.md) |
| `damageHit(zone, amount, by?, opts?)` / `damageBlast(from, amount, by?)` / `damageMember(k, zone \| "blast", amount, by?)` / `damageInfo()` / `extinguish()` / `damageRepair(k?)` / `craftDamage` / `damageFx()` / `damageGlares()` | — (war-damage.e2e, damage.test) | `damageHit → string[]` (what happened, English: « LEFT WING DAMAGED », « ENGINE FIRE »…); `damageInfo() → { type, zones, engines: {fire, out}[], bottles, thrust, auth, liftLoss, gScale, leak, gearJammed, smoke, hits } \| null` | the damage by zones (PLAN-GUERRE-AAA W4, since 1 Dec 2026; model `src/game/damage.ts`, controller `controller/damage.ts`): zones `eng1`, `eng2` (the A320's right; an F-35's one engine is `eng1`), `wingL`, `wingR`, `tail`, `fin`, `body`, `gear`; `amount` a share of the craft (a gun's round 0.09 — `GUN.damage` / 100), felt more by the small zones; `opts.fire` sets an engine hit on fire for certain. Only with `settings.damage` (`damageOn`). Its effects: each half wing's lift lost (the roll — `airFlight.damage`, aero's moment), the surfaces' authority per axis (pitch, yaw, roll) and the hydraulics', the load limit (`gScale` × `f35GLimit`), the F-35's thrust (`thrustMax`), its fuel leaking, the gear jammed (G refused); an engine on fire burns on (5 %/s of it, failed at 75 %, burnt out after 90 s) until `extinguish()` (the F-35's one bottle, the wheel's « Extincteur » while it burns; the A320's two — its ECAM's agents do the same: its fire's failure cleared). The A320 flown: its failures set from the state (`eng1-fire`, `eng1-fail`, `fuel-leak-l`, `hyd-g-leak`, `fctl-ths`, `fctl-yd`, `gear-ext`…) — its ECAM, FADEC and laws read them. The fight's real hits land in their zone: a round where it struck (`CombatEvent` hit `at`, the craft's frame — `game/combat.ts toCraft`), a missile's burst on its side (`from`). A fleet member's own: `wing.list[i].dmg`, its AI flown with `jet.damage` (`AiJet.damage`: lift, roll drift past its ailerons, thrust, load); passed on with each craft at a take-over (`possess`); sent to the room (`wng` event `d`: `damagePack`). Alerts (`flightInfo().damage` → `alertsOf`: `dmg-fire0/1`, `dmg-out0/1`, `dmg-wing`, `dmg-fctl`, `dmg-leak`, `dmg-gear`, `dmg-g`); smoke (`contrailStep.src` keys `dm…` own, `dw…` members — contrails kind 4) and flames (`renderer.combatGlares`, not in a spectator's view); a new flight repairs (`newFlight` → `damageRepair()`) |
| `eject()` / `ejectArm()` / `ejectInfo()` / `ejection` / `ejectEnd()` / `ejectShips(view?)` / `ejectGlares()` / `onEjectView` / `onEjectLanded` | — (war-eject.e2e, eject.test) | `eject() → string \| null`; `ejectInfo() → { phase, t, alt, agl, lat, lon, vz, speed, mainAt, landedAt, water, gPeak, seatDown, wreck, crash, offered } \| null` | the F-35's ejection (PLAN-GUERRE-AAA W5, since 1 Dec 2026; model `src/game/eject.ts`, controller `controller/eject.ts`): `eject()` pulls the handle (refused in another craft — « No ejection seat » —, away from the Earth, ejected already); `ejectArm()` the key's and the handle's two pulls (⇧⌫ twice within 2 s; the wheel's « Éjection › S'éjecter ! »). Its sequence (`EJECT`): the canopy 0.2 s, the seat's rocket 0.3 s at 16 g along its back, the drogue at 0.5 s, the seat let go and the main canopy out from 1.5 s once under 4 500 m over the sea and 110 m/s, filled over 2.5 s; the descent some 7 m/s (`chuteRate`); phases `canopy`, `rocket`, `seat`, `drogue`, `main`, `chute`, `landed` (`water` at sea). The craft left: a wreck falling to its crash (`wreckfall.ts`, placed as the flown craft — `puppet`), its controls cut. The eye: behind the craft first, then (1.6 s) the free camera's subject view on `ejc:me` (`targeting.ts isSubject`). Landed: after 3 s `onEjectLanded(water)` — main.ts opens the wheel « Incarner <member> » (those flying), `possess(k)` from the ejection leaves no craft behind; none: the craft-lost screen « Ejected — landed safely » / « picked up from the sea ». Drawn: `ej-seat`, `ej-seat0`, `ej-chute`, `ej-ground`, `ej-water` (`scripts/build-eject.ts`, the missiles' kind); the rocket's glare and smoke, the crash's black smoke column. Room: our pilot in the `wng` event (place 99, `t: "ejc"`, `s: [phase 0/2/3, water]`), the others' drawn by `ejectShips`, not on the radar. Flight lab: `own.eject`. A new flight ends it. **The Space Shuttle's crew** (N24, 26 Dec 2026; `src/shuttle/bailout.ts`, `controller/bailout.ts`) leaves by the same calls: `eject()` refused with its tank on, on the ground, over 9 150 m, over 270 m/s or under 2 500 m; else the orbiter glides on alone (`ejection.bail.G`), the hatch blown at 2 s, the pole out at 4 s, the seven gone from 6 s one every 11 s (`ejection.bail.crew`, phases `aboard`, `fall`, `main`, `chute`, `landed`), `E` the commander, the last; the canopies at 4 270 m; the commander's descent sped up ×8 under his. `ejectInfo().crew` `{ of, out, canopies, down, orbiter }` (its height [m]); drawn `bo-fall`, `bo-chute`, `bo-ground`, `bo-water`, `bo-pole`, `bo-hatch`. By itself on the entry's autopilot when no runway is within its glide, at some 8 400 m |
| `combat.world.targets[i].drive` / `.aaa` / `combat.world.dropAim(P, q, lift?)` / `combat.world.groundExact(e, n)` / `combat.world.opts.enemyGuns` | — (war-france.e2e, war-ground.test) | `drive: { pts, cum, s, speed, convoy?, halt }`; `dropAim → [e, n, up]` | the French theatre's ground (PLAN-GUERRE-AAA W7b, since 1 Dec 2026): a ground unit on a road (`TargetSpec.road`, the roads of `src/game/war-routes.json` — `scripts/build-war-routes.ts`, OpenStreetMap's) drives along it (`s` metres along, its `speed`), its convoy halted 25 s when one of it is hit, a vehicle blocked by its convoy's wreck within 30 m ahead; kind `aaa` — an anti-aircraft gun (`AAA`: 2.5 km, bursts of red rounds, its guns laid; `opts.enemyGuns === false` silences it); `dropAim` the JDAM's aim on a vehicle driving — where it will be along its road. The fight's ground units and ships are free-camera subjects too (`cbt:<id>`, on the relief: `groundExact`) |
| `combat.world.bfmOf(id)` / `combat.world.targets[i].jet` / `.bfm` / `wing.list[i].bfm` / `combat.world.geo` | — (war-dogfight.e2e, bfm.test) | `bfmOf(id) → { move, seen } \| null` | the combat AI (PLAN-GUERRE-AAA W6, since 1 Dec 2026; `src/game/bfm.ts`): a fight's hostile fighters (not the drones, the airliners, the tankers, the friendly escorts) fly on the real flight model — an `AiJet` (`targets[i].jet`, the F-35's aerodynamics and engine) placed through the world's tangent frame at `geo` (`combatStart` sets the scenario's anchor) — and their brain's manoeuvres: `pursuit`, `lead`, `lag`, `highYoyo`, `lowYoyo`, `break`, `scissors`, `extend`, `guns`, `defendMissile`, `recover` (`move` the one flown, `seen` the counts); its level the fight's skill (`f35AiSkill` easy → novice, normal, ace: its share of its load, its decision's period, its aim, the manoeuvres it knows); its gun on the brain's trigger, its R-73 as before. The pilot's wingmen ordered to engage (`flightOrder("engage")`) fly the same brain (an ace's), their gun firing blue rounds in the world; their missiles as before. `AiJet` commands take a load `n` [g] (the lift vector flown as bank and pull). The fight « dogfight » (`game.fight("dogfight")`): two aggressors off Toulon |
| `nav` / `mission` / `missionAbort()` | 5 / 7 / 4 | | the plane's flight plan; an **air** mission flown (not `__bh.mission`) |
| `a320`, `a320Sys`, `a320Props`, `a320Park` | 6 / 5 / 6 / 6 | | the A320's FCS, systems, FlightGear property bag (`"systems/hydraulic/green-psi"`…), parking brake |
| `a320Splr` | — (28 Dec 2026) | `"off"` \| `"armed"` \| `"auto"` | the A320's ground spoilers' arming (`src/a320/spoilers.ts`): the crew's (`armed`), or the approach's, the easy take-off's, the assisted level's (`auto`, off by itself once the roll is over). `groundSpoilers`: whether they are out — armed or reversed, the levers at idle, over 72 kt |
| `a320EasyTakeoff()` / `a320To` / `a320Helped` / `a320AssistStep(inp, dt)` | — (a320-wheel.e2e) | `() → string` | the A320's easy take-off (PLAN-A320-VOL-AAA W1–W2, `controller/a320assist.ts`): lined up, CONF 1+F, TOGA, the side stick at VR to 12°, gear up at a positive climb, AP1 at 400 ft and 6 s, CL at 1 500 ft, the flaps up by speed — through the A320's own controls; again: stopped. `a320To` its phase (`roll` \| `rotate` \| `climb`, null when done); `a320Helped` the helpers done since the lift-off; the assisted level (`settings.a320Assist = "assisted"`) runs the same helpers after any take-off, arms the ground spoilers with the gear down and idles the levers at 20 ft flown by hand |
| `deckPointerBusy` | — | getter boolean | a control of the A320's deck held or under the pointer: Shift/Alt then the knob's (pulled), not the thrust levers' (`piloting.ts modGate`) |
| `shuttle` / `shuttleBay` | — (shuttle.e2e) | `ShuttleFlight` (`src/shuttle/flight.ts`) / boolean | the Space Shuttle's (since 25 Dec 2026): `brake` 0…1 and `flap` [rad] where their actuators are, `chute` (`"stowed" \| "mortar" \| "reefed" \| "full" \| "gone"`), `chuteT` [s in it], `canopy` 0…1, `trail` (what is drawn); the payload bay doors asked open (63 s to move) |
| `shuttleBaySet(open?)` / `shuttleChuteToggle()` | — (shuttle-commands.test) | `→ string` (what is said) | the wheel's, the P key's and TARS's own commands (`controller/shuttle.ts`): the doors, toggled without `open` — refused in the air and on the ground, shut by the air —; the chute fired (main wheels down, 60 to 230 kt), let go once out |
| `shuttlePropInfo()` | — (shuttle.e2e, « propulsion ») | `→ { kg, share, dv, engines, arm, thrust, dap, mode, noYaw, valves, firing, oms } \| null` | the Shuttle's propulsion now (PLAN-NAVETTE N4, `controller/shuttleprop.ts`; null: another craft): each tank `omsL omsR rcsF rcsL rcsR` [kg] and its share, the Δv its chosen engines have left [m/s], the thrusters firing by NASA's names (`"F1U"`, `"L4L"`), the two orbital engines lit 0/1, the valves moved off their flight places. Its real engines are the crew engine's (`settings.engine = "crew"`) |
| `shuttleFwd("arm" \| "dump" \| "off")` | — (shuttle-prop-flight.test, shuttle-dock-explore) | `→ string` | (N36) the forward module's propellant burnt before the entry through its four yaw jets, both sides at once (items 35 to 37 of DEORB MNVR): armed, begun, stopped; never docked, in the air, nor within 300 m of the station. `shuttleProp.fwd` `{ arm, dump }` |
| `shuttleEngines(e)` / `shuttleArm(side, on)` / `shuttleValve(id, open)` / `shuttleDap(b)` / `shuttleNoYaw(off)` | — (shuttle-prop-flight.test) | `→ string` (what is said) | its commands, the same for its panels, its wheel and TARS: a burn's engines `"both" \| "left" \| "right" \| "rcs"`; one armed; a valve (`VALVES` of `src/shuttle/propulsion.ts`: `"rcs/mfold-left-rcs-valve-1"`, `"oms/helium-left-oms-valve-A"`…); a button of the orbital autopilot (`auto inrtl lvlh free a b pri alt vern lowz highz normz`, `x-norm`, `x-pulse`…, `roll-disc`, `roll-pulse`…); the entry's yaw jets shut |
| `orbiterInfo()` | — (shuttle-systems.e2e) | `→ { phase, engineer, kW, daysLeft, mainVolts, acVolts, cells, apus, hydraulics, surfaces, freon, waterKg, ammoniaKg, cabin, smoke, doors, lights, alarm, moved } \| null` | the Shuttle's systems now (since 26 Dec 2026, PLAN-NAVETTE N10, `controller/orbiter.ts`, `src/shuttle/systems.ts`; null: another craft): its phase (`pad ascent orbit entry ground`), its three cells, its three auxiliary power units (`speed` %, `fuel` %, `water` %, `oilF`, `psi`), how many hydraulic systems are under pressure, the caution and warning `lights` on (`"freon-loop"`, `"hyd-press"`…), whether the master `alarm` waits for its button, the switches `moved` off their places. The state itself: `orbiter.state` |
| `orbiterSwitch(id, value)` / `orbiterDischarge(bay)` / `orbiterSilence()` | — (shuttle-systems.e2e) | `→ string` (what is said) | one of its switches (`SWITCHES` of `src/shuttle/systems.ts`, the deck's properties without `fdm/jsbsim/systems/`: `"apu/apu/apu-operate"`, `"electrical/fc[1]/reactant-valve-status"`, `"electrical/bus/tie-switch"`), the same as its panel's and TARS's; an avionics bay's bottle (1…3, armed first); the master alarm's button. The flight engineer (`settings.shuttleEngineer`, on) sets them at each phase. A failure now: `systemsFail("fuelCell" \| "apu" \| "freon" \| "cabinLeak" \| "avFire" \| "bus" \| "scrubber")`, ended by `systemsFix(kind)` or by the switches themselves |
| `orbiterInfo().navigation` / `.radio` / `.pipesKg` | — (shuttle-levers.e2e) | `{ error: { level, up }, gps, tacan, mls, imus, probes, airData, radarAltimeters }` / `{ s, uhf, ku, touch, dish }` / number | since 27 Dec 2026 (N30, N31; `src/shuttle/navigation.ts`, `radios.ts`): how far its reckoning is from where it is [m], what corrects it (the sets heard, 1…3), its inertial units at work, its two air data probes 0…1, where its air data come from (`"left" \| "right" \| "nav"`, or `"navigation"` when no probe gives any); whether Houston hears it (`touch`) and by which radio, its dish `"in" \| "out" \| "holds" \| "gone"`; the propellant left in the engines' pipes [kg] |
| `shuttleThrottle(lever)` / `shuttleFlap(way)` / `shuttleLever()` / `ascentSeparate(what)` | — (shuttle-levers.test) | `→ string` (what is said); `shuttleLever → number` | since 27 Dec 2026 (N30): the « SPD BK/THROT » lever by hand, 0…1 (in the climb 67 to 104.5 % of power, in the glide the speed brake from full out to shut), `null` gives it back to the computers; the body flap `1` up, `-1` down, `0` held, `null` its schedule; the crew's separation of the `"boosters"` or the `"tank"` (their switch on MAN first: `orbiterSwitch("sep/srb-mode", 1)`, `"sep/et-mode"`). TARS: `set_controls` `speedBrakeThrottle`, `bodyFlap`, `separate` |
| `ascentNow().enginesHeld` | — (shuttle-levers.test) | `[number \| null, …]` | since 27 Dec 2026 (N31): the upper, left and right main engines' power [%] when their lost hydraulics hold it (null: it answers) |
| `orbiterDump()` / `houstonHears()` | — (shuttle-radios.test) | `→ string` / `→ boolean` | since 27 Dec 2026 (N31): the engines' pipes emptied now (else by the computers, two minutes after the cut-off); whether Houston's voice reaches the craft flown (true for every craft but a Shuttle whose crew has cut its radios) |
| `entryRun` / `entrySite` | 10 / 8 | | the entry autopilot's run (`phase: "plan" \| "wait" \| "burn" \| "entry" \| "glide"`, `tBurn`, `dv`, `bank`…; read the approach from `entryRun.app`; the Shuttle's own entry on Earth, since 25 Dec 2026, in `entryRun.law`: `range` [m] and `delaz` [rad] to its alignment cone, `cmd.phase`, `cmd.dref` [m/s²]); where it comes down (set it before `setAuto("entry")`) |
| `entryRun.app.energy` / `entryRun.rescue` / `entryRun.wide` / `entryRun.lowEnergy` / `entryRun.inside` / `entryRun.highBy` | — (live-entry.ts) | `{ e, need, toGo, ld, low }` / boolean… | the approach's energy (since 26 Nov 2026, `controller/computer.ts` approach): the energy height [m] — height over the ground plus v²/2g through the air —, what the way left to the threshold asks at the craft's best glide (`bestGlide`, Mach's own), that way [m], the glide ratio reckoned, short of it. `wide`: handed over more than 20 km aside of the axis (the air brake drawn in by the energy); `rescue`: once 2.5 km under what the way asks (the energy managed from then: straight to the final's start, the turn onto the axis led, no spiral, no steeper than the glide); `inside`: short of energy past the final's start (the axis joined towards the threshold); `highBy`: on the final, the height over its profile [m] (over 150 m the brake full out, over 200 m down to 24°, over 150 m at the threshold a go-around). The lever `APPROACH` (`controller/computer.ts`, its parts `energy`, `brake`, `far`, `lead`, `low`, `high`, `spiral`) turns it off for an A/B — `tests/entry-glide.test.ts` (`APPROACH_OFF=1`, `APPROACH_NO=…`) |
| `entryLog` | — (scripts/live-entry.ts; tests/entry-glide.test.ts) | `EntryLog \| null` (`controller/entry-log.ts`) | the entry autopilot's flight record (since 26 Nov 2026, `controller/entry-record.ts`): begun at the engagement, ended at rest on the runway, when the craft is lost or when the autopilot lets go; kept until the next engagement. `plan` (`site`, `deorbit { tBurn, dv, heat, g, shield, reaimed }`, `handover { mach, short }`), `samples` (each second of the flight's time, each half second under 3 km: `t`, `phase`, `leg`, `lat`, `lon`, `h`, `agl`, `v`, `vAir`, `mach`, `vs`, `gamma`, `gRef`, `alpha`, `bank`, `bankFlown`, `load`, `q`, `heat` [W/cm²], `miss { along, across }` (the guidance's predicted miss), `app { along, across, final, profH, hp }`, `energy { e, need, toGo, low }`, `airBrake`, `throttle`, `warp`), `events` (`message`, `phase`, `leg`, `touchdown`, `stopped`, `lost`, `end`), `summary()` (the outcome; the deorbit planned and flown; the hand-over's place and the guidance's last miss; the peaks; the approach's least energy margin, its time short of energy and under the brake, its legs, its offset at the final's start, the minima's check; the touchdown's place, sink and speed; where it stopped), `json()` (all of it, for a file: `scripts/live-entry.ts` writes `entry-log.json`). Nothing drawn |
| `skyInfo(o?)` | 11 | | the sky now: `sun.altDeg`, `sun.lightAltDeg`, `heightM`, `refraction`… (patched on the instance by main.ts); `{ layered: false }` leaves out `refraction.layered` (the layered model's report: ~7.5 ms on kerr-mini — TARS's event watcher asks it so, once a second, since 14 Nov 2026) |
| `viewController()` / `viewSettings()` | 11 / 4 | | the spectator's controller when one is out, else this one; the settings drawn |
| `netOwn()` | 5 | `→ { p, v, fwd, up, right, h } \| null` | our craft as the network sends it (Earth-fixed m, m/s; `h` over the mean radius) |

### `__bh.fleet` → Fleet (src/fleet.ts)

The craft (`ranger`, `lander`, `endurance`, `f35`, `a320`), their poses, their docking links, the propellant and the aircraft's fuel. Positions are in the
home frame [M], velocities in [c]; times in M.

| member | type | meaning |
|---|---|---|
| `active` | VesselId (get/set) | the flown craft: `"ranger"`, `"lander"`, `"endurance"`, `"f35"` or `"a320"` (the setter also sets the gear height). **The canonical wait after a switch** (≈ 212 files): `__bh.settings.vessel = "f35"`, then `waitFor('__bh.fleet.active === "f35"')` — the switch is made at the next flight step with time running; refused, `settings.vessel` is put back and the reason goes to `camera.onPilotMessage`. |
| `fuel` | `Partial<Record<VesselId, number>>` | an aircraft's fuel left [kg]; absent = full (`VESSELS[id].fuelKg`). Refilled by every placement: set it after (`__bh.fleet.fuel.f35 = 5000`). |
| `payload` | `Partial<Record<VesselId, number>>` | stores carried [kg] |
| `free` | `Partial<Record<VesselId, FreeState>>` | the coasting craft: a Pose (`X` [M], `V` [c], `ax`, `w`) plus `t` [M] and `ref` (the body it coasts about). Example: `__bh.fleet.free.lander` (`orbit.ts:383`). |
| `links` | DockLink[] | the docking links: `a`, `b` (craft, or "iss" for `a`), `pa`, `pb` (port indices), `c`, `ax`. `__bh.fleet?.links?.length` (`lab.ts:73`). |
| `pose(id, t, fromStation?, exact?)` | → Pose \| null | a craft's pose at `t` [M] in the home frame. `exact` (default): integrates when near the body. Example: `__bh.fleet.pose("endurance", t)` (`dock.ts:69`). |
| `flownAssembly()` | → VesselId[] | the flown craft's assembly, the station left out. Example: `__bh.fleet.flownAssembly().includes("endurance")` (`dock.ts:88`). |
| `assembly(id)` | → (VesselId \| "iss")[] | the craft (and the station) docked with `id`, `id` included. |
| `heldByStation()` | boolean | the flown craft's assembly is held by the station. |
| `massProps(root?)` | `{mass, …}` | the assembly's mass [kg] and its centre. |
| `massLeft(id)` | number 0…1 | a craft's mass now over its full mass (its propellant burnt). |
| `spent` | `Partial<Record<VesselId, number>>` | per craft: the Δv spent, in c (see `__bh.camera.spent`). |
| `tanks` | `{exhaust, massRatio}` \| null | the tanks' model. |
| `others(t, all?)` | → `{id, pose}[]` | the other craft's poses at `t`. |
| `coast(f, t, exact?)` | → Pose | (private in src/fleet.ts; the test calls it anyway: `orbit.ts:387`) a free craft's pose at `t` from its `FreeState` (`exact` default true: integrates near a body). |

*Used in:* `tests/flight/scenarios/dock.ts:69-88`, `tests/flight/scenarios/orbit.ts:383-387`, `tests/flight/lib/lab.ts:73`.

### `__bh.mission` → Mission (src/mission.ts)

The scripted mission of the Interstellar scene (the Ranger on our side of the wormhole): its phases, its captions. Phases in
order, by `key`: `start`, `ignition`, `throat`, `arrival`, `raise`, `orbit`, `align`, `transfer`, `star`.

| member | type | meaning |
|---|---|---|
| `active` | boolean | the mission runs. |
| `phase` | string (getter) | the current phase's key (above); `""` when not active. |
| `captionText` | `[string, string, string]` (getter) | the three caption lines on screen; `["", "", ""]` when the caption is off. |
| `start()` | → void | sets the scene itself (the ship on, the wormhole and the Sun on, target = wormhole, the pilot on, the ship placed on the mouth's axis, its light raised), then begins the first phase. Not "already applied". |
| `stop(why?)` | → void | ends it: restores the geodesic display and the ship's light, centres the look, hides the caption, calls `onEnd`; `why` is said as a message. Does nothing if not active. |
| `update(dt)` | → void | advances it by `dt` [s of wall clock] while `settings.animate` is on (paused: it waits). Called by the simulation each step (src/sim.ts). |

*Used in:* `tests/flight/scenarios/gargantua.ts:171-172` (`lab.fixed({until: "!__bh.mission.active"})`, then `captionText`),
`tests/flight/lib/lab.ts:77` (`__bh.mission.phase`).

### `__bh.recorder` → FlightRecorder (src/game/recorder.ts)

The tablet's telemetry record: the flight's figures against the scene's time, in SI. The record keeps the whole flight,
coarser as it grows (`step` doubles each time it fills). A new flight (reset in src/controller/piloting.ts), or the time going back (a load, a jump), starts it again.

| member | type | meaning |
|---|---|---|
| `samples` | RecSample[] | the record. Each: `t` [s, scene time], `alt` [m above the body's ground, AGL] (NaN about the hole), the spacecraft's `dvLeft`, `dvPlan`, `battery`, `dockRange`, `speed` [m/s], `vz` [m/s], `g` [g], `q` [Pa], `mach`, `heat` [W/m²], `throttle` (0…1), `dv` [m/s, spent since the flight began], `fuel` (0…1 or null). |
| `step` | number [s] | the least time between two samples. |
| `window(seconds)` | → RecSample[] | the last `seconds` of the flight (`Infinity`: all). |
| `csv()` | → string | the record as CSV, with a header, one row per sample, SI units. |
| `reset()` | → void | empties it. |

*Used in:* `tests/e2e/telemetry.e2e.test.ts:21` (`__bh.recorder.samples.length > 6`), `:39` (`__bh.recorder.csv()`).

### `__bh.ourState(id, t)` → `{pos, vel, dtau}`

A body's place and velocity at time `t` [M]. `GARGANTUA_SYSTEM` holds both universes: our bodies (every solar id —
`"sun"`, `"earth"`, `"moon"`, `"jupiter"`, …: the home frame, `dtau` 1) and Gargantua's own (`gargantua`, `miller`, `mann`,
`mouth`, `k2`, `edmunds`: the hole's frame). An unknown id throws `no body <id>`. `pos` in M, `vel` in c, `dtau` the body's clock rate. Synchronous.
It is `bodyState(GARGANTUA_SYSTEM, id, t)` (src/system/our-side.ts), the same as `__bh.sys.bodyState`.

```js
// as missions.ts does, inside app.js(`…`)
const t = __bh.game.now(), iss = __bh.iss.orbit(t), E = __bh.ourState("earth", t);
```
*Used in:* about 7 files, e.g. `tests/flight/scenarios/missions.ts:32`.

### `__bh.sys` (the system: the hole's frame, our side, the geodesy)

An object of helpers for the frames and the navigation. Each member is listed below.

### `__bh.sys.bodyState(id, t)` → `{pos, vel, dtau}`

The same as `__bh.ourState`: a body of Gargantua's system at coordinate time `t` [M]; `pos` [M], `vel` [c]. Synchronous.

### `__bh.sys.bodyFixed(id, X, t)` → `[x, y, z]`

A point of the home frame `X` [M] at time `t` [M] on body `id`'s own turning axes [M] (`toBodyFixed`): to set a craft
against a runway or a place on the ground. Synchronous.

*Used in:* `ground-placement.e2e.test.ts`, `runway-placement.e2e.test.ts`.

### `__bh.sys.gears()` → `Record<string, GearDef>`

The craft's gears (`src/gear.ts` `GEARS`, keyed by vessel): `height` [m], `legs` (each `at` on the craft's axes — x
left, y up, z nose — [m], `stroke`, `share`, `wheel`, `brakes`, `steers`, `mu`), `sag`, `zeta`, `mu`, `muBrake`, `roll`.

*Used in:* `ground-placement.e2e.test.ts` (each leg's height over the ground).

### `__bh.sys.heightOverGround(id, X, t)` → number

A home-frame point's height over body `id`'s ground as drawn and flown [m] — the gear's own measure (the relief, the
runways levelled, over the WGS84 ellipsoid on the Earth; a carrier's deck under the point counts). Synchronous. **The
way to read a craft's AGL**: `__bh.sys.heightOverGround("earth", __bh.fleet.pose(__bh.fleet.active, t).X, t)` with
`t = __bh.time()` — the reference point's height, so subtract the gear height for the wheels (`__bh.sys.gears()`).

```js
// a leg's height: the craft's place plus the leg's offset on its axes (ground-placement.e2e.test.ts)
__bh.sys.heightOverGround("earth", legX, __bh.time())
```
*Used in:* `ground-placement.e2e.test.ts`.

### `__bh.sys.geoid(lat, lon)` → number

The geoid's height N over the WGS84 ellipsoid [m] at a latitude, longitude [°] (`src/system/geoid.ts`, EGM2008): the
sea's surface; the ground over the ellipsoid is its height above the sea plus N. 0 until the map is in (it loads
with the Earth's maps). Synchronous.

*Used in:* `geoid.e2e.test.ts`.

### `__bh.sys.groundAt(lat, lon)` → number

The Earth's ground [m over the ellipsoid] at a latitude, longitude [°], as stood on and drawn — the relief, the
runways levelled, the sea at the geoid. Synchronous. (25 Nov 2026: off a real airfield's paved strip — past its ends, beside its sides,
eased over 30 m — the level lifts only the land the data have, 0 … 0.3 m over the sea and up: `game/runway-grade.ts levelOver`, the
tracer's `runwayLevelOver`; SFO's bay before 28L, its data −0.3 to −1.5 m, is the sea's again, no longer the runway's 3.1 m.)

*Used in:* `geoid.e2e.test.ts`, `waterfront-runways.e2e.test.ts`.

### `__bh.sys.groundBareAt(lat, lon)` → number

The same ground as `groundAt` without the procedural detail — the data's alone (the tiles, the map), the runways' airfields levelled
(`our-surface.ts` `groundBare`; PLAN-APPROCHES §9 q. 4: what an approach is judged on). Under an airfield's approach funnel (PLAN-J7 J7-1,
`game/runway-grade.ts`: to 18.5 km before each end) the two are equal. Synchronous.

*Used in:* `j7-approach-ground.e2e.test.ts`.

### `__bh.sys.cells` (PLAN-J8 J8-3: the building cells' pool)

The far buildings' cells (`src/system/cell-pool.ts`, `cell-workers.ts`, `cell-worker.ts`; the format `building-cells.ts`): a z 15
cell's BD TOPO tile fetched (through the Service Worker) — outside the IGN's box, and where the BD TOPO has no building in the cell,
Overture Maps' z 14 tile instead (PLAN-J8 J8-7, `cell-overture.ts`, `cell-prep-overture.ts`: its four cells prepared once, no ground in
the data) —, decoded in a worker into 48-byte records (`cell-prep.ts`: one a building,
no roof planned), put in the prepared cache (Cache Storage `kerr-cells-v1`) and handed over.

- `want(list)` — the cells wanted now, the whole set: `{ x, y, priority, d }` (priority 0 in view and near · 1 on the track ·
  2 behind · 3 the rest; `d` [m], the order within a class). What is not in it is no longer wanted: dropped from the queue, its
  work under way cancelled. A cell handed once is not prepared again.
- `stats()` → `{ queued, running, done, beyond, prepared, cached, cancelled, dropped, failed, ms }`: `beyond` the wanted cells waiting
  past the queue's bound (256) at the last `want` — a gauge, they wait for the next —; `dropped` the queued cells that left the wanted
  set before their turn, each counted once (since 16 Nov 2026: before, every `want` added those beyond the bound — J8-4's want every
  2 s read 136 000 in five minutes). A cell that failed is not asked again before its wait — 5 s, doubling at each failure up to
  120 s; a success clears it — (16 Nov 2026: offline, J8-4's want every 2 s asked each failed cell again, 8 209 requests in a minute).
- `got()` → the cells handed since `clear()`: `{ key: "x/y", bytes, cached, ms }` (`cached`: from the prepared cache, no worker;
  `ms`: the worker's time, fetch and decoding).
- `clear()` — `got()` emptied.
- `gate()` → `{ limit, used, waiting, alone, spacingMs, entered, waited }` — the bound shared by the game's four cell pools (near meshes, buildings,
  forests, streets: `cell-workers.ts` `cellGate`, PLAN-REGLAGES-MACHINES M2, 9 Dec 2026). With `settings.lightCellsFlow` on (auto: tier ≤ 1,
  Sam's decision of 9 Dec 2026) `limit` is 1 and `spacingMs` 250: a cell's turn given back, the next waits 250 ms (the scene's turn alone
  is not held by the pause); `spacingMs` 0 otherwise. `limit` Infinity in the standard; 2 with
  `settings.lightSceneryStream` on (auto: tier ≤ 1) — the jobs then wait their turn, near meshes first, a turn held until the worker
  has ended its job (a cancelled one's decode included), the idle cell workers ended after 15 s (`CELL_WORKER_IDLE_MS`); `used` the
  turns taken now, `waiting` those queued, `entered`/`waited` since the page started. `alone` (9 Dec 2026): the scene's build holds
  its turn alone — `settings.lightSceneryBuild` on (auto: tier ≤ 1): the cells' jobs take their turns even unbounded, the scene's
  build waits for those under way and they wait for it (`scenery.ts` `buildGate`).

An offline zone (`__bh.pwa.zones`, PLAN-J8 J8-6: `src/system/zone-cells.ts`) prepares its BD TOPO cells into the same prepared cache
once its tiles are in, with a pool and a worker of its own (this pool's `want` is the far layer's whole set); its record's `cells`
says `{ count, buildings, bytes, failed, ms }`; a removal drops the cells no other zone holds.

*Used in:* `j8-cells.e2e.test.ts`, `j8-zone-cells.e2e.test.ts`.

### `__bh.sys.flightReady({ track? })` → Promise<{ ready, why, cells, far, track }> (PLAN-J8 J8-A)

« All loaded before the flight » (Sam, 16 Nov 2026): whether the place can be flown with nothing more to fetch — the ground's tiles
in (`earthTiles.pending`, `orthoPending` 0) and none failed (`standIns` 0: a tile whose load failed — offline, missing from a zone —
is no longer pending but drawn from its parent's), about the Moon or Mars their own tiles in (`moonTiles.pending` 0 while drawn —
« mars tiles n pending », PV5 3 Dec 2026), the near scene complete (`earthScenery.stats().status` ready, not the quick one, nothing
pending — none wanted where it is, `altitude` over 12 km, `away-from-earth`, `polar-limit`, `off`: nothing to wait for, PV5 3 Dec 2026), the building cells' pool idle (nothing queued, running, nor waiting past its bound — `__bh.sys.cells.stats()`), and with
the far layer on, its wanted cells all resident (`farBuildings().layer.missing`, when the layer says it) — the cells' pools and the far
layer only while a near scene is wanted: without one (over 12 km, in orbit…) none of them is drawn, they are said in `notes`
(« no near scene (altitude), not waited for: … ») and hold nothing (from orbit the pools' last gauges never emptied: 26 of the sky
film's 86 min waited for them, PV5 5 Dec 2026). `why`: what is not yet, in
words (the near scene pending with its reason — `earthScenery.pendingWhy()`: a scene being built, its step and kind; a new one wanted,
the drawn one's kind, the next's, since when asked or its error; drawn under 600 ms ago —, PLAN-VIDEOS-PROMO PV4); `cells`: the pool's stats; `far`: the layer's. The J8-A e2e waits on it before the take-off.

With `{ track: { points: [[lat, lon, altitude?], …] } }` — J8-A's flight (system/j8a-tracks.ts) — what the whole flight will ask, not only the
view at the start: a ready zone whose corridor covers every point (its building and street cells prepared), and every far cell within the
far layer's reach (20 km) of the track, every street cell within the lamps' (12 km), and — PLAN-J8 J8-8 — every mesh cell within
`MESH_NEAR_M` (1 500 m) of it in the IGN's box (the zone's `meshes` prepared) and every forest cell within `FOREST_NEAR_M`
(7 000 m; PLAN-J8 J8-8b: `zone.forests`, `kerr-forest-v1`), in their prepared caches (`kerr-cells-v1`,
`kerr-street-v5`, `kerr-mesh-v1`); `track` in the answer: the zone's id, the far, street and mesh cells missing. `notes`: what is said but
does not hold the flight — Sam's decision of 17 Nov 2026 (PLAN-J8 J8-A (c)), the far layer's reserve kept at 72 MiB: its cells refused for
the budget, all no nearer than 12 km, counted apart (« far layer: N past the budget, nearest X km »; over Paris's track 17.9 km and more);
a cell still pending, or a refused one nearer, holds it in `why`. Each prepared cache's keys are listed within 15 s: a listing that does not answer (behind a zone's writes) holds the flight, said (« the prepared cache … did not list its keys in 15 s »), and never hangs the check. The mesh cells' pool, once
asked, idle as the others'.

### `__bh.sys.census(lat, lon, ringsM?)` → Promise<{ cells, missing, rings: { outerM, buildings, tenMetres }[] }> (PLAN-J8 §0 criterion 1)

The census's side of « toute la vue »: the prepared building cells (`kerr-cells-v<format>`, read only — none prepared) within the last
ring of a place, their records counted by ring of horizontal distance (`zone-cells.ts` `censusRings`; `ringsM` the outer radii, rising,
default 0.5, 1, 2, 5, 10, 15, 20 km), and those 10 m long or more (a pixel's at ~15 km). `missing`: the cells within reach not in the
cache. Both census calls open the prepared cache once per call and read it in batches of at most 16 cells. The drawn count to
set against it is the render's (the far layer, the near meshes). *Used in:* `j8-a` (criterion 4, after each leg).

### `__bh.sys.drawnCensus(lat, lon, ringsM?)` → Promise<{ cells, rings: { outerM, buildings, tenMetres }[] }> (PLAN-J8 §0 criterion 1, the drawn side)

The same census over the building cells drawn now alone: `renderer.drawnBuildingCells()` — the far layer's resident cells not left to
the near meshes (`BuildingFar.drawnCells`) and the near meshes' resident ones (`NearMeshes.drawnCells`) —, read from the same cache, by
the same rings. The list of drawn cells is captured before the cache reads. Set against `census`: a ring's prepared buildings
not drawn are its shortfall (cell by cell: a cell is drawn whole or not).
*Used in:* `j8-a` (criterion 4: strict, 98 % or more drawn within 10 km).

### `__bh.sys.streets` (PLAN-J8 J8-L: the streets' cells' pool)

The lamps and the roads in cells (`src/system/street-cells.ts`, `street-prep.ts`; the cell worker's `kind: "street"`): a z 15 cell's
OpenMapTiles z 14 roads and, in France, its BD TOPO tile's `troncon_de_route`, the four building cells under it (their town), its four
street cells prepared and kept in Cache Storage `kerr-street-v5` — format 5 (J8-VB and J8-RP, 17 Nov 2026 — the railways' tracks as
segments of the class « rail », electrified in their surface, RP9; the older formats' caches deleted when the pool is first made): the lamps with their arm's heading, reach and variant (VB5a), every road's segments (width, lanes, ways, bridges
and tunnels, abscissa, the road's identity; Douglas-Peucker at 0.3 m, ≤ 250 m) with their continuations (VB6: the next segment driven at
each end) and surfaces (VB2: edge, centre and lane lines, kerb and pavements, inferred by class, width, lanes and place), the junctions,
the parked cars' places (VB4: along the urban streets, none near a junction or a building, kept by their seeds, at most 4 000 a cell
thinned evenly), the furniture (VB7, inferred: stop and yield lines, crossings and signals at the town junctions, guardrails along the
fast roads outside the towns and the bridges; the traffic's side by `drivesLeft`; the tunnels' mouths, J8-RP RP8), the bridges (J8-RP
RP4: a tile's bridge segments chained into decks — axis, width, layer, what they cross, least clearance, confirmed by the BD TOPO's
« Pont » constructions, open at a tile's edge —, each segment on one its index; no height: the drawing sets the deck between its
abutments' ground; `bridgePiers`), read as runs of the same road (`roadRuns`, J8-RP RP2: the BD TOPO's axis and width); its rules in
the file's header (`street-cells.ts`, `street-detail-prep.ts`) —, the asked one handed — its own pool (`cell-workers.ts` `streetPool()`, two workers). As `__bh.sys.cells`: `want(list)`,
`stats()`, `got()`, `clear()`. `flightReady()` waits on it once asked. *Used in:* `j8-street-cells.e2e.test.ts`.

### `__bh.sys.meshes` (PLAN-J8 J8-8: the near buildings' mesh cells' pool)

The near buildings' meshes in cells (`src/system/mesh-cells.ts` — the format, kerr-mesh-v1, agreed with the render session —,
`mesh-prep.ts`; the cell worker's `kind: "mesh"`): a z 15 cell's building cell (J8-2) first — its buildings, their ranks, its generation —,
then its BD TOPO tile planned and meshed as the near scene does (`building-mesh-prep.ts`, the code both workers share): each building's
packScenery leaves (its convex parts, its chimneys) and its parts' triangles, every height over its foot, the walls from 3 m below it, the
identity table by rank (first record, records, flags, first triangle, triangles, first vertex, foot over the ellipsoid — NaN when the source
has none; the roofs without a ridge measured by the IGN's canopy — the scene's `lidarRoof`, shared — where an offline zone holds the canopy, the cell flagged `Canopy` and keyed so, its buildings `Measured`; elsewhere guessed, `RoofGuessed`; the passages under its buildings opened from the tunnels of OpenMapTiles' z 14 tile over it — `building-passages.ts`, since 19 Dec 2026: a short tunnel mostly under footprints, the footprints it crosses cut along it and one raised piece over the road at its class's estimated clearance; a short street-level tunnel between two footprints and under none, a ceiling over the gap, `gapPassage` —, the cell flagged `Passages`; that tile not come: the cell made without them and not kept); kept in Cache Storage `kerr-mesh-v1` under the building cell's generation (recipe `r=5`); outside France (J8-7's Overture cells) its z 14 tile's four mesh cells made at once —
a building's parts (a tower, a spire) in its outline's stead as the scene draws them, no foot —; a cell of another source (OSM's alone)
empty, flagged `SourceLater`. Its own pool (`cell-workers.ts` `meshPool()`, two workers). As `__bh.sys.cells`: `want(list)`, `stats()`, `got()` (key,
bytes, buildings, triangles, from the cache, ms), `clear()`. Nothing draws from them yet (lot 2, the render session's). A corridor zone
prepares those within `MESH_NEAR_M` of its track (`zone.meshes`). *Used in:* `j8-mesh-cells.e2e.test.ts`.

### `__bh.sys.forests` (PLAN-J8 J8-8b: the forest's cells' pool)

The forest's world-fixed grid (`forest.ts`: 7 m cells by 4° bands, one tree at most each) cut by z 15 cell (`src/system/forest-cells.ts`
— the format, kerr-forest-v1, agreed with the render session —, `forest-prep.ts`, `forest-cover.ts`, `forest-exclusions.ts`; the cell
worker's `kind: "forest"`): a grid cell belongs to the z 15 cell holding its centre, unjittered (two windows for a cell across a band's
boundary); each decided as `growForest` decides it before the ground — its draw, the land cover's density (WorldCover's cells, the
scene's palette), the canopy where an offline zone holds it, the data's exclusions (OpenMapTiles' roads and waters at 7 m, the
footprints at 1.5 m) —, a candidate's word its class and its canopy (u16), 0 elsewhere; kept in Cache Storage `kerr-forest-v1` under the
building cell's generation. The scene (lot 2, the render session's) sets the kind, the height and the foot on its relief, refuses the
cliffs and the live exclusions (`sceneryExcluded`). Its own pool (`cell-workers.ts` `forestPool()`, two workers). As `__bh.sys.meshes`:
`want(list)`, `stats()`, `got()` (key, bytes, candidates, from the cache, ms), `clear()`. A corridor zone prepares those within
`FOREST_NEAR_M` (7 000 m — the scene plants its trees within its box's radius + 250 m) of its track (`zone.forests`; Paris's corridor 869
cells, ~29 MB). *Used in:* `j8-forest-cells.e2e.test.ts`.

### `__bh.sys.runways()` → `RunwayFrame[]`

The Earth's runways as drawn (`sites.ts` `EARTH_RUNWAYS`): each its `site`, its threshold's `origin` on the WGS84
surface (body-fixed metres), the unit `p` (the threshold's geodetic up), `along` (the landing direction) and `across`
(its right), its `elev` [m]. The paved strip is `RUNWAY_LENGTH` = 4 500 m from the threshold. A world runway (OurAirports,
PLAN-RADAR-AAA RD13) carries `world: { field, measuring, measured }`: its airfield's code, its level being measured, and how many times
it has been measured (`measured`: 1 at 5 s, 2 at 20 s after it was brought in — the finer relief's; a test waits for 2).

*Used in:* `ground-placement.e2e.test.ts`, `runway-placement.e2e.test.ts`, `world-runway.e2e.test.ts`, `hud-runway.e2e.test.ts`, `waterfront-runways.e2e.test.ts`.

### `__bh.sys.approaches(code)` → `Promise<Approach[]>`

An airfield's approaches (`src/world/approaches.ts` `approachesForAsync` — PLAN-APPROCHES AP0): every runway end's, the real ones first
(X-Plane's nav.dat localizers, the FAA's CIFP) then the built ones (`C31R`), its tile fetched first. Each `Approach`: `id` (« I31R » ILS,
« L31R » LOC, « X31R » LDA/SDF/IGS, « C31R » built), `field`, `rwy`, `kind`, `source`, `cycle`, the threshold `thr` (its elevation over the
sea), the final course `crs` [° true], the slope `angle` [°] and crossing height `tch` [m], the aids (`loc`, `gs`, `dme`, `markers`), the
decision height `dh`, the legs (`transitions`, `final`, `missed`). `[]` for an unknown code.

*Used in:* `approach-auto`, `approach-join`, `approach-wheel`, `approach-audio`, `approach-sample`, `a320-approach-join`, `a320-deck`,
`crew-approach` (e2e).

### `__bh.sys.geodetic()` → `{body, lat, lon, altM, radiusM} | null`

Where the camera is over the body it is nearest, on our side, at `sim.time`: `lat`, `lon` in degrees, `altM` = height over the ellipsoid [m],
`radiusM` = the body's equatorial radius [m] (`subsolar` uses the view's time instead). Null about the hole, when the camera is not on our side, or when the nearest body is the Sun (no surface to measure). Synchronous.

```js
const G = L ? null : __bh.sys.geodetic();   // tests/flight/scenarios/vertical.ts:49
```

### `__bh.sys.figure(id)` → `{ a, f } | null`

(PLAN-VIDEOS-PROMO PV5, 3 Dec 2026) One of our bodies' figure: its equatorial radius `a` [m] and its flattening `f` — the ellipsoid
over which its latitudes, longitudes and heights are taken (`bodyFixedOf`; WGS84 for the Earth, the giants' 1 bar ellipsoids, the
other worlds spheres; one of Gargantua's worlds — since 20 Dec 2026 —, its sphere: `game/place.ts theirFigure`). Null for an unknown id
and for Gargantua itself. *Used in:* `tests/e2e/lib/director.ts` (a `path` shot about another body: the look's heading and pitch over
that figure), `scripts/media/promo-edmunds.e2e.test.ts`.

```js
__bh.sys.figure("jupiter");   // { a: 71492000, f: 0.0648… }
```

### `__bh.sys.subsolar(id)` → `[lat, lon]`

The subsolar point of one of our bodies at the view's time: latitude and east longitude [°] on its own axes (its prime meridian
x, 90° east y, its pole z). The point opposite is its local midnight: where a camera stands in its shadow. *Used in:*
`tests/e2e/aurora-jupiter.e2e.test.ts`.

### `__bh.sys.homePosition()` → `[x, y, z] | null`

The camera's place in the home frame [M] (our universe, the mouth at the origin), when it is in the throat on our side
(`ell < 0`); null otherwise.

### `__bh.sys.look(id)` → look direction

Where the camera sees body `id` (CPU geodesics, retarded, aberrated): the `look` vector of `bodyLook`, in camera
coordinates (right, up, forward); on our side near the Earth, raised by refraction when `settings.refraction`.

### `__bh.sys.mouth(t?)` → `Mouth`

The wormhole's mouth at time `t` [M] (default: the scene's time): `C` (its centre, BH frame, M), `ex`, `ey`, `ez` (the mouth's
axes), `w` (its metric), `V` (the centre's coordinate velocity, c), `omega` (dφ/dt, 0 static), `rGlue`, `lGlue`, `lFar` (in M and ℓ). The default `t` is the wormhole module's scene time (set once a frame and by `setTime`). Synchronous. Mostly for the frame conversions.

### `__bh.sys.nav()` → nav \| null

The flown craft's navigation state on our side, the same as `__bh.camera.ourNav` with the camera's frame: `X` [M], `V` [c]
(home frame), `t` [M], `ref`, `refPos`, `refVel`, `radial`. Null elsewhere. What the autopilots fly from. (No test uses it yet.)

### `__bh.sys.viewUp()` → `[x, y, z] \| null`

The local vertical — the world's figure's normal, WGS84's geodetic one on the Earth — in the camera's coordinates (right, up,
forward), as the HUD's horizon takes it (`horizonAxes`). A direction `d` of `runwayView()` (same coordinates) is
`asin(d · viewUp / |d|)` above the horizontal. Null away from a world. *Used in:* `tests/e2e/hud-runway.e2e.test.ts`.

### `__bh.sys.predictClosest(id, days = 5)` → `{km, t, steps} \| null`

The planner's own prediction (no node) from the flown craft's state: its closest approach to body `id` within `days` days.
`km` = height above its surface [km], `t` = the time of that approach [M], `steps` = the path's points. Null if no state or not
within reach. Synchronous.

### `__bh.sys.predictAt(X, V, t, nodes, tAt)` → `{X, V, t}`

The planner's coast (`predictOurs`) from a state `X` [M], `V` [c] at time `t` [M], with burn `nodes` `{t, dv: [P, N, R]}`
(M and c), to the time `tAt` [M]; returns the state there. Use it to compare a planned burn with a flown one (the lab).

### `__bh.sys.setHolePose(settings, X, fwd, up?, vel?)` → void

Writes a pose as a camera orbiting the hole: `X` is the position in the hole frame [M] (Cartesian), `fwd` and `up` unit vectors,
`vel` the camera's 3-velocity [c]. The **first argument is the settings object** (`__bh.settings`). It writes into the settings —
`anchor = "hole"`, `distance`, `inclination` (clamped 0.2…179.8°), `azimuth`, `yaw`/`pitch`/`roll`, `velR/T/P` —; redraw with
`__bh.touch()`. (`tests/lowthrust-orbit.test.ts:24` and `tests/wormhole-flight.test.ts:23` are `bun test` unit tests that import
`src/camera` directly; no e2e calls it through `__bh`.)

### `__bh.sys.setHomePose(X, fwd, up?, vel?)` → void

The same, on our side of the wormhole: the **home frame** [M] (our mouth at the origin, beyond its throat); `X` [M], `fwd` and `up`
unit vectors, `vel` [c]. No settings argument (the settings are captured). Writes the pose into the settings
(src/camera.ts `setHomePose`); redraw with `__bh.touch()`.

```js
// tests/wormhole-arrival.test.ts:43 (vitest, direct import): X = our mouth's x + r, fwd -x, up +z, vel -0.01 c along x
__bh.sys.setHomePose([M0 + r, M1, M2], [-1, 0, 0], [0, 0, 1], [-0.01, 0, 0]);
```

### `__bh.radar` (the tactical picture)

The tactical picture (src/radar/picture.ts, PLAN-RADAR-AAA RD2). The pilot's radar screens, the crew's console and the
network all read this one list of tracks, built once a frame. Each track carries:

- the truth (`side`, `rt`, `lat`, `lon`, `h` over the WGS84 ellipsoid);
- what the sensors know (`sensors` bits RADAR 1, DATALINK 2, TCAS 4, AIS 8, DAS 16, EOTS 32, BRIEF 64; `iff`, `state`
  firm | coast | datalink | truth, `r` the sensors' estimate).

Missiles (`msl:`) and decoys (`cm:`) are tracks too.

### `__bh.radar.picture()` → `Picture \| null`

The picture this frame: `{t, fix, mode, beam, lock, selected, tracks, byId}`. Null away from the Earth's air.

### `__bh.radar.track(id)` → `PicTrack \| null`

One track by its id (`cmb:3`, `trf:4ca7b2`, `msl:12`, `cm:40`…).

### `__bh.radar.select(id)` → `id`

Selects a track on all the pilot's screens (`null`: none).

### `__bh.radar.hits()` → `{id, x, y, r}[]`

What a click in the view may select this frame (RD9): the HUD's scope's symbols and the tracks seen in the view, their
place and reach in CSS px. Since PLAN-APPROCHES AP5 the scope's airfields (`field:<code>`), the drawn approach's axes
(`appr:<id>`) and thresholds (`rwy:<end>`) too: a click on one chooses the approach there (`approachSelect`, « radar »). The
TSD's (`__bh.pcd.pcd.hits`): an airfield's touch spot 44 px, an approach's part 36 px (a track's 40), its action `{ kind:
"approach", field, approach?, rwy? }`; its header names the approach chosen (field, id, bearing and distance to its threshold)
in place of the nearest field.

### `__bh.radar.scope()` → `{range, disc}`

The HUD's scope as drawn last: its range [m] (the automatic choice too) and its disc (`{x, y, r}` CSS px, `at` when
drawn) — where the wheel steps its range (P11). *Used in:* `tests/e2e/radar-select.e2e.test.ts`.

### The TCAS and the spacecraft's sensors (RD4) — on `__bh.camera`

- `__bh.camera.tcas` → `TcasAdvisory[]` (src/radar/tcas.ts): the transponders heard, graded as TCAS II does —
  `{id, level: "other" | "proximate" | "TA" | "RA", tau, missD, missH, sense?: "climb" | "descend"}` —, the most urgent
  first. Each picture track also carries `tcas` and `ra`. `settings.tcas` off: empty.
- `__bh.camera.spacePic` → `SpacePic \| null` (controller/spacepic.ts): flying the Ranger, the Lander or the Endurance in
  our universe, `{ref, refPos, refVel, own: {p, v}, tracks, at}` — the body it is about and that body's state (home
  frame [M, c]), our place about it [m, m/s], the tracks on our LVLH axes (`lvlh` V-bar, H-bar, R-bar [m], `vlvlh`,
  `range`, `rate`, `sensors` RADAR 1 · LIDAR 2 · DATALINK 4, `hidden`, `ca`). Refreshed five times a second.
- `__bh.camera.radarSources` → `Map<string, (fix) => RadarObject[]>`: the radar's sources; a test may add its own
  (`tests/e2e/tcas.e2e.test.ts` puts an airliner head-on).

*Used in:* `tests/e2e/tcas.e2e.test.ts`, `tests/e2e/space-sensors.e2e.test.ts`, `tests/e2e/missile-cues.e2e.test.ts`.

### `__bh.flight.hud` → FlightHud

The flight HUD (ui/flighthud.ts). `tacMap` is its tactical map (ui/jetmap.ts, PLAN-RADAR-AAA RD15): `rangeKm`, `range`
(the step), `northUp`, `hitsNow()` (where each track was drawn, in CSS px on its canvas), `draw(data)`. `tacRangeKm()`
gives the range, `pickTrack(x, y)` the track under a click in the view. PLAN-APPROCHES AP4: `fieldHitsNow()` (each airfield
drawn: its code, x, y), `approachHitsNow()` (the approach's parts to click: `{ approach }` on an axis 6 NM out, `{ rwy }` at a
threshold), `profile` (the vertical profile under the map, the PROF button); a field's card (`[data-testid=jm-card]`) lists the
automatic choice and why, each end's wind and approaches (chips `jm-appr-<id>`), « Arm the approach » (`jm-arm`), « Auto »,
« Vectors » / « By its transition », « Direct », « Add to the plan ». The data: `camera.approachMapData()` (the approach
engaged, else selected, else the plan's destination's — `world/approach-draw.ts` MapApproach: its fixes by role, missed
approach, hold, join, profile, the field's others) and `camera.approachCard(field)` (FieldCard).

(29 Dec 2026, PLAN-CARTES-AAA) `tacMap.state()` → `{ body (`earth`, `moon`, `mars`), lat, lon (its middle [°]), rangeKm, follow, northUp, auto, base, layers, complete (every
tile in view in), drawMs, worker (the tiles painted off the page's thread), level, tiles, inView, flying, paintMs }`; `tacMap.setRange(km)`, `tacMap.goTo(lat, lon, km?)`,
`tacMap.screenOf(lat, lon)` → a place's point on the page [CSS px], `tacMap.frameMission()`, `tacMap.setBase("night" | "relief" | "satellite")`, `tacMap.setLayer(id, on)`, `tacMap.apply({ base, rangeKm, lat, lon, follow })`. The range is
continuous: `range = n` sets the n-th of 2, 5, 10, 20, 40, 80, 160, 320 km, `rangeKm` reads what the wheel left.

### `__bh.radar.stats()` → `{n, bySource, ms}`

The track count, the count per source prefix, and the building time [ms, smoothed].

### `__bh.iss` (the space station)

The station's orbit (SGP4 from the latest elements), the tracker the game flies it with, its geometry, and the start beside it.

### `__bh.iss.elements()` → Elements

The orbital elements in use: `epochMs` [ms, UTC], `n` [rev/day], `e`, `i` [deg], and the others (SGP4's mean elements). Fetched once
and cached 6 h in the browser; a newer set replaces them. Synchronous.

### `__bh.iss.orbit(t)` → `{X, V} \| null`

The station's place and velocity at time `t` [M] in the home frame: `X` [M] is the **absolute** home-frame position (the Earth's
position plus SGP4's TEME turned by GMST onto the Earth's axes), `V` [c] the Earth's velocity plus the station's.
Null when its orbit has decayed in the propagation. Synchronous.

```js
const iss = __bh.iss.orbit(__bh.game.now());   // tests/flight/scenarios/missions.ts:32
```

### `__bh.iss.track` → IssTracker

The station the renderer and the game fly: `state(t, ship)` returns `{X, V}` at `t` [M], flown from its last state when the ship
is within reach (its own fall), else SGP4. `peek(t)` gives the place without changing the tracker. Fields: `near` (boolean),
`anchors` (times it was put back on SGP4).

### `__bh.iss.start(t, dist = 150, offset = [0, 0, 0])` → `{X, fwd, up, vel} \| null`

A start beside the station: the Ranger `dist` **metres** out along the axis of IDA-2 (Harmony's forward port), nose along that axis,
top to the zenith, its rear hatch to the port. `offset` [m, in the station's frame]. Returns the position `X` [M] and
`fwd`, `up` (unit), `vel` [c] in the home frame; null when the orbit has decayed. Use it to start a docking test:

```js
const p = __bh.iss.start(__bh.game.now(), 150, [0, 0, 0]);  // tests/flight/scenarios/dock.ts:14
```

### `__bh.iss.station` → `{joints, ports}`

The station's geometry (src/station.ts): its joints (the moving parts, their axes) and its ports (`name`, `centre`, `axis`, in the
station frame, m). The ports: "IDA-2 · Harmony forward", "IDA-3 · Harmony zenith".

### `__bh.iss.axes(X, V, t)` → `[x, y, z]`

The station's LVLH axes at a state (home frame: `X`, `V` from `track.peek(t)`) and time — `x` ahead (+XVV), `y` starboard, `z`
nadir —, unit vectors (`issAxes` in `src/system/iss.ts`): the frame of its parts and of its live-stream cameras. *Used in:*
`tests/e2e/iss-cameras.e2e.test.ts`.

### `__bh.iss.setElements(omm)` → number

Q6-ISS ISS5: the station's elements given — CelesTrak's GP JSON object (`EPOCH`, `MEAN_MOTION`, …) — used if newer than those in
use (`setIssElements` in `src/system/iss.ts`); returns the epoch in use [ms]. The game fetches the latest itself
(`refreshIssElements`); a test with its network closed gets the bundled elements of 1 October 2026 — weeks off, minutes along the
orbit —, and gives the day's this way. *Used in:* `tests/e2e/iss-cameras.e2e.test.ts` (`ISS_AT`).

### `__bh.iss.cameraFrame(id)` → `{ mount, look, up, right, fovDeg }`

A live-stream camera's native framing on those axes (`issCameraFrame` in `src/system/iss-cameras.ts`): its mount [m], its line
of sight, the picture's up and right, its field across [°] — what `__bh.issCamera(id)` draws. *Used in:*
`tests/e2e/iss-cameras.e2e.test.ts`.

### `__bh.iss.hulls` → `{ranger, station}`

The collision hulls (src/system/collide.ts): `ranger` is the Ranger's hull (an object with a `bvh`, as docking.ts reads it), `station` the
station's parts (an array of BVH or null).

### `__bh.soho` (SOHO, its flight and its visit)

SOHO where it really was (`src/system/soho.ts`, `assets/soho/orbit.bin`: JPL Horizons, 2 Dec 1995 → Feb 2027; a computed halo outside),
drawn by `src/soho/renderer.ts`. Plan: [PLAN-SOHO-AAA](PLAN-SOHO-AAA.md).

- `__bh.soho.orbit(t)` → `{X, V, real} | null`: its state at a scene time [M] (home frame); null before it was in orbit; `real`: its flown trajectory.
- `__bh.soho.track` → ProbeTracker (as `__bh.jwst.track`); `pinned`: held to its own orbit whoever is near (its visit).
- `__bh.soho.axes(X, V, t)` → `[x, y, z]`: x to the Sun, z its upright (turned over by its 180° rolls), y along its arrays.
- `__bh.soho.craft()` → its state now: its health, its arrays (0 folded … 1 open), its antenna, how far that points from the Earth, the Centaur while it can be seen (`centaur: {axes, at, burn}`).
- `__bh.soho.rocket()` → its launcher now (`src/soho/launcher.ts`): `{parts: [{piece, group, held, m}], frost, burn}`, undefined out of its flight; `__bh.soho.launch()` → the climb's
  instants [s from the lift-off] and its state now (`src/system/soho-launch.ts`: height, speed, felt acceleration, mass).
- `__bh.soho.start(t, dist)`: a pose before it, as `__bh.jwst.start`. `loaded()`, `span()` [TDB s past J2000], `at(iso | ms)` → the scene's time [M].
- `__bh.soho.look(o?)`: what is shown of it — `{explode, shown, glow, others, fill}` (`src/soho/pose.ts`) —, merged, read back.
- `__bh.soho.gpu()` → `{ready, preparing, stats, rect}`, as JWST's; `stats.sunOnPicture`: the Sun's light on it as exposed.

### `__bh.soho.tour` → SohoApi

Its documentary visit (`src/soho/api.ts`), the same object as the page's buttons and TARS's `soho`: `start(chapter = 1)` (a number from 1,
an id or a title — the first is `launch` —; resolves to null, or why not), `show(instrument | null)`, `goDate(ms)`, `sun(ms?, layer?)` (its picture nearest a date, over the Sun — `src/soho/live.ts`, asked of
Helioviewer), `at(ms)` (what a date had: wind, protons, eruptions, event), `state()`. `visit` is the machine itself (`src/soho/visit.ts`): `next()`, `prev()`, `toChapter(k)`, `toggle()`,
`hold()` (the camera to the visitor), `pick(id)`, `setExplode(on)`, `setFill(on)`, `turn(daz, del, zoom)`, `stop()`. Beginning sets the
whole game aside; ending gives it back as it was.

### `__bh.jwst` (James Webb Space Telescope at Sun–Earth L2)

The James Webb Space Telescope flying on its Southern Halo orbit around Sun–Earth L2 (`src/system/jwst.ts`, `assets/jwst/jwst.bin`).

### `__bh.jwst.orbit(t)` → `{X, V} \| null`

JWST's deterministic Southern Halo orbit state at scene time `t` [M] in the home frame (`X` [M], `V` [c]).

### `__bh.jwst.track` → JwstTracker

The live tracker (`state(t, ship)`, `peek(t)`, `near`, `anchors`): deterministic Halo orbit afar; within 50 km of the player's craft, integrated with `gravityHome` velocity Verlet so relative drift is zero during formation flight. One writer: the simulation's step calls `state` with the craft's position (`controller/stationkeep.ts` `jwstFollow`, from `sim.ts`); the renderer, the maps, the HUD and station keeping only `peek` (since 2026-11-24: the renderer's `state` with the camera's position could re-anchor it).

### `__bh.jwst.axes(X, V, t)` → `[ex, ey, ez]`

JWST's real sun-shielding attitude in the home frame (`-Y` Kapton sunshield toward the Sun, `+Y` cold 6.5 m gold primary mirror side, `+Z` optical boresight — the secondary mirror stands in front of the primary along `+Z` in `jwst.bin`).

### `__bh.jwst.start(t, dist = 42)` → `{X, fwd, up, vel} \| null`

Starting pose `dist` metres (default 42; the Go to of the camera panel asks 38) from JWST on its cold gold-mirror side (`+X`, `+Y`, `+Z` of its axes), matching its velocity.

### `__bh.jwst.gpu()` → `{ready, preparing, stats, rect}`

Its renderer's life cycle (`src/jwst.ts`): `ready` (pipelines and mesh made), `preparing` (under way: begun within 100 000 km), `stats` (`prepared`, `released` — its GPU memory let go after 120 s beyond 300 000 km —, `shadowDraws` — the shadow map drawn again only when the Sun moves in its frame —, `draws`), `rect` (its box this frame, `[0, 0, 0, 0]` when not drawn: farther than 2 000 km or under 1 px of radius). *Used in:* `tests/e2e/lagrange-jwst.e2e.test.ts`.

### `__bh.jwst.haloLoop(t0, n = 96)` → `Vec3[]`

Sampled closed 3D Southern Halo loop of JWST around Sun–Earth L2 at epoch `t0` [M] (for 3D maps).

### `__bh.lagrange` (Lagrange points, stability, and 3D Halo orbits)

CR3BP/ER3BP Lagrange points (`lag:<secondary>:<1..5>`), linear/Routh stability analysis, real N-body stability probes, and 3rd-order Richardson + differentially-corrected Halo orbits (`src/system/lagrange.ts`).

### `__bh.lagrange.state(id, t)` → `LagrangeState \| null`

Position, velocity and acceleration (`pos`, `vel`, `acc`: each the exact time derivative of the one before — the pair's frame turning, tilting and breathing), synodic frame (its `omegaVec` the full rotation), Hill radius, and dimensionless offset `gamma` for a Lagrange point (e.g. `"lag:earth:2"`, `"lag:moon:4"`) at scene time `t` [M]. A Sun–planet pair is the Sun and the planet with its moons (their barycentre: Sun–(Earth+Moon)).

### `__bh.lagrange.stability(id, t?)` → `LagrangeStability \| null`

Linear stability eigenvalues, Routh criterion check (`linearlyStable`, `kind`), e-folding divergence time `eFoldDays`, in-plane/vertical/libration periods, and Jacobi constant `jacobi`.

### `__bh.lagrange.halo(id, t, params?)` → `HaloStateResult \| null`

Evaluates a 3rd-order Richardson Halo orbit (for L1–L3) or the linear libration loop (for L4–L5: the short-period eigen-mode in the plane, its eigenvector on the synodic axes, and the vertical mode at the pair's rate) at scene time `t` [M]: inertial `pos`, `vel`, `acc` (exact derivatives), synodic offset `synM` [m], mean period `periodM`/`periodDays`, `phase` and the amplitude flown `azM`. `params`: `azM` [m], `branch` (−1 south, JWST's), `phase0` — the phase at the pair's synodic angle θ = 0: the phase runs as τ = ν θ(t) + phase0 (θ unwrapped about the mean motion), so any date gives the same orbit (until 2026-11-24 it ran as the day's angular rate × the time from 2067, off by up to 28 km/s at Earth–Moon L2).

### `__bh.lagrange.haloLoop(id, t0, params?, n = 96)` → `Vec3[]`

Sampled closed 3D Halo / libration loop around `id` at epoch `t0` [M] (about L4/L5: the next in-plane period from the phase at `t0`).

### `__bh.lagrange.defaultAzM(id, t?)` → number

Default vertical Halo amplitude `A_z` [m] for `id` (260 000 km for Sun–Earth L1/L2, 12 000 km for Earth–Moon L1/L2; else from the pair's reference length — `t` no longer used: a constant of the point).

### `__bh.lagrange.azRange(id)` → `{minM, maxM} \| null`

The amplitudes the point's orbits can take [m]: Richardson's expansion's range about L1–L3 (0.01–0.65 γ R̄), the linear loops' about L4/L5 (10⁻⁵–0.05 R̄). The flight computer's Halo A_z field clamps to it with a message; the planner's note says the amplitude flown.

### `__bh.lagrange.phase0At(id, t, tau, params?)` → number

The `phase0` that puts the orbit at phase `tau` at time `t` (0: the Halo's x–z plane crossing nearest the secondary).

### `__bh.lagrange.refineHalo(id, t0, params?)` → `HaloRefinement \| null`

Full N-body differential corrector (shooting in `predictOurs`) that refines a 3rd-order Richardson Halo initial condition into a periodic N-body Halo orbit around `id`.

### `__bh.lagrange.testStability(id, t0, days?, perturbKm?)` → `NBodyStabilityReport \| null`

Full N-body stability probe in `predictOurs`: places a test particle perturbed by `perturbKm` from `id` and integrates for `days`, returning sampled synodic offsets, `maxOffsetKm`, `finalOffsetKm`, and `growthRatio`.

### `__bh.lagrange.idsFor(secondary)` → `LagrangeId[]`

Returns the five canonical Lagrange point IDs (`lag:<secondary>:1` … `:5`) for a secondary body (e.g. `"earth"`, `"moon"`, `"jupiter"`).

### `__bh.lagrange.resolve(query, contextSecondary?)` → `LagrangeId \| null`

Resolves French or English human names (`"SE-L2"`, `"Soleil-Terre L2"`, `"Earth-Moon L4"`, `"lag:earth:2"`, …) into a canonical `LagrangeId`.

### `__bh.sky` (the sky chart)

The chart of constellations and named stars (src/skychart.ts). Named stars and constellations are looked up on our side only.

### `__bh.sky.goTo(name)` → void

Turns the view to a constellation (by name or its abbreviation) or a named star (a name in `NAMED_STARS`). Unknown names throw
`no constellation or star named …`. On the ship it turns the look; off our side it shows a toast and returns.

### `__bh.sky.update()` → void

Rebuilds the chart now (a video frame). It is `updateChart(true)`.

### `__bh.sky.chart()` → ChartFrame \| null

What the chart drew this frame: `segs` (Float32Array of the line segments), `count`, `labels` (on screen, NDC), `picks` (the named
stars and constellations on the screen: `{kind, index, x, y}`, NDC), `figures` (for hovering a constellation), `horizon`.

### `__bh.cabinPick(ndcX, ndcY)` → CabinHit \| null

What a pixel shows in the Ranger's cabin. `ndcX`, `ndcY` in −1…1, y up. Returns the first cabin face along the ray: `t` (distance
from the eye, m), `p` (the point, ship frame, m), `n` (its normal, towards the eye), `mat` (the material id: 60 floor … 68 screens …
72 sticks, scripts/build-cockpit.ts), and on a screen: `screen: {slot, u, v}` (the display 0…7 and the point on it, 0…1).
Null when nothing is hit within 8 m (or the cabin is not loaded). Synchronous.

### `__bh.cockpitControlAt(id)` → `[x, y] \| null`

Where a cockpit control is in the view: the centre of its box, in NDC (−1…1, y up). Null only for an unknown id, before a first
frame, or a control **behind the eye**; a control off-screen comes back with |x| or |y| > 1 — check the range before clicking.
`id` is one of: `gear`, `flaps`, `airBrake`, `dimmer`, `night`, `navLights`, `strobe`, `landingLights`, `autoTakeoff`, `autoCirc`,
`autoApproach`, `holdPrograde`, `holdRetrograde`, `holdTarget`, `assist`, `autoEntry`, `autoLand`, `sas`, `chrono`, `apOff`,
`rcsMode`, `masterCaution`
(src/cockpit/controls.ts). Aim first with `__bh.camera.setLook(yaw, pitch)` (degrees).

```js
await app.js(`(__bh.camera.setLook(${yaw}, ${pitch}), true)`);
const n = __bh.cockpitControlAt("sas");   // then map NDC to CSS px, see tests/e2e/cockpit.e2e.test.ts:31
```
*Used in:* `tests/e2e/cockpit.e2e.test.ts:31`, `tests/e2e/cockpit-flight.e2e.test.ts:27`.

### `__bh.cockpitScreenPoint(slot, page)` → `[x, y] \| null`

A point of the view (NDC, y up) on display `slot` (0…7), on its tab for `page`. The view is scanned (±0.95 NDC in steps of 0.012); null when the display is not in view.
`page` is one of the `PAGES`: `pfd`, `orbit`, `nav`, `systems`, `docking`, `plan`, `clocks`, `log`, `approach`, `landing`, `ckl`, `eecom`
(src/ui/cockpitscreens.ts).

```js
const n = await app.js(`__bh.cockpitScreenPoint(0, "orbit")`);   // tests/e2e/cockpit.e2e.test.ts:121
```

### `__bh.cockpitScreens` → CockpitScreens

The cabin's eight displays (canvas: 4 × 2 slots of 512 px, the PFD first). Its `pages` array holds each display's page (`PageId \| null`: null
is its automatic page, `SLOT_PAGE`: pfd, orbit, nav, systems, docking, plan, clocks, log). Methods: `setPage(slot, page)`, `clickScreen(slot, u, v)`,
`hoverScreen(slot, u, v)`, `actAt(slot, u, v)` (the action under a point, or null), `pagesSetting()` (the setting's string), `message(text)`, `draw(d)`; `glow` (Float32Array \| null: the displays' mean colours, which light the cabin).

```js
__bh.cockpitScreens.pages[0]   // "orbit" after the test sets it (tests/e2e/cockpit.e2e.test.ts:131)
```

---

## The aircraft's game and the network — `__bh.flight`, `__bh.net`

The F-35's pages and lessons (docs/PLAN-F35.md, docs/PLAN-AVIATION-AAA.md), built in `src/main.ts`, and the room
(docs/PLAN-RESEAU.md, docs/NETWORK.md). Neither is in the walker's namespaces (`tests/e2e/lib/bh-api.ts` `NAMESPACES`):
their members are documented here as tests use them; the classes behind them are their full reference. Placing calls
(`missions.fly`, `views.fly`, `school.demo` / `tryIt` / `guided`) place the craft and return what the game says.

### `__bh.flight` → object

| member | what it is |
|---|---|
| `hub` | the flight prepared (`ui/flighthub.ts` `FlightHub`): `open()` shows its card (airfield, start, hour, weather, fuel, a plan), `go()` flies it, `isOpen` |
| `route` | the flight plan beside the full-screen chart (`ui/chart/plan.ts` `ChartPlan`): `open()` (each click then lays a point), `close()`, `isOpen` |
| `challenges` | Challenges (`ui/challengepanel.ts` `ChallengePanel`): `open()`, `isOpen`, `go(def)` a challenge, `fight(scenario)`, `mission(spec)`, `figure(id \| "box", "demo" \| "judge")` |
| `missions` | the air missions (P1–P3): `list()` → `{ id, title }[]`; `spec(x)` (an id, or a spec); `fly(x, { lead?, side?, role? })` flies one (an id such as `"antiship"`, `"corsica-strike"`, `"team-2v2"`, `"guerre-med"` — PLAN-GUERRE-AAA W7c, off the Charles de Gaulle: Cuers's SA-11, the Route Napoléon's column, two fighters, back aboard —, `"cargo-escorte"` — W9: a cargo A320 escorted, two fighters sent after it —, or a spec object; a unit may drive a road of the war's, `road: { id: "napoleon" \| "cuers", s, speed?, convoy? }`, kind `aaa` an anti-aircraft gun; an airliner `fleet: true` is flown as an A320 of the fleet to its route's last point, its target its stand-in; a fighter `prey: "<unit>"` goes after that unit, not the player); `brief(x)` its briefing screen; `abort()`; `state()` → `{ id, t, state, status, deck, pending }` \| null; `last()` the last one ended (its debrief) \| null; `map` (`MissionMap`), `editor` (`MissionEditor` — W11, 2 Dec 2026: `draft`, `tab` (`map` \| `objectives` \| `triggers` \| `start` \| `library`), `load(spec)`, `importFiles(files)` → how many kept, W11d's `ruler` (its points), `previewT` (the preview's time [s], null off), `search(text)`, `undo()`, `redo()`, `act("fly" \| "link" \| "keep" \| "json")`; the war templates `src/game/war-templates.ts` — `war-convoi`, `war-cuers`, `war-ravito`, `war-interception`, `war-navale`, `war-cap` — also in `list()`; a unit `tanker: true` is TEXACO on its racetrack, the fleet's); a given mission edited keeps its objectives' ids (`objIds`: its triggers' `done` still name them); `link(x)` its `#mission=` address; `mine()` the player's own |
| `views` | the views of exception (S2): `open()` their page, `fly(id)` one placed and flown, `list()` their ids |
| `replay` | the replay (S3): `open()`, `trailer()`, `shot(m)` a camera held (`"auto"`, `"chase"`, `"orbit"`, `"flyby"`, `"cockpit"`, `"target"`), `seek(s)` (seconds from the tape's end, ≤ 0), `play(on)`, `video(draft = true)` the trailer rendered as a video, `close()`, `state()` → `{ active, t, length, playing, mode, shot, booms, trailer, moments }`, `tape()` → `{ seconds, frames, end, trailMs }` (`trailMs`: the longest rebuild of the trails since last asked), `videoState()`, `videoStop()` |
| `school` | the flight school (A4, I3); see below |

*Used in:* about 23 e2e files — `f35-*.e2e.test.ts`, `mission*.e2e.test.ts`, `s1-missions`, `s2-views`, `s3-replay`,
`wreck-replay`, `shootdown*`, `gibraltar-shots`, `course`, `instructor`, `radio`, `school-demos`.

### `__bh.flight.school` → object

| member | what it does |
|---|---|
| `open()` | the flight school's page (`ui/instructor.ts` `flightSchool`: the lessons' cards; each card's *Watch the demonstration* is `data-testid="lesson-demo"`) |
| `demo(id)` | the lesson `id` placed and flown by TARS whole, the pilot's part too (`LessonId`, `src/game/lessons.ts`: `"first"`, `"circuit"`, `"landing"`, `"ils"`, `"case1"`, `"formation"`, `"intercept"`, `"guns"`, or a figure's id — `"loop"`, `"immelmann"`, `"splitS"`, `"aileronRoll"`, `"barrelRoll"`, `"cuban8"`, `"inverted"`, `"highAlpha"`, `"reversal"`, `"spin"`) |
| `tryIt(id)` | the same lesson flown by the pilot, the instructor watching |
| `guided(id)` | TARS flies the first part, then hands over (I3) |
| `state()` | the lesson flown now, for the page and the tests (`camera.courseState()`) |

Each placing begins clean: the pause and the craft-lost screen lifted, the last lesson's autopilots (its carrier pass,
deck recovery, figure, intercept, formation, holds) let go, the engine running.

`state()` returns:

| field | meaning |
|---|---|
| `id`, `mode` | the lesson flown (null: none) and how (`"demo"`, `"try"`, `"guided"`) |
| `step`, `steps` | its step now (1-based; 0: none) of how many |
| `who`, `name` | who flies the step (TARS or the pilot) and its name |
| `stepT`, `stepMax` | the step's time [s] and its most (null: none) — a step ended by its most is listed in `late` |
| `t` | the lesson's time [s] |
| `left` | what is left of the step, in its own measure (a distance to the threshold, to the axis, to the carrier, the target's range, the deviations…), null when it has none |
| `stalled` | how long [s] the step has not come nearer its end (`left` not down by 1 %); a demonstration stalled 90 s is given up and says so |
| `late` | the steps ended by their time at most |
| `last` | the last lesson's end (`camera.courseLast`: `{ id, mode, t, late, failed? }`) or null |

```js
__bh.flight.school.demo("landing");
// …then every 2 s, as the watchdog of school-demos.e2e.test.ts:
const s = __bh.flight.school.state(); [s.step, s.steps, s.name, s.left, s.stalled]
```
*Used in:* `school-demos.e2e.test.ts` (real clicks to start, `state()` as its watchdog), `course.e2e.test.ts`,
`instructor.e2e.test.ts`.

- `space(id, mode)` — a space school's lesson (PLAN-VAISSEAUX X9, `game/spacecourse.ts`: `"attitude"`, `"holds"`,
  `"orbit-basics"`, `"hohmann"`, `"plane"`, `"rendezvous"`, `"docking"`, `"entry"`, `"glide"`, `"lunar-descent"`,
  `"ascent"`, `"endurance-dock"`, `"slingshot"`, `"relativity"`, `"emergencies"`) set up then begun, `mode`
  `"guided"` · `"demo"` · `"try"`; its run is `__bh.camera.spaceCourse` (null once ended, its report then).

### `__bh.flight.spaceChallenges` → object

The spacecraft's challenges (PLAN-VAISSEAUX X10, `game/spacechallenges.ts`, `controller/spacechallenge.ts`).

| member | what |
|---|---|
| `open()` | their panel (`ui/spacechallenges.ts`; each card's button `data-testid="space-chal-<id>"`) |
| `go(id)` | one set up then begun: `"dock-clock"`, `"lunar-pin"`, `"mars-pin"`, `"hoverslam"`, `"entry-corridor"`, `"rdv-dv"`, `"endurance-spin"`; its run is `__bh.camera.spaceChal` (null once ended, its report then); the bests kept in `localStorage["kerr.space.bests"]` |

### `__bh.flight.spaceMissions` → object

The spacecraft's missions and the Interstellar campaign (PLAN-VAISSEAUX X11, `game/spacemissions.ts`,
`controller/spacemission.ts`, `ui/spacemissions.ts`).

| member | what |
|---|---|
| `open()` | their panel: the campaign's chapters (a chapter locked until the one before is flown whole) and the library; each card's button `data-testid="space-mission-<id>"`; the editor's button `smed-open` |
| `go(id)` | one set up then begun: `"artemis-2"`, `"iss"`, `"moon-landing"`, `"mars-landing"`, `"rescue"`, `"c1-launch"` … `"c7-edmunds"`; its run is `__bh.camera.spaceMission` (null once ended, its debrief then); the campaign's progress in `localStorage["kerr.space.campaign"]` |
| `fly(M)` | a mission made (`SpaceMission`: its `start` may be a `save`) set up then begun |
| `link(M)` | its link (`#smission=…`, the base64url of its JSON): opened, the page flies it |

### `__bh.net` → NetPanel (src/ui/netpanel.ts)

The room: the Network panel and, once a room was asked for, the network's client and its parts (the network's code is
loaded on demand; in the solo game `net`, `session`, `match` and `voice` stay null and `loaded` false).

| member | what it is |
|---|---|
| `open()`, `closePanel()`, `isOpen` | the Network panel |
| `openTab(tab)` | the panel opened on a tab: `"crew"`, `"fleet"`, `"results"`, `"match"`, `"voice"`, `"screens"` (7 test files) |
| `loaded` | whether the network's code was loaded at all |
| `setName(name, colour?)` | the player's name (24 characters at most) and colour, kept and sent to the room |
| `create(name?, password?)` | creates a room and joins it as its pilot (Promise) |
| `join(code, role = "pilot", password?)` | joins a room (`"pilot"`, `"spectator"`, `"instruments"`) (Promise) |
| `leave()` | out of the room: back to the solo game |
| `teleport(slot, gap?)` | Beside: our craft put beside another's (on foot, beside him on foot); what is said |
| `formation(slot, { side?, gap?, back?, up? }?)` | formation flight on another's craft (again on the same slot: off). Far (> 20 km) or not flying: Beside first. With no option, our place is the first free on his wing (`session.freePlace`); all taken, trailing him. What is said |
| `follow(slot)` | every view on another pilot's craft, ours flown on by its autopilot meanwhile (29 Dec 2026); what is said, or why not (a fight, a Shuttle gliding by hand) |
| `takeBack()` | our own craft in our hands again, where it has come to, its autopilot still on (⇧K); what is said |
| `held()` | our craft while it is held: `craft`, `how` (`"auto"`, `"orbit"`, `"ground"`, `"drift"`, `"ejected"`), `asked` (`altM`, `headingDeg`, `autopilot`), `altM` over the sea, `headingDeg`, `speedMps`, `fuelKg`, `danger` (`{ said, agoS }`), `lost` — null: in our hands |
| `radar()` | the others on the F-35's radar this frame |
| `crewLink(code?)`, `showCrew()`, `link(code)` | the crew console's link (`crew/#join=`), its panel, the game's `#join=` link |
| `net` | the client (`src/net/client.ts`): `room` (`code`, `slot`, `name`, `role`, `members` — each with `away: true` while out of view, 13 Nov 2026 —, `clock.warp`, `wants`), **`presence(away)`** (out of view or back, told to the room — what the page does itself on `visibilitychange`, `src/game/out-of-view.ts`; false when the server lacks the `"presence"` feature), `clock.synced`, `roomNow()` (the room's clock [s]), `roomWarp`, `remotes.track(slot)` (another's interpolated craft), `mesh` (the direct links), `mine`, `iceServers`, `event(e)`, **`inbound`** (the input boundary, src/net/inbound.ts: `events` taken, `rejected` dropped as malformed, `failed` listeners or network frame steps that threw, `samplesRejected`, `lastRejected`, `lastFailure` — RD1, 13 Nov 2026) |
| `session` | flying together (`ui/netsession.ts` `NetSession`): **`held`** (29 Dec 2026 — `game/heldcraft.ts` `HeldCraft`: our own craft flown on by its autopilot while another player is followed: `c` its controller or null, `run(f)` reads it with our fleet in place, `how`, `why` it was lost), `heldRefusal()` (why an order to it is refused, or null); **`theatre`** (W10, 2 Dec 2026 — `ui/nettheatre.ts` `NetTheatre`: a shared mission's theatre — its leader's targets sent, `thr` who once a second and `thw` where ten times a second; a joiner's their mirrors, `leader` the slot followed, `map` his ids → ours, `sent`/`got` counts of rosters, poses and hits `thh`), **`flies`** (each player's craft told at a possession — `pos`: `{ t, cs }`) and **`typeOf(slot)`** (« A320 CARGO 01 »), `others()`, `tags`, `follow` (a player followed), `teleport`, `formation`, `formSlot()` (whose wing we fly), **`freePlace(lead)`** (the first free place 2–4 on `lead`'s wing — his AI wingmen's and the others' heard taken; 0: none), **`leaders()`** (the room's pilots flying in the Earth's air: whose wing the wheel offers), **`formOf`** (whose wing each player flies, heard by the `fml` event every 2 s: `{ lead, pos, at }`), `placeAtPort`, `aboard`, `links`, `lag` (our scene's time less the room's [s]), **`outOfView(away, awayS)`** (the room told; back, the scene set on the room's hour at the next frame and said), `bumped`, `offer` / `acceptWarp()` (a speed-up asked), `resume()` |
| `match` | the room's match (`ui/netmatch.ts` `NetMatch`): `start(mode, def, rules?)` (`"coop"`, `"ffa"`, `"teams"`, `"race"`, `"landing"`, **`"drone"`** — DS11, 11 Dec 2026: a drone race, `def` a course of `__bh.drone.races()`: each page's drone set down in its lane, `game/match.ts droneLane`; each result sent with its laps, confirmed by the others — `confirmDroneResult` —, else « not confirmed », not finished), `stop()`, `phase` (`"idle"`, `"countdown"`, `"run"`, `"over"`), `match` (its mode, rules, teams), `sheet` (`ScoreSheet`: `row(slot)`, `sameTeam(a, b)` — every pilot of a co-op match on one side), `log`, **`freeFight`** (true while the free fight runs: match mode `"free"`, in a room, in the F-35, no match, mission, lesson or challenge of one's own; setting `netFreeFight`) |
| `voice` | the voices (`ui/netvoice.ts` `NetVoice`): `on`, `talking`, `speaking(slot)`, `levels`, `heard`, `quindars`, `prefs` |

```js
await __bh.net.create("Wing");               // net-wing-fight.e2e.test.ts
__bh.net.net.room.code;
__bh.net.formation(__bh.net.session.leaders()[0].slot);
__bh.net.match.freeFight;
```
*Used in:* every `net-*.e2e.test.ts` (`net-wing-fight`, `net-formation-ap`, `net-battle`, `net-coop`, `net-orders`,
`net-flight`, `net-moon`, …): two or more `App`s in one room of the test server's own rooms (`server.ts`'s `/net`,
in memory). Also [NETWORK.md](NETWORK.md).

---

## Sound, voices, TARS, the bench

The sound (the Web Audio engine, the cockpit's and the mission's voices, the score), TARS (the in-game agent: his
model, his memory, his voice) and the Kerr Bench (the measure of the rendering). Sound needs a key press first
(the browser's rule: the context starts on a user gesture, so `__sound.ctx?.state === "running"` is the test's wait).
The online model of TARS needs an OpenRouter key; without it his answers are offline. Times are in ms unless said.

### `__bh.sound` → SoundEngine

The game's sound engine (`src/audio/engine.ts`, also `window.__sound`). It plays cues, places the sources in the
ship's space, and meters every bus. Nothing sounds until `ctx.state === "running"`; `play` is a no-op otherwise or
when the sound is off.

| member | type | meaning |
|---|---|---|
| `play(cue, arg?)` | `(cue: Cue, arg = 0) => void` | one cue of the flight computer or the interface (`sas-on`, `hold`, `warp-up`, `touchdown`, `boom`, `dock`, `transonic`, …; the full union is `Cue` in engine.ts) |
| `ctx` | `AudioContext \| null` | the Web Audio context (null before the first gesture) |
| `running` | `boolean` | the context is running |
| `level()` | `() => number` | the output's RMS now [dBFS] (`-Infinity` when unmetered) |
| `levels()` | `() => [number, number]` | left and right channels' RMS [dBFS] |
| `busLevels()` | `() => Record<string, number>` | each bus's RMS [dBFS] and the output `peak` |
| `busSpectrum(bus)` | `(bus: string) => number[] \| null` | a bus's spectrum now, dB per bin (0 … Nyquist) |
| `spaceState()` | `() => …` | the engine's panner, the rain, the cabin and the clusters (the spatial audio's state) |
| `setMix(m, enabled?)` | `(m: Partial<Mix>, enabled?) => void` | the buses' levels: master, beeps, engines, ambience, ui, voice, music |
| `setHeadphones(on)` | `(on: boolean) => void` | HRTF panners (headphones) or equal-power (speakers) |
| `radio(on, staticLevel?)` | `(on: boolean, staticLevel = 0) => void` | the radio's squelch and hiss on the voice bus |
| `alarm(id, on, kind?)` | `(id: string, on: boolean, kind?: "caution" \| "warning") => void` | a looping alarm, by id, until switched off (`kind` defaults to `"warning"`; off when the context is not running or the sound is off) |
| `stopRobot()` | `() => void` | cuts TARS's own voice now |
| `morse(ident)` / `marker(kind)` / `approachHeard()` | `(ident: string) => void` / `(kind: "O" \| "M" \| "I" \| null) => void` / `() => { idents, lastIdent, markers: { O, M, I }, marker }` | an approach in the headset (PLAN-APPROCHES AP9): a localizer's ident keyed in Morse (1 020 Hz, 7 words a minute); the marker beacon heard now (400, 1 300, 3 000 Hz — kept keyed half a second ahead while called every frame); what was heard so far (tests). The director plays them from `camera.approachAudio()` as `ilsIdentAudio` and `markerAudio` ask. *Used in:* `tests/e2e/approach-audio.e2e.test.ts` |
| `otherLevel` | number 0…1 | the other players' engine level (`net-time.e2e.test.ts`) |
| `otherDroneFrame(o)` · `otherDroneLevel` | `({ at, rotors } \| null) => void` · number | (DS11) another pilot's drone heard: the nearest spinning within 300 m, its four rotors' voices (`controller/netcraft.ts otherDroneVoice` from its sample) placed where it is; their tone's sum now (`drone-room.e2e.test.ts`) |
| `meter`, `duck(on, by)` (by: `players`, `voice`, `ear`), `playSample`, `combatCue`, `boomAt`, `thunderAt` | | the meter, the ducking, one sample, a fight's cue, a sonic boom and a thunderclap placed in space (no test calls them) |

```js
// the score's test: a key starts the audio, then the music bus is heard
await app.press("KeyH", "h");
await app.waitFor(`__sound.ctx?.state === 'running'`, 10_000);
await app.js(`__sound.busLevels().music`); // dBFS of the music bus
```
*Used in:* `tests/e2e/music.e2e.test.ts`, `tests/e2e/audio-space.e2e.test.ts` (`__sound.levels()`, `__sound.spaceState()`), `tests/e2e/rain.e2e.test.ts`, `tests/e2e/tars-voice.e2e.test.ts` (`__sound.busLevels().voice`)

### `__bh.a320DeckAt(what: string)` → `{ p, ndc } \| null`

The A320's flight deck (PLAN-A320 A6), or the Space Shuttle's when it is flown (PLAN-NAVETTE N8: `"Arm Gear"`,
`"button_landing_gear_down_cmd"`, `"MFDC1_B2"`, `"key_spec"`…): a control — its FlightGear label, or one of its objects — the middle of its
object as posed now, in the ship's frame [m] (hidden from the captain's eye — the Shuttle's: from the view's —: the nearest of its faces' middles that is seen), and
that point in the view (ndc, y up; null behind the eye). Null before the deck's mesh is loaded or for an unknown control.

### `__bh.shuttleDeck` → `{ props, pages } \| null`

The Space Shuttle's flight deck (PLAN-NAVETTE N8, N9; null before its mesh is loaded). `props`: its switches and lamps by FlightGear's
property (`props["fdm/jsbsim/systems/landing/gear-armed"]`), read — the game writes the ones it flies. `pages` (`src/shuttle/du/pages.ts`
`MedsPages`): `mdu[name]` what each display shows (`{ menu, show }`; `L1 L2 C1…C5 R1 R2 A6 R11`), `edge(name, 1…6)` one of its six
keys pressed, `dps[0…3]` the four computers' displays (`{ page, pad, message }`), `key(idp, "SPEC")` a key of their keyboards (`ITEM n EXEC`: `deckgame.ts` `shuttleItem`). The displays as drawn:
`renderer.shuttleDu.canvasOf(name)`.

### `__bh.a320Mcdu(side = 0)` → `Mcdu \| null`

The A320's MCDU (`src/a320/mcdu/mcdu.ts`; 0 the captain's, 1 the first officer's — null on another craft): its page (`pageId`:
`fpln`, `latrev`, `arrival`, `radnav`…), its scratchpad (`sp`), its keys (`button(k)`, `lsk("L" | "R", n)`, `page(name)`,
`arrow(dir)`) and its screen (`current.screen(m)`: the lines' runs). ARRIVAL's temporary choices: `arrApp`, `arrVia`, `arrMode`
(PLAN-APPROCHES AP3), its STAR and transition `arrStar`, `arrTrans` (`arrMode` `"star"`, `"trans"`); DEPARTURE's (page `departure`, from
LAT REV at the origin): `depMode` (`"rwy"`, `"sid"`, `"trans"`), `depTop`, `depRwy`, `depSid`, `depTrans` — PLAN-A320-VOL-AAA N2 (the
FAA's CIFP, `world/terminals.ts`). *Used in:* `scripts/dumps/ksfo-klax.js` (a320-du-dump). *Used in:* `tests/e2e/a320-deck.e2e.test.ts` (its keys clicked on the deck, the pages read).

### `__bh.audio` → SoundDirector

The game's sound director (`src/audio/director.ts`): it turns the flight's state (the throttle, the RCS, the gear,
the air, the heating, the wheels on the ground) into the cues and the continuous sounds, each frame. It holds the
settings' mix (`applyMix()`), and `cue(c, arg?)` sends a cue to `__bh.sound` when the sound setting is on. Its
internal state (creaks, breaths, the spin) is private; read the output through `__bh.sound` instead.

| member | type | meaning |
|---|---|---|
| `cue(c, arg?)` | `(c: Cue, arg = 0) => void` | plays a cue through `__bh.sound.play` when `settings.sound` is on |
| `applyMix()` | `() => void` | re-sends the settings' mix to the engine |
| `update(dt, o)` | `(dt: number, o: {flying, live, info, status, fired, pose?, spectator?, thrust?, gear?, groundWind?, rain?}) => void` | called every frame by main.ts; `dt` in seconds, clamped to 0.1 s |

*Used in:* no e2e test reads it directly (the tests use `__sound` and `__bh.voice`).

### `__bh.voice` → Speech

The voices of the game (`src/audio/voice.ts`): callouts, mission control, the tower, TARS, the computer. A line is
shown as a subtitle, then said by the system voice (or by TARS's own voice, played by the game's audio). Lines queue
by priority; a more urgent line cuts the one being said. With `settings.voice` off, a line lasts its reading time
(`max(2.5 s, 0.9 s + 60 ms per character)`), which keeps the rhythm the same everywhere. The same happens when the browser has no speech synthesis, and on a test page (`?e2e=` in the URL: silent, timed and subtitled).

| member | type | meaning |
|---|---|---|
| `say(line)` | `(line: VoiceLine) => void` | asks a line; see below |
| `cut()` | `() => void` | cuts the line being said (its `onEnd` still runs) |
| `stop()` | `() => void` | cuts it and forgets the queue |
| `queue` | `VoiceQueue` | `current` (the line being said, or null), `waiting` (count), `push`, `next`, `done`, `clear` |
| `said` | `{text, speaker, at}[]` | every line said (the last 200), `at` in `performance.now()` ms |
| `asked` | `{id?, text, speaker}[]` | every line asked, said or not (the last 400) |

A `VoiceLine` is `{ text, speaker, priority, id?, radio?, ttl?, lang? }` (`lang`: `"fr" | "en"`, the line's own language — the airport's
radio says French and English lines whatever the game's language; the voice chosen for it, a named one kept only if it speaks it): `speaker` is `"callout" | "mission" | "tower" |
"tars" | "computer"`; `priority` is 0 (the most urgent) to 3 (chatter), and a lower number cuts a higher one being
said; `id`: a line asked again with the same id within 4 s is dropped, and one with that id still waiting is replaced; `radio` adds the squelch and
the hiss; `ttl` drops a line still not started that many ms after it was asked.

```js
// a radio line from mission control, then chatter: the subtitle shows the speaker
await app.js(`(__bh.voice.stop(),
  __bh.voice.say({ text: "Ranger, Houston, you are go for entry.", speaker: "mission", priority: 2, radio: true }),
  __bh.voice.say({ text: "Fuel is fine. Probably.", speaker: "tars", priority: 3 }), true)`);
// a sink-rate callout cuts the line being said
await app.js(`(__bh.voice.say({ text: "Sink rate!", speaker: "callout", priority: 0 }), true)`);
await app.js(`__bh.voice.queue.current?.speaker ?? null`); // "callout"
```
*Used in:* `tests/e2e/voice.e2e.test.ts` (subtitles, the cut, the order), `tests/e2e/callouts.e2e.test.ts` (`__bh.voice.asked` filtered by speaker and id during a glide to Edwards), `tests/e2e/tars-voice.e2e.test.ts`, `tests/e2e/tars-agent.e2e.test.ts` (`__bh.voice.said.some(...)`)

### `__bh.voice.say` → `(line: VoiceLine) => void`

Asks a line to be said; the queue orders it, cuts the one being said when this one is more urgent (`priority` lower),
and pumps the next line. Returns nothing: check the result in `__bh.voice.said` or `__bh.voice.asked`.

*Used in:* `tests/e2e/voice.e2e.test.ts`, `tests/e2e/tars-voice.e2e.test.ts` (`__bh.voice.say({ text: "Sink rate!", speaker: "callout", priority: 0 })` cutting a TARS line)

### `__bh.voice.said` → `{ text: string; speaker: Speaker; at: number }[]`

Every line said, oldest first (the last 200). Tests filter it, e.g. `__bh.voice.said.some((l) => l.speaker === "tars" && l.text === "Mars en cible, vent modéré.")`.

*Used in:* `tests/e2e/tars-agent.e2e.test.ts` (TARS's answer said)

### `__bh.voice.queue` → VoiceQueue

The lines waiting to be said (`src/audio/voice.ts`): `current` is the line being said (null when none), `waiting` the
count of lines queued behind it. Lines are ordered by `priority` (the most urgent first); a line with an `id` asked again
within 4 s is dropped, and one with a `ttl` not started within that many ms of being asked is skipped when its turn comes.

```js
await app.waitFor(`!__bh.voice.queue.current`, 12_000); // the line being said is over
await app.js(`__bh.voice.queue.current?.speaker ?? null`);
```
*Used in:* `tests/e2e/tars-voice.e2e.test.ts` (`__bh.voice.queue.current` waited for, and its speaker read)

### `__bh.voice.stop` → `() => void`

Cuts the line being said and clears the queue. Used before a test's own lines so that nothing from the flight is left in the queue.

*Used in:* `tests/e2e/voice.e2e.test.ts`, `tests/e2e/tars-voice.e2e.test.ts` (`__bh.voice.stop()` before its lines)

### `__bh.capcom` → Capcom

Mission control and the runway's tower (`src/game/capcom.ts`): Houston's and the tower's radio lines on the flight's
own moments (lift-off, a good orbit, the deorbit burn, the plasma blackout and its end, the final's clearance, the
wheels stopped with the landing's grade, a docking, the wormhole, an accident). It is pure: `update(input)` takes a
frame's state (`CapcomInput`: `now` in wall ms, `side`, `stage`, `mode`, `callsign`, `orbit`, `entry`, `final`,
`plasma` 0…1, `stopped`, `docked`, `grade`, `failed`, `lightS`, `warp`, and `site` (the entry's landing site, null: none), built by main.ts each frame) and returns
`Timed[]` (`{ line: VoiceLine, at }`, `at` the wall ms it is said). Houston's lines are delayed by the light's time
from the Earth and dropped when that delay (the light's time divided by the warp) is past 60 s of wall time; the tower's are at once. Radio is lost in the plasma above 0.45 and back below
0.25.

| member | type | meaning |
|---|---|---|
| `update(input)` | `(i: CapcomInput) => Timed[]` | the frame's lines and when they arrive |
| `hear(input)` | `(i: CapcomInput \| null) => VoiceLine[]` | the frame's lines that have just arrived, those on their way kept until they do; `null` (nobody flies, a helicopter, another's craft) or another `callsign`: the history and the lines on their way dropped — what main.ts calls |
| `reset()` | `() => void` | forgets the flight's history (a new flight) |
| `blackout` | `boolean` | in the plasma's blackout now (the lines held till it ends) |

*Used in:* no e2e test reads `__bh.capcom` directly (its lines reach the game through `__bh.voice`, as the callouts test observes).

### `__bh.mixer` → SoundConsole

What can be done to the game's sound (`src/audio/console.ts`, 23 Dec 2026), the same acts as the panel « Sound and alarms »
(⋯, `src/ui/soundpanel.ts`), the speaker button and TARS's `sound` tool. It writes the player's settings; the mixer
(`src/audio/mixer.ts`) follows. A `Fader` is `"master"` or a channel: `alerts`, `voice`, `engines`, `world`, `ambience`, `beeps`,
`ui`, `music`. The rules: [AUDIO.md](AUDIO.md).

| member | type | meaning |
|---|---|---|
| `state()` | `() => {…}` | everything: on, the levels, solo, music, headphones, the groups of voices awake (`sounding`), the alarm heard, the alarms on, the last ones |
| `level(f, v)` / `levelOf(f)` | | a level written (0…1) / read |
| `mute(f, on?)` / `muted(f)` | | a channel at 0 or back to its level; `"master"`: the whole sound (toggled when `on` is left out) |
| `solo(c)` / `soloed` | `(Channel \| null)` | one channel heard alone (not a setting) |
| `music(on)`, `setHeadphones(on)` | | the score; binaural |
| `silence()` | `() => AlarmId[]` | the alarms on, quiet until they come back; which |
| `listen(id)` | `(AlarmId) => boolean` | an alarm's sound once; false: nothing would be heard |
| `alarmsNow()`, `catalogue()` | | the alarm heard, those shown, the history; every alarm with its name, why, what to do |
| `check()` | `() => { id, why }[]` | the sound's invariants broken now (SND-2, 3, 5 — `src/verify/sound-invariants.ts`); `[]`: none |

```js
__bh.mixer.state().alarm;          // "pull-up" | … | null
__bh.mixer.mute("engines");        // at 0; again: its level back
__bh.mixer.check();                // []
```
*Used in:* `tests/e2e/sound-control.e2e.test.ts`.

### `__bh.alarms` → AlarmDesk

The alarms' desk (`src/audio/alarmdesk.ts`). `raise(id, detail?)`: a condition that holds — to be raised again every frame, or it
stops; `event(id, detail?)`: something that happens once (heard once, written 6 s); `silence()`; `frame`: `{ tone, heard, shown }` of the
last step; `alerts`: the flight's alerts; `master`: the master caution's lamp. For a test: raised from a page's own frame callback.

*Used in:* `tests/e2e/sound-control.e2e.test.ts`.

### `__bh.music` → Music

The music system (`src/audio/music.ts`; the themes, composer, instruments and engine in `src/audio/music/`; the
moments and contexts in `src/audio/score.ts`; its console in `src/ui/musicpanel.ts`). It is synthesized in the
game's audio context on the music bus, so nothing is downloaded.

**Themes.** Twelve orchestral themes in Hans Zimmer's, John Williams's and Max Richter's manners (their melodies
the game's own), each in its own key, mode and tempo, composed bar by bar with a form (intro, verse, build, drop,
break). The orchestra's sections, each a bus in the mixer: percussion, basses, strings, ostinato, brass, melody,
harp and celesta (`keys`), organ and choir. The energy comes from the section and the flight's intensity.

**What plays:**

- in the **moments** mode (the default), a theme at each moment: `liftoff`, `entry`, `final`, `wormhole`,
  `gargantua`, `miller`, `docking`, `lowpass`; silence otherwise;
- in the **adaptive** mode, the moments plus a theme between them by context: `orbit`, `deep`, `air`, `ground`,
  `onFoot`;
- in the **playlist** mode, the checked themes in turn;
- `listen(id)` overrides all of them.

**Updating.**

- `update(m, {context, intensity, enabled})` is called every frame. With the music off (`enabled` false),
  `moment` is null.
- Themes change on the bar, crossfaded.
- Without an output (no audio context yet, or the sound off), `update` lets every theme go at once and
  forgets the theme asked: when the output is back the theme starts again, not caught up. Bars left behind by a
  long pause are skipped, not played at once.

| member | type | meaning |
|---|---|---|
| `update(m, o?)` | `(m: Moment \| null, o?: { context?, intensity?, enabled? }) => void` | the moment, context and intensity now (called each frame) |
| `stop()` | `() => void` | silences the music now, and stops listening |
| `listen(id)` | `(id: string \| null) => void` | plays a theme over the game's choice (null: the game's choice again) |
| `state()` | `() => MusicState` | what plays: theme, name, bpm, section, bar, beat, energy, intensity, chord, mode, moment, context, preview |
| `levels()` | `() => Record<Layer, number> \| null` | each layer's level (dBFS RMS) |
| `analyser()` | `() => AnalyserNode \| null` | the master's spectrum |
| `prefs` | `MusicPrefs` | the panel's preferences: mode, map, mix, muted, solo (a section heard alone, the mutes kept under it; null: none), intensity, seed, playlist, playlistS, fade — checked when read from the browser (unknown theme ids and sections dropped, numbers clamped) |
| `save()` | `() => void` | keeps `prefs` in the browser (`kerr.music`) and applies the mixer |
| `moment` | `Moment \| null` | the moment now (null: none, or the music off) |
| `context` | `Context \| null` | the context now (the adaptive mode's) |
| `preview` | `string \| null` | the theme listened to from the panel |
| `wanted` | `string \| null` | the theme asked now |
| `flight` | `number` | the flight's intensity last given |
| `notes` | `number` | notes started so far |
| `ticks` | `number` | the ticks started so far (Miller's tick, every 1.25 s) |
| `rendering` | `{ offThread, madeHere, adopted, startDelays } \| null` | where the rendered notes are made (PLAN-J7 J7-8b): `offThread` the CPU worker (false: no worker, an offline context, or it failed — on the page then), `madeHere` the notes rendered on the page's thread (late for the worker, or without it), `adopted` those taken from the worker, `startDelays` what waiting for each theme's first bar added to its start [s] (0.6 at most); null: no engine yet |
| `abRender(jobs, o?)` | `(jobs: NoteJob[], o?: { where?: "worker" \| "page"; tamper?: number }) => Promise<{ keys, here, missing, lengths, maxDiff } \| null>` | (a measuring tool — J7-8b's A/B) the notes rendered on the page (a fresh kit of the game's context) and in the worker (`where: "page"`: on the page twice — the A/A), their keys and largest sample gap; `tamper` added to one sample of each (the positive control). e2e `music` |

```js
// on Miller: its theme and its tick, heard on the music bus
await app.waitFor(`__bh.music.moment === "miller"`, 10_000);
const t0 = await app.js(`__bh.music.ticks`);
await Bun.sleep(5000);
const n = (await app.js(`__bh.music.ticks`)) - t0; // about 4
// a theme listened to from the panel
await app.js(`(__bh.music.listen("ascent"), true)`);
```
*Used in:*

- `tests/e2e/music.e2e.test.ts`: on Miller, the ticks counted over 5 s and the music bus level; in orbit, silence; the notes' A/B page/worker, a theme's start (J7-8b).
- `tests/e2e/music-panel.e2e.test.ts`: the console, listening, the mixer, every theme.

### `__bh.tars` → object

TARS, the in-game agent (`src/ai/tars-agent.ts`, memory in `src/ai/memory.ts`), built in `src/main.ts` (the `tars:` key of
the handle). It groups the agent, his memory, his tools and the cost, and the voice's checks.

| member | type | meaning |
|---|---|---|
| `agent` | `TarsAgent` | the agent: `ask`, `last`, `lastText`, `busy`, `stop` (see below) |
| `memory` | `TarsMemory` | his memory of the pilot: turns, notes, summary (see below) |
| `tools()` | `() => Tool[]` | the game's tools (`src/ai/game-tools.ts`, as built in main.ts), all of them; the agent cuts them by his mode (`act`, `plan`, `watch`: `modeTools` in tars-agent.ts) |
| `spent()` | `() => number` | the OpenRouter spend so far [USD] |
| `earTrail()` | `() => string[]` | the ear's log (push-to-talk): what the microphone did, step by step |
| `voiceSynth(text, model)` | `(text: string, model: string) => Promise<number>` | a line rendered by Deepgram's speech (for example `"aura-2-hector-fr"`): its length in samples, 0 when Deepgram gives nothing (`src/audio/deepgram-voice.ts`; it needs a Deepgram key, pasted in TARS's console, or the dev server's relay) |
| `voiceSay(text, model)` | `(text: string, model: string) => Promise<void>` | a line said by a Deepgram voice as the game says it — played as its sound comes (`main.ts` `deepgramSay`, `sound.playStream`) —, resolved once heard; `tests/e2e/tars-voice-stream.e2e.test.ts` times its first sound on the voice bus |
| `panel` | `TarsPanel` | his console (`src/ui/tars-panel.ts`): `show()`, `close()`, `setState("idle" \| "listening" \| "thinking" \| "acting" \| "speaking" \| "error")` (his orbs follow it), `levels(level, still)`, `begin`/`action`/`progress`/`todos`/`subagent` (the marks of what runs) |

*Used in:* `tests/e2e/tars-eval.e2e.test.ts` (`__bh.tars.spent()` before and after a turn: the cost in USD),
`tests/e2e/tars-ear.e2e.test.ts` (`__bh.tars.earTrail?.()`, `__bh.tars.voiceSynth("Orbite stable, Cooper.", "aura-2-hector-fr")`), `tests/e2e/tars-orbs.e2e.test.ts` (`__bh.tars.panel`: his state set, his orbs shot)

### `__bh.tars.agent` → TarsAgent

The agent: it reads the pilot's question, sends it to the model with the game's tools (by mode: `act`, `plan` = propose, `watch` = observe),
runs the calls on the game, and answers in his voice. `busy` is true while a turn runs. `last` holds the last
turn's actions and `lastText` its answer (the tests and the panel read them).

| member | type | meaning |
|---|---|---|
| `ask(q)` | `(q: string) => Promise<string \| null>` | a question: his answer (also said); `""` when stopped by `stop()`; `null` when the model failed, or when a newer question superseded this one (the caller then runs the offline path) |
| `stop()` | `() => void` | aborts the turn running |
| `busy` | `boolean` | a turn is running |
| `last` | `Action[]` | the last turn's actions: `{ tool, args, ok, result }` |
| `lastText` | `string \| null` | the last turn's answer |
| `pending` | `Proposal \| null` | a plan he proposed and the pilot has not answered yet (`propose_plan`) |

`Action.ok` is false when the game refused the call (its `result` is the error). A question is kept in the memory
after each turn.

```js
await app.js(`(__bh.tars.agent.ask("Attends qu'on soit posés."), true)`);
await app.waitFor(`!__bh.tars.agent.busy`, 15_000);
await app.js(`__bh.tars.agent.last.map((a) => (a.ok ? "✓ " : "✗ ") + a.tool)`);
```
*Used in:* `tests/e2e/tars-agent.e2e.test.ts` (`__bh.tars.agent.ask`, `__bh.tars.agent.stop()`, `!__bh.tars.agent.busy`, `lastText` as the answer), `tests/e2e/tars-agent-live.e2e.test.ts` and `tests/e2e/tars-eval.e2e.test.ts` (`__bh.tars.agent.last`)

### `__bh.tars.agent.ask` → `(q: string) => Promise<string | null>`

A question (or an order) to TARS, as if typed in his field. Awaited by App.js. The answer is also kept in `lastText`.
A new question stops the turn running (`ask` calls `stop()` first). The stopping words (`stop`, `arrête`, …) are read by the
caller, main.ts, which calls `stop()` instead of `ask` while a turn runs (`TarsAgent.isStop`); `ask` itself does not read them.
The turn is kept in the memory after it ends: with its answer, or with an empty answer when stopped; not when the model failed.

*Used in:* `tests/e2e/tars-agent.e2e.test.ts` (`ask("Attends qu'on soit posés.")`, then `stop()`)

### `__bh.tars.agent.lastText` → `string | null`

His last answer, the words said. `null` before any turn, or when the model failed (offline answer).

```js
await app.waitFor(`__bh.tars.agent.lastText === "Mars en cible, vent modéré."`, 15_000);
```
*Used in:* `tests/e2e/tars-agent.e2e.test.ts` (waited for on each turn)

### `__bh.tars.agent.busy` → `boolean`

True while a turn runs (the model answering, the tools running). Wait for it to fall before reading `last`.

*Used in:* `tests/e2e/tars-agent.e2e.test.ts` (`waitFor("!__bh.tars.agent.busy")`)

### `__bh.tars.agent.last` → `Action[]`

The last turn's actions: each `{ tool, args, ok, result }`, in order. `ok` false: the game refused the call.

```js
await app.js(`__bh.tars.agent.last.map((a) => (a.ok ? "✓ " : "✗ ") + a.tool + " " + JSON.stringify(a.args))`);
```
*Used in:* `tests/e2e/tars-agent-live.e2e.test.ts`, `tests/e2e/tars-eval.e2e.test.ts`

### `__bh.tars.memory` → TarsMemory

His memory of the pilot (`src/ai/memory.ts`): the last turns (`TURNS_KEPT` = 24), his notes (what he chose to remember,
`NOTES_MAX` = 40) and a summary written when the turns are full (`compact`: the turns beyond the newest 12 are folded into it). Stored in this browser under the key
`kerr.tars.memory`. The model is given the summary, the notes, then the turns, and the tools he called in his last
answer.

| member | type | meaning |
|---|---|---|
| `turns` | `{ at, user, tars, did? }[]` | the turns kept (`user` the pilot's words, `tars` his answer, `did` the actions) |
| `notes` | `string[]` | his notes |
| `summary` | `string` | the summary of the earlier turns |
| `empty` | `boolean` | no turn, no note, no summary |
| `add(turn)` | `(t: Turn) => void` | keeps a turn (the agent calls it after each turn; `did` cut to 12 lines) |
| `remember(note)` | `(note: string) => boolean` | keeps a note (trimmed, 200 characters max); a note already kept (case-insensitive) returns true without a copy; false when the note is empty or the notes are full (40) |
| `forget(about)` | `(about: string) => number` | drops the notes containing this text (case-insensitive); the count dropped |
| `clear()` | `() => void` | forgets everything (turns, notes, summary) and removes the stored memory |
| `clearTurns()` | `() => void` | forgets the turns and the summary; the notes are kept |
| `full` | `boolean` | the turns are more than 24: a summary is due |
| `compact(summarize, force?)` | `(…) => Promise<void>` | folds the older turns into the summary (`summarize` is the model's; when it fails, the turns are dropped and their gist lost); `force` (`/compact`) keeps only the last two turns |
| `carry()` | `() => string` | the actions of the last turn, noted at the head of the next words |
| `context()` | `AgentMessage[]` | what the model is given after its system prompt |

```js
await app.js(`__bh.tars.memory.clear()`);
await app.waitFor(`__bh.tars.memory.empty`, 5_000);
```
*Used in:* `tests/e2e/tars-agent.e2e.test.ts` (`__bh.tars.memory.notes`, `.turns.length`, `.turns.at(-1)?.user`, `.empty`, `.clear()`), `tests/e2e/tars-agent-live.e2e.test.ts` (`__bh.tars.memory.notes.join(" ")`)

### `__bh.tars.earTrail` → `() => string[]`

The log of his ear (push-to-talk): each step of the microphone and the recognition, in order. Read when a test of the
ear fails, to see where it stopped.

*Used in:* `tests/e2e/tars-ear.e2e.test.ts` (`__bh.tars.earTrail?.()`, logged when no word is heard)

### `__bh.tars.spent` → `() => number`

The OpenRouter spend since the page was loaded [USD] (the sum of the calls' reported cost). Take it before and after a
turn to get that turn's cost.

```js
const spent0 = await app.js(`__bh.tars.spent()`);
// ... a turn ...
const usd = (await app.js(`__bh.tars.spent()`)) - spent0;
```
*Used in:* `tests/e2e/tars-eval.e2e.test.ts`

### `__bh.tars.tools` → `() => Tool[]`

The tools TARS is given (the game's tools, `src/ai/game-tools.ts`, as built in main.ts). A test can check their names and
schema; the agent's mode (`act`, `plan`, `watch`) cuts the list the model sees (`modeTools` in tars-agent.ts).

*Used in:* `tests/e2e/tars-agent.e2e.test.ts` (the mock model records the tool names it was sent in `window.__lastTools`; the test checks `press_key` is among them)

### `__bh.tars.voiceSay` → `(text: string, model: string) => Promise<void>`

A line said by a Deepgram voice as the game says it — synthesised piece by piece and played as it comes through the voice's effects chain
(audit TA-22: `synth` → `sound.playStream`); resolved once heard. Needs a Deepgram key or the dev server's relay, as `voiceSynth`.
*Used in:* `tests/e2e/tars-voice-stream.e2e.test.ts`.

### `__bh.tars.voiceSynth` → `(text: string, model: string) => Promise<number>`

Renders a line with Deepgram's speech and returns its length in samples (0 when Deepgram gave nothing). Needs a
Deepgram key (pasted in TARS's console) or the dev server's relay (`src/audio/deepgram-voice.ts`; the key handling is in `src/ai/deepgram.ts`). The test checks that a French line comes back with a non-zero length.

```js
await app.js(`__bh.tars.voiceSynth("Orbite stable, Cooper.", "aura-2-hector-fr")`); // > 0
```
*Used in:* `tests/e2e/tars-ear.e2e.test.ts`

### `__bh.tars.panel` → TarsPanel

His console (`src/ui/tars-panel.ts`). `show()` / `close()` open and close it; `setState(s)` sets what he is doing
(`"idle"`, `"listening"`, `"thinking"`, `"acting"`, `"speaking"`, `"error"`) — the word, and every one of his orbs
(`src/ui/tars/orb.ts`: the console's head, the presence while closed, the top bar and its handle); `levels(level,
still)` replaces the voice's level (0…1, null: unknown) and the reduced-motion test the orbs read; `begin(tool, args)`,
`action(result, ok, full, tool)`, `progress(text)`, `todos(items)`, `subagent(u)`, `listening(on)` show the marks of
what runs (each a small orb). The game drives it itself; a test sets it to look at his orbs.

```js
await app.js(`(__bh.tars.panel.show(), __bh.tars.panel.setState("thinking"), true)`);
```
*Used in:* `tests/e2e/tars-orbs.e2e.test.ts`

### `__bh.tarsVoice` → object

TARS's robot voice's parts (`src/audio/g2p.ts`, `src/audio/formant.ts`, `src/audio/engine.ts`): a text to phonemes, the
phonemes to samples (a formant synthesizer, offline), and the robot's chain placed in a context. 

| member | type | meaning |
|---|---|---|
| `phonemes(text)` | `(text: string) => string[]` | the text's phonemes (`,` for a pause) |
| `synthesize(ph, sr?, o?)` | `(ph: string[], sr = 22050, o = {}) => Float32Array` | the samples of a phoneme list (the formant voice) |
| `robotVoice(ctx, samples, sampleRate, out, inside, hrtf)` | `(…) => AudioBufferSourceNode` | the robot's chain (presence, a metallic comb, saturation), his seat in the cabin, into `out`; started |

*Used in:* no e2e test calls these parts directly (`tests/e2e/tars-voice.e2e.test.ts` reads the voice bus level instead).

### `__bh.tarsVoice.phonemes` → `(text: string) => string[]`

The phonemes of a text (letters to sounds, French or English). `|` marks a word's end, `,` a short pause and `.` a long one (`src/audio/g2p.ts`, header comment for the phoneme set).

```js
__bh.tarsVoice.phonemes("Honesty setting at ninety percent.");
```

### `__bh.tarsVoice.synthesize` → `(ph: string[], sr?: number, o?: VoiceShape) => Float32Array`

The formant synthesizer: a phoneme list to mono samples at `sr` (22050 Hz default). 50 ms of tail. Pure (no audio context).

### `__bh.tarsVoice.robotVoice` → `(ctx, samples, sampleRate, out, inside, hrtf) => AudioBufferSourceNode`

Plays samples through TARS's robot chain into `out` (an `AudioNode`). `inside` puts his seat in the cabin (ahead, from
outside); `hrtf` uses the panner's HRTF model. Returns the started source (`stop()` cuts it). The `ctx` may be the game's
`__sound.ctx` or an offline context.

*Used in:* no e2e test calls it directly; the game's own TARS voice uses it (`__sound.stopRobot()` cuts it).

### `__bh.bench` → object

The Kerr Bench (`kerr-bench/3`, 17 Dec 2026 — `src/bench/runner.ts`, the places in `src/quality/env-places.ts`, the placing in
`src/bench/place.ts`, the report's shape in `src/bench/report.ts`): the game measured **as it ships** in the ten environments of
PLAN-REGLAGES-MACHINES (the black hole, the Earth from orbit, the high flight over the Alps, the relief, J0, the sea, the night, the
storm, the Moon, Jupiter), each placed as the e2e's matrix places it (`tests/e2e/lib/environments.ts` reads the same table): a scene by
its preset, a flight by the F-35B on its holds (from our universe: `game:artemis` taken again when the view is Gargantua's). Each one:
its waits (the image whole — kernels, stand-ins, the sky and its maps —, data settled; the load trace's spans behind them), then its play at Game quality, the rate bounded at 60 (a palier is judged bounded and sustained — Sam, J0-CONTRAT §2), its automatic mode
and governors on, judged against the machine's floor (held: images/s ≥ floor and p95 ≤ 1.5 × its frame; near: ≥ 0.8 × floor;
under). The complete depth adds each environment's knob costs (A B B A, 60 frames), a positive witness (pixel ratio × 0.5 must cut
the GPU frame by ≥ 20 %), J0's chained flight (70 s, a turn at 25 s) and the optimiser's profiles — the bench's « Apply ».
Every sound of the game is off while it runs (`sound`, `voice`, `music`, `tarsRemarks` and the host's voices cut — Sam, 17 Dec 2026),
the player's settings restored after. The screen is at `…/#bench` (its own settings: it never reads nor writes the player's).

The **Kerr Score**: each environment's steady images a second (1000 / p95, counted up to 60 — beyond it the display decides: this Mac's screen is 120 Hz, kerr-mini's 60) over the lab's M1 Max's (`src/bench/lab-data.ts`, written
by `bun scripts/bench.ts --lab`), their geometric mean × 1000 — the M1 Max is 1000. Null until the reference run is in.

| member | type | meaning |
|---|---|---|
| `run(o)` | `(o: {depth, machineLabel?, envs?, seconds?, costs?, flight?, onProgress?, onEnv?}) => Promise<BenchReport>` | a whole run (`kerr-bench/3`) |
| `cancel()` / `running` | function / boolean | stop the run at its next step (its report then `cancelled`); one is running |
| `env(id, seconds = 5)` | `(id: string, seconds?) => Promise<EnvResult>` | one environment placed, played and judged (the class's floor) |
| `envs(depth = "standard")` | `(depth) => {id, env, label}[]` | the environments a depth measures |
| `depths` | `Record<BenchDepth, string[]>` | quick: gargantua, orbit, high, j0 (10 s each); standard and complete: the ten (20 s) |
| `estimate(depth, envs?)` | `(depth, n?) => number` | the run's wall time [s] with the data cached (a first run about twice) |
| `last()` | `() => BenchReport \| null` | the last report made in this page |
| `limit(o)` | `({envs?, seconds?, costs?, flight?} \| null) => o` | the screen's next run narrowed (the e2e); null: the depth's own |
| `read(raw)` | `(raw: unknown) => ReadReport` | a file's JSON read back through the schema: `{kind: "v3", report, dropped}` (fields not named dropped and listed — no personal data passes), or `{kind: "legacy", schema, date, machineLabel, gpu, kerrScore}` for `kerr-bench/1` and `/2`; throws on another |
| `classSeen()` | `() => MachineClassSeen \| null` | the class the machine is recognised as (`recognised`), else the one the machine kit would propose; null before the display's refresh is measured |
| `localProfile.state()` / `.apply()` / `.clear()` | functions | the bench's « Apply » and « Remove »: the last complete run's profiles kept for this machine (`bh.localProfile`, `quality/local-profile.ts`; precision knobs only), taken by Game's automatic mode in place of the lab's class; `state()` says whether one is offered, applied, and why not |
| `vram()` / `vramCensus(top)` / `gpuOps()` | functions | the GPU memory (below) |

```js
// one environment (the smoke test)
await app.js(`__bh.bench.env("gargantua", 2)`); // { id, status: "ok", verdict: "held", play: { fps, p95, gpuP50, … }, waits, loads, … }
// the screen's run narrowed, then started by clicks (tests/e2e/kerr-bench.e2e.test.ts)
await app.js(`__bh.bench.limit({ envs: ["gargantua", "high"], seconds: 4, costs: false, flight: false })`);
```
*Used in:* `tests/e2e/smoke.e2e.test.ts` (`env("gargantua", 2)`), `tests/e2e/kerr-bench.e2e.test.ts` (the screen, `limit`, `last`,
`read`, `classSeen`, `localProfile`), `scripts/bench.ts` (a run by the screen's clicks: `bun scripts/bench.ts [--depth quick|standard|complete]
[--envs a,b] [--label m1max] [--headless]` writes `docs/perf/kerr-bench/kerr-bench-<label>-<depth>-<date>.json` and its results
screen; `--lab <report>` keeps a lab machine's run in `src/bench/lab-data.ts`; `--merge [folder]` sets every report side by side).
TARS: `kerr_bench` (`status`, `open`, `apply`, `remove` — the same actions). The machine kit reads a complete report:
`bun scripts/machine-kit.ts --sheet <report> [--write-sheet]` (its costs as the cost bench's sheet).

### `__bh.bench.vram` → `() => { mib: number; peakMiB: number; gpuWrittenMiB: number } \| null`

The GPU memory the app has allocated (its buffers and textures, MiB), and its peak since the start. Null when the
allocation hook is not installed (no GPU device, or not measured yet). The bench's report keeps its peak (`memory.peakMiB`).
`gpuWrittenMiB` (9 Dec 2026): of `mib`, the textures the GPU writes itself (usage `RENDER_ATTACHMENT` or `STORAGE_BINDING`),
never uploaded by the page — on the iPad the suspects of the GPU process's own memory. In `vramCensus`, such a texture's
label ends in « · gpu », and an unlabelled one is named by its format, its size and its caller (`texture rgba16float 1366×1024 @f@chunk…`).

```js
await app.js(`__bh.bench.vram()?.peakMiB ?? null`);
```
*Used in:* `src/bench/runner.ts` (the report's `memory.peakMiB`), `scripts/ipad.ts`, `tests/e2e/plan-views.e2e.test.ts`

The census (allocations, `vram()`, `vramCensus()`) is installed on every page since 17 Dec 2026 (`load/trace-boot.ts`, before the
renderer: the Labo's loads debugger and TARS's `loads` trace read it); the WebGPU calls' log (`gpuOps()`) only on the bench page or with
**`#vram`** in the address (e.g. `#scene=game:artemis&vram`). An unlabelled texture's caller: the frame past the census's wrapper (and
past the log's when it is installed — until 17 Dec 2026 the log's wrapper was named there instead).

### `__bh.bench.vramCensus(top = 40)` → `{ label, kind, n, mib, peakMiB }[] | null`

The live allocations by label (unlabelled ones by kind and format or usage), largest first: how many live, their MiB now
and at their most (9 Dec 2026, PLAN-REGLAGES-MACHINES M1/M2 — what fills the iPad's GPU memory before it is lost). The same
estimate as `vram()` (descriptors, not the driver's figure). Null without the census (no WebGPU).

```js
__bh.bench.vramCensus(10)
```
*Used in:* `scripts/ipad.ts diag` (with `--vram`).

### `__bh.bench.gpuOps()` → `{ at, op, label, size }[] | null`

The last 4 000 WebGPU calls the page made, oldest first (9 Dec 2026, PLAN-REGLAGES-MACHINES M2 — Safari's GPU process on the
iPad crashes with no report, the page lives on: what it sent just before is read here). `at` is `performance.now()` in ms;
`op` is `createBuffer`, `createTexture`, `createShaderModule`, the pipeline creators, `writeBuffer`, `writeTexture`,
`copyExternalImageToTexture`, `submit` (consecutive ones merged, `size` = how many), `destroyBuffer`, `destroyTexture`;
`size` in bytes (texels for a texture, characters for a module). Writes and destructions under 64 KiB are left out. An
unlabelled call of 64 KiB or more is named by its caller (`@function@chunk:line:col < …`, the stack's three frames). Null
without the `#vram` hook.

```js
__bh.bench.gpuOps().filter((o) => o.op.startsWith("destroy"))
```
*Used in:* `scripts/ipad.ts diag --vram` (the allocations ≥ 1 MiB, the rare calls, the last 160, printed at the loss).

---


### Ground exploration diagnostics

`__bh.game.perf().streaming` gives `leadM` and `lookAheadSeconds` (maximum 6 seconds, 650 metres).
`__bh.renderer.characterRenderer.occluder` is what the vessel reads to stay behind the astronaut and the grass (see the renderer's table): a coverage-weighted distance, so a blade's soft edge does not punch a hole in the hull.
`__bh.renderer.onFoot` disables predictive flight streaming in character view; `streamVelocity` is Earth-fixed m/s
relative to rotating ground. TARS `get_state.localMap` and telemetry group `map` expose body, coordinates, zoom,
source readiness, pan metres and last CPU draw time. `interface({mapZoom:18})` opens the local ground planisphere;
`/mapzoom 18` is its positional command. See [corrections](CORRECTIONS-DETAILS-SOL-VOL.md).

(`__bh.game.walk` and the placement on Gargantua's worlds: see the game section.)

---

## Linux On-Board Computer (`__bh.obc`)

### `__bh.obc` → `{ status, boot, stop, reboot, suspend, resume, resetDataDisk, getConfig, setConfig, switchDistro, exec, write, readScreen, telemetry, openConsole, closeConsole, toggleConsole, runScript, installToolchain, setWispUrl, testWisp, listFiles, readGuestFile, writeGuestFile, captureFbDataUrl, scripts, resize, kernelStats, syncDisk, diskInfo, probeGuest, killProcess, routeToCockpit, cockpitKey, craft, order, screenCapture, releaseScreenCapture, getLogs, clearLogs, getProfile, listTabs, activeTabId, openTab, switchTab, closeTab, writeTab, resizeTab, warmupState, hostCommands }`

Embedded Linux On-Board Computer powered by Unkernel (Linux 7.x WASM + `kwemu` aarch64 JIT + Alpine 3.24 / Debian 13 in a dedicated Web Worker — see [PLAN-LINUX-OBC.md](PLAN-LINUX-OBC.md)). Lazy-booted on demand with zero startup cost.

- `status()` — runtime phase (`"off" | "booting" | "ready" | "suspended" | "error"`), boot time `[ms]`, memory `[MiB]`, `/dev/fb0` state & `fbFps`, `hasSnapshot`, `release` (unkernel's), `disk: { backend: "opfs" | "idb" | "memory" | null, notice }` (where `/data` is kept; `notice` says why it is not saved, or not where it should be), Wisp proxy URL, active script, VSOCK client count, console state, and current `config`.
- `boot()` / `stop()` / `reboot()` — start, cleanly shut down, or restart the Linux kernel Worker.
- `suspend()` / `resume()` — suspend the live Linux VM into an in-memory `KernelSnapshot` (freeing Worker CPU) and resume it on demand, its terminal tabs' programs running on. `suspend()` answers `{ ok, mode, msg }`: `"snapshot"`, or `"hibernate"` when no snapshot could be taken (the disk kept, the programs not; `msg` says why).
- `resetDataDisk()` — wipe the saved `/data` disk (OPFS and IndexedDB copies).
- `getConfig()` / `setConfig(patch)` — read or update persisted OBC configuration (`distro: "alpine" | "debian"`, `memoryMiB: 512 | 1024 | 2048 | 4096` (default `2048`), `cpus: 1 | 2 | 4`, `fbWidth`, `fbHeight`, `jit`, `shm`, `profile`, `persistData`, `diskGiB: 4 | 8 | 16 | 32` (grown, never shrunk), `swap: "off" | "zram" | "zswap"`, `wispMode`, `crtFx`, `soundEnabled`, `termMouse`, `theme`, `syncMode`, `fontSize`, `panelOpacity`).
- `switchDistro(distro)` — switch between `"alpine"` (Alpine 3.24 musl) and `"debian"` (Debian 13 Trixie glibc), rebooting cleanly if currently running.
- `exec(command, timeoutMs?)` — run a shell command non-interactively via `vm.exec()` and return `{ ok, code, stdout, stderr }`.
- `write(input, by = "pilot")` — send raw interactive input bytes/keys to the Linux console TTY. `"pilot"`: as his own typing, which gives the computer his leave to command again after Backspace; `"terminal"`: as the terminal's own answers (a cursor report), which leaves it as it is.
- `resize(cols, rows)` — forward terminal size changes to Unkernel (`SIGWINCH` for Ratatui/TUI apps).
- `readScreen()` — return the current 100×26 ANSI terminal mirror lines (plain text).
- `telemetry()` — return the exact live `ObcTelemetry` snapshot exposed to Linux at `/obc/telemetry.json` and `AF_VSOCK:4747`.
- `openConsole()` / `closeConsole()` / `toggleConsole()` — control the draggable & resizable in-game `xterm.js` + `/dev/fb0` + Linux Machine Manager + Script Editor HUD console overlay (`Ctrl+\`, `Ctrl+²`, `F11`).
- `runScript(name)` — run a built-in avionics script (`"diag"`, `"orbit"`, `"reentry"`, `"ils"`, `"solar"`, `"fdr"`, `"fuel"`, `"nav"`, `"kerr"`, `"auto"`, `"top"`, `"mission-tui"`, `"fmc-tui"`, `"fb-demo"`, `"pfd-fb"`, `"radar-fb"`, `"kerr-fb"`, `"bh-tui"`, `"f35-tui"`, `"f35-fb"`, `"a320-tui"`, `"a320-fb"`, `"ils-fb"`, `"craft"`, `"craft-tui"`, `"craft-fb"`: the flown craft's, whichever it is).
- `installToolchain(profile)` — install `"python"` (Python 3 + pip), `"node"` (Node.js + npm), `"bun"` (Bun + bunx), `"rust"` (rustc + cargo), `"pi"` (`@earendil-works/pi-coding-agent`), `"claude"` (Claude Code), `"full"` (Python + Node + Bun), or `"all"` on both Alpine & Debian over Wisp and persist in IndexedDB `/data`.
- `setWispUrl(url)` / `testWisp(url?)` — configure/persist a custom Wisp v1 WebSocket proxy URL (empty uses local dev `/__wisp`) and test the live Wisp v1 handshake latency.
- `listFiles(dir?)` / `readGuestFile(path)` / `writeGuestFile(path, content)` — list, read, and save executable pilot scripts in `/home/pilot/*`.
- `captureFbDataUrl()` — export the active `/dev/fb0` frame as a PNG data URL (null if inactive).
- `scripts()` — list the built-in avionics scripts mounted at `/obc/scripts/`.
- `kernelStats()` — return live Unkernel VM hardware & I/O counters (`uptimeMs`, `cpus`, `jit`, `block`, `net`, `vsock`, `display`, `sound`, `shm`, `cmdline`, `memory64`, `crossOriginIsolated`, `cpuLimit`: why fewer CPUs than asked).
- `syncDisk()` / `diskInfo()` — flush the guest's filesystems to the saved `/data` disk (`vm.sync()`), and where that disk is: `backend`, `savedBytes`, `oldCopyBytes` (the IndexedDB copy still kept after its move to OPFS), the browser's storage quota.
- `probeGuest()` / `killProcess(pid, signal?)` — inspect live guest OS RAM, uptime, mounts (`df`), processes (`ps`), and installed toolchains, or send `SIGTERM`/`SIGKILL` to a process (PID > 1).
- `routeToCockpit(target?)` — put the computer on a display of a craft's cockpit: `"craft"` (the default: the one flown), `"ranger"` /
  `"lander"` / `"endurance"` (MFD slot 2), `"shuttle"` (display C2), `"f35"` (PCD), `"a320"` (Captain MCDU + Lower ECAM), `"h145"` (its
  middle display), `"ec130"` (its navigator). `{ ok, msg }`; the Shuttle and the helicopters must be flown, a drone has no cockpit: said so.
- `cockpitKey("boot" | "tui" | "fb")` — a key of a cockpit display's computer page: started (or resumed), the flown craft's console, its picture.
- `craft()` — the flown craft as the guest reads it (`/obc/craft.json`, `src/obc/craft.ts`): its name, kind, programs, and orders
  (`id`, `says`, and `value: { min, max, unit }` for those that take a number); `null` without one.
- `order(id, value?)` — an order of the flown craft, as a program of the guest gives it (`obc-craft do <id> [number]`): resolves to
  `{ ok, msg }`. Refused with no craft flown, on foot, spectating, and after Backspace until the pilot types in the terminal or starts a program.
- `screenCapture()` — the 3D cockpit screen that holds the keyboard and mouse now (`src/obc/screen-capture.ts`), or `null`:
  `{ id, label, kind: "obc" | "mcdu", side?, slot? }` (ids `"f35:pcd:obc"`, `"a320:lecam:obc"`, `"a320:mcdu<side>"` — or
  `"a320:mcdu<side>:obc"` on its OBC page, of kind `"obc"` —, `"cabin:slot<n>:obc"` for a Ranger/Lander/Endurance MFD). A captured OBC whose Linux is not ready yet (no `/dev/fb0` drawn either) does not take the keys:
  they keep flying the craft and the badge (`[data-testid=obc-screen-capture-badge]`, `data-state="waiting"`) says so;
  `data-state="captured"` once it types. A key's release always reaches the game (no stuck flight key), and the auto-repeat
  of a key held before the capture is not typed.
- `releaseScreenCapture()` — release that capture (as a click outside, `Shift+Esc` / `Alt+Esc`, or the badge's button).
- `listTabs()` — the console's terminal tabs, `ObcTerminalTabInfo[]`: `{ id, title, kind: "main" | "pty", pid, running,
  exitCode, cmd, active }`; `"main"` (the boot console, `running` while the phase is `"ready"`) always first, then the PTY tabs.
- `activeTabId()` — the id of the tab shown (and typed into) in the console: `"main"` or `"pty-<n>"`.
- `openTab({ title?, cmd?, cwd? }?)` — open a persistent login-shell PTY tab (`sh -l` in `cwd`, default `/home/pilot`;
  boots the OBC first if needed), run `cmd` in it if given, make it active; resolves to its `ObcTerminalTabInfo`, or `null`
  if the OBC could not boot or the spawn failed. Each tab keeps its last 64 KiB of output for a redraw.
- `switchTab(id)` — show tab `id`; `false` if there is no such tab.
- `closeTab(id)` — close a PTY tab (its shell gets the PTY's hangup) and fall back to `"main"` if it was shown; `false` for
  `"main"` or an unknown id.
- `writeTab(id, input, by = "pilot")` — send raw input to tab `id` (`"main"` = `write(input)`); ignored if the tab has exited.
- `resizeTab(id, cols, rows)` — resize tab `id`'s PTY (clamped to 40–240 columns, 10–80 rows; `"main"` = `resize`).
- `warmupState()` — the page-cache pre-warm after boot (`"idle" | "warming" | "ready"`): `claude`, `bun`, `node`, `pi` and the
  V8 compile cache read once at low priority so their first launch skips the IndexedDB reads.
- `hostCommands()` — the names of the native host commands linked into `/run/kw/bin/` (first on the guest's `PATH`) and run
  in the page's JS over AF_VSOCK: `["bh-host", "tars", "ai", "hfetch", "obc-bench"]` (`src/obc/host-commands.ts`); empty
  before the first boot.
- `getLogs()` / `clearLogs()` / `getProfile()` — read/clear host Unkernel logs and read CPU profiler reports when enabled.

```js
await app.js(`__bh.obc.boot()`);
const res = await app.js(`__bh.obc.exec("uname -a && cat /obc/tau")`);
```


#### Traffic visual actuator pose (27 November 2026)

`renderer.combatOthers[].traffic.pose` contains `flap`, `spoiler`, `rev` (0–1), `n1` (%),
`speed` (wheel speed, m/s), `time` (traffic clock seconds), `roll` (rad), `pitch` (deg).
This is derived visual configuration, shared by exterior articulation and surface emissions,
not a separate flight control or source of ADS-B measurements.
