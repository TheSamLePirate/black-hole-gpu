import { describe, expect, test } from "bun:test";
import { AI_PROFILES, AiJet, headingOf } from "../src/game/aijet";
import { altHoldGamma, hdgHoldBank } from "../src/game/jet";
import { solarBody } from "../src/system/solar";
import { cartToGeodetic, geodeticToCart, WGS84_A, WGS84_F } from "../src/system/ellipsoid";

// The AI craft's types (docs/PLAN-GUERRE-AAA.md, W1): the A320 flown by the AI on its own aerodynamics (JSBSim's —
// a320/aero.ts) and its CFM56s, within Airbus's normal law; the F-35 as before.

const D = Math.PI / 180;
type V3 = [number, number, number];

/** A craft at `h` m over Toulon, flying east at `V` m/s, level. */
function at(h: number, V: number, prof = AI_PROFILES.a320) {
  const lat = 43.1 * D,
    lon = 5.9 * D;
  const p = geodeticToCart(WGS84_A, WGS84_F, lat, lon, h) as V3;
  const east: V3 = [-Math.sin(lon), Math.cos(lon), 0];
  return new AiJet(
    p,
    east.map((x) => x * V),
    undefined,
    prof,
  );
}

const ATM = () => solarBody("earth")!.atmosphere;
const altOf = (J: AiJet) => cartToGeodetic(WGS84_A, WGS84_F, J.p as V3).h;

/** Flies a heading and height held for `secs` [s], returns the worst errors after the first 30 s. */
function hold(J: AiJet, hdg: number, alt: number, spd: number, secs: number) {
  let worstAlt = 0,
    worstSpd = 0,
    worstN = 0;
  for (let t = 0; t < secs; t += 1 / 30) {
    const cmd = {
      bank: hdgHoldBank(headingOf(J.p, J.v), hdg, J.prof.bankMax),
      gamma: altHoldGamma(altOf(J), alt, J.V),
      spd,
    };
    J.step(1 / 30, cmd, ATM());
    if (t > 30) {
      worstAlt = Math.max(worstAlt, Math.abs(altOf(J) - alt));
      worstSpd = Math.max(worstSpd, Math.abs(J.V - spd));
    }
    worstN = Math.max(worstN, J.n);
  }
  return { worstAlt, worstSpd, worstN };
}

describe("the AI's A320", () => {
  test("holds its cruise: height within 30 m, speed within 3 m/s, its load under 2.5 g", () => {
    const J = at(10_000, 230);
    const r = hold(J, 90 * D, 10_000, 230, 120);
    expect(J.crashed).toBeFalse();
    expect(r.worstAlt).toBeLessThan(30);
    expect(r.worstSpd).toBeLessThan(3);
    expect(r.worstN).toBeLessThanOrEqual(2.5 + 1e-6);
    // (no afterburner: an airliner)
    expect(J.ab).toBe(0);
  });

  test("turns at 33° of bank at most, slower than the F-35", () => {
    const A = at(6000, 200);
    const F = at(6000, 200, AI_PROFILES.f35);
    let bankA = 0;
    for (let t = 0; t < 20; t += 1 / 30) {
      for (const J of [A, F])
        J.step(
          1 / 30,
          { bank: hdgHoldBank(headingOf(J.p, J.v), 270 * D, J.prof.bankMax), gamma: altHoldGamma(altOf(J), 6000, J.V), spd: 200 },
          ATM(),
        );
      bankA = Math.max(bankA, Math.abs(A.phi));
    }
    expect(bankA).toBeLessThanOrEqual(33 * D + 1e-6);
    // (the F-35 turned more in the same 20 s)
    const turned = (J: AiJet) => Math.abs(((headingOf(J.p, J.v) - 90 * D + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
    expect(turned(F)).toBeGreaterThan(turned(A));
  });

  test("an engine out: the thrust halved, the speed it can hold falls", () => {
    const J = at(10_000, 230);
    J.thrustShare = 0.5;
    hold(J, 90 * D, 10_000, 240, 90);
    expect(J.V).toBeLessThan(236);
  });

  test("a heavy airliner (an A380, ×3.6) climbs and holds 220 m/s as the A320 does — its thrust scaled with its mass", () => {
    const J = at(3000, 200);
    J.massScale = 3.6;
    hold(J, 90 * D, 4000, 220, 120);
    expect(Math.abs(altOf(J) - 4000)).toBeLessThan(60);
    expect(Math.abs(J.V - 220)).toBeLessThan(5);
  });

  test("a heavier airliner on the A320's: its mass scaled, its cruise held the same", () => {
    const J = at(10_000, 230);
    J.massScale = 1.6;
    const r = hold(J, 90 * D, 10_000, 230, 90);
    expect(J.mass).toBeGreaterThan(80_000);
    expect(r.worstAlt).toBeLessThan(40);
  });
});

describe("the AI's F-35 unchanged", () => {
  test("its own profile by default, its afterburner", () => {
    const J = at(6000, 230, AI_PROFILES.f35);
    expect(new AiJet(J.p, J.v).prof.id).toBe("f35");
    const r = hold(J, 90 * D, 6000, 300, 60);
    expect(r.worstAlt).toBeLessThan(30);
  });
});
