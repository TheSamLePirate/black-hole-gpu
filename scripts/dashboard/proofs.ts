/**
 * Dashboard backend for the "Proofs & Graphs" view (`/api/proofs`).
 * Aggregates all 5 formal proof verifiers, the 401-key Settings matrix,
 * the 131-action Controls summary, and the 693-file E2E taxonomy.
 */
import { runAllProofs, type ProofResult } from "../check-proofs";
import { auditAllE2e, type E2eAuditEntry, type E2eClass } from "../e2e-taxonomy";
import { verifySettingsGraph } from "../../src/settings/graph/verify";
import { verifyActionsGraph } from "../../src/actions/graph/verify";

export interface ProofsSnapshot {
  generatedAt: string;
  ok: boolean;
  totalMs: number;
  proofs: ProofResult[];
  settings: {
    totalKeys: number;
    counts: Record<string, number>;
    byKind: Record<string, number>;
    violations: number;
  };
  actions: {
    totalRemappables: number;
    totalBindings: number;
    byGroup: Record<string, number>;
    violations: number;
  };
  e2e: {
    total: number;
    counts: Record<E2eClass, number>;
    entries: Pick<E2eAuditEntry, "file" | "name" | "cls" | "expects" | "tests" | "skipped" | "reasons" | "action">[];
  };
}

let cached: ProofsSnapshot | null = null;

export async function getProofsSnapshot(refresh = false): Promise<ProofsSnapshot> {
  if (cached && !refresh) return cached;
  const [suite, settings, actions, e2e] = await Promise.all([
    runAllProofs(),
    Promise.resolve(verifySettingsGraph({ skipConsumerScan: true })),
    Promise.resolve(verifyActionsGraph({ skipGrounding: true })),
    Promise.resolve(auditAllE2e()),
  ]);
  cached = {
    generatedAt: new Date().toISOString(),
    ok: suite.ok,
    totalMs: suite.totalMs,
    proofs: suite.results,
    settings: {
      totalKeys: settings.totalKeys,
      counts: settings.counts,
      byKind: settings.byKind,
      violations: settings.violations.length,
    },
    actions: {
      totalRemappables: actions.totalRemappables,
      totalBindings: actions.totalBindings,
      byGroup: actions.byGroup,
      violations: actions.violations.length,
    },
    e2e: {
      total: e2e.total,
      counts: e2e.counts,
      entries: e2e.entries.map(({ file, name, cls, expects, tests, skipped, reasons, action }) => ({
        file,
        name,
        cls,
        expects,
        tests,
        skipped,
        reasons,
        action,
      })),
    },
  };
  return cached;
}
