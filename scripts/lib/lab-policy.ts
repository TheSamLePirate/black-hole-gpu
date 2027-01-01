// The rules Sam sets for the machines, as refusals of the tools and not as messages between sessions (docs/PLAN-ORCHESTRATEUR-E2E.md §4.3,
// its first rule; the others come with the orchestrator). Read at each use, so that a word from Sam is one line changed:
//   ~/.kerr-lab/politique.json   { "reserved": { "kerr-mini": { "for": "another project of Sam's", "since": "2026-12-31", "said": "…" } } }
// No file, or no line for a machine: it is free. A file that cannot be read refuses every other machine: a broken rule is not a lifted one.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { LAB_DIR } from "./chrome-lock";

export const POLICY = join(LAB_DIR, "politique.json");

interface Reserved {
  for: string;
  since?: string;
  /** Sam's words */
  said?: string;
}

/** The rules as they stand on 1 January 2027, for a machine that has none written yet; the file there wins, an empty one too. */
export const FIRST_RULES = { reserved: { "kerr-mini": { for: "another project of Sam's", since: "2026-12-31" } } };

/** Written if the machine has no rules: an installed tool without them would hold no machine for anybody. */
export function firstRules(path = POLICY): boolean {
  if (existsSync(path)) return false;
  writeFileSync(path, `${JSON.stringify(FIRST_RULES, null, 2)}\n`);
  return true;
}

/** Why nothing may be started on `host` (its name in the lab); null: it may. */
export function closed(host: string, path = POLICY): string | null {
  if (!existsSync(path)) return null;
  let r: Reserved | undefined;
  try {
    r = (JSON.parse(readFileSync(path, "utf8")) as { reserved?: Record<string, Reserved> }).reserved?.[host];
  } catch (e) {
    return `${host}: ${path} cannot be read (${(e as Error).message}) — nothing is started on another machine until it is`;
  }
  if (!r) return null;
  return `${host} is reserved for ${r.for}${r.since ? ` since ${r.since}` : ""}${r.said ? ` (Sam: « ${r.said} »)` : ""}: nothing is started there. Only Sam lifts it, in ${path}`;
}
