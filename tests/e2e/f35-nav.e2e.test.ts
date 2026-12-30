import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";
import { MONITOR_INIT, MONITOR_STEP, type Monitor, monitorProblems } from "./lib/held";

// PLAN-F35 F8: a flight plan made by hand — ⇧O opens its panel, clicks on the map add its waypoints, an airfield
// from the list —, then flown by NAV (⇧M): each point passed in turn, the altitudes and speeds of the plan
// flown, its end reached over Edwards; the route and the bingo on the cockpit's display.
// Done when: the hub's flight on the final flown by hand, the plan made by clicks (its waypoints, the arrival), NAV flown to its
// end over Edwards, the step monitor conforming (rule 13).
// Duration: ~1 min on this Mac (one run).

describe.skipIf(!E2E)("the F-35's flight plan", () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({ width: 1600, height: 1000, hash: "scene=game:artemis", tiles: false });
    await app.waitFor("__bh.camera.piloting", 120_000);
    await app.js(`(() => { __bh.freeze(true); __bh.game.setDate("2067-06-21T17:30"); __bh.settings.vessel = "f35";
      for (let i = 0; i < 5; i++) __bh.step(1 / 30);
      // (in the air north-east of Edwards, heading 040° away from it: the plan flies it round and home)
      __bh.game.glideTo("Edwards", 30, 3.0, 230);
      const c = __bh.camera; c.pilot.setAuto("none"); c.pilot.auto = "none"; c.pilot.throttle = 0.7; c.pilot.engineNow = 0.7;
      for (let i = 0; i < 30; i++) __bh.step(1 / 30);
      return 1; })()`);
  }, 180_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("the flight hub: Le Bourget at dusk, overcast, half fuel, a plan to Edwards — on final, flown by hand", async () => {
    await app.scenario("LFPB 25 · F-35 · the hub's final at dusk, by hand");
    await app.js(`(() => { __bh.flight.hub.open(); return 1; })()`);
    await app.waitFor(`!!document.querySelector("[data-testid=flight-hub]")`, 5000);
    for (const id of ["fhb-field-LFPB", "fhb-start-final", "fhb-hour-dusk", "fhb-wx-overcast", "fhb-fuel-0.5", "fhb-dest-KEDW"])
      await app.click(`[data-testid="${id}"]`);
    await app.shot(`${process.env.E2E_SHOTS ?? "/tmp"}/f35-flight-hub.png`);
    await app.click("[data-testid=fhb-go]");
    const r = await app.js<{
      v: string;
      wx: string;
      fuel: number;
      alt: number;
      lat: number;
      lon: number;
      hourLocal: number;
      route: string[];
      auto: string;
      gear: boolean;
    }>(`(() => {
      for (let i = 0; i < 5; i++) __bh.step(1 / 30);
      const c = __bh.camera; const g = c.geoNow(); const d = new Date(__bh.game.date().replace(" ", "T") + "Z");
      return { v: __bh.fleet.active, wx: __bh.settings.weather, fuel: __bh.fleet.fuel.f35, alt: g.alt, lat: g.lat, lon: g.lon,
        hourLocal: ((d.getUTCHours() + d.getUTCMinutes() / 60 + g.lon / 15) % 24 + 24) % 24, route: c.nav.route.wps.map((w) => w.name), auto: c.pilot.auto, gear: c.gearDown || __bh.settings.autoGear };
    })()`);
    console.log(`  ${JSON.stringify(r)}`);
    expect(r.v).toBe("f35");
    expect(r.wx).toBe("overcast");
    expect(r.fuel).toBeCloseTo(6125 / 2, -1);
    expect(Math.abs(r.lat - 48.96)).toBeLessThan(0.3);
    expect(Math.abs(r.alt - 950)).toBeLessThan(300);
    expect(Math.abs(r.hourLocal - 18.6)).toBeLessThan(0.3);
    expect(r.route).toEqual(["LFPB", "KEDW"]);
    expect(r.auto).toBe("none");
    expect(r.gear).toBe(true);
  }, 120_000);

  test("⇧O: the panel; clicks on the map add waypoints, the airfield list the arrival", async () => {
    await app.scenario("F-35 · ⇧O the plan by clicks");
    // (back where the plan is made: north-east of Edwards, in the air, no plan, the tanks full)
    await app.js(`(() => { const c = __bh.camera; c.nav.route.wps.length = 0; c.routeChanged(); __bh.game.glideTo("Edwards", 30, 3.0, 230);
      c.pilot.setAuto("none"); c.pilot.auto = "none"; c.pilot.throttle = 0.7; c.pilot.engineNow = 0.7; __bh.fleet.fuel.f35 = 6125;
      for (let i = 0; i < 30; i++) __bh.step(1 / 30); return 1; })()`);
    await app.press("KeyO", "O", { shift: true });
    await app.waitFor(`!!document.querySelector("[data-testid=route-panel]")`, 5000);
    await app.click("[data-testid=rp-here]");
    // (two clicks on the map, apart: two user points, 45 km east and 50 km north of the craft, then 55 km west and 25 km north)
    await app.js(`(() => { __bh.flight.hud.tacMap.setRange(110); return 1; })()`);
    await Bun.sleep(900);
    for (const [east, north] of [
      [45, 50],
      [-55, 25],
    ] as const) {
      const p = await app.js<{ x: number; y: number }>(`(() => { const g = __bh.camera.geoNow();
        return __bh.flight.hud.tacMap.screenOf(g.lat + ${north} / 111.2, g.lon + ${east} / (111.2 * Math.cos((g.lat * Math.PI) / 180))); })()`);
      await app.mouse("move", p.x, p.y);
      await app.mouse("down", p.x, p.y);
      await app.mouse("up", p.x, p.y);
      await Bun.sleep(400);
    }
    // (the arrival by the search, its card's « Add to the plan »)
    await app.js(
      `(() => { const f = document.querySelector("[data-testid=jm-find]"); f.focus(); f.value = "KEDW"; f.dispatchEvent(new Event("input", { bubbles: true })); return 1; })()`,
    );
    await app.waitFor(`/KEDW/.test(document.querySelector(".jm-hit")?.textContent ?? "")`, 15_000);
    await app.click(".jm-hit");
    await app.click("[data-testid=jm-add]");
    await Bun.sleep(500);
    const names = await app.js<string[]>(`__bh.camera.nav.route.wps.map((w) => w.name)`);
    console.log(`  route: ${names.join(" → ")}`);
    expect(names.length).toBe(4);
    expect(names[1]).toBe("WP01");
    expect(names[3]).toBe("KEDW");
    expect(await app.js<number>(`document.querySelectorAll("[data-testid^=rp-wp-]").length`)).toBe(4);
    await app.shot(`${process.env.E2E_SHOTS ?? "/tmp"}/f35-route-panel.png`);
    await app.press("Escape");
  }, 60_000);

  test("⇧M: NAV flies it — each point passed, the arrival's altitude and speed, its end over the field", async () => {
    await app.scenario("F-35 · ⇧M NAV to Edwards");
    await app.js(
      `(() => { const R = __bh.camera.nav.route; R.wps[3].alt = 2500; R.wps[3].spd = 160; __bh.camera.routeChanged(); return 1; })()`,
    );
    await app.press("KeyM", "M", { shift: true });
    expect(await app.js<boolean>(`__bh.camera.nav.on.l && __bh.camera.nav.on.v`)).toBe(true);
    const r = await app.js<{ log: string[]; passed: number[]; end: number; alt: number; spd: number; ann: string; mon: Monitor }>(`(() => {
      const c = __bh.camera; const log = [], passed = []; let t = 0, ann = "";
      ${MONITOR_INIT}
      for (let k = 0; k < 1500 * 30; k++) {
        __bh.step(1 / 30); t += 1 / 30;
        ${MONITOR_STEP}
        const o = c.nav.last.l; if (o && o.passed >= 0) passed.push(o.passed);
        if (c.nav.say) { log.push(Math.round(t) + " s " + c.nav.say); c.nav.say = null; }
        if (k === 300) ann = JSON.stringify([c.nav.on.l, c.nav.on.v]);
        if (!c.nav.on.l) break;
      }
      const g = c.geoNow(); const R = c.nav.route.wps; const f = R[R.length - 1];
      const end = Math.hypot((g.lat - f.lat) * 111e3, (g.lon - f.lon) * 111e3 * Math.cos(f.lat * Math.PI / 180));
      return { log, passed, end, alt: g.alt, spd: c.airFlight.last.speed, ann, mon: window.__mon };
    })()`);
    console.log(r.log.map((l) => `  ${l}`).join("\n"));
    expect(r.passed).toEqual([1, 2]);
    expect(r.end).toBeLessThan(600);
    expect(Math.abs(r.alt - 2500)).toBeLessThan(400);
    expect(Math.abs(r.spd - 160)).toBeLessThan(20);
    // (rule 13 of E2E-VOLS: NAV flown as a pilot would — LNAV/VNAV holding it, never at idle with nobody on the thrust, never near the stall)
    const prob = monitorProblems(r.mon);
    console.log(`  rule 13: ${JSON.stringify(r.mon)}${prob.length ? ` — ${prob.join("; ")}` : " — conforms"}`);
    expect(prob).toEqual([]);
  }, 300_000);
});
