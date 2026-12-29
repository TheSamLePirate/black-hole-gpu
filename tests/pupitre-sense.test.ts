// The Circuit Playground panel on the game's own controller (docs/PLAN-PUPITRE-CPX.md): the nine craft flown by their real frame, their
// figures read by the on-board computer's telemetry (src/obc/sim-adapter.ts), the mode, the pages, the events. And what a contact asks: the
// game's real tools, their arguments checked as TARS's are.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { type GameHost, gameTools } from "../src/ai/game-tools";
import { checkArgs } from "../src/ai/tool-schema";
import { droneApi } from "../src/drone/api";
import { CHALLENGES } from "../src/game/challenges";
import { ourGroundPose, ourOrbitPose } from "../src/game/place";
import { heliApi } from "../src/heli/api";
import { createSimObcAdapter } from "../src/obc/sim-adapter";
import { CRAFT_PAGES } from "../src/pupitre/crafts";
import { type DemoCraft, demoView } from "../src/pupitre/demo";
import { Paint } from "../src/pupitre/draw";
import { EVENTS, type EventId, eventsBetween } from "../src/pupitre/events";
import { MODE_LINES, pagesNow } from "../src/pupitre/modes";
import { type PageState, senseView } from "../src/pupitre/sense";
import type { Act, PupitreMode, View } from "../src/pupitre/view";
import { issStart } from "../src/system/iss";
import { setGroundRelief } from "../src/system/our-surface";
import { VESSEL_IDS, type VesselId } from "../src/vessels";
import { flight, overPlace, resetFlights, type Run, TRANQUILITY } from "./helpers/flight";
import { EDWARDS, loadEdwardsData, WORLDS } from "./verify/flight-world";

const PAGE: PageState = { title: false, menu: false, paused: false, photo: false, inRoom: false, players: 0 };
const GROUND_M = 700;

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
    if (v === "a320") run.c.switchVessel("a320");
    run.fly(1);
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
function reader(run: Run) {
  const obc = createSimObcAdapter({
    camera: run.c,
    sim: { time: 0 } as never,
    settings: run.s,
    tools: { status: () => ({ soi: "earth", altKm: 1, orbit: null, speed: 0, target: null }) } as never,
    voice: { say: () => {} } as never,
    isFrozen: () => false,
    lastDt: () => 1 / 60,
    gameTools: () => [],
  });
  let s = 0;
  return (p: Partial<PageState> = {}): View => senseView(run.c, run.s, obc.sampleTelemetry(), { ...PAGE, ...p }, (s += 0.05));
}
/** the Ranger in front of the station's port, by hand */
function byIss(dist: number): Run {
  resetFlights();
  const P = issStart(0, dist)!;
  return flight({ X: P.X, fwd: P.fwd, up: P.up, vel: P.vel } as never, false, "ranger");
}
const byIssMode = (dist: number) => {
  const run = byIss(dist);
  run.fly(0.3);
  return reader(run)().mode;
};
const drawn = (v: View) => {
  for (const p of pagesNow(v).pages) {
    const P = new Paint();
    p.draw(P, v);
    expect([v.t.vessel_id, v.mode, p.id, P.ring.some((x) => x > 0)]).toEqual([v.t.vessel_id, v.mode, p.id, true]);
  }
};

beforeAll(loadEdwardsData);
afterAll(resetFlights);

describe("the panel on the real controller", () => {
  test("each craft flown: its own pages, each drawing its real figures", () => {
    for (const id of [...VESSEL_IDS, "drone"] as VesselId[]) {
      const run = start(id);
      run.fly(0.3);
      const v = reader(run)();
      expect([v.t.vessel_id, v.t.activity, MODE_LINES[v.mode].own]).toEqual([id, "flight", undefined]);
      drawn(v);
      const own = CRAFT_PAGES[id].pages(v).map((p) => p.id);
      expect(
        pagesNow(v)
          .pages.map((p) => p.id)
          .slice(-own.length),
      ).toEqual(own);
    }
  }, 60_000);

  test("the modes, from what is really under way", () => {
    const run = start("f35");
    const read = reader(run);
    expect(read().mode).toBe("cruise");
    expect(read({ title: true }).mode).toBe("title");
    expect(read({ paused: true }).mode).toBe("pause");
    run.c.tankerStart({ near: true });
    run.fly(0.5);
    let v = read();
    expect([v.mode, v.x.basket !== null]).toEqual(["refuel", true]);
    expect(Math.abs(v.x.basket!.right) + Math.abs(v.x.basket!.up)).toBeGreaterThan(0);
    drawn(v);

    const loop = start("f35");
    loop.c.aeroStart("loop", "demo");
    loop.fly(1);
    v = reader(loop)();
    expect([v.mode, v.x.figure !== null]).toEqual(["aerobatics", true]);
    drawn(v);

    const gates = start("f35");
    const def = CHALLENGES.find((x) => x.kind === "gates")!;
    gates.c.challengeStart(def);
    v = reader(gates)();
    expect([v.mode, v.x.goal?.step, (v.x.goal?.steps ?? 0) > 1, v.x.goal?.state]).toEqual(["challenge", 0, true, "on"]);
    drawn(v);

    const lesson = start("f35");
    lesson.c.courseStart("first", "guided");
    lesson.fly(0.2);
    v = reader(lesson)();
    expect([v.mode, v.x.goal?.state, (v.x.goal?.steps ?? 0) > 1]).toEqual(["school", "on", true]);
    drawn(v);

    const race = start("drone");
    race.c.droneRaceStart("bourget");
    v = reader(race)();
    expect([v.mode, v.x.goal?.step, (v.x.goal?.steps ?? 0) > 5]).toEqual(["race", 0, true]);
    drawn(v);
  }, 60_000);

  test("docked by hand: the port's page comes near the station, its light goes the way the port does", () => {
    const run = byIss(60);
    const read = reader(run);
    run.fly(0.3);
    const v = read();
    expect([v.mode, v.t.systems.autopilot, pagesNow(v).pages[0]!.id]).toEqual(["docking", "none", "port"]);
    expect(Math.abs(v.x.port!.range - 60)).toBeLessThan(5);
    drawn(v);
    // (pushed right, then up, by its thrusters: the port goes left, then down)
    for (const [k, way] of [
      ["tx", "right"],
      ["ty", "up"],
    ] as const) {
      const was = read().x.port![way];
      const own = run.c.pilotInput.bind(run.c);
      run.c.pilotInput = (pad) => ({ ...own(pad), [k]: 1 });
      run.fly(3);
      run.c.pilotInput = own;
      expect([k, read().x.port![way] < was - 0.3]).toEqual([k, true]);
    }
    expect(byIssMode(400)).not.toBe("docking");
  }, 60_000);

  test("on foot: the light leads back to the hatch, the walk done by it alone", () => {
    for (const v of ["ranger", "lander"] as VesselId[]) {
      resetFlights();
      const run = flight(ourGroundPose("moon", TRANQUILITY.lat, TRANQUILITY.lon, 0), true, v);
      const ch = run.c.character;
      expect(ch.disembark()).toBeNull();
      const walk = (fwd: number, right: number, s: number) => {
        ch.move(fwd, right, s, false);
        for (let i = 0; i < s * 60; i++) ch.step(1 / 60, run.c.time, null);
      };
      const read = reader(run);
      expect([read().mode, read().x.craft?.reach]).toEqual(["foot", true]);
      walk(0.8, 0.6, 12);
      const far = read().x.craft!;
      expect([v, far.reach, far.m > 10]).toEqual([v, false, true]);
      let n = 0;
      for (; n < 60 && !read().x.craft!.reach; n++) {
        const a = (read().x.craft!.deg * Math.PI) / 180;
        walk(Math.cos(a), Math.sin(a), 0.5);
      }
      // (straight to it: no longer a way back than the way out, a little to turn)
      expect([v, n < 32, read().x.craft!.reach]).toEqual([v, true, true]);
    }
  }, 60_000);

  test("the board tilted flies the craft: the stick's own way, the bank it asks", () => {
    const run = start("f35");
    const bank = () => (run.c.attitudeNow()!.bank * 180) / Math.PI;
    const was = bank();
    run.c.padControls.panel = () => ({ pitch: 0, roll: 0.6 });
    // (the page's frame reads the player's hands before it flies: controller/lens.ts)
    run.c.padControls.read();
    run.fly(1.5);
    const right = bank() - was;
    run.c.padControls.panel = null;
    run.c.padControls.read();
    expect(right).toBeGreaterThan(8);
  }, 30_000);

  test("everything a contact asks of a tool is a tool the game has, its arguments taken", () => {
    const tools = gameTools({ log: () => [] } as unknown as GameHost);
    const check = (a: Act, v: View) => {
      if (!("tool" in a.do)) return;
      const { tool: name, args } = a.do;
      const tool = tools.find((t) => t.name === name);
      expect([a.name.en, tool?.name]).toEqual([a.name.en, name]);
      const x = args(v);
      if (x) expect([a.name.en, checkArgs(tool!, x)]).toMatchObject([a.name.en, { ok: true }]);
    };
    let n = 0;
    for (const id of [...Object.keys(CRAFT_PAGES), "photo-drone"] as DemoCraft[])
      for (const mode of ["cruise", "launch", "entry"] as PupitreMode[])
        for (const s of [0, 3, 7]) {
          const v = demoView(id, s, mode);
          const L = CRAFT_PAGES[v.t.vessel_id as VesselId];
          for (const a of [...Object.values(L.pads), ...L.pages(v).flatMap((p) => [p.a, p.less, p.more])]) if (a) check(a, v), n++;
        }
    expect(n).toBeGreaterThan(300);
  });
});

describe("what just happened", () => {
  const base = (craft: DemoCraft, mode: PupitreMode) => {
    const v = demoView(craft, 3, mode);
    return { ...v, x: { ...v.x } };
  };
  /** each event: the craft, the mode, the reading before and after */
  const CASES: Record<EventId, [DemoCraft, PupitreMode, (v: View) => void, (v: View) => void]> = {
    gearDown: ["f35", "cruise", (v) => (v.t.systems.gear = 0.9), (v) => (v.t.systems.gear = 1)],
    gearUp: ["f35", "cruise", (v) => (v.t.systems.gear = 0.1), (v) => (v.t.systems.gear = 0)],
    lock: ["f35", "combat", (v) => (v.t.jet!.lock = null), (v) => (v.t.jet!.lock = "x")],
    armed: ["drone", "cruise", (v) => (v.t.drone!.armed = false), () => {}],
    disarmed: ["drone", "cruise", () => {}, (v) => (v.t.drone!.armed = false)],
    joined: ["f35", "cruise", (v) => (v.x.players = 2), (v) => (v.x.players = 3)],
    left: ["f35", "cruise", (v) => (v.x.players = 3), (v) => (v.x.players = 2)],
    liftoff: ["a320", "cruise", (v) => (v.t.flight.on_ground = true), () => {}],
    touchdown: ["a320", "cruise", () => {}, (v) => (v.t.flight.on_ground = true)],
    loaded: ["h145", "cruise", (v) => (v.t.helicopter!.load = null), () => {}],
    released: ["h145", "cruise", () => {}, (v) => (v.t.helicopter!.load = null)],
    aboard: ["f35", "foot", () => {}, (v) => (v.mode = "ground")],
    boosters: [
      "shuttle",
      "launch",
      (v) => Object.assign(v.t.shuttle!, { phase: "climb", stage: "one" }),
      (v) => Object.assign(v.t.shuttle!, { phase: "climb", stage: "two" }),
    ],
    cutoff: ["shuttle", "launch", () => {}, (v) => (v.t.shuttle!.engine_power_pct = 0)],
    contact: ["f35", "refuel", (v) => (v.x.basket!.contact = false), (v) => (v.x.basket!.contact = true)],
    undocked: ["ranger", "cruise", (v) => (v.t.space!.docked_to = "endurance"), () => {}],
    docked: ["ranger", "cruise", () => {}, (v) => (v.t.space!.docked_to = "endurance")],
    world: ["ranger", "cruise", () => {}, (v) => (v.t.body = "miller")],
    step: ["f35", "school", (v) => (v.x.goal!.step = 1), (v) => (v.x.goal!.step = 2)],
    hit: ["f35", "combat", () => {}, (v) => (v.t.jet!.damage = 0.4)],
    ejected: ["f35", "cruise", () => {}, (v) => (v.mode = "ejected")],
    lost: ["f35", "school", () => {}, (v) => (v.x.goal!.state = "lost")],
    won: ["f35", "school", () => {}, (v) => (v.x.goal!.state = "won")],
  };
  const pair = (id: EventId) => {
    const [craft, mode, a, b] = CASES[id];
    const [x, y] = [base(craft, mode), base(craft, mode)];
    for (const v of [x, y]) v.t.position.height_over_ground_m = 50;
    a(x);
    b(y);
    return [x, y] as const;
  };

  test("each event seen from its two readings, no other with it, and none when nothing changed", () => {
    for (const id of Object.keys(EVENTS) as EventId[]) {
      const [a, b] = pair(id);
      expect([id, eventsBetween(a, b)]).toEqual([id, [id]]);
      expect([id, eventsBetween(b, b)]).toEqual([id, []]);
    }
  });

  test("another craft, a player followed: a cut, not an event; placed high from the ground: no lift-off", () => {
    const [a, b] = pair("touchdown");
    expect(eventsBetween(a, { ...b, t: { ...b.t, vessel_id: "f35" } })).toEqual([]);
    expect(eventsBetween(a, { ...b, t: { ...b.t, activity: "passenger" } })).toEqual([]);
    const [g, up] = pair("liftoff");
    up.t.position.height_over_ground_m = 3000;
    expect(eventsBetween(g, up)).toEqual([]);
  });

  test("each is a drawing that comes and goes: something in its middle, the page whole at its end", () => {
    for (const [id, E] of Object.entries(EVENTS)) {
      const at = (k: number) => {
        const p = new Paint();
        E.draw(p, k);
        return Math.max(...p.ring);
      };
      expect([id, Math.max(at(0.2), at(0.4), at(0.6)) > 60, at(0.999) < 40, E.s <= 2]).toEqual([id, true, true, true]);
    }
  });
});
