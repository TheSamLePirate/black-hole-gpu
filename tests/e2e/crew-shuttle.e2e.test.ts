import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { CrewFrame } from "./lib/crew";

// contract — The Space Shuttle worked from the crew's console (docs/PLAN-CREW-TOUS-APPAREILS.md L3), on the real simulator: Ana's Shuttle in a
// room, her engineer's tablet in a frame of the same page. Every order by a real press of the console's own buttons, judged by the Shuttle:
//   1 under Hubble: the ship brought near and stopped, the arm's brakes, a monitor's camera; its systems: a switch, the engines a burn uses,
//     the orbital autopilot;
//   2 home by itself: the entry's page while it waits for its burn; let go;
//   3 on pad 39A set down from the console: the count from T−0:31, held, resumed, the lift-off, the climb's page (its clock, its height, the
//     graph), an abort refused in words while the boosters burn;
//   4 on a phone: the launch's page scrolls, nothing past its width.
// Shots in remote-results/crew-shuttle/. Duration: ~4 min on this Mac.
const OUT = "remote-results/crew-shuttle";

describe.skipIf(!E2E)("crew — the Space Shuttle worked from the console", () => {
  let app: App;
  let crew: CrewFrame;
  const own = (js: string) => crew.w(`(() => { const s = __crew.model.own()?.snapshot; return s?.sts ? (${js}) : null; })()`);
  const shot = (name: string) => app.shot(`${OUT}/${name}.png`);
  const view = async (v: string) => {
    await crew.click(`#views [data-view="${v}"]`);
    await Bun.sleep(600);
    expect(await crew.js<string>(`document.querySelector("#views .active").dataset.view`)).toBe(v);
  };
  const said = (r: { ok: boolean; what: string; msg: string }) => (console.log(`  ${r.ok ? "✓" : "✗"} ${r.what} — ${r.msg}`), r);
  const order = async (sel: string, ok = true) => {
    await crew.openPop(sel);
    const r = said(await crew.order(sel));
    expect([sel, r.ok]).toEqual([sel, ok]);
    return r;
  };
  const hold = async (sel: string, ok = true) => {
    await crew.openPop(sel);
    const r = said(await crew.held(sel));
    expect([sel, r.ok]).toEqual([sel, ok]);
    return r;
  };
  const of = (group: string, k: number) => `#mcp [aria-label="${group}"] button:nth-of-type(${k})`;

  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({
      ...{ width: 1600, height: 1000, tiles: false },
      hash: `scene=${encodeURIComponent("Earth: the Space Shuttle and Hubble")}`,
    });
    app.steps(["la salle", "sous Hubble", "ses systèmes", "le retour", "le lancement", "téléphone"]);
    await app.step("la salle");
    await app.waitFor(`__bh.camera.piloting && __bh.fleet.active === "shuttle"`, 120_000);
    await app.js(`(__bh.net.setName("Ana"), 1)`);
    await app.js(`__bh.net.create("STS")`);
    await app.waitFor(`!!__bh.net.net?.room`, 20_000);
    crew = new CrewFrame(app);
    await crew.open(await app.js<string>(`__bh.net.net.room.code`), "Zoé", { w: 1180, h: 820 });
    await app.waitFor(own("true"), 30_000);
    await app.waitFor(crew.w(`!!__crew.views.part`), 10_000);
  }, 1_500_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("under Hubble: its arm, its television", async () => {
    await app.step("sous Hubble");
    await view("arm");
    await shot("1-bras");
    await order("#sts-rms-approach");
    await app.waitFor(own("s.sts.arm.near"), 8000);
    await order("#sts-rms-halt");
    await app.waitFor(own("!s.sts.arm.near"), 8000);
    // (not in its hand: refused in words)
    expect((await order("#sts-rms-berth", false)).msg.length).toBeGreaterThan(8);
    await order(of("Moniteur 1", 6));
    await app.waitFor(own(`s.sts.tv[0] === "elbow"`), 8000);
    await order(of("Freins", 1));
    await app.waitFor(own("s.sts.arm.brakes"), 8000);
  }, 120_000);

  test("its systems, its propulsion", async () => {
    await app.step("ses systèmes");
    await view("eecom");
    await shot("2-systemes");
    await order(of("Poussées par", 2));
    await order(of("Attitude", 3));
    await app.waitFor(own(`s.sts.prop.engines === "left" && s.sts.prop.mode === "lvlh"`), 8000);
    await order(of("Poussées par", 1));
    await app.waitFor(crew.w(`!!document.querySelector('#mcp [aria-label="Chaudière"]')`), 5000);
    await order(of("Chaudière", 1));
    await app.waitFor(
      crew.w(`document.querySelector('#mcp [aria-label="Chaudière"] button').getAttribute("aria-pressed") === "true"`),
      10_000,
    );
    await shot("3-interrupteur");
  }, 120_000);

  test("home by itself: its way back on the entry's page, then let go", async () => {
    await app.step("le retour");
    await view("entry");
    await order("#sts-self-home");
    await app.waitFor(own(`s.sts.self?.plan === "home"`), 8000);
    await app.waitFor(own("!!s.sts.ent || !!s.sts.self.say.fr"), 60_000);
    await Bun.sleep(1500);
    await shot("4-rentree");
    await view("guide");
    await shot("5-pilote-auto");
    await view("entry");
    await order("#sts-self-stop");
    await app.waitFor(own("!s.sts.self"), 8000);
    await order("#sts-release");
  }, 150_000);

  test("on its pad: the count held and resumed, the lift-off, the climb", async () => {
    await app.step("le lancement");
    await view("launch");
    await hold("#sts-pad-39a");
    await app.waitFor(own("s.sts.pad?.n === 1"), 30_000);
    await Bun.sleep(1500);
    await shot("6-pas-de-tir");
    await order("#sts-count-31");
    await app.waitFor(own("s.sts.pad?.running"), 8000);
    await order("#sts-count-hold");
    await app.waitFor(own("!s.sts.pad.running"), 8000);
    await shot("7-compte-suspendu");
    await order("#sts-count-resume");
    await app.waitFor(own("s.sts.asc?.t > 12"), 90_000);
    expect((await hold("#sts-abort-tal", false)).msg.length).toBeGreaterThan(8);
    await app.waitFor(own("s.sts.asc.h > 3000"), 60_000);
    const h = await app.js<number>(own("s.sts.asc.h"));
    const real = await app.js<number>(`__bh.camera.ascentNow().height`);
    console.log(`  hauteur : ${Math.round(real)} m, à la tablette ${h}`);
    expect(Math.abs(real - h)).toBeLessThan(1200);
    expect(await app.js<string>(own("s.guide?.graph?.kind"))).toBe("climb");
    await shot("8-montee");
    await order("#sts-lever-100");
    await app.waitFor(own("s.sts.lever === 1"), 8000);
    await order("#sts-lever-auto");
  }, 240_000);

  test("on a phone: the climb's page, nothing past its width", async () => {
    await app.step("téléphone");
    await app.js(
      `(() => { const f = document.querySelector('#crew-frame'); f.style.width = '390px'; f.style.height = '844px'; return 1; })()`,
    );
    await Bun.sleep(700);
    await shot("9-telephone");
    expect(await crew.js<number>(`document.documentElement.scrollWidth - innerWidth`)).toBeLessThanOrEqual(0);
    // (its systems there too, in the console's units and in the other)
    await view("eecom");
    await shot("9b-telephone-systemes");
    await crew.js(`(document.querySelector("#units-button").click(), 1)`);
    await Bun.sleep(500);
    await shot("9c-telephone-imperial");
    expect(await crew.js<number>(`document.documentElement.scrollWidth - innerWidth`)).toBeLessThanOrEqual(0);
    await crew.js(`(document.querySelector("#units-button").click(), 1)`);
    expect(app.cdp.errors).toEqual([]);
  }, 60_000);
});
