// The board's program as a `.uf2` file — what one copies on the board's CPLAYBOOT disk —, and what is read back from such a file.
// The format: https://github.com/microsoft/uf2 (512-byte blocks, 256 of them the program's); the SAMD21's family: utils/uf2families.json there.
const MAGIC = [0x0a324655, 0x9e5d5157, 0x0ab16f30] as const;
const FAMILY_FLAG = 0x2000;
export const SAMD21 = 0x68ed2b88;
/** where a program starts: after the board's 8 KB loader */
export const APP_START = 0x2000;
const PAGE = 256;

export function toUf2(bin: Uint8Array, start = APP_START): Uint8Array<ArrayBuffer> {
  const n = Math.ceil(bin.length / PAGE);
  const out = new Uint8Array(n * 512);
  const v = new DataView(out.buffer);
  for (let i = 0; i < n; i++) {
    const at = i * 512;
    [MAGIC[0], MAGIC[1], FAMILY_FLAG, start + i * PAGE, PAGE, i, n, SAMD21].forEach((x, k) => v.setUint32(at + k * 4, x, true));
    out.set(bin.subarray(i * PAGE, (i + 1) * PAGE), at + 32);
    v.setUint32(at + 508, MAGIC[2], true);
  }
  return out;
}

/** The blocks of a file: a throw when one is not a block. */
export function fromUf2(file: Uint8Array): { start: number; family: number | null; bin: Uint8Array; blocks: number } {
  if (!file.length || file.length % 512) throw new Error(`not a UF2 file: ${file.length} bytes`);
  const v = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const parts: { at: number; data: Uint8Array }[] = [];
  let family: number | null = null;
  for (let at = 0; at < file.length; at += 512) {
    const u = (k: number) => v.getUint32(at + k, true);
    if (u(0) !== MAGIC[0] || u(4) !== MAGIC[1] || u(508) !== MAGIC[2]) throw new Error(`block ${at / 512}: not a UF2 block`);
    if (u(8) & FAMILY_FLAG) family = u(28);
    parts.push({ at: u(12), data: file.subarray(at + 32, at + 32 + u(16)) });
  }
  const start = Math.min(...parts.map((p) => p.at));
  const bin = new Uint8Array(Math.max(...parts.map((p) => p.at + p.data.length)) - start).fill(0xff);
  for (const p of parts) bin.set(p.data, p.at - start);
  return { start, family, bin, blocks: parts.length };
}

const SOURCES = ["pupitre/pupitre.ino", "pupitre/panel.h"];
/** The sources' fingerprint: the built file says of which it is (tests/pupitre-firmware.test.ts). */
export async function sourceHash(dir = import.meta.dir): Promise<string> {
  const h = new Bun.CryptoHasher("sha256");
  for (const f of SOURCES) h.update(await Bun.file(`${dir}/${f}`).bytes());
  return h.digest("hex");
}

// bun devices/circuit-playground/uf2.ts <program.bin> <out.uf2> — called by build.sh
if (import.meta.main) {
  const [bin, out] = Bun.argv.slice(2);
  if (!bin || !out) throw new Error("uf2.ts <program.bin> <out.uf2>");
  const file = toUf2(await Bun.file(bin).bytes());
  await Bun.write(out, file);
  const about = {
    uf2: new Bun.CryptoHasher("sha256").update(file).digest("hex"),
    sources: await sourceHash(),
    bytes: file.length,
  };
  await Bun.write(out.replace(/\.uf2$/, ".json"), `${JSON.stringify(about, null, 2)}\n`);
  console.log(about);
}
