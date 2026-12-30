import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { netDock, type NetDockTarget } from "../src/controller/docking";
import type { Vec3 } from "../src/math/vec3";
import { fleet } from "../src/fleet";
import { ourOrbitPose } from "../src/game/place";
import { timeRate } from "../src/clock";
import { C_MPS, M_METRES } from "../src/units";
import { VESSELS } from "../src/vessels";
import { flight, overPlace, resetFlights } from "./helpers/flight";

// The docking ring of another player's Space Shuttle, in its payload bay (docs/PLAN-RESEAU-APPAREILS.md A2): nothing latches onto it through
// doors that are shut — before 28 Dec 2026 a Ranger docked through them.

afterEach(() => {
  netDock.targets = () => [];
  resetFlights();
});
const plus = (a: readonly number[], b: readonly number[], k = 1) => [0, 1, 2].map((i) => a[i]! + b[i]! * k) as Vec3;
const on = (ax: readonly Vec3[], p: readonly number[]) => [0, 1, 2].map((i) => p.reduce((s, x, k) => s + x * ax[k]![i]!, 0)) as Vec3;
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** Our Ranger 400 km up, its hatch 3 cm off the ring of slot 0's Shuttle, closing at 0.1 m/s. */
function met(shut?: boolean) {
  const run = overPlace("earth", 28.5, -80.6, 400, false, "ranger");
  const c = run.c;
  const said: string[] = [];
  c.onPilotMessage = (m) => said.push(m);
  const me = c.activePoseNow()!;
  const P = VESSELS.ranger.ports[0]!,
    S = VESSELS.shuttle.ports[0]!;
  const out = on(me.ax, P.axis);
  // (its top towards our hatch, its nose along our top)
  const top = out.map((x) => -x) as Vec3;
  const nose = me.ax[1];
  const ax: [Vec3, Vec3, Vec3] = [cross(top, nose), top, nose];
  const ring = plus(plus(me.X, on(me.ax, P.centre), 1 / M_METRES), out, 0.03 / M_METRES);
  const X = plus(ring, on(ax, S.centre), -1 / M_METRES);
  const V = plus(me.V, out, -0.1 / C_MPS);
  const N: NetDockTarget = {
    ...{ id: "net:0", space: true, title: "Ana", kind: "shuttle", used: new Set<number>(), pose: () => ({ X, V, ax }) },
    ...(shut === undefined ? {} : { shut }),
  };
  netDock.targets = () => [N];
  return { c, said, run };
}

describe("docked to another player's craft on its orbit, his samples stopped", () => {
  /** Our Ranger on Ana's Endurance, 400 km up; `silence(s)`: nothing heard of her for so long; ours against hers [m, m/s]. */
  const docked = () => {
    const P = ourOrbitPose({ body: "earth", altKm: 400, inc: 51.6 } as never, 0);
    const { c } = flight(P as never, false, "ranger");
    // (the clock as the page runs it: the flight's own where it ran one, else the frame's — a frame in which the ship was not moved goes by all the same)
    const step = () => {
      c.shipTime = Number.NaN;
      c.flyShip(1 / 30, null as never);
      c.time = Number.isFinite(c.shipTime) ? c.shipTime : c.time + timeRate(c.s) / 30;
    };
    for (let i = 0; i < 5; i++) step();
    fleet.setFree("endurance", c.activePoseNow()!, c.nowTime());
    const hers = (t: number) => fleet.pose("endurance", t)!;
    let heard = true;
    const N = {
      id: "net:0",
      space: true,
      title: "Ana",
      kind: "endurance",
      used: new Set<number>(),
      pose: hers,
    } as unknown as NetDockTarget;
    netDock.targets = () => (heard ? [N] : []);
    const C = VESSELS.endurance.ports[0]!.centre as Vec3;
    c.netDocked = {
      ...{ id: "net:0", title: "Ana", kind: "endurance", port: 0, ownPort: 0, c: C },
      ax: [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ],
    };
    let clock = 1000;
    const now = spyOn(performance, "now").mockImplementation(() => clock);
    const fly = (s: number) => {
      for (let i = 0; i < Math.round(s * 30); i++) (clock += 1000 / 30), step();
    };
    /** off the port it was held at [m], and how fast against her there [m/s] */
    const apart = () => {
      const o = c.activePoseNow()!,
        H = hers(c.nowTime());
      const at = plus(H.X, on(H.ax, C), 1 / M_METRES);
      return { m: Math.hypot(...plus(o.X, at, -1)) * M_METRES, mps: Math.hypot(...plus(o.V, H.V, -1)) * C_MPS };
    };
    fly(1);
    return { c, fly, apart, silence: (s: number) => ((heard = false), fly(s), (heard = true)), done: () => now.mockRestore() };
  };

  test("two seconds of it: held where she carries it, and still docked when she is heard again", () => {
    const w = docked();
    try {
      w.silence(2);
      expect(w.apart().m).toBeLessThan(0.1);
      expect(w.apart().mps).toBeLessThan(0.05);
      w.fly(0.5);
      expect(w.c.netDocked?.id).toBe("net:0");
      expect(w.apart().m).toBeLessThan(0.001);
    } finally {
      w.done();
    }
  });

  test("more than three: let go, pushed by the springs alone, 5 cm/s — as undocked by hand", () => {
    for (const how of ["silence", "by hand"]) {
      const w = docked();
      try {
        if (how === "silence") w.silence(3.2);
        else w.c.undock();
        expect([how, w.c.netDocked]).toEqual([how, null]);
        expect(w.apart().mps).toBeWithin(0.03, 0.08);
        // (and there: the frame it was let go in went by without it until 30 Dec 2026 — left behind by the Earth's 30 km/s: 360 m, on the real page)
        expect(w.apart().m).toBeLessThan(0.1);
        w.fly(5);
        expect(w.apart().m).toBeLessThan(1);
      } finally {
        w.done();
        resetFlights();
      }
    }
  });

  test("low over a world, she holds herself up: straight on with her, not falling", () => {
    const run = overPlace("earth", 34.9, -117.9, 3, false, "ranger");
    const { c } = run;
    const P = c.activePoseNow()!;
    c.netDocked = {
      ...{ id: "net:0", title: "Ana", kind: "endurance", port: 0, ownPort: 0, c: [0, 0, 0] },
      ax: [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ],
    };
    c.netHostLast = { P, t: c.nowTime(), at: performance.now() };
    run.fly(1);
    expect(Math.hypot(...plus(c.activePoseNow()!.V, P.V, -1)) * C_MPS).toBeLessThan(0.01);
  });
});

test("another player's Shuttle, its bay open: the hatch latches onto its ring", () => {
  for (const open of [false, undefined]) {
    const { c } = met(open);
    const g = c.dockGeometry()!;
    expect([g.target, g.lateral < 0.01, g.angle < 0.1, g.closing > 0.05]).toEqual(["net:0", true, true, true]);
    c.dockCheck();
    expect(c.netDocked?.id).toBe("net:0");
    c.netDocked = null;
    netDock.targets = () => [];
    resetFlights();
  }
});
test("its bay shut: no latch, and the pilot is told why; the autopilot to it refused, said too", () => {
  const { c, said, run } = met(true);
  c.dockCheck();
  expect(c.netDocked).toBeNull();
  expect(said.join(" ")).toContain("payload bay doors are shut");
  said.length = 0;
  c.pilotAutoCmd("dock");
  run.fly(0.2);
  expect(c.pilot.auto).toBe("none");
  expect(said.at(-1)).toContain("ask for them to be opened");
});
