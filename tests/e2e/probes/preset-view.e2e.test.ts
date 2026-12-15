import { afterAll, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { App, E2E, stopServer } from "../lib/app";

// Built-in scenes shot as they are drawn, to compare two trees (an A/B across commits — the same file run in each): each scene booted
// by its URL, optionally moved to a date (its pose kept), frozen, its data and kernels in, the exposure settled, the interface
// hidden (⇧H); the exposure, the space raise and the clock read. For looking, not a regression test.
// SV_VIEWS: a JSON list of { name, scene, date? } (date: ISO UTC, __bh.game.setDate). Output: $SV_OUT/<name>.png, preset-reads.json.
// Done when: every view shot, no page error.
// Duration: ~1 min a view (this Mac).
const OUT = process.env.SV_OUT ?? "remote-results/preset-view";
const VIEWS = JSON.parse(process.env.SV_VIEWS ?? "[]") as { name: string; scene: string; date?: string }[];
const W = Number(process.env.SV_W ?? 1280),
  H = Number(process.env.SV_H ?? 800);

test.skipIf(!E2E || !VIEWS.length)(
  "built-in scenes, shot",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const reads: unknown[] = [];
    for (const v of VIEWS) {
      const app = await App.boot({ hash: `scene=${v.scene}`, width: W, height: H, tiles: true });
      try {
        await app.scenario(v.name);
        await app.press("KeyH", undefined, { shift: true });
        await app.waitFor("document.body.classList.contains('hide-ui')", 5000);
        if (v.date) await app.js(`(__bh.game.setDate(${JSON.stringify(v.date)}), true)`);
        await app.js(`(() => { __bh.freeze(true); for (let i = 0; i < 3; i++) __bh.step(0); return true; })()`);
        await app.dataSettled(v.name, { maxMs: 240_000 });
        await app.settled();
        await app.exposureSettled(8000);
        await app.exposureSettled(8000);
        await app.waitFor("document.querySelectorAll('.sp-toast').length === 0", 12_000);
        const r = await app.js(`(() => { const r = __bh.renderer; return { ev: r.autoExposureEV, raise: r.spaceRaiseNow ?? null,
          altKm: r.liveAltKm, date: __bh.game.date() }; })()`);
        await app.shot(`${OUT}/${v.name}.png`);
        reads.push({ ...v, ...(r as object) });
        console.log(`  ${v.name}: ${JSON.stringify(r)}`);
        expect(app.cdp.errors).toEqual([]);
      } finally {
        app.close();
      }
    }
    writeFileSync(`${OUT}/preset-reads.json`, JSON.stringify(reads, null, 1));
  },
  900_000,
);

afterAll(() => stopServer());
