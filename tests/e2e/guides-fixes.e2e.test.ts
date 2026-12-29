import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { HELD } from "./lib/held";

// contract — What the flying guides found wrong (docs/PROBLEMES-A-REGLER.md, 29 Dec 2026), seen in the game once put right:
//   1 the drone: its own wheel by Tab held (nothing of a spacecraft's), then on a touch screen its ARM, mode and SET DOWN AGAIN keys, a photo
//     drone lifted by the finger's lever and held once let go; the name of a profile a one-line field;
//   2 the A320 in flight at the gate's end of a take-off: PRESS and HYD opened by their own buttons' calls, AP, A/THR lit in the top bar;
//   3 the H145: its autopilot engaged, AP1 and A.TRIM dark; off, both say OFF.
// Shots in remote-results/guides-fixes/. Duration: ~3 min.
const OUT = "remote-results/guides-fixes";
const tab = { code: "Tab", key: "Tab", windowsVirtualKeyCode: 9 };
const LABELS = `[...document.querySelectorAll("[data-testid=wheel] .rw-label")].map((e) => e.textContent.trim())`;

describe.skipIf(!E2E)("the guides' defects, put right", () => {
  let app: App;
  const shot = (name: string) => app.shot(`${OUT}/${name}.png`);
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1600, height: 1000, hash: "scene=game:artemis", tiles: true });
    app.steps(["la roue du drone", "le drone au doigt", "le nom d'un profil", "l'A320", "le H145"]);
    await app.waitFor("__bh.camera.piloting", 60_000);
    await app.js(`(Object.assign(__bh.settings, { weather: "fair", wind: 0, traffic: false }), 1)`);
  }, 400_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("the drone: its own wheel, Tab held", async () => {
    await app.step("la roue du drone");
    await app.js(`(__bh.game.parkAt("earth", 48.9694, 2.4414, 70), 1)`);
    await app.waitFor(`(__bh.drone.fly() ?? "") === "" && __bh.fleet.active === "drone"`, 60_000);
    await Bun.sleep(3000);
    const [w, h] = await app.js<[number, number]>("[innerWidth, innerHeight]");
    await app.cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: w / 2, y: h / 2 });
    await app.cdp.send("Input.dispatchKeyEvent", { type: "rawKeyDown", ...tab });
    await app.waitFor(`document.querySelectorAll("[data-testid=wheel] .rw-sector").length > 0`, 10_000);
    const L = await app.js<string[]>(LABELS);
    await shot("1-roue-drone");
    await app.cdp.send("Input.dispatchKeyEvent", { type: "keyUp", ...tab });
    console.log(`  the wheel: ${L.join(" | ")}`);
    expect(L.some((x) => x.startsWith("Arm"))).toBe(true);
    expect(L.filter((x) => /orbit|dock|SAS|prograde/i.test(x))).toEqual([]);
    await app.waitFor(`!document.querySelector("[data-testid=wheel]")`, 10_000);
    await app.stepDone(`${L.length} secteurs`);
  }, 150_000);

  test("on a touch screen: armed by its key, lifted by the lever, held once let go", async () => {
    await app.step("le drone au doigt");
    await app.js(`(__bh.settings.dronePreset = "photo-720", __bh.drone.relaunch(), 1)`);
    await app.cdp.send("Emulation.setDeviceMetricsOverride", { width: 1180, height: 820, deviceScaleFactor: 1, mobile: true });
    await app.cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
    await app.waitFor(`document.querySelector("[data-testid=tf-arm]")?.offsetParent != null`, 10_000);
    await app.waitFor(`__bh.drone.state().armingDisabled.length === 0`, 15_000);
    await shot("2-drone-doigt");
    const box = (sel: string) =>
      app.js<{ x: number; y: number; h: number }>(
        `(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, h: r.height }; })()`,
      );
    const arm = await box("[data-testid=tf-arm]");
    await app.touch([[{ x: arm.x, y: arm.y }]]);
    await app.waitFor(`__bh.drone.state().armed`, 5000);
    const thr = await box(".tf-thr");
    const touch = (type: string, y?: number) =>
      app.cdp.send("Input.dispatchTouchEvent", { type, touchPoints: y === undefined ? [] : [{ x: thr.x, y }] });
    await touch("touchStart", thr.y);
    await touch("touchMove", thr.y - 0.4 * thr.h);
    await app.waitFor(`__bh.drone.state().agl > 5`, 20_000);
    await shot("3-drone-monte");
    await touch("touchEnd");
    await Bun.sleep(4000);
    const S = await app.js<{ climbMs: number; onGround: boolean }>(`__bh.drone.state()`);
    expect([Math.abs(S.climbMs) < 0.4, S.onGround]).toEqual([true, false]);
    // (its figures beside the stick and the lever, never under them — a tablet, a phone lying down, held upright)
    for (const [width, height] of [
      [1180, 820],
      [844, 390],
      [390, 844],
    ] as const) {
      await app.cdp.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: true });
      await app.waitFor(`innerWidth === ${width} && document.querySelector(".tf-thr").offsetParent != null`, 5000);
      await Bun.sleep(700);
      await shot(`3b-drone-${width}`);
      const under = await app.js<string[]>(`(() => {
        const R = (s) => [...document.querySelectorAll(s)].filter((e) => e.offsetParent && getComputedStyle(e).visibility !== "hidden").map((e) => [e.className, e.getBoundingClientRect()]);
        const out = [];
        for (const [a, p] of R(".dosd-tl, .dosd-tr, .dosd-bl, .dosd-br, .dosd-home, .dosd-map"))
          for (const [b, q] of R(".tf-stick, .tf-thr, .tf-roll, .tf-key, .credits-fold"))
            if (p.width && q.width && p.left < q.right && q.left < p.right && p.top < q.bottom && q.top < p.bottom) out.push(a + " × " + b);
        return out; })()`);
      expect([width, under]).toEqual([width, []]);
      // (the data's credits: never on a control; upright, under their « © », one tap away)
      const credits = () =>
        app.js<{ shown: number; over: number }>(`(() => {
          const R = (s) => [...document.querySelectorAll(s)].filter((e) => e.offsetParent || getComputedStyle(e).position === "fixed").map((e) => e.getBoundingClientRect()).filter((r) => r.width);
          const c = R(".hud-rail-br .scenery-credit"), k = R(".tf-stick, .tf-thr, .tf-roll, .tf-key");
          return { shown: c.length, over: c.filter((p) => k.some((q) => p.left < q.right && q.left < p.right && p.top < q.bottom && q.top < p.bottom)).length }; })()`);
      const shut = await credits();
      expect([width, shut.over]).toEqual([width, 0]);
      if (width < 1000) {
        expect(shut.shown).toBe(0);
        await app.click("[data-testid=credits-fold]");
        await Bun.sleep(300);
        const open = await credits();
        await shot(`3c-drone-credits-${width}`);
        expect(open.shown).toBeGreaterThan(0);
        expect(open.over).toBe(0);
        await app.click("[data-testid=credits-fold]");
      } else expect(shut.shown).toBeGreaterThan(0);
    }
    await app.js(`(__bh.drone.relaunch(), 1)`);
    await app.cdp.send("Emulation.setTouchEmulationEnabled", { enabled: false });
    await app.cdp.send("Emulation.setDeviceMetricsOverride", { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
    await app.stepDone("armé, monté, tenu");
  }, 120_000);

  test("a profile's name: a field of one line", async () => {
    await app.step("le nom d'un profil");
    await app.js(`(__bh.menu.settings("controls"), 1)`);
    await app.waitFor(`!!document.querySelector("[data-testid=settings-drone-profiles]")`, 10_000);
    await app.click("[data-testid=settings-drone-profiles]");
    await app.waitFor(`!!document.querySelector("[data-testid=drone-profiles-name]")`, 5000);
    const h = await app.js<number>(`document.querySelector("[data-testid=drone-profiles-name]").getBoundingClientRect().height`);
    await shot("4-profils");
    expect(h).toBeWithin(20, 60);
    // (every screen closed: time stops under them, and a craft is taken with time running)
    for (let k = 0; k < 5 && (await app.js<boolean>(`(() => { const m = __bh.menu.state(); return !!(m.settings || m.pause); })()`)); k++) {
      await app.press("Escape");
      await Bun.sleep(300);
    }
    expect(await app.js<unknown[]>(`(() => { const m = __bh.menu.state(); return [m.settings, m.pause]; })()`)).toEqual([null, null]);
    await app.stepDone(`${h.toFixed(0)} px`);
  }, 60_000);

  test("the A320: PRESS and HYD on the lower screen, AP and A/THR lit in the top bar", async () => {
    await app.step("l'A320");
    await app.js(`(Object.assign(__bh.settings, { vessel: "a320", a320Start: "ready" }), __bh.refresh(), 1)`);
    await app.waitFor(`__bh.fleet.active === "a320"`, 60_000);
    await app.js(`(__bh.game.lineUp("Paris – Le Bourget"), __bh.settings.shipMount = "cockpit", __bh.refresh(), 1)`);
    await app.waitFor("!!__bh.camera.a320Ecam && !!__bh.camera.a320Fmgc", 60_000);
    await app.waitFor("!!__bh.renderer.ship.deckMats", 60_000);
    await app.settled(60_000);
    await app.js(`(__bh.camera.setLook(0, -28), __bh.camera.setFov(50), 1)`);
    for (const page of ["cabPressPage", "hydraulicPage"]) {
      await app.js(`(__bh.camera.a320Ecam.sd.man(__bh.camera.a320Props, ${JSON.stringify(page)}), 1)`);
      await Bun.sleep(1500);
      expect(await app.js<string>(`__bh.camera.a320Ecam.sd.page`)).toBe(page);
      await shot(`5-ecam-${page}`);
    }
    // (in the air: on the ground its autopilot does not engage; its autothrust with it)
    await app.js(`(() => { __bh.game.flyAt(48.97, 2.44, 3000, 250, 160); ${HELD} return 1; })()`);
    console.log(`  ${await app.js<string>(`JSON.stringify([__bh.camera.a320Fmgc.ap1, __bh.camera.a320Fmgc.athr])`)}`);
    await app.waitFor(
      `["ap", "athr"].every((k) => document.querySelector("[data-testid=tb-chip-" + k + "]")?.classList.contains("on"))`,
      3000,
    );
    await shot("6-a320-barre");
    await app.stepDone("PRESS, HYD, voyants");
  }, 300_000);

  test("the H145: AP1 and A.TRIM dark once engaged, OFF when off", async () => {
    await app.step("le H145");
    await app.js(`(Object.assign(__bh.settings, { vessel: "h145", shipMount: "cockpit" }), __bh.refresh(), 1)`);
    await app.waitFor(`__bh.fleet.active === "h145" && !!__bh.renderer.ship.deckOf("h145")`, 90_000);
    await app.js(`(__bh.heli.air({ lat: 48.97, lon: 2.44, h: 900, hdg: 70, speed: 30 }), __bh.heli.ap({ alt: 900 }), 1)`);
    await app.settled(60_000);
    const look = `(() => {
      const m = __bh.renderer.ship.deckOf("h145"), k = m.objects.indexOf("hdg"), p = [0, 0, 0];
      let n = 0;
      for (let t = 0; t < m.triObj.length; t++) if (m.triObj[t] === k) for (let c = 0; c < 3; c++) { const v = 10 * m.idx[3 * t + c]; for (let a = 0; a < 3; a++) p[a] += m.verts[v + a]; n++; }
      const d = [p[0] / n + 0.385, p[1] / n - 1.5, p[2] / n - 2.02], D = 180 / Math.PI;
      __bh.camera.setLook(Math.atan2(-d[0], d[2]) * D, Math.atan2(d[1], Math.hypot(d[0], d[2])) * D + 4);
      __bh.camera.setFov(30);
      return m.objects[k] ?? null; })()`;
    expect(await app.js<string | null>(look)).not.toBeNull();
    await Bun.sleep(1500);
    await shot("7-h145-engage");
    await app.js(`(__bh.heli.mode("off"), 1)`);
    await Bun.sleep(700);
    await shot("8-h145-off");
    expect(app.cdp.errors).toEqual([]);
    await app.stepDone("à regarder à l'image");
  }, 240_000);
});
