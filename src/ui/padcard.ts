// The launch pad's card (docs/PLAN-NAVETTE-HELICOPTERES.md N5), while the Space Shuttle stands on one: the count's clock, what comes next
// and in how long, the count's keys — start, hold, resume, recycle —, the towers and arms, the floodlights. The same orders as the wheel's,
// __bh.game.pad's and TARS's (controller/launchpad.ts padDo); read ten times a second at most, the page touched only where it changed.
import type { CameraController } from "../controls";
import { lapseOf, type PadDo, type PadNow } from "../controller/launchpad";
import { t, tf } from "../i18n";
import { countClock } from "../launch/sequence";
import { type Units, unitsFor } from "./unitsys";

/** « 1:16 », « 9 s » */
export const lapse = (s: number) =>
  s >= 60 ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}` : `${Math.max(0, Math.ceil(s))} s`;

export interface PadKey {
  id: string;
  label: string;
  do: PadDo;
  from?: number;
  /** pressed: the part is against the vehicle, the lights on */
  on?: boolean;
}
/** What an abort under way is doing. */
function abortStage(A: NonNullable<PadNow["ascent"]>): string {
  const n = 3 - A.enginesOut.length;
  if (A.stage === "coast") return tf("Engines cut — the tank goes in {0}", lapse(A.left));
  if (A.abort?.mode === "contingency") return t("On its last engine: up, half rolled, then the glide");
  if (A.stage === "boosters") return tf("Return to Kennedy once the boosters are gone — {0} left", lapse(A.left));
  if (A.abort?.leg === "turn") return t("Turning about, the engines running");
  if (n === 1 && A.abort?.leg === "back") return tf("One engine back towards Kennedy — cut-off in {0}", lapse(A.left));
  if (n === 1 && A.abort?.mode !== "rtls") return tf("One engine at {0} % — cut-off in {1}", A.power.toFixed(0), lapse(A.left));
  if (A.abort?.leg === "back") return tf("{0} engines back towards Kennedy — cut-off in {1}", n, lapse(A.left));
  if (A.abort?.mode === "rtls") return tf("Outbound on {0} engines, until the tank is light enough to turn back", n);
  return tf("{0} engines at {1} % — cut-off in {2}", n, A.power.toFixed(0), lapse(A.left));
}

/** What the card shows for the pad's state: its lines and its keys. Pure. */
export function padCardView(
  n: PadNow,
  u: Units = unitsFor(null),
): { name: string; clock: string; line: string; count: PadKey[]; parts: PadKey[] } {
  const A = n.ascent;
  // (the launch's own director: on, which camera)
  const film: PadKey = { id: "cameras", label: t("Launch cameras"), do: "cameras", on: !!n.camera };
  if (A) {
    const B = A.abort;
    const lost = A.enginesOut.length;
    // (the aborts the engines still allow; one under way pressed)
    const way = (mode: "rtls" | "tal" | "aoa" | "ato", label: string): PadKey[] =>
      A.stage === "engines" && (B?.mode === mode || (A.able?.[mode] && (B?.mode !== "rtls" || B.leg === "out")))
        ? [{ id: `abort-${mode}`, label, do: `abort-${mode}`, on: B?.mode === mode }]
        : [];
    const aborts: PadKey[] = [
      ...(lost < 2 && A.stage !== "coast"
        ? [{ id: "engine-out", label: lost ? t("Lose a second engine") : t("Lose an engine"), do: "engine-out" } as PadKey]
        : []),
      ...way("rtls", t("Abort: back to Kennedy")),
      ...way("tal", t("Abort: across the Atlantic")),
      ...way("aoa", t("Abort: once around")),
      ...way("ato", t("Abort: a low orbit")),
    ];
    const stage = B
      ? abortStage(A)
      : A.stage === "boosters"
        ? tf("On the boosters — {0} left", lapse(A.left))
        : A.stage === "engines"
          ? tf("Main engines at {0} % — cut-off in {1}", A.power.toFixed(0), lapse(A.left))
          : tf("Engines cut — the tank goes in {0}", lapse(A.left));
    // (the high point so far: told once it is over the craft)
    const high = A.apoapsis > A.height + 1000 && Number.isFinite(A.apoapsis) ? ` · ${tf("high point {0}", u.fDist(A.apoapsis, 0))}` : "";
    return {
      name: B?.site
        ? `${B.mode === "rtls" ? t("Return to the launch site") : B.mode === "aoa" ? t("Once around the Earth") : t("Across the Atlantic")} — ${B.site.split(",")[0]}`
        : B?.mode === "contingency"
          ? t("Contingency abort")
          : A.to && !B
            ? tf("Climbing to the ISS's orbit — {0}, tilted {1}°", u.fDist(A.altKm * 1000, 0), A.incDeg.toFixed(1))
            : tf("Climbing to {0}, tilted {1}°", u.fDist(A.altKm * 1000, 0), A.incDeg.toFixed(1)),
      clock: countClock(A.t),
      line: `${stage}\n${u.fDist(A.height)} · ${u.fSpd(A.speed)} · ${A.g.toFixed(1)} g${high}`,
      count: [
        A.auto
          ? { id: "fly-hand", label: t("Fly it by hand"), do: "fly-hand" }
          : { id: "fly-auto", label: t("Back to the guidance"), do: "fly-auto" },
        film,
      ],
      parts: aborts,
    };
  }
  const count: PadKey[] = [];
  if (n.t === null) {
    count.push({ id: "start", label: t("Start the count: T−9 min"), do: "start", from: 540 });
    count.push({ id: "start-late", label: t("From T−2:35"), do: "start", from: 155 });
    count.push({ id: "station", label: t("To the ISS"), do: "station" });
  } else {
    if (n.running) count.push({ id: "hold", label: t("Hold"), do: "hold" });
    else if (n.held !== "cutoff" && n.held !== "window") count.push({ id: "resume", label: t("Resume"), do: "resume" });
    count.push({ id: "recycle", label: t("Recycle"), do: "recycle" });
  }
  count.push(film);
  const p = n.pose;
  const parts: PadKey[] =
    p && !n.running
      ? [
          { id: "rss", label: t("Rotating tower"), do: p.rss > 0.5 ? "rss-close" : "rss-open", on: p.rss <= 0.5 },
          { id: "oaa", label: t("Access arm"), do: p.oaa > 0.5 ? "arm-extend" : "arm-retract", on: p.oaa <= 0.5 },
          { id: "gox", label: t("Vent hood"), do: p.hood > 0.5 ? "hood-extend" : "hood-retract", on: p.hood <= 0.5 },
        ]
      : [];
  parts.push({ id: "lights", label: t("Floodlights"), do: n.lit ? "lights-off" : "lights-on", on: n.lit });
  const line =
    n.held === "cutoff"
      ? t("Engines shut down on the pad: recycle the count")
      : n.held === "window" && n.window
        ? `${tf("Launch window to the ISS in {0}", lapseOf(n.window.in))}\n${t("The pad turns with the Earth into the station's orbit")}`
        : n.held
          ? t("Count held")
          : n.next
            ? tf("{0} — in {1}", n.next.say, lapse(n.next.in))
            : n.moving
              ? t("Towers and arms moving")
              : t("Ready for the count");
  return { name: n.name ?? "", clock: n.clock ?? "T−09:00", line, count, parts };
}

export class PadCard {
  readonly root = document.createElement("section");
  private name = document.createElement("div");
  private clock = document.createElement("div");
  private line = document.createElement("div");
  private keys = document.createElement("div");
  private parts = document.createElement("div");
  private last = "";
  private at = 0;
  constructor(
    private c: CameraController,
    private notify: (text: string) => void,
  ) {
    this.root.className = "pad-card";
    this.root.dataset.testid = "pad-card";
    this.root.setAttribute("aria-label", t("Launch pad"));
    this.root.hidden = true;
    this.name.className = "pad-name";
    this.clock.className = "pad-clock";
    this.line.className = "pad-line";
    this.line.setAttribute("aria-live", "polite");
    this.keys.className = "pad-keys";
    this.parts.className = "pad-keys pad-parts";
    this.root.append(this.name, this.clock, this.line, this.keys, this.parts);
    document.body.append(this.root);
    // (as tall as its keys and its line make it: the key hints stand over it — menus.css .pad-on .kh)
    new ResizeObserver(() => {
      if (!this.root.hidden) document.body.style.setProperty("--pad-card-h", `${this.root.offsetHeight}px`);
    }).observe(this.root);
  }
  private made = new Map<string, HTMLButtonElement>();
  /** A key's button, the same as long as the key is there: made anew when another changed, it went from under a finger already down. */
  private button(k: PadKey) {
    let b = this.made.get(k.id);
    if (!b) {
      b = document.createElement("button");
      b.type = "button";
      b.dataset.testid = `pad-${k.id}`;
      this.made.set(k.id, b);
    }
    if (b.textContent !== k.label) b.textContent = k.label;
    if (k.on !== undefined) b.setAttribute("aria-pressed", String(k.on));
    else b.removeAttribute("aria-pressed");
    b.onclick = () => {
      this.notify(this.c.padDo(k.do, { from: k.from }));
      this.update(performance.now(), true);
    };
    return b;
  }
  /** The row's buttons put in place, those already there left untouched (moved, a button loses the press under way). */
  private row(el: HTMLElement, keys: PadKey[]) {
    const want = keys.map((k) => this.button(k));
    for (const c of [...el.children]) if (!want.includes(c as HTMLButtonElement)) c.remove();
    want.forEach((b, i) => {
      if (el.children[i] !== b) el.insertBefore(b, el.children[i] ?? null);
    });
  }
  update(now: number, force = false) {
    if (!force && now - this.at < 100) return;
    this.at = now;
    const on = (!!this.c.pads.on || !!this.c.ascent) && this.c.piloting && !this.c.character.active;
    if (this.root.hidden === on) {
      this.root.hidden = !on;
      // (the key hints stand over the card: menus.css .kh)
      document.body.classList.toggle("pad-on", on);
    }
    if (!on) return;
    const n = this.c.padNow();
    const v = padCardView(n, unitsFor(this.c.s));
    if (this.name.textContent !== v.name) this.name.textContent = v.name;
    if (this.clock.textContent !== v.clock) this.clock.textContent = v.clock;
    if (this.line.textContent !== v.line) this.line.textContent = v.line;
    this.root.classList.toggle("running", n.running || !!n.ascent);
    this.parts.hidden = !v.parts.length;
    const key = JSON.stringify([v.count, v.parts]);
    if (key === this.last) return;
    this.last = key;
    this.row(this.keys, v.count);
    this.row(this.parts, v.parts);
  }
}
