import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { ourOrbitPose } from "../../src/game/place";
import { NetClient } from "../../src/net/client";
import { GEARS } from "../../src/gear";
import { App, E2E, stopServer } from "./lib/app";
import { type Peer, simPeer } from "./lib/peer";
import { viewAround, viewPast } from "./lib/view";
import { axesQuat, kindIndex } from "../../src/controller/netcraft";
import { emptyVisual, type ShuttleVisual } from "../../src/net/proto";
import { ourState } from "../../src/system/our-side";

// The Space Shuttle as another player of the room sees it (docs/PLAN-RESEAU-APPAREILS.md A1, A2): one page, Ben's; Ana is the game's own
// controller and network session flown in Bun (lib/peer.ts). In orbit, her bay open, her arm out, Hubble on its berth; an orbital burn — its two
// engines alone, not the three main ones —; her bay shut: Ben's Ranger does not latch onto her ring through the doors, opened it does. Ben's own
// Shuttle left in the room and taken back by « Back to my craft »: her bay, her arm, Hubble, her tanks as he left them. Then Ana's on
// Edwards' runway: her gear out, her elevons, her chute — her samples made here, as her page makes them (tests/shuttle-net.test.ts).
// Asserts: on Ben's page her bay, her arm's joints, Hubble, her flames engine by engine, the docking refused then made, her wheels and her chute; no
// error on either side. The pictures (NET_SHUTTLE_OUT, remote-results/net-shuttle) are to be looked at. Duration: ~3 min.

const OUT = process.env.NET_SHUTTLE_OUT ?? "remote-results/net-shuttle";

describe.skipIf(!E2E)("the Shuttle seen by another player", () => {
  let b: App;
  let ana: Peer;
  const shot = (name: string) => b.snap(`${OUT}/${name}.png`);
  const settled = () => b.settled(60_000).catch((e) => console.log("  ", String(e).slice(0, 200)));
  const around = (yaw: number, pitch: number, dist: number) => viewAround(b, yaw, pitch, dist);
  const her = () => `__bh.net.session.ships.find((x) => x.slot === ${ana.slot})`;
  const seen = () =>
    b.js<{
      d: number;
      bay: number;
      load: string | null;
      shoulder: number;
      hung: string[];
      lit: number[];
      chute: { open: number; out: number; away: number } | null;
      gear: number;
    }>(`(() => { const s = ${her()}, S = s.state.vis.shuttle, P = s.shuttle?.props ?? {};
      return { d: Math.round(Math.hypot(...s.rel) * 10) / 10, bay: s.shuttle?.bay ?? -1, load: __bh.net.session.arms.get(${ana.slot})?.load ?? null,
        shoulder: P["fdm/jsbsim/systems/rms/ang-shoulder-pitch-deg"] ?? 0, hung: (s.hung ?? []).map((h) => h.id),
        lit: (s.thrust.levels ?? []).flatMap((x, k) => (x > 0.05 ? [k] : [])), chute: S?.chute ?? null, gear: s.state.vis.gear }; })()`);
  const bay = (open: boolean) => `(${her()}?.shuttle?.bay ?? -1) ${open ? "> 0.98" : "< 0.02"}`;
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    b = await App.boot({ width: 1440, height: 810, tiles: true, hash: "scene=game:artemis" });
    b.steps(["la soute, le bras, Hubble", "la poussée", "l'arrimage", "sa navette reprise", "sur la piste"]);
    await b.waitFor("__bh.camera.piloting", 120_000);
    // (by day over the Atlantic, 500 km up)
    await b.js(
      `(() => { Object.assign(__bh.settings, { vessel: "ranger", spaceAssist: "manual", subtitles: false, traffic: false }); __bh.game.setDate("2026-06-21T15:00:00Z"); return 1; })()`,
    );
    await b.waitFor(`__bh.fleet.active === "ranger"`, 30_000);
    // (400 km up, eastward, two minutes before the noon of her orbit; her bay open, flown by hand)
    const hour = await b.js<number>("__bh.sim.time");
    const sun = ourState("sun", hour).pos.map((x, k) => x - ourState("earth", hour).pos[k]!);
    const orbit = (nu: number) => ourOrbitPose({ body: "earth", altKm: 400, inc: 28.5, raan: 90, nu }, hour);
    const up = (nu: number) => orbit(nu).up.reduce((s, x, k) => s + x * sun[k]!, 0);
    const noon = Array.from({ length: 72 }, (_, k) => 5 * k).reduce((p, q) => (up(q) > up(p) ? q : p));
    ana = await simPeer({
      ...{ app: b, name: "Ana", vessel: "shuttle", at: orbit(noon - 8) },
      place: ({ c }) => {
        c.s.spaceAssist = "manual";
        c.shuttleBay = true;
      },
    });
    await b.js(`(() => { __bh.net.setName("Ben"); __bh.net.join("${ana.code}"); return 1; })()`);
    await b.waitFor(`__bh.net.net?.room?.code === "${ana.code}" && __bh.net.net.clock.synced`, 20_000);
    await b.waitFor(`!!${her()} && !__bh.net.session.teleport(-1).includes("clock")`, 30_000);
    // (its waits are capped above; the hour: Chrome's turn, another session's e2e before)
  }, 3_600_000);
  afterAll(() => {
    ana?.close();
    b?.close();
    stopServer();
  });

  test("in orbit: her bay open, her arm out, Hubble on its berth", async () => {
    await b.step("la soute, le bras, Hubble");
    ana.set(({ c }) => {
      const S = c.arm.state;
      S.out = 1;
      S.q = [-60, 70, -65, 10, 20, 0];
      S.load = "berth";
    });
    console.log(`  ${await b.js<string>(`__bh.net.session.placeAtPort(${ana.slot}, 34, 0)`)}`);
    await b.waitFor(`__bh.net.session.arms.get(${ana.slot})?.load === "berth" && ${bay(true)}`, 60_000);
    // (seen from beyond him, a little aside: both in the picture)
    await viewPast(b, ana.slot, 34);
    await settled();
    await shot("1-orbite");
    const S = await seen();
    console.log(`  ${JSON.stringify(S)}`);
    expect(S.hung).toContain("hubble");
    // (the rig counts it the other way)
    expect(Math.abs(Math.abs(S.shoulder) - 70)).toBeLessThan(1);
    expect(S.lit).toEqual([]);
    expect(ana.errors).toEqual([]);
  }, 200_000);

  test("an orbital burn: her two orbital engines alone", async () => {
    await b.step("la poussée");
    ana.set(({ c }) => void (c.pilot.throttle = 1));
    const lit = await b.waitOptional(`(${her()}?.thrust.levels ?? []).some((x) => x > 0.9)`, 15_000);
    const S = await seen();
    await shot("2-poussee");
    ana.set(({ c }) => void (c.pilot.throttle = 0));
    expect(lit).toBeTruthy();
    console.log(`  lit: ${S.lit}`);
    expect(S.lit).toEqual([0, 1]);
    await b.waitFor(`(${her()}?.thrust.levels ?? [1]).every((x) => x < 0.05)`, 15_000);
  }, 60_000);

  test("her bay shut: Ben's Ranger does not latch through its doors, and is told why; open: it does", async () => {
    await b.step("l'arrimage");
    ana.set(({ c }) => {
      Object.assign(c.arm.state, { out: 0, q: [0, 0, 0, 0, 0, 0], load: "none" });
      c.shuttleBay = false;
    });
    await b.waitFor(bay(false), 90_000);
    await b.js(
      `(() => { window.said = []; const say = __bh.camera.onPilotMessage; __bh.camera.onPilotMessage = (m) => { said.push(m); say?.(m); }; return 1; })()`,
    );
    console.log(`  ${await b.js<string>(`__bh.net.session.placeAtPort(${ana.slot}, 3, 0.25)`)}`);
    const told = await b.waitOptional(`said.some((m) => /doors are shut/.test(m))`, 40_000);
    await around(18, 14, 30);
    await Bun.sleep(1000);
    await shot("3-soute-fermee");
    console.log(`  said: ${await b.js<string>(`said.join(" | ")`)}`);
    expect(told).toBeTruthy();
    expect(await b.js<boolean>(`!!__bh.camera.netDocked`)).toBe(false);
    console.log(`  ${await b.js<string>(`said.find((m) => /doors are shut/.test(m))`)}`);
    await b.js(`__bh.net.session.placeAtPort(${ana.slot}, 40, 0)`);
    ana.set(({ c }) => void (c.shuttleBay = true));
    await b.waitFor(bay(true), 90_000);
    await b.js(`__bh.net.session.placeAtPort(${ana.slot}, 3, 0.15)`);
    await b.waitFor(`!!__bh.camera.netDocked`, 60_000);
    await around(40, 20, 34);
    await Bun.sleep(1500);
    await shot("4-arrime");
    await b.js(`(() => { __bh.camera.undock(); return 1; })()`);
    expect(ana.errors).toEqual([]);
  }, 330_000);

  test("Ben's own Shuttle left in the room, taken back: her bay open, her arm and Hubble, her tanks as he left them", async () => {
    await b.step("sa navette reprise");
    await b.js(`(() => { __bh.settings.vessel = "shuttle"; __bh.refresh(); return 1; })()`);
    await b.waitFor(`__bh.fleet.active === "shuttle" && !!__bh.renderer.ship.meshes.shuttle`, 60_000);
    await b.js(`(() => { const c = __bh.camera; c.shuttleBaySet(true); Object.assign(c.arm.state, { out: 1, q: [-60, 70, -65, 10, 20, 0], load: "berth" });
      for (const k in __bh.fleet.shuttle.kg) __bh.fleet.shuttle.kg[k] *= 0.4; return 1; })()`);
    const own = () =>
      b.js<{ bay: boolean; load: string; shoulder: number; oms: number }>(`(() => { const c = __bh.camera;
        return { bay: c.shuttleBay, load: c.arm.state.load, shoulder: Math.round(c.arm.state.q[1]), oms: Math.round(__bh.fleet.shuttle.kg.omsL) }; })()`);
    // (a sample of her told)
    await Bun.sleep(2500);
    const left = await own();
    await b.js(`(() => { __bh.net.leave(); __bh.settings.vessel = "ranger"; __bh.refresh(); return 1; })()`);
    await b.waitFor(`__bh.fleet.active === "ranger"`, 30_000);
    // (a flight begun anew meanwhile, as any scene's or placing's)
    await b.js(`(() => { __bh.camera.newFlight(); return 1; })()`);
    const between = await own();
    await b.js(`(() => { __bh.net.join("${ana.code}"); return 1; })()`);
    await b.waitFor(`__bh.net.net?.room?.code === "${ana.code}" && __bh.net.net.clock.synced && !!__bh.net.net.mine`, 20_000);
    await b.waitFor(`__bh.net.session.timedRoom === "${ana.code}"`, 10_000);
    const said = await b.js<string>(`__bh.net.session.resume()`);
    await b.waitFor(`__bh.fleet.active === "shuttle"`, 20_000);
    console.log(`  at once: ${JSON.stringify(await own())}`);
    await b.waitFor(`(__bh.renderer.shuttlePose?.bay ?? 0) > 0.98`, 90_000);
    await around(200, 35, 45);
    await settled();
    await shot("5-reprise");
    const now = await own();
    console.log(`  « ${said} »: left ${JSON.stringify(left)}, a flight anew ${JSON.stringify(between)}, back ${JSON.stringify(now)}`);
    expect(left).toMatchObject({ bay: true, load: "berth", shoulder: 70 });
    expect(between).toMatchObject({ bay: false, load: "none" });
    expect({ ...now, oms: 0 }).toEqual({ ...left, oms: 0 });
    expect(Math.abs(now.oms - left.oms)).toBeLessThan(50);
    await b.js(`(() => { __bh.settings.vessel = "ranger"; __bh.refresh(); return 1; })()`);
    await b.waitFor(`__bh.fleet.active === "ranger"`, 30_000);
    expect(ana.errors).toEqual([]);
  }, 300_000);

  test("on Edwards' runway: her gear, her elevons, her chute", async () => {
    await b.step("sur la piste");
    ana.close();
    await b.js(`(() => { __bh.net.leave(); __bh.settings.vessel = "f35"; return 1; })()`);
    await b.waitFor(`__bh.fleet.active === "f35" && !!__bh.camera.ourLanded`, 60_000);
    await b.js(`(() => { __bh.game.setDate("2026-06-21T17:30:00Z"); __bh.game.lineUp("Edwards"); return 1; })()`);
    await b.waitFor(`!!__bh.camera.ourLanded && __bh.relief("earth", 34.905, -117.884) > 100`, 60_000);
    await settled();
    await b.js(`__bh.net.create("Runway").then(() => 1)`);
    await b.waitFor(`!!__bh.net.net?.room && __bh.net.net.clock.synced`, 20_000);
    type V = [number, number, number];
    const own = await b.js<{ code: string; p: V; fwd: V; up: V; right: V }>(
      `((o) => ({ code: __bh.net.net.room.code, p: o.p, fwd: o.fwd, up: o.up, right: o.right }))(__bh.camera.netOwn())`,
    );
    const net = new NetClient({
      ...{ url: new URL("/net", b.url).href.replace(/^http/, "ws"), build: "test" },
      id: { device: `ana-${Date.now()}`, name: "Ana", colour: "#33ccff" },
    });
    await net.join(own.code, "pilot");
    // (70 m ahead of Ben, 30 m to his left, her wheels on the ground his stand on)
    const lift = GEARS.shuttle!.height - GEARS.f35!.height;
    const p = own.p.map((x, k) => x + 70 * own.fwd[k]! - 30 * own.right[k]! + lift * own.up[k]!) as V;
    const block: ShuttleVisual = {
      ...{ bay: 0, elevon: [0.4, 0.4], flap: -0.5, tank: false, boosters: false, main: [0, 0, 0], srb: 0 },
      ...{ ku: false, ring: false, probes: [true, true], gone: { arm: false, ku: false }, chute: { open: 1, out: 1, away: 0 } },
    };
    const timer = setInterval(() => {
      if (net.clock.synced)
        net.sendCraft({
          ...{ frame: 0, body: 0, kind: kindIndex("shuttle"), flags: 1, p, v: [0, 0, 0], q: axesQuat(own.fwd, own.up, own.right) },
          ...{ w: [0, 0, 0], a: [0, 0, 0], vis: { ...emptyVisual(), gear: 1, brake: 1, shuttle: block } },
        });
    }, 50);
    try {
      ana = { ...ana, slot: net.room!.slot };
      await b.waitFor(`!!${her()}?.state.vis.shuttle?.chute`, 15_000);
      // (from his right, a little ahead: her side, her chute behind her)
      await around(75, 9, 60);
      await settled();
      await Bun.sleep(1500);
      await shot("5-piste-parachute");
      const S = await seen();
      console.log(`  ${JSON.stringify(S)}`);
      expect(S.gear).toBeGreaterThan(0.99);
      expect(S.chute!.open).toBeGreaterThan(0.98);
      expect(S.hung).toEqual([]);
      expect(b.cdp.errors).toEqual([]);
    } finally {
      clearInterval(timer);
      net.close();
    }
  }, 200_000);
});
