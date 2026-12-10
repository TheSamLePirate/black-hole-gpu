import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { readDronePackage } from "../../src/gis/drone-package";
import { trackPose } from "../../src/gis/track";
import { unzip } from "../../src/gis/zip";
import { App, E2E, stopServer } from "./lib/app";

// contract — A drone's flight played again in the GIS (docs/PLAN-DRONE-AAA.md D2, first part): the workshop's synthetic package
// (tests/fixtures/drone/concorde.kmz: Place de la Concorde, 125 s, a gap 75–80 s) imported, its track's ▶ in its layer's row clicked
// with the real mouse:
//   - the scene prepared, then played: the camera put on the drone (`drn:<feature>`) in the gimbal's view;
//   - the gimbal's view at three instants of the flight (the time dragged, paused): the camera's place within 2 cm of the gimbal under
//     the drone (the track's own pose, read here by the game's reader), its line of sight and its up within 0.05° of the gimbal's;
//     its field the drone's (69.8° across, the window's shape setting the vertical);
//   - inside the gap: the pose held, said by the row;
//   - free look: a real drag turns the head away from the gimbal (> 5°), the view chosen again gives it back (< 0.05°);
//   - playing at ×4: the flight's time moves ×4 the wall's (±35 %); once at its end, ended; looped, it goes on;
//   - ⌫ while playing: stopped, the camera left where it was (< 0.5 m in a second), no craft taken out.
// Steps: 1 boot · 2 ▶ · 3 the gimbal's view · 4 free look · 5 speed, end, loop · 6 ⌫.
// Shots in remote-results/drone-play/. Each failed check is collected (the test goes on) and said at the end.
// Duration: ~2–4 min on this Mac (Paris tiles from the e2e cache).
// Done when: the six steps' checks said.
afterAll(stopServer);

const OUT = "remote-results/drone-play";
const HASH = "scene=game:artemis";
const FIX = `${import.meta.dir}/../fixtures/drone/concorde.kmz`;
const OB = { lat: 48.865556, lon: 2.321236 };

type V3 = [number, number, number];
const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const angle = (a: readonly number[], b: readonly number[]) =>
  (Math.acos(Math.max(-1, Math.min(1, dot(a, b) / Math.sqrt(dot(a, a) * dot(b, b))))) * 180) / Math.PI;

test.skipIf(!E2E)(
  "a drone's flight played again (PLAN-DRONE-AAA D2): ▶ in its layer, the gimbal's view on the track, free look, speed, ⌫",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const problems: string[] = [];
    const check = (ok: boolean, what: string) => {
      console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`);
      if (!ok) problems.push(what);
      return ok;
    };
    const kmz = new Uint8Array(await Bun.file(FIX).arrayBuffer());
    const pkg = readDronePackage(await unzip(kmz));
    const T = pkg.tracks[0]!;
    const app = await App.boot({ width: 1440, height: 900, hash: HASH, tiles: true });
    app.steps(["1 · démarrage", "2 · ▶", "3 · la vue de la nacelle", "4 · regard libre", "5 · vitesse, fin, boucle", "6 · ⌫"]);
    type Row = {
      id: string;
      state: string;
      why: string | null;
      t: number;
      duration: number;
      missing: string | null;
      settings: { speed: number; loop: boolean; view: string; flightTime: boolean };
      pose: { lat: number; lon: number; h: number; agl: number | null; gs: number; gap: boolean } | null;
    };
    type Cam = { p0: V3; right: V3; up: V3; fwd: V3 } | null;
    const active = () => app.js<Row | null>("(__bh.touch(), __bh.gis.track.active())");
    const cam = () => app.js<Cam>("(__bh.touch(), __bh.gis.camera())");
    const frames = async (n: number) => {
      const f0 = await app.js<number>("__bh.renderer.completedFrames");
      await app.waitFor(`(__bh.touch(), __bh.renderer.completedFrames >= ${f0 + n})`, 20_000);
    };
    /** the gimbal's eye and axes at t, from the track (the game's reader, the game's offset under the drone) */
    const gimbal = (t: number) => {
      const P = trackPose(T, t);
      const eye = [0, 1, 2].map((k) => P.p[k]! - 0.08 * P.ax[1][k]! + 0.1 * P.ax[2][k]!) as V3;
      return { eye, nose: P.cam[2], up: P.cam[1], gap: P.gap };
    };
    try {
      // ---------------------------------------------------------------- 1
      await app.step("1 · démarrage");
      await app.js(`(() => { Object.assign(__bh.settings, { ship: false, earthPipeline: "raster", dof: false, motionBlur: 0 });
        __bh.game.setDate("2026-06-21T12:00:00Z"); __bh.touch(); return 1; })()`);
      check((await app.js<string | null>("__bh.gis.open()")) === null, "open() in the free camera without a craft");
      const src = await app.js<{ state: string; error: string | null }>(
        `__bh.gis.addFile("concorde.kmz", new Uint8Array(${JSON.stringify([...kmz])}))`,
      );
      check(src.state === "ready", `the package ready (${src.state}${src.error ? `: ${src.error}` : ""})`);
      const fov0 = await app.js<number>("__bh.settings.fov");
      await app.stepDone("prêt", problems.length === 0);

      // ---------------------------------------------------------------- 2
      await app.step("2 · ▶");
      const btn = await app.waitOptional(`!!document.querySelector('[data-testid="gis-track-play-btn"]')`, 10_000);
      if (btn === null) {
        // (what the panel shows instead: the bundle's API, the tracks' rows, the layer rows' buttons)
        const why = await app.js<unknown>(`(() => ({
          api: typeof __bh.gis.track,
          list: __bh.gis.track?.list?.(),
          tracks: __bh.gis.state().tracks,
          tab: document.querySelector('[data-testid="gis-panel"]')?.innerText?.slice(0, 400),
          tools: [...document.querySelectorAll('.gis-tools button')].map((b) => b.dataset.testid || b.textContent),
        }))()`);
        console.log(`  no ▶: ${JSON.stringify(why).slice(0, 2000)}`);
      }
      check(btn !== null, "the layer's ▶ shown");
      // (the real mouse on the layer's ▶)
      await app.click('[data-testid="gis-track-play-btn"]');
      const r2 = await active();
      check(r2?.state === "preparing" || r2?.state === "playing", `▶: preparing or playing (${r2?.state})`);
      const playing = await app.waitOptional("(__bh.touch(), __bh.gis.track.active()?.state === 'playing')", 60_000);
      const r2b = await active();
      check(playing !== null, `playing within 60 s (${r2b?.state}${r2b?.missing ? `, missing: ${r2b.missing}` : ""})`);
      const S = await app.js<{ target: string; view: string }>(
        "({ target: String(__bh.settings.target), view: __bh.settings.subjectView })",
      );
      check(S.target.startsWith("drn:") && S.view === "aboard", `the camera on the drone, aboard (${S.target}, ${S.view})`);
      const aspect = await app.js<number>("innerWidth / innerHeight");
      const halfW = Math.atan(Math.tan(((T.vfov ?? 42.9) * Math.PI) / 360) * (T.aspect ?? 16 / 9));
      const vWant = (2 * Math.atan(Math.tan(halfW) / aspect) * 180) / Math.PI;
      const fovIn = await app.waitOptional(`(__bh.touch(), Math.abs(__bh.settings.fov - ${vWant}) < 0.1)`, 10_000);
      const fovNow = await app.js<number>("__bh.settings.fov");
      check(fovIn !== null, `the drone's field: ${fovNow.toFixed(2)}° vertical (want ${vWant.toFixed(2)}°, 69.8° across)`);
      await app.stepDone("en lecture", problems.length === 0);

      // ---------------------------------------------------------------- 3
      await app.step("3 · la vue de la nacelle");
      await app.js("__bh.gis.track.pause()");
      for (const t of [12, 47, 100]) {
        await app.js(`__bh.gis.track.seek(${t})`);
        await frames(3);
        const C = await cam();
        const G = gimbal(t);
        const dp = C ? Math.hypot(C.p0[0] - G.eye[0], C.p0[1] - G.eye[1], C.p0[2] - G.eye[2]) : Number.POSITIVE_INFINITY;
        const af = C ? angle(C.fwd, G.nose) : 180,
          au = C ? angle(C.up, G.up) : 180;
        console.log(`  t ${t} s: place ${(dp * 100).toFixed(2)} cm, sight ${af.toFixed(4)}°, up ${au.toFixed(4)}°`);
        check(dp < 0.02, `t ${t} s: the camera at the gimbal (${(dp * 100).toFixed(2)} cm)`);
        check(af < 0.05 && au < 0.05, `t ${t} s: its line of sight and up the gimbal's (${af.toFixed(3)}°, ${au.toFixed(3)}°)`);
        await app.settled(30_000);
        await app.shot(`${OUT}/3-gimbal-${t}.png`);
      }
      const L3 = await app.js<{ veil: number; segs: number } | null>("(__bh.touch(), __bh.gis.state().lines)");
      check(L3?.veil === 0, `at the gimbal: its own track's curtain left out (${L3?.veil} curtain vertices, ${L3?.segs} segments)`);
      await app.js("__bh.gis.track.seek(77)");
      await frames(2);
      check((await active())?.pose?.gap === true, "inside the gap (77 s): the pose held, said");
      await app.stepDone("nacelle", problems.length === 0);

      // ---------------------------------------------------------------- 4
      await app.step("4 · regard libre");
      await app.js("__bh.gis.track.seek(30)");
      await frames(3);
      const G4 = gimbal(30);
      // (a real drag across the view: the head turned)
      await app.mouse("move", 720, 450);
      await app.mouse("down", 720, 450);
      for (let k = 1; k <= 10; k++) await app.mouse("move", 720 + 25 * k, 450 - 6 * k);
      await app.mouse("up", 970, 390);
      await frames(3);
      const C4 = await cam();
      const turned = C4 ? angle(C4.fwd, G4.nose) : 0;
      check(turned > 5, `the drag turned the head (${turned.toFixed(1)}° off the gimbal)`);
      await app.shot(`${OUT}/4-look.png`);
      await app.js("__bh.gis.track.set({ view: 'gimbal' })");
      await frames(3);
      const C4b = await cam();
      const back = C4b ? angle(C4b.fwd, G4.nose) : 180;
      check(back < 0.05, `the gimbal chosen again: its line of sight back (${back.toFixed(3)}°)`);
      await app.stepDone("regard libre", problems.length === 0);

      // ---------------------------------------------------------------- 5
      await app.step("5 · vitesse, fin, boucle");
      await app.js("(__bh.gis.track.seek(10), __bh.gis.track.set({ speed: 4 }), __bh.gis.track.play())");
      const t0 = (await active())!.t,
        w0 = performance.now();
      await Bun.sleep(3000);
      const t1 = (await active())!.t,
        w1 = performance.now();
      const rate = (t1 - t0) / ((w1 - w0) / 1000);
      console.log(`  ×4: ${(t1 - t0).toFixed(2)} s of flight in ${((w1 - w0) / 1000).toFixed(2)} s`);
      check(rate > 4 * 0.65 && rate < 4 * 1.35, `×4: the flight's time ×${rate.toFixed(2)} the wall's`);
      await app.js("(__bh.gis.track.set({ speed: 1 }), __bh.gis.track.seek(123.5))");
      const ended = await app.waitOptional("(__bh.touch(), __bh.gis.track.active()?.state === 'ended')", 8000);
      check(ended !== null && (await active())?.t === T.t[T.n - 1], "once at its end: ended, at its last second");
      await app.js("(__bh.gis.track.set({ loop: true }), __bh.gis.track.seek(124), __bh.gis.track.play())");
      await app.waitOptional("(__bh.touch(), (__bh.gis.track.active()?.t ?? 99) < 5)", 8000);
      const r5 = await active();
      check(r5?.state === "playing" && r5.t < 5, `looped: around again (${r5?.state}, ${r5?.t} s)`);
      await app.js("__bh.gis.track.set({ loop: false })");
      await app.stepDone("vitesse, fin, boucle", problems.length === 0);

      // ---------------------------------------------------------------- 6
      await app.step("6 · ⌫");
      const C6 = await cam();
      await app.press("Backspace");
      await frames(2);
      check((await active()) === null, "⌫: the playback stopped (none active)");
      const C6a = await cam();
      await Bun.sleep(1000);
      const C6b = await cam();
      const moved = C6a && C6b ? Math.hypot(...[0, 1, 2].map((k) => C6b.p0[k]! - C6a.p0[k]!)) : Number.POSITIVE_INFINITY;
      check(moved < 0.5, `the camera left where it was (${moved.toFixed(3)} m in a second)`);
      void C6;
      const after = await app.js<{ ship: boolean; target: string; fov: number }>(
        "({ ship: !!__bh.settings.ship, target: String(__bh.settings.target), fov: __bh.settings.fov })",
      );
      check(!after.ship && !after.target.startsWith("drn:"), `no craft taken out, the drone no longer the target (${after.target})`);
      await frames(3);
      const L6 = await app.js<{ veil: number } | null>("(__bh.touch(), __bh.gis.state().lines)");
      check((L6?.veil ?? 0) > 0, `stopped: the curtain drawn again (${L6?.veil} vertices) — the witness of the gimbal's rule`);
      const fovBack = await app.waitOptional(`(__bh.touch(), Math.abs(__bh.settings.fov - ${fov0}) < 0.1)`, 10_000);
      check(fovBack !== null, `the player's field given back (${fov0.toFixed(1)}°)`);
      await app.shot(`${OUT}/6-after.png`);
      await app.stepDone("⌫", problems.length === 0);
      void OB;
    } finally {
      await app.quit();
    }
    expect(problems).toEqual([]);
  },
  600_000,
);
