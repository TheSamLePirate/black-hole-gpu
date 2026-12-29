// The Space Shuttle's own pages for its crew (docs/PLAN-CREW-TOUS-APPAREILS.md L3; net/instruments-shuttle.ts): its launch — the count, the
// pad, the climb, the ways of giving it up —, its entry — where its runway is, its energy, its brakes —, its arm in the bay, its systems as
// its engineer has them. Pure: the snapshot in, the canvas out.
import type { InstrumentShuttle } from "../../net/instruments-shuttle";
import { STS_ABORTS, STS_PLANS, camName } from "../../net/crewcmd-shuttle";
import { ARM, armPose, type Joints, type V3 } from "../../shuttle/arm";
import { clockOf } from "../clock";
import { L, Lp } from "../lang";
import { bar, lamp, ok, type PageCard, rowsOf } from "./gauges";
import { drawGraph, lines } from "./guide";
import { C, clamp, dur, fmt, type Pen, type Rect } from "./kit";
import type { Scene } from "./scene";
import { far } from "./spacestat";

const pct = (x: number) => `${fmt(x * 100)} %`;
const NONE = () => L("AUCUN", "NONE");

function words(p: Pen, r: Rect, s: string, y: number, col = C.dim, size = 12, most = 3) {
  for (const l of lines(p, s, r.w, size).slice(0, most)) p.text(l, r.x, (y += size + 4), { col, size });
  return y;
}
/** the autopilot's graph, when it has one of these kinds */
function graphCard(p: Pen, sc: Scene, kinds: readonly string[]): PageCard[] {
  const G = sc.snap?.guide?.graph;
  return G && kinds.includes(G.kind)
    ? [{ title: "", h: 240, span: 2, draw: (r) => drawGraph(p, { ...r, y: r.y - 20, h: r.h + 26 }, sc, G) }]
    : [];
}
/** what it does by itself, the stage it is at */
function selfCard(p: Pen, X: InstrumentShuttle): PageCard {
  return {
    title: L("TOUT AUTOMATIQUE", "BY ITSELF"),
    h: 120,
    draw(r) {
      if (!X.self) {
        p.text(L("NON ENGAGÉ", "OFF"), r.x, r.y + 14, { col: C.dim, size: 13, weight: 700 });
        words(p, r, X.plans.map((k) => Lp(STS_PLANS[k]!)).join(" · ") || "—", r.y + 20, C.dim, 11);
        return;
      }
      p.text(Lp(STS_PLANS[X.self.plan]!).toUpperCase(), r.x, r.y + 12, { col: C.cyan, size: 13, weight: 800 });
      words(p, r, Lp(X.self.say), r.y + 16, C.white, 12, 4);
    },
  };
}

// ---- its launch
export function launchCards(p: Pen, sc: Scene, X: InstrumentShuttle): PageCard[] {
  const P = X.pad,
    A = X.asc,
    u = sc.u;
  const clock: PageCard = {
    title: A ? L("TEMPS DE VOL", "FLIGHT TIME") : L("COMPTE À REBOURS", "COUNTDOWN"),
    h: 190,
    draw(r) {
      const t = A ? A.t : P?.t;
      const held = !A && P && !P.running && ok(P.t);
      p.text(ok(t) ? clockOf(t) : "—", r.x, r.y + 38, { col: held ? C.amber : C.white, size: 38, weight: 800 });
      let y = r.y + 50;
      const word = A
        ? {
            boosters: L("BOOSTERS", "BOOSTERS"),
            engines: L("MOTEURS PRINCIPAUX", "MAIN ENGINES"),
            coast: L("MOTEURS COUPÉS", "ENGINES CUT"),
          }[A.stage]
        : !P
          ? L("PAS SUR UN PAS DE TIR", "NOT ON A LAUNCH PAD")
          : P.running
            ? L("COMPTE EN COURS", "COUNTING")
            : held
              ? L("COMPTE SUSPENDU", "COUNT HELD")
              : L("COMPTE PAS COMMENCÉ", "NO COUNT YET");
      p.text(word, r.x, (y += 14), { col: held ? C.amber : A || P?.running ? C.green : C.dim, size: 13, weight: 800 });
      if (held && P.held.fr) y = words(p, r, Lp(P.held), y, C.amber);
      if (A && ok(A.left))
        y = words(
          p,
          r,
          `${A.stage === "boosters" ? L("largage des boosters dans", "boosters off in") : A.stage === "engines" ? L("coupure dans", "cut-off in") : L("largage du réservoir dans", "tank off in")} ${dur(Math.max(0, A.left))}`,
          y,
          C.text,
        );
      if (P?.window)
        y = words(
          p,
          r,
          `${L("fenêtre ISS dans", "ISS window in")} ${dur(Math.max(0, P.window.in))} · ${fmt(P.window.ahead, 0)}°`,
          y,
          C.magenta,
        );
      if (P?.next) words(p, r, `${Lp(P.next.say)} · ${dur(Math.max(0, P.next.in))}`, y, C.dim);
    },
  };
  const climb: PageCard = {
    title: L("MONTÉE", "CLIMB"),
    h: 190,
    draw(r) {
      if (!A) return void p.text(L("AU SOL", "ON THE GROUND"), r.x, r.y + 14, { col: C.dim, size: 13, weight: 700 });
      rowsOf(p, r, [
        [L("Hauteur", "Height"), u.fDist(A.h)],
        [L("Vitesse", "Speed"), u.fSpd(A.v)],
        [L("Apoapside", "Apoapsis"), ok(A.apo) && A.apo > 0 ? u.fDist(A.apo, 0) : "—"],
        [L("Périapside", "Periapsis"), ok(A.peri) && A.peri > -1e6 ? u.fDist(A.peri, 0) : "—"],
        [L("Charge", "Load"), `${fmt(A.g, 1)} g`, A.g > 3.2 ? C.amber : C.text],
        [L("Pression dynamique", "Dynamic pressure"), `${fmt(A.q / 1000, 1)} kPa`],
        [L("Visée", "Aim"), A.iss ? "ISS" : `${u.fDist(A.altKm * 1000, 0)} · ${fmt(A.incDeg, 1)}°`, C.magenta],
      ]);
    },
  };
  const engines: PageCard = {
    title: L("MOTEURS · RÉSERVOIR", "ENGINES · TANK"),
    h: 190,
    draw(r) {
      const cx = r.x + r.w / 2;
      const lit = !!A && A.stage !== "coast";
      // (as seen from behind: the upper one, the left, the right)
      [
        [0, 0],
        [-1, 1],
        [1, 1],
      ].forEach(([dx, dy], k) => {
        const gone = A?.lost.includes(k);
        const [x, y] = [cx + dx! * 34, r.y + 22 + dy! * 44];
        p.circle(x, y, 20);
        p.fill(gone ? `${C.red}30` : lit ? `${C.green}26` : "#0c161d");
        p.stroke(gone ? C.red : lit ? C.green : "#2b4655", 2);
        p.text(gone ? "✕" : String(k + 1), x, y + 5, { col: gone ? C.red : lit ? C.green : C.dim, size: 14, align: "center", weight: 800 });
      });
      p.text(A && lit ? `${fmt(A.power, 0)} %` : L("ARRÊT", "OFF"), r.x + r.w, r.y + 14, {
        col: lit ? C.white : C.dim,
        size: 14,
        align: "right",
        weight: 800,
      });
      bar(p, r.x, r.y + 116, r.w, 8, A ? A.tank : P ? 1 : 0, C.cyan, L("RÉSERVOIR", "TANK"), pct(A ? A.tank : P ? 1 : 0));
    },
  };
  const aborts: PageCard = {
    title: L("ABANDONS POSSIBLES", "ABORTS POSSIBLE"),
    h: 190,
    draw(r) {
      const w = (r.w - 8) / 2;
      (["rtls", "tal", "aoa", "ato"] as const).forEach((k, i) => {
        const on = A?.abort === k;
        lamp(
          p,
          r.x + (i % 2) * (w + 8),
          r.y + 4 + Math.floor(i / 2) * 30,
          w,
          on || !!A?.able.includes(k),
          k.toUpperCase(),
          on ? C.red : C.green,
        );
      });
      const said = A?.abort
        ? `${Lp(STS_ABORTS[A.abort] ?? { fr: "abandon d’urgence", en: "contingency abort" })}${A.site ? ` · ${A.site}` : ""}`
        : A
          ? A.able.includes("meco")
            ? L("l’orbite est encore à portée", "the orbit is still within reach")
            : A.stage === "boosters"
              ? L("choix fait au largage des boosters", "chosen once the boosters are gone")
              : ""
          : L("pendant la montée", "during the climb");
      words(p, r, said, r.y + 68, A?.abort ? C.red : C.dim);
    },
  };
  const pad: PageCard = {
    title: P ? `${L("PAS DE TIR", "PAD")} 39${P.n === 2 ? "B" : "A"}` : L("PAS DE TIR", "LAUNCH PAD"),
    h: 190,
    draw(r) {
      if (!P)
        return void words(
          p,
          r,
          A ? L("quitté", "left") : L("Posez-la sur 39A ou 39B par « Pas de tir ».", "Set it on 39A or 39B with « Pad »."),
          r.y,
        );
      // (each where it is: 100 % clear of the vehicle)
      const one = (k: number, name: string, v: number) =>
        bar(
          p,
          r.x,
          r.y + 14 + k * 30,
          r.w,
          7,
          v,
          v >= 1 ? C.green : C.amber,
          name,
          v >= 1 ? L("ÉCARTÉE", "CLEAR") : v <= 0 ? L("EN PLACE", "IN PLACE") : pct(v),
        );
      one(0, L("TOUR TOURNANTE", "ROTATING TOWER"), P.rss);
      one(1, L("PASSERELLE D’ÉQUIPAGE", "CREW ARM"), P.arm);
      one(2, L("COIFFE D’OXYGÈNE", "OXYGEN HOOD"), Math.min(P.hood, P.gox));
      lamp(
        p,
        r.x,
        r.y + 100,
        r.w,
        P.lit,
        `${L("PROJECTEURS", "FLOODLIGHTS")} · ${{ auto: "AUTO", on: L("ALLUMÉS", "ON"), off: L("ÉTEINTS", "OFF") }[P.lights]}`,
      );
      if (P.cam.fr) p.text(`${L("caméra", "camera")} · ${Lp(P.cam)}`, r.x, r.y + 142, { col: C.dim, size: 11 });
    },
  };
  const G = graphCard(p, sc, ["climb"]);
  return A ? [clock, ...G, climb, engines, aborts, selfCard(p, X)] : [clock, pad, selfCard(p, X), engines, aborts];
}

// ---- its entry
const PHASES: Record<string, [string, string]> = {
  plan: ["CALCUL DU RETOUR", "PLANNING"],
  wait: ["ATTENTE DE LA POUSSÉE", "WAITING FOR THE BURN"],
  burn: ["POUSSÉE DE DÉSORBITATION", "DEORBIT BURN"],
  entry: ["RENTRÉE", "ENTRY"],
  glide: ["PLANÉ VERS LA PISTE", "GLIDE TO THE RUNWAY"],
};
const CHUTE: Record<string, [string, string]> = {
  stowed: ["PLIÉ", "STOWED"],
  mortar: ["LANCÉ", "FIRED"],
  reefed: ["RÉDUIT", "REEFED"],
  full: ["OUVERT", "OPEN"],
  gone: ["LARGUÉ", "LET GO"],
};
export function entryCards(p: Pen, sc: Scene, X: InstrumentShuttle): PageCard[] {
  const E = X.ent,
    u = sc.u;
  const way: PageCard = {
    title: L("LE RETOUR", "THE WAY HOME"),
    h: 200,
    draw(r) {
      if (!E) {
        p.text(L("PAS DE RENTRÉE EN COURS", "NO ENTRY UNDER WAY"), r.x, r.y + 14, { col: C.dim, size: 13, weight: 700 });
        words(
          p,
          r,
          L("« Rentrer » : la désorbitation, la rentrée et la piste.", "« Home »: the deorbit, the entry and the runway."),
          r.y + 18,
        );
        return;
      }
      const word = PHASES[E.phase];
      p.text(word ? L(...word) : E.phase.toUpperCase(), r.x, r.y + 12, { col: C.cyan, size: 13, weight: 800 });
      rowsOf(p, { ...r, y: r.y + 24, h: r.h - 24 }, [
        [L("Piste", "Runway"), E.site || "—"],
        [L("Distance", "Distance"), ok(E.range) ? u.fDist(E.range, E.range < 1e5 ? 1 : 0) : "—"],
        ok(E.off) && [
          L("La piste", "The runway"),
          `${fmt(Math.abs(E.off), 0)}° ${E.off > 0 ? L("à gauche", "to the left") : L("à droite", "to the right")}`,
          Math.abs(E.off) > 20 ? C.amber : C.text,
        ],
        ok(E.bank) && [L("Inclinaison", "Bank"), `${fmt(Math.abs(E.bank))}°`],
        ok(E.burn) && [L("Poussée dans", "Burn in"), dur(Math.max(0, E.burn)), C.magenta],
        ok(E.dv) && E.phase !== "entry" && E.phase !== "glide" && [L("Freinage", "Braking"), `${fmt(E.dv, 0)} m/s`],
      ]);
    },
  };
  const final: PageCard = {
    title: L("APPROCHE", "APPROACH"),
    h: 200,
    draw(r) {
      if (!E || !ok(E.along)) return void p.text(L("PAS ENCORE", "NOT YET"), r.x, r.y + 14, { col: C.dim, size: 13, weight: 700 });
      rowsOf(p, r, [
        [L("Avant le seuil", "To the threshold"), u.fDist(-E.along)],
        [
          L("Écart de l’axe", "Off the axis"),
          ok(E.across) ? u.fLen(Math.abs(E.across), 0) : "—",
          Math.abs(E.across ?? 0) > 100 && E.final ? C.amber : C.text,
        ],
        [L("Hauteur sol", "Over the ground"), ok(E.agl) ? u.fAlt(E.agl) : "—"],
        ok(E.high) && [
          L("Énergie", "Energy"),
          `${E.high >= 0 ? "+" : "−"}${u.fAlt(Math.abs(E.high))}`,
          E.high < -1500 ? C.red : E.high < 0 ? C.amber : C.green,
        ],
      ]);
      lamp(p, r.x, r.y + r.h - 26, r.w, E.final, L("EN FINALE", "ON FINAL"));
    },
  };
  const brakes: PageCard = {
    title: L("FREINS · PARACHUTE", "BRAKES · CHUTE"),
    h: 200,
    draw(r) {
      bar(p, r.x, r.y + 14, r.w, 8, X.brake, C.cyan, L("AÉROFREINS", "SPEED BRAKE"), pct(X.brake));
      lamp(
        p,
        r.x,
        r.y + 36,
        r.w,
        X.lever !== null,
        X.lever === null ? L("LEVIER : CALCULATEURS", "LEVER: COMPUTERS") : `${L("LEVIER À LA MAIN", "LEVER BY HAND")} · ${pct(X.lever)}`,
        C.amber,
      );
      const c = CHUTE[X.chute]!;
      lamp(p, r.x, r.y + 66, r.w, X.chute !== "stowed" && X.chute !== "gone", `${L("PARACHUTE", "CHUTE")} · ${L(...c)}`);
      lamp(
        p,
        r.x,
        r.y + 96,
        r.w,
        X.prop?.noYaw === true,
        X.prop?.noYaw ? L("LACET : DÉRIVE SEULE", "YAW: RUDDER ALONE") : L("LACET : PROPULSEURS", "YAW: JETS"),
        C.amber,
      );
    },
  };
  const out: PageCard = {
    title: L("ÉVACUATION EN VOL", "BAILOUT"),
    h: 110,
    draw(r) {
      const can = !X.bail.fr && !X.bail.en;
      p.text(can ? L("POSSIBLE", "POSSIBLE") : L("IMPOSSIBLE MAINTENANT", "NOT NOW"), r.x, r.y + 12, {
        col: can ? C.amber : C.dim,
        size: 13,
        weight: 800,
      });
      if (!can) words(p, r, Lp(X.bail), r.y + 16, C.dim, 11);
    },
  };
  return [way, ...graphCard(p, sc, ["entry", "glide", "descent", "approach", "burn"]), final, brakes, apuCard(p, X, sc.u), out];
}

// ---- its arm: the bay from above and from its left side, its links where its joints put them
const BAY = { front: 9.2, rear: -9.1, half: 2.35, sill: 4.2 } as const;
function armPicture(p: Pen, r: Rect, X: InstrumentShuttle) {
  const A = X.arm!;
  const P = armPose((A.q.length === 6 ? A.q : [0, 0, 0, 0, 0, 0]) as Joints, A.out);
  const pts: V3[] = [P.shoulder, P.elbow, P.wrist, P.wrist2, P.at];
  // (both drawings at one scale, the nose to the left: along the ship 34 m, across 14, up 16)
  const tall = r.h > r.w;
  const halves: Rect[] = tall
    ? [
        { ...r, h: r.h / 2 - 4 },
        { ...r, y: r.y + r.h / 2 + 4, h: r.h / 2 - 4 },
      ]
    : [
        { ...r, w: r.w / 2 - 6 },
        { ...r, x: r.x + r.w / 2 + 6, w: r.w / 2 - 6 },
      ];
  const body = (q: Rect, across: (v: V3) => number, name: string, side: boolean) => {
    const k = Math.min(q.w / 36, (q.h - 16) / (side ? 21 : 22));
    const cx = q.x + q.w / 2,
      cy = q.y + 16 + (q.h - 16) * (side ? 0.72 : 0.5);
    // (z forward: to the left of the picture)
    const at = (v: V3): [number, number] => [cx - (v[2] + 1.5) * k, cy - across(v) * k];
    p.text(name, q.x, q.y + 8, { col: C.dim, size: 10, weight: 600 });
    const line = (a: V3[], col: string, w = 1.4) => {
      p.path(a.map(at));
      p.stroke(col, w);
    };
    const z = (x: number, y: number, zz: number): V3 => [x, y, zz];
    if (side) {
      line([z(0, 1.5, 15), z(0, 3.6, 13.5), z(0, 5.6, 10), z(0, 5.4, BAY.front)], "#3b5b6b");
      line([z(0, BAY.sill, BAY.front), z(0, BAY.sill, BAY.rear)], "#3b5b6b");
      line(
        [z(0, 5.4, BAY.rear), z(0, 12, -17), z(0, 12, -19), z(0, 5.2, -15), z(0, 2.2, -17), z(0, 0.4, -16), z(0, 0.2, 12), z(0, 1.5, 15)],
        "#3b5b6b",
      );
    } else {
      line([z(0, 0, 15), z(1.6, 0, 13), z(2.7, 0, 9.5), z(2.7, 0, 4), z(11.5, 0, -11), z(11.5, 0, -14), z(2.7, 0, -15)], "#3b5b6b");
      line([z(0, 0, 15), z(-1.6, 0, 13), z(-2.7, 0, 9.5), z(-2.7, 0, 4), z(-11.5, 0, -11), z(-11.5, 0, -14), z(-2.7, 0, -15)], "#3b5b6b");
      const b = BAY.half;
      line(
        [z(b, 0, BAY.front), z(b, 0, BAY.rear), z(-b, 0, BAY.rear), z(-b, 0, BAY.front), z(b, 0, BAY.front)],
        X.doors >= 1 ? C.green : C.amber,
      );
    }
    p.path(pts.map(at));
    p.glow(A.stop.fr ? C.amber : C.white, 3);
    for (const v of pts.slice(0, -1)) {
      const [x, y] = at(v);
      p.circle(x, y, 3.5);
      p.fill(C.cyan);
    }
    const [x, y] = at(P.at);
    p.circle(x, y, 5);
    p.fill(A.load === "arm" ? C.magenta : A.snare > 0.5 ? C.amber : C.green);
  };
  body(halves[0]!, (v) => v[0], L("DE DESSUS", "FROM ABOVE"), false);
  body(halves[1]!, (v) => v[1] - BAY.sill, L("DE CÔTÉ", "FROM ITS SIDE"), true);
}
const TASKS: Record<string, [string, string]> = {
  deploy: ["SORTIE DU BRAS", "ARM OUT"],
  stow: ["RANGEMENT", "STOWING"],
  grapple: ["VERS LA PRISE", "TO THE PIN"],
  release: ["OUVERTURE", "RELEASE"],
  raise: ["HUBBLE LEVÉ", "RAISING HUBBLE"],
  berth: ["HUBBLE POSÉ", "BERTHING HUBBLE"],
  opr: ["VERS LE POINT", "TO THE POINT"],
  approach: ["AMENER LA NAVETTE", "BRING THE SHIP NEAR"],
};
export const armWord = (k: string) => (TASKS[k] ? L(...TASKS[k]) : k.toUpperCase());
const LOADS: Record<string, [string, string]> = {
  none: ["RIEN À BORD", "NOTHING ABOARD"],
  free: ["HUBBLE LIBRE", "HUBBLE FREE"],
  arm: ["HUBBLE TENU", "HUBBLE HELD"],
  berth: ["HUBBLE DANS LA SOUTE", "HUBBLE BERTHED"],
};
export function armCards(p: Pen, sc: Scene, X: InstrumentShuttle): PageCard[] {
  const A = X.arm;
  if (!A) return [{ title: L("BRAS", "ARM"), h: 120, draw: (r) => p.text(NONE(), r.x, r.y + 14, { col: C.dim, size: 13 }) }];
  return [
    { title: L("LE BRAS DANS LA SOUTE", "THE ARM IN THE BAY"), h: 270, span: 2, draw: (r) => armPicture(p, r, X) },
    {
      title: L("ÉTAT", "STATE"),
      h: 200,
      draw(r) {
        const w = (r.w - 8) / 2;
        const word = A.gone
          ? L("LARGUÉ", "JETTISONED")
          : A.task
            ? armWord(A.task)
            : A.near
              ? A.away
                ? L("LA NAVETTE S’ÉLOIGNE", "BACKING AWAY")
                : L("LA NAVETTE APPROCHE", "APPROACHING")
              : A.stowed
                ? L("RANGÉ", "STOWED")
                : L("À L’ARRÊT", "STANDING");
        p.text(word, r.x, r.y + 12, { col: A.task || A.near ? C.cyan : A.gone ? C.red : C.white, size: 14, weight: 800 });
        lamp(p, r.x, r.y + 26, w, A.power, L("ALIMENTÉ", "POWER"));
        lamp(p, r.x + w + 8, r.y + 26, w, A.brakes, L("FREINS", "BRAKES"), C.amber);
        lamp(p, r.x, r.y + 54, w, X.doors >= 1, L("PORTES", "DOORS"));
        lamp(p, r.x + w + 8, r.y + 54, w, A.hands, L("AU PILOTE", "BY HAND"), C.amber);
        if (A.stop.fr) words(p, r, Lp(A.stop), r.y + 82, C.amber);
        else if (A.next) words(p, r, `${L("Ensuite", "Next")} : ${armWord(A.next)}`, r.y + 82, C.magenta);
      },
    },
    {
      title: "HUBBLE",
      h: 200,
      draw(r) {
        p.text(L(...LOADS[A.load]!), r.x, r.y + 12, { col: A.load === "arm" ? C.magenta : C.white, size: 13, weight: 800 });
        rowsOf(p, { ...r, y: r.y + 24, h: r.h - 24 }, [
          A.hub && [L("Distance", "Distance"), far(A.hub.d)],
          A.hub && [L("Vitesse", "Speed"), `${fmt(A.hub.v, 2)} m/s`],
          [L("Collet", "Snare"), A.snare >= 1 ? L("fermé", "shut") : A.snare <= 0 ? L("ouvert", "open") : pct(A.snare)],
          [L("Verrous de soute", "Bay latches"), A.latch >= 1 ? L("fermés", "shut") : A.latch <= 0 ? L("ouverts", "open") : pct(A.latch)],
        ]);
      },
    },
    {
      title: L("ARTICULATIONS", "JOINTS"),
      h: 170,
      draw(r) {
        const names = [
          L("Épaule lacet", "Shoulder yaw"),
          L("Épaule", "Shoulder"),
          L("Coude", "Elbow"),
          L("Poignet", "Wrist"),
          L("Poignet lacet", "Wrist yaw"),
          L("Poignet roulis", "Wrist roll"),
        ];
        names.forEach((name, k) => {
          const v = A.q[k] ?? 0;
          const [lo, hi] = [ARM.lo[k]!, ARM.hi[k]!];
          const y = r.y + 8 + k * 22;
          const near = Math.min(v - lo, hi - v) < 8;
          p.text(name, r.x, y, { col: C.dim, size: 11 });
          p.text(`${fmt(v, 1)}°`, r.x + r.w, y, { col: near ? C.amber : C.text, size: 11, align: "right", weight: 700 });
          p.round(r.x, y + 4, r.w, 4, 2);
          p.fill("#14242e");
          p.circle(r.x + r.w * clamp((v - lo) / (hi - lo), 0, 1), y + 6, 3);
          p.fill(near ? C.amber : C.cyan);
        });
      },
    },
    {
      title: L("BOUT DU BRAS (POR)", "END POINT (POR)"),
      h: 170,
      draw: (r) =>
        rowsOf(
          p,
          r,
          ["X", "Y", "Z", L("Tangage", "Pitch"), L("Lacet", "Yaw"), L("Roulis", "Roll")].map((k, i): [string, string] => [
            k,
            `${fmt(A.por[i] ?? 0, 0)}${i < 3 ? " in" : "°"}`,
          ]),
        ),
    },
    {
      title: L("TÉLÉVISION", "TELEVISION"),
      h: 170,
      draw(r) {
        X.tv.forEach((k, i) =>
          lamp(p, r.x, r.y + 4 + i * 30, r.w, true, `${L("MONITEUR", "MONITOR")} ${i + 1} · ${Lp(camName(k)).toUpperCase()}`, C.cyan),
        );
        lamp(
          p,
          r.x,
          r.y + 68,
          r.w,
          X.sight !== "off",
          `${L("VISEUR", "SIGHT")} · ${{ off: L("ÉTEINT", "OFF"), aft: L("VERS LE HAUT", "OVERHEAD"), fwd: L("VERS L’AVANT", "AHEAD") }[X.sight]}`,
        );
      },
    },
  ];
}

// ---- its systems
/** A figure of the real panels, in the console's units first, the other in brackets: metric then the panel's own; imperial, the other way
 *  round (Sam, 29 Dec 2026). */
type Fig = readonly [string, string?];
const own = (u: Scene["u"], metric: string, panel: string): Fig => (u.sys === "imperial" ? [panel, `(${metric})`] : [metric, `(${panel})`]);
const degF = (u: Scene["u"], f: number) => own(u, `${fmt(((f - 32) * 5) / 9)} °C`, `${fmt(f)} °F`);
const PSI = 68.94757;
/** a hydraulic pressure, a cabin's */
const psiBar = (u: Scene["u"], x: number) => own(u, `${fmt((x * PSI) / 1000)} bar`, `${Math.round(x)} psi`);
const psiAir = (u: Scene["u"], x: number, d: number) => own(u, `${fmt(x * PSI)} hPa`, `${fmt(x, d)} psi`);
const whole = (f: Fig) => f.filter(Boolean).join(" ");

/** Three of one kind side by side — the cells, the APUs —: each its lamp and its column, the rows' names once at the left (a name before
 *  each figure ran into it: « huile70 °F », 29 Dec 2026). */
function trio(
  p: Pen,
  r: Rect,
  lamps: readonly { on: boolean; text: string; col: string }[],
  rows: readonly { name: string; at: readonly (readonly [Fig, string])[] }[],
) {
  const left = Math.min(42, r.w * 0.2);
  const w = (r.w - left) / lamps.length;
  lamps.forEach((l, k) => lamp(p, r.x + left + k * w, r.y, w - 4, l.on, l.text, l.col));
  let y = r.y + 44;
  for (const row of rows) {
    p.text(row.name, r.x, y, { col: C.dim, size: 11 });
    row.at.forEach(([[v, panel], col], k) => {
      const x = r.x + left + k * w + (w - 4) / 2;
      p.text(v, x, y, { col, size: Math.min(12, (12 * (w - 6)) / p.width(v, 12, 700)), align: "center", weight: 700 });
      if (panel) p.text(panel, x, y + 12, { col: C.dim, size: 9, align: "center" });
    });
    y += row.at.some(([f]) => f[1]) ? 31 : 20;
  }
}
function apuCard(p: Pen, X: InstrumentShuttle, u: Scene["u"]): PageCard {
  return {
    title: L("APU · HYDRAULIQUE", "APU · HYDRAULICS"),
    h: 190,
    draw(r) {
      const A = X.sys?.apus ?? [];
      const on = (a: { rpm: number }) => a.rpm > 10;
      trio(
        p,
        r,
        A.map((a, k) => ({
          on: on(a) || a.dead,
          text: `${k + 1} ${a.dead ? L("PANNE", "FAIL") : on(a) ? `${fmt(a.rpm)} %` : L("ARRÊT", "OFF")}`,
          col: a.dead ? C.red : C.green,
        })),
        [
          { name: L("hydr.", "hyd."), at: A.map((a) => [psiBar(u, a.psi), a.psi > 2400 ? C.green : on(a) ? C.amber : C.text]) },
          { name: L("carb.", "fuel"), at: A.map((a) => [[`${fmt(a.fuel)} %`], a.fuel < 20 ? C.amber : C.text]) },
          { name: L("eau", "water"), at: A.map((a) => [[`${fmt(a.water)} %`], a.water < 20 ? C.amber : C.text]) },
          { name: L("huile", "oil"), at: A.map((a) => [degF(u, a.oil), a.oil > 270 ? C.amber : C.text]) },
        ],
      );
    },
  };
}
export function systemCards(p: Pen, sc: Scene, X: InstrumentShuttle, failures: (r: Rect) => void): PageCard[] {
  const S = X.sys,
    P = X.prop,
    u = sc.u;
  if (!S)
    return [
      {
        title: "EECOM",
        h: 120,
        draw: (r) => p.text(L("Systèmes non reçus", "No systems received"), r.x, r.y + 14, { col: C.dim, size: 13 }),
      },
    ];
  const names = [L("OMS G", "OMS L"), L("OMS D", "OMS R"), L("RCS AV", "RCS F"), L("RCS G", "RCS L"), L("RCS D", "RCS R")];
  return [
    { title: L("PANNES · VOYANTS", "FAILURES · LIGHTS"), h: 190, draw: failures },
    {
      title: L("PILES À COMBUSTIBLE", "FUEL CELLS"),
      h: 190,
      draw(r) {
        const c3 = S.cells;
        trio(
          p,
          r,
          c3.map((c, k) => ({
            on: c.on || c.dead,
            text: `${k + 1} ${c.dead ? L("PANNE", "FAIL") : c.on ? `${fmt(c.kW, 1)} kW` : L("ARRÊT", "OFF")}`,
            col: c.dead ? C.red : C.green,
          })),
          [
            { name: "bus", at: c3.map((_, k) => [[`${fmt(S.mains[k] ?? 0, 1)} V`], (S.mains[k] ?? 0) < 26 ? C.amber : C.text]) },
            { name: "AC", at: c3.map((_, k) => [[`${fmt(S.ac[k] ?? 0)} V`], (S.ac[k] ?? 0) < 110 ? C.amber : C.text]) },
            { name: "temp.", at: c3.map((c) => [degF(u, c.f), C.text]) },
          ],
        );
        p.text(`${fmt(S.kW, 1)} kW · ${fmt(S.days, 1)} ${L("j de réactifs", "d of reactants")}`, r.x, r.y + r.h - 6, {
          col: S.days < 2 ? C.amber : C.dim,
          size: 11,
        });
      },
    },
    apuCard(p, X, u),
    {
      title: L("REFROIDISSEMENT", "COOLING"),
      h: 190,
      draw: (r) =>
        rowsOf(p, r, [
          ...S.freon.flatMap((f, k) => {
            const col = f.flow < 800 ? C.red : f.f > 60 ? C.amber : C.text;
            return [
              [`${L("Fréon", "Freon")} ${k + 1}`, whole(degF(u, f.f)), col],
              [L("débit", "flow"), whole(own(u, `${fmt(f.flow * 0.45359237)} kg/h`, `${fmt(f.flow)} lb/h`)), col],
            ] as const;
          }),
          [L("Eau", "Water"), `${fmt(S.water)} kg`],
          [L("Ammoniac", "Ammonia"), S.nh3.map((x) => `${fmt(x)} kg`).join(" · ")],
          [
            L("Portes de soute", "Bay doors"),
            X.doors >= 1 ? L("ouvertes", "open") : X.doors <= 0 ? L("fermées", "shut") : pct(X.doors),
            X.doors > 0 && X.doors < 1 ? C.amber : C.text,
          ],
          [L("Antenne Ku", "Ku dish"), X.ku >= 0.98 ? L("sortie", "out") : X.ku <= 0 ? L("rentrée", "in") : pct(X.ku)],
        ]),
    },
    {
      title: L("CABINE", "CABIN"),
      h: 190,
      draw: (r) =>
        rowsOf(p, r, [
          [L("Pression", "Pressure"), whole(psiAir(u, S.psi, 1)), S.psi < 13.5 ? C.red : C.text],
          ["O₂", whole(psiAir(u, S.o2, 2)), S.o2 < 2.8 ? C.red : C.text],
          ["CO₂", whole(own(u, `${fmt(S.co2 * 1.333224, 1)} hPa`, `${fmt(S.co2, 1)} mmHg`)), S.co2 > 7.6 ? C.amber : C.text],
          [L("Température", "Temperature"), whole(degF(u, S.temp))],
          [L("Fumée", "Smoke"), S.smoke.map((x) => fmt(x, 1)).join(" · "), S.smoke.some((x) => x > 2) ? C.red : C.text],
        ]),
    },
    {
      title: L("CALCULATEURS · NAVIGATION", "COMPUTERS · NAVIGATION"),
      h: 190,
      draw(r) {
        const w = (r.w - 16) / 5;
        [1, 2, 3, 4, 5].forEach((k) =>
          lamp(
            p,
            r.x + (k - 1) * (w + 4),
            r.y,
            w,
            S.gpc.includes(k) || S.lost.includes(k),
            String(k),
            S.lost.includes(k) ? C.red : C.green,
          ),
        );
        rowsOf(p, { ...r, y: r.y + 32, h: r.h - 32 }, [
          [
            L("Aux commandes", "Flying"),
            S.backup ? L("secours (5)", "backup (5)") : L("primaires", "primaries"),
            S.backup ? C.amber : C.green,
          ],
          [L("Erreur de position", "Position error"), sc.u.fLen(S.nav, 0), S.nav > 5000 ? C.amber : C.text],
          [L("Centrales", "Inertial units"), `${fmt(S.skew, 2)}°`, S.skew > 0.5 ? C.amber : C.text],
          S.aligning && [L("Recalage", "Alignment"), L("en cours", "under way"), C.cyan],
          [
            L("Mécanicien de bord", "Flight engineer"),
            S.engineer ? L("aux systèmes", "on the systems") : L("absent", "off"),
            S.engineer ? C.green : C.amber,
          ],
        ]);
      },
    },
    {
      title: L("ERGOLS · MOTEURS", "PROPELLANT · ENGINES"),
      h: 190,
      draw(r) {
        if (!P) return;
        names.forEach((k, i) =>
          bar(p, r.x, r.y + 10 + i * 24, r.w, 6, P.tanks[i] ?? 0, (P.tanks[i] ?? 0) < 0.1 ? C.red : C.cyan, k, pct(P.tanks[i] ?? 0)),
        );
        p.text(`Δv ${fmt(P.dv, 0)} m/s · DAP ${P.set} ${P.jets.toUpperCase()} ${P.mode.toUpperCase()}`, r.x, r.y + 138, {
          col: C.text,
          size: 11,
          weight: 700,
        });
      },
    },
    selfCard(p, X),
  ];
}
