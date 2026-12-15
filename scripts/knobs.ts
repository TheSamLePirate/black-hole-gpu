// PLAN-REGLAGES-MACHINES A5 (RM0) — the knobs' table: every setting that touches the image or its cost (src/quality/knobs.ts), its
// class (precision / content / look / world / tool — D6: only precision gives way automatically), why, whether the game already turns
// it by itself, where it is in the UI (src/ui/schema.ts: section, effect) and what changing it does to the loadings (the graph's LOAD-6
// labels: recompile, reload).
//
//   bun scripts/knobs.ts            the table on stdout
//   bun scripts/knobs.ts --write    regenerate the annex of docs/PLAN-REGLAGES-MACHINES.md (between its markers)
//   bun scripts/knobs.ts --check    the annex up to date (tests/knobs.test.ts holds the classification itself)

import { CURRENT_LOAD_GRAPH } from "../src/load/graph/current";
import { KNOBS, type KnobClass } from "../src/quality/knobs";
import { SCHEMA } from "../src/ui/schema";

const ROOT = new URL("..", import.meta.url).pathname;
const DOC = `${ROOT}docs/PLAN-REGLAGES-MACHINES.md`;
const BEGIN = "<!-- knobs:begin (bun scripts/knobs.ts --write) -->";
const END = "<!-- knobs:end -->";
const args = new Set(process.argv.slice(2));

const ORDER: KnobClass[] = ["precision", "content", "look", "world", "tool"];
const NAME: Record<KnobClass, string> = {
  precision: "précision",
  content: "contenu",
  look: "rendu (goût)",
  world: "monde",
  tool: "outil",
};

export function table(): string {
  const recompile = new Set<string>(CURRENT_LOAD_GRAPH.settings.recompile);
  const reload = new Set<string>(CURRENT_LOAD_GRAPH.settings.reload);
  const ui = new Map(SCHEMA.map((d) => [d.key as string, d as { section?: string; effect?: string }]));
  const rows = Object.entries(KNOBS).map(([k, v]) => ({ k, ...v! }));
  const count = (c: KnobClass) => rows.filter((r) => r.cls === c).length;
  const o: string[] = [
    "_Généré par `bun scripts/knobs.ts --write` depuis `src/quality/knobs.ts`, `src/ui/schema.ts` et le graphe des chargements. Ne pas éditer à la main._",
    "",
    `${rows.length} réglages : ${ORDER.map((c) => `${count(c)} ${NAME[c]}`).join(", ")}. D6 : seule la précision cède d'office pour tenir le plancher ; un réglage de contenu réglé d'office par la machine est signalé (**à trancher**).`,
    "",
    "| réglage | classe | ce qu'on perd en le baissant | d'office | interface (section · effet) | chargement |",
    "|---|---|---|---|---|---|",
  ];
  for (const c of ORDER)
    for (const r of rows.filter((x) => x.cls === c)) {
      const d = ui.get(r.k);
      const load = recompile.has(r.k) ? "recompile" : reload.has(r.k) ? "recharge" : "—";
      const auto = r.auto ? (c === "content" ? `**${r.auto} — à trancher (D6)**` : r.auto) : "—";
      o.push(`| \`${r.k}\` | ${NAME[c]} | ${r.why} | ${auto} | ${d?.section ?? "?"} · ${d?.effect ?? "—"} | ${load} |`);
    }
  return o.join("\n");
}

if (import.meta.main) {
  const doc = await Bun.file(DOC).text();
  const a = doc.indexOf(BEGIN),
    b = doc.indexOf(END);
  if (args.has("--write")) {
    if (a < 0 || b < a) throw new Error("markers not found in docs/PLAN-REGLAGES-MACHINES.md");
    await Bun.write(DOC, `${doc.slice(0, a + BEGIN.length)}\n\n${table()}\n\n${doc.slice(b)}`);
    console.log("PLAN-REGLAGES-MACHINES: the knobs' annex regenerated");
  } else if (args.has("--check")) {
    const ok = a >= 0 && b > a && doc.slice(a + BEGIN.length, b).trim() === table().trim();
    if (!ok) {
      console.log("the knobs' annex of docs/PLAN-REGLAGES-MACHINES.md is not up to date: bun scripts/knobs.ts --write");
      process.exit(1);
    }
    console.log("the knobs' annex is up to date.");
  } else console.log(table());
}
