import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { readPng } from "./lib/png";

// A launch's flames, smoke, water and light in the game (PLAN-NAVETTE N6c, N6d; src/launch/fx.ts, src/shaders/launch-fx.wgsl), by day then
// by night: the water and the sparks, the engines, the lift-off from the water tower, the cloud, the climb, the column from the sea, the
// trail in thin air. What it asserts: the passes compiled, puffs and trail born and drawn, the stack leaning before the lift-off and upright
// at it, the cloud over the sky and gone from it once the effects are left out (the same instant, its witness), by night lit by the flames
// and not burnt, no page error. Shots in LAUNCH_FX_OUT (remote-results/launch-fx).
// LAUNCH_FX_SCALE: the render scale held (0.5, 0.75 …), the shown image upsampled. Duration: ~1 min on the M1 Max (boot, the pad's tiles, twice the count from T−31 s).

const OUT = process.env.LAUNCH_FX_OUT ?? "remote-results/launch-fx";
interface Shot {
  name: string;
  t: number;
  /** the eye and what it looks at in the pad's frame; or the view about the craft */
  from?: number[];
  at?: number[];
  around?: { yaw: number; pitch: number; dist: number };
}
const DAY: Shot[] = [
  { name: "1-eau-etincelles", t: -8.5, from: [70, -75, 30], at: [0, -3, 28] },
  { name: "2-moteurs", t: -3.2, from: [70, -75, 30], at: [0, -3, 28] },
  { name: "3-allumage", t: 0.6, from: [230, 120, 40], at: [0, 0, 45] },
  { name: "4-chateau-eau", t: 5, from: [330, 210, 30], at: [0, 0, 110] },
  { name: "5-roulis", t: 14, around: { yaw: 40, pitch: 6, dist: 230 } },
  { name: "6-colonne", t: 45, from: [3200, 3600, 3], at: [0, 0, 2600] },
  { name: "7-air-mince", t: 70, around: { yaw: 60, pitch: 10, dist: 260 } },
  // (the boosters let go: their little motors' smoke, the end of the trail — no flat face, 29 Dec 2026)
  { name: "8-separation", t: 125.2, around: { yaw: 110, pitch: 6, dist: 150 } },
  { name: "9-apres", t: 126.4, around: { yaw: 110, pitch: 6, dist: 220 } },
];
const NIGHT: Shot[] = [
  { name: "nuit-1-moteurs", t: -3.2, from: [70, -75, 30], at: [0, -3, 28] },
  { name: "nuit-2-allumage", t: 0.6, from: [230, 120, 40], at: [0, 0, 45] },
  { name: "nuit-3-chateau-eau", t: 5, from: [330, 210, 30], at: [0, 0, 110] },
  { name: "nuit-4-lagune", t: 10, from: [900, 700, 30], at: [0, 0, 250] },
  { name: "nuit-5-colonne", t: 24, from: [3200, 3600, 3], at: [0, 0, 1300] },
];

describe.skipIf(!E2E)("a launch's flames and smoke", () => {
  let app: App;
  const start = (date: string | null) =>
    app.js(`(() => { __bh.freeze(true); ${date ? `__bh.game.setDate("${date}"); __bh.camera.padPlace("lc39a"); __bh.step(1 / 30);` : ""}
      __bh.game.pad("start", { from: 31 }); return 1; })()`);
  /** the count or the climb stepped to a time, a frame drawn now and then, then each step's in the view asked */
  const shot = async (s: Shot) => {
    const view = s.from
      ? `__bh.settings.shipMount = "free"; c.pads.eye = ${JSON.stringify({ from: s.from, at: s.at })};`
      : `__bh.settings.shipMount = "around"; Object.assign(c.outside, ${JSON.stringify(s.around)});`;
    await app.js(`(async () => { const c = __bh.camera, T = () => c.ascent ? c.ascent.t : (c.pads.count?.t ?? 0);
      const frame = () => new Promise((r) => requestAnimationFrame(r)); let i = 0;
      while (T() < ${s.t} - 1.6) { __bh.step(1 / 30); if (i++ % 45 === 44) await frame(); }
      ${view} __bh.refresh();
      while (T() < ${s.t}) { ${view} __bh.step(1 / 30); await frame(); } return 1; })()`);
    await app.waitFor(`__bh.renderer.launchFxRenderer?.ready`, 20_000);
    await app.settled(4000).catch(() => {});
    await app.shot(`${OUT}/${s.name}.png`);
    const n = await app.js<{ puffs: number; items: number; trail: number; lean: number }>(
      `(() => { const s = __bh.renderer.launchFxRenderer.stats; return { puffs: s.puffs, items: s.items, trail: __bh.camera.pads.fx.fx.trail.length, lean: __bh.camera.pads.lean }; })()`,
    );
    console.log(`    ${s.name}: ${JSON.stringify(n)}`);
    return n;
  };
  /** the image's mean luminance (0 … 255) in a box, as fractions of it */
  const mean = async (file: string, x: number, y: number, w: number, h: number) => {
    const P = readPng(new Uint8Array(await Bun.file(`${OUT}/${file}.png`).arrayBuffer()));
    let s = 0,
      n = 0;
    for (let j = Math.floor(P.height * y); j < P.height * (y + h); j += 3)
      for (let i = Math.floor(P.width * x); i < P.width * (x + w); i += 3) {
        const [r, g, b] = P.data.subarray((j * P.width + i) * P.channels);
        s += 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
        n++;
      }
    return s / n;
  };

  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({
      hash: `scene=${encodeURIComponent("Kennedy: the Space Shuttle on launch pad 39A")}`,
      lang: "fr",
      width: 1440,
      height: 810,
      tiles: true,
    });
    app.steps(["sur le pas", "de jour", "de nuit"]);
    await app.step("sur le pas");
    await app.waitFor(
      `__bh.camera.pads.on && ["lc39-base", "shuttle-tank", "shuttle-srb"].every((k) => __bh.renderer.ship.meshes[k]) && !!__bh.renderer.ship.families.get("pad")?.pipe`,
      90_000,
    );
    await app.js(`(() => { __bh.settings.subtitles = false; return 1; })()`);
    await app.settled(60_000).catch(() => {});
    if (process.env.LAUNCH_FX_SCALE) await app.js(`(__bh.forceScale(${Number(process.env.LAUNCH_FX_SCALE)}), 1)`);
  }, 200_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("by day: the water, the engines, the cloud, the column", async () => {
    await app.step("de jour");
    await start(null);
    const got: Record<string, Awaited<ReturnType<typeof shot>>> = {};
    for (const s of DAY) {
      got[s.name] = await shot(s);
      if (s.name !== "4-chateau-eau") continue;
      // (its witness: the same instant without the effects — the cloud's place is the sky's blue again)
      const on = await mean(s.name, 0.8, 0.45, 0.12, 0.12);
      await app.js(`(async () => { __bh.renderer.launchFxOff = true; __bh.touch();
        for (let i = 0; i < 20; i++) await new Promise((r) => requestAnimationFrame(r)); return 1; })()`);
      await app.shot(`${OUT}/${s.name}-sans.png`);
      const off = await mean(`${s.name}-sans`, 0.8, 0.45, 0.12, 0.12);
      await app.js(`(() => { __bh.renderer.launchFxOff = false; return 1; })()`);
      console.log(`    le nuage ${on.toFixed(0)}, le ciel ${off.toFixed(0)}`);
      expect(on).toBeGreaterThan(off + 30);
    }
    expect(got["1-eau-etincelles"]).toMatchObject({ trail: 0, lean: 0 });
    expect(got["2-moteurs"]!.lean).toBeGreaterThan(0.008);
    expect(got["3-allumage"]!.lean).toBe(0);
    expect(got["4-chateau-eau"]!.puffs).toBeGreaterThan(300);
    expect(got["6-colonne"]!.trail).toBeGreaterThan(400);
  }, 120_000);

  test("by night: the cloud lit by the flames, the sky dark, the pad not burnt", async () => {
    await app.step("de nuit");
    await start("2011-07-09T02:30:00Z");
    for (const s of NIGHT) {
      await shot(s);
      if (s.name !== "nuit-3-chateau-eau") continue;
      const [cloud, sky] = [await mean(s.name, 0.8, 0.45, 0.12, 0.12), await mean(s.name, 0.1, 0.1, 0.2, 0.2)];
      console.log(`    le nuage ${cloud.toFixed(0)}, le ciel ${sky.toFixed(0)}`);
      // (25 against 1 on kerr-mini, 60 against 3 on this Mac: its screen shows the same image darker)
      expect(cloud).toBeGreaterThan(5 * sky + 12);
      expect(cloud).toBeLessThan(235);
      expect(sky).toBeLessThan(25);
    }
    expect(app.cdp.errors).toEqual([]);
  }, 120_000);
});
