// contract — a craft on the water (docs/PLAN-CE-QUI-FLOTTE.md): off the Almanarre the Ranger, the Lander, the A320 and the F-35 ditched, the H145 on
// its floats; on Edmunds's lagoon the Ranger. Each rides the wave that is drawn under it: its belly over that wave stays the same while the wave goes
// up and down. What a pass teaches: the water the flight reads is the one that is seen. A failure: a craft over or under its water, or not afloat.
// Duration: ~3 min on a quiet Mac, 8 when others work on it: the Earth's craft and Edmunds's each have their own time. FLOAT_CRAFT=ranger,a320: these
// alone; FLOAT_OUT: where the images go.
import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

afterAll(stopServer);
const OUT = process.env.FLOAT_OUT ?? "remote-results/craft-afloat";
/** 350 m off the Almanarre, open to the west */
const AT = { lat: 43.0669, lon: 6.1253 };
const LAGOON = { lat: 0, lon: 195.7042 };
const wanted = (process.env.FLOAT_CRAFT ?? "ranger,lander,a320,f35,h145,edmunds").split(",");
const near = `(__bh.touch(), __bh.renderer.kernelsSettled && !__bh.renderer.compilesPending && __bh.renderer.nearSea?.state === "drawn" && __bh.renderer.nearSea.settled)`;

/** page code: for so many seconds, each image: its reference point over the mean sea and the drawn wave there [m] */
const watch = (body: string, seconds: number) => `(async () => {
  const c = __bh.camera, R = Math.PI / 180, out = [];
  for (const t = performance.now(); performance.now() - t < ${seconds * 1000}; ) {
    __bh.touch(); await new Promise((r) => requestAnimationFrame(r));
    let lat, lon, h;
    if (${JSON.stringify(body)} === "earth") { const heli = __bh.fleet.active === "h145", g = heli ? c.heliNow() : c.geoNow(); lat = g.lat * R; lon = g.lon * R; h = heli ? g.h - __bh.sys.geoid(g.lat, g.lon) : g.alt; }
    else { const { F, L } = c.local, d = Math.hypot(...L.xi); lat = Math.asin(L.xi[2] / d); lon = Math.atan2(L.xi[1], L.xi[0]); h = (d - F.R) * F.mPerM; }
    const w = __bh.renderer.nearSea.waveAt(lat, lon);
    if (w !== null) out.push([h, w]);
  }
  const med = (a) => a.sort((x, y) => x - y)[a.length >> 1], span = (a) => Math.max(...a) - Math.min(...a);
  const over = out.map(([h, w]) => h - w), m = med([...over]);
  return { n: out.length, over: +m.toFixed(2), off: +med(over.map((x) => Math.abs(x - m))).toFixed(2), wave: +span(out.map((x) => x[1])).toFixed(2), craft: +span(out.map((x) => x[0])).toFixed(2) }; })()`;
interface Seen {
  n: number;
  over: number;
  off: number;
  wave: number;
  craft: number;
}

const oursOnly = wanted.filter((k) => k !== "edmunds");
for (const [title, craft, limit] of [
  ["each craft on the water rides the wave that is drawn", oursOnly, 60_000 + 105_000 * oursOnly.length],
  ["the Ranger rides Edmunds's lagoon", wanted.filter((k) => k === "edmunds"), 240_000],
] as const)
  test.skipIf(!E2E || !craft.length)(
    title,
    async () => {
      mkdirSync(OUT, { recursive: true });
      const seen: Record<string, Seen> = {};
      const sea = (app: App) =>
        app.js<{ afloat: boolean; broken: boolean; way: number; pitch: number; roll: number; lost: string | null } | null>(
          `(() => { const c = __bh.camera, S = c.ourLanded?.sea ?? c.local?.L.sea; return { afloat: !!S, broken: !!S?.broken, way: S ? Math.hypot(...S.way) : 0, pitch: S?.A.pitch ?? 0, roll: S?.A.roll ?? 0, lost: c.airFlight.failure ?? null }; })()`,
        );
      const show = async (app: App, name: string) => {
        for (const [mount, tag] of [
          ["chase", "chase"],
          ["quarter", "quarter"],
        ] as const) {
          await app.js(`(__bh.settings.shipMount = "${mount}", __bh.refresh(), __bh.camera.viewReset?.(), 1)`);
          await app.waitFor(near, 60_000).catch((e) => console.log(name, String(e).slice(0, 120)));
          await Bun.sleep(1500);
          await app.shot(`${OUT}/${name}-${tag}.png`);
        }
      };
      const ours = craft.filter((k) => k !== "edmunds");
      if (ours.length) {
        const app = await App.boot({ width: 1280, height: 720, hash: "scene=game:artemis", tiles: true });
        try {
          await app.js(`(() => { Object.assign(__bh.settings, { traffic: false, autosave: false, sound: false, weather: "fair", wind: 0, tide: "mean", dynamicResolution: false, animate: true });
          __bh.game.setDate("2026-07-10T15:30:00Z"); document.body.classList.add("hide-ui");
          __bh.renderer.seaOverride = { wind: { hs: 0.4, tp: 3.5, to: 1.2 }, swell: { hs: 1.4, tp: 9, to: 1.2 }, source: "marine" }; return 1; })()`);
          for (const name of ours) {
            await app.js(`(__bh.settings.vessel = "${name}", 1)`);
            await app.waitFor(`__bh.fleet.active === "${name}"`, 60_000);
            if (name === "h145") {
              const N = await app.js<number>(`__bh.sys.geoid(${AT.lat}, ${AT.lon})`);
              // (60 m aside: the craft left before it is still there)
              const why = await app.js(
                `__bh.heli.air({ lat: ${AT.lat + 60 / 111_132}, lon: ${AT.lon}, h: ${N + 9}, hdg: 300, speed: 0 }) ?? null`,
              );
              if (why) throw new Error(`h145: ${why}`);
            } else await app.js(`(__bh.game.land("earth", ${AT.lat}, ${AT.lon}), 1)`);
            await app.js(`(__bh.settings.shipMount = "chase", __bh.refresh(), 1)`);
            await app
              .dataSettled(`craft-afloat ${name}`, { maxMs: 25_000 })
              .catch((e) => console.log(`(not settled: ${String(e).slice(0, 120)})`));
            await app.waitFor(near, 90_000);
            if (name === "h145") {
              // (its floats armed, let down by hand: its own landing seeks dry ground)
              await app.js(`(__bh.heli.switch("floats", 1), __bh.camera.keys.add("ArrowDown"), 1)`);
              await app
                .waitFor(`(__bh.touch(), __bh.heli.state().on === "water")`, 40_000)
                .finally(() => app.js("(__bh.camera.keys.clear(), 1)"));
              expect(await app.js<string | null>("__bh.heli.state().lost")).toBeNull();
            } else await app.waitFor(`(__bh.touch(), !!__bh.camera.ourLanded?.sea)`, 20_000);
            await Bun.sleep(4000);
            seen[name] = await app.js<Seen>(watch("earth", 8));
            const s = await sea(app);
            console.log(name, JSON.stringify({ ...seen[name], ...s }));
            await show(app, name);
          }
          expect(await app.js<number>("__bh.renderer.gpuErrors")).toBe(0);
        } finally {
          app.close();
        }
      }
      if (craft.includes("edmunds")) {
        const app = await App.boot({ width: 1280, height: 720, hash: "scene=game%3Ainterstellar" });
        try {
          await app.js(
            `(Object.assign(__bh.settings, { dynamicResolution: false, autosave: false, sound: false, animate: true }), document.body.classList.add("hide-ui"), __bh.game.land("edmunds", ${LAGOON.lat}, ${LAGOON.lon}), __bh.settings.shipMount = "chase", __bh.refresh(), 1)`,
          );
          await Bun.sleep(1500);
          await app.waitFor(near, 90_000);
          await Bun.sleep(3000);
          seen.edmunds = await app.js<Seen>(watch("edmunds", 8));
          console.log("edmunds", JSON.stringify({ ...seen.edmunds, ...(await sea(app)) }));
          await show(app, "edmunds");
          expect(await app.js<number>("__bh.renderer.gpuErrors")).toBe(0);
        } finally {
          app.close();
        }
      }
      for (const [name, s] of Object.entries(seen)) {
        expect(s.n, name).toBeGreaterThan(60);
        // (the waves go by; the craft goes with them, its height over them held to a hand's breadth or two. The lagoon has no swell: the wind's
        // waves alone, that only the graphics card knows — the craft trembles)
        if (name !== "edmunds") expect(s.wave, name).toBeGreaterThan(0.2);
        expect(s.craft, name).toBeGreaterThan(name === "edmunds" ? 0.03 : 0.1);
        expect(s.off, name).toBeLessThan(0.35);
      }
    },
    limit,
  );
