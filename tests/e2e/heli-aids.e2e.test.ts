import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// journey — What makes the helicopters easy (docs/PLAN-NAVETTE-HELICOPTERES.md, H9; the laws and the orders: tests/heli-aids.test.ts): what only the
// page shows. Its own head-up display — no planet for a target, no orbit, no orbital autopilot on its screen —, on the ground, in a hover, on its
// way; its own wheel under Tab, an item of it flown; round a place; both engines cut in flight, down by itself, whole.
// Shots in remote-results/heli-aids/. Duration: ~2 min on this Mac. Done when: each state read in the page, the wheel's words its own, no page error.
const OUT = "remote-results/heli-aids";

describe.skipIf(!E2E)("the helicopters' aids", () => {
  let app: App;
  let from: { lat: number; lon: number; h: number; heading: number };
  const until = (cond: string, most: number) =>
    app.js<boolean | string>(`(async () => { __bh.freeze(true); const N = () => __bh.heli.state(); let i = 0;
      for (; i < ${most} * 60 && !(${cond}); i++) { __bh.step(1 / 60); if (i % 120 === 119) await new Promise((r) => requestAnimationFrame(r)); }
      __bh.freeze(false); return i < ${most} * 60 ? true : JSON.stringify(N()); })()`);
  const shot = async (name: string) => {
    await Bun.sleep(900);
    await app.shot(`${OUT}/${name}.png`);
  };
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1600, height: 900, hash: "scene=game:interstellar", tiles: true, lang: "fr" });
    app.steps(["au sol", "la roue", "en vol", "autour d'un lieu", "moteurs coupés", "à la tablette"]);
    await app.waitFor("__bh.camera.piloting", 60_000);
    await app.js(
      `(() => { __bh.heli.fly("h145"); Object.assign(__bh.settings, { shipMount: "chase", dynamicResolution: false }); __bh.refresh(); return 1; })()`,
    );
    await app.waitFor(`__bh.heli.state() && !__bh.heli.state().waits && !!__bh.renderer.ship.meshes["h145"]`, 60_000);
    await app.settled(120_000);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("its own display, its own wheel: taken off from it", async () => {
    await app.step("au sol");
    await shot("1-sol");
    from = await app.js(`(({ lat, lon, h, heading }) => ({ lat, lon, h, heading }))(__bh.heli.state())`);
    // (none of a spacecraft's panels: its target among the planets, its orbit, its holds)
    const seen = await app.js<string[]>(
      `[".fl-target", ".fl-orbit", ".fl-navball"].filter((q) => { const e = document.querySelector(q); return e && e.offsetParent !== null; })`,
    );
    expect(seen).toEqual([]);
    await app.step("la roue");
    await app.js(`(dispatchEvent(new KeyboardEvent("keydown", { code: "Tab", key: "Tab", bubbles: true })), 1)`);
    await app.waitFor(`document.querySelectorAll(".rw-label").length > 5`, 5000);
    await shot("2-roue");
    const words = await app.js<string[]>(`[...document.querySelectorAll(".rw-label")].map((e) => e.textContent)`);
    console.log("  ", words.join(" | "));
    expect(words.join()).toMatch(/Voler tout seul/);
    expect(words.join()).not.toMatch(/Maintiens|Amarrage|Propulsion/);
    await app.js(
      `(dispatchEvent(new KeyboardEvent("keydown", { code: "Escape", key: "Escape", bubbles: true })), dispatchEvent(new KeyboardEvent("keyup", { code: "Tab", key: "Tab", bubbles: true })), 1)`,
    );
    expect(await app.js<string>(`__bh.heli.takeoff()`)).toMatch(/stationnaire/i);
    expect(await until(`N().radar > 9 && !N().go`, 40)).toBe(true);
    await shot("3-stationnaire");
    await app.stepDone("décollé");
  }, 120_000);

  test("on its way, held, steadied; round a place, facing it", async () => {
    await app.step("en vol");
    const at = await app.js<{ lat: number; lon: number }>(`(({ lat, lon }) => ({ lat, lon }))(__bh.heli.state())`);
    await app.js(`__bh.heli.go({ lat: ${at.lat + 0.03}, lon: ${at.lon}, name: "La plage", land: true })`);
    expect(await until(`N().ahead > 45`, 60)).toBe(true);
    await shot("4-en-route");
    await app.js(`__bh.heli.ap()`);
    await until(`false`, 3);
    await shot("5-tenu");
    expect(await app.js<string>(`__bh.heli.recover()`)).toMatch(/Stabilisé/);
    expect(await until(`!N().go && Math.hypot(N().ahead, N().right) < 0.6`, 90)).toBe(true);
    await app.step("autour d'un lieu");
    await app.js(`__bh.heli.tour({ r: 250 })`);
    expect(await until(`Math.abs(N().tour.dist - 250) < 12 && N().ahead > 15`, 60)).toBe(true);
    await shot("6-autour");
    expect(await app.js<string | null>(`__bh.heli.state().lost`)).toBeNull();
    await app.stepDone("250 m");
  }, 180_000);

  test("both engines cut: down by itself, whole", async () => {
    await app.step("moteurs coupés");
    await app.js(
      // (over the woods beside the runway it took off from, along it: 900 m on, 350 m to its left, 330 m up)
      `(() => { const A = ${JSON.stringify(from)}, D = Math.PI / 180, c = A.heading * D, e = 900 * Math.sin(c) - 350 * Math.cos(c), n = 900 * Math.cos(c) + 350 * Math.sin(c);
        __bh.heli.tour(null);
        __bh.heli.air({ lat: A.lat + n / 111000, lon: A.lon + e / (111000 * Math.cos(A.lat * D)), h: A.h + 330, hdg: A.heading, speed: 45 }); return 1; })()`,
    );
    await until(`false`, 2);
    await app.js(`(__bh.heli.engine(1, false), __bh.heli.engine(2, false), 1)`);
    await until(`N().fall === "glide" && N().climb < -8`, 10);
    await shot("7-autorotation");
    expect(await until(`N().onGround && Math.hypot(N().ahead, N().right) < 0.3`, 60)).toBe(true);
    const N = await app.js<{ lost: string | null; touch: number }>(`__bh.heli.state()`);
    const slow = await app.js<number>(`(() => { return __bh.camera.heliRun.stands.at.size; })()`);
    expect(slow).toBe(0);
    console.log(`   touch ${N.touch.toFixed(1)} m/s`);
    expect(N.lost).toBeNull();
    expect(N.touch).toBeLessThan(3);
    // (its display back from the last picture before the ground)
    await Bun.sleep(2500);
    await shot("8-pose");
    expect(app.cdp.errors).toEqual([]);
    await app.stepDone(`${N.touch.toFixed(1)} m/s`);
  }, 120_000);

  test("on a tablet: the lever pushed up lifts it, let go it holds; the buttons beside it turn its nose", async () => {
    await app.step("à la tablette");
    await app.js(`(__bh.heli.relaunch(), 1)`);
    await app.cdp.send("Emulation.setDeviceMetricsOverride", { width: 1180, height: 820, deviceScaleFactor: 1, mobile: true });
    await app.cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
    await app.waitFor(`document.querySelector(".tf-thr")?.offsetParent != null`, 10_000);
    const at = await app.js<{ x: number; y: number; h: number }>(
      `(() => { const r = document.querySelector(".tf-thr").getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, h: r.height }; })()`,
    );
    const touch = (type: string, y?: number) =>
      app.cdp.send("Input.dispatchTouchEvent", { type, touchPoints: y === undefined ? [] : [{ x: at.x, y }] });
    await touch("touchStart", at.y);
    await touch("touchMove", at.y - 0.4 * at.h);
    expect(await until(`N().radar > 6`, 20)).toBe(true);
    await shot("9-tablette");
    await touch("touchEnd");
    await until(`false`, 5);
    expect(await app.js<number>(`Math.abs(__bh.heli.state().climb)`)).toBeLessThan(0.4);
    expect(await app.js<string | null>(`__bh.heli.state().lost`)).toBeNull();
    await app.stepDone("levier au doigt");
  }, 60_000);
});
