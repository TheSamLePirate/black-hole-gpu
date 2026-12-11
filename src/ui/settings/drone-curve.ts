// The drone's rates and throttle curves, drawn live in Paramètres' explanation (PLAN-DRONE-SIM-AAA §4.6, DS6: « la courbe tracée
// en direct »; DSIM-6: « les rates affichés sont ceux qui volent »). Each curve is read from the controller's configuration the
// settings fly (drone/tuning.ts fcConfigOf — its kind's limits applied, as Betaflight's validation) through the controller's own
// functions (drone/fc/rates.ts setpointRate, throttleTable, lookupThrottle): never a curve of its own. Its numbers said in words —
// the rate at the centre's slope and at full stick, per axis — for a reader who does not see the drawing.

import { lookupThrottle, maxRate, setpointRate, throttleTable } from "../../drone/fc/rates";
import { type DroneTuning, fcConfigOf } from "../../drone/tuning";
import { tr, type Text } from "../../i18n";

const T = {
  title: { fr: "Ce que les manches demandent", en: "What the sticks ask for" },
  stick: { fr: "manche", en: "stick" },
  roll: { fr: "Roulis", en: "Roll" },
  pitch: { fr: "Tangage", en: "Pitch" },
  yaw: { fr: "Lacet", en: "Yaw" },
  atFull: { fr: "{0} °/s à fond", en: "{0} °/s at full stick" },
  centre: { fr: "{0} °/s au centre (pente)", en: "{0} °/s at the centre (slope)" },
  thrTitle: { fr: "La courbe des gaz", en: "The throttle curve" },
  thrLine: {
    fr: "Gaz à mi-manche : {0} % ; le stationnaire se règle autour du milieu ({1} %).",
    en: "Throttle at half stick: {0} %; the hover is set round the mid ({1} %).",
  },
} satisfies Record<string, Text>;

const fill = (s: string, ...v: string[]) => v.reduce((a, x, i) => a.replace(`{${i}}`, x), s);
const NS = "http://www.w3.org/2000/svg";
const W = 280;
const H = 150;
const PAD = 26;

function svgEl<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>): SVGElementTagNameMap[K] {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
}

/** One axis's curve as numbers: the full-stick rate, the centre's slope (°/s per unit of stick, over the first 5 %), 41 points. */
export function rateCurve(t: DroneTuning, axis: 0 | 1 | 2): { max: number; centre: number; points: [number, number][] } {
  const p = fcConfigOf(t).rates;
  const points: [number, number][] = [];
  for (let i = 0; i <= 40; i++) points.push([i / 40, setpointRate(p, axis, i / 40)]);
  return { max: maxRate(p, axis), centre: setpointRate(p, axis, 0.05) / 0.05, points };
}

/** The throttle curve as numbers: 41 points of the stick [0, 1] to the motors' throttle [0, 1]. */
export function throttleCurve(t: DroneTuning): [number, number][] {
  const r = fcConfigOf(t).rates;
  const table = throttleTable(r.thrMid, r.thrExpo, r.thrHover);
  const out: [number, number][] = [];
  for (let i = 0; i <= 40; i++) out.push([i / 40, lookupThrottle(table, i / 40)]);
  return out;
}

const pathOf = (pts: [number, number][], ymax: number) =>
  pts
    .map(([x, y], i) => `${i ? "L" : "M"}${(PAD + x * (W - PAD - 6)).toFixed(1)} ${(H - PAD + 6 - (y / ymax) * (H - PAD - 4)).toFixed(1)}`)
    .join("");

/** The rates' curves, the three axes on one axis of °/s, and their numbers in words. */
export function droneRatesFigure(t: DroneTuning): HTMLElement {
  const axes = ([0, 1, 2] as const).map((a) => rateCurve(t, a));
  const ymax = Math.max(200, Math.ceil(Math.max(...axes.map((a) => a.max)) / 200) * 200);
  const box = document.createElement("figure");
  box.className = "dcurve";
  box.dataset.testid = "drone-rates-curve";
  box.dataset.max = axes.map((a) => a.max.toFixed(1)).join(",");
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": tr(T.title) });
  for (const k of [0, 0.5, 1]) {
    const y = H - PAD + 6 - k * (H - PAD - 4);
    svg.append(svgEl("line", { x1: PAD, x2: W - 6, y1: y, y2: y, class: "dcurve-grid" }));
    const lab = svgEl("text", { x: PAD - 4, y: y + 3, class: "dcurve-tick", "text-anchor": "end" });
    lab.textContent = String(Math.round(k * ymax));
    svg.append(lab);
  }
  const xl = svgEl("text", { x: W - 6, y: H - 4, class: "dcurve-tick", "text-anchor": "end" });
  xl.textContent = tr(T.stick);
  svg.append(xl);
  const names = [tr(T.roll), tr(T.pitch), tr(T.yaw)];
  axes.forEach((a, i) => svg.append(svgEl("path", { d: pathOf(a.points, ymax), class: `dcurve-line dcurve-${i}` })));
  const cap = document.createElement("figcaption");
  cap.append(
    ...axes.map((a, i) => {
      const p = document.createElement("p");
      p.className = `dcurve-key dcurve-k${i}`;
      p.textContent = `${names[i]} — ${fill(tr(T.atFull), String(Math.round(a.max)))} · ${fill(tr(T.centre), String(Math.round(a.centre)))}`;
      return p;
    }),
  );
  const h = document.createElement("p");
  h.className = "pz-k";
  h.textContent = tr(T.title);
  box.append(h, svg, cap);
  return box;
}

/** The throttle curve and its mid in words. */
export function droneThrottleFigure(t: DroneTuning): HTMLElement {
  const pts = throttleCurve(t);
  const box = document.createElement("figure");
  box.className = "dcurve";
  box.dataset.testid = "drone-throttle-curve";
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": tr(T.thrTitle) });
  for (const k of [0, 0.5, 1]) {
    const y = H - PAD + 6 - k * (H - PAD - 4);
    svg.append(svgEl("line", { x1: PAD, x2: W - 6, y1: y, y2: y, class: "dcurve-grid" }));
    const lab = svgEl("text", { x: PAD - 4, y: y + 3, class: "dcurve-tick", "text-anchor": "end" });
    lab.textContent = `${Math.round(k * 100)}`;
    svg.append(lab);
  }
  svg.append(svgEl("path", { d: pathOf(pts, 1), class: "dcurve-line dcurve-0" }));
  const h = document.createElement("p");
  h.className = "pz-k";
  h.textContent = tr(T.thrTitle);
  const cap = document.createElement("figcaption");
  const line = document.createElement("p");
  line.className = "dcurve-key";
  line.textContent = fill(tr(T.thrLine), String(Math.round(pts[20]![1] * 100)), String(t.droneThrMid));
  cap.append(line);
  box.append(h, svg, cap);
  return box;
}
