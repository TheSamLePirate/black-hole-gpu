// contract — the near sea after a leap: an eye thrown along the beach (the free camera), and an aircraft at 110 m/s left for a helicopter that hovers at the
// water's edge. The water about the new place has not run yet: it works out its last seconds at once (vendor/overclock water.js runAhead), so that it is
// met with its waves and its foam. It must not do so in flight (sea-arrival); here it must.
// What a pass teaches: after each leap the water ran ahead once or twice within five seconds, no more, and its live square runs about the eye. A failure: at 0
// the sea is met flat, as if it had just been let loose; many times, it runs ahead again and again (0.9 s of kerr-mini's card each).
// Duration: ~45 s. JUMPS_OUT: two images a leap, 1 s after it and 10 s after it: as lively the one as the other.
import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

afterAll(stopServer);
const OUT = process.env.JUMPS_OUT ?? "remote-results/sea-jumps";
const R = 6371e3,
  D = Math.PI / 180;
const BEACH = { lat: 43.0669, lon: 6.1296, out: 268, along: 178 };
const place = (off: number, way: number): [number, number] => [
  BEACH.lat + (off * Math.cos(BEACH.out * D) + way * Math.cos(BEACH.along * D)) / R / D,
  BEACH.lon + (off * Math.sin(BEACH.out * D) + way * Math.sin(BEACH.along * D)) / (R * Math.cos(BEACH.lat * D)) / D,
];
const SEEN = `(() => { const n = __bh.renderer.nearSea, at = globalThis.__leapt ?? 0; return { runs: performance.getEntriesByName("water: running ahead").filter((e) => e.startTime > at).length,
  live: !!n?.water?.water?.live?.active, state: n?.state ?? null }; })()`;

test.skipIf(!E2E)(
  "the water met after a leap of the eye",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const app = await App.boot({ width: 1280, height: 720, hash: "scene=game:artemis", tiles: true });
    try {
      await app.js(`(() => { Object.assign(__bh.settings, { traffic: false, autosave: false, sound: false, weather: "fair", wind: 0, tide: "mean", dynamicResolution: false, animate: true, flightMode: "plane",
        f35AutoProtect: false, vessel: "f35" }); __bh.game.setDate("2026-07-10T11:00:00Z"); document.body.classList.add("hide-ui");
        __bh.renderer.seaOverride = { wind: { hs: 0.4, tp: 3, to: 1.2 }, swell: { hs: 1.2, tp: 9, to: 1.2 }, source: "marine" }; return 1; })()`);
      await app.waitFor(`__bh.fleet.active === "f35"`, 60_000);
      const N = await app.js<number>(`__bh.sys.geoid(${BEACH.lat}, ${BEACH.lon})`);
      const eye = (off: number, way: number) => {
        const [lat, lon] = place(off, way);
        return `__bh.film.eye(${lat}, ${lon}, ${3 + N}, ${BEACH.along}, -6, 60)`;
      };
      /** what is seen of the water once it was leapt to */
      const after = async (name: string, leap: string) => {
        await app.js(`(globalThis.__leapt = performance.now(), ${leap}, __bh.touch(), 1)`);
        await Bun.sleep(1000);
        await app.shot(`${OUT}/${name}-1s.png`);
        await Bun.sleep(4000);
        const seen = await app.js<{ runs: number; live: boolean; state: string }>(SEEN);
        await Bun.sleep(4500);
        await app.shot(`${OUT}/${name}-10s.png`);
        const late = await app.js<{ runs: number; live: boolean; state: string }>(SEEN);
        console.log(`${name}: ${JSON.stringify({ seen, late })}`);
        return { name, seen, late };
      };
      const all: Awaited<ReturnType<typeof after>>[] = [];
      await app.waitFor(`(${eye(6, 0)}, __bh.touch(), __bh.renderer.nearSea?.state === "drawn" && !__bh.renderer.compilesPending)`, 90_000);
      await Bun.sleep(3000);
      all.push(await after("thrown", eye(6, 450)));
      // an aircraft along the beach at 110 m/s, low; then a helicopter over the water's edge
      const [lat0, lon0] = place(120, -600),
        [lat1, lon1] = place(25, 200);
      await app.js(
        `(__bh.camera.spectator = null, __bh.settings.shipMount = "chase", __bh.game.flyAt(${lat0}, ${lon0}, 60, ${BEACH.along}, 110), __bh.camera.pilot.throttle = 0.5, __bh.refresh(), __bh.camera.viewReset?.(), 1)`,
      );
      await Bun.sleep(4500);
      await app.js(`(__bh.settings.vessel = "h145", 1)`);
      await app.waitFor(`__bh.fleet.active === "h145"`, 60_000);
      all.push(
        await after("left the jet", `__bh.game.flyAt(${lat1}, ${lon1}, 12, ${BEACH.along}, 0), __bh.refresh(), __bh.camera.viewReset?.()`),
      );
      for (const { name, seen, late } of all) {
        expect(seen.state, name).toBe("drawn");
        expect(seen.runs, `${name}: runs ahead within five seconds of the leap`).toBeGreaterThan(0);
        expect(late.runs, `${name}: runs ahead within ten seconds`).toBeLessThan(4);
        expect(late.live, `${name}: the live square runs`).toBe(true);
      }
      expect(await app.js<number>("__bh.renderer.gpuErrors")).toBe(0);
    } finally {
      app.close();
    }
  },
  240_000,
);
