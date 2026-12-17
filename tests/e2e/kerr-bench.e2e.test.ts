import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { App, E2E, stopServer } from "./lib/app";

// contract — the Kerr Bench (kerr-bench/3, 17 Dec 2026), as a player runs it: the page …/#bench, its screen (the depth, the machine
// recognised, the environments), the run started by real clicks on two environments narrowed for the test (the black hole, the high
// flight over the Alps: a scene and a flight placed as the e2e's matrix places them), every sound of the game off while it runs and
// back after (Sam, 17 Dec 2026), the rail and the band; the results (the verdicts, the chart, the table) and the report read back
// through its schema; then the complete run's costs on the black hole through __bh (each knob's A B B A, the positive witness seen,
// the optimiser's profiles), « Apply » — the machine's state takes the profile measured here — and « Remove » through TARS's
// `kerr_bench` (the same action); Escape leaves the bench for the game. No page error.
// What it learns: passing, a player's machine can be measured and its report is whole; failing, which step broke — an environment not
// placed, the sound left on, the costs blind, Apply not taken by the game. Duration: ~3 min (the Alps' data cached on disk).

const OUT = resolve("remote-results/kerr-bench");

describe.skipIf(!E2E)("the Kerr Bench, as a player runs it", () => {
  let app: App;
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1600, height: 1000, hash: "bench", tiles: true });
    await app.waitFor(`!!document.querySelector("[data-testid=kb-intro]")`, 120_000);
  }, 180_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("the screen, a run by real clicks, the sound off then back, the results and the report", async () => {
    // (the machine recognised once the display's refresh is measured: on this Mac a class of the lab's)
    await app.waitFor(`!!__bh.bench.classSeen()`, 30_000);
    const seen = await app.js<{ id: string; recognised: boolean; floorFps: number }>("__bh.bench.classSeen()");
    console.log(`  machine: ${JSON.stringify(seen)}`);
    expect(await app.js<boolean>(`__bh.settings.sound`)).toBe(true);
    await app.shot(`${OUT}/1-intro.png`);
    await app.js(`__bh.bench.limit({ envs: ["gargantua", "high"], seconds: 4, costs: false, flight: false })`);
    await app.click("[data-testid=kb-depth-quick]");
    expect(await app.js<string | null>(`document.querySelector("[data-testid=kb-depth-quick]").getAttribute("aria-pressed")`)).toBe("true");
    await app.click("[data-testid=kb-go]");
    await app.waitFor(`!!document.querySelector("[data-testid=kb-rail]") && __bh.bench.running`, 10_000);
    // (every sound off while it runs)
    const during = await app.js<{ sound: boolean; voice: boolean; music: boolean }>(
      `({ sound: __bh.settings.sound, voice: __bh.settings.voice, music: __bh.settings.music })`,
    );
    expect(during).toEqual({ sound: false, voice: false, music: false });
    await app.waitFor(`document.querySelector("[data-testid=kb-env-gargantua]")?.dataset.state !== "pending"`, 120_000);
    await app.shot(`${OUT}/2-running.png`);
    // (the run followed: the band said at each change — what the bench waits on, the step it is at —, capped at 7 min)
    let band = "";
    let highShot = false;
    const t0 = Date.now();
    for (;;) {
      const st = await app.js<{ done: boolean; band: string; high: string | undefined }>(
        `({ done: !!document.querySelector("[data-testid=kb-results]"), high: document.querySelector("[data-testid=kb-env-high]")?.dataset.state,
            band: document.querySelector("[data-testid=kb-run]")?.innerText.replace(/\\s+/g, " ").slice(0, 160) ?? "" })`,
      );
      // (its figures — the time left, the images/s — moving: a line when its words change, or every 30 s)
      const key = `${st.band.replace(/[\d.,]+/g, "#")}|${Math.floor((Date.now() - t0) / 30_000)}`;
      if (key !== band) {
        band = key;
        console.log(`  [${Math.round((Date.now() - t0) / 1000)} s] ${st.band}`);
      }
      if (!highShot && st.high === "active" && /play/i.test(st.band)) {
        highShot = true;
        await app.shot(`${OUT}/2b-high.png`);
      }
      if (st.done) break;
      if (Date.now() - t0 > 420_000) throw new Error(`no results at 7 min — the band: ${st.band}`);
      await Bun.sleep(3000);
    }
    expect(await app.js<boolean>(`__bh.settings.sound`)).toBe(true);
    await app.shot(`${OUT}/3-results.png`);
    const r = await app.js<{
      schema: string;
      envs: {
        id: string;
        status: string;
        missing: string[];
        verdict: string;
        seen: string | null;
        place: { lat: number; lon: number } | null;
        play: { images: number; fps: number; p95: number; gpuP50: number } | null;
        waits: { kernelsMs: number; dataMs: number };
        loads: { kernels: { n: number }; pipelines: { n: number } };
      }[];
      class: { id: string } | null;
      score: { measured: number };
    }>("__bh.bench.last()");
    writeFileSync(`${OUT}/report-quick.json`, JSON.stringify(r, null, 1));
    expect(r.schema).toBe("kerr-bench/3");
    expect(r.envs.map((e) => e.id)).toEqual(["gargantua", "high"]);
    for (const e of r.envs) {
      console.log(
        `  ${e.id}: ${e.status} ${e.verdict} — ${e.play?.fps} images/s, p95 ${e.play?.p95} ms, GPU ${e.play?.gpuP50} ms; kernels ${(e.waits.kernelsMs / 1000).toFixed(1)} s (${e.loads.kernels.n}), data ${(e.waits.dataMs / 1000).toFixed(1)} s; seen ${e.seen}${e.missing.length ? ` — MISSING ${e.missing.join("; ")}` : ""}`,
      );
      expect(e.play!.images).toBeGreaterThan(20);
      expect(e.verdict).not.toBe("unknown");
    }
    // (the flight over its place: the F-35 near 45.85°, 6.75°)
    const high = r.envs[1]!;
    expect(Math.abs(high.place!.lat - 45.85)).toBeLessThan(0.6);
    expect(r.score.measured).toBe(2);
    // (the screen shows them: a bar and a row each, the rail's verdicts)
    expect(await app.js<number>(`document.querySelectorAll("[data-testid=kb-env-table] tr[data-env]").length`)).toBe(2);
    expect(await app.js<boolean>(`!!document.querySelector("[data-testid=kb-env-chart]")`)).toBe(true);
    // (a quick run measures no cost: nothing to apply, said)
    expect(await app.js<boolean>(`!!document.querySelector("[data-testid=kb-apply]")`)).toBe(false);
    // (the report read back through its schema: nothing dropped)
    const back = await app.js<{ kind: string; dropped: string[] }>(
      "(() => { const x = __bh.bench.read(JSON.parse(JSON.stringify(__bh.bench.last()))); return { kind: x.kind, dropped: x.dropped }; })()",
    );
    expect(back).toEqual({ kind: "v3", dropped: [] });
  }, 600_000);

  test("the complete run's costs, the witness, the profiles; Apply taken by the game; Remove through TARS", async () => {
    const r = await app.js<{
      envs: { costs: { rows: { key: string; saving: number; noise: number }[] } | null }[];
      witness: { full: number; half: number; seen: boolean } | null;
      proposed: { profiles: { env: string; settings: Record<string, unknown> }[] } | null;
    }>(`__bh.bench.run({ depth: "complete", envs: ["gargantua"], seconds: 3, flight: false })`);
    writeFileSync(`${OUT}/report-costs.json`, JSON.stringify(r, null, 1));
    const rows = r.envs[0]!.costs!.rows;
    console.log(`  costs: ${rows.map((k) => `${k.key} saves ${k.saving} ms (±${k.noise})`).join(", ")}`);
    console.log(`  witness: ${JSON.stringify(r.witness)}; proposed ${JSON.stringify(r.proposed?.profiles)}`);
    expect(rows.length).toBeGreaterThanOrEqual(5);
    expect(r.witness!.seen).toBe(true);
    expect(r.proposed!.profiles[0]!.env).toBe("E-ESP");
    // (Apply: the profile kept for this machine, the game's machine state takes it; TARS reads it; Remove through TARS)
    const applied = await app.js<{ applied: { envs: string[] } | null }>("__bh.bench.localProfile.apply()");
    expect(applied.applied!.envs).toEqual(["E-ESP"]);
    await app.waitFor("__bh.machine().local === true", 5_000);
    const tars = (args: string) =>
      app.js<unknown>(
        `Promise.resolve(__bh.tars.tools().find((t) => t.name === "kerr_bench").run(${args}, new AbortController().signal)).then((r) => r.result ?? r)`,
      );
    const st = (await tars(`{ action: "status" }`)) as { profile: { applied: unknown } | null; last: { depth: string } | null };
    expect(st.profile!.applied).not.toBeNull();
    expect(st.last!.depth).toBe("complete");
    await tars(`{ action: "remove" }`);
    await app.waitFor("__bh.machine().local === false", 5_000);
    expect(await app.js<unknown>("__bh.bench.localProfile.state().applied")).toBeNull();
  }, 420_000);

  test("Escape leaves the bench for the game; no page error", async () => {
    await app.press("Escape");
    await app.waitFor(`!location.hash.includes("bench") && typeof __bh !== "undefined" && !!__bh.renderer`, 60_000);
    expect(app.cdp.errors).toEqual([]);
  }, 90_000);
});
