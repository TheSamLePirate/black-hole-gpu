// The pilot's autopilot's own card (docs/PLAN-CREW-TOUS-APPAREILS.md L3): what his hub shows — its phase, its figures, what it foresees, its
// graph: the climb's height over the way, the entry's corridor, a landing's energy — in both languages; the same for every craft, whatever
// flies it. Filled by ui/crew-guide.ts, drawn by crew/draw/guide.ts.
import { list, maybe, num, obj, type Of, one, opt, str } from "./instruments-shape";

const both = (n: number) => obj({ fr: str(n), en: str(n) });
const line = list(list(num(-1e9, 1e9), 2), 40);
const axis = obj({ label: both(24), unit: one("s", "m/s", "km/s", "m", "km", "°", "g", "dots"), min: num(-1e9, 1e9), max: num(-1e9, 1e9) });

export const readGuide = maybe({
  title: both(48),
  phase: both(96),
  next: both(140),
  /** its progress 0…1, or none */
  bar: opt(0, 1),
  rows: list(obj({ l: both(32), v: str(40) }), 10),
  graph: maybe({
    kind: one("burn", "climb", "entry", "glide", "descent", "approach", "dock", "lesson"),
    title: both(48),
    x: axis,
    y: axis,
    /** the best way, the corridor about it, what was flown, where it is now */
    ideal: line,
    lo: line,
    hi: line,
    flown: line,
    now: list(num(-1e9, 1e9), 2),
    marks: list(obj({ at: num(-1e9, 1e9), label: both(24) }), 6),
    levels: list(obj({ at: num(-1e9, 1e9), label: both(24) }), 6),
    state: one("on", "off", "wait"),
  }),
});
export type InstrumentGuide = NonNullable<Of<typeof readGuide>>;
