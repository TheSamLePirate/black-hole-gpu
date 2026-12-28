// A bounded explorer over the REAL game code (docs/PLAN-VERIFICATION-REELLE.md, lot V1).
//
// Breadth-first over sequences of real actions applied to a freshly built world (no model: the world is the game's own
// controller, its actions the functions the keys, the wheels, __bh and TARS call). Each new path is replayed from the start,
// once for each action — or, for an explorer that says what it holds (`held`), once for all of them, its world put back before
// each (snapshot.ts, checked against the replay as it goes) —, the invariants checked right after the action and again after the
// world has flown a moment. Two paths reaching the same abstract key are one state — the abstraction (`key`) and the depth are the
// only assumptions: within them every reachable state is visited, and the first counterexample found is a shortest one.
import { differences, type Held, snapshot } from "./snapshot";

/** one held transition in so many is also replayed from the start */
const SAMPLE = process.env.EXPLORE_TWIN === "1" ? 1 : 50;
/** everything replayed, as before the snapshots (the reference: the night's, or a doubt's) */
const REPLAY = process.env.EXPLORE_REPLAY === "1";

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
  /** the world may be put back instead of replayed: what it shares with the modules (snapshot.ts) */
  held?: Held;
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

  type Verdict = { id: string; why: string }[];
  /** an action from the world at the end of its path: what it broke, the state it reached; `error`: it threw */
  const step = function* (
    w: W,
    a: ExploreAction<W>,
  ): Generator<PromiseLike<unknown>, { now: Verdict; settled: Verdict; key: string; error?: string }, unknown> {
    const before = spec.before?.(w);
    try {
      yield* act(a, w);
    } catch (e) {
      return { now: [], settled: [], key: "", error: String((e as Error)?.message ?? e) };
    }
    const now = spec.check(w, a.id, before);
    spec.settle(w);
    const settled = spec.check(w, `${a.id}:settled`, before);
    return { now, settled, key: spec.key(w) };
  };

  const held = REPLAY ? undefined : spec.held;
  if (held && SAMPLE === 1) {
    // (the modules' memos warm, as they are for every world but the first)
    const w = yield* replay([]);
    if (w) {
      yield* step(w, spec.actions[0]!);
      yield* done(spec.teardown?.(w));
    }
  }
  let frontier: string[][] = [[]];
  for (let d = 0; d < spec.depth; d++) {
    const next: string[][] = [];
    for (const path of frontier) {
      let kept: { w: W; back: () => void } | null = null;
      for (const a of spec.actions) {
        transitions++;
        let w: W | null;
        if (kept) {
          kept.back();
          w = kept.w;
        } else {
          w = yield* replay(path);
          if (w && held) {
            const objects = snapshot([w, ...(held.objects?.() ?? [])]);
            const modules = held.save?.();
            kept = { w, back: () => (objects.restore(), modules?.()) };
          }
        }
        if (!w) break;
        const p = [...path, a.id];
        const r = yield* step(w, a);
        if (r.error !== undefined) thrown.push({ path: p, error: r.error });
        else {
          record(p, "now", r.now);
          record(p, "settled", r.settled);
          if (!reached.has(r.key)) {
            reached.set(r.key, p);
            next.push(p);
          }
        }
        if (!kept) yield* done(spec.teardown?.(w));
        else if (transitions % SAMPLE === 0) {
          // (the same transition from the start; its world built and flown beside the kept one: the shared objects are put back after)
          const twin = yield* replay(path);
          const t = twin && (yield* step(twin, a));
          const same = !!t && JSON.stringify([t.key, t.now, t.settled, t.error]) === JSON.stringify([r.key, r.now, r.settled, r.error]);
          if (!same || SAMPLE === 1) {
            // (what differs between two replays too is not the putting back: the wall's clock, a draw, a module's memo left by what
            // ran before — hence another action run between the two, as before the kept world's)
            const other = yield* replay(path);
            if (other) {
              yield* step(other, spec.actions[transitions % spec.actions.length]!);
              yield* done(spec.teardown?.(other));
            }
            const again = yield* replay(path);
            if (again) yield* step(again, a);
            const own = differences(again, twin);
            const fields = [...differences(w, twin)].filter(([k]) => !own.has(k)).map(([k, how]) => `${k}: ${how}`);
            if (again) yield* done(spec.teardown?.(again));
            if (!same || fields.length)
              throw new Error(
                `explorer: the world put back is not the world replayed, after ${p.join(" → ")}${same ? "" : ` — another state or verdict (${r.key.slice(0, 200)} instead of ${t?.key.slice(0, 200)})`}; ${fields.length} fields differ: ${fields.slice(0, Number(process.env.EXPLORE_FIELDS ?? 6)).join("; ")} — a module's variable to name in the spec's \`held\` (snapshot.ts)`,
              );
          }
          if (twin) yield* done(spec.teardown?.(twin));
        }
      }
      if (kept) yield* done(spec.teardown?.(kept.w));
    }
    frontier = next;
  }
  // (two ways to explore compared: the same states by the same paths, the same counterexamples — EXPLORE_DIGEST=1)
  if (process.env.EXPLORE_DIGEST === "1")
    console.log(`DIGEST ${new Bun.CryptoHasher("sha1").update(JSON.stringify([[...reached], counterexamples, thrown])).digest("hex")}`);
  return { states: reached.size, transitions, replays, ms: performance.now() - t0, counterexamples, reached, thrown };
}
