import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { dockFilm, dockFilmed, sighting, sightLook } from "../../src/controller/rdvcine";
import { CameraController } from "../../src/controls";
import { fleet, fleetStart } from "../../src/fleet";
import { advanceFrameClock } from "../../src/frameclock";
import { defaultSettings, presets } from "../../src/settings";
import { gameTimeOf, issStart } from "../../src/system/iss";
import { M_SECONDS } from "../../src/units";
import { VESSELS } from "../../src/vessels";
import { dockViolations } from "../../src/verify/rdv-invariants";
import { setSceneTime } from "../../src/wormhole";
import { resetFlights } from "../helpers/flight";
import { explore, type ExploreAction } from "./explorer";

// The Shuttle by the station on the REAL controller (docs/PLAN-NAVETTE-HELICOPTERES.md N12): every sequence of what its panel, its wheel,
// __bh and TARS ask — the docking autopilot on or off, everything let go, the latches opened, the payload bay's doors, station keeping, the
// thrusters' modes, the docking's cameras, another craft —, from the last metre, from the axis and from under the station, judged by
// src/verify/rdv-invariants.ts DCK-1…7. Then its witnesses.

setDefaultTimeout(1_080_000);
const DEPTH = Number(process.env.DOCK_DEPTH ?? 3);
afterAll(() => {
  fleetStart(0, "ranger");
  resetFlights();
});

type V3 = [number, number, number];
interface World {
  c: CameraController;
  fly(s: number, until?: () => boolean, dt?: number): void;
}
const by = (offset: V3, dist: number) => (): World => {
  const t0 = gameTimeOf(Date.UTC(2026, 9, 2, 12));
  setSceneTime(t0);
  fleetStart(t0, "shuttle");
  fleet.active = "shuttle";
  const s = {
    ...defaultSettings(),
    ...presets["Earth: the Space Shuttle docking to the ISS"]!,
    timeSpeed: 1 / M_SECONDS,
    autoWarp: true,
  };
  s.animate = true;
  const c = new CameraController({} as HTMLCanvasElement, s, () => {}, true);
  fleet.activePose = () => c.activePoseNow();
  c.onPilotMessage = () => {};
  c.time = t0;
  c.setPilot(true);
  c.newFlight();
  c.shuttleBay = true;
  const P = issStart(t0, dist, offset, VESSELS.shuttle.ports[0])!;
  const x = [0, 1, 2].map((k) => P.up[(k + 1) % 3]! * P.fwd[(k + 2) % 3]! - P.up[(k + 2) % 3]! * P.fwd[(k + 1) % 3]!) as V3;
  c.flyFrom({ X: P.X, V: P.vel, ax: [x, P.up, P.fwd] });
  c.settleMount();
  c.sync();
  c.pilot.auto = "none";
  const fly = (sec: number, until?: () => boolean, dt = 0.1) => {
    for (let i = 0; i < sec / dt - 1e-6; i++) {
      advanceFrameClock(1000 * dt);
      c.flyShip(dt, null as never);
      if (Number.isFinite(c.shipTime)) c.time = c.shipTime;
      c.stepMount(dt);
      if (until?.()) return;
    }
  };
  fly(0.2);
  return { c, fly };
};

const ACTIONS: ExploreAction<World>[] = [
  { id: "dock", run: ({ c }) => void c.pilotAutoCmd("dock") },
  { id: "release", run: ({ c }) => void c.releaseFlight() },
  { id: "undock", run: ({ c }) => c.undock() },
  { id: "keep", run: ({ c }) => void c.keepKey() },
  { id: "bay:open", run: ({ c }) => void c.shuttleBaySet(true) },
  { id: "bay:shut", run: ({ c }) => void c.shuttleBaySet(false) },
  { id: "dap:normz", run: ({ c }) => void c.shuttleDap("normz") },
  { id: "fwd:dump", run: ({ c }) => void (c.shuttleProp.fwd.arm || c.shuttleFwd("arm"), c.shuttleFwd("dump")) },
  { id: "film", run: ({ c }) => void dockFilm(c) },
  { id: "sight", run: ({ c }) => void sightLook(c, sighting(c) ? "off" : "aft") },
  { id: "switch:ranger", run: ({ c }) => void c.switchVessel("ranger") },
  { id: "switch:shuttle", run: ({ c }) => void c.switchVessel("shuttle") },
  { id: "wait:4", run: (w) => w.fly(4) },
  { id: "wait:50", run: (w) => w.fly(50, undefined, 0.2) },
];
/** (an order, then the page's next frame: what it leaves for it to sort out is sorted out) */
const framed = ACTIONS.map((a) => ({
  ...a,
  run: (w: World) => {
    a.run(w);
    w.fly(0.1);
  },
}));
const key = ({ c }: World) => {
  const g = c.dockInfo;
  const D = c.dockAuto;
  return [
    fleet.active,
    c.docked ? "docked" : g ? (g.range < 1 ? "latches" : g.range < 12 ? "near" : g.range < 60 ? "axis" : "far") : "-",
    c.pilot.auto,
    D ? `${D.rdv?.phase ?? "straight"}:${D.phase}` : "",
    c.shuttleBay ? "open" : "shut",
    c.shuttleProp.dap.z,
    dockFilmed(c) ? "film" : sighting(c) ? "sight" : "",
    c.undocking ? "off" : "",
    c.shuttleProp.fwd.dump ? "dump" : c.shuttleProp.fwd.arm ? "armed" : "",
  ].join("|");
};

describe("N12 — the Shuttle by the station, on the real controller", () => {
  for (const [name, setup, reached] of [
    ["the last metre", by([0, 0, 0], 1.2), ["|docked|", "|shut|", "|film|"]],

    ["the axis, forty metres out", by([0, 0, 0], 40), ["|axis|dock|", "|keep|"]],
    ["under the station", by([2, 0, 186], 0), ["join:", "flip:"]],
  ] as const)
    test(`every sequence of orders keeps DCK-1…7: ${name}`, () => {
      const r = explore<World>({
        setup,
        teardown: resetFlights,
        actions: framed,
        key,
        check: ({ c }) => dockViolations(c),
        settle: (w) => w.fly(0.3),
        depth: DEPTH,
      });
      console.log(`  ${name}: ${r.states} states, ${r.transitions} transitions, ${(r.ms / 1000).toFixed(1)} s`);
      for (const x of r.counterexamples.slice(0, 8)) console.log(`    ${x.invariant} (${x.when}) after ${x.path.join(" → ")}: ${x.why}`);
      for (const x of r.thrown.slice(0, 4)) console.log(`    thrown after ${x.path.join(" → ")}: ${x.error}`);
      expect(r.counterexamples).toEqual([]);
      expect(r.thrown).toEqual([]);
      const keys = [...r.reached.keys()].join("\n");
      for (const k of reached) expect(keys).toContain(k);
    });

  test("the witnesses: each invariant sees the defect injected for it", () => {
    const seen = (w: World) => new Set(dockViolations(w.c).map((v) => v.id));
    const w = by([0, 0, 0], 1.2)();
    expect([...seen(w)]).toEqual([]);
    w.c.pilotAutoCmd("dock");
    w.fly(1);
    expect([...seen(w)]).toEqual([]);
    const D = w.c.dockAuto!;
    // DCK-7, DCK-4, DCK-3, DCK-1
    w.c.shuttleProp.dap.z = "norm";
    expect(seen(w)).toContain("DCK-7");
    w.c.shuttleProp.dap.z = "low";
    w.c.shuttleProp.fwd = { arm: true, dump: true };
    expect(seen(w)).toContain("DCK-9");
    w.c.shuttleProp.fwd = { arm: false, dump: false };
    D.rdv = { phase: "round", turned: 1, t: 0 };
    expect(seen(w)).toContain("DCK-4");
    D.rdv = null;
    w.c.pilot.auto = "hover";
    expect(seen(w)).toContain("DCK-3");
    w.c.pilot.auto = "dock";
    const v = w.c.dockInfo!.vrel;
    w.c.dockInfo!.vrel = [9, 0, 0];
    expect(seen(w)).toContain("DCK-1");
    w.c.dockInfo!.vrel = v;
    w.fly(90, () => w.c.docked);
    w.fly(0.3);
    expect(w.c.docked).toBe(true);
    expect([...seen(w)]).toEqual([]);
    // DCK-2, DCK-5
    w.c.shuttleBay = false;
    expect(seen(w)).toContain("DCK-2");
    w.c.shuttleBay = true;
    const c0 = w.c.dockedView!.c;
    w.c.dockedView!.c = [c0[0] + 1e-3, c0[1], c0[2]];
    expect(seen(w)).toContain("DCK-5");
    w.c.dockedView!.c = c0;
    // DCK-6 (the scene opens on its cameras)
    expect(dockFilmed(w.c)).toBe(true);
    w.fly(0.3);
    w.c.cineStep(0.1);
    expect([...seen(w)]).toEqual([]);
    w.c.cineZoom = Number.NaN;
    expect(seen(w)).toContain("DCK-6");
    // DCK-8
    sightLook(w.c, "aft");
    expect([...seen(w)].filter((x) => x === "DCK-8")).toEqual([]);
    expect(sighting(w.c)).toBe(true);
    w.c.arm.sight.bright = 1.5;
    expect(seen(w)).toContain("DCK-8");
    w.c.arm.sight.bright = 1;
    w.c.arm.sight.lit = () => [1, 1];
    expect(seen(w)).toContain("DCK-8");
    resetFlights();
  });

  test("held by the station, its bay stays open: asked shut, it says why", () => {
    const w = by([0, 0, 0], 1.2)();
    w.c.pilotAutoCmd("dock");
    w.fly(90, () => w.c.docked);
    expect(w.c.shuttleBaySet(false)).toMatch(/undock first|désamarrez/);
    expect(w.c.shuttleBay).toBe(true);
    w.c.undock();
    w.fly(1);
    expect(w.c.shuttleBaySet(false)).toMatch(/closing|fermeture/);
    resetFlights();
  });
});
