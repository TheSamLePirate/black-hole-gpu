import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { App, E2E, stopServer } from "./lib/app";

// functional — the Labo's loads debugger (17 Dec 2026, ui/loads-debug.ts), opened as an expert opens it: Escape › Settings › Settings ›
// Lab, the Lab's ⋯ › « Loads debugger » by real clicks. In the real page it shows what the game prepared since its boot: the tracer's
// kernels and the other pipelines compiled (the device wrapped — load/trace-wire.ts), the requests and the KTX2 textures, the workers'
// messages, the frames' strip, the GPU memory estimated; a kernel asked ahead (a calibration key) appears in the predictions' lane while
// it compiles. A real pointer hovers a bar (its tooltip) and clicks it (the inspector keeps it); the window's buttons — 15 s, Freeze —
// act; TARS's `loads debug` reads the same seven cards, `loads trace` the same trace; Escape closes the window and not the Lab under
// it; ⇧F10 opens it again, TARS's interface.open:loads too. No page error.
// What it learns: passing, the debugger sees every family of work the game does at its start and lets the expert read each one; failing,
// which lane stayed empty (a wrapper lost: a family of work no longer traced), which control or way in broke.
// Duration: ~1 min.

const OUT = resolve("remote-results/loads-debug");

interface DebugState {
  open: boolean;
  windowS: number;
  paused: boolean;
  tone: string;
  cards: Record<string, string>;
  spansDrawn: number;
  pinned: string | null;
  bars: { lane: string; label: string; running: boolean; x: number; y: number }[];
}
type Lanes = Record<string, { running: number; begun: number; failed: number }>;

describe.skipIf(!E2E)("the Labo's loads debugger", () => {
  let app: App;
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1440, height: 900, hash: "scene=game:artemis", tiles: false });
    await app.waitFor("__bh.renderer.firstFrameDoneAt > 0", 60_000);
  }, 120_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("Lab ⋯ › Loads debugger: every family of work traced, read by pointer, buttons, TARS, Escape and ⇧F10", async () => {
    const state = () => app.js<DebugState>("__bh.loads.debug.state()");
    // (the expert's way: the pause menu's Settings drawer, Settings, its « Lab › », the Lab's ⋯)
    await app.press("Escape");
    await app.waitFor(`!!document.querySelector("[data-testid=pause-group-settings]")`, 5000);
    await app.click("[data-testid=pause-group-settings]");
    await app.waitFor(`!!document.querySelector("[data-testid=pause-settings]")`, 3000);
    await app.click("[data-testid=pause-settings]");
    await app.waitFor(`!!document.querySelector("[data-testid=settings-lab]")`, 5000);
    await app.click("[data-testid=settings-lab]");
    await app.waitFor(
      `!document.getElementById("panel").classList.contains("collapsed") && !document.querySelector("[data-testid=pause]")`,
      5000,
    );
    await app.click("[data-testid=lab-more]");
    await app.waitFor(`!!document.querySelector("[data-testid=lab-more-loads-debug]")`, 3000);
    await app.click("[data-testid=lab-more-loads-debug]");
    await app.waitFor(`!!document.querySelector('[data-testid="loads-debug"]:not([hidden])')`, 3000);
    // (its cards and bars: drawn within half a second)
    await app.waitFor(`__bh.loads.debug.state().spansDrawn > 0 && Object.keys(__bh.loads.debug.state().cards).length === 7`, 3000);
    await app.snap(`${OUT}/1-opened.png`);

    // (every family the start of a game makes: the tracer's kernels, the other pipelines, the requests, the textures, the workers)
    const trace = await app.js<{
      lanes: Lanes;
      memory: { mib: number; peakMiB: number; top: { label: string; n: number; mib: number }[] };
      frames: unknown[];
    }>("__bh.loads.trace()");
    const lanes = trace.lanes;
    console.log(
      `  lanes: ${Object.entries(lanes)
        .map(([k, v]) => `${k} ${v.begun}${v.running ? `(${v.running}▸)` : ""}${v.failed ? `✕${v.failed}` : ""}`)
        .join(" · ")}`,
    );
    console.log(
      `  GPU memory (the VRAM census): ${trace.memory.mib.toFixed(0)} MiB, peak ${trace.memory.peakMiB.toFixed(0)} — ${trace.memory.top
        .slice(0, 6)
        .map((e) => `${e.label}${e.n > 1 ? ` ×${e.n}` : ""} ${e.mib.toFixed(1)}`)
        .join(" · ")}`,
    );
    expect(lanes.kernels!.begun).toBeGreaterThan(0);
    expect(lanes.pipelines!.begun).toBeGreaterThan(5);
    expect(lanes.network!.begun + lanes.textures!.begun).toBeGreaterThan(0);
    expect(lanes.workers!.begun).toBeGreaterThan(0);
    expect(lanes.stages!.begun).toBeGreaterThan(0);
    expect(trace.memory.mib).toBeGreaterThan(16);
    expect(trace.memory.peakMiB).toBeGreaterThanOrEqual(trace.memory.mib);
    expect(trace.frames.length).toBeGreaterThan(30);
    const st1 = await state();
    console.log(`  cards: ${JSON.stringify(st1.cards)} · window tone ${st1.tone} · ${st1.spansDrawn} bars`);
    expect(Object.keys(st1.cards)).toEqual(["image", "compiles", "predictions", "wait", "tiles", "assets", "gpu"]);
    expect(st1.cards.gpu).toBe("ok");
    expect(st1.windowS).toBe(60);

    // (a kernel asked ahead, live: the predictions' lane shows it while it compiles, the compiles' card counts it)
    const key = await app.js<number>("__bh.renderer.featureKey ^ 1024");
    await app.js(`__bh.loads.calibrate([${key}])`);
    await app.waitFor(`__bh.loads.debug.state().bars.some((b) => b.lane === "ahead")`, 3000);
    const ahead = (await state()).bars.find((b) => b.lane === "ahead")!;
    console.log(`  ahead: ${ahead.label} ${ahead.running ? "running" : "done"}`);
    expect(ahead.label).toContain(String(key));

    // (Freeze: the timeline held — the bars no longer move under the pointer)
    await app.click("[data-testid=loads-debug-pause]");
    await app.waitFor(`__bh.loads.debug.state().paused`, 2000);
    await Bun.sleep(150);
    // (a real pointer: the tooltip over a kernel's bar, then its click keeps it in the inspector)
    const bar = (await state()).bars.find((b) => b.lane === "kernels") ?? (await state()).bars[0]!;
    await app.mouse("move", bar.x, bar.y);
    await app.waitFor(`!document.querySelector("#loads-debug .ld-tip").hidden`, 2000);
    const tip = await app.js<string>(`document.querySelector("#loads-debug .ld-tip").textContent`);
    expect(tip).toContain(bar.label);
    await app.snap(`${OUT}/2-hover.png`);
    await app.mouse("down", bar.x, bar.y);
    await app.mouse("up", bar.x, bar.y);
    await app.waitFor(`__bh.loads.debug.state().pinned !== null`, 2000);
    expect((await state()).pinned).toBe(bar.label);
    expect(await app.js<string>(`document.querySelector("[data-testid=loads-debug-inspector]").dataset.pinned`)).toBe("1");

    // (its other buttons: 15 s, Resume)
    await app.click("[data-testid=loads-debug-window-15]");
    await app.waitFor(`__bh.loads.debug.state().windowS === 15`, 2000);
    await Bun.sleep(300);
    await app.snap(`${OUT}/3-frozen-15s.png`);
    await app.click("[data-testid=loads-debug-pause]");
    await app.waitFor(`!__bh.loads.debug.state().paused`, 2000);

    // (TARS reads the same cards and the same trace)
    const tarsRun = (args: string) =>
      app.js<unknown>(
        `Promise.resolve(__bh.tars.tools().find((t) => t.name === "loads").run(${args}, new AbortController().signal)).then((r) => r.result ?? r)`,
      );
    const cards = (await tarsRun(`{ action: "debug" }`)) as { card: string; tone: string; figure: string }[];
    expect(cards.map((c) => c.card)).toEqual(Object.keys(st1.cards));
    const digest = (await tarsRun(`{ action: "trace" }`)) as { lanes: Lanes; memory: { mib: number } };
    expect(digest.lanes.kernels!.begun).toBeGreaterThanOrEqual(lanes.kernels!.begun);
    expect(digest.memory.mib).toBeGreaterThan(16);
    writeFileSync(`${OUT}/tars-cards.json`, JSON.stringify(cards, null, 1));

    // (Escape closes the window, the Lab under it stays; ⇧F10 opens it again; TARS's interface.open:loads too)
    await app.press("Escape");
    await app.waitFor(`!__bh.loads.debug.state().open`, 2000);
    expect(await app.js<boolean>(`!document.getElementById("panel").classList.contains("collapsed")`)).toBe(true);
    await app.press("F10", "F10", { shift: true });
    await app.waitFor(`__bh.loads.debug.state().open`, 2000);
    await app.press("Escape");
    await app.waitFor(`!__bh.loads.debug.state().open`, 2000);
    await app.js(
      `Promise.resolve(__bh.tars.tools().find((t) => t.name === "interface").run({ open: "loads" }, new AbortController().signal))`,
    );
    await app.waitFor(`__bh.loads.debug.state().open`, 2000);
    await Bun.sleep(600);
    await app.snap(`${OUT}/4-reopened.png`);
    await app.js("__bh.loads.calibrationStop()");
    expect(app.cdp.errors).toEqual([]);
  }, 90_000);
});
