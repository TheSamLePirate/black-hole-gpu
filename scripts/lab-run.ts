// Another program's GPU test in the lab's queue (docs/E2E.md §2): Kerr in Rust, a native window, a render off screen — whatever draws on
// a lab Mac and is not this repository's e2e. It waits its turn with them, holds the Mac while it runs, and lets go however it ends.
//
//   bun scripts/lab-run.ts --label "kerr-rust: référence" [--max 30] -- <command…>              on this Mac
//   bun scripts/lab-run.ts --host kerr-mini --label "…" [--max 30] [--detach] -- '<command>'     on the Mac mini
//
//   --label    who holds the Mac, as the others read it (lab-monitor, the dashboard, « file-labo: waiting — this Mac is held by … »)
//   --max <m>  ended after so many minutes once its turn has come (30): a hung window never blocks the lab
//   --calm     a measure of speed: its turn come, waits for the machine to be quiet (load under 4 over the last minute, 5 min at most);
//              never quiet, nothing runs (75): the lock keeps other windows away, not compilers — but this repository's own heavy tools
//              (check:tests, the pre-push, the explorers, the mutation bench) wait for its end (lib/calm.ts)
//   --now "<who plays or watches>"   does not wait: nobody else starts until it ends (--max: 240 by default). A measure under way beside it
//              is marked spoiled, and ends with 78 whatever it found
//   --detach   (--host) back at once with the job's id
//   --again "<why>"   the same command on the same files, failed twice already, played once more: refused otherwise
//
//   file-labo --after-measure -- <command…>   heavy work of the processor (a build, tests, a commit's hook): waits for the end of a measure,
//              never for anything else, and holds nothing
//
//   bun scripts/lab-run.ts --install [--host kerr-mini]   ~/.kerr-lab/bin made again from this tree, the queue empty: file-labo, its copy (the
//              one it replaces kept beside it), the page for the other projects (docs/FILE-LABO.md), the reservations where there are none
//   file-labo --version                  the commit a copy was made from
//
// Here: ~/.kerr-lab/chrome.lock, the lock of every test Chrome (lib/chrome-lock.ts), taken in arrival order. There: a job of the remote
// runner (GPU queue first, then the same lock), its log and state read by `bun scripts/remote.ts logs <id> -f | status | cancel <id>`; what
// the command writes in the folder it starts in ($PWD) is kept with it (`remote.ts fetch <id>`).
// The command: its words as given, or a single quoted line for the shell. Its output and exit code pass through (124: over --max; 75: --calm, never quiet;
// 76: a tool inside waits for the lock of its own packet — an older tree —, ended at once; 77: refused, the same red twice, or a machine reserved; 78: a measure spoiled by another run).
// What is started inside is already in — another lab-run, this repository's own tools —: it does not wait for its parent. One line per run in the e2e's journal of verdicts.
import { spawnSync } from "node:child_process";
import { loadavg } from "node:os";
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  chromeLock,
  holder,
  inside as alreadyIn,
  LAB_DIR,
  LAB_RUN,
  shownNow,
  selfWaiter,
  showNow,
  spoiledBy,
  waiters,
} from "./lib/chrome-lock";
import { afterMeasure } from "./lib/calm";
import { type Line, note, readLines, refused, SPOILED, sameRed, whereNow } from "./lib/e2e-journal";
import { labHost, remoteCommand, takeHost } from "./lib/lab-hosts";
import { closed, firstRules, POLICY } from "./lib/lab-policy";
import { processes } from "./lib/procs";
import { shellJoin } from "./lib/shell";
import { askOf } from "./lib/tree";

/** The commit this copy was made from (--install); run from the tree, none. */
declare const LAB_RUN_VERSION: string;
declare const LAB_RUN_GUIDE: string;
const version = typeof LAB_RUN_VERSION === "string" ? LAB_RUN_VERSION : "";

export interface Asked {
  host?: string;
  label: string;
  maxMin: number;
  detach: boolean;
  calm: boolean;
  /** why the same red is played again */
  again?: string;
  /** who plays or watches: it does not wait */
  now?: string;
  /** waits for the end of a measure only, holds nothing */
  after?: boolean;
  /** the command line for the shell */
  cmd: string;
}

/** The options before `--`, the command after; a mistake said, never guessed. */
export function asked(args: string[]): Asked | string {
  const cut = args.indexOf("--");
  if (cut < 0 || cut === args.length - 1) return "no command: bun scripts/lab-run.ts --label <who: what> -- <command…>";
  const opts = args.slice(0, cut);
  const out: Asked = { host: takeHost(opts), label: "", maxMin: 30, detach: false, calm: false, cmd: shellJoin(args.slice(cut + 1)) };
  let max = false;
  while (opts.length) {
    const o = opts.shift();
    if (o === "--label") out.label = (opts.shift() ?? "").trim();
    else if (o === "--max") {
      max = true;
      out.maxMin = Number(opts.shift());
    } else if (o === "--now") out.now = (opts.shift() ?? "").trim();
    else if (o === "--after-measure") out.after = true;
    else if (o === "--detach") out.detach = true;
    else if (o === "--calm") out.calm = true;
    else if (o === "--again") out.again = (opts.shift() ?? "").trim();
    else return `unknown option ${o}`;
  }
  if (out.after) {
    if (out.host || out.calm || out.detach || max || out.now !== undefined || out.again !== undefined)
      return "--after-measure goes alone, with --label at most";
    return { ...out, label: out.label || out.cmd.slice(0, 60) };
  }
  if (!out.label || out.label.startsWith("--")) return '--label is needed: who holds the Mac, e.g. "kerr-rust: référence"';
  if (!(out.maxMin > 0)) return "--max: minutes, more than 0";
  if (out.detach && !out.host) return "--detach goes with --host";
  if (out.again !== undefined && (!out.again || out.again.startsWith("--"))) return '--again is a reason: --again "the tiles had not come"';
  if (out.now !== undefined) {
    if (!out.now || out.now.startsWith("--")) return '--now says who plays or watches: --now "Sam joue"';
    if (out.calm || out.host) return "--now: not with --calm nor --host";
    if (!max) out.maxMin = 240;
  }
  return out;
}

/** Waits for a quiet machine: whether it became so. */
export async function quiet(load: () => number, sleep: (ms: number) => Promise<unknown>, under = 4, tries = 60): Promise<boolean> {
  for (let i = 0; i < tries; i++) {
    if (load() < under) return true;
    if (i === 0) console.error(`lab-run: load ${load().toFixed(1)}, waiting for it to go under ${under}`);
    await sleep(5000);
  }
  return false;
}

const quoted = (v: string) => `'${v.replace(/'/g, `'\\''`)}'`;

/** The command and all it started, ended now: a shell ended alone leaves its window drawing on. */
function endAll(pid: number) {
  const all = processes();
  const ids = [pid];
  for (const id of ids) ids.push(...all.filter((p) => p.ppid === id).map((p) => p.pid));
  for (const id of ids)
    try {
      process.kill(id, "SIGKILL");
    } catch {
      /* (gone meanwhile) */
    }
}

let child: ReturnType<typeof Bun.spawn> | undefined;
/** The command started, its words and its exit code passing through; ended with all it started if this process is. */
function start(cmd: string, env: Record<string, string | undefined> = process.env) {
  child = Bun.spawn(["/bin/sh", "-c", cmd], { stdio: ["inherit", "inherit", "inherit"], env });
  return child;
}
// (before the lock's own handlers, which let go and exit: what draws is ended first)
const endedWithMe = () => {
  for (const s of ["SIGINT", "SIGTERM", "SIGHUP"] as const) process.once(s, () => child && endAll(child.pid));
};

/** Heavy work of the processor: after the measure, if there is one. */
async function after(a: Asked): Promise<number> {
  endedWithMe();
  await afterMeasure(a.label);
  return await start(a.cmd).exited;
}

async function here(a: Asked): Promise<number> {
  endedWithMe();
  const inside = alreadyIn();
  // (before the queue: what cannot tell anything new does not wait for the Mac either. Twice, not once: this command is not known — a program
  // built elsewhere, a file git ignores may have changed under the same words. In front of someone: never refused, and no verdict)
  const what: Pick<Line, "host" | "commit" | "dirty" | "tree" | "ask"> | null =
    inside || a.now ? null : { ...whereNow(), ask: askOf([a.cmd, String(a.maxMin)]) };
  const red = what && !a.again ? sameRed(readLines(), what, 2) : null;
  if (red) {
    console.error(`lab-run: ${a.label} — ${refused(red)}`);
    return 77;
  }
  let release = () => {};
  if (!inside && a.now) {
    const shown = showNow(`${a.label} (${a.now})`);
    release = shown.end;
    const h = shown.beside;
    console.error(
      h
        ? `lab-run: ${a.label} — at once, ${a.now}; beside « ${h.label} »${h.calm ? ", a measure: marked spoiled, its session is to do it again" : ""}`
        : `lab-run: ${a.label} — at once, ${a.now}; the others wait for its end`,
    );
  } else if (!inside) release = await chromeLock(a.label, a.calm);
  if (a.calm && !(await quiet(() => loadavg()[0]!, Bun.sleep, Number(process.env.KERR_CALM_LOAD ?? 4)))) {
    release();
    console.error(`lab-run: ${a.label} — not run: load ${loadavg()[0]!.toFixed(1)}, the machine never went quiet`);
    return 75;
  }
  const t0 = Date.now();
  if (what) console.error(`lab-run: ${a.label} — its turn${version ? ` (file-labo ${version})` : ""}`);
  const { pid, exited } = start(a.cmd, { ...process.env, ...(inside ? {} : { [LAB_RUN]: String(process.pid) }) });
  if (process.platform === "darwin")
    Bun.spawn(["caffeinate", "-dimsu", "-w", String(pid)], { stdio: ["ignore", "ignore", "ignore"] }).unref();
  let over = false;
  const timer = setTimeout(() => {
    over = true;
    console.error(`lab-run: ${a.label} — over ${a.maxMin} min, ended (--max)`);
    endAll(pid);
  }, a.maxMin * 60_000);
  // (an older tree's tool inside waits for the lock held here, for ever: said and ended in seconds, not at --max — 46 min of the Mac on 1 Jan 2027)
  let stuck = "";
  const judged = new Set<string>();
  const watch = inside
    ? undefined
    : setInterval(() => {
        const w = stuck || over ? null : selfWaiter(process.pid, judged);
        if (!w) return;
        stuck = `pid ${w.pid} (${w.label}) waits for the lock this packet holds`;
        console.error(
          `lab-run: ${a.label} — ended: ${stuck}. Its tree is older than 1 Jan 2027: merge main there, or put « export KERR_CHROME_LOCK=0 » at the head of the packet's script`,
        );
        endAll(pid);
      }, 3000);
  const exit = await exited;
  clearTimeout(timer);
  clearInterval(watch);
  const by = a.calm && !inside ? spoiledBy() : null;
  release();
  const code = stuck ? 76 : over ? 124 : by ? 78 : exit;
  const s = Math.round((Date.now() - t0) / 1000);
  if (by)
    console.error(`lab-run: ${a.label} — measure spoiled by « ${by} » (its own exit: ${exit}): its figures are worth nothing, do it again`);
  if (what) {
    note([
      {
        ...what,
        run: `lab-run-${t0}-${process.pid}`,
        file: a.label,
        at: t0,
        v: code === 0 ? "pass" : "fail",
        s,
        ...(code === 0 ? {} : { why: stuck || (over ? `over ${a.maxMin} min` : by ? `${SPOILED}${by}` : `exit ${code}`) }),
      },
    ]);
  }
  if (!inside) console.error(`lab-run: ${a.label} — done in ${s} s, exit ${code}; the Mac is free`);
  return code;
}

const SSH = ["BatchMode=yes", "ConnectTimeout=10", "ServerAliveInterval=15", "ControlMaster=no", "ControlPath=none"].flatMap((o) => [
  "-o",
  o,
]);
const toHost = (h: ReturnType<typeof labHost>, script: string, input?: string): number =>
  spawnSync("ssh", [...SSH, h.name, remoteCommand(h, script)], {
    input,
    stdio: [input === undefined ? "ignore" : "pipe", "inherit", "inherit"],
  }).status ?? 255;

/** There: this script sent as one file (the runner's base holds whatever tree was sent last), the command a job of the runner's queue. */
async function there(a: Asked & { host: string }): Promise<number> {
  const h = labHost(a.host);
  if (h.os !== "mac") return fail(`${h.name}: Macs only`);
  const no = closed(h.name);
  if (no) {
    fail(no);
    return 77;
  }
  const built = await Bun.build({ entrypoints: [import.meta.path], target: "bun" });
  if (!built.success) return fail(`this script does not build: ${built.logs.join(" ")}`);
  const id = `${new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 19).replace(/[-:]/g, "").replace("T", "-")}-${
    a.label
      .normalize("NFD")
      .replace(/[^\w]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "lab-run"
  }-${process.pid}`;
  const js = `~/.kerr-lab/bin/lab-run-${id}.js`;
  const cmd = `${h.bun} ${js} --label ${quoted(a.label)} --max ${a.maxMin}${a.calm ? " --calm" : ""}${a.again ? ` --again ${quoted(a.again)}` : ""} -- ${quoted(a.cmd)}; c=$?; rm -f ${js}; exit $c`;
  const job = Buffer.from(JSON.stringify({ cmd, gpu: true, headed: true, hold: 0, host: h.name })).toString("base64");
  const runner = `${h.bun} ${h.dir}/base/scripts/remote-runner.ts`;
  const run = (script: string, input?: string) => toHost(h, script, input);
  const sent = run(
    `mkdir -p ~/.kerr-lab/bin ${h.dir}/runs/${id}/.job && cat > ${js} && ${runner} start ${id} ${job}`,
    await built.outputs[0]!.text(),
  );
  if (sent !== 0) return fail(`${h.name}: not started (${sent})`);
  if (a.detach) return 0;
  const code = run(`${runner} follow ${id}`);
  if (code === 255) console.error(`lab-run: the link to ${h.name} dropped, the job goes on: bun scripts/remote.ts logs ${id} -f`);
  return code;
}

function fail(why: string): number {
  console.error(`lab-run: ${why}`);
  return 2;
}

const WRAPPER = `#!/bin/sh
# The lab's queue for a program of any repository: FILE-LABO.md, beside this file, says how.
exec "$HOME/.bun/bin/bun" "$HOME/.kerr-lab/bin/lab-run.js" "$@"
`;

/** This Mac's copy, put in place by itself: written whole beside, then in one go; the one before kept. Never under a run or its queue. */
function settle(js: string, guide: string, commit: string): number {
  const busy = [holder(), ...waiters(), ...shownNow()].find(Boolean);
  if (busy) {
    console.error(`lab-run: not installed: « ${busy.label} » (pid ${busy.pid}) holds the queue or waits in it; once it is empty`);
    return 75;
  }
  const bin = join(LAB_DIR, "bin");
  mkdirSync(bin, { recursive: true });
  const put = (name: string, text: string, mode = 0o644) => {
    writeFileSync(join(bin, `${name}.new`), text);
    chmodSync(join(bin, `${name}.new`), mode);
    renameSync(join(bin, `${name}.new`), join(bin, name));
  };
  const to = join(bin, "lab-run.js");
  if (existsSync(to)) copyFileSync(to, join(bin, "lab-run.previous.js"));
  put("lab-run.js", js);
  put("file-labo", WRAPPER, 0o755);
  put("FILE-LABO.md", guide);
  if (firstRules()) console.error(`lab-run: ${POLICY} written, it was missing: kerr-mini reserved`);
  console.error(`lab-run: ${to} made from ${commit}; to go back: cp ${join(bin, "lab-run.previous.js")} ${to}`);
  return 0;
}

/** The copy other repositories call, made from this tree, for this Mac or another: there, it puts itself in place. */
async function install(host?: string): Promise<number> {
  const { commit, dirty } = whereNow();
  const guide = readFileSync(join(import.meta.dir, "../docs/FILE-LABO.md"), "utf8");
  const said = `${commit}${dirty ? "+" : ""}`;
  const built = await Bun.build({
    entrypoints: [import.meta.path],
    target: "bun",
    define: { LAB_RUN_VERSION: JSON.stringify(said), LAB_RUN_GUIDE: JSON.stringify(guide) },
  });
  if (!built.success) return fail(`this script does not build: ${built.logs.join(" ")}`);
  const js = await built.outputs[0]!.text();
  if (!host) return settle(js, guide, said);
  const h = labHost(host);
  if (h.os !== "mac") return fail(`${h.name}: Macs only`);
  const at = `~/.kerr-lab/bin/install-${process.pid}.js`;
  return toHost(h, `mkdir -p ~/.kerr-lab/bin && cat > ${at} && ${h.bun} ${at} --settle; c=$?; rm -f ${at}; exit $c`, js);
}

if (import.meta.main) {
  const [only, ...more] = process.argv.slice(2);
  if (only === "--version" && !more.length) {
    console.log(version || `the tree's own, ${whereNow().commit}`);
    process.exit(0);
  }
  if (only === "--install" && (!more.length || (more.length === 2 && more[0] === "--host")))
    process.exit(version ? fail("--install is run from the tree, not from a copy") : await install(more[1]));
  if (only === "--settle" && version) process.exit(settle(readFileSync(import.meta.path, "utf8"), LAB_RUN_GUIDE, version));
  const a = asked(process.argv.slice(2));
  process.exit(typeof a === "string" ? fail(a) : a.host ? await there({ ...a, host: a.host }) : await (a.after ? after(a) : here(a)));
}
