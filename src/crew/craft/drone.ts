// A drone's part of the console (docs/PLAN-CREW-TOUS-APPAREILS.md L4): what its pilot's goggles show — the horizon, the pack, the way home,
// the race —, its machine's cards, and what a spotter beside him does: its switches, its camera, its races and lessons; never its sticks.
import { DRONE_MODES, modeWords } from "../../net/crewcmd-local";
import { armingWhy, cellColour, drawDrone } from "../draw/drone";
import { bar, drawPage, flow, lamp, ok, type PageCard, rowsOf } from "../draw/gauges";
import { fit, lines } from "../draw/guide";
import { C, clamp, D, fmt, type Pen, type Rect } from "../draw/kit";
import type { Scene } from "../draw/scene";
import { L, Lp } from "../lang";
import { type CraftPart, h, type PanelHost, Shown } from "./host";

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** the picture its pilot has: the horizon turned and moved by its attitude, its figures on the four corners, what is said in the middle */
function osd(p: Pen, r: Rect, sc: Scene) {
  const d = sc.snap?.drone,
    X = sc.snap?.drx;
  if (!d)
    return void p.text(L("PAS DE DRONE EN VOL", "NO DRONE FLOWN"), r.x + r.w / 2, r.y + r.h / 2, { col: C.dim, size: 13, align: "center" });
  const c = p.c;
  const cx = r.x + r.w / 2,
    cy = r.y + r.h / 2;
  const roll = (X?.roll ?? 0) * D,
    pitch = X?.pitch ?? 0;
  // (an FPV camera's height: some 70° over the picture's)
  const k = r.h / 70;
  c.save();
  p.clip(r);
  c.translate(cx, cy);
  c.rotate(-roll);
  const y = clamp(pitch * k, -r.h, r.h);
  const far = Math.hypot(r.w, r.h);
  c.fillStyle = "#0b2a5c";
  c.fillRect(-far, y - 2 * far, 2 * far, 2 * far);
  c.fillStyle = "#2e1c0d";
  c.fillRect(-far, y, 2 * far, 2 * far);
  p.seg(-far, y, far, y, C.white, 2);
  for (let a = -90; a <= 90; a += 10) {
    if (!a) continue;
    const at = y - a * k;
    if (Math.abs(at) > r.h * 0.42) continue;
    p.seg(-34, at, -12, at, "#ffffff88", 1.2);
    p.seg(12, at, 34, at, "#ffffff88", 1.2);
    p.text(String(a), 40, at + 4, { col: "#ffffffaa", size: 10 });
  }
  c.restore();
  // its nose
  p.seg(cx - 16, cy, cx - 5, cy, C.green, 2.4);
  p.seg(cx + 5, cy, cx + 16, cy, C.green, 2.4);
  p.circle(cx, cy, 2.2);
  p.fill(C.green);
  const big = r.w > 560 ? 22 : 16;
  const t = (s: string, x: number, yy: number, col: string, align: CanvasTextAlign = "left", size = big) =>
    p.text(s, x, yy, { col, size, align, weight: 800, bg: "#0007" });
  const cell = d.voltage / Math.max(1, d.cells);
  const [x0, x1] = [r.x + 18, r.x + r.w - 18];
  t(`${fmt(cell, 2)} V`, x0, r.y + 34, cellColour(cell));
  t(`${fmt(d.voltage, 1)} V · ${fmt(d.usedMah)} mAh`, x0, r.y + 34 + big + 6, C.white, "left", big * 0.62);
  t(d.armed ? d.mode : L("DÉSARMÉ", "DISARMED"), cx, r.y + 34, d.armed ? C.cyan : C.amber, "center");
  t(clock(d.armedS), x1, r.y + 34, C.white, "right");
  t(sc.u.fLen(d.heightM, d.heightM < 100 ? 1 : 0), x1, r.y + r.h - 20, C.white, "right");
  if (X)
    t(
      `${X.climb >= 0.2 ? "▲" : X.climb <= -0.2 ? "▼" : ""} ${sc.u.fVs(Math.abs(X.climb))}`,
      x1,
      r.y + r.h - 26 - big,
      C.dim,
      "right",
      big * 0.62,
    );
  t(sc.u.fSpd(d.groundMs), x0, r.y + r.h - 20, C.white);
  // the way home: an arrow from its nose
  if (d.homeM !== null) {
    const hy = r.y + r.h - 34;
    if (ok(X?.home)) {
      c.save();
      c.translate(cx, hy - 26);
      c.rotate(X!.home! * D);
      p.path([
        [0, -13],
        [8, 9],
        [0, 4],
        [-8, 9],
      ]);
      c.closePath();
      p.fill(C.amber);
      c.restore();
    }
    t(d.homeM < 1000 ? sc.u.fLen(d.homeM, 0) : sc.u.fDist(d.homeM), cx, hy + 14, C.amber, "center", big * 0.75);
  }
  // its race, its lesson, why it does not arm
  let my = r.y + r.h * 0.26;
  const say = (s: string, col: string) => {
    for (const l of lines(p, s, r.w * 0.6, 14).slice(0, 3))
      p.text(l, cx, (my += 19), { col, size: 14, align: "center", weight: 700, bg: "#0008" });
  };
  if (d.race) {
    const w =
      d.race.status === "wait"
        ? L("À LA LIGNE", "AT THE LINE")
        : d.race.status === "done"
          ? L("ARRIVÉ", "FINISHED")
          : `${L("TOUR", "LAP")} ${d.race.lap}/${d.race.laps} · ${L("PORTE", "GATE")} ${d.race.gate}/${d.race.gates} · ${fmt(d.race.clock, 2)} s`;
    say(X?.race?.demo ? `${w} · ${L("DÉMONSTRATION", "DEMONSTRATION")}` : w, C.cyan);
  }
  if (X?.lesson)
    say(X.lesson.done ? `${Lp(X.lesson.title)} ✓${ok(X.lesson.marks) ? ` ${X.lesson.marks}/100` : ""}` : Lp(X.lesson.say), C.white);
  if (!d.armed && d.why.length) say(d.why.map(armingWhy).join(" · "), C.amber);
}

function cards(p: Pen, sc: Scene): PageCard[] {
  const d = sc.snap?.drone,
    X = sc.snap?.drx;
  if (!d) return [];
  const out: PageCard[] = [
    { title: "DRONE", h: 190, draw: (r) => drawDrone(p, { x: r.x - 12, y: r.y - 4, w: r.w + 24, h: r.h + 10 }, d, sc.u) },
  ];
  if (!X) return out;
  out.push(
    {
      title: L("MOTEURS · HÉLICES", "MOTORS · PROPS"),
      h: 190,
      draw(r) {
        // (seen from above, its nose up: Betaflight's order — rear right, front right, rear left, front left)
        const [cx, cy] = [r.x + r.w / 2, r.y + r.h / 2 - 4];
        const R = Math.min(r.w / 4, r.h / 3.2);
        const most = Math.max(1000, ...X.rpm) * 1.05;
        [
          [1, 1],
          [1, -1],
          [-1, 1],
          [-1, -1],
        ].forEach(([sx, sy], i) => {
          const [x, y] = [cx + sx! * R * 1.15, cy + sy! * R * 0.95];
          const whole = d.props[i] ?? 1;
          p.seg(cx, cy, x, y, "#2b4655", 4);
          p.circle(x, y, R * 0.62);
          p.stroke(whole >= 1 ? "#2b4655" : whole > 0 ? C.amber : C.red, 3);
          p.c.beginPath();
          p.c.arc(x, y, R * 0.62, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * (X.rpm[i] ?? 0)) / most);
          p.stroke(whole >= 1 ? C.green : C.amber, 3);
          p.text(whole > 0 ? fmt((X.rpm[i] ?? 0) / 1000, 1) : "✕", x, y + 4, {
            col: whole > 0 ? C.white : C.red,
            size: 11,
            align: "center",
            weight: 700,
          });
        });
        p.path([
          [cx, cy - 12],
          [cx + 6, cy + 4],
          [cx - 6, cy + 4],
        ]);
        p.c.closePath();
        p.fill(C.cyan);
        p.text(`${L("tr/min × 1 000", "rpm × 1,000")}${X.hits ? ` · ${X.hits} ${L("chocs", "strikes")}` : ""}`, r.x, r.y + r.h, {
          col: X.hits ? C.amber : C.dim,
          size: 10,
        });
      },
    },
    {
      title: L("INTERRUPTEURS", "SWITCHES"),
      h: 190,
      draw(r) {
        const w = (r.w - 8) / 2;
        const at = (i: number, on: boolean, s: string, col: string = C.green) =>
          lamp(p, r.x + (i % 2) * (w + 8), r.y + Math.floor(i / 2) * 29, w, on, fit(p, s, w - 8, 10, 700), col);
        at(0, d.armed, d.armed ? L("ARMÉ", "ARMED") : L("DÉSARMÉ", "DISARMED"));
        at(1, true, Lp(modeWords(X.asked)).toUpperCase(), C.cyan);
        if (X.photo) {
          at(2, X.photo.place, L("PLACE TENUE", "PLACE HELD"));
          at(3, X.photo.height, L("HAUTEUR TENUE", "HEIGHT HELD"));
        } else {
          at(
            2,
            X.holdOn,
            X.baro ? L("TENUE DE HAUTEUR", "HEIGHT HOLD") : L("SANS BAROMÈTRE", "NO BAROMETER"),
            X.holdFly ? C.green : C.amber,
          );
          at(3, X.turtle, L("TORTUE", "TURTLE"), C.amber);
        }
        at(4, X.radio, X.radio ? L("RADIO BRANCHÉE", "RADIO PLUGGED IN") : L("SANS RADIO", "NO RADIO"), C.cyan);
        at(5, X.pending, X.pending ? L("RÉGLAGE EN ATTENTE", "SETTING WAITS") : L("RÉGLAGES PRIS", "SETTINGS TAKEN"), C.amber);
        bar(
          p,
          r.x,
          r.y + 108,
          r.w,
          7,
          1 - X.drawn,
          X.drawn > 0.9 ? C.red : X.drawn > 0.75 ? C.amber : C.green,
          L("CHARGE RESTANTE", "CHARGE LEFT"),
          `${fmt((1 - X.drawn) * 100)} %`,
        );
        p.text(
          `${fmt(X.mass)} g · ${fmt(X.loop, 0)} kHz${X.photo ? ` · ${L("caméra", "camera")} ${fmt(X.photo.tilt)}°` : ""}`,
          r.x,
          r.y + 140,
          { col: C.dim, size: 11 },
        );
      },
    },
    {
      title: L("COURSE · LEÇON", "RACE · LESSON"),
      h: 190,
      draw(r) {
        const s = (x: number | null) => (ok(x) ? `${fmt(x, 2)} s` : "—");
        if (!X.race && !X.lesson)
          return void p.text(L("AUCUNE EN COURS", "NONE UNDER WAY"), r.x, r.y + 12, { col: C.dim, size: 13, weight: 700 });
        if (X.race && d.race) {
          p.text(fit(p, Lp(X.race.title), r.w, 13, 800), r.x, r.y + 12, { col: C.cyan, size: 13, weight: 800 });
          rowsOf(p, { ...r, y: r.y + 24, h: r.h - 24 }, [
            [L("Tour", "Lap"), `${d.race.lap} / ${d.race.laps}`],
            [L("Porte", "Gate"), `${d.race.gate} / ${d.race.gates}`],
            [L("Tour en cours", "This lap"), s(d.race.clock)],
            [
              L("Dernier", "Last"),
              `${s(X.race.last)}${ok(X.race.delta) ? ` (${X.race.delta > 0 ? "+" : "−"}${fmt(Math.abs(X.race.delta), 2)})` : ""}`,
              ok(X.race.delta) && X.race.delta > 0 ? C.amber : C.green,
            ],
            [L("Meilleur", "Best"), s(X.race.best)],
          ]);
        } else if (X.lesson) {
          p.text(fit(p, Lp(X.lesson.title), r.w, 13, 800), r.x, r.y + 12, { col: C.cyan, size: 13, weight: 800 });
          p.text(`${X.lesson.step} / ${X.lesson.steps}`, r.x + r.w, r.y + 32, { col: C.dim, size: 12, align: "right" });
          let y = r.y + 30;
          for (const l of lines(p, X.lesson.done ? L("Leçon réussie.", "Lesson passed.") : Lp(X.lesson.say), r.w - 40, 12).slice(0, 5))
            p.text(l, r.x, (y += 17), { col: X.lesson.done ? C.green : C.white, size: 12 });
        }
      },
    },
  );
  return out;
}

interface Told {
  races: {
    id: string;
    l: { fr: string; en: string };
    about: { fr: string; en: string };
    laps: number;
    gates: number;
    best: number | null;
  }[];
  lessons: { id: string; l: { fr: string; en: string }; about: { fr: string; en: string }; best: number | null }[];
}
let list: HTMLElement | null = null;
let listed = "";
let shown = new Shown();

function build(host: PanelHost, view: string): HTMLElement[] {
  const d = () => host.snap()?.drone ?? null;
  const X = () => host.snap()?.drx ?? null;
  const photo = !!X()?.photo;
  listed = "";
  const arm = host.hold(L("ARMER", "ARM"), "dr.arm", () => ({ on: true }), "dr-arm");
  host.lit(arm, () => d()?.armed === true);
  arm.classList.add("mcp-ga");
  const off = host.act(L("DÉSARMER", "DISARM"), "dr.arm", { on: false }, "dr-disarm");
  const modes = host.group(
    L("Mode", "Mode"),
    DRONE_MODES.filter((k) => ["slow", "normal", "sport", "atti"].includes(k) === photo).map((k) => [
      Lp(modeWords(k)).split(" (")[0]!,
      "dr.mode",
      { mode: k },
      () => X()?.asked === k,
    ]),
  );
  const held = host.group(L("Hauteur", "Height"), [
    [L("Tenue", "Held"), "dr.hold", { on: true }, () => X()?.holdOn === true],
    [L("Libre", "Free"), "dr.hold", { on: false }, () => X()?.holdOn === false],
  ]);
  const turtle = host.group(L("Tortue", "Turtle"), [
    [L("Oui", "On"), "dr.turtle", { on: true }, () => X()?.turtle === true],
    [L("Non", "Off"), "dr.turtle", { on: false }, () => X()?.turtle === false],
  ]);
  const tilt = host.group(
    L("Caméra", "Camera"),
    ([0, -30, -60, -90] as const).map((deg) => [`${deg}°`, "dr.gimbal", { deg }, () => Math.abs((X()?.photo?.tilt ?? 999) - deg) < 2]),
  );
  list = h("div", "heli-tasks pop-wide");
  shown = new Shown();
  const racing = () => !!X()?.race;
  const school = host.pop(photo ? L("Courses", "Races") : L("Courses · leçons", "Races · lessons"), [
    shown.while(racing, host.act(L("Quitter la course", "Leave the race"), "dr.raceStop", {}, "dr-race-stop")),
    shown.while(() => !!X()?.lesson, host.act(L("Quitter la leçon", "Leave the lesson"), "dr.lessonStop", {}, "dr-lesson-stop")),
    shown.while(
      racing,
      host.group(L("Démonstration", "Demonstration"), [
        [L("Oui", "On"), "dr.demo", { on: true }, () => X()?.race?.demo === true],
        [L("Non", "Off"), "dr.demo", { on: false }, () => !X()?.race?.demo],
      ]),
    ),
    list,
  ]);
  shown.closes(school, () => X()?.race?.id ?? X()?.lesson?.id ?? "");
  if (view === "osd") school.classList.add("featured");
  const row = h("div", "mcp-sw");
  row.append(
    arm,
    off,
    modes,
    ...(photo ? [tilt] : [held, turtle]),
    school,
    host.hold(L("Reposer, batterie neuve", "Set down, fresh pack"), "dr.relaunch", () => ({}), "dr-relaunch"),
  );
  return [row];
}
function sync(host: PanelHost) {
  shown.sync();
  const t = host.told<Told>("drone", 6000);
  const photo = !!host.snap()?.drx?.photo;
  const key = t ? JSON.stringify(t) : "";
  if (!list || key === listed) return;
  listed = key;
  if (!t) return list.replaceChildren(h("p", "muted small", L("En attente du pilote…", "Waiting for the pilot…")));
  const X = () => host.snap()?.drx ?? null;
  const item = (b: HTMLButtonElement, about: string, on: () => boolean) => {
    b.classList.add("heli-task");
    b.append(h("small", "", about));
    host.lit(b, on);
    return b;
  };
  list.replaceChildren(
    h("span", "seg-title", L("Courses", "Races")),
    ...t.races.map((r) =>
      item(
        host.act(Lp(r.l), "dr.race", { id: r.id, name: Lp(r.l) }, `dr-race-${r.id}`),
        `${Lp(r.about)} · ${r.laps} ${L("tours", "laps")} · ${r.gates} ${L("portes", "gates")}${r.best ? ` · ${fmt(r.best, 2)} s` : ""}`,
        () => X()?.race?.id === r.id,
      ),
    ),
    // (the lessons fly a racing drone)
    ...(photo
      ? []
      : [
          h("span", "seg-title", L("Leçons", "Lessons")),
          ...t.lessons.map((l) =>
            item(
              host.act(Lp(l.l), "dr.lesson", { id: l.id, name: Lp(l.l) }, `dr-lesson-${l.id}`),
              `${Lp(l.about)}${l.best !== null ? ` · ${l.best}/100` : ""}`,
              () => X()?.lesson?.id === l.id,
            ),
          ),
        ]),
  );
}

export const part: CraftPart = {
  views: { osd, schematic: (p, r, sc) => drawPage(p, r, cards(p, sc)) },
  tall: { schematic: (w, sc) => flow(w, cards(null as never, sc)).h },
  panel(host, view) {
    if (!["osd", "schematic", "pfd", "map"].includes(view)) return null;
    return { sig: `drone:${view}:${!!host.snap()?.drx?.photo}`, build: () => build(host, view), sync: () => sync(host) };
  },
};
