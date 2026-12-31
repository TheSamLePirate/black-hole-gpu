import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// contract — the rail of a long wait in the real page (PLAN-REGLAGES-MACHINES RM11, Sam's D17, 16 Dec 2026: « des rails dans le
// moteur »). A long wait made real: the scene's kernels taken as missing (__bh.loads.missKernels — stage 0 stands in, the world not
// shown, as a cold compile). In two journeys of the map's long waits:
// - an F-35 flown over Edwards, its view the chase: the cockpit taken (C3), then the rail — the head turned slowly on its mount
//   (shipLookYaw/Pitch), the flight frozen (D7: its time still), the craft's place unmoved; the wait over, the look eased back to
//   where it was and the chase given back;
// - the free camera over the Earth from orbit: the view turned in place (yaw, pitch), its place unmoved, eased back after.
// Its witnesses (rule 3): negative — a hitch (0.8 s of kernels missing) moves nothing; positive — the player's own look during the
// rail (a real drag of the mouse): the rail yields, the view stays theirs after the wait (nothing given back over it).
// What it learns: passing, a long wait in these journeys shows a living, slow look over what is there, and gives the view back;
// failing, which rule: no rail, a jump, the simulation or the camera's place moved, the view not given back, the player overruled.
// Done when: both journeys roll, return and give back; the hitch idle; the player's turn kept; 0 GPU error. Duration: ~1.5 min.

const OUT = "remote-results/wait-rail";
const KERNELS_IN =
  "(() => { const c = __bh.renderer.frameCompleteness(); return c.complete && c.standIns.length === 0 && !__bh.renderer.skyWaiting && __bh.renderer.sceneFresh; })()";

/** a sample of the rail's state and what it turns, the flight's time, the camera's place — the free camera's view read where it is
 *  drawn from (camera.viewSettings: the spectator's own when it is out) */
const SAMPLE = `(() => { const s = __bh.settings, vs = __bh.camera.viewSettings(), r = __bh.loads.waitRail(), v = __bh.loads.waitView(), c = __bh.camera.geoNow?.();
  return { t: performance.now(), phase: r.phase, channel: r.channel, view: v.phase, mount: s.shipMount, look: [s.shipLookYaw, s.shipLookPitch],
    yp: [vs.yaw, vs.pitch], sim: __bh.time(), at: c ? [c.lat, c.lon, c.alt] : null, stage0: __bh.loads.stage0().now,
    anim: __bh.camera.mountAnim ? __bh.camera.mountAnim.t : null, drawnMount: __bh.camera.lastMount ?? null, mode: __bh.mode.get(),
    spectating: __bh.camera.spectating, piloting: __bh.camera.piloting }; })()`;
interface Sample {
  t: number;
  phase: string;
  channel: string;
  view: string;
  mount: string;
  look: [number, number];
  yp: [number, number];
  sim: number;
  at: [number, number, number] | null;
  stage0: boolean;
  /** the blend between two mounts under way (its 0…1), null: none; the mount the camera last stepped to */
  anim: number | null;
  drawnMount: string | null;
}

const dyaw = (a: number, b: number) => ((((a - b + 180) % 360) + 360) % 360) - 180;

describe.skipIf(!E2E)("the rail of a long wait: a slow look over what is there, the view given back", () => {
  let app: App;
  const report: Record<string, unknown> = {};
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1280, height: 800, hash: "scene=game:artemis", tiles: false });
    await app.waitFor("__bh.camera.piloting", 60_000);
    await app.waitFor("__bh.loads.stage0().ready", 30_000);
  }, 120_000);
  afterAll(() => {
    writeFileSync(`${OUT}/report.json`, `${JSON.stringify(report, null, 1)}\n`);
    app?.close();
    stopServer();
  });

  /** `ms` of kernels missing, sampled each 100 ms until the rail is idle again (or `capMs`); a shot each `shotEvery` samples */
  const wait = async (name: string, ms: number, capMs: number, during?: (k: number) => Promise<void>) => {
    await app.js(`(__bh.loads.missKernels(${ms}), true)`);
    const out: Sample[] = [];
    const t0 = Date.now();
    for (let k = 0; Date.now() - t0 < capMs; k++) {
      await Bun.sleep(100);
      out.push(await app.js<Sample>(SAMPLE));
      if (k === 25 || k === 45 || k === 65) await app.shot(`${OUT}/${name}-${k}.png`);
      await during?.(k);
      const last = out.at(-1)!;
      if (Date.now() - t0 > ms + 400 && last.phase === "idle" && !last.stage0) break;
    }
    return out;
  };

  test("an F-35 flown: the cockpit taken, the head turned slowly, the flight frozen, the look and the chase given back", async () => {
    await app.js(`(() => { __bh.freeze(true); __bh.game.setDate("2026-06-21T18:00:00Z"); __bh.settings.vessel = "f35";
      __bh.settings.flightMode = "plane"; __bh.settings.wind = 0; for (let i = 0; i < 5; i++) __bh.step(1 / 30);
      __bh.game.flyAt(34.905, -117.884, 900, 90, 200); for (let i = 0; i < 10; i++) __bh.step(1 / 30); __bh.freeze(false);
      __bh.settings.shipMount = "chase"; __bh.refresh(); __bh.camera.viewReset(); return 1; })()`);
    await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
    if ((await app.waitOptional(KERNELS_IN, 60_000)) === null) console.log("  kernels not all in at 60 s");
    await Bun.sleep(1500);
    await app.shot(`${OUT}/f35-0-before.png`);
    const before = await app.js<Sample>(SAMPLE);
    const s = await wait("f35", 8000, 14_000);
    const rolling = s.filter((x) => x.phase === "rolling");
    const yaws = rolling.map((x) => dyaw(x.look[0], before.look[0]));
    // (its speed [deg/s] between samples — a sample's gap is longer across a shot: the turn judged by its rate, not by its step —, on
    // the same mount: the chase given back 300 ms after the world, the rail's return not over, resets the look — the mounts' own
    // blend eases that change, not the rail)
    const steps = s
      .slice(1)
      .filter((x, k) => x.drawnMount === s[k]!.drawnMount && x.mount === s[k]!.mount)
      .map((x) => {
        const p = s[s.indexOf(x) - 1]!;
        return Math.hypot(dyaw(x.look[0], p.look[0]), x.look[1] - p.look[1]) / ((x.t - p.t) / 1000);
      });
    const end = s.at(-1)!;
    report.f35 = {
      before: before.look,
      firstRollingMs: rolling.length ? Math.round(rolling[0]!.t - s[0]!.t + 100) : null,
      yawRange: [Math.min(...yaws), Math.max(...yaws)],
      maxDegPerS: Math.max(...steps),
      simDuring: [...new Set(rolling.map((x) => x.sim))].length,
      end: { phase: end.phase, look: end.look, mount: end.mount, view: end.view },
      samples: s.map((x) => [
        Math.round(x.t - s[0]!.t),
        x.phase,
        x.view,
        x.mount,
        x.drawnMount,
        x.anim,
        +x.look[0].toFixed(2),
        +x.look[1].toFixed(2),
      ]),
    };
    console.log(`  f35: ${JSON.stringify({ ...(report.f35 as object), samples: undefined })}`);
    // (the cockpit taken — and reached: the blend from the chase done while the flight is held, the camera stepped to it. Before the
    // fix of 16 Dec 2026 the blend never moved while held — its t at 0 the whole wait, the chase's pose drawn: the plate's first
    // shots)
    expect(s.some((x) => x.view === "forced" && x.mount === "cockpit")).toBe(true);
    expect(rolling.filter((x) => x.drawnMount === "cockpit" && x.anim === null).length).toBeGreaterThan(rolling.length * 0.9);
    expect(rolling.length).toBeGreaterThan(20);
    expect(rolling.every((x) => x.channel === "cockpit")).toBe(true);
    // (it turns, slowly: past 8° from where it began, under 30°/s — 11°/s the rail at its fastest, 23°/s its return)
    expect(Math.max(...yaws.map(Math.abs))).toBeGreaterThan(8);
    expect(Math.max(...steps)).toBeLessThan(30);
    // (D7: the flight's time still while it rolls; the craft not moved)
    expect(report.f35 && (report.f35 as { simDuring: number }).simDuring).toBe(1);
    // (the wait over: the look given back, the chase too)
    expect(end.phase).toBe("idle");
    expect(Math.abs(dyaw(end.look[0], before.look[0]))).toBeLessThan(0.5);
    expect(Math.abs(end.look[1] - before.look[1])).toBeLessThan(0.5);
    expect(end.mount).toBe("chase");
  }, 120_000);

  test("negative witness — a hitch (0.8 s of kernels missing) moves nothing", async () => {
    await app.js(`(__bh.settings.shipMount = "cockpit", __bh.camera.viewReset(), 1)`);
    await Bun.sleep(1200);
    const s = await wait("hitch", 800, 3000);
    report.hitch = { phases: [...new Set(s.map((x) => x.phase))] };
    console.log(`  hitch: ${JSON.stringify(report.hitch)}`);
    expect(s.every((x) => x.phase === "idle")).toBe(true);
  }, 60_000);

  test("positive witness — the player's look during the rail: it yields, the view stays theirs", async () => {
    const before = await app.js<Sample>(SAMPLE);
    let turned: [number, number] | null = null;
    const s = await wait("yield", 7000, 12_000, async (k) => {
      // (a real drag of the mouse over the cockpit — the player's free look, by DevTools' input: the game's own listeners)
      if (k === 35) {
        await app.mouse("move", 640, 400);
        await app.mouse("down", 640, 400);
        for (let x = 640; x >= 520; x -= 20) await app.mouse("move", x, 400);
        await app.mouse("up", 520, 400);
        await Bun.sleep(150);
        turned = await app.js<[number, number]>(`[__bh.settings.shipLookYaw, __bh.settings.shipLookPitch]`);
      }
    });
    const end = s.at(-1)!;
    report.yield = { before: before.look, turned, phases: [...new Set(s.map((x) => x.phase))], end: end.look };
    console.log(`  yield: ${JSON.stringify(report.yield)}`);
    expect(s.some((x) => x.phase === "yielded")).toBe(true);
    // (the view the player left — not given back to the rail's base)
    expect(turned).not.toBeNull();
    expect(Math.abs(dyaw(end.look[0], turned![0]))).toBeLessThan(0.5);
    expect(Math.abs(dyaw(end.look[0], before.look[0]))).toBeGreaterThan(5);
  }, 60_000);

  test("the Moon's plains, a tripod: the horizon given back as level as it was", async () => {
    await app.js(`(__bh.preset("Moon: an afternoon on the plains"), 1)`);
    if ((await app.waitOptional(KERNELS_IN, 60_000)) === null) console.log("  kernels not all in at 60 s");
    await Bun.sleep(2000);
    const roll = () => app.js<number>(`__bh.camera.viewSettings().roll`);
    const r0 = await roll();
    await app.shot(`${OUT}/moon-0-before.png`);
    const s = await wait("moon", 7000, 13_000);
    await Bun.sleep(1500);
    const r1 = await roll();
    await app.shot(`${OUT}/moon-1-after.png`);
    console.log(
      `  the Moon's roll: ${r0.toFixed(2)}° → ${r1.toFixed(2)}°; ${s.filter((x) => x.phase === "rolling").length} samples rolling`,
    );
    expect(s.filter((x) => x.phase === "rolling" && x.channel === "free").length).toBeGreaterThan(20);
    expect(Math.abs(dyaw(r1, r0))).toBeLessThan(0.3);
  }, 120_000);

  test("the free camera over the Earth from orbit: the view turned in place, eased back", async () => {
    // (the preset flies a craft — its rail the cockpit's —: the free camera taken, the mode « free »)
    await app.js(`(__bh.preset("Earth: the Himalaya from orbit"), 1)`);
    await Bun.sleep(1000);
    const why = await app.js<string | null>(`__bh.mode.set("free")`);
    if (why) console.log(`  free camera refused: ${why}`);
    await app.waitFor(`__bh.mode.get() === "free"`, 10_000);
    if ((await app.waitOptional(KERNELS_IN, 60_000)) === null) console.log("  kernels not all in at 60 s");
    await Bun.sleep(2000);
    await app.shot(`${OUT}/orbit-0-before.png`);
    // (the free camera's own drift over the wait's length, no wait — its witness: what the view does without the rail)
    // (sampled every 0.5 s over 9 s: the largest drift seen, not only the last one)
    const still0 = await app.js<Sample>(SAMPLE);
    let driftDeg = 0;
    for (let k = 0; k < 18; k++) {
      await Bun.sleep(500);
      const still = await app.js<Sample>(SAMPLE);
      driftDeg = Math.max(driftDeg, Math.hypot(dyaw(still.yp[0], still0.yp[0]), still.yp[1] - still0.yp[1]));
    }
    const before = await app.js<Sample>(SAMPLE);
    const s = await wait("orbit", 8000, 14_000);
    const rolling = s.filter((x) => x.phase === "rolling");
    const yaws = rolling.map((x) => dyaw(x.yp[0], before.yp[0]));
    const places = rolling.filter((x) => x.at).map((x) => x.at!.map((v) => v.toFixed(3)).join(","));
    const end = s.at(-1)!;
    report.orbit = {
      channel: rolling[0]?.channel ?? null,
      yawRange: [Math.min(...yaws), Math.max(...yaws)],
      places: [...new Set(places)].length,
      end: { phase: end.phase, yp: end.yp, before: before.yp },
      samples: s.map((x) => [
        Math.round(x.t - s[0]!.t),
        x.phase,
        x.channel,
        (x as unknown as { mode: string }).mode,
        (x as unknown as { spectating: boolean }).spectating,
        (x as unknown as { piloting: boolean }).piloting,
        x.stage0,
        +x.yp[0].toFixed(2),
        +x.yp[1].toFixed(2),
      ]),
    };
    console.log(`  orbit: ${JSON.stringify({ ...(report.orbit as object), samples: undefined })}`);
    expect(rolling.length).toBeGreaterThan(20);
    expect(rolling.every((x) => x.channel === "free")).toBe(true);
    expect(Math.max(...yaws.map(Math.abs))).toBeGreaterThan(8);
    expect(end.phase).toBe("idle");
    // (given back: within its own drift over the wait, and half a degree)
    report.orbitDrift = { driftDeg, overS: 9, back: Math.hypot(dyaw(end.yp[0], before.yp[0]), end.yp[1] - before.yp[1]) };
    console.log(`  orbit drift without the rail: ${driftDeg.toFixed(2)}° in 9 s; given back within ${JSON.stringify(report.orbitDrift)}`);
    expect(Math.hypot(dyaw(end.yp[0], before.yp[0]), end.yp[1] - before.yp[1])).toBeLessThan(0.5 + driftDeg * ((end.t - before.t) / 9000));
    expect(await app.js<number>("__bh.renderer.gpuErrors")).toBe(0);
  }, 120_000);
});
