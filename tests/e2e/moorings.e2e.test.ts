// contract — the boats at anchor (docs/PLAN-CE-QUI-FLOTTE.md F4), seen at Port-Pin and En-Vau, at Cavalière and at Toulon's Porquerolles: a summer day, then
// the same place in January. What a pass teaches: they lie in the water that is drawn — none on land, none under it, each on its wave —, and the season
// thins them out. A failure: a boat ashore, or none where a summer has them.
// Duration: ~3 min. MOOR_AT=envau: one place; MOOR_OUT: where the images go. MOOR_AB=1: what the boats cost, each view with them, without, twice.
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
// MOOR_AB=parts: the same boats without their shadows, without their images in the water, three of them alone, none.
const AB = !!process.env.MOOR_AB;
const PARTS: Record<string, string> = {
  all: "x",
  "no shadow": "({ ...x, cast: false })",
  "no mirror": "({ ...x, mirror: false })",
  neither: "({ ...x, cast: false, mirror: false })",
};
/** page code: 3 s of frames: the median GPU time of the image, the 95th hundredth, the boats drawn, the time the ships' list takes the processor a frame [ms] */
const COST = `(async () => { const r = __bh.renderer, c = __bh.camera, own = c.seaNow, g = []; let cpu = 0, frames = 0, seen = r.completedFrames;
  c.seaNow = function () { const t = performance.now(), x = own.call(this); cpu += performance.now() - t; return x; };
  for (const t = performance.now(); performance.now() - t < 3000; ) { __bh.touch(); await new Promise((q) => requestAnimationFrame(q)); frames++; if (r.completedFrames !== seen) { seen = r.completedFrames; g.push(r.lastGpuMs ?? 0); } }
  delete c.seaNow; g.sort((a, b) => a - b); const boats = r.ship.lastDraws.filter((d) => /yacht|motorboat/.test(d.id));
  return { ms: +g[g.length >> 1].toFixed(2), p95: +g[Math.floor(g.length * 0.95)].toFixed(2), n: g.length, boats: boats.length, tris: boats.reduce((a, d) => a + d.tris, 0), cpu: +(cpu / frames).toFixed(3) }; })()`;
/** page code: the boats at anchor taken off the sea, or put back */
const HIDE = (off: boolean) =>
  `(() => { const c = __bh.camera; if (${off}) c.seaTaken = new Set(c.seaNow().filter((s) => s.mmsi >= 980000000 && s.mmsi < 990000000).map((s) => String(s.mmsi))); else c.seaTaken = null; return 1; })()`;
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
      const ab = async (view: string) => {
        if (!AB) return;
        if (process.env.MOOR_AB === "parts") {
          for (const part of ["all", "no shadow", "no mirror", "neither", "three", "none", "all", "neither", "none"]) {
            await app.js(
              `(() => { const c = __bh.camera, B = (x) => /yacht|motorboat/.test(x.id); delete c.seaShips; const own = c.seaShips; c.seaShips = function (v) { let k = 0; return own.call(this, v).filter((x) => !B(x) || ${part === "none" ? "false" : part === "three" ? "k++ < 3" : "true"}).map((x) => (B(x) ? ${PARTS[part] ?? "x"} : x)); }; return 1; })()`,
            );
            await Bun.sleep(700);
            console.log("  part", view, part, JSON.stringify(await app.js(COST)));
          }
          await app.js("(delete __bh.camera.seaShips, 1)");
          return;
        }
        for (const off of [false, true, false, true]) {
          await app.js(HIDE(off));
          await Bun.sleep(800);
          console.log("  ab", view, off ? "without" : "with", JSON.stringify(await app.js(COST)));
        }
        await app.js(HIDE(false));
      };
      const helicopters: [string, number, number, number][] = [];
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
        await ab(`${name} wide`);
        expect(list.length, name).toBeGreaterThan(1);
        for (const b of list) {
          // (here, not about a craft left elsewhere: the traffic's focus is the flown craft's)
          expect(Math.hypot(b.lat - lat, (b.lon - lon) * 0.73) * 111_132, `${name} ${b.id}`).toBeLessThan(8000);
          expect(b.ground, `${name} ${b.id}`).toBeLessThan(0.45);
          if (b.over !== null) expect(Math.abs(b.over), `${name} ${b.id}`).toBeLessThan(0.6);
        }
        // (the nearest, from the water)
        const b = list[0]!;
        await look(b.lat - 24 / 111_132, b.lon - 14 / 81_400, N + 3.2, 30, -4, 50);
        await settle();
        await app.shot(`${OUT}/${name}-near.png`);
        await ab(`${name} near`);
        if (process.env.MOOR_AB === "1") helicopters.push([name, b.lat, b.lon, N]);
        if (name === wanted[0] && !AB) {
          await look(lat, lon, up + N, to, pitch);
          await app.js(`(__bh.game.setDate("2026-01-10T13:30:00Z"), 1)`);
          await Bun.sleep(2500);
          const winter = await app.js<Boat[]>(BOATS);
          console.log(`${name} in January`, winter.length);
          expect(winter.length).toBeLessThan(list.length);
          await app.js(`(__bh.game.setDate("2026-07-10T13:30:00Z"), 1)`);
        }
      }
      // (what a player pays: his own helicopter among them, seen from behind — the craft's pass is there with or without the boats. After every
      // free view: once aboard, the boats are those about the craft)
      for (const [name, lat, lon, N] of helicopters) {
        await app.js(`(__bh.settings.vessel = "h145", 1)`);
        await app.waitFor(`__bh.fleet.active === "h145"`, 60_000);
        const why = await app.js(`__bh.heli.air({ lat: ${lat - 60 / 111_132}, lon: ${lon}, h: ${N + 22}, hdg: 0, speed: 0 }) ?? null`);
        if (why) throw new Error(`h145: ${why}`);
        await app.js(`(__bh.settings.shipMount = "chase", __bh.refresh(), __bh.camera.viewReset?.(), 1)`);
        await settle();
        await app.dataSettled(`moorings ${name}`, { maxMs: 45_000 }).catch((e) => console.log(String(e).slice(0, 120)));
        await settle();
        expect(await app.js<boolean>("__bh.camera.spectating"), `${name}: aboard`).toBe(false);
        await app.shot(`${OUT}/${name}-heli.png`);
        await ab(`${name} helicopter`);
      }
      expect(await app.js<number>("__bh.renderer.gpuErrors")).toBe(0);
    } finally {
      app.close();
    }
  },
  480_000,
);
