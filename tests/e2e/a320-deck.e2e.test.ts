import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";

// PLAN-A320 A6: the A320's flight deck worked with the mouse, by real pointer events (CDP), from the captain's seat
// lined up at Le Bourget — over a control its tip names it (FlightGear's label, in French); a click on the strobe
// switch lights the strobes, the wheel puts it back; the autobrake's MED button arms the autobrake; the parking brake's
// handle sets it; the flap lever turned a notch; the thrust levers dragged forward; the annunciators' test switch; the MCDU's
// INIT, and its ARRIVAL (PLAN-APPROCHES AP3): to KSFO, the FAA's ILS 28R via ARCHI inserted by its keys, RAD NAV on IGWQ 111.70.
// At the start, the scene still and its tracer in: no « Compiling the ray tracer » pill left up (PLAN-J7 J7-4 — frozen for minutes, 14 Nov).
// The ground spoilers (28 Dec 2026): their lever clicked arms them; a take-off rejected brings them out, and not when they are not armed.
// Duration: ~4 min on kerr-mini.
// Done when: the second rejected take-off read, the last test.

/** where the shots go (E2E_SHOTS=dir; none: not taken) */
const shots = process.env.E2E_SHOTS;
const shot = (app: App, name: string) => (shots ? app.shot(`${shots}/${name}.png`) : Promise.resolve());

describe.skipIf(!E2E)("the A320's flight deck by the mouse", () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({ width: 1440, height: 900, hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 60_000);
    await app.js(`(() => {
      __bh.settings.vessel = "a320";
      __bh.refresh();
      __bh.game.lineUp("Paris – Le Bourget");
      __bh.settings.shipMount = "cockpit";
      __bh.refresh();
      return true;
    })()`);
    // (the deck's mesh and maps loaded, drawn; the tracer compiled)
    await app.waitFor("!!__bh.renderer.ship.deckMats", 60_000);
    // (the scene's tracer in, on its progress — not the pill's text: on a still scene it stayed up, 240 s lost each run, 14 Nov 2026)
    await app.settled(60_000);
    await Bun.sleep(2000);
    // (J7-4: the pill closed once the image converged — it stayed « Compiling the ray tracer for this scene · 2 s » on the still deck)
    const pill = await app.js<string>(`document.querySelector(".asset-pill.show")?.textContent ?? ""`);
    console.log(`  the pill at the start: ${JSON.stringify(pill)}`);
    expect(pill).not.toMatch(/ray tracer|traceur/i);
  }, 400_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  /** The look turned to a control (its object's middle), and its place on the page [CSS px] — the canvas there. */
  const aim = async (what: string) => {
    const at = await app.js<{ p: number[] } | null>(`__bh.a320DeckAt(${JSON.stringify(what)})`);
    expect(at).not.toBeNull();
    const eye = [0.45, 3.22, 16.193];
    const d = at!.p.map((x, k) => x - eye[k]!);
    // (the ship's x the left; the seat's look 12° down)
    const yaw = (Math.atan2(-d[0]!, d[2]!) * 180) / Math.PI;
    const pitch = (Math.atan2(d[1]!, Math.hypot(d[0]!, d[2]!)) * 180) / Math.PI + 12;
    await app.js(`(__bh.camera.setLook(${yaw}, ${pitch}), true)`);
    await Bun.sleep(700);
    const r = await app.js<{ x: number; y: number; top: string } | null>(`(() => {
      const n = __bh.a320DeckAt(${JSON.stringify(what)})?.ndc;
      if (!n) return null;
      const c = [...document.querySelectorAll("canvas")].sort((a, b) => b.width * b.height - a.width * a.height)[0];
      const b = c.getBoundingClientRect();
      const x = b.left + (n[0] + 1) / 2 * b.width, y = b.top + (1 - n[1]) / 2 * b.height;
      return { x, y, top: document.elementFromPoint(x, y)?.tagName ?? "" };
    })()`);
    expect(r).not.toBeNull();
    expect(r!.top).toBe("CANVAS");
    return r!;
  };
  const click = async (p: { x: number; y: number }) => {
    await app.mouse("move", p.x - 2, p.y);
    await app.mouse("move", p.x, p.y);
    await app.mouse("down", p.x, p.y);
    await app.mouse("up", p.x, p.y);
    await Bun.sleep(200);
  };
  const label = (id: string | null) =>
    app.js<string | null>(
      `(() => { const c = __bh.renderer.ship.a320DeckMesh.controls[${id ?? -1}]; return c ? c.label ?? c.objects[0] : null; })()`,
    );

  test("the strobe switch: hovered, named; clicked on; the wheel off", async () => {
    const p = await aim("Strobe lights switch");
    await app.mouse("move", p.x - 2, p.y);
    await app.mouse("move", p.x, p.y);
    await Bun.sleep(200);
    const h = await app.js<{ hover: string | null; tip: string; shown: boolean }>(`({
      hover: __bh.camera.cockpit.input.hover,
      tip: document.querySelector("[data-testid=cockpit-tip]").textContent,
      shown: document.querySelector("[data-testid=cockpit-tip]").style.display !== "none",
    })`);
    expect(await label(h.hover)).toBe("Strobe lights switch");
    expect(h.shown).toBeTrue();
    expect(h.tip.length).toBeGreaterThan(3);
    await app.js(`(__bh.settings.strobeLights = false, true)`);
    await Bun.sleep(200);
    await click(p);
    expect(await app.js<boolean>(`__bh.settings.strobeLights`)).toBeTrue();
    await app.mouse("wheel", p.x, p.y, { deltaY: 50 });
    await Bun.sleep(200);
    expect(await app.js<boolean>(`__bh.settings.strobeLights`)).toBeFalse();
    await shot(app, "a320-deck-strobe");
  }, 60_000);

  test("the autobrake's MED button, the parking brake", async () => {
    await click(await aim("Autobrake Medium"));
    expect(await app.js<number>(`__bh.camera.a320.autobrake`)).toBe(2);
    await click(await aim("Parking brake"));
    expect(await app.js<boolean>(`__bh.camera.a320Park`)).toBeTrue();
    await shot(app, "a320-deck-autobrake");
  }, 60_000);

  test("the flap lever a notch down by the wheel, the thrust levers dragged forward", async () => {
    const f = await aim("Flaps");
    await app.mouse("move", f.x, f.y);
    await Bun.sleep(150);
    await app.mouse("wheel", f.x, f.y, { deltaY: 50 });
    await Bun.sleep(250);
    expect(await app.js<number>(`__bh.camera.airFlight.cfg.flaps`)).toBeCloseTo(0.25, 6);
    const t = await aim("Engine 1 throttle");
    await app.mouse("move", t.x, t.y);
    await app.mouse("down", t.x, t.y);
    for (let i = 1; i <= 10; i++) await app.mouse("move", t.x, t.y - 6 * i);
    await app.mouse("up", t.x, t.y - 60);
    const thr = await app.js<number>(`__bh.camera.pilot.throttle`);
    expect(thr).toBeGreaterThan(0.05);
    await app.js(`(__bh.camera.pilot.throttle = 0, true)`);
  }, 60_000);

  test("the annunciators' test: every light of the overhead on", async () => {
    await click(await aim("Annunciator light test switch"));
    expect(await app.js<number>(`__bh.renderer.a320Deck["controls/switches/annun-test"]`)).toBe(1);
    await app.js(`(__bh.camera.setLook(-15, 62), true)`);
    await Bun.sleep(1500);
    await shot(app, "a320-deck-annun-test");
  }, 60_000);

  test("the displays (A7): each drawn, lit, the ND's range knob read", async () => {
    // (every display drawn in the last seconds: its canvas's middle row not all black)
    await Bun.sleep(3000);
    const lit = await app.js<Record<string, number>>(`(() => {
      const D = __bh.renderer.a320Du, out = {};
      for (const n of ["PFD1", "PFD2", "ND1", "ND2", "UECAM", "LECAM", "IESI"]) {
        const c = D.canvasOf(n), x = c.getContext("2d").getImageData(0, 400, 1024, 224).data;
        let k = 0; for (let i = 0; i < x.length; i += 16) if (x[i] + x[i + 1] + x[i + 2] > 60) k++;
        out[n] = k;
      }
      return out;
    })()`);
    for (const [n, k] of Object.entries(lit)) expect(k, n).toBeGreaterThan(200);
    // (the ND's range a notch out by the deck's knob — fcu.setNDRange)
    const r0 = await app.js<number>(`__bh.renderer.a320Deck["instrumentation/efis/inputs/range-nm"]`);
    const k = await aim("ND range");
    await app.mouse("move", k.x, k.y);
    await Bun.sleep(150);
    await app.mouse("wheel", k.x, k.y, { deltaY: -50 });
    await Bun.sleep(300);
    expect(await app.js<number>(`__bh.renderer.a320Deck["instrumentation/efis/inputs/range-nm"]`)).toBe(r0 * 2);
    await app.js(`(__bh.camera.setLook(10, -12), true)`);
    await Bun.sleep(1500);
    await shot(app, "a320-deck-displays");
  }, 60_000);

  test("the FCU (A8): the A/THR button, the speed knob turned then pulled, its window", async () => {
    // (on the ground: the A/THR armed by its button; the speed knob's wheel preselects, its pull selects)
    await app.js(`(__bh.camera.a320Fmgc && (__bh.camera.a320Fmgc.athr = false), true)`);
    await click(await aim("a-thr"));
    expect(await app.js<boolean>(`__bh.camera.a320Fmgc.athr`)).toBeTrue();
    const k = await aim("spd-sel");
    await app.mouse("move", k.x, k.y);
    await Bun.sleep(150);
    const s0 = await app.js<number>(`__bh.camera.a320Fmgc.spd`);
    for (let n = 0; n < 4; n++) await app.mouse("wheel", k.x, k.y, { deltaY: -50 });
    await Bun.sleep(200);
    expect(await app.js<number>(`__bh.camera.a320Fmgc.spd`)).toBe(s0 + 4);
    // (the window shows it: the deck's property)
    await Bun.sleep(600);
    expect(await app.js<number>(`__bh.renderer.a320Deck["it-autoflight/input/kts-display"]`)).toBe(s0 + 4);
    expect(await app.js<number>(`__bh.renderer.a320Deck["it-autoflight/custom/show-spd"]`)).toBe(1);
    await shot(app, "a320-deck-fcu");
  }, 60_000);

  test("the MCDU (A9): INIT, FROM/TO typed on its keys, the plan built", async () => {
    await click(await aim("init.cpt"));
    for (const k of "LFPG/EGLL") await click(await aim(k === "/" ? "/.cpt" : `${k.toLowerCase()}.cpt`));
    await click(await aim("R1.cpt"));
    await Bun.sleep(300);
    const wps = await app.js<string[]>(`__bh.camera.nav.route.wps.map((w) => w.name)`);
    expect(wps[0]).toBe("LFPG");
    expect(wps.at(-1)).toBe("EGLL");
    expect(await app.js<string | null>(`__bh.camera.a320Fmgc.fms.to`)).toBe("EGLL");
    // (the MCDU's screen drawn: its canvas lit)
    const lit = await app.js<number>(`(() => {
      const x = __bh.renderer.a320Du.canvasOf("MCDU1").getContext("2d").getImageData(0, 0, 1024, 864).data;
      let k = 0; for (let i = 0; i < x.length; i += 64) if (x[i] + x[i + 1] + x[i + 2] > 120) k++;
      return k;
    })()`);
    expect(lit).toBeGreaterThan(300);
    await app.js(`(__bh.camera.setLook(30, -38), __bh.settings.fov = 40, true)`);
    await Bun.sleep(1500);
    await shot(app, "a320-deck-mcdu");
  }, 120_000);

  test("ARRIVAL (PLAN-APPROCHES AP3): to KSFO, LAT REV at the destination, its FAA ILS 28R via ARCHI inserted by the keys; RAD NAV on IGWQ", async () => {
    // (San Francisco's tile in — its runways, its approaches: INIT knows only the fields whose tile is in)
    await app.js(`__bh.sys.approaches("KSFO").then((l) => l.length)`);
    const key = async (name: string) => click(await aim(name));
    // (the MCDU's page keys and its slew key: their objects on the deck — f-pln.cpt, radnav.cpt, up.cpt)
    const [fpln, radnav, up] = ["f-pln.cpt", "radnav.cpt", "up.cpt"];
    await key("init.cpt");
    for (const k of "LFPG/KSFO") await key(k === "/" ? "/.cpt" : `${k.toLowerCase()}.cpt`);
    await key("R1.cpt");
    expect(await app.js<string>(`__bh.camera.nav.route.wps.at(-1).name`)).toBe("KSFO");
    // (F-PLN: the destination's line — LAT REV —, ARRIVAL>)
    await key(fpln);
    const line = await app.js<number>(`__bh.camera.nav.route.wps.length - 1 + 1`);
    await key(`L${Math.min(line, 6)}.cpt`);
    expect(await app.js<string>(`__bh.a320Mcdu(0).pageId`)).toBe("latrev");
    await key("R1.cpt");
    expect(await app.js<string>(`__bh.a320Mcdu(0).pageId`)).toBe("arrival");
    // (the list scrolled to the ILS 28R — the slew key —, chosen; then its VIAS scrolled to ARCHI, chosen; INSERT)
    const k = await app.js<number>(`__bh.camera.approachesAt("KSFO").findIndex((a) => a.id === "I28R")`);
    expect(k).toBeGreaterThanOrEqual(0);
    for (let i = 0; i < k; i++) await key(up);
    await key("L3.cpt");
    expect(await app.js<string | null>(`__bh.a320Mcdu(0).arrApp`)).toBe("I28R");
    const j = await app.js<number>(
      `__bh.camera.approachesAt("KSFO").find((a) => a.id === "I28R").transitions.findIndex((t) => t[0].fix === "ARCHI") + 1`,
    );
    for (let i = 0; i < Math.max(j - 2, 0); i++) await key(up);
    await key(`L${3 + j - Math.max(j - 2, 0)}.cpt`);
    expect(await app.js<string | null>(`__bh.a320Mcdu(0).arrVia`)).toBe("ARCHI");
    await app.js(`(__bh.camera.setLook(30, -38), __bh.settings.fov = 40, true)`);
    await Bun.sleep(800);
    await shot(app, "a320-deck-arrival");
    await key("R6.cpt");
    const st = await app.js<{ field: string; approach: string; via: string }>(`__bh.camera.approachSel`);
    expect(st).toMatchObject({ field: "KSFO", approach: "I28R", via: "ARCHI" });
    const wps = await app.js<string[]>(`__bh.camera.nav.route.wps.map((w) => w.name)`);
    console.log(`  the plan: ${wps.join(" ")}`);
    // (the runway's threshold is a point of the plan, before the field: tests/a320-published-arrival.test.ts)
    expect(wps.slice(-8)).toEqual(["ARCHI", "ZILED", "GIRRR", "DUMBA", "CEPIN", "AXMUL", "RW28R", "KSFO"]);
    // (RAD NAV: the real localizer)
    await key(radnav);
    const ls = await app.js<string>(
      `(() => { const m = __bh.a320Mcdu(0); return (m.current.screen(m).lines[2].l ?? []).map((r) => r.t).join(""); })()`,
    );
    expect(ls).toBe("IGWQ/111.70");
    await app.js(`(__bh.camera.setLook(30, -38), __bh.settings.fov = 40, true)`);
    await Bun.sleep(800);
    await shot(app, "a320-deck-radnav");
  }, 180_000);

  test("the ground spoilers: their lever clicked, armed, said on the ECAM; out when a take-off is rejected; not armed, they stay in", async () => {
    const cam = "__bh.camera";
    await app.js(`(__bh.game.lineUp("Paris – Le Bourget"), __bh.settings.fov = 60, ${cam}.a320Park = false, true)`);
    await app.waitFor(`${cam}.a320 && ${cam}.a320Splr === "off"`, 20_000);
    const lever = "Click to arm ground spoilers, scroll for speedbrakes";
    await click(await aim(lever));
    expect(await app.js<string>(`${cam}.a320Splr`)).toBe("armed");
    await app.js(`(${cam}.setLook(0, -22), true)`);
    await Bun.sleep(1200);
    await shot(app, "a320-deck-spoilers-armed");
    /** full thrust to 90 kt, the levers to idle: the panels two seconds later [deg] */
    const reject = async () => {
      await app.js(`(${cam}.airFlight.cfg.flaps = 0.25, ${cam}.a320Park = false, ${cam}.pilot.throttle = 1, true)`);
      await app.waitFor(`(${cam}.airFlight.last?.speed ?? 0) > 46`, 60_000);
      await app.js(`(${cam}.pilot.throttle = 0, __bh.settings.shipMount = "around", __bh.refresh(), __bh.camera.viewReset(), true)`);
      await Bun.sleep(2000);
      return app.js<number[]>(`${cam}.a320.spoilers.map(Math.round)`);
    };
    const out = await reject();
    await shot(app, "a320-spoilers-out");
    expect(Math.min(...out)).toBeGreaterThan(45);
    // (the same without the lever)
    await app.js(`(__bh.game.lineUp("Paris – Le Bourget"), true)`);
    await app.waitFor(`${cam}.a320 && ${cam}.a320Splr === "off" && (${cam}.airFlight.last?.speed ?? 0) < 1`, 20_000);
    const left = await reject();
    await shot(app, "a320-spoilers-in");
    console.log(`  armed ${out.join(" ")} · not armed ${left.join(" ")}`);
    expect(Math.max(...left)).toBeLessThan(12);
    expect(app.cdp.errors).toEqual([]);
  }, 180_000);
});
