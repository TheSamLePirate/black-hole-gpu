// The Space Shuttle launched from pad 39A for a test, frame by frame as the scene steps it (sim.ts): the craft, the pad, the pieces let go.
import { advanceFrameClock } from "../../src/frameclock";
import { ourGroundPose } from "../../src/game/place";
import { flight } from "./flight";

export function launched() {
  const run = flight(ourGroundPose("earth", 28.615, -80.69, 0), false, "shuttle");
  const { c } = run;
  const radio: string[] = [];
  c.onRadio = (m) => radio.push(m);
  c.padPlace("lc39a");
  c.padDo("start", { from: 31 });
  const seen = { g: 0, q: 0 };
  /** flown on until `until`, `s` seconds of the page's clock at most; true: it came */
  const on = async (s: number, until: () => boolean) => {
    for (let i = 0; i < s * 30; i++) {
      advanceFrameClock(1000 / 30);
      run.fly(1 / 30);
      c.padStep(1 / 30);
      c.ascentLoose(1 / 30);
      if (c.ascent || c.entryRun) {
        if (!c.gearLast?.contact) seen.g = Math.max(seen.g, c.airFlight.g);
        seen.q = Math.max(seen.q, c.airFlight.last?.out.q ?? 0);
      }
      if (until() || c.airFlight.failure) return until();
      // (the planner's worker answers between two frames)
      if (c.entryRun) await Promise.resolve();
    }
    return false;
  };
  const at = (t: number) => on(t + 40, () => (c.ascent?.t ?? -1) >= t);
  return { ...run, radio, seen, on, at };
}
export type Launched = ReturnType<typeof launched>;
