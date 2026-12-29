import { expect, test } from "bun:test";
import { parseA320 } from "../src/a320/rig";
import { parseF35 } from "../src/f35/model";
import { GEARS } from "../src/gear";
import { gearMesh } from "../src/gear-mesh";
import { standing } from "../src/heli/flight";
import { MACHINES } from "../src/heli/machines";
import { VESSEL_IDS, VESSELS, type VesselId } from "../src/vessels";

// Every craft that lands touches the ground it stands on: its own drawn mesh's lowest point, its gear down, against the height the flight
// holds it at when it is set down (gear.ts GEARS, heli/flight.ts standing). The Lander stood 6 m over its shadow until 29 Dec 2026, on legs
// the physics had and nobody drew; the Ranger 4 m too high before it.

const buf = async (f: string) => {
  const u = Bun.gunzipSync(await Bun.file(`${import.meta.dir}/../assets/${f}`).bytes());
  return u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer;
};
const low = (v: Float32Array, stride: number) => {
  let y = Infinity;
  for (let i = 1; i < v.length; i += stride) y = Math.min(y, v[i]!);
  return y;
};
/** (the spacecraft's: magic, version, counts, bounds — the lowest y the header's second figure) */
const bounds = async (f: string) => new Float32Array(await buf(f), 16, 6)[1]!;

/** the lowest point drawn, the gear down [m, ship frame] */
const LOWEST: Partial<Record<VesselId, () => Promise<number>>> = {
  ranger: async () => gearMesh().lo[1]!,
  lander: () => bounds("lander/lander.bin"),
  f35: async () => low(parseF35(await buf("f35/f35.bin")).verts, 10),
  a320: async () => low(parseA320(await buf("a320/a320.bin")).verts, 10),
  shuttle: async () => low(parseA320(await buf("shuttle/orbiter.bin"), "SHTL").verts, 10),
  h145: async () => low(parseA320(await buf("h145/h145.bin")).verts, 10),
  ec130: async () => low(parseA320(await buf("ec130/ec130.bin")).verts, 10),
};
/** the ground under a craft set down [m, ship frame] */
const ground = (id: VesselId) => {
  if (id === "h145" || id === "ec130") return VESSELS[id].com[1] - standing(MACHINES[id]);
  return -GEARS[id]!.height;
};
/** a tyre, an oleo or a skid takes this much at rest; none may hang this far over the ground [m] */
const SINKS = 0.16;
const HANGS = 0.03;
const off = (lowest: number, g: number) => (lowest - g > HANGS ? "floats" : g - lowest > SINKS ? "sunk" : null);

test("every craft that lands is in the table: a new one brings its mesh", () => {
  const lands = VESSEL_IDS.filter((id) => (VESSELS[id].lands || id === "h145" || id === "ec130") && id !== "drone");
  expect(lands.filter((id) => !LOWEST[id])).toEqual([]);
});

for (const id of Object.keys(LOWEST) as VesselId[])
  test(`the ${VESSELS[id].name} set down touches the ground`, async () => {
    const y = await LOWEST[id]!();
    console.log(`  ${id}: lowest ${y.toFixed(3)} m, ground ${ground(id).toFixed(3)} m`);
    expect(off(y, ground(id))).toBeNull();
  });

test("witness: the Lander on its old 6 m legs is seen floating", async () => {
  expect(off(await LOWEST.lander!(), -6)).toBe("floats");
});

test("the Lander's four pads stand under its hull's flat blocks", async () => {
  const b = await buf("lander/lander.bin");
  const n = new Uint32Array(b, 8, 1)[0]!;
  const v = new Float32Array(b.slice(40, 40 + 40 * n));
  for (const L of GEARS.lander!.legs) {
    let near = Infinity;
    for (let i = 0; i < n; i++)
      if (v[10 * i + 1]! < 0.03) near = Math.min(near, Math.hypot(v[10 * i]! - L.at[0], v[10 * i + 2]! - L.at[2]));
    expect(near).toBeLessThan(1);
  }
});
