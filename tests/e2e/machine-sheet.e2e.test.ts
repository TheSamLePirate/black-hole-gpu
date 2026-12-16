import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { hostname, userInfo } from "node:os";
import { resolve } from "node:path";
import { cleanSheet, type MachineSheet, SHEET_FORMAT } from "../../src/quality/machine-sheet";
import { App, E2E, stopServer } from "./lib/app";

// functional — the volunteers' machine sheet (PLAN-REGLAGES-MACHINES EW4, Sam's D31, 16 Dec 2026), made as a player makes it: Escape ›
// Settings › Settings › Lab, the Lab's ⋯ › « Machine sheet (15 s)… » by real clicks; the 15 s measure runs in the game, then the JSON is
// downloaded (read here from Chrome's download folder): its format, the fingerprint, the class, the environment, the quality settings,
// the measure (images, median, p95, p99, the histogram summing to the images), the compiles; nothing outside the sheet's schema
// (cleanSheet drops nothing) and neither this machine's host name nor its user anywhere in it. The same action behind __bh and TARS:
// `__bh.machine.sheetState().last` and TARS's `machine_sheet` status read the sheet the Lab made.
// What it learns: passing, a volunteer can send us his machine's sheet from the game; failing, which way in or which field broke.
// Duration: ~1 min (15 s of measure).

const OUT = resolve("remote-results/machine-sheet");
const DL = resolve(OUT, "downloads");

describe.skipIf(!E2E)("EW4: the machine sheet made from the Lab", () => {
  let app: App;
  beforeAll(async () => {
    rmSync(DL, { recursive: true, force: true });
    mkdirSync(DL, { recursive: true });
    app = await App.boot({ width: 1280, height: 800, hash: "scene=game:artemis", tiles: false });
    await app.waitFor("__bh.renderer.firstFrameDoneAt > 0 && !!__bh.machine().fingerprint", 60_000);
  }, 120_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("Lab ⋯ › Machine sheet: measured 15 s, downloaded, the same sheet for __bh and TARS, no personal field", async () => {
    await app.cdp.send("Page.setDownloadBehavior", { behavior: "allow", downloadPath: DL });
    // (the player's way to the Lab: the pause menu's Settings drawer, Settings, its « Lab › »)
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
    // (the Lab's header under the top bar until 16 Dec 2026: this click proved unreachable — style.css, the open Lab under the bar)
    await app.click("[data-testid=lab-more]");
    await app.waitFor(`!!document.querySelector("[data-testid=lab-more-machine-sheet]")`, 3000);
    await app.snap(`${OUT}/1-lab-menu.png`);
    await app.click("[data-testid=lab-more-machine-sheet]");
    await app.waitFor("__bh.machine.sheetState().running", 3000);
    console.log("  measuring 15 s…");
    await app.waitFor("!__bh.machine.sheetState().running && !!__bh.machine.sheetState().last", 40_000);
    const st = await app.js<{ last: MachineSheet; delivered: { file: string; downloaded: boolean; copied: boolean } | null }>(
      "__bh.machine.sheetState()",
    );
    console.log(`  delivered: ${JSON.stringify(st.delivered)}`);
    expect(st.delivered?.downloaded).toBe(true);
    await app.waitFor(`[...document.querySelectorAll(".sp-toast")].some((e) => /Machine sheet:/.test(e.textContent))`, 3000);
    await app.snap(`${OUT}/2-toast.png`);
    // (the file Chrome wrote)
    const file = resolve(DL, st.delivered!.file);
    const t0 = Date.now();
    while (!existsSync(file) && Date.now() - t0 < 10_000) await Bun.sleep(200);
    expect(existsSync(file)).toBe(true);
    console.log(`  downloaded: ${readdirSync(DL).join(", ")}`);
    const text = readFileSync(file, "utf8");
    writeFileSync(`${OUT}/sheet.json`, text);
    const raw = JSON.parse(text);
    const { sheet, dropped } = cleanSheet(raw);
    expect(dropped).toEqual([]);
    expect(sheet).toEqual(raw);
    expect(sheet.format).toBe(SHEET_FORMAT);
    expect(sheet.version).toBe(1);
    expect(sheet.fingerprint?.cores).toBeGreaterThan(0);
    expect(sheet.fingerprint?.refreshMs).toBeGreaterThan(0);
    expect(sheet.class?.id).toBeTruthy();
    expect(sheet.env).toMatch(/^E-/);
    expect(sheet.settings.quality).toBeTruthy();
    expect(sheet.tier?.level).toBeGreaterThanOrEqual(0);
    const m = sheet.measure!;
    console.log(
      `  ${sheet.class?.id} (${sheet.class?.recognised ? "recognised" : "proposed"}), ${sheet.env}: ${m.images} images, median ${m.medianMs} ms (${m.fps}/s), p95 ${m.p95Ms}, p99 ${m.p99Ms}; GPU ${m.gpuMedianMs}/${m.gpuP95Ms}; disturbed ${JSON.stringify(m.reasons)}; compiles ${sheet.compiles.count} (${sheet.compiles.cold} cold)`,
    );
    expect(m.seconds).toBe(15);
    expect(m.images).toBeGreaterThan(30);
    expect(m.fps).toBeGreaterThan(0);
    expect(m.p95Ms).toBeGreaterThanOrEqual(m.medianMs);
    expect(m.p99Ms).toBeGreaterThanOrEqual(m.p95Ms);
    expect(m.histogram.counts.reduce((a, b) => a + b, 0)).toBe(m.images);
    expect(m.intervalsMs.length).toBe(m.images);
    expect(sheet.compiles.count).toBeGreaterThan(0);
    // (nothing of the player's: this machine's host name, its user)
    const host = hostname().replace(/\.local$/, "");
    expect(text.toLowerCase()).not.toContain(host.toLowerCase());
    expect(text).not.toContain(userInfo().username);
    // (the same action: __bh's last sheet and TARS's status are the Lab's)
    expect(st.last).toEqual(raw);
    const tars = await app.js<{ last: { class: { id: string }; measure: { fps: number } } }>(
      `Promise.resolve(__bh.tars.tools().find((t) => t.name === "machine_sheet").run({ action: "status" }, new AbortController().signal)).then((r) => r.result ?? r)`,
    );
    expect(tars.last.class.id).toBe(sheet.class!.id);
    expect(tars.last.measure.fps).toBe(m.fps);
    const now = await app.js<MachineSheet>("__bh.machine.sheet()");
    expect(now.measure).toEqual(sheet.measure);
    expect(app.cdp.errors).toEqual([]);
  }, 90_000);
});
