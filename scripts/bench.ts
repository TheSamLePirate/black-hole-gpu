// The Kerr Bench (kerr-bench/3, 17 Dec 2026) driven from the lab: the game's page …/#bench in a Chrome, its own screen clicked as a player
// clicks it — the depth, the machine's name, « Start » —, its rail followed, the report it builds saved. The measuring is the game's
// (src/bench/runner.ts): this, a volunteer's browser and the e2e measure the same thing.
//
//   bun scripts/bench.ts [--depth quick|standard|complete] [--envs gargantua,high] [--label m1max] [--headless] [--out docs/perf/kerr-bench]
//       a run: the report as kerr-bench-<label>-<depth>-<date>.json and its results screen (.png) in --out. A window (kiosk) unless
//       --headless: the game as a player has it, its frames the display's. The Earth's data from the disk (tests/e2e/lib/earth-cache.ts),
//       the e2e's — the waits are then the cache's, not the network's (the report's own data).
//       --watch: every 2 s along the run, the page's window (inner, outer, ratio), the canvas, the pixel ratio set, the last GPU frame,
//       the environment seen, the GPU memory of the census, the JS heap, and this Mac's thermal pressure and GPU clock (the thermal
//       service's last sample) — kept as <name>.watch.jsonl beside the report, a line said at each environment's start (18 Dec 2026:
//       J0 slow only in the whole sequence — the GPU clamped at 389 MHz, 30 %, under Trapping from 226 to 448 s of the run)
//   bun scripts/bench.ts --lab <report.json> [--as m1max] [--label "M1 Max"]
//       a lab machine's run kept as its figures in src/bench/lab-data.ts (its class's entry replaced): what a player's run is compared
//       with on the screen. The class m1max is the Kerr Score's reference — its run is 1000 (Sam, 17 Dec 2026).
//   bun scripts/bench.ts --merge [folder]
//       every report of a folder (default docs/perf/kerr-bench; volunteers' files, kerr-bench/1 and /2 read as such) in one table.
//
// Measure alone: another page rendering shares the GPU. On this Mac, quiet (no push, tsc or tests during the run).
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import type { LabMachine } from "../src/bench/lab-data";
import { type BenchReport, BENCH_DEPTHS, type BenchDepth, labMachineOf, readReport, reportFileName } from "../src/bench/report";
import { thermalLine, thermalNow, thermalWarning, thermalWindow } from "./lib/thermal";

const argv = process.argv.slice(2);
const arg = (k: string, d = "") => {
  const i = argv.indexOf(`--${k}`);
  return i >= 0 && argv[i + 1] && !argv[i + 1]!.startsWith("--") ? argv[i + 1]! : d;
};
const has = (k: string) => argv.includes(`--${k}`);
const LAB_FILE = "src/bench/lab-data.ts";

// ------------------------------------------------------------------------------------------------ --lab: a run into lab-data.ts

if (has("lab")) {
  const file = arg("lab");
  if (!file) throw new Error("--lab <report.json>");
  const read = readReport(JSON.parse(readFileSync(file, "utf8")));
  if (read.kind !== "v3") throw new Error(`${file}: ${read.schema}, not kerr-bench/3`);
  const r = read.report;
  const classId = arg("as", r.class?.recognised ? r.class.id : "");
  if (!classId) throw new Error("the run's machine is not a lab class: say which with --as <class>");
  const m = labMachineOf(r, classId, arg("label", r.class?.label ?? classId));
  // (a run from scripts/remote.ts's copy has no .git: its page says no build — the job's commit given here, its meta.json's)
  if (m.build === "unknown" && arg("build")) m.build = arg("build");
  const src = readFileSync(LAB_FILE, "utf8");
  const at = src.indexOf("export const LAB_MACHINES");
  if (at < 0) throw new Error(`${LAB_FILE}: no LAB_MACHINES`);
  // (the machines kept as they are, this class's replaced; the file's head — its types, its reference — untouched)
  const { LAB_MACHINES } = (await import(resolve(LAB_FILE))) as { LAB_MACHINES: LabMachine[] };
  const machines = [...LAB_MACHINES.filter((x) => x.classId !== classId), m].sort((a, b) => a.classId.localeCompare(b.classId));
  writeFileSync(LAB_FILE, `${src.slice(0, at)}export const LAB_MACHINES: LabMachine[] = ${JSON.stringify(machines, null, 2)};\n`);
  await Bun.$`bunx biome format --write ${LAB_FILE}`.quiet().nothrow();
  console.log(
    `${LAB_FILE}: ${classId} (${m.label}) — ${Object.keys(m.envs).length} environments, ${m.depth}, ${m.date.slice(0, 10)}, ${m.build}`,
  );
  process.exit(0);
}

// ------------------------------------------------------------------------------------------------ --merge: the reports in one table

if (has("merge")) {
  const dir = arg("merge", "docs/perf/kerr-bench");
  const rows: string[] = [];
  const envs = new Set<string>();
  const v3: BenchReport[] = [];
  for (const f of readdirSync(dir)
    .filter((x) => x.endsWith(".json"))
    .sort()) {
    try {
      const read = readReport(JSON.parse(readFileSync(`${dir}/${f}`, "utf8")));
      if (read.kind === "legacy")
        rows.push(`| ${f} | ${read.machineLabel} | ${read.gpu} | ${read.schema} | ${read.kerrScore ?? "—"} (old score) |`);
      else {
        v3.push(read.report);
        for (const e of read.report.envs) envs.add(e.id);
      }
    } catch (e) {
      console.log(`(${f} skipped: ${(e as Error).message})`);
    }
  }
  const ids = [...envs];
  const fmt = (r: BenchReport, id: string) => {
    const e = r.envs.find((x) => x.id === id);
    return e?.play
      ? `${e.play.fps} / ${e.play.p95} ms ${e.verdict === "held" ? "✓" : e.verdict === "near" ? "~" : "✗"}`
      : (e?.status ?? "");
  };
  console.log(`| machine | GPU | depth | score | ${ids.join(" | ")} | J0 flight |`);
  console.log(`|---|---|---|---|${ids.map(() => "---").join("|")}|---|`);
  for (const r of v3.sort((a, b) => (b.score.kerrScore ?? 0) - (a.score.kerrScore ?? 0)))
    console.log(
      `| ${r.machineLabel || r.class?.label || "?"} | ${r.gpu.description || r.gpu.architecture} | ${r.depth} | ${r.score.kerrScore ?? "—"} | ${ids.map((id) => fmt(r, id)).join(" | ")} | ${r.journey?.play ? `${r.journey.play.fps} / ${r.journey.play.p95} ms` : "—"} |`,
    );
  if (rows.length)
    console.log(
      `\nolder reports (their scores are not this one's):\n| file | machine | GPU | schema | score |\n|---|---|---|---|---|\n${rows.join("\n")}`,
    );
  process.exit(0);
}

// ------------------------------------------------------------------------------------------------ a run

const depth = arg("depth", "standard") as BenchDepth;
if (!BENCH_DEPTHS.includes(depth)) throw new Error(`--depth ${BENCH_DEPTHS.join("|")}`);
const envs = arg("envs") ? arg("envs").split(",") : null;
const label = arg("label");
const out = arg("out", "docs/perf/kerr-bench");
// (full screen — kiosk — at the display's own size and scale, as the player has it, unless --headless; set before the e2e's library is
// loaded: it reads E2E_HEADED once, at its import — the first reference run, 17 Dec 2026, got the lab's window at 1440 × 900, 1:1)
process.env.E2E_HEADED = has("headless") ? "0" : "1";
const { App, stopServer } = await import("../tests/e2e/lib/app");

// (the machine's heat at the start and over the run, kept beside the report — docs/THERMAL.md: a Mac under Heavy pressure measured ±40 %)
const heat0 = thermalNow();
console.log(`machine: ${thermalLine(heat0)}`);
if (thermalWarning(heat0)) console.log(`  ⚠ ${thermalWarning(heat0)}`);
const app = await App.boot({ hash: "bench", tiles: true, telemetry: false, native: true });
const t0 = Date.now();
const said = new Map<string, string>();
try {
  await app.waitFor(`!!document.querySelector("[data-testid=kb-intro]")`, 120_000);
  await app.waitFor(`!!__bh.bench.classSeen()`, 30_000);
  console.log(`machine: ${JSON.stringify(await app.js("__bh.bench.classSeen()"))}`);
  if (envs) await app.js(`__bh.bench.limit(${JSON.stringify({ envs })})`);
  await app.click(`[data-testid=kb-depth-${depth}]`);
  if (label)
    await app.js(
      `(() => { const i = document.querySelector("[data-testid=kb-name]"); i.value = ${JSON.stringify(label)}; i.dispatchEvent(new Event("input")); })()`,
    );
  console.log(
    `depth ${depth}${envs ? ` (${envs.join(", ")})` : ""}, about ${await app.js<number>(`__bh.bench.estimate(${JSON.stringify(depth)}${envs ? `, ${envs.length}` : ""})`)} s`,
  );
  await app.click("[data-testid=kb-go]");
  await app.waitFor("__bh.bench.running", 15_000);
  // (--watch: the window, the canvas and the memory sampled along the run)
  const watch: Record<string, unknown>[] = [];
  const WATCH = `({ inner: [innerWidth, innerHeight], outer: [outerWidth, outerHeight], dpr: devicePixelRatio,
      canvas: (() => { const c = document.querySelector("canvas"); return c ? [c.width, c.height] : null; })(),
      pixelRatio: __bh.settings.pixelRatio, quality: __bh.settings.quality, gpuMs: +(__bh.renderer.lastGpuMs || 0).toFixed(1),
      env: __bh.env().id, vramMiB: Math.round(__bh.bench.vram()?.mib ?? 0), heapMiB: Math.round((performance.memory?.usedJSHeapSize ?? 0) / 2 ** 20) })`;
  // (the rail followed: each environment's state said once when it changes — pending, active, then its verdict)
  for (;;) {
    if (has("watch")) {
      const w = await app.js<Record<string, unknown>>(WATCH).catch(() => null);
      const active = [...said].find(([, s]) => s === "active")?.[0] ?? null;
      if (w) {
        const th = thermalNow(15);
        const row = { t: Math.round((Date.now() - t0) / 1000), active, ...w, pressure: th?.pressure ?? null, gpuMHz: th?.gpuMHz ?? null };
        if (active && watch.at(-1)?.active !== active) console.log(`  watch ${active}: ${JSON.stringify(w)}`);
        watch.push(row);
      }
    }
    const st = await app.js<{ done: boolean; rows: [string, string][]; band: string }>(
      `({ done: !!document.querySelector("[data-testid=kb-results]") || !__bh.bench.running,
          rows: [...document.querySelectorAll("[data-testid^=kb-env-]")].filter((r) => r.dataset.state).map((r) => [r.dataset.testid.slice(7), r.dataset.state]),
          band: document.querySelector("[data-testid=kb-run]")?.innerText.replace(/\\s+/g, " ").slice(0, 120) ?? "" })`,
    );
    for (const [id, s] of st.rows)
      if (said.get(id) !== s) {
        said.set(id, s);
        if (s !== "pending")
          console.log(`[${String(Math.round((Date.now() - t0) / 1000)).padStart(5)} s] ${id}: ${s}  ${s === "active" ? st.band : ""}`);
      }
    if (st.done) break;
    await Bun.sleep(2000);
  }
  await app.waitFor(`!!document.querySelector("[data-testid=kb-results]")`, 30_000);
  const r = await app.js<BenchReport | null>("__bh.bench.last()");
  if (!r) throw new Error("no report: the run ended without one");
  mkdirSync(out, { recursive: true });
  const name = reportFileName(r);
  writeFileSync(`${out}/${name}`, `${JSON.stringify(r, null, 1)}\n`);
  if (watch.length)
    writeFileSync(`${out}/${name.replace(/\.json$/, ".watch.jsonl")}`, `${watch.map((w) => JSON.stringify(w)).join("\n")}\n`);
  // (the host's name dropped: the file is committed — the machine is its class)
  const anon = <T>(x: T): T => {
    if (x && typeof x === "object") delete (x as { host?: string }).host;
    return x;
  };
  const heat = { before: anon(heat0), after: anon(thermalNow()), window: anon(thermalWindow(t0)) };
  writeFileSync(`${out}/${name.replace(/\.json$/, ".thermal.json")}`, `${JSON.stringify(heat, null, 1)}\n`);
  console.log(`machine at the end: ${thermalLine(heat.after)}`);
  await app.shot(`${out}/${name.replace(/\.json$/, ".png")}`);
  console.log(
    `\nKerr Score ${r.score.kerrScore ?? "— (no reference yet)"} · ${r.gpu.description || r.gpu.architecture} · ${r.durationS} s${r.cancelled ? " · CANCELLED" : ""}`,
  );
  for (const e of r.envs)
    console.log(
      `  ${e.id.padEnd(10)} ${e.status.padEnd(7)} ${e.verdict.padEnd(7)} ${e.play ? `${String(e.play.fps).padStart(6)} images/s  p95 ${String(e.play.p95).padStart(6)} ms  GPU ${String(e.play.gpuP50).padStart(5)} ms` : "".padEnd(45)}  kernels ${(e.waits.kernelsMs / 1000).toFixed(1)} s, data ${(e.waits.dataMs / 1000).toFixed(1)} s${e.missing.length ? `  — ${e.missing.join("; ")}` : ""}${e.error ? `  ⚠ ${e.error}` : ""}`,
    );
  if (r.journey?.play)
    console.log(
      `  J0 flight  ${r.journey.verdict}  ${r.journey.play.fps} images/s  p95 ${r.journey.play.p95} ms${r.journey.missing.length ? `  — ${r.journey.missing.join("; ")}` : ""}`,
    );
  console.log(`\n→ ${out}/${name}${r.class?.recognised ? `\n  as the lab's: bun scripts/bench.ts --lab ${out}/${name}` : ""}`);
} finally {
  app.close();
  stopServer();
}
process.exit(0);
