import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { deckHand } from "./lib/shuttle-deck";

// The Shuttle's arm and Hubble in the page (docs/PLAN-NAVETTE-HELICOPTERES.md, N11; the arm itself: tests/shuttle-arm.test.ts, its flight:
// tests/shuttle-arm-flight.test.ts) — class: contract. What only the page shows: Hubble and its berth drawn where the flight has them, the
// arm's rig at its joints, its cameras, its card. ARM_OUT (remote-results/shuttle-arm). Duration: ~2 min on the M1 Max.

const OUT = process.env.ARM_OUT ?? "remote-results/shuttle-arm";

describe.skipIf(!E2E)("the Shuttle's arm takes Hubble", () => {
  let app: App;
  const until = async (cond: string, most: number) => {
    const ok =
      await app.js<boolean>(`(async () => { const c = __bh.camera, A = () => c.arm.state; for (let i = 0; i < ${most * 30} && !(${cond}); i++) { __bh.step(1 / 30);
      if (i % 60 === 59) await new Promise((r) => requestAnimationFrame(r)); } return !!(${cond}); })()`);
    expect([cond, ok]).toEqual([cond, true]);
  };
  const shot = async (name: string, view: string) => {
    await app.js(`(async () => { Object.assign(__bh.settings, { shipMount: "${view}" }); __bh.refresh(); __bh.camera.viewReset?.();
      for (let i = 0; i < 90; i++) { __bh.step(1 / 60); await new Promise((r) => requestAnimationFrame(r)); } return 1; })()`);
    await app.shot(`${OUT}/${name}-${view}.png`);
  };
  /** a picture of it from outside, its screen cleared: the camera's turn, its height [°], its distance [m] */
  const film = async (name: string, yaw: number, pitch: number, dist: number) => {
    await app.js(`(async () => { document.body.classList.add("hide-ui"); Object.assign(__bh.settings, { shipMount: "around" }); __bh.refresh();
      __bh.camera.viewReset?.(); Object.assign(__bh.camera.outside, { yaw: ${yaw}, pitch: ${pitch}, dist: ${dist} });
      for (let i = 0; i < 150; i++) { __bh.step(1 / 60); await new Promise((r) => requestAnimationFrame(r)); } return 1; })()`);
    await app.shot(`${OUT}/film-${name}.png`);
    await app.js(`(document.body.classList.remove("hide-ui"), 1)`);
  };
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({
      hash: `scene=${encodeURIComponent("Earth: the Space Shuttle and Hubble")}`,
      ...{ lang: "fr", width: 1440, height: 810, tiles: true },
    });
    await app.waitFor(`__bh.camera.piloting && !!__bh.renderer.ship.meshes["shuttle"] && !!__bh.renderer.ship.meshes["hubble"]`, 90_000);
    await app.js(`(() => { __bh.freeze(true); Object.assign(__bh.settings, { dof: false, motionBlur: 0, dynamicResolution: false });
      window.said = []; const say = __bh.camera.onPilotMessage; __bh.camera.onPilotMessage = (m) => { said.push(m); say?.(m); };
      __bh.refresh(); __bh.step(1 / 30); return 1; })()`);
    await Bun.sleep(4000);
  }, 200_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("brought under it, taken, berthed", async () => {
    // (the scene opens on both, from outside; the next step stands out on the card)
    expect(await app.js<string>(`__bh.settings.shipMount`)).toBe("around");
    expect(await app.js<string>(`document.querySelector("[data-testid=arm-card] button.main").dataset.testid`)).toBe("arm-approach");
    await app.shot(`${OUT}/0-ouverture.png`);
    for (const v of ["armElbow", "around"]) await shot("1-depart", v);
    // (its card: what comes next, a key)
    expect(await app.js<string>(`document.querySelector("[data-testid=arm-card]").textContent`)).toContain("Approcher Hubble");
    await app.click("[data-testid=arm-approach]");
    expect(await app.js<boolean>(`__bh.camera.arm.approach`)).toBe(true);
    await until(`c.arm.kept`, 400);
    await app.click("[data-testid=arm-grapple]");
    await until(`A().task?.leg === 2`, 200);
    for (const v of ["armEnd", "armElbow", "around"]) await shot("2-approche", v);
    await until(`A().load === "arm" && !A().task`, 200);
    for (const v of ["around", "cabin"]) await shot("3-prise", v);
    // (panel A3's monitors at the aft station: the arm's two cameras, drawn; a camera asked for there)
    const hand = deckHand(app, OUT);
    await hand.monitors("3-moniteurs", ["wrist", "elbow"]);
    expect(await app.js<{ monitors: string[] }>(`__bh.game.television(2, "D")`)).toMatchObject({ monitors: ["auto", "D"] });
    await hand.monitors("3-moniteur-D", ["wrist", "D"]);
    // (a real click on the lower one: its next camera)
    await app.js(`(__bh.freeze(false), 1)`);
    await hand.go("A3-ctvm2-display", [0.32, 5.2, 11.35]);
    expect(await app.js<{ monitors: string[] }>(`__bh.game.television()`)).toMatchObject({ monitors: ["auto", "elbow"] });
    await app.js(`(__bh.freeze(true), 1)`);
    for (const [k, a] of [
      [150, 14],
      [-145, 22],
      [110, 8],
      [-160, 48],
    ].entries())
      await film(`prise-${k}`, a[0]!, a[1]!, 36);
    // (drawn where the flight has it: Hubble on the arm's hand, its berth in the bay, the arm's joints on the rig)
    const seen = await app.js<{
      n: string[];
      rig: number;
      q: number;
    }>(`(() => { const r = __bh.renderer; return { n: r.combatOthers.map((o) => o.id).sort(),
      rig: r.shuttlePose.props["fdm/jsbsim/systems/rms/ang-shoulder-pitch-deg"], q: __bh.camera.arm.state.q[1] }; })()`);
    expect(seen.n).toEqual(["hubble", "hubble-berth"]);
    expect(seen.rig).toBeCloseTo(-seen.q, 6);
    await app.click("[data-testid=arm-berth]");
    await until(`A().latch === 1 && !A().task`, 900);
    for (const v of ["around", "armElbow", "cabin", "quarter"]) await shot("4-soute", v);
    await app.click("[data-testid=arm-release]");
    await until(`!A().task`, 200);
    expect(await app.js<string>(`__bh.camera.arm.state.load`)).toBe("berth");
    // (its panel, by the mouse: the drive selected, the arm safed)
    await app.js(`(Object.assign(__bh.settings, { shipMount: "cabin" }), __bh.refresh(), 1)`);
    await shot("5-pose", "around");
    console.log((await app.js<string[]>(`said`)).join("\n"), await app.js(`document.querySelector("[data-testid=arm-card]").innerText`));
    // (an hour on: by night, under the bay's lamps)
    await app.js(`(async () => { const s = __bh.settings, w = s.timeSpeed; s.timeSpeed = 60 * w; for (let i = 0; i < 60 * 30; i++) { __bh.step(1 / 30);
      if (__bh.renderer.dockLamps?.level > 0.99) break; if (i % 30 === 29) await new Promise((r) => requestAnimationFrame(r)); } s.timeSpeed = w;
      for (let i = 0; i < 240; i++) { __bh.step(1 / 30); await new Promise((r) => requestAnimationFrame(r)); } return 1; })()`);
    for (const v of ["around", "cabin", "armElbow"]) await shot("6-nuit", v);
  }, 600_000);

  test("heard: its joints' motors at the aft station, its snare, a docking told in French", async () => {
    await app.js(
      `(() => { Object.assign(__bh.settings, { sound: true, soundVolume: 0.7, shipMount: "cabin" }); __bh.refresh(); __bh.freeze(false); return 1; })()`,
    );
    // (a real click: the page may sound)
    await app.click("[data-testid=arm-grapple]");
    await app.waitFor(`__bh.sound.awake().includes("works-arm")`, 20_000);
    const level =
      await app.js<number>(`(async () => { let m = -200; for (let i = 0; i < 90; i++) { await new Promise((r) => requestAnimationFrame(r));
      m = Math.max(m, __bh.sound.level()); } return m; })()`);
    console.log("  the arm at work, aft station:", level.toFixed(1), "dBFS (RMS)");
    expect(level).toBeWithin(-55, -8);
    // (the rest of its way four times as fast)
    await app.js(`(__bh.settings.timeSpeed *= 4, __bh.refresh(), 1)`);
    await app.waitFor(`__bh.camera.arm.state.load === "arm" && !__bh.camera.arm.state.task`, 50_000);
    const n = () =>
      app.js<{ knocks: number; docks: number }>(`(({ knocks, docks }) => ({ knocks, docks }))(__bh.sound.spaceState().cabin)`);
    const a = await n();
    expect(a.knocks).toBeGreaterThanOrEqual(2);
    await app.js(
      `(__bh.events?.emit?.("pilotMessage", { text: "Amarré — ISS · PMA-2 · 0.03 m/s", t: 0 }) ?? __bh.camera.onPilotMessage("Amarré — ISS · PMA-2 · 0.03 m/s"), 1)`,
    );
    expect((await n()).docks).toBe(a.docks + 1);
  }, 260_000);
});
