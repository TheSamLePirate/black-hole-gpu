import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { SCENES } from "../../src/settings";
import { App, E2E, stopServer } from "./lib/app";

// contract — A scene to look at has no craft (Sam, 31 Dec 2026; src/settings.ts sceneOf): each one opened from a flight in the F-35, in the
// real page: the free camera's mode and screen, no craft kept nor drawn, no flight HUD, nothing flying; then its view still held 2 s on. A craft
// taken there by F1, the scene chosen again: looked at again. A craft's scene: that craft, flown.
// What it learns: passing, no scene to look at opens on a cockpit, whatever was flown before; failing, which one, what of the flight stayed.
// Duration: ~3 min on kerr-mini. Done when: every scene opened, the craft taken on the spot, three of the craft's own flown.
const OUT = "remote-results/scene-kinds";
interface Seen {
  mode: string;
  ship: boolean;
  piloting: boolean;
  hull: boolean;
  tab: string;
  /** of the flight's screen, what is still shown */
  flight: string[];
}
// (.fl-root holds every mode's screen — the free camera's keys, the toasts —: its parts of a flight, not itself)
const FLIGHT_SCREEN = [
  ".fl-hud",
  ".fl-tel",
  ".fl-orbit",
  ".fl-right",
  ".fl-bezel",
  ".fl-airdata",
  ".craft-lost",
  "#alarm-strip",
  "#topbar .tb-ship",
];

describe.skipIf(!E2E)("what each scene opens on", () => {
  let app: App;
  const look = SCENES_OF("look"),
    craft = SCENES_OF("craft");
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1280, height: 720, hash: "scene=game:artemis", tiles: false });
    app.steps(["les scènes à regarder", "un appareil perdu, puis une vue", "un appareil pris sur place", "les scènes d'appareil"]);
    await app.waitFor("__bh.camera.piloting", 120_000);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });
  const see = () =>
    app.js<Seen>(`(() => {
      const shown = (q) => [...document.querySelectorAll(q)].some((e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && e.getBoundingClientRect().width > 0);
      return { mode: __bh.mode.get(), ship: __bh.settings.ship, piloting: __bh.camera.piloting, hull: !!__bh.renderer.shipPose,
        tab: document.querySelector("#topbar .tb-tab.on")?.dataset.mode ?? "", flight: ${JSON.stringify(FLIGHT_SCREEN)}.filter(shown) };
    })()`);
  const open = async (name: string) => {
    await app.js(`(__bh.preset(${JSON.stringify(name)}), new Promise((q) => setTimeout(q, 450)))`);
    return see();
  };

  test("each scene to look at, from a flight: the free camera alone", async () => {
    await app.step("les scènes à regarder");
    const bad: Record<string, Seen> = {};
    // (positive witness: the flight's screen is seen when it is there)
    expect((await open("game:artemis")).flight.length).toBeGreaterThan(0);
    for (const name of look) {
      // (a craft aboard again before each: « carried »)
      await app.js(`(Object.assign(__bh.settings, { ship: true, vessel: "f35" }), __bh.camera.setPilot(true), 1)`);
      const s = await open(name);
      if (s.mode !== "free" || s.ship || s.piloting || s.hull || s.tab !== "free" || s.flight.length) bad[name] = s;
    }
    writeFileSync(`${OUT}/bad.json`, JSON.stringify(bad, null, 1));
    console.log(`  ${look.length} scenes to look at, ${Object.keys(bad).length} with something of a flight`);
    expect(bad).toEqual({});
  }, 600_000);

  test("a craft lost, then a view: its screen gone, the time running", async () => {
    await app.step("un appareil perdu, puis une vue");
    await open("game:artemis");
    await app.js(`(__bh.camera.onCraftLost("a loss of the test"), 1)`);
    await Bun.sleep(400);
    // (positive witness: the loss's screen is there)
    expect((await see()).flight).toContain(".craft-lost");
    const s = await open("Saturn: the rings from above");
    expect([s.mode, s.flight, await app.js("__bh.settings.animate")]).toEqual(["free", [], true]);
  }, 60_000);

  test("F1 on the spot: the craft taken there; the scene again: looked at", async () => {
    await app.step("un appareil pris sur place");
    for (const name of [
      "Moon: an afternoon on the plains",
      "Earth: the Himalaya from orbit",
      "Saturn: the rings from above",
      "Earth: sunset over the Andes",
    ]) {
      await open(name);
      const alt = `(() => { const g = __bh.game.status(); return { body: g.body ?? null, altKm: g.altKm }; })()`;
      await app.press("F1", "F1");
      await app.waitFor(`__bh.mode.get() === "ship" && __bh.camera.piloting`, 10_000);
      await Bun.sleep(1500);
      const s = await see();
      const st = await app.js<{ body: string | null; altKm: number }>(alt);
      const lost = await app.js<string>(`document.querySelector(".craft-lost")?.textContent ?? ""`);
      console.log(`  ${name}: ${JSON.stringify(st)} ${lost}`);
      await app.snap(`${OUT}/aboard-${name.replace(/[^a-z]+/gi, "-").toLowerCase()}.png`);
      expect([s.mode, s.piloting, lost]).toEqual(["ship", true, ""]);
      expect((await open(name)).mode).toBe("free");
    }
  }, 180_000);

  test("a craft's scene: that craft, flown", async () => {
    await app.step("les scènes d'appareil");
    for (const name of craft) {
      const s = await open(name);
      const vessel = await app.js<string>("__bh.settings.vessel");
      expect(`${name}: ${s.mode} ${vessel}`).toBe(`${name}: ship ${(SCENES[name] as { vessel: string }).vessel}`);
    }
    expect(app.cdp.errors).toEqual([]);
  }, 180_000);
});

function SCENES_OF(kind: string) {
  return Object.keys(SCENES).filter((n) => SCENES[n]!.kind === kind);
}
