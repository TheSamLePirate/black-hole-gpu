import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// journey — The Parrot Flypad as the game's pad (input/flypad.ts — Sam, 11 Dec 2026: « On va ajouter le Flypad comme manette, en
// général dans le jeu »). The real page linked to Flypad Studio's WebSocket (its protocol 1):
//   - Sam's own Flypad Studio on this Mac (ws://localhost:4747/ws) when it answers: linked by __bh.flypad.connect, the real pad
//     read — its states counted, its link and battery, listed with the game's pads —; said and skipped when it does not answer;
//   - then a fake Flypad Studio run by this test (a Bun WebSocket server speaking the same protocol), its sticks and buttons
//     pushed at 16 states a second as the pad sends them: the drone taken at Le Bourget, armed by A, lifted by the left stick
//     (the Flypad's throttle is its stick: L2 / R2 are buttons), 1 its mode (the X), R1 its ALT HOLD (the RB), Start the pause;
//   - the server stopped: the pad dropped and said; the setting off: the link let go.
//   - (22 Dec 2026, Sam: « le mode drone 3D doit aussi fonctionner avec le Flypad ») set down and disarmed, the throttle « centre »:
//     its controller in Betaflight's 3D; the stick down, A refused (THROTTLE); let go, A arms and the drone stays down (no thrust);
//     pushed up it lifts; pulled down a moment, its motors reversed; set down and disarmed.
// Steps: 1 boot · 2 Sam's Flypad Studio · 3 the fake one, the drone · 3b the Flypad in 3D · 4 lost, let go. Shots in remote-results/flypad/.
// Duration: ~2 min on this Mac (Le Bourget from the e2e cache). Done when: the four steps' checks said and none failed.
afterAll(stopServer);

const OUT = "remote-results/flypad";

interface Fp {
  on: boolean;
  status: string;
  url: string;
  link: string | null;
  battery: number | null;
  states: number;
  axes: number[] | null;
  pressed: number[];
}

test.skipIf(!E2E)(
  "the Parrot Flypad: Sam's Flypad Studio read live; a fake one flies the drone — A arms, the left stick lifts, 1 its mode, R1 ALT HOLD, Start pauses; lost and let go",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const problems: string[] = [];
    const check = (ok: boolean, what: string) => {
      console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`);
      if (!ok) problems.push(what);
      return ok;
    };
    // (the fake Flypad Studio: its hello, link and battery at the connection, then a state every 60 ms — the pad's cadence)
    const pad = {
      left: { x: 0, y: 0 },
      right: { x: 0, y: 0 },
      buttons: { A: false, B: false, "1": false, "2": false, L1: false, L2: false, R1: false, R2: false, Start: false } as Record<
        string,
        boolean
      >,
      down: [] as string[],
      up: [] as string[],
    };
    let seq = 0;
    const socks = new Set<import("bun").ServerWebSocket<unknown>>();
    const fake = Bun.serve({
      port: 0,
      fetch: (req, srv) => (srv.upgrade(req, { data: undefined }) ? undefined : new Response("Flypad Studio (fake)")),
      websocket: {
        open(ws) {
          socks.add(ws);
          ws.send(JSON.stringify({ type: "hello", protocol: 1, server: "flypad-studio", buttons: Object.keys(pad.buttons) }));
          ws.send(JSON.stringify({ type: "link", status: "connected", device: "FLYPAD_E2E" }));
          ws.send(JSON.stringify({ type: "battery", level: 64 }));
        },
        close(ws) {
          socks.delete(ws);
        },
        message() {},
      },
    });
    const tick = setInterval(() => {
      const m = JSON.stringify({
        type: "state",
        seq: seq++,
        connected: true,
        ...pad,
        pressed: Object.keys(pad.buttons).filter((k) => pad.buttons[k]),
      });
      pad.down = [];
      pad.up = [];
      for (const s of socks) s.send(m);
    }, 60);
    /** a button tapped as the pad sends it: down and up within one state (shorter than the game's frame) */
    const tap = async (name: string) => {
      pad.down.push(name);
      pad.up.push(name);
      await Bun.sleep(250);
    };
    const app = await App.boot({ width: 1280, height: 800, hash: "scene=game:artemis", tiles: true });
    app.steps(["1 · démarrage", "2 · Flypad Studio de Sam", "3 · le drone au Flypad", "3b · le Flypad en 3D", "4 · perdu, lâché"]);
    const fp = () => app.js<Fp>("(__bh.touch(), __bh.flypad.state())");
    const st = () =>
      app.js<{ armed: boolean; mode: string; agl: number | null; climbMs: number; altHold: { flying: boolean; switch: boolean } }>(
        "(__bh.touch(), __bh.drone.state())",
      );
    try {
      // ---------------------------------------------------------------- 1
      await app.step("1 · démarrage");
      await app.js(`(() => { Object.assign(__bh.settings, { earthPipeline: "raster", dof: false, motionBlur: 0, wind: 0, damage: false,
        droneStickMode: "2", droneThrottle: "trigger" });
      __bh.game.setDate("2026-06-21T10:00:00Z"); __bh.settings.animate = true; __bh.settings.vessel = "f35"; __bh.touch(); return 1; })()`);
      await app.waitFor(`(__bh.touch(), __bh.fleet.active === "f35")`, 20_000);
      await app.js(`(() => { __bh.game.lineUp("Paris – Le Bourget"); __bh.touch(); return 1; })()`);
      check((await fp()).status === "off" && !(await fp()).on, "off by default: no socket tried");
      await app.dataSettled("Le Bourget's ground", { maxMs: 90_000 });
      await app.stepDone("F-35 aligné au Bourget, le Flypad éteint");

      // ---------------------------------------------------------------- 2
      await app.step("2 · Flypad Studio de Sam");
      const real = await fetch("http://localhost:4747/api/info", { signal: AbortSignal.timeout(1500) })
        .then((r) => r.json() as Promise<{ server?: string }>)
        .catch(() => null);
      if (real?.server === "flypad-studio") {
        await app.js(`__bh.flypad.connect("ws://localhost:4747/ws")`);
        const live = await app.waitOptional(`(__bh.touch(), __bh.flypad.state().status === "connected")`, 8_000);
        const a = await fp();
        await Bun.sleep(1000);
        const b = await fp();
        check(live !== null, `Sam's Flypad Studio: ${a.status}, its pad ${a.link}, battery ${a.battery} %`);
        check(b.states - a.states >= 10, `its states read live: ${b.states - a.states} in 1 s (the pad's ~16 Hz)`);
        check(
          await app.js<boolean>(`__bh.camera.pad.list().some((p) => p.id === "Parrot Flypad (Flypad Studio)")`),
          "listed with the game's pads",
        );
        await app.stepDone(`réel : ${b.states - a.states} états/s, batterie ${b.battery} %`, problems.length === 0);
      } else {
        console.log("  (Sam's Flypad Studio does not answer on localhost:4747: its step skipped)");
        await app.stepDone("Flypad Studio absent : étape sautée");
      }

      // ---------------------------------------------------------------- 3
      await app.step("3 · le drone au Flypad");
      check((await app.js<boolean>(`__bh.flypad.connect("ws://localhost:${fake.port}/ws")`)) === true, "linked to the fake Flypad Studio");
      await app.waitFor(`(__bh.touch(), __bh.flypad.state().status === "connected")`, 8_000);
      check((await fp()).battery === 64, `its battery read: ${(await fp()).battery} %`);
      // (the pads the page sees — an Xbox pad left on beside it took the Flypad's place before 11 Dec: the Flypad read first)
      const pads = await app.js<string[]>("__bh.camera.pad.list().map((p) => p.id)");
      check(
        (await app.js<string | null>("(__bh.camera.pad.poll() ?? { id: null }).id")) === "Parrot Flypad (Flypad Studio)",
        `the pad read is the Flypad (the page sees: ${pads.join(" · ")})`,
      );
      const took = await app.js<string | null>("__bh.drone.fly()");
      check(took === null, `the drone taken (${took ?? "done"})`);
      await app.waitFor(`(__bh.touch(), __bh.fleet.active === "drone")`, 10_000);
      await app.waitOptional(`(__bh.touch(), !__bh.drone.state().armingDisabled.includes("BOOTGRACE"))`, 15_000);
      // (the throttle at zero: the left stick held down — the Flypad's throttle is its stick)
      pad.left.y = -1;
      await Bun.sleep(400);
      await tap("A");
      const armed = await app.waitOptional("(__bh.touch(), __bh.drone.state().armed)", 3_000);
      check(armed !== null, "A: armed");
      await tap("1");
      check((await st()).mode === "horizon", `1 (X): the mode → ${(await st()).mode}`);
      await tap("1");
      await tap("1");
      // (the Flypad's way — VOL-DRONES leçon 10 —: ALT HOLD on before the take-off, R1; the stick let go to its centre (half throttle:
      // raised) engages it on the ground — it stays there; engaged climbing fast instead, it overshoots by the height its speed carries
      // (17 m at 17 m/s, Betaflight's law: e2e flypad, 11 Dec 2026))
      await tap("R1");
      pad.left.y = 0;
      const held = await app.waitOptional("(__bh.touch(), __bh.drone.state().altHold?.flying)", 3_000);
      await Bun.sleep(2000);
      const g0 = (await st()).agl ?? 99;
      check(held !== null && g0 < 1.5, `R1 (RB), the stick centred: ALT HOLD flying on the ground — it stays (${g0.toFixed(1)} m)`);
      // (the left stick up: a climb at its rate, ≤ 5 m/s; let go: the height held)
      pad.left.y = 0.8;
      await Bun.sleep(1500);
      const climb = (await st()).climbMs;
      const up = await app.waitOptional("(__bh.touch(), (__bh.drone.state().agl ?? 0) > 7)", 8_000);
      check(
        up !== null && climb > 1.5 && climb < 6,
        `the left stick up: climbing at ${climb.toFixed(1)} m/s (≤ 5 asked), up to ${(await st()).agl?.toFixed(1)} m`,
      );
      pad.left.y = 0;
      await Bun.sleep(2500);
      const h0 = (await st()).agl ?? 0;
      await Bun.sleep(3000);
      const h1 = (await st()).agl ?? 0;
      check(Math.abs(h1 - h0) < 1.2, `the stick let go: the height held (${h0.toFixed(1)} → ${h1.toFixed(1)} m in 3 s)`);
      await app.js(`(() => { __bh.settings.shipMount = "chase"; __bh.refresh(); __bh.touch(); return 1; })()`);
      await Bun.sleep(1000);
      await app.shot(`${OUT}/drone-flypad.png`);
      await tap("Start");
      const paused = await app.waitOptional(`document.body.classList.contains("paused")`, 3_000);
      check(paused !== null, "Start (Menu): the pause");
      await app.press("Escape");
      await app.waitOptional(`!document.body.classList.contains("paused")`, 3_000);
      await app.stepDone(`armé, ALT HOLD ${h0.toFixed(1)}→${h1.toFixed(1)} m, pause`, problems.length === 0);

      // ---------------------------------------------------------------- 3b
      await app.step("3b · le Flypad en 3D");
      const fc3d = () => app.js<boolean>("!!__bh.camera.droneRun?.flight.fc.feature3d");
      // (the stick down first — its throttle as a radio's: zero; centred it would be half, a climb once ALT HOLD is off —, set down
      // by the relaunch — the motors stopped —, ALT HOLD off by R1, disarmed by A)
      pad.left.y = -1;
      await Bun.sleep(400);
      await app.js("(__bh.drone.relaunch(), __bh.touch(), 1)");
      await tap("R1");
      await tap("A");
      const off = await app.waitOptional("(__bh.touch(), !__bh.drone.state().armed)", 3_000);
      check(off !== null, "relaunched, R1 then A: disarmed on the ground");
      check(!(await fc3d()), "the throttle « trigger »: the Flypad's stick as a radio's, no 3D");
      await app.js(`(() => { __bh.settings.droneThrottle = "centre"; __bh.touch(); return 1; })()`);
      const on3d = await app.waitOptional("(__bh.touch(), !!__bh.camera.droneRun?.flight.fc.feature3d)", 3_000);
      check(on3d !== null, "« centre », disarmed: the Flypad flies in Betaflight's 3D");
      await app.waitOptional(`(__bh.touch(), !__bh.drone.state().armingDisabled.includes("BOOTGRACE"))`, 15_000);
      pad.left.y = -1;
      await Bun.sleep(400);
      await tap("A");
      await Bun.sleep(400);
      const refused = await st();
      check(!refused.armed, "the stick down in 3D (full reverse): A refused");
      pad.left.y = 0;
      await Bun.sleep(400);
      await tap("A");
      const armed3d = await app.waitOptional("(__bh.touch(), __bh.drone.state().armed)", 3_000);
      await Bun.sleep(1200);
      const g3 = (await st()).agl ?? 99;
      check(armed3d !== null && g3 < 0.5, `the stick let go: A arms, the drone stays down — no thrust (${g3.toFixed(2)} m)`);
      pad.left.y = 0.6;
      const lifted = await app.waitOptional("(__bh.touch(), (__bh.drone.state().agl ?? 0) > 6)", 6_000);
      check(lifted !== null, `pushed up: lifted to ${((await st()).agl ?? 0).toFixed(1)} m`);
      // (pulled down a moment: braked, then reversed — watched every frame in the page)
      await app.js(`(() => { window.__rev = false; const f = () => { if (__bh.camera.droneRun?.flight.state.reversed) window.__rev = true;
        if (!window.__rev) requestAnimationFrame(f); }; requestAnimationFrame(f); return 1; })()`);
      pad.left.y = -0.6;
      const rev = await app.waitOptional("(__bh.touch(), window.__rev === true)", 3_000);
      pad.left.y = 0.4;
      check(rev !== null, "pulled down in the air: the motors reversed");
      await app.waitOptional("(__bh.touch(), !__bh.camera.droneRun?.flight.state.reversed)", 3_000);
      await Bun.sleep(800);
      const back = await app.js<boolean>("!!__bh.camera.droneRun?.flight.state.reversed");
      check(!back, "pushed up again: the motors forwards");
      await app.shot(`${OUT}/drone-flypad-3d.png`);
      pad.left.y = 0;
      await app.js("(__bh.drone.relaunch(), __bh.touch(), 1)");
      await tap("A");
      await app.waitOptional("(__bh.touch(), !__bh.drone.state().armed)", 3_000);
      await app.stepDone(`3D : refusé en bas, armé au centre (${g3.toFixed(2)} m), monté, inversé`, problems.length === 0);

      // ---------------------------------------------------------------- 4
      await app.step("4 · perdu, lâché");
      clearInterval(tick);
      for (const s of socks) s.close();
      void fake.stop(true);
      const lost = await app.waitOptional(`(__bh.touch(), __bh.flypad.state().status === "connecting")`, 4_000);
      check(
        lost !== null && !(await app.js<boolean>(`__bh.camera.pad.list().some((p) => p.id === "Parrot Flypad (Flypad Studio)")`)),
        "the server gone: the pad dropped, the link retrying",
      );
      await app.js("__bh.flypad.disconnect()");
      check((await fp()).status === "off" && !(await fp()).on, "disconnect: the setting off, the link let go");
      await app.js(`__bh.flypad.connect("ws://localhost:4747/ws")`);
      await app.js("__bh.flypad.disconnect()");
      check(app.cdp.errors.length === 0, `no page errors (${app.cdp.errors.slice(0, 3).join(" | ")})`);
      await app.stepDone("perdu, puis lâché", problems.length === 0);
    } finally {
      clearInterval(tick);
      void fake.stop(true);
      app.close();
    }
    if (problems.length) console.log(`\n  FAILED:\n  - ${problems.join("\n  - ")}`);
    expect(problems).toEqual([]);
  },
  300_000,
);
