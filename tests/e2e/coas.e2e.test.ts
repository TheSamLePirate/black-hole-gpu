import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { type Pixels, readPng } from "./lib/png";

// The Space Shuttle's optical alignment sight (docs/PLAN-NAVETTE-HELICOPTERES.md N26; src/shuttle/sight.ts, ship.wgsl coasSight) — class: contract.
// With Hubble over the bay: the eye brought behind it, overhead; its reticle read in the picture where the docking axis is — its cross, its ring
// five degrees out, nothing between them —, still there once the head has moved behind the glass (focused at infinity), gone once put out, by
// its panel's switch too; then on its other mount, along the nose. What it learns: passing, a degree read in the sight is a degree off the axis;
// failing, its glass, its light, its eye or its scale.
// Steps: 1 au poste arrière · 2 la tête bouge · 3 éteint au panneau · 4 à la vitre avant. Duration: ~1 min on the M1 Max.

const OUT = process.env.COAS_OUT ?? "remote-results/coas";
const DEG = Math.PI / 180;
/** the least green of a line lit */
const LIT = 25;

describe.skipIf(!E2E)("the Shuttle's optical sight", () => {
  let app: App;
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({
      hash: `scene=${encodeURIComponent("Earth: the Space Shuttle and Hubble")}`,
      lang: "fr",
      width: 1440,
      height: 810,
    });
    app.steps(["au poste arrière", "la tête bouge", "éteint au panneau", "à la vitre avant"]);
    await app.waitFor(`__bh.camera.piloting && !!__bh.renderer.ship.deckOf("shuttle")`, 60_000);
    await app.js(`(__bh.freeze(true), __bh.settings.hud = "off", 1)`);
  }, 200_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });
  const frames = (n: number) =>
    app.js(`(async () => { for (let i = 0; i < ${n}; i++) { __bh.step(1 / 60); await new Promise(requestAnimationFrame); } return 1; })()`);
  /** the picture; how green it is `u`, `v` degrees off a mount's axis, as the game projects that way (the brightest within three pixels) */
  const reticle = async (name: string, mount: "aft" | "fwd") => {
    await frames(20);
    await app.settled(20_000).catch(() => {});
    const file = `${OUT}/${name}.png`;
    await app.shot(file);
    const px: Pixels = readPng(readFileSync(file));
    const green = async (at: readonly (readonly [number, number])[]) => {
      const dirs = at.map(([u, v]) => {
        const [x, y] = [Math.tan(u * DEG), Math.tan(v * DEG)];
        return mount === "aft" ? [x, 1, y] : [-x, y, 1];
      });
      const ndc = await app.js<[number, number][]>(
        `(() => { const e = __bh.camera.cabinCam.eye; return ${JSON.stringify(dirs)}.map((d) => __bh.renderer.ship.cabinProject(d.map((x, k) => e[k] + 1000 * x))); })()`,
      );
      return ndc.map(([x, y]) => {
        const [i0, j0] = [Math.round((px.width * (1 + x)) / 2), Math.round((px.height * (1 - y)) / 2)];
        let best = -255;
        for (let j = j0 - 3; j <= j0 + 3; j++)
          for (let i = i0 - 3; i <= i0 + 3; i++) {
            const k = px.channels * (j * px.width + i);
            best = Math.max(best, px.data[k + 1]! - Math.max(px.data[k]!, px.data[k + 2]!));
          }
        return best;
      });
    };
    // (its cross, its ring; between them: 40 to 70 lit on a screen at 1×, under 5 between and put out)
    const on = await green([
      [0, 0],
      [2.5, 0],
      [0, -2.5],
      [5, 0],
      [-5, 0],
      [0, 5],
      [3.536, -3.536],
    ]);
    const between = await green([
      [2.5, 1.5],
      [-1.5, 2.5],
      [-2.5, -2.5],
      [1.5, -2.5],
    ]);
    console.log("    on", on.join(" "), "· between", between.join(" "));
    // (`most`: the edge of the ring that leaves the glass when the head moves left out)
    return { on: Math.min(...on), most: on.toSorted((a, b) => a - b)[1]!, between: Math.max(...between) };
  };

  test("behind it at the aft station: its cross on the docking axis, its ring five degrees round it", async () => {
    await app.step("au poste arrière");
    expect(await app.js<string>(`__bh.game.sight("aft").mount`)).toBe("aft");
    await frames(90);
    const R = await reticle("1-arriere", "aft");
    expect(R.on).toBeGreaterThan(LIT);
    expect(R.between).toBeLessThan(20);
  }, 60_000);
  test("the head moved two centimetres: the reticle stays on the axis", async () => {
    await app.step("la tête bouge");
    await app.js(`(__bh.camera.cabinCam.eye[0] += 0.015, __bh.camera.cabinCam.eye[2] -= 0.01, 1)`);
    const R = await reticle("2-tete", "aft");
    expect(R.most).toBeGreaterThan(LIT);
    expect(R.between).toBeLessThan(20);
  }, 60_000);
  test("put out by its panel's switch; lit again by it", async () => {
    await app.step("éteint au panneau");
    const P = `fdm/jsbsim/systems/electrical/hud/coas-pwr-aft-switch`;
    // (looked at from under the overhead panel, clicked as a hand would)
    const flip = async () => {
      const eye = [-0.06, 5.6, 10.72];
      await app.js(`(() => { const e = ${JSON.stringify(eye)}, p = __bh.a320DeckAt("coas-pwr-aft").p, d = p.map((x, k) => x - e[k]);
        __bh.camera.cabinCam.eye = e; __bh.camera.setLook(Math.atan2(-d[0], d[2]) * 180 / Math.PI, Math.atan2(d[1], Math.hypot(d[0], d[2])) * 180 / Math.PI); return 1; })()`);
      await frames(5);
      const at = (await app.js<{ ndc: [number, number] }>(`__bh.a320DeckAt("coas-pwr-aft")`)).ndc;

      const [w, h] = await app.js<[number, number]>(`[innerWidth, innerHeight]`);
      const [x, y] = [(w * (1 + at[0])) / 2, (h * (1 - at[1])) / 2];
      await app.mouse("move", x, y);
      await frames(2);
      await app.mouse("down", x, y);
      await app.mouse("up", x, y);
      // (out of the way: its tooltip hides the reticle)
      await app.mouse("move", 4, h - 4);
      await frames(3);
    };
    await flip();
    await app.shot(`${OUT}/3-panneau.png`);
    expect(await app.js<boolean>(`__bh.camera.arm.sight.on`)).toBe(false);
    await app.js(`(__bh.camera.cabinCam.eye = [-0.269, 5.528, 10.86], __bh.camera.setLook(180, 85), 1)`);
    expect((await reticle("3-eteint", "aft")).on).toBeLessThan(15);
    await flip();
    expect(await app.js<number>(`__bh.shuttleDeck.props[${JSON.stringify(P)}]`)).toBe(1);
  }, 60_000);
  test("by the commander's window: along the nose", async () => {
    await app.step("à la vitre avant");
    expect(await app.js<string>(`__bh.game.sight("fwd").mount`)).toBe("fwd");
    await frames(90);
    const R = await reticle("4-avant", "fwd");
    expect(R.on).toBeGreaterThan(LIT);
    expect(R.between).toBeLessThan(20);
    expect(app.cdp.errors).toEqual([]);
  }, 60_000);
});
