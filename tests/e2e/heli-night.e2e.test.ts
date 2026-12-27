import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { readPng } from "./lib/png";

// journey — Craft's own beams on the world by night (docs/PLAN-NAVETTE-HELICOPTERES.md, H5; src/craft-beams.ts): the H145 in a hover over a
// valley of the Alps, its searchlight off then on — the ground where it looks many times brighter, the rest as it was —, on the rescuer who
// hangs, from its seat where the pilot looks; the A320's landing lights on its runway. By day: neither pass nor program.
// Shots in remote-results/heli-night/. Duration: ~2 min on this Mac. Done when: each figure read in the page, no page error.
const OUT = "remote-results/heli-night";

describe.skipIf(!E2E)("beams on the world by night", () => {
  let app: App;
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1600, height: 900, hash: "scene=game:interstellar", tiles: true });
    app.steps(["de jour, rien", "le projecteur, la nuit", "les phares de l'A320"]);
    await app.waitFor("__bh.camera.piloting", 60_000);
    await app.js(`(Object.assign(__bh.settings, { traffic: false, wind: 0, damage: false, hints: false }), 1)`);
    expect(await app.js<string | null>("__bh.heli.fly()")).toBeNull();
    await app.waitFor("__bh.renderer.ship.meshes.h145", 60_000);
  }, 400_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });
  /** the image's mean brightness [0–255] in a box of it (shares) */
  const mean = async (name: string, [x0, y0, x1, y1]: [number, number, number, number]) => {
    const P = readPng(new Uint8Array(await Bun.file(`${OUT}/${name}.png`).arrayBuffer()));
    let sum = 0,
      n = 0;
    for (let y = Math.round(y0 * P.height); y < y1 * P.height; y += 2)
      for (let x = Math.round(x0 * P.width); x < x1 * P.width; x += 2, n++) sum += P.data[(y * P.width + x) * P.channels + 1]!;
    return sum / n;
  };
  const view = async (mount: string, yaw = 0, pitch = 0, dist = 40) => {
    await app.js(`(__bh.settings.shipMount = ${JSON.stringify(mount)}, __bh.refresh(), 1)`);
    await Bun.sleep(1200);
    if (mount === "around") await app.js(`(Object.assign(__bh.camera.outside, { yaw: ${yaw}, pitch: ${pitch}, dist: ${dist} }), 1)`);
    else await app.js(`(__bh.camera.setLook(${yaw}, ${pitch}), 1)`);
    await Bun.sleep(1500);
  };
  const place = async (utc: string) => {
    await app.js(`(__bh.game.setDate("${utc}"), 1)`);
    // (over the Chamonix valley's floor, by Les Houches)
    expect(await app.js(`__bh.heli.air({ lat: 45.9, lon: 6.812, h: 1190, hdg: 50, speed: 0 })`)).toBeNull();
    await app.settled(120_000);
    await app.dataSettled("the valley", { maxMs: 60_000 }).catch((e) => console.log(`  ${String(e).slice(0, 120)}`));
    await app.js(`(__bh.heli.air({ lat: 45.9, lon: 6.812, h: 1190, hdg: 50, speed: 0 }), __bh.heli.ap({ crht: 70 }), 1)`);
    await app.waitFor("Math.abs(__bh.heli.state().radar - 70) < 3 && Math.abs(__bh.heli.state().climb) < 0.5", 50_000);
  };

  test("by day: none", async () => {
    await app.step("de jour, rien");
    await place("2026-06-21T12:00:00Z");
    await app.js(`(__bh.heli.search(true), 1)`);
    await Bun.sleep(1500);
    expect(await app.js<number>("__bh.renderer.craftNight")).toBe(0);
    expect(await app.js<boolean>("!!__bh.renderer.craftBeams")).toBe(false);
    await app.js(`(__bh.heli.search(false), 1)`);
  }, 240_000);

  test("the searchlight", async () => {
    await app.step("le projecteur, la nuit");
    await place("2026-06-21T22:30:00Z");
    await view("around", 22, 16, 45);
    await app.shot(`${OUT}/eteint.png`);
    await app.js(`(__bh.heli.search(true), 1)`);
    await app.waitFor("__bh.renderer.craftBeams?.ready", 20_000);
    await Bun.sleep(2500);
    await app.shot(`${OUT}/allume.png`);
    await view("cockpit", 8, -14);
    await app.shot(`${OUT}/siege.png`);
    await app.js("(__bh.renderer.beamsOff = true, 1)");
    await Bun.sleep(1200);
    await app.shot(`${OUT}/siege-sans.png`);
    await app.js("(__bh.renderer.beamsOff = false, 1)");
    const [on, off] = [await mean("siege", [0.44, 0.42, 0.56, 0.58]), await mean("siege-sans", [0.44, 0.42, 0.56, 0.58])];
    console.log(`  from the seat, where it looks: ${on.toFixed(1)}, without ${off.toFixed(1)} (of 255)`);
    await app.js(`(__bh.heli.ap({ crht: 25 }), 1)`);
    await app.waitFor("Math.abs(__bh.heli.state().radar - 25) < 2 && Math.abs(__bh.heli.state().climb) < 0.5", 50_000);
    await app.js(`(__bh.heli.hoist("out"), 1)`);
    await app.waitFor("__bh.heli.state().line?.length > 14", 30_000);
    await view("around", -60, 6, 52);
    await app.shot(`${OUT}/sauveteur.png`);
    expect(on).toBeGreaterThan(3 * off + 10);
  }, 300_000);

  test("the A320's landing lights", async () => {
    await app.step("les phares de l'A320");
    await app.js(`(__bh.settings.vessel = "a320", 1)`);
    await app.waitFor(`__bh.fleet.active === "a320"`, 30_000);
    await app.js(`(__bh.game.setDate("2026-06-22T08:30:00Z"), __bh.game.lineUp("Edwards", 600), __bh.settings.landingLights = true, 1)`);
    await app.settled(120_000);
    await app.dataSettled("Edwards", { maxMs: 40_000 }).catch((e) => console.log(`  ${String(e).slice(0, 120)}`));
    await view("cockpit", 0, -4);
    await Bun.sleep(4000);
    console.log(
      `  the A320: ${await app.js<string>(`JSON.stringify({ night: __bh.renderer.craftNight, on: __bh.settings.landingLights, beams: __bh.renderer.ship.beams, ext: __bh.renderer.a320Pose.props["controls/lighting/landing-light-pos-l"] })`)}`,
    );
    await app.shot(`${OUT}/a320.png`);
    await view("around", 150, 8, 60);
    await app.shot(`${OUT}/a320-dehors.png`);
    expect(await app.js<number>("__bh.renderer.ship.beams.length")).toBeGreaterThan(0);
    expect(app.cdp.errors).toEqual([]);
  }, 240_000);
});
