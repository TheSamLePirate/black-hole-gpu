# Piloter un hélicoptère — le cours, puis la référence

Ce document apprend à piloter l'**Airbus H145** du jeu, au clavier, à la manette ou au HOTAS, comme à un LLM qui passe par `__bh`. Le
H145 est un hélicoptère de secours biturbine de 3,8 t : rotor de 10,80 m à cinq pales, rotor de queue caréné (Fenestron). Il vole sur la
vraie Terre (WGS84). La **partie I** est le cours, la **partie II** la référence du code.

*Rédigé le 27 décembre 2026 (UTC), lots H0 à H2 de [PLAN-NAVETTE-HELICOPTERES](PLAN-NAVETTE-HELICOPTERES.md). Les recettes des leçons 1 à
3 sont celles que volent `tests/e2e/heli.e2e.test.ts` et `tests/heli-flight.test.ts`. Le code fait foi. À venir : la suite de l'autopilote
(H3), le poste de pilotage et ses écrans (H4), les systèmes, les pannes et le treuil (H5), se poser partout (H6), l'école (H7).*

Pour les avions : [VOL-AVIONS](VOL-AVIONS.md) ; les vaisseaux : [VOL-VAISSEAUX](VOL-VAISSEAUX.md) ; les drones : [VOL-DRONES](VOL-DRONES.md).

---

# Partie I — Le cours

## Ce qu'il faut comprendre

- **Trois commandes.** Le **levier** (pas collectif) monte ou descend. Le **manche** (pas cyclique) penche le rotor : l'appareil part du
  côté où il penche. Le **palonnier** tourne le nez.
- **Quatre niveaux d'aide**, touche **F**, du plus assisté au plus nu :

| Niveau | Le manche demande | Le levier demande | Commandes lâchées |
|---|---|---|---|
| **Stationnaire tenu** (au départ) | une vitesse au sol | une montée | la vitesse est gardée ; à l'arrêt, la place, la hauteur et le cap sont tenus |
| **Assiette tenue** | une inclinaison et une assiette | le pas des pales | il revient à plat |
| **Amorti** | une vitesse de rotation | le pas des pales | il dérive doucement |
| **Nu** | le pas des pales | le pas des pales | il part : il se pilote sans arrêt |

- **⌫** coupe les automatismes : le stationnaire tenu passe en assiette tenue, et le levier est à vous.

## Leçon 1 — Décoller et tenir le stationnaire

1. Prendre le H145 : écran titre › **En avion** › appareil **Airbus H145** ; ou **H145** dans le choix de l'appareil ; ou
   `__bh.heli.fly()`. Il attend sur la piste la plus proche, rotor tournant.
2. **↑** : il décolle. Lâcher : il s'arrête de monter et tient sa place à quelques centimètres.
3. **Q / D** (clavier AZERTY) : il tourne sur place. **Z / S, A / E** : il se déplace, à la vitesse demandée par la durée de l'appui.

## Leçon 2 — Avancer, virer, revenir

1. **Z** tenu : il baisse le nez et prend de la vitesse, 110 km/h en 12 s environ. Lâcher : il la garde, à la même hauteur.
2. Au-dessus de 65 km/h, **A / E** l'incline et il vire ; lâcher : il se remet à plat et garde son nouveau cap.
3. **S** tenu : il cabre, ralentit et s'arrête. Il ne repart en arrière que si l'on relâche puis tire de nouveau.

## Leçon 3 — Se poser

1. À l'arrêt au-dessus du sol, tenir **↓**. Il descend à 5 m/s, puis ralentit de lui-même en approchant : il touche sous 1 m/s.
2. Garder **↓** : le levier finit de descendre, l'appareil pèse sur ses patins.
3. Se poser à plat : au-delà de 6 m/s, ou si le rotor touche le sol, l'appareil est perdu. **⇧X** le repose là où il a décollé.

## Leçon 4 — Ce qui tue

- **L'anneau tourbillonnaire** : descendre vite, sans vitesse, moteur en puissance, c'est tomber dans son propre souffle. L'alarme
  « ANNEAU TOURBILLONNAIRE » s'allume. Manche en avant pour en sortir ; tirer sur le levier aggrave la chute.
- **Un moteur en panne** : il vole encore en palier à 120 km/h, mais ne tient plus le stationnaire à pleine charge.
- **Les deux moteurs** : levier en bas tout de suite, 120 km/h. L'air qui remonte à travers le rotor l'entraîne (autorotation, environ
  10 m/s de descente). Près du sol, cabrer, puis lever le levier pour amortir.

## Au clavier, à la manette, au HOTAS

| Action | Clavier (AZERTY) | Manette | HOTAS |
|---|---|---|---|
| Manche | Z S · A E | stick gauche | le manche |
| Palonnier | Q D | LB · RB | la torsion ou les pédales |
| Levier | ↑ ↓ | RT · LT | la manette des gaz ; en stationnaire tenu, son milieu tient la hauteur |
| Niveau d'aide | F | A ou Menu | une touche |
| Portes coulissantes (sous 110 km/h) | ⇧B | X | une touche |
| Reposer | ⇧X | — | une touche |
| Phare d'atterrissage | la touche des avions | — | — |

## Par `__bh`

```js
__bh.heli.fly();                 // null : pris ; sinon la raison
__bh.heli.state();               // place (WGS84), hauteurs, vitesses, assiette, couple, rotor, ce qu'il tient…
__bh.heli.mode("att");           // gtc · att · sas · off
__bh.heli.air({ lat: 45.9, lon: 6.87, h: 1500, hdg: 180, speed: 50 }); // en l'air, équilibré
```

---

# Partie II — La référence du code

| Fichier | Ce qu'il tient |
|---|---|
| `src/heli/rotor.ts` | un rotor par éléments de pale (16 azimuts × 8 rayons) : flux induit (quantité de mouvement, anneau tourbillonnaire, moulinet), effet de sol (Hayden), battement, décrochage, compressibilité |
| `src/heli/h145.ts` | le H145 : ses rotors, son Fenestron, ses moteurs (Arriel 2E), sa cellule, ses limites (`LIMITS`, EASA R.010) |
| `src/heli/trim.ts` | l'équilibre en vol stabilisé, les inerties |
| `src/heli/afcs.ts` | les quatre niveaux d'aide (`gtc`, `att`, `sas`, `off`) |
| `src/heli/flight.ts` | le vol : 240 pas par seconde, repère local ancré sur l'ellipsoïde, patins, chocs, carburant |
| `src/heli/pose.ts` | ce qu'on en dessine : pales, plateau cyclique, Fenestron, portes, flou de rotation |
| `src/heli/api.ts` | `__bh.heli`, l'outil `helicopter` de TARS |
| `src/controller/heliflight.ts` | le contrôleur : pris, posé, piloté à chaque image, laissé |
| `src/audio/heli-voice.ts` | sa voix : passage des pales, claquement, souffle, Fenestron, turbines |

**Tenu aux chiffres publiés** (`tests/heli-rotor.test.ts`) : plafond de stationnaire hors effet de sol 2 729 m et dans l'effet de sol
3 807 m à 3 800 kg (à 250 et 350 m près), croisière de 241 km/h au couple continu (à 5 % près).

**Limites du jeu, à ce jour.** Le rotor ne heurte ni les arbres ni les bâtiments (H6). Le poste n'a pas encore son tableau de bord (H4) :
les instruments sont ceux du HUD. Les niveaux du son sont estimés, sans enregistrement de référence. Pas de givrage ni de masque de vent.
