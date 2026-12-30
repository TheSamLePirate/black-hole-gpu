import { afterEach, describe, expect, test } from "bun:test";
import type { CameraController } from "../src/controls";
import { fleet } from "../src/fleet";
import { ourOrbitPose } from "../src/game/place";
import { BACKUP, RECOVER_S } from "../src/shuttle/computers";
import { dialled, freshNav, mlsChannel, NAV_SWITCHES, navLoads, type NavWorld, stepNav } from "../src/shuttle/navigation";
import { freshKu, type KuState, RADIO_SWITCHES, type RadioWorld, stepKu } from "../src/shuttle/radios";
import {
  at,
  bayReady,
  configure,
  freshOrbiter,
  lights,
  move,
  type OrbiterFault,
  type OrbiterIn,
  type OrbiterPhase,
  type OrbiterState,
  power,
  safe,
  safed,
  settle,
  stepOrbiter,
  strike,
} from "../src/shuttle/systems";
import { flight, resetFlights } from "./helpers/flight";
import { glideFrom } from "./helpers/glide";

// The Space Shuttle's systems, rule by rule (src/shuttle/systems.ts, navigation.ts, radios.ts, src/controller/orbiter.ts): what each frame carries
// on — its oil, its flows, its dish, its computers, its platforms —, what the flight engineer sets by himself. Their figures against the crew's
// manual, their failures, their flights are the other shuttle-*.test.ts's.

afterEach(resetFlights);

const input = (phase: OrbiterPhase, o: Partial<OrbiterIn> = {}): OrbiterIn => ({
  ...{ dt: 1, phase, h: phase === "orbit" ? 350e3 : 60e3, bay: false, effort: 0, faults: [], spend: true },
  engines: phase === "ascent" ? [1, 1, 1] : [0, 0, 0],
  ...o,
});
const begun = (phase: OrbiterPhase, bay = false): OrbiterState => {
  const S = freshOrbiter();
  configure(S, phase);
  if (bay) bayReady(S, true);
  settle(S);
  return S;
};

describe("a second of its machinery", () => {
  test("the hydraulics' oil warms with its unit", () => {
    const S = begun("ascent");
    S.hyd[0]!.oil = 70;
    for (let k = 0; k < 300; k++) stepOrbiter(S, input("ascent"));
    expect(S.hyd[0]!.oil).toBeWithin(110, 190);
  });

  test("the cabin's oxygen comes in as it is wanting, shown in pounds an hour, 34 kg at most", () => {
    const S = begun("orbit");
    S.cabin.o2 = 2.5;
    stepOrbiter(S, input("orbit"));
    expect(S.cabin.inO2).toBeCloseTo(34 * 2.205, 6);
  });

  test("the dish pointed, the computers counted, the platforms followed: each its second; the dish cut away is out no more", () => {
    const S = begun("orbit", true);
    S.ku.off = 40;
    S.doors.ku = 1;
    S.dps.engaged = true;
    S.dps.since = 7;
    S.align = undefined as never;
    stepOrbiter(S, input("orbit", { bay: true }));
    expect(S.ku.off).toBeCloseTo(35, 6);
    expect(S.dps.since).toBe(8);
    expect(S.align).toBeTruthy();
    expect(S.doors.ku).toBeGreaterThan(0.98);
    S.ku.gone = true;
    stepOrbiter(S, input("orbit", { bay: true }));
    expect(S.doors.ku).toBe(0);
  });

  test("a unit over its speed lights APU OVERSPEED", () => {
    const S = begun("ascent");
    const P = power(S, "ascent");
    expect(lights(S, P, "ascent")).not.toContain("apu-overspeed");
    S.apus[1]!.over = true;
    expect(lights(S, P, "ascent")).toContain("apu-overspeed");
  });

  test("the four computers lost with their common programme: the backup woken, engaged — and it flies", () => {
    const f = { kind: "gpcSet", unit: 0 } as OrbiterFault;
    const S = begun("orbit");
    strike(S, f);
    const P = power(S, "orbit");
    // (asleep on orbit)
    for (const k of ["power", "bus"]) move(S, `dps/gpc${BACKUP}-${k}-switch`, 0);
    move(S, `dps/gpc${BACKUP}-mode-switch`, -1);
    expect(safed(S, P, f)).toBe(false);
    safe(S, P, f);
    expect(["power", "bus", "mode"].map((k) => at(S, `dps/gpc${BACKUP}-${k}-switch`))).toEqual([1, 1, 1]);
    expect(S.dps.engaged).toBe(true);
    expect(safed(S, P, f)).toBe(true);
  });
});

describe("its navigation and its dish", () => {
  const nav = (sw: Record<string, number> = {}, main: [number, number, number] = [30, 30, 30]): NavWorld => ({
    at: (k) => sw[k] ?? NAV_SWITCHES[k] ?? 1,
    main,
  });
  const kW = (W: NavWorld) => navLoads(W).map((x) => Math.round(x * 100) / 100);
  test("what it takes: each inertial unit, each TACAN on its bus, each probe's heater", () => {
    expect(kW(nav())).toEqual([0.09, 0.09, 0.09]);
    expect(kW(nav({ "navigation/tacan-sys2-switch": 0 }))).toEqual([0.09, 0.05, 0.09]);
    expect(kW(nav({}, [0, 0, 0]))).toEqual([0, 0, 0]);
    expect(kW(nav({ "navigation/air-data-deploy-left-switch": 2 }))).toEqual([0.54, 0.09, 0.09]);
    expect(kW(nav({ "navigation/air-data-deploy-right-switch": 2 }))).toEqual([0.09, 0.54, 0.09]);
  });
  test("the Mach number it is told, for the engineer's probes", () => {
    const N = freshNav();
    stepNav(N, nav(), { dt: 1, h: 30e3, mach: 4.2, blackout: false, known: false, runway: null });
    expect(N.mach).toBe(4.2);
  });
  test("the dish without its electricity holds nothing, searches nothing; its search let go, begun anew", () => {
    const W = (o: Partial<RadioWorld> = {}, sw: Record<string, number> = {}): RadioWorld => ({
      ...{ at: (k: string) => sw[k] ?? RADIO_SWITCHES[k] ?? 1, power: true, out: true },
      ...o,
    });
    const K = (o: Partial<KuState>): KuState => ({ ...freshKu(), ...o });
    const radar = { "ku/mode": 0, "antenna/ku-antenna-search-switch": 0 };
    const held = K({ off: 0.5, track: true, search: 4 });
    stepKu(held, W({ power: false }, radar), { dt: 1, target: true });
    expect(held).toMatchObject({ track: false, search: 0 });
    const k = K({ off: 0.5, search: 4 });
    stepKu(k, W({}, radar), { dt: 1, target: true });
    expect(k).toMatchObject({ track: true, search: 0 });
  });
});

describe("the flight engineer, and what the flight is told", () => {
  // biome-ignore lint/suspicious/noExplicitAny: the controller's own fields, written as they are
  type Any = Record<string, any>;
  /** a second of her systems, nothing flown */
  const second = (c: CameraController) => c.orbiterStep(fleet.systems.shuttle!, 1);
  const orbiting = () => {
    const P = ourOrbitPose({ body: "earth", altKm: 340, inc: 28 } as never, 0);
    const run = flight({ X: P.X, fwd: P.fwd, up: P.up, vel: P.vel } as never, false, "shuttle");
    run.fly(0.1);
    run.msgs.length = 0;
    return { ...run, any: run.c as unknown as Any, X: run.c.orbiter.state };
  };
  const onFinal = () => {
    const run = glideFrom({ alongKm: -30, acrossKm: 0, hKm: 9, speed: 230, vs: -60, psiDeg: 0 }, "shuttle");
    run.fly(0.1);
    run.msgs.length = 0;
    return { ...run, any: run.c as unknown as Any, X: run.c.orbiter.state };
  };

  test("on orbit: the probes in, the dish a voice; what it carries told to the HUD; the strings lost told to its thrusters", () => {
    const { c, any, X } = orbiting();
    const S = fleet.systems.shuttle as unknown as Any;
    for (const s of ["left", "right"]) move(X, `navigation/air-data-deploy-${s}-switch`, 2);
    move(X, "ku/mode", 0);
    any.shuttleProp.lost = null;
    const o2 = S.o2;
    S.o2 = -1;
    second(c);
    expect(["left", "right"].map((s) => at(X, `navigation/air-data-deploy-${s}-switch`))).toEqual([0, 0]);
    expect(at(X, "ku/mode")).toBe(-1);
    expect(any.shuttleProp.lost).toEqual(any.orbiter.effects.strings.map((x: boolean) => !x));
    expect(S.o2).toBeCloseTo(o2, 1);
  });

  test("the backup flown three minutes on orbit: the primaries loaded again; not before", () => {
    const { c, X } = orbiting();
    const f = { kind: "gpcSet", unit: 0 } as OrbiterFault;
    strike(X, f);
    safe(X, c.orbiter.power, f);
    // (the one kept in HALT on orbit would be loading already)
    for (const g of [1, 2, 3, 4]) move(X, `dps/gpc${g}-mode-switch`, 1);
    X.dps.since = RECOVER_S - 100;
    const modes = () => [1, 2, 3, 4].map((g) => at(X, `dps/gpc${g}-mode-switch`));
    const was = modes();
    second(c);
    expect(modes()).toEqual(was);
    X.dps.since = RECOVER_S + 1;
    second(c);
    // (halted first, all of them, to be loaded)
    expect(modes()).not.toEqual(was);
    expect(modes()).toEqual([-1, -1, -1, -1]);
  });

  test("Houston lost by the crew's switches: said; heard again: said", () => {
    const { c, X, msgs } = orbiting();
    const cut = (v: number) => {
      const was = ["antenna/xpndr-sel-switch", "antenna/uhf-sel-switch"].map((k) => [k, at(X, k)] as const);
      for (const [k] of was) move(X, k, v);
      return () => was.forEach(([k, x]) => move(X, k, x));
    };
    const back = cut(0);
    second(c);
    expect(msgs.filter((m) => /no longer hears/.test(m))).toHaveLength(1);
    back();
    second(c);
    expect(msgs.filter((m) => /hears you again/.test(m))).toHaveLength(1);
  });

  test("on the way back to Kennedy its displays know it; no longer once on orbit", () => {
    const { c, any } = orbiting();
    any.ascent = { cut: 10, abort: { mode: "rtls", leg: "out" }, out: null, out2: null };
    second(c);
    expect(c.orbiter.rtls).toBe(true);
    any.ascent.abort = null;
    second(c);
    expect(c.orbiter.rtls).toBe(false);
    c.orbiter.rtls = true;
    any.ascent = null;
    second(c);
    expect(c.orbiter.rtls).toBe(false);
  });

  test("coming down: the probes out under Mach 5, the landing system on its runway's channel, no star looked for any more", () => {
    const { c, any, X, msgs } = onFinal();
    const deploy = () => ["left", "right"].map((s) => at(X, `navigation/air-data-deploy-${s}-switch`));
    const put = (v: number) => ["left", "right"].map((s) => move(X, `navigation/air-data-deploy-${s}-switch`, v));
    const channel = dialled(mlsChannel(c.entryRun!.site!.rwy!));
    for (const k in channel) move(X, k, (channel[k as keyof typeof channel] as number) + 1);
    c.orbiter.aligning = true;
    put(0);
    const last = any.airFlight.last;
    last.out = { ...last.out, mach: 8 };
    second(c);
    expect([deploy(), msgs.filter((m) => /air data probes/.test(m)).length]).toEqual([[0, 0], 0]);
    expect(Object.fromEntries(Object.keys(channel).map((k) => [k, at(X, k)]))).toEqual(channel as never);
    expect(c.orbiter.aligning).toBe(false);
    last.out = { ...last.out, mach: 4 };
    second(c);
    second(c);
    expect([deploy(), msgs.filter((m) => /air data probes/.test(m)).length]).toEqual([[2, 2], 1]);
  });
});
