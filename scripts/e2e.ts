// The e2e runner (docs/E2E.md): the files named, or all of tests/e2e — here or on kerr-mini.
//
//   bun run e2e                              every e2e, here — hours, not minutes: 446 files on 13 Nov 2026, the 149 of them
//                                            timed (tests/e2e/durations.json) alone 195 min, 8 past 5 min (audit QA-11; before:
//                                            « ~20 min »); split them — --remote, --each, a theme of docs/E2E-CATALOGUE.md
//   bun run e2e smoke landing                tests/e2e/smoke.e2e.test.ts and landing's (a name, a path, or a glob's part)
//   bun run e2e smoke -t "radial wheel"      bun test's own flags after the names (-t: a test's name)
//   bun run e2e --remote smoke               the same on kerr-mini (bun scripts/remote.ts run): full screen there
//   bun run e2e --remote --detach landing    …queued there, back at once (bun scripts/remote.ts logs <id> -f)
//   bun run e2e --host <name> smoke          on another machine of the lab (scripts/lib/lab-hosts.ts)
//   bun run e2e --each [names…]              a bun test per file: a table of pass / fail / skip / seconds at the end,
//                                            and remote-results/e2e-summary-<time>.json (with --remote: made there)
//                                            (more than five files are played so without asking: a process keeps the Mac's turn to its
//                                            end, and gives it back between two files)
//   bun run e2e --again "<why>" landing      the same red, nothing changed since, played again: refused otherwise (exit 77)
//   bun run e2e --list                       the e2e files
//
// Every test is recorded (tests/e2e/lib/telemetry.ts): remote-results/e2e-reports/<time>-<host>/<file>/<NN>/
// (E2E_REPORT_ROOT to choose; E2E_TELEMETRY=0: none) — its line "e2e reports: <root>" says where.
//
// (it replaces `E2E=1 bun test tests/e2e …`, whose tests/e2e filter added to a file named after it: every e2e ran)
//
// Every run's verdict is kept for good (scripts/lib/e2e-journal.ts, read by `bun scripts/e2e-verdicts.ts`): file, commit, machine, time,
// the first failure and its reason.
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { reportRoot } from "../tests/e2e/lib/telemetry";
import { budgetOf, note, readLines, refused, sameRed, shortName, verdictsOf, whereNow } from "./lib/e2e-journal";
import { holder } from "./lib/chrome-lock";
import { shellJoin } from "./lib/shell";
import { askOf } from "./lib/tree";

/** the variables a remote run carries to the machine's command (the dashboard's ENV_ALLOWED, the promo films' PROMO_*) — not this
 *  Mac's paths (E2E_SHOTS and its like) */
const FORWARD =
  /^(UPDATE|RATCHET|SHOT|HUD_BOXES|TARS_LIVE|TARS_LONG|TARS_MODEL|E2E_CDP_TIMEOUT|E2E_RECORD|E2E_RECORD_BOOT|PLANCHE|WHOLE|PROMO_[A-Z_]+)$/;
const quote = (v: string) => (/^[\w@%+=:,./-]*$/.test(v) ? v : `'${v.replace(/'/g, `'\\''`)}'`);

// (every test recorded — its telemetry, frame rate, moments, a picture — under one root per run:
// tests/e2e/lib/telemetry.ts; the dashboard reads them)
const PRELOAD = ["--preload", "./tests/e2e/lib/preload.ts"];

const DIR = "tests/e2e";
const ALL_DIRS = [DIR, "tests/e2e/probes", "scripts/media"];
const fileEntries: { dir: string; file: string; path: string }[] = ALL_DIRS.flatMap((dir) =>
  existsSync(dir)
    ? readdirSync(dir)
        .filter((f) => f.endsWith(".e2e.test.ts"))
        .sort()
        .map((file) => ({ dir, file, path: `${dir}/${file}` }))
    : [],
);
// (a session's probe — zz-*, ignored by git: never run with "all" nor by a partial name, only named — QA-25)
const isProbe = (f: string) => f.startsWith("zz-");

const argv = process.argv.slice(2);
if (argv.includes("--list")) {
  for (const e of fileEntries) console.log(e.path);
  process.exit(0);
}

// (the remote runner's own flags, taken before the names)
const REMOTE_FLAGS = new Set(["--headless", "--detach"]);
const REMOTE_VALUED = new Set(["--hold", "--name"]);
let remote = false;
let host: string | undefined;
let each = false;
let again = "";
const remoteArgs: string[] = [];
const names: string[] = [];
const testArgs: string[] = [];
for (let i = 0; i < argv.length; i++) {
  const a = argv[i]!;
  if (a === "--remote") remote = true;
  else if (a === "--host") {
    remote = true;
    host = argv[++i];
  } else if (a === "--each") each = true;
  else if (a === "--again") {
    again = (argv[++i] ?? "").trim();
    if (!again || again.startsWith("--")) {
      console.error('e2e: --again is a reason: --again "the tiles had not come"');
      process.exit(2);
    }
  } else if (REMOTE_FLAGS.has(a)) remoteArgs.push(a);
  else if (REMOTE_VALUED.has(a)) remoteArgs.push(a, argv[++i] ?? "");
  else if (a.startsWith("-")) {
    // (bun test's: the rest of the line, its values with it)
    testArgs.push(...argv.slice(i));
    break;
  } else names.push(a);
}
if (remoteArgs.length && !remote) {
  console.error(`e2e: ${remoteArgs.join(" ")} only with --remote`);
  process.exit(2);
}

// (a name: a path, a file's name, or a part of one — "smoke", "assist-", "tars-agent.e2e")
const chosen: string[] = [];
for (const n of names) {
  const exact = fileEntries.filter((e) => e.path === n || e.file === n || e.file === `${n}.e2e.test.ts`);
  const hits = exact.length ? exact : fileEntries.filter((e) => e.file.includes(n) && (!isProbe(e.file) || n.includes("zz-")));
  if (!hits.length) {
    console.error(`e2e: no e2e file matches "${n}" (bun run e2e --list)`);
    process.exit(2);
  }
  for (const h of hits) if (!chosen.includes(h.path)) chosen.push(h.path);
}

// ("all" runs only the regression tests in tests/e2e, never media tools or perf probes unless explicitly named)
const targets = chosen.length ? chosen : fileEntries.filter((e) => e.dir === DIR && !isProbe(e.file)).map((e) => e.path);
if (targets.length > 5) each = true;
console.error(
  `e2e: ${chosen.length || "all"} file${chosen.length === 1 ? "" : "s"}${each ? ", one process each" : ""}${remote ? ` on ${host ?? process.env.KERR_REMOTE ?? "kerr-mini"}` : ""}: ${chosen.map((c) => c.split("/").pop()).join(" ") || DIR}`,
);

if (remote) {
  // (on the mini, this same script: --each's summary is written there and brought back with the artifacts, and the verdicts go to the
  // journal there)
  const there = ["bun", "scripts/e2e.ts", ...(each ? ["--each"] : []), ...(again ? ["--again", again] : []), ...chosen, ...testArgs];
  // (the test's own variables carried there, quoted — the dashboard's UPDATE, a promo film's PROMO_*: before 3 Dec 2026 none reached
  // the mini, the dashboard's « UPDATE » there a no-op)
  const carried = Object.entries(process.env)
    .filter(([k, v]) => v !== undefined && FORWARD.test(k))
    .map(([k, v]) => `${k}=${quote(v!)} `)
    .join("");
  const p = Bun.spawn(
    ["bun", "scripts/remote.ts", ...(host ? ["--host", host] : []), "run", ...remoteArgs, "--", `${carried}E2E=1 ${shellJoin(there)}`],
    {
      stdio: ["inherit", "inherit", "inherit"],
    },
  );
  process.exit(await p.exited);
}

const here = whereNow();

/** One `bun test` on these files: its output streamed and kept, its verdicts written to the journal. */
async function runTests(files: string[], env: Record<string, string> = {}): Promise<{ code: number; out: string }> {
  const ask = askOf([...files, ...testArgs]);
  const red = again ? null : sameRed(readLines(), { ...here, ask });
  if (red) {
    console.error(`e2e: ${refused(red)}`);
    return { code: 77, out: "" };
  }
  const run = `${new Date().toISOString().slice(0, 19)}-${process.pid}`;
  const at = Date.now();
  const dir = mkdtempSync(join(tmpdir(), "e2e-junit-"));
  const xml = join(dir, "junit.xml");
  const p = Bun.spawn(
    ["bun", "test", ...PRELOAD, ...files, "--timeout", "600000", "--reporter=junit", `--reporter-outfile=${xml}`, ...testArgs],
    {
      stdout: "pipe",
      stderr: "pipe",
      env: {
        ...process.env,
        ...(process.stdout.isTTY ? { FORCE_COLOR: "1" } : {}),
        E2E: "1",
        E2E_REPORT_ROOT: reportRoot(),
        E2E_RUN: run,
        ...env,
      },
    },
  );
  let out = "";
  // (each file's wall time, from its header line to the next one's: bun's own times leave out the page's boot, most of a short e2e)
  const started: { file: string; at: number }[] = [];
  const pump = async (s: ReadableStream<Uint8Array>, to: NodeJS.WriteStream) => {
    const text = new TextDecoder();
    for await (const chunk of s as unknown as AsyncIterable<Uint8Array>) {
      const txt = text.decode(chunk, { stream: true });
      out += txt;
      for (const m of txt.matchAll(/^(\S+\.e2e\.test\.ts):$/gm)) started.push({ file: shortName(m[1]!), at: Date.now() });
      to.write(txt);
    }
  };
  const said = Promise.all([pump(p.stdout, process.stdout), pump(p.stderr, process.stderr)]);
  const code = await p.exited;
  const ended = Date.now();
  // (a Chrome left behind holds the pipes open: its end is not waited for)
  await Promise.race([said, Bun.sleep(3000)]);
  // (bun test ends without a word to its own exit handlers: the lock of a process that is gone, cleared by who looks at it)
  holder();
  const verdicts = verdictsOf(existsSync(xml) ? readFileSync(xml, "utf8") : "", files, out);
  // (bun's list of the failures names the files a second time: the first one counts)
  const first = started.filter((x, i) => started.findIndex((y) => y.file === x.file) === i);
  for (const [i, x] of first.entries()) {
    const c = verdicts[x.file];
    if (c) c.s = Math.round(((first[i + 1]?.at ?? ended) - x.at) / 1000);
  }
  note(Object.entries(verdicts).map(([file, c]) => ({ run, file, at, ...here, ask, ...c })));
  rmSync(dir, { recursive: true, force: true });
  for (const f of files) {
    const s = verdicts[shortName(f)]?.s ?? 0;
    const max = budgetOf(readFileSync(f, "utf8"));
    if (max && s > 2 * max)
      console.error(`e2e: ${shortName(f)} took ${Math.round(s / 60)} min, its header says ${Math.round(max / 60)} at most`);
  }
  // (what was streamed is out before the process ends)
  await new Promise((ok) => process.stdout.write("", ok));
  return { code, out };
}

if (!each) process.exit((await runTests(targets)).code);

// --each: a bun test per file, its output streamed, its counts and wall time kept — the campaign's table
interface Row {
  file: string;
  code: number;
  pass: number;
  fail: number;
  skip: number;
  seconds: number;
  failures: string[];
}
const rows: Row[] = [];
const t0 = Date.now();
for (const file of targets) {
  const t = Date.now();
  const { code, out } = await runTests([file], { E2E_FILE: basename(file) });
  const n = (k: string) => Number(out.match(new RegExp(`^\\s*(\\d+) ${k}$`, "m"))?.[1] ?? 0);
  rows.push({
    file: basename(file),
    code,
    pass: n("pass"),
    fail: n("fail"),
    skip: n("skip"),
    seconds: Math.round((Date.now() - t) / 1000),
    failures: [...out.matchAll(/^\(fail\) (.*?)(?: \[[\d.]+m?s\])?$/gm)].map((m) => m[1]!),
  });
}
const failed = rows.filter((r) => r.code !== 0);
const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
// (E2E_SUMMARY: where to write it — the dashboard's runs keep theirs beside their log)
const summaryFile = process.env.E2E_SUMMARY || `remote-results/e2e-summary-${stamp}.json`;
const summary = {
  host: (await Bun.$`hostname -s`.text()).trim(),
  commit: (await Bun.$`git rev-parse --short HEAD`.nothrow().text()).trim(),
  dirty: (await Bun.$`git status --porcelain`.nothrow().text()).trim() !== "",
  reports: reportRoot(),
  at: new Date().toISOString(),
  seconds: Math.round((Date.now() - t0) / 1000),
  files: rows.length,
  failed: failed.map((r) => r.file),
  rows,
};
await Bun.write(summaryFile, JSON.stringify(summary, null, 1));
console.log(
  `\ne2e summary — ${summary.host} ${summary.commit}${summary.dirty ? "+dirty" : ""}, ${rows.length} files, ${summary.seconds} s`,
);
console.log("  file".padEnd(42), "pass fail skip    s");
for (const r of rows)
  console.log(
    `${r.code ? "✗" : "✓"} ${r.file.padEnd(40)} ${String(r.pass).padStart(4)} ${String(r.fail).padStart(4)} ${String(r.skip).padStart(4)} ${String(r.seconds).padStart(4)}`,
  );
for (const r of failed) console.log(`\n✗ ${r.file} (exit ${r.code})${r.failures.map((f) => `\n    ${f}`).join("")}`);
console.log(`\n${summaryFile}`);
process.exit(failed.length ? 1 : 0);
