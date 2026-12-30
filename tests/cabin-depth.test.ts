import { expect, test } from "bun:test";

// What one sits in is "at the eye" in the scene's distances, over 0: 0 is "nothing here" to all who read them (shore-lights.wgsl depthAt,
// lighthouse-beams.wgsl depthAt, layer-depth.wgsl, near-sea.wgsl sceneIn), and the near sea was drawn over the cabin (Sam, 30 Dec 2026).
// In the image: tests/e2e/near-cockpit.
test("the cabin's distance is over nothing, and the near sea knows it", async () => {
  const ship = await Bun.file("src/shaders/ship.wgsl").text(),
    sea = await Bun.file("src/shaders/near-sea.wgsl").text();
  const at = Number(/const CABIN_AT = ([\d.e-]+);/.exec(ship)?.[1]),
    near = Number(/const CABIN = ([\d.]+);/.exec(sea)?.[1]);
  const stand = /fn composeMot\([^{]*\{\s*if \([^)]*\)[^{]*\{ return (vec4f\([^;]*\));/.exec(ship)?.[1];
  expect(stand).toBe("vec4f(0.0, 0.0, 2.0, CABIN_AT)");
  // (a single float holds it, over its smallest normal one, whatever a unit is worth: 1 476 m a solar mass, to 1e11 of them)
  expect(at).toBeGreaterThan(1.2e-38);
  expect(at * 1476.625 * 1e11).toBeLessThan(near);
  expect(sea).toContain("!(d > 0.0 && d < CABIN)");
  expect(sea).toContain("if (a.w > 0.0 && a.w < CABIN) { return; }");
});
