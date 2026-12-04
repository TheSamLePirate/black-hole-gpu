# Les temps d'image par scène et par machine

Carnet de [PLAN-REGLAGES-MACHINES](../../PLAN-REGLAGES-MACHINES.md) — format et règles : [README](README.md).
On y note : un temps d'image p50/p95, une cadence, borné ou non, état thermique.

| Date (UTC) | Machine | Commit | Source | État | Ce qui a été vu |
|---|---|---|---|---|---|
| 2026-12-04 22:55 | M1 Max | 1a5672d15 | e2e `studio-rv8` `RV8_WAIT=shaders` (Luxembourg-ville) | mesuré | Image de film Studio sans attente de données, raster, sous-échantillonnage ×1, ratio 1,2 (rendu 1536×864, film 1280×720), F-35 cockpit à 300 m, crépuscule : **médiane 116 ms, p95 137 ms, max 319 ms** par image, composition et encodage H.264 compris (252 images en 34,0 s). Paris à 500 m, même réglage : 252 images en 36,5 s. Machine non bornée (pas un palier soutenu) |
