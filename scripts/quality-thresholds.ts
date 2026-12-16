#!/usr/bin/env bun
// PLAN-REGLAGES-MACHINES RM4 (Sam's D2, D24, 16 Dec 2026) — Sam's votes calibrate the probes: for each environment and each measure
// (FLIP, 1 − SSIM of the stills), the threshold « a visible difference » that best agrees with the eye — a pair voted « the same »
// should read under it, a pair voted « A better » or « B better » over it —, its agreement, and the pairs where probe and eye disagree
// (written, not hidden: plan §8). The controls (A/A pairs) give the voter's own noise: an A/A voted different is a guess.
//   bun scripts/quality-thresholds.ts            the table; docs/quality/thresholds.json written
//   bun scripts/quality-thresholds.ts --print    the table only
// Reads docs/quality/votes.jsonl (scripts/dashboard/votes.ts appends it); the last vote of a pair counts.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export interface VoteRow {
  session: string;
  pair: string;
  env: string;
  variant: string;
  verdict: "base" | "variant" | "same";
  flip: number;
  ssim: number;
}

export interface Threshold {
  /** the measure's value from which a difference is seen */
  at: number;
  /** the votes it agrees with, of all */
  agree: number;
  of: number;
  /** the pairs it reads wrongly: seen but under, or not seen but over */
  disagree: { pair: string; value: number; seen: boolean }[];
}

/** the threshold on a measure (bigger: more different) that best splits the votes seen from the votes « the same »; ties: the
 *  middle of the widest gap. Null without a vote of each kind. */
export function bestThreshold(rows: { pair: string; value: number; seen: boolean }[]): Threshold | null {
  if (!rows.some((r) => r.seen) || !rows.some((r) => !r.seen)) return null;
  const vals = [...new Set(rows.map((r) => r.value))].sort((a, b) => a - b);
  // (the candidates: between two values, and below the lowest — everything seen)
  const cands = [vals[0]! - 1e-9, ...vals.slice(0, -1).map((v, i) => (v + vals[i + 1]!) / 2), vals.at(-1)! + 1e-9];
  let best: Threshold | null = null;
  for (const t of cands) {
    const disagree = rows.filter((r) => r.value > t !== r.seen);
    const agree = rows.length - disagree.length;
    if (!best || agree > best.agree) best = { at: +t.toFixed(5), agree, of: rows.length, disagree };
  }
  return best;
}

export function calibrate(votes: VoteRow[]) {
  const last = new Map<string, VoteRow>();
  for (const v of votes) last.set(`${v.session}/${v.pair}`, v);
  const all = [...last.values()];
  const controls = all.filter((v) => v.variant.startsWith("aa"));
  const real = all.filter((v) => !v.variant.startsWith("aa"));
  const envs = [...new Set(real.map((v) => v.env))].sort();
  const per = (rows: VoteRow[]) => ({
    flip: bestThreshold(rows.map((r) => ({ pair: r.pair, value: r.flip, seen: r.verdict !== "same" }))),
    ssim: bestThreshold(rows.map((r) => ({ pair: r.pair, value: 1 - r.ssim, seen: r.verdict !== "same" }))),
    votes: rows.length,
    /** the variants voted better than the base (a lighter setting that looks better: a probe's blind spot or a taste) */
    variantBetter: rows.filter((r) => r.verdict === "variant").map((r) => r.pair),
  });
  return {
    votes: all.length,
    controls: { n: controls.length, guessed: controls.filter((v) => v.verdict !== "same").map((v) => v.pair) },
    all: per(real),
    envs: Object.fromEntries(envs.map((e) => [e, per(real.filter((v) => v.env === e))])),
  };
}

if (import.meta.main) {
  const ROOT = join(import.meta.dir, "..");
  const F = join(ROOT, "docs", "quality", "votes.jsonl");
  if (!existsSync(F)) {
    console.log("no votes yet — docs/quality/votes.jsonl (the dashboard's « Votes » view writes it)");
    process.exit(0);
  }
  const votes = readFileSync(F, "utf8")
    .split("\n")
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l) as VoteRow);
  const c = calibrate(votes);
  const line = (name: string, p: ReturnType<typeof calibrate>["all"]) =>
    `${name.padEnd(8)} ${String(p.votes).padStart(3)} votes · FLIP ${p.flip ? `${p.flip.at} (${p.flip.agree}/${p.flip.of})` : "—"} · 1−SSIM ${p.ssim ? `${p.ssim.at} (${p.ssim.agree}/${p.ssim.of})` : "—"}${p.variantBetter.length ? ` · variant better: ${p.variantBetter.join(", ")}` : ""}`;
  console.log(`${c.votes} pairs voted; controls ${c.controls.n} (guessed different: ${c.controls.guessed.join(", ") || "none"})`);
  console.log(line("all", c.all));
  for (const [e, p] of Object.entries(c.envs)) console.log(line(e, p));
  for (const [e, p] of Object.entries(c.envs))
    for (const d of p.flip?.disagree ?? [])
      console.log(
        `  ${e}: ${d.pair} FLIP ${d.value} — the eye ${d.seen ? "saw a difference" : "saw none"}, the probe ${d.seen ? "under" : "over"}`,
      );
  if (!process.argv.includes("--print")) {
    writeFileSync(join(ROOT, "docs", "quality", "thresholds.json"), `${JSON.stringify({ at: new Date().toISOString(), ...c }, null, 1)}\n`);
    console.log("written: docs/quality/thresholds.json");
  }
}
