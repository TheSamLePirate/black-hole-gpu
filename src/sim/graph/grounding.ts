// Bidirectional codebase grounding for SimGraph:
// verifies every machine & defect references an existing file in src/ and a real code anchor inside it.

import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { isProved, type SimGraph } from "./schema";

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
      const subject = `${m.id}.${what}`;
      const test = await load(p.test);
      if (test === null) {
        issues.push({ kind: "missing-proof", subject, detail: `Explorer not found: ${p.test}` });
        continue;
      }
      if (!/\btest\(|\bit\(/.test(test)) issues.push({ kind: "missing-proof", subject, detail: `${p.test} runs no test` });
      const where = p.definedIn ?? p.test;
      const def = p.definedIn ? await load(p.definedIn) : test;
      if (def === null) issues.push({ kind: "missing-proof", subject, detail: `Invariants not found: ${p.definedIn}` });
      else if (!def.includes(`"${p.invariant}`))
        issues.push({ kind: "missing-proof", subject, detail: `Invariant "${p.invariant}" not written in ${where}` });
      if (p.definedIn) {
        const mod = p.definedIn.replace(/^src\//, "").replace(/\.ts$/, "");
        if (!test.includes(`/${mod}"`)) issues.push({ kind: "missing-proof", subject, detail: `${p.test} does not import ${p.definedIn}` });
      }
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
