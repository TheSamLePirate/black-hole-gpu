import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";

// The way to a Windows laptop's dedicated GPU (src/gpu-choice.ts, src/ui/gpu-tip.ts — 22 Dec 2026, after Louis's laptop drew on
// its Intel until Windows was told). Chrome on Windows gives WebGPU the GPU of the whole browser and ignores the page's
// "high-performance": the game can only see it and say how. On this Mac the adapter is Apple's, so the integrated GPU is
// given by `__bh.gpuChoice.simulate` (the verdict a Windows Chrome on "intel"/"gen-12lp" gives — Louis's) and the next start
// by a Windows user agent (CDP) over the real adapter:
//   1. the title: no card on the real adapter; the card as soon as the integrated GPU is seen; « How › » opens its screen —
//      its three ways: Windows' setting, the browser's flag (copied), the .reg (downloaded: its text read back) and its undo;
//      « Don't show again »: back to the title, the card gone, kept;
//   2. Settings › Graphics: the Graphics card row (⚠, the adapter's name), its screen — the same help, no « Don't show again »;
//   3. the next start "on Windows", on a dedicated GPU (the Mac's, through a Windows user agent): the change confirmed by a
//      toast at the first image, the memory cleared; a start after it: nothing said.
//   4. a start in the game, the integrated GPU given as soon as the adapter is known: the loading screen's line (when it is
//      still up) and the toast without waiting for the first image (proved on louis-pc's real Intel by
//      tests/e2e/probes/zz-gpu-help-real.e2e.test.ts).
// Negative witnesses: the real Mac adapter is never "integrated"; the card never comes back once put away; the confirmation
// only once; the loading screen's line absent on the real adapter and gone once put away.
// Done when: the four parts pass, the help's three ways there, the .reg's text the high-performance preference.
// Duration: about 1–2 min here (the boot, three reloads; no scene's compile waited for).

/** where the shots go (E2E_SHOTS=dir; none: not taken) */
const shots = process.env.E2E_SHOTS;
const WIN_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";

describe.skipIf(!E2E)("the GPU help: a Windows laptop on its integrated GPU", () => {
  let app: App;
  const snap = (name: string) => (shots ? app.snap(`${shots}/${name}.png`) : Promise.resolve());
  const has = (testid: string) => app.js<boolean>(`!!document.querySelector("[data-testid=${testid}]")`);
  const verdict = () => app.js<{ kind: string; dismissed?: boolean; label: string } | null>("__bh.gpuChoice.state()");
  const toasts = () => app.js<string[]>(`[...document.querySelectorAll(".sp-toasts .sp-toast")].map((e) => e.textContent)`);

  beforeAll(async () => {
    app = await App.boot({ width: 1440, height: 900 });
    app.steps([
      "the title on the real adapter: no card",
      "the integrated GPU seen: the title's card",
      "its screen: the three ways, the .reg",
      "« Don't show again »",
      "Settings › Graphics › Graphics card",
      "the next start on the dedicated GPU: confirmed once",
      "the game on the integrated GPU: the loading screen's line, the toast",
    ]);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("the title: the card when the integrated GPU is seen, its screen, put away", async () => {
    await app.scenario("the title on the real adapter: no card");
    await app.waitFor(`!!document.querySelector("[data-testid=title]") && typeof __bh !== "undefined" && !!__bh.gpuChoice.state()`, 60_000);
    await app.js("(__bh.gpuChoice.reset(), true)");
    // (negative: the Mac's own adapter is never "integrated")
    expect((await verdict())?.kind).toBe("ok");
    expect(await has("title-gpu")).toBe(false);

    await app.scenario("the integrated GPU seen: the title's card");
    await app.js(`(__bh.gpuChoice.simulate({ vendor: "intel", architecture: "gen-12lp", description: "" }), true)`);
    await app.waitFor(`!!document.querySelector("[data-testid=title-gpu]")`, 3000);
    expect(await verdict()).toMatchObject({ kind: "integrated", label: "Intel (gen-12lp)", dismissed: false });
    await snap("gpu-1-title-card");

    await app.scenario("its screen: the three ways, the .reg");
    await app.click("[data-testid=title-gpu-how]");
    await app.waitFor(`document.querySelector("[data-screen='gpu']")`, 3000);
    const help = await app.js<{ text: string; buttons: string[]; flag: string }>(`(() => {
      const h = document.querySelector("[data-testid=gpu-help]");
      return { text: h.textContent, buttons: [...h.querySelectorAll("button")].map((b) => b.dataset.testid), flag: h.querySelector(".gpu-flag").textContent };
    })()`);
    expect(help.buttons).toEqual(["gpu-help-copy", "gpu-help-reg", "gpu-help-undo", "gpu-help-dismiss"]);
    expect(help.flag).toBe("chrome://flags/#force-high-performance-gpu");
    expect(help.text).toContain("Intel (gen-12lp)");
    expect(help.text).toMatch(/Graphi/); // Windows' way (« Graphiques » / « Graphics »)
    await snap("gpu-2-help");
    // (the .reg: the anchor's click caught, its blob read back — nothing downloaded)
    const reg = await app.js<{ name: string; text: string }>(`(async () => {
      const click = HTMLAnchorElement.prototype.click;
      let got;
      HTMLAnchorElement.prototype.click = function () { got = { name: this.download, href: this.href }; };
      try { document.querySelector("[data-testid=gpu-help-reg]").click(); } finally { HTMLAnchorElement.prototype.click = click; }
      return { name: got.name, text: await (await fetch(got.href)).text() };
    })()`);
    expect(reg.name).toBe("kerr-gpu-dedie.reg");
    expect(reg.text).toContain("[HKEY_CURRENT_USER\\Software\\Microsoft\\DirectX\\UserGpuPreferences]");
    expect(reg.text).toContain('chrome.exe"="GpuPreference=2;"');

    await app.scenario("« Don't show again »");
    await app.click("[data-testid=gpu-help-dismiss]");
    await app.waitFor(`document.querySelector("[data-screen='title']")`, 3000);
    expect(await has("title-gpu")).toBe(false);
    expect(await verdict()).toMatchObject({ kind: "integrated", dismissed: true });
    expect(JSON.parse((await app.js<string>(`localStorage.getItem("kerr.gpuChoice")`)) ?? "{}")).toEqual({ was: "intel", dismissed: true });
    // (negative: seen again at another start, still put away)
    await app.js(`(__bh.gpuChoice.simulate({ vendor: "intel", architecture: "gen-12lp" }), true)`);
    await Bun.sleep(300);
    expect(await has("title-gpu")).toBe(false);
    expect(app.cdp.errors).toEqual([]);
  }, 120_000);

  test("Settings › Graphics: the Graphics card row and its screen", async () => {
    await app.scenario("Settings › Graphics › Graphics card");
    await app.click("[data-testid=title-settings]");
    await app.waitFor(`__bh.menu.state().settings !== null`, 10_000);
    await app.click("[data-testid=settings-tab-graphics]");
    await app.waitFor(`!!document.querySelector("[data-testid=settings-gpu]")`, 5000);
    const row = await app.js<{ gpu: string; text: string }>(
      `(() => { const b = document.querySelector("[data-testid=settings-gpu]"); return { gpu: b.dataset.gpu, text: b.textContent }; })()`,
    );
    expect(row.gpu).toBe("integrated");
    expect(row.text).toContain("⚠");
    expect(row.text).toContain("Intel (gen-12lp)");
    await snap("gpu-3-settings-row");
    await app.click("[data-testid=settings-gpu]");
    await app.waitFor(`!!document.querySelector("[data-testid=settings-gpu-page] [data-testid=gpu-help]")`, 3000);
    // (always there, the title's card put away or not: no « Don't show again » here)
    expect(await has("gpu-help-dismiss")).toBe(false);
    expect(await has("gpu-help-reg")).toBe(true);
    await snap("gpu-4-settings-help");
    await app.press("Escape");
    await app.waitFor(`!document.querySelector("[data-testid=settings-gpu-page]")`, 3000);
    expect(app.cdp.errors).toEqual([]);
  }, 60_000);

  test("the next start on the dedicated GPU: the change confirmed once", async () => {
    await app.scenario("the next start on the dedicated GPU: confirmed once");
    // (the memory says « integrated at the last start »; this start "on Windows" over the Mac's GPU: a dedicated one)
    await app.js(`(localStorage.setItem("kerr.gpuChoice", JSON.stringify({ was: "intel" })), true)`);
    await app.cdp.send("Emulation.setUserAgentOverride", { userAgent: WIN_UA, platform: "Win32" });
    const reboot = async () => {
      const origin = await app.js<number>("performance.timeOrigin");
      await app.cdp.send("Page.navigate", { url: `${app.url}?e2e=${Math.random()}#scene=game:artemis` });
      await app.waitFor(
        `performance.timeOrigin !== ${origin} && typeof __bh !== "undefined" && __bh.renderer.firstFrameDoneAt > 0`,
        90_000,
      );
      await Bun.sleep(500);
    };
    await reboot();
    expect(await app.js<boolean>("navigator.userAgent.includes('Windows')")).toBe(true);
    // (said at the first image — the toasts held while the scene loads, shown after —, then "ok": the memory cleared)
    await app.waitFor(`[...document.querySelectorAll(".sp-toasts .sp-toast")].some((e) => e.textContent.includes("✓"))`, 30_000);
    expect((await verdict())?.kind).toBe("ok");
    expect(await app.js<string | null>(`localStorage.getItem("kerr.gpuChoice")`)).toBeNull();
    await snap("gpu-5-confirmed");
    // (negative: the start after it says nothing — the toasts' journal read once the loading is over)
    await reboot();
    await app.waitFor(`!document.querySelector("#loading")`, 30_000);
    await Bun.sleep(1500);
    expect((await toasts()).some((t) => /✓/.test(t))).toBe(false);
    expect((await verdict())?.kind).toBe("ok");
    await app.cdp.send("Emulation.setUserAgentOverride", { userAgent: "" });
    expect(app.cdp.errors).toEqual([]);
  }, 240_000);

  test("a start in the game on the integrated GPU: told while it loads, not at the first image", async () => {
    await app.scenario("the game on the integrated GPU: the loading screen's line, the toast");
    await app.js(`(localStorage.removeItem("kerr.gpuChoice"), true)`);
    const origin = await app.js<number>("performance.timeOrigin");
    await app.cdp.send("Page.navigate", { url: `${app.url}?e2e=${Math.random()}#scene=game:artemis` });
    // (as soon as the adapter is known — the real one, Apple's: "ok", nothing said —, the integrated GPU given)
    await app.waitFor(`performance.timeOrigin !== ${origin} && typeof __bh !== "undefined" && !!__bh.gpuChoice.state()`, 60_000);
    const line = () =>
      app.js<{ shown: boolean; text: string } | null>(
        `(() => { const e = document.querySelector("[data-testid=intro-gpu]"); return e ? { shown: !e.hidden, text: e.textContent } : null; })()`,
      );
    // (negative: the Mac's own adapter says nothing on the loading screen)
    const before = await line();
    if (before) expect(before.shown).toBe(false);
    await app.js(`(__bh.gpuChoice.simulate({ vendor: "intel", architecture: "gen-12lp", description: "" }), true)`);
    const after = await line();
    // (the loading screen still up: its line says it, with the way — it is lifted at the first image, often already here)
    if (after) {
      expect(after.shown).toBe(true);
      expect(after.text).toMatch(/intégrée|integrated/);
      expect(after.text).toMatch(/Graphi/);
      await snap("gpu-6-loading-line");
    }
    console.log(`  the loading screen ${after ? "up: its line shown" : "already lifted"}`);
    // (the toast once the game shows — never tied to the first image any more)
    await app.waitFor(
      `[...document.querySelectorAll(".sp-toasts .sp-toast")].some((e) => /intégrée|integrated/.test(e.textContent))`,
      60_000,
    );
    await snap("gpu-7-game-toast");
    // (put away: the line goes)
    await app.js("(__bh.gpuChoice.dismiss(), true)");
    const gone = await line();
    if (gone) expect(gone.shown).toBe(false);
    await app.js("(__bh.gpuChoice.reset(), true)");
    expect(app.cdp.errors).toEqual([]);
  }, 120_000);
});
