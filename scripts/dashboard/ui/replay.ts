// The flight replayed in the dashboard (Sam, 1 Dec 2026: « voir les traces 3D de chaque avion et rejouer le vol — un slider pour voir
// chaque moment et la progression du vol ; un visualisateur avec toutes les données pour vérifier les vols plus facilement, pour un
// LLM et pour moi »). A report's flight (/api/report/replay — tests/flight/lib/replay.ts): each craft's track in 3D (east, north, up
// about the pilot's first place), orbited and zoomed with the mouse, the craft at the moment chosen (the slider, played at ×1…×64,
// each event a mark on it — a click on an event goes there), what every craft and the pilot's instruments read then, the events
// about it; the replay as text for an LLM (copied, or replay.txt).
// The widget owns its node (`data-own`: the page's repaint leaves it alone — app.ts morph); mounted once per report.

type V3 = [number, number, number];
type CraftAt = [number, number, number, number, number, number, number, 0 | 1];
interface Frame {
  t: number;
  wall: number | null;
  at: Record<string, CraftAt>;
  info: Record<string, unknown>;
  fleet: {
    k: number;
    type: string;
    name: string | null;
    dist: number;
    mode: string;
    alive: boolean;
    vis?: Record<string, number> | null;
  }[];
  vis?: Record<string, number | boolean> | null;
  /** the fight's effects now (W9): decoys, rounds, explosions */
  fx?: { flares: V3[]; chaff: V3[]; rounds: { p: V3; red: boolean }[]; booms: { p: V3; size: number }[] } | null;
  /** the airport view's: its shot, the one filmed, its queue; each airliner's state (tests/flight/lib/replay.ts ReplayAir) */
  apt?: {
    code: string;
    shot: string;
    cur: string | null;
    eye?: number | null;
    fov?: number | null;
    q: { id: string; eta: number; dep: boolean; rw: string }[];
  } | null;
  air?: Record<
    string,
    {
      ph: string;
      pv: string;
      g: boolean;
      over: number;
      gear: number;
      rw: string | null;
      land: number | null;
      fitGap: number;
      rawAge: number | null;
    }
  >;
}
interface Replay {
  origin: { lat: number; lon: number; h: number } | null;
  crafts: {
    id: string;
    name: string;
    types: string[];
    role?: "fight" | "ground" | "missile" | "traffic" | "fit";
    side?: string;
    cs?: string;
    type?: string;
  }[];
  frames: Frame[];
  events: { t: number; kind: string; text: string }[];
  bounds: { min: V3; max: V3 } | null;
  /** the airliners' reports as received (the airport view's raw layer) */
  raw?: { id: string; t: number; p: V3; g: boolean; baro: boolean; src: string | null; rt: number }[];
}

/** The lights' bits in words (controller/wingmen.ts LIGHT). */
const lightsOf = (b: number) =>
  (
    [
      [1, "nav"],
      [2, "beacon"],
      [4, "strobe"],
      [8, "landing"],
      [16, "taxi"],
    ] as const
  )
    .filter(([k]) => b & k)
    .map(([, n]) => n)
    .join("+") || "off";

/** The airport view's three layers (Sam, 2 Dec 2026: « chaque position brute/interpolée/reconstruite dans le visualiseur 3D »): the pose
 *  drawn (reconstructed), the one filmed brighter; the path interpolated; the reports as received. */
const AIR = { drawn: "#ffb03a", filmed: "#ffe14a", fit: "#5fd0ff", raw: "#f4f6fb", rawGnd: "#9be37a" } as const;

const COLORS = ["#7aa2ff", "#3ddc97", "#ffbd4a", "#a58bff", "#5fd0ff", "#ff8fa3", "#f0e68c", "#e6e9ef"];
const D = Math.PI / 180;

/** The holder the report page puts where the replay goes (its contents the widget's own). */
export function replayHolder(dir: string): HTMLElement {
  const el = document.createElement("div");
  el.className = "section";
  el.setAttribute("data-own", `replay:${dir}`);
  return el;
}

/** Each holder in `root` not yet mounted: its replay fetched and drawn. */
export function mountReplays(root: ParentNode) {
  for (const el of root.querySelectorAll<HTMLElement>("[data-own^='replay:']")) {
    if (el.dataset.mounted) continue;
    el.dataset.mounted = "1";
    const dir = el.getAttribute("data-own")!.slice("replay:".length);
    el.textContent = "Reading the replay…";
    fetch(`/api/report/replay?dir=${encodeURIComponent(dir)}`)
      .then((r) => r.json())
      .then((R: Replay) => {
        el.textContent = "";
        if (!R.frames?.length || !R.bounds) {
          el.append(tag("div", "faint", "No replay: this flight's telemetry has no craft places (recorded before 1 Dec 2026)."));
          return;
        }
        build(el, R, { dir });
      })
      .catch((e) => (el.textContent = `Replay: ${e}`));
  }
  // (a running campaign's flight, live: the samples asked every 2 s from those it has — a new scenario starts afresh)
  for (const el of root.querySelectorAll<HTMLElement>("[data-own^='replay-live:']")) {
    if (el.dataset.mounted) continue;
    el.dataset.mounted = "1";
    const [, where, port] = el.getAttribute("data-own")!.split(":");
    let view: { update(m: Partial<Replay> & { frames: Frame[]; events: Replay["events"] }): void } | null = null;
    let id: string | null = null,
      have = 0,
      ehave = 0;
    el.textContent = "Waiting for the flight's first places…";
    const poll = async () => {
      if (!el.isConnected) return;
      try {
        const r = await fetch(`/api/flight/live-replay?where=${where}&port=${port}&from=${have}&efrom=${ehave}`);
        const R = (await r.json()) as Replay & { id: string | null; title?: string; total: number; etotal: number };
        if (R.id && R.id !== id) {
          // (another scenario: its replay from its start)
          id = R.id;
          view = null;
          have = ehave = 0;
          el.textContent = "";
          setTimeout(poll, 0);
          return;
        }
        if (R.id && R.frames?.length && R.bounds) {
          if (!view) {
            el.textContent = "";
            el.append(tag("div", "faint", `Live — ${R.title ?? R.id}`));
            view = build(el, R, { live: true });
          } else view.update(R);
          have = R.total;
          ehave = R.etotal;
        }
      } catch {
        /* the campaign between two scenarios, or gone */
      }
      setTimeout(poll, 2000);
    };
    void poll();
  }
}

/** The holder for a running campaign's flight replayed live (its machine and control port). */
export function liveReplayHolder(where: "here" | "mini", port: number): HTMLElement {
  const el = document.createElement("div");
  el.className = "section";
  el.setAttribute("data-own", `replay-live:${where}:${port}`);
  return el;
}

function tag<K extends keyof HTMLElementTagNameMap>(name: K, cls = "", text = ""): HTMLElementTagNameMap[K] {
  const e = document.createElement(name);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

/** The frame at time t (the last at or before it), and the fraction to the next. */
function frameAt(F: Frame[], t: number): { i: number; a: number } {
  let lo = 0,
    hi = F.length - 1;
  if (t <= F[0]!.t) return { i: 0, a: 0 };
  if (t >= F[hi]!.t) return { i: hi, a: 0 };
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (F[m]!.t <= t) lo = m;
    else hi = m;
  }
  return { i: lo, a: (t - F[lo]!.t) / Math.max(F[hi]!.t - F[lo]!.t, 1e-6) };
}

/** A craft's state at t, eased between two samples (its heading the short way round). */
function craftAt(F: Frame[], id: string, t: number): CraftAt | null {
  const { i, a } = frameAt(F, t);
  const A = F[i]!.at[id];
  const B = F[Math.min(i + 1, F.length - 1)]!.at[id];
  if (!A) return null;
  if (!B || a === 0) return A;
  const lerp = (x: number, y: number) => x + (y - x) * a;
  let dh = B[3] - A[3];
  if (dh > 180) dh -= 360;
  if (dh < -180) dh += 360;
  return [
    lerp(A[0], B[0]),
    lerp(A[1], B[1]),
    lerp(A[2], B[2]),
    (A[3] + dh * a + 360) % 360,
    lerp(A[4], B[4]),
    lerp(A[5], B[5]),
    lerp(A[6], B[6]),
    A[7],
  ];
}

function build(root: HTMLElement, R: Replay, o: { dir?: string; live?: boolean }) {
  const dir = o.dir ?? "";
  const F = R.frames;
  const T0 = F[0]!.t;
  let T1 = F.at(-1)!.t;
  // (the fight's by their side — W9: theirs red, ours blue, the neutral grey; our missiles cyan, theirs orange —, the fleet's by turn)
  const sideColour = (c: Replay["crafts"][number]) =>
    c.role === "missile"
      ? c.side === "friend"
        ? "#5fd0ff"
        : "#ff9a4a"
      : c.side === "friend"
        ? "#7aa2ff"
        : c.side === "neutral"
          ? "#b8bcc8"
          : "#ff5d6c";
  let turn = 0;
  const colourOf = (c: Replay["crafts"][number]) =>
    c.role === "traffic" ? AIR.drawn : c.role === "fit" ? AIR.fit : c.role ? sideColour(c) : COLORS[turn++ % COLORS.length]!;
  const colour = new Map(R.crafts.map((c) => [c.id, colourOf(c)]));
  // the head: the title, play, the speed, follow, the text for an LLM
  const head = tag("div", "row");
  head.style.gap = "8px";
  head.style.marginBottom = "8px";
  head.append(tag("h2", "", "Replay"));
  const play = tag("button", "btn sm", "▶ Play");
  const speed = tag("select", "input");
  for (const k of [1, 4, 16, 64]) {
    const o = tag("option", "", `×${k}`);
    o.value = String(k);
    speed.append(o);
  }
  speed.value = "4";
  const followL = tag("label", "check");
  const follow = tag("input");
  follow.type = "checkbox";
  follow.checked = true;
  followL.append(follow, " follow the pilot");
  const vexL = tag("label", "check");
  const vex = tag("input");
  vex.type = "checkbox";
  vexL.append(vex, " heights ×5");
  // (the airport view's airliners: the one filmed at the moment, all of them, or one — its three layers drawn, followed)
  const airIds = R.crafts.filter((c) => c.role === "traffic");
  const airSel = tag("select", "input");
  for (const [v, n] of [
    ["filmed", "airliner: the one filmed"],
    ["all", "airliners: all"],
    ...airIds.map((c) => [c.id.slice(4), `${c.cs ?? c.id} · ${c.type ?? "?"}`] as [string, string]),
  ]) {
    const op = tag("option", "", n);
    op.value = v!;
    airSel.append(op);
  }
  const copy = tag("button", "btn sm", "Copy for an LLM");
  const txt = tag("a", "btn sm", "replay.txt");
  txt.href = `/api/report/replay?dir=${encodeURIComponent(dir)}&format=text`;
  txt.target = "_blank";
  const legend = tag("span", "faint");
  const drawLegend = () => {
    legend.replaceChildren();
    for (const c of R.crafts) {
      if (!colour.has(c.id)) colour.set(c.id, colourOf(c));
      // (the fight's missiles: one line for all, below — not one each)
      if (c.role === "missile" || c.role === "traffic" || c.role === "fit") continue;
      const s = tag(
        "span",
        "",
        `${c.role === "ground" ? "■" : "●"} ${c.id === "you" ? "pilot" : c.role ? c.name : c.id} (${c.types.join("→")})  `,
      );
      s.style.color = colour.get(c.id)!;
      legend.append(s);
    }
    if (airIds.length)
      for (const [txt, col] of [
        ["▲ airliner drawn (reconstructed)", AIR.drawn],
        ["▲ filmed", AIR.filmed],
        ["- - interpolated path", AIR.fit],
        ["• report (raw)", AIR.raw],
        ["○ report on the ground", AIR.rawGnd],
      ] as const) {
        const s = tag("span", "", `${txt}  `);
        s.style.color = col;
        legend.append(s);
      }
    if (R.crafts.some((c) => c.role === "missile") || F.some((Fr) => Fr.fx)) {
      for (const [txt, col] of [
        ["— our missiles", "#5fd0ff"],
        ["— theirs", "#ff9a4a"],
        ["• flares", "#ffcf5a"],
        ["• chaff", "#c9ced8"],
        ["✸ hits", "#ff7b3a"],
      ] as const) {
        const s = tag("span", "", `${txt}  `);
        s.style.color = col;
        legend.append(s);
      }
    }
  };
  drawLegend();
  // (live: the moment shown kept at the flight's end as it grows — unticked, the slider is yours)
  const liveL = tag("label", "check");
  const liveOn = tag("input");
  liveOn.type = "checkbox";
  liveOn.checked = !!o.live;
  liveL.append(liveOn, " live (the latest moment)");
  const grow = tag("span", "grow");
  head.append(play, speed, followL, vexL, ...(airIds.length ? [airSel] : []), ...(o.live ? [liveL] : [copy, txt]), grow, legend);
  if (airIds.length) followL.lastChild!.textContent = " follow the airliner";
  // the view
  const canvas = tag("canvas");
  canvas.style.width = "100%";
  canvas.style.height = "480px";
  canvas.style.borderRadius = "10px";
  canvas.style.background = "var(--bg2)";
  canvas.style.cursor = "grab";
  // the slider, its time, the events' marks under it
  const bar = tag("div");
  bar.style.position = "relative";
  bar.style.margin = "8px 0 2px";
  const slider = tag("input");
  slider.type = "range";
  slider.min = String(T0);
  slider.max = String(T1);
  slider.step = "0.1";
  slider.value = String(T0);
  slider.style.width = "100%";
  const marks = tag("div");
  marks.style.position = "relative";
  marks.style.height = "10px";
  const drawMarks = () => {
    marks.replaceChildren();
    for (const e of R.events) {
      if (e.kind !== "cue" && e.kind !== "phase" && e.kind !== "director" && !e.kind.startsWith("air-t") && !/^✗|^✓/.test(e.text)) continue;
      const m = tag("div");
      m.title = `${e.t.toFixed(1)} s · ${e.kind} · ${e.text}`;
      m.style.cssText = `position:absolute;top:0;width:2px;height:10px;cursor:pointer;left:${((e.t - T0) / Math.max(T1 - T0, 1)) * 100}%;background:${e.text.startsWith("✗") ? "var(--bad)" : e.kind === "cue" ? "var(--accent2)" : "var(--warn)"}`;
      m.onclick = () => go(e.t);
      marks.append(m);
    }
  };
  drawMarks();
  const clock = tag("div", "mono faint");
  bar.append(slider, marks, clock);
  // the readings and the events
  const cols = tag("div", "grid g2");
  cols.style.marginTop = "8px";
  const now = tag("div", "card");
  const evBox = tag("div", "card");
  evBox.style.maxHeight = "320px";
  evBox.style.overflow = "auto";
  cols.append(now, evBox);
  const evRow = (e: Replay["events"][number]) => {
    const r = tag("div", "mono", `${e.t.toFixed(1).padStart(7)}  ${e.kind}  ${e.text}`);
    r.style.cssText = "font-size:12px;cursor:pointer;white-space:pre-wrap;padding:1px 4px;border-radius:4px";
    r.onclick = () => go(e.t);
    evBox.append(r);
    return r;
  };
  const evRows = R.events.map(evRow);
  root.append(head, canvas, bar, cols);

  // the camera: orbit about a target (the pilot followed, else the tracks' centre), its yaw, pitch, distance
  const B = { min: [...R.bounds!.min] as V3, max: [...R.bounds!.max] as V3 };
  let centre: V3 = [(B.min[0] + B.max[0]) / 2, (B.min[1] + B.max[1]) / 2, (B.min[2] + B.max[2]) / 2];
  let span = Math.max(B.max[0] - B.min[0], B.max[1] - B.min[1], 400);
  // (?d=<m>: the view's distance asked with the moment — a fight's few kilometres in a flight of hundreds)
  const askedD = Number(new URL(location.href).searchParams.get("d"));
  const cam = {
    yaw: -35,
    pitch: 28,
    dist: Number.isFinite(askedD) && askedD > 50 ? askedD : Math.max(600, span * 0.18),
    pan: [0, 0, 0] as V3,
  };
  // (a moment asked in the page's address — ?t=<s>: a link to a moment of the flight, a capture of it)
  const asked = Number(new URL(location.href).searchParams.get("t"));
  let t = Number.isFinite(asked) && asked > T0 ? Math.min(asked, T1) : T0;
  slider.value = String(t);
  let playing = false;
  let floor = B.min[2] - 60;

  /** the airliner looked at: the one filmed at the moment, one chosen, or none (all of them) */
  const focusAir = (): string | null =>
    !airIds.length || airSel.value === "all" ? null : airSel.value === "filmed" ? (F[frameAt(F, t).i]?.apt?.cur ?? null) : airSel.value;
  const draw = () => {
    const dpr = window.devicePixelRatio || 1;
    const W = canvas.clientWidth,
      H = canvas.clientHeight;
    if (canvas.width !== Math.round(W * dpr)) canvas.width = Math.round(W * dpr);
    if (canvas.height !== Math.round(H * dpr)) canvas.height = Math.round(H * dpr);
    const g = canvas.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const k = vex.checked ? 5 : 1;
    const Z = (q: V3): V3 => [q[0], q[1], floor + (q[2] - floor) * k];
    const fa = focusAir();
    const all = airIds.length > 0 && airSel.value === "all";
    const filmed = F[frameAt(F, t).i]?.apt?.cur ?? null;
    // (the airport view: the airliner looked at followed, else the pilot)
    const you = (fa ? craftAt(F, `air:${fa}`, t) : null) ?? craftAt(F, "you", t);
    const tg: V3 = follow.checked && you ? Z([you[0], you[1], you[2]]) : Z(centre);
    const target: V3 = [tg[0] + cam.pan[0], tg[1] + cam.pan[1], tg[2] + cam.pan[2]];
    const cp = Math.cos(cam.pitch * D),
      sp = Math.sin(cam.pitch * D),
      cy = Math.cos(cam.yaw * D),
      sy = Math.sin(cam.yaw * D);
    const back: V3 = [cp * sy, -cp * cy, sp];
    const eye: V3 = [target[0] + back[0] * cam.dist, target[1] + back[1] * cam.dist, target[2] + back[2] * cam.dist];
    const fwd: V3 = [-back[0], -back[1], -back[2]];
    const right: V3 = [cy, sy, 0];
    const up: V3 = [right[1] * fwd[2] - right[2] * fwd[1], right[2] * fwd[0] - right[0] * fwd[2], right[0] * fwd[1] - right[1] * fwd[0]];
    const f = H / (2 * Math.tan(25 * D));
    const P = (q: V3): [number, number] | null => {
      const v = [q[0] - eye[0], q[1] - eye[1], q[2] - eye[2]];
      const z = v[0]! * fwd[0] + v[1]! * fwd[1] + v[2]! * fwd[2];
      if (z < 1) return null;
      return [
        W / 2 + (f * (v[0]! * right[0] + v[1]! * right[1] + v[2]! * right[2])) / z,
        H / 2 - (f * (v[0]! * up[0] + v[1]! * up[1] + v[2]! * up[2])) / z,
      ];
    };
    // the floor's grid (its step a round figure for the view's distance), its north
    const step = 10 ** Math.floor(Math.log10(cam.dist / 2)) * (cam.dist / 10 ** Math.floor(Math.log10(cam.dist)) > 5 ? 5 : 1);
    const gx = Math.round(target[0] / step) * step,
      gy = Math.round(target[1] / step) * step;
    g.strokeStyle = "rgba(138,147,166,0.16)";
    g.lineWidth = 1;
    for (let i = -12; i <= 12; i++) {
      for (const [a, b] of [
        [
          [gx + i * step, gy - 12 * step, floor],
          [gx + i * step, gy + 12 * step, floor],
        ],
        [
          [gx - 12 * step, gy + i * step, floor],
          [gx + 12 * step, gy + i * step, floor],
        ],
      ] as [V3, V3][]) {
        const p = P(a),
          q = P(b);
        if (!p || !q) continue;
        g.beginPath();
        g.moveTo(p[0], p[1]);
        g.lineTo(q[0], q[1]);
        g.stroke();
      }
    }
    const nPt = P([gx, gy + 11 * step, floor]);
    if (nPt) {
      g.fillStyle = "rgba(138,147,166,0.7)";
      g.font = "12px sans-serif";
      g.fillText("N", nPt[0] - 4, nPt[1]);
    }
    g.fillStyle = "rgba(138,147,166,0.7)";
    g.fillText(`grid ${step >= 1000 ? `${step / 1000} km` : `${step} m`}${k > 1 ? " · heights ×5" : ""}`, 10, H - 10);
    // each craft's track: flown (bright) up to now, to come (faint)
    for (const c of R.crafts) {
      // (an airliner: its layers drawn in full when looked at — or all asked —, else its drawn track faint; its interpolated twin only then)
      const air = c.role === "traffic" || c.role === "fit";
      const aid = air ? c.id.slice(c.id.indexOf(":") + 1) : "";
      const lit = air && (all || aid === fa);
      if (c.role === "fit" && !lit) continue;
      const col = c.role === "traffic" && aid === filmed ? AIR.filmed : colour.get(c.id)!;
      const msl = c.role === "missile";
      for (const past of msl || c.role === "fit" ? [true] : [false, true]) {
        g.strokeStyle = col;
        g.globalAlpha = air && !lit ? (past ? 0.3 : 0.08) : past ? 0.95 : 0.22;
        g.lineWidth = msl || c.role === "fit" ? 1.2 : past ? 2 : 1;
        g.setLineDash(c.role === "fit" ? [6, 4] : []);
        g.beginPath();
        let pen = false;
        for (const Fr of F) {
          if (past ? Fr.t > t : Fr.t < t) continue;
          const a = Fr.at[c.id];
          const p = a ? P(Z([a[0], a[1], a[2]])) : null;
          if (!p) {
            pen = false;
            continue;
          }
          if (pen) g.lineTo(p[0], p[1]);
          else g.moveTo(p[0], p[1]);
          pen = true;
        }
        g.stroke();
      }
      g.setLineDash([]);
      g.globalAlpha = 1;
      // the craft now: its shadow's line to the floor, its arrow (nose, wings — its bank), its name
      const a = craftAt(F, c.id, t);
      if (!a) continue;
      // (the interpolated place now: a ring — the drawn one's arrow beside it shows the gap)
      if (c.role === "fit") {
        const q = P(Z([a[0], a[1], a[2]]));
        if (q) {
          g.strokeStyle = AIR.fit;
          g.lineWidth = 1.5;
          g.beginPath();
          g.arc(q[0], q[1], 5, 0, Math.PI * 2);
          g.stroke();
        }
        continue;
      }
      const pos = Z([a[0], a[1], a[2]]);
      const p = P(pos),
        pf = P([pos[0], pos[1], floor]);
      if (!p) continue;
      // (a missile now: its head, a dot; a ground unit: a square, its name)
      if (msl || c.role === "ground") {
        g.fillStyle = a[7] ? col : "#ff5d6c";
        if (msl) {
          g.beginPath();
          g.arc(p[0], p[1], 3, 0, Math.PI * 2);
          g.fill();
        } else {
          g.fillRect(p[0] - 4, p[1] - 4, 8, 8);
          g.font = "11px sans-serif";
          g.fillText(`${c.name}${a[7] ? "" : " (destroyed)"}`, p[0] + 7, p[1] - 6);
        }
        continue;
      }
      if (pf) {
        g.strokeStyle = col;
        g.globalAlpha = 0.35;
        g.setLineDash([3, 4]);
        g.beginPath();
        g.moveTo(p[0], p[1]);
        g.lineTo(pf[0], pf[1]);
        g.stroke();
        g.setLineDash([]);
        g.globalAlpha = 1;
      }
      const h = a[3] * D,
        pi = a[4] * D,
        b = a[5] * D;
      // (an airliner not looked at: a small arrow — dozens of them about an airport)
      const L = Math.max(air && !lit && aid !== filmed ? 6 : 12, cam.dist * (air && !lit && aid !== filmed ? 0.012 : 0.035));
      const nose: V3 = [Math.sin(h) * Math.cos(pi), Math.cos(h) * Math.cos(pi), Math.sin(pi)];
      const r0: V3 = [Math.cos(h), -Math.sin(h), 0];
      const u0: V3 = [r0[1] * nose[2] - r0[2] * nose[1], r0[2] * nose[0] - r0[0] * nose[2], r0[0] * nose[1] - r0[1] * nose[0]];
      const wing: V3 = [
        r0[0] * Math.cos(b) - u0[0] * Math.sin(b),
        r0[1] * Math.cos(b) - u0[1] * Math.sin(b),
        r0[2] * Math.cos(b) - u0[2] * Math.sin(b),
      ];
      const at = (s: number, w: number): V3 => [
        pos[0] + nose[0] * s * L + wing[0] * w * L,
        pos[1] + nose[1] * s * L + wing[1] * w * L,
        pos[2] + nose[2] * s * L + wing[2] * w * L,
      ];
      const pts = [at(1, 0), at(-0.4, 0.6), at(-0.2, 0), at(-0.4, -0.6)].map(P);
      if (pts.every(Boolean)) {
        g.fillStyle = a[7] ? col : "#ff5d6c";
        g.beginPath();
        g.moveTo(pts[0]![0], pts[0]![1]);
        for (const q of pts.slice(1)) g.lineTo(q![0], q![1]);
        g.closePath();
        g.fill();
      }
      g.fillStyle = col;
      g.font = "12px sans-serif";
      const name = c.id === "you" ? `pilot · ${String(F[frameAt(F, t).i]!.info.vessel ?? "")}` : c.name;
      // (the airliners' names: the one looked at and the one filmed — dozens otherwise)
      if (!air || lit || aid === filmed) g.fillText(`${name}${a[7] ? "" : " (down)"}`, p[0] + 8, p[1] - 8);
    }
    // the airliners' reports as received up to now (the one looked at, or all): a dot each — on the ground a ring —, the latest larger
    if (R.raw?.length && (fa || all)) {
      const mine = R.raw.filter((q) => q.t <= t && (all || q.id === fa));
      const latest = new Map<string, number>();
      mine.forEach((q, i) => latest.set(q.id, i));
      mine.forEach((q, i) => {
        const p = P(Z(q.p));
        if (!p) return;
        const big = latest.get(q.id) === i;
        g.fillStyle = g.strokeStyle = q.g ? AIR.rawGnd : AIR.raw;
        g.lineWidth = 1.5;
        g.beginPath();
        g.arc(p[0], p[1], big ? 4.5 : 2.5, 0, Math.PI * 2);
        if (q.g) g.stroke();
        else g.fill();
      });
    }
    drawFx(g, P, Z);
  };

  /** The fight's effects at t (W9): its flares and chaff burning, the rounds in the air, its explosions — the sample's at or before t. */
  const drawFx = (g: CanvasRenderingContext2D, P: (q: V3) => [number, number] | null, Z: (q: V3) => V3) => {
    const X = F[frameAt(F, t).i]?.fx;
    if (!X) return;
    const dot = (q: V3, r: number, col: string) => {
      const p = P(Z(q));
      if (!p) return;
      g.fillStyle = col;
      g.beginPath();
      g.arc(p[0], p[1], r, 0, Math.PI * 2);
      g.fill();
    };
    for (const q of X.flares) dot(q, 2.6, "#ffcf5a");
    for (const q of X.chaff) dot(q, 2, "#c9ced8");
    for (const r of X.rounds) dot(r.p, 1.4, r.red ? "#ff7b6b" : "#9fd4ff");
    for (const b of X.booms) {
      const p = P(Z(b.p));
      if (!p) continue;
      g.strokeStyle = "#ff7b3a";
      g.lineWidth = 2;
      g.beginPath();
      g.arc(p[0], p[1], 6 + 4 * b.size, 0, Math.PI * 2);
      g.stroke();
    }
  };

  /** The readings at t: the pilot's instruments, each craft's place, heading, speed; the fleet's places held. */
  const readings = () => {
    const { i } = frameAt(F, t);
    const Fr = F[i]!;
    const I = Fr.info as Record<string, unknown> & { ap?: Record<string, unknown> | null };
    const lines: [string, string][] = [
      ["time", `${t.toFixed(1)} s (sample ${i + 1}/${F.length}${Fr.wall !== null ? `, wall ${(Fr.wall / 1000).toFixed(1)} s` : ""})`],
      [
        "pilot's craft",
        `${I.vessel ?? "?"} · ${I.altM ?? "?"} m over the sea · ${I.airspeed ?? "?"} m/s air · Mach ${I.mach ?? "?"} · ${I.g ?? "?"} g · α ${I.alpha ?? "?"}°`,
      ],
      [
        "autopilot",
        I.ap
          ? `AP ${I.ap.ap ? "on" : "off"} · A/THR ${I.ap.athr ? "on" : "off"} · ${I.ap.lat ?? ""}/${I.ap.vert ?? ""} · FCU ${I.ap.alt ?? "?"} ft ${I.ap.hdg ?? "?"}°`
          : `${I.auto ?? "none"} · throttle ${I.throttle ?? "?"}`,
      ],
      [
        "config",
        Fr.vis
          ? `gear ${Fr.vis.gear} · flaps ${Fr.vis.flaps} · brake ${Fr.vis.brake}${Fr.vis.spoilers ? " · spoilers" : ""} · throttle ${Fr.vis.throttle}${Fr.vis.ab ? " · AB" : ""}${Fr.vis.navLights ? " · nav lights" : ""}${I.landed ? " · landed" : ""}`
          : `gear ${I.gear ? "down" : "up"} · flaps ${I.flaps ?? "?"}${I.landed ? " · landed" : ""}`,
      ],
      ["frame", `${I.fps ?? "?"} fps · GPU ${I.gpuMs ?? "?"} ms`],
    ];
    // (the airport view: its shot, the one filmed; the airliner looked at — its three layers' state —, the others drawn, not listed)
    const AP = Fr.apt;
    const fa = focusAir();
    if (AP) {
      const filmedC = R.crafts.find((c) => c.id === `air:${AP.cur}`);
      lines.push([
        "airport",
        `${AP.code} · shot ${AP.shot}${AP.eye != null ? ` (eye ${AP.eye} m, field ${AP.fov}°)` : ""} · filming ${filmedC?.cs ?? AP.cur ?? "—"} · queue ${AP.q.length}`,
      ]);
    }
    if (fa) {
      const s = Fr.air?.[fa];
      const c = R.crafts.find((x) => x.id === `air:${fa}`);
      const reps = (R.raw ?? []).filter((q) => q.id === fa && q.t <= t);
      lines.push([
        c?.cs ?? fa,
        s
          ? `${c?.type ?? "?"} · ${s.ph} · ${s.pv}${s.g ? " · on the ground" : ""} · wheels ${s.over} m · gear ${s.gear}${s.rw ? ` · ${s.rw}` : ""}${s.land !== null ? ` · landing made up, its touchdown ${s.land >= 0 ? `in ${s.land} s` : `${-s.land} s ago`}` : ""} · interpolated→drawn ${s.fitGap} m · latest report ${s.rawAge ?? "—"} s ahead of the moment drawn · ${reps.length} reports so far`
          : "not in this sample",
      ]);
    }
    for (const c of R.crafts) {
      // (the missiles drawn, not listed: a fight fires dozens)
      if (c.role === "missile" || c.role === "fit") continue;
      if (c.role === "traffic" && c.id !== `air:${fa}`) continue;
      const a = craftAt(F, c.id, t);
      if (!a) continue;
      const m = Fr.fleet.find((w) => `wing:${w.k}` === c.id);
      lines.push([
        c.id === "you" ? "pilot" : c.id,
        `${a[0].toFixed(0)} E ${a[1].toFixed(0)} N ${a[2].toFixed(0)} U m · hdg ${a[3].toFixed(0)}° pitch ${a[4].toFixed(1)}° bank ${a[5].toFixed(1)}° · ${a[6].toFixed(0)} m/s${m ? ` · ${m.type} ${m.mode} ${m.dist} m from its place` : ""}${m?.vis ? ` · gear ${m.vis.gear} flaps ${m.vis.flaps} thr ${m.vis.throttle} lights ${lightsOf(m.vis.lights ?? 0)}` : ""}${a[7] ? "" : " · DOWN"}`,
      ]);
    }
    now.replaceChildren(tag("h3", "", "At this moment"));
    for (const [k, v] of lines) {
      const r = tag("div", "row");
      r.style.gap = "8px";
      r.style.fontSize = "12px";
      const kk = tag("span", "faint", k);
      kk.style.minWidth = "92px";
      r.append(kk, tag("span", "mono", v));
      now.append(r);
    }
    // (the events: those past dimmed, those within 2 s lit)
    R.events.forEach((e, k) => {
      const r = evRows[k]!;
      r.style.opacity = e.t > t ? "0.45" : "1";
      r.style.background = Math.abs(e.t - t) < 2 ? "var(--accbg)" : "";
    });
    clock.textContent = `${(t - T0).toFixed(1)} / ${(T1 - T0).toFixed(1)} s`;
  };

  const render = () => {
    draw();
    readings();
  };
  const go = (to: number) => {
    t = Math.min(Math.max(to, T0), T1);
    slider.value = String(t);
    render();
  };
  slider.oninput = () => go(Number(slider.value));
  follow.onchange = () => ((cam.pan = [0, 0, 0]), render());
  vex.onchange = render;
  let last = 0;
  const tick = (ms: number) => {
    if (!playing || !root.isConnected) return;
    const dt = last ? (ms - last) / 1000 : 0;
    last = ms;
    go(t + dt * Number(speed.value));
    if (t >= T1) {
      playing = false;
      play.textContent = "▶ Play";
      return;
    }
    requestAnimationFrame(tick);
  };
  play.onclick = () => {
    playing = !playing;
    play.textContent = playing ? "❚❚ Pause" : "▶ Play";
    if (playing) {
      if (t >= T1) t = T0;
      last = 0;
      requestAnimationFrame(tick);
    }
  };
  copy.onclick = async () => {
    const text = await (await fetch(`/api/report/replay?dir=${encodeURIComponent(dir)}&format=text`)).text();
    await navigator.clipboard.writeText(text).catch(() => {});
    copy.textContent = `Copied (${Math.round(text.length / 1000)} kB)`;
    setTimeout(() => (copy.textContent = "Copy for an LLM"), 2500);
  };
  // the mouse: drag to turn about, shift-drag (or the right button) to move, the wheel to come nearer
  let drag: { x: number; y: number; pan: boolean } | null = null;
  canvas.onmousedown = (e) => {
    drag = { x: e.clientX, y: e.clientY, pan: e.shiftKey || e.button === 2 };
    canvas.style.cursor = "grabbing";
  };
  canvas.oncontextmenu = (e) => e.preventDefault();
  window.addEventListener("mouseup", () => {
    drag = null;
    canvas.style.cursor = "grab";
  });
  window.addEventListener("mousemove", (e) => {
    if (!drag || !root.isConnected) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    drag.x = e.clientX;
    drag.y = e.clientY;
    if (drag.pan) {
      const s = cam.dist / 600;
      const cy = Math.cos(cam.yaw * D),
        sy = Math.sin(cam.yaw * D);
      cam.pan = [cam.pan[0] - (dx * cy - dy * sy) * s, cam.pan[1] - (dx * sy + dy * cy) * s, cam.pan[2]];
    } else {
      cam.yaw += dx * 0.4;
      cam.pitch = Math.min(89, Math.max(-10, cam.pitch + dy * 0.3));
    }
    draw();
  });
  canvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      cam.dist = Math.min(Math.max(cam.dist * Math.exp(e.deltaY * 0.0015), 40), span * 4 + 2000);
      draw();
    },
    { passive: false },
  );
  canvas.ondblclick = () => {
    cam.pan = [0, 0, 0];
    cam.yaw = -35;
    cam.pitch = 28;
    cam.dist = Math.max(600, span * 0.18);
    render();
  };
  new ResizeObserver(() => draw()).observe(canvas);
  render();
  return {
    /** More of the flight (live): its samples and events appended, its craft and bounds grown, the slider's end moved. */
    update(m: Partial<Replay> & { frames: Frame[]; events: Replay["events"] }) {
      if (!m.frames.length && !m.events.length) return;
      F.push(...m.frames);
      for (const e of m.events) {
        R.events.push(e);
        evRows.push(evRow(e));
      }
      if (m.crafts) {
        R.crafts = m.crafts;
        drawLegend();
      }
      if (m.bounds) {
        for (let k = 0; k < 3; k++) (B.min[k] = Math.min(B.min[k]!, m.bounds.min[k]!)), (B.max[k] = Math.max(B.max[k]!, m.bounds.max[k]!));
        centre = [(B.min[0] + B.max[0]) / 2, (B.min[1] + B.max[1]) / 2, (B.min[2] + B.max[2]) / 2];
        span = Math.max(B.max[0] - B.min[0], B.max[1] - B.min[1], 400);
        floor = B.min[2] - 60;
      }
      T1 = F.at(-1)!.t;
      slider.max = String(T1);
      drawMarks();
      if (liveOn.checked && !playing) go(T1);
      else render();
      if (liveOn.checked) evBox.scrollTop = evBox.scrollHeight;
    },
  };
}
