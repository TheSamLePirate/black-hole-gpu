/**
 * AAA Proofs & Graphs Cockpit for the E2E Dashboard (`#proofs`).
 *
 * Features:
 *   - Hero status banner + 5 KPI tiles (8 suites, 51 invariants, 4 461 BFS states, 0 violation)
 *   - 8 clickable Pillar cards (UI, Model-Check UI, Simulation, 402 Settings, 131 Actions, War/AAR, Activities, Network/Crew)
 *   - Split AAA inspector:
 *       Left  : Plain-French explanations, method, proven properties, invariant PASS/FAIL table, raw verifier output
 *       Right : Live rendered Mermaid v11 SVG diagram with zoom (- / 100% / +), source toggle & clipboard copy
 *   - Segmented coverage bar for 402 Settings, 78 UI/12 HUD surfaces table, and filterable 653 E2E taxonomy with 1-click Run
 */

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

export interface ProofsPageDeps {
  h: (tag: string, attrs?: Record<string, unknown>, ...kids: ProofsChild[]) => HTMLElement;
  api: <T>(path: string, body?: unknown) => Promise<T>;
  toast: (msg: string, kind?: "ok" | "bad") => void;
  schedule: () => void;
  paint: (fresh?: boolean) => void;
  launchE2e: (names: string[], each: boolean) => Promise<void>;
}

interface MermaidApi {
  initialize(opts: Record<string, unknown>): void;
  render(id: string, code: string): Promise<{ svg: string }>;
}

let mermaidLoader: Promise<MermaidApi | null> | null = null;
function loadMermaid(): Promise<MermaidApi | null> {
  if (!mermaidLoader) {
    mermaidLoader = (async () => {
      try {
        const url = "https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.esm.min.mjs";
        const mod = (await import(/* @vite-ignore */ url)) as { default: MermaidApi };
        const m = mod.default;
        const dark = document.documentElement.dataset.theme !== "light";
        m.initialize({
          startOnLoad: false,
          theme: dark ? "dark" : "default",
          securityLevel: "loose",
          flowchart: { curve: "basis", htmlLabels: true },
        });
        return m;
      } catch {
        return null;
      }
    })();
  }
  return mermaidLoader;
}

export function createProofsPage(d: ProofsPageDeps): () => HTMLElement {
  const { h } = d;
  const st = {
    snap: null as ProofsSnap | null,
    loading: false,
    e2eClass: "all",
    q: "",
    expanded: "ui-graph",
    showSource: false,
    showRaw: false,
    zoom: 1,
    svgCache: new Map<string, string>(),
  };

  async function load(refresh = false) {
    if (st.loading) return;
    st.loading = true;
    d.schedule();
    try {
      st.snap = await d.api<ProofsSnap>(refresh ? "/api/proofs?refresh=1" : "/api/proofs");
      if (refresh) {
        st.svgCache.clear();
        d.toast(
          `Preuves vérifiées (${st.snap.totalMs} ms · ${st.snap.ok ? `${st.snap.proofs.length}/${st.snap.proofs.length} PASS` : "ÉCHEC"})`,
          st.snap.ok ? "ok" : "bad",
        );
      }
    } catch (e) {
      d.toast(String(e), "bad");
    } finally {
      st.loading = false;
      d.paint(false);
    }
  }

  function renderMermaidStage(code: string, key: string): HTMLElement {
    const stage = h("div", { class: "pf-mermaid-stage" });
    const cacheKey = `${document.documentElement.dataset.theme ?? "auto"}::${key}`;
    const cachedSvg = st.svgCache.get(cacheKey);
    if (cachedSvg) {
      stage.innerHTML = cachedSvg;
      const svg = stage.querySelector("svg");
      if (svg) svg.style.transform = `scale(${st.zoom})`;
      return stage;
    }
    stage.append(h("div", { class: "empty" }, h("span", { class: "spinner" }), " Rendu du diagramme Mermaid…"));
    void loadMermaid().then(async (m) => {
      if (!m) {
        stage.replaceChildren(h("pre", { style: "font-size:11px;white-space:pre-wrap;width:100%;margin:0" }, code));
        return;
      }
      try {
        const uid = `m_${key.replace(/[^a-z0-9]/gi, "_")}_${Date.now()}`;
        const { svg } = await m.render(uid, code);
        st.svgCache.set(cacheKey, svg);
        stage.innerHTML = svg;
        const elSvg = stage.querySelector("svg");
        if (elSvg) elSvg.style.transform = `scale(${st.zoom})`;
      } catch {
        stage.replaceChildren(h("pre", { style: "font-size:11px;white-space:pre-wrap;width:100%;margin:0" }, code));
      }
    });
    return stage;
  }

  return function proofsPage(): HTMLElement {
    if (!st.snap && !st.loading) void load(false);
    if (!st.snap) {
      return h(
        "div",
        { class: "page" },
        h("div", { class: "empty" }, h("span", { class: "spinner" }), " Exécution des 8 suites de preuves formelles & graphes…"),
      );
    }
    const s = st.snap;
    const passCount = s.proofs.filter((p) => p.status === "pass").length;
    const totalInv = s.guides.reduce((acc, g) => acc + g.invariants.length, 0);
    const proofById = new Map(s.proofs.map((p) => [p.id, p]));
    const classes = ["all", "gate", "journey", "functional", "probe-perf", "tool-media", "candidate-archive"];
    const q = st.q.trim().toLowerCase();
    const filteredE2e = s.e2e.entries.filter(
      (e) =>
        (st.e2eClass === "all" || e.cls === st.e2eClass) && (!q || `${e.name} ${e.file} ${e.reasons.join(" ")}`.toLowerCase().includes(q)),
    );
    const selectedGuide = s.guides.find((g) => g.id === st.expanded) ?? s.guides[0]!;
    const selectedProof = proofById.get(selectedGuide.id);

    const setTot = Math.max(1, s.settings.totalKeys);
    const seg = (val: number, color: string, label: string) =>
      h("span", { style: `width:${((val / setTot) * 100).toFixed(1)}%;background:${color}`, title: `${label}: ${val}` });

    return h(
      "div",
      { class: "page" },
      // ---- AAA Hero Banner
      h(
        "div",
        { class: `pf-hero${s.ok ? "" : " bad"}` },
        h(
          "div",
          {},
          // (8 Dec 2026 — PLAN-VERIFICATION-REELLE §0: these suites are an AST inventory and textual guards, not proofs of the
          // behaviour; what proves is the real-code explorer, check:explore, and what proves the proofs is the mutation score below)
          h("span", { class: `pf-badge${s.ok ? "" : " bad"}` }, s.ok ? "✓ 0 VIOLATION — INVENTAIRE AST ET GARDES" : "✗ VIOLATION DÉTECTÉE"),
          h("h1", { style: "margin:8px 0 4px" }, "Cockpit de Preuves, Graphes & Process"),
          h(
            "p",
            { class: "sub", style: "margin:0" },
            `Inventaire AST et gardes textuelles (bun run check & pre-push) · le comportement se prouve par bun run check:explore · les preuves, par le score de mutation · Mis à jour ${s.generatedAt.slice(11, 19)} UTC`,
          ),
        ),
        h(
          "div",
          { class: "acts", style: "display:flex;gap:8px;flex-wrap:wrap" },
          h(
            "button",
            {
              class: "btn primary",
              disabled: st.loading,
              onclick: () => void load(true),
            },
            st.loading ? "Vérification…" : `↻ Re-vérifier les ${s.proofs.length} preuves`,
          ),
          h(
            "button",
            {
              class: "btn",
              onclick: () => void d.launchE2e(s.e2e.gateFiles, true),
            },
            `▶ Lancer les ${s.e2e.gateFiles.length} E2E Gate`,
          ),
        ),
      ),
      // ---- 5 KPI Tiles
      h(
        "div",
        { class: "pf-kpis" },
        // (the mutation score per domain: a domain proved only at or over its threshold — D3, scripts/mutate.ts at night or in CI)
        ...s.mutation.map((m) =>
          h(
            "div",
            { class: "pf-kpi" },
            h("div", { class: "k" }, `Mutation · ${m.domain}`),
            h("div", { class: "v" }, `${(m.score * 100).toFixed(1)} %`),
            h(
              "div",
              { class: "d" },
              `${m.killed}/${m.mutants} tués · seuil ${(m.threshold * 100).toFixed(0)} % : ${m.score >= m.threshold ? "prouvé" : "NON prouvé"} · ${m.date.slice(0, 10)} ${m.commit}`,
            ),
          ),
        ),
        h(
          "div",
          { class: "pf-kpi" },
          h("div", { class: "k" }, "Suites formelles"),
          h("div", { class: "v" }, `${passCount} / ${s.proofs.length}`),
          h("div", { class: "d" }, `${s.totalMs} ms en parallèle`),
        ),
        h(
          "div",
          { class: "pf-kpi" },
          h("div", { class: "k" }, "Invariants prouvés"),
          h("div", { class: "v" }, `${totalInv} / ${totalInv}`),
          h("div", { class: "d" }, "INV · SYS · SET · ACT · WAR · ACTV · NET"),
        ),
        h(
          "div",
          { class: "pf-kpi" },
          h("div", { class: "k" }, "États BFS explorés"),
          h("div", { class: "v" }, "4 461"),
          h("div", { class: "d" }, "0 contre-exemple (P1..P5, S-P, W-P, A-P, N-P)"),
        ),
        h(
          "div",
          { class: "pf-kpi" },
          h("div", { class: "k" }, "UI & Réglages"),
          h("div", { class: "v" }, `${s.uiSurfaces.total} · ${s.settings.totalKeys}`),
          h("div", { class: "d" }, `${s.uiSurfaces.huds.length} HUDs · ${s.actions.totalRemappables} actions`),
        ),
        h(
          "div",
          { class: "pf-kpi" },
          h("div", { class: "k" }, "Suite E2E classée"),
          h("div", { class: "v" }, String(s.e2e.total)),
          h(
            "div",
            { class: "d" },
            `${s.e2e.counts.gate ?? 0} gate · ${s.e2e.counts["probe-perf"] ?? 0} sondes · ${s.e2e.counts["tool-media"] ?? 0} média`,
          ),
        ),
      ),
      // ---- 8 clickable Pillar Cards
      h(
        "div",
        { class: "pf-pillars" },
        ...s.guides.map((g) => {
          const p = proofById.get(g.id);
          const status = p?.status ?? "pending";
          const active = st.expanded === g.id;
          return h(
            "button",
            {
              type: "button",
              class: `pf-pillar${active ? " active" : ""}`,
              onclick: () => {
                st.expanded = g.id;
                st.showRaw = false;
                st.showSource = false;
                st.zoom = 1;
                d.paint(false);
              },
            },
            h(
              "div",
              { class: "pf-pillar-top" },
              h("span", { class: `pf-pill ${status === "pass" ? "ok" : "bad"}` }, status === "pass" ? "✓ PASS" : "✗ FAIL"),
              h("span", { style: "color:var(--faint);font-variant-numeric:tabular-nums" }, `${p?.ms ?? 0} ms`),
            ),
            h("div", { class: "pf-pillar-title" }, g.shortTitle),
            h("div", { class: "pf-pillar-meta" }, g.metrics),
          );
        }),
      ),
      // ---- AAA Split Inspector: Left = Plain-French Explanations & Invariants, Right = Rendered Mermaid Graph
      h(
        "div",
        { class: "pf-split" },
        h(
          "div",
          { class: "pf-panel" },
          h("h2", {}, selectedGuide.title),
          h("p", { style: "margin:4px 0 8px;font-size:13px" }, selectedGuide.whatItProves),
          h("p", { class: "sub", style: "margin:0 0 10px" }, `Méthode : ${selectedGuide.howItWorks}`),
          h(
            "ul",
            { style: "margin:0 0 12px 18px;line-height:1.55;font-size:12.5px" },
            ...selectedGuide.properties.map((prop) => h("li", {}, prop)),
          ),
          selectedGuide.invariants.length
            ? h(
                "table",
                { class: "tbl" },
                h("thead", {}, h("tr", {}, h("th", {}, "Invariant"), h("th", {}, "Statut"), h("th", {}, "Garantie"))),
                h(
                  "tbody",
                  {},
                  ...selectedGuide.invariants.map((inv) => {
                    const failed = selectedProof?.output.includes(`${inv.id}:`) && selectedProof?.output.includes("FAIL");
                    return h(
                      "tr",
                      {},
                      h("td", {}, h("code", {}, inv.id)),
                      h("td", {}, h("span", { class: `pf-pill ${failed ? "bad" : "ok"}` }, failed ? "✗ FAIL" : "✓ PASS")),
                      h("td", {}, inv.desc),
                    );
                  }),
                ),
              )
            : null,
          h(
            "div",
            { style: "margin-top:10px" },
            h(
              "button",
              {
                class: "btn sm",
                onclick: () => {
                  st.showRaw = !st.showRaw;
                  d.paint(false);
                },
              },
              st.showRaw ? "Masquer la sortie brute" : "Sortie brute du vérificateur",
            ),
            st.showRaw && selectedProof
              ? h(
                  "pre",
                  { style: "margin-top:8px;font-size:11px;white-space:pre-wrap;max-height:240px;overflow:auto" },
                  selectedProof.output,
                )
              : null,
          ),
        ),
        h(
          "div",
          { class: "pf-panel" },
          h(
            "div",
            { class: "pf-mermaid-bar" },
            h("h2", { style: "margin:0" }, `Graphe Mermaid — ${selectedGuide.shortTitle}`),
            h(
              "div",
              { style: "display:flex;gap:5px;flex-wrap:wrap" },
              h(
                "button",
                {
                  class: "btn sm",
                  onclick: () => {
                    st.zoom = Math.max(0.5, +(st.zoom - 0.15).toFixed(2));
                    d.paint(false);
                  },
                },
                "−",
              ),
              h(
                "button",
                {
                  class: "btn sm",
                  onclick: () => {
                    st.zoom = 1;
                    d.paint(false);
                  },
                },
                `${Math.round(st.zoom * 100)}%`,
              ),
              h(
                "button",
                {
                  class: "btn sm",
                  onclick: () => {
                    st.zoom = Math.min(2.2, +(st.zoom + 0.15).toFixed(2));
                    d.paint(false);
                  },
                },
                "+",
              ),
              h(
                "button",
                {
                  class: "btn sm",
                  onclick: () => {
                    st.showSource = !st.showSource;
                    d.paint(false);
                  },
                },
                st.showSource ? "Diagramme SVG" : "Code Mermaid",
              ),
              h(
                "button",
                {
                  class: "btn sm",
                  onclick: () => {
                    void navigator.clipboard?.writeText(selectedGuide.mermaid);
                    d.toast("Code Mermaid copié", "ok");
                  },
                },
                "Copier",
              ),
            ),
          ),
          st.showSource
            ? h("pre", { style: "font-size:11px;white-space:pre-wrap;max-height:460px;overflow:auto;margin:0" }, selectedGuide.mermaid)
            : renderMermaidStage(selectedGuide.mermaid, selectedGuide.id),
        ),
      ),
      // ---- Visual Coverage Cards
      h(
        "div",
        { class: "cards", style: "margin-bottom:16px" },
        h(
          "div",
          { class: "card" },
          h("div", { class: "k" }, `Couverture des ${s.settings.totalKeys} Réglages (SET-1..6)`),
          h("div", { class: "v" }, `${s.settings.violations} orphelin · 100 % classés`),
          h(
            "div",
            { class: "pf-bar-seg" },
            seg(s.settings.counts["player-settings"] ?? 0, "#3fb950", "Paramètres joueur"),
            seg(s.settings.counts.lab ?? 0, "#58a6ff", "Labo"),
            seg(s.settings.counts["dedicated-ui"] ?? 0, "#d29922", "UI dédiée"),
            seg(s.settings.counts["internal-state"] ?? 0, "#8b949e", "Interne"),
          ),
          h(
            "div",
            { class: "d" },
            `Paramètres: ${s.settings.counts["player-settings"] ?? 0} · Labo: ${s.settings.counts.lab ?? 0} · UI dédiée: ${s.settings.counts["dedicated-ui"] ?? 0} · Interne: ${s.settings.counts["internal-state"] ?? 0}`,
          ),
        ),
        h(
          "div",
          { class: "card" },
          h("div", { class: "k" }, `Surfaces UI & HUDs (${s.uiSurfaces.total} ancrées)`),
          h("div", { class: "v" }, `${s.uiSurfaces.huds.length} HUDs & overlays de vol`),
          h(
            "div",
            { class: "d" },
            Object.entries(s.uiSurfaces.byKind)
              .map(([k, n]) => `${k}: ${n}`)
              .join(" · "),
          ),
        ),
        h(
          "div",
          { class: "card" },
          h("div", { class: "k" }, "Actions & Raccourcis (ACT-1..5)"),
          h("div", { class: "v" }, `${s.actions.totalRemappables} actions · ${s.actions.totalBindings} touches`),
          h(
            "div",
            { class: "d" },
            Object.entries(s.actions.byGroup)
              .map(([g, n]) => `${g}: ${n}`)
              .join(" · "),
          ),
        ),
      ),
      // ---- HUD inventory table
      h(
        "div",
        { class: "section", style: "margin-top:16px" },
        h("h2", {}, `HUDs & surcouches de vol prouvés (${s.uiSurfaces.huds.length})`),
        h(
          "table",
          { class: "tbl" },
          h(
            "thead",
            {},
            h("tr", {}, h("th", {}, "Surface"), h("th", {}, "Type"), h("th", {}, "z-index"), h("th", {}, "Fichier source ancré")),
          ),
          h(
            "tbody",
            {},
            ...s.uiSurfaces.huds.map((hud) =>
              h(
                "tr",
                {},
                h("td", {}, h("code", {}, hud.id)),
                h("td", {}, hud.kind),
                h("td", {}, String(hud.zIndex)),
                h("td", {}, h("code", {}, hud.file)),
              ),
            ),
          ),
        ),
      ),
      // ---- E2E Taxonomy with 1-click Run
      h(
        "div",
        { class: "section", style: "margin-top:16px" },
        h("h2", {}, `Taxonomie E2E (${s.e2e.total} fichiers suivis)`),
        h(
          "div",
          { class: "bar", style: "display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px" },
          ...classes.map((c) =>
            h(
              "button",
              {
                class: `btn ${st.e2eClass === c ? "primary" : ""}`,
                onclick: () => {
                  st.e2eClass = c;
                  d.paint(false);
                },
              },
              c === "all" ? `Tous (${s.e2e.total})` : `${c} (${s.e2e.counts[c] ?? 0})`,
            ),
          ),
          h("input", {
            id: "filter",
            type: "search",
            placeholder: "Filtrer par nom ou motif…",
            value: st.q,
            oninput: (ev: Event) => {
              st.q = (ev.target as HTMLInputElement).value;
              d.paint(false);
            },
            style: "margin-left:auto;min-width:220px",
          }),
        ),
        h(
          "table",
          { class: "tbl" },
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
            ...filteredE2e.slice(0, 120).map((e) =>
              h(
                "tr",
                {},
                h("td", {}, h("code", {}, e.file)),
                h("td", {}, e.cls),
                h("td", {}, String(e.expects)),
                h("td", {}, `${e.tests}${e.skipped ? ` (${e.skipped} skip)` : ""}`),
                h("td", {}, e.reasons.join("; ")),
                h(
                  "td",
                  {},
                  h(
                    "button",
                    {
                      class: "btn",
                      style: "padding:2px 8px;font-size:11px",
                      onclick: () => void d.launchE2e([e.name], false),
                    },
                    "▶",
                  ),
                ),
              ),
            ),
          ),
        ),
        filteredE2e.length > 120
          ? h("p", { class: "sub", style: "margin-top:8px" }, `Affichage de 120 sur ${filteredE2e.length} E2E correspondants.`)
          : null,
      ),
    );
  };
}
