// The e2e's journal of verdicts (docs/PLAN-VERIFICATION-RAPIDE.md lot 8): one line per file and per run, kept for good —
//   ~/.kerr-lab/e2e-verdicts.jsonl     (KERR_VERDICTS moves it; kerr-mini has its own, brought back by scripts/e2e-verdicts.ts --fetch)
// Two lines a run: « begun », said by the test's own process at the file's first page (tests/e2e/lib/telemetry.ts — so by every way of
// launching one), then the verdict, said by `bun run e2e` once bun has ended (a preload cannot know it). A run begun and never judged was
// launched without `bun run e2e`, or stopped. Nothing here ever fails a run: a line that cannot be written is left out.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { homedir, hostname } from "node:os";
import { basename, dirname, join } from "node:path";

/** begun: no verdict yet; none: the file ran no test (its import broke, it was filtered or stopped) */
export type Verdict = "begun" | "pass" | "fail" | "skip" | "none";

export interface Line {
  /** the run: the lines of one launch share it */
  run: string;
  /** the file's name without its folder nor .e2e.test.ts */
  file: string;
  /** [ms] */
  at: number;
  host: string;
  commit: string;
  /** the checkout had changes of its own */
  dirty: boolean;
  v: Verdict;
  /** [s] */
  s?: number;
  pass?: number;
  fail?: number;
  skip?: number;
  /** the first failing test, and why when bun says it */
  why?: string;
  /** where the line comes from when no run wrote it (the transcripts' survey of 28 Dec 2026) */
  from?: string;
}

export const JOURNAL = process.env.KERR_VERDICTS ?? join(homedir(), ".kerr-lab", "e2e-verdicts.jsonl");
export const shortName = (file: string) => basename(file).replace(/\.e2e\.test\.ts$/, "");

const git = (...args: string[]) => {
  const p = Bun.spawnSync(["git", ...args], { stdout: "pipe", stderr: "ignore" });
  return p.exitCode === 0 ? p.stdout.toString().trim() : "";
};
/** Who runs, and on which code (kerr-mini's jobs have no git: the runner says the commit). */
export function whereNow(): Pick<Line, "host" | "commit" | "dirty"> {
  return {
    host: hostname().split(".")[0]!,
    commit: (process.env.KERR_COMMIT || git("rev-parse", "HEAD")).slice(0, 9),
    dirty: git("status", "--porcelain", "--untracked-files=no") !== "",
  };
}

export function note(lines: Line[], path = JOURNAL): void {
  if (!lines.length) return;
  try {
    mkdirSync(dirname(path), { recursive: true });
    appendFileSync(path, lines.map((l) => `${JSON.stringify(l)}\n`).join(""));
  } catch {}
}

/** The lines of a journal (none: no file); a line cut by a crash is left out. */
export function readLines(path = JOURNAL): Line[] {
  if (!existsSync(path)) return [];
  return readFileSync(path, "utf8")
    .split("\n")
    .flatMap((l) => {
      try {
        return l ? [JSON.parse(l) as Line] : [];
      } catch {
        return [];
      }
    });
}

/** One line per run and file: the verdict where there is one, else « begun ». */
export function settled(lines: Line[]): Line[] {
  const by = new Map<string, Line>();
  for (const l of lines) {
    const k = `${l.host} ${l.run} ${l.file}`;
    const had = by.get(k);
    if (!had || had.v === "begun") by.set(k, had ? { ...l, at: Math.min(l.at, had.at) } : l);
  }
  return [...by.values()].sort((a, b) => a.at - b.at);
}

const plain = (s: string) =>
  s.replace(/&(lt|gt|quot|apos|amp|#10);/g, (_, e: string) => ({ lt: "<", gt: ">", quot: '"', apos: "'", amp: "&", "#10": " " })[e]!);

export type Counted = Required<Pick<Line, "v" | "s" | "pass" | "fail" | "skip">> & Pick<Line, "why">;

/** Bun's junit report as a verdict per file, with what its output says of the failures; a file asked for that is not in it ran nothing. */
export function verdictsOf(xml: string, asked: string[], output = ""): Record<string, Counted> {
  const causes = causesOf(output);
  const out: Record<string, Counted> = Object.fromEntries(
    asked.map((f) => [shortName(f), { v: "none" as Verdict, s: 0, pass: 0, fail: 0, skip: 0 }]),
  );
  for (const [, attrs, own, inner = ""] of xml.matchAll(/<testcase\b((?:[^>"]|"[^"]*")*?)(\/?)>(?:(?<!\/>)([\s\S]*?)<\/testcase>)?/g)) {
    const a = (k: string) => plain(new RegExp(` ${k}="([^"]*)"`).exec(attrs!)?.[1] ?? "");
    if (!a("file")) continue;
    const c = (out[shortName(a("file"))] ??= { v: "none", s: 0, pass: 0, fail: 0, skip: 0 });
    c.s += Number(a("time") || 0);
    const body = own ? "" : inner;
    if (/<skipped\b/.test(body)) c.skip++;
    else if (/<(failure|error)\b/.test(body)) {
      c.fail++;
      const said = causes[a("name")];
      c.why ??= `${a("name")}${said ? ` — ${said}` : ""}`.slice(0, 300);
    } else c.pass++;
  }
  for (const c of Object.values(out)) {
    c.v = c.fail ? "fail" : c.pass ? "pass" : c.skip ? "skip" : "none";
    c.s = Math.round(c.s);
  }
  return out;
}

/** Why each failing test failed, read from bun's output (its junit report does not say): the last « error: » before its « (fail) » line,
 *  or the time limit, said just after it. */
export function causesOf(output: string): Record<string, string> {
  const out: Record<string, string> = {};
  let error = "";
  let last = "";
  // biome-ignore lint/suspicious/noControlCharactersInRegex: the terminal's colours
  for (const l of output.replace(/\x1b\[[\d;]*m/g, "").split("\n")) {
    // (bun says the failures a second time at the end)
    if (/^\d+ tests? failed:$/.test(l.trim())) break;
    const e = /^error: (.+)/.exec(l);
    if (e) error = e[1]!.trim();
    const t = /^\((pass|fail|skip|todo)\) (.*?)(?: \[[\d.]+m?s\])?$/.exec(l);
    if (t) {
      last = t[1] === "fail" ? t[2]!.split(" > ").at(-1)! : "";
      if (last) out[last] ??= error || "no reason said";
      error = "";
    } else if (last && /timed out after/.test(l)) out[last] = l.replace(/^[\s^]+/, "").trim();
  }
  return out;
}

/** The time a file gives itself in its header (« // Duration: ~4–6 min on kerr-mini »): the longest it says [s]; null: nothing said. */
export function budgetOf(source: string): number | null {
  const said = /\bDuration:\s*(.*(?:\n\/\/(?!\s*[A-Z][\w ]*:).*)*)/im.exec(source)?.[1];
  if (!said) return null;
  // (the first time said is the file's; the ones after it explain — « ~4 min (boot 90 s, …) »)
  const m = /(\d+(?:[.,]\d+)?)(?:\s*(?:–|-|to|à)\s*(\d+(?:[.,]\d+)?))?\s*(h|min|s)\b/.exec(said);
  if (!m) return null;
  return Number((m[2] ?? m[1]!).replace(",", ".")) * { h: 3600, min: 60, s: 1 }[m[3] as "h" | "min" | "s"];
}
