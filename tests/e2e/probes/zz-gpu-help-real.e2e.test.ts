import { afterAll, describe, expect, test } from "bun:test";
import { App, E2E, stopServer } from "../lib/app";

// The GPU help on a real integrated GPU (22 Dec 2026, Sam's OK: louis-pc's Chrome put on its Intel UHD for the run, its
// preference restored after — `HKCU\Software\Microsoft\DirectX\UserGpuPreferences`). tests/e2e/gpu-help.e2e.test.ts proves the
// help on this Mac through `__bh.gpuChoice.simulate`; this probe sees it with no simulation, on the adapter Windows really gives:
//   1. the title on a fresh profile: the verdict « integrated », the card, its screen (shots);
//   2. the game: the loading screen's line while it is up, the toast once the game shows — before the first image, minutes
//      away on a cold start of such a chip (shots). (The first run, 22 Dec 2026 15:30 UTC, looked for the toast on the screen
//      minutes after the boot — gone by then: it proved nothing either way. Read in the game's journal since.)
// EXPECT=ok (the run on the dedicated GPU): the negative witness — no card, no toast.
// Done when: the verdict is EXPECT's, the card and the toast there (integrated) or absent (ok).
// Duration: 1 min for the title; the game's first image waits for its compiles (minutes on an integrated GPU).

const shots = process.env.E2E_SHOTS ?? "remote-results/gpu-help-real";
const expectKind = process.env.EXPECT ?? "integrated";

describe.skipIf(!E2E)("the GPU help on the real adapter", () => {
  let app: App | undefined;
  const verdict = () => app!.js<{ kind: string; label: string } | null>("__bh.gpuChoice.state()");
  const has = (id: string) => app!.js<boolean>(`!!document.querySelector("[data-testid=${id}]")`);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("the title: the verdict and the card", async () => {
    app = await App.boot({ width: 1366, height: 768 });
    await app.waitFor(
      `!!document.querySelector("[data-testid=title]") && typeof __bh !== "undefined" && !!__bh.gpuChoice.state()`,
      120_000,
    );
    const v = await verdict();
    const adapter = await app.js<unknown>(
      `(async () => { const a = await navigator.gpu.requestAdapter(); return a && a.info ? { vendor: a.info.vendor, architecture: a.info.architecture, description: a.info.description } : null; })()`,
    );
    console.log(`  adapter ${JSON.stringify(adapter)} — verdict ${JSON.stringify(v)}`);
    expect(v?.kind).toBe(expectKind);
    await app.snap(`${shots}/${expectKind}-1-title.png`);
    expect(await has("title-gpu")).toBe(expectKind === "integrated");
    if (expectKind === "integrated") {
      await app.click("[data-testid=title-gpu-how]");
      await app.waitFor(`document.querySelector("[data-screen='gpu']")`, 5000);
      await app.snap(`${shots}/${expectKind}-2-help.png`);
    }
    app.close();
    app = undefined;
  }, 300_000);

  test("the game: told while it loads, not at the first image", async () => {
    app = await App.boot({ width: 1366, height: 768, hash: "scene=game:artemis" });
    const state = () =>
      app!.js<{ loading: boolean; line: boolean; first: number }>(
        `(() => { const e = document.querySelector("[data-testid=intro-gpu]"); return { loading: !!document.querySelector("#loading"), line: !!e && !e.hidden, first: __bh.renderer.firstFrameDoneAt }; })()`,
      );
    const atBoot = await state();
    console.log(`  at boot: ${JSON.stringify(atBoot)}`);
    if (atBoot.loading) {
      expect(atBoot.line).toBe(expectKind === "integrated");
      await app.snap(`${shots}/${expectKind}-3-loading.png`);
    }
    // (read in the game's journal, where every toast is written: a toast lasts seconds, the boot waits minutes for the
    // compiles here — the second run, 22 Dec 2026 16:21 UTC, looked at the screen after it had gone)
    const told = `(() => { const e = __bh.game.log.events.find((x) => /intégrée|integrated graphics/i.test(x.text)); return e ? { at: e.at - performance.timeOrigin, first: __bh.renderer.firstFrameDoneAt } : null; })()`;
    const seen = await app.waitOptional(told, expectKind === "integrated" ? 120_000 : 30_000);
    const t = await app.js<{ at: number; first: number } | null>(told);
    console.log(
      `  the toast ${t ? `told at ${(t.at / 1000).toFixed(1)} s, the first image at ${(t.first / 1000).toFixed(1)} s (0: none yet)` : "never told"}`,
    );
    await app.snap(`${shots}/${expectKind}-4-game.png`);
    expect(!!seen).toBe(expectKind === "integrated");
  }, 900_000);
});
