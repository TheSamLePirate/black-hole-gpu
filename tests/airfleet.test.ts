import { afterEach, describe, expect, test } from "bun:test";
import type { PossessTo } from "../src/controller/airfleet";
import { LIGHT, memberName, memberSlot, visPack, visRead, wingsOut } from "../src/controller/wingmen";
import { SENSOR } from "../src/radar/picture";
import { cruise } from "./helpers/envelope";
import { resetFlights } from "./helpers/flight";

// The air fleet (docs/PLAN-GUERRE-AAA.md, W1 — controller/airfleet.ts): an A320 added to an F-35's flight, flown by the AI on
// its own aerodynamics in its place (three times as far out as an F-35's), the formation held; a member taken over: the pilot
// sent to its pose, the craft he leaves an AI member in the place taken.

afterEach(resetFlights);

const dist = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);

describe("the formation's places by wingspan", () => {
  test("an A320 in an F-35's flight flies a wingspan and a half of its own out at least", () => {
    for (const shape of ["diamond", "echelonR", "vic", "trail"] as const)
      for (const k of [2, 3, 4]) {
        const s = memberSlot(shape, k, "tight", "f35", "a320");
        expect(Math.hypot(s.right, s.back)).toBeGreaterThanOrEqual(1.5 * 35.8 - 1e-6);
      }
  });
  test("the members past Four: a second echelon, right and left in turn, farther back each row", () => {
    const s5 = memberSlot("diamond", 5, "normal", "f35", "f35");
    const s6 = memberSlot("diamond", 6, "normal", "f35", "f35");
    const s7 = memberSlot("diamond", 7, "normal", "f35", "f35");
    expect(Math.sign(s5.right)).toBe(-Math.sign(s6.right));
    expect(s7.back).toBeGreaterThan(s5.back);
  });
});

/** Our F-35 at 6 km, 230 m/s on its holds, two wingmen in the diamond. */
function flightOf() {
  const run = cruise(6000, 230, 0.7);
  const { c } = run;
  c.s.wind = 0;
  c.jetToggle("ap");
  c.jetToggle("athr");
  c.s.formShape = "diamond";
  c.s.formSpacing = "normal";
  c.s.wingmen = 2;
  run.fly(1);
  return run;
}

describe("an A320 in the fleet", () => {
  test("added behind: flown by the AI on the A320's profile, its place held within 60 m after 90 s", () => {
    const { c, fly, msgs } = flightOf();
    expect(c.fleetAdd("a320")).toBeNull();
    const w = c.wing!.list.find((x) => x.k === 5)!;
    expect(w.jet.prof.id).toBe("a320");
    expect(w.extra).toBeTrue();
    expect(memberName(w)).toBe("AFR105");
    expect(msgs.some((m) => m.includes("AFR105"))).toBeTrue();
    fly(90);
    expect(w.alive).toBeTrue();
    expect(w.jet.crashed).toBeFalse();
    expect(w.dist).toBeLessThan(60);
    // (the setting's wingmen kept beside it)
    expect(c.wing!.list.map((x) => x.k)).toEqual([2, 3, 5]);
    expect(c.fleetMembers().map((m) => m.type)).toEqual(["f35", "f35", "f35", "a320"]);
  });

  test("kept when the wingmen are set to none", () => {
    const { c, fly } = flightOf();
    c.fleetAdd("a320");
    c.s.wingmen = 0;
    fly(10);
    expect(c.wing?.list.map((x) => x.k)).toEqual([5]);
  });
});

describe("a member taken over", () => {
  test("the pilot sent to its pose; the F-35 he leaves an AI member in its place, flying on", () => {
    const { c, fly } = flightOf();
    c.fleetAdd("a320");
    fly(30);
    const asked: PossessTo[] = [];
    c.onPossess = (q) => (asked.push(q), null);
    const w = c.wing!.list.find((x) => x.k === 5)!;
    const there = [...w.jet.p];
    const me = c.netOwn()!;
    expect(c.possess(5)).toBeNull();
    expect(asked).toHaveLength(1);
    expect(asked[0]!.type).toBe("a320");
    expect(dist(asked[0]!.p, there)).toBeLessThan(1);
    const left = c.wing!.list.find((x) => x.k === 5)!;
    expect(left.jet.prof.id).toBe("f35");
    expect(left.extra).toBeTrue();
    expect(dist(left.jet.p, me.p)).toBeLessThan(1);
    expect(Math.abs(left.jet.V - Math.hypot(...me.v))).toBeLessThan(0.5);
    // (the airliner's callsign kept for when the pilot leaves it)
    expect(c.possessCs).toBe("AFR105");
    // (the F-35 left flies on — the stub did not move the pilot: it rejoins its place about him)
    fly(20);
    expect(left.alive).toBeTrue();
    expect(left.jet.crashed).toBeFalse();
  });

  test("refused: an unknown member, on the ground, with no page to place the pilot", () => {
    const { c } = flightOf();
    expect(c.possess(7)).toContain("Seven");
    c.fleetAdd("a320");
    c.onPossess = undefined;
    expect(c.possess(5)).not.toBeNull();
  });
});

describe("the TCAS and the fleet", () => {
  test("its own members heard by their transponders, never called: no TA nor RA while they join and swap", () => {
    const { c, fly } = flightOf();
    c.fleetAdd("a320");
    c.onPossess = () => null;
    let heard = 0;
    const called: string[] = [];
    for (let i = 0; i < 60; i++) {
      fly(1);
      // (a swap at 20 s: the members closing on their new places)
      if (i === 20) c.possess(2);
      heard = Math.max(heard, (c.picture?.tracks ?? []).filter((T) => T.id.startsWith("wng:") && T.sensors & SENSOR.TCAS).length);
      for (const a of c.tcas) if (a.id.startsWith("wng:") && (a.level === "TA" || a.level === "RA")) called.push(`${a.id} ${a.level}`);
    }
    // (the control: they are heard — what the TCAS leaves out is there to be left out)
    expect(heard).toBeGreaterThan(0);
    expect(called).toEqual([]);
  });
});

describe("the fleet sent to the room", () => {
  test("every member, the A320 with its type and callsign (others draw it as an airliner, Crew names it)", () => {
    const { c, fly } = flightOf();
    c.fleetAdd("a320");
    c.fleetAdd("f35");
    fly(2);
    const out = wingsOut(c);
    expect(out.map((w) => w.k)).toEqual([2, 3, 5, 6]);
    expect(out.find((w) => w.k === 5)).toMatchObject({ t: "a320", cs: "AFR105" });
    expect(out.find((w) => w.k === 6)?.t).toBeUndefined();
    // (the pilot's picture — what Crew draws —: each member typed)
    const tracks = (c.picture?.tracks ?? []).filter((T) => T.id.startsWith("wng:"));
    expect(tracks.find((T) => T.id === "wng:5")?.type).toBe("A320");
    expect(tracks.find((T) => T.id === "wng:2")?.type).toBe("F-35");
  });
});

describe("what each member shows (Sam: every craft's data sent, so that it is drawn right)", () => {
  test("its configuration and lights: gear up and strobes in cruise; the gear moved down over its time with its leader's", () => {
    const { c, fly } = flightOf();
    c.fleetAdd("a320");
    fly(5);
    const A = c.wing!.list.find((w) => w.k === 5)!;
    expect(A.vis).toMatchObject({ gear: 0, flaps: 0 });
    expect(A.vis!.lights & LIGHT.STROBE).toBeTruthy();
    expect(A.vis!.throttle).toBeGreaterThan(0);
    // (the leader's gear down: the members' follow in formation, over their travel — the A320's 10 s)
    c.gearDown = true;
    fly(3);
    expect(A.vis!.gear).toBeGreaterThan(0.2);
    expect(A.vis!.gear).toBeLessThan(0.5);
    fly(9);
    expect(A.vis!.gear).toBe(1);
    expect(A.vis!.lights & LIGHT.LANDING).toBeTruthy();
  });

  test("sent to the room packed and read back the same; a hostile packet bounded", () => {
    const { c, fly } = flightOf();
    c.fleetAdd("a320");
    fly(3);
    const w = wingsOut(c).find((x) => x.k === 5)!;
    const back = visRead(w.s)!;
    const mine = c.wing!.list.find((x) => x.k === 5)!.vis!;
    for (const k of ["throttle", "gear", "flaps", "brake", "alpha", "lights"] as const) expect(back[k]).toBeCloseTo(mine[k], 1);
    expect(visRead([9, 9, 9, 9, 9, 9, 9, 9, 999, 255])).toMatchObject({ throttle: 1, boost: 2.5, gear: 1, alpha: 60, lights: 31 });
    expect(visRead([1, 2])).toBeNull();
    expect(visRead(visPack(mine))).not.toBeNull();
  });
});
