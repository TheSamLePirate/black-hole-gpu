// The e2e runner (docs/E2E.md): the files named, or all of tests/e2e — here, on kerr-mini, or on louis-pc.
//
//   bun run e2e                              every e2e, here — hours, not minutes: 446 files on 13 Nov 2026, the 149 of them
//                                            timed (tests/e2e/durations.json) alone 195 min, 8 past 5 min (audit QA-11; before:
//                                            « ~20 min »); split them — --remote, --each, a theme of docs/E2E-CATALOGUE.md
//   bun run e2e smoke landing                tests/e2e/smoke.e2e.test.ts and landing's (a name, a path, or a glob's part)
//   bun run e2e smoke -t "radial wheel"      bun test's own flags after the names (-t: a test's name)
//   bun run e2e --remote smoke               the same on kerr-mini (bun scripts/remote.ts run): full screen there
//   bun run e2e --remote --detach landing    …queued there, back at once (bun scripts/remote.ts logs <id> -f)
//   bun run e2e --host louis-pc smoke         on another machine of the lab (scripts/lib/lab-hosts.ts): the Windows PC
//   bun run e2e --each [names…]              a bun test per file: a table of pass / fail / skip / seconds at the end,
//                                            and remote-results/e2e-summary-<time>.json (with --remote: made there)
//   bun run e2e --list                       the e2e files
//
// Every test is recorded (tests/e2e/lib/telemetry.ts): remote-results/e2e-reports/<time>-<host>/<file>/<NN>/
// (E2E_REPORT_ROOT to choose; E2E_TELEMETRY=0: none) — its line "e2e reports: <root>" says where.
//
// (it replaces `E2E=1 bun test tests/e2e …`, whose tests/e2e filter added to a file named after it: every e2e ran)
import { existsSync, readdirSync } from "node:fs";
import { reportRoot } from "../tests/e2e/lib/telemetry";
import { shellJoin } from "./lib/shell";

/** the variables a remote run carries to the machine's command (the dashboard's ENV_ALLOWED, the promo films' PROMO_*) — not this
 *  Mac's paths (E2E_SHOTS and its like) */
const FORWARD = /^(UPDATE|RATCHET|SHOT|HUD_BOXES|TARS_LIVE|TARS_LONG|TARS_MODEL|E2E_CDP_TIMEOUT|E2E_RECORD|E2E_RECORD_BOOT|PROMO_[A-Z_]+)$/;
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
  else if (REMOTE_FLAGS.has(a)) remoteArgs.push(a);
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
console.error(
  `e2e: ${chosen.length || "all"} file${chosen.length === 1 ? "" : "s"}${each ? ", one process each" : ""}${remote ? ` on ${host ?? process.env.KERR_REMOTE ?? "kerr-mini"}` : ""}: ${chosen.map((c) => c.split("/").pop()).join(" ") || DIR}`,
);

if (remote) {
  // (on the mini, this same script: --each's summary is written there and brought back with the artifacts)
  const there = each
    ? ["bun", "scripts/e2e.ts", "--each", ...chosen, ...testArgs]
    : ["bun", "test", ...PRELOAD, ...targets, "--timeout", "600000", ...testArgs];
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

if (!each) {
  const p = Bun.spawn(["bun", "test", ...PRELOAD, ...targets, "--timeout", "600000", ...testArgs], {
    stdio: ["inherit", "inherit", "inherit"],
    env: { ...process.env, E2E: "1", E2E_REPORT_ROOT: reportRoot() },
  });
  process.exit(await p.exited);
}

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
  const p = Bun.spawn(["bun", "test", ...PRELOAD, file, "--timeout", "600000", ...testArgs], {
    stdout: "pipe",
    stderr: "pipe",
    env: { ...process.env, E2E: "1", E2E_REPORT_ROOT: reportRoot(), E2E_FILE: file.slice(DIR.length + 1) },
  });
  let out = "";
  const pump = async (s: ReadableStream<Uint8Array>, to: NodeJS.WriteStream) => {
    for await (const chunk of s as unknown as AsyncIterable<Uint8Array>) {
      const txt = new TextDecoder().decode(chunk);
      out += txt;
      to.write(txt);
    }
  };
  await Promise.all([pump(p.stdout, process.stdout), pump(p.stderr, process.stderr)]);
  const code = await p.exited;
  const n = (k: string) => Number(out.match(new RegExp(`^\\s*(\\d+) ${k}$`, "m"))?.[1] ?? 0);
  rows.push({
    file: file.slice(DIR.length + 1),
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
