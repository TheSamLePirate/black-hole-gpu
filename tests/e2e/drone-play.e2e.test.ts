import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { readDronePackage } from "../../src/gis/drone-package";
import { trackPose } from "../../src/gis/track";
import { unzip } from "../../src/gis/zip";
import { App, E2E, stopServer } from "./lib/app";
import { readPng } from "./lib/png";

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
    app.steps([
      "1 · démarrage",
      "2 · ▶",
      "3 · la vue de la nacelle",
      "4 · regard libre",
      "5 · vitesse, fin, boucle",
      "6 · les vues autour du drone",
      "7 · ⌫",
      "8 · le réalisateur",
      "9 · avec un appareil (S12)",
    ]);
    /** the drone's place on the screen (CSS px) and its span there [px] — the GIS camera's own projection */
    const droneOnScreen = () =>
      app.js<{ x: number; y: number; fx: number; fy: number; px: number; dist: number } | null>(`(() => {
      __bh.touch();
      const F = __bh.gis.camera(), r = __bh.gis.track.active(), q = r && r.pose;
      if (!F || !q) return null;
      const A = 6378137, f = 1 / 298.257223563, e2 = f * (2 - f), D = Math.PI / 180;
      const la = q.lat * D, lo = q.lon * D, s = Math.sin(la), c = Math.cos(la), N = A / Math.sqrt(1 - e2 * s * s);
      const P = [(N + q.h) * c * Math.cos(lo), (N + q.h) * c * Math.sin(lo), (N * (1 - e2) + q.h) * s];
      const d = [P[0] - F.p0[0], P[1] - F.p0[1], P[2] - F.p0[2]];
      const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      const x = dot(d, F.right), y = dot(d, F.up), z = dot(d, F.fwd);
      if (z <= 0) return null;
      const cv = [...document.querySelectorAll("canvas")].sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0];
      const R = cv.getBoundingClientRect(), tan = Math.tan((__bh.settings.fov * D) / 2), aspect = cv.width / cv.height;
      const fx = 0.5 + x / z / (tan * aspect) / 2, fy = 0.5 - y / z / tan / 2;
      return { x: R.left + fx * R.width, y: R.top + fy * R.height, fx, fy, px: (0.42 / z / tan / 2) * R.height, dist: Math.hypot(...d) };
    })()`);
    /** pixels changed (sum of channels > 60) between two shots in a box of half-size h [CSS px] about (x, y): their share */
    const changedIn = async (a: string, b: string, x0: number, y0: number, h: number) => {
      const A = readPng(new Uint8Array(await Bun.file(a).arrayBuffer())),
        B = readPng(new Uint8Array(await Bun.file(b).arrayBuffer()));
      const s = A.width / (await app.js<number>("innerWidth"));
      let n = 0,
        k = 0;
      for (let y = Math.round((y0 - h) * s); y <= Math.round((y0 + h) * s); y++)
        for (let x = Math.round((x0 - h) * s); x <= Math.round((x0 + h) * s); x++) {
          if (x < 0 || y < 0 || x >= A.width || y >= A.height) continue;
          const i = (y * A.width + x) * A.channels;
          n++;
          const d =
            Math.abs(A.data[i]! - B.data[i]!) + Math.abs(A.data[i + 1]! - B.data[i + 1]!) + Math.abs(A.data[i + 2]! - B.data[i + 2]!);
          if (d > 60) k++;
        }
      return n ? k / n : 0;
    };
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
      // ---------------------------------------------------------------- 6
      await app.step("6 · les vues autour du drone");
      // (paused over the orbit: the drone over the pale square, a dark craft against it)
      await app.js("(__bh.gis.track.seek(40), __bh.gis.track.pause())");
      for (const v of ["chase", "around", "tower"] as const) {
        await app.js(`__bh.gis.track.set({ view: '${v}' })`);
        await frames(30);
        await app.settled(30_000);
        const p = await droneOnScreen();
        const file = `${OUT}/6-${v}.png`;
        await app.shot(file);
        const inView = !!p && p.fx > 0.08 && p.fx < 0.92 && p.fy > 0.08 && p.fy < 0.92;
        check(inView, `${v}: the drone in the view (${p ? `${p.fx.toFixed(2)}, ${p.fy.toFixed(2)}` : "behind"})`);
        if (!p) continue;
        console.log(`  ${v}: the drone ${p.dist.toFixed(1)} m away, ${p.px.toFixed(0)} px across`);
        check(p.px >= 25, `${v}: framed, ${p.px.toFixed(0)} px across (≥ 25)`);
        // (A/B: the same paused instant, the drone's model left out — the lever `ship.debugSkip` "drone-model"; the camera follows the
        // subject's pose, not the mesh: it stays —; the pixels changed in its box, and in the same box beside it — the witness: none)
        await app.js(`(__bh.renderer.ship.debugSkip.add("drone-model"), true)`);
        await frames(30);
        await app.settled(30_000);
        const fileB = `${OUT}/6-${v}-without.png`;
        await app.shot(fileB);
        await app.js(`(__bh.renderer.ship.debugSkip.delete("drone-model"), true)`);
        const h = Math.max(4, 0.3 * p.px);
        const inside = await changedIn(file, fileB, p.x, p.y, h);
        const beside = await changedIn(file, fileB, p.x + 4 * h, p.y, h);
        console.log(
          `  ${v}: pixels changed without the model ${(100 * inside).toFixed(1)} % in its box, ${(100 * beside).toFixed(1)} % beside`,
        );
        check(
          inside > 0.05 && inside > 5 * beside,
          `${v}: the drone drawn there (A/B ${(100 * inside).toFixed(1)} % changed in its box, ${(100 * beside).toFixed(1)} % beside)`,
        );
      }
      // (the measure's witness is in each shot: the ring about the drone's box, the same pixels' test where no craft is)
      await app.js("(__bh.gis.track.set({ view: 'gimbal' }), __bh.gis.track.play())");
      await app.stepDone("vues", problems.length === 0);

      // ---------------------------------------------------------------- 7
      await app.step("7 · ⌫");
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

      // ---------------------------------------------------------------- 8
      await app.step("8 · le réalisateur");
      // (the director cuts between the drone's views by what it does: 3.2–5 s of the flight each, never the same twice)
      await app.js("(__bh.gis.track.set({ view: 'director', speed: 2, loop: true }), __bh.gis.track.seek(0), __bh.gis.track.play())");
      await app.waitOptional("(__bh.touch(), __bh.gis.track.active()?.state === 'playing')", 60_000);
      const shots: string[] = [];
      // (the director's shot and the camera's view read together, in one call: read apart, a cut fell between them — run of
      // 10 Dec 2026, « around » read, then « chase » —; every sample's pair must agree)
      const VIEW_OF: Record<string, string> = { gimbal: "aboard", chase: "chase", around: "around", tower: "tower" };
      const off: string[] = [];
      let samples = 0;
      const t8 = performance.now();
      while (performance.now() - t8 < 14_000) {
        const pair = await app.js<{ shot: string | null; sv: string } | null>(
          "(r => r && { shot: r.shot, sv: __bh.settings.subjectView })(__bh.gis.track.active())",
        );
        const s = pair?.shot ?? null;
        if (pair && s) {
          samples++;
          if (pair.sv !== VIEW_OF[s]) off.push(`${s}/${pair.sv}`);
        }
        if (s && s !== shots.at(-1)) {
          shots.push(s);
          await app.shot(`${OUT}/8-director-${shots.length}-${s}.png`);
        }
        await Bun.sleep(250);
      }
      const sv = await app.js<string>("__bh.settings.subjectView");
      const end8 = await app.js<{ state: string; why: string | null } | null>(
        "(r => r && { state: r.state, why: r.why })(__bh.gis.track.list()[0])",
      );
      console.log(`  director: ${shots.join(" → ")} (the camera's view now: ${sv}; the playback ${JSON.stringify(end8)})`);
      check(shots.length >= 3, `the director cut at least twice in 28 s of the flight (${shots.length} shots)`);
      check(
        shots.every((s, i) => i === 0 || s !== shots[i - 1]) && shots.every((s) => ["gimbal", "chase", "around", "tower"].includes(s)),
        "each cut to another of the drone's views",
      );
      check(
        samples >= Math.max(3, shots.length) && off.length === 0,
        `the camera in the director's shot at every sample (${samples} samples${off.length ? `, off: ${off.join(", ")}` : ""})`,
      );
      check(end8?.state === "playing" && !end8.why, `the playback still on, stopped by nothing (${JSON.stringify(end8)})`);
      await app.js("(__bh.gis.track.stop(), __bh.gis.track.set({ view: 'gimbal', speed: 1, loop: false }))");
      await app.stepDone("réalisateur", problems.length === 0);

      // ---------------------------------------------------------------- 9
      await app.step("9 · avec un appareil (S12)");
      // (E2E-VOLS: the craft changed first, placed after, the holds set after the placing and checked)
      check((await app.js<boolean>("__bh.gis.flight(true).on")) === true, "« GIS data » in flight on");
      await app.js(`(() => { __bh.freeze(true); Object.assign(__bh.settings, { ship: true, vessel: "f35", flightMode: "plane", wind: 0 });
        for (let i = 0; i < 5; i++) __bh.step(1 / 30); return 1; })()`);
      await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
      const placed = await app.js<{ alt: number | null; spd: number | null }>(`(() => {
        __bh.game.flyAt(${OB.lat - 0.02}, ${OB.lon}, 600, 0, 150);
        for (let i = 0; i < 10; i++) __bh.step(1 / 30);
        const c = __bh.camera;
        c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt), spd: 150 });
        for (let i = 0; i < 5; i++) __bh.step(1 / 30);
        return { alt: c.jetModes.alt, spd: c.jetModes.spd }; })()`);
      check(
        placed.alt !== null && placed.spd !== null,
        `the F-35 flying 2.2 km south, its altitude and speed held (${JSON.stringify(placed)})`,
      );
      await app.js("(__bh.refresh(), __bh.camera.viewReset(), __bh.freeze(false), 1)");
      const r9 = await app.js<{ state: string } | string>(
        "(__bh.gis.track.set({ loop: true }), __bh.gis.track.seek(20), __bh.gis.track.play())",
      );
      check(typeof r9 !== "string", `▶ while flying (${typeof r9 === "string" ? r9 : r9.state})`);
      await app.waitOptional("(__bh.touch(), __bh.gis.track.active()?.state === 'playing')", 60_000);
      const a9 = await active();
      const w9 = performance.now();
      await Bun.sleep(3000);
      const b9 = await active();
      const dt9 = (performance.now() - w9) / 1000;
      const moved9 = a9?.pose && b9?.pose ? Math.hypot((b9.pose.lat - a9.pose.lat) * 111_000, (b9.pose.lon - a9.pose.lon) * 73_000) : 0;
      console.log(`  S12: the drone ${moved9.toFixed(1)} m along its track in ${dt9.toFixed(1)} s (t ${a9?.t} → ${b9?.t})`);
      check(b9?.state === "playing" && (b9?.t ?? 0) - (a9?.t ?? 0) > 0.5 * dt9, "the drone flies on its track while the craft flies");
      check(moved9 > 3, `the drone's place moving (${moved9.toFixed(1)} m)`);
      const c9 = await app.js<{ ship: boolean; active: string; target: string; failure: unknown; lines: boolean }>(`(() => ({
        ship: !!__bh.settings.ship, active: __bh.fleet.active, target: String(__bh.settings.target),
        failure: __bh.camera.airFlight?.failure ?? null, lines: !!__bh.gis.state().lines?.shown }))()`);
      check(
        c9.ship && c9.active === "f35" && !c9.target.startsWith("drn:") && !c9.failure,
        `the craft flown as before: the camera with it, no failure (${JSON.stringify(c9)})`,
      );
      await app.shot(`${OUT}/9-f35.png`);
      await app.js("(__bh.gis.track.stop(), __bh.freeze(true), 1)");
      await app.stepDone("avec un appareil", problems.length === 0);
    } finally {
      await app.quit();
    }
    expect(problems).toEqual([]);
  },
  600_000,
);
