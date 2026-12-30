// contract — the boats at anchor (docs/PLAN-CE-QUI-FLOTTE.md F4), seen at Port-Pin and En-Vau, at Cavalière and at Toulon's Porquerolles: a summer day, then
// the same place in January. What a pass teaches: they lie in the water that is drawn — none on land, none under it, each on its wave —, and the season
// thins them out. A failure: a boat ashore, or none where a summer has them.
// Duration: ~3 min. MOOR_AT=envau: one place; MOOR_OUT: where the images go.
import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

afterAll(stopServer);
const OUT = process.env.MOOR_OUT ?? "remote-results/moorings";
/** where the eye is, its height over the sea [m], its heading, its pitch */
const PLACES: Record<string, readonly [number, number, number, number, number]> = {
  envau: [43.1968, 5.5012, 95, 340, -9],
  cavaliere: [43.1465, 6.4315, 90, 345, -10],
  porquerolles: [43.0135, 6.2235, 110, 160, -14],
};
const wanted = (process.env.MOOR_AT ?? Object.keys(PLACES).join(",")).split(",");
interface Boat {
  id: string;
  mesh: string;
  len: number;
  lat: number;
  lon: number;
  over: number | null;
  ground: number;
}
/** page code: the boats at anchor now: their waterline over the drawn wave under them [m], the ground's height over the sea there [m] */
const BOATS = `(() => { const c = __bh.camera, R = Math.PI / 180, a = 6378137, e2 = 0.0066943799901414;
  const geodetic = ([x, y, z]) => { const p = Math.hypot(x, y); let f = Math.atan2(z, p * (1 - e2)), h = 0; for (let k = 0; k < 6; k++) { const n = a / Math.sqrt(1 - e2 * Math.sin(f) ** 2); h = p / Math.cos(f) - n; f = Math.atan2(z, p * (1 - (e2 * n) / (n + h))); } return { lat: f / R, lon: Math.atan2(y, x) / R, h }; };
  return c.seaNow().filter((s) => s.mmsi >= 980000000 && s.mmsi < 990000000).map((s) => { const g = geodetic(s.p), N = __bh.sys.geoid(g.lat, g.lon), w = __bh.renderer.nearSea?.waveAt(g.lat * R, g.lon * R) ?? null;
    return { id: s.id, mesh: s.mesh, len: +s.len.toFixed(1), lat: g.lat, lon: g.lon, over: w === null ? null : +(g.h - N - w).toFixed(2), ground: +(__bh.relief("earth", g.lat, g.lon) - N).toFixed(2) }; }); })()`;

test.skipIf(!E2E)(
  "boats lie at anchor in the coves",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const app = await App.boot({ width: 1440, height: 810, hash: "scene=game:artemis", tiles: true });
    try {
      await app.js(`(() => { Object.assign(__bh.settings, { traffic: false, autosave: false, sound: false, weather: "fair", tide: "mean", dynamicResolution: false, animate: true, earthClouds: 0.2 });
        __bh.game.setDate("2026-07-10T13:30:00Z"); document.body.classList.add("hide-ui");
        __bh.renderer.seaOverride = { wind: { hs: 0.25, tp: 2.5, to: 1.9 }, swell: { hs: 0.4, tp: 7, to: 0.2 }, source: "marine" }; return 1; })()`);
      const settle = async () => {
        await app.dataSettled("moorings", { maxMs: 25_000 }).catch(() => {});
        await app.waitFor(
          `(__bh.touch(), __bh.renderer.kernelsSettled && !__bh.renderer.compilesPending && __bh.renderer.nearSea?.state === "drawn")`,
          90_000,
        );
        // (its frames: the coves about are read one a frame)
        await app.js(
          `(async () => { for (const t = performance.now(); performance.now() - t < 4000; ) { __bh.touch(); await new Promise((r) => requestAnimationFrame(r)); } return 1; })()`,
        );
      };
      const look = async (lat: number, lon: number, altM: number, heading: number, pitch: number, fov = 55) => {
        const why = await app.js(
          `__bh.viewAt(${lat}, ${lon}, { altM: ${altM}, heading: ${heading}, pitch: ${pitch}, fov: ${fov} }) ?? null`,
        );
        if (why) throw new Error(`viewAt: ${why}`);
      };
      for (const name of wanted) {
        const [lat, lon, up, to, pitch] = PLACES[name]!;
        const N = await app.js<number>(`__bh.sys.geoid(${lat}, ${lon})`);
        await look(lat, lon, up + N, to, pitch);
        await settle();
        await app.dataSettled(`moorings ${name}`, { maxMs: 45_000 }).catch((e) => console.log(String(e).slice(0, 120)));
        await settle();
        const list = await app.js<Boat[]>(BOATS);
        console.log(name, list.length, JSON.stringify(list.slice(0, 40).map((b) => [b.mesh, b.len, b.over, b.ground])));

        await app.shot(`${OUT}/${name}-wide.png`);
        expect(list.length, name).toBeGreaterThan(1);
        for (const b of list) {
          expect(b.ground, `${name} ${b.id}`).toBeLessThan(0.45);
          if (b.over !== null) expect(Math.abs(b.over), `${name} ${b.id}`).toBeLessThan(0.6);
        }
        // (the nearest, from the water)
        const b = list[0]!;
        await look(b.lat - 24 / 111_132, b.lon - 14 / 81_400, N + 3.2, 30, -4, 50);
        await settle();
        await app.shot(`${OUT}/${name}-near.png`);
        if (name === wanted[0]) {
          await look(lat, lon, up + N, to, pitch);
          await app.js(`(__bh.game.setDate("2026-01-10T13:30:00Z"), 1)`);
          await Bun.sleep(2500);
          const winter = await app.js<Boat[]>(BOATS);
          console.log(`${name} in January`, winter.length);
          expect(winter.length).toBeLessThan(list.length);
          await app.js(`(__bh.game.setDate("2026-07-10T13:30:00Z"), 1)`);
        }
      }
      expect(await app.js<number>("__bh.renderer.gpuErrors")).toBe(0);
    } finally {
      app.close();
    }
  },
  480_000,
);
