// PLAN-DRONE-SIM-AAA DS2f (§4.7): the flown drone's one handle — `__bh.drone` (drone/api.ts) — and TARS's `drone` tool are the
// same actions (VERIFICATION-FORMELLE §3.2: one action through the keys, `__bh` and TARS). The real CameraController flown by its
// frame (tests/helpers/flight.ts), an F-35 standing at Edwards on a flat ground: the same script played twice, once through
// `__bh.drone`, once through TARS's tool; each step says the same and leaves the drone in the same state. Never its sticks.
import { afterAll, afterEach, describe, expect, test } from "bun:test";
import { type GameHost, gameTools } from "../src/ai/game-tools";
import { type DroneApi, type DroneApiState, droneApi } from "../src/drone/api";
import { TUNING_DEFAULTS, tuningFrom } from "../src/drone/tuning";
import { fleet } from "../src/fleet";
import { ourGroundPose } from "../src/game/place";
import { setGroundRelief } from "../src/system/our-surface";
import { flight, resetFlights, type Run } from "./helpers/flight";

const EDWARDS = { lat: 34.905, lon: -117.884 };
const GROUND_M = 702;

afterEach(() => resetFlights());
afterAll(() => setGroundRelief("earth", null));

function f35AtEdwards(): Run {
  setGroundRelief("earth", () => GROUND_M);
  const g = ourGroundPose("earth", EDWARDS.lat, EDWARDS.lon, 0);
  const run = flight({ ...g, landed: g.landed }, false, "f35");
  run.c.onJetStart = () => {};
  run.fly(0.2);
  return run;
}

/** what both ways must agree on after a step (the flight's continuous figures aside: its gyro is noisy) */
const facts = (s: DroneApiState | null) =>
  s && {
    flown: s.flown,
    armed: s.armed,
    mode: s.mode,
    flying: s.flying,
    armingDisabled: s.armingDisabled,
    onGround: s.onGround,
    battery: Math.round(s.battery.usedMah),
    armedS: Math.round(s.armedS * 10),
  };

type Step = { tars: Record<string, unknown>; bh: (d: DroneApi) => unknown; fly?: number; throttle?: number };

/** « prends le drone », « arme », « passe en acro », « relance »… — each as TARS says it and as __bh calls it */
const SCRIPT: Step[] = [
  { tars: { action: "arm" }, bh: (d) => d.arm() },
  { tars: { action: "mode", mode: "acro" }, bh: (d) => d.mode("acro") },
  { tars: { action: "fly" }, bh: (d) => d.fly(), fly: 0.2 },
  { tars: { action: "arm", on: true }, bh: (d) => d.arm(true), fly: 0.3 },
  { tars: { action: "disarm" }, bh: (d) => d.arm(false), fly: 5 },
  { tars: { action: "arm" }, bh: (d) => d.arm(), fly: 0.5 },
  // (the throttle up once armed — up before its next frame, Betaflight would refuse: THROTTLE)
  { tars: { action: "mode" }, bh: (d) => d.mode(), fly: 1, throttle: 0.7 },
  // (back to Angle — not the cycle's next from Horizon, Acro: a tool that dropped its mode would be seen)
  { tars: { action: "mode", mode: "angle" }, bh: (d) => d.mode("angle"), fly: 0.5 },
  { tars: { action: "arm", on: true }, bh: (d) => d.arm(true) },
  { tars: { action: "relaunch" }, bh: (d) => d.relaunch(), fly: 0.3 },
  { tars: { action: "fly" }, bh: (d) => d.fly() },
];

async function play(way: "tars" | "bh" | "tars-without-mode") {
  const run = f35AtEdwards();
  const d = droneApi(run.c);
  const tool = gameTools({ drone: d, log: () => [] } as unknown as GameHost).find((t) => t.name === "drone")!;
  const out: { said: unknown; state: ReturnType<typeof facts> }[] = [];
  for (const s of SCRIPT) {
    const said =
      way === "bh"
        ? (s.bh(d) ?? null)
        : await tool.run(way === "tars" ? { ...s.tars } : { ...s.tars, mode: undefined }, new AbortController().signal);
    if (s.throttle !== undefined) run.c.pilot.throttle = s.throttle;
    if (s.fly) run.fly(s.fly);
    out.push({
      said: typeof said === "object" && said && "error" in said ? (said as { error: unknown }).error : said,
      state: facts(d.state()),
    });
  }
  return { out, run, d };
}

describe("__bh.drone and TARS's drone tool (DS2f)", () => {
  test("the same script both ways: each step says the same and leaves the same drone", async () => {
    const A = await play("tars");
    resetFlights();
    const B = await play("bh");
    // (TARS's « fly » answers with the state taken — __bh's with null: compared as done or not)
    const norm = (r: { said: unknown; state: unknown }, i: number) => ({
      said: SCRIPT[i]!.tars.action === "fly" ? (typeof r.said === "string" ? r.said : null) : r.said,
      state: r.state,
    });
    expect(A.out.map(norm)).toEqual(B.out.map(norm));
    // (the witness: a tool that loses its `mode` — the cycle's next taken instead — is seen)
    resetFlights();
    const W = await play("tars-without-mode");
    expect(W.out.map(norm)).not.toEqual(B.out.map(norm));
  });

  test("what each step does: refused while the jet is flown, taken, held by the boot grace, armed, its modes, relaunched", async () => {
    const { out, run, d } = await play("bh");
    const said = out.map((o) => o.said);
    // (no drone yet: refused, nothing changed — the jet still flown)
    expect(said[0]).toBe("No drone flown");
    expect(said[1]).toBe("No drone flown");
    expect(out[1]!.state).toBe(null);
    // (taken: set down on the ground before the camera, disarmed, Angle by default)
    expect(said[2]).toBe(null);
    expect(out[2]!.state).toMatchObject({ flown: true, armed: false, onGround: true, mode: "angle" });
    // (armed in its boot grace: Betaflight says why not)
    expect(said[3]).toMatch(/BOOTGRACE/);
    expect(out[3]!.state!.armed).toBe(false);
    expect(said[4]).toBe("Drone disarmed");
    // (past the grace, its throttle low: armed; then the throttle up, it flies)
    expect(said[5]).toBe("Drone armed");
    expect(out[5]!.state!.armed).toBe(true);
    expect(said[6]).toMatch(/Horizon/);
    expect(out[6]!.state).toMatchObject({ mode: "horizon", flying: "horizon", onGround: false });
    expect(out[7]!.state).toMatchObject({ mode: "angle", flying: "angle" });
    // (already armed: said as it stands)
    expect(said[8]).toBe("Drone armed");
    // (relaunched: down again, disarmed, a fresh pack, its timer at 0)
    expect(said[9]).toMatch(/set down again/);
    expect(out[9]!.state).toMatchObject({ armed: false, onGround: true, battery: 0, armedS: 0 });
    // (taken again while flown: nothing to do)
    expect(said[10]).toBe(null);
    expect(fleet.active).toBe("drone");
    const s = d.state()!;
    expect(s.airframe).toMatchObject({ id: "fpv5-freestyle", family: "fpv5", cells: 6, loopHz: 8000 });
    expect(s.h).toBeGreaterThan(GROUND_M - 1);
    expect(s.agl!).toBeLessThan(0.1);
    expect(s.motorsRpm).toHaveLength(4);
    expect(run.c.flownDrone()).toBe(true);
  });

  test("its state and actions while another craft is flown: the drone left parked (not flown, disarmed, on the ground, where WGS84 says), its actions refused", async () => {
    const run = f35AtEdwards();
    const d = droneApi(run.c);
    expect(d.fly()).toBe(null);
    run.c.s.vessel = "f35";
    run.fly(0.2);
    expect(fleet.active).toBe("f35");
    expect(d.state()).toMatchObject({ flown: false, armed: false, onGround: true });
    // (its place in degrees and over the ellipsoid: Edwards, its ground 702 m)
    const s = d.state()!;
    expect(s.lat).toBeCloseTo(EDWARDS.lat, 2);
    expect(s.lon).toBeCloseTo(EDWARDS.lon, 2);
    expect(s.h).toBeCloseTo(GROUND_M, 0);
    expect([d.arm(true), d.mode("acro"), d.relaunch()]).toEqual(["No drone flown", "No drone flown", "No drone flown"]);
    // (its turtle too, even asked for the place its switch is already in: the parked drone's switch untouched)
    const sw = run.c.droneRun?.radio.switches.crashflip;
    expect([d.turtle(), d.turtle(true), d.turtle(false)]).toEqual(["No drone flown", "No drone flown", "No drone flown"]);
    expect(run.c.droneRun?.radio.switches.crashflip).toBe(sw);
  });

  test("the tool names the flown drone, not the GIS's replayed one — and has no stick", () => {
    const tools = gameTools({ log: () => [] } as unknown as GameHost);
    const drone = tools.find((t) => t.name === "drone")!;
    const gis = tools.find((t) => t.name === "gis")!;
    expect(drone.description).toMatch(/the pilot flies/);
    expect(drone.description).toMatch(/not a drone's flight played again/);
    expect(gis.description).toMatch(/A drone's flight played again/);
    const params = Object.keys(drone.params ?? {});
    expect(params.some((p) => /roll|pitch|yaw|throttle|stick/.test(p))).toBe(false);
  });
});

describe("__bh.drone and TARS's drone tool: the settings' profiles and Betaflight's diff (DS6)", () => {
  const DIFF =
    "# master\nset gyro_lpf1_dyn_min_hz = 300\nprofile 0\nset p_roll = 52\nset vtx_band = 5\nrateprofile 0\nset roll_srate = 85\n";
  type S6 = { tars: Record<string, unknown>; bh: (d: DroneApi) => unknown; pre?: (s: Record<string, unknown>) => void };
  const S6: S6[] = [
    { tars: { action: "profiles" }, bh: (d) => d.profiles() },
    { tars: { action: "profile_save", name: "Nerveux" }, bh: (d) => d.profile("save", "Nerveux"), pre: (s) => (s.droneRollRate = 90) },
    { tars: { action: "profile_save", name: "" }, bh: (d) => d.profile("save", "") },
    { tars: { action: "reset_tuning" }, bh: (d) => d.resetTuning() },
    { tars: { action: "profile_load", name: "Nerveux" }, bh: (d) => d.profile("load", "Nerveux") },
    { tars: { action: "profile_load", name: "Absent" }, bh: (d) => d.profile("load", "Absent") },
    { tars: { action: "import_diff", text: DIFF }, bh: (d) => d.importDiff(DIFF) },
    { tars: { action: "import_diff", text: "hello" }, bh: (d) => d.importDiff("hello") },
    { tars: { action: "export_diff" }, bh: (d) => d.exportDiff() },
    { tars: { action: "profile_delete", name: "Nerveux" }, bh: (d) => d.profile("delete", "Nerveux") },
    { tars: { action: "profiles" }, bh: (d) => d.profiles() },
  ];
  async function play6(way: "tars" | "bh" | "tars-without-name") {
    const run = f35AtEdwards();
    const m = new Map<string, string>();
    const d = droneApi(run.c, () => {}, undefined, undefined, { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) });
    const tool = gameTools({ drone: d, log: () => [] } as unknown as GameHost).find((t) => t.name === "drone")!;
    const out: unknown[] = [];
    for (const s of S6) {
      s.pre?.(run.c.s as unknown as Record<string, unknown>);
      const said =
        way === "bh"
          ? s.bh(d)
          : await tool.run(way === "tars" ? { ...s.tars } : { ...s.tars, name: undefined }, new AbortController().signal);
      out.push({ said, tuning: tuningFrom(run.c.s) });
    }
    return out;
  }
  test("the same script both ways: each step says the same and leaves the same settings — its witness, a tool losing the name", async () => {
    const A = await play6("tars");
    resetFlights();
    const B = await play6("bh");
    expect(A).toEqual(B);
    resetFlights();
    expect(await play6("tars-without-name")).not.toEqual(B);
  });
  test("what each does: kept, refused without a name, defaults, taken back, unknown, a diff taken and said, not a diff refused", async () => {
    const B = (await play6("bh")) as { said: unknown; tuning: ReturnType<typeof tuningFrom> }[];
    expect(B[0]!.said).toEqual([]);
    expect(B[1]!.said).toBe("Drone profile « Nerveux » kept");
    expect(B[2]!.said).toBe("A profile needs a name");
    expect(B[3]!.tuning.droneRollRate).toBe(TUNING_DEFAULTS.droneRollRate);
    expect(B[4]!.tuning.droneRollRate).toBe(90);
    expect(B[5]!.said).toBe("No drone profile « Absent »");
    expect(B[6]!.said).toMatchObject({ unknown: ["vtx_band"], clamped: [], rejected: [] });
    expect([B[6]!.tuning.droneRollP, B[6]!.tuning.droneRollRate, B[6]!.tuning.droneGyroLpfHz]).toEqual([52, 85, 300]);
    expect((B[7]!.said as { said: string }).said).toBe("Not a Betaflight diff: nothing taken");
    expect(B[7]!.tuning).toEqual(B[6]!.tuning);
    expect(B[8]!.said as string).toContain("set p_roll = 52");
    expect(B[10]!.said).toEqual([]);
  });
});

describe("⌫ on the drone (DSIM-3)", () => {
  test("its turtle switched off and said; its mode and its arm switch, the pilot's own, kept", async () => {
    const run = f35AtEdwards();
    const d = droneApi(run.c);
    expect(d.fly()).toBe(null);
    run.fly(5);
    d.arm(true);
    d.mode("acro");
    const sw = run.c.droneRun!.radio.switches;
    sw.crashflip = true;
    run.fly(0.2);
    expect(run.c.releaseFlight()).toEqual(["turtle"]);
    expect(sw.crashflip).toBe(false);
    expect(d.state()).toMatchObject({ mode: "acro" });
    expect(sw.arm).toBe(true);
    // (the witness: nothing on — nothing said, nothing changed)
    expect(run.c.releaseFlight()).toEqual([]);
    expect(d.state()).toMatchObject({ mode: "acro" });
    expect(sw.arm).toBe(true);
  });
});

describe("the drone offered to the player (DS2f)", () => {
  test("in the craft's choice (Settings) and TARS's set_craft; chosen there, it is flown", async () => {
    const { SCHEMA_BY_KEY } = await import("../src/ui/schema");
    const opts = (SCHEMA_BY_KEY.get("vessel") as unknown as { options: { value: string }[] }).options.map((o) => o.value);
    expect(opts).toContain("drone");
    const run = f35AtEdwards();
    const settings = run.c.s;
    const host = { settings, changed: () => {}, key: () => {}, log: () => [] } as unknown as GameHost;
    const craft = gameTools(host).find((t) => t.name === "set_craft")!;
    expect((craft.params!.vessel as unknown as { enum: string[] }).enum).toContain("drone");
    await craft.run({ vessel: "drone" }, new AbortController().signal);
    run.fly(0.2);
    expect(fleet.active).toBe("drone");
    expect(run.c.flownDrone()).toBe(true);
  });
});
