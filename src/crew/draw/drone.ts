// The flown drone for the crew (the `drone` block — PLAN-DRONE-SIM-AAA DS11, ui/crew-feed.ts droneInstrument): what its pilot's OSD
// shows — armed or why not, its mode in Betaflight's words, its pack (its cells' voltage: amber under 3.5 V, red under 3.3 V; a photo
// drone's %), its height over its take-off and its speed, its time armed, its props, its way home, its race (lap, gate, clock).
import type { InstrumentDrone } from "../../net/instruments";
import type { Units } from "../../ui/unitsys";
import { L } from "../lang";
import { C, clamp, fmt, type Pen, type Rect } from "./kit";

/** A cell's voltage colour: green full, amber low (3.5 V), red to land now (3.3 V). */
export function cellColour(v: number): string {
  if (v < 3.3) return C.red;
  if (v < 3.5) return C.amber;
  return C.green;
}

/** the firmware's short names of its flags (drone/fc/arming.ts ARMING_DISABLED_NAMES), as its long ones */
const SHORT: Record<string, string> = { RXLOSS: "RX_FAILSAFE", BOOTGRACE: "BOOT_GRACE_TIME", ARMSWITCH: "ARM_SWITCH" };
/** why it will not arm, in words (ARMING_DISABLED: the firmware's flags) */
const WHY: Record<string, [string, string]> = {
  RX_FAILSAFE: ["liaison radio perdue", "radio link lost"],
  NOT_DISARMED: ["interrupteur d’armement déjà mis à l’allumage", "arm switch already on at power-up"],
  THROTTLE: ["gaz non coupés", "throttle not low"],
  ANGLE: ["trop incliné pour armer", "tilted too far to arm"],
  BOOT_GRACE_TIME: ["démarrage : encore quelques secondes", "starting up: a few seconds more"],
  CRASHFLIP: ["mode retournement", "crash-flip mode"],
  ARM_SWITCH: ["interrupteur d’armement à remettre à zéro", "arm switch to be reset"],
};
export const armingWhy = (k: string) => {
  const w = WHY[SHORT[k] ?? k];
  return w ? L(...w) : k.replaceAll("_", " ").toLowerCase();
};

/** The time armed as m:ss. */
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** The drone's panel in r: its rows and its pack's gauge, fitted to its height. */
export function drawDrone(p: Pen, r: Rect, d: InstrumentDrone, u: Units) {
  const x = r.x + 12,
    w = r.w - 24;
  let y = r.y + 18;
  p.text(d.armed ? L("ARMÉ", "ARMED") : L("DÉSARMÉ", "DISARMED"), x, y, { col: d.armed ? C.green : C.amber, size: 15, weight: 800 });
  p.text(d.mode, x + w, y, { col: C.cyan, size: 13, align: "right", weight: 800 });
  y += 16;
  // (disarmed: why it will not arm — Betaflight's flags —, else the airframe)
  const sub = !d.armed && d.why.length ? d.why.map(armingWhy).join(" · ") : d.airframe;
  p.text(p.width(sub, 10) <= w ? sub : `${sub.slice(0, Math.max(4, Math.floor(w / 7)))}…`, x, y, {
    col: !d.armed && d.why.length ? C.amber : C.dim,
    size: 10,
  });
  const row = (k: string, v: string, c: string = C.white) => {
    y += 18;
    if (y > r.y + r.h - 4) return;
    p.text(k, x, y, { col: C.dim, size: 10, weight: 600 });
    p.text(v, x + w, y, { col: c, size: 12, align: "right", weight: 700 });
  };
  const cell = d.voltage / Math.max(1, d.cells);
  // (a narrow card: the cell's volts and what is left, the pack's volts are the OSD's)
  const each = `${fmt(cell, 2)} V/${d.cells}S${d.pct !== null ? ` · ${fmt(d.pct)} %` : ""}`;
  const whole = `${fmt(d.voltage, 1)} V · ${each}`;
  row(L("BATTERIE", "BATTERY"), p.width(whole, 12) + p.width(L("BATTERIE", "BATTERY"), 10) + 10 <= w ? whole : each, cellColour(cell));
  row(L("CONSOMMÉ", "DRAWN"), `${fmt(d.usedMah)} mAh`);
  row(L("HAUTEUR · VITESSE", "HEIGHT · SPEED"), `${u.fLen(d.heightM, 1)} · ${u.fSpd(d.groundMs)}`);
  row(L("ARMÉ DEPUIS", "ARMED FOR"), clock(d.armedS));
  if (d.homeM !== null) row(L("DÉCOLLAGE", "HOME"), d.homeM < 1000 ? u.fLen(d.homeM, 0) : u.fDist(d.homeM));
  if (d.race)
    row(
      L("COURSE", "RACE"),
      d.race.status === "wait"
        ? L("à la ligne", "at the line")
        : d.race.status === "done"
          ? L("arrivé", "finished")
          : `${L("tour", "lap")} ${d.race.lap}/${d.race.laps} · ${L("porte", "gate")} ${d.race.gate}/${d.race.gates} · ${fmt(d.race.clock, 2)} s`,
      C.cyan,
    );
  // its props: a dot each, green whole, amber chipped, red gone
  y += 18;
  if (y + 6 < r.y + r.h && d.props.length) {
    p.text(L("HÉLICES", "PROPS"), x, y, { col: C.dim, size: 10, weight: 600 });
    d.props.forEach((h, i) => {
      p.circle(x + w - 8 - (d.props.length - 1 - i) * 16, y - 4, 5);
      p.fill(h >= 1 ? C.green : h > 0 ? C.amber : C.red);
    });
  }
  // the throttle: a bar
  y += 14;
  if (y + 8 < r.y + r.h) {
    p.round(x, y, w, 6, 3);
    p.fill("#14242e");
    const f = clamp(d.throttle, 0, 1);
    if (f > 0) {
      p.round(x, y, Math.max(6, w * f), 6, 3);
      p.fill(C.cyan);
    }
  }
}
