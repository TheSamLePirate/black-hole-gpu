import { describe, expect, test } from "bun:test";
import { aeroForces, airAt } from "../src/aero";
import {
  blastHit,
  damageAero,
  damagePack,
  damageRead,
  effectsOf,
  extinguish,
  freshDamage,
  hitZone,
  NO_EFFECTS,
  smokePoints,
  stepDamage,
  zoneAt,
} from "../src/game/damage";
import { AI_PROFILES, AiJet } from "../src/game/aijet";
import { toCraft } from "../src/game/combat";
import { solarBody } from "../src/system/solar";
import { geodeticToCart, WGS84_A, WGS84_F } from "../src/system/ellipsoid";
import { VESSELS } from "../src/vessels";

// The damage by zones (docs/PLAN-GUERRE-AAA.md, W4): where a hit lands, what it does to the flight — the roll a half wing's lost lift
// gives, the thrust an engine on fire or failed still gives, the authority left —, the fire burning on until put out.

const D = Math.PI / 180;
type V3 = [number, number, number];
const never = () => 0.99;
const always = () => 0;

describe("zones", () => {
  test("the F-35's: the engine aft, the wings out, the fins and the stabilators at the tail", () => {
    expect(zoneAt("f35", [0, 1, -4])).toBe("eng1");
    expect(zoneAt("f35", [4, 1.2, -2])).toBe("wingL");
    expect(zoneAt("f35", [-4, 1.2, -2])).toBe("wingR");
    expect(zoneAt("f35", [1.2, 2.6, -5.5])).toBe("fin");
    expect(zoneAt("f35", [2.5, 1, -6])).toBe("tail");
    expect(zoneAt("f35", [0, 1.5, 4])).toBe("body");
  });
  test("the A320's: the left engine is engine 1, the wings, the tail", () => {
    expect(zoneAt("a320", [5.6, 0.5, 0])).toBe("eng1");
    expect(zoneAt("a320", [-5.6, 0.5, 0])).toBe("eng2");
    expect(zoneAt("a320", [12, 2.5, -2])).toBe("wingL");
    expect(zoneAt("a320", [-12, 2.5, -2])).toBe("wingR");
    expect(zoneAt("a320", [0, 6, -16])).toBe("fin");
    expect(zoneAt("a320", [5, 3, -16])).toBe("tail");
    expect(zoneAt("a320", [0, 3, 10])).toBe("body");
  });
});

describe("where a round struck, in the craft's frame (game/combat.ts toCraft)", () => {
  test("flying north, level: a round passing 3.5 m east of him struck his right wing; 6 m aft, low: the engine", () => {
    const P = { p: [0, 0, 1000] as V3, v: [0, 200, 0] as V3, fwd: [0, 1, 0] as V3, up: [0, 0, 1] as V3 };
    const right = toCraft(P, [3.5, -2, 0.2]);
    expect(right[0]).toBeCloseTo(-3.5, 6);
    expect(zoneAt("f35", [right[0], right[1] + 1.2, right[2]])).toBe("wingR");
    const aft = toCraft(P, [0, -4.5, 0]);
    expect(zoneAt("f35", [aft[0], aft[1] + 1.2, aft[2] - 1.6])).toBe("eng1");
  });
  test("banked 90° right (his top to the east): a round from the east is under him", () => {
    const P = { p: [0, 0, 1000] as V3, v: [0, 200, 0] as V3, fwd: [0, 1, 0] as V3, up: [1, 0, 0] as V3 };
    const r = toCraft(P, [3, 0, 0]);
    expect(r[1]).toBeCloseTo(3, 6);
    expect(Math.abs(r[0])).toBeLessThan(1e-9);
  });
});

describe("hits and their effects", () => {
  test("untouched: no effect at all (the readers' fast path)", () => {
    expect(effectsOf(freshDamage("f35"))).toBe(NO_EFFECTS);
    expect(effectsOf(null)).toBe(NO_EFFECTS);
  });
  test("a gun's rounds on the left wing: its lift lost, the roll's authority cut, the drag up, the load limit down", () => {
    const d = freshDamage("f35");
    const said = [0, 1, 2, 3].flatMap(() => hitZone(d, "wingL", 0.09, never));
    const fx = effectsOf(d);
    expect(d.hp.wingL).toBeCloseTo(0.576, 3);
    expect(said).toContain("LEFT WING DAMAGED");
    expect(fx.liftLossL).toBeGreaterThan(0.35);
    expect(fx.liftLossR).toBe(0);
    expect(fx.auth[2]).toBeLessThan(0.75);
    expect(fx.auth[0]).toBe(1);
    expect(fx.dragCd).toBeGreaterThan(0.01);
    expect(fx.gScale).toBeLessThan(0.8);
  });
  test("an engine hit: a fire (the dice), burning on — thrust lost, the engine failed at 75 % —, until the extinguisher", () => {
    const d = freshDamage("a320");
    expect(hitZone(d, "eng1", 0.09, always)).toEqual(["ENG 1 FIRE"]);
    let fx = effectsOf(d);
    expect(fx.fire).toEqual([true, false]);
    expect(fx.engine[0]).toBeLessThan(0.75);
    expect(fx.engine[1]).toBe(1);
    expect(fx.smoke).toBe(1);
    const said: string[] = [];
    for (let t = 0; t < 20; t += 0.1) said.push(...stepDamage(d, 0.1));
    expect(said).toContain("ENG 1 FAILED");
    fx = effectsOf(d);
    expect(fx.engine[0]).toBe(0);
    expect(fx.thrust).toBe(0.5);
    expect(extinguish(d, always)).toBeTrue();
    expect(d.eng[0].fire).toBeNull();
    expect(d.bottles).toBe(1);
    // (the other engine never burnt: nothing to put out there)
    expect(extinguish(d, always)).toBeFalse();
  });
  test("the F-35's one engine: an eng2 hit is its engine", () => {
    const d = freshDamage("f35");
    hitZone(d, "eng2", 0.4, never);
    expect(d.hp.eng1).toBe(1);
    expect(d.eng[0].out).toBeTrue();
    expect(effectsOf(d).thrust).toBe(0);
  });
  test("a holed fuselage leaks; a missile's blast on the left spreads over that side", () => {
    const d = freshDamage("f35");
    hitZone(d, "body", 0.4, never);
    expect(effectsOf(d).leak).toBeGreaterThan(0.2);
    const b = freshDamage("a320");
    let k = 0;
    const r = () => [0.5, 0.2, 0.7, 0.4, 0.9, 0.1, 0.3, 0.6, 0.8][k++ % 9]!;
    blastHit(b, [1, 0, 0.2], 0.6, r);
    expect(b.hp.wingR + b.hp.eng2).toBe(0);
    expect(b.hp.wingL + b.hp.eng1 + b.hp.body).toBeGreaterThan(0.3);
  });
});

describe("the air's forces", () => {
  const air = airAt(solarBody("earth")!.atmosphere, 3000);
  const A = VESSELS.f35.aero;
  const span = Math.sqrt(A.wing!.AR * A.wing!.S);
  const v: V3 = [0, -200 * Math.sin(4 * D), 200 * Math.cos(4 * D)];
  const u: V3 = [v[0] / 200, v[1] / 200, v[2] / 200];
  test("the left half wing's lift lost: less lift, a moment rolling it left (the nose axis, −), more drag", () => {
    const base = aeroForces(A, v, air);
    const d = freshDamage("f35");
    hitZone(d, "wingL", 0.5, never);
    const out = damageAero({ ...base, F: [...base.F], M: [...base.M] }, u, effectsOf(d), { S: A.wing!.S, span });
    expect(out.L).toBeLessThan(base.L * 0.8);
    expect(out.D).toBeGreaterThan(base.D);
    expect(out.M[2]! - base.M[2]!).toBeLessThan(-0.1 * base.L);
  });
  test("the right's: the other way", () => {
    const base = aeroForces(A, v, air);
    const d = freshDamage("f35");
    hitZone(d, "wingR", 0.5, never);
    const out = damageAero({ ...base, F: [...base.F], M: [...base.M] }, u, effectsOf(d), { S: A.wing!.S, span });
    expect(out.M[2]! - base.M[2]!).toBeGreaterThan(0.1 * base.L);
  });
});

describe("the AI flying damaged", () => {
  const ATM = solarBody("earth")!.atmosphere;
  const jet = () => {
    const lat = 43.1 * D,
      lon = 5.9 * D;
    const p = geodeticToCart(WGS84_A, WGS84_F, lat, lon, 3000) as V3;
    const east: V3 = [-Math.sin(lon), Math.cos(lon), 0];
    return new AiJet(
      p,
      east.map((x) => x * 200),
      undefined,
      AI_PROFILES.f35,
    );
  };
  test("a wing lightly hit: the ailerons hold it level, a little bank off", () => {
    const J = jet();
    const d = freshDamage("f35");
    hitZone(d, "wingL", 0.1, never);
    J.damage = effectsOf(d);
    for (let t = 0; t < 20; t += 1 / 30) J.step(1 / 30, { bank: 0, gamma: 0, spd: 200 }, ATM);
    expect(Math.abs(J.phi)).toBeLessThan(10 * D);
  });
  test("a wing shot away: it flies on (an F-15 landed so), its ailerons holding it level — a roll towards the good wing slower", () => {
    const d = freshDamage("f35");
    hitZone(d, "wingL", 0.7, never);
    const J = jet();
    J.damage = effectsOf(d);
    for (let t = 0; t < 8; t += 1 / 30) J.step(1 / 30, { bank: 0, gamma: 0, spd: 200 }, ATM);
    expect(Math.abs(J.phi)).toBeLessThan(5 * D);
    // (the time to 60° of bank each way: to the right — against the drift — the longer)
    const timeTo = (bank: number) => {
      const K = jet();
      K.damage = effectsOf(d);
      for (let t = 0; t < 3; t += 1 / 30) K.step(1 / 30, { bank: 0, gamma: 0, spd: 200 }, ATM);
      for (let t = 0; t < 10; t += 1 / 30) {
        K.step(1 / 30, { bank, gamma: 0, spd: 200 }, ATM);
        if (Math.abs(K.phi) > 0.95 * Math.abs(bank)) return t;
      }
      return 10;
    };
    expect(timeTo(60 * D)).toBeGreaterThan(timeTo(-60 * D) * 1.3);
  });
  test("the wing and the stabilators gone: no roll authority left to hold it — it rolls over", () => {
    const J = jet();
    const d = freshDamage("f35");
    hitZone(d, "wingL", 0.7, never);
    hitZone(d, "tail", 0.5, never);
    hitZone(d, "body", 0.7, never);
    J.damage = effectsOf(d);
    let worst = 0;
    for (let t = 0; t < 8; t += 1 / 30) {
      J.step(1 / 30, { bank: 0, gamma: 0, spd: 200 }, ATM);
      worst = Math.max(worst, Math.abs(J.phi));
    }
    expect(worst).toBeGreaterThan(90 * D);
  });
  test("its engine failed: no thrust — it slows where an undamaged one holds its speed", () => {
    const J = jet();
    const K = jet();
    const d = freshDamage("f35");
    hitZone(d, "eng1", 0.4, never);
    J.damage = effectsOf(d);
    for (let t = 0; t < 30; t += 1 / 30) {
      J.step(1 / 30, { bank: 0, gamma: 0, spd: 200 }, ATM);
      K.step(1 / 30, { bank: 0, gamma: 0, spd: 200 }, ATM);
    }
    expect(K.V).toBeGreaterThan(195);
    expect(J.V).toBeLessThan(K.V - 20);
  });
});

describe("for the room and the eye", () => {
  test("packed and read back: its zones, its engine's fire — what the others draw; a bad pack refused", () => {
    const d = freshDamage("a320");
    hitZone(d, "eng2", 0.1, always);
    hitZone(d, "wingL", 0.2, never);
    const p = damagePack(d)!;
    expect(p.length).toBe(10);
    const r = damageRead("a320", p)!;
    expect(r.hp.wingL).toBeCloseTo(d.hp.wingL, 2);
    expect(r.eng[1].fire).not.toBeNull();
    expect(
      smokePoints(r)
        .map((m) => m.key)
        .sort(),
    ).toEqual(["e1", "wingL"]);
    expect(damagePack(freshDamage("f35"))).toBeNull();
    expect(damageRead("f35", [1, 2, 3])).toBeNull();
    expect(damageRead("f35", Array(10).fill(Number.NaN))).toBeNull();
    // (bounded: a share past 1 read as 1)
    expect(damageRead("f35", [5, 0, 0, 0, 0, 0, 0, 0, 0, 0])!.hp.eng1).toBe(1);
  });
});
