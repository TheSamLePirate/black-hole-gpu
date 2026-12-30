import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { type GameHost, gameTools } from "../../src/ai/game-tools";
import type { CameraController } from "../../src/controls";
import { droneApi } from "../../src/drone/api";
import { fleet } from "../../src/fleet";
import { heliApi } from "../../src/heli/api";
import { Budget } from "../../src/ai/budget";
import { AGENT_MODELS, OpenRouter, openRouterKey } from "../../src/ai/openrouter";
import { PlayerCredit } from "../../src/obc/ai-credit";
import { TELEMETRY_BYTES, type ObcHostAdapter } from "../../src/obc/bridge";
import { CRAFT_BLOCKS, OBC_CRAFT } from "../../src/obc/craft";
import { createSimObcAdapter } from "../../src/obc/sim-adapter";
import type { ObcCommand, ObcCommandResult, ObcTelemetry } from "../../src/obc/types";
import { setGroundRelief } from "../../src/system/our-surface";
import { guidanceOn, holdsOn } from "../../src/verify/flight-state";
import type { VesselId } from "../../src/vessels";
import { ourGroundPose, ourOrbitPose } from "../../src/game/place";
import { flight, overPlace, resetFlights, type Run, TRANQUILITY } from "../helpers/flight";
import { obcShell } from "../helpers/obc-shell";
import { obcTars, setBh } from "../helpers/obc-tars";
import { type ExploreAction, exploreAsync } from "./explorer";
import { WORLDS } from "./flight-world";

// The Linux on-board computer at the controls of each craft, on the REAL code (docs/PLAN-LINUX-OBC.md, lot OBC-23): the game's controller
// flown by its frame, the bridge's own adapter (src/obc/sim-adapter.ts), the game's own tools (gameTools) behind the orders. The nine
// craft of OBC_CRAFT, each with every order it has, the stick, the throttle and the protocol's older words, given by the guest; the pilot's
// Backspace (main.ts releaseControls: the computer's commands cut, releaseFlight), his turning back to the computer (a key in its terminal,
// a program started), the craft left and taken back. In every order up to the depth, judged by:
//   OBC-1:CUT — after Backspace every command of the guest is refused and moves nothing, until the pilot turns to it again;
//   OBC-2:RELEASE — Backspace leaves nothing flying the craft that the computer had engaged, its stick at rest;
//   OBC-3:OWN — no craft flown, or one another flies: every command refused, said why, nothing moved;
//   OBC-4:TELEMETRY — the flown craft's own block and no other (none in a craft another flies), every figure finite, within the file's size;
//   OBC-5:AGAIN — an order given twice is still on: never the toggle of the keys;
//   OBC-6:ANSWER — each command is answered, in words;
//   OBC-7:CREDIT — the player's OpenRouter credit (the last part below: its programs, TARS, the hour): no program's call leaves unless the
//     hour's ceiling pays for all it may cost, TARS's own costs and the other programs' calls counted; a price not known, no call; a
//     refusal said in its terminal, and to the player once an hour. A program's question to TARS (`tars "…"`) too, each request of his
//     turn: his steps, the retries, cut, its program killed.
setDefaultTimeout(600_000);
const DEPTH = Number(process.env.OBC_DEPTH ?? 2);
const EDWARDS = { lat: 34.905, lon: -117.884 };
const GROUND_M = 702;
afterAll(() => {
  resetFlights();
  setGroundRelief("earth", null);
});

interface W {
  run: Run;
  obc: ObcHostAdapter;
  /** what the last command was answered */
  said: ObcCommandResult | null;
  /** how many of the game's tools the guest had run */
  ran: number;
  /** cut by the pilot, by the test's own count */
  cut: boolean;
  /** what the ship said for it */
  aloud: object[];
}

function start(v: VesselId): Run {
  resetFlights();
  if (v === "ranger" || v === "lander") return overPlace("moon", TRANQUILITY.lat, TRANQUILITY.lon, 2, true, v);
  if (v === "endurance") return overPlace("moon", TRANQUILITY.lat, TRANQUILITY.lon, 60, false, v);
  if (v === "shuttle") {
    const P = ourOrbitPose({ body: "earth", altKm: 340, inc: 28 } as never, 0);
    return flight({ X: P.X, fwd: P.fwd, up: P.up, vel: P.vel } as never, false, "shuttle");
  }
  if (v === "f35" || v === "a320") {
    const run = WORLDS[0]!.setup();
    // (six seconds in the air: before the fifth its autopilot refuses)
    if (v === "a320") {
      run.c.switchVessel("a320");
      run.fly(6);
    }
    return run;
  }
  setGroundRelief("earth", () => GROUND_M);
  const g = ourGroundPose("earth", EDWARDS.lat, EDWARDS.lon, 0);
  const run = flight({ ...g, landed: g.landed }, false, "f35");
  run.c.onJetStart = () => {};
  run.fly(0.1);
  if (v === "drone") droneApi(run.c).fly();
  else {
    const h = heliApi(run.c);
    h.fly(v as "h145");
    h.air({ lat: EDWARDS.lat, lon: EDWARDS.lon, h: 1000, hdg: 90, speed: 40 });
  }
  return run;
}

type Broken = (o: ObcHostAdapter) => ObcHostAdapter;
const world = (v: VesselId, broken?: Broken): W => worldOn(v, () => start(v), broken);
function worldOn(v: VesselId, begin: () => Run, broken?: Broken): W {
  if (v === "shuttle") resetFlights();
  const run = begin();
  const c = run.c;
  const host = {
    ...{ camera: c, settings: run.s, log: () => [], heli: heliApi(c), drone: droneApi(c), autoWhy: () => null },
    pilotAuto: (a: never) => (c.pilot.setAuto(a), ""),
    pilotHold: (h: never) => c.pilot.setHold(h),
    setGear: (on: boolean) => {
      c.gearInit = true;
      c.gearDown = on;
    },
  } as unknown as GameHost;
  const w: W = { run, obc: null as never, said: null, ran: 0, cut: false, aloud: [] };
  const tools = gameTools(host).map((t) => ({ ...t, run: (a: never, s: AbortSignal) => (w.ran++, t.run(a, s)) }));
  const obc = createSimObcAdapter({
    camera: c,
    sim: { time: 0 } as never,
    settings: run.s,
    tools: { status: () => ({ soi: "earth", altKm: 1, orbit: null, speed: 0, target: null }) } as never,
    voice: { say: (x: object) => w.aloud.push(x) } as never,
    isFrozen: () => false,
    lastDt: () => 1 / 60,
    gameTools: () => tools,
  });
  w.obc = broken ? broken(obc) : obc;
  run.fly(0.1);
  return w;
}

/** What flies the craft for the pilot, whichever craft it is: Backspace leaves none of it. */
function engaged(c: CameraController): string[] {
  const out = [...guidanceOn(c), ...holdsOn(c)] as string[];
  if (c.pilot.auto !== "none") out.push(`auto:${c.pilot.auto}`);
  if (c.pilot.hold !== "none") out.push(`hold:${c.pilot.hold}`);
  if (c.shuttleAuto) out.push("by itself");
  if (c.pads.count?.running) out.push("count");
  const H = c.heliNow();
  if (H?.ap) out.push("heli:ap");
  if (H?.go) out.push("heli:go");
  if (H?.tour) out.push("heli:tour");
  if (H?.mode === "gtc") out.push("heli:gtc");
  const D = c.droneRun?.radio.switches;
  if (D?.altHold) out.push("drone:althold");
  if (D?.crashflip) out.push("drone:turtle");
  return out;
}
/** What a command may move at once: the automations, the levers, the switches. */
const moved = (w: W) => {
  const c = w.run.c;
  const S = c.computerStick;
  const D = c.droneRun?.radio.switches;
  return [
    engaged(c).join("+"),
    c.pilot.throttle,
    c.gearDown,
    c.airFlight.cfg.flaps,
    c.pilot.sas,
    S.pitch,
    S.roll,
    S.yaw,
    c.shuttleBay,
    D?.arm,
    w.ran,
  ].join("|");
};

const guest = (id: string, ...cmds: ObcCommand[]): ExploreAction<W> => ({
  id: `guest:${id}`,
  run: async (w) => {
    for (const x of cmds) w.said = await w.obc.executeCommand(x);
  },
});
const pilot = (id: string, run: (w: W) => void): ExploreAction<W> => ({
  id: `pilot:${id}`,
  run: (w) => {
    w.said = null;
    run(w);
  },
});
function actions(v: VesselId): ExploreAction<W>[] {
  const mid = (x: { min: number; max: number }) => Math.round((x.min + x.max) / 2);
  return [
    ...Object.entries(OBC_CRAFT[v].orders).map(([id, o]) => guest(id, { kind: "order", id, ...(o.value ? { value: mid(o.value) } : {}) })),
    guest("throttle", { kind: "throttle", value: 0.7 }),
    guest("stick", { kind: "stick", pitch: 0.4, roll: -0.3, duration_ms: 5000 }),
    guest("off", { kind: "autopilot", mode: "off" }),
    guest("hold", { kind: "hold", mode: "prograde" }),
    guest("flaps", { kind: "flaps", value: 0.5 }),
    guest("unknown", { kind: "order", id: "warp_nine" }),
    pilot("backspace", (w) => {
      w.obc.pilotTakes?.();
      w.run.c.releaseFlight();
      w.cut = true;
    }),
    pilot("turns-to-it", (w) => {
      w.obc.pilotGives?.();
      w.cut = false;
    }),
    pilot("leaves", (w) => w.run.c.setPilot(false)),
    pilot("takes-back", (w) => w.run.c.setPilot(true)),
    pilot("rides", (w) => void (w.run.c.puppet = () => null)),
    pilot("gets-off", (w) => void (w.run.c.puppet = null)),
  ];
}

interface Before {
  moved: string;
  cut: boolean;
  flown: boolean;
}

function telemetryHoles(t: ObcTelemetry, v: VesselId, flown: boolean): string[] {
  const out: string[] = [];
  for (const b of CRAFT_BLOCKS)
    if ((t[b] !== null) !== (flown && OBC_CRAFT[v].block === b)) out.push(`block ${b} ${t[b] === null ? "missing" : "there"}`);
  if (flown && t.vessel_kind !== OBC_CRAFT[v].kind) out.push(`kind ${t.vessel_kind}`);
  const walk = (o: object, at: string) => {
    for (const [k, x] of Object.entries(o)) {
      if (x === undefined) out.push(`${at}${k} undefined`);
      else if (typeof x === "number" && !Number.isFinite(x)) out.push(`${at}${k} ${x}`);
      else if (x && typeof x === "object") walk(x, `${at}${k}.`);
    }
  };
  walk(t, "");
  const n = JSON.stringify(t).length;
  if (n >= TELEMETRY_BYTES) out.push(`${n} characters`);
  return out;
}

const check = (v: VesselId) => (w: W, step: string, b?: unknown) => {
  const out: { id: string; why: string }[] = [];
  const bf = b as Before | undefined;
  const bad = (id: string, why: string) => out.push({ id, why: `${step}: ${why}` });
  const now = !step.endsWith(":settled");
  if (bf && now && step.startsWith("guest:")) {
    if (typeof w.said?.ok !== "boolean" || !w.said.msg) bad("OBC-6:ANSWER", JSON.stringify(w.said));
    const nothing = bf.cut ? "OBC-1:CUT" : bf.flown ? null : "OBC-3:OWN";
    if (nothing) {
      if (w.said?.ok) bad(nothing, `let through: ${w.said.msg}`);
      if (moved(w) !== bf.moved) bad(nothing, `moved ${bf.moved} → ${moved(w)}`);
    }
    if (step === "guest:unknown" && w.said?.ok) bad("OBC-6:ANSWER", "an order that does not exist answered yes");
  }
  if (step === "pilot:backspace") {
    const left = engaged(w.run.c);
    if (left.length) bad("OBC-2:RELEASE", left.join());
    const S = w.run.c.computerStick;
    if (S.vessel || S.pitch || S.roll || S.yaw) bad("OBC-2:RELEASE", "its stick held");
  }
  for (const h of telemetryHoles(w.obc.sampleTelemetry(), v, w.run.c.piloting && !w.run.c.puppet)) bad("OBC-4:TELEMETRY", h);
  return out;
};

/** Its way home, or to the station, planned at once on this thread (the page has a worker for it): seconds each — flown once, in a test
 *  of their own. */
const PLANNED = ["guest:entry", "guest:auto_home", "guest:auto_iss"];
const walked = (v: VesselId) => (v === "shuttle" ? actions(v).filter((a) => !PLANNED.includes(a.id)) : actions(v));
const ask = (v: VesselId, broken?: Broken, depth = DEPTH, acts = walked(v)) =>
  exploreAsync<W>({
    setup: () => world(v, broken),
    actions: acts,
    depth,
    key: (w) => `${w.cut ? "cut" : "his"}|${w.run.c.piloting}${w.run.c.puppet ? "+rides" : ""}|${moved(w).replace(/\|\d+$/, "")}`,
    before: (w): Before => ({ moved: moved(w), cut: w.cut, flown: w.run.c.piloting && !w.run.c.puppet }),
    check: check(v),
    settle: (w) => w.run.fly(0.1),
  });

describe("the on-board computer at each craft's controls", () => {
  for (const v of Object.keys(OBC_CRAFT) as VesselId[])
    test(`${v}: OBC-1…6 over every order, Backspace, the craft left`, async () => {
      const r = await ask(v);
      expect(r.thrown).toEqual([]);
      expect(r.counterexamples).toEqual([]);
      // (not empty: some of its orders engaged something)
      const lives = new Set([...r.reached.keys()].map((k) => k.split("|")[2]).filter(Boolean));
      expect(lives.size, [...lives].join(" ")).toBeGreaterThanOrEqual(1);
      console.log(`  ${v}: ${r.states} states, ${r.transitions} transitions, ${Math.round(r.ms)} ms; ${[...lives].slice(0, 9).join(" ")}`);
    });

  test("the Shuttle's way home, or to the station, from the computer: flown, then cut by Backspace, refused after", async () => {
    for (const id of ["entry", "auto_home", "auto_iss"]) {
      const w = world("shuttle");
      expect((await w.obc.executeCommand({ kind: "order", id })).ok).toBe(true);
      expect(engaged(w.run.c)).not.toEqual([]);
      w.obc.pilotTakes?.();
      w.run.c.releaseFlight();
      expect(engaged(w.run.c)).toEqual([]);
      expect((await w.obc.executeCommand({ kind: "order", id })).ok).toBe(false);
      expect(engaged(w.run.c)).toEqual([]);
    }
  });

  test("the protocol's older words act on the craft that has them, and on no other: throttle, stick, SAS, gear, flaps", async () => {
    const kinds: Record<string, VesselId[]> = {
      sas: ["ranger", "lander", "endurance", "shuttle"],
      gear: ["ranger", "lander", "endurance", "shuttle", "f35", "a320"],
      flaps: ["f35", "a320"],
    };
    for (const v of Object.keys(OBC_CRAFT) as VesselId[]) {
      const w = world(v);
      const c = w.run.c;
      const S = c.computerStick;
      const say = async (x: ObcCommand) => (await w.obc.executeCommand(x)).ok;
      const flies = OBC_CRAFT[v].stick === true;
      c.pilot.throttle = 0.11;
      expect({ v, ok: await say({ kind: "throttle", value: 0.7 }), at: c.pilot.throttle }).toEqual({
        v,
        ok: flies,
        at: flies ? 0.7 : 0.11,
      });
      // (one axis at a time: the others stay as they were)
      expect({ v, ok: await say({ kind: "stick", pitch: 0.4, duration_ms: 5000 }) }).toEqual({ v, ok: flies });
      await say({ kind: "stick", roll: -0.3, duration_ms: 5000 });
      await say({ kind: "stick", yaw: 0.2, duration_ms: 5000 });
      expect({ v, on: S.vessel, pitch: S.pitch, roll: S.roll, yaw: S.yaw }).toEqual(
        flies ? { v, on: v, pitch: 0.4, roll: -0.3, yaw: 0.2 } : { v, on: null, pitch: 0, roll: 0, yaw: 0 },
      );
      for (const on of [true, false]) {
        c.pilot.sas = c.gearDown = !on;
        c.airFlight.cfg.flaps = on ? 0 : 1;
        const has = (k: string) => kinds[k]!.includes(v);
        expect({ v, on, sas: await say({ kind: "sas", on }), is: c.pilot.sas }).toEqual({
          v,
          on,
          sas: has("sas"),
          is: has("sas") ? on : !on,
        });
        expect({ v, on, gear: await say({ kind: "gear", down: on }), is: c.gearDown }).toEqual({
          ...{ v, on, gear: has("gear"), is: has("gear") ? on : !on },
        });
        const f = on ? 0.5 : 0.25;
        expect({ v, on, flaps: await say({ kind: "flaps", value: f }), is: c.airFlight.cfg.flaps }).toEqual({
          ...{ v, on, flaps: has("flaps"), is: has("flaps") ? f : on ? 0 : 1 },
        });
      }
      w.obc.pilotTakes?.();
    }
  });

  test("the stick held for its time, told again held anew, then at rest by itself; the gear ordered before the first frame kept", async () => {
    const w = world("ranger");
    const c = w.run.c;
    const S = c.computerStick;
    await w.obc.executeCommand({ kind: "stick", pitch: 0.4, duration_ms: 60 });
    await Bun.sleep(30);
    await w.obc.executeCommand({ kind: "stick", pitch: 0.5, duration_ms: 400 });
    // (the first one's end does not cut the second)
    await Bun.sleep(120);
    expect([S.vessel, S.pitch]).toEqual(["ranger", 0.5]);
    for (let i = 0; i < 100 && S.vessel; i++) await Bun.sleep(20);
    expect([S.vessel, S.pitch]).toEqual([null, 0]);
    // (a craft whose gear nobody has set yet, high over the ground: the frame would leave it up)
    c.gearInit = false;
    c.s.autoGear = false;
    await w.obc.executeCommand({ kind: "gear", down: true });
    w.run.fly(0.1);
    expect(c.gearDown).toBe(true);
  });

  test("a craft without an on-board computer: every command refused, by its name, nothing moved", async () => {
    const w = world("ranger");
    const before = moved(w);
    const own = fleet.active;
    fleet.active = "raft" as VesselId;
    try {
      for (const x of [
        { kind: "order", id: "hover" },
        { kind: "autopilot", mode: "hover" },
        { kind: "throttle", value: 0.7 },
        { kind: "stick", pitch: 0.4 },
        { kind: "gear", down: true },
      ] as ObcCommand[])
        expect(await w.obc.executeCommand(x)).toEqual({ ok: false, msg: "no on-board computer for raft" });
    } finally {
      fleet.active = own;
    }
    expect(moved(w)).toBe(before);
  });

  test("OBC-5: an order given twice is still on", async () => {
    for (const [v, x] of [
      ["ranger", { kind: "order", id: "hover" }],
      ["ranger", { kind: "autopilot", mode: "circularize" }],
      ["endurance", { kind: "hold", mode: "retrograde" }],
      ["f35", { kind: "order", id: "ap_on" }],
      ["f35", { kind: "autopilot", mode: "orbit" }],
      ["a320", { kind: "order", id: "ap_on" }],
      ["h145", { kind: "order", id: "mode_gtc" }],
      ["ec130", { kind: "order", id: "tour" }],
      ["drone", { kind: "order", id: "althold" }],
    ] as [VesselId, ObcCommand][]) {
      const w = world(v);
      const a = await w.obc.executeCommand(x);
      const one = engaged(w.run.c).join();
      await w.obc.executeCommand(x);
      expect({ v, x, a: a.ok, on: one !== "", again: engaged(w.run.c).join() }).toEqual({ v, x, a: true, on: true, again: one });
    }
  });

  test("the Shuttle on its pad: the count started, held, resumed by the computer, its clock read; Backspace stops none of it but the computer", async () => {
    const g = ourGroundPose("earth", 28.615, -80.69, 0);
    const w = worldOn("shuttle", () => {
      const run = flight(g, false, "shuttle");
      run.c.onJetStart = () => {};
      run.c.padPlace("lc39a");
      return run;
    });
    const order = (id: string, value?: number) => w.obc.executeCommand({ kind: "order", id, ...(value === undefined ? {} : { value }) });
    const S = () => w.obc.sampleTelemetry().shuttle!;
    expect(S().phase).toBe("pad");
    expect(await order("count", 155)).toMatchObject({ ok: true });
    w.run.c.padStep(1);
    const at = S().clock_s!;
    expect([S().count_running, at < -100]).toEqual([true, true]);
    w.run.c.padStep(5);
    expect(S().clock_s! - at).toBeCloseTo(5, 3);
    expect(await order("count_hold")).toMatchObject({ ok: true });
    const held = S().clock_s!;
    w.run.c.padStep(5);
    expect([S().count_held !== null, S().clock_s]).toEqual([true, held]);
    expect(await order("count_resume")).toMatchObject({ ok: true });
    w.run.c.padStep(2);
    expect(S().clock_s!).toBeGreaterThan(held);
    w.obc.pilotTakes?.();
    expect((await order("count_hold")).ok).toBe(false);
  });

  test("on foot, then a spectator: it reads, and says why it commands nothing", async () => {
    for (const [as, leave] of [
      ["foot", (c: CameraController) => c.character.disembark()],
      // (a controller without a page starts no second camera: put there)
      ["spectator", (c: CameraController) => Object.assign(c, { spectator: c })],
    ] as const) {
      const w = worldOn("ranger", () => {
        resetFlights();
        return flight(ourGroundPose("moon", 0, 0, 0), false);
      });
      leave(w.run.c);
      expect(w.obc.sampleTelemetry()).toMatchObject({ activity: as, commands: false });
      const before = moved(w);
      const r = await w.obc.executeCommand({ kind: "order", id: "hover" });
      expect([r.ok, r.msg.includes(as === "foot" ? "on foot" : "spectator")]).toEqual([false, true]);
      expect(moved(w)).toBe(before);
      w.run.c.character.stop();
    }
  });

  test("aboard another player's craft, or his own abandoned: it reads, and arms nothing of his for when he has it back", async () => {
    for (const v of ["f35", "a320", "h145", "ranger", "shuttle"] as VesselId[]) {
      const w = world(v);
      const before = moved(w);
      w.run.c.puppet = () => null;
      expect(w.obc.sampleTelemetry()).toMatchObject({ activity: "passenger", commands: false });
      for (const [id, o] of Object.entries(OBC_CRAFT[v].orders).slice(0, 6)) {
        const r = await w.obc.executeCommand({ kind: "order", id, ...(o.value ? { value: o.value.max } : {}) });
        expect({ v, id, ok: r.ok, why: r.msg.includes("does not fly this craft") }).toEqual({ v, id, ok: false, why: true });
      }
      const T = w.obc.sampleTelemetry();
      expect({ v, own: CRAFT_BLOCKS.filter((b) => T[b] !== null) }).toEqual({ v, own: [] });
      w.run.c.puppet = null;
      expect({ v, moved: moved(w) }).toEqual({ v, moved: before });
      expect(w.obc.sampleTelemetry()).toMatchObject({ activity: "flight", commands: true });
    }
  });

  test("the game paused: said so, no step of it passes, its clock stands; the computer still answers", async () => {
    const w = world("ranger");
    const s = w.run.s;
    const was = s.animate;
    expect(w.obc.sampleTelemetry()).toMatchObject({ frozen: false, sim_dt: 1 / 60 });
    s.animate = false;
    try {
      const a = w.obc.sampleTelemetry();
      expect(a).toMatchObject({ frozen: true, sim_dt: 0, commands: true });
      expect(w.obc.sampleTelemetry().sim_time_s).toBe(a.sim_time_s);
      expect((await w.obc.executeCommand({ kind: "ping" })).ok).toBe(true);
    } finally {
      s.animate = was;
    }
  });

  test("the load felt: none on orbit, its engine's when it burns, the weight in level flight", async () => {
    const g = (w: W) => w.obc.sampleTelemetry().flight.g_load;
    expect(Math.abs(g(world("shuttle")))).toBeLessThan(0.01);
    expect(g(world("f35"))).toBeWithin(0.5, 2);
    const w = world("endurance");
    w.run.c.pilot.throttle = 1;
    w.run.fly(1);
    const a = g(w);
    expect(a).toBeGreaterThan(0.01);
    expect(a).toBeLessThan(20);
  });

  test("a program's words are said aloud, once, after Backspace too: they command nothing", async () => {
    const w = world("h145");
    w.obc.pilotTakes?.();
    const before = moved(w);
    expect(await w.obc.executeCommand({ kind: "say", text: "Bonjour" })).toMatchObject({ ok: true });
    expect(w.aloud).toEqual([{ text: "Bonjour", speaker: "tars", priority: 2 }]);
    expect(moved(w)).toBe(before);
  });

  test("an autopilot the aircraft refuses is answered no, with its words", async () => {
    const w = world("a320");
    w.run.c.a320FmgcIn = null;
    const r = await w.obc.executeCommand({ kind: "order", id: "ap_on" });
    expect(r.ok).toBe(false);
    expect(r.msg).toContain("AP off");
  });

  test("a drone that will not arm yet — its power-up — is answered no; armed once it may", async () => {
    const w = world("drone");
    const arm = () => w.obc.executeCommand({ kind: "order", id: "arm" });
    expect((await arm()).ok).toBe(false);
    await w.obc.executeCommand({ kind: "order", id: "disarm" });
    w.run.fly(7);
    expect(w.obc.sampleTelemetry().drone!.arming_disabled).toBe("");
    expect((await arm()).ok).toBe(true);
    w.run.fly(0.5);
    expect(w.obc.sampleTelemetry().drone!.armed).toBe(true);
  });

  test("witnesses: each rule broken is seen", async () => {
    const seen = async (v: VesselId, broken: Broken, acts: string[]) => {
      const r = await ask(
        v,
        broken,
        3,
        actions(v).filter((a) => acts.includes(a.id)),
      );
      return new Set(r.counterexamples.map((x) => x.invariant.split(":")[0]));
    };
    const B = ["guest:hover", "guest:throttle", "guest:stick", "pilot:backspace", "pilot:leaves"];
    // (Backspace that does not reach the computer)
    expect(await seen("ranger", (o) => ({ ...o, pilotTakes: () => false }), B)).toContain("OBC-1");
    // (a command that does not ask who has the controls)
    const deaf: Broken = (o) => ({ ...o, executeCommand: async (x) => (await o.executeCommand(x), { ok: true, msg: "yes" }) });
    expect(await seen("ranger", deaf, B)).toContain("OBC-3");
    // (an answer without a word)
    expect(await seen("ranger", (o) => ({ ...o, executeCommand: () => ({ ok: false, msg: "" }) }), B)).toContain("OBC-6");
    // (another craft's figures; a figure that is none)
    const tel =
      (f: (t: ObcTelemetry) => ObcTelemetry): Broken =>
      (o) => ({ ...o, sampleTelemetry: () => f(o.sampleTelemetry()) });
    expect(
      await seen(
        "h145",
        tel((t) => ({ ...t, helicopter: null })),
        B,
      ),
    ).toContain("OBC-4");
    expect(
      await seen(
        "ranger",
        tel((t) => ({ ...t, warp: Number.NaN })),
        B,
      ),
    ).toContain("OBC-4");
    // (its stick held through Backspace)
    const held: Broken = (o) => ({ ...o, pilotTakes: () => true });
    expect(await seen("ranger", held, ["guest:stick", "pilot:backspace"])).toContain("OBC-2");
  });
});

// ── the player's credit ──
const CEILING = 0.05;
const HOUR = 3_600_000;
interface Purse {
  now: number;
  /** what was spent and when, TARS's and the programs', kept by the test itself */
  ledger: { at: number; usd: number }[];
  /** the calls gone, not answered yet: the most each may cost, how to answer it, how its program is stopped */
  gone: { most: number; answer(): void; stop(): void; over: Promise<unknown> }[];
  told: number[];
  /** the last program asked: what it sent, its words */
  last: { sent: boolean; said: string; model: string } | null;
  ask(model: string): Promise<void>;
  tars(usd: number): void;
}
type Leak = "none" | "no-hold" | "apart" | "free";
function purse(leak: Leak): Purse {
  let spent = 0;
  let seen = 0;
  const w = { now: 1_000_000, ledger: [], gone: [], told: [], last: null } as unknown as Purse;
  const budget = new Budget(
    () => CEILING,
    () => 0,
    () => w.now,
  );
  if (leak === "no-hold") budget.hold = () => () => {};
  const sync = () => {
    budget.add(spent - seen);
    seen = spent;
  };
  const credit = new PlayerCredit({
    ...{ budget, sync, perHour: () => CEILING, now: () => w.now },
    charge: (usd) => void (spent += leak === "free" ? 0 : usd),
    tell: () => w.told.push(w.now),
  });
  w.tars = (usd) => {
    if (leak !== "apart") spent += usd;
    w.ledger.push({ at: w.now, usd });
  };
  w.ask = async (model) => {
    let left = () => {};
    const sent = new Promise<void>((r) => (left = r));
    const last = { sent: false, said: "", model };
    w.last = last;
    const ctl = new AbortController();
    const run = obcShell(credit, (q) => {
      last.sent = true;
      const price = AGENT_MODELS.find((m) => m.id === q.model);
      const most = price ? ((q.max_tokens ?? Number.POSITIVE_INFINITY) * price.outUsd) / 1e6 : Number.POSITIVE_INFINITY;
      return new Promise<Response>((done, fail) => {
        const end = (usd: number) => {
          w.ledger.push({ at: w.now, usd });
          w.gone = w.gone.filter((x) => x !== mine);
        };
        const mine = {
          most,
          answer: () => {
            end(most * 0.6);
            done(Response.json({ choices: [{ message: { content: "yes" } }], usage: { cost: most * 0.6 } }));
          },
          // (the program killed: the model may have written all it was asked)
          stop: () => {
            end(most);
            ctl.abort();
            fail(new DOMException("aborted", "AbortError"));
          },
          over: Promise.resolve() as Promise<unknown>,
        };
        w.gone.push(mine);
        left();
      });
    });
    const over = run("ai", ["-m", model, "hello"], {}, ctl.signal).then((r) => (last.said = r.err || r.out));
    await Promise.race([sent, over]);
    const mine = w.gone.at(-1);
    if (last.sent && mine) mine.over = over;
  };
  return w;
}
const hourOf = (w: Purse) => w.ledger.filter((x) => x.at > w.now - HOUR).reduce((a, x) => a + x.usd, 0);
const UNKNOWN = "openai/gpt-99";
const spends = (leak: Leak, depth = 6) =>
  exploreAsync<Purse>({
    setup: () => purse(leak),
    actions: [
      { id: "ask:flash", run: (w) => w.ask("z-ai/glm-5.3-flash") },
      { id: "ask:sonnet", run: (w) => w.ask("anthropic/claude-sonnet-5.5") },
      { id: "ask:unknown", run: (w) => w.ask(UNKNOWN) },
      { id: "tars:costs", run: (w) => w.tars(0.02) },
      {
        id: "model:answers",
        run: async (w) => {
          const c = w.gone[0];
          c?.answer();
          await c?.over;
        },
      },
      {
        id: "program:killed",
        run: async (w) => {
          const c = w.gone[0];
          c?.stop();
          await c?.over;
        },
      },
      { id: "hour:passes", run: (w) => void (w.now += HOUR + 1) },
    ],
    depth,
    key: (w) => `${hourOf(w).toFixed(4)}|${w.gone.map((x) => x.most.toFixed(4)).join("+")}|${w.told.some((at) => at > w.now - HOUR)}`,
    check: (w, step) => {
      const out: { id: string; why: string }[] = [];
      const bad = (why: string) => out.push({ id: "OBC-7:CREDIT", why: `${step}: ${why}` });
      if (step.startsWith("ask:") && w.last) {
        const may = hourOf(w) + w.gone.reduce((a, x) => a + x.most, 0);
        if (w.last.sent && may > CEILING + 1e-9) bad(`gone with ${may.toFixed(4)} $ possible of ${CEILING} $`);
        if (w.last.sent && w.last.model === UNKNOWN) bad("a price not known, sent all the same");
        if (!w.last.sent && !w.last.said) bad("refused without a word");
        if (!w.last.sent && w.last.model !== UNKNOWN && !w.told.some((at) => at > w.now - HOUR)) bad("the player not told");
      }
      for (let i = 1; i < w.told.length; i++) if (w.told[i]! - w.told[i - 1]! < HOUR) bad("the player told twice in the hour");
      return out;
    },
    settle: () => {},
  });

// ── a program's questions to TARS: his real agent and his real client, the service played; a turn is several requests ──
const KEY = "sk-or-player-0123456789";
const SONNET = AGENT_MODELS.find((m) => m.id === "anthropic/claude-sonnet-5.5")!;
interface Leaving {
  /** the most the request may cost: a token a byte at least, the prompt written in the provider's cache, the whole answer */
  most: number;
  tars: boolean;
  end(usd: number, r: Response): void;
}
interface Talk {
  now: number;
  ledger: { at: number; usd: number }[];
  gone: Leaving[];
  /** requests left since the step began */
  left: number;
  counted(): number;
  /** the programs under way: how to kill one, its end */
  programs: { kill(): void; over: Promise<unknown>; done: boolean }[];
  tars: ReturnType<typeof obcTars>;
  ask(name: "ai" | "tars"): Promise<void>;
  /** wait until nothing more happens by itself */
  still(): Promise<void>;
}
/** `bypass`: TARS's client asked without the purse, as before 28 Dec 2026 */
function talk(bypass: boolean): Talk {
  const w = { now: 1_000_000, ledger: [], gone: [], left: 0, programs: [] } as unknown as Talk;
  let seen = 0;
  const budget = new Budget(
    () => CEILING,
    () => 0,
    () => w.now,
  );
  const leave = (init: RequestInit | undefined, tars: boolean) => {
    const body = String(init?.body);
    const q = JSON.parse(body) as { max_tokens?: number };
    const most = (new TextEncoder().encode(body).length * SONNET.inUsd * (tars ? 1.25 : 0) + (q.max_tokens ?? 1e9) * SONNET.outUsd) / 1e6;
    w.left++;
    return new Promise<Response>((done, fail) => {
      const over = (usd: number) => {
        w.gone = w.gone.filter((x) => x !== mine);
        w.ledger.push({ at: w.now, usd });
      };
      const mine: Leaving = { most, tars, end: (usd, r) => (over(usd), done(r)) };
      w.gone.push(mine);
      // (cut: the model may have written all it was asked)
      init?.signal?.addEventListener("abort", () => {
        if (!w.gone.includes(mine)) return;
        over(most);
        fail(new DOMException("aborted", "AbortError"));
      });
    });
  };
  const or = new OpenRouter(
    () => KEY,
    (_u, init) => leave(init, true),
    () => SONNET.id,
  );
  if (bypass) {
    const complete = or.complete.bind(or);
    or.complete = (m, t, o = {}) => complete(m, t, { ...o, purse: undefined });
  }
  const credit = new PlayerCredit({
    budget,
    sync: () => {
      budget.add(or.spent - seen);
      seen = or.spent;
    },
    ...{ perHour: () => CEILING, now: () => w.now, tell: () => {} },
    charge: (usd) => void (or.spent += usd),
  });
  w.counted = () => {
    credit.left();
    return budget.lastHour();
  };
  w.tars = obcTars(or);
  w.still = async () => {
    // (each program under way has its request gone, and no other: a loaded machine takes more turns to get there; never: judged as it is)
    for (let i = 0, calm = 0; i < 2000 && calm < 4; i++) {
      await new Promise((r) => setImmediate(r));
      calm = w.programs.length === w.gone.length && w.tars.agent.busy === w.gone.some((x) => x.tars) ? calm + 1 : 0;
    }
  };
  w.ask = async (name) => {
    setBh(w.tars.bh);
    const ctl = new AbortController();
    const run = obcShell(credit, (_q, init) => leave(init, false));
    const p = { kill: () => ctl.abort(), over: Promise.resolve() as Promise<unknown>, done: false };
    p.over = run(name, name === "ai" ? ["-m", SONNET.id, "hello"] : ["how far is Mars?"], {}, ctl.signal).then((r) => {
      p.done = true;
      w.programs = w.programs.filter((x) => x !== p);
      if (r.code !== 0 && !r.err) throw new Error("refused without a word");
    });
    w.programs.push(p);
  };
  return w;
}
const reply = (o: object, usd?: number) => Response.json({ choices: [o], ...(usd === undefined ? {} : { usage: { cost: usd } }) });
const gear = { id: "1", type: "function", function: { name: "controls", arguments: '{"gear":true}' } };
/** what the first request gone is answered */
const ANSWERS: Record<string, (x: Leaving) => void> = {
  answers: (x) => x.end(x.most * 0.4, reply({ message: { content: "Far." }, finish_reason: "stop" }, x.most * 0.4)),
  "answers, its cost not said": (x) => x.end(x.most, reply({ message: { content: "Far." }, finish_reason: "stop" })),
  "calls a tool": (x) => x.end(x.most * 0.4, reply({ message: { content: null, tool_calls: [gear] } }, x.most * 0.4)),
  "is cut by the length": (x) => x.end(x.most * 0.6, reply({ message: { content: "Fa" }, finish_reason: "length" }, x.most * 0.6)),
  refuses: (x) => x.end(0, Response.json({ error: "reasoning is mandatory" }, { status: 400 })),
};
const talks = (bypass: boolean, depth: number) =>
  exploreAsync<Talk>({
    setup: () => talk(bypass),
    actions: [
      { id: "ask:tars", run: (w: Talk) => w.ask("tars") },
      { id: "ask:ai", run: (w: Talk) => w.ask("ai") },
      ...Object.entries(ANSWERS).map(([id, f]) => ({
        id: `model ${id}`,
        run: (w: Talk) => {
          if (w.gone[0]) f(w.gone[0]);
        },
      })),
      { id: "program:killed", run: (w: Talk) => w.programs[0]?.kill() },
      { id: "pilot:stop", run: (w: Talk) => w.tars.agent.stop() },
      { id: "hour:passes", run: (w: Talk) => void (w.now += HOUR + 1) },
    ].map((a) => ({
      id: a.id,
      run: async (w: Talk) => {
        w.left = 0;
        await a.run(w);
        await w.still();
      },
    })),
    depth,
    key: (w) => {
      const spent = w.ledger.filter((x) => x.at > w.now - HOUR).reduce((a, x) => a + x.usd, 0);
      return `${spent.toFixed(4)}|${w.gone.map((x) => (x.tars ? "t" : "") + x.most.toFixed(4)).join("+")}|${w.programs.length}|${w.tars.agent.busy}`;
    },
    check: (w, step) => {
      const out: { id: string; why: string }[] = [];
      const bad = (why: string) => out.push({ id: "OBC-7:CREDIT", why: `${step}: ${why}` });
      const spent = w.ledger.filter((x) => x.at > w.now - HOUR).reduce((a, x) => a + x.usd, 0);
      const may = spent + w.gone.reduce((a, x) => a + x.most, 0);
      if (may > CEILING + 1e-9) bad(`${may.toFixed(4)} $ possible of ${CEILING} $`);
      if (w.counted() < spent - 1e-9) bad(`${w.counted().toFixed(4)} $ counted of ${spent.toFixed(4)} $ spent`);
      if (w.gone.filter((x) => x.tars).length > 1) bad("two turns of TARS at once");
      if (w.tars.agent.busy !== w.gone.some((x) => x.tars)) bad("TARS busy with nothing asked, or asking while not");
      return out;
    },
    settle: () => {},
  });

describe("the player's credit, spent by its programs (OBC-7)", () => {
  const kept = openRouterKey.get;
  const page = setBh(undefined);
  afterAll(page);
  const withKey = async <T>(run: () => Promise<T>) => {
    openRouterKey.get = () => "sk-or-player-0123456789";
    try {
      return await run();
    } finally {
      openRouterKey.get = kept;
    }
  };

  test("in every order of programs, TARS's costs, answers, kills and hours: never past the ceiling", async () => {
    const r = await withKey(() => spends("none"));
    expect(r.thrown).toEqual([]);
    expect(r.counterexamples).toEqual([]);
    expect([...r.reached.keys()].some((k) => k.includes("+"))).toBe(true);
    console.log(`  credit: ${r.states} states, ${r.transitions} transitions, ${Math.round(r.ms)} ms`);
  });

  test("in every order of questions to TARS, his steps, retries, cuts and kills: counted and set aside never past the ceiling", async () => {
    const r = await withKey(() => talks(false, Number(process.env.OBC_TALK_DEPTH ?? 7)));
    expect(r.thrown).toEqual([]);
    expect(r.counterexamples).toEqual([]);
    expect([...r.reached.keys()].some((k) => k.includes("+"))).toBe(true);
    console.log(`  tars: ${r.states} states, ${r.transitions} transitions, ${Math.round(r.ms)} ms`);
  });

  test("seen: TARS asked for a program without its purse, a question cut left uncounted (the bypass of 28 Dec 2026)", async () => {
    const r = await withKey(() => talks(true, 3));
    const why = r.counterexamples.map((c) => `${c.invariant} ${c.path.join(" → ")}: ${c.why}`);
    // (both ways the money went: requests leaving past the ceiling, one cut counted for nothing)
    expect(why.some((x) => /^OBC-7:CREDIT .*possible of/.test(x))).toBe(true);
    expect(why.some((x) => /^OBC-7:CREDIT .*counted of/.test(x))).toBe(true);
  });

  test("seen: a call not set aside while it runs, a count apart from TARS's, a cost not counted", async () => {
    for (const leak of ["no-hold", "apart", "free"] as const) {
      const r = await withKey(() => spends(leak, 3));
      expect(
        r.counterexamples.map((c) => c.invariant),
        leak,
      ).toContain("OBC-7:CREDIT");
    }
  });
});
