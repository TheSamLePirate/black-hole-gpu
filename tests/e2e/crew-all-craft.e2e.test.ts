import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { CrewFrame } from "./lib/crew";

// contract — The crew's console follows every craft (docs/PLAN-CREW-TOUS-APPAREILS.md): Ana's page in a room, a console (/crew/) joined as
// her engineer in a frame of the same page, on a tablet's size then a phone's. She takes each craft in turn; the console's buttons are
// pressed by real mouse events:
//   1 the H145 at rest then flown at 45 m/s: its own console (rotor, torque, engines), its true speed, no aeroplane's alarm nor panel; an
//     engine lost: its alarm in the console's language;
//   2 the EC130 (one engine), the drone (its pack, its mode);
//   3 the F-35 at rest: its autopilot's panel, not a spacecraft's;
//   4 the Shuttle in orbit: a Freon pump lost, its checklist ticked and its action given from the console, fixed aboard.
// Shots in remote-results/crew-all/. Duration: ~2 min on this Mac.
const OUT = "remote-results/crew-all";

describe.skipIf(!E2E)("crew — every craft its console", () => {
  let app: App;
  let crew: CrewFrame;
  const own = (js: string) => crew.w(`(() => { const s = __crew.model.own()?.snapshot; return s ? (${js}) : null; })()`);
  const views = () => crew.js<string[]>(`[...document.querySelectorAll('#views button[data-view]')].map((b) => b.dataset.view)`);
  const alerts = () => crew.js<string>(`document.querySelector('#alerts').textContent`);
  const panel = () => crew.js<string>(`document.querySelector('#mcp').hidden ? "" : document.querySelector('#mcp').dataset.kind`);
  const tile = (k: string) => crew.js<string>(`document.querySelector('#metrics [data-key=${k}] strong')?.textContent ?? ""`);
  /** a view opened by its button, its first frames drawn, a picture */
  const show = async (view: string, name: string) => {
    await crew.click(`#views [data-view="${view}"]`);
    await Bun.sleep(700);
    await app.shot(`${OUT}/${name}.png`);
  };
  const heli = async (kind: "h145" | "ec130") => {
    expect(await app.js<string | null>(`__bh.heli.fly("${kind}")`)).toBeNull();
    await app.waitFor(`__bh.fleet.active === "${kind}" && !!__bh.camera.heliNow()`, 30_000);
    await app.waitFor(own(`s.craft?.id === "${kind}" && !!s.heli`), 15_000);
    await app.waitFor(crew.w(`document.body.dataset.profile === "heli"`), 5000);
  };

  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1600, height: 1000, hash: "scene=game:interstellar", tiles: false });
    app.steps(["la salle", "H145 au sol", "H145 en vol", "un moteur perdu", "EC130", "drone", "F-35 au sol", "navette", "téléphone"]);
    await app.step("la salle");
    await app.waitFor("__bh.camera.piloting", 120_000);
    await app.js(`(Object.assign(__bh.settings, { vessel: "h145", weather: "fair", wind: 0 }), __bh.net.setName("Ana"), 1)`);
    await app.waitFor(`__bh.fleet.active === "h145"`, 60_000);
    await app.js(`__bh.net.create("Crew")`);
    await app.waitFor(`!!__bh.net.net?.room`, 20_000);
    crew = new CrewFrame(app);
    await crew.open(await app.js<string>(`__bh.net.net.room.code`), "Zoé ING", { w: 1180, h: 820 });
    await app.waitFor(own("!!s.craft"), 30_000);
    // (its turn at Chrome waited for here too: another session's long test before it)
  }, 1_500_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("the H145: at rest, flown, an engine lost", async () => {
    await app.step("H145 au sol");
    await heli("h145");
    await app.waitFor(`__bh.camera.heliNow().onGround`, 30_000);
    const v = await views();
    console.log(`  ses vues : ${v.join(" ")}`);
    expect(v).not.toContain("orbit");
    expect(v).not.toContain("radar");
    await Bun.sleep(600);
    expect(await alerts()).toBe("");
    await show("schematic", "1-h145-sol");
    // (its own panel, no aeroplane's: tests/e2e/crew-heli.e2e.test.ts presses it)
    expect(await panel()).toBe("craft");

    await app.step("H145 en vol");
    const at = await app.js<{ lat: number; lon: number }>(`(({ lat, lon }) => ({ lat, lon }))(__bh.camera.heliNow())`);
    const why = await app.js<string | null>(`__bh.heli.air({ lat: ${at.lat}, lon: ${at.lon}, h: 500, hdg: 90, speed: 45 })`);
    expect(why).toBeNull();
    await app.waitFor(own("s.heli.air > 35 && !s.heli.onGround"), 15_000);
    // (the tiles: a quarter second after the measures)
    await Bun.sleep(1200);
    const air = await app.js<number>(`__bh.camera.heliNow().air`);
    const speed = Number((await tile("speed")).replace(",", "."));
    console.log(`  vitesse air ${air.toFixed(1)} m/s, à la tablette ${speed}`);
    expect(Math.abs(speed - air)).toBeLessThan(4);
    // (its flight's path, not a free fall's: no impact ahead)
    expect(await app.js<unknown>(own("s.next ?? null"))).toBeNull();
    await show("schematic", "2-h145-machine");
    await show("pfd", "3-h145-pfd");
    expect(await panel()).toBe("craft");
    expect(await crew.js<boolean>(`!document.querySelector("#mcp-ath, #jet-gear")`)).toBe(true);
    await show("nd", "4-h145-nd");

    await app.step("un moteur perdu");
    await app.js(`(__bh.heli.fail("engine1"), 1)`);
    await app.waitFor(crew.w(`/MOTEUR/.test(document.querySelector('#alerts').textContent)`), 15_000);
    console.log(`  alarmes : ${await alerts()}`);
    expect(await alerts()).not.toMatch(/PULL|ENGINE/);
    await show("schematic", "5-h145-moteur");
    // (the console in English: the alarm's words with it)
    await crew.click("#lang-button");
    await app.waitFor(crew.w(`/ENGINE/i.test(document.querySelector('#alerts').textContent)`), 5000);
    await crew.click("#lang-button");
  }, 180_000);

  test("the EC130, the drone", async () => {
    await app.step("EC130");
    await heli("ec130");
    await show("schematic", "6-ec130");
    await app.step("drone");
    expect(await app.js<string | null>(`__bh.drone.fly()`)).toBeNull();
    await app.waitFor(own(`s.craft?.id === "drone" && !!s.drone`), 20_000);
    await app.waitFor(crew.w(`document.body.dataset.profile === "drone"`), 5000);
    expect(await alerts()).not.toMatch(/PULL/);
    // (its own panel — L4 —, never a spacecraft's nor an aeroplane's)
    await app.waitFor(crew.w(`!!__crew.views.part`), 8000);
    expect(await panel()).toBe("craft");
    await show("schematic", "7-drone");
    await show("pfd", "8-drone-pfd");
  }, 120_000);

  test("the F-35 at rest: its autopilot's panel under its flight display", async () => {
    await app.step("F-35 au sol");
    await app.js(`(__bh.settings.vessel = "f35", __bh.touch(), 1)`);
    await app.waitFor(own(`s.craft?.id === "f35"`), 30_000);
    await app.waitFor(crew.w(`document.body.dataset.profile === "jet"`), 5000);
    await show("pfd", "9-f35-sol");
    expect(await panel()).toBe("jet");
  }, 90_000);

  test("the Shuttle in orbit: a Freon pump lost, its checklist and its action from the console", async () => {
    await app.step("navette");
    await app.js(`(__bh.settings.vessel = "shuttle", __bh.touch(), 1)`);
    await app.waitFor(`__bh.fleet.active === "shuttle"`, 60_000);
    await app.js(`(__bh.game.orbit("earth", { altKm: 340, inc: 28.5, nu: 0 }), 1)`);
    await app.waitFor(own(`s.craft?.id === "shuttle" && s.craft.status === "orbit"`), 30_000);
    await app.waitFor(crew.w(`document.querySelector('#mcp').dataset.kind === "space"`), 5000);
    await app.js(`(__bh.camera.systemsFail("freon"), 1)`);
    await app.waitFor(crew.d(`querySelector('#sys-fix-freon') !== null`), 10_000);
    const n = await crew.js<number>(`document.querySelectorAll('[data-testid^="sys-step-freon-"]').length`);
    expect(n).toBeGreaterThan(0);
    await crew.openPop("#sys-fix-freon");
    for (let k = 0; k < n; k++) {
      await crew.click(`[data-testid="sys-step-freon-${k}"]`);
      await app.waitFor(own(`s.sysx.failures[0]?.ticks?.includes(${k})`), 8000);
      if (k < n - 1) await crew.openPop("#sys-fix-freon");
    }
    await app.shot(`${OUT}/10-navette-checklist.png`);
    await crew.openPop("#sys-fix-freon");
    const r = await crew.order("#sys-fix-freon");
    console.log(`  ${JSON.stringify(r)}`);
    expect(r.ok).toBe(true);
    await app.waitFor(`__bh.camera.systemsInfo().failures.length === 0`, 15_000);
    await app.waitFor(own("s.sysx.failures.length === 0"), 8000);
  }, 180_000);

  test("the pilot a spectator of his own craft: still told; no craft flown any more: said in words", async () => {
    await app.step("spectateur");
    await app.js(`(document.querySelector('#crew-frame').blur(), document.body.focus(), 1)`);
    await app.press("F3");
    await app.waitFor(`__bh.camera.spectating`, 10_000);
    const craft = await app.js<string>("__bh.fleet.active");
    const t0 = await app.js<number>(own("s.t"));
    await app.waitFor(own(`s.t > ${t0} && s.craft?.id === "${craft}"`), 8000);
    await Bun.sleep(3500);
    // (live: neither old nor silent)
    expect(await crew.js<boolean>(`document.getElementById("freshness").classList.contains("stale")`)).toBeFalse();
    await app.press("F1");
    await app.waitFor(`!__bh.camera.spectating`, 10_000);
    await app.js(`(__bh.settings.ship = false, __bh.touch(), 1)`);
    const say = `document.getElementById("freshness").textContent`;
    await Bun.sleep(6000);
    console.log(
      `  ${await crew.js<string>(say)} — ${await app.js<string>(`JSON.stringify({ ship: __bh.settings.ship, piloting: __bh.camera.piloting, spectating: __bh.camera.spectating, hidden: document.hidden })`)}`,
    );
    await app.waitFor(crew.w(`/appareil laissé|appareil quitté|n’envoie rien/.test(${say})`), 25_000);
    console.log(`  ${await crew.js<string>(say)}`);
    await app.shot(`${OUT}/10b-sans-appareil.png`);
    await app.js(`(__bh.settings.ship = true, __bh.touch(), 1)`);
    await app.waitFor(crew.w(`/direct|différées/.test(${say})`), 15_000);
  }, 90_000);

  test("on a phone: the H145's console fits, nothing past its width", async () => {
    await app.step("téléphone");
    await app.js(
      `(() => { const f = document.querySelector('#crew-frame'); f.style.width = '390px'; f.style.height = '844px'; return 1; })()`,
    );
    await heli("h145");
    await show("schematic", "11-telephone-machine");
    await show("pfd", "12-telephone-pfd");
    expect(await crew.js<number>(`document.documentElement.scrollWidth - innerWidth`)).toBeLessThanOrEqual(0);
    expect(app.cdp.errors).toEqual([]);
  }, 90_000);
});
