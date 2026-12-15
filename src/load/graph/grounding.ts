// The loadings' graph grounded in the code (VC3): every file it names exists, every anchor is found where it says. A missing
// file or anchor means the code moved and the graph did not follow.
import type { LoadGraph } from "./schema";

export interface LoadGroundingIssue {
  kind: "missing-file" | "missing-anchor";
  subject: string;
  detail: string;
}

/** `read` gives a file's text from the repository's root, or null when it is not there. */
export function groundLoadGraph(graph: LoadGraph, read: (rel: string) => string | null): LoadGroundingIssue[] {
  const issues: LoadGroundingIssue[] = [];
  const cache = new Map<string, string | null>();
  const load = (rel: string) => {
    if (!cache.has(rel)) cache.set(rel, read(rel));
    return cache.get(rel)!;
  };
  for (const w of graph.works)
    for (const f of w.files) if (load(f) === null) issues.push({ kind: "missing-file", subject: w.id, detail: `${f} not found` });
  for (const o of graph.outOfJourney)
    if (load(o.file) === null) issues.push({ kind: "missing-file", subject: "outOfJourney", detail: `${o.file} not found` });
  for (const x of [...graph.anticipations, ...graph.transitions]) {
    const text = load(x.at.file);
    if (text === null) issues.push({ kind: "missing-file", subject: x.id, detail: `${x.at.file} not found` });
    else if (!text.includes(x.at.anchor))
      issues.push({ kind: "missing-anchor", subject: x.id, detail: `« ${x.at.anchor} » not found in ${x.at.file}` });
  }
  return issues;
}
