import { expect, test } from "bun:test";
import { orderPath } from "../src/ui/crew-exec";
import { newPlan } from "../src/game/flightplan";

// The air fleet on the crew's map (docs/PLAN-CREW-COCKPIT.md CK4): each order's shape as the tablet draws it — an orbit's centre and
// radius, a hold's fix, a goto's point, a route's points (twelve at most), a field to land on; formation and follow: nothing drawn.

test("a fleet order's shape on the map", () => {
  expect(orderPath(null)).toEqual({});
  expect(orderPath({ kind: "form" })).toEqual({});
  expect(orderPath({ kind: "orbit", fix: { lat: 43.123456, lon: 6.1 }, radius: 4999.6, alt: 3000, spd: 200, dir: 1 })).toEqual({
    path: { kind: "orbit", pts: [[43.1235, 6.1]], r: 5000 },
  });
  expect(orderPath({ kind: "goto", to: { lat: 43, lon: 6 }, alt: 3000, spd: 200 }).path?.pts).toEqual([[43, 6]]);
  expect(orderPath({ kind: "hold", fix: { lat: 43, lon: 6 }, alt: 3000, spd: 200 }).path?.kind).toBe("hold");
  const plan = newPlan();
  plan.wps = Array.from({ length: 20 }, (_, i) => ({ name: `P${i}`, lat: 43 + i / 100, lon: 6 }));
  expect(orderPath({ kind: "route", plan }).path?.pts).toHaveLength(12);
  expect(orderPath({ kind: "land", field: { name: "LFTH", lat: 43.1, lon: 6.15, elev: 0, hdg: 0 } }).path?.pts).toEqual([[43.1, 6.15]]);
});
