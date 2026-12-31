// Another program's GPU test in the lab's queue (docs/E2E.md §2): Kerr in Rust, a native window, a render off screen — whatever draws on
// a lab Mac and is not this repository's e2e. It waits its turn with them, holds the Mac while it runs, and lets go however it ends.
//
//   bun scripts/lab-run.ts --label "kerr-rust: référence" [--max 30] -- <command…>              on this Mac
//   bun scripts/lab-run.ts --host kerr-mini --label "…" [--max 30] [--detach] -- '<command>'     on the Mac mini
//
//   --label    who holds the Mac, as the others read it (lab-monitor, the dashboard, « chrome-lock: waiting — held by … »)
//   --max <m>  ended after so many minutes once its turn has come (30): a hung window never blocks the lab
//   --calm     a measure of speed: its turn come, waits for the machine to be quiet (load under 4 over the last minute, 5 min at most);
//              never quiet, nothing runs (75): the lock keeps other windows away, not compilers
//   --detach   (--host) back at once with the job's id
//
// Here: ~/.kerr-lab/chrome.lock, the lock of every test Chrome (lib/chrome-lock.ts), taken in arrival order. There: a job of the remote
// runner (GPU queue first, then the same lock), its log and state read by `bun scripts/remote.ts logs <id> -f | status | cancel <id>`; what
// the command writes in the folder it starts in ($PWD) is kept with it (`remote.ts fetch <id>`).
// The command: its words as given, or a single quoted line for the shell. Its output and exit code pass through (124: over --max; 75: --calm, never quiet).
// A lab-run started by a lab-run is already in: it does not wait for its parent. One line per run in the e2e's journal of verdicts.
import { spawnSync } from "node:child_process";
import { loadavg } from "node:os";
import { chromeLock, holder } from "./lib/chrome-lock";
import { note, whereNow } from "./lib/e2e-journal";
import { labHost, remoteCommand, takeHost } from "./lib/lab-hosts";
import { processes } from "./lib/procs";
import { shellJoin } from "./lib/shell";

export interface Asked {
  host?: string;
  label: string;
  maxMin: number;
  detach: boolean;
  calm: boolean;
  /** the command line for the shell */
  cmd: string;
}

/** The options before `--`, the command after; a mistake said, never guessed. */
export function asked(args: string[]): Asked | string {
  const cut = args.indexOf("--");
  if (cut < 0 || cut === args.length - 1) return "no command: bun scripts/lab-run.ts --label <who: what> -- <command…>";
  const opts = args.slice(0, cut);
  const out: Asked = { host: takeHost(opts), label: "", maxMin: 30, detach: false, calm: false, cmd: shellJoin(args.slice(cut + 1)) };
  while (opts.length) {
    const o = opts.shift();
    if (o === "--label") out.label = (opts.shift() ?? "").trim();
    else if (o === "--max") out.maxMin = Number(opts.shift());
    else if (o === "--detach") out.detach = true;
    else if (o === "--calm") out.calm = true;
    else return `unknown option ${o}`;
  }
  if (!out.label || out.label.startsWith("--")) return '--label is needed: who holds the Mac, e.g. "kerr-rust: référence"';
  if (!(out.maxMin > 0)) return "--max: minutes, more than 0";
  if (out.detach && !out.host) return "--detach goes with --host";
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

const PARENT = "KERR_LAB_RUN";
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

async function here(a: Asked): Promise<number> {
  let child: ReturnType<typeof Bun.spawn> | undefined;
  // (before the lock's own handlers, which let go and exit: what draws is ended first)
  for (const s of ["SIGINT", "SIGTERM", "SIGHUP"] as const) process.once(s, () => child && endAll(child.pid));
  const inside = !!process.env[PARENT] && holder()?.pid === Number(process.env[PARENT]);
  const release = inside ? () => {} : await chromeLock(a.label);
  if (a.calm && !(await quiet(() => loadavg()[0]!, Bun.sleep))) {
    release();
    console.error(`lab-run: ${a.label} — not run: load ${loadavg()[0]!.toFixed(1)}, the machine never went quiet`);
    return 75;
  }
  const t0 = Date.now();
  if (!inside) console.error(`lab-run: ${a.label} — its turn`);
  child = Bun.spawn(["/bin/sh", "-c", a.cmd], {
    stdio: ["inherit", "inherit", "inherit"],
    env: { ...process.env, ...(inside ? {} : { [PARENT]: String(process.pid) }) },
  });
  if (process.platform === "darwin")
    Bun.spawn(["caffeinate", "-dimsu", "-w", String(child.pid)], { stdio: ["ignore", "ignore", "ignore"] }).unref();
  let over = false;
  const timer = setTimeout(() => {
    over = true;
    console.error(`lab-run: ${a.label} — over ${a.maxMin} min, ended (--max)`);
    endAll(child.pid);
  }, a.maxMin * 60_000);
  const exit = await child.exited;
  clearTimeout(timer);
  release();
  const code = over ? 124 : exit;
  const s = Math.round((Date.now() - t0) / 1000);
  if (!inside) {
    note([
      {
        ...whereNow(),
        run: `lab-run-${t0}-${process.pid}`,
        file: a.label,
        at: t0,
        v: code === 0 ? "pass" : "fail",
        s,
        ...(code === 0 ? {} : { why: over ? `over ${a.maxMin} min` : `exit ${code}` }),
      },
    ]);
    console.error(`lab-run: ${a.label} — done in ${s} s, exit ${code}; the Mac is free`);
  }
  return code;
}

/** There: this script sent as one file (the runner's base holds whatever tree was sent last), the command a job of the runner's queue. */
async function there(a: Asked & { host: string }): Promise<number> {
  const h = labHost(a.host);
  if (h.os !== "mac") return fail(`${h.name}: Macs only`);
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
  const cmd = `${h.bun} ${js} --label ${quoted(a.label)} --max ${a.maxMin}${a.calm ? " --calm" : ""} -- ${quoted(a.cmd)}; c=$?; rm -f ${js}; exit $c`;
  const job = Buffer.from(JSON.stringify({ cmd, gpu: true, headed: true, hold: 0, host: h.name })).toString("base64");
  const runner = `${h.bun} ${h.dir}/base/scripts/remote-runner.ts`;
  const ssh = [
    "-o",
    "BatchMode=yes",
    "-o",
    "ConnectTimeout=10",
    "-o",
    "ServerAliveInterval=15",
    "-o",
    "ControlMaster=no",
    "-o",
    "ControlPath=none",
  ];
  const run = (script: string, input?: string) =>
    spawnSync("ssh", [...ssh, h.name, remoteCommand(h, script)], {
      input,
      stdio: [input === undefined ? "ignore" : "pipe", "inherit", "inherit"],
    }).status ?? 255;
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

if (import.meta.main) {
  const a = asked(process.argv.slice(2));
  process.exit(typeof a === "string" ? fail(a) : a.host ? await there({ ...a, host: a.host }) : await here(a));
}
