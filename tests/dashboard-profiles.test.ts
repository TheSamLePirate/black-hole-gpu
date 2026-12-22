import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { profilesSnapshot } from "../scripts/dashboard/profiles";
import { MACHINE_CLASSES } from "../src/quality/profiles";
import { PROFILES } from "../src/quality/profiles-data";

// The dashboard's « Profils » view (PLAN-REGLAGES-MACHINES RM13): each machine class, its profiles, the latest play of D's big e2e and
// the nights — read from the repository's files. Witnesses on a folder of our own: the latest sheet taken, the nights in order; an empty
// folder gives no play and no night (not an error).

test("each class with its profiles; the latest play and the nights read from the folder", () => {
  const dir = mkdtempSync(join(tmpdir(), "dash-profiles-"));
  mkdirSync(join(dir, "profils"));
  const sheet = (at: string, fps: number) =>
    JSON.stringify({ at, commit: "c", envs: [{ id: "orbit", env: "E-ORB", holds: true, missing: [], play: { fps, ivP95: 30 } }] });
  writeFileSync(join(dir, "profils", "kerr-mini-2026-12-14.json"), sheet("2026-12-14T00:00:00Z", 40));
  writeFileSync(join(dir, "profils", "kerr-mini-2026-12-15.json"), sheet("2026-12-15T00:00:00Z", 55));
  writeFileSync(
    join(dir, "nightly-profiles.jsonl"),
    `${JSON.stringify({ at: "a", commit: "c", host: "m", env: "orbit", seen: "E-ORB", fps: 60, ivP95: 30, holds: true })}\n`,
  );
  const s = profilesSnapshot(dir);
  expect(s.machines.map((m) => m.id)).toEqual(MACHINE_CLASSES.map((c) => c.id));
  const mini = s.machines.find((m) => m.id === "kerr-mini")!;
  expect(mini.profiles.length).toBe(PROFILES.filter((p) => p.machine === "kerr-mini").length);
  expect(mini.played?.envs[0]?.fps).toBe(55);
  expect(s.machines.find((m) => m.id === "m1max")!.played).toBeNull();
  expect(s.nights).toHaveLength(1);
  expect(profilesSnapshot(mkdtempSync(join(tmpdir(), "dash-empty-")))).toMatchObject({ nights: [] });
});

test("the repository's own: both Macs played, the nights fetched", () => {
  const s = profilesSnapshot();
  // (the classes measured — the lab's Macs —, not the estimated ones: EW1's Windows class, 17 Dec 2026, has no machine to play)
  const estimated = new Set(MACHINE_CLASSES.filter((c) => c.estimated).map((c) => c.id));
  expect(estimated.has("windows-small")).toBe(true);
  // (louis-pc, 22 Dec 2026: measured — its kit's sheet —, its profiles not played against the floor yet)
  const notPlayed = new Set(["louis-pc"]);
  for (const m of s.machines) {
    if (estimated.has(m.id) || notPlayed.has(m.id)) expect(m.played).toBeNull();
    else expect(m.played?.envs.length ?? 0).toBeGreaterThan(0);
  }
  expect(s.machines.filter((m) => !estimated.has(m.id)).map((m) => m.id)).toEqual(["m1max", "kerr-mini", "louis-pc"]);
  expect(s.nights.length).toBeGreaterThan(0);
});
