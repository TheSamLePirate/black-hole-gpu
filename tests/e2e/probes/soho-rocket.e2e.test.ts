import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "../lib/app";

// SOHO's rocket, looked at (docs/PLAN-SOHO-AAA.md SO9c) — class: probe-perf, by hand: standing on its pad, its emblem, its engines, then each thing it
// lets go, at the instants of its flight; the visit's own light on it (the launch was by night).
// What it learns: passing, the rocket's mesh is drawn at each instant, with the parts it then has; failing, the instant that is not.
// Shots in remote-results/soho-rocket/. Duration: ~40 s.
const OUT = process.env.SOHO_OUT ?? "remote-results/soho-rocket";
const T0 = Date.parse("1995-12-02T08:08:00.859Z");
/** seconds from the lift-off, the eye (az from the umbilicals' side to the emblem's), how far, what about (stations as x), the parts there */
const SHOTS: [string, number, number, number, number, number, number, number][] = [
  // name, t, az, el, dist, about x, fov, parts
  ["1-debout", -60, 62, 3, 62, -14, 48, 8],
  ["2-embleme", -60, 84, 2, 13, -0.5, 48, 8],
  ["3-centaur", -60, 58, 0, 15, -6.5, 48, 8],
  ["4-moteurs", -60, 70, -14, 17, -31, 50, 8],
  ["5-dessous", 40, 40, -62, 15, -35, 50, 8],
  ["6-castors", 76.2, 30, 8, 70, -22, 50, 8],
  ["7-bloc", 172.4, 80, 6, 60, -26, 50, 6],
  ["8-coiffe", 221.8, 18, 12, 36, -4, 50, 4],
  ["9-etage", 284, 60, 20, 60, -18, 50, 1],
];
describe.skipIf(!E2E)("SOHO's rocket", () => {
  let app: App;
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ hash: "scene=game:artemis", width: 1440, height: 900 });
    await app.waitFor("__bh.camera.piloting", 60_000);
  }, 120_000);
  afterAll(async () => {
    await app?.close();
    stopServer();
  });
  test("drawn at each instant of its flight", async () => {
    await app.js(`(__bh.soho.tour.start("departure"), 1)`);
    await app.waitFor("__bh.soho.tour.state().on && __bh.soho.loaded() && __bh.renderer.soho.ready", 40_000);
    const bad: string[] = [];
    for (const [name, t, az, el, dist, x, fov, parts] of SHOTS) {
      const why = await app.js(
        `(async()=>{const T=__bh.soho.tour,w=await T.goDate(${T0 + t * 1e3});T.visit.host.pace(0);Object.assign(T.visit.free,{az:${az},el:${el},dist:${dist},fov:${fov},about:[${x},0,0]});return w})()`,
      );
      if (why) bad.push(`${name}: ${why}`);
      await app.waitFor("__bh.renderer.soho.launcherReady", 30_000);
      await app.js(`(async()=>{const f=()=>new Promise(r=>requestAnimationFrame(r));for(let i=0;i<45;i++) await f();return 1})()`);
      const s = await app.js<{ rect: number[]; triangles: number; n: number; ms: number }>(
        `({rect:__bh.renderer.soho.rect,triangles:__bh.renderer.soho.stats.triangles,n:__bh.soho.rocket()?.parts.length??0,ms:Date.parse(__bh.soho.tour.state().utc)})`,
      );
      console.log(`  ${name}: T${((s.ms - T0) / 1e3).toFixed(1)} s, ${s.n} parts, ${Math.round(s.triangles)} triangles, box ${s.rect}`);
      if (!(s.rect[2]! > 60) || s.n !== parts) bad.push(`${name}: ${s.n} parts, box ${s.rect}`);
      await app.shot(`${OUT}/${name}.png`);
    }
    expect(bad).toEqual([]);
    expect(app.cdp.errors).toEqual([]);
  }, 120_000);
});
