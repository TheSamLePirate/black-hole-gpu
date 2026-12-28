// The Space Shuttle's part of the console (docs/PLAN-CREW-TOUS-APPAREILS.md L3): its launch, its entry, its arm, its systems as its engineer
// has them, each with its orders — the whole flight by itself, the pad and the count, the climb's aborts, its propulsion, its bay, its arm
// and its television, its switches —: everything its panels, its wheel and TARS have, but its sticks (Sam: « tout sauf le manche »).
import { STS_ABORTS, STS_CAMS, STS_PAD, STS_PLANS, camName } from "../../net/crewcmd-shuttle";
import type { Args } from "../../ai/tool-schema";
import type { Act } from "../../net/crewcmd";
import { flow, type PageCard, drawPage } from "../draw/gauges";
import { C, type Pen, type Rect } from "../draw/kit";
import type { Scene } from "../draw/scene";
import { failureName } from "../draw/spacestat";
import { armCards, armWord, entryCards, launchCards, systemCards } from "../draw/shuttle";
import { alertsShown } from "../alerts";
import { L, Lp } from "../lang";
import type { CrewView } from "../profile";
import { type CraftPart, h, type PanelHost, Shown } from "./host";

const pages: Partial<Record<CrewView, (p: Pen, sc: Scene) => PageCard[]>> = {
  launch: (p, sc) => (sc.snap?.sts ? launchCards(p, sc, sc.snap.sts) : []),
  entry: (p, sc) => (sc.snap?.sts ? entryCards(p, sc, sc.snap.sts) : []),
  arm: (p, sc) => (sc.snap?.sts ? armCards(p, sc, sc.snap.sts) : []),
  eecom: (p, sc) => (sc.snap?.sts ? systemCards(p, sc, sc.snap.sts, (r) => failures(p, r, sc)) : []),
};
/** what is lit: the failures under way, the caution and warning lights */
function failures(p: Pen, r: Rect, sc: Scene) {
  const F = sc.snap?.sysx?.failures ?? [];
  const A = alertsShown(sc.snap);
  let y = r.y + 12;
  if (!F.length && !A.length) return void p.text(L("AUCUNE", "NONE"), r.x, y, { col: C.green, size: 14, weight: 800 });
  for (const f of F) {
    p.text(failureName(f.kind).toUpperCase(), r.x, y, { col: f.fixing ? C.amber : C.red, size: 12, weight: 800 });
    p.text(f.fixing ? L("réparation", "repair") : L("check-list : Systèmes", "checklist: Systems"), r.x + r.w, y, {
      col: C.dim,
      size: 10,
      align: "right",
    });
    y += 20;
  }
  for (const a of A.slice(0, 6)) {
    p.text(a.text, r.x, y, { col: a.red ? C.red : C.amber, size: 11, weight: 700 });
    y += 17;
  }
}

type Told = { sw: Record<string, number> };
const turned = (host: PanelHost, id: string) => host.told<Told>("shuttle", 3000)?.sw[id];

/** the whole flight by itself: the plans possible from here lit, the one under way */
function itself(host: PanelHost): HTMLElement {
  const X = () => host.snap()?.sts ?? null;
  const box = host.pop(L("Tout automatique", "By itself"), [
    ...(["orbit", "iss", "hubble", "letgo", "home"] as const).map((k) => {
      const words = {
        orbit: L("Aller en orbite", "Up to orbit"),
        iss: L("Aller à l’ISS", "To the ISS"),
        hubble: L("Prendre Hubble", "Take Hubble"),
        letgo: L("Relâcher Hubble", "Let Hubble go"),
        home: L("Rentrer", "Home"),
      }[k];
      const b = host.act(words, "sts.self", { plan: k }, `sts-self-${k}`);
      b.title = Lp(STS_PLANS[k]!);
      host.lit(b, () => X()?.self?.plan === k);
      return b;
    }),
    host.act(L("Arrêter", "Stop"), "sts.self", { plan: "stop" }, "sts-self-stop"),
    h(
      "p",
      "muted small pop-wide",
      L(
        "Du sol à l’amarrage, ou de l’orbite à la piste : elle fait tout, et le dit.",
        "From the ground to the docking, or from orbit to the runway: it does it all, and says it.",
      ),
    ),
  ]);
  host.lit(box.querySelector("summary")!, () => !!X()?.self);
  return box;
}

let shown = new Shown();

function build(host: PanelHost, view: CrewView): HTMLElement[] {
  const X = () => host.snap()?.sts ?? null;
  shown = new Shown();
  // (its pad's towers, its count, its climb: while it stands there, while it climbs)
  const onPad = () => !!X()?.pad;
  const rising = () => onPad() || !!X()?.asc;
  const title = (text: string) => h("span", "seg-title pop-wide", text);
  const two = (t: string, on: [string, Act, Args, () => boolean], off: [string, Act, Args, () => boolean]) => host.group(t, [on, off]);
  // ---- its pad and its count
  const pad = host.pop(L("Pas de tir", "Launch pad"), [
    // (held: the flight under way ends there)
    host.hold(L("Poser sur 39A", "Set on 39A"), "sts.pad", () => ({ do: "place", pad: "lc39a" }), "sts-pad-39a"),
    host.hold(L("Poser sur 39B", "Set on 39B"), "sts.pad", () => ({ do: "place", pad: "lc39b" }), "sts-pad-39b"),
    shown.while(onPad, title(L("Tours et bras", "Towers and arms"))),
    shown.while(onPad, host.act(L("Tout écarter", "All clear"), "sts.pad", { do: "all-clear" }, "sts-pad-clear")),
    shown.while(onPad, host.act(L("Tout refermer", "All closed"), "sts.pad", { do: "all-close" }, "sts-pad-close")),
    ...(
      [
        ["rss-open", L("Tour ↤", "Tower ↤")],
        ["rss-close", L("Tour ↦", "Tower ↦")],
        ["arm-retract", L("Passerelle ↤", "Crew arm ↤")],
        ["arm-extend", L("Passerelle ↦", "Crew arm ↦")],
        ["hood-retract", L("Coiffe ↥", "Hood ↥")],
        ["hood-extend", L("Coiffe ↧", "Hood ↧")],
      ] as const
    ).map(([k, text]) => {
      const b = host.act(text, "sts.pad", { do: k }, `sts-pad-${k}`);
      b.title = Lp(STS_PAD[k]!);
      return shown.while(onPad, b);
    }),
    shown.while(
      onPad,
      host.group(L("Projecteurs", "Floodlights"), [
        ["Auto", "sts.pad", { do: "lights-auto" }, () => X()?.pad?.lights === "auto"],
        [L("Oui", "On"), "sts.pad", { do: "lights-on" }, () => X()?.pad?.lights === "on"],
        [L("Non", "Off"), "sts.pad", { do: "lights-off" }, () => X()?.pad?.lights === "off"],
      ]),
    ),
  ]);
  const count = host.pop(L("Compte", "Count"), [
    host.act("T−9:00", "sts.pad", { do: "start", from: 540 }, "sts-count-540"),
    host.act("T−2:00", "sts.pad", { do: "start", from: 120 }, "sts-count-120"),
    host.act("T−0:31", "sts.pad", { do: "start", from: 31 }, "sts-count-31"),
    host.act(L("Pour l’ISS, à sa fenêtre", "For the ISS, at its window"), "sts.pad", { do: "station" }, "sts-count-iss"),
    host.act(L("Suspendre", "Hold"), "sts.pad", { do: "hold" }, "sts-count-hold"),
    host.act(L("Reprendre", "Resume"), "sts.pad", { do: "resume" }, "sts-count-resume"),
    host.act(L("Remettre au début", "Recycle"), "sts.pad", { do: "recycle" }, "sts-count-recycle"),
  ]);
  host.lit(count.querySelector("summary")!, () => X()?.pad?.running === true);
  shown.while(onPad, count);
  // ---- its climb
  // (built for each box that has it: one element stands in one place)
  const lever = () => [
    title(L("Levier SPD BK / THROT", "SPD BK / THROT lever")),
    ...[0, 0.25, 0.5, 0.75, 1].map((v) => host.act(`${v * 100} %`, "sts.lever", { at: v }, `sts-lever-${v * 100}`)),
    host.act(L("Aux calculateurs", "Computers’"), "sts.lever", {}, "sts-lever-auto"),
  ];
  const climb = host.pop(L("Montée", "Climb"), [
    host.act(L("Guidage automatique", "Guidance"), "sts.climb", { do: "auto" }, "sts-climb-auto"),
    host.hold(L("Larguer les boosters", "Boosters off"), "sts.climb", () => ({ do: "srb" }), "sts-climb-srb"),
    host.hold(L("Larguer le réservoir", "Tank off"), "sts.climb", () => ({ do: "tank" }), "sts-climb-tank"),
    host.hold(L("Panne d’un moteur (exercice)", "Lose an engine (training)"), "sts.climb", () => ({ do: "engineOut" }), "sts-climb-out"),
    ...lever(),
  ]);
  shown.while(rising, climb);
  const bail = host.hold(L("Évacuer l’équipage", "Crew bails out"), "sts.bail", () => ({ confirm: true }), "sts-bail");
  const aborts = host.pop(L("Abandon", "Abort"), [
    ...(["rtls", "tal", "aoa", "ato"] as const).map((k) => {
      const b = host.hold(k.toUpperCase(), "sts.abort", () => ({ mode: k }), `sts-abort-${k}`);
      b.title = Lp(STS_ABORTS[k]!);
      host.lit(b, () => X()?.asc?.abort === k);
      return b;
    }),
    ...(["rtls", "tal", "aoa", "ato"] as const).map((k) => {
      const say = Lp(STS_ABORTS[k]!);
      return h("p", "muted small pop-wide", say[0]!.toUpperCase() + say.slice(1));
    }),
  ]);
  shown.while(rising, aborts);
  // ---- its propulsion, its orbital autopilot
  const D = (b: string, text: string, on: () => boolean): [string, Act, Args, () => boolean] => [text, "sts.dap", { b }, on];
  const P = () => X()?.prop;
  const prop = host.pop(L("Propulsion", "Propulsion"), [
    host.group(L("Poussées par", "Burns by"), [
      [L("Les deux OMS", "Both OMS"), "sts.engines", { use: "both" }, () => P()?.engines === "both"],
      [L("Gauche", "Left"), "sts.engines", { use: "left" }, () => P()?.engines === "left"],
      [L("Droit", "Right"), "sts.engines", { use: "right" }, () => P()?.engines === "right"],
      ["RCS", "sts.engines", { use: "rcs" }, () => P()?.engines === "rcs"],
    ]),
    ...(["left", "right"] as const).map((side, i) =>
      two(
        side === "left" ? L("OMS gauche", "Left OMS") : L("OMS droit", "Right OMS"),
        [L("Armé", "Armed"), "sts.oms", { side, on: true }, () => P()?.armed[i] === true],
        [L("Coupé", "Off"), "sts.oms", { side, on: false }, () => P()?.armed[i] === false],
      ),
    ),
    host.group(L("RCS avant", "Forward RCS"), [
      [L("Armer la vidange", "Arm the dump"), "sts.fwd", { do: "arm" }, () => P()?.fwd === "arm"],
      [L("Vider", "Dump"), "sts.fwd", { do: "dump" }, () => P()?.fwd === "dump"],
      [L("Non", "Off"), "sts.fwd", { do: "off" }, () => P()?.fwd === "off"],
    ]),
    two(
      L("Lacet en rentrée", "Yaw in the entry"),
      [L("Propulseurs", "Jets"), "sts.entryJets", { on: true }, () => P()?.noYaw === false],
      [L("Dérive seule", "Rudder alone"), "sts.entryJets", { on: false }, () => P()?.noYaw === true],
    ),
  ]);
  const dap = host.pop("DAP", [
    host.group(L("Attitude", "Attitude"), [
      D("auto", "AUTO", () => P()?.mode === "auto"),
      D("inrtl", "INRTL", () => P()?.mode === "inrtl"),
      D("lvlh", "LVLH", () => P()?.mode === "lvlh"),
      D("free", "FREE", () => P()?.mode === "free"),
    ]),
    host.group(L("Jeu", "Set"), [D("a", "A", () => P()?.set === "A"), D("b", "B", () => P()?.set === "B")]),
    host.group(L("Propulseurs", "Jets"), [
      D("pri", "PRI", () => P()?.jets === "pri"),
      D("alt", "ALT", () => P()?.jets === "alt"),
      D("vern", "VERN", () => P()?.jets === "vern"),
    ]),
    host.group("Z", [
      D("normz", "NORM", () => P()?.z === "norm"),
      D("lowz", "LOW", () => P()?.z === "low"),
      D("highz", "HIGH", () => P()?.z === "high"),
    ]),
  ]);
  // ---- its bay, its brakes
  const bay = two(
    L("Portes de soute", "Bay doors"),
    [L("Ouvertes", "Open"), "sts.bay", { open: true }, () => X()?.bay === true],
    [L("Fermées", "Shut"), "sts.bay", { open: false }, () => X()?.bay === false],
  );
  const chute = host.hold(L("Parachute", "Chute"), "sts.chute", () => ({}), "sts-chute");
  const brake = host.pop(L("Aérofreins", "Speed brake"), lever());
  // ---- its arm
  const rms = (k: string, on?: boolean) => {
    const b = host.act(
      armButton(k, on),
      "sts.rms",
      on === undefined ? { do: k } : { do: k, on },
      `sts-rms-${k}${on === false ? "-off" : ""}`,
    );
    // (the ship itself moved: near Hubble, away from it — no sequence of the arm's)
    const under = () => (k === "approach" ? X()?.arm?.near && !X()?.arm?.away : k === "leave" ? X()?.arm?.away : false) === true;
    if (on === undefined && k !== "halt") host.lit(b, () => X()?.arm?.task === k || X()?.arm?.next === k || under());
    return b;
  };
  const A = () => X()?.arm;
  const arm = host.pop(L("Séquences", "Sequences"), [
    ...["deploy", "approach", "grapple", "berth", "raise", "release", "leave", "stow"].map((k) => rms(k)),
    h("p", "muted small pop-wide", L("Allumé : la prochaine étape, ou celle en cours.", "Lit: the next step, or the one under way.")),
  ]);
  const halt = rms("halt");
  halt.classList.add("mcp-ga");
  const byHand = host.pop(L("Réglages du bras", "Arm switches"), [
    ...(
      [
        ["power", L("Alimentation", "Power"), () => A()?.power === true],
        ["brakes", L("Freins", "Brakes"), () => A()?.brakes === true],
        ["snare", L("Collet fermé", "Snare shut"), () => A()?.shut === true],
        ["hands", L("Aux mains du pilote", "In the pilot’s hands"), () => A()?.hands === true],
      ] as const
    ).map(([k, t, on]) =>
      two(t, [L("Oui", "On"), "sts.rms", { do: k, on: true }, on], [L("Non", "Off"), "sts.rms", { do: k, on: false }, () => !on()]),
    ),
    point(host),
  ]);
  const tv = host.pop(L("Télévision", "Television"), [
    ...[1, 2].map((n) =>
      host.group(
        `${L("Moniteur", "Monitor")} ${n}`,
        STS_CAMS.map((k) => [Lp(camName(k)), "sts.tv", { n, cam: k }, () => X()?.tv[n - 1] === k]),
      ),
    ),
    host.group(L("Viseur COAS", "COAS sight"), [
      [L("Haut", "Overhead"), "sts.sight", { at: "aft" }, () => X()?.sight === "aft"],
      [L("Avant", "Ahead"), "sts.sight", { at: "fwd" }, () => X()?.sight === "fwd"],
      [L("Éteint", "Off"), "sts.sight", { at: "off" }, () => X()?.sight === "off"],
    ]),
  ]);
  // ---- its systems
  const sw = (id: string, places: readonly (readonly [string, number])[], name: string) =>
    host.group(
      name,
      places.map(([t, at]) => [t, "sts.switch", { id, at }, () => turned(host, id) === at]),
    );
  const OO = [
    [L("Marche", "On"), 1],
    [L("Arrêt", "Off"), 0],
  ] as const;
  const apu = host.pop("APU", [
    h(
      "p",
      "muted small pop-wide",
      L(
        "Dans l’ordre : chaudière, contrôleur, vanne, marche, pression normale.",
        "In order: boiler, controller, valve, run, normal pressure.",
      ),
    ),
    ...["", "[1]", "[2]"].flatMap((k, i) => [
      h("span", "seg-title pop-wide", `APU ${i + 1}`),
      sw(`apu/apu${k}/boiler-power-status`, OO, L("Chaudière", "Boiler")),
      sw(`apu/apu${k}/apu-controller-power`, OO, L("Contrôleur", "Controller")),
      sw(`apu/apu${k}/fuel-valve-status`, OO, L("Vanne de carburant", "Fuel valve")),
      sw(`apu/apu${k}/apu-operate`, OO, L("Marche", "Run")),
      sw(
        `apu/apu${k}/hyd-pump-pressure-select`,
        [
          [L("Normale", "Normal"), 1],
          [L("Basse", "Low"), 0],
        ],
        L("Pression", "Pressure"),
      ),
    ]),
  ]);
  const power = host.pop(L("Électricité · froid", "Power · cooling"), [
    ...["", "[1]", "[2]"].flatMap((k, i) => [
      sw(
        `electrical/fc${k}/reactant-valve-status`,
        [
          [L("Ouverte", "Open"), 1],
          [L("Fermée", "Shut"), 0],
        ],
        `${L("Réactifs, pile", "Reactants, cell")} ${i + 1}`,
      ),
      sw(
        `electrical/fc${k}/bus-connector-status`,
        [
          [L("Relié", "Tied"), 1],
          [L("Coupé", "Off"), 0],
        ],
        `${L("Pile sur son bus", "Cell on its bus")} ${i + 1}`,
      ),
      sw(
        `electrical/bus${k}/tie-switch`,
        [
          [L("Relié", "Tied"), 1],
          [L("Coupé", "Off"), 0],
        ],
        `${L("Bus commun", "Bus tie")} ${i + 1}`,
      ),
    ]),
    ...[1, 2].map((k) =>
      sw(
        `atcs/freon-pump-${k}-status`,
        [
          ["A", 1],
          ["B", -1],
          [L("Arrêt", "Off"), 0],
        ],
        `${L("Pompe de fréon", "Freon pump")} ${k}`,
      ),
    ),
  ]);
  const safe = host.pop(L("Feu · calculateurs", "Fire · computers"), [
    title(L("Extincteurs des baies", "Avionics bays’ bottles")),
    ...[1, 2, 3].map((k) => host.hold(`${L("Baie", "Bay")} ${k}`, "sts.halon", () => ({ bay: k }), `sts-halon-${k}`)),
    host.hold(L("Engager le secours (GPC 5)", "Engage the backup (GPC 5)"), "sts.backup", () => ({ on: true }), "sts-backup-on"),
    host.act(L("Rendre aux primaires", "Back to the primaries"), "sts.backup", { on: false }, "sts-backup-off"),
    two(
      L("Recaler les centrales", "Align the inertial units"),
      [L("Lancer", "Start"), "sts.align", { on: true }, () => X()?.sys?.aligning === true],
      [L("Arrêter", "Stop"), "sts.align", { on: false }, () => X()?.sys?.aligning === false],
    ),
    two(
      L("Mécanicien de bord", "Flight engineer"),
      [L("Aux systèmes", "On the systems"), "sts.engineer", { on: true }, () => X()?.sys?.engineer === true],
      [L("Absent", "Off"), "sts.engineer", { on: false }, () => X()?.sys?.engineer === false],
    ),
  ]);
  const boxes: Partial<Record<CrewView, HTMLElement[]>> = {
    launch: [pad, count, climb, aborts],
    entry: [brake, chute, bail, prop],
    arm: [arm, byHand, tv, bay],
    eecom: [apu, power, safe, prop, dap, bay],
  };
  const mine = boxes[view]!;
  const row = h("div", "mcp-sw");
  if (view === "arm") row.append(halt);
  row.append(...(view === "arm" ? [] : [itself(host)]), ...mine);
  if (view === "arm") row.append(itself(host));
  (mine.find((x) => x.tagName === "DETAILS") ?? mine[0])!.classList.add("featured");
  row.append(host.act(L("Relâcher", "Release"), "sp.release", {}, "sts-release"));
  return [row];
}
const armButton = (k: string, on?: boolean) =>
  ({
    deploy: L("Sortir le bras", "Arm out"),
    approach: L("Amener la navette", "Bring the ship near"),
    grapple: L("Saisir Hubble", "Grapple Hubble"),
    berth: L("Poser dans la soute", "Berth it"),
    raise: L("Lever Hubble", "Raise it"),
    release: L("Lâcher Hubble", "Release it"),
    leave: L("Éloigner la navette", "Back away"),
    stow: L("Ranger le bras", "Stow the arm"),
    halt: L("ARRÊT DU BRAS", "ARM STOP"),
  })[k] ?? `${armWord(k)}${on === undefined ? "" : on ? " +" : " −"}`;

/** the end brought to a point typed, as on its page SPEC 94 */
function point(host: PanelHost): HTMLElement {
  const box = h("div", "sts-point pop-wide");
  const names = ["X", "Y", "Z", L("Tangage", "Pitch"), L("Lacet", "Yaw"), L("Roulis", "Roll")];
  const keys = ["x", "y", "z", "rp", "ry", "rr"] as const;
  const inputs = names.map((n, i) => {
    const lab = h("label", "", `${n} `);
    const f = document.createElement("input");
    f.type = "number";
    f.inputMode = "decimal";
    f.id = `sts-por-${keys[i]}`;
    lab.append(f, h("small", "muted", i < 3 ? "in" : "°"));
    box.append(lab);
    return f;
  });
  box.append(
    host.act(
      L("Reprendre sa place", "Read its place"),
      "sts.rms",
      () => ({ do: "halt" }),
      "sts-por-read",
      () => host.snap()?.sts?.arm?.por.forEach((v, i) => (inputs[i]!.value = String(Math.round(v)))),
    ),
    host.act(
      L("Y aller", "Go there"),
      "sts.rms",
      () => ({
        do: "point",
        ...Object.fromEntries(inputs.map((f, i) => [keys[i]!, f.valueAsNumber]).filter(([, v]) => Number.isFinite(v))),
      }),
      "sts-por-go",
    ),
  );
  return box;
}

export const part: CraftPart = {
  views: Object.fromEntries(Object.entries(pages).map(([k, f]) => [k, (p: Pen, r: Rect, sc: Scene) => page(p, r, sc, f!)])),
  tall: Object.fromEntries(Object.entries(pages).map(([k, f]) => [k, (w: number, sc: Scene) => flow(w, f!(null as never, sc)).h])),
  pops: (host) => ({ self: itself(host) }),
  panel(host, view) {
    if (!pages[view]) return null;
    return {
      sig: `shuttle:${view}`,
      build: () => build(host, view),
      sync: () => {
        shown.sync();
        if (view === "eecom") host.told("shuttle", 3000);
      },
    };
  },
};
function page(p: Pen, r: Rect, sc: Scene, f: (p: Pen, sc: Scene) => PageCard[]) {
  const cards = f(p, sc);
  if (cards.length) return drawPage(p, r, cards);
  p.text(
    L("La navette de ce pilote n’envoie pas encore ces mesures.", "This pilot’s Shuttle does not send these figures yet."),
    r.x + r.w / 2,
    r.y + r.h / 2,
    {
      ...{ col: C.dim, size: 13, align: "center" },
    },
  );
}
