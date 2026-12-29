// A helicopter's part of the console (docs/PLAN-CREW-TOUS-APPAREILS.md L2): its machine's cards, its annunciator, its hover and its hoist, and
// its orders — flying itself, its autopilot, its help, its work, its engines and switches, its lessons and rescues —: everything its wheel
// and TARS have, but its sticks and its lever (Sam: « tout sauf le manche »).
import { type HELI_FLIES, HELI_MODES_SAID } from "../../net/crewcmd-heli";
import { heliCards, heliFma } from "../draw/heli";
import { drawHover } from "../draw/hover";
import { L, Lp } from "../lang";
import type { CrewView } from "../profile";
import { type CraftPart, h, knob, type Knob, type PanelHost, Shown } from "./host";

/** what the pilot's game tells once: its switches, its exercises (ui/crew-exec-heli.ts crewHeli) */
interface Told {
  switches: { id: string; l: { fr: string; en: string }; at: number; min: number; max: number; places: string[] }[];
  tasks: {
    id: string;
    kind: "lesson" | "rescue";
    l: { fr: string; en: string };
    about: { fr: string; en: string };
    level: number;
    best: number | null;
  }[];
}

/** the places engraved in French (heli/systems.ts SAY: the panel's own words else) */
const PLACE: Record<string, [string, string]> = {
  OFF: ["ARRÊT", "OFF"],
  ON: ["MARCHE", "ON"],
  FLIGHT: ["VOL", "FLIGHT"],
  IDLE: ["RALENTI", "IDLE"],
  ARM: ["ARMÉ", "ARM"],
  ARMED: ["ARMÉ", "ARMED"],
};
const place = (s: string) => L(...(PLACE[s] ?? [s, s]));

/** the boxes a view opens on: its own first */
const FIRST: Partial<Record<CrewView, string>> = {
  hover: "work",
  schematic: "machine",
  plan: "itself",
  map: "itself",
  nd: "itself",
  pfd: "pilot",
};

let knobs: Knob[] = [];
let shown = new Shown();
let toldKey = "";
/** the list of an element filled again only when what it shows changed */
const lists: { box: HTMLElement; fill: (t: Told) => HTMLElement[] }[] = [];

function build(host: PanelHost, view: CrewView): HTMLElement[] {
  const X = () => host.snap()?.heli ?? null;
  const twin = X()?.kind !== "ec130";
  const hoist = X()?.hoist ?? twin;
  knobs = [];
  shown = new Shown();
  lists.length = 0;
  toldKey = "";
  // ---- it flies itself
  const fly = (to: keyof typeof HELI_FLIES & string, text: string) => host.act(text, "heli.fly", { to }, `heli-${to}`);
  const itself = host.pop(L("Voler tout seul", "Fly itself"), [
    fly("takeoff", L("Décoller", "Take off")),
    fly("land", L("Se poser ici", "Land here")),
    fly("home", L("Revenir au départ", "Back to the start")),
    fly("field", L("Aérodrome proche", "Nearest airfield")),
    fly("plan", L("Suivre le plan", "Fly the plan")),
    fly("ship", L("Sur le navire", "On the ship")),
    h("span", "seg-title pop-wide", L("Tourner autour d’un lieu", "Go round a place")),
    host.act(L("À droite, 400 m", "Right, 400 m"), "heli.tour", { r: 400 }, "heli-tour-right"),
    host.act(L("À gauche, 400 m", "Left, 400 m"), "heli.tour", { r: 400, left: true }, "heli-tour-left"),
    host.act(L("Face au lieu, 60 m", "Facing it, 60 m"), "heli.tour", { r: 60, facing: true }, "heli-tour-face"),
    host.act(L("Arrêter le tour", "Stop the turn"), "heli.tour", { off: true }, "heli-tour-off"),
    h(
      "p",
      "muted small pop-wide",
      L("Un lieu : touchez-le sur la carte ou la navigation.", "A place: touch it on the map or the navigation display."),
    ),
  ]);
  // ---- its autopilot: each axis its own
  const u = () => host.units();
  const ap = () => X()?.ap ?? null;
  const mk = (
    id: string,
    title: string,
    axis: "hdg" | "ias" | "alt" | "crht" | "vs",
    now: () => number,
    step: () => number,
    lo: number,
    hi: number,
    show: (v: number) => string,
    wrap?: number,
  ) => {
    const k = knob(host, {
      ...{ id: `heli-${id}`, title, act: "heli.ap", lo, hi, now, step, show, ...(wrap ? { wrap } : {}) },
      held: () => ap()?.[axis] ?? null,
      args: (v) => ({ [axis]: axis === "hdg" ? ((Math.round(v) % 360) + 360) % 360 : Math.round(v * 10) / 10 }),
      free: () => ({ free: axis }),
    });
    knobs.push(k);
    return k.el;
  };
  const metric = () => u().sys === "metric";
  const row = h("div", "mcp-knobs heli-knobs");
  row.append(
    mk(
      "spd",
      L("VITESSE", "SPEED"),
      "ias",
      () => Math.max(0, X()?.air ?? 0),
      () => 5 / u().spd(1),
      0,
      75,
      (v) => String(Math.round(u().spd(v))),
    ),
    mk(
      "hdg",
      L("CAP", "HDG"),
      "hdg",
      () => (((host.snap()?.flight?.hdg ?? 0) * 180) / Math.PI + 360) % 360,
      () => 5,
      0,
      360,
      (v) => String(Math.round(v) % 360).padStart(3, "0"),
      360,
    ),
    mk(
      "alt",
      "ALT",
      "alt",
      () => host.snap()?.metrics.alt ?? 0,
      () => (metric() ? 10 : 50 / u().alt(1)),
      -500,
      6000,
      (v) => String(Math.round(u().alt(v))),
    ),
    mk(
      "crht",
      L("H. SOL", "R. HT"),
      "crht",
      () => X()?.radar ?? 30,
      () => (metric() ? 5 : 10 / u().alt(1)),
      3,
      600,
      (v) => String(Math.round(u().alt(v))),
    ),
  );
  const all = host.act(L("Tenir tout", "Hold all"), "heli.ap", { now: true }, "heli-hold-all");
  host.lit(all, () => !!ap());
  const pilot = host.pop(L("Vario · PA", "Climb · AP"), [
    host.act(L("Monter 4 m/s", "Climb 4 m/s"), "heli.ap", { vs: 4 }, "heli-climb"),
    host.act(L("Descendre 3 m/s", "Come down 3 m/s"), "heli.ap", { vs: -3 }, "heli-sink"),
    host.act(L("Lâcher le PA", "Let the AP go"), "heli.fly", { to: "stop" }, "heli-ap-off"),
  ]);
  // ---- its help
  const mode = (m: "gtc" | "att" | "sas" | "off", text: string): [string, "heli.mode", { mode: string }, () => boolean] => [
    text,
    "heli.mode",
    { mode: m },
    () => X()?.mode === m,
  ];
  const help = host.pop(L("Aide", "Help"), [
    host.group(L("Commandes", "Controls"), [mode("gtc", "GTC"), mode("att", "ATT"), mode("sas", "SAS"), mode("off", L("NU", "BARE"))]),
    h(
      "p",
      "muted small pop-wide",
      `GTC : ${Lp(HELI_MODES_SAID.gtc!)} · ATT : ${Lp(HELI_MODES_SAID.att!)} · SAS : ${Lp(HELI_MODES_SAID.sas!)}`,
    ),
    host.group(L("Protections", "Protections"), [
      [L("Oui", "On"), "heli.guard", { on: true }, () => X()?.guard === true],
      [L("Non", "Off"), "heli.guard", { on: false }, () => X()?.guard === false],
    ]),
  ]);
  // ---- its work
  const from = () => X()?.line?.from ?? null;
  const work = host.pop(L("Au travail", "At work"), [
    ...(hoist
      ? [
          h("span", "seg-title pop-wide", L("Treuil", "Hoist")),
          host.act(L("Descendre", "Down"), "heli.line", { do: "out" }, "heli-hoist-out"),
          host.act(L("Arrêter", "Stop"), "heli.line", { do: "stop" }, "heli-hoist-stop"),
          host.act(L("Remonter", "Up"), "heli.line", { do: "in" }, "heli-hoist-in"),
          host.hold(L("Couper le câble", "Cut the cable"), "heli.line", () => ({ do: "cut" }), "heli-hoist-cut"),
        ]
      : []),
    h("span", "seg-title pop-wide", L("Crochet", "Hook")),
    host.act(L("Caisse 600 kg", "Crate 600 kg"), "heli.line", { do: "crate" }, "heli-hook-crate"),
    host.act(L("Seau 900 kg", "Bucket 900 kg"), "heli.line", { do: "bucket" }, "heli-hook-bucket"),
    host.hold(L("Lâcher la charge", "Let it go"), "heli.line", () => ({ do: "drop" }), "heli-hook-drop"),
    h("span", "seg-title pop-wide", L("Équipement", "Equipment")),
    host.group(L("Projecteur", "Searchlight"), [
      [L("Allumé", "On"), "heli.light", { on: true }, () => X()?.search === true],
      [L("Éteint", "Off"), "heli.light", { on: false }, () => X()?.search === false],
    ]),
    host.group(L("Portes", "Doors"), [
      [L("Ouvertes", "Open"), "heli.doors", { open: true }, () => (X()?.doors ?? 0) > 0.5],
      [L("Fermées", "Shut"), "heli.doors", { open: false }, () => (X()?.doors ?? 1) <= 0.5],
    ]),
    host.group(L("Flotteurs", "Floats"), [
      [L("Armés", "Armed"), "heli.floats", { do: "arm" }, () => X()?.armed === true],
      [L("Non", "Off"), "heli.floats", { do: "disarm" }, () => X()?.armed === false],
    ]),
    host.hold(L("Sortir les flotteurs", "Floats out"), "heli.floats", () => ({ do: "out" }), "heli-floats-out"),
  ]);
  host.lit(work.querySelector("summary")!, () => from() !== null || X()?.search === true);
  // ---- its engines, its fire handles, its switches
  const switches = h("div", "heli-switches pop-wide");
  lists.push({
    box: switches,
    fill: (t) =>
      t.switches.map((s) => {
        const line = h("div", "heli-switch");
        line.append(h("span", "", Lp(s.l)));
        if (s.places.length && s.places.length <= 4)
          line.append(
            host.group(
              Lp(s.l),
              s.places.map((name, i) => [place(name), "heli.switch", { id: s.id, at: s.min + i }, () => now(s.id) === s.min + i]),
            ),
          );
        else {
          const step = s.max > 10 ? 1 : 0.1;
          const minus = host.act("−", "heli.switch", () => ({ id: s.id, at: Math.max(s.min, round((now(s.id) ?? s.min) - step)) }));
          const plus = host.act("+", "heli.switch", () => ({ id: s.id, at: Math.min(s.max, round((now(s.id) ?? s.min) + step)) }));
          const v = h("output", "heli-turned");
          host.lit(v, () => {
            const x = now(s.id) ?? s.at;
            v.textContent = step === 1 ? String(x) : `${Math.round(x * 100)} %`;
            return false;
          });
          line.append(minus, v, plus);
        }
        return line;
      }),
  });
  const now = (id: string) => host.told<Told>("heli")?.switches.find((s) => s.id === id)?.at ?? null;
  const round = (x: number) => Math.round(x * 10) / 10;
  const engine = (n: 1 | 2) =>
    host.group(twin ? `${L("Turbine", "Engine")} ${n}` : L("Turbine", "Engine"), [
      [L("Marche", "Run"), "heli.engine", { n, on: true }, () => X()?.engines[n - 1] === true],
      [L("Arrêt", "Off"), "heli.engine", { n, on: false }, () => X()?.engines[n - 1] === false],
    ]);
  const fire = (n: 1 | 2) => [
    host.group(`${L("Coupe-feu", "Fire handle")}${twin ? ` ${n}` : ""}`, [
      [L("Coupé", "Cut"), "heli.fire", { n, do: "cut" }, () => X()?.sys?.emer[n - 1] === true],
      [L("Ouvert", "Open"), "heli.fire", { n, do: "open" }, () => X()?.sys?.emer[n - 1] === false],
    ]),
    host.act(L("Extincteur", "Fire bottle"), "heli.fire", { n, do: "bottle" }, `heli-bottle-${n}`),
  ];
  const machine = host.pop(L("Machine", "Machine"), [
    engine(1),
    ...(twin ? [engine(2)] : []),
    ...fire(1),
    ...(twin ? fire(2) : []),
    h("span", "seg-title pop-wide", L("Interrupteurs", "Switches")),
    switches,
  ]);
  // ---- its school, its rescues
  const tasks = h("div", "heli-tasks pop-wide");
  lists.push({
    box: tasks,
    fill: (t) =>
      // (a rescue is a hoist's work: none offered without)
      (hoist ? (["rescue", "lesson"] as const) : (["lesson"] as const)).flatMap((kind) => [
        h("span", "seg-title", kind === "rescue" ? L("Secours", "Rescues") : L("Leçons", "Lessons")),
        ...t.tasks
          .filter((x) => x.kind === kind)
          .map((x) => {
            const b = host.act(Lp(x.l), "heli.task", { id: x.id, name: Lp(x.l) }, `heli-task-${x.id}`);
            b.classList.add("heli-task");
            b.append(h("small", "", `${"●".repeat(x.level)}${x.best !== null ? ` · ${x.best}/100` : ""} · ${Lp(x.about)}`));
            host.lit(b, () => X()?.task?.id === x.id);
            return b;
          }),
      ]),
  });
  const school = host.pop(hoist ? L("Secours · école", "Rescues · school") : L("École", "School"), [
    shown.while(() => !!X()?.task, host.act(L("Quitter l’exercice", "Leave the exercise"), "heli.taskStop", {}, "heli-task-stop")),
    host.act(L("Reposer au départ", "Set down at the start"), "heli.relaunch", {}, "heli-relaunch"),
    tasks,
  ]);
  shown.closes(school, () => X()?.task?.id ?? "");
  const boxes: Record<string, HTMLElement> = { itself, pilot, help, work, machine, school };
  const first = FIRST[view] ?? "itself";
  const order = [first, ...["itself", "pilot", "work", "machine", "help", "school"].filter((k) => k !== first)];
  boxes[first]!.classList.add("featured");
  const sw = h("div", "mcp-sw");
  const steady = host.act(L("STABILISER", "STEADY"), "heli.fly", { to: "recover" }, "heli-recover");
  steady.classList.add("mcp-ga");
  // (« hold all » beside it where the selectors stand)
  const flown = view !== "schematic" && view !== "plan";
  sw.append(
    steady,
    ...(flown ? [all] : []),
    ...order.map((k) => boxes[k]!),
    host.act(L("Tout relâcher", "Release all"), "heli.release", {}, "heli-release"),
  );
  // (the selectors where its flight is watched; its machine's and its plan's views keep their room)
  return flown ? [sw, row] : [sw];
}

function sync(host: PanelHost) {
  for (const k of knobs) k.sync();
  shown.sync();
  const t = host.told<Told>("heli", 3000);
  const key = t ? JSON.stringify([t.switches.map((s) => s.id), t.tasks.map((x) => [x.id, x.best])]) : "";
  if (key === toldKey) return;
  toldKey = key;
  for (const l of lists)
    l.box.replaceChildren(...(t ? l.fill(t) : [h("p", "muted small", L("En attente du pilote…", "Waiting for the pilot…"))]));
}

export const part: CraftPart = {
  cards: (p, sc) => (sc.snap?.heli ? heliCards(p, sc, sc.snap.heli) : []),
  fma: (sc) => (sc.snap?.heli ? heliFma(sc, sc.snap.heli) : []),
  views: { hover: drawHover },
  panel(host, view) {
    if (!["pfd", "hover", "nd", "map", "schematic", "plan"].includes(view)) return null;
    const X = host.snap()?.heli;
    return { sig: `heli:${view}:${X?.kind}:${X?.hoist}`, build: () => build(host, view), sync: () => sync(host) };
  },
};
