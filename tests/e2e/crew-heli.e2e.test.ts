import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { CrewFrame } from "./lib/crew";

// contract — A helicopter worked from the crew's console (docs/PLAN-CREW-TOUS-APPAREILS.md L2), on the real simulator: Ana's H145 in a room,
// her winchman's tablet in a frame of the same page. Every order by a real press of the console's own buttons, judged by the helicopter:
//   1 on the ground: taken off by itself, then steadied; an exercise asked: its task on the tablet;
//   2 in the hover (the « Stationnaire » view): the hoist down, stopped, up; the searchlight, the doors; a crate hooked, let go by a press
//     held; the floats armed;
//   3 cruising: a height, a heading and a speed turned on its selectors, one let go; a place touched on the map, flown to; steadied;
//   4 its machine: engine 2 cut and started, its fire handle; its help and its protections;
//   5 on a phone: the same panel within its width.
// Shots in remote-results/crew-heli/. Duration: ~2 min on this Mac.
const OUT = "remote-results/crew-heli";

describe.skipIf(!E2E)("crew — a helicopter worked from the console", () => {
  let app: App;
  let crew: CrewFrame;
  const own = (js: string) => crew.w(`(() => { const s = __crew.model.own()?.snapshot; return s?.heli ? (${js}) : null; })()`);
  const now = "__bh.camera.heliNow()";
  const shot = (name: string) => app.shot(`${OUT}/${name}.png`);
  const view = async (v: string) => {
    await crew.click(`#views [data-view="${v}"]`);
    await Bun.sleep(500);
  };
  /** an order by its button (its box opened if folded): done, told by the pilot's game */
  const order = async (sel: string, ok = true) => {
    await crew.openPop(sel);
    const r = await crew.order(sel);
    console.log(`  ${r.ok ? "✓" : "✗"} ${r.what} — ${r.msg}`);
    expect(r.ok).toBe(ok);
    return r;
  };
  const hold = async (sel: string) => {
    await crew.openPop(sel);
    const r = await crew.held(sel);
    console.log(`  ${r.ok ? "✓" : "✗"} ${r.what} — ${r.msg}`);
    expect(r.ok).toBe(true);
  };
  const of = (group: string, k: number) => `#mcp [aria-label="${group}"] button:nth-of-type(${k})`;
  /** in the air `up` over the ground here (asked over the ellipsoid: the sea's height apart, set right by its own height) */
  const air = async (up: number, speed: number) => {
    const at = await app.js<{ lat: number; lon: number; g: number }>(
      `(() => { const h = ${now}; return { lat: h.lat, lon: h.lon, g: __bh.camera.geoNow().alt - h.agl }; })()`,
    );
    let h = at.g + up;
    for (let k = 0; k < 2; k++) {
      expect(
        await app.js<string | null>(`__bh.heli.air({ lat: ${at.lat}, lon: ${at.lon}, h: ${h}, hdg: 90, speed: ${speed} })`),
      ).toBeNull();
      await Bun.sleep(150);
      h += up - (await app.js<number>(`${now}.agl`));
    }
    await app.waitFor(own("!s.heli.onGround"), 15_000);
    console.log(`  à ${(await app.js<number>(`${now}.agl`)).toFixed(0)} m du sol`);
  };

  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1600, height: 1000, hash: "scene=game:interstellar", tiles: false });
    app.steps(["la salle", "au sol", "en stationnaire", "en croisière", "la machine", "téléphone"]);
    await app.step("la salle");
    await app.waitFor("__bh.camera.piloting", 120_000);
    await app.js(`(Object.assign(__bh.settings, { vessel: "h145", weather: "fair", wind: 0 }), __bh.net.setName("Ana"), 1)`);
    await app.waitFor(`__bh.fleet.active === "h145"`, 60_000);
    expect(await app.js<string | null>(`__bh.heli.fly("h145")`)).toBeNull();
    await app.waitFor(`!!${now}?.onGround`, 60_000);
    await app.js(`__bh.net.create("Secours")`);
    await app.waitFor(`!!__bh.net.net?.room`, 20_000);
    crew = new CrewFrame(app);
    await crew.open(await app.js<string>(`__bh.net.net.room.code`), "Zoé", { w: 1180, h: 820 });
    await app.waitFor(own("true"), 30_000);
    await app.waitFor(crew.w(`document.querySelector("#mcp").dataset.kind === "craft" || !!__crew.views.part`), 10_000);
  }, 1_500_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("on the ground: taken off by itself, steadied; an exercise shown", async () => {
    await app.step("au sol");
    await view("pfd");
    // (the ground under it still loading: the game says so, and the console with it)
    const until = Date.now() + 60_000;
    for (;;) {
      await crew.openPop("#heli-takeoff");
      const r = await crew.order("#heli-takeoff");
      console.log(`  ${r.ok ? "✓" : "✗"} ${r.what} — ${r.msg}`);
      if (r.ok) break;
      expect(r.msg).toMatch(/attend que le sol/);
      expect(Date.now()).toBeLessThan(until);
      await Bun.sleep(1500);
    }
    await app.waitFor(`!${now}.onGround && ${now}.agl > 5`, 40_000);
    await shot("1-decolle");
    await order("#heli-recover");
    // (refused in words, never a silent « ✓ »: no ship about)
    const no = await order("#heli-ship", false);
    expect(no.msg.length).toBeGreaterThan(3);
  }, 120_000);

  test("in the hover: the hoist, the light, the doors, the hook, the floats", async () => {
    await app.step("en stationnaire");
    await air(40, 0);
    await view("hover");
    await order("#heli-hoist-out");
    await app.waitFor(`(${now}.line?.length ?? 0) > 6`, 30_000);
    await app.waitFor(own(`s.heli.line?.from === "hoist" && s.heli.line.length > 5`), 5000);
    await order("#heli-hoist-stop");
    await shot("2-treuil");
    await order("#heli-hoist-in");
    await app.waitFor(`!${now}.line`, 60_000);
    await order(of("Projecteur", 1));
    await order(of("Portes", 1));
    await app.waitFor(own("s.heli.search && s.heli.doors > 0.5"), 15_000);
    // (the hook: still, under 15 m — its refusal higher in the game's own words)
    expect((await order("#heli-hook-crate", false)).msg).toMatch(/sous 15 m/);
    await air(10, 0);
    await order("#heli-hook-crate");
    await app.waitFor(own(`s.heli.line?.from === "hook"`), 8000);
    await Bun.sleep(700);
    await shot("3-crochet");
    await hold("#heli-hook-drop");
    await order(of("Flotteurs", 1));
    await app.waitFor(own("s.heli.armed"), 8000);
  }, 180_000);

  test("cruising: its selectors, a place touched on the map", async () => {
    await app.step("en croisière");
    await air(400, 40);
    await view("pfd");
    await crew.click("#heli-alt-inc");
    await crew.click("#heli-alt-inc");
    await app.waitFor(`${now}.ap?.alt != null`, 8000);
    await crew.click("#heli-hdg-inc");
    await app.waitFor(`${now}.ap?.hdg != null`, 8000);
    await crew.click("#heli-spd-free");
    await app.waitFor(`${now}.ap?.ias != null`, 8000);
    await app.waitFor(own("s.heli.ap?.alt != null && s.heli.ap.hdg != null && s.heli.ap.ias != null"), 5000);
    await Bun.sleep(500);
    await shot("4-pilote-auto");
    await crew.click("#heli-hdg-free");
    await app.waitFor(`${now}.ap?.hdg == null && ${now}.ap?.alt != null`, 8000);
    await view("map");
    await crew.clickAt("#instruments", 0.62, 0.42);
    await app.waitFor(crew.d(`querySelector("#ctx-heli-go") !== null`), 5000);
    await shot("5-carte");
    const r = await crew.order("#ctx-heli-go");
    console.log(`  ${r.what} — ${r.msg}`);
    expect(r.ok).toBe(true);
    await app.waitFor(`!!${now}.go`, 5000);
    await order("#heli-recover");
  }, 150_000);

  test("its machine: an engine, its fire handle, a switch; its help, its protections", async () => {
    await app.step("la machine");
    await air(500, 40);
    await view("schematic");
    await order(of("Turbine 2", 2));
    await app.waitFor(own("!s.heli.engines[1]"), 10_000);
    await shot("6-turbine-coupee");
    await order(of("Turbine 2", 1));
    await app.waitFor(own("s.heli.engines[1]"), 60_000);
    await order(of("Coupe-feu 1", 1));
    await app.waitFor(own("s.heli.sys.emer[0]"), 8000);
    await order(of("Coupe-feu 1", 2));
    const n = await crew.js<number>(`document.querySelectorAll("#mcp .heli-switch").length`);
    console.log(`  ${n} interrupteurs`);
    expect(n).toBeGreaterThan(5);
    await order(of("Commandes", 2));
    await app.waitFor(own(`s.heli.mode === "att"`), 8000);
    await order(of("Commandes", 1));
    await order(of("Protections", 2));
    await app.waitFor(own("!s.heli.guard"), 8000);
    await order(of("Protections", 1));
    const id = await crew.js<string>(`document.querySelector("#mcp .heli-task").id`);
    await order(`#${id}`);
    await app.waitFor(own(`s.heli.task && "heli-task-" + s.heli.task.id === ${JSON.stringify(id)}`), 15_000);
    await view("hover");
    expect(await crew.js<string>(`document.querySelector("#views .active").dataset.view`)).toBe("hover");
    await shot("7-exercice");
    await order("#heli-task-stop");
  }, 180_000);

  test("on a phone: the panel within its width", async () => {
    await app.step("téléphone");
    await app.js(
      `(() => { const f = document.querySelector('#crew-frame'); f.style.width = '390px'; f.style.height = '844px'; return 1; })()`,
    );
    await air(60, 0);
    await view("hover");
    await shot("8-telephone");
    await crew.openPop("#heli-hoist-out");
    await shot("9-telephone-travail");
    await order("#heli-hoist-out");
    expect(await crew.js<number>(`document.documentElement.scrollWidth - innerWidth`)).toBeLessThanOrEqual(0);
    expect(app.cdp.errors).toEqual([]);
  }, 90_000);
});
