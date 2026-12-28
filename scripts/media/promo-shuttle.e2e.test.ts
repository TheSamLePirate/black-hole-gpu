import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { App, E2E, stopServer } from "../../tests/e2e/lib/app";
import { Director, type Shot } from "../../tests/e2e/lib/director";
import { launchSite } from "../../src/launch/sites";
import { promoDir, promoKernels, promoLabel, promoRender, promoTimeout } from "../../tests/e2e/lib/promo-settings";

// « ATLANTIS » (docs/PLAN-VIDEOS-PROMO.md, « Le film de la navette » — Sam, 27 Dec 2026: « un film promo parfait, documentaire, sur la
// navette spatiale, les lancements, les missions ») — class: tool-media. Its six chapters, each filmed on its own (a folder each, its
// film.mp4 and its cuts.json) and cut together by this-is-earth-montage.ts --film atlantis: the pad at dawn and the launch, the climb to the
// orbit, Hubble and the arm, the station, the entry, the night landing at Kennedy. The game's own cameras (src/launch/cameras.ts,
// src/shuttle/rdv-cameras.ts, the crew's seats, the outside view), its autopilots flying at real time; between two shots the flight is
// played unfilmed. PROMO_SHUTTLE=pas,montee,hubble,iss,rentree,piste — some of them only; PROMO_SHOTS=pas-8 — of these, some shots alone.
//
//   PROMO_SHUTTLE=pas bun run e2e scripts/media/promo-shuttle          a test's film (720p, scale 0.5)
//   PROMO_HDR=1 PROMO_RES=1080 PROMO_SCALE=1 …                         the real one (kerr-mini)
// Done when: each shot on its moment (the flight's own state read at each cut), no setting drifted, no craft lost, no page error.
// Duration: ~14 min (median of 1 run that passed, Oct.–Dec. 2026).

const R = promoRender();
const LIMIT = promoTimeout(7_200_000);
const CHAPTERS = ["pas", "montee", "hubble", "iss", "rentree", "piste"] as const;
type Chapter = (typeof CHAPTERS)[number] | "reperage";
const asked = (process.env.PROMO_SHUTTLE?.split(",") ?? [...CHAPTERS]) as Chapter[];
for (const k of asked)
  if (k !== "reperage" && !CHAPTERS.includes(k)) throw new Error(`PROMO_SHUTTLE: « ${k} » is not one of ${CHAPTERS.join(", ")}`);

const PAD = "Kennedy: the Space Shuttle on launch pad 39A";
const ORBIT = "Earth: the Space Shuttle, 340 km up";

const HUBBLE = "Earth: the Space Shuttle and Hubble";
const STATION = "Earth: the Space Shuttle docking to the ISS";

/** one of the launch's cameras, or the station's, held for the shot; the crew's own seats */
const launchCam = (hold: number, label: string): Shot => ({
  kind: "free",
  js: `__bh.settings.shipMount = "director"; __bh.settings.cineShot = "auto"; __bh.refresh()`,
  hold,
  label,
});
const rdvCam = (id: string, hold: number, label: string): Shot => ({
  kind: "free",
  js: `__bh.settings.shipMount = "director"; __bh.settings.cineShot = "auto"; __bh.refresh(); __bh.rdvCam(${JSON.stringify(id)})`,
  hold,
  label,
});
const mount = (id: string, hold: number, label: string): Shot => ({
  kind: "free",
  js: `__bh.settings.shipMount = ${JSON.stringify(id)}; __bh.refresh()`,
  hold,
  label,
});
const around = (yaw: [number, number], pitch: [number, number], dist: [number, number], hold: number, label: string): Shot => ({
  ...{ kind: "own", mount: "around", yaw, pitch, dist, hold, label },
});
const seat = (yaw: [number, number], pitch: [number, number], fov: [number, number], hold: number, label: string): Shot => ({
  ...{ kind: "cockpit", yaw, pitch, fov, hold, label },
});
/** pad 39A's middle, its deck's height over the sea [m] (src/launch/sites.ts, layout.ts) */
const LC39A = launchSite("lc39a")!;
const AT = { lat: LC39A.lat, lon: LC39A.lon, h: LC39A.deck };
/** a free camera about the pad: each key's eye, what it looks at (east, north, up from the pad's middle [m]), its field [°] */
type Key = [eye: [number, number, number], look: [number, number, number], fov: number];
const about = (hold: number, label: string, ...keys: Key[]): Shot => {
  const at = ([e, n, h]: [number, number, number]) => ({
    ...{ lat: AT.lat + n / 111_132, lon: AT.lon + e / (111_320 * Math.cos((AT.lat * Math.PI) / 180)), h: AT.h + h },
  });
  return {
    kind: "path",
    hold,
    label,
    keys: keys.map(([eye, look, fov], i) => ({ u: i / (keys.length - 1), at: at(eye), look: at(look), fov })),
  };
};
const length = (shots: Shot[]) => shots.reduce((s, x) => s + x.hold, 0);

describe.skipIf(!E2E)("Atlantis, the documentary", () => {
  let app: App;
  let errors = 0;
  beforeAll(async () => {
    app = await App.boot({ width: R.width, height: R.height, hash: "scene=game:artemis", lang: "fr", tiles: true });
    await app.waitFor("__bh.camera.piloting", 60_000);
    app.steps(asked.map((k) => `chapitre « ${k} »`));
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  /** a scene of the game, its craft's meshes there, its data come, the time held */
  const scene = async (name: string, date: string | null, meshes: string[], js = "") => {
    await app.js(`(() => { __bh.freeze(false); ${date ? `__bh.setDate(${Date.parse(date)});` : ""}
      Object.assign(__bh.settings, { damage: false, weather: "fair", sound: true, dof: false, traffic: false });
      __bh.game.preset(${JSON.stringify(name)}); ${date ? `__bh.game.setDate(${JSON.stringify(date)});` : ""} ${js}; return 1; })()`);
    for (const m of meshes) await app.waitFor(`!!__bh.renderer.ship.meshes[${JSON.stringify(m)}]`, 60_000);
    await app.waitFor("__bh.camera.piloting", 60_000);
    await app.settled(120_000);
    await app.js(`(() => { __bh.freeze(true); __bh.camera.setWarpAuthority?.(false); return 1; })()`);
  };
  /** the flight played unfilmed until `cond` (the page's, `c` its camera), `most` seconds of it at the most */
  const until = async (cond: string, most: number) => {
    for (let left = Math.round(most * 30); left > 0; left -= 600) {
      const done = await app.js<boolean>(`(async () => { const c = __bh.camera; const done = () => !!(${cond}) || !!c.airFlight.failure;
        for (let i = 0; i < ${Math.min(left, 600)} && !done(); i++) { __bh.step(1 / 30); if (i % 60 === 59) await new Promise((r) => requestAnimationFrame(r)); }
        return done(); })()`);
      if (done) break;
    }
    expect(await app.js<string | null>(`__bh.camera.airFlight.failure ?? null`)).toBeNull();
    expect((await app.js<boolean>(`((c) => !!(${cond}))(__bh.camera)`)) ? "" : cond).toBe("");
  };
  const only = process.env.PROMO_SHOTS?.split(",") ?? null;
  /** a chapter's film: its acts, each a moment waited for unfilmed then its shots */
  interface Act {
    to?: [cond: string, most: number];
    js?: string;
    /** the exposure over the light meter's [EV]: a white orbiter in a black field (0) */
    ev?: number;
    /** the exposure locked where its first frame finds it: lights passing under the eye, a white body turning in the Sun */
    steady?: boolean;
    shots: Shot[];
    /** (in this order: `to` waited for, `js` run, `seen` asked, the shots) what must hold as the act begins, on its film's first frame */
    seen?: string;
  }
  const film = async (id: Chapter, acts: Act[]) => {
    const DIR = promoDir(`atlantis-${id}`);
    mkdirSync(DIR, { recursive: true });
    const D = new Director(app, { filmDir: DIR, log: (t) => console.log(`  ${t}`) });
    // (the montage's own form: a shot's name, its first, middle and last frame, from 1)
    const marks: { name: string; frames: [number, number, number]; label: string; state: unknown }[] = [];
    let frame = 0,
      skipped = 0,
      begun = false;
    for (const a of acts) {
      if (a.to) await until(...a.to);
      // (PROMO_SHOTS=pas-8: some of the chapter's shots alone, under their own names; the others' time played unfilmed)
      if (only && a.shots.length && !a.shots.some((_, i) => only.includes(`${id}-${marks.length + skipped + i + 1}`))) {
        if (a.js) await app.js(`(() => { const c = __bh.camera; ${a.js}; return 1; })()`);
        await app.js(
          `(async () => { for (let i = 0; i < ${Math.round(length(a.shots) * 30)}; i++) { __bh.step(1 / 30); if (i % 60 === 59) await new Promise((r) => requestAnimationFrame(r)); } return 1; })()`,
        );
        skipped += a.shots.length;
        continue;
      }
      await app.js(`(__bh.settings.exposure = ${a.ev ?? 0}, 1)`);
      if (a.js) await app.js(`(() => { const c = __bh.camera; ${a.js}; return 1; })()`);
      if (!begun) await D.recordPromo({ ...R });
      begun = true;
      if (a.seen) expect((await app.js<boolean>(`((c) => !!(${a.seen}))(__bh.camera)`)) ? "" : a.seen).toBe("");
      if (!a.shots.length) continue;
      const state = await app.js(`(() => { const c = __bh.camera, A = c.ascentNow?.(); return { date: __bh.game.date?.() ?? null,
        pad: __bh.game.pad().said || null, T: A?.t ?? null, h: A?.height ?? null, dock: c.dockAuto?.phase ?? null, entry: c.entryRun?.phase ?? null }; })()`);
      for (const s of a.shots) {
        const n = Math.round(s.hold * D.fps);
        marks.push({
          name: `${id}-${marks.length + skipped + 1}`,
          frames: [frame + 1, frame + 1 + (n >> 1), frame + n],
          label: s.label,
          state,
        });
        frame += n;
      }
      await D.program(a.shots);
      D.steady = !!a.steady;
      await D.roll(length(a.shots));
    }
    const out = await D.stop();
    const cuts = JSON.parse(readFileSync(join(DIR, "cuts.json"), "utf8"));
    writeFileSync(join(DIR, "shots.json"), `${JSON.stringify({ shots: marks }, null, 1)}\n`);
    expect(cuts.render.drift).toEqual([]);
    const kernels = promoKernels(cuts);
    console.log(kernels.line);
    expect(kernels.failed).toEqual([]);
    expect(app.cdp.errors.slice(errors)).toEqual([]);
    errors = app.cdp.errors.length;
    expect(out).toBeTruthy();
    return `${(cuts.frames / cuts.fps).toFixed(0)} s, ${promoLabel(R)}`;
  };
  const chapter = (id: Chapter, run: () => Promise<string>) =>
    test.skipIf(!asked.includes(id))(
      `chapter « ${id} »`,
      async () => {
        await app.step(`chapitre « ${id} »`);
        await app.stepDone(await run());
      },
      LIMIT,
    );

  const count = (t: number) => `(__bh.game.pad().t ?? 1e9) >= ${t}`;
  const T = (t: number) => `(c.ascentNow()?.t ?? -1) >= ${t}`;

  chapter("pas", async () => {
    // (the Sun up over the Atlantic some minutes after the frame opens: 8 July 2011, 10:31 UTC at Kennedy)
    // (the launch itself filmed apart, seven minutes on: at the first ray up there the stack is a flat red, minutes later gold)
    const launch = only?.every((n) => /^pas-[5-8]$/.test(n));
    await scene(PAD, launch ? "2011-07-08T10:29:00Z" : "2011-07-08T10:22:00Z", ["shuttle-tank", "shuttle-srb", "lc39-base"]);
    return film("pas", [
      {
        shots: [
          about(8, "the pad before the Sun, from the crawler's ramp", [[-96, -436, 3], [0, 0, 34], 23], [[34, -418, 9], [2, 0, 36], 19]),
          about(8, "up along the stack, the dawn behind", [[60, -95, 8], [0, 2, 26], 50], [[84, -70, 60], [0, 2, 48], 42]),
          about(6, "the crew's arm, the hatch", [[15, -36, 50], [-3, -2, 42], 42], [[22, -28, 46], [-3, -2, 43], 34]),
        ],
      },
      {
        js: `__bh.game.pad("start", { from: 60 })`,
        shots: [seat([-24, 6], [-14, -4], [62, 52], 7, "the commander's seat, the displays alive")],
      },
      {
        to: [count(-12), 90],
        shots: [launchCam(12.4, "the water, the sparks, the three engines, the lean")],
      },
      { shots: [launchCam(18.5, "the lift-off, the tower cleared, the roll")], seen: `!!c.ascentNow()` },
      // (the beach's camera comes on at T + 28 s — launch/cameras.ts LAUNCH_CUTS)
      { to: [T(28.1), 30], shots: [launchCam(6, "from the beach, the sound late")] },
      // (its lit side in the first Sun: burnt white at the meter's own, the tank's nose a flat red; -0.8 to -2.9 tried, 27 Dec 2026)
      { to: [T(43), 30], ev: -1.4, shots: [launchCam(7, "Mach 1, the ring of vapour")] },
    ]);
  });

  // the scouting of the pad's places (PROMO_SHUTTLE=reperage PROMO_SCOUT='[[eye,look,fov],…]'): one frame each, in the dawn's light
  chapter("reperage", async () => {
    await scene(PAD, "2011-07-08T10:22:00Z", ["shuttle-tank", "shuttle-srb", "lc39-base"]);
    const places = JSON.parse(process.env.PROMO_SCOUT ?? "[]") as Key[];
    return film("reperage", [{ shots: places.map((k) => about(1 / 24, JSON.stringify(k), k, k)) }]);
  });

  chapter("montee", async () => {
    await scene(PAD, "2011-07-08T15:29:00Z", ["shuttle-tank", "shuttle-srb", "lc39-base"], `__bh.game.pad("start", { from: 31 })`);
    return film("montee", [
      { to: [T(117), 200], shots: [launchCam(8, "two minutes: the boosters pushed aside")], seen: `c.ascentNow().stage === "boosters"` },
      // (the launch's director keeps this camera from T + 286 to T + 302 s — launch/cameras.ts CLIMBING —: no cut within the shot)
      { to: [T(290), 220], ev: 0.5, shots: [launchCam(7, "the bent horizon, the clear flame")] },
      { to: [`c.ascentNow()?.stage === "coast"`, 300], ev: 0.9, shots: [launchCam(6, "the cut-off")] },
      {
        to: [`!c.ascentNow() || c.loose?.some?.((x) => x.id === "tank")`, 120],
        ev: 1.1,
        shots: [around([150, 120], [-12, -4], [46, 66], 8, "the tank let go, falling behind")],
      },
    ]);
  });

  chapter("hubble", async () => {
    await scene(HUBBLE, null, ["shuttle", "hubble"]);
    return film("hubble", [
      { ev: 1.2, shots: [around([146, 118], [4, -2], [104, 88], 7, "Hubble in the Sun, over the open bay")] },
      {
        js: `__bh.game.arm("approach")`,
        ev: 1.2,
        shots: [around([-128, -146], [26, 18], [46, 40], 6, "the arm unfolded, Hubble coming")],
      },
      { to: [`c.arm.kept`, 400], js: `__bh.game.arm("grapple")`, shots: [] },
      {
        to: [`c.arm.state.task?.leg === 2`, 200],
        ev: 0.4,
        steady: true,
        shots: [mount("armEnd", 7, "the hand's camera: the pin and its target")],
      },
      { to: [`c.arm.state.load === "arm" && !c.arm.state.task`, 200], js: `__bh.game.arm("berth")`, shots: [] },
      {
        ev: 1.2,
        shots: [
          around([-145, -110], [22, 30], [44, 36], 9, "eleven tonnes moved to the bay"),
          {
            kind: "free",
            js: `__bh.settings.shipMount = "cabin"; __bh.refresh(); __bh.settings.shipLookYaw = 180; __bh.settings.shipLookPitch = 27; __bh.refresh()`,
            hold: 6,
            label: "from the aft station, through the windows",
          },
        ],
      },
      {
        to: [`c.arm.state.latch === 1 && !c.arm.state.task`, 900],
        ev: 1.2,
        shots: [around([110, 160], [8, 30], [38, 50], 7, "berthed, the Earth under it")],
      },
    ]);
  });

  chapter("iss", async () => {
    await scene(STATION, null, ["shuttle"]);
    await app.js(`(() => { const c = __bh.camera; __bh.game.target("iss"); c.pilot.setAuto("dock"); return 1; })()`);
    return film("iss", [
      // (under the station, the Sun up: its first half hour is the orbit's night)
      {
        to: [`c.dockAuto?.rdv?.phase === "flip"`, 900],
        ev: 1.6,
        shots: [rdvCam("beside", 8, "beside it as it turns over, the Earth's edge behind")],
      },
      {
        // (its belly to the station, in the Sun: at 0.9 it still showed its open bay, dark — the caption says its shield; 28 Dec 2026)
        to: [`c.dockAuto?.rdv?.phase === "flip" && c.dockAuto.rdv.turned > 2.6`, 900],
        // (the sunlit clouds fill the frame behind it; its tiles black, not grey)
        ev: 0,
        shots: [rdvCam("window", 10, "the flip: its tiles shown to the station")],
      },
      {
        to: [`c.dockAuto?.rdv?.phase === "round" && c.dockInfo.along > 90`, 900],
        shots: [rdvCam("truss", 7, "from the truss, on its axis")],
      },
      { to: [`c.dockInfo?.range < 25`, 900], shots: [rdvCam("bay", 6, "from the payload bay, the port ahead")] },
      { to: [`c.dockInfo?.range < 1.2`, 900], shots: [rdvCam("port", 7, "the last metre: three centimetres a second")] },
      { to: [`!!c.docked`, 300], ev: 1, shots: [around([140, 100], [10, 24], [90, 170], 9, "docked, drawing back")] },
    ]);
  });

  chapter("rentree", async () => {
    await scene(ORBIT, "2011-07-21T04:30:00Z", ["shuttle"]);
    // (a place of the orbit whose first pass within reach brings it to Kennedy before the dawn: the wait and the burn by the autopilot's own warp)
    let hour = 0,
      raan = 0;
    // (the plane turned a degree lands it four minutes earlier: turned to Atlantis's own hour, 09:57 UTC)
    for (const nu of [90, 90, 90, 45, 0, 135, 135, 180]) {
      await app.js(`(() => { const c = __bh.camera; __bh.freeze(false); c.shuttleBay = false; __bh.settings.wind = 0;
        __bh.game.setDate("2011-07-21T04:00:00Z"); __bh.game.glideTo("Kennedy"); const site = c.entrySite; c.pilot.setAuto("none");
        __bh.game.orbit("earth", { altKm: 340, inc: 51.6, raan: ${raan}, nu: ${nu} }); c.entrySite = site; c.setWarpAuthority?.(true); c.pilot.setAuto("entry"); return 1; })()`);
      await app.waitFor(`__bh.camera.entryRun?.phase === "wait"`, 30_000);
      hour = await app.js<number>(`4 + (__bh.camera.entryRun.tBurn - __bh.camera.nowTime() * 492.5490947) / 3600 + 0.95`);
      console.log(`  orbit at ${nu}°, its node at ${raan.toFixed(1)}°: lands at ${hour.toFixed(2)} h UTC`);
      if (Math.abs(hour - 9.95) < 0.15) break;
      raan -= (hour - 9.95) * 15;
    }
    expect(Math.abs(hour - 9.95)).toBeLessThan(0.3);
    await app.js(`(__bh.freeze(true), 1)`);
    const real = `c.setWarpAuthority?.(false); __bh.game.warp(1)`;
    const mach = (m: number) =>
      `c.entryRun?.phase === "entry" && (c.airFlight.last?.out.mach ?? 99) < ${m} && (c.airFlight.last?.h ?? 1e9) < 82e3`;
    return film("rentree", [
      {
        to: [mach(24.6), 40_000],
        // (the deck's lamps low, as for a night entry: the eyes on the glow outside)
        js: `${real}; const P = __bh.shuttleDeck.props, L = "fdm/jsbsim/systems/light/"; for (const k of Object.keys(P)) if (k.startsWith(L) && /cabinlight\\d+r?-intensity/.test(k)) P[k] = 0.12 * Number(P[k])`,
        ev: 2.6,
        shots: [seat([20, 2], [8, 5], [66, 54], 8, "the plasma at the windows")],
      },
      { to: [mach(20), 900], js: real, ev: 1.3, shots: [around([24, 56], [6, 12], [66, 48], 8, "the glow over the night side")] },
      {
        to: [mach(3), 2500],
        js: real,
        // (from the dawn's side, lit by it, Florida under: from the other the horizon burnt white and the orbiter was black)
        ev: -0.4,
        steady: true,
        shots: [around([222, 182], [8, 8], [52, 42], 6, "a glider, one approach")],
      },
    ]);
  });

  chapter("piste", async () => {
    // (wheels stopped at 09:57 UTC on 21 July 2011, before the dawn)
    await scene(ORBIT, "2011-07-21T09:40:00Z", ["shuttle"], `__bh.game.glideTo("Kennedy")`);
    return film("piste", [
      {
        to: [`c.entryRun?.app?.final && c.entryRun.app.agl < 1500`, 600],
        shots: [seat([0, 0], [-7, -5], [56, 48], 8, "the final: the runway's lights in the glass")],
      },
      {
        to: [`c.entryRun?.app?.agl < 15`, 90],
        ev: 1.4,
        steady: true,
        shots: [around([26, 48], [5, 6], [62, 54], 6, "the flare in the xenon lights, the touch")],
      },
      { to: [`/reefed|full/.test(c.shuttle.chute)`, 40], ev: 1.9, shots: [around([30, 52], [6, 9], [96, 116], 8, "the chute")] },
      { to: [`c.ourLanded`, 120], ev: 0.8, shots: [around([200, 160], [3, 5], [60, 44], 6, "wheels stopped")] },
      {
        js: `const P = __bh.shuttleDeck.props, L = "fdm/jsbsim/systems/light/"; window.__lamps = Object.keys(P).filter((k) => k.startsWith(L) && /cabinlight\\d+r?-intensity|cabinlight[12]-mode/.test(k)); window.__t0 = 0`,
        shots: [
          {
            kind: "free",
            js: `__bh.settings.shipMount = "cockpit"; __bh.refresh()`,
            every: `const K = window.__lamps; for (let i = 0; i < K.length; i++) if (u > 0.15 + 0.6 * i / K.length) __bh.shuttleDeck.props[K[i]] = 0`,
            hold: 8,
            label: "the deck put out, lamp after lamp",
          },
        ],
      },
    ]);
  });
});
