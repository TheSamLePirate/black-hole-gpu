// PLAN-DRONE-SIM-AAA DS10: a drone race in the game — the real controller (helpers/flight.ts): the race begun by __bh.drone (the
// panel's and TARS's same handle), the drone set down behind the course's start gate, the demonstration flying three laps through the
// radio, the laps timed, the ghost kept and played, the board left to the pilot's own laps; a stick or ⌫ hands the demonstration back,
// the relaunch starts the race again, leaving the drone ends it; the gates solid.
import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { droneExtraSolids } from "../src/controller/droneflight";
import { keptGhost, lapSaid, missSaid, raceBoards } from "../src/controller/dronerace";
import { droneApi } from "../src/drone/api";
import { courseAside, courseById, DRONE_COURSES, placeCourse } from "../src/drone/courses";
import { GATE_BAR, gateColliders } from "../src/drone/gate-model";
import { anchorAt } from "../src/drone/flight";
import { type GateFrame, gateFrame } from "../src/drone/race";
import { sphereContact, newContact } from "../src/drone/colliders";
import { ourGroundPose } from "../src/game/place";
import { bodyFixedOf, setGroundRelief } from "../src/system/our-surface";
import { osdModel, raceOsd } from "../src/ui/drone-osd";
import { unitsFor } from "../src/ui/unitsys";
import { flight, resetFlights } from "./helpers/flight";
import { cartToGeodetic, WGS84_A, WGS84_F } from "../src/system/ellipsoid";

const D = Math.PI / 180;
// (the browser's storage, for the board and the ghost kept)
const mem = new Map<string, string>();
const realLs = (globalThis as { localStorage?: unknown }).localStorage;
beforeAll(() => {
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
    removeItem: (k: string) => void mem.delete(k),
  };
});
afterEach(() => {
  resetFlights();
  mem.clear();
});
afterAll(() => {
  setGroundRelief("earth", null);
  (globalThis as { localStorage?: unknown }).localStorage = realLs;
});

const pad = (o: Partial<{ roll: number; pitch: number; yaw: number; throttle: number }> = {}) => ({
  roll: 0,
  pitch: 0,
  yaw: 0,
  throttle: 0,
  climb: 0,
  gimbal: 0,
  pressed: [] as never[],
  ...o,
});

/** the 5″ taken at Edwards (a flat ground everywhere: 702 m) */
function taken() {
  setGroundRelief("earth", () => 702);
  const g = ourGroundPose("earth", 34.905, -117.884, 0);
  const run = flight({ ...g, landed: g.landed }, false, "f35");
  run.c.s.wind = 0;
  run.c.onJetStart = () => {};
  run.fly(0.2);
  const d = droneApi(run.c);
  return { run, d };
}

const M = unitsFor({ units: "metric" } as never);

describe("a drone race in the game (DS10)", () => {
  test("no drone flown: no race; the courses listed with their laps, gates and gold lap", () => {
    const { d } = taken();
    expect(d.race("bourget")).toMatch(/no drone/i);
    expect(d.demo(true)).toMatch(/no drone/i);
    const L = d.races();
    expect(L.map((c) => c.id)).toEqual(DRONE_COURSES.map((c) => c.id));
    for (const c of L) {
      expect(c.laps).toBe(3);
      expect(c.gates).toBeGreaterThanOrEqual(5);
      expect(c.best).toBeNull();
    }
  });

  test("begun: the drone set down behind the start gate, disarmed, a fresh pack; the race waiting at its line", () => {
    const { run, d } = taken();
    d.fly();
    run.fly(0.5);
    expect(d.race("nowhere")).toMatch(/no such course/i);
    expect(d.race("bourget")).toMatch(/start gate/i);
    run.fly(0.2);
    const st = d.state()!;
    const C = courseById("bourget")!;
    expect(st.armed).toBe(false);
    expect(st.onGround).toBe(true);
    // (where the course says, on the WGS84 Earth)
    const dn = (st.lat - C.start.lat) * D * 6.371e6,
      de = (st.lon - C.start.lon) * D * 6.371e6 * Math.cos(C.start.lat * D);
    expect(Math.hypot(dn, de)).toBeLessThan(0.5);
    expect(Math.abs(((st.headingDeg - C.start.hdg + 540) % 360) - 180)).toBeLessThan(2);
    const r = st.race!;
    expect([r.course, r.status, r.lap, r.laps, r.gate, r.gates, r.ready, r.demo]).toEqual(["bourget", "wait", 1, 3, 0, 6, true, false]);
    expect(r.ghost).toBeNull();
    // (its OSD: to the start gate)
    expect(osdModel(run.c.droneOsdState()!, M).race).toMatch(/START GATE/);
  });

  test("the demonstration: armed by its switch, three laps through every gate, the time to the hundredth; the ghost kept, the board left empty", () => {
    const { run, d } = taken();
    d.fly();
    run.fly(0.5);
    d.race("bourget");
    // (Betaflight's boot grace after the set-down: the demonstration waits for it, then arms)
    expect(d.demo(true)).toMatch(/demonstration/i);
    run.c.dronePadOut = pad();
    let lowest = Infinity;
    let started = false;
    run.fly(220, () => {
      const s = d.state()!;
      if (s.race?.status === "run") started = true;
      if (started && s.agl !== null) lowest = Math.min(lowest, s.agl);
      return s.race?.status === "done";
    });
    const st = d.state()!;
    const r = st.race!;
    expect(r.status).toBe("done");
    expect(r.lapTimes.length).toBe(3);
    // (some 300 m, six turns, the demonstration's prudent line: under a minute)
    for (const l of r.lapTimes) {
      expect(l).toBeGreaterThan(20);
      expect(l).toBeLessThan(60);
    }
    // (the same line each lap: the ghost's worth)
    expect(Math.max(...r.lapTimes) - Math.min(...r.lapTimes)).toBeLessThan(2);
    expect(run.msgs.some((m) => /missed/i.test(m))).toBe(false);
    expect(run.msgs.some((m) => /^Go/.test(m))).toBe(true);
    expect(run.msgs.filter((m) => /^Lap \d/.test(m)).length).toBe(3);
    expect(run.msgs.some((m) => /^Finished/.test(m))).toBe(true);
    expect(lowest).toBeGreaterThan(0.4);
    expect(st.hits.count).toBe(0);
    // (the fastest lap's ghost kept for the course; the demonstration's laps not on the board)
    const g = keptGhost("bourget")!;
    expect(g.lap).toBeCloseTo(Math.min(...r.lapTimes), 6);
    expect(raceBoards().bourget ?? []).toEqual([]);
    // (its last lap, against the best kept before it — the ghost of the faster of the first two)
    expect(r.last).toBeCloseTo(r.lapTimes[2]!, 6);
    expect(r.delta).toBeCloseTo(r.lapTimes[2]! - Math.min(r.lapTimes[0]!, r.lapTimes[1]!), 6);
    expect(osdModel(run.c.droneOsdState()!, M).race).toMatch(/FINISH/);
  }, 60_000);

  test("the ghost flies where the drone flew: started again, the demonstration's drone and its ghost together", () => {
    const { run, d } = taken();
    d.fly();
    run.fly(0.5);
    d.race("bourget");
    d.demo(true);
    run.c.dronePadOut = pad();
    run.fly(90, () => (d.state()!.race?.lapTimes.length ?? 0) >= 1);
    expect(d.state()!.race!.lapTimes.length).toBe(1);
    // (the second lap: the first lap's ghost flying already, this lap recorded in its turn)
    run.fly(2);
    expect(d.state()!.race!.ghost).not.toBeNull();
    // (a tape of its own: the 2 s since the line, 30 a second — not the first lap's carried on)
    expect(run.c.droneRace!.rec!.count).toBeGreaterThan(50);
    expect(run.c.droneRace!.rec!.count).toBeLessThan(75);
    // (the relaunch: the race again from its line, the ghost kept)
    d.relaunch();
    const w = d.state()!.race!;
    expect([w.status, w.lapTimes.length]).toEqual(["wait", 0]);
    let n = 0,
      far = 0;
    run.fly(90, () => {
      const s = d.state()!;
      const R = s.race!;
      if (R.status === "run" && R.ghost && R.clock > 0.5) {
        const [x, y, z] = R.ghost;
        const g = cartToGeodetic(WGS84_A, WGS84_F, [x, y, z]);
        const dn = (g.lat / D - s.lat) * D * 6.371e6,
          de = (g.lon / D - s.lon) * D * 6.371e6 * Math.cos(s.lat * D);
        far = Math.max(far, Math.hypot(dn, de, g.h - s.h));
        n++;
      }
      return R.lapTimes.length >= 1;
    });
    expect(n).toBeGreaterThan(100);
    // (the same pilot on the same line: within a few metres of its ghost all the lap)
    expect(far).toBeLessThan(4);
  }, 60_000);

  test("a stick touched hands the demonstration back (the throttle where it held it); ⌫ too; the race goes on", () => {
    const { run, d } = taken();
    d.fly();
    run.fly(0.5);
    d.race("bourget");
    d.demo(true);
    run.c.dronePadOut = pad();
    run.fly(12, () => d.state()!.race?.status === "run");
    expect(d.state()!.race!.status).toBe("run");
    run.fly(1);
    run.c.dronePadOut = pad({ roll: 0.4 });
    run.fly(1 / 30);
    expect(d.state()!.race!.demo).toBe(false);
    expect(run.msgs.some((m) => /your controls/i.test(m))).toBe(true);
    // (the throttle where the demonstration held it — about the hover —, not dropped to nothing)
    expect(run.c.pilot.throttle).toBeGreaterThan(0.15);
    expect(d.state()!.onGround).toBe(false);
    expect(d.state()!.race!.status).toBe("run");
    // (⌫: the demonstration among the automatisms let go)
    run.c.dronePadOut = pad();
    d.demo(true);
    expect(d.state()!.race!.demo).toBe(true);
    const let_ = run.c.releaseFlight();
    expect(let_).toContain("the demonstration");
    expect(d.state()!.race!.demo).toBe(false);
    expect(d.state()!.race!.status).toBe("run");
  }, 60_000);

  test("the controller's own guards: no drone, no race; the demonstration asked twice is the same; let go when off, nothing moves", () => {
    const { run, d } = taken();
    // (the controller's action itself — __bh's checks first —: no drone flown, refused)
    expect(run.c.droneRaceStart("bourget")).toMatch(/fly the drone first/i);
    expect(run.c.droneRace ?? null).toBeNull();
    d.fly();
    run.fly(0.5);
    d.race("bourget");
    // (off and asked off: nothing handed back — the throttle as it is)
    run.c.pilot.throttle = 0.42;
    expect(d.demo(false)).toMatch(/you fly/i);
    expect(run.c.pilot.throttle).toBe(0.42);
    expect(d.demo(true)).toMatch(/flown for you/i);
    const P = run.c.droneRace!.demo;
    // (the run's laps the demonstration's from now: off the board even if it started before)
    expect(run.c.droneRace!.byDemo).toBe(true);
    expect(d.demo(true)).toMatch(/flies the course/i);
    expect(run.c.droneRace!.demo).toBe(P);
  });

  test("the race left during the demonstration: the throttle handed back where it held it; the gates solid only while it runs", () => {
    const { run, d } = taken();
    d.fly();
    run.fly(0.5);
    d.race("bourget");
    d.demo(true);
    run.c.dronePadOut = pad();
    run.fly(14, () => d.state()!.race?.status === "run");
    run.fly(1);
    const F = run.c.droneRun!.flight;
    // (its six gates' solids — two posts, two bars each — with the drone's flight)
    expect(droneExtraSolids.get(F)?.(F, 1e5).length).toBe(24);
    const held = run.c.droneRace!.demoThr!;
    expect(held).toBeGreaterThan(0.15);
    expect(d.race(null)).toMatch(/race left/i);
    expect(run.c.pilot.throttle).toBeCloseTo(held, 9);
    expect(droneExtraSolids.has(F)).toBe(false);
  }, 60_000);

  test("a stick touched: this frame's radio throttle already the demonstration's, not the keys' nothing", () => {
    const { run, d } = taken();
    d.fly();
    run.fly(0.5);
    d.race("bourget");
    d.demo(true);
    run.c.dronePadOut = pad();
    run.fly(14, () => d.state()!.race?.status === "run");
    run.fly(1);
    run.c.dronePadOut = pad({ roll: 0.4 });
    run.fly(1 / 30);
    const R = run.c.droneRun!;
    expect(R.radio.throttle).toBeCloseTo(2 * run.c.pilot.throttle - 1, 6);
    expect(R.radio.throttle).toBeGreaterThan(-0.7);
  }, 60_000);

  test("the demonstration arms from any throttle the player left: its own sticks centred, its throttle down", () => {
    const { run, d } = taken();
    d.fly();
    run.fly(0.5);
    d.race("bourget");
    // (the keys' throttle left high, the pad untouched)
    run.c.dronePadOut = pad();
    run.fly(0.1);
    run.c.pilot.throttle = 0.6;
    d.demo(true);
    run.fly(8, () => d.state()!.armed);
    expect(d.state()!.armed).toBe(true);
  }, 60_000);

  test("its gates not on the ground yet: not ready, the demonstration waits armed — no gate flown at a guessed height", () => {
    const C = courseById("bourget")!;
    const { run, d } = taken();
    // (the relief unknown under the course's gates only — the rest of the ground read)
    const holes = C.gates.map((g) => bodyFixedOf("earth", g.lat, g.lon, 0));
    let hide = true;
    setGroundRelief("earth", (p: ArrayLike<number>) =>
      hide && holes.some((h) => Math.hypot(p[0]! - h[0]!, p[1]! - h[1]!, p[2]! - h[2]!) < 3) ? Number.NaN : 702,
    );
    d.fly();
    run.fly(0.5);
    d.race("bourget");
    d.demo(true);
    run.c.dronePadOut = pad();
    run.fly(6);
    expect(d.state()!.race!.ready).toBe(false);
    expect(d.state()!.race!.status).toBe("wait");
    hide = false;
    run.fly(0.2);
    expect(d.state()!.race!.ready).toBe(true);
  }, 60_000);

  test("the race's objects about the view: its gates — the next lit, each mesh made once —, its ghost while it runs; none without a race", () => {
    const { run, d } = taken();
    const made: string[] = [];
    const meshes = { hasDynamic: (k: string) => made.includes(k), setDynamicMesh: (k: string) => void made.push(k) };
    expect(run.c.droneRaceObjects(run.c, meshes)).toEqual([]);
    d.fly();
    run.fly(0.5);
    d.race("bourget");
    run.fly(0.2);
    const o = run.c.droneRaceObjects(run.c, meshes);
    expect(o.map((x) => x.id as string)).toEqual([0, 1, 2, 3, 4, 5].map((i) => `race:bourget:${i}:${i === 0 ? "next" : "gate"}`));
    run.c.droneRaceObjects(run.c, meshes);
    expect(made.length).toBe(6);
    // (their axes the camera's: unit, the gate's right turned left)
    for (const x of o) for (const a of x.axes) expect(Math.hypot(...a)).toBeCloseTo(1, 6);
    // (a ghost kept, the race running: its drone's model drawn where the tape says)
    d.demo(true);
    run.c.dronePadOut = pad();
    run.fly(90, () => (d.state()!.race?.lapTimes.length ?? 0) >= 1);
    run.fly(2);
    const o2 = run.c.droneRaceObjects(run.c, meshes);
    const g = o2.find((x) => x.id.startsWith("gis:race-ghost:"));
    expect(g).toBeDefined();
    expect(made.filter((k) => k.startsWith("gis:race-ghost:")).length).toBe(1);
    expect(o2.length).toBe(7);
  }, 60_000);

  test("a gate missed in the game: said — which, by how much, which side —, still to pass", () => {
    const { run, d } = taken();
    d.fly();
    run.fly(0.5);
    d.race("bourget");
    d.mode("angle");
    run.fly(5.5);
    d.arm(true);
    run.fly(0.2);
    // biome-ignore lint/suspicious/noExplicitAny: the test's own pilot
    const { RacePilot } = require("../src/drone/racepilot") as any;
    const R = run.c.droneRun!;
    const P = new RacePilot(R.flight.fc.config);
    const radio = { roll: 0, pitch: 0, yaw: 0, throttle: -1, switches: { ...R.radio.switches }, link: true };
    // (once started, the pilot aimed 3.5 m right of the next gate: through its plane beside it)
    run.fly(40, () => {
      const race = run.c.droneRace!;
      const F = run.c.droneRun!.flight;
      const fr = race.frames!;
      const k = race.judge.next;
      const G = fr[k]!;
      const off = race.judge.status === "run" ? 3.5 : 0;
      const gate = { ...G, c: [0, 1, 2].map((i) => G.c[i]! + G.r[i]! * off) };
      const g = F.geodetic();
      P.fly(
        {
          p: F.position(),
          v: F.velocity(),
          axes: F.axes(),
          lat: g.lat,
          lon: g.lon,
          gate,
          after: fr[(k + 1) % fr.length],
          agl: F.heightOverGround() ?? undefined,
        },
        1 / 30,
        radio,
      );
      run.c.dronePadOut = pad({ roll: radio.roll, pitch: radio.pitch, yaw: radio.yaw, throttle: (radio.throttle + 1) / 2 });
      return run.msgs.some((m) => /missed/.test(m));
    });
    const m = run.msgs.find((x) => /missed/.test(x))!;
    expect(m).toMatch(/^Gate 2\/6 missed · \d+\.\d m right — turn back for it$/);
    expect(d.state()!.race!.gate).toBe(1);
    // (counted: the lessons' clean mark reads it — DS10b, controller/dronelesson.ts)
    expect(run.c.droneRace!.misses).toBe(1);
  }, 60_000);

  test("a photo drone races, its demonstration refused; leaving the drone ends its race", () => {
    const { run, d } = taken();
    d.fly();
    run.fly(0.5);
    run.c.s.dronePreset = "photo-250";
    d.relaunch();
    run.fly(0.2);
    expect(d.race("champ-de-mars")).toMatch(/start gate/i);
    expect(d.demo(true)).toMatch(/photo drone/i);
    expect(d.state()!.race!.demo).toBe(false);
    expect(d.race(null)).toMatch(/race left/i);
    expect(d.state()!.race).toBeNull();
    d.race("bourget");
    // (⇧X: the race again from its line, whatever it was at)
    const begun = run.c.droneRace!;
    d.relaunch();
    expect(run.c.droneRace).not.toBe(begun);
    expect(run.c.droneRace!.course).toBe(begun.course);
    expect(run.c.switchVessel("f35")).toBeFalsy();
    expect(run.c.droneRace ?? null).toBeNull();
  });

  test("the pilot's own laps go on the board, the fastest first, with the drone that flew them", () => {
    const { run, d } = taken();
    d.fly();
    run.fly(0.5);
    d.race("bourget");
    d.mode("angle");
    // (the demonstration asked and let go before the start: the pilot's laps his own)
    d.demo(true);
    d.demo(false);
    // (the pilot flies with the pad, the demonstration's pilot's sticks in his hands — a hand-held RacePilot)
    run.fly(5.5);
    d.arm(true);
    run.fly(0.2);
    expect(d.state()!.armed).toBe(true);
    // biome-ignore lint/suspicious/noExplicitAny: the test's own pilot
    const { RacePilot } = require("../src/drone/racepilot") as any;
    const R = run.c.droneRun!;
    const P = new RacePilot(R.flight.fc.config);
    const radio = { roll: 0, pitch: 0, yaw: 0, throttle: -1, switches: { ...R.radio.switches }, link: true };
    let tainted = false;
    run.fly(220, () => {
      const race = run.c.droneRace!;
      const F = run.c.droneRun!.flight;
      const fr = race.frames!;
      const k = race.judge.next;
      const g = F.geodetic();
      P.fly(
        {
          p: F.position(),
          v: F.velocity(),
          axes: F.axes(),
          lat: g.lat,
          lon: g.lon,
          gate: fr[k],
          after: fr[(k + 1) % fr.length],
          agl: F.heightOverGround() ?? undefined,
        },
        1 / 30,
        radio,
      );
      run.c.dronePadOut = pad({ roll: radio.roll, pitch: radio.pitch, yaw: radio.yaw, throttle: (radio.throttle + 1) / 2 });
      // (the demonstration asked during the second lap — the pilot's sticks hand it back at once —: that lap off the board)
      if (race.judge.laps.length === 1 && !tainted) {
        tainted = true;
        d.demo(true);
      }
      return race.judge.laps.length >= 3;
    });
    const L = run.c.droneRace!.judge.laps;
    const B = raceBoards().bourget!;
    expect(B.map((b) => b.lap).sort()).toEqual([L[0]!, L[2]!].sort());
    expect(B[0]!.lap).toBeLessThanOrEqual(B[1]!.lap);
    expect(B[0]!.craft).toBe("fpv5-freestyle");
    expect(run.msgs.some((m) => /#1 on the board/.test(m))).toBe(true);
    expect(d.races().find((c) => c.id === "bourget")!.best).toBeCloseTo(B[0]!.lap, 6);
  }, 60_000);
});

describe("the courses and their gates", () => {
  test("every course's gates within a few hundred metres, sized as racing gates, flown in a loop; the aside spot clear of them", () => {
    for (const C of DRONE_COURSES) {
      const o = C.gates[0]!;
      for (const g of C.gates) {
        const dn = (g.lat - o.lat) * D * 6.371e6,
          de = (g.lon - o.lon) * D * 6.371e6 * Math.cos(o.lat * D);
        expect(Math.hypot(dn, de)).toBeLessThan(400);
        expect(g.w).toBeGreaterThanOrEqual(1.5);
        expect(g.agl - g.h / 2).toBeGreaterThan(0.3);
      }
      const a = courseAside(C);
      for (const g of C.gates) {
        const dn = (g.lat - a.lat) * D * 6.371e6,
          de = (g.lon - a.lon) * D * 6.371e6 * Math.cos(a.lat * D);
        expect(Math.hypot(dn, de)).toBeGreaterThan(15);
      }
    }
  });

  test("placed from its flat frame: along the heading and across to its right", () => {
    const P = placeCourse({ lat: 45, lon: 6 }, 90, [{ along: 100, across: 20, turn: 90, agl: 2, w: 2 }], { along: -5, across: 0 });
    const g = P.gates[0]!;
    // (heading east: along is east, across to the right is south)
    expect((g.lon - 6) * D * 6_371_008.8 * Math.cos(45 * D)).toBeCloseTo(100, 6);
    expect((g.lat - 45) * D * 6_371_008.8).toBeCloseTo(-20, 6);
    expect(g.hdg).toBe(180);
    expect(g.h).toBe(2);
    expect(P.start.hdg).toBe(90);
    // (heading north: across to the right is east)
    const Q = placeCourse({ lat: 45, lon: 6 }, 0, [{ along: 100, across: 20, turn: 0, agl: 2, w: 2 }], { along: 0, across: 0 }).gates[0]!;
    expect((Q.lon - 6) * D * 6_371_008.8 * Math.cos(45 * D)).toBeCloseTo(20, 6);
    expect((Q.lat - 45) * D * 6_371_008.8).toBeCloseTo(100, 6);
  });

  test("a gate is solid: its posts and bars struck, its opening free", () => {
    const G = gateFrame({ lat: 48.9, lon: 2.4, agl: 2, hdg: 30, w: 2, h: 2 }, 50);
    const A = anchorAt(48.9 * D, 2.4 * D, 50);
    const S = gateColliders([G], A);
    expect(S.length).toBe(4);
    const c = newContact();
    // (its centre and a hand inside its opening: nothing; its post, its top bar: struck)
    const local = (x: number, y: number) => {
      const p = [0, 1, 2].map((k) => G.c[k]! + G.r[k]! * x + G.u[k]! * y - A.origin[k]!);
      return [0, 1, 2].map((k) => p[0]! * [A.e, A.n, A.u][k]![0]! + p[1]! * [A.e, A.n, A.u][k]![1]! + p[2]! * [A.e, A.n, A.u][k]![2]!);
    };
    const hit = (x: number, y: number) => S.some((s) => sphereContact(s, ...(local(x, y) as [number, number, number]), 0.05, c));
    expect(hit(0, 0)).toBe(false);
    expect(hit(0.8, 0.8)).toBe(false);
    expect(hit(1.06, 0)).toBe(true);
    expect(hit(-1.06, -1.5)).toBe(true);
    expect(hit(0, 1.06)).toBe(true);
    expect(hit(0, -1.06)).toBe(true);
    // (its posts up to its top bar's top; each bar from post to post, outer edge to outer edge, at both its faces)
    const [cx, cy, cz] = local(0, 0);
    const [rx, ry] = local(1, 0);
    for (const s of S.slice(0, 2)) expect((s as { z1: number }).z1 - cz!).toBeCloseTo(1 + GATE_BAR, 6);
    for (const s of S.slice(2)) {
      const seg = (s as { seg: Float64Array }).seg;
      const x: number[] = [];
      for (let i = 0; i < seg.length; i += 4) x.push((seg[i]! - cx!) * (rx! - cx!) + (seg[i + 1]! - cy!) * (ry! - cy!));
      expect(x.sort((a, b) => a - b).map((v) => Math.round(v * 1e4) / 1e4)).toEqual([-1.12, -1.12, 1.12, 1.12]);
    }
  });
});

describe("the race on the OSD", () => {
  const st = (o: object) =>
    ({
      course: "bourget",
      title: "",
      status: "run",
      lap: 2,
      laps: 3,
      clock: 12.3,
      best: 30,
      last: 31,
      delta: 0,
      gate: 5,
      gates: 6,
      demo: false,
      ready: true,
      ghost: null,
      lapTimes: [31],
      ...o,
    }) as Parameters<typeof raceOsd>[0];
  test("the gate to pass 1…N, then the line; the last lap's gap signed, a tie +", () => {
    expect(raceOsd(st({})).race).toBe("LAP 2/3  12.30");
    expect(raceOsd(st({})).raceSub).toBe("GATE 6/6 · BEST 30.00 · +0.00");
    expect(raceOsd(st({ gate: 0 })).raceSub).toMatch(/^GATE LINE/);
    expect(raceOsd(st({ gate: 1, delta: -1.5 })).raceSub).toBe("GATE 2/6 · BEST 30.00 · −1.50");
  });
});

describe("what a race says", () => {
  const G = { c: [0, 0, 0], n: [1, 0, 0], r: [0, 1, 0], u: [0, 0, 1], w: 2, h: 1.5, agl: 2 } as GateFrame;
  const miss = (across: number, up: number) => ({ kind: "miss" as const, gate: 2, t: 1, across, up });
  test("a gate missed: which, by how much past its frame, the side it is farthest out of", () => {
    expect(missSaid(miss(1.6, 0.2), G, 6)).toBe("Gate 3/6 missed · 0.6 m right — turn back for it");
    expect(missSaid(miss(-1.6, 0.2), G, 6)).toMatch(/0\.6 m left/);
    expect(missSaid(miss(0.2, 1.25), G, 6)).toMatch(/0\.5 m high/);
    expect(missSaid(miss(0.2, -1.25), G, 6)).toMatch(/0\.5 m low/);
    // (out of both sides: the farther)
    expect(missSaid(miss(1.3, -1.45), G, 6)).toMatch(/0\.7 m low/);
    expect(missSaid(miss(1.9, 1.0), G, 6)).toMatch(/0\.9 m right/);
  });
  test("a lap: its time, against the best, its medal, its rank", () => {
    expect(lapSaid(1, 40.5, null, 26, 0)).toBe("Lap 1: 40.50");
    expect(lapSaid(1, 29, null, 26, 0)).toBe("Lap 1: 29.00 · SILVER");
    expect(lapSaid(1, 33, null, 26, 0)).toBe("Lap 1: 33.00 · BRONZE");
    expect(lapSaid(2, 25, 1.25, 26, 0)).toMatch(/^Lap 2: 25\.00 \(\+1\.25\) · GOLD$/);
    expect(lapSaid(2, 25, -0.5, 26, 3)).toMatch(/\(−0\.50\).* · #3 on the board$/);
    expect(lapSaid(2, 25, 0, 26, 0)).toMatch(/\(\+0\.00\)/);
  });
});
