import { afterAll, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { costTold, type NearCost } from "./lib/near-cost";
import { readPng } from "./lib/png";
import { type Lines, uprightLines } from "./lib/thin-lines";

// contract — A famous bridge's suspenders hold as pale whole lines where they are thinner than a pixel (Sam, 31 Dec 2026: « a certaines
// distances, il sont difficile a voir »). The Golden Gate from the bay at 300, 700, 1 500 and 3 000 m, the clock running, the camera still
// then gliding at 30 m/s: the suspenders counted against the sky, how red they are and how much of their length is missing, with the old
// draw (at random by coverage) and the one of today. BC_COST=pont,ville: what it costs, the bridge in
// view, then the town instead, by the GPU's cycles, each draw first in turn.
// BC_AT=700 keeps some; BC_OUT: the shots' folder (remote-results/bridge-cables).
// Duration: ~4 min. Done when: at each distance, still and gliding, today's lines have few holes; the old draw's many (the witness).
const OUT = process.env.BC_OUT ?? "remote-results/bridge-cables";
const AT = (process.env.BC_AT ?? "300,700,1500,3000").split(",").filter(Boolean).map(Number);
const COST = (process.env.BC_COST ?? "").split(",").filter(Boolean);
const SHOTS = 5;
const W = 1280,
  H = 720,
  FOV = 50;
/** the middle of the window looked at: 240 m north of the south tower, between the deck and the main cable, on the bridge's line */
const PLACE = { lat: 37.8165, lon: -122.47905 },
  EYE_M = 75,
  LOW_M = 90,
  TOP_M = 125;
const M_PER_LON = 111_320 * Math.cos((PLACE.lat * Math.PI) / 180);
afterAll(stopServer);

test.skipIf(!E2E)(
  "the Golden Gate's suspenders, thinner than a pixel: whole lines",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const app = await App.boot({ width: W, height: H, lang: "fr", hash: "scene=game:artemis", tiles: true });
    const rows: Record<string, unknown>[] = [];
    try {
      app.steps([...AT.map((d) => `${d} m`), ...COST.map((v) => `coût ${v}`)]);
      await app.waitFor("__bh.camera.piloting", 60_000);
      await app.js(`(() => {
        Object.assign(__bh.settings, { autosave: false, sound: false, showFps: false, traffic: false, seaLife: false, earthPipeline: "raster", weather: "clear", earthClouds: 0, dof: false, motionBlur: 0, earthScenery: "high", dynamicResolution: false });
        __bh.renderer.debugSkipShip = true; document.body.classList.add("hide-ui"); __bh.game.setDate("2026-06-21T18:30:00Z"); __bh.refresh();
        // the eye, d metres east of the bridge, gliding north at v m/s
        globalThis.__cables = { v: 0, t: 0, d: 300 };
        const go = (now) => { const C = __cables, dt = C.t ? (now - C.t) / 1000 : 0; C.t = now; C.n = (C.n ?? 0) + C.v * dt;
          if (C.on) { const lat = ${PLACE.lat} + C.n / 111320, lon = ${PLACE.lon} + C.d / ${M_PER_LON};
            __bh.film.eye(lat, lon, ${EYE_M} + __bh.sys.geoid(lat, lon), C.heading ?? 270, C.pitch, ${FOV}, 0, "earth"); __bh.touch(); }
          requestAnimationFrame(go); };
        requestAnimationFrame(go); return 1; })()`);
      for (const d of AT) {
        await app.step(`${d} m`);
        const pitch = (Math.atan2((LOW_M + TOP_M) / 2 - EYE_M, d) * 180) / Math.PI;
        await app.js(`(Object.assign(__cables, { on: 1, v: 0, n: 0, d: ${d}, pitch: ${pitch} }), 1)`);
        await app.dataSettled(`${d} m`, { maxMs: 60_000 }).catch((x) => console.log(`  (${d} m: ${String(x).slice(0, 160)})`));
        for (const draw of ["random", "today"] as const)
          for (const v of [0, 30]) {
            await app.js(
              `(__bh.renderer.sceneryRaster.cablesAtRandom = ${draw === "random"}, Object.assign(__cables, { v: ${v}, n: ${v ? -60 : 0} }), 1)`,
            );
            await Bun.sleep(1200);
            const read: Lines[] = [];
            for (let k = 0; k < SHOTS; k++) {
              const file = `${OUT}/${d}-${draw}-${v ? "gliding" : "still"}${k ? `-${k}` : ""}.png`;
              await app.snap(file);
              const p = readPng(new Uint8Array(await Bun.file(file).arrayBuffer()));
              // (the window: 8° each side, the heights between the deck and the main cable; the capture may be at another scale than the page)
              const f = p.height / 2 / Math.tan((FOV * Math.PI) / 360);
              const y = (h: number) => p.height / 2 - f * Math.tan(Math.atan2(h - EYE_M, d) - (pitch * Math.PI) / 180);
              const half = f * Math.tan((8 * Math.PI) / 180);
              read.push(
                uprightLines(
                  p,
                  { x0: p.width / 2 - half, x1: p.width / 2 + half, y0: y(TOP_M), y1: y(LOW_M) },
                  Math.max(3, (0.3 * 15.24 * f) / d),
                ),
              );
            }
            const mean = (g: (r: (typeof read)[number]) => number) => read.reduce((a, r) => a + g(r), 0) / read.length;
            const row = {
              d,
              draw,
              v,
              lines: +mean((r) => r.count).toFixed(1),
              contrast: +mean((r) => r.contrast).toFixed(1),
              holes: +mean((r) => r.holes).toFixed(2),
              least: +Math.min(...read.map((r) => r.contrast)).toFixed(1),
              most: +Math.max(...read.map((r) => r.contrast)).toFixed(1),
            };
            rows.push(row);
            console.log(`  ${JSON.stringify(row)}`);
          }
        await app.stepDone(
          `trous ${rows
            .slice(-4)
            .map((r) => r.holes)
            .join(" / ")}`,
        );
      }
      // (the cost, by the GPU's cycles: today's draw first in each pair, then second — a drift of the machine changes sign, a cost does not)
      for (const view of COST) {
        await app.step(`coût ${view}`);
        const pitch = view === "pont" ? (Math.atan2((LOW_M + TOP_M) / 2 - EYE_M, 700) * 180) / Math.PI : -2;
        await app.js(
          `(Object.assign(__cables, { on: 1, v: 0, n: 0, d: 700, pitch: ${pitch}, heading: ${view === "pont" ? 270 : 120} }), 1)`,
        );
        await app.dataSettled(`coût ${view}`, { maxMs: 60_000 }).catch(() => {});
        await app.snap(`${OUT}/cost-${view}.png`);
        for (const first of ["today", "random"]) {
          const set = (random: boolean) => `() => (__bh.renderer.sceneryRaster.cablesAtRandom = ${random})`;
          await app.js(`(globalThis.__near = { a: ${set(first === "random")}, b: ${set(first === "today")}, times: 3 }, 1)`);
          const cost = JSON.parse(await app.js<string>(await Bun.file("tests/e2e/lib/near-cost.js").text())) as NearCost;
          // (the clock's last snapshot is written five seconds late)
          await Bun.sleep(6000);
          const { on, off } = costTold(cost);
          const pick = (o: typeof on) => ({ ms: o.ms, cycles: o.cycles, spread: o.spread });
          const row = { view, first, today: pick(first === "today" ? on : off), random: pick(first === "today" ? off : on) };
          rows.push(row);
          console.log(`  coût: ${JSON.stringify(row)}`);
        }
        await app.stepDone("lu");
      }
      writeFileSync(`${OUT}/cables.json`, JSON.stringify(rows, null, 1));
      const bad = rows.filter((r) => r.draw === "today" && ((r.holes as number) > 0.35 || (r.lines as number) < 3));
      expect(bad).toEqual([]);
      // (the witness: the reader sees the old draw's holes, from 700 m on)
      expect(rows.filter((r) => r.draw === "random" && (r.d as number) >= 700 && (r.holes as number) < 0.4)).toEqual([]);
    } finally {
      await app.close();
    }
  },
  420_000,
);
