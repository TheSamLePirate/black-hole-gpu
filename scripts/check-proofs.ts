#!/usr/bin/env bun
/**
 * Unified Formal Proofs Runner (`bun run check:proofs`).
 *
 * Runs the 16 graph suites in parallel (PROOF_SPECS below, each with its `nature`: what it really checks — V10 sorted them;
 * none runs the game) and shows the mutation bench's last scores.
 *
 * Flags:
 *   --json   Print structured JSON report (consumed by the Dashboard "Proofs & Graphs" view)
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = resolve(import.meta.dir, "..");
const AS_JSON = process.argv.includes("--json");

/**
 * What a suite really checks (V10, 8 Dec 2026 — docs/PLAN-VERIFICATION-REELLE.md §5 terdecies). None of these runs the game:
 *   inventory     the real code's own tables or AST read and counted (every setting in a menu, every key bound, every file);
 *   declared      a graph written by hand, kept consistent with itself;
 *   textual       its anchors found as text in the source (a name present, not a behaviour);
 *   model         a breadth-first search over transitions written by hand: it proves the model, not the code;
 *   measured      held to measures taken on the real page (ui-explore.json);
 *   explorer-ref  its obligations name the explorer that proves them on the real code (checked to exist; the explorer itself
 *                 runs in `bun run check:explore` / bun test tests/verify).
 * The proofs of the behaviour are the explorers (`bun run check:explore`) and the mutation scores shown below.
 */
export type ProofNature = "inventory" | "declared" | "textual" | "model" | "measured" | "explorer-ref";

export interface ProofSpec {
  id: string;
  nature: ProofNature[];
  label: string;
  script: string;
  args: string[];
  required: boolean;
}

export const PROOF_SPECS: ProofSpec[] = [
  {
    id: "completeness-graph",
    nature: ["inventory"],
    label: "Meta-Completeness AST (100% Code <= Graph: 533 files, 440 states, 52 listeners, 25 Escape, META-1..13)",
    script: "scripts/completeness-graph.ts",
    args: ["--check"],
    required: true,
  },
  {
    id: "ui-graph",
    nature: ["declared", "textual", "measured"],
    label: "UI Graph (current, 91 screen elements, INV-1..12)",
    script: "scripts/ui-graph.ts",
    args: ["--check"],
    required: true,
  },
  {
    id: "ui-target",
    nature: ["model"],
    label: "UI Graph Target (3,738 states, P1..P5)",
    script: "scripts/ui-graph.ts",
    args: ["--target", "--check"],
    required: true,
  },
  {
    id: "sim-graph",
    nature: ["declared", "textual", "explorer-ref", "measured"],
    label: "Sim Graph (19 machines, SYS-2/3 by explorers, 0 unproved)",
    script: "scripts/sim-graph.ts",
    args: ["--check"],
    required: true,
  },
  {
    id: "settings-graph",
    nature: ["inventory", "textual"],
    label: "Settings Graph (401 keys, SET-1..6)",
    script: "scripts/settings-graph.ts",
    args: ["--check"],
    required: true,
  },
  {
    id: "actions-graph",
    nature: ["inventory", "textual"],
    label: "Actions & Controls Graph (ACT-1..5)",
    script: "scripts/actions-graph.ts",
    args: ["--check"],
    required: true,
  },
  {
    id: "war-graph",
    nature: ["declared", "textual", "explorer-ref"],
    label: "War, Formation, Intercept & AAR Graph (WAR-1..7)",
    script: "scripts/war-graph.ts",
    args: ["--check"],
    required: true,
  },
  {
    id: "activities-graph",
    nature: ["declared", "textual", "explorer-ref"],
    label: "Activities Graph: Missions/Lessons/Challenges (ACTV-1..6)",
    script: "scripts/activities-graph.ts",
    args: ["--check"],
    required: true,
  },
  {
    id: "net-graph",
    nature: ["declared", "textual", "explorer-ref"],
    label: "Network, Multiplayer & Crew Graph (NET-1..6)",
    script: "scripts/net-graph.ts",
    args: ["--check"],
    required: true,
  },
  {
    id: "camera-graph",
    nature: ["declared", "inventory", "textual", "explorer-ref"],
    label: "Unified Camera Graph (8 drivers, 19 mounts, CAM-1..10)",
    script: "scripts/camera-graph.ts",
    args: ["--check"],
    required: true,
  },
  {
    id: "maneuvers-graph",
    nature: ["declared", "textual", "explorer-ref"],
    label: "Maneuvers Graph: Approach <-> AAR 2-way (MAN-1..5)",
    script: "scripts/system-pillar.ts",
    args: ["--pillar", "maneuvers-graph", "--check"],
    required: true,
  },
  {
    id: "eva-foot-graph",
    nature: ["declared", "textual", "explorer-ref"],
    label: "EVA / On-Foot Round-Trip Graph (EVA-1..5)",
    script: "scripts/system-pillar.ts",
    args: ["--pillar", "eva-foot-graph", "--check"],
    required: true,
  },
  {
    id: "maps-wheels-graph",
    nature: ["declared", "textual", "measured"],
    label: "Tactical Maps (6) & Radial Wheels Graph (MAP-1..5)",
    script: "scripts/system-pillar.ts",
    args: ["--pillar", "maps-wheels-graph", "--check"],
    required: true,
  },
  {
    id: "f35-avionics-graph",
    nature: ["declared", "textual", "explorer-ref"],
    label: "F-35 Avionics: 22 PCD Pages, EOTS & OBC (F35-1..5)",
    script: "scripts/system-pillar.ts",
    args: ["--pillar", "f35-avionics-graph", "--check"],
    required: true,
  },
  {
    id: "a320-avionics-graph",
    nature: ["declared", "textual", "explorer-ref"],
    label: "A320 Avionics: PFD/ND/ECAM/MCDU/FMGC/MRTT (A320-1..5)",
    script: "scripts/system-pillar.ts",
    args: ["--pillar", "a320-avionics-graph", "--check"],
    required: true,
  },
  {
    id: "avoidance-protections-graph",
    nature: ["declared", "textual", "explorer-ref"],
    label: "Avoidance & Protections: GCAS/TCAS/aFloor/SpaceGuard (AVD-1..5)",
    script: "scripts/system-pillar.ts",
    args: ["--pillar", "avoidance-protections-graph", "--check"],
    required: true,
  },
];

export interface ProofResult {
  id: string;
  label: string;
  status: "pass" | "fail" | "pending";
  ms: number;
  exitCode: number;
  output: string;
}

async function runOne(spec: ProofSpec): Promise<ProofResult> {
  const full = resolve(ROOT, spec.script);
  if (!existsSync(full)) {
    if (spec.required) {
      return { id: spec.id, label: spec.label, status: "fail", ms: 0, exitCode: 1, output: `Missing required verifier: ${spec.script}` };
    }
    return { id: spec.id, label: spec.label, status: "pending", ms: 0, exitCode: 0, output: "Not yet implemented" };
  }
  const t0 = performance.now();
  const proc = Bun.spawn(["bun", full, ...spec.args], {
    cwd: ROOT,
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
    env: { ...process.env, FORCE_COLOR: "0", NO_COLOR: "1" },
  });
  const [out, err, code] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
  const ms = Math.round(performance.now() - t0);
  return {
    id: spec.id,
    label: spec.label,
    status: code === 0 ? "pass" : "fail",
    ms,
    exitCode: code,
    output: (out + (err ? `\n${err}` : "")).trim(),
  };
}

/** A domain's last mutation score (scripts/mutate.ts — PLAN-VERIFICATION-REELLE V4, D3): read, never run here (the bench runs at
 *  night or in CI, ~15 min a domain; brought here by `bun scripts/mutate.ts --fetch`). A domain is « proved » only at or over its
 *  threshold, the goal; under it, its floor holds it (floors-mutation.json — Sam, 28 Dec 2026). */
export interface MutationScore {
  domain: string;
  date: string;
  commit: string;
  dirty: boolean;
  mutants: number;
  killed: number;
  score: number;
  threshold: number;
  survivors: { id: string }[];
}

export function mutationScores(): MutationScore[] {
  const dir = resolve(ROOT, "docs/progress/verification");
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => /^mutation-.+\.json$/.test(f))
    .sort()
    .map((f) => JSON.parse(readFileSync(resolve(dir, f), "utf8")) as MutationScore);
}

export async function runAllProofs(): Promise<{ ok: boolean; totalMs: number; results: ProofResult[]; mutation: MutationScore[] }> {
  const t0 = performance.now();
  const results = await Promise.all(PROOF_SPECS.map(runOne));
  const totalMs = Math.round(performance.now() - t0);
  const ok = results.every((r) => r.status !== "fail");
  return { ok, totalMs, results, mutation: mutationScores() };
}

if (import.meta.main) {
  const report = await runAllProofs();
  if (AS_JSON) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(`Formal Proofs Suite (${report.totalMs} ms):`);
    for (const r of report.results) {
      const icon = r.status === "pass" ? "✓" : r.status === "pending" ? "○" : "✗";
      const timing = r.status === "pending" ? "pending" : `${r.ms} ms`;
      const nature = PROOF_SPECS.find((s) => s.id === r.id)?.nature.join("+") ?? "";
      console.log(`  ${icon} ${r.label.padEnd(48)} [${timing}] ${nature}`);
      if (r.status === "fail") {
        console.log(
          r.output
            .split("\n")
            .map((l) => `      ${l}`)
            .join("\n"),
        );
      }
    }
    // (what proves the proofs: the mutation bench's last scores — shown, never run nor failed on here)
    console.log("Mutation scores (scripts/mutate.ts, last run — a domain is proved at or over its threshold):");
    if (!report.mutation.length) console.log("  (none yet: bun scripts/mutate.ts)");
    for (const m of report.mutation) {
      const pct = (x: number) => `${(x * 100).toFixed(1)} %`;
      const verdict = m.score >= m.threshold ? "proved" : "NOT proved";
      console.log(
        `  ${m.score >= m.threshold ? "✓" : "✗"} ${m.domain.padEnd(14)} ${m.killed}/${m.mutants} killed = ${pct(m.score)} (threshold ${pct(m.threshold)}: ${verdict}) — ${m.date.slice(0, 16)}Z, ${m.commit}${m.dirty ? "+changes" : ""}, ${m.survivors.length} survivor(s)`,
      );
    }
    console.log(
      report.ok
        ? "check:proofs PASSED — inventories, textual guards and hand-written models (none runs the game; the behaviour's proofs: bun run check:explore)."
        : "check:proofs FAILED.",
    );
  }
  process.exit(report.ok ? 0 : 1);
}
