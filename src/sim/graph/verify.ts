// Formal verifier for SimGraph across all 12 invariants (SYS-1..SYS-12) + baseline ratcheting.

import { isProved, type SimGraph, type SimInvariantId } from "./schema";

export const ALL_SIM_INVARIANTS: readonly SimInvariantId[] = [
  "SYS-1:GRAPH-INTEGRITY",
  "SYS-2:RELEASE-COMPLETENESS",
  "SYS-3:VESSEL-ISOLATION",
  "SYS-4:DOCKING-AND-PHYSICS-SAFETY",
  "SYS-5:SPECTATOR-VIEW-AUTHORITY",
  "SYS-6:AIRPORT-AND-ISS-LIFECYCLE",
  "SYS-7:COMBAT-EJECT-POSSESS-SAFETY",
  "SYS-8:CHARACTER-EVA-SAFETY",
  "SYS-9:SESSION-AND-ROOM-CLOCK",
  "SYS-10:OBC-AND-AUDIO-INTEGRITY",
  "SYS-11:WHEEL-AND-HUB-PARITY",
  "SYS-12:TARS-100PCT-COVERAGE",
];

/** The invariants a rule here actually judges (V10): SYS-2 and SYS-3 by the explorers their proofs name, SYS-1 the graph's
 *  integrity, SYS-12 a flag the graph declares. SYS-4..SYS-11 have no rule — only defects written in by hand (none): their
 *  « PASS » meant nothing was checked. */
export const SIM_JUDGED: Readonly<Partial<Record<SimInvariantId, string>>> = {
  "SYS-1:GRAPH-INTEGRITY": "graph integrity",
  "SYS-2:RELEASE-COMPLETENESS": "proof named (explorer)",
  "SYS-3:VESSEL-ISOLATION": "proof named (explorer)",
  "SYS-12:TARS-100PCT-COVERAGE": "declared flag",
};

export interface SimViolation {
  id: string;
  invariant: SimInvariantId;
  severity: "error" | "warn";
  subject: string;
  detail: string;
  counterexample?: string;
}

export interface SimVerificationReport {
  version: string;
  machineCount: number;
  violations: SimViolation[];
  byInvariant: Record<SimInvariantId, SimViolation[]>;
}

export function verifySimGraph(graph: SimGraph): SimVerificationReport {
  const violations: SimViolation[] = [];
  const byInvariant = Object.fromEntries(ALL_SIM_INVARIANTS.map((k) => [k, [] as SimViolation[]])) as Record<
    SimInvariantId,
    SimViolation[]
  >;
  const push = (v: SimViolation) => {
    violations.push(v);
    byInvariant[v.invariant].push(v);
  };

  // SYS-1: GRAPH-INTEGRITY
  const seenIds = new Set<string>();
  for (const m of graph.machines) {
    if (seenIds.has(m.id)) {
      push({
        id: `sys1:dup-machine:${m.id}`,
        invariant: "SYS-1:GRAPH-INTEGRITY",
        severity: "error",
        subject: m.id,
        detail: `Duplicate machine ID "${m.id}".`,
      });
    }
    seenIds.add(m.id);
    if (m.states.length === 0) {
      push({
        id: `sys1:empty-states:${m.id}`,
        invariant: "SYS-1:GRAPH-INTEGRITY",
        severity: "error",
        subject: m.id,
        detail: `Machine "${m.id}" declares no states.`,
      });
    }
  }

  // SYS-2: RELEASE-COMPLETENESS — judged by the proof on the real code named, not by a flag the graph set itself (V10)
  const why = (p: { unproved: string } | undefined) => (p ? ` — ${p.unproved}` : " — no proof named");
  for (const m of graph.machines) {
    if (m.mustClearOnRelease && !isProved(m.release)) {
      push({
        id: `sys2:release-unproved:${m.id}`,
        invariant: "SYS-2:RELEASE-COMPLETENESS",
        severity: "error",
        subject: m.id,
        detail: `No explorer proves Backspace clears "${m.id}"${why(m.release)}`,
        counterexample: `Engage(${m.id}) -> Backspace -> ${m.id} still active`,
      });
    }
  }

  // SYS-3: VESSEL-ISOLATION
  for (const m of graph.machines) {
    if (m.mustResetOnVesselSwitch && !isProved(m.vesselSwitch)) {
      push({
        id: `sys3:switch-unproved:${m.id}`,
        invariant: "SYS-3:VESSEL-ISOLATION",
        severity: "error",
        subject: m.id,
        detail: `No explorer proves "${m.id}" stays behind at a change of craft${why(m.vesselSwitch)}`,
        counterexample: `Engage(${m.id}) -> switchVessel() -> ${m.id} leaks onto new craft`,
      });
    }
    if (Array.isArray(m.crafts) && !isProved(m.guard)) {
      push({
        id: `sys3:guard-unproved:${m.id}`,
        invariant: "SYS-3:VESSEL-ISOLATION",
        severity: "error",
        subject: m.id,
        detail: `No explorer proves "${m.id}" never runs outside ${(m.crafts as readonly string[]).join("/")}${why(m.guard)}`,
        counterexample: `Invoke(${m.id}) on incompatible craft -> corrupts flight control`,
      });
    }
  }

  // SYS-12: TARS-100PCT-COVERAGE (machine-level)
  for (const m of graph.machines) {
    if (!m.tarsReachable) {
      push({
        id: `sys12:tars-missing:${m.id}`,
        invariant: "SYS-12:TARS-100PCT-COVERAGE",
        severity: "warn",
        subject: m.id,
        detail: `System "${m.id}" is not reachable by TARS tools.`,
      });
    }
  }

  // Grounded explicit contract defects across SYS-2..SYS-12
  const seenDefects = new Set<string>();
  for (const d of graph.defects) {
    if (seenDefects.has(d.id)) {
      push({
        id: `sys1:dup-defect:${d.id}`,
        invariant: "SYS-1:GRAPH-INTEGRITY",
        severity: "error",
        subject: d.id,
        detail: `Duplicate defect ID "${d.id}".`,
      });
      continue;
    }
    seenDefects.add(d.id);
    push({
      id: d.id,
      invariant: d.invariant,
      severity: d.severity,
      subject: `${d.file} (${d.domain})`,
      detail: d.detail,
      counterexample: d.counterexample,
    });
  }

  return { version: graph.version, machineCount: graph.machines.length, violations, byInvariant };
}

export function diffSimBaseline(report: SimVerificationReport, baselineIds: readonly string[]) {
  const base = new Set(baselineIds);
  const current = new Set(report.violations.map((v) => v.id));
  return {
    newViolations: report.violations.filter((v) => !base.has(v.id)),
    resolvedBaselineIds: baselineIds.filter((id) => !current.has(id)),
    stillOpenCount: report.violations.filter((v) => base.has(v.id)).length,
  };
}
