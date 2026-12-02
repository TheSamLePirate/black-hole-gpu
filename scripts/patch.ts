// Scripted text edits that survive Biome and never half-apply (2 Dec 2026). The failure it removes: a snippet copied
// before `biome check --write` reflowed it (lines wrapped at 140, arguments broken over lines, trailing commas added or
// dropped, quotes changed) no longer matches; a Python `assert s.count(a) == 1` then aborts the script half-way, or a
// silent `s.replace` changes nothing, and a background run tests code that was never written.
//
//   bun scripts/patch.ts edits.patch            apply every edit, or none (exit 1, NO FILE WRITTEN, said aloud)
//   bun scripts/patch.ts edits.json            the same edits as JSON: [{ "file", "find", "replace", "all"? }]
//   bun scripts/patch.ts - < edits.patch        from stdin (a heredoc)
//   … --dry-run                                 locate every edit, write nothing (exit 1 if one would fail)
//   … --no-format                               skip `biome format --write` on the touched .ts/.js/.json files
//   … --quiet                                   no final text of the changed regions
//
// The .patch format (whole-line markers, no escaping; a `@@@` line opens a file, its edits follow):
//
//   @@@ src/foo.ts
//   <<<<<<< FIND
//   const x = f(a, b);
//   ======= REPLACE
//   const x = f(a, b, c);
//   >>>>>>> END
//
// `<<<<<<< FIND all` replaces every occurrence instead of refusing an ambiguous match.
//
// Matching: exact first (the Edit tool's rule). If the exact text is absent, a Biome-tolerant match: runs of whitespace
// and newlines are ignored (kept only between two word characters), a comma before `)`, `]` or `}` is ignored, and ' and
// " are one quote. The span replaced is the file's own text, from the first to the last matched character, so the line's
// indentation and the file's CRLF stay; the replacement takes the file's line endings. Each edit must match exactly once
// (or `all`); a miss names the longest prefix that did match and where it diverges. Edits to one file apply in order.
// Before writing, every file is re-read: if another session changed it meanwhile, nothing is written. Each file is
// written whole through a temporary file and a rename; an edit that would empty a non-empty file is refused.
// Then Biome formats the touched files (a syntax error surfaces here, exit 3) and the final text of each changed region
// is printed with its line numbers: copy later edits from that text, not from memory.
//
// Exit codes: 0 all applied · 1 an edit failed, nothing written · 2 usage · 3 written but Biome could not format.
// In a chain, always `bun scripts/patch.ts x.patch && bun scripts/remote.ts …` — never `;`.
import { chmodSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { relative, resolve } from "node:path";

export interface Edit {
  file: string;
  find: string;
  replace: string;
  /** Replace every occurrence (otherwise more than one is refused as ambiguous). */
  all?: boolean;
}

export type Status = "exact" | "fuzzy" | "not-found" | "ambiguous" | "error";

export interface Outcome {
  index: number;
  file: string;
  status: Status;
  /** 1-based lines of the matched spans in the file as it was before this edit. */
  lines: number[];
  message?: string;
}

export interface Plan {
  ok: boolean;
  outcomes: Outcome[];
  /** Per file: the text read, and the text to write. */
  files: Map<string, { before: string; after: string }>;
}

interface Normalized {
  text: string;
  /** For each character of `text`, its index in the original string. */
  pos: number[];
}

const WS = /\s/;
const WORD = /[\p{L}\p{N}_$]/u;
const CLOSERS = ")]}";

/** The text as Biome cannot change it: no layout whitespace, no trailing commas, one quote character. */
export function normalize(s: string): Normalized {
  const out: string[] = [];
  const pos: number[] = [];
  let gap = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (WS.test(c)) {
      gap = true;
      continue;
    }
    if (c === ",") {
      let j = i + 1;
      while (j < s.length && WS.test(s[j]!)) j++;
      if (j < s.length && CLOSERS.includes(s[j]!)) {
        gap = true;
        continue;
      }
    }
    const last = out.length ? out[out.length - 1]! : "";
    if (gap && WORD.test(last) && WORD.test(c)) {
      out.push(" ");
      pos.push(i);
    }
    gap = false;
    out.push(c === "'" ? '"' : c);
    pos.push(i);
  }
  return { text: out.join(""), pos };
}

const lineOf = (s: string, index: number): number => {
  let n = 1;
  for (let i = 0; i < index; i++) if (s.charCodeAt(i) === 10) n++;
  return n;
};

const lineText = (s: string, line: number): string => s.split("\n")[line - 1]?.replace(/\r$/, "") ?? "";

interface Span {
  start: number;
  end: number;
}

interface Located {
  mode: "exact" | "fuzzy";
  spans: Span[];
}

function exactSpans(content: string, find: string): Span[] {
  const spans: Span[] = [];
  for (let i = content.indexOf(find); i >= 0; i = content.indexOf(find, i + find.length)) spans.push({ start: i, end: i + find.length });
  return spans;
}

function fuzzySpans(content: string, find: string): Span[] {
  const n = normalize(find).text;
  if (!n) return [];
  const src = normalize(content);
  const spans: Span[] = [];
  for (let i = src.text.indexOf(n); i >= 0; i = src.text.indexOf(n, i + 1)) {
    // A match must not start or end inside a word: `x` must not match the end of `max`.
    if (WORD.test(n[0]!) && i > 0 && WORD.test(src.text[i - 1]!)) continue;
    const after = src.text[i + n.length];
    if (WORD.test(n[n.length - 1]!) && after !== undefined && WORD.test(after)) continue;
    const span = { start: src.pos[i]!, end: src.pos[i + n.length - 1]! + 1 };
    // Overlapping fuzzy matches of a repetitive snippet count once.
    if (spans.length && span.start < spans[spans.length - 1]!.end) continue;
    spans.push(span);
  }
  return spans;
}

/** Where `find` is in `content`: exactly first, then tolerant of Biome's reformatting. */
export function locate(content: string, find: string): Located {
  const exact = exactSpans(content, find);
  if (exact.length) return { mode: "exact", spans: exact };
  return { mode: "fuzzy", spans: fuzzySpans(content, find) };
}

/** Why a snippet was not found: the longest prefix that does match, and the two lines where it diverges. */
export function divergence(content: string, find: string): string {
  const n = normalize(find);
  const src = normalize(content);
  let lo = 0;
  let hi = n.text.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (src.text.includes(n.text.slice(0, mid))) lo = mid;
    else hi = mid - 1;
  }
  if (lo === 0) return "not even its first character matches";
  const at = src.text.indexOf(n.text.slice(0, lo));
  const fileLine = lineOf(content, at + lo < src.pos.length ? src.pos[at + lo]! : content.length);
  const findLine = lo < n.pos.length ? lineOf(find, n.pos[lo]!) : lineOf(find, find.length);
  const pct = Math.round((100 * lo) / n.text.length);
  return [
    `the first ${pct} % of the snippet matches (first such place: file line ${lineOf(content, src.pos[at]!)}); it diverges at`,
    `      file line ${fileLine}:    ${lineText(content, fileLine).trim()}`,
    `      snippet line ${findLine}: ${lineText(find, findLine).trim()}`,
  ].join("\n");
}

/** The replacement as it goes into a fuzzy span: without the find's outer whitespace, with the file's line endings. */
function fit(replace: string, find: string, content: string, mode: "exact" | "fuzzy"): string {
  let r = replace;
  if (mode === "fuzzy") {
    const lead = /^\s*/.exec(find)![0];
    const trail = /\s*$/.exec(find)![0];
    if (lead && r.startsWith(lead)) r = r.slice(lead.length);
    if (trail && r.endsWith(trail)) r = r.slice(0, r.length - trail.length);
  }
  if (content.includes("\r\n")) r = r.replace(/\r?\n/g, "\r\n");
  return r;
}

/** Every edit located and applied in memory; nothing is written. */
export function planEdits(edits: Edit[], read: (file: string) => string): Plan {
  const files = new Map<string, { before: string; after: string }>();
  const outcomes: Outcome[] = [];
  edits.forEach((e, index) => {
    const fail = (status: Status, message: string, lines: number[] = []): void => {
      outcomes.push({ index, file: e.file, status, lines, message });
    };
    if (typeof e.file !== "string" || typeof e.find !== "string" || typeof e.replace !== "string")
      return fail("error", "an edit needs the strings file, find and replace");
    if (!e.find.trim()) return fail("error", "empty find");
    let entry = files.get(e.file);
    if (!entry) {
      let text: string;
      try {
        text = read(e.file);
      } catch (err) {
        return fail("error", `cannot read: ${(err as Error).message}`);
      }
      entry = { before: text, after: text };
      files.set(e.file, entry);
    }
    const content = entry.after;
    const { mode, spans } = locate(content, e.find);
    const lines = spans.map((s) => lineOf(content, s.start));
    if (!spans.length) {
      const already =
        e.replace.trim() && locate(content, e.replace).spans.length ? "\n      (its replacement IS present: applied earlier?)" : "";
      return fail("not-found", `${divergence(content, e.find)}${already}`);
    }
    if (spans.length > 1 && !e.all)
      return fail("ambiguous", `${spans.length} ${mode} matches, at lines ${lines.join(", ")}: lengthen the snippet or set all`, lines);
    const r = fit(e.replace, e.find, content, mode);
    let next = content;
    for (const s of [...spans].reverse()) next = next.slice(0, s.start) + r + next.slice(s.end);
    if (!next.trim() && content.trim()) return fail("error", "this edit would empty the file: refused");
    entry.after = next;
    outcomes.push({ index, file: e.file, status: mode, lines });
  });
  return { ok: outcomes.every((o) => o.status === "exact" || o.status === "fuzzy"), outcomes, files };
}

/** The .patch text format (see the header) into edits. */
export function parsePatch(text: string): Edit[] {
  const edits: Edit[] = [];
  const lines = text.split(/\r?\n/);
  let file: string | null = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (line.startsWith("@@@ ")) {
      file = line.slice(4).trim();
      continue;
    }
    const open = /^<<<<<<< FIND( all)?$/.exec(line);
    if (!open) {
      if (line.trim()) throw new Error(`patch line ${i + 1}: expected "@@@ <file>" or "<<<<<<< FIND", got: ${line}`);
      continue;
    }
    if (!file) throw new Error(`patch line ${i + 1}: a FIND before any "@@@ <file>" line`);
    const find: string[] = [];
    const replace: string[] = [];
    let part = find;
    let closed = false;
    for (i++; i < lines.length; i++) {
      const l = lines[i]!;
      if (l === "======= REPLACE" && part === find) part = replace;
      else if (l === ">>>>>>> END" && part === replace) {
        closed = true;
        break;
      } else part.push(l);
    }
    if (!closed) throw new Error(`patch: the FIND for ${file} is not closed by "======= REPLACE" then ">>>>>>> END"`);
    edits.push({ file, find: find.join("\n"), replace: replace.join("\n"), all: !!open[1] });
  }
  return edits;
}

export interface ApplyOptions {
  dryRun?: boolean;
  /** Formats the written files; returns a non-zero code and its output on failure. Omitted: no formatting. */
  format?: (files: string[]) => { code: number; output: string };
  log?: (line: string) => void;
  quiet?: boolean;
}

export interface ApplyResult {
  code: 0 | 1 | 3;
  plan: Plan;
  written: string[];
}

/** Plans, reports, then writes all the files or none, formats them and prints the final regions. */
export function applyEdits(edits: Edit[], opts: ApplyOptions = {}): ApplyResult {
  const log = opts.log ?? ((l: string) => console.log(l));
  const plan = planEdits(edits, (f) => readFileSync(f, "utf8"));
  for (const o of plan.outcomes) {
    const where = o.lines.length ? `:${o.lines.join(",")}` : "";
    const tag = o.status === "exact" || o.status === "fuzzy" ? `ok (${o.status})` : `FAILED (${o.status})`;
    log(`patch: edit ${o.index + 1} ${o.file}${where} — ${tag}${o.message ? `\n      ${o.message}` : ""}`);
  }
  const failed = plan.outcomes.filter((o) => o.status !== "exact" && o.status !== "fuzzy").length;
  if (!plan.ok) {
    log(`patch: FAILED — ${failed} of ${edits.length} edits not applicable. NO FILE WRITTEN (all or none).`);
    return { code: 1, plan, written: [] };
  }
  const changed = [...plan.files].filter(([, v]) => v.after !== v.before).map(([f]) => f);
  if (opts.dryRun) {
    log(`patch: dry run — all ${edits.length} edits applicable to ${changed.length} files; nothing written.`);
    return { code: 0, plan, written: [] };
  }
  for (const f of changed)
    if (readFileSync(f, "utf8") !== plan.files.get(f)!.before) {
      log(`patch: FAILED — ${f} changed on disk while the edits were planned (another session?). NO FILE WRITTEN.`);
      return { code: 1, plan, written: [] };
    }
  for (const f of changed) {
    const tmp = `${f}.patch-tmp-${process.pid}`;
    writeFileSync(tmp, plan.files.get(f)!.after);
    chmodSync(tmp, statSync(f).mode);
    renameSync(tmp, f);
  }
  let code: 0 | 3 = 0;
  const formattable = changed.filter((f) => /\.(m|c)?[jt]sx?$|\.jsonc?$/.test(f));
  if (opts.format && formattable.length) {
    const r = opts.format(formattable);
    if (r.code !== 0) {
      code = 3;
      log(`patch: edits WRITTEN, but Biome could not format them (a syntax error?) — fix before anything else:\n${r.output}`);
    }
  }
  if (!opts.quiet) {
    for (const o of plan.outcomes) {
      const e = edits[o.index]!;
      const text = readFileSync(e.file, "utf8");
      if (!e.replace.trim()) {
        log(`patch: edit ${o.index + 1} ${e.file} — a deletion`);
        continue;
      }
      const { spans } = locate(text, e.replace);
      if (spans.length !== 1) {
        log(`patch: edit ${o.index + 1} ${e.file} — final region not located uniquely (${spans.length}): re-read the file`);
        continue;
      }
      const first = lineOf(text, spans[0]!.start);
      const last = lineOf(text, spans[0]!.end);
      const all = text.split("\n");
      log(`patch: edit ${o.index + 1} ${e.file} — final text, lines ${first}–${last}:`);
      for (let l = first; l <= last; l++) log(`${String(l).padStart(6)}  ${all[l - 1]!.replace(/\r$/, "")}`);
    }
  }
  log(
    code === 0
      ? `patch: OK — ${edits.length} edits applied to ${changed.length} files${opts.format ? " (Biome format run on those in the repository)" : ""}.`
      : "patch: WRITTEN WITH ERRORS (exit 3).",
  );
  return { code, plan, written: changed };
}

const ROOT = resolve(import.meta.dir, "..");

/** `biome format --write` on the files, from the repository root (its config decides what it formats). */
export function biomeFormat(files: string[]): { code: number; output: string } {
  const r = Bun.spawnSync([`${ROOT}/node_modules/.bin/biome`, "format", "--write", "--no-errors-on-unmatched", "--colors=off", ...files], {
    cwd: ROOT,
  });
  return { code: r.exitCode ?? 1, output: `${r.stdout.toString()}${r.stderr.toString()}` };
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const flags = new Set(args.filter((a) => a.startsWith("--")));
  const inputs = args.filter((a) => !a.startsWith("--"));
  const unknown = [...flags].filter((f) => !["--dry-run", "--no-format", "--quiet"].includes(f));
  if (inputs.length !== 1 || unknown.length) {
    console.error("usage: bun scripts/patch.ts <edits.patch | edits.json | -> [--dry-run] [--no-format] [--quiet]");
    process.exit(2);
  }
  let edits: Edit[];
  try {
    const src = inputs[0] === "-" ? await Bun.stdin.text() : readFileSync(inputs[0]!, "utf8");
    edits = src.trimStart().startsWith("[") ? JSON.parse(src) : parsePatch(src);
    if (!Array.isArray(edits) || !edits.length) throw new Error("no edit in the input");
  } catch (err) {
    console.error(`patch: FAILED — cannot read the edits: ${(err as Error).message}. NO FILE WRITTEN.`);
    process.exit(2);
  }
  for (const e of edits) if (typeof e.file === "string") e.file = relative(process.cwd(), resolve(e.file)) || e.file;
  const r = applyEdits(edits, {
    dryRun: flags.has("--dry-run"),
    quiet: flags.has("--quiet"),
    // Biome only formats inside the repository (outside it, it aborts on the .gitignore root).
    format: flags.has("--no-format")
      ? undefined
      : (files) => {
          const inside = files.map((f) => resolve(f)).filter((f) => f.startsWith(`${ROOT}/`));
          return inside.length ? biomeFormat(inside) : { code: 0, output: "" };
        },
  });
  process.exit(r.code);
}
