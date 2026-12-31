import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { SCENES } from "../../../src/settings";
import { WITH_RANGER } from "../lib/aboard";
import { App, E2E, stopServer } from "../lib/app";

// probe — The scenes to look at, as the player sees them: before (the Ranger on its hull's view, its HUD — as until 31 Dec 2026) and after (the
// camera alone), the same page, the same place and time. No verdict on the image: pictures to look at, full size, and what was still loading.
// TRY=<file.json>: framings tried instead, { "name": { "of": a scene, "at": pose fields, …settings } }, after alone.
// ONLY=a|b (parts of names), PART=1/2 (every other one), SIDES=after (after alone), UI=0 (the interface hidden after).
// Duration: ~40 s a scene, both sides. Done when: every scene shot.
const OUT = process.env.OUT ?? "remote-results/scene-frames";
const ONLY = process.env.ONLY?.split("|");
const [part, of] = (process.env.PART ?? "1/1").split("/").map(Number) as [number, number];
type Try = { of: string; pose?: object } & Record<string, unknown>;
const TRY: Record<string, Try> | null = process.env.TRY ? await Bun.file(process.env.TRY).json() : null;
const SIDES = TRY ? ["after"] : (process.env.SIDES ?? "before,after").split(",");
/** those that had the Ranger until then: a place, no word of their own on the craft */
const WERE = Object.keys(SCENES).filter((n) => {
  const s = SCENES[n]!;
  return (
    s.kind === "look" && typeof s.pose === "object" && !/^Edmunds: (Brand|Wolf|the (canyon|obsidian|turquoise|surf))/.test(n) && !NEVER(n)
  );
});
function NEVER(n: string) {
  return /Burgos|Moon's shadow|Yosemite|Everest|Valériscle|Apollo 11|auroras from/.test(n) || PHOTO(n);
}
function PHOTO(n: string) {
  const p = SCENES[n]!.pose;
  return typeof p === "object" && p.heading !== undefined;
}

describe.skipIf(!E2E)("the scenes to look at, before and after", () => {
  let app: App;
  const names = (TRY ? Object.keys(TRY) : WERE)
    .filter((n) => !ONLY || ONLY.some((o) => n.includes(o)))
    .filter((_, i) => i % of === part - 1);
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1600, height: 900, hash: "scene=game:world", tiles: true });
    await app.waitFor("__bh.camera.piloting", 120_000);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("each one shot", async () => {
    const said: Record<string, unknown> = {};
    for (const name of names) {
      const id = name
        .normalize("NFKD")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
      for (const side of SIDES) {
        const t0 = Date.now();
        const mount = name === "Earth: sunset from orbit" ? `, shipMount: "chase"` : "";
        if (TRY) {
          const { of: from, pose, ...rest } = TRY[name]!;
          await app.js(`(() => { const p = __bh.presets[${JSON.stringify(from)}];
            __bh.presets[${JSON.stringify(name)}] = { ...p, ...${JSON.stringify(rest)}, pose: { ...p.pose, ...${JSON.stringify(pose ?? {})} } }; return 1; })()`);
        }
        await app.js(
          side === "before"
            ? `(__bh.presets.before = { ...__bh.presets[${JSON.stringify(name)}], ${WITH_RANGER}${mount} }, __bh.preset("before"), 1)`
            : `(__bh.preset(${JSON.stringify(name)}), 1)`,
        );
        await Bun.sleep(700);
        await app.settled();
        // (its ground, its sky in: bounded, what misses said)
        const whole = await app.waitOptional(
          `(() => { const c = __bh.renderer.frameCompleteness(); return c.complete && !c.standIns.length && !__bh.renderer.skyWaiting && __bh.renderer.earthSettled !== false && !__bh.renderer.earthTiles.pending; })()`,
          25_000,
        );
        await Bun.sleep(2500);
        if (side === "after" && process.env.UI === "0") await app.js(`(document.body.classList.add("hide-ui"), 1)`);
        await app.snap(`${OUT}/${id}-${side}.png`);
        const st = await app.js<object>(`(() => { const s = __bh.settings, g = __bh.sys.geodetic?.() ?? null;
          return { mode: __bh.mode.get(), rotation: s.rotation, fov: s.fov, at: g && { body: g.body, lat: +g.lat.toFixed(3), lon: +g.lon.toFixed(3), altM: Math.round(g.altM) } }; })()`);
        said[`${id} ${side}`] = { ...st, whole: whole !== null, s: Math.round((Date.now() - t0) / 1000) };
        console.log(`  ${name} — ${side}: ${JSON.stringify(said[`${id} ${side}`])}`);
        writeFileSync(`${OUT}/frames.json`, JSON.stringify(said, null, 1));
      }
    }
    expect(names.length).toBeGreaterThan(0);
    expect(app.cdp.errors).toEqual([]);
  }, 3_000_000);
});
