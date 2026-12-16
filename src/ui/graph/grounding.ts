// Bidirectional codebase grounding verifier for UiGraph:
//   - Forward (Graph ⊆ Code): every declared file, DOM anchor, topbar ID, __bh root, and TARS key exists in src/.
//   - Reverse (Code ⊆ Graph): every topBar.add() button, onEscape() file, kit.modal() file, TARS interface.open key,
//     and document.body.classList flag in src/ is present in the graph (proves static completeness).

import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { Glob } from "bun";
import type { UiGraph } from "./schema.ts";

export interface GroundingIssue {
  kind:
    | "missing-file"
    | "missing-anchor"
    | "missing-topbar-id"
    | "topbar-modes-mismatch"
    | "lab-sections-mismatch"
    | "lab-menu-mismatch"
    | "missing-tars-tool"
    | "missing-bh-root"
    | "missing-tars-open"
    | "uncovered-topbar-add"
    | "uncovered-escape-file"
    | "uncovered-modal-file"
    | "uncovered-tars-open"
    | "uncovered-body-flag"
    | "uncovered-body-append";
  subject: string;
  detail: string;
}

const INFRA_ESCAPE_FILES = new Set(["src/ui/keys.ts", "src/ui/kit/index.ts", "src/ui/menu/router.ts"]);
const INFRA_MODAL_FILES = new Set(["src/ui/kit/index.ts"]);

export async function groundUiGraph(graph: UiGraph, repoRoot = process.cwd()): Promise<GroundingIssue[]> {
  const issues: GroundingIssue[] = [];
  const fileCache = new Map<string, string>();

  const read = async (rel: string): Promise<string | null> => {
    if (fileCache.has(rel)) return fileCache.get(rel)!;
    const abs = resolve(repoRoot, rel);
    if (!existsSync(abs)) return null;
    const text = await Bun.file(abs).text();
    fileCache.set(rel, text);
    return text;
  };

  const indexHtml = (await read("index.html")) ?? "";
  const styleCss = (await read("src/style.css")) ?? "";
  const mainTs = (await read("src/main.ts")) ?? "";
  const topbarTs = (await read("src/ui/topbar.ts")) ?? "";
  const automationTs = (await read("src/automation.ts")) ?? "";

  // ===== FORWARD (Graph ⊆ Code) =====
  for (const s of graph.surfaces) {
    const src = await read(s.file);
    if (src === null) {
      issues.push({ kind: "missing-file", subject: s.id, detail: `File not found: ${s.file}` });
      continue;
    }
    const siblingCss = s.file.endsWith(".ts") ? ((await read(s.file.replace(/\.ts$/, ".css"))) ?? "") : "";
    const found =
      src.includes(s.domAnchor) || siblingCss.includes(s.domAnchor) || indexHtml.includes(s.domAnchor) || styleCss.includes(s.domAnchor);
    if (!found) {
      issues.push({
        kind: "missing-anchor",
        subject: s.id,
        detail: `DOM anchor "${s.domAnchor}" not found in ${s.file} (nor sibling CSS / index.html / style.css).`,
      });
    }

    if (s.automation.bh?.startsWith("__bh.")) {
      const rootKey = s.automation.bh.split(".")[1]!;
      const hasKey =
        automationTs.includes(`${rootKey}:`) ||
        automationTs.includes(`${rootKey},`) ||
        automationTs.includes(`${rootKey}(`) ||
        automationTs.includes(`"${rootKey}"`);
      if (!hasKey) {
        issues.push({
          kind: "missing-bh-root",
          subject: s.id,
          detail: `__bh root "${rootKey}" (from ${s.automation.bh}) not found in src/automation.ts.`,
        });
      }
    }

    if (s.automation.tars?.startsWith("interface.open:")) {
      const key = s.automation.tars.slice("interface.open:".length);
      if (!mainTs.includes(`"${key}"`) && !mainTs.includes(`${key}:`)) {
        issues.push({
          kind: "missing-tars-open",
          subject: s.id,
          detail: `TARS interface.open key "${key}" not found in src/main.ts.`,
        });
      }
    }
  }

  // (the bar's elements are built in main.ts and topbar.ts, the ship's groups in the flight HUD, the time's in the transport bar
  //  — V10 lot 5: the measured bar, tests/e2e/topbar-map.e2e.test.ts —; an id built from a template, `tb-chip-${key}`, is
  //  grounded by its prefix's template and its key written in the same file)
  const barTs = [mainTs, topbarTs, indexHtml, (await read("src/ui/flighthud.ts")) ?? "", (await read("src/ui/transport.ts")) ?? ""];
  const templated = (src: string, domId: string) => {
    const m = /^(.*-)([a-z0-9]+)$/.exec(domId);
    return !!m && src.includes(`${m[1]}\${key}`) && src.includes(`"${m[2]}"`);
  };
  for (const tb of graph.topbar) {
    const found = barTs.some((src) => src.includes(tb.domId) || templated(src, tb.domId));
    if (!found) {
      issues.push({
        kind: "missing-topbar-id",
        subject: tb.id,
        detail: `Topbar DOM id "${tb.domId}" not found in src/main.ts, src/ui/topbar.ts, index.html, src/ui/flighthud.ts or src/ui/transport.ts.`,
      });
    }
  }

  for (const kr of graph.keyRules) {
    if ((await read(kr.file)) === null) {
      issues.push({ kind: "missing-file", subject: kr.id, detail: `File not found: ${kr.file}` });
    }
  }
  for (const me of graph.mapEngines) {
    if ((await read(me.file)) === null) {
      issues.push({ kind: "missing-file", subject: me.id, detail: `File not found: ${me.file}` });
    }
  }
  for (const w of graph.wheels) {
    if ((await read(w.file)) === null) {
      issues.push({ kind: "missing-file", subject: w.id, detail: `File not found: ${w.file}` });
    }
  }

  // ===== REVERSE COMPLETENESS (Code ⊆ Graph) =====
  const surfaceFiles = new Set(graph.surfaces.map((s) => s.file));
  const bodyFlags = new Set(graph.bodyFlags);
  const tarsOpenKeys = new Set(
    graph.surfaces
      .map((s) => s.automation.tars)
      .filter((t): t is string => Boolean(t?.startsWith("interface.open:")))
      .map((t) => t.slice("interface.open:".length)),
  );

  // R1. Every topBar.add({ id: "..." }) in src/main.ts — presence AND runtime modes[] parity
  const ALL4_SORTED = ["foot", "free", "photo", "ship"].join(",");
  const topbarByDomId = new Map(graph.topbar.map((t) => [t.domId, t]));
  for (const m of mainTs.matchAll(/topBar\.add\(\s*\{([\s\S]*?)\}\s*\)/g)) {
    const body = m[1]!;
    const idM = body.match(/id:\s*"([^"]+)"/);
    if (!idM) continue;
    const id = idM[1]!;
    const spec = topbarByDomId.get(id);
    if (!spec) {
      issues.push({
        kind: "uncovered-topbar-add",
        subject: id,
        detail: `topBar.add({ id: "${id}" }) in src/main.ts is missing from UiGraph.topbar.`,
      });
      continue;
    }
    const modesM = body.match(/modes:\s*\[([^\]]*)\]/);
    const codeModes = modesM
      ? [...modesM[1]!.matchAll(/"([^"]+)"/g)]
          .map((x) => x[1]!)
          .sort()
          .join(",")
      : ALL4_SORTED;
    const graphModes = [...spec.shownInModes].sort().join(",");
    if (codeModes !== graphModes) {
      issues.push({
        kind: "topbar-modes-mismatch",
        subject: id,
        detail: `topBar.add("${id}") has modes [${codeModes}] in src/main.ts, but UiGraph.topbar has shownInModes [${graphModes}].`,
      });
    }
  }

  // R1b. Labo sections in UiGraph.menus ("lab:sections") must match SECTIONS in src/ui/schema.ts
  const schemaTs = (await read("src/ui/schema.ts")) ?? "";
  const sectionsMatch = schemaTs.match(/export const SECTIONS[^=]*=\s*\[([\s\S]*?)\];/);
  const labMenu = graph.menus.find((m) => m.id === "lab:sections");
  if (sectionsMatch && labMenu) {
    const codeSections = [...sectionsMatch[1]!.matchAll(/id:\s*"([^"]+)"/g)].map((x) => x[1]!);
    const graphSections = [...labMenu.items];
    if (codeSections.join(",") !== graphSections.join(",")) {
      issues.push({
        kind: "lab-sections-mismatch",
        subject: "lab:sections",
        detail: `SECTIONS in src/ui/schema.ts is [${codeSections.join(", ")}], but UiGraph.menus["lab:sections"] has [${graphSections.join(", ")}].`,
      });
    }
  }

  // R1c. The Labo's ⋯ menu ("lab:more") is LAB_MORE_ITEMS in src/ui/panel.ts, each item drawn there (`item("<id>", …)`); an item's
  // other ways in (EW4, 16 Dec 2026: the machine sheet) exist — its __bh path's members in src/automation.ts, its TARS tool's name
  // in src/ai/game-tools.ts
  const panelTs = (await read("src/ui/panel.ts")) ?? "";
  const moreMatch = panelTs.match(/export const LAB_MORE_ITEMS\s*=\s*\[([\s\S]*?)\]/);
  const moreMenu = graph.menus.find((m) => m.id === "lab:more");
  if (moreMatch && moreMenu) {
    const codeItems = [...moreMatch[1]!.matchAll(/"([^"]+)"/g)].map((x) => x[1]!);
    const drawn = codeItems.filter((id) => new RegExp(`item\\(\\s*"${id}"`).test(panelTs));
    if (codeItems.join(",") !== moreMenu.items.join(",") || drawn.length !== codeItems.length) {
      issues.push({
        kind: "lab-menu-mismatch",
        subject: "lab:more",
        detail: `LAB_MORE_ITEMS in src/ui/panel.ts is [${codeItems.join(", ")}] (drawn: ${drawn.join(", ")}), but UiGraph.menus["lab:more"] has [${moreMenu.items.join(", ")}].`,
      });
    }
  }
  const gameToolsTs = (await read("src/ai/game-tools.ts")) ?? "";
  for (const menu of graph.menus) {
    for (const [item, a] of Object.entries(menu.automation ?? {})) {
      if (!menu.items.includes(item))
        issues.push({
          kind: "lab-menu-mismatch",
          subject: `${menu.id}:${item}`,
          detail: `automation given for "${item}", not an item of ${menu.id}.`,
        });
      const path = a.bh?.startsWith("__bh.") ? a.bh.split(".").slice(1) : [];
      if (a.bh && (!path.length || !path.every((k) => automationTs.includes(`${k}:`) || automationTs.includes(`${k}(`))))
        issues.push({
          kind: "missing-bh-root",
          subject: `${menu.id}:${item}`,
          detail: `__bh path ${a.bh} not found in src/automation.ts.`,
        });
      if (a.tars && !gameToolsTs.includes(`name: "${a.tars}"`))
        issues.push({
          kind: "missing-tars-tool",
          subject: `${menu.id}:${item}`,
          detail: `TARS tool "${a.tars}" not found in src/ai/game-tools.ts.`,
        });
    }
  }

  // R1d. A surface's own actions (B4/C1, 16 Dec 2026: the calibration's Stop, the Labo's « Loads » reading): each one's control drawn in
  // the surface's file (`"<domAnchor>-<id>"`, a "read" has none), its __bh path's members in src/automation.ts, its TARS tool's name
  // (and the action word after it, `"loads stop_calibration"`) in src/ai/game-tools.ts
  for (const s of graph.surfaces) {
    const src = (await read(s.file)) ?? "";
    for (const [id, a] of Object.entries(s.actions ?? {})) {
      if (id !== "read" && !src.includes(`"${s.domAnchor}-${id}"`))
        issues.push({
          kind: "missing-anchor",
          subject: `${s.id}:${id}`,
          detail: `the control "${s.domAnchor}-${id}" of action "${id}" not found in ${s.file}.`,
        });
      const path = a.bh?.startsWith("__bh.") ? a.bh.split(".").slice(1) : [];
      if (a.bh && (!path.length || !path.every((k) => automationTs.includes(`${k}:`) || automationTs.includes(`${k}(`))))
        issues.push({
          kind: "missing-bh-root",
          subject: `${s.id}:${id}`,
          detail: `__bh path ${a.bh} not found in src/automation.ts.`,
        });
      const [tool, word] = (a.tars ?? "").split(" ");
      if (a.tars && (!gameToolsTs.includes(`name: "${tool}"`) || (word && !gameToolsTs.includes(`"${word}"`))))
        issues.push({
          kind: "missing-tars-tool",
          subject: `${s.id}:${id}`,
          detail: `TARS tool "${a.tars}" not found in src/ai/game-tools.ts.`,
        });
    }
  }

  // R2. Every TARS interface.open key in src/main.ts
  const openMatch = mainTs.match(/const open:\s*Record<typeof p,\s*\(\)\s*=>\s*void>\s*=\s*\{([\s\S]*?)\};/);
  if (openMatch) {
    for (const m of openMatch[1]!.matchAll(/^\s*([a-zA-Z0-9_]+)\s*:/gm)) {
      const key = m[1]!;
      if (!tarsOpenKeys.has(key)) {
        issues.push({
          kind: "uncovered-tars-open",
          subject: key,
          detail: `TARS interface.open["${key}"] in src/main.ts is missing from UiGraph.surfaces.`,
        });
      }
    }
  }

  // R3, R4, R5. Scan src/**/*.ts for onEscape(), kit modal(), and document.body.classList flags
  for await (const rel of new Glob("src/**/*.ts").scan(repoRoot)) {
    if (rel.includes("/graph/")) continue;
    const txt = (await read(rel)) ?? "";
    if (/\bonEscape\s*\(/.test(txt) && !INFRA_ESCAPE_FILES.has(rel) && !surfaceFiles.has(rel)) {
      issues.push({
        kind: "uncovered-escape-file",
        subject: rel,
        detail: `File ${rel} calls onEscape() but has no surface in UiGraph.surfaces.`,
      });
    }
    if (/\bmodal\s*\(\s*\{/.test(txt) && !INFRA_MODAL_FILES.has(rel) && !surfaceFiles.has(rel)) {
      issues.push({
        kind: "uncovered-modal-file",
        subject: rel,
        detail: `File ${rel} calls modal() but has no surface in UiGraph.surfaces.`,
      });
    }
    if (/\bdocument\.body\.(append|appendChild|prepend)\s*\(/.test(txt) && !INFRA_MODAL_FILES.has(rel) && !surfaceFiles.has(rel)) {
      issues.push({
        kind: "uncovered-body-append",
        subject: rel,
        detail: `File ${rel} mounts DOM elements on document.body but has no surface in UiGraph.surfaces.`,
      });
    }
    for (const m of txt.matchAll(/document\.body\.classList\.(?:add|remove|toggle)\(\s*"([^"]+)"/g)) {
      const cls = m[1]!;
      if (!bodyFlags.has(cls)) {
        issues.push({
          kind: "uncovered-body-flag",
          subject: cls,
          detail: `document.body class "${cls}" (in ${rel}) is missing from UiGraph.bodyFlags.`,
        });
      }
    }
  }

  return issues;
}
