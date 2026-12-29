import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { ourGroundPose, ourOrbitPose } from "../../src/game/place";
import { heliApi } from "../../src/heli/api";
import { setGroundRelief } from "../../src/system/our-surface";
import { App, E2E, stopServer } from "./lib/app";
import { type Peer, simPeer } from "./lib/peer";

// Another player's cockpit, watched from its seat (docs/PLAN-RESEAU-APPAREILS.md): one page, Ben's; Ana is the game's own controller and network
// session flown in Bun (lib/peer.ts), in an A320, a Space Shuttle, an H145, an EC130, an F-35. What her craft's displays show is not told to
// the room: they say so, none of Ben's figures on them, none of the last craft's pages; no weapon of his over her jet, no report of his own
// flight. Then his own cabin again, its displays his. The pictures (NET_COCKPIT_OUT, remote-results/net-cockpit) are to be looked at.
// Duration: ~2 min.

const OUT = process.env.NET_COCKPIT_OUT ?? "remote-results/net-cockpit";
const SEA = { lat: 43.12, lon: 5.4 };

describe.skipIf(!E2E)("another player's cockpit, from its seat", () => {
  let b: App;
  let ana: Peer | null = null;
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    b = await App.boot({ width: 1440, height: 810, tiles: true, hash: "scene=game:interstellar" });
    b.steps(["a320", "shuttle", "h145", "ec130", "f35", "le sien"]);
    await b.waitFor("__bh.camera.piloting", 120_000);
    await b.js(`(() => { Object.assign(__bh.settings, { traffic: false, wind: 0, subtitles: false });
      __bh.net.setName("Ben"); __bh.game.setDate("2026-06-21T09:00:00Z"); return 1; })()`);
    setGroundRelief("earth", () => 49);
    // (the hour: Chrome's turn, another session's e2e before)
  }, 3_600_000);
  afterAll(() => {
    ana?.close();
    setGroundRelief("earth", null);
    b?.close();
    stopServer();
  });

  for (const id of ["a320", "shuttle", "h145", "ec130", "f35"] as const)
    test(`her ${id}`, async () => {
      await b.step(id);
      ana?.close();
      await b.js(
        `(() => { __bh.net.session.setFollow(null); __bh.net.leave(); __bh.settings.shipMount = "around"; __bh.refresh(); return 1; })()`,
      );
      const hour = await b.js<number>("__bh.sim.time");
      const g = ourGroundPose("earth", SEA.lat, SEA.lon, 0);
      ana = await simPeer({
        ...{ app: b, name: "Ana", vessel: id === "h145" || id === "ec130" ? "f35" : id },
        at: id === "shuttle" ? ourOrbitPose({ body: "earth", altKm: 400, inc: 28.5, raan: 90, nu: 0 }, hour) : { ...g, landed: g.landed },
        place: (run) => {
          if (id !== "h145" && id !== "ec130") return;
          const her = heliApi(run.c);
          run.fly(0.1);
          her.fly(id);
          her.air({ ...SEA, h: 300, hdg: 90, speed: 40 });
          run.c.heliAp({ hdg: 90, ias: 40, alt: 250 });
        },
      });
      const slot = ana.slot;
      await b.js(`(() => { __bh.net.join("${ana.code}"); return 1; })()`);
      await b.waitFor(`__bh.net.net?.room?.code === "${ana.code}" && __bh.net.net.clock.synced`, 20_000);
      await b.waitFor(`!!__bh.net.session.ships.find((x) => x.slot === ${slot})`, 20_000);
      await b.js(`(() => { __bh.net.session.setFollow(${slot}); return 1; })()`);
      await b.waitFor(`__bh.fleet.active === "${id}" && !!__bh.renderer.ship.meshes.${id}`, 90_000);
      await b.js(`(() => { __bh.settings.shipMount = "cockpit"; __bh.refresh(); __bh.camera.viewReset?.(); return 1; })()`);
      await b.settled(60_000).catch((e) => console.log("  ", String(e).slice(0, 200)));
      await Bun.sleep(3000);
      await b.snap(`${OUT}/${id}.png`);
      const S = await b.js<{ words: string[] | null; combat: boolean; report: boolean }>(`(() => ({
        words: __bh.net.session.displaysWords(), combat: !!__bh.camera.flightInfo().combat,
        report: (document.querySelector('[data-testid="flight-report"]')?.hidden ?? true) === false }))()`);
      console.log(`  ${id}: ${JSON.stringify(S)}`);
      expect(S).toEqual({ words: ["NOT RECEIVED", "Ana's displays"], combat: false, report: false });
      expect(ana.errors).toEqual([]);
    }, 240_000);

  test("his own cabin again: its displays his", async () => {
    await b.step("le sien");
    await b.js(
      `(() => { __bh.net.session.setFollow(null); __bh.net.leave(); __bh.settings.vessel = "h145"; __bh.refresh(); return 1; })()`,
    );
    await b.waitFor(`__bh.fleet.active === "h145" && !!__bh.heli.state()`, 30_000);
    await b.js(`(() => { __bh.heli.air({ lat: ${SEA.lat}, lon: ${SEA.lon}, h: 300, hdg: 90, speed: 30 });
      __bh.settings.shipMount = "cockpit"; __bh.refresh(); __bh.camera.viewReset?.(); return 1; })()`);
    await b.settled(60_000).catch((e) => console.log("  ", String(e).slice(0, 200)));
    await Bun.sleep(3000);
    await b.snap(`${OUT}/mine.png`);
    expect(await b.js<unknown>(`__bh.net.session.displaysWords()`)).toBeNull();
    expect(b.cdp.errors).toEqual([]);
  }, 120_000);
});
