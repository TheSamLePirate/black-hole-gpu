# Guides : ce qu’il faut reprendre quand un défaut est corrigé

Relevé le 29 décembre 2026. Les numéros sont des lignes de `docs/guides/_src/<page>`, à quelques lignes près ; les défauts sont dans [PROBLEMES-A-REGLER](../../PROBLEMES-A-REGLER.md), « Relevés en écrivant les guides de pilotage ». Après une correction : reprendre la phrase, puis `bun scripts/build-guides.ts <appareil>` ; pour une image, `scripts/guide-shots.ts` ([KIT](../../guides/_src/KIT.md)).

Corrigé, image à refaire :

- f35.html, `heros` et `ejection` ; a320.html, `croisiere` : le trait d'un pixel, la fumée du siège
- lander.html, `a-pied` : les points rouges sous le ventre
- navette.html, `separation` : les fumées coupées net

Reste à reprendre, une fois le défaut corrigé :

- endurance.html 962 : la boîte RELATIVITÉ, absente quand un vaisseau est amarré
- ec130.html 263 : « 100 % » donne 215 kg, la moitié du réservoir (h145.html 94 : 360 kg)
- endurance.html, image `carte-lune` ; ranger.html, image `carte` : distances écrites « AU », « UA » dans le jeu depuis `efe9df28b`

Déjà repris le 29 décembre 2026 : tout ce que les lots de l'espace, de l'interface, des hélicoptères, de la navette, de l'A320, des drones et des missions entières ont réglé.
