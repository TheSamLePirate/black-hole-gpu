# Les temps d'image par scène et par machine

Carnet de [PLAN-REGLAGES-MACHINES](../../PLAN-REGLAGES-MACHINES.md) — format et règles : [README](README.md).
On y note : un temps d'image p50/p95, une cadence, borné ou non, état thermique.

| Date (UTC) | Machine | Commit | Source | État | Ce qui a été vu |
|---|---|---|---|---|---|
| 2026-12-04 22:55 | M1 Max | 1a5672d15 | e2e `studio-rv8` `RV8_WAIT=shaders` (Luxembourg-ville) | mesuré | Image de film Studio sans attente de données, raster, sous-échantillonnage ×1, ratio 1,2 (rendu 1536×864, film 1280×720), F-35 cockpit à 300 m, crépuscule : **médiane 116 ms, p95 137 ms, max 319 ms** par image, composition et encodage H.264 compris (252 images en 34,0 s). Paris à 500 m, même réglage : 252 images en 36,5 s. Machine non bornée (pas un palier soutenu) |
| 2026-12-09 00:49 | iPad Pro M1, Safari 27.2 (60 Hz) | 034a2db40 (site publié) | `ipad.ts diag`, run `20261209-014712` | mesuré | Artemis (orbite, Ranger), cadence libre, iPad frais : 22–30 images/s, `gpuFrameMs` 24–34 ms sur 2 min ; canevas 1123 × 802 |
| 2026-12-09 01:04 | iPad Pro M1, Safari 27.2 | 034a2db40 (site publié) | `ipad.ts diag`, runs `-015656` et `-020305` | mesuré | F-35 au-dessus de Toulon (600–1 500 m, crépuscule) : 13 images/s, 75,1 ms affichés (`showFps`) pendant les compilations ; image 18–25 ms puis 50–60 ms une fois les noyaux du sol entrés, des images de 4,2 s et 2,3 s juste avant la perte du GPU |
