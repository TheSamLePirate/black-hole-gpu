#!/usr/bin/env bun
// The mutation bench (docs/PLAN-VERIFICATION-REELLE.md E4 — lot V4, decision D3 of Sam: a score per domain, 90 % to call it proved,
// run at night or in CI, never in pre-push). It proves the proofs: each mutant is the real code with one defect a regression could
// bring — the arbiter's call taken out of a start, an automation's « let go » made a no-op, a guard disabled, a craft's flag flipped,
// a statement of Backspace's release removed —, written into a copy of the tree, and the domain's verification run on it. A mutant
// the verification fails on is killed; one it passes is a survivor: a defect the proofs cannot see, listed with its place.
//
//   bun scripts/mutate.ts                      every domain, every mutant (the guidance: ~100 mutants, ~30 min on an M1 Max)
//   bun scripts/mutate.ts --domain guidance    one domain
//   bun scripts/mutate.ts --list               the mutants only, nothing run
//   bun scripts/mutate.ts --max 10             the first 10 of each domain (a quick look; the score then says « partial »)
//   bun scripts/mutate.ts --only release       the mutants whose id contains « release » (« a|b »: either — one run, one unmutated pass)
//   bun scripts/mutate.ts --keep               the copy kept (its path printed) to replay a survivor by hand
//   bun scripts/mutate.ts --jobs 4             4 copies, 4 mutants at once (default: half the cores, 4 at most)
//   bun scripts/mutate.ts --domain drone --shard 2/5    one mutant in 5, from the 2nd: its verdicts in remote-results/mutation/,
//                                              no score (the nightly's jobs: a domain too long for one — `shards`)
//   bun scripts/mutate.ts --merge <dir>        those domains' parts put together: every mutant judged once, or no score
//   bun scripts/mutate.ts --night <dir>        a night's scores, every domain: those under their floor, those without a score (exit 1)
//   bun scripts/mutate.ts --domain heli --survivors     after tests were ADDED: the last score's survivors alone judged again, the
//                                              score made of both (refused when src/ moved since, or a test lost a line)
//
// A domain marked `covered` runs, on each mutant, only the tests that go through its line, the quickest first (27 Dec 2026,
// docs/VERIFICATION-FORMELLE.md §4): read once on the tree unmutated, line by line, a long file split test by test.
//
// Writes docs/progress/verification/mutation-<domain>.json (date, commit, mutants, killed, score, threshold, survivors), which
// `bun run check:proofs` shows. Exit 1 when a full domain falls under its floor, or the copy's own verification fails unmutated.
//
// The floor (Sam, 28 Dec 2026, docs/PLAN-VERIFICATION-RAPIDE.md D2): a domain's best score so far, never to fall under; its threshold,
// 90 %, stays the goal, and holds a domain that has no floor yet. floors-mutation.json, raised by --fetch, lowered only by hand, with why.
//
//   bun scripts/mutate.ts --base origin/main   the mutants of the lines changed since then alone, in every domain: what a lot adds and
//                                              its proofs do not see (minutes; exit 1 on a survivor; no score written)
//   bun scripts/mutate.ts --fetch [run]        the last night's scores brought here (gh), the floors raised by them
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import ts from "typescript";
import { afterMeasure } from "./lib/calm";

const ROOT = resolve(import.meta.dir, "..");
const arg = (k: string) => {
  const i = process.argv.indexOf(k);
  return i > 0 ? process.argv[i + 1] : undefined;
};

export interface Mutant {
  id: string;
  file: string;
  line: number;
  op:
    | "arbiter-call-removed"
    | "owner-off-noop"
    | "craft-flag-flipped"
    | "variant-flipped"
    | "guard-disabled"
    | "statement-removed"
    | "rule-disabled"
    | "comparison-flipped"
    | "escape-element-removed"
    | "bound-removed"
    | "sign-flipped";
  /** the text replaced, and its replacement */
  before: string;
  after: string;
  start: number;
  end: number;
}

export interface Domain {
  id: string;
  text: string;
  threshold: number;
  /** the nightly's jobs it is split in (a GitHub job stops at 350 min), the score made of all of them; one if not said */
  shards?: number;
  /** the verification that must fail on a mutant: each command run in the copy, killed at the first that fails */
  verify: string[][];
  /** each mutant judged by the only tests that go through its line (`unitsOf`). Not for a domain whose tests read the code as text
   *  or run it in another process, where no line is counted: marked once its verdicts were found the same both ways */
  covered?: boolean;
  /** the mutants shown equivalent — no behaviour of the game changes —, each with its reason (a text the mutant's id contains, its line
   *  number left out → why; « … #2 »: the second alone of those it names): not run, not counted, listed with the score. Kept short: each
   *  entry is a claim a reader checks against the code. Never a line number: the code moves, the claim is lost, its mutant counted a
   *  survivor again — five of the drone's six « new » ones on 29 Dec 2026 (tests/mutate.test.ts holds each to a mutant). */
  equivalent?: Record<string, string>;
  mutants(read: (file: string) => string): Mutant[];
}

/** A domain's equivalent mutants among `ms`, each with its reason; `lost`: the claims that name none any more. */
export function equivalentsOf(d: Domain, ms: Mutant[]): { of: Map<Mutant, string>; lost: string[] } {
  const of = new Map<Mutant, string>();
  const lost: string[] = [];
  for (const [key, why] of Object.entries(d.equivalent ?? {})) {
    const [, text, nth] = /^(.*?)(?: #(\d+))?$/s.exec(key)!;
    const named = ms.filter((m) => m.id.replace(/(\.ts):\d+:/, "$1:").includes(text!));
    const hit = nth ? named.slice(Number(nth) - 1, Number(nth)) : named;
    if (!hit.length) lost.push(key);
    for (const m of hit) if (!of.has(m)) of.set(m, why);
  }
  return { of, lost };
}

const src = (file: string, text: string) => ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
const lineOf = (sf: ts.SourceFile, pos: number) => sf.getLineAndCharacterOfPosition(pos).line + 1;
const walk = (n: ts.Node, f: (n: ts.Node) => void) => {
  f(n);
  ts.forEachChild(n, (c) => walk(c, f));
};
/** A function or a method by its name — `Class.method` when several classes of the file have one of that name. */
const fnNamed = (sf: ts.SourceFile, name: string) => {
  type Fn = ts.FunctionDeclaration | ts.MethodDeclaration | ts.GetAccessorDeclaration;
  let out: Fn | null = null;
  const [cls, fn] = name.includes(".") ? (name.split(".") as [string, string]) : [null, name];
  walk(sf, (n) => {
    // (a getter too — session.ts `paused`)
    const named = ts.isFunctionDeclaration(n) || ts.isMethodDeclaration(n) || ts.isGetAccessorDeclaration(n);
    if (!(named && n.name?.getText(sf) === fn)) return;
    if (cls && !(ts.isClassDeclaration(n.parent) && n.parent.name?.getText(sf) === cls)) return;
    out ??= n;
  });
  return out as Fn | null;
};

/** The aircraft's guidance: the arbiter, its table, the start functions' calls to it, Backspace's release. */
const GUIDANCE_DOMAIN: Domain = {
  id: "guidance",
  text: "the aircraft's automations: controller/guidance.ts (arbiter, table), every guidanceRefusal and takeGuidance call, controller/release.ts",
  threshold: 0.9,
  // (the quick ones first: the orders that must engage in each world — a guard turned too strict —, then the explorer over every
  // world, stopped at the first world with a cause — EXPLORE_BAIL)
  verify: [
    // (the table against its specification declared apart — src/verify/flight-spec.ts: two keys)
    ["bun", "test", "tests/verify/flight-spec.test.ts"],
    ["bun", "test", "tests/verify/flight-orders-explore.test.ts", "-t", "engage where they apply|Backspace says what"],
    // (V11's guards, each at its state — quick; the explorer below stops before its probes and ends)
    [
      "bun",
      "test",
      "tests/verify/flight-orders-explore.test.ts",
      "-t",
      "guards at their states|landing refused is asked again|a real roll on the ground",
    ],
    ["bun", "test", "tests/verify/flight-explore.test.ts", "-t", "no cause beyond"],
    ["bun", "test", "tests/verify/runtime.test.ts", "tests/verify/machine.test.ts"],
    // (V10: the spacecraft's functions served on a spacecraft, an aircraft's « land » its ILS, the FMGC let go whole and silent)
    ["bun", "test", "tests/pilotcmd.test.ts"],
    // (V6: the tug's push stopped at a change of craft — clearAircraftModes' a320Push?.stop())
    ["bun", "test", "tests/verify/a320-ground-explore.test.ts"],
  ],
  equivalent: {
    "takeGuidance:g.id === id || !g.on(this)":
      "without it every owner's off() is called — those not engaged (each off() is idempotent: a field set to null, or a stop " +
      "that returns when nothing runs) and the one taking over (its start writes its own state right after): the same state",
  },
  mutants(read) {
    const out: Mutant[] = [];
    const add = (sf: ts.SourceFile, file: string, op: Mutant["op"], node: ts.Node, after: string, tag: string) => {
      const before = node.getText(sf);
      out.push({
        id: `${op}:${file.replace(/^src\//, "")}:${lineOf(sf, node.getStart(sf))}:${tag}`,
        file,
        line: lineOf(sf, node.getStart(sf)),
        op,
        before,
        after,
        start: node.getStart(sf),
        end: node.getEnd(),
      });
    };
    // (1) every start's calls to the arbiter, taken out: `this.guidanceRefusal("x")` → null (anyone may start it: ejected, the
    // A320, the other version), `this.takeGuidance("x")` → null (the start goes on, nothing let go)
    const glob = new Bun.Glob("src/{controller,ui}/**/*.ts");
    for (const file of [...glob.scanSync({ cwd: ROOT })].sort()) {
      const text = read(file);
      if (!text.includes("takeGuidance(") && !text.includes("guidanceRefusal(")) continue;
      const sf = src(file, text);
      walk(sf, (n) => {
        if (
          ts.isCallExpression(n) &&
          ts.isPropertyAccessExpression(n.expression) &&
          (n.expression.name.text === "takeGuidance" || n.expression.name.text === "guidanceRefusal") &&
          file !== "src/controller/guidance.ts"
        )
          add(
            sf,
            file,
            "arbiter-call-removed",
            n,
            "null",
            `${n.expression.name.text === "guidanceRefusal" ? "may:" : ""}${n.arguments[0]?.getText(sf).replace(/"/g, "") ?? "?"}`,
          );
      });
    }
    // (2) the arbiter's table and function
    {
      const file = "src/controller/guidance.ts";
      const sf = src(file, read(file));
      walk(sf, (n) => {
        if (!ts.isPropertyAssignment(n) || !ts.isIdentifier(n.name)) return;
        const owner = (n.parent as ts.ObjectLiteralExpression).properties.find(
          (p) => ts.isPropertyAssignment(p) && ts.isIdentifier(p.name) && p.name.text === "id",
        ) as ts.PropertyAssignment | undefined;
        const id = owner?.initializer.getText(sf).replace(/"/g, "") ?? "?";
        if (n.name.text === "off" && ts.isArrowFunction(n.initializer)) add(sf, file, "owner-off-noop", n.initializer, "() => {}", id);
        if (
          n.name.text === "f35Only" &&
          (n.initializer.kind === ts.SyntaxKind.TrueKeyword || n.initializer.kind === ts.SyntaxKind.FalseKeyword)
        )
          add(sf, file, "craft-flag-flipped", n.initializer, n.initializer.kind === ts.SyntaxKind.TrueKeyword ? "false" : "true", id);
        if (n.name.text === "variant" && ts.isStringLiteral(n.initializer))
          add(sf, file, "variant-flipped", n.initializer, n.initializer.text === "B" ? '"C"' : '"B"', id);
      });
      for (const name of ["guidanceRefusal", "takeGuidance", "releaseGuidance", "releaseAirborne"]) {
        const f = fnNamed(sf, name);
        if (f?.body)
          walk(f.body, (n) => {
            if (ts.isIfStatement(n))
              add(sf, file, "guard-disabled", n.expression, "false", `${name}:${n.expression.getText(sf).slice(0, 40)}`);
            // (what is said — `said.add(g.label())` — left out, as release.ts' `let_.push`: the words are not the domain's state)
            if (ts.isExpressionStatement(n) && !/^said\.add\(/.test(n.getText(sf)))
              add(sf, file, "statement-removed", n, ";", `${name}:${n.getText(sf).slice(0, 40)}`);
          });
      }
    }
    // (3) Backspace's release: each statement of clearAircraftModes and releaseAircraft removed, each guard disabled
    {
      const file = "src/controller/release.ts";
      const sf = src(file, read(file));
      for (const name of ["clearAircraftModes", "releaseAircraft"]) {
        const f = fnNamed(sf, name);
        if (!f?.body) continue;
        walk(f.body, (n) => {
          // (the statements that only build what is said — `let_.push(t("approach"))` — left out: the state is the domain's,
          // the words are not; their mutants would be equivalent ones, counted against a score that cannot see them)
          if (!ts.isExpressionStatement(n) || ts.isStringLiteral(n.expression)) return;
          if (/^let_\.push\(/.test(n.getText(sf))) return;
          add(sf, file, "statement-removed", n, ";", `${name}:${n.getText(sf).slice(0, 40)}`);
        });
        // (the table's release, called for its value in releaseAircraft: taken out — nothing let go)
        walk(f.body, (n) => {
          if (
            ts.isCallExpression(n) &&
            ts.isIdentifier(n.expression) &&
            n.expression.text === "releaseGuidance" &&
            !ts.isExpressionStatement(n.parent)
          )
            add(sf, file, "arbiter-call-removed", n, "[]", `${name}:releaseGuidance`);
        });
      }
    }
    // (4) V10: the one guard of a spacecraft's holds and autopilots (controller/pilotcmd.ts — FLT-7), and what the A320's FMGC
    // lets go when the craft is changed (Fmgc.letGo — FLT-3 on the F-35 taken)
    {
      const file = "src/controller/pilotcmd.ts";
      const sf = src(file, read(file));
      for (const name of ["pilotHoldCmd", "pilotAutoCmd", "notOnAircraft"]) {
        const f = fnNamed(sf, name);
        if (f?.body)
          walk(f.body, (n) => {
            if (ts.isIfStatement(n) && /\bno\b|isAircraft/.test(n.expression.getText(sf)))
              add(sf, file, "guard-disabled", n.expression, "false", `${name}:${n.expression.getText(sf).slice(0, 40)}`);
          });
      }
    }
    {
      const file = "src/a320/fmgc/fmgc.ts";
      const sf = src(file, read(file));
      sf.forEachChild(function visit(n): void {
        if (ts.isMethodDeclaration(n) && n.name.getText(sf) === "letGo" && n.body)
          walk(n.body, (s) => {
            if (ts.isExpressionStatement(s)) add(sf, file, "statement-removed", s, ";", `letGo:${s.getText(sf).slice(0, 40)}`);
            if (ts.isIfStatement(s)) add(sf, file, "guard-disabled", s.expression, "false", "letGo:armed");
          });
        else n.forEachChild(visit);
      });
    }
    // (5) V11's guards (lots 2–5, 9 Dec 2026), each disabled — the bench's explorer stops before the probes and the ends that found
    //     them, so a quick test holds each at its state (flight-explore « V11's guards at their states », the war autopilot's
    //     landing asked again, the jet's real roll): the jet's ground release of the air's automations, the deck landings and the
    //     runway's run refused on a deck, the stick ending an orbit; the war autopilot's landing asked again turned back to « once »
    const guards: { file: string; fn: string; cond: RegExp; after?: string; tag: string }[] = [
      { file: "src/controller/jet.ts", fn: "jetStep", cond: /^this\.rolling && f$/, tag: "ground-release" },
      { file: "src/controller/trap.ts", fn: "trapLand", cond: /onCarrier\(this\)/, tag: "trap-on-deck" },
      { file: "src/controller/deckland.ts", fn: "deckLand", cond: /onCarrier\(this\)/, tag: "deck-on-deck" },
      { file: "src/controller/runwaytakeoff.ts", fn: "runwayTakeoff", cond: /^onCarrier\(this\)$/, tag: "rwy-on-deck" },
      { file: "src/controller/jetmodes.ts", fn: "orbitJet", cond: /^inp\.roll !== 0$/, tag: "orbit-stick" },
      { file: "src/controller/warauto.ts", fn: "warAutoStep", cond: /A\.landAt/, after: "!A.landing", tag: "war-landing-again" },
    ];
    for (const g of guards) {
      const sf = src(g.file, read(g.file));
      const f = fnNamed(sf, g.fn);
      let found = 0;
      if (f?.body)
        walk(f.body, (n) => {
          if (ts.isIfStatement(n) && g.cond.test(n.expression.getText(sf))) {
            found++;
            add(sf, g.file, g.after ? "rule-disabled" : "guard-disabled", n.expression, g.after ?? "false", `v11:${g.tag}`);
          }
        });
      // (a guard moved or renamed: said, not silently left out of the bench)
      if (found !== 1) throw new Error(`mutate: V11 guard ${g.tag} found ${found} times in ${g.file} ${g.fn}`);
    }
    return out;
  },
};

/** The Escape key (V5a): its decision table, the front surface's choice, its stack; and each window registering its element. */
const ESCAPE_DOMAIN: Domain = {
  id: "escape",
  text: "the Escape key: ui/keys.ts (ESCAPE_RULES, the front's choice, the stack), the WindowManager's link, each window's onEscape(close, el)",
  threshold: 0.9,
  verify: [
    ["bun", "test", "tests/verify/ui-escape.test.ts", "tests/verify/machine.test.ts"],
    // (each window's element given: META-8 — the stand-in DOM of the explorer cannot see the real files' wiring)
    ["bun", "scripts/check-proofs.ts"],
  ],
  mutants(read) {
    const out: Mutant[] = [];
    const add = (sf: ts.SourceFile, file: string, op: Mutant["op"], node: ts.Node, after: string, tag: string) => {
      out.push({
        id: `${op}:${file.replace(/^src\//, "")}:${lineOf(sf, node.getStart(sf))}:${tag}`,
        file,
        line: lineOf(sf, node.getStart(sf)),
        op,
        before: node.getText(sf),
        after,
        start: node.getStart(sf),
        end: node.getEnd(),
      });
    };
    {
      const file = "src/ui/keys.ts";
      const sf = src(file, read(file));
      // (1) each rule of the table that never fires
      walk(sf, (n) => {
        if (ts.isPropertyAssignment(n) && ts.isIdentifier(n.name) && n.name.text === "when" && ts.isArrowFunction(n.initializer)) {
          const rule = (n.parent as ts.ObjectLiteralExpression).properties.find(
            (p) => ts.isPropertyAssignment(p) && ts.isIdentifier(p.name) && p.name.text === "outcome",
          ) as ts.PropertyAssignment | undefined;
          add(sf, file, "rule-disabled", n.initializer, "() => false", rule?.initializer.getText(sf).replace(/"/g, "") ?? "?");
        }
      });
      // (2) the front's choice, the stack's keeping, the key's execution: guards disabled, statements removed, the tie flipped
      for (const name of ["escapeFront", "onEscape", "escapeKey", "closeTop"]) {
        const f = fnNamed(sf, name);
        if (!f?.body) continue;
        walk(f.body, (n) => {
          if (ts.isIfStatement(n))
            add(sf, file, "guard-disabled", n.expression, "false", `${name}:${n.expression.getText(sf).slice(0, 40)}`);
          if (ts.isExpressionStatement(n) && !/^(swallow|e\.preventDefault|e\.stopImmediatePropagation)\(/.test(n.getText(sf)))
            add(sf, file, "statement-removed", n, ";", `${name}:${n.getText(sf).slice(0, 40)}`);
          if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.GreaterThanEqualsToken)
            add(sf, file, "comparison-flipped", n.operatorToken, ">", `${name}:>=`);
        });
      }
      // (the closing of the front entry: its removal from the stack, its close)
      walk(sf, (n) => {
        if (
          ts.isVariableDeclaration(n) &&
          ts.isIdentifier(n.name) &&
          n.name.text === "closeFront" &&
          n.initializer &&
          ts.isArrowFunction(n.initializer)
        )
          walk(n.initializer.body, (m) => {
            if (ts.isExpressionStatement(m)) add(sf, file, "statement-removed", m, ";", `closeFront:${m.getText(sf).slice(0, 40)}`);
          });
        // (a bare surface's layer: the modals' — 50 — counted as a window's)
        if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.name.text === "layerOf" && n.initializer)
          walk(n.initializer, (m) => {
            if (ts.isIdentifier(m) && m.text === "Z_MODAL") add(sf, file, "comparison-flipped", m, "Z_WINDOW", "layerOf:bare→window");
          });
      });
    }
    // (3) the WindowManager's link: a window that opens brought to the front
    {
      const file = "src/ui/wm/window-manager.ts";
      const sf = src(file, read(file));
      walk(sf, (n) => {
        if (ts.isConstructorDeclaration(n) && n.body)
          for (const s of n.body.statements) add(sf, file, "statement-removed", s, ";", "constructor:escapeLink");
      });
    }
    // (4) each window's element given to the stack: taken away (registered as a bare surface, at the modals' layer)
    for (const file of [
      "src/ui/camerapanel.ts",
      "src/ui/skypanel.ts",
      "src/renderdialog.ts",
      "src/ui/gametools.ts",
      "src/ui/musicpanel.ts",
      "src/ui/soundpanel.ts",
      "src/ui/tars-panel.ts",
      "src/ui/gis-panel.ts",
      "src/ui/panel.ts",
      "src/ui/photo.ts",
      "src/telescope/telescope-ui.ts",
      "src/ui/visual-assist.ts",
      "src/ui/replay.ts",
    ]) {
      const sf = src(file, read(file));
      walk(sf, (n) => {
        if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === "onEscape" && n.arguments.length >= 2)
          add(sf, file, "escape-element-removed", n, `onEscape(${n.arguments[0]!.getText(sf)})`, file.split("/").pop()!.replace(".ts", ""));
      });
    }
    return out;
  },
};

/** The mutants of a pure step function: each guard that never holds, each statement removed, each bound's comparison flipped. */
function stepMutants(
  read: (file: string) => string,
  file: string,
  name: string,
  /** flips: no strictness flips at all; continuous: no flip of a comparison against a continuous measure (its text matches) —
   *  a flip there changes only an exact tie; skipCases: a switch's clauses the explorer does not drive */
  /** law: a control law's own — each bound taken away (clamp, Math.min/max: their first argument), each sum's term turned (a `+`
   *  made `-`) */
  opt: { flips?: boolean; continuous?: RegExp; skipCases?: string[]; words?: RegExp; law?: boolean } = {},
): Mutant[] {
  const out: Mutant[] = [];
  const sf = src(file, read(file));
  const f = fnNamed(sf, name);
  if (!f?.body) throw new Error(`${file}: no function ${name}`);
  // (a switch's clauses the explorer does not drive: out of the domain, named in its text — not counted as proved)
  const skipped = (n: ts.Node): boolean => {
    for (let p: ts.Node | undefined = n; p; p = p.parent)
      if (ts.isCaseClause(p) && ts.isStringLiteral(p.expression) && opt.skipCases?.includes(p.expression.text)) return true;
    return false;
  };
  const add = (op: Mutant["op"], node: ts.Node, after: string, tag: string) =>
    out.push({
      id: `${op}:${file.replace(/^src\//, "")}:${lineOf(sf, node.getStart(sf))}:${name}:${tag}`,
      file,
      line: lineOf(sf, node.getStart(sf)),
      op,
      before: node.getText(sf),
      after,
      start: node.getStart(sf),
      end: node.getEnd(),
    });
  const FLIP: Partial<Record<ts.SyntaxKind, string>> = {
    [ts.SyntaxKind.LessThanToken]: "<=",
    [ts.SyntaxKind.LessThanEqualsToken]: "<",
    [ts.SyntaxKind.GreaterThanToken]: ">=",
    [ts.SyntaxKind.GreaterThanEqualsToken]: ">",
  };
  walk(f.body, (n) => {
    if (skipped(n)) return;
    if (ts.isIfStatement(n)) add("guard-disabled", n.expression, "false", n.expression.getText(sf).slice(0, 40));
    // (words: the statements that only say something — a message, a radio call —, out: no proof of state can see them)
    if (ts.isExpressionStatement(n) && !opt.words?.test(n.getText(sf))) add("statement-removed", n, ";", n.getText(sf).slice(0, 40));
    if (opt.flips !== false && ts.isBinaryExpression(n) && FLIP[n.operatorToken.kind] && !opt.continuous?.test(n.getText(sf)))
      add("comparison-flipped", n.operatorToken, FLIP[n.operatorToken.kind]!, n.getText(sf).slice(0, 40));
    if (opt.law && ts.isCallExpression(n) && n.arguments.length >= 2) {
      const callee = n.expression.getText(sf);
      if (callee === "clamp" || callee === "Math.min" || callee === "Math.max")
        add("bound-removed", n, `(${n.arguments[0]!.getText(sf)})`, n.getText(sf).slice(0, 40));
    }
    if (opt.law && ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.PlusToken)
      add("sign-flipped", n.operatorToken, "-", n.getText(sf).slice(0, 40));
  });
  return out;
}

/** The missions' engine and the air refuelling's hose (V7): pure steps, judged by their explorers. */
const MISSIONS_DOMAIN: Domain = {
  id: "missions",
  text:
    "the missions' engine (game/mission.ts missionStep: every objective kind and trigger — mission-explore and " +
    "mission-kinds-explore —; no strictness flip on a distance, a height over the ground or the Sun's share hidden) and the " +
    "refuelling's hose (game/aar.ts aarStep: no strictness " +
    "flips — its comparisons are against continuous measures, a flip changes only an exact tie)",
  threshold: 0.9,
  verify: [
    [
      "bun",
      "test",
      "tests/verify/mission-explore.test.ts",
      "tests/verify/mission-kinds-explore.test.ts",
      "tests/verify/aar-explore.test.ts",
      "-t",
      "fuel only|ended missions|route, formation",
    ],
  ],
  equivalent: {
    "aar.ts:aarStep:s.t = 0; #2":
      "the phase's time at the contact: nothing reads it while locked (aarStep's contact branch does not; the breakaway and the " +
      "disconnect set it to 0 as they leave; no reader of `.s.t` outside game/aar.ts — grep, 8 Dec 2026)",
  },
  mutants: (read) => [
    // (continuous measures: a distance, a height over the ground, the share of the Sun hidden)
    ...stepMutants(read, "src/game/mission.ts", "missionStep", { continuous: /distM\(|Math\.abs\(|\.agl\b|sunHidden/ }),
    ...stepMutants(read, "src/game/aar.ts", "aarStep", { flips: false }),
  ],
};

/** The air fleet (V7): a craft taken over, an order given, a member removed — judged by the fleet's explorer. */
const FLEET_DOMAIN: Domain = {
  id: "fleet",
  text: "the air fleet: controller/airfleet.ts possess, fleetOrder, fleetRemove (what is only said left out)",
  threshold: 0.9,
  verify: [
    // (the quick one first: what must be accepted and refused, each path judged; then the explorer)
    ["bun", "test", "tests/verify/fleet-explore.test.ts", "-t", "accepted where"],
    ["bun", "test", "tests/verify/fleet-explore.test.ts", "-t", "the fleet's book"],
  ],
  equivalent: {
    "possess:left_.extra = true;":
      "the craft left is made by member(), which sets `extra: true` itself — the line says it again (airfleet.ts member)",
    "fleetRemove:(this.s.wingmen ?? 0) > 0":
      "`> 0` turned `>= 0`: at 0 the setting is written Math.max(0, 0 − 1) = 0, what it was — the same setting",
  },
  mutants: (read) =>
    ["possess", "fleetOrder", "fleetRemove"].flatMap((f) =>
      stepMutants(read, "src/controller/airfleet.ts", f, { words: /^this\.(onPilotMessage|onRadio)\?\./ }),
    ),
};

/** The formation law (V7): game/formation.ts formationStep, judged in a closed loop over every slot and side. */
const FORMATION_DOMAIN: Domain = {
  id: "formation",
  text: "the formation law: game/formation.ts formationStep (continuous: no strictness flips)",
  threshold: 0.9,
  verify: [["bun", "test", "tests/verify/formation-explore.test.ts", "-t", "every place"]],
  mutants: (read) => stepMutants(read, "src/game/formation.ts", "formationStep", { flips: false, law: true }),
};

/** The crew's orders carried out aboard (V8): ui/crew-exec.ts's executor — its gates —, an approach's and a jet mode's answer. */
const CREW_DOMAIN: Domain = {
  id: "crew",
  text: "the crew's orders: ui/crew-exec.ts CrewExec.handle (sender, lock, pace, family, answer), approachAnswer",
  threshold: 0.9,
  verify: [
    // (the quick ones first: the executor's unit tests, then the explorer over the F-35, the A320 and the Ranger)
    ["bun", "test", "tests/crew-actions.test.ts", "tests/crew-aar.test.ts", "tests/crew-lang.test.ts"],
    ["bun", "test", "tests/verify/crew-explore.test.ts"],
  ],
  mutants: (read) => ["handle", "approachAnswer"].flatMap((f) => stepMutants(read, "src/ui/crew-exec.ts", f)),
};

/** Every craft at the crew's (PLAN-CREW-TOUS-APPAREILS L6): what judges an order done, which panel, a press on a slow page. */
const CREW_CRAFT_DOMAIN: Domain = {
  id: "crew-craft",
  text:
    "every craft at the crew's: ui/crew-exec-shuttle.ts dapLit (a « ✓ » judged by the autopilot's lamps), crew/panel.ts panelOf, " +
    "crew/press.ts stepWhileHeld",
  threshold: 0.9,
  verify: [
    [
      ...["bun", "test", "tests/crew-press.test.ts", "tests/crew-post.test.ts", "tests/crew-coverage.test.ts"],
      "tests/crew-shuttle.test.ts",
    ],
    ["bun", "test", "tests/verify/crew-craft-explore.test.ts"],
  ],
  mutants: (read) => [
    ...stepMutants(read, "src/ui/crew-exec-shuttle.ts", "dapLit"),
    ...stepMutants(read, "src/crew/panel.ts", "panelOf"),
    ...stepMutants(read, "src/crew/press.ts", "stepWhileHeld", { continuous: /REPEAT\.late/ }),
  ],
};

const ACTIVITIES_DOMAIN: Domain = {
  id: "activities",
  text: "the activities' one authority: controller/activity.ts (takeActivity, activitiesLeft, leaveActivities, the compositions), course.ts lessonFlying",
  threshold: 0.9,
  verify: [
    // (the explorer's own runs — not its witnesses, which want a cause —, then the graph's references)
    [
      "bun",
      "test",
      "tests/verify/activities-explore.test.ts",
      "-t",
      // (« the other way », « the tanker », « stopped »: a craft left, what it says — 30 Dec 2026, written before then and left out here)
      "begun in every order|the starts reach|compositions by design|left for the airliner|the other way|the tanker|stopped, said",
    ],
  ],
  mutants: (read) => [
    ...["partOf", "activityComposed", "takeActivity", "activitiesLeft", "leaveActivities"].flatMap((f) =>
      stepMutants(read, "src/controller/activity.ts", f),
    ),
    ...stepMutants(read, "src/controller/course.ts", "lessonFlying"),
  ],
};

/** Going out on foot and back aboard (V10, 9 Dec 2026): what the character lets go at each way out and in — the airport view, the
 *  figures, the page's hook; the telescope —, and the airport view's own stop of the walk. */
const EVA_DOMAIN: Domain = {
  id: "eva",
  text: "going out on foot and back: controller/character.ts (the way out's clearing in prepare, board), airportview.ts airportStart",
  threshold: 0.9,
  verify: [["bun", "test", "tests/verify/eva-explore.test.ts", "-t", "every sequence of the ways"]],
  equivalent: {
    "comparison-flipped:controller/character.ts":
      "a strictness flip of the boarding's bounds (3 m from the hatch, 0.5 m/s): only an exact tie of a continuous measure differs",
    "board:!this.c.piloting":
      "while one walks the craft is set down and flown by nobody: nothing takes it up or away — no way to reach the guard's « yes »",
    "board:(this.c.airInfo":
      "a craft left set down stays still while its pilot walks (going out needs it still — disembark's own guard): the boarding's " +
      "« moving too fast » has no state to answer in the game's worlds",
  },
  mutants(read) {
    const out: Mutant[] = [];
    const file = "src/controller/character.ts";
    const sf = src(file, read(file));
    const add = (f: string, s: ts.SourceFile, op: Mutant["op"], node: ts.Node, after: string, tag: string) =>
      out.push({
        id: `${op}:${f.replace(/^src\//, "")}:${lineOf(s, node.getStart(s))}:${tag}`,
        file: f,
        line: lineOf(s, node.getStart(s)),
        op,
        before: node.getText(s),
        after,
        start: node.getStart(s),
        end: node.getEnd(),
      });
    // (the way out's block of prepare — `if (!restoring) { … onEva("foot") … }`: each statement removed)
    const prep = fnNamed(sf, "prepare");
    let block = 0;
    if (prep?.body)
      walk(prep.body, (n) => {
        if (ts.isIfStatement(n) && n.expression.getText(sf) === "!restoring" && n.getText(sf).includes("onEva")) {
          block++;
          walk(n.thenStatement, (s) => {
            if (ts.isExpressionStatement(s) || ts.isIfStatement(s))
              add(file, sf, "statement-removed", s, ";", `prepare:${s.getText(sf).slice(0, 40)}`);
          });
        }
      });
    if (block !== 1) throw new Error(`mutate: the way out's block found ${block} times in character.ts prepare`);
    out.push(...stepMutants(read, file, "board"));
    // (the airport view stops the walk: its line removed)
    const ap = "src/controller/airportview.ts";
    const asf = src(ap, read(ap));
    const start = fnNamed(asf, "airportStart");
    if (start?.body)
      walk(start.body, (n) => {
        if (ts.isIfStatement(n) && n.expression.getText(asf) === "c.character.active")
          add(ap, asf, "statement-removed", n, ";", "airportStart:the walk stopped");
      });
    return out;
  },
};

/** The protections (V10 lot 8, 9 Dec 2026): the F-35's Auto-GCAS arming (gcas.ts gcasArmed), a spacecraft's ground protection's
 *  (spaceguard.ts — its `armed` and its refusals), each against the flights of tests/verify/protections-explore. */
const PROTECTIONS_DOMAIN: Domain = {
  id: "protections",
  text: "the protections' arming: controller/gcas.ts gcasArmed, controller/spaceguard.ts spaceGuardStep's « armed » and its gates",
  threshold: 0.9,
  verify: [["bun", "test", "tests/verify/protections-explore.test.ts", "-t", "PROT-GCAS|PROT-GROUND"]],
  mutants(read) {
    const out: Mutant[] = [...stepMutants(read, "src/controller/gcas.ts", "gcasArmed")];
    const file = "src/controller/spaceguard.ts";
    const sf = src(file, read(file));
    const f = fnNamed(sf, "spaceGuardStep");
    if (f?.body)
      walk(f.body, (n) => {
        if (ts.isVariableDeclaration(n) && n.name.getText(sf) === "armed" && n.initializer)
          for (const after of ["true", "false"])
            out.push({
              id: `rule-disabled:controller/spaceguard.ts:${lineOf(sf, n.initializer.getStart(sf))}:spaceGuardStep:armed→${after}`,
              file,
              line: lineOf(sf, n.initializer.getStart(sf)),
              op: "rule-disabled",
              before: n.initializer.getText(sf),
              after,
              start: n.initializer.getStart(sf),
              end: n.initializer.getEnd(),
            });
      });
    return out;
  },
};

/** The A320's flight phases (V10 lot 10): the FMGC's rules that set the phase or go around (a320/fmgc/fmgc.ts step), each turned
 *  off and each of its conditions' terms taken away; TOGA's « set » latch; goAround's statements. */
const A320_PHASES_DOMAIN: Domain = {
  id: "a320-phases",
  text: "the A320's flight phases: a320/fmgc/fmgc.ts step's rules on this.phase and the go-around, TOGA's latch, goAround",
  threshold: 0.9,
  verify: [["bun", "test", "tests/verify/a320-phases-explore.test.ts"]],
  equivalent: {
    '[this.phase === "takeoff"] !i.onGround→true':
      "on the wheels the height is the radio altitude's — 0 at the field —: never past the acceleration height",
    '[this.phase === "climb" || this.phase === "descent"] !i.onGround→true':
      "the ALT modes held on the wheels, the FCU at the field's height: a climb landed becomes a cruise there — both end « done » " +
      "at 30 kt, nothing flown in between (the rollout's speeds are the pilot's)",
    "[i.detent >= 6] i.detent >= 6→true": "the latch set below TOGA is cleared by the next statement (detent < 6): the same latch",
    "[i.onGround] i.onGround→true":
      "in the air an A320 never flies under 30 kt over the ground (its VLS over 110 kt: a headwind of 80 kt and more in the circuit)",
  },
  mutants(read) {
    const out: Mutant[] = [];
    const file = "src/a320/fmgc/fmgc.ts";
    const sf = src(file, read(file));
    const push = (op: Mutant["op"], n: ts.Node, after: string, fn: string, tag: string) =>
      out.push({
        id: `${op}:a320/fmgc/fmgc.ts:${lineOf(sf, n.getStart(sf))}:${fn}:${tag}`,
        file,
        line: lineOf(sf, n.getStart(sf)),
        op,
        before: n.getText(sf),
        after,
        start: n.getStart(sf),
        end: n.getEnd(),
      });
    const step = fnNamed(sf, "step");
    if (!step?.body) throw new Error(`${file}: no step`);
    const PHASE = /this\.phase =|this\.goAround\(|this\.togaSet = /;
    for (const s of step.body.statements) {
      if (ts.isIfStatement(s) && PHASE.test(s.thenStatement.getText(sf))) {
        push("rule-disabled", s.expression, "false", "step", "rule→false");
        // (each term of the condition's « && » taken away)
        const terms: ts.Expression[] = [];
        const split = (e: ts.Expression) => {
          if (ts.isParenthesizedExpression(e)) return split(e.expression);
          if (ts.isBinaryExpression(e) && e.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) {
            split(e.left);
            split(e.right);
          } else terms.push(e);
        };
        split(s.expression);
        const head = terms[0]!.getText(sf);
        if (terms.length > 1) terms.forEach((t) => push("guard-disabled", t, "true", "step", `[${head}] ${t.getText(sf)}→true`));
      }
      // (TOGA's latch and the landing's phases: their statements)
      if (ts.isExpressionStatement(s) && /this\.toga(Was|Set) =/.test(s.getText(sf))) push("statement-removed", s, "", "step", "latch");
      if (ts.isVariableStatement(s) && /const airPhase/.test(s.getText(sf)))
        for (const d of s.declarationList.declarations)
          if (d.initializer) push("rule-disabled", d.initializer, "false", "step", "airPhase→false");
    }
    const ga = fnNamed(sf, "goAround");
    if (ga?.body)
      for (const s of ga.body.statements)
        if (ts.isExpressionStatement(s) && !/void /.test(s.getText(sf))) push("statement-removed", s, "", "goAround", "stmt");
    return out;
  },
};

/** The statements of a function whose text matches `re` — each removed, an `if`'s guard made never true —: the lines that carry
 *  one rule in a long function (netsession.ts frame: 560 lines, the room's pruning a handful of them). */
function stmtMutants(read: (file: string) => string, file: string, name: string, re: RegExp): Mutant[] {
  const out: Mutant[] = [];
  const sf = src(file, read(file));
  const f = fnNamed(sf, name);
  if (!f?.body) throw new Error(`${file}: no function ${name}`);
  const add = (op: Mutant["op"], node: ts.Node, after: string, tag: string) =>
    out.push({
      id: `${op}:${file.replace(/^src\//, "")}:${lineOf(sf, node.getStart(sf))}:${name}:${tag}`,
      file,
      line: lineOf(sf, node.getStart(sf)),
      op,
      before: node.getText(sf),
      after,
      start: node.getStart(sf),
      end: node.getEnd(),
    });
  walk(f.body, (n) => {
    // (an `if` by its own branch only — not its `else if` chain: frame's 40 event kinds were all taken for the rule, 9 Dec 2026)
    const text = ts.isIfStatement(n) ? n.thenStatement.getText(sf) : n.getText(sf);
    const own = ts.isExpressionStatement(n) || ts.isIfStatement(n) || ts.isForOfStatement(n);
    if (!own || !re.test(text)) return;
    // (an `if` holding the rule: its guard; the rule's line: its statement)
    if (ts.isIfStatement(n)) add("guard-disabled", n.expression, "false", n.expression.getText(sf).slice(0, 40));
    else add("statement-removed", n, ";", n.getText(sf).slice(0, 40));
  });
  if (!out.length) throw new Error(`${file} ${name}: no statement matches ${re}`);
  return out;
}

// ———————————————————————— one domain per explorer (9 Dec 2026, the proof map's lot 4) ————————————————————————
// Each explorer proves a function of the game: its domain mutates that function and asks the explorer to see each mutant. An
// explorer without a domain says why in its registry entry (src/verify/explorers.ts `noMutation`).

const MODES_DOMAIN: Domain = {
  id: "modes",
  text: "the game's modes: game/modes.ts planMode (every change asked, accepted or refused)",
  threshold: 0.9,
  verify: [["bun", "test", "tests/verify/modes-explore.test.ts", "-t", "every change accepted"]],
  mutants: (read) => stepMutants(read, "src/game/modes.ts", "planMode"),
};

const VESSELS_DOMAIN: Domain = {
  id: "vessels",
  text:
    "the spacecraft taken and let go: controller/fleet.ts switchVessel (its spacecraft half — the F-35's and the A320's, put on " +
    "a runway by the page's hook, is flown by flight-explore's worlds, out of this domain), controller/release.ts releaseFlight",
  threshold: 0.9,
  equivalent: {
    "statement-removed:controller/fleet.ts:switchVessel:this.pilot.omega = [0, 0, 0];":
      "said three times: newFlight(), a few lines above, sets it (pilot.ts), and placeOnPose(), a few below, again",
    "statement-removed:controller/fleet.ts:switchVessel:this.outside.dist = VESSELS[id].viewDist":
      "settleMount(), the very next line, sets the same (piloting.ts)",
    "statement-removed:controller/fleet.ts:switchVessel:this.recovering = null;":
      "clearAircraftModes(), a few lines above, has let go of it: « recover » is one of the automations releaseGuidance ends (guidance.ts)",
    "statement-removed:controller/fleet.ts:switchVessel:this.rolling = null;": "settleMount(), a few lines above, sets it (piloting.ts)",
    "comparison-flipped:controller/fleet.ts:switchVessel:Math.hypot(...to.w) > 0": "a turn of nothing: the zero placeOnPose() has just set",
  },
  verify: [
    // (its lines asked one by one first — 30 Dec 2026: the explorer's two sequences saw 24 of its 116 mutants)
    ["bun", "test", "--bail", "tests/craft-taken.test.ts"],
    ["bun", "test", "tests/verify/vessel-explore.test.ts", "-t", "every automation engaged|after each automation"],
  ],
  mutants: (read) => {
    // (switchVessel's aircraft branch — `if (!to && isAircraft(id) && this.onJetStart) { … }` —: out, said in the text)
    const file = "src/controller/fleet.ts";
    const sf = src(file, read(file));
    const jet = fnNamed(sf, "switchVessel")!.body!.statements.find(
      (s) => ts.isIfStatement(s) && s.expression.getText(sf).includes("isAircraft(id)"),
    )!;
    const [a, b] = [jet.getStart(sf), jet.getEnd()];
    return [
      ...stepMutants(read, file, "switchVessel", { words: /toast|say\(|onPilotMessage|onRadio/ }).filter(
        (m) => m.start < a || m.start >= b,
      ),
      ...stepMutants(read, "src/controller/release.ts", "releaseFlight"),
    ];
  },
};

const MOUNTS_DOMAIN: Domain = {
  id: "mounts",
  text: "the views aboard: controller/piloting.ts cycleMount, craftMounts (the view kept only if the craft has it)",
  threshold: 0.9,
  verify: [["bun", "test", "tests/verify/mount-explore.test.ts", "-t", "every chain of view"]],
  mutants: (read) => ["cycleMount", "craftMounts"].flatMap((f) => stepMutants(read, "src/controller/piloting.ts", f)),
};

const AAR_LAW_DOMAIN: Domain = {
  id: "aar-law",
  text: "the refuelling's law in a closed loop: controller/aar.ts aarJet (a law: bounds taken away, terms turned; no strictness flip)",
  threshold: 0.9,
  // (26 Dec 2026, on GitHub's runner: 142 of its 153 mutants in 350 min)
  shards: 3,
  verify: [
    // (31 Dec 2026: each step judged — the pilot's hands, the waits, the fuel, what is shown —, under a minute, before the grid's five:
    // the grid alone, how the flight ends, let 97 mutants of 153 through)
    ["bun", "test", "--bail", "tests/verify/aar-steps-explore.test.ts"],
    ["bun", "test", "tests/verify/aar-law-explore.test.ts", "-t", "every case of the grid"],
  ],
  mutants: (read) => stepMutants(read, "src/controller/aar.ts", "aarJet", { flips: false, law: true }),
};

const COMBAT_DOMAIN: Domain = {
  id: "combat",
  text: "the fight: controller/combat.ts combatStart, combatEnd, combatTrigger (the triggers, the weapons' rule, the end)",
  threshold: 0.9,
  verify: [["bun", "test", "tests/verify/combat-explore.test.ts", "-t", "the triggers"]],
  mutants: (read) =>
    ["combatStart", "combatEnd", "combatTrigger"].flatMap((f) =>
      stepMutants(read, "src/controller/combat.ts", f, { words: /toast|say\(|onRadio|onPilotMessage|audio|sfx/ }),
    ),
};

const DRONE_DOMAIN: Domain = {
  id: "drone",
  text:
    "the flown drone in the game (PLAN-DRONE-SIM-AAA DS2f): controller/droneflight.ts — taken, parked, taken back, armed, its " +
    "modes, relaunched, its OSD's and lens's answers —, drone/api.ts — __bh.drone and TARS's tool —, ⌫'s part (release.ts); " +
    "DS3: its radio (input/radio.ts — the preset, the channels read, the switch ranges —, radio-cal.ts — the calibration wizard —, " +
    "radios.ts — the radio found, its profile kept), its game pad (input/dronepad.ts) and droneStep's merging of them; DS4: its " +
    "collisions (drone/colliders.ts — a sphere against prisms, trunks, crowns —, drone/flight.ts collide, strike, rimPoints — the " +
    "response, the props' damage, the ground under its back —, drone/world-colliders.ts — the game's solids in its frame), the pack " +
    "past empty (battery.ts), the turtle and the solids on __bh.drone",
  threshold: 0.9,
  // (24–26 Dec 2026, on GitHub's runner: 275 min, then 454 and 314 of its 762 mutants in 350 min)
  shards: 5,
  verify: [
    // (the quick ones first — a mutant they kill costs seconds, not the explorer's minute: DS13's ALT HOLD, its barometer, the pad's
    // layout and the tactical map; DS6's settings, DS5's air)
    ["bun", "test", "tests/dronesim-althold.test.ts"],
    ["bun", "test", "tests/dronesim-tuning.test.ts", "tests/dronesim-diff.test.ts", "tests/dronesim-tune-game.test.ts"],
    // (DS12: its ground revised under it)
    ["bun", "test", "tests/dronesim-flight.test.ts"],
    // (DS7: the photo drone — its laws against its owner's flights, in the game, explored: seconds each)
    ["bun", "test", "tests/dronesim-photo.test.ts", "tests/dronesim-photo-game.test.ts"],
    ["bun", "test", "tests/verify/drone-explore.test.ts", "-t", "photo drone explored"],
    // (DS8: the whoops and the 7″ — their annex's checks, the pack solved with the motors, the way home, their chase, in the game,
    // explored)
    [
      "bun",
      "test",
      "tests/dronesim-presets-ds8.test.ts",
      "tests/dronesim-home.test.ts",
      "tests/dronesim-families-game.test.ts",
      "tests/drone-osd.test.ts",
      "tests/dronesim-sound.test.ts",
    ],
    ["bun", "test", "tests/verify/drone-explore.test.ts", "-t", "DS8"],
    ["bun", "test", "tests/dronesim-air.test.ts", "tests/dronesim-air-flight.test.ts", "tests/dronesim-colliders.test.ts"],
    ["bun", "test", "tests/verify/drone-explore.test.ts", "-t", "DSIM-1"],
    // (DS10b: taken from an aircraft's seat, set down past its nose — DRONE_CLEAR_STEPS; the explorer's courtyard sees its walls)
    ["bun", "test", "tests/dronesim-lesson-game.test.ts", "-t", "listed with their mode"],
    // (what the explorer's Earth cannot show: the Moon refused, the ground not in yet, a drone left 33 km away set down anew)
    ["bun", "test", "tests/dronesim-game.test.ts", "tests/dronesim-api.test.ts"],
    // (DS3: the radio, its wizard, the pad — their unit witnesses, the radio flying the real controller)
    ["bun", "test", "tests/dronesim-radio.test.ts"],
    // (DS4: the shapes, the response, the world, the damage in the game)
    [
      "bun",
      "test",
      "tests/dronesim-colliders.test.ts",
      "tests/dronesim-collide.test.ts",
      "tests/dronesim-world.test.ts",
      "tests/dronesim-damage.test.ts",
      "tests/dronesim-core.test.ts",
    ],
    // (DS10/DS10b: a race or a lesson ends with the drone left, begins again with ⇧X; the 3D motors: the throttle's middle — judged
    // until 30 Dec 2026 in the domains race and lesson, or nowhere)
    ["bun", "test", "tests/dronesim-race-game.test.ts", "-t", "leaving the drone ends its race"],
    ["bun", "test", "tests/dronesim-lesson-game.test.ts", "-t", "the drone left ends it"],
    ["bun", "test", "tests/dronesim-3d.test.ts"],
    // (DS6: the settings in flight — DSIM-6's explorer)
    ["bun", "test", "tests/verify/drone-explore.test.ts", "-t", "settings explored"],
  ],
  equivalent: {
    "droneStart:this.pilot.omega = [0, 0, 0]": "as the throttle: switchVessel's pilot.newFlight() sets omega to 0 after droneStart",
    "droneStart:Math.hypot(p[0] - qm[0]":
      "the keep's bound against a continuous distance: a flip changes only a drone parked exactly 20 000 m away",
    // (DS3: ties of continuous readings — a stick, a channel's move, a switch's spread — where both sides of the tie give the same)
    "stickValue:raw >= c.mid": "at raw = mid both branches give 0: the tie changes nothing",
    "RadioCalibration.observe:Math.abs(p - us) < 150":
      "a mode position exactly 150 µs from one already seen: a tie of a continuous reading, the switch's positions are ≥ 250 µs apart",
    // (the comparison only: the guard-disabled mutant of the same condition is a real defect, counted)
    "comparison-flipped:input/radio-cal.ts:RadioCalibration.moved:Math.abs(by) >= MOVED":
      "a channel moved exactly half its travel: a tie of a continuous reading",
    "RadioCalibration.moved:Math.abs(by) > Math.abs(best.by)":
      "two channels moved by exactly the same amount: a tie of continuous readings (which one is the player's move is undecidable)",
    "RadioCalibration.canNext:(this.hi[i] ?? l) - l > 1.2": "a travel of exactly 1.2: a tie of continuous readings",
    "RadioCalibration.next:m.by < 0": "m.by is ±0.5 at least (moved()): never 0, so < and <= agree",
    "RadioCalibration.next:m.by > 0": "m.by is ±0.5 at least (moved()): never 0, so > and >= agree",
    "DronePad.step:(buttons[Number(i)] ?? 0) > 0.5": "A, X and Y are digital (0 or 1 in the standard mapping): never exactly 0.5",
    "DronePad.step:b > 0.5": "A, X and Y are digital (0 or 1 in the standard mapping): never exactly 0.5",
    // (DS4)
    "DroneFlight.collide:!list.length":
      "the empty set's early return only skips the loop, whose spheres all find nothing: away from every shape their « inside » " +
      "was reset at their first step out; one still in a shape that left the set rests against it, its speed into it under " +
      "STRIKE_MIN_MS — resetting it then strikes nothing (tests/dronesim-collide.test.ts: thrown again after the set emptied)",
    // (DS5. The noise's generator, mulberry32: its rounds mix bits, its statistics are what the flight reads — each of these five
    // measured on 200 000 draws (11 Dec 2026, a probe off the repository): mean 0.500, variance 1/12 within 0.6 %, lag-1
    // correlation under 0.006, a χ² of consecutive pairs on 10 × 10 cells 111–115 for 99 degrees of freedom (the original's 90),
    // its Box–Muller normal's variance 1.000 and kurtosis 2.96–3.01: a generator as good, not a defect the flight can show)
    "uniform:t = Math.imul(t ^ (t >>> 15), t | 1)": "one mixing round of mulberry32 left out: the draws' statistics unchanged",
    "uniform:t ^= t + Math.imul(t ^ (t >>> 7)": "one mixing round of mulberry32 left out: the draws' statistics unchanged",
    "uniform:t + Math.imul(t ^ (t >>> 7)": "a mixing round's sum turned: the draws' statistics unchanged",
    "uniform:a.seed + 0x6d2b79f5": "the Weyl sequence stepped backwards: the same period, the draws' statistics unchanged",
    "uniform:((t ^ (t >>> 14)) >>> 0) + 1":
      "the draw (h − 1)/(2³² + 1) instead of (h + 1)/(2³² + 1): the same but for a hash h of exactly 0 (once in 2³²), a shift of 2/2³²",
    // (the noise is a zero-mean, symmetric process: its sign is not a property of the flight)
    "rotorAir:c * n + Math.sqrt(1 - c * c) * g":
      "the innovation subtracted: g is a standard normal, symmetric and independent of n — the process has the same law",
    "rotorAir:1 + sig * n": "the thrust × (1 − σn): n is a zero-mean symmetric noise, the factor has the same law",
    // (the box test before the outline's: a shortcut — a point outside the box is outside the outline)
    "floorUnder:x < c.box[0]": "the box's early rejection only skips the outline's crossing count, which finds the point outside too",
    // (the height bound: Weather.step bounds it itself — meanWind at 0.5 m, dryden at 1 m, the shear at 0 —, wind.ts)
    "droneWind:Math.max(F.heightOverGround() ?? 0, 0)":
      "a height under the ground given to Weather.step: meanWind takes max(h, 0.5), dryden max(h, 1), the shear max(h, 0)",
    // (DS6: a profile's value not a finite number — clampTuning gives such a value its default itself, and it differs from it)
    'checkTuning:typeof v !== "number"':
      "a value not a finite number goes on to clampTuning, which returns the default for it (Number.isFinite does not coerce) — and the default differs from it, so it is said fixed all the same",
    // (DS7: the photo drone's position noise — zero-mean and symmetric: its sign the same law —, a stick at exactly its deadband,
    // a lens straight up, the controller's rates' kind already Betaflight's default, the pilot's phase, the lens's cache)
    "PhotoPilot.update:s.p[k]! + this.noise[k]!": "the position read ± a zero-mean, symmetric Gauss–Markov noise: the same law",
    "PhotoPilot.update:a * this.noise[k]! + b * sk * this.norma":
      "the innovation subtracted: a standard normal, symmetric and independent of the noise — the process has the same law",
    "stickCurve:a > deadband": "at a stick exactly at its deadband, (a − db)^pow is 0 as the shortcut's 0",
    // (its far look: no height given is −∞ — ≥ takes the scene's own frame's: −∞ + a finite number, −∞ again; a height given is over −∞)
    "comparison-flipped:drone/world-colliders.ts:worldColliders:above > -Infinity":
      "at −∞ the other branch gives −∞ + a finite difference, −∞ all the same; every other height is over it both ways",
    "comparison-flipped:drone/world-colliders.ts:worldColliders:L.top - anchor.h < above":
      "a building's top exactly at the height looked over: a tie of continuous heights (the guard itself is judged)",
    "droneLensPose:n > 1e-6": "a nose exactly 1e-6 off the vertical: the heading from it or the fallback, the same within 1e-6",
    'photoFcConfig:c.rates.type = "actual"': "gameFcConfig's rate profile is already Betaflight's default kind, actual",
    "DroneFlight.place:this.navK = 0":
      "the phase of the pilot's 100 Hz updates after a placing: its first at the first step or within 10 ms — the same sticks, on the ground",
    "droneLensPose:R.lensOf = af": "a cache: without it the lens's eye is read from the model at each call — the same eye",
    // (DS14: the OSD's zero follows a disarmed drone on the ground each frame — droneStep —, and a drone is always set down disarmed)
    "droneSetDown:prev.homeH = prev.flight.geodetic().h":
      "set down disarmed on the ground: droneStep's next frame zeroes its height there — DS14 —, the same zero a frame on",
    // (DS8: the way home's east components — the local east has no vertical part, its third term 0 whatever its sign —, and its
    // wrap — rel ± 180 differ by 360, one turn of the modulo)
    "homeWay:d[0]! * A.e[0] + d[1]! * A.e[1] + d[2]": "the east axis's third component is 0: its term's sign changes nothing",
    "homeWay:w[0] * A.e[0] + w[1] * A.e[1] + w[2]": "the east axis's third component is 0: its term's sign changes nothing",
    "homeWay:rel + 180": "rel − 180 and rel + 180 differ by 360°: the same angle after the modulo",
    "drone/api.ts:mode:!flown()":
      "every way on refuses a drone not flown itself (droneSystem, droneSetMode, dronePhotoMode: « No drone flown ») — the guard says it first, the same words",
    // (DS6: droneRetune's shortcut and the loop's part — the rates and gains do not depend on the loop's rate)
    "droneRetune:!ch.size":
      "nothing changed: no part is in the set, nothing is retuned or said, and R.tuned is set to settings equal to it — the shortcut only",
    "droneRetune:live.droneLoopKhz = R.craft.droneLoopKhz":
      "retune takes only the rate profile and the PID profile from fcConfigOf(live); the loop sets looptimeUs alone, which retune never reads",
    // (DS13: ALT HOLD's engagement sets throttleOut and valid at the end of the same run; the barometer's noise and drift are zero-mean
    // and symmetric — their sign is the same law; a stepRange index past the table reads NaN, never nearer; a splice of 0 removes none)
    "althold.ts:AltHold.update:this.throttleOut = 0 #1":
      "engaged, the same run ends by writing throttleOut: its reset at engagement is overwritten before it is read",
    "althold.ts:AltHold.update:this.valid = false #1":
      "engaged, the same run ends by setting valid: its reset at engagement is overwritten before it is read",
    "sign-flipped:drone/altitude.ts:AltitudeEstimator.step:this.drift * k + this.spec.driftM":
      "the drift's innovation is a standard normal draw times σ: its sign flipped is the same Gauss-Markov law",
    "sign-flipped:drone/altitude.ts:AltitudeEstimator.step:heightM + this.drift":
      "the reading's drift and noise are zero-mean, symmetric: subtracted they are the same law (the drift witness sees it gone, not turned)",
    "comparison-flipped:ui/drone-map.ts:stepRange:k < DRONE_MAP_RANGES.length":
      "the index past the table reads undefined: its distance NaN is never nearer, the step kept",
    "comparison-flipped:ui/drone-map.ts:addTracePoint:trail.length > TRACE_MAX":
      "at exactly TRACE_MAX the splice removes length − TRACE_MAX = 0 points: nothing",
    // (DS12: followGround's set-down of a drone that waited for its ground — while it waits step() runs no contact nor dynamics)
    "DroneFlight.followGround:s.v.fill(0)":
      "while it waits nothing moves: step() returns before the dynamics, and place() zeroed its velocity — it is 0 already",
    "DroneFlight.followGround:s.w.fill(0)":
      "while it waits nothing moves: step() returns before the dynamics, and place() zeroed its rates — they are 0 already",
    "DroneFlight.followGround:this.stick.fill(null)": "while it waits contact() never runs: its sticking points are the null place() left",
    "DroneFlight.followGround:this.onGround = true":
      "the frame's steps follow at once, and the first one's contact() sets onGround afresh from the contact points",
    "DroneFlight.followGround:dz === 0": "the shortcut only: with dz 0 every height it adds is unchanged",
    "DroneFlight.followGround:rotation(s.q, this.R)":
      "R is the last step's contact() attitude, one 8 kHz step older: the contact points move < 1 mm in it, under PLACED_DEPTH_M's 5 mm",
    "comparison-flipped:drone/flight.ts:DroneFlight.followGround:s.v[2]! < 0":
      "< → <= differs only at a vertical speed of exactly 0, which it sets to 0",
  },
  mutants: (read) =>
    numbered(
      distinct([
        ...[
          "droneStart",
          "droneInSolid",
          "droneSetDown",
          "droneLeave",
          "droneSystem",
          "droneArmSay",
          "droneSetMode",
          "droneRelaunch",
          "droneArm",
          "flownRun",
          "flownDrone",
          "droneOsdState",
          "droneLens",
        ].flatMap((f) =>
          // (out, as words: what is only said — the pilot's messages)
          stepMutants(read, "src/controller/droneflight.ts", f, { words: /onPilotMessage/ }),
        ),
        ...stepMutants(read, "src/controller/release.ts", "releaseFlight").filter((m) => /crashflip|turtle|D\b|D\?/.test(m.before)),
        // (DS3: the radio and the pad)
        ...["readRadio", "stickValue", "throttleValue", "radioPreset", "radioChannels"].flatMap((f) =>
          stepMutants(read, "src/input/radio.ts", f),
        ),
        ...["observe", "moved", "canNext", "next", "skip", "profile"].flatMap((f) =>
          stepMutants(read, "src/input/radio-cal.ts", `RadioCalibration.${f}`, { words: /why|seen/ }),
        ),
        ...stepMutants(read, "src/input/dronepad.ts", "DronePad.step"),
        ...["find", "read", "save", "forget"].flatMap((f) => stepMutants(read, "src/input/radios.ts", `RadioControls.${f}`)),
        ...stepMutants(read, "src/input/radios.ts", "storedRadios"),
        ...stepMutants(read, "src/drone/api.ts", "radio"),
        // (DS4: the collisions, the props, the pack past empty, the turtle and the solids. The shapes' comparisons are all against
        // continuous measures — distances, depths, heights, a point's side of an edge —: no strictness flips, a flip changes only an
        // exact tie (the oracle of tests/dronesim-colliders.test.ts judges every contact, ties left out). The same for the response's
        // depth, normal, force and speed bounds, the rims' tilt, the pack's charge and time constant, a deck's 2 m: not `prop >= 0`)
        ...["sphereContact", "vertical", "deepestContact", "prism", "frameMap"].flatMap((f) =>
          stepMutants(read, "src/drone/colliders.ts", f, { flips: false }),
        ),
        ...["DroneFlight.collide", "DroneFlight.strike", "rimPoints", "collisionSpheres"].flatMap((f) =>
          stepMutants(read, "src/drone/flight.ts", f, { continuous: /depth|K\.nz|fn < 0|vt > |speed|L > / }),
        ),
        ...stepMutants(read, "src/drone/world-colliders.ts", "worldColliders"),
        ...["cellOcv", "stepBattery"].flatMap((f) => stepMutants(read, "src/drone/battery.ts", f, { continuous: /soc|tau/ })),
        ...stepMutants(read, "src/drone/api.ts", "turtle"),
        ...stepMutants(read, "src/drone/api.ts", "solids", { continuous: /F\.ground\.h/ }),
        ...stepMutants(read, "src/drone/fc/controller.ts", "gameFcConfig"),
        // (DS-S20: the pad's right stick the drone's, never the look)
        ...stepMutants(read, "src/controller/lens.ts", "advanceMethod").filter((m) => /look = undefined/.test(m.before)),
        ...stepMutants(read, "src/controller/droneflight.ts", "droneStep").filter((m) =>
          /dronePadOut|RR\b|RR\.|padThr|radioOwns|\bD\./.test(m.before),
        ),
        // (DS5: the air. Its laws against continuous measures — a height, a descent's share of vh, a speed —: no strictness flips; each
        // bound taken away and each sum's term turned instead (law). The rotors' gaps, the floors under their hubs, the game's wind)
        ...["groundGain", "fade", "ringFactor", "washSigma", "ringLag", "inducedVh", "uniform", "rotorAir"].flatMap((f) =>
          stepMutants(read, "src/drone/air.ts", f, { flips: false, law: true }),
        ),
        ...stepMutants(read, "src/drone/colliders.ts", "floorUnder", { flips: false }),
        ...stepMutants(read, "src/drone/flight.ts", "DroneFlight.groundGaps", { flips: false, law: true }),
        ...stepMutants(read, "src/drone/flight.ts", "DroneFlight.advance", { law: true }).filter((m) => /floor/.test(m.before)),
        ...stepMutants(read, "src/drone/dynamics.ts", "stepDynamics", { law: true }).filter((m) => /rotorAir|\bair\b/.test(m.before)),
        ...stepMutants(read, "src/controller/droneflight.ts", "droneWind", { law: true }),
        // (DS6: the settings. The table — its readers and writers, its clamp, the airframe's laws (a sum's term turned) —, Betaflight's
        // diff read and written, the profiles kept and checked, the handle's acts, the settings taken in flight or at the relaunch)
        ...["readOf", "tuningOf", "clampTuning", "fcConfigOf", "tuningChanges", "tuningFrom", "nominalMahOf"].flatMap((f) =>
          stepMutants(read, "src/drone/tuning.ts", f),
        ),
        ...stepMutants(read, "src/drone/tuning.ts", "airframeOf", { law: true }),
        ...["readDiff", "writeDiff"].flatMap((f) => stepMutants(read, "src/drone/bf-diff.ts", f)),
        ...["checkTuning", "profileName", "readProfiles", "saveProfile", "deleteProfile", "exportProfiles", "importProfiles"].flatMap((f) =>
          stepMutants(read, "src/drone/profiles.ts", f),
        ),
        ...["profiles", "profile", "importDiff", "exportDiff", "importProfiles", "resetTuning"].flatMap((f) =>
          stepMutants(read, "src/drone/api.ts", f),
        ),
        ...["makeDroneFlight", "droneCraftPending", "droneRemake", "droneRetune"].flatMap((f) =>
          stepMutants(read, "src/controller/droneflight.ts", f, { words: /onPilotMessage/ }),
        ),
        ...stepMutants(read, "src/drone/fc/controller.ts", "FlightController.retune"),
        // (DS7: the photo drone. Its pilot's laws against continuous measures — speeds, tilts, heights —: no strictness flips, each
        // bound taken away and each sum's term turned (law); its sticks' curves, its controller, its modes, its gimbal, its lens, its
        // place in the flight (DroneFlight.step's pilot), ⌫'s part, the preset chosen; Glauert's edgewise inflow)
        ...["PhotoPilot.update", "PhotoPilot.release", "PhotoPilot.limits"].flatMap((f) =>
          stepMutants(read, "src/drone/photo.ts", f, { flips: false, law: true }),
        ),
        // (13 Dec 2026: its acceleration's ramp as a vector, its heading's error — the heading held through a travelling)
        ...["stickCurve", "photoFcConfig", "stepToward", "headingError"].flatMap((f) => stepMutants(read, "src/drone/photo.ts", f)),
        ...stepMutants(read, "src/drone/prop.ts", "edgewiseInflow", { flips: false, law: true }),
        ...stepMutants(read, "src/drone/dynamics.ts", "stepDynamics", { law: true }).filter((m) =>
          /edgewise|kt0|disk|\bvh\b/.test(m.before),
        ),
        ...stepMutants(read, "src/drone/flight.ts", "DroneFlight.step").filter((m) => /nav|every|navRadio|\br = /.test(m.before)),
        ...stepMutants(read, "src/drone/flight.ts", "DroneFlight.place").filter((m) => /nav/.test(m.before)),
        // (DS12: the ground revised under it — set on it once known, carried standing, set on top in the air — and its wait before)
        // (DS13: Betaflight's ALT HOLD — its law (continuous: no flips, each term turned), its engagement and Angle in the arming, its
        // task in the controller, its throttle in the mixer —, the barometer's estimate, the pad's stick under it, its switch (droneSystem,
        // ⌫, __bh), the tactical map's geometry and trace)
        ...stepMutants(read, "src/drone/fc/althold.ts", "AltHold.update", { flips: false, law: true }),
        ...["AltHold.hoverPwm", "AltHold.hover01", "altHoldStickThrottle"].flatMap((f) => stepMutants(read, "src/drone/fc/althold.ts", f)),
        ...stepMutants(read, "src/drone/fc/arming.ts", "Arming.onRx").filter((m) => /altHold|altitudeAvailable/.test(m.before)),
        ...stepMutants(read, "src/drone/fc/controller.ts", "FlightController.loop").filter((m) =>
          /altHold|altitude|nextAltUs/.test(m.before),
        ),
        ...stepMutants(read, "src/drone/fc/mixer.ts", "Mixer.step").filter((m) => /autopilotThrottle/.test(m.before)),
        // (the hover each airframe's ALT HOLD is given — in the throttle channel's µs, found through the mixer — and its setting at the
        // flight's start; the bisection's own `<` against a continuous duty is a tie only, and its 30 halvings made 31 move the
        // throttle by < 1e-9 of its range — the same µs once rounded. Its setting in DroneFlight's constructor, a conditional
        // expression no mutant here reaches, is witnessed by tests/dronesim-althold.test.ts « DroneFlight sets it »)
        ...stepMutants(read, "src/drone/fc/controller.ts", "hoverPwmOf", { continuous: /dutyAt\(mid\)|i < 30/, law: true }),
        ...stepMutants(read, "src/drone/altitude.ts", "AltitudeEstimator.step", { flips: false, law: true }),
        ...stepMutants(read, "src/drone/airframe.ts", "hasBaro"),
        ...stepMutants(read, "src/drone/flight.ts", "DroneFlight.step").filter((m) => /baro/.test(m.before)),
        ...stepMutants(read, "src/controller/droneflight.ts", "droneSystem").filter((m) => /altHold|althold|hasBaro/.test(m.before)),
        ...stepMutants(read, "src/controller/droneflight.ts", "droneStep").filter((m) =>
          /altHold|traceS|addTracePoint|TRACE|homeH/.test(m.before),
        ),
        ...["droneMapData", "droneRelaunch"].flatMap((f) =>
          stepMutants(read, "src/controller/droneflight.ts", f).filter((m) => f === "droneMapData" || /trail/.test(m.before)),
        ),
        ...stepMutants(read, "src/controller/release.ts", "releaseFlight").filter((m) => /altHold/.test(m.before)),
        ...stepMutants(read, "src/drone/api.ts", "altHold"),
        ...["stepRange", "heightColour", "droneMapAt", "droneMapScale", "addTracePoint", "mapDistance"].flatMap((f) =>
          stepMutants(read, "src/ui/drone-map.ts", f),
        ),
        ...stepMutants(read, "src/drone/flight.ts", "DroneFlight.followGround", { continuous: /deep|dz/ }),
        ...["DroneFlight.step", "DroneFlight.place"].flatMap((f) =>
          stepMutants(read, "src/drone/flight.ts", f).filter((m) => /seated/.test(m.before)),
        ),
        ...stepMutants(read, "src/drone/flight.ts", "DroneFlight.advance").filter((m) => /\bwas\b|G0|followGround/.test(m.before)),
        // (the preset's own reader; airframeOf, fcConfigOf, tuningChanges, tuningFrom and checkTuning — their DS7 lines among them — are
        // DS6's above)
        ...stepMutants(read, "src/drone/tuning.ts", "presetOf"),
        ...["dronePhotoMode", "homeDistance", "droneLensPose"].flatMap((f) => stepMutants(read, "src/controller/droneflight.ts", f)),
        ...stepMutants(read, "src/controller/droneflight.ts", "droneStep").filter(
          (m) => /photo|climb|gimbal|GIMBAL/.test(m.before) && !/dronePadOut|RR\b|RR\.|padThr|radioOwns|\bD\./.test(m.before),
        ),
        ...stepMutants(read, "src/controller/release.ts", "releaseFlight").filter((m) => /nav/.test(m.before)),
        ...["gimbal", "mode"].flatMap((f) => stepMutants(read, "src/drone/api.ts", f)),
        // (DS8: the pack's voltage solved with its motors (a law: each term turned), the way home, the chase's size — continuous, their
        // bounds' strictness the same value on either side: no flips —, the OSD's way home and its distance's words. hasGps, the OSD's
        // ternaries and __bh's field give no mutant: their unit tests and DSIM-F:HOME hold them)
        ...stepMutants(read, "src/drone/dynamics.ts", "packVoltage", { flips: false, law: true }),
        ...stepMutants(read, "src/controller/droneflight.ts", "homeWay", { flips: false, law: true }),
        ...stepMutants(read, "src/controller/droneflight.ts", "droneOsdState").filter((m) => /home|hasGps/.test(m.before)),
        ...stepMutants(read, "src/ui/drone-osd.ts", "osdDistance"),
        // (DS9: the drone's voice — its frequencies and levels, continuous: no flips, each sum's term turned —, the sound read in the
        // game (its rotors, its strikes heard once), the director handing it to the engine with the rocket silent. The engine's Web
        // Audio graph itself: out (no Web Audio in bun) — the e2e drone-sound reads its spectrum)
        ...["droneVoice", "mainBpf"].flatMap((f) => stepMutants(read, "src/audio/drone-voice.ts", f, { flips: false, law: true })),
        ...stepMutants(read, "src/controller/droneflight.ts", "droneSound"),
        ...stepMutants(read, "src/audio/director.ts", "SoundDirector.update").filter((m) => /drone/.test(m.before)),
      ]),
    ),
};

/** The same mutant listed twice — two filters of one function both taking it (DS13's ALT HOLD lines matched by an earlier lot's
 *  filter too) — run once: the same file, place and change. */
function distinct(ms: Mutant[]): Mutant[] {
  const seen = new Set<string>();
  return ms.filter((m) => {
    const k = `${m.file}:${m.start}:${m.end}:${m.after}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** Mutants whose id repeats (the same text mutated at two places of one line) told apart: #2, #3 after the first. */
function numbered(ms: Mutant[]): Mutant[] {
  const seen = new Map<string, number>();
  return ms.map((m) => {
    const n = (seen.get(m.id) ?? 0) + 1;
    seen.set(m.id, n);
    return n > 1 ? { ...m, id: `${m.id}#${n}` } : m;
  });
}

const RACE_DOMAIN: Domain = {
  id: "race",
  text:
    "the drone's races (PLAN-DRONE-SIM-AAA DS10): drone/race.ts — the gates on the WGS84 ellipsoid, crossed forwards inside their " +
    "frame, in order, the laps, the clock to the hundredth, the ghost's tape, the local board —, drone/racepilot.ts — the " +
    "demonstration flying the sticks —, drone/courses.ts, the gates' solids, controller/dronerace.ts — the race in the game —, the " +
    "OSD's timing, ⌫ and __bh's race; its own domain (drone-explore's DS10 part), the drone domain's verification too slow for its " +
    "three hundred mutants",
  threshold: 0.9,
  // (the quickest first: the judge's unit tests in a second, the pilot's laps in seconds, the game's race in ten)
  verify: [
    ["bun", "test", "tests/dronesim-race.test.ts"],
    ["bun", "test", "tests/dronesim-racepilot.test.ts"],
    ["bun", "test", "tests/dronesim-race-game.test.ts"],
    ["bun", "test", "tests/verify/drone-explore.test.ts", "-t", "DS10"],
  ],
  equivalent: {
    "decodeTape:i < bin.length": "a typed array's write past its end is dropped, `charCodeAt` past the text's NaN: the same bytes",
    "gateColliders:G.c[k]! + G.r[k]! * x":
      "the gate's points are symmetric — its posts and bars at ±x, at y = 0, its bars' faces at ±z —: a term turned gives the " +
      "same solids, an outline's corners in another order",
    "gateColliders:c[2] + sy": "its two bars, at sy = ±1: turned, the same two in the other order",
    "droneRaceStep:!droneExtraSolids.has(D.flight)": "the gates' solids set again each frame: the same function, set again",
  },
  // (a sub-expression written twice on a line — the ghost's sample indices, the gate's posts — gives two mutants of one id: numbered)
  mutants: (read) =>
    numbered([
      // (DS10: the race's judge — the gates on the ellipsoid, crossed, in order, the laps, the clock to the hundredth —, its ghost and its
      // board; the demonstration's pilot (its sticks the controller's curves inverted, its law: no flips, each term turned); the
      // courses placed; the gates' solids; the race in the game — begun, left, the demonstration on and off, a stick, its frame judged,
      // its events, its state, its objects —; the OSD's timing; ⌫ and __bh. The gates' and the ghost's models are pictures: the e2e
      // drone-race sees them)
      // (continuous measures: a place against a frame's edge, a lap's time against the best, a sample's time — a flip changes an
      // exact tie only)
      ...["gateFrame", "crossGate", "RaceJudge.step", "RaceJudge.lapClock", "RaceJudge.bestLap", "raceTime", "gapSign"].flatMap((f) =>
        stepMutants(read, "src/drone/race.ts", f, { continuous: /Math\.abs\(|time < l/ }),
      ),
      ...["GhostRecorder.add", "GhostRecorder.finish", "decodeTape", "boardEnter"].flatMap((f) =>
        stepMutants(read, "src/drone/race.ts", f, { continuous: /lastT/ }),
      ),
      ...["ghostAt", "quatOfAxes", "axesOfQuat"].flatMap((f) => stepMutants(read, "src/drone/race.ts", f, { flips: false, law: true })),
      // (the bisections: a flip moves the found stick by its last halving — 2⁻³⁰ —, or asks the full stick at exactly its rate)
      ...["angleStick", "yawStick"].flatMap((f) => stepMutants(read, "src/drone/racepilot.ts", f, { flips: false })),
      ...[
        "RacePilot.aim",
        "RacePilot.fly",
        "cruiseSpeed",
        "isLow",
        "levelAccel",
        "climbWant",
        "verticalAccel",
        "yawRateFor",
        "hoverStep",
        "throttleFor",
      ].flatMap((f) => stepMutants(read, "src/drone/racepilot.ts", f, { flips: false, law: true })),
      ...["placeCourse", "courseAside"].flatMap((f) => stepMutants(read, "src/drone/courses.ts", f, { flips: false, law: true })),
      ...stepMutants(read, "src/drone/gate-model.ts", "gateColliders", { flips: false, law: true }),
      ...[
        "freshRace",
        "frameCourse",
        "droneRaceStart",
        "droneRaceStop",
        "droneRaceDemo",
        "handBack",
        "droneRaceFly",
        "droneRaceStep",
        "onEvent",
        "bestKept",
        "droneRaceState",
        "droneRaceObjects",
        "raceSolids",
        "missSaid",
        "lapSaid",
        // (continuous: a stick against its touch, a frame's seconds, a distance against the reach, a lap's time against the ghost's,
        // a miss's sides — a tie between them, a place exactly on the gate's axis —)
      ].flatMap((f) =>
        stepMutants(read, "src/controller/dronerace.ts", f, {
          continuous: /STICK_TOUCH|sec > 0|Math\.hypot|\.lap\b|ax > ay|e\.across > 0|e\.up > 0/,
        }),
      ),
      ...stepMutants(read, "src/ui/drone-osd.ts", "raceOsd"),
      ...stepMutants(read, "src/controller/release.ts", "releaseFlight").filter((m) => /droneRace|demonstration/.test(m.before)),
      ...["race", "demo"].flatMap((f) => stepMutants(read, "src/drone/api.ts", f)),
    ]),
};

/** (DS10b) The drone's lessons: drone/lessons.ts's run, controller/dronelesson.ts in the game, the OSD's lesson, __bh's. */
const LESSON_DOMAIN: Domain = {
  id: "lesson",
  text:
    "the drone's lessons (PLAN-DRONE-SIM-AAA DS10b): drone/lessons.ts — each step judged on the live samples, held as it asks, the " +
    "marks from what it read —, controller/dronelesson.ts — begun where the drone is, its gates or pad round it, judged each frame, " +
    "the best kept, ⇧X, left —, the OSD's lesson line, __bh's lesson; its own domain (drone-explore's DS10b part)",
  threshold: 0.9,
  verify: [
    ["bun", "test", "tests/dronesim-lessons.test.ts"],
    ["bun", "test", "tests/dronesim-lesson-game.test.ts"],
    ["bun", "test", "tests/verify/drone-explore.test.ts", "-t", "DS10b"],
  ],
  equivalent: {
    "say:e.marks <=": "a tie with the best kept: the same marks saved again and « best » said — no state differs, only the word",
    "droneLessonObjects:!E":
      "called only by sim.ts in the Earth's views (earthOthers, and the drone flown — on the Earth alone): earthView is never null there",
  },
  mutants: (read) =>
    numbered([
      // (continuous: a held time against its hold, a roll rate against its threshold)
      ...stepMutants(read, "src/drone/lessons.ts", "LessonRun.stepWith", { continuous: /holdS|rollRateDps\) > 200|dt > 0/ }),
      ...stepMutants(read, "src/drone/lessons.ts", "lessonGates"),
      ...[
        "droneLessonStart",
        "droneLessonStop",
        "droneLessonStep",
        "say",
        "droneLessonState",
        "droneLessonReset",
        "droneLessons",
        "droneLessonObjects",
      ].flatMap((f) => stepMutants(read, "src/controller/dronelesson.ts", f, { continuous: /sec > 0/ })),
      ...stepMutants(read, "src/controller/dronerace.ts", "startCourse"),
      ...stepMutants(read, "src/ui/drone-osd.ts", "lessonOsd"),
      ...stepMutants(read, "src/drone/api.ts", "lesson"),
    ]),
};

const DRONENET_DOMAIN: Domain = {
  id: "dronenet",
  text:
    "the drone in the room (PLAN-DRONE-SIM-AAA DS11): its block on the wire (net/visuals.ts — its airframe, rotors, props, wash), read " +
    "between samples (its mix), what the flown drone sends (controller/droneflight.ts droneNetOf), another's drone's model and " +
    "voice (controller/netcraft.ts), a room's drone race (game/match.ts — its course, lanes, results confirmed; the lane at the start), " +
    "the crew's drone block (net/instruments.ts, ui/crew-feed.ts, crew/draw/drone.ts); with drone-explore's DSIM-7",
  threshold: 0.9,
  verify: [
    // (the blocks' reading is one function for every craft: the helicopter's, the Shuttle's and the lights' own tests)
    ["bun", "test", "tests/dronesim-net.test.ts", "tests/dronesim-crew.test.ts", "tests/net-core.test.ts", "tests/heli-net.test.ts"],
    ["bun", "test", "tests/shuttle-net.test.ts", "tests/netlamps.test.ts"],
    ["bun", "test", "tests/verify/drone-explore.test.ts", "-t", "DSIM-7"],
    // (droneRaceStart's guards and its set-down — DS10a's own witnesses —; a race begun ending a lesson — DS10b's)
    ["bun", "test", "tests/dronesim-race-game.test.ts", "-t", "no drone flown|begun: the drone set down|the controller's own guards"],
    ["bun", "test", "tests/dronesim-lesson-game.test.ts", "-t", "a race begun or the drone left ends it"],
  ],
  equivalent: {
    "confirmDroneResult:Math.abs(sum - value) < 0.01":
      "a total exactly 0.01 s off its laps' sum, confirmed or not: a time told to the hundredth (its laps summed in floats) never sits " +
      "on that edge",
  },
  mutants: (read) =>
    numbered([
      ...stepMutants(read, "src/net/visuals.ts", "encodeDrone"),
      ...stepMutants(read, "src/net/visuals.ts", "readDrone"),
      ...stepMutants(read, "src/net/visuals.ts", "mix"),
      ...stepMutants(read, "src/controller/droneflight.ts", "droneNetOf"),
      ...stepMutants(read, "src/controller/droneflight.ts", "droneNet"),
      ...stepMutants(read, "src/controller/netcraft.ts", "droneAirframeOf"),
      ...stepMutants(read, "src/controller/netcraft.ts", "otherDroneVoice"),
      ...["droneCourseOf", "droneLane", "confirmDroneResult"].flatMap((f) => stepMutants(read, "src/game/match.ts", f)),
      ...stepMutants(read, "src/controller/dronerace.ts", "droneRaceStart"),
      ...stepMutants(read, "src/net/instruments.ts", "readDroneBlock"),
      ...stepMutants(read, "src/ui/crew-feed.ts", "droneInstrument"),
      ...stepMutants(read, "src/ui/crew-feed.ts", "droneCrew"),
      ...stepMutants(read, "src/crew/draw/drone.ts", "cellColour"),
      ...stepMutants(read, "src/crew/draw/drone.ts", "drawDrone", { continuous: /y > r\.y|y \+ \d+ < r\.y/ }),
    ]),
};

const TRACK_DOMAIN: Domain = {
  id: "track",
  text:
    "a drone's flight played (PLAN-DRONE-AAA D6): gis/drone-session.ts — the stops, the camera put on the drone and given back, " +
    "« heure du vol » —, gis/track-playback.ts — ▶, ⏸, ⌫, the time dragged, the settings, the frame, the pose published, the layers " +
    "pruned (the director's cuts are track-play's, unit-tested: out)",
  threshold: 0.9,
  verify: [["bun", "test", "tests/verify/track-play-explore.test.ts", "-t", "TRK-1…6 and the machine"]],
  equivalent: {
    "DroneSession.aim:this.viewSet = null":
      "read only at a release that has a « was » — set by an aim of the same playback, which sets viewSet below it",
    "comparison-flipped:gis/drone-session.ts": "sceneDate's « a second or more off »: a date exactly 1 s off set now or at the next frame",
    "TrackPlayback.play:this.keep(featureId, p)": "the refusal's keep: a refusal changes neither its settings nor its time",
    "TrackPlayback.stop:this.gen++":
      "an older preparation's outcome reaching an idle player changes nothing (ready, refuse act on « preparing »); a new ▶ " +
      "that prepares bumps the generation itself",
    "TrackPlayback.frame:p.state !== was": "it guards `told()` alone (its twin with `sinceKept` is out, a save's cadence)",
    "TrackPlayback.release:this.active === null":
      "a release with nothing active: the session's aim(null) finds no « was », no date to give back",
    "TrackPlayback.frame:this.d.trackOf(id) !== p.track":
      "a track gone is stopped at once by the GIS's change (prune — TRK-5 checks it at the removal); this guard is for a " +
      "track's object changed under it, which the GIS's cache never does",

    "TrackPlayback.prune:!exists(id)": "the players of tracks gone dropped: memory only — player() asks trackOf first",
    "TrackPlayback.prune:this.players.delete(id)": "as the guard above",
  },
  // (out, as words: `told()` and `refresh()` tell the interface, `cut()` the camera's spectator and head — no state of the playback —;
  // the time kept every 120 frames — `sinceKept` — a save's cadence; the director's lines — its cuts, track-play's, unit-tested)
  mutants: (read) => {
    const file = "src/gis/track-playback.ts";
    const director = new Set(
      read(file)
        .split("\n")
        .flatMap((l, i) => (/director|this\.dir\b/.test(l) ? [i + 1] : [])),
    );
    return [
      ...["DroneSession.now", "DroneSession.stop", "DroneSession.frame", "DroneSession.aim", "DroneSession.sceneDate"].flatMap((f) =>
        stepMutants(read, "src/gis/drone-session.ts", f, { words: /refresh\(\)|cut\(\)/ }),
      ),
      ...["play", "pause", "stop", "release", "seek", "set", "frame", "pose", "prune"]
        .flatMap((f) => stepMutants(read, file, `TrackPlayback.${f}`, { words: /told\(\)/ }))
        .filter((m) => !director.has(Number(/track-playback\.ts:(\d+):/.exec(m.id)?.[1]))),
    ].filter((m) => !/sinceKept/.test(m.id));
  },
};

const SESSION_DOMAIN: Domain = {
  id: "session",
  text: "who holds the flight: game/session.ts (paused in a room, the refcounted holders, holder)",
  threshold: 0.9,
  verify: [["bun", "test", "tests/verify/session-explore.test.ts", "-t", "every sequence of menus"]],
  mutants: (read) => ["paused", "holdPause", "holder"].flatMap((f) => stepMutants(read, "src/game/session.ts", f)),
};

const ROOMS_DOMAIN: Domain = {
  id: "rooms",
  text:
    "the network room's rules: net/crewcmd.ts CrewGate.pass and CrewInbox.pass (each id once, the pace), ui/netsession.ts " +
    "frame's and letGoOfLeavers' pruning (the links, the follow, a craft held), controller/formation.ts formOff",
  threshold: 0.9,
  equivalent: {
    // (each pair: the links pruned twice — frame on every frame, letGoOfLeavers when a member goes —, the craft let go twice; one
    //  alone keeps RDOCK-1/2. The witness RDOCK-2 takes both away — Map.delete a no-op on the links — and is seen.)
    // (keyed by the function and the statement, not the line: the drone's merge moved them 946 → 963, 1844 → 1885 — 10 Dec 2026,
    //  the bench then counted them as survivors)
    "frame:for (const [g, l] of this.links)":
      "frame's pruning of the links of a player gone: letGoOfLeavers prunes them too when the room's members change (RDOCK-2's " +
      "witness, both taken away, is seen)",
    "frame:!there(g) || !there(l.host)": "frame's pruning of the links of a player gone: letGoOfLeavers prunes them too",
    "frame:this.links.delete(g);": "frame's pruning of the links of a player gone: letGoOfLeavers prunes them too",
    "frame:ND && !there(": "frame's letting go of a craft held to a player gone: letGoOfLeavers lets it go too (RDOCK-1's own run)",
    "frame:own.netUndock();": "frame's letting go of a craft held to a player gone: letGoOfLeavers lets it go too",
    "letGoOfLeavers:":
      "letGoOfLeavers' pruning and letting go: frame prunes the links of a player gone and lets his craft go on the next frame " +
      "(RDOCK-2's witness, both away, is seen)",
    // (the bucket refused is the one already in the map — a sender's first order finds it full, 2·rate ≥ 1 —: written back to itself)
    "crewcmd.ts:CrewGate.pass:this.tokens.set #1":
      "the refused bucket stored again: it came from the map (a sender's first bucket is full, 2·rate ≥ 1, never refused)",
  },
  verify: [
    // (the pace on a clock of our own: GATE-1…3, INBOX-1/2 — instant)
    ["bun", "test", "tests/verify/room-explore.test.ts", "-t", "clock of our own"],
    // (what its pilot is left with, alone: the holds, the afterburner — formOff's own lines)
    ["bun", "test", "tests/formation-off.test.ts"],
    // (the quick one first — the orders' gate and pace —, then the formation's and the docking's rooms)
    ["bun", "test", "tests/verify/room-explore.test.ts", "-t", "every order of Ann"],
    ["bun", "test", "tests/verify/room-form-explore.test.ts", "-t", "the formation on Bob"],
    ["bun", "test", "tests/verify/room-dock-explore.test.ts", "-t", "the capture on Bob"],
  ],
  mutants: (read) => [
    ...stepMutants(read, "src/net/crewcmd.ts", "CrewGate.pass", { continuous: /b\.n|ids\.length/ }),
    ...stepMutants(read, "src/net/crewcmd.ts", "CrewInbox.pass", { continuous: /b\.n/ }),
    ...stmtMutants(read, "src/ui/netsession.ts", "frame", /this\.links\.delete|this\.unfollow\(\)|netUndock\(\)/),
    ...stmtMutants(read, "src/ui/netsession.ts", "letGoOfLeavers", /this\.links\.delete|netUndock\(\)/),
    ...stepMutants(read, "src/controller/formation.ts", "formOff", { words: /toast|say\(|onRadio|onPilotMessage/ }),
  ],
};

/** (docs/PLAN-RESEAU-APPAREILS.md A2) the launch pads in a room: who stands where, who gives way, what another's Shuttle lets go. */
const PADROOM_DOMAIN: Domain = {
  id: "padroom",
  text: "the launch pads in a room: controller/padroom.ts (readPadTold, RoomPads.hear, at, count, step, padFree, padYield, padClock, standsAt, besidePad)",
  threshold: 0.9,
  verify: [
    ["bun", "test", "tests/padroom.test.ts"],
    ["bun", "test", "tests/verify/room-pads-explore.test.ts", "-t", "her whole launch|both stood on"],
  ],
  mutants: (read) =>
    [
      ...["readPadTold", "RoomPads.hear", "RoomPads.at", "RoomPads.count", "RoomPads.step", "padFree", "padYield", "padClock"],
      ...["standsAt", "besidePad"],
    ].flatMap((f) => stepMutants(read, "src/controller/padroom.ts", f, { flips: false })),
};

const ROOMHELI_DOMAIN: Domain = {
  id: "roomheli",
  text: "the helicopters in a room: controller/heliform.ts (heliSlot, wingAt, wingSet, wingGuide), controller/helinet.ts (readTaskTold, RoomTasks.hear); our own loss kept off another's view: game/ownloss.ts (OwnLoss)",
  threshold: 0.9,
  verify: [
    ["bun", "test", "tests/helinet.test.ts", "tests/heli-form.test.ts", "tests/ownloss.test.ts"],
    [
      "bun",
      "test",
      "tests/verify/room-heli-explore.test.ts",
      "-t",
      "on her wing in real time|witnesses|lost, then another|told while another",
    ],
  ],
  mutants: (read) => [
    ...["heliSlot", "wingAt", "wingSet", "wingGuide"].flatMap((f) => stepMutants(read, "src/controller/heliform.ts", f, { flips: false })),
    ...["readTaskTold", "RoomTasks.hear"].flatMap((f) => stepMutants(read, "src/controller/helinet.ts", f, { flips: false })),
    ...["show", "shut", "raise", "owe", "drop", "begin", "left", "end", "endLoss", "giveBack"].flatMap((f) =>
      stepMutants(read, "src/game/ownloss.ts", `OwnLoss.${f}`, { flips: false }),
    ),
  ],
};

const ROOMHELD_DOMAIN: Domain = {
  id: "roomheld",
  text: "our craft held by its autopilot while another player is followed: game/heldcraft.ts (begin, step, end), game/heldpilot.ts (fighting, cannotHold, holdNow, reliefAhead, the guard)",
  threshold: 0.9,
  verify: [
    // (whole since 30 Dec 2026: a choice by name left out the explorer of every order, the relief, the ejection, the helicopter — 28 of its 126
    // mutants seen on its first night; one name, « a ridge ahead », was no test's)
    // (its rules asked one by one first: a second, where the flights take four minutes)
    ["bun", "test", "--bail", "tests/held-rules.test.ts"],
    ["bun", "test", "--bail", "tests/heldcraft.test.ts"],
    ["bun", "test", "--bail", "tests/verify/room-held-explore.test.ts"],
    ["bun", "test", "--bail", "tests/verify/room-held-told-explore.test.ts"],
  ],
  covered: true,
  equivalent: {
    "HeldCraft.end:c.followsOther = false;":
      "written before the exchange, which then gives the page our craft's own word — false: netsession.ts begins a hold only while nobody is " +
      "followed (`!c.followsOther && this.held.begin()`), and nothing sets it on the controller that holds ours",
    "HeldCraft.begin:this.other = {};":
      "empty already: a new HeldCraft's, or the last return's (`end`); and every one of the fleet's keys is written over it just after",
    "HeldGuard.tank:kg === undefined":
      "a craft whose fuel is not counted: without the guard, the first look notes « undefined », and every later rate is NaN, never under ten " +
      "minutes — nothing said either way (tests/held-rules.test.ts asks it)",
    "HeldCraft.end:this.other = {};": "read only while a craft is held, and begun anew by the next `begin`: this lets the memory go",
    "HeldCraft.end:this.left = {};": "read only by `step` while a craft is held; the next `begin` writes it whole: this lets the memory go",
  },
  mutants: (read) => [
    ...["begin", "step", "end"].flatMap((f) => stepMutants(read, "src/game/heldcraft.ts", `HeldCraft.${f}`, { flips: false })),
    ...["fighting", "cannotHold", "holdNow", "reliefAhead", "HeldGuard.relief", "HeldGuard.tank"].flatMap((f) =>
      stepMutants(read, "src/game/heldpilot.ts", f, { flips: false }),
    ),
  ],
};

const PCD_DOMAIN: Domain = {
  id: "pcd",
  text: "the F-35's panoramic display: f35/pcd.ts show, keyList, press (the pages, their keys, the portals)",
  threshold: 0.9,
  verify: [["bun", "test", "tests/verify/pcd-explore.test.ts", "-t", "the pages in every order"]],
  equivalent: {
    "press:!K?.act":
      "a key unknown or dead pressed: thrown either way — the guard's own Error lists the page's keys, without it K.act() throws a " +
      "TypeError; TARS and the crew answer « failed » the same (the explorer presses the keys the page lists as active)",
  },
  mutants: (read) => ["show", "keyList", "press"].flatMap((f) => stepMutants(read, "src/f35/pcd.ts", f)),
};

const CAMERA_RELEASE_DOMAIN: Domain = {
  id: "camera-release",
  text: "the camera's automations let go: controller/release.ts releaseCamera, controller/spectator.ts startSpectator, stopSpectator",
  threshold: 0.9,
  verify: [["bun", "test", "tests/verify/camera-release-explore.test.ts", "-t", "every sequence of the camera"]],
  equivalent: {
    "comparison-flipped:controller/spectator.ts":
      "startSpectator's two `i < 3` loops turned `i <= 3`: a fourth component written (NaN), never read — the positions are built " +
      "from [0, 1, 2], the glide's and the offset's distances too",
  },
  mutants: (read) => [
    ...stepMutants(read, "src/controller/release.ts", "releaseCamera"),
    ...["startSpectator", "stopSpectator"].flatMap((f) => stepMutants(read, "src/controller/spectator.ts", f, { words: /toast|say\(/ })),
  ],
};

const CRAFT_GUARDS_DOMAIN: Domain = {
  id: "craft-guards",
  text:
    "the orders' craft guards and their spacecraft's side: controller/ring.ts ringSet, pilotcmd.ts pilotAutoCmd (its spacecraft " +
    "half: the aircraft's landing and take-off orders are the guidance's and the crew's), refuel.ts refuelFromDocked (its transfer: " +
    "tests/propellant.test.ts, a docked assembly)",
  threshold: 0.9,
  verify: [
    ["bun", "test", "tests/propellant.test.ts"],
    ["bun", "test", "tests/verify/craft-guards-explore.test.ts", "-t", "every sequence of the docking|endurance-moon"],
  ],
  equivalent: {
    "ringSet:rpm > RING.warnRpm": "the comfort's warning in what is said — the ring asked is the same",
    "comparison-flipped:controller/refuel.ts":
      "a strictness flip of the refuel's two bounds — exactly 1 kg moved, a tank at exactly 99.9 % —: ties of continuous measures",
  },
  mutants: (read) => {
    // (pilotAutoCmd's first rule — an aircraft's « land » and « take-off » — is not this domain's: out, said in its text)
    const file = "src/controller/pilotcmd.ts";
    const sf = src(file, read(file));
    const first = fnNamed(sf, "pilotAutoCmd")!.body!.statements.find((s) => ts.isIfStatement(s))!;
    const [a, b] = [first.getStart(sf), first.getEnd()];
    return [
      ...stepMutants(read, "src/controller/ring.ts", "ringSet"),
      ...stepMutants(read, file, "pilotAutoCmd").filter((m) => m.start < a || m.start >= b),
      ...stepMutants(read, "src/controller/refuel.ts", "refuelFromDocked"),
    ];
  },
};

const INPUT_DOMAIN: Domain = {
  id: "input",
  text: "the player's keys: input/bindings.ts rebind, heldRow, asKindOf, physicalOf (one key one action, every binding reached)",
  threshold: 0.9,
  verify: [["bun", "test", "tests/verify/input-explore.test.ts", "-t", "own keys|every sequence of rebinds|the refusals|the swaps|AZERTY"]],
  mutants: (read) => ["rebind", "heldRow", "asKindOf", "physicalOf"].flatMap((f) => stepMutants(read, "src/input/bindings.ts", f)),
};

const KERNEL_KEYS_DOMAIN: Domain = {
  id: "kernel-keys",
  text:
    "the tracer's kernel keys the player reaches (PLAN-REGLAGES-MACHINES B1, B4): system/kernel-key.ts composeKernelKey (the key from " +
    "its inputs), system/scene-bodies.ts nearKindOf (the near body's kind), load/reachable.ts firstLaunchKeys and load/calibration.ts " +
    "calibrationPlan (the first launch's choice)",
  threshold: 0.9,
  // (tests/kernel-key.test.ts too: the terrain cache's bit — K17 — is in no reachable key, the game's Earth being in the wormhole's
  // world, its hole's metrics always in: only the key's own round trip sees it dropped — first run, 16 Dec 2026)
  verify: [
    ["bun", "test", "tests/reachable-keys.test.ts", "tests/calibration.test.ts", "tests/kernel-key.test.ts"],
    ["bun", "test", "tests/verify/keys-explore.test.ts"],
  ],
  equivalent: {
    "nearKindOf:nb.surface >= SURFACE_MAPPED":
      "SURFACE_MAPPED (4) is the Earth's surface code, a world with air: no airless body has it, so `>` and `>=` give every body the " +
      "same kind (tests/near-kind.test.ts lists them)",
  },
  mutants: (read) => [
    ...stepMutants(read, "src/system/kernel-key.ts", "composeKernelKey"),
    ...stepMutants(read, "src/system/scene-bodies.ts", "nearKindOf"),
    ...stepMutants(read, "src/load/reachable.ts", "firstLaunchKeys"),
    ...stepMutants(read, "src/load/calibration.ts", "calibrationPlan"),
  ],
};

const SCANNER_DOMAIN: Domain = {
  id: "scanner",
  text: "the scanner (PLAN-SCANNER-AAA): scanner/state.ts Scanner (pulse, hold, cycle, stop, heldLevel, view), ScanGesture (tick, up, cancel), applyGesture",
  threshold: 0.9,
  verify: [["bun", "test", "tests/scanner-state.test.ts", "tests/verify/scanner-explore.test.ts"]],
  mutants: (read) => [
    ...["Scanner.pulse", "Scanner.hold", "Scanner.cycle", "Scanner.stop", "Scanner.heldLevel", "Scanner.view"].flatMap((f) =>
      stepMutants(read, "src/scanner/state.ts", f),
    ),
    ...["ScanGesture.tick", "ScanGesture.up", "ScanGesture.cancel", "applyGesture"].flatMap((f) =>
      stepMutants(read, "src/scanner/state.ts", f),
    ),
  ],
};

/** SOHO's visit (PLAN-SOHO-AAA SO8, 25 Dec 2026) */
const SOHO_DOMAIN: Domain = {
  id: "soho",
  text: "SOHO's visit: soho/visit.ts SohoVisit (start, stop, next, prev, toChapter, toggle, hold, pick, goDate, setExplode, setFill, turn, tick), soho/api.ts's verbs, the Earth's shadow",
  threshold: 0.9,
  verify: [["bun", "test", "tests/soho-visit.test.ts", "tests/verify/soho-explore.test.ts"]],
  mutants: (read) => [
    ...[
      "start",
      "stop",
      "go",
      "next",
      "prev",
      "toChapter",
      "toShot",
      "toggle",
      "hold",
      "pick",
      "goDate",
      "setExplode",
      "setFill",
      "turn",
      "tick",
    ].flatMap((f) => stepMutants(read, "src/soho/visit.ts", `SohoVisit.${f}`)),
    ...["chapterOf", "start", "show", "goDate"].flatMap((f) => stepMutants(read, "src/soho/api.ts", `SohoApi.${f}`)),
    ...["discLeft", "sunLeft"].flatMap((f) => stepMutants(read, "src/system/sunshade.ts", f)),
  ],
};

/** The helicopters (docs/PLAN-NAVETTE-HELICOPTERES.md H2, 27 Dec 2026). */
const HELI_DOMAIN: Domain = {
  id: "heli",
  text:
    "the flown helicopter: controller/heliflight.ts (heliStart, heliSet, heliAir, heliTake, heliLeave, heliMode, heliSystem, " +
    "heliAp, heliApOff, heliGo, heliGoOff, goOn), heli/api.ts, heli/flight.ts (its contact, its ground followed, its loss), " +
    "heli/afcs.ts (its laws, the hands on its autopilot), heli/nav.ts goStep (where it flies itself), heli/systems.ts (its current, its fuel, its " +
    "lamps), heli/deck.ts and heli/deck130.ts (their cockpits' controls), heli/du/pages.ts (its displays' keys), heli/line.ts (what hangs), heli/world.ts (what it " +
    "stands on and strikes), heli/tasks.ts TaskRun and controller/helitask.ts (its lessons, its rescues)",
  threshold: 0.9,
  shards: 3,
  equivalent: {
    "comparison-flipped:controller/heliflight.ts:heliTake:g.h - ground < 3":
      "a strictness flip against a continuous height (3 m over the ground): only an exact tie differs",
    "comparison-flipped:controller/heliflight.ts:heliSystem:R.asked[2]! > 0.5":
      "a door is asked open or shut, 1 or 0: never the half it is compared with",
    "guard-disabled:heli/nav.ts:goStep:top === Number.NEGATIVE_INFINITY":
      "nothing stands there: −∞ carried on, the highest of the way and of −∞ is the way, no rise over it to slow down for",
    "guard-disabled:heli/flight.ts:HeliFlight.meet:!boxHit(c.box":
      "a shortcut: no point of either craft that may strike is 8 m from its middle (its disc's edge 7.16 m, its tail 7.11 m: 30 Dec 2026), " +
      "so a box 8 m off touches none of them, each of whose own tests begins with the same box",
    "guard-disabled:heli/flight.ts:HeliFlight.contact:!G.known #2":
      "the ground not known, the depth of each of its hull's points in it is −1, and the game says no water there (water-here.ts: no relief " +
      "read, no water), so no wave to add: never over what they bear",
    "guard-disabled:controller/heliflight.ts:goOn:h === null || !wet":
      "the game's world always says whether it is wet (worldOf); no floor known, the two ways give null",
  },
  covered: true,
  verify: [
    ["bun", "test", "--bail", ...["laws", "deck", "line", "systems", "game", "world"].map((f) => `tests/heli-${f}.test.ts`)],
    ["bun", "test", "--bail", ...["orders", "failures", "ec130-deck", "ec130", "flight"].map((f) => `tests/heli-${f}.test.ts`)],
    // (« form »: its place held beside a leader — goOn's wing —, judged until 30 Dec 2026 in the domain roomheli alone)
    ["bun", "test", "--bail", ...["places", "nav", "tasks", "form"].map((f) => `tests/heli-${f}.test.ts`)],
    ["env", "HELI_DEPTH=3", "bun", "test", "--bail", "tests/verify/heli-explore.test.ts"],
  ],
  mutants: (read) => [
    ...["heliStart", "heliSet", "heliAir", "heliTake", "heliLeave", "heliMode", "heliSystem"].flatMap((f) =>
      stepMutants(read, "src/controller/heliflight.ts", f, { continuous: /Math\.|KEEP|speed/ }),
    ),
    ...[
      "heliAp",
      "heliApOff",
      "heliGo",
      "heliGoOff",
      "goOn",
      "heliSwitch",
      "heliFire",
      "systemsOn",
      "heliFail",
      "heliLine",
      "nearest",
      "lineOn",
      "heliShip",
      "shipSpot",
      "aboutNow",
    ].flatMap((f) => stepMutants(read, "src/controller/heliflight.ts", f, { continuous: /./ })),
    ...["stepSystems", "pressFire", "pressBottle", "lampsOf", "plateOf", "setSwitch", "setFailure"].flatMap((f) =>
      stepMutants(read, "src/heli/systems.ts", f, { continuous: /./ }),
    ),
    ...["changed", "turnAp", "call", "hold", "key", "mfdKey"].flatMap((f) =>
      stepMutants(read, "src/heli/deck.ts", `HeliDeck.${f}`, { continuous: /./ }),
    ),
    ...["changed", "turnPage", "call", "xpdr", "gps", "vemd"].flatMap((f) =>
      stepMutants(read, "src/heli/deck130.ts", `Deck130.${f}`, { continuous: /./ }),
    ),
    ...["pressKey", "touchGtn"].flatMap((f) => stepMutants(read, "src/heli/du/pages.ts", f, { continuous: /./ })),
    ...["hang", "stepLine"].flatMap((f) => stepMutants(read, "src/heli/line.ts", f, { continuous: /./ })),
    ...stepMutants(read, "src/heli/nav.ts", "goStep", { continuous: /./ }),
    ...["discDepth", "topNear", "clearSpot"].flatMap((f) => stepMutants(read, "src/heli/world.ts", f, { continuous: /./ })),
    ...["heliTaskStart", "heliTaskStop", "act", "heliTaskStep", "person", "say", "heliTaskThings"].flatMap((f) =>
      stepMutants(read, "src/controller/helitask.ts", f, { continuous: /./ }),
    ),
    ...["stepWith", "keep"].flatMap((f) => stepMutants(read, "src/heli/tasks.ts", `TaskRun.${f}`, { continuous: /./ })),
    ...stepMutants(read, "src/heli/afcs.ts", "hands", { continuous: /./ }),
    ...["contact", "followGround", "refreshGround", "advance", "place", "look", "goWith", "meet", "strike", "floorAt"].flatMap((f) =>
      stepMutants(read, "src/heli/flight.ts", `HeliFlight.${f}`, { continuous: /./ }),
    ),
    ...stepMutants(read, "src/heli/afcs.ts", "stepAfcs", { continuous: /./ }),
  ],
};

/** What makes the helicopters easy (docs/PLAN-NAVETTE-HELICOPTERES.md H9, 27 Dec 2026). */
const HELI_AIDS_DOMAIN: Domain = {
  id: "heli-aids",
  text:
    "the helicopters' aids: controller/heliaids.ts (heliRecover, heliHome, heliField, heliTour, tourOn, stripOn, shieldOn, heliHelp, helpOn, " +
    "heliGuard), heli/nav.ts (keepClear, tourStep, glidesTo, stripCost, clearStrip), heli/afcs.ts fallen (its autorotation flown by itself)",
  threshold: 0.9,
  equivalent: {
    "shieldOn:v < KEEP.from": "keepClear asks nothing under that speed either: the guard only spares it the look at the ground",
  },
  covered: true,
  verify: [
    ["bun", "test", "--bail", "tests/heli-aids.test.ts"],
    ["env", "HELI_DEPTH=3", "bun", "test", "--bail", "tests/verify/heli-explore.test.ts", "-t", "HELI-17"],
  ],
  mutants: (read) => [
    ...["heliRecover", "heliHome", "heliField", "heliTour", "tourOn", "stripOn", "shieldOn", "heliHelp", "helpOn", "heliGuard"].flatMap(
      (f) => stepMutants(read, "src/controller/heliaids.ts", f, { continuous: /./ }),
    ),
    ...["keepClear", "tourStep", "glidesTo", "stripCost", "clearStrip"].flatMap((f) =>
      stepMutants(read, "src/heli/nav.ts", f, { continuous: /./ }),
    ),
    ...stepMutants(read, "src/heli/afcs.ts", "fallen", { continuous: /./ }),
  ],
};

/** The sound (docs/AUDIO.md « Preuves », 23 Dec 2026): the mixer, the console, the alarms, the engine's own books. */
const SOUND_DOMAIN: Domain = {
  id: "sound",
  text:
    "the sound: audio/mixer.ts (mixOf, gainsOf), audio/console.ts SoundConsole, audio/alarms.ts AlarmBoard, audio/alarmdesk.ts " +
    "AlarmDesk, audio/voicegroup.ts VoiceGroup, a320/sound/alarms.ts CraftAlarms, audio/director.ts alarmFrame, audio/engine.ts's " +
    "mute, holds, busses, alarm tone and end of frame (no strictness flip on the audio clock)",
  threshold: 0.9,
  // (the quick ones first; the explorer at depth 2: 3 adds sequences, not rules)
  verify: [
    ["bun", "test", "tests/sound-console.test.ts", "tests/sound-alarms.test.ts"],
    ["bun", "test", "tests/sound-engine.test.ts"],
    ["env", "SOUND_DEPTH=2", "bun", "test", "tests/verify/sound-explore.test.ts", "-t", "every sequence"],
  ],
  mutants: (read) => [
    ...["mixOf", "gainsOf"].flatMap((f) => stepMutants(read, "src/audio/mixer.ts", f)),
    ...["level", "mute", "solo", "music", "setHeadphones", "listen"].flatMap((f) =>
      stepMutants(read, "src/audio/console.ts", `SoundConsole.${f}`),
    ),
    ...["raise", "event", "silence", "reset", "step", "remember"].flatMap((f) =>
      stepMutants(read, "src/audio/alarms.ts", `AlarmBoard.${f}`),
    ),
    ...["flight", "noFlight", "raise", "event", "silence", "step"].flatMap((f) =>
      stepMutants(read, "src/audio/alarmdesk.ts", `AlarmDesk.${f}`),
    ),
    ...stepMutants(read, "src/ui/alarmstrip.ts", "LastAlarm.step"),
    ...stepMutants(read, "src/audio/voicegroup.ts", "VoiceGroup.hear"),
    ...stepMutants(read, "src/a320/sound/alarms.ts", "CraftAlarms.step"),
    ...stepMutants(read, "src/audio/director.ts", "SoundDirector.alarmFrame", { flips: false }),
    ...["setMix", "applyGains", "setEnabled", "sleepSoon", "hold", "put", "idle", "setSolo", "duck", "settle", "alarmTone"].flatMap((f) =>
      stepMutants(read, "src/audio/engine.ts", `SoundEngine.${f}`, { flips: false }),
    ),
  ],
};

/** The launch pads (docs/PLAN-NAVETTE-HELICOPTERES.md N5): their parts, their count, the orders given to them. */
const LAUNCHPAD_DOMAIN: Domain = {
  id: "launchpad",
  text: "the launch pads: launch/sequence.ts (movePad, startCount, stepCount), controller/launchpad.ts (padStep, padSend, padCount, padSave, padRestore, checkPad, windowStep, padWindow), launch/window.ts",
  threshold: 0.9,
  verify: [
    ["bun", "test", "tests/launch.test.ts"],
    ["bun", "test", "tests/launch-window.test.ts"],
    ["bun", "test", "tests/shuttle-mission.test.ts", "-t", "the wait let go"],
    ["env", "PAD_DEPTH=3", "bun", "test", "tests/verify/launchpad-explore.test.ts"],
  ],
  mutants: (read) => [
    ...["movePad", "startCount", "stepCount"].flatMap((f) => stepMutants(read, "src/launch/sequence.ts", f)),
    ...["padStep", "padSend", "padCount", "padSave", "padRestore", "checkPad"].flatMap((f) =>
      stepMutants(read, "src/controller/launchpad.ts", f),
    ),
    ...["padWindow", "windowStep"].flatMap((f) => stepMutants(read, "src/controller/launchpad.ts", f, { flips: false })),
    ...["seen", "launchWindows", "launchWindow"].flatMap((f) => stepMutants(read, "src/launch/window.ts", f, { flips: false })),
  ],
};

// (26 Dec 2026, docs/PLAN-NAVETTE-HELICOPTERES.md N10: the orbiter's systems)
const ORBITER_DOMAIN: Domain = {
  id: "orbiter",
  text: "the Shuttle's systems: shuttle/systems.ts (power, stepOrbiter, doorsStep, lights, safe, safed, discharge, configure), controller/orbiter.ts (phaseOf, orbiterStep, engineer); its navigation (stepNav, navLoads) and its radios (sBand, stepKu)",
  threshold: 0.9,
  equivalent: {
    "power:!src.length":
      "a bus with no source: without the guard its share is infinite, given to no cell (the loop on the sources is empty), and its volts " +
      "are max(−∞ − the line, 0) = 0, as with it",
    "stepKu:K.gone":
      "the dish cut away: its track and its search were put to rest as it went; without the guard, `dish()` — which reads K.gone first — puts " +
      "them to rest again, and nothing else moves",
  },
  verify: [
    ["bun", "test", "--bail", "tests/orbiter-rules.test.ts"],
    ["bun", "test", "tests/shuttle-systems.test.ts", "tests/shuttle-radios.test.ts", "tests/shuttle-navigation.test.ts"],
    ["bun", "test", "tests/shuttle-systems-flight.test.ts"],
    ["env", "ORBITER_DEPTH=2", "bun", "test", "tests/verify/orbiter-explore.test.ts"],
  ],
  mutants: (read) => [
    ...["power", "stepOrbiter", "doorsStep", "lights", "safe", "safed", "discharge", "effectsNow"].flatMap((f) =>
      // (its bounds on continuous measures — volts, degrees, kilograms: a flip there is an exact tie's)
      stepMutants(read, "src/shuttle/systems.ts", f, { flips: false }),
    ),
    ...["phaseOf", "orbiterStep", "engineer"].flatMap((f) =>
      stepMutants(read, "src/controller/orbiter.ts", f, { flips: false, words: /^(c|this)\.onPilotMessage/ }),
    ),
    ...["stepNav", "navLoads"].flatMap((f) => stepMutants(read, "src/shuttle/navigation.ts", f, { flips: false })),
    ...["sBand", "stepKu"].flatMap((f) => stepMutants(read, "src/shuttle/radios.ts", f, { flips: false })),
  ],
};

// (26 Dec 2026, docs/PLAN-NAVETTE-HELICOPTERES.md N12: the docking to the station)
const SHUTTLE_DOCK_DOMAIN: Domain = {
  id: "shuttle-dock",
  text: "the Shuttle's docking: shuttle/rendezvous.ts (rdvStart, rdvStep, rdvAttitude, roundRadius, pulsing), shuttle/rdv-cameras.ts rdvCut, shuttle/baylights.ts bayLamps, docking-guidance.ts (nominalDockClosing, dockContactIn), controller/docking.ts shuttleRendezvous; controller/shuttleprop.ts (shuttleFwd, fwdNo)",
  threshold: 0.9,
  verify: [
    ["bun", "test", "tests/shuttle-prop-flight.test.ts"],
    ["bun", "test", "tests/shuttle-docking.test.ts"],
    ["env", "DOCK_DEPTH=2", "bun", "test", "tests/verify/shuttle-dock-explore.test.ts"],
  ],
  mutants: (read) => [
    // (its bounds on continuous measures — metres, radians: a flip there is an exact tie's)
    ...["rdvStart", "rdvStep", "rdvAttitude", "roundRadius", "pulsing"].flatMap((f) =>
      stepMutants(read, "src/shuttle/rendezvous.ts", f, { flips: false }),
    ),
    ...stepMutants(read, "src/shuttle/rdv-cameras.ts", "rdvCut", { flips: false }),
    ...stepMutants(read, "src/shuttle/baylights.ts", "bayLamps"),
    ...["nominalDockClosing", "dockContactIn"].flatMap((f) => stepMutants(read, "src/docking-guidance.ts", f)),
    ...stepMutants(read, "src/controller/docking.ts", "shuttleRendezvous", { flips: false, words: /^this\.onPilotMessage/ }),
    // (N36: its forward thrusters emptied)
    ...["shuttleFwd", "fwdNo"].flatMap((f) => stepMutants(read, "src/controller/shuttleprop.ts", f, { flips: false })),
  ],
};

// (26 Dec 2026, docs/PLAN-NAVETTE-HELICOPTERES.md N11: the robot arm and Hubble)
const SHUTTLE_ARM_DOMAIN: Domain = {
  id: "shuttle-arm",
  text: "the Shuttle's robot arm: shuttle/armdrive.ts (taskRefused, beginTask, tryJoints, armStep, snareStep, taskStep), shuttle/payload.ts (pinOff, upright), controller/arm.ts (armFly, armLetGo, armGuide, armOrder, armRelease, bayHeld)",
  threshold: 0.9,
  verify: [
    ["bun", "test", "tests/shuttle-arm.test.ts"],
    ["bun", "test", "tests/shuttle-arm-flight.test.ts"],
    ["env", "ARM_DEPTH=2", "bun", "test", "tests/verify/shuttle-arm-explore.test.ts"],
  ],
  mutants: (read) => [
    ...["taskRefused", "beginTask", "tryJoints", "armStep", "snareStep", "taskStep"].flatMap((f) =>
      stepMutants(read, "src/shuttle/armdrive.ts", f, { flips: false, words: /^ev\.push/ }),
    ),
    ...["pinOff", "upright"].flatMap((f) => stepMutants(read, "src/shuttle/payload.ts", f, { flips: false })),
    ...["armFly", "armLetGo", "armGuide", "armOrder", "armRelease", "bayHeld"].flatMap((f) =>
      stepMutants(read, "src/controller/arm.ts", f, { flips: false, words: /^(c|this)\.onPilotMessage/ }),
    ),
  ],
};

// (27 Dec 2026, docs/PLAN-NAVETTE-HELICOPTERES.md N35: the Shuttle flown whole by itself)
const SHUTTLE_AUTO_DOMAIN: Domain = {
  id: "shuttle-auto",
  text: "the Shuttle by itself: controller/shuttleauto.ts (climbs, armDoes, takes, leaves, stageOf, autoPlans, shuttleAutoSet, shuttleAutoStep, shuttleAutoNow)",
  threshold: 0.9,
  covered: true,
  verify: [
    ["bun", "test", "--bail", "tests/shuttle-auto-stages.test.ts"],
    ["bun", "test", "--bail", "tests/shuttle-auto.test.ts"],
  ],
  mutants: (read) =>
    ["climbs", "armDoes", "takes", "leaves", "stageOf", "autoPlans", "shuttleAutoSet", "shuttleAutoStep", "shuttleAutoNow"].flatMap((f) =>
      // (metres and seconds: only an exact tie would tell a strict comparison from another)
      stepMutants(read, "src/controller/shuttleauto.ts", f, { continuous: /off\(|range|idle/ }),
    ),
};

// (25 Dec 2026, docs/PLAN-NAVETTE-HELICOPTERES.md N6b: the ascent flown whole, on the real controller)
const ASCENT_DOMAIN: Domain = {
  id: "ascent",
  text: "the Shuttle's ascent: controller/ascent.ts (ignition, planeOf, ascentStart, ascentBurnt, ascentDrop, checkAscent, ascentLook, ascentOut, ascentAbort), shuttle/stack.ts (stackPush, stackPieces); its aborts (N6f): controller/aborts.ts (acrossTo, beginAbort, returnStep, abortRefused)",
  threshold: 0.9,
  equivalent: {
    "ignition:s <= 0": "at the very instant of an engine's lighting its level is 0 either way: min(1, 0)^1.5",
    "checkAscent:Math.abs(Math.hypot(...v) - 1) < 1e-3":
      "never equal: near 1 a double less 1 is a multiple of 2^-53, and the double nearest 0.001 is not one",
  },
  verify: [
    // (its rules asked one by one first, in a second: the climbs take minutes)
    ["bun", "test", "--bail", "tests/ascent-rules.test.ts"],
    ["bun", "test", "tests/shuttle-aborts.test.ts"],
    ["bun", "test", "tests/shuttle-launch-flight.test.ts"],
    ["bun", "test", "tests/shuttle-aborts-landing.test.ts"],
  ],
  mutants: (read) => [
    ...["ignition", "planeOf", "ascentStart", "ascentBurnt", "ascentDrop", "checkAscent", "ascentLook", "ascentOut", "ascentAbort"].flatMap(
      (f) => stepMutants(read, "src/controller/ascent.ts", f),
    ),
    ...["acrossTo", "beginAbort", "returnStep", "abortRefused"].flatMap((f) => stepMutants(read, "src/controller/aborts.ts", f)),
    ...["stackPush", "stackPieces"].flatMap((f) => stepMutants(read, "src/shuttle/stack.ts", f)),
  ],
};

// (26 Dec 2026, N24: the crew's way out — its glide, its order, the runway no longer in reach)
const BAILOUT_DOMAIN: Domain = {
  id: "bailout",
  text: "the Shuttle's crew bailing out: shuttle/bailout.ts (glideStep, onShip, startJump), controller/bailout.ts (bailRefused, bailOut, bailFrame, bailWatch), game/eject.ts (ejectStep); two engines lost: controller/aborts.ts (gliding, openSea, loftStep)",
  threshold: 0.9,
  verify: [
    ["bun", "test", "tests/shuttle-bailout.test.ts"],
    ["bun", "test", "tests/eject.test.ts"],
    ["bun", "test", "tests/shuttle-aborts-landing.test.ts"],
  ],
  equivalent: {
    'ejectStep:enter("canopy")': "a pull begins in this phase (startEject): entering it again says nothing",
    'ejectStep:enter("fall")': "one of a crew begins in this phase (startJump): entering it again says nothing",
    "ejectStep:E.t < EJECT.drogue": "the rocket ends as the drogue opens (0.2 + 0.3 = 0.5 s): no time between them",
    'ejectStep:enter("seat")': "the same: never entered with these figures",
    "bailRefused:!own":
      "no craft near the Earth: bailOut and bailWatch read the same place — the next line would throw where this one refuses",
  },
  // (continuous measures: times, heights, speeds, the way left over the reach — a flip there changes only an exact tie)
  mutants: (read) => [
    ...["glideStep", "onShip", "startJump"].flatMap((f) => stepMutants(read, "src/shuttle/bailout.ts", f, { flips: false })),
    ...["bailRefused", "bailOut", "bailFrame", "bailWatch"].flatMap((f) =>
      stepMutants(read, "src/controller/bailout.ts", f, { continuous: /R\.t|E\.t|height\(|alt\(|speed|h [<>]/ }),
    ),
    ...stepMutants(read, "src/game/eject.ts", "ejectStep", { flips: false }),
    ...["gliding", "openSea", "loftStep"].flatMap((f) => stepMutants(read, "src/controller/aborts.ts", f, { flips: false })),
  ],
};

// (28 Dec 2026, docs/PLAN-LINUX-OBC.md OBC-23: the Linux on-board computer at each craft's controls)
const OBC_DOMAIN: Domain = {
  id: "obc",
  text: "the on-board computer's commands: obc/authority.ts (take, give, refusal), obc/craft.ts (orderCall, modeCall), obc/sim-adapter.ts (activityOf, apFlies, executeCommand, pilotTakes), obc/bh-rpc.ts guestRefusal, obc/ai-credit.ts (open, spentOut), obc/host-commands.ts askWithin",
  threshold: 0.9,
  covered: true,
  verify: [
    [
      "bun",
      "test",
      "--bail",
      "tests/obc-craft.test.ts",
      "tests/obc-rpc.test.ts",
      "tests/obc-guest-calls.test.ts",
      "tests/obc-guard.test.ts",
      "tests/obc-credit.test.ts",
    ],
    ["env", "OBC_DEPTH=2", "bun", "test", "--bail", "tests/verify/obc-explore.test.ts"],
  ],
  mutants: (read) => [
    ...["take", "give", "refusal"].flatMap((f) => stepMutants(read, "src/obc/authority.ts", f)),
    ...["orderCall", "modeCall"].flatMap((f) => stepMutants(read, "src/obc/craft.ts", f)),
    ...["activityOf", "executeCommand", "pilotTakes"].flatMap((f) => stepMutants(read, "src/obc/sim-adapter.ts", f)),
    ...stepMutants(read, "src/obc/bh-rpc.ts", "guestRefusal"),
    ...["open", "spentOut"].flatMap((f) => stepMutants(read, "src/obc/ai-credit.ts", f)),
    ...stepMutants(read, "src/obc/host-commands.ts", "askWithin"),
  ],
};

// (28 Dec 2026, docs/PLAN-PUPITRE-CPX.md: the Circuit Playground panel)
const PUPITRE_DOMAIN: Domain = {
  id: "pupitre",
  text: "the Circuit Playground panel (src/pupitre): link.ts (hear, fingers, letGo, disarm, take, listen, show, bye), pupitre.ts (gesture, adjust, repeat, do, answer), flash-guard.ts pass, host.ts (drop, tick, rest), modes.ts modeOf",
  threshold: 0.9,
  covered: true,
  verify: [
    [
      "bun",
      "test",
      "--bail",
      "tests/pupitre-link.test.ts",
      "tests/pupitre.test.ts",
      "tests/pupitre-board.test.ts",
      "tests/pupitre-sense.test.ts",
      "tests/verify/pupitre-explore.test.ts",
    ],
  ],
  equivalent: {
    "statement-removed:pupitre/host.ts:drop:l.letGo();":
      "the link dropped is held by nobody after this call (the mind's and the demo's sets, the host's own field), what it held is disarmed by the " +
      "next line, mind.letGo(): nothing reads its state again",
    "comparison-flipped:pupitre/pupitre.ts:answer:s - W.at > ANSWER_S": "an answer waited for exactly 0.9 s: a tie of the wall's clock",
    "comparison-flipped:pupitre/link.ts:fingers:this.gestures.length > 32": "a list of 32 cut at 32: the same list",
    "statement-removed:pupitre/link.ts:letGo:this.stale |= this.down;":
      "`stale` is read once live only, and the state that makes it live again sets it whole (hear: this.stale = bits); letGo leaves no link live",
    'statement-removed:pupitre/link.ts:hear:this.last = this.lastConfig = ""; #1':
      "its hello: letGo(), just above, leaves the link not live, and the state that makes it live again forgets both (the second of the two)",
    "statement-removed:pupitre/link.ts:hear:this.heardAt = now; #1":
      "its hello: read once live only, and the state that makes it live sets it first (the second of the two)",
    'statement-removed:pupitre/link.ts:bye:this.last = this.lastConfig = "";':
      "after a goodbye nothing is shown before the link is live again, and becoming live forgets both (hear)",
  },
  mutants: (read) => [
    ...["hear", "fingers", "letGo", "disarm", "take", "listen", "show", "bye"].flatMap((f) => stepMutants(read, "src/pupitre/link.ts", f)),
    ...["gesture", "adjust", "repeat", "do", "answer", "tilt", "stick", "play"].flatMap((f) =>
      stepMutants(read, "src/pupitre/pupitre.ts", f),
    ),
    ...stepMutants(read, "src/pupitre/flash-guard.ts", "pass", { flips: false }),
    ...["drop", "tick", "rest"].flatMap((f) => stepMutants(read, "src/pupitre/host.ts", f)),
    ...stepMutants(read, "src/pupitre/modes.ts", "modeOf"),
    ...stepMutants(read, "src/pupitre/events.ts", "eventsBetween"),
    ...stepMutants(read, "src/pupitre/stick.ts", "read"),
  ],
};

export const DOMAINS: Domain[] = [
  PUPITRE_DOMAIN,
  OBC_DOMAIN,
  BAILOUT_DOMAIN,
  LAUNCHPAD_DOMAIN,
  ORBITER_DOMAIN,
  SHUTTLE_DOCK_DOMAIN,
  SHUTTLE_ARM_DOMAIN,
  SHUTTLE_AUTO_DOMAIN,
  ASCENT_DOMAIN,
  SOUND_DOMAIN,
  SCANNER_DOMAIN,
  SOHO_DOMAIN,
  HELI_DOMAIN,
  HELI_AIDS_DOMAIN,
  GUIDANCE_DOMAIN,
  ESCAPE_DOMAIN,
  MISSIONS_DOMAIN,
  FLEET_DOMAIN,
  FORMATION_DOMAIN,
  CREW_DOMAIN,
  CREW_CRAFT_DOMAIN,
  ACTIVITIES_DOMAIN,
  EVA_DOMAIN,
  PROTECTIONS_DOMAIN,
  A320_PHASES_DOMAIN,
  MODES_DOMAIN,
  VESSELS_DOMAIN,
  MOUNTS_DOMAIN,
  AAR_LAW_DOMAIN,
  COMBAT_DOMAIN,
  SESSION_DOMAIN,
  ROOMS_DOMAIN,
  PADROOM_DOMAIN,
  ROOMHELI_DOMAIN,
  ROOMHELD_DOMAIN,
  PCD_DOMAIN,
  CAMERA_RELEASE_DOMAIN,
  CRAFT_GUARDS_DOMAIN,
  INPUT_DOMAIN,
  KERNEL_KEYS_DOMAIN,
  TRACK_DOMAIN,
  DRONE_DOMAIN,
  RACE_DOMAIN,
  LESSON_DOMAIN,
  DRONENET_DOMAIN,
];

/** The explorers no domain mutates, and why (tests/mutate-domains.test.ts: every other explorer is in a domain's verify). */
export const NO_MUTATION: Record<string, string> = {
  "settings-parity.test.ts":
    "a census of declarations — each setting in a panel, a schema row, TARS's tool —, not a function's behaviour: its own witnesses " +
    "take a row out and see the hole",
  "surfaces-parity.test.ts":
    "the UI's reach against the page's census (ui-explore.json): a comparison of two inventories, its witnesses inject a missing action",
  "ui-walk-coverage.test.ts": "it reads the real page's walk (ui-walk.json, an e2e contract): no code of the game runs in it",
};

/** The domains whose verification runs an explorer's file (a domain may prove several explorers, an explorer be in several). */
export const domainsOf = (file: string): Domain[] =>
  DOMAINS.filter((d) => d.verify.some((c) => c.some((a) => a === `tests/verify/${file}`)));

/** What a copy has of its own: the code and the tests, in which the mutants are written — and what they write beside them. */
const COPIED = ["src", "server", "tests", "scripts", "data", "package.json", "tsconfig.json", "bunfig.toml", "index.html"];
/** Of the tree's root, neither copied nor linked: git's own, and what runs write. */
const LEFT_OUT = [".git", ".tsbuildinfo", "remote-results", "dist", "_site", ".DS_Store"];

/** The copy of the tree the mutants are written into: the code and the tests copied, all the rest linked — whatever a test reads is there.
 *  (Named one by one until 30 Dec 2026: server/ missing on 9 Dec, then docs/, then devices/, the panel's domain without a score.) */
export function makeCopy(root = ROOT): string {
  const dir = mkdtempSync(join(tmpdir(), "kerr-mutate-"));
  for (const p of require("node:fs").readdirSync(root) as string[]) {
    if (LEFT_OUT.includes(p)) continue;
    if (COPIED.includes(p)) cpSync(join(root, p), join(dir, p), { recursive: true });
    else symlinkSync(join(root, p), join(dir, p));
  }
  return dir;
}

async function runVerify(
  dir: string,
  cmds: string[][],
  timeoutMs: number | number[],
): Promise<{ ok: boolean; failed: string; ms: number }> {
  const t0 = performance.now();
  for (const [k, cmd] of cmds.entries()) {
    const p = Bun.spawn(cmd, {
      cwd: dir,
      stdout: "pipe",
      stderr: "pipe",
      env: { ...process.env, FORCE_COLOR: "0", NO_COLOR: "1", EXPLORE_BAIL: "1" },
    });
    const timer = setTimeout(() => p.kill(), typeof timeoutMs === "number" ? timeoutMs : timeoutMs[k]);
    const [out, err, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
    clearTimeout(timer);
    if (code !== 0) {
      const why = `${out}\n${err}`.split("\n").find((l) => /\(fail\)|error:|✗/.test(l)) ?? `exit ${code}`;
      return { ok: false, failed: `${cmd.slice(2).join(" ")} — ${why.trim().slice(0, 200)}`, ms: performance.now() - t0 };
    }
  }
  return { ok: true, failed: "", ms: performance.now() - t0 };
}

/** A piece of a domain's verification — a test file, or one long test of it —, its time and the lines it goes through (file →
 *  line → times). */
export interface Unit {
  cmd: string[];
  ms: number;
  lines: Map<string, Map<number, number>>;
}

/** lcov's lines, by file. */
export function linesOf(lcov: string): Unit["lines"] {
  const files: Unit["lines"] = new Map();
  let at: Map<number, number> = new Map();
  for (const l of lcov.split("\n")) {
    if (l.startsWith("SF:")) files.set(l.slice(3), (at = files.get(l.slice(3)) ?? new Map()));
    else if (l.startsWith("DA:")) {
      const [line, n] = l.slice(3).split(",").map(Number) as [number, number];
      at.set(line, Math.max(at.get(line) ?? 0, n));
    }
  }
  return files;
}

/** Whether a unit may see a mutant written on lines `from`…`to` of `file`: it loads the file, and goes through one of those lines —
 *  or none of them is counted, and nothing is left out on a doubt. */
export function goesThrough(u: Pick<Unit, "lines">, file: string, from: number, to: number): boolean {
  const f = u.lines.get(file);
  if (!f) return false;
  let counted = false;
  for (let l = from; l <= to; l++) {
    const n = f.get(l);
    if (n) return true;
    if (n === 0) counted = true;
  }
  return !counted;
}

/** The units a mutant is judged by: `first` those that go through its lines; if it passes them, `then` the others that load its file.
 *  (30 Dec 2026: Bun's lcov counts 0 on some lines it ran — systems.ts:503, a lamp a test saw lit —: judged by the lines alone, the
 *  defect was called a survivor. A test left out never makes a survivor now; a unit that does not load the file cannot see it.) */
export function judgedBy<U extends Pick<Unit, "lines">>(units: U[], file: string, from: number, to: number): { first: U[]; then: U[] } {
  const loads = units.filter((u) => u.lines.has(file));
  const first = loads.filter((u) => goesThrough(u, file, from, to));
  return { first, then: loads.filter((u) => !first.includes(u)) };
}

/** A verification's commands, one test file each (the flags and the environment kept). */
export const perFile = (verify: string[][]) =>
  verify.flatMap((cmd) => {
    const files = cmd.filter((a) => a.endsWith(".test.ts"));
    return files.length < 2 ? [cmd] : files.map((f) => cmd.filter((a) => a === f || !a.endsWith(".test.ts")));
  });

/** One file's command split: each of its long tests alone, the others together. Every test is in one piece, whatever is added to
 *  the file later — the last is « none of those ». */
export function perTest(cmd: string[], tests: { name: string; ms: number }[], long = 4000): string[][] {
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const alone = tests.filter((t) => t.ms >= long && !tests.some((o) => o !== t && o.name.includes(t.name)));
  if (!alone.length || tests.length < 2 || cmd.includes("-t")) return [cmd];
  const rest = alone.length < tests.length ? [[...cmd, "-t", `^(?!.*(?:${alone.map((t) => esc(t.name)).join("|")}))`]] : [];
  return [...alone.map((t) => [...cmd, "-t", esc(t.name)]), ...rest];
}

const unxml = (s: string) =>
  s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&amp;/g, "&");

/** The verification run once on the tree unmutated, a piece at a time in each copy: its units, the quickest first. */
async function unitsOf(dirs: string[], verify: string[][]): Promise<{ units: Unit[]; failed: string }> {
  let failed = "";
  const run = async (cmds: string[][]) => {
    const out: { unit: Unit; tests: { name: string; ms: number }[] }[] = [];
    let next = 0;
    await Promise.all(
      dirs.map(async (dir) => {
        while (next < cmds.length && !failed) {
          const cmd = cmds[next++]!;
          const cov = mkdtempSync(join(tmpdir(), "kerr-cover-"));
          const at = cmd.indexOf("test") + 1;
          const flags = ["--coverage", "--coverage-reporter=lcov", `--coverage-dir=${cov}`, "--reporter=junit"];
          const r = await runVerify(
            dir,
            [[...cmd.slice(0, at), ...flags, `--reporter-outfile=${cov}/junit.xml`, ...cmd.slice(at)]],
            600_000,
          );
          if (!r.ok) failed ||= r.failed;
          else {
            const read = (f: string) => require("node:fs").readFileSync(join(cov, f), "utf8") as string;
            const tests = [...read("junit.xml").matchAll(/<testcase ([^>]*)>/g)].map(([, a]) => ({
              name: unxml(/(?:^| )name="([^"]*)"/.exec(a!)?.[1] ?? ""),
              ms: 1000 * Number(/ time="([^"]*)"/.exec(a!)?.[1] ?? 0),
            }));
            out.push({ unit: { cmd, ms: r.ms, lines: linesOf(read("lcov.info")) }, tests });
          }
          rmSync(cov, { recursive: true, force: true });
        }
      }),
    );
    return out;
  };
  const whole = await run(perFile(verify));
  const split = whole.map((w) => ({ w, cmds: perTest(w.unit.cmd, w.tests) }));
  const pieces = failed ? [] : await run(split.filter((s) => s.cmds.length > 1).flatMap((s) => s.cmds));
  const units = [...split.filter((s) => s.cmds.length < 2).map((s) => s.w.unit), ...pieces.map((p) => p.unit)];
  return { units: units.sort((a, b) => a.ms - b.ms), failed };
}

/** The mutants of shard `i` of `n` (from 1), by their place in the domain's list: one in n, so a slow function's are spread. */
export const shardOf = (count: number, i: number, n: number) => Array.from({ length: count }, (_, k) => k).filter((k) => k % n === i - 1);

/** The nightly's jobs: a domain each, or one of its shards (.github/workflows/mutation.yml's matrix). */
export const nightlyJobs = () =>
  DOMAINS.flatMap(({ id, shards: n = 1 }) =>
    Array.from({ length: n }, (_, k) => ({ name: n > 1 ? `${id}-${k + 1}` : id, domain: id, shard: `${k + 1}/${n}` })),
  );

/** What a shard judged: its mutants by their place in the domain's list, those that survived. */
export interface Part {
  domain: string;
  commit: string;
  ran: number[];
  survived: number[];
}

/** A domain's parts put together: its survivors, and what forbids a score — a mutant judged by no part or by two, two commits. */
export function mergeParts(count: number, parts: Part[]): { survived: number[]; wrong: string[] } {
  const seen = new Map<number, number>();
  for (const k of parts.flatMap((p) => p.ran)) seen.set(k, (seen.get(k) ?? 0) + 1);
  const missing = Array.from({ length: count }, (_, k) => k).filter((k) => !seen.has(k));
  const wrong: string[] = [];
  if (missing.length) wrong.push(`${missing.length} of ${count} mutants judged by no part`);
  if ([...seen.values()].some((n) => n > 1)) wrong.push("mutants judged by two parts");
  if ([...seen.keys()].some((k) => k >= count)) wrong.push("mutants the domain does not have");
  if (new Set(parts.map((p) => p.commit)).size > 1) wrong.push("parts of several commits");
  return { survived: parts.flatMap((p) => p.survived).sort((a, b) => a - b), wrong };
}

/** The lines a unified diff without context (`git diff -U0`) adds or rewrites, by file: [first, last], both in. */
export function changedLines(diff: string): Map<string, [number, number][]> {
  const out = new Map<string, [number, number][]>();
  let file = "";
  for (const l of diff.split("\n")) {
    if (l.startsWith("+++ ")) file = l.slice(4).replace(/^b\//, "");
    const m = /^@@ -\S+ \+(\d+)(?:,(\d+))? @@/.exec(l);
    // (« +12,0 »: lines taken out after line 12 — the statement there is judged again, its neighbour gone)
    if (m) out.set(file, [...(out.get(file) ?? []), [+m[1]!, +m[1]! + Math.max(0, Number(m[2] ?? 1) - 1)]]);
  }
  return out;
}
export const onChanged = (m: Pick<Mutant, "file" | "line" | "before">, lines: Map<string, [number, number][]>) => {
  const last = m.line + m.before.split("\n").length - 1;
  return (lines.get(m.file) ?? []).some(([a, b]) => m.line <= b && last >= a);
};

/** The survivors of a domain's last score, if the mutants it killed are still killed: src/ the same, its tests only added to. */
async function lastScore(d: Domain, ms: Mutant[]): Promise<{ last?: Set<string>; why?: string }> {
  const at = join(ROOT, `docs/progress/verification/mutation-${d.id}.json`);
  if (!existsSync(at)) return { why: "it has none" };
  const r = JSON.parse(require("node:fs").readFileSync(at, "utf8")) as { commit: string; mutants: number; survivors: { id: string }[] };
  if (r.mutants !== ms.length) return { why: `${r.mutants} mutants then, ${ms.length} now` };
  const tests = d.verify.flat().filter((a) => a.endsWith(".test.ts"));
  const stat = await Bun.$`git -C ${ROOT} diff --numstat ${r.commit} -- src ${tests}`.nothrow().quiet();
  if (stat.exitCode) return { why: `its commit ${r.commit} is not here` };
  for (const l of stat.stdout.toString().trim().split("\n").filter(Boolean)) {
    const [, removed, file] = l.split("\t") as [string, string, string];
    if (file.startsWith("src/")) return { why: `${file} changed since ${r.commit}` };
    if (removed !== "0") return { why: `${file} lost ${removed} line(s) since ${r.commit}: a mutant it killed may live` };
  }
  return { last: new Set(r.survivors.map((s) => s.id)) };
}

export const FLOORS = "docs/progress/verification/floors-mutation.json";
export interface Floor {
  score: number;
  /** the run or the commit it was reached on */
  from: string;
  /** a floor lowered by hand: why */
  why?: string;
}
export const readFloors = (root = ROOT): Record<string, Floor> =>
  existsSync(join(root, FLOORS)) ? JSON.parse(require("node:fs").readFileSync(join(root, FLOORS), "utf8")).floors : {};

/** What a domain's score must not fall under: its floor, or the goal while it has none. */
export const leastOf = (d: { id: string; threshold: number }, floors: Record<string, Floor>) => floors[d.id]?.score ?? d.threshold;

/** What a night says of every domain: those under what they must not fall under, those it gave no score — the whole bench in one place,
 *  whatever job each was judged by. (30 Dec 2026: the `score` job named its two merged domains, eleven others failed each in its own.) */
export function nightSaid(
  domains: { id: string; threshold: number }[],
  scores: { domain: string; score: number }[],
  floors: Record<string, Floor>,
): { table: string[]; failed: string | null } {
  const pct = (x: number) => (x * 100).toFixed(1);
  const rows = domains.map((d) => ({ d, s: scores.find((x) => x.domain === d.id)?.score, least: leastOf(d, floors) }));
  const under = rows.filter((r) => r.s !== undefined && r.s < r.least).sort((a, b) => a.s! - a.least - (b.s! - b.least));
  const none = rows.filter((r) => r.s === undefined);
  const said = [
    ...(under.length
      ? [`${under.length} under their floor — ${under.map((r) => `${r.d.id} ${pct(r.s!)} (${pct(r.least)})`).join(", ")}`]
      : []),
    ...(none.length ? [`${none.length} without a score — ${none.map((r) => r.d.id).join(", ")}`] : []),
  ];
  const kind = (r: (typeof rows)[number]) => (r.s === undefined ? "NO SCORE" : r.s < r.least ? "UNDER" : "held");
  return {
    table: [
      "| Domain | Score | Floor | |",
      "|---|---|---|---|",
      ...[...none, ...under, ...rows.filter((r) => !none.includes(r) && !under.includes(r))].map(
        (r) => `| ${r.d.id} | ${r.s === undefined ? "—" : `${pct(r.s)} %`} | ${pct(r.least)} % | ${kind(r)} |`,
      ),
    ],
    failed: said.length ? `${NIGHT_SAID}${said.join(" ; ")}` : null,
  };
}
/** how its one line begins, which scripts/pre-push.ts looks for among the run's annotations */
export const NIGHT_SAID = "mutation bench: ";

/** The floors after a night: raised where it did better, given to a domain that reached the goal for the first time — never lowered. */
export function raisedFloors(
  floors: Record<string, Floor>,
  night: { domain: string; score: number; threshold: number }[],
  from: string,
): Record<string, Floor> {
  const out = { ...floors };
  for (const n of night) if (n.score > (floors[n.domain]?.score ?? n.threshold - 1e-9)) out[n.domain] = { score: n.score, from };
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => (a < b ? -1 : 1)));
}

/** A domain's score said; a whole run's written (docs/progress/verification/mutation-<id>.json). False: under its floor. */
function conclude(
  d: Domain,
  ms: Mutant[],
  survivors: Mutant[],
  equivalent: { m: Mutant; why: string }[],
  partial: boolean,
  from: { commit: string; dirty: boolean },
): boolean {
  const killed = ms.length - survivors.length;
  // (to the four digits it is kept with, as the floors are)
  const score = ms.length ? +(killed / ms.length).toFixed(4) : 0;
  const least = leastOf(d, readFloors());
  const pct = (x: number) => `${(x * 100).toFixed(1)} %`;
  console.log(
    `  ${d.id}: ${killed}/${ms.length} killed = ${pct(score)} ${score >= least ? "≥" : "<"} ${pct(least)}, its floor${score < d.threshold ? ` — under the goal, ${pct(d.threshold)}` : ""}${partial ? " (partial run)" : ""}`,
  );
  for (const s of survivors) console.log(`    survivor ${s.id}: ${s.before.slice(0, 80).replace(/\s+/g, " ")} → ${s.after}`);
  for (const e of equivalent) console.log(`    equivalent ${e.m.id} (not counted): ${e.why}`);
  if (partial) return true;
  mkdirSync(join(ROOT, "docs/progress/verification"), { recursive: true });
  writeFileSync(
    join(ROOT, `docs/progress/verification/mutation-${d.id}.json`),
    `${JSON.stringify(
      {
        domain: d.id,
        text: d.text,
        date: new Date().toISOString(),
        ...from,
        host: require("node:os").hostname(),
        mutants: ms.length,
        killed,
        score,
        threshold: d.threshold,
        verify: d.verify.map((c) => c.join(" ")),
        equivalent: equivalent.map(({ m, why }) => ({ id: m.id, file: m.file, line: m.line, why })),
        survivors: survivors.map((s) => ({
          id: s.id,
          file: s.file,
          line: s.line,
          op: s.op,
          before: s.before.slice(0, 160),
          after: s.after,
        })),
      },
      null,
      1,
    )}\n`,
  );
  return score >= least;
}

// (its usage, nothing run: « --help » used to start the whole campaign)
if (import.meta.main && process.argv.includes("--help")) {
  console.log(
    (await Bun.file(import.meta.path).text())
      .split("\n")
      .filter((l) => l.startsWith("//   bun "))
      .join("\n"),
  );
  process.exit(0);
}
if (import.meta.main && process.argv.includes("--fetch")) {
  const gh = (...a: string[]) => {
    const r = Bun.spawnSync(["gh", ...a], { cwd: ROOT });
    if (!r.success) throw new Error(`gh ${a.join(" ")}: ${r.stderr.toString()}`);
    return r.stdout.toString();
  };
  const asked = arg("--fetch");
  const fields = "databaseId,createdAt,headSha";
  const run = JSON.parse(
    asked && /^\d+$/.test(asked)
      ? gh("run", "view", asked, "--json", fields)
      : gh("run", "list", "--workflow", "mutation.yml", "--status", "completed", "--limit", "1", "--json", fields, "--jq", ".[0]"),
  ) as { databaseId: number; createdAt: string; headSha: string };
  const dir = mkdtempSync(join(tmpdir(), "kerr-mutation-"));
  gh("run", "download", String(run.databaseId), "-p", "mutation-*", "-D", dir);
  type Score = { domain: string; date: string; score: number; threshold: number };
  const night: Score[] = [];
  for (const f of new Bun.Glob("**/mutation-*.json").scanSync(dir)) {
    const text = await Bun.file(join(dir, f)).text();
    const s = JSON.parse(text) as Score;
    // (a file older than the run: the committed one uploaded by a job that judged nothing)
    if (s.date < run.createdAt) continue;
    night.push(s);
    writeFileSync(join(ROOT, `docs/progress/verification/mutation-${s.domain}.json`), text);
  }
  rmSync(dir, { recursive: true, force: true });
  const floors = readFloors();
  const next = raisedFloors(floors, night, `run ${run.databaseId}, ${run.headSha.slice(0, 9)}`);
  writeFileSync(
    join(ROOT, FLOORS),
    `${JSON.stringify({ note: "scripts/mutate.ts: raised by --fetch, lowered only by hand, with `why`", floors: next }, null, 1)}\n`,
  );
  const pct = (x: number) => `${(x * 100).toFixed(1)} %`;
  for (const d of DOMAINS) {
    const s = night.find((n) => n.domain === d.id)?.score;
    const least = leastOf(d, floors);
    const said =
      s === undefined
        ? "not judged that night"
        : `${pct(s)} — ${s < least ? `UNDER its floor, ${pct(least)}` : s < d.threshold ? "held, under the goal" : "reached"}`;
    if (s === undefined || s < d.threshold || s < least) console.log(`  ${d.id}: ${said}`);
  }
  console.log(`mutate: ${night.length} of ${DOMAINS.length} domains' scores of ${run.createdAt} brought here, the floors in ${FLOORS}`);
  process.exit(0);
}
if (import.meta.main && process.argv.includes("--night")) {
  // (the scores of the jobs' artifacts, and those just merged)
  const scores: { domain: string; score: number }[] = [];
  for (const dir of [arg("--night")!, join(ROOT, "docs/progress/verification")])
    if (existsSync(dir))
      for (const f of new Bun.Glob("**/mutation-*.json").scanSync(dir)) {
        const s = await Bun.file(join(dir, f)).json();
        if (!scores.some((x) => x.domain === s.domain)) scores.push(s);
      }
  const { table, failed } = nightSaid(DOMAINS, scores, readFloors());
  console.log(table.join("\n"));
  const page = process.env.GITHUB_STEP_SUMMARY;
  if (page)
    writeFileSync(page, `## ${failed ?? "Mutation bench: every domain judged, none under its floor"}\n\n${table.join("\n")}\n`, {
      flag: "a",
    });
  if (failed) console.log(`${process.env.GITHUB_ACTIONS ? "::error title=Mutation bench::" : ""}${failed}`);
  process.exit(failed ? 1 : 0);
}
if (import.meta.main && process.argv.includes("--ids")) {
  // (the nightly CI's matrix, as JSON — .github/workflows/mutation.yml)
  console.log(JSON.stringify(nightlyJobs()));
  process.exit(0);
}

if (import.meta.main) {
  const only = arg("--only");
  const max = Number(arg("--max") ?? Infinity);
  const mergeDir = arg("--merge");
  const domains = DOMAINS.filter((d) => (mergeDir ? (d.shards ?? 1) > 1 : !arg("--domain") || d.id === arg("--domain")));
  const [shard, shards] = (arg("--shard") ?? "1/1").split("/").map(Number) as [number, number];
  if (!(shard >= 1 && shard <= shards)) throw new Error(`--shard ${arg("--shard")}: i/n, i from 1 to n`);
  // (each file read ONCE — the run's snapshot: the mutants' offsets are its, and each is written into the copies from it.
  //  8 Dec 2026: read afresh at each mutant, a file edited in the working tree during the run shifted every later mutant of
  //  it — release.ts edited mid-run, 9 « survivors » that were mutants applied at the wrong place)
  const snapshot = new Map<string, string>();
  const read = (f: string) => {
    if (!snapshot.has(f)) snapshot.set(f, require("node:fs").readFileSync(join(ROOT, f), "utf8") as string);
    return snapshot.get(f)!;
  };
  const commit = (await Bun.$`git -C ${ROOT} rev-parse --short HEAD`.text()).trim();
  const dirty = (await Bun.$`git -C ${ROOT} status --porcelain -- src tests`.text()).trim() !== "";
  let bad = false;
  const since = arg("--base");
  const lines = since ? changedLines(await Bun.$`git -C ${ROOT} diff -U0 ${since} -- src server`.text()) : null;
  let judged = 0;
  for (const d of domains) {
    if (!mergeDir) await afterMeasure(`mutate ${d.id}`);
    const every = d.mutants(read);
    const { of: eq, lost } = equivalentsOf(d, every);
    for (const k of lost) console.log(`  ! ${d.id}: « ${k} » names no mutant any more`);
    const equivalent = [...eq].map(([m, why]) => ({ m, why }));
    let ms = every.filter((m) => !eq.has(m) && (!only || only.split("|").some((o) => m.id.includes(o))));
    const all = ms.length;
    ms = ms.slice(0, max);
    if (mergeDir) {
      const parts = [...new Bun.Glob(`**/part-${d.id}-*.json`).scanSync(mergeDir)].map(
        (f) => JSON.parse(require("node:fs").readFileSync(join(mergeDir, f), "utf8")) as Part,
      );
      const { survived, wrong } = mergeParts(all, parts);
      console.log(`\n${d.id} — ${parts.length} part(s) of ${d.shards}`);
      if (wrong.length) console.log(`  ✗ no score: ${wrong.join(", ")}`);
      const from = { commit: parts[0]?.commit ?? commit, dirty };
      if (
        wrong.length ||
        !conclude(
          d,
          ms,
          survived.map((k) => ms[k]!),
          equivalent,
          false,
          from,
        )
      )
        bad = true;
      continue;
    }
    // (--survivors: the killed stay killed — the same code, the same tests and more —, only the others are judged again)
    const whole = ms;
    if (lines) {
      ms = ms.filter((m) => onChanged(m, lines));
      if (!ms.length) continue;
      judged += ms.length;
    }
    const again = process.argv.includes("--survivors");
    if (again) {
      const { last, why } = await lastScore(d, whole);
      if (!last) {
        console.log(`  ✗ ${d.id}: not from its last score — ${why}`);
        bad = true;
        continue;
      }
      ms = ms.filter((m) => last.has(m.id));
      if (!ms.length) {
        console.log(`  ${d.id}: its last score has no survivor`);
        continue;
      }
    }
    // (its mutants' places in the whole list, kept for the merge)
    const places = shardOf(ms.length, shard, shards);
    ms = places.map((k) => ms[k]!);
    console.log(`\n${d.id} — ${d.text}: ${ms.length}${ms.length < all ? ` of ${all}` : ""} mutants, threshold ${d.threshold * 100} %`);
    if (process.argv.includes("--list")) {
      for (const m of ms) console.log(`  ${m.id}   ${m.before.slice(0, 60).replace(/\s+/g, " ")} → ${m.after}`);
      continue;
    }
    // (several copies of the tree, one mutant at a time in each — the verification is single-threaded)
    const jobs = Math.max(1, Math.min(ms.length, Number(arg("--jobs") ?? Math.min(4, Math.floor(require("node:os").cpus().length / 2)))));
    const dirs = Array.from({ length: jobs }, () => makeCopy());
    // (the copies hold the snapshot's text of every mutated file, whatever the tree became since)
    for (const w of dirs) for (const [f, text] of snapshot) writeFileSync(join(w, f), text);
    const dir = dirs[0]!;
    try {
      const t0 = performance.now();
      const cover = d.covered ? await unitsOf(dirs, d.verify) : null;
      const base = cover ? { ok: !cover.failed, failed: cover.failed } : await runVerify(dir, d.verify, 600_000);
      if (!base.ok) {
        console.log(`  ✗ the verification fails on the tree unmutated — no score: ${base.failed}`);
        bad = true;
        continue;
      }
      const baseMs = performance.now() - t0;
      console.log(
        `  unmutated: verification passes (${(baseMs / 1000).toFixed(1)} s${cover ? `, ${cover.units.length} pieces, their lines read` : ""}); ${jobs} at once`,
      );
      const timeout = Math.max(60_000, baseMs * 4);
      const judges = (m: Mutant): { cmds: string[][]; limits: number | number[] } => {
        if (!cover) return { cmds: d.verify, limits: timeout };
        const to = m.line + m.before.split("\n").length - 1;
        const by = judgedBy(cover.units, m.file, m.line, to);
        const us = [...by.first, ...by.then];
        // (a mutant that loops for ever is stopped at its own test's time, not the whole verification's: 8 min, 27 Dec 2026)
        return { cmds: us.map((u) => u.cmd), limits: us.map((u) => 20_000 + 5 * u.ms) };
      };
      const survivors: Mutant[] = [];
      let next = 0;
      let done = 0;
      const worker = async (wdir: string) => {
        while (next < ms.length) {
          const m = ms[next++]!;
          const path = join(wdir, m.file);
          const text = read(m.file);
          // (the mutant where it was made, or the run is wrong — never a mutant at the wrong place counted)
          if (text.slice(m.start, m.end) !== m.before) throw new Error(`${m.id}: its text moved — the snapshot is not the mutants'`);
          writeFileSync(path, text.slice(0, m.start) + m.after + text.slice(m.end));
          const by = judges(m);
          const r = await runVerify(wdir, by.cmds, by.limits);
          writeFileSync(path, text);
          if (r.ok) survivors.push(m);
          const why = r.ok ? (by.cmds.length ? "" : "   (no test loads its file)") : `   (${r.failed.slice(0, 90)})`;
          console.log(`  [${++done}/${ms.length}] ${r.ok ? "SURVIVED" : "killed  "} ${m.id}${why}`);
        }
      };
      await Promise.all(dirs.map(worker));
      if (lines && survivors.length) bad = true;
      survivors.sort((a, b) => ms.indexOf(a) - ms.indexOf(b));
      if (shards > 1) {
        const part: Part = { domain: d.id, commit, ran: places, survived: survivors.map((m) => places[ms.indexOf(m)]!) };
        mkdirSync(join(ROOT, "remote-results/mutation"), { recursive: true });
        writeFileSync(join(ROOT, `remote-results/mutation/part-${d.id}-${shard}.json`), JSON.stringify(part));
        console.log(
          `  part ${shard}/${shards}: ${survivors.length} of ${ms.length} survived — the score, all the parts together (--merge)`,
        );
      } else if (!conclude(d, again ? whole : ms, survivors, equivalent, (!again && ms.length < all) || !!only, { commit, dirty }))
        bad = true;
    } finally {
      if (process.argv.includes("--keep")) console.log(`  copies kept: ${dirs.join(" ")}`);
      else for (const x of dirs) rmSync(x, { recursive: true, force: true });
    }
  }
  if (lines)
    console.log(`mutate: ${judged} mutant(s) on the lines changed since ${since}${judged ? "" : " — nothing for the bench to judge"}`);
  process.exit(bad ? 1 : 0);
}
