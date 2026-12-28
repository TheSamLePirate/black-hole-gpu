import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// contract — The Linux on-board computer at the controls of the craft it was missing from (docs/PLAN-LINUX-OBC.md, OBC-23 and OBC-24): the
// real kernel, booted once, reads and commands the Space Shuttle, the H145, the EC130 and the drone by its own program (obc-craft), and
// shows its console and its picture on their displays.
//   1 the release: a page older than the site says « reload », before anything is fetched; as it is, it starts. What only the pilot may ask is
//     refused to a program in the real page;
//   2 the Shuttle on orbit: its figures, its autopilot, its doors; Backspace cuts the programs, a key in the terminal gives them back;
//   3 the H145, 4 the EC130: a height held on the computer's order; the computer's page on their display;
//   5 the drone: armed from Linux; no cockpit, said so.
// Learned when it passes: a player finds the same computer in every craft. Failing: the step names the craft.
// Shots in remote-results/obc-crafts/. Duration: ~2 min on this Mac.
const OUT = "remote-results/obc-crafts";

describe.skipIf(!E2E)("the on-board computer in every craft", () => {
  let app: App;
  /** a program run in the guest: its words, or its refusal */
  const sh = async (cmd: string, ok = true) => {
    const r = await app.js<{ ok: boolean; stdout: string; stderr?: string; exitCode?: number }>(
      `__bh.obc.exec(${JSON.stringify(cmd)}, 20000)`,
    );
    const text = `${r.stdout ?? ""}${r.stderr ?? ""}`;
    expect({ cmd, ok: r.ok, text }).toMatchObject({ cmd, ok });
    return text;
  };
  const guest = async () => JSON.parse(await sh("obc-craft json"));
  /** the craft's console started in the terminal, then its picture: on the display `name` of the deck, seen from its seat */
  const screens = async (name: string, look: string) => {
    const at = await app.js<{ ok: boolean; msg: string }>(`__bh.obc.routeToCockpit("craft")`);
    expect(at.ok, at.msg).toBe(true);
    await app.js(`(__bh.obc.closeConsole(), ${look}, 1)`);
    await app.js(`(__bh.obc.cockpitKey("tui"), 1)`);
    await app.waitFor(`/ORDERS/i.test(__bh.obc.readScreen().join("\\n"))`, 15_000);
    await Bun.sleep(1200);
    await app.shot(`${OUT}/${name}-console.png`);
    await app.js(`(__bh.obc.write("q"), 1)`);
    await Bun.sleep(400);
    await app.js(`(__bh.obc.cockpitKey("fb"), 1)`);
    await app.waitFor("__bh.obc.status().fbActive === true", 15_000);
    await Bun.sleep(1500);
    await app.shot(`${OUT}/${name}-picture.png`);
    await app.js(`(__bh.obc.write("q"), 1)`);
    await app.waitFor("__bh.obc.status().fbActive === false", 10_000);
  };
  const seat = (yaw: number, pitch: number, fov: number) =>
    `Object.assign(__bh.settings, { shipLookYaw: ${yaw}, shipLookPitch: ${pitch} }), __bh.camera.setFov(${fov})`;

  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ hash: "scene=game:interstellar", lang: "fr", width: 1440, height: 810, tiles: true });
    app.steps(["la version, les refus", "la navette", "le H145", "l'EC130", "le drone"]);
    await app.waitFor("__bh.camera.piloting", 60_000);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("the release compared first; what only the pilot may ask, refused", async () => {
    await app.step("la version, les refus");
    const fetched = () =>
      app.js<string[]>(
        `performance.getEntriesByType("resource").map((e) => e.name).filter((n) => /\\/obc\\/(kernel|term|unkernel|alpine)/.test(n))`,
      );
    expect(await fetched()).toEqual([]);
    // (the site's index as another release's: Alpine's own sum changed)
    await app.js(`(() => { const real = window.__realFetch = window.fetch; window.fetch = async (u, o) => { const r = await real(u, o);
      return /obc\\/distros\\.json/.test(String(u?.url ?? u)) ? new Response((await r.text()).replace(/"sha256": *"[0-9a-f]{8}/g, '"sha256":"00000000')) : r; }; return 1; })()`);
    const old = await app.js<{ phase: string; lastError: string }>("__bh.obc.boot()");
    expect(old.phase).toBe("error");
    expect(old.lastError).toContain("rechargez la page");
    expect(await fetched()).toEqual([]);
    await app.js("(window.fetch = window.__realFetch, 1)");
    expect((await app.js<{ phase: string }>("__bh.obc.boot()")).phase).toBe("ready");
    for (const [cmd, why] of [
      ["bh tool memory action=clear", /pilot/],
      ["bh tool room action=create name=x", /pilot/],
      ["bh tool saves action=load name=x", /pilot/],
      ["bh tool obc action=stop", /pilot/],
      ["bh set settings.tarsWake true", /pilot/],
    ] as const)
      expect(await sh(cmd, false), cmd).toMatch(why);
    expect(await app.js("__bh.settings.tarsWake")).not.toBe("true");
    expect((await app.js<{ phase: string }>("__bh.obc.status()")).phase).toBe("ready");
    await app.stepDone("rechargez, puis démarré ; cinq refus");
  }, 120_000);

  test("the Space Shuttle: read, commanded, cut by Backspace, shown on its display", async () => {
    await app.step("la navette");
    await app.js(`(() => { Object.assign(__bh.settings, { vessel: "shuttle", cabinLight: 1, shipMount: "cockpit" });
      __bh.game.setDate("2026-06-21T17:00:00Z"); __bh.game.orbit("earth", { altKm: 340, inc: 28.5, nu: 0 }); __bh.refresh(); return 1; })()`);
    await app.waitFor(`__bh.fleet.active === "shuttle" && !!__bh.renderer.ship.deckMats && !!__bh.renderer.shuttleDu`, 90_000);
    const t = await guest();
    expect([t.vessel_id, t.activity, t.commands, t.shuttle?.phase]).toEqual(["shuttle", "flight", true, "orbit"]);
    expect(Math.abs(t.position.altitude_msl_m - 340_000)).toBeLessThan(25_000);
    expect(await sh("obc-craft orders")).toContain("bay_open");
    await sh("obc-craft do dap_inertial");
    await sh("obc-craft do bay_open");
    expect(await app.js("__bh.camera.shuttleBay")).toBe(true);
    await screens("shuttle", seat(0, -22, 50));
    // (the pilot's Backspace, on the keyboard: the programs' orders refused, their reading not)
    await app.press("Backspace");
    expect(await sh("obc-craft do bay_close", false)).toContain("Backspace");
    expect((await guest()).commands).toBe(false);
    expect(await app.js("__bh.camera.shuttleBay")).toBe(true);
    await app.js(`(__bh.obc.write("\\n"), 1)`);
    await sh("obc-craft do bay_close");
    expect(await app.js("__bh.camera.shuttleBay")).toBe(false);
    await app.stepDone("lue, commandée, coupée, à l'écran");
  }, 240_000);

  for (const [v, title, look] of [
    ["h145", "le H145", seat(-20, -20, 46)],
    ["ec130", "l'EC130", seat(14, -24, 44)],
  ] as const)
    test(`the ${v}: a height held on the computer's order, its page on the display`, async () => {
      await app.step(title);
      await app.waitFor(`(window.__why = __bh.heli.fly("${v}")) === null || (console.log(window.__why), false)`, 60_000);
      await app.js(`(Object.assign(__bh.settings, { weather: "fair", wind: 0, shipMount: "cockpit" }), __bh.refresh(), 1)`);
      await app.waitFor(`__bh.fleet.active === "${v}" && !!__bh.renderer.ship.deckMats && !!__bh.renderer.heliDu`, 90_000);
      await app.js(
        `(__bh.game.setDate("2026-07-10T09:30:00Z"), __bh.heli.air({ lat: 45.905, lon: 6.86, h: 3400, hdg: 330, speed: 45 }), 1)`,
      );
      await sh("obc-craft do alt 3400");
      await sh("obc-craft do hdg 330");
      const t = await guest();
      expect([t.vessel_id, t.helicopter?.ap_heading_deg]).toEqual([v, 330]);
      expect(Math.abs(t.helicopter.ap_altitude_m - 3400)).toBeLessThan(2);
      expect(t.helicopter.engines).toBe(v === "h145" ? 2 : 1);
      await screens(v, look);
      expect(await app.js<string | null>("__bh.camera.heliNow().lost")).toBeNull();
      expect(await sh("obc-craft")).toContain("TORQUE");
      await app.stepDone("cap et altitude tenus, à l'écran");
    }, 240_000);

  test("the drone: armed from Linux; no cockpit, said so", async () => {
    await app.step("le drone");
    await app.js("(__bh.drone.fly(), 1)");
    await app.waitFor(`__bh.fleet.active === "drone"`, 30_000);
    await sh("obc-craft do arm");
    await app.waitFor("__bh.obc.telemetry().drone?.armed === true", 10_000);
    expect((await guest()).drone.armed).toBe(true);
    const at = await app.js<{ ok: boolean; msg: string }>(`__bh.obc.routeToCockpit("craft")`);
    expect([at.ok, /no cockpit/.test(at.msg)]).toEqual([false, true]);
    await app.js(
      `(__bh.obc.openConsole(), document.querySelector('[data-testid="obc-mode-split"]')?.click(), __bh.obc.cockpitKey("tui"), 1)`,
    );
    await app.waitFor(`/ORDERS/i.test(__bh.obc.readScreen().join("\\n"))`, 15_000);
    await Bun.sleep(1000);
    await app.shot(`${OUT}/drone-console.png`);
    await app.js("(__bh.obc.stop(), __bh.obc.closeConsole(), 1)");
    expect(app.cdp.errors).toEqual([]);
    await app.stepDone("armé depuis Linux");
  }, 120_000);
});
