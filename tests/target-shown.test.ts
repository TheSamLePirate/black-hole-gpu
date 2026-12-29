import { expect, test } from "bun:test";
import { targetShown } from "../src/targeting";
import { VESSEL_IDS } from "../src/vessels";

// The camera's target beside the view's name and over the view (the guides' findings, 29 Dec 2026: « Saturne » over Chamonix).
test("a planet is named only where one goes to it: a spacecraft, the free camera, a view locked on it", () => {
  const s = { ship: true, lookAt: false, target: "saturn" };
  expect(VESSEL_IDS.filter((vessel) => targetShown({ ...s, vessel })).sort()).toEqual(["endurance", "lander", "ranger", "shuttle"]);
  expect(targetShown({ ...s, vessel: "h145", ship: false })).toBe(true);
  expect(targetShown({ ...s, vessel: "h145", lookAt: true })).toBe(true);
  // (another craft: always worth its name)
  expect(targetShown({ ...s, vessel: "f35", target: "net:2" })).toBe(true);
  // (but a probe out by the Lagrange points: no helicopter goes there)
  expect(targetShown({ ...s, vessel: "h145", target: "jwst" })).toBe(false);
  expect(targetShown({ ...s, vessel: "lander", target: "jwst" })).toBe(true);
});
