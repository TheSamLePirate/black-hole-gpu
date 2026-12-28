import { afterEach, expect, test } from "bun:test";
import { netDock, type NetDockTarget } from "../src/controller/docking";
import type { Vec3 } from "../src/math/vec3";
import { C_MPS, M_METRES } from "../src/units";
import { VESSELS } from "../src/vessels";
import { overPlace, resetFlights } from "./helpers/flight";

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
