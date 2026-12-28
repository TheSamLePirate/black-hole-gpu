// A pilot on foot (docs/PLAN-CREW-TOUS-APPAREILS.md L4): where he walks and where his craft waits — which way from where he looks, how far —;
// his crew calls him back aboard, never makes him walk (Sam: « tout sauf le manche »).
import { ok } from "../draw/gauges";
import { lines } from "../draw/guide";
import { C, D, deg360, fmt, type Pen, type Rect } from "../draw/kit";
import type { Scene } from "../draw/scene";
import { L, Lp } from "../lang";
import { type CraftPart, h } from "./host";

function walk(p: Pen, r: Rect, sc: Scene) {
  const F = sc.snap?.foot;
  if (!F) return void p.text(L("À BORD", "ABOARD"), r.x + r.w / 2, r.y + r.h / 2, { col: C.dim, size: 13, align: "center" });
  const cx = r.x + r.w / 2;
  const R = Math.max(50, Math.min(r.w / 2 - 40, (r.h - 120) / 2));
  const cy = r.y + 56 + R;
  const hdg = sc.snap?.geo?.heading ?? 0;
  p.circle(cx, cy, R);
  p.stroke("#2b4655", 1.6);
  p.circle(cx, cy, R / 2);
  p.stroke(C.grid2, 1, [3, 4]);
  // (the horizon's marks, his way up)
  for (let a = 0; a < 360; a += 30) {
    const t = a * D - hdg;
    const [s, c] = [Math.sin(t), -Math.cos(t)];
    p.seg(cx + s * R, cy + c * R, cx + s * (R - 8), cy + c * (R - 8), C.dim, 1.4);
    const name = { 0: "N", 90: "E", 180: "S", 270: L("O", "W") }[a];
    if (name)
      p.text(name, cx + s * (R + 14), cy + c * (R + 14) + 4, {
        col: name === "N" ? C.amber : C.text,
        size: 13,
        align: "center",
        weight: 800,
      });
  }
  p.text(`${String(Math.round(deg360(hdg)) % 360).padStart(3, "0")}°`, cx, r.y + 28, {
    col: C.white,
    size: 18,
    align: "center",
    weight: 800,
  });
  // him
  p.circle(cx, cy - 9, 5);
  p.fill(C.white);
  p.seg(cx, cy - 4, cx, cy + 8, C.white, 3);
  p.seg(cx, cy + 8, cx - 5, cy + 17, C.white, 3);
  p.seg(cx, cy + 8, cx + 5, cy + 17, C.white, 3);
  // his craft
  if (ok(F.rel)) {
    const t = F.rel * D;
    const [x, y] = [cx + Math.sin(t) * R * 0.78, cy - Math.cos(t) * R * 0.78];
    p.seg(cx + Math.sin(t) * 26, cy - Math.cos(t) * 26, x, y, C.magenta, 2, [6, 5]);
    p.circle(x, y, 9);
    p.fill(C.magenta);
  }
  const there = ok(F.dist) ? (F.dist < 1000 ? sc.u.fLen(F.dist, F.dist < 20 ? 1 : 0) : sc.u.fDist(F.dist)) : "—";
  p.text(`${F.craft} · ${there}`, cx, cy + R + 36, { col: F.no.fr ? C.magenta : C.green, size: 15, align: "center", weight: 800 });
  const say = F.no.fr ? Lp(F.no) : L("À la porte : il peut remonter à bord.", "At its door: he can get in.");
  lines(p, F.air ? L(`En l’air, à ${fmt(F.up, 1)} m`, `In the air, ${fmt(F.up, 1)} m up`) : say, r.w - 30, 12)
    .slice(0, 2)
    .forEach((l, i) => p.text(l, cx, cy + R + 54 + i * 16, { col: C.dim, size: 12, align: "center" }));
}

export const part: CraftPart = {
  views: { walk },
  panel(host, view) {
    if (view !== "walk" && view !== "map") return null;
    return {
      sig: `foot:${view}`,
      build() {
        const row = h("div", "mcp-sw");
        const b = host.act(L("Remonter à bord", "Back aboard"), "foot.board", {}, "foot-board");
        host.lit(b, () => !host.snap()?.foot?.no.fr);
        row.append(b, h("span", "muted small", L("À moins de 3 m de la porte.", "Within 3 m of the door.")));
        return [row];
      },
    };
  },
};
