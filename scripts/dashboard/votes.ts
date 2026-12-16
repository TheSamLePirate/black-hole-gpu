/**
 * Dashboard backend for the « Votes » view — PLAN-REGLAGES-MACHINES RM4 (Sam's D2, D24, 16 Dec 2026): a blind vote session over the
 * pairs written by tests/e2e/probes/quality-pairs.e2e.test.ts (remote-results/quality-pairs/<session>/pairs.json). The page is given
 * each pair's two sides only — a still crop and a 2-second clip each, « A » and « B » —, never which one is the base, the variant or
 * their figures; a vote is resolved here (A/B → base/variant) and appended to docs/quality/votes.jsonl with the pair's environment,
 * variant, measures, session, machine and the voter's time — the file the repository keeps, read by scripts/quality-thresholds.ts.
 */

import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Pair } from "../../tests/e2e/probes/quality-pairs.e2e.test";

const ROOT = join(import.meta.dir, "..", "..");
const PAIRS = join(ROOT, "remote-results", "quality-pairs");
export const VOTES_FILE = join(ROOT, "docs", "quality", "votes.jsonl");

interface SessionFile {
  session: string;
  machine: string;
  at: string;
  crop: [number, number];
  pairs: Pair[];
}
export type Choice = "A" | "B" | "same";
export interface Vote {
  session: string;
  machine: string;
  pair: string;
  env: string;
  variant: string;
  label: string;
  /** what the voter saw as better: the base, the variant, or the same */
  verdict: "base" | "variant" | "same";
  choice: Choice;
  flip: number;
  ssim: number;
  at: string;
  /** the time the voter took on the pair [s] */
  seconds: number | null;
}
/** a pair as the page sees it: its sides' files only */
export interface BlindPair {
  id: string;
  env: string;
  a: { still: string; clip: string };
  b: { still: string; clip: string };
  voted: Choice | null;
}
export interface VotesSnapshot {
  sessions: { session: string; machine: string; at: string; pairs: number; voted: number }[];
  /** the session shown: the newest unless one is asked */
  current: { session: string; machine: string; crop: [number, number]; pairs: BlindPair[] } | null;
}

const readSession = (s: string): SessionFile | null => {
  const f = join(PAIRS, s, "pairs.json");
  return existsSync(f) ? (JSON.parse(readFileSync(f, "utf8")) as SessionFile) : null;
};
export const readVotes = (): Vote[] =>
  existsSync(VOTES_FILE)
    ? readFileSync(VOTES_FILE, "utf8")
        .split("\n")
        .filter((l) => l.trim())
        .map((l) => JSON.parse(l) as Vote)
    : [];
/** a side's file as the page asks for it: by the pair's place and the side only — its name (« base », the variant's) would tell */
const served = (session: string, i: number, side: "a" | "b", kind: "still" | "clip") =>
  `/api/votes/file/${encodeURIComponent(session)}/${i}/${side}/${kind}`;

/** the file behind an opaque address (null: none) — remote-results relative, as the session wrote it */
export function voteFile(session: string, i: number, side: string, kind: string): string | null {
  const f = readSession(session);
  const p = f?.pairs[i];
  if (!p || (side !== "a" && side !== "b") || (kind !== "still" && kind !== "clip")) return null;
  const rel = p[side][kind];
  const abs = rel.startsWith("/") ? rel : join(ROOT, rel);
  return abs.startsWith(PAIRS) && existsSync(abs) ? abs : null;
}

export function votesSnapshot(session?: string | null): VotesSnapshot {
  const names = existsSync(PAIRS)
    ? readdirSync(PAIRS)
        .filter((d) => existsSync(join(PAIRS, d, "pairs.json")))
        .sort()
    : [];
  const votes = readVotes();
  // (the last vote of a pair counts: a vote changed is a vote again)
  const last = new Map<string, Vote>();
  for (const v of votes) last.set(`${v.session}/${v.pair}`, v);
  const sessions = names.map((n) => {
    const f = readSession(n)!;
    return {
      session: n,
      machine: f.machine,
      at: f.at,
      pairs: f.pairs.length,
      voted: f.pairs.filter((p) => last.has(`${n}/${p.id}`)).length,
    };
  });
  const pick = session && names.includes(session) ? session : names.at(-1);
  const f = pick ? readSession(pick) : null;
  return {
    sessions,
    current:
      f && pick
        ? {
            session: pick,
            machine: f.machine,
            crop: f.crop,
            pairs: blindPairs(pick, f.pairs, (id) => last.get(`${pick}/${id}`)?.choice ?? null),
          }
        : null,
  };
}

/** the pairs as the page may see them: their place, environment and opaque files — no id (it names the variant), no side, no
 *  figure */
export function blindPairs(session: string, pairs: Pair[], voted: (id: string) => Choice | null): BlindPair[] {
  return pairs.map((p, i) => ({
    id: String(i),
    env: p.env,
    a: { still: served(session, i, "a", "still"), clip: served(session, i, "a", "clip") },
    b: { still: served(session, i, "b", "still"), clip: served(session, i, "b", "clip") },
    voted: voted(p.id),
  }));
}

/** what a choice says of the base and the variant */
export const verdictOf = (p: Pick<Pair, "baseSide">, choice: Choice): Vote["verdict"] =>
  choice === "same" ? "same" : choice === p.baseSide ? "base" : "variant";

/** a vote: resolved (A/B → base/variant) and appended; the vote kept */
export function castVote(req: { session: string; pair: string; choice: Choice; seconds?: number }): Vote {
  if (!["A", "B", "same"].includes(req.choice)) throw new Error(`a choice is A, B or same, not ${req.choice}`);
  const f = readSession(req.session);
  if (!f) throw new Error(`no session ${req.session}`);
  // (the page names a pair by its place in the session)
  const p = f.pairs[Number(req.pair)] ?? f.pairs.find((x) => x.id === req.pair);
  if (!p) throw new Error(`no pair ${req.pair} in ${req.session}`);
  const verdict = verdictOf(p, req.choice);
  const v: Vote = {
    session: req.session,
    machine: f.machine,
    pair: p.id,
    env: p.env,
    variant: p.variant,
    label: p.label,
    verdict,
    choice: req.choice,
    flip: p.flip,
    ssim: p.ssim,
    at: new Date().toISOString(),
    seconds: typeof req.seconds === "number" ? Math.round(req.seconds) : null,
  };
  mkdirSync(dirname(VOTES_FILE), { recursive: true });
  appendFileSync(VOTES_FILE, `${JSON.stringify(v)}\n`);
  return v;
}
