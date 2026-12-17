// The Kerr Bench's « Apply » and « Remove » as one business action (17 Dec 2026): the bench's screen, the player's settings,
// `__bh.bench.localProfile` and TARS's `kerr_bench` tool call it — the same checks, the same answer. Apply takes the profiles the last
// complete run drew from this machine's costs (bench/runner.ts propose) and keeps them for this machine (quality/local-profile.ts);
// Game's automatic mode then takes them in each environment (quality/machine.ts). Remove gives the game back its own choice.

import { fromProposal, type LocalProfile } from "../quality/local-profile";
import type { MachineFingerprint } from "../quality/profiles";
import type { BenchReport } from "./report";

export interface LocalActionDeps {
  /** the last report this page made (null: no run here) */
  report(): BenchReport | null;
  fingerprint(): MachineFingerprint | null;
  /** the profile the game holds now, and setting it (the storage written, the machine's class taken again) */
  stored(): LocalProfile | null;
  store(lp: LocalProfile | null): void;
  now(): Date;
}

export interface LocalState {
  /** the profile applied (its class, its environments, its source), null: none */
  applied: { classId: string; envs: string[]; source: string; appliedAt: string } | null;
  /** the last run here proposes profiles this machine can take */
  canApply: boolean;
  /** why not, when it cannot */
  why: string | null;
}

export class LocalProfileAction {
  constructor(private d: LocalActionDeps) {}

  state(): LocalState {
    const s = this.d.stored();
    const r = this.d.report();
    const why = !r
      ? "no Kerr Bench run in this page"
      : !r.proposed
        ? r.depth === "complete"
          ? "the run measured no cost to draw a profile from"
          : "only the complete run measures the costs a profile is drawn from"
        : !this.d.fingerprint()
          ? "the machine is not known yet (its display's refresh not measured)"
          : null;
    return {
      applied: s ? { classId: s.class.id, envs: s.profiles.map((p) => p.env), source: s.source, appliedAt: s.appliedAt } : null,
      canApply: why === null,
      why,
    };
  }

  /** the last complete run's profiles kept for this machine */
  apply(): LocalState {
    const st = this.state();
    if (!st.canApply) throw new Error(`nothing to apply: ${st.why}`);
    const r = this.d.report()!;
    const label = r.class?.recognised ? `${r.class.label} (measured here)` : "This machine (Kerr Bench)";
    const lp = fromProposal(
      this.d.fingerprint(),
      r.proposed,
      label,
      `Kerr Bench ${r.runId.slice(0, 8)} ${r.date.slice(0, 10)}`,
      this.d.now(),
    );
    if (!lp) throw new Error("nothing to apply: the proposal holds no profile of a precision knob");
    this.d.store(lp);
    return this.state();
  }

  /** the game's own choice back */
  clear(): LocalState {
    this.d.store(null);
    return this.state();
  }
}
