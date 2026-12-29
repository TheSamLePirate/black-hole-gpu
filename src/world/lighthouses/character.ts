// A lighthouse's light character (docs/PLAN-PHARES-AAA.md PH1): the notation of the lists of lights (IALA, NGA, the
// Admiralty's, OpenSeaMap's `seamark:light:*`) read into an exact timeline — when the light shows, at what level, in which
// colour —, the game's clock its time. Pure: the build script (scripts/build-lighthouses.ts) counts what it reads, the world's
// layer (src/world/lighthouses/lamps.ts) asks it each frame.
//
// The notation: `Fl(2) W 10s`, `Oc(2+1) WRG 12s`, `LFl W 10s`, `Q(6)+LFl 15s`, `VQ(9) 10s`, `Iso WR 4s`, `Mo(U) W 15s`,
// `Al.Fl WR 10s`, `FFl W 20s`, `F R`… The kind, the group in brackets (n flashes, or n+m: two groups), the colours (W, R, G, Y, Bu,
// Vi, Or, Am — with a sector, each its own colour), the period. Durations the notation does not give follow the IALA's
// recommendation (E-110): a flash shorter than the light between (≤ 1 s for a group's flash), a long flash of 2 s, the quick
// lights at 60, 120 or 240 flashes a minute; OpenSeaMap's `sequence` (`0.3+(1.2)+0.3+(8.2)`: the brackets the eclipses) when given
// replaces them.
//
// A major light with flashes (Fl, LFl, Al.Fl, FFl's flashes — not the quick lights, which flash from a lantern) is a ROTATING
// optic: its flashes are beams sweeping round. Its timeline is then read at the observer's bearing — t + bearing/360 × period —:
// two ships on either side see its flashes at different times, as at sea, and the beams seen in the air (PH5) are the same ones.

export type LightKind = "F" | "Fl" | "LFl" | "Q" | "VQ" | "UQ" | "IQ" | "IVQ" | "IUQ" | "Iso" | "Oc" | "Mo" | "FFl" | "Dark";

/** The colours of the notation (lists of lights) and OpenSeaMap's words. */
export type LightColour = "W" | "R" | "G" | "Y" | "Bu" | "Vi" | "Or" | "Am";
const COLOUR_WORDS: Record<string, LightColour> = {
  W: "W",
  WHITE: "W",
  R: "R",
  RED: "R",
  G: "G",
  GREEN: "G",
  Y: "Y",
  YELLOW: "Y",
  BU: "Bu",
  BLUE: "Bu",
  VI: "Vi",
  VIOLET: "Vi",
  OR: "Or",
  ORANGE: "Or",
  AM: "Am",
  AMBER: "Am",
};

/** A colour's linear RGB (the signal colours of IALA E-200-1, white a little warm: the lamps' and LEDs' 3 000–5 000 K). */
export const COLOUR_RGB: Record<LightColour, readonly [number, number, number]> = {
  W: [1, 0.9, 0.74],
  R: [1, 0.06, 0.03],
  G: [0.08, 1, 0.55],
  Y: [1, 0.72, 0.12],
  Bu: [0.12, 0.35, 1],
  Vi: [0.55, 0.12, 1],
  Or: [1, 0.38, 0.06],
  Am: [1, 0.55, 0.08],
};

/** One stretch of the timeline: its duration [s], the light's level (0 dark, 1 full; FFl's fixed part 0.25), which of the
 *  character's colours shows (an alternating light's index; 0 otherwise). */
export interface Segment {
  dur: number;
  level: number;
  colour: number;
}

export interface Character {
  /** the notation as read back (canonical: `Fl(2) W 10s`) */
  text: string;
  kind: LightKind;
  /** the groups (`Fl(2+1)`: [2, 1]; none: [1]); a composite's second part's kind (`Q(6)+LFl`) */
  groups: number[];
  then?: LightKind;
  /** the colours in order (an alternating light's alternate; a sectored light's sectors each their own) */
  colours: LightColour[];
  alternating: boolean;
  /** Morse's letter */
  morse?: string;
  /** [s] — the given one, or the kind's own (a fixed light 1, the quick lights theirs) */
  period: number;
  /** the timeline over one period (Σ dur = period) */
  timeline: Segment[];
  /** a rotating optic: the timeline read at the observer's bearing */
  rotating: boolean;
  /** what was assumed — durations by the IALA's rule, a missing period, an unknown word (the fiche says so) */
  assumed: string[];
}

const QUICK: Partial<Record<LightKind, number>> = { Q: 1, VQ: 0.5, UQ: 0.25, IQ: 1, IVQ: 0.5, IUQ: 0.25 };
const MORSE: Record<string, string> = {
  A: ".-",
  B: "-...",
  C: "-.-.",
  D: "-..",
  E: ".",
  F: "..-.",
  G: "--.",
  H: "....",
  I: "..",
  J: ".---",
  K: "-.-",
  L: ".-..",
  M: "--",
  N: "-.",
  O: "---",
  P: ".--.",
  Q: "--.-",
  R: ".-.",
  S: "...",
  T: "-",
  U: "..-",
  V: "...-",
  W: ".--",
  X: "-..-",
  Y: "-.--",
  Z: "--..",
};

const KIND_WORDS: [RegExp, LightKind][] = [
  [/^(F\.?FL|FFL)$/, "FFl"],
  [/^(L\.?FL|LFL|LFI)$/, "LFl"],
  [/^(FL|FLASHING|FI)$/, "Fl"],
  [/^(IVQ|IV\.?Q)$/, "IVQ"],
  [/^(IUQ|IU\.?Q)$/, "IUQ"],
  [/^(IQ|I\.?Q)$/, "IQ"],
  [/^(VQ|V\.?Q|VQK|VQKFL)$/, "VQ"],
  [/^(UQ|U\.?Q)$/, "UQ"],
  [/^(Q|QK|QKFL|QUICK)$/, "Q"],
  [/^(ISO|ISOPHASE|E\.?INT)$/, "Iso"],
  [/^(OC|OCC|OCCULTING)$/, "Oc"],
  [/^(MO)$/, "Mo"],
  [/^(F|FIXED|FX)$/, "F"],
];

function kindOf(word: string): LightKind | null {
  const w = word.toUpperCase().replace(/[^A-Z.]/g, "");
  for (const [re, k] of KIND_WORDS) if (re.test(w)) return k;
  return null;
}

/** Colours from a word run: `WRG` → W, R, G; `Bu`, `W.R`, OSM's `white;red`. */
export function parseColours(raw: string | undefined): LightColour[] {
  if (!raw) return [];
  const out: LightColour[] = [];
  for (const part of raw.split(/[;,.\s/]+/).filter(Boolean)) {
    const word = COLOUR_WORDS[part.toUpperCase()];
    if (word) {
      out.push(word);
      continue;
    }
    // a run of letters: Bu, Vi, Or, Am first (two letters), then the single ones
    let s = part;
    let ok = true;
    while (s.length && ok) {
      const two = COLOUR_WORDS[s.slice(0, 2).toUpperCase()];
      if (two && s.length >= 2 && /^(Bu|Vi|Or|Am)/i.test(s)) {
        out.push(two);
        s = s.slice(2);
        continue;
      }
      const one = COLOUR_WORDS[s[0]!.toUpperCase()];
      if (one && /^[WRGY]/i.test(s)) {
        out.push(one);
        s = s.slice(1);
      } else ok = false;
    }
  }
  return out;
}

/** A sequence `0.3+(1.2)+0.3+(8.2)`: the light and its eclipses (in brackets) [s]; null when not readable. */
export function parseSequence(raw: string | undefined): Segment[] | null {
  if (!raw) return null;
  const parts = raw.replace(/\s/g, "").replace(/,/g, ".").split("+");
  const out: Segment[] = [];
  for (const p of parts) {
    const m = p.match(/^(\()?(\d+(?:\.\d+)?)(\))?$/);
    if (!m) return null;
    const dur = Number(m[2]);
    if (!(dur > 0) || dur > 120) return null;
    out.push({ dur, level: m[1] ? 0 : 1, colour: 0 });
  }
  return out.length ? out : null;
}

/** The fields of a character, from the notation or from OpenSeaMap's tags. */
export interface CharacterFields {
  character?: string;
  group?: string;
  colour?: string;
  period?: string | number;
  sequence?: string;
}

/** Reads the notation (`Fl(2) W 10s`); null when it cannot be read at all. Missing parts are assumed and said so. */
export function parseCharacter(text: string): Character | null {
  let t = text.trim().replace(/\s+/g, " ");
  if (!t) return null;
  // the Spanish lists' sequences: `L 0,4 oc 2,1 L 0,4 oc 9,6`, `[(L 0 35 oc 3 22)4 veces]L 0 35 oc 10 37`
  if (/\bL\s*\d/i.test(t) && /\boc\s*\d/i.test(t)) return parseSpanish(t);
  // a bracket against the colour (`Fl(2)W 12s`); the French « feu fixe » (`FF WRG`); the colour before the kind (`W Fl 15s`)
  t = t
    .replace(/\)(?=[A-Za-z])/g, ") ")
    .replace(/^FF(?=\s)/, "F")
    .replace(/^L\s+Fl\b/, "LFl");
  const two = t.match(/^([A-Za-z]+)\s+([A-Za-z.]+(?:\([^)]*\))?)(.*)$/);
  if (two && !kindOf(two[1]!) && parseColours(two[1]).length && kindOf(two[2]!.replace(/\(.*$/, ""))) t = `${two[2]} ${two[1]}${two[3]}`;
  // the composite: `Q(6)+LFl 15s`, `Q+LFl`, `Fl(2)+LFl`
  const comp = t.match(/^([A-Za-z.]+)(?:\(([\d+]+)\))?\s*\+\s*([A-Za-z.]+)(.*)$/);
  if (comp) {
    const a = kindOf(comp[1]!),
      b = kindOf(comp[3]!);
    if (a && b) {
      const rest = parseRest(comp[4] ?? "");
      return build({ kind: a, groups: groupsOf(comp[2]), then: b, colours: rest.colours, period: rest.period, alt: false });
    }
  }
  // the alternating: `Al.Fl WR 10s`, `Al.WR`, `Al Oc WRG 6s`
  let alt = false;
  let s = t;
  const al = s.match(/^Al[.\s]*/i);
  if (al) {
    alt = true;
    s = s.slice(al[0].length);
  }
  const m = s.match(/^([A-Za-z.]+?)(?:\s*\(([^)]*)\))?(?=[\s.]|$|\d)(.*)$/);
  if (!m) return null;
  let kind = kindOf(m[1]!);
  let rest = m[3] ?? "";
  if (!kind && alt) {
    // `Al.WR`: an alternating fixed light (its colours were taken for the kind)
    kind = "F";
    rest = `${m[1]} ${rest}`;
  }
  if (!kind) return null;
  let groups = groupsOf(m[2]);
  let morse: string | undefined;
  if (kind === "Mo") {
    morse = (m[2] ?? "").replace(/[^A-Za-z]/g, "").toUpperCase() || "A";
    groups = [1];
  }
  const r = parseRest(rest);
  return build({ kind, groups, colours: r.colours, period: r.period, alt, morse });
}

/** From OpenSeaMap's tags (`seamark:light[:n]:character`, `:group`, `:colour`, `:period`, `:sequence`). */
export function characterFromFields(f: CharacterFields): Character | null {
  if (!f.character) return null;
  // the tag may hold the whole notation
  if (/\d\s*s\b|\(|\s/.test(f.character.trim()) && !f.group && f.period === undefined) {
    const c = parseCharacter(f.character);
    if (c) return withSequence(c, f.sequence);
  }
  // a composite in the tag, its group and period beside (`Q+LFl`, group 6, period 15)
  if (f.character.includes("+")) {
    const g = (f.group ?? "").trim();
    const head = /^[\d+]+$/.test(g) && !f.character.includes("(") ? f.character.replace(/^([A-Za-z.]+)/, `$1(${g})`) : f.character;
    const c = parseCharacter(`${head} ${parseColours(f.colour).join("")} ${f.period !== undefined ? `${f.period}s` : ""}`);
    return c ? withSequence(c, f.sequence) : null;
  }
  const alt = /^Al[.\s]*/i.test(f.character);
  // (`Al` alone with its colours: an alternating fixed light)
  const kind = /^Al\.?$/i.test(f.character.trim()) ? "F" : kindOf(f.character.replace(/^Al[.\s]*/i, ""));
  if (!kind) return null;
  const period = Number(f.period);
  const g = (f.group ?? "").trim();
  const c = build({
    kind,
    groups: kind === "Mo" ? [1] : groupsOf(/^[\d+]+$/.test(g) ? g : undefined),
    colours: parseColours(f.colour),
    period: Number.isFinite(period) && period > 0 ? period : undefined,
    alt,
    morse: kind === "Mo" ? g.replace(/[^A-Za-z]/g, "").toUpperCase() || "A" : undefined,
  });
  return withSequence(c, f.sequence);
}

/** The Spanish lists' sequence: L (light) and oc (eclipse) with their durations — `0,4`, or `0 35` for 0.35 —, a bracket repeated
 *  `N veces`. A flashing light when it is dark longer than lit, an occulting one otherwise; its timeline exactly the sequence. */
function parseSpanish(text: string): Character | null {
  const t = text.replace(/\[\s*\(([^)]*)\)\s*(\d+)\s*veces\s*\]/gi, (_, inner: string, n: string) =>
    `${inner} `.repeat(Math.min(Number(n), 20)),
  );
  const seg: Segment[] = [];
  for (const m of t.matchAll(/\b(L|oc)(?![A-Za-z])\s*((?:\d+(?:[.,]\d+)?\s*){1,2})/gi)) {
    const nums = m[2]!.trim().split(/\s+/);
    const v = nums.length === 2 && !/[.,]/.test(nums[0]!) ? Number(`${nums[0]}.${nums[1]}`) : Number(nums[0]!.replace(",", "."));
    if (!(v > 0) || v > 120) return null;
    seg.push({ dur: v, level: m[1]!.toUpperCase() === "L" ? 1 : 0, colour: 0 });
  }
  if (!seg.length || !seg.some((x) => x.level)) return null;
  const period = seg.reduce((a, x) => a + x.dur, 0);
  const on = seg.filter((x) => x.level).reduce((a, x) => a + x.dur, 0);
  const n = seg.filter((x) => x.level).length;
  const kind: LightKind = on < period - on ? "Fl" : "Oc";
  const c = build({ kind, groups: [kind === "Fl" ? n : Math.max(1, seg.length - n)], colours: [], period, alt: false });
  // (an eclipse first: the light's turn starts lit — the same light, its phase moved)
  while (seg[0]!.level === 0) seg.push(seg.shift()!);
  return { ...c, timeline: seg, assumed: c.assumed.filter((a) => a !== "durations (IALA)") };
}

function withSequence(c: Character, seq: string | undefined): Character {
  const s = parseSequence(seq);
  if (!s) return c;
  const sum = s.reduce((a, x) => a + x.dur, 0);
  // (a sequence that does not add up to the period within 5 % is the tag's error: the IALA's durations kept)
  if (Math.abs(sum - c.period) > 0.05 * c.period + 0.05) return { ...c, assumed: [...c.assumed, "sequence not matching the period"] };
  const timeline = s.map((x, i) => ({ ...x, colour: c.alternating ? flashIndex(s, i) % Math.max(c.colours.length, 1) : 0 }));
  return { ...c, timeline, assumed: c.assumed.filter((a) => a !== "durations (IALA)") };
}

function flashIndex(s: Segment[], i: number) {
  let n = 0;
  for (let k = 0; k < i; k++) if (s[k]!.level > 0) n++;
  return n;
}

function groupsOf(raw: string | undefined): number[] {
  if (!raw) return [1];
  const g = raw
    .split("+")
    .map((x) => Number(x.trim()))
    .filter((n) => Number.isInteger(n) && n > 0 && n <= 20);
  return g.length ? g : [1];
}

function parseRest(rest: string): { colours: LightColour[]; period?: number } {
  // the period: a number followed by « s » (`10s`, `7,5 s`); or a bare number ending the notation (`Fl W 10`) — never the range
  // (`25M`) nor a height (`36m`)
  let period: number | undefined;
  const ps = rest.match(/(\d+(?:[.,]\d+)?)\s*(?:s|sec|secs|seg|seconds)\b/i);
  const bare = rest.match(/(?:^|\s)(\d+(?:[.,]\d+)?)\s*$/);
  const v = Number((ps?.[1] ?? bare?.[1] ?? "").replace(",", "."));
  if (v > 0 && v <= 120) period = v;
  const words = rest.replace(/\d+(?:[.,]\d+)?\s*[A-Za-z]*/g, " ").replace(/[^A-Za-z.;\s]/g, " ");
  return { colours: parseColours(words.trim()), period };
}

interface BuildIn {
  kind: LightKind;
  groups: number[];
  then?: LightKind;
  colours: LightColour[];
  period?: number;
  alt: boolean;
  morse?: string;
}

/** The timeline by the IALA's rule. */
function build(input: BuildIn): Character {
  let b = input;
  const assumed: string[] = [];
  const colours = b.colours.length ? b.colours : (assumed.push("colour (white)"), ["W" as LightColour]);
  // (an alternating flashing light without a group, `Al.Fl WR 10s`: one flash of each colour in the period)
  if (b.alt && b.kind !== "F" && b.groups.length === 1 && b.groups[0] === 1 && colours.length > 1) b = { ...b, groups: [colours.length] };
  const nFlash = b.groups.reduce((a, x) => a + x, 0) + (b.then ? 1 : 0);
  const quick = QUICK[b.kind];
  let period = b.period;
  if (!(period && period > 0)) {
    // (a fixed light: 1 s; a quick light without its period: one flash's; otherwise the usual 10 s, said so)
    period =
      b.kind === "F" || b.kind === "Dark" ? 1 : quick && nFlash <= 1 && !b.then ? quick : b.kind === "Iso" ? 4 : b.kind === "Oc" ? 6 : 10;
    if (b.kind !== "F") assumed.push("period");
  }
  const seg: Segment[] = [];
  const push = (dur: number, level: number, colour = 0) => {
    if (dur > 1e-6) seg.push({ dur, level, colour });
  };
  let colourAt = 0;
  const nextColour = () => (b.alt ? colourAt++ % colours.length : 0);
  switch (b.kind) {
    case "F":
    case "Dark":
      if (b.alt && colours.length > 1) {
        // an alternating fixed light: its colours in turn, a period each half (or its given period split)
        for (let i = 0; i < colours.length; i++) push(period / colours.length, 1, i);
      } else push(period, b.kind === "Dark" ? 0 : 1);
      break;
    case "Iso":
      push(period / 2, 1, nextColour());
      push(period / 2, 0);
      break;
    case "Oc": {
      // eclipses shorter than the light: each a quarter of its share, at most 1.5 s, at least 0.5 s
      const share = period / nFlash;
      const ecl = Math.min(1.5, Math.max(0.5, share / 4));
      assumed.push("durations (IALA)");
      for (let gi = 0; gi < b.groups.length; gi++) {
        for (let i = 0; i < b.groups[gi]!; i++) {
          push(ecl, 0);
          if (i < b.groups[gi]! - 1) push(ecl, 1, nextColour());
        }
        if (gi < b.groups.length - 1) push(ecl * 3, 1, nextColour());
      }
      const used = seg.reduce((a, x) => a + x.dur, 0);
      push(period - used, 1, nextColour());
      break;
    }
    case "Mo": {
      const code = [...(b.morse ?? "A")].map((c) => MORSE[c] ?? "").join(" ");
      const dot = 0.5;
      assumed.push("durations (IALA)");
      for (const c of code) {
        if (c === " ") push(dot * 2, 0);
        else {
          push(c === "." ? dot : dot * 3, 1, 0);
          push(dot, 0);
        }
      }
      push(period - seg.reduce((a, x) => a + x.dur, 0), 0);
      break;
    }
    default: {
      // the flashes: a quick light's at its rate; a flash otherwise ~0.1 of its share (0.2–1 s), a long one 2 s
      assumed.push("durations (IALA)");
      const flashOf = (k: LightKind) => {
        const q = QUICK[k];
        if (q) return { on: q * 0.4, off: q * 0.6 };
        if (k === "LFl") return { on: 2, off: Math.max(2, period * 0.2) };
        const share = period / Math.max(nFlash, 1);
        const on = Math.min(1, Math.max(0.2, share * 0.1));
        return { on, off: Math.max(1, on * 2.5) };
      };
      const main = flashOf(b.kind === "FFl" ? "Fl" : b.kind);
      const base = b.kind === "FFl" ? 0.25 : 0;
      if (b.kind === "IQ" || b.kind === "IVQ" || b.kind === "IUQ") {
        // interrupted quick: quick flashes over ~70 % of the period, then dark
        const n = Math.max(1, Math.floor((period * 0.7) / (main.on + main.off)));
        for (let i = 0; i < n; i++) {
          push(main.on, 1, nextColour());
          push(main.off, 0);
        }
      } else {
        const groups = b.groups;
        for (let gi = 0; gi < groups.length; gi++) {
          for (let i = 0; i < groups[gi]!; i++) {
            push(main.on, 1, nextColour());
            if (i < groups[gi]! - 1) push(main.off, base);
          }
          // between two groups: a longer eclipse (three times the flashes')
          if (gi < groups.length - 1) push(main.off * 3, base);
        }
        if (b.then) {
          const t = flashOf(b.then);
          push(main.off, base);
          push(t.on, 1, nextColour());
        }
      }
      const used = seg.reduce((a, x) => a + x.dur, 0);
      if (used >= period) {
        // the flashes do not fit (a quick group given a short period): scaled to leave a fifth of it dark
        const k = (period * 0.8) / used;
        for (const x of seg) x.dur *= k;
        push(period * 0.2, base);
      } else push(period - used, base);
    }
  }
  const total = seg.reduce((a, x) => a + x.dur, 0);
  // (rounding: the last stretch takes the remainder)
  if (seg.length && Math.abs(total - period) > 1e-9) seg[seg.length - 1]!.dur += period - total;
  const rotating = (b.kind === "Fl" || b.kind === "LFl" || b.kind === "FFl") && !b.then && period >= 2.5 && seg.some((x) => x.level === 1);
  const text = canonical(input, colours, period);
  return {
    text,
    kind: b.kind,
    groups: b.groups,
    then: b.then,
    colours,
    alternating: b.alt,
    morse: b.morse,
    period,
    timeline: seg,
    rotating,
    assumed,
  };
}

function canonical(b: BuildIn, colours: LightColour[], period: number) {
  const g = b.kind === "Mo" ? `(${b.morse})` : b.groups.length > 1 || b.groups[0]! > 1 ? `(${b.groups.join("+")})` : "";
  const k = `${b.alt ? "Al." : ""}${b.kind}${g}${b.then ? `+${b.then}` : ""}`;
  const p = b.kind === "F" && !b.alt ? "" : ` ${Number(period.toFixed(2))}s`;
  return `${k} ${colours.join("")}${p}`;
}

/** The light at time t [s] (the game's clock + the light's phase): its level and colour index. `bearing` [°] the observer's
 *  bearing from the light (a rotating optic's timeline read there). */
export function lightAt(c: Character, t: number, bearing = 0): { level: number; colour: number } {
  if (!c.timeline.length) return { level: 0, colour: 0 };
  const shift = c.rotating ? (bearing / 360) * c.period : 0;
  let x = (t + shift) % c.period;
  if (x < 0) x += c.period;
  for (const s of c.timeline) {
    if (x < s.dur) return { level: s.level, colour: s.colour };
    x -= s.dur;
  }
  const last = c.timeline[c.timeline.length - 1]!;
  return { level: last.level, colour: last.colour };
}

/** A lamp's rise and fall [s] (a shutter's, a filament's, an LED's driver), at most half its shortest flash or eclipse. */
export const LAMP_RAMP_S = 0.2;
/** A turning beam's profile across [°]: the flash's width the beam's full width at its 1/e², never narrower than a real lens's. */
export const BEAM_SIGMA_MIN_DEG = 0.5;
export const beamSigmaDeg = (widthDeg: number) => Math.max(widthDeg / 2 / 1.2, BEAM_SIGMA_MIN_DEG);

/** The light as an eye sees it at time t [s]: `lightAt`'s, its edges rounded. A turning optic's flash rises and falls with the
 *  profile of the beam that passes (beams.ts draws the same one: the lamp, its reflection and its beam agree); a light that does
 *  not turn takes LAMP_RAMP_S to come on and to go out. `lightAt` keeps the notation's steps (the character, its duty). */
export function lampAt(c: Character, t: number, bearing = 0): { level: number; colour: number } {
  const P = c.period;
  if (!c.timeline.length || !(P > 0)) return lightAt(c, t, bearing);
  let ramp = LAMP_RAMP_S;
  if (!c.rotating) for (const s of c.timeline) if (s.dur > 0) ramp = Math.min(ramp, s.dur / 2);
  let x = (t + (c.rotating ? (bearing / 360) * P : 0)) % P;
  if (x < 0) x += P;
  let level = 0,
    top = 0,
    colour = lightAt(c, t, bearing).colour,
    x0 = 0;
  for (const s of c.timeline) {
    const x1 = x0 + s.dur;
    if (s.level > 0) {
      let v = 0;
      if (c.rotating) {
        let away = Math.abs(x - (x0 + x1) / 2);
        away = Math.min(away, P - away);
        const u = ((away / P) * 360) / beamSigmaDeg((s.dur / P) * 360);
        // (1e-4 of the flash taken off all along: the dark between is dark, and reached without a step — 1e-4 of a great light a few
        // kilometres away is still a bright star)
        v = (s.level * Math.max(Math.exp(-u * u) - 1e-4, 0)) / (1 - 1e-4);
        level = Math.max(level, v);
      } else {
        // (the part of the ramp's window, centred on now, that this phase holds — the period's neighbours included)
        for (const k of [-P, 0, P]) v += Math.max(Math.min(x1 + k, x + ramp / 2) - Math.max(x0 + k, x - ramp / 2), 0);
        v = (v / ramp) * s.level;
        level += v;
      }
      if (v > top) {
        top = v;
        colour = s.colour;
      }
    }
    x0 = x1;
  }
  return { level: Math.min(level, 1), colour };
}

/** The share of the period the light shows (its duty: a rotating optic's beams' share of the turn). */
export function dutyOf(c: Character): number {
  return c.timeline.reduce((a, s) => a + s.dur * s.level, 0) / c.period;
}

/** A stable phase [s] in [0, period) from the light's id — the same for every player (Sam, 19 Dec 2026: « la même »). */
export function phaseOf(id: string, period: number): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) / 4294967296) * period;
}

/** A stored light (format.ts LightRec: its canonical notation and the source's sequence) read back. */
export function characterOf(text: string, sequence?: string): Character | null {
  const c = parseCharacter(text);
  return c ? withSequence(c, sequence) : null;
}
