import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// journey — The H145 at work and in trouble (docs/PLAN-NAVETTE-HELICOPTERES.md, H5), at Kennedy, flown by its own autopilot:
//   1 a crate taken on the belly hook, lifted 25 m, carried at 30 m/s: its line's lean, its pull read, its picture; let go, it lies there;
//   2 the hoist: its door opens, the rescuer goes down to the ground from a hover, comes up, is aboard;
//   3 an engine's fire: said by its lamps; its line cut, the bottle, the other engine holds the hover; the engine started again, its fifteen seconds.
// Shots in remote-results/heli-work/. Duration: ~2 min on this Mac. Done when: each step's state read in the page, no page error.
const OUT = "remote-results/heli-work";
interface Heli {
  agl: number;
  ahead: number;
  climb: number;
  lost: string | null;
  engines: [boolean, boolean];
  line: { kind: string; length: number; pull: number; lean: number; down: boolean } | null;
  lying: { kind: string }[];
}

describe.skipIf(!E2E)("the H145 at work", () => {
  let app: App;
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1600, height: 900, hash: "scene=game:interstellar", tiles: true });
    app.steps(["la caisse sous l'élingue", "le treuil et le sauveteur", "le feu, l'autre moteur, le démarrage"]);
    await app.waitFor("__bh.camera.piloting", 60_000);
    await app.js(`(Object.assign(__bh.settings, { traffic: false, wind: 0, damage: false }), 1)`);
    expect(await app.js<string | null>("__bh.heli.fly()")).toBeNull();
    await app.waitFor("__bh.renderer.ship.meshes.h145 && __bh.heli.state()?.onGround", 60_000);
    await app.js(`(__bh.setDate(Date.parse("2026-06-21T14:30:00Z")), 1)`);
    await app.settled(120_000);
  }, 400_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });
  const now = () => app.js<Heli>("__bh.heli.state()");
  const say = (js: string) => app.js<string>(js);
  const shot = async (name: string, mount: string, yaw = 0, pitch = 6, dist = 26) => {
    await app.js(`(__bh.settings.shipMount = ${JSON.stringify(mount)}, __bh.refresh(), 1)`);
    await Bun.sleep(1200);
    if (mount === "around") await app.js(`(Object.assign(__bh.camera.outside, { yaw: ${yaw}, pitch: ${pitch}, dist: ${dist} }), 1)`);
    await Bun.sleep(700);
    await app.shot(`${OUT}/${name}.png`);
  };
  const hover = async (m: number) => {
    await app.js(`(__bh.heli.ap({ crht: ${m} }), 1)`);
    await app.waitFor(`Math.abs(__bh.heli.state().radar - ${m}) < 1 && Math.abs(__bh.heli.state().climb) < 0.4`, 40_000);
  };

  test("a crate under it", async () => {
    await app.step("la caisse sous l'élingue");
    await say("__bh.heli.takeoff()");
    await app.waitFor("__bh.heli.state().radar > 8 && !__bh.heli.state().go", 40_000);
    await hover(11);
    expect(await say(`__bh.heli.hook("crate")`)).toMatch(/600/);
    await shot("crochet", "around", 60, 4, 24);
    await hover(25);
    const s = await now();
    expect(s.line!.down).toBe(false);
    expect(s.line!.pull).toBeGreaterThan(5500);
    await shot("caisse", "around", 125, 3, 30);
    await app.js(`(__bh.heli.ap({ ias: 30, crht: 40 }), 1)`);
    await app.waitFor("__bh.heli.state().ahead > 27", 40_000);
    const f = await now();
    await shot("transport", "around", 100, 5, 34);
    expect(f.lost).toBeNull();
    expect(f.line!.lean).toBeWithin(0.5, 40);
    await app.js(`(__bh.heli.ap({ ias: 0 }), 1)`);
    await app.waitFor("Math.abs(__bh.heli.state().ahead) < 2", 40_000);
    await hover(12.5);
    await say("__bh.heli.drop()");
    await app.waitFor("__bh.heli.state().lying.length === 1", 20_000);
    await shot("posee", "around", 60, 12, 30);
    expect((await now()).line).toBeNull();
  }, 240_000);

  test("the hoist, the rescuer", async () => {
    await app.step("le treuil et le sauveteur");
    await hover(18);
    expect(await say(`__bh.heli.hoist("out")`)).toMatch(/\S/);
    await app.waitFor("__bh.heli.state().line?.length > 7", 20_000);
    await shot("treuil", "around", -70, 2, 20);
    await app.waitFor("__bh.heli.state().line?.down", 30_000);
    await shot("sauveteur-au-sol", "around", -60, -4, 30);
    await say(`__bh.heli.hoist("in")`);
    await app.waitFor("__bh.heli.state().line === null", 40_000);
    expect((await now()).lost).toBeNull();
  }, 160_000);

  test("a fire, the other engine, its start", async () => {
    await app.step("le feu, l'autre moteur, le démarrage");
    await say(`__bh.heli.fail("fire1")`);
    await app.waitFor(`__bh.heli.systems().lamps.includes("fire1")`, 5000);
    await shot("feu", "cockpit");
    await say("__bh.heli.fire(1)");
    await say("__bh.heli.fire(1, true)");
    await Bun.sleep(4000);
    let s = await now();
    expect(s.engines).toEqual([false, true]);
    expect(s.lost).toBeNull();
    expect(Math.abs(s.climb)).toBeLessThan(2);
    expect(await app.js<boolean>(`__bh.heli.systems().fire[0]`)).toBe(false);
    await say("__bh.heli.fire(1)");
    await say("__bh.heli.engine(1, true)");
    const t0 = Date.now();
    await app.waitFor("__bh.heli.state().engines[0]", 40_000);
    console.log(`  engine 1 started in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    s = await now();
    expect(s.engines).toEqual([true, true]);
    expect(app.cdp.errors).toEqual([]);
  }, 160_000);
});
