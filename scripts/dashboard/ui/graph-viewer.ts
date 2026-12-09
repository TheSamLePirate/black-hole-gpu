// The graphs' viewer of the Proofs view: a Mermaid diagram drawn in the dashboard's own colours, that one reads — the wheel
// zooms where the pointer is, a drag moves it, a double click fits it, `F` puts it full screen (Escape leaves), `0` fits, `+`/`−`
// zoom, a search lights the states whose name matches and goes to the first, a flowchart turned left-to-right or top-to-bottom,
// its source shown, copied or saved as SVG. The widget owns its node (`data-own`): the page's repaints leave it as it is — its
// zoom, its place, its search kept.

interface MermaidApi {
  initialize(opts: Record<string, unknown>): void;
  render(id: string, code: string): Promise<{ svg: string }>;
}

// (an exact version: the page's look does not change under us)
const MERMAID_URL = "https://cdn.jsdelivr.net/npm/mermaid@11.4.1/dist/mermaid.esm.min.mjs";
let loader: Promise<MermaidApi | null> | null = null;
let themed = "";
const token = (name: string, fallback: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
const isDark = () => {
  const t = document.documentElement.dataset.theme;
  return t ? t !== "light" : !matchMedia("(prefers-color-scheme: light)").matches;
};
export const themeKey = () => (isDark() ? "dark" : "light");

async function mermaid(): Promise<MermaidApi | null> {
  loader ??= import(/* @vite-ignore */ MERMAID_URL).then(
    (m: { default: MermaidApi }) => m.default,
    () => null,
  );
  const m = await loader;
  // (initialised again when the theme changed: its colours read from the page's tokens)
  if (m && themed !== themeKey()) {
    themed = themeKey();
    m.initialize({
      startOnLoad: false,
      securityLevel: "loose",
      theme: "base",
      themeVariables: {
        darkMode: isDark(),
        fontFamily: token("--sans", "Inter, sans-serif"),
        fontSize: "15px",
        background: "transparent",
        primaryColor: token("--panel2", "#191e29"),
        primaryTextColor: token("--text", "#e6e9ef"),
        primaryBorderColor: token("--line2", "#2e3646"),
        secondaryColor: token("--panel", "#141821"),
        tertiaryColor: token("--bg2", "#10131a"),
        lineColor: token("--muted", "#8a93a6"),
        textColor: token("--text", "#e6e9ef"),
        edgeLabelBackground: token("--bg", "#0b0d12"),
        clusterBkg: token("--bg2", "#10131a"),
        clusterBorder: token("--line2", "#2e3646"),
        titleColor: token("--text", "#e6e9ef"),
        nodeTextColor: token("--text", "#e6e9ef"),
      },
      flowchart: {
        htmlLabels: true,
        curve: "basis",
        nodeSpacing: 46,
        rankSpacing: 64,
        padding: 14,
        useMaxWidth: false,
        diagramPadding: 16,
      },
      state: { useMaxWidth: false },
    });
  }
  return m;
}

const svgCache = new Map<string, string>();
const widgets = new Map<string, HTMLElement>();
let seq = 0;

export interface GraphSpec {
  /** stable: the graph's id — its zoom and place kept under it */
  key: string;
  title: string;
  code: string;
  /** what the colours mean */
  legend?: { swatch: string; label: string }[];
  subtitle?: string;
}

/** The viewer of one graph: the same node while it stays on the page (the page's morph keeps a `data-own` node). */
export function graphViewer(g: GraphSpec): HTMLElement {
  const own = `gv:${g.key}:${themeKey()}:${hash(g.code)}`;
  const had = widgets.get(own);
  if (had?.isConnected) {
    const stub = document.createElement("div");
    stub.setAttribute("data-own", own);
    return stub;
  }
  if (had) return had;
  const w = build(g, own);
  widgets.set(own, w);
  return w;
}

function hash(s: string) {
  let x = 0;
  for (let i = 0; i < s.length; i++) x = (x * 31 + s.charCodeAt(i)) | 0;
  return (x >>> 0).toString(36);
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
function button(label: string, title: string, on: () => void, cls = "") {
  const b = el("button", `gv-btn ${cls}`.trim(), label);
  b.type = "button";
  b.title = title;
  b.onclick = (e) => {
    e.stopPropagation();
    on();
  };
  return b;
}

function build(g: GraphSpec, own: string): HTMLElement {
  const root = el("div", "gv");
  root.setAttribute("data-own", own);
  root.tabIndex = 0;
  let code = g.code;
  const flow = /^\s*flowchart\s+(LR|TB|TD|RL|BT)/.exec(code);
  let dir = flow ? (flow[1] === "LR" || flow[1] === "RL" ? "LR" : "TB") : null;
  let k = 1;
  let x = 0;
  let y = 0;
  let natural = { w: 0, h: 0 };
  let showSource = false;
  // (the reader moved or zoomed it: a resize no longer fits it again)
  let moved = false;

  // the bar: the title, the legend, the tools
  const bar = el("div", "gv-bar");
  const head = el("div", "gv-head");
  head.append(el("div", "gv-title", g.title));
  if (g.subtitle) head.append(el("div", "gv-sub", g.subtitle));
  const legend = el("div", "gv-legend");
  for (const l of g.legend ?? []) {
    const it = el("span", "gv-leg");
    const sw = el("i");
    sw.style.cssText = l.swatch;
    it.append(sw, document.createTextNode(l.label));
    legend.append(it);
  }
  const tools = el("div", "gv-tools");
  const search = el("input", "gv-search");
  search.type = "search";
  search.placeholder = "Chercher un état…";
  search.onkeydown = (e) => e.stopPropagation();
  search.oninput = () => find(search.value);
  const pct = el("span", "gv-pct", "100 %");
  const dirBtn = dir
    ? button(dir === "LR" ? "↔" : "↕", "Sens du graphe : de gauche à droite ou de haut en bas", () => {
        dir = dir === "LR" ? "TB" : "LR";
        dirBtn!.textContent = dir === "LR" ? "↔" : "↕";
        code = code.replace(/^(\s*flowchart\s+)(LR|TB|TD|RL|BT)/, `$1${dir}`);
        void draw(true);
      })
    : null;
  const srcBtn = button("</>", "Le code Mermaid", () => {
    showSource = !showSource;
    srcBtn.classList.toggle("on", showSource);
    src.hidden = !showSource;
    canvas.hidden = showSource;
  });
  const fullBtn = button("⛶", "Plein écran (F) — Échap pour sortir", () => toggleFull(), "gv-full-btn");
  tools.append(
    search,
    button("−", "Dézoomer (−)", () => zoomAt(1 / 1.25)),
    pct,
    button("+", "Zoomer (+)", () => zoomAt(1.25)),
    button("⤢", "Ajuster à la fenêtre (0, ou double clic)", () => fit()),
    ...(dirBtn ? [dirBtn] : []),
    srcBtn,
    button("⧉", "Copier le code Mermaid", () => void navigator.clipboard?.writeText(code)),
    button("⤓", "Enregistrer en SVG", () => save()),
    fullBtn,
  );
  bar.append(head, legend, tools);

  // the canvas: the world moved and scaled inside it
  const canvas = el("div", "gv-canvas");
  const world = el("div", "gv-world");
  canvas.append(world);
  const hint = el("div", "gv-hint", "molette : zoom · glisser : déplacer · double clic : ajuster · F : plein écran");
  canvas.append(hint);
  // (the mini-map of a large graph: the whole of it, the part shown framed; a click or a drag there goes to that place)
  const mini = el("div", "gv-mini");
  const miniImg = el("img");
  miniImg.alt = "";
  miniImg.draggable = false;
  const miniBox = el("div", "gv-mini-box");
  mini.append(miniImg, miniBox);
  mini.hidden = true;
  canvas.append(mini);
  const miniScale = () => (natural.w ? mini.clientWidth / natural.w : 0);
  const miniGo = (e: PointerEvent) => {
    const r = mini.getBoundingClientRect();
    const ms = miniScale();
    if (!ms) return;
    const c = canvas.getBoundingClientRect();
    x = c.width / 2 - ((e.clientX - r.left) / ms) * k;
    y = c.height / 2 - ((e.clientY - r.top) / ms) * k;
    moved = true;
    apply();
  };
  mini.addEventListener("pointerdown", (e) => {
    e.stopPropagation();
    mini.setPointerCapture(e.pointerId);
    miniGo(e);
    mini.onpointermove = (m) => miniGo(m);
  });
  mini.addEventListener("pointerup", () => (mini.onpointermove = null));
  const src = el("pre", "gv-src", code);
  src.hidden = true;
  root.append(bar, canvas, src);

  const apply = () => {
    world.style.transform = `translate(${x}px, ${y}px) scale(${k})`;
    pct.textContent = `${Math.round(k * 100)} %`;
    const ms = miniScale();
    if (!mini.hidden && ms) {
      const c = canvas.getBoundingClientRect();
      miniBox.style.left = `${(-x / k) * ms}px`;
      miniBox.style.top = `${(-y / k) * ms}px`;
      miniBox.style.width = `${(c.width / k) * ms}px`;
      miniBox.style.height = `${(c.height / k) * ms}px`;
    }
  };
  const fit = () => {
    const r = canvas.getBoundingClientRect();
    if (!natural.w || !r.width) return;
    k = Math.min((r.width - 32) / natural.w, (r.height - 32) / natural.h, 1.6);
    x = (r.width - natural.w * k) / 2;
    y = (r.height - natural.h * k) / 2;
    moved = false;
    apply();
  };
  const zoomAt = (f: number, cx?: number, cy?: number) => {
    const r = canvas.getBoundingClientRect();
    const px = cx ?? r.width / 2;
    const py = cy ?? r.height / 2;
    const nk = Math.min(6, Math.max(0.1, k * f));
    x = px - ((px - x) * nk) / k;
    y = py - ((py - y) * nk) / k;
    k = nk;
    moved = true;
    apply();
  };
  canvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      const r = canvas.getBoundingClientRect();
      zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0022)), e.clientX - r.left, e.clientY - r.top);
    },
    { passive: false },
  );
  let drag: { px: number; py: number; x: number; y: number } | null = null;
  canvas.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    drag = { px: e.clientX, py: e.clientY, x, y };
    canvas.setPointerCapture(e.pointerId);
    canvas.classList.add("grab");
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!drag) return;
    x = drag.x + e.clientX - drag.px;
    y = drag.y + e.clientY - drag.py;
    moved = true;
    apply();
  });
  const end = () => {
    drag = null;
    canvas.classList.remove("grab");
  };
  canvas.addEventListener("pointerup", end);
  canvas.addEventListener("pointercancel", end);
  canvas.addEventListener("dblclick", () => fit());
  root.addEventListener("keydown", (e) => {
    if (e.target instanceof HTMLInputElement) return;
    if (e.key === "f" || e.key === "F") toggleFull();
    else if (e.key === "0") fit();
    else if (e.key === "+" || e.key === "=") zoomAt(1.25);
    else if (e.key === "-") zoomAt(1 / 1.25);
    else if (e.key === "Escape" && root.classList.contains("gv-max")) toggleFull();
    else return;
    e.preventDefault();
  });
  // (full screen: the browser's when it may, the page's own otherwise — a frame that forbids it)
  const toggleFull = () => {
    if (document.fullscreenElement === root) void document.exitFullscreen();
    else if (root.classList.contains("gv-max")) {
      root.classList.remove("gv-max");
      requestAnimationFrame(fit);
    } else if (root.requestFullscreen) root.requestFullscreen().catch(() => root.classList.add("gv-max"));
    else root.classList.add("gv-max");
    root.focus();
  };
  document.addEventListener("fullscreenchange", () => {
    fullBtn.classList.toggle("on", document.fullscreenElement === root);
    if (root.isConnected) requestAnimationFrame(fit);
  });
  new ResizeObserver(() => {
    if (natural.w && !moved) fit();
  }).observe(canvas);

  const find = (q: string) => {
    const nodes = [...world.querySelectorAll<SVGGElement>("g.node")];
    nodes.forEach((n) => n.classList.remove("gv-hit", "gv-dim"));
    const s = q.trim().toLowerCase();
    if (!s) return;
    const hits = nodes.filter((n) => (n.textContent ?? "").toLowerCase().includes(s));
    for (const n of nodes) n.classList.add(hits.includes(n) ? "gv-hit" : "gv-dim");
    const first = hits[0];
    if (first) {
      const r = canvas.getBoundingClientRect();
      const b = first.getBoundingClientRect();
      x += r.left + r.width / 2 - (b.left + b.width / 2);
      y += r.top + r.height / 2 - (b.top + b.height / 2);
      apply();
    }
  };
  const save = () => {
    const svg = world.querySelector("svg");
    if (!svg) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([svg.outerHTML], { type: "image/svg+xml" }));
    a.download = `${g.key}.svg`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  const draw = async (refit: boolean) => {
    src.textContent = code;
    const ck = `${themeKey()}::${code}`;
    let svg = svgCache.get(ck);
    if (!svg) {
      world.replaceChildren(el("div", "gv-wait", "Dessin du graphe…"));
      const m = await mermaid();
      if (!m) {
        world.replaceChildren(el("div", "gv-wait", "Mermaid n'a pas pu se charger (hors ligne ?) — le code est sous </>."));
        return;
      }
      try {
        svg = (await m.render(`gv${++seq}`, code)).svg;
        svgCache.set(ck, svg);
      } catch (e) {
        world.replaceChildren(el("div", "gv-wait", `Le graphe ne se dessine pas : ${String(e).slice(0, 200)}`));
        return;
      }
    }
    world.innerHTML = svg;
    const s = world.querySelector("svg");
    if (s) {
      const vb = s.viewBox.baseVal;
      natural = { w: vb?.width || s.getBoundingClientRect().width, h: vb?.height || s.getBoundingClientRect().height };
      s.setAttribute("width", String(natural.w));
      s.setAttribute("height", String(natural.h));
      s.style.maxWidth = "none";
      // (a graph larger than about twice the canvas: its mini-map)
      const c = canvas.getBoundingClientRect();
      mini.hidden = !(natural.w > c.width * 1.8 || natural.h > c.height * 1.8);
      if (!mini.hidden) {
        miniImg.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(s.outerHTML)}`;
        mini.style.aspectRatio = `${natural.w} / ${natural.h}`;
      }
    }
    if (refit) requestAnimationFrame(fit);
    if (search.value) find(search.value);
  };
  // (drawn once in the page: its size known)
  requestAnimationFrame(() => void draw(true));
  return root;
}
