import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./../lib/app";

// The cadence of a hot machine, on the machine (src/quality/cadence.ts; tests/cadence.test.ts proves the rule): the airport of Nice from
// the F-35 at 1 km, Game quality, drawn minutes on end — long enough for the chip to heat —, once with the player's own 60 (the rule
// off: the witness, where the cut is to be seen), once with « Auto » (the rule). Every 10 s: the images finished a second, their GPU
// time, the spacing of the images in display refreshes, the cadence's state, what the image was drawn at, the chip's clock, load and
// heat (scripts/thermal.ts).
// Output: remote-results/cadence-heat/<leg>.json, a picture per cadence seen.
// Duration: ~35 min on the M1 Max (a machine without a cap of 60 of its class: nothing to see, the test says so and stops)
// Done when: both legs have run their minutes, each image eased a steady 30.
// LEGS=60:14,auto:16 (the cap: the minutes), COOL=300 [s at one image a second before each].
const OUT = process.env.CH_OUT ?? "remote-results/cadence-heat";
const LEGS = (process.env.LEGS ?? "60:14,auto:16").split(",").map((x) => x.split(":") as [string, string]);
const COOL = Number(process.env.COOL ?? 300);

interface Slice {
  s: number;
  fps: number;
  gpuMs: number;
  /** the images' spacing: the share at the commonest number of refreshes, and that number */
  steady: number;
  refreshes: number;
  eased: boolean;
  slowness: number | null;
  holdS: number;
  drawn: string;
  gpuMHz: number | null;
  busyPct: number | null;
  gpuC: number | null;
  gpuW: number | null;
}

async function chip() {
  try {
    const p = Bun.spawn(["bun", "scripts/thermal.ts", "--json"], { stdout: "pipe", stderr: "ignore" });
    return JSON.parse(await new Response(p.stdout).text()) as { gpuMHz?: number; gpuBusyPct?: number; gpuTempC?: number; gpuW?: number };
  } catch {
    return {};
  }
}

describe.skipIf(!E2E)("a hot machine's cadence at the airport of Nice", () => {
  let app: App;
  afterAll(() => {
    app?.close();
    stopServer();
  });
  test(
    "the player's 60 against « Auto », minutes on end",
    async () => {
      mkdirSync(OUT, { recursive: true });
      app = await App.boot({ hash: "scene=game:artemis", width: 1600, height: 1000, tiles: true });
      await app.js(
        `(() => { Object.assign(__bh.settings, { vessel: "f35", traffic: false, autosave: false, f35AutoProtect: true, f35Invulnerable: true }); return 1; })()`,
      );
      await app.waitFor(`__bh.fleet.active === "f35"`, 300_000);
      await app.js(
        `(() => { const tick = () => { __bh.touch(); requestAnimationFrame(tick); }; requestAnimationFrame(tick); __bh.game.setDate("2026-06-21T11:00:00Z");
          __bh.game.quality("game"); Object.assign(__bh.settings, { animate: true, earthPipeline: "raster", earthSurface: "satellite", fpsCap: 0 });
          __bh.game.flyAt(43.64, 7.17, 1000, 45, 200); __bh.settings.shipMount = "cockpit"; __bh.freeze(true); __bh.refresh(); __bh.camera.viewReset(); return 1; })()`,
      );
      await app.waitFor("__bh.renderer.variantReady && __bh.renderer.compilesPending === 0", 600_000);
      await app.waitOptional("__bh.renderer.earthTiles.pending === 0", 60_000);
      const m = await app.js<{ id: string | null; cap: number }>(
        "(() => { const c = __bh.machine().class; return { id: c?.id ?? null, cap: c?.fpsCap ?? 0 }; })()",
      );
      console.log(`machine ${m.id}, its cap ${m.cap}`);
      if (m.cap !== 60) return;
      for (const [leg, minutes] of LEGS) {
        await app.js("(() => { __bh.settings.fpsCap = 1; return 1; })()");
        await Bun.sleep(COOL * 1000);
        await app.js(`(() => { __bh.settings.fpsCap = ${leg === "auto" ? 0 : Number(leg)}; return 1; })()`);
        const rows: Slice[] = [];
        const seen = new Set<string>();
        const t0 = performance.now();
        while (performance.now() - t0 < Number(minutes) * 60_000) {
          const r = await app.js<Omit<Slice, "s" | "gpuMHz" | "busyPct" | "gpuC" | "gpuW">>(`(async () => {
            const R = __bh.renderer, rf = R.refreshMs || 16.7, at = [], g = []; let last = R.completedFrames; const t0 = performance.now();
            await new Promise((done) => { const f = (t) => { if (R.completedFrames !== last) { last = R.completedFrames; at.push(t); g.push(R.lastGpuMs); }
              if (performance.now() - t0 < 9000) requestAnimationFrame(f); else done(1); }; requestAnimationFrame(f); });
            const h = {}; for (let i = 1; i < at.length; i++) { const k = Math.round((at[i] - at[i - 1]) / rf); h[k] = (h[k] ?? 0) + 1; }
            const top = Object.entries(h).sort((a, b) => b[1] - a[1])[0] ?? ["0", 0]; g.sort((a, b) => a - b); const c = __bh.machine().cadence;
            return { fps: +((at.length * 1000) / 9000).toFixed(1), gpuMs: +(g[g.length >> 1] ?? 0).toFixed(1), steady: +(top[1] / Math.max(at.length - 1, 1)).toFixed(3),
              refreshes: Number(top[0]), eased: c.eased, slowness: c.slowness, holdS: c.holdS,
              drawn: R.live.width + "x" + R.live.height + " 1/" + R.rasterRateNow + " block " + R.realtimeBlockNow }; })()`);
          const c = await chip();
          const row: Slice = {
            s: Math.round((performance.now() - t0) / 1000),
            ...r,
            gpuMHz: c.gpuMHz ?? null,
            busyPct: c.gpuBusyPct ?? null,
            gpuC: c.gpuTempC ?? null,
            gpuW: c.gpuW ?? null,
          };
          rows.push(row);
          console.log(`  ${leg} ${JSON.stringify(row)}`);
          const kind = row.eased ? "eased" : "full";
          if (!seen.has(kind) && row.s > 20) {
            seen.add(kind);
            await app.shot(`${OUT}/${leg}-${kind}.png`);
          }
          await Bun.write(`${OUT}/${leg}.json`, JSON.stringify(rows, null, 1));
        }
        const cut = rows.filter((r) => r.gpuMs > 40).length * 10;
        const mid = [...rows.map((r) => r.fps)].sort((a, b) => a - b);
        console.log(`${leg}: ${rows.length} slices, images/s median ${mid[mid.length >> 1]}, least ${mid[0]}, ${cut} s in the cut`);
        if (leg !== "auto") expect(rows.some((r) => r.eased)).toBe(false);
        else {
          // (a slice wholly eased, the slices before and after it too: the change itself left out)
          const whole = rows.filter((r, i) => r.eased && rows[i - 1]?.eased && rows[i + 1]?.eased);
          // (30 within a twentieth: slices of 28.8 to 30.1 over 18 minutes on the M1 Max, 24 Dec 2026)
          for (const r of whole) expect(r.fps).toBeGreaterThan(28.5);
          for (const r of whole) expect(r.fps).toBeLessThan(31.5);
          expect(cut).toBe(0);
        }
      }
    },
    4 * 3600_000,
  );
});
