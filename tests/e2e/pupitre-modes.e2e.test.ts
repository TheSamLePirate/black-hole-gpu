import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { LED_X, LED_Y } from "../../src/pupitre/board";
import { App, E2E, stopServer } from "./lib/app";

// journey — The Circuit Playground panel in four of the game's modes, really played (docs/PLAN-PUPITRE-CPX.md §4), a board of its own code on a
// false serial port. Each time its page put forward by the game, its light compared with where the thing is, and A given a hand:
//   1 docked by hand to the ISS: pushed right by the thrusters, the port's light goes left; A hands over to the autopilot, Backspace takes back;
//   2 a dogfight: the amber on a bandit's side, by the fight's own places; A drops the countermeasures;
//   3 the raft off Porquerolles: the exercise's steps lit, then over the castaway A sends the hoist down;
//   4 on foot on the Moon: walked away from the craft its light is behind, back by that light alone, at the hatch the ring is green, A gets aboard.
// It passes: the figures the page draws are the game's, in the modes the drawn figures had only shown. It fails: a light points the wrong way,
// a mode has not its page, or A does nothing there.
// Shots and the board's lights in remote-results/pupitre-modes/ (modes.json: what each shot's ring showed).
// Duration: ~4 min on this Mac.
// Done when: the four modes are done.
const OUT = "remote-results/pupitre-modes";

describe.skipIf(!E2E)("the Circuit Playground panel in the modes played", () => {
  let app: App;
  const P = "__bh.pupitre";
  const rings: { name: string; page: string; mode: string; ring: number[] }[] = [];
  const state = () => app.js<{ page: string; mode: string; said: { act: string; how: string } | null }>(`${P}.status().state`);
  const page = (mode: string, id: string, ms = 15_000) =>
    app.waitFor(`((s) => s?.mode === "${mode}" && s.page === "${id}")(${P}.status().state)`, ms);
  const press = async (c: string, ms = 150) => {
    await app.js(`(__cpx.finger("${c}", true), 1)`);
    await Bun.sleep(ms);
    await app.js(`(__cpx.finger("${c}", false), 1)`);
    await Bun.sleep(250);
  };
  /** where the ring's white and amber are (its red channel: no blue, no green), right and up; their amount */
  const light = async () => {
    const r = await app.js<number[]>("__cpx.look()");
    let [x, y, all] = [0, 0, 0];
    for (let i = 0; i < 10; i++) {
      const k = r[i * 3]!;
      x += (k * LED_X[i]!) / 127;
      y += (k * LED_Y[i]!) / 127;
      all += k;
    }
    return { x: x / Math.max(all, 1), y: y / Math.max(all, 1), all, ring: r };
  };
  const keep = async (name: string) => {
    const s = await state();
    rings.push({ name, page: s.page, mode: s.mode, ring: (await light()).ring });
    await app.shot(`${OUT}/${name}.png`);
    await Bun.write(`${OUT}/modes.json`, JSON.stringify(rings));
  };

  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    const b = await Bun.build({ entrypoints: [`${import.meta.dir}/lib/fake-cpx.ts`], target: "browser", format: "iife" });
    if (!b.success) throw new Error(b.logs.join("\n"));
    app = await App.boot({
      ...{ hash: `scene=${encodeURIComponent("Earth: docking to the ISS")}`, width: 1440, height: 810, tiles: true, lang: "fr" },
      initScript: await b.outputs[0]!.text(),
    });
    app.steps(["l'amarrage à la main", "le combat", "le sauvetage", "à pied"]);
    await app.waitFor("__bh.camera.piloting", 60_000);
    await app.js(`(Object.assign(__bh.settings, { traffic: false, wind: 0, sound: false }), __cpx.allow(), 1)`);
    await app.js(`(__bh.game.set("pupitre", true), __cpx.plugged(), 1)`);
    await app.waitFor(`${P}.status().phase === "live"`, 15_000);
  }, 400_000);
  afterAll(async () => {
    await app?.close();
    stopServer();
  });

  test("docked by hand: the port's light goes the way the port does; A gives it to the autopilot", async () => {
    await app.step("l'amarrage à la main");
    await page("docking", "port");
    expect(await app.js<string>("__bh.camera.pilot.auto")).toBe("none");
    await app.settled(60_000);
    // (pushed right until two metres off: the port is on the left)
    for (let k = 0; k < 6 && (await app.js<number>("__bh.camera.dockInfo.lateral")) < 2; k++) await app.hold("KeyL", 1500);
    const off = await app.js<number>("__bh.camera.dockInfo.lateral");
    const L = await light();
    console.log(`  port: ${off.toFixed(1)} m across, light at ${L.x.toFixed(2)} ${L.y.toFixed(2)}`);
    expect([off > 1.5, L.x < -0.35, Math.abs(L.y) < Math.abs(L.x)]).toEqual([true, true, true]);
    await keep("amarrage");
    await press("A");
    expect([await app.js<string>("__bh.camera.pilot.auto"), (await state()).said?.how]).toEqual(["dock", "taken"]);
    await app.press("Backspace");
    await app.waitFor(`__bh.camera.pilot.auto === "none"`, 3_000);
  }, 120_000);

  test("a dogfight: the amber on a bandit's side; A drops the countermeasures", async () => {
    await app.step("le combat");
    await app.js(
      `(Object.assign(__bh.settings, { vessel: "f35", shipMount: "cockpit", flightMode: "plane", weather: "fair", damage: false }), __bh.refresh(), 1)`,
    );
    await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
    await app.js(`(__bh.game.fight("dogfight"), 1)`);
    await app.waitFor(`__bh.camera.combat?.status === "run" && !!__bh.camera.combat.last`, 30_000);
    await app.js(`((c) => (c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt), hdg: 0, spd: 230 }), 1))(__bh.camera)`);
    await page("combat", "threats");
    await app.settled(90_000);
    // (the bandits off the nose, by the fight's own places: east and north of us, turned by our heading)
    const bandits = () =>
      app.js<number[]>(`((C) => C.world.targets.filter((q) => q.alive && !q.friendly && q.kind === "fighter").map((q) => {
        const [e, n] = [q.p[0] - C.last.p[0], q.p[1] - C.last.p[1]];
        return ((Math.atan2(e, n) - Math.atan2(C.last.fwd[0], C.last.fwd[1])) * 180) / Math.PI;
      }))(__bh.camera.combat)`);
    const apart = (a: number, b: number) => Math.abs(((((a - b) % 360) + 540) % 360) - 180);
    let near = 180;
    for (let k = 0; k < 20 && near > 40; k++) {
      const [at, L] = [await bandits(), await light()];
      const deg = (Math.atan2(L.x, L.y) * 180) / Math.PI;
      // (two of them on two sides: their middle says nothing)
      if (at.length && L.all > 60 && Math.hypot(L.x, L.y) > 0.35) near = Math.min(...at.map((b) => apart(b, deg)));
      if (near > 40) await Bun.sleep(500);
      else console.log(`  threats: light at ${deg.toFixed(0)}°, bandits at ${at.map((b) => b.toFixed(0)).join(", ")}°`);
    }
    expect(near).toBeLessThan(40);
    await keep("combat");
    const flares = () => app.js<number>("__bh.camera.combat.world.stores.flares");
    const had = await flares();
    await press("A");
    expect([(await state()).said?.act, await flares()]).toEqual(["Countermeasures", had - 1]);
    await app.js("(__bh.camera.combatEnd(), 1)");
  }, 240_000);

  test("the raft off Porquerolles: its steps lit; over the castaway, A sends the hoist down", async () => {
    await app.step("le sauvetage");
    await app.js("__bh.heli.fly()");
    await app.waitFor("__bh.renderer.ship.meshes.h145 && !!__bh.heli.state()", 60_000);
    await app.waitFor(`__bh.heli.task("sea").includes("—")`, 40_000);
    await app.waitFor("!__bh.heli.state().waits", 40_000);
    await page("rescue", "rescue");
    const S = await app.js<{ step: number; steps: number }>("__bh.heli.state().task");
    // (each step a light, the first bottom left; none lit past the last)
    const order = [4, 3, 2, 1, 0, 9, 8, 7, 6, 5];
    const r = (await light()).ring;
    const sum = (i: number) => r[i * 3]! + r[i * 3 + 1]! + r[i * 3 + 2]!;
    expect(order.map((i, k) => k < S.steps === sum(i) > 0)).toEqual(order.map(() => true));
    await keep("sauvetage-depart");
    await app.js("(__bh.heli.takeoff(), 1)");
    await app.waitFor("__bh.heli.state().task.step >= 2", 50_000);
    const at = [43.02, 6.285];
    await app.js(`(__bh.heli.air({ lat: ${at[0]}, lon: ${at[1]}, h: 90, hdg: 150, speed: 0 }), 1)`);
    await app.js(`__bh.heli.go({ lat: ${at[0]}, lon: ${at[1]}, name: "PERSON", hover: 15 })`);
    await app.waitFor("((s) => s.task.step >= 3 && s.task.dist < 8 && s.agl < 25)(__bh.heli.state())", 60_000);
    const cable = () => app.js<number>("__bh.camera.heliNow()?.line?.length ?? 0");
    const was = await cable();
    await press("A");
    expect((await state()).said?.act).toBe("Hoist");
    await Bun.sleep(4000);
    const out = await cable();
    console.log(`  hoist: ${was.toFixed(1)} m of cable, then ${out.toFixed(1)}`);
    expect(out).toBeGreaterThan(was + 1);
    await keep("sauvetage-treuil");
  }, 300_000);

  test("on foot on the Moon: the craft behind, then its hatch, and aboard", async () => {
    await app.step("à pied");
    await app.js(
      `(Object.assign(__bh.settings, { vessel: "ranger", shipMount: "cockpit" }), __bh.refresh(), __bh.game.land("moon", 0, -100), 1)`,
    );
    await app.waitFor(`__bh.fleet.active === "ranger" && !!__bh.camera.ourLanded`, 30_000);
    await app.press("KeyK", "K", { shift: true });
    await page("foot", "foot");
    const away = () => app.js<number>("__bh.camera.character.accessDistance()");
    // (by the hatch: the ring green, no white — the green itself has a little red)
    await app.waitFor("__bh.camera.character.grounded", 15_000);
    expect(await away()).toBeLessThan(3);
    await Bun.sleep(400);
    const by = await light();
    expect([by.all < 60, by.ring.some((x, i) => i % 3 === 1 && x > 40)]).toEqual([true, true]);
    await keep("a-pied-echelle");
    // (walked off along the way seen: what is left behind is at the bottom of the ring)
    for (let k = 0; k < 8 && (await away()) < 15; k++) await app.hold("KeyW", 2000);
    const [far, L] = [await away(), await light()];
    console.log(`  foot: ${far.toFixed(1)} m from the hatch, light at ${L.x.toFixed(2)} ${L.y.toFixed(2)}`);
    expect([far > 10, L.y < -0.35]).toEqual([true, true]);
    await keep("a-pied-loin");
    await press("A");
    // (too far from the hatch: nothing changes, and the board says no after a second)
    await app.waitFor(`${P}.status().state.said?.how === "refused"`, 3_000);
    // (back by the board's light alone, walked the way it shows, until the ring is green)
    let k = 0;
    for (; k < 60; k++) {
      const w = await light();
      if (w.all < 60) break;
      const key = Math.abs(w.y) > Math.abs(w.x) ? (w.y > 0 ? "KeyW" : "KeyS") : w.x > 0 ? "KeyD" : "KeyA";
      await app.hold(key, (await away()) > 7 ? 700 : 250);
      await Bun.sleep(200);
    }
    console.log(`  foot: back at ${(await away()).toFixed(1)} m in ${k} steps by the light`);
    expect(await away()).toBeLessThan(3);
    await press("A");
    await app.waitFor("!__bh.camera.character.active", 5_000);
    expect(app.cdp.errors).toEqual([]);
  }, 180_000);
});
