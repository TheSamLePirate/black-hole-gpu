// A block of the instruments declared once: its shape is its type, its bounds and its reader (docs/PLAN-CREW-TOUS-APPAREILS.md L1). A
// room event is untrusted: every number finite and clamped, every word cut, every list bounded; what is missing or malformed takes its
// default — a block whose figures that matter (`need`) are not there is none at all. Pure, small: the console's bundle carries it.

/** reads an untrusted value: always a value of T */
export type Read<T> = (x: unknown) => T;
export type Of<R> = R extends Read<infer T> ? T : never;

export const record = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const finite = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const within = (x: number, lo: number, hi: number) => Math.min(Math.max(x, lo), hi);

/** a number within its bounds; else its default */
export const num =
  (lo: number, hi: number, or = 0): Read<number> =>
  (x) =>
    finite(x) ? within(x, lo, hi) : or;
/** a number, or none */
export const opt =
  (lo: number, hi: number): Read<number | null> =>
  (x) =>
    finite(x) ? within(x, lo, hi) : null;
export const int =
  (lo: number, hi: number, or = 0): Read<number> =>
  (x) =>
    finite(x) ? Math.round(within(x, lo, hi)) : or;
export const flag: Read<boolean> = (x) => x === true;
export const str =
  (n: number): Read<string> =>
  (x) =>
    typeof x === "string" ? x.slice(0, n) : "";
/** one word of a list (the first: the default) */
export const one =
  <const W extends readonly string[]>(...w: W): Read<W[number]> =>
  (x) =>
    w.includes(x as string) ? (x as W[number]) : w[0]!;
export const list =
  <T>(of: Read<T>, most: number): Read<T[]> =>
  (x) =>
    Array.isArray(x) ? x.slice(0, most).map(of) : [];
/** an object of them; not an object, or a figure in `need` missing: null */
export const maybe =
  <S extends Record<string, Read<unknown>>>(shape: S, ...need: (keyof S & string)[]): Read<{ [K in keyof S]: Of<S[K]> } | null> =>
  (x) => {
    if (!record(x) || need.some((k) => !finite(x[k]))) return null;
    return Object.fromEntries(Object.entries(shape).map(([k, r]) => [k, r(x[k])])) as { [K in keyof S]: Of<S[K]> };
  };
/** an object of them, always one */
export const obj = <S extends Record<string, Read<unknown>>>(shape: S): Read<{ [K in keyof S]: Of<S[K]> }> => {
  const r = maybe(shape);
  return (x) => r(record(x) ? x : {})!;
};
