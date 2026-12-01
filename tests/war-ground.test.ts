import { describe, expect, test } from "bun:test";
import { AAA, CombatWorld, LOADOUTS, roadAt, roadLengths, type TargetSpec } from "../src/game/combat";
import { GROUND_UNITS, groundPose } from "../src/game/ground-units";
import { besideRoad, convoy, roadIn, SCENARIOS } from "../src/game/scenarios";
import ROUTES from "../src/game/war-routes.json";
import { AIR_MISSIONS } from "../src/game/airmissions";
import { checkMission } from "../src/game/mission";

// The war's ground in the French theatre (docs/PLAN-GUERRE-AAA.md, W7): convoys driving on OpenStreetMap's roads (scripts/build-war-routes.ts
// — the Route Napoléon, the D 14 by Cuers-Pierrefeu), halted under fire, blocked by their own wreck; the anti-aircraft gun's bursts on what
// flies low within its reach — not beyond it, not behind a ridge, not on the ground —, its guns laid on it; the theatre's scenarios.

type V3 = [number, number, number];
const flat = () => 0;
const player = (p: V3, v: V3 = [0, 200, 0]) => ({ p, v, fwd: [0, 1, 0] as V3, up: [0, 0, 1] as V3 });
const road: [number, number][] = [
  [0, 0],
  [0, 1000],
  [1000, 1000],
];

describe("a road", () => {
  test("its running lengths, a place along it and its heading there", () => {
    const c = roadLengths(road);
    expect(c).toEqual([0, 1000, 2000]);
    const a = roadAt(road, c, 500);
    expect([a.e, a.n]).toEqual([0, 500]);
    expect(a.dir).toEqual([0, 1]);
    const b = roadAt(road, c, 1500);
    expect(b.e).toBeCloseTo(500, 6);
    expect(b.dir[0]).toBeCloseTo(1, 6);
    // (clamped at its ends)
    expect(roadAt(road, c, 5000).e).toBeCloseTo(1000, 6);
  });
  test("the Route Napoléon in its frame: its length the road's, its points metres apart, none jumping", () => {
    const pts = roadIn("napoleon", { lat: 43.88, lon: 6.46 });
    const c = roadLengths(pts);
    expect(Math.abs(c.at(-1)! - ROUTES.napoleon.len) / ROUTES.napoleon.len).toBeLessThan(0.01);
    expect(c.at(-1)!).toBeGreaterThan(15_000);
    for (let k = 1; k < pts.length; k++) expect(c[k]! - c[k - 1]!).toBeLessThan(800);
  });
});

describe("a convoy", () => {
  const specs = (): TargetSpec[] => convoy(road, "C", ["tank", "aaa", "truck"], { s: 300, gap: 50, speed: 10 });
  test("its column on the road, the first ahead, each heading the road's way, driving at its speed", () => {
    const W = new CombatWorld(specs(), LOADOUTS.ag, flat, () => 0.5);
    expect(W.targets.map((q) => Math.round(q.p[1]))).toEqual([300, 250, 200]);
    for (let k = 0; k < 100; k++) W.step(0.1, player([0, -20_000, 3000]));
    expect(W.targets[0]!.p[1]).toBeCloseTo(400, 0);
    expect(W.targets[0]!.fwd[1]).toBeCloseTo(1, 6);
    // (round the corner: east)
    for (let k = 0; k < 800; k++) W.step(0.1, player([0, -20_000, 3000]));
    expect(W.targets[0]!.p[0]).toBeGreaterThan(100);
    expect(W.targets[0]!.fwd[0]).toBeCloseTo(1, 6);
  });
  test("one hit: the whole column halted 25 s; its head destroyed: the one behind stays blocked by its wreck", () => {
    const W = new CombatWorld(specs(), LOADOUTS.ag, flat, () => 0.5);
    const head = W.targets[0]!;
    const second = W.targets[1]!;
    // (a hit on the last one)
    (W as unknown as { damageTarget: (q: unknown, d: number, by: string, ev: unknown[]) => void }).damageTarget(
      W.targets[2]!,
      5,
      "gun",
      [],
    );
    const was = second.p[1];
    for (let k = 0; k < 200; k++) W.step(0.1, player([0, -20_000, 3000]));
    expect(second.p[1]).toBeCloseTo(was, 6);
    expect(Math.hypot(...head.v)).toBe(0);
    for (let k = 0; k < 60; k++) W.step(0.1, player([0, -20_000, 3000]));
    expect(second.p[1]).toBeGreaterThan(was);
    // (its head destroyed: halted again, then the one behind closes up to it and stops)
    (W as unknown as { damageTarget: (q: unknown, d: number, by: string, ev: unknown[]) => void }).damageTarget(head, 999, "jdam", []);
    expect(head.alive).toBeFalse();
    for (let k = 0; k < 600; k++) W.step(0.1, player([0, -20_000, 3000]));
    const gap = head.drive!.s - second.drive!.s;
    expect(gap).toBeGreaterThan(0);
    expect(gap).toBeLessThan(30);
    expect(Math.hypot(...second.v)).toBe(0);
  });
});

describe("a JDAM on a moving convoy", () => {
  test("its aim led along the road to where the vehicle will be: the head destroyed; aimed where it was, it misses", () => {
    const long: [number, number][] = [
      [0, 0],
      [0, 6000],
      [3000, 9000],
    ];
    const run = (lead: boolean) => {
      const W = new CombatWorld(convoy(long, "C", ["tank"], { s: 1500, speed: 12 }), LOADOUTS.ag, flat, () => 0.5);
      const head = W.targets[0]!;
      const P = player([-2500, -1500, 1500], [100, 200, 0]);
      const aim = lead ? W.dropAim(P, head, 1.3) : ([head.p[0], head.p[1], 1.3] as V3);
      W.drop(P, aim);
      for (let k = 0; k < 900 && head.alive; k++) W.step(0.05, player([0, -30_000, 3000]));
      return head.alive;
    };
    expect(run(true)).toBeFalse();
    expect(run(false)).toBeTrue();
  });
});

describe("the anti-aircraft gun", () => {
  const one = (ground: (e: number, n: number) => number = flat) =>
    new CombatWorld([{ kind: "aaa", at: [0, 0, 0], name: "AAA" }], LOADOUTS.ag, ground, () => 0.5);
  const fire = (W: CombatWorld, p: V3, secs = 4) => {
    let n = 0;
    for (let k = 0; k < secs * 20; k++) {
      W.step(0.05, player(p));
      n += W.rounds.filter((r) => r.aaa && r.t <= 0.05).length;
    }
    return n;
  };
  test("a jet low within its reach: its bursts — red rounds, at the rate asked, on and off", () => {
    const W = one();
    const n = fire(W, [0, 1500, 200], AAA.cycle);
    expect(n).toBeGreaterThan(AAA.rate * AAA.on * 0.7);
    expect(n).toBeLessThan(AAA.rate * AAA.on * 1.3);
    expect(W.rounds.every((r) => r.owner === "red")).toBeTrue();
  });
  test("its rounds hit a jet flying straight through them (its damage); none beyond its reach, none on the ground, none behind a ridge", () => {
    const W = one();
    const was = W.damage;
    // (a jet passing 1 km off, slow, low — laid on, its rounds meet it)
    for (let k = 0; k < 200; k++) W.step(0.05, player([0, 1000, 150], [0, 0, 0]));
    expect(W.damage).toBeGreaterThan(was);
    expect(fire(one(), [0, AAA.reach + 400, 200])).toBe(0);
    expect(fire(one(), [0, 1500, 5])).toBe(0);
    // (a ridge 60 m high halfway)
    const ridge = (e: number, n: number) => (n > 600 && n < 900 ? 60 : 0);
    expect(fire(one(ridge), [0, 1500, 30])).toBe(0);
  });
  test("its guns laid on the threat: the turret onto its bearing, their elevation its own", () => {
    const S = GROUND_UNITS["gu-aaa"];
    let g = groundPose(S, 0, [1000, 1000, 1000 * Math.SQRT2], undefined, 0, 0, null);
    for (let k = 0; k < 200; k++) g = groundPose(S, 0, [1000, 1000, 1000 * Math.SQRT2], g, 0.05, 0, null);
    expect(g.yaw).toBeCloseTo(-Math.PI / 4, 2);
    expect(g.pitch).toBeCloseTo(Math.PI / 4, 2);
  });
});

describe("the French theatre's scenarios", () => {
  test("the convoy on the Route Napoléon, the Cuers-Pierrefeu base, the frigates off Toulon: their targets set, the convoys on their roads", () => {
    const ids = ["alpes-convoi", "cuers-base", "fregates"];
    for (const id of ids) {
      const S = SCENARIOS.find((s) => s.id === id)!;
      expect(S).toBeDefined();
      const W = new CombatWorld(S.targets, LOADOUTS[S.loadout], flat);
      expect(W.targets.length).toBe(S.targets.length);
    }
    const A = SCENARIOS.find((s) => s.id === "alpes-convoi")!;
    expect(A.targets.filter((t) => t.road).length).toBe(8);
    expect(A.targets.filter((t) => t.kind === "aaa").length).toBe(2);
    // (the col's gun beside the road, 60 m off it)
    const pts = roadIn("napoleon", A.anchor);
    const at = besideRoad(pts, 9200, 60);
    const on = roadAt(pts, roadLengths(pts), 9200);
    expect(Math.hypot(at[0] - on.e, at[1] - on.n)).toBeCloseTo(60, 3);
  });
});

describe("the mission « Guerre Méditerranée » (W7c)", () => {
  test("checked whole: off the Charles de Gaulle's deck, its column on the Route Napoléon, its objectives in their order", () => {
    const spec = AIR_MISSIONS.find((m) => m.id === "guerre-med")!.make();
    const { spec: ok, errors } = checkMission(spec);
    expect(errors).toEqual([]);
    expect(ok!.start.carrier).toBe("cdg");
    expect(ok!.start.variant).toBe("C");
    expect(ok!.units.filter((u) => u.road?.id === "napoleon").length).toBe(6);
    expect(ok!.units.filter((u) => u.kind === "aaa").length).toBe(4);
    expect(ok!.objectives.map((o) => [o.id, o.after ?? null])).toEqual([
      ["sam", null],
      ["guns", null],
      ["column", "sam"],
      ["bandits", "column"],
      ["home", "bandits"],
    ]);
    // (a road unknown: said)
    const bad = { ...spec, units: [...spec.units, { id: "x", kind: "truck" as const, road: { id: "nowhere", s: 0 } }] };
    expect(checkMission(bad).errors.join()).toContain("no road nowhere");
  });
});
