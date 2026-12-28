#!/usr/bin/env bun
// What the e2e said, for good (docs/PLAN-VERIFICATION-RAPIDE.md lot 8) — the journal written by every run (scripts/lib/e2e-journal.ts):
//
//   bun scripts/e2e-verdicts.ts                 the last 30 days: runs, hours, the red ones, the unstable ones, the longest
//   bun scripts/e2e-verdicts.ts landing         one file's history (a name or a part of one)
//   bun scripts/e2e-verdicts.ts --fetch         kerr-mini's journal brought here first
//   bun scripts/e2e-verdicts.ts --triage <md>   every e2e file by what is known of it: seen passing, red, never run again
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { auditAllE2e, type E2eAuditEntry } from "./e2e-taxonomy";
import { budgetOf, JOURNAL, type Line, readLines, settled, shortName } from "./lib/e2e-journal";
import { labHost, remoteCommand } from "./lib/lab-hosts";

const ROOT = resolve(import.meta.dir, "..");
const NIGHTS = join(ROOT, "docs/progress/verification/nightly-contracts.jsonl");
const DAY = 86_400_000;

/** The nightly's contracts, as lines of the journal. */
export function nightLines(jsonl: string): Line[] {
  return jsonl
    .split("\n")
    .filter(Boolean)
    .map((l) => {
      const n = JSON.parse(l) as {
        at: string;
        commit: string;
        host: string;
        name: string;
        ok: boolean;
        pass: number;
        fail: number;
        ms: number;
        note?: string;
      };
      return {
        run: `night-${n.at}`,
        file: n.name,
        at: Date.parse(n.at),
        host: n.host,
        commit: n.commit,
        dirty: false,
        v: n.ok ? "pass" : "fail",
        s: Math.round(n.ms / 1000),
        pass: n.pass,
        fail: n.fail,
        ...(n.note ? { why: n.note } : {}),
      } as Line;
    });
}

/** Everything known here: this Mac's journal, the ones brought back, the nights. */
export function allLines(): Line[] {
  const dir = dirname(JOURNAL);
  const files = existsSync(dir) ? readdirSync(dir).filter((f) => /^e2e-verdicts.*\.jsonl$/.test(f)) : [];
  const nights = existsSync(NIGHTS) ? nightLines(readFileSync(NIGHTS, "utf8")) : [];
  return settled([...files.flatMap((f) => readLines(join(dir, f))), ...nights]);
}

/** Files that passed and failed on the same code, on the same machine: the code did not change, the test did. */
export function unstable(lines: Line[]): { file: string; commit: string; pass: number; fail: number }[] {
  const by = new Map<string, { file: string; commit: string; pass: number; fail: number }>();
  for (const l of lines) {
    if (l.dirty || !l.commit || (l.v !== "pass" && l.v !== "fail")) continue;
    const k = `${l.host} ${l.commit} ${l.file}`;
    const r = by.get(k) ?? { file: l.file, commit: l.commit, pass: 0, fail: 0 };
    r[l.v]++;
    by.set(k, r);
  }
  return [...by.values()].filter((r) => r.pass && r.fail).sort((a, b) => b.pass + b.fail - a.pass - a.fail);
}

/** passing: its last verdict is a pass; red: a failure; again: run again after its first three days, its verdict not known; first: only
 *  seen in those days; unseen: no run found; young: written less than two weeks ago, not judged */
export type Standing = "passing" | "red" | "again" | "first" | "unseen" | "young";

export function standing(lines: Line[], born: number, now: number): Standing {
  const judged = lines.filter((l) => l.v === "pass" || l.v === "fail").at(-1);
  const again = lines.some((l) => l.at > born + 3 * DAY);
  if (now - born < 14 * DAY) return judged?.v === "fail" ? "red" : "young";
  if (!lines.length) return "unseen";
  if (!again) return "first";
  return judged ? (judged.v === "pass" ? "passing" : "red") : "again";
}

/** When each e2e file came into the repository [ms], whatever folder it is in now. */
function births(): Map<string, number> {
  const p = Bun.spawnSync(["git", "log", "--diff-filter=A", "--format=@%ct", "--name-only", "--", "tests/e2e", "scripts/media"], {
    cwd: ROOT,
  });
  const out = new Map<string, number>();
  let t = 0;
  // (newest first: the oldest addition is the last seen)
  for (const l of p.stdout.toString().split("\n")) {
    if (l.startsWith("@")) t = Number(l.slice(1)) * 1000;
    else if (l.endsWith(".e2e.test.ts")) out.set(shortName(l), t);
  }
  return out;
}

const day = (t: number) => new Date(t).toISOString().slice(0, 10);
const min = (s: number) => (s < 90 ? `${Math.round(s)} s` : `${Math.round(s / 60)} min`);

function triage(path: string, lines: Line[]) {
  const born = births();
  const now = Date.now();
  const by = Map.groupBy(lines, (l) => l.file);
  const rows = auditAllE2e().entries.map((e) => {
    const L = by.get(e.name) ?? [];
    return { e, L, born: born.get(e.name) ?? now, st: standing(L, born.get(e.name) ?? now, now) };
  });
  type Row = (typeof rows)[number];
  const SAID: Record<Standing, string> = {
    passing: "relancé, dernier verdict vert",
    red: "dernier verdict rouge",
    again: "relancé, verdict inconnu",
    first: "vu seulement dans ses trois premiers jours",
    unseen: "aucun lancement retrouvé",
    young: "moins de 14 jours",
  };
  const CLS: Record<E2eAuditEntry["cls"], string> = {
    gate: "socle",
    journey: "parcours",
    functional: "régression ciblée",
    "probe-perf": "mesure, A/B, sonde",
    "tool-media": "film, capture",
    "candidate-archive": "jalon ancien ou sans assertion",
  };
  const classes = Object.keys(CLS) as E2eAuditEntry["cls"][];
  const states = Object.keys(SAID) as Standing[];
  const count = (c: E2eAuditEntry["cls"], s: Standing) => rows.filter((r) => r.e.cls === c && r.st === s).length;
  const asleep = (r: Row) => r.st === "first" || r.st === "unseen";
  const table = (rs: Row[]) => [
    "| Fichier | Né le | Dernier lancement connu | Verdict | Durée écrite |",
    "|---|---|---|---|---|",
    ...rs
      .sort((a, b) => a.born - b.born || a.e.name.localeCompare(b.e.name))
      .map((r) => {
        const last = r.L.at(-1);
        const judged = r.L.filter((l) => l.v === "pass" || l.v === "fail").at(-1);
        const b = budgetOf(readFileSync(join(ROOT, r.e.file), "utf8"));
        const why = judged?.v === "fail" && judged.why ? ` : ${judged.why.replace(/[|\n]/g, " ").slice(0, 120)}` : "";
        return `| \`${r.e.name}\` | ${day(r.born)} | ${last ? day(last.at) : "—"} | ${judged ? (judged.v === "pass" ? "vert" : "rouge") + why : "—"} | ${b ? min(b) : "—"} |`;
      }),
    "",
  ];
  const section = (title: string, rs: Row[]) => (rs.length ? [`## ${title} (${rs.length})`, "", ...table(rs)] : []);
  const md = [
    "# Tri des e2e",
    "",
    `Écrit par \`bun scripts/e2e-verdicts.ts --triage\` le ${day(now)}. **Rien n'est supprimé ni déplacé : la liste est pour Sam.**`,
    "",
    `${rows.length} fichiers. Les lancements viennent du journal des verdicts, des nuits de kerr-mini et du relevé des conversations du 28 décembre`,
    "2026 (depuis le 3 octobre). Un lancement fait à la main hors d'une conversation peut manquer : « aucun lancement retrouvé » n'est pas",
    "« jamais lancé ».",
    "",
    `| Nature | ${states.map((s) => SAID[s]).join(" | ")} |`,
    `|---|${states.map(() => "---:|").join("")}`,
    ...classes.map((c) => `| ${CLS[c]} | ${states.map((s) => count(c, s)).join(" | ")} |`),
    "",
    ...section(
      "1. Dernier verdict rouge : à réparer ou à retirer",
      rows.filter((r) => r.st === "red"),
    ),
    ...section(
      "2. Régressions et parcours endormis : à rejouer une fois, puis garder ou archiver",
      rows.filter((r) => asleep(r) && /^(gate|journey|functional)$/.test(r.e.cls)),
    ),
    ...section(
      "3. Mesures et sondes endormies : à archiver, sauf besoin dit",
      rows.filter((r) => asleep(r) && r.e.cls === "probe-perf"),
    ),
    ...section(
      "4. Films et captures endormis : à garder s'ils refont un film publié",
      rows.filter((r) => asleep(r) && r.e.cls === "tool-media"),
    ),
    ...section(
      "5. Jalons anciens ou sans assertion : à archiver",
      rows.filter((r) => asleep(r) && r.e.cls === "candidate-archive"),
    ),
  ];
  writeFileSync(path, `${md.join("\n").trimEnd()}\n`);
  console.log(`e2e-verdicts: ${rows.length} files → ${path}`);
  for (const s of states) console.log(`  ${String(rows.filter((r) => r.st === s).length).padStart(4)}  ${s}`);
}

function fetchFrom(host: string) {
  const h = labHost(host);
  const p = Bun.spawnSync(
    ["ssh", "-S", "none", "-o", "BatchMode=yes", "-o", "ConnectTimeout=8", h.name, remoteCommand(h, "cat ~/.kerr-lab/e2e-verdicts.jsonl")],
    { stdout: "pipe", stderr: "pipe", timeout: 30_000 },
  );
  const text = p.stdout.toString();
  if (p.exitCode !== 0) {
    console.error(`e2e-verdicts: nothing brought from ${host} — ${p.stderr.toString().trim() || `exit ${p.exitCode}`}`);
    return;
  }
  writeFileSync(join(dirname(JOURNAL), `e2e-verdicts-${host}.jsonl`), text);
  console.log(`e2e-verdicts: ${text.split("\n").length - 1} lines from ${host}`);
}

if (import.meta.main) {
  const argv = process.argv.slice(2);
  if (argv.includes("--fetch")) fetchFrom("kerr-mini");
  const lines = allLines();
  const out = argv[argv.indexOf("--triage") + 1];
  const name = argv.find((a) => !a.startsWith("-"));
  if (argv.includes("--triage")) {
    if (!out || out.startsWith("-")) throw new Error("bun scripts/e2e-verdicts.ts --triage <file.md>");
    triage(resolve(out), lines);
  } else if (name) {
    for (const l of lines.filter((x) => x.file.includes(name)))
      console.log(
        `${new Date(l.at).toISOString().slice(0, 16)}  ${l.v.padEnd(5)} ${(l.s ? min(l.s) : "").padStart(7)}  ${l.file}  ${l.host} ${l.commit}${l.dirty ? "+" : ""}${l.why ? `\n    ${l.why}` : ""}`,
      );
  } else {
    const recent = lines.filter((l) => l.at > Date.now() - 30 * DAY);
    const n = (v: string) => recent.filter((l) => l.v === v).length;
    const hours = (L: Line[]) => (L.reduce((s, l) => s + (l.s ?? 0), 0) / 3600).toFixed(1);
    console.log(
      `30 days: ${recent.length} runs of ${new Set(recent.map((l) => l.file)).size} files, ${hours(recent)} h — ${n("pass")} passed, ${n("fail")} failed, ${n("none") + n("begun")} without a verdict`,
    );
    const last = [...Map.groupBy(lines, (l) => l.file)].flatMap(([, L]) => L.filter((l) => l.v === "pass" || l.v === "fail").slice(-1));
    const red = last.filter((l) => l.v === "fail" && l.at > Date.now() - 30 * DAY);
    console.log(`\nred at their last verdict: ${red.length}`);
    for (const l of red.slice(-20)) console.log(`  ${day(l.at)} ${l.file}${l.why ? ` — ${l.why.slice(0, 140)}` : ""}`);
    const shaky = unstable(recent);
    console.log(`\nunstable (passed and failed on the same commit): ${shaky.length}`);
    for (const r of shaky.slice(0, 20)) console.log(`  ${r.file} ${r.commit} — ${r.pass} passed, ${r.fail} failed`);
    console.log("\nthe hours, by file:");
    const cost = [...Map.groupBy(recent, (l) => l.file)].map(([f, L]) => ({ f, L, s: L.reduce((s, l) => s + (l.s ?? 0), 0) }));
    for (const c of cost.sort((a, b) => b.s - a.s).slice(0, 12)) console.log(`  ${hours(c.L).padStart(5)} h  ${c.f} (${c.L.length} runs)`);
  }
}
