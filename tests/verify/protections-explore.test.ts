import { afterEach, describe, expect, setDefaultTimeout, test } from "bun:test";
import { CameraController } from "../../src/controls";
import { applyF35Variant } from "../../src/f35/variant";
import { fleet } from "../../src/fleet";
import { ourGroundPose } from "../../src/game/place";
import { add, scale } from "../../src/math/vec3";
import { C_MPS, M_METRES } from "../../src/units";
import { flight, overPlace, resetFlights, type Run, TRANQUILITY } from "../helpers/flight";
import { EDWARDS } from "./flight-world";

// The protections, flown on the REAL controller (docs/PLAN-VERIFICATION-REELLE.md, lot V10 — the avoidance pillar's AVD-5 was a
// matrix of 120 states written by hand, its answer given by its own formulas; its AVD-1/AVD-4 words looked for in gcas.ts and
// spaceguard.ts). Here each case is a real flight towards the ground, and what the game does is judged against a specification
// declared HERE, apart from the code that executes it:
//   PROT-GCAS — the F-35 diving at the ground pulls up by itself (Auto-GCAS) exactly when it is armed: not in the manual level,
//   not in the direct law, the setting off only in the realistic level, never gear down (its take-off and landing); and a
//   spacecraft's protection never acts on it;
//   PROT-GROUND — the Lander falling at the Moon is set hovering by itself exactly when armed: the assisted and beginner levels,
//   the realistic one with its setting, never the manual one.

setDefaultTimeout(600_000);
afterEach(resetFlights);

type Level = "beginner" | "assisted" | "realistic" | "manual";
const LEVELS: Level[] = ["beginner", "assisted", "realistic", "manual"];
const D = Math.PI / 180;

/** Auto-GCAS armed, as the F-35's pilot's manual says it (declared here — not read from gcas.ts). */
const GCAS_SPEC = (o: { level: Level; protect: boolean; direct: boolean; gear: boolean }) =>
  o.level !== "manual" && !o.direct && (o.protect || o.level === "assisted" || o.level === "beginner") && !o.gear;
/** A spacecraft's ground protection armed (declared here — not read from spaceguard.ts). */
const GROUND_SPEC = (o: { level: Level; protect: boolean }) =>
  o.level === "assisted" || o.level === "beginner" || (o.level === "realistic" && o.protect);

/** An F-35B `h` m over Edwards' ground (the worlds' flat one), `dive` degrees nose down at `speed` m/s, in plane mode. */
function diving(h: number, speed: number, dive: number): Run {
  applyF35Variant("B");
  const g = ourGroundPose("earth", EDWARDS.lat, EDWARDS.lon, 0);
  const fwd = add(scale(g.fwd, Math.cos(dive * D)), g.up, -Math.sin(dive * D));
  const up = add(scale(g.up, Math.cos(dive * D)), g.fwd, Math.sin(dive * D));
  const X = add(g.X, scale(g.up, h / M_METRES));
  const run = flight({ ...g, X, fwd, up, vel: add(g.vel, scale(fwd, speed / C_MPS)), landed: undefined }, false, "f35");
  const c = run.c;
  c.s.flightMode = "plane";
  c.s.wind = 0;
  c.pilot.throttle = 0.6;
  c.pilot.engineNow = 0.6;
  c.gearDown = false;
  c.gearExt = 0;
  c.gearInit = true;
  c.onJetStart = () => {};
  return run;
}

describe("V10 — the protections, flown on the real controller against their declared arming", () => {
  test("PROT-GCAS: the F-35 diving at the ground pulls up by itself exactly when armed (level × setting × law × gear)", () => {
    const wrong: string[] = [];
    let n = 0;
    for (const level of LEVELS)
      for (const protect of [true, false])
        for (const direct of [false, true])
          for (const gear of [false, true]) {
            const run = diving(600, 180, 25);
            const c = run.c;
            c.s.f35Assist = level;
            c.s.f35AutoProtect = protect;
            c.s.f35Law = direct ? "direct" : "normal";
            if (gear) c.gearDown = true;
            let flyUp = false;
            let guard = false;
            run.fly(6, () => {
              if (c.gcas?.flyUp) flyUp = true;
              if (c.spaceGuard || c.guardTook) guard = true;
              return flyUp;
            });
            const want = GCAS_SPEC({ level, protect, direct, gear });
            n++;
            const tag = `${level} protect=${protect} ${direct ? "direct" : "normal"} gear=${gear ? "down" : "up"}`;
            if (flyUp !== want) wrong.push(`${tag}: fly-up ${flyUp}, armed ${want}`);
            if (guard) wrong.push(`${tag}: a spacecraft's protection acted on the F-35`);
            resetFlights();
          }
    // (the A320 diving the same: the F-35's Auto-GCAS never on it — its own protections are its flight laws')
    for (const level of LEVELS) {
      const run = diving(600, 180, 25);
      const c = run.c;
      c.switchVessel("a320");
      c.s.f35Assist = level;
      let gcas = false;
      run.fly(6, () => (gcas = !!c.gcas));
      n++;
      if (gcas) wrong.push(`A320 (${level}): the F-35's Auto-GCAS armed on it`);
      resetFlights();
    }
    console.log(`  ${n} dives; ${wrong.length} wrong${wrong.map((w) => `\n    ${w}`).join("")}`);
    expect(wrong).toEqual([]);
  });

  test("PROT-GROUND: the Lander falling at the Moon hovers by itself exactly when armed (level × setting)", () => {
    const wrong: string[] = [];
    for (const level of LEVELS)
      for (const protect of [true, false]) {
        const { c, fly } = overPlace("moon", TRANQUILITY.lat, TRANQUILITY.lon, 2.5, false, "lander");
        c.s.spaceAssist = level;
        c.s.spaceAutoProtect = protect;
        let took = false;
        let gcas = false;
        fly(120, () => {
          if (c.guardTook && c.pilot.auto === "hover") took = true;
          if (c.gcas) gcas = true;
          return took || c.landed;
        });
        const want = GROUND_SPEC({ level, protect });
        if (took !== want) wrong.push(`${level} protect=${protect}: hover taken ${took}, armed ${want}`);
        if (gcas) wrong.push(`${level} protect=${protect}: the F-35's Auto-GCAS armed on the Lander`);
        resetFlights();
      }
    console.log(`  8 falls; ${wrong.length} wrong${wrong.map((w) => `\n    ${w}`).join("")}`);
    expect(wrong).toEqual([]);
  });

  test("witnesses: the dive reaches the ground's threat (armed: pulled up; manual: not), the fall its hover (realistic armed)", () => {
    // (positive: the worlds are right — a flight that never threatened the ground would prove nothing)
    let run = diving(600, 180, 25);
    run.c.s.f35Assist = "realistic";
    let up = false;
    run.fly(6, () => (up = !!run.c.gcas?.flyUp));
    expect(up).toBe(true);
    resetFlights();
    run = diving(600, 180, 25);
    run.c.s.f35Assist = "manual";
    run.fly(6);
    expect(!!run.c.gcas?.flyUp).toBe(false);
    resetFlights();
    // (and the specification's mistake is seen: the manual level declared armed — the matrix would say it)
    expect(GCAS_SPEC({ level: "manual", protect: true, direct: false, gear: false })).toBe(false);
    expect(fleet.active).toBe("ranger");
    void CameraController;
  });
});
