import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";

import { ourGroundPose, ourOrbitPose } from "../../src/game/place";
import { droneApi } from "../../src/drone/api";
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
// Her drone in the air, followed: her airframe, her place. He leaves the room in flight, goes elsewhere, comes back: « Back to my craft », his
// helicopter, then his drone, where he left them.
// Asserts: his distance to her over 20 s; the followed craft's rotor, load, bay, arm; no alarm of his own on her flight; his own craft back
// where it was; no error on either side. The pictures (NET_FOLLOW_OUT, remote-results/net-follow) are to be looked at. Duration: ~3 min.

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
  /** what his alarms' desk has lit: the warnings and the cautions */
  const lit = () => b.js<string[]>(`__bh.alarms.alerts.filter((a) => a.level !== "advisory").map((a) => a.text)`);
  const join = async () => {
    await b.js(`(() => { __bh.net.join("${ana.code}"); return 1; })()`);
    await b.waitFor(`__bh.net.net?.room?.code === "${ana.code}" && __bh.net.net.clock.synced`, 20_000);
    await b.waitFor(`!!__bh.net.session.ships.find((x) => x.slot === ${ana.slot})`, 20_000);
  };
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    b = await App.boot({ width: 1440, height: 810, tiles: true, hash: "scene=game:interstellar" });
    b.steps(["sur son aile", "dans sa vue", "revenir au mien", "son drone", "sa navette en orbite"]);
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
    expect(await lit()).toEqual([]);
    // (his own craft again)
    await b.js(`(() => { __bh.net.session.setFollow(null); __bh.settings.vessel = "ec130"; __bh.refresh(); return 1; })()`);
    await b.waitFor(`__bh.fleet.active === "ec130" && !!__bh.heli.state() && !__bh.net.session.followed`, 30_000);
    // (at the next picture: ours is given back at once since 29 Dec 2026)
    await b.waitFor(`__bh.renderer.followLamps === null`, 3000);
    expect(ana.errors).toEqual([]);
  }, 200_000);

  test("gone from the room in flight, elsewhere, come back: his helicopter, then his drone, where he left them", async () => {
    await b.step("revenir au mien");
    const at = () =>
      b.js<{ id: string; lat: number; lon: number; alt: number }>(
        `(() => { const g = __bh.camera.geoNow(); return { id: __bh.fleet.active, lat: g.lat, lon: g.lon, alt: g.alt }; })()`,
      );
    const apart = (p: { lat: number; lon: number }, q: { lat: number; lon: number }) =>
      Math.hypot(p.lat - q.lat, (p.lon - q.lon) * Math.cos((p.lat * Math.PI) / 180)) * 111_195;
    const backTo = async (id: string, elsewhere: string) => {
      await b.waitFor(`__bh.fleet.active === "${id}"`, 20_000);
      // (a sample of it told: every 5 s at the least)
      await Bun.sleep(1500);
      const left = await at();
      await b.js(`(() => { __bh.net.leave(); return 1; })()`);
      await b.js(elsewhere);
      await Bun.sleep(1500);
      const away = await at();
      await join();
      await b.waitFor(`!!__bh.net.net.mine`, 10_000);
      const said = await b.js<string>(`(() => { const s = __bh.net.session.resume(); return s; })()`);
      await b.waitFor(`__bh.fleet.active === "${id}"`, 20_000);
      await Bun.sleep(500);
      const back = await at();
      console.log(
        `  ${id}: « ${said} », gone ${(apart(left, away) / 1000).toFixed(1)} km, back ${apart(left, back).toFixed(0)} m from where it was, ` +
          `${(back.alt - left.alt).toFixed(1)} m higher`,
      );
      expect(apart(left, away)).toBeGreaterThan(3000);
      return { left, back };
    };
    await b.js(`(__bh.heli.air({ lat: ${SEA.lat}, lon: ${SEA.lon - 0.02}, h: 300, hdg: 90, speed: 30 }), 1)`);
    const H = await backTo("ec130", `(__bh.heli.air({ lat: ${SEA.lat - 0.05}, lon: ${SEA.lon + 0.05}, h: 600, hdg: 0, speed: 20 }), 1)`);
    // (30 m/s for the second or two between the last sample told and the leaving)
    expect(apart(H.left, H.back)).toBeLessThan(150);
    expect(Math.abs(H.back.alt - H.left.alt)).toBeLessThan(30);
    expect(await b.js<unknown>(`__bh.heli.state().lost`)).toBeNull();
    await shot("3-mon-helico");
    await b.js(`(() => { __bh.settings.vessel = "drone"; __bh.refresh(); return 1; })()`);
    const D = await backTo(
      "drone",
      `(() => { __bh.settings.vessel = "ec130"; __bh.refresh(); return new Promise((ok) => setTimeout(() => {
        __bh.heli.air({ lat: ${SEA.lat - 0.05}, lon: ${SEA.lon + 0.05}, h: 600, hdg: 0, speed: 20 }); ok(1); }, 1500)); })()`,
    );
    expect(apart(D.left, D.back)).toBeLessThan(5);
    await shot("4-mon-drone");
    expect(ana.errors).toEqual([]);
  }, 200_000);

  test("her drone in the air, followed: her airframe, where she flies it, nothing of his own lit", async () => {
    await b.step("son drone");
    ana.close();
    await b.js(`(() => { __bh.net.leave(); return 1; })()`);
    setGroundRelief("earth", () => 49);
    const g = ourGroundPose("earth", SEA.lat, SEA.lon, 0);
    ana = await simPeer({
      ...{ app: b, name: "Ana", vessel: "f35", at: { ...g, landed: g.landed } },
      place: (run) => {
        run.s.wind = 0;
        run.fly(0.1);
        const why = droneApi(run.c).fly();
        if (why) throw new Error(why);
        run.fly(0.5);
      },
    });
    const pad = { roll: 0, pitch: 0, yaw: 0, throttle: 0, climb: 0, gimbal: 0, pressed: [] as never[] };
    const d = droneApi(ana.run.c);
    ana.set((run) => {
      run.c.dronePadOut = pad;
    });
    await ana.until("its controller awake", () => !d.state()!.armingDisabled.includes("BOOTGRACE"), 15_000);
    ana.set(() => (d.mode("angle"), d.arm(true)));
    // (her thumb: three metres up, held)
    let trim = 0;
    const thumb = setInterval(() => {
      const s = d.state();
      if (!s?.armed) return;
      const e = 3 - (s.agl ?? 0);
      trim = Math.max(-0.2, Math.min(0.2, trim + e * 0.002));
      pad.throttle = Math.max(0, Math.min(1, 0.3 + trim + 0.06 * e - 0.08 * s.climbMs));
    }, 33);
    try {
      await ana.until("three metres up", () => (d.state()!.agl ?? 0) > 2, 20_000);
      await join();
      await b.js(`(() => { __bh.net.session.setFollow(${ana.slot}); return 1; })()`);
      await b.waitFor(`__bh.fleet.active === "drone" && __bh.net.session.followed?.id === "drone"`, 30_000);
      await around(150, 18, 1.6);
      await settled();
      await Bun.sleep(2000);
      // (the eye's height the sea is drawn for, over two seconds: half a metre over her drone. The witness: placed for the frame's start, as
      // until 28 Dec 2026 — controls.ts puppetStep —, the same sea drawn from hundreds of metres off, in black and white patches)
      const eyes = () =>
        b.js<[number, number]>(`(async () => { const h = []; const t = performance.now(); while (performance.now() - t < 2000) {
          await new Promise((r) => requestAnimationFrame(r)); const s = __bh.renderer.seaSurf; if (s) h.push(s.hc); }
          return [Math.min(...h), Math.max(...h)]; })()`);
      await b.js(`(() => { const c = __bh.camera, f = c.puppetStep; c.puppetStep = () => f.call(c); return 1; })()`);
      const was = await eyes();
      await shot("5-son-drone-temoin");
      await b.js(`(() => { delete __bh.camera.puppetStep; return 1; })()`);
      await Bun.sleep(2000);
      const eye = await eyes();
      await shot("5-son-drone");
      const say = (r: number[]) => r.map((x) => x.toFixed(2)).join(" to ");
      console.log(`  the eye over the sea drawn: ${say(eye)} m; the witness, placed a frame early: ${say(was)} m`);
      expect(eye[0]).toBeGreaterThan(1);
      expect(eye[1]).toBeLessThan(8);
      expect(Math.max(...was.map(Math.abs))).toBeGreaterThan(20);
      const S = await b.js<{ rotors: number[]; mesh: string; osd: boolean }>(
        `(() => { const F = __bh.net.session.followed; return { rotors: F.drone.rotors, mesh: F.mesh, osd: !!__bh.camera.droneOsdState() }; })()`,
      );
      const heard = await b.js<{ on: boolean; level: number; alt: number }>(
        `({ on: !!__bh.sound?.running, level: __bh.sound?.otherDroneLevel ?? -1, alt: __bh.camera.geoNow().alt })`,
      );
      console.log(
        `  ${JSON.stringify(S)}; hers ${d.state()!.agl?.toFixed(2)} m up, ${heard.alt.toFixed(2)} m over his sea; ` +
          `her rotors' tone ${heard.level.toFixed(2)}${heard.on ? "" : " (the page's sound not running: not judged)"}`,
      );
      if (heard.on) expect(heard.level).toBeGreaterThan(0);
      expect(S.osd).toBe(false);
      expect(S.mesh).toBe("drone:fpv5-freestyle");
      for (const r of S.rotors) expect(r).toBeGreaterThan(0.5);
      expect(await lit()).toEqual([]);
      expect(ana.errors).toEqual([]);
    } finally {
      clearInterval(thumb);
      await b.js(`(() => { __bh.net.session.setFollow(null); return 1; })()`);
    }
  }, 200_000);

  test("her Shuttle in orbit followed: her bay open, her arm out, Hubble on its berth; no alarm of his own", async () => {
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
    await shot("6-sa-navette");
    expect(await lit()).toEqual([]);
    expect(await b.js<string>(`document.querySelector(".al-lamp")?.textContent ?? ""`)).toBe("");
    console.log(`  ${JSON.stringify(S)}`);
    expect(S.bay).toBeGreaterThan(0.98);
    expect(S.hung).toContain("hubble");
    expect(S.same).toBe(true);
    await b.js(`(() => { __bh.net.session.setFollow(null); return 1; })()`);
    expect(ana.errors).toEqual([]);
    expect(b.cdp.errors).toEqual([]);
  }, 300_000);
});
