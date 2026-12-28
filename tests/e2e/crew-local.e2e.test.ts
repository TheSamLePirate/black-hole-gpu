import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { CrewFrame } from "./lib/crew";

// contract — A drone's spotter and a pilot on foot at the crew's console (docs/PLAN-CREW-TOUS-APPAREILS.md L4), on the real simulator: Ana's
// FPV drone in a room, a tablet in a frame of the same page, every order by a real press judged by the drone:
//   1 armed by a press held, its mode, disarmed; a race taken from the list, its place on the goggles' page; left; a lesson;
//   2 a camera drone: its modes, its camera tilted;
//   3 the Ranger landed, Ana out on foot: the console follows her — her place, her craft's way —, back aboard by its button at the door;
//   4 the drone's page on a phone.
// Shots in remote-results/crew-local/. Duration: ~2 min on this Mac.
const OUT = "remote-results/crew-local";

describe.skipIf(!E2E)("crew — a drone, a pilot on foot", () => {
  let app: App;
  let crew: CrewFrame;
  const own = (js: string) => crew.w(`(() => { const s = __crew.model.own()?.snapshot; return s ? (${js}) : null; })()`);
  const shot = (name: string) => app.shot(`${OUT}/${name}.png`);
  const view = async (v: string) => {
    await crew.click(`#views [data-view="${v}"]`);
    await Bun.sleep(600);
    expect(await crew.js<string>(`document.querySelector("#views .active").dataset.view`)).toBe(v);
  };
  const said = (r: { ok: boolean; what: string; msg: string }, sel: string, ok: boolean) => {
    console.log(`  ${r.ok ? "✓" : "✗"} ${r.what} — ${r.msg}`);
    expect([sel, r.ok]).toEqual([sel, ok]);
    return r;
  };
  const order = async (sel: string, ok = true) => (await crew.openPop(sel), said(await crew.order(sel), sel, ok));
  const hold = async (sel: string, ok = true) => (await crew.openPop(sel), said(await crew.held(sel), sel, ok));
  const of = (group: string, k: number) => `#mcp [aria-label="${group}"] button:nth-of-type(${k})`;

  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1600, height: 1000, hash: "scene=game:interstellar", tiles: false });
    app.steps(["la salle", "drone de course", "drone photo", "à pied", "téléphone"]);
    await app.step("la salle");
    await app.waitFor("__bh.camera.piloting", 120_000);
    await app.js(`(Object.assign(__bh.settings, { vessel: "h145", weather: "fair", wind: 0 }), __bh.net.setName("Ana"), 1)`);
    await app.waitFor(`__bh.fleet.active === "h145" && !!__bh.camera.heliNow()`, 60_000);
    await app.js(`__bh.net.create("Drone")`);
    await app.waitFor(`!!__bh.net.net?.room`, 20_000);
    crew = new CrewFrame(app);
    await crew.open(await app.js<string>(`__bh.net.net.room.code`), "Zoé", { w: 1180, h: 820 });
    await app.waitFor(own("true"), 30_000);
  }, 1_500_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("an FPV drone: armed, its mode, a race, a lesson", async () => {
    await app.step("drone de course");
    // (the ground under it read first: the game says when it is not)
    const until = Date.now() + 60_000;
    for (let why = await app.js<string | null>(`__bh.drone.fly()`); why; why = await app.js<string | null>(`__bh.drone.fly()`)) {
      expect(Date.now()).toBeLessThan(until);
      await Bun.sleep(1500);
    }
    await app.waitFor(own(`s.craft?.id === "drone" && !!s.drx`), 20_000);
    await app.waitFor(crew.w(`document.body.dataset.profile === "drone" && !!__crew.views.part`), 8000);
    await view("osd");
    await shot("1-desarme");
    await app.waitFor(own("!s.drone.why.length"), 20_000);
    await hold("#dr-arm");
    await app.waitFor(own("s.drone.armed"), 8000);
    await Bun.sleep(800);
    await shot("2-arme");
    await order("#dr-disarm");
    await order(of("Mode", 3));
    await app.waitFor(own(`s.drx.asked === "acro"`), 8000);
    await order(of("Mode", 1));
    await view("schematic");
    await shot("3-systemes");
    await order("#dr-race-bourget");
    await app.waitFor(own(`s.drx.race?.id === "bourget"`), 20_000);
    await view("osd");
    await Bun.sleep(1500);
    await shot("4-course");
    // (the race left: the list open under the finger does not move — « Leave the race » gone, it went up and the lesson beside the one
    // pressed began, on kerr-mini, 28 Dec 2026)
    const place = () => crew.js<number>(`Math.round(document.querySelector("#dr-lesson-hover").getBoundingClientRect().top)`);
    await crew.openPop("#dr-race-stop");
    const before = await place();
    await order("#dr-race-stop");
    await app.waitFor(own("!s.drx.race"), 8000);
    await Bun.sleep(700);
    expect([await crew.js<boolean>(`document.querySelector("#dr-race-stop").inert`), await place()]).toEqual([true, before]);
    await order("#dr-lesson-hover");
    await app.waitFor(own(`s.drx.lesson?.id === "hover"`), 20_000);
    await shot("5-lecon");
    await order("#dr-lesson-stop");
  }, 180_000);

  test("a camera drone: its modes, its camera", async () => {
    await app.step("drone photo");
    await app.js(`(__bh.settings.dronePreset = "photo-250", __bh.touch?.(), 1)`);
    await hold("#dr-relaunch");
    await app.waitFor(own("!!s.drx.photo"), 20_000);
    await app.waitFor(crew.w(`!!document.querySelector('#mcp [aria-label="Caméra"]')`), 8000);
    await order(of("Caméra", 3));
    await app.waitFor(own("Math.abs(s.drx.photo.tilt + 60) < 2"), 8000);
    await order(of("Mode", 3));
    await app.waitFor(own(`s.drx.asked === "sport"`), 8000);
    await view("schematic");
    await shot("6-photo");
  }, 120_000);

  test("on foot: his place and his craft's way; back aboard", async () => {
    await app.step("à pied");
    await app.js(`(__bh.settings.vessel = "ranger", __bh.touch?.(), 1)`);
    await app.waitFor(`__bh.fleet.active === "ranger"`, 60_000);
    await app.js(`(__bh.game.lineUp("Edwards"), 1)`);
    await app.waitFor(`!!(__bh.camera.ourLanded || __bh.camera.landed)`, 60_000);
    await Bun.sleep(1500);
    const why = await app.js<string | null>(`__bh.camera.character.disembark()`);
    expect(why).toBeNull();
    await app.waitFor(own(`s.craft?.id === "walker" && !!s.foot`), 15_000);
    await app.waitFor(crew.w(`document.body.dataset.profile === "foot" && !!__crew.views.part`), 8000);
    await view("walk");
    // (his place is his craft's, some metres off)
    const d = await app.js<{ dist: number; lat: number; lon: number }>(own("({ dist: s.foot.dist, lat: s.geo.lat, lon: s.geo.lon })"));
    const g = await app.js<{ lat: number; lon: number }>(`(({ lat, lon }) => ({ lat, lon }))(__bh.camera.geoNow())`);
    console.log(
      `  à ${d.dist} m de la porte ; ${d.lat.toFixed(5)}, ${d.lon.toFixed(5)} — son appareil ${g.lat.toFixed(5)}, ${g.lon.toFixed(5)}`,
    );
    expect(Math.hypot(d.lat - g.lat, (d.lon - g.lon) * Math.cos((g.lat * Math.PI) / 180)) * 111_000).toBeLessThan(60);
    await app.js(`(__bh.camera.character.move(1, 0, 5, true), 1)`);
    await app.waitFor(own(`s.foot.dist > ${d.dist + 5}`), 20_000);
    await shot("7-a-pied");
    if ((await app.js<number>(own("s.foot.dist"))) > 3) expect((await order("#foot-board", false)).msg).toMatch(/3 m/);
    // (turned back to its door: the game's own way in, then its button)
    await app.js(`(__bh.camera.character.stop(), __bh.camera.character.disembark(), 1)`);
    await app.waitFor(own("s.foot?.dist < 3"), 15_000);
    await order("#foot-board");
    await app.waitFor(crew.w(`document.body.dataset.profile === "space"`), 15_000);
  }, 180_000);

  test("the drone's page on a phone", async () => {
    await app.step("téléphone");
    await app.js(
      `(() => { const f = document.querySelector('#crew-frame'); f.style.width = '390px'; f.style.height = '844px'; return 1; })()`,
    );
    await app.js(`(__bh.settings.vessel = "h145", __bh.touch?.(), 1)`);
    await app.waitFor(`__bh.fleet.active === "h145"`, 60_000);
    await app.js(`(__bh.settings.dronePreset = "fpv5-freestyle", 1)`);
    const until = Date.now() + 60_000;
    while (await app.js<string | null>(`__bh.drone.fly()`)) {
      expect(Date.now()).toBeLessThan(until);
      await Bun.sleep(1500);
    }
    await app.waitFor(crew.w(`document.body.dataset.profile === "drone" && !!__crew.views.part`), 15_000);
    await view("osd");
    await shot("8-telephone");
    expect(await crew.js<number>(`document.documentElement.scrollWidth - innerWidth`)).toBeLessThanOrEqual(0);
    expect(app.cdp.errors).toEqual([]);
  }, 150_000);
});
