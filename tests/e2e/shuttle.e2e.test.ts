import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { deckHand } from "./lib/shuttle-deck";

// The Space Shuttle in the game (PLAN-NAVETTE-HELICOPTERES N1): the orbiter flown in orbit then at rest on Edwards' runway, its model, its maps and its moving parts drawn.
// It takes the pictures judged: the orbiter in orbit from above, the bay shut then open, its black belly, its tail; on its gear on the runway, from the side and from ahead.
// Then its landing (N2): the glide from 80 km out to Edwards' runway by its autopilot, at fixed steps, its flight's record written
// (landing.json) and seen on final, at the flare, its wheels down, its chute reefed, open, let go, stopped.
// And the whole way back (N3): from a 340 km orbit, the entry autopilot alone — the deorbit planned, burnt, the entry by the Shuttle's own
// guidance, its S-turns, the hand-over, the landing at Edwards by day —, at fixed steps, its record written (return.json) and seen on the way.
// Its flight deck (N7–N9): seen from both seats, overhead, centre and aft, its eleven displays drawn; its controls worked by a real mouse
// (a display's keys, the computers' keyboard, a power switch, the gear refused unarmed then down, the bay's doors, AUTO and CSS, a tooltip).
// Its propulsion (N4): the two orbital engines, the thrusters of a roll, of the nose, the four aft ones lit and seen from outside, what they
// burn; panels C3 and O8 worked by the mouse (the orbital autopilot's buttons, an engine's arming, a helium valve), the pages SPEC 23 and
// DEORB MNVR, « ITEM 2 EXEC ».
// SHUTTLE_OUT (remote-results/shuttle), SHUTTLE_ONLY=orbit|cockpit|controls|propulsion|ground|landing|return for one part.
// Duration: ~1.5 min a part on the M1 Max (boot, the orbiter's maps, the runway's ground), ~7 min all.
// Done when: the orbiter drawn at each view (its rig's parts posed, its maps bound), at rest on its gear on the runway, no page error.

const OUT = process.env.SHUTTLE_OUT ?? "remote-results/shuttle";
const ONLY = process.env.SHUTTLE_ONLY ?? "";

describe.skipIf(!E2E)("the Space Shuttle", () => {
  let app: App;
  const steps = (n: number) => app.js(`(() => { for (let i = 0; i < ${n}; i++) __bh.step(1 / 30); return 1; })()`);
  /** an outside view about the craft: yaw, pitch [°], distance [m] */
  const around = async (yaw: number, pitch: number, dist: number, name: string) => {
    await app.js(`(() => { __bh.settings.shipMount = "around"; __bh.refresh();
      for (let i = 0; i < 60; i++) { Object.assign(__bh.camera.outside, { yaw: ${yaw}, pitch: ${pitch}, dist: ${dist} }); __bh.step(1 / 30); } return 1; })()`);
    await app.shot(`${OUT}/${name}.png`);
  };
  const displays = (name: string) => deckHand(app, OUT).displays(name);
  /** its orbit's place by day: at 17:00 UTC the Sun stands over 23° N, 75° W; 35° east of it, the Sun lighting it from a side */
  const byDay = async () => {
    await app.js(`(() => { __bh.game.setDate("2026-06-21T17:00:00Z"); __bh.game.orbit("earth", { altKm: 340, inc: 28.5, nu: 0 });
      __bh.freeze(true); __bh.step(1 / 30); return 1; })()`);
    return app.js<number>(`(() => { let best = 0, h = 999; for (let nu = 0; nu < 360; nu += 20) {
        __bh.game.orbit("earth", { altKm: 340, inc: 28.5, nu }); __bh.step(1 / 30);
        const g = __bh.camera.geoNow(); if (!g) continue;
        const s = Math.hypot(((g.lon + 40 + 540) % 360) - 180, g.lat - 20); if (s < h) { h = s; best = nu; } }
      if (h > 40) throw new Error("no place of the orbit by day: " + h);
      return best; })()`);
  };
  const go = (what: string, eye: number[], click = true) => deckHand(app, OUT).go(what, eye, click);
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ hash: "scene=game:artemis", lang: "fr", width: 1440, height: 810, tiles: true });
    app.steps(["la navette choisie", "en orbite", "la propulsion", "l'atterrissage", "le retour d'orbite", "sur la piste"]);
    await app.step("la navette choisie");
    await app.waitFor("__bh.camera.piloting", 30_000);
    await app.js(
      `(() => { Object.assign(__bh.settings, { vessel: "shuttle", dof: false, motionBlur: 0, dynamicResolution: false, pixelRatio: 1.5,
      realtimeSubsampling: 1 }); return 1; })()`,
    );
    await app.waitFor(`__bh.fleet.active === "shuttle"`, 30_000);
    await app.waitFor(`!!__bh.renderer.ship.shuttle && !!__bh.renderer.ship.shuttleMaps`, 60_000);
    await app.stepDone("maillage et textures chargés");
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test.skipIf(!!ONLY && ONLY !== "orbit")(
    "in orbit: the orbiter, its bay shut and open",
    async () => {
      await app.step("en orbite");
      const nu = await byDay();
      await app.js(`(() => { __bh.game.orbit("earth", { altKm: 340, inc: 28.5, nu: ${nu} }); return 1; })()`);
      await steps(10);
      await app.settled(180_000);
      await around(150, 25, 48, "orbit-front");
      await around(35, 30, 48, "orbit-rear");
      await around(120, -40, 48, "orbit-belly");
      // (the doors take 63 s of real time: seen begin, then held open for the picture)
      const door = (k = "left") => `__bh.renderer.shuttlePose.props["fdm/jsbsim/systems/mechanical/pb-door-${k}-animation"]`;
      expect(await app.js<number>(door())).toBe(1);
      // (frozen, they hold: the time let go)
      await app.js(`(() => { __bh.camera.shuttleBay = true; __bh.freeze(false); return 1; })()`);
      await app.waitFor(`${door()} < 0.99 && ${door("right")} < 0.99`, 10_000);
      await app.js(
        `(() => { __bh.freeze(true); for (const k of ["left", "right"]) __bh.renderer.shuttleForce[\`fdm/jsbsim/systems/mechanical/pb-door-\${k}-animation\`] = 0.2; return 1; })()`,
      );
      await around(140, 50, 44, "orbit-bay");
      await around(20, 60, 44, "orbit-bay-rear");
      await app.js(`(() => { __bh.renderer.shuttleForce = {}; return 1; })()`);
      expect(app.cdp.errors).toEqual([]);
      await app.stepDone("quatre vues");
    },
    300_000,
  );

  test.skipIf(!!ONLY && ONLY !== "cockpit")(
    "its flight deck: from the commander's seat, the pilot's, the overhead, the centre, the aft station",
    async () => {
      await app.step("le poste");
      await app.js(`(() => { __bh.game.setDate("2026-06-21T17:30:00Z"); __bh.game.lineUp("Edwards"); __bh.freeze(true);
        __bh.settings.shipMount = "cockpit"; __bh.refresh(); __bh.camera.viewReset?.(); return 1; })()`);
      await app.waitFor(`!!__bh.renderer.ship.deckOf("shuttle") && !!__bh.renderer.ship.shuttleDeckMaps`, 60_000);
      await steps(20);
      await app.waitFor(`!!__bh.renderer.ship.families.get("shuttle-deck")?.pipe`, 60_000);
      await app.settled(180_000);
      // (about the cabin: the eye's place in the craft's frame, its look [°] — right > 0, up > 0)
      const seat = async (eye: number[], yaw: number, pitch: number, fov: number, name: string) => {
        await app.js(`(() => { __bh.settings.shipMount = "cabin"; __bh.settings.fov = ${fov}; __bh.refresh(); __bh.step(1 / 30);
          __bh.camera.cabinCam.eye = ${JSON.stringify(eye)}; __bh.camera.setLook(${yaw}, ${pitch}); return 1; })()`);
        await steps(40);
        await app.shot(`${OUT}/deck-${name}.png`);
      };
      const dbg = `(() => { const r = __bh.renderer, s = r.ship; return { mount: __bh.settings.shipMount, ship: __bh.settings.ship, see: r.seeThrough,
        drawn: !!s.deckMats, draws: s.draws.map((d) => [d.mesh.family ?? "", d.inst]), cull: s.lastCull, pose: r.shipPose, fam: [...s.families.keys()] }; })()`;
      await steps(30);
      console.log("seat:", JSON.stringify(await app.js(dbg)));
      await app.shot(`${OUT}/deck-0-seat.png`);
      await seat([0.6, 5.17, 11.85], 0, -10, 60, "1-commander");
      await seat([0.6, 5.17, 11.75], 35, -35, 65, "2-panel");
      await seat([-0.6, 5.17, 11.85], 0, -25, 65, "3-pilot");
      await seat([0, 5.05, 11.5], 0, 50, 70, "4-overhead");
      await seat([0, 5.15, 11.6], 0, -60, 65, "5-centre");
      await seat([0, 5.2, 11.4], 180, 0, 75, "6-aft");
      await seat([0, 5.3, 10.9], 0, -12, 80, "7-whole");
      await app.js(
        `(() => { __bh.settings.shipMount = "cockpit"; __bh.settings.fov = 60; __bh.refresh(); __bh.camera.viewReset?.(); return 1; })()`,
      );
      await steps(60);
      console.log("seat:", JSON.stringify(await app.js(dbg)));
      await app.shot(`${OUT}/deck-8-seat.png`);
      await displays("deck-displays");
      const cull = await app.js<unknown>(`({ ...__bh.renderer.ship.lastCull })`);
      console.log("deck:", JSON.stringify(cull));
      expect(app.cdp.errors).toEqual([]);
      await app.stepDone("six vues");
    },
    300_000,
  );

  // (the pointer's own way: the look turned to a control, a real mouse on it — its tooltip, its click, the game's answer)
  test.skipIf(!!ONLY && ONLY !== "cockpit" && ONLY !== "controls")(
    "its controls under the mouse: the displays' keys, a keyboard, a power switch, the gear, the bay, the autopilot",
    async () => {
      await app.step("les commandes");
      await app.js(`(() => { __bh.freeze(false); __bh.camera.shuttleBay = false; __bh.game.setDate("2026-06-21T17:00:00Z");
        __bh.game.orbit("earth", { altKm: 340, inc: 28.5, nu: 0 }); __bh.settings.shipMount = "cabin"; __bh.settings.fov = 60; __bh.refresh(); return 1; })()`);
      await app.waitFor(`!!__bh.renderer.ship.deckMats && !!__bh.renderer.shuttleDu`, 60_000);
      // (the view's glide to the cabin done)
      await app.waitFor(`!__bh.camera.mountAnim`, 10_000);
      // (the orbit's own kernels compiled: images at their pace, the clicks answered at once)
      await app.settled(60_000);

      const seat = [0.6, 5.1, 11.9],
        mid = [0, 5.0, 11.75];
      const pages = `__bh.renderer.shuttleDu && __bh.shuttleDeck.pages`;
      // a display's edge keys: its menu up, then the subsystems, then the surfaces
      const c1 = () => app.js<{ show: string; menu: string }>(`({ ...${pages}.mdu.L2 })`);
      await go("MFDL2_B1".replace("L2", "2"), seat);
      expect((await c1()).menu).toBe("main");
      await go("MFD2_B3", seat);
      expect(await c1()).toEqual({ show: "oms", menu: "subsystem" });
      await app.shot(`${OUT}/deck-c-edge.png`);
      // the left keyboard: SPEC 7 8 PRO — the systems' summary on CRT 1
      for (const k of ["key_spec", "key_7", "key_8"]) await go(k, mid);
      expect(await app.js<string>(`${pages}.dps[0].pad`)).toBe("SPEC 78");
      await app.shot(`${OUT}/deck-c-keys.png`);
      await go("key_pro", mid);
      expect(await app.js<string>(`${pages}.dps[0].page`)).toBe("sm");
      // a display's power off, on again
      const pwr = `__bh.shuttleDeck.props["fdm/jsbsim/systems/electrical/display/C2-pwr-switch"]`;
      await go("C2-disp-pwr", mid);
      expect(await app.js<number>(pwr)).toBe(0);
      await go("C2-disp-pwr", mid);
      expect(await app.js<number>(pwr)).toBe(1);
      // the gear: refused unarmed, down once armed
      await go("button_landing_gear_down_cmd", seat);
      expect(await app.js<boolean>(`__bh.camera.gearDown`)).toBeFalse();
      await go("button_landing_gear_arm_cmd", seat);
      await go("button_landing_gear_down_cmd", seat);
      expect(await app.js<boolean>(`__bh.camera.gearDown`)).toBeTrue();
      await app.js(`(() => { __bh.camera.gearDown = false; return 1; })()`);
      // the payload bay doors' switch, on the aft right panel
      await go("pb-door-auto", [-0.4, 5.05, 11.2]);
      expect(await app.js<boolean>(`__bh.camera.shuttleBay`)).toBeTrue();
      await app.shot(`${OUT}/deck-c-bay.png`);
      // the entry's autopilot by the pitch AUTO push-button, let go by CSS
      await go("button_pitch_auto_cmd", seat);
      expect(await app.js<string>(`__bh.camera.pilot.auto`)).toBe("entry");
      await go("button_pitch_css_cmd", seat);
      expect(await app.js<string>(`__bh.camera.pilot.auto`)).toBe("none");
      // the first nozzles' isolation valve: turned, its system follows
      const tvc = `__bh.camera.orbiter.state.sw["apu/apu/tvc-isolation-valve-status"]`;
      const was = await app.js<number>(`${tvc} ?? 1`);
      expect(await go("tvc-iso-vlv-sys1", mid)).toMatch(/OPEN|CLOSE/);
      expect(await app.js<number>(tvc)).not.toBe(was);
      expect(app.cdp.errors).toEqual([]);
      await app.stepDone("onglets, clavier, train, soute, pilote automatique");
    },
    120_000,
  );

  // (N4: the engines and the thrusters as they are seen and commanded; what they do to its flight: tests/shuttle-prop-flight.test.ts)
  test.skipIf(!!ONLY && ONLY !== "propulsion")(
    "its propulsion: the orbital engines and the thrusters lit, their panels, the computers' pages",
    async () => {
      await app.step("la propulsion");
      const nu = await byDay();
      const place = `__bh.game.setDate("2026-06-21T17:00:00Z"); __bh.game.orbit("earth", { altKm: 340, inc: 28.5, nu: ${nu} });`;
      await app.js(
        `(() => { __bh.camera.shuttleBay = false; ${place} __bh.freeze(true); __bh.camera.pilot.setHold("prograde"); return 1; })()`,
      );
      await steps(10);
      await app.settled(180_000);
      await steps(1200);
      type Info = {
        kg: Record<string, number>;
        firing: string[];
        oms: number[];
        engines: string;
        mode: string;
        arm: { left: boolean };
        dap: { set: string };
      };
      const info = () => app.js<Info>(`__bh.camera.shuttlePropInfo()`);
      const speed = () => app.js<number>(`(() => { return __bh.camera.spent * 299792458; })()`);
      /** some seconds of flight, a hand on the stick or on the lever, seen from outside at the end */
      const lit = async (name: string, stick: string, throttle: number, sec: number, view: [number, number, number]) => {
        await app.js(`(() => { const c = __bh.camera; __bh.settings.shipMount = "around"; __bh.refresh();
          for (let i = 0; i < ${Math.round(sec * 30)}; i++) { c.touchInput = { pitch: 0, yaw: 0, roll: 0, ${stick} }; c.pilot.throttle = ${throttle};
            Object.assign(c.outside, { yaw: ${view[0]}, pitch: ${view[1]}, dist: ${view[2]} }); __bh.step(1 / 30); } return 1; })()`);
        const i = await info();
        await app.shot(`${OUT}/${name}.png`);
        console.log(`  ${name}: ${i.firing.join(" ")} · OMS ${i.oms.join("/")}`);
        return i;
      };
      const k0 = (await info()).kg,
        s0 = await speed();
      const both = await lit("prop-1-oms", "", 1, 6, [28, 16, 44]);
      expect(both.oms).toEqual([1, 1]);
      expect((await speed()) - s0).toBeWithin(2.4, 3.6);
      expect(k0.omsL! - both.kg.omsL!).toBeWithin(40, 60);
      await lit("prop-cut", "", 0, 6, [28, 16, 44]);
      await app.js(`(() => { __bh.camera.pilot.setHold("none"); return 1; })()`);
      // (the rate still building: at 2°/s the jets are quiet)
      const roll = await lit("prop-2-roll", "roll: 1", 0, 0.7, [40, 25, 46]);
      expect(roll.firing.length).toBeGreaterThan(3);
      await lit("prop-still", "", 0, 6, [40, 25, 46]);
      const pitch = await lit("prop-3-nose", "pitch: 1", 0, 0.7, [150, 18, 40]);
      expect(pitch.firing.some((j) => j[0] === "F")).toBe(true);
      await lit("prop-still", "", 0, 6, [40, 25, 46]);
      await app.js(`(__bh.camera.shuttleEngines("rcs"), 1)`);
      const aft = await lit("prop-4-aft", "", 1, 3, [15, 20, 40]);
      expect(aft.firing.filter((j) => j[2] === "A").sort()).toEqual(["L1A", "L3A", "R1A", "R3A"]);
      await lit("prop-still", "", 0, 6, [40, 25, 46]);

      // ---- its panels, a real mouse
      await app.js(`(() => { const c = __bh.camera; c.shuttleEngines("both"); c.touchInput = { pitch: 0, yaw: 0, roll: 0 }; __bh.freeze(false); ${place}
        __bh.settings.shipMount = "cabin"; __bh.settings.fov = 60; __bh.refresh(); return 1; })()`);
      await app.waitFor(`!!__bh.renderer.ship.deckMats && !!__bh.renderer.shuttleDu && !__bh.camera.mountAnim`, 60_000);
      await app.settled(60_000);
      const mid = [0, 5.0, 11.75];
      const lamp = (k: string) => app.js<number>(`Number(__bh.shuttleDeck.props["fdm/jsbsim/systems/ap/orbital-dap-${k}"] ?? 0)`);
      await go("button-cmd-od-control-lvlh", mid);
      expect((await info()).mode).toBe("lvlh");
      await app.waitFor(`Number(__bh.shuttleDeck.props["fdm/jsbsim/systems/ap/orbital-dap-lvlh"]) === 1`, 5000);
      expect(await lamp("inertial")).toBe(0);
      await go("button-cmd-od-control-select-b", mid);
      expect((await info()).dap.set).toBe("B");
      await app.shot(`${OUT}/prop-5-c3.png`);
      await go("button-cmd-od-control-select-a", mid);
      await go("button-cmd-od-control-inrtl", mid);
      expect((await info()).mode).toBe("inrtl");
      // (from the place it is at — ARM/PRESS, ARM — to OFF, then on)
      const arm = `Number(__bh.shuttleDeck.props["fdm/jsbsim/systems/oms-hardware/engine-left-arm-cmd"])`;
      for (let k = await app.js<number>(arm); k < 3; k++) await go("oms-eng-left", mid);
      expect(await app.js<number>(arm)).toBe(0);
      expect((await info()).arm.left).toBe(false);
      await go("oms-eng-left", mid);
      expect((await info()).arm.left).toBe(true);
      // (overhead, panel O8: a helium valve shut, its talkback, then open)
      // (the others as its flight engineer has them: the aft thrusters on the orbital engines' tanks)
      const valves = () => app.js<Record<string, number>>(`({ ...__bh.camera.shuttleProp.valves })`);
      const before = await valves();
      await go("left-oms-he-pv-isol-a", [0.3, 4.95, 11.55]);
      expect(await valves()).toEqual({ ...before, "oms/helium-left-oms-valve-A": 0 });
      await app.shot(`${OUT}/prop-6-o8.png`);
      await go("left-oms-he-pv-isol-a", [0.3, 4.95, 11.55]);
      expect((await valves())["oms/helium-left-oms-valve-A"] ?? 1).toBe(1);
      // the thrusters' page on CRT 1, then, the deorbit planned, « ITEM 2 EXEC »: the left engine alone
      for (const k of ["key_spec", "key_2", "key_3", "key_pro"]) await go(k, mid);
      expect(await app.js<string>(`__bh.shuttleDeck.pages.dps[0].page`)).toBe("rcs");
      await displays("prop-7-displays");
      await app.js(`(() => { const c = __bh.camera; c.entrySite = null; c.pilot.setAuto("entry"); return 1; })()`);
      await go("key_rsm", mid);
      await app.waitFor(`Number(__bh.shuttleDeck.props["fdm/jsbsim/systems/dps/major-mode"]) === 301`, 40_000);
      for (const k of ["key_item", "key_2", "key_exec"]) await go(k, mid);
      expect(await app.js<string>(`__bh.shuttleDeck.pages.dps[0].message`)).toBe("");
      expect((await info()).engines).toBe("left");
      await displays("prop-8-displays");
      expect(app.cdp.errors).toEqual([]);
      await app.stepDone("moteurs, propulseurs, panneaux, pages");
    },
    240_000,
  );

  test.skipIf(!!ONLY && ONLY !== "landing")(
    "its landing: glided to the runway, its chute out, stopped",
    async () => {
      await app.step("l'atterrissage");
      await app.js(
        `(() => { __bh.camera.shuttleBay = false; __bh.game.setDate("2026-06-21T17:30:00Z"); __bh.game.lineUp("Edwards"); return 1; })()`,
      );
      await app.waitFor(`__bh.relief("earth", 34.905, -117.884) > 100`, 60_000);
      await app.settled(180_000);
      await app.js(
        `(() => { __bh.freeze(true); __bh.settings.wind = 0; __bh.game.glideTo("Edwards"); __bh.__sh = { t: 0, g: 0, chute: [] }; return 1; })()`,
      );
      /** flown until a state (its flight's seconds kept), at most `max` s; true when it came */
      const until = (cond: string, max: number) =>
        app.js<boolean>(`(() => { const c = __bh.camera, S = __bh.__sh;
          for (let i = 0; i < 30 * ${max}; i++) {
            __bh.step(1 / 30); S.t += 1 / 30;
            if (c.airFlight.inAir && !c.rolling && S.t > 10) S.g = Math.max(S.g, c.airFlight.g);
            const p = c.shuttle.chute; if (S.chute.at(-1) !== p) S.chute.push(p);
            if (c.airFlight.failure) return false;
            if (${cond}) return true;
          } return false; })()`);
      const agl = "(c.entryRun?.app?.agl ?? 1e9)";
      const seen: [string, string, number, [number, number, number]][] = [
        ["land-1-final", `c.entryRun?.app?.final && ${agl} < 3000`, 420, [35, 14, 46]],
        ["land-2-flare", `${agl} < 60 && c.gearExt >= 1`, 90, [110, 6, 44]],
        ["land-3-wheels", `c.rolling && (c.gearLast?.contact ?? 0) >= 2`, 40, [100, 5, 42]],
        ["land-4-reefed", `c.shuttle.chute === "reefed" && c.shuttle.chuteT > 2`, 20, [60, 12, 70]],
        ["land-5-open", `c.shuttle.chute === "full" && c.shuttle.chuteT > 2`, 20, [60, 12, 70]],
        ["land-6-let-go", `c.shuttle.chute === "gone" && c.shuttle.chuteT > 0.5`, 60, [60, 12, 70]],
        ["land-7-stopped", `!!c.ourLanded`, 60, [130, 10, 42]],
      ];
      for (const [name, cond, max, [yaw, pitch, dist]] of seen) {
        expect({ name, came: await until(cond, max) }).toEqual({ name, came: true });
        await app.js(`(() => { __bh.settings.shipMount = "around"; __bh.refresh();
          Object.assign(__bh.camera.outside, { yaw: ${yaw}, pitch: ${pitch}, dist: ${dist} }); __bh.step(1 / 60); return 1; })()`);
        // (the flight frozen: the ground it flew over at fixed steps, faster than its pictures came, is let in)
        await app.dataSettled(name, { maxMs: 12_000 }).catch((e) => console.log("  ", String(e).slice(0, 160)));
        await app.shot(`${OUT}/${name}.png`);
      }
      const r = await app.js<{
        fail: string | null;
        g: number;
        t: number;
        chute: string[];
        touchdown: { along: number; across: number; sink: number; speed: number } | null;
        stop: number | null;
        samples: unknown[];
      }>(
        `(() => { const c = __bh.camera, S = __bh.__sh; c.runwayCache = null; delete __bh.__sh; __bh.freeze(false);
          return { fail: c.airFlight.failure, g: S.g, t: S.t, chute: S.chute, touchdown: c.entryLog.summary().touchdown,
            stop: c.runwayView()?.across ?? null, samples: c.entryLog.samples }; })()`,
      );
      // (the time running again: the runway under it, as a player sees it)
      await app.dataSettled("the runway", { maxMs: 30_000 }).catch((e) => console.log("  ", String(e).slice(0, 160)));
      await Bun.sleep(3000);
      await app.shot(`${OUT}/land-8-runway.png`);
      await Bun.write(`${OUT}/landing.json`, JSON.stringify(r));
      console.log("  landing:", JSON.stringify({ ...r, samples: r.samples.length }));
      expect(r.fail).toBeNull();
      expect(r.touchdown!.sink).toBeLessThan(2);
      expect(r.touchdown!.along).toBeWithin(0, 1800);
      expect(Math.abs(r.touchdown!.across)).toBeLessThan(15);
      expect(r.g).toBeLessThan(2.5);
      expect(r.chute).toEqual(["stowed", "mortar", "reefed", "full", "gone"]);
      expect(Math.abs(r.stop ?? Infinity)).toBeLessThan(15);
      expect(app.cdp.errors).toEqual([]);
      await app.stepDone("posée, arrêtée");
    },
    300_000,
  );

  test.skipIf(!!ONLY && ONLY !== "return")(
    "back from orbit: the deorbit, the entry, the runway, by itself",
    async () => {
      await app.step("le retour d'orbite");
      // (a place of the orbit whose first pass within reach brings it to Edwards by day: 15:00 to 24:00 UTC)
      let day = false;
      for (const nu of [0, 90, 180, 270, 45, 225]) {
        await app.js(`(() => { __bh.freeze(false); __bh.camera.shuttleBay = false; __bh.settings.weather = "fair"; __bh.settings.wind = 0;
          const c = __bh.camera; __bh.game.setDate("2026-06-21T15:00:00Z"); __bh.game.glideTo("Edwards"); const site = c.entrySite;
          c.pilot.setAuto("none"); __bh.game.orbit("earth", { altKm: 340, inc: 51.6, nu: ${nu} });
          c.entrySite = site; c.pilot.setAuto("entry"); return 1; })()`);
        await app.waitFor(`__bh.camera.entryRun?.phase === "wait"`, 30_000);
        const h = await app.js<number>(
          `(() => { const c = __bh.camera; return 15 + (c.entryRun.tBurn - c.nowTime() * 492.5490947) / 3600 + 0.95; })()`,
        );
        console.log(`  orbit at ${nu}°: lands at ${h.toFixed(1)} h UTC`);
        day = h % 24 > 15 && h % 24 < 24;
        if (day) break;
      }
      expect(day).toBe(true);
      await app.js(`(() => { __bh.freeze(true); __bh.__sh = { t: 0, g: 0, rows: [], n: 0 }; return 1; })()`);
      const until = async (cond: string, max: number) => {
        // (by chunks: the planner's worker answers between them)
        for (let k = 0; k < max; k++) {
          const r = await app.js<string>(`(() => { const c = __bh.camera, S = __bh.__sh;
            for (let i = 0; i < 300; i++) {
              __bh.step(1 / 30); S.n++;
              const R = c.entryRun, o = c.airFlight.last?.out;
              if (R?.phase === "entry" && o && S.n % 60 === 0) S.rows.push([c.nowTime() * 492.5490947, o.mach, c.airFlight.last.h, o.alpha, R.bankFlown ?? 0,
                o.D / 98.5e3, R.law?.cmd?.dref ?? 0, R.law?.range ?? 0, R.law?.delaz ?? 0, o.heat, c.airFlight.g, c.airBrake, o.trim?.elevon ?? 0, o.trim?.flap ?? 0]);
              if (c.airFlight.inAir && !c.rolling) S.g = Math.max(S.g, R?.phase === "entry" ? c.airFlight.g : 0);
              if (c.airFlight.failure) return "lost: " + c.airFlight.failure;
              if (${cond}) return "yes";
            } return ""; })()`);
          if (r) return r;
        }
        return "never";
      };
      const M = "(c.airFlight.last?.out.mach ?? 0)";
      const seen: [string, string, number, [number, number, number]][] = [
        ["return-1-burn", `c.entryRun?.phase === "burn" && c.entryRun.done > 20`, 200, [30, 18, 52]],
        ["return-2-mach-24", `c.entryRun?.phase === "entry" && ${M} < 24.5 && c.airFlight.last.h < 80e3`, 120, [140, -8, 60]],
        ["return-3-turn", `${M} < 15 && Math.abs(c.entryRun?.bankFlown ?? 0) > 0.7`, 60, [160, 12, 60]],
        ["return-4-mach-5", `${M} < 5`, 60, [40, 15, 60]],
        ["return-5-handover", `c.entryRun?.phase === "glide"`, 60, [35, 20, 60]],
        ["return-6-cone", `c.entryRun?.leg === "spiral" && (c.entryRun.app?.agl ?? 1e9) < 9000`, 60, [60, 20, 60]],
        ["return-7-final", `c.entryRun?.app?.final && c.entryRun.app.agl < 2500`, 60, [25, 12, 50]],
        ["return-8-stopped", `!!c.ourLanded`, 60, [130, 10, 42]],
      ];
      for (const [name, cond, max, [yaw, pitch, dist]] of seen) {
        expect({ name, came: await until(cond, max) }).toEqual({ name, came: "yes" });
        await app.js(`(() => { __bh.settings.shipMount = "around"; __bh.refresh();
          // (two seconds: the camera glides out from where it was — the wait's view, in the cockpit)
          for (let i = 0; i < 60; i++) { Object.assign(__bh.camera.outside, { yaw: ${yaw}, pitch: ${pitch}, dist: ${dist} }); __bh.step(1 / 30); }
          return 1; })()`);
        // (the wait's own view — the cockpit, while the world compiles, load/wait-view.ts — given back before the picture)
        await app.waitFor(`__bh.settings.shipMount === "around"`, 60_000);
        await app.dataSettled(name, { maxMs: 25_000 }).catch((e) => console.log("  ", String(e).slice(0, 160)));
        await app.waitFor(`__bh.settings.shipMount === "around"`, 60_000);
        await app.shot(`${OUT}/${name}.png`);
        // (the same instant from the commander's seat, its displays)
        if (/burn|turn|final/.test(name)) {
          await app.js(`(() => { __bh.settings.shipMount = "cockpit"; __bh.refresh(); __bh.step(1 / 30); return 1; })()`);
          await app.waitFor(`!!__bh.renderer.ship.families.get("shuttle-deck")?.pipe && !!__bh.renderer.ship.shuttleDeckMaps`, 60_000);
          await steps(60);
          await app.waitFor(`__bh.settings.shipMount === "cockpit"`, 60_000);
          await app.shot(`${OUT}/${name}-seat.png`);
          await displays(`${name}-displays`);
        }
      }
      const r = await app.js<{ g: number; rows: number[][]; sum: { touchdown: { along: number; across: number; sink: number } } }>(
        `(() => { const S = __bh.__sh; delete __bh.__sh; __bh.freeze(false); return { g: S.g, rows: S.rows, sum: __bh.camera.entryLog.summary() }; })()`,
      );
      await Bun.write(`${OUT}/return.json`, JSON.stringify(r));
      console.log("  return:", JSON.stringify({ g: r.g, sum: r.sum }));
      expect(r.g).toBeLessThan(2);
      expect(r.sum.touchdown.sink).toBeLessThan(2);
      expect(r.sum.touchdown.along).toBeWithin(0, 1800);
      expect(Math.abs(r.sum.touchdown.across)).toBeLessThan(15);
      expect(app.cdp.errors).toEqual([]);
      await app.stepDone("revenue de l'orbite, posée");
    },
    400_000,
  );

  test.skipIf(!!ONLY && ONLY !== "ground")(
    "on Edwards' runway: on its gear",
    async () => {
      await app.step("sur la piste");
      await app.js(
        `(() => { __bh.freeze(false); __bh.camera.shuttleBay = false; __bh.game.setDate("2026-06-21T17:30:00Z"); __bh.game.lineUp("Edwards"); return 1; })()`,
      );
      await app.waitFor(`!!__bh.camera.ourLanded || !!__bh.camera.rolling`, 20_000);
      await app.settled(180_000);
      await app.dataSettled("Edwards", { maxMs: 60_000 });
      const g = await app.js<{ gear: number; agl: number }>(
        `({ gear: __bh.camera.gearExt, agl: __bh.camera.gearLast?.legs?.map((l) => l.comp) ?? null })`,
      );
      console.log("  at rest:", JSON.stringify(g));
      await around(90, 8, 42, "ground-side");
      await around(150, 10, 40, "ground-front");
      await around(25, 12, 42, "ground-rear");
      expect(g.gear).toBe(1);
      expect(app.cdp.errors).toEqual([]);
      await app.stepDone("trois vues");
    },
    300_000,
  );
});
