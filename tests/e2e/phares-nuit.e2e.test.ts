import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// The world's lighthouses at night (PLAN-PHARES-AAA PH3, 19 Dec 2026): a visual check of the « lighthouse lamps » pass in raster —
// a lit lighthouse (Créac'h, Ouessant; else Cordouan, Eckmühl) found by name, the free camera put near it at night (Sun well below
// the horizon) in fair weather: a close shot, a far shot 15 km out at 50 m with several lights in view, then frames over ~10 s to
// see the characters flash. At each shot `__bh.lighthouses.state()` and `near(5)` logged; the numbers checked sane (lamps > 0,
// lit ≤ lamps). Shots in docs/progress/phares/ph3-*.png.
// Duration: ~3 min (this Mac, headless).
// Done when: the three shots taken, the state sane, no console error.
afterAll(stopServer);

const OUT = "docs/progress/phares";
const NIGHT = process.env.PH_DATE ?? "2026-12-19T22:30:00Z";

test.skipIf(!E2E)(
  "lighthouses at night: close, far, flashing",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const app = await App.boot({ width: 1600, height: 900, hash: "scene=game:artemis", tiles: true });
    try {
      app.steps(["1 · le phare", "2 · plan proche", "3 · plan lointain", "4 · les éclats", "5 · erreurs"]);
      await app.waitFor("!!__bh.lighthouses && !!__bh.game", 60_000);

      await app.step("1 · le phare");
      let hit: { id: string; name: string; lat: number; lon: number } | null = null;
      for (const q of ["Créac'h", "Cordouan", "Eckmühl"]) {
        const r = await app.js<{ id: string; name: string; lat: number; lon: number }[]>(`__bh.lighthouses.find(${JSON.stringify(q)}, 3)`);
        console.log(`  find(${q}) →`, JSON.stringify(r));
        if (r?.length) {
          hit = r[0]!;
          break;
        }
      }
      expect(hit).not.toBeNull();
      const id = JSON.stringify(hit!.id);
      await app.js(
        `(() => { Object.assign(__bh.settings, { ship: false, earthPipeline: "raster", dof: false, motionBlur: 0, weather: "fair", wind: 0, earthClouds: 0 }); __bh.game.setDate(${JSON.stringify(NIGHT)}); __bh.touch(); return true; })()`,
      );
      await app.stepDone(hit!.name);

      const log = async (tag: string) => {
        const s = await app.js<Record<string, unknown>>(
          `(() => { const s = __bh.lighthouses.state(); return { ...s, sun: __bh.sunElevation?.() ?? null, mode: __bh.renderer.rasterOn ?? __bh.renderer.raster ?? null }; })()`,
        );
        const n = await app.js<unknown[]>(
          `__bh.lighthouses.near(5).map((x) => ({ name: x.name, d: Math.round(x.d), lit: x.lit, ch: x.lights?.map((l) => l.character + " " + l.range).join(" | ") }))`,
        );
        console.log(`  [${tag}] state ${JSON.stringify(s)}`);
        console.log(`  [${tag}] near ${JSON.stringify(n)}`);
        return s as { lamps: number; lit: number };
      };

      await app.step("2 · plan proche");
      const why = await app.js<string | null>(`__bh.lighthouses.look(${id})`);
      console.log("  look →", why);
      expect(why).toBeNull();
      await app.dataSettled("the lighthouse's ground", { maxMs: 150_000 });
      await Bun.sleep(1500);
      await app.shot(`${OUT}/ph3-close.png`);
      const s1 = await log("close");
      await app.stepDone(`${s1.lit}/${s1.lamps}`);

      await app.step("3 · plan lointain");
      const why2 = await app.js<string | null>(`__bh.lighthouses.look(${id}, { dist: 15000, up: 50 })`);
      console.log("  look far →", why2);
      expect(why2).toBeNull();
      await app.dataSettled("the coast", { maxMs: 60_000 });
      await Bun.sleep(1500);
      await app.shot(`${OUT}/ph3-far.png`);
      const s2 = await log("far");
      await app.stepDone(`${s2.lit}/${s2.lamps}`);

      await app.step("4 · les éclats");
      const lits: number[] = [];
      for (let i = 0; i < 8; i++) {
        await Bun.sleep(1200);
        await app.snap(`${OUT}/ph3-flash-${i}.png`);
        lits.push(await app.js<number>("__bh.lighthouses.state().lit"));
      }
      console.log("  lit over ~10 s:", lits.join(" "));
      await app.stepDone(lits.join(" "));

      await app.step("5 · erreurs");
      console.log("  errors:", JSON.stringify(app.cdp.errors));
      expect(s1.lamps).toBeGreaterThan(0);
      expect(s1.lit).toBeLessThanOrEqual(s1.lamps);
      expect(s2.lit).toBeLessThanOrEqual(s2.lamps);
      expect(app.cdp.errors).toEqual([]);
    } finally {
      app.close();
    }
  },
  300_000,
);
