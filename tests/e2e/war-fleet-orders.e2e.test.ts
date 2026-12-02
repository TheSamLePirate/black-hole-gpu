import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";
import { Director } from "./lib/director";
import { HELD_JS } from "./lib/held";

// The air fleet managed (docs/PLAN-GUERRE-AAA.md, W2 — controller/airfleet.ts fleetOrder, ui/fleetpanel.ts): an F-35 off Toulon with two
// A320s and an F-35 added; the Fleet panel opened, Five chosen in its list, « Orbite… » then a click on its map — Five orbits there on its
// own; Six (an A320) on a flight plan along the coast (Saint-Tropez, Cannes, Nice); Seven (an F-35) sent to a point and orbiting it;
// flown on, each its order; then Six taken over mid-plan — its plan the pilot's, the A320's NAV flying it on.
//
// Done when: the panel's orbit is Five's order (its fix where the map was clicked), Five orbiting; Six sequencing its plan's points at its
// heights; Seven at its point, orbiting; Six taken over at its pose (≤ 5 m), its plan the pilot's (the same points), the A320's AP1 with
// NAV engaged and its next point nearer after 40 s; every craft alive. Filmed by the director (E2E_CINEMA=0: not).
// Duration: about 4 min (kerr-mini, filmed).

describe.skipIf(!E2E)("the air fleet managed: orders, a flight plan, a craft taken over mid-plan", () => {
  let app: App;
  let cine: Director | null = null;
  const shots = process.env.E2E_SHOTS ?? "remote-results/shots/war-fleet-orders";
  const shot = async (name: string) => {
    await Bun.$`mkdir -p ${shots}`;
    await app.shot(`${shots}/${name}.png`);
  };
  /** the film's time: the page flying on, the director cutting (none filmed: a plain wait, its count said) */
  const film = async (seconds: number, label: string) => {
    const end = Date.now() + seconds * 1000;
    while (Date.now() < end) {
      await Bun.sleep(1000);
      await cine?.tick();
      await app.progress(`${label} : ${Math.round(seconds - (end - Date.now()) / 1000)} / ${seconds} s`);
    }
  };
  type M = {
    k: number;
    name: string;
    role: string;
    order: string;
    phase: string;
    alt: number;
    spd: number;
    lat: number;
    lon: number;
    alive: boolean;
  };
  const fleet = () => app.js<M[]>(`__bh.camera.fleetMembers()`);

  beforeAll(async () => {
    app = await App.boot({ width: 1600, height: 1000, hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 120_000);
    await app.js(
      `(() => { Object.assign(__bh.settings, { vessel: "f35", flightMode: "plane", traffic: false, damage: false, weather: "fair", wind: 0, sound: false, wingmen: 0, formShape: "diamond", formSpacing: "normal" }); __bh.game.setDate("2026-07-10T10:00:00Z"); return 1; })()`,
    );
    await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
    if (process.env.E2E_CINEMA !== "0")
      cine = new Director(app, {
        filmDir: process.env.E2E_FILM ?? "remote-results/films/war-fleet-orders",
        span: 400,
        log: (t) => console.log(`  ${t}`),
      });
  }, 240_000);
  afterAll(async () => {
    const f = await cine?.stop().catch(() => null);
    if (f) console.log(`  the film: ${f}`);
    app?.close();
    stopServer();
  });

  test("orders from the panel and by the API, a flight plan, a craft taken over mid-plan", async () => {
    await app.scenario("Toulon → Nice, 3 000 m · F-35 + 2 A320 + F-35");
    app.steps([
      "la flotte au large de Toulon",
      "orbite par le panneau Flotte",
      "plan de vol et point",
      "vols en cours",
      "incarner Six en plein plan",
    ]);

    await app.step("la flotte au large de Toulon");
    // (placed and held in one call — E2E-VOLS rule 13: ten steps, then apSet)
    await app.js(`(() => { __bh.game.flyAt(42.95, 6.0, 3000, 90, 170); const c = __bh.camera;
      for (let i = 0; i < 10; i++) __bh.step(1 / 30);
      c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt), hdg: Math.PI / 2, spd: 170 });
      c.fleetAdd("a320"); c.fleetAdd("a320"); c.fleetAdd("f35"); return 1; })()`);
    expect(await app.js<boolean>(`__bh.camera.jetModes.alt !== null && __bh.camera.jetModes.spd !== null`)).toBeTrue();
    expect((await fleet()).map((m) => m.k)).toEqual([1, 5, 6, 7]);
    await cine?.record();
    if (cine) cine.members = ["wing:5", "wing:6", "wing:7"];
    await cine?.cue({ kind: "start" });
    await film(8, "la flotte se forme");
    await app.stepDone("pilote + A320 Cinq, A320 Six, F-35 Sept");

    await app.step("orbite par le panneau Flotte");
    await cine?.aboard();
    // (the panel clicked: the interface shown while the film rolls — its clean frame hid it, the clicks fell on the view)
    await cine?.ui(true);
    await app.js(`(__bh.flight.fleet.open(), true)`);
    await app.waitFor(`!!document.querySelector("[data-testid=fleet-panel]")`, 5000);
    await app.click(`[data-testid="fleet-member-5"]`);
    await app.click(`[data-testid="fleet-orbit"]`);
    // (the map's centre — where it flew to: the pilot's place —, clicked: the orbit's fix)
    await Bun.sleep(1500);
    const box = await app.js<{ x: number; y: number; w: number; h: number }>(
      `(() => { const r = document.querySelector("[data-testid=fleet-panel] .fp-map canvas").getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`,
    );
    // (a real click — pressed and released, not moved: the map's pick)
    await app.mouse("move", box.x + box.w * 0.62, box.y + box.h * 0.45);
    await app.mouse("down", box.x + box.w * 0.62, box.y + box.h * 0.45);
    await app.mouse("up", box.x + box.w * 0.62, box.y + box.h * 0.45);
    await app.waitFor(`__bh.camera.wing.list.find((w) => w.k === 5)?.order?.kind === "orbit"`, 5000);
    await shot("w2-1-panel-orbit");
    const five = (await fleet()).find((m) => m.k === 5)!;
    console.log(`  Five: ${five.role}, ${five.order}`);
    expect(five.role).toBe("auto");
    await app.js(`(__bh.flight.fleet.shut(), true)`);
    await cine?.ui(false);
    await app.stepDone(`Cinq : ${five.order}`);

    await app.step("plan de vol et point");
    // (Six: the coast to Nice — Saint-Tropez, Cannes, Nice —, its heights; Seven: a point over Hyères at 4 500 m)
    expect(
      await app.js<
        string | null
      >(`__bh.camera.fleetOrder(6, { kind: "route", plan: { cruiseAlt: 3500, cruiseSpd: 190, reserveKg: 900, wps: [
        { name: "STROP", lat: 43.20, lon: 6.70, alt: 3500 }, { name: "CANNES", lat: 43.50, lon: 7.05, alt: 4000 }, { name: "NICE", lat: 43.66, lon: 7.25, alt: 3000 } ] } })`),
    ).toBeNull();
    expect(
      await app.js<string | null>(`__bh.camera.fleetOrder(7, { kind: "goto", to: { lat: 43.08, lon: 6.15 }, alt: 4500, spd: 220 })`),
    ).toBeNull();
    await cine?.cue({ kind: "join", target: "wing:6" });
    await app.stepDone("Six : plan de vol de 3 points ; Sept : vers Hyères");

    await app.step("vols en cours");
    // (flown on, each its order — the phases said every few seconds; a minute and a half at most)
    let s = await fleet();
    const t0 = Date.now();
    while (Date.now() - t0 < 120_000) {
      await film(5, "ordres en vol");
      s = await fleet();
      await app.progress(
        `ordres en vol : ${Math.round((Date.now() - t0) / 1000)} / 120 s`,
        s
          .filter((m) => m.k > 1)
          .map((m) => `${m.k} ${m.phase || m.order}`)
          .join(" · "),
      );
      const six = s.find((m) => m.k === 6)!,
        seven = s.find((m) => m.k === 7)!;
      if (six.phase.startsWith("wp 2") && seven.phase === "orbit") break;
    }
    console.log(`  after ${Math.round((Date.now() - t0) / 1000)} s: ${s.map((m) => `${m.k} ${m.phase || m.order}`).join(" · ")}`);
    expect(s.every((m) => m.alive)).toBeTrue();
    expect(s.find((m) => m.k === 5)!.phase).toBe("orbit");
    expect(s.find((m) => m.k === 6)!.phase).toMatch(/^wp [23]\/3/);
    expect(s.find((m) => m.k === 7)!.phase).toBe("orbit");
    await cine?.cue({ kind: "formed" });
    await film(8, "plans de la flotte");
    await app.stepDone(
      s
        .filter((m) => m.k > 1)
        .map((m) => `${m.k} ${m.phase}`)
        .join(", "),
    );

    await app.step("incarner Six en plein plan");
    await cine?.cue({ kind: "before-takeover", target: "wing:6" });
    await film(3, "avant l'incarnation");
    await cine?.aboard();
    type P = { p: number[] };
    const r = await app.js<{ why: string | null; m: P; now: P }>(`(() => {
      const w = __bh.camera.wing.list.find((x) => x.k === 6), m = { p: [...w.jet.p] };
      const why = __bh.camera.possess(6); const o = __bh.camera.netOwn(); return { why, m, now: { p: [...o.p] } }; })()`);
    expect(r.why).toBeNull();
    const off = Math.hypot(...[0, 1, 2].map((k) => r.now.p[k]! - r.m.p[k]!));
    expect(off).toBeLessThan(5);
    expect(await app.js<string[]>(`__bh.camera.nav.route.wps.map((w) => w.name)`)).toEqual(["STROP", "CANNES", "NICE"]);
    await cine?.cue({ kind: "takeover", left: "wing:6" });
    // (its holds — AP1 after 5 s: lib/held.ts —, then NAV: the FMGC flies the plan)
    await app.js(HELD_JS);
    console.log(`  NAV: ${await app.js<string>(`__bh.camera.navToggle()`)}`);
    const navOn = () =>
      app.js<{
        ap: boolean;
        lat: string;
        to: string | null;
        dist: number;
      }>(`(() => { const F = __bh.camera.a320Fmgc, g = __bh.camera.geoNow(), N = __bh.camera.nav;
        const W = N.route.wps[N.lnav?.active ?? 1]; const d = W && g ? Math.hypot((W.lat - g.lat) * 111195, (W.lon - g.lon) * 111195 * Math.cos(g.lat * Math.PI / 180)) : -1;
        return { ap: !!F?.ap, lat: String(F?.lat ?? ""), to: W?.name ?? null, dist: Math.round(d) }; })()`);
    const a = await navOn();
    await film(40, "Six piloté, NAV");
    const b = await navOn();
    console.log(`  NAV: ${JSON.stringify(a)} → ${JSON.stringify(b)}`);
    expect(b.ap).toBeTrue();
    expect(b.lat).toBe("NAV");
    // (nearer its point — or past it, the next one now)
    expect(b.to !== a.to || b.dist < a.dist - 3000).toBeTrue();
    await shot("w2-2-six-nav");
    expect((await fleet()).every((m) => m.alive)).toBeTrue();
    await app.stepDone(`Six incarné à ${off.toFixed(1)} m ; NAV vers ${b.to} (${b.dist} m)`);
    await cine?.cue({ kind: "end" });
    await film(5, "fin");
  }, 600_000);
});
