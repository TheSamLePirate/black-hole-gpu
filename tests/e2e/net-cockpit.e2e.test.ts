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
// flight. Ben's own helicopter is lost first, for good: the screen of his loss is off her five cockpits and back between them, over his wreck, its
// choices good (the witness: not put away, it covers her F-35's). Then his own cabin again, its displays his. The pictures (NET_COCKPIT_OUT,
// remote-results/net-cockpit) are to be looked at. Duration: ~3 min.

const OUT = process.env.NET_COCKPIT_OUT ?? "remote-results/net-cockpit";
const SEA = { lat: 43.12, lon: 5.4 };

describe.skipIf(!E2E)("another player's cockpit, from its seat", () => {
  let b: App;
  let ana: Peer | null = null;
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    b = await App.boot({ width: 1440, height: 810, tiles: true, hash: "scene=game:interstellar" });
    b.steps(["la perte", "a320", "shuttle", "h145", "ec130", "f35", "le témoin", "sa carte", "le sien"]);
    await b.waitFor("__bh.camera.piloting", 120_000);
    await b.js(`(() => { Object.assign(__bh.settings, { traffic: false, wind: 0, subtitles: false });
      __bh.net.setName("Ben"); __bh.game.setDate("2026-06-21T09:00:00Z"); return 1; })()`);
    // (every loss of ours as it is said, and where: 29 Dec 2026, on kerr-mini, « The tail struck the ground » stood over her F-35)
    await b.js(`(() => { const c = __bh.camera, was = c.onCraftLost; window.__losses = []; c.onCraftLost = (why) => { const g = c.geoNow();
      __losses.push({ why, id: __bh.fleet.active, lat: g?.lat, lon: g?.lon, alt: g?.alt, room: !!__bh.net.net?.room, follows: c.followsOther }); was?.(why); }; return 1; })()`);
    setGroundRelief("earth", () => 49);
    // (the hour: Chrome's turn, another session's e2e before)
  }, 3_600_000);
  /** the screen of our own loss: its words, its choices; our craft under it, the time */
  const lost = () =>
    b.js<{ card: string | null; choices: string[]; flown: string; heli: string | null; animate: boolean }>(`(() => {
      const E = document.querySelector(".craft-lost"); return { card: E?.querySelector(".cl-why")?.textContent ?? null,
        choices: [...(E?.querySelectorAll("button") ?? [])].map((x) => x.dataset.testid), flown: __bh.fleet.active, heli: __bh.heli.state()?.lost ?? null,
        animate: __bh.settings.animate }; })()`);
  /** our EC130 really lost, alone: its engine cut eighty metres over the sea */
  const lose = async () => {
    await b.js(`(() => { __bh.settings.animate = true; __bh.settings.vessel = "ec130"; __bh.refresh(); return 1; })()`);
    await b.waitFor(`__bh.fleet.active === "ec130" && !!__bh.heli.state()`, 30_000);
    await b.js(
      `(() => { __bh.heli.air({ lat: ${SEA.lat}, lon: ${SEA.lon}, h: 129, hdg: 90, speed: 0 }); __bh.heli.fail("engine1"); return 1; })()`,
    );
    await b.waitFor(`!!document.querySelector(".craft-lost")`, 30_000);
    return lost();
  };
  let ours: Awaited<ReturnType<typeof lost>>;

  test("our own helicopter lost, alone: its screen, the time stopped", async () => {
    await b.step("la perte");
    ours = await lose();
    console.log(`  ${JSON.stringify(ours)}`);
    expect(ours).toMatchObject({ flown: "ec130", animate: false });
    expect(ours.choices).toContain("cl-again");
  }, 90_000);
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
      // (back at our own controls, alone: our screen again as it was, over our own craft, still lost)
      await b.waitFor(`!!document.querySelector(".craft-lost")`, 5000);
      expect(await lost()).toEqual(ours);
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
      const L = await lost();
      console.log(`  ${id}: ${JSON.stringify(S)}; our screen ${L.card ?? "put away"}`);
      expect(S).toEqual({ words: ["NOT RECEIVED", "Ana's displays"], combat: false, report: false });
      expect({ card: L.card, animate: L.animate }).toEqual({ card: null, animate: true });
      expect(ana.errors).toEqual([]);
    }, 240_000);

  test("the witness: our screen not put away, as until 29 Dec 2026, stands over her cockpit", async () => {
    await b.step("le témoin");
    await b.js(`(() => { __bh.net.session.setFollow(null); __bh.net.leave(); return 1; })()`);
    await b.waitFor(`!!document.querySelector(".craft-lost")`, 5000);
    await b.js(
      `(() => { const d = __bh.net.session.d; window.__put = d.onFollow; d.onFollow = undefined; __bh.net.join("${ana!.code}"); return 1; })()`,
    );
    await b.waitFor(`!!__bh.net.session.ships.find((x) => x.slot === ${ana!.slot})`, 20_000);
    await b.js(`(() => { __bh.net.session.setFollow(${ana!.slot}); return 1; })()`);
    await b.waitFor(`__bh.fleet.active === "f35" && __bh.camera.followsOther`, 30_000);
    await Bun.sleep(1000);
    await b.snap(`${OUT}/temoin.png`);
    expect((await lost()).card).toBe(ours.card);
    await b.js(`(() => { __bh.net.session.d.onFollow = __put; __bh.net.session.setFollow(null); __bh.net.leave(); return 1; })()`);
    await Bun.sleep(500);
  }, 120_000);

  test("our screen's choice still works after her view: our helicopter set down again", async () => {
    await b.step("sa carte");
    ours = await lose();
    await b.js(`(() => { __bh.net.join("${ana!.code}"); return 1; })()`);
    await b.waitFor(`!!__bh.net.session.ships.find((x) => x.slot === ${ana!.slot})`, 20_000);
    await b.js(`(() => { __bh.net.session.setFollow(${ana!.slot}); return 1; })()`);
    await b.waitFor(`__bh.fleet.active === "f35" && __bh.camera.followsOther`, 30_000);
    expect((await lost()).card).toBeNull();
    await b.js(`(() => { __bh.net.session.setFollow(null); return 1; })()`);
    await b.waitFor(`!!document.querySelector(".craft-lost")`, 5000);
    // (still in the room: the others fly on, the time with them)
    expect(await lost()).toEqual({ ...ours, animate: true });
    await b.snap(`${OUT}/carte-revenue.png`);
    await b.click(`[data-testid="cl-again"]`);
    await b.waitFor(`!document.querySelector(".craft-lost") && __bh.heli.state()?.lost === null`, 10_000);
    expect(await lost()).toMatchObject({ card: null, flown: "ec130", heli: null, animate: true });
    console.log(`  losses: ${await b.js<string>(`JSON.stringify(__losses)`)}`);
  }, 120_000);

  test("his own cabin again: its displays his", async () => {
    await b.step("le sien");
    await b.js(`(() => { __bh.net.leave(); __bh.settings.vessel = "h145"; __bh.refresh(); return 1; })()`);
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
