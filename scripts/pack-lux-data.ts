#!/usr/bin/env bun
// PLAN-LUXEMBOURG-AAA LU-H (3 Dec 2026) — the Luxembourg pack as ONE versioned archive for Sam's server.
//
// The server is never reached from this Mac (no SSH, no Portainer): the archive is published as a GitHub Release asset of
// the public repository (CC0 data), and the stack's one-shot `lux-pack` service (deploy/compose.yml) downloads it, checks
// its SHA-256, and unpacks it into the `lux-data` volume that nginx serves at /data/lux/ — the cells first, the manifest
// last, so no client ever reads a manifest entry whose file is not on disk yet. Publishing a new pack = a new release +
// the two lines LUX_PACK_URL / LUX_PACK_SHA256 in deploy/compose.yml, pushed on main (the CI rewrites the `deploy`
// branch, Portainer recreates the service, which fills the volume and exits).
//
// What this script checks before it packs (nothing is packed on a doubt):
//   - every manifest entry (trees, buildings, meshes, structures, airportNets) names a file that exists;
//   - its size equals the entry's `bytes`, and its SHA-256 starts with the entry's `hash` and with the file name's hash
//     (content addressing: a file is immutable forever, nginx serves it `immutable`);
//   - no file of the source directory is left outside the manifest (reported, not packed).
//
// Usage:
//   bun scripts/pack-lux-data.ts [--src assets/lux] [--out out/lux-pack]
// It prints the archive's path, size and SHA-256, the `gh release` command to publish it and the compose lines — it
// publishes NOTHING itself.

import { mkdir, readdir, rm, stat } from "node:fs/promises";
import { join, relative } from "node:path";
import type { LuxManifest } from "../src/system/lux-manifest";

const arg = (name: string, dflt: string) => {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1]! : dflt;
};
const src = arg("--src", "assets/lux");
const outDir = arg("--out", "out/lux-pack");

const sha256 = async (path: string) =>
  new Bun.CryptoHasher("sha256").update(new Uint8Array(await Bun.file(path).arrayBuffer())).digest("hex");

async function walk(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walk(p)));
    else if (e.isFile()) out.push(p);
  }
  return out;
}

const manifestPath = join(src, "manifest.json");
const manifest = (await Bun.file(manifestPath).json()) as LuxManifest;
if (typeof manifest.version !== "number") throw new Error(`${manifestPath}: no version`);

/** [path relative to the pack root, the hash the manifest gives, the bytes it gives (null: not given)] */
const wanted: [string, string, number | null][] = [];
for (const kind of ["trees", "buildings", "meshes", "structures"] as const) {
  for (const [key, e] of Object.entries(manifest[kind] ?? {})) {
    if (!e?.file || !e.hash) throw new Error(`${kind} ${key}: entry without file or hash`);
    wanted.push([`${kind}/${e.file}`, e.hash, e.bytes]);
  }
}
for (const [icao, e] of Object.entries(manifest.airportNets ?? {})) {
  const file = typeof e === "string" ? e : e.file;
  const m = /-([0-9a-f]{8,})\.[a-z0-9]+$/.exec(file);
  if (!m) throw new Error(`airportNets ${icao}: ${file} is not content-addressed`);
  wanted.push([file, m[1]!, null]);
}

const errors: string[] = [];
let total = 0;
for (const [rel, hash, bytes] of wanted) {
  const p = join(src, rel);
  const st = await stat(p).catch(() => null);
  if (!st?.isFile()) {
    errors.push(`missing: ${rel}`);
    continue;
  }
  if (bytes !== null && st.size !== bytes) errors.push(`${rel}: ${st.size} B on disk, ${bytes} B in the manifest`);
  const h = await sha256(p);
  const nameHash = /-([0-9a-f]{8,})\.[a-z0-9]+$/.exec(rel)?.[1];
  if (!h.startsWith(hash.toLowerCase())) errors.push(`${rel}: SHA-256 ${h.slice(0, 8)}…, manifest says ${hash}`);
  if (!nameHash || !h.startsWith(nameHash)) errors.push(`${rel}: SHA-256 ${h.slice(0, 8)}…, the name says ${nameHash ?? "nothing"}`);
  total += st.size;
}
const inManifest = new Set(wanted.map(([r]) => r));
const strays = (await walk(src)).map((p) => relative(src, p)).filter((r) => r !== "manifest.json" && !inManifest.has(r));
if (errors.length) {
  console.error(`pack-lux-data: ${errors.length} problem(s) — nothing packed:\n  ${errors.join("\n  ")}`);
  process.exit(1);
}
if (strays.length) console.warn(`pack-lux-data: ${strays.length} file(s) outside the manifest, left out:\n  ${strays.join("\n  ")}`);

// the archive: payloads first (sorted), manifest.json LAST — the server's unpacking keeps that order (deploy/compose.yml)
const manifestHash = (await sha256(manifestPath)).slice(0, 8);
const name = `lux-pack-${manifestHash}.tar.gz`;
await mkdir(outDir, { recursive: true });
const archive = join(outDir, name);
await rm(archive, { force: true });
const list = join(outDir, `${name}.list`);
await Bun.write(list, `${[...inManifest].sort().join("\n")}\nmanifest.json\n`);
// (COPYFILE_DISABLE: no macOS ._ resource files in the archive; --no-xattrs is bsdtar's; -T keeps the list's order)
const r = Bun.spawnSync(["tar", "--no-xattrs", "-czf", archive, "-C", src, "-T", list], { env: { ...process.env, COPYFILE_DISABLE: "1" } });
await rm(list, { force: true });
if (r.exitCode !== 0) {
  console.error(`tar failed: ${r.stderr.toString()}`);
  process.exit(1);
}
// the archive's own order, read back: the manifest must be its last entry
const listed = Bun.spawnSync(["tar", "-tzf", archive]).stdout.toString().trim().split("\n");
if (listed.at(-1) !== "manifest.json" || listed.length !== inManifest.size + 1) {
  console.error(`pack-lux-data: the archive's order is wrong (${listed.length} entries, last ${listed.at(-1)})`);
  process.exit(1);
}
const archiveSha = await sha256(archive);
const size = Bun.file(archive).size;
const tag = `lux-pack-${manifestHash}`;
const url = `https://github.com/TheSamLePirate/black-hole-gpu/releases/download/${tag}/${name}`;
console.log(`pack: ${archive}
  ${inManifest.size} files (${(total / 1e6).toFixed(1)} MB) + manifest.json, archive ${(size / 1e6).toFixed(1)} MB
  sha256 ${archiveSha}

to publish it (not done by this script — Sam's OK first):
  gh release create ${tag} ${archive} --repo TheSamLePirate/black-hole-gpu --prerelease \\
    --title "Luxembourg data pack ${manifestHash}" --notes "ACT Luxembourg (CC0) prepared cells — PLAN-LUXEMBOURG-AAA LU-H"
then in deploy/compose.yml (service lux-pack):
      - LUX_PACK_URL=${url}
      - LUX_PACK_SHA256=${archiveSha}
after the deploy: bun scripts/sync-lux-data.ts --verify-only https://samlepirate.org/data/lux --manifest ${manifestPath}`);
