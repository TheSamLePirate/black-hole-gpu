import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { KEYMAP } from "../../src/input/keymap";
import { App, E2E, stopServer } from "./lib/app";

// The app played as a player would — real keys and clicks, each click proven to land — in a headless
// Chrome on a production server. Run with: bun run e2e

describe.skipIf(!E2E)("smoke: in flight (Artemis, low Earth orbit)", () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({ hash: "scene=game:artemis" });
    await app.waitFor("__bh.camera.piloting", 30_000);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("it starts without an error", async () => {
    expect(await app.js<string>("__bh.game.status().label")).toBe("IN ORBIT");
    expect(app.cdp.errors).toEqual([]);
  });

  test("key hints: shown at a change of phase — a hold's, then flying by hand's", async () => {
    await app.press("Digit1");
    await app.waitFor(
      `!!document.querySelector(".kh.show") && [...document.querySelectorAll(".kh .k-kbd")].some((k) => k.textContent === "⌫")`,
      5000,
    );
    await app.press("Backspace");
    await app.waitFor(
      `!!document.querySelector(".kh.show") && [...document.querySelectorAll(".kh .k-kbd")].some((k) => k.textContent === "M")`,
      5000,
    );
    const first = await app.js<string>(`document.querySelector(".kh .k-kbd").textContent`);
    expect(first).toMatch(/^[ZWY]$/); // (the full throttle's key, as this keyboard labels it: QWERTY Z, AZERTY W, QWERTZ Y)
  });

  test("the radial wheel: Tab held opens it, the pointer picks, Tab released does it; a tap is the next target", async () => {
    const tab = { code: "Tab", key: "Tab", windowsVirtualKeyCode: 9 };
    await app.cdp.send("Input.dispatchKeyEvent", { type: "rawKeyDown", ...tab });
    await app.waitFor(`!!document.querySelector("[data-testid=wheel]")`, 3000);
    // (the spacecraft's wheel — ui/spacewheel.ts —: its second of eleven sectors, Holds ▸, released opens its wheel;
    // there the second of ten, retrograde, clicked)
    const [w, h] = await app.js<[number, number]>("[innerWidth, innerHeight]");
    const at = (i: number, n: number) => {
      const a = (i / n) * 2 * Math.PI;
      return { x: w / 2 + 150 * Math.sin(a), y: h / 2 - 150 * Math.cos(a) };
    };
    await app.cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", ...at(1, 11) });
    await app.cdp.send("Input.dispatchKeyEvent", { type: "keyUp", ...tab });
    await app.waitFor(`document.querySelectorAll("[data-testid=wheel] .rw-sector").length === 10`, 3000);
    const r = at(1, 10);
    await app.cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", ...r });
    await app.cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", ...r, button: "left", clickCount: 1 });
    await app.cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", ...r, button: "left", clickCount: 1 });
    await app.waitFor(`!document.querySelector("[data-testid=wheel]")`, 3000);
    expect(await app.js<string>("__bh.camera.pilot.hold")).toBe("retrograde");
    await app.press("Backspace");
    // (the pointer back to the centre: on a slow machine the tap may last long enough to open the wheel,
    // and the pointer left on a sector would pick it)
    await app.cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: w / 2, y: h / 2 });
    const before = await app.js<string>("__bh.settings.target");
    await app.cdp.send("Input.dispatchKeyEvent", { type: "rawKeyDown", ...tab });
    await app.cdp.send("Input.dispatchKeyEvent", { type: "keyUp", ...tab });
    await app.waitFor(`__bh.settings.target !== ${JSON.stringify(before)}`, 3000);
    expect(await app.js<boolean>(`!!document.querySelector("[data-testid=wheel]")`)).toBe(false);
  });

  test("the flight's phase follows the pilot, and the journal says so", async () => {
    expect(await app.js<object>("__bh.phase()")).toEqual({ mode: "flight", control: "manual", stage: "orbit", detail: "" });
    await app.press("Digit2");
    await app.waitFor(`__bh.phase().control === "hold"`, 5000);
    expect(await app.js<string>("__bh.phase().detail")).toBe("retrograde");
    const line = await app.js<string>(`__bh.game.log.events.filter((e) => e.kind === "phase").at(-1)?.text ?? ""`);
    expect(line).toBe("In orbit — holding retrograde");
    await app.press("Digit2"); // (released)
    await app.waitFor(`__bh.phase().control === "manual"`, 5000);
  });

  test("Escape closes the camera panel and leaves the hold engaged; Backspace releases it", async () => {
    await app.press("Digit1");
    expect(await app.js<string>("__bh.camera.pilot.hold")).toBe("prograde");
    await app.js(`(document.getElementById("btn-camera").click(), 1)`);
    await app.waitFor(`!document.getElementById("cam-pop").hidden`);
    await app.press("Escape");
    expect(await app.js<boolean>(`document.getElementById("cam-pop").hidden`)).toBe(true);
    expect(await app.js<string>("__bh.camera.pilot.hold")).toBe("prograde");
    await app.press("Backspace");
    expect(await app.js<string>("__bh.camera.pilot.hold")).toBe("none");
  });

  test("Escape with nothing open: the pause menu — the time held, Escape again resumes", async () => {
    await app.press("Escape");
    await app.waitFor(`!!document.querySelector("[data-testid=pause]")`);
    const t0 = await app.js<number>("__bh.time()");
    await Bun.sleep(400);
    expect(await app.js<number>("__bh.time()")).toBe(t0);
    await app.press("Escape");
    expect(await app.js<boolean>(`!!document.querySelector("[data-testid=pause]")`)).toBe(false);
    await Bun.sleep(400);
    expect(await app.js<number>("__bh.time()")).toBeGreaterThan(t0);
  });

  test("the pause menu saves a game by name, and loads it back", async () => {
    await app.press("Escape");
    await app.click("[data-testid=pause-save]");
    // (the pause's screens change by a View Transition — PLAN-TITRE-AAA E8 —: each one there before the next click)
    await app.waitFor(`!!document.querySelector(".pz-input")`, 5000);
    await Bun.sleep(500);
    await app.js(`(document.querySelector(".pz-input").value = "e2e flight", 1)`);
    await app.click("[data-testid=pause-save-new]");
    expect(await app.js<string[]>(`__bh.game.saves().map((g) => g.name)`)).toContain("e2e flight");
    await app.waitFor(`!!document.querySelector("[data-testid=pause-load]")`, 5000);
    await Bun.sleep(500);
    await app.click("[data-testid=pause-load]");
    await app.waitFor(`[...document.querySelectorAll(".pz-save b")].some((b) => b.textContent === "e2e flight")`);
    await app.press("Escape"); // (back to the menu)
    await app.press("Escape"); // (resumed)
    expect(await app.js<boolean>(`!!document.querySelector("[data-testid=pause]")`)).toBe(false);
  });

  test("F5 quick-saves, F9 quick-loads", async () => {
    await app.press("F5");
    expect(await app.js<string[]>(`__bh.game.saves().map((g) => g.name)`)).toContain("Quick save");
    await app.press("F9");
    expect(app.cdp.errors).toEqual([]);
  });

  test("toasts stack: three messages in a row, none lost", async () => {
    for (let i = 0; i < 3; i++) await app.press("Backquote");
    await Bun.sleep(300);
    const t = await app.js<string[]>(`[...document.querySelectorAll(".sp-toasts .sp-toast")].map((e) => e.textContent)`);
    expect(t.length).toBe(3);
    expect(new Set(t).size).toBe(3);
    await app.press("Backquote"); // (back to the full HUD)
  });

  test("the map: M opens it full screen, Escape closes it", async () => {
    await app.press("KeyM");
    await app.waitFor(`document.body.classList.contains("map-open")`);
    // (the map takes the pointer: the canvas under the screen's centre, no overlay in the way)
    const top = await app.js<string>(
      `(() => { const e = document.elementFromPoint(innerWidth / 2, innerHeight / 2); return e.tagName + "." + e.className; })()`,
    );
    expect(top).toMatch(/CANVAS/);
    await app.press("Escape");
    expect(await app.js<boolean>(`document.body.classList.contains("map-open")`)).toBe(false);
  });

  test("the tablet: the map's pages — the ship, the camera moved in, back to its popover with the map closed", async () => {
    await app.press("KeyM");
    await app.waitFor(`document.body.classList.contains("map-open")`);
    // (the tablet put away at first for a craft of the air — PLAN-CARTES-AAA C8)
    if (await app.js<boolean>(`!!document.querySelector(".fl-root.tab-off")`)) await app.click("[data-testid=map-tablet]");
    await app.click("[data-testid=tablet-ship]");
    expect(await app.js<boolean>(`!!document.querySelector(".tb-page .gt-ranger")`)).toBe(true);
    await app.click("[data-testid=tablet-camera]");
    expect(
      await app.js<boolean>(`(() => { const c = document.getElementById("cam-pop"); return !c.hidden && !!c.closest(".tb-page"); })()`),
    ).toBe(true);
    await app.press("Escape");
    await app.waitFor(`!document.body.classList.contains("map-open")`);
    expect(
      await app.js<boolean>(
        `(() => { const c = document.getElementById("cam-pop"); return c.hidden && c.parentElement === document.body; })()`,
      ),
    ).toBe(true);
    // (the computer again for the next opening)
    await app.press("KeyM");
    // (the tablet put away at first for a craft of the air — PLAN-CARTES-AAA C8)
    if (await app.js<boolean>(`!!document.querySelector(".fl-root.tab-off")`)) await app.click("[data-testid=map-tablet]");
    await app.click("[data-testid=tablet-computer]");
    await app.press("Escape");
  });

  test("photo mode from the pause menu: the HUD away, the time held, the exposure set; Escape puts it back", async () => {
    await app.press("Escape");
    // (since PLAN-TITRE-AAA E8 the entry is in its group's drawer)
    await app.waitFor(`!!document.querySelector("[data-testid=pause-group-capture]")`, 5000);
    await app.click("[data-testid=pause-group-capture]");
    await app.click("[data-testid=pause-photo]");
    await app.waitFor(`!!document.querySelector("[data-testid=photo]")`);
    expect(await app.js<string>(`getComputedStyle(document.querySelector(".fl-root")).display`)).toBe("none");
    expect(await app.js<boolean>("__bh.settings.animate")).toBe(false);
    await app.js(
      `(() => { const r = document.querySelector("[data-testid=photo] input[type=range]"); r.value = "1.5"; r.dispatchEvent(new Event("input")); return 1; })()`,
    );
    expect(await app.js<number>("__bh.settings.exposure")).toBeCloseTo(1.5);
    await app.press("Escape");
    expect(await app.js<boolean>(`!!document.querySelector("[data-testid=photo]")`)).toBe(false);
    expect(await app.js<boolean>("__bh.settings.animate")).toBe(true);
    await app.js(`(__bh.settings.exposure = 0, __bh.touch(), 1)`);
  });

  test("the master caution: an empty tank lights MASTER WARNING; Enter acknowledges it, the line stays", async () => {
    await app.js(`(__bh.settings.fuel = true, __bh.camera.spent = 1e12, __bh.touch(), 1)`);
    await app.waitFor(`!!document.querySelector("[data-testid=master-caution].warning")`, 5000);
    expect(await app.js<boolean>(`!!document.querySelector("[data-alert=fuel-empty]")`)).toBe(true);
    await app.press("Enter");
    await app.waitFor(`!document.querySelector("[data-testid=master-caution]")`, 3000);
    expect(await app.js<boolean>(`!!document.querySelector("[data-alert=fuel-empty]")`)).toBe(true);
    await app.js(`(__bh.camera.spent = 0, __bh.touch(), 1)`);
    await app.waitFor(`!document.querySelector("[data-alert=fuel-empty]")`, 3000);
  });

  test("the controls screen: SAS moved onto V (swapping with the next view), flown so, then reset", async () => {
    await app.press("Escape");
    // (since PLAN-TITRE-AAA E8 the entry is in its group's drawer)
    await app.waitFor(`!!document.querySelector("[data-testid=pause-group-settings]")`, 5000);
    await app.click("[data-testid=pause-group-settings]");
    await app.click("[data-testid=pause-controls]");
    await app.waitFor(`!!document.querySelector("[data-testid=controls]")`);
    await app.click('[data-testid="bind-flight:sas::KeyT"]');
    await app.press("KeyV");
    expect(await app.js<string>(`document.querySelector('[data-testid="bind-flight:sas::KeyT"]').textContent`)).toMatch(/^V$/);
    await app.press("Escape"); // (back to the pause menu)
    await app.waitFor(`!!document.querySelector("[data-testid=pause]")`);
    await app.press("Escape"); // (resumed)
    const sas = await app.js<boolean>("__bh.camera.pilot.sas");
    await app.press("KeyV");
    expect(await app.js<boolean>("__bh.camera.pilot.sas")).toBe(!sas);
    await app.press("KeyV"); // (as it was)
    await app.press("Escape");
    // (since PLAN-TITRE-AAA E8 the entry is in its group's drawer)
    await app.waitFor(`!!document.querySelector("[data-testid=pause-group-settings]")`, 5000);
    await app.click("[data-testid=pause-group-settings]");
    await app.click("[data-testid=pause-controls]");
    await app.click("[data-testid=controls-reset]");
    expect(await app.js<string>(`document.querySelector('[data-testid="bind-flight:sas::KeyT"]').textContent`)).toMatch(/^T$/);
    await app.press("Escape");
    await app.press("Escape");
  });

  test("the help: ? opens the sheet, Escape closes it", async () => {
    await app.press("Slash", "?", { shift: true });
    await app.waitFor(`!!document.querySelector("[data-testid=help] [role=dialog]")`);
    // (drawn from the table the keys go through: every section, every row)
    const rows = await app.js<number>(`document.querySelectorAll(".sp-keys dt").length`);
    expect(rows).toBe(KEYMAP.reduce((n, s) => n + s.rows.length, 0));
    await app.press("Escape");
    expect(await app.js<boolean>(`!!document.querySelector("[data-testid=help] [role=dialog]")`)).toBe(false);
  });

  test("the settings: a real click on the opener opens them, Escape closes them", async () => {
    // (the player's settings — PLAN-TITRE-AAA E9 —; the drawer of every control is the Lab, from them)
    await app.click("[data-testid=topbar-settings]");
    await app.waitFor(`!!document.querySelector("[data-testid=settings]")`);
    await app.press("Escape");
    expect(await app.js<boolean>(`!!document.querySelector("[data-testid=settings]")`)).toBe(false);
  });

  test("the Kerr Bench measures an environment", async () => {
    const r = await app.js<{ status: string; play: { images: number; fps: number } | null }>(`__bh.bench.env("gargantua", 2)`);
    expect(r.status).not.toBe("error");
    expect(r.play!.images).toBeGreaterThan(0);
    expect(app.cdp.errors).toEqual([]);
  }, 300_000);
});
