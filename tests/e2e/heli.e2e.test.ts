import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// journey — The H145 in the game (docs/PLAN-NAVETTE-HELICOPTERES.md, H1–H2): taken at Kennedy, seen from outside and from its seat, then
// flown by the keys a player presses:
//   1 taken: its mesh, its maps, on its skids, its rotor turning (its blur drawn);
//   2 the outside views, the seat's, its rotor stopped: a picture each;
//   3 the lever's key up: it lifts off, the key let go it holds its height and its place (within a metre) for ten seconds;
//   4 the stick's key ahead: over 30 m/s, the height kept within 6 m; the bank's key: it turns;
//   5 the stick back, let go: a hover again; the lever's key down: on its skids, gently;
//   6 its autopilot (H3): the take-off key, up to a hover by itself; a flight to a place 1.5 km off, over the relief, landed there under
//     1.5 m/s within 4 m; the autopilot's key in flight, its heading, speed and height held; ⌫ lets all go.
// Shots in remote-results/heli/. Duration: ~5 min on this Mac. Done when: each step's state read in the page, no page error.
const OUT = "remote-results/heli";
// (the player's keys by their place: W S the stick ahead and back, E its right, the arrows the lever)
const [AHEAD, BACK, RIGHT, LEVER_UP, LEVER_DOWN] = ["KeyW", "KeyS", "KeyE", "ArrowUp", "ArrowDown"];

interface Heli {
  agl: number;
  heading: number;
  pitch: number;
  bank: number;
  ahead: number;
  right: number;
  climb: number;
  nr: number;
  torque: [number, number];
  onGround: boolean;
  lost: string | null;
  touch: number;
  holds: { place: boolean; height: boolean };
  mode: string;
  lat: number;
  lon: number;
  radar: number;
  air: number;
  ap: { hdg: number | null; ias: number | null; alt: number | null } | null;
  go: { name: string; phase: string; dist: number } | null;
}

describe.skipIf(!E2E)("the H145", () => {
  let app: App;
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1600, height: 900, hash: "scene=game:interstellar", tiles: true });
    app.steps([
      "pris au sol",
      "les vues",
      "décollage, stationnaire",
      "en avant, en virage",
      "retour au sol",
      "il vole seul",
      "tenu, puis rendu",
    ]);
    await app.waitFor("__bh.camera.piloting", 60_000);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });
  const now = () => app.js<Heli>("__bh.camera.heliNow()");
  /** its runway, as it was set on it: its heading */
  let runway = { heading: 0 };
  const shot = async (name: string, mount: string, js = "") => {
    await app.js(`(__bh.settings.shipMount = ${JSON.stringify(mount)}, __bh.refresh(), ${js || 1}, 1)`);
    // (the view's glide from the one before)
    await Bun.sleep(1800);
    await app.shot(`${OUT}/${name}.png`);
  };
  // (the arrows are read by their name, the letters by their place)
  const key = (type: "keydown" | "keyup", code: string) =>
    app.js(
      `(dispatchEvent(new KeyboardEvent("${type}", { code: "${code}", key: "${code.startsWith("Arrow") ? code : ""}", bubbles: true })), 1)`,
    );
  /** a key held for `s` seconds */
  const hold = async (code: string, s: number) => {
    await key("keydown", code);
    await Bun.sleep(s * 1000);
    await key("keyup", code);
  };

  test("taken on the ground, its rotor turning", async () => {
    await app.step("pris au sol");
    await app.js(`(Object.assign(__bh.settings, { vessel: "h145", weather: "fair", wind: 0 }), 1)`);
    await app.waitFor("!!__bh.camera.flownHeli() && !!__bh.renderer.ship.meshes.h145", 60_000);
    await app.waitFor("(__bh.camera.heliNow()?.onGround ?? false)", 30_000);
    const s = await now();
    expect(s.lost).toBeNull();
    expect(Math.abs(s.agl)).toBeLessThan(0.3);
    expect(s.nr).toBeGreaterThan(0.95);
    runway = { heading: s.heading };
    await app.stepDone(`rotor à ${(100 * s.nr).toFixed(0)} %`);
  }, 240_000);

  test("seen from outside, from its seat", async () => {
    await app.step("les vues");
    for (const [name, mount] of [
      ["quarter", "quarter"],
      ["chase", "chase"],
      ["wing", "wing"],
      ["rear", "rear"],
      ["cockpit", "cockpit"],
      ["cabin", "cabin"],
    ] as const)
      await shot(name, mount);
    await shot("around", "around", "Object.assign(__bh.camera.outside, { yaw: 140, pitch: 12, dist: 15 })");
    await app.stepDone("7 images");
  }, 240_000);

  test("lifts off on the lever's key, holds its place and its height let go", async () => {
    await app.step("décollage, stationnaire");
    await hold(LEVER_UP, 5);
    await app.waitFor("__bh.camera.heliNow().holds.height && __bh.camera.heliNow().holds.place", 40_000);
    const a = await now();
    expect(a.onGround).toBe(false);
    expect(a.agl).toBeGreaterThan(4);
    // (settled on its place)
    await Bun.sleep(4000);
    const p0 = await app.js<number[]>("[...__bh.camera.heliRun.flight.state.p]");
    let worst = 0;
    for (let k = 0; k < 10; k++) {
      await Bun.sleep(1000);
      const p = await app.js<number[]>("[...__bh.camera.heliRun.flight.state.p]");
      worst = Math.max(worst, Math.hypot(p[0]! - p0[0]!, p[1]! - p0[1]!, p[2]! - p0[2]!));
    }
    expect(worst).toBeLessThan(0.6);
    await app.shot(`${OUT}/hover.png`);
    await app.stepDone(`${a.agl.toFixed(0)} m, tenu à ${worst.toFixed(2)} m`);
  }, 240_000);

  test("flies ahead, turns, comes back to a hover, sets down", async () => {
    await app.step("en avant, en virage");
    const from = await app.js<{ lat: number; lon: number; h: number }>("(({ lat, lon, h }) => ({ lat, lon, h }))(__bh.camera.heliNow())");
    // (over the trees first, as a pilot would: the hover is a few metres over the runway)
    await hold(LEVER_UP, 5);
    await app.waitFor("__bh.camera.heliNow().holds.height", 20_000);
    const h0 = (await now()).agl;
    expect(h0).toBeGreaterThan(25);
    await hold(AHEAD, 12);
    const a = await now();
    expect(a.ahead).toBeGreaterThan(30);
    expect(Math.abs(a.agl - h0)).toBeLessThan(8);
    await app.js(`(Object.assign(__bh.camera.outside, { yaw: 120, pitch: 6, dist: 17 }), 1)`);
    await app.shot(`${OUT}/cruise.png`);
    // (heard: its rotor's voice awake, the rocket's not)
    const heard = await app.js<{ beatHz: number; turbine: number }>("__bh.camera.heliSound()");
    expect(heard.beatHz).toBeGreaterThan(30);
    expect(heard.turbine).toBeGreaterThan(0.4);
    // (the title's picture of it: no interface)
    await app.js(`(document.body.classList.add("hide-ui"), Object.assign(__bh.camera.outside, { yaw: 142, pitch: 4, dist: 14 }), 1)`);
    await Bun.sleep(600);
    await app.shot(`${OUT}/title.png`);
    await app.js(`(document.body.classList.remove("hide-ui"), 1)`);
    await hold(RIGHT, 5);
    const b = await now();
    expect(Math.abs(((b.heading - a.heading + 540) % 360) - 180)).toBeGreaterThan(20);
    await app.shot(`${OUT}/turn.png`);
    await app.stepDone(`${(a.ahead * 3.6).toFixed(0)} km/h, ${Math.abs(b.heading - a.heading).toFixed(0)}° de virage`);
    await app.step("retour au sol");
    await hold(BACK, 14);
    await app.waitFor("__bh.camera.heliNow().holds.place", 40_000);
    // (its turn ended over the woods, whose trees break a rotor since H6: back over the runway, where it comes down)
    await app.js(`(__bh.heli.air({ lat: ${from.lat}, lon: ${from.lon}, h: ${from.h + 6}, hdg: 200, speed: 0 }), 1)`);
    await app.waitFor("__bh.camera.heliNow().holds.place", 20_000);
    await key("keydown", LEVER_DOWN);
    try {
      await app.waitFor("__bh.camera.heliNow().onGround", 60_000);
      await Bun.sleep(2500);
    } catch (e) {
      throw new Error(`${e}\n${JSON.stringify(await app.js("(({ sys, ...n }) => n)(__bh.camera.heliNow())")).slice(0, 1200)}`);
    } finally {
      // (never left held for the next step)
      await key("keyup", LEVER_DOWN);
    }
    const c = await now();
    expect(c.lost).toBeNull();
    expect(c.touch).toBeLessThan(1.5);
    await app.js(`(__bh.settings.shipMount = "chase", __bh.refresh(), 1)`);
    await Bun.sleep(1800);
    await app.shot(`${OUT}/landed.png`);
    await app.stepDone(`posé à ${c.touch.toFixed(1)} m/s`);
    expect(app.cdp.errors).toEqual([]);
  }, 240_000);

  test("flies itself: up, to a place, down on it", async () => {
    await app.step("il vole seul");
    await hold("KeyU", 0.1);
    await app.waitFor("__bh.camera.heliNow().go === null && __bh.camera.heliNow().holds.place", 45_000);
    const up = await now();
    expect(up.agl).toBeGreaterThan(9);
    expect(up.agl).toBeLessThan(15);
    // (along its runway, 1.4 km on: the ground there is clear, no tree to be shy of)
    const way = (runway.heading * Math.PI) / 180;
    const to = {
      lat: up.lat + (1400 * Math.cos(way)) / 111_000,
      lon: up.lon + (1400 * Math.sin(way)) / (111_000 * Math.cos((up.lat * Math.PI) / 180)),
      ...{ name: "Pad", land: true },
    };
    const said = await app.js<string>(`__bh.heli.go(${JSON.stringify(to)})`);
    expect(said).toContain("Pad");
    await app.waitFor("__bh.camera.heliNow().ahead > 30", 45_000);
    await app.shot(`${OUT}/itself.png`);
    await app.waitFor("__bh.camera.heliNow().go?.dist < 400", 60_000);
    await app.waitFor("__bh.camera.heliNow().go === null || __bh.camera.heliNow().go.phase === 'down'", 60_000);
    await app.waitFor("__bh.camera.heliNow().go === null", 45_000);
    const c = await now();
    expect([c.onGround, c.lost]).toEqual([true, null]);
    expect(c.touch).toBeLessThan(1.5);
    const off = Math.hypot(c.lat - to.lat, (c.lon - to.lon) * Math.cos((c.lat * Math.PI) / 180)) * 111_000;
    expect(off).toBeLessThan(4);
    await app.shot(`${OUT}/itself-down.png`);
    await app.stepDone(`1,5 km, posé à ${off.toFixed(1)} m du point`);
  }, 300_000);

  test("holds what it has at the autopilot's key, lets all go at ⌫", async () => {
    await app.step("tenu, puis rendu");
    const s = await now();
    await app.js(`(__bh.heli.air({ lat: ${s.lat}, lon: ${s.lon}, h: 400, hdg: 90, speed: 45 }), 1)`);
    await Bun.sleep(1500);
    await app.js(`(dispatchEvent(new KeyboardEvent("keydown", { code: "Quote", key: "'", bubbles: true })), 1)`);
    await app.waitFor("!!__bh.camera.heliNow().ap", 10_000);
    const a = await app.js<{ alt: number; hdg: number }>("({ alt: __bh.camera.heliNow().ap.alt, hdg: __bh.camera.heliNow().ap.hdg })");
    const h0 = await app.js<number>("__bh.camera.heliNow().h");
    // (held ten seconds, read each second)
    for (let k = 0; k < 10; k++) await Bun.sleep(1000);
    const b = await now();
    expect(Math.abs(((b.heading - a.hdg + 540) % 360) - 180)).toBeLessThan(2);
    expect(Math.abs((await app.js<number>("__bh.camera.heliNow().h")) - h0)).toBeLessThan(6);
    expect(b.air).toBeGreaterThan(40);
    await app.shot(`${OUT}/autopilot.png`);
    await app.js(`(dispatchEvent(new KeyboardEvent("keydown", { code: "Backspace", key: "Backspace", bubbles: true })), 1)`);
    await app.waitFor("__bh.camera.heliNow().ap === null && __bh.camera.heliNow().mode === 'att'", 10_000);
    await app.stepDone(`cap ${a.hdg.toFixed(0)}° tenu, ⌫ rend tout`);
    expect(app.cdp.errors).toEqual([]);
  }, 120_000);
});
