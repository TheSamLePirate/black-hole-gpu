import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// A Space Shuttle's launch seen by another player of the room (docs/PLAN-RESEAU-APPAREILS.md A2), two pages. Both open the pad's scene: Ben,
// the later comer, is stood on 39B by his page — one Shuttle a pad. Then in an F-35 he goes « Beside » Ana: at the foot of 39A, facing it. Her
// count from T−31 s: her tag says it, her towers move, the water, the engines, the lift-off, the smoke on his page; « Beside » is refused while
// she climbs; her boosters fall away on his page as on hers.
// Asserts: each pad's Shuttle, his place at the pad's foot, her count in her tag, the effects on his page hers (their source, their puffs), the
// sound of her engines after the way it has to come, two boosters let go, no error on either page. The pictures (NET_LAUNCH_OUT, remote-results/net-launch) are to be
// looked at. Duration: ~6 min (two pages, the climb in real time to the boosters' release, T+124 s).

const OUT = process.env.NET_LAUNCH_OUT ?? "remote-results/net-launch";
const SCENE = `scene=${encodeURIComponent("Kennedy: the Space Shuttle on launch pad 39A")}`;

describe.skipIf(!E2E)("a launch seen by another player", () => {
  let a: App;
  let b: App;
  let sa = 0;
  const shot = (p: App, name: string) => p.snap(`${OUT}/${name}.png`);
  const view = (p: App, yaw: number, pitch: number, dist: number) =>
    p.js(`(() => { __bh.settings.shipMount = "around"; __bh.refresh();
      Object.assign(__bh.camera.outside, { yaw: ${yaw}, pitch: ${pitch}, dist: ${dist} }); return 1; })()`);
  /** what Ben's page makes of her launch */
  const seen = () =>
    b.js<{
      of: number | null;
      t: number | null;
      puffs: number;
      loud: boolean;
      tag: string;
      tank: boolean;
      boosters: boolean;
      levels: number[];
      fps: number;
    }>(`(() => {
      const c = __bh.camera, P = c.pads, s = __bh.net.session.ships.find((x) => x.slot === ${sa}), S = s?.state.vis.shuttle;
      return { of: P.fx?.of ?? null, t: P.room.count(c, ${sa}), puffs: __bh.renderer.launchFxRenderer?.stats?.puffs ?? 0, loud: !!P.air.now,
        tag: __bh.net.session.tags.find((g) => g.slot === ${sa})?.kind ?? "", tank: !!S?.tank, boosters: !!S?.boosters,
        levels: S ? [...S.main, S.srb].map((x) => Math.round(x * 100) / 100) : [], fps: Math.round(__bh.fps?.() ?? 0) }; })()`);
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    const o = { width: 1280, height: 720, tiles: true } as const;
    a = await App.boot({ ...o, hash: SCENE });
    a.steps(["deux navettes, deux pas", "au pied du pas", "le compte", "la montée", "les largages"]);
    await a.waitFor(`__bh.camera.pads.on === "lc39a" && !!__bh.renderer.ship.meshes["shuttle-tank"]`, 120_000);
    await a.js(`(() => { __bh.net.setName("Ana"); return 1; })()`);
    await a.js(`__bh.net.create("Launch").then(() => 1)`);
    await a.waitFor(`!!__bh.net.net?.room`, 20_000);
    const code = await a.js<string>(`__bh.net.net.room.code`);
    b = await App.boot({ ...o, hash: `${SCENE}&join=${code}` });
    await b.waitFor(`__bh.net?.net?.room?.code === "${code}" && __bh.camera.piloting && __bh.net.net.clock.synced`, 120_000);
    await b.js(`(() => { __bh.net.setName("Ben"); return 1; })()`);
    sa = await a.js<number>(`__bh.net.net.room.slot`);
    for (const p of [a, b]) await p.waitFor("__bh.renderer.tracerSettled", 120_000);
    // (its waits are capped above; the hour: Chrome's turn, another session's e2e before)
  }, 3_600_000);
  afterAll(() => {
    b?.close();
    a?.close();
    stopServer();
  });

  test("both stood on 39A: Ben's, the later comer, stands on 39B; each sees the other's on its pad", async () => {
    await a.step("deux navettes, deux pas");
    await b.waitFor(`__bh.camera.pads.on === "lc39b"`, 30_000);
    expect(await a.js<string>(`__bh.camera.pads.on`)).toBe("lc39a");
    await a.waitFor(`[...__bh.camera.pads.room.told.values()].some((v) => v.id === "lc39b" && v.who === "flown")`, 15_000);
    await b.settled(60_000).catch((e) => console.log("  ", String(e).slice(0, 200)));
    // (from the north-west of Ben's on 39B, towards 39A, 2.6 km south-east)
    await view(b, 222, 7, 260);
    await Bun.sleep(3000);
    await shot(b, "1-ben-sur-39B");
    console.log(`  Ben sees: ${JSON.stringify(await seen())}`);
  }, 120_000);

  test("Ben in an F-35, « Beside » Ana: at the foot of her pad, facing it", async () => {
    await a.step("au pied du pas");
    await b.js(`(() => { __bh.settings.vessel = "f35"; __bh.refresh(); return 1; })()`);
    await b.waitFor(`__bh.fleet.active === "f35"`, 30_000);
    const said = await b.js<string>(`__bh.net.session.teleport(${sa})`);
    console.log(`  ${said}`);
    expect(said).toContain("Ana");
    await b.waitFor(`!!__bh.camera.ourLanded`, 20_000);
    const at = await b.js<{
      d: number;
      alt: number;
      landed: boolean;
    }>(`(() => { const s = __bh.net.session.ships.find((x) => x.slot === ${sa});
      const g = __bh.camera.geoNow(); return { d: Math.hypot(...s.rel), alt: g.alt, landed: !!__bh.camera.ourLanded }; })()`);
    console.log(`  ${JSON.stringify(at)}`);
    // (behind it, a little to its side: the pad past its nose)
    await view(b, 14, 5, 26);
    await b.settled(60_000).catch((e) => console.log("  ", String(e).slice(0, 200)));
    await shot(b, "2-ben-au-pied");
    expect(at.landed).toBe(true);
    expect(at.d).toBeGreaterThan(400);
    expect(at.d).toBeLessThan(700);
  }, 150_000);

  test("her count: in her tag; the water, the engines, the lift-off, on Ben's page", async () => {
    await a.step("le compte");
    await a.js(`(() => { __bh.settings.sound = true; return __bh.game.pad("start", { from: 40 }); })()`);
    await b.js(`(() => { __bh.settings.sound = true; return 1; })()`);
    await b.waitFor(`/T.0?0:[0-3][0-9]/.test(__bh.net.session.tags.find((g) => g.slot === ${sa})?.kind ?? "")`, 10_000);
    console.log(`  the tag: ${(await seen()).tag}`);
    const at = async (t: number, name: string) => {
      await b.waitFor(`(__bh.camera.pads.room.count(__bh.camera, ${sa}) ?? -99) >= ${t}`, 60_000);
      await shot(b, name);
      const S = await seen();
      console.log(`    ${name}: ${JSON.stringify(S)}`);
      return S;
    };
    await at(-20, "3-compte");
    await b.js(
      `(() => { __bh.settings.shipMount = "around"; Object.assign(__bh.camera.outside, { yaw: 14, pitch: 2, dist: 24 }); return 1; })()`,
    );
    const water = await at(-7, "4-eau");
    expect(water.of).toBe(sa);
    const lit = await at(-2, "5-moteurs");
    expect(lit.levels.slice(0, 3).every((x) => x > 0.5)).toBe(true);
    expect(lit.levels[3]).toBe(0);
    const up = await at(2, "6-decollage");
    expect(up.levels[3]).toBeGreaterThan(0.9);
    // (537 m away: heard a second and a half after)
    expect(up.loud).toBe(true);
    const smoke = await at(8, "7-fumee");
    expect(smoke.puffs).toBeGreaterThan(200);
    await shot(a, "7-ana");
  }, 180_000);

  test("climbing: « Beside » refused; her trail from the ground", async () => {
    await a.step("la montée");
    const no = await b.js<string>(`__bh.net.session.teleport(${sa})`);
    console.log(`  ${no}`);
    expect(no).toContain("climbing");
    expect(await b.js<boolean>(`!!__bh.camera.ourLanded`)).toBe(true);
    await b.js(`(() => { Object.assign(__bh.camera.outside, { yaw: 14, pitch: -14, dist: 24 }); return 1; })()`);
    await b.waitFor(`(__bh.camera.pads.room.count(__bh.camera, ${sa}) ?? -99) >= 35`, 60_000);
    await shot(b, "8-montee");
    const S = await seen();
    console.log(`    ${JSON.stringify(S)}`);
    expect(S.of).toBe(sa);
    expect(S.boosters).toBe(true);
  }, 90_000);

  test("her boosters let go: two pieces falling on Ben's page, her tank still on; no error on either", async () => {
    await a.step("les largages");
    await a.waitFor(`__bh.camera.ascent && __bh.fleet.stack?.boost == null`, 180_000);
    await b.waitFor(`__bh.camera.loose.filter((q) => q.by === ${sa} && q.id === "shuttle-srb").length === 2`, 15_000);
    const S = await seen();
    await shot(a, "9-ana-largage");
    console.log(`    ${JSON.stringify(S)}`);
    expect(S.boosters).toBe(false);
    expect(S.tank).toBe(true);
    expect(S.levels.slice(0, 3).every((x) => x > 0.5)).toBe(true);
    expect(S.levels[3]).toBe(0);
    // (where they fall on his page: by her, not on his ground)
    const far = await b.js<number>(
      `(() => { const s = __bh.net.session.ships.find((x) => x.slot === ${sa}); return Math.round(Math.hypot(...s.rel)); })()`,
    );
    console.log(`    she is ${far} m from Ben`);
    expect(far).toBeGreaterThan(40_000);
    expect(a.cdp.errors).toEqual([]);
    expect(b.cdp.errors).toEqual([]);
  }, 240_000);
});
