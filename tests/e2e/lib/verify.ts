// The journey e2e's watch (docs/PLAN-VERIFICATION-REELLE.md V3): the page's own monitor (__bh.verify, src/verify/runtime.ts) read
// after each test — the state invariants FLT-1/3/5/6 and the guidance machine, checked on every frame and every step the test
// played. A violation fails the test that played it, with the invariant, why, the frame it began at and how long it lasted.
// What it learns: passing, the journey never left the declared machine nor broke an invariant; failing, which and when.
import type { App } from "./app";

interface Report {
  ok: boolean;
  frames: number;
  state: string;
  steps: number;
  violations: { id: string; why: string; frame: number; frames: number; craft: string }[];
}

/** The monitor read and emptied; throws on a violation (a stale bundle without __bh.verify: said, and thrown too). */
export async function verifyClean(app: App, label: string): Promise<void> {
  const r = await app.js<Report | null>(`(() => {
    if (!globalThis.__bh?.verify) return null;
    const r = __bh.verify.report();
    __bh.verify.reset();
    return r;
  })()`);
  if (!r) throw new Error(`${label}: __bh.verify missing — a bundle older than V3 (restart the dev server)`);
  console.log(
    `  verify ${label}: ${r.frames} frames watched, ${r.steps} guidance steps, now ${r.state} — ${r.violations.length ? `${r.violations.length} violation(s)` : "clean"}`,
  );
  if (!r.ok)
    throw new Error(
      `${label}: __bh.verify — ${r.violations.map((v) => `${v.id} ${v.why} (${v.craft}, frame ${v.frame}, ${v.frames} frames)`).join(" · ")}`,
    );
}
