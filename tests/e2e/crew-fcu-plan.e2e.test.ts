import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";
import { CrewFrame } from "./lib/crew";

// The A320 flown from a tablet (docs/PLAN-CREW-COCKPIT.md CK2 — Sam: « FCU/MCP complets, chaque mode, chaque bouton, chaque
// présélection », « plan de vol éditable au doigt »). An A320 over the Paris region at 3 000 m by day, its pilot's hands off; one crew
// tablet joined as the copilot. From the tablet alone, by real clicks on its FCU: AP1 and A/THR on — the FMA's HDG and V/S —; the
// altitude preselected (the step to 1 000 ft, turned down) and pulled — OP DES —; a plan made (a point ahead, Orly) and the heading
// knob pushed — NAV —: the plan flown (the track turned onto the leg); Orly's approach chosen and APPR pressed — armed. Each state read
// on the pilot's FMGC and on the tablet's FMA.
//
// Done when: AP1, A/THR, OP DES, NAV and APPR engaged or armed at the pilot's from the tablet's clicks; the leg's track joined (the
// heading within 10° of the course to the active point); the tablet's FMA saying the same. Duration: ~3 min (kerr-mini).

describe.skipIf(!E2E)("the A320's FCU and plan from a crew tablet", () => {
  let app: App;
  let code = "";
  const F = new CrewFrame({} as App, "crew-cop");
  const shots = process.env.E2E_SHOTS ?? "remote-results/shots/crew-fcu-plan";
  const shot = async (name: string) => {
    await Bun.$`mkdir -p ${shots}`;
    await app.snap(`${shots}/${name}.png`);
  };
  const fmgc = () =>
    app.js<{ lat: string; latArmed: string; vert: string; vertArmed: string[]; ap1: boolean; athr: boolean; appr: boolean; alt: number }>(
      `(() => { const F = __bh.camera.a320Fmgc; return { lat: F.lat, latArmed: F.latArmed, vert: F.vert, vertArmed: F.vertArmed, ap1: F.ap1, athr: F.athr, appr: F.apprArm, alt: F.alt }; })()`,
    );
  const tabletFma = () =>
    F.js<string>(`[...document.querySelectorAll('#fcu-fma .fma-col')].map((c) => c.textContent.trim() || '·').join(' | ')`);
  const order = async (sel: string) => {
    const r = await F.order(sel);
    console.log(`    ${sel}: ${r.ok ? "✓" : "✗"} ${r.what} — ${r.msg}`);
    return r;
  };

  beforeAll(async () => {
    app = await App.boot({ width: 1600, height: 1000, lang: "fr", hash: "scene=game:artemis", tiles: true });
    (F as { app: App }).app = app;
    await app.waitFor("__bh.camera.piloting", 120_000);
    await app.js(`(() => {
      Object.assign(__bh.settings, { vessel: "a320", a320Start: "ready", traffic: false, weather: "fair", wind: 0, earthClouds: 0, sound: false });
      __bh.game.setDate("2026-07-10T11:00:00Z"); return 1; })()`);
    await app.waitFor(`__bh.fleet.active === "a320"`, 30_000);
    // (south-west of Orly, 40 km out, 3 000 m, heading north — the plan will turn it)
    await app.js(`(() => { __bh.game.flyAt(48.45, 2.05, 3000, 0, 128); const c = __bh.camera;
      c.gearDown = false; c.airFlight.cfg.flaps = 0; c.pilot.throttle = 0.6; __bh.settings.shipMount = "cockpit"; __bh.refresh(); return 1; })()`);
    // (the A320's AP engages 5 s after a lift-off: 6 s of flight as placed, on the sim's clock)
    const simS = "__bh.sim.time * 4.925490947e-6 * __bh.settings.massSolar";
    const t0 = await app.js<number>(simS);
    await app.waitFor(`${simS} > ${t0 + 6} && !!__bh.camera.a320Fmgc`, 30_000);
    await app.js(`(() => { __bh.net.setName("Sam"); return 1; })()`);
    await app.js(`__bh.net.create("A320")`);
    await app.waitFor(`!!__bh.net.net?.room`, 20_000);
    code = await app.js<string>(`__bh.net.net.room.code`);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("AP1, A/THR, OP DES, a plan flown in NAV, APPR armed — by the tablet's FCU", async () => {
    await app.scenario("Crew · l'A320 piloté depuis une tablette : FCU complet, plan de vol volé, approche armée");
    app.steps([
      "la tablette copilote, son FCU",
      "AP1 et A/THR",
      "l'altitude présélectée, tirée",
      "le plan, HDG poussé : NAV",
      "l'approche : APPR",
    ]);

    await app.step("la tablette copilote, son FCU");
    await app.js(`(() => { const f = document.createElement('iframe'); f.id = 'crew-cop'; f.src = '/crew/';
      f.style.cssText = 'position:fixed;right:0;top:0;width:900px;height:1000px;border:0;z-index:99999'; document.body.append(f); return 1; })()`);
    await app.waitFor(`!!${F.w("__crew")}`, 20_000);
    await F.js(`(document.getElementById('station').value = 'copilot', __crew.join('${code}', 'Ana'))`);
    await app.waitFor(F.w(`!!__crew.net.room && __crew.post().station === 'copilot'`), 20_000);
    await F.js(`__crew.setView('pfd')`);
    await app.waitFor(F.w(`document.getElementById('mcp').dataset.kind === 'a320' && !!document.getElementById('fcu-ap1')`), 15_000);
    console.log(`  the tablet's FMA: ${await tabletFma()}`);
    await app.stepDone("FCU de l'A320 sur la tablette");

    await app.step("AP1 et A/THR");
    expect((await order("#fcu-ap1")).ok).toBeTrue();
    expect((await order("#fcu-athr")).ok).toBeTrue();
    let G = await fmgc();
    console.log(`  at the pilot's: ${JSON.stringify(G)}`);
    expect(G.ap1 && G.athr).toBeTrue();
    expect(G.lat).toBe("HDG");
    await app.waitFor(F.w(`document.getElementById('fcu-ap1').getAttribute('aria-pressed') === 'true'`), 5000);
    await app.stepDone(`AP1, A/THR — ${G.lat} / ${G.vert}`);

    await app.step("l'altitude présélectée, tirée");
    // (the step to 1 000 ft, three notches down — the FCU's window, from its 5 000 ft —; then pulled)
    const alt0 = G.alt;
    expect((await order("#fcu-altStep")).ok).toBeTrue();
    for (let i = 0; i < 3; i++) await F.click("#fcu-alt-dec");
    await app.waitFor(`__bh.camera.a320Fmgc.alt < ${alt0}`, 5000);
    expect((await order("#fcu-alt-pull")).ok).toBeTrue();
    G = await fmgc();
    console.log(`  ALT ${alt0} → ${G.alt} ft, pulled: ${G.vert}`);
    expect(G.alt).toBe(Math.max(100, alt0 - 3000));
    expect(G.vert).toMatch(/OP DES|OP CLB/);
    await app.stepDone(`ALT ${G.alt} ft, ${G.vert}`);

    await app.step("le plan, HDG poussé : NAV");
    // (the plan: a point 15 km ahead to the north-east, then Orly — the NAV's view's own actions; its touch UI is PLAN-CREW-ACTIONS A2's)
    const send = (act: string, args: Record<string, unknown>) =>
      F.js<{ ok: boolean; msg?: string }>(`__crew.actions.send('${act}', ${JSON.stringify(args)})`);
    expect((await send("nav.clear", {})).ok).toBeTrue();
    const g = await app.js<{ lat: number; lon: number }>(`__bh.camera.geoNow()`);
    expect((await send("nav.add", { lat: +(g.lat + 0.12).toFixed(4), lon: +(g.lon + 0.12).toFixed(4) })).ok).toBeTrue();
    expect((await send("nav.add", { query: "LFPO" })).ok).toBeTrue();
    await app.waitFor(`__bh.camera.nav.route.wps.length >= 2`, 10_000);
    expect((await order("#fcu-hdg-push")).ok).toBeTrue();
    await app.waitFor(`__bh.camera.a320Fmgc.lat === "NAV"`, 10_000);
    // (flown: the heading turned onto the LNAV's — within 10°, 60 s at most)
    // (the LNAV's own heading to fly — controller/fplan.ts nav.last.l, the FMGC's NAV input — against the heading flown)
    const err = `(() => { const c = __bh.camera, o = c.nav.last.l, h = c.a320FmgcIn?.hdg; if (!o || o.done || h == null) return 999;
      const d = ((h - o.hdg * 180 / Math.PI) % 360 + 540) % 360 - 180; return Math.abs(d); })()`;
    console.log(`  NAV engaged; the track off the LNAV's heading: ${(await app.js<number>(err)).toFixed(1)}°`);
    await app.waitFor(`${err} < 10`, 60_000);
    const off = await app.js<number>(err);
    G = await fmgc();
    console.log(`  flown: ${off.toFixed(1)}° off the course · FMA ${G.lat} / ${G.vert}; the tablet: ${await tabletFma()}`);
    await shot("c1-a320-nav-tablette");
    await app.stepDone(`NAV, ${off.toFixed(1)}° de la route`);

    await app.step("l'approche : APPR");
    expect((await send("app.select", { field: "LFPO" })).ok).toBeTrue();
    expect((await order("#fcu-appr")).ok).toBeTrue();
    G = await fmgc();
    console.log(`  APPR: ${JSON.stringify(G)}`);
    expect(G.appr).toBeTrue();
    await app.waitFor(F.w(`document.getElementById('fcu-appr').getAttribute('aria-pressed') === 'true'`), 5000);
    const fmaT = await tabletFma();
    console.log(`  the tablet's FMA: ${fmaT}`);
    expect(fmaT).toContain("APPR");
    await F.js(`__crew.setView('nd')`);
    await app.settled(30_000);
    await shot("c2-a320-appr-nd-tablette");
    await app.stepDone(`APPR armé — ${fmaT}`);
  }, 360_000);
});
