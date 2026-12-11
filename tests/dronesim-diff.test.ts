// PLAN-DRONE-SIM-AAA DS6c: a Betaflight CLI `diff` read into the drone's settings and written from them (src/drone/bf-diff.ts),
// and the player's profiles kept, exported and imported (src/drone/profiles.ts). The diffs: hand-written ones for each rule, and a
// real `diff all` printed by Betaflight's own SITL (e1187fde5, off the repository: only its output here) after its settings were
// set by its CLI — tests/fixtures/dronesim/betaflight-diff-all.txt.
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { readDiff, writeDiff } from "../src/drone/bf-diff";
import {
  checkTuning,
  deleteProfile,
  exportProfiles,
  importProfiles,
  PROFILES_KEY,
  type ProfileStore,
  profileName,
  readProfiles,
  saveProfile,
} from "../src/drone/profiles";
import { type DroneTuning, TUNING_DEFAULTS, TUNING_NUMBERS } from "../src/drone/tuning";

const fresh = (): DroneTuning => ({ ...TUNING_DEFAULTS });

describe("a Betaflight diff read", () => {
  test("a plain diff (the active profiles only): its rates, PIDs, filters and loop taken; the rest Betaflight's defaults", () => {
    const r = readDiff(
      [
        "# diff",
        "",
        "# version",
        "# Betaflight / STM32F7X2 (S7X2) 4.5.1 Nov 12 2024 / 13:08:54 (77d01ba3b) MSP API: 1.46",
        "board_name SPEEDYBEEF7V3",
        "# master",
        "set gyro_lpf1_dyn_min_hz = 300",
        "set pid_process_denom = 2",
        "# profile 0",
        "set p_roll = 52",
        "set d_roll = 38",
        "set f_pitch = 140",
        "set angle_limit = 45",
        "# rateprofile 0",
        "set rates_type = ACTUAL",
        "set roll_rc_rate = 12",
        "set roll_srate = 85",
        "set roll_expo = 35",
        "set thr_expo = 30",
      ].join("\n"),
    );
    expect(r.version).toMatch(/^Betaflight \/ STM32F7X2/);
    expect(r.tuning).toMatchObject({
      droneGyroLpfHz: 300,
      droneLoopKhz: "4",
      droneRollP: 52,
      droneRollD: 38,
      dronePitchF: 140,
      droneAngleLimit: 45,
      droneRatesType: "actual",
      droneRollRcRate: 12,
      droneRollRate: 85,
      droneRollExpo: 35,
      droneThrExpo: 30,
    });
    expect(r.taken.sort()).toEqual(
      [
        "droneGyroLpfHz",
        "droneLoopKhz",
        "droneRollP",
        "droneRollD",
        "dronePitchF",
        "droneAngleLimit",
        "droneRatesType",
        "droneRollRcRate",
        "droneRollRate",
        "droneRollExpo",
        "droneThrExpo",
      ].sort(),
    );
    expect([r.unknown, r.clamped, r.rejected]).toEqual([[], [], []]);
    // (silent: Betaflight's defaults)
    expect(r.tuning.dronePitchP).toBe(TUNING_DEFAULTS.dronePitchP);
  });
  test("diff all: every profile listed, the active ones those selected at its end", () => {
    const r = readDiff(
      [
        "profile 0",
        "set p_roll = 40",
        "profile 1",
        "set p_roll = 61",
        "profile 2",
        "set p_roll = 70",
        "rateprofile 0",
        "set roll_srate = 50",
        "rateprofile 2",
        "set roll_srate = 99",
        "# restore original profile selection",
        "profile 1",
        "rateprofile 2",
      ].join("\n"),
    );
    expect([r.pidProfile, r.rateProfile]).toEqual([1, 2]);
    expect([r.tuning.droneRollP, r.tuning.droneRollRate]).toEqual([61, 99]);
  });
  test("what the diff does not name is Betaflight's default; the airframe and camera (not Betaflight's) kept", () => {
    const base = fresh();
    base.droneRollP = 99;
    base.droneDryMassG = 500;
    base.droneFov = 130;
    base.droneRatesType = "kiss";
    const r = readDiff("set d_roll = 40", base);
    expect(r.tuning.droneRollP).toBe(TUNING_DEFAULTS.droneRollP);
    expect(r.tuning.droneRatesType).toBe("actual");
    expect([r.tuning.droneDryMassG, r.tuning.droneFov]).toEqual([500, 130]);
  });
  test("each line it cannot take said: a setting the game does not model, a value clamped, a line not understood — the board's commands not", () => {
    const r = readDiff(
      [
        "feature -AIRMODE",
        "serial 2 64 115200 57600 0 115200",
        "aux 0 0 0 1800 2100 0 0",
        "set vtx_band = 5",
        "set p_roll = 300",
        "set angle_limit = 5",
        "set i_roll = lots",
        "set rates_type = WOBBLY",
        "set pid_process_denom = 4",
        "frobnicate everything",
      ].join("\n"),
    );
    expect(r.unknown).toEqual(["vtx_band"]);
    expect(r.clamped).toEqual(["p_roll = 300 → 250", "angle_limit = 5 → 10", "pid_process_denom = 4 → 2 (4 kHz, the game's slowest loop)"]);
    expect(r.rejected).toEqual(["frobnicate everything", "set i_roll = lots", "set rates_type = WOBBLY"]);
    expect([r.tuning.droneRollP, r.tuning.droneAngleLimit, r.tuning.droneLoopKhz]).toEqual([250, 10, "4"]);
  });
  test("its sections: `# master` takes back the master section; a battery profile's settings kept apart; a bad section number refused", () => {
    // (`# master` after a profile: the next set is the master's — a gyro filter taken although profile 1 is not active)
    const m = readDiff(["profile 1", "set p_roll = 50", "# master", "set gyro_lpf1_dyn_min_hz = 300", "profile 0"].join("\n"));
    expect(m.tuning.droneGyroLpfHz).toBe(300);
    expect(m.tuning.droneRollP).toBe(TUNING_DEFAULTS.droneRollP);
    // (a comment is not `# master`: the inactive profile's set stays there)
    const c = readDiff(["profile 1", "# a note", "set p_roll = 50", "profile 0"].join("\n"));
    expect(c.tuning.droneRollP).toBe(TUNING_DEFAULTS.droneRollP);
    // (a battery profile's sets: neither the rate profile's nor the master's, said not modelled)
    const b = readDiff(["rateprofile 0", "set roll_rc_rate = 10", "battery_profile 0", "set roll_rc_rate = 20"].join("\n"));
    expect(b.tuning.droneRollRcRate).toBe(10);
    expect(b.unknown).toEqual(["roll_rc_rate"]);
    // (a section without a number, a set without its `=`: refused and said, nothing taken from them)
    const bad = readDiff(["profile x", "set p_roll = 50", "set = 3", "rateprofile -1"].join("\n"));
    expect(bad.rejected).toEqual(["profile x", "set = 3", "rateprofile -1"]);
    expect(bad.pidProfile).toBe(0);
    // (a loop the diff is silent on: Betaflight's 8 kHz, whatever the game had; a denominator below 1 refused)
    const base = fresh();
    base.droneLoopKhz = "4";
    expect(readDiff("set p_roll = 50", base).tuning.droneLoopKhz).toBe("8");
    const z = readDiff("set pid_process_denom = 0", base);
    expect(z.rejected).toEqual(["set pid_process_denom = 0"]);
    expect(z.tuning.droneLoopKhz).toBe("8");
    // (a denominator of 1 — 8 kHz — taken, not refused)
    const one = readDiff("set pid_process_denom = 1", base);
    expect([one.rejected, one.taken, one.tuning.droneLoopKhz]).toEqual([[], ["droneLoopKhz"], "8"]);
  });
  test("written: Betaflight's sections in its order (master, profile 0, rateprofile 0), the airframe as comments", () => {
    const t = fresh();
    t.droneGyroLpfHz = 300;
    t.droneRollP = 50;
    t.droneRollRate = 85;
    t.droneDryMassG = 520;
    const lines = writeDiff(t).split("\n");
    const at = (s: string) => lines.indexOf(s);
    expect(at("# master")).toBeGreaterThan(-1);
    expect(at("set gyro_lpf1_dyn_min_hz = 300")).toBeGreaterThan(at("# master"));
    expect(at("profile 0")).toBeGreaterThan(at("set gyro_lpf1_dyn_min_hz = 300"));
    expect(at("set p_roll = 50")).toBeGreaterThan(at("profile 0"));
    expect(at("rateprofile 0")).toBeGreaterThan(at("set p_roll = 50"));
    expect(at("set roll_srate = 85")).toBeGreaterThan(at("rateprofile 0"));
    expect(lines).toContain("# droneDryMassG = 520");
    expect(lines).toContain("# the airframe (not Betaflight's settings: the game's)");
    expect(lines.filter((l) => l.startsWith("# drone")).length).toBe(TUNING_NUMBERS.filter((x) => !x.bf).length);
  });
  test("written then read: the same settings (each Betaflight setting moved off its default); the defaults write no `set`", () => {
    const t = fresh();
    for (const x of TUNING_NUMBERS) if (x.bf) t[x.key] = x.min + x.step * (x.key.length % 3) === t[x.key] ? x.max : x.min;
    t.droneRatesType = "quick";
    t.droneLoopKhz = "4";
    const back = readDiff(writeDiff(t), t);
    expect(back.rejected).toEqual([]);
    expect(back.unknown).toEqual([]);
    for (const x of TUNING_NUMBERS) expect([x.key, back.tuning[x.key]]).toEqual([x.key, t[x.key]]);
    expect(back.tuning.droneRatesType).toBe("quick");
    expect(back.tuning.droneLoopKhz).toBe("4");
    expect(
      writeDiff(fresh())
        .split("\n")
        .filter((l) => l.startsWith("set ")),
    ).toEqual([]);
  });
});

const FIXTURE = "tests/fixtures/dronesim/betaflight-diff-all.txt";
describe("a real diff all, printed by Betaflight's SITL", () => {
  test.skipIf(!existsSync(FIXTURE))("its rates, PIDs, filters and loop taken as Betaflight set them; nothing rejected", () => {
    const r = readDiff(readFileSync(FIXTURE, "utf8"));
    expect(r.version).toMatch(/^Betaflight \/ SITL/);
    expect(r.rejected).toEqual([]);
    expect(r.clamped).toEqual([]);
    // (what the game does not model: said — its debug mode)
    expect(r.unknown).toEqual(["debug_mode"]);
    // (its profile 1's p_roll 70 not the active one's)
    expect([r.pidProfile, r.rateProfile]).toEqual([0, 0]);
    expect(r.tuning).toMatchObject({
      droneRatesType: "actual",
      droneRollRcRate: 12,
      droneRollRate: 85,
      droneRollExpo: 35,
      dronePitchRcRate: 12,
      dronePitchRate: 85,
      droneYawRate: 60,
      droneThrMid: 45,
      droneThrExpo: 30,
      droneRollP: 52,
      droneRollD: 38,
      dronePitchP: 55,
      dronePitchF: 140,
      droneYawI: 90,
      droneRollDMax: 48,
      droneAngleLimit: 45,
      droneTpaRate: 70,
      droneAntiGravity: 100,
      droneGyroLpfHz: 300,
      droneDtermLpfHz: 90,
    });
  });
});

/** a store in memory */
function memory(): ProfileStore & { m: Map<string, string> } {
  const m = new Map<string, string>();
  return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) };
}

describe("the player's profiles", () => {
  test("kept under a name, read back, replaced, forgotten; names trimmed and bounded", () => {
    const S = memory();
    const a = fresh();
    a.droneRollRate = 90;
    expect(saveProfile(S, "  Freestyle   nerveux ", a)).toBe("Freestyle nerveux");
    expect(saveProfile(S, "   ", a)).toBe(null);
    expect(readProfiles(S).get("Freestyle nerveux")!.droneRollRate).toBe(90);
    a.droneRollRate = 95;
    saveProfile(S, "Freestyle nerveux", a);
    expect(readProfiles(S).size).toBe(1);
    expect(readProfiles(S).get("Freestyle nerveux")!.droneRollRate).toBe(95);
    expect(deleteProfile(S, "Freestyle nerveux")).toBe(true);
    expect(deleteProfile(S, "Freestyle nerveux")).toBe(false);
    expect(profileName("x".repeat(80))!.length).toBe(40);
  });
  test("a stored profile broken, out of range or unknown: repaired on reading, a broken store read as none", () => {
    const S = memory();
    S.setItem(PROFILES_KEY, JSON.stringify({ v: 1, profiles: { ok: { droneRollP: 300, droneRatesType: "wobbly", junk: 1 }, bad: 7 } }));
    const p = readProfiles(S);
    expect([...p.keys()]).toEqual(["ok"]);
    expect(p.get("ok")!.droneRollP).toBe(250);
    expect(p.get("ok")!.droneRatesType).toBe("actual");
    expect(checkTuning({ droneRollP: 300, junk: 1 })!.fixed).toEqual(expect.arrayContaining(["droneRollP", "junk", "droneRatesType"]));
    expect(checkTuning(null)).toBe(null);
    // (each kept value taken as it is; a wrong loop or a value not a number repaired and said)
    const all = { ...fresh(), droneRatesType: "kiss", droneLoopKhz: "4", droneRollP: 61 };
    expect(checkTuning(all)).toEqual({ tuning: all as DroneTuning, fixed: [] });
    // (DS7: the drone chosen kept; one not a preset repaired and said)
    expect(checkTuning({ ...fresh(), dronePreset: "photo-250" })!.tuning.dronePreset).toBe("photo-250");
    const blimp = checkTuning({ ...fresh(), dronePreset: "blimp" })!;
    expect([blimp.tuning.dronePreset, blimp.fixed]).toEqual(["fpv5-freestyle", ["dronePreset"]]);
    const w = checkTuning({ ...fresh(), droneLoopKhz: "2", droneRollP: "61" })!;
    expect(w.fixed).toEqual(["droneLoopKhz", "droneRollP"]);
    expect([w.tuning.droneLoopKhz, w.tuning.droneRollP]).toEqual([TUNING_DEFAULTS.droneLoopKhz, TUNING_DEFAULTS.droneRollP]);
    S.setItem(PROFILES_KEY, "{not json");
    expect(readProfiles(S).size).toBe(0);
  });
  test("exported and imported: the same profiles; a file not ours, of a later version or not JSON, refused and said", () => {
    const S = memory();
    const a = fresh();
    a.droneDryMassG = 520;
    saveProfile(S, "A", a);
    saveProfile(S, "B", fresh());
    const text = exportProfiles(S, ["A"]);
    const T = memory();
    expect(importProfiles(T, text)).toEqual({ imported: ["A"], problems: [] });
    expect(readProfiles(T).get("A")).toEqual(readProfiles(S).get("A"));
    expect(importProfiles(T, "{").problems).toEqual(["not JSON"]);
    expect(importProfiles(T, JSON.stringify({ format: "other", v: 1, profiles: {} })).problems).toEqual(["not a drone profiles file"]);
    expect(importProfiles(T, JSON.stringify({ format: "kerr-drone-profiles", v: 9, profiles: {} })).problems).toEqual([
      "version 9 not read",
    ]);
    expect(importProfiles(T, JSON.stringify({ format: "kerr-drone-profiles", v: 1 })).problems).toEqual(["no profiles"]);
    // (a profile repaired on its way in: said)
    const r = importProfiles(T, JSON.stringify({ format: "kerr-drone-profiles", v: 1, profiles: { C: { droneRollP: 999 }, D: "x" } }));
    expect(r.imported).toEqual(["C"]);
    expect(r.problems.some((p) => /^D: not a profile/.test(p))).toBe(true);
    expect(r.problems.some((p) => /^C: .*droneRollP/.test(p))).toBe(true);
  });
});
