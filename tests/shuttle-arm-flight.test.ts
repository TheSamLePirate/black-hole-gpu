import { afterEach, expect, test } from "bun:test";
import { parseA320 } from "../src/a320/rig";
import { freeOnShip } from "../src/controller/arm";
import { fleet, fleetStart } from "../src/fleet";
import type { CameraController } from "../src/controls";
import { cross, dot, len, type V3 } from "../src/shuttle/arm";
import { HUBBLE, middleOf } from "../src/shuttle/payload";
import { samplePoints, TriBVH, vesselHulls } from "../src/system/collide";
import { armViolations } from "../src/verify/arm-invariants";
import { M_METRES } from "../src/units";
import { shuttleByHubble } from "./helpers/hubble";

// The Shuttle's arm flown by the controller (docs/PLAN-NAVETTE-HELICOPTERES.md, N11): Hubble on its own orbit beside the ship, the ship
// brought under it by its thrusters, the arm in hand and on its sequences, its mass on the ship, what the doors and the panel answer.

afterEach(() => fleetStart(0, "ranger"));
test("let go, it stays: its orbit the ship's, its drift the tide's alone", () => {
  const f = shuttleByHubble();
  const at0 = freeOnShip(f.c)!.at;
  for (let k = 0; k < 30 * 60; k++) {
    f.step(1 / 30);
    if (process.env.TRACE && k % 300 === 0) console.log(k / 30, freeOnShip(f.c), f.c.pilot.hold, f.c.pilot.auto);
  }
  const p = freeOnShip(f.c)!;
  expect(len([p.at[0] - at0[0], p.at[1] - at0[1], p.at[2] - at0[2]])).toBeLessThan(0.6);
  expect(p.axes[1][1]).toBeGreaterThan(0.999);
});

test("run into, it is not passed through: it goes off, turning, what the ship lost it has; the arm finds it again", async () => {
  const gz = Bun.gunzipSync(new Uint8Array(await Bun.file(`${import.meta.dir}/../assets/shuttle/orbiter.bin`).arrayBuffer()));
  const m = parseA320(gz.buffer.slice(gz.byteOffset, gz.byteOffset + gz.byteLength) as ArrayBuffer, "SHTL");
  const n = m.verts.length / 10;
  const pos = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) pos.set(m.verts.subarray(10 * i, 10 * i + 3), 3 * i);
  const H = vesselHulls.shuttle;
  const was = { ...H };
  Object.assign(H, {
    points: samplePoints(m.verts, 10, n, 0.8),
    bvh: new TriBVH(pos, new Uint32Array(m.idx)),
    radius: 26,
    lo: m.lo,
    hi: m.hi,
  });
  try {
    const C = 299_792_458;
    /** Hubble's middle, seen from the ship along its nose [m/s], what it turns at [rad/s] */
    const seen = (c: CameraController) => {
      const F = c.arm.free!,
        P = c.activePoseNow()!;
      const r = [0, 1, 2].map((k) => HUBBLE.middle.reduce((a, x, i) => a + x * F.axes[i]![k]!, 0)) as V3;
      const v = cross(F.w, r).map((x, k) => x + C * (F.V[k]! - P.V[k]!)) as V3;
      return { v, w: F.w, axes: F.axes };
    };
    // (Hubble ahead of the nose — its middle there, its tube to one side, its foot —: the ship flown at it, 0.6 m/s)
    for (const [side, up] of [
      [0, -12],
      [1.6, -12],
      [0, -6],
    ] as const) {
      const f = shuttleByHubble();
      const { c } = f;
      c.armFit("free", [side, up, 24]);
      f.step(1 / 30);

      const X0 = c.activePoseNow()!;
      const V = X0.V.map((x, i) => x + (0.6 / C) * X0.ax[2]![i]!) as V3;
      c.flyFrom({ X: X0.X, V, ax: X0.ax });
      c.sync();
      expect(freeOnShip(c)!.v[2]).toBeCloseTo(-0.6, 2);
      // (the energy of the two about their common middle, a lone figure: never more after a blow than before it)
      const energy = (q: ReturnType<typeof seen>) =>
        0.9 * len(q.v) ** 2 + q.axes.reduce((a, x, i) => a + HUBBLE.k2[i]! * dot(q.w, x) ** 2, 0);
      let was = seen(c),
        blows = 0,
        deepest = Infinity;
      const nose = H.points.filter((x) => x[2] > 9);
      for (let k = 0; k < 30 * 60; k++) {
        f.step(1 / 30);
        const now = seen(c);
        if (len(now.w.map((x, i) => x - was.w[i]!) as V3) > 1e-6) {
          blows++;
          // (its thrusters hold its attitude meanwhile: a millimetre a second)
          expect(Math.sqrt(energy(now))).toBeLessThan(Math.sqrt(energy(was)) + 2e-3);
        }
        was = now;
        // (its tube: no point of the nose in it)
        const p = freeOnShip(c)!,
          mid = middleOf(p);
        for (const x of nose) {
          const d = x.map((v, i) => v - mid[i]!) as V3;
          const along = Math.abs(dot(d, p.axes[1]));
          if (along < HUBBLE.half) deepest = Math.min(deepest, Math.sqrt(Math.max(dot(d, d) - along * along, 0)) - HUBBLE.radius);
        }
      }
      if (process.env.TRACE)
        console.log(side, up, blows, deepest, was.v, len(was.w) * (180 / Math.PI), middleOf(freeOnShip(c)!), f.msgs.slice(-3));
      expect(f.msgs.some((x) => /^Contact with Hubble · 0\.\d\d m\/s/.test(x))).toBe(true);
      expect(blows).toBeGreaterThan(0);
      expect(deepest).toBeGreaterThan(-0.1);
      expect(len(was.w) * (180 / Math.PI)).toBeWithin(0.1, 10);
      const q = freeOnShip(c)!;
      expect(q.at.every(Number.isFinite)).toBe(true);
      expect(len(c.arm.free!.axes[0])).toBeCloseTo(1, 3);
      expect(armViolations(c)).toEqual([]);
    }
  } finally {
    Object.assign(H, was);
  }
});

test("the Earth under it: how high it is, not 0.00 m", () => {
  const f = shuttleByHubble();
  f.step(1 / 30);
  expect(f.s.target).toBe("earth");
  const v = f.c.lockView()!;
  expect(v.dist).toBeWithin(530e3, 590e3);
});

test("the whole of it: brought under it, taken, berthed, let go again, the arm home, the doors shut", () => {
  const f = shuttleByHubble();
  const { c } = f;
  f.step(1 / 30);
  const mass = fleet.massProps("shuttle").mass;
  // (its fuel used: what the approach cost)
  const kg = () => ["rcsF", "rcsL", "rcsR"].reduce((a, k) => a + fleet.shuttle.kg[k as "rcsF"], 0);
  const kg0 = kg();
  expect(c.armInfo()!.next).toBe("approach");
  expect(c.armOrder("grapple")).toMatch(/out of its reach/);
  c.armOrder("approach");
  const t = f.until(() => c.arm.kept, 400);
  if (process.env.TRACE) console.log("approach", t, freeOnShip(c), kg0 - kg(), f.msgs);
  expect(f.msgs).toContain("Hubble in the arm's reach: the ship keeps it there");
  expect(kg0 - kg()).toBeLessThan(400);
  const done = (o: "grapple" | "berth" | "release" | "stow" | "raise") => {
    expect(c.armOrder(o)).toMatch(/^Arm: /);
    const s = f.until(() => !c.arm.state.task, 900);
    if (process.env.TRACE) console.log(o, s, c.armInfo(), f.msgs.slice(-3));
    expect(c.arm.state.stop).toBeNull();
  };
  done("grapple");
  expect(c.arm.state.load).toBe("arm");
  expect(fleet.massProps("shuttle").mass).toBeGreaterThan(mass + 10_000);
  // (the doors cannot shut on it)
  expect(c.shuttleBaySet(false)).toMatch(/Hubble stands in the bay/);
  done("berth");
  expect(f.msgs).toContain("Hubble berthed: its three latches are shut");
  done("raise");
  done("release");
  expect(c.arm.state.load).toBe("free");
  const p = freeOnShip(c)!;
  expect(len(p.v)).toBeLessThan(0.02);
  expect(c.shuttleBaySet(false)).toMatch(/stow the arm/);
  done("stow");
  expect(c.shuttleBaySet(false)).toMatch(/closing/);
}, 240_000);

test("the approach given up: by hand, Hubble gone, the snare on it, the order again; the time held, nothing", () => {
  const near = () => {
    const f = shuttleByHubble();
    f.step(1 / 30);
    f.c.armOrder("approach");
    f.until(() => f.c.arm.pushing.some(Boolean), 5);
    // (its thrusters at work: what it remembers of them holds their pulse on)
    expect(f.c.arm.pushing.some(Boolean)).toBe(true);
    expect(f.c.shuttleProp.dap.lvlh).toBe(true);
    return f;
  };
  const over = (c: ReturnType<typeof shuttleByHubble>["c"]) => [c.arm.approach, c.arm.kept, c.arm.pushing.some(Boolean)];
  let f = near();
  f.msgs.length = 0;
  f.c.codes.add("KeyL");
  f.step(1 / 30);
  expect(over(f.c)).toEqual([false, false, false]);
  expect(f.msgs).toEqual(["Approach stopped: by hand"]);
  // (Hubble a kilometre off)
  f = near();
  f.msgs.length = 0;
  f.c.arm.free!.X = f.c.arm.free!.X.map((x, i) => x + (i === 1 ? 1000 / M_METRES : 0)) as [number, number, number];
  f.step(1 / 30);
  expect([over(f.c), f.msgs]).toEqual([[false, false, false], ["Approach stopped: Hubble is not in reach"]]);
  // (the snare closing: its thrusters quiet, nothing said)
  f = near();
  f.msgs.length = 0;
  f.c.arm.state.snareWant = 1;
  f.step(1 / 30);
  expect([over(f.c), f.msgs]).toEqual([[false, false, false], []]);
  // (the time held: neither pushed nor given up)
  f = near();
  const kg = { ...fleet.shuttle.kg };
  f.s.timeSpeed = 0;
  for (let k = 0; k < 5; k++) f.step(1 / 30);
  expect(f.c.arm.approach).toBe(true);
  expect(fleet.shuttle.kg).toEqual(kg);
  // (asked again: over)
  expect(f.c.armOrder("approach")).toBe("Approach stopped");
  expect(over(f.c)).toEqual([false, false, false]);
}, 240_000);

test("the orders' own doors: in orbit alone, in hand from a stop, a sequence cut by the power, the brakes, the snare", () => {
  const f = shuttleByHubble();
  const { c } = f;
  const S = () => c.arm.state;
  c.armFit("berth");
  f.step(1 / 30);
  // (berthed: nothing of its own in orbit, nothing seen beside; its mass on the ship)
  expect([c.arm.free, c.arm.seen, fleet.cargo?.m]).toEqual([null, null, 11_110]);
  for (const o of ["hands", "power", "brakes", "snare"] as const) {
    c.arm.state = { ...S(), power: true, brakes: false, stop: null };
    c.armOrder("grapple");
    f.until(() => S().task?.leg === 1, 60);
    expect([o, S().task?.id]).toEqual([o, "grapple"]);
    c.armOrder(o);
    expect([o, S().task, S().v]).toEqual([o, null, [0, 0, 0]]);
    if (o === "hands") c.armOrder("hands");
    if (o === "snare") c.armOrder("snare");
    f.until(() => S().snare === 0, 30);
  }
  // (a hand begun again does not keep the last one's push)
  c.armOrder("hands");
  c.codes.add("KeyK");
  f.until(() => len(S().v) > 0.1, 5);
  c.codes.delete("KeyK");
  c.armOrder("hands");
  c.armOrder("hands");
  expect(c.arm.hand.move).toEqual([0, 0, 0]);
  // (let go beside it, then the arm: what is seen of it follows)
  c.armFit("free");
  f.step(1 / 30);
  expect(c.arm.seen).not.toBeNull();
  expect(fleet.cargo).toBeNull();
  const at = c.arm.seen!.at[1];
  f.until(() => false, 3);
  expect(c.arm.seen!.at[1]).not.toBe(at);
  // (rolling on a runway, on a pad, climbing: none of it)
  c.landed = true as never;
  expect(c.armOrder("deploy")).toBe("Arm: in orbit only");
  c.landed = false as never;
  fleet.active = "ranger";
  expect(c.armOrder("deploy")).toBe("Arm: the Space Shuttle's");
}, 240_000);

test("an order never half done: the stop, the hand on a braked arm, the snare with no power or a berth closing, the approach from too far", () => {
  const f = shuttleByHubble();
  const { c } = f;
  const S = () => c.arm.state;
  // (« stop »: the sequence, the approach)
  c.armFit("berth");
  f.step(1 / 30);
  c.armOrder("grapple");
  f.until(() => S().task?.leg === 1, 60);
  expect(c.armOrder("halt")).toBe("Arm: stopped");
  expect([S().task, S().v]).toEqual([null, [0, 0, 0]]);
  // (taken in hand: its brakes off, or it would not move)
  S().brakes = true;
  c.armOrder("hands");
  expect(S().brakes).toBe(false);
  c.armOrder("hands");
  // (the snare: asked shut, asked open; none without power)
  expect(c.armOrder("snare")).toBe("Arm: snare closing");
  expect(S().snareWant).toBe(1);
  expect(c.armOrder("snare")).toBe("Arm: snare opening");
  expect(S().snareWant).toBe(0);
  S().power = false;
  expect(c.armOrder("snare")).toBe("Arm: no power");
  expect(S().snareWant).toBe(0);
  S().power = true;
  // (Hubble held, its berth's latches on their way shut: not let go of)
  Object.assign(S(), { load: "arm", snare: 1, snareWant: 1, latch: 0.5, latchWant: 1 });
  expect(c.armOrder("snare")).not.toBe("Arm: snare opening");
  expect(S().snareWant).toBe(1);
  // (the approach: its attitude the Earth's, no other hold; none from 300 m; stopped by « stop »)
  const g = shuttleByHubble();
  g.step(1 / 30);
  g.c.shuttleProp.dap.lvlh = false;
  g.c.pilot.setHold("prograde");
  g.c.armOrder("approach");
  expect([g.c.arm.approach, g.c.shuttleProp.dap.lvlh, g.c.pilot.hold]).toEqual([true, true, "none"]);
  g.until(() => g.c.arm.pushing.some(Boolean), 5);
  g.c.armOrder("halt");
  expect([g.c.arm.approach, g.c.arm.pushing.some(Boolean)]).toEqual([false, false]);
  g.c.arm.free!.X = g.c.arm.free!.X.map((x, i) => x + (i === 1 ? 1000 / M_METRES : 0)) as [number, number, number];
  g.step(1 / 30);
  expect(g.c.armOrder("approach")).toBe("Approach: Hubble must be let go, within 250 m");
  expect(g.c.arm.approach).toBe(false);
}, 240_000);

test("Hubble let go by hand: nothing else while the snare opens, nor with the hand at its pin; « release » backs it off, then the ship may leave", () => {
  const f = shuttleByHubble();
  const { c } = f;
  const S = () => c.arm.state;
  c.armFit("free");
  f.step(1 / 30);
  c.armOrder("grapple");
  f.until(() => S().load === "arm" && !S().task, 200);
  expect(c.armOrder("snare")).toBe("Arm: snare opening");
  expect(c.armOrder("berth")).toBe("Arm: its snare is opening");
  expect(S().task).toBeNull();
  f.until(() => S().load === "free", 30);
  f.step(1 / 30);
  for (const o of ["leave", "approach"] as const) expect(c.armOrder(o)).toMatch(/its hand is still at Hubble's pin/);
  expect([c.arm.approach, c.arm.leaving]).toEqual([false, false]);
  c.armOrder("release");
  expect(S().task?.id).toBe("release");
  // (the arm on its way: the ship waits)
  expect(c.armOrder("leave")).toBe("Arm: it is moving: wait for its end");
  f.until(() => !S().task, 60);
  c.shuttleProp.dap.lvlh = false;
  c.pilot.setHold("prograde");
  expect(c.armOrder("leave")).toMatch(/backs away/);
  expect([c.arm.approach, c.arm.leaving, c.shuttleProp.dap.lvlh, c.pilot.hold]).toEqual([true, true, true, "none"]);
  f.until(() => c.arm.pushing.some(Boolean), 20);
  expect(c.armOrder("leave")).toBe("Approach stopped");
  expect([c.arm.approach, c.arm.leaving, c.arm.pushing.some(Boolean)]).toEqual([false, false, false]);
  // (an approach under way, then « leave »: the other way at once, its pushes begun afresh)
  c.armOrder("approach");
  c.arm.pushing = [true, true, true];
  c.armOrder("leave");
  expect([c.arm.leaving, c.arm.pushing]).toEqual([true, [false, false, false]]);
  c.armOrder("halt");
  // (too far off; the arm jettisoned; in the air)
  c.arm.free!.X = c.arm.free!.X.map((x, i) => x + (i === 1 ? 1000 / M_METRES : 0)) as [number, number, number];
  f.step(1 / 30);
  expect(c.armOrder("leave")).toMatch(/within 250 m/);
  S().gone = true;
  expect(c.armOrder("leave")).toBe("Arm: jettisoned");
  c.airFlight.last = { out: { q: 900 } } as never;
  expect(c.armOrder("leave")).toBe("Arm: in orbit only");
}, 240_000);

test("an order of the crew's on the arm lets the flight by itself go; its own does not", () => {
  const f = shuttleByHubble();
  f.step(1 / 30);
  f.c.shuttleAutoSet("hubble");
  expect(f.c.shuttleAuto).not.toBeNull();
  f.c.shuttleAuto!.giving = true;
  f.c.armOrder("power");
  expect(f.c.shuttleAuto).not.toBeNull();
  f.c.shuttleAuto!.giving = false;
  f.c.armOrder("power");
  expect(f.c.shuttleAuto).toBeNull();
}, 240_000);
