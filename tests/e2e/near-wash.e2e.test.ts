// contract — a helicopter's wash on the sea (src/shaders/rotor-wash.wgsl), the near sea and the open one: the H145 off the Almanarre, flown by its own
// autopilot — held at 4 m, on its way at 6 and 16 m/s, up to 45 m, down again —, seen from above and beside.
// What a pass teaches: low over the water it whitens it, in a crown about an eye that stays dark, on its way too; high up it does not. A failure: the
// wash no longer reaches a sea (seaWakes, nearSea.press), or stays under a craft that has climbed away, or a white mat lies in the eye again.
// Witness: the wash taken away (rotor off the water library's picture), the white goes under a tenth of what it was.
// Duration: ~1 min 40 s a sea. WASH_SEA=near,game: these alone; WASH_COST=1: the card's time with it, without its spray, without it, by turns
// (+40 s, near sea); WASH_OUT: where the images go.
import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

afterAll(stopServer);
const OUT = process.env.WASH_OUT ?? "remote-results/near-wash";
/** 600 m off the Almanarre, over some five metres of water */
const AT = { lat: 43.0669, lon: 6.122 };
const seas = (process.env.WASH_SEA ?? "near,game").split(",");
/** WASH_LEGS=hover,slow: these alone, to look at or to measure, nothing judged */
const legs = process.env.WASH_LEGS?.split(",");
/** a name, what its autopilot is asked, the view's pitch [°], when it is looked at [s] */
const FLIGHT: [string, string, number, number[]][] = [
  ["hover", "{ hdg: 300, ias: 0, crht: 4 }", 30, [7]],
  ["slow", "{ hdg: 300, ias: 6, crht: 6 }", 30, [6, 9]],
  ["fast", "{ hdg: 300, ias: 16, crht: 6 }", 30, [6]],
  ["climb", "{ hdg: 300, ias: 0, crht: 45 }", 58, [3, 9]],
  ["down", "{ hdg: 300, ias: 0, crht: 4 }", 58, [8, 11, 14]],
];
/** page code: the share of the image's lower middle that is white water, and that share within the eye of the wash (a sixth of the image's height
 *  about the point of the sea under the craft) */
const WHITE = `(async () => { const o = new OffscreenCanvas(480, 270), x = o.getContext("2d", { willReadFrequently: true }); let d = null;
  // (a turn that drew nothing gives a black canvas: the next one then)
  for (let k = 0; k < 60; k++) { __bh.touch(); d = await new Promise((f) => requestAnimationFrame(() => { x.drawImage(__bh.renderer.canvas ?? document.querySelector("canvas"), 0, 0, 480, 270); f(x.getImageData(0, 0, 480, 270).data); }));
    let sum = 0; for (let i = 0; i < d.length; i += 404) sum += d[i + 1]; if (sum / (d.length / 404) > 20) break; d = null; }
  if (!d) throw new Error("no image");
  let n = 0, w = 0; for (let j = 95; j < 235; j++) for (let i = 60; i < 390; i++) { const k = 4 * (j * 480 + i), lo = Math.min(d[k], d[k + 1], d[k + 2]), hi = Math.max(d[k], d[k + 1], d[k + 2]); n++; if (lo > 150 && hi - lo < 45) w++; }
  return w / n; })()`;
/** the open sea's: its wash told to the shader, or not */
const COST_OPEN = `(async () => { const R = __bh.renderer, out = { all: [], none: [] }; let on = true, list = R.seaWakes, last = 0;
  Object.defineProperty(R, "seaWakes", { configurable: true, get: () => (on ? list : list.filter((w) => w.len >= 0)), set: (v) => { list = v; } });
  for (let k = 0; k < 8; k++) { on = k % 2 === 0; const t0 = performance.now();
    while (performance.now() - t0 < 4500) { __bh.touch(); await new Promise((f) => requestAnimationFrame(f)); if (R.completedFrames !== last) { last = R.completedFrames; if (performance.now() - t0 > 2300) out[on ? "all" : "none"].push(R.lastGpuMs); } } }
  delete R.seaWakes; R.seaWakes = list; const med = (a) => +a.sort((x, y) => x - y)[a.length >> 1].toFixed(1); return { all: med(out.all), none: med(out.none), n: out.all.length }; })()`;
const COST = `(async () => { const R = __bh.renderer, W = R.nearSea.water.water, P = W.surface.picture, own = W.spray.throw, out = { all: [], dry: [], none: [] };
  let mode = "all", wash = P.wash, last = 0; Object.defineProperty(P, "wash", { configurable: true, get: () => (mode === "none" ? null : wash), set: (v) => { wash = v; } });
  W.spray.throw = (o) => { if (mode === "all") own.call(W.spray, o); };
  for (let k = 0; k < 9; k++) { mode = ["all", "dry", "none"][k % 3]; const t0 = performance.now();
    while (performance.now() - t0 < 4500) { __bh.touch(); await new Promise((f) => requestAnimationFrame(f)); if (R.completedFrames !== last) { last = R.completedFrames; if (performance.now() - t0 > 2300) out[mode].push(R.lastGpuMs); } } }
  W.spray.throw = own; delete P.wash; P.wash = wash;
  const med = (a) => +a.sort((x, y) => x - y)[a.length >> 1].toFixed(1); return { all: med(out.all), dry: med(out.dry), none: med(out.none), n: out.all.length }; })()`;

for (const sea of seas)
  test.skipIf(!E2E)(
    `a helicopter's wash on ${sea === "near" ? "the near sea" : "the open sea"}`,
    async () => {
      mkdirSync(OUT, { recursive: true });
      const app = await App.boot({ width: 1280, height: 720, hash: "scene=game:artemis", tiles: true });
      try {
        await app.js(`(() => { Object.assign(__bh.settings, { traffic: false, autosave: false, sound: false, weather: "fair", wind: 0, tide: "mean", dynamicResolution: false, animate: true, vessel: "h145", nearSea: "${sea === "near" ? "medium" : "off"}" });
          __bh.game.setDate("2026-07-10T15:30:00Z"); document.body.classList.add("hide-ui");
          __bh.renderer.seaOverride = { wind: { hs: 0.25, tp: 3, to: 1.2 }, swell: { hs: 0.5, tp: 8, to: 1.2 }, source: "marine" }; return 1; })()`);
        await app.waitFor(`__bh.fleet.active === "h145"`, 60_000);
        // (its height is over the ellipsoid: the sea lies the geoid's height over it. Put 60 m up: at 12 the first relief, coarse, stood in its way on
        // kerr-mini — « hull », 30 Dec 2026)
        const why = await app.js(
          `__bh.heli.air({ lat: ${AT.lat}, lon: ${AT.lon}, h: __bh.sys.geoid(${AT.lat}, ${AT.lon}) + 60, hdg: 300, speed: 0 }) ?? null`,
        );
        expect(why).toBeNull();
        await app.js(
          `(__bh.settings.shipMount = "around", __bh.refresh(), __bh.camera.viewReset(), Object.assign(__bh.camera.outside, { yaw: 70, pitch: 30, dist: 46 }), 1)`,
        );
        await app.waitFor(
          `(__bh.touch(), __bh.renderer.kernelsSettled && !__bh.renderer.compilesPending ${sea === "near" ? '&& __bh.renderer.nearSea?.state === "drawn" && __bh.renderer.nearSea.settled' : ""})`,
          90_000,
        );
        await app.js(`(__bh.heli.ap({ hdg: 300, ias: 0, crht: 4 }), 1)`);
        await app.waitFor(`(__bh.touch(), __bh.camera.heliNow().lost || __bh.camera.geoNow().alt < 6)`, 60_000);
        const white: Record<string, number> = {};
        for (const [name, ask, pitch, when] of FLIGHT.filter((f) => !legs || legs.includes(f[0]))) {
          await app.js(`(__bh.heli.ap(${ask}), Object.assign(__bh.camera.outside, { pitch: ${pitch} }), 1)`);
          let t = 0;
          for (const s of when) {
            await Bun.sleep((s - t) * 1000);
            t = s;
            const now = await app.js<{ alt: number; gs: number; lost: string | null }>(
              `(() => { const g = __bh.camera.geoNow(); return { alt: +g.alt.toFixed(1), gs: +g.gs.toFixed(1), lost: __bh.camera.heliNow().lost ?? null }; })()`,
            );
            white[`${name}-${s}`] = +(await app.js<number>(WHITE)).toFixed(4);
            console.log(sea, name, s, JSON.stringify({ ...now, white: white[`${name}-${s}`] }));
            expect(now.lost).toBeNull();
            await app.shot(`${OUT}/${sea}-${name}-${s}.png`);
          }
          if ((name === "hover" || name === "down") && process.env.WASH_COST)
            console.log("cost", sea, name, JSON.stringify(await app.js(sea === "near" ? COST : COST_OPEN)));
        }
        if (legs) return;
        const most = Math.max(white["hover-7"]!, white["down-14"]!);
        expect(most, "white water, held low").toBeGreaterThan(0.02);
        expect(white["slow-9"], "white water, on its way").toBeGreaterThan(0.01);
        // (the craft is white too: about a hundredth of the image)
        expect(white["climb-9"], "white water, 45 m up").toBeLessThan(0.02);
        expect(most / white["climb-9"]!, "white low down, of what is high up").toBeGreaterThan(3);
        expect(await app.js<number>("__bh.renderer.gpuErrors")).toBe(0);
      } finally {
        app.close();
      }
    },
    320_000,
  );
