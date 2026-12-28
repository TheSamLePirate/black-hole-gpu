// A helicopter's head-up display (docs/PLAN-NAVETTE-HELICOPTERES.md, H9), over the symbology's horizon and heading: what its pilot needs and no
// more — the speed on the left with the power it takes, the height over the ground on the right with the climb; slow or low, the way it
// drifts, seen from above, and whether its place is held; on top what holds it and where it goes; what its protections do; on the ground,
// what to press. Before it a helicopter was shown a spacecraft's: an orbit, a planet for a target, a burn's directions. Drawn only.

import type { CameraController } from "../../controls";
import { t, tf } from "../../i18n";
import type { Units } from "../unitsys";
import { blinkOn } from "../clock";

export type HeliInfo = NonNullable<ReturnType<CameraController["heliNow"]>>;
type Text = (t: string, x: number, y: number, col: string, size: number, align?: CanvasTextAlign, mono?: boolean) => void;
type Stroke = (draw: () => void, col: string, lw: number, dash?: number[]) => void;

const RGB = "150, 232, 255";
const C = (a: number) => `rgba(${RGB}, ${a})`;
const GREEN = "#78ffaa",
  AMBER = "#ffc85a",
  RED = "#ff5a46";
/** under this speed [m/s], or this height [m], the drift seen from above */
export const SCOPE = { speed: 17, low: 25, rings: [2, 5, 10, 20] } as const;
/** a touch it bears well, one it bears [m/s] (the skids: 6 at the most) */
const SINK = { good: 2.5, most: 4.5 } as const;

export const HELP_NAME = { gtc: "HOVER HELD", att: "ATTITUDE HELD", sas: "DAMPED", off: "BARE" } as const;

/** Its power: the torque against the limit it is given, the share of it, its colour. */
export const powerOf = (h: Pick<HeliInfo, "over">) => ({
  share: Math.max(h.over, 0),
  col: h.over > 1.04 ? RED : h.over > 0.9 ? AMBER : GREEN,
});
/** The line that says what flies it: where it goes, round what, down by itself, or its help and what is held. */
export function flownBy(h: HeliInfo, u: Units): { text: string; sub: string } {
  if (h.fall && !h.onGround)
    return {
      text: t("AUTOROTATION: IT FLIES ITSELF DOWN"),
      sub:
        h.fall === "glide"
          ? t("The stick turns it: towards a clear field")
          : h.fall === "flare"
            ? t("The flare: its speed into the rotor")
            : t("Down onto its skids"),
    };
  if (h.go) {
    const v = Math.hypot(h.ahead, h.right);
    const s = h.go.dist / Math.max(v, 3);
    const phase = {
      climb: t("climbing"),
      cruise: t("on its way"),
      slow: t("slowing down"),
      over: t("over it"),
      down: t("coming down"),
      done: "",
    }[h.go.phase];
    const eta = h.go.dist > 200 && h.go.phase === "cruise" ? ` · ${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}` : "";
    return { text: `▸ ${h.go.name.toUpperCase()}`, sub: `${u.fLen(h.go.dist)} · ${phase}${eta}` };
  }
  if (h.tour) return { text: tf("ROUND {0}", (h.tour.name || t("this place")).toUpperCase()), sub: u.fLen(h.tour.dist) };
  const A = h.ap;
  const held = [
    A?.hdg != null && tf("HDG {0}°", String(Math.round(A.hdg) % 360).padStart(3, "0")),
    A?.ias != null && u.fSpd(A.ias),
    A?.alt != null && tf("ALT {0}", u.fAlt(A.alt)),
    A?.vs != null && `${A.vs >= 0 ? "+" : "−"}${u.fVs(Math.abs(A.vs))}`,
    A?.crht != null && tf("GROUND +{0}", u.fAlt(A.crht)),
  ].filter(Boolean) as string[];
  const place = h.holds.place ? t("place held") : h.holds.height ? t("height held") : "";
  // (« hover held » at its speed is what the stick let go keeps: that speed)
  const moving = h.mode === "gtc" && !h.onGround && Math.hypot(h.ahead, h.right) > 5;
  return { text: moving ? t("SPEED HELD") : t(HELP_NAME[h.mode]), sub: held.length ? held.join("   ") : h.mode === "gtc" ? place : "" };
}
/** What to press now, on the ground: nothing once it flies. */
export const coach = (h: HeliInfo) =>
  h.lost
    ? t("⇧X sets it down again where it took off.")
    : h.waits
      ? t("The helicopter waits for the ground to load")
      : h.onGround
        ? h.engines.some(Boolean)
          ? t("↑ or U: take off · Tab: everything it can do")
          : t("Its engines are off: Tab, Engines & systems")
        : "";

export function drawHeliHud(
  o: { ctx: CanvasRenderingContext2D; W: number; H: number; dpr: number; compact: boolean; top: number },
  h: HeliInfo,
  u: Units,
  /** its height over the sea [m] */
  alt: number,
  stroke: Stroke,
  text: Text,
) {
  const { ctx, W, H, dpr } = o;
  const cx = W / 2,
    cy = H / 2;
  const off = Math.min(W * 0.27, 300 * dpr);
  const box = (x: number, y: number, w: number, tall: number, s: string, name: string, col = "#ffffff") => {
    ctx.fillStyle = "rgba(4, 12, 20, 0.62)";
    ctx.fillRect(x - w / 2, y - tall / 2, w, tall);
    stroke(() => ctx.rect(x - w / 2, y - tall / 2, w, tall), C(0.7), 1.2);
    text(s, x, y + dpr, col, 19, "center", true);
    text(name, x, y - tall / 2 - 10 * dpr, C(0.85), 11, "center", true);
  };
  const v = Math.hypot(h.ahead, h.right);
  const radar = Math.max(h.radar, 0);
  const wd = 104 * dpr,
    tall = 34 * dpr;

  // ---- the speed over the ground, the power it takes, its rotor's turns
  const lx = cx - off;
  box(lx, cy, wd, tall, u.fSpd(v), t("SPEED"));
  const P = powerOf(h);
  const py = cy + 34 * dpr;
  ctx.fillStyle = "rgba(4, 12, 20, 0.55)";
  ctx.fillRect(lx - wd / 2, py, wd, 9 * dpr);
  ctx.fillStyle = P.col;
  ctx.fillRect(lx - wd / 2, py, (wd * Math.min(P.share, 1.2)) / 1.2, 9 * dpr);
  // (its limit)
  stroke(
    () => {
      const x = lx - wd / 2 + wd / 1.2;
      ctx.moveTo(x, py - 3 * dpr);
      ctx.lineTo(x, py + 12 * dpr);
    },
    "#ffffff",
    1.4,
  );
  text(tf("POWER {0} %", Math.round(P.share * 100)), lx - wd / 2, py + 22 * dpr, P.col === GREEN ? C(0.95) : P.col, 12, "left", true);
  const slow = !h.onGround && (h.nr < 0.94 || h.nr > 1.08);
  if (!o.compact || slow)
    text(tf("ROTOR {0} %", Math.round(h.nr * 100)), lx - wd / 2, py + 39 * dpr, slow ? RED : C(0.8), 12, "left", true);

  // ---- the height over the ground, the climb, the height over the sea
  const rx = cx + off;
  const falls = -h.climb;
  // (near the ground: whether its skids will bear it)
  const near = !h.onGround && radar < 20 && falls > 0.3;
  const sink = near ? (falls < SINK.good ? GREEN : falls < SINK.most ? AMBER : RED) : "#ffffff";
  box(rx, cy, wd, tall, Number.isFinite(radar) ? u.fAlt(radar) : "—", t("OVER THE GROUND"), sink);
  text(
    `${h.climb >= 0.05 ? "▲" : h.climb <= -0.05 ? "▼" : "·"} ${u.fVs(Math.abs(h.climb))}`,
    rx - wd / 2,
    py + 4 * dpr,
    near ? sink : C(0.95),
    13,
    "left",
    true,
  );
  text(tf("ALT {0}", u.fAlt(alt)), rx - wd / 2, py + 22 * dpr, C(0.8), 12, "left", true);

  // ---- slow, or low: its drift from above, its nose up the screen
  if (!h.onGround && (v < SCOPE.speed || radar < SCOPE.low)) {
    const R = 44 * dpr,
      sy = o.compact ? H - 92 * dpr : H - 118 * dpr;
    const full = SCOPE.rings.find((k) => k >= v * 1.15) ?? SCOPE.rings[SCOPE.rings.length - 1]!;
    ctx.fillStyle = "rgba(4, 12, 20, 0.5)";
    ctx.beginPath();
    ctx.arc(cx, sy, R + 5 * dpr, 0, 2 * Math.PI);
    ctx.fill();
    stroke(
      () => {
        ctx.arc(cx, sy, R, 0, 2 * Math.PI);
        ctx.moveTo(cx + R / 2, sy);
        ctx.arc(cx, sy, R / 2, 0, 2 * Math.PI);
        // (its nose)
        ctx.moveTo(cx, sy - R);
        ctx.lineTo(cx, sy - R - 7 * dpr);
      },
      C(0.5),
      1,
    );
    const k = (R / full) * Math.min(1, full / Math.max(v, 1e-6));
    const [dx, dy] = [h.right * k, -h.ahead * k];
    const col = h.holds.place ? GREEN : v < 1 ? GREEN : v < 5 ? C(1) : AMBER;
    if (v > 0.15)
      stroke(
        () => {
          ctx.moveTo(cx, sy);
          ctx.lineTo(cx + dx, sy + dy);
        },
        col,
        2.2,
      );
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(cx + dx, sy + dy, 4 * dpr, 0, 2 * Math.PI);
    ctx.fill();
    text(h.holds.place ? t("PLACE HELD") : tf("DRIFT {0}", u.fSpd(v)), cx, sy + R + 16 * dpr, col, 12, "center", true);
  }

  // ---- on top: what flies it, where to
  const F = flownBy(h, u);
  const ty = o.top + (o.compact ? 26 : 96) * dpr;
  const falling = !!h.fall && !h.onGround;
  const going = !!(h.go || h.tour || falling);
  text(
    F.text,
    cx,
    ty,
    falling ? AMBER : going ? "#ff8fe6" : h.mode === "gtc" ? GREEN : h.mode === "off" ? AMBER : C(1),
    14,
    "center",
    true,
  );
  if (F.sub) text(F.sub, cx, ty + 19 * dpr, going ? "#ffffff" : C(0.95), 13, "center", true);
  // (its protections at work)
  if (h.shield && blinkOn()) text(t("GROUND AHEAD: IT CLIMBS BY ITSELF"), cx, ty + 42 * dpr, AMBER, 14, "center", true);

  const c = coach(h);
  if (c) text(c, cx, H - (o.compact ? 60 : 96) * dpr, "#ffffff", 15, "center");
}
