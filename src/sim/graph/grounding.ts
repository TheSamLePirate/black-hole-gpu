// Bidirectional codebase grounding for SimGraph:
// verifies every machine & defect references an existing file in src/ and a real code anchor inside it.

import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { isProved, proofRefIssues } from "../../verify/proof-ref";
import type { SimGraph } from "./schema";

export interface SimGroundingIssue {
  kind: "missing-file" | "missing-anchor" | "missing-proof";
  subject: string;
  detail: string;
}

export async function groundSimGraph(graph: SimGraph, rootDir = process.cwd()): Promise<SimGroundingIssue[]> {
  const issues: SimGroundingIssue[] = [];
  const cache = new Map<string, string | null>();

  async function load(rel: string): Promise<string | null> {
    if (cache.has(rel)) return cache.get(rel)!;
    try {
      const txt = await readFile(resolve(rootDir, rel), "utf8");
      cache.set(rel, txt);
      return txt;
    } catch {
      cache.set(rel, null);
      return null;
    }
  }

  for (const m of graph.machines) {
    const src = await load(m.file);
    if (src === null) {
      issues.push({ kind: "missing-file", subject: m.id, detail: `File not found: ${m.file}` });
      continue;
    }
    if (!src.includes(m.anchor)) {
      issues.push({ kind: "missing-anchor", subject: m.id, detail: `Anchor "${m.anchor}" not found in ${m.file}` });
    }
    // (V10: a proof named must exist — the explorer, the invariant's id where it is written, the explorer reading it)
    for (const [what, p] of [
      ["release", m.release],
      ["vesselSwitch", m.vesselSwitch],
      ["guard", m.guard],
    ] as const) {
      if (!isProved(p)) continue;
      const test = await load(p.test);
      if (p.definedIn) await load(p.definedIn);
      // (the helpers of its folder it imports: proofRefIssues looks there for the invariants' module too)
      for (const h of test?.matchAll(/from "\.\/([\w.-]+)"/g) ?? []) await load(`${p.test.replace(/[^/]+$/, "")}${h[1]}.ts`);
      for (const detail of proofRefIssues(p, (rel) => cache.get(rel) ?? null))
        issues.push({ kind: "missing-proof", subject: `${m.id}.${what}`, detail });
    }
  }

  for (const d of graph.defects) {
    const src = await load(d.file);
    if (src === null) {
      issues.push({ kind: "missing-file", subject: d.id, detail: `Defect file not found: ${d.file}` });
      continue;
    }
    if (!src.includes(d.anchor)) {
      issues.push({ kind: "missing-anchor", subject: d.id, detail: `Defect anchor "${d.anchor}" not found in ${d.file}` });
    }
  }

  return issues;
}
