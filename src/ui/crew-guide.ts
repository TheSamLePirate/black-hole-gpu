// The pilot's autopilot's card as the crew's console reads it (docs/PLAN-CREW-TOUS-APPAREILS.md L3; net/instruments-guide.ts the block): the
// hub's own words both ways, its figures, its graph thinned. In the simulator only.
import type { HubInfo } from "../controls";
import type { InstrumentGuide } from "../net/instruments-guide";
import { bothWords } from "./crew-alerts";

const cut = (s: string, n: number) => {
  const w = bothWords(s);
  return { fr: w.fr.slice(0, n), en: w.en.slice(0, n) };
};
const r4 = (x: number) => Number(x.toPrecision(5));
/** a line of `most` points at most, its ends kept */
export function thin(l: readonly (readonly [number, number])[] | null | undefined, most = 32): [number, number][] {
  if (!l) return [];
  const p = l.filter((q) => Number.isFinite(q[0]) && Number.isFinite(q[1]));
  if (p.length <= most) return p.map((q) => [r4(q[0]), r4(q[1])]);
  return Array.from({ length: most }, (_, i) => p[Math.round((i * (p.length - 1)) / (most - 1))]!).map((q) => [r4(q[0]), r4(q[1])]);
}

export function guideOf(h: HubInfo | null | undefined): InstrumentGuide | null {
  if (!h) return null;
  const G = h.graph;
  const axis = (a: NonNullable<typeof G>["x"]) => ({ label: cut(a.label, 24), unit: a.unit, min: r4(a.min), max: r4(a.max) });
  const at = (l: { label: string }[] | undefined, of: (x: never) => number) =>
    (l ?? []).slice(0, 6).map((m) => ({ at: r4(of(m as never)), label: cut(m.label, 24) }));
  return {
    title: cut(h.title, 48),
    phase: cut(h.phase, 96),
    next: cut(h.next ?? "", 140),
    bar: h.bar,
    rows: h.rows.slice(0, 10).map(([k, v]) => ({ l: cut(k, 32), v: String(v).slice(0, 40) })),
    graph:
      G && [G.x.min, G.x.max, G.y.min, G.y.max].every(Number.isFinite)
        ? {
            ...{ kind: G.kind, title: cut(G.title, 48), x: axis(G.x), y: axis(G.y) },
            ...{ ideal: thin(G.ideal), lo: thin(G.lo, 24), hi: thin(G.hi, 24), flown: thin(G.flown) },
            now: G.now ? [r4(G.now[0]), r4(G.now[1])] : [],
            marks: at(G.marks, (m: { x: number }) => m.x),
            levels: at(G.levels, (m: { y: number }) => m.y),
            state: G.state,
          }
        : null,
  };
}
