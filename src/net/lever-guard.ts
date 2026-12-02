// The thrust lever from the crew's tablets, guarded (docs/PLAN-CREW-COCKPIT.md CK5 — Sam: « tout sauf le manche »; « un seul poste sur un
// levier, reprise par le pilote prioritaire »). One post holds the lever at a time — another tablet's order within HOLD_MS of the last
// is refused, said who holds it —; the pilot always first — the lever found moved since the crew set it (his keys, his HOTAS) is his: the
// crew's orders refused for PILOT_MS, the hold let go. Pure: the clock and the lever's position given.

export const HOLD_MS = 10_000;
export const PILOT_MS = 5_000;
/** the lever's move read as the pilot's hand (the crew's own setting kept to a hundredth) */
const MOVED = 0.02;

export type LeverVerdict = { ok: true } | { ok: false; why: "pilot" | "held"; by?: string; left: number };

export class LeverGuard {
  /** the post holding the lever: its slot, its name, when it last set it [ms] */
  owner: { slot: number; name: string; at: number } | null = null;
  /** the position the crew last set (null: none since the pilot's) */
  set: number | null = null;
  /** when the pilot's hand was last seen on the lever [ms] */
  pilotAt = Number.NEGATIVE_INFINITY;

  /** May `slot` move the lever now? (`lever`: its position now) */
  check(slot: number, now: number, lever: number): LeverVerdict {
    if (this.set !== null && Math.abs(lever - this.set) > MOVED) {
      this.pilotAt = now;
      this.owner = null;
      this.set = null;
    }
    if (now - this.pilotAt < PILOT_MS) return { ok: false, why: "pilot", left: PILOT_MS - (now - this.pilotAt) };
    const O = this.owner;
    if (O && O.slot !== slot && now - O.at < HOLD_MS) return { ok: false, why: "held", by: O.name, left: HOLD_MS - (now - O.at) };
    return { ok: true };
  }

  /** `slot` set the lever to `lever` at `now`. */
  done(slot: number, name: string, now: number, lever: number) {
    this.owner = { slot, name, at: now };
    this.set = lever;
  }
}

/** The A320's thrust levers' detents (src/a320/fadec.ts DETENT: IDLE, CL, FLX/MCT, TOGA — the middle of each). */
export const A320_DETENTS = { idle: 0, cl: 0.625, mct: 0.805, toga: 1 } as const;
