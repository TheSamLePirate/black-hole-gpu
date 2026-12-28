// Every call of the interface's t() / tf() / tr() reaches the i18n module's: a local of the same name (a time `t`, a tangent) hides it, and
// the text stays English, or the page throws. Read by scope alone — nothing imported is opened, no type is worked out: 25 s of processor
// before (28 Dec 2026, a push refused by its time limit on a busy Mac), about a second since.
//   bun scripts/check-i18n-calls.ts
import { readFileSync } from "node:fs";
import ts from "typescript";

/** `sources`: the files looked at, by path (default: src/'s, those that hold such a call). */
export function shadowedCalls(sources = sourcesWithCalls()): string[] {
  const options: ts.CompilerOptions = { noResolve: true, noLib: true, types: [], target: ts.ScriptTarget.ESNext };
  const host: ts.CompilerHost = {
    getSourceFile: (name, target) => (sources.has(name) ? ts.createSourceFile(name, sources.get(name)!, target, true) : undefined),
    getDefaultLibFileName: () => "lib.d.ts",
    writeFile: () => {},
    getCurrentDirectory: () => "",
    getCanonicalFileName: (f) => f,
    useCaseSensitiveFileNames: () => true,
    getNewLine: () => "\n",
    fileExists: (f) => sources.has(f),
    readFile: (f) => sources.get(f),
  };
  const program = ts.createProgram([...sources.keys()], options, host);
  const checker = program.getTypeChecker();
  const out: string[] = [];
  for (const sf of program.getSourceFiles()) {
    // (the names this file imports from the i18n module: any call of one of them must reach it)
    const imported = new Set<string>();
    for (const st of sf.statements)
      if (ts.isImportDeclaration(st) && /\/i18n["']$/.test(st.moduleSpecifier.getText(sf)))
        st.importClause?.namedBindings?.forEachChild((b) => ts.isImportSpecifier(b) && imported.add(b.name.text));
    const visit = (n: ts.Node) => {
      if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && /^(t|tf|tr)$/.test(n.expression.text)) {
        const first = n.arguments[0];
        const literal = first && (ts.isStringLiteral(first) || ts.isObjectLiteralExpression(first));
        const sym = checker.getSymbolAtLocation(n.expression);
        const decl = sym?.declarations?.[0];
        const fromI18n = decl && (ts.isImportSpecifier(decl) || decl.getSourceFile().fileName.endsWith("src/i18n.ts"));
        if ((literal || imported.has(n.expression.text)) && !fromI18n) {
          const { line } = sf.getLineAndCharacterOfPosition(n.getStart());
          out.push(`${sf.fileName}:${line + 1}`);
        }
      }
      ts.forEachChild(n, visit);
    };
    visit(sf);
  }
  return out;
}

function sourcesWithCalls(): Map<string, string> {
  const out = new Map<string, string>();
  for (const f of new Bun.Glob("src/**/*.{ts,tsx}").scanSync(".")) {
    if (f.endsWith(".d.ts")) continue;
    const text = readFileSync(f, "utf8");
    if (/\b(t|tf|tr)\(/.test(text)) out.set(f, text);
  }
  return out;
}

if (import.meta.main) console.log(shadowedCalls().join("\n") || "ok");
