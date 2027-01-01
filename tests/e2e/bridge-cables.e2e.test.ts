import { afterAll, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { EYE_M, FOV, M_PER_LON, outOfWindow, PLACE, pitchAt, suspenderWindow } from "./lib/bridge-window";
import { costTold, type NearCost } from "./lib/near-cost";
import { readPng } from "./lib/png";
import { type Lines, SHIMMER_MOST, shimmer, uprightLines } from "./lib/thin-lines";

// contract — A famous bridge's suspenders hold as pale whole lines where they are thinner than a pixel (Sam, 31 Dec 2026: « a certaines
// distances, il sont difficile a voir »). The Golden Gate from the bay at 300, 700, 1 500 and 3 000 m, the clock running, the camera still
// then gliding at 30 m/s: the suspenders counted against the sky, each read under its main cable, how red they are and how much of their
// length is missing, with the old draw (at random by coverage) and the one of today. BC_COST=pont,ville: what it costs, the bridge in
// view, then the town instead, by the GPU's cycles, each draw first in turn.
// BC_STAYS=normandie,normandie-loin,tancarville,millau,millau-loin: dense stays, how much they shimmer, their pictures still and gliding. BC_AT=700 keeps some; BC_OUT: the shots' folder (remote-results/bridge-cables).
// Duration: ~4 min. Done when: at each distance, still and gliding, today's lines have few holes; the old draw's many (the witness).
const OUT = process.env.BC_OUT ?? "remote-results/bridge-cables";
const AT = (process.env.BC_AT ?? "300,700,1500,3000").split(",").filter(Boolean).map(Number);
const COST = (process.env.BC_COST ?? "").split(",").filter(Boolean);
/** `fan`: where the stays are in the picture (x0, x1, y0, y1, shares of it) */
type Stay = { id: string; eye: [number, number, number]; at: [number, number, number]; fan: [number, number, number, number] };
const STAYS: Stay[] = (
  [
    { id: "normandie", eye: [49.4305, 0.2805, 60], at: [49.42843, 0.27454, 130], fan: [0.35, 0.65, 0.2, 0.6] },
    { id: "normandie-loin", eye: [49.434, 0.302, 60], at: [49.43, 0.2744, 110], fan: [0.36, 0.8, 0.5, 0.575] },
    { id: "tancarville", eye: [49.4722, 0.4705, 60], at: [49.47035, 0.46712, 85], fan: [0.35, 0.65, 0.4, 0.68] },
    { id: "millau", eye: [44.0745, 3.0165, 690], at: [44.0739, 3.0237, 690], fan: [0.35, 0.65, 0.4, 0.58] },
    { id: "millau-loin", eye: [44.0755, 3.0005, 720], at: [44.0755, 3.0233, 690], fan: [0.35, 0.65, 0.45, 0.53] },
  ] as Stay[]
).filter((s) => (process.env.BC_STAYS ?? "").split(",").includes(s.id));
const SHOTS = 5;
const W = 1280,
  H = 720;
/** the most of a suspender's length today's draw may miss; the least the old one must be seen to miss from 1 500 m on (the witness). Set
 *  on 1 Jan 2027 from the pictures of that day read again under the cable (today's 0–3 %, the old 30–50 %), before the run that tries them */
const HOLES_MOST = 0.1,
  WITNESS_LEAST = 0.25;
afterAll(stopServer);
/** the place's data in, its scenery drawn: asked right after a jump, « settled » is still the place before's, its scenery not made yet */
const settled = async (app: App, label: string, o: { maxMs: number }) => {
  await app.waitFor(`!!__bh.renderer.sceneryRaster && __bh.renderer.earthScenery.stats().status === "ready"`, 90_000);
  await Bun.sleep(1000);
  await app.dataSettled(label, o);
};

test.skipIf(!E2E)(
  "the Golden Gate's suspenders, thinner than a pixel: whole lines",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const app = await App.boot({ width: W, height: H, lang: "fr", hash: "scene=game:artemis", tiles: true });
    const rows: Record<string, unknown>[] = [],
      astray: string[] = [],
      ways: Record<string, unknown>[] = [];
    try {
      app.steps([...AT.map((d) => `${d} m`), ...STAYS.map((s) => s.id), ...COST.map((v) => `coût ${v}`)]);
      await app.waitFor("__bh.camera.piloting", 60_000);
      await app.js(`(() => {
        Object.assign(__bh.settings, { autosave: false, sound: false, showFps: false, traffic: false, seaLife: false, earthPipeline: "raster", weather: "clear", earthClouds: 0, dof: false, motionBlur: 0, earthScenery: "high", dynamicResolution: false });
        __bh.renderer.debugSkipShip = true; document.body.classList.add("hide-ui"); __bh.game.setDate("2026-06-21T18:30:00Z"); __bh.refresh();
        // the eye, d metres east of the bridge, gliding north at v m/s
        globalThis.__cables = { v: 0, t: 0, d: 300 };
        const go = (now) => { const C = __cables, dt = C.t ? (now - C.t) / 1000 : 0; C.t = now; C.n = (C.n ?? 0) + C.v * dt;
          if (C.eye) C.eye(C.n);
          else if (C.on) { const lat = ${PLACE.lat} + C.n / 111320, lon = ${PLACE.lon} + C.d / ${M_PER_LON};
            __bh.film.eye(lat, lon, ${EYE_M} + __bh.sys.geoid(lat, lon), C.heading ?? 270, C.pitch, ${FOV}, 0, "earth"); __bh.touch(); }
          requestAnimationFrame(go); };
        requestAnimationFrame(go); return 1; })()`);
      for (const d of AT) {
        await app.step(`${d} m`);
        const pitch = pitchAt(d);
        await app.js(`(Object.assign(__cables, { on: 1, v: 0, n: 0, d: ${d}, pitch: ${pitch} }), 1)`);
        await settled(app, `${d} m`, { maxMs: 60_000 }).catch((x) => console.log(`  (${d} m: ${String(x).slice(0, 160)})`));
        for (const draw of ["random", "today"] as const)
          for (const v of [0, 30]) {
            const read: Lines[] = [];
            for (let k = 0; k < SHOTS; k++) {
              // (gliding, each shot from the same start after the same way: five in a row went up to 200 m north on the M1 Max)
              if (v || !k) {
                await app.js(
                  `(__bh.renderer.sceneryRaster.cablesAtRandom = ${draw === "random"}, Object.assign(__cables, { v: ${v}, n: ${v ? -60 : 0} }), 1)`,
                );
                await Bun.sleep(1200);
              }
              const file = `${OUT}/${d}-${draw}-${v ? "gliding" : "still"}${k ? `-${k}` : ""}.png`;
              const from = await app.js<number>("__cables.n");
              await app.snap(file);
              const to = await app.js<number>("__cables.n");
              const p = readPng(new Uint8Array(await Bun.file(file).arrayBuffer()));
              // (the capture may be at another scale than the page)
              const w = suspenderWindow(d, from, to, p.width, p.height);
              const out = outOfWindow(d, from, to, w.read);
              if (out) astray.push(`${file.split("/").pop()} : ${out}`);
              read.push(uprightLines(p, w, w.apart));
              ways.push({ file: file.split("/").pop(), from: +from.toFixed(1), to: +to.toFixed(1), read: +w.read.toFixed(2) });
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
      // (dense stays: no moiré, no shimmer — how much each pixel of the fan changes from one image to the next, the camera still; pictures gliding)
      for (const s of STAYS) {
        await app.step(s.id);
        const mLon = 111_320 * Math.cos((s.eye[0] * Math.PI) / 180);
        const e = (s.at[1] - s.eye[1]) * mLon,
          n = (s.at[0] - s.eye[0]) * 111_320;
        const heading = (Math.atan2(e, n) * 180) / Math.PI,
          pitch = (Math.atan2(s.at[2] - s.eye[2], Math.hypot(e, n)) * 180) / Math.PI;
        await app.js(`(() => { __bh.game.setDate("2026-06-21T08:30:00Z"); const C = __cables; C.on = 0; C.v = C.n = 0;
          C.eye = (n) => { const lat = ${s.eye[0]} + n / 111320, lon = ${s.eye[1]}; __bh.film.eye(lat, lon, ${s.eye[2]} + __bh.sys.geoid(lat, lon), ${heading}, ${pitch}, ${FOV}, 0, "earth"); __bh.touch(); };
          return 1; })()`);
        await settled(app, s.id, { maxMs: 60_000 }).catch((x) => console.log(`  (${s.id}: ${String(x).slice(0, 160)})`));
        for (const draw of ["random", "today"] as const)
          for (const v of [0, 30]) {
            await app.js(
              `(__bh.renderer.sceneryRaster.cablesAtRandom = ${draw === "random"}, Object.assign(__cables, { v: ${v}, n: ${v ? -60 : 0} }), 1)`,
            );
            await Bun.sleep(1200);
            const seen = [];
            for (let k = 0; k < SHOTS; k++) {
              const file = `${OUT}/${s.id}-${draw}-${v ? "gliding" : "still"}${k ? `-${k}` : ""}.png`;
              await app.snap(file);
              seen.push(readPng(new Uint8Array(await Bun.file(file).arrayBuffer())));
            }
            if (v) continue;
            const row = {
              stays: s.id,
              draw,
              shimmer: +shimmer(seen, { x0: s.fan[0], x1: s.fan[1], y0: s.fan[2], y1: s.fan[3] }).toFixed(2),
            };
            rows.push(row);
            console.log(`  ${JSON.stringify(row)}`);
          }
        await app.js("(__cables.eye = null, 1)");
        await app.stepDone("vu");
      }
      // (the cost, by the GPU's cycles: today's draw first in each pair, then second — a drift of the machine changes sign, a cost does not)
      for (const view of COST) {
        await app.step(`coût ${view}`);
        const pitch = view === "pont" ? pitchAt(700) : -2;
        await app.js(
          `(Object.assign(__cables, { on: 1, v: 0, n: 0, d: 700, pitch: ${pitch}, heading: ${view === "pont" ? 270 : 120} }), 1)`,
        );
        await settled(app, `coût ${view}`, { maxMs: 60_000 }).catch(() => {});
        await app.snap(`${OUT}/cost-${view}.png`);
        // (a pair not kept first: a view just reached costs up to 1 ms more, whatever the draw — the code before, against itself, 31 Dec 2026)
        await app.js("(globalThis.__near = { a: () => 0, b: () => 0, times: 1 }, 1)");
        await app.js(await Bun.file("tests/e2e/lib/near-cost.js").text());
        for (const first of ["today", "random"]) {
          const set = (random: boolean) => `() => (__bh.renderer.sceneryRaster.cablesAtRandom = ${random})`;
          await app.js(`(globalThis.__near = { a: ${set(first === "random")}, b: ${set(first === "today")}, times: 3 }, 1)`);
          const cost = JSON.parse(await app.js<string>(await Bun.file("tests/e2e/lib/near-cost.js").text())) as NearCost;
          // (the clock's last snapshot is written five seconds late)
          for (let k = 0; k < 6; k++) await Bun.sleep(1000);
          const { on, off } = costTold(cost);
          const pick = (o: typeof on) => ({ ms: o.ms, cycles: o.cycles, spread: o.spread });
          const row = { view, first, today: pick(first === "today" ? on : off), random: pick(first === "today" ? off : on) };
          rows.push(row);
          console.log(`  coût: ${JSON.stringify(row)}`);
        }
        await app.stepDone("lu");
      }
      writeFileSync(`${OUT}/cables.json`, JSON.stringify(rows, null, 1));
      writeFileSync(`${OUT}/ways.json`, JSON.stringify(ways, null, 1));
      expect(astray).toEqual([]);
      const bad = rows.filter((r) => r.draw === "today" && ((r.holes as number) > HOLES_MOST || (r.lines as number) < 3));
      expect(bad).toEqual([]);
      // (stays that hold still: no more than 3 levels in 255 from an image to the next. Until 1 Jan 2027 also no more than a quarter over the
      // old draw's: Millau at 2 km broke it, 1.3 → 2.4, where its stays went from scattered dots to a whole fan — next to nothing drawn hardly
      // changes, and the rule rewarded it. Left out with the coordinator's agreement; the witness: tests/thin-lines.test.ts. Gliding: not measured)
      expect(rows.filter((r) => r.stays && r.draw === "today" && !((r.shimmer as number) <= SHIMMER_MOST)).map((r) => r.stays)).toEqual([]);
      // (the witness: the reader sees the old draw's holes, from 1 500 m on)
      expect(rows.filter((r) => r.draw === "random" && (r.d as number) >= 1500 && (r.holes as number) < WITNESS_LEAST)).toEqual([]);
    } finally {
      await app.close();
    }
  },
  420_000,
);
