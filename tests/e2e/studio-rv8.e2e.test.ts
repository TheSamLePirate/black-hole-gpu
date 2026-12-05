import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { placeLow } from "./lib/place";

// PLAN-RENDU-VIDEO-AAA RV8 — what a film waits for, and the route prepared before its first frame (Sam, 4 Dec 2026: « pourquoi le
// rendu prend presque 10 min pour 10 s ? »). The F-35 low over Paris (500 m over the ground, 220 m/s eastward over the city), its
// autopilot holding height and speed (asserted — E2E-VOLS rule 13), recorded for ~10 s (`__bh.studio.rec.toggle`, the time bar's ●:
// studio-rv7 clicks it) while it turns right then left on its autopilot's heading, the pilot's head turned into each turn — all played in the
// page on the take's own clock, the head by the mouse drag's own function camera.setLook (the bank asserted both ways; Sam, 4 Dec 2026: « pendant les virages, tu orienteras le regard cockpit, ça doit aussi être enregistré ») — the look
// (`shipLookYaw/Pitch`) read at every frame kept (`__bh.studio.rec.probe`) and in each film frame's log, compared (its witness: the
// live look, frozen where the recording ended); then filmed in HD (Render › Video's size, a recording) with the real tiles — from the e2e Earth data on disk
// (E2E_EARTH_DATA, ~/Documents/DEV/earth-data): the network's wait is not measured here, the making of the cells and scenes is. Each
// film frame's wait told by reason (`waitBy`, the Studio's log: ms per reason, the readiness's and the compiles'), summed; the route's
// preparation (RV8: `prep`, before the first frame) timed apart. RV8_PREP=0: the film without it — the baseline.
// Quality (Sam, 4 Dec 2026): the game played low — raster, sub-sampling ×6, pixel ratio 0.8 —, the film asked high — raster, ×1,
// ratio 1.2 (Render › Video's « Sub-sampling » and « Pixel ratio », D6): read while the film renders (×1, 1536×864 drawn), the
// recording's ×6 never replayed, the game's set back after. RV8_WAIT=shaders: the quick film (Render › Video's « Wait for: the shaders
// only »; Sam, 4 Dec 2026) — no frame waits on the world's data, the compiles alone; the route not prepared. RV8_PLACE=lux: the same
// over Luxembourg-ville at 300 m, 150 m/s (its sights: the Pont Adolphe, the old town, the Grund, the Corniche — Sam, 4 Dec 2026), its
// national pack served by this machine's server.
// Out: remote-results/studio-rv8-<prep|base|fast>/ (report.json, dialog.png, the film's frames), board
// docs/progress/rendu-video/rv8-<prep|base|fast>.jpg.
// Duration: ~4–12 min on this Mac (the film's wait is what is measured; 600 s at most, then stopped and reported).
// Done when: the recording is kept with its route (its places), its turns (banked past 15° each way, ≥ 3° of track: 6–16° seen) and the head turned
// (≥ 15°); the film's look
// within 0.5° of the recording's (witness over 10°); the film made or stopped at its cap with its waits counted by reason; with
// RV8_PREP on, the route prepared (its cells counted) before the first frame.

afterAll(stopServer);
/** RV8_WAIT=shaders: the quick film — its frames wait for the compiles alone, the data as they stand (Sam, 4 Dec 2026), no route */
const FAST = process.env.RV8_WAIT === "shaders";
const PREP = !FAST && process.env.RV8_PREP !== "0";
/** RV8_RHYTHM=wall: the witness — the streets' rebuilds kept on the wall's clock during the film (scenery.filmRhythm false), the old path */
const WALL = process.env.RV8_RHYTHM === "wall";
/** RV8_TILES=bounded: the witness — the ground's tiles kept to the game's budgets of an image during the film (earthTiles.filmUnbounded
 *  false), the old path */
const BOUNDED = process.env.RV8_TILES === "bounded";
/** RV8_FOCUS=0: the witness — the film's near scene not centred along its route (Studio.focusRoute false), the game's own centring */
const NOFOCUS = process.env.RV8_FOCUS === "0";
const TAG = `${FAST ? "fast" : PREP ? "prep" : "base"}${WALL ? "-wall" : ""}${BOUNDED ? "-bounded" : ""}${NOFOCUS ? "-nofocus" : ""}`;
/** where it flies (RV8_PLACE): Paris, or Luxembourg-ville low over its sights (Sam, 4 Dec 2026: « au-dessus de Luxembourg-ville à
 *  basse altitude pour voir les POI ») */
const LUX = process.env.RV8_PLACE === "lux";
// (the country's pack, served by this machine's server: the 38 sample cells of assets/lux leave the rest of Luxembourg to Overture
// stand-ins, never kept in the prepared cache — luxStandInCell — so prepared again by every pool, the film's and the game's alike:
// a film over another city than production's — measured 4 Dec 2026, 1421 of 2001 far cells prepared twice)
if (LUX && !process.env.LUX_DATA_DIR)
  throw new Error("RV8_PLACE=lux needs the national pack: LUX_DATA_DIR=<…>/out/lux-national (the 38 cells of assets/lux are not the city)");
const PLACE = LUX ? "Luxembourg-ville" : "Paris";
const STEM = `rv8${LUX ? "-lux" : ""}-${TAG}`;
const OUT = `remote-results/studio-${STEM}`;
const BOARD = "docs/progress/rendu-video";
mkdirSync(OUT, { recursive: true });
mkdirSync(BOARD, { recursive: true });
const FPS = 24;
/** the film's longest run [s]: past it, stopped, its frames' waits reported */
const FILM_CAP_S = Number(process.env.RV8_CAP ?? 600);
const FILM_STEP = `le film HD${FAST ? " rapide (shaders seulement)" : PREP ? ", trajet préparé d'abord" : " (référence : sans préparation)"}`;
/** the take's length on its own clock [s]: stopped in the page there */
const REC_S = 10.5;
/** the head turned on the take's clock: [from, to] [s], the look [°] from yaw, pitch to yaw, pitch — into the right turn, into the left,
 *  then ahead */
const HEADS = [
  [1.6, 2.2, 0, 0, 28, 4],
  [5.5, 6.1, 28, 4, -25, 1.3],
  [8, 8.6, -25, 1.3, 0, -2],
] as const;
/** the game's own image taken at [s] of the take (the board's first) */
const LIVE_T = 3.5;
/** where the take begins (flyAt's: lat, lon [°], height over the ground [m], heading [°], speed [m/s]) — over the west of Paris,
 *  eastward along the Seine's right bank (Trocadéro → Louvre in ~6 s); or over Luxembourg-ville at 300 m, eastward at 150 m/s from the
 *  Pétrusse's valley over the Pont Adolphe (49.6087 N 6.1255 E), the old town and the Grund towards the Corniche (49.6108 N 6.1347 E) */
const AT: [number, number, number, number, number] = LUX ? [49.6095, 6.112, 300, 90, 150] : [48.862, 2.27, 500, 90, 220];
/** the quality the game is played at, and the film's (Sam, 4 Dec 2026): both raster */
const GAME_Q = { sub: 6, ratio: 0.8 } as const;
const FILM_Q = { sub: 1, ratio: 1.2 } as const;
const QUALITY = `({ sub: __bh.settings.realtimeSubsampling, ratio: __bh.settings.pixelRatio, pipeline: __bh.settings.earthPipeline,
  canvas: [__bh.renderer.size.width, __bh.renderer.size.height] })`;
type Quality = { sub: number | "auto"; ratio: number; pipeline: string; canvas: [number, number] };

type Flight = { alt: number | null; spd: number | null; engine: number; seaAlt: number; speed: number };
/** a frame kept: its time on the recording [s], the look [°], the view's place [°] */
type Look = { t: number; yaw: number; pitch: number; geo: { lat: number; lon: number } | null; bank: number };
const LOOK = `({ yaw: __bh.settings.shipLookYaw, pitch: __bh.settings.shipLookPitch, geo: __bh.renderer.viewGeo,
  bank: (__bh.camera.attitudeNow()?.bank ?? 0) * 180 / Math.PI })`;
/** the look in the film against the recording's at each film frame's time (consecutive kept frames interpolated) [°] */
function compareLook(rec: Look[], film: { recT: number; yaw: number; pitch: number }[]) {
  const errs: number[] = [];
  for (const f of film) {
    const k = rec.findIndex((s, i) => i + 1 < rec.length && s.t <= f.recT && rec[i + 1]!.t >= f.recT);
    if (k < 0) continue;
    const A = rec[k]!,
      B = rec[k + 1]!;
    const u = B.t > A.t ? (f.recT - A.t) / (B.t - A.t) : 0;
    errs.push(Math.max(Math.abs(f.yaw - (A.yaw + (B.yaw - A.yaw) * u)), Math.abs(f.pitch - (A.pitch + (B.pitch - A.pitch) * u))));
  }
  return { n: errs.length, max: Math.max(0, ...errs) };
}
/** the track's heading change over the recording [°], from the view's places */
function turned(rec: Look[]) {
  const hd: number[] = [];
  for (let i = 10; i < rec.length; i += 10) {
    const a = rec[i - 10]!.geo,
      b = rec[i]!.geo;
    if (a && b) hd.push((Math.atan2((b.lon - a.lon) * Math.cos((a.lat * Math.PI) / 180), b.lat - a.lat) * 180) / Math.PI);
  }
  return hd.length ? Math.max(...hd) - Math.min(...hd) : 0;
}
const FLIGHT = `(() => { const c = __bh.camera; const g = c.geoNow();
  return { alt: c.jetModes.alt, spd: c.jetModes.spd, engine: c.pilot?.engineNow ?? 0, seaAlt: Math.round(g?.alt ?? 0),
    speed: Math.round(g?.speed ?? 0) }; })()`;
type FrameLog = {
  i: number;
  ms: number;
  waitMs: number;
  held: number;
  waits: string[];
  waitBy?: Record<string, number>;
  incomplete: string[];
  at?: { recT?: number; shipLookYaw?: number; shipLookPitch?: number } | null;
};
type Done = {
  running: false;
  frames: number;
  wallS: number;
  stopped: boolean;
  error: string | null;
  render: [number, number];
  quality: { subsampling: number; ratio: number; wait: string };
  prep?: { ms: number; cells: Record<string, { wanted: number; made: number; failed: number; ms: number }>; route: number } | null;
  /** the near scenes the route asked (Studio.focusRoute — 0 off) */
  foci?: number;
  summary: {
    median: number;
    p95: number;
    max: number;
    waited: number;
    incomplete: number;
    waits: Record<string, number>;
    waitMs?: Record<string, number>;
  };
  log: FrameLog[];
};

describe.skipIf(!E2E)(
  `RV8 — a film's waits, ${FAST ? "the shaders only (quick)" : PREP ? "the route prepared" : "the route not prepared (baseline)"}`,
  () => {
    let app: App;
    beforeAll(async () => {
      app = await App.boot({ width: 1600, height: 900, lang: "fr", hash: "scene=game:artemis", tiles: true });
      await app.waitFor("__bh.camera.piloting", 120_000);
    }, 300_000);
    afterAll(() => app?.close());

    test(`record a low pass over ${PLACE}, film it in HD, count what each frame waited for`, async () => {
      app.steps([
        `le F-35 à ${AT[2]} m sur ${PLACE}, données du lieu`,
        "autopilote et autothrottle engagés",
        "● : 10,5 s enregistrées — virages, regard tourné —, le trajet gardé",
        FILM_STEP,
        "les attentes par raison, les images",
      ]);
      await app.scenario(`RV8 · ${PLACE} à ${AT[4]} m/s, film HD ${FAST ? "rapide" : PREP ? "trajet préparé" : "référence"}`);

      await app.step(`le F-35 à ${AT[2]} m sur ${PLACE}, données du lieu`);
      await app.js(
        `(() => { Object.assign(__bh.settings, { vessel: "f35", flightMode: "plane", wind: 0, wingmen: 0, autosave: false, traffic: false, weather: "fair" }); return 1; })()`,
      );
      // (the game played in low quality — Sam, 4 Dec 2026: raster, sub-sampling ×6, pixel ratio 0.8 —, the film asked in high: ×1, 1.2)
      await app.js(
        `(() => { Object.assign(__bh.settings, { earthPipeline: "raster", realtimeSubsampling: ${GAME_Q.sub}, pixelRatio: ${GAME_Q.ratio}, dynamicResolution: false }); __bh.renderer.earthScenery.filmRhythm = ${!WALL}; __bh.renderer.earthTiles.filmUnbounded = ${!BOUNDED}; __bh.refresh(); return 1; })()`,
      );
      await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
      const placed = await placeLow(app, AT);
      await app.dataSettled(`RV8 ${PLACE}`, { maxMs: 120_000 }).catch((e) => console.log(`  (not settled: ${String(e).slice(0, 160)})`));
      await app.settled(120_000).catch((e) => console.log(`  (not settled: ${String(e).slice(0, 160)})`));
      if (LUX) expect(await app.js<string | null>(`__bh.renderer.earthTiles.nationalAt`)).toBe("lux");
      await app.stepDone(`placé à ${placed.agl.toFixed(0)} m sol, relief z ${placed.finest}, données là`);

      await app.step("autopilote et autothrottle engagés");
      // (placed again at the height asked — the data's wait held it frozen —, a few steps in the air, then the autopilot: E2E-VOLS §6)
      await app.js(`(() => { __bh.game.flyAt(${AT.join(", ")}); for (let i = 0; i < 10; i++) __bh.step(1 / 30);
      const c = __bh.camera; c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt), spd: ${AT[4]}, hdg: ${(AT[3] * Math.PI) / 180} });
      __bh.settings.shipMount = "cockpit"; __bh.refresh(); __bh.camera.viewReset(); __bh.freeze(false); return 1; })()`);
      await Bun.sleep(1000);
      const f0 = await app.js<Flight>(FLIGHT);
      console.log(`  flight before: ${JSON.stringify(f0)}`);
      expect(f0.alt).not.toBeNull();
      expect(f0.spd).not.toBeNull();
      expect(f0.engine).toBeGreaterThan(0);
      await app.stepDone(`AP ${f0.alt} m, ATHR ${f0.spd} m/s, poussée ${f0.engine.toFixed(2)}, ${f0.speed} m/s`);

      await app.step("● : 10,5 s enregistrées — virages, regard tourné —, le trajet gardé");
      const qGame = await app.js<Quality>(QUALITY);
      console.log(`  the game's quality before the take: ${JSON.stringify(qGame)}`);
      expect(qGame.sub).toBe(GAME_Q.sub);
      expect(qGame.ratio).toBe(GAME_Q.ratio);
      expect(qGame.pipeline).toBe("raster");
      // (the take played in the page, on its own clock — the recorder's probe, each frame kept: nothing waits on CDP while it runs.
      // From the test, CDP's calls took 2–39 s each on the busy page while recording, a drag 39 s, the heading given at 9.6 s instead
      // of 1 s — the turn began after the take (Sam saw it) —, and before, a take of « 10 s » ran 71.6 s; 4 Dec 2026)
      // (the heads turned by the drag's own function — camera.setLook [°], what a mouse drag in the cockpit calls (rotation.ts) —, each
      // over 0.6 s; the turns by the autopilot's heading — apSet engages its hold, writing jetModes.hdg alone did not turn it)
      const deg = Math.PI / 180;
      await app.js(`(() => {
      const S = (window.__L = []), A = (window.__A = []), done = new Set(); window.__live = null;
      const at = (what, t, fn) => { if (done.has(what)) return; done.add(what); A.push({ what, t: +t.toFixed(3), said: fn() ?? null }); };
      const heads = ${JSON.stringify(HEADS)};
      __bh.studio.rec.probe((t) => {
        S.push({ t, ...${LOOK} });
        if (t >= 1) at("hdg 160", t, () => __bh.camera.apSet({ hdg: ${160 * deg} }));
        if (t >= 4.5) at("hdg 40", t, () => __bh.camera.apSet({ hdg: ${40 * deg} }));
        for (const [t0, t1, y0, p0, y1, p1] of heads) {
          if (t < t0 || done.has("look " + t0)) continue;
          const u = Math.min(1, (t - t0) / (t1 - t0));
          __bh.camera.setLook(y0 + (y1 - y0) * u, p0 + (p1 - p0) * u);
          if (u >= 1) at("look " + t0, t, () => null);
        }
        if (t >= ${LIVE_T}) at("live", t, () => { __bh.renderer.exportPNG(__bh.settings).then((b) => b.arrayBuffer())
          .then((ab) => { let s = ""; const u8 = new Uint8Array(ab); for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode(...u8.subarray(i, i + 32768)); window.__live = btoa(s); }); });
        if (t >= ${REC_S}) at("stop", t, () => { setTimeout(() => __bh.studio.rec.state().on && __bh.studio.rec.toggle(), 0); });
      });
      return 1; })()`);
      await app.js("(__bh.studio.rec.toggle(), 1)");
      await app.waitFor(
        "!!__bh.studio.rec.state().last && !__bh.studio.rec.state().on && __bh.studio.rec.state().last.seconds > 5",
        60_000,
      );
      await app.js("(__bh.studio.rec.probe(null), __bh.freeze(true), 1)");
      const acts = await app.js<{ what: string; t: number; said: unknown }[]>("window.__A");
      console.log(`  actions on the take's clock: ${JSON.stringify(acts)}`);
      const hdgSaid = acts.find((a) => a.what === "hdg 160")?.said;
      const liveT = acts.find((a) => a.what === "live")?.t ?? LIVE_T;
      await app.waitFor("!!window.__live", 10_000);
      await Bun.write(
        `${OUT}/live.png`,
        Uint8Array.from(atob(await app.js<string>("window.__live")), (c) => c.charCodeAt(0)),
      );
      // (each action on time: within a frame or two of its moment on the take)
      for (const [what, want] of [
        ["hdg 160", 1],
        ["hdg 40", 4.5],
        ["live", LIVE_T],
        ...HEADS.map((h) => [`look ${h[0]}`, h[1]] as const),
      ] as const)
        expect(Math.abs((acts.find((a) => a.what === what)?.t ?? 99) - want)).toBeLessThan(0.15);
      const looks = await app.js<Look[]>("window.__L");
      const f1 = await app.js<Flight>(FLIGHT);
      const last = (await app.js<{ last: { id: string; seconds: number; frames: number; route: number } }>("__bh.studio.rec.state()")).last;
      const track = turned(looks);
      const span = Math.max(...looks.map((q) => q.yaw)) - Math.min(...looks.map((q) => q.yaw));
      // (the turns as seen: the bank — at 220 m/s the autopilot's turn is ~1.5°/s, 16° of track in 10 s: the bank is what the view shows)
      const bankMax = Math.max(...looks.map((q) => q.bank));
      const bankMin = Math.min(...looks.map((q) => q.bank));
      console.log(
        `  recording ${JSON.stringify(last)} · heading: ${String(hdgSaid)} · track turned ${track.toFixed(0)}° · flight after: ${JSON.stringify(f1)}`,
      );
      expect(f1.alt).not.toBeNull();
      expect(Math.abs(f1.seaAlt - (f0.alt ?? 0))).toBeLessThan(150);
      expect(last.route).toBeGreaterThan(2);
      console.log(`  bank ${bankMin.toFixed(0)}° … ${bankMax.toFixed(0)}°`);
      expect(track).toBeGreaterThan(3);
      expect(bankMax).toBeGreaterThan(15);
      expect(bankMin).toBeLessThan(-15);
      expect(span).toBeGreaterThan(15);
      await app.stepDone(
        `${last.seconds.toFixed(2)} s, ${last.frames} images, trajet de ${last.route} points, ${track.toFixed(0)}° de virage, inclinaison ${bankMin.toFixed(0)}…${bankMax.toFixed(0)}°, regard sur ${span.toFixed(0)}° · AP ${f1.alt} m, à ${f1.seaAlt} m`,
        track > 3 && bankMax > 15 && bankMin < -15 && span > 15,
      );

      await app.step(FILM_STEP);
      await app.click("#btn-render");
      await app.waitFor(`!!document.getElementById("r-video")`, 5_000);
      await app.js(
        `(() => { const e = document.getElementById("r-res"); e.value = "HD 1280×720"; e.dispatchEvent(new Event("change")); return 1; })()`,
      );
      // (Render › Video's quality and wait as the film asks them, the dialog shot with them: the film itself is asked by rec.film's job)
      await app.js(`(() => { const d = document.getElementById("r-video"); d.open = true;
      const set = (id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event("change")); };
      set("v-sub", "${FILM_Q.sub}"); set("v-ratio", "${FILM_Q.ratio}"); set("v-wait", "${FAST ? "shaders" : "all"}");
      document.getElementById("v-wait").scrollIntoView({ block: "center" }); return 1; })()`);
      await Bun.sleep(300);
      await app.snap(`${OUT}/dialog.png`);
      await app.js(`(__bh.studio.prepRoute(${PREP}), __bh.studio.focusRoute(${!NOFOCUS}), 1)`);
      const why = await app.js<string | null>(
        `__bh.studio.rec.film({ recording: "${last.id}", fps: ${FPS}, format: "mp4", draft: false, subsampling: ${FILM_Q.sub}, ratio: ${FILM_Q.ratio}, wait: "${FAST ? "shaders" : "all"}" })`,
      );
      if (why) throw new Error(`film refused: ${why}`);
      const t1 = performance.now();
      let seen = false;
      let stopped = false;
      /** the quality drawn while the film renders, read each second */
      const qFilm: Quality[] = [];
      /** the far layer and its cells' pool, read each second of the film: why its cells are not resident (RV8) — [film s, frame,
       *  wanted, resident, missing, refused among them, the nearest missing [m], the pool's queued, running, beyond its bound, handed
       *  from the cache, prepared, the layer's cells evicted, of them still wanted (kept as refused, RV8 5 Dec)] */
      const farS: (number | null)[][] = [];
      /** the near scene read each second of the film: why it refreshes (RV8, Luxembourg-ville: « near scene refreshing » held each
       *  frame to the cap) — its status, quick, what it asked and drew (the keys' tails: the settings' part, `sr` the streets'
       *  revision), the craft's speed it reckons with, its last full scene's time, whether it is a fast flight, the eye covered, the
       *  street cells it lacks, those the drawn scene lacked as it was drawn, its runway levels' generation, the levels' moves set
       *  aside (not grading it), the last move (RV8 5 Dec: which runway, km, from → to, graded) */
      const sceneS: unknown[][] = [];
      /** the ground's tiles read each second of the film: what they wait for (RV8 — 80 s of a Luxembourg film's 134 s, 4 Dec 2026)
       *  — [film s, frame, pending, orthophotos pending, finest level, loads in flight, queued, in memory not placed, failed, refine,
       *  page, state, the first ten reasons] */
      const tilesS: unknown[][] = [];
      for (;;) {
        await Bun.sleep(1000);
        const st = await app.js<{ running: boolean; frame?: number; frames?: number; waiting?: string } | null>("__bh.studio.state()");
        const s = (performance.now() - t1) / 1000;
        if (st?.running) {
          seen = true;
          qFilm.push(await app.js<Quality>(QUALITY));
          sceneS.push(
            await app.js<
              unknown[]
            >(`(() => { const s = __bh.renderer.earthScenery, t = s.stats(), tail = (k) => String(k ?? "").split(":").filter((x) => /^(sr|rw|lv|q)/.test(x) || x === "q").join(":");
              return [${s.toFixed(1)}, ${st.frame ?? -1}, t.status, t.quick, s.pending ? s.pendingWhy() : null, tail(s.requested), tail(s.applied),
                Math.round(s.speed), s.lastMs?.full ?? null, s.fastFlight(), s.fullSceneCoversEye(), s.streetMissing?.size ?? null, s.streetMissingDrawn,
                s.levelsGen, s.levelsIgnored, s.levelsLast]; })()`),
          );
          tilesS.push(
            await app.js<unknown[]>(`(() => {
              const et = __bh.renderer.earthTiles, why = et.pendingWhy(100000);
              const c = [0, 0, 0, 0, 0, 0, 0];
              for (const w of why) {
                if (w.startsWith("load ")) c[w.includes("in flight") ? 0 : w.includes("in memory") ? 2 : w.includes("failed") ? 3 : 1]++;
                else if (w.startsWith("refine")) c[4]++; else if (w.startsWith("page")) c[5]++; else if (w.startsWith("state")) c[6]++;
              }
              return [${s.toFixed(1)}, ${st.frame ?? -1}, et.pending, et.orthoPending, et.finest, ...c, why.slice(0, 10)]; })()`),
          );
          farS.push(
            await app.js<
              (number | null)[]
            >(`(async () => { const f = await __bh.renderer.farBuildings(); const l = f.layer ?? {}, p = f.pool ?? {};
              return [${s.toFixed(1)}, ${st.frame ?? -1}, l.wanted ?? 0, l.cells ?? 0, l.missing ?? 0, l.missingRefused ?? 0, l.missingNearestM ?? null,
                p.queued ?? 0, p.running ?? 0, p.beyond ?? 0, p.cached ?? 0, p.prepared ?? 0, l.evicted ?? 0, l.evictedWanted ?? 0]; })()`),
          );
        } else if (seen || s > 30) break;
        if (s > FILM_CAP_S && !stopped) {
          stopped = true;
          await app.js("__bh.studio.stop()");
        }
        await app.progress(
          `image ${(st?.frame ?? 0) + 1} / ${st?.frames ?? "?"} · ${s.toFixed(0)} / ${FILM_CAP_S} s`,
          st?.waiting ? `attend : ${st.waiting}` : undefined,
        );
      }
      const rep = await app.js<Done>("__bh.studio.state()");
      const wallS = (performance.now() - t1) / 1000;
      // (D6: the film at its own quality — ×1 at 1.2 × 1280×720 —, the recording's ×6 never replayed; the game's set back after)
      const qAfter = await app.js<Quality>(QUALITY);
      const want: [number, number] = [Math.round(1280 * FILM_Q.ratio), Math.round(720 * FILM_Q.ratio)];
      const qBad = qFilm.filter((q) => q.sub !== FILM_Q.sub || q.canvas[0] !== want[0] || q.canvas[1] !== want[1]);
      console.log(
        `  quality: film ${JSON.stringify(rep.quality)} render ${JSON.stringify(rep.render)} · ${qFilm.length} reads, ${qBad.length} off (${JSON.stringify(qBad.slice(0, 2))}) · after ${JSON.stringify(qAfter)}`,
      );
      expect(qFilm.length).toBeGreaterThan(0);
      expect(qBad).toEqual([]);
      // (the film's own quality fields — RV5/RV6 added the tier's others: ratio lowered, spp, shutter, sub-images, budget…)
      expect(rep.quality).toMatchObject({ subsampling: FILM_Q.sub, ratio: FILM_Q.ratio, wait: FAST ? "shaders" : "all" });
      // (the quick film: no frame waited on the world's data — the compiles alone)
      const dataWaits = FAST
        ? [...new Set(rep.log.flatMap((f) => Object.keys(f.waitBy ?? {}).filter((k) => !k.startsWith("compile "))))]
        : [];
      expect(dataWaits).toEqual([]);
      expect(rep.render).toEqual(want);
      expect(qAfter.sub).toBe(GAME_Q.sub);
      expect(qAfter.ratio).toBe(GAME_Q.ratio);
      // (the look in the film, frame by frame, against the recording's; the witness: the live look, frozen where the recording ended)
      const filmLook = rep.log.flatMap((f) =>
        f.at && typeof f.at.recT === "number" && typeof f.at.shipLookYaw === "number"
          ? [{ recT: f.at.recT, yaw: f.at.shipLookYaw, pitch: f.at.shipLookPitch ?? 0 }]
          : [],
      );
      const lm = compareLook(looks, filmLook);
      const endLook = looks.at(-1)!;
      const lw = compareLook(
        looks,
        filmLook.map((f) => ({ ...f, yaw: endLook.yaw, pitch: endLook.pitch })),
      );
      console.log(`  look: film ${JSON.stringify(lm)} · witness (the live look) ${JSON.stringify(lw)}`);
      await app.stepDone(
        `${rep.frames} images en ${wallS.toFixed(0)} s${rep.stopped ? " (arrêté au plafond)" : ""} · préparation ${((rep.prep?.ms ?? 0) / 1000).toFixed(1)} s · médiane ${rep.summary.median} ms, p95 ${rep.summary.p95} ms, ${rep.summary.incomplete} incomplètes`,
        !rep.error,
      );

      await app.step("les attentes par raison, les images");
      // (each frame's wait by reason, summed over the film [s]; a frame's wait counted under every reason it waited on at that moment)
      const byReason: Record<string, number> = {};
      for (const f of rep.log) for (const [k, ms] of Object.entries(f.waitBy ?? {})) byReason[k] = (byReason[k] ?? 0) + ms / 1000;
      const top = Object.entries(byReason)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 12)
        .map(([k, s]) => [k, +s.toFixed(1)] as const);
      const waitS = rep.log.reduce((a, f) => a + f.waitMs, 0) / 1000;
      const drawS = rep.log.reduce((a, f) => a + (f.ms - f.waitMs), 0) / 1000;
      const report = {
        prep: PREP,
        wait: FAST ? "shaders" : "all",
        machine: "this Mac (M1 Max)",
        place: PLACE,
        recording: last,
        placed,
        flight: { before: f0, after: f1, turnedDeg: +track.toFixed(1), bankDeg: [+bankMin.toFixed(1), +bankMax.toFixed(1)] },
        look: { spanDeg: +span.toFixed(1), film: lm, witness: lw },
        actions: acts,
        quality: { game: qGame, film: rep.quality, render: rep.render, filmReads: qFilm.length, off: qBad.length, after: qAfter },
        film: {
          frames: rep.frames,
          wallS: +wallS.toFixed(1),
          studioWallS: rep.wallS,
          stopped: rep.stopped,
          error: rep.error,
          prep: rep.prep ?? null,
          waitS: +waitS.toFixed(1),
          drawS: +drawS.toFixed(1),
          summary: rep.summary,
          top,
        },
        series: rep.log.map((f) => [f.i, Math.round(f.ms), Math.round(f.waitMs), f.incomplete.length]),
        far: farS,
        scene: sceneS,
        tiles: tilesS,
      };
      console.log(`  near scene: ${JSON.stringify(sceneS.filter((_, i) => i % 5 === 0))}`);
      const fm = farS.filter((r) => (r[4] as number) > 0);
      console.log(
        `  far layer: ${farS.length} reads, ${fm.length} with cells missing · last ${JSON.stringify(farS.at(-1))} · the most missing ${JSON.stringify(fm.sort((a, b) => (b[4] as number) - (a[4] as number))[0] ?? null)}`,
      );
      await Bun.write(`${OUT}/report.json`, `${JSON.stringify(report, null, 1)}\n`);
      console.log(`  RV8 ${JSON.stringify({ ...report, series: undefined })}`);
      // (the film's frames at 1, 3 and 5 s beside the screen while recording)
      const v = await app.js<{ bytes: number } | null>("__bh.studio.rec.lastVideo()");
      if (v && !rep.stopped) {
        const parts: Uint8Array[] = [];
        for (let off = 0; off < v.bytes; off += 4 << 20) {
          const b64 = await app.js<string>(`__bh.studio.rec.videoPart(${off}, ${4 << 20})`);
          parts.push(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
        }
        const mp4 = `${OUT}/rv8.mp4`;
        await Bun.write(mp4, new Blob(parts as BlobPart[]));
        const ff = Bun.which("ffmpeg") ?? "/opt/homebrew/bin/ffmpeg";
        // (the film at the live capture's time — in the right turn, the head turned —, then in the left turn and at the end)
        const outs = [liveT, 6.5, 9.5].map((s) => {
          const out = `${OUT}/film-${s.toFixed(1)}s.png`;
          const k = Math.min(Math.round(s * FPS), rep.frames - 1);
          Bun.spawnSync([ff, "-y", "-loglevel", "error", "-i", mp4, "-vf", `select=eq(n\\,${k})`, "-frames:v", "1", out]);
          return out;
        });
        const bo = Bun.spawnSync([
          ff,
          "-y",
          "-loglevel",
          "error",
          "-i",
          `${OUT}/live.png`,
          ...outs.flatMap((o) => ["-i", o]),
          "-filter_complex",
          "[0]scale=640:-2[a];[1]scale=640:-2[b];[2]scale=640:-2[c];[3]scale=640:-2[d];[a][b]hstack[r0];[c][d]hstack[r1];[r0][r1]vstack",
          "-q:v",
          "3",
          `${BOARD}/${STEM}.jpg`,
        ]);
        if (bo.exitCode !== 0) console.log(`  (board: ${bo.stderr.toString().slice(0, 200)})`);
      }
      await app.stepDone(
        `attente ${waitS.toFixed(0)} s, dessin ${drawS.toFixed(0)} s · ${top
          .slice(0, 3)
          .map(([k, s]) => `${k} ${s} s`)
          .join(" · ")}`,
      );
      await app.stepDone(
        `regard du film à ${lm.max.toFixed(2)}° de l'enregistrement (${lm.n} images) · témoin ${lw.max.toFixed(0)}°`,
        lm.n > 10 && lm.max < 0.5 && lw.max > 10,
      );
      expect(rep.error).toBeNull();
      expect(rep.frames).toBeGreaterThan(0);
      expect(lm.n).toBeGreaterThan(10);
      expect(lm.max).toBeLessThan(0.5);
      expect(lw.max).toBeGreaterThan(10);
      if (PREP) expect(rep.prep?.route ?? 0).toBeGreaterThan(2);
      // (the take's 1.6 km held by one near scene — route.ts sceneFoci, 0.6 of a 2–3 km radius —; none with the witness)
      expect(rep.foci ?? -1).toBe(NOFOCUS ? 0 : 1);
      expect(await app.js<number>("__bh.renderer.gpuErrors")).toBe(0);
    }, 1_500_000);
  },
);
