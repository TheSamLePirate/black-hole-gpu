import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { CHALLENGES } from "../../src/game/challenges";
import { App, E2E, stopServer } from "./lib/app";
import { CrewFrame } from "./lib/crew";

// contract — The exercises from the crew's console (docs/PLAN-CREW-TOUS-APPAREILS.md L5), on the real simulator: Ana in a room, a tablet in a
// frame of the same page, every order by a real press held, judged by what the game has under way:
//   1 the Ranger: its lists as the game has them, a chapter still locked closed, a space lesson begun — its step on the tablet —, left;
//     a space challenge begun, its clock and its medals on the tablet;
//   2 the F-35: a challenge begun, its gates on the tablet, left; begun again, it ends with the F-35 left for the H145 and says so;
//   3 the H145: an engine out, the alert touched: why, what to do; its lessons in the same view;
//   4 the view on a phone.
// Shots in remote-results/crew-school/. Duration: ~2 min on kerr-mini.
const OUT = "remote-results/crew-school";

describe.skipIf(!E2E)("crew — the exercises of each craft", () => {
  let app: App;
  let crew: CrewFrame;
  const own = (js: string) => crew.w(`(() => { const s = __crew.model.own()?.snapshot; return s ? (${js}) : null; })()`);
  const shot = (name: string) => app.shot(`${OUT}/${name}.png`);
  const school = async () => {
    await crew.click(`#views [data-view="school"]`);
    await Bun.sleep(700);
    expect(await crew.js<string>(`document.querySelector("#views .active").dataset.view`)).toBe("school");
  };
  const hold = async (sel: string, ok = true) => {
    await crew.openPop(sel);
    const r = await crew.held(sel);
    console.log(`  ${r.ok ? "✓" : "✗"} ${r.what} — ${r.msg}`);
    expect([sel, r.ok]).toEqual([sel, ok]);
    return r;
  };
  const rows = (list: string) => crew.js<number>(`document.querySelectorAll('#mcp [data-list="${list}"] .school-item').length`);

  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1600, height: 1000, hash: "scene=game:interstellar", tiles: false });
    app.steps(["la salle", "le Ranger", "le F-35", "le H145", "téléphone"]);
    await app.step("la salle");
    await app.waitFor("__bh.camera.piloting", 120_000);
    await app.js(`(Object.assign(__bh.settings, { weather: "fair", wind: 0 }), __bh.net.setName("Ana"), 1)`);
    await app.js(`__bh.net.create("École")`);
    await app.waitFor(`!!__bh.net.net?.room`, 20_000);
    const code = await app.js<string>(`__bh.net.net.room.code`);
    crew = new CrewFrame(app);
    await crew.open(code, "Zoé", { w: 1180, h: 820 });
    await app.waitFor(own("s.craft?.id === 'ranger'"), 30_000);
  }, 240_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("the Ranger's: its lists, a locked chapter, a lesson begun and left, a challenge", async () => {
    await app.step("le Ranger");
    await app.waitFor(crew.w(`document.body.dataset.profile === "space"`), 15_000);
    await school();
    await app.waitFor(crew.w(`document.querySelectorAll('#mcp [data-list="mission"] .school-item').length > 3`), 15_000);
    const n = { lesson: await rows("lesson"), challenge: await rows("challenge"), mission: await rows("mission") };
    console.log(`  à la tablette : ${JSON.stringify(n)}`);
    expect(Math.min(...Object.values(n))).toBeGreaterThan(1);
    await shot("1-ranger-listes");
    // (the campaign's second chapter: closed, its reason said)
    const locked = await crew.js<{ off: boolean; why: string }>(
      `(() => { const b = document.querySelector('#mcp [data-list="mission"] .hold-btn[data-held]'); return { off: b.disabled, why: b.title }; })()`,
    );
    expect(locked.off).toBeTrue();
    expect(locked.why).toContain("chapitre");
    const id = await crew.js<string>(`document.querySelector('#mcp [data-list="lesson"] .hold-btn').id`);
    await hold(`#${id}`);
    expect(await app.js<string>(`__bh.camera.spaceCourse?.lesson.id`)).toBe(id.replace(/^school-lesson-/, "").replace(/-guided$/, ""));
    await app.waitFor(own("s.exo?.kind === 'lesson' && s.exo.steps > 1"), 8000);
    await Bun.sleep(1200);
    // (its own way alone lit; the list it came from closed)
    expect(await crew.js<number>(`document.querySelectorAll('#mcp .school-ways [aria-pressed="true"]').length`)).toBe(1);
    expect(await crew.js<number>(`document.querySelectorAll('#mcp details[open]').length`)).toBe(0);
    await shot("2-ranger-lecon");
    await hold("#school-leave");
    expect(await app.js<boolean>(`!__bh.camera.spaceCourse`)).toBeTrue();
    await app.waitFor(own("s.exo === null"), 8000);
    await crew.openPop('#mcp [data-list="challenge"] .hold-btn');
    const ch = await crew.js<string>(`document.querySelector('#mcp [data-list="challenge"] .hold-btn').id`);
    await hold(`#${ch}`);
    await app.waitFor(own("s.exo?.kind === 'challenge' && s.exo.rows.length > 2"), 8000);
    await Bun.sleep(1200);
    await shot("3-ranger-defi");
    await hold("#school-leave");
  }, 180_000);

  test("the F-35's: a challenge begun, its gates; left", async () => {
    await app.step("le F-35");
    await app.js(`(__bh.settings.vessel = "f35", 1)`);
    await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
    // (the console's own strip, not only the figures: a view pressed while it changes is the old one's)
    await app.waitFor(crew.w(`document.body.dataset.profile === "jet"`), 15_000);
    // (the School open on the Ranger stays open on the F-35, with the F-35's lists)
    expect(await crew.js<string>(`document.querySelector("#views .active").dataset.view`)).toBe("school");
    await school();
    await app.waitFor(crew.w(`!!document.getElementById('school-challenge-machloop')`), 15_000);
    await hold("#school-challenge-machloop");
    expect(await app.js<string>(`__bh.camera.chal?.def.id`)).toBe("machloop");
    await app.waitFor(own("s.exo?.id === 'machloop' && s.exo.steps === 11"), 8000);
    await Bun.sleep(1200);
    await shot("4-f35-machloop");
    // (its heading, 215° there: read as a compass reads it, never −145)
    await crew.js(`(__crew.setView("nd"), 1)`);
    await Bun.sleep(600);
    const cap = Number(await crew.js<string>(`document.querySelector('#mcp .knob[data-key="hdg"] .knob-value').textContent`));
    expect(cap).toBeGreaterThanOrEqual(0);
    await crew.js(`(__crew.setView("school"), 1)`);
    await Bun.sleep(600);
    await hold("#school-leave");
    expect(await app.js<boolean>(`!__bh.camera.chal`)).toBeTrue();
    // (begun again, left under way for the helicopter: the next test)
    await hold("#school-challenge-machloop");
    expect(await app.js<string>(`__bh.camera.chal?.status`)).toBe("run");
  }, 120_000);

  test("the H145: its lessons; an alert touched says why and what to do", async () => {
    await app.step("le H145");
    await app.js(`(__bh.settings.vessel = "h145", 1)`);
    await app.waitFor(`__bh.fleet.active === "h145" && !!__bh.camera.heliNow()`, 60_000);
    // (the F-35's challenge under way ends with it, and says so: it went on timing the helicopter until 28 Dec 2026)
    const chal = await app.js<{ status: string; text: string } | null>(
      `(() => { const C = __bh.camera.chal; return C && { status: C.status, text: C.result?.text ?? "" }; })()`,
    );
    console.log(`  le défi quitté : ${JSON.stringify(chal)}`);
    expect(chal?.status).toBe("failed");
    expect(chal?.text).toMatch(/another craft taken|autre appareil pris/);
    await app.waitFor(own("s.craft?.id === 'h145'"), 30_000);
    await shot("5-h145-defi-quitte");
    await school();
    await app.waitFor(crew.w(`document.querySelectorAll('#mcp [data-list="rescue"] .school-item').length > 1`), 15_000);
    await app.js(`(__bh.heli.fail("engine1"), 1)`);
    await app.waitFor(crew.w(`!!document.querySelector('#alerts [data-alert]')`), 15_000);
    await crew.click("#alerts [data-alert]");
    await app.waitFor(crew.w(`document.querySelectorAll('#alert-help b').length === 2`), 8000);
    const said = await crew.js<string>(`document.getElementById('alert-help').innerText.replace(/\\s+/g, " ")`);
    console.log(`  ${said}`);
    expect(said).toContain("Pourquoi");
    expect(said.length).toBeGreaterThan(40);
    await shot("6-h145-alarme");
    await crew.click("#alerts [data-alert]");
    await app.waitFor(crew.w(`document.getElementById('alert-help').hidden`), 4000);
    // (a challenge begun from the helicopter: flown in the F-35, under way, at its start — not on a runway)
    const def = CHALLENGES.find((c) => c.id === "machloop")!;
    await app.js(`(__bh.flight.challenges.go(${JSON.stringify(def)}), 1)`);
    await app.waitFor(`__bh.fleet.active === "f35"`, 15_000);
    const at = await app.js<{ status?: string; lat: number; lon: number }>(
      `(() => { const g = __bh.camera.geoNow(); return { status: __bh.camera.chal?.status, lat: g.lat, lon: g.lon }; })()`,
    );
    const start = def.start as { lat: number; lon: number };
    const km = Math.hypot(at.lat - start.lat, (at.lon - start.lon) * Math.cos((start.lat * Math.PI) / 180)) * 111.2;
    console.log(`  lancé depuis le H145 : ${at.status}, à ${km.toFixed(1)} km du départ`);
    expect(at.status).toBe("run");
    expect(km).toBeLessThan(10);
  }, 150_000);

  test("on a phone: the lists, nothing past its width", async () => {
    await app.step("téléphone");
    await app.js(
      `(() => { const f = document.querySelector('#crew-frame'); f.style.width = '390px'; f.style.height = '844px'; return 1; })()`,
    );
    await Bun.sleep(700);
    await shot("7-telephone");
    await crew.openPop('#mcp [data-list="lesson"] .hold-btn');
    await Bun.sleep(400);
    await shot("8-telephone-lecons");
    expect(await crew.js<number>(`document.documentElement.scrollWidth - innerWidth`)).toBeLessThanOrEqual(0);
    expect(app.cdp.errors).toEqual([]);
  }, 60_000);
});
