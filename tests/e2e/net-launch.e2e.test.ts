import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { ourGroundPose } from "../../src/game/place";
import { VEHICLE } from "../../src/launch/layout";
import { App, E2E, stopServer } from "./lib/app";
import { type Peer, simPeer } from "./lib/peer";

// A Space Shuttle's launch seen by another player of the room (docs/PLAN-RESEAU-APPAREILS.md A2): one page, Ben's; Ana is the game's own
// controller and network session flown in Bun (lib/peer.ts). Both stand on 39A before they meet: Ben, the later comer, is stood on 39B by his
// page — one Shuttle a pad. Then in an F-35 he goes « Beside » Ana: at the foot of 39A. Her count from T−40 s: her tag says it, the water, the
// engines, the lift-off, the smoke on his page; « Beside » is refused while she climbs; her boosters fall away.
// Asserts: each pad's Shuttle, his place at the pad's foot, her count in her tag, the effects on his page hers (their source, their puffs), her engines
// heard after the way their sound has to come, two boosters let go, no error on either side. The pictures (NET_LAUNCH_OUT,
// remote-results/net-launch) are to be looked at. Duration: ~5 min (the climb in real time to the boosters' release, T+124 s).

const OUT = process.env.NET_LAUNCH_OUT ?? "remote-results/net-launch";
const SCENE = `scene=${encodeURIComponent("Kennedy: the Space Shuttle on launch pad 39A")}`;

describe.skipIf(!E2E)("a launch seen by another player", () => {
  let b: App;
  let ana: Peer;
  const shot = (name: string) => b.snap(`${OUT}/${name}.png`);
  const view = (yaw: number, pitch: number, dist: number) =>
    b.js(`(() => { __bh.settings.shipMount = "around"; __bh.refresh();
      Object.assign(__bh.camera.outside, { yaw: ${yaw}, pitch: ${pitch}, dist: ${dist} }); return 1; })()`);
  const settled = () => b.settled(60_000).catch((e) => console.log("  ", String(e).slice(0, 200)));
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
    }>(`(() => { const c = __bh.camera, P = c.pads, s = __bh.net.session.ships.find((x) => x.slot === ${ana.slot}), S = s?.state.vis.shuttle;
      return { of: P.fx?.of ?? null, t: P.room.count(c, ${ana.slot}), puffs: __bh.renderer.launchFxRenderer?.stats?.puffs ?? 0, loud: !!P.air.now,
        tag: __bh.net.session.tags.find((g) => g.slot === ${ana.slot})?.kind ?? "", tank: !!S?.tank, boosters: !!S?.boosters,
        levels: S ? [...S.main, S.srb].map((x) => Math.round(x * 100) / 100) : [] }; })()`);
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    b = await App.boot({ width: 1440, height: 810, tiles: true, hash: SCENE });
    b.steps(["deux navettes, deux pas", "au pied du pas", "le compte", "la montée", "les largages"]);
    await b.waitFor(`__bh.camera.pads.on === "lc39a" && !!__bh.renderer.ship.meshes["shuttle-tank"]`, 120_000);
    await settled();
    ana = await simPeer({
      ...{ app: b, name: "Ana", vessel: "shuttle", at: ourGroundPose("earth", 28.615, -80.69, 0) },
      place: ({ c }) => void c.padPlace("lc39a"),
    });
    // (its waits are capped above; the hour: Chrome's turn, another session's e2e before)
  }, 3_600_000);
  afterAll(() => {
    ana?.close();
    b?.close();
    stopServer();
  });

  test("both stood on 39A: Ben's, the later comer, stands on 39B; he sees hers on its pad", async () => {
    await b.step("deux navettes, deux pas");
    expect(ana.run.c.pads.on).toBe("lc39a");
    await b.js(`(() => { __bh.net.setName("Ben"); __bh.net.join("${ana.code}"); return 1; })()`);
    await b.waitFor(`__bh.net.net?.room?.code === "${ana.code}" && __bh.net.net.clock.synced`, 20_000);
    await b.waitFor(`__bh.camera.pads.on === "lc39b"`, 20_000);
    expect(ana.run.c.pads.on).toBe("lc39a");
    await ana.until("Ben's on 39B told", ({ c }) => [...c.pads.room.told.values()].some((v) => v.id === "lc39b"), 10_000);
    // (from the north-west of Ben's on 39B, towards 39A, 2.6 km south-east)
    await view(222, 7, 260);
    await settled();
    await shot("1-ben-sur-39B");
    console.log(`  Ben sees: ${JSON.stringify(await seen())}`);
    expect(ana.errors).toEqual([]);
  }, 150_000);

  test("Ben in an F-35, « Beside » Ana: at the foot of her pad, facing it", async () => {
    await b.step("au pied du pas");
    await b.js(`(() => { __bh.settings.vessel = "f35"; __bh.refresh(); return 1; })()`);
    await b.waitFor(`__bh.fleet.active === "f35"`, 30_000);
    const said = await b.js<string>(`__bh.net.session.teleport(${ana.slot})`);
    console.log(`  ${said}`);
    expect(said).toContain("Ana");
    await b.waitFor(`!!__bh.camera.ourLanded`, 20_000);
    const at = await b.js<{ d: number; alt: number }>(`(() => { const s = __bh.net.session.ships.find((x) => x.slot === ${ana.slot});
      return { d: Math.hypot(...s.rel), alt: __bh.camera.geoNow().alt }; })()`);
    console.log(`  ${JSON.stringify(at)}`);
    // (her Shuttle on its posts: where the page's own pad has them, to 20 cm)
    const off = await b.js<number>(`(() => { const s = __bh.net.session.ships.find((x) => x.slot === ${ana.slot}), c = __bh.camera;
      const plate = c.padShips().find((x) => x.id === "lc39-base" && x.pad.id === 0), ax = plate.axes[1];
      return s.rel.reduce((a, x, k) => a + (x - plate.rel[k]) * ax[k], 0); })()`);
    console.log(`  her Shuttle ${off.toFixed(2)} m over the pad's base (${VEHICLE[2].toFixed(2)} drawn)`);
    expect(Math.abs(off - VEHICLE[2])).toBeLessThan(0.2);
    // (behind it, a little to its side: the pad past its nose)
    await view(14, 5, 26);
    await settled();
    await shot("2-ben-au-pied");
    expect(at.d).toBeGreaterThan(400);
    expect(at.d).toBeLessThan(700);
  }, 150_000);

  test("her count: in her tag; the water, the engines, the lift-off, on Ben's page", async () => {
    await b.step("le compte");
    await b.js(`(() => { __bh.settings.sound = true; return 1; })()`);
    await b.press("ShiftLeft");
    console.log(`  ${ana.set(({ c }) => c.padDo("start", { from: 40 }))}`);
    await b.waitFor(`/T.0?0:[0-3][0-9]/.test(__bh.net.session.tags.find((g) => g.slot === ${ana.slot})?.kind ?? "")`, 10_000);
    console.log(`  the tag: ${(await seen()).tag}`);
    const at = async (t: number, name: string) => {
      await b.waitFor(`(__bh.camera.pads.room.count(__bh.camera, ${ana.slot}) ?? -99) >= ${t}`, 60_000);
      await shot(name);
      const S = await seen();
      console.log(`    ${name}: ${JSON.stringify(S)}`);
      return S;
    };
    await view(14, 2, 24);
    const water = await at(-8, "4-eau");
    expect(water.of).toBe(ana.slot);
    const lit = await at(-2, "5-moteurs");
    expect(lit.levels.slice(0, 3).every((x) => x > 0.5)).toBe(true);
    const up = await at(2.5, "6-decollage");
    expect(up.levels[3]).toBeGreaterThan(0.9);
    // (half a kilometre off: heard a second and a half after)
    expect(up.loud).toBe(true);
    const smoke = await at(8, "7-fumee");
    expect(smoke.puffs).toBeGreaterThan(200);
  }, 120_000);

  test("climbing: « Beside » refused; her trail from the ground", async () => {
    await b.step("la montée");
    const no = await b.js<string>(`__bh.net.session.teleport(${ana.slot})`);
    console.log(`  ${no}`);
    expect(no).toContain("climbing");
    expect(await b.js<boolean>(`!!__bh.camera.ourLanded`)).toBe(true);
    // (from his cockpit, his eyes on her: a chase view would stand under the ground to look so high)
    const fov = await b.js<number>(`__bh.settings.fov`);
    await b.js(`(() => { Object.assign(__bh.settings, { shipMount: "cockpit", fov: 40 }); __bh.refresh(); return 1; })()`);
    await b.waitFor(`(__bh.camera.pads.room.count(__bh.camera, ${ana.slot}) ?? -99) >= 22`, 60_000);
    const look = await b.js<{ yaw: number; pitch: number }>(`(() => {
      const r = __bh.net.session.ships.find((x) => x.slot === ${ana.slot}).radar, D = 180 / Math.PI;
      const at = { yaw: Math.atan2(r.x, r.y) * D, pitch: Math.atan2(r.dz, Math.hypot(r.x, r.y)) * D - 4 };
      Object.assign(__bh.settings, { shipLookYaw: at.yaw, shipLookPitch: at.pitch }); return at; })()`);
    await Bun.sleep(500);
    await shot("8-montee");
    console.log(`  seen ${look.yaw.toFixed(0)}° aside, ${look.pitch.toFixed(0)}° up`);
    expect(look.pitch).toBeGreaterThan(15);
    await b.js(`(() => { Object.assign(__bh.settings, { shipLookYaw: 0, shipLookPitch: 0, fov: ${fov} }); return 1; })()`);
    const S = await seen();
    console.log(`    ${JSON.stringify(S)}`);
    expect([S.of, S.boosters]).toEqual([ana.slot, true]);
  }, 90_000);

  test("her boosters let go: two pieces falling on Ben's page, her tank still on; no error on either side", async () => {
    await b.step("les largages");
    for (const t of [60, 90, 118]) {
      await b.waitFor(`(__bh.camera.pads.room.count(__bh.camera, ${ana.slot}) ?? -99) >= ${t}`, 60_000);
      console.log(`    T+${t} s: ${JSON.stringify(await seen())}`);
    }
    await b.waitFor(`__bh.camera.loose.filter((q) => q.by === ${ana.slot} && q.id === "shuttle-srb").length === 2`, 30_000);
    const S = await seen();
    console.log(`    ${JSON.stringify(S)}`);
    expect([S.boosters, S.tank]).toEqual([false, true]);
    expect(S.levels.slice(0, 3).every((x) => x > 0.5)).toBe(true);
    expect(S.levels[3]).toBe(0);
    expect(ana.errors).toEqual([]);
    expect(b.cdp.errors).toEqual([]);
  }, 200_000);
});
