import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { gpuTimes, passesJs } from "./lib/bridge-views";
import { readPng } from "./lib/png";
import { EARTH_SETTINGS } from "./lib/plan-views";

// PLAN-CLOTURES-PISCINES-AAA CP5–CP6 (+ CP4's cost on the mini) — class: contract. Over Hyères' detached houses from 70 m: the walls,
// fences and hedges with their gates cut in them (pillars and a leaf swung open), the cadastre's plausible boundaries where OSM maps
// none (CP6, plausible-barriers.ts: counted apart), their solids (CP5: the walker's capsule set against five real walls is blocked —
// the positive witness — and free once the barriers are off — the negative one), the pools lit at night (CP5: a share of them glows
// turquoise under a moonless sky), and their cost: the frame's GPU time and each profiled pass with everything, with OSM's alone
// (`barriersPlausibleOn` off) and without any (`barriersOn` off), the world frozen.
// What it learns: passing, the gates, the plausible barriers and the solids are there and act, the night's pools glow, and what each
// layer costs on this machine; failing, the check that broke (each collected and said at the end).
// BC_OUT: the shots and report (remote-results/barriers-cp5). Steps: 1 boot · 2 day: all, OSM alone, none (counts, cost, shots) ·
// 3 contact (with, without) · 4 the scanner's identification held (with, without: the barriers' and the pools' colours) ·
// 5 night (with, without, without again).
// Duration: ~8 min on kerr-mini (scenes rebuilt five times; Earth data from the disk).
// Done when: the four steps said, every check true, no GPU error.

const OUT = process.env.BC_OUT ?? "remote-results/barriers-cp5";
const DAY = "2026-07-10T08:30:00Z";
// (23:30 in Hyères, the Moon down: a dark night)
const NIGHT = "2026-07-10T21:30:00Z";
const V = { lat: 43.1177, lon: 6.1217, alt: 70, hdg: 30, pitch: -32 };
afterAll(stopServer);

test.skipIf(!E2E)(
  "CP5–CP6: gates, the cadastre's plausible barriers, the walls' solids, the night's lit pools, and their GPU cost",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const app = await App.boot({ hash: "scene=game:artemis", tiles: true });
    const fails: string[] = [];
    const check = (ok: boolean, what: string) => {
      if (!ok) fails.push(what);
      console.log(`  ${ok ? "✓" : "✗"} ${what}`);
    };
    const report: Record<string, unknown> = { view: V };
    let gpuErrors = -1;
    app.steps(["day: all, OSM alone, none", "contact: with, without", "scanner ident: with, without", "night: with, without"]);
    try {
      await app.js(
        `(() => { __bh.settings.vessel = "f35"; Object.assign(__bh.settings, ${EARTH_SETTINGS}, { lookProfile: "neutral", f35Invulnerable: true, motionBlur: 0, dof: false, earthPipeline: "raster", weather: "fair", showFps: true }); __bh.game.set("earthClouds", 0); return 1; })()`,
      );
      await app.waitFor(`__bh.fleet.active === "f35"`, 60_000);
      const stats = () =>
        app.js<{
          barriers: number;
          pools: number;
          gates: number;
          plausibleBarriers: number;
          cadastreTiles: number;
          barrierSolids: number;
          detailTriangles: number;
          budgetLimited: boolean;
          surveyError: string | null;
          pipeline: string;
          mount: string;
        }>(
          `(() => { const r = __bh.renderer, s = r.earthScenery.stats(); return { barriers: s.barriers, pools: s.pools, gates: s.gates, plausibleBarriers: s.plausibleBarriers, cadastreTiles: s.cadastreTiles, barrierSolids: s.barrierSolids, detailTriangles: s.detailTriangles, budgetLimited: s.budgetLimited, surveyError: s.surveyError ?? null, pipeline: r.earthPipelineNow(__bh.settings), mount: __bh.settings.shipMount }; })()`,
        );
      const ready = async (cond: string) => {
        const ok = await app.waitOptional(
          `(() => { __bh.touch(); const r = __bh.renderer, sc = r.earthScenery.stats(); return r.earthTiles.pending === 0 && r.earthTiles.orthoPending === 0 && sc.status === "ready" && !sc.pending && ${cond}; })()`,
          120_000,
        );
        if (ok === null) console.warn(`  not all in after 120 s — ${JSON.stringify(await stats())}`);
        const far = await app.waitOptional(
          `(async () => { __bh.touch(); const f = await __bh.renderer.farBuildings?.(); return !f || !f.layer || f.layer.missing === 0; })()`,
          60_000,
        );
        if (far === null) console.warn("  the far buildings' layer not whole after 60 s");
        await app.settled(120_000);
      };
      // (a lever set — the scene asked again —, its scene in, a few frames, the shot)
      const put = async (o: { all: boolean; plausible: boolean }, cond: string, file: string) => {
        await app.js(
          `(() => { __bh.renderer.barriersOn = ${o.all}; __bh.renderer.barriersPlausibleOn = ${o.plausible}; __bh.touch(); return 1; })()`,
        );
        await app.waitOptional(`(() => { __bh.touch(); return __bh.renderer.earthScenery.stats().pending; })()`, 15_000);
        await ready(cond);
        await app.js(`(() => { __bh.freeze(true); return 1; })()`);
        await app.js(
          `(async () => { const f = () => new Promise((q) => requestAnimationFrame(q)); for (let i = 0; i < 60; i++) { __bh.touch(); await f(); } return 1; })()`,
        );
        const st = await stats();
        await app.shot(file);
        return { st, px: readPng(new Uint8Array(await Bun.file(file).arrayBuffer())) };
      };
      // (the cockpit applied: a mount set while frozen is not — the world let run 0.8 s, the camera looking down, then frozen again)
      const cockpit = async (pitch: number) => {
        await app.js(
          `(() => { __bh.freeze(false); __bh.settings.shipMount = "cockpit"; __bh.refresh(); __bh.camera.viewReset(); __bh.camera.setLook(0, ${pitch}); return 1; })()`,
        );
        await Bun.sleep(800);
        await app.js(`(() => { __bh.freeze(true); __bh.camera.setLook(0, ${pitch}); return 1; })()`);
      };
      const NONE = "sc.barriers === 0 && sc.pools === 0";
      const SOME = "sc.barriers > 0 && sc.pools > 0";
      const cost = async () => {
        const g = await gpuTimes(app);
        const p = await app.js<{ passes: Record<string, number>; sum: number; w: number; h: number }>(passesJs(30));
        return { gpu: g, passes: p.passes, sum: p.sum, w: p.w, h: p.h };
      };
      // ── 1. the day: everything, OSM's alone, none
      await app.step("day: all, OSM alone, none");
      await app.js(`(() => { __bh.renderer.barriersOn = true; __bh.renderer.barriersPlausibleOn = true; return 1; })()`);
      // (rule 13: frozen before it is placed — its cockpit set by ten steps of the frozen clock —, frozen while the world loads)
      await app.js(
        `(() => { __bh.freeze(true); __bh.game.setDate("${DAY}"); __bh.game.flyAt(${V.lat}, ${V.lon}, ${V.alt}, ${V.hdg}, 0); __bh.settings.shipMount = "cockpit"; for (let i = 0; i < 10; i++) __bh.step(1 / 30); __bh.refresh(); __bh.camera.viewReset(); __bh.camera.setLook(0, ${V.pitch}); document.body.classList.add("hide-ui"); return 1; })()`,
      );
      await cockpit(V.pitch);
      await ready(`${SOME} && sc.plausibleBarriers > 0`);
      await app.js(`(() => { __bh.settings.autoExposure = false; __bh.settings.exposure = __bh.renderer.autoEV; return 1; })()`);
      const all = await put({ all: true, plausible: true }, `${SOME} && sc.plausibleBarriers > 0`, `${OUT}/day-all.png`);
      const allCost = await cost();
      console.log(`  all: ${JSON.stringify(all.st)} — GPU p50 ${allCost.gpu.p50} ms`);
      check(all.st.gates > 0, `gates cut in their lines (${all.st.gates})`);
      check(
        all.st.plausibleBarriers > 0 && all.st.cadastreTiles > 0,
        `the cadastre's plausible barriers (${all.st.plausibleBarriers}, ${all.st.cadastreTiles} tiles)`,
      );
      check(all.st.barrierSolids > 0, `the barriers' solids (${all.st.barrierSolids} pieces)`);
      check(all.st.pipeline === "raster" && all.st.mount === "cockpit", `raster, cockpit (${all.st.pipeline}, ${all.st.mount})`);
      const osm = await put({ all: true, plausible: false }, `${SOME} && sc.plausibleBarriers === 0`, `${OUT}/day-osm.png`);
      const osmCost = await cost();
      console.log(`  OSM alone: ${JSON.stringify(osm.st)} — GPU p50 ${osmCost.gpu.p50} ms`);
      check(
        osm.st.plausibleBarriers === 0 && osm.st.barriers < all.st.barriers,
        `OSM's alone: fewer lines (${osm.st.barriers} < ${all.st.barriers})`,
      );
      const none = await put({ all: false, plausible: true }, NONE, `${OUT}/day-none.png`);
      const noneCost = await cost();
      console.log(`  none: GPU p50 ${noneCost.gpu.p50} ms`);
      check(none.st.barriers === 0 && none.st.barrierSolids === 0, "none: no barrier, no solid");
      // (each pass's difference, with everything against none)
      const delta: Record<string, number> = {};
      for (const k of new Set([...Object.keys(allCost.passes), ...Object.keys(noneCost.passes)]))
        delta[k] = +((allCost.passes[k] ?? 0) - (noneCost.passes[k] ?? 0)).toFixed(3);
      report.day = { all: { ...all.st, cost: allCost }, osm: { ...osm.st, cost: osmCost }, none: { ...none.st, cost: noneCost }, delta };
      await app.stepDone(
        `${all.st.barriers} lignes (${all.st.plausibleBarriers} du cadastre), ${all.st.gates} portails ; GPU p50 ${allCost.gpu.p50} / ${osmCost.gpu.p50} / ${noneCost.gpu.p50} ms`,
      );
      // ── 2. contact: the walker's capsule set against real walls — blocked with them, free without
      await app.step("contact: with, without");
      const probe = (pts: string) =>
        app.js<{ n: number; blocked: number; pts?: number[][]; err?: string }>(`(() => {
          const C = __bh.renderer.earthScenery.contact;
          if (!C) return { n: 0, blocked: 0, err: "no contact" };
          const F = C.enu;
          const ecef = (x, y, z) => [0, 1, 2].map((i) => F.origin[i] + F.east[i] * x + F.north[i] * y + F.up[i] * z);
          let pts = ${pts};
          if (!pts) {
            if (!C.walls) return { n: 0, blocked: 0, err: "no walls" };
            // (five tall, thick pieces at least 15 m from each other: five walls, not five pieces of one)
            const far = [];
            for (const w of C.walls.near(0, 0, 500)) {
              if (!(w.top - w.bottom > 1.9 && w.half > 0.08)) continue;
              const m = [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2, w.bottom + 0.6];
              if (far.every((q) => Math.hypot(q[0] - m[0], q[1] - m[1]) >= 15)) far.push(m);
              if (far.length === 5) break;
            }
            pts = far;
          }
          let blocked = 0;
          for (const p of pts) if (C.at(ecef(p[0], p[1], p[2]), 0.3, 1.8, 0.25).blocked) blocked++;
          return { n: pts.length, blocked, pts };
        })()`);
      await put({ all: true, plausible: true }, `${SOME} && sc.plausibleBarriers > 0`, `${OUT}/contact-with.png`);
      const withW = await probe("null");
      check(
        withW.n >= 3 && withW.blocked >= withW.n - 1,
        `the capsule against ${withW.n} walls blocked ${withW.blocked}${withW.err ? ` (${withW.err})` : ""}`,
      );
      await put({ all: false, plausible: true }, NONE, `${OUT}/contact-without.png`);
      const without = await probe(JSON.stringify(withW.pts ?? []));
      check(without.n === withW.n && without.blocked <= 1, `the same ${without.n} places without the barriers: blocked ${without.blocked}`);
      report.contact = { with: withW, without };
      await app.stepDone(`avec : ${withW.blocked}/${withW.n} bloqués ; sans : ${without.blocked}/${without.n}`);
      // ── 3. the scanner's identification held: the barriers in their colour (periwinkle), the pools in theirs (aqua) — counted
      //  with against without the barriers, pixel by pixel (scanner.wgsl identClass, from the visibility's leaf)
      await app.step("scanner ident: with, without");
      await app.js(`(__bh.freeze(true), __bh.scanner.hold(true, "ident"), 1)`);
      const sOn = await put({ all: true, plausible: true }, `${SOME} && sc.plausibleBarriers > 0`, `${OUT}/scan-with.png`);
      const sOff = await put({ all: false, plausible: true }, NONE, `${OUT}/scan-without.png`);
      await app.js(`(__bh.scanner.stop(), 1)`);
      // (a barrier's tint: blue over red over green; a pool's: green and blue alike, both well over red)
      const isBarrier = (r: number, g: number, b: number) => b > g + 40 && r > g + 10 && b > r + 20;
      const isPool = (r: number, g: number, b: number) => g > r + 60 && b > r + 50 && Math.abs(g - b) < 40;
      const tint = (p: { data: Uint8Array; channels: number; width: number; height: number }, q: { data: Uint8Array }) => {
        let bar = 0,
          pool = 0,
          barQ = 0;
        const d = p.data,
          e = q.data,
          c = p.channels;
        for (let i = c * p.width * Math.round(p.height / 10); i + 2 < d.length && i + 2 < e.length; i += c) {
          const on = [d[i]!, d[i + 1]!, d[i + 2]!] as const,
            off = [e[i]!, e[i + 1]!, e[i + 2]!] as const;
          if (isBarrier(...on) && !isBarrier(...off)) bar++;
          if (isBarrier(...off)) barQ++;
          if (isPool(...on) && !isPool(...off)) pool++;
        }
        return { bar, pool, barWithout: barQ };
      };
      const sc = tint(sOn.px, sOff.px);
      check(
        sc.bar > Math.max(300, 3 * sc.barWithout),
        `scanner: ${sc.bar} pixels in the barriers' colour with them, ${sc.barWithout} without`,
      );
      check(sc.pool > 100, `scanner: ${sc.pool} pixels turned the pools' colour`);
      report.scanner = sc;
      await app.stepDone(`${sc.bar} pixels « murs, clôtures, haies », ${sc.pool} « piscine » ; ${sc.barWithout} sans`);
      // ── 4. night: the pools lit
      await app.step("night: with, without");
      // (an outside view looking down over the craft — the cockpit's panel hides the gardens — set while the world runs, then frozen)
      await app.js(
        `(() => { __bh.freeze(false); __bh.game.setDate("${NIGHT}"); __bh.settings.autoExposure = true; __bh.settings.shipMount = "around"; Object.assign(__bh.camera.outside, { yaw: 0, pitch: 45, dist: 35 }); __bh.refresh(); return 1; })()`,
      );
      await Bun.sleep(1000);
      await app.js(`(() => { __bh.freeze(true); return 1; })()`);
      await app.js(`new Promise((q) => setTimeout(q, 1500))`);
      await app.js(`(() => { __bh.settings.autoExposure = false; __bh.settings.exposure = __bh.renderer.autoEV; return 1; })()`);
      const nOn = await put({ all: true, plausible: true }, SOME, `${OUT}/night-with.png`);
      const nOff = await put({ all: false, plausible: true }, NONE, `${OUT}/night-without.png`);
      const nOff2 = await put({ all: false, plausible: true }, NONE, `${OUT}/night-without2.png`);
      // (the turquoise glow, read as a difference: pixels whose green and blue rose by 25 over the same image without the barriers,
      //  their red by less than half that — counted with against without, and without against without again (the noise, A/A))
      //  (the top tenth left out: the frame-rate meter's figures change from one shot to the next)
      const glow = (p: { data: Uint8Array; channels: number; width: number; height: number }, q: { data: Uint8Array }) => {
        let n = 0;
        const d = p.data,
          e = q.data,
          c = p.channels;
        for (let i = c * p.width * Math.round(p.height / 10); i + 2 < d.length && i + 2 < e.length; i += c) {
          const r = d[i]! - e[i]!,
            g = d[i + 1]! - e[i + 1]!,
            b = d[i + 2]! - e[i + 2]!;
          if (g > 25 && b > 25 && r < Math.min(g, b) / 2) n++;
        }
        return n;
      };
      const g1 = glow(nOn.px, nOff.px),
        g0 = glow(nOff2.px, nOff.px);
      check(g1 > Math.max(200, 3 * g0), `the night's lit pools: ${g1} pixels turned turquoise with them, ${g0} without again (A/A)`);
      const mount = await app.js<string>(`__bh.settings.shipMount`);
      console.log(`  night: mount ${mount}`);
      report.night = { with: g1, aa: g0, mount };
      await app.stepDone(`${g1} pixels devenus turquoise avec, ${g0} en A/A`);
      gpuErrors = await app.js<number>(`__bh.renderer.gpuErrors`);
    } finally {
      await app
        .js(
          `(() => { __bh.freeze(false); __bh.settings.shipMount = "cockpit"; __bh.renderer.barriersOn = true; __bh.renderer.barriersPlausibleOn = true; __bh.settings.autoExposure = true; __bh.settings.exposure = 0; return 1; })()`,
        )
        .catch(() => 0);
      report.gpuErrors = gpuErrors;
      report.fails = fails;
      await Bun.write(`${OUT}/report.json`, JSON.stringify(report, null, 1));
      await app.close();
    }
    expect(fails).toEqual([]);
    expect(gpuErrors).toBe(0);
  },
  25 * 60_000,
);
