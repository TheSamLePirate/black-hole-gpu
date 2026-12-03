import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { gpuTimes, passesJs, showView } from "./lib/bridge-views";

// The Luxembourg viaducts drawn from the ACT's survey (3 Dec 2026 — Sam: « enrichis les modèles des ponts importants de Luxembourg »):
// the Pont Adolphe, the Passerelle and the Pont Rouge from the ACT's LOD3 meshes (notable-mesh.ts, scripts/build-lux-bridges.ts) beside
// their former parametric parts (renderer.surveyedBridgesOn false — the A/B's lever), the same view, the same scene, the raster
// pipeline, the national pack served by this machine's server (LUX_DATA_DIR).
// Steps, for each bridge: 1. the view placed (lib/bridge-views.ts showView), the parametric bridge in the scene · 2. its shot
// « avant » · 3. the surveyed meshes on, the scene made again with them · 4. its shot « après » · 5. asserted: before, the bridge
// built and no surveyed one; after, the bridge surveyed with its pieces and triangles kept, nationalAt lux, no page error.
// Duration: ~4 min headless on M1 Max (the Earth data on disk).
// Done when: the three bridges are shot before and after from the same views, their counts logged.

const OUT = process.env.E2E_SHOTS ?? "remote-results/luxembourg-ponts";
/** (the cost's measure) rounds of the lever alternated after the shots — 0: none (the default, the shots alone) */
const AB_ROUNDS = Number(process.env.PONTS_AB ?? 0);

const VIEWS = [
  {
    key: "adolphe-petrusse",
    label: "Pont Adolphe depuis le parc de la Pétrusse",
    // (photograph C's place — luxembourg-adolphe-refs —, looking at the main arch's crown)
    at: [49.608697, 6.125542] as [number, number],
    aglM: 1.6,
    look: [49.60846, 6.12692] as [number, number],
    lookAltM: 330,
    fov: 50,
  },
  {
    key: "adolphe-aerien",
    label: "Pont Adolphe vu de l'ouest-sud-ouest, à 60 m",
    at: [49.60716, 6.12329] as [number, number],
    aglM: 60,
    look: [49.60846, 6.12692] as [number, number],
    lookAltM: 320,
    fov: 45,
  },
  {
    key: "passerelle-ouest",
    label: "Passerelle (viaduc de la Pétrusse) vue de l'ouest",
    at: [49.60587, 6.13015] as [number, number],
    aglM: 40,
    look: [49.60587, 6.13362] as [number, number],
    lookAltM: 315,
    fov: 45,
  },
  {
    key: "pont-rouge-sud",
    label: "Pont Rouge (Grande-Duchesse Charlotte) vu du sud, au-dessus du Pfaffenthal",
    // (120 m over the ground: at 60 m — the first run, 3 Dec 2026 — the eastern strut stood behind the trees of its slope)
    at: [49.6147, 6.13286] as [number, number],
    aglM: 120,
    look: [49.61777, 6.13176] as [number, number],
    lookAltM: 300,
    fov: 45,
  },
  {
    key: "grund-muenster",
    label: "Grund : le pont de la rue Münster sur l'Alzette (LU-V V2, deck généré)",
    // (the survey's other structures — bridge-survey-lux.ts —: a small stone bridge, its deck the survey's, 30 m from the abbey)
    at: [49.608, 6.1345] as [number, number],
    aglM: 25,
    look: [49.60867, 6.13575] as [number, number],
    lookAltM: 246,
    fov: 50,
  },
  {
    key: "schieren-b7",
    label: "Schieren : le viaduc de la B7 au-dessus du Kiselbach (LU-V V2, axe courbe)",
    at: [49.834, 6.096] as [number, number],
    aglM: 80,
    look: [49.8312, 6.1015] as [number, number],
    lookAltM: 234,
    fov: 45,
  },
];

describe.skipIf(!E2E)("the Luxembourg viaducts from the ACT's survey", () => {
  let app: App;
  const exceptions: string[] = [];

  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1600, height: 1000, hash: `scene=${encodeURIComponent("Earth: the Blue Marble")}`, tiles: true });
    app.cdp.on("Runtime.exceptionThrown", (p, sid) => {
      if (!sid) exceptions.push(JSON.stringify(p).slice(0, 240));
    });
    await app.js(`(() => { Object.assign(__bh.settings, { earthPipeline: "raster", traffic: false }); return 1; })()`);
    app.steps(VIEWS.map((v) => v.label));
  }, 120_000);

  afterAll(() => {
    app?.close();
    stopServer();
  });

  const counts = () =>
    app.js<{ notable: number; surveyed: number; pieces: number; triangles: number; error: string | null; nat: string | null }>(`(() => {
      const s = __bh.renderer.earthScenery.stats();
      return { notable: s.notableBridges, surveyed: s.surveyedBridges, pieces: s.surveyedPieces, triangles: s.surveyedTriangles,
        error: s.surveyError ?? null, nat: __bh.renderer.earthTiles.nationalAt };
    })()`);
  /** the scene made again for the lever's side, about the place, ready, then everything in (60 s at most each) */
  const sideIn = async (on: boolean) => {
    await app.js(`(() => { __bh.renderer.surveyedBridgesOn = ${on}; __bh.touch(); return 1; })()`);
    const holds = on ? "(sc.surveyedBridges ?? 0) >= 1" : "(sc.notableBridges ?? 0) >= 1 && (sc.surveyedBridges ?? 0) === 0";
    const ok = await app.js<boolean>(`(async () => {
      const frame = () => new Promise((q) => requestAnimationFrame(q)), t0 = performance.now();
      while (performance.now() - t0 < 60000) {
        const sc = __bh.renderer.earthScenery.stats();
        if (sc.status === "ready" && !sc.quick && ${holds}) return true;
        __bh.touch(); await frame();
      }
      return false;
    })()`);
    await app.settled(60_000);
    return ok;
  };

  for (const v of VIEWS) {
    test(
      v.label,
      async () => {
        await app.scenario(`Luxembourg · ponts relevés par l'ACT · ${v.label}`);
        await app.step(v.label);
        await app.js(`(() => { __bh.renderer.surveyedBridgesOn = false; return 1; })()`);
        const view = await showView(app, {
          key: v.key,
          at: v.at,
          aglM: v.aglM,
          look: v.look,
          lookAltM: v.lookAltM,
          fov: v.fov,
          holds: "(sc.notableBridges ?? 0) >= 1 && (sc.surveyedBridges ?? 0) === 0",
          dataMs: 60_000,
        });
        const beforeIn = await sideIn(false);
        const before = await counts();
        const gpuBefore = await gpuTimes(app);
        await app.shot(`${OUT}/${v.key}-avant.png`);
        await app.progress(`${v.key}: avant — ${before.notable} pont(s) du catalogue, ${before.surveyed} relevé ; maillages ACT allumés`);
        const afterIn = await sideIn(true);
        const after = await counts();
        const gpuAfter = await gpuTimes(app);
        await app.shot(`${OUT}/${v.key}-apres.png`);
        console.log(
          `  ${v.key}:`,
          JSON.stringify({
            view: { ready: view.ready, dataOk: view.dataOk, alt: view.altM, ground: view.groundM },
            beforeIn,
            before,
            gpuBefore,
            afterIn,
            after,
            gpuAfter,
          }),
        );
        await app.stepDone(
          `${after.surveyed} pont(s) relevé(s) · ${after.pieces} pièces · ${after.triangles} triangles · GPU p50 ${gpuBefore.p50} → ${gpuAfter.p50} ms`,
        );
        // 6. (PONTS_AB=n, the cost's measure) n rounds alternating the lever — off/on, then on/off — each side's scene made again,
        // its GPU time over 90 frames and its passes' medians over 60 profiled ones; the off rounds against each other are the A/A
        for (let r = 0; r < AB_ROUNDS; r++) {
          for (const on of r % 2 ? [true, false] : [false, true]) {
            const inSide = await sideIn(on);
            const gpu = await gpuTimes(app);
            const prof = await app.js<{ frames: number; sum: number; passes: Record<string, number> }>(passesJs(60));
            const s = await counts();
            console.log(
              `  AB ${JSON.stringify({ key: v.key, round: r, on, inSide, surveyed: s.surveyed, gpu, sum: prof.sum, passes: prof.passes })}`,
            );
            await app.progress(`${v.key}: mesure ${r + 1}/${AB_ROUNDS} ${on ? "relevés" : "catalogue"} — GPU p50 ${gpu.p50} ms`);
          }
        }
        expect(beforeIn).toBe(true);
        expect(before.surveyed).toBe(0);
        expect(before.notable).toBeGreaterThanOrEqual(1);
        expect(afterIn).toBe(true);
        expect(after.surveyed).toBeGreaterThanOrEqual(1);
        expect(after.triangles).toBeGreaterThan(5000);
        expect(after.nat).toBe("lux");
        expect(exceptions).toEqual([]);
      },
      400_000 + AB_ROUNDS * 2 * 120_000,
    );
  }
});
