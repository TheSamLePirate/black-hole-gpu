import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";
import { CrewFrame } from "./lib/crew";

// The thrust lever from a crew tablet (docs/PLAN-CREW-COCKPIT.md CK5 — Sam: « tout sauf le manche »; « latence mesurée, sécurité : un seul
// poste sur un levier, reprise par le pilote prioritaire »). An F-35 over Toulon at 3 000 m, AP and A/THR on; two tablets — Ana
// (copilot), Ben (navigator) — on their flight view. Ten real presses of Ana's ±5 %: each timed from the finger down on the tablet to
// the pilot's lever moved (his game's frame), and to the tablet's lever figure showing it back (the round trip); the A/THR let go by the
// lever as by the pilot's hand. Ben's press within 10 s: refused, held by Ana. The pilot's own key (X, the throttle cut): the lever his,
// Ana refused for 5 s, then hers again. The afterburner on and off from the tablet.
//
// Done when: the ten presses each moved the pilot's lever (latencies printed: median, 95th, max); Ben refused « held »; Ana refused
// after the pilot's key, accepted after; the afterburner lit and out. Duration: ~2 min (kerr-mini).

describe.skipIf(!E2E)("the thrust lever from crew tablets: latency, one post, the pilot first", () => {
  let app: App;
  let code = "";
  const A = new CrewFrame({} as App, "crew-ana");
  const B = new CrewFrame({} as App, "crew-ben");
  const shots = process.env.E2E_SHOTS ?? "remote-results/shots/crew-lever";
  const shot = async (name: string) => {
    await Bun.$`mkdir -p ${shots}`;
    await app.snap(`${shots}/${name}.png`);
  };
  const open = async (F: CrewFrame, id: string, name: string, station: string, view: string, left: number, width: number) => {
    (F as { app: App }).app = app;
    await app.js(`(() => { const f = document.createElement('iframe'); f.id = '${id}'; f.src = '/crew/';
      f.style.cssText = 'position:fixed;left:${left}px;top:0;width:${width}px;height:1000px;border:0;z-index:99999'; document.body.append(f); return 1; })()`);
    await app.waitFor(`!!${F.w("__crew")}`, 20_000);
    await F.js(`(document.getElementById('station').value = '${station}', __crew.join('${code}', '${name}'))`);
    await app.waitFor(F.w(`!!__crew.net.room && __crew.post().station === '${station}'`), 20_000);
    await F.js(`(__crew.setView('${view}'), 1)`);
    // (its orders open once the pilot's families are heard: the buttons enabled)
    await app.waitFor(F.w(`document.getElementById('lever-inc')?.disabled === false`), 15_000);
  };
  const thr = () => app.js<number>(`__bh.camera.pilot.throttle`);
  const said = async (F: CrewFrame, sel: string) => {
    // (the control brought to the frame's middle: a narrow tablet's sticky head covers what « nearest » scrolls to)
    await F.js(`(document.querySelector(${JSON.stringify(sel)})?.scrollIntoView({ block: 'center' }), 1)`);
    const r = await F.order(sel);
    console.log(`    ${sel}: ${r.ok ? "✓" : "✗"} ${r.what} — ${r.msg}`);
    return r;
  };

  beforeAll(async () => {
    app = await App.boot({ width: 1600, height: 1000, lang: "fr", hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 120_000);
    await app.js(
      `(() => { Object.assign(__bh.settings, { vessel: "f35", flightMode: "plane", traffic: false, sound: false }); __bh.refresh(); return 1; })()`,
    );
    await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
    await app.js(`(() => { __bh.game.setDate("2026-07-10T10:00:00Z"); __bh.game.flyAt(43.0, 6.1, 3000, 0, 230); const c = __bh.camera;
      for (let i = 0; i < 10; i++) __bh.step(1 / 30);
      c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt), hdg: 0, spd: 230 });
      Object.assign(__bh.settings, { shipMount: "cockpit", shipLookPitch: -14 }); return 1; })()`);
    await app.js(`(() => { __bh.net.setName("Sam"); return 1; })()`);
    await app.js(`__bh.net.create("Manette")`);
    await app.waitFor(`!!__bh.net.net?.room`, 20_000);
    code = await app.js<string>(`__bh.net.net.room.code`);
    // (the pilot's lever watched every frame: armed at its value, the first frame it jumps away — the crew's step, 5 % —, its time)
    await app.js(`(() => { window.__lev = { v0: null, t: null, v: null };
      const tick = () => { const L = window.__lev, v = __bh.camera.pilot.throttle;
        if (L.v0 !== null && L.t === null && Math.abs(v - L.v0) > 0.02) { L.t = Date.now(); L.v = v; } requestAnimationFrame(tick); };
      requestAnimationFrame(tick); return 1; })()`);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("ten presses timed; one post at a time; the pilot's key first; the afterburner", async () => {
    await app.scenario("Crew · la manette depuis la tablette : latence, un seul poste, le pilote d'abord, la postcombustion");
    app.steps(["deux tablettes", "dix appuis chronométrés", "un seul poste", "la main du pilote", "la postcombustion, le STOVL"]);

    await app.step("deux tablettes");
    await open(A, "crew-ana", "Ana", "copilot", "pfd", 700, 900);
    // (the navigator's post has no flight view: its ND, the lever under it — CK2)
    await open(B, "crew-ben", "Ben", "nav", "nd", 0, 700);
    // (the finger down and the lever's figure changed, timed on the tablet's own clock — the same as the page's: Date.now)
    await A.js(`(() => { window.__t0 = 0; document.addEventListener('pointerdown', () => (window.__t0 = Date.now()), true);
      window.__log = []; const out = document.getElementById('lever-value');
      new MutationObserver(() => window.__log.push([Date.now(), out.textContent]))
        .observe(out, { childList: true, characterData: true, subtree: true }); return 1; })()`);
    await app.stepDone("Ana et Ben sur leur vue Vol");

    await app.step("dix appuis chronométrés");
    const lat: { lever: number; back: number }[] = [];
    // (the first press lets the A/THR go — the lever moved by a hand, as the pilot's —; the ten timed after it, the lever steady)
    expect((await A.order("#lever-dec"))?.ok).toBeTrue();
    await app.waitFor(`__bh.camera.jetModes.spd === null`, 5000);
    const athr = await app.js<boolean>(`__bh.camera.jetModes.spd !== null`);
    console.log(`  the A/THR after the crew's lever: ${athr ? "still on" : "let go"}`);
    for (let i = 0; i < 10; i++) {
      // (the tablet's figure caught up with the pilot's lever first: its ±5 % is from what it shows)
      await app.waitFor(
        A.w(`document.getElementById('lever-value').textContent.startsWith(Math.round(${await thr()} * 100) + ' %')`),
        5000,
      );
      const before = await thr();
      await app.js(`(window.__lev.v0 = __bh.camera.pilot.throttle, window.__lev.t = null, 1)`);
      await A.js(`(window.__log = [], 1)`);
      const r = await A.order(i % 2 === 0 ? "#lever-inc" : "#lever-dec");
      expect(r?.ok).toBeTrue();
      await app.waitFor(`window.__lev.t !== null`, 5000);
      const after = await app.js<number>(`window.__lev.v`);
      const shown = `${Math.round(after * 100)} %`;
      await app.waitFor(A.w(`window.__log.some(([, t]) => t.startsWith(${JSON.stringify(shown)}))`), 5000);
      const t0 = await A.js<number>(`window.__t0`);
      const t1 = await app.js<number>(`window.__lev.t`);
      const t2 = await A.js<number>(`window.__log.find(([, t]) => t.startsWith(${JSON.stringify(shown)}))[0]`);
      lat.push({ lever: t1 - t0, back: t2 - t0 });
      console.log(
        `  #${i + 1} ${before.toFixed(2)} → ${after.toFixed(2)}: the pilot's lever ${t1 - t0} ms, back on the tablet ${t2 - t0} ms`,
      );
    }
    const q = (xs: number[], p: number) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(p * xs.length))]!;
    const L1 = lat.map((x) => x.lever),
      L2 = lat.map((x) => x.back);
    console.log(
      `  LATENCY (n=10): to the pilot's lever median ${q(L1, 0.5)} ms, p95 ${q(L1, 0.95)}, max ${Math.max(...L1)}; round trip median ${q(L2, 0.5)} ms, p95 ${q(L2, 0.95)}, max ${Math.max(...L2)}`,
    );
    console.log(`  LATJSON ${JSON.stringify(lat)}`);
    expect(athr).toBeFalse();
    expect(Math.min(...L1)).toBeGreaterThan(0);
    await shot("c1-manette-tablette");
    await app.stepDone(`médiane ${q(L1, 0.5)} ms jusqu'à la manette, ${q(L2, 0.5)} ms aller-retour`);

    await app.step("un seul poste");
    const rb = await said(B, "#lever-inc");
    expect(rb.ok).toBeFalse();
    expect(rb.msg).toMatch(/Ana/);
    await app.stepDone("Ben refusé : manette tenue par Ana");

    await app.step("la main du pilote");
    // (the keys to the game, not the tablet the last click focused)
    await app.js(`(document.activeElement?.blur(), window.focus(), 1)`);
    await app.press("KeyX", "x");
    await app.waitFor(`__bh.camera.pilot.throttle < 0.05`, 5000);
    const ra = await said(A, "#lever-inc");
    expect(ra.ok).toBeFalse();
    expect(ra.msg).toMatch(/pilote|pilot/);
    // (the pilot's 5 s over — waited on the page's clock)
    const until = await app.js<number>(`Date.now() + 5200`);
    await app.waitFor(`Date.now() > ${until}`, 8000);
    const ra2 = await said(A, "#lever-inc");
    expect(ra2.ok).toBeTrue();
    await app.stepDone("Ana refusée après la touche du pilote, acceptée 5 s plus tard");

    await app.step("la postcombustion, le STOVL");
    expect((await said(A, "#lever-ab")).ok).toBeTrue();
    await app.waitFor(`__bh.camera.jetModes.ab === true && __bh.camera.pilot.throttle > 0.99`, 5000);
    await app.waitFor(A.w(`document.getElementById('lever-ab').getAttribute('aria-pressed') === 'true'`), 5000);
    await shot("c2-postcombustion-tablette");
    expect((await said(A, "#lever-ab")).ok).toBeTrue();
    await app.waitFor(`__bh.camera.jetModes.ab === false`, 5000);
    // (the flight mode: STOVL asked at 240 m/s — refused, too fast: said as a refusal)
    const sv = await said(A, "#lever-stovl");
    expect(sv.ok).toBeFalse();
    expect(await app.js<boolean>(`__bh.camera.stovl.on`)).toBeFalse();
    await app.stepDone("PC allumée puis éteinte ; STOVL refusé à 240 m/s");
  }, 300_000);
});
