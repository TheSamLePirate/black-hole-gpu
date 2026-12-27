import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "../lib/app";

// SOHO's rocket and its launch, looked at (docs/PLAN-SOHO-AAA.md SO9c, SO9d) — class: probe-perf, by hand: the rocket (its emblem, its engines, each
// thing it lets go) at the instants of its flight; then pad 36B, the lift-off by night, the climb, as NASA's photographers stood.
// What it learns: passing, the rocket's mesh is drawn at each instant with the parts it then has, the pad's are all there, the flames' effects run,
// nothing is said to the console; failing, the instant that is not. The pictures are for the eye.
// The chapter itself, played — the middle of each shot skipped, whole (two minutes and a half) with SOHO_WHOLE=1 —: -t "visit". Their cost (the whole frame's GPU time, alternated): -t "cost:".
// One of them alone: -t "rocket:", -t "launch:", -t "visit:", -t "cost:". Shots in remote-results/soho-rocket/. Duration: ~40 s each.
const OUT = process.env.SOHO_OUT ?? "remote-results/soho-rocket";
const T0 = Date.parse("1995-12-02T08:08:00.859Z");
/** a name, seconds from the lift-off, the eye: az from the umbilicals' side to the emblem's, el, how far, what about [m, the probe's x (y, z)], its
 *  field, the rocket's parts there then */
type Shot = [string, number, number, number, number, number | [number, number, number], number, number];
const ROCKET: Shot[] = [
  ["1-debout", -60, 62, 3, 62, -14, 48, 8],
  ["2-embleme", -60, 84, 2, 13, -0.5, 48, 8],
  ["3-centaur", -60, 58, 0, 15, -6.5, 48, 8],
  ["4-moteurs", -60, 70, -8, 17, -31, 50, 8],
  ["5-dessous", 40, 40, -62, 15, -35, 50, 8],
  ["6-castors", 76.2, 30, 8, 70, -22, 50, 8],
  ["7-bloc", 172.4, 80, 6, 60, -26, 50, 6],
  ["8-coiffe", 221.8, 18, 12, 36, -4, 50, 4],
  ["9-etage", 284, 60, 20, 60, -18, 50, 1],
];
const LAUNCH: Shot[] = [
  ["a-pas", -60, 72, 1, 105, [-14, 0, 4], 44, 8],
  ["b-tour", -60, 84, 3, 44, [-12, 0, 11], 48, 8],
  ["c-massif", -60, 130, 10, 48, [-34, 0, 0], 50, 8],
  ["d-site", -60, 60, 28, 330, [-30, 0, -20], 50, 8],
  ["e-allumage", -1.2, 80, 0, 95, [-20, 0, 0], 48, 8],
  ["f-envol", 2.6, 84, -5, 110, [-14, 0, 5], 50, 8],
  ["g-derriere", 2.6, 18, -4, 120, [-12, 0, 0], 50, 8],
  ["h-nuage", 6, 96, -13, 260, [-30, 0, 0], 60, 8],
  ["i-montee", 30, 60, -25, 220, [-60, 0, 0], 50, 8],
  ["j-castors", 66, 40, -10, 160, [-50, 0, 0], 50, 8],
  ["k-kerosene", 150, 60, 5, 200, [-60, 0, 0], 50, 6],
];
describe.skipIf(!E2E)("SOHO", () => {
  let app: App;
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ hash: "scene=game:artemis", width: 1440, height: 900 });
    await app.waitFor("__bh.camera.piloting", 60_000);
    await app.js(`(__bh.soho.tour.start("departure"), 1)`);
    await app.waitFor("__bh.soho.tour.state().on && __bh.soho.loaded() && __bh.renderer.soho.ready", 40_000);
  }, 120_000);
  afterAll(async () => {
    await app?.close();
    stopServer();
  });
  const frames = (n: number) =>
    app.js(`(async()=>{const f=()=>new Promise(r=>requestAnimationFrame(r));for(let i=0;i<${n};i++) await f();return 1})()`);
  const shoot = async (shots: Shot[], pad: boolean) => {
    const bad: string[] = [];
    for (const [name, t, az, el, dist, x, fov, parts] of shots) {
      // (a frame that throws: nothing after it is worth a picture)
      if (app.cdp.errors.length) break;
      const why = await app.js(
        `(async()=>{const T=__bh.soho.tour,w=await T.goDate(${T0 + t * 1e3});T.visit.host.pace(0);Object.assign(T.visit.free,{az:${az},el:${el},dist:${dist},fov:${fov},about:${JSON.stringify(typeof x === "number" ? [x, 0, 0] : x)}});return w})()`,
      );
      if (why) bad.push(`${name}: ${why}`);
      await app.waitFor("__bh.renderer.soho.launcherReady", 30_000);
      if (pad && t < 60) {
        await app.waitFor(`__bh.renderer.combatOthers.filter(o=>o.id.startsWith("lc36")&&__bh.renderer.ship.has(o.id)).length>=7`, 40_000);
        await app.waitFor("__bh.renderer.ship.families.get('pad')?.pipe", 40_000);
      }
      if (pad && t > -2) await app.waitFor("__bh.renderer.launchFxRenderer?.ready", 40_000);
      await frames(45);
      const s = await app.js<{ rect: number[]; triangles: number; n: number; ms: number; fx: object | null; gpu: string }>(
        `({rect:__bh.renderer.soho.rect,triangles:__bh.renderer.soho.stats.triangles,n:__bh.soho.rocket()?.parts.length??0,ms:Date.parse(__bh.soho.tour.state().utc),fx:__bh.renderer.launchFx?{...__bh.renderer.launchFxRenderer?.stats}:null})`,
      );
      console.log(
        `  ${name}: T${((s.ms - T0) / 1e3).toFixed(1)} s, ${s.n} parts, ${Math.round(s.triangles)} triangles, box ${s.rect}, effects ${JSON.stringify(s.fx)}`,
      );
      if (!(s.rect[2]! > 60) || s.n !== parts) bad.push(`${name}: ${s.n} parts, box ${s.rect}`);
      if (pad && t > 0 && t < 200 && !s.fx) bad.push(`${name}: no flames`);
      await app.shot(`${OUT}/${name}.png`);
    }
    if (app.cdp.errors.length) console.log(`  console: ${app.cdp.errors.slice(0, 4).join("\n")}`);
    expect(bad).toEqual([]);
    expect(app.cdp.errors).toEqual([]);
  };
  test("rocket: drawn at each instant of its flight", () => shoot(ROCKET, false), 120_000);
  test("visit: its chapter played, a picture in each shot, two of the cuts", async () => {
    await app.js(`(__bh.soho.tour.start("launch"), 1)`);
    await app.waitFor(
      "__bh.renderer.soho.launcherReady && __bh.renderer.ship.families.get('pad')?.pipe && __bh.renderer.launchFxRenderer?.ready",
      40_000,
    );
    // (its meshes in: from its first shot again)
    await app.js(`(__bh.soho.tour.visit.prev(), 1)`);
    const seen: string[] = [];
    const t0 = performance.now();
    while (performance.now() - t0 < 170_000) {
      const s = await app.js<{ chapterId: string; shot: number; t: number; d: number; utc: string; sound: string; ms: number }>(
        `(()=>{const T=__bh.soho.tour,v=T.visit;return {chapterId:T.state().chapterId,shot:v.shot,t:v.t,d:v.now.d,utc:T.state().utc,sound:document.querySelector("[data-testid=soho-clock]").textContent,ms:__bh.renderer.prof?.gpuMs??0}})()`,
      );
      if (s.chapterId !== "launch") break;
      for (const k of [0.25, 0.8]) {
        const name = `v${s.shot + 1}-${k * 100}`;
        if (s.t >= k * s.d && !seen.includes(name)) {
          seen.push(name);
          console.log(`  ${name}: ${s.utc} ${s.t.toFixed(1)}/${s.d} s — ${s.sound}`);
          await app.shot(`${OUT}/${name}.png`);
          // (the middle of the shot skipped, unless it is to be played whole: SOHO_WHOLE=1)
          if (k < 0.5 && !process.env.SOHO_WHOLE)
            await app.js(
              `(()=>{const v=__bh.soho.tour.visit,s=v.now,t=0.72*s.d;if(v.t<t){v.t=t;v.host.clock(Date.parse(s.at)+t*1e3,1)}return 1})()`,
            );
        }
      }
      if (app.cdp.errors.length) break;
      await Bun.sleep(150);
    }
    if (app.cdp.errors.length) console.log(`  console: ${app.cdp.errors.slice(0, 4).join("\n")}`);
    expect(app.cdp.errors).toEqual([]);
    expect(seen.length).toBe(18);
  }, 260_000);
  test("cost: the effects, the pad, with and without, alternated", async () => {
    await app.js(`(__bh.settings.fpsCap = "off", __bh.soho.tour.start("launch"), 1)`);
    await app.waitFor(
      "__bh.renderer.soho.launcherReady && __bh.renderer.ship.families.get('pad')?.pipe && __bh.renderer.launchFxRenderer?.ready",
      40_000,
    );
    const med = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1]!;
    const out: Record<string, Record<string, number>> = {};
    // (a shot of the chapter, held at an instant of it)
    for (const [name, shot, t] of [
      ["le pas, T-90", 0, 8],
      ["l'allumage, T-1", 2, 11.4],
      ["l'envol, T+4", 3, 3],
      ["du large, T+18", 4, 6],
      ["les Castor, T+72", 5, 4],
    ] as const) {
      await app.js(
        `(()=>{const v=__bh.soho.tour.visit;v.go(0,${shot});v.toggle();v.t=${t};v.host.clock(Date.parse(v.now.at)+${t * 1e3},0);v.host.pace(0);return 1})()`,
      );
      await frames(60);
      out[name] = {};
      for (const [what, off, on] of [
        ["effets", "R.launchFxOff=true", "R.launchFxOff=false"],
        ["pas", "R.ship.debugOthers=(o)=>!o.id.startsWith('lc36')", "R.ship.debugOthers=null"],
      ] as const) {
        const g: Record<"on" | "off", number[]> = { on: [], off: [] };
        for (const v of ["on", "off", "off", "on", "on", "off"] as const)
          g[v].push(
            await app.js<number>(`(async()=>{const R=__bh.renderer;${v === "off" ? off : on};R.prof.enabled=false;const a=[],t0=performance.now();
              while(performance.now()-t0<800){__bh.touch();await new Promise(requestAnimationFrame);if(performance.now()-t0>300)a.push(__bh.game.perf({gpu:true}).gpuFrameMs)}
              ${on};return a.sort((x,y)=>x-y)[a.length>>1]})()`),
          );
        const d = med(g.on) - med(g.off);
        out[name]![what] = d;
        const all = (a: number[]) => a.map((x) => x.toFixed(1)).join(" ");
        console.log(
          `    ${name.padEnd(18)} ${what.padEnd(7)} ${med(g.on).toFixed(1)} contre ${med(g.off).toFixed(1)} ms : ${d.toFixed(1)} ms   ${all(g.on)} | ${all(g.off)}`,
        );
      }
    }
    // (no flame yet: nothing to pay — the negative witness)
    expect(Math.abs(out["le pas, T-90"]!.effets!)).toBeLessThan(1.5);
    expect(app.cdp.errors).toEqual([]);
  }, 200_000);
  test("launch: the pad, the lift-off by night, the climb", () => shoot(LAUNCH, true), 240_000);
});
