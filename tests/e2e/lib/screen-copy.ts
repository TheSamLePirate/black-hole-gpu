// The cockpit's displays' copy to the GPU, measured (probes/screen-copy.e2e.test.ts): the page code (screen-copy.js), its rows' types and
// what is read of them. Pure but for the file read: tests/screen-copy.test.ts holds the arithmetic.

export type Arm = "asis" | "again" | "wait" | "skip" | "twice" | "video" | "pack" | "plain" | "linux" | "soft";
export const ARMS: readonly Arm[] = ["asis", "wait", "again", "skip", "plain", "linux"];

export interface Options {
  arms: readonly Arm[];
  rounds: number;
  windowMs: number;
  settleMs: number;
  waitMs: number;
}
/** One window: `copies` and `second` [ms each], `sends` (the ship's calls: the copies and their mips) and their time, `work` the page's
 *  frame callbacks' time, `px` the pixels asked for. */
export interface Row {
  round: number;
  arm: Arm;
  ms: number;
  frames: number;
  images: number;
  gaps: number[];
  copies: number[];
  second: number[];
  sends: number;
  sendMs: number;
  work: number;
  px: number;
  /** the GPU's refusals in the « pack » way */
  errors?: string[];
  pending: { compiles: number; tiles: number };
}

/** The script to evaluate in the page. */
export const screenCopyText = () => Bun.file(`${import.meta.dir}/screen-copy.js`).text();
export const screenCopyJs = async (o: Options) => `(${await screenCopyText()})(${JSON.stringify(o)})`;
export const screenCopySameJs = async () => {
  const built = await Bun.build({ entrypoints: [`${import.meta.dir}/../../../src/canvas-copy.ts`], format: "esm" });
  // (the module's exports given back by a function: the page refuses a script of a blob)
  const module = await built.outputs[0]!.text();
  const code = module.replace(/export \{([^}]*)\};?\s*$/, "return {$1};");
  if (code === module) throw new Error("canvas-copy.ts built without an export list");
  return `(${await Bun.file(`${import.meta.dir}/screen-copy-same.js`).text()})(() => {${code}})`;
};

const at = (a: number[], p: number) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))]! : 0;
};
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
const mean = (a: number[]) => (a.length ? sum(a) / a.length : 0);

export interface Figures {
  arm: Arm;
  windows: number;
  /** a copy's time [ms]: its mean — the page's clock goes by tenths of a millisecond, a median of short copies is 0.1 or 0.2 —, its median */
  copyMean: number;
  copyP50: number;
  copyP95: number;
  /** the second copy's mean, nothing drawn between (« twice »); 0 elsewhere */
  secondMean: number;
  /** copies a second; megapixels a second */
  copiesPerS: number;
  mpxPerS: number;
  /** the copies' share of the time that passes, 0…1 (what they hold of the main thread) */
  share: number;
  /** the copies' time an image [ms]; the ship's whole call's (its mips' commands with it) */
  copyPerFrame: number;
  sendPerFrame: number;
  /** the page's frame callbacks' time an image [ms] */
  work: number;
  /** pages drawn and images finished by the GPU a second; the gap between two frames [ms] */
  fps: number;
  imagesPerS: number;
  gapP50: number;
  gapP95: number;
}

/** Each way's figures over its windows together, in the order first met. */
export function figures(rows: Row[]): Figures[] {
  const arms = [...new Set(rows.map((r) => r.arm))];
  return arms.map((arm) => {
    const R = rows.filter((r) => r.arm === arm);
    const copies = R.flatMap((r) => r.copies);
    const gaps = R.flatMap((r) => r.gaps);
    const s = sum(R.map((r) => r.ms)) / 1000;
    const frames = Math.max(1, sum(R.map((r) => r.frames)));
    return {
      arm,
      windows: R.length,
      copyMean: mean(copies),
      copyP50: at(copies, 0.5),
      copyP95: at(copies, 0.95),
      secondMean: mean(R.flatMap((r) => r.second)),
      copiesPerS: copies.length / s,
      mpxPerS: sum(R.map((r) => r.px)) / 1e6 / s,
      share: sum(copies) / 1000 / s,
      copyPerFrame: sum(copies) / frames,
      sendPerFrame: sum(R.map((r) => r.sendMs)) / frames,
      work: sum(R.map((r) => r.work)) / frames,
      fps: frames / s,
      imagesPerS: sum(R.map((r) => r.images)) / s,
      gapP50: at(gaps, 0.5),
      gapP95: at(gaps, 0.95),
    };
  });
}

/** Whether the probe may be believed (method rule 3): the work injected seen, twice the same found the same, the place loaded. Why not. */
export function doubts(rows: Row[], waitMs: number): string[] {
  const F = new Map(figures(rows).map((f) => [f.arm, f]));
  const a = F.get("asis"),
    b = F.get("again"),
    w = F.get("wait");
  const out: string[] = [];
  if (!a?.copiesPerS) return ["no copy seen: the displays are not being drawn"];
  if (!w || Math.abs(w.copyMean - a.copyMean - waitMs) > 0.25 * waitMs)
    out.push(`the ${waitMs} ms injected read as ${w ? (w.copyMean - a.copyMean).toFixed(2) : "nothing"}`);
  // (alike to a fifth of the copy or 0.1 ms, whichever is more: a copy of a few hundredths of a millisecond is under the clock's grain)
  if (!b || Math.abs(b.copyMean - a.copyMean) > Math.max(0.1, 0.2 * a.copyMean))
    out.push(`the same way twice: ${a.copyMean.toFixed(3)} then ${b ? b.copyMean.toFixed(3) : "nothing"} ms a copy`);
  const refused = rows.flatMap((r) => r.errors ?? []);
  if (refused.length) out.push(`refused by the GPU ${refused.length} times: ${refused[0]}`);
  const late = rows.filter((r) => r.pending.compiles || r.pending.tiles).length;
  if (late) out.push(`${late} of ${rows.length} windows with tiles or shaders still arriving`);
  return out;
}

export const line = (f: Figures) =>
  `${f.arm.padEnd(6)} copy ${f.copyMean.toFixed(3)} ms (median ${f.copyP50.toFixed(1)}, p95 ${f.copyP95.toFixed(1)}${f.secondMean ? `, the second ${f.secondMean.toFixed(3)}` : ""}) · ${f.copiesPerS.toFixed(1)}/s · ${f.mpxPerS.toFixed(1)} Mpx/s · ${(100 * f.share).toFixed(2)} % of the main thread · ${f.copyPerFrame.toFixed(3)} ms an image · work ${f.work.toFixed(2)} ms · ${f.fps.toFixed(1)} frames/s, ${f.imagesPerS.toFixed(1)} images/s, gap ${f.gapP50.toFixed(1)}/${f.gapP95.toFixed(1)} ms`;
