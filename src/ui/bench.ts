// The Kerr Bench's screen, at …/#bench (kerr-bench/3, 17 Dec 2026 — a link to send to players with other hardware): what the test
// measures and what it collects, its depth, the machine as the game recognises it and the profile applied; then the environments it
// plays — a rail of their states, a band of progress, the scene in between —; then the score against the lab's M1 Max (1000), each
// environment's images a second beside the lab's machines and the floor, J0's flight, the costs, the profiles drawn for this machine
// (« Apply », « Remove ») and the report — downloaded, copied, shared, or compared with another one dropped here. Nothing is sent.

import "./bench.css";
import { tr, type Text } from "../i18n";
import type { LocalProfileAction, LocalState } from "../bench/local-action";
import { LAB_MACHINES, type LabMachine, SCORE_REFERENCE } from "../bench/lab-data";
import {
  BENCH_DEPTHS,
  type BenchDepth,
  type BenchReport,
  DEPTH_ENVS,
  estimateSeconds,
  type ReadReport,
  readReport,
  reportFileName,
  steadyFps,
  type Verdict,
} from "../bench/report";
import { type BenchProgress, benchEnvs, type KerrBench } from "../bench/runner";
import { envPlace } from "../quality/env-places";
import { store } from "../util/storage";
import { onEscape, STAYS } from "./keys";

const T = {
  title: { fr: "Kerr Bench", en: "Kerr Bench" },
  intro: {
    fr: "Mesure ce que ta machine fait du jeu d'aujourd'hui : dix environnements — le trou noir, l'orbite, le vol haut et bas, la côte de J0, la mer, Paris la nuit, l'orage, la Lune, Jupiter — joués tels que le jeu est livré, jugés au plancher de ta machine, avec leurs attentes de compilation et de chargement. Le rapport nous sert à régler le jeu pour les machines que nous n'avons pas.",
    en: "Measures what your machine makes of today's game: ten environments — the black hole, orbit, high and low flight, J0's coast, the sea, Paris by night, the storm, the Moon, Jupiter — played as the game ships, judged against your machine's floor, with their compile and loading waits. The report helps us tune the game for the machines we do not have.",
  },
  depth: { fr: "Profondeur", en: "Depth" },
  quick: { fr: "Rapide", en: "Quick" },
  standard: { fr: "Standard", en: "Standard" },
  complete: { fr: "Complet", en: "Complete" },
  quickD: { fr: "4 environnements, 10 s chacun", en: "4 environments, 10 s each" },
  standardD: { fr: "les 10 environnements, 20 s chacun", en: "all 10 environments, 20 s each" },
  completeD: {
    fr: "+ le coût de chaque réglage, le vol J0 entier, des réglages faits pour ta machine",
    en: "+ each setting's cost, J0's whole flight, settings made for your machine",
  },
  envs: { fr: "Environnements", en: "Environments" },
  firstRun: {
    fr: "La première fois, compter jusqu'au double : le jeu compile ses shaders et télécharge le relief et les images de la Terre.",
    en: "The first time, allow up to twice as long: the game compiles its shaders and downloads the Earth's relief and imagery.",
  },
  machine: { fr: "Ta machine", en: "Your machine" },
  machineName: { fr: "Nom de la machine (facultatif)", en: "Machine's name (optional)" },
  machinePh: { fr: "ex. PC de Max, RTX 4050", en: "e.g. Max's PC, RTX 4050" },
  recognised: { fr: "Reconnue : {0} — plancher {1} images/s, visée {2}", en: "Recognised: {0} — floor {1} images/s, aim {2}" },
  unknown: {
    fr: "Pas encore dans nos machines : jugée au plancher de 30 images/s. Ton rapport nous permettra de l'ajouter.",
    en: "Not among our machines yet: judged against a floor of 30 images/s. Your report lets us add it.",
  },
  waiting: { fr: "Le jeu reconnaît ta machine…", en: "The game is recognising your machine…" },
  applied: { fr: "Réglages mesurés ici appliqués ({0}, {1} environnements)", en: "Settings measured here applied ({0}, {1} environments)" },
  remove: { fr: "Retirer", en: "Remove" },
  collected: { fr: "Ce que le rapport contient", en: "What the report holds" },
  c1: { fr: "le GPU tel que WebGPU le nomme, ses fonctions et limites", en: "the GPU as WebGPU names it, its features and limits" },
  c2: {
    fr: "le système et le moteur du navigateur, l'écran, les cœurs annoncés",
    en: "the browser's system and engine, the screen, the cores it tells",
  },
  c3: {
    fr: "par environnement : images/s, régularité, temps GPU, compilations, attentes, mémoire",
    en: "per environment: images/s, steadiness, GPU time, compiles, waits, memory",
  },
  c4: {
    fr: "aucune donnée personnelle, rien n'est envoyé : c'est toi qui transmets le fichier",
    en: "no personal data, nothing is sent: you pass the file on yourself",
  },
  tips: {
    fr: "Pour une mesure juste : portable branché, autres onglets et applications fermés, la fenêtre au premier plan, ne touche à rien. Le son du jeu est coupé pendant le test.",
    en: "For a fair measure: laptop plugged in, other tabs and apps closed, the window in front, hands off. The game's sound is off during the test.",
  },
  go: { fr: "Lancer", en: "Start" },
  back: { fr: "Retour au jeu", en: "Back to the game" },
  cancel: { fr: "Annuler", en: "Cancel" },
  left: { fr: "restantes", en: "left" },
  score: { fr: "Kerr Score", en: "Kerr Score" },
  scoreRef: { fr: "M1 Max du labo = 1000", en: "the lab's M1 Max = 1000" },
  noRef: { fr: "la référence du labo n'est pas encore mesurée", en: "the lab's reference is not measured yet" },
  partial: { fr: "partiel ({0} environnements)", en: "partial ({0} environments)" },
  floorLine: { fr: "{0} / {1} environnements au plancher de {2} images/s", en: "{0} / {1} environments at the {2} images/s floor" },
  env: { fr: "Environnement", en: "Environment" },
  ips: { fr: "images/s", en: "images/s" },
  steady: { fr: "régulier", en: "steady" },
  // (the wait until the image is whole: the kernels, the stand-ins gone, the sky and the scene's maps — not the compiles alone)
  compile: { fr: "image", en: "image" },
  data: { fr: "données", en: "data" },
  journey: { fr: "Le vol J0 entier — Toulon-Hyères, 70 s", en: "J0's whole flight — Toulon-Hyères, 70 s" },
  journeyD: {
    fr: "Images par seconde, seconde après seconde ; le virage à 25 s traverse la côte.",
    en: "Images a second, second by second; the turn at 25 s crosses the coast.",
  },
  turn: { fr: "virage", en: "turn" },
  costs: { fr: "Le coût de chaque réglage (ms d'image gagnées)", en: "Each setting's cost (frame ms saved)" },
  noise: { fr: "bruit", en: "noise" },
  forYou: { fr: "Réglages faits pour ta machine", en: "Settings made for your machine" },
  forYouD: {
    fr: "Tirés de tes propres mesures : seulement de la précision (résolution, ombrage, débruitage…), jamais du contenu. Le mode automatique du jeu les prend dans chaque environnement. Réversible.",
    en: "Drawn from your own measures: only precision (resolution, shading, denoising…), never content. The game's automatic mode takes them in each environment. Reversible.",
  },
  apply: { fr: "Appliquer", en: "Apply" },
  appliedNow: { fr: "Appliqués. Le jeu les prend dès son retour.", en: "Applied. The game takes them as soon as you go back." },
  needComplete: {
    fr: "Pour des réglages faits pour ta machine, lance le passage Complet : il mesure le coût de chaque réglage.",
    en: "For settings made for your machine, run the Complete pass: it measures each setting's cost.",
  },
  nothingNeeded: { fr: "aucun réglage à baisser", en: "nothing to lower" },
  budget: { fr: "budget {0} ms", en: "budget {0} ms" },
  download: { fr: "Télécharger le rapport", en: "Download the report" },
  copy: { fr: "Copier le JSON", en: "Copy the JSON" },
  copied: { fr: "Copié", en: "Copied" },
  share: { fr: "Partager", en: "Share" },
  compare: { fr: "Comparer avec un rapport", en: "Compare with a report" },
  compared: { fr: "Comparé à : {0}", en: "Compared with: {0}" },
  legacy: {
    fr: "Rapport ancien ({0}{1}) : il mesurait le traceur de Kerr sur d'autres scènes — non comparable.",
    en: "An older report ({0}{1}): it measured the Kerr tracer on other scenes — not comparable.",
  },
  again: { fr: "Recommencer", en: "Run again" },
  lost: { fr: "Le GPU a été perdu pendant le test — rapport partiel.", en: "The GPU was lost during the test — a partial report." },
  cancelled: { fr: "Test annulé — rapport partiel.", en: "Test cancelled — a partial report." },
  hidden: {
    fr: "La page est passée en arrière-plan pendant le test : le navigateur la ralentit, ces chiffres sont faussés.",
    en: "The page went to the background during the test: the browser slows it down, these figures are off.",
  },
  blind: {
    fr: "Témoin non vu : diviser les pixels par 4 n'a pas allégé l'image — les coûts de ce passage ne sont pas fiables.",
    en: "Witness not seen: a quarter of the pixels did not lighten the frame — this run's costs are not reliable.",
  },
  errors: { fr: "erreurs pendant le test", en: "errors during the test" },
  missing: { fr: "incomplet", en: "incomplete" },
  lab: { fr: "Labo", en: "Lab" },
  you: { fr: "Toi", en: "You" },
} satisfies Record<string, Text>;

const PHASE: Record<BenchProgress["phase"], Text> = {
  start: { fr: "Préparation", en: "Getting ready" },
  placing: { fr: "Mise en place", en: "Placing" },
  compiling: { fr: "Préparation de l'image (shaders, cartes)", en: "Preparing the image (shaders, maps)" },
  loading: { fr: "Chargement des données", en: "Loading the data" },
  settling: { fr: "Stabilisation", en: "Settling" },
  playing: { fr: "Mesure", en: "Measuring" },
  costs: { fr: "Coût des réglages", en: "Settings' cost" },
  flight: { fr: "Vol J0", en: "J0 flight" },
  done: { fr: "Terminé", en: "Done" },
};

const VERDICT: Record<Verdict, Text> = {
  held: { fr: "au plancher", en: "floor held" },
  near: { fr: "proche", en: "near" },
  under: { fr: "sous le plancher", en: "under the floor" },
  unknown: { fr: "non mesuré", en: "not measured" },
};

/** the precision knobs as the player reads them */
const KNOB: Record<string, Text> = {
  pixelRatio: { fr: "résolution", en: "resolution" },
  earthRasterScale: { fr: "résolution du sol", en: "ground resolution" },
  earthRasterShading: { fr: "ombrage du sol", en: "ground shading" },
  denoise: { fr: "débruitage", en: "denoising" },
  motionDetail: { fr: "détail en mouvement", en: "motion detail" },
  realtimeEps: { fr: "précision du traceur", en: "tracer precision" },
  realtimeSteps: { fr: "pas du traceur", en: "tracer steps" },
  realtimeSubsampling: { fr: "blocs du traceur", en: "tracer blocks" },
  cloudDetail: { fr: "détail des nuages", en: "cloud detail" },
  farFieldLut: { fr: "champ lointain précalculé", en: "precomputed far field" },
};

const DEPTH_TEXT: Record<BenchDepth, [Text, Text]> = {
  quick: [T.quick, T.quickD],
  standard: [T.standard, T.standardD],
  complete: [T.complete, T.completeD],
};

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = ""): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}
function button(label: string, onClick: () => void, cls = "", testid = "") {
  const b = el("button", `kb-btn ${cls}`.trim(), label);
  b.type = "button";
  b.onclick = onClick;
  if (testid) b.dataset.testid = testid;
  return b;
}
const fill = (s: string, ...v: (string | number)[]) => v.reduce<string>((a, x, i) => a.replace(`{${i}}`, String(x)), s);
const SVG = "http://www.w3.org/2000/svg";
function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}): SVGElementTagNameMap[K] {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
}

/** A duration as the screen says it: "≈ 40 s", "≈ 6 min", "≈ 1 h 05". */
export function duration(s: number) {
  if (s < 60) return `≈ ${Math.max(5, Math.round(s / 5) * 5)} s`;
  const m = Math.round(s / 60);
  return m < 60 ? `≈ ${m} min` : `≈ ${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`;
}

/** a profile's value as the player reads it */
function valueText(key: string, v: unknown): string {
  if (key === "realtimeBudget") return fill(tr(T.budget), String(v));
  const name = knobName(key);
  if (typeof v === "number") return `${name} ${v.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
  if (typeof v === "boolean") return `${name} ${v ? "✓" : "✗"}`;
  return `${name} ${String(v)}`;
}

const envLabel = (id: string) => {
  try {
    return tr(envPlace(id).label);
  } catch {
    return id;
  }
};

/** a test's narrowing of the screen's next run (`__bh.bench.limit`, the e2e): its environments, seconds, costs, flight */
export const benchLimit: { value: { envs?: string[]; seconds?: number; costs?: boolean; flight?: boolean } | null } = { value: null };

export interface BenchScreenOptions {
  onClose: () => void;
  localProfile?: LocalProfileAction | null;
}

export class BenchScreen {
  private root = el("div", "kb");
  private unEscape: (() => void) | null = null;
  private depth: BenchDepth = ((): BenchDepth => {
    const d = store.get("kerr.bench-depth");
    return BENCH_DEPTHS.includes(d as BenchDepth) ? (d as BenchDepth) : "standard";
  })();
  private get limit() {
    return benchLimit.value;
  }

  constructor(
    private bench: KerrBench,
    private o: BenchScreenOptions,
  ) {
    this.root.setAttribute("role", "dialog");
    this.root.setAttribute("aria-label", tr(T.title));
    this.root.dataset.testid = "kerr-bench";
    document.body.append(this.root);
    document.body.classList.add("benching");
    this.unEscape = onEscape(() => {
      if (this.bench.running) {
        this.bench.cancel();
        return STAYS;
      }
      this.close();
      return undefined;
    }, this.root);
    this.intro();
  }

  // ---------------------------------------------------------------------------------------------- the start

  private intro() {
    const p = el("div", "kb-panel kb-wide");
    p.dataset.testid = "kb-intro";
    p.append(el("div", "kb-code", "KB-03 · WEBGPU · kerr-bench/3"), el("h1", "", tr(T.title)), el("p", "kb-lede", tr(T.intro)));
    const cols = el("div", "kb-cols");
    const left = el("div", "kb-col");
    const right = el("div", "kb-col");
    cols.append(left, right);
    p.append(cols);
    // the depth: three cards, each with its time and what it measures
    left.append(el("span", "kb-label", tr(T.depth)));
    const depths = el("div", "kb-depths");
    const chips = el("div", "kb-chips");
    const update = () => {
      for (const b of depths.children) b.setAttribute("aria-pressed", String((b as HTMLElement).dataset.depth === this.depth));
      chips.replaceChildren(...benchEnvs(this.depth).map((e) => el("span", "kb-chip", tr(e.label))));
    };
    for (const d of BENCH_DEPTHS) {
      const b = button(
        "",
        () => {
          this.depth = d;
          store.set("kerr.bench-depth", d);
          update();
        },
        "kb-depth",
        `kb-depth-${d}`,
      );
      b.dataset.depth = d;
      b.append(
        el("b", "", tr(DEPTH_TEXT[d][0])),
        el("span", "kb-time", duration(estimateSeconds(d))),
        el("small", "", tr(DEPTH_TEXT[d][1])),
      );
      depths.append(b);
    }
    left.append(depths, el("span", "kb-label", tr(T.envs)), chips, el("div", "kb-note", tr(T.firstRun)));
    // the machine: as the game recognises it, the profile applied
    right.append(el("span", "kb-label", tr(T.machine)));
    const mach = el("div", "kb-machine");
    right.append(mach);
    const drawMachine = () => {
      const seen = this.bench.classSeen().seen;
      const st = this.o.localProfile?.state() ?? null;
      const rows: HTMLElement[] = [];
      if (!seen) rows.push(el("div", "kb-dim", tr(T.waiting)));
      else if (seen.recognised) rows.push(el("div", "kb-ok", fill(tr(T.recognised), seen.label, seen.floorFps, seen.aimFps)));
      else rows.push(el("div", "kb-warn-soft", tr(T.unknown)));
      if (st?.applied) rows.push(this.appliedRow(st, drawMachine));
      mach.replaceChildren(...rows);
      return !!seen;
    };
    // (the fingerprint waits for the display's refresh measured: drawn again until it is)
    if (!drawMachine()) {
      const id = setInterval(() => {
        if (!this.root.isConnected || drawMachine()) clearInterval(id);
      }, 500);
    }
    right.append(el("span", "kb-label", tr(T.machineName)));
    const name = el("input", "kb-input");
    name.placeholder = tr(T.machinePh);
    name.maxLength = 80;
    name.value = store.get("kerr.bench-machine") ?? "";
    name.dataset.testid = "kb-name";
    right.append(name, el("span", "kb-label", tr(T.collected)));
    const ul = el("ul", "kb-collect");
    for (const k of [T.c1, T.c2, T.c3, T.c4]) ul.append(el("li", "", tr(k)));
    right.append(ul);
    p.append(el("div", "kb-tips", tr(T.tips)));
    const row = el("div", "kb-row");
    const go = button(
      tr(T.go),
      () => {
        store.set("kerr.bench-machine", name.value.trim());
        void this.start(name.value.trim());
      },
      "kb-go",
      "kb-go",
    );
    row.append(
      button(tr(T.back), () => this.close(), "", "kb-back"),
      this.comparePicker(null),
      go,
    );
    p.append(row);
    update();
    this.root.replaceChildren(p);
    go.focus();
  }

  /** the profile applied: its source and « Remove » */
  private appliedRow(st: LocalState, redraw: () => void) {
    const a = st.applied!;
    const r = el("div", "kb-applied");
    r.dataset.testid = "kb-applied";
    r.append(el("span", "", fill(tr(T.applied), a.appliedAt.slice(0, 10), a.envs.length)));
    r.append(
      button(
        tr(T.remove),
        () => {
          this.o.localProfile?.clear();
          redraw();
        },
        "kb-small",
        "kb-remove",
      ),
    );
    return r;
  }

  // ---------------------------------------------------------------------------------------------- the run

  private async start(machineLabel: string) {
    const ids = this.limit?.envs ?? DEPTH_ENVS[this.depth];
    // the rail: each environment's state
    const rail = el("div", "kb-rail");
    rail.dataset.testid = "kb-rail";
    rail.append(el("div", "kb-code", `KB-03 · ${tr(DEPTH_TEXT[this.depth][0]).toUpperCase()}`));
    const rows = new Map<string, HTMLElement>();
    for (const id of ids) {
      const r = el("div", "kb-rail-row");
      r.dataset.env = id;
      r.dataset.state = "pending";
      r.dataset.testid = `kb-env-${id}`;
      r.append(el("i", "kb-dot"), el("span", "", envLabel(id)), el("b", "", ""));
      rows.set(id, r);
      rail.append(r);
    }
    const costs = this.limit?.costs ?? this.depth === "complete";
    const flight = this.limit?.flight ?? this.depth === "complete";
    if (flight) {
      const r = el("div", "kb-rail-row");
      r.dataset.env = "j0-flight";
      r.dataset.state = "pending";
      r.append(el("i", "kb-dot"), el("span", "", tr(T.journey).split(" — ")[0]!), el("b", "", ""));
      rows.set("j0-flight", r);
      rail.append(r);
    }
    // the band: the environment, its phase, the live rate, the progress, the time left
    const band = el("div", "kb-run");
    band.dataset.testid = "kb-run";
    const head = el("div", "kb-run-head");
    const what = el("span", "kb-run-env", "");
    const fps = el("b", "kb-run-fps", "");
    head.append(what, fps);
    const bar = el("div", "kb-bar");
    const barFill = el("i");
    bar.append(barFill);
    const foot = el("div", "kb-run-foot");
    const phase = el("span", "", "");
    const cancel = button(tr(T.cancel), () => this.bench.cancel(), "kb-cancel", "kb-cancel");
    foot.append(phase, cancel);
    band.append(head, bar, foot);
    this.root.replaceChildren(rail, band);
    const t0 = performance.now();
    let active = "";
    const report = await this.bench.run({
      depth: this.depth,
      machineLabel,
      ...(this.limit?.envs ? { envs: this.limit.envs } : {}),
      ...(this.limit?.seconds ? { seconds: this.limit.seconds } : {}),
      costs,
      flight,
      onProgress: (p) => {
        if (p.env && p.env !== active) {
          const was = rows.get(active);
          if (was && was.dataset.state === "active") was.dataset.state = "pending";
          active = p.env;
          const r = rows.get(p.env);
          if (r && r.dataset.state === "pending") r.dataset.state = "active";
        }
        what.textContent = p.label ? (p.env === "j0-flight" ? tr(T.journey).split(" — ")[0]! : envLabel(p.env)) : tr(T.title);
        const left = p.frac > 0.04 ? ((performance.now() - t0) / 1000) * (1 / p.frac - 1) : null;
        phase.textContent = [
          tr(PHASE[p.phase]) + (p.detail ? ` : ${knobName(p.detail)}` : ""),
          left !== null ? `${duration(left)} ${tr(T.left)}` : "",
        ]
          .filter(Boolean)
          .join(" · ");
        fps.textContent = p.phase === "playing" || p.phase === "flight" ? `${p.fps.toFixed(0)} ${tr(T.ips)}` : "";
        barFill.style.width = `${(100 * p.frac).toFixed(1)}%`;
      },
      onEnv: (e) => {
        const r = rows.get(e.id);
        if (!r) return;
        r.dataset.state = e.status === "error" || e.status === "skipped" ? "error" : e.verdict;
        r.lastElementChild!.textContent = e.play ? `${e.play.fps.toFixed(0)}` : "—";
        r.title = [tr(VERDICT[e.verdict]), ...e.missing].join("\n");
      },
    });
    const j = rows.get("j0-flight");
    if (j && report.journey) {
      j.dataset.state = report.journey.verdict;
      j.lastElementChild!.textContent = report.journey.play ? `${report.journey.play.fps.toFixed(0)}` : "—";
    }
    this.results(report);
  }

  // ---------------------------------------------------------------------------------------------- the results

  private results(r: BenchReport, other?: ReadReport) {
    const p = el("div", "kb-panel kb-wide kb-results");
    p.dataset.testid = "kb-results";
    const oth = other?.kind === "v3" ? other.report : null;
    p.append(
      el("div", "kb-code", `KB-03 · ${tr(DEPTH_TEXT[r.depth][0]).toUpperCase()} · ${duration(r.durationS).replace("≈ ", "")}`),
      el("h1", "", tr(T.title)),
    );
    // the hero: the score, the floor's line, the machine
    const hero = el("div", "kb-hero");
    const sc = el("div", "kb-score");
    sc.dataset.testid = "kb-score";
    sc.append(el("b", "", r.score.kerrScore === null ? "—" : String(r.score.kerrScore)));
    const scLabel = el("span", "", tr(T.score));
    sc.append(scLabel, el("small", "", r.score.kerrScore === null ? tr(T.noRef) : tr(T.scoreRef)));
    if (r.score.kerrScore !== null && r.score.partial) sc.append(el("small", "kb-warn-soft", fill(tr(T.partial), r.score.measured)));
    if (oth) sc.append(el("small", "kb-dim", `⇄ ${oth.score.kerrScore ?? "—"}`));
    const facts = el("div", "kb-facts");
    const floor = r.class?.floorFps ?? 30;
    const meas = r.envs.filter((e) => e.play).length;
    const gauge = el("div", "kb-gauge");
    for (const e of r.envs) {
      const g = el("i");
      g.dataset.state = e.verdict;
      g.title = `${envLabel(e.id)} — ${tr(VERDICT[e.verdict])}`;
      gauge.append(g);
    }
    facts.append(el("div", "kb-floor", fill(tr(T.floorLine), r.score.held, meas, floor)), gauge);
    facts.append(
      el(
        "div",
        "kb-sys",
        [
          r.class ? (r.class.recognised ? r.class.label : `${r.class.id}`) : "",
          r.gpu.description || r.gpu.vendor,
          r.gpu.architecture,
          `${r.browser.platform} ${r.browser.engine}`.trim(),
          `${r.screen.css.join("×")} @${r.screen.dpr}`,
          r.memory.peakMiB !== null ? `${Math.round(r.memory.peakMiB)} MiB GPU` : "",
        ]
          .filter(Boolean)
          .join(" · "),
      ),
    );
    hero.append(sc, facts);
    p.append(hero);
    // the warnings
    if (r.cancelled) p.append(el("div", "kb-warn", tr(T.cancelled)));
    if (r.errors.deviceLost) p.append(el("div", "kb-warn", tr(T.lost)));
    if (r.envs.some((e) => e.play?.reasons.hidden)) p.append(el("div", "kb-warn", tr(T.hidden)));
    if (r.witness && !r.witness.seen) p.append(el("div", "kb-warn", tr(T.blind)));
    if (r.errors.gpu) p.append(el("div", "kb-warn", `${r.errors.gpu} ${tr(T.errors)}`));
    if (other?.kind === "legacy")
      p.append(
        el("div", "kb-warn-soft", fill(tr(T.legacy), other.schema, other.kerrScore !== null ? ` · Kerr Score ${other.kerrScore}` : "")),
      );
    if (oth)
      p.append(
        el(
          "div",
          "kb-dim",
          fill(
            tr(T.compared),
            [oth.machineLabel, oth.class?.label, oth.gpu.description].filter(Boolean).join(" · ") || oth.runId.slice(0, 8),
          ),
        ),
      );
    // the chart: each environment's images a second, the floor, the lab's machines, the other report
    p.append(envChart(r, floor, oth));
    p.append(envTable(r, oth));
    if (r.journey?.points.length) p.append(journeyChart(r.journey, floor));
    if (r.envs.some((e) => e.costs?.rows.length)) p.append(costTable(r));
    p.append(this.forYou(r));
    // the report
    const json = JSON.stringify(r, null, 1);
    const row = el("div", "kb-row");
    const copy = button(
      tr(T.copy),
      () => {
        void navigator.clipboard?.writeText(json).then(() => (copy.textContent = tr(T.copied)));
      },
      "",
      "kb-copy",
    );
    row.append(
      button(tr(T.download), () => download(json, reportFileName(r)), "kb-go", "kb-download"),
      copy,
    );
    const file = new File([json], reportFileName(r), { type: "application/json" });
    if (navigator.canShare?.({ files: [file] }))
      row.append(button(tr(T.share), () => void navigator.share({ files: [file], title: tr(T.title) }).catch(() => {})));
    row.append(this.comparePicker(r));
    const row2 = el("div", "kb-row");
    row2.append(
      button(tr(T.again), () => this.intro(), "", "kb-again"),
      button(tr(T.back), () => this.close(), "", "kb-back"),
    );
    p.append(row, row2);
    this.root.replaceChildren(p);
  }

  /** the profiles drawn for this machine: what each environment lowers, « Apply » / « Remove » */
  private forYou(r: BenchReport) {
    const box = el("div", "kb-foryou");
    box.dataset.testid = "kb-foryou";
    box.append(el("span", "kb-label", tr(T.forYou)));
    if (!r.proposed) {
      box.append(el("p", "kb-dim", tr(T.needComplete)));
      return box;
    }
    box.append(el("p", "kb-dim", tr(T.forYouD)));
    const list = el("div", "kb-prof");
    for (const pr of r.proposed.profiles) {
      const e = r.envs.find((x) => x.env === pr.env);
      const lowered = Object.entries(pr.settings).filter(([k]) => k !== "realtimeBudget");
      const row = el("div", "kb-prof-row");
      row.append(
        el("b", "", e ? envLabel(e.id) : pr.env),
        el("span", "", lowered.length ? lowered.map(([k, v]) => valueText(k, v)).join(" · ") : tr(T.nothingNeeded)),
        el("small", "kb-dim", `p95 ${pr.p95.toFixed(0)} → ${pr.p95Estimated.toFixed(0)} ms`),
      );
      list.append(row);
    }
    box.append(list);
    const act = this.o.localProfile;
    const state = el("div", "kb-row kb-row-left");
    const draw = () => {
      const st = act?.state() ?? null;
      const kids: HTMLElement[] = [];
      if (st?.canApply)
        kids.push(
          button(
            tr(T.apply),
            () => {
              act!.apply();
              draw();
            },
            "kb-go",
            "kb-apply",
          ),
        );
      if (st?.applied) kids.push(el("span", "kb-ok", tr(T.appliedNow)), this.appliedRow(st, draw));
      else if (st && !st.canApply && st.why) kids.push(el("span", "kb-dim", st.why));
      state.replaceChildren(...kids);
    };
    draw();
    box.append(state);
    return box;
  }

  /** a report dropped here: compared (this one's), or shown (none run yet) */
  private comparePicker(r: BenchReport | null) {
    const wrap = el("span");
    const pick = el("input");
    pick.type = "file";
    pick.accept = "application/json,.json";
    pick.hidden = true;
    pick.dataset.testid = "kb-compare-input";
    pick.onchange = async () => {
      const f = pick.files?.[0];
      if (!f) return;
      try {
        const read = readReport(JSON.parse(await f.text()));
        if (r) this.results(r, read);
        else if (read.kind === "v3") this.results(read.report);
        else alert(fill(tr(T.legacy), read.schema, read.kerrScore !== null ? ` · Kerr Score ${read.kerrScore}` : ""));
      } catch (e) {
        alert((e as Error).message);
      }
    };
    wrap.append(
      button(tr(T.compare), () => pick.click(), "", "kb-compare"),
      pick,
    );
    return wrap;
  }

  private close() {
    this.unEscape?.();
    this.unEscape = null;
    this.root.remove();
    document.body.classList.remove("benching");
    this.o.onClose();
  }
}

// ------------------------------------------------------------------------------------------------ the charts

/** the lab's machines (their runs of this bench), the reference first */
const labMachines = (): LabMachine[] =>
  [...LAB_MACHINES].sort((a, b) => (a.classId === SCORE_REFERENCE ? -1 : b.classId === SCORE_REFERENCE ? 1 : 0));

/**
 * Each environment's images a second as a bar (the median), its steady rate (1000 / p95) as the bar's darker part, the floor as a line,
 * the lab's machines and the other report as ticks — one axis, hover for the figures.
 */
function envChart(r: BenchReport, floor: number, other: BenchReport | null) {
  const lab = labMachines();
  const rows = r.envs;
  const all = [
    ...rows.map((e) => e.play?.fps ?? 0),
    ...lab.flatMap((m) => rows.map((e) => m.envs[e.id]?.fps ?? 0)),
    ...(other ? rows.map((e) => other.envs.find((x) => x.id === e.id)?.play?.fps ?? 0) : []),
    floor * 1.3,
  ];
  const max = Math.max(...all) * 1.08;
  // (the labels' column wide enough for the longest name — « Gargantua, the disk's close pass » —, a longer one cut with « … »)
  const W = 760,
    L = 236,
    R = 16,
    H0 = 22,
    RH = 26;
  const H = H0 + rows.length * RH + 26;
  const x = (v: number) => L + ((W - L - R) * Math.max(0, v)) / max;
  const s = svg("svg", { viewBox: `0 0 ${W} ${H}`, class: "kb-chart", role: "img" });
  s.dataset.testid = "kb-env-chart";
  // the axis: a tick every 10 or 30 images/s
  const step = max > 150 ? 30 : max > 60 ? 20 : 10;
  for (let v = 0; v <= max; v += step) {
    s.append(svg("line", { x1: x(v), x2: x(v), y1: H0 - 6, y2: H - 22, class: "kb-grid" }));
    const t = svg("text", { x: x(v), y: H - 8, class: "kb-axis", "text-anchor": "middle" });
    t.textContent = String(v);
    s.append(t);
  }
  rows.forEach((e, i) => {
    const y = H0 + i * RH;
    const lab0 = svg("text", { x: L - 8, y: y + 15, class: "kb-rowlabel", "text-anchor": "end" });
    const name = envLabel(e.id);
    lab0.textContent = name.length > 34 ? `${name.slice(0, 33)}…` : name;
    s.append(lab0);
    if (e.play) {
      const bar = svg("rect", { x: L, y: y + 4, width: Math.max(1, x(e.play.fps) - L), height: 14, rx: 2, class: `kb-bar-${e.verdict}` });
      const tip = svg("title");
      tip.textContent = `${envLabel(e.id)} — ${e.play.fps} ${tr(T.ips)} · p95 ${e.play.p95} ms · GPU ${e.play.gpuP50} ms · ${tr(VERDICT[e.verdict])}`;
      bar.append(tip);
      s.append(bar);
      const st = steadyFps(e.play);
      if (st) s.append(svg("rect", { x: L, y: y + 4, width: Math.max(1, x(st) - L), height: 14, rx: 2, class: "kb-bar-steady" }));
      const v = svg("text", { x: x(e.play.fps) + 5, y: y + 15, class: "kb-val" });
      v.textContent = e.play.fps.toFixed(0);
      s.append(v);
    }
    for (const [k, m] of lab.entries()) {
      const le = m.envs[e.id];
      if (!le) continue;
      const tick = svg("line", { x1: x(le.fps), x2: x(le.fps), y1: y + 1, y2: y + 21, class: `kb-lab kb-lab-${k}` });
      const tip = svg("title");
      tip.textContent = `${tr(T.lab)} ${m.label} — ${le.fps} ${tr(T.ips)} · p95 ${le.p95} ms`;
      tick.append(tip);
      s.append(tick);
    }
    const o = other?.envs.find((x) => x.id === e.id)?.play;
    if (o) {
      const tick = svg("line", { x1: x(o.fps), x2: x(o.fps), y1: y + 1, y2: y + 21, class: "kb-other" });
      const tip = svg("title");
      tip.textContent = `⇄ ${o.fps} ${tr(T.ips)} · p95 ${o.p95} ms`;
      tick.append(tip);
      s.append(tick);
    }
  });
  s.append(svg("line", { x1: x(floor), x2: x(floor), y1: H0 - 8, y2: H - 22, class: "kb-floorline" }));
  const fl = svg("text", { x: x(floor) + 4, y: H0 - 10, class: "kb-axis kb-floortext" });
  fl.textContent = `${floor}`;
  s.append(fl);
  const box = el("div", "kb-chartbox");
  const legend = el("div", "kb-legend");
  legend.append(el("span", "kb-key kb-key-you", tr(T.you)), el("span", "kb-key kb-key-steady", tr(T.steady)));
  for (const [k, m] of lab.entries()) legend.append(el("span", `kb-key kb-key-lab kb-lab-${k}`, `${tr(T.lab)} · ${m.label}`));
  if (other) legend.append(el("span", "kb-key kb-key-other", "⇄"));
  box.append(s, legend);
  return box;
}

/** each environment's figures: verdict, rates, GPU, the waits and the compiles, the memory, the lab's and the other's rate */
function envTable(r: BenchReport, other: BenchReport | null) {
  const lab = labMachines();
  const t = el("table", "kb-table");
  t.dataset.testid = "kb-env-table";
  const hr = el("tr");
  const heads = [
    tr(T.env),
    "",
    tr(T.ips),
    "p95 ms",
    "GPU ms",
    `${tr(T.compile)} s`,
    `${tr(T.data)} s`,
    "MiB",
    ...lab.map((m) => m.label),
    ...(other ? ["⇄"] : []),
  ];
  for (const h of heads) hr.append(el("th", "", h));
  t.append(hr);
  for (const e of r.envs) {
    const row = el("tr");
    row.dataset.env = e.id;
    const pill = el("span", `kb-pill kb-pill-${e.verdict}`, tr(VERDICT[e.verdict]));
    const cells: (string | HTMLElement)[] = [
      envLabel(e.id) + (e.missing.length ? ` · ${tr(T.missing)}` : ""),
      pill,
      e.play ? e.play.fps.toFixed(0) : e.status,
      e.play ? e.play.p95.toFixed(1) : "",
      e.play ? e.play.gpuP50.toFixed(1) : "",
      `${(e.waits.kernelsMs / 1000).toFixed(1)}${e.loads.kernels.n ? ` (${e.loads.kernels.n})` : ""}`,
      (e.waits.dataMs / 1000).toFixed(1),
      e.vramMiB !== null ? String(e.vramMiB) : "",
      ...lab.map((m) => (m.envs[e.id] ? m.envs[e.id]!.fps.toFixed(0) : "—")),
      ...(other ? [other.envs.find((x) => x.id === e.id)?.play?.fps.toFixed(0) ?? "—"] : []),
    ];
    for (const c of cells) {
      const td = el("td");
      if (typeof c === "string") td.textContent = c;
      else td.append(c);
      row.append(td);
    }
    (row.firstElementChild as HTMLElement).title = [
      `${e.env}${e.seen && e.seen !== e.env ? ` (seen ${e.seen})` : ""}`,
      e.profile ? `profile ${JSON.stringify(e.profile.settings)}` : "",
      `kernels ${e.loads.kernels.n} (${(e.loads.kernels.ms / 1000).toFixed(1)} s) · pipelines ${e.loads.pipelines.n} · tiles ${e.loads.tiles.n} · textures ${e.loads.textures.n}`,
      ...e.missing,
      e.error ?? "",
    ]
      .filter(Boolean)
      .join("\n");
    t.append(row);
  }
  return t;
}

/** J0's flight, second by second: images a second, the floor, the turn, the lab's mean */
function journeyChart(j: NonNullable<BenchReport["journey"]>, floor: number) {
  const box = el("div", "kb-chartbox");
  box.dataset.testid = "kb-journey";
  box.append(el("span", "kb-label", tr(T.journey)), el("p", "kb-dim", tr(T.journeyD)));
  const W = 760,
    H = 190,
    L = 40,
    R = 12,
    Tp = 10,
    B = 24;
  const lab = labMachines().filter((m) => m.journey);
  const max = Math.max(floor * 1.3, ...j.points.map((p) => p.fps), ...lab.map((m) => m.journey!.fps)) * 1.08;
  const x = (t: number) => L + ((W - L - R) * t) / j.seconds;
  const y = (v: number) => H - B - ((H - B - Tp) * Math.max(0, v)) / max;
  const s = svg("svg", { viewBox: `0 0 ${W} ${H}`, class: "kb-chart", role: "img" });
  const step = max > 150 ? 30 : max > 60 ? 20 : 10;
  for (let v = 0; v <= max; v += step) {
    s.append(svg("line", { x1: L, x2: W - R, y1: y(v), y2: y(v), class: "kb-grid" }));
    const t = svg("text", { x: L - 6, y: y(v) + 4, class: "kb-axis", "text-anchor": "end" });
    t.textContent = String(v);
    s.append(t);
  }
  for (let t = 0; t <= j.seconds; t += 10) {
    const a = svg("text", { x: x(t), y: H - 6, class: "kb-axis", "text-anchor": "middle" });
    a.textContent = `${t} s`;
    s.append(a);
  }
  s.append(svg("line", { x1: x(25), x2: x(25), y1: Tp, y2: H - B, class: "kb-turn" }));
  const tt = svg("text", { x: x(25) + 4, y: Tp + 10, class: "kb-axis" });
  tt.textContent = tr(T.turn);
  s.append(tt);
  s.append(svg("line", { x1: L, x2: W - R, y1: y(floor), y2: y(floor), class: "kb-floorline" }));
  for (const [k, m] of lab.entries())
    s.append(svg("line", { x1: L, x2: W - R, y1: y(m.journey!.fps), y2: y(m.journey!.fps), class: `kb-lab kb-lab-${k} kb-lab-h` }));
  const pts = j.points.map((p) => `${x(p.t).toFixed(1)},${y(p.fps).toFixed(1)}`).join(" ");
  s.append(svg("polyline", { points: pts, class: "kb-line" }));
  for (const p of j.points) {
    const c = svg("circle", { cx: x(p.t), cy: y(p.fps), r: 3, class: "kb-pt" });
    const tip = svg("title");
    tip.textContent = `${p.t} s — ${p.fps} ${tr(T.ips)} · p95 ${p.p95} ms · GPU ${p.gpu} ms · ${p.env ?? "?"}${p.tilesPending ? ` · tiles ${p.tilesPending}` : ""}${p.compiling ? ` · compiling ${p.compiling}` : ""}`;
    c.append(tip);
    s.append(c);
  }
  box.append(s);
  return box;
}

/** the costs: each environment's knobs, what their lighter value saves and the noise */
function costTable(r: BenchReport) {
  const d = el("details", "kb-costs");
  d.dataset.testid = "kb-costs";
  d.append(el("summary", "", tr(T.costs)));
  const t = el("table", "kb-table");
  for (const e of r.envs) {
    if (!e.costs?.rows.length) continue;
    const head = el("tr");
    head.append(el("th", "", envLabel(e.id)), el("th", "", `${e.costs.base.p50} / ${e.costs.base.p95} ms`), el("th", "", tr(T.noise)));
    t.append(head);
    for (const k of e.costs.rows) {
      const row = el("tr");
      row.append(
        el("td", "", `${knobName(k.key)} ${String(k.heavy)} → ${String(k.light)}`),
        el(
          "td",
          k.saving > 2 * k.noise && k.saving > 0.3 ? "kb-gain" : "kb-dim",
          `${k.saving > 0 ? "−" : "+"}${Math.abs(k.saving).toFixed(2)}`,
        ),
        el("td", "kb-dim", k.noise.toFixed(2)),
      );
      t.append(row);
    }
  }
  d.append(t);
  return d;
}

function download(text: string, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/** a knob's name as the player reads it */
function knobName(key: string) {
  const t = KNOB[key];
  return t ? tr(t) : key;
}
