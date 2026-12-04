# Les machines

Carnet de [PLAN-REGLAGES-MACHINES](../../PLAN-REGLAGES-MACHINES.md) — format et règles : [README](README.md).
On y note : un comportement propre à une machine : limites WebGPU, chaleur, cache de compilation, écran, pilote.

| Date (UTC) | Machine | Commit | Source | État | Ce qui a été vu |
|---|---|---|---|---|---|
| 2026-12-05 00:20 | kerr-mini | a3d9166c6 | sondes `tmpprobe-dock-aim` (Chrome plein écran 1920×1080) | observé | Le mini rend par défaut sous le canevas en orbite près de la Terre (échelle dynamique) : le suréchantillonnage temporel (TAAU) y tourne, et tout ce qui était dessiné après lui manquait à l'image (l'ISS, le JWST, jusqu'à 5f8149adc). Conclusion pour le plan : un profil du mini passe par le TAAU ; toute passe tardive se vérifie dans ce mode |
