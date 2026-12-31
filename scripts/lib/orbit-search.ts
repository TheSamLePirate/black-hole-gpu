// What to try next, from what was tried: the search of the piece of the Earth's ground that hangs an NVIDIA card in low orbit
// (docs/PROBLEMES-A-REGLER.md « Carte graphique perdue sous Linux »), one switch-on of a rented machine, no one to decide between two
// tries. Pure: tests/orbit-search.test.ts plays it against culprits made up.
//
// Two ways, the first as long as it proves itself:
//   switches  one kernel, compiled once, every piece of the ground behind a switch read at run time (scripts/lib/loop-guard.js PIECES).
//             It is worth something only if it loses the card with nothing cut; then the smallest set of pieces cut that keeps the card
//             is sought by halves (Zeller's ddmin), about 45 s a try.
//   counters  the kernel with a counter in each loop kept the card once: the smallest set of functions whose loops need one, about
//             145 s a try (a kernel compiled each time).
// A card lost is certain; a card kept is a chance (the intact kernel has lost it at every try, within 14 s): what the search ends on is
// tried again.

/** the ground's pieces that can be cut, in the order of its code (loop-guard.js holds what each gives back) */
export const PIECES = [
  "relief-map",
  "imagery",
  "surface-image",
  "normal",
  "cover",
  "snow",
  "cloud-shadow",
  "eclipse",
  "sun-through-air",
  "ship-shadow",
  "terrain-shadow",
  "fine-noise",
  "sky",
  "sky-on-face",
  "moonlight",
  "tile-heights",
  "relief-detail",
  "geoid",
] as const;
/**
 * The switches the page has and the search leaves alone: never met on the way to the ground's colour in the view that lost the cards
 * (scripts/orbit-switches.ts on kerr-mini, 31 Dec 2026: cut, not a pixel changes, where each of the others turns 96 % of them), and the hang is
 * inside that ground — the whole of it cut kept the card. Tried, each would be « lost again » and teach nothing.
 *   slope-fine, warp   detail for an eye near the ground, nothing at 400 km
 *   material           the regional surface's own texture, not reached there
 *   sea, city          no sea and no town's tint under that eye
 */
export const NOT_MET = ["slope-fine", "material", "sea", "city", "warp"] as const;
/** the functions with loops, by families; every other function's loops: "rest" */
export const LOOPS: Record<string, string[]> = {
  "terrain-shadow": ["earthTerrainShadow"],
  heights: ["earthH", "earthH0", "tileSample", "tileDry"],
  octaves: ["ridgedMFw", "tfbmFw", "tfbmFs", "tfbmF", "tfbm"],
  warp: ["earthWarp"],
  normal: ["earthNormalAt", "earthSlopeFine", "walkNormal"],
  imagery: ["earthImageryAniso", "tileLightsAt"],
  "ship-shadow": ["shipShadow"],
  sea: [
    "seaDepthAt",
    "seaShoreDist",
    "seaSwellAt",
    "seaWaves",
    "seaWake",
    "seaFoamWorld",
    "seaWavesFft",
    "seaShade",
    "seaSSR",
    "kelvinSlope",
    "rotor_wash",
    "gnoiseI",
  ],
  sky: ["skyIrradiance", "skyIrradianceLowPair", "shIrradiance", "tlutTau", "airShade", "msLut"],
  rest: [],
};
export const GROUND = "whole-ground";

export type Try = { how: "switches"; cut: string[] } | { how: "counters"; in: string[] };
export type Tried = Try & { kept: boolean };
export type Next = { try: Try; why: string } | { end: string; culprit: string[] };

const same = (a: string[], b: string[]) => a.length === b.length && [...a].sort().join() === [...b].sort().join();
const setOf = (t: Try) => (t.how === "switches" ? t.cut : t.in);

/** ddmin, replayed on the tries done: the smallest subset for which `holds`; asks for the first one not tried yet */
function smallest(all: string[], holds: (s: string[]) => boolean | undefined): { ask: string[] } | { found: string[] } {
  let cur = all;
  let n = 2;
  while (cur.length > 1) {
    const size = Math.ceil(cur.length / n);
    const parts = Array.from({ length: Math.ceil(cur.length / size) }, (_, i) => cur.slice(i * size, (i + 1) * size));
    let next: string[] | null = null;
    let finer = false;
    for (const p of parts) {
      const h = holds(p);
      if (h === undefined) return { ask: p };
      if (h) {
        next = p;
        break;
      }
    }
    if (!next && parts.length > 2)
      for (const p of parts) {
        const but = cur.filter((x) => !p.includes(x));
        const h = holds(but);
        if (h === undefined) return { ask: but };
        if (h) {
          next = but;
          finer = true;
          break;
        }
      }
    if (next) {
      n = finer ? Math.max(n - 1, 2) : 2;
      cur = next;
    } else if (n >= cur.length) break;
    else n = Math.min(cur.length, 2 * n);
  }
  return { found: cur };
}

export function nextTry(done: Tried[]): Next {
  const seen = (how: Try["how"], s: string[]) => done.filter((d) => d.how === how && same(setOf(d), s));
  // (one loss is certain: whatever was kept before or after it, the set does not hold)
  const verdict = (how: Try["how"]) => (s: string[]) => {
    const v = seen(how, s);
    return v.length ? v.every((d) => d.kept) : undefined;
  };
  const cut = verdict("switches");
  const sw = (c: string[], why: string): Next => ({ try: { how: "switches", cut: c }, why });
  const co = (c: string[], why: string): Next => ({ try: { how: "counters", in: c }, why });
  const all = [...PIECES] as string[];

  const none = seen("switches", []);
  if (!none.length) return sw([], "the kernel with its switches, nothing cut: it must lose the card, or it proves nothing");
  if (none.every((d) => d.kept) && none.length < 2) return sw([], "kept: once more before leaving this way");
  let way = none.some((d) => !d.kept);
  if (way) {
    const g = cut([GROUND]);
    if (g === undefined) return sw([GROUND], "the whole ground cut at run time: it must keep the card");
    way = g;
  }
  if (way) {
    const a = cut(all);
    if (a === undefined) return sw(all, "every piece cut, the ground's own lines alone");
    if (!a)
      return {
        end: "the ground's own lines lose the card with every piece cut: neither a function it calls nor its loops",
        culprit: [GROUND],
      };
    const s = smallest(all, cut);
    if ("ask" in s) return sw(s.ask, "half of what is left");
    if (seen("switches", s.found).length < 2) return sw(s.found, "the smallest cut that keeps the card, once more");
    const rest = all.filter((x) => !s.found.includes(x));
    if (cut(rest) === undefined) return sw(rest, "everything else cut, these alone at work: they must lose the card");
    return {
      end: cut(rest)
        ? "cut, they keep the card; alone, they do not lose it: they need another piece"
        : "cut, they keep the card; alone at work, they lose it",
      culprit: s.found,
    };
  }
  const count = verdict("counters");
  const every = Object.keys(LOOPS);
  const c = count(every);
  if (c === undefined) return co(every, "a counter in every loop, as the try that kept the card");
  if (!c) return { end: "with its counters too the card is lost: what kept it before was chance, no way found", culprit: [] };
  const s = smallest(every, count);
  if ("ask" in s) return co(s.ask, "half of the counters left");
  if (seen("counters", s.found).length < 2) return co(s.found, "the fewest counters that keep the card, once more");
  return { end: "with a counter in these loops alone, the card is kept", culprit: s.found };
}
