import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { ourOrbitPose } from "../../src/game/place";
import { App, E2E, stopServer } from "./lib/app";
import { type Peer, simPeer } from "./lib/peer";
import { viewPast } from "./lib/view";

// What a room flies together with the Shuttle and the helicopters (docs/PLAN-RESEAU-APPAREILS.md A6): one page, Ben's; Ana is the game's own
// controller and network session flown in Bun (lib/peer.ts). « A visit to the Shuttle » proposed by Ana aboard hers: Ben takes the Ranger, is put
// 150 m out on her ring's axis, docks — the last three metres of it —: both roles done, the mission won, on the board. Then a
// helicopter's exercise proposed: Ben's card names it, his H145 stands at its start; Ana's marks and his on the board, the better first.
// Asserts: the role, the place, the docking counted, the verdict; the card's words, the exercise begun, the ranking; no error on either side.
// The pictures (NET_MODES_OUT, remote-results/net-modes) are to be looked at. Duration: ~3 min.

const OUT = process.env.NET_MODES_OUT ?? "remote-results/net-modes";

describe.skipIf(!E2E)("a room's exercises with the Shuttle and the helicopters", () => {
  let b: App;
  let ana: Peer;
  const shot = (name: string) => b.snap(`${OUT}/${name}.png`);
  const settled = () => b.settled(60_000).catch((e) => console.log("  ", String(e).slice(0, 200)));
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    b = await App.boot({ width: 1440, height: 810, tiles: true, hash: "scene=game:artemis" });
    b.steps(["une visite à la navette", "l'amarrage", "un exercice d'hélicoptère", "perdu, reposé"]);
    await b.waitFor("__bh.camera.piloting", 120_000);
    await b.js(`(() => { Object.assign(__bh.settings, { vessel: "ranger", spaceAssist: "manual", subtitles: false, traffic: false });
      __bh.net.setName("Ben"); __bh.game.setDate("2026-06-21T15:00:00Z"); return 1; })()`);
    const hour = await b.js<number>("__bh.sim.time");
    ana = await simPeer({
      ...{ app: b, name: "Ana", vessel: "shuttle", at: ourOrbitPose({ body: "earth", altKm: 340, inc: 28, raan: 90, nu: 0 }, hour) },
      place: ({ c }) => {
        c.s.spaceAssist = "manual";
        c.shuttleBay = true;
      },
    });
    await b.js(`(() => { __bh.net.join("${ana.code}"); return 1; })()`);
    await b.waitFor(`__bh.net.net?.room?.code === "${ana.code}" && __bh.net.net.clock.synced`, 20_000);
    await b.waitFor(`!!__bh.net.session.ships.find((x) => x.slot === ${ana.slot})`, 20_000);
    // (its waits are capped above; the hour: Chrome's turn, another session's e2e before)
  }, 3_600_000);
  afterAll(() => {
    ana?.close();
    b?.close();
    stopServer();
  });

  test("the visit proposed: Ben the Ranger's pilot, 150 m out on her ring's axis, she his target", async () => {
    await b.step("une visite à la navette");
    ana.net.event({ kind: "coop", id: "coop-shuttle", role: "shuttle" });
    ana.net.event({ kind: "coop-in", id: "coop-shuttle", role: "shuttle" });
    await b.waitFor(`!!document.querySelector('[data-testid="net-coop"]')`, 10_000);
    const words = await b.js<string>(`document.querySelector('[data-testid="net-coop"] p').textContent`);
    console.log(`  ${words}`);
    expect(words).toContain("A visit to the Shuttle");
    await b.click('[data-testid="net-coop-yes"]');
    await b.waitFor(`__bh.camera.spaceMission?.M.id === "coop:coop-shuttle:ranger"`, 30_000);
    await b.waitFor(`((d) => d > 100 && d < 220)(__bh.net.session.ships.find((x) => x.slot === ${ana.slot})?.dist ?? 0)`, 30_000);
    expect(await b.js<string>(`String(__bh.settings.target)`)).toBe(`net:${ana.slot}`);
    await viewPast(b, ana.slot, 40);
    await settled();
    // (the camera on its way there: carried over a few seconds from where the placing left it)
    await Bun.sleep(3000);
    await shot("1-visite");
    expect(ana.errors).toEqual([]);
  }, 200_000);

  test("docked to her ring: his role done, hers too: the mission won", async () => {
    await b.step("l'amarrage");
    ana.net.event({ kind: "coopst", id: "coop-shuttle", role: "shuttle", i: 1, ended: false, ok: false });
    console.log(`  ${await b.js<string>(`__bh.net.session.placeAtPort(${ana.slot}, 3, 0.12)`)}`);
    await b.waitFor(`!!__bh.camera.netDocked`, 60_000);
    // (hers: a craft docked to ours counts as docked)
    await ana.until("the Ranger on her ring", (run) => run.c.netHosting === true, 10_000);
    ana.net.event({ kind: "coopst", id: "coop-shuttle", role: "shuttle", i: 2, ended: true, ok: true });
    await b.waitFor(`__bh.net.session.coop?.told && __bh.net.session.coop.roles.get("ranger").ok`, 20_000);
    const R = await b.js<string>(`document.querySelector('[data-testid="flight-report"]').textContent`);
    console.log(`  ${R.slice(0, 160)}`);
    expect(R).toMatch(/Co-op · A visit to the Shuttle/);
    expect(R).toMatch(/20\.0 \/ 20/);
    await shot("2-gagne");
    expect(ana.errors).toEqual([]);
  }, 120_000);

  test("a helicopter's exercise for all: his card, his H145 at its start, both marks on the board", async () => {
    await b.step("un exercice d'hélicoptère");
    await b.js(`(() => { if (__bh.camera.netDocked) __bh.camera.netUndock(); return 1; })()`);
    ana.net.event({ kind: "rchal", id: "heli-hover" });
    await b.waitFor(`!!document.querySelector('[data-testid="net-rchal"]')`, 10_000);
    const words = await b.js<string>(`document.querySelector('[data-testid="net-rchal"] p').textContent`);
    console.log(`  ${words}`);
    expect(words).toMatch(/Helicopter · /);
    await b.click('[data-testid="net-rchal-yes"]');
    await b.waitFor(`__bh.fleet.active === "h145" && __bh.camera.heliTaskState()?.id === "hover"`, 90_000);
    await settled();
    await shot("3-exercice");
    // (her marks heard; his, as his controller tells them at the exercise's end — flown to its end in tests/heli-tasks.test.ts)
    ana.net.event({ kind: "rpt", r: { kind: "challenge", ref: "challenge:heli-hover", title: "The hover", score: 15.4, letter: "B" } });
    await b.js(`(() => { __bh.camera.onHeliTaskDone("hover", "The hover", 92); return 1; })()`);
    await b.waitFor(`__bh.net.session.results.filter((r) => r.ref === "challenge:heli-hover").length === 2`, 10_000);
    await b.js(`(__bh.net.openTab("results"), 1)`);
    await Bun.sleep(600);
    await shot("4-tableau");
    const board = await b.js<string>(`document.querySelector('[data-testid="net-panel"]')?.textContent ?? ""`);
    const at = board.indexOf("Helicopter · ");
    console.log(`  ${board.slice(at, at + 120)}`);
    expect(at).toBeGreaterThanOrEqual(0);
    expect(board.indexOf("18.4/20", at)).toBeLessThan(board.indexOf("15.4/20", at));
    expect(board.indexOf("18.4/20", at)).toBeGreaterThan(at);
    expect(ana.errors).toEqual([]);
  }, 200_000);

  test("lost in the room: set down whole on a runway, the others flying on; set down by its pilot first: left there", async () => {
    await b.step("perdu, reposé");
    await b.js(
      `(() => { document.querySelector('[data-testid="net-panel"] .k-close, .k-modal .k-x')?.click(); __bh.heli.task(null); return 1; })()`,
    );
    const S = () =>
      b.js<{
        lost: string | null;
        onGround: boolean;
        lat: number;
        lon: number;
      }>(`(() => { const s = __bh.heli.state(), g = __bh.camera.geoNow();
      return { lost: s.lost, onGround: s.onGround, lat: g.lat, lon: g.lon }; })()`);
    /** both engines out, sixty metres up, the lever left where it is */
    const fall = async () => {
      await b.js(`(() => { const s = __bh.heli.state(), g = __bh.camera.geoNow();
        __bh.heli.air({ lat: g.lat, lon: g.lon, h: s.h - s.agl + 60, hdg: 0, speed: 0 }); __bh.heli.mode("off");
        for (const e of ["engine1", "engine2"]) __bh.heli.fail(e); return 1; })()`);
      await b.waitFor(`!!__bh.heli.state().lost`, 30_000);
    };
    await fall();
    console.log(`  ${(await S()).lost}`);
    expect(await b.js<boolean>(`__bh.settings.animate`)).toBe(true);
    await b.waitFor(`!__bh.heli.state().lost && __bh.heli.state().onGround`, 15_000);
    await fall();
    await b.js(`(() => { __bh.heli.relaunch(); return 1; })()`);
    await b.waitFor(`!__bh.heli.state().lost`, 10_000);
    const was = await S();
    // (past the four seconds after which it was taken to a runway)
    const until = (await b.js<number>(`__bh.net.net.roomNow()`)) + 5;
    await b.waitFor(`__bh.net.net.roomNow() > ${until}`, 15_000);
    const now = await S();
    const moved = Math.hypot(now.lat - was.lat, now.lon - was.lon) * 111_000;
    console.log(`  left where its pilot set it down: moved ${moved.toFixed(1)} m`);
    expect(moved).toBeLessThan(5);
    expect(now.lost).toBeNull();
    expect(b.cdp.errors).toEqual([]);
  }, 120_000);
});
