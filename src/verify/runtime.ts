// The invariants watching the game that runs (docs/PLAN-VERIFICATION-REELLE.md, E3 — lot V3): the same predicates the real-code
// explorer checks (src/verify/flight-invariants.ts) and the same declared machine (src/verify/machines/guidance.ts), read on the
// live controller once a frame. Exposed as __bh.verify (src/automation.ts); every journey e2e fails on a violation
// (tests/e2e/lib/verify.ts); the Labo shows it and runs its witness.
//
// Only the STATE invariants run here (FLT-1 one guidance, FLT-3 the A320's guard, FLT-5 nothing after ejection, FLT-6 finite):
// FLT-2 and FLT-4 are post-conditions of one action (Backspace, a craft changed), the explorer's. The machine is checked as
// "some order explains this step": at run time the order itself is not known.
import type { CameraController } from "../controls";
import { fleet } from "../fleet";
import { FLIGHT_INVARIANTS, type FlightInvariant } from "./flight-invariants";
import { GUIDANCE_MACHINE, type GuidanceState, guidanceStateOf } from "./machines/guidance";

const STATE_INVARIANTS: readonly FlightInvariant[] = FLIGHT_INVARIANTS.filter((i) =>
  ["FLT-1:ONE-GUIDANCE", "FLT-3:CRAFT-GUARD", "FLT-5:EJECTED-NOTHING", "FLT-6:FINITE"].includes(i.id),
);
const MAX_LOG = 200;

export interface VerifyEntry {
  /** an invariant's id, or "MCH:guidance" (a step no order of the machine explains) */
  id: string;
  why: string;
  /** the frame it was first seen at, and how many frames it lasted so far */
  frame: number;
  frames: number;
  /** wall-clock ms since the page loaded */
  at: number;
  craft: string;
}

export interface VerifyReport {
  ok: boolean;
  /** frames checked since the last reset */
  frames: number;
  /** guidance state now ("f35:ils", "ejected"…) */
  state: string;
  /** guidance steps seen (state changes) and how many of them are edges of the machine */
  steps: number;
  violations: VerifyEntry[];
}

/** The state invariants failing now on `c`. */
export function verifyNow(c: CameraController): { id: string; why: string }[] {
  const out: { id: string; why: string }[] = [];
  for (const inv of STATE_INVARIANTS) {
    const why = inv.check(c, { action: "-" });
    if (why) out.push({ id: inv.id, why });
  }
  return out;
}

const isState = (s: string): s is GuidanceState => (GUIDANCE_MACHINE.states as readonly string[]).includes(s);

/** Some event of the machine takes s to t — or an event then the frame's step (« end »): a frame is the orders given, then the
 *  flight stepped (the war autopilot given on a landing mission begins its approach at that step: V11 took the direct edge out). */
export function machineExplains(s: string, t: string): boolean {
  if (s === t || !isState(s) || !isState(t)) return true;
  const M = GUIDANCE_MACHINE;
  return M.events.some((e) => M.allows(s, e, t) || M.next(s, e).some((m) => M.allows(m, "end", t)));
}

/** The monitor: one per page. */
export class VerifyMonitor {
  private log = new Map<string, VerifyEntry>();
  private frame = 0;
  private steps = 0;
  private last = "";
  /** off: tick() does nothing (Labo, __bh.verify.watch(false)) — on by default */
  watching = true;

  /** One frame of the game: the state invariants read, the guidance step checked against the machine. */
  tick(c: CameraController | null | undefined) {
    if (!this.watching || !c) return;
    this.frame++;
    const seen = new Set<string>();
    for (const v of verifyNow(c)) this.note(v.id, v.why, seen);
    const s = guidanceStateOf(c);
    if (this.last && s !== this.last) {
      this.steps++;
      if (!machineExplains(this.last, s)) this.note("MCH:guidance", `${this.last} → ${s}: no order of the machine leads there`, seen);
    }
    this.last = s;
  }

  private note(id: string, why: string, seen: Set<string>) {
    const k = `${id}|${why}`;
    seen.add(k);
    const e = this.log.get(k);
    if (e) e.frames++;
    else if (this.log.size < MAX_LOG)
      this.log.set(k, { id, why, frame: this.frame, frames: 1, at: Math.round(performance.now()), craft: fleet.active });
  }

  report(c?: CameraController | null): VerifyReport {
    const violations = [...this.log.values()];
    return { ok: !violations.length, frames: this.frame, state: c ? guidanceStateOf(c) : this.last, steps: this.steps, violations };
  }

  /** The log emptied (an e2e between its tests); the last state kept. */
  reset() {
    this.log.clear();
    this.frame = 0;
    this.steps = 0;
  }

  /**
   * The positive witness, run on the live game without changing it: the controller seen through a lens that adds an orbit beside an
   * ILS approach (two automations at once), then a jump the machine forbids. Both must be caught; nothing is written to the game.
   */
  witness(c: CameraController): { caught: boolean; seen: string[] } {
    const twoAtOnce = new Proxy(c, {
      get: (t, k, r) => (k === "ilsRun" || k === "orbitMode" ? (Reflect.get(t, k, r) ?? {}) : Reflect.get(t, k, r)),
    });
    const seen = verifyNow(twoAtOnce)
      .filter((v) => v.id === "FLT-1:ONE-GUIDANCE")
      .map((v) => `${v.id}: ${v.why}`);
    // (the A320 cannot reach the F-35's refuelling: a320:idle → f35:aar is no edge — a craft change goes to f35:idle)
    if (!machineExplains("a320:idle", "f35:aar")) seen.push("MCH:guidance: a320:idle → f35:aar");
    return { caught: seen.length === 2, seen };
  }
}

export const verifyMonitor = new VerifyMonitor();
