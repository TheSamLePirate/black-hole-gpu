// The Shuttle's flight deck thinned (scripts/build-shuttle-cockpit.py calls it): the wire guards, the screws, the frames — FlightGear's
// cockpit gives 230 000 triangles to its guards alone — simplified within an error given in metres (meshoptimizer), their outlines kept.
//
//   bun scripts/shuttle/thin-deck.ts <in> <out>
//
// Little endian. In: u32 count, then per piece: u32 vertices, u32 indices, f32 error [m], positions (3 × f32), indices (u32).
// Out: u32 count, then per piece: u32 indices, the indices kept (into the piece's own vertices).

import { MeshoptSimplifier } from "meshoptimizer";

await MeshoptSimplifier.ready;
const [src, dst] = process.argv.slice(2) as [string, string];
const buf = await Bun.file(src).arrayBuffer();
const dv = new DataView(buf);
let o = 4;
const out: Uint32Array[] = [];
let before = 0,
  after = 0;
for (let k = dv.getUint32(0, true); k > 0; k--) {
  const nv = dv.getUint32(o, true),
    ni = dv.getUint32(o + 4, true),
    err = dv.getFloat32(o + 8, true);
  o += 12;
  const pos = new Float32Array(buf.slice(o, o + nv * 12));
  o += nv * 12;
  const idx = new Uint32Array(buf.slice(o, o + ni * 4));
  o += ni * 4;
  const [kept] = MeshoptSimplifier.simplify(idx, pos, 3, 0, err, ["ErrorAbsolute"]);
  before += ni / 3;
  after += kept.length / 3;
  out.push(new Uint32Array([kept.length]), kept);
}
await Bun.write(dst, new Blob([new Uint32Array([out.length / 2]), ...out] as BlobPart[]));
console.log(`thinned: ${before} → ${after} triangles`);
