// The loadings' static inventory, read from the sources' syntax trees (no browser, no GPU): every place of src/ that can
// start a loading, a shader compile or a shader change — and a check that docs/lore/CARTE-CHARGEMENTS.md names each of them
// (docs/lore/PLAN-VERIFICATION-CHARGEMENTS.md, VC2). The map is hand-written; this keeps it honest, both ways.
//
//   bun scripts/load-inventory.ts            the inventory, as text (counts by kind and by file)
//   bun scripts/load-inventory.ts --json     machine-readable (what the loadings' graph, VC3, will be grounded on)
//   bun scripts/load-inventory.ts --check    the map against the code, and the code against the map (exit 1)
//   bun scripts/load-inventory.ts --write    regenerate the map's annex (between the inventory markers)
//
// What a site is (a syntax node, not a text match — a type-only `import("./x").T` is not a load, a commented call is not one):
//   pipeline   device.createRenderPipeline / createComputePipeline (+Async): a compile — on the page's thread when not async
//   module     device.createShaderModule
//   key        an assignment to featureKey, tuneKey or costViewMode, and each `cond ? bit : 0` of featuresOf: what changes
//              the tracer's kernels
//   prewarm    a call of prewarmNear / prewarmEarthFlight / prewarmStop, an assignment to .departure or aheadKey: a
//              compile or a loading asked ahead
//   stage      loading.stage / track / fetch: a loading the player is told of (its id, when a literal)
//   veil       a call of GameEntry's play: the game's inputs held behind the entry's veil
//   worker     new Worker / new SharedWorker
//   fetch      a call of the global fetch (the service worker's own, src/sw.ts, left out: it is the cache, not a load)
//   import     a real dynamic import() — a file loaded at run time
//
// It is not a proof of behaviour: it says where the loadings are, not what the player sees (VC5–VC7).
import { Glob } from "bun";
import ts from "typescript";

export type SiteKind = "pipeline" | "module" | "key" | "prewarm" | "stage" | "veil" | "worker" | "fetch" | "import";

export interface Site {
  kind: SiteKind;
  file: string;
  line: number;
  /** the function it stands in: `Class.method`, `fn`, or "(module)" */
  within: string;
  /** in a constructor or a static `create`: done when the object is made (the page's start, for the renderer's) */
  atCreation: boolean;
  /** pipeline: compiled off the page's thread */
  async?: boolean;
  /** what it names — key: the bit's expression; stage: its id; prewarm, veil: the call; import: the module; worker: its file */
  what: string;
}

const KEY_NAMES = new Set(["featureKey", "tuneKey", "costViewMode"]);
const PREWARM_CALLS = new Set(["prewarmNear", "prewarmEarthFlight", "prewarmStop"]);
const PREWARM_FIELDS = new Set(["departure", "aheadKey"]);
const STAGE_CALLS = new Set(["stage", "track", "fetch"]);
const PIPELINE_CALLS: Record<string, { kind: "pipeline" | "module"; async: boolean }> = {
  createRenderPipeline: { kind: "pipeline", async: false },
  createComputePipeline: { kind: "pipeline", async: false },
  createRenderPipelineAsync: { kind: "pipeline", async: true },
  createComputePipelineAsync: { kind: "pipeline", async: true },
  createShaderModule: { kind: "module", async: false },
};
/** a file worth parsing: it holds one of the words a site is made of (the others have none) */
const HINT =
  /createRenderPipeline|createComputePipeline|createShaderModule|featureKey|tuneKey|costViewMode|prewarm|departure|aheadKey|loading\.|\.play\(|Worker\(|fetch\(|import\(/;

const short = (text: string, max = 70) => {
  const one = text.replace(/\s+/g, " ").trim();
  return one.length > max ? `${one.slice(0, max - 1)}…` : one;
};

/** The sites of one source file (pure: the text in, the sites out). */
export function scanSource(file: string, text: string): Site[] {
  if (!HINT.test(text)) return [];
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const out: Site[] = [];
  const lineOf = (n: ts.Node) => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;

  const place = (n: ts.Node): { within: string; atCreation: boolean } => {
    let fn = "";
    let cls = "";
    let atCreation = false;
    for (let p: ts.Node | undefined = n.parent; p; p = p.parent) {
      if (!fn) {
        if (ts.isConstructorDeclaration(p)) {
          fn = "constructor";
          atCreation = true;
        } else if ((ts.isMethodDeclaration(p) || ts.isGetAccessor(p) || ts.isSetAccessor(p) || ts.isFunctionDeclaration(p)) && p.name) {
          fn = p.name.getText(sf);
          if (ts.isMethodDeclaration(p) && fn === "create" && p.modifiers?.some((m) => m.kind === ts.SyntaxKind.StaticKeyword))
            atCreation = true;
        } else if ((ts.isArrowFunction(p) || ts.isFunctionExpression(p)) && ts.isVariableDeclaration(p.parent)) {
          fn = p.parent.name.getText(sf);
          atCreation = calledOnlyInConstructor(p.parent);
        } else if ((ts.isArrowFunction(p) || ts.isFunctionExpression(p)) && ts.isPropertyAssignment(p.parent)) {
          fn = p.parent.name.getText(sf);
        } else if (ts.isPropertyDeclaration(p) && !fn) {
          // (a field's initialiser runs with the constructor)
          fn = p.name.getText(sf);
          atCreation = true;
        }
      }
      if (!cls && (ts.isClassDeclaration(p) || ts.isClassExpression(p)) && p.name) cls = p.name.getText(sf);
    }
    return { within: cls && fn ? `${cls}.${fn}` : fn || cls || "(module)", atCreation };
  };
  /** a helper closure of a constructor (`const cp = (entry) => device.createComputePipeline(…)`) only called there, never kept nor
   *  passed: it runs at creation (B5, 16 Dec 2026 — ShipRenderer's cp and plume were read as late; its glassPipe, kept in a field and
   *  called by the frame, stays late) */
  /** a function run where it is written: `(() => { … })()` (its body runs with what holds it) */
  const isIife = (f: ts.Node): boolean => {
    let e: ts.Node = f;
    while (ts.isParenthesizedExpression(e.parent)) e = e.parent;
    return ts.isCallExpression(e.parent) && e.parent.expression === e;
  };
  const calledOnlyInConstructor = (decl: ts.VariableDeclaration): boolean => {
    let ctor: ts.Node | undefined = decl.parent;
    while (ctor && !ts.isConstructorDeclaration(ctor)) {
      if (ts.isFunctionLike(ctor) && !isIife(ctor)) return false;
      ctor = ctor.parent;
    }
    if (!ctor || !ts.isIdentifier(decl.name)) return false;
    const name = decl.name.text;
    let only = true;
    const visit = (n: ts.Node) => {
      if (!only) return;
      const key =
        (ts.isPropertyAssignment(n.parent) || ts.isPropertyAccessExpression(n.parent) || ts.isMethodDeclaration(n.parent)) &&
        n.parent.name === n;
      if (ts.isIdentifier(n) && n.text === name && n !== decl.name && !key) {
        const call = n.parent;
        if (!(ts.isCallExpression(call) && call.expression === n)) only = false;
        // (called from a closure that outlives the constructor: late)
        for (let q: ts.Node | undefined = n.parent; q && q !== ctor; q = q.parent)
          if (ts.isFunctionLike(q) && q !== decl.initializer && !isIife(q)) only = false;
      }
      ts.forEachChild(n, visit);
    };
    visit(ctor);
    return only;
  };
  const add = (n: ts.Node, kind: SiteKind, what: string, more: Partial<Site> = {}) =>
    out.push({ kind, file, line: lineOf(n), ...place(n), what: short(what), ...more });

  /** the name a property access or an identifier ends with */
  const lastName = (e: ts.Expression): string | null =>
    ts.isIdentifier(e) ? e.text : ts.isPropertyAccessExpression(e) ? e.name.text : null;

  const visit = (n: ts.Node) => {
    if (ts.isCallExpression(n)) {
      const callee = n.expression;
      if (callee.kind === ts.SyntaxKind.ImportKeyword) {
        add(n, "import", n.arguments[0]?.getText(sf) ?? "?");
      } else if (ts.isIdentifier(callee) && callee.text === "fetch") {
        if (file !== "src/sw.ts") add(n, "fetch", n.arguments[0]?.getText(sf) ?? "?");
      } else if (ts.isPropertyAccessExpression(callee)) {
        const name = callee.name.text;
        const owner = lastName(callee.expression);
        // (an own key only: `x.toString()` is no pipeline)
        const pipe = Object.hasOwn(PIPELINE_CALLS, name) ? PIPELINE_CALLS[name] : undefined;
        if (pipe) {
          const label = /label:\s*["'`]([^"'`$]+)["'`]/.exec(n.arguments[0]?.getText(sf) ?? "")?.[1];
          add(n, pipe.kind, label ?? name, pipe.kind === "pipeline" ? { async: pipe.async } : {});
        } else if (PREWARM_CALLS.has(name)) add(n, "prewarm", `${name}()`);
        else if (owner === "loading" && STAGE_CALLS.has(name)) {
          const id = n.arguments[name === "fetch" ? 1 : 0];
          add(n, "stage", `${name} ${id && ts.isStringLiteralLike(id) ? id.text : `(${id?.getText(sf) ?? "?"})`}`);
        } else if (name === "play" && owner && /entry$/i.test(owner)) add(n, "veil", `${owner}.play()`);
        else if (name === "fetch" && owner && /^(globalThis|self|window)$/.test(owner) && file !== "src/sw.ts")
          add(n, "fetch", n.arguments[0]?.getText(sf) ?? "?");
      }
    } else if (ts.isNewExpression(n) && ts.isIdentifier(n.expression) && /^(Shared)?Worker$/.test(n.expression.text)) {
      add(n, "worker", n.arguments?.[0]?.getText(sf) ?? "?");
    } else if (
      ts.isBinaryExpression(n) &&
      n.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
      n.operatorToken.kind <= ts.SyntaxKind.LastAssignment
    ) {
      const name = lastName(n.left);
      if (name && KEY_NAMES.has(name)) add(n, "key", `${name} ${n.operatorToken.getText(sf)} ${n.right.getText(sf)}`);
      else if (name && PREWARM_FIELDS.has(name) && ts.isPropertyAccessExpression(n.left))
        add(n, "prewarm", `${n.left.getText(sf)} ${n.operatorToken.getText(sf)} …`);
    } else if (ts.isMethodDeclaration(n) && n.name.getText(sf) === "featuresOf" && n.body) {
      // (the settings' bits: each `cond ? bit : 0` of the returned sum)
      const bits = (e: ts.Node) => {
        if (ts.isConditionalExpression(e) && ts.isNumericLiteral(e.whenTrue)) {
          out.push({
            kind: "key",
            file,
            line: lineOf(e),
            within: "Renderer.featuresOf",
            atCreation: false,
            what: short(`featuresOf: ${e.condition.getText(sf)} ? ${e.whenTrue.text}`),
          });
        }
        ts.forEachChild(e, bits);
      };
      bits(n.body);
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}

/** The bit a key site sets, as the map names it: a number (512), a constant (FEATURE_TERRAIN_CACHE, NEAR_KIND_SHIFT), or null
 *  (a whole assignment — the key's start, a lab lever). */
export function keyBit(what: string): string | null {
  const feature = /featuresOf: .* \? (\d+)$/.exec(what);
  if (feature) return feature[1]!;
  const or = /^featureKey \|= (.*)$/.exec(what);
  if (!or) return null;
  return /\b(FEATURE_\w+|NEAR_KIND_SHIFT)\b/.exec(or[1]!)?.[1] ?? /^(\d+)$/.exec(or[1]!.trim())?.[1] ?? null;
}

/** Whether the map's hand-written text names this file: its path from src/, its last two segments, its name alone, or a
 *  pattern written in the map (`gis/*.ts`, `system/scenery*.ts`, `cell-*.ts`). */
export function mapNames(body: string, patterns: RegExp[], file: string): boolean {
  const rel = file.replace(/^src\//, "");
  const parts = rel.split("/");
  const base = parts[parts.length - 1]!;
  if (body.includes(rel) || body.includes(base)) return true;
  if (parts.length > 1 && body.includes(parts.slice(-2).join("/"))) return true;
  return patterns.some((p) => p.test(rel) || p.test(base));
}

/** The patterns the map writes in backticks (a `*` in a path of .ts files). */
export function mapPatterns(body: string): RegExp[] {
  const out: RegExp[] = [];
  for (const m of body.matchAll(/`([\w./-]*\*[\w./*-]*\.ts)`/g)) {
    const re = m[1]!.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, "[^/]*");
    out.push(new RegExp(`(^|/)${re}$`));
  }
  return out;
}

/** The `path.ts:line` references of the map to files of src/ (the files it points at, and where; its path from src/, or
 *  shorter). A script's or a test's is not one. */
export function mapRefs(body: string): { path: string; line: number | null }[] {
  const out: { path: string; line: number | null }[] = [];
  for (const m of body.matchAll(/(?<![\w./*-])((?:[\w-]+\/)*[\w.-]+\.ts)(?::(\d+))?/g)) {
    const path = m[1]!;
    if (/^(scripts|tests)\//.test(path) || /\.test\.ts$/.test(path) || path.includes("*")) continue;
    out.push({ path: path.replace(/^src\//, ""), line: m[2] ? Number(m[2]) : null });
  }
  return out;
}

/** The settings a `featuresOf(s)` method reads (`s.<name>`), from its syntax tree: what changes the kernels' key (LOAD-6). */
export function featureSettings(text: string): string[] {
  const sf = ts.createSourceFile("x.ts", text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const out = new Set<string>();
  const visit = (n: ts.Node) => {
    if (ts.isMethodDeclaration(n) && n.name.getText(sf) === "featuresOf" && n.body) {
      const param = n.parameters[0]?.name.getText(sf);
      const read = (e: ts.Node) => {
        if (ts.isPropertyAccessExpression(e) && ts.isIdentifier(e.expression) && e.expression.text === param) out.add(e.name.text);
        ts.forEachChild(e, read);
      };
      read(n.body);
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return [...out].sort();
}

const ROOT = new URL("..", import.meta.url).pathname;
const DOC = `${ROOT}docs/lore/CARTE-CHARGEMENTS.md`;
const BEGIN = "<!-- load-inventory:begin (bun scripts/load-inventory.ts --write) -->";
const END = "<!-- load-inventory:end -->";
const KINDS: SiteKind[] = ["pipeline", "module", "key", "prewarm", "stage", "veil", "worker", "fetch", "import"];

export async function inventory(root = ROOT): Promise<{ sites: Site[]; lines: Map<string, number> }> {
  const files: string[] = [];
  for await (const f of new Glob("src/**/*.ts").scan(root)) if (!f.endsWith(".d.ts") && !/\.test\.ts$/.test(f)) files.push(f);
  files.sort();
  const sites: Site[] = [];
  const lines = new Map<string, number>();
  for (const f of files) {
    const text = await Bun.file(root + f).text();
    lines.set(f, text.split("\n").length);
    sites.push(...scanSource(f, text));
  }
  return { sites, lines };
}

/** The map against the code and the code against the map: what is wrong, as sentences (none: the map holds). */
export function check(body: string, sites: Site[], lines: Map<string, number>): string[] {
  const wrong: string[] = [];
  const patterns = mapPatterns(body);
  // 1. the code → the map: every file with a site is named
  const byFile = new Map<string, Site[]>();
  for (const s of sites) byFile.set(s.file, [...(byFile.get(s.file) ?? []), s]);
  for (const [file, list] of byFile) {
    if (mapNames(body, patterns, file)) continue;
    const kinds = [...new Set(list.map((s) => s.kind))].join(", ");
    wrong.push(`la carte ne nomme pas ${file} (${list.length} site(s) : ${kinds} ; le premier à la ligne ${list[0]!.line})`);
  }
  // 2. the code → the map: every bit of the kernels' key is named
  for (const s of sites.filter((x) => x.kind === "key")) {
    const bit = keyBit(s.what);
    if (bit && !new RegExp(`(^|[^\\w])${bit}([^\\w]|$)`).test(body))
      wrong.push(`la carte ne nomme pas le bit « ${bit} » de la clé des noyaux (${s.file}:${s.line})`);
  }
  // 3. the code → the map: every loading stage is named
  for (const s of sites.filter((x) => x.kind === "stage")) {
    const id = /^(?:stage|track) (\S+)$/.exec(s.what)?.[1];
    if (id && !id.startsWith("(") && !body.includes(`\`${id}\``))
      wrong.push(`la carte ne nomme pas l'étape de chargement « ${id} » (${s.file}:${s.line})`);
  }
  // 4. the map → the code: every file it points at exists, every line is in it
  const known = [...lines.keys()];
  for (const r of mapRefs(body)) {
    const hits = known.filter((f) => f === `src/${r.path}` || f.endsWith(`/${r.path}`));
    if (!hits.length) {
      wrong.push(`la carte cite ${r.path}, qui n'est pas dans src/`);
      continue;
    }
    if (r.line !== null && !hits.some((f) => r.line! <= lines.get(f)!))
      wrong.push(`la carte cite ${r.path}:${r.line}, au-delà de la fin du fichier (${lines.get(hits[0]!)} lignes)`);
  }
  return [...new Set(wrong)];
}

function annex(sites: Site[]): string {
  const head = Bun.spawnSync(["git", "rev-parse", "--short", "HEAD"], { cwd: ROOT }).stdout.toString().trim();
  const now = new Date().toISOString().replace(/\.\d+Z$/, "Z");
  const o: string[] = [];
  const n = (k: SiteKind) => sites.filter((s) => s.kind === k);
  const pipes = n("pipeline");
  o.push(
    `_Généré le ${now} sur \`${head}\` (arbre de travail) par \`bun scripts/load-inventory.ts --write\`. Ne pas éditer à la main._`,
    "",
  );
  o.push(
    `**${sites.length} sites** dans ${new Set(sites.map((s) => s.file)).size} fichiers : ${pipes.length} créations de pipeline ` +
      `(${pipes.filter((p) => !p.async).length} synchrones, dont ${pipes.filter((p) => !p.async && !p.atCreation).length} hors d'un constructeur ; ` +
      `${pipes.filter((p) => p.async).length} asynchrones), ${n("module").length} modules de shader, ${n("key").length} écritures de la clé des noyaux, ` +
      `${n("prewarm").length} anticipations, ${n("stage").length} étapes de chargement, ${n("veil").length} voile(s), ${n("worker").length} workers, ` +
      `${n("fetch").length} téléchargements, ${n("import").length} \`import()\` réels.`,
    "",
  );
  const table = (title: string, list: Site[]) => {
    o.push(`#### ${title} (${list.length})`, "", "| site | dans | quoi |", "|---|---|---|");
    for (const s of list) o.push(`| \`${s.file}:${s.line}\` | \`${s.within}\` | ${s.what.replace(/\|/g, "\\|")} |`);
    o.push("");
  };
  table("B.1 Clé des noyaux", n("key"));
  table("B.2 Anticipations", n("prewarm"));
  table("B.3 Voile d'entrée", n("veil"));
  table("B.4 Étapes de chargement annoncées", n("stage"));
  // (the late synchronous ones only: the others are counted by file below)
  table(
    "B.5 Pipelines synchrones hors d'un constructeur",
    pipes.filter((p) => !p.async && !p.atCreation),
  );
  table("B.6 Workers", n("worker"));
  table("B.7 `import()` réels", n("import"));
  o.push("#### B.8 Par fichier", "", `| fichier | ${KINDS.join(" | ")} |`, `|---|${KINDS.map(() => "---:").join("|")}|`);
  const byFile = new Map<string, Record<SiteKind, number>>();
  for (const s of sites) {
    const x = byFile.get(s.file) ?? (Object.fromEntries(KINDS.map((k) => [k, 0])) as Record<SiteKind, number>);
    x[s.kind]++;
    byFile.set(s.file, x);
  }
  for (const [f, x] of [...byFile].sort((a, b) => a[0].localeCompare(b[0])))
    o.push(`| \`${f}\` | ${KINDS.map((k) => x[k] || "").join(" | ")} |`);
  return o.join("\n");
}

if (import.meta.main) {
  const args = new Set(process.argv.slice(2));
  const { sites, lines } = await inventory();
  if (args.has("--json")) console.log(JSON.stringify(sites, null, 1));
  else if (args.has("--check")) {
    const body = (await Bun.file(DOC).text()).split(BEGIN)[0]!;
    const wrong = check(body, sites, lines);
    if (wrong.length) {
      console.log(`docs/lore/CARTE-CHARGEMENTS.md et le code ne s'accordent pas sur ${wrong.length} point(s) :`);
      for (const w of wrong) console.log(`  - ${w}`);
      console.log("\nCorriger la carte (ou le code), puis : bun scripts/load-inventory.ts --write");
      process.exit(1);
    }
    console.log(
      `docs/lore/CARTE-CHARGEMENTS.md nomme les ${new Set(sites.map((s) => s.file)).size} fichiers des ${sites.length} sites de chargement.`,
    );
  } else if (args.has("--write")) {
    const doc = await Bun.file(DOC).text();
    const a = doc.indexOf(BEGIN);
    const b = doc.indexOf(END);
    if (a < 0 || b < a) throw new Error("markers not found in docs/lore/CARTE-CHARGEMENTS.md");
    await Bun.write(DOC, `${doc.slice(0, a + BEGIN.length)}\n\n${annex(sites)}\n\n${doc.slice(b)}`);
    console.log("annex regenerated in docs/lore/CARTE-CHARGEMENTS.md");
  } else {
    for (const k of KINDS) console.log(`${String(sites.filter((s) => s.kind === k).length).padStart(4)}  ${k}`);
    console.log(`${String(sites.length).padStart(4)}  sites, ${new Set(sites.map((s) => s.file)).size} files`);
  }
}
