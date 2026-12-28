// The hover and the hoist (docs/PLAN-CREW-TOUS-APPAREILS.md L2; net/instruments-heli.ts): what a winchman reads — which way it drifts over the
// ground and how fast, what hangs from it seen from above, the cable seen from the side down to the ground, the exercise's step. The
// craft's nose up on both discs. Pure: the snapshot in, the canvas out.
import type { InstrumentHeli } from "../../net/instruments-heli";
import { L, Lp } from "../lang";
import { C, clamp, D, dur, fmt, type Pen, type Rect } from "./kit";
import type { Scene } from "./scene";

/** the least of a scale's marks that holds a figure */
export const scaleFor = (v: number, marks: readonly number[]) => marks.find((m) => v <= m) ?? marks.at(-1)!;
/** a place (east, north) from the craft as its nose has it: to the right, ahead */
export const byNose = (e: number, n: number, heading: number): [number, number] => [
  e * Math.cos(heading) - n * Math.sin(heading),
  e * Math.sin(heading) + n * Math.cos(heading),
];

/** a speed over the ground in the hover: its tenth, under ten */
const slow = (sc: Scene, v: number) => {
  const x = sc.u.spd(v);
  return x < 10 ? `${fmt(x, 1)} ${sc.u.fSpd(0).split(" ").at(-1)}` : sc.u.fSpd(v);
};

function disc(p: Pen, q: Rect, title: string, rings: number, unit: (k: number) => string) {
  p.panel(q, title, 11);
  const cx = q.x + q.w / 2,
    cy = q.y + 14 + (q.h - 14) / 2;
  const R = Math.max(20, Math.min(q.w / 2 - 16, (q.h - 14) / 2 - 20));
  for (let k = 1; k <= rings; k++) {
    p.circle(cx, cy, (R * k) / rings);
    p.stroke(k === rings ? "#2b4655" : C.grid2, k === rings ? 1.4 : 1, k === rings ? [] : [3, 4]);
    p.text(unit(k), cx + 4, cy - (R * k) / rings + 11, { col: C.dim, size: 9 });
  }
  p.seg(cx - R, cy, cx + R, cy, C.grid2);
  p.seg(cx, cy - R, cx, cy + R, C.grid2);
  return { cx, cy, R };
}

/** its speed over the ground, the wind on it, what it holds */
function drift(p: Pen, q: Rect, sc: Scene, X: InstrumentHeli) {
  const v = Math.hypot(X.ahead, X.right);
  const most = scaleFor(v * 1.05, [2, 5, 10, 20, 50, 100]);
  const { cx, cy, R } = disc(p, q, L("DÉRIVE AU SOL", "DRIFT"), 2, (k) => slow(sc, (most * k) / 2));
  const wind = sc.snap?.flight?.wind;
  const hdg = sc.s.hdg;
  if (wind && wind.spd > 0.5 && Number.isFinite(hdg)) {
    // (where it comes from: its arrow blowing in from the rim)
    const a = wind.from - hdg;
    const [ox, oy] = [cx + Math.sin(a) * R, cy - Math.cos(a) * R];
    const [ix, iy] = [cx + Math.sin(a) * R * 0.72, cy - Math.cos(a) * R * 0.72];
    p.seg(ox, oy, ix, iy, C.cyan, 2.5);
    p.circle(ix, iy, 3.5);
    p.fill(C.cyan);
    p.text(`${L("VENT", "WIND")} ${sc.u.fSpd(wind.spd)}`, q.x + 12, q.y + q.h - 10, { col: C.cyan, size: 11, weight: 700 });
  }
  p.c.save();
  p.c.translate(cx, cy);
  p.craft("heli", Math.min(26, R * 0.32), X.holds?.place ? C.green : C.amber, "#000");
  p.c.restore();
  if (v > 0.05) {
    const [x, y] = [cx + (X.right / most) * R, cy - (X.ahead / most) * R];
    p.seg(cx, cy, x, y, C.magenta, 3);
    p.circle(x, y, 5);
    p.fill(C.magenta);
  }
  const held = X.holds?.place ? L("PLACE TENUE", "PLACE HELD") : slow(sc, v);
  p.text(held, q.x + q.w - 12, q.y + q.h - 10, { col: X.holds?.place ? C.green : C.white, size: 13, align: "right", weight: 700 });
  // (its parts, sideways and ahead: what the winchman calls)
  const say = (x: number, a: string, b: string) => (Math.abs(x) < 0.15 ? "" : `${x > 0 ? a : b} ${fmt(Math.abs(sc.u.spd(x)), 1)}`);
  const parts = [say(X.ahead, "▲", "▼"), say(X.right, "►", "◄")].filter(Boolean).join("  ");
  p.text(parts, q.x + q.w - 12, q.y + 20, { col: C.text, size: 12, align: "right", weight: 700 });
}

/** what hangs and what lies about, from above */
function under(p: Pen, q: Rect, sc: Scene, X: InstrumentHeli) {
  const hdg = Number.isFinite(sc.s.hdg) ? sc.s.hdg : 0;
  const at = X.line ? byNose(X.line.r[0]!, X.line.r[1]!, hdg) : null;
  const geo = sc.own?.geo;
  const lying = geo
    ? X.lying.flatMap((o) =>
        o
          ? [
              {
                name: o.name,
                at: byNose((o.lon - geo.lon) * D * 6_371_000 * Math.cos(geo.lat * D), (o.lat - geo.lat) * D * 6_371_000, hdg),
              },
            ]
          : [],
      )
    : [];
  const far = Math.max(at ? Math.hypot(...at) : 0, ...lying.map((o) => Math.hypot(...o.at)).filter((d) => d < 100), 4);
  const most = scaleFor(far * 1.05, [5, 10, 20, 50, 100]);
  const { cx, cy, R } = disc(p, q, L("SOUS L’APPAREIL", "BELOW"), 2, (k) => sc.u.fLen((most * k) / 2, most < 10 ? 1 : 0));
  p.c.save();
  p.c.translate(cx, cy);
  p.craft("heli", Math.min(26, R * 0.32), "#5f7886", "#000");
  p.c.restore();
  for (const o of lying) {
    if (Math.hypot(...o.at) > most) continue;
    const [x, y] = [cx + (o.at[0] / most) * R, cy - (o.at[1] / most) * R];
    p.round(x - 5, y - 5, 10, 10, 2);
    p.stroke(C.amber, 1.6);
    p.text(cargo(o.name), x + 9, y + 4, { col: C.amber, size: 10 });
  }
  if (at && X.line) {
    const [x, y] = [cx + (at[0] / most) * R, cy - (at[1] / most) * R];
    p.seg(cx, cy, x, y, C.white, 1.4, [4, 3]);
    p.circle(x, y, 6);
    p.fill(X.line.down ? C.green : C.magenta);
  }
  p.text(X.line ? cargo(X.line.kind) : L("RIEN DESSOUS", "NOTHING BELOW"), q.x + 12, q.y + q.h - 10, {
    col: X.line ? C.white : C.dim,
    size: 12,
    weight: 700,
  });
  if (X.line)
    p.text(`${L("BALANT", "SWING")} ${fmt(X.line.lean, 0)}°`, q.x + q.w - 12, q.y + q.h - 10, {
      col: X.line.lean > 30 ? C.red : X.line.lean > 15 ? C.amber : C.white,
      size: 12,
      align: "right",
      weight: 700,
    });
}

/** what hangs or lies, in words (heli/line.ts LOADS) */
export const cargo = (k: string) =>
  ({
    crate: L("CAISSE", "CRATE"),
    bucket: L("SEAU À EAU", "WATER BUCKET"),
    hook: L("CROCHET", "HOOK"),
    rescuer: L("SAUVETEUR", "RESCUER"),
    survivor: L("SAUVETEUR + PERSONNE", "RESCUER + PERSON"),
  })[k] ?? k.toUpperCase();

/** the cable from the side, down to the ground; the height */
function side(p: Pen, q: Rect, sc: Scene, X: InstrumentHeli) {
  p.panel(q, L("HAUTEUR · CÂBLE", "HEIGHT · CABLE"), 11);
  const high = X.radar ?? X.agl;
  const long = X.line ? Math.max(X.line.length, X.line.asked) : 0;
  const top = q.y + 52,
    ground = q.y + q.h - 34;
  const most = scaleFor(Math.max(high ?? 0, long) * 1.15 + 2, [10, 20, 50, 100, 200, 500, 1000, 3000]);
  const k = (ground - top) / most;
  p.c.fillStyle = "#3a2c16";
  p.c.fillRect(q.x + 1, ground, q.w - 2, 6);
  p.seg(q.x + 1, ground, q.x + q.w - 1, ground, C.amber, 1.5);
  const step = scaleFor(most / 5, [2, 5, 10, 20, 50, 100, 200, 500, 1000]);
  for (let m = step; m <= most; m += step) {
    p.seg(q.x + 8, ground - m * k, q.x + 16, ground - m * k, C.grid2);
    p.text(sc.u.fLen(m, 0), q.x + 20, ground - m * k + 3, { col: C.dim, size: 9 });
  }
  const cx = q.x + q.w * 0.58;
  const y = high === null ? top : ground - clamp(high, 0, most) * k;
  p.round(cx - 20, y - 12, 34, 13, 6);
  p.fill(C.amber);
  p.round(cx + 12, y - 9, 22, 4, 2);
  p.fill(C.amber);
  p.seg(cx - 34, y - 16, cx + 30, y - 16, C.amber, 2);
  if (X.line) {
    const hdg = Number.isFinite(sc.s.hdg) ? sc.s.hdg : 0;
    const [across] = byNose(X.line.r[0]!, X.line.r[1]!, hdg);
    const lx = clamp(cx + across * k, q.x + 14, q.x + q.w - 14),
      ly = Math.min(ground - 3, y - X.line.r[2]! * k);
    p.seg(cx, y, lx, ly, C.white, 1.6);
    p.circle(lx, ly, 5);
    p.fill(X.line.down ? C.green : C.magenta);
  }
  p.text(high === null ? "—" : sc.u.fLen(high, high < 30 ? 1 : 0), q.x + q.w - 12, q.y + 24, {
    col: high !== null && high < 5 && !X.onGround ? C.amber : C.white,
    size: 18,
    align: "right",
    weight: 700,
  });
  const vz = X.climb;
  if (Math.abs(vz) > 0.05)
    p.text(`${vz > 0 ? "▲" : "▼"} ${sc.u.fVs(Math.abs(vz))}`, q.x + q.w - 12, q.y + 42, {
      col: vz < -3 ? C.amber : C.text,
      size: 12,
      align: "right",
    });
  p.text(
    X.line
      ? `${sc.u.fLen(X.line.length, 1)}${Math.abs(X.line.asked - X.line.length) > 0.3 ? ` → ${sc.u.fLen(X.line.asked, 0)}` : ""}${X.line.down ? ` · ${L("AU SOL", "DOWN")}` : ""}`
      : L("câble rangé", "cable stowed"),
    q.x + 12,
    q.y + q.h - 10,
    { col: X.line ? C.white : C.dim, size: 12, weight: 700 },
  );
}

/** the exercise's step: which, what to do, how far, how long */
function lesson(p: Pen, q: Rect, sc: Scene, X: InstrumentHeli) {
  const T = X.task;
  if (!T) return;
  p.panel(q);
  const done = T.state === "done",
    lost = T.state === "lost" || T.state === "failed";
  p.text(Lp(T.title), q.x + 12, q.y + 18, { col: C.magenta, size: 12, weight: 700 });
  p.text(
    [`${T.step}/${T.steps}`, T.dist !== null && T.dist > 0 ? sc.u.fDist(T.dist) : "", dur(T.time)].filter(Boolean).join(" · "),
    q.x + q.w - 12,
    q.y + 18,
    { col: C.text, size: 11, align: "right", weight: 700 },
  );
  const say = done && T.marks !== null ? `${L("RÉUSSI", "DONE")} · ${fmt(T.marks)}/100` : lost ? L("MANQUÉ", "FAILED") : Lp(T.say);
  // (on two lines at most, cut between its words)
  const wide = Math.max(12, Math.floor((q.w - 24) / 7.4));
  const lines = [""];
  for (const w of say.split(" ")) {
    if (`${lines.at(-1)} ${w}`.length > wide && lines.at(-1)) lines.push(w);
    else lines[lines.length - 1] = `${lines.at(-1)} ${w}`.trim();
  }
  lines
    .slice(0, 2)
    .forEach((t, i) => p.text(t, q.x + 12, q.y + 38 + i * 17, { col: done ? C.green : lost ? C.red : C.white, size: 13, weight: 600 }));
}

export function drawHover(p: Pen, r: Rect, sc: Scene) {
  const X = sc.snap?.heli;
  if (!X)
    return p.text(L("En attente de l’hélicoptère…", "Waiting for the helicopter…"), r.x + r.w / 2, r.y + r.h / 2, {
      col: C.dim,
      size: 13,
      align: "center",
    });
  const g = 8;
  const top = X.task ? 78 : 0;
  if (X.task) lesson(p, { x: r.x + g, y: r.y + g, w: r.w - 2 * g, h: top - g }, sc, X);
  const q = { x: r.x + g, y: r.y + top + g, w: r.w - 2 * g, h: r.h - top - 2 * g };
  if (q.w > q.h * 1.15) {
    // (three abreast on a tablet lying down; the discs over the cable on a phone)
    const w = (q.w - 2 * g) / 3;
    drift(p, { ...q, w }, sc, X);
    under(p, { ...q, x: q.x + w + g, w }, sc, X);
    side(p, { ...q, x: q.x + 2 * (w + g), w }, sc, X);
  } else {
    const h = (q.h - g) * 0.46,
      w = (q.w - g) / 2;
    drift(p, { ...q, w, h }, sc, X);
    under(p, { ...q, x: q.x + w + g, w, h }, sc, X);
    side(p, { ...q, y: q.y + h + g, h: q.h - h - g }, sc, X);
  }
}
