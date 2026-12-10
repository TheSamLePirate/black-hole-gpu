#!/usr/bin/env bun
// The iPad's runs, kept in one structured register — Sam, 10 Dec 2026: « garde un fichier structuré des tests iPad, histoire de voir
// si on avance… et combien de tests se passent mal… pas qu'on tourne en rond ». PLAN-REGLAGES-MACHINES M2; docs/IPAD-TESTS.md.
//
// Read from the runs fetched from kerr-mini (remote-results/<id>/meta.json and log — remote.ts fetches them at a run's end): every run
// on the iPad — an e2e (E2E_DEVICE=ipad) or scripts/ipad.ts —, its commit, its start's memory, the furthest step it reached, how it
// ended (passed, the GPU process lost, the memory not back, failed, cancelled), the page's and the GPU process's peaks, the lowest
// height a flight came down to. Notes by hand (what a run tried) in docs/progress/reglages-machines/ipad-runs-notes.json, by run id.
//
//   bun scripts/ipad-runs.ts            the summary in the terminal (counts by test and outcome, the last runs)
//   bun scripts/ipad-runs.ts --write    and the register written: ipad-runs.jsonl (one line a run) and ipad-runs.md (the page)
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const RESULTS = "remote-results";
const DIR = "docs/progress/reglages-machines";
const NOTES = join(DIR, "ipad-runs-notes.json");

export type Outcome = "pass" | "lost-gpu" | "memory-not-back" | "fail" | "held" | "cancelled" | "running";
export interface IpadRun {
  id: string;
  /** the run's start, UTC */
  at: string;
  kind: "e2e" | "diag";
  /** the e2e's file (its name without .e2e.test.ts), or ipad.ts's command and scene */
  test: string;
  commit: string;
  exit: number | null;
  durationS: number | null;
  /** the device's available memory at the start (the estimate, MiB) */
  startAvailMiB: number | null;
  outcome: Outcome;
  /** the furthest step reached (e2e: « n/m · its label ») */
  stage: string | null;
  /** a flight's lowest height over the ground seen in its samples [m] */
  lowestAglM: number | null;
  pagePeakMiB: number | null;
  gpuPeakMiB: number | null;
  /** jetsam's least count of the available memory through the run (MiB) */
  jetsamLeastMiB: number | null;
  /** the first error said */
  why: string | null;
  note: string | null;
}

const num = (s: string | undefined) => (s === undefined ? null : Number(s));

/** One run read from its meta and log (null: not an iPad run). */
export function readRun(id: string, meta: Record<string, unknown>, log: string, note: string | null = null): IpadRun | null {
  const cmd = String(meta.cmd ?? "");
  const e2e = /E2E_DEVICE=ipad/.test(cmd);
  const diag = /scripts\/ipad\.ts/.test(cmd);
  if (!e2e && !diag) return null;
  const test = e2e
    ? (cmd.match(/tests\/e2e\/(\S+?)\.e2e\.test\.ts/)?.[1] ?? cmd.match(/\be2e\s+(\S+)/)?.[1] ?? "e2e")
    : `ipad.ts ${cmd.match(/ipad\.ts (\w+)/)?.[1] ?? "?"}${cmd.match(/--scene (\S+)/) ? ` ${cmd.match(/--scene (\S+)/)![1]}` : ""}`;
  const exit = typeof meta.exit === "number" ? meta.exit : null;
  const created = Number(meta.created ?? meta.started ?? 0);
  const ended = Number(meta.ended ?? 0);
  const steps = [...log.matchAll(/Étape (\d+\/\d+) · ([^·\n]+?) ·/g)];
  const last = steps.at(-1);
  const lost =
    /killing process \d+ \[com\.apple\.WebKit\.GPU\]|GPUProcessProxy::gpuProcessExited: reason=Crash|ipad: LOST|the page reloaded mid-flight/.test(
      log,
    );
  const notBack = /the iPad's memory not back/.test(log);
  const passed = /\(pass\)/.test(log) && !/\(fail\)/.test(log);
  // (the GPU process lost before a cancel — a run that polled on after the loss, cancelled by hand — counts as lost)
  const outcome: Outcome =
    meta.state !== "done"
      ? "running"
      : notBack
        ? "memory-not-back"
        : lost
          ? "lost-gpu"
          : exit === 143 || exit === 130
            ? "cancelled"
            : e2e
              ? passed && exit === 0
                ? "pass"
                : "fail"
              : exit === 0
                ? "held"
                : "fail";
  // (a flight's samples only — « 12 s LAND · 230 m over the ground · 140 kt » —, not the placing's line)
  const agl = [...log.matchAll(/ (\d+) m over the ground · \d+ kt/g)].map((m) => Number(m[1]));
  const pages = [
    ...[...log.matchAll(/page (\d+) MiB/g)].map((m) => Number(m[1])),
    ...[...log.matchAll(/content=(\d+)/g)].map((m) => Number(m[1])),
  ];
  const gpus = [
    ...[...log.matchAll(/GPU process (\d+) MiB/g)].map((m) => Number(m[1])),
    ...[...log.matchAll(/MEM \S+ gpu=(\d+)/g)].map((m) => Number(m[1])),
  ];
  const jetsam = [...log.matchAll(/memorystatus_available_pages:? (\d+)/g)].map((m) => Math.round((Number(m[1]) * 16) / 1024));
  const least = num(log.match(/available memory \(jetsam's count\) at least (\d+)/)?.[1]);
  const why =
    log
      .match(/^error: (.+)$/m)?.[1]
      ?.replace(/\s+/g, " ")
      .slice(0, 200) ?? null;
  return {
    id,
    at: created ? new Date(created).toISOString().slice(0, 16).replace("T", " ") : id,
    kind: e2e ? "e2e" : "diag",
    test,
    commit: String(meta.commit ?? "?").slice(0, 9),
    exit,
    durationS: created && ended ? Math.round((ended - created) / 1000) : null,
    startAvailMiB: num(log.match(/ipad: start: (\d+) MiB/)?.[1] ?? log.match(/DEVICE before: (\d+) MiB/)?.[1]),
    outcome,
    stage: last ? `${last[1]} · ${last[2]!.trim()}` : null,
    lowestAglM: agl.length ? Math.min(...agl) : null,
    pagePeakMiB: pages.length ? Math.max(...pages) : null,
    gpuPeakMiB: gpus.length ? Math.max(...gpus) : null,
    jetsamLeastMiB: least ?? (jetsam.length ? Math.min(...jetsam) : null),
    why,
    note,
  };
}

export function readAll(root = RESULTS): IpadRun[] {
  const notes: Record<string, string> = existsSync(NOTES) ? JSON.parse(readFileSync(NOTES, "utf8")) : {};
  if (!existsSync(root)) return [];
  const runs: IpadRun[] = [];
  for (const id of readdirSync(root).sort()) {
    const m = join(root, id, "meta.json");
    if (!existsSync(m)) continue;
    let meta: Record<string, unknown>;
    try {
      meta = JSON.parse(readFileSync(m, "utf8"));
    } catch {
      continue;
    }
    const log = existsSync(join(root, id, "log")) ? readFileSync(join(root, id, "log"), "utf8") : "";
    const r = readRun(id, meta, log, notes[id] ?? null);
    if (r) runs.push(r);
  }
  return runs;
}

const OUTCOMES: Outcome[] = ["pass", "held", "lost-gpu", "memory-not-back", "fail", "cancelled", "running"];
const FR: Record<Outcome, string> = {
  pass: "réussi",
  held: "tenu (diag)",
  "lost-gpu": "GPU perdu",
  "memory-not-back": "mémoire pas revenue",
  fail: "échec",
  cancelled: "annulé",
  running: "en cours",
};

/** Counts by test and outcome. */
export function tally(runs: IpadRun[]) {
  const by = new Map<string, Record<Outcome, number>>();
  for (const r of runs) {
    const t = by.get(r.test) ?? (Object.fromEntries(OUTCOMES.map((o) => [o, 0])) as Record<Outcome, number>);
    t[r.outcome]++;
    by.set(r.test, t);
  }
  return by;
}

function page(runs: IpadRun[]) {
  const e2e = runs.filter((r) => r.kind === "e2e");
  const t = tally(runs);
  const cell = (v: unknown) => (v === null || v === undefined ? "—" : String(v).replace(/\|/g, "\\|"));
  const lines = [
    "# Registre des essais sur l'iPad",
    "",
    "Tenu par `bun scripts/ipad-runs.ts --write` à partir des runs rapatriés de kerr-mini (`remote-results/<id>/meta.json` et `log`) ;",
    "les notes à la main par run dans [ipad-runs-notes.json](ipad-runs-notes.json), les données dans [ipad-runs.jsonl](ipad-runs.jsonl).",
    "Demande de Sam (10 déc. 2026) : voir si on avance, combien d'essais se passent mal, ne pas tourner en rond. Ne pas éditer à la main :",
    "relancer le script (les runs non rapatriés n'y sont pas).",
    "",
    `**${runs.length} runs** sur l'iPad (${e2e.length} e2e, ${runs.length - e2e.length} diagnostics \`ipad.ts\`), du ${runs[0]?.at ?? "—"} au ${runs.at(-1)?.at ?? "—"} UTC.`,
    "",
    "## Issues par test",
    "",
    `| test | ${OUTCOMES.map((o) => FR[o]).join(" | ")} | total |`,
    `|---|${OUTCOMES.map(() => "---:").join("|")}|---:|`,
    ...[...t.entries()]
      .sort((a, b) => Object.values(b[1]).reduce((x, y) => x + y, 0) - Object.values(a[1]).reduce((x, y) => x + y, 0))
      .map(([k, v]) => `| ${k} | ${OUTCOMES.map((o) => v[o] || "").join(" | ")} | ${Object.values(v).reduce((x, y) => x + y, 0)} |`),
    "",
    "## Les e2e, un par ligne",
    "",
    "Étape : la plus avancée atteinte. Mémoire : la disponible estimée au départ (≈ 1,1 Gio au-dessus de ce que compte jetsam). Page et",
    "GPU : les pics relevés (Mio). Plus bas : la hauteur la plus basse d'un vol (m).",
    "",
    "| # | départ (UTC) | test | commit | mémoire au départ | étape | issue | plus bas | page | GPU | note / cause |",
    "|---:|---|---|---|---:|---|---|---:|---:|---:|---|",
    ...e2e.map(
      (r, i) =>
        `| ${i + 1} | ${r.at} | ${r.test} | \`${r.commit}\` | ${cell(r.startAvailMiB)} | ${cell(r.stage)} | **${FR[r.outcome]}** | ${cell(r.lowestAglM)} | ${cell(r.pagePeakMiB)} | ${cell(r.gpuPeakMiB)} | ${cell(r.note ?? r.why)} |`,
    ),
    "",
  ];
  return lines.join("\n");
}

if (import.meta.main) {
  const runs = readAll();
  const t = tally(runs);
  console.log(`${runs.length} iPad runs (${runs.filter((r) => r.kind === "e2e").length} e2e)`);
  for (const [k, v] of t)
    console.log(
      `  ${k.padEnd(40)} ${OUTCOMES.filter((o) => v[o])
        .map((o) => `${o} ${v[o]}`)
        .join(" · ")}`,
    );
  console.log("last e2e:");
  for (const r of runs.filter((x) => x.kind === "e2e").slice(-8))
    console.log(
      `  ${r.at} ${r.test} ${r.commit} start ${r.startAvailMiB ?? "?"} MiB · ${r.stage ?? "—"} · ${r.outcome}${r.lowestAglM !== null ? ` · down to ${r.lowestAglM} m` : ""}`,
    );
  if (process.argv.includes("--write")) {
    writeFileSync(join(DIR, "ipad-runs.jsonl"), `${runs.map((r) => JSON.stringify(r)).join("\n")}\n`);
    writeFileSync(join(DIR, "ipad-runs.md"), page(runs));
    console.log(`written: ${DIR}/ipad-runs.jsonl, ${DIR}/ipad-runs.md`);
  }
}
