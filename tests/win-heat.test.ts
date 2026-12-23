// The Windows PC's heat guard (scripts/lib/win-heat.ts): the sampler's lines read as they come from louis-pc, a throttle and a limit
// seen (positive witnesses), a spike and a laptop at its power cap left alone (negative ones), nothing read never taken for cold.
import { describe, expect, test } from "bun:test";
import { dirname, join } from "node:path";
import { RUNNER_FILES } from "../scripts/lib/lab-hosts";
import { brief } from "../scripts/lib/thermal";
import {
  CPU_STOP_C,
  cool,
  GPU_STOP_C,
  HeatGuard,
  linesOf,
  parseHeat,
  STOP_AFTER,
  snapshotOf,
  throttled,
  type WinHeat,
} from "../scripts/lib/win-heat";

// (louis-pc under an e2e, 23 Dec 2026: the GPU at its software power cap, 0x4)
const LINE = "HEAT;1798050900597;3632;100;0;113;100;31300;82, 41.06, 2055, 3105, 72, 0x0000000000000004";
const base = parseHeat(LINE)!;
const run = (g: HeatGuard, hs: Partial<WinHeat>[]) => hs.map((h) => g.add({ ...base, ...h }).level);

describe("the sampler's line", () => {
  test("a real one", () => {
    expect(base).toEqual({
      t: 1798050900597,
      cpuC: 90.1,
      passive: 100,
      why: 0,
      perf: 113,
      limit: 100,
      cpuW: 31.3,
      gpuC: 82,
      gpuW: 41.06,
      gpuMHz: 2055,
      gpuMaxMHz: 3105,
      gpuUtil: 72,
      gpuWhy: 4,
    });
  });
  test("another line is none; a sensor silent is null, not cold", () => {
    expect(parseHeat("#< CLIXML")).toBeNull();
    const h = parseHeat("HEAT;1798050900597;;;;;;;")!;
    expect([h.cpuC, h.gpuC, h.cpuW]).toEqual([null, null, null]);
    expect(cool(h)).toBe(false);
  });
  test("lines cut across chunks", async () => {
    async function* chunks() {
      yield LINE.slice(0, 30);
      yield `${LINE.slice(30)}\r\nHE`;
      yield LINE.slice(2);
    }
    const got: string[] = [];
    for await (const l of linesOf(chunks())) got.push(l);
    expect(got).toEqual([LINE, LINE]);
  });
});

describe("the guard", () => {
  test("a job is ended by a throttle that lasts — each of its signs", () => {
    for (const sign of [{ passive: 80 }, { why: 1 }, { limit: 70 }, { gpuWhy: 0x20 }, { gpuWhy: 0x40 }, { gpuWhy: 0x08 }]) {
      expect(throttled({ ...base, ...sign })).not.toBeNull();
      const l = run(new HeatGuard(), Array(STOP_AFTER).fill(sign));
      expect(l.slice(0, -1).every((x) => x === "hot")).toBe(true);
      expect(l.at(-1)).toBe("stop");
    }
  });
  test("… and by a temperature at its limit", () => {
    expect(run(new HeatGuard(), Array(STOP_AFTER).fill({ cpuC: CPU_STOP_C })).at(-1)).toBe("stop");
    expect(run(new HeatGuard(), Array(STOP_AFTER).fill({ gpuC: GPU_STOP_C })).at(-1)).toBe("stop");
  });
  test("a run may lower the limit, never raise it", () => {
    expect(run(new HeatGuard(85), Array(STOP_AFTER).fill({ cpuC: 86 })).at(-1)).toBe("stop");
    expect(run(new HeatGuard(120), Array(STOP_AFTER).fill({ cpuC: CPU_STOP_C })).at(-1)).toBe("stop");
  });
  test("a spike does not end it, nor the GPU's power cap", () => {
    const g = new HeatGuard();
    const l = run(g, [{ cpuC: 97 }, { cpuC: 97 }, { cpuC: 91 }, { cpuC: 97 }, { cpuC: 90 }, {}]);
    expect(l).toEqual(["hot", "hot", "ok", "hot", "ok", "ok"]);
    expect(g.throttledN).toBe(0);
    expect(g.summary()).toContain("never throttled (6 samples)");
  });
  test("a cold GPU's thermal flag is not heat — louis-pc's own, idle at 49 °C", () => {
    const idle = parseHeat("HEAT;1798051440000;3312;100;0;53;100;6700;49, 8.73, 1470, 3105, 0, 0x0000000000000024")!;
    expect(throttled(idle)).toBeNull();
    expect(cool(idle)).toBe(true);
    expect(run(new HeatGuard(), Array(9).fill(idle))).toEqual(Array(9).fill("ok"));
  });
  test("blind, it does not pretend to guard", () => {
    expect(run(new HeatGuard(), Array(2 * STOP_AFTER).fill({ cpuC: null, gpuC: null })).at(-1)).toBe("stop");
  });
});

test("the PC is sent every file its runner imports", async () => {
  const seen = new Set<string>();
  const visit = async (f: string) => {
    if (seen.has(f)) return;
    seen.add(f);
    for (const m of (await Bun.file(f).text()).matchAll(/from "(\.[^"]+)"/g)) await visit(join(dirname(f), `${m[1]}.ts`));
  };
  await visit("scripts/remote-runner.ts");
  expect([...seen].sort()).toEqual([...RUNNER_FILES].sort());
});

test("the lab's tools read it as a Mac's", () => {
  const b = brief(snapshotOf(base), base.t + 1000, "louis-pc");
  expect(b).toMatchObject({
    host: "louis-pc",
    pressure: "Nominal",
    cpuTempC: 90.1,
    gpuTempC: 82,
    gpuMHz: 2055,
    gpuMaxMHz: 3105,
    gpuW: 41.1,
    ageS: 1,
  });
  expect(brief(snapshotOf({ ...base, passive: 80 })).pressure).toBe("Heavy");
});
