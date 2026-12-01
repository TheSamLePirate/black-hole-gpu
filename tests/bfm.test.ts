import { describe, expect, test } from "bun:test";
import { AI_PROFILES, AiJet } from "../src/game/aijet";
import { type BfmLevel, bfmState, bfmStep, bfmToCmd } from "../src/game/bfm";
import { solarBody } from "../src/system/solar";
import { geodeticToCart, WGS84_A, WGS84_F } from "../src/system/ellipsoid";

// The combat AI's brain (docs/PLAN-GUERRE-AAA.md, W6): its manoeuvres chosen from the fight's geometry — a break with a bandit on its six,
// the guns in their envelope, a high yo-yo closing too fast, an extension slow, the scissors slow and close (an ace's) —, and flown on the
// real flight model (game/aijet.ts): an ace beats a novice, nobody flies into the ground, the speed managed.

type V3 = [number, number, number];
const D = Math.PI / 180;
const me = (p: V3, v: V3) => ({ p, v, nMax: 7, corner: 185, agl: 4000 });

describe("the manoeuvre chosen", () => {
  test("a bandit 800 m on its six, a little to its left, pointing at it: a break — the lift towards him, all its g", () => {
    const S = bfmState();
    const o = bfmStep(S, me([0, 0, 4000], [0, 200, 0]), { p: [-250, -800, 4000], v: [50, 220, 0] }, "ace", 0);
    expect(o.move).toBe("break");
    expect(o.n).toBeCloseTo(7, 1);
    // (the lift towards him: to its left — his side —, its turn into him)
    expect(o.lift[0]).toBeLessThan(-0.5);
  });
  test("behind him within 900 m, its nose on him: the guns — lead pursuit, the trigger once the pipper is on him", () => {
    const S = bfmState();
    const o = bfmStep(S, me([0, 0, 4000], [0, 200, 0]), { p: [0, 700, 4000], v: [0, 190, 0] }, "ace", 0);
    expect(o.move).toBe("guns");
    expect(o.gun).toBeTrue();
  });
  test("closing fast inside his turn, at an angle: a high yo-yo — the lift above his plane, the afterburner out", () => {
    const S = bfmState();
    const o = bfmStep(S, me([0, 0, 4000], [0, 240, 0]), { p: [1500, 1500, 4000], v: [-150, 0, 0] }, "normal", 0);
    expect(o.move).toBe("highYoyo");
    expect(o.lift[2]).toBeGreaterThan(0.5);
    expect(o.ab).toBeFalse();
  });
  test("slow and not threatened: an extension — unloaded, the afterburner, more speed asked", () => {
    const S = bfmState();
    const o = bfmStep(S, me([0, 0, 4000], [0, 110, 0]), { p: [6000, 0, 4000], v: [0, 150, 0] }, "normal", 0);
    expect(o.move).toBe("extend");
    expect(o.n).toBeLessThan(1);
    expect(o.ab).toBeTrue();
    expect(o.spd).toBeGreaterThan(185);
  });
  test("slow, side by side, him on its six: an ace scissors — reversals as he crosses its 3–9 line; a novice only breaks", () => {
    const S = bfmState();
    const a = bfmStep(S, me([0, 0, 4000], [0, 110, 0]), { p: [-200, -400, 4000], v: [60, 100, 0] }, "ace", 0);
    expect(a.move).toBe("scissors");
    const N = bfmState();
    expect(bfmStep(N, me([0, 0, 4000], [0, 110, 0]), { p: [-200, -400, 4000], v: [60, 100, 0] }, "novice", 0).move).toBe("break");
  });
  test("a missile coming: beamed, decoys out — before anything else", () => {
    const S = bfmState();
    const o = bfmStep(S, me([0, 0, 4000], [0, 200, 0]), { p: [0, 700, 4000], v: [0, 190, 0] }, "ace", 0, { p: [0, 6000, 4000] });
    expect(o.move).toBe("defendMissile");
    // (the missile ahead — north —: turned to put it on its beam, east or west: the lift sideways)
    expect(Math.abs(o.lift[0])).toBeGreaterThan(0.3);
  });
  test("the missile gone: its defence let go at once (no stale threat read — the fight's frame threw on it, 1 Dec 2026)", () => {
    const S = bfmState();
    const a = bfmStep(S, me([0, 0, 4000], [0, 200, 0]), { p: [0, 3000, 4000], v: [0, -190, 0] }, "ace", 0, { p: [0, 6000, 4000] });
    expect(a.move).toBe("defendMissile");
    const b = bfmStep(S, me([0, 0, 4000], [0, 200, 0]), { p: [0, 3000, 4000], v: [0, -190, 0] }, "ace", 0.05, null);
    expect(b.move).not.toBe("defendMissile");
    expect(S.seen.defendMissile).toBe(1);
  });
  test("low and diving: the recovery first — wings level, nose up", () => {
    const S = bfmState();
    const o = bfmStep(S, { ...me([0, 0, 400], [0, 150, -60]), agl: 400 }, { p: [0, -600, 400], v: [0, 200, 0] }, "ace", 0);
    expect(o.move).toBe("recover");
    expect(o.lift[2]).toBeGreaterThan(0.6);
  });
  test("the lift as a bank: towards the right — right wing down (+); straight up — wings level", () => {
    expect(bfmToCmd({ lift: [0.7, 0, 0.7], n: 2 } as never, [0, 200, 0]).bank).toBeCloseTo(45 * D, 3);
    expect(bfmToCmd({ lift: [0, 0, 1], n: 1 } as never, [0, 200, 0]).bank).toBeCloseTo(0, 6);
  });
});

// ---- a fight on the real flight model: two F-35 AiJets, in a local frame over Toulon
const lat = 43.0 * D,
  lon = 6.0 * D;
const base = geodeticToCart(WGS84_A, WGS84_F, lat, lon, 0) as V3;
const E: V3 = [-Math.sin(lon), Math.cos(lon), 0];
const N: V3 = [-Math.sin(lat) * Math.cos(lon), -Math.sin(lat) * Math.sin(lon), Math.cos(lat)];
const U: V3 = [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
const toEcef = (l: V3): V3 => [0, 1, 2].map((k) => base[k]! + E[k]! * l[0] + N[k]! * l[1] + U[k]! * l[2]) as V3;
const vEcef = (l: V3): V3 => [0, 1, 2].map((k) => E[k]! * l[0] + N[k]! * l[1] + U[k]! * l[2]) as V3;
const loc = (x: readonly number[]): V3 => {
  const d = [x[0]! - base[0], x[1]! - base[1], x[2]! - base[2]];
  return [
    d[0]! * E[0] + d[1]! * E[1] + d[2]! * E[2],
    d[0]! * N[0] + d[1]! * N[1] + d[2]! * N[2],
    d[0]! * U[0] + d[1]! * U[1] + d[2]! * U[2],
  ];
};
const vloc = (x: readonly number[]): V3 => [
  x[0]! * E[0] + x[1]! * E[1] + x[2]! * E[2],
  x[0]! * N[0] + x[1]! * N[1] + x[2]! * N[2],
  x[0]! * U[0] + x[1]! * U[1] + x[2]! * U[2],
];

/** a fight of `secs` [s] from a neutral pass (head-on, 6 km apart, 4 000 m): each side's time with the guns on the other, its lowest
 *  height, its slowest speed, the manoeuvres flown */
function fight(a: BfmLevel, b: BfmLevel, secs = 150) {
  const ATM = solarBody("earth")!.atmosphere;
  const J = [
    new AiJet(toEcef([0, -3000, 4000]), vEcef([0, 200, 0]), undefined, AI_PROFILES.f35),
    new AiJet(toEcef([300, 3000, 4000]), vEcef([0, -200, 0]), undefined, AI_PROFILES.f35),
  ];
  const lv = [a, b];
  const S = [bfmState(), bfmState()];
  const gunT = [0, 0],
    off = [0, 0],
    low = [Infinity, Infinity],
    slow = [Infinity, Infinity];
  const dt = 1 / 30;
  for (let t = 0; t < secs; t += dt) {
    const st = J.map((j) => ({ p: loc(j.p), v: vloc(j.v) }));
    for (let i = 0; i < 2; i++) {
      const o = bfmStep(S[i]!, { ...st[i]!, nMax: 7, corner: 185, agl: st[i]!.p[2] }, st[1 - i]!, lv[i]!, t);
      // (an instructor's measures, the same for both: offensive — in his rear quarter, its nose within 45° of him, within 3 km —, and a
      // real gun solution — within 1 000 m, its nose within 1.5° of the lead)
      const G0 = o.geo;
      if (G0.range < 3000 && G0.ata < 45 * D && G0.aa < 60 * D) off[i]! += dt;
      const b = st[1 - i]!;
      const tofL = Math.min(G0.range / 1000, 1.5);
      const lead = [0, 1, 2].map((k) => b.p[k]! + b.v[k]! * tofL - st[i]!.p[k]!) as V3;
      const vi = st[i]!.v;
      const offLead = Math.acos(
        Math.min(1, (lead[0] * vi[0] + lead[1] * vi[1] + lead[2] * vi[2]) / (Math.hypot(...lead) * Math.hypot(...vi))),
      );
      if (G0.range < 1000 && offLead < 1.5 * D) gunT[i]! += dt;
      const c = bfmToCmd(o, st[i]!.v);
      J[i]!.step(dt, { bank: c.bank, gamma: c.gamma, n: c.n, spd: c.spd, ab: c.ab }, ATM);
      low[i] = Math.min(low[i]!, st[i]!.p[2]);
      slow[i] = Math.min(slow[i]!, Math.hypot(...st[i]!.v));
    }
  }
  return { gunT, off, low, slow, seen: S.map((s) => s.seen) };
}

describe("a fight on the real flight model", () => {
  test("an ace against a novice from a head-on pass: the ace offensive half as long again at least; neither into the ground (the gun solutions said, not judged)", () => {
    const r = fight("ace", "novice");
    console.log(
      `  ace vs novice: offensive ${r.off.map((x) => x.toFixed(0))} s · guns ${r.gunT.map((x) => x.toFixed(1))} s · lowest ${r.low.map((x) => x.toFixed(0))} m · slowest ${r.slow.map((x) => x.toFixed(0))} m/s · ${JSON.stringify(r.seen)}`,
    );
    expect(r.off[0]!).toBeGreaterThan(r.off[1]! * 1.5);
    expect(Math.min(...r.low)).toBeGreaterThan(300);
  }, 60_000);
  test("two aces: the manoeuvres flown — breaks, yo-yos, scissors or extensions —, never stopped in the air (a scissors' slowest over 35 m/s)", () => {
    const r = fight("ace", "ace");
    console.log(
      `  ace vs ace: offensive ${r.off.map((x) => x.toFixed(0))} s · guns ${r.gunT.map((x) => x.toFixed(1))} s · lowest ${r.low.map((x) => x.toFixed(0))} m · slowest ${r.slow.map((x) => x.toFixed(0))} m/s · ${JSON.stringify(r.seen)}`,
    );
    const kinds = new Set(r.seen.flatMap((s) => Object.keys(s)));
    expect(kinds.size).toBeGreaterThanOrEqual(4);
    expect(Math.min(...r.slow)).toBeGreaterThan(35);
    expect(Math.min(...r.low)).toBeGreaterThan(300);
  }, 60_000);
});

describe("the fight's hostile fighters on the brain (game/combat.ts)", () => {
  test("an aggressor 6 km ahead, head-on: on its real flight model, it turns behind a player flying straight, fires its gun; never into the ground", async () => {
    const { CombatWorld, LOADOUTS } = await import("../src/game/combat");
    let s = 7;
    const rand = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const W = new CombatWorld([{ kind: "fighter", at: [6000, 0, 4000], hdg: 270, speed: 220 }], LOADOUTS.gun, () => 0, rand);
    W.opts = { ...W.opts, skill: "ace", enemyMissiles: false, invulnerable: true };
    const P = { p: [0, 0, 4000] as V3, v: [200, 0, 0] as V3, fwd: [1, 0, 0] as V3, up: [0, 0, 1] as V3 };
    let behind = 0,
      reds = 0,
      low = Infinity;
    for (let t = 0; t < 120; t += 1 / 60) {
      P.p = [P.p[0] + P.v[0] / 60, P.p[1], P.p[2]];
      W.step(1 / 60, P);
      const q = W.targets[0]!;
      low = Math.min(low, q.p[2]);
      // (behind the player: within 2 km, in his rear quarter)
      const r: V3 = [q.p[0] - P.p[0], q.p[1] - P.p[1], q.p[2] - P.p[2]];
      if (Math.hypot(...r) < 2000 && r[0] < 0 && Math.abs(r[1]) < Math.abs(r[0])) behind += 1 / 60;
      reds = Math.max(reds, W.rounds.filter((x) => x.owner === "red").length);
    }
    const B = W.bfmOf(W.targets[0]!.id);
    console.log(
      `  aggressor: behind ${behind.toFixed(0)} s, rounds in the air at most ${reds}, lowest ${low.toFixed(0)} m, ${JSON.stringify(B)}`,
    );
    expect(W.targets[0]!.jet).toBeDefined();
    expect(behind).toBeGreaterThan(20);
    expect(reds).toBeGreaterThan(0);
    expect(low).toBeGreaterThan(500);
  }, 60_000);
});
