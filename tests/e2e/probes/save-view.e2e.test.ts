import { afterAll, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { App, E2E, stopServer } from "../lib/app";

// A player's view, as they shared it (__bh.game.shareLink's save, decoded to a JSON file: SAVE_FILE), shot as it is drawn: the
// save loaded, frozen, its data and kernels in, the exposure settled, the interface hidden (⇧H). Twice — the space raise left out
// (renderer.spaceEyeOff) and in (space-eye.ts) —, with what the renderer says of the view (height, exposure, raise, the Earth's
// maps' tier, the tiles' finest level). For looking at a view Sam reports, not a regression test.
// Output: remote-results/save-view/<name>-{off,on}.png, reads.json (SV_OUT, SV_NAME).
// Done when: both shots taken, no page error.
// Duration: ~1.5 min (this Mac).
const FILE = process.env.SAVE_FILE;
const OUT = process.env.SV_OUT ?? "remote-results/save-view";
const NAME = process.env.SV_NAME ?? "view";
const W = Number(process.env.SV_W ?? 892),
  H = Number(process.env.SV_H ?? 753);

test.skipIf(!E2E || !FILE)(
  "a shared view, shot without and with the space raise",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const save = JSON.parse(readFileSync(FILE!, "utf8")) as { scene: string };
    const app = await App.boot({ hash: `scene=${save.scene}`, width: W, height: H, tiles: true });
    const reads: unknown[] = [];
    try {
      await app.press("KeyH", undefined, { shift: true });
      await app.waitFor("document.body.classList.contains('hide-ui')", 5000);
      for (const off of [true, false]) {
        const tag = `${NAME}-${off ? "off" : "on"}`;
        await app.scenario(tag);
        await app.js(`(() => { __bh.freeze(false); __bh.game.importSave(${JSON.stringify(JSON.stringify(save))}, false);
          __bh.freeze(true); __bh.renderer.spaceEyeOff = ${off}; for (let i = 0; i < 3; i++) __bh.step(0); return true; })()`);
        await app.dataSettled(tag, { maxMs: 90_000 });
        await app.settled();
        await app.exposureSettled(8000);
        await app.exposureSettled(8000);
        await app.waitFor("document.querySelectorAll('.sp-toast').length === 0", 12_000);
        const v = await app.js(`(() => { const r = __bh.renderer; return { altKm: r.liveAltKm, ev: r.autoExposureEV, raise: r.spaceRaiseNow,
          tier: r.earthMaps?.tier ?? null, finest: r.earthTiles?.finest ?? null, date: __bh.game.date() }; })()`);
        await app.shot(`${OUT}/${tag}.png`);
        reads.push({ tag, ...(v as object) });
        console.log(`  ${tag}: ${JSON.stringify(v)}`);
      }
      // (SV_EVS: the same view at fixed exposures [EV, the setting's] — what a burnt part holds, its colour)
      for (const ev of (process.env.SV_EVS ?? "").split(",").filter(Boolean).map(Number)) {
        const tag = `${NAME}-ev${ev}`;
        await app.scenario(tag);
        await app.js(`(async () => { __bh.settings.autoExposure = false; __bh.settings.exposure = ${ev}; __bh.touch();
          for (let k = 0; k < 8; k++) await new Promise((q) => requestAnimationFrame(q)); return true; })()`);
        await app.settled();
        await app.shot(`${OUT}/${tag}.png`);
        reads.push({ tag, ev });
      }
      writeFileSync(`${OUT}/${NAME}-reads.json`, JSON.stringify(reads, null, 1));
      expect(app.cdp.errors).toEqual([]);
    } finally {
      app.close();
      stopServer();
    }
  },
  400_000,
);

afterAll(() => stopServer());
