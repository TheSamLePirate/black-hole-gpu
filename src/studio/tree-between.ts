// PLAN-RENDU-VIDEO-AAA RV7 — a recorded record between two frames: its numbers interpolated wherever the two have the same shape (the
// same keys, arrays of the same length), the rest — words, flags, a number against a null, a list grown or shrunk — the first frame's.
// The HUD's own views (its runway's aid: directions and distances from the eye; its places to come) drawn over a view whose pose is
// interpolated between the same two frames: taken whole from the first, the aid lagged the view by up to a recorded frame — 13 m along
// the runway, 11 m across it on a 70 ms frame (studio-rv7-a320, 4 Dec 2026).
// Pure.

/** `a` and `b` mixed at `u` (0: a, 1: b): numbers interpolated where both are finite numbers in the same place, all else a's. */
export function treeBetween<T>(a: T, b: unknown, u: number): T {
  if (u <= 0 || a === b) return a;
  if (typeof a === "number") return (typeof b === "number" && Number.isFinite(a) && Number.isFinite(b) ? a + (b - a) * u : a) as T;
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || b.length !== a.length) return a;
    return a.map((x, i) => treeBetween(x, b[i], u)) as T;
  }
  if (a && typeof a === "object") {
    if (!b || typeof b !== "object" || Array.isArray(b)) return a;
    const B = b as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(a)) out[k] = k in B ? treeBetween(v, B[k], u) : v;
    return out as T;
  }
  return a;
}
