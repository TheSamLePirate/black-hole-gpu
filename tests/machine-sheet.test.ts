// PLAN-REGLAGES-MACHINES EW4 (D31) — the volunteers' machine sheet (src/quality/machine-sheet.ts): its measure, its content, the
// absence of personal fields (the negative witness: a host name, a user, a path injected are dropped, never written), the kit reading
// it (scripts/machine-kit.ts --sheet), and TARS's tool calling the same action.
import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { EnvId } from "../src/quality/environment";
import {
  browserOf,
  cleanSheet,
  type FrameProbe,
  HIST_EDGES_MS,
  judgeSheet,
  MachineSheetAction,
  measureFrames,
  type SheetHost,
  SHEET_FORMAT,
  sheetFileName,
  summarise,
  volunteerId,
} from "../src/quality/machine-sheet";
import type { MachineFingerprint } from "../src/quality/profiles";

const WINDOWS_4050: MachineFingerprint = {
  vendor: "nvidia",
  architecture: "lovelace",
  description: "",
  cores: 16,
  memoryGB: 8,
  screen: [1920, 1080],
  dpr: 1,
  refreshMs: 16.67,
};
const M1MAX: MachineFingerprint = { ...WINDOWS_4050, vendor: "apple", architecture: "metal-3", cores: 10, dpr: 2, screen: [1728, 1117] };

/** a page at `hz` whose GPU draws a new image every `every` frames; `disturb(i)` what holds frame i */
function fakeProbe(hz: number, every = 1, disturb: (i: number) => string | null = () => null, env: EnvId = "E-RELIEF") {
  let t = 0;
  let i = 0;
  let done = 0;
  const gpu: number[] = [];
  const probe: FrameProbe = {
    now: () => t,
    frame: async () => {
      t += 1000 / hz;
      i++;
      if (i % every === 0) {
        done++;
        gpu.push(8 + (i % 5));
      }
    },
    completedFrames: () => done,
    gpuDurations: () => gpu.slice(-512),
    disturbance: () => disturb(i),
    env: () => env,
  };
  return probe;
}

function fakeHost(fp: MachineFingerprint | null, probe = fakeProbe(60)): SheetHost {
  return {
    probe,
    machine: () => ({ fingerprint: fp, class: null, profile: null, budgetMs: 15.003 }),
    tier: () => ({ level: 2, label: "nvidia · lovelace · 8 GB" }),
    settings: () => ({ quality: "game", dynamicResolution: true, realtimeSubsampling: "auto", pixelRatio: 1, realtimeBudget: 16 }),
    compileReport: () => ({
      compiles: [
        { pipeline: "main", key: 7, startedAt: 10, seconds: 12.345, ok: true, cached: false, beforeFirstImage: true },
        { pipeline: "env (quality)", key: 7, startedAt: 2000, seconds: 0.8, ok: true, cached: true, beforeFirstImage: false },
      ],
      count: 2,
      cold: 1,
      seconds: 13.145,
      pending: 0,
    }),
    build: () => "630bd50a3",
    browser: () => ({ platform: "Windows", engine: "Google Chrome 143" }),
    date: () => new Date("2026-12-16T10:00:00Z"),
  };
}

describe("EW4: the measure", () => {
  test("summarise: median, p95, p99, fps, the histogram over the refresh's intervals", () => {
    const iv = [...Array(90).fill(16.7), ...Array(9).fill(33.3), 100];
    const m = summarise(iv, [9, 10, 11], 15, {}, 0, ["E-ORB"]);
    expect(m.images).toBe(100);
    expect(m.medianMs).toBe(16.7);
    expect(m.p95Ms).toBe(33.3);
    expect(m.p99Ms).toBe(100);
    expect(m.fps).toBe(59.9);
    expect(m.histogram.edgesMs).toEqual([...HIST_EDGES_MS]);
    expect(m.histogram.counts.reduce((a, b) => a + b, 0)).toBe(100);
    // (16.7 ms in [11.4, 17.2), 33.3 in [25.5, 34), 100 in [100, 200))
    expect(m.histogram.counts[2]).toBe(90);
    expect(m.histogram.counts[5]).toBe(9);
    expect(m.histogram.counts[10]).toBe(1);
    expect(m.disturbed).toBe(false);
  });

  test("measureFrames: a 60 Hz page drawing every other frame reads 30 images/s; a pause is said", async () => {
    const m = await measureFrames(5, fakeProbe(60, 2), () => 0);
    expect(m.fps).toBeCloseTo(30, 0);
    expect(m.medianMs).toBeCloseTo(33.3, 0);
    expect(m.disturbed).toBe(false);
    expect(m.envs).toEqual(["E-RELIEF"]);
    // (positive: a paused second and a hidden one, each frame counted by its reason)
    const d = await measureFrames(
      5,
      fakeProbe(60, 1, (i) => (i > 60 && i <= 120 ? "paused" : i > 200 && i <= 230 ? "hidden" : null)),
      () => 3,
    );
    expect(d.disturbed).toBe(true);
    expect(d.reasons).toEqual({ paused: 60, hidden: 30 });
    expect(d.compilesDuring).toBe(3);
  });
});

describe("EW4: the sheet", () => {
  test("its content: the fingerprint, the class proposed for an unknown machine, the settings, the measure, the compiles", async () => {
    const a = new MachineSheetAction(fakeHost(WINDOWS_4050));
    const s = await a.run(4);
    expect(s.format).toBe(SHEET_FORMAT);
    expect(s.version).toBe(1);
    expect(s.build).toBe("630bd50a3");
    expect(s.date).toBe("2026-12-16T10:00:00.000Z");
    expect(s.fingerprint).toEqual(WINDOWS_4050);
    expect(s.tier).toEqual({ level: 2, label: "nvidia · lovelace · 8 GB" });
    expect(s.class).toEqual({ id: "volunteer-nvidia-16c", label: "volunteer-nvidia-16c", floorFps: 30, aimFps: 60, recognised: false });
    expect(s.env).toBe("E-RELIEF");
    expect(s.settings).toEqual({
      quality: "game",
      dynamicResolution: true,
      realtimeSubsampling: "auto",
      pixelRatio: 1,
      realtimeBudget: 16,
    });
    expect(s.budgetMs).toBe(15);
    expect(s.measure?.seconds).toBe(4);
    expect(s.measure?.fps).toBeCloseTo(60, 0);
    expect(s.compiles.count).toBe(2);
    expect(s.compiles.list[0]).toEqual({ pipeline: "main", key: 7, seconds: 12.35, ok: true, cached: false, beforeFirstImage: true });
    expect(a.state().last).toEqual(s);
    expect(sheetFileName(s)).toBe("kerr-machine-sheet-2026-12-16-10-00-00.json");
  });

  test("one measure at a time, the bounds kept, the delivery called when asked", async () => {
    const a = new MachineSheetAction(fakeHost(WINDOWS_4050));
    const delivered: string[] = [];
    a.deliver = async (s) => {
      delivered.push(s.date);
      return { file: sheetFileName(s), downloaded: true, copied: false };
    };
    const p1 = a.run(1, { deliver: true });
    const p2 = a.run(30, { deliver: true });
    expect(p1).toBe(p2);
    expect(a.state().running).toBe(true);
    const s = await p1;
    expect(s.measure?.seconds).toBe(3);
    expect(delivered).toHaveLength(1);
    expect(a.state()).toMatchObject({ running: false, delivered: { downloaded: true, copied: false } });
    // (no delivery when not asked: __bh's own)
    await a.run(3);
    expect(delivered).toHaveLength(1);
    expect(a.state().delivered).toBeNull();
  });

  test("negative witness: no personal field ever goes through — a host name, a user, a path injected are dropped and said", async () => {
    const clean = await new MachineSheetAction(fakeHost(WINDOWS_4050)).run(3);
    // (the clean sheet passes whole: nothing dropped)
    expect(cleanSheet(clean).dropped).toEqual([]);
    const dirty = JSON.parse(JSON.stringify(clean));
    dirty.hostname = "SAM-GAMING-PC";
    dirty.fingerprint.userName = "sam";
    dirty.settings.ip = "192.168.1.12";
    dirty.compiles.list[0].path = "C:\\Users\\sam\\AppData";
    dirty.measure.location = { lat: 43.1, lon: 6.2 };
    dirty.measure.reasons["C:\\Users\\sam"] = 3;
    const { sheet, dropped } = cleanSheet(dirty);
    expect(dropped.sort()).toEqual(["compiles.list.0.path", "fingerprint.userName", "hostname", "measure.location", "settings.ip"]);
    const text = JSON.stringify(sheet);
    for (const leak of ["SAM-GAMING-PC", 'sam"', "192.168", "Users", "43.1"]) expect(text).not.toContain(leak);
    expect(sheet).toEqual(clean);
  });

  test("another format, a newer version: refused", () => {
    expect(() => cleanSheet({ format: "kerr-gr-settings", version: 1 })).toThrow(/not a machine sheet/);
    expect(() => cleanSheet({ format: SHEET_FORMAT, version: 2 })).toThrow(/version 2/);
    expect(() => cleanSheet(null)).toThrow(/not a machine sheet/);
  });

  test("judged: recognised (the M1 Max) or proposed, the floor held or not", async () => {
    const mac = await new MachineSheetAction(fakeHost(M1MAX, fakeProbe(60, 1))).run(3);
    const jm = judgeSheet(mac);
    expect(jm.recognised?.id).toBe("m1max");
    expect(jm.proposed).toBeNull();
    expect(jm.floorHeld).toBe(true);
    const slow = await new MachineSheetAction(fakeHost(WINDOWS_4050, fakeProbe(60, 3))).run(3);
    const js = judgeSheet(slow);
    expect(js.recognised).toBeNull();
    expect(js.proposed?.id).toBe(volunteerId(WINDOWS_4050));
    // (20 images/s under the proposal's floor of 30)
    expect(js.floorHeld).toBe(false);
    expect(js.lines.join("\n")).toMatch(/NOT held/);
  });

  test("browserOf: the platform and the engine's major version, no full user agent", () => {
    const ua = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.7499.40 Safari/537.36";
    expect(browserOf({ userAgent: ua })).toEqual({ platform: "Windows", engine: "Chrome 143" });
    expect(
      browserOf({
        userAgent: ua,
        userAgentData: {
          platform: "Windows",
          brands: [
            { brand: "Not_A Brand", version: "8" },
            { brand: "Google Chrome", version: "143" },
          ],
        },
      }),
    ).toEqual({ platform: "Windows", engine: "Google Chrome 143" });
  });
});

describe("EW4: the other ways in", () => {
  const dir = mkdtempSync(join(tmpdir(), "machine-sheet-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  test("the machine kit reads a volunteer's sheet (--sheet): class proposed, floor judged, injected fields dropped", async () => {
    const s = JSON.parse(JSON.stringify(await new MachineSheetAction(fakeHost(WINDOWS_4050, fakeProbe(60, 2))).run(3)));
    s.hostname = "SAM-GAMING-PC";
    const file = join(dir, "kerr-machine-sheet.json");
    writeFileSync(file, JSON.stringify(s));
    const p = Bun.spawnSync([process.execPath, "scripts/machine-kit.ts", "--sheet", file], { cwd: join(import.meta.dir, "..") });
    const out = p.stdout.toString();
    expect(p.exitCode).toBe(0);
    expect(out).toContain("a volunteer's machine sheet");
    expect(out).toContain("dropped (not in the sheet's schema): hostname");
    expect(out).toContain("proposed: volunteer-nvidia-16c");
    expect(out).toContain('id: "volunteer-nvidia-16c"');
    expect(out).toMatch(/floor 30 images\/s: held/);
    expect(out).not.toContain("SAM-GAMING-PC");
  });

  test("TARS's machine_sheet calls the same action (make: measured and delivered; status; read)", async () => {
    const { gameTools } = await import("../src/ai/game-tools");
    const calls: string[] = [];
    const action = new MachineSheetAction(fakeHost(WINDOWS_4050));
    action.deliver = async (s) => ({ file: sheetFileName(s), downloaded: true, copied: true });
    const spy = {
      run: (sec?: number, o?: { deliver?: boolean }) => {
        calls.push(`run ${sec} ${o?.deliver}`);
        return action.run(sec, o);
      },
      state: () => action.state(),
      sheet: () => action.sheet(),
    };
    const host = {
      settings: {},
      camera: {},
      tools: {},
      log: () => [],
      machineSheet: spy,
    } as unknown as import("../src/ai/game-tools").GameHost;
    const tool = gameTools(host).find((t) => t.name === "machine_sheet")!;
    expect(tool).toBeDefined();
    const run = (a: Record<string, unknown>) => tool.run(a, new AbortController().signal) as Promise<Record<string, unknown>>;
    const made = await run({ action: "make", seconds: 3 });
    expect(calls).toEqual(["run 3 true"]);
    expect(made).toMatchObject({ class: { id: "volunteer-nvidia-16c" }, delivered: { downloaded: true, copied: true } });
    expect((made.measure as { fps: number }).fps).toBeCloseTo(60, 0);
    expect(await run({ action: "status" })).toMatchObject({ running: false, last: { env: "E-RELIEF" } });
    expect(await run({ action: "read" })).toMatchObject({ class: { recognised: false } });
    // none in the page: said
    const none = gameTools({
      settings: {},
      camera: {},
      tools: {},
      log: () => [],
    } as unknown as import("../src/ai/game-tools").GameHost).find((t) => t.name === "machine_sheet")!;
    await expect(Promise.resolve(none.run({ action: "status" }, new AbortController().signal))).rejects.toThrow(/no machine sheet/);
  });
});
