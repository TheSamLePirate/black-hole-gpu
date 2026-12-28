// A helicopter's machine for the crew (docs/PLAN-CREW-TOUS-APPAREILS.md L1; net/instruments-heli.ts): its rotor and its torque, its engines,
// its fuel, its gearbox and hydraulics, its electrics, what its autopilot holds, what hangs from it — the pilot's own figures. The limits
// drawn are the game's (heli/systems.ts, heli/flight.ts).
import type { InstrumentHeli } from "../../net/instruments-heli";
import { L } from "../lang";
import { arc, bar, type Card, lamp, ok } from "./gauges";
import { C, dur, fmt, type Pen, type Rect } from "./kit";
import type { Scene } from "./scene";

/** the least hydraulic pressure and gearbox oil that are right [bar], the least a bus feeds its loads at [V], an engine's gas turning [%] */
const HYD_LOW = 60,
  OIL_LOW = 1,
  BUS_LOW = 20,
  LIT = 62;

/** What has failed, in words (heli/systems.ts FAILURES). */
export const FAILED: Record<string, () => string> = {
  engine1: () => L("MOTEUR 1 ÉTEINT", "ENGINE 1 OUT"),
  engine2: () => L("MOTEUR 2 ÉTEINT", "ENGINE 2 OUT"),
  fire1: () => L("FEU MOTEUR 1", "FIRE ENGINE 1"),
  fire2: () => L("FEU MOTEUR 2", "FIRE ENGINE 2"),
  tail: () => L("ROTOR DE QUEUE", "TAIL ROTOR"),
  hydraulics1: () => L("HYDRAULIQUE 1", "HYDRAULICS 1"),
  hydraulics2: () => L("HYDRAULIQUE 2", "HYDRAULICS 2"),
  generator1: () => L("GÉNÉRATRICE 1", "GENERATOR 1"),
  generator2: () => L("GÉNÉRATRICE 2", "GENERATOR 2"),
  gearbox: () => L("HUILE BOÎTE PRINCIPALE", "MAIN GEARBOX OIL"),
  fuelLeak: () => L("FUITE DE CARBURANT", "FUEL LEAK"),
  autopilot: () => L("CALCULATEURS DU PA", "AUTOPILOT COMPUTERS"),
};

/** What its control system does, in words. */
export const heliMode = (h: Pick<InstrumentHeli, "mode">) =>
  h.mode === "gtc" ? "GTC" : h.mode === "att" ? "ATT" : h.mode === "sas" ? "SAS" : L("COUPÉ", "OFF");
const turns = (s: { n1: number[] } | null, k: number) => (s?.n1[k] ?? 0) >= LIT;
/** the fuel burnt by all its engines [kg/h] */
export const heliFlow = (h: InstrumentHeli) => (h.sys?.flow ?? []).reduce((a, x) => a + x, 0);

const title = (h: InstrumentHeli) => (h.kind === "ec130" ? "EC130" : "H145");

/** two figures' rows, right-aligned, in a card */
const rower =
  (p: Pen, q: Rect, x: number, w: number) =>
  (i: number, k: string, v: string, col: string = C.white) => {
    const y = q.y + 46 + i * 24;
    p.text(k, x, y, { col: C.dim, size: 10, weight: 600 });
    p.text(v, x + w, y, { col, size: 12, align: "right", weight: 700 });
  };

export function heliCards(p: Pen, sc: Scene, h: InstrumentHeli): Card[] {
  const u = sc.u,
    S = h.sys;
  const n = h.engines.length;
  const cards: Card[] = [
    {
      title: `ROTOR · ${title(h)}`,
      h: 190,
      draw: (q) => {
        const R = Math.max(14, Math.min(q.w * 0.17, 50));
        const dial = (gx: number, v: number, hi: number, band: [number, number], col: string, name: string) => {
          arc(p, gx, q.y + R + 30, R, v * 100, 0, hi, [[band[0], band[1], "#ff4d4d88"]], col);
          p.text(`${fmt(v * 100)} %`, gx, q.y + R * 1.62 + 34, { col: C.white, size: 14, align: "center", weight: 700 });
          p.text(name, gx, q.y + R * 2 + 50, { col: C.dim, size: 9, align: "center", weight: 600 });
        };
        const low = h.nr < 0.95 && !h.onGround;
        dial(q.x + q.w * 0.27, h.nr, 120, [109, 120], low || h.nr > 1.09 ? C.red : C.green, "NR");
        const tq = Math.max(0, ...h.torque);
        dial(q.x + q.w * 0.73, tq, 130, [100, 130], h.over > 1 ? C.red : tq > 0.9 ? C.amber : C.cyan, L("COUPLE", "TORQUE"));
        // (its own downwash caught up: the vortex ring)
        if (h.ring > 0.05)
          bar(
            p,
            q.x + 14,
            q.y + q.h - 16,
            q.w - 28,
            6,
            h.ring,
            h.ring > 0.5 ? C.red : C.amber,
            L("ANNEAU TOURBILLONNAIRE", "VORTEX RING"),
            `${fmt(h.ring * 100)} %`,
          );
      },
    },
    {
      title: n > 1 ? L("TURBINES", "ENGINES") : L("TURBINE", "ENGINE"),
      h: 190,
      draw: (q) => {
        const names = ["N1", "TOT", L("HUILE", "OIL"), "", L("DÉBIT", "FLOW")];
        names.forEach((k, i) => p.text(k, q.x + 14, q.y + 64 + i * 21, { col: C.dim, size: 10, weight: 600 }));
        for (let k = 0; k < n; k++) {
          const x = q.x + q.w * (n > 1 ? (k ? 0.96 : 0.62) : 0.96);
          const on = h.engines[k]!;
          const fire = !!S?.fire[k];
          p.text(
            `${n > 1 ? `${k + 1} · ` : ""}${fire ? L("FEU", "FIRE") : on ? (turns(S, k) ? L("MARCHE", "ON") : L("DÉMARRE", "STARTING")) : L("ARRÊT", "OFF")}`,
            x,
            q.y + 42,
            { col: fire ? C.red : on ? C.green : C.amber, size: 11, align: "right", weight: 800 },
          );
          const v = [
            `${fmt(S?.n1[k], 1)} %`,
            `${fmt(S?.tot[k])} °C`,
            `${fmt(S?.oilP[k], 1)} bar`,
            `${fmt(S?.oilT[k])} °C`,
            `${fmt(S?.flow[k])} kg/h`,
          ];
          v.forEach((t, i) => p.text(t, x, q.y + 64 + i * 21, { col: C.white, size: 11, align: "right", weight: 700 }));
        }
      },
    },
    {
      title: L("CARBURANT · MASSE", "FUEL · MASS"),
      h: 190,
      draw: (q) => {
        const f = h.fuelKg / h.fuelFull;
        const flow = heliFlow(h);
        const left = flow > 1 ? (h.fuelKg / flow) * 3600 : null;
        bar(
          p,
          q.x + 14,
          q.y + 46,
          q.w - 28,
          9,
          f,
          f < 0.1 ? C.red : f < 0.25 ? C.amber : C.green,
          L("RESTANT", "LEFT"),
          `${fmt(h.fuelKg)} kg`,
        );
        const row = rower(p, { ...q, y: q.y + 34 }, q.x + 14, q.w - 28);
        row(0, L("AUTONOMIE", "ENDURANCE"), dur(left));
        row(1, L("RAYON", "RANGE"), left !== null && ok(sc.s.gs) && sc.s.gs > 5 ? u.fDist(left * sc.s.gs) : "—");
        row(2, L("DÉBIT", "FLOW"), `${fmt(flow)} kg/h`);
        row(3, L("MASSE", "MASS"), `${fmt(h.mass)} kg`);
      },
    },
    {
      title: L("PILOTE AUTOMATIQUE", "AUTOPILOT"),
      h: 190,
      draw: (q) => {
        const A = h.ap;
        const gw = (q.w - 28 - 12) / 3;
        const H = h.holds;
        const lamps: [string, boolean, string][] = [
          [heliMode(h), h.mode !== "off", C.cyan],
          [L("PLACE", "PLACE"), !!H?.place, C.green],
          [L("HAUTEUR", "HEIGHT"), !!H?.height, C.green],
          [
            ok(A?.hdg) ? `${L("CAP", "HDG")} ${String(Math.round(A!.hdg!) % 360).padStart(3, "0")}` : L("CAP", "HDG"),
            ok(A?.hdg) || !!H?.heading,
            C.green,
          ],
          [ok(A?.ias) ? `${L("VIT", "SPD")} ${fmt(u.spd(A!.ias!))}` : L("VIT", "SPD"), ok(A?.ias), C.green],
          [ok(A?.alt) ? `ALT ${fmt(u.alt(A!.alt!))}` : "ALT", ok(A?.alt), C.green],
          [ok(A?.crht) ? `H ${fmt(u.alt(A!.crht!))}` : "CR.HT", ok(A?.crht), C.green],
          [L("GARDE", "GUARD"), h.guard, h.shield ? C.amber : C.green],
          [L("AUTOROT.", "AUTOROT."), !!h.fall, C.amber],
        ];
        lamps.forEach(([t, on, col], i) =>
          lamp(p, q.x + 14 + (i % 3) * (gw + 6), q.y + 34 + Math.floor(i / 3) * 28, gw, on, t.slice(0, 12), col),
        );
        // where it flies itself
        const t = h.go
          ? `→ ${h.go.name || L("point", "point")} · ${u.fDist(h.go.dist)}${h.go.land ? L(" · se pose", " · lands") : ""}`
          : h.tour
            ? `↻ ${h.tour.name || L("point", "point")} · ${u.fDist(h.tour.r)}`
            : h.search
              ? L("RECHERCHE EN CARRÉ", "SQUARE SEARCH")
              : L("AUCUNE DESTINATION", "NO DESTINATION");
        p.text(t.slice(0, 44), q.x + 14, q.y + 140, { col: h.go || h.tour || h.search ? C.magenta : C.dim, size: 11, weight: 700 });
      },
    },
    {
      title: L("BOÎTE · HYDRAULIQUE", "GEARBOX · HYDRAULICS"),
      h: 190,
      draw: (q) => {
        const x = q.x + 14,
          w = q.w - 28;
        const low = !!S && S.mgbP < OIL_LOW;
        bar(
          p,
          x,
          q.y + 46,
          w,
          8,
          S ? S.mgbP / 6 : null,
          low ? C.red : C.green,
          L("HUILE BOÎTE", "GEARBOX OIL"),
          S ? `${fmt(S.mgbP, 1)} bar · ${fmt(S.mgbT)} °C` : "—",
        );
        (S?.hyd ?? []).forEach((v, i) =>
          bar(
            p,
            x,
            q.y + 82 + i * 36,
            w,
            8,
            v / 110,
            v < HYD_LOW ? C.amber : C.green,
            `${L("HYDRAULIQUE", "HYDRAULICS")} ${i + 1}`,
            `${fmt(v)} bar`,
          ),
        );
      },
    },
    {
      title: L("ÉLECTRIQUE", "ELECTRICS"),
      h: 190,
      draw: (q) => {
        const x = q.x + 14,
          w = q.w - 28;
        bar(
          p,
          x,
          q.y + 46,
          w,
          8,
          S?.battery ?? null,
          (S?.battery ?? 1) < 0.25 ? C.amber : C.green,
          L("BATTERIE", "BATTERY"),
          S ? `${fmt(S.volts, 1)} V · ${fmt(S.battery * 100)} %` : "—",
        );
        const gw = (w - 6) / 2;
        const cell = (i: number, name: string, v: number) => {
          const good = v > BUS_LOW;
          lamp(p, x + (i % 2) * (gw + 6), q.y + 70 + Math.floor(i / 2) * 30, gw, good, `${name} ${fmt(v, 1)} V`, good ? C.green : C.amber);
        };
        (S?.gen ?? []).forEach((v, i) => cell(i, `${L("GÉN", "GEN")} ${i + 1}`, v));
        (S?.bus ?? []).forEach((v, i) => cell(2 + i, `BUS ${i + 1}`, v));
      },
    },
  ];
  // what hangs from it: the hook's sling, the hoist's cable
  if (h.hoist || h.line)
    cards.push({
      title: h.line?.from === "hook" ? L("ÉLINGUE", "SLING") : L("TREUIL", "HOIST"),
      h: 190,
      draw: (q) => {
        const X = h.line;
        const row = rower(p, q, q.x + 14, q.w - 28);
        if (!X) {
          p.text(L("RANGÉ", "STOWED"), q.x + q.w / 2, q.y + 80, { col: C.dim, size: 13, align: "center", weight: 700 });
          row(4, L("PORTES", "DOORS"), h.doors > 0.05 ? `${fmt(h.doors * 100)} %` : L("fermées", "shut"));
          return;
        }
        row(0, L("AU BOUT", "ON THE END"), X.kind || "—");
        row(1, L("CÂBLE SORTI", "CABLE OUT"), `${u.fLen(X.length, 1)} / ${u.fLen(X.asked, 0)}`);
        row(2, L("TRACTION", "PULL"), `${fmt(X.pull)} N`);
        row(3, L("BALANT", "SWING"), `${fmt(X.lean, 1)}°`, X.lean > 30 ? C.red : X.lean > 15 ? C.amber : C.white);
        row(4, L("CHARGE", "LOAD"), X.down ? L("au sol", "on the ground") : L("en l’air", "in the air"), X.down ? C.green : C.cyan);
      },
    });
  return cards;
}

/** its mode annunciator (the PFD's strip): the airspeed, the lateral, the vertical, the control system */
export function heliFma(sc: Scene, h: InstrumentHeli): [string, string, string][] {
  const u = sc.u,
    A = h.ap,
    H = h.holds;
  const own = h.go || h.tour || h.search;
  const on = (t: string | null): [string, string] => (t ? [t, C.green] : ["—", C.dim]);
  // (the stick let go at its speed keeps it: the pilot's own display says so, ui/hud/helihud.ts)
  const moving = h.mode === "gtc" && !h.onGround && !own && Math.hypot(h.ahead, h.right) > 5;
  return [
    [L("VIT", "SPD"), ...on(ok(A?.ias) ? `IAS ${fmt(u.spd(A!.ias!))}` : moving ? L("TENUE", "HELD") : null)],
    [
      "LAT",
      ...(own
        ? ([L("NAV", "NAV"), C.magenta] as [string, string])
        : on(ok(A?.hdg) ? `HDG ${String(Math.round(A!.hdg!) % 360).padStart(3, "0")}` : H?.place ? L("STATIONNAIRE", "HOVER") : null)),
    ],
    [
      "VERT",
      ...on(
        ok(A?.crht)
          ? `CR.HT ${fmt(u.alt(A!.crht!))}`
          : ok(A?.alt)
            ? `ALT ${fmt(u.alt(A!.alt!))}`
            : ok(A?.vs)
              ? `V/S ${fmt(u.vs(A!.vs!), 1)}`
              : H?.height
                ? L("HAUTEUR", "HEIGHT")
                : null,
      ),
    ],
    ["AFCS", heliMode(h), h.mode === "off" ? C.amber : C.cyan],
  ];
}
