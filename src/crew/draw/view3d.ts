// A little useful 3D on the crew's tablet (docs/PLAN-CREW-COCKPIT.md CK6 — Sam: « on peut se permettre un peu de rendu 3D si besoin »,
// « sans la vue du jeu »): the pilot's craft at its attitude, the fleet about it, the approach chosen — its runway, its 3° slope, the
// relief under its final —, drawn in perspective on the canvas (no GPU, no tile, no mesh: lines, a few hundred segments) from an orbiting
// camera the finger turns and pinches. Three framings: ATTITUDE (close, the craft's own pitch and bank read in 3D), FORMATION (the
// members placed about it at their heights, their drop lines to the ground), APPROACH (from the side of the final: the slope, the craft
// on it or not). A local frame about the craft — east, north, up [m] — flat over these few tens of kilometres; heights as the snapshot
// gives them (over the sea).
import { C, type Pen, type Rect } from "./kit";
import type { Scene } from "./scene";
import type { MapFleetRow } from "./fleet";
import { L } from "../lang";

export type Frame3d = "attitude" | "formation" | "approach";
export interface Cam3d {
  frame: Frame3d;
  /** the orbit about the craft: its azimuth from behind [rad], its elevation [rad], its distance's factor */
  yaw: number;
  pitch: number;
  zoom: number;
}
export const defaultCam3d = (): Cam3d => ({ frame: "formation", yaw: 0.5, pitch: 0.35, zoom: 1 });

type V = [number, number, number];
const M_DEG = 111_320;

/** The craft's plan in its own frame (x right, y forward, z up) [m], `len` long: its fuselage, wings, tailplanes and fin as polygons. */
function craftPolys(len: number, airliner: boolean): V[][] {
  const k = len / 16;
  const s = (x: number, y: number, z = 0): V => [x * k, y * k, z * k];
  const span = airliner ? 17 : 5.5,
    root = airliner ? 2.5 : 4,
    tip = airliner ? -4 : -3;
  const w = airliner ? 0.9 : 0.8;
  return [
    // the fuselage, seen from above
    [s(0, 8), s(w, 5), s(w, -7.5), s(-w, -7.5), s(-w, 5)],
    // the wings
    [s(w, root), s(span, tip), s(span, tip - 1.2), s(w, tip - 2)],
    [s(-w, root), s(-span, tip), s(-span, tip - 1.2), s(-w, tip - 2)],
    // the tailplanes
    [s(w, -6), s(airliner ? 5 : 3, -8.2), s(airliner ? 5 : 3, -8.8), s(w, -8)],
    [s(-w, -6), s(airliner ? -5 : -3, -8.2), s(airliner ? -5 : -3, -8.8), s(-w, -8)],
    // the fin
    [s(0, -5.5), s(0, -8.5, airliner ? 5 : 3.5), s(0, -9, airliner ? 5 : 3.5), s(0, -8)],
  ];
}

/** A point of the craft's frame turned by its attitude (heading, pitch, bank [rad]) into east, north, up. */
function attitude(p: V, hdg: number, pitch: number, bank: number): V {
  // (bank about the forward axis, pitch about the right one, heading about the up one — x right, y forward, z up)
  const [x0, y0, z0] = p;
  const cb = Math.cos(bank),
    sb = Math.sin(bank);
  const x1 = x0 * cb + z0 * sb,
    z1 = -x0 * sb + z0 * cb;
  const cp = Math.cos(pitch),
    sp = Math.sin(pitch);
  const y2 = y0 * cp - z1 * sp,
    z2 = y0 * sp + z1 * cp;
  const ch = Math.cos(hdg),
    sh = Math.sin(hdg);
  return [x1 * ch + y2 * sh, -x1 * sh + y2 * ch, z2];
}

export interface Drawn3d {
  segs: number;
  ms: number;
}

/** The view drawn; what it cost (the segments drawn, the time [ms]). */
export function drawView3d(p: Pen, r: Rect, sc: Scene, cam: Cam3d, fleet: MapFleetRow[] | null): Drawn3d {
  const t0 = performance.now();
  const g = sc.own?.geo;
  const S = sc.s;
  const c = p.c;
  c.fillStyle = "#05090d";
  c.fillRect(r.x, r.y, r.w, r.h);
  if (!g || !Number.isFinite(S.alt)) {
    p.text(L("En attente de la position du pilote", "Waiting for the pilot's position"), r.x + r.w / 2, r.y + r.h / 2, {
      col: C.dim,
      size: 13,
      align: "center",
    });
    return { segs: 0, ms: performance.now() - t0 };
  }
  const cosl = Math.cos((g.lat * Math.PI) / 180);
  // (the approach seen from its side: the heights ×4, as a profile shows them — said on the view)
  const zx = cam.frame === "approach" ? 4 : 1;
  const enu = (lat: number, lon: number, h: number): V => [(lon - g.lon) * M_DEG * cosl, (lat - g.lat) * M_DEG, (h - S.alt) * zx];
  const A = sc.snap?.apprMap ?? null;
  const ground = (Number.isFinite(S.agl) ? -S.agl : A?.profile ? A.profile.elev - S.alt : -S.alt) * zx;
  // the camera: about the craft (or, for the approach, about the final's middle, from its side)
  const airliner = sc.snap?.fcu != null;
  const len = airliner ? 38 : 16;
  let target: V = [0, 0, 0];
  // (the formation framed to its members' spread: the farthest at 40 % of the view)
  const spread = Math.max(
    150,
    ...(fleet ?? [])
      .filter((m) => !m.you && m.alive && Number.isFinite(m.lat))
      .map((m) => Math.hypot(...enu(m.lat, m.lon, m.alt ?? S.alt))),
  );
  let dist = cam.frame === "attitude" ? len * 3.2 : cam.frame === "formation" ? spread * 2.6 : 16_000;
  let yaw = cam.yaw + (Number.isFinite(S.hdg) ? S.hdg : 0) + Math.PI;
  if (cam.frame === "approach" && A) {
    const thr = enu(A.thr.lat, A.thr.lon, A.profile?.elev ?? S.alt - (Number.isFinite(S.agl) ? S.agl : 0));
    const crs = (A.crs * Math.PI) / 180;
    // (the final's middle, 9 km out; looked at level from its right side)
    target = [thr[0] - Math.sin(crs) * 9000, thr[1] - Math.cos(crs) * 9000, thr[2] + 9000 * Math.tan((3 * Math.PI) / 180) * 0.5 * zx];
    yaw = cam.yaw + crs + Math.PI / 2;
    dist = 18_000;
  }
  dist /= cam.zoom;
  const ep = cam.pitch;
  const eye: V = [
    target[0] - Math.sin(yaw) * Math.cos(ep) * dist,
    target[1] - Math.cos(yaw) * Math.cos(ep) * dist,
    target[2] + Math.sin(ep) * dist,
  ];
  // the view's axes: forward to the target, right, up
  const f: V = [target[0] - eye[0], target[1] - eye[1], target[2] - eye[2]];
  const fl = Math.hypot(...f);
  f[0] /= fl;
  f[1] /= fl;
  f[2] /= fl;
  const rt: V = [f[1], -f[0], 0];
  const rl = Math.hypot(...rt) || 1;
  rt[0] /= rl;
  rt[1] /= rl;
  const up: V = [rt[1] * f[2] - rt[2] * f[1], rt[2] * f[0] - rt[0] * f[2], rt[0] * f[1] - rt[1] * f[0]];
  const foc = r.h / (2 * Math.tan((35 * Math.PI) / 180));
  const cx = r.x + r.w / 2,
    cy = r.y + r.h / 2;
  const near = dist * 0.02;
  const proj = (q: V): [number, number, number] | null => {
    const d: V = [q[0] - eye[0], q[1] - eye[1], q[2] - eye[2]];
    const z = d[0] * f[0] + d[1] * f[1] + d[2] * f[2];
    if (z < near) return null;
    return [cx + ((d[0] * rt[0] + d[1] * rt[1]) / z) * foc, cy - ((d[0] * up[0] + d[1] * up[1] + d[2] * up[2]) / z) * foc, z];
  };
  let segs = 0;
  const line = (a: V, b: V, col: string, w = 1, dash: number[] = []) => {
    const P = proj(a),
      Q = proj(b);
    if (!P || !Q) return;
    p.seg(P[0], P[1], Q[0], Q[1], col, w, dash);
    segs++;
  };
  const label = (q: V, s: string, col: string, dy = -10) => {
    const P = proj(q);
    if (P) p.text(s, P[0] + 8, P[1] + dy, { col, size: 11, weight: 700 });
  };
  // the ground: a grid about the target, its step to the framing
  const step = cam.frame === "attitude" ? 50 : cam.frame === "formation" ? 500 : 2000;
  const n = 12;
  const gx = Math.round(target[0] / step) * step,
    gy = Math.round(target[1] / step) * step;
  for (let i = -n; i <= n; i++) {
    line([gx + i * step, gy - n * step, ground], [gx + i * step, gy + n * step, ground], "#16323d");
    line([gx - n * step, gy + i * step, ground], [gx + n * step, gy + i * step, ground], "#16323d");
  }
  // the approach: the runway, the 3° slope out to 18 km, the relief under the final (every kilometre), its fixes
  if (A) {
    const crs = (A.crs * Math.PI) / 180;
    const e = A.profile?.elev ?? S.alt - (Number.isFinite(S.agl) ? S.agl : 0);
    const thr = enu(A.thr.lat, A.thr.lon, e);
    const out = (d: number, h: number): V => [thr[0] - Math.sin(crs) * d, thr[1] - Math.cos(crs) * d, h];
    const slope = Math.tan((3 * Math.PI) / 180) * zx;
    line(out(0, thr[2]), out(-3000, thr[2]), C.white, 4);
    line(out(0, thr[2]), out(18_000, thr[2] + 18_000 * slope), C.magenta, 2);
    for (let d = 3000; d <= 18_000; d += 3000) line(out(d, thr[2]), out(d, thr[2] + d * slope), `${C.magenta}55`, 1, [3, 4]);
    // (the relief under the final, out to the slope's 18 km)
    const G = (A.profile?.ground ?? []).slice(0, 19);
    for (let k = 1; k < G.length; k++)
      line(out((k - 1) * 1000, (G[k - 1]! - S.alt) * zx), out(k * 1000, (G[k]! - S.alt) * zx), C.amber, 1.5);
    label(out(0, thr[2]), `${A.field} ${A.rwy}`, C.white, 16);
  }
  const poly = (P: V[], col: string) => {
    const Q = P.map(proj);
    if (Q.some((x) => !x)) return;
    c.beginPath();
    Q.forEach((x, i) => (i ? c.lineTo(x![0], x![1]) : c.moveTo(x![0], x![1])));
    c.closePath();
    c.fillStyle = `${col}40`;
    c.fill();
    c.strokeStyle = col;
    c.lineWidth = 1.6;
    c.stroke();
    segs += P.length;
  };
  const hdg0 = Number.isFinite(S.hdg) ? S.hdg : 0;
  // the fleet: each member where it flies, its drop line to the ground, its name
  for (const m of fleet ?? []) {
    if (m.you || !m.alive || !Number.isFinite(m.lat)) continue;
    const q = enu(m.lat, m.lon, m.alt ?? S.alt);
    line(q, [q[0], q[1], ground], `${C.cyan}66`, 1, [4, 4]);
    // (the silhouettes enlarged with the framing's span, so they read: the spread's scale in FORMATION — the places stay true)
    const ms = cam.frame === "approach" ? 40 : cam.frame === "formation" ? Math.min(14, Math.max(1.5, spread / 120)) : 1;
    // (its heading: the formation's — the pilot's; the fleet's rows carry none)
    const mh = hdg0;
    for (const P of craftPolys(m.type === "a320" ? 38 : 16, m.type === "a320"))
      poly(
        P.map((v) => attitude(v, mh, 0, 0)).map((v): V => [q[0] + v[0] * ms, q[1] + v[1] * ms, q[2] + v[2] * ms]),
        C.cyan,
      );
    // (the names staggered: two members side by side, two lines)
    label(q, m.name, C.cyan, -10 - (m.k % 2) * 14);
  }
  // the pilot's craft at its attitude (enlarged away from the attitude framing, so it reads), its drop line, its velocity's way
  const big = cam.frame === "attitude" ? 1 : cam.frame === "formation" ? Math.min(14, Math.max(1.5, spread / 120)) : 40;
  const hdg = Number.isFinite(S.hdg) ? S.hdg : 0;
  const pit = Number.isFinite(S.pitch) ? S.pitch : 0;
  const bnk = Number.isFinite(S.bank) ? S.bank : 0;
  for (const P of craftPolys(len, airliner))
    poly(
      P.map((v) => attitude(v, hdg, pit, bnk)).map((v): V => [v[0] * big, v[1] * big, v[2] * big]),
      C.green,
    );
  // (in ATTITUDE, the horizon about the craft: a level ring at its height — the bank read against it)
  if (cam.frame === "attitude") {
    const R = len * 1.6;
    for (let i = 0; i < 48; i++) {
      const a0 = (i / 48) * 2 * Math.PI,
        a1 = ((i + 1) / 48) * 2 * Math.PI;
      line([Math.sin(a0) * R, Math.cos(a0) * R, 0], [Math.sin(a1) * R, Math.cos(a1) * R, 0], `${C.white}55`, 1);
    }
  }
  line([0, 0, 0], [0, 0, ground], `${C.green}77`, 1, [4, 4]);
  if (Number.isFinite(S.track) && Number.isFinite(S.fpa)) {
    const d = cam.frame === "attitude" ? len * 1.6 : dist * 0.15;
    line(
      [0, 0, 0],
      [Math.sin(S.track) * Math.cos(S.fpa) * d, Math.cos(S.track) * Math.cos(S.fpa) * d, Math.sin(S.fpa) * d],
      C.green,
      1,
      [6, 4],
    );
  }
  // the framing's words, the attitude's figures
  const D = 180 / Math.PI;
  p.text(
    `${{ attitude: L("ATTITUDE", "ATTITUDE"), formation: L("FORMATION", "FORMATION"), approach: L("APPROCHE", "APPROACH") }[cam.frame]}${
      cam.frame === "approach" ? (A ? L(" · hauteurs ×4", " · heights ×4") : L(" — aucune approche choisie", " — no approach chosen")) : ""
    }`,
    r.x + 14,
    r.y + 22,
    { col: C.cyan, size: 13, weight: 700 },
  );
  p.text(
    `${L("ASSIETTE", "PITCH")} ${(pit * D).toFixed(1)}° · ${L("INCLINAISON", "BANK")} ${(bnk * D).toFixed(0)}° · ${L("HAUTEUR", "AGL")} ${Number.isFinite(S.agl) ? sc.u.fAlt(S.agl) : "—"}`,
    r.x + 14,
    r.y + 42,
    { col: C.white, size: 11, weight: 600 },
  );
  return { segs, ms: performance.now() - t0 };
}
