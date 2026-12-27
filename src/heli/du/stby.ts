// The H145's standby instrument (docs/PLAN-NAVETTE-HELICOPTERES.md, H4): the attitude, the airspeed, the altitude by itself, on its own battery.

import type { Ctx } from "../../a320/du/set";
import type { HeliDuData } from "./data";
import { box, C, clipped, D, line, poly, tape, text, window } from "./draw";

export function drawStby(x: Ctx, d: HeliDuData) {
  const M = 512;
  const P = 17;
  clipped(x, 0, 0, 1024, 1024, () => {
    x.save();
    x.translate(M, M);
    x.rotate(-d.roll * D);
    const y = d.pitch * P;
    box(x, -1500, -2400 + y, 3000, 2400, C.sky);
    box(x, -1500, y, 3000, 2400, C.ground);
    line(x, C.white, 6, -1500, y, 1500, y);
    for (let p = -60; p <= 60; p += 5) {
      const q = y - p * P;
      if (p === 0 || Math.abs(q) > 300) continue;
      const w = p % 10 ? 50 : 110;
      line(x, C.white, 5, -w, q, w, q);
      if (p % 10 === 0) for (const s of [-1, 1]) text(x, String(Math.abs(p)), s * (w + 40), q, 44);
    }
    poly(x, C.white, null, 0, -376, -24, -334, 24, -334);
    x.restore();
    for (const a of [-60, -30, -20, -10, 0, 10, 20, 30, 60]) {
      const [s, c] = [Math.sin(a * D), -Math.cos(a * D)];
      const l = a % 30 ? 28 : 48;
      line(x, C.white, 6, M + s * 380, M + c * 380, M + s * (380 + l), M + c * (380 + l));
    }
    for (const s of [-1, 1]) line(x, C.yellow, 14, M + s * 70, M, M + s * 220, M);
    x.fillStyle = C.yellow;
    x.fillRect(M - 9, M - 9, 18, 18);
    x.save();
    x.scale(2, 2);
    tape(x, { x: 0, y: 40, w: 92, h: 432, v: d.ias, step: 10, every: 20, k: 3.4, say: (v) => (v < 0 ? "" : String(Math.round(v))) });
    tape(x, { x: 402, y: 40, w: 110, h: 432, v: d.alt, step: 100, every: 500, k: 0.24, right: true });
    window(x, 0, 256, 92, 56, String(Math.round(d.ias)), 40);
    window(x, 402, 256, 110, 56, String(Math.round(d.alt / 10) * 10), 36);
    text(x, Math.round(d.baro) === 1013 ? "STD" : String(Math.round(d.baro)), 256, 482, 36, C.cyan);
    x.restore();
  });
}
