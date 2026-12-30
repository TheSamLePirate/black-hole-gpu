import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";

// The full-screen maps on a small window and with a gamepad (docs/PLAN-CARTES-AAA.md C8), the Ranger in orbit, 1280×720: the map keeps 65 % of
// the window free of panels (what is on top at each point of a grid, asked of the page); the analysis waits at its edge and comes back; then a
// pad of the page's own (navigator.getGamepads replaced): the views, the zoom, the onboard computer played from the first key to a planned
// transfer, the pad given back to the map, the map closed. Duration: ~1 min. (E2E_SHOTS=<dir>.)

const FAKE_PAD = `(() => {
  const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0, touched: false }));
  window.__pad = { id: "Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)", index: 0, mapping: "standard", connected: true, axes: [0, 0, 0, 0], buttons, timestamp: 0 };
  navigator.getGamepads = () => [window.__pad];
  return 1;
})()`;
const A = 0,
  B = 1,
  Y = 3,
  UP = 12,
  DOWN = 13,
  LEFT = 14,
  RIGHT = 15;

describe.skipIf(!E2E)("the maps, small and with a gamepad", () => {
  let a: App;
  const shots = process.env.E2E_SHOTS;
  const shot = async (n: string) => shots && a.shot(`${shots}/${n}.png`);
  const button = (n: number, on: boolean) =>
    a.js(`(window.__pad.buttons[${n}].pressed = ${on}, window.__pad.buttons[${n}].value = ${on ? 1 : 0}, 1)`);
  const press = async (n: number, times = 1) => {
    for (let i = 0; i < times; i++) {
      await button(n, true);
      await Bun.sleep(120);
      await button(n, false);
      await Bun.sleep(120);
    }
  };
  /** the share of the window whose top element is the map's own drawing */
  const free = () =>
    a.js<number>(`(() => { let n = 0, on = 0;
      for (let y = 6; y < innerHeight; y += 12) for (let x = 6; x < innerWidth; x += 12) {
        n++;
        const e = document.elementFromPoint(x, y);
        if (e && e.closest(".m3-stage, .gt-stage, .jm-stage, [data-testid=jetmap]") && !e.closest("button")) on++;
      }
      return on / n; })()`);
  const focus = () =>
    a.js<{ text: string; cls: string; inside: boolean }>(
      `(() => { const e = document.activeElement; return { text: (e?.textContent ?? "").trim(), cls: String(e?.className ?? ""), inside: !!e?.closest(".fc-root") }; })()`,
    );
  const inPanel = () => a.js<boolean>(`document.querySelector(".fc-root").classList.contains("fc-pad")`);

  beforeAll(async () => {
    a = await App.boot({ width: 1280, height: 720, hash: "scene=game:artemis" });
    await a.js(
      `(() => { __bh.settings.traffic = false; __bh.settings.vessel = "ranger"; __bh.game.orbit("earth", { altKm: 400, inc: 40 }); return 1; })()`,
    );
    await a.waitFor(`__bh.fleet.active === "ranger" && !__bh.camera.airFlight.inAir && !__bh.camera.ourLanded`, 60_000);
    await a.js(FAKE_PAD);
    await Bun.sleep(1500);
  }, 300_000);
  afterAll(() => {
    a?.close();
    stopServer();
  });

  test("1280×720: the map keeps 65 % of the window; the analysis comes back at a click, and stays as left", async () => {
    await shot("20-petit-ecran-panneau");
    await a.click("[data-testid=map-full]");
    await a.waitFor(`document.body.classList.contains("map-open")`, 5000);
    await a.click("[data-testid=map-tab-orbit]");
    await Bun.sleep(1500);
    await shot("21-petit-ecran");
    const folded = await free();
    await a.click(".fc-info .fc-tab");
    await Bun.sleep(500);
    await shot("22-petit-ecran-analyse");
    const both = await free();
    console.log(`  the map free of panels: ${(100 * folded).toFixed(1)} %, the analysis open ${(100 * both).toFixed(1)} %`);
    // (the witness: the measure sees a panel)
    expect(both).toBeLessThan(folded - 0.05);
    expect(folded).toBeGreaterThanOrEqual(0.65);
    // (closed and opened again: the analysis as left)
    await a.click("[data-testid=map-full]");
    await Bun.sleep(400);
    await a.click("[data-testid=map-full]");
    await Bun.sleep(400);
    expect(await a.js<boolean>(`document.querySelector(".fc-info").classList.contains("min")`)).toBe(false);
    await a.click(".fc-info .fc-fold");
  }, 60_000);

  test("the pad: the views; the computer from its first key to a planned transfer; back to the map, and out", async () => {
    const view = () => a.js<string>(`document.querySelector(".fl-maptabs [data-testid^=map-tab-].on")?.dataset.testid ?? ""`);
    const v0 = await view();
    await press(RIGHT);
    await Bun.sleep(500);
    expect(await view()).not.toBe(v0);
    await press(LEFT);
    await Bun.sleep(500);
    expect(await view()).toBe(v0);
    // the computer: Y; its first key lit
    await press(Y);
    expect(await inPanel()).toBe(true);
    const f0 = await focus();
    expect(f0.cls).toContain("fc-op-t");
    await shot("23-manette-ordinateur");
    // down to the Hohmann transfer, opened by A
    for (let i = 0; i < 30 && !/hohmann/i.test((await focus()).text); i++) await press(DOWN);
    expect((await focus()).text).toMatch(/hohmann/i);
    if (!(await a.js<boolean>(`document.activeElement.closest(".fc-op").classList.contains("open")`))) await press(A);
    expect(await a.js<boolean>(`document.activeElement.closest(".fc-op").classList.contains("open")`)).toBe(true);
    // its altitude, on the figure: right draws it up
    const alt = `Number(document.querySelector(".fc-op.open .fc-num input").value)`;
    for (let i = 0; i < 6 && !(await a.js<boolean>(`document.activeElement.matches(".fc-op.open .fc-num input")`)); i++) {
      await press(i === 0 ? DOWN : (await focus()).text === "−" ? RIGHT : LEFT);
      console.log(`  on ${JSON.stringify(await focus())}`);
    }
    expect(await a.js<boolean>(`document.activeElement.matches(".fc-op.open .fc-num input")`)).toBe(true);
    const h0 = await a.js<number>(alt);
    await press(RIGHT, 2);
    expect(await a.js<number>(alt)).toBeGreaterThan(h0);
    // its key: planned
    for (let i = 0; i < 6 && !(await focus()).cls.includes("fc-go"); i++) await press(DOWN);
    expect((await focus()).cls).toContain("fc-go");
    await press(A);
    await a.waitFor(`!!document.querySelector(".fc-result .fc-card, .fc-result .fc-err")`, 20_000);
    await shot("24-manette-transfert");
    // B: the pad is the map's again (the map still open), B again: out
    await press(B);
    expect(await inPanel()).toBe(false);
    expect((await focus()).inside).toBe(false);
    expect(await a.js<boolean>(`document.body.classList.contains("map-open")`)).toBe(true);
    await press(UP);
    await press(B);
    await a.waitFor(`!document.body.classList.contains("map-open")`, 5000);
  }, 120_000);
});
