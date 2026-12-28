#!/usr/bin/env bun
// A test's time limit is a guard against a hang, not a budget: at least MARGIN times the longest its file's tests took on the CI
// (docs/progress/verification/test-times.json, `longest`). Nineteen of the CI's red runs from 14 Nov to 28 Dec 2026 were a limit met by a
// slower machine, nothing wrong found; a twentieth on 28 Dec, 63 s for 60.
//
//   bun scripts/test-limits.ts            the limits too short, by file
//   bun scripts/test-limits.ts --write    raised
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import ts from "typescript";
import { longestTests } from "./test-parts";

const ROOT = resolve(import.meta.dir, "..");
export const MARGIN = 4;
/** what the guard refuses (tests/test-limits.test.ts): the times read again move by half from a run to the next, and must not redden it alone */
export const REFUSED = 2;
/** ms: what a test without a limit of its own has on the CI (`--timeout`, .github/workflows) */
export const DEFAULT_LIMIT = 120_000;

export interface Limit {
  /** its number's place in the text */
  start: number;
  end: number;
  ms: number;
}

/** The limits a test file writes: a test's third argument (its `timeout` option too), and setDefaultTimeout's. */
export function limitsOf(text: string): Limit[] {
  const sf = ts.createSourceFile("t.ts", text, ts.ScriptTarget.Latest, true);
  const out: Limit[] = [];
  const add = (n: ts.Node | undefined) => {
    if (n && ts.isNumericLiteral(n)) out.push({ start: n.getStart(sf), end: n.getEnd(), ms: Number(n.text) });
    if (n && ts.isObjectLiteralExpression(n))
      for (const p of n.properties) if (ts.isPropertyAssignment(p) && p.name.getText(sf) === "timeout") add(p.initializer);
  };
  const walk = (n: ts.Node) => {
    if (ts.isCallExpression(n)) {
      const name = n.expression.getText(sf);
      if (name === "setDefaultTimeout") add(n.arguments[0]);
      else if (/^(test|it|beforeAll|beforeEach)\b/.test(name)) add(n.arguments[/^before/.test(name) ? 1 : 2]);
    }
    ts.forEachChild(n, walk);
  };
  walk(sf);
  return out;
}

/** The least a file's limits may be [ms], a whole minute: MARGIN times its longest test [s]. */
export const leastLimit = (longest: number) => Math.ceil((longest * MARGIN) / 60) * 60_000;

/** The files with a limit under `under` times their longest test, each with what it should be at least (MARGIN times). */
export function shortLimits(read = (f: string) => readFileSync(join(ROOT, f), "utf8"), longest = longestTests(), under = MARGIN) {
  const out: { file: string; least: number; limits: Limit[] }[] = [];
  for (const [file, s] of Object.entries(longest)) {
    let text: string;
    try {
      text = read(file);
    } catch {
      continue; // (a file gone since the times were read)
    }
    const least = leastLimit(s);
    const limits = limitsOf(text).filter((l) => l.ms < (least * under) / MARGIN);
    if (limits.length) out.push({ file, least, limits });
  }
  return out;
}

if (import.meta.main) {
  const found = shortLimits();
  for (const { file, least, limits } of found) {
    console.log(`${file}: ${limits.map((l) => l.ms / 1000).join(", ")} s, ${least / 1000} s at least`);
    if (!process.argv.includes("--write")) continue;
    let text = readFileSync(join(ROOT, file), "utf8");
    const n = String(least).replace(/\B(?=(\d{3})+$)/g, "_");
    for (const l of [...limits].sort((a, b) => b.start - a.start)) text = text.slice(0, l.start) + n + text.slice(l.end);
    writeFileSync(join(ROOT, file), text);
  }
  console.log(`test-limits: ${found.length} files with a limit under ${MARGIN} times their longest test on the CI`);
  process.exit(found.length && !process.argv.includes("--write") ? 1 : 0);
}
