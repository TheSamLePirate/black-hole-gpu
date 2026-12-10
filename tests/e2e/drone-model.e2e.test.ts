import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { readPng } from "./lib/png";

// contract — The flown drone's model in the Earth's raster (PLAN-DRONE-SIM-AAA DS2c, DS-S14): an F-35 lined up at Le Bourget, then
// the drone chosen — set down on the runway 3 m ahead of the camera —:
//   - its model the 5″ X frame made from its airframe (drone/model.ts), its underside on the ground (2–4 cm of height over it);
//   - drawn by the raster (earthPipeline "raster"), in the chase and quarter views: the shots with and without the hull
//     (`ship.debugSkip` "hull") differ where the drone stands (the A/B of its pixels — the positive witness; the same shot twice:
//     only the props' dither moves, under a quarter of the drone's pixels — the negative one), the game paused, the view's
//     camera still;
//   - set down from a landed jet, nobody clears its « lift-off » (Houston silent for a drone; the game told it stands);
//   - armed in Angle and climbed a few metres, paused: seen in the air, its props' blur drawn; the FPV view from its lens.
// Steps: 1 boot · 2 the drone set down · 3 the views on the ground · 4 in the air · 5 banked 60°: the chase and the orbit level
// (DS2d), the view fixed on its frame rolled.
// Shots in remote-results/drone-model/. Duration: ~2–3 min on this Mac (Le Bourget from the e2e cache).
// Done when: the four steps' checks said and none failed.
afterAll(stopServer);

const OUT = "remote-results/drone-model";

test.skipIf(!E2E)(
  "the flown drone's model drawn by the raster (DS2c): on the runway, in the air, its views",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const problems: string[] = [];
    const check = (ok: boolean, what: string) => {
      console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`);
      if (!ok) problems.push(what);
      return ok;
    };
    const app = await App.boot({ width: 1280, height: 800, hash: "scene=game:artemis", tiles: true });
    app.steps(["1 · démarrage", "2 · le drone posé", "3 · les vues au sol", "4 · en l'air", "5 · incliné : les vues de niveau"]);
    /** the share of pixels changed (sum of channels > 60) between two shots, over the whole picture and its central half */
    const changed = async (a: string, b: string) => {
      const A = readPng(new Uint8Array(await Bun.file(a).arrayBuffer())),
        B = readPng(new Uint8Array(await Bun.file(b).arrayBuffer()));
      let n = 0,
        k = 0;
      for (let y = Math.round(A.height / 4); y < Math.round((3 * A.height) / 4); y++)
        for (let x = Math.round(A.width / 4); x < Math.round((3 * A.width) / 4); x++) {
          const i = (y * A.width + x) * A.channels;
          n++;
          const d =
            Math.abs(A.data[i]! - B.data[i]!) + Math.abs(A.data[i + 1]! - B.data[i + 1]!) + Math.abs(A.data[i + 2]! - B.data[i + 2]!);
          if (d > 60) k++;
        }
      return k / n;
    };
    const frames = async (n: number) => {
      const f0 = await app.js<number>("__bh.renderer.completedFrames");
      await app.waitFor(`(__bh.touch(), __bh.renderer.completedFrames >= ${f0 + n})`, 20_000);
    };
    const view = async (mount: string) => {
      await app.js(
        `(() => { __bh.settings.shipMount = "${mount}"; __bh.refresh(); __bh.camera.viewReset?.(); __bh.touch(); return 1; })()`,
      );
      // (the view's camera eased onto its mount by the wall's clock, paused or not: the A/B once it is still — the drone's place on
      // the screen read until it stops moving)
      let last = "";
      for (let k = 0; k < 40; k++) {
        await frames(6);
        const now = await app.js<string>(
          `JSON.stringify(__bh.viewPose(), (k, v) => (typeof v === "number" ? Math.round(v * 1e7) / 1e7 : v))`,
        );
        if (now === last) break;
        last = now;
      }
      await frames(10);
    };
    /** the A/B of the drone's pixels in a view: with, without the hull, with again (the same shot twice: the negative witness) */
    const ab = async (name: string) => {
      await app.shot(`${OUT}/${name}.png`);
      await app.js(`(__bh.renderer.ship.debugSkip.add("hull"), __bh.touch(), true)`);
      await frames(8);
      await app.shot(`${OUT}/${name}-sans.png`);
      await app.js(`(__bh.renderer.ship.debugSkip.delete("hull"), __bh.touch(), true)`);
      await frames(8);
      await app.shot(`${OUT}/${name}-bis.png`);
      const seen = await changed(`${OUT}/${name}.png`, `${OUT}/${name}-sans.png`);
      const same = await changed(`${OUT}/${name}.png`, `${OUT}/${name}-bis.png`);
      console.log(
        `  ${name}: ${(100 * seen).toFixed(2)} % of the centre changed without the hull, ${(100 * same).toFixed(3)} % shot again`,
      );
      return { seen, same };
    };
    try {
      // ---------------------------------------------------------------- 1
      await app.step("1 · démarrage");
      await app.js(`(() => { Object.assign(__bh.settings, { earthPipeline: "raster", dof: false, motionBlur: 0, wind: 0, damage: false });
      __bh.game.setDate("2026-06-21T10:00:00Z"); __bh.settings.animate = true; __bh.settings.vessel = "f35"; __bh.touch(); return 1; })()`);
      await app.waitFor(`(__bh.touch(), __bh.fleet.active === "f35")`, 20_000);
      await app.js(`(() => { __bh.game.lineUp("Paris – Le Bourget"); __bh.touch(); return 1; })()`);
      await app.dataSettled("Le Bourget's ground", { maxMs: 90_000 });
      await app.stepDone("F-35 aligné au Bourget");

      // ---------------------------------------------------------------- 2
      await app.step("2 · le drone posé");
      await app.js(`(() => { window.__askedAt = __bh.voice.asked.length; __bh.settings.vessel = "drone"; __bh.touch(); return 1; })()`);
      const on = await app.waitOptional(`(__bh.touch(), __bh.fleet.active === "drone" && !!__bh.camera.droneRun)`, 20_000);
      check(on !== null, "the drone chosen and set down");
      const st = await app.js<{ h: number; armed: boolean; tris: number | null; lo: number[] | null; hi: number[] | null }>(`(() => {
      const R = __bh.camera.droneRun, b = __bh.renderer.ship.hullBound("drone");
      return { h: R.flight.heightOverGround(), armed: R.flight.fc.arming.armed, tris: null, lo: b && b.lo, hi: b && b.hi }; })()`);
      console.log(`  ${JSON.stringify(st)}`);
      check(st.h > 0.015 && st.h < 0.045, `on the ground: ${(100 * st.h).toFixed(1)} cm over it`);
      check(!st.armed, "disarmed");
      // (the lines asked of the voice since the drone was chosen — __bh.voice.asked, said or not; a few frames for the callouts' turn)
      await frames(30);
      const said = await app.js<{ landed: boolean; lines: string }>(`(() => ({ landed: __bh.camera.flightInfo().landed,
      lines: __bh.voice.asked.slice(window.__askedAt ?? 0).map((l) => l.id ?? l.text).join(" | ") }))()`);
      check(said.landed, "the game told it stands on the ground");
      if (!check(!/liftoff|Lift-off|Wheels up/.test(said.lines), `no lift-off said (${said.lines || "nothing"})`))
        // (what the journal saw then: the phases' changes)
        console.log(await app.js<string>(`__bh.game.log.text().split("\\n").slice(-25).join("\\n")`));
      // (its mesh the 5″'s: 0.29 m across between prop tips, its underside 25 mm under its centre)
      const span = st.lo && st.hi ? st.hi[0]! - st.lo[0]! : 0;
      check(Math.abs(span - 0.286) < 0.01, `its mesh the 5″ frame's (${span.toFixed(3)} m across)`);
      check(!!st.lo && Math.abs(st.lo[1]! + 0.025) < 0.002, `its underside at the contact depth (${st.lo?.[1]?.toFixed(4)} m)`);
      await app.stepDone("posé", problems.length === 0);

      // ---------------------------------------------------------------- 3
      await app.step("3 · les vues au sol");
      // (the game paused: the views' cameras still, the A/B on one instant — a running game had the camera glide between shots)
      await app.js(`(__bh.game.pause(true), __bh.touch(), true)`);
      for (const m of ["chase", "quarter"]) {
        await view(m);
        const r = await ab(`sol-${m}`);
        check(r.seen > 0.003, `${m}: the drone drawn (${(100 * r.seen).toFixed(2)} % of the centre)`);
        // (the same shot twice: only the props' dither moves — its pattern shifted each frame by design, ship.wgsl gisDither —, a
        // fraction of the drone's own pixels)
        check(r.same < 0.25 * r.seen, `${m}: the same shot twice: only the props' dither moved (${(100 * r.same).toFixed(3)} %)`);
      }
      await app.stepDone("vues au sol", problems.length === 0);

      // ---------------------------------------------------------------- 4
      await app.step("4 · en l'air");
      const air = await app.js<{ armed: boolean; h: number; why: string[] }>(`(() => {
      __bh.game.pause(false);
      const c = __bh.camera, R = c.droneRun;
      c.droneAngle(true); c.pilot.throttle = 0;
      // (Betaflight's arming: the throttle low, then the switch, past its boot grace — 5 s of its own time: none ran while paused)
      for (let i = 0; i < 180; i++) __bh.step(1 / 30);
      c.droneArm(true);
      for (let i = 0; i < 30; i++) __bh.step(1 / 30);
      // (a 5″ lifts some eight times its weight: a short push, then about its hover)
      c.pilot.throttle = 0.45;
      for (let i = 0; i < 20; i++) __bh.step(1 / 30);
      c.pilot.throttle = 0.3;
      for (let i = 0; i < 15; i++) __bh.step(1 / 30);
      __bh.game.pause(true);
      return { armed: R.flight.fc.arming.armed, h: R.flight.heightOverGround(), why: R.flight.fc.arming.reasons() }; })()`);
      console.log(`  ${JSON.stringify(air)}`);
      check(air.armed, "armed");
      check(air.h > 1 && air.h < 30, `climbed: ${air.h.toFixed(1)} m over the ground`);
      await view("chase");
      const r = await ab("air-chase");
      check(r.seen > 0.002, `in the air: the drone drawn (${(100 * r.seen).toFixed(2)} %)`);
      check(r.same < 0.25 * r.seen, `in the air: the same shot twice: only the props' dither moved (${(100 * r.same).toFixed(3)} %)`);
      await view("quarter");
      await app.shot(`${OUT}/air-quarter.png`);
      await view("cockpit");
      await app.shot(`${OUT}/air-fpv.png`);
      await app.stepDone("en l'air", problems.length === 0);

      // ---------------------------------------------------------------- 5
      // (DS2d: banked 60° — set on its attitude, the game paused: the views placed from it each frame —, the chase and the orbit
      // level on the world's horizon, the view fixed on its frame — its nose looking back — rolled with it)
      await app.step("5 · incliné : les vues de niveau");
      await app.js(`(() => { const st = __bh.camera.droneRun.flight.state, a = (60 * Math.PI) / 360;
        const [w, x, y, z] = [st.q[0], st.q[1], st.q[2], st.q[3]], bw = Math.cos(a), bx = Math.sin(a);
        st.q.set([w * bw - x * bx, w * bx + x * bw, y * bw + z * bx, z * bw - y * bx]); st.w.fill(0);
        // (paused, the flight step does not run: the craft posed again by hand — the views are set on the craft drawn)
        __bh.camera.dronePose(__bh.camera.nowTime()); __bh.touch(); return 1; })()`);
      /** the camera's roll off the world's horizon [°]: the local up as the camera sees it (camera.droneViewRoll) */
      const roll = () => app.js<number>(`(__bh.touch(), __bh.camera.droneViewRoll())`);
      for (const m of ["chase", "around", "rear"]) {
        await view(m);
        // (past the views' blend, 1.2 s)
        await frames(90);
        const deg = await roll();
        await app.shot(`${OUT}/bank-${m}.png`);
        if (m === "rear") check(deg > 50, `${m}: fixed on its frame, rolled with it (${deg.toFixed(1)}°)`);
        else check(deg < 0.5, `${m}: level on the horizon, the drone banked 60° in it (${deg.toFixed(2)}° of roll)`);
      }
      await app.stepDone("vues de niveau", problems.length === 0);
      check(app.cdp.errors.length === 0, `no page errors (${app.cdp.errors.slice(0, 3).join(" | ")})`);
    } finally {
      app.close();
    }
    if (problems.length) console.log(`\n  FAILED:\n  - ${problems.join("\n  - ")}`);
    expect(problems).toEqual([]);
  },
  600_000,
);
