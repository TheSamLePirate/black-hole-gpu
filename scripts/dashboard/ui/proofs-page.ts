/**
 * The dashboard's « Proofs & Graphs » view (`#proofs`, docs/VERIFICATION-FORMELLE.md — CLAUDE.md « Les preuves, et ce
 * qu'elles valent »). Four tabs:
 *   - Vue d'ensemble (`#proofs`): the behaviour's proofs first — the explorers on the real code, their last results, what the
 *     change touches and how long proving it takes, a run launched from here —; then the four tiers of proof as a process (the
 *     explorers, the mutation bench, the e2e contracts, the AST guards) with what each proves and when it runs; the machines'
 *     and the interface's coverage, the ratchets, the mutation scores, the contracts;
 *   - Explorateurs (`#proofs/explorers`): every explorer by lot, its invariants and what they mean, its last run, its failures;
 *   - Graphes (`#proofs/graphs/<id>`): the declared machines coloured by coverage, the pillars' graphs — read in a viewer that
 *     zooms, moves, searches and goes full screen (ui/graph-viewer.ts);
 *   - Inventaire (`#proofs/inventory`): the AST inventory and textual guards (check:proofs), the settings, the HUDs, the e2e by
 *     class — not proofs of the behaviour, and said so.
 */
import type { BehaviourSnap, ExplorerRow, MachineGraph } from "../behaviour";
import type { ProofKind as ProofKindName } from "../../../src/verify/proof-map";
import { graphViewer, type GraphSpec } from "./graph-viewer";

export interface PillarGuide {
  id: string;
  title: string;
  shortTitle: string;
  whatItProves: string;
  howItWorks: string;
  metrics: string;
  properties: string[];
  invariants: { id: string; desc: string }[];
  mermaid: string;
}

export interface ProofsSnap {
  generatedAt: string;
  ok: boolean;
  totalMs: number;
  proofs: { id: string; label: string; status: "pass" | "fail" | "pending"; ms: number; output: string }[];
  /** the mutation bench's last score per domain (scripts/mutate.ts) */
  mutation: { domain: string; date: string; commit: string; mutants: number; killed: number; score: number; threshold: number }[];
  guides: PillarGuide[];
  uiSurfaces: {
    total: number;
    byKind: Record<string, number>;
    huds: { id: string; kind: string; file: string; zIndex: number }[];
    mermaid: string;
  };
  settings: { totalKeys: number; counts: Record<string, number>; byKind: Record<string, number>; violations: number };
  actions: { totalRemappables: number; totalBindings: number; byGroup: Record<string, number>; violations: number };
  e2e: {
    total: number;
    counts: Record<string, number>;
    gateFiles: string[];
    entries: {
      file: string;
      name: string;
      cls: string;
      expects: number;
      tests: number;
      skipped: number;
      reasons: string[];
      action: string;
    }[];
  };
}

export type ProofsChild = Node | string | number | false | null | undefined | ProofsChild[];

export interface LiveProof {
  id: string;
  title: string;
  state: string;
  started: number;
  counts: { pass: number; fail: number };
}

export interface ProofsPageDeps {
  h: (tag: string, attrs?: Record<string, unknown>, ...kids: ProofsChild[]) => HTMLElement;
  api: <T>(path: string, body?: unknown) => Promise<T>;
  toast: (msg: string, kind?: "ok" | "bad") => void;
  schedule: () => void;
  paint: (fresh?: boolean) => void;
  launchE2e: (names: string[], each: boolean) => Promise<void>;
  /** the proof runs going on (the explorers launched from here or elsewhere in the dashboard) */
  liveProofs: () => LiveProof[];
  /** a run started: its record known to the page (its lines followed) */
  adopt: (run: unknown) => void;
}

type Tab = "overview" | "explorers" | "graphs" | "inventory";
const TABS: [Tab, string][] = [
  ["overview", "Vue d'ensemble"],
  ["explorers", "Explorateurs"],
  ["graphs", "Graphes"],
  ["inventory", "Inventaire & E2E"],
];

const min = (s: number) => (s < 90 ? `${Math.round(s)} s` : `${Math.round(s / 60)} min`);
const ago = (iso: string | number) => {
  const t = typeof iso === "number" ? iso : Date.parse(iso);
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return "à l'instant";
  if (s < 3600) return `il y a ${Math.round(s / 60)} min`;
  if (s < 86400) return `il y a ${Math.round(s / 3600)} h`;
  return `il y a ${Math.round(s / 86400)} j`;
};
type Status = "ok" | "bad" | "none" | "stale";
// (« to prove again »: a file touching it changed since it ran, or it ran on another commit — behaviour.ts staleBy)
const statusOf = (e: ExplorerRow, _head: string): Status =>
  !e.last ? "none" : e.last.failures ? "bad" : e.staleBy.length ? "stale" : "ok";
const STATUS_TEXT: Record<Status, string> = { ok: "prouvé", bad: "échec", none: "jamais lancé", stale: "à re-prouver" };

export function createProofsPage(d: ProofsPageDeps): (() => HTMLElement) & { refresh: () => void } {
  const { h } = d;
  const st = {
    inv: null as ProofsSnap | null,
    beh: null as BehaviourSnap | null,
    loadingInv: false,
    loadingBeh: false,
    e2eClass: "all",
    q: "",
    xq: "",
    xFilter: "all" as "all" | "impacted" | "bad" | "none",
    open: new Set<string>(),
    showRaw: false,
    /** a machine shown as its graph or its matrix (a dense one — more than 60 arrows — as its matrix first) */
    gview: {} as Record<string, "graph" | "matrix">,
  };

  const loadBeh = async () => {
    if (st.loadingBeh) return;
    st.loadingBeh = true;
    try {
      st.beh = await d.api<BehaviourSnap>("/api/proofs/behaviour");
    } catch (e) {
      d.toast(String(e), "bad");
    } finally {
      st.loadingBeh = false;
      d.paint(false);
    }
  };
  const loadInv = async (refresh = false) => {
    if (st.loadingInv) return;
    st.loadingInv = true;
    d.schedule();
    try {
      st.inv = await d.api<ProofsSnap>(refresh ? "/api/proofs?refresh=1" : "/api/proofs");
      if (refresh)
        d.toast(
          `Gardes AST : ${st.inv.ok ? `${st.inv.proofs.length}/${st.inv.proofs.length} passent` : "ÉCHEC"} (${st.inv.totalMs} ms)`,
          st.inv.ok ? "ok" : "bad",
        );
    } catch (e) {
      d.toast(String(e), "bad");
    } finally {
      st.loadingInv = false;
      d.paint(false);
    }
  };
  const prove = async (mode: "all" | "impact" | "files", files?: string[]) => {
    try {
      const run = await d.api<{ id: string }>("/api/proofs/run", { mode, files });
      d.adopt(run);
      d.toast(
        mode === "all"
          ? "Tous les explorateurs lancés"
          : mode === "impact"
            ? "Les explorateurs du changement lancés"
            : `${files!.join(", ")} lancé`,
        "ok",
      );
      d.paint(false);
    } catch (e) {
      d.toast(String(e), "bad");
    }
  };

  const route = () => {
    const parts = location.hash.slice(1).split("/");
    const tab = (TABS.find(([t]) => t === parts[1])?.[0] ?? "overview") as Tab;
    return { tab, sel: decodeURIComponent(parts.slice(2).join("/")) };
  };

  // ---------------------------------------------------------------------------------------------- pieces

  const ring = (ok: number, stale: number, bad: number, total: number, size = 120) => {
    const r = size / 2 - 9;
    const c = 2 * Math.PI * r;
    const seg = (n: number, off: number, color: string) =>
      n
        ? `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="12" stroke-dasharray="${(n / total) * c} ${c}" stroke-dashoffset="${-(off / total) * c}" transform="rotate(-90 ${size / 2} ${size / 2})"/>`
        : "";
    return h("div", {
      class: "pv-ring",
      html: `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--line)" stroke-width="12"/>${seg(ok, 0, "var(--ok)")}${seg(stale, ok, "var(--warn)")}${seg(bad, ok + stale, "var(--bad)")}</svg><div class="pv-ring-c"><b>${ok}</b><span>/ ${total}</span></div>`,
    });
  };
  const dot = (s: Status) => h("span", { class: `pv-dot ${s}`, title: STATUS_TEXT[s] });
  const meter = (val: number, total: number, cls = "") =>
    h("div", { class: `pv-meter ${cls}` }, h("span", { style: { width: `${total ? Math.min(100, (val / total) * 100) : 0}%` } }));
  const chip = (text: string, title?: string, cls = "") => h("span", { class: `pv-chip ${cls}`, title }, text);

  const liveBanner = () => {
    const live = d.liveProofs().filter((r) => r.state === "running");
    if (!live.length) return null;
    return h(
      "div",
      { class: "pv-live" },
      ...live.map((r) =>
        h(
          "a",
          { href: `#live/${r.id}`, class: "pv-live-row" },
          h("span", { class: "spinner" }),
          h("b", {}, r.title),
          h("span", { class: "sub" }, `${r.counts.pass} ✓ · ${r.counts.fail} ✗ · depuis ${ago(r.started)}`),
          h("span", { class: "grow" }),
          h("span", { class: "badge acc" }, "suivre →"),
        ),
      ),
    );
  };

  // ---------------------------------------------------------------------------------------------- overview

  function overview(b: BehaviourSnap, inv: ProofsSnap | null): HTMLElement {
    const xs = b.explorers;
    const by = (s: Status) => xs.filter((e) => statusOf(e, b.head) === s).length;
    const ok = by("ok");
    const stale = by("stale");
    const bad = by("bad");
    const none = by("none");
    const tests = xs.reduce((a, e) => a + (e.last?.tests ?? 0), 0);
    const invariants = xs.reduce((a, e) => a + e.invariants.length, 0);
    const running = d.liveProofs().some((r) => r.state === "running");
    const impacted = xs.filter((e) => e.impacted);
    // (side by side on 8 workers — explore.ts --parallel —: the longest file, or the whole spread over the workers)
    const par = (l: ExplorerRow[]) => {
      const t = l.map((e) => e.last?.time ?? 50);
      return Math.max(0, ...t, t.reduce((s, x) => s + x, 0) / 8);
    };
    const verdict = bad ? "bad" : none || stale ? "warn" : "ok";
    const machines = b.coverage.filter((c) => c.id !== "ui-walk");
    const mWalked = machines.reduce((a, c) => a + c.walked, 0);
    const mTotal = machines.reduce((a, c) => a + c.total, 0);
    const walk = b.coverage.find((c) => c.id === "ui-walk");
    const ratchet = b.baselines.reduce((a, x) => a + x.items.length, 0);
    // (every domain the explorers name — one never run counts as not proved: the bench's own files list only those run)
    const doms = new Map(b.explorers.flatMap((e) => e.mutation.map((m) => [m.domain, m] as const)));
    const mutAll = doms.size;
    const mutOk = [...doms.values()].filter((m) => m.score !== null && m.score >= m.threshold).length;
    const mutNever = [...doms.values()].filter((m) => m.score === null).length;
    const contractsOk = b.contracts.filter((c) => c.ok).length;
    const nights = b.contracts.filter((c) => c.night).length;

    return h(
      "div",
      {},
      // the hero: the behaviour proved or not, and what to do now
      h(
        "div",
        { class: `pv-hero ${verdict}` },
        ring(ok, stale + none, bad, xs.length),
        h(
          "div",
          { class: "pv-hero-text" },
          h(
            "div",
            { class: "pv-eyebrow" },
            verdict === "ok"
              ? "✓ LE COMPORTEMENT EST PROUVÉ"
              : verdict === "bad"
                ? `✗ ${bad} EXPLORATEUR${bad > 1 ? "S" : ""} EN ÉCHEC`
                : `◐ ${stale + none} EXPLORATEUR${stale + none > 1 ? "S" : ""} À PROUVER`,
          ),
          h("h1", {}, `${xs.length} explorateurs · ${invariants} invariants${tests ? ` · ${tests} tests` : ""}`),
          h(
            "p",
            {},
            "Le vrai code du jeu, piloté dans toutes les suites de ses actions jusqu'à une profondeur, jugé par ses invariants et ses machines déclarées. ",
            b.full
              ? h(
                  "span",
                  {},
                  `Dernière preuve complète ${ago(b.full.at)} (${b.full.rev}) : ${b.full.files} fichiers, ${b.full.tests} tests, ${b.full.failures} échec(s), ${min(b.full.time)}.`,
                )
              : h(
                  "span",
                  { class: "pv-warn-text" },
                  "Aucune preuve complète gardée depuis le registre : « Tout prouver » la fait (≈ 25 min).",
                ),
          ),
          h(
            "div",
            { class: "pv-impact" },
            impacted.length
              ? [
                  h("b", {}, `${impacted.length} explorateur${impacted.length > 1 ? "s" : ""} à re-prouver`),
                  h(
                    "span",
                    { class: "sub" },
                    ` — leurs entrées ont changé depuis leur preuve (empreinte), ≈ ${min(par(impacted))} ; le pre-push l'exige pour ce qu'on pousse : `,
                  ),
                  ...impacted.map((e) => chip(e.name, e.staleBy.join(" ") || e.title, "acc")),
                ]
              : h("span", { class: "sub" }, "Chaque preuve tient sur le code actuel : ses entrées n'ont pas changé depuis (empreintes)."),
          ),
          h(
            "div",
            { class: "pv-acts" },
            h(
              "button",
              { class: "btn primary", disabled: running || !impacted.length, onclick: () => void prove("impact") },
              `▶ Prouver le changement${impacted.length ? ` (${impacted.length}, ≈ ${min(par(impacted))})` : ""}`,
            ),
            h("button", { class: "btn", disabled: running, onclick: () => void prove("all") }, `▶ Tout prouver (≈ ${min(par(xs))})`),
            h(
              "button",
              { class: "btn", disabled: st.loadingInv, onclick: () => void loadInv(true) },
              st.loadingInv ? "Gardes AST…" : "↻ Gardes AST (≈ 1 s)",
            ),
            h("span", { class: "grow" }),
            h("span", { class: "sub mono" }, `HEAD ${b.head} · lu ${b.at.slice(11, 19)} UTC`),
          ),
        ),
      ),
      liveBanner(),
      // the tiles
      h(
        "div",
        { class: "pv-tiles" },
        tile(
          "Explorateurs",
          `${ok}/${xs.length}`,
          `${stale} à re-prouver · ${none} jamais · ${bad} échec`,
          verdict,
          () => (location.hash = "proofs/explorers"),
        ),
        tile("Invariants", String(invariants), "lus sur l'état vivant, à chaque pas", "ok", () => (location.hash = "proofs/explorers")),
        tile(
          "Machines",
          `${mTotal ? Math.round((mWalked / mTotal) * 100) : 0} %`,
          `${mWalked}/${mTotal} arêtes tenues par un explorateur`,
          mWalked === mTotal ? "ok" : "warn",
          () => (location.hash = "proofs/graphs/escape"),
        ),
        walk
          ? tile(
              "Interface",
              `${walk.walked}/${walk.total}`,
              "transitions tirées par leur vrai déclencheur",
              walk.walked === walk.total ? "ok" : "warn",
              () => (location.hash = "proofs/graphs/ui-walk"),
            )
          : null,
        tile(
          "Cliquets",
          String(ratchet),
          `${b.baselines.length} lignes de base datées — peuvent baisser, jamais monter`,
          ratchet ? "warn" : "ok",
        ),
        tile(
          "Mutation",
          `${mutOk}/${mutAll}`,
          `domaines au-dessus du seuil de 90 %${mutNever ? ` · ${mutNever} jamais passé(s) au banc` : ""}`,
          mutOk === mutAll ? "ok" : mutNever && mutOk + mutNever === mutAll ? "warn" : "bad",
        ),
        tile(
          "Contrats e2e",
          `${contractsOk}/${b.contracts.length}`,
          "rapports de la vraie page",
          contractsOk === b.contracts.length ? "ok" : "warn",
        ),
      ),
      // the process: the four tiers of proof, what each proves, when it runs
      h("h2", { class: "sec" }, "Le processus — quatre niveaux de preuve"),
      h(
        "div",
        { class: "pv-tiers" },
        tier(
          1,
          "Explorateurs",
          "La preuve du comportement",
          "Le vrai code piloté dans toutes les suites d'actions, jugé à chaque pas par ses invariants et ses machines.",
          ["bun run check:impact", "avant chaque commit qui touche src/"],
          ["bun run check:explore", "à la fin d'un jalon (≈ 11 min sur 8 cœurs)"],
          verdict,
          `${ok}/${xs.length} prouvés`,
        ),
        tier(
          2,
          "Banc de mutation",
          "La preuve des preuves",
          "Chaque mutant est un défaut plausible écrit dans une copie du code ; l'explorateur du domaine doit le voir. Un domaine par explorateur, ou sa raison.",
          ["bun scripts/mutate.ts --domain <d>", "la nuit en CI, un job par domaine, seuil 90 %"],
          null,
          mutOk === mutAll ? "ok" : "warn",
          `${mutOk}/${mutAll} domaines`,
        ),
        tier(
          3,
          "Contrats e2e",
          "La vraie page",
          "ui-explore, ui-walk, settings-parity, topbar-map, topbar-states, ui-graph-census : leurs rapports gardés sont relus par des tests unitaires ; lancés à la main sur kerr-mini, de jour.",
          ["bun run e2e ui-walk", "à chaque refonte d'UI ou de parcours"],
          ["bun scripts/nightly-bench.ts fetch", `les passages de kerr-mini (${nights}/${b.contracts.length} ramenés)`],
          contractsOk === b.contracts.length ? "ok" : "warn",
          `${contractsOk}/${b.contracts.length} à jour`,
        ),
        tier(
          4,
          "Gardes AST",
          "L'inventaire, pas une preuve",
          "Chaque fichier, état, écouteur et réglage appartient à un pilier ; des gardes textuelles. ≈ 1 s.",
          ["bun run check:proofs", "dans bun run check et le pre-push"],
          null,
          inv ? (inv.ok ? "ok" : "bad") : "none",
          inv ? `${inv.proofs.filter((p) => p.status === "pass").length}/${inv.proofs.length} suites` : "…",
        ),
      ),
      h(
        "div",
        { class: "pv-flow" },
        ...[
          ["Changer src/", "le code"],
          ["proof-impact", "dit quoi prouver"],
          ["check:impact", "les explorateurs touchés"],
          ["Défaut → invariant", "témoins + et −"],
          ["commit · pre-push", "preuves fraîches, carte"],
          ["La nuit (CI)", "mutation"],
          ["Fin de jalon", "check:explore complet"],
        ].flatMap(([a, s], i) => [
          i ? h("span", { class: "pv-flow-arrow" }, "→") : null,
          h("div", { class: "pv-flow-step" }, h("b", {}, a), h("span", {}, s)),
        ]),
      ),
      // the proofs' map: every file of src/ by what proves it
      proofMapSection(b),
      // coverage, mutation · ratchets, contracts
      h(
        "div",
        { class: "pv-grid2" },
        h(
          "div",
          { class: "card" },
          h("h3", {}, "Couverture des machines et de l'interface"),
          ...b.coverage.map((c) =>
            h(
              "a",
              { class: "pv-cov", href: `#proofs/graphs/${c.id}` },
              h(
                "div",
                { class: "pv-cov-top" },
                h("b", {}, c.label),
                h("span", { class: "grow" }),
                h("span", { class: "mono" }, `${c.walked}/${c.total}`),
              ),
              meter(c.walked, c.total, c.walked === c.total ? "ok" : "warn"),
              h(
                "div",
                { class: "pv-cov-sub" },
                c.held === null ? dot("none") : dot(c.held ? "ok" : "bad"),
                ` tenue par ${c.heldBy.replace(/\.test\.ts$/, "")}`,
                c.holes.length ? ` · ${c.holes.length} trou(s) au cliquet` : " · aucun trou",
              ),
            ),
          ),
        ),
        h(
          "div",
          { class: "card" },
          h("h3", {}, "Score de mutation par domaine"),
          inv
            ? inv.mutation.map((m) =>
                h(
                  "div",
                  { class: "pv-mut" },
                  h(
                    "div",
                    { class: "pv-cov-top" },
                    h("b", {}, m.domain),
                    h("span", { class: "grow" }),
                    h("span", { class: `mono ${m.score >= m.threshold ? "ok-text" : "bad-text"}` }, `${(m.score * 100).toFixed(1)} %`),
                  ),
                  h(
                    "div",
                    { class: `pv-meter ${m.score >= m.threshold ? "ok" : "bad"}` },
                    h("span", { style: { width: `${m.score * 100}%` } }),
                    h("i", { style: { left: `${m.threshold * 100}%` }, title: `seuil ${(m.threshold * 100).toFixed(0)} %` }),
                  ),
                  h("div", { class: "pv-cov-sub" }, `${m.killed}/${m.mutants} mutants tués · ${m.date.slice(0, 10)} · ${m.commit}`),
                ),
              )
            : h("div", { class: "empty" }, h("span", { class: "spinner" })),
          h("h3", { style: { marginTop: "18px" } }, "Lignes de base au cliquet"),
          ...b.baselines.map((x) =>
            h(
              "details",
              { class: "pv-base" },
              h(
                "summary",
                {},
                h("code", {}, x.name),
                h("span", { class: "sub" }, ` — ${x.file}`),
                h("span", { class: "grow" }),
                h("span", { class: `badge ${x.items.length ? "warn" : "ok"}` }, x.items.length ? `${x.items.length} gardé(s)` : "vide"),
              ),
              x.items.length ? h("div", { class: "pv-chips" }, ...x.items.map((i) => chip(i))) : null,
            ),
          ),
        ),
      ),
      h(
        "div",
        { class: "card", style: { marginTop: "14px" } },
        h("h3", {}, "Contrats e2e de la vraie page"),
        h(
          "table",
          { class: "t" },
          h(
            "thead",
            {},
            h(
              "tr",
              {},
              h("th", {}, ""),
              h("th", {}, "Contrat"),
              h("th", {}, "Ce que dit son rapport"),
              h("th", {}, "Dernier"),
              h("th", { title: "le banc de kerr-mini, sur main, lancé à la main (scripts/nightly-bench.ts)" }, "Le banc"),
              h("th", {}, ""),
            ),
          ),
          h(
            "tbody",
            {},
            ...b.contracts.map((c) =>
              h(
                "tr",
                {},
                h("td", {}, dot(c.ok === null ? "none" : c.ok ? "ok" : "bad")),
                h("td", {}, h("code", {}, c.id), h("div", { class: "sub" }, c.label)),
                h("td", {}, c.detail),
                h("td", { class: "sub" }, c.at ? ago(c.at) : "—"),
                h(
                  "td",
                  {},
                  c.night
                    ? h(
                        "span",
                        {
                          class: `badge ${c.night.ok ? "ok" : "bad"}`,
                          title:
                            `${c.night.host}, ${c.night.at.slice(0, 16)} UTC, main ${c.night.commit} — ${c.night.passed}/${c.night.nights} ` +
                            `des derniers passages réussis${c.night.note ? `\n${c.night.note}` : ""}`,
                        },
                        `${c.night.ok ? "✓" : "✗"} ${ago(Date.parse(c.night.at))} · ${c.night.passed}/${c.night.nights}`,
                      )
                    : h("span", { class: "sub", title: "pas encore de passage ramené (bun scripts/nightly-bench.ts fetch)" }, "—"),
                ),
                h("td", {}, h("button", { class: "btn sm", onclick: () => void d.launchE2e([c.id], false) }, "▶ e2e")),
              ),
            ),
          ),
        ),
      ),
    );
  }

  const KIND_COLOR: Record<string, string> = {
    explorer: "var(--ok)",
    unit: "var(--accent)",
    e2e: "var(--accent2)",
    data: "var(--info)",
    inventory: "var(--faint)",
    debt: "var(--warn)",
  };
  const KIND_TEXT: Record<string, string> = {
    explorer: "explorateur",
    unit: "test unitaire",
    e2e: "e2e (vraie page)",
    data: "données",
    inventory: "inventaire",
    debt: "dette datée",
  };
  const kindBar = (byKind: Partial<Record<string, number>>, total: number, tall = false) =>
    h(
      "div",
      { class: `pv-segbar${tall ? " tall" : ""}` },
      ...Object.keys(KIND_COLOR)
        .filter((k) => byKind[k])
        .map((k) =>
          h("span", {
            style: { width: `${((byKind[k] ?? 0) / total) * 100}%`, background: KIND_COLOR[k] },
            title: `${KIND_TEXT[k]} : ${byKind[k]}`,
          }),
        ),
    );
  /** The proofs' map: what proves each file of src/, by folder; the lines the explorers execute; the debts at the ratchet. */
  function proofMapSection(b: BehaviourSnap): HTMLElement {
    const m = b.map;
    const pct = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)} %` : "—");
    return h(
      "div",
      { class: "card", style: { marginTop: "18px" } },
      h(
        "h3",
        {},
        `La carte des preuves — ${m.files} fichiers de src/`,
        h("span", { class: "grow" }),
        h("code", { class: "sub", style: { textTransform: "none", letterSpacing: 0 } }, "bun scripts/proof-map.ts"),
      ),
      kindBar(m.byKind, m.files, true),
      h(
        "div",
        { class: "pv-legend" },
        ...Object.keys(KIND_COLOR).map((k) =>
          h(
            "span",
            {},
            h("i", { style: { background: KIND_COLOR[k] } }),
            `${KIND_TEXT[k]} ${m.byKind[k as ProofKindName] ?? 0} (${pct(m.byKind[k as ProofKindName] ?? 0, m.files)})`,
          ),
        ),
        b.executed
          ? h(
              "span",
              { title: `explore.ts --coverage, ${b.executed.at.slice(0, 16)} ${b.executed.rev}` },
              h("b", {}, `${pct(b.executed.lh, b.executed.lf)}`),
              ` des lignes de ${b.executed.files} fichiers exécutées par les explorateurs`,
            )
          : h("span", { class: "sub" }, "lignes exécutées : pas encore mesurées (explore.ts --coverage)"),
      ),
      m.problems.length
        ? h("div", { class: "pv-fail" }, h("b", {}, "La carte ne tient pas"), ...m.problems.map((p) => h("div", {}, p)))
        : null,
      h(
        "div",
        { class: "pv-grid2", style: { marginTop: "10px" } },
        h(
          "div",
          { class: "pv-scroll", style: { maxHeight: "360px" } },
          h(
            "table",
            { class: "t" },
            h(
              "thead",
              {},
              h(
                "tr",
                {},
                h("th", {}, "Dossier"),
                h("th", {}, "Fichiers"),
                h("th", {}, "Prouvés par"),
                h("th", { title: "lignes exécutées par les explorateurs" }, "Lignes exéc."),
              ),
            ),
            h(
              "tbody",
              {},
              ...m.dirs.map((d) =>
                h(
                  "tr",
                  { "data-key": d.dir },
                  h("td", {}, h("code", {}, d.dir)),
                  h("td", { class: "mono" }, String(d.n)),
                  h("td", { style: { minWidth: "140px" } }, kindBar(d.byKind, d.n)),
                  h("td", { class: "mono" }, d.lf ? pct(d.lh, d.lf) : "—"),
                ),
              ),
            ),
          ),
        ),
        h(
          "div",
          {},
          h(
            "div",
            { class: "pv-cov-top" },
            h("b", {}, "Dettes datées"),
            h("span", { class: "grow" }),
            h("span", { class: `badge ${m.debts.length ? "warn" : "ok"}` }, `${m.debts.length} / ${m.ratchet} au cliquet`),
          ),
          ...m.debts.map((d) =>
            h(
              "div",
              { class: "pv-debt" },
              h("code", {}, d.file),
              h("span", { class: "sub" }, ` · ${d.since}`),
              h("div", {}, d.why),
              h("div", { class: "sub" }, `→ ${d.next}`),
            ),
          ),
        ),
      ),
    );
  }

  function tile(k: string, v: string, sub: string, tone = "", go?: () => void) {
    return h(
      go ? "button" : "div",
      { class: `pv-tile ${tone}${go ? " click" : ""}`, onclick: go, type: go ? "button" : undefined },
      h("div", { class: "k" }, k),
      h("div", { class: "v" }, v),
      h("div", { class: "s" }, sub),
    );
  }
  function tier(
    n: number,
    name: string,
    role: string,
    text: string,
    cmd: [string, string],
    cmd2: [string, string] | null,
    tone: string,
    state: string,
  ) {
    return h(
      "div",
      { class: `pv-tier ${tone}` },
      h("div", { class: "pv-tier-n" }, String(n)),
      h("div", { class: "pv-tier-role" }, role),
      h(
        "div",
        { class: "pv-tier-name" },
        name,
        h("span", { class: `badge ${tone === "ok" ? "ok" : tone === "bad" ? "bad" : tone === "warn" ? "warn" : ""}` }, state),
      ),
      h("p", {}, text),
      ...[cmd, cmd2]
        .filter((c): c is [string, string] => !!c)
        .map(([c, when]) => h("div", { class: "pv-cmd" }, h("code", {}, c), h("span", {}, when))),
    );
  }

  // ---------------------------------------------------------------------------------------------- explorers

  function explorers(b: BehaviourSnap): HTMLElement {
    const q = st.xq.trim().toLowerCase();
    const shown = b.explorers.filter((e) => {
      const s = statusOf(e, b.head);
      if (st.xFilter === "impacted" && !e.impacted) return false;
      if (st.xFilter === "bad" && s !== "bad") return false;
      if (st.xFilter === "none" && s !== "none") return false;
      return !q || `${e.name} ${e.title} ${e.lot} ${e.invariants.map((i) => `${i.id} ${i.desc}`).join(" ")}`.toLowerCase().includes(q);
    });
    // (the urgent first: a failure, then what the change touches or an older commit proved, then never run, then proved)
    const rank: Record<Status, number> = { bad: 0, stale: 1, none: 2, ok: 3 };
    const sorted = [...shown].sort(
      (a, c) => rank[statusOf(a, b.head)] - rank[statusOf(c, b.head)] || Number(c.impacted) - Number(a.impacted),
    );
    const count = (f: typeof st.xFilter) =>
      f === "all"
        ? b.explorers.length
        : b.explorers.filter((e) => (f === "impacted" ? e.impacted : statusOf(e, b.head) === (f === "bad" ? "bad" : "none"))).length;
    return h(
      "div",
      {},
      liveBanner(),
      h(
        "div",
        { class: "pv-toolbar" },
        ...(
          [
            ["all", "Tous"],
            ["impacted", "Touchés par le changement"],
            ["bad", "En échec"],
            ["none", "Jamais lancés"],
          ] as const
        ).map(([f, label]) =>
          h(
            "button",
            {
              class: `pv-seg${st.xFilter === f ? " on" : ""}`,
              onclick: () => {
                st.xFilter = f;
                d.paint(false);
              },
            },
            `${label} `,
            h("span", { class: "n" }, String(count(f))),
          ),
        ),
        h("span", { class: "grow" }),
        h("input", {
          type: "search",
          class: "pv-search",
          placeholder: "Chercher un explorateur, un invariant…",
          value: st.xq,
          oninput: (ev: Event) => {
            st.xq = (ev.target as HTMLInputElement).value;
            d.paint(false);
          },
        }),
        h("button", { class: "btn sm", onclick: () => ((st.open = new Set(shown.map((e) => e.file))), d.paint(false)) }, "Tout déplier"),
        h("button", { class: "btn sm", onclick: () => (st.open.clear(), d.paint(false)) }, "Tout replier"),
      ),
      h("div", { class: "pv-xgrid" }, ...sorted.map((e) => explorerCard(e, b.head))),
      shown.length ? null : h("div", { class: "empty" }, "Aucun explorateur ne correspond."),
    );
  }

  /** what proves the explorer itself: its mutation domains' last scores (the bench, at night) — or why none mutates it */
  function mutationBadges(e: ExplorerRow): (HTMLElement | null)[] {
    if (!e.mutation.length)
      return [
        h("span", { class: "badge", title: e.noMutation ?? "aucun domaine de mutation (tests/mutate.test.ts le refuse)" }, "hors banc"),
      ];
    return e.mutation.map((m) => {
      const cls = m.score === null ? "" : m.score >= m.threshold ? "ok" : "bad";
      const title =
        m.score === null
          ? `domaine « ${m.domain} » : jamais passé au banc (bun scripts/mutate.ts --domain ${m.domain})`
          : `domaine « ${m.domain} » : ${m.killed}/${m.mutants} mutants vus, seuil ${Math.round(m.threshold * 100)} % — ${m.date?.slice(0, 10)}`;
      return h("span", { class: `badge ${cls}`, title }, `mut. ${m.domain} ${m.score === null ? "—" : `${Math.round(m.score * 100)} %`}`);
    });
  }

  function explorerCard(e: ExplorerRow, head: string): HTMLElement {
    const s = statusOf(e, head);
    const open = st.open.has(e.file);
    const running = d.liveProofs().some((r) => r.state === "running");
    const toggle = () => {
      if (open) st.open.delete(e.file);
      else st.open.add(e.file);
      d.paint(false);
    };
    return h(
      "div",
      { class: `pv-x ${s}${open ? " open" : ""}`, "data-key": e.file },
      h(
        "div",
        { class: "pv-x-head", onclick: toggle },
        dot(s),
        h("div", { class: "pv-x-title" }, h("code", {}, e.name), h("div", {}, e.title)),
        e.impacted ? h("span", { class: "badge acc", title: "le changement en cours touche ses gardes" }, "touché") : null,
        h("span", { class: "badge", title: "son lot (PLAN-VERIFICATION-REELLE)" }, e.lot),
        h(
          "button",
          {
            class: "btn sm",
            disabled: running,
            title: `bun scripts/explore.ts ${e.name}`,
            onclick: (ev: Event) => {
              ev.stopPropagation();
              void prove("files", [e.file]);
            },
          },
          "▶",
        ),
      ),
      h(
        "div",
        { class: "pv-x-stats" },
        e.last
          ? [
              h("span", {}, h("b", {}, `${e.last.tests - e.last.failures - e.last.skipped}/${e.last.tests}`), " tests"),
              h("span", {}, h("b", {}, `${e.last.time.toFixed(1)} s`)),
              h("span", { title: e.last.at }, ago(e.last.at)),
              h(
                "span",
                {
                  class: `mono ${e.staleBy.length ? "pv-old" : ""}`,
                  title: e.staleBy.length
                    ? `changé depuis : ${e.staleBy.join(", ")}`
                    : `tient sur l'arbre courant (HEAD ${head}${e.last.rev.endsWith("+changes") ? " et ses changements" : ""})`,
                },
                e.last.rev,
              ),
              e.staleBy.length ? h("span", { class: "pv-old", title: e.staleBy.join("\n") }, `${e.staleBy.length} changé(s) depuis`) : null,
              mutationBadges(e),
            ]
          : [h("span", { class: "sub" }, "jamais lancé depuis le registre"), mutationBadges(e)],
      ),
      h(
        "div",
        { class: "pv-chips" },
        ...e.invariants.map((i) => chip(i.id.replace(/:.*/, ""), i.desc ? `${i.id} — ${i.desc}` : i.id, "inv")),
        e.invariants.length ? null : h("span", { class: "sub" }, "ses invariants : dans ses tests"),
      ),
      open
        ? h(
            "div",
            { class: "pv-x-body" },
            e.about ? h("p", {}, e.about) : null,
            e.last?.failed.length
              ? h(
                  "div",
                  { class: "pv-fail" },
                  h("b", {}, `${e.last.failed.length} échec(s)`),
                  ...e.last.failed.map((f) => h("div", {}, h("code", {}, f.name), h("pre", {}, f.message))),
                )
              : null,
            e.invariants.length
              ? h(
                  "table",
                  { class: "t pv-inv" },
                  h(
                    "tbody",
                    {},
                    ...e.invariants.map((i) =>
                      h(
                        "tr",
                        {},
                        h("td", {}, h("code", {}, i.id)),
                        h("td", {}, i.desc || h("span", { class: "sub" }, "(décrit dans son test)")),
                      ),
                    ),
                  ),
                )
              : null,
            h(
              "div",
              { class: "pv-guards" },
              h("span", { class: "sub" }, "Gardes : "),
              ...e.guards.map((g) => chip(g, "un changement ici le lance (check:impact)")),
              h("span", { class: "grow" }),
              h("code", { class: "sub" }, `tests/verify/${e.file}`),
            ),
          )
        : null,
    );
  }

  // ---------------------------------------------------------------------------------------------- graphs

  type GraphItem = {
    id: string;
    group: string;
    title: string;
    meta: string;
    tone: Status;
    spec: GraphSpec;
    side: ProofsChild;
    machine?: MachineGraph;
  };
  const LEGEND_COVER = [
    { swatch: "border:2px solid #3fb950;border-radius:3px", label: "état tenu" },
    { swatch: "border-top:2px dashed #f85149", label: "trou au cliquet" },
    { swatch: "background:#8b949e;border-radius:50%", label: "état initial" },
  ];
  function graphItems(b: BehaviourSnap, inv: ProofsSnap | null): GraphItem[] {
    const items: GraphItem[] = b.graphs.map((g) => {
      const cov = b.coverage.find((c) => c.id === g.coverage);
      const tone: Status = cov?.held === false ? "bad" : g.holes ? "stale" : cov?.held ? "ok" : "none";
      // (a part of a graph cut in parts: its own holes)
      const holes = (cov?.holes ?? []).filter((x) => !x.from || g.pairs.some((p) => p.from === x.from && p.to === x.to));
      return {
        id: g.id,
        group: g.group ?? "Machines prouvées sur le vrai code",
        title: g.label,
        meta: `${g.states} états · ${g.edges} ${g.group ? "transitions" : "arêtes"}${g.holes ? ` · ${g.holes} trous` : ""}`,
        tone,
        machine: g,
        spec: { key: g.id, title: g.label, subtitle: `tenue par ${g.heldBy}`, code: g.mermaid, legend: LEGEND_COVER },
        side: [
          h("p", {}, g.text),
          cov
            ? h(
                "div",
                {},
                h(
                  "div",
                  { class: "pv-cov-top" },
                  h("b", {}, "Couverture"),
                  h("span", { class: "grow" }),
                  h("span", { class: "mono" }, `${cov.walked}/${cov.total}`),
                ),
                meter(cov.walked, cov.total, cov.walked === cov.total ? "ok" : "warn"),
                g.group
                  ? h("p", { class: "sub", style: { margin: "6px 0 0" } }, "(l'interface entière ; cette partie en montre une section)")
                  : null,
                holes.length
                  ? h(
                      "div",
                      { class: "pv-holes" },
                      h("b", {}, `Trous de cette partie (${holes.length})`),
                      ...holes.map((x) =>
                        h(
                          "div",
                          {},
                          h("code", {}, x.from && x.to ? `${x.from} → ${x.to}` : x.id),
                          x.why ? h("span", { class: "sub" }, ` — ${x.why}`) : null,
                        ),
                      ),
                    )
                  : h("p", { class: "sub" }, "Chaque arête de cette partie est tenue."),
              )
            : null,
        ],
      };
    });
    for (const g of inv?.guides ?? []) {
      if (!g.mermaid) continue;
      const p = inv!.proofs.find((x) => x.id === g.id);
      items.push({
        id: g.id,
        group: "Piliers (inventaire et gardes)",
        title: g.shortTitle,
        meta: g.metrics,
        tone: p ? (p.status === "pass" ? "ok" : "bad") : "none",
        spec: { key: g.id, title: g.title, code: g.mermaid },
        side: [
          h("p", {}, g.whatItProves),
          h("p", { class: "sub" }, `Méthode : ${g.howItWorks}`),
          g.properties.length ? h("ul", {}, ...g.properties.map((x) => h("li", {}, x))) : null,
          g.invariants.length
            ? h(
                "table",
                { class: "t pv-inv" },
                h("tbody", {}, ...g.invariants.map((i) => h("tr", {}, h("td", {}, h("code", {}, i.id)), h("td", {}, i.desc)))),
              )
            : null,
        ],
      });
    }
    return items;
  }
  function graphs(b: BehaviourSnap, inv: ProofsSnap | null, sel: string): HTMLElement {
    const items = graphItems(b, inv);
    const cur = items.find((i) => i.id === sel) ?? items[0];
    const groups = [...new Set(items.map((i) => i.group))];
    return h(
      "div",
      { class: "pv-graphs" },
      h(
        "nav",
        { class: "pv-glist" },
        ...groups.map((g) => [
          h("div", { class: "pv-glist-h" }, g),
          ...items
            .filter((i) => i.group === g)
            .map((i) =>
              h(
                "a",
                { href: `#proofs/graphs/${i.id}`, class: `pv-gitem${i === cur ? " on" : ""}` },
                dot(i.tone),
                h("div", {}, h("b", {}, i.title), h("span", {}, i.meta)),
              ),
            ),
        ]),
        inv ? null : h("div", { class: "pv-glist-h" }, h("span", { class: "spinner" }), " piliers…"),
      ),
      cur
        ? h(
            "div",
            { class: "pv-gmain" },
            cur.machine && cur.machine.pairs.length > 12
              ? h(
                  "div",
                  { class: "pv-toolbar" },
                  ...(
                    [
                      ["graph", "Graphe"],
                      ["matrix", "Matrice états × états"],
                    ] as const
                  ).map(([v, label]) =>
                    h(
                      "button",
                      {
                        class: `pv-seg${viewOf(cur.machine!) === v ? " on" : ""}`,
                        onclick: () => {
                          st.gview[cur.id] = v;
                          d.paint(false);
                        },
                      },
                      label,
                    ),
                  ),
                  h(
                    "span",
                    { class: "sub" },
                    viewOf(cur.machine) === "matrix" ? " — une case par paire d'états ; survol : ses événements" : "",
                  ),
                )
              : null,
            cur.machine && viewOf(cur.machine) === "matrix" ? matrix(cur.machine) : graphViewer(cur.spec),
            h("div", { class: "card pv-gside" }, cur.side),
          )
        : h("div", { class: "empty" }, "Aucun graphe."),
    );
  }

  const viewOf = (g: MachineGraph) => st.gview[g.id] ?? (g.pairs.length > 60 ? "matrix" : "graph");
  /** A dense machine read as a matrix: a row per state it leaves, a column per state it reaches, each arrow a cell (its
   *  events on hover), a hole red; the diagonal the state kept. */
  function matrix(g: MachineGraph): HTMLElement {
    const at = new Map(g.pairs.map((p) => [`${p.from}|${p.to}`, p]));
    const short = (s: string) => s.replace(/^(f35|a320):/, "");
    const craft = (s: string) => (s.startsWith("f35:") ? "f35" : s.startsWith("a320:") ? "a320" : "other");
    return h(
      "div",
      { class: "card pv-matrix-wrap" },
      h(
        "table",
        { class: "pv-matrix" },
        h(
          "thead",
          {},
          h(
            "tr",
            {},
            h("th", { class: "corner" }, h("span", {}, "de ↓  vers →")),
            ...g.names.map((n) => h("th", { class: `col ${craft(n)}`, title: n }, h("span", {}, short(n)))),
          ),
        ),
        h(
          "tbody",
          {},
          ...g.names.map((from) =>
            h(
              "tr",
              {},
              h("th", { class: `row ${craft(from)}`, title: from }, short(from)),
              ...g.names.map((to) => {
                const p = at.get(`${from}|${to}`);
                if (from === to) return h("td", { class: "self" });
                return p
                  ? h(
                      "td",
                      {
                        class: p.hole ? "hole" : "on",
                        title: `${from} → ${to}\n${p.events.join(", ")}${p.hole ? "\n(trou au cliquet)" : ""}`,
                      },
                      String(p.events.length),
                    )
                  : h("td", {});
              }),
            ),
          ),
        ),
      ),
      h(
        "div",
        { class: "pv-legend", style: { marginTop: "10px" } },
        h(
          "span",
          {},
          h("i", { style: { background: "color-mix(in srgb, var(--ok) 55%, transparent)" } }),
          "arête tenue (le chiffre : ses événements)",
        ),
        h("span", {}, h("i", { style: { background: "var(--bad)" } }), "trou au cliquet"),
        h("span", {}, h("i", { style: { background: "var(--panel2)" } }), "aucune arête : refusé par la machine"),
        h("span", { class: "sub" }, `${g.pairs.length} paires d'états, ${g.edges} arêtes`),
      ),
    );
  }

  // ---------------------------------------------------------------------------------------------- inventory

  function inventory(s: ProofsSnap): HTMLElement {
    const classes = ["all", "gate", "contract", "journey", "functional", "probe-perf", "tool-media", "candidate-archive"].filter(
      (c) => c === "all" || (s.e2e.counts[c] ?? 0) > 0,
    );
    const q = st.q.trim().toLowerCase();
    const rows = s.e2e.entries.filter(
      (e) =>
        (st.e2eClass === "all" || e.cls === st.e2eClass) && (!q || `${e.name} ${e.file} ${e.reasons.join(" ")}`.toLowerCase().includes(q)),
    );
    const tot = Math.max(1, s.settings.totalKeys);
    const seg = (n: number, color: string, label: string) =>
      h("span", { style: { width: `${(n / tot) * 100}%`, background: color }, title: `${label} : ${n}` });
    const passN = s.proofs.filter((p) => p.status === "pass").length;
    return h(
      "div",
      {},
      h(
        "div",
        { class: `pv-note ${s.ok ? "" : "bad"}` },
        h("b", {}, s.ok ? `✓ ${passN}/${s.proofs.length} suites d'inventaire et de gardes passent` : "✗ Une garde échoue"),
        h(
          "span",
          {},
          ` — bun run check:proofs, ${s.totalMs} ms, ${ago(s.generatedAt)}. Un inventaire AST et des gardes textuelles : ils disent que tout appartient à un pilier, pas que le comportement est juste (ça, ce sont les explorateurs).`,
        ),
        h("span", { class: "grow" }),
        h("button", { class: "btn sm", disabled: st.loadingInv, onclick: () => void loadInv(true) }, st.loadingInv ? "…" : "↻ Re-vérifier"),
        h(
          "button",
          { class: "btn sm", onclick: () => ((st.showRaw = !st.showRaw), d.paint(false)) },
          st.showRaw ? "Masquer les sorties" : "Sorties brutes",
        ),
      ),
      st.showRaw
        ? h(
            "div",
            { class: "pv-raw" },
            ...s.proofs.map((p) =>
              h(
                "details",
                {},
                h("summary", {}, dot(p.status === "pass" ? "ok" : "bad"), ` ${p.label} · ${p.ms} ms`),
                h("pre", {}, p.output),
              ),
            ),
          )
        : null,
      h(
        "div",
        { class: "pv-pillars" },
        ...s.guides.map((g) => {
          const p = s.proofs.find((x) => x.id === g.id);
          return h(
            g.mermaid ? "a" : "div",
            { class: "pv-pillar", href: g.mermaid ? `#proofs/graphs/${g.id}` : undefined, title: g.whatItProves },
            h(
              "div",
              { class: "pv-pillar-top" },
              dot(p ? (p.status === "pass" ? "ok" : "bad") : "none"),
              h("span", { class: "sub" }, p ? `${p.ms} ms` : ""),
            ),
            h("b", {}, g.shortTitle),
            h("span", { class: "sub" }, g.metrics),
          );
        }),
      ),
      h(
        "div",
        { class: "pv-grid3" },
        h(
          "div",
          { class: "card" },
          h("h3", {}, `${s.settings.totalKeys} réglages`),
          h(
            "div",
            { class: "pv-segbar" },
            seg(s.settings.counts["player-settings"] ?? 0, "var(--ok)", "Paramètres"),
            seg(s.settings.counts.lab ?? 0, "var(--accent)", "Labo"),
            seg(s.settings.counts["dedicated-ui"] ?? 0, "var(--warn)", "UI dédiée"),
            seg(s.settings.counts["internal-state"] ?? 0, "var(--faint)", "Interne"),
          ),
          h(
            "div",
            { class: "pv-legend" },
            ...(
              [
                ["var(--ok)", "Paramètres", s.settings.counts["player-settings"] ?? 0],
                ["var(--accent)", "Labo", s.settings.counts.lab ?? 0],
                ["var(--warn)", "UI dédiée", s.settings.counts["dedicated-ui"] ?? 0],
                ["var(--faint)", "Interne", s.settings.counts["internal-state"] ?? 0],
              ] as const
            ).map(([c, l, n]) => h("span", {}, h("i", { style: { background: c } }), `${l} ${n}`)),
          ),
          h("div", { class: "sub" }, `${s.settings.violations} orphelin(s)`),
        ),
        h(
          "div",
          { class: "card" },
          h("h3", {}, `${s.uiSurfaces.total} surfaces d'interface`),
          h("div", { class: "pv-chips" }, ...Object.entries(s.uiSurfaces.byKind).map(([k, n]) => chip(`${k} ${n}`))),
          h("div", { class: "sub", style: { marginTop: "8px" } }, `${s.uiSurfaces.huds.length} HUD et surcouches de vol`),
        ),
        h(
          "div",
          { class: "card" },
          h("h3", {}, `${s.actions.totalRemappables} actions · ${s.actions.totalBindings} touches`),
          h("div", { class: "pv-chips" }, ...Object.entries(s.actions.byGroup).map(([g, n]) => chip(`${g} ${n}`))),
          h("div", { class: "sub", style: { marginTop: "8px" } }, `${s.actions.violations} conflit(s)`),
        ),
      ),
      h("h2", { class: "sec" }, `Les e2e par classe (${s.e2e.total} fichiers)`),
      h(
        "div",
        { class: "pv-toolbar" },
        ...classes.map((c) =>
          h(
            "button",
            { class: `pv-seg${st.e2eClass === c ? " on" : ""}`, onclick: () => ((st.e2eClass = c), d.paint(false)) },
            c === "all" ? "Tous " : `${c} `,
            h("span", { class: "n" }, String(c === "all" ? s.e2e.total : (s.e2e.counts[c] ?? 0))),
          ),
        ),
        h("span", { class: "grow" }),
        h("input", {
          type: "search",
          class: "pv-search",
          placeholder: "Filtrer par nom ou motif…",
          value: st.q,
          oninput: (ev: Event) => ((st.q = (ev.target as HTMLInputElement).value), d.paint(false)),
        }),
        h("button", { class: "btn sm", onclick: () => void d.launchE2e(s.e2e.gateFiles, true) }, `▶ Les ${s.e2e.gateFiles.length} gate`),
      ),
      h(
        "div",
        { class: "card pv-scroll" },
        h(
          "table",
          { class: "t" },
          h(
            "thead",
            {},
            h(
              "tr",
              {},
              h("th", {}, "Fichier"),
              h("th", {}, "Classe"),
              h("th", {}, "expect()"),
              h("th", {}, "Tests"),
              h("th", {}, "Motif"),
              h("th", {}, ""),
            ),
          ),
          h(
            "tbody",
            {},
            ...rows
              .slice(0, 150)
              .map((e) =>
                h(
                  "tr",
                  { "data-key": e.file },
                  h("td", {}, h("code", {}, e.name)),
                  h("td", {}, h("span", { class: `pv-cls ${e.cls}` }, e.cls)),
                  h("td", { class: "mono" }, String(e.expects)),
                  h("td", { class: "mono" }, `${e.tests}${e.skipped ? ` (${e.skipped} skip)` : ""}`),
                  h("td", { class: "sub" }, e.reasons.join(" ; ")),
                  h("td", {}, h("button", { class: "btn sm", onclick: () => void d.launchE2e([e.name], false) }, "▶")),
                ),
              ),
          ),
        ),
        rows.length > 150 ? h("p", { class: "sub" }, `150 affichés sur ${rows.length} — affinez le filtre.`) : null,
      ),
    );
  }

  // ---------------------------------------------------------------------------------------------- the page

  const page = (): HTMLElement => {
    if (!st.beh && !st.loadingBeh) void loadBeh();
    if (!st.inv && !st.loadingInv) void loadInv(false);
    const { tab, sel } = route();
    const b = st.beh;
    return h(
      "div",
      { class: "page pv" },
      h(
        "div",
        { class: "head" },
        h(
          "div",
          {},
          h("h1", {}, "Preuves & Graphes"),
          h("div", { class: "sub" }, "Ce qui prouve le jeu, ce qui prouve les preuves, et leurs graphes"),
        ),
        h("span", { class: "grow" }),
        h(
          "div",
          { class: "pv-tabs" },
          ...TABS.map(([t, label]) =>
            h("a", { href: t === "overview" ? "#proofs" : `#proofs/${t}`, class: `pv-tab${t === tab ? " on" : ""}` }, label),
          ),
        ),
      ),
      !b
        ? h("div", { class: "empty" }, h("span", { class: "spinner" }), " Lecture des explorateurs…")
        : tab === "explorers"
          ? explorers(b)
          : tab === "graphs"
            ? graphs(b, st.inv, sel)
            : tab === "inventory"
              ? st.inv
                ? inventory(st.inv)
                : h("div", { class: "empty" }, h("span", { class: "spinner" }), " Inventaire AST et gardes (≈ 3 s au premier appel)…")
              : overview(b, st.inv),
    );
  };
  return Object.assign(page, { refresh: () => void loadBeh() });
}
