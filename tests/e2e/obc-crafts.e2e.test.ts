import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// contract — The Linux on-board computer at the controls of the craft it was missing from (docs/PLAN-LINUX-OBC.md, OBC-23 and OBC-24): the
// real kernel, booted once, reads and commands the Space Shuttle, the H145, the EC130 and the drone by its own program (obc-craft), and
// shows its console and its picture on their displays.
//   1 the release: a page older than the site says « reload », before anything is fetched; as it is, it starts. What only the pilot may ask is
//     refused to a program in the real page, and the player's OpenRouter credit past his hour's budget;
//   2 the Shuttle on orbit: its figures, its autopilot, its doors; Backspace cuts the programs, a key in the terminal gives them back;
//   3 the H145, 4 the EC130: a height held on the computer's order; the computer's page on their display;
//   5 the player's own panel on a serial port: connected by a real click, told the flight, its order flown;
//   6 the Lander, 7 the Endurance on orbit: their own figures, an attitude held on the computer's order, its page drawn in their cabin;
//   8 the A320's tablet: its computer's keys, clicked, start a program and put the page on the lower ECAM;
//   9 the drone: refused while it powers up, then armed from Linux; no cockpit, said so.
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
  /** (the telemetry's file is written again four times a second: what was just asked is in the next one) */
  const guest = async () => {
    await Bun.sleep(600);
    return JSON.parse(await sh("obc-craft json"));
  };
  /** the craft's console started in the terminal, then its picture: on the display `name` of the deck, seen from its seat */
  const screens = async (name: string, look: string, du: string) => {
    /** the display's own picture, as drawn: what the seat's view shows small */
    const own = async (what: string) => {
      const url = await app.js<string>(`(async () => { const b = await __bh.renderer.${du}.convertToBlob();
        return new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); }); })()`);
      await Bun.write(`${OUT}/${name}-${what}-display.png`, Buffer.from(url.split(",")[1]!, "base64"));
    };
    const at = await app.js<{ ok: boolean; msg: string }>(`__bh.obc.routeToCockpit("craft")`);
    expect(at.ok, at.msg).toBe(true);
    await app.js(`(__bh.obc.closeConsole(), ${look}, 1)`);
    await app.js(`(__bh.obc.cockpitKey("tui"), 1)`);
    await app.waitFor(`/ORDERS/i.test(__bh.obc.readScreen().join("\\n"))`, 15_000);
    await Bun.sleep(1200);
    await app.shot(`${OUT}/${name}-console.png`);
    await own("console");
    await app.js(`(__bh.obc.write("q"), 1)`);
    await Bun.sleep(400);
    await app.js(`(__bh.obc.cockpitKey("fb"), 1)`);
    await app.waitFor("__bh.obc.status().fbActive === true", 15_000);
    await Bun.sleep(1500);
    await app.shot(`${OUT}/${name}-picture.png`);
    await own("picture");
    await app.js(`(__bh.obc.write("q"), 1)`);
    await app.waitFor("__bh.obc.status().fbActive === false", 10_000);
  };
  const seat = (yaw: number, pitch: number, fov: number) =>
    `Object.assign(__bh.settings, { shipLookYaw: ${yaw}, shipLookPitch: ${pitch} }), __bh.camera.setFov(${fov})`;

  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ hash: "scene=game:interstellar", lang: "fr", width: 1440, height: 810, tiles: true });
    app.steps([
      "la version, les refus",
      "la navette",
      "le H145",
      "l'EC130",
      "le pupitre série",
      "le Lander",
      "l'Endurance",
      "la tablette de l'A320",
      "le drone",
    ]);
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
    // (the figures as they are now, not the copy Linux keeps for a second: four telemetries a second reach a program that asks — one before)
    const from = performance.now();
    const versions = Number(
      await sh(`for i in $(seq 1 20); do obc-craft json | grep -o '"wall_ms": *[0-9.]*'; sleep 0.05; done | sort -u | wc -l`),
    );
    const ms = Math.round(performance.now() - from);
    console.log(`  telemetry: ${versions} versions in ${ms} ms`);
    expect((1000 * versions) / ms).toBeGreaterThan(2);
    for (const [cmd, why] of [
      ["bh tool memory action=clear", /pilot/],
      ["bh tool room action=create name=x", /pilot/],
      ["bh tool saves action=load name=x", /pilot/],
      ["bh tool obc action=stop", /pilot/],
      ["bh set settings.tarsWake true", /pilot/],
    ] as const)
      expect(await sh(cmd, false), cmd).toMatch(why);
    expect(await app.js<unknown>("typeof __bh.settings.tarsWake")).toBe("boolean");
    expect((await app.js<{ phase: string }>("__bh.obc.status()")).phase).toBe("ready");
    // (the player's credit: a key that is not one, the hour's budget at nothing, then a model whose price is not known — refused before a
    // request leaves, the player told)
    await app.js(`(localStorage.setItem("kerr.openrouter.key", "sk-or-e2e-0123456789"), __bh.settings.tarsBudget = 0, 1)`);
    try {
      expect(await sh("ai hello", false)).toContain("0.00 $");
      expect(await app.js<string>("document.body.innerText")).toContain("Modèle refusé aux programmes de l'ordinateur de bord");
      await app.js("(__bh.settings.tarsBudget = 1, 1)");
      expect(await sh("ai -m openai/gpt-99 hello", false)).toContain("n'est pas connu");
      expect(await app.js<number>(`performance.getEntriesByType("resource").filter((e) => /openrouter\\.ai/.test(e.name)).length`)).toBe(0);
    } finally {
      await app.js(`(localStorage.removeItem("kerr.openrouter.key"), __bh.settings.tarsBudget = 0.05, 1)`);
    }
    await app.stepDone("rechargez, puis démarré ; sept refus");
  }, 120_000);

  test("the Space Shuttle: read, commanded, cut by Backspace, shown on its display", async () => {
    await app.step("la navette");
    await app.js(`(Object.assign(__bh.settings, { vessel: "shuttle", cabinLight: 1, shipMount: "cockpit" }), __bh.refresh(), 1)`);
    await app.waitFor(`__bh.fleet.active === "shuttle" && !!__bh.renderer.ship.deckMats && !!__bh.renderer.shuttleDu`, 90_000);
    // (put on orbit from the ground: no « Lift-off. You're clear. » from Houston — heard before 28 Dec 2026)
    await app.js(
      `(() => { const V = __bh.voice, real = V.say; window.__radio = []; V.say = function (l) { window.__radio.push(String(l.id)); return real.call(this, l); }; return 1; })()`,
    );
    await app.js(
      `(() => { __bh.game.setDate("2026-06-21T17:00:00Z"); __bh.game.orbit("earth", { altKm: 340, inc: 28.5, nu: 0 }); __bh.refresh(); return 1; })()`,
    );
    await app.waitFor("Math.abs(__bh.camera.geoNow().alt - 340000) < 25000", 10_000);
    const t = await guest();
    expect([t.vessel_id, t.activity, t.commands, t.shuttle?.phase]).toEqual(["shuttle", "flight", true, "orbit"]);
    expect(Math.abs(t.position.altitude_msl_m - 340_000)).toBeLessThan(25_000);
    expect(await sh("obc-craft orders")).toContain("bay_open");
    await sh("obc-craft do dap_inertial");
    await sh("obc-craft do bay_open");
    expect(await app.js<boolean>("__bh.camera.shuttleBay")).toBe(true);
    await screens("shuttle", seat(0, -22, 50), 'shuttleDu.canvasOf("C2")');
    expect(await app.js<string[]>("window.__radio")).not.toContain("liftoff");
    // (the pilot's Backspace, on the keyboard: the programs' orders refused, their reading not)
    await app.press("Backspace");
    expect(await sh("obc-craft do bay_close", false)).toContain("Backspace");
    expect((await guest()).commands).toBe(false);
    expect(await app.js<boolean>("__bh.camera.shuttleBay")).toBe(true);
    await app.js(`(__bh.obc.write("\\n"), 1)`);
    await sh("obc-craft do bay_close");
    expect(await app.js<boolean>("__bh.camera.shuttleBay")).toBe(false);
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
      await screens(v, look, `heliDu.canvasOf("${v === "h145" ? "MFD1" : "GPS"}")`);
      expect(await app.js<string | null>("__bh.camera.heliNow().lost")).toBeNull();
      expect(await sh("obc-craft")).toContain("TORQUE");
      await app.stepDone("cap et altitude tenus, à l'écran");
    }, 240_000);

  test("the player's own panel: a real click, a port, the flight sent to it, its order obeyed", async () => {
    await app.step("le pupitre série");
    // (an Arduino as the browser gives one: only the chooser and the wire are stood in for — the click, the kernel, its tty, the program real)
    await app.js(`(() => {
      const P = window.__panel = { asked: 0, got: "", baud: 0, send: null };
      const port = Object.assign(new EventTarget(), {
        readable: null, writable: null, getInfo: () => ({ usbVendorId: 0x2341, usbProductId: 0x43 }),
        open: async (o) => { P.baud = o.baudRate;
          port.readable = new ReadableStream({ start: (c) => { P.send = (t) => c.enqueue(new TextEncoder().encode(t)); } });
          port.writable = new WritableStream({ write: (b) => { P.got = (P.got + new TextDecoder().decode(b)).slice(-4000); } }); },
        close: async () => { port.readable = port.writable = null; P.send = null; },
        setSignals: async () => {}, getSignals: async () => ({ clearToSend: true, dataSetReady: true, dataCarrierDetect: true, ringIndicator: false }),
      });
      Object.defineProperty(navigator, "serial", { configurable: true, value: { requestPort: async () => (P.asked++, port), getPorts: async () => [] } });
      __bh.obc.openConsole();
      return 1;
    })()`);
    expect(await sh("obc-craft panel", false)).toContain("no panel");
    await app.click('[data-testid="obc-options-toggle"]');
    await app.click('[data-testid="obc-mgr-tab-system"]');
    await app.click('[data-testid="obc-serial"]');
    await app.waitFor(`/2341:0043/.test(document.querySelector('[data-testid="obc-serial-status"]').textContent)`, 5_000);
    expect(await app.js<number>("window.__panel.asked")).toBe(1);
    await app.js(`(__bh.obc.openTab({ title: "panel", cmd: "obc-craft panel" }), 1)`);
    await app.waitFor("/KERR craft=ec130 .* cmd=1/.test(window.__panel.got)", 15_000);
    expect(await app.js<number>("window.__panel.baud")).toBe(115200);
    await app.js(`(window.__panel.send("do hdg 300\\nformat c:\\ndo warp_nine\\n"), 1)`);
    await app.waitFor("/OK /.test(window.__panel.got) && /NO /.test(window.__panel.got)", 10_000);
    console.log(`  the panel read: ${await app.js<string>("(window.__panel.got.match(/(OK|NO) [^\\r\\n]+/g) ?? []).join(' | ')")}`);
    await app.waitFor("__bh.obc.telemetry().helicopter?.ap_heading_deg === 300", 5_000);
    await app.shot(`${OUT}/panel.png`);
    // (let go: the program ends, the port is closed)
    await app.click('[data-testid="obc-serial"]');
    await app.waitFor("window.__panel.send === null", 10_000);
    await app.js("(__bh.obc.closeConsole(), 1)");
    await app.stepDone("un clic, un ordre");
  }, 90_000);

  for (const [v, title] of [
    ["lander", "le Lander"],
    ["endurance", "l'Endurance"],
  ] as const)
    test(`the ${v}: read, an attitude held on the computer's order, its page in the cabin`, async () => {
      await app.step(title);
      await app.js(`(__bh.obc.closeConsole(), Object.assign(__bh.settings, { vessel: "${v}", shipMount: "cockpit" }), __bh.refresh(), 1)`);
      await app.waitFor(`__bh.fleet.active === "${v}"`, 60_000);
      await app.js(`(__bh.game.orbit("earth", { altKm: 400, inc: 28.5, nu: 0 }), __bh.refresh(), 1)`);
      await app.waitFor("Math.abs(__bh.camera.geoNow().alt - 400000) < 25000", 15_000);
      const t = await guest();
      expect([t.vessel_id, t.vessel_kind, t.activity, t.commands]).toEqual([v, "spacecraft", "flight", true]);
      expect([!!t.space, t.shuttle, t.helicopter]).toEqual([true, null, null]);
      await sh("obc-craft do prograde");
      expect(await app.js<string>("__bh.camera.pilot.hold")).toBe("prograde");
      const at = await app.js<{ ok: boolean; msg: string }>(`__bh.obc.routeToCockpit("craft")`);
      expect(at.ok, at.msg).toBe(true);
      await app.js(`(__bh.obc.cockpitKey("tui"), 1)`);
      await app.waitFor(`/ORDERS/i.test(__bh.obc.readScreen().join("\\n"))`, 15_000);
      // (its page drawn on the cabin's third display: its touch keys are there, and work)
      await app.waitFor(`__bh.cockpitScreens.actAt(2, 0.12, 0.97)?.kind === "obc"`, 15_000);
      await Bun.sleep(1200);
      await app.shot(`${OUT}/${v}-console.png`);
      const url = await app.js<string>(`(async () => { const c = new OffscreenCanvas(512, 512);
        c.getContext("2d").drawImage(__bh.cockpitScreens.canvas, 1024, 0, 512, 512, 0, 0, 512, 512); const b = await c.convertToBlob();
        return new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); }); })()`);
      await Bun.write(`${OUT}/${v}-console-display.png`, Buffer.from(url.split(",")[1]!, "base64"));
      await app.js(`(__bh.obc.write("q"), 1)`);
      await app.press("Backspace");
      expect(await app.js<string>("__bh.camera.pilot.hold")).toBe("none");
      expect(await sh("obc-craft do prograde", false)).toContain("Backspace");
      // (a program asks the terminal where its cursor is: xterm answers it, and Backspace still holds — 28 Dec 2026)
      await app.js(`(__bh.obc.openConsole(), __bh.obc.write("printf '\\\\033[6n'\\n", "terminal"), 1)`);
      await Bun.sleep(800);
      expect(await sh("obc-craft do prograde", false)).toContain("Backspace");
      // (his own key in the terminal gives them back)
      await app.js("([...document.querySelectorAll('.xterm-helper-textarea')].find((e) => e.offsetParent)?.focus(), 1)");
      await app.press("Enter");
      await sh("obc-craft do prograde");
      expect(await app.js<string>("__bh.camera.pilot.hold")).toBe("prograde");
      await app.js("(__bh.obc.closeConsole(), 1)");
      await app.stepDone("lu, commandé, coupé, à l'écran");
    }, 180_000);

  test("the A320's tablet: a real click starts a program, another puts the computer on the lower ECAM", async () => {
    await app.step("la tablette de l'A320");
    await app.js("(__bh.obc.closeConsole(), 1)");
    await app.js(`(() => { Object.assign(__bh.settings, { vessel: "a320", a320Start: "ready" }); __bh.refresh(); __bh.game.lineUp("Paris – Le Bourget");
      __bh.settings.shipMount = "cockpit"; __bh.refresh(); return 1; })()`);
    await app.waitFor(`__bh.fleet.active === "a320" && !!__bh.renderer.ship.deckMats`, 60_000);
    await app.press("KeyM");
    // (the tablet put away at first for a craft of the air — PLAN-CARTES-AAA C8)
    if (await app.js<boolean>(`!!document.querySelector(".fl-root.tab-off")`)) await app.click("[data-testid=map-tablet]");
    await app.click("[data-testid=tablet-systems]");
    await app.waitFor(`!!document.querySelector("[data-testid=a320-obc-ils]")`, 10_000);
    await app.click("[data-testid=a320-obc-ils]");
    await app.waitFor(`__bh.obc.status().activeScript === "obc-ils"`, 10_000);
    await app.click("[data-testid=a320-obc-lecam]");
    await app.waitFor(`__bh.camera.a320Props["ecam/sd-page"] === "obcPage"`, 10_000);
    await app.shot(`${OUT}/a320-tablet.png`);
    await app.press("KeyM");
    await app.stepDone("programme lancé, page sur l'ECAM");
  }, 120_000);

  test("the drone: armed from Linux; no cockpit, said so", async () => {
    await app.step("le drone");
    await app.js("(__bh.drone.fly(), 1)");
    await app.waitFor(`__bh.fleet.active === "drone"`, 30_000);
    // (its five seconds of power-up: refused, said why)
    expect(await sh("obc-craft do arm", false)).toMatch(/refused/);
    await sh("obc-craft do disarm");
    await app.waitFor(`__bh.obc.telemetry().drone?.arming_disabled === ""`, 15_000);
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
