// The drone's arming refines its declared machine (src/verify/machines/drone.ts; PLAN-DRONE-SIM-AAA DS1): the real Arming
// (drone/fc/arming.ts, proven equal to Betaflight frame by frame in dronesim-arming.test.ts) driven over random RX frames —
// switches flipped, the throttle moved, the quad tipped, the link lost with the radio's values held — under each configuration
// the machine's notes name (airmode on and off, the crash flip's auto-rearm, launch control's trigger reset). Every step must
// be an edge of the machine; every edge must be taken. Witnesses: a machine missing an edge the code takes is caught, and a
// code step the machine forbids is caught.
import { describe, expect, test } from "bun:test";
import { Arming, defaultArmingConfig, noSwitches, type Switches } from "../src/drone/fc/arming";
import { edgeKey } from "../src/verify/coverage";
import { defineMachine } from "../src/verify/machine";
import { DRONE_ARM_MACHINE, type DroneArmEvent, type DroneArmState, droneArmState } from "../src/verify/machines/drone";

const F = Math.fround;
const rcUsToNorm = (us: number) => F(F(F(us - 1500) * 2) / 1000);
const KEYS: (keyof Switches)[] = ["arm", "angle", "horizon", "crashflip", "launchControl", "acroTrainer"];
// (1250 µs: 21 % — past launch control's trigger, under airmode's threshold)
const THR = [1000, 1000, 1040, 1060, 1250, 1350, 1500, 2000];

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s >>> 8;
  };
}

interface Step {
  from: DroneArmState;
  event: DroneArmEvent;
  to: DroneArmState;
  frame: number;
  cfg: number;
}

/** Random walks: the steps the real code takes. */
function walk(): Step[] {
  const steps: Step[] = [];
  for (let cfg = 0; cfg < 8; cfg++) {
    const c = {
      ...defaultArmingConfig(),
      airmode: (cfg & 1) === 0,
      crashflipAutoRearm: (cfg & 2) !== 0,
      launchControlAllowTriggerReset: (cfg & 4) === 0,
    };
    for (let run = 0; run < 8; run++) {
      const a = new Arming(c);
      const next = rng(1000 + 97 * cfg + run);
      const sw = noSwitches();
      let thr = 1000;
      let upright = true;
      let link = true;
      let t = 0;
      // (runs 0–3 flip only the arm, crash-flip and launch switches: the armed states taken often)
      const pick = run < 4 ? [0, 3, 4] : [0, 1, 2, 3, 4, 5];
      for (let fr = 0; fr < 6000; fr++) {
        const r = next() % 1000;
        if (r < 8) link = !link;
        else if (link) {
          // the receiver holds the last values while the link is lost: the pilot's changes only reach a live link
          if (r < 38) {
            const k = KEYS[pick[next() % pick.length]!]!;
            sw[k] = !sw[k];
          } else if (r < 68) thr = THR[next() % THR.length]!;
          else if (r < 76) upright = !upright;
        }
        if (fr < 20) link = fr >= 5;
        t += 4000;
        const from = droneArmState(a);
        // (the sim's relaunch, now and then — DS2e: the arm switch off, disarmed at once; the next frame must not arm it again —
        // the link lost too: the relaunch is the game's, not the radio's)
        if (fr >= 20 && r >= 76 && r < 80) {
          sw.arm = false;
          sw.crashflip = false;
          a.relaunchDisarm();
          steps.push({ from, event: "relaunch", to: droneArmState(a), frame: fr, cfg });
          continue;
        }
        a.onRx({ timeUs: t, receiving: link, throttle: rcUsToNorm(thr), switches: { ...sw }, cosTilt: upright ? 1 : -1 }, null);
        steps.push({ from, event: link ? "rx" : "lost", to: droneArmState(a), frame: fr, cfg });
      }
    }
  }
  return steps;
}

/** Directed runs for the edges a random walk takes rarely: each a pilot's sequence, (switches, throttle µs, link, frames). */
function directed(): Step[] {
  const steps: Step[] = [];
  const seqs: [Partial<Switches>, number, boolean, number][][] = [
    // launch control armed, then disarmed with the throttle just off its low stop (1 %: blocked by THROTTLE)
    [
      [{ launchControl: true }, 1000, true, 1400],
      [{ launchControl: true, arm: true }, 1000, true, 3],
      [{ launchControl: true, arm: true }, 1060, true, 3],
      [{ launchControl: true }, 1060, true, 6],
    ],
    // launch control armed, then the link lost
    [
      [{ launchControl: true }, 1000, true, 1400],
      [{ launchControl: true, arm: true }, 1000, true, 3],
      [{ launchControl: true, arm: true }, 1000, false, 3],
    ],
    // flown (throttle raised), throttle down, disarmed: ready at once
    [
      [{}, 1000, true, 1400],
      [{ arm: true }, 1000, true, 3],
      [{ arm: true }, 1500, true, 3],
      [{ arm: true }, 1000, true, 3],
      [{}, 1000, true, 6],
    ],
  ];
  seqs.forEach((seq, i) => {
    const a = new Arming();
    let t = 0;
    let fr = 0;
    for (const [sw, thr, link, n] of seq)
      for (let k = 0; k < n; k++) {
        t += 4000;
        const from = droneArmState(a);
        a.onRx({ timeUs: t, receiving: link, throttle: rcUsToNorm(thr), switches: { ...noSwitches(), ...sw }, cosTilt: 1 }, null);
        steps.push({ from, event: link ? "rx" : "lost", to: droneArmState(a), frame: fr++, cfg: 100 + i });
      }
  });
  return steps;
}

describe("the drone's arming refines its machine", () => {
  const steps = [...walk(), ...directed()];

  test("the machine is well formed", () => {
    expect(DRONE_ARM_MACHINE.problems()).toEqual([]);
  });

  test("every step the code takes is an edge", () => {
    const bad = steps.filter((s) => !DRONE_ARM_MACHINE.allows(s.from, s.event, s.to));
    expect(bad.slice(0, 5)).toEqual([]);
  });

  test("every edge is taken", () => {
    const seen = new Set(steps.map((s) => edgeKey(s.from, s.event, s.to)));
    const holes = DRONE_ARM_MACHINE.edges()
      .map((e) => edgeKey(e.from, e.event, e.to))
      .filter((k) => !seen.has(k));
    expect(holes).toEqual([]);
  });

  test("witnesses: an edge the code takes, removed from the machine, is caught; the forbidden steps are never taken", () => {
    // negative witness: drop an edge the code takes; the refinement check must see it
    const cut = defineMachine<DroneArmState, DroneArmEvent>({
      ...DRONE_ARM_MACHINE,
      transitions: DRONE_ARM_MACHINE.transitions.map((t) =>
        t.from === "ready" && t.event === "rx" ? { ...t, to: t.to.filter((x) => x !== "turtle") } : t,
      ),
    });
    expect(steps.some((s) => !cut.allows(s.from, s.event, s.to))).toBe(true);
    // positive witness: a code step the machine forbids (arming straight from a block) is never taken
    expect(steps.some((s) => s.from === "blocked" && s.to !== "blocked" && s.to !== "ready")).toBe(false);
    expect(steps.some((s) => s.from === "flying" && s.to === "armed")).toBe(false);
  });
});
