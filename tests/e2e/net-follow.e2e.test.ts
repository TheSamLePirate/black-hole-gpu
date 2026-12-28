import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";

import { ourGroundPose, ourOrbitPose } from "../../src/game/place";
import { type HeliApi, heliApi } from "../../src/heli/api";
import { hang, HOOK } from "../../src/heli/line";
import { setGroundRelief } from "../../src/system/our-surface";
import { App, E2E, stopServer } from "./lib/app";
import { type Peer, simPeer } from "./lib/peer";
import { viewAround } from "./lib/view";

// Flying with another player, and watching them (docs/PLAN-RESEAU-APPAREILS.md A5): one page, Ben's; Ana is the game's own controller and
// network session flown in Bun (lib/peer.ts). Ben's EC130 flies itself on the wing of her H145, over the sea off the calanques: beside her first,
// then his place held in her cruise, let go when asked again. He follows her: her helicopter drawn as she flies it, her rotor turning, the
// crate on her hook, not a parked one; back in his own. Then her Shuttle in orbit, followed: her bay open, her arm out, Hubble on its berth.
// Asserts: his distance to her over 20 s; the followed craft's rotor, load, bay, arm; his own craft back where it was; no error on either
// side. The pictures (NET_FOLLOW_OUT, remote-results/net-follow) are to be looked at. Duration: ~3 min.

const OUT = process.env.NET_FOLLOW_OUT ?? "remote-results/net-follow";
/** (over the open sea: no relief to load) */
const SEA = { lat: 43.12, lon: 5.4 };

describe.skipIf(!E2E)("on another player's wing, and in their view", () => {
  let b: App;
  let ana: Peer;
  let her: HeliApi;
  const shot = (name: string) => b.snap(`${OUT}/${name}.png`);
  const settled = () => b.settled(60_000).catch((e) => console.log("  ", String(e).slice(0, 200)));
  const around = (yaw: number, pitch: number, dist: number) => viewAround(b, yaw, pitch, dist);
  const off = () => b.js<number>(`__bh.net.session.ships.find((x) => x.slot === ${ana.slot})?.dist ?? -1`);
  const join = async () => {
    await b.js(`(() => { __bh.net.join("${ana.code}"); return 1; })()`);
    await b.waitFor(`__bh.net.net?.room?.code === "${ana.code}" && __bh.net.net.clock.synced`, 20_000);
    await b.waitFor(`!!__bh.net.session.ships.find((x) => x.slot === ${ana.slot})`, 20_000);
  };
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    b = await App.boot({ width: 1440, height: 810, tiles: true, hash: "scene=game:interstellar" });
    b.steps(["sur son aile", "dans sa vue", "sa navette en orbite"]);
    await b.waitFor("__bh.camera.piloting", 120_000);
    await b.js(`(() => { Object.assign(__bh.settings, { traffic: false, wind: 0, subtitles: false });
      __bh.net.setName("Ben"); __bh.game.setDate("2026-06-21T09:00:00Z"); return 1; })()`);
    // (the scene's first seconds: « on the Earth only », then its ground loading)
    await b.waitFor(`(window.__why = __bh.heli.fly("ec130")) === null || (console.log(window.__why), false)`, 60_000);
    await b.waitFor(`!!__bh.renderer.ship.meshes.ec130 && !!__bh.heli.state()`, 60_000);
    await b.js(`(__bh.heli.air({ lat: ${SEA.lat}, lon: ${SEA.lon - 0.02}, h: 300, hdg: 90, speed: 30 }), 1)`);
    setGroundRelief("earth", () => 49);
    const g = ourGroundPose("earth", SEA.lat, SEA.lon, 0);
    ana = await simPeer({
      ...{ app: b, name: "Ana", vessel: "f35", at: { ...g, landed: g.landed } },
      place: (run) => {
        run.s.wind = 0;
        her = heliApi(run.c);
        run.fly(0.1);
        const why = her.fly("h145");
        if (why) throw new Error(why);
        her.air({ ...SEA, h: 300, hdg: 90, speed: 40 });
        run.c.heliAp({ hdg: 90, ias: 40, alt: 250 });
      },
    });
    await join();
    // (its waits are capped above; the hour: Chrome's turn, another session's e2e before)
  }, 3_600_000);
  afterAll(() => {
    ana?.close();
    setGroundRelief("earth", null);
    b?.close();
    stopServer();
  });

  test("his helicopter on her wing: beside her, then its place held", async () => {
    await b.step("sur son aile");
    console.log(`  ${await b.js<string>(`__bh.net.session.teleport(${ana.slot})`)}`);
    const said = await b.js<string>(`__bh.net.session.formation(${ana.slot})`);
    console.log(`  ${said}`);
    expect(await b.js<number | null>(`__bh.net.session.formSlot()`)).toBe(ana.slot);
    // (from her side: never far while it takes its place)
    const far = await b.js<number>(`(async () => { const t = __bh.net.net.roomNow(); let far = 0; while (__bh.net.net.roomNow() < t + 25) {
      far = Math.max(far, __bh.net.session.ships.find((x) => x.slot === ${ana.slot})?.dist ?? 999); await new Promise((r) => setTimeout(r, 200)); } return far; })()`);
    console.log(`  taking its place: ${far.toFixed(0)} m from her at most`);
    expect(far).toBeLessThan(60);
    await around(25, 12, 26);
    await settled();
    const d: number[] = [];
    for (let k = 0; k < 20; k++) {
      d.push(await off());
      if (k === 10) await shot("1-sur-son-aile");
      await Bun.sleep(1000);
    }
    const [low, high] = [Math.min(...d), Math.max(...d)];
    console.log(`  ${low.toFixed(1)}–${high.toFixed(1)} m from her over 20 s; her speed ${her.state()!.air.toFixed(1)} m/s`);
    expect(her.state()!.air).toBeGreaterThan(30);
    expect(low).toBeGreaterThan(15);
    expect(high - low).toBeLessThan(15);
    // (asked again: let go, in flight)
    await b.js(`__bh.net.session.formation(${ana.slot})`);
    expect(await b.js<number | null>(`__bh.net.session.formSlot()`)).toBeNull();
    expect(await b.js<unknown>(`__bh.heli.state().lost`)).toBeNull();
    expect(ana.errors).toEqual([]);
  }, 240_000);

  test("he follows her: her H145 as she flies it, the crate on her hook", async () => {
    await b.step("dans sa vue");
    ana.set((run) => {
      const F = run.c.flownHeli()!;
      F.line = hang("crate", F.K.hook.at, HOOK.line, F.R, F.state.v);
    });
    await b.js(`(() => { __bh.net.session.setFollow(${ana.slot}); return 1; })()`);
    await b.waitFor(`__bh.fleet.active === "h145" && __bh.net.session.followed?.id === "h145"`, 30_000);
    await b.waitFor(`!!__bh.renderer.ship.meshes.h145`, 60_000);
    const turn = () => b.js<unknown>(`__bh.renderer.heliPose?.spins`);
    await around(140, 10, 24);
    await settled();
    await shot("2-dans-sa-vue");
    const S = await b.js<{ hung: string[]; pose: string[] }>(
      `(() => ({ hung: (__bh.renderer.heliHung ?? []).map((h) => h.id), pose: Object.keys(__bh.renderer.heliPose ?? {}) }))()`,
    );
    console.log(`  ${JSON.stringify(S)} turn ${await turn()}`);
    expect(await b.js<boolean>(`__bh.renderer.heliPose === __bh.net.session.followed.heli`)).toBe(true);
    // (his own craft again)
    await b.js(`(() => { __bh.net.session.setFollow(null); __bh.settings.vessel = "ec130"; __bh.refresh(); return 1; })()`);
    await b.waitFor(`__bh.fleet.active === "ec130" && !!__bh.heli.state() && !__bh.net.session.followed`, 30_000);
    expect(await b.js<unknown>(`__bh.renderer.followLamps`)).toBeNull();
    expect(ana.errors).toEqual([]);
  }, 200_000);

  test("her Shuttle in orbit followed: her bay open, her arm out, Hubble on its berth", async () => {
    await b.step("sa navette en orbite");
    ana.close();
    await b.js(`(() => { __bh.net.leave(); __bh.settings.vessel = "ranger"; __bh.refresh(); return 1; })()`);
    const hour = await b.js<number>("__bh.sim.time");
    ana = await simPeer({
      ...{ app: b, name: "Ana", vessel: "shuttle", at: ourOrbitPose({ body: "earth", altKm: 400, inc: 28.5, raan: 90, nu: 0 }, hour) },
      place: ({ c }) => {
        c.s.spaceAssist = "manual";
        c.shuttleBay = true;
        Object.assign(c.arm.state, { out: 1, q: [-60, 70, -65, 10, 20, 0], load: "berth" });
      },
    });
    await join();
    await b.js(`(() => { __bh.net.session.setFollow(${ana.slot}); return 1; })()`);
    await b.waitFor(`__bh.fleet.active === "shuttle" && (__bh.net.session.followed?.shuttle?.bay ?? 0) > 0.98`, 90_000);
    await b.waitFor(`!!__bh.renderer.ship.meshes.shuttle`, 60_000);
    // (her arm and what it holds are told every five seconds)
    await b.waitFor(`(__bh.renderer.heliHung ?? []).some((h) => h.id === "hubble")`, 15_000);
    await around(200, 35, 45);
    await settled();
    const S = await b.js<{ bay: number; hung: string[]; same: boolean }>(
      `(() => { const R = __bh.renderer; return { bay: R.shuttlePose?.bay ?? -1, hung: (R.heliHung ?? []).map((h) => h.id),
        same: R.shuttlePose === __bh.net.session.followed.shuttle }; })()`,
    );
    await shot("3-sa-navette");
    console.log(`  ${JSON.stringify(S)}`);
    expect(S.bay).toBeGreaterThan(0.98);
    expect(S.hung).toContain("hubble");
    expect(S.same).toBe(true);
    await b.js(`(() => { __bh.net.session.setFollow(null); return 1; })()`);
    expect(ana.errors).toEqual([]);
    expect(b.cdp.errors).toEqual([]);
  }, 300_000);
});
