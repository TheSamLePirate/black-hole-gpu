// A bounded explorer over the REAL game code (docs/PLAN-VERIFICATION-REELLE.md, lot V1).
//
// Breadth-first over sequences of real actions applied to a freshly built world (no model: the world is the game's own
// controller, its actions the functions the keys, the wheels, __bh and TARS call). Each new path is replayed from the start
// (the controller cannot be cloned), the invariants checked right after the action and again after the world has flown a
// moment. Two paths reaching the same abstract key are one state — the abstraction (`key`) and the depth are the only
// assumptions: within them every reachable state is visited, and the first counterexample found is a shortest one.

export interface ExploreAction<W> {
  id: string;
  run(w: W): unknown;
}

export interface ExploreSpec<W> {
  /** the world built fresh (a promise: exploreAsync only — V8's room, its server and clients joined) */
  setup(): W | Promise<W>;
  teardown?(w: W): void | Promise<void>;
  actions: readonly ExploreAction<W>[];
  key(w: W): string;
  /** what an action's post-conditions compare with (taken just before it) */
  before?(w: W): unknown;
  /** violations now: invariant id → why; `before`: the snapshot taken before the action (setup: undefined) */
  check(w: W, action: string, before?: unknown): { id: string; why: string }[];
  /** the world flown a moment after each action (the step functions get their say) */
  settle(w: W): void;
  depth: number;
}

export interface Counterexample {
  invariant: string;
  why: string;
  path: string[];
  /** "now" right after the action, "settled" after the moment flown */
  when: "now" | "settled";
}

export interface ExploreReport {
  states: number;
  transitions: number;
  replays: number;
  ms: number;
  counterexamples: Counterexample[];
  /** every abstract state reached, with a shortest path to it */
  reached: Map<string, string[]>;
  /** actions that threw, with the path */
  thrown: { path: string[]; error: string }[];
}

/** The exploration, synchronous: an action's promise is not waited for (what the keys do: they fire and forget). */
export function explore<W>(spec: ExploreSpec<W>): ExploreReport {
  const g = walk(spec);
  let n = g.next();
  while (!n.done) n = g.next();
  return n.value;
}

/** The exploration with each action's promise waited for before its check (V8: a crew's order is carried out
 *  asynchronously — ui/crew-exec.ts `handle` — and judged once done); a rejected promise is an action that threw. */
export async function exploreAsync<W>(spec: ExploreSpec<W>): Promise<ExploreReport> {
  const g = walk(spec);
  let n = g.next();
  while (!n.done) {
    let v: unknown;
    try {
      v = await n.value;
    } catch (e) {
      n = g.throw(e);
      continue;
    }
    n = g.next(v);
  }
  return n.value;
}

/** an action run: its promise, if it returns one, handed to the driver (one walk, two drivers) */
function* act<W>(a: ExploreAction<W>, w: W): Generator<PromiseLike<unknown>, void, unknown> {
  yield* done(a.run(w));
}
/** a value, or a promise's — waited for by the asynchronous driver (the synchronous one hands back nothing: sync specs only) */
function* done<T>(v: T | PromiseLike<T>): Generator<PromiseLike<unknown>, T, unknown> {
  if (v && typeof (v as PromiseLike<T>).then === "function") return (yield v as PromiseLike<T>) as T;
  return v as T;
}

function* walk<W>(spec: ExploreSpec<W>): Generator<PromiseLike<unknown>, ExploreReport, unknown> {
  const t0 = performance.now();
  const reached = new Map<string, string[]>();
  const counterexamples: Counterexample[] = [];
  const seenCx = new Set<string>();
  const thrown: { path: string[]; error: string }[] = [];
  let transitions = 0;
  let replays = 0;

  const byId = new Map(spec.actions.map((a) => [a.id, a]));
  const record = (path: string[], when: "now" | "settled", v: { id: string; why: string }[]) => {
    for (const x of v) {
      // (one counterexample per invariant and per kind of failure: the shortest, found first by the breadth-first order)
      const sig = `${x.id}|${x.why.replace(/[0-9.]+/g, "#")}`;
      if (seenCx.has(sig)) continue;
      seenCx.add(sig);
      counterexamples.push({ invariant: x.id, why: x.why, path, when });
    }
  };
  /** the world rebuilt and walked along `path`; null when a step threw */
  const replay = function* (path: string[]): Generator<PromiseLike<unknown>, W | null, unknown> {
    replays++;
    const w = yield* done(spec.setup());
    for (const id of path) {
      try {
        yield* act(byId.get(id)!, w);
        spec.settle(w);
      } catch (e) {
        thrown.push({ path, error: String((e as Error)?.message ?? e) });
        yield* done(spec.teardown?.(w));
        return null;
      }
    }
    return w;
  };

  const w0 = yield* replay([]);
  if (!w0) throw new Error("the explorer's world did not build");
  record([], "now", spec.check(w0, "setup"));
  reached.set(spec.key(w0), []);
  yield* done(spec.teardown?.(w0));

  let frontier: string[][] = [[]];
  for (let d = 0; d < spec.depth; d++) {
    const next: string[][] = [];
    for (const path of frontier) {
      for (const a of spec.actions) {
        transitions++;
        const w = yield* replay(path);
        if (!w) break;
        const p = [...path, a.id];
        const before = spec.before?.(w);
        try {
          yield* act(a, w);
        } catch (e) {
          thrown.push({ path: p, error: String((e as Error)?.message ?? e) });
          yield* done(spec.teardown?.(w));
          continue;
        }
        record(p, "now", spec.check(w, a.id, before));
        spec.settle(w);
        record(p, "settled", spec.check(w, `${a.id}:settled`, before));
        const k = spec.key(w);
        if (!reached.has(k)) {
          reached.set(k, p);
          next.push(p);
        }
        yield* done(spec.teardown?.(w));
      }
    }
    frontier = next;
  }
  return { states: reached.size, transitions, replays, ms: performance.now() - t0, counterexamples, reached, thrown };
}
