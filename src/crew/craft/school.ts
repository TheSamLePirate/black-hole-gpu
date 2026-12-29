// The exercises' part of the console (docs/PLAN-CREW-TOUS-APPAREILS.md L5), the same for every craft: the one under way — what is asked now,
// who flies, its objectives, its clock, its result —, and those the craft followed has, their bests, begun or left from here.
import { type SchoolItem, type SCHOOL_WAYS, type SchoolList, schoolLists } from "../../net/crewcmd-school";
import type { InstrumentExo } from "../../net/instruments-school";
import type { Act } from "../../net/crewcmd";
import type { Args } from "../../ai/tool-schema";
import { bar, drawPage, flow, lamp, ok, type PageCard, rowsOf } from "../draw/gauges";
import { fit, lines } from "../draw/guide";
import { C, fmt, type Pen, type Rect } from "../draw/kit";
import type { Scene } from "../draw/scene";
import { L, Lp } from "../lang";
import { type CraftPart, h, type PanelHost, Shown } from "./host";

const LIST_WORDS: Record<SchoolList, () => string> = {
  lesson: () => L("Leçons", "Lessons"),
  challenge: () => L("Défis · combats", "Challenges · fights"),
  mission: () => L("Missions", "Missions"),
  view: () => L("Vues d’exception", "Views of exception"),
  rescue: () => L("Secours", "Rescues"),
  race: () => L("Courses", "Races"),
};
const KIND: Record<InstrumentExo["kind"], () => string> = {
  lesson: () => L("LEÇON", "LESSON"),
  challenge: () => L("DÉFI", "CHALLENGE"),
  fight: () => L("COMBAT", "FIGHT"),
  figure: () => L("VOLTIGE", "AEROBATICS"),
  qual: () => L("QUALIFICATION", "QUALIFICATION"),
  mission: () => "MISSION",
  rescue: () => L("SECOURS", "RESCUE"),
  race: () => L("COURSE", "RACE"),
};
const MEDAL = { gold: () => L("or", "gold"), silver: () => L("argent", "silver"), bronze: () => "bronze" };
const MEDAL_COL = { gold: "#ffd54a", silver: "#cfd8dc", bronze: "#d99a5b" };
/** a figure as it is read in the console's language: 214.3 s, 214,3 s */
const figure = (s: string) => (L("fr", "en") === "fr" ? s.replace(/(\d)\.(\d)/g, "$1,$2") : s);
const clock = (s: number) => {
  const m = Math.floor(s / 60);
  const h0 = Math.floor(m / 60);
  const ss = String(Math.floor(s % 60)).padStart(2, "0");
  return h0 ? `${h0}:${String(m % 60).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
};

/** what was told of each list, for the page drawn when nothing is under way; of which craft */
let of = "";
const had = new Map<SchoolList, SchoolItem[]>();

function nowCard(p: Pen, X: InstrumentExo): PageCard {
  return {
    title: `${KIND[X.kind]()} · ${X.over ? L("TERMINÉ", "ENDED") : L("EN COURS", "UNDER WAY")}`,
    h: 210,
    span: 2,
    draw(r) {
      let y = r.y + 16;
      p.text(fit(p, Lp(X.title), r.w, 17), r.x, y, { col: C.white, size: 17, weight: 800 });
      y += 14;
      if (X.steps) {
        const done = X.over && X.marks !== null ? 1 : (X.kind === "mission" || X.kind === "fight" ? X.step : X.step - 1) / X.steps;
        bar(p, r.x, (y += 16), r.w, 8, done, C.cyan, L("ÉTAPE", "STEP"), `${X.step}/${X.steps}`);
        y += 14;
      }
      if (X.by) {
        lamp(
          p,
          r.x,
          (y += 6),
          Math.min(170, r.w),
          true,
          X.by === "tars" ? L("TARS PILOTE", "TARS FLIES") : L("AU PILOTE", "PILOT FLIES"),
          X.by === "tars" ? C.magenta : C.green,
        );
        y += 24;
      }
      const words = X.over && Lp(X.result) ? Lp(X.result) : Lp(X.say);
      for (const l of lines(p, words, r.w, 14).slice(0, 5))
        p.text(l, r.x, (y += 19), { col: X.over ? C.amber : C.cyan, size: 14, weight: 600 });
    },
  };
}
function timeCard(p: Pen, X: InstrumentExo): PageCard {
  return {
    title: X.marks !== null ? L("NOTE", "MARKS") : L("TEMPS", "TIME"),
    h: 210,
    draw(r) {
      p.text(X.marks !== null ? `${fmt(X.marks)}/100` : ok(X.t) ? clock(X.t) : "—", r.x, r.y + 32, { col: C.white, size: 32, weight: 800 });
      let y = r.y + 44;
      if (ok(X.t) && ok(X.limit) && X.limit > 0) {
        const left = X.limit - X.t;
        bar(p, r.x, (y += 18), r.w, 8, X.t / X.limit, left < 0.15 * X.limit ? C.red : C.cyan, L("RESTE", "LEFT"), clock(Math.max(0, left)));
        y += 14;
      }
      rowsOf(
        p,
        { ...r, y: y + 8, h: r.y + r.h - y - 8 },
        X.rows.map((q) => [Lp(q.l), figure(q.v)] as const),
      );
    },
  };
}
const MARK = { done: ["✓", C.green], now: ["▸", C.cyan], todo: ["○", C.dim], failed: ["✗", C.red] } as const;
function goalsCard(p: Pen, X: InstrumentExo): PageCard {
  return {
    title: X.kind === "mission" ? L("OBJECTIFS", "OBJECTIVES") : L("ÉTAPES", "STEPS"),
    h: 40 + 40 * Math.max(3, X.goals.length) * 0.75,
    span: 3,
    draw(r) {
      let y = r.y + 12;
      for (const g of X.goals) {
        const [m, col] = MARK[g.s];
        p.text(m, r.x, y, { col, size: 14, weight: 800 });
        const words = lines(p, `${Lp(g.l)}${g.more ? ` (${L("bonus", "bonus")})` : ""}`, r.w - 24, 13).slice(0, 2);
        words.forEach((l, i) =>
          p.text(l, r.x + 24, y + i * 16, {
            col: g.s === "now" ? C.white : g.s === "todo" ? C.dim : col,
            size: 13,
            weight: g.s === "now" ? 700 : 500,
          }),
        );
        y += 14 + 16 * words.length;
        if (y > r.y + r.h) return;
      }
    },
  };
}
/** nothing under way: the lists, their bests */
function listCard(p: Pen, k: SchoolList): PageCard {
  const items = had.get(k) ?? [];
  return {
    title: `${LIST_WORDS[k]().toUpperCase()}${items.length ? ` · ${items.length}` : ""}`,
    h: 44 + 20 * Math.min(Math.max(items.length, 2), 14),
    draw(r) {
      if (!items.length) return void p.text(L("En attente du pilote…", "Waiting for the pilot…"), r.x, r.y + 12, { col: C.dim, size: 12 });
      let y = r.y + 10;
      items.forEach((x, i) => {
        if (y > r.y + r.h - 8) return;
        // (more than there is room for: how many)
        if (y + 20 > r.y + r.h - 8 && i < items.length - 1)
          p.text(L(`et ${items.length - i} autres, dessous`, `and ${items.length - i} more, below`), r.x, y, { col: C.dim, size: 11 });
        else {
          const best = x.lock ? L("à ouvrir", "locked") : x.best ? figure(x.best) : "";
          const w = best ? p.width(best, 11) + 10 : 0;
          p.text(fit(p, Lp(x.l), r.w - w, 12), r.x, y, { col: x.lock ? C.dim : C.text, size: 12 });
          if (best)
            p.text(best, r.x + r.w, y, {
              col: x.lock ? C.dim : x.medal ? MEDAL_COL[x.medal] : C.green,
              size: 11,
              align: "right",
              weight: 700,
            });
        }
        y += 20;
      });
    },
  };
}
function cards(p: Pen, sc: Scene): PageCard[] {
  const X = sc.snap?.exo;
  // (an exercise with no clock, no marks and no figure — a drone's lesson —: no empty card)
  const timed = X && (ok(X.t) || X.marks !== null || X.rows.length > 0);
  if (X) return [nowCard(p, X), ...(timed ? [timeCard(p, X)] : []), ...(X.goals.length ? [goalsCard(p, X)] : [])];
  const lists = schoolLists(sc.snap?.craft?.id);
  return lists.length
    ? lists.map((k) => listCard(p, k))
    : [
        {
          title: L("EXERCICES", "EXERCISES"),
          h: 120,
          span: 4,
          draw(r) {
            const s = L(
              "Le jeu n’a pas d’exercice pour cet appareil : ses leçons, ses défis et ses missions se volent avec le F-35, les vaisseaux, les hélicoptères et les drones.",
              "The game has no exercise for this craft: its lessons, challenges and missions are flown with the F-35, the spacecraft, the helicopters and the drones.",
            );
            let y = r.y;
            for (const l of lines(p, s, r.w, 13)) p.text(l, r.x, (y += 18), { col: C.dim, size: 13 });
          },
        },
      ];
}

/** the order an exercise is begun by: a helicopter's, a drone's own; else the school's, confirmed by the hold */
function orderOf(craft: string, k: SchoolList, x: SchoolItem, how?: (typeof SCHOOL_WAYS)[number]): [Act, Args] {
  const name = Lp(x.l).slice(0, 80);
  if (craft === "h145" || craft === "ec130") return ["heli.task", { id: x.id, name }];
  if (craft === "drone") return [k === "race" ? "dr.race" : "dr.lesson", { id: x.id, name }];
  return ["school.start", { list: k, id: x.id, name, confirm: true, ...(how ? { how } : {}) }];
}
let boxes: { k: SchoolList; box: HTMLElement; pop: HTMLElement; sig: string }[] = [];
/** the exercise under way last seen: a new one closes the list it was begun from, it is what is looked at now */
let under = "";
let craftNow = "";
let shown = new Shown();

function row(host: PanelHost, k: SchoolList, x: SchoolItem): HTMLElement {
  const e = h("div", "school-item");
  const head = h("div", "school-words");
  head.append(h("strong", "", Lp(x.l)));
  const best = x.best ? `${L("Record", "Best")} ${figure(x.best)}${x.medal ? ` · ${MEDAL[x.medal]()}` : ""}` : "";
  head.append(h("small", "", [x.level ? "●".repeat(x.level) : "", best, Lp(x.about)].filter(Boolean).join(" · ")));
  const ways = h("div", "school-ways");
  const go = (text: string, how?: (typeof SCHOOL_WAYS)[number]) => {
    const [act, args] = orderOf(craftNow, k, x, how);
    const b = host.hold(text, act, () => args, `school-${k}-${x.id.replace(/[^\w-]/g, "_")}${how ? `-${how}` : ""}`);
    if (x.lock) b.dataset.held = Lp(x.lock);
    // (a lesson's way: the one it was begun by, not its three)
    host.lit(b, () => {
      const X = host.snap()?.exo;
      return X?.id === x.id && !X.over && (!how || !X.how || X.how === how);
    });
    ways.append(b);
  };
  if (k === "lesson" && craftNow !== "h145" && craftNow !== "ec130" && craftNow !== "drone") {
    go(L("Guidée", "Guided"), "guided");
    go(L("Démo", "Demo"), "demo");
    go(L("Essai", "Try"), "try");
  } else go(x.lock ? L("À ouvrir", "Locked") : L("Lancer", "Begin"));
  e.append(head, ways);
  return e;
}
function build(host: PanelHost): HTMLElement[] {
  craftNow = host.snap()?.craft?.id ?? "";
  boxes = [];
  const sw = h("div", "mcp-sw");
  const leave = host.hold(L("QUITTER L’EXERCICE", "LEAVE THE EXERCISE"), "school.leave", () => ({ confirm: true }), "school-leave");
  leave.classList.add("mcp-ga");
  shown = new Shown();
  for (const k of schoolLists(craftNow)) {
    const box = h("div", "school-list pop-wide");
    const pop = host.pop(LIST_WORDS[k](), [
      h(
        "p",
        "muted small pop-wide",
        L(
          "Maintenir un bouton : l’exercice replace l’appareil à son départ, le vol en cours est laissé.",
          "Hold a button: the exercise sets the craft at its start, the flight under way is left.",
        ),
      ),
      box,
    ]);
    pop.dataset.list = k;
    boxes.push({ k, box, pop, sig: "" });
    sw.append(pop);
  }
  // (last: coming and going, it moves no list's button from under a finger)
  sw.append(shown.while(() => !!host.snap()?.exo, leave));
  return [sw];
}
function sync(host: PanelHost) {
  const craft = host.snap()?.craft?.id ?? "";
  if (craft !== of) {
    of = craft;
    had.clear();
  }
  shown.sync();
  const X = host.snap()?.exo;
  const now = X && !X.over ? X.id : "";
  if (now && now !== under) for (const b of boxes) (b.pop as HTMLDetailsElement).open = false;
  under = now;
  for (const b of boxes) {
    const t = host.told<SchoolItem[]>(`school:${b.k}`, 8000);
    if (Array.isArray(t)) had.set(b.k, t);
    const sig = t ? JSON.stringify(t) : "none";
    if (sig === b.sig) continue;
    b.sig = sig;
    b.box.replaceChildren(
      ...(t ? t.map((x) => row(host, b.k, x)) : [h("p", "muted small", L("En attente du pilote…", "Waiting for the pilot…"))]),
    );
  }
}

export const part: CraftPart = {
  tall: { school: (w, sc) => flow(w, cards(sizer, sc)).h },
  views: { school: (p: Pen, r: Rect, sc: Scene) => drawPage(p, r, cards(p, sc)) },
  panel: (host, view) =>
    view === "school" ? { sig: `school:${host.snap()?.craft?.id ?? ""}`, build: () => build(host), sync: () => sync(host) } : null,
};
/** (a card's height asked without a page: nothing is drawn for it) */
const sizer = null as unknown as Pen;
