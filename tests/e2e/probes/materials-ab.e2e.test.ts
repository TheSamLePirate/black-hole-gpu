import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { App, E2E, stopServer } from "../lib/app";
import { passesJs } from "../lib/bridge-views";
import { flicker, type Img, luma } from "../lib/image-quality";
import { writePng } from "../lib/png";

// (a measure) The materials' views, one build's captures to set beside another's (27 Dec 2026 — the runway's glass beads, the reflections'
// anti-aliasing, the occlusion's coloured bounces, the bare metals): `runway`, the A320 then the F-35 on Edwards's runway by night, their
// landing lights on, from the cockpit; `street`, Paris from 120 m at noon; `hulls`, the F-35 and the H145 against the clear sky at
// 6 km, the Sun low, from three sides, near and far; `space`, the JWST from its shield's side and its mirror's, SOHO, the ISS. The hulls
// are drawn eight times more, the field narrowed by a hair each time (a fraction of a pixel): how much the image flickers —
// image-quality.ts flicker, its mean, its 99th percentile, and the pixels moved by over 2/255 (`moved`, by how much: `by`), in the middle. (Against the sky alone: with the
// desert behind, its grain was the whole figure; so was the Camera profile's film grain. The witness is the same build measured twice; the space
// views drift between two frames, the same build ±40 %: their captures alone.) The runway's views give the GPU's cost of the beams and the
// craft's passes [ms], with the paint's return and without it, in the order 1 0 0 1.
// MT_ONLY=paint or MT_ONLY=rooms: opt-in A320 paint at Edwards, or Paris facades at night. Same camera for both builds.
// MT_ONLY=runway,street: some of them. MT_OUT (remote-results/materials-ab): <view>.png, figures.json. Both builds:
//   AB_CMD='for s in A B; do u=AB_${s}_URL; E2E_URL=${(P)u} MT_OUT=$AB_OUT/$s bun run e2e materials-ab; done' bun scripts/ab-commit.ts <rev>
// Duration: ~1 min a view on an M1.
// Done when: each view is drawn, no page error.
const OUT = process.env.MT_OUT ?? "remote-results/materials-ab";
const ONLY = process.env.MT_ONLY?.split(",");
const VIEWS = ["runway", "street", "hulls", "space", "paint", "rooms"].filter((v) =>
  ONLY ? ONLY.includes(v) : v !== "paint" && v !== "rooms",
);

describe.skipIf(!E2E)("the materials, one build's views", () => {
  let app: App | undefined;
  const figures: Record<string, unknown> = {};
  afterAll(() => {
    writeFileSync(`${OUT}/figures-${VIEWS.join("-")}.json`, `${JSON.stringify(figures, null, 1)}\n`);
    app?.close();
    stopServer();
  });
  /** the frame as shown, its bytes and as measured */
  const grab = async (a: App) => {
    const o = await a.js<{ w: number; h: number; d: string }>(`(async () => { const r = __bh.renderer, c0 = r.completedFrames;
      for (let i = 0; i < 60 && r.completedFrames < c0 + 2; i++) { __bh.touch(); await new Promise(requestAnimationFrame); }
      const x = await r.exportRGBA(__bh.settings, true);
      const d = await new Promise((q) => { const f = new FileReader(); f.onload = () => q(f.result); f.readAsDataURL(new Blob([x.data])); });
      return { w: x.width, h: x.height, d: d.slice(d.indexOf(",") + 1) }; })()`);
    const s = Buffer.from(o.d, "base64"),
      n = o.w * o.h,
      px = new Uint8Array(3 * n);
    for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) px[3 * i + c] = s[4 * i + c]!;
    return { w: o.w, h: o.h, px };
  };
  const shot = async (a: App, name: string) => {
    await a.settled(90_000);
    await a.js(`(async () => { for (let i = 0; i < 90; i++) { __bh.touch(); await new Promise(requestAnimationFrame); } return 1; })()`);
    const g = await grab(a);
    writeFileSync(`${OUT}/${name}.png`, writePng(g.w, g.h, g.px));
    return g;
  };
  /** its flicker, the field narrowed by 1/1500 a step: over the image's middle (the craft's) */
  const flick = async (a: App, name: string) => {
    const fov = await a.js<number>("__bh.settings.fov");
    const frames: Img[] = [];
    for (let k = 0; k < 8; k++) {
      await a.js(`(__bh.settings.fov = ${fov * (1 - k / 1500)}, 1)`);
      const { w, h, px } = await grab(a);
      const [x0, y0, W, H] = [w >> 2, h >> 2, w >> 1, h >> 1];
      const rgb = new Float32Array(3 * W * H);
      for (let y = 0; y < H; y++) for (let x = 0; x < 3 * W; x++) rgb[3 * W * y + x] = px[3 * ((y + y0) * w + x0) + x]! / 255;
      frames.push({ w: W, h: H, rgb });
    }
    await a.js(`(__bh.settings.fov = ${fov}, 1)`);
    const f = flicker(frames);
    // (the craft fills a few per cent of the middle: the changes over 2/255 and their mean, its own)
    let n = 0,
      s = 0;
    const Y = frames.map(luma);
    for (let k = 1; k < Y.length; k++)
      for (let i = 0; i < Y[k]!.length; i++) {
        const d = Math.abs(Y[k]![i]! - Y[k - 1]![i]!) * 255;
        if (d > 2) n++, (s += d);
      }
    figures[name] = {
      mean: +(f.mean * 255).toFixed(4),
      p99: +(f.p99 * 255).toFixed(3),
      moved: Math.round(n / (Y.length - 1)),
      by: +(s / Math.max(1, n)).toFixed(2),
    };
    console.log(`  ${name}: ${JSON.stringify(figures[name])}`);
  };
  const boot = async (hash: string) => {
    mkdirSync(OUT, { recursive: true });
    app?.close();
    return (app = await App.boot({ hash, width: 1440, height: 810, tiles: true }));
  };
  const craft = async (a: App, id: string) => {
    // (frozen, the game never takes the change)
    await a.js(`(__bh.freeze(false), __bh.settings.vessel = "${id}", 1)`);
    await a.waitFor(`__bh.fleet.active === "${id}"`, 60_000);
  };

  test.each(VIEWS)(
    "%s",
    async (v) => {
      const street = v === "street" || v === "rooms";
      const a = await boot(street ? `scene=${encodeURIComponent("Earth: the Blue Marble")}` : "scene=game:artemis");
      a.steps([v]);
      await a.step(v);
      if (!street) {
        await a.waitFor("__bh.camera.piloting", 60_000);
        await a.js(`(Object.assign(__bh.settings, { traffic: false, wind: 0, damage: false, hints: false, dynamicResolution: false, weather: "clear", earthClouds: 0,
          landingLights: true }), document.body.classList.add("hide-ui"), 1)`);
      }
      if (v === "runway") {
        for (const id of ["a320", "f35"]) {
          await craft(a, id);
          await a.js(`(__bh.freeze(false), __bh.game.setDate("2026-06-22T08:30:00Z"), __bh.game.lineUp("Edwards", 90), __bh.settings.landingLights = true,
            __bh.settings.shipMount = "cockpit", __bh.refresh(), 1)`);
          await a.dataSettled("Edwards", { maxMs: 40_000 }).catch((e) => console.log(`  ⚠ ${String(e).slice(0, 120)}`));
          await a.waitFor("__bh.renderer.craftBeams?.ready", 30_000);
          await Bun.sleep(3000);
          await a.js(`(__bh.camera.setLook(0, -4), __bh.freeze(true), 1)`);
          figures[id] = await a.js(
            `({ night: __bh.renderer.craftNight, beams: __bh.renderer.ship.beams.length, runway: __bh.renderer.beamRunway?.() ?? null })`,
          );
          console.log(`  ${id}: ${JSON.stringify(figures[id])}`);
          await shot(a, `runway-${id}`);
          const cost: string[] = [];
          for (const on of [1, 0, 0, 1]) {
            // (without: the prototype's method hidden by one that finds no runway)
            await a.js(`(() => { const r = __bh.renderer; if (${on}) delete r.beamRunway; else r.beamRunway = () => null; return 1; })()`);
            const p = await a.js<{ sum: number; passes: Record<string, number> }>(passesJs(40));
            cost.push(`${on}: beams ${p.passes["ship: beams on the world"] ?? 0}, ship ${p.passes.ship ?? 0}, sum ${p.sum}`);
            figures[`${id}-passes`] ??= p.passes;
          }
          await a.js("(delete __bh.renderer.beamRunway, 1)");
          figures[`${id}-cost`] = cost;
          console.log(`  ${id} [ms]: ${cost.join(" | ")}`);
        }
      } else if (street) {
        await a.js(`(() => { __bh.game.setDate("2026-06-21T${v === "rooms" ? "23" : "11"}:00:00Z"); __bh.presets["MT"] = { ...__bh.presets["Earth: the Blue Marble"], animate: false, ship: false,
          time: __bh.sim.time, earthClouds: 0, weather: "clear", dynamicResolution: false, realtimeSubsampling: 1, targetSpp: 0, traffic: false, earthPipeline: "raster",
          earthSurface: "satellite", pose: { body: "earth", at: [48.8656, 2.3352], altKm: 0.16, look: "earth", off: [320, 55] } }; __bh.preset("MT"); return 1; })()`);
        await a.dataSettled("Paris", { maxMs: 90_000 }).catch((e) => console.log(`  ⚠ ${String(e).slice(0, 120)}`));
        await a.waitFor(`__bh.renderer.earthScenery?.stats?.().status === "ready" && !__bh.renderer.earthScenery.stats().pending`, 90_000);
        await shot(a, v);
        // (the walls' feet, in the shade, from the street itself)
        await a.js(
          `(__bh.presets["MT"].pose = { body: "earth", at: [48.8656, 2.3352], altKm: 0.05, look: "earth", off: [320, 84] }, __bh.preset("MT"), 1)`,
        );
        await a.dataSettled("the street", { maxMs: 60_000 }).catch((e) => console.log(`  ⚠ ${String(e).slice(0, 120)}`));
        await shot(a, `${v}-low`);
      } else if (v === "paint") {
        await craft(a, "a320");
        await a.js(`(() => { __bh.game.setDate("2026-06-21T15:00:00Z"); __bh.game.lineUp("Edwards",90);
          Object.assign(__bh.settings,{shipMount:"around",lookProfile:"neutral",motionBlur:0,dof:false});
          __bh.refresh(); return 1; })()`);
        await a.dataSettled("Edwards", { maxMs: 90000 });
        for (const [yaw, pitch, dist] of [
          [140, 2, 28],
          [170, -6, 25],
          [50, -8, 32],
        ] as const) {
          await a.js(`(__bh.freeze(false),Object.assign(__bh.camera.outside,{yaw:${yaw},pitch:${pitch},dist:${dist}}),1)`);
          await a.settled(90000);
          await a.js("(__bh.freeze(true),1)");
          await shot(a, `paint-${yaw}`);
          figures[`paint-${yaw}`] = await a.js(passesJs(40));
        }
      } else if (v === "hulls") {
        // (the A320's deck by day: the hollows baked in its cabin; then its wheels down, from under)
        await craft(a, "a320");
        await a.js(`(__bh.freeze(false), __bh.game.setDate("2026-06-21T17:00:00Z"), __bh.game.lineUp("Edwards", 90), __bh.settings.shipMount = "cockpit",
          __bh.settings.lookProfile = "neutral", __bh.refresh(), 1)`);
        await a.dataSettled("Edwards", { maxMs: 40_000 }).catch((e) => console.log(`  ⚠ ${String(e).slice(0, 120)}`));
        await a.js("(__bh.camera.setLook(20, -25), 1)");
        await Bun.sleep(1500);
        await a.js("(__bh.freeze(true), 1)");
        await shot(a, "deck-a320");
        await a.js(
          `(__bh.freeze(false), __bh.settings.shipMount = "around", __bh.refresh(), Object.assign(__bh.camera.outside, { yaw: 140, pitch: 2, dist: 28 }), 1)`,
        );
        await Bun.sleep(1500);
        await a.js("(__bh.freeze(true), 1)");
        await shot(a, "gear-a320");
        for (const id of ["f35", "h145"]) {
          if (id === "h145") expect(await a.js<string | null>("__bh.heli.fly()")).toBeNull();
          else await craft(a, id);
          await a.js(`(__bh.freeze(false), __bh.game.setDate("2026-06-21T13:45:00Z"), 1)`);
          if (id === "h145") await a.js(`(__bh.heli.air({ lat: 34.9, lon: -117.88, h: 5500, hdg: 50, speed: 0 }), 1)`);
          else await a.js(`(__bh.game.flyAt(34.9, -117.88, 6000, 50, 200), 1)`);
          await a.waitFor(`__bh.renderer.ship.meshes.${id}`, 60_000);
          // (the neutral profile: the Camera one's film grain, new each frame, was the whole figure)
          await a.js(`(__bh.settings.shipMount = "around", __bh.settings.lookProfile = "neutral", __bh.refresh(), 1)`);
          await Bun.sleep(1500);
          for (const [yaw, dist] of [
            [20, 35],
            [130, 35],
            [250, 35],
            [20, 120],
            [130, 120],
          ] as const) {
            // (turned while the game runs, frozen after: frozen, the ground and the sky keep the view before)
            await a.js(`(__bh.freeze(false), Object.assign(__bh.camera.outside, { yaw: ${yaw}, pitch: -28, dist: ${dist} }), 1)`);
            await Bun.sleep(700);
            await a.js(`(__bh.freeze(true), 1)`);
            await shot(a, `hull-${id}-${yaw}-${dist}`);
            await flick(a, `hull-${id}-${yaw}-${dist}`);
          }
        }
      } else {
        await a.js(`(async () => { const f = () => new Promise(requestAnimationFrame); __bh.game.setDate("2026-06-21T12:00:00Z"); await f(); await f();
          __bh.camera.selectTarget("jwst"); __bh.goTo("jwst"); __bh.touch(); return 1; })()`);
        await a.waitFor("__bh.renderer.jwst.ready && !__bh.voyage() && __bh.renderer.jwst.rect[2] > 60", 60_000);
        await shot(a, "jwst");
        const halfTurn = async () => {
          await a.mouse("down", 200, 400);
          for (let i = 1; i <= 30; i++) await a.mouse("move", 200 + 30 * i, 400);
          await a.mouse("up", 1100, 400);
        };
        // (its other side, the mirror's: the view dragged half a turn)
        await halfTurn();
        await shot(a, "jwst-mirror");
        await a.js(`(__bh.goTo("iss"), __bh.touch(), 1)`);
        await Bun.sleep(3000);
        await a.waitFor("!__bh.voyage()", 60_000);
        await shot(a, "iss");
        await halfTurn();
        await shot(a, "iss-sun");
        await a.js(`(__bh.game.preset("SOHO: thirty years before the Sun"), 1)`);
        await a.waitFor("__bh.soho.loaded() && __bh.renderer.soho.ready && __bh.renderer.soho.rect[2] > 60", 60_000);
        await a.click('[data-testid="soho-chapter-probe"]');
        await a.click('[data-testid="soho-play"]');
        await shot(a, "soho");
      }
      expect(a.cdp.errors).toEqual([]);
    },
    400_000,
  );
});
