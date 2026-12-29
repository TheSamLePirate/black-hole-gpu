import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// journey — The H145's rescues at their real places (docs/PLAN-NAVETTE-HELICOPTERES.md, H7), flown by its own autopilot and the hoist, the long
// cruise jumped (put in the air near the place, near home):
//   1 the climber on the Mer de Glace: his orange smoke seen, the rescuer down the cable, both up, set down on the DZ des Bois;
//   2 the raft off Porquerolles: the castaway winched up over the swell, set down at Hyères;
//   3 the night in the calanques: her lamp, the searchlight on her, set down on the roof of the Timone;
//   4 the crate on its hook, set down on the painted H; the HUD's line of the exercise.
// Shots in remote-results/heli-rescue/. Duration: ~8 min on this Mac. Done when: each exercise ends « done », its person « safe », not lost, no error.
const OUT = "remote-results/heli-rescue";
// (WHOLE=1: the cruise flown too, both ways, nothing jumped — its frames stepped as fast as the machine draws them)
const WHOLE = process.env.WHOLE === "1";
interface Task {
  id: string;
  step: number;
  steps: number;
  say: string;
  state: string;
  person: string | null;
  dist: number | null;
  marks: number | null;
  parts: Record<string, number> | null;
}
interface Heli {
  lat: number;
  lon: number;
  h: number;
  agl: number;
  lost: string | null;
  struck: string | null;
  on: string | null;
  onGround: boolean;
  waits: boolean;
  go: { phase: string; dist: number } | null;
  task: Task | null;
}
const PLACE = {
  mountain: { person: [45.905, 6.942], home: [45.93893, 6.89584] },
  sea: { person: [43.02, 6.285], home: [43.0948, 6.1484] },
  night: { person: [43.2172, 5.4588], home: [43.28973, 5.40257] },
} as const;

describe.skipIf(!E2E)("the H145's rescues", () => {
  let app: App;
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1600, height: 900, hash: "scene=game:interstellar", tiles: true });
    app.steps(["la Mer de Glace", "le radeau", "la nuit à Sugiton", "la caisse sur le H"]);
    await app.waitFor("__bh.camera.piloting", 60_000);
    await app.js(`(Object.assign(__bh.settings, { traffic: false, wind: 0 }), 1)`);
    expect(await app.js<string | null>("__bh.heli.fly()")).toBeNull();
    await app.waitFor("__bh.renderer.ship.meshes.h145 && __bh.heli.state()?.onGround", 60_000);
  }, 400_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });
  const now = () => app.js<Heli>("__bh.heli.state()");
  const say = (js: string) => app.js<string>(js);
  const shot = async (name: string, mount: string, yaw = 0, pitch = 6, dist = 26) => {
    await app.js(`(__bh.settings.shipMount = ${JSON.stringify(mount)}, __bh.refresh(), 1)`);
    await Bun.sleep(1200);
    if (mount === "around") await app.js(`(Object.assign(__bh.camera.outside, { yaw: ${yaw}, pitch: ${pitch}, dist: ${dist} }), 1)`);
    await Bun.sleep(900);
    await app.shot(`${OUT}/${name}.png`);
  };
  /** a condition on its state waited for, by turns of 50 s, its flight told */
  const until = async (what: string, js: string, turns = 1) => {
    for (let k = 0; k < turns; k++) {
      const done = await app.waitFor(`((s) => !!s.lost || s.task?.state !== "flown" || (${js}))(__bh.heli.state())`, 50_000).then(
        () => true,
        () => false,
      );
      const s = await now();
      const T = s.task;
      console.log(
        `   ${what} ${done ? "✓" : "…"} étape ${T?.step}/${T?.steps} ${T?.state} ${T?.person ?? ""} à ${Math.round(T?.dist ?? 0)} m, sol ${s.agl.toFixed(0)} m, ${s.go?.phase ?? "—"} ${s.lost ?? ""}`,
      );
      if (s.lost) throw new Error(`${what}: lost, ${s.lost} against ${s.struck}`);
      if (done) return s;
    }
    throw new Error(`${what}: never`);
  };
  const near = async (at: readonly [number, number] | readonly number[], up: number, north: number, east: number, hdg: number) => {
    const p = { lat: at[0]! + north / 111_000, lon: at[1]! + east / (111_000 * Math.cos((at[0]! * Math.PI) / 180)) };
    // (high first, then lower, for its fine ground to load; then at its height over it)
    const air = (h: number) => app.js(`(__bh.heli.air({ lat: ${p.lat}, lon: ${p.lon}, h: ${h}, hdg: ${hdg}, speed: 0 }), 1)`);
    await air(3000);
    await Bun.sleep(1500);
    for (const over of [500, 200]) {
      const s = await now();
      await air(s.h - s.agl + over);
      await app
        .waitFor(`((a) => a.z >= a.contactZ - 1)(__bh.renderer.earthTiles.contactAt(${p.lat}, ${p.lon}))`, 30_000)
        .catch(() => console.log("   sol fin : pas encore"));
    }
    await app.settled(60_000);
    const s = await now();
    await air(s.h - s.agl + up);
    await Bun.sleep(400);
  };

  /** the way there or back flown whole by its autopilot, until within `m` metres of the place */
  const cruise = async (at: readonly number[], name: string, m: number) => {
    await say(`__bh.heli.go({ lat: ${at[0]}, lon: ${at[1]}, name: "${name}", hover: 60 })`);
    await app.js("(__bh.freeze(true), 1)");
    const t0 = Date.now();
    let flown = 0;
    for (; flown < 900; flown += 10) {
      const s = await app.js<{ d: number; agl: number; lost: string | null }>(`(async () => {
        for (let i = 0; i < 300; i++) { __bh.step(1 / 30); if (i % 6 === 5) await new Promise((r) => requestAnimationFrame(r)); }
        const s = __bh.heli.state(), k = Math.PI / 180;
        return { d: 6371e3 * Math.hypot((s.lat - ${at[0]}) * k, (s.lon - ${at[1]}) * k * Math.cos(s.lat * k)), agl: s.agl, lost: s.lost }; })()`);
      if (flown % 60 === 0) console.log(`   ${name} ${flown} s : à ${(s.d / 1000).toFixed(1)} km, sol ${s.agl.toFixed(0)} m`);
      if (s.lost) throw new Error(`${name}: lost on the way, ${s.lost}`);
      if (s.d < m) break;
    }
    await app.js("(__bh.freeze(false), 1)");
    console.log(`   ${name}: ${flown} s de vol en ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    if (flown >= 900) throw new Error(`${name}: never there`);
  };

  const rescue = async (id: keyof typeof PLACE, o: { dark?: boolean; yaw: number }) => {
    const P = PLACE[id];
    let said = "";
    for (let k = 0; k < 40 && !said.includes("—"); k++) {
      said = await say(`__bh.heli.task(${JSON.stringify(id)})`);
      if (!said.includes("—")) await Bun.sleep(1000);
    }
    console.log("  ", said);
    expect(said).toContain("—");
    await app.waitFor("!__bh.heli.state().waits", 40_000);
    await app.settled(120_000);
    await shot(`${id}-1-depart`, "around", 200, 10, 34);
    if (id === "sea") await say(`__bh.heli.switch("floats", 1)`);
    await say("__bh.heli.takeoff()");
    await until("décollé", "s.task.step >= 2");
    if (WHOLE) await cruise(P.person, "PERSON", 60);
    else await near(P.person, 40, 120, -60, 150);
    await until("arrivé", "s.task.step >= 3");
    if (o.dark) {
      const hdg = 150;
      await shot(`${id}-2-lampe`, "cockpit");
      await say("__bh.heli.search(true)");
      await say(`__bh.heli.go({ lat: ${P.person[0]}, lon: ${P.person[1]}, name: "PERSON", hover: 30 })`);
      await until("au-dessus", "!s.go || s.go.phase === 'hover'");
      // (what hangs is what the beam follows: the rescuer half way down over her)
      await say(`__bh.heli.hoist("out")`);
      void hdg;
      await until("trouvée", "s.task.person !== 'waiting'");
      await shot(`${id}-3-faisceau`, "around", o.yaw, 24, 40);
    } else await shot(`${id}-2-fumigene`, "around", o.yaw, 12, 70);
    // (the survey's tiles joined to the global data's while they come: no square pit on the glacier — tile-seams.ts)
    console.log(`   raccords : ${await app.js<string>("JSON.stringify(__bh.renderer.earthTiles.seamStats)")}`);
    await say(`__bh.heli.go({ lat: ${P.person[0]}, lon: ${P.person[1]}, name: "PERSON", hover: 15 })`);
    await until("stationnaire", "s.task.dist < 5 && (!s.go || s.go.phase === 'hover')", 2);
    await shot(`${id}-4-dessus`, "around", o.yaw, 8, 34);
    await until("en place", `s.task.say.startsWith("G") `);
    await say(`__bh.heli.hoist("out")`);
    await Bun.sleep(4500);
    await shot(`${id}-5-treuil`, "around", o.yaw + 40, 4, 30);
    await until("attaché", "s.task.person === 'harnessed'");
    await say(`__bh.heli.hoist("in")`);
    await Bun.sleep(3000);
    await shot(`${id}-6-remontee`, "around", o.yaw + 40, -4, 24);
    await until("à bord", "s.task.person === 'aboard'");
    if (WHOLE) await cruise(P.home, "HOME", 200);
    else await near(P.home, 60, 150, 90, 210);
    await say(`__bh.heli.go({ lat: ${P.home[0]}, lon: ${P.home[1]}, name: "HOME", land: true })`);
    await shot(`${id}-7-retour`, "around", o.yaw, 16, 50);
    // (whole: over the valley at the height its ridges asked — 600 m —, then down at 3.5 m/s: three to four minutes)
    const s = await until("posé", "false", WHOLE ? 6 : 3).catch(now);
    await shot(`${id}-8-pose`, "around", o.yaw + 60, 16, 32);
    console.log("  ", JSON.stringify(s.task), s.on);
    expect([s.lost, s.task?.state, s.task?.person]).toEqual([null, "done", "safe"]);
    return s;
  };

  test("the climber on the Mer de Glace", async () => {
    await app.step("la Mer de Glace");
    await rescue("mountain", { yaw: 40 });
  }, 600_000);
  test("the raft off Porquerolles", async () => {
    await app.step("le radeau");
    await rescue("sea", { yaw: 60 });
  }, 600_000);
  test("the night in the calanques, then the roof of the Timone", async () => {
    await app.step("la nuit à Sugiton");
    const s = await rescue("night", { dark: true, yaw: 30 });
    expect(s.on).toBe("roof");
  }, 600_000);
  test("the crate set down on the H", async () => {
    await app.step("la caisse sur le H");
    await app.js(`(__bh.game.setDate("2026-07-10T15:30:00Z"), 1)`);
    // (beside Le Bourget's strip, as from the menu)
    await app.js(
      `(__bh.camera.heliSet({ lat: 48.97281 * Math.PI / 180, lon: 2.45526 * Math.PI / 180, heading: 247.8 * Math.PI / 180 }), 1)`,
    );
    await Bun.sleep(1000);
    await app.waitFor("!__bh.heli.state().waits", 40_000);
    await app.settled(60_000);
    console.log("  ", await say(`__bh.heli.task("sling")`));
    const at = () => app.js<{ lat: number; lon: number }>("__bh.camera.heliTaskCue()");
    await say("__bh.heli.takeoff()");
    await until("décollé", "s.task.step >= 2 && !s.go");
    let p = await at();
    await say(`__bh.heli.go({ lat: ${p.lat}, lon: ${p.lon}, name: "CRATE", hover: 9 })`);
    await until("sur la caisse", "!s.go", 2);
    console.log("  ", await say("__bh.heli.hook()"));
    await say("__bh.heli.ap({ crht: 25 })");
    await until("elle décolle", "s.task.step >= 4");
    await shot("caisse-1-portee", "around", 60, 6, 42);
    p = await at();
    await say(`__bh.heli.go({ lat: ${p.lat}, lon: ${p.lon}, name: "H", hover: 22 })`);
    await until("sur le H", "s.task.step >= 5 && !s.go", 2);
    await say("__bh.heli.ap({ crht: 11.2 })");
    await until("posée", "s.line?.down");
    await shot("caisse-2-h", "around", 60, 14, 36);
    await say("__bh.heli.drop()");
    await Bun.sleep(1500);
    const s = await now();
    console.log("  ", JSON.stringify(s.task));
    await shot("caisse-3-poste", "cockpit");
    expect([s.lost, s.task?.state]).toEqual([null, "done"]);
    expect(app.cdp.errors).toEqual([]);
  }, 400_000);
});
