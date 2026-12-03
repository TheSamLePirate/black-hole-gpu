#!/usr/bin/env bun
// PLAN-LUXEMBOURG-AAA LU-H (review #1) — sync prepared Luxembourg pack (content-addressed trees, buildings,
// J8-8 meshes, structures, airportnet-*.json, and runtime manifest.json) to Sam's server (/srv/kerr-data/lux)
// and verify production HTTPS headers (CORS `*`, `immutable`, clean 404).
//
// Usage:
//   bun scripts/sync-lux-data.ts --src ./out/lux --target user@host:/srv/kerr-data/lux [--verify https://samlepirate.org/data/lux]
//   bun scripts/sync-lux-data.ts --verify-only https://samlepirate.org/data/lux
//
// Never embeds credentials: relies on the user's SSH config / agent. Manifest is uploaded LAST so clients
// never observe a manifest entry pointing to a cell not yet on disk.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { LuxManifest } from "../src/system/lux-manifest";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function verifyRemote(baseUrl: string, manifestPath?: string) {
  const base = baseUrl.replace(/\/+$/, "");
  console.log(`Verifying ${base} ...`);
  const rMan = await fetch(`${base}/manifest.json`);
  const manCc = rMan.headers.get("cache-control") ?? "";
  console.log(`  GET /manifest.json -> HTTP ${rMan.status}, CC=${manCc}, ACAO=${rMan.headers.get("access-control-allow-origin")}`);
  if (!rMan.ok) throw new Error(`manifest.json returned HTTP ${rMan.status}`);
  if (manCc.includes("immutable") || !manCc.includes("no-cache")) {
    throw new Error(`manifest.json must be Cache-Control: no-cache (never immutable), got "${manCc}"`);
  }
  const manifest = (await rMan.json()) as LuxManifest;
  const cors = rMan.headers.get("access-control-allow-origin");
  if (cors !== "*") throw new Error(`Expected Access-Control-Allow-Origin: *, got ${cors}`);

  // Pick one published building cell if present and verify immutable + CORS
  const firstBld = Object.values(manifest.buildings ?? {})[0];
  if (firstBld) {
    const rCell = await fetch(`${base}/buildings/${firstBld.file}`, { method: "HEAD" });
    console.log(
      `  HEAD /buildings/${firstBld.file} -> HTTP ${rCell.status}, CC=${rCell.headers.get("cache-control")}, ACAO=${rCell.headers.get("access-control-allow-origin")}`,
    );
    if (!rCell.ok) throw new Error(`Cell ${firstBld.file} returned HTTP ${rCell.status}`);
    if (!rCell.headers.get("cache-control")?.includes("immutable")) {
      throw new Error(`Expected immutable Cache-Control, got ${rCell.headers.get("cache-control")}`);
    }
  }

  // Verify clean 404 on missing file
  const r404 = await fetch(`${base}/buildings/0-0-nonexistent.kbc`, { method: "HEAD" });
  console.log(`  HEAD /buildings/0-0-nonexistent.kbc -> HTTP ${r404.status}`);
  if (r404.status !== 404) throw new Error(`Expected 404 for missing cell, got ${r404.status}`);

  if (manifestPath && existsSync(manifestPath)) {
    const local = JSON.parse(readFileSync(manifestPath, "utf8")) as LuxManifest;
    const nLocal = Object.keys(local.buildings ?? {}).length;
    const nRemote = Object.keys(manifest.buildings ?? {}).length;
    console.log(`  manifest buildings: local=${nLocal}, remote=${nRemote}`);
  }
  console.log("  OK: production /data/lux/ headers & manifest verified.");
}

async function main() {
  const verifyOnly = arg("--verify-only");
  if (verifyOnly) {
    await verifyRemote(verifyOnly, arg("--manifest"));
    return;
  }

  const src = arg("--src");
  const target = arg("--target");
  const verify = arg("--verify");
  if (!src || !target) {
    console.error(
      "Usage: bun scripts/sync-lux-data.ts --src <dir> --target <ssh-host:/srv/kerr-data/lux> [--verify https://samlepirate.org/data/lux]",
    );
    process.exit(1);
  }
  const manifestPath = join(src, "manifest.json");
  if (!existsSync(manifestPath)) {
    console.error(`Missing ${manifestPath} — build the pack first.`);
    process.exit(1);
  }

  // 1. Sync immutable cell payloads & airportnet JSONs first (excluding manifest.json)
  console.log(`Syncing payloads ${src}/ -> ${target}/ (excluding manifest.json)...`);
  const r1 = Bun.spawnSync(["rsync", "-avz", "--exclude=manifest.json", `${src.replace(/\/+$/, "")}/`, `${target.replace(/\/+$/, "")}/`], {
    stdio: ["inherit", "inherit", "inherit"],
  });
  if (r1.exitCode !== 0) process.exit(r1.exitCode);

  // 2. Upload manifest.json LAST so no client ever reads a manifest entry before its file is live
  console.log(`Uploading manifest.json last -> ${target}/manifest.json ...`);
  const r2 = Bun.spawnSync(["rsync", "-avz", manifestPath, `${target.replace(/\/+$/, "")}/manifest.json`], {
    stdio: ["inherit", "inherit", "inherit"],
  });
  if (r2.exitCode !== 0) process.exit(r2.exitCode);

  if (verify) await verifyRemote(verify, manifestPath);
}

main();
