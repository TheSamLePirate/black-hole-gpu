// Local Mac 1080p E2E verification of the AAA Observatory Cockpit UI:
// - Floating console tabs (Targets, Spectrum, Optics)
// - Real pointer drag-to-move & drag-to-resize (west edge + SE corner) + localStorage persistence + reset
// - Adaptive 3-column survey grid when widened + Night Vision red cockpit theme.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, stopServer } from "./lib/app";

const OUT = "docs/progress/telescope/aaa-ui";

describe.skipIf(!process.env.E2E)("AAA Observatory Cockpit UI (Drag, Resize, Ergonomics — 1080p)", () => {
  let app: App;

  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ hash: "scene=game:artemis", width: 1920, height: 1080, lang: "fr", tiles: false });
    await app.waitFor("__bh.camera.piloting", 120_000);
    await app.js(`(__bh.game.setDate("2026-01-10T22:00:00Z"), __bh.settings.weather = "fair", __bh.settings.earthClouds = 0, true)`);
    await app.js(
      `__bh.tars.tools().find((t) => t.name === "place_ship").run({ mode: "walk", query: "48.40, 2.70" }, new AbortController().signal)`,
    );
    await app.waitFor("__bh.camera.character.active", 30_000);
    await app.settled();
    await Bun.sleep(800);
    await app.press("KeyY", "y");
    await app.waitFor("__bh.telescope.state().open", 10_000);
    await app.js(
      `(localStorage.removeItem("kerr.telescope.panel.v1"), __bh.telescope.aim("M42"), __bh.telescope.setFov(1.8), __bh.telescope.deepSky({ enabled: true, survey: "dss2", opacity: 0.88 }), true)`,
    );
    await app.waitFor("__bh.telescope.state().deepSky.status === 'ready'", 45_000);
    await app.settled();
  }, 240_000);

  afterAll(async () => {
    await app?.close();
    stopServer();
  });

  async function dragPointer(x1: number, y1: number, x2: number, y2: number, steps = 8) {
    await app.cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: x1, y: y1, button: "none", buttons: 0 });
    await app.cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: x1, y: y1, button: "left", buttons: 1, clickCount: 1 });
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      await app.cdp.send("Input.dispatchMouseEvent", {
        type: "mouseMoved",
        x: x1 + (x2 - x1) * t,
        y: y1 + (y2 - y1) * t,
        button: "left",
        buttons: 1,
      });
    }
    await app.cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: x2, y: y2, button: "left", buttons: 0, clickCount: 1 });
    await app.settled();
    await Bun.sleep(150);
  }

  test("1. Optics (Instrument) & Targets console tabs in 1080p", async () => {
    await app.js(`(__bh.telescope.drawer("instrument"), true)`);
    await app.settled();
    await Bun.sleep(200);
    await app.snap(`${OUT}/01-console-optics-aaa.png`);

    await app.js(`(__bh.telescope.drawer("targets"), true)`);
    await app.settled();
    await Bun.sleep(200);
    await app.snap(`${OUT}/02-console-targets-aaa.png`);
  }, 60_000);

  test("2. Drag-to-move & Drag-to-resize (3-column adaptive Spectrum console + localStorage + reset)", async () => {
    await app.js(`(__bh.telescope.drawer("deepsky"), true)`);
    await app.settled();
    await Bun.sleep(400);

    const before = await app.js<{
      left: number;
      top: number;
      width: number;
      height: number;
      gripX: number;
      gripY: number;
      westX: number;
      westY: number;
    }>(`(() => {
      const el = document.querySelector('[data-testid="tele-console"]');
      const r = el.getBoundingClientRect();
      const g = el.querySelector('.tele-drag-grip').getBoundingClientRect();
      const w = el.querySelector('[data-testid="tele-resize-w"]').getBoundingClientRect();
      return { left: r.left, top: r.top, width: r.width, height: r.height, gripX: g.left + g.width / 2, gripY: g.top + g.height / 2, westX: w.left + w.width / 2, westY: w.top + w.height / 2 };
    })()`);

    // 1. Resize wider by dragging west edge 200px to the left -> triggers 3-column adaptive survey grid!
    await dragPointer(before.westX, before.westY, before.westX - 200, before.westY);

    const afterResize = await app.js<{ left: number; top: number; width: number; height: number; gripX: number; gripY: number }>(`(() => {
      const el = document.querySelector('[data-testid="tele-console"]');
      const r = el.getBoundingClientRect();
      const g = el.querySelector('.tele-drag-grip').getBoundingClientRect();
      return { left: r.left, top: r.top, width: r.width, height: r.height, gripX: g.left + g.width / 2, gripY: g.top + g.height / 2 };
    })()`);

    expect(afterResize.width).toBeGreaterThan(before.width + 150);
    await app.snap(`${OUT}/03-console-spectrum-resized-wide.png`);

    // 2. Drag console across the screen to the left side!
    await dragPointer(afterResize.gripX, afterResize.gripY, 80, 140);

    const afterMove = await app.js<{ left: number; top: number; saved: string | null }>(`(() => {
      const r = document.querySelector('[data-testid="tele-console"]').getBoundingClientRect();
      return { left: r.left, top: r.top, saved: localStorage.getItem("kerr.telescope.panel.v1") };
    })()`);

    expect(afterMove.left).toBeLessThan(200);
    expect(afterMove.saved).not.toBeNull();

    // Capture Night Vision red cockpit on the moved floating console!
    await app.js(`(__bh.telescope.setNightVision(true), true)`);
    await app.settled();
    await Bun.sleep(200);
    await app.snap(`${OUT}/04-console-moved-night-vision.png`);

    // Restore normal theme & reset position via dock-reset button
    await app.js(`(__bh.telescope.setNightVision(false), document.querySelector('[data-testid="tele-console-reset"]').click(), true)`);
    await app.settled();
    const afterReset = await app.js<{ left: number; width: number }>(`(() => {
      const r = document.querySelector('[data-testid="tele-console"]').getBoundingClientRect();
      return { left: r.left, width: r.width };
    })()`);
    expect(afterReset.left).toBeGreaterThan(1300);
    expect(Math.abs(afterReset.width - before.width)).toBeLessThan(5);
  }, 90_000);
});
