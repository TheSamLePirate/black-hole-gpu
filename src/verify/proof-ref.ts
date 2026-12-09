// A property proved on the real code, named by the graph that needs it (PLAN-VERIFICATION-REELLE V10, 8 Dec 2026): the
// explorer test that runs the game's own controller, the invariant id it checks, and where that invariant is written when
// it is not in the test itself. The graphs (sim, war, activities…) hold these instead of flags or hand-written models; this
// is the one rule that checks a reference is real — the file there, the id written, the explorer importing it.
// (The explorers themselves run in `bun run check:explore` / bun test tests/verify — not here.)

export interface ProofRef {
  test: string;
  invariant: string;
  definedIn?: string;
}

/** Proved, or honestly not yet — with what is missing. */
export type Proof = ProofRef | { unproved: string };

export function isProved(p: Proof | undefined): p is ProofRef {
  return !!p && "test" in p;
}

/** What is wrong with a reference (empty: it is real). `read` gives a repository file's text, null when absent. */
export function proofRefIssues(p: ProofRef, read: (rel: string) => string | null): string[] {
  const out: string[] = [];
  const test = read(p.test);
  if (test === null) return [`Explorer not found: ${p.test}`];
  if (!/\btest\(|\bit\(/.test(test)) out.push(`${p.test} runs no test`);
  // (the test, and the helpers of its folder it imports — flight-explore's worlds and spec in flight-explore-lib.ts, 9 Dec 2026)
  const dir = p.test.replace(/[^/]+$/, "");
  const own = [test, ...[...test.matchAll(/from "\.\/([\w.-]+)"/g)].map((m) => read(`${dir}${m[1]}.ts`) ?? "")];
  const where = p.definedIn ?? p.test;
  const defs = p.definedIn ? [read(p.definedIn)] : own;
  if (defs[0] === null) out.push(`Invariants not found: ${p.definedIn}`);
  else if (!defs.some((d) => d?.includes(`"${p.invariant}`))) out.push(`Invariant "${p.invariant}" not written in ${where}`);
  if (p.definedIn) {
    const mod = p.definedIn.replace(/^src\//, "").replace(/\.ts$/, "");
    if (!own.some((t) => t.includes(`/${mod}"`))) out.push(`${p.test} does not import ${p.definedIn}`);
  }
  return out;
}
