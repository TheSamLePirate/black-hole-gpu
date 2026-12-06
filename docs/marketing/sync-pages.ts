// Keep the two self-contained pages in sync without changing the game's build/server.
// Text edits go through the repository's atomic patch tool.
const style = `<!-- KERR_MARKETING_STYLE_START -->\n<style>\n${await Bun.file("docs/marketing/experience.css").text()}</style>\n<!-- KERR_MARKETING_STYLE_END -->`;
const script = `<!-- KERR_MARKETING_SCRIPT_START -->\n<script type="module">\n${await Bun.file("docs/marketing/experience.js").text()}</script>\n<!-- KERR_MARKETING_SCRIPT_END -->`;
const edits = [];
for (const file of ["docs/kerr.html", "docs/decouvrir.html"]) {
  const html = await Bun.file(file).text();
  for (const [kind, replacement, initial] of [
    ["STYLE", style, '<link rel="stylesheet" href="marketing/experience.css">'],
    ["SCRIPT", script, '<script src="marketing/experience.js" defer></script>'],
  ]) {
    const find = html.match(new RegExp(`<!-- KERR_MARKETING_${kind}_START -->[\\s\\S]*?<!-- KERR_MARKETING_${kind}_END -->`))?.[0] ?? initial;
    if (find !== replacement) edits.push({ file, find, replace: replacement });
  }
}
if (edits.length) {
  const patch = `${Bun.env.TMPDIR ?? "/tmp"}/kerr-marketing-sync-${crypto.randomUUID()}.json`;
  await Bun.write(patch, JSON.stringify(edits));
  const proc = Bun.spawn(["bun", "scripts/patch.ts", patch, "--quiet"], { stdout: "inherit", stderr: "inherit" });
  const code = await proc.exited;
  await Bun.file(patch).delete();
  if (code) process.exit(code);
} else console.log("Marketing pages already in sync.");
