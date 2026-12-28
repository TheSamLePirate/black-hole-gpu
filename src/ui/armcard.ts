// The Shuttle's arm's card (docs/PLAN-NAVETTE-HELICOPTERES.md N11), while it is out of its cradles or Hubble is about: how far its hand is from the
// pin, what it does, what comes next — a key each —, the arm taken in hand and along which axes, its cameras. The same orders as the panel A8's,
// the wheel's, __bh.game.arm's and TARS's (controller/arm.ts armOrder); read ten times a second at most, the page touched only where it changed.
import { type ArmOrder, armWhy } from "../controller/arm";
import type { CameraController } from "../controls";
import { t, tf } from "../i18n";
import type { ArmMode, ArmTask } from "../shuttle/armdrive";
import { type Units, unitsFor } from "./unitsys";

export type ArmNow = NonNullable<ReturnType<CameraController["armInfo"]>>;
export interface ArmKey {
  id: string;
  label: string;
  order?: ArmOrder;
  mode?: ArmMode;
  view?: "armEnd" | "armElbow" | "cabin";
  on?: boolean;
  main?: boolean;
}

const DOING: Record<ArmTask, () => string> = {
  deploy: () => t("Rolling out, then up off its cradles"),
  stow: () => t("Going back to its cradles"),
  grapple: () => t("Going to Hubble's pin"),
  release: () => t("Letting go, then backing away"),
  raise: () => t("Raising Hubble over the bay"),
  berth: () => t("Laying Hubble on its berth"),
  opr: () => t("Going to the crew's end point"),
};
const KEYS: Record<Exclude<ArmOrder, "hands" | "halt" | "snare" | "brakes" | "power">, () => string> = {
  deploy: () => t("Deploy the arm"),
  stow: () => t("Stow the arm"),
  approach: () => t("Approach Hubble"),
  leave: () => t("Back away from Hubble"),
  grapple: () => t("Grapple Hubble"),
  release: () => t("Release Hubble"),
  raise: () => t("Raise Hubble"),
  berth: () => t("Berth Hubble"),
  point: () => t("To the typed point"),
};

/** What the card shows for the arm's state: its lines and its keys. Pure. */
export function armCardView(
  n: ArmNow,
  mount: string,
  u: Units = unitsFor(null),
): { name: string; big: string; line: string; tasks: ArmKey[]; hand: ArmKey[]; views: ArmKey[] } {
  const holding = n.load === "arm";
  const p = n.pin;
  const near = p && Math.hypot(p.along, p.across) < 30;
  const big = holding
    ? t("Hubble held")
    : n.load === "berth"
      ? t("Hubble berthed")
      : n.load === "free" && n.hubble
        ? u.fLen(near ? Math.hypot(p.along, p.across) : n.hubble.range, near && Math.hypot(p.along, p.across) < 10 ? 2 : 0)
        : n.stowed
          ? t("Stowed")
          : t("Arm out");
  const doing = n.approach
    ? n.leaving
      ? t("The ship backs away from Hubble on its thrusters")
      : n.kept
        ? t("The ship keeps Hubble in the arm's reach")
        : t("The ship goes under Hubble on its thrusters")
    : n.task
      ? DOING[n.task]()
      : null;
  const line = n.stop
    ? tf("Stopped: {0}", armWhy(n.stop))
    : n.task || !near || holding || !n.hands
      ? (doing ?? (n.hands ? t("In your hands") : n.next ? t("Ready") : t("Nothing to do")))
      : // (in hand, near the pin: what the snare needs)
        tf("Ahead {0} cm · aside {1} cm · askew {2}°", Math.round(p!.along * 100), Math.round(p!.across * 100), p!.askew.toFixed(0));
  const task = (o: Exclude<ArmTask, "opr"> | "approach" | "leave" | "point", main = false): ArmKey => ({
    id: o,
    label: KEYS[o](),
    order: o,
    main,
    on: (o === "approach" && n.approach && !n.leaving) || (o === "leave" && n.leaving) ? true : undefined,
  });
  const can: (Exclude<ArmTask, "opr"> | "approach" | "leave")[] = n.task
    ? []
    : holding
      ? ["raise", "berth", "release"]
      : n.stowed || n.out < 1 || n.cradle < 1
        ? ["deploy"]
        : n.load === "none"
          ? ["stow"]
          : n.load === "free"
            ? ["approach", "grapple", "stow", "leave"]
            : ["grapple", "stow"];
  const tasks = can.map((o) => task(o, o === n.next));
  // (an end point typed on SPEC 94: there)
  if (n.opr && !n.task && n.out === 1 && n.cradle === 1) tasks.push(task("point"));
  if (n.task) tasks.push({ id: "halt", label: t("Stop"), order: "halt" });
  const out = n.out === 1 && n.cradle === 1;
  const hand: ArmKey[] = out
    ? [
        { id: "hands", label: t("Take it in hand"), order: "hands", on: n.hands },
        ...(n.hands
          ? ([
              { id: "ship", label: t("Ship's axes"), mode: "ship", on: n.mode === "ship" },
              { id: "end", label: t("Hand's axes"), mode: "end", on: n.mode === "end" },
              { id: "snare", label: n.snare > 0 ? t("Open the snare") : t("Close the snare"), order: "snare" },
            ] as ArmKey[])
          : []),
      ]
    : [];
  const views: ArmKey[] = (
    [
      ["armEnd", t("Hand camera")],
      ["armElbow", t("Elbow camera")],
      ["cabin", t("Aft station")],
    ] as const
  ).map(([view, label]) => ({ id: view, label, view, on: mount === view }));
  return { name: t("Robot arm"), big, line, tasks, hand, views };
}

export class ArmCard {
  readonly root = document.createElement("section");
  private name = document.createElement("div");
  private big = document.createElement("div");
  private line = document.createElement("div");
  private rows = [document.createElement("div"), document.createElement("div"), document.createElement("div")];
  private last = "";
  private at = 0;
  constructor(
    private c: CameraController,
    private notify: (text: string) => void,
    private view: (mount: "armEnd" | "armElbow" | "cabin") => void,
  ) {
    this.root.className = "pad-card arm-card";
    this.root.dataset.testid = "arm-card";
    this.root.setAttribute("aria-label", t("Robot arm"));
    this.root.hidden = true;
    this.name.className = "pad-name";
    this.big.className = "pad-clock";
    this.line.className = "pad-line";
    this.line.setAttribute("aria-live", "polite");
    this.rows.forEach((r, i) => (r.className = i ? "pad-keys pad-parts" : "pad-keys"));
    this.root.append(this.name, this.big, this.line, ...this.rows);
    document.body.append(this.root);
    new ResizeObserver(() => {
      if (!this.root.hidden) document.body.style.setProperty("--pad-card-h", `${this.root.offsetHeight}px`);
    }).observe(this.root);
  }
  private button(k: ArmKey) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = k.label;
    b.dataset.testid = `arm-${k.id}`;
    if (k.main) b.className = "main";
    if (k.on !== undefined) b.setAttribute("aria-pressed", String(k.on));
    b.onclick = () => {
      if (k.view) this.view(k.view);
      else this.notify(k.mode ? this.c.armSetMode(k.mode) : this.c.armOrder(k.order!));
      this.update(performance.now(), true);
    };
    return b;
  }
  update(now: number, force = false) {
    if (!force && now - this.at < 100) return;
    this.at = now;
    const n = this.c.piloting && !this.c.character.active && !this.c.pads.on && !this.c.ascent && !this.c.docked ? this.c.armInfo() : null;
    // (out of its cradles, or something aboard)
    const on = !!n && (n.load !== "none" || !n.stowed || !!n.task);
    if (this.root.hidden === on) {
      this.root.hidden = !on;
      document.body.classList.toggle("pad-on", on);
    }
    if (!n || !on) return;
    const v = armCardView(n, this.c.s.shipMount, unitsFor(this.c.s));
    if (this.name.textContent !== v.name) this.name.textContent = v.name;
    if (this.big.textContent !== v.big) this.big.textContent = v.big;
    if (this.line.textContent !== v.line) this.line.textContent = v.line;
    this.root.classList.toggle("running", !!n.task || n.approach);
    const key = JSON.stringify([v.tasks, v.hand, v.views]);
    if (key === this.last) return;
    this.last = key;
    [v.tasks, v.hand, v.views].forEach((list, i) => {
      this.rows[i]!.hidden = !list.length;
      this.rows[i]!.replaceChildren(...list.map((k) => this.button(k)));
    });
  }
}
