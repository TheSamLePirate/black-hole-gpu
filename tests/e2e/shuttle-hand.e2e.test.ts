import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// The Space Shuttle back to Kennedy by hand, in the page (docs/PLAN-NAVETTE-HELICOPTERES.md N28; its equations, its margins:
// tests/shuttle-hand.test.ts) — class: contract. An engine lost twenty seconds up; from there the pilot's stick on the guidance's ring
// (assisted: ⇧F4), analogue, to the stop: the turn about with the engines running, the nose brought down before the cut-off, the pull-up, the
// roll at Mach 5, the landing. What it learns: passing, the hardest abort is flyable by a hand that follows the ring; failing, the ring, the
// stick's laws or the hand-over between two phases.
// HAND_OUT (remote-results/shuttle-hand). Steps: 1 la panne, le manche en main · 2 le demi-tour · 3 le nez baissé, la coupure · 4 la chute, le
// virage · 5 l'atterrissage. Duration: ~3 min on the M1 Max.

const OUT = process.env.HAND_OUT ?? "remote-results/shuttle-hand";

describe.skipIf(!E2E)("the Shuttle's return to Kennedy by hand", () => {
  let app: App;
  /** flown by the stick on the ring until `cond`, a frame drawn every two seconds; the sideslip's worst over Mach 1.5 [°] */
  const until = async (cond: string, most: number, loose = false) => {
    let slip = 0;
    for (let left = most * 30; left > 0; left -= 600) {
      const r = await app.js<{ done: boolean; slip: number }>(`(async () => { const c = __bh.camera; let slip = 0;
        const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], k = (x) => Math.max(-1, Math.min(1, x));
        const hand = () => { const D = c.pilot.director; c.pilot.assist = true;
          if (!D?.nose) return void (c.touchInput = { pitch: 0, yaw: 0, roll: 0 });
          const S = c.shipMatrix(), [X, Y, Z] = [0, 1, 2].map((j) => S.map((r) => r[j])), q = c.airFlight.last?.out.q ?? 0;
          const ep = Math.atan2(dot(D.nose, Y), dot(D.nose, Z)), ey = q < 20 || c.ascent ? -Math.atan2(dot(D.nose, X), dot(D.nose, Z)) : 0;
          let er = 0;
          if (D.up) { const z = dot(D.up, Z), u = D.up.map((x, i) => x - z * Z[i]);
            er = Math.atan2(dot([Y[1] * u[2] - Y[2] * u[1], Y[2] * u[0] - Y[0] * u[2], Y[0] * u[1] - Y[1] * u[0]], Z), dot(Y, u)); }
          const thin = q < 3e3 && !c.ascentPush, soft = (x) => (thin ? Math.sign(x) * Math.min(1, Math.sqrt(1.5 * Math.abs(x))) * Math.min(1, 6 * Math.abs(x)) : k(4 * x));
          c.touchInput = { pitch: soft(ep), yaw: soft(ey), roll: k(-3 * er) }; };
        const done = () => !!(${cond}) || !!c.airFlight.failure;
        for (let i = 0; i < 600 && !done(); i++) { hand(); __bh.step(1 / 30);
          const L = c.airFlight.last; if (!c.ascent && L && L.out.mach > 1.5) slip = Math.max(slip, Math.abs(L.out.beta));
          if (i % 60 === 59) await new Promise((r) => requestAnimationFrame(r)); }
        return { done: done(), slip: slip * 180 / Math.PI }; })()`);
      slip = Math.max(slip, r.slip);
      if (r.done) break;
    }
    expect(await app.js<string | null>(`__bh.camera.airFlight.failure`)).toBeNull();
    if (!loose) expect((await app.js<boolean>(`((c) => !!(${cond}))(__bh.camera)`)) ? "" : `never: ${cond}`).toBe("");
    return slip;
  };
  /** the pilot's own view, the ring in it; or the craft from outside: flown on while the eye goes there */
  const shot = async (name: string, mount: "cockpit" | "around", seconds = 2) => {
    await app.js(`(() => { __bh.settings.shipMount = "${mount}"; __bh.refresh(); __bh.camera.viewReset?.();
      Object.assign(__bh.camera.outside, { yaw: 60, pitch: 8, dist: 130 }); return 1; })()`);
    await until("false", seconds, true);
    await app.settled(8000).catch(() => {});
    await app.shot(`${OUT}/${name}.png`);
  };
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({
      hash: `scene=${encodeURIComponent("Kennedy: the Space Shuttle on launch pad 39A")}`,
      ...{ lang: "fr", width: 1440, height: 810, tiles: true },
    });
    app.steps(["la panne, le manche en main", "le demi-tour", "le nez baissé, la coupure", "la chute, le virage", "l'atterrissage"]);
    await app.waitFor(
      `__bh.camera.pads.on && ["lc39-base", "shuttle-tank", "shuttle-srb"].every((k) => __bh.renderer.ship.meshes[k])`,
      60_000,
    );
  }, 200_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("an engine lost, the stick taken: the ring followed out and about", async () => {
    await app.step("la panne, le manche en main");
    await app.js(`(() => { __bh.freeze(true); __bh.game.pad("start", { from: 31 }); return 1; })()`);
    await app.js(
      `(async () => { for (let i = 0; i < 2400 && !(__bh.camera.ascent?.t > 20); i++) { __bh.step(1 / 30); if (i % 60 === 59) await new Promise((r) => requestAnimationFrame(r)); } return 1; })()`,
    );
    await app.js(`(__bh.camera.ascentOut(1), 1)`);
    await until(`c.ascentNow()?.abort?.leg === "turn"`, 360);
    await app.stepDone("aller fini");
    await app.step("le demi-tour");
    await until(`c.ascentNow()?.abort?.leg === "back"`, 40);
    await shot("2-demi-tour", "cockpit");
    // (the ring drawn on the seat's view, not only over the outside ones)
    expect(
      await app.js<number>(`(() => { const o = [...document.querySelectorAll("canvas")].map((k) => k.getContext("2d")).filter(Boolean); let n = 0;
        for (const x of o) { const { width: W, height: H } = x.canvas; if (W < 1000 || H < 600) continue;
          const d = x.getImageData(W * 0.2, H * 0.15, W * 0.6, H * 0.6).data; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200 && d[i] + d[i + 1] > 250) n++; }
        return n; })()`),
    ).toBeGreaterThan(60);
    expect(await app.js<boolean>(`!!__bh.camera.pilot.director?.nose`)).toBe(true);
    await app.stepDone("tourné vers Kennedy");
  }, 180_000);

  test("the nose down before the cut-off; the pull-up, the turn: hardly a sideslip", async () => {
    await app.step("le nez baissé, la coupure");
    await until(`c.ascent?.abort?.down`, 400);
    await until(`c.ascentNow()?.stage === "coast"`, 40);
    // (cut on its way, not thirty degrees over it)
    expect(await app.js<number>(`Math.abs(__bh.camera.airFlight.last.out.alpha) * 180 / Math.PI`)).toBeLessThan(18);
    await shot("3-coupure", "around");
    await app.stepDone("coupé dans l'axe");
    await app.step("la chute, le virage");
    const slip = await until(`!c.ascent && c.airFlight.last?.out.mach < 3.3`, 300);
    console.log(`    sideslip ${slip.toFixed(2)}° at worst`);
    expect(slip).toBeLessThan(1.5);
    await shot("4-virage", "cockpit");
    await app.stepDone(`${slip.toFixed(1)}° de dérapage`);
  }, 180_000);

  test("landed at Kennedy by hand", async () => {
    await app.step("l'atterrissage");
    await until(`c.entryRun?.app?.agl < 900`, 400);
    await shot("5-finale", "cockpit");
    await until(`c.ourLanded`, 200);
    const td = await app.js<{ along: number; across: number; sink: number }>(`__bh.camera.entryLog.summary().touchdown`);
    console.log(`    ${td.sink.toFixed(1)} m/s, ${td.along.toFixed(0)} m past the threshold, ${td.across.toFixed(1)} m off`);
    expect(td.sink).toBeLessThan(2.5);
    expect(Math.abs(td.across)).toBeLessThan(20);
    expect(app.cdp.errors).toEqual([]);
    await app.stepDone(`${td.sink.toFixed(1)} m/s`);
  }, 180_000);
});
