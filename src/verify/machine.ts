// Declared state machines (docs/PLAN-VERIFICATION-REELLE.md, E1 — decision D2 of Sam, 8 Dec 2026: a small local typed
// `defineMachine`, not XState). A machine here is DATA — states, events, transitions with their guards — so that its graph can be
// listed, drawn and checked for itself (every state reachable, every event used, no edge to an unknown state), and so that the
// real code can be checked against it: the explorers (tests/verify/) drive the real game and verify that every step it takes is an
// edge the machine allows (`allows`) — a refinement check. The machine is the spec; the code is proved to stay inside it.
//
// No runtime dependency, nothing executed by the game: a machine only describes. The arbiter tables it is built from
// (controller/guidance.ts GUIDANCE…) are the code that executes.

/** `"="`: the state stays (the event refused, or without effect here). `"*"`: from every state. */
export interface Transition<S extends string, E extends string> {
  from: S | "*";
  event: E;
  /** the targets the event may lead to (several: the outcome depends on what the abstraction does not see — a guard) */
  to: readonly (S | "=")[];
  /** why several targets, or why refused: in the player's terms */
  note?: string;
}

export interface MachineDef<S extends string, E extends string> {
  id: string;
  /** one line: what the machine is the spec of, and the code that implements it */
  text: string;
  initial: S;
  states: readonly S[];
  events: readonly E[];
  transitions: readonly Transition<S, E>[];
}

export interface Machine<S extends string, E extends string> extends MachineDef<S, E> {
  /** every state `event` may lead to from `s` (an event with no edge from `s`: none — not allowed there) */
  next(s: S, event: E): S[];
  /** the step s --event--> t is an edge of the machine */
  allows(s: S, event: E, t: S): boolean;
  /** the states reachable from the initial one */
  reachable(): Set<S>;
  /** what is wrong with the machine itself (unknown states, unreachable states, unused events, events defined nowhere) */
  problems(): string[];
  /** its edges, each once: from, event, to (resolved: "=" as the state itself, "*" expanded) */
  edges(): { from: S; event: E; to: S }[];
  /** a Mermaid stateDiagram of it (docs) */
  mermaid(): string;
}

export function defineMachine<const S extends string, const E extends string>(def: MachineDef<S, E>): Machine<S, E> {
  const byFrom = new Map<string, Transition<S, E>[]>();
  for (const t of def.transitions) byFrom.set(`${t.from}|${t.event}`, [...(byFrom.get(`${t.from}|${t.event}`) ?? []), t]);
  const next = (s: S, event: E): S[] => {
    // (a transition from the state itself wins over a "*" one for the same event: the exception stated where it applies)
    const own = byFrom.get(`${s}|${event}`);
    const ts = own ?? byFrom.get(`*|${event}`) ?? [];
    return [...new Set(ts.flatMap((t) => t.to.map((x) => (x === "=" ? s : x))))];
  };
  const edges = () => {
    const out: { from: S; event: E; to: S }[] = [];
    for (const s of def.states) for (const e of def.events) for (const t of next(s, e)) out.push({ from: s, event: e, to: t });
    return out;
  };
  const reachable = () => {
    const seen = new Set<S>([def.initial]);
    const q = [def.initial];
    while (q.length) {
      const s = q.shift()!;
      for (const e of def.events)
        for (const t of next(s, e))
          if (!seen.has(t)) {
            seen.add(t);
            q.push(t);
          }
    }
    return seen;
  };
  const problems = () => {
    const out: string[] = [];
    const states = new Set<string>(def.states);
    const events = new Set<string>(def.events);
    if (!states.has(def.initial)) out.push(`${def.id}: initial state ${def.initial} not declared`);
    for (const t of def.transitions) {
      if (t.from !== "*" && !states.has(t.from)) out.push(`${def.id}: transition from unknown state ${t.from}`);
      if (!events.has(t.event)) out.push(`${def.id}: transition on unknown event ${t.event}`);
      for (const x of t.to) if (x !== "=" && !states.has(x)) out.push(`${def.id}: transition to unknown state ${x}`);
      if (!t.to.length) out.push(`${def.id}: transition ${t.from} --${t.event}--> nowhere`);
    }
    const used = new Set(def.transitions.map((t) => t.event));
    for (const e of def.events) if (!used.has(e)) out.push(`${def.id}: event ${e} has no transition`);
    const r = reachable();
    for (const s of def.states) if (!r.has(s)) out.push(`${def.id}: state ${s} unreachable from ${def.initial}`);
    return out;
  };
  const mermaid = () => {
    const id = (s: string) => s.replace(/[^A-Za-z0-9_]/g, "_");
    const lines = ["stateDiagram-v2", `  [*] --> ${id(def.initial)}`];
    const seen = new Set<string>();
    const all = edges();
    for (const e of all) {
      if (e.from === e.to) continue;
      const k = `${e.from}|${e.to}`;
      if (seen.has(k)) continue;
      seen.add(k);
      const same = all.filter((x) => x.from === e.from && x.to === e.to);
      const evs = [...new Set(same.map((x) => x.event))];
      lines.push(`  ${id(e.from)} --> ${id(e.to)}: ${evs.length > 3 ? `${evs.slice(0, 3).join(", ")}…` : evs.join(", ")}`);
    }
    return lines.join("\n");
  };
  return {
    ...def,
    next,
    allows: (s, event, t) => next(s, event).includes(t),
    reachable,
    problems,
    edges,
    mermaid,
  };
}
