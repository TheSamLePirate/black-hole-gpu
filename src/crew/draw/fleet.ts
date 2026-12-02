// The air fleet on the crew's map (docs/PLAN-CREW-COCKPIT.md CK4 — « flotte sur carte, ordres au doigt, plans de chaque membre »): each
// member's order drawn where it flies — a goto's line to its point, an orbit's circle, a hold's fix, a route's legs, the field it lands
// on — and the target the team gave it (a magenta line to it, its name). The members themselves are the map's tracks (wng:k), touched
// for their orders. Pure drawing: a projection in, the pen's strokes out.
import { C, type Pen } from "./kit";

/** A member as the pilot's crew-fleet says it (the fields drawn here). */
export interface MapFleetRow {
  k: number;
  name: string;
  type: string;
  you: boolean;
  alive: boolean;
  lat: number;
  lon: number;
  /** its height over the sea [m] */
  alt?: number;
  order: string;
  path?: { kind: string; pts: [number, number][]; r?: number };
  tgt?: { name: string; lat: number; lon: number };
}

/** The members' orders and targets on the map; `at` projects a place to the screen, `mpp` the metres a pixel spans there. */
export function drawFleet(p: Pen, list: MapFleetRow[], at: (lat: number, lon: number) => [number, number], mpp: number) {
  const g = p.c;
  for (const m of list) {
    if (m.you || !m.alive || !Number.isFinite(m.lat)) continue;
    const [x0, y0] = at(m.lat, m.lon);
    // (the member itself: a diamond, its name)
    p.c.beginPath();
    p.c.moveTo(x0, y0 - 7);
    p.c.lineTo(x0 + 6, y0);
    p.c.lineTo(x0, y0 + 7);
    p.c.lineTo(x0 - 6, y0);
    p.c.closePath();
    p.stroke(C.cyan, 2);
    p.text(m.name, x0 + 9, y0 + 14, { col: C.cyan, size: 10, weight: 700 });
    const P = m.path;
    if (P?.pts.length) {
      g.save();
      g.setLineDash([7, 6]);
      const col = C.cyan;
      const pts = P.pts.map(([la, lo]) => at(la, lo));
      // (a route: its legs from the member; a goto or a field: the line to it; an orbit: its circle; a hold: its fix)
      if (P.kind === "route" || P.kind === "goto" || P.kind === "land") {
        let [px, py] = [x0, y0];
        for (const [x, y] of pts) {
          p.seg(px, py, x, y, col, 1.6);
          [px, py] = [x, y];
        }
      }
      g.setLineDash([]);
      for (const [x, y] of pts) {
        p.circle(x, y, 5);
        p.stroke(col, 1.6);
      }
      if (P.kind === "orbit" && P.r) {
        const [x, y] = pts[0]!;
        p.circle(x, y, Math.max(6, P.r / mpp));
        p.stroke(`${col}aa`, 1.4);
      }
      const [lx, ly] = pts.at(-1)!;
      p.text(`${m.name} · ${m.order.toUpperCase()}`, lx + 9, ly - 8, { col, size: 10, weight: 700 });
      g.restore();
    }
    if (m.tgt) {
      const [x, y] = at(m.tgt.lat, m.tgt.lon);
      p.seg(x0, y0, x, y, C.magenta, 1.8);
      p.text(`→ ${m.tgt.name}`, (x0 + x) / 2 + 6, (y0 + y) / 2 - 6, { col: C.magenta, size: 10, weight: 700 });
    }
  }
}
