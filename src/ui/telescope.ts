import { AU_M } from "../units";
import { fovToFocalMm } from "../camera/optics";
import { FONT, MONO } from "./hudkit";
// The telescope's optical overlay: reticle (open cross, Telrad 0.5°/2°/4° circles, minimal, or off),
// target disc, projected celestial North/East compass, angular scale bar, and optional A/B split hairline.
// Drawn on the 2D overlay canvas (and optionally composited into annotated eyepiece captures).

export type ReticleStyle = "cross" | "telrad" | "minimal" | "off";

/** An angle [°] the way astronomers write it: 2.5°, 1°12′, 12′30″, 8.2″. */
export function fmtAngle(deg: number): string {
  const a = Math.abs(deg);
  if (a >= 10) return `${a.toFixed(1)}°`;
  if (a >= 1) {
    const d = Math.floor(a),
      m = Math.round((a - d) * 60);
    return m === 60 ? `${d + 1}°` : m ? `${d}°${String(m).padStart(2, "0")}′` : `${d}°`;
  }
  const am = a * 60;
  if (am >= 1) {
    const m = Math.floor(am),
      sec = Math.round((am - m) * 60);
    return sec === 60 ? `${m + 1}′` : sec ? `${m}′${String(sec).padStart(2, "0")}″` : `${m}′`;
  }
  const as = a * 3600;
  return `${as >= 10 ? as.toFixed(0) : as.toFixed(1)}″`;
}

/** The 35 mm equivalent focal length [mm] of a vertical field of view [°] (a 24 mm high frame). */
export const focalLength = fovToFocalMm;

/** A distance [m] in its unit: m, km, AU, ly. */
export function fmtDistance(m: number): string {
  if (m < 1e4) return `${m.toFixed(0)} m`;
  if (m < 1e10)
    return `${Math.round(m / 1e3)
      .toLocaleString("en-US")
      .replace(/,/g, " ")} km`;
  if (m < 1e15) return `${(m / AU_M).toPrecision(3)} AU`;
  return `${(m / 9.4607e15).toPrecision(3)} ly`;
}

export interface TelescopeView {
  /** vertical field of view [°] */
  fov: number;
  /** the target: its name, angular radius [rad], distance [M] (optional for sidereal targets), where it is in the view (NDC, null: out of it) */
  target: { name: string; ang: number; dist?: number; ndc: [number, number] | null } | null;
  /** metres per M */
  mPerM: number;
  tracking: boolean;
  /** the spot meter on (the exposure set by the target's disc) */
  spot?: boolean;
  /** reticle style (default: "cross") */
  reticle?: ReticleStyle;
  /** show optical measurements: celestial N/E compass & angular scale bar (default: true) */
  showMeasures?: boolean;
  /** draw soft eyepiece field-stop vignette (default: true) */
  vignette?: boolean;
  /** night vision red palette */
  nightVision?: boolean;
  /** screen-space angle [rad] of celestial North from +X (clockwise in canvas Y-down), null if undefined */
  northAngleRad?: number | null;
  /** screen-space angle [rad] of celestial East from +X */
  eastAngleRad?: number | null;
  /** interactive A/B split curtain X [0..1], or < 0 if off */
  splitX?: number;
  /** survey label for split curtain / annotated export */
  surveyLabel?: string;
  /** credit line for annotated export */
  credit?: string;
  /** hide legacy top text banner when the AAA DOM eyepiece bar is visible */
  domHud?: boolean;
}

const SCALE_ARCSEC = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 18000, 36000];

/** Draws the telescope's optical overlay on a canvas of W × H device pixels (k: device pixels per CSS pixel). */
export function drawTelescope(ctx: CanvasRenderingContext2D, W: number, H: number, k: number, v: TelescopeView) {
  const cx = W / 2,
    cy = H / 2;
  const style: ReticleStyle = v.reticle ?? "cross";
  const nv = !!v.nightVision;
  const lineCol = nv ? "rgba(255, 82, 72, 0.58)" : "rgba(205, 232, 255, 0.52)";
  const accentCol = nv ? "rgba(255, 110, 90, 0.88)" : "rgba(255, 190, 110, 0.75)";
  const textCol = nv ? "rgba(255, 110, 95, 0.9)" : "rgba(220, 236, 255, 0.88)";

  ctx.save();

  // Soft eyepiece field-stop vignette (disabled in clean view or when user turns it off)
  if (v.vignette !== false) {
    const R = Math.hypot(W, H) / 2;
    const g = ctx.createRadialGradient(cx, cy, 0.65 * R, cx, cy, R);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(1, "rgba(0,0,0,0.38)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  const pxPerDeg = H / v.fov;
  const halfW = (W / H) * v.fov * 3600;
  const step = SCALE_ARCSEC.filter((a) => a <= 0.18 * halfW).at(-1) ?? SCALE_ARCSEC[0]!;
  const stepPx = (step / 3600) * pxPerDeg;

  if (style !== "off") {
    const disc =
      v.target?.ndc && Math.hypot(v.target.ndc[0] * (W / H), v.target.ndc[1]) < 0.05 ? ((v.target.ang * 180) / Math.PI) * pxPerDeg : 0;
    const gap = Math.max(Math.min(W, H) * 0.032, disc > 6 * k ? disc + 12 * k : 0);
    const arm = Math.min(gap + Math.min(W, H) * (style === "minimal" ? 0.055 : 0.135), Math.min(W, H) * 0.46);

    ctx.strokeStyle = lineCol;
    ctx.lineWidth = 1 * k;
    ctx.beginPath();

    if (style === "telrad") {
      // Classic Telrad finder bullseye: 0.5°, 2°, 4° apparent diameter rings (drawn when visible on screen)
      for (const diamDeg of [0.5, 2.0, 4.0]) {
        const radPx = (diamDeg / 2) * pxPerDeg;
        if (radPx > 4 * k && radPx < Math.max(W, H) * 0.75) {
          ctx.moveTo(cx + radPx, cy);
          ctx.arc(cx, cy, radPx, 0, 2 * Math.PI);
        }
      }
      // Subtle center crosshairs
      const cGap = 8 * k;
      const cArm = 24 * k;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        ctx.moveTo(cx + dx * cGap, cy + dy * cGap);
        ctx.lineTo(cx + dx * cArm, cy + dy * cArm);
      }
    } else {
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        ctx.moveTo(cx + dx * gap, cy + dy * gap);
        ctx.lineTo(cx + dx * arm, cy + dy * arm);
        if (style === "cross") {
          for (let t = stepPx; t <= arm + 0.5; t += stepPx) {
            if (t < gap) continue;
            const len = 4 * k;
            ctx.moveTo(cx + dx * t - dy * len, cy + dy * t - dx * len);
            ctx.lineTo(cx + dx * t + dy * len, cy + dy * t + dx * len);
          }
        }
      }
    }
    ctx.stroke();

    // Target apparent disc ring
    if (v.target?.ndc && v.target.ang > 0) {
      const [nx, ny] = v.target.ndc;
      const x = ((nx + 1) / 2) * W,
        y = ((1 - ny) / 2) * H;
      const r = ((v.target.ang * 180) / Math.PI) * pxPerDeg;
      if (r > 6 * k && r < 2 * Math.max(W, H)) {
        ctx.strokeStyle = accentCol;
        ctx.setLineDash([5 * k, 5 * k]);
        ctx.beginPath();
        ctx.arc(x, y, r + 5 * k, 0, 2 * Math.PI);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
  }

  // Optical measurements (independent of reticle style): Celestial N/E compass triad & angular scale bar
  if (v.showMeasures !== false) {
    // Projected Celestial North / East compass triad (top-left, clear of top bar and bottom ship card)
    if (v.northAngleRad != null && v.eastAngleRad != null) {
      const ox = 52 * k;
      const oy = 136 * k;
      const len = 24 * k;
      ctx.save();
      ctx.translate(ox, oy);
      // North arrow (accent)
      const nx = Math.cos(v.northAngleRad) * len;
      const ny = Math.sin(v.northAngleRad) * len;
      ctx.strokeStyle = accentCol;
      ctx.lineWidth = 1.5 * k;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(nx, ny);
      ctx.stroke();
      ctx.fillStyle = accentCol;
      ctx.font = `700 ${10 * k}px ${MONO}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("N", Math.cos(v.northAngleRad) * (len + 10 * k), Math.sin(v.northAngleRad) * (len + 10 * k));

      // East tick
      const ex = Math.cos(v.eastAngleRad) * (len * 0.78);
      const ey = Math.sin(v.eastAngleRad) * (len * 0.78);
      ctx.strokeStyle = lineCol;
      ctx.lineWidth = 1.2 * k;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(ex, ey);
      ctx.stroke();
      ctx.fillStyle = textCol;
      ctx.font = `600 ${9.5 * k}px ${MONO}`;
      ctx.fillText("E", Math.cos(v.eastAngleRad) * (len * 0.78 + 10 * k), Math.sin(v.eastAngleRad) * (len * 0.78 + 10 * k));

      // Pivot dot
      ctx.fillStyle = textCol;
      ctx.beginPath();
      ctx.arc(0, 0, 1.8 * k, 0, 2 * Math.PI);
      ctx.fill();
      ctx.restore();
    }

    // Angular scale bar (top-left next to compass, or under legacy banner)
    if (v.domHud) {
      const sx = 104 * k;
      const sy = 140 * k;
      const clampedStep = Math.min(stepPx, W * 0.22);
      ctx.strokeStyle = textCol;
      ctx.lineWidth = 1.4 * k;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + clampedStep, sy);
      ctx.moveTo(sx, sy - 4 * k);
      ctx.lineTo(sx, sy + 4 * k);
      ctx.moveTo(sx + clampedStep, sy - 4 * k);
      ctx.lineTo(sx + clampedStep, sy + 4 * k);
      ctx.stroke();
      ctx.fillStyle = textCol;
      ctx.font = `500 ${10.5 * k}px ${MONO}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.fillText(fmtAngle(step / 3600), sx + clampedStep / 2, sy - 6 * k);
    }
  }

  // Interactive A/B split curtain optical hairline
  if (v.splitX !== undefined && v.splitX >= 0 && v.splitX <= 1) {
    const x = v.splitX * W;
    ctx.strokeStyle = nv ? "rgba(255, 95, 80, 0.8)" : "rgba(255, 255, 255, 0.75)";
    ctx.lineWidth = 1.5 * k;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
    ctx.stroke();
  }

  // Legacy / annotated-export text header (omitted live when AAA DOM HUD is active)
  if (!v.domHud) {
    const f = focalLength(v.fov);
    const lens = `TELESCOPE · ${f >= 1e4 ? `${(f / 1e3).toFixed(f >= 1e5 ? 0 : 1)} m` : `${Math.round(f)} mm`} · ${fmtAngle(v.fov)} · ×${(f / 50).toPrecision(f / 50 >= 100 ? 3 : 2)}${v.spot ? " · SPOT" : ""}`;
    const lines = [lens];
    if (v.target) {
      const t = v.target;
      const parts = [t.name.toUpperCase()];
      if (t.ang > 0) parts.push(`⌀ ${fmtAngle((2 * t.ang * 180) / Math.PI)}`);
      if (t.dist && t.dist > 0) parts.push(fmtDistance(t.dist * v.mPerM));
      if (v.tracking) parts.push("TRACKING");
      lines.push(parts.join(" · "));
    }
    if (v.credit) lines.push(v.credit);
    ctx.font = `600 ${12 * k}px ${FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    const top = 62 * k;
    lines.forEach((l, i) => {
      const y = top + i * 17 * k;
      ctx.fillStyle = "rgba(0, 0, 0, 0.48)";
      const w = ctx.measureText(l).width + 16 * k;
      ctx.fillRect(cx - w / 2, y - 2 * k, w, 16 * k);
      ctx.fillStyle = i === 0 ? accentCol : textCol;
      ctx.fillText(l, cx, y);
    });
    const by = top + lines.length * 17 * k + 6 * k;
    ctx.strokeStyle = textCol;
    ctx.lineWidth = 1.5 * k;
    ctx.beginPath();
    ctx.moveTo(cx - stepPx / 2, by);
    ctx.lineTo(cx + stepPx / 2, by);
    ctx.moveTo(cx - stepPx / 2, by - 4 * k);
    ctx.lineTo(cx - stepPx / 2, by + 4 * k);
    ctx.moveTo(cx + stepPx / 2, by - 4 * k);
    ctx.lineTo(cx + stepPx / 2, by + 4 * k);
    ctx.stroke();
    ctx.fillStyle = textCol;
    ctx.font = `500 ${11 * k}px ${MONO}`;
    ctx.fillText(fmtAngle(step / 3600), cx, by + 7 * k);
  }

  ctx.restore();
}
