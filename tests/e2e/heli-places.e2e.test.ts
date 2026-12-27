import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// journey — The H145 sets down anywhere (docs/PLAN-NAVETTE-HELICOPTERES.md, H6), at Kennedy, flown by its own autopilot over the real scenery:
//   1 on the roof of the Vehicle Assembly Building (160 m): asked its place, it lands on it, its height told from the roof;
//   2 onto the Ford steaming off the Cape: its deck's spot reached, ridden for ten seconds without sliding;
//   3 on the sea, its floats armed: they swell, it floats, its hull dry.
// Shots in remote-results/heli-places/. Duration: ~4 min on this Mac. Done when: each floor read in the page (« on »), not lost, no page error.
const OUT = "remote-results/heli-places";
interface Heli {
  lat: number;
  lon: number;
  h: number;
  agl: number;
  ahead: number;
  right: number;
  lost: string | null;
  struck: string | null;
  on: string | null;
  floats: number;
  go: { phase: string; dist: number } | null;
}
const VAB = { lat: 28.58626, lon: -80.65113 };

describe.skipIf(!E2E)("the H145 anywhere", () => {
  let app: App;
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1600, height: 900, hash: "scene=game:interstellar", tiles: true });
    app.steps(["le toit du VAB", "le pont du Ford", "la mer, les flotteurs"]);
    await app.waitFor("__bh.camera.piloting", 60_000);
    await app.js(`(Object.assign(__bh.settings, { traffic: false, wind: 0, damage: false }), 1)`);
    expect(await app.js<string | null>("__bh.heli.fly()")).toBeNull();
    await app.waitFor("__bh.renderer.ship.meshes.h145 && __bh.heli.state()?.onGround", 60_000);
    await app.js(`(__bh.game.setDate("2026-06-21T14:30:00Z"), 1)`);
    await app.js(`(__bh.heli.air({ lat: ${VAB.lat - 0.004}, lon: ${VAB.lon - 0.003}, h: 190, hdg: 30, speed: 0 }), 1)`);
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
    await Bun.sleep(900);
    await app.shot(`${OUT}/${name}.png`);
  };
  /** its flight to a place followed to its end: at most `rounds` waits of 50 s */
  const landed = async (rounds: number) => {
    for (let k = 0; k < rounds; k++) {
      const done = await app.waitFor("!__bh.heli.state().go || !!__bh.heli.state().lost", 50_000).then(
        () => true,
        () => false,
      );
      const s = await now();
      console.log(`   ${s.go?.phase ?? "—"} ${Math.round(s.go?.dist ?? 0)} m, ${s.agl.toFixed(0)} m sol`);
      if (done) return s;
    }
    return now();
  };

  test("on the VAB's roof", async () => {
    await app.step("le toit du VAB");
    console.log("  ", await say(`__bh.heli.go({ lat: ${VAB.lat}, lon: ${VAB.lon}, name: "VAB", land: true })`));
    await app.waitFor("__bh.heli.state().go?.dist < 60 || !!__bh.heli.state().lost", 55_000);
    await shot("toit-approche", "around", 60, 18, 60);
    const s = await landed(3);
    console.log("  ", JSON.stringify(s));
    await shot("toit", "around", 40, 14, 55);
    await shot("toit-poste", "cockpit");
    expect([s.lost, s.on]).toEqual([null, "roof"]);
    expect(s.h).toBeGreaterThan(80);
    expect(Math.abs(s.agl)).toBeLessThan(0.3);
  }, 300_000);

  test("onto the Ford under way", async () => {
    await app.step("le pont du Ford");
    await app.js(`(__bh.camera.carrierSpawn("ford", { lat: 28.62, lon: -80.5, heading: 110, speed: 10, seed: 2 }), 1)`);
    await app.js(`(__bh.heli.air({ lat: 28.612, lon: -80.503, h: 40, hdg: 70, speed: 10 }), 1)`);
    await app.settled(60_000);
    let said = "";
    for (let k = 0; k < 20 && !/Ford/.test(said); k++) {
      said = await say(`__bh.heli.ship("ford")`);
      await Bun.sleep(500);
    }
    expect(said).toContain("Ford");
    await app.waitFor("__bh.heli.state().go?.dist < 90 || !!__bh.heli.state().lost", 55_000);
    await shot("ford-approche", "around", 150, 12, 90);
    const s = await landed(4);
    console.log("  ", JSON.stringify(s));
    await shot("ford", "around", 130, 14, 70);
    expect([s.lost, s.on]).toEqual([null, "deck"]);
    await Bun.sleep(4500);
    const b = await now();
    expect([b.lost, b.on]).toEqual([null, "deck"]);
    expect(Math.hypot(b.ahead, b.right)).toBeLessThan(0.15);
    await shot("ford-poste", "cockpit");
  }, 400_000);

  test("on the sea, its floats out", async () => {
    await app.step("la mer, les flotteurs");
    await app.js(`(__bh.heli.air({ lat: 28.6, lon: -80.48, h: 60, hdg: 200, speed: 0 }), 1)`);
    const s0 = await now();
    await app.js(`(__bh.heli.air({ lat: 28.6, lon: -80.48, h: ${s0.h - s0.agl + 9}, hdg: 200, speed: 0 }), 1)`);
    await say(`__bh.heli.switch("floats", 1)`);
    await shot("souffle", "around", 50, 10, 30);
    await app.js(`(__bh.camera.keys.add("ArrowDown"), 1)`);
    await app.waitFor("!!__bh.heli.state().lost || __bh.heli.state().on === 'water'", 40_000);
    await app.js(`(__bh.camera.keys.clear(), 1)`);
    await app.waitFor("__bh.heli.state().floats === 1", 10_000);
    await Bun.sleep(3000);
    const s = await now();
    await shot("flotteurs", "around", 60, 5, 16);
    expect([s.lost, s.on]).toEqual([null, "water"]);
    expect(app.cdp.errors).toEqual([]);
  }, 200_000);
});
