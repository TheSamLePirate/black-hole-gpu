import { afterAll, expect, test } from "bun:test";
import { copyFileSync, mkdirSync } from "node:fs";
import { platform } from "node:os";
import { App, E2E, stopServer } from "./lib/app";

// journey — The drone's lessons in the real page (PLAN-DRONE-SIM-AAA DS10b, the plan's « leçons sans arrêter le vol et défis
// notés »; the recipes of apprendre-drones.html's lesson 8 and VOL-DRONES's), flown as a player flies them: a simulated Xbox pad
// held by a test's thumb in the page (its trigger a PI on the height or the climb, its right stick a PD on the place — the same
// sticks as a player's, never the lesson's own state):
//   - the Challenges panel's « Drone lessons » cards; « Take off and hold your place » begun by a real mouse — the drone taken from
//     the F-35's seat at Le Bourget —: each step on the OSD (« LESSON 1/5 », what it asks) and said, the next at once; armed by A,
//     up to 2 m, held 8 s, down softly, disarmed by A: its marks out of 100;
//   - « Land on the pad » (graded): its pad drawn 12 m ahead (shot); up, across, down on it: marked on the spot, the softness, the
//     stillness;
//   - « The first flip »: up to 10 m, Acro, the roll stick full over for a whole turn, back level in Angle: marked;
//   - the cards again: each lesson flown with its best marks.
// Steps: 1 boot · 2 the lessons' screen · 3 hold your place · 4 land on the pad · 5 the flip · 6 the best marks. Shots in
// remote-results/drone-lessons/ (copied to docs/progress/apprendre/ for the course's page). Duration: ~4 min on this Mac (Le Bourget
// from the e2e cache). Done when: the steps' checks said and none failed.
afterAll(stopServer);

const OUT = "remote-results/drone-lessons";
const PAGE = "docs/progress/apprendre";

const FAKE = `(() => {
  const pad = { index: 0, id: "Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)", connected: true,
    mapping: "standard", timestamp: 0, axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })), vibrationActuator: null };
  window.__btn = (i, on) => { const b = pad.buttons[i]; b.value = on ? 1 : 0; b.pressed = !!on; b.touched = !!on; pad.timestamp = performance.now(); };
  window.__trigger = (v) => { const b = pad.buttons[7]; b.value = v; b.pressed = v > 0.05; pad.timestamp = performance.now(); };
  window.__axes = (o) => { for (const [k, v] of Object.entries(o)) pad.axes[Number(k)] = v; pad.timestamp = performance.now(); };
  navigator.getGamepads = () => [pad];
  return true;
})()`;

// (the thumb, every 20 ms: off; "h" — the height held (target m over the ground); "v" — a climb held (target m/s); with `to`, the
// right stick steering to a place (east, north m from the lesson's start); with `roll`, the roll stick held there)
const THUMB = `(() => {
  const T = (window.__th = { mode: "off", target: 0, i: 0, n: 0, to: null, roll: null });
  clearInterval(window.__thT);
  const D = Math.PI / 180, R = 6371008.8, cl = (x, a) => Math.max(-a, Math.min(a, x));
  window.__thT = setInterval(() => {
    T.n++;
    const s = __bh.drone.state();
    if (!s || !s.armed || T.mode === "off") { window.__trigger(0); window.__axes({ 2: 0, 3: 0 }); return; }
    let u;
    if (T.mode === "h") {
      const e = T.target - (s.agl ?? 0);
      T.i = cl(T.i + e * 0.002, 0.3);
      u = 0.3 + T.i + 0.06 * e - 0.08 * s.climbMs;
    } else {
      const e = T.target - s.climbMs;
      T.i = cl(T.i + e * 0.004, 0.3);
      u = 0.3 + T.i + 0.04 * e;
    }
    window.__trigger(Math.max(0, Math.min(1, u)));
    if (T.roll !== null) { window.__axes({ 2: T.roll, 3: 0 }); return; }
    const L = __bh.camera.droneLesson, F = __bh.camera.droneRun?.flight;
    if (!T.to || !L || !F) { window.__axes({ 2: 0, 3: 0 }); return; }
    const east = (s.lon - L.at.lon) * D * R * Math.cos(L.at.lat * D), north = (s.lat - L.at.lat) * D * R;
    const ee = T.to[0] - east, en = T.to[1] - north, v = F.state.v, h = s.headingDeg * D;
    const fe = ee * Math.sin(h) + en * Math.cos(h), re = ee * Math.cos(h) - en * Math.sin(h);
    const fv = v[0] * Math.sin(h) + v[1] * Math.cos(h), rv = v[0] * Math.cos(h) - v[1] * Math.sin(h);
    window.__axes({ 2: cl(0.06 * re - 0.15 * rv, 0.45), 3: -cl(0.06 * fe - 0.15 * fv, 0.45) });
  }, 20);
  return 1; })()`;

interface Lesson {
  id: string;
  step: number;
  steps: number;
  say: string;
  done: boolean;
  marks: number | null;
  parts: Record<string, number> | null;
}
interface St {
  armed: boolean;
  onGround: boolean;
  agl: number | null;
  lat: number;
  lon: number;
  climbMs: number;
  rollDeg: number;
  hits: { count: number };
  lesson: Lesson | null;
}

test.skipIf(!E2E)(
  "the drone's lessons: the panel, hold your place, land on the pad (graded), the first flip — each step said, judged in flight, marked",
  async () => {
    mkdirSync(OUT, { recursive: true });
    mkdirSync(PAGE, { recursive: true });
    const problems: string[] = [];
    const check = (ok: boolean, what: string) => {
      console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`);
      if (!ok) problems.push(what);
      return ok;
    };
    const app = await App.boot({ width: 1280, height: 800, hash: "scene=game:artemis", tiles: true });
    app.steps([
      "1 · démarrage",
      "2 · l'écran des leçons",
      "3 · tenir sa place",
      "4 · se poser sur la cible",
      "5 · le premier flip",
      "6 · les meilleures notes",
    ]);
    const state = () => app.js<St>("(__bh.touch(), __bh.drone.state())");
    const frames = (n = 4) =>
      app.js(
        `new Promise((ok) => { let k = ${n}; const f = () => (--k <= 0 ? ok(true) : requestAnimationFrame(f)); requestAnimationFrame(f); })`,
      );
    const tap = async (i: number) => {
      await app.js(`(window.__btn(${i}, true), true)`);
      await frames();
      await app.js(`(window.__btn(${i}, false), true)`);
      await frames();
    };
    const thumb = (o: Record<string, unknown>) => app.js(`(Object.assign(window.__th, ${JSON.stringify(o)}), true)`);
    const mount = async (m: string) => {
      await app.js(`(() => { __bh.settings.shipMount = "${m}"; __bh.refresh(); __bh.touch(); return 1; })()`);
      // (the views' blend: E2E-VOLS §7)
      await Bun.sleep(1500);
    };
    const osd = () => app.js<string>(`document.querySelector("[data-testid=drone-osd-race]")?.textContent ?? ""`);
    const step = (n: number, ms: number) => app.waitOptional(`(__bh.touch(), (__bh.drone.state().lesson?.step ?? 0) >= ${n})`, ms);
    const done = (ms: number) => app.waitOptional(`(__bh.touch(), !!__bh.drone.state().lesson?.done)`, ms);
    const marks: Record<string, number | null> = {};
    // (the course's pictures as JPEG, as the other courses': sips on a Mac, else the PNG itself)
    const keep = (name: string) => {
      if (platform() === "darwin")
        Bun.spawnSync([
          "sips",
          "-s",
          "format",
          "jpeg",
          "-s",
          "formatOptions",
          "82",
          `${OUT}/${name}.png`,
          "--out",
          `${PAGE}/drones-${name}.jpg`,
        ]);
      else copyFileSync(`${OUT}/${name}.png`, `${PAGE}/drones-${name}.png`);
    };

    try {
      // ---------------------------------------------------------------- 1
      await app.step("1 · démarrage");
      await app.js(FAKE);
      await app.js(`(() => { Object.assign(__bh.settings, { earthPipeline: "raster", dof: false, motionBlur: 0, wind: 0,
        weather: "fair", damage: false, dronePreset: "fpv5-freestyle", droneThrottle: "trigger", droneStickMode: "2" });
      __bh.game.setDate("2026-06-21T10:00:00Z"); __bh.settings.animate = true; __bh.settings.vessel = "f35"; __bh.touch(); return 1; })()`);
      await app.waitFor(`(__bh.touch(), __bh.fleet.active === "f35")`, 20_000);
      await app.js(`(() => { __bh.game.lineUp("Paris – Le Bourget"); __bh.touch(); return 1; })()`);
      await app.dataSettled("Le Bourget's ground", { maxMs: 90_000 });
      await app.js(THUMB);
      await app.stepDone("F-35 aligné au Bourget, la manette simulée", problems.length === 0);

      // ---------------------------------------------------------------- 2
      await app.step("2 · l'écran des leçons");
      await app.js("(__bh.flight.challenges.open(), true)");
      await app.waitFor(`!!document.querySelector('[data-testid="chp-lesson-hover"]')`, 5_000);
      const cards = await app.js<string[]>(
        `[...document.querySelectorAll('[data-testid^="chp-lesson-"].chp-card')].map((e) => e.dataset.testid)`,
      );
      check(cards.length === 5, `the lessons' cards: ${cards.join(", ")}`);
      await app.js(`document.querySelector('[data-testid="chp-lesson-hover"]')?.scrollIntoView(), true`);
      await app.shot(`${OUT}/ecran-lecons.png`);
      keep("ecran-lecons");
      await app.click('[data-testid="chp-lesson-go-hover"]');
      await app.waitFor(`(__bh.touch(), __bh.fleet.active === "drone" && !!__bh.drone.state()?.lesson)`, 10_000);
      const s2 = await state();
      check(s2.lesson!.id === "hover" && s2.lesson!.step === 1 && s2.lesson!.steps === 5, `begun at its first step: ${s2.lesson!.say}`);
      check(!s2.armed && s2.onGround, "the drone set down where it is, disarmed");
      await app.stepDone("leçon commencée", problems.length === 0);

      // ---------------------------------------------------------------- 3
      await app.step("3 · tenir sa place");
      await mount("cockpit");
      await app.waitOptional(`(__bh.touch(), !__bh.drone.state().armingDisabled.includes("BOOTGRACE"))`, 15_000);
      const o1 = await osd();
      check(/LESSON 1\/5|LEÇON 1\/5/.test(o1) && /Arm|Armez/.test(o1), `the OSD: « ${o1} »`);
      await app.js(`(__bh.drone.mode("angle"), true)`);
      await tap(0);
      check((await step(2, 3_000)) !== null, "armed by A in Angle: the next step at once");
      await thumb({ mode: "h", target: 2, i: 0 });
      check((await step(3, 20_000)) !== null, "up to 2 m, held 2 s");
      await app.shot(`${OUT}/tenir-sa-place.png`);
      keep("tenir-sa-place");
      check((await step(4, 25_000)) !== null, "its place held 8 s");
      await thumb({ mode: "v", target: -0.35, i: 0 });
      const down = await step(5, 25_000);
      check(down !== null, "down softly");
      await thumb({ mode: "off" });
      await tap(0);
      check((await done(5_000)) !== null, "disarmed by A: done");
      const s3 = await state();
      marks.hover = s3.lesson!.marks;
      check((s3.lesson!.marks ?? 0) >= 50, `its marks: ${s3.lesson!.marks}/100 (${JSON.stringify(s3.lesson!.parts)})`);
      await app.waitOptional(
        `/LESSON \\d+\\/100|LEÇON \\d+\\/100/.test(document.querySelector("[data-testid=drone-osd-race]")?.textContent ?? "")`,
        3_000,
      );
      const o3 = await osd();
      check(/(LESSON|LEÇON) \d+\/100/.test(o3), `the OSD's marks: « ${o3} »`);
      await app.shot(`${OUT}/note-tenir.png`);
      keep("note-tenir");
      await app.stepDone(`tenir sa place : ${s3.lesson!.marks}/100`, problems.length === 0);

      // ---------------------------------------------------------------- 4
      await app.step("4 · se poser sur la cible");
      const r4 = await app.js<string>(`__bh.drone.lesson("land")`);
      check(/Arm|Armez/.test(r4), `begun: ${r4}`);
      const pad4 = await app.js<[number, number]>("__bh.camera.droneLesson.pad");
      check(Math.abs(Math.hypot(pad4[0], pad4[1]) - 12) < 0.01, "its pad 12 m ahead");
      await mount("chase");
      await app.shot(`${OUT}/la-cible.png`);
      keep("la-cible");
      // (its first step « arm and take off »: done over a metre up)
      await tap(0);
      await thumb({ mode: "h", target: 2.5, i: 0, to: pad4 });
      check((await step(2, 8_000)) !== null, "armed and up: « land on the pad »");
      const over = await app.waitOptional(
        `(() => { __bh.touch(); const s = __bh.drone.state(), L = __bh.camera.droneLesson, D = Math.PI / 180, R = 6371008.8;
          const e = (s.lon - L.at.lon) * D * R * Math.cos(L.at.lat * D) - L.pad[0], n = (s.lat - L.at.lat) * D * R - L.pad[1];
          return Math.hypot(e, n) < 0.8 && s.groundMs < 0.5 && Math.abs((s.agl ?? 0) - 2.5) < 0.5; })()`,
        40_000,
      );
      check(over !== null, "over the pad (within 0.8 m), still");
      await thumb({ mode: "v", target: -0.35, i: 0 });
      await app.waitOptional(`(__bh.touch(), __bh.drone.state().onGround)`, 20_000);
      await thumb({ mode: "off", to: null });
      check((await done(3_000)) !== null, "landed: marked");
      const s4 = await state();
      marks.land = s4.lesson!.marks;
      check((s4.lesson!.parts?.spot ?? 0) >= 30, `on the pad: ${s4.lesson!.marks}/100 (${JSON.stringify(s4.lesson!.parts)})`);
      await app.shot(`${OUT}/pose-cible.png`);
      keep("pose-cible");
      await tap(0);
      await app.stepDone(`la cible : ${s4.lesson!.marks}/100`, problems.length === 0);

      // ---------------------------------------------------------------- 5
      await app.step("5 · le premier flip");
      await app.js(`__bh.drone.lesson("flip")`);
      await app.js(`(__bh.drone.mode("angle"), true)`);
      await mount("chase");
      await tap(0);
      await thumb({ mode: "h", target: 11, i: 0 });
      check((await step(2, 25_000)) !== null, "up to 10 m");
      await app.js(`(__bh.drone.mode("acro"), true)`);
      check((await step(3, 3_000)) !== null, "in Acro");
      await thumb({ mode: "v", target: 0, roll: 1 });
      const turned = await step(4, 4_000);
      await thumb({ mode: "h", target: 9, roll: null });
      check(turned !== null, "the roll stick full over: a whole turn");
      await app.shot(`${OUT}/flip.png`);
      keep("flip");
      await app.js(`(__bh.drone.mode("angle"), true)`);
      check((await done(6_000)) !== null, "back level: done");
      const s5 = await state();
      marks.flip = s5.lesson!.marks;
      check(s5.lesson!.marks !== null, `the flip: ${s5.lesson!.marks}/100 (${JSON.stringify(s5.lesson!.parts)})`);
      await thumb({ mode: "v", target: -0.6 });
      await app.waitOptional(`(__bh.touch(), __bh.drone.state().onGround)`, 25_000);
      await thumb({ mode: "off" });
      await tap(0);
      check((await state()).hits.count === 0, "nothing struck");
      await app.stepDone(`le flip : ${s5.lesson!.marks}/100`, problems.length === 0);

      // ---------------------------------------------------------------- 6
      await app.step("6 · les meilleures notes");
      const L = await app.js<{ id: string; best: number | null }[]>("__bh.drone.lessons()");
      for (const id of ["hover", "land", "flip"]) {
        const b = L.find((l) => l.id === id)?.best ?? null;
        check(b === marks[id], `${id}: best ${b} kept`);
      }
      await app.js("(__bh.flight.challenges.open(), true)");
      await app.waitFor(`!!document.querySelector('[data-testid="chp-lesson-land"]')`, 5_000);
      const best = await app.js<string>(`document.querySelector('[data-testid="chp-lesson-land"] .chp-best')?.textContent ?? ""`);
      check(best.includes(`${marks.land}/100`), `the card says it: « ${best} »`);
      await app.stepDone("notes gardées", problems.length === 0);
    } finally {
      app.close();
    }
    if (problems.length) console.log(`\n  FAILED:\n  - ${problems.join("\n  - ")}`);
    expect(problems).toEqual([]);
  },
  600_000,
);
