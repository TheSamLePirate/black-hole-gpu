// The product graph's coverage (docs/PLAN-VERIFICATION-REELLE.md, lot V11): which edges of a declared machine (src/verify/machine.ts)
// the real code was seen taking. The explorers (tests/verify/) drive the real game and check each step against the machine
// (refinement); here they also say WHICH edge each step was — the event that explains it — so that an edge never walked is a hole,
// listed, not a silence. An edge is « from --event--> to », resolved as the machine's own edges() gives them ("=" the state itself).

import type { Machine } from "./machine";

export const edgeKey = (from: string, event: string, to: string) => `${from} --${event}--> ${to}`;

/** The events of `events` that explain the real step from → to (the machine allows it), in their order. */
export function explaining<S extends string, E extends string>(M: Machine<S, E>, from: S, events: readonly E[], to: S): E[] {
  return events.filter((e) => M.allows(from, e, to));
}

export interface Coverage {
  machine: string;
  total: number;
  covered: string[];
  holes: string[];
  /** steps seen that are no edge at all (none: the refinement check would have failed) */
  strays: string[];
}

/** The machine's edges against those seen. */
export function coverageOf<S extends string, E extends string>(M: Machine<S, E>, seen: ReadonlySet<string>): Coverage {
  const all = M.edges().map((x) => edgeKey(x.from, x.event, x.to));
  const set = new Set(all);
  return {
    machine: M.id,
    total: all.length,
    covered: all.filter((k) => seen.has(k)).sort(),
    holes: all.filter((k) => !seen.has(k)).sort(),
    strays: [...seen].filter((k) => !set.has(k)).sort(),
  };
}
