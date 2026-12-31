import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { aboard } from "../lib/aboard";
import { App, E2E, stopServer } from "../lib/app";

// contract — a scene's own look through the wait of its shaders, in the real page (src/controller/piloting.ts waitMount,
// load/wait-view.ts): each scene that aims its view from a craft opened, its shaders taken as missing 0.7 s (the cockpit taken
// meanwhile; the Himalaya's 9 s, its long wait's slow look round the cockpit with it), then the view given back as it was aimed. (The
// scenes of the free camera are never taken to a cockpit: not here.)
// What it learns: passing, a first visit, its shaders still compiling, shows the scene as it was composed; failing, which scenes open
// looking along their ship's mount instead (30 Dec 2026: the Himalaya's, straight down at the plain).
// Its witness: `was`, the same scene looking as the game left it until that day (viewReset): the two images side by side.
// Duration: ~8 min on kerr-mini for its 35 scenes, 20 s for one.
// SCENE_LOOK: parts of the names wanted, by commas (default: every scene aimed on a mount). SCENE_LOOK_OUT: the folder.
const OUT = process.env.SCENE_LOOK_OUT ?? "remote-results/scene-look";
const WANTED = process.env.SCENE_LOOK ?? "";

interface Seen {
  name: string;
  forced: boolean;
  aimed: number[];
  back: number[];
  mounts: string[];
  ready: boolean;
}

describe.skipIf(!E2E)("the scenes' own look, their shaders awaited", () => {
  let app: App;
  let names: string[] = [];
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 960, height: 540, hash: `scene=${encodeURIComponent("Earth: the Himalaya from orbit")}`, tiles: true });
    const { presets } = await import("../../../src/settings");
    names = Object.entries(presets)
      .filter(
        ([k, p]) =>
          typeof p.pose === "object" &&
          (p.pose.look || p.pose.off) &&
          p.pose.heading === undefined &&
          WANTED.split(",").some((w) => k.includes(w)),
      )
      .map(([k]) => k);
  }, 150_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("given back as they were aimed", async () => {
    const seen: Seen[] = [];
    for (const [i, name] of names.entries()) {
      const t0 = Date.now();
      const s = await app.js<Omit<Seen, "name">>(`(async () => {
        const S = __bh.settings, L = __bh.loads, wait = (ms) => new Promise((q) => setTimeout(q, ms));
        const until = async (ok, ms) => { for (const t = performance.now(); performance.now() - t < ms; await wait(50)) if (ok()) return true; return false; };
        const whole = () => { const c = __bh.renderer.frameCompleteness(); return c.complete && !c.standIns.length && !__bh.renderer.skyWaiting; };
        ${aboard(name)};
        await wait(500);
        // (its real first compile over: a planet's kernel took kerr-mini past 12 s)
        await until(() => L.waitView().phase === "free" && whole(), 60000);
        const look = () => [S.shipLookYaw, S.shipLookPitch], mount = S.shipMount;
        // (aimed again: the first wait's own doing left aside)
        ${aboard(name)};
        await wait(300);
        const aimed = look();
        L.missKernels(${name.includes("Himalaya") ? 9000 : 700});
        const forced = await until(() => L.waitView().phase === "forced", 1500);
        const taken = S.shipMount;
        await until(() => L.waitView().phase === "free", 14000);
        const back = look();
        const ready = await until(() => whole() && !__bh.renderer.earthTiles.pending, ${WANTED ? 12000 : 2500});
        // (stage 0's wireframe swept off the picture)
        await wait(1800);
        return { forced, aimed, back, mounts: [mount, taken, S.shipMount], ready };
      })()`);
      seen.push({ name, ...s });
      const file = `${OUT}/${String(i).padStart(2, "0")}`;
      await app.snap(`${file}-now.png`);
      await app.js(`(__bh.camera.viewReset(), new Promise((q) => setTimeout(q, 450)))`);
      await app.snap(`${file}-was.png`);
      console.log(
        `  ${i} ${name}: aimed ${s.aimed.map((x) => x.toFixed(1))}, given back ${s.back.map((x) => x.toFixed(1))}, mounts ${s.mounts.join(" → ")}, wait ${s.forced ? "seen" : "NOT SEEN"}${s.ready ? "" : ", still loading"} (${((Date.now() - t0) / 1000).toFixed(1)} s)`,
      );
      writeFileSync(`${OUT}/scenes.json`, JSON.stringify(seen, null, 1));
    }
    expect(seen.length).toBeGreaterThan(0);
    // (positive witness: the wait truly took the cockpit)
    expect(seen.filter((s) => !s.forced || s.mounts[1] !== "cockpit").map((s) => s.name)).toEqual([]);
    const lost = seen.filter((s) => s.mounts[0] !== s.mounts[2] || s.aimed.some((a, k) => Math.abs(a - s.back[k]!) > 0.01));
    expect(lost.map((s) => s.name)).toEqual([]);
  }, 600_000);
});
