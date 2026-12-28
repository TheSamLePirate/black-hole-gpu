import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { App, E2E, stopServer } from "../../tests/e2e/lib/app";
import { Director, type PathKey } from "../../tests/e2e/lib/director";
import { promoDir, promoLabel, promoRender, promoTimeout } from "../../tests/e2e/lib/promo-settings";
/** The film's limit, its canvas's pixels counted (a final at ratio 2: 4×). */
const LIMIT = promoTimeout(7_200_000);

// tool-media · PROMO_DETAIL selects a comma-separated sequence of shots. Heights above sea level, in metres.
// Local east/north offsets only. Director converts each key to ellipsoidal height with the geoid.
// Duration: ~6 min (median of 3 runs that passed, Oct.–Dec. 2026).
type Key = [east: number, north: number, h: number, aim: number, fov: number, dx?: number, dy?: number];
function shot(name: string, lat: number, lon: number, utc: string, clouds: number, ...path: Key[]) {
  const at = (x: number, y: number, h: number) => ({ lat: lat + y / 111132, lon: lon + x / (111320 * Math.cos((lat * Math.PI) / 180)), h });
  const keys: PathKey[] = path.map(([x, y, h, a, fov, dx = 0, dy = 0], i) => ({
    u: i / (path.length - 1),
    at: at(x, y, h),
    look: at(dx, dy, a),
    fov,
  }));
  return { name, utc, clouds, keys, lat, lon };
}
const shots = [
  // The river leads to the lattice. Lift through the second level and let the city take the frame.
  shot(
    "paris",
    48.858256,
    2.2945,
    "2026-09-10T14:48:00Z",
    0.46,
    [-659, 313, 94, 144, 37, 97, 119],
    [-599, 314, 102, 155, 37, 62, 81],
    [-466, 293, 151, 179, 39, -6, -12],
    [-339, 246, 211, 198, 41, -50, -65],
  ),
  shot(
    "acier",
    48.858256,
    2.2945,
    "2026-09-10T15:40:00Z",
    0.33,
    [-138, -48, 107, 117, 43, 12, -27],
    [-112, -85, 143, 145, 44, 5, -11],
    [-73, -115, 181, 173, 45, -15, 6],
    [-23, -136, 217, 192, 46, -46, 24],
  ),
  // Cross the quay at jib height, then pull out over the harbour.
  shot(
    "hirtshals",
    57.7167204,
    10.5882089,
    "2026-06-18T12:15:00Z",
    0.44,
    [41, -38, 37, 34, 41, 9, 7],
    [28, -57, 41, 30, 40, 1, 7],
    [6, -77, 46, 26, 39, -10, 5],
    [-25, -96, 53, 21, 38, -27, 1],
  ),
  shot(
    "glasgow",
    55.8582995,
    -4.2845663,
    "2026-09-10T15:42:00Z",
    0.38,
    [-101, -70, 29, 25, 37, -12, 20],
    [-76, -79, 38, 28, 38, -5, 9],
    [-46, -81, 50, 31, 40, 7, 0],
    [-13, -74, 62, 32, 42, 18, -2],
  ),
  // The four Gard paths use heights over the local terrain.
  shot(
    "pomier",
    44.235397,
    4.133254,
    "2026-07-10T09:10:00Z",
    0.32,
    [81, -56, 65, 4, 43, 21, 24],
    [62, -47, 49, 5, 43, 19, 15],
    [41, -38, 33, 6, 44, 11, 4],
    [20, -31, 19, 6, 46, 3, -4],
  ),
  shot(
    "cloture",
    44.2354,
    4.13325,
    "2026-07-10T09:10:00Z",
    0.26,
    [33, -27, 7, 2.3, 49, 23, -15],
    [25, -24, 5.3, 2, 49, 15, -14],
    [17, -21, 3.8, 2.4, 50, 7, -12],
    [9, -19, 2.8, 3.3, 52, 0, -10],
  ),
  shot(
    "passage",
    44.23531,
    4.13316,
    "2026-07-10T08:40:00Z",
    0.22,
    [13, -10, 3.1, 5, 56, 1, 1],
    [9, -7.2, 2.5, 3.7, 57, 0, 0],
    [5.3, -4.6, 2, 2.4, 58, -1, 0],
    [1.6, -1.45, 1.7, 1.9, 59, -3, 2],
  ),
  shot(
    "bassin",
    44.234796,
    4.13732,
    "2026-07-10T11:22:00Z",
    0.35,
    [12, -16, 11, 1, 42, 3, 0],
    [4, -23, 18, 1, 42, 0, 1],
    [-6, -30, 29, 2, 41, -3, 5],
    [-20, -37, 43, 3, 40, -9, 12],
  ),
  // South tower to the Marin headlands. Clear the deck on its Pacific side.
  shot(
    "golden",
    37.81399,
    -122.47794,
    "2026-07-10T01:14:00Z",
    0.32,
    [-102, -315, 95, 118, 46, 34, 142],
    [-123, -201, 134, 124, 47, 19, 131],
    [-156, -78, 182, 115, 48, -10, 153],
    [-211, 48, 233, 97, 50, -40, 227],
  ),
  shot(
    "cordouan",
    45.58632,
    -1.173325,
    "2026-06-18T14:35:00Z",
    0.42,
    [-185, -52, 8, 24, 31, 9, -38],
    [-148, -83, 19, 29, 32, 5, -15],
    [-105, -102, 37, 33, 34, -6, 9],
    [-53, -108, 61, 34, 38, -18, 24],
  ),
  shot(
    "jument",
    48.422226,
    -5.133903,
    "2026-07-10T20:46:00Z",
    0.4,
    [81, -48, 33, 24, 33, 5, 12],
    [66, -83, 24, 22, 32, 3, 5],
    [41, -118, 15, 19, 31, -13, -2],
    [2, -153, 9, 16, 30, -35, -8],
  ),
  shot(
    "creach",
    48.459198,
    -5.129007,
    "2026-12-19T17:10:00Z",
    0.5,
    [-236, -158, 29, 54, 23, 9, -46],
    [-224, -79, 43, 53, 24, 4, -18],
    [-229, 4, 64, 48, 25, -1, 20],
    [-263, 95, 91, 39, 26, 3, 67],
  ),
];
const names = process.env.PROMO_DETAIL?.split(",") ?? shots.map((p) => p.name);
const PARTS = names.map((n) => {
  const p = shots.find((p) => p.name === n);
  if (!p) throw Error(n);
  return p;
});
const SECONDS = process.env.PROMO_DETAIL ? Number(process.env.PROMO_S ?? PARTS.length * 5) : Number(process.env.PROMO_S ?? 60);
const R = promoRender();
if (R.fps === "game") throw Error("Earth Detail requires a fixed frame rate.");
if (!Number.isFinite(SECONDS) || SECONDS < PARTS.length / R.fps) throw Error("At least one frame per shot required.");

const SIZE = { width: R.width, height: R.height };
const DIR = promoDir(`earth-detail-v2${process.env.PROMO_DETAIL ? `-${names.join("-")}` : ""}`);
mkdirSync(DIR, { recursive: true });
describe.skipIf(!E2E)("Earth Detail · free camera", () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({ width: SIZE.width, height: SIZE.height, hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 60_000);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test(
    `${SECONDS} s of Earth Detail`,
    async () => {
      await app.scenario(`Vidéo promo · Earth Detail, ${SECONDS} s en ${promoLabel(R)}`);
      app.steps(["la caméra seule", "le film image par image", "le film encodé"]);

      await app.step("la caméra seule");
      // (the Artemis left in its orbit and hidden, no craft flown — the main camera the free one, `film.eye` setting it —; the Earth's
      // detail at its farthest)
      await app.js(
        `(() => { Object.assign(__bh.settings, { traffic: false, volumetricClouds:true,cloudDetail:'ultra',motionBlur:0,dof:false,earthPipeline:'raster', weather: "fair", wind: 1, ship: false, detailReach: "veryFar", earthScenery: "high", earthOrtho: true, earthOverture: true }); __bh.gis.flight(true); __bh.freeze(true); __bh.refresh(); return 1; })()`,
      );
      await app.settled(60_000);
      await app.stepDone("l'Artemis en orbite, caché");

      await app.step("le film image par image");
      const D = new Director(app, { filmDir: DIR, log: (t) => console.log(`  ${t}`) });
      await D.recordPromo({ ...R, audio: false, shutter: 0.4, shotDataS: 45, dataS: process.env.PROMO_WAIT === "1" ? 10 : 0 });
      const checks: { t: number; canvas: number[]; pipeline: string; date: string; lost: string | null }[] = [];
      let done = 0;
      for (const [i, p] of PARTS.entries()) {
        const s = Math.round(((i + 1) * SECONDS * D.fps) / PARTS.length) / D.fps - done;
        // (the part's instant and its clouds, between two frames — not filmed —; the warp after its first frame's data)
        await app.js(
          `(() => { __bh.game.setDate(${JSON.stringify(p.utc)}); __bh.game.orbit("earth", { altKm: 400, inc: 51.6 }); __bh.settings.earthClouds = ${p.clouds};
          __bh.freeze(true); __bh.refresh(); return 1; })()`,
        );
        // (the scene's date moved: the Earth with it, the hidden craft put back in its low orbit — the near scene follows the craft; left where
        // it was, 16.8 AU away by then, the eye filmed nothing but stars)
        console.log(`  ▶ part ${i + 1}: ${p.name} · ${s.toFixed(2)} s · ×1 from ${p.utc}`);
        const terrain = ["pomier", "passage", "cloture", "bassin"].includes(p.name);
        // At this pool an inferred boundary cuts the water. Retain the mapped barriers alone here.
        await app.js(`(__bh.renderer.barriersPlausibleOn = ${p.name !== "bassin"}, __bh.touch(), true)`);
        const beacon = ["cordouan", "jument", "creach"].includes(p.name);
        if (beacon) {
          expect(await app.js<boolean>("!!__bh.lighthouses")).toBe(true);
          if (p.name !== "cordouan")
            await app.js(
              '(()=>{__bh.game.set("weather","custom");__bh.game.set("wxVisibility",16000);__bh.game.set("wxSpeed",5);__bh.game.set("wxRain",0);__bh.game.set("wxFogTop",0);return true})()',
            );
          await app.js(
            `(()=>{__bh.game.set("lighthouseBeams",true); __bh.game.set("cloudForm","${p.name === "cordouan" ? "cumulus" : "sea"}"); return true})()`,
          );
        }
        const keys = structuredClone(p.keys);
        if (terrain)
          for (const key of keys) {
            key.at.h += 230;
            key.look!.h += 230;
          }
        await D.play({ kind: "path", keys, ease: false, hold: s, label: p.name });
        await D.tick();
        const target = { lat: p.lat, lon: p.lon };
        const model = ["paris", "acier", "glasgow", "hirtshals"].includes(p.name);
        const settleView = async () => {
          let stable = 0;
          const start = Date.now();
          for (let j = 0; stable < 5; j++) {
            if (Date.now() - start > 150000) throw Error(`La scène reste incomplète ${p.name}`);
            const { before } = await app.js<{ before: number }>(`__bh.film.frame({take:false,dt:1/${D.fps}})`);
            await app.waitFor(`__bh.renderer.completedFrames > ${before}`, 30000);
            const state = await app.js<{ ok: boolean }>(
              `(() => {
                const r = __bh.renderer, s = r.earthScenery.stats(), t = r.earthTiles;
                const m = __bh.gis.state().models?.placed ?? [];
                const near = m.some(o => Math.abs(o.lat - ${target.lat}) < 0.00015 && Math.abs(o.lon - ${target.lon}) < 0.00015);
                const light = __bh.lighthouses?.state();
                const visible = (!${beacon} || (light?.heritage > 0 && (${p.name === "cordouan"} || light.beamsDrawn > 0)))
                  && (!${model} || near);
                const ok = visible && s.status === "ready" && !s.pending && !t.pending && !t.orthoPending
                  && !r.nearMeshes?.stats()?.missing && !r.compilesPending;
                return { ok, light, near, count: m.length, sc: s.status, tiles: t.pending, ortho: t.orthoPending,
                  ground: __bh.relief("earth",${target.lat},${target.lon}) - __bh.sys.geoid(${target.lat},${target.lon}) };
              })()`,
            );
            if (j % 20 === 0) console.log("Décor", JSON.stringify(state));
            stable = state.ok ? stable + 1 : 0;
          }
        };
        await settleView();
        await app.js(`(() => { __bh.game.warp(1); __bh.freeze(true); return 1; })()`);
        if (terrain) {
          // Keep the eye on one smooth curve, sampling the loaded relief only once per key.
          for (const k of keys)
            for (const pt of [k.at, k.look!]) {
              const ground = await app.js<number>(`__bh.relief("earth",${pt.lat},${pt.lon})-__bh.sys.geoid(${pt.lat},${pt.lon})`);
              if (!Number.isFinite(ground) || ground < 100) throw Error("Relief manquant");
              pt.h += ground - 230;
            }
          await D.tick();
          await settleView();
          console.log("Trajet", JSON.stringify(keys));
        }
        console.log(
          "Scene",
          await app.js(
            `(()=>{const s=__bh.renderer.earthScenery.stats();return JSON.stringify({models:__bh.gis.state().models?.placed?.slice(0,4),pools:s.pools,barriers:s.barriers,light:__bh.lighthouses?.state()})})()`,
          ),
        );
        const t0 = done;
        // The rotating optics use Date.now(). Step only the disposable film page's clock
        // during the exposure. Start on a multiple of both periods (10 and 15 s).
        const night = p.name === "jument" || p.name === "creach";
        if (night) await app.js("(()=>{window.detailClock=Date.now;return true})()");
        try {
          await D.roll(s, async (t) => {
            if (night)
              await app.js(
                `(()=>{Date.now=()=>${Math.round((Date.parse(p.utc) / 1000 + (p.name === "creach" ? -1.25 : 0) + t - t0) * 1000)}; return true})()`,
              );
            // GIS otherwise advances with wall time, many seconds between two film seconds.
            if (p.name === "hirtshals")
              await app.js(
                `(()=>{for(const m of __bh.gis.state().models.placed)__bh.gis.animate(m.id,{playing:false,t:${4 + t - t0}});return true})()`,
              );
            if (Math.abs(t - Math.round(t)) > 1e-6) return;
            checks.push(
              await app.js(`(() => { const c = document.querySelector("#view");
            return { t: ${t}, canvas: [c.width, c.height], pipeline: String(__bh.renderer.earthPipelineNow(__bh.settings)),
              date: __bh.game.date(), lost: document.querySelector(".craft-lost")?.textContent ?? null }; })()`),
            );
            const k = checks.at(-1)!;
            console.log(
              `  t ${t} s (part ${i + 1}, +${(t - t0).toFixed(0)} s) · ${k.date} UTC · ${k.pipeline}${k.lost ? ` · LOST: ${k.lost}` : ""}`,
            );
          });
        } finally {
          if (night) await app.js("(()=>{Date.now=window.detailClock;delete window.detailClock;return true})()");
        }
        done += s;
      }
      await app.js(`(() => { __bh.game.warp(1); return 1; })()`);
      const n = Math.round(SECONDS * D.fps);
      if (!R.hdr)
        for (const f of [0.02, 0.15, 0.3, 0.36, 0.48, 0.66, 0.8, 0.99]) {
          const k = Math.max(1, Math.min(n, Math.round(f * n)));
          writeFileSync(join(DIR, `frame-${f}.png`), readFileSync(join(DIR, "frames", `${String(k).padStart(5, "0")}.png`)));
        }

      await app.step("le film encodé");
      const film = await D.stop();
      console.log(`  film: ${film}`);
      const cuts = JSON.parse(readFileSync(join(DIR, "cuts.json"), "utf8")) as {
        frames: number;
        render: { drift: unknown[] };
        dataWaits: { gaveUp: boolean }[];
      };
      expect(cuts.frames).toBe(Math.round(SECONDS * D.fps));
      expect(cuts.render.drift).toEqual([]);
      expect(checks.every((k) => !k.lost)).toBe(true);
      expect(checks.every((k) => k.pipeline === "raster")).toBe(true);
      expect(film).toBeTruthy();
      await app.stepDone(`${cuts.frames} images, ${cuts.dataWaits.filter((w) => w.gaveUp).length} données abandonnées`);
    },
    LIMIT,
  );
});
