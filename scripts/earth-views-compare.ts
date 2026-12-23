// Two builds' Earth views compared (tests/e2e/probes/earth-views-ab.e2e.test.ts run by scripts/ab-e2e.ts: folders A1, B2, B3, A4 …):
//   bun scripts/earth-views-compare.ts <folder> [--json out.json]
// A pose's image: ꟻLIP between the sides (A against B, every pair) beside the noise (A against A, B against B) — the builds draw the
// same image when the first is within the second. A pose's passes: each side's mean of its runs' medians. The noise is the negative
// witness of each run; the positive one, a shifted image, is tests/image-quality.test.ts's.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { flip, fromPixels } from "../tests/e2e/lib/image-quality";
import { readPng } from "../tests/e2e/lib/png";

const dir = process.argv[2];
if (!dir) throw new Error("usage: bun scripts/earth-views-compare.ts <folder> [--json out.json]");
const j = process.argv.indexOf("--json");
type Row = { pose: string; settled: boolean; gpu?: number; total: number; passes: Record<string, number> };
const runs = readdirSync(dir)
  .filter((d) => /^[AB]\d+$/.test(d) && existsSync(`${dir}/${d}/views.json`))
  .sort((a, b) => +a.slice(1) - +b.slice(1))
  .map((d) => ({ side: d[0]!, d, rows: JSON.parse(readFileSync(`${dir}/${d}/views.json`, "utf8")) as Row[] }));
const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : Number.NaN);
// (the interface's top strip left out: its clock and its counters)
const img = (d: string, pose: string) => {
  const p = readPng(new Uint8Array(readFileSync(`${dir}/${d}/${pose}.png`)));
  return fromPixels(p, [0, 80, p.width, p.height - 120]);
};
const out: Record<string, unknown>[] = [];
for (const pose of [...new Set(runs.flatMap((r) => r.rows.map((x) => x.pose)))]) {
  const has = runs.filter((r) => r.rows.some((x) => x.pose === pose));
  const im = has.map((r) => ({ side: r.side, i: img(r.d, pose) }));
  const same: number[] = [],
    cross: number[] = [];
  for (let a = 0; a < im.length; a++)
    for (let b = a + 1; b < im.length; b++) (im[a]!.side === im[b]!.side ? same : cross).push(flip(im[a]!.i, im[b]!.i).mean);
  const of = (side: string) => has.filter((r) => r.side === side).map((r) => r.rows.find((x) => x.pose === pose)!);
  const total = (s: string) => mean(of(s).map((r) => r.total));
  const frame = (s: string) => mean(of(s).map((r) => r.gpu ?? Number.NaN));
  const labels = [...new Set(has.flatMap((r) => Object.keys(r.rows.find((x) => x.pose === pose)!.passes)))];
  const passes = Object.fromEntries(
    labels.map((l) => [l, [mean(of("A").map((r) => r.passes[l] ?? 0)), mean(of("B").map((r) => r.passes[l] ?? 0))] as const]),
  );
  const moved = Object.entries(passes)
    .filter(([l, [a, b]]) => l !== "display" && Math.abs(b - a) > 0.1)
    .sort((x, y) => Math.abs(y[1][1] - y[1][0]) - Math.abs(x[1][1] - x[1][0]))
    .slice(0, 6)
    .map(([l, [a, b]]) => `${l} ${a.toFixed(2)}→${b.toFixed(2)}`);
  console.log(
    `${pose.padEnd(16)} FLIP A↔B ${mean(cross).toFixed(4)} (noise ${mean(same).toFixed(4)})  frame ${frame("A").toFixed(2)} → ${frame("B").toFixed(2)} ms (A ${of("A").map((r) => r.gpu)} · B ${of("B").map((r) => r.gpu)})  passes ${total("A").toFixed(2)} → ${total("B").toFixed(2)} ms  ${moved.join(" · ")}`,
  );
  out.push({
    pose,
    flip: mean(cross),
    noise: mean(same),
    frameA: frame("A"),
    frameB: frame("B"),
    a: total("A"),
    b: total("B"),
    passes,
    settled: has.every((r) => r.rows.find((x) => x.pose === pose)!.settled),
  });
}
if (j > 0) await Bun.write(process.argv[j + 1]!, JSON.stringify(out, null, 1));
