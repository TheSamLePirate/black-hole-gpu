import { dayU } from "../i18n";
import type { Vec3 } from "../physics";
import { radius, type Dneg } from "../wormhole";
import { solarBody, spinVector, poleOfDate } from "../system/solar";

import type { PoseKeys } from "../controls";
import { isCockpitScreenCaptured } from "../obc/screen-capture";
import { LANDING, type LandingFix, landingProfile } from "./landing-profile";

// (the final's profile, pure, in its own file — a worker bundles it)
export { LANDING, type LandingFix, type LandingSpec, landingProfile } from "./landing-profile";

export const POSE_KEYS: PoseKeys[] = ["anchor", "whL", "distance", "inclination", "azimuth", "yaw", "pitch", "roll"];

export const onAxesV = (A: [Vec3, Vec3, Vec3], v: Vec3): Vec3 => [
  A[0][0] * v[0] + A[1][0] * v[1] + A[2][0] * v[2],
  A[0][1] * v[0] + A[1][1] * v[1] + A[2][1] * v[2],
  A[0][2] * v[0] + A[1][2] * v[1] + A[2][2] * v[2],
];

/**
 * Free-flight keys, by physical position (KeyboardEvent.code) so that they are Z Q S D / A E / W X on
 * a French AZERTY keyboard and W A S D / Q E / Z X on QWERTY. They are reserved for flight: no other
 * shortcut uses them.
 */
export const FLIGHT_KEYS: Record<string, [number, number, number, number]> = {
  // [forward, right, up, roll]
  KeyW: [1, 0, 0, 0], // Z (AZERTY): forward
  KeyS: [-1, 0, 0, 0], // S: backward
  KeyA: [0, -1, 0, 0], // Q (AZERTY): left
  KeyD: [0, 1, 0, 0], // D: right
  KeyE: [0, 0, 1, 0], // E: up
  KeyQ: [0, 0, -1, 0], // A (AZERTY): down
  KeyZ: [0, 0, 0, 1], // W (AZERTY): roll left
  KeyX: [0, 0, 0, -1], // X: roll right
};

/** The telescope's narrowest field [°] (the tracer's rays in float32: ~10 ulps per pixel at 1080 p) */
export const TELE_MIN = 0.02;
export const MAX_RANGE = 1000; // M: how far free flight may take the camera
export const normalize = (a: Vec3): Vec3 => {
  const n = Math.hypot(...a);
  return [a[0] / n, a[1] / n, a[2] / n];
};
/** Rotation by `ang` [rad] about the z axis. */
export const rotZ = (v: Vec3, ang: number): Vec3 => [
  v[0] * Math.cos(ang) - v[1] * Math.sin(ang),
  v[0] * Math.sin(ang) + v[1] * Math.cos(ang),
  v[2],
];
/** Components c along the frame (e0, e1, e2) → Cartesian vector. */
export const add3 = (e0: Vec3, e1: Vec3, e2: Vec3, c: Vec3): Vec3 => [
  e0[0] * c[0] + e1[0] * c[1] + e2[0] * c[2],
  e0[1] * c[0] + e1[1] * c[1] + e2[1] * c[2],
  e0[2] * c[0] + e1[2] * c[1] + e2[2] * c[2],
];
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const lerpAngle = (a: number, b: number, k: number) => a + (((((b - a + 540) % 360) + 360) % 360) - 180) * k;
export const smoothstep = (x: number) => {
  const t = Math.min(Math.max(x, 0), 1);
  return t * t * (3 - 2 * t);
};

export function clamp(x: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, x));
}

/** b − a wrapped to (−180°, 180°]. */
export function angleDiff(a: number, b: number) {
  return ((((b - a + 180) % 360) + 360) % 360) - 180;
}

export function wrapDeg(d: number) {
  return ((((d + 360) % 720) + 720) % 720) - 360;
}

/** Is a key going into a text field, the open Linux OBC console, or a captured 3D cockpit screen? */
export function isTyping(e: KeyboardEvent) {
  if (isCockpitScreenCaptured()) return true;
  const t = e.target as HTMLElement | null;
  if (!t) return false;
  if (t.closest?.('[data-testid="obc-console"]')) return true;
  if (t.tagName === "INPUT") return !/^(range|checkbox|radio|color|button|submit|reset|file|image)$/.test((t as HTMLInputElement).type);
  return t.tagName === "SELECT" || t.tagName === "TEXTAREA" || t.isContentEditable;
}

/** A rep pose's distance from the mouth in the home frame */
export function homeOfPose(w: Dneg, p: { l: number; n: Vec3 }) {
  return { r: radius(w, p.l)[0] };
}

export const unitV = (a: Vec3): Vec3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
/**
 * A glider's climb angle down to the runway [rad]: the steep path (the Shuttle's ~18°) to the flare,
 * then the flare — the sink rate eased exponentially to a touchdown's ~1 m/s, its time constant set as it
 * starts from the sink it comes down with (≈ 0.4 g of pull: a steep fast final flares from ~500 m, a
 * slow one from ~50 m). `R.flareTau` keeps it; above twice its height again (a go-around), cleared.
 */
export function flareRef(R: { flareTau?: number }, agl: number, steep: number, sp: number, gam: number): number {
  const sink = -sp * Math.sin(gam);
  // (begun at tau × the sink: from a steep final's ~35 m/s some 230 m up — the pull-up within reach)
  const tau = R.flareTau ?? clamp(sink / 5, 4, 7);
  if (R.flareTau === undefined && agl <= Math.max(tau * sink, 40)) R.flareTau = tau;
  else if (R.flareTau !== undefined && agl > 2 * Math.max(tau * sink, 40) + 100) R.flareTau = undefined;
  if (R.flareTau === undefined) return steep;
  return Math.max(steep, -Math.asin(Math.min((0.8 + agl / R.flareTau) / Math.max(sp, 1), 0.5)));
}

/**
 * A jet's landing profile (the F-35's — P4: game/ils.ts): the ILS's straight 3° glideslope to its antenna 300 m past
 * the threshold, the last 14 m the flare's — the same shape as `landingProfile`'s, its arguments but `x` unread.
 */
export function jetProfile(x: number, _h = 0, _v = 0, _fixed?: LandingFix): ReturnType<typeof landingProfile> {
  const tg = Math.tan((3 * Math.PI) / 180);
  const h = Math.max((300 - x) * tg, 0);
  const fix = { go: 3 * (Math.PI / 180), lb: 0 };
  return { h, slope: h > 0 ? -tg : 0, phase: h <= 0 ? "rollout" : h < 14 ? "flare" : "inner", fix, freeze: true, aim: 300 };
}

/**
 * The height [m] the approach brings the craft to over the final's start, `start` m before the threshold:
 * on the steep slope's nominal angle through the corner — a final begun there flies its own profile (the
 * steep slope following the craft, 19° at most), not a dive onto it.
 */
export function finalGate(start = 12e3): number {
  return landingProfile(-start, 0, 200, { go: LANDING.goNom, lb: 3000 }).h;
}

/** A duration [s], briefly. */
export function fmtDur(s: number): string {
  if (!Number.isFinite(s)) return "—";
  if (s < 59.5) return `${s.toFixed(0)} s`;
  // (rounded first: 17 min 59.6 s is 18 min 0 s, not 17 min 60 s)
  if (s < 3599.5) {
    const r = Math.round(s);
    return `${Math.floor(r / 60)} min ${r % 60} s`;
  }
  if (s < 86400) {
    const m = Math.round(s / 60);
    return `${Math.floor(m / 60)} h ${m % 60} min`;
  }
  return `${(s / 86400).toFixed(1)} ${dayU()}`;
}

/** v turned by ang about the unit axis k (Rodrigues) */
export function rotateAbout(v: Vec3, k: Vec3, ang: number): Vec3 {
  const c = Math.cos(ang),
    s = Math.sin(ang);
  const kv = k[0] * v[0] + k[1] * v[1] + k[2] * v[2];
  const x: Vec3 = [k[1] * v[2] - k[2] * v[1], k[2] * v[0] - k[0] * v[2], k[0] * v[1] - k[1] * v[0]];
  return [v[0] * c + x[0] * s + k[0] * kv * (1 - c), v[1] * c + x[1] * s + k[1] * kv * (1 - c), v[2] * c + x[2] * s + k[2] * kv * (1 - c)];
}
/** A body's spin vector — at a date `t` [M] along its pole of the date (the frame the sites and the ground turn in:
 *  PLAN-VAISSEAUX X1f), without one the J2000 pole's. */
export const spinAxis = (id: string, t?: number): Vec3 => {
  const b = solarBody(id)!;
  const w = spinVector(b);
  if (t === undefined) return w;
  const N = poleOfDate(b, t);
  const k = Math.hypot(...w);
  return [N[0] * k, N[1] * k, N[2] * k];
};
export const spinRate = (id: string) => Math.hypot(...spinVector(solarBody(id)!));

/** A look's yaw kept in (−180°, 180°]: turning past behind goes on round, no stop. */
export function wrapYaw(y: number): number {
  const w = ((((y + 180) % 360) + 360) % 360) - 180;
  return w === -180 ? 180 : w;
}
