import { expect, test } from "bun:test";
import { readRun } from "../scripts/ipad-runs";

// The iPad's runs register (Sam, 10 Dec 2026): a run's log read into its outcome. Positive witnesses: a loss, a pass, a flight's
// lowest height; negative: a run not on the iPad is not counted, the placing's height is not a flight's.

const e2e = (extra: object = {}) => ({
  cmd: "env E2E=1 E2E_DEVICE=ipad E2E_URL=https://x/ bun test tests/e2e/a320-klax-landing.e2e.test.ts",
  commit: "abcdef1234",
  state: "done",
  created: Date.UTC(2026, 11, 10, 0, 0),
  ended: Date.UTC(2026, 11, 10, 0, 5),
  ...extra,
});

test("a GPU process killed: lost, its step, the start's memory, the peaks (positive)", () => {
  const log = [
    "ipad: start: 4097 MiB available (est.), 1643 free, 243 compressed — 4300 wanted",
    "  placed 899 m over the ground (relief z 17)",
    "  ▶ a320-klax-landing #1/1 · Étape 3/3 · held until the data and the kernels are in · mini",
    "ipad: MEM 92 s: GPU process 387 MiB · page 2588 MiB (2588+10+8) · 2139 MiB available",
    "ipad: SYSLOG Dec 10 00:37:42 kernel[0] <Notice>: memorystatus: killing process 14273 [com.apple.WebKit.GPU] in high band FOREGROUND (100) - memorystatus_available_pages: 58336",
    "error: the iPad's GPU process was killed (jetsam, the device's memory)",
    "(fail) an A320 lands",
  ].join("\n");
  const r = readRun("20261210-002907-ipad-a320-klax10", e2e({ exit: 1 }), log)!;
  expect(r.outcome).toBe("lost-gpu");
  expect(r.stage).toBe("3/3 · held until the data and the kernels are in");
  expect(r.startAvailMiB).toBe(4097);
  expect(r.pagePeakMiB).toBe(2588);
  expect(r.gpuPeakMiB).toBe(387);
  expect(r.jetsamLeastMiB).toBe(912);
  expect(r.test).toBe("a320-klax-landing");
  expect(r.durationS).toBe(300);
  // (the placing's 899 m is not a flight's sample)
  expect(r.lowestAglM).toBeNull();
});

test("a pass, a flight's lowest height; cancelled; the memory not back (positive)", () => {
  const flown =
    "  ▶ x · Étape 5/5 · the approach and the landing, real time · m\n  2 s LAND · 230 m over the ground · 140 kt\n  9 s FLARE · 2 m over the ground · 130 kt\n(pass) lands";
  const r = readRun("a", e2e({ exit: 0 }), flown)!;
  expect(r.outcome).toBe("pass");
  expect(r.lowestAglM).toBe(2);
  expect(readRun("b", e2e({ exit: 143 }), "")!.outcome).toBe("cancelled");
  expect(readRun("c", e2e({ exit: 1 }), "error: the iPad's memory not back: 3236 MiB available (est.)")!.outcome).toBe("memory-not-back");
  expect(readRun("d", e2e({ state: "running", exit: undefined }), "")!.outcome).toBe("running");
});

test("a run not on the iPad: not counted (negative)", () => {
  expect(readRun("e", { cmd: "bun test tests/e2e/a320-klax-landing.e2e.test.ts", state: "done", exit: 0 }, "(pass) x")).toBeNull();
  const diag = readRun("f", { cmd: "bun scripts/ipad.ts diag --direct --scene game:artemis", state: "done", exit: 0 }, "")!;
  expect(diag.kind).toBe("diag");
  expect(diag.outcome).toBe("held");
});
