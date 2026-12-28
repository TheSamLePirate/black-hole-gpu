import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// contract — The EC130 in the game (docs/PLAN-NAVETTE-HELICOPTERES.md, H8): its hull, its cockpit worked with the pointer, its flight.
//   1 taken in the air over the Mont-Blanc's glaciers: its mesh, its maps; seen from outside — blades drawn, their blur —, a picture each;
//   2 from its seat (on the left): its needles read what it does; its seven displays; the panel, the pedestal, the levers overhead, a picture each;
//   3 clicks (real mouse events): a key of the switches' unit; the start selector behind its guard; the twist grip; a page of the VEMD, one of
//     the navigator; a code typed on the transponder; a breaker pulled, what is behind it dark; the heading's knob turned, pushed, held;
//   4 its engine out in the air: it comes down turning, its lamps say so;
//   5 set on the ground: up on the lever's key, held, down by itself; by night, its panel lit.
// Shots in remote-results/heli-ec130/. Duration: ~4 min on this Mac.
const OUT = "remote-results/heli-ec130";

describe.skipIf(!E2E)("the EC130", () => {
  let app: App;
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1600, height: 900, hash: "scene=game:interstellar", tiles: true });
    app.steps(["vu de dehors", "le poste", "les commandes", "sans moteur", "l'un pour l'autre en vol", "au sol, la nuit"]);
    await app.waitFor("__bh.camera.piloting", 60_000);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });
  // (nobody at its sticks: north-west, away from the massif, over every summit on its way for ten minutes, its height held)
  const HIGH = "__bh.heli.air({ lat: 45.905, lon: 6.86, h: 3400, hdg: 330, speed: 45 }), __bh.heli.ap({ alt: 3400 })";
  const whole = async () => expect(await app.js<string | null>("__bh.camera.heliNow().lost")).toBeNull();
  const look = async (yaw: number, pitch: number, fov: number) => {
    await app.js(
      `(Object.assign(__bh.settings, { shipMount: "cockpit", shipLookYaw: ${yaw}, shipLookPitch: ${pitch} }), __bh.camera.setFov(${fov}), 1)`,
    );
    await Bun.sleep(900);
  };
  /** The look turned to a control's object, and where the pointer meets it on the page [px]. */
  const place = async (object: string) => {
    await app.js(`(() => {
      const m = __bh.renderer.ship.deckOf("ec130"), k = m.objects.indexOf(${JSON.stringify(object)}), p = [0, 0, 0];
      let n = 0;
      for (let t = 0; t < m.triObj.length; t++) if (m.triObj[t] === k) for (let c = 0; c < 3; c++) { const v = 10 * m.idx[3 * t + c]; for (let a = 0; a < 3; a++) p[a] += m.verts[v + a]; n++; }
      const d = [p[0] / n - 0.65, p[1] / n - 1.4, p[2] / n - 1.74], D = 180 / Math.PI;
      __bh.camera.setLook(Math.atan2(-d[0], d[2]) * D, Math.atan2(d[1], Math.hypot(d[0], d[2])) * D + 9);
      __bh.camera.setFov(40);
      return 1;
    })()`);
    await Bun.sleep(900);
    return app.js<{ x: number; y: number } | null>(`(() => {
      const c = __bh.camera.cockpit.input, r = [...document.querySelectorAll("canvas")].sort((a, b) => b.width * b.height - a.width * a.height)[0].getBoundingClientRect();
      let best = null, far = 9;
      // (the breakers are a few pixels wide: looked for finer when the first pass misses them)
      for (const [fine, n] of [[1, 1], [0.35, 2.4]]) if (!best) for (let j = -40 * n; j <= 40 * n; j++) for (let i = -30 * n; i <= 30 * n; i++) {
        const x = i * 0.01 * fine, y = j * 0.012 * fine, t = c.target(x, y);
        const at = Math.hypot(x, y);
        if (t?.kind === "control" && c.lastHit.object === ${JSON.stringify(object)} && at < far) { far = at; best = { x: r.left + (x + 1) / 2 * r.width, y: r.top + (1 - y) / 2 * r.height }; }
      }
      return best;
    })()`);
  };
  /** (the page's own frames, not a time: a slow one under load missed the pointer) */
  const frames = () =>
    app.js("new Promise((done) => { let n = 4; const f = () => (--n ? requestAnimationFrame(f) : done(1)); requestAnimationFrame(f); })");
  const point = async (object: string) => {
    const p = await place(object);
    expect(p, `${object} not in view`).not.toBeNull();
    await app.mouse("move", p!.x, p!.y);
    await frames();
    return p!;
  };
  const click = async (object: string) => {
    const p = await point(object);
    await app.mouse("down", p.x, p.y);
    await app.mouse("up", p.x, p.y);
    await frames();
    await Bun.sleep(150);
  };
  const sys = <T>(js: string) => app.js<T>(`__bh.camera.heliRun.sys.${js}`);
  const prop = (name: string) => app.js<number>(`Number(__bh.heliDeck.props[${JSON.stringify(name)}])`);

  test("seen from outside", async () => {
    await app.step("vu de dehors");
    await app.waitFor("(window.__why = __bh.heli.fly('ec130')) === null || (console.log(window.__why), false)", 60_000);
    await app.js(`(Object.assign(__bh.settings, { weather: "fair", wind: 0, shipMount: "around" }), __bh.refresh(), 1)`);
    await app.waitFor("!!__bh.camera.flownHeli() && !!__bh.renderer.ship.meshes.ec130", 60_000);
    await app.js(`(__bh.game.setDate("2026-07-10T09:30:00Z"), ${HIGH}, 1)`);
    for (let k = 0; k < 6; k++) await Bun.sleep(1000);
    for (const [name, yaw, pitch, dist] of [
      ["left", 140, 8, 13],
      ["right", -120, 10, 14],
      ["rear", 30, 14, 14],
      ["nose", 175, 2, 8],
      ["hub", 120, 40, 7],
    ] as const) {
      await app.js(`(Object.assign(__bh.camera.outside, { yaw: ${yaw}, pitch: ${pitch}, dist: ${dist} }), 1)`);
      await Bun.sleep(900);
      await app.shot(`${OUT}/${name}.png`);
    }
    await app.js(`(document.body.classList.add("hide-ui"), Object.assign(__bh.camera.outside, { yaw: 142, pitch: 5, dist: 13 }), 1)`);
    await Bun.sleep(700);
    await app.shot(`${OUT}/title.png`);
    await app.js(`(document.body.classList.remove("hide-ui"), 1)`);
    expect(await app.js<string>("__bh.camera.heliNow().machine")).toBe("ec130");
    await whole();
    await app.stepDone("5 vues");
  }, 240_000);

  test("its panel, its needles, its displays", async () => {
    await app.step("le poste");
    await app.js(`(${HIGH}, 1)`);
    await look(8, -6, 70);
    await app.waitFor("!!__bh.renderer.ship.deckMats && !!__bh.renderer.heliDu && !!__bh.heliDeck.seen", 60_000);
    await Bun.sleep(1500);
    for (const [name, y, p, f] of [
      ["seat", 8, -8, 70],
      ["panel", 14, -24, 44],
      ["pedestal", 32, -58, 46],
      ["overhead", 40, 40, 60],
      ["right", 60, -10, 70],
      ["down", -10, -50, 70],
    ] as const) {
      await look(y, p, f);
      await app.shot(`${OUT}/${name}.png`);
    }
    const s = await app.js<{ d: Record<string, number>; p: Record<string, number> }>(
      `(() => { const d = __bh.heliDeck.seen, P = __bh.heliDeck.props; return { d: { ias: d.ias, alt: d.alt, heading: d.heading, nr: d.nr }, p: { ias: P["heli/ind/ias"], alt: P["heli/ind/alt"], card: P["heli/ind/card"], nr: P["heli/ind/nr"] } }; })()`,
    );
    expect(s.p.ias).toBeCloseTo(s.d.ias!, 0);
    expect(Math.abs(s.p.alt! - s.d.alt!)).toBeLessThan(40);
    expect(s.p.nr!).toBeGreaterThan(370);
    for (const n of ["VEMD1", "VEMD2", "GPS", "RADIO", "XPDR", "NR", "BARO"]) {
      const url = await app.js<string>(
        `(async () => { const b = await __bh.renderer.heliDu.canvasOf("${n}").convertToBlob(); return await new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); }); })()`,
      );
      await Bun.write(`${OUT}/du-${n}.png`, Buffer.from(url.split(",")[1]!, "base64"));
    }
    await whole();
    await app.stepDone("6 vues, 7 écrans");
  }, 240_000);

  test("its controls, under the pointer", async () => {
    await app.step("les commandes");
    // (nobody at its sticks: high over the valley, or it meets the mountain before the last click)
    const high = `(${HIGH}, 1)`;
    await app.js(high);
    // (the switches' unit)
    const dome = await sys<number>("sw.cabinLights");
    await click("domelt");
    expect(await sys<number>("sw.cabinLights")).toBe(1 - dome);
    // (the VEMD: its lower screen's page; the navigator's)
    await click("button_scroll");
    expect(await app.js<string>("__bh.heliDeck.pages.vemd.page")).toBe("ENGINE");
    await click("fpl.btn");
    expect(await app.js<string>("__bh.heliDeck.pages.gtn[0].page")).toBe("PLAN");
    // (four figures: a code)
    for (const k of [1, 2, 3, 4]) await click(`gtx328.btn.${k}`);
    expect(await app.js<string>("__bh.heliDeck.pages.xpdr.code")).toBe("1234");
    await app.shot(`${OUT}/typed.png`);
    // (the VEMD's breaker pulled: both its screens out)
    await click("breaker.014[0]");
    expect(await prop("heli/cb/14")).toBe(1);
    await look(14, -24, 44);
    await Bun.sleep(400);
    await app.shot(`${OUT}/breaker.png`);
    const lit = await app.js<number>(
      `(() => { const d = __bh.renderer.heliDu.canvasOf("VEMD1").getContext("2d").getImageData(0, 0, 1024, 780).data; let s = 0; for (let k = 0; k < d.length; k += 64) s += d[k]; return s; })()`,
    );
    expect(lit).toBe(0);
    await click("breaker.014[0]");
    // (the heading's knob: turned, pushed, held)
    await app.js(high);
    const p = await point("HDGSelector");
    for (let k = 0; k < 6; k++) await app.mouse("wheel", p.x, p.y, { deltaY: -100 });
    await Bun.sleep(200);
    await click("HDGSelector");
    await app.waitFor("(__bh.camera.heliNow().ap?.hdg ?? null) !== null", 5000);
    await app.js("(__bh.heli.apOff(), 1)");
    await whole();
    await app.stepDone("boutons, pages, code, disjoncteur, cap");
    expect(app.cdp.errors).toEqual([]);
  }, 300_000);

  test("its engine out: it comes down turning", async () => {
    await app.step("sans moteur");
    await app.js(`(__bh.heli.air({ lat: 45.92, lon: 6.86, h: 3200, hdg: 60, speed: 35 }), 1)`);
    await look(12, -14, 60);
    await Bun.sleep(2500);
    // (its start selector is behind a guard: it must be opened)
    await click("switchguard");
    await app.waitFor("Number(__bh.heliDeck.props['heli/start-guard']) > 0.5", 5000);
    await click("startselector");
    expect(await sys<number>("sw.engine1")).toBe(0);
    expect(await app.js<boolean>("__bh.camera.heliNow().engines[0]")).toBe(false);
    await look(12, -14, 60);
    for (let k = 0; k < 6; k++) await Bun.sleep(1000);
    await app.shot(`${OUT}/engine-out.png`);
    const s = await app.js<{ nr: number; climb: number; lost: string | null }>("__bh.camera.heliNow()");
    expect(s.lost).toBeNull();
    expect(s.climb).toBeLessThan(-3);
    expect(s.nr).toBeGreaterThan(0.75);
    expect(await prop("heli/warn/GEN")).toBe(1);
    await whole();
    await app.stepDone(`${s.climb.toFixed(1)} m/s, rotor à ${(100 * s.nr).toFixed(0)} %`);
  }, 240_000);

  test("from one helicopter to the other in flight: in its place, as it flew", async () => {
    await app.step("l'un pour l'autre en vol");
    type S = { machine: string; h: number; ahead: number; lat: number; lon: number; onGround: boolean; lost: string | null };
    const now = () => app.js<S>("__bh.camera.heliNow()");
    await app.js(`(${HIGH}, Object.assign(__bh.settings, { shipMount: "around" }), 1)`);
    for (const to of ["h145", "ec130"]) {
      const a = await now();
      expect(await app.js<string | null>(`__bh.heli.fly("${to}")`)).toBeNull();
      const b = await now();
      expect([b.machine, b.onGround, b.lost]).toEqual([to, false, null]);
      expect(Math.abs(b.h - a.h)).toBeLessThan(15);
      expect(Math.hypot(b.lat - a.lat, (b.lon - a.lon) * 0.7) * 111_000).toBeLessThan(60);
      expect(b.ahead).toBeGreaterThan(0.7 * a.ahead);
      await app.waitFor(`!!__bh.renderer.ship.meshes.${to}`, 30_000);
      await Bun.sleep(1500);
      await app.shot(`${OUT}/relay-${to}.png`);
      expect(await app.js<string>("__bh.settings.vessel")).toBe(to);
      expect(await app.js<boolean>("document.body.innerText.includes('waits for the ground')")).toBe(false);
    }
    await whole();
    await app.stepDone("place, hauteur et vitesse gardées");
  }, 120_000);

  test("on the ground, up, down by itself; by night", async () => {
    await app.step("au sol, la nuit");
    await app.js(`(__bh.heli.relaunch(), Object.assign(__bh.settings, { shipMount: "around" }), 1)`);
    await app.waitFor("__bh.camera.heliNow().onGround && __bh.camera.heliNow().engines[0]", 60_000);
    await app.js(`(Object.assign(__bh.camera.outside, { yaw: 130, pitch: 10, dist: 14 }), 1)`);
    await Bun.sleep(1200);
    await app.shot(`${OUT}/ground.png`);
    await app.js("(__bh.heli.takeoff(), 1)");
    await app.waitFor("__bh.camera.heliNow().agl > 6 && __bh.camera.heliNow().holds.place", 60_000);
    await Bun.sleep(3000);
    const a = await app.js<{ ahead: number; right: number; climb: number; agl: number }>("__bh.camera.heliNow()");
    expect(Math.hypot(a.ahead, a.right)).toBeLessThan(0.5);
    await app.shot(`${OUT}/hover.png`);
    // (a load under it, let go before it lands)
    expect(await app.js<string>("__bh.heli.hook('crate')")).toStartWith("On the hook");
    await Bun.sleep(1500);
    expect(await app.js<string[]>("__bh.renderer.hungShips(__bh.settings).map((x) => x.id)")).toContain("heli-crate");
    await app.shot(`${OUT}/crate.png`);
    await app.js("(__bh.heli.drop(), 1)");
    await Bun.sleep(1500);
    await app.js("(__bh.heli.land(), 1)");
    await app.waitFor("__bh.camera.heliNow().onGround", 60_000);
    const b = await app.js<{ touch: number; lost: string | null }>("__bh.camera.heliNow()");
    expect(b.lost).toBeNull();
    expect(b.touch).toBeLessThan(1.5);
    // (half an hour past sunset there: the hour taken from its place)
    await app.js(`(__bh.game.setDate("2026-07-10T05:30:00Z"), 1)`);
    await look(14, -22, 50);
    await Bun.sleep(3000);
    await app.shot(`${OUT}/night.png`);
    expect(await prop("heli/light")).toBeGreaterThan(0.3);
    await whole();
    await app.stepDone(`posé à ${b.touch.toFixed(2)} m/s`);
    expect(app.cdp.errors).toEqual([]);
  }, 300_000);
});
