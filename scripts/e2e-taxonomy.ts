#!/usr/bin/env bun
/**
 * E2E Taxonomy & Diagnostic Value Auditor (Pilier 5 — docs/VERIFICATION-FORMELLE.md).
 *
 * Scans every `tests/e2e/*.e2e.test.ts` file (and `tests/e2e/probes/`, `scripts/media/` once migrated)
 * and classifies each file into one of 6 actionable buckets:
 *   - gate             : Core fast regression gates (< 60s, high diagnostic value)
 *   - journey          : End-to-end player journeys (J6, apprendre-*, missions)
 *   - functional       : Targeted feature / flight / rendering regression tests
 *   - probe-perf       : GPU/CPU benchmarks, A/B, frame-cost, thermal, stalls, probes (→ tests/e2e/probes/)
 *   - tool-media       : Promo films, video capture, screenshots, galleries, demos (→ scripts/media/)
 *   - candidate-archive: Zero-assertion scripts, permanently skipped, or superseded milestone temp tests
 *
 * Usage:
 *   bun scripts/e2e-taxonomy.ts            # Summary table
 *   bun scripts/e2e-taxonomy.ts --json     # Structured JSON (consumed by Dashboard)
 *   bun scripts/e2e-taxonomy.ts --report <path.md>  # Full Markdown triage report
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";

const ROOT = resolve(import.meta.dir, "..");

export type E2eClass = "gate" | "journey" | "functional" | "probe-perf" | "tool-media" | "candidate-archive";

export interface E2eAuditEntry {
  file: string;
  name: string;
  cls: E2eClass;
  reasons: string[];
  expects: number;
  tests: number;
  skipped: number;
  durationHeader: string | null;
  hasDoneWhen: boolean;
  lines: number;
  usesRecordPromo: boolean;
  isMilestoneTemp: boolean;
  action: "keep" | "move-media" | "move-probes" | "review-archive";
}

const CORE_GATES = new Set([
  "ui-graph-census",
  "bh-api",
  "smoke",
  "title-screen",
  "pause-menu",
  "settings-screen",
  "a11y",
  "jet-flight",
  "a320-start",
  "a320-wheel",
  "space-flight",
  "foot-mode",
  "airport-ui",
  "tars",
  "crew",
  "gis-viewer",
]);

const JOURNEY_RE = /^(j6-|apprendre-|journey-|mission-|parcours-|campaign-)/i;
const MEDIA_NAME_RE = /(promo|film|cine|video|shot|snap|gallery|thumb|poster|demo|trailer|record|capture|tour|showcase|reel|marketing)/i;
const PROBE_NAME_RE =
  /(bench|cost|-ms$|perf|probe|audit|diag|-ab$|^ab-|thermal|fps|profile|spike|stall|budget|measure|fiche|timing|compile-time|memory|vram|load-time|startup-time|j0-)/i;
const MILESTONE_TEMP_RE =
  /^(j[0-57-9]-|s[0-6]-|v2-|w[0-9]{1,2}-|pr[0-9]-|lu-|g[0-7]-|rv[0-9]-|t[0-9]-|q[0-9]-|h[0-9]-|r[0-9]-|cm[0-9]-|ck[0-9]-)/i;

function scanDir(relDir: string): string[] {
  const full = resolve(ROOT, relDir);
  if (!existsSync(full)) return [];
  return readdirSync(full)
    .filter((f) => f.endsWith(".e2e.test.ts") && !f.startsWith("zz-"))
    .sort()
    .map((f) => join(relDir, f));
}

export function auditAllE2e(): {
  total: number;
  counts: Record<E2eClass, number>;
  entries: E2eAuditEntry[];
} {
  const files = [...scanDir("tests/e2e"), ...scanDir("tests/e2e/probes"), ...scanDir("scripts/media")];
  const entries: E2eAuditEntry[] = [];
  const counts: Record<E2eClass, number> = {
    gate: 0,
    journey: 0,
    functional: 0,
    "probe-perf": 0,
    "tool-media": 0,
    "candidate-archive": 0,
  };

  for (const rel of files) {
    const src = readFileSync(resolve(ROOT, rel), "utf8");
    const name = basename(rel, ".e2e.test.ts");
    const lines = src.split("\n").length;
    const expects = (src.match(/\bexpect\s*\(/g) ?? []).length;
    const tests = (src.match(/\b(?:test|it)\s*\(/g) ?? []).length;
    const skipped = (src.match(/\b(?:test|it)\.skip\s*\(/g) ?? []).length;
    const durMatch = src.match(/Duration:\s*([^\n]+)/i);
    const durationHeader = durMatch ? durMatch[1]!.trim() : null;
    const hasDoneWhen = /Done when:/i.test(src);
    const usesRecordPromo = /\brecordPromo\b|\bpageFilm\b|\bPROMO_/.test(src);
    const isMilestoneTemp = MILESTONE_TEMP_RE.test(name);

    const reasons: string[] = [];
    let cls: E2eClass = "functional";
    let action: E2eAuditEntry["action"] = "keep";

    if (rel.startsWith("scripts/media/")) {
      cls = "tool-media";
      action = "keep";
      reasons.push("migrated to scripts/media/");
    } else if (rel.startsWith("tests/e2e/probes/")) {
      cls = "probe-perf";
      action = "keep";
      reasons.push("migrated to tests/e2e/probes/");
    } else if (CORE_GATES.has(name)) {
      cls = "gate";
      reasons.push("core gate suite");
    } else if (usesRecordPromo || MEDIA_NAME_RE.test(name)) {
      cls = "tool-media";
      action = "move-media";
      if (usesRecordPromo) reasons.push("uses recordPromo/pageFilm");
      if (MEDIA_NAME_RE.test(name)) reasons.push("media/film/capture tool name");
    } else if (PROBE_NAME_RE.test(name)) {
      cls = "probe-perf";
      action = "move-probes";
      reasons.push("benchmark/perf/probe/audit measurement");
    } else if (JOURNEY_RE.test(name)) {
      cls = "journey";
      reasons.push("end-to-end player journey / lesson");
    } else if (expects === 0 || (tests > 0 && skipped >= tests)) {
      cls = "candidate-archive";
      action = "review-archive";
      if (expects === 0) reasons.push("0 expect() assertions (diagnostic/manual script)");
      if (tests > 0 && skipped >= tests) reasons.push("all tests skipped");
    } else if (isMilestoneTemp) {
      cls = "candidate-archive";
      action = "review-archive";
      reasons.push("historical milestone-prefixed test (check if superseded by contracts/gates)");
    } else {
      cls = "functional";
      reasons.push("targeted feature regression");
    }

    counts[cls]++;
    entries.push({
      file: rel,
      name,
      cls,
      reasons,
      expects,
      tests,
      skipped,
      durationHeader,
      hasDoneWhen,
      lines,
      usesRecordPromo,
      isMilestoneTemp,
      action,
    });
  }

  return { total: entries.length, counts, entries };
}

function renderMarkdown(audit: ReturnType<typeof auditAllE2e>): string {
  const { total, counts, entries } = audit;
  const zeroExpect = entries.filter((e) => e.expects === 0);
  const allSkipped = entries.filter((e) => e.tests > 0 && e.skipped >= e.tests);
  const noHeader = entries.filter((e) => !e.hasDoneWhen);

  const md: string[] = [
    "# Rapport de tri des E2E — 693 fichiers (`tests/e2e/`)",
    "",
    `**Date :** ${new Date().toISOString().slice(0, 10)} · **Total analysé :** ${total} fichiers E2E`,
    "",
    "> **Aucune suppression n'a été effectuée.** Ce rapport prépare la validation de Sam avant tout déplacement ou nettoyage.",
    "",
    "## 1. Synthèse par classe",
    "",
    "| Classe | Nombre | % | Action proposée |",
    "|---|---:|---:|---|",
    `| \`gate\` (socle CI rapide) | ${counts.gate} | ${((counts.gate / total) * 100).toFixed(1)} % | **Conserver & verrouiller** dans \`tests/e2e/\` |`,
    `| \`journey\` (parcours joueur / cours) | ${counts.journey} | ${((counts.journey / total) * 100).toFixed(1)} % | **Conserver** (validation de jalon) |`,
    `| \`functional\` (régressions ciblées) | ${counts.functional} | ${((counts.functional / total) * 100).toFixed(1)} % | **Conserver** (puis fusionner les doublons) |`,
    `| \`probe-perf\` (benchs, A/B, sondes) | ${counts["probe-perf"]} | ${((counts["probe-perf"] / total) * 100).toFixed(1)} % | **Déplacer** vers \`tests/e2e/probes/\` |`,
    `| \`tool-media\` (films promo, captures) | ${counts["tool-media"]} | ${((counts["tool-media"] / total) * 100).toFixed(1)} % | **Déplacer** vers \`scripts/media/\` |`,
    `| \`candidate-archive\` (0 assertion / skip / jalon temporaire) | ${counts["candidate-archive"]} | ${((counts["candidate-archive"] / total) * 100).toFixed(1)} % | **Revue → archiver ou supprimer** |`,
    "",
    "### Indicateurs de qualité diagnostique",
    `- Fichiers avec **0 \`expect()\`** : **${zeroExpect.length}** (outils/scripts déguisés en tests)`,
    `- Fichiers **100 % \`test.skip\`** : **${allSkipped.length}**`,
    `- Fichiers sans en-tête \`Done when:\` : **${noHeader.length}**`,
    "",
  ];

  const section = (title: string, cls: E2eClass, limit = 100) => {
    const list = entries.filter((e) => e.cls === cls);
    md.push(`## ${title} (${list.length})`, "");
    if (list.length === 0) {
      md.push("_Aucun fichier._", "");
      return;
    }
    md.push("| Fichier | `expect()` | Tests | Motif |", "|---|---:|---:|---|");
    for (const e of list.slice(0, limit)) {
      md.push(`| \`${e.file}\` | ${e.expects} | ${e.tests}${e.skipped ? ` (${e.skipped} skip)` : ""} | ${e.reasons.join("; ")} |`);
    }
    if (list.length > limit) md.push(`| _… et ${list.length - limit} autres_ | | | |`);
    md.push("");
  };

  section("2. Outils vidéo / promo / capture → `scripts/media/`", "tool-media", 120);
  section("3. Sondes, benchmarks & audits perf → `tests/e2e/probes/`", "probe-perf", 120);
  section("4. Candidats archivage / suppression (0 assertion, skip, jalons historiques)", "candidate-archive", 120);
  section("5. Suite `gate` (socle rapide)", "gate", 50);
  section("6. Parcours joueur (`journey`)", "journey", 50);

  return md.join("\n");
}

if (import.meta.main) {
  const audit = auditAllE2e();
  const reportIdx = process.argv.indexOf("--report");
  if (reportIdx >= 0 && process.argv[reportIdx + 1]) {
    const outPath = resolve(ROOT, process.argv[reportIdx + 1]!);
    writeFileSync(outPath, renderMarkdown(audit), "utf8");
    console.log(`Wrote E2E triage report to ${outPath} (${audit.total} files).`);
  } else if (process.argv.includes("--json")) {
    console.log(JSON.stringify(audit, null, 2));
  } else {
    console.log(`E2E Taxonomy Audit — ${audit.total} files:`);
    for (const [cls, n] of Object.entries(audit.counts)) {
      console.log(`  ${cls.padEnd(20)} ${String(n).padStart(4)} (${((n / audit.total) * 100).toFixed(1)} %)`);
    }
  }
}
