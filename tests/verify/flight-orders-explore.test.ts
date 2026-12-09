import { beforeAll, describe, expect, test } from "bun:test";
import { Fmgc } from "../../src/a320/fmgc/fmgc";
import { GUIDANCE } from "../../src/controller/guidance";
import { CameraController } from "../../src/controls";
import { fleet } from "../../src/fleet";
import { flightViolations } from "../../src/verify/flight-invariants";
import { guidanceOn, holdsOn } from "../../src/verify/flight-state";
import { guidanceStateOf } from "../../src/verify/machines/guidance";
import type { Run } from "../helpers/flight";
import { explore } from "./explorer";
import { FLIGHT_BASELINE } from "./flight-baseline";
import {
  FLIGHT_ACTIONS,
  type FlightWorld,
  loadEdwardsData,
  onEdwardsRocket,
  PROBE_ACTIONS,
  realClimb,
  teardownWorld,
  WORLDS,
} from "./flight-world";
import { spec, edwardsGround, ALL_WORLDS } from "./flight-explore-lib";

// The aircraft's automations' orders and witnesses on the REAL controller (out of flight-explore.test.ts, 9 Dec 2026 — the full run's
// longest file cut in two): each world's orders engaged where they apply and let go by ⌫ and the craft changed, V11's guards at
// their states, Backspace's words, and the positive and negative witnesses of FLT-1…8 (the defect injected is seen; the
// sound code is clean). The exploration of every sequence and its dated baseline: flight-explore.test.ts.

// (Edwards' real airfields and approaches, whatever file ran before — flight-world.ts loadEdwardsData)
beforeAll(async () => {
  expect(await loadEdwardsData()).toBeGreaterThan(0);
});

describe("aircraft automations' orders and witnesses, on the real controller", () => {
  test("each world's orders engage where they apply (a guard turned too strict is caught too), and ⌫ or the craft changed lets them go", () => {
    const act = new Map(FLIGHT_ACTIONS.map((a) => [a.id, a]));
    const dead: string[] = [];
    const kept: string[] = [];
    for (const w of WORLDS)
      for (const l of w.live) {
        const run = w.setup();
        try {
          let said: unknown;
          for (const id of l.path) {
            said = act.get(id)!.run(run);
            run.fly(1 / 3);
          }
          const on = [...guidanceOn(run.c), ...holdsOn(run.c)] as string[];
          console.log(`  ${w.id}: ${l.path.join(" → ")} → ${l.owner} ${on.includes(l.owner) ? "✓" : "✗"}  (« ${said} »)`);
          if (!on.includes(l.owner)) dead.push(`${w.id}: ${l.path.join(" → ")} did not engage ${l.owner} — « ${said} »`);
          // (then ⌫: everything let go — the bench found the A320's take-off run and FMGC kept by a Backspace nothing checked)
          run.c.releaseAircraft();
          const left = [...guidanceOn(run.c), ...holdsOn(run.c)];
          if (left.length) kept.push(`${w.id}: ${l.path.join(" → ")} → ⌫ kept ${left.join(", ")}`);
        } finally {
          teardownWorld(run);
        }
        // (and the craft changed instead: the one left flies nothing more — clearAircraftModes)
        const run2 = w.setup();
        try {
          for (const id of l.path) {
            act.get(id)!.run(run2);
            run2.fly(1 / 3);
          }
          const other = fleet.active === "a320" ? "f35" : "a320";
          act.get(`switch:${other}`)!.run(run2);
          const left = [...guidanceOn(run2.c), ...holdsOn(run2.c)];
          if (left.length) kept.push(`${w.id}: ${l.path.join(" → ")} → switch:${other} kept ${left.join(", ")}`);
        } finally {
          teardownWorld(run2);
        }
      }
    expect(dead).toEqual([]);
    expect(kept).toEqual([]);
  }, 120_000);

  test("V11's guards at their states — quick, for the mutation bench (its explorer stops before the probes and the ends)", () => {
    const world = (id: string) => ALL_WORLDS.find((w) => w.id === id)!;
    const act = (id: string) => PROBE_ACTIONS.find((a) => a.id === id)!;
    // (the wires refused on the catapult's shuttle — lot 4)
    let run = world("carrier-C").setup();
    try {
      act("cat").run(run);
      run.fly(5);
      expect(guidanceStateOf(run.c)).toBe("f35:cat");
      act("trap").run(run);
      expect(guidanceStateOf(run.c)).toBe("f35:cat");
    } finally {
      teardownWorld(run);
    }
    // (the deck landing and the runway's run refused on the deck — lot 4; the deck take-off there taken: the world is right)
    run = world("deck-B").setup();
    try {
      act("deck").run(run);
      expect(guidanceStateOf(run.c)).toBe("f35:idle");
      act("rwy").run(run);
      expect(guidanceStateOf(run.c)).toBe("f35:idle");
      act("sto").run(run);
      expect(guidanceStateOf(run.c)).toBe("f35:sto");
    } finally {
      teardownWorld(run);
    }
    // (the starts from the ground let go what flies there — the bench's survivors of 9 Dec, their arbiter call taken out: only the
    //  probes saw it. The runway's run on the ILS's rollout lets the approach go; the deck take-off, the war autopilot)
    edwardsGround();
    run = world("air-B").setup();
    try {
      act("ils").run(run);
      for (let t = 0; t < 900 && !(run.c.rolling && run.c.ilsRun?.phase === "rollout"); t += 1 / 3) run.fly(1 / 3);
      expect(guidanceStateOf(run.c)).toBe("f35:ils");
      // (an air-only order refused while it rolls — the arbiter's « in the air », FLT-8: the bench's explorer never rolls a jet)
      act("orbit").run(run);
      act("tanker").run(run);
      expect(guidanceStateOf(run.c)).toBe("f35:ils");
      act("rwy").run(run);
      expect(guidanceStateOf(run.c)).toBe("f35:rwy");
    } finally {
      teardownWorld(run);
    }
    run = world("coast-deck-B").setup();
    try {
      act("war").run(run);
      expect(guidanceStateOf(run.c)).toBe("f35:warAuto");
      act("sto").run(run);
      expect(guidanceStateOf(run.c)).toBe("f35:sto");
    } finally {
      teardownWorld(run);
    }
    // (the orbit: held without the stick, let go by its roll — lot 5)
    run = world("air-B").setup();
    try {
      act("orbit").run(run);
      run.fly(2);
      expect(guidanceStateOf(run.c)).toBe("f35:orbit");
      run.c.touchInput.roll = 0.5;
      run.fly(0.5);
      expect(guidanceStateOf(run.c)).toBe("f35:idle");
    } finally {
      teardownWorld(run);
    }
  }, 120_000);

  test("the war autopilot's landing refused is asked again: the B too heavy over the deck, then light enough (V11 lot 5)", () => {
    // (before: asked once, the refusal left it flying on for ever — controller/warauto.ts; checked failing on that code, 9 Dec)
    const run = ALL_WORLDS.find((w) => w.id === "sea-war-B")!.setup();
    try {
      fleet.fuel.f35 = 1800;
      expect(run.c.warAutoSet()).toContain("War autopilot on");
      run.fly(2);
      expect(run.c.warAuto?.task ?? "").toContain("too heavy");
      expect(run.c.deckRun ?? null).toBeNull();
      fleet.fuel.f35 = 1000;
      run.fly(6);
      expect(run.c.deckRun ?? null).not.toBeNull();
      expect(guidanceStateOf(run.c)).toBe("f35:deck");
    } finally {
      teardownWorld(run);
    }
  });

  test("climb-B stands where the real automatic take-off is a second after its lift-off (V11: set, not rolled, for speed)", () => {
    const fig = (run: Run) => {
      const c = run.c;
      const g = c.geoNow()!;
      const R = c.rwyRun;
      return {
        phase: R?.phase,
        gear: c.gearDown,
        ab: !!c.jetModes.ab,
        rolling: !!c.rolling,
        agl: g.alt - (R?.field ?? g.alt),
        V: c.airFlight.last?.speed ?? 0,
        guidance: guidanceStateOf(c),
      };
    };
    const real = realClimb();
    const a = fig(real);
    teardownWorld(real);
    const set = WORLDS.find((w) => w.id === "climb-B")!.setup();
    const b = fig(set);
    teardownWorld(set);
    console.log(`  real ${JSON.stringify(a)}\n  set  ${JSON.stringify(b)}`);
    expect([b.phase, b.gear, b.ab, b.rolling, b.guidance]).toEqual([a.phase, a.gear, a.ab, a.rolling, a.guidance]);
    expect(Math.abs(a.agl - b.agl)).toBeLessThan(10);
    expect(Math.abs(a.V - b.V)).toBeLessThan(15);
  }, 120_000);

  test("a real roll on the ground lets the air's automations go — the jet's step (FLT-8 — V11: an orbit flew on on the ground)", () => {
    const act = new Map(FLIGHT_ACTIONS.map((a) => [a.id, a]));
    const left: string[] = [];
    for (const id of ["orbit", "hold", "aero", "break", "recover", "tanker"]) {
      const run = WORLDS.find((w) => w.id === "climb-B")!.setup();
      try {
        act.get(id)!.run(run);
        const c = run.c;
        // (the wheels on the ground, as the motion sets them at a touchdown — then one step of the jet's)
        c.rolling = { body: "earth" };
        const before = flightViolations(c, { action: id }).map((v) => v.id);
        c.jetStep({ pitch: 0, yaw: 0, roll: 0, tx: 0, ty: 0, tz: 0, throttle: 0 }, 1 / 60);
        const after = flightViolations(c, { action: id }).map((v) => v.id);
        console.log(`  ${id}: before the step ${before.join(",") || "clean"} → after ${after.join(",") || "clean"}`);
        // (the negative witness: the state before the step breaks FLT-8 — the invariant sees it —; the step clears it)
        expect(before).toContain("FLT-8:AIRBORNE-ONLY");
        if (after.includes("FLT-8:AIRBORNE-ONLY")) left.push(id);
      } finally {
        teardownWorld(run);
      }
    }
    expect(left).toEqual([]);
  }, 120_000);

  test("Backspace says what it let go, and only that (V4: the bench found nothing checked it)", () => {
    const act = new Map(FLIGHT_ACTIONS.map((a) => [a.id, a]));
    const cases: [string, string, string][] = [
      ["air-B", "orbit", "orbit"],
      ["air-B", "ils", "approach"],
      ["carrier-C", "trap", "carrier automation"],
      ["war-B", "war", "war autopilot"],
    ];
    for (const [wid, id, label] of cases) {
      const run = WORLDS.find((w) => w.id === wid)!.setup();
      try {
        act.get(id)!.run(run);
        const said = run.c.releaseAircraft();
        console.log(`  ${wid}: ${id} → ⌫ « ${said.join(", ")} »`);
        expect(said).toContain(label);
        // (nothing else of the arbiter's table named: the holds and the autothrottle may follow)
        expect(said.filter((x) => x !== label && !/autopilot and autothrottle|NAV|terrain/.test(x))).toEqual([]);
      } finally {
        teardownWorld(run);
      }
    }
  }, 120_000);

  test("negative witness: the C's wires refused to the B, the B's deck to the C, the F-35's orders to the A320", () => {
    const act = new Map(FLIGHT_ACTIONS.map((a) => [a.id, a]));
    const cases: [string, string[], string][] = [
      ["air-B", ["trap"], "trap"],
      ["air-B", ["cat"], "cat"],
      ["carrier-C", ["switch:a320", "cat"], "cat"],
      ["carrier-C", ["switch:a320", "trap"], "trap"],
      ["air-B", ["switch:a320", "orbit"], "orbit"],
      ["air-B", ["switch:a320", "icpt"], "icpt"],
      // (V11: an air automation asked on the take-off's roll — the run kept, the order refused)
      ["runway-B", ["rwy", "tanker"], "aar"],
      ["runway-B", ["rwy", "aero"], "aero"],
      ["runway-B", ["rwy", "orbit"], "orbit"],
      ["runway-B", ["rwy", "hold"], "hold"],
      ["runway-B", ["rwy", "break"], "break"],
      ["runway-B", ["rwy", "recover"], "recover"],
    ];
    for (const [wid, path, owner] of cases) {
      const w = WORLDS.find((x) => x.id === wid)!;
      const run = w.setup();
      try {
        let said: unknown;
        for (const id of path) said = act.get(id)!.run(run);
        console.log(`  ${wid}: ${path.join(" → ")} → « ${said} »`);
        expect(guidanceOn(run.c)).not.toContain(owner);
      } finally {
        teardownWorld(run);
      }
    }
  }, 120_000);

  test("positive witness: aarOff() made a no-op is caught (the mutation the 7 Dec proofs let through)", () => {
    const P = CameraController.prototype;
    const real = P.aarOff;
    P.aarOff = () => {};
    try {
      const causes = new Map<string, string[]>();
      explore(spec(causes, { depth: 2 }));
      const known = new Set(FLIGHT_BASELINE.map((b) => b.cause));
      const fresh = [...causes.keys()].filter((k) => !known.has(k));
      console.log(`  caught: ${fresh.join(" · ")}`);
      expect(fresh).toContain("FLT-2:RELEASE-ALL release");
    } finally {
      P.aarOff = real;
    }
  }, 600_000);

  test("positive witness: the guidance arbiter made a no-op is caught (the 51 V1 causes come back)", () => {
    const P = CameraController.prototype;
    const real = P.takeGuidance;
    P.takeGuidance = () => null;
    try {
      const causes = new Map<string, string[]>();
      explore(spec(causes, { depth: 2 }));
      const keys = [...causes.keys()];
      console.log(`  caught ${keys.length}: ${keys.slice(0, 6).join(" · ")} …`);
      expect(keys).toContain("FLT-1:ONE-GUIDANCE break: break engaged over ils");
    } finally {
      P.takeGuidance = real;
    }
  }, 600_000);

  test("positive witness: who may start an order made a yes-to-all is caught (ejected, the A320, the other version)", () => {
    const P = CameraController.prototype;
    const real = P.guidanceRefusal;
    P.guidanceRefusal = () => null;
    try {
      const causes = new Map<string, string[]>();
      explore(spec(causes, { depth: 2 }));
      const keys = [...causes.keys()];
      console.log(`  caught ${keys.length}: ${keys.slice(0, 6).join(" · ")} …`);
      // (V2's arbiter refused after an ejection; since V4 the refusal is asked first, before any placing — guidanceRefusal)
      expect(keys).toContain("FLT-5:EJECTED-NOTHING ils: ils engaged");
      expect(keys.some((k) => k.startsWith("FLT-3:CRAFT-GUARD"))).toBe(true);
    } finally {
      P.guidanceRefusal = real;
    }
  }, 600_000);

  test("positive witness: an order refused after letting the others go leaves the declared machine (caught by refinement only)", () => {
    const P = CameraController.prototype;
    const real = P.orbitStart;
    // (a start that hands the jet over, then refuses: the flying automation lost for nothing — no invariant FLT-1..6 sees it)
    P.orbitStart = function (this: CameraController) {
      this.takeGuidance("orbit");
      return "Orbit: refused";
    };
    try {
      const causes = new Map<string, string[]>();
      explore(spec(causes, { depth: 2 }));
      const keys = [...causes.keys()];
      console.log(`  caught: ${keys.join(" · ")}`);
      expect(keys.some((k) => k.startsWith("FLT-"))).toBe(false);
      expect(keys).toContain("MCH:guidance orbit: f35:ils → f35:idle");
    } finally {
      P.orbitStart = real;
    }
  }, 600_000);

  test("positive witness: the A320's FMGC kept engaged at a change of craft is caught (FLT-3 on the F-35 taken — V10)", () => {
    const P = Fmgc.prototype;
    const real = P.letGo;
    // (the defect V10 found: clearAircraftModes left the FMGC's AP1 and NAV armed — the A320 taken again flew on them)
    P.letGo = () => {};
    try {
      const causes = new Map<string, string[]>();
      explore(
        spec(
          causes,
          { depth: 2 },
          WORLDS.find((w) => w.id === "air-A320"),
        ),
      );
      const fresh = [...causes.keys()].filter((k) => k.startsWith("FLT-3"));
      console.log(`  caught: ${fresh.join(" · ")}`);
      expect(fresh).toContain("FLT-3:CRAFT-GUARD switch:f35");
    } finally {
      P.letGo = real;
    }
  }, 600_000);

  test("positive witness: a spacecraft's hold and autopilot unguarded are caught on the aircraft (FLT-7 — V10)", () => {
    const P = CameraController.prototype;
    const [hold, auto] = [P.pilotHoldCmd, P.pilotAutoCmd];
    // (what the hub's « engage » and the HUD did before V10: straight to the pilot, no craft asked)
    P.pilotHoldCmd = function (this: CameraController, h) {
      this.pilot.setHold(h);
      return "";
    };
    P.pilotAutoCmd = function (this: CameraController, a) {
      this.pilot.setAuto(a);
      return { said: "" };
    };
    try {
      const causes = new Map<string, string[]>();
      explore(spec(causes, { depth: 1 }));
      const fresh = [...causes.keys()].filter((k) => k.includes("FLT-7"));
      console.log(`  caught: ${fresh.join(" · ")}`);
      expect(fresh.some((k) => k.includes("space:hold"))).toBe(true);
      expect(fresh.some((k) => k.includes("space:auto"))).toBe(true);
    } finally {
      [P.pilotHoldCmd, P.pilotAutoCmd] = [hold, auto];
    }
  }, 600_000);

  test("witnesses of FLT-8 on a jet whose own « in the air » checks are blind (a rocket's flight law): the arbiter's rule taken away is caught, kept it holds (V11)", () => {
    // (the start functions read « in the air » from the plane's flight law; a jet under a rocket's — the test helper's default,
    //  never the game's for an aircraft — rolls « in the air » to them: there the arbiter's rule is the only guard left, and
    //  V11's first worlds, in that law, had six air automations take the take-off run on the runway)
    const blind: FlightWorld = { id: "runway-B-rocket", text: "", live: [], setup: onEdwardsRocket };
    const flt8 = () => {
      const causes = new Map<string, string[]>();
      explore(spec(causes, { depth: 2 }, blind));
      return [...causes.keys()].filter((k) => k.startsWith("FLT-8"));
    };
    expect(flt8()).toEqual([]);
    const air = GUIDANCE.filter((g) => g.airborne);
    for (const g of air) (g as { airborne?: true }).airborne = undefined;
    try {
      const fresh = flt8();
      console.log(`  caught: ${fresh.join(" · ")}`);
      expect(fresh).toContain("FLT-8:AIRBORNE-ONLY tanker");
    } finally {
      for (const g of air) (g as { airborne?: true }).airborne = true;
    }
  }, 600_000);

  test("positive witness: the F-35 guard of trapLand taken away is caught on the A320", () => {
    const P = CameraController.prototype;
    const real = P.trapLand;
    // (the guard's effect taken away: the A320 asked for a trap is answered as the F-35 would be)
    P.trapLand = function (this: CameraController, ...a: Parameters<typeof real>) {
      const was = fleet.active;
      if (was === "a320") fleet.active = "f35";
      try {
        return real.apply(this, a);
      } finally {
        fleet.active = was;
      }
    };
    try {
      // (in the C's world: the B's would refuse the wires for its version before the craft's guard is asked)
      const causes = new Map<string, string[]>();
      explore(
        spec(
          causes,
          { depth: 2 },
          WORLDS.find((w) => w.id === "carrier-C"),
        ),
      );
      const fresh = [...causes.keys()].filter((k) => k.startsWith("FLT-3"));
      console.log(`  caught: ${fresh.join(" · ")}`);
      expect(fresh).toContain("FLT-3:CRAFT-GUARD trap");
    } finally {
      P.trapLand = real;
    }
  }, 600_000);
});
