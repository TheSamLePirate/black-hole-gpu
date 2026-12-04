import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { App, E2E, stopServer } from "./lib/app";
import { Director } from "./lib/director";
import { promoDir, promoKernels, promoLabel, promoRender, promoTimeout } from "./lib/promo-settings";
/** The film's limit, its canvas's pixels counted (a final at ratio 2: 4×). */
const LIMIT = promoTimeout(7_200_000);

// The Ranger's flight (docs/PLAN-VIDEOS-PROMO.md PV5, film 6 — Sam, 3 Dec 2026: « le vol spatial en navette (Ranger) : décollage,
// orbite, aller sur la Lune, atterrissage sur une piste »): the Ranger itself, filmed frame by frame in four acts cut in time —
//   1. a runway — Kourou–Cayenne's 08, Europe's spaceport, at a July evening's golden hour (Sam, 3 Dec 2026: « le ranger doit décoller
//      d'une piste … la montée doit être cinématique, avec le réalisateur, des plans cockpit … la rentrée du train, bref, un vol
//      parfait »): lined up (`game.lineUp`), its orbital take-off by the real key U — beside it down the runway, a fly-by low by the
//      runway, the rotation tracked, an orbit about it as its gear comes up (the autopilot's: not the key G, the director's camera's voyage), a camera on the ground as it stands on its
//      tail, the climb tracked and circled —; then the climb played unfilmed to 30 km: about it and beside it as the sky turns black.
//      No cockpit shot, the Ranger in every frame and large (Sam, 3 Dec 2026: « les vues du cockpit sont inutiles … on doit TOUJOURS voir
//      le ranger dans la vue »), no eye under the ground.
//      (Its run follows the launch's azimuth, not the runway — controller/lowthrust.ts launchEast —: the orbit's inclination asked is
//      the one whose azimuth is the runway's heading, so the run stays on its axis. Kennedy's 15/33 points where no prograde azimuth
//      goes — south-east, north-west —; Kourou's 08 heads 65°. The first run, from the Cape's pad, bounced along its concrete.)
//   2. in orbit, 400 km up, over the Pacific in the late afternoon: an orbit about it with the Earth's curve behind, its chase, beside it;
//   3. to the Moon: the craft's own relativistic voyage (settings.voyageWho « ship »: its crew's clock running τ), played unfilmed (its
//      chase view swings the craft about: PROBLEMES VOYAGE-VAISSEAU-CHASE);
//      then 25 km over the Moon's terminator, the chase, about it and beside it;
//   4. back on the Earth, Edwards at its golden hour: the entry autopilot's glide (`game.glideTo`) played unfilmed down to 700 m over
//      the field, then the chase, beside it, behind it and a camera beside the runway: the touch, the rollout.
// Each second the canvas, the pipeline, the craft's height and state. Done when it left the runway on its axis (under 25 m off it),
// its gear up, at 30 km by the end of act 1,
// its voyage arrived, it is down at Edwards on film (sink under 3 m/s), nothing lost, the settings held (`render.drift` empty), the
// sound as long as the film. Duration: ~15 min (kerr-mini, a test's film); the final render with the data waited for ~1 h.

const R = promoRender();
const SIZE = { width: R.width, height: R.height, scale: R.scale };
const DIR = promoDir("ranger");
mkdirSync(DIR, { recursive: true });
/** Kourou–Cayenne's runway (sites.ts): its threshold, its landing heading — the 08, into the east-north-east, the end used without wind */
const RWY = { name: "Kourou – Cayenne-Félix-Éboué", lat: 4.81378, lon: -52.3735, hdg: 65.27 };
/** the orbit whose launch azimuth (sin az = cos i / cos φ, φ geocentric) is the runway's heading [°] */
const PHI_C = Math.atan((1 - 1 / 298.257223563) ** 2 * Math.tan((RWY.lat * Math.PI) / 180));
const INC = (Math.acos(Math.sin((RWY.hdg * Math.PI) / 180) * Math.cos(PHI_C)) * 180) / Math.PI;

/** metres to the right of the runway's axis */
const offAxis = (lat: number, lon: number) => {
  const h = (RWY.hdg * Math.PI) / 180;
  const n = (lat - RWY.lat) * 111_195,
    e = (lon - RWY.lon) * 111_195 * Math.cos((RWY.lat * Math.PI) / 180);
  return -n * Math.sin(h) + e * Math.cos(h);
};

describe.skipIf(!E2E)("the Ranger — from the Cape's pad to orbit, the Moon, Edwards", () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({ width: SIZE.width, height: SIZE.height, hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 60_000);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test(
    "the take-off from a runway, the orbit, the Moon, the landing at Edwards",
    async () => {
      await app.scenario(`Vidéo promo · PV5-6 · le Ranger : décollage de Kourou, orbite, Lune, Edwards, ${promoLabel(R)}`);
      app.steps(["le Ranger aligné à Kourou", "1 · le décollage", "2 · l'orbite", "3 · la Lune", "4 · Edwards", "le son et le bilan"]);

      await app.step("le Ranger aligné à Kourou");
      await app.js(
        `(() => { Object.assign(__bh.settings, { vessel: "ranger", damage: false, traffic: false, weather: "fair", wind: 0, earthClouds: 0.3, sound: true, voyageWho: "ship", voyageBy: "auto" }); return 1; })()`,
      );
      await app.waitFor(`__bh.fleet.active === "ranger"`, 30_000);
      // (21:10 UTC: 18:10 in Guiana, the Sun some 8° over the west-north-west, behind the craft as it runs)
      const lined = await app.js<string>(
        `(() => { __bh.game.setDate("2026-07-10T21:10:00Z"); const s = __bh.game.lineUp(${JSON.stringify(RWY.name)}, 60);
        __bh.camera.launchGoal = { altKm: 400, incDeg: ${INC.toFixed(3)} }; __bh.settings.shipMount = "cockpit";
        __bh.freeze(true); __bh.refresh(); __bh.camera.viewReset(); return String(s); })()`,
      );
      console.log(`  lineUp: ${lined} · the orbit asked: 400 km, ${INC.toFixed(2)}° (its azimuth the runway's ${RWY.hdg}°)`);
      await app.settled(90_000);
      const start = await app.js<{ lat: number; lon: number; landed: boolean; gear: boolean }>(
        `(() => { const g = __bh.camera.geoNow(); return { lat: g.lat, lon: g.lon, landed: !!__bh.camera.ourLanded, gear: !!__bh.camera.gearDown }; })()`,
      );
      console.log(`  lined up ${offAxis(start.lat, start.lon).toFixed(1)} m off the axis, landed ${start.landed}, gear down ${start.gear}`);
      expect(start.landed).toBe(true);
      expect(Math.abs(offAxis(start.lat, start.lon))).toBeLessThan(10);
      await app.stepDone(`aligné sur la 08 de Kourou, 21:10Z, orbite ${INC.toFixed(1)}°`);

      const D = new Director(app, { filmDir: DIR, log: (t) => console.log(`  ${t}`) });
      await D.recordPromo({ ...R });
      const checks: { t: number; lost: string | null; altKm: number; status: string }[] = [];
      const check = async (t: number, act: string) => {
        if (Math.round(t * D.fps) % D.fps !== 0) return;
        const c = await app.js<{ lost: string | null; altKm: number; status: string }>(
          `(() => { const s = __bh.game.status(); return { lost: document.querySelector(".craft-lost")?.textContent ?? null, altKm: s.altKm, status: String(s.label ?? "") }; })()`,
        );
        checks.push({ t, ...c });
        console.log(`  t ${t.toFixed(0)} s · ${act} · ${c.altKm.toFixed(2)} km · ${c.status}${c.lost ? ` · LOST: ${c.lost}` : ""}`);
      };

      await app.step("1 · le décollage");
      // (U pressed one second in: the orbital take-off's autopilot — the run, the rotation at 110 m/s some 8.5 s on (run 4); G, the gear
      // up, once 25 m up and climbing)
      // (the take-off's law pitches it up to the vertical a few metres off the runway, a rocket's climb — kept: Sam, 3 Dec 2026, « garder
      // la loi, adapter les plans »)
      // (the Ranger always in the frame and large — Sam, 3 Dec 2026: « on doit TOUJOURS voir le ranger dans la vue », « les vues du cockpit
      // sont inutiles »: run 4's tripods 1 to 5 km off showed a speck —: every shot computed about it, the lenses of the fly-bys and the
      // tracks zooming to hold it at a share of the picture; on its tail, their « level » the nose it had on the runway; no eye under the
      // ground — the director's floor, 3 m)
      // (a cut every 2–3.5 s — Sam, 3 Dec 2026: « plus de changement de plan »)
      await D.program([
        { kind: "track", side: -22, up: 3, along: [-30, -10], fov: 48, lag: 0, hold: 3, label: "beside it on the runway: the run begins" },
        {
          kind: "flyby",
          lead: 2.5,
          side: -30,
          up: 1.5,
          ground: true,
          frame: 0.3,
          shake: 0.08,
          hold: 3,
          label: "low by the runway: it rushes past",
        },
        { kind: "track", side: -45, up: [2, 6], along: [10, -5], frame: 0.45, hold: 3.5, label: "beside it: the rotation, the lift-off" },
        { kind: "orbit", yaw: [250, 200], pitch: [-6, 4], dist: [45, 35], fov: 50, hold: 3, label: "about it: the gear coming up" },
        {
          kind: "flyby",
          lead: 1.5,
          side: -150,
          up: 2,
          ground: true,
          frame: 0.3,
          shake: 0.05,
          hold: 3,
          label: "from the ground: standing on its tail",
        },
        { kind: "orbit", yaw: [160, 120], pitch: [20, 10], dist: [40, 55], fov: 50, hold: 3, label: "over it: the runway falling away" },
        { kind: "track", side: -40, up: 0, along: [-20, 20], frame: 0.4, hold: 2.5, label: "beside it: the climb" },
        { kind: "orbit", yaw: [300, 340], pitch: [-25, -15], dist: [50, 40], fov: 50, hold: 2.5, label: "under it: the sky above" },
        { kind: "flyby", lead: 2, side: 200, up: 0, frame: 0.35, hold: 2.5, label: "it climbs past the lens" },
        { kind: "orbit", yaw: [90, 60], pitch: [5, 0], dist: [60, 45], fov: 50, hold: 2, label: "its flank: the coast below" },
      ]);
      let pressed = false;
      let liftOff: { t: number; off: number } | null = null;
      let gearUpAt = -1;
      await D.roll(28, async (t) => {
        if (!pressed && t >= 1) {
          pressed = true;
          await app.press("KeyU", "u");
          console.log(`  ● ${t.toFixed(2)} s · U: the orbital take-off`);
        }
        const k = await app.js<{ lat: number; lon: number; vs: number; agl: number; landed: boolean; gear: boolean }>(
          `(() => { const c = __bh.camera, g = c.geoNow(), t = __bh.time();
          const X = __bh.fleet.pose(__bh.fleet.active, t)?.X;
          return { lat: g.lat, lon: g.lon, vs: g.vs, agl: X ? __bh.sys.heightOverGround("earth", X, t) : NaN, landed: !!c.ourLanded, gear: !!c.gearDown }; })()`,
        );
        if (pressed && !liftOff && !k.landed && k.agl > 3) {
          liftOff = { t, off: offAxis(k.lat, k.lon) };
          console.log(`  ● ${t.toFixed(2)} s · off the runway, ${liftOff.off.toFixed(1)} m off its axis`);
        }
        // (the gear raised by the take-off's autopilot itself — main.ts setGear refuses the pilot's under « takeoff » —; never by the key
        // G here: the director's eye is the spectator's, and G there is the camera's voyage to its target — run 5's eye flew off the
        // Ranger at 10.3 s, 3 Dec 2026)
        if (liftOff && gearUpAt < 0 && !k.gear) {
          gearUpAt = t;
          console.log(`  ● ${t.toFixed(2)} s · the gear coming up (the autopilot's), ${k.agl.toFixed(0)} m up`);
        }
        await check(t, "take-off");
      });
      const climb = await app.js<{ altKm: number; gear: boolean }>(`({ altKm: __bh.game.status().altKm, gear: !!__bh.camera.gearDown })`);
      console.log(`  filmed climb: ${climb.altKm.toFixed(2)} km, gear down ${climb.gear}`);
      expect(liftOff).not.toBeNull();
      expect(Math.abs(liftOff!.off)).toBeLessThan(25);
      expect(climb.gear).toBe(false);
      expect(climb.altKm).toBeGreaterThan(0.3);
      // (a cut in time: the climb played unfilmed to 30 km — the autopilot's own, a 30th of a second a step —, then about it and beside
      // it as the sky turns black)
      const high = await app.js<{ altKm: number; fail: string | null; auto: string }>(`(() => {
      const c = __bh.camera;
      for (let i = 0; i < 30 * 400 && !c.airFlight.failure && __bh.game.status().altKm < 30; i++) __bh.step(1 / 30);
      __bh.freeze(true); return { altKm: __bh.game.status().altKm, fail: c.airFlight.failure ?? null, auto: String(c.pilot?.auto ?? "") }; })()`);
      console.log(`  climbed unfilmed: ${JSON.stringify(high)}`);
      expect(high.fail).toBeNull();
      expect(high.altKm).toBeGreaterThan(29);
      await app.settled(60_000);
      await D.program([
        // (about it — whatever its attitude in the gravity turn —, the Earth below, the sky turning black)
        { kind: "orbit", yaw: [150, 195], pitch: [8, -2], dist: [46, 36], fov: 50, hold: 3, label: "30 km up: the sky turning black" },
        { kind: "track", side: 30, up: 5, along: [-30, 10], frame: 0.4, hold: 2.5, label: "beside it: the Earth's curve" },
        { kind: "orbit", yaw: [20, -30], pitch: [-15, -5], dist: [32, 42], fov: 50, hold: 3, label: "under it: the coast far below" },
        { kind: "orbit", yaw: [60, 100], pitch: [5, 10], dist: [35, 30], fov: 50, hold: 2.5, label: "its flank: the Atlantic below" },
      ]);
      await D.roll(11, (t) => check(t, "climb"));
      const up = await app.js<number>(`__bh.game.status().altKm`);
      await app.stepDone(`décollé à ${liftOff!.off.toFixed(1)} m de l'axe, train rentré, ${up.toFixed(0)} km`);

      await app.step("2 · l'orbite");
      // (a cut in time: in orbit over the Pacific, the Sun some 15° up — the curve of the Earth, the cloud shadows long)
      await app.js(
        `(() => { __bh.camera.pilot && (__bh.camera.pilot.throttle = 0); __bh.game.orbitOver("earth", 15, -105, { altKm: 400, inc: 51.6 });
        __bh.settings.shipMount = "cockpit"; __bh.freeze(true); __bh.refresh(); __bh.camera.viewReset(); return 1; })()`,
      );
      // (the game's own cameras about it, as at the Moon: the director's computed eyes at 7.7 km/s saw it some 300 m off for 48 m
      // asked — run 7, 4 Dec 2026, cause not found —, and none led a frame lost it — run 8)
      await D.program([
        // (its own mounts, fixed to it: « around » set at the Moon in run 8 stood some 300 m off for 40 m asked)
        { kind: "own", mount: "quarter", hold: 3, label: "its hull's quarter, the Earth's curve beyond" },
        { kind: "own", mount: "chase", hold: 3, label: "behind it: the Earth below" },
        { kind: "own", mount: "wing", hold: 3, label: "its wingtip: the clouds passing" },
        { kind: "own", mount: "rear", hold: 3, label: "from its nose, looking back along it" },
      ]);
      await D.roll(12, (t) => check(t, "orbit"));
      await app.stepDone("12 s en orbite");

      await app.step("3 · la Lune");
      // (the craft's own voyage played unfilmed — a cut in time, as the climb —, a 30th of a second a step, capped at three times its
      // playback: filmed from its chase, run 7 (4 Dec 2026), the Ranger swung about the frame and left it — the voyage turns the view
      // onto the Moon by itself, the craft drawn in that view not keeping its place: Sam, « le ranger bouge frénétiquement n'importe
      // comment »; docs/PROBLEMES-A-REGLER.md VOYAGE-VAISSEAU-CHASE)
      const wall = 9;
      const voy = await app.js<{ why: string | null; steps: number; beta: number; arrived: boolean }>(`(() => {
      __bh.settings.voyageWall = ${wall}; if (__bh.camera.spectating) __bh.spectate(false); __bh.settings.shipMount = "chase"; __bh.refresh();
      const why = __bh.goTo("moon"); let beta = 0, i = 0;
      for (; i < 30 * ${wall * 3} && __bh.voyage(); i++) { beta = Math.max(beta, __bh.voyage().beta); __bh.step(1 / 30); }
      __bh.freeze(true); return { why: why ?? null, steps: i, beta, arrived: !__bh.voyage() }; })()`);
      console.log(
        `  voyage: goTo ${voy.why ?? "ok"}, ${(voy.steps / 30).toFixed(1)} s played unfilmed, β peak ${voy.beta.toFixed(3)}${voy.arrived ? "" : " — NOT ARRIVED (cap)"}`,
      );
      expect(voy.why).toBeNull();
      expect(voy.steps).toBeGreaterThan(30);
      expect(voy.arrived).toBe(true);
      const n = voy.steps;
      const beta = voy.beta;
      // (25 km over its terminator, the Sun low across the craters)
      const sun = await app.js<[number, number]>(`__bh.sys.subsolar("moon")`);
      await app.js(
        `(() => { __bh.game.orbitOver("moon", ${sun[0]}, ${((sun[1] - 78 + 540) % 360) - 180}, { altKm: 25 }); __bh.settings.shipMount = "chase";
        __bh.freeze(true); __bh.refresh(); __bh.camera.viewReset(); return 1; })()`,
      );
      // (the game's own cameras about it: the director's computed eyes stand on the Earth's ellipsoid — run 7's orbits and track here
      // showed the cockpit, 4 Dec 2026)
      await D.program([
        { kind: "own", mount: "chase", hold: 3, label: "25 km over the Moon's terminator" },
        { kind: "own", mount: "quarter", hold: 2.5, label: "its hull's quarter: the craters" },
        { kind: "own", mount: "wing", hold: 3, label: "its wingtip: the long shadows" },
        { kind: "own", mount: "rear", hold: 2.5, label: "from its nose, looking back: the terminator" },
      ]);
      await D.roll(11, (t) => check(t, "Moon"));
      await app.stepDone(`voyage ${(n / 30).toFixed(1)} s unfilmed, β ${beta.toFixed(2)}`);

      await app.step("4 · Edwards");
      // (a cut in time: Edwards at its golden hour, the entry autopilot's glide from 80 km out played unfilmed down to 1.4 km over the sea
      // — some 700 m over the field)
      await app.js(`(() => { __bh.game.setDate("2026-07-11T02:25:00Z"); __bh.freeze(true); return 1; })()`);
      await app.waitProgress(`__bh.relief("earth", 34.905, -117.884) > 100`, "Edwards's relief");
      const glide = await app.js<{ altKm: number; landed: boolean; fail: string | null }>(`(() => {
      __bh.freeze(true); __bh.settings.wind = 0; __bh.game.glideTo("Edwards"); __bh.settings.shipMount = "cockpit";
      const c = __bh.camera;
      for (let i = 0; i < 30 * 240 && !c.ourLanded && !c.airFlight.failure && __bh.game.status().altKm > 1.4; i++) __bh.step(1 / 30);
      return { altKm: __bh.game.status().altKm, landed: !!c.ourLanded, fail: c.airFlight.failure ?? null }; })()`);
      console.log(`  glide: ${JSON.stringify(glide)}`);
      expect(glide.fail).toBeNull();
      expect(glide.landed).toBe(false);
      await app.settled(60_000);
      await D.program([
        { kind: "chase", back: 42, up: 7, ahead: 300, fov: 52, lag: 0.3, shake: 0.15, hold: 3, label: "the final, chased" },
        { kind: "track", side: -35, up: 3, along: [-40, 0], frame: 0.4, hold: 3, label: "beside it: the lakebed's runway" },
        { kind: "chase", back: 34, up: -6, ahead: 300, fov: 54, lag: 0.3, shake: 0.15, hold: 2.5, label: "from under: the gear down" },
        { kind: "orbit", yaw: [30, 10], pitch: [4, 2], dist: [45, 35], fov: 50, hold: 3, label: "behind it: the threshold coming" },
        { kind: "track", side: 40, up: -4, along: [10, -25], frame: 0.4, hold: 3, label: "its right: the lakebed below" },
        { kind: "orbit", yaw: [140, 200], pitch: [12, 6], dist: [50, 40], fov: 50, hold: 3, label: "ahead of it: coming at us" },
        { kind: "chase", back: 45, up: 10, side: 12, ahead: 300, fov: 50, lag: 0.3, shake: 0.12, hold: 3, label: "behind it: the field" },
        { kind: "track", side: -30, up: 2, along: [-15, 15], frame: 0.42, hold: 3, label: "its left: the gear out" },
        { kind: "orbit", yaw: [300, 250], pitch: [-6, 2], dist: [40, 34], fov: 50, hold: 2.5, label: "about it: the threshold" },
        // (the camera on the ground where it will be 12 s on — the touch some 26 s into the act, run 7: a 4 s lead saw it pass at 87 s
        // and fly away 20 s, a speck)
        {
          kind: "flyby",
          lead: 12,
          side: -110,
          up: 2,
          ground: true,
          frame: 0.4,
          shake: 0.05,
          hold: 99,
          label: "beside the runway: the touch, the rollout",
        },
      ]);
      let touchAt = -1;
      let film = 0;
      for (let k = 0; k < 70 * D.fps; k++) {
        await D.roll(1 / D.fps, async (t) => {
          film = t;
          if (touchAt < 0 && (await app.js<boolean>(`!!__bh.camera.ourLanded || !!__bh.camera.lastTouch`))) {
            touchAt = t;
            console.log(`  ● ${t.toFixed(2)} s · the touch`);
          }
          await check(t, "Edwards");
        });
        if (touchAt >= 0 && film - touchAt > 6) break;
      }
      // (down: the game's own status — « landed » while it rolls out —; `camera.ourLanded` only once stopped: run 7, 6 s after its
      // touch at 0.33 m/s, still rolling, was judged not down)
      const down = await app.js<{ landed: boolean; status: string; rolling: boolean; sink: number | null }>(
        `(() => { const s = __bh.game.status(); return { landed: s.status === "landed" || !!__bh.camera.ourLanded, status: String(s.status),
        rolling: !!__bh.camera.rolling, sink: __bh.camera.lastTouch?.sink ?? null }; })()`,
      );
      console.log(`  landed: ${JSON.stringify(down)}`);
      await app.stepDone(`posé à ${touchAt.toFixed(1)} s, ${Math.abs(down.sink ?? 0).toFixed(2)} m/s`);

      await app.step("le son et le bilan");
      const P = { frames: D.filmed };
      for (const f of [0.04, 0.12, 0.22, 0.35, 0.48, 0.6, 0.75, 0.9, 0.99]) {
        const k = Math.max(1, Math.min(P.frames, Math.round(f * P.frames)));
        writeFileSync(join(DIR, `frame-${f}.png`), readFileSync(join(DIR, "frames", `${String(k).padStart(5, "0")}.png`)));
      }
      const out = await D.stop();
      const cuts = JSON.parse(readFileSync(join(DIR, "cuts.json"), "utf8"));
      console.log(`  cuts.json: frames ${cuts.frames}, a frame ${JSON.stringify(cuts.renderMs)} ms, sound ${JSON.stringify(cuts.audio)}`);
      expect(cuts.render.drift).toEqual([]);
      const kernels = promoKernels(cuts); // every kernel compiled, the frames held for them, the data given up on (Sam, 3 Dec 2026)
      console.log(kernels.line);
      expect(kernels.failed).toEqual([]);
      expect(cuts.audio?.frames).toBe(cuts.frames);
      expect(checks.every((c) => !c.lost)).toBe(true);
      expect(touchAt).toBeGreaterThan(0);
      expect(down.landed).toBe(true);
      expect(Math.abs(down.sink ?? 99)).toBeLessThan(3);
      expect(out).toBeTruthy();
      await app.stepDone(`${out} · ${(cuts.frames / cuts.fps).toFixed(1)} s`);
    },
    LIMIT,
  );
});
