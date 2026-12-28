import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { App, E2E, stopServer } from "../lib/app";

// What the Space Shuttle costs in orbit (PLAN-NAVETTE, « Perf »): the frame's GPU time end to end (perf.gpuFrameMs), the time held, each
// view twice in a palindrome, the player's own settings but the governor's (its block held at 2, its resolution whole: left to it, the same view read 11 then 27 ms), no frame cap — the Shuttle alone, by the station, with Hubble, seen from outside
// and from the aft station, against the Ranger's in the same places; the entry's gas with and without. Class: probe-perf. ~4 min on the
// M1 Max. Learnt: which view is over its budget, and what in it.
// Duration: ~4 min (median of 2 runs that passed, Oct.–Dec. 2026).
const med = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1] ?? 0;
const ONLY = process.env.ORBIT_ONLY;

const SCENES: [scene: string, craft: string, views: [name: string, js: string][]][] = [
  [
    "Earth: docking to the ISS",
    "ranger",
    [
      ["Ranger, dehors", `S.shipMount = "around"; Object.assign(c.outside, { yaw: 150, pitch: 14, dist: 30 })`],
      ["Ranger, au siège", `S.shipMount = "cockpit"`],
    ],
  ],
  [
    "Earth: the Space Shuttle, 340 km up",
    "shuttle",
    [
      ["navette, dehors", `S.shipMount = "around"; Object.assign(c.outside, { yaw: 150, pitch: 14, dist: 45 })`],
      ["navette, au siège", `S.shipMount = "cockpit"`],
      ["navette, poste arrière", `S.shipMount = "cabin"`],
    ],
  ],
  [
    "Earth: the Space Shuttle docking to the ISS",
    "shuttle",
    [
      ["ISS à 300 m, dehors", `S.shipMount = "around"; Object.assign(c.outside, { yaw: 150, pitch: 14, dist: 45 })`],
      ["ISS, poste arrière", `S.shipMount = "cabin"`],
    ],
  ],
  [
    "Earth: the Space Shuttle and Hubble",
    "shuttle",
    [
      ["Hubble, dehors", `S.shipMount = "around"; Object.assign(c.outside, { yaw: 150, pitch: 14, dist: 45 })`],
      ["Hubble, poste arrière", `S.shipMount = "cabin"`],
      ["Hubble, caméra du coude", `S.shipMount = "armElbow"`],
    ],
  ],
];

describe.skipIf(!E2E)("the Shuttle's cost in orbit", () => {
  let app: App;
  const out: Record<string, number> = {};
  const one = () =>
    app.js<number>(`(async () => { const R = __bh.renderer; R.prof.enabled = false; const a = [], t0 = performance.now();
      while (performance.now() - t0 < 1500) { __bh.touch(); await new Promise(requestAnimationFrame); if (performance.now() - t0 > 500) a.push(__bh.game.perf({ gpu: true }).gpuFrameMs); }
      return a.sort((x, y) => x - y)[a.length >> 1]; })()`);
  const look = (js: string) =>
    app.js(`(async () => { const c = __bh.camera, S = __bh.settings; ${js}; __bh.refresh(); c.viewReset?.();
      for (let k = 0; k < 60; k++) { ${/outside/.test(js) ? js.split(";").at(-1) : ""}; __bh.step(1 / 120); await new Promise(requestAnimationFrame); } return 1; })()`);
  beforeAll(async () => {
    app = await App.boot({ hash: `scene=${encodeURIComponent(SCENES[0]![0])}`, width: 1440, height: 810, tiles: true });
    await app.waitFor(`__bh.camera.piloting`, 90_000);
  }, 200_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });
  test("each view, there and back", async () => {
    for (const [scene, craft, views] of SCENES) {
      if (ONLY && !scene.includes(ONLY)) continue;
      await app.js(
        `(() => { __bh.freeze(false); __bh.game.preset(${JSON.stringify(scene)}); Object.assign(__bh.settings, { fpsCap: "off", dynamicResolution: false, realtimeSubsampling: 2 }); return 1; })()`,
      );
      await app.waitFor(`__bh.camera.piloting && !!__bh.renderer.ship.meshes[${JSON.stringify(craft)}]`, 60_000);
      if (/Hubble/.test(scene)) await app.waitFor(`!!__bh.renderer.ship.meshes.hubble`, 60_000);
      for (const [, js] of views) await look(js);
      await app.settled(60_000).catch(() => {});
      await app.js(`(__bh.freeze(true), 1)`);
      const g: Record<string, number[]> = {};
      // (a lap thrown away: its views' programs and tiles — the first look at each cost twice the next, 26 Dec 2026)
      for (const [, js] of views) {
        await look(js);
        await one();
      }
      for (const [name, js] of [...views, ...[...views].reverse(), ...views]) {
        await look(js);
        (g[name] ??= []).push(await one());
      }
      for (const [name] of views) {
        out[name] = med(g[name]!);
        console.log(`    ${name.padEnd(28)} ${out[name]!.toFixed(1)} ms   ${g[name]!.map((x) => x.toFixed(1)).join(" ")}`);
      }
      // (its passes: on this tiled GPU a drawn one's stamp holds the frame's waits — an order of size)
      const p = await app.js<{ label: string; ms: number }[]>(`(async () => { const p = __bh.renderer.prof; p.enabled = true; p.every = 1;
        for (let k = 0; k < 40; k++) { __bh.touch(); await new Promise(requestAnimationFrame); }
        const t = p.table(); p.enabled = false; return t.sort((a, b) => b.ms - a.ms).slice(0, 9); })()`);
      console.log("      ", p.map((x) => `${x.label} ${x.ms.toFixed(1)}`).join(" · "));
    }
    // ---- the entry's gas, on and off (the figures of Mach 24 given, the craft where it is): its shock layer, its glow, its wake
    if (!ONLY || ONLY === "entry") {
      await app.js(
        `(() => { __bh.freeze(false); __bh.game.preset("Earth: the Space Shuttle, 340 km up"); Object.assign(__bh.settings, { fpsCap: "off", dynamicResolution: false, realtimeSubsampling: 2 }); return 1; })()`,
      );
      await app.waitFor(`__bh.camera.piloting && !!__bh.renderer.ship.meshes.shuttle`, 60_000);
      await app.js(`(() => { const a = (40 * Math.PI) / 180, r = __bh.renderer; window.GAS = true;
        const own = { e: r.shipReentry, p: r.shipPlasma };
        Object.defineProperty(r, "shipReentry", { configurable: true, set() {}, get: () => window.GAS ? { u: [0, -Math.sin(a), Math.cos(a)], heat: 4.9e5, shield: 1776, hull: 700, mach: 24, rho: 3e-5, glow: [1, 0.45, 0.32], time: performance.now() / 1000 } : own.e });
        Object.defineProperty(r, "shipPlasma", { configurable: true, set() {}, get: () => window.GAS ? [0, 0, 1, 0.64] : own.p }); return 1; })()`);
      for (const [name, js] of [
        ["la rentrée, à 45 m", `S.shipMount = "around"; Object.assign(c.outside, { yaw: 150, pitch: -10, dist: 45 })`],
        ["la rentrée, à 20 m", `S.shipMount = "around"; Object.assign(c.outside, { yaw: 160, pitch: -10, dist: 20 })`],
        ["la rentrée, au siège", `S.shipMount = "cockpit"`],
      ] as const) {
        await look(js);
        await app.settled(30_000).catch(() => {});
        await one();
        const v: [number[], number[]] = [[], []];
        for (const on of [1, 0, 0, 1, 1, 0, 0, 1]) {
          await app.js(`(window.GAS = ${!!on}, 1)`);
          v[on]!.push(await one());
        }
        await app.js(`(window.GAS = true, 1)`);
        out[name] = med(v[1]);
        out[`${name}, sans le gaz`] = med(v[0]);
        console.log(
          `    ${name.padEnd(28)} ${med(v[1]).toFixed(1)} ms, sans le gaz ${med(v[0]).toFixed(1)}   ${v.map((q) => q.map((x) => x.toFixed(1)).join(" ")).join(" | ")}`,
        );
      }
    }
    await Bun.write(`${process.env.ORBIT_OUT ?? "remote-results/shuttle-orbit-cost.json"}`, JSON.stringify(out, null, 1));
    expect(Object.values(out).every((x) => x > 0)).toBe(true);
  }, 500_000);
});
