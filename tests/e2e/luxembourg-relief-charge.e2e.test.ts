import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// (PLAN-LUXEMBOURG-AAA LU-V V7, 3 Dec 2026 — Sam: « la vitesse de chargement du relief ») Where the relief's time goes when a
// player arrives on the ground in Luxembourg: 174 tiles pending at photograph D's shot, 25 still after 60 s at the Grund's B. A
// measure, nothing changed: the camera put at once on a photograph's stand (the Grund's B on the Corniche, the Pétrusse park's D under
// the Pont Adolphe), then each second for `RELIEF_S` (else 75) s: the relief tiles pending (`earthTiles.pending`) and what each
// waits for (`pendingWhy`: « load … in flight », « queued », « in memory, not placed », « refine » its national heights, « page » its
// publication), their levels, the finest level drawn, the orthophotos pending, and the page's own requests by host (Resource
// Timing: count, bytes, mean and longest time — the workers' own requests not seen). Steps: 1. the Grund's B · 2. the Pont Adolphe's
// D. Done when both timelines are logged (`RELIEF {…}` lines, `remote-results/luxembourg-relief/<key>.json`); asserted: no page
// exception, the national pack in (`nationalAt` lux). Duration: ~3 min headless on M1 Max.

const OUT = process.env.E2E_SHOTS ?? "remote-results/luxembourg-relief";
const SECONDS = Number(process.env.RELIEF_S ?? 75);

const STANDS = [
  {
    key: "b-grund",
    label: "Le Grund depuis la Corniche (photo B)",
    at: [49.61009, 6.134728] as [number, number],
    heading: 72.85,
    pitch: -14,
    fov: 47,
  },
  {
    key: "d-adolphe",
    label: "Le pont Adolphe depuis le parc de la Pétrusse (photo D)",
    at: [49.608789, 6.125589] as [number, number],
    heading: 115.18,
    pitch: 13,
    fov: 70,
  },
];

describe.skipIf(!E2E)("the relief's loading on the ground in Luxembourg (a measure)", () => {
  let app: App;
  const exceptions: string[] = [];

  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1600, height: 1000, hash: `scene=${encodeURIComponent("Earth: the Blue Marble")}`, tiles: true });
    app.cdp.on("Runtime.exceptionThrown", (p, sid) => {
      if (!sid) exceptions.push(JSON.stringify(p).slice(0, 240));
    });
    await app.js(`(() => {
      Object.assign(__bh.settings, { earthPipeline: "raster", traffic: false });
      performance.setResourceTimingBufferSize(200000);
      return 1;
    })()`);
    app.steps(STANDS.map((s) => s.label));
  }, 120_000);

  afterAll(() => {
    app?.close();
    stopServer();
  });

  for (const s of STANDS) {
    test(
      s.label,
      async () => {
        await app.scenario(`Luxembourg · chargement du relief · ${s.label}`);
        await app.step(s.label);
        // 1. the scene about the stand, the camera put there at once (the ground under it read once the coarse relief is in)
        await app.js(`(() => {
          __bh.freeze(true);
          __bh.presets["relief ${s.key}"] = {
            ...__bh.presets["Earth: the Blue Marble"],
            animate: false, ship: false, time: __bh.sim.time,
            earthScenery: "high", earthSurface: "satellite", earthTerrain: true, earthClouds: 0,
            dof: false, motionBlur: 0, traffic: false, weather: "fair",
            pose: { body: "earth", at: ${JSON.stringify(s.at)}, altKm: 0.05, heading: ${s.heading}, pitch: ${s.pitch} },
          };
          __bh.preset("relief ${s.key}");
          document.body.classList.add("hide-ui");
          performance.clearResourceTimings();
          __bh.refresh();
          return 1;
        })()`);
        const t0 = Date.now();
        const rows: Record<string, unknown>[] = [];
        let placed = false;
        for (let i = 1; i <= SECONDS; i++) {
          await Bun.sleep(Math.max(0, t0 + i * 1000 - Date.now()));
          const row = await app.js<Record<string, unknown>>(`(() => {
            const et = __bh.renderer.earthTiles, why = et.pendingWhy(100000);
            const cat = { inflight: 0, queued: 0, inMemory: 0, failed: 0, refine: 0, page: 0, state: 0 }, z = {};
            for (const w of why) {
              if (w.startsWith("load ")) {
                const lv = w.slice(5).split("/")[0]; z[lv] = (z[lv] ?? 0) + 1;
                if (w.includes("in flight")) cat.inflight++; else if (w.includes("in memory")) cat.inMemory++;
                else if (w.includes("failed")) cat.failed++; else cat.queued++;
              } else if (w.startsWith("refine")) cat.refine++; else if (w.startsWith("page")) cat.page++; else if (w.startsWith("state")) cat.state++;
            }
            const hosts = {};
            for (const e of performance.getEntriesByType("resource")) {
              let h; try { h = new URL(e.name).host; } catch { continue; }
              const o = (hosts[h] ??= { n: 0, kB: 0, ms: 0, max: 0 });
              o.n++; o.kB += (e.transferSize || e.encodedBodySize || 0) / 1024; o.ms += e.duration; o.max = Math.max(o.max, e.duration);
            }
            for (const o of Object.values(hosts)) { o.kB = Math.round(o.kB); o.ms = Math.round(o.ms / Math.max(1, o.n)); o.max = Math.round(o.max); }
            return { pending: et.pending, finest: et.finest, ortho: et.orthoPending, orthoFinest: et.orthoFinest, nat: et.nationalAt,
              cat, z, hosts, first: why.slice(0, 3) };
          })()`);
          row.t = i;
          rows.push(row);
          // (the eye on its stand at 1.6 m once the ground under it is read — once, after 3 s)
          if (!placed && i >= 3) {
            placed = true;
            await app.js(`(() => {
              const g = __bh.sys.groundAt(${s.at[0]}, ${s.at[1]});
              __bh.viewAt(${s.at[0]}, ${s.at[1]}, { altM: g + 1.6, heading: ${s.heading}, pitch: ${s.pitch}, fov: ${s.fov} });
              __bh.touch();
              return 1;
            })()`);
          }
          if (i % 5 === 0)
            await app.progress(
              `${s.key}: ${i}/${SECONDS} s — relief ${row.pending} en attente (finest z${row.finest}), ortho ${row.ortho} · ${JSON.stringify(row.cat)}`,
            );
          if (i % 15 === 0) await app.shot(`${OUT}/${s.key}-${String(i).padStart(3, "0")}s.png`);
        }
        writeFileSync(`${OUT}/${s.key}.json`, JSON.stringify(rows));
        for (const r of rows) console.log(`  RELIEF ${JSON.stringify({ key: s.key, ...r })}`);
        const last = rows.at(-1)!;
        await app.stepDone(`${s.key}: ${last.pending} tuile(s) de relief en attente après ${SECONDS} s (finest z${last.finest})`);
        expect(last.nat).toBe("lux");
        expect(exceptions).toEqual([]);
      },
      SECONDS * 1000 + 120_000,
    );
  }
});
