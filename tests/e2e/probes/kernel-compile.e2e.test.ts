import { afterAll, describe, test } from "bun:test";
import { type Dirent, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { App, E2E, stopServer } from "../lib/app";
import { J0_FIXED, J0_SCENE } from "../lib/j0-scene";

// (a measure — no assertion: its figures and pictures are read, not judged — audit QA-08, tests/e2e-honesty.test.ts)
// What a cold launch of each reference scene compiles, and how long until it is drawn (docs/PLAN-LEAN-TRACER-KERNELS.md,
// P0): a fresh Chrome per case — its own profile, so the browser's shader cache is empty (the system's Metal cache is not:
// macOS keeps it across profiles, a "cold" start here is warmer than a Windows player's first — unless KC_COLD=1, which
// empties Chrome's GPU-process Metal cache before each case: only on the lab's mini, nothing else of Chrome running) —, the
// scene set, then the
// time to its first traced frame and every tracer compile until the queue is empty (renderer.compileReport()). The same
// cases before and after each phase of the plan: remote-results/kernel-compile.json.
// KC_WARM=1: each case launched twice on one Chrome profile, the second measured as a returning player's launch.
// KC_ARGS="--flag …": Chrome's own flags for the run (--disable-gpu-sandbox: the driver's own shader cache on Windows).
// KC_CACHE_DUMP=1 (with KC_WARM): after each launch, the kept profile's shader caches listed (files, sizes and write times
// of the largest — set against the page's `origin` and each compile's end, they tell which pipeline wrote which blob), and
// on Windows the GPU process's command line read while it runs — which of Chrome's flags reach the process that compiles.
// Duration: ~3–6 min a case on kerr-mini (cold compiles); twice that with KC_WARM
// Done when: every case's compiles are in (or 10 min passed) and the report is written.

const CASES: Record<string, { boot: string; set: string; tiles?: boolean }> = {
  // (the F-35 low over Tarifa: the raster pipeline, the ground's tiles and scenery — the game as it is played)
  "earth-raster": {
    boot: "scene=game:artemis",
    tiles: true,
    set: `Object.assign(__bh.settings, { vessel: "f35", traffic: false, autosave: false, f35AutoProtect: true, f35Invulnerable: true });
      __bh.game.setDate("2026-07-10T10:00:00Z"); __bh.game.set("weather", "fair"); __bh.game.set("earthClouds", 0.1);
      __bh.settings.shipMount = "cockpit"; __bh.game.flyAt(36.08, -5.6, 700, 20, 240); __bh.settings.earthPipeline = "raster";`,
  },
  // (J0's scene — Toulon-Hyères, docs/J0-CONTRAT.md — as its e2e sets it: the way in to the reference scene, PLAN-J1 J1-6)
  j0: {
    boot: "scene=game:artemis",
    tiles: true,
    set: `Object.assign(__bh.settings, ${J0_FIXED}); __bh.game.setDate("${J0_SCENE.date}");
      __bh.settings.shipMount = "cockpit"; __bh.game.flyAt(${J0_SCENE.start.slice(0, 5).join(", ")});`,
  },
  "earth-trace": {
    boot: "scene=game:artemis",
    tiles: true,
    set: `Object.assign(__bh.settings, { vessel: "f35", traffic: false, autosave: false, f35AutoProtect: true, f35Invulnerable: true });
      __bh.game.setDate("2026-07-10T10:00:00Z"); __bh.game.set("weather", "fair"); __bh.game.set("earthClouds", 0.1);
      __bh.settings.shipMount = "cockpit"; __bh.game.flyAt(36.08, -5.6, 700, 20, 240); __bh.settings.earthPipeline = "trace";`,
  },
  moon: { boot: `scene=${encodeURIComponent("Moon: an afternoon on the plains")}`, set: "" },
  mars: { boot: `scene=${encodeURIComponent("Mars: the blue sunset")}`, set: "" },
  kerr: { boot: `scene=${encodeURIComponent("Kerr a=0.94, near edge-on")}`, set: "" },
  wormhole: { boot: `scene=${encodeURIComponent("Wormhole: strong lensing (W = 0.43 ρ)")}`, set: "" },
  gargantua: { boot: `scene=${encodeURIComponent("Interstellar: wormhole to Gargantua")}`, set: "" },
};
const cases = (process.env.CASES ?? "earth-raster,moon,kerr,wormhole").split(",");

/** The shader caches of a Chrome profile (Dawn's, Skia's, the GL one): every file under them and its size */
function cacheDump(profile: string) {
  const dirs: {
    dir: string;
    files: number;
    bytes: number;
    largest: { name: string; bytes: number; mtimeMs: number }[];
  }[] = [];
  const walk = (d: string, depth: number) => {
    let ents: Dirent[];
    try {
      ents = readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of ents) {
      if (!e.isDirectory()) continue;
      const p = join(d, e.name);
      if (/^(Dawn\w*Cache|GrShaderCache|ShaderCache|GraphiteDawnCache)$/.test(e.name)) {
        const files: { name: string; bytes: number; mtimeMs: number }[] = [];
        const all = (q: string) => {
          for (const f of readdirSync(q, { withFileTypes: true }))
            if (f.isDirectory()) all(join(q, f.name));
            else {
              const st = statSync(join(q, f.name));
              files.push({ name: join(q, f.name).slice(p.length + 1), bytes: st.size, mtimeMs: st.mtimeMs });
            }
        };
        all(p);
        files.sort((a, b) => b.bytes - a.bytes);
        dirs.push({
          dir: p.slice(profile.length + 1),
          files: files.length,
          bytes: files.reduce((s, f) => s + f.bytes, 0),
          largest: files.slice(0, 40),
        });
      } else if (depth < 3) walk(p, depth + 1);
    }
  };
  walk(profile, 0);
  return dirs;
}

/** Windows: the running GPU process's command line (the flags Chrome gave the process that compiles) */
function gpuProcessFlags(): string[] | null {
  if (process.platform !== "win32") return null;
  const ps = Bun.spawnSync([
    "powershell",
    "-NoProfile",
    "-Command",
    "Get-CimInstance Win32_Process -Filter \"name='chrome.exe'\" | Where-Object { $_.CommandLine -match 'type=gpu-process' } | ForEach-Object { $_.CommandLine }",
  ]);
  const line = ps.stdout.toString().trim();
  return line ? line.split(/\s+/).filter((a) => a.startsWith("--")) : null;
}

/** macOS's Metal shader cache of Chrome's GPU process (per user, kept across Chrome profiles), emptied: a truly cold start */
function emptyMetalCache() {
  const base = Bun.spawnSync(["getconf", "DARWIN_USER_CACHE_DIR"]).stdout.toString().trim();
  for (const app of ["com.google.Chrome.helper", "com.google.Chrome"])
    for (const sub of ["com.apple.metal", "com.apple.metalfe"]) {
      const dir = join(base, app, sub);
      try {
        for (const f of readdirSync(dir)) rmSync(join(dir, f), { recursive: true, force: true });
      } catch {
        /* (none yet) */
      }
    }
}

describe.skipIf(!E2E)("cold launches: what each scene compiles, and how long it waits", () => {
  const rows: unknown[] = [];
  afterAll(async () => {
    await Bun.write("remote-results/kernel-compile.json", `${JSON.stringify(rows, null, 1)}\n`);
    stopServer();
  });
  for (const id of cases)
    test(id, async () => {
      const c = CASES[id];
      if (!c) throw new Error(`no case ${id}: ${Object.keys(CASES).join(", ")}`);
      if (process.env.KC_COLD === "1") emptyMetalCache();
      // (KC_WARM=1: the case launched twice on one kept profile, the second a returning player's launch — Chrome's shader
      // cache lives in the profile, and each e2e Chrome otherwise gets a fresh one: without it a "warm" run only met the
      // system's Metal cache)
      const warm = process.env.KC_WARM === "1";
      const profile = warm ? join(tmpdir(), `kerr-kc-${id}`) : undefined;
      if (profile) rmSync(profile, { recursive: true, force: true });
      try {
        for (const launch of warm ? ["first", "again"] : ["first"]) {
          const app = await App.boot({
            width: 1600,
            height: 1000,
            hash: c.boot,
            tiles: c.tiles,
            profile,
            args: process.env.KC_ARGS?.split(" ").filter(Boolean),
          });
          try {
            // (the measure runs in the page — a DevTools call times out after 5 min —, polled)
            await app.js(`(() => { window.__kc = null; (async () => {
          const r = __bh.renderer, frame = () => new Promise((q) => requestAnimationFrame(q));
          ${c.set}
          r.prof.enabled = true; r.prof.every = 1; r.prof.reset();
          const t0 = performance.now(); let first = 0, raster = 0, ready = 0;
          while (performance.now() - t0 < 600000) {
            __bh.touch(); await frame();
            if (!first && (r.prof.table().find((p) => p.label === "trace")?.last ?? 0) > 0) first = performance.now();
            // (the raster's material drawing the ground; the scene's own kernel there — or given up)
            if (!raster && r.rasterLiteActive) raster = performance.now();
            if (!ready && r.variantReady) ready = performance.now();
            if (first && ready && r.compilesPending === 0 && performance.now() - first > 3000) break;
          }
          const s = (t) => (t ? (t - t0) / 1000 : -1);
          window.__kc = { origin: performance.timeOrigin, t0, firstTraceS: s(first), firstRasterS: s(raster), variantReadyS: s(ready), settledS: (performance.now() - t0) / 1000, report: r.compileReport() };
        })(); return 1; })()`);
            let r: {
              firstRasterS: number;
              variantReadyS: number;
              firstTraceS: number;
              settledS: number;
              report: { count: number; cold: number; seconds: number; compiles: unknown[] };
            } | null = null;
            while (!r) {
              await Bun.sleep(3000);
              r = await app.js(`window.__kc`);
            }
            console.log(
              `  ${id}${warm ? ` (${launch} launch)` : ""}: first trace ${r.firstTraceS.toFixed(1)} s, raster ${r.firstRasterS.toFixed(1)} s, the scene's kernel ${r.variantReadyS.toFixed(1)} s, settled ${r.settledS.toFixed(1)} s, ${r.report.count} compiles (${r.report.cold} cold), ${r.report.seconds.toFixed(0)} s of compile`,
            );
            for (const x of r.report.compiles as { pipeline: string; key: number; seconds: number; ok: boolean }[])
              console.log(
                `    ${x.pipeline.padEnd(26)} key ${String(x.key).padStart(10)}  ${x.seconds.toFixed(1).padStart(6)} s${x.ok ? "" : "  FAILED"}`,
              );
            rows.push({ case: id, launch, ...r });
            const flags = process.env.KC_CACHE_DUMP === "1" ? gpuProcessFlags() : null;
            if (flags) {
              console.log(`    the GPU process's flags: ${flags.join(" ")}`);
              rows.push({ case: id, launch, gpuProcessFlags: flags });
            }
          } finally {
            // (a kept profile: Chrome let quit, its shader cache written — Windows' taskkill otherwise loses it)
            if (profile) await app.quit();
            else app.close();
          }
          if (profile && process.env.KC_CACHE_DUMP === "1") {
            await Bun.sleep(2000);
            const dump = cacheDump(profile);
            for (const d of dump) {
              console.log(`    cache ${d.dir}: ${d.files} files, ${(d.bytes / 1024).toFixed(0)} KB`);
              for (const f of d.largest) console.log(`      ${f.name.padEnd(22)} ${(f.bytes / 1024).toFixed(0).padStart(7)} KB`);
            }
            rows.push({ case: id, launch, cache: dump });
          }
        }
      } finally {
        // (Windows lets go of an ended Chrome's files a moment later)
        if (profile)
          try {
            rmSync(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
          } catch (e) {
            console.error(`  the profile ${profile} not removed — ${(e as Error).message}`);
          }
      }
    }, 1_800_000);
});
