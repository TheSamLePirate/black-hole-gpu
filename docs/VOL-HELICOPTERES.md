# Piloter un hélicoptère — le cours, puis la référence

Ce document apprend à piloter les deux hélicoptères du jeu, au clavier, à la manette ou au HOTAS, comme à un LLM qui passe par `__bh`.
L'**Airbus H145** est un hélicoptère de secours biturbine de 3,8 t : rotor de 10,80 m à cinq pales, rotor de queue caréné (Fenestron). L'**EC130**
est un hélicoptère de tourisme de 2,5 t, à une turbine et trois pales : sa leçon est la onzième, tout le reste est commun. Ils volent sur la
vraie Terre (WGS84). La **partie I** est le cours, la **partie II** la référence du code.

*Rédigé le 27 décembre 2026 (UTC), lots H0 à H9 de [PLAN-NAVETTE-HELICOPTERES](PLAN-NAVETTE-HELICOPTERES.md). Les recettes des leçons 1 à
3 et 5 sont celles que volent `tests/e2e/heli.e2e.test.ts` et `tests/heli-flight.test.ts`, celles de la leçon 11 `tests/e2e/heli-ec130.e2e.test.ts`
et `tests/heli-ec130*.test.ts`. Le code fait foi.*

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

- **⌫** coupe les automatismes : l'autopilote et le vol vers un lieu s'arrêtent, le stationnaire tenu passe en assiette tenue, et le
  levier est à vous.

- **Perdu ? Touche T.** Il se remet à plat, s'arrête et tient sa place, d'où qu'il soit : penché, en piqué, de nuit.
- **Tab ouvre la roue** : tout ce qu'il sait faire, en français, rangé par ce qu'on veut (voler tout seul, travailler, l'école).

## Le plus simple : quatre gestes

1. **U** : il décolle et tient sa place.
2. **Tab › Voler tout seul** : l'aérodrome le plus proche, le retour au départ, le plan de vol, un tour autour d'un lieu.
3. **Z S A E** quand vous voulez piloter : il vous rend la main aussitôt. Lâchez : il garde sa vitesse, ou sa place à l'arrêt.
4. **F7** : il choisit une place libre et se pose.

Pendant que vous pilotez, avec le stationnaire tenu, **ses protections veillent** (réglage « Protections de l'hélicoptère », ou Tab › Aide au pilotage) :

- **le relief, les arbres et les bâtiments devant** : il monte à temps, ou ralentit s'il ne peut pas. L'affichage le dit. Sous 22 km/h environ, rien ne vous
  retient : vous vous posez où vous voulez ;
- **les moteurs coupés** : il descend seul en autorotation, tourne vers le terrain le plus dégagé qu'il puisse atteindre, cabre et se pose sur ses patins. Votre manche
  le tourne ailleurs si vous préférez. Moteurs coupés entre 20 et 150 m sans vitesse, il ne peut rien : c'est la zone interdite des vrais hélicoptères. Dans une
  forêt sans clairière à portée, il finit dans les arbres.

## Leçon 1 — Décoller et tenir le stationnaire

1. Prendre le H145 : écran titre › **En avion** › appareil **Airbus H145** ; ou **H145** dans le choix de l'appareil ; ou
   `__bh.heli.fly()`. Il attend sur la piste la plus proche, rotor tournant.
2. **↑** : il décolle, doucement près du sol (2 m/s), puis de plus en plus vite (7 m/s dès 10 m). Lâcher : il s'arrête à un mètre et demi de là au
   plus, et tient sa place à quelques centimètres.
3. **Q / D** (clavier AZERTY) : il tourne sur place. **Z / S, A / E** : il se déplace, à la vitesse demandée par la durée de l'appui.

**Le carburant.** Il part réservoir à moitié (360 kg sur 723 au H145, 215 sur 425 à l'EC130) ; « Préparer un vol » propose 30, 50, 75 ou 100 % du réservoir. Plein, il vole près de
deux fois plus longtemps, mais porte moins : au H145, le seau d'eau plein devient trop lourd.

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
- **Trop vite** : au-dessus de la vitesse à ne jamais dépasser (VNE : 278 km/h au H145, 287 à l'EC130 ; moins sans moteur), l'alerte « TROP VITE — VNE » sonne. Nez un peu haut, levier relâché.
- **Le moteur au ralenti en vol** (la poignée de l'EC130, ou les interrupteurs sur IDLE) : il ne porte plus l'appareil, comme une panne. Remis sur « vol », il le porte de nouveau.
- **Les deux moteurs** : avec les protections, il se pose seul (plus haut). Sans elles, ou à l'exercice : levier en bas tout de suite, 120 km/h. L'air qui remonte à travers le rotor l'entraîne (autorotation, environ
  10 m/s de descente). Près du sol, cabrer, puis lever le levier pour amortir.

## Leçon 5 — Le laisser voler

1. **U** : il décolle seul et tient le stationnaire à 12 m.
2. **⇧,** (⇧M en QWERTY) : il suit le plan de vol (carte **M**, ou l'ordinateur de vol) et se pose au dernier point. Un seul point suffit :
   dans le plan de vol, cliquer la carte à l'endroit voulu. En route il garde 60 m au-dessus du relief qu'il voit venir, ralentit devant une pente trop raide, et freine
   à temps pour s'arrêter.
3. **F7** : il se pose là où il est, après s'être arrêté.
4. **ù** (' en QWERTY) en vol : il tient le cap, la vitesse et l'altitude qu'il a. Chaque axe est indépendant : pencher le manche lui reprend le cap,
   le pousser la vitesse, bouger le levier l'altitude. **ù** de nouveau : il lâche tout. Haut, lourd ou lent, il monte à ce que donne le moteur : le
   levier attend que le rotor ait repris ses tours.
5. **Tab › Voler tout seul › Tourner autour** : un cercle de 400 m à droite ou à gauche, ou de 60 m, le nez vers le lieu, pour regarder ou filmer. Il tient le cercle
   malgré le vent et passe au-dessus du relief.
6. **Aérodrome le plus proche** et **Revenir au départ** : il y va et s'y pose. Parti d'un navire, il y revient où qu'il soit.
7. Toucher une commande pendant un vol vers un lieu vous le rend aussitôt ; il garde la vitesse qu'il a.
8. **En salle, Tab › Voler tout seul › Ailier d'Ana** : il la rejoint et garde sa place à côté d'elle, un rotor d'écart, en croisière, en virage, jusqu'au
   stationnaire. Elle doit voler à 66 m/s (238 km/h) au plus. Une commande touchée, ou l'entrée choisie de nouveau, le fait lâcher.

## Leçon 6 — Le poste de pilotage

Vue **poste** (touche **V** jusqu'au cockpit). Le pilote est à droite. Tout se clique ; la molette ou un glisser tourne les boutons ; le nom et
la position de chaque commande s'affichent sous le pointeur.

- **Les trois écrans.** Devant le pilote la page de vol **FND** ; au milieu la page appareil **VMS** ; devant le copilote la carte **NAVD**.
  Les touches du haut changent la page : FND, NAVD, VMS, DMAP, OBC. Les touches au bord d'un écran font ce qui est écrit à côté.
- **L'ordinateur de bord Linux** : la page **OBC** d'un des trois écrans le démarre, montre la console de l'hélicoptère (ses chiffres, ses
  ordres) et son image. Il donne des ordres (cap, vitesse, altitude, décollage, treuil…), jamais le manche. ⌫ coupe ses commandes jusqu'à ce
  que vous lanciez un programme ou tapiez dans son terminal.
- **La page de vol.** En haut, ce qui tient chaque axe : levier, roulis, tangage — en vert ce que l'autopilote tient (`GTC.H` : stationnaire). À
  gauche, le **premier limiteur (FLI)** : à 10, un moteur est à sa limite, et le nom de celle-ci est écrit dessous (`TRQ` couple, `TOT` température,
  `N1`). Sous lui, la vitesse du rotor : verte entre 94 et 108 %.
- **Les cartes** colorent le sol selon la hauteur qu'il reste sous l'appareil : rouge au-dessus de vous, orange moins de 30 m, jaune moins de
  150 m, vert moins de 300 m. `TERRAIN AHEAD` : le relief à une minute devant est plus haut que vous.
- **L'autopilote** est sur la console : tourner un bouton règle un chiffre, le pousser le tient, le repousser le lâche. **AP1** ou **AP2** coupe tout.
- **Les deux navigateurs** se touchent : carte, plan de vol (« FLY THIS PLAN » le suit), radio.
- **Le plafonnier** : courant, carburant, feux, dégivrage. Couper la batterie et les deux génératrices éteint tout, sauf l'instrument de secours, et l'autopilote
  lâche. Couper les deux pompes de transfert vide en une demi-heure les réservoirs qui nourrissent les moteurs.
- **Moteurs** : interrupteurs `OFF`, `IDLE`, `FLIGHT` sous l'écran du milieu. Les deux boutons rouges `EMER OFF` coupent carburant et air ; `EXT` envoie
  un extincteur (il y en a deux).

- **Démarrer un moteur** : l'interrupteur sur `FLIGHT`, et une dizaine de secondes de démarreur : la turbine s'allume, chauffe, puis porte. Il lui faut du courant.

## Leçon 7 — Au travail : le crochet et le treuil

1. **Une charge.** En stationnaire immobile sous 15 m, **P** : une caisse de 600 kg pend à 10 m sous le crochet. Montez doucement : tirée d'un coup, l'élingue casse.
2. En route, elle se balance comme un pendule et traîne derrière vous. Accélérez et ralentissez en douceur ; arrêtez-vous tôt.
3. Posez-la : descendez jusqu'à ce que l'élingue se détende, puis **P** la lâche. Repassez au-dessus et **P** la reprend.
4. **Le treuil.** En stationnaire, **G** : la porte de droite s'ouvre et le sauveteur descend, 1 m par seconde, 90 m au plus. **G** arrête, **G** encore remonte.
   Tenez le stationnaire (aide complète, touche **F**) : c'est vous qui portez quelqu'un.
5. **La nuit**, **⇧F** allume le projecteur. Du siège, il éclaire où vous regardez ; quand quelque chose pend, il le suit.

## Leçon 8 — Les pannes

Demandez-les à TARS (« mets-moi une panne du rotor de queue ») ou par `__bh.heli.fail`. **⇧X** repose un appareil entier.

- **Feu moteur** : le bouton rouge `EMER OFF` du moteur, puis `EXT`. Sans réponse, il lâche en un peu plus d'une minute. L'autre moteur vous porte.
- **Rotor de queue** : la cabine part à droite sur elle-même. Levier en bas, de la vitesse : à 120 km/h la dérive la tient. Posez-vous en glissant sur une piste.
- **Les deux circuits hydrauliques** : les commandes suivent lentement. Des gestes petits, tôt. Un seul circuit perdu ne se sent pas.
- **Huile de la boîte principale** : posez-vous vite ; elle est prouvée pour une demi-heure à sec.
- **Calculateurs** : plus de stationnaire tenu ni d'autopilote ; il reste amorti.
- **Génératrices** : une seule suffit ; aucune, une demi-heure de batterie environ.

## Leçon 9 — Se poser partout

1. **Un toit.** Approchez à 15 m au-dessus, arrêtez-vous, descendez : la hauteur affichée est celle du toit. L'autopilote le fait seul : un lieu choisi sur la
   carte, avec « s'y poser ».
2. **Un arbre, un mur.** Le rotor fait 10,8 m de large. Il coupe les feuilles sur 50 cm, un message vous le dit : dégagez. Plus loin, il casse. Une branche, un mur,
   un mât : cassé aussitôt.
3. **Une place prise.** L'autopilote regarde le sol avant de descendre. S'il y a un mât, un arbre, de l'eau ou une pente de plus de 8°, il se pose à côté, à 42 m au plus,
   et dit de combien. S'il ne trouve rien, il reste au-dessus.
4. **Un navire.** Au-dessus du pont, à moins de 30 m et à peu près à sa vitesse, vos vitesses se comptent par rapport à lui : manche lâché, vous restez au-dessus
   du pont. **F7** en mer va s'y poser seul. **⇧X** vous y repose, où qu'il soit.
5. **L'eau.** Armez les flotteurs (leur interrupteur, sur le tableau) avant une traversée. Au contact, ils se gonflent en une seconde. Sans eux, l'appareil coule.
   **⇧P** les sort à la main, sous 150 km/h. Une fois sortis, ils le restent : **⇧X** (reposer l'hélicoptère) les range.

## Leçon 10 — L'école et les secours

Menu des défis, « Secours en hélicoptère » et « Leçons d'hélicoptère », ou l'écran-titre, ou TARS (« lance le secours en montagne »). Chaque étape est dite et
écrite sur la visée, avec la distance de son lieu. Le vol ne s'arrête jamais. À la fin, une note sur 100, la meilleure gardée. **⇧X** recommence.

| Exercice | Ce qu'on y apprend | Sur quoi il est noté |
|---|---|---|
| Le stationnaire | monter à 5 m, tenir 10 s, un demi-tour, se poser | la place tenue, le lieu et la douceur du posé |
| Partir, virer, s'arrêter | prendre 110 km/h, deux balises, revenir s'arrêter et se poser | la durée, le lieu, la douceur |
| Se poser sur le H | rejoindre l'hélisurface à 400 m, au centre, sans glisser | le lieu surtout, la douceur, la durée |
| L'autorotation | les deux moteurs coupés à 400 m | la douceur, le rotor gardé, la glissade |
| La charge au crochet | porter 600 kg à 250 m sans la balancer | le lieu, le balancement, la durée |
| L'alpiniste de la Mer de Glace | un blessé à 2 060 m, un fumigène orange | la durée, le câble tenu droit, la douceur |
| Le radeau au large de Porquerolles | 14 km de mer, flotteurs armés, un homme sur l'eau | idem |
| La nuit dans les calanques | chercher une petite lampe au projecteur, finir sur le toit de la Timone | idem |

**Treuiller quelqu'un.** Arrêtez-vous juste au-dessus, à 15 m. **G** : le sauveteur descend. Tenez la place, il attache la personne en cinq secondes. **G** encore : ils
remontent ensemble. À bord, elle pèse ; posez-vous là où on l'attend. Le câble coupé, ou l'appareil perdu : l'exercice est manqué.

**L'autorotation.** Levier en bas tout de suite. Gardez 120 km/h. À 30 m, cabrez : la vitesse redonne du rotor. Remettez à plat vers 7 m, puis le levier monte
pendant que l'appareil s'enfonce. Il n'y a qu'un essai par chute.

**Un départ lointain** attend que le sol soit chargé : l'appareil reste posé, le message le dit, et le temps de l'exercice ne court pas.

## Leçon 11 — L'EC130 : une seule turbine, tout l'autre sens

Le prendre : écran-titre › **En avion** › **EC130**, ou **EC130** dans le choix de l'appareil, ou `__bh.heli.fly("ec130")`. En vol, passer d'un hélicoptère à
l'autre garde la place et la vitesse.

1. **Le rotor tourne dans l'autre sens** (celui des aiguilles d'une montre, vu de dessus). Sans aide (niveau **Amorti** ou **Nu**), tout ce que vous avez appris sur le
   H145 s'inverse : au stationnaire il penche à droite de 3,5°, et lever le levier emmène le nez à gauche, à tenir au palonnier droit. Avec les deux premiers niveaux
   d'aide, vous ne le sentez pas.
2. **Une turbine.** Il n'y a pas de second moteur : dès que l'alarme sonne, levier en bas, puis 120 km/h. Il descend à 9 m/s environ, un peu moins vite que le
   H145. À 30 m, cabrer ; vers 7 m, à plat, et le levier monte. Gardez toujours en vue un champ où vous poser.
3. **Le poste.** Le pilote est à **gauche**. Devant lui, sept cadrans à aiguilles : vitesse, horizon, altitude ; hauteur radio, compas, vitesse verticale ; la montre. Au
   dessus, le tableau d'alarmes (vingt-cinq voyants) et le compte-tours du rotor : l'aiguille dans le vert.
4. **Le VEMD**, les deux écrans du milieu. Celui du haut montre la première limite (`TRQ` couple, `T4` chaleur, `N1`) : à 10, c'est la limite de décollage ; dans le jaune, cinq
   minutes au plus. Celui du bas change de page : l'appareil (carburant, courant, huile), le moteur, le poids — et la masse avec laquelle il peut tenir le stationnaire ici.
5. **La console** : le navigateur (carte, plan de vol, fréquences, et la page **OBC**, l'ordinateur de bord Linux), la radio, le transpondeur — quatre chiffres de 0 à 7, tapés l'un après l'autre —, les touches des systèmes,
   vertes quand elles sont en marche, puis les disjoncteurs. Un disjoncteur tiré éteint vraiment ce qu'il alimente.
6. **Arrêter tout, au sol** : le sélecteur de démarrage sur `OFF`, puis le frein du rotor. Il s'arrête en moins de vingt secondes. En vol, le frein refuse.
7. **Ce qu'il n'a pas** : un treuil. Un secours vous met donc aux commandes du H145. Il a un crochet (1 500 kg, et 3 050 kg en tout avec une charge), des flotteurs et un projecteur, aux mêmes touches.

| | H145 | EC130 |
|---|---|---|
| Masse au décollage | 3 800 kg | 2 500 kg |
| Turbines, couple à 100 % | 2 | 1, 598 kW |
| Croisière | 241 km/h | 237 km/h |
| À ne jamais dépasser | 278 km/h | 287 km/h ; moteur coupé 231 km/h |
| Siège du pilote | à droite | à gauche |

## Au clavier, à la manette, au HOTAS

| Action | Clavier (AZERTY) | Manette | HOTAS |
|---|---|---|---|
| Manche | Z S · A E | stick gauche | le manche |
| Palonnier | Q D | LB · RB | la torsion ou les pédales |
| Levier | ↑ ↓ | RT · LT | la manette des gaz ; en stationnaire tenu, son milieu tient la hauteur |
| Niveau d'aide | F | A | une touche |
| Stabiliser : à plat, arrêté, tenu | T | — | une touche |
| La roue : tout ce qu'il sait faire | Tab | — (au clavier seulement) | « Cible suivante », maintenue |
| Portes coulissantes (sous 110 km/h) | ⇧B | X | une touche |
| Décoller seul · se poser seul | U · F7 | — | une touche |
| Autopilote : tenir, lâcher | ù (' en QWERTY) | Menu | une touche |
| Suivre le plan de vol | ⇧, (⇧M en QWERTY) | — | une touche |
| Crochet : prendre, lâcher | P | croix bas | une touche |
| Treuil : descendre, arrêter, remonter | G | croix haut | une touche |
| Projecteur | ⇧F | — | — |
| Flotteurs de secours (armés d'abord) | ⇧P | — | — |
| Reposer, réservoirs pleins (un exercice : recommencer) | ⇧X | — | une touche |
| Phare d'atterrissage | la touche des avions | — | — |

## Par `__bh`

```js
__bh.heli.fly();                 // null : pris ; sinon la raison ("h145", "ec130" ; celui qu'on pilote, sinon le H145)
__bh.heli.state();               // place (WGS84), hauteurs, vitesses, assiette, couple, rotor, ce qu'il tient…
__bh.heli.mode("att");           // gtc · att · sas · off
__bh.heli.air({ lat: 45.9, lon: 6.87, h: 1500, hdg: 180, speed: 50 }); // en l'air, équilibré
__bh.heli.takeoff();             // jusqu'au stationnaire, 12 m
__bh.heli.go({ lat: 45.93, lon: 6.87, name: "Hôpital", land: true }); // il y va seul, s'y pose (hover : la hauteur au-dessus)
__bh.heli.ap({ hdg: 270, ias: 55, alt: 1800 });  // cap °, vitesse air m/s, et un seul de alt (sur la mer), vs, crht (sur le sol)
__bh.heli.land(); __bh.heli.plan(); __bh.heli.apOff();
__bh.heli.recover(); __bh.heli.home(); __bh.heli.field(); // stabilisé ; au départ ; à l'aérodrome le plus proche, posé
__bh.heli.tour({ r: 400 }); __bh.heli.tour({ lat: 48.858, lon: 2.294, facing: true, r: 200 }); __bh.heli.tour(null); // autour d'un lieu ; lâché
__bh.heli.protect(false);        // ses protections (réglage heliProtect) ; state().shield, state().fall : ce qu'elles font
__bh.heli.hook("bucket"); __bh.heli.drop();       // une charge au crochet, lâchée
__bh.heli.hoist("out");           // out · stop · in · cut
__bh.heli.ship("ford"); __bh.heli.floats();         // sur le porte-avions ; ses flotteurs (interrupteur « floats » d'abord)
__bh.heli.tasks(); __bh.heli.task("mountain"); __bh.heli.task(null); // l'école et les secours : la liste, un commencé, laissé
__bh.heli.fail("tail"); __bh.heli.failures(); __bh.heli.search();
```

---

# Partie II — La référence du code

| Fichier | Ce qu'il tient |
|---|---|
| `src/heli/rotor.ts` | un rotor par éléments de pale (16 azimuts × 8 rayons) : flux induit (quantité de mouvement, anneau tourbillonnaire, moulinet), effet de sol (Hayden), battement, décrochage, compressibilité |
| `src/heli/h145.ts` | le H145 : ses rotors, son Fenestron, ses moteurs (Arriel 2E), sa cellule, ses limites (`LIMITS`, EASA R.010) |
| `src/heli/ec130.ts` | l'EC130 : ses chiffres (EASA R.008, page technique d'Airbus) ; ce que ces sources ne donnent pas vient de la famille AS350, dit à sa ligne |
| `src/heli/machine.ts`, `machines.ts` | ce qu'est un hélicoptère pour le vol (`HeliMachine`) ; les deux. Aucune physique n'est dupliquée : `turn` dit le sens du rotor |
| `src/heli/trim.ts` | l'équilibre en vol stabilisé, les inerties |
| `src/heli/afcs.ts` | les quatre niveaux d'aide (`gtc`, `att`, `sas`, `off`), les modes supérieurs de l'autopilote (`hdg`, `ias`, `alt`, `vs`, `crht`), la protection du couple et du régime rotor |
| `src/heli/nav.ts` | le vol vers un lieu : monter, suivre le relief à 60 m, ralentir (0,7 m/s²), s'arrêter, se poser ; le relief dégagé devant (`keepClear`) ; le tour d'un lieu (`tourStep`) ; la descente sans moteurs vers la bande la plus dégagée (`clearStrip` : un virage, puis la ligne droite, 24 chemins essayés par image) |
| `src/controller/heliaids.ts` | ce qui le rend facile : `heliRecover`, `heliHome`, `heliField`, `heliTour`, ses protections (`shieldOn`, `stripOn`), l'aide gardée d'un vol à l'autre |
| `src/ui/heliwheel.ts`, `src/ui/hud/helihud.ts` | sa roue ; son affichage : vitesse et puissance, hauteur et montée, dérive vue de dessus, qui le pilote et où |
| `src/heli/systems.ts` | ses interrupteurs (une table), son courant, son carburant, ses moteurs, ses voyants |
| `src/heli/line.ts` | ce qui pend : élingue du crochet (1 600 kg, 10 m), câble du treuil (272 kg, 90 m, 1 m/s) ; pendule, vent, souffle du rotor, sol, traction rendue à l'appareil |
| `src/heli/world.ts` | ce qu'il rencontre d'autre que le sol : le disque du rotor contre un arbre, un mur, un mât ; les toits et les ponts où il tient ; où il peut se poser |
| `src/heli/tasks.ts` | l'école et les secours : leurs étapes, leurs lieux, leurs notes (pur) ; `src/controller/helitask.ts` les tient dans le jeu |
| `src/heli/hung.ts` | où le dessiner : bras du treuil, câble, charges, celles laissées au sol (`scripts/build-heli-gear.ts`) |
| `src/craft-beams.ts` | ses faisceaux sur le monde, la nuit : projecteur, phares de tous les appareils |
| `src/heli/deck.ts` | son poste : ses commandes sur le jeu, le jeu sur ses voyants (`scripts/build-h145-cockpit.py`) |
| `src/heli/deck130.ts`, `src/heli/du/ec130.ts` | le poste de l'EC130 et ses écrans (VEMD, navigateur, radio, transpondeur) : `scripts/build-ec130-cockpit.py`, ses cadrans `scripts/heli/dials.py` |
| `src/heli/du/` | les six écrans du H145 |
| `src/heli/flight.ts` | le vol : 240 pas par seconde, repère local ancré sur l'ellipsoïde, patins, chocs, carburant |
| `src/heli/pose.ts` | ce qu'on en dessine : pales, plateau cyclique, Fenestron, portes, flou de rotation |
| `src/heli/api.ts` | `__bh.heli`, l'outil `helicopter` de TARS |
| `src/controller/heliflight.ts` | le contrôleur : pris, posé, piloté à chaque image, laissé |
| `src/audio/heli-voice.ts` | sa voix : passage des pales, claquement, souffle, Fenestron, turbines |

**Tenu aux chiffres publiés** (`tests/heli-rotor.test.ts`) : plafond de stationnaire hors effet de sol 2 729 m et dans l'effet de sol
3 807 m à 3 800 kg (à 250 et 350 m près), croisière de 241 km/h au couple continu (à 5 % près).

**L'EC130** (`tests/heli-ec130.test.ts`, à 2 500 kg) : plafond de stationnaire hors effet de sol 2 666 m calculés pour 2 957 m publiés ; dans l'effet de sol 3 951 m
pour 3 429 m, soit 15 % de trop ; 237 km/h à 79 % de couple pour 81,3 % en continu ; montée de 9 m/s à 89 % ; moteur coupé, 9 m/s de descente à 120 km/h.

**L'autorotation automatique** (`heli/afcs.ts fallen`, `tests/heli-aids.test.ts`) : les deux appareils posés entiers dans 36 cas tirés au sort (70 à 450 m, 0 à 65 m/s, 9 m/s de
vent, pente de 5 %), toucher le plus dur 1,8 m/s ; 8 cas sur 8 au-dessus d'une bande de 200 m dans une forêt de 18 m. Dans le jeu, au-dessus des bois de Kennedy
à 330 m : revenu le long de la piste, posé à 1,2 m/s (`tests/e2e/heli-aids.e2e.test.ts`, 27 déc.).

**Limites du jeu, à ce jour.** Les autres navires que les porte-avions n'ont pas de pont où se poser ; les vagues ne le font pas rouler sur l'eau. Les chiffres des moteurs autres que le couple
(N1, TOT, huile, débit) sont estimés d'après lui. L'essuie-glace et les prises de la cabine
se manœuvrent sans effet dehors. Une charge ne heurte que le sol. En salle, les autres voient ce qui pend au treuil ou à l'élingue, les flotteurs et le projecteur. Les niveaux du son sont estimés, sans enregistrement de référence. Pas de givrage ni de masque de vent.
