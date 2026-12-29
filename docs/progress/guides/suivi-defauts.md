# Guides : ce qu’il faut reprendre quand un défaut est corrigé

Relevé le 29 décembre 2026. Les numéros sont des lignes de `docs/guides/_src/<page>`, à quelques lignes près ; les défauts sont dans [PROBLEMES-A-REGLER](../../PROBLEMES-A-REGLER.md), « Relevés en écrivant les guides de pilotage ». Après une correction : reprendre la phrase, puis `bun scripts/build-guides.ts <appareil>` ; pour une image, `scripts/guide-shots.ts` ([KIT](../../guides/_src/KIT.md)).

Reste à reprendre, une fois le défaut corrigé :

- f35.html, image `heros` ; a320.html, image `croisiere` : le rectangle d'un pixel autour de l'appareil
- lander.html, image `a-pied` : les points rouges sous le ventre
- h145.html, image `flotteurs` : la tache claire dans la mer
- endurance.html 962 : la boîte RELATIVITÉ, absente quand un vaisseau est amarré
- endurance.html, dès que `fix/plan-lune-endurance` est fusionné : retirer la note « Lisez toujours le prix du départ » et la phrase « Beaucoup plus : planifiez un autre jour » de la liste vers la Lune ; refaire les images `carte-lune` et `plan-mission` et leurs légendes (« une heure », « vingt et une heures »)
- navette.html, image `separation` : les fumées coupées net
- ec130.html 263 : « 100 % » donne 215 kg, la moitié du réservoir (h145.html 94 : 360 kg)

Déjà repris le 29 décembre 2026 : tout ce que les lots de l'espace, de l'interface, des hélicoptères, de la navette, de l'A320 et des drones ont réglé.
