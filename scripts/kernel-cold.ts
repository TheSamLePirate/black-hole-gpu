// The tracer's kernels compiled cold in the installed Chrome, one after another, on this machine's own driver (Metal here,
// D3D12 on a Windows PC): what scripts/d3d12-compile-proxy.ts estimates with DXC alone, measured to the pipeline — the
// browser's Tint, the system's compiler and the driver's own step. Each compile is made cold: a literal drawn at random is
// set in its entry (a test never true), so neither the browser's cache nor the system's (macOS keeps Metal's across
// profiles) knows it. No scene, no page of the game: a few seconds a kernel, nothing else moving.
//
//   bun scripts/kernel-cold.ts earth-raster                      every pipeline of the profile, one round
//   bun scripts/kernel-cold.ts earth-raster --entries main,env --rounds 3
//   bun scripts/kernel-cold.ts earth-raster --src before=/tmp/old.wgsl,after=src/shaders/trace.wgsl --rounds 3   an A/B,
//                                                                the sources alternated (each a whole trace.wgsl)
//   bun scripts/kernel-cold.ts earth-raster --warm               each compiled again as it was: the caches' own time
//   … --json out.json
//
// Witnesses (CLAUDE.md, method rule 3): negative — the same source under two names (--src a=x,b=x): the medians within the
// rounds' spread; positive — --warm: the second compile of the same text a fraction of the first.
import forestWGSL from "../src/shaders/forest.wgsl" with { type: "text" };
import { type TracerEntry, tracerEntryPoint } from "../src/system/tracer-kernels";
import { FULL_TRACER_LIMITS, composeTracer } from "../src/system/tracer-source";
import { withGpuPage } from "./lib/headless-gpu";
import { PROFILES, profileConstants, tracerSource } from "./lib/kernel-profiles";
import { specialiseWgsl } from "./lib/wgsl-inline";

const args = process.argv.slice(2);
const opt = (name: string) => {
  const i = args.indexOf(name);
  if (i < 0) return undefined;
  const v = args[i + 1];
  args.splice(i, 2);
  return v;
};
const flag = (name: string) => {
  const i = args.indexOf(name);
  if (i >= 0) args.splice(i, 1);
  return i >= 0;
};
const only = opt("--entries")?.split(",");
const rounds = Number(opt("--rounds") ?? 1);
const srcArg = opt("--src");
const jsonOut = opt("--json");
const warm = flag("--warm");
const profiles = (args[0] ?? "earth-raster").split(",").map((id) => {
  const p = PROFILES.find((x) => x.id === id);
  if (!p) throw new Error(`no profile ${id}: ${PROFILES.map((x) => x.id).join(", ")}`);
  return p;
});
const sources: { name: string; text: string }[] = srcArg
  ? await Promise.all(
      srcArg.split(",").map(async (s) => {
        const [name, path] = s.split("=") as [string, string];
        return { name, text: composeTracer(await Bun.file(path).text(), forestWGSL, FULL_TRACER_LIMITS) };
      }),
    )
  : [{ name: "tree", text: tracerSource() }];

/** the entry's body opened with a test on a random literal: a text no cache has seen, the same code */
export function nudged(code: string, entry: string, r: number): string {
  const at = code.search(new RegExp(`fn\\s+${entry}\\s*\\(`));
  if (at < 0) throw new Error(`kernel-cold: no entry ${entry}`);
  // (the parameters hold no brace: the body's is the first after them)
  const open = code.indexOf("{", at);
  return `${code.slice(0, open + 1)} if (P.res.x == ${(-1 - r).toFixed(7)}) { return; } ${code.slice(open + 1)}`;
}

interface Row {
  profile: string;
  entry: string;
  source: string;
  round: number;
  s: number;
  warmS?: number;
  kb: number;
}
const rows: Row[] = [];
await withGpuPage(async (evaluate) => {
  const adapter = await evaluate<string>(`(async () => {
    const a = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
    if (!a) return "";
    const L = {};
    for (const k of ["maxSampledTexturesPerShaderStage", "maxStorageBuffersPerShaderStage", "maxStorageTexturesPerShaderStage",
      "maxStorageBufferBindingSize", "maxBufferSize", "maxBindingsPerBindGroup", "maxSamplersPerShaderStage"]) L[k] = a.limits[k];
    window.dev = await a.requestDevice({ requiredLimits: L, requiredFeatures: [...a.features].filter((f) => /float32|bgra8|bc$|compression/.test(f)) });
    return a.info?.description || a.info?.architecture || a.info?.vendor || "an adapter";
  })()`);
  if (!adapter) throw new Error("no WebGPU adapter");
  console.log(`adapter: ${adapter}`);
  for (const p of profiles)
    for (const entry of p.entries.filter((e) => !only || only.includes(e)))
      for (let round = 0; round < rounds; round++)
        for (const src of round % 2 ? [...sources].reverse() : sources) {
          const constants = profileConstants(p, entry as TracerEntry);
          const ep = tracerEntryPoint(entry as TracerEntry);
          let code: string;
          try {
            code = nudged(specialiseWgsl(src.text, constants, ep), ep, Math.random() * 1000);
          } catch {
            continue; // (an entry this source does not have)
          }
          const known = Object.fromEntries(Object.entries(constants).filter(([k]) => new RegExp(`override\\s+${k}\\b`).test(code)));
          const r = await evaluate<{ s: number; w: number; err: string }>(`(async () => {
            const code = ${JSON.stringify(code)};
            const one = async () => {
              const t0 = performance.now();
              dev.pushErrorScope("validation");
              let err = "";
              try {
                const module = dev.createShaderModule({ code });
                await dev.createComputePipelineAsync({ layout: "auto", compute: { module, entryPoint: ${JSON.stringify(ep)}, constants: ${JSON.stringify(known)} } });
              } catch (e) { err = String(e?.message ?? e); }
              err ||= (await dev.popErrorScope())?.message ?? "";
              return { s: (performance.now() - t0) / 1000, err };
            };
            const a = await one();
            const b = ${warm ? "await one()" : "null"};
            return { s: a.s, w: b ? b.s : -1, err: a.err.slice(0, 600) };
          })()`);
          if (r.err) console.log(`  ${p.id} ${entry} ${src.name}: ${r.err}`);
          else {
            rows.push({ profile: p.id, entry, source: src.name, round, s: r.s, ...(warm ? { warmS: r.w } : {}), kb: code.length / 1024 });
            console.log(
              `  ${p.id} ${entry.padEnd(16)} ${src.name.padEnd(8)} #${round}  ${r.s.toFixed(2)} s${warm ? `  again ${r.w.toFixed(2)} s` : ""}  (${(code.length / 1024).toFixed(0)} KB)`,
            );
          }
        }
});
const med = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] ?? 0;
console.log("\nmedian [s]");
for (const p of profiles) {
  const total: Record<string, number> = {};
  for (const entry of p.entries.filter((e) => !only || only.includes(e))) {
    const cells = sources.map((src) => {
      const x = rows.filter((r) => r.profile === p.id && r.entry === entry && r.source === src.name).map((r) => r.s);
      total[src.name] = (total[src.name] ?? 0) + med(x);
      return `${src.name} ${x.length ? med(x).toFixed(2) : "—"}`;
    });
    console.log(`  ${p.id} ${entry.padEnd(16)} ${cells.join("   ")}`);
  }
  console.log(`  ${p.id} ${"total".padEnd(16)} ${sources.map((s) => `${s.name} ${total[s.name]!.toFixed(2)}`).join("   ")}`);
}
if (jsonOut) await Bun.write(jsonOut, `${JSON.stringify({ at: new Date().toISOString(), rows }, null, 1)}\n`);
