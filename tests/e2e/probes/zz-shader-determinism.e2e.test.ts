import { describe, expect, test } from "bun:test";
import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { App, E2E, stopServer } from "../lib/app";

// (a probe, temporary — zz-: why Chrome's shader cache misses the big kernels on Windows, 22 Dec 2026, louis-pc): is each
// shader module's WGSL the same text from one launch to the next? Two launches of the same scene on one kept profile, every
// createShaderModule's code hashed (an init script), the modules of the second launch absent from the first listed — and for
// a label met in both with another text, the first lines that differ.
// Done when: both launches' modules are listed and compared.
// Duration: about 3 min on the M1 Max.

const SET = `Object.assign(__bh.settings, { vessel: "f35", traffic: false, autosave: false, f35AutoProtect: true, f35Invulnerable: true });
  __bh.game.setDate("2026-07-10T10:00:00Z"); __bh.game.set("weather", "fair"); __bh.game.set("earthClouds", 0.1);
  __bh.settings.shipMount = "cockpit"; __bh.game.flyAt(36.08, -5.6, 700, 20, 240); __bh.settings.earthPipeline = "raster";`;

const HOOK = `(() => {
  const log = (globalThis.__shaderLog = []);
  const fnv = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h.toString(16); };
  const p = GPUDevice.prototype, orig = p.createShaderModule;
  p.createShaderModule = function (d) { log.push({ label: d.label ?? "", len: d.code.length, hash: fnv(d.code), code: /trace/.test(d.label ?? "") ? d.code : "" }); return orig.call(this, d); };
})();`;

type Mod = { label: string; len: number; hash: string; code: string };

describe.skipIf(!E2E)("shader text from one launch to the next", () => {
  test("two launches, one profile: the modules compared", async () => {
    const profile = join(tmpdir(), "kerr-shader-determinism");
    rmSync(profile, { recursive: true, force: true });
    const runs: Mod[][] = [];
    for (const k of [1, 2]) {
      const app = await App.boot({ width: 1280, height: 800, hash: "scene=game:artemis", tiles: true, profile, initScript: HOOK });
      await app.waitFor("__bh.camera.piloting", 90_000);
      await app.js(`(() => { ${SET} return 1; })()`);
      await app.waitOptional("__bh.renderer.compilesPending === 0 && !__bh.renderer.compilingNow?.length", 240_000);
      await Bun.sleep(5000);
      const mods = await app.js<Mod[]>("globalThis.__shaderLog");
      runs.push(mods);
      console.log(`  launch ${k}: ${mods.length} modules`);
      await app.quit();
    }
    stopServer();
    const [a, b] = runs as [Mod[], Mod[]];
    const seen = new Set(a.map((m) => m.hash));
    const fresh = b.filter((m) => !seen.has(m.hash));
    console.log(`  second launch: ${b.length} modules, ${fresh.length} with a text the first launch never had`);
    for (const m of fresh) {
      console.log(`    ${m.label} (${(m.len / 1024).toFixed(0)} KB)`);
      const twin = a.find((x) => x.label === m.label && x.code && m.code);
      if (twin) {
        const la = twin.code.split("\n");
        const lb = m.code.split("\n");
        let shown = 0;
        for (let i = 0; i < Math.max(la.length, lb.length) && shown < 6; i++)
          if (la[i] !== lb[i]) {
            console.log(`      line ${i + 1}: « ${(la[i] ?? "").slice(0, 140)} » → « ${(lb[i] ?? "").slice(0, 140)} »`);
            shown++;
          }
      }
    }
    expect(b.length).toBeGreaterThan(0);
  }, 900_000);
});
