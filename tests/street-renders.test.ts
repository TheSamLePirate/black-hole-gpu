import { expect, test } from "bun:test";
import { buildingLeaves } from "../src/system/building-mesh-prep";
import { district, planBuilding, type Region, RoofMaterial, renderColour, WallMaterial } from "../src/system/roofs";

// (PLAN-BEAUTE-BUDGET-CONSTANT B5) the walls no data name the colour of: their district's renders.

test("a district's value is smooth and the same from any cell that reads it", () => {
  let most = 0;
  for (let k = 0; k < 4000; k++) {
    const a = district(43.6 + k * 1e-5, 1.44),
      b = district(43.6 + (k + 1) * 1e-5, 1.44);
    expect(a).toBeGreaterThanOrEqual(0);
    expect(a).toBeLessThanOrEqual(1);
    most = Math.max(most, Math.abs(a - b));
  }
  // (a metre: never a seam between two houses of a street)
  expect(most).toBeLessThan(0.006);
  expect(district(48.86, 2.34)).toBe(district(48.86, 2.34));
});

test("a street shares its dominant render, with houses of their own among it", () => {
  const key = (region: Region, s: number, d: number) => {
    const c = renderColour(region, s, d);
    return (c[2] / c[1]).toFixed(2);
  };
  for (const region of ["paris", "france-north", "france-south", "alpine", "mediterranean"] as Region[]) {
    const seen = new Map<string, number>();
    for (let i = 0; i < 1000; i++) {
      const k = key(region, (i * 0.61803) % 1, 0.5);
      seen.set(k, (seen.get(k) ?? 0) + 1);
    }
    const most = Math.max(...seen.values()) / 1000;
    expect(most).toBeGreaterThan(0.38);
    expect(most).toBeLessThan(0.75);
    expect(seen.size).toBeGreaterThanOrEqual(4);
  }
  // (another district, another dominant one)
  const main = (d: number) => {
    const seen = new Map<string, number>();
    for (let i = 0; i < 1000; i++) {
      const k = key("france-south", (i * 0.61803) % 1, d);
      seen.set(k, (seen.get(k) ?? 0) + 1);
    }
    return [...seen].sort((a, b) => b[1] - a[1])[0]![0];
  };
  expect(new Set([0.2, 0.4, 0.6, 0.8].map(main)).size).toBeGreaterThanOrEqual(3);
});

test("a render stays a wall's: neither black, nor over fresh plaster, nor a painted primary; Paris without ochre", () => {
  for (const region of ["paris", "france-north", "france-south", "alpine"] as Region[])
    for (let i = 0; i < 400; i++) {
      const c = renderColour(region, (i * 0.7549) % 1, (i * 0.3247) % 1);
      const y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
      expect(y).toBeGreaterThan(0.28);
      expect(Math.max(...c)).toBeLessThanOrEqual(0.65);
      if (region === "paris") expect(c[2] / c[0]).toBeGreaterThan(0.68);
    }
});

test("a wall whose material or colour the data give keeps them", () => {
  const plans = planBuilding({
    rings: [
      [
        [0, 0],
        [12, 0],
        [12, 10],
        [0, 10],
      ],
    ],
    party: undefined,
    height: 9,
    top: false,
    roof: 2,
    storeys: 3,
    roofMat: RoofMaterial.Tiles,
    wallMat: WallMaterial.Brick,
    usage: "Résidentiel",
    nature: undefined,
    light: false,
    region: "france-south",
    seed: 0.4,
  } as Parameters<typeof planBuilding>[0]);
  const wall = (a: { wallMat: WallMaterial; colour?: string }, at: [number, number]) =>
    buildingLeaves({
      plans,
      a,
      region: "france-south",
      seed: 0.4,
      at,
      floor: 0,
      bottom: -1,
      mesh: [],
      stacks: () => false,
    }).prims[0]!.data.slice(8, 11);
  const here: [number, number] = [43.6, 1.44],
    there: [number, number] = [43.63, 1.47];
  expect(wall({ wallMat: WallMaterial.Brick }, here)).toEqual(wall({ wallMat: WallMaterial.Brick }, there));
  expect(wall({ wallMat: WallMaterial.Render, colour: "#d8c9a8" }, here)).toEqual(
    wall({ wallMat: WallMaterial.Render, colour: "#d8c9a8" }, there),
  );
});
