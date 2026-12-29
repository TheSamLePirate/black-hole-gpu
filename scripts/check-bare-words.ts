// English written straight to the player: a sentence built in the code that no dictionary can reach. In the interface every text goes
// through t(), tf() or tr() (src/i18n.ts); a template with a value in it — `${b.name} perigee ${km}` — has no key, a plain literal absent from
// the French dictionary has no translation. Read on the syntax tree: what is given to a field or a call that shows it (note, error, label,
// title, toast, fail…) and holds English words, outside a t / tf / tr. The displays kept in English on purpose — an aircraft's own
// screens —, what a model or a developer reads and the GPU objects' names are left out (OUT).
//
//   bun scripts/check-bare-words.ts        the list, file by file
import ts from "typescript";
import { FRENCH } from "../src/i18n";

/** what shows its text: the fields and variables, the calls */
const FIELDS = new Set([
  "note",
  "error",
  "label",
  "title",
  "hint",
  "text",
  "why",
  "tip",
  "summary",
  "textContent",
  "said",
  "cap",
  "afterText",
]);
const CALLS = new Set(["toast", "say", "fail", "onPilotMessage", "onRadio"]);
/** left out: the aircraft's own displays (English in the real ones), the models' and the developers' texts, the language's own tables */
const OUT =
  /^src\/(ai|obc|a320|shuttle|i18n|verify|sim|systems|activities|lab|shaders|bench|crew|automation|f35\/(pcd|hmd)|heli\/deck|ui\/(graph|bench|telemetry-page|cockpitscreens|keys)|net\/(proto|transport)|(camera|load|settings|war)\/graph|load\/trace-wire)|\/graph\/|^src\/(renderer|ship|craft-beams|chartoverlay|character-renderer|vegetation\/|launch\/fx-renderer|scanner\/pass|system\/(stage0|scenery|scenery-raster|terrain-raster|street-level|earth-maps))/;
const WORDS =
  /\b(the|of|to|in|on|at|from|then|than|not|no|with|over|under|first|and|or|is|are|was|by|for|its|already|away|asked|around|burn|flight|orbit|lined|up|down)\b/i;
const english = (s: string) => /[A-Za-z]{2,}[^A-Za-z]+[A-Za-z]{2,}/.test(s) && WORDS.test(s);

const nameOf = (n: ts.Node): string | null =>
  ts.isIdentifier(n) || ts.isStringLiteral(n) || ts.isPrivateIdentifier(n) ? n.text : ts.isPropertyAccessExpression(n) ? n.name.text : null;

export interface Bare {
  at: string;
  text: string;
}
/** The bare sentences of one source. */
export function bareWords(file: string, src: string): Bare[] {
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true);
  const out: Bare[] = [];
  const told = (n: ts.Node) => {
    const line = sf.getLineAndCharacterOfPosition(n.getStart()).line + 1;
    if (ts.isTemplateExpression(n)) {
      const words = [n.head.text, ...n.templateSpans.map((s) => s.literal.text)].join(" ");
      if (english(words)) out.push({ at: `${file}:${line}`, text: n.getText().slice(0, 120) });
      for (const s of n.templateSpans) told(s.expression);
    } else if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) {
      if (english(n.text) && !FRENCH.has(n.text)) out.push({ at: `${file}:${line}`, text: n.text.slice(0, 120) });
    } else if (ts.isConditionalExpression(n)) {
      // (a pair written in place: French there, English here)
      if (!/\bfr\b|isFr\(\)|\blang\b/i.test(n.condition.getText())) told(n.whenTrue), told(n.whenFalse);
    } else if (ts.isBinaryExpression(n)) told(n.left), told(n.right);
    else if (ts.isParenthesizedExpression(n) || ts.isAsExpression(n) || ts.isNonNullExpression(n)) told(n.expression);
  };
  const walk = (n: ts.Node) => {
    // (the registry's names: the development graph's, shown to nobody)
    if (ts.isCallExpression(n) && nameOf(n.expression) === "register") return;
    if (ts.isPropertyAssignment(n) && FIELDS.has(nameOf(n.name) ?? "")) told(n.initializer);
    else if (ts.isVariableDeclaration(n) && n.initializer && FIELDS.has(nameOf(n.name) ?? "")) told(n.initializer);
    else if (
      ts.isBinaryExpression(n) &&
      (n.operatorToken.kind === ts.SyntaxKind.EqualsToken || n.operatorToken.kind === ts.SyntaxKind.PlusEqualsToken) &&
      FIELDS.has(nameOf(n.left) ?? "")
    )
      told(n.right);
    else if (ts.isCallExpression(n) && CALLS.has(nameOf(n.expression) ?? "")) for (const a of n.arguments) told(a);
    ts.forEachChild(n, walk);
  };
  walk(sf);
  return out;
}

/** The whole source's. */
export async function allBareWords(): Promise<Bare[]> {
  const out: Bare[] = [];
  for await (const f of new Bun.Glob("src/**/*.ts").scan(".")) if (!OUT.test(f)) out.push(...bareWords(f, await Bun.file(f).text()));
  return out.sort((a, b) => a.at.localeCompare(b.at, "en", { numeric: true }));
}

if (import.meta.main) for (const b of await allBareWords()) console.log(`${b.at}  ${b.text}`);
