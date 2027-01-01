import { afterAll, expect, test } from "bun:test";
import {
  CAMPAIGN,
  chapterOpen,
  checkSpaceMission,
  doneText,
  objText,
  SPACE_MISSIONS,
  type SpaceMission,
  spaceMissionFromHash,
  spaceMissionToHash,
} from "../src/game/spacemissions";
import { FRENCH } from "../src/i18n";

// PLAN-VAISSEAUX X11: the spacecraft's missions — the library and the Interstellar campaign (each chapter opened by
// the one before), their texts in French; in flight, the Moon landing's objectives in their order, a failure injected
// at its time, the campaign's progress kept, a budget over → failed.

// (Bun's test runner has no localStorage: a small in-memory stand-in)
const originalStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
afterAll(() => {
  if (originalStorage) Object.defineProperty(globalThis, "localStorage", originalStorage);
  else Reflect.deleteProperty(globalThis, "localStorage");
});
const mem = new Map<string, string>();
globalThis.localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, String(v)),
  removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(),
} as unknown as Storage;

test("nine library missions, seven chapters in their order, each opened by the one before; every text in French", () => {
  expect(SPACE_MISSIONS.length).toBe(17);
  expect(new Set(SPACE_MISSIONS.map((m) => m.id)).size).toBe(17);
  expect(CAMPAIGN.map((m) => m.chapter)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  expect(chapterOpen(CAMPAIGN[0]!, 0)).toBe(true);
  expect(chapterOpen(CAMPAIGN[1]!, 0)).toBe(false);
  expect(chapterOpen(CAMPAIGN[1]!, 1)).toBe(true);
  expect(chapterOpen(CAMPAIGN[6]!, 5)).toBe(false);
  expect(chapterOpen(SPACE_MISSIONS.find((m) => m.id === "iss")!, 0)).toBe(true);
  for (const M of SPACE_MISSIONS) {
    expect(M.objectives.length).toBeGreaterThan(0);
    for (const s of [M.title, M.brief, ...M.objectives.map((o) => o.text!)]) expect([s, FRENCH.has(s)]).toEqual([s, true]);
  }
});

test("a mission made: its link read back (never a chapter), what is wrong in one refused; its objectives' words made", () => {
  const M: SpaceMission = {
    id: "m-test",
    chapter: 3,
    title: "Up and over",
    brief: "",
    start: { vessel: "lander", orbit: { body: "moon", altKm: 50 } },
    objectives: [{ done: { altBelow: 5 } }, { done: { soi: "moon" } }, { done: { landed: true } }],
    budget: { dv: 900, timeS: 1200 },
    says: [{ at: 30, text: "Thirty seconds" }],
  };
  const hash = spaceMissionToHash(M);
  expect(hash).toMatch(/^#smission=[\w-]+$/);
  const back = spaceMissionFromHash(`#scene=x&${hash.slice(1)}`)!;
  expect(back.id).toBe("link-m-test");
  expect(back.chapter).toBeUndefined();
  expect(back.objectives).toEqual(M.objectives);
  expect(back.says).toEqual(M.says);
  expect(spaceMissionFromHash("#scene=x")).toBeNull();
  expect(checkSpaceMission({ ...M, objectives: [{ done: { warp: 1 } }] }).errors).toEqual(["objectives[0]"]);
  expect(checkSpaceMission({ ...M, start: { vessel: "f35" } }).errors).toEqual(["start.vessel"]);
  expect(checkSpaceMission({ ...M, also: ["ranger"] }).errors).toEqual([]);
  expect(checkSpaceMission({ ...M, also: ["f35"] }).errors).toEqual(["also"]);
  expect(checkSpaceMission({ ...M, also: 3 }).errors).toEqual(["also"]);
  expect(checkSpaceMission({ ...M, budget: { dv: -1 } }).errors).toEqual(["budget"]);
  expect(doneText({ altBelow: 5 })).toBe("Below 5 km");
  expect(doneText({ soi: "moon" })).toBe("In the sphere of the Moon");
  expect(doneText({ kerrBelow: 8 })).toBe("Inside 8 M of Gargantua");
  expect(objText({ text: "Docked", done: { docked: true } })).toBe("Docked");
});

test("in flight: the Moon landing — below 10 km, then landed by the autopilot; its debrief, a library mission keeps no chapter", async () => {
  const { rangerStatus } = await import("../src/game/status");
  const { overPlace, resetFlights, TRANQUILITY } = await import("./helpers/flight");
  const { campaignDone } = await import("../src/controller/spacemission");
  try {
    const { c, fly } = overPlace("moon", TRANQUILITY.lat, TRANQUILITY.lon, 3, true, "lander");
    const reports: { kind: string; score: number; lines: { label: string; value: string }[] }[] = [];
    c.onFlightReport = (r) => r && reports.push(r);
    c.spaceMissionBegin("moon-landing");
    c.pilot.setAuto("land");
    let k = 0;
    fly(600, () => {
      if (k++ % 3 === 0) c.spaceMissionFrame(0.1, rangerStatus(c.s, c, c.flightInfo(), c.time));
      return c.spaceMission === null;
    });
    const r = reports.find((x) => x.kind === "mission");
    console.log(`  ${JSON.stringify(r?.lines)}`);
    expect(r).toBeTruthy();
    expect(r!.score).toBe(20);
    expect(r!.lines[0]!.value).toStartWith("✓");
    expect(r!.lines[1]!.label).toBe("Landed on the Moon");
    expect(r!.lines[1]!.value).toStartWith("✓");
    expect(campaignDone()).toBe(0);
  } finally {
    resetFlights();
  }
}, 300_000);

test("a chapter flown whole opens the next; a failure injected at its time; a Δv budget over fails the rest", async () => {
  const { rangerStatus } = await import("../src/game/status");
  const { overPlace, resetFlights, TRANQUILITY } = await import("./helpers/flight");
  const { campaignDone } = await import("../src/controller/spacemission");
  try {
    const { c, fly } = overPlace("moon", TRANQUILITY.lat, TRANQUILITY.lon, 3, true, "lander");
    const reports: { kind: string; score: number; lines: { label: string; value: string }[] }[] = [];
    c.onFlightReport = (r) => r && reports.push(r);
    const st = () => rangerStatus(c.s, c, c.flightInfo(), c.time);
    const said: string[] = [];
    c.onLessonSay = (w) => said.push(w);
    // (chapter 1, its objective one that holds here: flown whole, chapter 2 opened; a failure at 0.5 s)
    c.spaceMission = {
      M: {
        ...CAMPAIGN[0]!,
        objectives: [{ text: "Below 10 km (the descent orbit)", done: { altBelow: 10 } }],
        failures: [{ at: 0.5, kind: "bus" }],
        says: [{ at: 0.3, text: "Hello" }],
      },
      i: 0,
      t: 0,
      spent0: c.spent,
      held: 0,
      injected: 0,
      said: 0,
      results: [],
    };
    fly(5, () => {
      c.spaceMissionFrame(0.1, st());
      return c.spaceMission === null;
    });
    expect(c.systemsInfo()!.failures.map((f) => f.kind)).toContain("bus");
    expect(said).toContain("Hello");
    expect(reports.at(-1)!.score).toBe(20);
    expect(reports.at(-1)!.lines.some((l) => l.label === "Next chapter" && l.value === "2 · The Endurance")).toBe(true);
    expect(campaignDone()).toBe(1);
    // (a Δv budget already spent: failed at once, its objectives marked missed)
    c.spaceMission = {
      M: { ...SPACE_MISSIONS.find((m) => m.id === "moon-landing")!, budget: { dv: 1 } },
      i: 0,
      t: 0,
      spent0: c.spent - 10 / 299_792_458,
      held: 0,
      injected: 0,
      said: 0,
      results: [],
    };
    c.spaceMissionFrame(0.1, st());
    expect(c.spaceMission).toBeNull();
    const f = reports.at(-1)!;
    expect(f.score).toBe(0);
    expect(f.lines.find((l) => l.label === "Ended")!.value).toBe("Δv budget spent");
    expect(campaignDone()).toBe(1);
  } finally {
    resetFlights();
  }
}, 120_000);

test("another craft taken: the mission stopped, said by its name, not failed — no report; one that asks for that craft goes on", async () => {
  const { campaignDone } = await import("../src/controller/spacemission");
  const { CameraController } = await import("../src/controls");
  const { fleet, fleetStart } = await import("../src/fleet");
  const { VESSELS } = await import("../src/vessels");
  const { defaultSettings, presets } = await import("../src/settings");
  const { setSceneTime } = await import("../src/wormhole");
  const { t, tf } = await import("../src/i18n");
  const { resetFlights } = await import("./helpers/flight");
  // (the Endurance and the Ranger, docked on our side, 150 m apart on Gargantua's: controller/fleet.ts, controller/holeendurance.ts)
  const activePose = fleet.activePose;
  for (const preset of ["Earth: the Endurance, 800 km up", "Gargantua: the Ranger by the Endurance"]) {
    try {
      resetFlights();
      const P = presets[preset]!;
      const from = (P.vessel ?? "ranger") as "endurance" | "ranger";
      const to = from === "endurance" ? "ranger" : "endurance";
      fleet.active = from;
      const s = { ...defaultSettings(), ...P, vessel: from, ship: true, animate: true };
      const c = new CameraController({} as HTMLCanvasElement, s, () => {}, true);
      c.time = P.time ?? 0;
      setSceneTime(c.time);
      c.setPilot(true);
      c.newFlight();
      c.sync();
      fleet.activePose = () => c.activePoseNow();
      const at = fleetStart(c.time, from);
      if (P.pose === "enduranceHole") c.placeByHoleEndurance(150, c.time);
      else c.flyFrom(at[from]);
      let reports = 0;
      const told: unknown[] = [];
      const said: string[] = [];
      c.onFlightReport = (r) => void (r && reports++);
      c.onMissionProgress = (p) => void told.push(p);
      c.onPilotMessage = (x) => void said.push(x);
      const M = { ...SPACE_MISSIONS.find((m) => m.id === "rescue")!, start: { vessel: from } } as SpaceMission;
      // (one that asks for it: on it goes)
      c.spaceMissionBegin({ ...M, also: [to] });
      expect([preset, c.switchVessel(to)]).toEqual([preset, null]);
      expect([fleet.active as string, !!c.spaceMission]).toEqual([to, true]);
      expect(c.switchVessel(from)).toBeNull();
      expect(!!c.spaceMission).toBe(true);
      // (ours: stopped; the campaign's progress kept)
      const done = campaignDone();
      c.spaceMissionBegin(M);
      said.length = told.length = 0;
      expect(c.switchVessel(to)).toBeNull();
      expect([preset, c.spaceMission, reports]).toEqual([preset, null, 0]);
      expect(said.at(-1)).toContain(
        tf("mission stopped: {0} — it is flown in the {1}; begin it again from Missions", t(M.title), VESSELS[from].name),
      );
      expect(campaignDone()).toBe(done);
      expect(told).toEqual([{ id: "rescue", i: 0, n: 1, ended: false, ok: false, left: true }]);
      // (nothing under way: nothing said of it)
      expect(c.switchVessel(from)).toBeNull();
      expect(said.at(-1)).not.toContain(t("The rescue"));
    } finally {
      fleet.activePose = activePose;
      resetFlights();
    }
  }
}, 120_000);

test("the slingshot: flown with either engine, cold — inside 8 M, thrown out past 40 M; at rest there, the crew's engine falls in", async () => {
  // (before 29 Dec 2026 the Endurance began at rest 40 M from the hole and its scene set the crew's 2 g engine: whatever was done it fell
  // in, chapter 7 shut for ever. It begins on its fall now)
  const { cameraFrame, setHolePose } = await import("../src/camera");
  const { CameraController } = await import("../src/controls");
  const { fleet } = await import("../src/fleet");
  const { rangerStatus } = await import("../src/game/status");
  const { GameTools } = await import("../src/game/tools");
  const { defaultSettings, presets } = await import("../src/settings");
  const { setSceneTime } = await import("../src/wormhole");
  const { M_SECONDS } = await import("../src/units");
  const { resetFlights } = await import("./helpers/flight");
  const M = SPACE_MISSIONS.find((x) => x.id === "c6-slingshot")!;
  const run = (engine: "crew" | "cinema", atRest: boolean) => {
    const P = presets[M.start.preset!]!;
    fleet.active = "endurance";
    const s = { ...defaultSettings(), ...P, engine, vessel: "endurance" as const, ship: true, animate: true, timeSpeed: atRest ? 2 : 6 };
    const c = new CameraController({} as HTMLCanvasElement, s, () => {}, true);
    c.time = P.time ?? 0;
    setSceneTime(c.time);
    c.setPilot(true);
    c.newFlight();
    c.sync();
    const no = () => {};
    const T = new GameTools({
      settings: s,
      camera: c,
      time: () => c.nowTime(),
      changed: no,
      refresh: no,
      toast: no,
    } as unknown as import("../src/game/tools").GameContext);
    if (atRest) {
      // (all its engine has, across the fall: the best it could do)
      setHolePose(s, [40, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, 0]);
      s.motion = "geodesic";
      c.sync();
      c.pilot.throttle = 1;
    } else T.flyby(M.start.flyby!.rM, M.start.flyby!.peM);
    let report: { score: number } | null = null;
    c.onFlightReport = (r) => void (report = r);
    c.spaceMissionBegin(M);
    let least = 99;
    for (let i = 0; i < 9000 && !report; i++) {
      const t = c.time;
      c.flyShip(1 / 30, null as never);
      if (Number.isFinite(c.shipTime)) c.time = c.shipTime;
      setSceneTime(c.time);
      const r = cameraFrame(s).r;
      least = Math.min(least, r);
      if (r < 1.5) break;
      c.spaceMissionFrame((c.time - t) * M_SECONDS, rangerStatus(s, c, c.flightInfo(), c.time));
    }
    return { least, score: (report as { score: number } | null)?.score ?? null };
  };
  try {
    for (const engine of ["crew", "cinema"] as const) {
      const r = run(engine, false);
      expect([engine, r.score]).toEqual([engine, 20]);
      expect(r.least).toBeGreaterThan(7.6);
      expect(r.least).toBeLessThan(8);
    }
    // the witness: the start as it was, its engine full
    const was = run("crew", true);
    expect(was.score).toBeNull();
    expect(was.least).toBeLessThan(1.5);
  } finally {
    resetFlights();
  }
}, 120_000);

test("the campaign's landings end, with either engine: the Moon and Mars touched, Edmunds' world counted as landed on", async () => {
  // (before 29 Dec 2026: the Cinema's engine held the craft 5 cm over the last 3 m of the Moon and Mars for ever — descent.ts AV_MAX,
  // follow —, and a craft down on Edmunds' world was never « landed » for its mission — its local frame holds it, not `ourLanded`)
  const { CameraController } = await import("../src/controls");
  const { fleet } = await import("../src/fleet");
  const { rangerStatus } = await import("../src/game/status");
  const { GameTools } = await import("../src/game/tools");
  const { defaultSettings, presets } = await import("../src/settings");
  const { setSceneTime } = await import("../src/wormhole");
  const { M_SECONDS } = await import("../src/units");
  const { overPlace, resetFlights, TRANQUILITY } = await import("./helpers/flight");
  const { fixOf } = await import("../src/controller/spacecourse");
  type C = InstanceType<typeof CameraController>;
  const landed: SpaceMission = {
    id: "m-down",
    title: "Down",
    brief: "",
    start: { vessel: "ranger" },
    objectives: [{ text: "Landed", done: { landed: true } }],
  };
  /** the landing autopilot flown until the mission ends (or so many seconds) */
  const land = (c: C, step: () => void, seconds: number) => {
    let score: number | null = null;
    c.onFlightReport = (r) => r?.kind === "mission" && void (score = r.score);
    c.spaceMissionBegin(landed);
    c.pilot.setAuto("land");
    for (let i = 0; i < seconds * 30 && score === null; i++) {
      step();
      if (i % 3 === 0) c.spaceMissionFrame(0.1, rangerStatus(c.s, c, c.flightInfo(), c.time));
    }
    return score as number | null;
  };
  try {
    for (const engine of ["crew", "cinema"] as const) {
      for (const [body, vessel] of [
        ["moon", "lander"],
        ["mars", "ranger"],
      ] as const) {
        const { c, fly, msgs } = overPlace(body, TRANQUILITY.lat, TRANQUILITY.lon, 1, true, vessel);
        c.s.engine = engine;
        expect([engine, body, land(c, () => void fly(1 / 30), 150)]).toEqual([engine, body, 20]);
        expect(msgs.join()).toMatch(/Touchdown on (Moon|Mars) · 0\.\d m\/s down/);
        resetFlights();
      }
      // Edmunds' world, 1.5 km over its mean ground (its relief rises past 400 m)
      const P = presets[CAMPAIGN[6]!.start.preset!]!;
      fleet.active = "ranger";
      const s = { ...defaultSettings(), ...P, engine, vessel: "ranger" as const, ship: true, animate: true, timeSpeed: 1 / M_SECONDS };
      const c = new CameraController({} as HTMLCanvasElement, s, () => {}, true);
      c.time = P.time ?? 0;
      setSceneTime(c.time);
      c.setPilot(true);
      c.newFlight();
      c.sync();
      const no = () => {};
      const tools = { settings: s, camera: c, time: () => c.nowTime(), changed: no, refresh: no, toast: no };
      new GameTools(tools as unknown as import("../src/game/tools").GameContext).near("edmunds", { altKm: 1.5 });
      const step = () => {
        c.flyShip(1 / 30, null as never);
        if (Number.isFinite(c.shipTime)) c.time = c.shipTime;
        setSceneTime(c.time);
      };
      step();
      expect(fixOf(c, null).landed).toBe(false);
      expect([engine, "edmunds", land(c, step, 300)]).toEqual([engine, "edmunds", 20]);
      // (down a slope it rolls on a little, then rests)
      let rest = 0;
      while (!c.local?.L.landed && rest++ < 1800) step();
      expect([c.ourLanded, c.local?.L.landed, fixOf(c, null).landed, fixOf(c, null).stopped]).toEqual([null, true, true, true]);
      resetFlights();
    }
  } finally {
    resetFlights();
  }
}, 120_000);

test("docked is the craft flown's, not another's of the fleet: « The rescue » won in a second until 29 Dec 2026", async () => {
  // (the tumbling Endurance's start has the Lander on its aft port: a link of the fleet, not the Ranger's)
  const { fleet, fleetSpinStart } = await import("../src/fleet");
  const { overPlace, resetFlights } = await import("./helpers/flight");
  const { fixOf } = await import("../src/controller/spacecourse");
  try {
    const { c } = overPlace("earth", 0, 0, 300, false);
    fleetSpinStart(c.nowTime());
    expect(fleet.links.length).toBe(1);
    expect(fixOf(c, null).docked).toBe(false);
    fleet.links.push({ ...fleet.links[0]!, a: "endurance", b: "ranger", pa: 0, pb: 0 });
    expect(fixOf(c, null).docked).toBe(true);
    // (flown from the other side of the joint too)
    fleet.active = "endurance";
    expect(fixOf(c, null).docked).toBe(true);
  } finally {
    fleet.links = [];
    resetFlights();
  }
});

test("the wormhole, as its brief says: the target held, full throttle, the time sped up — through it with either engine", async () => {
  const { CameraController } = await import("../src/controls");
  const { fleet } = await import("../src/fleet");
  const { rangerStatus } = await import("../src/game/status");
  const { GameTools } = await import("../src/game/tools");
  const { defaultSettings, presets } = await import("../src/settings");
  const { setSceneTime } = await import("../src/wormhole");
  const { M_SECONDS } = await import("../src/units");
  const { resetFlights } = await import("./helpers/flight");
  const M = SPACE_MISSIONS.find((x) => x.id === "c3-wormhole")!;
  try {
    for (const engine of ["crew", "cinema"] as const) {
      fleet.active = "ranger";
      const P = { ...presets["game:interstellar"]!, ...presets[M.start.preset!]! };
      const s = { ...defaultSettings(), ...P, engine, vessel: "ranger" as const, ship: true, animate: true, timeSpeed: 1 / M_SECONDS };
      const c = new CameraController({} as HTMLCanvasElement, s, () => {}, true);
      c.time = P.time ?? 0;
      const step = () => {
        setSceneTime(c.time);
        c.flyShip(1 / 30, null as never);
        if (Number.isFinite(c.shipTime)) c.time = c.shipTime;
      };
      setSceneTime(c.time);
      c.setPilot(true);
      c.newFlight();
      c.sync();
      const no = () => {};
      const tools = { settings: s, camera: c, time: () => c.nowTime(), changed: no, refresh: no, toast: no };
      new GameTools(tools as unknown as import("../src/game/tools").GameContext).wormhole("ours");
      let score: number | null = null;
      c.onFlightReport = (r) => r?.kind === "mission" && void (score = r.score);
      c.spaceMissionBegin(M);
      c.pilot.auto = "none";
      c.pilot.setHold("target");
      for (let i = 0; i < 300; i++) step();
      c.pilot.throttle = 1;
      s.timeSpeed = 1000 / M_SECONDS;
      for (let i = 0; i < 6000 && score === null; i++) {
        step();
        c.spaceMissionFrame(1 / 30, rangerStatus(s, c, c.flightInfo(), c.time));
      }
      expect(`${engine} ${score}`).toBe(`${engine} 20`);
      resetFlights();
    }
  } finally {
    resetFlights();
  }
}, 120_000);
