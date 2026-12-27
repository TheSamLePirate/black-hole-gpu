// The Shuttle's head-up display (docs/PLAN-NAVETTE-HELICOPTERES.md, N9 — the Shuttle Crew Operations Manual, 2.7): the picture its two
// combiners show, focused at infinity — ship.wgsl fsHud reads it by the direction of the look, the same from either seat: its horizon on
// the horizon, its runway on the runway, its velocity vector where the craft goes. In the terminal area and the landing (major mode 305),
// and through the entry's end. Tangents of the angles from the craft's nose axis: HUD_SPAN either side of its centre.

import type { Ctx } from "../../a320/du/set";
import type { MedsData } from "./data";
import { gliding } from "../deck";
import { FONT } from "./meds";

/** The picture's half side (a tangent: 16.7°) and its centre under the nose axis (a tangent, 5°): ship.wgsl fsHud has the same. */
export const HUD_SPAN = 0.3;
export const HUD_DOWN = 0.0875;

const D = Math.PI / 180;
const FT = 0.3048;
const G = "#3dff6e";
type V3 = [number, number, number];

/** A direction (ahead along `hdg`, right of it, up — any length) seen from the craft: the tangents right and up of its nose axis; null: behind. */
export function hudPoint(d: Pick<MedsData, "pitch" | "roll" | "heading">, v: V3, hdg = d.heading): [number, number] | null {
  const a = (hdg - d.heading) * D;
  // (turned to the craft's heading, then its pitch, then its bank)
  const f0 = v[0] * Math.cos(a) - v[1] * Math.sin(a),
    r0 = v[0] * Math.sin(a) + v[1] * Math.cos(a);
  const p = d.pitch * D,
    b = d.roll * D;
  const f = f0 * Math.cos(p) + v[2] * Math.sin(p),
    u0 = -f0 * Math.sin(p) + v[2] * Math.cos(p);
  if (f <= 1e-3 * Math.hypot(...v)) return null;
  const r = r0 * Math.cos(b) - u0 * Math.sin(b),
    u = r0 * Math.sin(b) + u0 * Math.cos(b);
  return [r / f, u / f];
}
const px = (t: [number, number]): [number, number] => [512 + (t[0] / HUD_SPAN) * 512, 512 - ((t[1] + HUD_DOWN) / HUD_SPAN) * 512];

export class Hud {
  hz = 30;
  ready() {
    return true;
  }
  draw(x: Ctx, d: MedsData) {
    x.strokeStyle = x.fillStyle = G;
    x.lineWidth = 3;
    x.font = `bold 27px ${FONT}`;
    x.textBaseline = "middle";
    // (its switch on TEST: its frame, its axis, whatever the phase)
    if (d.hud.test) return this.test(x);
    if (!gliding(d.mode) || d.mach > 6 || !d.gpc.fly) return;
    // (« DCLT »: the runway taken off, then the horizon, its bars and the figures, then all but the nose's axis)
    const less = d.hud.less;
    const at = (elev: number, az: number, hdg = d.heading) =>
      hudPoint(d, [Math.cos(elev * D) * Math.cos(az * D), Math.cos(elev * D) * Math.sin(az * D), Math.sin(elev * D)], hdg);
    const path = (pts: ([number, number] | null)[], shut = false) => {
      x.beginPath();
      let on = false;
      for (const t of pts) {
        if (!t) {
          on = false;
          continue;
        }
        const [a, b] = px(t);
        if (on) x.lineTo(a, b);
        else x.moveTo(a, b);
        on = true;
      }
      if (shut) x.closePath();
      x.stroke();
    };
    // the horizon, the pitch's bars every 5° (dashed under it), about where the craft goes
    const gam = Math.asin(Math.min(Math.max(d.hdot / Math.max(d.vrel, 1), -1), 1)) / D;
    const drift = d.onGround ? 0 : ((d.track - d.heading + 540) % 360) - 180;
    if (less < 2) path([-14, -7, 0, 7, 14].map((a) => at(0, a)));
    for (let e = -35; e <= 35 && !d.onGround && less < 2; e += 5) {
      // (none on the wheels, none where the figures stand beside the velocity vector)
      if (!e || Math.abs(e - gam) > 13 || Math.abs(e - gam) < 1.1) continue;
      x.setLineDash(e < 0 ? [16, 10] : []);
      for (const s of [-1, 1]) {
        path([at(e, drift + s * 2.2), at(e, drift + s * 5)]);
        const t = at(e, drift + s * 5.9);
        if (t) {
          x.textAlign = "center";
          x.fillText(String(Math.abs(e)), ...px(t));
        }
      }
    }
    x.setLineDash([]);
    // the nose's axis: a cross
    const [bx, by] = px([0, 0]);
    x.beginPath();
    x.moveTo(bx - 14, by);
    x.lineTo(bx + 14, by);
    x.moveTo(bx, by - 14);
    x.lineTo(bx, by + 14);
    x.stroke();
    if (less > 2) return;
    // the runway: its outline, drawn on it — its far end, the Earth's curve
    if (d.site && d.along !== null && d.across !== null && !d.onGround && less < 1) {
      const h = (d.hRwy ?? d.h) * FT;
      const corner = (al: number, ac: number) => {
        const f = al - d.along! * FT,
          r = ac - d.across! * FT;
        return hudPoint(d, [f, r, -h - (f * f + r * r) / (2 * 6.371e6)], d.site!.hdg);
      };
      if (Math.hypot(d.along, d.across) * FT < 40e3)
        path([corner(0, -d.site.hw), corner(d.site.len, -d.site.hw), corner(d.site.len, d.site.hw), corner(0, d.site.hw)], true);
    }
    // where the craft goes: the velocity vector; the guidance's square: the path asked
    const v = d.onGround ? null : at(gam, drift);
    if (v) {
      const [a, b] = px(v);
      x.beginPath();
      x.arc(a, b, 15, 0, 2 * Math.PI);
      x.moveTo(a - 15, b);
      x.lineTo(a - 40, b);
      x.moveTo(a + 15, b);
      x.lineTo(a + 40, b);
      x.moveTo(a, b - 15);
      x.lineTo(a, b - 29);
      x.stroke();
      if (d.hRef !== null && d.auto) {
        const gy = b + Math.min(Math.max(((d.hRwy ?? d.h) - d.hRef) / 6, -110), 110);
        x.beginPath();
        x.moveTo(a, gy - 11);
        x.lineTo(a + 11, gy);
        x.lineTo(a, gy + 11);
        x.lineTo(a - 11, gy);
        x.closePath();
        x.stroke();
      }
      // the airspeed and the height beside it
      x.font = `bold 32px ${FONT}`;
      x.textAlign = "right";
      if (d.air && less < 2) x.fillText(String(Math.round(d.keas)), a - 62, b - 2);
      x.textAlign = "left";
      if (less < 2)
        x.fillText(
          d.ra !== null
            ? String(d.ra < 200 ? Math.round(d.ra) : Math.round(d.ra / 10) * 10)
            : `${(Math.round(d.h / 100) * 100).toFixed(0)}`,
          a + 62,
          b - 2,
        );
    } else {
      x.font = `bold 32px ${FONT}`;
      x.textAlign = "right";
      x.fillText(`${Math.round(d.vrel * 0.592484)} G`, 480, 560);
    }
    // the speed brake: its scale, its place above, its command under
    const sx = 402,
      sy = 838;
    x.beginPath();
    x.moveTo(sx, sy);
    x.lineTo(sx + 220, sy);
    for (let i = 0; i <= 4; i++) {
      x.moveTo(sx + i * 55, sy - 8);
      x.lineTo(sx + i * 55, sy + 8);
    }
    const q = sx + 2.2 * d.brake,
      c = sx + 2.2 * d.brakeCmd;
    x.moveTo(q, sy - 4);
    x.lineTo(q - 11, sy - 24);
    x.lineTo(q + 11, sy - 24);
    x.closePath();
    x.moveTo(c, sy + 4);
    x.lineTo(c - 11, sy + 24);
    x.lineTo(c + 11, sy + 24);
    x.closePath();
    x.stroke();
    // the guidance's phase, the gear
    x.font = `bold 28px ${FONT}`;
    x.textAlign = "center";
    const phase = d.onGround
      ? "ROLLOUT"
      : d.leg === "final"
        ? (d.profile || "OGS").toUpperCase()
        : d.leg === "cone"
          ? "HDG"
          : d.leg
            ? "ACQ"
            : d.mode === 304 || d.mode === 602
              ? "ENTRY"
              : "";
    x.fillText(d.auto ? phase : phase ? `${phase} · CSS` : "CSS", 512, 892);
    if (!d.onGround && d.gear > 0) x.fillText(d.gear > 0.99 ? "GR-DN" : "//GEAR//", 512, 930);
  }

  /** The test picture: its field's frame, the nose's axis, the angles every 5°. */
  private test(x: Ctx) {
    const step = Math.tan(5 * D);
    x.beginPath();
    for (let i = -2; i <= 2; i++) {
      const [a0, b0] = px([i * step, -2 * step - HUD_DOWN]),
        [a1, b1] = px([i * step, 2 * step - HUD_DOWN]);
      x.moveTo(a0, b0);
      x.lineTo(a1, b1);
      const [c0, d0] = px([-2 * step, i * step - HUD_DOWN]),
        [c1, d1] = px([2 * step, i * step - HUD_DOWN]);
      x.moveTo(c0, d0);
      x.lineTo(c1, d1);
    }
    x.stroke();
    x.textAlign = "center";
    x.fillText("HUD TEST", 512, 892);
  }
}
