import { describe, expect, test } from "bun:test";
import { AIR_MISSIONS } from "../src/game/airmissions";
import { CombatWorld, LOADOUTS } from "../src/game/combat";
import { checkMission } from "../src/game/mission";

// The A320 at war (docs/PLAN-GUERRE-AAA.md, W9): a fighter sent after a friendly craft — a cargo — goes after it, not after the player, and
// its rounds hit it (the bandits' rounds hit the friends in their stream, not only the player); the mission « Escorte d'un cargo » checked.

type V3 = [number, number, number];
const player = (p: V3) => ({ p, v: [0, 200, 0] as V3, fwd: [0, 1, 0] as V3, up: [0, 0, 1] as V3 });

describe("a fighter sent after a cargo", () => {
  test("it closes on the cargo — the player far the other way —, its gun hitting it", () => {
    let seed = 7;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const W = new CombatWorld(
      [
        { kind: "airliner", at: [0, 0, 6000], hdg: 90, speed: 190, name: "CARGO 01", friendly: true },
        { kind: "fighter", at: [9000, 6000, 6300], hdg: 250, speed: 240, name: "BANDIT" },
      ],
      LOADOUTS.aa,
      () => 0,
      rand,
    );
    W.opts.enemyMissiles = false;
    W.opts.invulnerable = true;
    const [cargo, bandit] = W.targets as [(typeof W.targets)[0], (typeof W.targets)[0]];
    bandit.ai!.prey = cargo.id;
    const P = player([-40_000, -40_000, 6000]);
    const d0 = Math.hypot(bandit.p[0] - cargo.p[0], bandit.p[1] - cargo.p[1]);
    let closest = d0;
    let fired = 0;
    for (let k = 0; k < 20 * 150 && cargo.hp === 80; k++) {
      W.step(0.05, P);
      closest = Math.min(closest, Math.hypot(bandit.p[0] - cargo.p[0], bandit.p[1] - cargo.p[1], bandit.p[2] - cargo.p[2]));
      fired = Math.max(fired, W.rounds.filter((r) => r.owner === "red").length);
    }
    console.log(
      `  the bandit from ${(d0 / 1000).toFixed(1)} km to ${(closest / 1000).toFixed(2)} km of the cargo; the cargo's hp ${cargo.hp.toFixed(0)}, red rounds in the air at most ${fired}; its move ${W.bfmOf(bandit.id)?.move}`,
    );
    expect(closest).toBeLessThan(1500);
    expect(cargo.hp).toBeLessThan(80);
    // (the player, 50 km away, never its target)
    expect(Math.hypot(bandit.p[0] - P.p[0], bandit.p[1] - P.p[1])).toBeGreaterThan(30_000);
  });
});

describe("the mission « Escorte d'un cargo »", () => {
  test("checked: the cargo an A320 of the fleet, the bandits sent after it", () => {
    const spec = AIR_MISSIONS.find((m) => m.id === "cargo-escorte")!.make();
    const { spec: ok, errors } = checkMission(spec);
    expect(errors).toEqual([]);
    expect(ok!.units.find((u) => u.id === "cargo")!.fleet).toBeTrue();
    expect(ok!.units.filter((u) => u.prey === "cargo").length).toBe(2);
    expect(ok!.objectives.map((o) => o.kind)).toEqual(["escort", "destroy"]);
  });
});

describe("a missile's defence: its decoys at the fight's pace, not the frames'", () => {
  test("defending 10 s, a decoy a second — the same at 16 ms steps as at 50 ms", async () => {
    const { bfmState, bfmStep } = await import("../src/game/bfm");
    const count = (dt: number) => {
      const S = bfmState();
      let n = 0;
      for (let t = 0; t < 10; t += dt) {
        const o = bfmStep(
          S,
          { p: [0, 0, 5000], v: [0, 220, 0], nMax: 7, corner: 185, agl: 5000 },
          { p: [0, 3000, 5000], v: [0, 200, 0] },
          "normal",
          t,
          {
            p: [0, -2000, 5000],
          },
        );
        if (o.decoy) n++;
      }
      return n;
    };
    const fine = count(1 / 60),
      coarse = count(0.05);
    console.log(`  decoys in 10 s: ${fine} at 60 steps a second, ${coarse} at 20`);
    expect(Math.abs(fine - coarse)).toBeLessThanOrEqual(1);
    expect(coarse).toBeGreaterThanOrEqual(9);
    expect(coarse).toBeLessThanOrEqual(11);
  });
});
