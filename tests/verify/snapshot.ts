// The explorer's snapshots (docs/PLAN-VERIFICATION-RAPIDE.md, lot 2). The explorer replayed a path from the start for each of its
// actions — on the longest files nine tenths of the time went to flying the same seconds again. A world walked along a path is now
// kept, its objects' contents noted, and put back in place before each action.
//
// What it cannot see: a variable of a module (`let now` in frameclock.ts), one captured by a closure. Hence:
// - an explorer asks for it (ExploreSpec.held), naming the shared objects its actions touch and the modules' variables to put back;
// - one transition in SAMPLE is also replayed from the start, and must reach the same state with the same verdicts — else the exploration
//   throws, naming the first field that differs. EXPLORE_REPLAY=1 replays everything (the old way), EXPLORE_TWIN=1 checks every
//   transition.

/** What an exploration holds beside its world: the shared objects its actions change (the fleet…), and the modules' variables. */
export interface Held {
  objects?(): unknown[];
  /** the modules' variables now; called to put them back */
  save?(): () => void;
}

type Kept =
  | { o: Record<string, unknown>; k: string[]; v: unknown[] }
  | { a: unknown[]; v: unknown[] }
  | { m: Map<unknown, unknown>; v: [unknown, unknown][] }
  | { s: Set<unknown>; v: unknown[] }
  | { t: Float64Array; v: Float64Array };

/** A table this long is data (a relief, an ephemeris), read and never written by a flight. */
const TABLE = 4096;
const opaque = (o: object) =>
  o instanceof Promise || o instanceof WeakMap || o instanceof WeakSet || o instanceof ArrayBuffer || o instanceof DataView;
const isObject = (x: unknown): x is object => x !== null && typeof x === "object";

/** The objects reachable from `roots`, their contents noted; `restore` puts them back in the same objects. */
export function snapshot(roots: unknown[]): { restore(): void; objects: number } {
  const seen = new Set<object>();
  const kept: Kept[] = [];
  const stack = roots.filter(isObject);
  const follow = (x: unknown) => {
    if (isObject(x) && !seen.has(x)) stack.push(x);
  };
  while (stack.length) {
    const o = stack.pop()!;
    if (seen.has(o)) continue;
    seen.add(o);
    if (opaque(o)) continue;
    if (ArrayBuffer.isView(o)) {
      const t = o as Float64Array;
      if (t.length < TABLE) kept.push({ t, v: t.slice() });
    } else if (Array.isArray(o)) {
      const v = o.slice();
      kept.push({ a: o, v });
      if (v.length < TABLE) for (const x of v) follow(x);
    } else if (o instanceof Map) {
      const v = [...o];
      kept.push({ m: o, v });
      for (const [a, b] of v) {
        follow(a);
        follow(b);
      }
    } else if (o instanceof Set) {
      const v = [...o];
      kept.push({ s: o, v });
      for (const x of v) follow(x);
    } else {
      const k: string[] = [];
      const v: unknown[] = [];
      for (const p of Object.keys(o)) {
        const d = Object.getOwnPropertyDescriptor(o, p)!;
        if (d.get || d.set || !d.writable) continue;
        k.push(p);
        v.push(d.value);
        follow(d.value);
      }
      kept.push({ o: o as Record<string, unknown>, k, v });
    }
  }
  return { objects: kept.length, restore: () => kept.forEach(putBack) };
}

function putBack(r: Kept) {
  if ("o" in r) {
    const { o, k, v } = r;
    // (a field come or gone: the keys put back in their order, which a serialisation reads)
    const now = Object.keys(o).filter((p) => Object.getOwnPropertyDescriptor(o, p)!.writable);
    if (now.length !== k.length || now.some((p, i) => p !== k[i])) for (const p of now) delete o[p];
    for (let i = 0; i < k.length; i++) if (!Object.is(o[k[i]!], v[i]) || !(k[i]! in o)) o[k[i]!] = v[i];
  } else if ("a" in r) {
    r.a.length = r.v.length;
    for (let i = 0; i < r.v.length; i++) if (!Object.is(r.a[i], r.v[i])) r.a[i] = r.v[i];
  } else if ("m" in r) {
    r.m.clear();
    for (const [a, b] of r.v) r.m.set(a, b);
  } else if ("s" in r) {
    r.s.clear();
    for (const x of r.v) r.s.add(x);
  } else r.t.set(r.v);
}

/** Equal, or a last digit apart (the traffic is dated by the wall's clock: its latitudes a rounding apart from run to run). */
const close = (x: unknown, y: unknown) =>
  Object.is(x, y) || (typeof x === "number" && typeof y === "number" && Math.abs(x - y) <= 1e-12 * Math.max(Math.abs(x), Math.abs(y)));

/** Two worlds compared field by field: where they differ (field → how), at most `most`. (Functions and opaque objects are not compared.) */
export function differences(a: unknown, b: unknown, most = 400): Map<string, string> {
  const out = new Map<string, string>();
  const seen = new Map<object, object>();
  const queue: [unknown, unknown, string][] = [[a, b, ""]];
  for (let i = 0; i < queue.length && out.size < most; i++) {
    const [x, y, at] = queue[i]!;
    if (close(x, y) || (typeof x === "function" && typeof y === "function")) continue;
    if (!isObject(x) || !isObject(y)) {
      out.set(at, `${show(x)} instead of ${show(y)}`);
      continue;
    }
    if (seen.get(x) === y || opaque(x)) continue;
    seen.set(x, y);
    if (ArrayBuffer.isView(x)) {
      const [t, u] = [x as Float64Array, y as Float64Array];
      if (t.length >= TABLE) continue;
      const k = t.length === u.length ? t.findIndex((e, j) => !close(e, u[j])) : 0;
      if (k >= 0 && (t.length || u.length)) out.set(at, `[${k}] ${show(t[k])} instead of ${show(u[k])}`);
      continue;
    }
    if (x instanceof Map || x instanceof Set) {
      const [p, q] = [[...(x as Set<unknown>)], [...(y as Set<unknown>)]];
      queue.push([p, q, `${at}{}`]);
      continue;
    }
    const kx = Object.keys(x);
    const ky = Object.keys(y);
    for (const k of kx) {
      const d = Object.getOwnPropertyDescriptor(x, k)!;
      if (!(k in y)) out.set(`${at}.${k}`, "only in the first");
      else if (!d.get) queue.push([(x as never)[k], (y as never)[k], `${at}.${k}`]);
    }
    for (const k of ky) if (!(k in x)) out.set(`${at}.${k}`, "only in the second");
  }
  return out;
}
const show = (x: unknown) => (isObject(x) ? `{${Object.keys(x).slice(0, 4).join(",")}}` : String(x)).slice(0, 80);
