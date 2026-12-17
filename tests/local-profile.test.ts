import { describe, expect, test } from "bun:test";
import { LocalProfileAction } from "../src/bench/local-action";
import type { BenchReport } from "../src/bench/report";
import { cleanLocal, fromProposal, type LocalProfile, matches } from "../src/quality/local-profile";
import { MachineNow } from "../src/quality/machine";
import type { MachineFingerprint, Profile } from "../src/quality/profiles";

// The Kerr Bench's « Apply » (quality/local-profile.ts, bench/local-action.ts, quality/machine.ts): the profiles drawn from this
// machine's costs kept for this machine alone — another machine does not take them —, precision only (a content knob or an unknown key
// slipped into the storage is dropped), taken by the machine's state in each environment in place of the lab's class, and « Remove »
// gives the lab's back. What it learns: passing, Apply and Remove are whole and reversible; failing, which step leaks.

const fp: MachineFingerprint = {
  vendor: "apple",
  architecture: "metal-3",
  description: "",
  cores: 10,
  memoryGB: 8,
  screen: [1512, 982],
  dpr: 2,
  refreshMs: 16.67,
};
const prof = (env: Profile["env"], settings: Record<string, unknown>): Profile => ({
  machine: "x",
  env,
  settings: settings as Profile["settings"],
  p95: 40,
  p95Estimated: 28,
  governorsMs: 0,
  source: "test",
});
const proposal = {
  classId: "volunteer-apple-10c",
  floorFps: 30,
  aimFps: 60,
  profiles: [prof("E-HAUT", { realtimeBudget: 17, pixelRatio: 0.75 }), prof("E-ESP", { realtimeBudget: 17, farFieldLut: true })],
};

describe("the profile applied from the bench", () => {
  test("kept for this machine alone, precision only", () => {
    const lp = fromProposal(fp, proposal, "This machine", "Kerr Bench abc", new Date("2026-12-17T22:00:00Z"))!;
    expect(lp.profiles.length).toBe(2);
    expect(matches(lp, fp)).toBe(true);
    expect(matches(lp, { ...fp, dpr: 1 })).toBe(false);
    expect(matches(lp, { ...fp, cores: 8 })).toBe(false);
    // (a content knob, a look and an unknown key slipped into the storage: dropped)
    const raw = JSON.parse(JSON.stringify(lp)) as LocalProfile;
    (raw.profiles[0]!.settings as Record<string, unknown>).earthBuildings = false;
    (raw.profiles[0]!.settings as Record<string, unknown>).exposure = 3;
    (raw.profiles[0]!.settings as Record<string, unknown>).hostname = "sams-mac";
    const back = cleanLocal(raw)!;
    expect(back.profiles[0]!.settings).toEqual({ realtimeBudget: 17, pixelRatio: 0.75 });
    expect(cleanLocal({ format: "other" })).toBeNull();
    expect(cleanLocal({ ...raw, version: 2 })).toBeNull();
  });

  test("the machine's state takes it in each environment, and gives the lab's back once removed", () => {
    const m = new MachineNow();
    const adapter = { vendor: "apple", architecture: "metal-3", description: "" };
    // (stubbing navigator/screen as the machine reads them)
    const g = globalThis as unknown as Record<string, unknown>;
    const saved = { navigator: g.navigator, screen: g.screen, dpr: g.devicePixelRatio };
    g.navigator = { hardwareConcurrency: 10, deviceMemory: 8, platform: "MacIntel" };
    g.screen = { width: 1512, height: 982 };
    g.devicePixelRatio = 2;
    try {
      const before = m.update(adapter, 16.67, "E-HAUT");
      const lab = m.state.class?.id ?? null;
      m.setLocal(fromProposal(fp, proposal, "This machine", "Kerr Bench abc"));
      const p = m.update(adapter, 16.67, "E-HAUT");
      expect(m.state.local).toBe(true);
      expect(m.state.class!.id).toBe("volunteer-apple-10c");
      expect(p!.settings).toEqual({ realtimeBudget: 17, pixelRatio: 0.75 });
      // (the same object while nothing changes: the caller tells a new profile by identity)
      expect(m.update(adapter, 16.67, "E-HAUT")).toBe(p);
      expect(m.update(adapter, 16.67, "E-ESP")!.settings).toEqual({ realtimeBudget: 17, farFieldLut: true });
      // (an environment it did not measure: its budget alone)
      expect(m.update(adapter, 16.67, "E-MER")!.settings).toEqual({ realtimeBudget: 17 });
      m.setLocal(null);
      m.update(adapter, 16.67, "E-HAUT");
      expect(m.state.local).toBe(false);
      expect(m.state.class?.id ?? null).toBe(lab);
      expect(before === null || typeof before === "object").toBe(true);
    } finally {
      g.navigator = saved.navigator;
      g.screen = saved.screen;
      g.devicePixelRatio = saved.dpr;
    }
  });

  test("the action: Apply needs a complete run's proposal on a known machine; Remove gives it back", () => {
    let stored: LocalProfile | null = null;
    let report: BenchReport | null = null;
    let known: MachineFingerprint | null = fp;
    const a = new LocalProfileAction({
      report: () => report,
      fingerprint: () => known,
      stored: () => stored,
      store: (lp) => {
        stored = lp;
      },
      now: () => new Date("2026-12-17T22:00:00Z"),
    });
    expect(a.state()).toMatchObject({ applied: null, canApply: false, why: "no Kerr Bench run in this page" });
    report = { depth: "standard", proposed: null } as unknown as BenchReport;
    expect(a.state().why).toMatch(/only the complete run/);
    expect(() => a.apply()).toThrow(/nothing to apply/);
    report = {
      depth: "complete",
      proposed: proposal,
      runId: "abcdef0123",
      date: "2026-12-17T21:00:00Z",
      class: { recognised: false },
    } as unknown as BenchReport;
    known = null;
    expect(a.state().why).toMatch(/not known yet/);
    known = fp;
    const s = a.apply();
    expect(s.applied).toMatchObject({
      classId: "volunteer-apple-10c",
      envs: ["E-HAUT", "E-ESP"],
      source: "Kerr Bench abcdef01 2026-12-17",
    });
    expect(a.clear().applied).toBeNull();
    expect(stored).toBeNull();
  });
});
