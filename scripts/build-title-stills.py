"""The scenes' large pictures behind the title's pages (docs/PLAN-AVANT-JEU-AAA.md) from scripts/title-stills.ts's captures
(remote-results/stills/<slug>.png, 1920 x 1080): 1600 x 900 webp in assets/stage/, and src/ui/title/stage-art.ts, one import a scene.
usage: python3 scripts/build-title-stills.py   (Pillow; bun for the scenes' names)"""
import json
import os
import subprocess

from PIL import Image

SRC, OUT = "remote-results/stills", "assets/stage"
os.makedirs(OUT, exist_ok=True)
names = json.loads(
    subprocess.check_output(
        ["bun", "-e", 'const s = await import("./src/settings"); const g = await import("./scripts/scene-slug"); console.log(JSON.stringify(Object.keys(s.presets).map((n) => [n, g.sceneSlug(n)])))']
    )
)
total = 0
imports, entries = [], []
for name, slug in names:
    src, out = f"{SRC}/{slug}.png", f"{OUT}/{slug}.webp"
    if os.path.exists(src):
        Image.open(src).convert("RGB").resize((1600, 900), Image.LANCZOS).save(out, "WEBP", quality=66, method=6)
    if not os.path.exists(out):
        print("no picture:", name)
        continue
    total += os.path.getsize(out)
    i = len(imports)
    imports.append(f'import s{i} from "../../../assets/stage/{slug}.webp";')
    entries.append(f"  {json.dumps(name, ensure_ascii=False)}: s{i},")
with open("src/ui/title/stage-art.ts", "w") as f:
    f.write(
        "// The scenes' large pictures, behind the title's pages (scripts/title-stills.ts, scripts/build-title-stills.py writes this).\n"
        + "\n".join(imports)
        + "\n\nexport const STAGE_ART: Record<string, string> = {\n"
        + "\n".join(entries)
        + "\n};\n"
    )
print(len(imports), "of", len(names), f"— {total / 1e6:.1f} MB")
