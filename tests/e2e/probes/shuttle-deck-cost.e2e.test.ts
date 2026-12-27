import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "../lib/app";

// The Space Shuttle's flight deck: what it costs, against the A320's (PLAN-NAVETTE-HELICOPTERES N7). Both at the seat on Edwards' runway,
// the same light, the same image size, no cadence cap, taken in turn in one page (A B B A): the GPU's image time and its passes, the
// displays' drawing time (DisplaySet.cost), the triangles sent. The two crafts in turn share the Mac's heat: the difference is what is
// read, not the figures alone. A positive witness — the Shuttle with its triangles out of view sent too (`ship-cull` skipped) — and the
// A/A of each craft's passages.
// SDC_CRAFT=h145 (or ec130): the helicopter's instead of the Shuttle's (PLAN H4) — each from outside too.
// SDC_OUT (remote-results/<craft>-deck-cost).
// The GPU's times span the images in flight: they compare the two decks, they are not an image's period. (The passes drawn many times
// more, for their slope — ship.debugRepeat —, heated the M1 Max to a third of its speed within 3 min, 25 Dec 2026: not done.)
// Duration: ~2 min on the M1 Max.
// Done when: every passage measured, the witness seen in the triangles sent, the table written (cost.json), no page error.

const CRAFT = process.env.SDC_CRAFT ?? "shuttle";
const OUT = process.env.SDC_OUT ?? `remote-results/${CRAFT}-deck-cost`;
const VIEWS = [
  ["seat", 0, 0],
  ["panels", CRAFT === "h145" ? -25 : CRAFT === "ec130" ? 28 : 25, -35],
  ["outside", 30, 8],
] as const;
const med = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1] ?? 0;
interface M {
  gpu: number;
  raf: number;
  n: number;
  du: number;
  cull: unknown;
  t: [string, number][];
}

describe.skipIf(!E2E)("the Shuttle's flight deck: its cost against the A320's", () => {
  let app: App;
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ hash: "scene=game:artemis", width: 1440, height: 810, tiles: true });
    app.steps(["les deux postes prêts", "mesures alternées"]);
    await app.waitFor("__bh.camera.piloting", 60_000);
    await app.js(
      `(Object.assign(__bh.settings, { dynamicResolution: false, pixelRatio: 1.5, realtimeSubsampling: 1, fpsCap: "off", weather: "clear", traffic: false }), 1)`,
    );
  }, 200_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  const sit = async (craft: string) => {
    await app.js(`(__bh.settings.vessel = ${JSON.stringify(craft)}, 1)`);
    await app.waitFor(`__bh.fleet.active === ${JSON.stringify(craft)}`, 30_000);
    await app.js(`(() => { __bh.game.setDate("2026-06-21T17:30:00Z"); __bh.game.lineUp("Edwards", 600); __bh.settings.shipMount = "cockpit";
      __bh.refresh(); __bh.camera.viewReset?.(); return 1; })()`);
    await app.waitFor(`!!__bh.renderer.ship.deckOf(${JSON.stringify(craft)})`, 60_000);
    await Bun.sleep(1200);
  };
  const measure = (craft: string) =>
    app.js<M>(`(async () => { const r = __bh.renderer, p = r.prof; p.enabled = false; const a = [], f = []; let last = performance.now(); const t0 = last;
      while (performance.now() - t0 < 2000) { __bh.touch(); await new Promise(requestAnimationFrame); const t = performance.now(); f.push(t - last); last = t; a.push(__bh.game.perf({ gpu: true }).gpuFrameMs); }
      const q = (x) => x.sort((u, v) => u - v)[x.length >> 1];
      p.enabled = true; const e = p.every; p.every = 2; await new Promise((q) => setTimeout(q, 1500));
      const t = p.table(24).map((x) => [x.label, x.ms]); p.every = e; p.enabled = false;
      const D = ${craft === "a320" ? "r.a320Du" : craft === "h145" || craft === "ec130" ? "r.heliDu" : "r.shuttleDu"};
      return { gpu: q(a), raf: q(f), n: f.length, du: Object.values(D?.cost ?? {}).reduce((s, x) => s + x, 0), cull: { ...r.ship.lastCull }, t }; })()`);

  test("both at the seat, in turn", async () => {
    await app.step("les deux postes prêts");
    for (const c of ["a320", CRAFT]) {
      await sit(c);
      await app.settled(120_000);
      await app.js(`(__bh.settings.shipMount = "around", __bh.refresh(), 1)`);
      await app.settled(120_000);
      await app.dataSettled(c, { maxMs: 40_000 }).catch((e) => console.log(`  ${String(e).slice(0, 160)}`));
    }
    await app.stepDone("compilés");
    await app.step("mesures alternées");
    const out: Record<string, { gpu: number[]; raf: number[]; du: number[]; cull: unknown; pass: Record<string, number[]> }> = {};

    const take = async (key: string, craft: string) => {
      const m = await measure(craft);
      const o = (out[key] ??= { gpu: [], raf: [], du: [], cull: m.cull, pass: {} });
      o.gpu.push(m.gpu);
      o.raf.push(m.raf);
      o.du.push(m.du);
      for (const [l, x] of m.t) (o.pass[l] ??= []).push(x);
    };
    for (const [round, order] of [
      ["a320", CRAFT],
      [CRAFT, "a320"],
      ["a320", CRAFT],
      [CRAFT, "a320"],
    ].entries())
      for (const craft of order) {
        await sit(craft);
        for (const [view, yaw, pitch] of VIEWS) {
          await app.js(
            `(__bh.settings.shipMount = "${view === "outside" ? "around" : "cockpit"}", __bh.refresh(), __bh.camera.setLook(${yaw}, ${pitch}), 1)`,
          );
          await Bun.sleep(700);
          await take(`${craft} ${view}`, craft);

          if (round === 0) await app.shot(`${OUT}/${craft}-${view}.png`);
        }
        if (craft === CRAFT) {
          await app.js(`(__bh.settings.shipMount = "cockpit", __bh.refresh(), __bh.camera.setLook(${VIEWS[1][1]}, ${VIEWS[1][2]}), 1)`);
          await app.js(`(__bh.renderer.ship.debugSkip.add("ship-cull"), 1)`);
          await Bun.sleep(300);
          await take(`${CRAFT} panels, all sent (witness)`, craft);
          await app.js(`(__bh.renderer.ship.debugSkip.delete("ship-cull"), 1)`);
        }
      }
    const table = Object.fromEntries(
      Object.entries(out).map(([k, o]) => [
        k,
        {
          gpu: med(o.gpu),
          gpuAll: o.gpu,
          raf: med(o.raf),
          displaysCpu: med(o.du),
          cull: o.cull,
          passes: Object.fromEntries(
            Object.entries(o.pass)
              .map(([l, a]) => [l, +med(a).toFixed(3)] as const)
              .filter(([, x]) => x > 0.1),
          ),
        },
      ]),
    );
    await Bun.write(
      `${OUT}/cost.json`,
      JSON.stringify({ size: await app.js(`[__bh.renderer.live.width, __bh.renderer.live.height]`), table }, null, 1),
    );
    for (const [k, o] of Object.entries(table))
      console.log(
        `  ${k.padEnd(36)} GPU ${o.gpu.toFixed(1)} ms [${o.gpuAll.map((x) => x.toFixed(1)).join(" ")}] · image ${o.raf.toFixed(1)} ms · displays ${o.displaysCpu.toFixed(2)} ms · cull ${JSON.stringify(o.cull)}\n    ${Object.entries(
          o.passes,
        )
          .slice(0, 9)
          .map(([l, x]) => `${l} ${x.toFixed(2)}`)
          .join(" · ")}`,
      );
    expect(Object.keys(table).length).toBe(7);
    expect(app.cdp.errors).toEqual([]);
    await app.stepDone("table écrite");
  }, 400_000);
});
