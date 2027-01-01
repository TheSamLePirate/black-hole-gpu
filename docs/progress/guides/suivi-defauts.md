# Guides : ce qu’il faut reprendre quand un défaut est corrigé

Relevé le 29 décembre 2026. Les numéros sont des lignes de `docs/guides/_src/<page>`, à quelques lignes près ; les défauts sont dans [PROBLEMES-A-REGLER](../../PROBLEMES-A-REGLER.md), « Relevés en écrivant les guides de pilotage ». Après une correction : reprendre la phrase, puis `bun scripts/build-guides.ts <appareil>` ; pour une image, `scripts/guide-shots.ts` ([KIT](../../guides/_src/KIT.md)).

Reste à reprendre, une fois le défaut corrigé :


- endurance.html, image `carte-lune` ; ranger.html, image `carte` : distances écrites « AU », « UA » dans le jeu depuis `efe9df28b`
- ec130.html et h145.html, captures de la fiche « Préparer un vol » : elles montrent 100 % allumé ; le jeu ouvre maintenant sur 50 % (à refaire avec le prochain lot de guides)

Déjà repris le 29 décembre 2026 : tout ce que les lots de l'espace, de l'interface, des hélicoptères, de la navette, de l'A320, des drones et des missions entières ont réglé.

Repris le 1er janvier 2027 : ec130.html 240 et 263, h145.html 94 (100 % est un réservoir plein, départ à 50 %, `feat/helico-plein`).
