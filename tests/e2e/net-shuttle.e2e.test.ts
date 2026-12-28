import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// The Space Shuttle as another player of the room sees it (docs/PLAN-RESEAU-APPAREILS.md A1, A2), two pages: in orbit, Ana's with her bay
// open, her arm out, Hubble on it; an orbital burn — its two engines alone, not the three main ones —; her bay shut: Ben's Ranger does not
// latch onto her ring through the doors, opened it does. Then on her final at Edwards: her gear, her chute, on Ben's page as on hers.
// Asserts: on Ben's page her bay, her arm's joints, Hubble, her flames engine by engine, the docking refused then made, her wheels and her chute; no
// error on either. The pictures (NET_SHUTTLE_OUT, remote-results/net-shuttle) are to be looked at. Duration: ~4 min.

const OUT = process.env.NET_SHUTTLE_OUT ?? "remote-results/net-shuttle";
const SCENE = `scene=${encodeURIComponent("Earth: the Space Shuttle and Hubble")}`;

describe.skipIf(!E2E)("the Shuttle seen by another player", () => {
  let a: App;
  let b: App;
  let sa = 0;
  const shot = (p: App, name: string) => p.snap(`${OUT}/${name}.png`);
  const around = (p: App, yaw: number, pitch: number, dist: number) =>
    p.js(`(() => { __bh.settings.shipMount = "around"; __bh.refresh();
      Object.assign(__bh.camera.outside, { yaw: ${yaw}, pitch: ${pitch}, dist: ${dist} }); return 1; })()`);

  const seen = () =>
    b.js<{
      d: number;
      bay: number;
      load: string | null;
      shoulder: number;
      hung: string[];
      levels: number[];
      chute: { open: number; out: number; away: number } | null;
      gear: number;
      tank: boolean;
    }>(`(() => { const s = __bh.net.session.ships.find((x) => x.slot === ${sa}), S = s.state.vis.shuttle, A = __bh.net.session.arms.get(${sa});
      return { d: Math.round(Math.hypot(...s.rel) * 10) / 10, bay: s.shuttle?.bay ?? -1, load: A?.load ?? null,
        shoulder: s.shuttle?.props["fdm/jsbsim/systems/rms/ang-shoulder-pitch-deg"] ?? -1, hung: (s.hung ?? []).map((h) => h.id),
        levels: (s.thrust.levels ?? []).map((x) => Math.round(x * 100) / 100), chute: S?.chute ?? null, gear: s.state.vis.gear, tank: !!S?.tank }; })()`);
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    const o = { width: 1280, height: 720, tiles: true } as const;
    a = await App.boot({ ...o, hash: SCENE });
    a.steps(["la soute, le bras, Hubble", "la poussée", "l'arrimage", "l'atterrissage"]);
    await a.waitFor(`__bh.camera.piloting && !!__bh.renderer.ship.meshes.shuttle && !!__bh.renderer.ship.meshes.hubble`, 120_000);
    await a.js(`(() => { __bh.net.setName("Ana"); return 1; })()`);
    await a.js(`__bh.net.create("Orbiter").then(() => 1)`);
    await a.waitFor(`!!__bh.net.net?.room`, 20_000);
    const code = await a.js<string>(`__bh.net.net.room.code`);
    // (from another scene: this one's fleet has its Ranger docked to an Endurance)
    b = await App.boot({ ...o, hash: `scene=game:artemis&join=${code}` });
    await b.waitFor(`__bh.net?.net?.room?.code === "${code}" && __bh.camera.piloting && __bh.net.net.clock.synced`, 120_000);
    await b.js(`(() => { __bh.net.setName("Ben"); __bh.settings.vessel = "ranger"; __bh.refresh(); return 1; })()`);
    await b.waitFor(`__bh.fleet.active === "ranger"`, 30_000);
    sa = await a.js<number>(`__bh.net.net.room.slot`);
    for (const p of [a, b]) {
      await p.js(`(() => { __bh.settings.spaceAssist = "manual"; __bh.settings.subtitles = false; return 1; })()`);
      await p.waitFor("__bh.renderer.tracerSettled", 120_000);
    }
    // (its waits are capped above; the hour: Chrome's turn, another session's e2e before)
  }, 3_600_000);
  afterAll(() => {
    b?.close();
    a?.close();
    stopServer();
  });

  test("in orbit: her bay open, her arm out, Hubble on it — on Ben's page as on hers", async () => {
    await a.step("la soute, le bras, Hubble");
    // (her arm out of its cradles, Hubble on its berth: set, as the end of its half hour's work)
    await a.js(`(() => { const S = __bh.camera.arm.state; S.out = 1; S.q = [-60, 70, -65, 10, 20, 0]; S.load = "berth"; return 1; })()`);
    console.log(`  ${await b.js<string>(`__bh.net.session.placeAtPort(${sa}, 32, 0)`)}`);
    await b.waitFor(`__bh.net.session.arms.get(${sa})?.load === "berth"`, 15_000);
    await b.waitFor(`(__bh.net.session.ships.find((x) => x.slot === ${sa})?.shuttle?.bay ?? 0) > 0.95`, 30_000);
    // (his hatch at his tail towards her bay: seen from ahead of him)
    await around(b, 195, 8, 26);
    await around(a, 60, 40, 45);
    for (const p of [a, b]) await p.settled(60_000).catch((e) => console.log("  ", String(e).slice(0, 200)));
    await shot(b, "1-orbite-ben");
    await shot(a, "1-orbite-ana");
    const S = await seen();
    console.log(`  ${JSON.stringify(S)}`);
    expect(S.hung).toContain("hubble");
    const hers = await a.js<number>(`__bh.renderer.shuttlePose.props["fdm/jsbsim/systems/rms/ang-shoulder-pitch-deg"]`);
    expect(Math.abs(hers)).toBeGreaterThan(30);
    expect(Math.abs(S.shoulder - hers)).toBeLessThan(1);
    expect(S.levels.every((x) => x === 0)).toBe(true);
  }, 150_000);

  test("an orbital burn: her two orbital engines alone", async () => {
    await a.step("la poussée");
    await a.js(`(() => { __bh.camera.pilot.throttle = 1; return 1; })()`);
    await b.waitFor(`(__bh.net.session.ships.find((x) => x.slot === ${sa})?.thrust.levels ?? []).some((x) => x > 0.9)`, 15_000);
    const S = await seen();
    await shot(b, "2-poussee-ben");
    await a.js(`(() => { __bh.camera.pilot.throttle = 0; return 1; })()`);
    console.log(`  ${JSON.stringify(S.levels)}`);
    expect(S.levels.filter((x) => x > 0.5).length).toBe(2);
    await b.waitFor(`(__bh.net.session.ships.find((x) => x.slot === ${sa})?.thrust.levels ?? [1]).every((x) => x < 0.05)`, 15_000);
  }, 60_000);

  test("her bay shut: Ben's Ranger does not latch through its doors, and is told why; open: it does", async () => {
    await a.step("l'arrimage");
    await a.js(
      `(() => { const c = __bh.camera, S = c.arm.state; S.out = 0; S.q = [0, 0, 0, 0, 0, 0]; S.load = "none"; c.armReset?.(); c.shuttleBay = false; return 1; })()`,
    );
    await b.waitFor(`(__bh.net.session.ships.find((x) => x.slot === ${sa})?.shuttle?.bay ?? 1) < 0.02`, 90_000);
    await b.js(
      `(() => { window.said = []; const say = __bh.camera.onPilotMessage; __bh.camera.onPilotMessage = (m) => { said.push(m); say?.(m); }; return 1; })()`,
    );
    console.log(`  ${await b.js<string>(`__bh.net.session.placeAtPort(${sa}, 3, 0.25)`)}`);
    await b.waitFor(`said.some((m) => /doors are shut/.test(m))`, 40_000);
    await shot(b, "3-soute-fermee-ben");
    expect(await b.js<boolean>(`!!__bh.camera.netDocked`)).toBe(false);
    console.log(`  ${await b.js<string>(`said.find((m) => /doors are shut/.test(m))`)}`);
    await b.js(`__bh.net.session.placeAtPort(${sa}, 40, 0)`);
    await a.js(`(() => { __bh.camera.shuttleBay = true; return 1; })()`);
    await b.waitFor(`(__bh.net.session.ships.find((x) => x.slot === ${sa})?.shuttle?.bay ?? 0) > 0.98`, 90_000);
    await b.js(`__bh.net.session.placeAtPort(${sa}, 3, 0.15)`);
    await b.waitFor(`!!__bh.camera.netDocked`, 60_000);
    await Bun.sleep(1500);
    await around(b, 200, 12, 34);
    await Bun.sleep(1500);
    await shot(b, "4-arrime-ben");
    await b.js(`(() => { __bh.camera.undock(); return 1; })()`);
  }, 330_000);

  test("on her final at Edwards: her gear, her wheels on the runway, her chute", async () => {
    await a.step("l'atterrissage");
    // (out of the room for the glide's way in, flown at fixed steps; then a room at that hour)
    await a.js(
      `(() => { __bh.net.leave(); __bh.camera.shuttleBay = false; __bh.game.setDate("2026-06-21T17:30:00Z"); __bh.game.lineUp("Edwards"); return 1; })()`,
    );
    await b.js(`(() => { __bh.net.leave(); return 1; })()`);
    await a.waitFor(`__bh.relief("earth", 34.905, -117.884) > 100`, 60_000);
    const low =
      await a.js<boolean>(`(async () => { __bh.freeze(true); __bh.settings.wind = 0; __bh.game.glideTo("Edwards"); const c = __bh.camera;
      for (let i = 0; i < 30 * 420; i++) { __bh.step(1 / 30); if (i % 300 === 0) await new Promise((r) => requestAnimationFrame(r));
        if (c.entryRun?.app?.final && c.entryRun.app.agl < 1500) return true; } return false; })()`);
    expect(low).toBe(true);
    await a.js(`__bh.net.create("Final").then(() => 1)`);
    await a.waitFor(`!!__bh.net.net?.room && __bh.net.net.clock.synced`, 20_000);
    const code = await a.js<string>(`__bh.net.net.room.code`);
    await b.js(`(() => { __bh.settings.vessel = "f35"; __bh.net.join("${code}"); return 1; })()`);
    await a.js(`(() => { __bh.freeze(false); return 1; })()`);
    await b.waitFor(`__bh.net.net?.room?.code === "${code}" && __bh.net.net.clock.synced`, 20_000);
    sa = await a.js<number>(`__bh.net.net.room.slot`);
    await b.waitFor(`!__bh.net.session.teleport(${sa}, 60).includes("clock")`, 15_000);
    await around(b, 105, 6, 95);
    await around(a, 105, 6, 45);
    await a.waitFor(`__bh.camera.gearExt >= 0.95 || __bh.camera.rolling`, 60_000);
    await b.js(`__bh.net.session.teleport(${sa}, 60)`);
    await b.waitFor(`(__bh.net.session.ships.find((x) => x.slot === ${sa})?.state.vis.gear ?? 0) > 0.9`, 10_000);
    await Bun.sleep(400);
    await shot(b, "5-finale-ben");
    console.log(`  ${JSON.stringify(await seen())}`);
    await a.waitFor(`__bh.camera.rolling && __bh.camera.shuttle.chute === "full"`, 60_000);
    await b.js(`__bh.net.session.teleport(${sa}, 60)`);
    await b.waitFor(`!!__bh.net.session.ships.find((x) => x.slot === ${sa})?.state.vis.shuttle?.chute`, 10_000);
    await Bun.sleep(300);
    await shot(b, "6-parachute-ben");
    await shot(a, "6-parachute-ana");
    const S = await seen();
    console.log(`  ${JSON.stringify(S)}`);
    expect(S.gear).toBeGreaterThan(0.9);
    expect(S.chute!.out).toBeGreaterThan(0.5);
    expect(a.cdp.errors).toEqual([]);
    expect(b.cdp.errors).toEqual([]);
  }, 300_000);
});
